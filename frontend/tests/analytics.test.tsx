import { act } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEGACY_EVENTS, type LegacyState } from '../src/legacy';
import { AnalyticsScreen, COLLAPSE_KEYS } from '../src/screens/AnalyticsScreen';
import { __resetChartLoaderForTests } from '../src/screens/analytics/chartLoader';
import { chartTheme, externalTooltipHandler, statusConfig, trajectoryConfig } from '../src/screens/analytics/charts';
import { requestTranslations } from '../src/i18n';
import {
	bucketIndex,
	bucketLabel,
	categorizeObstacle,
	computeAnalytics,
	computeLeaderboard,
	gaugeSegments,
	leaderboardCsv,
	monthNumberOf,
	parseSafeMonth,
	parseYearMonth,
	scoreBarPct,
	sortLeaderboard,
	type LeaderRow,
	trajectoryEmptyHint,
} from '../src/screens/analytics/model';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = new Date('2026-12-13T12:00:00Z');

const WS = (over: Record<string, unknown>): Record<string, unknown> => ({ programId: 1, programName: 'EE Classic', status: 'Completed', participants: 0, churches: 0, storyCount: 0, ...over });
const IM = (over: Record<string, unknown>): Record<string, unknown> => ({ programId: 2, programName: 'Hope for Kids', storyCount: 0, ...over });

/* Expected values below are worked out by hand from these rows (see the comments in each test). */
const WORKSHOPS = [
	WS({ code: 'A', nation: 'Kenya', startDate: '2026-03-10', endDate: '2026-03-12', participants: 20, churches: 4, storyCount: 2 }),
	WS({ code: 'B', nation: 'Kenya', startDate: '2026-05-05', participants: 10, churches: 2 }),
	WS({ code: 'C', nation: 'Uganda', startDate: '2026-03-20', participants: 5, churches: 1 }),
	WS({ code: 'D', nation: 'Kenya', status: 'Scheduled', startDate: '2026-08-10', participants: 30 }),
	WS({ code: 'E', nation: 'Kenya', status: 'Cancelled', startDate: '2026-08-10', participants: 99, churches: 9, storyCount: 9 }),
	WS({ code: 'F', nation: 'Uganda', startDate: '2026-07-10' }),
	WS({ code: 'G', nation: 'Uganda', startDate: '2026-07-11' }),
];
const IMPLEMENTATIONS = [
	IM({ code: 'I1', nation: 'Kenya', church: 'Hope Chapel', status: 'Graduated', startDate: '2026-04-01', distDate: '2026-09-15', gradChildren: 30, actualEnrolled: 40, continuing: 'Yes', storyCount: 1, abIssued: 50 }),
	IM({ code: 'I2', nation: 'Kenya', church: 'hope chapel ', status: 'Currently Ongoing', startDate: '2026-04-15', distDate: '2026-05-10', targetChildren: 20, abIssued: 20 }),
	IM({ code: 'I3', nation: 'Uganda', church: 'Rock', status: 'Halted', startDate: '2026-06-01', haltReason: 'Not enough books' }),
	IM({ code: 'I4', nation: 'Tanzania', church: 'Faith', status: 'Graduated', startDate: '2026-02-01', distDate: '2026-03-15', gradChildren: 10, targetChildren: 10, continuing: 'No', haltReason: 'pastor travelled' }),
];
const LABELS = {
	participant_term: 'Children',
	reached_label: 'Children Reached',
	ongoing_label: 'Children Being Taught',
	graduated_label: 'Children Graduated',
	target_label: 'Target Children',
	enrolled_label: 'Actual Children Enrolled',
};
const model = (activeProgramId: number | null = null) =>
	computeAnalytics({ workshops: WORKSHOPS, implementations: IMPLEMENTATIONS, categoryLabels: LABELS, activeProgramId }, NOW);

