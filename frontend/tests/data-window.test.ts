import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { windowedAllTimeLabel } from '../src/chrome/chromeHelpers';
import type { LegacyState } from '../src/legacy';
import { initStateRuntime } from '../src/runtime/state';

/** 6.9.6 (audit P2-7): /data loads recent years first, and labels must not claim "All Time" then. */
describe('windowedAllTimeLabel', () => {
	const base = { programs: [], activeContinent: '', activeRegion: '', activeNation: '', activeYear: 'ALL', activeProgramId: 0 } as unknown as LegacyState;

	it('says which years the figures cover while older years are not loaded', () => {
		expect(windowedAllTimeLabel({ ...base, dataWindow: { from: '2022-01-01', olderYears: ['2019'] } })).toBe('Since 2022');
	});

	it('says All Time when nothing is left out', () => {
		expect(windowedAllTimeLabel(base)).toBe('All Time');
		expect(windowedAllTimeLabel({ ...base, dataWindow: { from: '2022-01-01', olderYears: [] } })).toBe('All Time');
		expect(windowedAllTimeLabel({ ...base, loadAllYears: true, dataWindow: { from: '', olderYears: [] } })).toBe('All Time');
	});
});

/** R1.5 client: /data conditional If-None-Match / 304 session cache and write invalidation. */
describe('client /data conditional ETag / 304 cache', () => {
	const originalFetch = globalThis.fetch;
	const originalLocation = window.location;

	function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
		return new Response(status === 304 ? null : JSON.stringify(body), {
			status,
			headers: { 'Content-Type': 'application/json', ...headers },
		});
	}

	beforeEach(() => {
		window.EEMTS_CONFIG = {
			version: '6.13.0',
			restUrl: 'https://example.test/wp-json/eemts/v1',
			nonce: 'nonce-1',
		};
		window.EEMTS_Auth = {
			headers: () => ({}),
			getToken: () => '',
			getCsrf: () => '',
			getCacheScope: () => 'u1',
		};
		window.EEMTS_UI = {
			escapeHtml: (v: unknown) => String(v ?? ''),
			toast: vi.fn(),
			renderNationBadge: (n: string) => n,
			getNationIso2: () => '',
			confirmDialog: vi.fn(async () => true),
			setWorldNations: vi.fn(),
		};
		window.EEMTS_I18N = {
			d: (s: string) => s,
			t: (s: string) => s,
			getLocale: () => 'en-US',
			translateDynamic: vi.fn(async () => {}),
			translateDomTree: vi.fn(async () => {}),
		};
		window.EEMTS_Offline = {
			getRefused: vi.fn(async () => []),
			retryRefused: vi.fn(async () => null),
			discardRefused: vi.fn(async () => {}),
			describeItem: () => ({ label: '', details: '' }),
			saveReadCache: vi.fn(async () => {}),
			loadReadCache: vi.fn(async () => null),
			clearReadCache: vi.fn(async () => {}),
			clearAllUserData: vi.fn(async () => {}),
			setPoster: vi.fn(),
			renderStatus: vi.fn(async () => {}),
		};
		initStateRuntime(true);
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
		Object.defineProperty(window, 'location', { value: originalLocation, configurable: true });
		delete window.EEMTS_Legacy;
		delete window.EEMTS_CONFIG;
		delete window.EEMTS_Auth;
		delete window.EEMTS_UI;
		delete window.EEMTS_I18N;
		delete window.EEMTS_Offline;
	});

	it('sends If-None-Match, reuses cached payload on 304, updates ETag on 200, and clears on writes and sign-out', async () => {
		const dataHeadersSeen: Array<string | undefined> = [];
		let dataMode: 'v1' | '304' | 'v2' | 'v3' = 'v1';

		globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
			const url = String(input);
			const headers = (init?.headers || {}) as Record<string, string>;
			if (url.includes('/eemts/v1/data')) {
				dataHeadersSeen.push(headers['If-None-Match']);
				if (dataMode === '304') {
					return jsonResponse(null, 304, { ETag: '"etag-v1"' });
				}
				if (dataMode === 'v2') {
					return jsonResponse(
						{ workshops: [{ code: 'WS-2', status: 'Completed' }], implementations: [], window: { from: '2022-01-01', olderYears: [] } },
						200,
						{ ETag: '"etag-v2"' },
					);
				}
				if (dataMode === 'v3') {
					return jsonResponse(
						{ workshops: [{ code: 'WS-3', status: 'Scheduled' }], implementations: [], window: { from: '2022-01-01', olderYears: [] } },
						200,
						{ ETag: '"etag-v3"' },
					);
				}
				return jsonResponse(
					{ workshops: [{ code: 'WS-1', status: 'Scheduled' }], implementations: [], window: { from: '2022-01-01', olderYears: [] } },
					200,
					{ ETag: '"etag-v1"' },
				);
			}
			if (url.includes('/eemts/v1/inventory/restock')) return jsonResponse({ requests: [] });
			if (url.includes('/eemts/v1/inventory')) return jsonResponse({ byProgram: [], totals: {} });
			if (url.includes('/eemts/v1/strategic-plan')) return jsonResponse(null);
			if (url.includes('/eemts/v1/deep-hierarchy')) return jsonResponse({});
			return jsonResponse({ ok: true });
		}) as unknown as typeof fetch;

		const legacy = window.EEMTS_Legacy!;

		// 1. Initial load: no If-None-Match, caches ETag "etag-v1" and WS-1.
		await legacy.refreshWorkspace();
		expect(dataHeadersSeen[0]).toBeUndefined();
		expect(legacy.getState().workshops[0]?.code).toBe('WS-1');

		// 2. Refresh with 304 Not Modified: sends If-None-Match: "etag-v1", reuses cached WS-1.
		dataMode = '304';
		await legacy.refreshWorkspace();
		expect(dataHeadersSeen[1]).toBe('"etag-v1"');
		expect(legacy.getState().workshops[0]?.code).toBe('WS-1');

		// 3. Server has new data (200 with ETag "etag-v2"): updates cache and state to WS-2.
		dataMode = 'v2';
		await legacy.refreshWorkspace();
		expect(dataHeadersSeen[2]).toBe('"etag-v1"');
		expect(legacy.getState().workshops[0]?.code).toBe('WS-2');

		// 4. Subsequent 304 sends updated "etag-v2".
		dataMode = '304';
		await legacy.refreshWorkspace();
		expect(dataHeadersSeen[3]).toBe('"etag-v2"');
		expect(legacy.getState().workshops[0]?.code).toBe('WS-2');

		// 5. Local write mutation invalidates /data ETag cache -> next refresh omits If-None-Match.
		await legacy.apiFetch('/workshops', { method: 'POST', body: JSON.stringify({ host: 'Grace' }) });
		dataMode = 'v3';
		await legacy.refreshWorkspace();
		expect(dataHeadersSeen[4]).toBeUndefined();
		expect(legacy.getState().workshops[0]?.code).toBe('WS-3');

		// 6. Sign-out also invalidates /data ETag cache.
		const reloadMock = vi.fn();
		Object.defineProperty(window, 'location', {
			value: { href: 'https://example.test/', search: '', pathname: '/', reload: reloadMock },
			configurable: true,
		});
		legacy.auth?.signOut();
		await vi.waitFor(() => expect(reloadMock).toHaveBeenCalledTimes(1));
		await legacy.refreshWorkspace();
		expect(dataHeadersSeen[5]).toBeUndefined();
	});

	it('preserves apiFetch error throwing on non-OK HTTP responses', async () => {
		globalThis.fetch = vi.fn(async () =>
			jsonResponse({ error: 'Validation failed', code: 'BAD_INPUT' }, 422),
		) as unknown as typeof fetch;

		await expect(window.EEMTS_Legacy!.apiFetch('/workshops', { method: 'POST', body: '{}' })).rejects.toMatchObject({
			message: 'Validation failed',
			status: 422,
			code: 'BAD_INPUT',
		});
	});
});
