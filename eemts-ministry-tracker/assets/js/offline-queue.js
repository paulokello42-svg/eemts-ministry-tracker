window.EEMTS_Offline = (() => {
	const DB_NAME = 'eemts_offline_db';
	const DB_VERSION = 2;
	const STORE_PENDING = 'pending_ops';
	const STORE_READ_CACHE = 'read_cache';
	const STORE_DRAFTS = 'story_drafts';
	const CACHE_PREFIX = 'eemts_read_cache_';

	function generateIdempotencyKey() {
		if (window.crypto && typeof window.crypto.randomUUID === 'function') {
			return window.crypto.randomUUID();
		}
		return 'eemts-' + Date.now() + '-' + Math.random().toString(36).slice(2, 12);
	}

	function openDb() {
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

	function isLowBandwidth() {
		const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
		if (!conn) return false;
		return Boolean(conn.saveData) || ['slow-2g', '2g', '3g'].includes(String(conn.effectiveType || '').toLowerCase());
	}

	async function saveReadCache(key, data) {
		const record = { key: String(key), savedAt: Date.now(), data };
		try {
			const db = await openDb();
			await new Promise((resolve, reject) => {
				const tx = db.transaction(STORE_READ_CACHE, 'readwrite');
				tx.objectStore(STORE_READ_CACHE).put(record);
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		} catch (e) {
			try {
				localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ savedAt: record.savedAt, data }));
			} catch (lsErr) {}
		}
	}

	async function loadReadCache(key) {
		try {
			const db = await openDb();
			const row = await new Promise((resolve, reject) => {
				const tx = db.transaction(STORE_READ_CACHE, 'readonly');
				const req = tx.objectStore(STORE_READ_CACHE).get(String(key));
				req.onsuccess = () => resolve(req.result || null);
				req.onerror = () => reject(req.error);
			});
			if (row && row.data) return row.data;
		} catch (e) {}

		// Legacy localStorage fallback + migration
		try {
			const raw = localStorage.getItem(CACHE_PREFIX + key);
			if (!raw) return null;
			const parsed = JSON.parse(raw);
			return parsed ? parsed.data : null;
		} catch (e) {
			return null;
		}
	}

	async function clearReadCache() {
		try {
			const db = await openDb();
			await new Promise((resolve, reject) => {
				const tx = db.transaction(STORE_READ_CACHE, 'readwrite');
				tx.objectStore(STORE_READ_CACHE).clear();
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		} catch (e) {}
		try {
			Object.keys(localStorage).forEach((k) => {
				if (k.startsWith(CACHE_PREFIX)) localStorage.removeItem(k);
			});
		} catch (e) {}
	}

	async function saveStoryDraft(draftKey, draftPayload) {
		try {
			const db = await openDb();
			await new Promise((resolve, reject) => {
				const tx = db.transaction(STORE_DRAFTS, 'readwrite');
				tx.objectStore(STORE_DRAFTS).put({ draftKey: String(draftKey), updatedAt: Date.now(), payload: draftPayload });
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		} catch (e) {}
	}

	async function loadStoryDraft(draftKey) {
		try {
			const db = await openDb();
			const row = await new Promise((resolve, reject) => {
				const tx = db.transaction(STORE_DRAFTS, 'readonly');
				const req = tx.objectStore(STORE_DRAFTS).get(String(draftKey));
				req.onsuccess = () => resolve(req.result || null);
				req.onerror = () => reject(req.error);
			});
			return row ? row.payload : null;
		} catch (e) {
			return null;
		}
	}

	async function clearStoryDraft(draftKey) {
		try {
			const db = await openDb();
			await new Promise((resolve, reject) => {
				const tx = db.transaction(STORE_DRAFTS, 'readwrite');
				tx.objectStore(STORE_DRAFTS).delete(String(draftKey));
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		} catch (e) {}
	}

	async function enqueue(endpoint, payload) {
		const db = await openDb();
		// Keep a key the caller already sent (React forms, or a replay re-queued mid-flight) so the
		// server can recognise a repeat of a request that may already have reached it.
		const given = payload && typeof payload.idempotencyKey === 'string' ? payload.idempotencyKey.trim() : '';
		const idempotencyKey = given || generateIdempotencyKey();
		const enriched = Object.assign({}, payload || {}, { idempotencyKey });
		return new Promise((resolve, reject) => {
			const tx = db.transaction(STORE_PENDING, 'readwrite');
			tx.objectStore(STORE_PENDING).add({ endpoint, payload: enriched, idempotencyKey, queuedAt: Date.now() });
			tx.oncomplete = () => {
				renderStatus();
				if ('serviceWorker' in navigator && 'SyncManager' in window) {
					navigator.serviceWorker.ready
						.then((reg) => reg.sync.register('eemts-sync-queue'))
						.catch(() => {});
				}
				resolve();
			};
			tx.onerror = () => reject(tx.error);
		});
	}

	async function getAll() {
		const db = await openDb();
		return new Promise((resolve, reject) => {
			const tx = db.transaction(STORE_PENDING, 'readonly');
			const req = tx.objectStore(STORE_PENDING).getAll();
			req.onsuccess = () => resolve(req.result || []);
			req.onerror = () => reject(req.error);
		});
	}

	async function removeById(id) {
		const db = await openDb();
		return new Promise((resolve, reject) => {
			const tx = db.transaction(STORE_PENDING, 'readwrite');
			tx.objectStore(STORE_PENDING).delete(id);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
	}

	async function clearAllUserData() {
		await clearReadCache();
		try {
			const db = await openDb();
			await new Promise((resolve, reject) => {
				const tx = db.transaction([STORE_PENDING, STORE_DRAFTS], 'readwrite');
				tx.objectStore(STORE_PENDING).clear();
				tx.objectStore(STORE_DRAFTS).clear();
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		} catch (e) {}
		await renderStatus();
	}

	// A 401, or a 403 from an expired CSRF token or nonce, means the session ended while
	// offline: the item is still valid, so the queue pauses until the user signs in again.
	function isSessionFailure(err) {
		const status = Number(err && (err.status || err.statusCode)) || 0;
		if (status === 401) return true;
		const code = String((err && err.code) || '');
		return status === 403 && (code === 'eemts_csrf_invalid' || code === 'rest_cookie_invalid_nonce');
	}

	// The server refused this request for good (validation, permission, not found, conflict).
	// Timeouts (408), rate limits (429), server errors (5xx) and lost connections are worth retrying.
	function isPermanentRejection(status) {
		return status >= 400 && status < 500 && status !== 408 && status !== 429;
	}

	async function markAttempt(item, err) {
		try {
			const db = await openDb();
			await new Promise((resolve, reject) => {
				const tx = db.transaction(STORE_PENDING, 'readwrite');
				tx.objectStore(STORE_PENDING).put(Object.assign({}, item, {
					attempts: (Number(item.attempts) || 0) + 1,
					lastError: String((err && err.message) || 'Network error'),
					lastAttemptAt: Date.now(),
				}));
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		} catch (dbErr) {}
	}

	function escText(str) {
		if (window.EEMTS_UI && typeof window.EEMTS_UI.escapeHtml === 'function') return window.EEMTS_UI.escapeHtml(str);
		return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
	}

	let flushInFlight = null;

	function flushQueue(postFn, onSynced) {
		// One replay at a time: online events, the manual button and boot can overlap.
		if (flushInFlight) return flushInFlight;
		flushInFlight = runFlush(postFn, onSynced).finally(() => { flushInFlight = null; });
		return flushInFlight;
	}

	// Returns { synced, dropped, failed, remaining, pausedForAuth, offline }. A submission is deleted
	// only once the server accepted it or refused it for good: a lost connection or a server error
	// never deletes it, however often it happens.
	async function runFlush(postFn, onSynced) {
		const summary = { synced: 0, dropped: 0, failed: 0, remaining: 0, pausedForAuth: false, offline: false };
		if (!navigator.onLine) {
			summary.offline = true;
			return summary;
		}
		const items = await getAll();
		if (!items.length) return summary;

		let synced = 0;
		let dropped = 0;
		let failed = 0;
		let pausedForAuth = false;
		for (const item of items) {
			let res;
			try {
				res = await postFn(item.endpoint, item.payload);
			} catch (err) {
				if (isSessionFailure(err)) {
					pausedForAuth = true;
					break;
				}
				const status = Number(err && (err.status || err.statusCode)) || 0;
				if (isPermanentRejection(status)) {
					await removeById(item.id);
					dropped++;
					continue;
				}
				await markAttempt(item, err);
				failed++;
				// No HTTP answer at all: the server is out of reach, so the rest would fail the same way.
				if (!navigator.onLine || status === 0) break;
				continue;
			}
			if (res && res.queued === true) {
				// The connection dropped mid-replay and apiFetch queued a copy (same idempotency key): keep only the copy.
				await removeById(item.id);
				summary.offline = true;
				break;
			}
			await removeById(item.id);
			synced++;
		}
		try { summary.remaining = (await getAll()).length; } catch (e) {}
		try { await renderStatus(); } catch (e) {}
		if (pausedForAuth && window.EEMTS_UI) {
			window.EEMTS_UI.toast(`Sign in again to sync ${summary.remaining} queued offline item(s). They are kept on this device.`, 'warning');
		} else if (failed > 0 && window.EEMTS_UI) {
			window.EEMTS_UI.toast(`${summary.remaining} offline item(s) could not be sent yet. They are kept on this device and will be sent when the connection allows.`, 'warning');
		}
		if (synced > 0 && window.EEMTS_UI) {
			window.EEMTS_UI.toast(`Synced ${synced} offline submission(s) to server.`, 'success');
		}
		if (dropped > 0 && window.EEMTS_UI) {
			window.EEMTS_UI.toast(`${dropped} queued offline item(s) could not be accepted by the server and were cleared.`, 'warning');
		}
		if (typeof onSynced === 'function') {
			onSynced();
		}
		Object.assign(summary, { synced, dropped, failed, pausedForAuth });
		return summary;
	}

	async function renderStatus() {
		const badge = document.getElementById('eemts-offline-status');
		const topBanner = document.getElementById('eemts-low-conn-bar');
		const items = await getAll();
		const lowBw = isLowBandwidth();

		if (badge) {
			if (items.length > 0) {
				badge.innerHTML = `<span class="badge text-bg-warning"><i data-lucide="refresh-cw" class="eemts-icon-xs me-1"></i> ${items.length} queued offline</span>`;
			} else if (!navigator.onLine) {
				badge.innerHTML = `<span class="badge text-bg-secondary">Offline Mode (IndexedDB Cache Active)</span>`;
			} else if (lowBw) {
				badge.innerHTML = `<span class="badge text-bg-info">Low-Bandwidth Mode (Auto-Compression On)</span>`;
			} else {
				badge.innerHTML = `<span class="eemts-badge-green-soft">Online &amp; Synced</span>`;
			}
			if (window.lucide && typeof window.lucide.createIcons === 'function') {
				window.lucide.createIcons({ root: badge });
			}
		}

		if (topBanner) {
			if (!navigator.onLine) {
				topBanner.style.display = 'flex';
				topBanner.innerHTML = `<span><i data-lucide="wifi-off" class="eemts-icon-xs me-2"></i><strong>Offline Mode:</strong> Viewing cached data. Any new workshops, implementations, or stories will queue safely and auto-sync when connection returns (${items.length} pending).</span>`;
			} else if (items.length > 0) {
				topBanner.style.display = 'flex';
				const lastFailed = items.filter((it) => it.lastError).sort((a, b) => (Number(b.lastAttemptAt) || 0) - (Number(a.lastAttemptAt) || 0))[0];
				const lastNote = lastFailed ? ` <span class="eemts-offline-last-error">Last try: ${escText(lastFailed.lastError)}</span>` : '';
				topBanner.innerHTML = `<span><i data-lucide="cloud-upload" class="eemts-icon-xs me-2"></i><strong>${items.length} offline item(s) waiting to sync.</strong>${lastNote}</span><button type="button" class="btn btn-sm eemts-btn-outline fw-semibold py-0 px-2" id="btn-manual-sync-now">Sync Now</button>`;
			} else if (lowBw) {
				topBanner.style.display = 'flex';
				topBanner.innerHTML = `<span><i data-lucide="wifi" class="eemts-icon-xs me-2"></i><strong>Low-Connectivity Saver Active:</strong> Photos are automatically compressed before upload so your stories arrive cleanly on slow networks.</span>`;
			} else {
				topBanner.style.display = 'none';
			}
			if (window.lucide && typeof window.lucide.createIcons === 'function') {
				window.lucide.createIcons({ root: topBanner });
			}
		}
	}

	return {
		enqueue,
		flushQueue,
		renderStatus,
		saveReadCache,
		loadReadCache,
		clearReadCache,
		clearAllUserData,
		saveStoryDraft,
		loadStoryDraft,
		clearStoryDraft,
		isLowBandwidth
	};
})();