describe('chart periods (6.9.7)', () => {
	const series = (workshops: Array<Record<string, unknown>>) =>
		computeAnalytics({ workshops, implementations: [], categoryLabels: LABELS, activeProgramId: null }, NOW).monthly;

	it('leaves records with impossible years out of the charts and names them (6.11.1)', () => {
		const m = series([
			WS({ code: 'GOOD-1', startDate: '2026-03-10', participants: 7 }),
			WS({ code: 'GOOD-2', startDate: '2025-11-02', participants: 3 }),
			WS({ code: 'TYPO-2908', startDate: '2908-03-10', participants: 50 }),
			WS({ code: 'TYPO-1026', startDate: '1026-03-10', participants: 9 }),
		]);
		expect(m.buckets.mode).toBe('year-months');
		expect(m.labels.length).toBe(5);
		expect(m.trained.reduce((a, b) => a + b, 0)).toBe(10);
		expect(m.outOfRange).toEqual({
			count: 2,
			codes: ['TYPO-2908', 'TYPO-1026'],
			items: [
				{ code: 'TYPO-2908', kind: 'workshop', date: '2908-03-10', field: 'start' },
				{ code: 'TYPO-1026', kind: 'workshop', date: '1026-03-10', field: 'start' },
			],
		});
		// Two years ahead is still drawn (classes can be scheduled ahead).
		expect(series([WS({ code: 'A', startDate: '2028-12-01', participants: 1 })]).outOfRange.count).toBe(0);
		expect(series([WS({ code: 'B', startDate: '2029-01-01', participants: 1 })]).outOfRange.count).toBe(1);
	});

	it('only warns on charts that actually plot the record and falls back past zero distDate (6.11.2)', () => {
		const res = computeAnalytics(
			{
				workshops: [WS({ code: 'W-OK', startDate: '2026-03-10', participants: 10, churches: 2 })],
				implementations: [
					// Scheduled/Halted classes do not contribute to Global Ministry reached totals.
					IM({ code: 'IMP-SCHED', status: 'Scheduled', startDate: '2026-03-10', distDate: '2029-05-01', targetChildren: 25 }),
					IM({ code: 'IMP-HALT', status: 'Halted', startDate: '0025-06-15', targetChildren: 25 }),
					// MySQL zero distDate falls back cleanly to a valid startDate instead of dropping the record.
					IM({ code: 'IMP-ZERO', status: 'Currently Ongoing', startDate: '2026-05-10', distDate: '0000-00-00', targetChildren: 15 }),
					// Ongoing class with bad graduation date is flagged on both charts with exact field + value.
					IM({ code: 'IMP-BAD', status: 'Currently Ongoing', startDate: '2026-04-01', distDate: '0025-06-15', targetChildren: 12 }),
				],
				categoryLabels: LABELS,
				activeProgramId: null,
			},
			NOW,
		);
		// IMP-ZERO was plotted in May (index 4).
		expect(res.heroMonthly.reached[4]).toBe(15);
		// Global Ministry only flags IMP-BAD (not Scheduled or Halted).
		expect(res.heroMonthly.outOfRange.codes).toEqual(['IMP-BAD']);
		expect(res.heroMonthly.outOfRange.items).toEqual([
			{ code: 'IMP-BAD', kind: 'implementation', date: '0025-06-15', field: 'grad' },
		]);
		// Monthly Church Mobilization flags IMP-SCHED and IMP-BAD, never Halted.
		expect(res.monthly.churchOutOfRange.codes).toEqual(['IMP-SCHED', 'IMP-BAD']);
	});

	it('reads the month from the date text, never through UTC midnight', () => {
		expect(parseYearMonth('2026-03-01')).toEqual({ year: 2026, month: 2 });
		expect(parseYearMonth('2026-03-01 00:00:00')).toEqual({ year: 2026, month: 2 });
		expect(parseYearMonth('2026-3')).toEqual({ year: 2026, month: 2 });
		expect(parseYearMonth('2026-13-01')).toBeNull();
		expect(parseYearMonth('')).toBeNull();
		expect(parseYearMonth('not a date')).toBeNull();
		expect(parseSafeMonth('2026-01-01')).toBe(0);
	});

	it('keeps a record dated the 1st in its own month for viewers west of UTC', () => {
		const tz = process.env.TZ;
		process.env.TZ = 'America/Bogota';
		try {
			const m = series([WS({ code: 'X', startDate: '2026-03-01', participants: 7 })]);
			expect(m.trained[2]).toBe(7);
			expect(m.trained[1]).toBe(0);
		} finally {
			if (tz === undefined) delete process.env.TZ;
			else process.env.TZ = tz;
		}
	});

	it('shows Jan-Dec for one year, months with their year up to 24 months, then quarters', () => {
		const oneYear = series([WS({ code: 'A', startDate: '2025-03-10', participants: 4 })]);
		expect(oneYear.buckets).toEqual({ mode: 'months', start: 2025 * 12, span: 1, count: 12 });
		expect(oneYear.labels[2]).toBe('Mar');

		const twoYears = series([
			WS({ code: 'A', startDate: '2025-03-10', participants: 4 }),
			WS({ code: 'B', startDate: '2026-03-10', participants: 6 }),
		]);
		expect(twoYears.buckets).toEqual({ mode: 'year-months', start: 2025 * 12 + 2, span: 1, count: 13 });
		expect([twoYears.trained[0], twoYears.trained[12]]).toEqual([4, 6]);
		expect([twoYears.labels[0], twoYears.labels[12]]).toEqual(['Mar 25', 'Mar 26']);

		const longRun = series([
			WS({ code: 'A', startDate: '2022-02-10', participants: 3 }),
			WS({ code: 'B', startDate: '2026-03-10', participants: 5 }),
		]);
		expect(longRun.buckets).toEqual({ mode: 'quarters', start: 2022 * 12, span: 3, count: 17 });
		expect([longRun.labels[0], longRun.labels[16]]).toEqual(['Q1 2022', 'Q1 2026']);
		expect([longRun.trained[0], longRun.trained[16]]).toEqual([3, 5]);
	});

	it('names the peak bucket, and labels months in the active locale', () => {
		const m = computeAnalytics({ workshops: WORKSHOPS, implementations: IMPLEMENTATIONS, categoryLabels: LABELS, activeProgramId: null }, NOW, (t) => t, 'fr-FR');
		const mar = new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 2, 15)));
		expect(m.monthly.labels[2]).toBe(mar);
		expect(m.peakMonth).toBe(mar);
		expect(bucketLabel({ mode: 'months', start: 2026 * 12, span: 1, count: 12 }, 2, 'not-a-locale')).toBe('Mar');
		expect(bucketIndex({ mode: 'year-months', start: 100, span: 1, count: 5 }, 99)).toBe(-1);
		expect(monthNumberOf('2026-05-31')).toBe(2026 * 12 + 4);
	});

	it('asks the i18n engine for canvas text and re-renders when translations arrive', async () => {
		const dict: Record<string, string> = {};
		const translateDynamic = vi.fn(async (texts: string[]) => {
			texts.forEach((t) => {
				dict[t] = `fr:${t}`;
			});
		});
		const prev = window.EEMTS_I18N;
		window.EEMTS_I18N = { d: (t: string) => dict[t] ?? t, getLocale: () => 'fr-FR', translateDynamic };
		const updated = vi.fn();
		window.addEventListener(LEGACY_EVENTS.translationsUpdated, updated);
		try {
			requestTranslations(['Classes', 'Total Impact', 'Classes']);
			await vi.waitFor(() => expect(updated).toHaveBeenCalledTimes(1));
			expect(translateDynamic).toHaveBeenCalledWith(['Classes', 'Total Impact']);
			requestTranslations(['Classes']);
			expect(translateDynamic).toHaveBeenCalledTimes(1);
		} finally {
			window.removeEventListener(LEGACY_EVENTS.translationsUpdated, updated);
			window.EEMTS_I18N = prev;
		}
	});
});

