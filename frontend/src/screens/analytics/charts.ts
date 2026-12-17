/**
 * Chart.js configurations for the Analytics screen, first ported from renderCharts() in
 * assets/js/analytics.js. Colours come from palette.ts. Chart.js itself is the global loaded from the CDN by portal-shell.php.
 */
import { tr } from '../../i18n';
import { FONT_STACK } from '../../ui/font';
import type { DrilldownSpec } from '../../legacy';
import { LIFECYCLE_STATUSES, type AnalyticsModel } from './model';
import { chartPalette, type ChartPalette } from './palette';

export interface ChartTheme {
	isDark: boolean;
	palette: ChartPalette;
	tick: string;
	grid: string;
	tipBg: string;
	tipTxt: string;
	tipBdr: string;
}

export function chartTheme(isDark: boolean): ChartTheme {
	return {
		isDark,
		palette: chartPalette(isDark),
		tick: isDark ? '#94a3b8' : '#5f686d',
		grid: isDark ? 'rgba(148, 163, 184, 0.14)' : '#eef1f4',
		tipBg: isDark ? '#131c31' : '#ffffff',
		tipTxt: isDark ? '#f1f5f9' : '#231f20',
		tipBdr: isDark ? '#263352' : '#e4e8ec',
	};
}

export const isDarkTheme = (doc: Document = document): boolean => doc.documentElement.getAttribute('data-eemts-theme') === 'dark';

/** Fixed English text drawn on the canvases (translated through tr() at draw time). */
export const CHART_TEXTS = ['Classes', 'Churches Trained', 'Launching Classes', 'People trained', 'People reached'] as const;

type Config = Record<string, unknown>;
type ClickElems = Array<{ index: number }>;
type Drill = (spec: DrilldownSpec) => void;

interface ChartLike {
	getElementsAtEventForMode?: (
		evt: unknown,
		mode: string,
		options: { axis?: string; intersect?: boolean },
		useFinalPosition?: boolean,
	) => ClickElems;
}

function resolveClickIndex(
	evt: unknown,
	elems: ClickElems | undefined,
	chart: ChartLike | undefined,
	mode: 'index' | 'nearest',
	axis?: 'x' | 'y',
): number | null {
	if (elems && elems.length > 0 && typeof elems[0]?.index === 'number') {
		return elems[0].index;
	}
	if (evt && chart && typeof chart.getElementsAtEventForMode === 'function') {
		const opts = axis ? { axis, intersect: false } : { intersect: false };
		const hits = chart.getElementsAtEventForMode(evt, mode, opts, true);
		if (hits && hits.length > 0 && typeof hits[0]?.index === 'number') {
			return hits[0].index;
		}
	}
	return null;
}

const legendFont = { family: FONT_STACK, size: 12 };

/** Draws the total in the middle of the lifecycle doughnut (analytics.js centerTextPlugin). */
export const centerTextPlugin = {
	id: 'eemtsCenterText',
	afterDraw(chart: {
		config: { options?: { plugins?: { eemtsCenterText?: { text?: string; sub?: string; color?: string; subColor?: string } } } };
		ctx: CanvasRenderingContext2D;
		chartArea?: { left: number; right: number; top: number; bottom: number };
	}): void {
		const opts = chart.config.options?.plugins?.eemtsCenterText;
		if (!opts || !opts.text) return;
		const { ctx, chartArea } = chart;
		if (!chartArea) return;
		const cx = (chartArea.left + chartArea.right) / 2;
		const cy = (chartArea.top + chartArea.bottom) / 2;
		ctx.save();
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillStyle = opts.color || '#231f20';
		ctx.font = `700 22px ${FONT_STACK}`;
		ctx.fillText(opts.text, cx, cy - 7);
		if (opts.sub) {
			ctx.fillStyle = opts.subColor || '#5f686d';
			ctx.font = `500 12px ${FONT_STACK}`;
			ctx.fillText(opts.sub, cx, cy + 13);
		}
		ctx.restore();
	},
};

