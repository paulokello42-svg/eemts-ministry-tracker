import { act } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GovernanceHub } from '../src/governance';
import type { LegacyBridge } from '../src/legacy';
import {
	clearScaleCacheForTests,
	fetchPagedImplementations,
	fetchPagedStories,
	fetchPagedWorkshops,
	fetchRollupSummary,
	type RollupSummaryResponse,
} from '../src/runtime/scaleClient';
import { AnalyticsScreen } from '../src/screens/AnalyticsScreen';
import { ImplementationsScreen } from '../src/screens/ImplementationsScreen';
import { StoriesScreen } from '../src/screens/StoriesScreen';
import { WorkshopsScreen } from '../src/screens/WorkshopsScreen';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeGovernanceHub, makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class FakeChart {
	static instances: FakeChart[] = [];
	static defaults = { font: { family: '' }, color: '' };
	data: { labels?: unknown[]; datasets: Array<Record<string, unknown>> };
	options: Record<string, unknown>;
	constructor(
		_ctx: HTMLCanvasElement,
		config: { data: { labels?: unknown[]; datasets: Array<Record<string, unknown>> }; options: Record<string, unknown> },
	) {
		this.data = config.data;
		this.options = config.options;
		FakeChart.instances.push(this);
	}
	update(): void {}
	destroy(): void {}
}

function makeSummary(over: Partial<RollupSummaryResponse> = {}): RollupSummaryResponse {
	return {
		success: true,
		dataVersion: '12',
		kpis: {
			ws_total: 120,
			ws_completed: 95,
			ws_cancelled: 5,
			ws_churches: 240,
			ws_participants: 1850,
			ws_tb_used: 410,
			ws_ab_used: 1800,
			impl_total: 80,
			impl_ongoing: 30,
			impl_graduated: 45,
			impl_halted: 5,
			impl_enrolled: 2200,
			impl_graduated_pax: 1650,
			impl_materials_issued: 2100,
			impl_materials_used: 1900,
			stories_total: 64,
			standalone_stories: 14,
		},
		monthlyTrend: [
			{
				yearMonth: '2026-06',
				wsCompleted: 20,
				wsParticipants: 420,
				wsChurches: 45,
				implGraduated: 10,
				implGraduatedPax: 380,
			},
		],
		byNation: [
			{
				nationId: 1,
				nationName: 'Kenya',
				wsCompleted: 55,
				wsChurches: 130,
				wsParticipants: 980,
				implGraduated: 25,
				storiesTotal: 34,
			},
			{
				nationId: 2,
				nationName: 'Uganda',
				wsCompleted: 40,
				wsChurches: 110,
				wsParticipants: 870,
				implGraduated: 20,
				storiesTotal: 30,
			},
		],
		byProgram: [
			{
				programId: 1,
				programName: 'EE Classic',
				wsTotal: 70,
				wsParticipants: 1100,
				implTotal: 40,
				implGraduatedPax: 900,
			},
			{
				programId: 2,
				programName: 'Hope for Kids',
				wsTotal: 50,
				wsParticipants: 750,
				implTotal: 40,
				implGraduatedPax: 750,
			},
		],
		...over,
	};
}

beforeEach(() => {
	window.localStorage?.clear();
	clearScaleCacheForTests();
	FakeChart.instances = [];
	window.Chart = FakeChart as unknown as EemtsChartConstructor;
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	clearScaleCacheForTests();
	delete window.EEMTS_Legacy;
	delete window.EEMTS_GovernanceHub;
	delete window.EEMTS_UI;
	delete window.EEMTS_CONFIG;
	delete window.EEMTS_Auth;
	delete window.Chart;
	document.body.innerHTML = '';
	__resetLegacyStoreForTests();
});

