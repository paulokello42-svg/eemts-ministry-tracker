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

describe('SaturationMapCard (Wave D Item #7)', () => {
	it('renders XP badge, continent tabs, interactive nation marker details without opening a drawer, and GPS pin toggle', async () => {
		const inspectRecord = vi.fn();
		const legacy = makeLegacy({ activeNation: 'ALL_REGION' });
		legacy.actions.inspectRecord = inspectRecord;
		legacy.bridge.apiFetch = vi.fn(async () => ({
			success: true,
			xpTotal: 920,
			tiers: { 0: 0, 1: 1, 2: 1, 3: 0, 4: 0 },
			nations: [
				{
					nationId: 12,
					nation: 'Kenya',
					iso2: 'KE',
					continent: 'Africa',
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
					continent: 'South America',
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

		// Clicking a nation node updates inline detail card and does not open any drawer.
		const brazilNode = screen.getByRole('button', { name: /Brazil: Growing/i });
		fireEvent.click(brazilNode);
		expect(screen.getByText('440 / 800 XP')).toBeTruthy();
		expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('35');
		expect(inspectRecord).not.toHaveBeenCalled();

		// Americas tab matches South America / Latin America / North America nations & hides Africa markers and pins.
		const americasTab = screen.getByRole('tab', { name: 'Americas' });
		fireEvent.click(americasTab);
		expect(screen.getByRole('button', { name: /Brazil: Growing/i })).toBeTruthy();
		expect(screen.queryByRole('button', { name: /Kenya: Growing/i })).toBeNull();
		expect(screen.queryByText('Nairobi Workshop (Kenya)')).toBeNull();

		// Continent filter tab hides non-matching markers.
		const africaTab = screen.getByRole('tab', { name: 'Africa' });
		fireEvent.click(africaTab);
		expect(screen.queryByRole('button', { name: /Brazil: Growing/i })).toBeNull();
		expect(screen.getByRole('button', { name: /Kenya: Growing/i })).toBeTruthy();
		expect(screen.getByText('Nairobi Workshop (Kenya)')).toBeTruthy();

		// Toggle GPS pins off & on.
		const toggleBtn = screen.getByRole('button', { name: /Hide GPS Pins/i });
		fireEvent.click(toggleBtn);
		expect(screen.getByRole('button', { name: /Show GPS Pins/i })).toBeTruthy();
	});
});
