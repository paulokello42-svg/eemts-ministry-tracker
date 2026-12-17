/**
 * Chart.js configurations for the Analytics screen, first ported from renderCharts() in
 * assets/js/analytics.js. Colours come from palette.ts. Chart.js itself is the global loaded from the CDN by portal-shell.php.
 */
import { tr } from '../../i18n';
import { FONT_STACK } from '../../ui/font';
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
type TooltipItem = {
	label?: string;
	dataIndex?: number;
	parsed?: number | { x?: number; y?: number };
	dataset?: { label?: string };
};

const CHART_EVENTS = ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove'] as const;

const legendFont = { family: FONT_STACK, size: 12 };

export const CHART_TOOLTIP_ID = 'eemts-chart-tooltip';

export interface ChartTooltipContext {
	chart: {
		canvas?: HTMLCanvasElement | null;
		options?: { plugins?: { tooltip?: { eemtsEmpty?: boolean } } };
		config?: { options?: { plugins?: { tooltip?: { eemtsEmpty?: boolean } } } };
	};
	tooltip: {
		opacity?: number;
		title?: string[];
		body?: Array<{ before?: string[]; lines?: string[]; after?: string[] }>;
		footer?: string[];
		labelColors?: Array<{ backgroundColor?: string; borderColor?: string }>;
		caretX?: number;
		caretY?: number;
	};
}

/** Hides the singleton external Chart.js HTML tooltip if present. */
export function hideChartTooltip(doc: Document = document): void {
	const el = doc.getElementById(CHART_TOOLTIP_ID);
	if (!el) return;
	el.style.opacity = '0';
	el.style.visibility = 'hidden';
	el.setAttribute('aria-hidden', 'true');
}

function ensureTooltipElement(doc: Document): HTMLDivElement {
	const existing = doc.getElementById(CHART_TOOLTIP_ID);
	if (existing instanceof HTMLDivElement) return existing;
	const el = doc.createElement('div');
	el.id = CHART_TOOLTIP_ID;
	el.className = 'eemts-chart-tooltip';
	el.setAttribute('role', 'tooltip');
	el.setAttribute('aria-hidden', 'true');
	el.style.position = 'fixed';
	el.style.pointerEvents = 'none';
	el.style.zIndex = '1080';
	el.style.opacity = '0';
	el.style.visibility = 'hidden';
	doc.body.appendChild(el);
	return el;
}

/**
 * External HTML tooltip handler for Portal Chart.js instances.
 * Renders on document.body above canvas boundaries, sibling cards, and chart center text.
 */
