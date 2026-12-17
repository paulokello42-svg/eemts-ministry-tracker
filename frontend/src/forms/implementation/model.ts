/**
 * Implementation form rules, ported 1:1 from modals.js (openImplementationModal,
 * syncImplDynamicLabels, updateImplStockHint, syncImplConditionalFields, submitImplementation).
 * Validation messages are field-level (CLAUDE.md §8A.1) where the legacy form used toasts.
 */
import type { CategoryLabels } from '../../legacy';
import { dateYearError, findProgram, isHfkProgram, type FormProgram } from '../workshop/model';

export const IMPLEMENTATION_STATUSES = ['Scheduled', 'Currently Ongoing', 'Graduated', 'Halted'] as const;

export interface ImplementationValues {
	mode: 'add' | 'edit';
	code: string;
	programId: string;
	nation: string;
	zoneId: string;
	sourceWorkshopCode: string;
	curriculumLevelId: string;
	church: string;
	location: string;
	coordName: string;
	coordPhone: string;
	coordEmail: string;
	semester: string;
	language: string;
	startDate: string;
	distDate: string;
	status: string;
	targetChildren: string;
	actualEnrolled: string;
	gradChildren: string;
	materialsIssuedByNational: 'Yes' | 'No';
	abIssued: string;
	abUsed: string;
	continuing: '' | 'Yes' | 'No';
	reason: string;
	nextSemester: string;
	nextStartDate: string;
	nextDistDate: string;
	nextTargetChildren: string;
	nextAbIssued: string;
}

export type ImplementationField = keyof ImplementationValues;
export type ImplementationErrors = Partial<Record<ImplementationField, string>>;

/** What the form keeps from the opened row besides its values. */
export interface ImplementationContext {
	/** Status when the form opened ('' for a new record): a first graduation asks to confirm the count. */
	previousStatus: string;
	/** Code of the next semester already scheduled from this one, if any. */
	nextSemesterCode: string;
}

const str = (v: unknown): string => (v == null ? '' : String(v));
const num = (v: unknown): string => String(Number(v || 0));

export function initialImplementationValues(
	row: Record<string, unknown> | null,
	defaultProgId: unknown,
	defaultNation: string,
	programs: FormProgram[],
	nations: string[],
	forceStatus = '',
	defaultStartDate = '',
): ImplementationValues {
	const prog = findProgram(programs, row ? row.programId : defaultProgId);
	const wantNation = row ? str(row.nation) : defaultNation;
	const nation = nations.includes(wantNation) ? wantNation : (nations[0] ?? '');
	const nextSem = row ? Number(row.semester || 1) + 1 : 2;
	const v: ImplementationValues = {
		mode: row ? 'edit' : 'add',
		code: row ? str(row.code) : '',
		programId: prog ? str(prog.id) : '',
		nation,
		zoneId: row ? num(row.zoneId) : '0',
		sourceWorkshopCode: row ? str(row.sourceWorkshopCode) : '',
		curriculumLevelId: row ? num(row.curriculumLevelId) : '0',
		church: row ? str(row.church) : '',
		location: row ? str(row.location) : '',
		coordName: row ? str(row.coordName) : '',
		coordPhone: row ? str(row.coordPhone) : '',
		coordEmail: row ? str(row.coordEmail) : '',
		semester: (row ? str(row.semester) : '') || '1',
		language: (row ? str(row.language) : '') || 'English (US)',
		startDate: row ? str(row.startDate) : str(defaultStartDate),
		distDate: row ? str(row.distDate) : '',
		status: (row ? str(row.status) : '') || 'Scheduled',
		targetChildren: row ? num(row.targetChildren) : '0',
		actualEnrolled: row ? num(row.actualEnrolled) : '0',
		gradChildren: row ? num(row.gradChildren) : '0',
		materialsIssuedByNational: row && (str(row.materialsIssuedByNational) === 'Yes' || Number(row.abIssued || 0) > 0) ? 'Yes' : 'No',
		abIssued: row ? num(row.abIssued) : '0',
		abUsed: row ? num(row.abUsed) : '0',
		continuing: row && (row.continuing === 'Yes' || row.continuing === 'No') ? row.continuing : '',
		reason: row ? str(row.haltReason) : '',
		nextSemester: Number.isNaN(nextSem) ? '2' : String(nextSem),
		nextStartDate: '',
		nextDistDate: '',
		nextTargetChildren: '0',
		nextAbIssued: '0',
	};
	// The table's Graduate button opens the record already set to Graduated, prefilling the count.
	if (row && forceStatus) {
		v.status = forceStatus;
		if (forceStatus === 'Graduated' && Number(v.gradChildren) === 0) {
			const prefill = Number(row.actualEnrolled || row.targetChildren || 0);
			if (prefill > 0) v.gradChildren = String(prefill);
		}
	}
	return v;
}

