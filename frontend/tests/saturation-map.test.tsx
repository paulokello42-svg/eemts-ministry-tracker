import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SaturationMapCard } from '../src/screens/analytics/SaturationMapCard';
import {
	decodeTopoObject,
	isTopoTopology,
	projectRegionFeatures,
	projectWorldTopology,
	type TopoTopology,
} from '../src/screens/analytics/topoDecode';
import { __resetGeoCacheForTests, matchZoneToRegionFeature, type GeoJsonFetcher } from '../src/screens/analytics/worldMapData';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

const GEO_DIR = resolve(__dirname, '../../eemts-ministry-tracker/assets/geo');
const WORLD_NATIONS_PATH = resolve(__dirname, '../../eemts-ministry-tracker/includes/Geography/WorldNations.php');

function extractUniqueWorldNationsIso2(): string[] {
	const src = readFileSync(WORLD_NATIONS_PATH, 'utf8');
	const codes = new Set<string>();
	for (const m of src.matchAll(/'iso2'\s*=>\s*'([A-Z]{2})'/g)) {
		if (m[1]) codes.add(m[1]);
	}
	return [...codes].sort();
}

function maxSubpathHorizontalJump(svgPath: string): number {
	let maxDx = 0;
	for (const subpath of svgPath.split(/(?=M)/)) {
		const pts: Array<[number, number]> = [];
		for (const m of subpath.matchAll(/[ML](-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)) {
			pts.push([Number(m[1]), Number(m[2])]);
		}
		if (pts.length < 2) continue;
		for (let i = 0; i < pts.length; i++) {
			const a = pts[i]!;
			const b = pts[(i + 1) % pts.length]!;
			const dx = Math.abs(b[0] - a[0]);
			if (dx > maxDx) maxDx = dx;
		}
	}
	return maxDx;
}

function createDiskGeoFetcher(options?: { missingAdmin1?: Set<string> }): GeoJsonFetcher {
	return async (url: string): Promise<unknown> => {
		if (url.endsWith('world-countries-110m.topo.json')) {
			return JSON.parse(readFileSync(join(GEO_DIR, 'world-countries-110m.topo.json'), 'utf8')) as unknown;
		}
		const m = url.match(/\/admin1\/([A-Za-z]{2})\.topo\.json$/);
		if (m?.[1]) {
			const iso = m[1].toUpperCase();
			if (options?.missingAdmin1?.has(iso)) {
				return null;
			}
			const file = join(GEO_DIR, 'admin1', `${iso}.topo.json`);
			if (!existsSync(file)) return null;
			return JSON.parse(readFileSync(file, 'utf8')) as unknown;
		}
		return null;
	};
}

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	__resetGeoCacheForTests();
	__resetLegacyStoreForTests();
	delete (window as { EEMTS_Legacy?: unknown }).EEMTS_Legacy;
	delete (window as { EEMTS_UI?: unknown }).EEMTS_UI;
});

