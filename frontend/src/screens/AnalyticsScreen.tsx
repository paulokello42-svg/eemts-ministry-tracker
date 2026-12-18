/**
 * Dashboard tab (#pane-analytics), migrated from assets/js/analytics.js.
 *
 * React draws the entire dashboard natively: KPI cards, the trajectory chart, the Story Tracker,
 * EE Story Coaching (with the 30-guide Field Playbook modal), Annual Strategic Plan tracker,
 * Evangelism Explosion Identity Wall, the health gauge and cards, the three breakdown charts and
 * the Top 10 leaderboard. Drilldowns, nation drill and tab jumps go through the bridge.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { NationBadge } from '../components/NationBadge';
import { KpiSkeletonStrip, TableSkeleton } from '../components/Skeleton';
import { currentLocale, fmt, requestTranslations, tr, useLocaleVersion } from '../i18n';
import { getLegacy, LEGACY_EVENTS, type DrilldownSpec } from '../legacy';
import { LoadErrorAlert } from '../components/LoadErrorAlert';
import { fetchRollupSummary, type RollupSummaryResponse } from '../runtime/scaleClient';
import { useLegacyState } from '../useLegacyState';
import { Button, Segmented, SortableTh, sortRows, useSort, type SortDir } from '../ui';
import { CHART_TEXTS, chartTheme, churchConfig, compareConfig, hideChartTooltip, isDarkTheme, statusConfig, trajectoryConfig } from './analytics/charts';
import { loadChartJs } from './analytics/chartLoader';
import { IdentityWallCard } from './analytics/IdentityWallCard';
import { StrategicPlanCard } from './analytics/StrategicPlanCard';
import { StoryCoachCard } from './analytics/StoryCoachCard';
import { SaturationMapCard } from './analytics/SaturationMapCard';
import { FONT_STACK } from '../ui/font';
import {
	LIFECYCLE_STATUSES,
	computeAnalytics,
	gaugeSegments,
	leaderboardCsv,
	rollupSummaryToAnalytics,
	scoreBarPct,
	trajectoryEmptyHint,
	type OutOfRangeDates,
	type GaugeMetric,
	type GaugeMode,
	type LeaderRow,
	type LeaderSortKey,
	type TrajectoryEmptyHint,
} from './analytics/model';

/** localStorage keys shared with bindCollapsibleSection() in state.js ('1' = collapsed). */
export const COLLAPSE_KEYS = {
	hero: 'eemts_dash_collapse_hero',
	map: 'eemts_dash_collapse_map',
	health: 'eemts_dash_collapse_health',
	charts: 'eemts_dash_collapse_charts',
	leaderboard: 'eemts_dash_collapse_lb',
} as const;

const GAUGE_TABS: Array<{ id: GaugeMode; label: string }> = [
	{ id: 'activation', label: 'Activation' },
	{ id: 'discipleship', label: 'Discipleship' },
	{ id: 'retention', label: 'Retention' },
];

/** Leaderboard columns the table can be sorted by (6.10.0, audit T1): every number, and the nation. */
type LeaderColumn = LeaderSortKey | 'nation';
const LEADER_COLUMNS: readonly LeaderColumn[] = ['nation', 'chImpl', 'beingTaught', 'graduated', 'ws', 'score'];
const leaderFirstDir = (key: LeaderColumn): SortDir => (key === 'nation' ? 'asc' : 'desc');

const drill = (spec: DrilldownSpec): void => getLegacy().actions.drilldown(spec);

function readCollapsed(key: string): boolean {
	try {
		return window.localStorage.getItem(key) === '1';
	} catch {
		return false;
	}
}

function useCollapsed(key: string): [boolean, () => void] {
	const [collapsed, setCollapsed] = useState(() => readCollapsed(key));
	const toggle = (): void => {
		setCollapsed((c) => {
			try {
				window.localStorage.setItem(key, c ? '0' : '1');
			} catch {
				/* storage unavailable: keep the in-memory state */
			}
			return !c;
		});
	};
	return [collapsed, toggle];
}