export interface ImplementationLabels {
	target: string;
	enrolled: string;
	graduated: string;
	/** Non-HFK programs ask whether the national ministry supplied the books. */
	showNationalFlag: boolean;
	showIssued: boolean;
	showUsed: boolean;
	issued: string;
	used: string;
}

function isSingleBook(cfg: Record<string, unknown>): boolean {
	return Boolean(cfg.single_book_only || Number(cfg.secondary_per_trainee ?? 1) <= 0 || !str(cfg.secondary_material_name));
}

export function implementationLabels(prog: FormProgram | null, labels: CategoryLabels, nationalIssued: 'Yes' | 'No'): ImplementationLabels {
	const cfg = (prog?.data_collection_config ?? {}) as Record<string, unknown>;
	const pName = str(cfg.primary_material_name) || "Teacher's Book (TB)";
	const sName = str(cfg.secondary_material_name);
	const book = isSingleBook(cfg) ? pName : sName;
	const hfk = isHfkProgram(prog);
	return {
		target: labels.target_label,
		enrolled: labels.enrolled_label,
		graduated: labels.graduated_label,
		showNationalFlag: !hfk,
		showIssued: hfk || nationalIssued === 'Yes',
		showUsed: hfk,
		issued: hfk ? 'ABs Issued' : `${book} Issued by National`,
		used: 'ABs Used',
	};
}

export interface StockRow {
	programId: number | string;
	currPrimary?: number;
	currSecondary?: number;
	primaryMaterialName?: string;
	secondaryMaterialName?: string;
}

/** updateImplStockHint(): national stock of the book this program issues, or null when unknown. */
export function stockHint(prog: FormProgram | null, inventory: StockRow[], issued: number): { available: number; material: string; over: boolean } | null {
	if (!prog) return null;
	const row = inventory.find((r) => Number(r.programId) === Number(prog.id));
	if (!row) return null;
	const cfg = (prog.data_collection_config ?? {}) as Record<string, unknown>;
	const single = Boolean(cfg.single_book_only || Number(cfg.secondary_per_trainee ?? 1) <= 0 || !row.secondaryMaterialName);
	const available = Number(single ? row.currPrimary || 0 : row.currSecondary || 0);
	const material = single ? row.primaryMaterialName || 'Primary Material' : row.secondaryMaterialName || 'Secondary Material';
	return { available, material, over: issued > available && available >= 0 };
}

/** What the graduation section shows. */
export function graduationState(v: ImplementationValues, ctx: ImplementationContext): { graduated: boolean; alreadyScheduled: boolean; showNextSemester: boolean; showReason: boolean } {
	const graduated = v.status === 'Graduated';
	const alreadyScheduled = graduated && v.continuing === 'Yes' && Boolean(ctx.nextSemesterCode);
	return {
		graduated,
		alreadyScheduled,
		showNextSemester: graduated && v.continuing === 'Yes' && !ctx.nextSemesterCode,
		showReason: v.status === 'Halted' || (graduated && v.continuing === 'No'),
	};
}

const REQUIRED: Array<[ImplementationField, string]> = [
	['programId', 'Choose a training program.'],
	['nation', 'Choose a nation.'],
	['church', 'Enter the local church.'],
	['location', 'Enter the location.'],
	['semester', 'Enter the semester.'],
	['language', 'Choose the language.'],
	['startDate', 'Enter the start date.'],
	['distDate', 'Enter the graduation date.'],
	['targetChildren', 'Enter the target.'],
];

const NON_NEGATIVE: ImplementationField[] = ['targetChildren', 'actualEnrolled', 'gradChildren', 'abIssued', 'abUsed', 'nextTargetChildren', 'nextAbIssued'];

