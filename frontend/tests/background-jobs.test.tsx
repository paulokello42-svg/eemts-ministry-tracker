import { act } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LegacyBridge } from '../src/legacy';
import { RecordToolbar, useRecordList } from '../src/records/RecordTable';
import {
	cancelBackgroundJob,
	downloadBackgroundJob,
	enqueueExportJob,
	enqueueRebuildRollupsJob,
	getBackgroundJob,
	listBackgroundJobs,
	type BackgroundJob,
} from '../src/runtime/jobsClient';
import { BackgroundJobsPanel } from '../src/screens/admin/BackgroundJobsPanel';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const UUID_1 = '550e8400-e29b-41d4-a716-446655440001';
const UUID_2 = '550e8400-e29b-41d4-a716-446655440002';

function makeJob(over: Partial<BackgroundJob> = {}): BackgroundJob {
	return {
		id: UUID_1,
		jobType: 'export_csv',
		status: 'queued',
		createdByEmail: 'leader@example.org',
		nationScope: 'Kenya',
		processedRows: 0,
		totalRows: 100,
		progressPct: 0,
		hasDownload: false,
		errorMessage: '',
		createdAt: '2026-12-17 10:00:00',
		updatedAt: '2026-12-17 10:00:00',
		expiresAt: '2026-12-18 10:00:00',
		entity: 'workshops',
		downloadFilename: 'eemts-workshops-2026-12-17.csv',
		...over,
	};
}

function ToolbarHarness({ onExport }: { onExport?: () => void }) {
	const list = useRecordList('ws-search', 'eemts_test_hidden_cols');
	return (
		<RecordToolbar
			title="Workshops"
			searchPlaceholder="Search workshops"
			searchLabel="Search workshops"
			statusOptions={['ALL', 'Scheduled', 'Completed', 'Cancelled']}
			list={list}
			columns={[{ id: 'col-program', label: 'Program' }]}
			onExport={onExport ?? (() => {})}
			exportEntity="workshops"
		/>
	);
}

beforeEach(() => {
	window.localStorage?.clear();
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	delete window.EEMTS_Legacy;
	delete window.EEMTS_UI;
	delete window.EEMTS_CONFIG;
	delete window.EEMTS_Auth;
	__resetLegacyStoreForTests();
});