describe('analytics model (same rules as analytics.js)', () => {
	it('groups halt reasons into obstacle families and capitalises anything else', () => {
		expect(categorizeObstacle('Not enough books')).toBe('Insufficient Ministry Materials');
		expect(categorizeObstacle('ABs ran out')).toBe('Insufficient Ministry Materials');
		expect(categorizeObstacle('Pastor travelled')).toBe('Teacher / Leadership Availability');
		expect(categorizeObstacle('no budget')).toBe('Financial / Funding Constraints');
		expect(categorizeObstacle('exam period')).toBe('School Calendar / Holidays');
		expect(categorizeObstacle('  floods ')).toBe('Floods');
		expect(categorizeObstacle('')).toBe('');
	});

	it('computes the KPI cards, trajectory headlines and Story Tracker', () => {
		const m = model();
		// Active = not cancelled (6), completed 5; leaders 20+10+5, churches 4+2+1; reached 20 ongoing + 40 graduated.
		expect(m.kpis.map((k) => [k.key, k.value, k.label])).toEqual([
			['ws', 6, 'Active workshops (5 completed)'],
			['ldr', 35, 'Children equipped'],
			['chr', 7, 'Local churches mobilized'],
			['rch', 60, 'Children Reached (3 stories)'],
		]);
		// March: 20 + 5 trained + 10 graduated (I4) = 35 peak impact on the stacked Jan-Dec hero chart.
		expect(m.peakMonth).toBe('Mar');
		expect(m.peakText).toBe('35 peak impact');
		expect(m.heroMonthly.labels).toHaveLength(12);
		expect(m.heroMonthly.peakIdx).toBe(2);
		expect(m.heroMonthly.peakTotal).toBe(35);
		const traj = trajectoryConfig(m, 'Children Reached', 'Children Trained', chartTheme(false)) as {
			data: { labels: string[]; datasets: Array<{ label: string; backgroundColor: string[]; borderRadius: number; maxBarThickness: number }> };
			options: { scales: { x: { stacked: boolean }; y: { stacked: boolean } } };
		};
		expect(traj.data.labels).toHaveLength(12);
		expect(traj.data.datasets.map((d) => d.label)).toEqual(['Children Reached', 'Children Trained']);
		expect(traj.data.datasets[0]!.backgroundColor[2]).toBe('#4f87a9');
		expect(traj.data.datasets[0]!.backgroundColor[0]).toBe('#ebf0f9');
		expect(traj.data.datasets[1]!.backgroundColor[2]).toBe('#003595');
		expect(traj.data.datasets[1]!.backgroundColor[0]).toBe('#b7cbed');
		expect(traj.data.datasets[0]!.borderRadius).toBe(10);
		expect(traj.data.datasets[0]!.maxBarThickness).toBe(38);
		expect(traj.options.scales.x.stacked).toBe(true);
		expect(traj.options.scales.y.stacked).toBe(true);
		expect(m.wsCompRate).toBe(83);
		expect(m.secondaryText).toBe('67% graduated');
		expect(m.story).toEqual({
			status: '4 workshops & 1 implementation missing stories',
			coveragePct: 29,
			isLow: true,
			headline: '3 Stories Submitted',
			wsCount: '2 stories',
			wsSub: '1 / 5 completed',
			implCount: '1 stories',
			implSub: '1 / 2 graduated',
		});
	});

	it('computes the health gauge and cards', () => {
		const m = model();
		// Hope Chapel counted once (trimmed, lower-cased) + Faith = 2 of 7 trained churches.
		expect(m.gauge.activation.pct).toBe(29);
		// Launch days: Kenya 20 and 34 (from 12 Mar), Uganda 73 (from 20 Mar) → 42.
		expect(m.gauge.activation.centerSub).toBe('Avg. 42d launch');
		// 40 graduates of 40 + 10 enrolled.
		expect(m.gauge.discipleship.pct).toBe(80);
		expect(m.gauge.retention).toMatchObject({ pct: 50, centerSub: '1/2 returning', note: 'Primary obstacle: Insufficient Ministry Materials' });
		expect(m.health.map((p) => [p.metric, p.big, p.detail])).toEqual([
			['activation', '29%', 'Avg. 42 days to launch'],
			['discipleship', '80%', '2 graduated semesters'],
			['retention', '50%', 'Obstacle: Insufficient Ministry Materials (1)'],
			// 40 graduates / 35 leaders; books 70 / 60 reached.
			['multiplier', '1.14x', 'Material Ratio: 1.17:1'],
		]);
		expect([m.ongoingReached, m.gradReached]).toEqual([20, 40]);
	});

	it('translates the obstacle name where analytics.js did', () => {
		const m = computeAnalytics({ workshops: [], implementations: [], categoryLabels: LABELS, activeProgramId: null }, NOW, (t) => `[${t}]`);
		expect(m.health[2]!.detail).toBe('Obstacle: [No obstacles logged]');
	});

	it('builds the chart series and groups contributors by program, or by nation inside a program', () => {
		const m = model();
		expect(m.monthly.trained.slice(2, 7)).toEqual([25, 0, 10, 0, 0]);
		expect(m.monthly.reached[4]).toBe(20);
		expect(m.monthly.reached[8]).toBe(30);
		expect(m.monthly.churchesLaunching.reduce((a, b) => a + b, 0)).toBe(3);
		expect(m.statusCounts).toEqual({ Scheduled: 0, 'Currently Ongoing': 1, Graduated: 2, Halted: 1 });
		expect(m.contributors).toEqual({ groupByProgram: true, entries: [{ label: 'Hope for Kids', trained: 0, reached: 60 }, { label: 'EE Classic', trained: 35, reached: 0 }] });
		expect(model(1).contributors).toEqual({ groupByProgram: false, entries: [{ label: 'Kenya', trained: 30, reached: 50 }, { label: 'Tanzania', trained: 0, reached: 10 }, { label: 'Uganda', trained: 5, reached: 0 }] });
	});

	it('scores nations with a completed workshop, penalising overdue graduations', () => {
		const rows = computeLeaderboard(WORKSHOPS.filter((w) => w.status === 'Completed'), IMPLEMENTATIONS, '2026-12-13');
		// Kenya: 2 churches ×100 + 20 taught ×10 + 30 graduated ×5 + 2 WS − 1 overdue ×50. Tanzania has no workshop.
		expect(rows.map((r) => [r.nation, r.score, r.dueGrad, r.penalty])).toEqual([
			['Kenya', 502, 1, 50],
			['Uganda', 3, 0, 0],
		]);
		expect(sortLeaderboard(rows, 'ws').map((r) => r.nation)).toEqual(['Uganda', 'Kenya']);
		expect(scoreBarPct(rows[1]!, rows)).toBe(4);
		expect(scoreBarPct(rows[0]!, rows)).toBe(100);
		// In the order shown (sorted by workshops); Rank stays the score rank (R1).
		expect(leaderboardCsv(rows, sortLeaderboard(rows, 'ws')).split('\n')).toEqual([
			'Rank,Nation,Churches_Implementing,Ongoing_Taught,Graduated,Completed_Workshops,Graduations_Due,Performance_Score',
			'2,"Uganda",0,0,0,3,0,3',
			'1,"Kenya",2,20,30,2,1,502',
		]);
		expect(leaderboardCsv(rows).split('\n')[1]).toBe('1,"Kenya",2,20,30,2,1,502');
		// Not overdue before the graduation date.
		expect(computeLeaderboard(WORKSHOPS.filter((w) => w.status === 'Completed'), IMPLEMENTATIONS, '2026-05-01')[0]!.dueGrad).toBe(0);
	});

	it('keeps only the top 10', () => {
		const ws = Array.from({ length: 12 }, (_, i) => WS({ nation: `N${i}`, startDate: '2026-01-05' }));
		const rows: LeaderRow[] = computeLeaderboard(ws, [], '2026-12-13');
		expect(rows).toHaveLength(10);
	});

	it('lights gauge segments in proportion', () => {
		expect(gaugeSegments(0).filter((s) => s.active)).toHaveLength(0);
		expect(gaugeSegments(50).filter((s) => s.active)).toHaveLength(8);
		expect(gaugeSegments(250).filter((s) => s.active)).toHaveLength(15);
		expect(gaugeSegments(100)[0]).toMatchObject({ x1: '52.0', y1: '112.0', x2: '26.0', y2: '112.0' });
	});

	it('configures the doughnut with interactive slice tooltips and light ink on dark theme', () => {
		const cfg = statusConfig(model(), ['Planned', 'Ongoing', 'Graduated', 'Halted'], chartTheme(true)) as {
			options: { onClick?: unknown; plugins: { eemtsCenterText: { color: string }; tooltip: { callbacks: { label: (ctx: unknown) => string } } } };
		};
		expect(cfg.options.onClick).toBeUndefined();
		expect(cfg.options.plugins.tooltip.callbacks.label({ label: 'Halted', parsed: 1 })).toBe('Halted: 1 class (25%)');
		expect(cfg.options.plugins.eemtsCenterText.color).toBe('#f1f5f9');
	});
});