export function validateImplementation(v: ImplementationValues, ctx: ImplementationContext): ImplementationErrors {
	const errors: ImplementationErrors = {};
	for (const [field, msg] of REQUIRED) {
		if (!String(v[field]).trim()) errors[field] = msg;
	}
	for (const field of NON_NEGATIVE) {
		const raw = String(v[field]).trim();
		if (raw && !(Number(raw) >= 0 && Number.isFinite(Number(raw)))) errors[field] = 'Enter 0 or more.';
	}
	if (v.coordEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.coordEmail.trim())) errors.coordEmail = 'Enter a valid email address.';
	for (const field of ['startDate', 'distDate'] as const) {
		const bad = errors[field] ? undefined : dateYearError(String(v[field]));
		if (bad) errors[field] = bad;
	}
	if (!errors.startDate && !errors.distDate && v.distDate < v.startDate) errors.distDate = 'Graduation date cannot be earlier than the start date.';
	const g = graduationState(v, ctx);
	if (g.graduated && !v.continuing) errors.continuing = 'Choose whether this church continues to the next semester.';
	if (g.showReason && !v.reason.trim()) errors.reason = 'Please provide an obstacle or halt reason.';
	if (g.showNextSemester) {
		if (!v.nextSemester.trim()) errors.nextSemester = 'Enter the next semester number.';
		if (!v.nextStartDate) errors.nextStartDate = 'Enter the next start date.';
		else if (v.nextDistDate && v.nextDistDate < v.nextStartDate) errors.nextDistDate = 'Next graduation date cannot be earlier than the next start date.';
	}
	return errors;
}

/** The confirmations the legacy form asked for before a graduation (in order). */
export function graduationConfirmations(v: ImplementationValues, ctx: ImplementationContext, participantTerm: string): Array<{ title: string; message: string; label: string }> {
	if (v.status !== 'Graduated') return [];
	const term = (participantTerm || 'Participants').toLowerCase();
	const enrolled = Number(v.actualEnrolled || 0);
	const grad = Number(v.gradChildren || 0);
	const out: Array<{ title: string; message: string; label: string }> = [];
	if (grad === 0) out.push({ title: 'Verify Graduated Count', message: `You are marking this implementation Graduated with 0 graduated ${term}. Continue saving?`, label: 'Yes, Save' });
	if (enrolled > 0 && grad > enrolled) out.push({ title: 'Verify Graduation vs. Enrollment', message: `Graduated (${grad}) is greater than Actual Enrolled (${enrolled}). Confirm this figure is accurate?`, label: 'Yes, Confirm' });
	if (grad > 0 && ctx.previousStatus !== 'Graduated') out.push({ title: 'Confirm Graduation Count', message: `Please confirm that ${grad.toLocaleString()} ${term} graduated from this class before marking it Graduated.`, label: 'Confirm & Save' });
	return out;
}

/** POST /implementations body (same keys as the legacy form). */
export function implementationPayload(v: ImplementationValues, stories: Array<Record<string, unknown>>, customFields?: Record<string, unknown>): Record<string, unknown> {
	return {
		mode: v.mode,
		code: v.code,
		programId: Number(v.programId),
		nation: v.nation,
		zoneId: Number(v.zoneId || 0),
		sourceWorkshopCode: v.sourceWorkshopCode,
		curriculumLevelId: Number(v.curriculumLevelId || 0),
		church: v.church.trim(),
		location: v.location.trim(),
		coordName: v.coordName.trim(),
		coordPhone: v.coordPhone.trim(),
		coordEmail: v.coordEmail.trim(),
		semester: v.semester.trim(),
		language: v.language.trim(),
		startDate: v.startDate,
		distDate: v.distDate,
		status: v.status,
		targetChildren: Number(v.targetChildren || 0),
		actualEnrolled: Number(v.actualEnrolled || 0),
		gradChildren: Number(v.gradChildren || 0),
		materialsIssuedByNational: v.materialsIssuedByNational,
		abIssued: Number(v.abIssued || 0),
		abUsed: Number(v.abUsed || 0),
		continuing: v.continuing,
		reason: v.reason.trim(),
		nextSemester: v.nextSemester.trim(),
		nextStartDate: v.nextStartDate,
		nextDistDate: v.nextDistDate,
		nextTargetChildren: Number(v.nextTargetChildren || 0),
		nextAbIssued: Number(v.nextAbIssued || 0),
		stories,
		...(customFields && Object.keys(customFields).length ? { custom_fields: customFields } : {}),
	};
}

/** Workshops of one nation, for the "Source Training Workshop" funnel link. */
export function sourceWorkshops(workshops: Array<Record<string, unknown>>, nation: string): Array<{ code: string; label: string }> {
	return workshops
		.filter((w) => str(w.nation).toLowerCase() === nation.toLowerCase())
		.map((w) => ({ code: str(w.code), label: `${str(w.code)} — ${str(w.host || w.location)} (${str(w.startDate)})` }));
}

/** Curriculum levels of one program. */
export function programLevels(levels: Array<{ id: number | string; program_id: number | string; level_name: string }>, programId: string): Array<{ id: string; name: string }> {
	return levels.filter((l) => Number(l.program_id) === Number(programId)).map((l) => ({ id: str(Number(l.id)), name: str(l.level_name) }));
}
