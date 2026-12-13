import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Runs the real legacy assets/js/offline-queue.js against a small in-memory
 * IndexedDB, so the replay rules that decide whether a fieldworker's queued
 * submission is kept or deleted are tested as shipped.
 */
const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../eemts-ministry-tracker');
const SOURCE = readFileSync(resolve(pluginDir, 'assets/js/offline-queue.js'), 'utf8');

type Row = Record<string, unknown> & { id?: number };

function fakeIndexedDb() {
	const stores = new Map<string, Map<unknown, Row>>();
	const keyPaths = new Map<string, string>();
	let nextId = 1;
	const db = {
		objectStoreNames: { contains: (n: string) => stores.has(n) },
		createObjectStore(name: string, opts: { keyPath: string }) {
			stores.set(name, new Map());
			keyPaths.set(name, opts.keyPath);
		},
		transaction(name: string) {
			const tx: { oncomplete?: () => void; onerror?: () => void; objectStore: (n: string) => unknown } = {
				objectStore: () => {
					const store = stores.get(name)!;
					const keyPath = keyPaths.get(name)!;
					const done = <T>(result: T) => {
						const req: { result?: T; onsuccess?: () => void } = {};
						queueMicrotask(() => {
							req.result = result;
							req.onsuccess?.();
							tx.oncomplete?.();
						});
						return req;
					};
					return {
						add: (row: Row) => {
							const id = nextId++;
							store.set(id, { ...row, [keyPath]: id });
							return done(id);
						},
						put: (row: Row) => {
							store.set(row[keyPath], { ...row });
							return done(row[keyPath]);
						},
						getAll: () => done([...store.values()].map((r) => ({ ...r }))),
						delete: (key: unknown) => {
							store.delete(key);
							return done(undefined);
						},
					};
				},
			};
			return tx;
		},
	};
	return {
		stores,
		open() {
			const req: { result?: typeof db; onupgradeneeded?: () => void; onsuccess?: () => void } = {};
			queueMicrotask(() => {
				req.result = db;
				req.onupgradeneeded?.();
				req.onsuccess?.();
			});
			return req;
		},
	};
}

type Offline = {
	enqueue: (endpoint: string, payload: Record<string, unknown>) => Promise<void>;
	flushQueue: (post: (endpoint: string, payload: unknown) => Promise<unknown>, onSynced?: () => void) => Promise<void>;
};

let idb: ReturnType<typeof fakeIndexedDb>;
let offline: Offline;
const toast = vi.fn();
const pending = () => [...(idb.stores.get('pending_ops')?.values() ?? [])];
const httpError = (status: number, code = '') => Object.assign(new Error(`HTTP ${status}`), { status, code });

beforeEach(async () => {
	idb = fakeIndexedDb();
	vi.stubGlobal('indexedDB', idb);
	toast.mockClear();
	(window as unknown as { EEMTS_UI: unknown }).EEMTS_UI = { toast };
	new Function(SOURCE)();
	offline = (window as unknown as { EEMTS_Offline: Offline }).EEMTS_Offline;
	await offline.enqueue('/workshops', { code: 'KEN-WS-001' });
	await offline.enqueue('/implementations', { code: 'KEN-IM-001' });
});

afterEach(() => {
	vi.unstubAllGlobals();
	delete (window as unknown as { EEMTS_Offline?: unknown }).EEMTS_Offline;
	delete (window as unknown as { EEMTS_UI?: unknown }).EEMTS_UI;
});

describe('offline queue replay (assets/js/offline-queue.js)', () => {
	it('replays and removes each queued submission on success', async () => {
		const post = vi.fn(async (_endpoint: string, _payload: unknown) => ({ ok: true }));
		await offline.flushQueue(post);
		expect(post.mock.calls.map((c) => c[0])).toEqual(['/workshops', '/implementations']);
		expect(pending()).toEqual([]);
		expect(toast).toHaveBeenCalledWith('Synced 2 offline submission(s) to server.', 'success');
	});

	it('keeps every queued submission and pauses when the session expired (401)', async () => {
		const post = vi.fn(async () => {
			throw httpError(401);
		});
		await offline.flushQueue(post);
		expect(post).toHaveBeenCalledTimes(1);
		expect(pending().map((r) => r.endpoint)).toEqual(['/workshops', '/implementations']);
		expect(toast).toHaveBeenCalledWith('Sign in again to sync 2 queued offline item(s). They are kept on this device.', 'warning');
	});

	it('keeps the queue on an expired CSRF token or nonce (403)', async () => {
		await offline.flushQueue(async () => {
			throw httpError(403, 'eemts_csrf_invalid');
		});
		await offline.flushQueue(async () => {
			throw httpError(403, 'rest_cookie_invalid_nonce');
		});
		expect(pending()).toHaveLength(2);
	});

	it('still clears a submission the server refuses for good (permission 403)', async () => {
		const post = vi.fn(async (endpoint: string) => {
			if (endpoint === '/workshops') throw httpError(403);
			return { ok: true };
		});
		await offline.flushQueue(post);
		expect(pending()).toEqual([]);
		expect(toast).toHaveBeenCalledWith('1 queued offline item(s) could not be accepted by the server and were cleared.', 'warning');
	});

	it('replays each submission once when flushes overlap', async () => {
		const post = vi.fn(async () => ({ ok: true }));
		await Promise.all([offline.flushQueue(post), offline.flushQueue(post), offline.flushQueue(post)]);
		expect(post).toHaveBeenCalledTimes(2);
		expect(pending()).toEqual([]);
	});
});
