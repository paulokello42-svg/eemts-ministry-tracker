/**
 * Governance hub (Nation / Region / Continent / Global tab) rules, ported 1:1 from
 * assets/js/governance-hub.js: renderHeroAndKpis, renderUpcomingEventsCard, renderDirectorySection
 * and renderAnnualTargetsCard. Dates are local calendar dates, as in the hub.
 */
import { fmt, fmtDate, tr } from '../../i18n';
import type {
	DirectoryContinent,
	DirectoryNation,
	DirectoryRegion,
	GovernanceScope,
	ProgramTarget,
	ScopeType,
	UpcomingEvent,
} from '../../governance';

const str = (v: unknown): string => (v == null ? '' : String(v));
const n = (v: unknown): number => Number(v || 0);

export const pad2 = (x: number): string => String(x).padStart(2, '0');
export const toIsoDate = (dt: Date): string => `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
export const addDays = (dt: Date, days: number): Date => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + days);
export const startOfDay = (dt: Date): Date => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());

/** YYYY-MM-DD (or longer) → local Date, or null. */
export function parseIsoDate(value: unknown): Date | null {
	const raw = str(value);
	if (!raw) return null;
	const parts = raw.slice(0, 10).split('-');
	if (parts.length !== 3) return null;
	const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
	return Number.isNaN(dt.getTime()) ? null : dt;
}

/* ------------------------------------------------------------------ hero */

export function scopeEyebrow(scopeType: ScopeType): string {
	if (scopeType === 'nation') return 'NATIONAL MINISTRY';
	if (scopeType === 'region') return 'REGIONAL MINISTRY';
	if (scopeType === 'continent') return 'CONTINENTAL MINISTRY';
	return 'GLOBAL MINISTRY';
}

/** Landmass silhouette for the continent emblem (Africa by default). */
export function continentPath(name: unknown): string {
	const low = str(name).trim().toLowerCase();
	if (low.includes('asia')) return 'M13 16 L24 12 L36 15 L38 25 L31 32 L23 30 L17 24 Z';
	if (low.includes('europe')) return 'M15 24 L19 15 L29 12 L34 18 L28 25 L20 27 Z';
	if (low.includes('north america')) return 'M11 13 L25 11 L30 19 L23 27 L19 34 L14 23 Z';
	if (low.includes('latin') || low.includes('south america')) return 'M18 11 L27 14 L32 22 L26 36 L21 38 L19 25 Z';
	if (low.includes('oceania') || low.includes('pacific')) return 'M13 21 L24 18 L28 27 L18 31 Z M32 29 L37 31 L34 35 Z';
	return 'M21 12 L28 13 L32 20 L29 31 L24 37 L20 32 L18 22 L15 18 Z';
}

export interface MetaPill {
	cls: string;
	text: string;
}

/** Status / registration pills for a nation; nation, continent / region counts and leaders otherwise. */
export function metaPills(d: GovernanceScope): MetaPill[] {
	const p = d.profile ?? {};
	if (d.scopeType === 'nation') {
		const pills: MetaPill[] = [{ cls: 'eemts-badge-blue', text: `${str(p.multiplyingStatus) || 'Emerging Nation'}${p.multiplyingYear ? ` · ${str(p.multiplyingYear)}` : ''}` }];
		if (p.eeStartedYear) pills.push({ cls: 'eemts-soft-badge', text: `EE Since ${str(p.eeStartedYear)}` });
		pills.push({ cls: 'eemts-badge-green-soft', text: `${str(p.govRegStatus) || 'Registered NGO / FBO'}${p.govRegYear ? ` · ${str(p.govRegYear)}` : ''}` });
		if (p.govRegNumber) pills.push({ cls: 'eemts-soft-badge', text: `Ref: ${str(p.govRegNumber)}` });
		return pills;
	}
	const pills: MetaPill[] = [{ cls: 'eemts-badge-blue', text: `${(d.nations ?? []).length.toLocaleString()} Nations` }];
	if (d.scopeType === 'global') pills.push({ cls: 'eemts-badge-green-soft', text: `${(d.continents ?? []).length.toLocaleString()} Continents` });
	else if (d.scopeType === 'continent') pills.push({ cls: 'eemts-badge-green-soft', text: `${(d.regions ?? []).length.toLocaleString()} Regions` });
	(d.scopeLeaders ?? []).forEach((l) => pills.push({ cls: 'eemts-soft-badge', text: `${l.role}: ${l.name}` }));
	return pills;
}

export interface HeroKpi {
	icon: 'presentation' | 'users' | 'church' | 'bookOpenCheck';
	value: number;
	label: string;
}

export function heroKpis(d: GovernanceScope): HeroKpi[] {
	const s = d.stats ?? {};
	const f = (v: unknown): string => n(v).toLocaleString();
	return [
		{ icon: 'presentation', value: n(s.workshopsTotal), label: `${f(s.workshopsCompleted)} completed workshops` },
		{ icon: 'users', value: n(s.leadersEquipped), label: `${f(s.churchesMobilized)} local churches mobilized` },
		{ icon: 'church', value: n(s.implTotal), label: `${f(s.implOngoing)} ongoing · ${f(s.implGraduated)} graduated` },
		{ icon: 'bookOpenCheck', value: n(s.participantsReached), label: `${f(s.storiesCount)} stories captured` },
	];
}

/* ------------------------------------------------------------------ upcoming events */

export interface EventView {
	/** First day of the 7-day strip. */
	stripStart: Date;
	/** YYYY-MM-DD picked on the strip, or null for the default list. */
	selectedDate: string | null;
	/** YYYY-MM picked on the month bar, or 'ALL'. */
	monthFilter: string;
}

/** initializeEventStrip(): three days before today, or before the first event if it is in the future. */
export function initialEventView(events: UpcomingEvent[], today: Date): EventView {
	const now = startOfDay(today);
	let anchor = now;
	const first = parseIsoDate(events[0]?.startDate);
	if (first && first >= now) anchor = first;
	return { stripStart: addDays(anchor, -3), selectedDate: null, monthFilter: 'ALL' };
}

/** The "Today" button and the strip's reset: three days before today, no day or month picked. */
export const todayEventView = (today: Date): EventView => ({ stripStart: addDays(startOfDay(today), -3), selectedDate: null, monthFilter: 'ALL' });

/** Picking a month on the bar moves the strip to its first day. */
export function pickMonth(view: EventView, ym: string): EventView {
	const dt = parseIsoDate(`${ym}-01`);
	return { stripStart: dt ?? view.stripStart, selectedDate: null, monthFilter: ym };
}

/** Clicking a day toggles it. */
export const pickDay = (view: EventView, iso: string): EventView => ({ ...view, selectedDate: view.selectedDate === iso ? null : iso });

export const shiftWeek = (view: EventView, weeks: number): EventView => ({ ...view, stripStart: addDays(view.stripStart, 7 * weeks) });

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The 12-month bar for the focused year (no "All"); the real current month is marked. */
export function monthTabs(view: EventView, today: Date): Array<{ ym: string; label: string; active: boolean; current: boolean }> {
	const focus = (view.selectedDate && parseIsoDate(view.selectedDate)) || view.stripStart;
	const year = focus.getFullYear();
	const currentYm = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}`;
	return MONTH_NAMES.map((label, i) => {
		const ym = `${year}-${pad2(i + 1)}`;
		return { ym, label, active: view.monthFilter === ym, current: ym === currentYm };
	});
}

