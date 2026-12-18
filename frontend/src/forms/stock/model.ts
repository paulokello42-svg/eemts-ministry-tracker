/**
 * Rules for the three stock forms (React versions of the Restock, Add Books and Hope for Kids
 * Guidance modals in modals.js). Pure functions, so the forms and the tests share them.
 */
import { fmt, tr } from '../../i18n';
import { findProgram, isHfkProgram, type FormProgram } from '../workshop/model';

export type StockKind = 'restock' | 'addBooks';
export type MaterialType = 'TB' | 'AB';

export interface StockContext {
	isAdmin?: boolean;
	ndNations?: unknown[];
	editableNations?: unknown[];
	canRequestHfkRestock?: boolean;
	canRequestBooks?: boolean;
	isContinentalHfkManager?: boolean;
	[key: string]: unknown;
}

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const list = (v: unknown) => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);

/** Nations the stock forms offer: a National Director's own nations, otherwise every editable nation. */
export function stockNations(ctx: StockContext | null): string[] {
	const nd = list(ctx?.ndNations);
	return !ctx?.isAdmin && nd.length ? nd : list(ctx?.editableNations);
}

/** Hope for Kids is the only program restocked from outside the nation. */
export function hfkPrograms(programs: FormProgram[]): FormProgram[] {
	return programs.filter((p) => isHfkProgram(p));
}

/**
 * Can this user open the form? Same checks and messages as openRestockModal() / openAddBooksModal().
 * Returns the reason to show when not.
 */
export function stockAccess(kind: StockKind, ctx: StockContext | null, programs: FormProgram[]): string {
	const c = ctx ?? {};
	if (kind === 'restock') {
		if (!c.canRequestHfkRestock && !c.isAdmin) return 'Only National Directors or Fieldworkers can request Hope for Kids material restocks.';
		if (!stockNations(c).length) return 'You need nation-level access to request Hope for Kids restocks.';
		if (!hfkPrograms(programs).length) return 'Only Hope for Kids can be restocked outside the national level, and it is not currently active in your scope.';
		return '';
	}
	if (!c.canRequestBooks && !c.isAdmin) return 'You do not have permission to add books to inventory.';
	if (!stockNations(c).length) return 'No editable nation found in your scope.';
	return '';
}

/** Books added by an admin or the nation's National Director are credited at once; others wait for the ND. */
export function isDirectNd(ctx: StockContext | null, nation: string): boolean {
	return Boolean(ctx?.isAdmin || list(ctx?.ndNations).includes(nation));
}

export interface MaterialOption {
	value: MaterialType;
	label: string;
}

/**
 * The program's two materials, or only the primary one for a single-book program. Same rule as
 * modals.js and GET /inventory: no secondary material name also means single-book.
 */
export function materialOptions(prog: FormProgram | null): MaterialOption[] {
	const cfg = (prog?.data_collection_config ?? {}) as Record<string, unknown>;
	const primary = str(cfg.primary_material_name) || "Teacher's Book (TB)";
	const secondary = str(cfg.secondary_material_name);
	const single = Boolean(cfg.single_book_only || Number(cfg.secondary_per_trainee ?? 1) <= 0 || !secondary.trim());
	return single ? [{ value: 'TB', label: primary }] : [{ value: 'TB', label: primary }, { value: 'AB', label: secondary }];
}

export interface StockValues {
	nation: string;
	programId: string;
	materialType: MaterialType;
	language: string;
	quantity: string;
	notes: string;
}
export type StockField = keyof StockValues;
export type StockErrors = Partial<Record<StockField, string>>;

/** A blank form on the given program and nation (when they are offered), like the legacy openers. */
export function initialStockValues(kind: StockKind, programId: unknown, nation: string, programs: FormProgram[], nations: string[]): StockValues {
	const offered = kind === 'restock' ? hfkPrograms(programs) : programs;
	const prog = offered.find((p) => Number(p.id) === Number(programId)) ?? offered[0] ?? null;
	const materials = materialOptions(prog);
	return {
		nation: nations.includes(nation) ? nation : (nations[0] ?? ''),
		programId: prog ? String(prog.id) : '',
		materialType: materials.some((m) => m.value === 'AB') ? 'AB' : 'TB',
		language: 'English (US)',
		quantity: kind === 'restock' ? '500' : '100',
		notes: '',
	};
}

/** Keeps the material valid when the program changes (a single-book program has no AB). */
export function withProgram(values: StockValues, programId: string, programs: FormProgram[]): StockValues {
	const materials = materialOptions(findProgram(programs, programId));
	const materialType = materials.some((m) => m.value === values.materialType) ? values.materialType : materials[0]!.value;
	return { ...values, programId, materialType };
}

export const MAX_STOCK_QUANTITY = 1_000_000;

export function validateStock(v: StockValues, kind: StockKind): StockErrors {
	const e: StockErrors = {};
	if (!v.nation) e.nation = 'Choose a nation.';
	if (!v.programId) e.programId = 'Choose a training program.';
	if (!v.language.trim()) e.language = 'Choose a language.';
	const q = v.quantity.trim();
	if (!/^\d+$/.test(q) || Number(q) < 1) e.quantity = 'Enter a whole number of 1 or more.';
	else if (Number(q) > MAX_STOCK_QUANTITY) e.quantity = `${tr('Enter')} ${fmt(MAX_STOCK_QUANTITY)} ${tr('or fewer.')}`;
	if (!v.notes.trim()) e.notes = kind === 'restock' ? 'Describe the workshops or implementations these materials are for.' : 'Enter where these books came from (for example a local print run).';
	return e;
}

