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

	// A refused item stays on the device, out of the replay, until the user downloads, retries or discards it.
	async function markRefused(item, err, status) {
		await putItem(Object.assign({}, item, {
			refused: true,
			refusedAt: Date.now(),
			refusedStatus: status,
			refusedMessage: String((err && err.message) || ('Request failed (' + status + ')')),
		}));
	}

	async function putItem(row) {
		const db = await openDb();
		await new Promise((resolve, reject) => {
			const tx = db.transaction(STORE_PENDING, 'readwrite');
			tx.objectStore(STORE_PENDING).put(row);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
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
	let poster = null;

	// state.js registers how to send a queued item, so "Try again" in the review window can send at once.
	function setPoster(postFn, onSynced) {
		poster = typeof postFn === 'function' ? { postFn, onSynced } : null;
	}

	function flushQueue(postFn, onSynced) {
		if (typeof postFn !== 'function') {
			if (!poster) return Promise.resolve({ synced: 0, refused: 0, failed: 0, remaining: 0, pausedForAuth: false, offline: !navigator.onLine });
			postFn = poster.postFn;
			onSynced = poster.onSynced;
		}
		// One replay at a time: online events, the manual button and boot can overlap.
		if (flushInFlight) return flushInFlight;
		flushInFlight = runFlush(postFn, onSynced).finally(() => { flushInFlight = null; });
		return flushInFlight;
	}

	// Returns { synced, refused, failed, remaining, pausedForAuth, offline }. A submission leaves the
	// device only once the server accepted it. A refusal keeps it for review, and a lost connection or
	// a server error keeps it queued, however often it happens. remaining counts items still to send.
	async function runFlush(postFn, onSynced) {
		const summary = { synced: 0, refused: 0, failed: 0, remaining: 0, pausedForAuth: false, offline: false };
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
					try {
						await markRefused(item, err, status);
						refused++;
					} catch (dbErr) {}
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
		try { summary.remaining = (await getAll()).filter((it) => !it.refused).length; } catch (e) {}
		try { await renderStatus(); } catch (e) {}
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

	const STATUS_ICONS = {
		'refresh-cw': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
		'alert-triangle': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
		'wifi-off': '<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>',
		'cloud-upload': '<path d="M12 13v8"/><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="m8 17 4-4 4 4"/>',
		'wifi': '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.859a10 10 0 0 1 14 0"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/>',
	};

	function statusIcon(name, extraClass) {
		const paths = STATUS_ICONS[name] || '';
		return `<svg class="eemts-icon-xs ${extraClass || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
	}

	async function renderStatus() {
		const badge = document.getElementById('eemts-offline-status');
		const topBanner = document.getElementById('eemts-low-conn-bar');
		const all = await getAll();
		const items = all.filter((it) => !it.refused);
		const refusedCount = all.length - items.length;
		const lowBw = isLowBandwidth();
		const reviewBtn = refusedCount > 0
			? `<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold py-0 px-2" id="btn-offline-review">Review ${refusedCount} refused</button>`
			: '';

		if (badge) {
			if (items.length > 0) {
				badge.innerHTML = `<span class="badge text-bg-warning">${statusIcon('refresh-cw', 'me-1')} ${items.length} queued offline</span>`;
			} else if (refusedCount > 0) {
				badge.innerHTML = `<span class="badge text-bg-warning">${statusIcon('alert-triangle', 'me-1')} ${refusedCount} need review</span>`;
			} else if (!navigator.onLine) {
				badge.innerHTML = `<span class="badge text-bg-secondary">Offline Mode (IndexedDB Cache Active)</span>`;
			} else if (lowBw) {
				badge.innerHTML = `<span class="badge text-bg-info">Low-Bandwidth Mode (Auto-Compression On)</span>`;
			} else {
				badge.innerHTML = `<span class="eemts-badge-green-soft">Online &amp; Synced</span>`;
			}
		}

		if (topBanner) {
			if (!navigator.onLine) {
				topBanner.style.display = 'flex';
				topBanner.innerHTML = `<span>${statusIcon('wifi-off', 'me-2')}<strong>Offline Mode:</strong> Viewing cached data. Any new workshops, implementations, or stories will queue safely and auto-sync when connection returns (${items.length} pending).</span>${reviewBtn}`;
			} else if (items.length > 0) {
				topBanner.style.display = 'flex';
				const lastFailed = items.filter((it) => it.lastError).sort((a, b) => (Number(b.lastAttemptAt) || 0) - (Number(a.lastAttemptAt) || 0))[0];
				const lastNote = lastFailed ? ` <span class="eemts-offline-last-error">Last try: ${escText(lastFailed.lastError)}</span>` : '';
				topBanner.innerHTML = `<span>${statusIcon('cloud-upload', 'me-2')}<strong>${items.length} offline item(s) waiting to sync.</strong>${lastNote}</span><span class="d-flex flex-wrap gap-2"><button type="button" class="btn btn-sm eemts-btn-outline fw-semibold py-0 px-2" id="btn-manual-sync-now">Sync Now</button>${reviewBtn}</span>`;
			} else if (refusedCount > 0) {
				topBanner.style.display = 'flex';
				topBanner.innerHTML = `<span>${statusIcon('alert-triangle', 'me-2')}<strong>The server refused ${refusedCount} offline item(s).</strong> They are kept on this device until you review them.</span>${reviewBtn}`;
			} else if (lowBw) {
				topBanner.style.display = 'flex';
				topBanner.innerHTML = `<span>${statusIcon('wifi', 'me-2')}<strong>Low-Connectivity Saver Active:</strong> Photos are automatically compressed before upload so your stories arrive cleanly on slow networks.</span>`;
			} else {
				topBanner.style.display = 'none';
			}
		}
	}

	const ENDPOINT_LABELS = {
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

	// Plain-text description of a queued item: what it was and which record it names.
	function describeItem(item) {
		const endpoint = String((item && item.endpoint) || '');
		const p = (item && item.payload) || {};
		let label = ENDPOINT_LABELS[endpoint];
		if (!label) {
			if (endpoint.indexOf('/stories/') === 0) label = 'Story';
			else if (endpoint.indexOf('/records/') === 0) label = 'Record change';
			else label = endpoint || 'Saved change';
		}
		const ref = [p.code, p.reqCode, p.req_code, p.title, p.name].find((v) => typeof v === 'string' && v.trim());
		const extra = [p.nation, p.startDate].filter((v) => typeof v === 'string' && v.trim());
		const qty = Number(p.quantity) > 0 ? Number(p.quantity).toLocaleString() + (p.materialType ? ' ' + p.materialType : '') : '';
		const details = [ref, ...extra, qty].filter(Boolean).join(' · ');
		return { label, details };
	}

	async function getRefused() {
		return (await getAll()).filter((it) => it.refused);
	}

	async function retryRefused(id) {
		const item = (await getAll()).find((it) => it.id === id);
		if (!item) return null;
		const next = Object.assign({}, item);
		['refused', 'refusedAt', 'refusedStatus', 'refusedMessage', 'attempts', 'lastError', 'lastAttemptAt'].forEach((k) => { delete next[k]; });
		await putItem(next);
		await renderStatus();
		return flushQueue();
	}

	async function discardRefused(id) {
		await removeById(id);
		await renderStatus();
	}

	function fmtWhen(ms) {
		if (!ms) return '';
		try {
			return new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
		} catch (e) {
			return '';
		}
	}

	async function renderReview() {
		const host = document.getElementById('eemts-offline-review-list');
		if (!host) return;
		const rows = await getRefused();
		if (!rows.length) {
			host.innerHTML = '<div class="eemts-gov-empty">Nothing needs review. Every offline item was sent or is still waiting to sync.</div>';
			return;
		}
		host.innerHTML = '<div class="d-flex flex-column gap-2">' + rows.map((it) => {
			const d = describeItem(it);
			const name = d.label + (d.details ? ' · ' + d.details : '');
			const when = [it.queuedAt ? 'Saved offline ' + fmtWhen(it.queuedAt) : '', it.refusedAt ? 'Refused ' + fmtWhen(it.refusedAt) : ''].filter(Boolean).join(' · ');
			return `<div class="eemts-sp-prog" data-offline-id="${Number(it.id)}">
				<div class="d-flex justify-content-between align-items-start gap-2 mb-1"><strong>${escText(name)}</strong><span class="eemts-soft-badge text-nowrap">Refused${it.refusedStatus ? ' (' + Number(it.refusedStatus) + ')' : ''}</span></div>
				<div class="eemts-card-sub">${escText(when)}</div>
				<div class="small mt-1">Reason: ${escText(it.refusedMessage || 'The server did not accept this item.')}</div>
				<div class="eemts-offline-review-actions d-flex flex-wrap gap-2 mt-2">
					<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" data-offline-act="download" aria-label="Download a copy of ${escText(name)}">Download a copy</button>
					<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" data-offline-act="retry" aria-label="Try sending ${escText(name)} again">Try again</button>
					<button type="button" class="btn btn-sm btn-outline-danger fw-semibold" data-offline-act="discard" aria-label="Discard ${escText(name)}">Discard</button>
				</div>
			</div>`;
		}).join('') + '</div>';
	}

	function downloadItem(item) {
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

	async function openReview() {
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openOfflineReview === 'function') {
			if (window.EEMTS_ReactOverlays.openOfflineReview()) return;
		}
		await renderReview();
		const modalEl = document.getElementById('eemtsOfflineReviewModal');
		if (modalEl && window.bootstrap) window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
	}

	async function onReviewAction(ev) {
		const btn = ev.target && ev.target.closest ? ev.target.closest('button[data-offline-act]') : null;
		if (!btn || btn.disabled) return;
		const card = btn.closest('[data-offline-id]');
		const id = card ? Number(card.getAttribute('data-offline-id')) : 0;
		const item = (await getRefused()).find((it) => it.id === id);
		const ui = window.EEMTS_UI || {};
		const say = (msg, type) => { if (typeof ui.toast === 'function') ui.toast(msg, type); };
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
			const ask = typeof ui.confirmDialog === 'function' ? ui.confirmDialog : () => Promise.resolve(window.confirm('Discard this item?'));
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
			let summary = null;
			try {
				summary = await retryRefused(id);
			} catch (e) {}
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

	// One document listener, even if this script is evaluated again (it replaces the previous one).
	function onDocumentClick(ev) {
		const t = ev.target;
		if (t && t.closest && t.closest('#btn-offline-review')) {
			openReview();
			return;
		}
		if (t && t.closest && t.closest('#eemts-offline-review-list')) onReviewAction(ev);
	}
	if (typeof window.__eemtsOfflineReviewClick === 'function') document.removeEventListener('click', window.__eemtsOfflineReviewClick);
	window.__eemtsOfflineReviewClick = onDocumentClick;
	document.addEventListener('click', onDocumentClick);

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
		isLowBandwidth
	};
})();