describe('scaleClient', () => {
	it('sends If-None-Match on repeat rollup requests and returns cached data on 304 Not Modified', async () => {
		window.EEMTS_CONFIG = { version: '6.13.0', restUrl: 'https://portal.example.org/wp-json/eemts/v1/', nonce: 'n-1' };
		window.EEMTS_Auth = {
			headers: vi.fn(() => ({ 'X-EEMTS-Session': 'tok-1' })),
		} as unknown as EemtsAuth;

		const summary = makeSummary();
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce({
				ok: true,
				status: 200,
				headers: new Headers({ ETag: '"eemts-r-12-abc"' }),
				json: async () => summary,
			})
			.mockResolvedValueOnce({
				ok: false,
				status: 304,
				headers: new Headers({ ETag: '"eemts-r-12-abc"' }),
			});
		vi.stubGlobal('fetch', fetchMock);

		const first = await fetchRollupSummary({ nation: 'Kenya', year: '2026', programId: 2 });
		expect(first.kpis.ws_participants).toBe(1850);
		expect(fetchMock).toHaveBeenNthCalledWith(
			1,
			'https://portal.example.org/wp-json/eemts/v1/v2/rollups/summary?nation=Kenya&year=2026&programId=2',
			expect.objectContaining({
				method: 'GET',
				credentials: 'same-origin',
				headers: expect.objectContaining({
					'X-WP-Nonce': 'n-1',
					'X-EEMTS-Session': 'tok-1',
				}),
			}),
		);

		const second = await fetchRollupSummary({ nation: 'Kenya', year: '2026', programId: 2 });
		expect(second).toEqual(summary);
		expect(fetchMock).toHaveBeenNthCalledWith(
			2,
			'https://portal.example.org/wp-json/eemts/v1/v2/rollups/summary?nation=Kenya&year=2026&programId=2',
			expect.objectContaining({
				headers: expect.objectContaining({
					'If-None-Match': '"eemts-r-12-abc"',
				}),
			}),
		);
	});

	it('passes cursor and filter query params on paged v2 endpoints and normalizes rows', async () => {
		const fake = makeLegacy();
		const apiSpy = vi.fn(async (path: string) => {
			if (path.startsWith('/v2/workshops')) {
				return {
					items: [{ code: 'KEN-WS-1', program_id: 1, program_name: 'EE Classic', nation_name: 'Kenya', start_date: '2026-05-01', host: 'Grace', status: 'Completed' }],
					nextCursor: 'cur-ws-2',
					hasMore: true,
					limit: 25,
				};
			}
			if (path.startsWith('/v2/implementations')) {
				return {
					items: [{ code: 'KEN-IM-1', program_id: 2, program_name: 'Hope for Kids', nation_name: 'Kenya', start_date: '2026-04-01', church: 'Bethel', status: 'Graduated' }],
					nextCursor: 'cur-im-2',
					hasMore: true,
					limit: 25,
				};
			}
			if (path.startsWith('/v2/stories')) {
				return {
					items: [{ id: 9, record_type: 'workshop', record_code: 'KEN-WS-1', story_title: 'Testimony', nation_name: 'Kenya', program_name: 'EE Classic', created_at: '2026-05-02' }],
					nextCursor: null,
					hasMore: false,
					limit: 24,
				};
			}
			throw new Error(`Unexpected path: ${path}`);
		});
		fake.bridge.apiFetch = apiSpy as unknown as LegacyBridge['apiFetch'];
		window.EEMTS_Legacy = fake.bridge;

		const ws = await fetchPagedWorkshops({
			limit: 25,
			cursor: 'cur-ws-1',
			nation: 'Kenya',
			year: '2026',
			status: 'Completed',
			q: 'Grace',
			programId: 1,
		});
		expect(ws.hasMore).toBe(true);
		expect(ws.nextCursor).toBe('cur-ws-2');
		expect(ws.items[0]?.nation).toBe('Kenya');
		expect(apiSpy).toHaveBeenCalledWith(
			'/v2/workshops?limit=25&cursor=cur-ws-1&nation=Kenya&year=2026&status=Completed&q=Grace&programId=1',
			undefined,
		);

		const im = await fetchPagedImplementations({
			limit: 25,
			cursor: 'cur-im-1',
			nation: 'ALL_REGION',
			year: 'ALL',
			status: 'Graduated',
			q: 'Bethel',
		});
		expect(im.items[0]?.church).toBe('Bethel');
		expect(apiSpy).toHaveBeenCalledWith('/v2/implementations?limit=25&cursor=cur-im-1&status=Graduated&q=Bethel', undefined);

		const st = await fetchPagedStories({
			limit: 24,
			cursor: 'cur-st-1',
			nation: 'Kenya',
			year: '2026',
			q: 'revival',
			programId: 1,
			recordType: 'workshop',
		});
		expect(st.items[0]?.storyTitle).toBe('Testimony');
		expect(apiSpy).toHaveBeenCalledWith(
			'/v2/stories?limit=24&cursor=cur-st-1&nation=Kenya&year=2026&q=revival&programId=1&recordType=workshop',
			undefined,
		);
	});
});

