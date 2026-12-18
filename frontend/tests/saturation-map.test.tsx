import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SaturationMapCard, ministryFill } from '../src/screens/analytics/SaturationMapCard';
import {
	decodeTopoObject,
	isTopoTopology,
	projectRegionFeatures,
	projectWorldTopology,
	type TopoTopology,
} from '../src/screens/analytics/topoDecode';
import {
	__resetGeoCacheForTests,
	CONTINENT_PRESETS,
	continentSlug,
	matchWorldFeature,
	matchZoneToRegionFeature,
	NATION_CENTROIDS,
	type GeoJsonFetcher,
} from '../src/screens/analytics/worldMapData';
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

	it('renders Ministry Map title, 5 core metrics, all 7 continents with swatches, inline legend, and zero Layers popover or cliches', async () => {
		const inspectRecord = vi.fn();
		const legacy = makeLegacy({ activeNation: 'ALL_REGION', context: { isGlobal: true, isAdmin: true } });
		legacy.actions.inspectRecord = inspectRecord;
		legacy.bridge.apiFetch = vi.fn(async () => ({
			success: true,
			scope: { level: 'global', label: 'Global Ministry' },
			nations: [
				{
					nationId: 12,
					nation: 'Kenya',
					iso2: 'KE',
					continent: 'Africa',
					regionName: 'East Africa',
					activeChurches: 6,
					completedWorkshops: 8,
					upcomingWorkshops: 5,
					traineesEquipped: 180,
					graduatedCount: 120,
				},
				{
					nationId: 25,
					nation: 'Brazil',
					iso2: 'BR',
					continent: 'Latin America',
					regionName: 'Latin America',
					activeChurches: 8,
					completedWorkshops: 2,
					upcomingWorkshops: 3,
					traineesEquipped: 70,
					graduatedCount: 20,
				},
				{
					nationId: 30,
					nation: 'Armenia',
					iso2: 'AM',
					continent: 'Eurasia',
					regionName: '',
					activeChurches: 4,
					completedWorkshops: 3,
					upcomingWorkshops: 1,
					traineesEquipped: 55,
					graduatedCount: 30,
				},
				{
					nationId: 31,
					nation: 'Canada',
					iso2: 'CA',
					continent: 'North America',
					regionName: '',
					activeChurches: 5,
					completedWorkshops: 4,
					upcomingWorkshops: 2,
					traineesEquipped: 65,
					graduatedCount: 40,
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

		const { container } = render(<SaturationMapCard />);

		await waitFor(() => {
			expect(screen.getByRole('heading', { name: 'Ministry Map' })).toBeTruthy();
		});

		const section = screen.getByRole('region', { name: 'Ministry Map' });
		// Zero tier rings, XP, globe icon, "Next milestone", "Global View · Global Ministry", or clichés/slang.
		expect(section.textContent).not.toMatch(/\bXP\b|Next milestone|Global View|Great Commission Hub|First Fruits|Multiplying Hub|Seeded|Thriving|Frontier Opportunity|Ministry Saturation Map/i);
		expect(section.querySelector('.lucide-globe')).toBeNull();
		expect(screen.queryByRole('progressbar')).toBeNull();

		// Equal desktop height grid & wrappers.
		const grid = container.querySelector('.tw-grid.tw-grid-cols-12.tw-gap-4.tw-items-stretch');
		expect(grid).toBeTruthy();
		expect(grid!.children).toHaveLength(2);
		expect(Array.from(grid!.children).every((c) => c.className.includes('tw-flex') && c.className.includes('tw-h-full'))).toBe(true);

		// Core 5 operational metrics present inside clean light .eemts-gis-data-card.
		expect(container.querySelector('.eemts-gis-data-card')).toBeTruthy();
		expect(screen.getByText('Active Churches')).toBeTruthy();
		expect(screen.getByText('Completed Workshops')).toBeTruthy();
		expect(screen.getByText('Upcoming Workshops')).toBeTruthy();
		expect(screen.getByText('Leaders Trained')).toBeTruthy();
		expect(screen.getByText('Graduated')).toBeTruthy();

		// All 7 EE continents + Global rendered as borderless distinct-background tabs with zero swatch dots.
		const expectedTabs = ['Global', 'Africa', 'Asia', 'Eurasia', 'Europe', 'Latin America', 'North America', 'Oceania'];
		const expectedClasses = ['eemts-gis-chip--all', 'eemts-gis-chip--africa', 'eemts-gis-chip--asia', 'eemts-gis-chip--eurasia', 'eemts-gis-chip--europe', 'eemts-gis-chip--latin-america', 'eemts-gis-chip--north-america', 'eemts-gis-chip--oceania'];
		const tabs = screen.getAllByRole('tab');
		expect(tabs.map((t) => t.textContent)).toEqual(expectedTabs);
		expect(container.querySelectorAll('.eemts-gis-chip-dot')).toHaveLength(0);
		expectedClasses.forEach((cls, idx) => {
			expect(tabs[idx]!.classList.contains(cls)).toBe(true);
		});

		// Clicking a nation node updates inline inspector and does not open any drawer.
		const brazilNode = screen.getByRole('button', { name: 'Brazil: 8 Active Churches, 2 Completed Workshops' });
		fireEvent.click(brazilNode);
		expect(screen.getByText('Brazil')).toBeTruthy();
		expect(inspectRecord).not.toHaveBeenCalled();

		// Eurasia tab shows Armenia and hides Africa/Latin America nodes.
		fireEvent.click(screen.getByRole('tab', { name: 'Eurasia' }));
		expect(screen.getByRole('button', { name: 'Armenia: 4 Active Churches, 3 Completed Workshops' })).toBeTruthy();
		expect(screen.queryByRole('button', { name: /Brazil:/ })).toBeNull();
		expect(screen.queryByRole('button', { name: /Kenya:/ })).toBeNull();

		// Latin America & North America are distinct continent tabs.
		fireEvent.click(screen.getByRole('tab', { name: 'Latin America' }));
		expect(screen.getByRole('button', { name: 'Brazil: 8 Active Churches, 2 Completed Workshops' })).toBeTruthy();
		expect(screen.queryByRole('button', { name: /Canada:/ })).toBeNull();

		fireEvent.click(screen.getByRole('tab', { name: 'North America' }));
		expect(screen.getByRole('button', { name: 'Canada: 5 Active Churches, 4 Completed Workshops' })).toBeTruthy();
		expect(screen.queryByRole('button', { name: /Brazil:/ })).toBeNull();

		// Africa tab shows Kenya & Nairobi GPS pin.
		fireEvent.click(screen.getByRole('tab', { name: 'Africa' }));
		expect(screen.queryByRole('button', { name: /Brazil:/ })).toBeNull();
		expect(screen.getByRole('button', { name: 'Kenya: 6 Active Churches, 8 Completed Workshops' })).toBeTruthy();
		expect(screen.getByText('Nairobi Workshop (Kenya)')).toBeTruthy();

		// Layers popover removed completely; compact inline activity legend is always visible.
		expect(screen.queryByRole('button', { name: /Layers/i })).toBeNull();
		expect(screen.queryByRole('group', { name: 'Map layers and legend' })).toBeNull();
		const legend = container.querySelector('.eemts-gis-legend-row');
		expect(legend).toBeTruthy();
		expect(legend!.textContent).toContain('No Activity');
		expect(legend!.textContent).toContain('Workshops Only');
		expect(legend!.textContent).toContain('Workshops + Active Churches');
		// Global view derives legend continent swatches from the selected nation (Kenya -> Africa) & distinct GPS shapes.
		expect(legend!.innerHTML).toContain('var(--ee-map-africa-mid)');
		expect(legend!.innerHTML).toContain('var(--ee-map-africa-full)');
		expect(legend!.querySelector('.eemts-gis-swatch-diamond')).toBeTruthy();
		expect(legend!.querySelector('.eemts-gis-swatch-circle')).toBeTruthy();
		expect(container.querySelector('.tw-col-span-2')).toBeTruthy();

		// Fullscreen Expand Map opens dialog cleanly.
		fireEvent.click(screen.getByRole('button', { name: /Expand Map/i }));
		expect(screen.getByRole('dialog')).toBeTruthy();
	});

	it('renders National Director view automatically with zones, GPS coverage, and no global continent tabs', async () => {
		const legacy = makeLegacy({ activeNation: 'Kenya', context: { isGlobal: false, nation: 'Kenya' } });
		legacy.bridge.apiFetch = vi.fn(async () => ({
			success: true,
			scope: { level: 'nation', label: 'Kenya', nation: 'Kenya', iso2: 'KE' },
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
					upcomingWorkshops: 4,
					traineesEquipped: 180,
					graduatedCount: 120,
				},
			],
			zones: [
				{
					zoneId: 4,
					name: 'Rift Valley',
					code: 'RV',
					activeChurches: 3,
					completedWorkshops: 4,
					upcomingWorkshops: 2,
					traineesEquipped: 90,
					graduatedCount: 50,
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
			expect(screen.getByRole('heading', { name: 'National Ministry Map' })).toBeTruthy();
		});

		expect(screen.queryByRole('tab', { name: 'Global' })).toBeNull();
		expect(screen.queryByRole('button', { name: /Focus Nation Scope/i })).toBeNull();
		expect(screen.getByText('1/14 GPS')).toBeTruthy();

		// Clicking a Zone node opens Zone breakdown in inspector with Upcoming Workshops metric.
		fireEvent.click(screen.getByRole('button', { name: 'Rift Valley: 3 Active Churches, 4 Completed Workshops' }));
		expect(screen.getByText('Ministry Zone')).toBeTruthy();
		expect(screen.getByText('Upcoming Workshops')).toBeTruthy();
	});

	it('wires dateFrom/dateTo filters and activeContinent into /v2/gis/saturation and enforces zero raw hexes', async () => {
		const legacy = makeLegacy({
			activeContinent: 'Africa',
			activeNation: 'ALL_REGION',
			activeYear: '2026',
			dateFrom: '2026-01-15',
			dateTo: '2026-06-30',
			activeProgramId: 7,
			context: { isGlobal: true, isAdmin: true },
		});
		const apiSpy = vi.fn(async () => ({
			success: true,
			scope: { level: 'continent', label: 'Africa', continent: 'Africa' },
			nations: [
				{
					nationId: 12,
					nation: 'Kenya',
					iso2: 'KE',
					continent: 'Africa',
					activeChurches: 2,
					completedWorkshops: 3,
					upcomingWorkshops: 1,
					traineesEquipped: 40,
					graduatedCount: 15,
				},
			],
			zones: [],
			pins: [],
		}));
		legacy.bridge.apiFetch = apiSpy as unknown as typeof legacy.bridge.apiFetch;
		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = makeUi();

		render(<SaturationMapCard />);

		await waitFor(() => {
			expect(apiSpy).toHaveBeenCalled();
		});
		const reqUrl = String((apiSpy.mock.calls[0] as unknown[] | undefined)?.[0] ?? '');
		expect(reqUrl).toContain('continent=Africa');
		expect(reqUrl).toContain('year=2026');
		expect(reqUrl).toContain('dateFrom=2026-01-15');
		expect(reqUrl).toContain('dateTo=2026-06-30');
		expect(reqUrl).toContain('programId=7');

		const africaTab = screen.getByRole('tab', { name: 'Africa' });
		expect(africaTab.getAttribute('aria-selected')).toBe('true');

		const cardSrc = readFileSync(resolve(__dirname, '../src/screens/analytics/SaturationMapCard.tsx'), 'utf8');
		const dataSrc = readFileSync(resolve(__dirname, '../src/screens/analytics/worldMapData.ts'), 'utf8');
		expect(cardSrc).not.toMatch(/#[0-9a-f]{3,8}\b/i);
		expect(dataSrc).not.toMatch(/#[0-9a-f]{3,8}\b/i);
	});

	it('classifies all 7 continent hues and 3 activity tiers (neutral, mid, full) including South America alias', () => {
		expect(continentSlug('South America')).toBe('latin-america');
		expect(continentSlug('Latin America')).toBe('latin-america');
		expect(continentSlug('Unknown Region')).toBe('asia');

		const cases: Array<[string, string]> = [
			['Africa', 'africa'],
			['Asia', 'asia'],
			['Eurasia', 'eurasia'],
			['Europe', 'europe'],
			['Latin America', 'latin-america'],
			['North America', 'north-america'],
			['Oceania', 'oceania'],
		];
		for (const [continent, slug] of cases) {
			expect(ministryFill({ completedWorkshops: 0, activeChurches: 0 }, continent)).toBe('var(--ee-map-neutral)');
			expect(ministryFill({ completedWorkshops: 3, activeChurches: 0 }, continent)).toBe(`var(--ee-map-${slug}-mid)`);
			expect(ministryFill({ completedWorkshops: 0, activeChurches: 2 }, continent)).toBe(`var(--ee-map-${slug}-mid)`);
			expect(ministryFill({ completedWorkshops: 3, activeChurches: 2 }, continent)).toBe(`var(--ee-map-${slug}-full)`);
		}
	});

	it('covers all 163 WorldNations centroids, 7 continent presets, and Eurasian/Congolese name aliases', () => {
		expect(CONTINENT_PRESETS.map((c) => c.id)).toEqual([
			'ALL',
			'Africa',
			'Asia',
			'Eurasia',
			'Europe',
			'Latin America',
			'North America',
			'Oceania',
		]);

		const worldSrc = readFileSync(WORLD_NATIONS_PATH, 'utf8');
		const entries = [...worldSrc.matchAll(/'name'\s*=>\s*'([^']+)'[^[]*?'iso2'\s*=>\s*'([A-Z]{2})'/g)];
		expect(entries).toHaveLength(163);
		for (const m of entries) {
			expect(NATION_CENTROIDS[m[2]!], `Missing centroid for ${m[1]} (${m[2]})`).toBeTruthy();
		}

		const worldRaw = JSON.parse(readFileSync(join(GEO_DIR, 'world-countries-110m.topo.json'), 'utf8')) as TopoTopology;
		const worldFeatures = projectWorldTopology(worldRaw, 'countries');
		expect(matchWorldFeature({ iso2: '', nation: 'Turkiye' }, worldFeatures)?.iso2).toBe('TR');
		expect(matchWorldFeature({ iso2: '', nation: 'Republic of Moldova' }, worldFeatures)?.iso2).toBe('MD');
		expect(matchWorldFeature({ iso2: '', nation: 'DRC West' }, worldFeatures)?.iso2).toBe('CD');
		expect(matchWorldFeature({ iso2: '', nation: 'DRC East' }, worldFeatures)?.iso2).toBe('CD');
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

		// Real choropleth country polygons carry role="button", continent-hue 3-tier fill, and clean metric aria-label.
		const afPath = screen.getByRole('button', { name: 'Afghanistan: 0 Active Churches, 0 Completed Workshops' });
		const brazilPath = screen.getByRole('button', { name: 'Brazil: 9 Active Churches, 10 Completed Workshops' });
		const kenyaPath = screen.getByRole('button', { name: 'Kenya: 6 Active Churches, 8 Completed Workshops' });
		const sgPath = screen.getByRole('button', { name: 'Singapore: 2 Active Churches, 1 Completed Workshops' });
		expect(brazilPath.tagName.toLowerCase()).toBe('path');
		expect(afPath.getAttribute('fill')).toBe('var(--ee-map-neutral)');
		expect(brazilPath.getAttribute('fill')).toBe('var(--ee-map-latin-america-full)');
		expect(kenyaPath.getAttribute('fill')).toBe('var(--ee-map-africa-full)');
		expect(sgPath.getAttribute('fill')).toBe('var(--ee-map-asia-full)');

		// Default selection picks highest-presence nation (Brazil), never Afghanistan (0 activity).
		expect(screen.getByText('Brazil')).toBeTruthy();

		// Zero fallback grey clutter dots and zero colliding ISO-2 text labels inside SVG.
		const svg = container.querySelector('svg.eemts-gis-svg');
		expect(svg).toBeTruthy();
		expect(svg!.querySelectorAll('g.eemts-gis-node circle').length).toBe(1); // Only the 1 workshop pin, no nation clutter dots
		expect(svg!.querySelectorAll('text').length).toBe(0);

		// Verify 2-row mobile HUD: header row + toolbar row + inline legend (Layers & Heat Map removed).
		expect(container.querySelectorAll('.eemts-gis-header-row').length).toBe(1);
		expect(container.querySelectorAll('.eemts-gis-toolbar-row').length).toBe(1);
		expect(screen.getByRole('tablist', { name: 'Map region' })).toBeTruthy();

		expect(screen.queryByRole('button', { name: /Layers/i })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Heat Map' })).toBeNull();
		expect(screen.queryByRole('group', { name: 'Map layers and legend' })).toBeNull();

		const legendNote = screen.getByRole('note', { name: 'Map legend' });
		expect(legendNote.textContent).toContain('No Activity');
		expect(legendNote.textContent).toContain('Workshops Only');
		expect(legendNote.textContent).toContain('Workshops + Active Churches');
		expect(legendNote.textContent).not.toContain('Unreached');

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

		// Rift Valley Zone matched Admin-1 polygon via geoCode KE-700/RV using parent nation's Africa full shade.
		const rvPath = screen.getByRole('button', { name: 'Rift Valley Zone: 3 Active Churches, 4 Completed Workshops' });
		expect(rvPath.tagName.toLowerCase()).toBe('path');
		expect(rvPath.getAttribute('fill')).toBe('var(--ee-map-africa-full)');
		// Remaining 7 Kenyan Admin-1 provinces rendered as passive borders.
		expect(container.querySelectorAll('path.eemts-gis-region.is-passive').length).toBe(7);
		// Unmatched Frontier North Zone falls back to Zone beacon (churches only -> Africa mid tint) + GPS pin remains interactive.
		const fnzBeacon = screen.getByRole('button', { name: 'Frontier North Zone: 1 Active Churches, 0 Completed Workshops' });
		expect(fnzBeacon.tagName.toLowerCase()).toBe('g');
		expect(fnzBeacon.querySelector('circle[fill]:not([fill="transparent"])')?.getAttribute('fill')).toBe('var(--ee-map-africa-mid)');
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
		expect(screen.getByRole('button', { name: 'Rift Valley Zone: 3 Active Churches, 4 Completed Workshops' }).tagName.toLowerCase()).toBe('g');
		expect(screen.getByRole('button', { name: 'Frontier North Zone: 1 Active Churches, 0 Completed Workshops' }).tagName.toLowerCase()).toBe('g');
		expect(screen.getByRole('button', { name: 'Eldoret Workshop (Kenya)' })).toBeTruthy();
	});

	it('renders ordered active continents from API, removes dot spans, and styles data card with light brand background', async () => {
		const legacy = makeLegacy({ activeNation: 'ALL_REGION', context: { isGlobal: true, isAdmin: true } });
		legacy.bridge.apiFetch = vi.fn(async () => ({
			success: true,
			scope: { level: 'global', label: 'Global Ministry' },
			continents: [
				{ id: 5, name: 'Eurasia', slug: 'eurasia', sortOrder: 1 },
				{ id: 1, name: 'Africa', slug: 'africa', sortOrder: 2 },
			],
			nations: [
				{
					nationId: 12,
					nation: 'Kenya',
					iso2: 'KE',
					continent: 'Africa',
					activeChurches: 2,
					completedWorkshops: 1,
					upcomingWorkshops: 1,
					traineesEquipped: 12,
					graduatedCount: 5,
				},
			],
			zones: [],
			pins: [],
		})) as unknown as typeof legacy.bridge.apiFetch;
		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = makeUi();

		const { container } = render(<SaturationMapCard />);
		await waitFor(() => {
			expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Global', 'Eurasia', 'Africa']);
		});
		expect(container.querySelectorAll('.eemts-gis-chip-dot')).toHaveLength(0);

		const stylesCss = readFileSync(resolve(__dirname, '../src/styles.css'), 'utf8');
		expect(stylesCss).toMatch(/\.eemts-portal-body \.eemts-gis-chip\s*\{[^}]*border:\s*0/);
		expect(stylesCss).toMatch(/\.eemts-portal-body \.eemts-gis-data-card\s*\{[^}]*var\(--ee-gis-data-bg,\s*#ebf0f9\)/);
	});
});