export function externalTooltipHandler(context: ChartTooltipContext): void {
	const { chart, tooltip: tip } = context;
	const canvas = chart?.canvas;
	const doc = canvas?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
	if (!doc || !doc.body) return;

	const isEmpty = Boolean(
		chart?.options?.plugins?.tooltip?.eemtsEmpty ??
			chart?.config?.options?.plugins?.tooltip?.eemtsEmpty,
	);
	if (isEmpty || !tip || tip.opacity === 0 || !canvas || !canvas.isConnected) {
		hideChartTooltip(doc);
		return;
	}

	const el = ensureTooltipElement(doc);
	el.replaceChildren();

	const titleLines = Array.isArray(tip.title) ? tip.title.filter(Boolean) : [];
	if (titleLines.length > 0) {
		const titleBox = doc.createElement('div');
		titleBox.className = 'eemts-chart-tooltip-title';
		for (const line of titleLines) {
			const row = doc.createElement('div');
			row.textContent = String(line);
			titleBox.appendChild(row);
		}
		el.appendChild(titleBox);
	}

	const bodyItems = Array.isArray(tip.body) ? tip.body : [];
	const labelColors = Array.isArray(tip.labelColors) ? tip.labelColors : [];
	if (bodyItems.length > 0) {
		const bodyBox = doc.createElement('div');
		bodyBox.className = 'eemts-chart-tooltip-body';
		bodyItems.forEach((item, idx) => {
			const text = [...(item.before ?? []), ...(item.lines ?? []), ...(item.after ?? [])].join(' ').trim();
			if (!text) return;
			const row = doc.createElement('div');
			row.className = 'eemts-chart-tooltip-row';
			const colors = labelColors[idx];
			if (colors && (colors.backgroundColor || colors.borderColor)) {
				const swatch = doc.createElement('span');
				swatch.className = 'eemts-chart-tooltip-swatch';
				swatch.setAttribute('aria-hidden', 'true');
				if (colors.backgroundColor) swatch.style.backgroundColor = String(colors.backgroundColor);
				if (colors.borderColor) swatch.style.borderColor = String(colors.borderColor);
				row.appendChild(swatch);
			}
			const labelSpan = doc.createElement('span');
			labelSpan.className = 'eemts-chart-tooltip-text';
			labelSpan.textContent = text;
			row.appendChild(labelSpan);
			bodyBox.appendChild(row);
		});
		if (bodyBox.childNodes.length > 0) el.appendChild(bodyBox);
	}

	const footerLines = Array.isArray(tip.footer) ? tip.footer.filter(Boolean) : [];
	if (footerLines.length > 0) {
		const footerBox = doc.createElement('div');
		footerBox.className = 'eemts-chart-tooltip-footer';
		for (const line of footerLines) {
			const row = doc.createElement('div');
			row.textContent = String(line);
			footerBox.appendChild(row);
		}
		el.appendChild(footerBox);
	}

	el.style.position = 'fixed';
	el.style.pointerEvents = 'none';
	el.style.zIndex = '1080';
	el.style.visibility = 'visible';
	el.style.opacity = '1';
	el.removeAttribute('aria-hidden');

	const rect = canvas.getBoundingClientRect();
	const margin = 8;
	const offset = 12;
	const caretX = Number(tip.caretX ?? 0);
	const caretY = Number(tip.caretY ?? 0);
	const tipRect = el.getBoundingClientRect();
	const tipW = tipRect.width || el.offsetWidth || 160;
	const tipH = tipRect.height || el.offsetHeight || 48;
	const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
	const vh = typeof window !== 'undefined' ? window.innerHeight : 768;

	let left = rect.left + caretX + offset;
	if (left + tipW + margin > vw) {
		left = rect.left + caretX - tipW - offset;
	}
	left = Math.max(margin, Math.min(Math.max(margin, vw - tipW - margin), left));

	let top = rect.top + caretY - 12;
	if (top + tipH + margin > vh) {
		top = vh - tipH - margin;
	}
	top = Math.max(margin, top);

	el.style.left = `${Math.round(left)}px`;
	el.style.top = `${Math.round(top)}px`;
}

/** Draws the total in the middle of the lifecycle doughnut (beforeDatasetsDraw so tooltips stay above). */
export const centerTextPlugin = {
	id: 'eemtsCenterText',
	beforeDatasetsDraw(chart: {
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

const tooltip = (t: ChartTheme, callbacks?: Record<string, unknown>, extra?: Record<string, unknown>): Config => ({
	enabled: false,
	external: externalTooltipHandler,
	backgroundColor: t.tipBg,
	titleColor: t.tipTxt,
	bodyColor: t.tipTxt,
	footerColor: t.tick,
	borderColor: t.tipBdr,
	borderWidth: 1,
	padding: 12,
	cornerRadius: 12,
	displayColors: true,
	...(callbacks ? { callbacks } : {}),
	...(extra ?? {}),
});

/**
 * Hero stacked bars (Jan–Dec): reached (bottom) and trained (top) per calendar month, with the
 * peak activity month highlighted in brand colours and all other months in soft blue tints.
 */
export function trajectoryConfig(m: AnalyticsModel, reachedLabel: string, trainedLabel: string, t: ChartTheme): Config {
	const { labels, peakIdx, reached, trained, maxMonthVal } = m.heroMonthly;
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
			events: [...CHART_EVENTS],
			interaction: { mode: 'index', intersect: false },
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
				tooltip: tooltip(t, {
					label: (ctx: TooltipItem) => `${ctx.dataset?.label || ''}: ${Number(typeof ctx.parsed === 'object' ? (ctx.parsed?.y ?? 0) : (ctx.parsed ?? 0)).toLocaleString()}`,
					footer: (items: TooltipItem[]) => {
						const idx = items[0]?.dataIndex;
						if (typeof idx !== 'number') return '';
						const total = (reached[idx] ?? 0) + (trained[idx] ?? 0);
						if (maxMonthVal > 0 && total > 0) {
							const pct = Math.round((total / maxMonthVal) * 100);
							return `${tr('Total')}: ${total.toLocaleString()} (${pct}% ${tr('of peak')})`;
						}
						return `${tr('Total')}: ${total.toLocaleString()}`;
					},
				}),
			},
			scales: {
				x: { stacked: true, grid: { display: false }, border: { display: false } },
				y: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, grid: { color: t.grid }, border: { display: false } },
			},
		},
	};
}

