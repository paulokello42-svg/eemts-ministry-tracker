/**
 * Gamified Interactive GIS Saturation Map card (v6.12.0 Wave D, Item #7).
 * Offline-safe inline SVG continents + interactive tier tooltips & optional recorded GPS pins.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { tr } from '../../i18n';
import { apiFetch, getLegacy } from '../../legacy';
import { useLegacyState } from '../../useLegacyState';
import { Button } from '../../ui';
import { CONTINENT_PRESETS, WORLD_CONTINENT_PATHS, getNationCoords, projectLatLng } from './worldMapData';

export interface GisNationEntry {
	nationId: number;
	nation: string;
	iso2: string;
	continent: string;
	activeChurches: number;
	completedWorkshops: number;
	traineesEquipped: number;
	graduatedCount: number;
	tier: number;
	label: string;
	badge: string;
	points: number;
	nextTierPoints: number;
	progressPct: number;
}

export interface GisPinEntry {
	ref: string;
	kind: 'workshop' | 'church' | string;
	nation: string;
	label: string;
	status: string;
	latitude: number;
	longitude: number;
}

interface GisSaturationResponse {
	success?: boolean;
	nations: GisNationEntry[];
	pins: GisPinEntry[];
	tiers: Record<number, number>;
	xpTotal: number;
}

const TIER_META: Array<{ tier: number; label: string; fillVar: string }> = [
	{ tier: 0, label: 'Unreached', fillVar: 'var(--ee-border)' },
	{ tier: 1, label: 'Seeded', fillVar: 'var(--ee-light-blue)' },
	{ tier: 2, label: 'Growing', fillVar: 'var(--ee-info)' },
	{ tier: 3, label: 'Thriving', fillVar: 'var(--ee-success)' },
	{ tier: 4, label: 'Multiplying', fillVar: 'var(--ee-gold)' },
];

export function SaturationMapCard() {
	const activeNation = useLegacyState((s) => s.activeNation);
	const [data, setData] = useState<GisSaturationResponse | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');
	const [continent, setContinent] = useState('ALL');
	const [showPins, setShowPins] = useState(true);
	const [selected, setSelected] = useState<GisNationEntry | null>(null);

	const load = useCallback(async () => {
		setLoading(true);
		setError('');
		try {
			const q = activeNation && activeNation !== 'ALL_REGION' ? `?nation=${encodeURIComponent(activeNation)}` : '';
			const res = await apiFetch<Partial<GisSaturationResponse>>(`/v2/gis/saturation${q}`);
			const nations = Array.isArray(res?.nations) ? res.nations : [];
			const pins = Array.isArray(res?.pins) ? res.pins : [];
			const normalized: GisSaturationResponse = {
				success: Boolean(res?.success),
				nations,
				pins,
				tiers: res?.tiers ?? {},
				xpTotal: typeof res?.xpTotal === 'number' ? res.xpTotal : 0,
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
		} catch (e) {
			setError(e instanceof Error ? e.message : 'Unable to load saturation map.');
		} finally {
			setLoading(false);
		}
	}, [activeNation]);

	useEffect(() => {
		void load();
	}, [load]);

	const activePreset = useMemo(
		() => CONTINENT_PRESETS.find((c) => c.id === continent) ?? CONTINENT_PRESETS[0]!,
		[continent],
	);

	const visibleNations = useMemo(() => {
		const list = data?.nations ?? [];
		if (continent === 'ALL') return list;
		const allowed = new Set(activePreset.matchContinents.map((m) => m.toLowerCase()));
		if (allowed.size === 0) return list;
		return list.filter((n) => allowed.has((n.continent || '').trim().toLowerCase()));
	}, [data, continent, activePreset]);

	const visiblePins = useMemo(() => {
		const allPins = data?.pins ?? [];
		if (continent === 'ALL') return allPins;
		const nationSet = new Set(visibleNations.map((n) => n.nation.trim().toLowerCase()));
		return allPins.filter((pin) => nationSet.has((pin.nation || '').trim().toLowerCase()));
	}, [data, continent, visibleNations]);

	const tierFill = (tier: number): string => TIER_META[Math.max(0, Math.min(4, tier))]?.fillVar ?? 'var(--ee-border)';

	return (
		<div className="eemts-card tw-p-6 tw-mb-6">
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-start tw-gap-3 tw-mb-4">
				<div>
					<h6 className="eemts-card-title tw-mb-1 tw-inline-flex tw-items-center tw-gap-2">
						<Icon name="globe" className="eemts-icon-sm eemts-text-blue" />
						<span>{tr('Ministry Saturation Map & Gamified Progress')}</span>
					</h6>
					<div className="eemts-card-sub">
						{tr('Tap or hover any nation marker to inspect tier progress and GPS activity across EE jurisdictions.')}
					</div>
				</div>
				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
					{data ? (
						<span className="eemts-soft-badge tw-inline-flex tw-items-center tw-gap-1">
							<Icon name="star" className="eemts-icon-xs" />
							<span>{`${(data.xpTotal ?? 0).toLocaleString()} XP`}</span>
						</span>
					) : null}
					<button
						type="button"
						className={`eemts-ui-btn eemts-ui-btn-sm ${showPins ? 'eemts-btn-primary' : 'eemts-btn-outline'}`}
						onClick={() => setShowPins((v) => !v)}
					>
						<Icon name="mapPin" className="eemts-icon-xs" />
						<span>{showPins ? tr('Hide GPS Pins') : tr('Show GPS Pins')}</span>
					</button>
					<Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
						<Icon name="refresh" className="eemts-icon-xs" />
						<span>{tr('Refresh')}</span>
					</Button>
				</div>
			</div>

			{/* Continent zoom pills */}
			<div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-4" role="tablist" aria-label={tr('Map region')}>
				{CONTINENT_PRESETS.map((p) => (
					<button
						key={p.id}
						type="button"
						role="tab"
						aria-selected={continent === p.id}
						className={`eemts-ui-btn eemts-ui-btn-sm ${continent === p.id ? 'eemts-btn-primary' : 'eemts-btn-outline'}`}
						onClick={() => setContinent(p.id)}
					>
						{tr(p.label)}
					</button>
				))}
			</div>

			{loading && !data ? (
				<div className="eemts-ui-skeleton tw-h-64 tw-w-full" aria-busy="true" aria-label={tr('Loading saturation map')} />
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
					<div className="tw-col-span-12 lg:tw-col-span-8">
						<div className="eemts-gis-canvas-wrap">
							<svg
								viewBox={activePreset.viewBox}
								className="eemts-gis-svg"
								role="img"
								aria-label={tr('Global EE saturation vector map')}
							>
								{WORLD_CONTINENT_PATHS.map((cp) => (
									<path
										key={cp.id}
										d={cp.d}
										className="eemts-gis-continent"
										fill="var(--ee-surface-alt)"
										stroke="var(--ee-border)"
										strokeWidth={1.2}
									/>
								))}

								{visibleNations.map((nat) => {
									const pt = getNationCoords(nat.iso2, nat.continent);
									const isSel = selected?.nation === nat.nation;
									const radius = 5 + nat.tier * 2;
									return (
										<g
											key={nat.nationId}
											className="eemts-gis-node"
											tabIndex={0}
											role="button"
											aria-label={`${nat.nation}: ${nat.label} (${nat.points} XP)`}
											onClick={() => setSelected(nat)}
											onMouseEnter={() => setSelected(nat)}
											onKeyDown={(e) => {
												if (e.key === 'Enter' || e.key === ' ') {
													e.preventDefault();
													setSelected(nat);
												}
											}}
										>
											{isSel ? (
												<circle
													cx={pt.x}
													cy={pt.y}
													r={radius + 4}
													fill="none"
													stroke="var(--ee-blue)"
													strokeWidth={2}
												/>
											) : null}
											<circle
												cx={pt.x}
												cy={pt.y}
												r={radius}
												fill={tierFill(nat.tier)}
												stroke="var(--ee-surface)"
												strokeWidth={1.5}
											/>
										</g>
									);
								})}

								{showPins
									? visiblePins.map((pin) => {
											const pt = projectLatLng(pin.latitude, pin.longitude);
											return (
												<circle
													key={`${pin.kind}:${pin.ref}`}
													cx={pt.x}
													cy={pt.y}
													r={2.8}
													fill="var(--ee-crimson)"
													stroke="var(--ee-surface)"
													strokeWidth={0.8}
												>
													<title>{`${pin.label} (${pin.nation})`}</title>
												</circle>
											);
										})
									: null}
							</svg>
						</div>

						{/* Tier Legend */}
						<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-3 tw-mt-3">
							{TIER_META.map((tm) => (
								<span key={tm.tier} className="tw-inline-flex tw-items-center tw-gap-1 eemts-ui-small tw-text-eemts-muted-text">
									<span
										className="eemts-gis-swatch"
										style={{ backgroundColor: tm.fillVar }}
									/>
									<span>{`${tr(tm.label)} (${data.tiers?.[tm.tier] ?? 0})`}</span>
								</span>
							))}
						</div>
					</div>

					{/* Interactive Selected Nation Inspector */}
					<div className="tw-col-span-12 lg:tw-col-span-4">
						{selected ? (
							<div className="eemts-profile-card tw-p-4">
								<div className="tw-flex tw-justify-between tw-items-start tw-gap-2 tw-mb-2">
									<div>
										<div className="tw-font-semibold tw-text-eemts-text tw-text-lg">{selected.nation}</div>
										<div className="eemts-ui-small tw-text-eemts-muted-text">{tr(selected.badge)}</div>
									</div>
									<span className="eemts-soft-badge">{`${tr('Tier')} ${selected.tier}: ${tr(selected.label)}`}</span>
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

								<Button variant="outline" size="sm" className="tw-w-full" onClick={() => void getLegacy().actions.drillNation(selected.nation)}>
									<span>{tr('Focus Nation Scope')}</span>
									<Icon name="arrowUpRight" className="eemts-icon-xs" />
								</Button>
							</div>
						) : null}
					</div>
				</div>
			)}
		</div>
	);
}