describe('AnalyticsScreen in scaleMode', () => {
	it('renders KPIs and Top Nations from /v2/rollups/summary without state.workshops or state.implementations', async () => {
		const fake = makeLegacy({
			scaleMode: true,
			hasLoadedData: true,
			workshops: [],
			implementations: [],
			activeNation: 'ALL_REGION',
			activeYear: 'ALL',
			programs: [
				{ id: 1, name: 'EE Classic' },
				{ id: 2, name: 'Hope for Kids' },
			],
		});
		const summary = makeSummary();
		fake.bridge.apiFetch = vi.fn(async (path: string) => {
			if (path.startsWith('/v2/rollups/summary')) return summary;
			return { ok: true };
		}) as unknown as LegacyBridge['apiFetch'];
		window.EEMTS_Legacy = fake.bridge;
		window.EEMTS_UI = makeUi();

		render(<AnalyticsScreen />);

		await waitFor(() => {
			expect(screen.getByText('Active workshops (95 completed)')).toBeTruthy();
		});

		// KPI cards come from rollup summary (ws_total 120 - ws_cancelled 5 = 115, participants 1850, churches 240, reached 2200).
		expect(document.querySelector('[data-kpi-key="ws"]')?.textContent).toBe('115');
		expect(document.querySelector('[data-kpi-key="ldr"]')?.textContent).toBe('1,850');
		expect(document.querySelector('[data-kpi-key="chr"]')?.textContent).toBe('240');
		expect(document.querySelector('[data-kpi-key="rch"]')?.textContent).toBe('2,200');

		// Top 10 nations leaderboard renders Kenya & Uganda from byNation without raw record arrays.
		const lbSection = document.querySelector('[data-section="leaderboard"]') as HTMLElement;
		expect(within(lbSection).getAllByText('Kenya').length).toBeGreaterThan(0);
		expect(within(lbSection).getAllByText('Uganda').length).toBeGreaterThan(0);
		expect(within(lbSection).getAllByText('22,980').length).toBeGreaterThan(0); // Kenya score: 130*100 + 980*10 + 25*5 + 55 = 22,980
	});
});

