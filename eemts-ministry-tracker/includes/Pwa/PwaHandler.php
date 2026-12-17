<?php
namespace EEMTS\Pwa;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class PwaHandler {

	public static function init(): void {
		add_action( 'template_redirect', [ __CLASS__, 'maybe_serve_pwa_asset' ], 1 );
	}

	public static function get_portal_url(): string {
		$pages = get_pages( [
			'meta_key'   => '_eemts_full_portal',
			'meta_value' => '1',
			'number'     => 1,
		] );
		return ! empty( $pages ) ? (string) get_permalink( $pages[0]->ID ) : home_url( '/eemts-portal/' );
	}

	public static function maybe_serve_pwa_asset(): void {
		$raw_type = filter_input( INPUT_GET, 'eemts_pwa', FILTER_SANITIZE_FULL_SPECIAL_CHARS );
		if ( ! is_string( $raw_type ) || '' === $raw_type ) {
			return;
		}
		$type = sanitize_key( $raw_type );

		if ( 'manifest' === $type ) {
			self::serve_manifest();
			exit;
		}
		if ( 'sw' === $type ) {
			self::serve_service_worker();
			exit;
		}
		if ( 'icon' === $type ) {
			self::serve_svg_icon();
			exit;
		}
	}

	private static function serve_manifest(): void {
		$portal_title = (string) get_option( 'eemts_brand_portal_title', 'EE Ministry Tracking System' );
		$start_url    = self::get_portal_url();
		$app_icon     = trim( (string) get_option( 'eemts_brand_app_icon', '' ) );
		$favicon      = trim( (string) get_option( 'eemts_brand_favicon', '' ) );
		$primary_icon = $app_icon !== '' ? $app_icon : $favicon;
		$icon_svg_url = add_query_arg( 'eemts_pwa', 'icon', home_url( '/' ) );

		$fallback_192 = EEMTS_PLUGIN_URL . 'assets/icons/eemts-icon-192.png';
		$fallback_512 = EEMTS_PLUGIN_URL . 'assets/icons/eemts-icon-512.png';

		$icons = [];
		if ( $primary_icon !== '' ) {
			$ext  = strtolower( (string) pathinfo( (string) wp_parse_url( $primary_icon, PHP_URL_PATH ), PATHINFO_EXTENSION ) );
			$mime = 'svg' === $ext ? 'image/svg+xml' : ( 'webp' === $ext ? 'image/webp' : 'image/png' );
			if ( 'image/png' === $mime || 'image/webp' === $mime ) {
				$icons[] = [ 'src' => $primary_icon, 'sizes' => '192x192', 'type' => $mime, 'purpose' => 'any' ];
				$icons[] = [ 'src' => $primary_icon, 'sizes' => '512x512', 'type' => $mime, 'purpose' => 'any' ];
				$icons[] = [ 'src' => $primary_icon, 'sizes' => '512x512', 'type' => $mime, 'purpose' => 'maskable' ];
			} else {
				$icons[] = [ 'src' => $fallback_192, 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'any' ];
				$icons[] = [ 'src' => $fallback_512, 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any' ];
				$icons[] = [ 'src' => $fallback_512, 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'maskable' ];
				$icons[] = [ 'src' => $primary_icon, 'sizes' => 'any', 'type' => $mime, 'purpose' => 'any' ];
			}
		} else {
			$icons[] = [ 'src' => $fallback_192, 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'any' ];
			$icons[] = [ 'src' => $fallback_512, 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any' ];
			$icons[] = [ 'src' => $fallback_512, 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'maskable' ];
		}
		$icons[] = [
			'src'     => $icon_svg_url,
			'sizes'   => 'any',
			'type'    => 'image/svg+xml',
			'purpose' => 'any',
		];

		$manifest = [
			'id'                          => $start_url,
			'name'                        => $portal_title,
			'short_name'                  => 'EEMTS',
			'description'                 => 'Evangelism Explosion International Global Ministry Tracking System',
			'start_url'                   => $start_url,
			'scope'                       => '/',
			'display'                     => 'standalone',
			'display_override'            => [ 'window-controls-overlay', 'standalone' ],
			'orientation'                 => 'any',
			'background_color'            => '#f3f5f7',
			'theme_color'                 => '#003595',
			'categories'                  => [ 'productivity', 'business', 'education' ],
			'prefer_related_applications' => false,
			'related_applications'        => [
				[
					'platform' => 'webapp',
					'url'      => add_query_arg( 'eemts_pwa', 'manifest', home_url( '/' ) ),
				],
			],
			'shortcuts'                   => [
				[
					'name'        => 'New Workshop',
					'short_name'  => 'Workshop',
					'description' => 'Schedule or record a training workshop',
					'url'         => add_query_arg( [ 'tab' => 'workshops', 'action' => 'new-ws' ], $start_url ),
					'icons'       => [ [ 'src' => $fallback_192, 'sizes' => '192x192', 'type' => 'image/png' ] ],
				],
				[
					'name'        => 'New Implementation',
					'short_name'  => 'Implementation',
					'description' => 'Record a local church implementation semester',
					'url'         => add_query_arg( [ 'tab' => 'implementations', 'action' => 'new-impl' ], $start_url ),
					'icons'       => [ [ 'src' => $fallback_192, 'sizes' => '192x192', 'type' => 'image/png' ] ],
				],
				[
					'name'        => 'Ministry Calendar',
					'short_name'  => 'Calendar',
					'description' => 'View upcoming workshops and graduations',
					'url'         => add_query_arg( [ 'tab' => 'calendar' ], $start_url ),
					'icons'       => [ [ 'src' => $fallback_192, 'sizes' => '192x192', 'type' => 'image/png' ] ],
				],
				[
					'name'        => 'Governance & Stock',
					'short_name'  => 'Governance',
					'description' => 'Check material stock balances and field stories',
					'url'         => add_query_arg( [ 'tab' => 'restocks' ], $start_url ),
					'icons'       => [ [ 'src' => $fallback_192, 'sizes' => '192x192', 'type' => 'image/png' ] ],
				],
			],
			'icons'                       => $icons,
		];

		nocache_headers();
		header( 'Content-Type: application/manifest+json; charset=UTF-8' );
		echo wp_json_encode( $manifest, JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT );
	}

	private static function serve_service_worker(): void {
		$ver        = EEMTS_VERSION;
		$portal_url = self::get_portal_url();
		$shell_urls = [
			\EEMTS\Frontend\ReactScreens::asset_url( 'assets/css/eemts-portal.min.css' ),
			EEMTS_PLUGIN_URL . 'assets/icons/eemts-icon-192.png',
			EEMTS_PLUGIN_URL . 'assets/icons/eemts-icon-512.png',
			'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js',
		];
		// React ES-module bundle and all lazy chunks (includes the unified TypeScript runtime).
		$react_urls = \EEMTS\Frontend\ReactScreens::precache_urls();
		$shell_urls = array_merge( $shell_urls, $react_urls );
		// The bundle files' mtimes (and the hashed chunk names) version the shell cache, so a rebuild installs a new
		// worker and activate drops the old shell cache.
		$react_files = array_merge(
			[ \EEMTS\Frontend\ReactScreens::JS_FILE, \EEMTS\Frontend\ReactScreens::CSS_FILE ],
			\EEMTS\Frontend\ReactScreens::chunk_files(),
			[ 'assets/css/eemts-portal.min.css' ]
		);
		$react_mt = implode(
			'|',
			array_map(
				static fn ( string $rel ): string => is_readable( EEMTS_PLUGIN_DIR . $rel ) ? $rel . ':' . (string) @filemtime( EEMTS_PLUGIN_DIR . $rel ) : '',
				$react_files
			)
		);
		$cache_ver = $ver . ( '' !== trim( $react_mt, '|' ) ? '-' . substr( md5( $react_mt ), 0, 8 ) : '' );

		header( 'Content-Type: application/javascript; charset=UTF-8' );
		header( 'Service-Worker-Allowed: /' );
		header( 'Cache-Control: no-cache, no-store, must-revalidate' );

		echo "const EEMTS_CACHE = 'eemts-shell-v" . esc_js( $cache_ver ) . "';\n";
		echo "const EEMTS_CDN_CACHE = 'eemts-cdn-v" . esc_js( $ver ) . "';\n";
		echo "const EEMTS_API_CACHE = 'eemts-api-v" . esc_js( $ver ) . "';\n";
		echo "const EEMTS_GEO_CACHE = 'eemts-geo-v" . esc_js( $ver ) . "';\n";
		echo "const PORTAL_URL = " . wp_json_encode( $portal_url, JSON_UNESCAPED_SLASHES ) . ";\n";
		echo "const SHELL_URLS = " . wp_json_encode( $shell_urls, JSON_UNESCAPED_SLASHES ) . ";\n";
		echo <<<'JS'
self.addEventListener('install', (event) => {
	self.skipWaiting();
	event.waitUntil(
		Promise.all([caches.open(EEMTS_CACHE), caches.open(EEMTS_CDN_CACHE)]).then(async ([shell, cdn]) => {
			// Third-party files go to the CDN cache, which is the only cache the CDN fetch handler reads.
			// cache: 'reload' skips the browser's HTTP cache, so a new worker never stores an older file.
			await Promise.allSettled(
				SHELL_URLS.map((u) => {
					const sameOrigin = new URL(u, self.location.href).origin === self.location.origin;
					return (sameOrigin ? shell : cdn).add(sameOrigin ? new Request(u, { cache: 'reload' }) : u).catch(() => {});
				})
			);
		})
	);
});

self.addEventListener('message', (event) => {
	if (event.data && event.data.type === 'SKIP_WAITING') {
		self.skipWaiting();
	}
	if (event.data && event.data.type === 'CLEAR_API_CACHE') {
		// Sign-out: drop cached ministry data and the signed-in copy of the portal page.
		const done = Promise.all([
			caches.delete(EEMTS_API_CACHE),
			caches.open(EEMTS_CACHE).then((cache) => cache.delete(PORTAL_URL)),
		]).catch(() => {});
		if (event.waitUntil) event.waitUntil(done);
	}
});

self.addEventListener('activate', (event) => {
	const keep = new Set([EEMTS_CACHE, EEMTS_CDN_CACHE, EEMTS_API_CACHE, EEMTS_GEO_CACHE]);
	event.waitUntil(
		caches.keys().then((keys) =>
			Promise.all(keys.filter((k) => k.startsWith('eemts-') && !keep.has(k)).map((k) => caches.delete(k)))
		).then(() => self.clients.claim())
	);
});

self.addEventListener('sync', (event) => {
	if (event.tag === 'eemts-sync-queue') {
		event.waitUntil(
			self.clients.matchAll({ type: 'window' }).then((clients) => {
				clients.forEach((client) => client.postMessage({ type: 'EEMTS_TRIGGER_SYNC' }));
			})
		);
	}
});

self.addEventListener('push', (event) => {
	let payload = {};
	try {
		payload = event.data ? event.data.json() : {};
	} catch (e) {
		try { payload = { body: event.data ? event.data.text() : '' }; } catch (e2) {}
	}
	const title = payload.title || 'EEMTS Ministry Alert';
	const options = {
		body: payload.body || 'New ministry activity update available.',
		icon: SHELL_URLS[1] || '',
		badge: SHELL_URLS[1] || '',
		tag: payload.tag || 'eemts-alert',
		data: { url: payload.url || PORTAL_URL },
	};
	event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const targetUrl = (event.notification && event.notification.data && event.notification.data.url) ? event.notification.data.url : PORTAL_URL;
	event.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
			for (const client of clients) {
				if (client.url && client.url.indexOf(new URL(PORTAL_URL).pathname) !== -1 && 'focus' in client) {
					client.navigate(targetUrl).catch(() => {});
					return client.focus();
				}
			}
			if (self.clients.openWindow) {
				return self.clients.openWindow(targetUrl);
			}
		})
	);
});

// Cache entries are partitioned by an opaque per-user scope (HMAC of the email, sent by the client as
// X-EEMTS-Cache-Scope). Requests without a scope are never cached, so one user can never be served
// another user's jurisdiction data from a shared device cache.
function buildSessionScopedKey(req) {
	const scope = (req.headers.get('X-EEMTS-Cache-Scope') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
	if (!scope) return null;
	const u = new URL(req.url);
	u.searchParams.set('_sw_s', scope);
	return new Request(u.toString(), { method: 'GET' });
}

self.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET') return;
	const url = new URL(req.url);

	if (url.pathname.includes('/wp-admin/')) return;

	// 1. Network-First with offline cache fallback for read-only ministry data API endpoints (strictly session-scoped)
	if (url.pathname.includes('/wp-json/eemts/v1/')) {
		if (/\/wp-json\/eemts\/v1\/(?:auth|profile|user|logs)(?:\/|$)/.test(url.pathname)) return;
		const isCacheableFeed = /\/wp-json\/eemts\/v1\/(?:data|inventory|strategic-plan|governance|v2\/gis\/saturation|quality\/scorecard)(?:\/|$)/.test(url.pathname);
		if (!isCacheableFeed) return;

		const scopedReq = buildSessionScopedKey(req);
		if (!scopedReq) return;
		event.respondWith(
			caches.open(EEMTS_API_CACHE).then(async (cache) => {
				try {
					const fresh = await fetch(req);
					if (fresh && fresh.status === 200) {
						cache.put(scopedReq, fresh.clone()).catch(() => {});
					}
					return fresh;
				} catch (e) {
					const cached = await cache.match(scopedReq);
					if (cached) return cached;
					return new Response(JSON.stringify({ error: 'Offline and no cached data available.' }), {
						status: 503,
						headers: { 'Content-Type': 'application/json' }
					});
				}
			})
		);
		return;
	}

	// 2. Cache-First for trusted third-party CDN assets (Flags, Google Fonts, Chart.js)
	const isTrustedCdn = ['flagcdn.com', 'cdn.jsdelivr.net', 'unpkg.com', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname);
	if (isTrustedCdn) {
		event.respondWith(
			caches.open(EEMTS_CDN_CACHE).then(async (cache) => {
				const cached = await cache.match(req);
				if (cached) return cached;
				try {
					const resp = await fetch(req);
					if (resp && (resp.status === 200 || resp.type === 'opaque')) {
						cache.put(req, resp.clone()).catch(() => {});
					}
					return resp;
				} catch (e) {
					return cached || Response.error();
				}
			})
		);
		return;
	}

	// 2b. Cache-First with background revalidation (Stale-While-Revalidate) for static TopoJSON packs
	if (/\/assets\/geo\/.*\.topo\.json$/i.test(url.pathname)) {
		event.respondWith(
			caches.open(EEMTS_GEO_CACHE).then(async (cache) => {
				const cached = await cache.match(req);
				if (cached) {
					fetch(req).then((resp) => {
						if (resp && resp.status === 200) {
							cache.put(req, resp.clone()).catch(() => {});
						}
					}).catch(() => {});
					return cached;
				}
				try {
					const resp = await fetch(req);
					if (resp && resp.status === 200) {
						cache.put(req, resp.clone()).catch(() => {});
					}
					return resp;
				} catch (e) {
					return Response.error();
				}
			})
		);
		return;
	}

	// 3. Cache-First for local plugin assets: every URL names one build (?ver=<version>.<mtime>, or a
	// content-hashed chunk name), so a cached copy is never stale.
	if (url.pathname.includes('/assets/')) {
		event.respondWith(
			caches.match(req).then((cached) => {
				if (cached) return cached;
				return fetch(req).then((resp) => {
					if (resp && resp.status === 200) {
						const clone = resp.clone();
						caches.open(EEMTS_CACHE).then((cache) => cache.put(req, clone)).catch(() => {});
					}
					return resp;
				});
			})
		);
		return;
	}

	// 4. Network-First for HTML App Shell navigation (NEVER serve stale logged-out HTML or old version HTML when online)
	if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
		event.respondWith(
			fetch(req, { cache: 'no-store' }).then((resp) => {
				// Only the portal page itself may refresh the offline shell copy: the worker's
				// scope is the whole site, and caching a blog page under PORTAL_URL would
				// replace the portal shell with unrelated HTML.
				const portalPath = new URL(PORTAL_URL).pathname.replace(/\/+$/, '');
				const isPortalPage = url.pathname.replace(/\/+$/, '') === portalPath;
				if (isPortalPage && resp && resp.status === 200 && resp.type === 'basic') {
					const clone = resp.clone();
					caches.open(EEMTS_CACHE).then((cache) => cache.put(PORTAL_URL, clone)).catch(() => {});
				}
				return resp;
			}).catch(async () => {
				const cached = await caches.match(PORTAL_URL);
				return cached || Response.error();
			})
		);
	}
});
JS;
	}

	private static function serve_svg_icon(): void {
		header( 'Content-Type: image/svg+xml; charset=UTF-8' );
		header( 'Cache-Control: public, max-age=86400' );
		echo '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">'
			. '<rect width="512" height="512" rx="112" fill="#003595"/>'
			. '<circle cx="256" cy="256" r="168" fill="none" stroke="#ffffff" stroke-width="20"/>'
			. '<ellipse cx="256" cy="256" rx="84" ry="168" fill="none" stroke="#ffffff" stroke-width="15"/>'
			. '<line x1="88" y1="256" x2="424" y2="256" stroke="#ffffff" stroke-width="15"/>'
			. '<path d="M120 174 Q256 212 392 174" fill="none" stroke="#ffffff" stroke-width="15"/>'
			. '<path d="M120 338 Q256 300 392 338" fill="none" stroke="#ffffff" stroke-width="15"/>'
			. '<path d="M150 326 C200 236, 288 180, 380 164 C342 248, 266 306, 150 326 Z" fill="#003595" stroke="#ffffff" stroke-width="20"/>'
			. '<path d="M126 302 L168 318 L142 360" fill="none" stroke="#ffffff" stroke-width="18" stroke-linecap="round"/>'
			. '</svg>';
	}
}
