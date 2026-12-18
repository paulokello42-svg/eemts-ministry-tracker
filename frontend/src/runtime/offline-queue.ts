/**
 * Native TypeScript runtime for window.EEMTS_Offline.
 * Manages IndexedDB read cache, story drafts, offline write sync queue, and low-connectivity status bar.
 */

export interface OfflineQueueItem {
	id?: number;
	endpoint: string;
	payload: Record<string, unknown>;
	idempotencyKey?: string;
	queuedAt?: number;
	refused?: boolean;
	refusedAt?: number;
	refusedStatus?: number;
	refusedMessage?: string;
	attempts?: number;
	lastError?: string;
	lastAttemptAt?: number;
}

export interface FlushSummary {
	synced: number;
	refused: number;
	failed: number;
	remaining: number;
	pausedForAuth: boolean;
	offline: boolean;
}

export type OfflinePoster = (endpoint: string, payload: Record<string, unknown>) => Promise<Record<string, unknown> | void>;

export interface OfflineRuntime {
	enqueue: (endpoint: string, payload?: Record<string, unknown>) => Promise<void>;
	flushQueue: (postFn?: OfflinePoster, onSynced?: () => void) => Promise<FlushSummary>;
	setPoster: (postFn: OfflinePoster | null, onSynced?: () => void) => void;
	getAll: () => Promise<OfflineQueueItem[]>;
	getRefused: () => Promise<OfflineQueueItem[]>;
	retryRefused: (id: number) => Promise<FlushSummary | null>;
	discardRefused: (id: number) => Promise<void>;
	describeItem: (item: OfflineQueueItem | null | undefined) => { label: string; details: string };
	openReview: () => Promise<void>;
	renderStatus: () => Promise<void>;
	saveReadCache: (key: string, data: unknown) => Promise<void>;
	loadReadCache: (key: string) => Promise<unknown>;
	clearReadCache: () => Promise<void>;
	clearAllUserData: () => Promise<void>;
	saveStoryDraft: (draftKey: string, draftPayload: unknown) => Promise<void>;
	loadStoryDraft: (draftKey: string) => Promise<unknown>;
	clearStoryDraft: (draftKey: string) => Promise<void>;
	isLowBandwidth: () => boolean;
}

const DB_NAME = 'eemts_offline_db';
const DB_VERSION = 2;
const STORE_PENDING = 'pending_ops';
const STORE_READ_CACHE = 'read_cache';
const STORE_DRAFTS = 'story_drafts';
const CACHE_PREFIX = 'eemts_read_cache_';

const STATUS_ICONS: Record<string, string> = {
	'refresh-cw': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
	'warn-triangle': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
	'wifi-off': '<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>',
	'cloud-upload': '<path d="M12 13v8"/><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="m8 17 4-4 4 4"/>',
	'wifi': '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.859a10 10 0 0 1 14 0"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/>',
};

const ENDPOINT_LABELS: Record<string, string> = {
	'/workshops': 'Workshop',
	'/implementations': 'Implementation',
	'/inventory/restock': 'Hope for Kids restock request',
	'/inventory/add-books': 'Book addition',
	'/inventory/restock/process': 'Restock decision',
	'/strategic-plan': 'Strategic plan',
	'/profile': 'Profile update',
	'/calendar/pin-toggle': 'Calendar pin',
	'/nation-setup': 'Nation setup',
	'/nation-programs': 'Nation programs',
	'/support/bug-report': 'Bug report',
	'/user/preferences': 'Preferences',
};