describe('jobsClient', () => {
	it('calls the expected REST endpoints for enqueue, list, get, and cancel', async () => {
		const fake = makeLegacy();
		const apiSpy = vi.fn(async (path: string, opts?: { method?: string; body?: string }) => {
			if (path === '/v2/jobs/export' && opts?.method === 'POST') {
				return { success: true, job: makeJob({ id: UUID_1, status: 'queued' }) };
			}
			if (path === '/admin/jobs/rebuild-rollups' && opts?.method === 'POST') {
				return { success: true, job: makeJob({ id: UUID_2, jobType: 'rebuild_rollups', nationScope: 'Global', status: 'queued' }) };
			}
			if (path === '/v2/jobs') {
				return { success: true, jobs: [makeJob({ id: UUID_1 }), makeJob({ id: UUID_2, jobType: 'rebuild_rollups' })] };
			}
			if (path === `/v2/jobs/${encodeURIComponent(UUID_1)}`) {
				return { success: true, job: makeJob({ id: UUID_1, status: 'running', processedRows: 50, totalRows: 100, progressPct: 50 }) };
			}
			if (path === `/v2/jobs/${encodeURIComponent(UUID_1)}/cancel` && opts?.method === 'POST') {
				return { success: true, job: makeJob({ id: UUID_1, status: 'cancelled' }) };
			}
			throw new Error(`Unexpected API call: ${opts?.method ?? 'GET'} ${path}`);
		});
		fake.bridge.apiFetch = apiSpy as unknown as LegacyBridge['apiFetch'];
		window.EEMTS_Legacy = fake.bridge;

		const enq = await enqueueExportJob({ entity: 'workshops', nation: 'Kenya', year: '2026', status: 'Completed', q: 'Grace' });
		expect(enq.id).toBe(UUID_1);
		expect(apiSpy).toHaveBeenCalledWith('/v2/jobs/export', {
			method: 'POST',
			body: JSON.stringify({ entity: 'workshops', nation: 'Kenya', year: '2026', status: 'Completed', q: 'Grace' }),
		});

		const reb = await enqueueRebuildRollupsJob();
		expect(reb.jobType).toBe('rebuild_rollups');
		expect(apiSpy).toHaveBeenCalledWith('/admin/jobs/rebuild-rollups', { method: 'POST', body: '{}' });

		const list = await listBackgroundJobs();
		expect(list).toHaveLength(2);

		const polled = await getBackgroundJob(UUID_1);
		expect(polled.status).toBe('running');
		expect(polled.progressPct).toBe(50);

		const cancelled = await cancelBackgroundJob(UUID_1);
		expect(cancelled.status).toBe('cancelled');
	});

	it('downloadBackgroundJob sends auth headers, uses Content-Disposition filename, and surfaces HTTP errors', async () => {
		window.EEMTS_CONFIG = { version: '6.13.0', restUrl: 'https://portal.example.org/wp-json/eemts/v1/', nonce: 'wp-nonce-123' };
		window.EEMTS_Auth = {
			headers: vi.fn(() => ({ 'X-EEMTS-Session': 'tok-xyz' })),
		} as unknown as EemtsAuth;

		const createObjectURL = vi.fn(() => 'blob:mock-csv');
		const revokeObjectURL = vi.fn();
		vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
		const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

		const fetchMock = vi.fn(async () => ({
			ok: true,
			status: 200,
			headers: new Headers({
				'Content-Disposition': 'attachment; filename="eemts-export-workshops-2026-12-17.csv"',
			}),
			blob: async () => new Blob(['\uFEFFCode\nKEN-WS-1\n'], { type: 'text/csv' }),
		}));
		vi.stubGlobal('fetch', fetchMock);

		await downloadBackgroundJob(UUID_1);
		expect(fetchMock).toHaveBeenCalledWith(
			`https://portal.example.org/wp-json/eemts/v1/v2/jobs/${UUID_1}/download`,
			expect.objectContaining({
				method: 'GET',
				credentials: 'same-origin',
				headers: {
					'X-WP-Nonce': 'wp-nonce-123',
					'X-EEMTS-Session': 'tok-xyz',
				},
			}),
		);
		expect(createObjectURL).toHaveBeenCalledTimes(1);
		expect(clickSpy).toHaveBeenCalledTimes(1);

		// Error response surfaces JSON error text.
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => ({
				ok: false,
				status: 403,
				headers: new Headers(),
				text: async () => JSON.stringify({ error: 'You do not have permission to download this export.' }),
			})),
		);
		await expect(downloadBackgroundJob(UUID_1)).rejects.toThrow('You do not have permission to download this export.');
	});
});

