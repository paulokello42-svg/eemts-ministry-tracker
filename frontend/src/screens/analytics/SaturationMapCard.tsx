/**
 * Gamified Interactive GIS Saturation Map card (v6.12.1 Option A Overhaul).
 * Supports jurisdiction-adaptive views (Global, Continent, Region, Nation + Zones),
 * 6 cartographic SVG layers (Graticule, Curved Landmasses, Heat Map, Network Arcs,
 * Tier Beacons + Progress Rings, Clustered Workshop/Church GPS Spots), smooth
 * requestAnimationFrame camera transitions, and a Fullscreen Expand modal.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { tr } from '../../i18n';
import { apiFetch, getLegacy } from '../../legacy';
import { Button, Modal } from '../../ui';
import { useLegacyState } from '../../useLegacyState';
import {
	CONTINENT_PRESETS,
	WORLD_LANDMASSES,
	clampViewBox,
	clusterMapPins,
	computeJurisdictionViewBox,
	formatViewBox,
	getNationCoords,
	getZoneCoords,
	type ClusteredPin,
	type RawMapPin,
	type ViewBoxRect,
} from './worldMapData';

export interface GisNationEntry {
	nationId: number;
	nation: string;
	iso2: string;
	continent: string;
	regionName?: string;
	activeChurches: number;
	completedWorkshops: number;
	traineesEquipped: number;
	graduatedCount: number;
	geocodedCount?: number;
	achievements?: string[];
	tier: number;
	label: string;
	badge: string;
	points: number;
	nextTierPoints: number;
	progressPct: number;
}

export interface GisZoneEntry {
	zoneId: number;
	name: string;
	code: string;
	activeChurches: number;
	completedWorkshops: number;
	traineesEquipped: number;
	graduatedCount: number;
	latitude?: number | null;
	longitude?: number | null;
	tier: number;
	label: string;
	badge: string;
	points: number;
	nextTierPoints: number;
	progressPct: number;
}

export type GisPinEntry = RawMapPin;

export interface GisScopeMeta {
	level: 'global' | 'continent' | 'region' | 'nation';
	label: string;
	continent?: string;
	region?: string;
	nation?: string;
	iso2?: string;
}

export interface GisCoverageMeta {
	totalWorkshops: number;
	totalChurches: number;
	geocodedWorkshops: number;
	geocodedChurches: number;
}

interface GisSaturationResponse {
	success?: boolean;
	scope?: GisScopeMeta;
	nations: GisNationEntry[];
	zones: GisZoneEntry[];
	pins: GisPinEntry[];
	tiers: Record<number, number>;
	xpTotal: number;
	coverage?: GisCoverageMeta;
}

const TIER_META: Array<{ tier: number; label: string; fillVar: string }> = [
	{ tier: 0, label: 'Unreached', fillVar: 'var(--ee-gray)' },
	{ tier: 1, label: 'Seeded', fillVar: 'var(--ee-light-blue)' },
	{ tier: 2, label: 'Growing', fillVar: 'var(--ee-blue)' },
	{ tier: 3, label: 'Thriving', fillVar: 'var(--ee-muted-green-deep)' },
	{ tier: 4, label: 'Multiplying', fillVar: 'var(--ee-gold)' },
];

const LEVEL_BADGES: Record<GisScopeMeta['level'], string> = {
	global: 'Global View',
	continent: 'Continental View',
	region: 'Regional View',
	nation: 'National View',
};

function tierColor(tier: number): string {
	return TIER_META[Math.max(0, Math.min(4, tier))]?.fillVar ?? 'var(--ee-gray)';
}

function prefersReducedMotion(): boolean {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
	return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function zoomViewBox(rect: ViewBoxRect, factor: number): ViewBoxRect {
	if (Math.abs(factor - 1) < 0.01) return rect;
	const nw = rect.w / factor;
	const nh = rect.h / factor;
	const cx = rect.x + rect.w / 2;
	const cy = rect.y + rect.h / 2;
	return clampViewBox({ x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh });
}

function TierRingGauge({ tier, pct, points, badge }: { tier: number; pct: number; points: number; badge: string }) {
	const r = 22;
	const c = 2 * Math.PI * r;
	const dash = c - (Math.max(0, Math.min(100, pct)) / 100) * c;
	const stroke = tierColor(tier);
	return (
		<div className="tw-inline-flex tw-items-center tw-gap-3">
			<svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
				<circle cx="28" cy="28" r={r} fill="none" stroke="var(--ee-border)" strokeWidth="5" />
				<circle
					cx="28"
					cy="28"
					r={r}
					fill="none"
					stroke={stroke}
					strokeWidth="5"
					strokeLinecap="round"
					strokeDasharray={c.toFixed(1)}
					strokeDashoffset={dash.toFixed(1)}
					transform="rotate(-90 28 28)"
				/>
				<text x="28" y="32" textAnchor="middle" fill="var(--ee-text)" fontSize="13" fontWeight="600">
					{`T${tier}`}
				</text>
			</svg>
			<div>
				<div className="tw-font-semibold tw-text-eemts-text">{tr(badge)}</div>
				<div className="eemts-ui-small tw-text-eemts-muted-text">{`${points.toLocaleString()} XP · ${pct}%`}</div>
			</div>
		</div>
	);
}

export function SaturationMapCard({
	forcedNation,
	compact = false,
	collapsed = false,
	onToggleCollapse,
}: {
	forcedNation?: string;
	compact?: boolean;
	collapsed?: boolean;
	onToggleCollapse?: () => void;
}) {
	const svgUid = useId().replace(/[^a-zA-Z0-9]/g, '');
	const activeContinent = useLegacyState((s) => s.activeContinent);
	const activeRegion = useLegacyState((s) => s.activeRegion);
	const activeNation = useLegacyState((s) => s.activeNation);
	const activeYear = useLegacyState((s) => s.activeYear);
	const activeProgramId = useLegacyState((s) => s.activeProgramId);
	const ctx = useLegacyState((s) => s.context);

	const [data, setData] = useState<GisSaturationResponse | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');

	const [continent, setContinent] = useState('ALL');
	const [zoomFactor, setZoomFactor] = useState(1);
	const [showHeat, setShowHeat] = useState(true);
	const [showWorkshops, setShowWorkshops] = useState(true);
	const [showChurches, setShowChurches] = useState(true);
	const [showArcs, setShowArcs] = useState(true);
	const [expanded, setExpanded] = useState(false);

	const [selected, setSelected] = useState<GisNationEntry | null>(null);
	const [selectedZone, setSelectedZone] = useState<GisZoneEntry | null>(null);
	const [selectedSpot, setSelectedSpot] = useState<ClusteredPin | null>(null);

	const queryNation = forcedNation ? forcedNation : activeNation && activeNation !== 'ALL_REGION' ? activeNation : '';
	const queryRegion = !queryNation && activeRegion && activeRegion !== 'ALL_CONTINENT' ? activeRegion : '';
	const queryContinent = !queryNation && !queryRegion && activeContinent && activeContinent !== 'ALL_GLOBAL' ? activeContinent : '';

	const load = useCallback(async () => {
		setLoading(true);
		setError('');
		try {
			const params = new URLSearchParams();
			if (queryNation) params.set('nation', queryNation);
			if (queryRegion) params.set('region', queryRegion);
			if (queryContinent) params.set('continent', queryContinent);
			if (activeYear && /^\d{4}$/.test(activeYear)) params.set('year', activeYear);
			if (activeProgramId && Number(activeProgramId) > 0) params.set('programId', String(activeProgramId));
			const qs = params.toString();
			const res = await apiFetch<Partial<GisSaturationResponse>>(`/v2/gis/saturation${qs ? `?${qs}` : ''}`);
			const nations = Array.isArray(res?.nations) ? res.nations : [];
			const zones = Array.isArray(res?.zones) ? res.zones : [];
			const pins = Array.isArray(res?.pins) ? res.pins : [];
			const normalized: GisSaturationResponse = {
				success: Boolean(res?.success),
				scope: res?.scope,
				nations,
				zones,
				pins,
				tiers: res?.tiers ?? {},
				xpTotal: typeof res?.xpTotal === 'number' ? res.xpTotal : 0,
				coverage: res?.coverage,
			};
			setData(normalized);
			setSelected((prev) => {
				if (!nations.length) return null;
				if (prev) {
					const updated = nations.find((n) => n.nation === prev.nation);
					if (updated) return updated;
				}
				return nations[0] ?? null;
			});
			setSelectedZone(zones[0] ?? null);
			setSelectedSpot(null);
			setZoomFactor(1);
		} catch (e) {
			setError(e instanceof Error ? e.message : 'Unable to load saturation map.');
		} finally {
			setLoading(false);
		}
	}, [queryNation, queryRegion, queryContinent, activeYear, activeProgramId]);

	useEffect(() => {
		void load();
	}, [load]);

	// Keep local continent selector synced when portal-wide continent filter changes.
	useEffect(() => {
		if (queryContinent) {
			const hit = CONTINENT_PRESETS.find(
				(c) =>
					c.id.toLowerCase() === queryContinent.toLowerCase() ||
					c.matchContinents.some((m) => m.toLowerCase() === queryContinent.toLowerCase()),
			);
			setContinent(hit ? hit.id : 'ALL');
		} else {
			setContinent('ALL');
		}
	}, [queryContinent]);

	const resolvedScopeLevel: GisScopeMeta['level'] = useMemo(() => {
		if (forcedNation) return 'nation';
		if (data?.scope?.level) return data.scope.level;
		if (queryNation) return 'nation';
		if (queryRegion) return 'region';
		if (queryContinent) return 'continent';
		if ((data?.nations?.length ?? 0) === 1 && !ctx?.isGlobal && !ctx?.isAdmin) return 'nation';
		return 'global';
	}, [forcedNation, data, queryNation, queryRegion, queryContinent, ctx]);

	const isNationView = resolvedScopeLevel === 'nation';
	const isMultiNationOverview = resolvedScopeLevel === 'global' || resolvedScopeLevel === 'continent';

	const activePreset = useMemo(
		() => CONTINENT_PRESETS.find((c) => c.id === continent) ?? CONTINENT_PRESETS[0]!,
		[continent],
	);

	const visibleNations = useMemo(() => {
		const list = data?.nations ?? [];
		if (continent === 'ALL' || !isMultiNationOverview) return list;
		const allowed = new Set(activePreset.matchContinents.map((m) => m.toLowerCase()));
		if (allowed.size === 0) return list;
		return list.filter((n) => allowed.has((n.continent || '').trim().toLowerCase()));
	}, [data, continent, activePreset, isMultiNationOverview]);

	const visiblePins = useMemo(() => {
		const allPins = data?.pins ?? [];
		const nationSet = new Set(visibleNations.map((n) => n.nation.trim().toLowerCase()));
		return allPins.filter((pin) => {
			if (pin.kind === 'workshop' && !showWorkshops) return false;
			if (pin.kind === 'church' && !showChurches) return false;
			if (continent !== 'ALL' && isMultiNationOverview) {
				return nationSet.has((pin.nation || '').trim().toLowerCase());
			}
			return true;
		});
	}, [data, continent, isMultiNationOverview, visibleNations, showWorkshops, showChurches]);

	const targetViewBox = useMemo(() => {
		const base = computeJurisdictionViewBox(resolvedScopeLevel, visibleNations, visiblePins, continent);
		return zoomViewBox(base, zoomFactor);
	}, [resolvedScopeLevel, visibleNations, visiblePins, continent, zoomFactor]);

	const [animRect, setAnimRect] = useState<ViewBoxRect>(() => targetViewBox);
	const animRef = useRef<ViewBoxRect>(targetViewBox);
	animRef.current = animRect;

	useEffect(() => {
		const start = animRef.current;
		const end = targetViewBox;
		if (
			Math.abs(start.x - end.x) < 0.2 &&
			Math.abs(start.y - end.y) < 0.2 &&
			Math.abs(start.w - end.w) < 0.2 &&
			Math.abs(start.h - end.h) < 0.2
		) {
			return undefined;
		}
		if (prefersReducedMotion() || typeof window.requestAnimationFrame !== 'function') {
			setAnimRect(end);
			return undefined;
		}

		let rafId = 0;
		const duration = 380;
		const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
		const step = (now: number) => {
			const elapsed = Math.min(1, Math.max(0, (now - t0) / duration));
			const ease = 1 - Math.pow(1 - elapsed, 3);
			const next: ViewBoxRect = {
				x: start.x + (end.x - start.x) * ease,
				y: start.y + (end.y - start.y) * ease,
				w: start.w + (end.w - start.w) * ease,
				h: start.h + (end.h - start.h) * ease,
			};
			setAnimRect(next);
			if (elapsed < 1) {
				rafId = window.requestAnimationFrame(step);
			}
		};
		rafId = window.requestAnimationFrame(step);
		return () => window.cancelAnimationFrame(rafId);
	}, [targetViewBox]);

	const scaleFactor = Math.max(0.16, Math.min(1, animRect.w / 1000));
	const clusters = useMemo(() => clusterMapPins(visiblePins, animRect.w), [visiblePins, animRect.w]);
	const zones = useMemo(() => data?.zones ?? [], [data]);
	const coverage = data?.coverage;
	const showAllPins = showWorkshops || showChurches;

	const scopeLabel = data?.scope?.label || selected?.nation || queryRegion || queryContinent || 'Global Ministry';
	const scopeBadgeText = `${tr(LEVEL_BADGES[resolvedScopeLevel])} · ${scopeLabel}`;

	const graticule = useMemo(() => {
		const step = animRect.w < 200 ? 5 : animRect.w < 450 ? 15 : 30;
		const vLines: number[] = [];
		const hLines: number[] = [];
		for (let lng = -150; lng <= 150; lng += step) {
			vLines.push(((lng + 180) / 360) * 1000);
		}
		for (let lat = -60; lat <= 75; lat += step) {
			hLines.push(((90 - lat) / 180) * 500);
		}
		return { vLines, hLines };
	}, [animRect.w]);

	const networkArcs = useMemo(() => {
		if (!showArcs) return [];
		const arcs: Array<{ id: string; x1: number; y1: number; cx: number; cy: number; x2: number; y2: number }> = [];
		if (isNationView && selected && zones.length > 1) {
			const natPt = getNationCoords(selected.iso2, selected.continent);
			zones.slice(0, 8).forEach((z, idx) => {
				const zPt = getZoneCoords(z, natPt, idx, zones.length, 9);
				const mx = (natPt.x + zPt.x) / 2;
				const my = (natPt.y + zPt.y) / 2 - Math.max(3, 8 * scaleFactor);
				arcs.push({ id: `arc-z-${z.zoneId}`, x1: natPt.x, y1: natPt.y, cx: mx, cy: my, x2: zPt.x, y2: zPt.y });
			});
			return arcs;
		}
		const ranked = [...visibleNations].filter((n) => n.tier >= 1).sort((a, b) => b.points - a.points);
		if (ranked.length < 2) return [];
		const anchor = getNationCoords(ranked[0]!.iso2, ranked[0]!.continent);
		ranked.slice(1, 7).forEach((target) => {
			const tp = getNationCoords(target.iso2, target.continent);
			const dist = Math.hypot(tp.x - anchor.x, tp.y - anchor.y);
			if (dist > 3) {
				arcs.push({
					id: `arc-n-${target.nationId}`,
					x1: anchor.x,
					y1: anchor.y,
					cx: (anchor.x + tp.x) / 2,
					cy: Math.min(anchor.y, tp.y) - Math.min(36, dist * 0.16),
					x2: tp.x,
					y2: tp.y,
				});
			}
		});
		return arcs;
	}, [showArcs, isNationView, selected, zones, visibleNations, scaleFactor]);

	const activeLandGroups = useMemo(() => {
		if (continent !== 'ALL' && isMultiNationOverview) {
			return new Set([continent]);
		}
		const groups = new Set<string>();
		for (const n of visibleNations) {
			const preset = CONTINENT_PRESETS.find((p) =>
				p.matchContinents.some((m) => m.toLowerCase() === (n.continent || '').toLowerCase()),
			);
			if (preset && preset.id !== 'ALL') groups.add(preset.id);
		}
		return groups;
	}, [continent, isMultiNationOverview, visibleNations]);

	const primaryNation = selected ?? visibleNations[0] ?? null;

	const handleClusterClick = (cl: ClusteredPin) => {
		setSelectedSpot(cl);
		if (cl.count > 1 && zoomFactor < 3) {
			setZoomFactor((z) => Math.min(4, Number((z * 1.5).toFixed(2))));
		}
	};

	const renderMapCanvas = (isModalView: boolean) => (
		<div className={`eemts-gis-canvas-wrap${isModalView ? ' is-expanded' : ''}`}>
			{/* Layer 6: Floating Top HUD */}
			<div className="eemts-gis-hud">
				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
					<span className="eemts-soft-badge">{scopeBadgeText}</span>
					<button
						type="button"
						className={`eemts-gis-chip${showHeat ? ' is-active' : ''}`}
						aria-pressed={showHeat}
						onClick={() => setShowHeat((v) => !v)}
					>
						<Icon name="sparkles" className="eemts-icon-xs" />
						<span>{tr('Heat Map')}</span>
					</button>
					<button
						type="button"
						className={`eemts-gis-chip${showArcs ? ' is-active' : ''}`}
						aria-pressed={showArcs}
						onClick={() => setShowArcs((v) => !v)}
					>
						<Icon name="compass" className="eemts-icon-xs" />
						<span>{tr('Network')}</span>
					</button>
					<button
						type="button"
						className={`eemts-gis-chip${showWorkshops ? ' is-active' : ''}`}
						aria-pressed={showWorkshops}
						onClick={() => setShowWorkshops((v) => !v)}
					>
						<Icon name="mapPin" className="eemts-icon-xs" />
						<span>{tr('Workshops')}</span>
					</button>
					<button
						type="button"
						className={`eemts-gis-chip${showChurches ? ' is-active' : ''}`}
						aria-pressed={showChurches}
						onClick={() => setShowChurches((v) => !v)}
					>
						<Icon name="church" className="eemts-icon-xs" />
						<span>{tr('Churches')}</span>
					</button>
				</div>

				<div className="tw-flex tw-items-center tw-gap-1">
					<button
						type="button"
						className="eemts-gis-chip"
						aria-label={tr('Zoom in map')}
						onClick={() => setZoomFactor((z) => Math.min(4, Number((z * 1.35).toFixed(2))))}
					>
						<Icon name="plus" className="eemts-icon-xs" />
					</button>
					<button
						type="button"
						className="eemts-gis-chip"
						aria-label={tr('Zoom out map')}
						onClick={() => setZoomFactor((z) => Math.max(1, Number((z / 1.35).toFixed(2))))}
					>
						<span>−</span>
					</button>
					{zoomFactor > 1 ? (
						<button
							type="button"
							className="eemts-gis-chip"
							aria-label={tr('Reset map zoom')}
							onClick={() => setZoomFactor(1)}
						>
							<Icon name="rotateCcw" className="eemts-icon-xs" />
						</button>
					) : null}
					{!isModalView ? (
						<button
							type="button"
							className="eemts-gis-chip"
							onClick={() => setExpanded(true)}
						>
							<Icon name="layers" className="eemts-icon-xs" />
							<span>{tr('Expand Map')}</span>
						</button>
					) : null}
				</div>
			</div>

			{/* 5-Layer Interactive Vector Map */}
			<svg
				viewBox={formatViewBox(animRect)}
				className="eemts-gis-svg"
				role="img"
				aria-label={tr('Global EE saturation vector map')}
			>
				<defs>
					<radialGradient id={`${svgUid}-heat-gold`} cx="50%" cy="50%" r="50%">
						<stop offset="0%" stopColor="var(--ee-gold)" stopOpacity="0.48" />
						<stop offset="55%" stopColor="var(--ee-blue)" stopOpacity="0.22" />
						<stop offset="100%" stopColor="var(--ee-blue)" stopOpacity="0" />
					</radialGradient>
					<radialGradient id={`${svgUid}-heat-blue`} cx="50%" cy="50%" r="50%">
						<stop offset="0%" stopColor="var(--ee-blue)" stopOpacity="0.42" />
						<stop offset="60%" stopColor="var(--ee-light-blue)" stopOpacity="0.16" />
						<stop offset="100%" stopColor="var(--ee-light-blue)" stopOpacity="0" />
					</radialGradient>
					<radialGradient id={`${svgUid}-heat-green`} cx="50%" cy="50%" r="50%">
						<stop offset="0%" stopColor="var(--ee-muted-green-deep)" stopOpacity="0.45" />
						<stop offset="60%" stopColor="var(--ee-light-blue)" stopOpacity="0.16" />
						<stop offset="100%" stopColor="var(--ee-light-blue)" stopOpacity="0" />
					</radialGradient>
				</defs>

				{/* Layer 1: Graticule Grid & Equator */}
				<g className="eemts-gis-layer" opacity={0.55}>
					{graticule.vLines.map((vx) => (
						<line
							key={`gv-${vx}`}
							x1={vx}
							y1={0}
							x2={vx}
							y2={500}
							stroke="var(--ee-border)"
							strokeWidth={0.7 * scaleFactor}
						/>
					))}
					{graticule.hLines.map((hy) => (
						<line
							key={`gh-${hy}`}
							x1={0}
							y1={hy}
							x2={1000}
							y2={hy}
							stroke="var(--ee-border)"
							strokeWidth={0.7 * scaleFactor}
						/>
					))}
					<line
						x1={0}
						y1={250}
						x2={1000}
						y2={250}
						stroke="var(--ee-light-blue)"
						strokeOpacity={0.4}
						strokeWidth={0.9 * scaleFactor}
						strokeDasharray={`${4 * scaleFactor} ${4 * scaleFactor}`}
					/>
				</g>

				{/* Layer 2: Smooth Curved Vector Landmasses with Jurisdiction Depth Masking */}
				<g className="eemts-gis-layer">
					{WORLD_LANDMASSES.map((cp) => {
						const inScope = activeLandGroups.size === 0 || activeLandGroups.has(cp.continentGroup);
						return (
							<path
								key={cp.id}
								d={cp.d}
								className="eemts-gis-landmass"
								fill={inScope ? 'var(--ee-surface)' : 'var(--ee-bg)'}
								fillOpacity={inScope ? 1 : 0.45}
								stroke="var(--ee-border)"
								strokeWidth={(inScope ? 1.2 : 0.8) * scaleFactor}
							/>
						);
					})}
				</g>

				{/* Layer 3: Thermal Saturation Heat Plumes */}
				{showHeat ? (
					<g className="eemts-gis-layer">
						{visibleNations
							.filter((n) => n.tier >= 1)
							.map((nat) => {
								const pt = getNationCoords(nat.iso2, nat.continent);
								const hr = (18 + nat.tier * 8) * Math.max(0.45, scaleFactor);
								const gradId =
									nat.tier >= 4
										? `${svgUid}-heat-gold`
										: nat.tier === 3
											? `${svgUid}-heat-green`
											: `${svgUid}-heat-blue`;
								return <circle key={`heat-${nat.nationId}`} cx={pt.x} cy={pt.y} r={hr} fill={`url(#${gradId})`} />;
							})}
						{clusters.map((cl) => (
							<circle
								key={`heat-cl-${cl.id}`}
								cx={cl.x}
								cy={cl.y}
								r={(10 + Math.min(14, cl.count * 2)) * scaleFactor}
								fill={`url(#${svgUid}-heat-green)`}
							/>
						))}
					</g>
				) : null}

				{/* Layer 4: Hub-and-Spoke Network Arcs */}
				{showArcs && networkArcs.length > 0 ? (
					<g className="eemts-gis-layer">
						{networkArcs.map((arc) => (
							<path
								key={arc.id}
								d={`M ${arc.x1} ${arc.y1} Q ${arc.cx} ${arc.cy} ${arc.x2} ${arc.y2}`}
								fill="none"
								stroke="var(--ee-blue)"
								strokeOpacity={0.35}
								strokeWidth={1.3 * scaleFactor}
								strokeDasharray={`${3 * scaleFactor} ${3 * scaleFactor}`}
							/>
						))}
					</g>
				) : null}

				{/* Layer 5A: Nation Progress Beacons (all non-Nation views + National Hub anchor) */}
				<g className="eemts-gis-layer">
					{visibleNations.map((nat) => {
						const pt = getNationCoords(nat.iso2, nat.continent);
						const isSel = selected?.nation === nat.nation && !selectedZone;
						const baseR = (isNationView ? 6.5 : 5 + nat.tier * 1.6) * Math.max(0.38, scaleFactor);
						const ringR = baseR + 3 * Math.max(0.38, scaleFactor);
						const ringCirc = 2 * Math.PI * ringR;
						const ringDash = ringCirc - (Math.max(0, Math.min(100, nat.progressPct)) / 100) * ringCirc;
						return (
							<g
								key={nat.nationId}
								className="eemts-gis-node"
								tabIndex={0}
								role="button"
								aria-label={`${nat.nation}: ${nat.label} (${nat.points} XP)`}
								onClick={() => {
									setSelected(nat);
									setSelectedZone(null);
									setSelectedSpot(null);
								}}
								onMouseEnter={() => {
									setSelected(nat);
									setSelectedZone(null);
								}}
								onKeyDown={(e) => {
									if (e.key === 'Enter' || e.key === ' ') {
										e.preventDefault();
										setSelected(nat);
										setSelectedZone(null);
										setSelectedSpot(null);
									}
								}}
							>
								<circle cx={pt.x} cy={pt.y} r={Math.max(11 * scaleFactor, ringR + 4)} fill="transparent" />
								{nat.tier >= 4 ? (
									<circle
										cx={pt.x}
										cy={pt.y}
										r={ringR}
										className="eemts-gis-pulse"
										fill="none"
										stroke="var(--ee-gold)"
										strokeWidth={1.6 * Math.max(0.38, scaleFactor)}
									/>
								) : null}
								<circle
									cx={pt.x}
									cy={pt.y}
									r={ringR}
									fill="none"
									stroke="var(--ee-border)"
									strokeWidth={1.4 * Math.max(0.38, scaleFactor)}
								/>
								{nat.progressPct > 0 ? (
									<circle
										cx={pt.x}
										cy={pt.y}
										r={ringR}
										fill="none"
										stroke={tierColor(nat.tier)}
										strokeWidth={1.8 * Math.max(0.38, scaleFactor)}
										strokeDasharray={ringCirc.toFixed(1)}
										strokeDashoffset={ringDash.toFixed(1)}
										transform={`rotate(-90 ${pt.x} ${pt.y})`}
									/>
								) : null}
								{isSel ? (
									<circle
										cx={pt.x}
										cy={pt.y}
										r={ringR + 2.6 * Math.max(0.38, scaleFactor)}
										fill="none"
										stroke="var(--ee-blue)"
										strokeWidth={1.6 * Math.max(0.38, scaleFactor)}
									/>
								) : null}
								<circle
									cx={pt.x}
									cy={pt.y}
									r={baseR}
									fill={tierColor(nat.tier)}
									stroke="var(--ee-surface)"
									strokeWidth={1.4 * Math.max(0.38, scaleFactor)}
								/>
								{(animRect.w <= 360 || nat.tier >= 3 || isSel) && !isNationView ? (
									<text
										x={pt.x}
										y={pt.y - ringR - 2.5 * Math.max(0.38, scaleFactor)}
										textAnchor="middle"
										fill="var(--ee-text)"
										fontSize={9.5 * Math.max(0.38, scaleFactor)}
										fontWeight="600"
									>
										{nat.iso2 || nat.nation.slice(0, 3).toUpperCase()}
									</text>
								) : null}
							</g>
						);
					})}

					{/* Layer 5B: Sub-National Zone Beacons (ND / Nation View) */}
					{isNationView && primaryNation && zones.length > 0
						? zones.map((z, idx) => {
								const natPt = getNationCoords(primaryNation.iso2, primaryNation.continent);
								const zPt = getZoneCoords(z, natPt, idx, zones.length, 9.5);
								const zSel = selectedZone?.zoneId === z.zoneId;
								const zr = (3.8 + z.tier * 0.9) * Math.max(0.35, scaleFactor * 1.4);
								return (
									<g
										key={`zone-${z.zoneId}`}
										className="eemts-gis-node"
										tabIndex={0}
										role="button"
										aria-label={`${z.name}: ${z.label} (${z.points} XP)`}
										onClick={() => {
											setSelectedZone(z);
											setSelectedSpot(null);
										}}
										onMouseEnter={() => setSelectedZone(z)}
										onKeyDown={(e) => {
											if (e.key === 'Enter' || e.key === ' ') {
												e.preventDefault();
												setSelectedZone(z);
												setSelectedSpot(null);
											}
										}}
									>
										<circle cx={zPt.x} cy={zPt.y} r={Math.max(8 * scaleFactor, zr + 4)} fill="transparent" />
										{zSel ? (
											<circle
												cx={zPt.x}
												cy={zPt.y}
												r={zr + 2.4 * Math.max(0.35, scaleFactor * 1.4)}
												fill="none"
												stroke="var(--ee-blue)"
												strokeWidth={1.4 * Math.max(0.35, scaleFactor * 1.4)}
											/>
										) : null}
										<circle
											cx={zPt.x}
											cy={zPt.y}
											r={zr}
											fill={tierColor(z.tier)}
											stroke="var(--ee-surface)"
											strokeWidth={1.2 * Math.max(0.35, scaleFactor * 1.4)}
										/>
										<text
											x={zPt.x}
											y={zPt.y + zr + 6 * Math.max(0.35, scaleFactor * 1.4)}
											textAnchor="middle"
											fill="var(--ee-text)"
											fontSize={7.5 * Math.max(0.35, scaleFactor * 1.4)}
											fontWeight="600"
										>
											{z.name}
										</text>
									</g>
								);
							})
						: null}
				</g>

				{/* Layer 5C: Interactive Clustered GPS Spots (Workshops & Churches) */}
				{showAllPins ? (
					<g className="eemts-gis-layer">
						{clusters.map((cl) => {
							const pScale = Math.max(0.35, scaleFactor * 1.25);
							const first = cl.pins[0]!;
							const isSelectedSpot = selectedSpot?.id === cl.id;
							const spotLabel =
								cl.count > 1
									? `${cl.count} field spots (${first.nation})`
									: `${first.label} (${first.nation})`;
							if (cl.count > 1) {
								const cr = 5.4 * pScale;
								return (
									<g
										key={cl.id}
										className="eemts-gis-node"
										tabIndex={0}
										role="button"
										aria-label={spotLabel}
										onClick={() => handleClusterClick(cl)}
										onKeyDown={(e) => {
											if (e.key === 'Enter' || e.key === ' ') {
												e.preventDefault();
												handleClusterClick(cl);
											}
										}}
									>
										<circle cx={cl.x} cy={cl.y} r={cr + 5 * pScale} fill="transparent" />
										<circle
											cx={cl.x}
											cy={cl.y}
											r={cr}
											fill="var(--ee-surface)"
											stroke={isSelectedSpot ? 'var(--ee-blue)' : 'var(--ee-gold)'}
											strokeWidth={(isSelectedSpot ? 2.2 : 1.7) * pScale}
										/>
										<text
											x={cl.x}
											y={cl.y + 2.2 * pScale}
											textAnchor="middle"
											fill="var(--ee-text)"
											fontSize={6.5 * pScale}
											fontWeight="600"
										>
											{cl.count}
										</text>
									</g>
								);
							}

							const isChurch = first.kind === 'church';
							const dotR = 3.1 * pScale;
							return (
								<g
									key={cl.id}
									className="eemts-gis-node"
									tabIndex={0}
									role="button"
									aria-label={spotLabel}
									onClick={() => setSelectedSpot(cl)}
									onMouseEnter={() => setSelectedSpot(cl)}
									onKeyDown={(e) => {
										if (e.key === 'Enter' || e.key === ' ') {
											e.preventDefault();
											setSelectedSpot(cl);
										}
									}}
								>
									<title>{spotLabel}</title>
									<circle cx={cl.x} cy={cl.y} r={Math.max(8 * pScale, dotR + 4 * pScale)} fill="transparent" />
									{isChurch ? (
										<circle
											cx={cl.x}
											cy={cl.y}
											r={dotR}
											fill="var(--ee-muted-green-deep)"
											stroke={isSelectedSpot ? 'var(--ee-gold)' : 'var(--ee-surface)'}
											strokeWidth={(isSelectedSpot ? 1.8 : 1.1) * pScale}
										/>
									) : (
										<rect
											x={cl.x - dotR}
											y={cl.y - dotR}
											width={dotR * 2}
											height={dotR * 2}
											rx={dotR * 0.35}
											transform={`rotate(45 ${cl.x} ${cl.y})`}
											fill="var(--ee-blue)"
											stroke={isSelectedSpot ? 'var(--ee-gold)' : 'var(--ee-surface)'}
											strokeWidth={(isSelectedSpot ? 1.8 : 1.1) * pScale}
										/>
									)}
								</g>
							);
						})}
					</g>
				) : null}
			</svg>

			{/* Layer 6 Bottom HUD: Tiers & Pin Legend */}
			<div className="eemts-gis-hud-bottom">
				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-3">
					{TIER_META.map((tm) => (
						<span key={tm.tier} className="tw-inline-flex tw-items-center tw-gap-1 tw-text-eemts-muted-text">
							<span className="eemts-gis-swatch" style={{ backgroundColor: tm.fillVar }} />
							<span>{isNationView ? tr(tm.label) : `${tr(tm.label)} (${data?.tiers?.[tm.tier] ?? 0})`}</span>
						</span>
					))}
				</div>
				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-3 tw-text-eemts-muted-text">
					<span className="tw-inline-flex tw-items-center tw-gap-1">
						<span className="eemts-gis-swatch" style={{ backgroundColor: 'var(--ee-blue)' }} />
						<span>{tr('Workshop GPS')}</span>
					</span>
					<span className="tw-inline-flex tw-items-center tw-gap-1">
						<span className="eemts-gis-swatch" style={{ backgroundColor: 'var(--ee-muted-green-deep)' }} />
						<span>{tr('Church GPS')}</span>
					</span>
				</div>
			</div>
		</div>
	);

	const renderInspector = () => {
		const mappedRecords = (coverage?.geocodedWorkshops ?? 0) + (coverage?.geocodedChurches ?? 0);
		const totalRecords = (coverage?.totalWorkshops ?? 0) + (coverage?.totalChurches ?? 0);

		return (
			<div className="tw-flex tw-flex-col tw-gap-3">
				{selectedSpot ? (
					<div className="eemts-profile-card tw-p-4">
						<div className="tw-flex tw-justify-between tw-items-start tw-gap-2 tw-mb-2">
							<div>
								<div className="tw-font-semibold tw-text-eemts-text">
									{selectedSpot.count > 1
										? `${selectedSpot.count} ${tr('Field Spots clustered here')}`
										: selectedSpot.pins[0]!.label || selectedSpot.pins[0]!.ref}
								</div>
								<div className="eemts-ui-small tw-text-eemts-muted-text">
									{selectedSpot.count > 1
										? selectedSpot.pins[0]!.nation
										: `${selectedSpot.pins[0]!.kind === 'church' ? tr('Local Church') : tr('Workshop')} · ${selectedSpot.pins[0]!.nation}`}
								</div>
							</div>
							<button type="button" className="eemts-gis-chip" onClick={() => setSelectedSpot(null)}>
								{tr('Back')}
							</button>
						</div>
						<div className="tw-flex tw-flex-col tw-gap-2">
							{selectedSpot.pins.slice(0, 5).map((p) => (
								<div
									key={`${p.kind}:${p.ref}`}
									className="tw-flex tw-justify-between tw-items-center tw-gap-2 tw-pt-2 tw-border-0 tw-border-t tw-border-solid tw-border-eemts-border"
								>
									<div>
										<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{p.label || p.ref}</div>
										<div className="eemts-ui-small tw-text-eemts-muted-text">
											{`${p.ref} · ${p.latitude.toFixed(4)}, ${p.longitude.toFixed(4)}`}
										</div>
									</div>
									{p.kind === 'workshop' ? (
										<Button
											variant="outline"
											size="sm"
											onClick={() => void getLegacy().actions.inspectRecord('workshop', p.ref)}
										>
											{tr('Inspect')}
										</Button>
									) : (
										<span className="eemts-soft-badge">{p.city || tr('Active')}</span>
									)}
								</div>
							))}
						</div>
					</div>
				) : selectedZone ? (
					<div className="eemts-profile-card tw-p-4">
						<div className="tw-flex tw-justify-between tw-items-start tw-gap-2 tw-mb-3">
							<div>
								<div className="tw-font-semibold tw-text-eemts-text">{selectedZone.name}</div>
								<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('Ministry Zone')}</div>
							</div>
							<button type="button" className="eemts-gis-chip" onClick={() => setSelectedZone(null)}>
								{tr('Nation Overview')}
							</button>
						</div>
						<TierRingGauge tier={selectedZone.tier} pct={selectedZone.progressPct} points={selectedZone.points} badge={selectedZone.badge} />
						<dl className="tw-grid tw-grid-cols-2 tw-gap-2 tw-mt-3 tw-mb-0">
							<div>
								<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Active Churches')}</dt>
								<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selectedZone.activeChurches.toLocaleString()}</dd>
							</div>
							<div>
								<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Completed WS')}</dt>
								<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selectedZone.completedWorkshops.toLocaleString()}</dd>
							</div>
							<div>
								<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Trained')}</dt>
								<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selectedZone.traineesEquipped.toLocaleString()}</dd>
							</div>
							<div>
								<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Graduated')}</dt>
								<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selectedZone.graduatedCount.toLocaleString()}</dd>
							</div>
						</dl>
					</div>
				) : selected ? (
					<div className="eemts-profile-card tw-p-4">
						<div className="tw-flex tw-justify-between tw-items-start tw-gap-2 tw-mb-3">
							<div>
								<div className="tw-font-semibold tw-text-eemts-text">{selected.nation}</div>
								<div className="eemts-ui-small tw-text-eemts-muted-text">
									{selected.regionName ? `${selected.regionName} · ${tr(selected.label)}` : tr(selected.badge)}
								</div>
							</div>
							<span className="eemts-soft-badge">{`${tr('Tier')} ${selected.tier}: ${tr(selected.label)}`}</span>
						</div>

						<div className="tw-mb-3">
							<TierRingGauge tier={selected.tier} pct={selected.progressPct} points={selected.points} badge={selected.badge} />
						</div>

						<div className="tw-mb-3">
							<div className="tw-flex tw-justify-between eemts-ui-small tw-mb-1">
								<span className="tw-text-eemts-muted-text">{tr('Next milestone')}</span>
								<span className="tw-font-semibold tw-text-eemts-text">{`${selected.points.toLocaleString()} / ${selected.nextTierPoints.toLocaleString()} XP`}</span>
							</div>
							<div className="eemts-runway-track" role="progressbar" aria-valuenow={selected.progressPct} aria-valuemin={0} aria-valuemax={100}>
								<div className="eemts-runway-fill" style={{ width: `${selected.progressPct}%` }} />
							</div>
						</div>

						{selected.achievements && selected.achievements.length > 0 ? (
							<div className="tw-flex tw-flex-wrap tw-gap-1 tw-mb-3">
								{selected.achievements.map((ach) => (
									<span key={ach} className="eemts-soft-badge">
										{tr(ach)}
									</span>
								))}
							</div>
						) : null}

						<dl className="tw-grid tw-grid-cols-2 tw-gap-2 tw-mb-3">
							<div>
								<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Active Churches')}</dt>
								<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selected.activeChurches.toLocaleString()}</dd>
							</div>
							<div>
								<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Completed WS')}</dt>
								<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selected.completedWorkshops.toLocaleString()}</dd>
							</div>
							<div>
								<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Trained')}</dt>
								<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selected.traineesEquipped.toLocaleString()}</dd>
							</div>
							<div>
								<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Graduated')}</dt>
								<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selected.graduatedCount.toLocaleString()}</dd>
							</div>
						</dl>

						{!isNationView && !forcedNation && (data?.nations?.length ?? 0) > 1 ? (
							<Button variant="outline" size="sm" className="tw-w-full" onClick={() => void getLegacy().actions.drillNation(selected.nation)}>
								<span>{tr('Focus Nation Scope')}</span>
								<Icon name="arrowUpRight" className="eemts-icon-xs" />
							</Button>
						) : null}
					</div>
				) : null}

				{/* Nation View: Zone Breakdown List & GPS Coverage Status */}
				{isNationView ? (
					<div className="eemts-profile-card tw-p-4">
						<div className="tw-flex tw-justify-between tw-items-center tw-gap-2 tw-mb-2">
							<span className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{tr('National Zones & Field Mapping')}</span>
							<span className="eemts-soft-badge">{`${mappedRecords}/${totalRecords || 0} ${tr('GPS')}`}</span>
						</div>
						{zones.length > 0 ? (
							<div className="tw-flex tw-flex-col tw-gap-1">
								{zones.slice(0, compact ? 4 : 6).map((z) => (
									<button
										key={z.zoneId}
										type="button"
										className={`eemts-gis-zone-row${selectedZone?.zoneId === z.zoneId ? ' is-selected' : ''}`}
										onClick={() => {
											setSelectedZone(z);
											setSelectedSpot(null);
										}}
									>
										<span className="tw-font-semibold">{z.name}</span>
										<span className="tw-text-eemts-muted-text">{`${tr(z.label)} · ${z.points} XP`}</span>
									</button>
								))}
							</div>
						) : (
							<div className="eemts-ui-small tw-text-eemts-muted-text">
								{mappedRecords > 0
									? `${mappedRecords} ${tr('field records mapped with GPS coordinates in this nation.')}`
									: tr('Add optional GPS coordinates in Workshop or Church forms to map local field pins.')}
							</div>
						)}
					</div>
				) : null}
			</div>
		);
	};

	const titleText = isNationView
		? tr('National Field Impact & GIS Map')
		: resolvedScopeLevel === 'region'
			? tr('Regional Saturation & GIS Map')
			: resolvedScopeLevel === 'continent'
				? tr('Continental Saturation & GIS Map')
				: tr('Ministry Saturation Map & Gamified Progress');

	const subText = isNationView
		? tr('Explore zone milestones, workshop sites, and church footprints across your nation.')
		: tr('Tap or hover any nation or field marker to inspect saturation tiers, achievements, and GPS pins.');

	return (
		<section className="eemts-card tw-p-6 tw-mb-6" aria-label={tr('Geographic Impact & Saturation')}>
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-start tw-gap-3 tw-mb-4">
				<div>
					<h6 className="eemts-card-title tw-mb-1 tw-inline-flex tw-items-center tw-gap-2">
						<Icon name="globe" className="eemts-icon-sm eemts-text-blue" />
						<span>{titleText}</span>
					</h6>
					<div className="eemts-card-sub">{subText}</div>
				</div>
				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
					{data ? (
						<span className="eemts-soft-badge tw-inline-flex tw-items-center tw-gap-1">
							<Icon name="star" className="eemts-icon-xs" />
							<span>{`${(data.xpTotal ?? 0).toLocaleString()} XP`}</span>
						</span>
					) : null}
					<Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
						<Icon name="refresh" className="eemts-icon-xs" />
						<span>{tr('Refresh')}</span>
					</Button>
					{onToggleCollapse ? (
						<button
							type="button"
							className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline"
							aria-expanded={!collapsed}
							aria-label={tr('Collapse or expand map')}
							onClick={onToggleCollapse}
						>
							<Icon name={collapsed ? 'chevronDown' : 'chevronUp'} className="eemts-icon-xs" />
						</button>
					) : null}
				</div>
			</div>

			{collapsed ? null : (
				<>
					{/* Show continent tabs only in Global / Multi-Continent views (never clutter ND / single-region views) */}
					{isMultiNationOverview ? (
						<div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-4" role="tablist" aria-label={tr('Map region')}>
							{CONTINENT_PRESETS.map((p) => (
								<button
									key={p.id}
									type="button"
									role="tab"
									aria-selected={continent === p.id}
									className={`eemts-ui-btn eemts-ui-btn-sm ${continent === p.id ? 'eemts-btn-primary' : 'eemts-btn-outline'}`}
									onClick={() => {
										setContinent(p.id);
										setZoomFactor(1);
									}}
								>
									{tr(p.label)}
								</button>
							))}
						</div>
					) : null}

					{loading && !data ? (
						<div className="eemts-ui-skeleton tw-h-64 tw-w-full" role="status" aria-label={tr('Loading saturation map')} />
					) : error ? (
						<div className="eemts-ui-alert eemts-ui-alert-danger tw-p-4" role="alert">
							{error}
						</div>
					) : !data || data.nations.length === 0 ? (
						<div className="tw-text-center tw-text-eemts-muted-text tw-py-8">
							{tr('No nations in the active jurisdiction filter.')}
						</div>
					) : (
						<div className="tw-grid tw-grid-cols-12 tw-gap-4 tw-items-start">
							<div className="tw-col-span-12 lg:tw-col-span-8">{renderMapCanvas(false)}</div>
							<div className="tw-col-span-12 lg:tw-col-span-4">{renderInspector()}</div>
						</div>
					)}
				</>
			)}

			<Modal
				open={expanded}
				onClose={() => setExpanded(false)}
				title={titleText}
				eyebrow={scopeBadgeText}
				size="xl"
			>
				<div className="tw-grid tw-grid-cols-12 tw-gap-4 tw-items-start">
					<div className="tw-col-span-12 lg:tw-col-span-8">{renderMapCanvas(true)}</div>
					<div className="tw-col-span-12 lg:tw-col-span-4">{renderInspector()}</div>
				</div>
			</Modal>
		</section>
	);
}