export function createOfflineRuntime(): OfflineRuntime {
	function generateIdempotencyKey(): string {
		if (window.crypto && typeof window.crypto.randomUUID === 'function') {
			return window.crypto.randomUUID();
		}
		return 'eemts-' + Date.now() + '-' + Math.random().toString(36).slice(2, 12);
	}

	function openDb(): Promise<IDBDatabase> {
		return new Promise((resolve, reject) => {
			const req = indexedDB.open(DB_NAME, DB_VERSION);
			req.onupgradeneeded = () => {
				const db = req.result;
				if (!db.objectStoreNames.contains(STORE_PENDING)) {
					db.createObjectStore(STORE_PENDING, { keyPath: 'id', autoIncrement: true });
				}
				if (!db.objectStoreNames.contains(STORE_READ_CACHE)) {
					db.createObjectStore(STORE_READ_CACHE, { keyPath: 'key' });
				}
				if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
					db.createObjectStore(STORE_DRAFTS, { keyPath: 'draftKey' });
				}
			};
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => reject(req.error);
		});
	}

	function isLowBandwidth(): boolean {
		const nav = navigator as unknown as {
			connection?: { saveData?: boolean; effectiveType?: string };
			mozConnection?: { saveData?: boolean; effectiveType?: string };
			webkitConnection?: { saveData?: boolean; effectiveType?: string };
		};
		const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
		if (!conn) return false;
		return Boolean(conn.saveData) || ['slow-2g', '2g', '3g'].includes(String(conn.effectiveType || '').toLowerCase());
	}

	async function saveReadCache(key: string, data: unknown): Promise<void> {
		const record = { key: String(key), savedAt: Date.now(), data };
		try {
			const db = await openDb();
			await new Promise<void>((resolve, reject) => {
				const tx = db.transaction(STORE_READ_CACHE, 'readwrite');
				tx.objectStore(STORE_READ_CACHE).put(record);
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		} catch {
			try {
				localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ savedAt: record.savedAt, data }));
			} catch { /* noop */ }
		}
	}

	async function loadReadCache(key: string): Promise<unknown> {
		try {
			const db = await openDb();
			const row = await new Promise<{ data?: unknown } | null>((resolve, reject) => {
				const tx = db.transaction(STORE_READ_CACHE, 'readonly');
				const req = tx.objectStore(STORE_READ_CACHE).get(String(key));
				req.onsuccess = () => resolve((req.result as { data?: unknown } | undefined) || null);
				req.onerror = () => reject(req.error);
			});
			if (row && row.data) return row.data;
		} catch { /* noop */ }

		try {
			const raw = localStorage.getItem(CACHE_PREFIX + key);
			if (!raw) return null;
			const parsed = JSON.parse(raw) as { data?: unknown } | null;
			return parsed ? parsed.data : null;
		} catch {
			return null;
		}
	}

	async function clearReadCache(): Promise<void> {
		try {
			const db = await openDb();
			await new Promise<void>((resolve, reject) => {
				const tx = db.transaction(STORE_READ_CACHE, 'readwrite');
				tx.objectStore(STORE_READ_CACHE).clear();
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		} catch { /* noop */ }
		try {
			Object.keys(localStorage).forEach((k) => {
				if (k.startsWith(CACHE_PREFIX)) localStorage.removeItem(k);
			});
		} catch { /* noop */ }
	}

	async function saveStoryDraft(draftKey: string, draftPayload: unknown): Promise<void> {
		try {
			const db = await openDb();
			await new Promise<void>((resolve, reject) => {
				const tx = db.transaction(STORE_DRAFTS, 'readwrite');
				tx.objectStore(STORE_DRAFTS).put({ draftKey: String(draftKey), updatedAt: Date.now(), payload: draftPayload });
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		} catch { /* noop */ }
	}

	async function loadStoryDraft(draftKey: string): Promise<unknown> {
		try {
			const db = await openDb();
			const row = await new Promise<{ payload?: unknown } | null>((resolve, reject) => {
				const tx = db.transaction(STORE_DRAFTS, 'readonly');
				const req = tx.objectStore(STORE_DRAFTS).get(String(draftKey));
				req.onsuccess = () => resolve((req.result as { payload?: unknown } | undefined) || null);
				req.onerror = () => reject(req.error);
			});
			return row ? row.payload : null;
		} catch {
			return null;
		}
	}

	async function clearStoryDraft(draftKey: string): Promise<void> {
		try {
			const db = await openDb();
			await new Promise<void>((resolve, reject) => {
				const tx = db.transaction(STORE_DRAFTS, 'readwrite');
				tx.objectStore(STORE_DRAFTS).delete(String(draftKey));
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		} catch { /* noop */ }
	}

	async function enqueue(endpoint: string, payload?: Record<string, unknown>): Promise<void> {
		const db = await openDb();
		const given = payload && typeof payload.idempotencyKey === 'string' ? payload.idempotencyKey.trim() : '';
		const idempotencyKey = given || generateIdempotencyKey();
		const enriched = Object.assign({}, payload || {}, { idempotencyKey });
		return new Promise<void>((resolve, reject) => {
			const tx = db.transaction(STORE_PENDING, 'readwrite');
			tx.objectStore(STORE_PENDING).add({ endpoint, payload: enriched, idempotencyKey, queuedAt: Date.now() });
			tx.oncomplete = () => {
				void renderStatus();
				if ('serviceWorker' in navigator && 'SyncManager' in window) {
					navigator.serviceWorker.ready
						.then((reg) => {
							const syncReg = reg as ServiceWorkerRegistration & { sync?: { register: (tag: string) => Promise<void> } };
							return syncReg.sync?.register('eemts-sync-queue');
						})
						.catch(() => {});
				}
				resolve();
			};
			tx.onerror = () => reject(tx.error);
		});
	}

	async function getAll(): Promise<OfflineQueueItem[]> {
		const db = await openDb();
		return new Promise<OfflineQueueItem[]>((resolve, reject) => {
			const tx = db.transaction(STORE_PENDING, 'readonly');
			const req = tx.objectStore(STORE_PENDING).getAll();
			req.onsuccess = () => resolve((req.result as OfflineQueueItem[]) || []);
			req.onerror = () => reject(req.error);
		});
	}

	async function removeById(id: number): Promise<void> {
		const db = await openDb();
		return new Promise<void>((resolve, reject) => {
			const tx = db.transaction(STORE_PENDING, 'readwrite');
			tx.objectStore(STORE_PENDING).delete(id);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
	}

	async function clearAllUserData(): Promise<void> {
		await clearReadCache();
		try {
			const db = await openDb();
			await new Promise<void>((resolve, reject) => {
				const tx = db.transaction([STORE_PENDING, STORE_DRAFTS], 'readwrite');
				tx.objectStore(STORE_PENDING).clear();
				tx.objectStore(STORE_DRAFTS).clear();
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		} catch { /* noop */ }
		await renderStatus();
	}

	function isSessionFailure(err: unknown): boolean {
		const e = err as { status?: number; statusCode?: number; code?: string } | null | undefined;
		const status = Number(e?.status || e?.statusCode) || 0;
		if (status === 401) return true;
		const code = String(e?.code || '');
		return status === 403 && (code === 'eemts_csrf_invalid' || code === 'rest_cookie_invalid_nonce');
	}

	function isPermanentRejection(status: number): boolean {
		return status >= 400 && status < 500 && status !== 408 && status !== 429;
	}

	async function putItem(row: OfflineQueueItem): Promise<void> {
		const db = await openDb();
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(STORE_PENDING, 'readwrite');
			tx.objectStore(STORE_PENDING).put(row);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
	}

	async function markRefused(item: OfflineQueueItem, err: unknown, status: number): Promise<void> {
		const msg = (err as { message?: string } | null | undefined)?.message;
		await putItem(Object.assign({}, item, {
			refused: true,
			refusedAt: Date.now(),
			refusedStatus: status,
			refusedMessage: String(msg || ('Request failed (' + status + ')')),
		}));
	}

	async function markAttempt(item: OfflineQueueItem, err: unknown): Promise<void> {
		try {
			const msg = (err as { message?: string } | null | undefined)?.message;
			await putItem(Object.assign({}, item, {
				attempts: (Number(item.attempts) || 0) + 1,
				lastError: String(msg || 'Network error'),
				lastAttemptAt: Date.now(),
			}));
		} catch { /* noop */ }
	}

	function escText(str: unknown): string {
		if (window.EEMTS_UI && typeof window.EEMTS_UI.escapeHtml === 'function') return window.EEMTS_UI.escapeHtml(str);
		const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
		return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => map[c] || c);
	}

	let flushInFlight: Promise<FlushSummary> | null = null;
	let poster: { postFn: OfflinePoster; onSynced?: () => void } | null = null;

	function setPoster(postFn: OfflinePoster | null, onSynced?: () => void): void {
		poster = typeof postFn === 'function' ? { postFn, onSynced } : null;
	}

	function flushQueue(postFn?: OfflinePoster, onSynced?: () => void): Promise<FlushSummary> {
		if (typeof postFn !== 'function') {
			if (!poster) return Promise.resolve({ synced: 0, refused: 0, failed: 0, remaining: 0, pausedForAuth: false, offline: !navigator.onLine });
			postFn = poster.postFn;
			onSynced = poster.onSynced;
		}
		if (flushInFlight) return flushInFlight;
		flushInFlight = runFlush(postFn, onSynced).finally(() => { flushInFlight = null; });
		return flushInFlight;
	}

	async function runFlush(postFn: OfflinePoster, onSynced?: () => void): Promise<FlushSummary> {
		const summary: FlushSummary = { synced: 0, refused: 0, failed: 0, remaining: 0, pausedForAuth: false, offline: false };
		if (!navigator.onLine) {
			summary.offline = true;
			return summary;
		}
		const items = (await getAll()).filter((it) => !it.refused);
		if (!items.length) return summary;

		let synced = 0;
		let refused = 0;
		let failed = 0;
		let pausedForAuth = false;
		for (const item of items) {
			let res: Record<string, unknown> | void;
			try {
				res = await postFn(item.endpoint, item.payload);
			} catch (err) {
				if (isSessionFailure(err)) {
					pausedForAuth = true;
					break;
				}
				const e = err as { status?: number; statusCode?: number } | null | undefined;
				const status = Number(e?.status || e?.statusCode) || 0;
				if (isPermanentRejection(status)) {
					try {
						await markRefused(item, err, status);
						refused++;
					} catch { /* noop */ }
					continue;
				}
				await markAttempt(item, err);
				failed++;
				if (!navigator.onLine || status === 0) break;
				continue;
			}
			if (res && res.queued === true) {
				if (item.id !== undefined) await removeById(item.id);
				summary.offline = true;
				break;
			}
			if (item.id !== undefined) await removeById(item.id);
			synced++;
		}
		try { summary.remaining = (await getAll()).filter((it) => !it.refused).length; } catch { /* noop */ }
		try { await renderStatus(); } catch { /* noop */ }
		if (pausedForAuth && window.EEMTS_UI) {
			window.EEMTS_UI.toast(`Sign in again to sync ${summary.remaining} queued offline item(s). They are kept on this device.`, 'warning');
		} else if (failed > 0 && window.EEMTS_UI) {
			window.EEMTS_UI.toast(`${summary.remaining} offline item(s) could not be sent yet. They are kept on this device and will be sent when the connection allows.`, 'warning');
		}
		if (synced > 0 && window.EEMTS_UI) {
			window.EEMTS_UI.toast(`Synced ${synced} offline submission(s) to server.`, 'success');
		}
		if (refused > 0 && window.EEMTS_UI) {
			window.EEMTS_UI.toast(`The server refused ${refused} offline item(s). They are kept on this device: open Review in the sync bar to see why.`, 'warning');
		}
		if (typeof onSynced === 'function') {
			onSynced();
		}
		Object.assign(summary, { synced, refused, failed, pausedForAuth });
		return summary;
	}

	function statusIcon(name: string, extraClass?: string): string {
		const paths = STATUS_ICONS[name] || '';
		return `<svg class="eemts-icon-xs ${extraClass || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
	}

	async function renderStatus(): Promise<void> {
		const badge = document.getElementById('eemts-offline-status');
		const topBanner = document.getElementById('eemts-low-conn-bar');
		const all = await getAll();
		const items = all.filter((it) => !it.refused);
		const refusedCount = all.length - items.length;
		const lowBw = isLowBandwidth();
		const tOff = (raw: string): string => {
			const i18n = (window as unknown as { EEMTS_I18N?: { d?: (s: string) => string } }).EEMTS_I18N;
			return typeof i18n?.d === 'function' ? i18n.d(raw) : raw;
		};
		const reviewBtn = refusedCount > 0
			? `<button type="button" class="eemts-ui-btn eemts-btn-outline tw-font-semibold tw-py-0 tw-px-2" id="btn-offline-review">${escText(tOff('Review'))} ${refusedCount} ${escText(tOff('refused'))}</button>`
			: '';

		if (badge) {
			if (items.length > 0) {
				badge.innerHTML = `<span class="eemts-badge-amber">${statusIcon('refresh-cw', 'tw-me-1')} ${items.length} ${escText(tOff('queued offline'))}</span>`;
			} else if (refusedCount > 0) {
				badge.innerHTML = `<span class="eemts-badge-amber">${statusIcon('warn-triangle', 'tw-me-1')} ${refusedCount} ${escText(tOff('need review'))}</span>`;
			} else if (!navigator.onLine) {
				badge.innerHTML = `<span class="eemts-soft-badge">${escText(tOff('Offline Mode (IndexedDB Cache Active)'))}</span>`;
			} else if (lowBw) {
				badge.innerHTML = `<span class="eemts-badge-blue">${escText(tOff('Low-Bandwidth Mode (Auto-Compression On)'))}</span>`;
			} else {
				badge.innerHTML = `<span class="eemts-badge-green-soft">${escText(tOff('Online & Synced'))}</span>`;
			}
		}

		if (topBanner) {
			if (!navigator.onLine) {
				topBanner.style.display = 'flex';
				topBanner.innerHTML = `<span>${statusIcon('wifi-off', 'tw-me-2')}<strong>${escText(tOff('Offline Mode:'))}</strong> ${escText(tOff('Viewing cached data. Any new workshops, implementations, or stories will queue safely and auto-sync when connection returns'))} (${items.length} ${escText(tOff('pending'))}).</span>${reviewBtn}`;
			} else if (items.length > 0) {
				topBanner.style.display = 'flex';
				const lastFailed = items.filter((it) => it.lastError).sort((a, b) => (Number(b.lastAttemptAt) || 0) - (Number(a.lastAttemptAt) || 0))[0];
				const lastNote = lastFailed ? ` <span class="eemts-offline-last-error">${escText(tOff('Last try:'))} ${escText(lastFailed.lastError)}</span>` : '';
				topBanner.innerHTML = `<span>${statusIcon('cloud-upload', 'tw-me-2')}<strong>${items.length} ${escText(tOff('offline item(s) waiting to sync.'))}</strong>${lastNote}</span><span class="tw-flex tw-flex-wrap tw-gap-2"><button type="button" class="eemts-ui-btn eemts-btn-outline tw-font-semibold tw-py-0 tw-px-2" id="btn-manual-sync-now">${escText(tOff('Sync Now'))}</button>${reviewBtn}</span>`;
			} else if (refusedCount > 0) {
				topBanner.style.display = 'flex';
				topBanner.innerHTML = `<span>${statusIcon('warn-triangle', 'tw-me-2')}<strong>${escText(tOff('The server refused'))} ${refusedCount} ${escText(tOff('offline item(s).'))}</strong> ${escText(tOff('They are kept on this device until you review them.'))}</span>${reviewBtn}`;
			} else if (lowBw) {
				topBanner.style.display = 'flex';
				topBanner.innerHTML = `<span>${statusIcon('wifi', 'tw-me-2')}<strong>${escText(tOff('Low-Connectivity Saver Active:'))}</strong> ${escText(tOff('Photos are automatically compressed before upload so your stories arrive cleanly on slow networks.'))}</span>`;
			} else {
				topBanner.style.display = 'none';
			}
		}
	}

	function describeItem(item: OfflineQueueItem | null | undefined): { label: string; details: string } {
		const endpoint = String(item?.endpoint || '');
		const p = item?.payload || {};
		let label = ENDPOINT_LABELS[endpoint];
		if (!label) {
			if (endpoint.indexOf('/stories/') === 0) label = 'Story';
			else if (endpoint.indexOf('/records/') === 0) label = 'Record change';
			else label = endpoint || 'Saved change';
		}
		const ref = [p.code, p.reqCode, p.req_code, p.title, p.name].find((v) => typeof v === 'string' && v.trim()) as string | undefined;
		const extra = [p.nation, p.startDate].filter((v) => typeof v === 'string' && v.trim()) as string[];
		const qty = Number(p.quantity) > 0 ? Number(p.quantity).toLocaleString() + (p.materialType ? ' ' + String(p.materialType) : '') : '';
		const details = [ref, ...extra, qty].filter(Boolean).join(' · ');
		return { label, details };
	}

	async function getRefused(): Promise<OfflineQueueItem[]> {
		return (await getAll()).filter((it) => it.refused);
	}

	async function retryRefused(id: number): Promise<FlushSummary | null> {
		const item = (await getAll()).find((it) => it.id === id);
		if (!item) return null;
		const next = Object.assign({}, item);
		delete next.refused;
		delete next.refusedAt;
		delete next.refusedStatus;
		delete next.refusedMessage;
		delete next.attempts;
		delete next.lastError;
		delete next.lastAttemptAt;
		await putItem(next);
		await renderStatus();
		return flushQueue();
	}

	async function discardRefused(id: number): Promise<void> {
		await removeById(id);
		await renderStatus();
	}

	function fmtWhen(ms?: number): string {
		if (!ms) return '';
		try {
			return new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
		} catch {
			return '';
		}
	}

	async function renderReview(): Promise<void> {
		const host = document.getElementById('eemts-offline-review-list');
		if (!host) return;
		const rows = await getRefused();
		if (!rows.length) {
			host.innerHTML = '<div class="eemts-gov-empty">Nothing needs review. Every offline item was sent or is still waiting to sync.</div>';
			return;
		}
		host.innerHTML = '<div class="tw-flex tw-flex-col tw-gap-2">' + rows.map((it) => {
			const d = describeItem(it);
			const name = d.label + (d.details ? ' · ' + d.details : '');
			const when = [it.queuedAt ? 'Saved offline ' + fmtWhen(it.queuedAt) : '', it.refusedAt ? 'Refused ' + fmtWhen(it.refusedAt) : ''].filter(Boolean).join(' · ');
			return `<div class="eemts-sp-prog" data-offline-id="${Number(it.id)}">
				<div class="tw-flex tw-justify-between tw-items-start tw-gap-2 tw-mb-1"><strong>${escText(name)}</strong><span class="eemts-soft-badge tw-whitespace-nowrap">Refused${it.refusedStatus ? ' (' + Number(it.refusedStatus) + ')' : ''}</span></div>
				<div class="eemts-card-sub">${escText(when)}</div>
				<div class="tw-text-xs tw-mt-1">Reason: ${escText(it.refusedMessage || 'The server did not accept this item.')}</div>
				<div class="eemts-offline-review-actions tw-flex tw-flex-wrap tw-gap-2 tw-mt-2">
					<button type="button" class="eemts-ui-btn eemts-btn-outline tw-font-semibold" data-offline-act="download" aria-label="Download a copy of ${escText(name)}">Download a copy</button>
					<button type="button" class="eemts-ui-btn eemts-btn-primary tw-font-semibold" data-offline-act="retry" aria-label="Try sending ${escText(name)} again">Try again</button>
					<button type="button" class="eemts-ui-btn eemts-ui-btn-danger tw-font-semibold" data-offline-act="discard" aria-label="Discard ${escText(name)}">Discard</button>
				</div>
			</div>`;
		}).join('') + '</div>';
	}

	function downloadItem(item: OfflineQueueItem): void {
		const d = describeItem(item);
		const body = JSON.stringify({
			what: d.label,
			details: d.details,
			endpoint: item.endpoint,
			savedOfflineAt: item.queuedAt ? new Date(item.queuedAt).toISOString() : null,
			refusedAt: item.refusedAt ? new Date(item.refusedAt).toISOString() : null,
			refusedStatus: item.refusedStatus || null,
			reason: item.refusedMessage || '',
			data: item.payload,
		}, null, 2);
		const blob = new Blob([body], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		const slug = (d.label + '-' + (d.details.split(' · ')[0] || item.id)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
		a.href = url;
		a.download = 'eemts-offline-' + slug + '.json';
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	async function openReview(): Promise<void> {
		const overlays = (window as unknown as { EEMTS_ReactOverlays?: { openOfflineReview?: () => boolean } }).EEMTS_ReactOverlays;
		if (overlays?.openOfflineReview?.()) return;
		await renderReview();
		const modalEl = document.getElementById('eemtsOfflineReviewModal');
		const bs = (window as unknown as { bootstrap?: { Modal?: { getOrCreateInstance: (el: Element) => { show: () => void } } } }).bootstrap;
		if (modalEl && bs?.Modal) bs.Modal.getOrCreateInstance(modalEl).show();
	}

	async function onReviewAction(ev: Event): Promise<void> {
		const target = ev.target as Element | null;
		const btn = target?.closest?.('button[data-offline-act]') as HTMLButtonElement | null;
		if (!btn || btn.disabled) return;
		const card = btn.closest('[data-offline-id]');
		const id = card ? Number(card.getAttribute('data-offline-id')) : 0;
		const item = (await getRefused()).find((it) => it.id === id);
		const ui = window.EEMTS_UI;
		const say = (msg: string, type: 'success' | 'warning' | 'danger' | 'primary' | 'info') => { ui?.toast?.(msg, type); };
		if (!item) {
			await renderReview();
			return;
		}
		const act = btn.getAttribute('data-offline-act');
		if (act === 'download') {
			downloadItem(item);
			return;
		}
		const name = describeItem(item).label;
		if (act === 'discard') {
			const ask = typeof ui?.confirmDialog === 'function' ? ui.confirmDialog : () => Promise.resolve(window.confirm('Discard this item?'));
			const ok = await ask('Discard Offline Item', `Delete this ${name} from this device? It was never saved on the server, so it cannot be recovered afterwards. Download a copy first if you may need it.`, 'Discard', true);
			if (!ok) return;
			await discardRefused(id);
			say(`${name} discarded from this device.`, 'success');
			await renderReview();
			return;
		}
		if (act === 'retry') {
			const buttons = card ? Array.from(card.querySelectorAll('button')) : [btn];
			buttons.forEach((b) => { b.disabled = true; });
			btn.textContent = 'Sending...';
			let summary: FlushSummary | null = null;
			try {
				summary = await retryRefused(id);
			} catch { /* noop */ }
			if (summary && summary.offline && !summary.synced) {
				say(`You are offline. The ${name} is queued again and will sync when the connection returns.`, 'warning');
			} else if (!poster) {
				say(`The ${name} is queued again. Use Sync Now to send it.`, 'success');
			}
			await renderReview();
			const list = document.getElementById('eemts-offline-review-list');
			if (list) {
				list.setAttribute('tabindex', '-1');
				list.focus();
			}
		}
	}

	function onDocumentClick(ev: Event): void {
		const t = ev.target as Element | null;
		if (t?.closest?.('#btn-offline-review')) {
			void openReview();
			return;
		}
		if (t?.closest?.('#eemts-offline-review-list')) void onReviewAction(ev);
	}

	const w = window as unknown as { __eemtsOfflineReviewClick?: (ev: Event) => void; __eemtsOfflineTransUpdate?: () => void };
	if (typeof w.__eemtsOfflineReviewClick === 'function') {
		document.removeEventListener('click', w.__eemtsOfflineReviewClick);
	}
	w.__eemtsOfflineReviewClick = onDocumentClick;
	document.addEventListener('click', onDocumentClick);

	if (typeof w.__eemtsOfflineTransUpdate === 'function') {
		window.removeEventListener('eemts:translations-updated', w.__eemtsOfflineTransUpdate);
	}
	w.__eemtsOfflineTransUpdate = () => {
		void renderStatus();
	};
	window.addEventListener('eemts:translations-updated', w.__eemtsOfflineTransUpdate);

	return {
		enqueue,
		flushQueue,
		setPoster,
		getAll,
		getRefused,
		retryRefused,
		discardRefused,
		describeItem,
		openReview,
		renderStatus,
		saveReadCache,
		loadReadCache,
		clearReadCache,
		clearAllUserData,
		saveStoryDraft,
		loadStoryDraft,
		clearStoryDraft,
		isLowBandwidth,
	};
}

export function initOfflineRuntime(force = false): OfflineRuntime {
	const w = window as unknown as { EEMTS_Offline?: OfflineRuntime };
	if (force || !w.EEMTS_Offline) {
		w.EEMTS_Offline = createOfflineRuntime();
	}
	return w.EEMTS_Offline;
}
