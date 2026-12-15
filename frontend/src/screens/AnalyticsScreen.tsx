/**
 * Dashboard tab (#pane-analytics), migrated from assets/js/analytics.js.
 *
 * React draws the entire dashboard natively: KPI cards, the trajectory chart, the Story Tracker,
 * EE Story Coaching (with the 30-guide Field Playbook modal), Annual Strategic Plan tracker,
 * Evangelism Explosion Identity Wall, the health gauge and cards, the three breakdown charts and
 * the Top 10 leaderboard. Drilldowns, nation drill and tab jumps go through the bridge.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../components/Icon';
import { NationBadge } from '../components/NationBadge';
import { KpiSkeletonStrip, TableSkeleton } from '../components/Skeleton';
import { currentLocale, requestTranslations, tr } from '../i18n';
import { getLegacy, type DrilldownSpec } from '../legacy';
import { LoadErrorAlert } from '../components/LoadErrorAlert';
import { useLegacyState } from '../useLegacyState';
import { CHART_TEXTS, chartTheme, churchConfig, compareConfig, isDarkTheme, statusConfig, trajectoryConfig } from './analytics/charts';
import { loadChartJs } from './analytics/chartLoader';
import { IdentityWallCard } from './analytics/IdentityWallCard';
import { StrategicPlanCard } from './analytics/StrategicPlanCard';
import { StoryCoachCard } from './analytics/StoryCoachCard';
import {
	LIFECYCLE_STATUSES,
	computeAnalytics,
	gaugeSegments,
	leaderboardCsv,
	scoreBarPct,
	sortLeaderboard,
	type GaugeMetric,
	type GaugeMode,
	type LeaderRow,
	type LeaderSortKey,
} from './analytics/model';

/** localStorage keys shared with bindCollapsibleSection() in state.js ('1' = collapsed). */
export const COLLAPSE_KEYS = {
	hero: 'eemts_dash_collapse_hero',
	health: 'eemts_dash_collapse_health',
	charts: 'eemts_dash_collapse_charts',
	leaderboard: 'eemts_dash_collapse_lb',
} as const;

const GAUGE_TABS: Array<{ id: GaugeMode; label: string }> = [
	{ id: 'activation', label: 'Activation' },
	{ id: 'discipleship', label: 'Discipleship' },
	{ id: 'retention', label: 'Retention' },
];

const SORTS: Array<{ id: LeaderSortKey; label: string }> = [
	{ id: 'score', label: 'Index Score' },
	{ id: 'chImpl', label: 'Churches' },
	{ id: 'beingTaught', label: 'Ongoing' },
	{ id: 'graduated', label: 'Graduated' },
	{ id: 'ws', label: 'Workshops' },
];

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