describe('WorkshopsScreen, ImplementationsScreen & StoriesScreen in scaleMode', () => {
	it('WorkshopsScreen loads page 1 from /v2/workshops, appends page 2 on Load more, and passes search/status filters', async () => {
		const fake = makeLegacy({
			scaleMode: true,
			hasLoadedData: true,
			workshops: [],
			activeNation: 'Kenya',
			activeYear: '2026',
			pageSize: 2,
		});
		const apiSpy = vi.fn(async (path: string) => {
			if (path.includes('cursor=ws-cur-1')) {
				return {
					items: [
						{ code: 'KEN-WS-003', programId: 1, programName: 'EE Classic', nation: 'Kenya', startDate: '2026-04-01', host: 'Zion Chapel', location: 'Mombasa', churches: 3, participants: 18, status: 'Completed', storyCount: 1 },
					],
					nextCursor: null,
					hasMore: false,
					limit: 2,
				};
			}
			return {
				items: [
					{ code: 'KEN-WS-001', programId: 1, programName: 'EE Classic', nation: 'Kenya', startDate: '2026-06-01', host: 'Grace Chapel', location: 'Nairobi', churches: 4, participants: 24, status: 'Completed', storyCount: 1 },
					{ code: 'KEN-WS-002', programId: 1, programName: 'EE Classic', nation: 'Kenya', startDate: '2026-05-01', host: 'Hope Chapel', location: 'Nakuru', churches: 2, participants: 12, status: 'Scheduled', storyCount: 0 },
				],
				nextCursor: 'ws-cur-1',
				hasMore: true,
				limit: 2,
			};
		});
		fake.bridge.apiFetch = apiSpy as unknown as LegacyBridge['apiFetch'];
		window.EEMTS_Legacy = fake.bridge;
		window.EEMTS_UI = makeUi();

		render(<WorkshopsScreen />);

		await waitFor(() => {
			expect(screen.getByText('KEN-WS-001')).toBeTruthy();
		});
		expect(screen.getByText('KEN-WS-002')).toBeTruthy();
		expect(screen.getByText('Showing 2 records')).toBeTruthy();

		// Click "Load more" -> appends page 2 cleanly.
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
		});
		await waitFor(() => {
			expect(screen.getByText('KEN-WS-003')).toBeTruthy();
		});
		expect(screen.getByText('Showing 3 records')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();

		// Change status filter and search query -> passes filters to /v2/workshops.
		fireEvent.click(screen.getByRole('button', { name: 'Filter by status' }));
		fireEvent.click(screen.getByRole('menuitemradio', { name: 'Completed' }));
		fireEvent.change(screen.getByLabelText('Search workshops'), { target: { value: 'Grace' } });

		await waitFor(
			() => {
				const calls = apiSpy.mock.calls.map((c) => String(c[0]));
				expect(calls.some((p) => p.includes('/v2/workshops?') && p.includes('status=Completed') && p.includes('q=Grace'))).toBe(true);
			},
			{ timeout: 1500 },
		);
	});

	it('ImplementationsScreen loads page 1 from /v2/implementations, appends page 2 on Load more, and passes search/status filters', async () => {
		const fake = makeLegacy({
			scaleMode: true,
			hasLoadedData: true,
			implementations: [],
			activeNation: 'Kenya',
			activeYear: '2026',
			pageSize: 2,
		});
		const apiSpy = vi.fn(async (path: string) => {
			if (path.includes('cursor=im-cur-1')) {
				return {
					items: [
						{ code: 'KEN-IM-003', programId: 2, programName: 'Hope for Kids', nation: 'Kenya', startDate: '2026-03-01', church: 'Faith Church', location: 'Eldoret', status: 'Graduated', gradChildren: 20, storyCount: 1 },
					],
					nextCursor: null,
					hasMore: false,
					limit: 2,
				};
			}
			return {
				items: [
					{ code: 'KEN-IM-001', programId: 2, programName: 'Hope for Kids', nation: 'Kenya', startDate: '2026-05-01', church: 'Bethel Church', location: 'Nairobi', status: 'Currently Ongoing', actualEnrolled: 30, storyCount: 1 },
					{ code: 'KEN-IM-002', programId: 2, programName: 'Hope for Kids', nation: 'Kenya', startDate: '2026-04-01', church: 'Calvary Church', location: 'Kisumu', status: 'Graduated', gradChildren: 25, storyCount: 1 },
				],
				nextCursor: 'im-cur-1',
				hasMore: true,
				limit: 2,
			};
		});
		fake.bridge.apiFetch = apiSpy as unknown as LegacyBridge['apiFetch'];
		window.EEMTS_Legacy = fake.bridge;
		window.EEMTS_UI = makeUi();

		render(<ImplementationsScreen />);

		await waitFor(() => {
			expect(screen.getByText('KEN-IM-001')).toBeTruthy();
		});
		expect(screen.getByText('KEN-IM-002')).toBeTruthy();

		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
		});
		await waitFor(() => {
			expect(screen.getByText('KEN-IM-003')).toBeTruthy();
		});
		expect(screen.getByText('Showing 3 records')).toBeTruthy();

		fireEvent.click(screen.getByRole('button', { name: 'Filter by status' }));
		fireEvent.click(screen.getByRole('menuitemradio', { name: 'Graduated' }));
		fireEvent.change(screen.getByLabelText('Search implementations'), { target: { value: 'Faith' } });

		await waitFor(
			() => {
				const calls = apiSpy.mock.calls.map((c) => String(c[0]));
				expect(calls.some((p) => p.includes('/v2/implementations?') && p.includes('status=Graduated') && p.includes('q=Faith'))).toBe(true);
			},
			{ timeout: 1500 },
		);
	});

	it('StoriesScreen loads page 1 from /v2/stories, appends page 2 on Load more, and passes search/type filters', async () => {
		const fake = makeLegacy({
			scaleMode: true,
			hasLoadedData: true,
			context: { isAdmin: true },
			activeNation: 'Kenya',
			activeYear: '2026',
		});
		const hub = makeGovernanceHub(null);
		const apiSpy = vi.fn(async (path: string) => {
			if (path.includes('cursor=st-cur-1')) {
				return {
					items: [
						{ id: 103, recordType: 'workshop', recordCode: 'KEN-WS-103', storyTitle: 'Story Three', nationName: 'Kenya', programName: 'EE Classic', hostChurch: 'Zion', storyDate: '2026-04-01', consentStatus: 'yes', isFeatured: false, createdAt: '2026-04-01' },
					],
					nextCursor: null,
					hasMore: false,
					limit: 24,
				};
			}
			return {
				items: [
					{ id: 101, recordType: 'workshop', recordCode: 'KEN-WS-101', storyTitle: 'Story One', nationName: 'Kenya', programName: 'EE Classic', hostChurch: 'Grace', storyDate: '2026-06-01', coverUrl: '/m/101.jpg', coverMime: 'image/jpeg', consentStatus: 'yes', isFeatured: false, createdAt: '2026-06-01' },
					{ id: 102, recordType: 'implementation', recordCode: 'KEN-IM-102', storyTitle: 'Story Two', nationName: 'Kenya', programName: 'Hope for Kids', hostChurch: 'Bethel', storyDate: '2026-05-01', consentStatus: 'yes', isFeatured: false, createdAt: '2026-05-01' },
				],
				nextCursor: 'st-cur-1',
				hasMore: true,
				limit: 24,
			};
		});
		fake.bridge.apiFetch = apiSpy as unknown as LegacyBridge['apiFetch'];
		window.EEMTS_Legacy = fake.bridge;
		window.EEMTS_GovernanceHub = hub as unknown as GovernanceHub;
		window.EEMTS_UI = makeUi();

		render(<StoriesScreen />);

		await waitFor(() => {
			expect(screen.getByText('Story One')).toBeTruthy();
		});
		expect(screen.getByText('Story Two')).toBeTruthy();

		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
		});
		await waitFor(() => {
			expect(screen.getByText('Story Three')).toBeTruthy();
		});
		expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();

		// Switch kind segment to Workshops (recordType=workshop) and search.
		fireEvent.click(screen.getByRole('button', { name: 'Workshops' }));
		fireEvent.change(screen.getByLabelText('Search stories'), { target: { value: 'revival' } });

		await waitFor(
			() => {
				const calls = apiSpy.mock.calls.map((c) => String(c[0]));
				expect(calls.some((p) => p.includes('/v2/stories?') && p.includes('recordType=workshop') && p.includes('q=revival'))).toBe(true);
			},
			{ timeout: 1500 },
		);
	});

	it('WorkshopsScreen, ImplementationsScreen & StoriesScreen discard stale Load more responses after rapid filter changes', async () => {
		const deferred = <T,>() => {
			let resolve!: (v: T) => void;
			const promise = new Promise<T>((res) => {
				resolve = res;
			});
			return { promise, resolve };
		};

		// 1. WorkshopsScreen
		{
			const fake = makeLegacy({ scaleMode: true, hasLoadedData: true, workshops: [], activeNation: 'ALL_REGION', activeYear: 'ALL', pageSize: 2 });
			const p1All = deferred<Record<string, unknown>>();
			const p2All = deferred<Record<string, unknown>>();
			const p1Comp = deferred<Record<string, unknown>>();
			fake.bridge.apiFetch = vi.fn((path: string) => {
				if (path.includes('status=Completed')) return p1Comp.promise;
				if (path.includes('cursor=c1')) return p2All.promise;
				return p1All.promise;
			}) as unknown as LegacyBridge['apiFetch'];
			window.EEMTS_Legacy = fake.bridge;
			window.EEMTS_UI = makeUi();

			render(<WorkshopsScreen />);
			await act(async () => {
				p1All.resolve({
					items: [{ id: 10, code: 'WS-10', nation: 'Kenya', programName: 'EE', status: 'Scheduled', startDate: '2026-05-01' }],
					nextCursor: 'c1',
					hasMore: true,
					limit: 2,
				});
			});
			fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
			fireEvent.click(screen.getByRole('button', { name: 'Filter by status' }));
			fireEvent.click(screen.getByRole('menuitemradio', { name: 'Completed' }));
			await act(async () => {
				p1Comp.resolve({
					items: [{ id: 8, code: 'WS-8-COMP', nation: 'Kenya', programName: 'EE', status: 'Completed', startDate: '2026-03-01' }],
					nextCursor: null,
					hasMore: false,
					limit: 2,
				});
			});
			await act(async () => {
				p2All.resolve({
					items: [{ id: 7, code: 'WS-7-STALE', nation: 'Kenya', programName: 'EE', status: 'Scheduled', startDate: '2026-02-01' }],
					nextCursor: 'c2',
					hasMore: true,
					limit: 2,
				});
			});
			expect(screen.getByText('WS-8-COMP')).toBeTruthy();
			expect(screen.queryByText('WS-7-STALE')).toBeNull();
			cleanup();
			__resetLegacyStoreForTests();
		}

		// 2. ImplementationsScreen
		{
			const fake = makeLegacy({ scaleMode: true, hasLoadedData: true, implementations: [], activeNation: 'ALL_REGION', activeYear: 'ALL', pageSize: 2 });
			const p1All = deferred<Record<string, unknown>>();
			const p2All = deferred<Record<string, unknown>>();
			const p1Grad = deferred<Record<string, unknown>>();
			fake.bridge.apiFetch = vi.fn((path: string) => {
				if (path.includes('status=Graduated')) return p1Grad.promise;
				if (path.includes('cursor=c1')) return p2All.promise;
				return p1All.promise;
			}) as unknown as LegacyBridge['apiFetch'];
			window.EEMTS_Legacy = fake.bridge;
			window.EEMTS_UI = makeUi();

			render(<ImplementationsScreen />);
			await act(async () => {
				p1All.resolve({
					items: [{ id: 10, code: 'IM-10', nation: 'Kenya', programName: 'HFK', status: 'Scheduled', startDate: '2026-05-01' }],
					nextCursor: 'c1',
					hasMore: true,
					limit: 2,
				});
			});
			fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
			fireEvent.click(screen.getByRole('button', { name: 'Filter by status' }));
			fireEvent.click(screen.getByRole('menuitemradio', { name: 'Graduated' }));
			await act(async () => {
				p1Grad.resolve({
					items: [{ id: 8, code: 'IM-8-GRAD', nation: 'Kenya', programName: 'HFK', status: 'Graduated', startDate: '2026-03-01' }],
					nextCursor: null,
					hasMore: false,
					limit: 2,
				});
			});
			await act(async () => {
				p2All.resolve({
					items: [{ id: 7, code: 'IM-7-STALE', nation: 'Kenya', programName: 'HFK', status: 'Scheduled', startDate: '2026-02-01' }],
					nextCursor: 'c2',
					hasMore: true,
					limit: 2,
				});
			});
			expect(screen.getByText('IM-8-GRAD')).toBeTruthy();
			expect(screen.queryByText('IM-7-STALE')).toBeNull();
			cleanup();
			__resetLegacyStoreForTests();
		}

		// 3. StoriesScreen
		{
			const fake = makeLegacy({ scaleMode: true, hasLoadedData: true, context: { isAdmin: true }, activeNation: 'ALL_REGION', activeYear: 'ALL' });
			const hub = makeGovernanceHub(null);
			const p1All = deferred<Record<string, unknown>>();
			const p2All = deferred<Record<string, unknown>>();
			const p1Ws = deferred<Record<string, unknown>>();
			fake.bridge.apiFetch = vi.fn((path: string) => {
				if (path.includes('recordType=workshop')) return p1Ws.promise;
				if (path.includes('cursor=c1')) return p2All.promise;
				return p1All.promise;
			}) as unknown as LegacyBridge['apiFetch'];
			window.EEMTS_Legacy = fake.bridge;
			window.EEMTS_GovernanceHub = hub as unknown as GovernanceHub;
			window.EEMTS_UI = makeUi();

			render(<StoriesScreen />);
			await act(async () => {
				p1All.resolve({
					items: [
						{ id: 100, recordType: 'standalone', recordCode: 'ST-100', storyTitle: 'Cover Story', nationName: 'Kenya', programId: 1, programName: 'EE', storyDate: '2026-05-01', createdAt: '2026-05-01' },
						{ id: 99, recordType: 'standalone', recordCode: 'ST-99', storyTitle: 'Second Story', nationName: 'Kenya', programId: 1, programName: 'EE', storyDate: '2026-04-01', createdAt: '2026-04-01' },
					],
					nextCursor: 'c1',
					hasMore: true,
					limit: 24,
				});
			});
			fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
			fireEvent.click(screen.getByRole('button', { name: 'Workshops' }));
			await act(async () => {
				p1Ws.resolve({
					items: [{ id: 88, recordType: 'workshop', recordCode: 'WS-88', storyTitle: 'WS Story', nationName: 'Kenya', programId: 1, programName: 'EE', storyDate: '2026-03-01', createdAt: '2026-03-01' }],
					nextCursor: null,
					hasMore: false,
					limit: 24,
				});
			});
			await act(async () => {
				p2All.resolve({
					items: [{ id: 77, recordType: 'standalone', recordCode: 'ST-77-STALE', storyTitle: 'Stale Standalone Story', nationName: 'Kenya', programId: 1, programName: 'EE', storyDate: '2026-02-01', createdAt: '2026-02-01' }],
					nextCursor: 'c2',
					hasMore: true,
					limit: 24,
				});
			});
			expect(screen.getByText('WS Story')).toBeTruthy();
			expect(screen.queryByText('Stale Standalone Story')).toBeNull();
		}
	});
});
