/**
 * Interactive GIS Ministry Map card.
 * Renders real TopoJSON country choropleth polygons, antimeridian-safe projections,
 * lazy Admin-1 sub-national drill-down, clustered Workshop/Church GPS pins,
 * and a collapsed 2-row mobile-first HUD with a useMenu() Layers popover and corner zoom controls.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { useMenu } from '../../components/useMenu';
import { tr } from '../../i18n';
import { apiFetch, getLegacy } from '../../legacy';
import { Alert, Button, Modal } from '../../ui';
import { RecoveryPanel } from '../../ui/Recovery';
import { useLegacyState } from '../../useLegacyState';
import {
	decodeTopoObject,
	projectRegionFeatures,
	projectWorldTopology,
	type DecodedFeature,
	type ProjectedWorldFeature,
	type RegionProjectionResult,
	type TopoTopology,
} from './topoDecode';
import {
	CONTINENT_PRESETS,
	GLOBAL_VIEWBOX,
	clampViewBox,
	clusterMapPins,
	computeJurisdictionViewBox,
	formatViewBox,
	getNationCoords,
	getZoneCoords,
	loadAdmin1Topo,
	loadWorldCountriesTopo,
	matchWorldFeature,
	matchZoneToRegionFeature,
	parseViewBox,
	pickDefaultNation,
	type ClusteredPin,
	type GeoJsonFetcher,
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
}

export interface GisZoneEntry {
	zoneId: number;
	name: string;
	code: string;
	geoCode?: string;
	activeChurches: number;
	completedWorkshops: number;
	traineesEquipped: number;
	graduatedCount: number;
	latitude?: number | null;
	longitude?: number | null;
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

interface GisMapResponse {
	success?: boolean;
	scope?: GisScopeMeta;
	nations: GisNationEntry[];
	zones: GisZoneEntry[];
	pins: GisPinEntry[];
	coverage?: GisCoverageMeta;
}

interface PresenceCounts {
	activeChurches: number;
	completedWorkshops: number;
}

function hasMinistryPresence(entry: PresenceCounts): boolean {
	return entry.activeChurches > 0 || entry.completedWorkshops > 0;
}

function ministryFill(entry: PresenceCounts): string {
	if (!hasMinistryPresence(entry)) return 'var(--ee-blue-tint)';
	if (entry.activeChurches >= 10 || entry.completedWorkshops >= 10) return 'var(--ee-muted-green-deep)';
	return 'var(--ee-blue)';
}

function ministryOpacity(entry: PresenceCounts, isSelected: boolean): number {
	if (isSelected) return 0.96;
	return hasMinistryPresence(entry) ? 0.82 : 0.48;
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

interface LayersPopoverProps {
	isNationView: boolean;
	showBorders: boolean;
	setShowBorders: (fn: (v: boolean) => boolean) => void;
	showZones: boolean;
	setShowZones: (fn: (v: boolean) => boolean) => void;
	showWorkshops: boolean;
	setShowWorkshops: (fn: (v: boolean) => boolean) => void;
	showChurches: boolean;
	setShowChurches: (fn: (v: boolean) => boolean) => void;
	showArcs: boolean;
	setShowArcs: (fn: (v: boolean) => boolean) => void;
	showHeat: boolean;
	setShowHeat: (fn: (v: boolean) => boolean) => void;
}

function MapLayersPopover({
	isNationView,
	showBorders,
	setShowBorders,
	showZones,
	setShowZones,
	showWorkshops,
	setShowWorkshops,
	showChurches,
	setShowChurches,
	showArcs,
	setShowArcs,
	showHeat,
	setShowHeat,
}: LayersPopoverProps) {
	const menu = useMenu({ kind: 'disclosure' });

	const toggles: Array<{ id: string; label: string; active: boolean; onToggle: () => void }> = [
		{ id: 'nations', label: isNationView ? tr('Region Borders') : tr('Nations'), active: showBorders, onToggle: () => setShowBorders((v) => !v) },
		...(isNationView ? [{ id: 'zones', label: tr('Zones'), active: showZones, onToggle: () => setShowZones((v) => !v) }] : []),
		{ id: 'workshops', label: tr('Workshops'), active: showWorkshops, onToggle: () => setShowWorkshops((v) => !v) },
		{ id: 'churches', label: tr('Churches'), active: showChurches, onToggle: () => setShowChurches((v) => !v) },
		{ id: 'network', label: tr('Network'), active: showArcs, onToggle: () => setShowArcs((v) => !v) },
		{ id: 'heat', label: tr('Heat Map'), active: showHeat, onToggle: () => setShowHeat((v) => !v) },
	];

	return (
		<div className="eemts-ui-menu-anchor eemts-gis-layers-anchor" ref={menu.anchorRef}>
			<button {...menu.triggerProps} type="button" className="eemts-gis-chip eemts-gis-layers-trigger">
				<Icon name="layers" className="eemts-icon-xs" />
				<span>{tr('Layers')}</span>
				<Icon name="chevronDown" className="eemts-icon-xs" />
			</button>

			<div
				{...menu.menuProps}
				role="group"
				aria-label={tr('Map layers and legend')}
				className={`eemts-ui-menu is-end eemts-gis-layers-menu${menu.open ? ' is-open' : ''}`}
			>
				<div className="eemts-gis-layers-heading">{tr('Map Layers')}</div>
				<div className="eemts-gis-layers-list">
					{toggles.map((item) => (
						<button
							key={item.id}
							type="button"
							className={`eemts-gis-layer-item${item.active ? ' is-active' : ''}`}
							aria-pressed={item.active}
							onClick={item.onToggle}
						>
							<span className="eemts-gis-layer-check" aria-hidden="true">
								{item.active ? <Icon name="check" className="eemts-icon-xs" /> : null}
							</span>
							<span>{item.label}</span>
						</button>
					))}
				</div>

				<div className="eemts-gis-layers-divider" />
				<div className="eemts-gis-layers-heading">{tr('Map Legend')}</div>
				<div className="eemts-gis-legend-grid">
					<div className="eemts-gis-legend-entry">
						<span className="eemts-gis-swatch" style={{ backgroundColor: 'var(--ee-muted-green-deep)' }} />
						<span>{tr('High Ministry Presence')}</span>
					</div>
					<div className="eemts-gis-legend-entry">
						<span className="eemts-gis-swatch" style={{ backgroundColor: 'var(--ee-blue)' }} />
						<span>{tr('Active Ministry')}</span>
					</div>
					<div className="eemts-gis-legend-entry">
						<span className="eemts-gis-swatch" style={{ backgroundColor: 'var(--ee-blue-tint)' }} />
						<span>{tr('No Activity Logged')}</span>
					</div>
					<div className="eemts-gis-legend-entry">
						<span className="eemts-gis-swatch" style={{ backgroundColor: 'var(--ee-blue)' }} />
						<span>{tr('Workshop GPS')}</span>
					</div>
					<div className="eemts-gis-legend-entry">
						<span className="eemts-gis-swatch" style={{ backgroundColor: 'var(--ee-muted-green-deep)' }} />
						<span>{tr('Church GPS')}</span>
					</div>
				</div>
			</div>
		</div>
	);
}

export function SaturationMapCard({
	forcedNation,
	compact = false,
	collapsed = false,
	onToggleCollapse,
	fetchGeoJson,
}: {
	forcedNation?: string;
	compact?: boolean;
	collapsed?: boolean;
	onToggleCollapse?: () => void;
	fetchGeoJson?: GeoJsonFetcher;
}) {
	const svgUid = useId().replace(/[^a-zA-Z0-9]/g, '');
	const activeContinent = useLegacyState((s) => s.activeContinent);
	const activeRegion = useLegacyState((s) => s.activeRegion);
	const activeNation = useLegacyState((s) => s.activeNation);
	const activeYear = useLegacyState((s) => s.activeYear);
	const activeProgramId = useLegacyState((s) => s.activeProgramId);
	const ctx = useLegacyState((s) => s.context);

	const [data, setData] = useState<GisMapResponse | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');

	const [worldTopo, setWorldTopo] = useState<TopoTopology | null>(null);
	const [worldTopoLoading, setWorldTopoLoading] = useState(false);
	const [worldTopoError, setWorldTopoError] = useState('');

	const [admin1Topo, setAdmin1Topo] = useState<TopoTopology | null>(null);
	const [admin1Loading, setAdmin1Loading] = useState(false);

	const [continent, setContinent] = useState('ALL');
	const [zoomFactor, setZoomFactor] = useState(1);
	const [showBorders, setShowBorders] = useState(true);
	const [showZones, setShowZones] = useState(true);
	const [showWorkshops, setShowWorkshops] = useState(true);
	const [showChurches, setShowChurches] = useState(true);
	const [showArcs, setShowArcs] = useState(true);
	const [showHeat, setShowHeat] = useState(false);
	const [expanded, setExpanded] = useState(false);
	const [hoverLabel, setHoverLabel] = useState('');

	const [selected, setSelected] = useState<GisNationEntry | null>(null);
	const [selectedZone, setSelectedZone] = useState<GisZoneEntry | null>(null);
	const [selectedSpot, setSelectedSpot] = useState<ClusteredPin | null>(null);

	const queryNation = forcedNation ? forcedNation : activeNation && activeNation !== 'ALL_REGION' ? activeNation : '';
	const queryRegion = !queryNation && activeRegion && activeRegion !== 'ALL_CONTINENT' ? activeRegion : '';
	const queryContinent = !queryNation && !queryRegion && activeContinent && activeContinent !== 'ALL_GLOBAL' ? activeContinent : '';
	const scopeKey = `${queryNation}|${queryRegion}|${queryContinent}|${activeYear}|${activeProgramId ?? ''}`;
	const prevScopeKeyRef = useRef<string>(scopeKey);
	const mountedRef = useRef(true);

	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
		};
	}, []);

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
			const res = await apiFetch<Partial<GisMapResponse>>(`/v2/gis/saturation${qs ? `?${qs}` : ''}`);
			if (!mountedRef.current) return;
			const nations = Array.isArray(res?.nations) ? res.nations : [];
			const zones = Array.isArray(res?.zones) ? res.zones : [];
			const pins = Array.isArray(res?.pins) ? res.pins : [];
			const normalized: GisMapResponse = {
				success: Boolean(res?.success),
				scope: res?.scope,
				nations,
				zones,
				pins,
				coverage: res?.coverage,
			};
			const scopeChanged = prevScopeKeyRef.current !== scopeKey;
			prevScopeKeyRef.current = scopeKey;

			setData(normalized);
			setSelected((prev) => {
				if (!nations.length) return null;
				if (!scopeChanged && prev) {
					const updated = nations.find((n) => n.nation === prev.nation);
					if (updated) return updated;
				}
				return pickDefaultNation(nations);
			});
			setSelectedZone(() => {
				if (!zones.length) return null;
				const topZone = [...zones].sort(
					(a, b) =>
						b.activeChurches - a.activeChurches ||
						b.completedWorkshops - a.completedWorkshops ||
						b.traineesEquipped - a.traineesEquipped ||
						a.name.localeCompare(b.name),
				)[0];
				return topZone ?? null;
			});
			setSelectedSpot(null);
			setZoomFactor(1);
		} catch (e) {
			if (!mountedRef.current) return;
			setError(e instanceof Error ? e.message : 'Unable to load ministry map.');
		} finally {
			if (mountedRef.current) setLoading(false);
		}
	}, [queryNation, queryRegion, queryContinent, activeYear, activeProgramId, scopeKey]);

	useEffect(() => {
		void load();
	}, [load]);

	const loadWorldGeo = useCallback(async () => {
		setWorldTopoLoading(true);
		setWorldTopoError('');
		try {
			const topo = await loadWorldCountriesTopo(fetchGeoJson);
			if (!mountedRef.current) return;
			setWorldTopo(topo);
		} catch (e) {
			if (!mountedRef.current) return;
			setWorldTopoError(e instanceof Error ? e.message : 'Unable to load map geometry.');
		} finally {
			if (mountedRef.current) setWorldTopoLoading(false);
		}
	}, [fetchGeoJson]);

	useEffect(() => {
		if (collapsed) return;
		if (worldTopo) return;
		void loadWorldGeo();
	}, [collapsed, worldTopo, loadWorldGeo]);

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
		if (continent !== 'ALL' && isMultiNationOverview) {
			const allowed = new Set(activePreset.matchContinents.map((m) => m.toLowerCase()));
			if (allowed.size > 0) {
				return list.filter((n) => allowed.has((n.continent || '').trim().toLowerCase()));
			}
		}
		return list;
	}, [data, continent, activePreset, isMultiNationOverview]);

	// Re-evaluate nation selection whenever visibleNations changes so stale selections never linger.
	useEffect(() => {
		if (visibleNations.length === 0) {
			setSelected(null);
			setSelectedSpot(null);
			return;
		}
		setSelected((prev) => {
			if (prev && visibleNations.some((n) => n.nation === prev.nation)) {
				return prev;
			}
			return pickDefaultNation(visibleNations);
		});
	}, [visibleNations]);

	const primaryNation = selected ?? visibleNations[0] ?? null;

	const activeNationIso2 = useMemo(() => {
		const raw = data?.scope?.iso2 || primaryNation?.iso2 || '';
		if (raw && /^[A-Za-z]{2}$/.test(raw.trim())) return raw.trim().toUpperCase();
		const nName = data?.scope?.nation || primaryNation?.nation || queryNation;
		if (nName && typeof window !== 'undefined' && typeof window.EEMTS_UI?.getNationIso2 === 'function') {
			const fromUi = window.EEMTS_UI.getNationIso2(nName);
			if (fromUi && /^[A-Za-z]{2}$/.test(fromUi.trim())) return fromUi.trim().toUpperCase();
		}
		return '';
	}, [data, primaryNation, queryNation]);

	// Lazy-load Admin-1 sub-national TopoJSON when in Nation scope.
	useEffect(() => {
		if (collapsed || !isNationView || !activeNationIso2) {
			setAdmin1Topo(null);
			setAdmin1Loading(false);
			return;
		}
		let cancelled = false;
		setAdmin1Loading(true);
		loadAdmin1Topo(activeNationIso2, fetchGeoJson)
			.then((topo) => {
				if (!cancelled) setAdmin1Topo(topo);
			})
			.catch(() => {
				if (!cancelled) setAdmin1Topo(null);
			})
			.finally(() => {
				if (!cancelled) setAdmin1Loading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [collapsed, isNationView, activeNationIso2, fetchGeoJson]);

	const visiblePins = useMemo(() => {
		const allPins = data?.pins ?? [];
		const nationSet = new Set(visibleNations.map((n) => n.nation.trim().toLowerCase()));
		return allPins.filter((pin) => {
			if (pin.kind === 'workshop' && !showWorkshops) return false;
			if (pin.kind === 'church' && !showChurches) return false;
			if (continent !== 'ALL' && isMultiNationOverview) {
				if (nationSet.size > 0) return nationSet.has((pin.nation || '').trim().toLowerCase());
			}
			return true;
		});
	}, [data, continent, isMultiNationOverview, visibleNations, showWorkshops, showChurches]);

	const worldFeatures: ProjectedWorldFeature[] = useMemo(() => {
		if (!worldTopo) return [];
		return projectWorldTopology(worldTopo, 'countries');
	}, [worldTopo]);

	// Map each world feature to its matching visible nation (and vice versa).
	const { featureByNationName, nationByFeatureIdx } = useMemo(() => {
		const byNation = new Map<string, ProjectedWorldFeature>();
		const byFeature = new Map<number, GisNationEntry>();
		if (worldFeatures.length === 0) return { featureByNationName: byNation, nationByFeatureIdx: byFeature };
		const idxMap = new Map<ProjectedWorldFeature, number>();
		worldFeatures.forEach((f, idx) => idxMap.set(f, idx));

		for (const nat of visibleNations) {
			const match = matchWorldFeature(nat, worldFeatures);
			if (match) {
				byNation.set(nat.nation, match);
				const fIdx = idxMap.get(match);
				if (fIdx !== undefined) byFeature.set(fIdx, nat);
			}
		}
		return { featureByNationName: byNation, nationByFeatureIdx: byFeature };
	}, [worldFeatures, visibleNations]);

	// In Nation view, build dynamic Admin-1 (or national border fallback) projection.
	const regionProjection: RegionProjectionResult | null = useMemo(() => {
		if (!isNationView) return null;
		let rawFeatures: DecodedFeature[] = [];
		if (admin1Topo) {
			rawFeatures = decodeTopoObject(admin1Topo, 'regions');
		}
		if (rawFeatures.length === 0 && worldTopo && primaryNation) {
			const worldDecoded = decodeTopoObject(worldTopo, 'countries');
			const isoUpper = activeNationIso2.toUpperCase();
			const normTarget = primaryNation.nation.trim().toLowerCase();
			const matched =
				worldDecoded.find((f) => isoUpper && f.iso2.toUpperCase() === isoUpper) ??
				worldDecoded.find((f) => f.name.trim().toLowerCase() === normTarget);
			if (matched) rawFeatures = [matched];
		}
		if (rawFeatures.length === 0) return null;

		const extraPoints: Array<{ lat: number; lon: number }> = [];
		for (const p of visiblePins) {
			extraPoints.push({ lat: p.latitude, lon: p.longitude });
		}
		return projectRegionFeatures(rawFeatures, { width: 1000, height: 500, padding: 28, extraPoints });
	}, [isNationView, admin1Topo, worldTopo, primaryNation, activeNationIso2, visiblePins]);

	const zones = useMemo(() => data?.zones ?? [], [data]);

	// Match EEMTS Zones to Admin-1 projected features.
	const { zoneByRegionIdx, matchedZoneIds } = useMemo(() => {
		const byRegion = new Map<number, GisZoneEntry>();
		const matchedIds = new Set<number>();
		if (!regionProjection || !admin1Topo || zones.length === 0) {
			return { zoneByRegionIdx: byRegion, matchedZoneIds: matchedIds };
		}
		const regIdxMap = new Map<typeof regionProjection.features[number], number>();
		regionProjection.features.forEach((rf, i) => regIdxMap.set(rf, i));

		for (const z of zones) {
			const hit = matchZoneToRegionFeature(z, regionProjection.features);
			if (hit) {
				const rIdx = regIdxMap.get(hit);
				if (rIdx !== undefined && !byRegion.has(rIdx)) {
					byRegion.set(rIdx, z);
					matchedIds.add(z.zoneId);
				}
			}
		}
		return { zoneByRegionIdx: byRegion, matchedZoneIds: matchedIds };
	}, [regionProjection, admin1Topo, zones]);

	const getNationCenter = useCallback(
		(nat: GisNationEntry): { x: number; y: number } => {
			if (isNationView && regionProjection && primaryNation?.nation === nat.nation) {
				const firstFeat = regionProjection.features[0];
				if (firstFeat) return { x: 500, y: 250 };
			}
			const feat = featureByNationName.get(nat.nation);
			if (feat) return { x: feat.centroid[0], y: feat.centroid[1] };
			return getNationCoords(nat.iso2, nat.continent);
		},
		[isNationView, regionProjection, primaryNation, featureByNationName],
	);

	const targetViewBox = useMemo(() => {
		if (isNationView && regionProjection) {
			return zoomViewBox(parseViewBox(GLOBAL_VIEWBOX), zoomFactor);
		}
		const base = computeJurisdictionViewBox(resolvedScopeLevel, visibleNations, visiblePins, continent);
		return zoomViewBox(base, zoomFactor);
	}, [isNationView, regionProjection, resolvedScopeLevel, visibleNations, visiblePins, continent, zoomFactor]);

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
		const duration = 340;
		const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
		const step = (now: number) => {
			if (!mountedRef.current) return;
			const elapsed = Math.min(1, Math.max(0, (now - t0) / duration));
			if (elapsed >= 1) {
				setAnimRect(end);
				return;
			}
			const ease = 1 - Math.pow(1 - elapsed, 3);
			const next: ViewBoxRect = {
				x: start.x + (end.x - start.x) * ease,
				y: start.y + (end.y - start.y) * ease,
				w: start.w + (end.w - start.w) * ease,
				h: start.h + (end.h - start.h) * ease,
			};
			setAnimRect(next);
			rafId = window.requestAnimationFrame(step);
		};
		rafId = window.requestAnimationFrame(step);
		return () => window.cancelAnimationFrame(rafId);
	}, [targetViewBox]);

	const scaleFactor = Math.max(0.16, Math.min(1, animRect.w / 1000));
	const pinProjector = isNationView && regionProjection ? regionProjection.projectLatLng : undefined;
	const clusters = useMemo(
		() => clusterMapPins(visiblePins, animRect.w, pinProjector),
		[visiblePins, animRect.w, pinProjector],
	);
	const coverage = data?.coverage;
	const showAllPins = showWorkshops || showChurches;

	const scopeLabel = data?.scope?.label || selected?.nation || queryRegion || queryContinent || '';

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

	const zoneCoordsMap = useMemo(() => {
		const map = new Map<number, { x: number; y: number }>();
		if (!isNationView || !primaryNation || zones.length === 0) return map;
		const natPt = getNationCenter(primaryNation);
		zones.forEach((z, idx) => {
			const matchedRegion = regionProjection
				? Array.from(zoneByRegionIdx.entries()).find(([, val]) => val.zoneId === z.zoneId)?.[0]
				: undefined;
			if (matchedRegion !== undefined && regionProjection?.features[matchedRegion]) {
				const c = regionProjection.features[matchedRegion]!.centroid;
				map.set(z.zoneId, { x: c[0], y: c[1] });
				return;
			}
			const spread = regionProjection ? 110 : 9.5;
			map.set(
				z.zoneId,
				getZoneCoords(z, natPt, idx, zones.length, spread, regionProjection?.projectLatLng),
			);
		});
		return map;
	}, [isNationView, primaryNation, zones, getNationCenter, regionProjection, zoneByRegionIdx]);

	const networkArcs = useMemo(() => {
		if (!showArcs) return [];
		const arcs: Array<{ id: string; x1: number; y1: number; cx: number; cy: number; x2: number; y2: number }> = [];
		if (isNationView && primaryNation && zones.length > 1) {
			const natPt = getNationCenter(primaryNation);
			zones.slice(0, 8).forEach((z) => {
				const zPt = zoneCoordsMap.get(z.zoneId) ?? natPt;
				const mx = (natPt.x + zPt.x) / 2;
				const my = (natPt.y + zPt.y) / 2 - Math.max(4, 14 * scaleFactor);
				arcs.push({ id: `arc-z-${z.zoneId}`, x1: natPt.x, y1: natPt.y, cx: mx, cy: my, x2: zPt.x, y2: zPt.y });
			});
			return arcs;
		}
		const ranked = [...visibleNations]
			.filter((n) => hasMinistryPresence(n))
			.sort(
				(a, b) =>
					b.activeChurches - a.activeChurches ||
					b.completedWorkshops - a.completedWorkshops ||
					b.traineesEquipped - a.traineesEquipped,
			);
		if (ranked.length < 2) return [];
		const anchor = getNationCenter(ranked[0]!);
		ranked.slice(1, 7).forEach((target) => {
			const tp = getNationCenter(target);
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
	}, [showArcs, isNationView, primaryNation, zones, zoneCoordsMap, visibleNations, scaleFactor, getNationCenter]);

	// Fallback nations (microstates not in 110m, or active nations if worldTopo failed to load).
	const fallbackNationBeacons = useMemo(() => {
		if (isNationView) return [];
		if (worldFeatures.length > 0) {
			return visibleNations.filter((n) => !featureByNationName.has(n.nation));
		}
		if (visibleNations.length > 12) {
			return visibleNations.filter((n) => hasMinistryPresence(n) || selected?.nation === n.nation);
		}
		return visibleNations;
	}, [isNationView, worldFeatures.length, visibleNations, featureByNationName, selected]);

	const handleClusterClick = (cl: ClusteredPin) => {
		setSelectedSpot(cl);
		if (cl.count > 1 && zoomFactor < 3) {
			setZoomFactor((z) => Math.min(4, Number((z * 1.5).toFixed(2))));
		}
	};

	const nationSummary = (nat: GisNationEntry): string =>
		`${nat.nation}: ${nat.activeChurches.toLocaleString()} ${tr('Active Churches')}, ${nat.completedWorkshops.toLocaleString()} ${tr('Completed Workshops')}`;

	const zoneSummary = (z: GisZoneEntry): string =>
		`${z.name}: ${z.activeChurches.toLocaleString()} ${tr('Active Churches')}, ${z.completedWorkshops.toLocaleString()} ${tr('Completed Workshops')}`;

	const renderMapCanvas = (isModalView: boolean) => {
		const isGeoPending = (worldTopoLoading && worldFeatures.length === 0) || (isNationView && admin1Loading && !regionProjection);
		return (
			<div className={`eemts-gis-canvas-wrap tw-flex-1 tw-h-full${isModalView ? ' is-expanded' : ''}`}>
				{hoverLabel ? (
					<div className="eemts-gis-hover-tip" aria-live="polite">
						{hoverLabel}
					</div>
				) : null}

				{worldTopoError && worldFeatures.length === 0 ? (
					<div className="eemts-gis-geo-alert">
						<Alert tone="warning" className="tw-mb-0 tw-flex tw-items-center tw-justify-between tw-gap-2 tw-py-2 tw-px-3">
							<span className="eemts-ui-small">{tr('Offline or map borders unavailable. Showing active field markers.')}</span>
							<Button variant="outline" size="sm" onClick={() => void loadWorldGeo()}>
								{tr('Retry')}
							</Button>
						</Alert>
					</div>
				) : null}

				{isGeoPending ? (
					<div className="eemts-ui-skeleton eemts-gis-svg-skeleton" role="status" aria-label={tr('Loading map geometry')} />
				) : (
					<svg
						viewBox={formatViewBox(animRect)}
						className="eemts-gis-svg"
						role="img"
						aria-label={isNationView ? `${tr('National Ministry Map')}: ${scopeLabel}` : tr('Global Ministry Map')}
					>
						<defs>
							<radialGradient id={`${svgUid}-heat-blue`} cx="50%" cy="50%" r="50%">
								<stop offset="0%" stopColor="var(--ee-blue)" stopOpacity="0.38" />
								<stop offset="60%" stopColor="var(--ee-light-blue)" stopOpacity="0.14" />
								<stop offset="100%" stopColor="var(--ee-light-blue)" stopOpacity="0" />
							</radialGradient>
							<radialGradient id={`${svgUid}-heat-green`} cx="50%" cy="50%" r="50%">
								<stop offset="0%" stopColor="var(--ee-muted-green-deep)" stopOpacity="0.4" />
								<stop offset="60%" stopColor="var(--ee-light-blue)" stopOpacity="0.14" />
								<stop offset="100%" stopColor="var(--ee-light-blue)" stopOpacity="0" />
							</radialGradient>
						</defs>

						{/* Layer 1: Graticule Grid & Equator (World / Region view) */}
						{!isNationView || !regionProjection ? (
							<g className="eemts-gis-layer" opacity={0.45} aria-hidden="true">
								{graticule.vLines.map((vx) => (
									<line
										key={`gv-${vx}`}
										x1={vx}
										y1={0}
										x2={vx}
										y2={500}
										stroke="var(--ee-border)"
										strokeWidth={0.65 * scaleFactor}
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
										strokeWidth={0.65 * scaleFactor}
									/>
								))}
								<line
									x1={0}
									y1={250}
									x2={1000}
									y2={250}
									stroke="var(--ee-light-blue)"
									strokeOpacity={0.35}
									strokeWidth={0.85 * scaleFactor}
									strokeDasharray={`${4 * scaleFactor} ${4 * scaleFactor}`}
								/>
							</g>
						) : null}

						{/* Layer 2A: Nation / Admin-1 Choropleth Polygons (National View) */}
						{showBorders && isNationView && regionProjection ? (
							<g className="eemts-gis-layer">
								{regionProjection.features.map((rf, idx) => {
									const matchedZone = zoneByRegionIdx.get(idx);
									const isZSel = Boolean(matchedZone && selectedZone?.zoneId === matchedZone.zoneId);

									if (matchedZone && showZones) {
										const zSummary = zoneSummary(matchedZone);
										return (
											<path
												key={`adm1-${rf.iso3166_2 || rf.code || rf.name}-${idx}`}
												d={rf.path}
												fillRule="evenodd"
												className={`eemts-gis-region is-interactive${isZSel ? ' is-selected' : ''}`}
												fill={ministryFill(matchedZone)}
												fillOpacity={ministryOpacity(matchedZone, isZSel)}
												strokeWidth={(isZSel ? 2.1 : 1.0) * scaleFactor}
												tabIndex={0}
												role="button"
												aria-label={zSummary}
												onClick={() => {
													setSelectedZone(matchedZone);
													setSelectedSpot(null);
												}}
												onMouseEnter={() => setHoverLabel(zSummary)}
												onMouseLeave={() => setHoverLabel('')}
												onKeyDown={(e) => {
													if (e.key === 'Enter' || e.key === ' ') {
														e.preventDefault();
														setSelectedZone(matchedZone);
														setSelectedSpot(null);
													}
												}}
											>
												<title>{zSummary}</title>
											</path>
										);
									}

									return (
										<path
											key={`adm1-bg-${rf.iso3166_2 || rf.code || rf.name}-${idx}`}
											d={rf.path}
											fillRule="evenodd"
											className="eemts-gis-region is-passive"
											fill="var(--ee-surface)"
											fillOpacity={0.88}
											strokeWidth={0.9 * scaleFactor}
										>
											{rf.name ? <title>{rf.name}</title> : null}
										</path>
									);
								})}
							</g>
						) : null}

						{/* Layer 2B: World Country Choropleth Polygons */}
						{showBorders && !isNationView && worldFeatures.length > 0 ? (
							<g className="eemts-gis-layer">
								{worldFeatures.map((wf, idx) => {
									const nat = nationByFeatureIdx.get(idx);
									if (!nat) {
										return (
											<path
												key={`country-bg-${wf.iso2 || wf.name}-${idx}`}
												d={wf.path}
												fillRule="evenodd"
												className="eemts-gis-country is-passive"
												fill="var(--ee-surface)"
												fillOpacity={continent === 'ALL' ? 0.72 : 0.45}
												strokeWidth={0.75 * scaleFactor}
											>
												{wf.name ? <title>{wf.name}</title> : null}
											</path>
										);
									}

									const isSel = selected?.nation === nat.nation && !selectedZone;
									const nSummary = nationSummary(nat);

									return (
										<path
											key={`country-${nat.nationId}-${wf.iso2 || idx}`}
											d={wf.path}
											fillRule="evenodd"
											className={`eemts-gis-country is-interactive${isSel ? ' is-selected' : ''}`}
											fill={ministryFill(nat)}
											fillOpacity={ministryOpacity(nat, isSel)}
											strokeWidth={(isSel ? 1.9 : 0.85) * scaleFactor}
											tabIndex={0}
											role="button"
											aria-label={nSummary}
											onClick={() => {
												setSelected(nat);
												setSelectedZone(null);
												setSelectedSpot(null);
											}}
											onMouseEnter={() => setHoverLabel(nSummary)}
											onMouseLeave={() => setHoverLabel('')}
											onKeyDown={(e) => {
												if (e.key === 'Enter' || e.key === ' ') {
													e.preventDefault();
													setSelected(nat);
													setSelectedZone(null);
													setSelectedSpot(null);
												}
											}}
										>
											<title>{nSummary}</title>
										</path>
									);
								})}
							</g>
						) : null}

						{/* Layer 3: Optional Activity Heat Plumes */}
						{showHeat ? (
							<g className="eemts-gis-layer" aria-hidden="true">
								{visibleNations
									.filter((n) => hasMinistryPresence(n))
									.map((nat) => {
										const pt = getNationCenter(nat);
										const weight = Math.min(4, Math.floor((nat.activeChurches + nat.completedWorkshops) / 5) + 1);
										const hr = (16 + weight * 6) * Math.max(0.45, scaleFactor);
										const gradId =
											nat.activeChurches >= 10 || nat.completedWorkshops >= 10
												? `${svgUid}-heat-green`
												: `${svgUid}-heat-blue`;
										return <circle key={`heat-${nat.nationId}`} cx={pt.x} cy={pt.y} r={hr} fill={`url(#${gradId})`} />;
									})}
								{clusters.map((cl) => (
									<circle
										key={`heat-cl-${cl.id}`}
										cx={cl.x}
										cy={cl.y}
										r={(9 + Math.min(12, cl.count * 2)) * scaleFactor}
										fill={`url(#${svgUid}-heat-green)`}
									/>
								))}
							</g>
						) : null}

						{/* Layer 4: Hub-and-Spoke Network Arcs */}
						{showArcs && networkArcs.length > 0 ? (
							<g className="eemts-gis-layer" aria-hidden="true">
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

						{/* Layer 5A: Selected Nation Highlight Ring */}
						{!isNationView && worldFeatures.length > 0 && selected && !selectedZone && featureByNationName.has(selected.nation) ? (() => {
							const pt = getNationCenter(selected);
							const r = 4.2 * Math.max(0.35, scaleFactor);
							return (
								<g className="eemts-gis-layer" aria-hidden="true" style={{ pointerEvents: 'none' }}>
									<circle
										cx={pt.x}
										cy={pt.y}
										r={r + 2.8 * Math.max(0.35, scaleFactor)}
										fill="none"
										stroke="var(--ee-blue)"
										strokeWidth={1.5 * Math.max(0.35, scaleFactor)}
									/>
									<circle
										cx={pt.x}
										cy={pt.y}
										r={r}
										fill={ministryFill(selected)}
										stroke="var(--ee-surface)"
										strokeWidth={1.3 * Math.max(0.35, scaleFactor)}
									/>
								</g>
							);
						})() : null}

						{/* Layer 5B: Fallback Beacons for microstates / offline geometry */}
						{fallbackNationBeacons.length > 0 ? (
							<g className="eemts-gis-layer">
								{fallbackNationBeacons.map((nat) => {
									const pt = getNationCoords(nat.iso2, nat.continent);
									const isSel = selected?.nation === nat.nation && !selectedZone;
									const presenceBoost = hasMinistryPresence(nat)
										? Math.min(4, Math.ceil((nat.activeChurches + nat.completedWorkshops) / 4))
										: 0;
									const baseR = (4.5 + presenceBoost * 1.1) * Math.max(0.38, scaleFactor);
									const ringR = baseR + 2.8 * Math.max(0.38, scaleFactor);
									const nSummary = nationSummary(nat);
									return (
										<g
											key={`fb-nat-${nat.nationId}`}
											className="eemts-gis-node"
											tabIndex={0}
											role="button"
											aria-label={nSummary}
											onClick={() => {
												setSelected(nat);
												setSelectedZone(null);
												setSelectedSpot(null);
											}}
											onMouseEnter={() => setHoverLabel(nSummary)}
											onMouseLeave={() => setHoverLabel('')}
											onKeyDown={(e) => {
												if (e.key === 'Enter' || e.key === ' ') {
													e.preventDefault();
													setSelected(nat);
													setSelectedZone(null);
													setSelectedSpot(null);
												}
											}}
										>
											<circle cx={pt.x} cy={pt.y} r={Math.max(10 * scaleFactor, ringR + 4)} fill="transparent" />
											{isSel ? (
												<circle
													cx={pt.x}
													cy={pt.y}
													r={ringR}
													fill="none"
													stroke="var(--ee-blue)"
													strokeWidth={1.5 * Math.max(0.38, scaleFactor)}
												/>
											) : null}
											<circle
												cx={pt.x}
												cy={pt.y}
												r={baseR}
												fill={ministryFill(nat)}
												stroke="var(--ee-surface)"
												strokeWidth={1.3 * Math.max(0.38, scaleFactor)}
											/>
										</g>
									);
								})}
							</g>
						) : null}

						{/* Layer 5C: Sub-National Zone Beacons (for Zones lacking Admin-1 polygons) */}
						{isNationView && showZones && zones.length > 0 ? (
							<g className="eemts-gis-layer">
								{zones
									.filter((z) => !matchedZoneIds.has(z.zoneId))
									.map((z) => {
										const zPt = zoneCoordsMap.get(z.zoneId) ?? { x: 500, y: 250 };
										const zSel = selectedZone?.zoneId === z.zoneId;
										const mult = regionProjection ? scaleFactor * 2.2 : Math.max(0.35, scaleFactor * 1.4);
										const presenceBoost = hasMinistryPresence(z)
											? Math.min(3, Math.ceil((z.activeChurches + z.completedWorkshops) / 3))
											: 0;
										const zr = (3.8 + presenceBoost * 0.8) * mult;
										const zSummary = zoneSummary(z);
										return (
											<g
												key={`zone-${z.zoneId}`}
												className="eemts-gis-node"
												tabIndex={0}
												role="button"
												aria-label={zSummary}
												onClick={() => {
													setSelectedZone(z);
													setSelectedSpot(null);
												}}
												onMouseEnter={() => setHoverLabel(zSummary)}
												onMouseLeave={() => setHoverLabel('')}
												onKeyDown={(e) => {
													if (e.key === 'Enter' || e.key === ' ') {
														e.preventDefault();
														setSelectedZone(z);
														setSelectedSpot(null);
													}
												}}
											>
												<circle cx={zPt.x} cy={zPt.y} r={Math.max(8 * mult, zr + 4)} fill="transparent" />
												{zSel ? (
													<circle
														cx={zPt.x}
														cy={zPt.y}
														r={zr + 2.4 * mult}
														fill="none"
														stroke="var(--ee-blue)"
														strokeWidth={1.4 * mult}
													/>
												) : null}
												<circle
													cx={zPt.x}
													cy={zPt.y}
													r={zr}
													fill={ministryFill(z)}
													stroke="var(--ee-surface)"
													strokeWidth={1.2 * mult}
												/>
												<text
													x={zPt.x}
													y={zPt.y + zr + 6 * mult}
													textAnchor="middle"
													fill="var(--ee-text)"
													fontSize={7.5 * mult}
													fontWeight="600"
												>
													{z.name}
												</text>
											</g>
										);
									})}
							</g>
						) : null}

						{/* Layer 6: Interactive Clustered GPS Spots (Workshops & Churches) */}
						{showAllPins ? (
							<g className="eemts-gis-layer">
								{clusters.map((cl) => {
									const pScale = regionProjection ? Math.max(0.85, scaleFactor * 1.45) : Math.max(0.35, scaleFactor * 1.25);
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
									const dotR = 3.2 * pScale;
									return (
										<g
											key={cl.id}
											className="eemts-gis-node"
											tabIndex={0}
											role="button"
											aria-label={spotLabel}
											onClick={() => setSelectedSpot(cl)}
											onMouseEnter={() => setHoverLabel(spotLabel)}
											onMouseLeave={() => setHoverLabel('')}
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
				)}

				{/* Corner Zoom Overlay (+, -, Reset) on the map canvas */}
				<div className="eemts-gis-zoom-overlay" role="group" aria-label={tr('Map zoom controls')}>
					<button
						type="button"
						className="eemts-gis-zoom-btn"
						aria-label={tr('Zoom in map')}
						onClick={() => setZoomFactor((z) => Math.min(4, Number((z * 1.35).toFixed(2))))}
					>
						<Icon name="plus" className="eemts-icon-xs" />
					</button>
					<button
						type="button"
						className="eemts-gis-zoom-btn"
						aria-label={tr('Zoom out map')}
						onClick={() => setZoomFactor((z) => Math.max(1, Number((z / 1.35).toFixed(2))))}
					>
						<span aria-hidden="true">−</span>
					</button>
					{zoomFactor > 1 ? (
						<button
							type="button"
							className="eemts-gis-zoom-btn"
							aria-label={tr('Reset map zoom')}
							onClick={() => setZoomFactor(1)}
						>
							<Icon name="rotateCcw" className="eemts-icon-xs" />
						</button>
					) : null}
				</div>
			</div>
		);
	};

	const renderInspector = () => {
		const mappedRecords = (coverage?.geocodedWorkshops ?? 0) + (coverage?.geocodedChurches ?? 0);
		const totalRecords = (coverage?.totalWorkshops ?? 0) + (coverage?.totalChurches ?? 0);

		return (
			<div className="tw-flex tw-flex-col tw-gap-3 tw-h-full tw-flex-1">
				{selectedSpot ? (
					<div className="eemts-profile-card tw-p-4 tw-flex-1 tw-flex tw-flex-col tw-justify-between">
						<div>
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
					</div>
				) : selectedZone ? (
					<div className="eemts-profile-card tw-p-4 tw-flex-1 tw-flex tw-flex-col tw-justify-between">
						<div>
							<div className="tw-flex tw-justify-between tw-items-start tw-gap-2 tw-mb-3">
								<div>
									<div className="tw-font-semibold tw-text-eemts-text">{selectedZone.name}</div>
									<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('Ministry Zone')}</div>
								</div>
								<button type="button" className="eemts-gis-chip" onClick={() => setSelectedZone(null)}>
									{tr('Nation Overview')}
								</button>
							</div>
							<dl className="tw-grid tw-grid-cols-2 tw-gap-2 tw-mt-3 tw-mb-0">
								<div>
									<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Active Churches')}</dt>
									<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selectedZone.activeChurches.toLocaleString()}</dd>
								</div>
								<div>
									<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Completed Workshops')}</dt>
									<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selectedZone.completedWorkshops.toLocaleString()}</dd>
								</div>
								<div>
									<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Leaders Trained')}</dt>
									<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selectedZone.traineesEquipped.toLocaleString()}</dd>
								</div>
								<div>
									<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Graduated')}</dt>
									<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selectedZone.graduatedCount.toLocaleString()}</dd>
								</div>
							</dl>
						</div>
					</div>
				) : selected ? (
					<div className="eemts-profile-card tw-p-4 tw-flex-1 tw-flex tw-flex-col tw-justify-between">
						<div>
							<div className="tw-flex tw-justify-between tw-items-start tw-gap-2 tw-mb-3">
								<div>
									<div className="tw-font-semibold tw-text-eemts-text">{selected.nation}</div>
									<div className="eemts-ui-small tw-text-eemts-muted-text">
										{selected.regionName || selected.continent}
									</div>
								</div>
								{selected.continent ? <span className="eemts-soft-badge">{selected.continent}</span> : null}
							</div>

							<dl className="tw-grid tw-grid-cols-2 tw-gap-2 tw-mb-3">
								<div>
									<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Active Churches')}</dt>
									<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selected.activeChurches.toLocaleString()}</dd>
								</div>
								<div>
									<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Completed Workshops')}</dt>
									<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selected.completedWorkshops.toLocaleString()}</dd>
								</div>
								<div>
									<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Leaders Trained')}</dt>
									<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selected.traineesEquipped.toLocaleString()}</dd>
								</div>
								<div>
									<dt className="eemts-ui-small tw-text-eemts-muted-text">{tr('Graduated')}</dt>
									<dd className="tw-font-semibold tw-text-eemts-text tw-m-0">{selected.graduatedCount.toLocaleString()}</dd>
								</div>
							</dl>
						</div>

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
										<span className="tw-text-eemts-muted-text">{`${z.activeChurches.toLocaleString()} ${tr('Churches')} · ${z.completedWorkshops.toLocaleString()} ${tr('Workshops')}`}</span>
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

	const renderToolbarRow = (isModalView: boolean) => (
		<div className="eemts-gis-toolbar-row">
			<div className="eemts-gis-filter-strip">
				{isMultiNationOverview ? (
					<div className="eemts-gis-tablist" role="tablist" aria-label={tr('Map region')}>
						{CONTINENT_PRESETS.map((p) => (
							<button
								key={p.id}
								type="button"
								role="tab"
								aria-selected={continent === p.id}
								className={`eemts-gis-chip${continent === p.id ? ' is-active' : ''}`}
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
			</div>

			<div className="eemts-gis-toolbar-actions">
				<MapLayersPopover
					isNationView={isNationView}
					showBorders={showBorders}
					setShowBorders={setShowBorders}
					showZones={showZones}
					setShowZones={setShowZones}
					showWorkshops={showWorkshops}
					setShowWorkshops={setShowWorkshops}
					showChurches={showChurches}
					setShowChurches={setShowChurches}
					showArcs={showArcs}
					setShowArcs={setShowArcs}
					showHeat={showHeat}
					setShowHeat={setShowHeat}
				/>
				{!isModalView && data && data.nations.length > 0 ? (
					<button
						type="button"
						className="eemts-gis-chip"
						aria-label={tr('Expand Map')}
						onClick={() => setExpanded(true)}
					>
						<Icon name="arrowUpRight" className="eemts-icon-xs" />
						<span className="eemts-gis-hide-xs">{tr('Expand Map')}</span>
					</button>
				) : null}
			</div>
		</div>
	);

	const titleText = isNationView
		? tr('National Ministry Map')
		: resolvedScopeLevel === 'region'
			? tr('Regional Ministry Map')
			: resolvedScopeLevel === 'continent'
				? tr('Continental Ministry Map')
				: tr('Ministry Map');

	return (
		<section className="eemts-card eemts-gis-card tw-p-4 md:tw-p-6 tw-mb-6" aria-label={tr('Ministry Map')}>
			{/* Row 1: Compact Header (Title + Scope Pill when sub-global + Refresh/Collapse Controls) */}
			<div className="eemts-gis-header-row">
				<div className="eemts-gis-header-title">
					<h6 className="eemts-card-title tw-mb-0">{titleText}</h6>
					{resolvedScopeLevel !== 'global' && scopeLabel ? (
						<span className="eemts-soft-badge">{scopeLabel}</span>
					) : null}
				</div>
				<div className="eemts-gis-header-actions">
					<Button variant="outline" size="sm" onClick={() => void load()} disabled={loading} aria-label={tr('Refresh map data')}>
						<Icon name="refresh" className="eemts-icon-xs" />
						<span className="eemts-gis-hide-xs">{tr('Refresh')}</span>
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
					{/* Row 2: Continent Filter Strip + Layers Popover */}
					{renderToolbarRow(false)}

					{loading && !data ? (
						<div className="eemts-ui-skeleton tw-h-64 tw-w-full" role="status" aria-label={tr('Loading ministry map')} />
					) : error ? (
						<RecoveryPanel title={tr('Unable to load ministry map')} message={error} />
					) : !data || data.nations.length === 0 ? (
						<div className="tw-text-center tw-text-eemts-muted-text tw-py-8">
							{tr('No nations in the active jurisdiction filter.')}
						</div>
					) : (
						<div className="tw-grid tw-grid-cols-12 tw-gap-4 tw-items-stretch">
							<div className="tw-col-span-12 lg:tw-col-span-8 tw-flex tw-flex-col tw-h-full">{renderMapCanvas(false)}</div>
							<div className="tw-col-span-12 lg:tw-col-span-4 tw-flex tw-flex-col tw-h-full">{renderInspector()}</div>
						</div>
					)}
				</>
			)}

			<Modal
				open={expanded}
				onClose={() => setExpanded(false)}
				title={titleText}
				eyebrow={resolvedScopeLevel !== 'global' ? scopeLabel : undefined}
				size="xl"
			>
				{renderToolbarRow(true)}
				<div className="tw-grid tw-grid-cols-12 tw-gap-4 tw-items-stretch">
					<div className="tw-col-span-12 lg:tw-col-span-8 tw-flex tw-flex-col tw-h-full">{renderMapCanvas(true)}</div>
					<div className="tw-col-span-12 lg:tw-col-span-4 tw-flex tw-flex-col tw-h-full">{renderInspector()}</div>
				</div>
			</Modal>
		</section>
	);
}
