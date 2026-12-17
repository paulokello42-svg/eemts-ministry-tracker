/**
 * Rules shared by the Workshops and Implementations tables, ported 1:1 from renderTables() in
 * assets/js/state.js (per-row permissions, pagination, saved column choices).
 */
import type { CustomFieldDef, CustomFieldEntity, CustomFieldType } from '../forms/customFields/model';

/** Fields every workshop / implementation row has. */
export interface RecordRow {
	code: string;
	programId: number | string;
	programName: string;
	nation: string;
	status: string;
	startDate?: string;
	location?: string;
	language?: string;
	approvalStatus?: string;
	storyCount?: number | string;
	commsArchived?: boolean | number | string;
	createdByEmail?: string;
	deletionRequested?: boolean | number | string;
	deletionRequestedBy?: string;
	customFields?: Record<string, unknown>;
	[key: string]: unknown;
}

/** The subset of the session context the row permissions depend on. */
export interface RecordContext {
	email?: string;
	isAdmin?: boolean;
	isComms?: boolean;
	isLeaderOrAbove?: boolean;
	isContinentalCommsOrAdmin?: boolean;
	canDeleteRecords?: boolean;
	canEnterRecords?: boolean;
	editableNations?: string[];
	ndNations?: string[];
}

export const APPROVAL_OPTIONS = ['Pending Review', 'Approved', 'Flagged'] as const;

export const num = (v: unknown): number => Number(v) || 0;

/** Today's date as the legacy code computes it (UTC, YYYY-MM-DD). */
export const todayIso = (now: Date = new Date()): string => now.toISOString().slice(0, 10);

/** Case-insensitive search over the given fields (legacy joins them with spaces). */
export function matchesQuery(parts: unknown[], query: string): boolean {
	const q = query.trim().toLowerCase();
	return !q || parts.map(String).join(' ').toLowerCase().includes(q);
}

export type DeleteMode = 'none' | 'delete' | 'request' | 'review';

export interface RowPermissions {
	canEdit: boolean;
	canApprove: boolean;
	canArchive: boolean;
	deleteMode: DeleteMode;
}

export function rowPermissions(row: RecordRow, ctx: RecordContext | null | undefined): RowPermissions {
	const c = ctx || {};
	const isAdmin = !!c.isAdmin;
	const myEmail = String(c.email || '').toLowerCase().trim();
	const editableNations = Array.isArray(c.editableNations) ? c.editableNations : [];
	const ndNations = Array.isArray(c.ndNations) ? c.ndNations : [];
	const canDeleteRole = Boolean(c.canDeleteRecords || isAdmin);

	const inEditableNation = isAdmin || editableNations.includes(row.nation);
	const isOwner = myEmail !== '' && String(row.createdByEmail || '').toLowerCase() === myEmail;
	const isNdOrContOrAdmin = isAdmin || !!c.isContinentalCommsOrAdmin || ndNations.includes(row.nation);
	const canEdit = inEditableNation && Boolean(c.canEnterRecords) && (isNdOrContOrAdmin || isOwner);
	const canApproveDel = inEditableNation && canDeleteRole && (isAdmin || String(row.deletionRequestedBy || '').toLowerCase() !== myEmail);
	const canRequestDel = inEditableNation && !canDeleteRole && isOwner && !row.deletionRequested;

	let deleteMode: DeleteMode = 'none';
	if (row.deletionRequested && canApproveDel) deleteMode = 'review';
	else if (canDeleteRole && inEditableNation && !row.deletionRequested) deleteMode = 'delete';
	else if (canRequestDel) deleteMode = 'request';

	return { canEdit, canApprove: !!c.isLeaderOrAbove, canArchive: !!c.isComms, deleteMode };
}

export interface Page<T> {
	rows: T[];
	page: number;
	totalPages: number;
	start: number;
	end: number;
}

/** Same rule as legacy: an out-of-range page falls back to page 1. */
export function paginate<T>(rows: T[], page: number, pageSize: number): Page<T> {
	const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
	const p = page > totalPages || page < 1 ? 1 : page;
	const start = (p - 1) * pageSize;
	return { rows: rows.slice(start, start + pageSize), page: p, totalPages, start: start + 1, end: Math.min(rows.length, p * pageSize) };
}

/** A column the user can hide; the id is the legacy cell class, so saved choices are shared. */
export interface ToggleColumn {
	id: string;
	label: string;
}

export function readHiddenColumns(storage: Pick<Storage, 'getItem'> | undefined, key: string): string[] {
	try {
		const v: unknown = JSON.parse(storage?.getItem(key) || '[]');
		return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
	} catch {
		return [];
	}
}

export function writeHiddenColumns(storage: Pick<Storage, 'setItem'> | undefined, key: string, cols: string[]): void {
	try {
		storage?.setItem(key, JSON.stringify(cols));
	} catch {
		/* private mode / quota: the choice just isn't remembered */
	}
}

export function customFieldColId(fieldKey: string): string {
	return `cf:${fieldKey}`;
}

export function tableCustomFields(allFields: readonly CustomFieldDef[] | undefined, entity: CustomFieldEntity): CustomFieldDef[] {
	if (!Array.isArray(allFields)) return [];
	return allFields
		.filter((f) => Boolean(f) && f.isActive !== false && Boolean(f.showInTable) && f.entityType === entity && Boolean(f.fieldKey))
		.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.id ?? 0) - (b.id ?? 0));
}

export function customFieldToggleColumns(fields: readonly CustomFieldDef[]): ToggleColumn[] {
	return fields.map((f) => ({ id: customFieldColId(f.fieldKey), label: f.label || f.fieldKey }));
}

export function formatCustomFieldValue(value: unknown, fieldType?: CustomFieldType): string {
	if (value === null || value === undefined) return '—';
	if (fieldType === 'checkbox' || typeof value === 'boolean') {
		if (value === true || value === 'true' || value === 1 || value === '1' || value === 'yes' || value === 'Yes') return 'Yes';
		if (value === false || value === 'false' || value === 0 || value === '0' || value === 'no' || value === 'No') return 'No';
		if (value === '') return '—';
		return value ? 'Yes' : 'No';
	}
	if (Array.isArray(value)) {
		const items = value.map((v) => (v === null || v === undefined ? '' : String(v).trim())).filter(Boolean);
		return items.length ? items.join(', ') : '—';
	}
	const text = String(value).trim();
	if (!text) return '—';
	if (fieldType === 'number') {
		const numVal = Number(text);
		return Number.isFinite(numVal) ? String(numVal) : text;
	}
	return text;
}