function prefersMotion(): boolean {
	return typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Counts up to a new value over 380 ms directly in the text node (zero per-frame React re-renders); instant under reduced motion. */
function CountUp({ value, suffix = '', className }: { value: number; suffix?: string; className?: string }) {
	const end = Math.max(0, Number(value) || 0);
	const spanRef = useRef<HTMLSpanElement>(null);
	const prev = useRef(end);
	useEffect(() => {
		const start = prev.current;
		prev.current = end;
		const el = spanRef.current;
		if (!el) return undefined;
		if (start === end || !prefersMotion()) {
			el.textContent = `${fmt(end)}${suffix}`;
			return undefined;
		}
		let frame = 0;
		const t0 = performance.now();
		const step = (now: number): void => {
			const progress = Math.min(1, (now - t0) / 380);
			const eased = 1 - Math.pow(1 - progress, 3);
			const current = Math.round(start + (end - start) * eased);
			el.textContent = `${fmt(current)}${suffix}`;
			if (progress < 1) frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
		return () => cancelAnimationFrame(frame);
	}, [end, suffix]);
	return <span ref={spanRef} className={className}>{`${fmt(end)}${suffix}`}</span>;
}

function CollapseButton({ collapsed, onToggle, show, hide, label }: { collapsed: boolean; onToggle: () => void; show?: string; hide?: string; label?: string }) {
	return (
		<button
			type="button"
			className={`eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-shrink-0 tw-whitespace-nowrap ${show ? 'tw-py-1 tw-px-4' : ''}`}
			aria-expanded={!collapsed}
			title={label}
			aria-label={show ? undefined : label}
			onClick={onToggle}
		>
			<Icon name={collapsed ? 'chevronDown' : 'chevronUp'} className={show ? 'eemts-icon-xs tw-me-1' : 'eemts-icon-xs'} />
			{show && hide && <span>{tr(collapsed ? show : hide)}</span>}
		</button>
	);
}

/** The numbers behind a chart, for screen readers (6.10.0, audit A6). */
export interface ChartTable {
	columns: string[];
	rows: Array<{ label: string; values: number[] }>;
}

/**
 * A Chart.js canvas. Created once, then updated in place when `dataKey` changes, so Chart.js
 * animates from the old values to the new ones instead of redrawing from zero (6.10.0, audit A5).
 * It is created again only when `rebuildKey` (the theme) changes. Under reduced motion it never
 * animates. Loads Chart.js on demand when `window.Chart` is not yet present (keeps ~200 KB off
 * Sign-In & non-Dashboard views). A visually hidden table carries the same numbers.
 */
function ChartCanvas({
	config,
	dataKey,
	rebuildKey,
	wrapClass,
	empty,
	emptyMsg,
	emptyNote,
	label,
	table,
}: {
	config: () => Record<string, unknown>;
	dataKey: string;
	rebuildKey: string;
	wrapClass: string;
	empty?: boolean;
	emptyMsg?: string;
	/** Shown under the empty message: why there is nothing to draw and what to do. */
	emptyNote?: ReactNode;
	label: string;
	table?: ChartTable;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const chartRef = useRef<EemtsChartInstance | null>(null);
	const appliedKey = useRef('');
	const configRef = useRef(config);
	configRef.current = config;
	const [chartReady, setChartReady] = useState<boolean>(() => Boolean(window.Chart));
	const [loadingChart, setLoadingChart] = useState<boolean>(() => !window.Chart && Boolean(window.EEMTS_CONFIG?.chartJs?.url));

	useEffect(() => {
		if (window.Chart) {
			setChartReady(true);
			setLoadingChart(false);
			return undefined;
		}
		if (!window.EEMTS_CONFIG?.chartJs?.url) return undefined;
		let cancelled = false;
		setLoadingChart(true);
		void loadChartJs().then((ctor) => {
			if (cancelled) return;
			setLoadingChart(false);
			if (ctor) setChartReady(true);
		});
		return () => {
			cancelled = true;
		};
	}, []);

	const dataKeyRef = useRef(dataKey);
	dataKeyRef.current = dataKey;
	const appliedTheme = useRef('');
	const themeKeyRef = useRef(rebuildKey);
	themeKeyRef.current = rebuildKey;
	useEffect(() => {
		const ChartJs = window.Chart;
		const canvas = canvasRef.current;
		if (!ChartJs || !canvas) return undefined;
		const theme = chartTheme(isDarkTheme());
		ChartJs.defaults.font.family = FONT_STACK;
		ChartJs.defaults.color = theme.tick;
		const chart = new ChartJs(canvas, withMotion(configRef.current()));
		chartRef.current = chart;
		appliedKey.current = dataKeyRef.current;
		appliedTheme.current = themeKeyRef.current;
		// A canvas never redraws by itself when the web font arrives: redraw once Open Sans is ready.
		const fonts = document.fonts;
		if (fonts && fonts.status !== 'loaded') {
			void fonts.ready.then(() => {
				if (chartRef.current === chart) chart.update('none');
			});
		}
		const onHideTooltip = () => hideChartTooltip(canvas.ownerDocument);
		canvas.addEventListener('mouseleave', onHideTooltip);
		window.addEventListener('scroll', onHideTooltip, { capture: true, passive: true });
		window.addEventListener('eemts:tab-shown', onHideTooltip);
		window.addEventListener('resize', onHideTooltip, { passive: true });
		window.addEventListener('blur', onHideTooltip);
		return () => {
			canvas.removeEventListener('mouseleave', onHideTooltip);
			window.removeEventListener('scroll', onHideTooltip, true);
			window.removeEventListener('eemts:tab-shown', onHideTooltip);
			window.removeEventListener('resize', onHideTooltip);
			window.removeEventListener('blur', onHideTooltip);
			hideChartTooltip(canvas.ownerDocument);
			chart.destroy();
			chartRef.current = null;
		};
	}, [chartReady]);

	useEffect(() => {
		const chart = chartRef.current;
		if (!chart) return;
		const themeChanged = appliedTheme.current !== rebuildKey;
		const dataChanged = appliedKey.current !== dataKey;
		if (!themeChanged && !dataChanged) return;
		appliedTheme.current = rebuildKey;
		appliedKey.current = dataKey;
		if (themeChanged && window.Chart) {
			window.Chart.defaults.color = chartTheme(isDarkTheme()).tick;
		}
		applyConfig(chart, withMotion(configRef.current()));
		chart.update(themeChanged || !prefersMotion() ? 'none' : undefined);
	}, [dataKey, rebuildKey]);

	return (
		<div className={`${wrapClass}${empty ? ' is-chart-empty' : ''}`}>
			<canvas ref={canvasRef} tabIndex={-1} role="img" aria-label={tr(label)} aria-hidden={empty || undefined} />
			{loadingChart && !empty && (
				<div className="eemts-skel tw-absolute tw-inset-0 tw-rounded-eemts-card" aria-hidden="true" />
			)}
			{empty && !emptyNote && <div className="eemts-chart-empty-pill" style={{ display: 'inline-flex' }}>{tr(emptyMsg ?? 'No records in selected filter window')}</div>}
			{empty && emptyNote && (
				<div className="eemts-chart-empty-state" role="status">
					<p className="eemts-chart-empty-title">{tr(emptyMsg ?? 'No records in selected filter window')}</p>
					{emptyNote}
				</div>
			)}
			{table && !empty && table.rows.length > 0 && (
				<table className="tw-sr-only">
					<caption>{tr(label)}</caption>
					<thead>
						<tr>
							{table.columns.map((c, i) => (
								<th key={i} scope="col">
									{c}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{table.rows.map((r, i) => (
							<tr key={i}>
								<th scope="row">{r.label}</th>
								{r.values.map((v, j) => (
									<td key={j}>{fmt(v)}</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			)}
		</div>
	);
}

/** Turns Chart.js animation off under reduced motion. */
function withMotion(config: Record<string, unknown>): Record<string, unknown> {
	if (prefersMotion()) return config;
	return { ...config, options: { ...((config.options as Record<string, unknown>) || {}), animation: false } };
}

/** Copies a fresh config into a live chart, keeping its dataset objects so Chart.js can animate between values. */
function applyConfig(chart: EemtsChartInstance, next: Record<string, unknown>): void {
	const data = (next.data as { labels?: unknown[]; datasets?: Array<Record<string, unknown>> }) || {};
	const sets = data.datasets || [];
	chart.data.labels = data.labels ? [...data.labels] : [];
	sets.forEach((ds, i) => {
		const current = chart.data.datasets[i];
		if (current) Object.assign(current, ds);
		else chart.data.datasets.push(ds);
	});
	chart.data.datasets.length = sets.length;
	if (next.options) chart.options = next.options as Record<string, unknown>;
}

function Gauge({ metric, isDark }: { metric: GaugeMetric; isDark: boolean }) {
	const { gaugeOn, gaugeOff } = chartTheme(isDark).palette;
	return (
		<svg viewBox="0 0 240 132" width="232" height="128" role="img" aria-label={`${metric.pct}%`}>
			{gaugeSegments(metric.pct).map((s, i) => (
				<line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={s.active ? gaugeOn : gaugeOff} strokeWidth="10" strokeLinecap="round" className={s.active ? 'is-on' : 'is-off'} />
			))}
			<text className="eemts-rx-gauge-val" x="120" y="96" textAnchor="middle" fill="#231f20" fontFamily={FONT_STACK} fontSize="28" fontWeight="700">{`${fmt(Number(metric.pct))}%`}</text>
			<text className="eemts-rx-gauge-sub" x="120" y="117" textAnchor="middle" fill="#5f686d" fontFamily={FONT_STACK} fontSize="12" fontWeight="600">{metric.centerSub}</text>
		</svg>
	);
}

/**
 * Graduation status of a nation (6.10.0, audit R1): one wording on the podium and in the table. Classes
 * past their graduation date are shown as due, in amber, never as a points penalty.
 */
function DueBadge({ row, podium }: { row: LeaderRow; podium?: boolean }) {
	const cls = podium ? 'tw-mt-2' : 'eemts-lb-status-pill';
	if (row.dueGrad > 0) {
		const text = row.dueGrad === 1 ? tr('1 graduation due') : `${row.dueGrad} ${tr('graduations due')}`;
		return (
			<span className={`eemts-badge-gold ${cls}`} title={tr('Classes past their graduation date')}>
				{text}
			</span>
		);
	}
	return <span className={`eemts-badge-green-soft ${cls}`}>{tr('On schedule')}</span>;
}

/** Click or Enter / Space on a leaderboard nation drills the whole portal down to it. */
function nationProps(nation: string) {
	const go = (): void => {
		void getLegacy().actions.drillNation(nation);
	};
	return {
		role: 'button',
		tabIndex: 0,
		'aria-label': `${tr('Open')} ${nation}`,
		onClick: go,
		onKeyDown: (e: KeyboardEvent) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				go();
			}
		},
	};
}

function downloadCsv(csv: string, filename: string): void {
	const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Today as YYYY-MM-DD in the user's own time zone (never through UTC). */
function localIsoDate(d: Date): string {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The empty trajectory chart says why it is empty, so 40 scheduled workshops never look like a broken chart (6.11.1). */
function TrajectoryEmptyNote({ hint, onOpenWorkshops }: { hint: TrajectoryEmptyHint; onOpenWorkshops: () => void }) {
	let note: string;
	if (hint.overdueWorkshops > 0) {
		note = `${hint.overdueWorkshops.toLocaleString()} ${tr(hint.overdueWorkshops === 1 ? 'workshop has ended but is not marked Completed yet.' : 'workshops have ended but are not marked Completed yet.')} ${tr('Mark them Completed to count the people trained.')}`;
	} else if (hint.openWorkshops > 0 || hint.scheduledClasses > 0) {
		note = `${tr('Scheduled in this period:')} ${hint.openWorkshops.toLocaleString()} ${tr(hint.openWorkshops === 1 ? 'workshop' : 'workshops')}, ${hint.scheduledClasses.toLocaleString()} ${tr(hint.scheduledClasses === 1 ? 'class' : 'classes')}. ${tr('Bars appear when a workshop is Completed or a class is Ongoing or Graduated.')}`;
	} else {
		note = tr('Add a workshop or a class to start this chart.');
	}
	return (
		<>
			<p className="eemts-chart-empty-note">{note}</p>
			{(hint.openWorkshops > 0 || hint.overdueWorkshops > 0) && (
				<Button size="sm" variant="outline" onClick={onOpenWorkshops}>
					<Icon name="presentation" className="eemts-icon-xs" />
					<span>{tr('Open Workshops')}</span>
				</Button>
			)}
		</>
	);
}

/** Records left out of a time chart because their date is outside the valid year range (6.11.2). */
function OutOfRangeNote({
	dates,
	lastYear,
	canEdit,
	onOpenRecord,
}: {
	dates: OutOfRangeDates;
	lastYear: number;
	canEdit: boolean;
	onOpenRecord: (kind: 'workshop' | 'implementation', code: string) => void;
}) {
	if (dates.count === 0) return null;
	const more = dates.count - dates.items.length;
	return (
		<p className="eemts-chart-range-note" role="note">
			<Icon name="alertTriangle" className="eemts-icon-xs" />
			<span>
				{`${dates.count.toLocaleString()} ${tr(dates.count === 1 ? 'record is' : 'records are')} ${tr('left out of this chart because its date is before 1960 or after')} ${lastYear}`}
				{dates.items.length > 0 && (
					<>
						{': '}
						{dates.items.map((item, idx) => (
							<span key={`${item.kind}:${item.code}:${idx}`}>
								{idx > 0 ? ', ' : ''}
								<button
									type="button"
									className="eemts-chart-range-link"
									onClick={() => onOpenRecord(item.kind, item.code)}
									title={`${tr('Open')} ${item.code}`}
								>
									<span translate="no">{item.code}</span>
								</button>
								{item.date ? (
									<span className="eemts-chart-range-date">
										{' '}
										({tr(item.field === 'grad' ? 'Graduation date' : 'Start date')}: <span translate="no">{item.date}</span>)
									</span>
								) : null}
							</span>
						))}
						{more > 0 ? ` ${tr('and')} ${more.toLocaleString()} ${tr('more')}` : ''}
					</>
				)}
				{`. ${tr(canEdit ? 'Select a record to review and update its date.' : 'Select a record to review its dates.')}`}
			</span>
		</p>
	);
}

export function AnalyticsScreen() {
	const input = useLegacyState(() => getLegacy().getAnalyticsInput());
	const isLoading = useLegacyState((s) => Boolean(s.isLoading && !s.hasLoadedData));
	const ctx = useLegacyState((s) => s.context);
	const scaleMode = useLegacyState((s) => Boolean(s.scaleMode));
	const activeNation = useLegacyState((s) => s.activeNation);
	const activeYear = useLegacyState((s) => s.activeYear);
	const dateFrom = useLegacyState((s) => String(s.dateFrom || ''));
	const dateTo = useLegacyState((s) => String(s.dateTo || ''));
	const hierarchy = useLegacyState((s) => s.hierarchy as { continents?: Array<{ regions?: Array<{ nations?: Array<{ id?: number; name?: string }> }>; nations?: Array<{ id?: number; name?: string }> }> } | undefined);
	const rawPrograms = useLegacyState((s) => s.allPrograms || s.programs);

	const [rollupSummary, setRollupSummary] = useState<RollupSummaryResponse | null>(null);
	const [scaleLoading, setScaleLoading] = useState(false);
	const [scaleError, setScaleError] = useState('');
	const [reloadSeq, setReloadSeq] = useState(0);

	useEffect(() => {
		if (!scaleMode) return undefined;
		const onDataUpdated = (ev: Event) => {
			const detail = (ev as CustomEvent<{ loading?: boolean }>).detail;
			if (detail?.loading) return;
			setReloadSeq((n) => n + 1);
		};
		window.addEventListener(LEGACY_EVENTS.dataUpdated, onDataUpdated);
		return () => window.removeEventListener(LEGACY_EVENTS.dataUpdated, onDataUpdated);
	}, [scaleMode]);

	const nationNamesById = useMemo(() => {
		const map: Record<number, string> = {};
		const continents = hierarchy?.continents || [];
		for (const c of continents) {
			for (const n of c.nations || []) {
				if (n.id && n.name) map[Number(n.id)] = n.name;
			}
			for (const r of c.regions || []) {
				for (const n of r.nations || []) {
					if (n.id && n.name) map[Number(n.id)] = n.name;
				}
			}
		}
		return map;
	}, [hierarchy]);

	const programNamesById = useMemo(() => {
		const map: Record<number, string> = {};
		for (const p of rawPrograms || []) {
			const id = Number(p.id || 0);
			const name = String(p.name || '');
			if (id > 0 && name) map[id] = name;
		}
		return map;
	}, [rawPrograms]);

	const { workshops, implementations, categoryLabels: labels, activeProgramId } = input;

	useEffect(() => {
		if (!scaleMode) return undefined;
		const ac = new AbortController();
		setScaleLoading(true);
		setScaleError('');
		const pid = Number(activeProgramId);
		void fetchRollupSummary(
			{
				nation: activeNation && activeNation !== 'ALL_REGION' ? activeNation : undefined,
				year: activeYear && activeYear !== 'ALL' ? activeYear : undefined,
				fromMonth: dateFrom ? dateFrom.slice(0, 7) : undefined,
				toMonth: dateTo ? dateTo.slice(0, 7) : undefined,
				programId: Number.isFinite(pid) && pid > 0 ? pid : undefined,
			},
			{ signal: ac.signal },
		)
			.then((res) => {
				if (ac.signal.aborted) return;
				setRollupSummary(res);
				setScaleLoading(false);
			})
			.catch((err: unknown) => {
				if (ac.signal.aborted || (err instanceof Error && err.name === 'AbortError')) return;
				setScaleError(err instanceof Error && err.message ? err.message : 'Unable to load analytics summary.');
				setScaleLoading(false);
			});
		return () => ac.abort();
	}, [scaleMode, activeNation, activeYear, dateFrom, dateTo, activeProgramId, reloadSeq]);

	const [isDark, setIsDark] = useState(() => isDarkTheme());
	useEffect(() => {
		const sync = () => setIsDark(isDarkTheme());
		sync();
		const obs = new MutationObserver(sync);
		obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-eemts-theme'] });
		return () => obs.disconnect();
	}, []);
	const localeVer = useLocaleVersion();
	const locale = currentLocale();
	const peakImpactLabel = tr('peak impact');
	const noObstaclesLabel = tr('No obstacles logged');

	const m = useMemo(() => {
		const translateAnalytics = (s: string): string =>
			s === 'peak impact' ? peakImpactLabel : s === 'No obstacles logged' ? noObstaclesLabel : tr(s);
		if (scaleMode) {
			const emptyRollup: RollupSummaryResponse = {
				kpis: {
					ws_total: 0,
					ws_completed: 0,
					ws_cancelled: 0,
					ws_churches: 0,
					ws_participants: 0,
					ws_tb_used: 0,
					ws_ab_used: 0,
					impl_total: 0,
					impl_ongoing: 0,
					impl_graduated: 0,
					impl_halted: 0,
					impl_enrolled: 0,
					impl_graduated_pax: 0,
					impl_materials_issued: 0,
					impl_materials_used: 0,
					stories_total: 0,
					standalone_stories: 0,
				},
				monthlyTrend: [],
				byNation: [],
				byProgram: [],
			};
			return rollupSummaryToAnalytics(rollupSummary ?? emptyRollup, {
				categoryLabels: labels,
				activeProgramId,
				nationNamesById,
				programNamesById,
				now: new Date(),
				translate: translateAnalytics,
				fullTranslate: tr,
				locale,
			});
		}
		return computeAnalytics(
			{ workshops, implementations, categoryLabels: labels, activeProgramId },
			new Date(),
			translateAnalytics,
			locale,
			tr,
		);
	}, [scaleMode, rollupSummary, nationNamesById, programNamesById, workshops, implementations, labels, activeProgramId, locale, localeVer, peakImpactLabel, noObstaclesLabel]);

	const [gaugeMode, setGaugeMode] = useState<GaugeMode>('activation');
	const [storyBarOpen, setStoryBarOpen] = useState(false);
	const [sort, setSort] = useSort<LeaderColumn>('leaderboard', LEADER_COLUMNS, { key: 'score', dir: 'desc' }, leaderFirstDir);
	const [showFormula, setShowFormula] = useState(false);
	const [heroCollapsed, toggleHero] = useCollapsed(COLLAPSE_KEYS.hero);
	const [mapCollapsed, toggleMap] = useCollapsed(COLLAPSE_KEYS.map);
	const [healthCollapsed, toggleHealth] = useCollapsed(COLLAPSE_KEYS.health);
	const [chartsCollapsed, toggleCharts] = useCollapsed(COLLAPSE_KEYS.charts);
	const [lbCollapsed, toggleLb] = useCollapsed(COLLAPSE_KEYS.leaderboard);

	const actions = getLegacy().actions;
	const gauge = m.gauge[gaugeMode];
	// Medals and ranks follow the performance score whatever the table is sorted by (6.10.0, audit R1).
	const scoreRank = new Map(m.leaderboard.map((r, i) => [r.nation, i + 1] as const));
	const sortKey = sort.key;
	const sorted = sortKey ? sortRows(m.leaderboard, (r) => r[sortKey], sort.dir) : m.leaderboard;
	const podium = m.leaderboard.slice(0, 3);
	const contributors = m.contributors;

	const reachedLabel = tr(labels.reached_label);
	const trainedLabel = tr(`${labels.participant_term} Trained`);
	const statusLabels = LIFECYCLE_STATUSES.map((s) => tr(s));
	// Text drawn on the canvases: the DOM translator never sees it, so ask for it here (6.9.7).
	const canvasTexts = [labels.reached_label, `${labels.participant_term} Trained`, ...LIFECYCLE_STATUSES, ...CHART_TEXTS];
	const canvasTextKey = canvasTexts.join('|');
	useEffect(() => {
		requestTranslations(canvasTextKey.split('|'));
	}, [canvasTextKey, locale]);
	const translatedCanvasTexts = CHART_TEXTS.map((t) => tr(t));
	// dataKey: what a chart shows (updated in place); rebuildKey: the theme (the chart is created again).
	const rebuildKey = isDark ? 'dark' : 'light';
	const trajKey = JSON.stringify([m.heroMonthly.labels, m.heroMonthly.reached, m.heroMonthly.trained, m.heroMonthly.peakIdx, reachedLabel, trainedLabel]);
	const statusKey = JSON.stringify([m.statusCounts, m.totalImpl, statusLabels, translatedCanvasTexts]);
	const churchKey = JSON.stringify([m.monthly.labels, m.monthly.churchesTrained, m.monthly.churchesLaunching, translatedCanvasTexts]);
	const compareKey = JSON.stringify([contributors, translatedCanvasTexts]);
	const trajTable: ChartTable = {
		columns: [tr('Period'), reachedLabel, trainedLabel],
		rows: m.heroMonthly.labels.map((l, i) => ({ label: l, values: [m.heroMonthly.reached[i] ?? 0, m.heroMonthly.trained[i] ?? 0] })),
	};
	const statusTable: ChartTable = {
		columns: [tr('Status'), tr('Classes')],
		rows: LIFECYCLE_STATUSES.map((st, i) => ({ label: statusLabels[i] ?? st, values: [m.statusCounts[st]] })),
	};
	const churchTable: ChartTable = {
		columns: [tr('Period'), tr('Churches Trained'), tr('Launching Classes')],
		rows: m.monthly.labels.map((l, i) => ({ label: l, values: [m.monthly.churchesTrained[i] ?? 0, m.monthly.churchesLaunching[i] ?? 0] })),
	};
	const compareTable: ChartTable = {
		columns: [tr(contributors.groupByProgram ? 'Program' : 'Nation'), tr('People trained'), tr('People reached')],
		rows: contributors.entries.map((e) => ({ label: e.label, values: [e.trained, e.reached] })),
	};
	const compareTitle = tr(contributors.groupByProgram ? 'Top EE Programs' : 'Top Nations');
	const hasChurchActivity = m.monthly.churchesTrained.some((v) => v > 0) || m.monthly.churchesLaunching.some((v) => v > 0);
	const trajEmpty = m.heroMonthly.maxMonthVal === 0;
	const trajHint = !scaleMode && trajEmpty ? trajectoryEmptyHint(input.workshops, input.implementations, localIsoDate(new Date())) : null;

	const loadError = useLegacyState((s) => (s.hasLoadedData ? '' : s.loadError || ''));
	const effectiveError = scaleMode ? (rollupSummary ? '' : scaleError) : loadError;
	if (effectiveError) return <LoadErrorAlert message={effectiveError} />;
	const showSkeleton = scaleMode ? scaleLoading && !rollupSummary : isLoading && !input.workshops.length && !input.implementations.length;
	if (showSkeleton) {
		return (
			<div className="eemts-rx-analytics">
				<KpiSkeletonStrip />
				<div className="eemts-card tw-p-4 md:tw-p-6 tw-mb-6" aria-busy="true">
					<div className="eemts-skel eemts-skel-lg tw-mb-4" style={{ width: '32%' }} />
					<div className="eemts-skel" style={{ height: 220, width: '100%' }} />
				</div>
				<div className="eemts-card tw-p-4 md:tw-p-6">
					<TableSkeleton rows={4} cols={5} label="Loading leaderboard" />
				</div>
			</div>
		);
	}

	return (
		<div className="eemts-rx-analytics">
			{/* HERO: KPIs + trajectory (left) | Story Tracker + EE Story Coaching (right) */}
			<div className="tw-flex tw-justify-between tw-items-center tw-mb-2">
				<span className="eemts-section-eyebrow">{tr('Overview')}</span>
				<CollapseButton collapsed={heroCollapsed} onToggle={toggleHero} show="Show Overview" hide="Hide Overview" />
			</div>
			<div className="tw-grid tw-grid-cols-12 tw-gap-6 tw-mb-6 xl:tw-mb-12 tw-items-stretch" style={heroCollapsed ? { display: 'none' } : undefined} data-section="hero">
				<div className="tw-col-span-12 xl:tw-col-span-8 tw-flex tw-flex-col tw-gap-6">
					<div className="tw-grid tw-grid-cols-12 tw-gap-4 md:tw-gap-6">
						{m.kpis.map((k) => (
							<div className="tw-col-span-6 md:tw-col-span-3" key={k.key}>
								<button type="button" className="eemts-mini-kpi tw-w-full tw-text-start" onClick={() => drill({ kind: 'kpi', kpiKey: k.key })}>
									<div className="eemts-mini-kpi-icon">
										<Icon name={k.icon} className="eemts-icon-md" />
									</div>
									<div className="eemts-mini-kpi-val" data-kpi-key={k.key}>
										<CountUp value={k.value} />
									</div>
									<div className="eemts-mini-kpi-lbl">{k.label}</div>
								</button>
							</div>
						))}
					</div>

					<div className="eemts-card tw-p-6 tw-grow tw-flex tw-flex-col">
						<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-start tw-gap-2 tw-mb-4">
							<div>
								<h5 className="eemts-card-title tw-mb-1">
									{input.scopeLabel === 'Global' ? tr('Global Ministry') : `${tr(input.scopeLabel)} ${tr('Ministry')}`}
								</h5>
							</div>
							<div className="tw-flex tw-items-center tw-gap-2">
								<span className="eemts-period-chip">
									<Icon name="calendar" className="eemts-icon-xs tw-me-1" /> {tr(input.periodLabel || 'All Time')}
								</span>
								<button type="button" className="eemts-corner-arrow" title={tr('View Workshops')} aria-label={tr('View Workshops')} onClick={() => actions.showTab('workshops')}>
									<Icon name="arrowUpRight" className="eemts-icon-sm" />
								</button>
							</div>
						</div>

						<div className="tw-flex tw-flex-wrap tw-items-end tw-gap-6 md:tw-gap-12 tw-mb-6">
							<div>
								<div className="eemts-headline-lbl">{tr('Peak Activity Month')}</div>
								<div className="tw-flex tw-items-center tw-gap-2">
									<span className="eemts-headline-num">{m.peakMonth}</span>
									<span className="eemts-delta-pill eemts-delta-blue">{m.peakText}</span>
								</div>
							</div>
							<div>
								<div className="eemts-headline-lbl">{tr('Workshop Completion Rate')}</div>
								<div className="tw-flex tw-items-center tw-gap-2">
									<CountUp className="eemts-headline-num" value={m.wsCompRate} suffix="%" />
									<span className="eemts-delta-pill eemts-delta-green">{m.secondaryText}</span>
								</div>
							</div>
						</div>

						<ChartCanvas
							wrapClass="eemts-chart-wrap-hero tw-grow tw-relative"
							label={tr('Monthly ministry trajectory')}
							dataKey={trajKey}
							rebuildKey={rebuildKey}
							table={trajTable}
							config={() => trajectoryConfig(m, reachedLabel, trainedLabel, chartTheme(isDark))}
							empty={trajEmpty}
							emptyMsg={tr('No completed workshops or active classes in this period')}
							emptyNote={trajHint && <TrajectoryEmptyNote hint={trajHint} onOpenWorkshops={() => actions.showTab('workshops')} />}
						/>
						<OutOfRangeNote
							dates={m.heroMonthly.outOfRange}
							lastYear={new Date().getFullYear() + 2}
							canEdit={Boolean(ctx?.isAdmin || ctx?.isFieldCoord || ctx?.canRequestBooks)}
							onOpenRecord={(kind, code) => {
								if (window.EEMTS_ReactOverlays?.openRecord?.(kind, code)) return;
								actions.inspectRecord(kind, code);
							}}
						/>
					</div>
				</div>

				<div className="tw-col-span-12 xl:tw-col-span-4 tw-flex tw-flex-col tw-gap-6">
					<div className="eemts-card tw-p-6">
						<div className="tw-flex tw-justify-between tw-items-start tw-mb-4">
							<div>
								<h6 className="eemts-card-title tw-mb-1">{tr('Story Tracker')}</h6>
								<div className="eemts-card-sub">{m.story.status}</div>
							</div>
							<button type="button" className="eemts-corner-arrow" title={tr('View stories')} aria-label={tr('View stories')} onClick={() => actions.openStoriesView('all')}>
								<Icon name="arrowUpRight" className="eemts-icon-sm" />
							</button>
						</div>
						<button
							type="button"
							className="eemts-story-tracker-bar-btn tw-mb-4"
							title={tr('Toggle story coverage details')}
							aria-expanded={storyBarOpen}
							aria-label={`${tr('Story coverage details')}: ${m.story.coveragePct}%`}
							onClick={() => setStoryBarOpen((v) => !v)}
						>
							<div
								className="eemts-runway-track"
								role="progressbar"
								aria-label={tr('Story coverage')}
								aria-valuenow={m.story.coveragePct}
								aria-valuemin={0}
								aria-valuemax={100}
							>
								<div className={`eemts-runway-fill${m.story.isLow ? ' is-low' : ''}`} style={{ width: `${m.story.coveragePct}%` }} />
							</div>
						</button>
						{storyBarOpen && (
							<div className="eemts-story-tracker-detail tw-mb-4" role="region" aria-label={tr('Story coverage summary')}>
								<div className="tw-flex tw-justify-between tw-items-center tw-gap-2 tw-mb-1">
									<span className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{`${m.story.coveragePct}% ${tr('coverage')}`}</span>
									<button
										type="button"
										className="eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-link tw-p-0 tw-font-semibold"
										onClick={() => drill({ kind: 'story-tracker', recordType: 'all' })}
									>
										{tr('Inspect records')}
									</button>
								</div>
								<div className="eemts-card-sub tw-text-fs-xs">
									{`${tr('Workshops')}: ${m.story.wsSub} · ${tr('Implementations')}: ${m.story.implSub}`}
								</div>
							</div>
						)}
						<div className="tw-flex tw-justify-between tw-items-baseline tw-mb-2">
							<div className="tw-font-bold tw-text-eemts-text tw-text-xl">{m.story.headline}</div>
							<span className="eemts-soft-badge">{`${m.story.coveragePct}% ${tr('coverage')}`}</span>
						</div>
						<div className="eemts-story-split-grid tw-mb-4">
							<button type="button" className="eemts-story-split-box tw-text-start" title={tr('Open workshop stories')} onClick={() => actions.openStoriesView('workshop')}>
								<div className="eemts-card-sub tw-text-fs-xs">{tr('Workshops')}</div>
								<div className="tw-font-bold tw-text-eemts-text">{m.story.wsCount}</div>
								<div className="eemts-card-sub tw-text-fs-xs">{m.story.wsSub}</div>
							</button>
							<button type="button" className="eemts-story-split-box tw-text-start" title={tr('Open implementation stories')} onClick={() => actions.openStoriesView('implementation')}>
								<div className="eemts-card-sub tw-text-fs-xs">{tr('Implementations')}</div>
								<div className="tw-font-bold tw-text-eemts-text">{m.story.implCount}</div>
								<div className="eemts-card-sub tw-text-fs-xs">{m.story.implSub}</div>
							</button>
						</div>
</div>

					<StoryCoachCard />
				</div>
			</div>

			{/* Annual Strategic Plan */}
			<StrategicPlanCard />

			{/* Interactive GIS Ministry Map */}
			<SaturationMapCard collapsed={mapCollapsed} onToggleCollapse={toggleMap} />

			{/* Identity Wall | health gauge */}
			<div className="tw-grid tw-grid-cols-12 tw-gap-6 tw-mb-6 xl:tw-mb-12 tw-items-stretch">
				<div className="tw-col-span-12 xl:tw-col-span-8">
					<IdentityWallCard />
				</div>
				<div className="tw-col-span-12 xl:tw-col-span-4">
					<div className="eemts-card tw-p-6 tw-h-full tw-flex tw-flex-col tw-justify-between">
						<div>
							<div className="tw-flex tw-justify-between tw-items-start tw-mb-2">
								<div>
									<h6 className="eemts-card-title tw-mb-1">{gauge.title}</h6>
									<div className="eemts-card-sub">{gauge.sub}</div>
								</div>
								<button
									type="button"
									className="eemts-corner-arrow"
									title={tr('Open Health Glossary')}
									aria-label={tr('Open Health Glossary')}
									onClick={() => window.EEMTS_ReactOverlays?.openHealthGlossary()}
								>
									<Icon name="arrowUpRight" className="eemts-icon-sm" />
								</button>
							</div>
							<Segmented
								className="tw-mb-4"
								size="sm"
								label={tr('Health metric')}
								value={gaugeMode}
								onChange={setGaugeMode}
								options={GAUGE_TABS.map((g) => ({ value: g.id, label: tr(g.label) }))}
							/>
							<div className="eemts-gauge-wrap tw-my-4">
								<Gauge metric={gauge} isDark={isDark} />
							</div>
							<p className="tw-text-center eemts-card-sub tw-mt-2 tw-mb-4">{gauge.note}</p>
						</div>
						<div className="tw-grid tw-grid-cols-2 tw-gap-2 tw-text-center tw-pt-4 tw-border-0 tw-border-t tw-border-solid tw-border-eemts-border">
							<div>
								<div className="eemts-card-sub">{tr(labels.ongoing_label)}</div>
								<div className="tw-text-xl tw-font-bold tw-text-eemts-text">{fmt(m.ongoingReached)}</div>
							</div>
							<div className="tw-border-0 tw-border-s tw-border-solid tw-border-eemts-border">
								<div className="eemts-card-sub">{tr(labels.graduated_label)}</div>
								<div className="tw-text-xl tw-font-bold tw-text-eemts-text">{fmt(m.gradReached)}</div>
							</div>
						</div>
					</div>
				</div>
			</div>

			{/* Ministry health strip */}
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-2">
				<h6 className="eemts-section-eyebrow tw-mb-0">{tr('Ministry Health')}</h6>
				<CollapseButton collapsed={healthCollapsed} onToggle={toggleHealth} show="Show Health" hide="Hide Health" />
			</div>
			<div className="tw-grid tw-grid-cols-12 tw-gap-4 md:tw-gap-6 tw-mb-6 xl:tw-mb-12" style={healthCollapsed ? { display: 'none' } : undefined} data-section="health">
				{m.health.map((p) => (
					<div className="tw-col-span-6 xl:tw-col-span-3" key={p.metric}>
						<button type="button" className="eemts-health-card is-interactive tw-w-full tw-text-start" title={tr('Inspect {label} cohort').replace('{label}', p.title)} onClick={() => drill({ kind: 'health', metric: p.metric })}>
							<div className="tw-flex tw-justify-between tw-items-center tw-mb-2">
								<span className="eemts-health-badge">{p.big}</span>
								<Icon name={p.icon} className="eemts-icon-sm tw-text-eemts-muted-text" />
							</div>
							<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{p.title}</div>
							<div className="eemts-card-sub tw-mb-1">{p.math}</div>
							<div className="eemts-ui-small tw-font-medium eemts-text-blue tw-text-fs-xs">{p.detail}</div>
						</button>
					</div>
				))}
			</div>

			{/* Program & lifecycle breakdown */}
			<div className="tw-flex tw-justify-between tw-items-center tw-mb-2">
				<span className="eemts-section-eyebrow">{tr('Programs & lifecycle')}</span>
				<CollapseButton collapsed={chartsCollapsed} onToggle={toggleCharts} show="Show Charts" hide="Hide Charts" />
			</div>
			<div className="tw-grid tw-grid-cols-12 tw-gap-6 tw-mb-6 xl:tw-mb-12" style={chartsCollapsed ? { display: 'none' } : undefined} data-section="charts">
				<div className="tw-col-span-12 lg:tw-col-span-4">
					<div className="eemts-card tw-p-6 tw-h-full">
						<div className="tw-mb-4">
							<h6 className="eemts-card-title tw-mb-0">{tr('Implementation Lifecycle')}</h6>
							<div className="eemts-card-sub">{tr('Classes by status')}</div>
						</div>
						<ChartCanvas
							wrapClass="eemts-chart-wrap-sm tw-relative"
							label={tr('Implementation lifecycle')}
							dataKey={statusKey}
							rebuildKey={rebuildKey}
							table={statusTable}
							config={() => statusConfig(m, statusLabels, chartTheme(isDark))}
						/>
					</div>
				</div>
				<div className="tw-col-span-12 lg:tw-col-span-4">
					<div className="eemts-card tw-p-6 tw-h-full">
						<div className="tw-mb-4">
							<h6 className="eemts-card-title tw-mb-0">{tr(m.monthly.buckets.mode === 'quarters' ? 'Quarterly Church Mobilization' : 'Monthly Church Mobilization')}</h6>
							<div className="eemts-card-sub">{tr('Churches trained vs. launching classes')}</div>
						</div>
						<ChartCanvas
							wrapClass="eemts-chart-wrap-sm tw-relative"
							label={tr(m.monthly.buckets.mode === 'quarters' ? 'Quarterly church mobilization' : 'Monthly church mobilization')}
							dataKey={churchKey}
							rebuildKey={rebuildKey}
							table={churchTable}
							config={() => churchConfig(m, chartTheme(isDark))}
							empty={!hasChurchActivity}
							emptyMsg={tr('No church mobilization logged in this period')}
						/>
						<OutOfRangeNote
							dates={m.monthly.churchOutOfRange}
							lastYear={new Date().getFullYear() + 2}
							canEdit={Boolean(ctx?.isAdmin || ctx?.isFieldCoord || ctx?.canRequestBooks)}
							onOpenRecord={(kind, code) => {
								if (window.EEMTS_ReactOverlays?.openRecord?.(kind, code)) return;
								actions.inspectRecord(kind, code);
							}}
						/>
					</div>
				</div>
				<div className="tw-col-span-12 lg:tw-col-span-4">
					<div className="eemts-card tw-p-6 tw-h-full">
						<div className="tw-mb-4">
							<h6 className="eemts-card-title tw-mb-0">{compareTitle}</h6>
							<div className="eemts-card-sub">{tr('People trained and reached')}</div>
						</div>
						<ChartCanvas
							wrapClass="eemts-chart-wrap-sm tw-relative"
							label={tr(contributors.groupByProgram ? 'Top EE Programs' : 'Top Nations')}
							dataKey={compareKey}
							rebuildKey={rebuildKey}
							table={compareTable}
							config={() => compareConfig(m, chartTheme(isDark))}
							empty={contributors.entries.length === 0}
							emptyMsg={tr('No impact records in this period')}
						/>
					</div>
				</div>
			</div>

			{/* Top 10 leaderboard */}
			<div className="eemts-card tw-p-6">
				<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-4 tw-mb-4">
					<div>
						<h5 className="eemts-card-title tw-mb-1">{tr('Top 10 nations')}</h5>
						<div className="eemts-card-sub">{tr(input.scopeLabel)}</div>
					</div>
					<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" aria-expanded={showFormula} onClick={() => setShowFormula((v) => !v)}>
							<Icon name="calculator" className="eemts-icon-xs tw-me-1" /> {tr('How the score works')}
						</button>
						<button
							type="button"
							className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary tw-font-semibold"
							disabled={!m.leaderboard.length}
							onClick={() => downloadCsv(leaderboardCsv(m.leaderboard, sorted), 'eemts-top10-leaderboard.csv')}
						>
							<Icon name="download" className="eemts-icon-xs tw-me-1" /> {tr('Export Top 10')}
						</button>
						<CollapseButton collapsed={lbCollapsed} onToggle={toggleLb} label={tr('Collapse or expand leaderboard')} />
					</div>
				</div>
				<div style={lbCollapsed ? { display: 'none' } : undefined} data-section="leaderboard">
					{showFormula && (
						<div className="eemts-formula-box tw-mb-4 tw-p-4 eemts-ui-small">
							<strong>{tr('Performance score')}:</strong>{' '}
							{tr('churches implementing × 100, plus children in ongoing classes × 10, plus graduates × 5, plus completed workshops × 1. Each class past its graduation date lowers the score by 50.')}
						</div>
					)}

					<div className="tw-grid tw-grid-cols-12 tw-gap-4 tw-mb-6">
						{podium.map((r, i) => {
							const rank = i + 1;
							return (
								<div className="tw-col-span-12 md:tw-col-span-4" key={r.nation}>
									<div className="eemts-podium-card tw-h-full" {...nationProps(r.nation)}>
										<div className="tw-flex tw-justify-between tw-items-start tw-mb-4">
											<div className="tw-flex tw-items-center tw-gap-2">
												<span className={`eemts-medal-badge eemts-medal-${rank}`}>{`#${rank}`}</span>
												<NationBadge nation={r.nation} className="is-podium" />
											</div>
											<div className="tw-text-end" title={tr('Performance score')}>
												<div className="tw-text-xl tw-font-bold eemts-text-blue">{fmt(r.score)}</div>
												<div className="tw-sr-only">{tr('Performance score')}</div>
											</div>
										</div>
										<div className="tw-grid tw-grid-cols-4 tw-gap-1 tw-text-center tw-rounded-eemts-seg tw-p-2 eemts-ui-small tw-border tw-border-solid tw-border-eemts-border eemts-rx-podium-stats">
											{[
												[fmt(r.chImpl), tr('Churches')],
												[fmt(r.beingTaught), tr('Ongoing')],
												[fmt(r.graduated), tr('Grad.')],
												[fmt(r.ws), tr('WS')],
											].map(([v, l]) => (
												<div key={l}>
													<div className="tw-font-semibold">{v}</div>
													<div className="tw-text-eemts-muted-text tw-text-fs-xs">{l}</div>
												</div>
											))}
										</div>
										<div>
											<DueBadge row={r} podium />
										</div>
									</div>
								</div>
							);
						})}
					</div>

					<div className="eemts-ui-table-wrap">
						<table className="eemts-ui-table eemts-airy-table tw-align-middle tw-mb-0">
							<thead>
								<tr>
									<th style={{ width: 68 }}>{tr('Rank')}</th>
									<SortableTh sortKey="nation" sort={sort} onSort={setSort}>
										{tr('Nation & Health')}
									</SortableTh>
									<SortableTh sortKey="chImpl" sort={sort} onSort={setSort} className="tw-text-center" align="center">
										{tr('Churches Impl.')} <span className="eemts-th-w">×100</span>
									</SortableTh>
									<SortableTh sortKey="beingTaught" sort={sort} onSort={setSort} className="tw-text-center" align="center">
										{tr(labels.ongoing_label)} <span className="eemts-th-w">×10</span>
									</SortableTh>
									<SortableTh sortKey="graduated" sort={sort} onSort={setSort} className="tw-text-center" align="center">
										{tr(labels.graduated_label)} <span className="eemts-th-w">×5</span>
									</SortableTh>
									<SortableTh sortKey="ws" sort={sort} onSort={setSort} className="tw-text-center" align="center">
										{tr('Completed WS')} <span className="eemts-th-w">×1</span>
									</SortableTh>
									<SortableTh sortKey="score" sort={sort} onSort={setSort} className="tw-text-end" align="end" style={{ minWidth: 180 }}>
										{tr('Performance score')}
									</SortableTh>
								</tr>
							</thead>
							<tbody>
								{sorted.length === 0 ? (
									<tr>
										<td colSpan={7} className="tw-text-center tw-text-eemts-muted-text tw-py-6">
											{tr('No nations with at least 1 completed workshop in the selected scope & period.')}
										</td>
									</tr>
								) : (
									sorted.map((r) => {
										const rank = scoreRank.get(r.nation) ?? 0;
										return (
											<tr className="eemts-lb-row" key={r.nation} onClick={() => void getLegacy().actions.drillNation(r.nation)}>
												<td>{rank <= 3 ? <span className={`eemts-medal-badge eemts-medal-${rank}`}>{`#${rank}`}</span> : <span className="tw-font-semibold tw-text-eemts-muted-text tw-ps-2">{`#${rank}`}</span>}</td>
												<td>
													<div className="eemts-lb-nation-cell">
														<button
															type="button"
															className="eemts-rx-row-trigger"
															aria-label={`${tr('Open')} ${r.nation}`}
															onClick={(e) => {
																e.stopPropagation();
																void getLegacy().actions.drillNation(r.nation);
															}}
														>
															<NationBadge nation={r.nation} />
														</button>
														<DueBadge row={r} />
													</div>
												</td>
												<td className="tw-text-center tw-font-semibold">{r.chImpl.toLocaleString()}</td>
												<td className="tw-text-center">{r.beingTaught.toLocaleString()}</td>
												<td className="tw-text-center">{r.graduated.toLocaleString()}</td>
												<td className="tw-text-center">{r.ws.toLocaleString()}</td>
												<td className="tw-text-end">
													<div className="tw-font-semibold eemts-text-blue">{r.score.toLocaleString()}</div>
													<div className="eemts-score-bar-track">
														<div className="eemts-score-bar-fill" style={{ width: `${scoreBarPct(r, sorted)}%` }} />
													</div>
												</td>
											</tr>
										);
									})
								)}
							</tbody>
						</table>
					</div>
				</div>
			</div>
		</div>
	);
}