/** Counts up to a new value over 450 ms (analytics.js animateCounter); instant under reduced motion. */
function CountUp({ value, suffix = '', className }: { value: number; suffix?: string; className?: string }) {
	const end = Math.max(0, Number(value) || 0);
	const [shown, setShown] = useState(end);
	const prev = useRef(end);
	useEffect(() => {
		const start = prev.current;
		prev.current = end;
		if (start === end || !prefersMotion()) {
			setShown(end);
			return undefined;
		}
		let frame = 0;
		const t0 = performance.now();
		const step = (now: number): void => {
			const progress = Math.min(1, (now - t0) / 450);
			const eased = 1 - Math.pow(1 - progress, 3);
			setShown(Math.round(start + (end - start) * eased));
			if (progress < 1) frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
		return () => cancelAnimationFrame(frame);
	}, [end]);
	return <span className={className}>{`${shown.toLocaleString()}${suffix}`}</span>;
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

/**
 * A Chart.js canvas. Rebuilt only when `dataKey` changes (data, labels or theme), and loads
 * Chart.js on demand when `window.Chart` is not yet present (keeps ~200 KB off Sign-In & non-Dashboard views).
 */
function ChartCanvas({ config, dataKey, wrapClass, empty, emptyMsg, label }: { config: () => Record<string, unknown>; dataKey: string; wrapClass: string; empty?: boolean; emptyMsg?: string; label: string }) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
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

	useEffect(() => {
		const ChartJs = window.Chart;
		const canvas = canvasRef.current;
		if (!ChartJs || !canvas) return undefined;
		const theme = chartTheme(isDarkTheme());
		ChartJs.defaults.font.family = "'Open Sans'";
		ChartJs.defaults.color = theme.tick;
		const chart = new ChartJs(canvas, configRef.current());
		return () => chart.destroy();
	}, [dataKey, chartReady]);

	return (
		<div className={wrapClass}>
			<canvas ref={canvasRef} role="img" aria-label={tr(label)} />
			{loadingChart && !empty && (
				<div className="eemts-skel tw-absolute tw-inset-0 tw-rounded-eemts-card" aria-hidden="true" />
			)}
			{empty && <div className="eemts-chart-empty-pill" style={{ display: 'inline-flex' }}>{tr(emptyMsg ?? 'No records in selected filter window')}</div>}
		</div>
	);
}

function Gauge({ metric }: { metric: GaugeMetric }) {
	return (
		<svg viewBox="0 0 240 132" width="232" height="128" role="img" aria-label={`${metric.pct}%`}>
			{gaugeSegments(metric.pct).map((s, i) => (
				<line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={s.active ? '#003595' : '#e6edf5'} strokeWidth="10" strokeLinecap="round" className={s.active ? 'is-on' : 'is-off'} />
			))}
			<text className="eemts-rx-gauge-val" x="120" y="96" textAnchor="middle" fill="#231f20" fontFamily="'Open Sans'" fontSize="28" fontWeight="700">{`${Number(metric.pct).toLocaleString()}%`}</text>
			<text className="eemts-rx-gauge-sub" x="120" y="117" textAnchor="middle" fill="#7b858b" fontFamily="'Open Sans'" fontSize="11.5" fontWeight="600">{metric.centerSub}</text>
		</svg>
	);
}

function OverdueBadge({ row, podium }: { row: LeaderRow; podium?: boolean }) {
	if (row.dueGrad > 0) {
		return podium ? (
			<span className="eemts-badge-red tw-mt-2">{`${row.dueGrad} Overdue (−${row.penalty} pts)`}</span>
		) : (
			<span className="eemts-badge-red eemts-lb-status-pill" title={`Penalty: -50 pts × ${row.dueGrad} overdue graduations`}>{`${row.dueGrad} Overdue (−${row.penalty})`}</span>
		);
	}
	return podium ? <span className="eemts-badge-green-soft tw-mt-2">On Schedule</span> : <span className="eemts-badge-green-soft eemts-lb-status-pill">Healthy</span>;
}

/** Click or Enter / Space on a leaderboard nation drills the whole portal down to it. */
function nationProps(nation: string) {
	const go = (): void => {
		void getLegacy().actions.drillNation(nation);
	};
	return {
		role: 'button',
		tabIndex: 0,
		'aria-label': `Open ${nation}`,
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

export function AnalyticsScreen() {
	const input = useLegacyState(() => getLegacy().getAnalyticsInput());
	const isLoading = useLegacyState((s) => Boolean(s.isLoading && !s.hasLoadedData));
	const [isDark, setIsDark] = useState(() => isDarkTheme());
	useEffect(() => {
		const sync = () => setIsDark(isDarkTheme());
		sync();
		const obs = new MutationObserver(sync);
		obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-eemts-theme'] });
		return () => obs.disconnect();
	}, []);
	const labels = input.categoryLabels;
	const locale = currentLocale();
	const m = computeAnalytics(input, new Date(), tr, locale);

	const [gaugeMode, setGaugeMode] = useState<GaugeMode>('activation');
	const [sortKey, setSortKey] = useState<LeaderSortKey>('score');
	const [showFormula, setShowFormula] = useState(false);
	const [heroCollapsed, toggleHero] = useCollapsed(COLLAPSE_KEYS.hero);
	const [healthCollapsed, toggleHealth] = useCollapsed(COLLAPSE_KEYS.health);
	const [chartsCollapsed, toggleCharts] = useCollapsed(COLLAPSE_KEYS.charts);
	const [lbCollapsed, toggleLb] = useCollapsed(COLLAPSE_KEYS.leaderboard);

	const actions = getLegacy().actions;
	const gauge = m.gauge[gaugeMode];
	const sorted = sortLeaderboard(m.leaderboard, sortKey);
	const podium = sorted.slice(0, 3);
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
	const trajKey = JSON.stringify([m.monthly.labels, m.monthly.reached, m.monthly.trained, m.monthly.peakIdx, reachedLabel, trainedLabel, isDark]);
	const statusKey = JSON.stringify([m.statusCounts, m.totalImpl, statusLabels, translatedCanvasTexts, isDark]);
	const churchKey = JSON.stringify([m.monthly.labels, m.monthly.churchesTrained, m.monthly.churchesLaunching, translatedCanvasTexts, isDark]);
	const compareKey = JSON.stringify([contributors, translatedCanvasTexts, isDark]);
	const hasChurchActivity = m.monthly.churchesTrained.some((v) => v > 0) || m.monthly.churchesLaunching.some((v) => v > 0);

	const loadError = useLegacyState((s) => (s.hasLoadedData ? '' : s.loadError || ''));
	if (loadError) return <LoadErrorAlert message={loadError} />;
	if (isLoading && !input.workshops.length && !input.implementations.length) {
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
				<span className="eemts-section-eyebrow">OVERVIEW</span>
				<CollapseButton collapsed={heroCollapsed} onToggle={toggleHero} show="Show Overview" hide="Hide Overview" />
			</div>
			<div className="tw-grid tw-grid-cols-12 tw-gap-6 tw-mb-6 xl:tw-mb-12 tw-items-stretch" style={heroCollapsed ? { display: 'none' } : undefined} data-section="hero">
				<div className="tw-col-span-12 xl:tw-col-span-8 tw-flex tw-flex-col tw-gap-6">
					<div className="tw-grid tw-grid-cols-12 tw-gap-4 md:tw-gap-6">
						{m.kpis.map((k) => (
							<div className="tw-col-span-6 md:tw-col-span-3" key={k.key}>
								<button type="button" className="eemts-mini-kpi tw-w-full tw-text-start" title="View details" onClick={() => drill({ kind: 'kpi', kpiKey: k.key })}>
									<div className="eemts-mini-kpi-icon">
										<Icon name={k.icon} className="eemts-icon-md" />
									</div>
									<div className="eemts-mini-kpi-val" data-kpi-key={k.key}>
										<CountUp value={k.value} />
									</div>
									<div className="eemts-mini-kpi-lbl">{tr(k.label)}</div>
								</button>
							</div>
						))}
					</div>

					<div className="eemts-card tw-p-6 tw-grow tw-flex tw-flex-col">
						<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-start tw-gap-2 tw-mb-4">
							<div>
								<h5 className="eemts-card-title tw-mb-1">{`${input.scopeLabel} Ministry`}</h5>
							</div>
							<div className="tw-flex tw-items-center tw-gap-2">
								<span className="eemts-period-chip">
									<Icon name="calendar" className="eemts-icon-xs tw-me-1" /> {input.periodLabel || 'All Time'}
								</span>
								<button type="button" className="eemts-corner-arrow" title="View Workshops" aria-label="View Workshops" onClick={() => actions.showTab('workshops')}>
									<Icon name="arrowUpRight" className="eemts-icon-sm" />
								</button>
							</div>
						</div>

						<div className="tw-flex tw-flex-wrap tw-items-end tw-gap-6 md:tw-gap-12 tw-mb-6">
							<div>
								<div className="eemts-headline-lbl">Peak Activity Month</div>
								<div className="tw-flex tw-items-center tw-gap-2">
									<span className="eemts-headline-num">{m.peakMonth}</span>
									<span className="eemts-delta-pill eemts-delta-blue">{m.peakText}</span>
								</div>
							</div>
							<div>
								<div className="eemts-headline-lbl">Workshop Completion Rate</div>
								<div className="tw-flex tw-items-center tw-gap-2">
									<CountUp className="eemts-headline-num" value={m.wsCompRate} suffix="%" />
									<span className="eemts-delta-pill eemts-delta-green">{m.secondaryText}</span>
								</div>
							</div>
						</div>

						<ChartCanvas
							wrapClass="eemts-chart-wrap-hero tw-grow tw-relative"
							label="Monthly ministry trajectory"
							dataKey={trajKey}
							config={() => trajectoryConfig(m, reachedLabel, trainedLabel, chartTheme(isDark))}
							empty={m.monthly.maxMonthVal === 0}
							emptyMsg="No completed workshops or active classes in this period"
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
							<button type="button" className="eemts-corner-arrow" title="View Workshops & Stories" aria-label="View stories" onClick={() => actions.openStoriesView('all')}>
								<Icon name="arrowUpRight" className="eemts-icon-sm" />
							</button>
						</div>
						<div
							className="eemts-runway-track tw-mb-4"
							role="progressbar"
							aria-label="Story coverage"
							aria-valuenow={m.story.coveragePct}
							aria-valuemin={0}
							aria-valuemax={100}
						>
							<div className={`eemts-runway-fill${m.story.isLow ? ' is-low' : ''}`} style={{ width: `${m.story.coveragePct}%` }} />
						</div>
						<div className="tw-flex tw-justify-between tw-items-baseline tw-mb-2">
							<div className="tw-font-bold tw-text-eemts-text tw-text-xl">{m.story.headline}</div>
							<span className="eemts-soft-badge">{`${m.story.coveragePct}% Coverage`}</span>
						</div>
						<div className="eemts-story-split-grid tw-mb-4">
							<button type="button" className="eemts-story-split-box tw-text-start" title="Open workshop stories" onClick={() => actions.openStoriesView('workshop')}>
								<div className="eemts-card-sub" style={{ fontSize: '0.72rem' }}>Workshops</div>
								<div className="tw-font-bold tw-text-eemts-text">{m.story.wsCount}</div>
								<div className="eemts-card-sub" style={{ fontSize: '0.7rem' }}>{m.story.wsSub}</div>
							</button>
							<button type="button" className="eemts-story-split-box tw-text-start" title="Open implementation stories" onClick={() => actions.openStoriesView('implementation')}>
								<div className="eemts-card-sub" style={{ fontSize: '0.72rem' }}>Implementations</div>
								<div className="tw-font-bold tw-text-eemts-text">{m.story.implCount}</div>
								<div className="eemts-card-sub" style={{ fontSize: '0.7rem' }}>{m.story.implSub}</div>
							</button>
						</div>
						<button type="button" className="eemts-pill-action-btn tw-w-full tw-uppercase" style={{ letterSpacing: '0.04em' }} onClick={() => actions.openStoriesView('all')}>
							VIEW STORIES
						</button>
					</div>

					<StoryCoachCard />
				</div>
			</div>

			{/* Annual Strategic Plan */}
			<StrategicPlanCard />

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
									title="Open Health Glossary"
									aria-label="Open Health Glossary"
									onClick={() => window.EEMTS_ReactOverlays?.openHealthGlossary()}
								>
									<Icon name="arrowUpRight" className="eemts-icon-sm" />
								</button>
							</div>
							<div className="eemts-gauge-tabs tw-mb-4" role="group" aria-label="Health metric">
								{GAUGE_TABS.map((g) => (
									<button key={g.id} type="button" className={`eemts-gauge-tab${gaugeMode === g.id ? ' active' : ''}`} aria-pressed={gaugeMode === g.id} onClick={() => setGaugeMode(g.id)}>
										{tr(g.label)}
									</button>
								))}
							</div>
							<div className="eemts-gauge-wrap tw-my-4">
								<Gauge metric={gauge} />
							</div>
							<p className="tw-text-center eemts-card-sub tw-mt-2 tw-mb-4">{gauge.note}</p>
						</div>
						<div className="tw-grid tw-grid-cols-2 tw-gap-2 tw-text-center tw-pt-4 tw-border-0 tw-border-t tw-border-solid tw-border-eemts-border">
							<div>
								<div className="eemts-card-sub">{labels.ongoing_label}</div>
								<div className="tw-text-xl tw-font-bold tw-text-eemts-text">{m.ongoingReached.toLocaleString()}</div>
							</div>
							<div className="tw-border-0 tw-border-s tw-border-solid tw-border-eemts-border">
								<div className="eemts-card-sub">{labels.graduated_label}</div>
								<div className="tw-text-xl tw-font-bold tw-text-eemts-text">{m.gradReached.toLocaleString()}</div>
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
						<button type="button" className="eemts-health-card is-interactive tw-w-full tw-text-start" title={`Inspect ${p.title} cohort`} onClick={() => drill({ kind: 'health', metric: p.metric })}>
							<div className="tw-flex tw-justify-between tw-items-center tw-mb-2">
								<span className="eemts-health-badge">{p.big}</span>
								<Icon name={p.icon} className="eemts-icon-sm tw-text-eemts-muted" />
							</div>
							<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{p.title}</div>
							<div className="eemts-card-sub tw-mb-1">{p.math}</div>
							<div className="eemts-ui-small tw-font-medium eemts-text-blue" style={{ fontSize: '0.74rem' }}>{p.detail}</div>
						</button>
					</div>
				))}
			</div>

			{/* Program & lifecycle breakdown */}
			<div className="tw-flex tw-justify-between tw-items-center tw-mb-2">
				<span className="eemts-section-eyebrow">PROGRAM &amp; LIFECYCLE BREAKDOWN</span>
				<CollapseButton collapsed={chartsCollapsed} onToggle={toggleCharts} show="Show Charts" hide="Hide Charts" />
			</div>
			<div className="tw-grid tw-grid-cols-12 tw-gap-6 tw-mb-6 xl:tw-mb-12" style={chartsCollapsed ? { display: 'none' } : undefined} data-section="charts">
				<div className="tw-col-span-12 lg:tw-col-span-4">
					<div className="eemts-card tw-p-6 tw-h-full">
						<div className="tw-flex tw-justify-between tw-items-center tw-mb-4">
							<div>
								<h6 className="eemts-card-title tw-mb-0">{tr('Implementation Lifecycle')}</h6>
								<div className="eemts-card-sub">Active status distribution</div>
							</div>
							<span className="eemts-soft-badge">{`${m.totalImpl} Total`}</span>
						</div>
						<ChartCanvas wrapClass="eemts-chart-wrap-sm tw-relative eemts-rx-chart-click" label="Implementation lifecycle" dataKey={statusKey} config={() => statusConfig(m, statusLabels, chartTheme(isDark), drill)} />
					</div>
				</div>
				<div className="tw-col-span-12 lg:tw-col-span-4">
					<div className="eemts-card tw-p-6 tw-h-full">
						<div className="tw-mb-4">
							<h6 className="eemts-card-title tw-mb-0">{tr('Monthly Church Mobilization')}</h6>
							<div className="eemts-card-sub">Churches trained vs. launching classes</div>
						</div>
						<ChartCanvas
							wrapClass="eemts-chart-wrap-sm tw-relative eemts-rx-chart-click"
							label="Monthly church mobilization"
							dataKey={churchKey}
							config={() => churchConfig(m, chartTheme(isDark), drill)}
							empty={!hasChurchActivity}
							emptyMsg="No church mobilization logged in this period"
						/>
					</div>
				</div>
				<div className="tw-col-span-12 lg:tw-col-span-4">
					<div className="eemts-card tw-p-6 tw-h-full">
						<div className="tw-flex tw-justify-between tw-items-center tw-mb-4">
							<div>
								<h6 className="eemts-card-title tw-mb-0">{contributors.groupByProgram ? 'Top EE Programs' : 'Top Nations'}</h6>
								<div className="eemts-card-sub">Combined trained &amp; reached</div>
							</div>
							<span className="eemts-soft-badge">{`${contributors.entries.length} Active`}</span>
						</div>
						<ChartCanvas
							wrapClass="eemts-chart-wrap-sm tw-relative eemts-rx-chart-click"
							label={contributors.groupByProgram ? 'Top EE Programs' : 'Top Nations'}
							dataKey={compareKey}
							config={() => compareConfig(m, chartTheme(isDark), drill)}
							empty={contributors.entries.length === 0}
							emptyMsg="No impact records in this period"
						/>
					</div>
				</div>
			</div>

			{/* Top 10 leaderboard */}
			<div className="eemts-card tw-p-6">
				<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-4 tw-mb-4">
					<div>
						<h5 className="eemts-card-title tw-mb-1">{`${input.scopeLabel} Top Performers (Top 10)`}</h5>
					</div>
					<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" aria-expanded={showFormula} onClick={() => setShowFormula((v) => !v)}>
							<Icon name="calculator" className="eemts-icon-xs tw-me-1" /> Formula
						</button>
						<button
							type="button"
							className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary tw-font-semibold"
							disabled={!m.leaderboard.length}
							onClick={() => downloadCsv(leaderboardCsv(m.leaderboard, sortKey), 'eemts-top10-leaderboard.csv')}
						>
							<Icon name="download" className="eemts-icon-xs tw-me-1" /> Export Top 10
						</button>
						<CollapseButton collapsed={lbCollapsed} onToggle={toggleLb} label="Collapse or expand leaderboard" />
					</div>
				</div>
				<div style={lbCollapsed ? { display: 'none' } : undefined} data-section="leaderboard">
					{showFormula && (
						<div className="eemts-formula-box tw-mb-4 tw-p-4 eemts-ui-small">
							<strong>Composite Score:</strong>{' '}
							<code>(Churches Impl. × 100) + (Ongoing Taught × 10) + (Graduated × 5) + (Completed WS × 1) − (Overdue Graduations × 50)</code>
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
												<div>
													<div>
														<NationBadge nation={r.nation} className="is-podium" />
													</div>
													<div className="eemts-card-sub">{`Rank ${rank}`}</div>
												</div>
											</div>
											<div className="tw-text-end">
												<div className="tw-text-xl tw-font-bold eemts-text-blue">{r.score.toLocaleString()}</div>
												<div className="eemts-card-sub" style={{ fontSize: '0.68rem' }}>INDEX</div>
											</div>
										</div>
										<div className="tw-grid tw-grid-cols-4 tw-gap-1 tw-text-center tw-rounded-eemts-seg tw-p-2 eemts-ui-small tw-border tw-border-solid tw-border-eemts-border eemts-rx-podium-stats">
											{[
												[r.chImpl.toLocaleString(), 'Churches'],
												[r.beingTaught.toLocaleString(), 'Ongoing'],
												[r.graduated.toLocaleString(), 'Grad.'],
												[r.ws.toLocaleString(), 'WS'],
											].map(([v, l]) => (
												<div key={l}>
													<div className="tw-font-bold">{v}</div>
													<div className="tw-text-eemts-muted" style={{ fontSize: '0.66rem' }}>{l}</div>
												</div>
											))}
										</div>
										<div>
											<OverdueBadge row={r} podium />
										</div>
									</div>
								</div>
							);
						})}
					</div>

					<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
						<div className="eemts-sort-group" role="group" aria-label="Sort Leaderboard">
							{SORTS.map((s) => (
								<button key={s.id} type="button" className={`eemts-lb-sort-btn${sortKey === s.id ? ' active' : ''}`} aria-pressed={sortKey === s.id} onClick={() => setSortKey(s.id)}>
									{tr(s.label)}
								</button>
							))}
						</div>
					</div>

					<div className="eemts-ui-table-wrap">
						<table className="eemts-ui-table eemts-airy-table tw-align-middle tw-mb-0">
							<thead>
								<tr>
									<th style={{ width: 68 }}>{tr('Rank')}</th>
									<th>{tr('Nation & Health')}</th>
									<th className="tw-text-center">
										Churches Impl. <span className="eemts-th-w">×100</span>
									</th>
									<th className="tw-text-center">
										<span>{labels.ongoing_label}</span> <span className="eemts-th-w">×10</span>
									</th>
									<th className="tw-text-center">
										<span>{labels.graduated_label}</span> <span className="eemts-th-w">×5</span>
									</th>
									<th className="tw-text-center">
										Completed WS <span className="eemts-th-w">×1</span>
									</th>
									<th style={{ minWidth: 180 }} className="tw-text-end">{tr('Performance Index')}</th>
								</tr>
							</thead>
							<tbody>
								{sorted.length === 0 ? (
									<tr>
										<td colSpan={7} className="tw-text-center tw-text-eemts-muted tw-py-6">
											No nations with at least 1 completed workshop in the selected scope &amp; period.
										</td>
									</tr>
								) : (
									sorted.map((r, idx) => {
										const rank = idx + 1;
										return (
											<tr className="eemts-lb-row" key={r.nation} onClick={() => void getLegacy().actions.drillNation(r.nation)}>
												<td>{rank <= 3 ? <span className={`eemts-medal-badge eemts-medal-${rank}`}>{`#${rank}`}</span> : <span className="tw-font-semibold tw-text-eemts-muted tw-ps-2">{`#${rank}`}</span>}</td>
												<td>
													<div className="eemts-lb-nation-cell">
														<button
															type="button"
															className="eemts-rx-row-trigger"
															aria-label={`Open ${r.nation}`}
															onClick={(e) => {
																e.stopPropagation();
																void getLegacy().actions.drillNation(r.nation);
															}}
															onKeyDown={(e) => {
																if (e.key === 'Enter' || e.key === ' ') {
																	e.preventDefault();
																	e.stopPropagation();
																	void getLegacy().actions.drillNation(r.nation);
																}
															}}
														>
															<NationBadge nation={r.nation} />
														</button>
														<OverdueBadge row={r} />
													</div>
												</td>
												<td className="tw-text-center tw-font-semibold">{r.chImpl.toLocaleString()}</td>
												<td className="tw-text-center">{r.beingTaught.toLocaleString()}</td>
												<td className="tw-text-center">{r.graduated.toLocaleString()}</td>
												<td className="tw-text-center">{r.ws.toLocaleString()}</td>
												<td className="tw-text-end">
													<div className="tw-font-bold eemts-text-blue">{`${r.score.toLocaleString()} pts`}</div>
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
