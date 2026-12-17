import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SaturationMapCard } from '../src/screens/analytics/SaturationMapCard';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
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
