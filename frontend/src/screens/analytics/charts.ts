/**
 * Chart.js configurations for the Analytics screen, ported 1:1 from renderCharts() in
 * assets/js/analytics.js. Chart.js itself is the global loaded from the CDN by portal-shell.php.
 */
import { tr } from '../../i18n';
import type { DrilldownSpec } from '../../legacy';
import { LIFECYCLE_STATUSES, type AnalyticsModel } from './model';

export interface ChartTheme {
	isDark: boolean;
	tick: string;
	grid: string;
	tipBg: string;
	tipTxt: string;
	tipBdr: string;
}

export function chartTheme(isDark: boolean): ChartTheme {
	return {
		isDark,
		tick: isDark ? '#94a3b8' : '#7b858b',
		grid: isDark ? 'rgba(148, 163, 184, 0.14)' : '#eef1f4',
		tipBg: isDark ? '#131c31' : '#ffffff',
		tipTxt: isDark ? '#f1f5f9' : '#231f20',
		tipBdr: isDark ? '#263352' : '#e4e8ec',
	};
}

export const isDarkTheme = (doc: Document = document): boolean => doc.documentElement.getAttribute('data-eemts-theme') === 'dark';

/** Fixed English text drawn on the canvases (translated through tr() at draw time). */
export const CHART_TEXTS = ['Classes', 'Churches Trained', 'Launching Classes', 'Total Impact'] as const;

type Config = Record<string, unknown>;
type ClickElems = Array<{ index: number }>;
type Drill = (spec: DrilldownSpec) => void;

const legendFont = { family: 'Open Sans', size: 11 };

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
		ctx.font = '700 21px "Open Sans"';
		ctx.fillText(opts.text, cx, cy - 7);
		if (opts.sub) {
			ctx.fillStyle = opts.subColor || '#7b858b';
			ctx.font = '500 11px "Open Sans"';
			ctx.fillText(opts.sub, cx, cy + 13);
		}
		ctx.restore();
	},
};

/** Hero stacked bars: reached (top) and trained per period bucket, the peak bucket in full colour. */
export function trajectoryConfig(m: AnalyticsModel, reachedLabel: string, trainedLabel: string, t: ChartTheme): Config {
	const { peakIdx, labels } = m.monthly;
	const peakReached = t.isDark ? '#6bb0d9' : '#4f87a9';
	const restReached = t.isDark ? '#253452' : '#ebf0f9';
	const peakTrained = t.isDark ? '#5896ff' : '#003595';
	const restTrained = t.isDark ? '#16223d' : '#c5d6ee';
	return {
		type: 'bar',
		data: {
			labels: [...labels],
			datasets: [
				{
					label: reachedLabel,
					data: m.monthly.reached,
					backgroundColor: labels.map((_, i) => (i === peakIdx ? peakReached : restReached)),
					borderRadius: 10,
					borderSkipped: false,
					maxBarThickness: 38,
				},
				{
					label: trainedLabel,
					data: m.monthly.trained,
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
			plugins: {
				legend: { position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 8, font: legendFont } },
				tooltip: {
					backgroundColor: t.tipBg,
					titleColor: t.tipTxt,
					bodyColor: t.tipTxt,
					borderColor: t.tipBdr,
					borderWidth: 1,
					padding: 12,
					cornerRadius: 12,
					displayColors: true,
				},
			},
			scales: {
				x: { stacked: true, grid: { display: false }, border: { display: false } },
				y: { stacked: true, beginAtZero: true, grid: { color: t.grid }, border: { display: false } },
			},
		},
	};
}

/** Implementation lifecycle doughnut; a slice opens the status cohort. */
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
					backgroundColor: total > 0 ? ['#d2cba4', '#4f87a9', '#81a7a1', '#c22026'] : [t.isDark ? '#253452' : '#f3f5f7'],
					borderWidth: 2,
					borderColor: t.isDark ? '#131c31' : '#ffffff',
				},
			],
		},
		options: {
			responsive: true,
			maintainAspectRatio: false,
			cutout: '68%',
			onClick: (_evt: unknown, elems: ClickElems) => {
				if (!elems || !elems.length || total === 0) return;
				const status = LIFECYCLE_STATUSES[elems[0]!.index];
				if (status) drill({ kind: 'chart-status', status });
			},
			plugins: {
				legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, padding: 10, font: legendFont } },
				tooltip: { enabled: total > 0 },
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
				{ label: tr('Churches Trained'), data: m.monthly.churchesTrained, backgroundColor: t.isDark ? '#253452' : '#d6e2f5', borderRadius: 6 },
				{ label: tr('Launching Classes'), data: m.monthly.churchesLaunching, backgroundColor: t.isDark ? '#5896ff' : '#003595', borderRadius: 6 },
			],
		},
		options: {
			responsive: true,
			maintainAspectRatio: false,
			onClick: (_evt: unknown, elems: ClickElems) => {
				if (!elems || !elems.length) return;
				const idx = elems[0]!.index;
				if (typeof idx !== 'number' || idx < 0 || idx >= buckets.count) return;
				drill({ kind: 'chart-month', monthLabel: labels[idx] ?? '', fromMonth: buckets.start + idx * buckets.span, months: buckets.span });
			},
			plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, font: legendFont } } },
			scales: {
				y: { beginAtZero: true, grid: { color: t.grid }, border: { display: false } },
				x: { grid: { display: false }, border: { display: false } },
			},
		},
	};
}

/** Top programs (or nations, when a program is selected) by combined impact; a bar opens its cohort. */
export function compareConfig(m: AnalyticsModel, t: ChartTheme, drill: Drill): Config {
	const { entries, groupByProgram } = m.contributors;
	return {
		type: 'bar',
		data: {
			// No placeholder bar when empty: the screen shows its empty-state message instead.
			labels: entries.map((e) => e[0]),
			datasets: [
				{
					label: tr('Total Impact'),
					data: entries.map((e) => e[1]),
					backgroundColor: t.isDark
						? ['#5896ff', '#6bb0d9', '#88b8b1', '#94a3b8', '#e6c64c', '#d2cba4']
						: ['#003595', '#4f87a9', '#81a7a1', '#7b858b', '#d3b337', '#d2cba4'],
					borderRadius: 6,
				},
			],
		},
		options: {
			indexAxis: 'y',
			responsive: true,
			maintainAspectRatio: false,
			onClick: (_evt: unknown, elems: ClickElems) => {
				if (!elems || !elems.length || !entries.length) return;
				const picked = entries[elems[0]!.index];
				if (picked) drill({ kind: 'chart-contributor', byProgram: groupByProgram, label: picked[0], value: picked[1] });
			},
			plugins: { legend: { display: false } },
			scales: {
				x: { beginAtZero: true, grid: { color: t.grid }, border: { display: false } },
				y: { grid: { display: false }, border: { display: false } },
			},
		},
	};
}