export interface StripDay {
	iso: string;
	weekday: string;
	day: string;
	isToday: boolean;
	isSelected: boolean;
	isWeekend: boolean;
	hasEvents: boolean;
}

export function stripDays(view: EventView, events: UpcomingEvent[], today: Date): StripDay[] {
	const todayIso = toIsoDate(startOfDay(today));
	const withEvents = new Set(events.map((e) => str(e.startDate).slice(0, 10)).filter(Boolean));
	return Array.from({ length: 7 }, (_, i) => {
		const dt = addDays(view.stripStart, i);
		const iso = toIsoDate(dt);
		const isToday = iso === todayIso;
		return {
			iso,
			weekday: isToday ? tr('Today') : fmtDate(dt, { weekday: 'short' }),
			day: pad2(dt.getDate()),
			isToday,
			isSelected: view.selectedDate ? view.selectedDate === iso : isToday,
			isWeekend: dt.getDay() === 0 || dt.getDay() === 6,
			hasEvents: withEvents.has(iso),
		};
	});
}

/**
 * Events for the current view: those on the picked day, else in the picked month, else the default
 * list (live today, then later this strip-week, then later; never older than 120 days; completed and
 * graduated left out), falling back to the last 16 events when that list is empty.
 */
export function filterUpcoming(events: UpcomingEvent[], view: EventView, today: Date): UpcomingEvent[] {
	const now = startOfDay(today);
	const todayIso = toIsoDate(now);
	const maxAgeIso = toIsoDate(addDays(now, -120));
	const span = (e: UpcomingEvent): [string, string] => {
		const s = str(e.startDate).slice(0, 10);
		return [s, str(e.endDate || s).slice(0, 10)];
	};
	if (view.selectedDate) {
		const day = view.selectedDate;
		return events.filter((e) => {
			const [s, en] = span(e);
			return s <= day && en >= day && (s >= maxAgeIso || s === day);
		});
	}
	if (view.monthFilter !== 'ALL') {
		return events.filter((e) => str(e.startDate).startsWith(view.monthFilter) || str(e.endDate).startsWith(view.monthFilter));
	}
	const weekStart = toIsoDate(view.stripStart);
	const weekEnd = toIsoDate(addDays(view.stripStart, 6));
	const live: UpcomingEvent[] = [];
	const thisWeek: UpcomingEvent[] = [];
	const later: UpcomingEvent[] = [];
	events.forEach((e) => {
		const [s, en] = span(e);
		const st = str(e.status);
		if (!(en >= todayIso && st !== 'Completed' && st !== 'Graduated' && s >= maxAgeIso)) return;
		if (s <= todayIso && en >= todayIso) live.push(e);
		else if (s >= weekStart && s <= weekEnd) thisWeek.push(e);
		else later.push(e);
	});
	const prioritized = [...live, ...thisWeek, ...later];
	return prioritized.length > 0 ? prioritized : events.slice(-16);
}