/** Same body as submitRestock() / submitAddBooks(), plus a per-form idempotency key against double submits. */
export function stockPayload(v: StockValues, idempotencyKey: string): Record<string, unknown> {
	return {
		nation: v.nation,
		programId: Number(v.programId),
		materialType: v.materialType,
		language: v.language.trim(),
		quantity: Number(v.quantity.trim() || 0),
		notes: v.notes.trim(),
		idempotencyKey,
	};
}

export function newIdempotencyKey(prefix: string): string {
	const rnd = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
	return `${prefix}-${rnd}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
}

/* ---- Continental Hope for Kids Project Manager: decision & next-steps guidance ---- */

export const GUIDANCE_ACTIONS = [
	{ value: 'Approved - Guidance Sent', label: 'Approve & Issue Next-Steps Guidance' },
	{ value: 'In Production', label: 'Approve & Mark In Production / Printing' },
	{ value: 'Completed', label: 'Confirm Delivered (+Credit Nation Stock)' },
	{ value: 'Denied', label: 'Decline / Return Request' },
] as const;
export type GuidanceAction = (typeof GUIDANCE_ACTIONS)[number]['value'];

/** HFK_GUIDANCE_TEMPLATES in modals.js. */
export const GUIDANCE_PATHWAYS: Record<string, string> = {
	'Continental Hub Shipment & Waybill':
		'1. Continental Hope for Kids office has approved shipment of your requested materials.\n2. Confirm the receiving customs / national office consignee contact and delivery address.\n3. Upon arrival, verify carton quantities and select "Confirm Delivered" in EEMTS to credit your national inventory.',
	'Local Print Authorization & Print Files':
		'1. Local printing for this Hope for Kids batch is authorized under Continental HFK oversight.\n2. Download the approved print-ready PDF files from the Continental HFK resource folder and obtain two local printer quotes.\n3. Once printed and delivered to your national store, log the final batch quantity and confirm receipt in EEMTS.',
	'Regional Hub Pickup / Cross-Border Transfer':
		'1. Materials have been allocated from the nearest Regional Hope for Kids Hub.\n2. Coordinate pickup/courier transfer with the Regional Coordinator using the reference code above.\n3. Confirm physical receipt in EEMTS so stock balances update accurately.',
	'Budget / Quantity Clarification Required':
		'1. Please share your scheduled Hope for Kids teacher training dates and confirmed church enrollment numbers.\n2. Reply to the Continental Hope for Kids Project Manager so final dispatch quantities can be released.',
};
export const GUIDANCE_PATHWAY_NAMES = Object.keys(GUIDANCE_PATHWAYS);

export interface GuidanceValues {
	action: GuidanceAction;
	pathway: string;
	deliveryWindow: string;
	trackingInfo: string;
	nextSteps: string;
}
export type GuidanceField = keyof GuidanceValues;
export type GuidanceErrors = Partial<Record<GuidanceField, string>>;

export function initialGuidanceValues(): GuidanceValues {
	const pathway = GUIDANCE_PATHWAY_NAMES[0]!;
	return { action: 'Approved - Guidance Sent', pathway, deliveryWindow: '', trackingInfo: '', nextSteps: GUIDANCE_PATHWAYS[pathway]! };
}

export function validateGuidance(v: GuidanceValues): GuidanceErrors {
	return v.nextSteps.trim() ? {} : { nextSteps: 'Write the next steps for the National Director and fieldworker.' };
}

export function guidancePayload(reqCode: string, v: GuidanceValues): Record<string, unknown> {
	return {
		reqCode,
		action: v.action,
		pathway: v.pathway,
		deliveryWindow: v.deliveryWindow.trim(),
		trackingInfo: v.trackingInfo.trim(),
		nextSteps: v.nextSteps.trim(),
	};
}

/** One program's national balance as GET /inventory returns it. */
export interface InventoryRow {
	programId: number | string;
	primaryMaterialName?: string;
	secondaryMaterialName?: string;
	currPrimary?: number;
	currSecondary?: number;
	[key: string]: unknown;
}

export interface StockDelta {
	materialName: string;
	current: number;
	requested: number;
	projected: number;
	/** True when this decision credits the stock now (Confirm Delivered). */
	creditsNow: boolean;
	/** True when the decision ends the request without adding stock (Decline). */
	declined: boolean;
}

/**
 * Current → +Requested → Projected for the request's material in its nation. Stock is counted
 * across all languages (that is how GET /inventory reports it).
 */
export function stockDelta(row: InventoryRow | null, materialType: string, quantity: number, action: string): StockDelta | null {
	if (!row) return null;
	const isTb = String(materialType).toUpperCase() === 'TB';
	const current = Number((isTb ? row.currPrimary : row.currSecondary) ?? 0) || 0;
	const requested = Math.max(0, Number(quantity) || 0);
	const declined = action === 'Denied';
	return {
		materialName: str(isTb ? row.primaryMaterialName : row.secondaryMaterialName) || (isTb ? "Teacher's Book (TB)" : 'Activity Book (AB)'),
		current,
		requested,
		projected: declined ? current : current + requested,
		creditsNow: action === 'Completed',
		declined,
	};
}
