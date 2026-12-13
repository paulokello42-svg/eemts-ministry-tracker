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

type Summary = { synced: number; refused: number; failed: number; remaining: number; pausedForAuth: boolean; offline: boolean };
type Offline = {
	enqueue: (endpoint: string, payload: Record<string, unknown>) => Promise<void>;
	flushQueue: (post: (endpoint: string, payload: unknown) => Promise<unknown>, onSynced?: () => void) => Promise<Summary>;
	renderStatus: () => Promise<void>;
	setPoster: (post: (endpoint: string, payload: unknown) => Promise<unknown>, onSynced?: () => void) => void;
	getRefused: () => Promise<Row[]>;
	describeItem: (item: Row) => { label: string; details: string };
};

let idb: ReturnType<typeof fakeIndexedDb>;
let offline: Offline;
const toast = vi.fn();
const pending = () => [...(idb.stores.get('pending_ops')?.values() ?? [])];
const httpError = (status: number, code = '') => Object.assign(new Error(`HTTP ${status}`), { status, code });

for (const file of ['assets/js/offline-queue.js', 'assets/js/offline-queue.min.js']) {
	describe(`offline queue replay (${file})`, () => {
		beforeEach(async () => {
			idb = fakeIndexedDb();
			vi.stubGlobal('indexedDB', idb);
			toast.mockClear();
			(window as unknown as { EEMTS_UI: unknown }).EEMTS_UI = { toast };
			new Function(readFileSync(resolve(pluginDir, file), 'utf8'))();
			offline = (window as unknown as { EEMTS_Offline: Offline }).EEMTS_Offline;
			await offline.enqueue('/workshops', { code: 'KEN-WS-001' });
			await offline.enqueue('/implementations', { code: 'KEN-IM-001' });
		});

		afterEach(() => {
			vi.unstubAllGlobals();
			delete (window as unknown as { EEMTS_Offline?: unknown }).EEMTS_Offline;
			delete (window as unknown as { EEMTS_UI?: unknown }).EEMTS_UI;
		});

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

		it('keeps a submission the server refuses for good, for review, and stops sending it', async () => {
			const post = vi.fn(async (endpoint: string) => {
				if (endpoint === '/workshops') throw httpError(400);
				return { ok: true };
			});
			const summary = await offline.flushQueue(post);
			expect(summary).toMatchObject({ synced: 1, refused: 1, remaining: 0 });
			expect(pending().map((r) => [r.endpoint, r.refused, r.refusedStatus, r.refusedMessage])).toEqual([['/workshops', true, 400, 'HTTP 400']]);
			expect((pending()[0]!.payload as Record<string, unknown>).code).toBe('KEN-WS-001');
			expect(toast).toHaveBeenCalledWith('The server refused 1 offline item(s). They are kept on this device: open Review in the sync bar to see why.', 'warning');
			post.mockClear();
			expect(await offline.flushQueue(post)).toMatchObject({ synced: 0, refused: 0, remaining: 0 });
			expect(post).not.toHaveBeenCalled();
		});

		it('replays each submission once when flushes overlap', async () => {
			const post = vi.fn(async () => ({ ok: true }));
			await Promise.all([offline.flushQueue(post), offline.flushQueue(post), offline.flushQueue(post)]);
			expect(post).toHaveBeenCalledTimes(2);
			expect(pending()).toEqual([]);
		});

		it('never deletes a submission for lost connections, however many times they fail', async () => {
			const post = vi.fn(async () => {
				throw new TypeError('Failed to fetch');
			});
			for (let i = 0; i < 6; i++) await offline.flushQueue(post);
			// No HTTP answer: the run stops at the first item instead of failing the rest the same way.
			expect(post).toHaveBeenCalledTimes(6);
			expect(pending().map((r) => [r.endpoint, r.attempts, r.lastError])).toEqual([
				['/workshops', 6, 'Failed to fetch'],
				['/implementations', undefined, undefined],
			]);
			expect(toast).toHaveBeenLastCalledWith('2 offline item(s) could not be sent yet. They are kept on this device and will be sent when the connection allows.', 'warning');
			expect(toast).not.toHaveBeenCalledWith(expect.stringContaining('were cleared'), 'warning');
		});

		it('keeps a submission through server errors, timeouts and rate limits, and still sends the others', async () => {
			for (const status of [500, 502, 503, 408, 429]) {
				const post = vi.fn(async (endpoint: string) => {
					if (endpoint === '/workshops') throw httpError(status);
					return { ok: true };
				});
				const summary = await offline.flushQueue(post);
				expect(post, `status ${status}`).toHaveBeenCalledTimes(status === 500 ? 2 : 1);
				expect(summary).toMatchObject({ failed: 1, refused: 0, remaining: 1 });
			}
			expect(pending().map((r) => [r.endpoint, r.attempts])).toEqual([['/workshops', 5]]);
		});

		it('keeps one copy with the same idempotency key when the connection drops mid-replay', async () => {
			const original = pending()[0]!.idempotencyKey;
			expect(original).toBeTruthy();
			// state.js apiFetch queues a POST made while offline and answers { queued: true }.
			const post = vi.fn(async (endpoint: string, payload: unknown) => {
				await offline.enqueue(endpoint, payload as Record<string, unknown>);
				return { queued: true };
			});
			const summary = await offline.flushQueue(post);
			expect(post).toHaveBeenCalledTimes(1);
			expect(summary).toMatchObject({ synced: 0, offline: true, remaining: 2 });
			const rows = pending();
			expect(rows.map((r) => r.endpoint).sort()).toEqual(['/implementations', '/workshops']);
			const copy = rows.find((r) => r.endpoint === '/workshops')!;
			expect(copy.idempotencyKey).toBe(original);
			expect((copy.payload as Record<string, unknown>).idempotencyKey).toBe(original);
			expect(toast).not.toHaveBeenCalledWith(expect.stringContaining('Synced'), 'success');
		});

		it('keeps an idempotency key the caller already sent', async () => {
			await offline.enqueue('/inventory/restock', { quantity: 40, idempotencyKey: 'rs-form-key' });
			const row = pending().find((r) => r.endpoint === '/inventory/restock')!;
			expect(row.idempotencyKey).toBe('rs-form-key');
			expect(row.payload).toEqual({ quantity: 40, idempotencyKey: 'rs-form-key' });
		});

		it('reports what happened, including when the device is offline', async () => {
			expect(await offline.flushQueue(async () => ({ ok: true }))).toEqual({ synced: 2, refused: 0, failed: 0, remaining: 0, pausedForAuth: false, offline: false });
			await offline.enqueue('/workshops', { code: 'KEN-WS-002' });
			vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
			const post = vi.fn();
			expect(await offline.flushQueue(post)).toMatchObject({ offline: true, synced: 0 });
			expect(post).not.toHaveBeenCalled();
			expect(pending()).toHaveLength(1);
		});

		it('shows the last error in the sync banner as text', async () => {
			document.body.innerHTML = '<div id="eemts-low-conn-bar"></div>';
			await offline.flushQueue(async () => {
				throw Object.assign(new Error('Server <b>busy</b>'), { status: 503 });
			});
			const bar = document.getElementById('eemts-low-conn-bar')!;
			expect(bar.textContent).toContain('2 offline item(s) waiting to sync.');
			expect(bar.textContent).toContain('Last try: Server <b>busy</b>');
			expect(bar.querySelector('b')).toBeNull();
			document.body.innerHTML = '';
		});

		describe('review of refused items', () => {
			const refuseWorkshop = async () => {
				await offline.flushQueue(async (endpoint: string) => {
					if (endpoint === '/workshops') throw Object.assign(new Error('Start date <i>must</i> be before the end date.'), { status: 400 });
					return { ok: true };
				});
			};
			const list = () => document.getElementById('eemts-offline-review-list')!;
			const card = () => list().querySelector<HTMLElement>('[data-offline-id]');
			const act = (name: string) => card()!.querySelector<HTMLButtonElement>(`[data-offline-act="${name}"]`)!;

			beforeEach(() => {
				document.body.innerHTML = '<div id="eemts-low-conn-bar"></div><div id="eemtsOfflineReviewModal"><div id="eemts-offline-review-list"></div></div>';
			});
			afterEach(() => {
				document.body.innerHTML = '';
			});

			it('describes items in words', () => {
				expect(offline.describeItem({ endpoint: '/workshops', payload: { code: 'KEN-WS-001', nation: 'Kenya', startDate: '2026-03-02' } })).toEqual({ label: 'Workshop', details: 'KEN-WS-001 · Kenya · 2026-03-02' });
				expect(offline.describeItem({ endpoint: '/inventory/restock', payload: { nation: 'Kenya', quantity: 1500, materialType: 'AB' } })).toEqual({ label: 'Hope for Kids restock request', details: 'Kenya · 1,500 AB' });
				expect(offline.describeItem({ endpoint: '/stories/workshop/KEN-WS-001', payload: {} }).label).toBe('Story');
				expect(offline.describeItem({ endpoint: '/somewhere/new', payload: {} }).label).toBe('/somewhere/new');
			});

			it('puts a Review button in the sync bar and lists each refused item with its reason, as text', async () => {
				await refuseWorkshop();
				const bar = document.getElementById('eemts-low-conn-bar')!;
				expect(bar.style.display).toBe('flex');
				expect(bar.textContent).toContain('The server refused 1 offline item(s).');
				document.getElementById('btn-offline-review')!.click();
				await vi.waitFor(() => expect(card()).not.toBeNull());
				expect(card()!.textContent).toContain('Workshop · KEN-WS-001');
				expect(card()!.textContent).toContain('Reason: Start date <i>must</i> be before the end date.');
				expect(card()!.querySelector('i')).toBeNull();
				expect(card()!.textContent).toContain('Refused (400)');
				expect(act('retry').getAttribute('aria-label')).toBe('Try sending Workshop · KEN-WS-001 again');
			});

			it('downloads a copy with the data and the reason', async () => {
				await refuseWorkshop();
				let blob: Blob | null = null;
				vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => ((blob = b), 'blob:eemts')), revokeObjectURL: vi.fn() }));
				const clicked: string[] = [];
				vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
					clicked.push(this.download);
				});
				document.getElementById('btn-offline-review')!.click();
				await vi.waitFor(() => expect(card()).not.toBeNull());
				act('download').click();
				await vi.waitFor(() => expect(clicked).toEqual(['eemts-offline-workshop-ken-ws-001.json']));
				const json = JSON.parse(await blob!.text());
				expect(json).toMatchObject({ what: 'Workshop', endpoint: '/workshops', refusedStatus: 400, reason: 'Start date <i>must</i> be before the end date.', data: { code: 'KEN-WS-001' } });
				expect(pending()).toHaveLength(1);
			});

			it('sends again with Try again, through the poster state.js registered', async () => {
				await refuseWorkshop();
				const post = vi.fn(async (_endpoint: string, _payload: unknown) => ({ ok: true }));
				const onSynced = vi.fn();
				offline.setPoster(post, onSynced);
				document.getElementById('btn-offline-review')!.click();
				await vi.waitFor(() => expect(card()).not.toBeNull());
				act('retry').click();
				await vi.waitFor(() => expect(pending()).toEqual([]));
				expect(post).toHaveBeenCalledWith('/workshops', expect.objectContaining({ code: 'KEN-WS-001' }));
				expect(onSynced).toHaveBeenCalled();
				await vi.waitFor(() => expect(list().textContent).toContain('Nothing needs review.'));
				expect(toast).toHaveBeenCalledWith('Synced 1 offline submission(s) to server.', 'success');
			});

			it('keeps the item for review when Try again is refused again', async () => {
				await refuseWorkshop();
				offline.setPoster(async () => {
					throw Object.assign(new Error('Still invalid.'), { status: 422 });
				});
				document.getElementById('btn-offline-review')!.click();
				await vi.waitFor(() => expect(card()).not.toBeNull());
				act('retry').click();
				await vi.waitFor(() => expect(card()?.textContent).toContain('Reason: Still invalid.'));
				expect(pending().map((r) => [r.refused, r.refusedStatus])).toEqual([[true, 422]]);
			});

			it('discards only after confirmation', async () => {
				await refuseWorkshop();
				const confirmDialog = vi.fn(async () => false);
				(window as unknown as { EEMTS_UI: unknown }).EEMTS_UI = { toast, confirmDialog };
				document.getElementById('btn-offline-review')!.click();
				await vi.waitFor(() => expect(card()).not.toBeNull());
				act('discard').click();
				await vi.waitFor(() => expect(confirmDialog).toHaveBeenCalledWith('Discard Offline Item', expect.stringContaining('cannot be recovered'), 'Discard', true));
				expect(pending()).toHaveLength(1);

				confirmDialog.mockImplementation(async () => true);
				act('discard').click();
				await vi.waitFor(() => expect(pending()).toEqual([]));
				expect(toast).toHaveBeenCalledWith('Workshop discarded from this device.', 'success');
				await vi.waitFor(() => expect(list().textContent).toContain('Nothing needs review.'));
				expect(document.getElementById('eemts-low-conn-bar')!.style.display).toBe('none');
			});
		});
	});
}
