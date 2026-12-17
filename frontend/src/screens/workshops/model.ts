/**
 * Workshop-specific rules, ported 1:1 from renderTables() in assets/js/state.js.
 * Rules shared with Implementations live in ../../records/model.ts.
 */
import type { CustomFieldDef } from '../../forms/customFields/model';
import { customFieldToggleColumns, matchesQuery, num, tableCustomFields, type RecordRow, type ToggleColumn } from '../../records/model';

export interface Workshop extends RecordRow {
	endDate?: string;
	host?: string;
	churches?: number | string;
	participants?: number | string;
	tbUsed?: number | string;
	abUsed?: number | string;
	abImpl?: number | string;
	traineePaidBooks?: number | string;
}

export type WorkshopAlert = 'OVERDUE' | 'MISSING_STORY';
export const STATUS_OPTIONS = ['ALL', 'Scheduled', 'Confirmed', 'Ongoing', 'Completed', 'Cancelled'] as const;

export function isOverdue(w: Workshop, today: string): boolean {
	const open = w.status === 'Scheduled' || w.status === 'Confirmed' || w.status === 'Ongoing' || w.status === 'Pending';
	const last = w.endDate || w.startDate;
	return open && !!last && last < today;
}

export function isMissingStory(w: Workshop): boolean {
	return w.status === 'Completed' && Number(w.storyCount) === 0;
}

export interface WorkshopSummary {
	total: number;
	completed: number;
	churches: number;
	trainees: number;
	books: number;
	overdue: number;
	missingStory: number;
}

export function summarize(rows: Workshop[], today: string): WorkshopSummary {
	const completed = rows.filter((w) => w.status === 'Completed');
	return {
		total: rows.length,
		completed: completed.length,
		churches: completed.reduce((s, w) => s + num(w.churches), 0),
		trainees: completed.reduce((s, w) => s + num(w.participants), 0),
		books: completed.reduce((s, w) => s + num(w.tbUsed) + num(w.abUsed) + num(w.abImpl), 0),
		overdue: rows.filter((w) => isOverdue(w, today)).length,
		missingStory: rows.filter(isMissingStory).length,
	};
}

export interface WorkshopFilters {
	query: string;
	status: string;
	alert: WorkshopAlert | 'ALL';
}

export function filterWorkshops(rows: Workshop[], f: WorkshopFilters, today: string): Workshop[] {
	return rows.filter((w) => {
		if (f.status !== 'ALL' && w.status !== f.status) return false;
		if (f.alert === 'OVERDUE' && !isOverdue(w, today)) return false;
		if (f.alert === 'MISSING_STORY' && !isMissingStory(w)) return false;
		return matchesQuery([w.code, w.host, w.location, w.nation, w.programName, w.language || ''], f.query);
	});
}

/** Toggleable columns; the ids are the legacy class names, so the saved choice is shared. */
export const TOGGLE_COLUMNS: readonly ToggleColumn[] = [
	{ id: 'col-program', label: 'Program' },
	{ id: 'col-dates', label: 'Dates' },
	{ id: 'col-language', label: 'Material Language' },
	{ id: 'col-materials', label: 'Materials Used / Given' },
	{ id: 'col-verification', label: 'Verification' },
	{ id: 'col-stories', label: 'Stories / Comms' },
];
export const HIDDEN_COLS_KEY = 'eemts_ws_hidden_cols';
export const TOTAL_COLUMNS = 13;

export function workshopToggleColumns(allFields?: readonly CustomFieldDef[]): ToggleColumn[] {
	return [...TOGGLE_COLUMNS, ...customFieldToggleColumns(tableCustomFields(allFields, 'workshop'))];
}
