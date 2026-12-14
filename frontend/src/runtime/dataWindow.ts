/**
 * 6.9.6 (audit P2-7): /data sends the current year and the years just before it, plus every open
 * record, unless the portal asks for `window=all`. These typed helpers hold that logic outside the
 * untyped runtime/state.ts (audit P2-10: @ts-nocheck is being removed from state.ts in stages).
 */

export interface DataWindow {
	/** First date of the window (YYYY-MM-DD); '' when every year is loaded. */
	from: string;
	/** Years with finished records left out of the window, newest first. */
	olderYears: string[];
}

export interface DataWindowState {
	dataWindow?: DataWindow | null;
	loadAllYears?: boolean;
}

/** The /data `window` object, or a cached copy of it, in a safe shape. */
export function normalizeDataWindow(w: unknown): DataWindow {
	const obj = w && typeof w === 'object' ? (w as { from?: unknown; olderYears?: unknown }) : {};
	const from = typeof obj.from === 'string' ? obj.from : '';
	const olderYears = Array.isArray(obj.olderYears) ? obj.olderYears.map(String).filter((y) => /^\d{4}$/.test(y)) : [];
	return { from, olderYears };
}

/** True while older finished records exist that have not been loaded. */
export function isWindowed(state: DataWindowState): boolean {
	const w = state.dataWindow;
	return !state.loadAllYears && !!w && !!w.from && w.olderYears.length > 0;
}

/** "All Time", or "Since YYYY" while the figures cover only the window. */
export function allTimeLabel(state: DataWindowState): string {
	return isWindowed(state) ? `Since ${state.dataWindow!.from.slice(0, 4)}` : 'All Time';
}

/**
 * True when showing `year` ('ALL_HISTORY' = every year) or a range starting at `fromDate` needs
 * records outside the window.
 */
export function needsOlderYears(state: DataWindowState, year: string, fromDate: string): boolean {
	if (!isWindowed(state)) return false;
	const from = state.dataWindow!.from;
	if (year === 'ALL_HISTORY') return true;
	if (year && year !== 'ALL' && year < from.slice(0, 4)) return true;
	return !!fromDate && fromDate < from;
}
