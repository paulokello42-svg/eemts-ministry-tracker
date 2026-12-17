import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataQualityScorecardCard } from '../src/screens/analytics/DataQualityScorecardCard';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	__resetLegacyStoreForTests();
	delete (window as { EEMTS_Legacy?: unknown }).EEMTS_Legacy;
	delete (window as { EEMTS_UI?: unknown }).EEMTS_UI;
});

describe('DataQualityScorecardCard (Wave D Items #2 & #6)', () => {
	it('displays completeness pillars, switches between Anomalies and Duplicate Churches, and resolves flags', async () => {
		const apiFetchMock = vi.fn(async (path: string) => {
			if (path.startsWith('/quality/anomalies/15/status')) {
				return { success: true, id: 15, status: 'resolved' };
			}
			return {
				success: true,
				scorecard: {
					overall: {
						overallScore: 88,
						grade: 'B',
						recordCount: 14,
						openAnomalies: 1,
						pillars: {
							storyCompleteness: 85,
							fieldCompleteness: 92,
							reportingTimeliness: 84,
							dataIntegrity: 91,
						},
					},
					byNation: [
						{
							nationId: 12,
							nationName: 'Kenya',
							overallScore: 88,
							grade: 'B',
							recordCount: 14,
							openAnomalies: 1,
							pillars: {
								storyCompleteness: 85,
								fieldCompleteness: 92,
								reportingTimeliness: 84,
								dataIntegrity: 91,
							},
						},
					],
				},
				anomalies: [
					{
						id: 15,
						nationId: 12,
						entityType: 'implementation',
						entityRef: 'IM-KEN-04',
						ruleCode: 'GRAD_EXCEEDS_ENROLLED',
						severity: 'high',
						title: 'Implementation IM-KEN-04 graduates (30) exceed enrolled (20)',
						status: 'open',
					},
				],
				duplicates: [
					{
						nationId: 12,
						churchA: { id: 1, name: 'Grace Chapel Nairobi', city: 'Nairobi' },
						churchB: { id: 2, name: 'Grace Chapel Nairobi Church', city: 'Nairobi' },
						similarity: 94.2,
						reason: 'Normalized names match closely',
					},
				],
			};
		});

		const legacy = makeLegacy({
			context: { isAdmin: true, canEnterRecords: true },
		});
		legacy.bridge.apiFetch = apiFetchMock as unknown as typeof legacy.bridge.apiFetch;
		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = makeUi();

		render(<DataQualityScorecardCard />);

		await waitFor(() => {
			expect(screen.getByText('Grade B · 88/100')).toBeTruthy();
		});

		expect(screen.getByText('Story Completeness')).toBeTruthy();
		expect(screen.getByText('Field Completeness')).toBeTruthy();
		expect(screen.getByText('Reporting Timeliness')).toBeTruthy();
		expect(screen.getByText('Data Integrity')).toBeTruthy();

		// Switch to Anomalies tab and resolve anomaly #15.
		fireEvent.click(screen.getByRole('tab', { name: /Anomalies \(1\)/i }));
		expect(screen.getByText('IM-KEN-04')).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Resolve' }));

		await waitFor(() => {
			expect(apiFetchMock).toHaveBeenCalledWith(
				'/quality/anomalies/15/status',
				expect.objectContaining({
					method: 'POST',
					body: JSON.stringify({ status: 'resolved' }),
				}),
			);
		});

		// Switch to Duplicate Churches tab.
		fireEvent.click(screen.getByRole('tab', { name: /Duplicate Churches \(1\)/i }));
		expect(screen.getByText(/Grace Chapel Nairobi/i)).toBeTruthy();
		expect(screen.getByText('94.2%')).toBeTruthy();
	});

	it('restricts Resolve, Dismiss, and Re-scan actions strictly to admins (isAdmin: true)', async () => {
		const apiFetchMock = vi.fn(async () => ({
			success: true,
			scorecard: {
				overall: {
					overallScore: 88,
					grade: 'B',
					recordCount: 14,
					openAnomalies: 1,
					pillars: {
						storyCompleteness: 85,
						fieldCompleteness: 92,
						reportingTimeliness: 84,
						dataIntegrity: 91,
					},
				},
				byNation: [],
			},
			anomalies: [
				{
					id: 15,
					nationId: 12,
					entityType: 'implementation',
					entityRef: 'IM-KEN-04',
					ruleCode: 'GRAD_EXCEEDS_ENROLLED',
					severity: 'high',
					title: 'Implementation IM-KEN-04 graduates (30) exceed enrolled (20)',
					status: 'open',
				},
			],
			duplicates: [],
		}));

		const legacy = makeLegacy({
			context: { isAdmin: false, canEnterRecords: true, canManageUsers: true },
		});
		legacy.bridge.apiFetch = apiFetchMock as unknown as typeof legacy.bridge.apiFetch;
		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = makeUi();

		render(<DataQualityScorecardCard />);

		await waitFor(() => {
			expect(screen.getByText('Grade B · 88/100')).toBeTruthy();
		});

		const refreshBtn = screen.getByRole('button', { name: 'Refresh' });
		expect(screen.queryByRole('button', { name: 'Re-scan' })).toBeNull();
		fireEvent.click(refreshBtn);
		await waitFor(() => {
			expect(apiFetchMock).toHaveBeenLastCalledWith('/quality/scorecard?rescan=0', undefined);
		});

		fireEvent.click(screen.getByRole('tab', { name: /Anomalies \(1\)/i }));
		expect(screen.getByText('IM-KEN-04')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Resolve' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
	});
});