describe('SaturationMapCard (v6.12.1 Layered GIS Map)', () => {
	it('verifies every --ee-* CSS variable used in SaturationMapCard.tsx exists in portal stylesheets', () => {
		const cardSrc = readFileSync(resolve(__dirname, '../src/screens/analytics/SaturationMapCard.tsx'), 'utf8');
		const cssSrc = [
			resolve(__dirname, '../../eemts-ministry-tracker/assets/css/eemts-portal.css'),
			resolve(__dirname, '../src/styles.css'),
		]
			.filter((p) => existsSync(p))
			.map((p) => readFileSync(p, 'utf8'))
			.join('\n');

		const usedVars = new Set([...cardSrc.matchAll(/var\((--ee-[a-z0-9-]+)\)/g)].map((m) => m[1]!));
		const undefinedVars = [...usedVars].filter((v) => !cssSrc.includes(`${v}:`));
		expect(undefinedVars).toEqual([]);
	});

	it('renders multi-layer controls, Americas/Africa filters, cluster spots, and fullscreen modal without auto-drawer', async () => {
		const inspectRecord = vi.fn();
		const legacy = makeLegacy({ activeNation: 'ALL_REGION', context: { isGlobal: true, isAdmin: true } });
		legacy.actions.inspectRecord = inspectRecord;
		legacy.bridge.apiFetch = vi.fn(async () => ({
			success: true,
			scope: { level: 'global', label: 'Global Ministry' },
			xpTotal: 920,
			tiers: { 0: 0, 1: 0, 2: 2, 3: 0, 4: 0 },
			nations: [
				{
					nationId: 12,
					nation: 'Kenya',
					iso2: 'KE',
					continent: 'Africa',
					regionName: 'East Africa',
					activeChurches: 6,
					completedWorkshops: 8,
					traineesEquipped: 180,
					graduatedCount: 120,
					achievements: ['First Fruits', 'Field Mapped'],
					tier: 2,
					label: 'Growing',
					badge: 'Active Equipping',
					points: 480,
					nextTierPoints: 800,
					progressPct: 42,
				},
				{
					nationId: 25,
					nation: 'Brazil',
					iso2: 'BR',
					continent: 'South America',
					regionName: 'South America',
					activeChurches: 8,
					completedWorkshops: 2,
					traineesEquipped: 70,
					graduatedCount: 20,
					tier: 2,
					label: 'Growing',
					badge: 'Active Equipping',
					points: 440,
					nextTierPoints: 800,
					progressPct: 35,
				},
			],
			zones: [],
			pins: [
				{
					ref: 'EE-KEN-101',
					kind: 'workshop',
					nation: 'Kenya',
					label: 'Nairobi Workshop',
					status: 'Completed',
					latitude: -1.292066,
					longitude: 36.821946,
				},
			],
		})) as unknown as typeof legacy.bridge.apiFetch;

		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = makeUi();

		render(<SaturationMapCard />);

		await waitFor(() => {
			expect(screen.getByText('920 XP')).toBeTruthy();
		});

		// Clicking a nation node updates inline inspector and does not open any drawer.
		const brazilNode = screen.getByRole('button', { name: /Brazil: Growing/i });
		fireEvent.click(brazilNode);
		expect(screen.getByText('440 / 800 XP')).toBeTruthy();
		expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('35');
		expect(inspectRecord).not.toHaveBeenCalled();

		// Americas tab matches South America / Latin America / North America nations & hides Africa markers and pins.
		fireEvent.click(screen.getByRole('tab', { name: 'Americas' }));
		expect(screen.getByRole('button', { name: /Brazil: Growing/i })).toBeTruthy();
		expect(screen.queryByRole('button', { name: /Kenya: Growing/i })).toBeNull();
		expect(screen.queryByText('Nairobi Workshop (Kenya)')).toBeNull();

		// Africa tab shows Kenya & Nairobi GPS pin.
		fireEvent.click(screen.getByRole('tab', { name: 'Africa' }));
		expect(screen.queryByRole('button', { name: /Brazil: Growing/i })).toBeNull();
		expect(screen.getByRole('button', { name: /Kenya: Growing/i })).toBeTruthy();
		expect(screen.getByText('Nairobi Workshop (Kenya)')).toBeTruthy();

		// Layer toggle hides & restores Workshops pins cleanly.
		const wsChip = screen.getByRole('button', { name: 'Workshops' });
		fireEvent.click(wsChip);
		expect(screen.queryByText('Nairobi Workshop (Kenya)')).toBeNull();
		fireEvent.click(wsChip);
		expect(screen.getByText('Nairobi Workshop (Kenya)')).toBeTruthy();

		// Fullscreen Expand Map opens dialog cleanly.
		fireEvent.click(screen.getByRole('button', { name: /Expand Map/i }));
		expect(screen.getByRole('dialog')).toBeTruthy();
	});

	it('renders National Director view automatically with zones, GPS coverage, and no global continent tabs', async () => {
		const legacy = makeLegacy({ activeNation: 'Kenya', context: { isGlobal: false, nation: 'Kenya' } });
		legacy.bridge.apiFetch = vi.fn(async () => ({
			success: true,
			scope: { level: 'nation', label: 'Kenya', nation: 'Kenya', iso2: 'KE' },
			xpTotal: 480,
			tiers: { 0: 0, 1: 0, 2: 1, 3: 0, 4: 0 },
			coverage: { totalWorkshops: 8, totalChurches: 6, geocodedWorkshops: 1, geocodedChurches: 0 },
			nations: [
				{
					nationId: 12,
					nation: 'Kenya',
					iso2: 'KE',
					continent: 'Africa',
					regionName: 'East Africa',
					activeChurches: 6,
					completedWorkshops: 8,
					traineesEquipped: 180,
					graduatedCount: 120,
					tier: 2,
					label: 'Growing',
					badge: 'Active Equipping',
					points: 480,
					nextTierPoints: 800,
					progressPct: 42,
				},
			],
			zones: [
				{
					zoneId: 4,
					name: 'Rift Valley',
					code: 'RV',
					activeChurches: 3,
					completedWorkshops: 4,
					traineesEquipped: 90,
					graduatedCount: 50,
					tier: 2,
					label: 'Growing',
					badge: 'Active Equipping',
					points: 235,
					nextTierPoints: 250,
					progressPct: 91,
				},
			],
			pins: [
				{
					ref: 'EE-KEN-101',
					kind: 'workshop',
					nation: 'Kenya',
					zoneId: 4,
					label: 'Eldoret Workshop',
					status: 'Completed',
					latitude: 0.514277,
					longitude: 35.269779,
				},
			],
		})) as unknown as typeof legacy.bridge.apiFetch;

		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = makeUi();

		render(<SaturationMapCard forcedNation="Kenya" compact />);

		await waitFor(() => {
			expect(screen.getByText('National View · Kenya')).toBeTruthy();
		});

		expect(screen.queryByRole('tab', { name: 'Global' })).toBeNull();
		expect(screen.queryByRole('button', { name: /Focus Nation Scope/i })).toBeNull();
		expect(screen.getByText('1/14 GPS')).toBeTruthy();

		// Clicking a Zone node opens Zone breakdown in inspector.
		fireEvent.click(screen.getByRole('button', { name: /Rift Valley: Growing/i }));
		expect(screen.getByText('Ministry Zone')).toBeTruthy();
	});
});

