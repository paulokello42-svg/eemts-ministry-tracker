/**
 * Analytics (Dashboard) metrics, ported 1:1 from assets/js/analytics.js (render(), renderCharts(),
 * computeAndRenderLeaderboard()). Pure functions: the screen formats and draws what they return.
 *
 * Months are read from the `YYYY-MM` text of a date (parseYearMonth), never through `new Date()`, which
 * reads a date-only string as UTC midnight and so moved the 1st of every month into the previous month
 * for viewers west of UTC (6.9.7). "Today" for overdue graduations is the UTC date, as in analytics.js.
 */
import type { AnalyticsInput, CategoryLabels } from '../../legacy';
import { num, todayIso } from '../../records/model';
import type { RollupSummaryResponse } from '../../runtime/scaleClient';

type Row = Record<string, unknown>;

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Implementation statuses in the order of the lifecycle doughnut. */
export const LIFECYCLE_STATUSES = ['Scheduled', 'Currently Ongoing', 'Graduated', 'Halted'] as const;

const str = (v: unknown): string => (v == null ? '' : String(v));

/** Groups free-text halt reasons into the four common obstacle families (analytics.js categorizeObstacle). */
export function categorizeObstacle(rawText: unknown): string {
	const clean = str(rawText).trim();
	if (!clean) return '';
	const t = clean.toLowerCase();
	if (t.includes('book') || /\babs?\b/.test(t) || t.includes('stock') || t.includes('material') || t.includes('print') || t.includes('manual')) {
		return 'Insufficient Ministry Materials';
	}
	if (t.includes('teacher') || t.includes('pastor') || t.includes('leader') || t.includes('travel') || t.includes('sick') || t.includes('busy') || t.includes('time') || t.includes('transfer')) {
		return 'Teacher / Leadership Availability';
	}
	if (t.includes('fund') || t.includes('money') || t.includes('financ') || t.includes('budget') || t.includes('cost')) {
		return 'Financial / Funding Constraints';
	}
	if (t.includes('school') || t.includes('exam') || t.includes('holiday') || t.includes('vacation') || t.includes('term')) {
		return 'School Calendar / Holidays';
	}
	return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Year and month (0-11) of a date. A `YYYY-MM[-DD]` value is read as written, so the viewer's timezone
 * can never move it into another month; anything else falls back to the Date parser (local time).
 */
export function parseYearMonth(dateStr: unknown): { year: number; month: number } | null {
	const s = str(dateStr).trim();
	if (!s) return null;
	const iso = /^(\d{4})-(\d{1,2})(?=$|[-T\s])/.exec(s);
	if (iso) {
		const month = Number(iso[2]) - 1;
		return month >= 0 && month <= 11 ? { year: Number(iso[1]), month } : null;
	}
	const d = new Date(s);
	return Number.isNaN(d.getTime()) ? null : { year: d.getFullYear(), month: d.getMonth() };
}

/** Month index (0-11) of a date string, or -1. */
export function parseSafeMonth(dateStr: unknown): number {
	const ym = parseYearMonth(dateStr);
	return ym ? ym.month : -1;
}

/** A month as one running number (year * 12 + month), so ranges of months compare as integers. */
export const monthNumber = (ym: { year: number; month: number }): number => ym.year * 12 + ym.month;

/** Running month number of a date string, or -1. */
export function monthNumberOf(dateStr: unknown): number {
	const ym = parseYearMonth(dateStr);
	return ym ? monthNumber(ym) : -1;
}

/**
 * Why the trajectory chart has no bars (6.11.1). It counts people trained in Completed workshops and
 * children reached by Ongoing or Graduated classes, so a period full of scheduled records draws nothing.
 * `overdueWorkshops` are open workshops whose last day (end date, else start date) is before `todayIso`.
 */
export interface TrajectoryEmptyHint {
	openWorkshops: number;
	overdueWorkshops: number;
	scheduledClasses: number;
}

export function trajectoryEmptyHint(
	workshops: Array<Record<string, unknown>>,
	implementations: Array<Record<string, unknown>>,
	todayIso: string,
): TrajectoryEmptyHint {
	let openWorkshops = 0;
	let overdueWorkshops = 0;
	for (const w of workshops) {
		const status = str(w.status);
		if (status === 'Completed' || status === 'Cancelled') continue;
		openWorkshops += 1;
		const last = str(w.endDate || w.startDate).slice(0, 10);
		if (/^\d{4}-\d{2}-\d{2}$/.test(last) && last < todayIso) overdueWorkshops += 1;
	}
	const scheduledClasses = implementations.filter((i) => str(i.status) === 'Scheduled').length;
	return { openWorkshops, overdueWorkshops, scheduledClasses };
}

/**
 * How the monthly charts group time (6.9.7). Records within one calendar year show Jan-Dec; a longer
 * period shows each month with its year (up to 24 months), then quarters, so March 2024 and March 2025
 * are never added together.
 */
export interface TimeBuckets {
	mode: 'months' | 'year-months' | 'quarters';
	/** Running month number (monthNumber) where the first bucket starts. */
	start: number;
	/** Months per bucket: 1, or 3 for quarters. */
	span: number;
	count: number;
}

export function timeBuckets(monthNumbers: number[], now: Date): TimeBuckets {
	let min = Infinity;
	let max = -Infinity;
	for (const n of monthNumbers) {
		if (n < 0) continue;
		if (n < min) min = n;
		if (n > max) max = n;
	}
	if (min === Infinity) return { mode: 'months', start: now.getFullYear() * 12, span: 1, count: 12 };
	if (Math.floor(min / 12) === Math.floor(max / 12)) return { mode: 'months', start: Math.floor(min / 12) * 12, span: 1, count: 12 };
	if (max - min + 1 <= 24) return { mode: 'year-months', start: min, span: 1, count: max - min + 1 };
	const firstQuarter = Math.floor(min / 3);
	return { mode: 'quarters', start: firstQuarter * 3, span: 3, count: Math.floor(max / 3) - firstQuarter + 1 };
}

/**
 * The months the charts accept (6.11.1): from 1960 to the end of two years ahead (the record forms and the
 * server accept the same years). A mistyped year such as
 * 2908 would otherwise stretch "All Time" over centuries and squeeze every real bar into one sliver.
 */
export function plausibleMonthRange(now: Date): { first: number; last: number } {
	return { first: 1960 * 12, last: (now.getFullYear() + 2) * 12 + 11 };
}

/** A single record left out of a time chart because its stored date is outside plausibleMonthRange(). */
export interface OutOfRangeRecord {
	code: string;
	kind: 'workshop' | 'implementation';
	date: string;
	field: 'start' | 'grad';
}

/** Records left out of the charts because their date is outside plausibleMonthRange(). */
export interface OutOfRangeDates {
	count: number;
	/** Up to five record codes, so they can be found and fixed. */
	codes: string[];
	/** Detailed entries (up to five) showing the exact field and date value so users can verify or open them directly. */
	items: OutOfRangeRecord[];
}

/** Bucket index of a running month number, or -1 when it falls outside the buckets. */
export function bucketIndex(b: TimeBuckets, n: number): number {
	if (n < 0) return -1;
	const i = Math.floor((n - b.start) / b.span);
	return i >= 0 && i < b.count ? i : -1;
}

/** The axis label of a bucket in the given locale: "Mar", "Mar 25" or localized quarter ("Q1 2025", "T1 2025", etc.). */
export function bucketLabel(b: TimeBuckets, i: number, locale = 'en-US'): string {
	const n = b.start + i * b.span;
	const year = Math.floor(n / 12);
	const month = n % 12;
	if (b.mode === 'quarters') {
		const q = Math.floor(month / 3) + 1;
		const low = locale.toLowerCase();
		if (low.startsWith('fr') || low.startsWith('es') || low.startsWith('pt')) return `T${q} ${year}`;
		if (low === 'sw') return `R${q} ${year}`;
		if (low.startsWith('zh')) return `第${q}季度 ${year}`;
		if (low.startsWith('ar')) return `الربع ${q} ${year}`;
		return `Q${q} ${year}`;
	}
	const opts: Intl.DateTimeFormatOptions = b.mode === 'months' ? { month: 'short' } : { month: 'short', year: '2-digit' };
	try {
		return new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' }).format(new Date(Date.UTC(year, month, 15)));
	} catch {
		const short = MONTHS[month]!;
		return b.mode === 'months' ? short : `${short} ${String(year).slice(-2)}`;
	}
}

/** Children an implementation counts as reached: graduates once graduated, the target while ongoing. */
const reachedBy = (i: Row): number =>
	i.status === 'Graduated' ? num(i.gradChildren) : i.status === 'Currently Ongoing' ? num(i.targetChildren) : 0;

export type KpiKey = 'ws' | 'ldr' | 'chr' | 'rch';
export interface Kpi {
	key: KpiKey;
	icon: 'presentation' | 'users' | 'building' | 'bookOpenCheck';
	value: number;
	label: string;
}

export type GaugeMode = 'activation' | 'discipleship' | 'retention';
export interface GaugeMetric {
	title: string;
	sub: string;
	pct: number;
	centerSub: string;
	note: string;
}

export type HealthMetric = 'activation' | 'discipleship' | 'retention' | 'multiplier';
export interface HealthPanel {
	metric: HealthMetric;
	big: string;
	title: string;
	math: string;
	detail: string;
	icon: 'rocket' | 'graduation' | 'shieldAlert' | 'trendingUp';
}

export interface StoryTracker {
	status: string;
	coveragePct: number;
	/** The coverage bar turns amber below 50% when there are completed events. */
	isLow: boolean;
	headline: string;
	wsCount: string;
	wsSub: string;
	implCount: string;
	implSub: string;
}

/** Per-bucket series for the monthly charts; every array has one entry per bucket. */
export interface MonthlySeries {
	buckets: TimeBuckets;
	/** Axis labels, one per bucket, in the active locale. */
	labels: string[];
	trained: number[];
	churchesTrained: number[];
	reached: number[];
	churchesLaunching: number[];
	/** Peak bucket: most people trained, then most reached (the current month when there is no activity, or -1). */
	peakIdx: number;
	/** The largest single value in either people series (0 = nothing to draw). */
	maxMonthVal: number;
	/** Records whose date is outside plausibleMonthRange() across plotted workshops/implementations (6.11.1). */
	outOfRange: OutOfRangeDates;
	/** Out-of-range records that would otherwise be plotted on the Monthly Church Mobilization chart. */
	churchOutOfRange: OutOfRangeDates;
}

/** 12-month Jan–Dec stacked series for the main Global Ministry hero chart. */
export interface HeroMonthlySeries {
	labels: string[];
	reached: number[];
	trained: number[];
	peakIdx: number;
	peakTotal: number;
	maxMonthVal: number;
	/** Out-of-range records that would otherwise be plotted on the Global Ministry chart. */
	outOfRange: OutOfRangeDates;
}

/** One programme (or nation) in the contributors chart. Trained and reached are different units, so they stay separate (6.10.0, audit A3). */
export interface ContributorEntry {
	label: string;
	trained: number;
	reached: number;
}

export interface Contributors {
	groupByProgram: boolean;
	entries: ContributorEntry[];
}

export interface LeaderRow {
	nation: string;
	ws: number;
	chImpl: number;
	beingTaught: number;
	graduated: number;
	dueGrad: number;
	penalty: number;
	score: number;
}
export type LeaderSortKey = 'score' | 'chImpl' | 'beingTaught' | 'graduated' | 'ws';

export interface AnalyticsModel {
	kpis: Kpi[];
	peakMonth: string;
	peakText: string;
	wsCompRate: number;
	secondaryText: string;
	story: StoryTracker;
	gauge: Record<GaugeMode, GaugeMetric>;
	ongoingReached: number;
	gradReached: number;
	health: HealthPanel[];
	monthly: MonthlySeries;
	heroMonthly: HeroMonthlySeries;
	statusCounts: Record<(typeof LIFECYCLE_STATUSES)[number], number>;
	totalImpl: number;
	contributors: Contributors;
	leaderboard: LeaderRow[];
}

/** Ranks nations with at least one completed workshop; the top 10 by composite score. */
export function computeLeaderboard(completedWs: Row[], implList: Row[], today: string): LeaderRow[] {
	const stats: Record<string, Omit<LeaderRow, 'penalty' | 'score'>> = {};
	completedWs.forEach((w) => {
		const nation = str(w.nation);
		if (!nation) return;
		stats[nation] ??= { nation, ws: 0, chImpl: 0, beingTaught: 0, graduated: 0, dueGrad: 0 };
		stats[nation].ws += 1;
	});
	implList.forEach((i) => {
		const s = stats[str(i.nation)];
		if (!i.nation || !s) return;
		if (i.status !== 'Halted') s.chImpl += 1;
		if (i.status === 'Currently Ongoing') {
			s.beingTaught += num(i.targetChildren);
			if (i.distDate && str(i.distDate) < today) s.dueGrad += 1;
		} else if (i.status === 'Graduated') {
			s.graduated += num(i.gradChildren);
		}
	});
	return Object.values(stats)
		.filter((item) => item.ws > 0)
		.map((item) => {
			const penalty = item.dueGrad * 50;
			const score = item.chImpl * 100 + item.beingTaught * 10 + item.graduated * 5 + item.ws * 1 - penalty;
			return { ...item, penalty, score };
		})
		.sort((a, b) => b.score - a.score)
		.slice(0, 10);
}

export function sortLeaderboard(rows: LeaderRow[], key: LeaderSortKey): LeaderRow[] {
	return [...rows].sort((a, b) => (b[key] ?? 0) - (a[key] ?? 0));
}

/** Score bar width (4-100%) relative to the best positive score. */
export function scoreBarPct(row: LeaderRow, rows: LeaderRow[]): number {
	const maxScore = Math.max(1, ...rows.map((r) => Math.max(0, r.score)));
	return Math.max(4, Math.min(100, Math.round((Math.max(0, row.score) / maxScore) * 100)));
}

/**
 * The "Export Top 10" CSV in the order shown (`shown`, default the score order). Rank is always the
 * performance-score rank (6.10.0, audit R1).
 */
export function leaderboardCsv(ranked: LeaderRow[], shown: LeaderRow[] = ranked): string {
	const headers = ['Rank', 'Nation', 'Churches_Implementing', 'Ongoing_Taught', 'Graduated', 'Completed_Workshops', 'Graduations_Due', 'Performance_Score'];
	const rank = new Map(ranked.map((r, i) => [r.nation, i + 1] as const));
	const lines = [headers.join(',')];
	shown.forEach((r) => {
		lines.push([rank.get(r.nation) ?? '', `"${r.nation.replace(/"/g, '""')}"`, r.chImpl, r.beingTaught, r.graduated, r.ws, r.dueGrad, r.score].join(','));
	});
	return lines.join('\n');
}

export function gaugeSegments(pct: number, total = 15): Array<{ x1: string; y1: string; x2: string; y2: string; active: boolean }> {
	const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
	const activeSegs = Math.round((clamped / 100) * total);
	const cx = 120;
	const cy = 112;
	const rInner = 68;
	const rOuter = 94;
	return Array.from({ length: total }, (_, i) => {
		const rad = ((180 - i * (180 / (total - 1))) * Math.PI) / 180;
		return {
			x1: (cx + rInner * Math.cos(rad)).toFixed(1),
			y1: (cy - rInner * Math.sin(rad)).toFixed(1),
			x2: (cx + rOuter * Math.cos(rad)).toFixed(1),
			y2: (cy - rOuter * Math.sin(rad)).toFixed(1),
			active: i < activeSegs,
		};
	});
}

const fmtNumLoc = (val: number, locale: string): string => {
	try {
		return Number(val).toLocaleString(locale);
	} catch {
		return Number(val).toLocaleString('en-US');
	}
};

/**
 * Everything the Analytics screen shows. `translate` is applied where analytics.js translated text
 * before inserting it as HTML (the obstacle name in the retention card), while `fullTranslate`
 * localizes every dynamic KPI, gauge, health panel, and Story Tracker string for the UI.
 */
export function computeAnalytics(
	input: Pick<AnalyticsInput, 'workshops' | 'implementations' | 'categoryLabels' | 'activeProgramId'>,
	now: Date = new Date(),
	translate: (text: string) => string = (t) => t,
	locale = 'en-US',
	fullTranslate: (text: string) => string = (t) => t,
): AnalyticsModel {
	const tx = fullTranslate;
	const fn = (val: number) => fmtNumLoc(val, locale);
	const labels: CategoryLabels = input.categoryLabels;
	const wsList = input.workshops || [];
	const implList = input.implementations || [];

	const activeWs = wsList.filter((w) => w.status !== 'Cancelled');
	const completedWs = activeWs.filter((w) => w.status === 'Completed');
	const leadersTrained = completedWs.reduce((s, w) => s + num(w.participants), 0);
	const churchesTrained = completedWs.reduce((s, w) => s + num(w.churches), 0);
	const storiesCount = [...activeWs, ...implList].reduce((s, r) => s + num(r.storyCount), 0);

	const ongoingImpl = implList.filter((i) => i.status === 'Currently Ongoing');
	const gradImpl = implList.filter((i) => i.status === 'Graduated');
	const ongoingReached = ongoingImpl.reduce((s, i) => s + num(i.targetChildren), 0);
	const gradReached = gradImpl.reduce((s, i) => s + num(i.gradChildren), 0);
	const reachedCount = ongoingReached + gradReached;
	const abImplGiven = implList.filter((i) => i.status !== 'Halted').reduce((s, i) => s + num(i.abIssued), 0);
	const wsCompRate = activeWs.length > 0 ? Math.round((completedWs.length / activeWs.length) * 100) : 0;

	const kpis: Kpi[] = [
		{ key: 'ws', icon: 'presentation', value: activeWs.length, label: `${tx('Active workshops')} (${fn(completedWs.length)} ${tx('completed')})` },
		{ key: 'ldr', icon: 'users', value: leadersTrained, label: `${tx(labels.participant_term)} ${tx('equipped')}` },
		{ key: 'chr', icon: 'building', value: churchesTrained, label: tx('Local churches mobilized') },
		{ key: 'rch', icon: 'bookOpenCheck', value: reachedCount, label: `${tx(labels.reached_label)} (${fn(storiesCount)} ${tx('stories')})` },
	];

	// Monthly series (the trajectory headline and the charts share them), bucketed by period.
	const range = plausibleMonthRange(now);
	const emptyOut = (): OutOfRangeDates => ({ count: 0, codes: [], items: [] });
	const outOfRange = emptyOut();
	const heroOutOfRange = emptyOut();
	const churchOutOfRange = emptyOut();
	const recordOut = (bucket: OutOfRangeDates, item: OutOfRangeRecord): void => {
		bucket.count += 1;
		if (item.code && bucket.codes.length < 5) {
			bucket.codes.push(item.code);
			bucket.items.push(item);
		}
	};
	const pickImplDate = (i: Row): { raw: string; field: 'grad' | 'start'; monthNum: number } => {
		const distRaw = str(i.distDate).trim();
		const distMonth = monthNumberOf(distRaw);
		if (distMonth >= 0) return { raw: distRaw.slice(0, 10), field: 'grad', monthNum: distMonth };
		const startRaw = str(i.startDate).trim();
		return { raw: startRaw.slice(0, 10), field: 'start', monthNum: monthNumberOf(startRaw) };
	};
	const checkDate = (
		n: number,
		item: OutOfRangeRecord,
		includeGeneral: boolean,
		includeHero: boolean,
		includeChurch: boolean,
	): number => {
		if (n < 0 || (n >= range.first && n <= range.last)) return n;
		if (includeGeneral) recordOut(outOfRange, item);
		if (includeHero) recordOut(heroOutOfRange, item);
		if (includeChurch) recordOut(churchOutOfRange, item);
		return -1;
	};
	const wsMonths = completedWs.map((w) => {
		const raw = str(w.startDate).trim().slice(0, 10);
		return checkDate(
			monthNumberOf(raw),
			{ code: str(w.code), kind: 'workshop', date: raw, field: 'start' },
			true,
			num(w.participants) > 0,
			num(w.churches) > 0,
		);
	});
	const implMonths = implList.map((i) => {
		const picked = pickImplDate(i);
		const isNotHalted = i.status !== 'Halted';
		const contributesHero = reachedBy(i) > 0;
		return checkDate(
			picked.monthNum,
			{ code: str(i.code), kind: 'implementation', date: picked.raw, field: picked.field },
			isNotHalted,
			contributesHero,
			isNotHalted,
		);
	});
	const buckets = timeBuckets([...wsMonths, ...implMonths], now);
	const trained = Array<number>(buckets.count).fill(0);
	const churchesTrainedM = Array<number>(buckets.count).fill(0);
	const reached = Array<number>(buckets.count).fill(0);
	const churchesLaunching = Array<number>(buckets.count).fill(0);
	const heroTrained = Array<number>(12).fill(0);
	const heroReached = Array<number>(12).fill(0);
	completedWs.forEach((w, idx) => {
		const mNum = wsMonths[idx]!;
		const b = bucketIndex(buckets, mNum);
		const count = num(w.participants);
		if (b >= 0) {
			trained[b]! += count;
			churchesTrainedM[b]! += num(w.churches);
		}
		if (mNum >= 0) heroTrained[mNum % 12]! += count;
	});
	implList.forEach((i, idx) => {
		const mNum = implMonths[idx]!;
		const b = bucketIndex(buckets, mNum);
		const reach = reachedBy(i);
		if (b >= 0) {
			reached[b]! += reach;
			if (i.status !== 'Halted') churchesLaunching[b]! += 1;
		}
		if (mNum >= 0) heroReached[mNum % 12]! += reach;
	});
	const bucketLabels = Array.from({ length: buckets.count }, (_, i) => bucketLabel(buckets, i, locale));
	const maxMonthVal = Math.max(0, ...trained, ...reached);
	// Trained and reached are different units for time-bucketed charts; hero monthly calendar stacks them Jan-Dec.
	let bestIdx = 0;
	trained.forEach((v, idx) => {
		if (v > trained[bestIdx]! || (v === trained[bestIdx]! && reached[idx]! > reached[bestIdx]!)) bestIdx = idx;
	});
	const peakIdx = maxMonthVal > 0 ? bestIdx : bucketIndex(buckets, monthNumber({ year: now.getFullYear(), month: now.getMonth() }));

	const heroBucketSpec: TimeBuckets = { mode: 'months', start: now.getFullYear() * 12, span: 1, count: 12 };
	const heroLabels = Array.from({ length: 12 }, (_, i) => bucketLabel(heroBucketSpec, i, locale));
	let heroBestIdx = 0;
	let heroMaxVal = 0;
	for (let i = 0; i < 12; i += 1) {
		const total = heroReached[i]! + heroTrained[i]!;
		if (total > heroMaxVal || (total === heroMaxVal && total > 0 && heroTrained[i]! > heroTrained[heroBestIdx]!)) {
			heroMaxVal = total;
			heroBestIdx = i;
		}
	}
	const heroPeakIdx = heroMaxVal > 0 ? heroBestIdx : now.getMonth();
	const heroPeakMonthIdx = heroMaxVal > 0 ? heroPeakIdx : -1;

	const gradShare = reachedCount > 0 ? Math.round((gradReached / reachedCount) * 100) : 0;

	// Story Tracker.
	const wsStories = activeWs.reduce((s, w) => s + num(w.storyCount), 0);
	const wsWithStories = completedWs.filter((w) => num(w.storyCount) > 0).length;
	const implStories = implList.reduce((s, i) => s + num(i.storyCount), 0);
	const implWithStories = gradImpl.filter((i) => num(i.storyCount) > 0).length;
	const totalDoneEvents = completedWs.length + gradImpl.length;
	const totalEventsWithStories = wsWithStories + implWithStories;
	const missingStoryEvents = Math.max(0, totalDoneEvents - totalEventsWithStories);
	const coveragePct = totalDoneEvents > 0 ? Math.min(100, Math.round((totalEventsWithStories / totalDoneEvents) * 100)) : 0;
	const missingWs = Math.max(0, completedWs.length - wsWithStories);
	const missingImpl = Math.max(0, gradImpl.length - implWithStories);
	let storyStatus: string;
	if (totalDoneEvents === 0) {
		storyStatus = tx('No completed training events in this period');
	} else if (missingStoryEvents > 0) {
		const parts: string[] = [];
		if (missingWs > 0) parts.push(`${fn(missingWs)} ${tx(missingWs === 1 ? 'workshop' : 'workshops')}`);
		if (missingImpl > 0) parts.push(`${fn(missingImpl)} ${tx(missingImpl === 1 ? 'implementation' : 'implementations')}`);
		storyStatus = `${parts.join(' & ')} ${tx('missing stories')}`;
	} else {
		storyStatus = tx('100% of completed events have stories');
	}

	// Ministry health.
	const uniqueImplChurches = new Set(
		implList.filter((i) => i.status !== 'Halted' && i.church).map((i) => `${str(i.nation)}::${str(i.church).trim().toLowerCase()}`),
	).size;
	const healthActivation = churchesTrained > 0 ? Math.round((uniqueImplChurches / churchesTrained) * 100) : 0;

	const earliestWsByNation: Record<string, number> = {};
	completedWs.forEach((w) => {
		const nation = str(w.nation);
		if (!nation || !w.startDate) return;
		const ts = new Date(str(w.endDate || w.startDate)).getTime();
		if (Number.isNaN(ts)) return;
		const prev = earliestWsByNation[nation];
		if (!prev || ts < prev) earliestWsByNation[nation] = ts;
	});
	let launchDaysSum = 0;
	let launchCount = 0;
	implList.forEach((i) => {
		const first = earliestWsByNation[str(i.nation)];
		if (!i.nation || !i.startDate || !first) return;
		const startTs = new Date(str(i.startDate)).getTime();
		if (Number.isNaN(startTs)) return;
		const diffDays = Math.round((startTs - first) / 86400000);
		if (diffDays >= 0 && diffDays <= 730) {
			launchDaysSum += diffDays;
			launchCount += 1;
		}
	});
	const avgVelocity = launchCount > 0 ? Math.round(launchDaysSum / launchCount) : 0;

	const gradTargetBase = gradImpl.reduce((s, i) => s + (num(i.actualEnrolled) || num(i.targetChildren)), 0);
	const healthDiscipleship = gradTargetBase > 0 ? Math.round((gradReached / gradTargetBase) * 100) : 0;

	const finishedChoices = gradImpl.filter((i) => i.continuing === 'Yes' || i.continuing === 'No');
	const continuingYes = finishedChoices.filter((i) => i.continuing === 'Yes').length;
	const healthRetention = finishedChoices.length > 0 ? Math.round((continuingYes / finishedChoices.length) * 100) : 0;

	const obstacleCounts: Record<string, number> = {};
	implList.forEach((i) => {
		if ((i.status === 'Halted' || i.continuing === 'No') && i.haltReason) {
			const cat = categorizeObstacle(i.haltReason);
			if (cat) obstacleCounts[cat] = (obstacleCounts[cat] || 0) + 1;
		}
	});
	const topObstacle = Object.entries(obstacleCounts).sort((a, b) => b[1] - a[1])[0];

	const leaderMultiplier = leadersTrained > 0 ? (gradReached / leadersTrained).toFixed(2) : '0.00';
	const materialRatio = reachedCount > 0 ? (abImplGiven / reachedCount).toFixed(2) : '0.00';

	const gauge: Record<GaugeMode, GaugeMetric> = {
		activation: {
			title: tx('Church Activation'),
			sub: tx('Trained churches launching classes'),
			pct: healthActivation,
			centerSub: launchCount > 0 ? `${tx('Avg.')} ${fn(avgVelocity)}${tx('d launch')}` : `${fn(uniqueImplChurches)}/${fn(churchesTrained)} ${tx('churches')}`,
			note: `${fn(uniqueImplChurches)} ${tx('of')} ${fn(churchesTrained)} ${tx('trained churches have launched active implementations.')}`,
		},
		discipleship: {
			title: `${tx(labels.participant_term)} ${tx('Discipleship')}`,
			sub: tx('Graduation rate vs. enrolled target'),
			pct: healthDiscipleship,
			centerSub: `${fn(gradImpl.length)} ${tx('grad. classes')}`,
			note: `${fn(gradReached)} ${tx('graduated out of')} ${fn(gradTargetBase)} ${tx('enrolled target.')}`,
		},
		retention: {
			title: tx('Church Retention'),
			sub: tx('Returning for subsequent semesters'),
			pct: healthRetention,
			centerSub: `${fn(continuingYes)}/${fn(finishedChoices.length)} ${tx('returning')}`,
			note: `${tx('Primary obstacle')}: ${topObstacle ? translate(topObstacle[0]) : tx('None logged')}`,
		},
	};

	const health: HealthPanel[] = [
		{
			metric: 'activation',
			big: `${healthActivation}%`,
			title: tx('Church Activation'),
			math: `${fn(uniqueImplChurches)} / ${fn(churchesTrained)} ${tx('launched')}`,
			detail: launchCount > 0 ? `${tx('Avg.')} ${fn(avgVelocity)} ${tx('days to launch')}` : tx('Launch velocity awaiting dates'),
			icon: 'rocket',
		},
		{
			metric: 'discipleship',
			big: `${healthDiscipleship}%`,
			title: `${tx(labels.participant_term)} ${tx('Discipleship')}`,
			math: `${fn(gradReached)} / ${fn(gradTargetBase)} ${tx('graduated')}`,
			detail: `${fn(gradImpl.length)} ${tx('graduated semesters')}`,
			icon: 'graduation',
		},
		{
			metric: 'retention',
			big: `${healthRetention}%`,
			title: tx('Church Retention'),
			math: `${fn(continuingYes)} / ${fn(finishedChoices.length)} ${tx('continuing')}`,
			detail: `${tx('Obstacle')}: ${topObstacle ? `${translate(topObstacle[0])} (${topObstacle[1]})` : translate('No obstacles logged')}`,
			icon: 'shieldAlert',
		},
		{
			metric: 'multiplier',
			big: `${leaderMultiplier}x`,
			title: tx('Leader Multiplier'),
			math: `${fn(gradReached)} ${tx('grads')} / ${fn(leadersTrained)} ${tx('leaders')}`,
			detail: `${tx('Material Ratio')}: ${materialRatio}:1`,
			icon: 'trendingUp',
		},
	];

	// Lifecycle doughnut.
	const statusCounts = { Scheduled: 0, 'Currently Ongoing': 0, Graduated: 0, Halted: 0 };
	implList.forEach((i) => {
		const s = str(i.status);
		if (Object.prototype.hasOwnProperty.call(statusCounts, s)) statusCounts[s as keyof typeof statusCounts] += 1;
	});

	// Top contributors: by program when no program is selected, else by nation.
	const groupByProgram = !input.activeProgramId;
	const byKey: Record<string, ContributorEntry> = {};
	const entryFor = (k: string): ContributorEntry => (byKey[k] ??= { label: k, trained: 0, reached: 0 });
	completedWs.forEach((w) => {
		entryFor(groupByProgram ? str(w.programName) || 'EE Program' : str(w.nation) || 'Unknown').trained += num(w.participants);
	});
	implList.forEach((i) => {
		const reach = reachedBy(i);
		if (reach > 0) entryFor(groupByProgram ? str(i.programName) || 'EE Program' : str(i.nation) || 'Unknown').reached += reach;
	});
	// The six with the most people involved are shown; the chart draws trained and reached as two series.
	const entries = Object.values(byKey)
		.filter((e) => e.trained > 0 || e.reached > 0)
		.sort((a, b) => b.trained + b.reached - (a.trained + a.reached))
		.slice(0, 6);

	return {
		kpis,
		peakMonth: heroPeakMonthIdx >= 0 ? heroLabels[heroPeakMonthIdx]! : '—',
		peakText: heroMaxVal > 0 ? `${fn(heroMaxVal)} ${translate('peak impact')}` : translate('No monthly peak yet'),
		wsCompRate,
		secondaryText: reachedCount > 0 ? `${gradShare}% ${tx('graduated')}` : `${fn(ongoingImpl.length)} ${tx('ongoing')}`,
		story: {
			status: storyStatus,
			coveragePct,
			isLow: totalDoneEvents > 0 && coveragePct < 50,
			headline: `${fn(storiesCount)} ${tx(storiesCount === 1 ? 'Story Submitted' : 'Stories Submitted')}`,
			wsCount: `${fn(wsStories)} ${tx('stories')}`,
			wsSub: `${fn(wsWithStories)} / ${fn(completedWs.length)} ${tx('completed')}`,
			implCount: `${fn(implStories)} ${tx('stories')}`,
			implSub: `${fn(implWithStories)} / ${fn(gradImpl.length)} ${tx('graduated')}`,
		},
		gauge,
		ongoingReached,
		gradReached,
		health,
		monthly: { buckets, labels: bucketLabels, trained, churchesTrained: churchesTrainedM, reached, churchesLaunching, peakIdx, maxMonthVal, outOfRange, churchOutOfRange },
		heroMonthly: { labels: heroLabels, reached: heroReached, trained: heroTrained, peakIdx: heroPeakIdx, peakTotal: heroMaxVal, maxMonthVal: heroMaxVal, outOfRange: heroOutOfRange },
		statusCounts,
		totalImpl: implList.length,
		contributors: { groupByProgram, entries },
		leaderboard: computeLeaderboard(completedWs, implList, todayIso(now)),
	};
}

export interface RollupAnalyticsOptions {
	categoryLabels: CategoryLabels;
	activeProgramId: number | string | null;
	nationNamesById?: Record<number, string>;
	programNamesById?: Record<number, string>;
	now?: Date;
	translate?: (text: string) => string;
	fullTranslate?: (text: string) => string;
	locale?: string;
}

/**
 * Converts a pre-aggregated /v2/rollups/summary response into the exact AnalyticsModel
 * used by AnalyticsScreen without iterating raw workshop or implementation arrays.
 */
export function rollupSummaryToAnalytics(
	summary: RollupSummaryResponse,
	options: RollupAnalyticsOptions,
): AnalyticsModel {
	const now = options.now ?? new Date();
	const translate = options.translate ?? ((t: string) => t);
	const tx = options.fullTranslate ?? ((t: string) => t);
	const locale = options.locale ?? 'en-US';
	const fn = (val: number) => fmtNumLoc(val, locale);
	const labels = options.categoryLabels;
	const k = summary.kpis;
	const nationNames = options.nationNamesById ?? {};
	const programNames = options.programNamesById ?? {};

	const wsTotal = num(k.ws_total);
	const wsCompleted = num(k.ws_completed);
	const wsCancelled = num(k.ws_cancelled);
	const activeWsCount = Math.max(0, wsTotal - wsCancelled);
	const wsChurches = num(k.ws_churches);
	const leadersTrained = num(k.ws_participants);
	const storiesCount = num(k.stories_total);

	const implTotal = num(k.impl_total);
	const implOngoing = num(k.impl_ongoing);
	const implGraduated = num(k.impl_graduated);
	const implHalted = num(k.impl_halted);
	const implScheduled = Math.max(0, implTotal - implOngoing - implGraduated - implHalted);
	const implEnrolled = num(k.impl_enrolled);
	const gradReached = num(k.impl_graduated_pax);
	const ongoingReached = Math.max(0, implEnrolled - gradReached);
	const reachedCount = ongoingReached + gradReached;
	const implMaterialsIssued = num(k.impl_materials_issued);
	const activeImplCount = Math.max(0, implTotal - implHalted);
	const wsCompRate = activeWsCount > 0 ? Math.round((wsCompleted / activeWsCount) * 100) : 0;

	const kpis: Kpi[] = [
		{ key: 'ws', icon: 'presentation', value: activeWsCount, label: `${tx('Active workshops')} (${fn(wsCompleted)} ${tx('completed')})` },
		{ key: 'ldr', icon: 'users', value: leadersTrained, label: `${tx(labels.participant_term)} ${tx('equipped')}` },
		{ key: 'chr', icon: 'building', value: wsChurches, label: tx('Local churches mobilized') },
		{ key: 'rch', icon: 'bookOpenCheck', value: reachedCount, label: `${tx(labels.reached_label)} (${fn(storiesCount)} ${tx('stories')})` },
	];

	const trend = Array.isArray(summary.monthlyTrend) ? summary.monthlyTrend : [];
	const monthNums = trend.map((pt) => monthNumberOf(pt.yearMonth)).filter((n) => n >= 0);
	const buckets = timeBuckets(monthNums, now);
	const trained = Array<number>(buckets.count).fill(0);
	const churchesTrained = Array<number>(buckets.count).fill(0);
	const reached = Array<number>(buckets.count).fill(0);
	const churchesLaunching = Array<number>(buckets.count).fill(0);
	const heroTrained = Array<number>(12).fill(0);
	const heroReached = Array<number>(12).fill(0);

	trend.forEach((pt) => {
		const mNum = monthNumberOf(pt.yearMonth);
		const b = bucketIndex(buckets, mNum);
		const tVal = num(pt.wsParticipants);
		const rVal = num(pt.implGraduatedPax);
		if (b >= 0) {
			trained[b] = (trained[b] ?? 0) + tVal;
			churchesTrained[b] = (churchesTrained[b] ?? 0) + num(pt.wsChurches);
			reached[b] = (reached[b] ?? 0) + rVal;
			churchesLaunching[b] = (churchesLaunching[b] ?? 0) + num(pt.implGraduated);
		}
		if (mNum >= 0) {
			heroTrained[mNum % 12] = (heroTrained[mNum % 12] ?? 0) + tVal;
			heroReached[mNum % 12] = (heroReached[mNum % 12] ?? 0) + rVal;
		}
	});

	const bucketLabels = Array.from({ length: buckets.count }, (_, i) => bucketLabel(buckets, i, locale));
	const maxMonthVal = Math.max(0, ...trained, ...reached);
	let bestIdx = 0;
	trained.forEach((v, idx) => {
		if (v > (trained[bestIdx] ?? 0) || (v === (trained[bestIdx] ?? 0) && (reached[idx] ?? 0) > (reached[bestIdx] ?? 0))) {
			bestIdx = idx;
		}
	});
	const peakIdx = maxMonthVal > 0 ? bestIdx : bucketIndex(buckets, monthNumber({ year: now.getFullYear(), month: now.getMonth() }));

	const heroBucketSpec: TimeBuckets = { mode: 'months', start: now.getFullYear() * 12, span: 1, count: 12 };
	const heroLabels = Array.from({ length: 12 }, (_, i) => bucketLabel(heroBucketSpec, i, locale));
	let heroBestIdx = 0;
	let heroMaxVal = 0;
	for (let i = 0; i < 12; i += 1) {
		const total = (heroReached[i] ?? 0) + (heroTrained[i] ?? 0);
		if (total > heroMaxVal || (total === heroMaxVal && total > 0 && (heroTrained[i] ?? 0) > (heroTrained[heroBestIdx] ?? 0))) {
			heroMaxVal = total;
			heroBestIdx = i;
		}
	}
	const heroPeakIdx = heroMaxVal > 0 ? heroBestIdx : now.getMonth();
	const heroPeakMonthIdx = heroMaxVal > 0 ? heroPeakIdx : -1;

	const emptyOut = (): OutOfRangeDates => ({ count: 0, codes: [], items: [] });
	const gradShare = reachedCount > 0 ? Math.round((gradReached / reachedCount) * 100) : 0;

	const totalDoneEvents = wsCompleted + implGraduated;
	const coveragePct = totalDoneEvents > 0 ? Math.min(100, Math.round((storiesCount / totalDoneEvents) * 100)) : 0;
	const storyStatus =
		totalDoneEvents === 0
			? tx('No completed training events in this period')
			: coveragePct >= 100
				? tx('100% of completed events have stories')
				: `${fn(storiesCount)} ${tx('stories across')} ${fn(totalDoneEvents)} ${tx('completed events')}`;

	const healthActivation = wsChurches > 0 ? Math.min(100, Math.round((activeImplCount / wsChurches) * 100)) : 0;
	const healthDiscipleship = implEnrolled > 0 ? Math.min(100, Math.round((gradReached / implEnrolled) * 100)) : 0;
	const finishedCount = implGraduated + implHalted;
	const healthRetention = finishedCount > 0 ? Math.round((implGraduated / finishedCount) * 100) : 0;
	const leaderMultiplier = leadersTrained > 0 ? (gradReached / leadersTrained).toFixed(2) : '0.00';
	const materialRatio = reachedCount > 0 ? (implMaterialsIssued / reachedCount).toFixed(2) : '0.00';

	const gauge: Record<GaugeMode, GaugeMetric> = {
		activation: {
			title: tx('Church Activation'),
			sub: tx('Trained churches launching classes'),
			pct: healthActivation,
			centerSub: `${fn(activeImplCount)}/${fn(wsChurches)} ${tx('churches')}`,
			note: `${fn(activeImplCount)} ${tx('active classes across')} ${fn(wsChurches)} ${tx('mobilized churches.')}`,
		},
		discipleship: {
			title: `${tx(labels.participant_term)} ${tx('Discipleship')}`,
			sub: tx('Graduation rate vs. enrolled target'),
			pct: healthDiscipleship,
			centerSub: `${fn(implGraduated)} ${tx('grad. classes')}`,
			note: `${fn(gradReached)} ${tx('graduated out of')} ${fn(implEnrolled)} ${tx('enrolled target.')}`,
		},
		retention: {
			title: tx('Church Retention'),
			sub: tx('Returning for subsequent semesters'),
			pct: healthRetention,
			centerSub: `${fn(implGraduated)}/${fn(finishedCount)} ${tx('completed')}`,
			note: `${tx('Primary obstacle')}: ${translate('No obstacles logged')}`,
		},
	};

	const health: HealthPanel[] = [
		{
			metric: 'activation',
			big: `${healthActivation}%`,
			title: tx('Church Activation'),
			math: `${fn(activeImplCount)} / ${fn(wsChurches)} ${tx('launched')}`,
			detail: tx('Aggregated rollup metric'),
			icon: 'rocket',
		},
		{
			metric: 'discipleship',
			big: `${healthDiscipleship}%`,
			title: `${tx(labels.participant_term)} ${tx('Discipleship')}`,
			math: `${fn(gradReached)} / ${fn(implEnrolled)} ${tx('graduated')}`,
			detail: `${fn(implGraduated)} ${tx('graduated semesters')}`,
			icon: 'graduation',
		},
		{
			metric: 'retention',
			big: `${healthRetention}%`,
			title: tx('Church Retention'),
			math: `${fn(implGraduated)} / ${fn(finishedCount)} ${tx('graduated')}`,
			detail: translate('No obstacles logged'),
			icon: 'shieldAlert',
		},
		{
			metric: 'multiplier',
			big: `${leaderMultiplier}x`,
			title: tx('Leader Multiplier'),
			math: `${fn(gradReached)} ${tx('grads')} / ${fn(leadersTrained)} ${tx('leaders')}`,
			detail: `${tx('Material Ratio')}: ${materialRatio}:1`,
			icon: 'trendingUp',
		},
	];

	const groupByProgram = !options.activeProgramId;
	const byProgramRows = Array.isArray(summary.byProgram) ? summary.byProgram : [];
	const byNationRows = Array.isArray(summary.byNation) ? summary.byNation : [];

	const entries: ContributorEntry[] = groupByProgram
		? byProgramRows
				.map((p) => ({
					label: p.programName || programNames[p.programId] || `Program #${p.programId}`,
					trained: num(p.wsParticipants),
					reached: num(p.implGraduatedPax),
				}))
				.filter((e) => e.trained > 0 || e.reached > 0)
				.sort((a, b) => b.trained + b.reached - (a.trained + a.reached))
				.slice(0, 6)
		: byNationRows
				.map((n) => ({
					label: n.nationName || nationNames[n.nationId] || `Nation #${n.nationId}`,
					trained: num(n.wsParticipants),
					reached: num(n.implGraduatedPax ?? n.implGraduated),
				}))
				.filter((e) => e.trained > 0 || e.reached > 0)
				.sort((a, b) => b.trained + b.reached - (a.trained + a.reached))
				.slice(0, 6);

	const leaderboard: LeaderRow[] = byNationRows
		.map((n) => {
			const nation = n.nationName || nationNames[n.nationId] || `Nation #${n.nationId}`;
			const ws = num(n.wsCompleted);
			const chImpl = num(n.wsChurches);
			const beingTaught = num(n.wsParticipants);
			const graduated = num(n.implGraduatedPax ?? n.implGraduated);
			const dueGrad = 0;
			const penalty = 0;
			const score = chImpl * 100 + beingTaught * 10 + graduated * 5 + ws;
			return { nation, ws, chImpl, beingTaught, graduated, dueGrad, penalty, score };
		})
		.filter((r) => r.ws > 0 || r.beingTaught > 0 || r.chImpl > 0 || r.graduated > 0)
		.sort((a, b) => b.score - a.score)
		.slice(0, 10);

	return {
		kpis,
		peakMonth: heroPeakMonthIdx >= 0 ? heroLabels[heroPeakMonthIdx]! : '—',
		peakText: heroMaxVal > 0 ? `${fn(heroMaxVal)} ${translate('peak impact')}` : translate('No monthly peak yet'),
		wsCompRate,
		secondaryText: reachedCount > 0 ? `${gradShare}% ${tx('graduated')}` : `${fn(implOngoing)} ${tx('ongoing')}`,
		story: {
			status: storyStatus,
			coveragePct,
			isLow: totalDoneEvents > 0 && coveragePct < 50,
			headline: `${fn(storiesCount)} ${tx(storiesCount === 1 ? 'Story Submitted' : 'Stories Submitted')}`,
			wsCount: `${fn(storiesCount)} ${tx('stories')}`,
			wsSub: `${fn(wsCompleted)} ${tx('completed')}`,
			implCount: `${fn(num(k.standalone_stories))} ${tx('field')}`,
			implSub: `${fn(implGraduated)} ${tx('graduated')}`,
		},
		gauge,
		ongoingReached,
		gradReached,
		health,
		monthly: {
			buckets,
			labels: bucketLabels,
			trained,
			churchesTrained,
			reached,
			churchesLaunching,
			peakIdx,
			maxMonthVal,
			outOfRange: emptyOut(),
			churchOutOfRange: emptyOut(),
		},
		heroMonthly: {
			labels: heroLabels,
			reached: heroReached,
			trained: heroTrained,
			peakIdx: heroPeakIdx,
			peakTotal: heroMaxVal,
			maxMonthVal: heroMaxVal,
			outOfRange: emptyOut(),
		},
		statusCounts: {
			Scheduled: implScheduled,
			'Currently Ongoing': implOngoing,
			Graduated: implGraduated,
			Halted: implHalted,
		},
		totalImpl: implTotal,
		contributors: { groupByProgram, entries },
		leaderboard,
	};
}