/** Implementation lifecycle doughnut; hover/tap shows slice counts and cohort percentages. */
export function statusConfig(m: AnalyticsModel, statusLabels: string[], t: ChartTheme): Config {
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
			events: [...CHART_EVENTS],
			interaction: { mode: 'nearest', intersect: false },
			plugins: {
				legend: {
					position: 'bottom',
					labels: { usePointStyle: true, boxWidth: 8, padding: 10, font: legendFont },
				},
				tooltip: tooltip(
					t,
					{
						label: (ctx: TooltipItem) => {
							const count = Number(typeof ctx.parsed === 'number' ? ctx.parsed : 0);
							const pct = total > 0 ? Math.round((count / total) * 100) : 0;
							return `${ctx.label || ''}: ${count.toLocaleString()} ${tr(count === 1 ? 'class' : 'classes')} (${pct}%)`;
						},
					},
					{ eemtsEmpty: total === 0 },
				),
				// Light text on the dark card (analytics.js drew dark text in both themes).
				eemtsCenterText: { text: total.toLocaleString(), sub: tr('Classes'), color: t.tipTxt, subColor: t.tick },
			},
		},
	};
}

/** Churches trained vs. launching classes per period bucket; hover/tap displays counts and activation ratio. */
export function churchConfig(m: AnalyticsModel, t: ChartTheme): Config {
	const { labels, churchesTrained, churchesLaunching } = m.monthly;
	return {
		type: 'bar',
		data: {
			labels: [...labels],
			datasets: [
				{ label: tr('Churches Trained'), data: [...churchesTrained], backgroundColor: t.palette.churchesTrained, borderRadius: 6 },
				{ label: tr('Launching Classes'), data: [...churchesLaunching], backgroundColor: t.palette.launchingClasses, borderRadius: 6 },
			],
		},
		options: {
			responsive: true,
			maintainAspectRatio: false,
			events: [...CHART_EVENTS],
			interaction: { mode: 'index', axis: 'x', intersect: false },
			plugins: {
				legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, font: legendFont } },
				tooltip: tooltip(t, {
					label: (ctx: TooltipItem) => `${ctx.dataset?.label || ''}: ${Number(typeof ctx.parsed === 'object' ? (ctx.parsed?.y ?? 0) : (ctx.parsed ?? 0)).toLocaleString()}`,
					footer: (items: TooltipItem[]) => {
						const idx = items[0]?.dataIndex;
						if (typeof idx !== 'number') return '';
						const trained = churchesTrained[idx] ?? 0;
						const launching = churchesLaunching[idx] ?? 0;
						if (trained > 0) {
							return `${tr('Activation')}: ${Math.round((launching / trained) * 100)}% (${launching.toLocaleString()} / ${trained.toLocaleString()})`;
						}
						return launching > 0 ? `${launching.toLocaleString()} ${tr('launching classes')}` : '';
					},
				}),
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
 * series, one colour each (6.10.0, audits A3 and A6); hover/tap shows detailed breakdown.
 */
export function compareConfig(m: AnalyticsModel, t: ChartTheme): Config {
	const { entries } = m.contributors;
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
			events: [...CHART_EVENTS],
			interaction: { mode: 'index', axis: 'y', intersect: false },
			plugins: {
				legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, font: legendFont } },
				tooltip: tooltip(t, {
					label: (ctx: TooltipItem) => `${ctx.dataset?.label || ''}: ${Number(typeof ctx.parsed === 'object' ? (ctx.parsed?.x ?? 0) : (ctx.parsed ?? 0)).toLocaleString()}`,
					footer: (items: TooltipItem[]) => {
						const idx = items[0]?.dataIndex;
						const picked = typeof idx === 'number' ? entries[idx] : undefined;
						if (!picked) return '';
						return `${tr('Combined')}: ${(picked.trained + picked.reached).toLocaleString()}`;
					},
				}),
			},
			scales: {
				x: { beginAtZero: true, grid: { color: t.grid }, border: { display: false } },
				y: { grid: { display: false }, border: { display: false } },
			},
		},
	};
}