describe('Natural Earth TopoJSON packs & topoDecode (Wave F)', () => {
	it('bundles all 161 unique WorldNations ISO-2 codes, valid Admin-1 packs, and stays <= 4 MB total', () => {
		const expectedIso2 = extractUniqueWorldNationsIso2();
		expect(expectedIso2).toHaveLength(161);

		const worldPath = join(GEO_DIR, 'world-countries-110m.topo.json');
		expect(existsSync(worldPath)).toBe(true);
		const worldRaw = JSON.parse(readFileSync(worldPath, 'utf8')) as unknown;
		expect(isTopoTopology(worldRaw)).toBe(true);
		const worldFeatures = projectWorldTopology(worldRaw as TopoTopology, 'countries');
		expect(worldFeatures.length).toBeGreaterThanOrEqual(161);

		const worldIsoSet = new Set(worldFeatures.map((f) => f.iso2.toUpperCase()).filter(Boolean));
		const missingFromWorld = expectedIso2.filter((code) => !worldIsoSet.has(code));
		expect(missingFromWorld).toEqual([]);

		// Verify all 161 Admin-1 packs exist, are non-empty valid TopoJSON, and project cleanly.
		const admin1Dir = join(GEO_DIR, 'admin1');
		const missingAdmin1: string[] = [];
		for (const iso of expectedIso2) {
			const file = join(admin1Dir, `${iso}.topo.json`);
			if (!existsSync(file)) {
				missingAdmin1.push(iso);
				continue;
			}
			const parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown;
			expect(isTopoTopology(parsed), `${iso}.topo.json must be valid TopoJSON`).toBe(true);
			const decoded = decodeTopoObject(parsed as TopoTopology, 'regions');
			expect(decoded.length, `${iso}.topo.json must decode at least 1 feature`).toBeGreaterThanOrEqual(1);
			const projected = projectRegionFeatures(decoded, { width: 1000, height: 500, padding: 28 });
			expect(projected.features.length, `${iso}.topo.json must project at least 1 feature`).toBeGreaterThanOrEqual(1);
			expect(projected.features[0]!.path.length).toBeGreaterThan(5);
		}
		expect(missingAdmin1).toEqual([]);

		// Spot-check KE, FJ, US, SG Admin-1 packs.
		const keTopo = JSON.parse(readFileSync(join(admin1Dir, 'KE.topo.json'), 'utf8')) as TopoTopology;
		const keDecoded = decodeTopoObject(keTopo, 'regions');
		expect(keDecoded.some((f) => f.iso3166_2 === 'KE-700' && f.code === 'RV')).toBe(true);

		for (const iso of ['FJ', 'US', 'SG']) {
			const topo = JSON.parse(readFileSync(join(admin1Dir, `${iso}.topo.json`), 'utf8')) as TopoTopology;
			expect(decodeTopoObject(topo, 'regions').length).toBeGreaterThanOrEqual(1);
		}

		// Verify total .topo.json size budget <= 4 * 1024 * 1024 bytes.
		let totalBytes = statSync(worldPath).size;
		for (const entry of readdirSync(admin1Dir)) {
			if (entry.endsWith('.topo.json')) {
				totalBytes += statSync(join(admin1Dir, entry)).size;
			}
		}
		expect(totalBytes).toBeLessThanOrEqual(4 * 1024 * 1024);
	});

	it('splits antimeridian polygons (FJ, RU, US) cleanly without full-width horizontal streaks', () => {
		const worldRaw = JSON.parse(readFileSync(join(GEO_DIR, 'world-countries-110m.topo.json'), 'utf8')) as TopoTopology;
		const worldFeatures = projectWorldTopology(worldRaw, 'countries');

		for (const iso of ['FJ', 'RU', 'US']) {
			const worldFeat = worldFeatures.find((f) => f.iso2 === iso);
			expect(worldFeat, `${iso} missing in world topology`).toBeTruthy();
			expect(maxSubpathHorizontalJump(worldFeat!.path), `${iso} world path streaked horizontally`).toBeLessThan(250);

			const adm1Raw = JSON.parse(readFileSync(join(GEO_DIR, 'admin1', `${iso}.topo.json`), 'utf8')) as TopoTopology;
			const adm1Proj = projectRegionFeatures(decodeTopoObject(adm1Raw, 'regions'), { width: 1000, height: 500, padding: 28 });
			expect(adm1Proj.features.length).toBeGreaterThanOrEqual(1);
			for (const rf of adm1Proj.features) {
				expect(maxSubpathHorizontalJump(rf.path), `${iso} admin1 feature ${rf.name} streaked horizontally`).toBeLessThan(500);
			}
		}
	});

	it('resolves zones by normalized name before non-unique or placeholder Admin-1 codes (KE NA & FJ CE)', () => {
		const keRaw = JSON.parse(readFileSync(join(GEO_DIR, 'admin1', 'KE.topo.json'), 'utf8')) as TopoTopology;
		const keFeatures = projectRegionFeatures(decodeTopoObject(keRaw, 'regions')).features;
		expect(matchZoneToRegionFeature({ name: 'Nairobi', code: 'NA' }, keFeatures)?.iso3166_2).toBe('KE-110');
		expect(matchZoneToRegionFeature({ name: 'Eastern', code: 'NA' }, keFeatures)?.iso3166_2).toBe('KE-400');
		expect(matchZoneToRegionFeature({ name: 'Rift Valley Zone', code: 'RV' }, keFeatures)?.iso3166_2).toBe('KE-700');
		expect(matchZoneToRegionFeature({ name: 'Unmapped Zone', code: 'NA' }, keFeatures)).toBeUndefined();

		const fjRaw = JSON.parse(readFileSync(join(GEO_DIR, 'admin1', 'FJ.topo.json'), 'utf8')) as TopoTopology;
		const fjFeatures = projectRegionFeatures(decodeTopoObject(fjRaw, 'regions')).features;
		expect(matchZoneToRegionFeature({ name: 'Eastern', code: 'CE' }, fjFeatures)?.iso3166_2).toBe('FJ-E');
		expect(matchZoneToRegionFeature({ name: 'Central', code: 'CE' }, fjFeatures)?.iso3166_2).toBe('FJ-C');
		expect(matchZoneToRegionFeature({ name: 'Unmapped Fiji Zone', code: 'CE' }, fjFeatures)).toBeUndefined();
	});
});

