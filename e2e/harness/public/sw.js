/* eslint-disable no-restricted-globals */
const EEMTS_SHELL_CACHE = 'eemts-shell-v1';
const EEMTS_GEO_CACHE = 'EEMTS_GEO_CACHE';

self.addEventListener('install', (event) => {
	event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
	const keep = new Set([EEMTS_SHELL_CACHE, EEMTS_GEO_CACHE]);
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k.startsWith('eemts-') && !keep.has(k)).map((k) => caches.delete(k))))
			.then(() => self.clients.claim()),
	);
});

self.addEventListener('message', (event) => {
	if (event.data && event.data.type === 'SKIP_WAITING') {
		self.skipWaiting();
	}
});

self.addEventListener('push', (event) => {
	let payload = {};
	try {
		payload = event.data ? event.data.json() : {};
	} catch {
		try {
			payload = { body: event.data ? event.data.text() : '' };
		} catch {
			payload = {};
		}
	}
	const title = payload.title || 'EEMTS Ministry Alert';
	const options = {
		body: payload.body || 'New ministry activity update available.',
		icon: '/assets/icons/eemts-icon-192.png',
		badge: '/assets/icons/ee-badge.png',
		tag: payload.tag || 'eemts-alert',
		data: { url: payload.url || '/' },
	};
	const notifPromise = self.registration.showNotification(title, options);
	if (typeof event.waitUntil === 'function') {
		try {
			event.waitUntil(notifPromise);
		} catch {
			// Synthetic PushEvent in Playwright lacks an extendable lifetime; notification still posts.
		}
	}
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const targetUrl = (event.notification && event.notification.data && event.notification.data.url) || '/';
	event.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
			for (const client of clients) {
				if ('focus' in client) {
					return client.focus();
				}
			}
			if (self.clients.openWindow) {
				return self.clients.openWindow(targetUrl);
			}
			return undefined;
		}),
	);
});

self.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET') return;
	const url = new URL(req.url);

	if (/\/assets\/geo\/.*\.topo\.json$/i.test(url.pathname)) {
		event.respondWith(
			caches.open(EEMTS_GEO_CACHE).then(async (cache) => {
				const cached = await cache.match(req);
				if (cached) {
					fetch(req)
						.then((resp) => {
							if (resp && resp.status === 200) {
								cache.put(req, resp.clone()).catch(() => {});
							}
						})
						.catch(() => {});
					return cached;
				}
				const resp = await fetch(req);
				if (resp && resp.status === 200) {
					await cache.put(req, resp.clone()).catch(() => {});
				}
				return resp;
			}),
		);
	}
});
