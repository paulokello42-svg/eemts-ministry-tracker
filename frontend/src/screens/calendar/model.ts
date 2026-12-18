/**
 * Calendar rules, ported 1:1 from assets/js/calendar-hub.js. All dates here are LOCAL calendar
 * dates (YYYY-MM-DD), as in the legacy module; never mix with the UTC dates of the record tables.
 */

import { fmtDate } from '../../i18n';

export type EventKind = 'workshop' | 'implementation';
export type TypeFilter = 'all' | EventKind | 'pinned';
export type StatusFilter = 'all' | 'upcoming' | 'completed';
export type ViewMode = 'month' | 'week' | 'agenda';

export interface CalendarEvent {
	id: string;
	kind: EventKind;
	kindLabel: 'Workshop' | 'Implementation';
	code: string;
	title: string;
	programId: number;
	programName: string;
	brandPrimary: string;
	nation: string;
	location: string;
	startDate: string;
	endDate: string;
	status: string;
	participants: number;
	isPinned: boolean;
}

type Row = Record<string, unknown>;
const str = (v: unknown, fallback = ''): string => (v == null || v === '' ? fallback : String(v));

/* ------------------------------------------------------------------ dates */

export const pad2 = (n: number): string => String(n).padStart(2, '0');
export const toIsoDate = (dt: Date): string => `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;

export function parseIsoDate(s: unknown): Date | null {
	if (!s) return null;
	const p = String(s).slice(0, 10).split('-');
	if (p.length !== 3) return null;
	const dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
	return Number.isNaN(dt.getTime()) ? null : dt;
}

export function addDays(dt: Date, n: number): Date {
	const c = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
	c.setDate(c.getDate() + n);
	return c;
}

export function startOfWeekMonday(dt: Date): Date {
	const day = dt.getDay();
	return addDays(dt, day === 0 ? -6 : 1 - day);
}

export function fmtRangeShort(s: string, e?: string): string {
	const ds = parseIsoDate(s);
	if (!ds) return s || '';
	const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' };
	const sTxt = fmtDate(ds, opts);
	const de = parseIsoDate(e);
	if (!de || toIsoDate(de) === toIsoDate(ds)) return sTxt;
	return `${sTxt} – ${fmtDate(de, opts)}`;
}

export const longDate = (iso: string): string => {
	const dt = parseIsoDate(iso);
	return dt ? fmtDate(dt, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : iso;
};

/** Cursor for the previous / next period. */
export function shiftCursor(cursor: Date, mode: ViewMode, dir: -1 | 1): Date {
	return mode === 'week' ? addDays(cursor, 7 * dir) : new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1);
}

/** Target of the global Year / From filters: a 4-digit year or a date. Null when it should be ignored. */
export function jumpTarget(raw: unknown): Date | null {
	const t = String(raw ?? '').trim();
	if (!t || t === 'ALL') return null;
	return t.length === 4 ? new Date(Number(t), 0, 1) : parseIsoDate(t);
}

/* ------------------------------------------------------------------ events */

export interface EventSources {
	workshops: Row[];
	implementations: Row[];
	programs: Row[];
	activeProgramId: unknown;
	pinnedCodes: string[];
}

export function normalizeEvents({ workshops, implementations, programs, activeProgramId, pinnedCodes }: EventSources): CalendarEvent[] {
	const activeProg = Number(activeProgramId || 0);
	const brandOf = (programId: unknown, fallback: string): string => {
		const p = programs.find((x) => Number(x.id) === Number(programId));
		const cfg = (p?.data_collection_config ?? {}) as Row;
		return str(cfg.brand_primary, fallback);
	};
	const pinned = new Set(pinnedCodes.map((c) => String(c).toUpperCase()));
	const all: CalendarEvent[] = [];

	for (const w of workshops) {
		if (w.status === 'Cancelled' || !w.startDate) continue;
		if (activeProg > 0 && Number(w.programId) !== activeProg) continue;
		const start = String(w.startDate).slice(0, 10);
		all.push({
			id: `ws-${str(w.code)}`,
			kind: 'workshop',
			kindLabel: 'Workshop',
			code: str(w.code),
			title: str(w.host) || str(w.location) || str(w.code) || 'Workshop',
			programId: Number(w.programId || 0),
			programName: str(w.programName, 'EE Training'),
			brandPrimary: brandOf(w.programId, '#003595'),
			nation: str(w.nation),
			location: str(w.location),
			startDate: start,
			endDate: str(w.endDate, start).slice(0, 10),
			status: str(w.status, 'Scheduled'),
			participants: Number(w.participants || 0),
			isPinned: false,
		});
	}

	for (const im of implementations) {
		const start = str(im.startDate || im.distDate).slice(0, 10);
		if (!start) continue;
		if (activeProg > 0 && Number(im.programId) !== activeProg) continue;
		all.push({
			id: `im-${str(im.code)}`,
			kind: 'implementation',
			kindLabel: 'Implementation',
			code: str(im.code),
			title: str(im.church) || str(im.location) || str(im.code) || 'Implementation',
			programId: Number(im.programId || 0),
			programName: str(im.programName, 'EE Training'),
			brandPrimary: brandOf(im.programId, '#34635c'),
			nation: str(im.nation),
			location: str(im.location),
			startDate: start,
			endDate: str(im.distDate, start).slice(0, 10),
			status: str(im.status, 'Scheduled'),
			participants: Number(im.actualEnrolled || im.targetChildren || 0),
			isPinned: false,
		});
	}

	for (const ev of all) ev.isPinned = !!ev.code && pinned.has(ev.code.trim().toUpperCase());
	return all.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title));
}

export interface EventFilters {
	type: TypeFilter;
	status: StatusFilter;
	query: string;
}

export function filterEvents(all: CalendarEvent[], f: EventFilters, today: string): CalendarEvent[] {
	const q = f.query.trim().toLowerCase();
	return all.filter((ev) => {
		if (f.type === 'pinned') {
			if (!ev.isPinned) return false;
		} else if (f.type !== 'all' && ev.kind !== f.type) return false;
		const done = ev.status === 'Completed' || ev.status === 'Graduated';
		if (f.status === 'upcoming' && (done || (ev.endDate || ev.startDate) < today)) return false;
		if (f.status === 'completed' && !done) return false;
		if (q && !`${ev.title} ${ev.code} ${ev.programName} ${ev.nation} ${ev.location} ${ev.status}`.toLowerCase().includes(q)) return false;
		return true;
	});
}

export function countByType(all: CalendarEvent[]): Record<TypeFilter, number> {
	return {
		all: all.length,
		workshop: all.filter((e) => e.kind === 'workshop').length,
		implementation: all.filter((e) => e.kind === 'implementation').length,
		pinned: all.filter((e) => e.isPinned).length,
	};
}

/** Days an event occupies: workshops span start→end (max 14 days); implementations show start and graduation. */
export function expandEventDates(ev: CalendarEvent): string[] {
	const ds = parseIsoDate(ev.startDate);
	if (!ds) return [];
	if (ev.kind === 'implementation') return ev.endDate && ev.endDate !== ev.startDate ? [ev.startDate, ev.endDate] : [ev.startDate];
	const de = parseIsoDate(ev.endDate || ev.startDate);
	if (!de || de <= ds) return [ev.startDate];
	const out: string[] = [];
	for (let i = 0; i < 14; i++) {
		const cur = addDays(ds, i);
		if (cur > de) break;
		out.push(toIsoDate(cur));
	}
	return out.length ? out : [ev.startDate];
}

export interface DayEntry {
	ev: CalendarEvent;
	isContinuation: boolean;
}

export function buildDateIndex(events: CalendarEvent[]): Map<string, DayEntry[]> {
	const byDate = new Map<string, DayEntry[]>();
	for (const ev of events) {
		expandEventDates(ev).forEach((iso, i) => {
			const list = byDate.get(iso) ?? [];
			list.push({ ev, isContinuation: i > 0 });
			byDate.set(iso, list);
		});
	}
	return byDate;
}

export function pillClass(ev: CalendarEvent): string {
	if (ev.isPinned) return 'eemts-cal-pill-pin';
	if (ev.status === 'Completed' || ev.status === 'Graduated') return 'eemts-cal-pill-grad';
	return ev.kind === 'workshop' ? 'eemts-cal-pill-ws' : 'eemts-cal-pill-impl';
}

/** Short tag on a pill: GRAD on an implementation's graduation day, else the nation (or kind) initials. */
export function pillTag(ev: CalendarEvent, iso: string): string {
	if (ev.kind === 'implementation' && ev.endDate === iso && ev.startDate !== iso) return 'GRAD';
	return (ev.nation || ev.kindLabel).slice(0, 3).toUpperCase();
}

/* ------------------------------------------------------------------ grids */

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export interface GridCell {
	iso: string;
	day: number;
	inMonth: boolean;
}

/** Monday-first month grid: 5 weeks, or 6 when the month needs them (legacy rule). */
export function monthCells(cursor: Date): GridCell[] {
	const y = cursor.getFullYear();
	const m = cursor.getMonth();
	const gridStart = startOfWeekMonday(new Date(y, m, 1));
	const lastDay = new Date(y, m + 1, 0).getDate();
	const needed = gridStart.getDate() > 24 && lastDay >= 30 ? 42 : 35;
	return Array.from({ length: needed }, (_, i) => {
		const dt = addDays(gridStart, i);
		return { iso: toIsoDate(dt), day: dt.getDate(), inMonth: dt.getMonth() === m };
	});
}

export function weekCells(cursor: Date): GridCell[] {
	const start = startOfWeekMonday(cursor);
	return Array.from({ length: 7 }, (_, i) => {
		const dt = addDays(start, i);
		return { iso: toIsoDate(dt), day: dt.getDate(), inMonth: true };
	});
}

export type AgendaItem = { type: 'event'; ev: CalendarEvent; durationDays: number; barPct: number } | { type: 'gap'; days: number; key: string };

const DAY_MS = 86400000;

/** The cursor month's events (or the first 30 when the month is empty), with open-schedule gaps of 3+ days. */
export function agendaItems(events: CalendarEvent[], cursor: Date): AgendaItem[] {
	const ym = `${cursor.getFullYear()}-${pad2(cursor.getMonth() + 1)}`;
	const inMonth = events.filter((ev) => ev.startDate.startsWith(ym));
	const list = inMonth.length ? inMonth : events.slice(0, 30);
	const out: AgendaItem[] = [];
	list.forEach((ev, i) => {
		const s = parseIsoDate(ev.startDate);
		const e = parseIsoDate(ev.endDate || ev.startDate);
		const durationDays = s && e ? Math.max(1, Math.round((e.getTime() - s.getTime()) / DAY_MS) + 1) : 1;
		out.push({ type: 'event', ev, durationDays, barPct: Math.min(100, Math.max(18, durationDays * 14)) });
		const next = list[i + 1];
		const nextStart = next ? parseIsoDate(next.startDate) : null;
		if (e && nextStart) {
			const gap = Math.round((nextStart.getTime() - e.getTime()) / DAY_MS) - 1;
			if (gap >= 3) out.push({ type: 'gap', days: gap, key: `gap-${ev.id}-${i}` });
		}
	});
	return out;
}