class FakeChart {
	static instances: FakeChart[] = [];
	static defaults = { font: { family: '' }, color: '' };
	destroyed = false;
	updates: Array<string | undefined> = [];
	data: { labels?: unknown[]; datasets: Array<Record<string, unknown>> };
	options: { onClick?: (e: unknown, el: Array<{ index: number }>) => void; animation?: boolean };
	constructor(
		public canvas: HTMLCanvasElement,
		public config: { type: string; data: { labels?: unknown[]; datasets: Array<Record<string, unknown>> }; options: { onClick?: (e: unknown, el: Array<{ index: number }>) => void } },
	) {
		this.data = config.data;
		this.options = config.options;
		FakeChart.instances.push(this);
	}
	update(mode?: string): void {
		this.updates.push(mode);
	}
	destroy(): void {
		this.destroyed = true;
	}
}

describe('AnalyticsScreen', () => {
	let fake: ReturnType<typeof makeLegacy>;

	function mount(overrides: Partial<LegacyState> = {}) {
		fake = makeLegacy({ workshops: WORKSHOPS, implementations: IMPLEMENTATIONS, activeNation: 'Kenya', activeYear: '2026', ...overrides });
		window.EEMTS_Legacy = fake.bridge;
		window.EEMTS_UI = makeUi();
		return render(<AnalyticsScreen />);
	}

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(NOW);
		localStorage.clear();
		FakeChart.instances = [];
		window.Chart = FakeChart as unknown as EemtsChartConstructor;
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		__resetLegacyStoreForTests();
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		delete window.Chart;
		document.body.innerHTML = '';
	});

	it('shows the scope, period and KPI cards; a KPI opens its drilldown', () => {
		mount();
		expect(screen.getByRole('heading', { name: 'Kenya Ministry' })).toBeTruthy();
		expect(screen.getByText('Year 2026')).toBeTruthy();
		const kpi = screen.getByText('Children equipped').closest('button')!;
		expect(kpi.textContent).toContain('35');
		fireEvent.click(kpi);
		expect(fake.actions.drilldown).toHaveBeenCalledWith({ kind: 'kpi', kpiKey: 'ldr' });
	});

	it('jumps to workshops and stories through the bridge and toggles inline Story Tracker details on bar click', () => {
		mount();
		fireEvent.click(screen.getByRole('button', { name: 'View Workshops' }));
		expect(fake.actions.showTab).toHaveBeenCalledWith('workshops');
		expect(screen.queryByRole('button', { name: 'VIEW STORIES' })).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'View stories' }));
		fireEvent.click(screen.getByTitle('Open implementation stories'));
		const bar = screen.getByRole('progressbar', { name: 'Story coverage' });
		expect(bar.getAttribute('aria-valuenow')).toBe('29');
		const barBtn = bar.closest('button')!;
		expect(barBtn.getAttribute('aria-expanded')).toBe('false');
		fireEvent.click(barBtn);
		expect(barBtn.getAttribute('aria-expanded')).toBe('true');
		expect(fake.actions.drilldown).not.toHaveBeenCalled();
		expect(screen.getByRole('region', { name: 'Story coverage summary' })).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Inspect records' }));
		expect(fake.actions.drilldown.mock.calls).toEqual([[{ kind: 'story-tracker', recordType: 'all' }]]);
		expect(fake.actions.openStoriesView.mock.calls).toEqual([['all'], ['implementation']]);
	});

	it('switches the gauge metric and opens health cohorts', () => {
		mount();
		expect(screen.getByRole('img', { name: '29%' })).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Discipleship' }));
		expect(screen.getByRole('heading', { name: 'Children Discipleship' })).toBeTruthy();
		expect(screen.getByRole('img', { name: '80%' })).toBeTruthy();
		fireEvent.click(screen.getByTitle('Inspect Leader Multiplier cohort'));
		expect(fake.actions.drilldown).toHaveBeenCalledWith({ kind: 'health', metric: 'multiplier' });
	});

	it('ranks, sorts and exports the leaderboard; a nation drills the portal down', async () => {
		const { container } = mount();
		const table = container.querySelector<HTMLTableElement>('table.eemts-ui-table')!;
		const nations = () => within(table).getAllByRole('button', { name: /^Open / }).map((r) => r.getAttribute('aria-label'));
		const rankCells = () => Array.from(table.querySelectorAll('tbody tr')).map((tr) => tr.querySelector('td')!.textContent);
		expect(nations()).toEqual(['Open Kenya', 'Open Uganda']);
		// Due graduations are amber and never shown as a points penalty (R1).
		const due = within(table).getByText('1 graduation due');
		expect(due.className).toContain('eemts-badge-gold');
		expect(table.textContent).not.toMatch(/−|Overdue/);
		expect(within(table).getByText('On schedule')).toBeTruthy();

		const wsHeader = within(table).getByRole('button', { name: /Completed WS/ });
		fireEvent.click(wsHeader);
		expect(nations()).toEqual(['Open Uganda', 'Open Kenya']);
		expect(wsHeader.closest('th')!.getAttribute('aria-sort')).toBe('descending');
		// Medals stay with the score rank whatever the sort.
		expect(rankCells()).toEqual(['#2', '#1']);
		fireEvent.click(wsHeader);
		expect(nations()).toEqual(['Open Kenya', 'Open Uganda']);
		expect(wsHeader.closest('th')!.getAttribute('aria-sort')).toBe('ascending');
		fireEvent.click(wsHeader);
		expect(JSON.parse(sessionStorage.getItem('eemts_sort_leaderboard')!)).toEqual({ key: 'ws', dir: 'desc' });

		fireEvent.click(within(table).getByRole('button', { name: 'Open Kenya' }));
		expect(fake.actions.drillNation).toHaveBeenCalledWith('Kenya');

		expect(screen.queryByText(/past its graduation date/)).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'How the score works' }));
		expect(screen.getByText(/past its graduation date/)).toBeTruthy();
		expect(screen.queryByText(/Composite Score|Performance Index|Top Performers/)).toBeNull();
		expect(screen.getByRole('heading', { name: 'Top 10 nations' })).toBeTruthy();

		let blob: Blob | undefined;
		URL.createObjectURL = vi.fn((b: Blob) => {
			blob = b;
			return 'blob:x';
		});
		URL.revokeObjectURL = vi.fn();
		const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
		fireEvent.click(screen.getByRole('button', { name: 'Export Top 10' }));
		expect(click).toHaveBeenCalled();
		expect((await blob!.text()).split('\n')[1]).toBe('2,"Uganda",0,0,0,3,0,3');
		click.mockRestore();
		sessionStorage.clear();
	});

	it('shows an empty leaderboard row and disables export with no ranked nations', () => {
		mount({ workshops: [], implementations: [] });
		expect(screen.getByText(/No nations with at least 1 completed workshop/)).toBeTruthy();
		expect((screen.getByRole('button', { name: 'Export Top 10' }) as HTMLButtonElement).disabled).toBe(true);
	});

	it('collapses sections with the same saved keys as the legacy dashboard', () => {
		localStorage.setItem(COLLAPSE_KEYS.health, '1');
		const { container } = mount();
		const section = (name: string) => container.querySelector<HTMLElement>(`[data-section="${name}"]`)!;
		expect(section('health').style.display).toBe('none');
		fireEvent.click(screen.getByRole('button', { name: 'Show Health' }));
		expect(section('health').style.display).toBe('');
		expect(localStorage.getItem(COLLAPSE_KEYS.health)).toBe('0');
		fireEvent.click(screen.getByRole('button', { name: 'Hide Charts' }));
		expect(section('charts').style.display).toBe('none');
		expect(localStorage.getItem(COLLAPSE_KEYS.charts)).toBe('1');
	});

	it('draws four charts with interactive touch/click tooltips (no automatic drawer), updates in place, and destroys on unmount', async () => {
		const { unmount } = mount();
		expect(FakeChart.instances.map((c) => c.config.type)).toEqual(['bar', 'doughnut', 'bar', 'bar']);
		for (const inst of FakeChart.instances) {
			const opts = inst.config.options as { events?: string[]; onClick?: unknown; plugins?: { tooltip?: { callbacks?: { label?: unknown } } } };
			expect(opts.events).toEqual(expect.arrayContaining(['click', 'touchstart', 'mousemove']));
			expect(opts.onClick).toBeUndefined();
			expect(typeof opts.plugins?.tooltip?.callbacks?.label).toBe('function');
		}
		expect(fake.actions.drilldown).not.toHaveBeenCalled();

		// Lifecycle doughnut tooltip callback reports counts + percentage of total.
		const statusTip = (FakeChart.instances[1]!.config.options as { plugins: { tooltip: { callbacks: { label: (ctx: unknown) => string } } } }).plugins.tooltip.callbacks.label;
		expect(statusTip({ label: 'Graduated', parsed: 2 })).toContain('(50%)');

		act(() => {
			window.dispatchEvent(new CustomEvent(LEGACY_EVENTS.dataUpdated));
		});
		expect(FakeChart.instances).toHaveLength(4);

		act(() => {
			fake.state.implementations = IMPLEMENTATIONS.filter((i) => i.code !== 'I3');
			window.dispatchEvent(new CustomEvent(LEGACY_EVENTS.dataUpdated));
		});
		// Only the doughnut changes (I3 is halted: no reach, no launch). It is updated in place, not rebuilt (A5).
		expect(FakeChart.instances).toHaveLength(4);
		expect(FakeChart.instances.map((c) => c.updates.length)).toEqual([0, 1, 0, 0]);
		expect(FakeChart.instances[1]!.destroyed).toBe(false);
		expect(FakeChart.instances[1]!.data.datasets[0]!.data).toEqual([0, 1, 2, 0]);
		// Animated (Chart.js's default transition) when motion is allowed.
		expect(FakeChart.instances[1]!.updates).toEqual([undefined]);
		expect(screen.queryByText(/\d+ Total$/)).toBeNull();
		// The same numbers as a table for screen readers (A6).
		const lifecycle = screen.getByRole('table', { name: 'Implementation lifecycle' });
		expect(within(lifecycle).getByRole('row', { name: /Halted 0/ })).toBeTruthy();

		// A theme change updates the existing charts in place with 'none' (zero canvas teardown/re-animation).
		act(() => {
			document.documentElement.setAttribute('data-eemts-theme', 'dark');
		});
		await vi.waitFor(() => expect(FakeChart.instances[0]!.updates).toContain('none'));
		expect(FakeChart.instances).toHaveLength(4);
		expect(FakeChart.instances.every((c) => !c.destroyed && c.updates.includes('none'))).toBe(true);
		document.documentElement.removeAttribute('data-eemts-theme');

		unmount();
		expect(FakeChart.instances.every((c) => c.destroyed)).toBe(true);
	});

	it('redraws each chart once the web font has loaded', async () => {
		let release: () => void = () => {};
		const ready = new Promise<void>((resolve) => { release = resolve; });
		Object.defineProperty(document, 'fonts', { configurable: true, value: { status: 'loading', ready } });
		try {
			mount();
			expect(FakeChart.instances).toHaveLength(4);
			expect(FakeChart.instances.every((c) => c.updates.length === 0)).toBe(true);
			release();
			await vi.waitFor(() => expect(FakeChart.instances.every((c) => c.updates.includes('none'))).toBe(true));
		} finally {
			delete (document as { fonts?: unknown }).fonts;
		}
	});

	it('never animates the charts under reduced motion', () => {
		const original = window.matchMedia;
		window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
		try {
			mount();
			expect(FakeChart.instances.every((c) => (c.config.options as { animation?: boolean }).animation === false)).toBe(true);
			act(() => {
				fake.state.implementations = IMPLEMENTATIONS.filter((i) => i.code !== 'I3');
				window.dispatchEvent(new CustomEvent(LEGACY_EVENTS.dataUpdated));
			});
			expect(FakeChart.instances[1]!.updates).toEqual(['none']);
		} finally {
			window.matchMedia = original;
		}
	});

	it('renders native React Story Coach + Playbook modal, Strategic Plan, and Identity Wall', () => {
		document.body.innerHTML = `<button id="btn-open-strategic-plan"></button><button id="btn-manage-nation-programs"></button>`;
		const openPlanSpy = vi.fn();
		document.getElementById('btn-open-strategic-plan')!.addEventListener('click', openPlanSpy);

		mount({
			context: { isAdmin: true, canRequestBooks: true },
			activeProgramId: 2,
			programs: [{ id: 2, name: 'Hope for Kids' }],
			strategicPlan: {
				year: 2026,
				totalCompleted: 12,
				totalTarget: 20,
				overallPct: 60,
				missingPrograms: ['XEE'],
				byProgram: [{ programId: 2, programName: 'Hope for Kids', completed: 12, target: 20, pct: 60 }],
			},
		});

		// Strategic Plan card renders progress, missing-targets alert, program drilldown, and modal trigger.
		const spSection = screen.getByRole('region', { name: 'Annual Strategic Plan' });
		expect(within(spSection).getByText('2026 Strategic Plan')).toBeTruthy();
		expect(within(spSection).getByText('12 / 20 Events (60%)')).toBeTruthy();
		expect(within(spSection).getByText(/Action Required/)).toBeTruthy();
		fireEvent.click(within(spSection).getByTitle('Filter dashboard by Hope for Kids'));
		expect(fake.actions.drilldown).toHaveBeenCalledWith({ kind: 'strategic-plan-prog', programId: 2 });
		fireEvent.click(within(spSection).getByRole('button', { name: /Set \/ Update Plan/ }));
		expect(openPlanSpy).toHaveBeenCalledTimes(1);

		// EE Story Coaching renders contextual Kids tip, pillar navigation, and native React Playbook modal.
		const coach = screen.getByRole('complementary', { name: 'EE Story Coaching' });
		expect(within(coach).getByText('Spotlight 1 / 30')).toBeTruthy();
		expect(within(coach).getByText(/Hope for Kids Tip:/)).toBeTruthy();
		fireEvent.click(within(coach).getByRole('button', { name: 'Next coaching guide' }));
		expect(within(coach).getByText('Spotlight 2 / 30')).toBeTruthy();
		fireEvent.click(within(coach).getByRole('button', { name: /All 30/ }));
		const dialog = screen.getByRole('dialog');
		expect(within(dialog).getByText('EE Field Storytelling Playbook')).toBeTruthy();
		fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: 'watermark' } });
		expect(within(dialog).getByText(/phone camera watermarks/i)).toBeTruthy();
		fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' })[0]!);
		expect(screen.queryByRole('dialog')).toBeNull();

		// Evangelism Explosion Identity Wall switches pillars and advances slides.
		const wall = screen.getByRole('region', { name: 'Evangelism Explosion Identity Wall' });
		expect(within(wall).getByText('01 / 01')).toBeTruthy();
		fireEvent.click(within(wall).getByRole('tab', { name: 'Core Values' }));
		expect(within(wall).getByText('01 / 08')).toBeTruthy();
		fireEvent.click(within(wall).getByRole('button', { name: 'Next' }));
		expect(within(wall).getByText('02 / 08')).toBeTruthy();
	});

	it('restricts Add Books & Set / Update Plan to ND / National Comms / Admin, while keeping Offered Programs and bars interactive for other jurisdictions', () => {
		// 1. Regional leader: sees Offered Programs + clickable program progress bars, NOT Add Books or Set / Update Plan.
		mount({
			context: { isAdmin: false, isNationalDirector: false, isNationalComms: false, canRequestBooks: true, ndNations: [], nationalCommsNations: [] },
			programs: [{ id: 2, name: 'Hope for Kids' }],
			strategicPlan: {
				year: 2026,
				totalCompleted: 12,
				totalTarget: 20,
				overallPct: 60,
				missingPrograms: ['XEE'],
				byProgram: [{ programId: 2, programName: 'Hope for Kids', completed: 12, target: 20, pct: 60 }],
			},
		});
		const regionalSp = screen.getByRole('region', { name: 'Annual Strategic Plan' });
		expect(within(regionalSp).getByRole('button', { name: /Offered Programs/ })).toBeTruthy();
		expect(within(regionalSp).queryByRole('button', { name: /Add Books/ })).toBeNull();
		expect(within(regionalSp).queryByRole('button', { name: /Set \/ Update Plan/ })).toBeNull();
		expect(within(regionalSp).queryByText(/Action Required/)).toBeNull();
		fireEvent.click(within(regionalSp).getByTitle('Filter dashboard by Hope for Kids'));
		expect(fake.actions.drilldown).toHaveBeenCalledWith({ kind: 'strategic-plan-prog', programId: 2 });

		// 2. National Communications Coordinator: sees Offered Programs, Add Books, and Set / Update Plan.
		cleanup();
		__resetLegacyStoreForTests();
		mount({
			context: { isAdmin: false, isNationalComms: true, nationalCommsNations: ['Kenya'] },
			programs: [{ id: 2, name: 'Hope for Kids' }],
			strategicPlan: {
				year: 2026,
				totalCompleted: 12,
				totalTarget: 20,
				overallPct: 60,
				missingPrograms: [],
				byProgram: [{ programId: 2, programName: 'Hope for Kids', completed: 12, target: 20, pct: 60 }],
			},
		});
		const commsSp = screen.getByRole('region', { name: 'Annual Strategic Plan' });
		expect(within(commsSp).getByRole('button', { name: /Offered Programs/ })).toBeTruthy();
		expect(within(commsSp).getByRole('button', { name: /Add Books/ })).toBeTruthy();
		expect(within(commsSp).getByRole('button', { name: /Set \/ Update Plan/ })).toBeTruthy();
	});

	it('renders without Chart.js', () => {
		delete window.Chart;
		delete window.EEMTS_CONFIG;
		mount();
		expect(screen.getByText('Story Tracker')).toBeTruthy();
	});

	it('never renders DataQualityScorecardCard on AnalyticsScreen even for admins', () => {
		mount({ context: { isAdmin: true, isGlobal: true } });
		expect(screen.queryByText('Data Quality & Completeness Scorecard')).toBeNull();
		expect(fake.bridge.apiFetch).not.toHaveBeenCalledWith(expect.stringContaining('/quality/scorecard'), expect.anything());
	});

	it('hides #eemts-chart-tooltip on eemts:tab-shown, resize, blur, and unmount', () => {
		const { unmount } = mount();
		expect(FakeChart.instances.length).toBeGreaterThan(0);
		const canvas = FakeChart.instances[0]!.canvas;
		canvas.getBoundingClientRect = () => ({ left: 40, top: 40, right: 240, bottom: 180, width: 200, height: 140, x: 40, y: 40, toJSON: () => ({}) });

		const showTip = () => {
			externalTooltipHandler({
				chart: { canvas, options: { plugins: { tooltip: { eemtsEmpty: false } } } },
				tooltip: { opacity: 1, title: ['Mar'], body: [{ lines: ['People Reached: 20'] }], caretX: 25, caretY: 25 },
			});
			const tip = document.getElementById('eemts-chart-tooltip');
			expect(tip).toBeTruthy();
			expect(tip!.style.opacity).toBe('1');
			return tip!;
		};

		let tip = showTip();
		window.dispatchEvent(new CustomEvent('eemts:tab-shown'));
		expect(tip.style.opacity).toBe('0');
		expect(tip.style.visibility).toBe('hidden');

		tip = showTip();
		window.dispatchEvent(new Event('resize'));
		expect(tip.style.opacity).toBe('0');
		expect(tip.style.visibility).toBe('hidden');

		tip = showTip();
		window.dispatchEvent(new Event('blur'));
		expect(tip.style.opacity).toBe('0');
		expect(tip.style.visibility).toBe('hidden');

		tip = showTip();
		unmount();
		expect(tip.style.opacity).toBe('0');
		expect(tip.style.visibility).toBe('hidden');
	});

	it('lazy-loads Chart.js once with SRI when chartJs config is set and draws all four charts on load', async () => {
		delete window.Chart;
		__resetChartLoaderForTests();
		window.EEMTS_CONFIG = {
			version: '6.9.1',
			restUrl: '/wp-json/eemts/v1',
			nonce: 'n',
			chartJs: {
				url: 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js',
				integrity: 'sha384-test',
			},
		};
		try {
			mount();
			const scripts = document.head.querySelectorAll<HTMLScriptElement>('script[data-eemts-chartjs="1"]');
			expect(scripts).toHaveLength(1);
			expect(scripts[0]!.async).toBe(true);
			expect(scripts[0]!.integrity).toBe('sha384-test');
			expect(FakeChart.instances).toHaveLength(0);

			await act(async () => {
				window.Chart = FakeChart as unknown as EemtsChartConstructor;
				scripts[0]!.dispatchEvent(new Event('load'));
				await Promise.resolve();
			});
			expect(FakeChart.instances).toHaveLength(4);
		} finally {
			document.head.querySelectorAll('script[data-eemts-chartjs="1"]').forEach((s) => s.remove());
			__resetChartLoaderForTests();
			delete window.EEMTS_CONFIG;
		}
	});
});

describe('trajectoryEmptyHint (6.11.1)', () => {
	it('counts open workshops, those past their last day, and scheduled classes', () => {
		const hint = trajectoryEmptyHint(
			[
				{ status: 'Scheduled', startDate: '2026-03-01', endDate: '2026-03-03' },
				{ status: 'Ongoing', startDate: '2026-12-20' },
				{ status: 'Completed', startDate: '2026-01-10' },
				{ status: 'Cancelled', startDate: '2026-01-10' },
				{ status: 'Scheduled', startDate: '' },
			],
			[{ status: 'Scheduled' }, { status: 'Currently Ongoing' }, { status: 'Scheduled' }],
			'2026-12-15',
		);
		expect(hint).toEqual({ openWorkshops: 3, overdueWorkshops: 1, scheduledClasses: 2 });
	});
});
