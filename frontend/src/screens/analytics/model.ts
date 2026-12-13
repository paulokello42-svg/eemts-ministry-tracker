/**
 * Analytics (Dashboard) metrics, ported 1:1 from assets/js/analytics.js (render(), renderCharts(),
 * computeAndRenderLeaderboard()). Pure functions: the screen formats and draws what they return.
 *
 * Dates follow the legacy rules exactly: months come from `new Date(str).getMonth()` and "today" for
 * overdue graduations is the UTC date, as in analytics.js.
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

/** Month index (0-11) of a date string, or -1 (analytics.js parseSafeMonth). */
export function parseSafeMonth(dateStr: unknown): number {
	if (!dateStr) return -1;
	const d = new Date(str(dateStr));
	return Number.isNaN(d.getTime()) ? -1 : d.getMonth();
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

export interface MonthlySeries {
	trained: number[];
	churchesTrained: number[];
	reached: number[];
	churchesLaunching: number[];
	/** Peak month for the bar highlight (current month when there is no activity). */
	peakIdx: number;
	maxMonthVal: number;
}

export interface Contributors {
	groupByProgram: boolean;
	entries: Array<[string, number]>;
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

/** The "Export Top 10" CSV, in the current sort order (analytics.js export button). */
export function leaderboardCsv(rows: LeaderRow[], key: LeaderSortKey): string {
	const headers = ['Rank', 'Nation', 'Churches_Implementing', 'Ongoing_Taught', 'Graduated', 'Completed_Workshops', 'Overdue_Graduations', 'Performance_Index'];
	const lines = [headers.join(',')];
	sortLeaderboard(rows, key).forEach((r, i) => {
		lines.push([i + 1, `"${r.nation}"`, r.chImpl, r.beingTaught, r.graduated, r.ws, r.dueGrad, r.score].join(','));
	});
	return lines.join('\n');
}

/** The 15 segments of the semi-circle gauge: line endpoints and whether each is lit. */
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

	// Monthly series (the trajectory headline and the charts share them).
	const trained = Array<number>(12).fill(0);
	const churchesTrainedM = Array<number>(12).fill(0);
	const reached = Array<number>(12).fill(0);
	const churchesLaunching = Array<number>(12).fill(0);
	completedWs.forEach((w) => {
		const m = parseSafeMonth(w.startDate);
		if (m >= 0) {
			trained[m]! += num(w.participants);
			churchesTrainedM[m]! += num(w.churches);
		}
	});
	implList.forEach((i) => {
		const m = parseSafeMonth(i.distDate || i.startDate);
		if (m >= 0) {
			reached[m]! += reachedBy(i);
			if (i.status !== 'Halted') churchesLaunching[m]! += 1;
		}
	});
	const combined = trained.map((v, idx) => v + reached[idx]!);
	const maxMonthVal = Math.max(...combined);
	const peakIdx = maxMonthVal > 0 ? combined.indexOf(maxMonthVal) : now.getMonth();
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
	const impact: Record<string, number> = {};
	completedWs.forEach((w) => {
		const k = groupByProgram ? str(w.programName) || 'EE Program' : str(w.nation) || 'Unknown';
		impact[k] = (impact[k] || 0) + num(w.participants);
	});
	implList.forEach((i) => {
		const k = groupByProgram ? str(i.programName) || 'EE Program' : str(i.nation) || 'Unknown';
		impact[k] = (impact[k] || 0) + reachedBy(i);
	});
	const entries = Object.entries(impact).sort((a, b) => b[1] - a[1]).slice(0, 6);

	return {
		kpis,
		peakMonth: peakMonthIdx >= 0 ? MONTHS[peakMonthIdx]! : '—',
		peakText: maxMonthVal > 0 ? `${maxMonthVal.toLocaleString()} peak impact` : 'No monthly peak yet',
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
		monthly: { trained, churchesTrained: churchesTrainedM, reached, churchesLaunching, peakIdx, maxMonthVal },
		statusCounts,
		totalImpl: implList.length,
		contributors: { groupByProgram, entries },
		leaderboard: computeLeaderboard(completedWs, implList, todayIso(now)),
	};
}
