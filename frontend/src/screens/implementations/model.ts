/**
 * Implementation-specific rules, ported 1:1 from renderTables() in assets/js/state.js.
 * Rules shared with Workshops live in ../../records/model.ts.
 */
import type { CustomFieldDef } from '../../forms/customFields/model';
import { customFieldToggleColumns, matchesQuery, num, tableCustomFields, type RecordRow, type ToggleColumn } from '../../records/model';

export interface Implementation extends RecordRow {
	semester?: string | number;
	distDate?: string;
	church?: string;
	coordName?: string;
	coordPhone?: string;
	coordEmail?: string;
	targetChildren?: number | string;
	actualEnrolled?: number | string;
	gradChildren?: number | string;
	abIssued?: number | string;
	abUsed?: number | string;
	materialsIssuedByNational?: string;
}

export type ImplementationAlert = 'NEEDS_ACTIVATION' | 'PENDING_GRAD' | 'MISSING_STORY';
export const STATUS_OPTIONS = ['ALL', 'Scheduled', 'Currently Ongoing', 'Graduated', 'Halted'] as const;

/** Scheduled classes whose start date has passed. */
export const isNeedsActivation = (i: Implementation, today: string): boolean => i.status === 'Scheduled' && !!i.startDate && i.startDate < today;
/** Ongoing classes whose graduation (distribution) date has passed. */
export const isPendingGrad = (i: Implementation, today: string): boolean => i.status === 'Currently Ongoing' && !!i.distDate && i.distDate < today;
export const isMissingStory = (i: Implementation): boolean => i.status === 'Graduated' && Number(i.storyCount) === 0;

export interface ImplementationSummary {
	total: number;
	ongoing: number;
	graduated: number;
	target: number;
	graduatedPeople: number;
	materialsIssued: number;
	needsActivation: number;
	pendingGrad: number;
	missingStory: number;
}

export function summarize(rows: Implementation[], today: string): ImplementationSummary {
	const graduated = rows.filter((i) => i.status === 'Graduated');
	return {
		total: rows.length,
		ongoing: rows.filter((i) => i.status === 'Currently Ongoing').length,
		graduated: graduated.length,
		target: rows.reduce((s, i) => s + num(i.targetChildren), 0),
		graduatedPeople: graduated.reduce((s, i) => s + num(i.gradChildren), 0),
		materialsIssued: rows.filter((i) => i.status !== 'Halted').reduce((s, i) => s + num(i.abIssued), 0),
		needsActivation: rows.filter((i) => isNeedsActivation(i, today)).length,
		pendingGrad: rows.filter((i) => isPendingGrad(i, today)).length,
		missingStory: rows.filter(isMissingStory).length,
	};
}

export interface ImplementationFilters {
	query: string;
	status: string;
	alert: ImplementationAlert | 'ALL';
}

export function filterImplementations(rows: Implementation[], f: ImplementationFilters, today: string): Implementation[] {
	return rows.filter((i) => {
		if (f.status !== 'ALL' && i.status !== f.status) return false;
		if (f.alert === 'NEEDS_ACTIVATION' && !isNeedsActivation(i, today)) return false;
		if (f.alert === 'PENDING_GRAD' && !isPendingGrad(i, today)) return false;
		if (f.alert === 'MISSING_STORY' && !isMissingStory(i)) return false;
		return matchesQuery([i.code, i.church, i.location, i.nation, i.programName, i.coordName || '', i.language || ''], f.query);
	});
}

/** Row highlight, in the legacy priority order. */
export function rowClass(i: Implementation, today: string): string {
	if (isPendingGrad(i, today)) return 'eemts-row-overdue-green';
	if (isNeedsActivation(i, today)) return 'eemts-row-overdue-orange';
	if (isMissingStory(i)) return 'eemts-row-missing-story';
	return '';
}

/** The headcount shown for a class at its current stage. */
export function activeCount(i: Implementation): { value: number; stage: 'Graduated' | 'Enrolled' | 'Target' } {
	const target = num(i.targetChildren);
	const enrolled = num(i.actualEnrolled);
	if (i.status === 'Graduated') return { value: num(i.gradChildren), stage: 'Graduated' };
	if (i.status === 'Currently Ongoing') return enrolled > 0 ? { value: enrolled, stage: 'Enrolled' } : { value: target, stage: 'Target' };
	return { value: target, stage: 'Target' };
}

/** Non-HFK classes: did the national office issue materials? */
export const materialsIssued = (i: Implementation): boolean => i.materialsIssuedByNational === 'Yes' || num(i.abIssued) > 0;

export const TOGGLE_COLUMNS: readonly ToggleColumn[] = [
	{ id: 'col-program', label: 'Program' },
	{ id: 'col-semester', label: 'Semester' },
	{ id: 'col-dates', label: 'Dates' },
	{ id: 'col-coordinator', label: 'Coordinator' },
	{ id: 'col-language', label: 'Language' },
	{ id: 'col-materials', label: 'Materials' },
	{ id: 'col-verification', label: 'Verification' },
	{ id: 'col-stories', label: 'Stories / Comms' },
];
export const HIDDEN_COLS_KEY = 'eemts_impl_hidden_cols';
export const TOTAL_COLUMNS = 14;

export function implementationToggleColumns(allFields?: readonly CustomFieldDef[]): ToggleColumn[] {
	return [...TOGGLE_COLUMNS, ...customFieldToggleColumns(tableCustomFields(allFields, 'implementation'))];
}