describe('BackgroundJobsPanel', () => {
	it('renders loading skeleton first and empty state when no jobs exist', async () => {
		let resolveList!: (v: unknown) => void;
		const listPromise = new Promise((res) => {
			resolveList = res;
		});
		const fake = makeLegacy();
		fake.bridge.apiFetch = vi.fn(() => listPromise) as unknown as LegacyBridge['apiFetch'];
		window.EEMTS_Legacy = fake.bridge;
		window.EEMTS_UI = makeUi();

		render(<BackgroundJobsPanel />);
		expect(screen.getByLabelText('Loading background jobs').getAttribute('aria-busy')).toBe('true');

		await act(async () => {
			resolveList({ success: true, jobs: [] });
		});

		expect(await screen.findByText('No background jobs have been queued yet.')).toBeTruthy();
	});

	it('triggers Rebuild Rollups, Cancel, Download CSV, and cleans up polling timers on unmount', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: false });

		const fake = makeLegacy();
		const ui = makeUi();
		window.EEMTS_UI = ui;
		window.EEMTS_CONFIG = { version: '6.13.0', restUrl: '/wp-json/eemts/v1', nonce: 'n-1' };

		let jobsState: BackgroundJob[] = [
			makeJob({
				id: UUID_1,
				jobType: 'export_csv',
				status: 'done',
				processedRows: 120,
				totalRows: 120,
				progressPct: 100,
				hasDownload: true,
			}),
			makeJob({
				id: UUID_2,
				jobType: 'rebuild_rollups',
				nationScope: 'Global',
				status: 'running',
				processedRows: 3,
				totalRows: 6,
				progressPct: 50,
				hasDownload: false,
			}),
		];

		const apiSpy = vi.fn(async (path: string, opts?: { method?: string }) => {
			if (path === '/v2/jobs') {
				return { success: true, jobs: jobsState };
			}
			if (path === '/admin/jobs/rebuild-rollups' && opts?.method === 'POST') {
				const created = makeJob({
					id: '550e8400-e29b-41d4-a716-446655440003',
					jobType: 'rebuild_rollups',
					nationScope: 'Global',
					status: 'queued',
					processedRows: 0,
					totalRows: 10,
					progressPct: 0,
				});
				jobsState = [created, ...jobsState];
				return { success: true, job: created };
			}
			if (path === `/v2/jobs/${encodeURIComponent(UUID_2)}/cancel` && opts?.method === 'POST') {
				const cancelled = makeJob({
					id: UUID_2,
					jobType: 'rebuild_rollups',
					nationScope: 'Global',
					status: 'cancelled',
					processedRows: 3,
					totalRows: 6,
					progressPct: 50,
				});
				jobsState = jobsState.map((j) => (j.id === UUID_2 ? cancelled : j));
				return { success: true, job: cancelled };
			}
			throw new Error(`Unexpected call: ${path}`);
		});
		fake.bridge.apiFetch = apiSpy as unknown as LegacyBridge['apiFetch'];
		window.EEMTS_Legacy = fake.bridge;

		const fetchMock = vi.fn(async () => ({
			ok: true,
			status: 200,
			headers: new Headers({ 'Content-Disposition': 'attachment; filename="eemts-export-workshops-2026-12-17.csv"' }),
			blob: async () => new Blob(['Code\nKEN-WS-1\n'], { type: 'text/csv' }),
		}));
		vi.stubGlobal('fetch', fetchMock);
		vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:dl'), revokeObjectURL: vi.fn() });
		vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

		const view = render(<BackgroundJobsPanel canRebuildRollups />);

		// Flush initial load promise.
		await act(async () => {
			await Promise.resolve();
		});

		expect(screen.getAllByRole('progressbar')).toHaveLength(2);
		expect(screen.getByRole('button', { name: 'Download CSV' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();

		// Download CSV triggers fetch to /v2/jobs/{UUID_1}/download.
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
			await Promise.resolve();
		});
		expect(fetchMock).toHaveBeenCalledWith(
			`/wp-json/eemts/v1/v2/jobs/${UUID_1}/download`,
			expect.objectContaining({ method: 'GET' }),
		);

		// Cancel running job.
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
			await Promise.resolve();
		});
		expect(apiSpy).toHaveBeenCalledWith(`/v2/jobs/${UUID_2}/cancel`, { method: 'POST', body: '{}' });
		expect(screen.getByText('Cancelled')).toBeTruthy();

		// Click Rebuild Rollups.
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Rebuild Rollups' }));
			await Promise.resolve();
		});
		expect(apiSpy).toHaveBeenCalledWith('/admin/jobs/rebuild-rollups', { method: 'POST', body: '{}' });
		expect(ui.toast).toHaveBeenCalledWith('Rollup rebuild queued.', 'success');

		// Active job triggers a 2s poll.
		const callsBeforePoll = apiSpy.mock.calls.filter(([p]) => p === '/v2/jobs').length;
		await act(async () => {
			vi.advanceTimersByTime(2000);
			await Promise.resolve();
		});
		const callsAfterPoll = apiSpy.mock.calls.filter(([p]) => p === '/v2/jobs').length;
		expect(callsAfterPoll).toBe(callsBeforePoll + 1);

		// Unmount cancels any pending poll timer.
		view.unmount();
		await act(async () => {
			vi.advanceTimersByTime(10000);
			await Promise.resolve();
		});
		const callsAfterUnmount = apiSpy.mock.calls.filter(([p]) => p === '/v2/jobs').length;
		expect(callsAfterUnmount).toBe(callsAfterPoll);
	});
});