const tooltip = (t: ChartTheme): Config => ({
	backgroundColor: t.tipBg,
	titleColor: t.tipTxt,
	bodyColor: t.tipTxt,
	borderColor: t.tipBdr,
	borderWidth: 1,
	padding: 12,
	cornerRadius: 12,
	displayColors: true,
});

/**
 * Hero stacked bars (Jan–Dec): reached (bottom) and trained (top) per calendar month, with the
 * peak activity month highlighted in brand colours and all other months in soft blue tints.
 */
export function trajectoryConfig(m: AnalyticsModel, reachedLabel: string, trainedLabel: string, t: ChartTheme, drill?: Drill): Config {
	const { labels, peakIdx, reached, trained } = m.heroMonthly;
	const peakReached = t.palette.reached;
	const restReached = t.palette.heroReachedRest;
	const peakTrained = t.palette.trained;
	const restTrained = t.palette.heroTrainedRest;
	const legendSwatches = [restReached, restTrained];
	return {
		type: 'bar',
		data: {
			labels: [...labels],
			datasets: [
				{
					label: reachedLabel,
					data: [...reached],
					backgroundColor: labels.map((_, i) => (i === peakIdx ? peakReached : restReached)),
					borderRadius: 10,
					borderSkipped: false,
					maxBarThickness: 38,
				},
				{
					label: trainedLabel,
					data: [...trained],
					backgroundColor: labels.map((_, i) => (i === peakIdx ? peakTrained : restTrained)),
					borderRadius: 10,
					borderSkipped: false,
					maxBarThickness: 38,
				},
			],
		},
		options: {
			responsive: true,
			maintainAspectRatio: false,
			interaction: { mode: 'index', intersect: false },
			onClick: drill
				? (evt: unknown, elems: ClickElems, chart?: ChartLike) => {
						const idx = resolveClickIndex(evt, elems, chart, 'index', 'x');
						if (idx === null || idx < 0 || idx >= labels.length) return;
						const singleYear = m.monthly.buckets.mode === 'months';
						drill({
							kind: 'chart-month',
							monthLabel: labels[idx] ?? '',
							fromMonth: singleYear ? m.monthly.buckets.start + idx : idx,
							months: 1,
							calendarMonth: singleYear ? undefined : idx,
						});
					}
				: undefined,
			plugins: {
				legend: {
					position: 'top',
					align: 'end',
					labels: {
						usePointStyle: true,
						boxWidth: 8,
						font: legendFont,
						generateLabels(chart: {
							data: { datasets: Array<{ label?: string }> };
							isDatasetVisible: (index: number) => boolean;
						}) {
							return chart.data.datasets.map((ds, i) => ({
								text: ds.label || '',
								fillStyle: legendSwatches[i] ?? restReached,
								strokeStyle: legendSwatches[i] ?? restReached,
								lineWidth: 0,
								hidden: !chart.isDatasetVisible(i),
								datasetIndex: i,
								pointStyle: 'circle',
							}));
						},
					},
				},
				tooltip: tooltip(t),
			},
			scales: {
				x: { stacked: true, grid: { display: false }, border: { display: false } },
				y: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, grid: { color: t.grid }, border: { display: false } },
			},
		},
	};
}