describe('SaturationMapCard Choropleth, Drill-Down & 2-Row Mobile HUD (Wave F)', () => {
	it('renders real choropleth country paths, eliminates Unreached clutter & ISO-2 labels, and defaults to highest-impact nation', async () => {
		const legacy = makeLegacy({ activeNation: 'ALL_REGION', context: { isGlobal: true, isAdmin: true } });
		legacy.bridge.apiFetch = vi.fn(async () => ({
			success: true,
			scope: { level: 'global', label: 'Global Ministry' },
			xpTotal: 1220,
			tiers: { 0: 1, 1: 1, 2: 2, 3: 0, 4: 0 },
			nations: [
				{
					nationId: 1,
					nation: 'Afghanistan',
					iso2: 'AF',
					continent: 'Eurasia',
					regionName: '',
					activeChurches: 0,
					completedWorkshops: 0,
					traineesEquipped: 0,
					graduatedCount: 0,
					tier: 0,
					label: 'Unreached',
					badge: 'Frontier Opportunity',
					points: 0,
					nextTierPoints: 1,
					progressPct: 0,
				},
				{
					nationId: 12,
					nation: 'Kenya',
					iso2: 'KE',
					continent: 'Africa',
					regionName: 'East Africa',
					activeChurches: 6,
					completedWorkshops: 8,
					traineesEquipped: 180,
					graduatedCount: 120,
					tier: 2,
					label: 'Growing',
					badge: 'Active Equipping',
					points: 480,
					nextTierPoints: 800,
					progressPct: 42,
				},
				{
					nationId: 25,
					nation: 'Brazil',
					iso2: 'BR',
					continent: 'Latin America',
					regionName: '',
					activeChurches: 9,
					completedWorkshops: 10,
					traineesEquipped: 220,
					graduatedCount: 40,
					tier: 2,
					label: 'Growing',
					badge: 'Active Equipping',
					points: 620,
					nextTierPoints: 800,
					progressPct: 67,
				},
				{
					nationId: 40,
					nation: 'Singapore',
					iso2: 'SG',
					continent: 'Asia',
					regionName: '',
					activeChurches: 2,
					completedWorkshops: 1,
					traineesEquipped: 20,
					graduatedCount: 10,
					tier: 1,
					label: 'Seeded',
					badge: 'First Fruits',
					points: 120,
					nextTierPoints: 250,
					progressPct: 48,
				},
			],
			zones: [],
			pins: [
				{
					ref: 'EE-KEN-101',
					kind: 'workshop',
					nation: 'Kenya',
					label: 'Nairobi Workshop',
					status: 'Completed',
					latitude: -1.292066,
					longitude: 36.821946,
				},
			],
		})) as unknown as typeof legacy.bridge.apiFetch;

		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = makeUi();

		const { container } = render(<SaturationMapCard fetchGeoJson={createDiskGeoFetcher()} />);

		await waitFor(() => {
			expect(container.querySelectorAll('path.eemts-gis-country.is-interactive').length).toBe(4);
		});

		// Real choropleth country polygons carry role="button" and aria-label.
		const brazilPath = screen.getByRole('button', { name: 'Brazil: Growing (620 XP)' });
		expect(brazilPath.tagName.toLowerCase()).toBe('path');
		expect(screen.getByRole('button', { name: 'Kenya: Growing (480 XP)' }).tagName.toLowerCase()).toBe('path');
		expect(screen.getByRole('button', { name: 'Singapore: Seeded (120 XP)' }).tagName.toLowerCase()).toBe('path');

		// Default selection picks highest-impact nation (Brazil 620 XP), NEVER "Afghanistan — 0 XP".
		expect(screen.getByText('620 / 800 XP')).toBeTruthy();
		expect(screen.queryByText('0 / 1 XP')).toBeNull();

		// Zero fallback grey Unreached clutter dots and zero colliding ISO-2 text labels inside SVG.
		const svg = container.querySelector('svg.eemts-gis-svg');
		expect(svg).toBeTruthy();
		expect(svg!.querySelectorAll('g.eemts-gis-node circle').length).toBe(1); // Only the 1 workshop pin, no nation clutter dots
		expect(svg!.querySelectorAll('text').length).toBe(0);

		// Verify 2-row mobile HUD: header row + toolbar row (scrollable strip + Layers popover + corner zoom overlay).
		expect(container.querySelectorAll('.eemts-gis-header-row').length).toBe(1);
		expect(container.querySelectorAll('.eemts-gis-toolbar-row').length).toBe(1);
		expect(screen.getByRole('tablist', { name: 'Map region' })).toBeTruthy();

		const layersTrigger = screen.getByRole('button', { name: /Layers/i });
		expect(layersTrigger.getAttribute('aria-expanded')).toBe('false');
		fireEvent.click(layersTrigger);
		expect(layersTrigger.getAttribute('aria-expanded')).toBe('true');

		const layersGroup = screen.getByRole('group', { name: 'Map layers and legend' });
		expect(layersGroup.textContent).toContain('Saturation Legend');
		expect(layersGroup.textContent).toContain('Unreached');

		const heatToggle = screen.getByRole('button', { name: 'Heat Map' });
		expect(heatToggle.getAttribute('aria-pressed')).toBe('false');
		fireEvent.click(heatToggle);
		expect(heatToggle.getAttribute('aria-pressed')).toBe('true');

		// Corner zoom/reset overlay controls (stub reduced motion so viewBox updates synchronously without jsdom rAF clock skew).
		const origMatchMedia = window.matchMedia;
		window.matchMedia = ((q: string) => ({
			matches: q.includes('reduce'),
			media: q,
			addEventListener() {},
			removeEventListener() {},
		})) as unknown as typeof window.matchMedia;
		try {
			expect(screen.queryByRole('button', { name: 'Reset map zoom' })).toBeNull();
			const initialVb = svg!.getAttribute('viewBox')!;
			fireEvent.click(screen.getByRole('button', { name: 'Zoom in map' }));
			expect(screen.getByRole('button', { name: 'Reset map zoom' })).toBeTruthy();
			await waitFor(() => {
				expect(svg!.getAttribute('viewBox')).not.toBe(initialVb);
			});
			fireEvent.click(screen.getByRole('button', { name: 'Reset map zoom' }));
			expect(screen.queryByRole('button', { name: 'Reset map zoom' })).toBeNull();
			await waitFor(() => {
				expect(svg!.getAttribute('viewBox')).toBe(initialVb);
			});
		} finally {
			window.matchMedia = origMatchMedia;
		}
	});

	it('matches Admin-1 polygons via geoCode (KE-700/RV) and falls back cleanly to national border, zone beacons, and GPS pins', async () => {
		const legacy = makeLegacy({ activeNation: 'Kenya', context: { isGlobal: false, nation: 'Kenya' } });
		legacy.bridge.apiFetch = vi.fn(async () => ({
			success: true,
			scope: { level: 'nation', label: 'Kenya', nation: 'Kenya', iso2: 'KE' },
			xpTotal: 480,
			tiers: { 0: 0, 1: 0, 2: 1, 3: 0, 4: 0 },
			coverage: { totalWorkshops: 8, totalChurches: 6, geocodedWorkshops: 1, geocodedChurches: 0 },
			nations: [
				{
					nationId: 12,
					nation: 'Kenya',
					iso2: 'KE',
					continent: 'Africa',
					regionName: 'East Africa',
					activeChurches: 6,
					completedWorkshops: 8,
					traineesEquipped: 180,
					graduatedCount: 120,
					tier: 2,
					label: 'Growing',
					badge: 'Active Equipping',
					points: 480,
					nextTierPoints: 800,
					progressPct: 42,
				},
			],
			zones: [
				{
					zoneId: 4,
					name: 'Rift Valley Zone',
					code: 'RV',
					geoCode: 'KE-700',
					activeChurches: 3,
					completedWorkshops: 4,
					traineesEquipped: 90,
					graduatedCount: 50,
					tier: 2,
					label: 'Growing',
					badge: 'Active Equipping',
					points: 235,
					nextTierPoints: 250,
					progressPct: 91,
				},
				{
					zoneId: 9,
					name: 'Frontier North Zone',
					code: 'FNZ',
					geoCode: '',
					activeChurches: 1,
					completedWorkshops: 0,
					traineesEquipped: 0,
					graduatedCount: 0,
					tier: 1,
					label: 'Seeded',
					badge: 'First Fruits',
					points: 50,
					nextTierPoints: 80,
					progressPct: 63,
				},
			],
			pins: [
				{
					ref: 'EE-KEN-101',
					kind: 'workshop',
					nation: 'Kenya',
					zoneId: 4,
					label: 'Eldoret Workshop',
					status: 'Completed',
					latitude: 0.514277,
					longitude: 35.269779,
				},
			],
		})) as unknown as typeof legacy.bridge.apiFetch;

		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = makeUi();

		const { container } = render(<SaturationMapCard forcedNation="Kenya" fetchGeoJson={createDiskGeoFetcher()} />);

		await waitFor(() => {
			expect(container.querySelectorAll('path.eemts-gis-region.is-interactive').length).toBe(1);
		});

		// Rift Valley Zone matched Admin-1 polygon via geoCode KE-700/RV.
		const rvPath = screen.getByRole('button', { name: 'Rift Valley Zone: Growing (235 XP)' });
		expect(rvPath.tagName.toLowerCase()).toBe('path');
		// Remaining 7 Kenyan Admin-1 provinces rendered as passive borders.
		expect(container.querySelectorAll('path.eemts-gis-region.is-passive').length).toBe(7);
		// Unmatched Frontier North Zone falls back to Zone beacon + GPS pin remains interactive.
		expect(screen.getByRole('button', { name: 'Frontier North Zone: Seeded (50 XP)' }).tagName.toLowerCase()).toBe('g');
		expect(screen.getByRole('button', { name: 'Eldoret Workshop (Kenya)' })).toBeTruthy();

		cleanup();
		__resetGeoCacheForTests();

		// When Admin-1 pack is unavailable, fall back cleanly to national border + Zone beacons + GPS pins.
		const { container: fallbackContainer } = render(
			<SaturationMapCard forcedNation="Kenya" fetchGeoJson={createDiskGeoFetcher({ missingAdmin1: new Set(['KE']) })} />,
		);

		await waitFor(() => {
			expect(fallbackContainer.querySelectorAll('path.eemts-gis-region.is-passive').length).toBe(1);
		});
		expect(screen.getByRole('button', { name: 'Rift Valley Zone: Growing (235 XP)' }).tagName.toLowerCase()).toBe('g');
		expect(screen.getByRole('button', { name: 'Frontier North Zone: Seeded (50 XP)' }).tagName.toLowerCase()).toBe('g');
		expect(screen.getByRole('button', { name: 'Eldoret Workshop (Kenya)' })).toBeTruthy();
	});
});
