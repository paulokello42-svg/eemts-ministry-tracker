<?php
/**
 * Full-Canvas EEMTS Portal Shell (React-First Architecture).
 * Slim mount shell for the ES-module React 19 UI + thin legacy state/API/offline bridges.
 * Zero Bootstrap CDN CSS/JS; zero Lucide CDN; on-demand Chart.js; zero hidden legacy modals.
 *
 * @package EEMTS
 * @author  Paul Okello
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! defined( 'DONOTCACHEPAGE' ) ) {
	define( 'DONOTCACHEPAGE', true );
}
if ( ! headers_sent() ) {
	if ( function_exists( 'nocache_headers' ) ) {
		nocache_headers();
	}
	header( 'X-Content-Type-Options: nosniff' );
	header( 'X-Frame-Options: SAMEORIGIN' );
	header( 'Referrer-Policy: strict-origin-when-cross-origin' );
	header( 'Permissions-Policy: camera=(self), microphone=(self), geolocation=()' );
	header( "Content-Security-Policy: frame-ancestors 'self'; object-src 'none'; base-uri 'self'" );
	if ( is_ssl() || ( isset( $_SERVER['HTTP_X_FORWARDED_PROTO'] ) && 'https' === strtolower( trim( (string) $_SERVER['HTTP_X_FORWARDED_PROTO'] ) ) ) ) {
		header( 'Strict-Transport-Security: max-age=31536000; includeSubDomains' );
	}
}

$rest_url      = esc_url_raw( rest_url( 'eemts/v1' ) );
$wp_nonce      = wp_create_nonce( 'wp_rest' );
$server_authed = ( class_exists( '\EEMTS\Auth\SessionManager' ) && '' !== \EEMTS\Auth\SessionManager::get_current_email() );
$portal_title  = (string) get_option( 'eemts_brand_portal_title', 'EE Ministry Tracking System' );
$org_name      = (string) get_option( 'eemts_brand_org_name', 'Evangelism Explosion International' );
$logo_color    = (string) get_option( 'eemts_brand_logo_color', '' );
$logo_white    = (string) get_option( 'eemts_brand_logo_white', '' );
$favicon_url   = (string) get_option( 'eemts_brand_favicon', '' );
$app_icon_url  = (string) get_option( 'eemts_brand_app_icon', '' );

$eemts_initial_dir = is_rtl() ? 'rtl' : 'ltr';
$eemts_rtl_locales = array_keys(
	array_filter(
		\EEMTS\I18n\Translator::SUPPORTED_LOCALES,
		static function ( $info ) {
			return 'rtl' === ( $info['dir'] ?? '' );
		}
	)
);

$default_svg_favicon = 'data:image/svg+xml,' . rawurlencode( '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="#003595"/><circle cx="50" cy="50" r="36" fill="none" stroke="#ffffff" stroke-width="5"/><path d="M26 64 C38 44, 56 32, 76 28 C68 48, 50 60, 26 64 Z" fill="#003595" stroke="#ffffff" stroke-width="5"/></svg>' );
?>
<!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
	<meta charset="<?php bloginfo( 'charset' ); ?>">
	<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
	<title><?php echo esc_html( $portal_title ); ?> &mdash; <?php echo esc_html( $org_name ); ?></title>
	<meta name="description" content="Evangelism Explosion International global ministry intelligence portal for tracking training workshops, local church implementations, annual strategic plans, material inventory, and field stories.">
	<link rel="canonical" href="<?php echo esc_url( \EEMTS\Pwa\PwaHandler::get_portal_url() ); ?>">
	<meta property="og:type" content="website">
	<meta property="og:title" content="<?php echo esc_attr( $portal_title ); ?>">
	<meta property="og:description" content="Global ministry intelligence portal for Evangelism Explosion International.">
	<meta property="og:url" content="<?php echo esc_url( \EEMTS\Pwa\PwaHandler::get_portal_url() ); ?>">
	<meta name="theme-color" content="#003595">
	<meta name="mobile-web-app-capable" content="yes">
	<meta name="apple-mobile-web-app-capable" content="yes">
	<meta name="apple-mobile-web-app-status-bar-style" content="default">
	<meta name="apple-mobile-web-app-title" content="EEMTS">
	<link rel="manifest" href="<?php echo esc_url( add_query_arg( 'eemts_pwa', 'manifest', home_url( '/' ) ) ); ?>">
	<link rel="icon" href="<?php echo esc_url( $favicon_url !== '' ? $favicon_url : $default_svg_favicon ); ?>">
	<link rel="apple-touch-icon" href="<?php echo esc_url( $app_icon_url !== '' ? $app_icon_url : ( $favicon_url !== '' ? $favicon_url : EEMTS_PLUGIN_URL . 'assets/icons/eemts-icon-192.png' ) ); ?>">
	<script>
		// Before first paint: the portal language the user chose (i18n.js keeps it in eemts_locale) sets the
		// page direction immediately, so Arabic never flashes a left-to-right layout.
		(function () {
			try {
				var rtlLocales = <?php echo wp_json_encode( $eemts_rtl_locales ); ?>;
				var loc = localStorage.getItem('eemts_locale');
				if (!loc) return;
				var dir = rtlLocales.indexOf(loc) !== -1 ? 'rtl' : 'ltr';
				var root = document.documentElement;
				root.setAttribute('dir', dir);
				root.setAttribute('lang', loc);
			} catch (e) {}
		})();
	</script>
	<link rel="preconnect" href="https://fonts.googleapis.com">
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
	<link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
	<link href="<?php echo esc_url( \EEMTS\Frontend\ReactScreens::asset_url( 'assets/css/eemts-portal.min.css' ) ); ?>" rel="stylesheet">
	<?php echo \EEMTS\Frontend\ReactScreens::style_tag(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- built with esc_url(); '' unless a React screen is enabled. ?>
	<script>
		(function(){
			try {
				var saved = localStorage.getItem('eemts_theme');
				var sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
				var t = saved || (sysDark ? 'dark' : 'light');
				if (t === 'dark') {
					document.documentElement.setAttribute('data-bs-theme', 'dark');
					document.documentElement.setAttribute('data-eemts-theme', 'dark');
				}
			} catch (e) {}

			// 0ms Pre-Paint Session Guard: if server session OR the non-secret 45m client expiry hint is active,
			// mark <html> immediately before <body> renders so the login screen never flashes on refresh.
			try {
				var preParams = new URLSearchParams(window.location.search);
				var hasSetupLink = Boolean(preParams.get('eemts_first_setup') || preParams.get('eemts_pin_reset'));
				var serverAuthed = <?php echo $server_authed ? 'true' : 'false'; ?>;
				localStorage.removeItem('eemts_session_token');
				var expAt = Number(localStorage.getItem('eemts_session_expires_at') || '0');
				var withinSafeWindow = expAt > 0 && Date.now() < expAt;
				if (!hasSetupLink && (serverAuthed || withinSafeWindow)) {
					document.documentElement.classList.add('eemts-session-active');
				}
			} catch (e2) {}

			// 6-second Failsafe Watchdog: prevents boot stall on slow/stale networks.
			window.__eemtsBootWatchdog = setTimeout(function(){
				if (window.__eemtsBootFinished) return;
				document.documentElement.classList.remove('eemts-session-active');
				var authEl = document.getElementById('eemts-auth-screen');
				var ld = document.getElementById('eemts-auth-loader');
				var ob = document.getElementById('eemts-otp-box');
				if (authEl) authEl.style.display = '';
				if (ld) ld.style.display = 'none';
				if (ob) ob.style.display = 'block';
			}, 6000);

			// Recovery when the React bundle cannot start (a missing file, or an old cached file after an
			// update). The portal has no other UI, so never leave a blank page: drop the service worker's
			// cached app files (only when online, so offline use survives), ask it to update, and reload.
			// The React error boundaries call this too (frontend/src/ui/Recovery.tsx).
			window.EEMTS_recoverReload = function () {
				var reloaded = false;
				var go = function () { if (!reloaded) { reloaded = true; window.location.reload(); } };
				try { sessionStorage.setItem('eemts_recover_at', String(Date.now())); } catch (e3) {}
				var jobs = [];
				try {
					if (navigator.onLine !== false && window.caches && caches.keys) {
						jobs.push(caches.keys().then(function (keys) {
							return Promise.all(keys.filter(function (k) { return k.indexOf('eemts-shell-') === 0; }).map(function (k) { return caches.delete(k); }));
						}));
					}
					if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
						jobs.push(navigator.serviceWorker.getRegistrations().then(function (regs) {
							return Promise.all(regs.map(function (r) { return r.update().catch(function () {}); }));
						}));
					}
				} catch (e4) {}
				Promise.all(jobs).then(go, go);
				setTimeout(go, 4000);
			};
			var showBootRecovery = function () {
				if (window.EEMTS_React || document.getElementById('eemts-boot-recovery') || !document.body) return;
				try {
					var last = Number(sessionStorage.getItem('eemts_recover_at') || '0');
					if (navigator.onLine !== false && !(last > 0 && Date.now() - last < 60000)) {
						window.EEMTS_recoverReload();
						return;
					}
				} catch (e5) {}
				var dark = document.documentElement.getAttribute('data-eemts-theme') === 'dark';
				var offline = navigator.onLine === false;
				var box = document.createElement('div');
				box.id = 'eemts-boot-recovery';
				box.setAttribute('role', 'alert');
				box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px;font-family:"Open Sans",system-ui,sans-serif;background:' + (dark ? '#0f172a' : '#f3f5f7') + ';color:' + (dark ? '#e2e8f0' : '#231f20') + ';';
				var card = document.createElement('div');
				card.style.cssText = 'max-width:440px;width:100%;border:0;border-radius:16px;padding:24px;box-shadow:0 2px 12px rgba(16,24,40,0.045);background:' + (dark ? '#131c31' : '#ffffff') + ';';
				var h = document.createElement('h1');
				h.textContent = 'The portal could not start';
				h.style.cssText = 'font-size:18px;font-weight:700;margin:0 0 8px;';
				var p = document.createElement('p');
				p.textContent = offline
					? 'You are offline and the portal is not saved on this device yet. Reconnect, then reload.'
					: 'Part of the portal did not load, often right after an update. Reload to get the latest version. Your saved and queued work is kept.';
				p.style.cssText = 'font-size:14px;line-height:1.5;margin:0 0 16px;color:' + (dark ? '#94a3b8' : '#7b858b') + ';';
				var btn = document.createElement('button');
				btn.type = 'button';
				btn.textContent = 'Reload portal';
				btn.style.cssText = 'height:38px;padding:0 16px;border:0;border-radius:12px;background:#003595;color:#ffffff;font-weight:600;font-size:14px;cursor:pointer;';
				btn.addEventListener('click', function () { window.EEMTS_recoverReload(); });
				card.appendChild(h);
				card.appendChild(p);
				card.appendChild(btn);
				box.appendChild(card);
				document.body.appendChild(box);
				btn.focus();
			};
			// The bundle's file failed to download (404, offline without a cached copy).
			window.addEventListener('error', function (ev) {
				var t = ev && ev.target;
				if (t && t.tagName === 'SCRIPT' && String(t.src || '').indexOf('/assets/react/') !== -1) showBootRecovery();
			}, true);
			// Module scripts run before the load event, so the bundle has set window.EEMTS_React by now
			// unless it failed (for example an old cached chunk that no longer matches the new entry).
			window.addEventListener('load', function () { setTimeout(function () { if (!window.EEMTS_React) showBootRecovery(); }, 0); });
		})();
		window.EEMTS_CONFIG = {
			version: <?php echo wp_json_encode( EEMTS_VERSION ); ?>,
			restUrl: <?php echo wp_json_encode( $rest_url ); ?>,
			nonce: <?php echo wp_json_encode( $wp_nonce ); ?>,
			portalTitle: <?php echo wp_json_encode( $portal_title ); ?>,
			orgName: <?php echo wp_json_encode( $org_name ); ?>,
			googleWorkspaceClientId: <?php echo wp_json_encode( trim( (string) get_option( 'eemts_google_workspace_client_id', '' ) ) ); ?>,
			pwaSwUrl: <?php echo wp_json_encode( add_query_arg( 'eemts_pwa', 'sw', home_url( '/' ) ) ); ?>,
			chartJs: {
				url: 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js',
				integrity: 'sha384-9nhczxUqK87bcKHh20fSQcTGD4qq5GhayNYSYWqwBkINBhOfQLg/P5HG5lF1urn4'
			},
			react: <?php echo wp_json_encode( \EEMTS\Frontend\ReactScreens::client_config() ); ?>
		};
	</script>
</head>
<body class="eemts-portal-body"><a href="#eemts-workspace" class="eemts-skip-link">Skip to main workspace</a>

	<!-- 1. AUTH GATE MOUNT HOST (React AuthGate + NdSetupWizard) -->
	<div id="eemts-auth-screen" class="eemts-auth-viewport"<?php echo $server_authed ? ' style="display:none;"' : ''; ?>>
		<?php if ( $logo_color !== '' ) : ?>
			<img src="<?php echo esc_url( $logo_color ); ?>" alt="<?php echo esc_attr( $org_name ); ?>" class="eemts-auth-custom-logo d-none">
		<?php endif; ?>
		<select id="eemts-login-locale-select" class="d-none" aria-hidden="true"></select>
		<div id="eemts-auth-loader" class="d-none" aria-hidden="true"></div>
		<div id="eemts-otp-box" class="d-none" aria-hidden="true"></div>
	</div>

	<!-- 2. TOP NAVIGATION MOUNT HOST (React TopNavbar + backing controls for state.js / i18n.js) -->
	<header id="eemts-top-navbar" class="eemts-top-shell sticky-top"<?php echo $server_authed ? '' : ' style="display:none;"'; ?>>
		<div class="d-none" aria-hidden="true">
			<?php if ( $logo_color !== '' ) : ?>
				<img src="<?php echo esc_url( $logo_color ); ?>" alt="<?php echo esc_attr( $portal_title ); ?>" class="eemts-topbar-custom-logo">
			<?php endif; ?>
			<ul class="nav eemts-pill-nav" id="eemtsMainTabs" role="tablist">
				<li class="nav-item" role="presentation"><button class="nav-link active" data-bs-toggle="tab" data-bs-target="#pane-analytics" type="button" id="tab-btn-analytics" role="tab">Dashboard</button></li>
				<li class="nav-item" role="presentation"><button class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-workshops" type="button" id="tab-btn-workshops" role="tab">Workshops<span id="tab-badge-workshops" style="display:none;">0</span></button></li>
				<li class="nav-item" role="presentation"><button class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-implementations" type="button" id="tab-btn-implementations" role="tab">Implementations<span id="tab-badge-implementations" style="display:none;">0</span></button></li>
				<li class="nav-item" role="presentation"><button class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-calendar" type="button" id="tab-btn-calendar" role="tab">Calendar</button></li>
				<li class="nav-item" role="presentation"><button class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-restocks" type="button" id="tab-btn-restocks" role="tab"><span id="eemts-tab-governance-label">Nation</span><span id="tab-badge-restocks" style="display:none;">0</span></button></li>
				<li class="nav-item" role="presentation"><button class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-stories" type="button" id="tab-btn-stories" role="tab">Stories</button></li>
				<li class="nav-item" role="presentation" id="nav-item-admin" style="display:none;"><button class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-admin" type="button" id="tab-btn-admin" role="tab">Admin</button></li>
			</ul>
			<button type="button" id="eemts-low-data-toggle-btn"></button>
			<button type="button" id="eemts-theme-toggle-btn"></button>
			<select id="eemts-locale-select"></select>
			<button type="button" id="eemts-toggle-original-btn" style="display:none;"></button>
			<button type="button" id="eemts-logout-btn"></button>
			<div id="eemts-offline-status"></div>
		</div>
	</header>

	<!-- 3. MAIN PORTAL WORKSPACE -->
	<main id="eemts-workspace" class="eemts-workspace-main"<?php echo $server_authed ? '' : ' style="display:none;"'; ?>>
		<div class="eemts-container">
			<!-- Live Low-Connectivity / Offline Status Banner (offline-queue.js) -->
			<div id="eemts-low-conn-bar" class="eemts-low-conn-bar mb-3" style="display:none;"></div>

			<!-- Greeting & Filter Bar Mount Host (React GreetingFilterBar + backing RBAC filter controls) -->
			<div class="eemts-greeting-bar eemts-stagger-1">
				<div class="d-none" aria-hidden="true">
					<div id="eemts-main-filter-bar-wrap"></div>
					<button type="button" id="btn-reset-all-filters"></button>
					<button type="button" id="btn-hero-install-app"></button>
					<button type="button" id="btn-hero-add-ws"></button>
					<button type="button" id="btn-hero-add-impl"></button>
					<select id="filter-continent" aria-label="Continent"></select>
					<select id="filter-region" aria-label="Region"></select>
					<select id="filter-nation" aria-label="Nation"></select>
					<select id="filter-program" aria-label="Training Program"></select>
					<select id="filter-year" aria-label="Year"><option value="ALL">All Years</option></select>
					<input type="date" id="filter-date-from" aria-label="From Date">
					<input type="date" id="filter-date-to" aria-label="To Date">
					<button type="button" id="btn-reset-dates"></button>
				</div>
			</div>

			<!-- Upcoming Events Hero Mount Host (React UpcomingEventsStrip) -->
			<section id="eemts-dashboard-upcoming-events-section" class="eemts-card p-4 eemts-stagger-2 mb-4" aria-label="Upcoming Events"></section>

			<!-- Sticky Scope Bar Mount Host (React StickyScopeBar) -->
			<div id="eemts-sticky-scope-bar" class="eemts-sticky-scope-bar" aria-live="polite" style="display:none;"></div>

			<!-- Tab Panes (Mounted on demand by React ES module chunks) -->
			<div class="tab-content">
				<div class="tab-pane fade show active" id="pane-analytics" role="tabpanel">
					<div class="d-none" aria-hidden="true">
						<button type="button" id="btn-open-strategic-plan"></button>
						<button type="button" id="btn-manage-nation-programs"></button>
						<button type="button" id="btn-sp-add-books"></button>
					</div>
				</div>
				<div class="tab-pane fade" id="pane-workshops" role="tabpanel">
					<div class="d-none" aria-hidden="true">
						<input type="search" id="ws-search" aria-label="Search workshops">
						<select id="ws-status-filter" aria-label="Filter workshops by status">
							<option value="ALL">All</option>
							<option value="Scheduled">Scheduled</option>
							<option value="Confirmed">Confirmed</option>
							<option value="Ongoing">Ongoing</option>
							<option value="Completed">Completed</option>
							<option value="Cancelled">Cancelled</option>
						</select>
					</div>
				</div>
				<div class="tab-pane fade" id="pane-implementations" role="tabpanel">
					<div class="d-none" aria-hidden="true">
						<input type="search" id="impl-search" aria-label="Search implementations">
						<select id="impl-status-filter" aria-label="Filter implementations by status">
							<option value="ALL">All</option>
							<option value="Scheduled">Scheduled</option>
							<option value="Currently Ongoing">Currently Ongoing</option>
							<option value="Graduated">Graduated</option>
							<option value="Halted">Halted</option>
						</select>
					</div>
				</div>
				<div class="tab-pane fade" id="pane-calendar" role="tabpanel"></div>
				<div class="tab-pane fade" id="pane-restocks" role="tabpanel">
					<div class="d-none" aria-hidden="true">
						<button type="button" id="btn-open-restock-tab"></button>
						<button type="button" id="btn-tab-add-books"></button>
					</div>
				</div>
				<div class="tab-pane fade" id="pane-stories" role="tabpanel"></div>
				<div class="tab-pane fade" id="pane-admin" role="tabpanel"></div>
			</div>
		</div>
	</main>

	<!-- 4. STICKY MOBILE BOTTOM NAVIGATION BAR (React MobileBottomNav + MobileSheets) -->
	<nav id="eemts-mobile-bottom-nav" class="eemts-mobile-bottom-nav d-md-none"<?php echo $server_authed ? '' : ' style="display:none;"'; ?> aria-label="Mobile Navigation">
		<button type="button" class="eemts-mbn-item active" data-tab-target="tab-btn-analytics"><span>Dashboard</span></button>
		<button type="button" class="eemts-mbn-item" data-tab-target="tab-btn-workshops"><span>Workshops</span></button>
		<button type="button" class="eemts-mbn-item eemts-mbn-quick" id="mbn-btn-quick" data-bs-toggle="offcanvas" data-bs-target="#eemtsMobileQuickSheet" aria-controls="eemtsMobileQuickSheet" aria-haspopup="dialog" aria-label="New record or request" style="display:none;">
			<span class="eemts-mbn-quick-disc" aria-hidden="true"></span><span data-i18n="New">New</span>
		</button>
		<button type="button" class="eemts-mbn-item" data-tab-target="tab-btn-implementations"><span>Impl.</span></button>
		<button type="button" class="eemts-mbn-item eemts-mbn-more" id="mbn-btn-more" data-bs-toggle="offcanvas" data-bs-target="#eemtsMobileMoreSheet" aria-controls="eemtsMobileMoreSheet" aria-haspopup="dialog">
			<span data-i18n="More">More</span>
			<span class="eemts-mbn-badge eemts-tabular" id="mbn-more-badge" style="display:none;"></span>
		</button>
	</nav>

	<div class="offcanvas offcanvas-bottom eemts-mbn-sheet d-md-none" tabindex="-1" id="eemtsMobileMoreSheet" aria-labelledby="eemtsMobileMoreSheet-title">
		<div class="offcanvas-header">
			<h5 class="offcanvas-title eemts-card-title mb-0" id="eemtsMobileMoreSheet-title">More</h5>
			<button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Close"></button>
		</div>
		<div class="offcanvas-body pt-0">
			<div class="eemts-mbn-sheet-list">
				<button type="button" class="eemts-mbn-sheet-item" data-tab-target="tab-btn-calendar"><span data-i18n="Calendar">Calendar</span></button>
				<button type="button" class="eemts-mbn-sheet-item" data-tab-target="tab-btn-restocks"><span id="eemts-mbn-governance-label">Nation</span><span class="eemts-mbn-badge eemts-tabular ms-auto" id="mbn-badge-restocks" style="display:none;"></span></button>
				<button type="button" class="eemts-mbn-sheet-item" data-tab-target="tab-btn-stories"><span data-i18n="Stories">Stories</span></button>
				<button type="button" class="eemts-mbn-sheet-item" id="mbn-btn-admin" data-tab-target="tab-btn-admin" style="display:none;"><span data-i18n="Admin">Admin</span></button>
			</div>
		</div>
	</div>

	<div class="offcanvas offcanvas-bottom eemts-mbn-sheet d-md-none" tabindex="-1" id="eemtsMobileQuickSheet" aria-labelledby="eemtsMobileQuickSheet-title">
		<div class="offcanvas-header">
			<h5 class="offcanvas-title eemts-card-title mb-0" id="eemtsMobileQuickSheet-title">Create</h5>
			<button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Close"></button>
		</div>
		<div class="offcanvas-body pt-0">
			<div class="eemts-mbn-sheet-list">
				<button type="button" class="eemts-mbn-sheet-item" data-proxy-click="btn-hero-add-ws"><span data-i18n="Add Workshop">Add Workshop</span></button>
				<button type="button" class="eemts-mbn-sheet-item" data-proxy-click="btn-hero-add-impl"><span data-i18n="Add Implementation">Add Implementation</span></button>
				<button type="button" class="eemts-mbn-sheet-item" data-proxy-click="btn-open-restock-tab"><span>Request HFK Restock</span></button>
				<button type="button" class="eemts-mbn-sheet-item" data-proxy-click="btn-tab-add-books"><span>Add Books to Inventory</span></button>
			</div>
		</div>
	</div>

	<!-- Subtle Executive Workspace Footer -->
	<footer id="eemts-portal-footer" class="eemts-footer"<?php echo $server_authed ? '' : ' style="display:none;"'; ?>>
		<div class="eemts-container eemts-footer-inner">
			<span><?php echo esc_html( $org_name ); ?> &mdash; <?php echo esc_html( $portal_title ); ?></span>
			<span class="eemts-footer-meta">
				<button type="button" class="btn btn-sm btn-link p-0 me-2 text-decoration-none fw-semibold" data-bs-toggle="modal" data-bs-target="#eemtsPolicyModal">Terms, Privacy &amp; Safeguarding</button>
				&middot; Version <?php echo esc_html( EEMTS_VERSION ); ?> &middot; Developed by <?php echo esc_html( EEMTS_AUTHOR ); ?>
			</span>
		</div>
	</footer>

	<!-- Unified ES-Module React Entry (includes native TypeScript runtime; zero legacy <script> tags) -->
	<?php echo \EEMTS\Frontend\ReactScreens::script_tag(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- built with esc_url(). ?>
</body>
</html>