/** Implementation lifecycle doughnut; a slice or legend item opens the status cohort. */
export function statusConfig(m: AnalyticsModel, statusLabels: string[], t: ChartTheme, drill: Drill): Config {
	const total = m.totalImpl;
	return {
		type: 'doughnut',
		plugins: [centerTextPlugin],
		data: {
			labels: statusLabels,
			datasets: [
				{
					data: total > 0 ? LIFECYCLE_STATUSES.map((s) => m.statusCounts[s]) : [1],
					backgroundColor: total > 0 ? [...t.palette.status] : [t.palette.emptyRing],
					borderWidth: 2,
					borderColor: t.palette.surface,
				},
			],
		},
		options: {
			responsive: true,
			maintainAspectRatio: false,
			cutout: '68%',
			interaction: { mode: 'nearest', intersect: false },
			onClick: (evt: unknown, elems: ClickElems, chart?: ChartLike) => {
				if (total === 0) return;
				const idx = resolveClickIndex(evt, elems, chart, 'nearest');
				if (idx === null) return;
				const status = LIFECYCLE_STATUSES[idx];
				if (status) drill({ kind: 'chart-status', status });
			},
			plugins: {
				legend: {
					position: 'bottom',
					labels: { usePointStyle: true, boxWidth: 8, padding: 10, font: legendFont },
					onClick: (_evt: unknown, item: { index?: number }) => {
						if (total === 0 || typeof item?.index !== 'number') return;
						const status = LIFECYCLE_STATUSES[item.index];
						if (status) drill({ kind: 'chart-status', status });
					},
				},
				tooltip: { ...tooltip(t), enabled: total > 0 },
				// Light text on the dark card (analytics.js drew dark text in both themes).
				eemtsCenterText: { text: total.toLocaleString(), sub: tr('Classes'), color: t.tipTxt, subColor: t.tick },
			},
		},
	};
}

/** Churches trained vs. launching classes per period bucket; a bar opens its cohort. */
export function churchConfig(m: AnalyticsModel, t: ChartTheme, drill: Drill): Config {
	const { buckets, labels } = m.monthly;
	return {
		type: 'bar',
		data: {
			labels: [...labels],
			datasets: [
				{ label: tr('Churches Trained'), data: [...m.monthly.churchesTrained], backgroundColor: t.palette.churchesTrained, borderRadius: 6 },
				{ label: tr('Launching Classes'), data: [...m.monthly.churchesLaunching], backgroundColor: t.palette.launchingClasses, borderRadius: 6 },
			],
		},
		options: {
			responsive: true,
			maintainAspectRatio: false,
			interaction: { mode: 'index', axis: 'x', intersect: false },
			onClick: (evt: unknown, elems: ClickElems, chart?: ChartLike) => {
				const idx = resolveClickIndex(evt, elems, chart, 'nearest', 'x');
				if (idx === null || idx < 0 || idx >= buckets.count) return;
				drill({ kind: 'chart-month', monthLabel: labels[idx] ?? '', fromMonth: buckets.start + idx * buckets.span, months: buckets.span });
			},
			plugins: {
				legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, font: legendFont } },
				tooltip: tooltip(t),
			},
			scales: {
				y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: t.grid }, border: { display: false } },
				x: { grid: { display: false }, border: { display: false } },
			},
		},
	};
}

/**
 * Top programs (or nations, when a program is selected): people trained and people reached as two
 * series, one colour each (6.10.0, audits A3 and A6); a bar opens its cohort.
 */
export function compareConfig(m: AnalyticsModel, t: ChartTheme, drill: Drill): Config {
	const { entries, groupByProgram } = m.contributors;
	return {
		type: 'bar',
		data: {
			// No placeholder bar when empty: the screen shows its empty-state message instead.
			labels: entries.map((e) => e.label),
			datasets: [
				{ label: tr('People trained'), data: entries.map((e) => e.trained), backgroundColor: t.palette.trained, borderRadius: 6 },
				{ label: tr('People reached'), data: entries.map((e) => e.reached), backgroundColor: t.palette.reached, borderRadius: 6 },
			],
		},
		options: {
			indexAxis: 'y',
			responsive: true,
			maintainAspectRatio: false,
			interaction: { mode: 'index', axis: 'y', intersect: false },
			onClick: (evt: unknown, elems: ClickElems, chart?: ChartLike) => {
				if (!entries.length) return;
				const idx = resolveClickIndex(evt, elems, chart, 'nearest', 'y');
				if (idx === null) return;
				const picked = entries[idx];
				if (picked) drill({ kind: 'chart-contributor', byProgram: groupByProgram, label: picked.label, trained: picked.trained, reached: picked.reached });
			},
			plugins: {
				legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, font: legendFont } },
				tooltip: tooltip(t),
			},
			scales: {
				x: { beginAtZero: true, grid: { color: t.grid }, border: { display: false } },
				y: { grid: { display: false }, border: { display: false } },
			},
		},
	};
}