export function toneClass(e: UpcomingEvent): string {
	const st = str(e.status);
	if (e.eventKind === 'pinned') return 'is-tone-pinned';
	if (st === 'Completed' || st === 'Graduated') return 'is-tone-milestone';
	if (e.eventKind === 'implementation') return 'is-tone-implementation';
	return 'is-tone-workshop';
}

const shortDate = (dt: Date): string => fmtDate(dt, { month: 'short', day: 'numeric' });

export interface EventDates {
	/** "Mar 4" */
	start: string;
	/** " – Mar 6" for multi-day events, else '' (carousel card). */
	rangeEnd: string;
	/** "Mar 6", or the start year for one-day events (list row). */
	listEnd: string;
	/** "1 day" / "3 days" */
	duration: string;
}

export function eventDates(e: UpcomingEvent): EventDates {
	const sIso = str(e.startDate).slice(0, 10);
	const eIso = str(e.endDate || sIso).slice(0, 10);
	const s = parseIsoDate(sIso);
	const en = parseIsoDate(eIso);
	const days = s && en ? Math.max(1, Math.round((en.getTime() - s.getTime()) / 86400000) + 1) : 1;
	const multi = Boolean(en) && eIso !== sIso;
	return {
		start: s ? shortDate(s) : sIso,
		rangeEnd: multi && en ? ` – ${shortDate(en)}` : '',
		listEnd: multi && en ? shortDate(en) : s ? String(s.getFullYear()) : '',
		duration: days === 1 ? '1 day' : `${days} days`,
	};
}

export const eventMetric = (e: UpcomingEvent): string => str(e.detailMetric) || (e.eventKind === 'workshop' ? 'Training Workshop' : 'Church Implementation');

/* ------------------------------------------------------------------ directory */

export type DirectoryTab = 'continents' | 'regions' | 'nations';

/** loadScope(): continents first at global scope, regions first at continent scope. */
export function defaultDirectoryTab(scopeType: ScopeType): DirectoryTab {
	if (scopeType === 'global') return 'continents';
	if (scopeType === 'continent') return 'regions';
	return 'nations';
}

/** Which list the directory shows (a tab that does not apply to the scope shows nations). */
export function directoryList(scopeType: ScopeType, tab: DirectoryTab): DirectoryTab {
	if (scopeType === 'global' && tab === 'continents') return 'continents';
	if (scopeType === 'continent' && tab === 'regions') return 'regions';
	return 'nations';
}

const has = (hay: string, q: string): boolean => !q || hay.toLowerCase().includes(q);

export const filterContinents = (rows: DirectoryContinent[], query: string): DirectoryContinent[] => rows.filter((c) => has(str(c.continentName), query.trim().toLowerCase()));

export const filterRegions = (rows: DirectoryRegion[], query: string): DirectoryRegion[] => rows.filter((r) => has(`${str(r.regionName)} ${str(r.director)}`, query.trim().toLowerCase()));

export function filterNations(rows: DirectoryNation[], query: string): DirectoryNation[] {
	const q = query.trim().toLowerCase();
	return rows.filter((nat) => has([nat.nationName, nat.region, nat.continent, (nat.leadersList ?? []).map((l) => l.name).join(' ')].map(str).join(' '), q));
}

export function directoryHeading(scopeType: ScopeType): string {
	if (scopeType === 'global') return 'Continents & Nations';
	if (scopeType === 'continent') return 'Regions & Nations';
	return 'Nations & Leadership';
}

/* ------------------------------------------------------------------ annual targets */

export function targetsSummary(targets: ProgramTarget[]): { total: number; completed: number; pct: number } {
	const total = targets.reduce((s, t) => s + n(t.target), 0);
	const completed = targets.reduce((s, t) => s + n(t.completed), 0);
	return { total, completed, pct: total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0 };
}

export interface TargetBar {
	hasTarget: boolean;
	done: boolean;
	pct: number;
	width: number;
	/** Classic green once reached, else the program's brand colour. */
	color: string;
}

export function targetBar(t: ProgramTarget): TargetBar {
	const target = n(t.target);
	const pct = n(t.pct);
	const done = target > 0 && pct >= 100;
	return { hasTarget: target > 0, done, pct, width: target > 0 ? Math.min(100, pct) : 0, color: done ? '#34635c' : str(t.brandPrimary) || '#003595' };
}

/** A safe CSS colour from server data (hex only), else the fallback. */
export const safeColor = (value: unknown, fallback: string): string => (/^#[0-9a-f]{3,8}$/i.test(str(value).trim()) ? str(value).trim() : fallback);
