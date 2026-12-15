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

/** Bucket index of a running month number, or -1 when it falls outside the buckets. */
export function bucketIndex(b: TimeBuckets, n: number): number {
	if (n < 0) return -1;
	const i = Math.floor((n - b.start) / b.span);
	return i >= 0 && i < b.count ? i : -1;
}

/** The axis label of a bucket in the given locale: "Mar", "Mar 25" or "Q1 2025". */
export function bucketLabel(b: TimeBuckets, i: number, locale = 'en-US'): string {
	const n = b.start + i * b.span;
	const year = Math.floor(n / 12);
	const month = n % 12;
	if (b.mode === 'quarters') return `Q${Math.floor(month / 3) + 1} ${year}`;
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

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Everything the Analytics screen shows. `translate` is applied where analytics.js translated text
 * before inserting it as HTML (the obstacle name in the retention card).
 */
export function computeAnalytics(
	input: Pick<AnalyticsInput, 'workshops' | 'implementations' | 'categoryLabels' | 'activeProgramId'>,
	now: Date = new Date(),
	translate: (text: string) => string = (t) => t,
	locale = 'en-US',
): AnalyticsModel {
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
		{ key: 'ws', icon: 'presentation', value: activeWs.length, label: `Active workshops (${completedWs.length} completed)` },
		{ key: 'ldr', icon: 'users', value: leadersTrained, label: `${labels.participant_term} equipped` },
		{ key: 'chr', icon: 'building', value: churchesTrained, label: 'Local churches mobilized' },
		{ key: 'rch', icon: 'bookOpenCheck', value: reachedCount, label: `${labels.reached_label} (${storiesCount} stories)` },
	];

	// Monthly series (the trajectory headline and the charts share them), bucketed by period.
	const wsMonths = completedWs.map((w) => monthNumberOf(w.startDate));
	const implMonths = implList.map((i) => monthNumberOf(i.distDate || i.startDate));
	const buckets = timeBuckets([...wsMonths, ...implMonths], now);
	const trained = Array<number>(buckets.count).fill(0);
	const churchesTrainedM = Array<number>(buckets.count).fill(0);
	const reached = Array<number>(buckets.count).fill(0);
	const churchesLaunching = Array<number>(buckets.count).fill(0);
	completedWs.forEach((w, idx) => {
		const b = bucketIndex(buckets, wsMonths[idx]!);
		if (b >= 0) {
			trained[b]! += num(w.participants);
			churchesTrainedM[b]! += num(w.churches);
		}
	});
	implList.forEach((i, idx) => {
		const b = bucketIndex(buckets, implMonths[idx]!);
		if (b >= 0) {
			reached[b]! += reachedBy(i);
			if (i.status !== 'Halted') churchesLaunching[b]! += 1;
		}
	});
	const bucketLabels = Array.from({ length: buckets.count }, (_, i) => bucketLabel(buckets, i, locale));
	const maxMonthVal = Math.max(0, ...trained, ...reached);
	// Trained and reached are different units and are never added (6.10.0, audit A3): the peak is the
	// bucket with the most people trained, with people reached breaking ties (and deciding when nobody was trained).
	let bestIdx = 0;
	trained.forEach((v, idx) => {
		if (v > trained[bestIdx]! || (v === trained[bestIdx]! && reached[idx]! > reached[bestIdx]!)) bestIdx = idx;
	});
	const peakIdx = maxMonthVal > 0 ? bestIdx : bucketIndex(buckets, monthNumber({ year: now.getFullYear(), month: now.getMonth() }));
	const peakMonthIdx = maxMonthVal > 0 ? peakIdx : -1;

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
		storyStatus = 'No completed training events in this period';
	} else if (missingStoryEvents > 0) {
		const parts: string[] = [];
		if (missingWs > 0) parts.push(plural(missingWs, 'workshop'));
		if (missingImpl > 0) parts.push(plural(missingImpl, 'implementation'));
		storyStatus = `${parts.join(' & ')} missing stories`;
	} else {
		storyStatus = '100% of completed events have stories';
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
			title: 'Church Activation',
			sub: 'Trained churches launching classes',
			pct: healthActivation,
			centerSub: launchCount > 0 ? `Avg. ${avgVelocity}d launch` : `${uniqueImplChurches}/${churchesTrained} churches`,
			note: `${uniqueImplChurches.toLocaleString()} of ${churchesTrained.toLocaleString()} trained churches have launched active implementations.`,
		},
		discipleship: {
			title: `${labels.participant_term} Discipleship`,
			sub: 'Graduation rate vs. enrolled target',
			pct: healthDiscipleship,
			centerSub: `${gradImpl.length} grad. classes`,
			note: `${gradReached.toLocaleString()} graduated out of ${gradTargetBase.toLocaleString()} enrolled target.`,
		},
		retention: {
			title: 'Church Retention',
			sub: 'Returning for subsequent semesters',
			pct: healthRetention,
			centerSub: `${continuingYes}/${finishedChoices.length} returning`,
			note: `Primary obstacle: ${topObstacle ? topObstacle[0] : 'None logged'}`,
		},
	};

	const health: HealthPanel[] = [
		{
			metric: 'activation',
			big: `${healthActivation}%`,
			title: 'Church Activation',
			math: `${uniqueImplChurches.toLocaleString()} / ${churchesTrained.toLocaleString()} launched`,
			detail: launchCount > 0 ? `Avg. ${avgVelocity} days to launch` : 'Launch velocity awaiting dates',
			icon: 'rocket',
		},
		{
			metric: 'discipleship',
			big: `${healthDiscipleship}%`,
			title: `${labels.participant_term} Discipleship`,
			math: `${gradReached.toLocaleString()} / ${gradTargetBase.toLocaleString()} graduated`,
			detail: `${gradImpl.length} graduated semesters`,
			icon: 'graduation',
		},
		{
			metric: 'retention',
			big: `${healthRetention}%`,
			title: 'Church Retention',
			math: `${continuingYes} / ${finishedChoices.length} continuing`,
			detail: `Obstacle: ${topObstacle ? `${translate(topObstacle[0])} (${topObstacle[1]})` : translate('No obstacles logged')}`,
			icon: 'shieldAlert',
		},
		{
			metric: 'multiplier',
			big: `${leaderMultiplier}x`,
			title: 'Leader Multiplier',
			math: `${gradReached.toLocaleString()} grads / ${leadersTrained.toLocaleString()} leaders`,
			detail: `Material Ratio: ${materialRatio}:1`,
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
		peakMonth: peakMonthIdx >= 0 ? bucketLabels[peakMonthIdx]! : '—',
		peakText: maxMonthVal > 0 ? `${trained[peakIdx]!.toLocaleString()} ${translate('trained')} · ${reached[peakIdx]!.toLocaleString()} ${translate('reached')}` : translate('No monthly peak yet'),
		wsCompRate,
		secondaryText: reachedCount > 0 ? `${gradShare}% graduated` : `${ongoingImpl.length} ongoing`,
		story: {
			status: storyStatus,
			coveragePct,
			isLow: totalDoneEvents > 0 && coveragePct < 50,
			headline: `${storiesCount.toLocaleString()} ${storiesCount === 1 ? 'Story' : 'Stories'} Submitted`,
			wsCount: `${wsStories.toLocaleString()} stories`,
			wsSub: `${wsWithStories} / ${completedWs.length} completed`,
			implCount: `${implStories.toLocaleString()} stories`,
			implSub: `${implWithStories} / ${gradImpl.length} graduated`,
		},
		gauge,
		ongoingReached,
		gradReached,
		health,
		monthly: { buckets, labels: bucketLabels, trained, churchesTrained: churchesTrainedM, reached, churchesLaunching, peakIdx, maxMonthVal },
		statusCounts,
		totalImpl: implList.length,
		contributors: { groupByProgram, entries },
		leaderboard: computeLeaderboard(completedWs, implList, todayIso(now)),
	};
}