describe('RecordTable Export All (Background) & BackgroundExportBanner', () => {
	it('enqueues export, polls progress to done, downloads CSV, and supports Cancel & Dismiss', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: false });

		const fake = makeLegacy({ activeNation: 'Kenya', activeYear: '2026' });
		const ui = makeUi();
		window.EEMTS_UI = ui;
		window.EEMTS_CONFIG = { version: '6.13.0', restUrl: '/wp-json/eemts/v1', nonce: 'n-2' };

		let pollStep = 0;
		const apiSpy = vi.fn(async (path: string, opts?: { method?: string; body?: string }) => {
			if (path === '/v2/jobs/export' && opts?.method === 'POST') {
				return {
					success: true,
					job: makeJob({ id: UUID_1, status: 'queued', processedRows: 0, totalRows: 4000, progressPct: 0 }),
				};
			}
			if (path === `/v2/jobs/${encodeURIComponent(UUID_1)}`) {
				pollStep += 1;
				if (pollStep === 1) {
					return {
						success: true,
						job: makeJob({ id: UUID_1, status: 'running', processedRows: 2000, totalRows: 4000, progressPct: 50 }),
					};
				}
				return {
					success: true,
					job: makeJob({
						id: UUID_1,
						status: 'done',
						processedRows: 4000,
						totalRows: 4000,
						progressPct: 100,
						hasDownload: true,
					}),
				};
			}
			if (path === `/v2/jobs/${encodeURIComponent(UUID_1)}/cancel` && opts?.method === 'POST') {
				return {
					success: true,
					job: makeJob({ id: UUID_1, status: 'cancelled', processedRows: 0, totalRows: 4000, progressPct: 0 }),
				};
			}
			throw new Error(`Unexpected API call: ${path}`);
		});
		fake.bridge.apiFetch = apiSpy as unknown as LegacyBridge['apiFetch'];
		window.EEMTS_Legacy = fake.bridge;

		const fetchMock = vi.fn(async () => ({
			ok: true,
			status: 200,
			headers: new Headers({ 'Content-Disposition': 'attachment; filename="eemts-export-workshops-2026-12-17.csv"' }),
			blob: async () => new Blob(['Code\nKEN-WS-1\n'], { type: 'text/csv' }),
		}));
		vi.stubGlobal('fetch', fetchMock);
		vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:banner'), revokeObjectURL: vi.fn() });
		vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

		render(<ToolbarHarness />);

		// Click "Export All (Background)".
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Export All (Background)' }));
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(apiSpy).toHaveBeenCalledWith('/v2/jobs/export', {
			method: 'POST',
			body: JSON.stringify({ entity: 'workshops', nation: 'Kenya', year: '2026' }),
		});

		// First poll ran immediately inside pollJobUntilDone -> 50% Running + Cancel button visible.
		const banner = screen.getByRole('status');
		expect(within(banner).getByText('Exporting')).toBeTruthy();
		expect(within(banner).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('50');
		expect(within(banner).getByRole('button', { name: 'Cancel' })).toBeTruthy();

		// Advance 2s -> second poll transitions to 'done' -> Download CSV appears.
		await act(async () => {
			vi.advanceTimersByTime(2000);
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(within(banner).getByText('Export ready')).toBeTruthy();
		expect(within(banner).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');

		// Click Download CSV.
		await act(async () => {
			fireEvent.click(within(banner).getByRole('button', { name: 'Download CSV' }));
			await Promise.resolve();
		});
		expect(fetchMock).toHaveBeenCalledWith(
			`/wp-json/eemts/v1/v2/jobs/${UUID_1}/download`,
			expect.objectContaining({ method: 'GET' }),
		);

		// Dismiss hides the banner.
		fireEvent.click(within(banner).getByRole('button', { name: 'Dismiss export status' }));
		expect(screen.queryByRole('status')).toBeNull();

		// Re-trigger and test Cancel while active.
		pollStep = 0;
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Export All (Background)' }));
			await Promise.resolve();
			await Promise.resolve();
		});
		const activeBanner = screen.getByRole('status');
		await act(async () => {
			fireEvent.click(within(activeBanner).getByRole('button', { name: 'Cancel' }));
			await Promise.resolve();
		});
		expect(apiSpy).toHaveBeenCalledWith(`/v2/jobs/${UUID_1}/cancel`, { method: 'POST', body: '{}' });
		expect(within(activeBanner).getByText('Cancelled')).toBeTruthy();

		// Wait to ensure no further polls fire after cancel.
		const getCalls = apiSpy.mock.calls.filter(([p]) => p === `/v2/jobs/${UUID_1}`).length;
		await act(async () => {
			vi.advanceTimersByTime(5000);
			await Promise.resolve();
		});
		expect(apiSpy.mock.calls.filter(([p]) => p === `/v2/jobs/${UUID_1}`).length).toBe(getCalls);
	});
});
