<?php
/**
 * Full-Canvas EEMTS Portal Shell (v1.5.0).
 * Unified light-first executive design correlated with the clean Login Screen.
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

// Direct unmangled HTML output (safe for all inline <script> blocks and regex literals).

$rest_url      = esc_url_raw( rest_url( 'eemts/v1' ) );
$wp_nonce      = wp_create_nonce( 'wp_rest' );
$server_authed = ( class_exists( '\EEMTS\Auth\SessionManager' ) && '' !== \EEMTS\Auth\SessionManager::get_current_email() );
$portal_title = (string) get_option( 'eemts_brand_portal_title', 'EE Ministry Tracking System' );
$org_name     = (string) get_option( 'eemts_brand_org_name', 'Evangelism Explosion International' );
$logo_color   = (string) get_option( 'eemts_brand_logo_color', '' );
$logo_white   = (string) get_option( 'eemts_brand_logo_white', '' );
$favicon_url  = (string) get_option( 'eemts_brand_favicon', '' );
$app_icon_url = (string) get_option( 'eemts_brand_app_icon', '' );

// Bootstrap ships a mirrored build for right-to-left languages. The <link> below carries both so the
// pre-paint script (and i18n.js on a language change) can pick the one matching the chosen language.
$eemts_bootstrap_css = [
	'ltr' => [ 'href' => 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css', 'sri' => 'sha384-T3c6CoIi6uLrA9TneNEoa7RxnatzjcDSCmG1MXxSR1GAsXEV/Dwwykc2MPK8M2HN' ],
	'rtl' => [ 'href' => 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.rtl.min.css', 'sri' => 'sha384-nU14brUcp6StFntEOOEBvcJm4huWjB0OcIeQ3fltAfSmuZFrkAif0T+UtNGlKKQv' ],
];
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
	<link id="eemts-bootstrap-css" href="<?php echo esc_url( $eemts_bootstrap_css[ $eemts_initial_dir ]['href'] ); ?>" rel="stylesheet" integrity="<?php echo esc_attr( $eemts_bootstrap_css[ $eemts_initial_dir ]['sri'] ); ?>" crossorigin="anonymous" data-dir="<?php echo esc_attr( $eemts_initial_dir ); ?>" data-href-ltr="<?php echo esc_url( $eemts_bootstrap_css['ltr']['href'] ); ?>" data-sri-ltr="<?php echo esc_attr( $eemts_bootstrap_css['ltr']['sri'] ); ?>" data-href-rtl="<?php echo esc_url( $eemts_bootstrap_css['rtl']['href'] ); ?>" data-sri-rtl="<?php echo esc_attr( $eemts_bootstrap_css['rtl']['sri'] ); ?>">
	<script>
		// Before first paint: the portal language the user chose (i18n.js keeps it in eemts_locale) sets the
		// page direction and the matching Bootstrap build, so Arabic never flashes a left-to-right layout.
		(function () {
			try {
				var rtlLocales = <?php echo wp_json_encode( $eemts_rtl_locales ); ?>;
				var loc = localStorage.getItem('eemts_locale');
				if (!loc) return;
				var dir = rtlLocales.indexOf(loc) !== -1 ? 'rtl' : 'ltr';
				var root = document.documentElement;
				root.setAttribute('dir', dir);
				root.setAttribute('lang', loc);
				var link = document.getElementById('eemts-bootstrap-css');
				if (link && link.getAttribute('data-dir') !== dir) {
					link.setAttribute('integrity', link.getAttribute('data-sri-' + dir));
					link.setAttribute('href', link.getAttribute('data-href-' + dir));
					link.setAttribute('data-dir', dir);
				}
			} catch (e) {}
		})();
	</script>
	<link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
	<link href="<?php echo esc_url( EEMTS_PLUGIN_URL . 'assets/css/eemts-portal.min.css?ver=' . EEMTS_VERSION ); ?>" rel="stylesheet">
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
			// (The session token itself is never stored in localStorage; legacy copies are removed.)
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

			// 6-second Failsafe Watchdog: prevents 'Preparing App Shell...' from ever hanging on slow/stale networks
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
		})();
		window.EEMTS_CONFIG = {
			version: <?php echo wp_json_encode( EEMTS_VERSION ); ?>,
			restUrl: <?php echo wp_json_encode( $rest_url ); ?>,
			nonce: <?php echo wp_json_encode( $wp_nonce ); ?>,
			portalTitle: <?php echo wp_json_encode( $portal_title ); ?>,
			orgName: <?php echo wp_json_encode( $org_name ); ?>,
			googleWorkspaceClientId: <?php echo wp_json_encode( trim( (string) get_option( 'eemts_google_workspace_client_id', '' ) ) ); ?>,
			pwaSwUrl: <?php echo wp_json_encode( add_query_arg( 'eemts_pwa', 'sw', home_url( '/' ) ) ); ?>,
			react: <?php echo wp_json_encode( \EEMTS\Frontend\ReactScreens::client_config() ); ?>
		};	</script>
</head>
<body class="eemts-portal-body"><a href="#eemts-workspace" class="eemts-skip-link">Skip to main workspace</a>

	<!-- =====================================================================
	     1. FULL-VIEWPORT CLEAN LOGIN SCREEN (Correlated with Dashboard DNA)
	     ===================================================================== -->
	<div id="eemts-auth-screen" class="eemts-auth-viewport"<?php echo $server_authed ? ' style="display:none;"' : ''; ?>>
		<div class="eemts-auth-topbar">
			<div class="dropdown">
				<button type="button" class="eemts-icon-circle-btn eemts-lang-icon-btn" id="eemts-login-lang-btn" data-bs-toggle="dropdown" data-bs-display="static" aria-expanded="false" title="Select Language" aria-label="Select Language">
					<i data-lucide="globe" class="eemts-icon-sm"></i>
				</button>
				<div class="dropdown-menu dropdown-menu-end eemts-dropdown-menu eemts-lang-menu eemts-login-lang-menu p-0 mt-2">
					<div class="d-flex justify-content-between align-items-center px-3 py-2 border-bottom">
						<span class="fw-bold small text-dark">Language</span>
						<span class="badge" style="background:#ebf0f9;color:#003595;" id="eemts-login-lang-active-tag">EN</span>
					</div>
					<div id="eemts-login-lang-menu-list" style="max-height:290px;overflow-y:auto;"></div>
				</div>
				<select id="eemts-login-locale-select" class="d-none" aria-hidden="true"></select>
			</div>
		</div>

		<div class="eemts-auth-center">
			<div class="eemts-auth-card">
				<div class="eemts-auth-glow">
					<div class="eemts-auth-brand">
						<?php if ( $logo_color !== '' ) : ?>
							<img src="<?php echo esc_url( $logo_color ); ?>" alt="<?php echo esc_attr( $org_name ); ?>" class="eemts-auth-custom-logo">
						<?php else : ?>
							<div class="eemts-auth-logo-lockup">
								<svg viewBox="0 0 100 100" width="42" height="42" class="eemts-ee-svg-globe" role="img" aria-label="EEI World Fish">
									<circle cx="50" cy="50" r="44" fill="none" stroke="#003595" stroke-width="5.5"/>
									<ellipse cx="50" cy="50" rx="22" ry="44" fill="none" stroke="#003595" stroke-width="4"/>
									<line x1="6" y1="50" x2="94" y2="50" stroke="#003595" stroke-width="4"/>
									<path d="M14 28 Q50 38 86 28" fill="none" stroke="#003595" stroke-width="4"/>
									<path d="M14 72 Q50 62 86 72" fill="none" stroke="#003595" stroke-width="4"/>
									<path d="M22 68 C35 45, 58 30, 82 26 C72 48, 52 63, 22 68 Z" fill="#ffffff" stroke="#003595" stroke-width="5.5"/>
									<path d="M16 62 L27 66 L20 77" fill="none" stroke="#003595" stroke-width="4.5" stroke-linecap="round"/>
								</svg>
								<span class="eemts-auth-brand-text">EEMTS</span>
							</div>
						<?php endif; ?>
					</div>
					
					<h1 class="eemts-auth-heading" id="eemts-auth-heading">Welcome to EEMTS</h1>
					<p class="eemts-auth-sub" id="eemts-auth-sub" data-i18n="Authorized Access Only">Sign in with your registered ministry email</p>
				</div>

				<div class="eemts-auth-body">
					<div id="eemts-auth-loader" class="py-2" aria-live="polite">
						<div class="eemts-skel mb-2" style="width:45%;height:12px;"></div>
						<div class="eemts-skel mb-3" style="width:100%;height:44px;border-radius:12px;"></div>
						<div class="eemts-skel" style="width:100%;height:44px;border-radius:10px;"></div>
						<p class="mt-3 mb-0 text-center small text-muted fw-medium" data-i18n="Verifying Identity...">Preparing App Shell...</p>
					</div>

					<div id="eemts-otp-box" style="display:none;">
						<!-- Step 1: Email Entry + Configured SSO Only -->
						<div id="eemts-otp-step-email">
							<label for="eemts-otp-email" class="eemts-field-label">Your Email Address</label>
							<input type="email" id="eemts-otp-email" name="eemts_login_email" class="eemts-input mb-3" placeholder="leader@eeworks.org" value="" autocomplete="email" autocapitalize="none" spellcheck="false">
							<button type="button" class="eemts-auth-submit" id="eemts-send-otp-btn">Continue</button>

							<button type="button" class="btn eemts-btn-outline w-100 fw-semibold mt-2 align-items-center justify-content-center gap-2" id="eemts-email-step-fingerprint-btn" style="display:none;">
								<i data-lucide="fingerprint" class="eemts-icon-sm eemts-text-blue"></i>
								<span>Sign in with Fingerprint / Face ID</span>
							</button>

							<div id="eemts-google-sso-wrap" class="mt-2" style="display:none;">
								<button type="button" class="btn eemts-btn-outline w-100 fw-semibold d-inline-flex align-items-center justify-content-center gap-2" id="eemts-google-sso-btn">
									<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
									<span>Continue with Google Workspace (@eeworks.org)</span>
								</button>
							</div>

							<p class="eemts-auth-hint mb-0 mt-3"><i data-lucide="shield-check" class="eemts-icon-xs me-1"></i> First-time leaders onboard via their Welcome Email setup link</p>
						</div>

						<!-- Step 1B: First-Time Setup Link Sent Notice -->
						<div id="eemts-login-step-welcome-sent" style="display:none;">
							<div class="eemts-otp-banner mb-3" id="eemts-welcome-sent-notice">We sent your First-Time Setup Link to your registered email. Click the link in your inbox to create your 4-digit Login PIN.</div>
							<button type="button" class="btn eemts-btn-outline w-100 fw-semibold mb-2 d-inline-flex align-items-center justify-content-center gap-2" id="eemts-resend-welcome-btn">
								<i data-lucide="refresh-cw" class="eemts-icon-xs"></i>
								<span>Resend Setup Link</span>
							</button>
							<button type="button" class="eemts-auth-backlink mt-2" id="eemts-welcome-back-email-btn"><i data-lucide="chevron-left" class="eemts-icon-xs me-1"></i>Use a different email</button>
						</div>

						<!-- Step 2B: Returning User 4-Digit Login PIN (+ Fingerprint/Face ID ONLY if enrolled) -->
						<div id="eemts-login-step-pin" style="display:none;">
							<div class="d-flex justify-content-center mb-3" id="eemts-pin-active-email-wrap" style="display:none;">
								<span class="eemts-auth-email-pill" id="eemts-pin-active-email-chip"></span>
							</div>
							<label for="eemts-login-pin-input" class="eemts-field-label">4-Digit Login PIN</label>
							<div class="position-relative mb-3">
								<input type="password" id="eemts-login-pin-input" class="eemts-input eemts-otp-input ps-5 pe-5" maxlength="4" inputmode="numeric" pattern="[0-9]*" placeholder="••••" value="" autocomplete="current-password">
								<button type="button" class="eemts-pin-eye-btn" id="eemts-toggle-login-pin-vis" aria-label="Show or hide PIN" title="Show / Hide PIN">
									<i data-lucide="eye" class="eemts-icon-xs"></i>
								</button>
							</div>
							<button type="button" class="eemts-auth-submit" id="eemts-verify-pin-btn">Sign In with PIN</button>
							<button type="button" class="btn eemts-btn-outline w-100 fw-semibold mt-2 align-items-center justify-content-center gap-2" id="eemts-pin-step-fingerprint-btn" style="display:none;">
								<i data-lucide="fingerprint" class="eemts-icon-sm eemts-text-blue"></i>
								<span>Sign in with Fingerprint / Face ID</span>
							</button>
							<div class="d-flex justify-content-between align-items-center mt-3 gap-2">
								<button type="button" class="eemts-auth-backlink text-start w-auto" id="eemts-pin-back-email-btn"><i data-lucide="chevron-left" class="eemts-icon-xs me-1"></i>Switch account</button>
								<button type="button" class="eemts-auth-backlink text-end w-auto eemts-text-blue" id="eemts-forgot-pin-btn">Forgot PIN?</button>
							</div>
						</div>

						<!-- Step 3: First-Time Onboarding / Reset 4-Digit PIN + Optional Fingerprint/Face ID & 2FA -->
						<div id="eemts-login-step-setup-pin" style="display:none;">
							<div class="d-flex justify-content-center mb-3" id="eemts-setup-active-email-wrap" style="display:none;">
								<span class="eemts-auth-email-pill" id="eemts-setup-active-email-chip"></span>
							</div>
							<div class="eemts-otp-banner mb-3" id="eemts-pin-setup-banner">Create a 4-digit Login PIN for fast, secure sign-in on future visits.</div>
							<label for="eemts-new-pin-input" class="eemts-field-label">Choose 4-Digit PIN *</label>
							<div class="position-relative mb-2">
								<input type="password" id="eemts-new-pin-input" class="eemts-input eemts-otp-input ps-5 pe-5" maxlength="4" inputmode="numeric" pattern="[0-9]*" placeholder="••••" autocomplete="new-password">
								<button type="button" class="eemts-pin-eye-btn" id="eemts-toggle-new-pin-vis" aria-label="Show or hide new PIN" title="Show / Hide PIN">
									<i data-lucide="eye" class="eemts-icon-xs"></i>
								</button>
							</div>
							<label for="eemts-confirm-pin-input" class="eemts-field-label">Confirm 4-Digit PIN *</label>
							<input type="password" id="eemts-confirm-pin-input" class="eemts-input eemts-otp-input ps-5 pe-5 mb-3" maxlength="4" inputmode="numeric" pattern="[0-9]*" placeholder="••••" autocomplete="new-password">

							<div class="d-flex flex-column gap-2 mb-3">
								<label class="d-none align-items-center justify-content-between gap-2 small fw-semibold text-dark p-2 px-3 eemts-onboard-opt-card" id="eemts-onboard-biometric-row">
									<span class="d-flex align-items-center gap-2">
										<input type="checkbox" id="eemts-onboard-biometric-chk" class="form-check-input mt-0">
										<i data-lucide="fingerprint" class="eemts-icon-sm eemts-text-blue flex-shrink-0"></i>
										<span>Enable Fingerprint / Face ID on this device</span>
									</span>
									<span class="eemts-soft-badge" style="font-size:0.68rem;">Fast</span>
								</label>
								<label class="d-flex align-items-center justify-content-between gap-2 small fw-semibold text-dark p-2 px-3 eemts-onboard-opt-card" id="eemts-onboard-2fa-row">
									<span class="d-flex align-items-center gap-2">
										<input type="checkbox" id="eemts-onboard-2fa-chk" class="form-check-input mt-0">
										<i data-lucide="shield-check" class="eemts-icon-sm eemts-text-blue flex-shrink-0"></i>
										<span>Configure Authenticator App 2FA now</span>
									</span>
									<span class="eemts-soft-badge" style="font-size:0.68rem;">Optional</span>
								</label>
							</div>

							<button type="button" class="eemts-auth-submit" id="eemts-save-pin-btn">Save 4-Digit PIN &amp; Continue</button>
						</div>

						<!-- Step 3B: Inline Authenticator App 2FA Setup During Onboarding -->
						<div id="eemts-login-step-setup-2fa" style="display:none;">
							<div class="eemts-otp-banner mb-3">Scan this QR code in <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong>, or <strong>1Password</strong>, then enter the 6-digit code below.</div>
							<div class="text-center mb-3">
								<div id="eemts-onboard-2fa-qr" class="d-inline-flex p-2 rounded-3 bg-white border shadow-sm"></div>
								<div class="d-flex align-items-center justify-content-center gap-2 mt-2">
									<code class="fw-bold eemts-tabular text-dark px-2 py-1 rounded bg-light border" id="eemts-onboard-2fa-secret" style="font-size:0.78rem;letter-spacing:0.08em;"></code>
									<button type="button" class="btn btn-sm eemts-btn-outline py-1 px-2 fw-semibold" id="eemts-onboard-2fa-copy-btn">Copy</button>
								</div>
							</div>
							<div id="eemts-onboard-2fa-form-area">
								<label for="eemts-onboard-2fa-code" class="eemts-field-label">6-Digit Verification Code *</label>
								<input type="text" id="eemts-onboard-2fa-code" class="eemts-input eemts-otp-input mb-3" maxlength="6" inputmode="numeric" placeholder="000000" autocomplete="one-time-code">
								<button type="button" class="eemts-auth-submit mb-2" id="eemts-onboard-2fa-verify-btn">Verify &amp; Activate 2FA</button>
								<button type="button" class="eemts-auth-backlink mt-2" id="eemts-onboard-2fa-skip-btn">Skip 2FA setup for now &rarr;</button>
							</div>
							<div id="eemts-onboard-2fa-backup-wrap" style="display:none;" class="p-3 rounded-3 bg-light border mt-2">
								<div class="fw-bold small text-dark mb-1">Save Your 8 Backup Recovery Codes</div>
								<div class="text-muted small mb-2">Store these single-use codes safely in case you ever lose access to your phone.</div>
								<div id="eemts-onboard-2fa-backup-list" class="row g-1 eemts-tabular small fw-bold mb-3"></div>
								<button type="button" class="eemts-auth-submit" id="eemts-onboard-2fa-done-btn">Continue to Portal &rarr;</button>
							</div>
						</div>

						<!-- Step 4: Authenticator App 2FA (6-Digit TOTP or 8-Char Backup Code — Shown ONLY when enabled on account) -->
						<div id="eemts-login-step-totp" style="display:none;">
							<div class="eemts-otp-banner mb-3">Enter the 6-digit code from your Authenticator App, or an 8-character single-use backup recovery code (e.g. XXXX-XXXX).</div>
							<div class="d-flex justify-content-between align-items-center mb-1"><label for="eemts-login-totp-input" class="eemts-field-label mb-0">Authenticator or Backup Code</label><span class="eemts-soft-badge eemts-tabular" id="eemts-totp-timer-badge" style="font-size:0.7rem;">15:00</span></div>
							<input type="text" id="eemts-login-totp-input" class="eemts-input eemts-otp-input mb-3" maxlength="9" inputmode="text" autocapitalize="characters" spellcheck="false" placeholder="000000 or XXXX-XXXX" autocomplete="one-time-code">
							<button type="button" class="eemts-auth-submit" id="eemts-verify-totp-btn">Verify Authenticator Code</button>
							<button type="button" class="eemts-auth-backlink mt-3" id="eemts-totp-back-email-btn"><i data-lucide="chevron-left" class="eemts-icon-xs me-1"></i>Back to sign in</button>
						</div>
					</div>

					<!-- NATIONAL DIRECTOR 3-STEP FIRST-TIME SETUP WIZARD -->
					<div id="eemts-nd-setup-wizard" style="display:none;">
						<div class="d-flex justify-content-between align-items-center mb-2">
							<span class="eemts-soft-badge" id="nd-wiz-nation-badge">Nation Setup</span>
							<span class="small fw-semibold text-muted" id="nd-wiz-step-indicator">Step 1 of 3</span>
						</div>
						<div class="d-flex gap-1 mb-3" aria-hidden="true">
							<div class="eemts-wiz-seg is-active" id="nd-wiz-seg-1"></div>
							<div class="eemts-wiz-seg" id="nd-wiz-seg-2"></div>
							<div class="eemts-wiz-seg" id="nd-wiz-seg-3"></div>
						</div>

						<!-- Step 1: Select Offered Training Programs -->
						<div id="nd-wiz-step-1">
							<div class="d-flex justify-content-between align-items-center gap-2 mb-1">
								<h6 class="fw-bold text-dark mb-0">1. Select Training Programs Offered</h6>
								<button type="button" class="btn btn-sm btn-link text-decoration-none p-0 fw-semibold small" id="nd-wiz-select-all-btn">Deselect All</button>
							</div>
							<p class="small text-muted mb-2">Choose all Evangelism Explosion programs actively offered in your nation (<span id="nd-wiz-selected-count" class="fw-semibold text-dark">0 selected</span>).</p>
							<div id="nd-wiz-prog-list" class="d-flex flex-column gap-2 mb-3" style="max-height:280px;overflow-y:auto;"></div>
							<button type="button" class="eemts-auth-submit" id="nd-wiz-next-1">Confirm Programs &amp; Set Targets <i data-lucide="chevron-right" class="eemts-icon-xs ms-1"></i></button>
						</div>

						<!-- Step 2: Set Current-Year Training Event Targets -->
						<div id="nd-wiz-step-2" style="display:none;">
							<h6 class="fw-bold text-dark mb-1" id="nd-wiz-step2-title">2. Set Annual Training Event Targets</h6>
							<p class="small text-muted mb-3">Enter the planned number of training workshops/events for each selected program this year.</p>
							<div id="nd-wiz-targets-list" class="d-flex flex-column gap-2 mb-3" style="max-height:280px;overflow-y:auto;"></div>
							<div class="d-flex gap-2">
								<button type="button" class="btn eemts-btn-outline flex-shrink-0" id="nd-wiz-back-2"><i data-lucide="chevron-left" class="eemts-icon-xs me-1"></i>Back</button>
								<button type="button" class="eemts-auth-submit" id="nd-wiz-next-2">Confirm Targets &amp; Set Inventory <i data-lucide="chevron-right" class="eemts-icon-xs ms-1"></i></button>
							</div>
						</div>

						<!-- Step 3: Set Initial Book / Material Inventory -->
						<div id="nd-wiz-step-3" style="display:none;">
							<h6 class="fw-bold text-dark mb-1">3. Set Initial Book / Material Inventory</h6>
							<p class="small text-muted mb-3">Enter your current opening stock of Primary and Secondary books for each selected program.</p>
							<div id="nd-wiz-inv-list" class="d-flex flex-column gap-2 mb-3" style="max-height:300px;overflow-y:auto;"></div>
							<div class="d-flex gap-2">
								<button type="button" class="btn eemts-btn-outline flex-shrink-0" id="nd-wiz-back-3"><i data-lucide="chevron-left" class="eemts-icon-xs me-1"></i>Back</button>
								<button type="button" class="eemts-auth-submit" id="nd-wiz-finish">Confirm &amp; Enter Dashboard <i data-lucide="chevron-right" class="eemts-icon-xs ms-1"></i></button>
							</div>
						</div>

						<button type="button" class="eemts-auth-backlink mt-3" id="nd-wiz-signout-btn"><i data-lucide="chevron-left" class="eemts-icon-xs me-1"></i>Sign out</button>
					</div>

					<!-- IFW / NATIONAL COORDINATOR PRE-SETUP WAITING NOTICE -->
					<div id="eemts-ifw-pending-box" style="display:none;">
						<div class="eemts-tan-callout p-3 mb-3 text-start">
							<div class="d-flex align-items-start gap-2">
								<i data-lucide="hourglass" class="eemts-icon-sm flex-shrink-0 mt-1" style="color:#231f20;"></i>
								<div>
									<div class="fw-bold text-dark mb-1">National Dashboard Setup Pending</div>
									<p class="small text-muted mb-2" id="eemts-ifw-pending-msg">Your National Director has not yet completed the initial national setup (training programs, annual targets, and opening book inventory).</p>
									<div class="small fw-semibold text-dark" id="eemts-ifw-pending-nd"></div>
								</div>
							</div>
						</div>
						<button type="button" class="eemts-auth-submit mb-2" id="eemts-ifw-recheck-btn"><i data-lucide="refresh-cw" class="eemts-icon-xs me-1"></i>Check Setup Status</button>
						<button type="button" class="btn eemts-btn-outline w-100 fw-semibold" id="eemts-ifw-signout-btn">Sign Out</button>
					</div>

					<div id="eemts-security-alert" class="eemts-security-alert mt-3" style="display:none;" role="alert">
						<div class="d-flex align-items-start gap-2">
							<i data-lucide="shield-alert" class="eemts-icon-sm flex-shrink-0 mt-1"></i>
							<div>
								<div class="fw-bold mb-1">Security Notification &mdash; Unauthorized Email</div>
								<div id="eemts-security-alert-msg"></div>
							</div>
						</div>
					</div>
					<div id="eemts-auth-error" class="eemts-auth-error mt-3" style="display:none;" role="alert"></div>
				</div>
			</div>
		</div>

		<div class="eemts-auth-footnote">
			<div><?php echo esc_html( $org_name ); ?> &bull; <?php echo esc_html( $portal_title ); ?> v<?php echo esc_html( EEMTS_VERSION ); ?></div>
		</div>
	</div>

	<!-- =====================================================================
	     2. UNIFIED FLOATING PILL TOP BAR (Single Clean Navigation Header)
	     ===================================================================== -->
	<header id="eemts-top-navbar" class="eemts-top-shell sticky-top"<?php echo $server_authed ? '' : ' style="display:none;"'; ?>>
		<div class="eemts-container eemts-topbar-inner">
			<!-- Left: EE Brand Logo -->
			<a class="eemts-brand-link text-decoration-none" href="#" id="eemts-brand-home">
				<?php if ( $logo_color !== '' ) : ?>
					<img src="<?php echo esc_url( $logo_color ); ?>" alt="<?php echo esc_attr( $portal_title ); ?>" class="eemts-topbar-custom-logo">
				<?php else : ?>
					<span class="eemts-brand-mark">
						<svg viewBox="0 0 100 100" width="32" height="32" class="eemts-ee-svg-globe" role="img" aria-label="EEI World Fish">
							<circle cx="50" cy="50" r="44" fill="none" stroke="#003595" stroke-width="5.5"/>
							<ellipse cx="50" cy="50" rx="22" ry="44" fill="none" stroke="#003595" stroke-width="4"/>
							<line x1="6" y1="50" x2="94" y2="50" stroke="#003595" stroke-width="4"/>
							<path d="M14 28 Q50 38 86 28" fill="none" stroke="#003595" stroke-width="4"/>
							<path d="M14 72 Q50 62 86 72" fill="none" stroke="#003595" stroke-width="4"/>
							<path d="M22 68 C35 45, 58 30, 82 26 C72 48, 52 63, 22 68 Z" fill="#ffffff" stroke="#003595" stroke-width="5.5"/>
							<path d="M16 62 L27 66 L20 77" fill="none" stroke="#003595" stroke-width="4.5" stroke-linecap="round"/>
						</svg>
					</span>
					<span class="eemts-brand-name d-none d-xl-inline">EEMTS</span>
				<?php endif; ?>
			</a>

			<!-- Center: Floating Pill Capsule Navigation -->
			<nav class="eemts-pill-nav-wrap" aria-label="Primary Portal Navigation">
				<ul class="nav eemts-pill-nav" id="eemtsMainTabs" role="tablist">
					<li class="nav-item" role="presentation">
						<button class="nav-link active" data-bs-toggle="tab" data-bs-target="#pane-analytics" type="button" id="tab-btn-analytics" role="tab">
							<span data-i18n="Dashboard">Dashboard</span>
						</button>
					</li>
					<li class="nav-item" role="presentation">
						<button class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-workshops" type="button" id="tab-btn-workshops" role="tab">
							<span data-i18n="Workshops">Workshops</span><span class="eemts-tab-live-pill eemts-tabular" id="tab-badge-workshops" style="display:none;">0</span>
						</button>
					</li>
					<li class="nav-item" role="presentation">
						<button class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-implementations" type="button" id="tab-btn-implementations" role="tab">
							<span data-i18n="Implementations">Implementations</span><span class="eemts-tab-live-pill eemts-tabular" id="tab-badge-implementations" style="display:none;">0</span>
						</button>
					</li>
					<li class="nav-item" role="presentation">
						<button class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-calendar" type="button" id="tab-btn-calendar" role="tab">
							<span data-i18n="Calendar">Calendar</span>
						</button>
					</li>
					<li class="nav-item" role="presentation">
						<button class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-restocks" type="button" id="tab-btn-restocks" role="tab">
							<span id="eemts-tab-governance-label">Nation</span><span class="eemts-tab-live-pill eemts-tabular" id="tab-badge-restocks" style="display:none;">0</span>
						</button>
					</li>
					<li class="nav-item" role="presentation">
						<button class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-stories" type="button" id="tab-btn-stories" role="tab">
							<span data-i18n="Stories">Stories</span>
						</button>
					</li>
					<li class="nav-item" role="presentation" id="nav-item-admin" style="display:none;">
						<button class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-admin" type="button" id="tab-btn-admin" role="tab">
							<span data-i18n="Admin Console">Admin</span>
						</button>
					</li>
				</ul>
			</nav>

			<!-- Right: Circular Line-Icon Action Controls + Avatar Pill -->
			<div class="eemts-topbar-actions">
				<!-- Live World Clock (Circular Icon on Mobile, Time Pill on Desktop) -->
				<div class="dropdown">
					<button type="button" class="eemts-chip-pill eemts-clock-btn border" data-bs-toggle="dropdown" data-bs-display="static" aria-expanded="false" title="Live Local &amp; World Time" aria-label="Live Local and World Time">
						<i data-lucide="clock" class="eemts-icon-sm"></i>
						<span id="eemts-clock" class="d-none d-md-inline">--:--:--</span>
						<span class="eemts-tz-tag d-none d-md-inline" id="eemts-tz-chip">UTC</span>
					</button>
					<div class="dropdown-menu dropdown-menu-end eemts-dropdown-menu eemts-clock-menu p-3 mt-2" style="min-width:255px;">
						<div class="small fw-bold eemts-text-blue mb-2"><i data-lucide="globe" class="eemts-icon-xs me-1"></i> Global EE World Clock</div>
						<div id="eemts-world-clocks" class="small d-flex flex-column gap-1"></div>
					</div>
				</div>

				<!-- User-Controlled Low-Data Mode Toggle (Bandwidth Saver) -->
				<button type="button" class="eemts-icon-circle-btn" id="eemts-low-data-toggle-btn" title="Enable Low-Data Mode (Save mobile bandwidth)" aria-label="Toggle Low-Data Mode" aria-pressed="false">
					<i data-lucide="gauge" class="eemts-icon-sm"></i>
				</button>

				<!-- Dark / Light Mode Toggle -->
				<button type="button" class="eemts-icon-circle-btn" id="eemts-theme-toggle-btn" title="Switch Dark / Light Mode" aria-label="Toggle Dark Mode">
					<i data-lucide="moon" class="eemts-icon-sm" id="eemts-theme-toggle-icon"></i>
				</button>

				<!-- System Language Dropdown (Uniform with Clock, Notifications & Profile Popovers) -->
				<div class="dropdown">
					<button type="button" class="eemts-icon-circle-btn eemts-lang-icon-btn" id="eemts-lang-btn" data-bs-toggle="dropdown" data-bs-display="static" aria-expanded="false" title="System Language" aria-label="System Language">
						<i data-lucide="globe" class="eemts-icon-sm"></i>
					</button>
					<div class="dropdown-menu dropdown-menu-end eemts-dropdown-menu eemts-lang-menu p-0 mt-2">
						<div class="d-flex justify-content-between align-items-center px-3 py-2 border-bottom">
							<span class="fw-bold small text-dark" data-i18n="System Language">System Language</span>
							<span class="badge" style="background:#ebf0f9;color:#003595;" id="eemts-lang-active-tag">EN</span>
						</div>
						<div id="eemts-lang-menu-list" style="max-height:310px;overflow-y:auto;"></div>
					</div>
					<select id="eemts-locale-select" class="d-none" aria-hidden="true"></select>
				</div>

				<!-- Quick Command Search Icon Button (Next to Language Icon) -->
				<button type="button" class="eemts-icon-circle-btn" id="eemts-cmd-search-btn" title="Quick Search (Ctrl+K)" aria-label="Quick Search">
					<i data-lucide="search" class="eemts-icon-sm"></i>
				</button>

				<!-- Show Original Toggle (when non-English active) -->
				<button type="button" class="eemts-icon-circle-btn" id="eemts-toggle-original-btn" style="display:none;" title="Toggle Original / Translated">
					<i data-lucide="languages" class="eemts-icon-sm"></i>
					<span class="visually-hidden" id="eemts-toggle-original-lbl" data-i18n="Show Original">Show Original</span>
				</button>

				<!-- Notifications Bell -->
				<div class="dropdown">
					<button type="button" class="eemts-icon-circle-btn position-relative" id="eemts-notif-btn" data-bs-toggle="dropdown" data-bs-display="static" aria-expanded="false" title="Notifications &amp; Required Actions">
						<i data-lucide="bell" class="eemts-icon-sm"></i>
						<span class="eemts-notif-badge" id="eemts-notif-badge" style="display:none;">0</span>
					</button>
					<div class="dropdown-menu dropdown-menu-end eemts-dropdown-menu p-0 mt-2 eemts-notif-menu">
						<div class="d-flex justify-content-between align-items-center px-3 py-2 border-bottom gap-2">
							<span class="fw-bold small text-dark" data-i18n="Notifications">Notifications</span>
							<div class="d-flex align-items-center gap-2">
								<span class="eemts-delta-pill eemts-delta-blue" id="eemts-notif-count-lbl">0 pending</span>
								<button type="button" class="btn btn-sm btn-link text-decoration-none p-0 fw-semibold small" id="eemts-notif-clear-all-btn" style="font-size:0.74rem;display:none;">Clear all</button>
							</div>
						</div>
						<div id="eemts-notif-list" style="max-height:330px;overflow-y:auto;">
							<div class="p-3 text-center small text-muted">Checking notifications...</div>
						</div>
					</div>
				</div>

				<!-- User Avatar Dropdown Pill (Visible on Desktop, Tablet & Mobile Header) -->
				<div class="dropdown">
					<button class="eemts-avatar-pill dropdown-toggle" type="button" data-bs-toggle="dropdown" data-bs-display="static" aria-expanded="false">
						<img id="eemts-avatar-img" src="" alt="Profile" class="eemts-avatar-photo" style="display:none;">
						<span class="eemts-avatar-initials" id="eemts-avatar-initials">EE</span>
						<span class="d-none d-md-inline" id="eemts-user-badge">Leader</span>
					</button>
					<ul class="dropdown-menu dropdown-menu-end eemts-dropdown-menu eemts-user-menu mt-2">
						<li class="px-3 py-2 border-bottom">
							<div class="fw-bold small text-dark" id="eemts-user-menu-name">Leader</div>
							<div class="text-muted" style="font-size:0.74rem;" id="eemts-user-menu-role">Role</div>
						</li>
						<li class="px-3 py-2 border-bottom">
							<div id="eemts-offline-status" class="small"></div>
						</li>
						<li>
							<button type="button" class="dropdown-item fw-semibold small py-2 d-flex align-items-center gap-2" id="eemts-open-profile-btn">
								<i data-lucide="user-circle" class="eemts-icon-sm"></i>
								<span>My Profile</span>
							</button>
						</li>
						<li>
							<button type="button" class="dropdown-item text-danger fw-semibold small py-2 d-flex align-items-center gap-2" id="eemts-logout-btn">
								<i data-lucide="log-out" class="eemts-icon-sm"></i>
								<span data-i18n="Logout">Logout</span>
							</button>
						</li>
					</ul>
				</div>
			</div>
		</div>
	</header>

	<!-- =====================================================================
	     3. MAIN PORTAL WORKSPACE
	     ===================================================================== -->
	<main id="eemts-workspace" class="eemts-workspace-main"<?php echo $server_authed ? '' : ' style="display:none;"'; ?>>
		<div class="eemts-container">

			<!-- Personal Greeting Row + Sleek Compact Filter Pill Strip -->
			<!-- Low-Connectivity / Offline Status Bar -->
			<div id="eemts-low-conn-bar" class="eemts-low-conn-bar mb-3" style="display:none;"></div>

			<!-- 1. GENEROUS GREETING + SAME-ROW FILTER & HERO ACTION BUTTONS -->
			<div class="eemts-greeting-bar eemts-stagger-1">
				<h1 class="eemts-greeting-title mb-3" id="eemts-greeting-title">Good afternoon!</h1>

				<div id="eemts-filter-sticky-sentinel" aria-hidden="true" style="height:1px;margin-bottom:-1px;pointer-events:none;"></div>
				<div class="eemts-hero-action-row" id="eemts-hero-action-row">
					<!-- Left: General Filter Button (Transparent at rest; mobile-only directional sticky bar) -->
					<div class="eemts-filter-bar-wrap" id="eemts-main-filter-bar-wrap">
						<div class="d-flex align-items-center gap-2 flex-nowrap" id="eemts-filter-trigger-row">
							<button type="button" class="btn eemts-filter-toggle-btn fw-semibold d-inline-flex align-items-center gap-2" id="btn-toggle-general-filters" aria-expanded="false" aria-controls="eemts-filter-drawer">
								<i data-lucide="sliders-horizontal" class="eemts-icon-xs"></i>
								<span>Filters</span>
								<span class="eemts-filter-scope-tag" id="eemts-filter-btn-summary">Global &middot; All Programs</span>
								<span class="eemts-soft-badge eemts-tabular" id="mobile-filter-count-badge" style="display:none;">0</span>
								<i data-lucide="chevron-down" class="eemts-icon-xs eemts-filter-chevron"></i>
							</button>
							<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold flex-shrink-0" id="btn-reset-all-filters" style="display:none;" title="Reset all filters">
								<i data-lucide="x" class="eemts-icon-xs me-1"></i> Reset
							</button>
						</div>
					</div>

					<!-- Right: Stationary Hero Action Buttons -->
					<div class="d-flex align-items-center gap-2 flex-nowrap" id="eemts-hero-stationary-actions">
						<button type="button" class="btn eemts-btn-light-blue eemts-hero-cta-btn fw-semibold d-inline-flex align-items-center gap-2" id="btn-hero-install-app">
							<i data-lucide="download" class="eemts-icon-sm" id="btn-hero-install-icon"></i> <span id="btn-hero-install-lbl">Install App</span>
						</button>
						<div class="dropdown" id="btn-hero-new-record-wrap">
							<button class="btn eemts-btn-primary eemts-hero-cta-btn fw-semibold d-inline-flex align-items-center gap-2 dropdown-toggle" type="button" id="btn-hero-new-record" data-bs-toggle="dropdown" aria-expanded="false">
								<i data-lucide="plus" class="eemts-icon-sm"></i>
								<span data-i18n="New Record">New Record</span>
							</button>
							<ul class="dropdown-menu dropdown-menu-end eemts-dropdown-menu" aria-labelledby="btn-hero-new-record">
								<li>
									<button type="button" class="dropdown-item d-flex align-items-center gap-2 py-2 fw-semibold" id="btn-hero-add-ws">
										<i data-lucide="calendar-plus" class="eemts-icon-xs eemts-text-blue"></i>
										<span data-i18n="Add Workshop">Add Workshop</span>
									</button>
								</li>
								<li>
									<button type="button" class="dropdown-item d-flex align-items-center gap-2 py-2 fw-semibold" id="btn-hero-add-impl">
										<i data-lucide="church" class="eemts-icon-xs eemts-text-green"></i>
										<span data-i18n="Add Implementation">Add Implementation</span>
									</button>
								</li>
							</ul>
						</div>
					</div>
				</div>

				<!-- Progressive Disclosure Expandable Filter Tray (Full-width below action row; 3-row grid on mobile) -->
				<div class="eemts-filter-drawer" id="eemts-filter-drawer" aria-hidden="true">
					<div class="eemts-filter-drawer-inner">
						<div class="eemts-filter-strip pt-3" id="eemts-context-bar">
							<div class="eemts-filter-pill">
								<i data-lucide="globe" class="eemts-icon-xs eemts-text-blue flex-shrink-0"></i>
								<span class="eemts-fp-lbl">Continent</span>
								<select id="filter-continent" class="eemts-fp-select" aria-label="Continent"></select>
							</div>
							<div class="eemts-filter-pill">
								<span class="eemts-fp-lbl">Region</span>
								<select id="filter-region" class="eemts-fp-select" aria-label="Region"></select>
							</div>
							<div class="eemts-filter-pill">
								<span class="eemts-fp-lbl">Nation</span>
								<select id="filter-nation" class="eemts-fp-select" aria-label="Nation"></select>
							</div>
							<div class="eemts-filter-pill eemts-filter-pill-accent">
								<img id="eemts-active-prog-chip-logo" src="" alt="" style="display:none;height:16px;width:auto;border-radius:4px;">
								<span class="eemts-fp-lbl">Program</span>
								<select id="filter-program" class="eemts-fp-select fw-semibold" aria-label="Training Program"></select>
							</div>
							<div class="eemts-filter-pill">
								<span class="eemts-fp-lbl">Year</span>
								<select id="filter-year" class="eemts-fp-select" aria-label="Year">
									<option value="ALL" data-i18n="All Years">All Years</option>
								</select>
							</div>
							<div class="eemts-filter-pill eemts-filter-pill-range">
								<span class="eemts-fp-lbl">Range</span>
								<input type="date" id="filter-date-from" class="eemts-fp-date" aria-label="From Date">
								<span class="text-muted small">&ndash;</span>
								<input type="date" id="filter-date-to" class="eemts-fp-date" aria-label="To Date">
								<button type="button" class="eemts-fp-reset" id="btn-reset-dates" title="Reset dates"><i data-lucide="rotate-ccw" class="eemts-icon-xs"></i></button>
							</div>
						</div>
					</div>
				</div>
			</div>

			<!-- 2. UPCOMING EVENTS HERO CARD (Distraction-Free Calendar Strip + Borderless Cards) -->
			<section id="eemts-dashboard-upcoming-events-section" class="eemts-card p-4 eemts-stagger-2 mb-4" aria-label="Upcoming Events">
				<!-- Top Horizontal 12-Month Quick-Jump Bar (Current Month Color-Coded) -->
				<div class="eemts-cal-months-bar mb-3" id="eemts-dash-cal-months" role="tablist" aria-label="Select Month"></div>

				<!-- 7-Day Date Strip -->
				<div class="eemts-cal-strip-shell mb-4" id="eemts-dash-cal-week-shell">
					<div class="eemts-cal-strip-row">
						<button type="button" class="eemts-cal-nav-arrow" id="eemts-dash-ev-prev" aria-label="Previous week"><i data-lucide="chevron-left" class="eemts-icon-sm"></i></button>
						<div class="eemts-cal-days-grid" id="eemts-dash-cal-days"></div>
						<button type="button" class="eemts-cal-nav-arrow" id="eemts-dash-ev-next" aria-label="Next week"><i data-lucide="chevron-right" class="eemts-icon-sm"></i></button>
					</div>
				</div>

				<!-- Schedule Overview Header + Single-Line List / Carousel View Switcher -->
				<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
					<div class="d-flex align-items-center gap-2 flex-wrap">
						<span class="eemts-cal-header-icon"><i data-lucide="calendar" class="eemts-icon-sm"></i></span>
						<h5 class="eemts-card-title mb-0">Schedule Overview</h5>
						<span class="eemts-soft-badge" id="eemts-dash-ev-count-pill">0 Events</span>
					</div>
					<div class="d-flex align-items-center gap-2 flex-wrap eemts-ev-toolbar-wrap">
						<div class="d-flex align-items-center gap-2 eemts-ev-primary-controls">
							<button type="button" class="btn btn-sm eemts-btn-light-blue fw-semibold" id="eemts-dash-ev-today-btn" title="Jump to Today / Current Events">Today</button>
							<div class="eemts-view-switcher" role="group" aria-label="Events Layout Mode">
								<button type="button" class="eemts-view-btn" id="eemts-dash-ev-view-list" data-ev-view="list">
									<i data-lucide="list" class="eemts-icon-xs"></i> <span>List</span>
								</button>
								<button type="button" class="eemts-view-btn is-active" id="eemts-dash-ev-view-carousel" data-ev-view="carousel">
									<i data-lucide="columns-3" class="eemts-icon-xs"></i> <span>Carousel</span>
								</button>
							</div>
						</div>
						<div class="d-flex align-items-center gap-2 eemts-ev-secondary-controls">
							<div class="btn-group btn-group-sm flex-shrink-0" id="eemts-dash-ev-carousel-arrows" role="group" aria-label="Scroll Events">
								<button type="button" class="btn eemts-btn-outline px-2" id="eemts-dash-ev-scroll-left" title="Scroll Backward"><i data-lucide="arrow-left" class="eemts-icon-xs"></i></button>
								<button type="button" class="btn eemts-btn-outline px-2" id="eemts-dash-ev-scroll-right" title="Scroll Forward"><i data-lucide="arrow-right" class="eemts-icon-xs"></i></button>
							</div>
							<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold d-inline-flex align-items-center gap-1" id="eemts-dash-open-calendar-btn">
								<span data-i18n="Calendar">Calendar</span>
								<i data-lucide="arrow-up-right" class="eemts-icon-xs"></i>
							</button>
						</div>
					</div>
				</div>
				<div id="eemts-dash-upcoming-list"></div>
			</section>

			<!-- PERSISTENT STICKY SCOPE & PERIOD BAR (Appears when scrolling past main filter strip) -->
			<div id="eemts-sticky-scope-bar" class="eemts-sticky-scope-bar" aria-live="polite" style="display:none;">
				<div class="container-fluid px-3 px-lg-4 d-flex align-items-center justify-content-between gap-2">
					<div class="d-flex align-items-center gap-2 flex-wrap">
						<span class="eemts-sticky-scope-pill"><i data-lucide="globe" class="eemts-icon-xs me-1"></i><strong id="sticky-scope-label">Global</strong></span>
						<span class="eemts-sticky-scope-pill is-accent"><i data-lucide="layers" class="eemts-icon-xs me-1"></i><span id="sticky-program-label">All Programs</span></span>
						<span class="eemts-sticky-scope-pill"><i data-lucide="calendar" class="eemts-icon-xs me-1"></i><span id="sticky-period-label">All Time</span></span>
					</div>
					<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold py-1 px-3" id="btn-sticky-jump-filters">
						<i data-lucide="sliders-horizontal" class="eemts-icon-xs me-1"></i> Filters &uarr;
					</button>
				</div>
			</div>

			<!-- TAB PANES (Controlled seamlessly by the Top Floating Pill Nav) -->
			<div class="tab-content">

				<!-- ===========================================================
				     TAB 1: 70/30 EXECUTIVE DASHBOARD, ANALYTICS & TOP 10 LEADERBOARD
				     =========================================================== -->
				<div class="tab-pane fade show active" id="pane-analytics" role="tabpanel">

					<!-- HERO 70 / 30 EXECUTIVE GRID: KPIs + Trajectory (Left) | Story Tracker + EE Story Coaching (Right) -->
					<div class="d-flex justify-content-between align-items-center mb-2">
						<span class="eemts-section-eyebrow">OVERVIEW</span>
						<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold py-1 px-3" id="btn-toggle-hero-analytics" aria-expanded="true">
							<i data-lucide="chevron-up" class="eemts-icon-xs me-1"></i> <span>Hide Overview</span>
						</button>
					</div>
					<div class="row g-4 mb-4 mb-xl-5 align-items-stretch" id="eemts-hero-analytics-body">

						<!-- LEFT COLUMN (~67%): 4 Minimalist KPIs + Rounded Stacked Trajectory Chart -->
						<div class="col-xl-8 d-flex flex-column gap-4">
							<!-- 4 Minimalist KPI Cards (Line Icon + Large Bold Number + Muted Caption) -->
							<div id="eemts-kpi-row" class="row g-3 g-md-4"></div>

							<!-- Primary 12-Month Ministry Trajectory Card (Rounded Stacked Bars) -->
							<div class="eemts-card p-4 p-xl-4 flex-grow-1 d-flex flex-column">
								<div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
									<div>
										<h5 class="eemts-card-title mb-1" id="eemts-analytics-heading">Global Ministry</h5>
									</div>
									<div class="d-flex align-items-center gap-2">
										<span class="eemts-period-chip" id="eemts-analytics-period-pill">
											<i data-lucide="calendar" class="eemts-icon-xs me-1"></i> All Time
										</span>
										<button type="button" class="eemts-corner-arrow" id="btn-jump-workshops" title="View Workshops">
											<i data-lucide="arrow-up-right" class="eemts-icon-sm"></i>
										</button>
									</div>
								</div>

								<!-- Distinct Trajectory Momentum Indicators (Non-Duplicated) -->
								<div class="d-flex flex-wrap align-items-end gap-4 gap-md-5 mb-4" id="eemts-trajectory-headlines">
									<div>
										<div class="eemts-headline-lbl" id="traj-lbl-primary">Peak Activity Month</div>
										<div class="d-flex align-items-center gap-2">
											<span class="eemts-headline-num" id="traj-val-primary">&mdash;</span>
											<span class="eemts-delta-pill eemts-delta-blue" id="traj-pct-primary">0 peak impact</span>
										</div>
									</div>
									<div>
										<div class="eemts-headline-lbl" id="traj-lbl-secondary">Workshop Completion Rate</div>
										<div class="d-flex align-items-center gap-2">
											<span class="eemts-headline-num" id="traj-val-secondary">0%</span>
											<span class="eemts-delta-pill eemts-delta-green" id="traj-pct-secondary">0% graduated</span>
										</div>
									</div>
								</div>

								<div class="eemts-chart-wrap-hero flex-grow-1"><canvas id="eemtsTrajectoryChart"></canvas></div>
							</div>
						</div>

						<!-- RIGHT RAIL (~33%): Story Tracker followed directly by Dynamic Warm EE Story Coaching -->
						<div class="col-xl-4 d-flex flex-column gap-4">

							<!-- Card A: Story Tracker (Tracks Stories Submitted Across Training Events) -->
							<div class="eemts-card p-4" id="eemts-story-tracker-card">
								<div class="d-flex justify-content-between align-items-start mb-3">
									<div>
										<h6 class="eemts-card-title mb-1">Story Tracker</h6>
										<div class="eemts-card-sub" id="eemts-story-status-text">Stories across completed events</div>
									</div>
									<button type="button" class="eemts-corner-arrow" id="btn-jump-stories-arrow" title="View Workshops &amp; Stories">
										<i data-lucide="arrow-up-right" class="eemts-icon-sm"></i>
									</button>
								</div>

								<!-- Story Coverage Progress Bar -->
								<div class="eemts-runway-track mb-3">
									<div class="eemts-runway-fill" id="eemts-story-coverage-fill" style="width:0%;"></div>
								</div>

								<!-- Headline Count + Workshop / Implementation Breakdown -->
								<div class="d-flex justify-content-between align-items-baseline mb-2">
									<div class="fw-bold text-dark fs-5" id="eemts-story-total-headline">0 Stories Submitted</div>
									<span class="eemts-soft-badge" id="eemts-story-coverage-pct">0% Coverage</span>
								</div>

								<div class="eemts-story-split-grid mb-3">
									<button type="button" class="eemts-story-split-box text-start" id="eemts-story-ws-box" title="Open Workshops tab">
										<div class="eemts-card-sub" style="font-size:0.72rem;">Workshops</div>
										<div class="fw-bold text-dark" id="eemts-story-ws-count">0 stories</div>
										<div class="eemts-card-sub" style="font-size:0.7rem;" id="eemts-story-ws-sub">0 / 0 events</div>
									</button>
									<button type="button" class="eemts-story-split-box text-start" id="eemts-story-impl-box" title="Open Implementations tab">
										<div class="eemts-card-sub" style="font-size:0.72rem;">Implementations</div>
										<div class="fw-bold text-dark" id="eemts-story-impl-count">0 stories</div>
										<div class="eemts-card-sub" style="font-size:0.7rem;" id="eemts-story-impl-sub">0 / 0 events</div>
									</button>
								</div>

								<button type="button" class="eemts-pill-action-btn w-100 text-uppercase" id="btn-jump-stories" style="letter-spacing:0.04em;">
									VIEW STORIES
								</button>
							</div>

							<!-- Card B: EE Story Coaching (Vertical Official EEI Soft Tan Supplemental Card) -->
							<aside class="eemts-card eemts-story-coach-card p-4 flex-grow-1 d-flex flex-column" aria-label="EE Story Coaching">
								<div class="eemts-coach-inner d-flex flex-column flex-grow-1">
									<div class="d-flex align-items-start justify-content-between gap-2 mb-3">
										<div>
											<div class="eemts-coach-eyebrow mb-1">EE STORY COACHING</div>
											<h6 class="eemts-card-title mb-0">Field Storytelling Guide</h6>
										</div>
										<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold flex-shrink-0" id="eemts-coach-open-playbook" title="Browse all 30 EE field guides">
											<i data-lucide="book-open" class="eemts-icon-xs"></i> All 30
										</button>
									</div>

									<div class="eemts-coach-pills mb-3" id="eemts-coach-pillars"></div>

									<div id="eemts-story-coach-body" class="flex-grow-1"></div>

									<div class="eemts-coach-footer mt-3 pt-3 d-flex align-items-center justify-content-between">
										<span class="small fw-semibold eemts-coach-count-txt" id="eemts-coach-counter">Spotlight 1 / 30</span>
										<div class="d-flex align-items-center gap-2" id="eemts-coach-nav-wrap">
											<button type="button" class="eemts-coach-nav-btn" id="eemts-coach-prev" aria-label="Previous coaching guide">
												<i data-lucide="chevron-left" class="eemts-icon-xs"></i>
											</button>
											<button type="button" class="eemts-coach-nav-btn" id="eemts-coach-next" aria-label="Next coaching guide">
												<i data-lucide="chevron-right" class="eemts-icon-xs"></i>
											</button>
										</div>
									</div>
								</div>
							</aside>

						</div>
					</div>


					<!-- SECOND EXECUTIVE ROW (100% WIDTH): Annual Strategic Plan Tracker -->
					<div class="mb-4 mb-xl-5">
						<!-- ANNUAL STRATEGIC PLAN LIVE PROGRESS TRACKER -->
							<div id="eemts-strategic-plan-card" class="eemts-card p-4 h-100 d-flex flex-column justify-content-between">
								<div>
									<div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
										<div>
											<h5 class="eemts-card-title mb-0" id="sp-card-title">Annual Strategic Plan</h5>
										</div>
										<div class="d-flex align-items-center gap-2 flex-wrap">
											<span class="eemts-period-chip" id="sp-overall-badge">0 / 0 Events (0%)</span>
											<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="btn-manage-nation-programs" style="display:none;">
												<i data-lucide="layers" class="eemts-icon-xs me-1"></i> Offered Programs
											</button>
											<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="btn-sp-add-books" style="display:none;">
												<i data-lucide="book-plus" class="eemts-icon-xs me-1"></i> Add Books
											</button>
											<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="btn-open-strategic-plan" style="display:none;">
												<i data-lucide="target" class="eemts-icon-xs me-1"></i> Set / Update Plan
											</button>
											<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold py-1 px-2" id="btn-toggle-strategic-plan" aria-expanded="true" title="Collapse or expand Strategic Plan">
												<i data-lucide="chevron-up" class="eemts-icon-xs"></i>
											</button>
										</div>
									</div>
								</div>
								<div id="eemts-sp-collapsible-body">
									<div id="sp-missing-alert" class="alert alert-warning py-2 px-3 small mb-3" style="display:none;"></div>
									<div class="eemts-runway-track mb-4" style="height:14px;">
										<div class="eemts-runway-fill" id="sp-overall-bar" style="width:0%;"></div>
									</div>
									<div id="sp-programs-grid" class="row g-3"></div>
								</div>
							</div>
					</div>

					<!-- THIRD EXECUTIVE ROW: Ministry Identity Wall (Left 67%) | Church Activation Health Gauge (Right 33%) -->
					<div class="row g-4 mb-4 mb-xl-5 align-items-stretch">
						<div class="col-xl-8">
							<!-- 2. EVANGELISM EXPLOSION IDENTITY WALL (Clean Uniform Editorial Card) -->
							<section id="eemts-identity-wall-section" class="eemts-identity-wall h-100 d-flex flex-column justify-content-between" aria-label="Evangelism Explosion Identity Wall">
								<div class="eemts-wall-inner d-flex flex-column justify-content-between flex-grow-1">
									<!-- Top Row: Pillar Tabs + Tabular Slide Counter -->
									<div class="eemts-wall-header d-flex flex-wrap align-items-center justify-content-between gap-2 pb-3">
										<div class="d-flex flex-wrap align-items-center gap-1" role="tablist" aria-label="EE Identity Pillars">
											<button type="button" class="eemts-wall-pillar is-active" data-pillar="vision" data-i18n="Vision">Vision</button>
											<button type="button" class="eemts-wall-pillar" data-pillar="mission" data-i18n="Mission">Mission</button>
											<button type="button" class="eemts-wall-pillar" data-pillar="cores" data-i18n="Core Values">Core Values</button>
											<button type="button" class="eemts-wall-pillar" data-pillar="beliefs" data-i18n="Beliefs">Beliefs</button>
										</div>
										<span class="eemts-wall-counter-pill eemts-tabular" id="eemts-wall-counter">01 / 01</span>
									</div>

									<!-- Center Stage: Uniform Editorial Statement Typography -->
									<div class="eemts-wall-quote-wrap my-auto">
										<div class="eemts-wall-quote-mark" aria-hidden="true">&ldquo;</div>
										<div class="eemts-wall-kicker" id="eemts-wall-slide-heading">VISION</div>
										<p class="eemts-wall-text mb-0" id="eemts-wall-body"></p>
									</div>

									<!-- Bottom Footer: EEI Motto + Circular Controls -->
									<div class="eemts-wall-footer pt-3 d-flex align-items-center justify-content-between gap-3">
										<span class="eemts-wall-motto">Every nation &middot; Every people group &middot; Every age group</span>
										<div class="d-flex align-items-center gap-2 flex-shrink-0">
											<button type="button" class="eemts-wall-icon-btn" id="eemts-wall-prev" title="Previous" aria-label="Previous"><i data-lucide="chevron-left" class="eemts-icon-xs"></i></button>
											<button type="button" class="eemts-wall-icon-btn" id="eemts-wall-pause" title="Start Autoplay" aria-label="Play or Pause"><i data-lucide="play" class="eemts-icon-xs"></i></button>
											<button type="button" class="eemts-wall-icon-btn" id="eemts-wall-next" title="Next" aria-label="Next"><i data-lucide="chevron-right" class="eemts-icon-xs"></i></button>
										</div>
									</div>
								</div>
							</section>
						</div>

						<!-- CHURCH ACTIVATION / SEGMENTED SEMI-CIRCLE HEALTH GAUGE CARD -->
						<div class="col-xl-4">
							<div class="eemts-card p-4 h-100 d-flex flex-column justify-content-between">
								<div>
									<div class="d-flex justify-content-between align-items-start mb-2">
										<div>
											<h6 class="eemts-card-title mb-1" id="eemts-gauge-title">Church Activation</h6>
											<div class="eemts-card-sub" id="eemts-gauge-sub">Trained churches launching classes</div>
										</div>
										<button type="button" class="eemts-corner-arrow" data-bs-toggle="modal" data-bs-target="#eemtsHealthGlossaryModal" title="Open Health Glossary">
											<i data-lucide="arrow-up-right" class="eemts-icon-sm"></i>
										</button>
									</div>

									<!-- Subtle Metric Switcher Pills -->
									<div class="eemts-gauge-tabs mb-3">
										<button type="button" class="eemts-gauge-tab active" data-gauge="activation">Activation</button>
										<button type="button" class="eemts-gauge-tab" data-gauge="discipleship">Discipleship</button>
										<button type="button" class="eemts-gauge-tab" data-gauge="retention">Retention</button>
									</div>

									<!-- Segmented Semi-Circle SVG Gauge -->
									<div class="eemts-gauge-wrap my-3" id="eemts-segmented-gauge"></div>
									<p class="text-center eemts-card-sub mt-2 mb-3" id="eemts-gauge-note">Factual uncapped ministry health ratio</p>
								</div>

								<!-- Dual Bottom Counters -->
								<div class="row g-2 text-center pt-3 border-top">
									<div class="col-6">
										<div class="eemts-card-sub" id="eemts-gauge-bot-lbl1">Ongoing</div>
										<div class="fs-5 fw-bold text-dark" id="eemts-gauge-bot-val1">0</div>
									</div>
									<div class="col-6 border-start">
										<div class="eemts-card-sub" id="eemts-gauge-bot-lbl2">Graduated</div>
										<div class="fs-5 fw-bold text-dark" id="eemts-gauge-bot-val2">0</div>
									</div>
								</div>
							</div>
						</div>
					</div>

					<!-- 4 STRATEGIC MINISTRY HEALTH INDICATOR STRIP -->
					<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
						<div class="d-flex align-items-center gap-2">
							<h6 class="eemts-section-eyebrow mb-0" data-i18n="Ministry Health">Ministry Health</h6>
						</div>
						<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold py-1 px-3" id="btn-toggle-health-section" aria-expanded="true">
							<i data-lucide="chevron-up" class="eemts-icon-xs me-1"></i> <span>Hide Health</span>
						</button>
					</div>
					<div id="eemts-health-collapsible-body">
						<div id="eemts-health-row" class="row g-3 g-md-4 mb-4 mb-xl-5"></div>
					</div>

					<!-- SECONDARY 3-CHART EXECUTIVE ROW -->
					<div class="d-flex justify-content-between align-items-center mb-2">
						<span class="eemts-section-eyebrow">PROGRAM &amp; LIFECYCLE BREAKDOWN</span>
						<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold py-1 px-3 flex-shrink-0 text-nowrap" id="btn-toggle-secondary-charts" aria-expanded="true">
							<i data-lucide="chevron-up" class="eemts-icon-xs me-1"></i> <span>Hide Charts</span>
						</button>
					</div>
					<div class="row g-4 mb-4 mb-xl-5" id="eemts-secondary-charts-row">
						<div class="col-lg-4">
							<div class="eemts-card p-4 h-100">
								<div class="d-flex justify-content-between align-items-center mb-3">
									<div>
										<h6 class="eemts-card-title mb-0">Implementation Lifecycle</h6>
										<div class="eemts-card-sub">Active status distribution</div>
									</div>
									<span class="eemts-soft-badge" id="chart-status-total">0 Total</span>
								</div>
								<div class="eemts-chart-wrap-sm"><canvas id="eemtsStatusChart"></canvas></div>
							</div>
						</div>
						<div class="col-lg-4">
							<div class="eemts-card p-4 h-100">
								<div class="mb-3">
									<h6 class="eemts-card-title mb-0">Monthly Church Mobilization</h6>
									<div class="eemts-card-sub">Churches trained vs. launching classes</div>
								</div>
								<div class="eemts-chart-wrap-sm"><canvas id="eemtsChurchChart"></canvas></div>
							</div>
						</div>
						<div class="col-lg-4">
							<div class="eemts-card p-4 h-100">
								<div class="d-flex justify-content-between align-items-center mb-3">
									<div>
										<h6 class="eemts-card-title mb-0" id="chart-compare-title">Top Impact Contributors</h6>
										<div class="eemts-card-sub" id="chart-compare-sub">Combined trained &amp; reached</div>
									</div>
									<span class="eemts-soft-badge" id="chart-compare-badge">0 Active</span>
								</div>
								<div class="eemts-chart-wrap-sm"><canvas id="eemtsImpactCompareChart"></canvas></div>
							</div>
						</div>
					</div>
					<!-- WORLD-STANDARD TOP 10 PERFORMERS LEADERBOARD (Clean Airy Card Style) -->
					<div id="eemts-leaderboard-box" class="eemts-card p-4">
						<div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
							<div>
								<h5 class="eemts-card-title mb-1" id="eemts-leaderboard-title" data-i18n="Top Performers (Top 10)">Top Performers (Top 10)</h5>
							</div>
							<div class="d-flex flex-wrap align-items-center gap-2">
								<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="btn-lb-formula-toggle">
									<i data-lucide="calculator" class="eemts-icon-xs me-1"></i> Formula
								</button>
								<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="btn-export-leaderboard">
									<i data-lucide="download" class="eemts-icon-xs me-1"></i> Export Top 10
								</button>
								<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="btn-toggle-leaderboard" aria-expanded="true" title="Collapse or expand leaderboard">
									<i data-lucide="chevron-up" class="eemts-icon-xs"></i>
								</button>
							</div>
						</div>
						<div id="eemts-leaderboard-collapsible-body">

						<div id="eemts-lb-formula-bar" class="eemts-formula-box mb-3 p-3 small" style="display:none;">
							<strong>Composite Score:</strong>
							<code>(Churches Impl. &times; 100) + (Ongoing Taught &times; 10) + (Graduated &times; 5) + (Completed WS &times; 1) &minus; (Overdue Graduations &times; 50)</code>
						</div>

						<!-- Top 3 Podium Cards -->
						<div id="eemts-podium-row" class="row g-3 mb-4"></div>

						<!-- Sort Pills -->
						<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
							<div class="eemts-sort-group" role="group" aria-label="Sort Leaderboard">
								<button type="button" class="eemts-lb-sort-btn active" data-sort="score">Index Score</button>
								<button type="button" class="eemts-lb-sort-btn" data-sort="chImpl">Churches</button>
								<button type="button" class="eemts-lb-sort-btn" data-sort="beingTaught">Ongoing</button>
								<button type="button" class="eemts-lb-sort-btn" data-sort="graduated">Graduated</button>
								<button type="button" class="eemts-lb-sort-btn" data-sort="ws">Workshops</button>
							</div>
						</div>

						<div class="table-responsive">
							<table class="table eemts-airy-table align-middle mb-0">
								<thead>
									<tr>
										<th style="width:68px;">Rank</th>
										<th>Nation &amp; Health</th>
										<th class="text-center">Churches Impl. <span class="eemts-th-w">&times;100</span></th>
										<th class="text-center"><span id="lb-th-ongoing">Being Taught</span> <span class="eemts-th-w">&times;10</span></th>
										<th class="text-center"><span id="lb-th-grad">Graduated</span> <span class="eemts-th-w">&times;5</span></th>
										<th class="text-center">Completed WS <span class="eemts-th-w">&times;1</span></th>
										<th style="min-width:180px;" class="text-end">Performance Index</th>
									</tr>
								</thead>
								<tbody id="eemts-leaderboard-tbody"></tbody>
							</table>
						</div>
						</div>
					</div>
				</div>

				<!-- ===========================================================
				     TAB 2: WORKSHOPS (Full-Width 20px Airy Card)
				     =========================================================== -->
				<div class="tab-pane fade" id="pane-workshops" role="tabpanel">
					<div class="eemts-card p-4">
						<div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
							<div class="d-flex flex-wrap align-items-center gap-2">
								<h5 class="eemts-card-title mb-0 me-2" data-i18n="Workshops">Workshops</h5>
								<input type="search" id="ws-search" class="form-control form-control-sm eemts-pill-input" style="width:220px;" placeholder="Search code, host, location, language...">
								<select id="ws-status-filter" class="form-select form-select-sm eemts-pill-input w-auto" aria-label="Filter workshops by status">
									<option value="ALL">All Statuses</option>
									<option value="Scheduled">Scheduled</option>
									<option value="Confirmed">Confirmed</option>
									<option value="Ongoing">Ongoing</option>
									<option value="Completed">Completed</option>
									<option value="Cancelled">Cancelled</option>
								</select>
							</div>
							<div class="d-flex flex-wrap gap-2">
								<div class="dropdown">
									<button class="btn btn-sm eemts-btn-outline dropdown-toggle fw-semibold" type="button" data-bs-toggle="dropdown" aria-expanded="false">
										<i data-lucide="columns-3" class="eemts-icon-xs me-1"></i> Columns
									</button>
									<div class="dropdown-menu dropdown-menu-end p-2 small eemts-dropdown-menu" style="min-width:195px;">
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 ws-col-toggle" data-col="col-program" checked> Program</label>
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 ws-col-toggle" data-col="col-dates" checked> Dates</label>
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 ws-col-toggle" data-col="col-language" checked> Material Language</label>
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 ws-col-toggle" data-col="col-materials" checked> Materials Used / Given</label>
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 ws-col-toggle" data-col="col-verification" checked> Verification</label>
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 ws-col-toggle" data-col="col-stories" checked> Stories / Comms</label>
									</div>
								</div>
								<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="btn-export-ws"><i data-lucide="download" class="eemts-icon-xs me-1"></i> Export CSV</button>
								<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="btn-add-workshop"><i data-lucide="plus" class="eemts-icon-xs me-1"></i> Workshop</button>
							</div>
						</div>
						<div id="ws-summary-strip" class="row g-2 mb-3"></div>
						<div id="ws-alerts-bar" class="d-flex flex-wrap gap-2 mb-3"></div>
						<div class="table-responsive">
							<table class="table eemts-airy-table align-middle" id="eemts-workshops-table">
								<thead>
									<tr>
										<th>Code</th>
										<th class="col-program">Program</th>
										<th class="col-nation">Nation</th>
										<th class="col-dates">Dates</th>
										<th>Host Church &amp; Location</th>
										<th class="col-language">Language</th>
										<th>Churches</th>
										<th id="ws-th-participants">Trainees</th>
										<th class="col-materials">Materials</th>
										<th>Status</th>
										<th class="col-verification">Verification</th>
										<th class="col-stories">Stories</th>
										<th>Actions</th>
									</tr>
								</thead>
								<tbody id="eemts-workshops-tbody"></tbody>
							</table>
						</div>
						<div id="ws-pagination" class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 small"></div>
					</div>
				</div>

				<!-- ===========================================================
				     TAB 3: IMPLEMENTATIONS (Full-Width 20px Airy Card)
				     =========================================================== -->
				<div class="tab-pane fade" id="pane-implementations" role="tabpanel">
					<div class="eemts-card p-4">
						<div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
							<div class="d-flex flex-wrap align-items-center gap-2">
								<h5 class="eemts-card-title mb-0 me-2" data-i18n="Implementations">Implementations</h5>
								<input type="search" id="impl-search" class="form-control form-control-sm eemts-pill-input" style="width:220px;" placeholder="Search code, church, coordinator...">
								<select id="impl-status-filter" class="form-select form-select-sm eemts-pill-input w-auto">
									<option value="ALL">All Statuses</option>
									<option value="Scheduled">Scheduled</option>
									<option value="Currently Ongoing">Currently Ongoing</option>
									<option value="Graduated">Graduated</option>
									<option value="Halted">Halted</option>
								</select>
							</div>
							<div class="d-flex flex-wrap gap-2">
								<div class="dropdown">
									<button class="btn btn-sm eemts-btn-outline dropdown-toggle fw-semibold" type="button" data-bs-toggle="dropdown" aria-expanded="false">
										<i data-lucide="columns-3" class="eemts-icon-xs me-1"></i> Columns
									</button>
									<div class="dropdown-menu dropdown-menu-end p-2 small eemts-dropdown-menu" style="min-width:195px;">
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 impl-col-toggle" data-col="col-program" checked> Program</label>
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 impl-col-toggle" data-col="col-semester" checked> Semester</label>
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 impl-col-toggle" data-col="col-dates" checked> Dates</label>
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 impl-col-toggle" data-col="col-coordinator" checked> Coordinator</label>
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 impl-col-toggle" data-col="col-language" checked> Language</label>
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 impl-col-toggle" data-col="col-materials" checked> Materials</label>
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 impl-col-toggle" data-col="col-verification" checked> Verification</label>
										<label class="dropdown-item"><input type="checkbox" class="form-check-input me-2 impl-col-toggle" data-col="col-stories" checked> Stories / Comms</label>
									</div>
								</div>
								<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="btn-export-impl"><i data-lucide="download" class="eemts-icon-xs me-1"></i> Export CSV</button>
								<button type="button" class="btn btn-sm eemts-btn-green fw-semibold" id="btn-add-implementation"><i data-lucide="plus" class="eemts-icon-xs me-1"></i> Implementation</button>
							</div>
						</div>
						<div id="impl-summary-strip" class="row g-2 mb-3"></div>
						<div id="impl-alerts-bar" class="d-flex flex-wrap gap-2 mb-3"></div>
						<div class="table-responsive">
							<table class="table eemts-airy-table align-middle" id="eemts-implementations-table">
								<thead>
									<tr>
										<th>Code</th>
										<th class="col-program">Program</th>
										<th class="col-nation">Nation</th>
										<th class="col-semester">Sem.</th>
										<th class="col-dates">Dates</th>
										<th>Host Church &amp; Location</th>
										<th class="col-coordinator">Coordinator</th>
										<th class="col-language">Language</th>
										<th id="impl-th-grad">Trainees</th>
										<th class="col-materials">Materials</th>
										<th>Status</th>
										<th class="col-verification">Verification</th>
										<th class="col-stories">Stories</th>
										<th>Actions</th>
									</tr>
								</thead>
								<tbody id="eemts-implementations-tbody"></tbody>
							</table>
						</div>
						<div id="impl-pagination" class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 small"></div>
					</div>
				</div>

				<!-- ===========================================================
				     TAB 3B: GLOBAL / REGIONAL / NATIONAL CALENDAR PAGE
				     =========================================================== -->
				<div class="tab-pane fade" id="pane-calendar" role="tabpanel">
					<!-- Single-Row Unified Calendar Filter Bar -->
					<div class="eemts-cal-single-toolbar mb-3">
						<div class="eemts-seg-pills flex-shrink-0" id="eemts-cal-filter-tabs" role="tablist">
							<button type="button" class="eemts-seg-pill is-active" data-cal-filter="all"><span data-i18n="All Events">All Events</span> <span class="eemts-tabular opacity-75 ms-1" id="eemts-cal-cnt-all"></span></button>
							<button type="button" class="eemts-seg-pill" data-cal-filter="workshop"><span data-i18n="Workshops">Workshops</span> <span class="eemts-tabular opacity-75 ms-1" id="eemts-cal-cnt-ws"></span></button>
							<button type="button" class="eemts-seg-pill" data-cal-filter="implementation"><span data-i18n="Implementations">Implementations</span> <span class="eemts-tabular opacity-75 ms-1" id="eemts-cal-cnt-impl"></span></button>
							<button type="button" class="eemts-seg-pill" data-cal-filter="pinned"><span data-i18n="Pinned Events">Pinned Events</span> <span class="eemts-tabular opacity-75 ms-1" id="eemts-cal-cnt-pin"></span></button>
						</div>
						<div class="eemts-cal-toolbar-right">
							<select id="eemts-cal-status-filter" class="form-select form-select-sm eemts-cal-view-sel" aria-label="Filter Event Status">
								<option value="all">All Statuses</option>
								<option value="upcoming">Upcoming &amp; Ongoing</option>
								<option value="completed">Completed / Graduated</option>
							</select>
							<div class="eemts-cal-search-wrap">
								<i data-lucide="search" class="eemts-icon-xs text-muted"></i>
								<input type="text" id="eemts-cal-search" class="eemts-cal-search-input" placeholder="Search events, churches, cities...">
							</div>
						</div>
					</div>

					<section class="eemts-card p-0 overflow-hidden mb-4" aria-label="Ministry Calendar">
						<!-- Clean Board Header: Today Anchor Tile + Active Month on Left | Navigation + View Switcher + Add Event on Far Right -->
						<div class="eemts-cal-board-head">
							<div class="d-flex align-items-center gap-3">
								<button type="button" class="eemts-cal-date-tile" id="eemts-cal-today-tile" title="Today's Date — Click to jump to Today">
									<span class="eemts-cal-tile-mon" id="eemts-cal-tile-mon">DEC</span>
									<span class="eemts-cal-tile-day eemts-tabular" id="eemts-cal-tile-day">09</span>
								</button>
								<div>
									<h4 class="eemts-card-title mb-0" id="eemts-cal-month-heading">December 2026</h4>
									<div class="eemts-card-sub eemts-tabular" id="eemts-cal-range-sub" style="display:none;"></div>
								</div>
							</div>

							<div class="d-flex align-items-center gap-2 flex-wrap ms-auto">
								<div class="eemts-cal-nav-group" role="group" aria-label="Calendar Navigation">
									<button type="button" class="eemts-cal-grp-btn" id="eemts-cal-prev-btn" aria-label="Previous period"><i data-lucide="chevron-left" class="eemts-icon-xs"></i></button>
									<button type="button" class="eemts-cal-grp-btn is-today" id="eemts-cal-today-btn" data-i18n="Today">Today</button>
									<button type="button" class="eemts-cal-grp-btn" id="eemts-cal-next-btn" aria-label="Next period"><i data-lucide="chevron-right" class="eemts-icon-xs"></i></button>
								</div>

								<div class="eemts-view-switcher" id="eemts-cal-view-switcher" role="group" aria-label="Calendar View Mode">
									<button type="button" class="eemts-view-btn is-active" data-cal-view-mode="month">Month</button>
									<button type="button" class="eemts-view-btn" data-cal-view-mode="week">Week</button>
									<button type="button" class="eemts-view-btn" data-cal-view-mode="agenda">Agenda</button>
								</div>

								<div class="dropdown" id="eemts-cal-add-wrap">
									<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold dropdown-toggle d-inline-flex align-items-center gap-1" data-bs-toggle="dropdown" aria-expanded="false">
										<i data-lucide="plus" class="eemts-icon-xs"></i>
										<span data-i18n="Add Event">Add Event</span>
									</button>
									<ul class="dropdown-menu dropdown-menu-end eemts-dropdown-menu mt-1">
										<li><button type="button" class="dropdown-item small fw-semibold py-2 d-flex align-items-center gap-2" id="eemts-cal-add-ws"><i data-lucide="calendar-plus" class="eemts-icon-xs eemts-text-blue"></i> Schedule Workshop</button></li>
										<li><button type="button" class="dropdown-item small fw-semibold py-2 d-flex align-items-center gap-2" id="eemts-cal-add-impl"><i data-lucide="church" class="eemts-icon-xs eemts-text-green"></i> Schedule Implementation</button></li>
									</ul>
								</div>
							</div>
						</div>

						<div id="eemts-calendar-canvas"></div>
					</section>
				</div>

				<!-- ===========================================================
				     TAB 4: RESTOCK QUEUE
				     =========================================================== -->
				<div class="tab-pane fade" id="pane-restocks" role="tabpanel">
					<div id="eemts-gov-breadcrumb" class="eemts-gov-breadcrumb d-none mb-3"></div>
					<div id="eemts-governance-root"></div>

					<!-- NATIONAL STOCK CARD (National Level Only — Encompasses Stock Balances & Restock Management) -->
					<section id="eemts-nation-stock-anchor" class="eemts-card p-4 mt-4 d-none">
						<div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
							<div>
								<h5 class="eemts-card-title mb-1">National Stock</h5>
							</div>
							<div class="d-flex gap-2 flex-wrap">
								<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold d-none" id="eemts-hfk-approvals-btn" data-bs-toggle="modal" data-bs-target="#eemtsHfkApprovalsModal">
									<i data-lucide="package-check" class="eemts-icon-xs me-1"></i> Hope for Kids Restock
								</button>
								<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="btn-refresh-restocks">
									<i data-lucide="refresh-cw" class="eemts-icon-xs me-1"></i> Refresh
								</button>
								<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="btn-tab-add-books">
									<i data-lucide="book-plus" class="eemts-icon-xs me-1"></i> Add Books to Stock
								</button>
								<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="btn-open-restock-tab">
									<i data-lucide="plus" class="eemts-icon-xs me-1"></i> Request HFK Restock
								</button>
							</div>
						</div>
						<div id="eemts-nation-stock-body">
							<div class="table-responsive mb-4">
								<table class="table eemts-airy-table align-middle mb-0" id="eemts-national-stock-balances-table">
									<thead>
										<tr>
											<th>Training Program</th>
											<th>Primary Material (Initial / Current)</th>
											<th>Secondary Material (Initial / Current)</th>
											<th>Dispensed</th>
											<th>Status</th>
										</tr>
									</thead>
									<tbody id="eemts-stock-balances-tbody"></tbody>
								</table>
							</div>

							<div class="table-responsive">
								<table class="table eemts-airy-table align-middle mb-0" id="eemts-national-stock-table">
									<thead>
										<tr>
											<th>Code &amp; Type</th>
											<th>Nation</th>
											<th>Program</th>
											<th>Material &amp; Language</th>
											<th>Qty</th>
											<th>Approval Stage</th>
											<th>Next-Steps Guidance</th>
											<th>Actions</th>
										</tr>
									</thead>
									<tbody id="eemts-restocks-tbody"></tbody>
								</table>
							</div>
						</div>
					</section>
				</div>

				<!-- ===========================================================
				     TAB 6: DEDICATED FIELD STORIES HUB (Workshop & Implementation Stories)
				     =========================================================== -->
				<div class="tab-pane fade" id="pane-stories" role="tabpanel">
					<div id="eemts-stories-hub-root"></div>
				</div>

				<!-- ===========================================================
				     TAB 7: ADMIN CONSOLE
				     =========================================================== -->
				<div class="tab-pane fade" id="pane-admin" role="tabpanel">
					<div class="row g-4">
						<div class="col-lg-6">
							<div class="eemts-card p-4">
								<h6 class="eemts-card-title mb-3">Grant / Update User Access</h6>
								<form id="eemts-portal-user-form">
									<div class="row g-2">
										<div class="col-md-6"><input type="text" class="form-control form-control-sm eemts-pill-input" id="adm-u-name" placeholder="Full Name *" required></div>
										<div class="col-md-6"><input type="email" class="form-control form-control-sm eemts-pill-input" id="adm-u-email" placeholder="Email Address *" required></div>
										<div class="col-12"><label for="adm-u-role" class="form-label small fw-semibold mb-1">Assign Role(s) <span class="text-muted fw-normal">(Hold Ctrl/Cmd to select multiple)</span></label><select class="form-select form-select-sm" id="adm-u-role" multiple size="4" style="border-radius:12px;" required></select></div>
										<div class="col-md-6"><input type="text" class="form-control form-control-sm eemts-pill-input" id="adm-u-scope" placeholder="Scope (e.g. East Africa or Uganda, Kenya)" required></div>
										<div class="col-12 mt-2"><button type="submit" class="btn btn-sm eemts-btn-primary fw-semibold px-3">Save User Access</button></div>
									</div>
								</form>
								<div class="table-responsive mt-4">
									<table class="table eemts-airy-table table-sm align-middle mb-0">
										<thead><tr><th>Name</th><th>Role</th><th>Scope</th><th></th></tr></thead>
										<tbody id="eemts-admin-users-tbody"></tbody>
									</table>
								</div>
							</div>
						</div>
						<div class="col-lg-6">
							<div class="eemts-card p-4">
								<h6 class="eemts-card-title mb-3">Recent System Audit Log</h6>
								<div class="table-responsive" style="max-height:380px;overflow:auto;">
									<table class="table eemts-airy-table table-sm align-middle mb-0 small">
										<thead><tr><th>Time</th><th>User</th><th>Action</th><th>Details</th></tr></thead>
										<tbody id="eemts-admin-audit-tbody"></tbody>
									</table>
								</div>
							</div>
						</div>

						<div class="col-12">
							<div class="eemts-card p-4">
								<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
									<div>
										<h6 class="eemts-card-title mb-0">EEMTS System Logs &amp; Performance Telemetry</h6>
										<div class="eemts-card-sub" id="eemts-syslog-summary">Tracks EEMTS errors, cautions, slow endpoints, and frontend runtime issues only</div>
									</div>
									<div class="d-flex flex-wrap align-items-center gap-2">
										<select id="adm-syslog-level" class="form-select form-select-sm eemts-pill-input w-auto">
											<option value="">All Levels</option>
											<option value="ERROR">ERROR</option>
											<option value="CAUTION">CAUTION</option>
											<option value="PERF">PERF</option>
											<option value="INFO">INFO</option>
										</select>
										<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="btn-refresh-syslogs">
											<i data-lucide="refresh-cw" class="eemts-icon-xs me-1"></i> Refresh
										</button>
									</div>
								</div>
								<div class="table-responsive" style="max-height:360px;overflow:auto;">
									<table class="table eemts-airy-table table-sm align-middle mb-0 small">
										<thead><tr><th>Time</th><th>Level</th><th>Category</th><th>Message</th><th class="text-end">Speed</th></tr></thead>
										<tbody id="eemts-admin-syslogs-tbody"></tbody>
									</table>
								</div>
							</div>
						</div>
					</div>
				</div>

			</div>
		</div>
	</main>

	<!-- MODAL 0: MINISTRY HEALTH GLOSSARY -->
	<div class="modal fade" id="eemtsHealthGlossaryModal" tabindex="-1" aria-hidden="true" aria-labelledby="eemtsHealthGlossaryModal-title">
		<div class="modal-dialog modal-lg modal-dialog-centered">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<div>
						<h5 id="eemtsHealthGlossaryModal-title" class="modal-title fw-semibold mb-0" data-i18n="Ministry Health Glossary">Ministry Health &amp; Leaderboard Glossary</h5>
					</div>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body">
					<div class="d-flex flex-column gap-3">
						<div class="eemts-glossary-card">
							<div class="d-flex align-items-center gap-2 mb-1">
								<span class="eemts-glossary-num">1</span>
								<strong class="text-dark">Church Activation Rate &amp; Launch Velocity</strong>
							</div>
							<p class="small text-muted mb-0">Measures how many trained churches launch an implementation (<span class="eemts-formula-pill">Unique Implementing Churches &divide; Total Churches Trained</span>). <strong>Avg. Days to Launch</strong> tracks turnaround speed from a completed workshop to class launch.</p>
						</div>
						<div class="eemts-glossary-card">
							<div class="d-flex align-items-center gap-2 mb-1">
								<span class="eemts-glossary-num">2</span>
								<strong class="text-dark">Audience Discipleship Rate</strong>
							</div>
							<p class="small text-muted mb-0">Measures completion and retention across the active program's audience category (<span class="eemts-formula-pill">Total Graduated &divide; Total Enrolled / Target</span> across graduated classes).</p>
						</div>
						<div class="eemts-glossary-card">
							<div class="d-flex align-items-center gap-2 mb-1">
								<span class="eemts-glossary-num">3</span>
								<strong class="text-dark">Church Retention Rate &amp; Primary Obstacle Classifier</strong>
							</div>
							<p class="small text-muted mb-0">Tracks systemic adoption—the percentage of graduated churches continuing into a subsequent semester, classifying halt reasons into Materials, Leadership Availability, Funding, or School Calendar.</p>
						</div>
						<div class="eemts-glossary-card">
							<div class="d-flex align-items-center gap-2 mb-1">
								<span class="eemts-glossary-num">4</span>
								<strong class="text-dark">Leader Multiplier (ROI) &amp; Material Efficiency Ratio</strong>
							</div>
							<p class="small text-muted mb-0"><strong>Leader Multiplier</strong> tracks graduates produced per trained leader (<span class="eemts-formula-pill">Graduated &divide; Leaders Trained</span>). <strong>Material Efficiency</strong> compares implementation materials issued against participants reached (benchmark <span class="eemts-formula-pill">1.0 : 1</span>).</p>
						</div>
						<div class="eemts-glossary-card">
							<div class="d-flex align-items-center gap-2 mb-1">
								<span class="eemts-glossary-num">5</span>
								<strong class="text-dark">Top 10 Composite Performance Index</strong>
							</div>
							<p class="small text-muted mb-0">Nations with at least <strong>1 completed workshop</strong> qualify. <span class="eemts-formula-pill">(Implementing &times; 100) + (Ongoing &times; 10) + (Graduated &times; 5) + (Workshops &times; 1) &minus; (Overdue &times; 50)</span></p>
						</div>
					</div>
				</div>
				<div class="modal-footer">
					<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" data-bs-dismiss="modal">Close Guide</button>
				</div>
			</div>
		</div>
	</div>

	<!-- MODAL 1: ADD / EDIT WORKSHOP -->
	<div class="modal fade" id="eemtsWorkshopModal" tabindex="-1" data-bs-backdrop="static" aria-labelledby="ws-modal-title">
		<div class="modal-dialog modal-lg">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<h5 class="modal-title fw-semibold" id="ws-modal-title">Add Workshop</h5>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body">
					<form id="eemtsWorkshopForm">
						<input type="hidden" id="ws-mode" value="add">
						<input type="hidden" id="ws-code" value="">
						<div class="row g-3">
							<div class="col-md-6">
								<label for="ws-program" class="form-label small fw-bold">Training Program *</label>
								<select class="form-select" id="ws-program" required></select>
							</div>
							<div class="col-md-6">
								<label for="ws-nation" class="form-label small fw-bold">Nation *</label>
								<select class="form-select" id="ws-nation" required></select>
							</div>
							<div class="col-md-6">
								<label for="ws-start" class="form-label small fw-bold">Start Date *</label>
								<input type="date" class="form-control" id="ws-start" required>
							</div>
							<div class="col-md-6">
								<label for="ws-end" class="form-label small fw-bold">End Date *</label>
								<input type="date" class="form-control" id="ws-end" required>
							</div>
							<div class="col-md-6">
								<label for="ws-host" class="form-label small fw-bold">Host Church / Organization *</label>
								<input type="text" class="form-control" id="ws-host" required>
							</div>
							<div class="d-none">
								<select class="form-select" id="ws-zone"><option value="0">Default</option></select>
							</div>
							<div class="col-md-6">
								<label for="ws-location" class="form-label small fw-bold">Location / City *</label>
								<input type="text" class="form-control" id="ws-location" required>
							</div>
							<div class="col-md-4">
								<label for="ws-churches" class="form-label small fw-bold">Churches Represented *</label>
								<input type="number" class="form-control" id="ws-churches" min="0" value="1" required>
							</div>
							<div class="col-md-4">
								<label for="ws-participants" class="form-label small fw-bold" id="ws-lbl-participants">Trainees *</label>
								<input type="number" class="form-control" id="ws-participants" min="0" value="0" required>
							</div>
							<div class="col-md-4">
								<label for="ws-language" class="form-label small fw-bold">Material Language *</label>
								<select class="form-select eemts-language-select" id="ws-language" required><option value="English (US)">English (US)</option></select>
							</div>
							<div class="col-md-6">
								<label for="ws-status" class="form-label small fw-bold">Workshop Status *</label>
								<select class="form-select fw-bold" id="ws-status" required>
									<option value="Scheduled">Scheduled</option>
									<option value="Confirmed">Confirmed</option>
									<option value="Ongoing">Ongoing</option>
									<option value="Completed">Completed</option>
									<option value="Cancelled">Cancelled</option>
								</select>
							</div>
						</div>

						<div id="ws-completed-box" class="eemts-card p-3 mt-3" style="display:none;">
							<h6 class="fw-bold eemts-text-blue mb-1" id="ws-mat-box-heading">Program Materials Dispensed (National Ministry Stock)</h6>
							<div class="small text-muted mb-2" id="ws-mat-box-sub">Enter materials supplied from national ministry stock (deducted from warehouse inventory).</div>
							<div class="row g-2">
								<div class="col-md-4">
									<label for="ws-tb-used" class="form-label small fw-bold" id="ws-lbl-primary-mat">Primary Material Used</label>
									<input type="number" class="form-control" id="ws-tb-used" min="0" value="0">
								</div>
								<div class="col-md-4">
									<label for="ws-ab-used" class="form-label small fw-bold" id="ws-lbl-secondary-mat">Secondary Material Used</label>
									<input type="number" class="form-control" id="ws-ab-used" min="0" value="0">
								</div>
								<div class="col-md-4" id="ws-ab-impl-col">
									<label for="ws-ab-impl" class="form-label small fw-bold" id="ws-lbl-impl-mat">AB Implementation</label>
									<input type="number" class="form-control" id="ws-ab-impl" min="0" value="0">
								</div>
								<div class="col-md-4" id="ws-trainee-paid-col" style="display:none;">
									<label for="ws-trainee-paid-books" class="form-label small fw-bold" id="ws-lbl-trainee-paid">Books Paid by Trainee</label>
									<input type="number" class="form-control" id="ws-trainee-paid-books" min="0" value="0">
								</div>
							</div>
						</div>

						<!-- EE Story Studio Inline Gate (Completion) -->
						<div id="ws-story-gate-box" class="eemts-card p-3 mt-3" style="display:none;border-color:rgba(0,53,149,0.28);">
							<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
								<h6 class="fw-bold eemts-text-blue mb-0"><i data-lucide="book-open" class="eemts-icon-xs me-1"></i> EE Story Studio — Required Story Before Completion <span class="text-danger">*</span></h6>
								<span class="eemts-badge-gold" id="ws-story-word-badge">0 / 30 words</span>
							</div>
							<div id="ws-story-existing-banner" class="alert alert-success py-2 px-3 small mb-0" style="display:none;">
								<i data-lucide="check-circle-2" class="eemts-icon-xs me-1"></i> <span id="ws-story-existing-text">Story already submitted on file.</span>
							</div>
							<div id="ws-story-new-fields">
								<div class="eemts-studio-authentic-banner mb-2 py-2 px-3">
									<i data-lucide="heart-handshake" class="eemts-icon-xs flex-shrink-0"></i>
									<span class="small">Write in <strong>your own voice</strong> — share honestly what happened in the field (min. 30 words + at least 1 photo).</span>
								</div>
								<div class="row g-2 mb-2">
									<div class="col-md-7">
										<label for="ws-story-type" class="form-label small fw-bold mb-1">Story Archetype <span class="text-danger">*</span></label>
										<select class="form-select eemts-studio-select" id="ws-story-type"></select>
									</div>
									<div class="col-md-5">
										<label for="ws-story-role" class="form-label small fw-bold mb-1">Main Subject</label>
										<select class="form-select eemts-studio-select" id="ws-story-role"></select>
									</div>
								</div>
								<div class="row g-2 mb-2">
									<div class="col-md-6">
										<label for="ws-story-title" class="form-label small fw-bold mb-1">Story Headline <span class="text-muted fw-normal">(Optional)</span></label>
										<input type="text" class="form-control eemts-studio-input" id="ws-story-title" placeholder="Short memorable headline...">
									</div>
									<div class="col-md-6">
										<label for="ws-story-quote" class="form-label small fw-bold mb-1">Direct Pull-Quote <span class="text-muted fw-normal">(Optional)</span></label>
										<input type="text" class="form-control eemts-studio-input" id="ws-story-quote" placeholder="Exact memorable sentence spoken...">
									</div>
								</div>
								<div class="p-3 eemts-tan-callout mb-2">
									<div class="d-flex flex-wrap justify-content-between align-items-center gap-1 mb-2">
										<span class="small fw-semibold eemts-text-blue" id="ws-sg-helper-title">Step 1: Guided Story Beats (optional helper)</span>
										<div class="d-flex align-items-center gap-1">
											<button type="button" class="btn btn-sm eemts-btn-outline py-0 px-2" id="ws-sg-example-btn" style="font-size:0.74rem;"><i data-lucide="eye" class="eemts-icon-xs"></i> See Vivid Example</button>
											<button type="button" class="btn btn-sm eemts-btn-outline py-0 px-2" id="ws-sg-compile" style="font-size:0.74rem;">Weave into Story</button>
										</div>
									</div>
									<div id="ws-sg-example-drawer" class="eemts-example-drawer mb-2" style="display:none;"></div>
									<div class="row g-2" id="ws-sg-beats-grid">
										<div class="col-md-6"><input type="text" class="form-control form-control-sm ws-sg-q" placeholder="1. Who was impacted?"></div>
										<div class="col-md-6"><input type="text" class="form-control form-control-sm ws-sg-q" placeholder="2. What was their situation before?"></div>
										<div class="col-md-6"><input type="text" class="form-control form-control-sm ws-sg-q" placeholder="3. What turning point happened?"></div>
										<div class="col-md-6"><input type="text" class="form-control form-control-sm ws-sg-q" placeholder="4. What changed or multiplied afterward?"></div>
									</div>
								</div>
								<div class="mb-2">
									<div class="d-flex justify-content-between align-items-center mb-1">
										<label for="ws-story-caption" class="form-label small fw-bold mb-0">Authentic Written Story (min. 30 words) <span class="text-danger">*</span></label>
										<button type="button" class="eemts-mic-btn" id="ws-story-mic" title="Speak your story"><i data-lucide="mic" class="eemts-icon-xs"></i></button>
									</div>
									<textarea class="form-control" id="ws-story-caption" rows="3" placeholder="Tell us in your own words what God did..."></textarea>
									<div id="ws-sg-chain-preview" class="mt-2" style="display:none;"></div>
									<div class="eemts-vitality-grid mt-2" id="ws-sg-vitality">
										<span class="eemts-vpill" id="ws-v-human">Human Focus</span>
										<span class="eemts-vpill" id="ws-v-arc">Before &rarr; After</span>
										<span class="eemts-vpill" id="ws-v-detail">Field Depth</span>
										<span class="eemts-vpill" id="ws-v-voice">Authentic Voice</span>
									</div>
								</div>
								<div class="row g-2 mb-2">
									<div class="col-md-6">
										<label for="ws-story-photos" class="form-label small fw-bold">Step 2: Photos / Pictures <span class="text-danger">*</span></label>
										<input type="file" class="form-control form-control-sm" id="ws-story-photos" multiple accept="image/jpeg,image/png,image/webp,image/gif">
										<div id="ws-story-photo-prev" class="d-flex flex-wrap gap-1 mt-1"></div>
									</div>
									<div class="col-md-6">
										<label for="ws-story-videos" class="form-label small fw-bold">Step 3: Video Upload <span class="eemts-badge-gray">Optional</span></label>
										<input type="file" class="form-control form-control-sm" id="ws-story-videos" multiple accept="video/mp4,video/quicktime,video/webm">
										<div class="small text-muted mt-1" id="ws-story-video-info">Separate optional video field (max 40MB total)</div>
									</div>
								</div>
								<div class="eemts-consent-box p-2 mt-2">
									<div class="fw-bold small text-dark mb-1">Photo, Video &amp; Name Permission / Child Safeguarding <span class="text-danger">*</span></div>
									<div class="small text-muted mb-2">Is there permission to share the photo/video and/or name of the person(s) featured (including parent/guardian consent if a child is pictured)?</div>
									<div class="d-flex flex-wrap gap-2">
										<label class="eemts-inline-consent-pill">
											<input type="radio" name="wsConsentStatus" value="yes" class="form-check-input mt-0"> <span><strong>Yes</strong> — Permission granted</span>
										</label>
										<label class="eemts-inline-consent-pill">
											<input type="radio" name="wsConsentStatus" value="no" class="form-check-input mt-0"> <span><strong>No</strong> — Private / internal only</span>
										</label>
										<label class="eemts-inline-consent-pill">
											<input type="radio" name="wsConsentStatus" value="context" class="form-check-input mt-0"> <span><strong>Conditional</strong> — Add context</span>
										</label>
									</div>
									<div id="ws-consent-notes-wrap" class="mt-2" style="display:none;">
										<textarea class="form-control eemts-studio-input" id="ws-consent-notes" rows="2" placeholder="Provide specific permission context (e.g. 'Photo approved, no names' or 'Internal prayer update only')..."></textarea>
									</div>
								</div>
							</div>
						</div>

						<div id="ws-cancel-box" class="mt-3" style="display:none;">
							<label for="ws-cancel-reason" class="form-label small fw-bold text-danger">Cancellation Reason *</label>
							<textarea class="form-control" id="ws-cancel-reason" rows="2"></textarea>
						</div>
					</form>
				</div>
				<div class="modal-footer">
					<button type="button" class="btn eemts-btn-outline" data-bs-dismiss="modal">Cancel</button>
					<button type="button" class="btn eemts-btn-primary fw-semibold px-4" id="ws-submit-btn">Save Workshop</button>
				</div>
			</div>
		</div>
	</div>

	<!-- MODAL 2: ADD / EDIT IMPLEMENTATION -->
	<div class="modal fade" id="eemtsImplModal" tabindex="-1" data-bs-backdrop="static" aria-labelledby="impl-modal-title">
		<div class="modal-dialog modal-lg">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<h5 class="modal-title fw-semibold" id="impl-modal-title">Add Implementation</h5>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body">
					<form id="eemtsImplForm">
						<input type="hidden" id="impl-mode" value="add">
						<input type="hidden" id="impl-code" value="">
						<div class="row g-3">
							<div class="col-md-6">
								<label for="impl-program" class="form-label small fw-bold">Training Program *</label>
								<select class="form-select" id="impl-program" required></select>
							</div>
							<div class="col-md-6">
								<label for="impl-nation" class="form-label small fw-bold">Nation *</label>
								<select class="form-select" id="impl-nation" required></select>
							</div>
							<div class="col-md-6">
								<label for="impl-church" class="form-label small fw-bold">Local Church *</label>
								<input type="text" class="form-control" id="impl-church" required>
							</div>
							<div class="d-none">
								<select class="form-select" id="impl-zone"><option value="0">Default</option></select>
							</div>
							<div class="col-md-6">
								<label for="impl-location" class="form-label small fw-bold">Location *</label>
								<input type="text" class="form-control" id="impl-location" required>
							</div>
							<div class="col-md-6">
								<label for="impl-source-ws" class="form-label small fw-bold">Source Training Workshop (Funnel Link)</label>
								<select class="form-select" id="impl-source-ws"><option value="">— Optional: Link Originating Workshop —</option></select>
							</div>
							<div class="col-md-6">
								<label for="impl-curriculum-level" class="form-label small fw-bold">Curriculum Level / Track</label>
								<select class="form-select" id="impl-curriculum-level"><option value="0">Standard Program Level</option></select>
							</div>
							<div class="col-md-4">
								<label for="impl-coord-name" class="form-label small fw-bold">Local Coordinator</label>
								<input type="text" class="form-control" id="impl-coord-name">
							</div>
							<div class="col-md-4">
								<label for="impl-coord-phone" class="form-label small fw-bold">Coordinator Phone</label>
								<input type="text" class="form-control" id="impl-coord-phone">
							</div>
							<div class="col-md-4">
								<label for="impl-coord-email" class="form-label small fw-bold">Coordinator Email</label>
								<input type="email" class="form-control" id="impl-coord-email">
							</div>
							<div class="col-md-3">
								<label for="impl-semester" class="form-label small fw-bold">Semester *</label>
								<input type="text" class="form-control" id="impl-semester" value="1" required>
							</div>
							<div class="col-md-3">
								<label for="impl-language" class="form-label small fw-bold">Language *</label>
								<select class="form-select eemts-language-select" id="impl-language" required><option value="English (US)">English (US)</option></select>
							</div>
							<div class="col-md-3">
								<label for="impl-start" class="form-label small fw-bold">Start Date *</label>
								<input type="date" class="form-control" id="impl-start" required>
							</div>
							<div class="col-md-3">
								<label for="impl-grad-date" class="form-label small fw-bold">Graduation Date *</label>
								<input type="date" class="form-control" id="impl-grad-date" required>
							</div>
							<div class="col-md-4">
								<label for="impl-status" class="form-label small fw-bold">Status *</label>
								<select class="form-select fw-bold" id="impl-status" required>
									<option value="Scheduled">Scheduled</option>
									<option value="Currently Ongoing">Currently Ongoing</option>
									<option value="Graduated">Graduated</option>
									<option value="Halted">Halted</option>
								</select>
							</div>
							<div class="col-md-4">
								<label for="impl-target" class="form-label small fw-bold" id="impl-lbl-target">Target Participants *</label>
								<input type="number" class="form-control" id="impl-target" min="0" value="0" required>
							</div>
							<div class="col-md-4">
								<label for="impl-enrolled" class="form-label small fw-bold" id="impl-lbl-enrolled">Actual Enrolled</label>
								<input type="number" class="form-control" id="impl-enrolled" min="0" value="0">
							</div>
							<div class="col-md-4">
								<label for="impl-grad" class="form-label small fw-bold" id="impl-lbl-grad">Actually Graduated</label>
								<input type="number" class="form-control" id="impl-grad" min="0" value="0">
							</div>
							<div class="col-md-4" id="impl-nat-issued-flag-col" style="display:none;">
								<label for="impl-nat-issued-flag" class="form-label small fw-bold">Issued by National Ministry?</label>
								<select class="form-select" id="impl-nat-issued-flag">
									<option value="No">No (Self-Funded / Church Supplied)</option>
									<option value="Yes">Yes (National Ministry Supplied)</option>
								</select>
							</div>
							<div class="col-md-4" id="impl-ab-issued-col">
								<label for="impl-ab-issued" class="form-label small fw-bold" id="impl-lbl-ab-issued">Materials Issued</label>
								<input type="number" class="form-control" id="impl-ab-issued" min="0" value="0">
							</div>
							<div class="col-md-4" id="impl-ab-used-col">
								<label for="impl-ab-used" class="form-label small fw-bold" id="impl-lbl-ab-used">Materials Used</label>
								<input type="number" class="form-control" id="impl-ab-used" min="0" value="0">
							</div>
							<div class="col-12" id="impl-stock-check-hint" style="display:none;"></div>
						</div>

						<div id="impl-grad-box" class="eemts-card p-3 mt-3" style="display:none;">
							<label class="form-label small fw-bold eemts-text-blue" id="impl-cont-lbl">Continuing to Next Semester?</label>
							<div class="d-flex flex-wrap gap-3 mb-2" role="radiogroup" aria-labelledby="impl-cont-lbl">
								<div class="form-check">
									<input class="form-check-input" type="radio" name="implContinuing" id="impl-cont-yes" value="Yes">
									<label class="form-check-label small fw-bold" for="impl-cont-yes">Yes &mdash; Auto-schedule Next Semester</label>
								</div>
								<div class="form-check">
									<input class="form-check-input" type="radio" name="implContinuing" id="impl-cont-no" value="No">
									<label class="form-check-label small fw-bold" for="impl-cont-no">No &mdash; Halting / Concluded</label>
								</div>
							</div>
							<div id="impl-next-sem-already-box" class="alert alert-success py-2 px-3 small mb-0 mt-1" style="display:none;">
								<i data-lucide="check-circle-2" class="eemts-icon-xs me-1"></i> <span id="impl-next-sem-already-text">Next semester implementation already scheduled.</span>
							</div>
							<div id="impl-next-sem-box" class="row g-2 mt-1" style="display:none;">
								<div class="col-6 col-md-2"><label for="impl-next-sem" class="form-label small">Next Sem # *</label><input type="text" class="form-control form-control-sm" id="impl-next-sem" value="2"></div>
								<div class="col-6 col-md-3"><label for="impl-next-start" class="form-label small">Next Start *</label><input type="date" class="form-control form-control-sm" id="impl-next-start"></div>
								<div class="col-6 col-md-3"><label for="impl-next-dist" class="form-label small">Next Grad Date</label><input type="date" class="form-control form-control-sm" id="impl-next-dist"></div>
								<div class="col-6 col-md-2"><label for="impl-next-target" class="form-label small">Next Target</label><input type="number" class="form-control form-control-sm" id="impl-next-target" min="0" value="0"></div>
								<div class="col-6 col-md-2"><label for="impl-next-ab" class="form-label small">Next Books</label><input type="number" class="form-control form-control-sm" id="impl-next-ab" min="0" value="0"></div>
							</div>
						</div>

						<!-- EE Story Studio Inline Gate (Graduation) -->
						<div id="impl-story-gate-box" class="eemts-card p-3 mt-3" style="display:none;border-color:rgba(0,53,149,0.28);">
							<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
								<h6 class="fw-bold eemts-text-blue mb-0"><i data-lucide="book-open" class="eemts-icon-xs me-1"></i> EE Story Studio — Required Story Before Graduation <span class="text-danger">*</span></h6>
								<span class="eemts-badge-gold" id="impl-story-word-badge">0 / 30 words</span>
							</div>
							<div id="impl-story-existing-banner" class="alert alert-success py-2 px-3 small mb-0" style="display:none;">
								<i data-lucide="check-circle-2" class="eemts-icon-xs me-1"></i> <span id="impl-story-existing-text">Story already submitted on file.</span>
							</div>
							<div id="impl-story-new-fields">
								<div class="eemts-studio-authentic-banner mb-2 py-2 px-3">
									<i data-lucide="heart-handshake" class="eemts-icon-xs flex-shrink-0"></i>
									<span class="small">Write in <strong>your own voice</strong> — share honestly what happened in the field (min. 30 words + at least 1 photo).</span>
								</div>
								<div class="row g-2 mb-2">
									<div class="col-md-7">
										<label for="impl-story-type" class="form-label small fw-bold mb-1">Story Archetype <span class="text-danger">*</span></label>
										<select class="form-select eemts-studio-select" id="impl-story-type"></select>
									</div>
									<div class="col-md-5">
										<label for="impl-story-role" class="form-label small fw-bold mb-1">Main Subject</label>
										<select class="form-select eemts-studio-select" id="impl-story-role"></select>
									</div>
								</div>
								<div class="row g-2 mb-2">
									<div class="col-md-6">
										<label for="impl-story-title" class="form-label small fw-bold mb-1">Story Headline <span class="text-muted fw-normal">(Optional)</span></label>
										<input type="text" class="form-control eemts-studio-input" id="impl-story-title" placeholder="Short memorable headline...">
									</div>
									<div class="col-md-6">
										<label for="impl-story-quote" class="form-label small fw-bold mb-1">Direct Pull-Quote <span class="text-muted fw-normal">(Optional)</span></label>
										<input type="text" class="form-control eemts-studio-input" id="impl-story-quote" placeholder="Exact memorable sentence spoken...">
									</div>
								</div>
								<div class="p-3 eemts-tan-callout mb-2">
									<div class="d-flex flex-wrap justify-content-between align-items-center gap-1 mb-2">
										<span class="small fw-semibold eemts-text-blue" id="impl-sg-helper-title">Step 1: Guided Story Beats (optional helper)</span>
										<div class="d-flex align-items-center gap-1">
											<button type="button" class="btn btn-sm eemts-btn-outline py-0 px-2" id="impl-sg-example-btn" style="font-size:0.74rem;"><i data-lucide="eye" class="eemts-icon-xs"></i> See Vivid Example</button>
											<button type="button" class="btn btn-sm eemts-btn-outline py-0 px-2" id="impl-sg-compile" style="font-size:0.74rem;">Weave into Story</button>
										</div>
									</div>
									<div id="impl-sg-example-drawer" class="eemts-example-drawer mb-2" style="display:none;"></div>
									<div class="row g-2" id="impl-sg-beats-grid">
										<div class="col-md-6"><input type="text" class="form-control form-control-sm impl-sg-q" placeholder="1. Who was impacted?"></div>
										<div class="col-md-6"><input type="text" class="form-control form-control-sm impl-sg-q" placeholder="2. What was their situation before?"></div>
										<div class="col-md-6"><input type="text" class="form-control form-control-sm impl-sg-q" placeholder="3. What turning point happened?"></div>
										<div class="col-md-6"><input type="text" class="form-control form-control-sm impl-sg-q" placeholder="4. What changed or multiplied afterward?"></div>
									</div>
								</div>
								<div class="mb-2">
									<div class="d-flex justify-content-between align-items-center mb-1">
										<label for="impl-story-caption" class="form-label small fw-bold mb-0">Authentic Written Story (min. 30 words) <span class="text-danger">*</span></label>
										<button type="button" class="eemts-mic-btn" id="impl-story-mic" title="Speak your story"><i data-lucide="mic" class="eemts-icon-xs"></i></button>
									</div>
									<textarea class="form-control" id="impl-story-caption" rows="3" placeholder="Tell us in your own words what God did..."></textarea>
									<div id="impl-sg-chain-preview" class="mt-2" style="display:none;"></div>
									<div class="eemts-vitality-grid mt-2" id="impl-sg-vitality">
										<span class="eemts-vpill" id="impl-v-human">Human Focus</span>
										<span class="eemts-vpill" id="impl-v-arc">Before &rarr; After</span>
										<span class="eemts-vpill" id="impl-v-detail">Field Depth</span>
										<span class="eemts-vpill" id="impl-v-voice">Authentic Voice</span>
									</div>
								</div>
								<div class="row g-2 mb-2">
									<div class="col-md-6">
										<label for="impl-story-photos" class="form-label small fw-bold">Step 2: Photos / Pictures <span class="text-danger">*</span></label>
										<input type="file" class="form-control form-control-sm" id="impl-story-photos" multiple accept="image/jpeg,image/png,image/webp,image/gif">
										<div id="impl-story-photo-prev" class="d-flex flex-wrap gap-1 mt-1"></div>
									</div>
									<div class="col-md-6">
										<label for="impl-story-videos" class="form-label small fw-bold">Step 3: Video Upload <span class="eemts-badge-gray">Optional</span></label>
										<input type="file" class="form-control form-control-sm" id="impl-story-videos" multiple accept="video/mp4,video/quicktime,video/webm">
										<div class="small text-muted mt-1" id="impl-story-video-info">Separate optional video field (max 40MB total)</div>
									</div>
								</div>
								<div class="eemts-consent-box p-2 mt-2">
									<div class="fw-bold small text-dark mb-1">Photo, Video &amp; Name Permission / Child Safeguarding <span class="text-danger">*</span></div>
									<div class="small text-muted mb-2">Is there permission to share the photo/video and/or name of the person(s) featured (including parent/guardian consent if a child is pictured)?</div>
									<div class="d-flex flex-wrap gap-2">
										<label class="eemts-inline-consent-pill">
											<input type="radio" name="implConsentStatus" value="yes" class="form-check-input mt-0"> <span><strong>Yes</strong> — Permission granted</span>
										</label>
										<label class="eemts-inline-consent-pill">
											<input type="radio" name="implConsentStatus" value="no" class="form-check-input mt-0"> <span><strong>No</strong> — Private / internal only</span>
										</label>
										<label class="eemts-inline-consent-pill">
											<input type="radio" name="implConsentStatus" value="context" class="form-check-input mt-0"> <span><strong>Conditional</strong> — Add context</span>
										</label>
									</div>
									<div id="impl-consent-notes-wrap" class="mt-2" style="display:none;">
										<textarea class="form-control eemts-studio-input" id="impl-consent-notes" rows="2" placeholder="Provide specific permission context (e.g. 'Photo approved, no names' or 'Internal prayer update only')..."></textarea>
									</div>
								</div>
							</div>
						</div>

						<div id="impl-reason-box" class="mt-3" style="display:none;">
							<label for="impl-reason" class="form-label small fw-bold text-danger">Obstacle / Halt Reason *</label>
							<textarea class="form-control" id="impl-reason" rows="2"></textarea>
						</div>
					</form>
				</div>
				<div class="modal-footer">
					<button type="button" class="btn eemts-btn-outline" data-bs-dismiss="modal">Cancel</button>
					<button type="button" class="btn eemts-btn-green fw-semibold px-4" id="impl-submit-btn">Save Implementation</button>
				</div>
			</div>
		</div>
	</div>

	<!-- MODAL 3: EE STORY STUDIO & EDITORIAL STORY READER -->
	<div class="modal fade" id="eemtsStoryModal" tabindex="-1" aria-labelledby="eemts-story-modal-title">
		<div class="modal-dialog modal-xl modal-dialog-scrollable">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<h5 class="modal-title fw-semibold d-flex align-items-center gap-2" id="eemts-story-modal-title">EE Story Studio</h5>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body eemts-studio-surface p-3 p-md-4" id="eemts-story-modal-body"></div>
				<div class="modal-footer">
					<button type="button" class="btn eemts-btn-outline" data-bs-dismiss="modal">Close</button>
					<button type="button" class="btn eemts-btn-primary fw-semibold" id="eemts-save-story-btn">Save Story</button>
				</div>
			</div>
		</div>
	</div>

	<!-- MODAL 3B: EE STORY COACHING FULL PLAYBOOK (22 ILLUSTRATED GUIDES) -->
	<div class="modal fade" id="eemtsCoachPlaybookModal" tabindex="-1" aria-hidden="true" aria-labelledby="eemtsCoachPlaybookModal-title">
		<div class="modal-dialog modal-xl modal-dialog-scrollable">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<h5 id="eemtsCoachPlaybookModal-title" class="modal-title fw-semibold d-flex align-items-center gap-2">
						<i data-lucide="book-open" class="eemts-icon-sm"></i>
						<span>EE Story Coaching — Complete Field Playbook (30 Guides)</span>
					</h5>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body eemts-studio-surface p-3 p-md-4">
					<div class="eemts-coach-pills mb-3" id="eemts-coach-playbook-tabs"></div>
					<div id="eemts-coach-playbook-body"></div>
				</div>
				<div class="modal-footer py-2">
					<button type="button" class="btn eemts-btn-outline" data-bs-dismiss="modal">Close</button>
				</div>
			</div>
		</div>
	</div>

	<!-- MODAL 4: REQUEST HOPE FOR KIDS EXTERNAL RESTOCK -->
	<div class="modal fade" id="eemtsRestockModal" tabindex="-1" aria-labelledby="eemtsRestockModal-title">
		<div class="modal-dialog">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<h5 id="eemtsRestockModal-title" class="modal-title fw-semibold">Request Hope for Kids Material Restock</h5>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body">
					<div class="eemts-tan-callout p-2 px-3 small mb-3">
						<strong>Policy:</strong> Only <strong>Hope for Kids</strong> is restocked outside the national level. If requested by an IFW, your <strong>National Director</strong> must approve it first before it reaches the <strong>Continental Hope for Kids Project Manager</strong>.
					</div>
					<form id="eemtsRestockForm">
						<div class="mb-2">
							<label for="rs-nation" class="form-label small fw-bold">Nation *</label>
							<select class="form-select" id="rs-nation" required></select>
						</div>
						<div class="mb-2">
							<label for="rs-program" class="form-label small fw-bold">Training Program (Hope for Kids Only) *</label>
							<select class="form-select" id="rs-program" required></select>
						</div>
						<div class="mb-2">
							<label for="rs-mat-type" class="form-label small fw-bold">Material Type *</label>
							<select class="form-select" id="rs-mat-type" required>
								<option value="TB">Teacher's Book (TB)</option>
								<option value="AB" selected>Activity Book (AB)</option>
							</select>
						</div>
						<div class="row g-2 mb-2">
							<div class="col-6">
								<label for="rs-language" class="form-label small fw-bold">Language *</label>
								<select class="form-select eemts-language-select" id="rs-language" required><option value="English (US)">English (US)</option></select>
							</div>
							<div class="col-6">
								<label for="rs-qty" class="form-label small fw-bold">Quantity *</label>
								<input type="number" class="form-control" id="rs-qty" min="1" value="500" required>
							</div>
						</div>
						<div class="mb-2">
							<label for="rs-notes" class="form-label small fw-bold">Justification / Distribution Plan *</label>
							<textarea class="form-control" id="rs-notes" rows="2" placeholder="Specify upcoming Hope for Kids workshops or church implementations..." required></textarea>
						</div>
					</form>
				</div>
				<div class="modal-footer">
					<button type="button" class="btn eemts-btn-outline" data-bs-dismiss="modal">Cancel</button>
					<button type="button" class="btn eemts-btn-primary fw-semibold" id="rs-submit-btn">Submit HFK Restock Request</button>
				</div>
			</div>
		</div>
	</div>

	<!-- MODAL 10: ADD BOOKS TO LOCAL NATION INVENTORY (ND DIRECT / IFW APPROVAL-GATED) -->
	<div class="modal fade" id="eemtsAddBooksModal" tabindex="-1" aria-labelledby="eemtsAddBooksModal-title">
		<div class="modal-dialog">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<h5 id="eemtsAddBooksModal-title" class="modal-title fw-semibold">Add Books to Nation Inventory</h5>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body">
					<div class="eemts-tan-callout p-2 px-3 small mb-3" id="add-books-role-notice">
						National Directors add books directly to local stock. Fieldworker additions require National Director approval before inventory increases.
					</div>
					<form id="eemtsAddBooksForm">
						<div class="mb-2">
							<label for="ab-nation" class="form-label small fw-bold">Nation *</label>
							<select class="form-select" id="ab-nation" required></select>
						</div>
						<div class="mb-2">
							<label for="ab-program" class="form-label small fw-bold">Training Program *</label>
							<select class="form-select" id="ab-program" required></select>
						</div>
						<div class="mb-2">
							<label for="ab-mat-type" class="form-label small fw-bold">Book / Material Type *</label>
							<select class="form-select" id="ab-mat-type" required>
								<option value="TB">Primary Material (TB)</option>
								<option value="AB" selected>Secondary Material (AB)</option>
							</select>
						</div>
						<div class="row g-2 mb-2">
							<div class="col-6">
								<label for="ab-language" class="form-label small fw-bold">Language *</label>
								<select class="form-select eemts-language-select" id="ab-language" required><option value="English (US)">English (US)</option></select>
							</div>
							<div class="col-6">
								<label for="ab-qty" class="form-label small fw-bold">Quantity of Books *</label>
								<input type="number" class="form-control" id="ab-qty" min="1" value="100" required>
							</div>
						</div>
						<div class="mb-2">
							<label for="ab-notes" class="form-label small fw-bold">Source / Justification Note *</label>
							<textarea class="form-control" id="ab-notes" rows="2" placeholder="e.g., Local print run batch #2, National office stock intake..." required></textarea>
						</div>
					</form>
				</div>
				<div class="modal-footer">
					<button type="button" class="btn eemts-btn-outline" data-bs-dismiss="modal">Cancel</button>
					<button type="button" class="btn eemts-btn-primary fw-semibold" id="ab-submit-btn">Save Books to Inventory</button>
				</div>
			</div>
		</div>
	</div>

	<!-- MODAL 11: MANAGE OFFERED PROGRAMS MID-YEAR (NATIONAL DIRECTOR) -->
	<div class="modal fade" id="eemtsManageProgramsModal" tabindex="-1" aria-labelledby="eemtsManageProgramsModal-title">
		<div class="modal-dialog modal-dialog-scrollable">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<h5 id="eemtsManageProgramsModal-title" class="modal-title fw-semibold">Manage Nation's Offered Training Programs</h5>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body">
					<p class="small text-muted mb-2">Add newly launched training programs to your nation mid-year. Programs with existing workshops or implementations are protected from removal.</p>
					<div class="mb-3">
						<label for="mp-nation" class="form-label small fw-bold">Nation *</label>
						<select class="form-select" id="mp-nation"></select>
					</div>
					<div id="mp-programs-list" class="d-flex flex-column gap-2"></div>
				</div>
				<div class="modal-footer">
					<button type="button" class="btn eemts-btn-outline" data-bs-dismiss="modal">Cancel</button>
					<button type="button" class="btn eemts-btn-primary fw-semibold" id="mp-save-btn">Save Offered Programs</button>
				</div>
			</div>
		</div>
	</div>

	<!-- MODAL 12: CONTINENTAL HOPE FOR KIDS PROJECT MANAGER — NEXT-STEPS GUIDANCE TOOL -->
	<div class="modal fade" id="eemtsHfkGuidanceModal" tabindex="-1" aria-labelledby="eemtsHfkGuidanceModal-title">
		<div class="modal-dialog modal-lg modal-dialog-centered">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<h5 id="eemtsHfkGuidanceModal-title" class="modal-title fw-semibold">Continental Hope for Kids &mdash; Approval &amp; Next-Steps Guidance Tool</h5>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body">
					<div class="bg-white border rounded-3 p-3 mb-3 small" id="hfk-guid-summary"></div>
					<form id="eemtsHfkGuidanceForm">
						<input type="hidden" id="hfk-guid-code">
						<div class="row g-3 mb-3">
							<div class="col-md-6">
								<label for="hfk-guid-action" class="form-label small fw-bold">Approval Decision / Stage *</label>
								<select class="form-select" id="hfk-guid-action" required>
									<option value="Approved - Guidance Sent">Approve &amp; Issue Next-Steps Guidance</option>
									<option value="In Production">Approve &amp; Mark In Production / Printing</option>
									<option value="Completed">Confirm Delivered (+Credit Nation Stock)</option>
									<option value="Denied">Decline / Return Request</option>
								</select>
							</div>
							<div class="col-md-6">
								<label for="hfk-guid-pathway" class="form-label small fw-bold">Fulfillment Pathway Template</label>
								<select class="form-select" id="hfk-guid-pathway">
									<option value="Continental Hub Shipment & Waybill">1. Continental Hub Shipment &amp; Waybill</option>
									<option value="Local Print Authorization & Print Files">2. Local Print Authorization &amp; Print Files</option>
									<option value="Regional Hub Pickup / Cross-Border Transfer">3. Regional Hub Pickup / Cross-Border Transfer</option>
									<option value="Budget / Quantity Clarification Required">4. Budget / Quantity Clarification Required</option>
								</select>
							</div>
						</div>
						<div class="row g-3 mb-3">
							<div class="col-md-6">
								<label for="hfk-guid-window" class="form-label small fw-bold">Expected Delivery / Fulfillment Window</label>
								<input type="text" class="form-control" id="hfk-guid-window" placeholder="e.g., 2–3 weeks (By 20 Dec 2026)">
							</div>
							<div class="col-md-6">
								<label for="hfk-guid-tracking" class="form-label small fw-bold">Waybill / Print Batch / Reference Code</label>
								<input type="text" class="form-control" id="hfk-guid-tracking" placeholder="e.g., DHL-88412 or HFK-PRINT-UG04">
							</div>
						</div>
						<div class="mb-2">
							<div class="d-flex justify-content-between align-items-center mb-1">
								<label for="hfk-guid-steps" class="form-label small fw-bold mb-0">Next-Steps Guidance for the Nation *</label>
								<button type="button" class="btn btn-sm eemts-btn-outline py-0 px-2" id="hfk-guid-fill-preset">Insert Pathway Template</button>
							</div>
							<textarea class="form-control" id="hfk-guid-steps" rows="4" required placeholder="Provide clear action steps for the National Director and Fieldworker (customs clearance, local printer contact, pickup coordinator, accountability report)..."></textarea>
						</div>
					</form>
				</div>
				<div class="modal-footer">
					<button type="button" class="btn eemts-btn-outline" data-bs-dismiss="modal">Cancel</button>
					<button type="button" class="btn eemts-btn-primary fw-semibold" id="hfk-guid-submit-btn">Save Decision &amp; Send Next Steps</button>
				</div>
			</div>
		</div>
	</div>

	<!-- Branded Confirmation Modal -->
	<div class="modal fade" id="eemtsConfirmModal" tabindex="-1" aria-hidden="true" aria-labelledby="eemts-confirm-title">
		<div class="modal-dialog modal-dialog-centered">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<h6 class="modal-title fw-semibold" id="eemts-confirm-title">Please Confirm</h6>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body small" id="eemts-confirm-body"></div>
				<div class="modal-footer py-2">
					<button type="button" class="btn btn-sm eemts-btn-outline" id="eemts-confirm-cancel" data-bs-dismiss="modal">Cancel</button>
					<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="eemts-confirm-ok">Confirm</button>
				</div>
			</div>
		</div>
	</div>

	<!-- Toast Notification Container -->
	<div id="eemts-toast-container" class="eemts-toast-host position-fixed bottom-0 end-0 p-3" style="z-index:1090;"></div>

	<!-- MODAL 5: USER PROFILE (Photo, First/Last Name, Nation w/ Flag, Role, Email, Phone w/ Country Code) -->
	<div class="modal fade" id="eemtsProfileModal" tabindex="-1" aria-hidden="true" aria-labelledby="eemts-prof-modal-heading">
		<div class="modal-dialog modal-dialog-centered modal-lg">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<h5 class="modal-title fw-semibold mb-0" id="eemts-prof-modal-heading">My Profile</h5>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>

				<!-- Dedicated Navigation Bar Separating Profile Tab & Settings Tab -->
				<div class="px-4 pt-3 pb-2 border-bottom bg-light">
					<div class="nav nav-pills gap-2" role="tablist" aria-label="My Profile Sections">
						<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold d-inline-flex align-items-center gap-2 px-3" id="eemts-tab-btn-profile" data-prof-pane="profile" role="tab" aria-selected="true">
							<i data-lucide="user-circle" class="eemts-icon-xs"></i>
							<span>Profile</span>
						</button>
						<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold d-inline-flex align-items-center gap-2 px-3" id="eemts-tab-btn-settings" data-prof-pane="settings" role="tab" aria-selected="false">
							<i data-lucide="settings" class="eemts-icon-xs"></i>
							<span>Settings</span>
						</button>
					</div>
				</div>

				<div class="modal-body p-4">
					<!-- SECTION 1: MY PROFILE CARD -->
					<div id="eemts-prof-pane-profile">
						<div class="eemts-card p-3 p-md-4 mb-0">
							<form id="eemtsProfileForm">
								<div class="text-center mb-3">
									<div class="eemts-profile-avatar-wrap mx-auto mb-2">
										<img id="prof-avatar-preview" src="" alt="Profile Photo" style="display:none;">
										<span id="prof-avatar-fallback">EE</span>
									</div>
									<label class="btn btn-sm eemts-btn-outline fw-semibold" for="prof-avatar-file">
										<i data-lucide="camera" class="eemts-icon-xs me-1"></i> Upload Profile Photo
									</label>
									<input type="file" id="prof-avatar-file" class="d-none" accept="image/jpeg,image/png,image/webp,image/gif">
									<div class="small text-muted mt-1">Auto-compressed for fast upload</div>
								</div>
								<div class="row g-3">
									<div class="col-6">
										<label for="prof-first-name" class="form-label small fw-bold">First Name *</label>
										<input type="text" class="form-control" id="prof-first-name" required>
									</div>
									<div class="col-6">
										<label for="prof-last-name" class="form-label small fw-bold">Last Name *</label>
										<input type="text" class="form-control" id="prof-last-name" required>
									</div>
									<div class="col-12">
										<label for="prof-nation" class="form-label small fw-bold">Nation</label>
										<select class="form-select" id="prof-nation"></select>
									</div>
									<div class="col-6">
										<label for="prof-role" class="form-label small fw-bold">Leadership Role</label>
										<input type="text" class="form-control bg-white" id="prof-role" readonly>
									</div>
									<div class="col-6">
										<label for="prof-email" class="form-label small fw-bold">Email Address</label>
										<input type="email" class="form-control bg-white" id="prof-email" readonly>
									</div>
									<div class="col-5">
										<label for="prof-phone-code" class="form-label small fw-bold">Country Code</label>
										<select class="form-select" id="prof-phone-code"></select>
									</div>
									<div class="col-7">
										<label for="prof-phone-number" class="form-label small fw-bold">Phone Number</label>
										<input type="tel" class="form-control" id="prof-phone-number" placeholder="700 123 456">
									</div>
								</div>
							</form>
						</div>
					</div>

					<!-- SECTION 2: ACCOUNT & SECURITY SETTINGS CARD -->
					<div id="eemts-prof-pane-settings" style="display:none;">
						<div class="d-flex flex-column gap-3">
							<!-- 1. Change 4-Digit Login PIN -->
							<div class="eemts-card p-3">
								<div class="fw-bold small text-dark mb-1">4-Digit Login PIN</div>
								<div class="text-muted small mb-2">Update your personal 4-digit PIN used on every sign-in.</div>
								<div class="row g-2 align-items-end">
									<div class="col-4">
										<label for="eemts-set-cur-pin" class="form-label small fw-semibold mb-1">Current PIN</label>
										<input type="password" id="eemts-set-cur-pin" class="form-control form-control-sm text-center eemts-tabular" maxlength="4" inputmode="numeric" placeholder="••••">
									</div>
									<div class="col-4">
										<label for="eemts-set-new-pin" class="form-label small fw-semibold mb-1">New 4-Digit PIN</label>
										<input type="password" id="eemts-set-new-pin" class="form-control form-control-sm text-center eemts-tabular" maxlength="4" inputmode="numeric" placeholder="••••">
									</div>
									<div class="col-4">
										<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold w-100" id="eemts-set-save-pin-btn">Update PIN</button>
									</div>
								</div>
							</div>

							<!-- 2. Fingerprint & Face ID Passkeys -->
							<div class="eemts-card p-3">
								<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
									<div>
										<div class="fw-bold small text-dark">Fingerprint &amp; Face ID (Biometric Passkeys)</div>
										<div class="text-muted small">Enable touch/face sign-in on supported phones, tablets, and laptops.</div>
									</div>
									<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold d-inline-flex align-items-center gap-1" id="eemts-set-add-passkey-btn">
										<i data-lucide="fingerprint" class="eemts-icon-xs eemts-text-blue"></i>
										<span>Enable on This Device</span>
									</button>
								</div>
								<div id="eemts-set-passkeys-list" class="small text-muted">No biometric devices enrolled yet.</div>
							</div>

							<!-- 3. Two-Factor Authenticator App (2FA with QR Code & Backup Codes) -->
							<div class="eemts-card p-3">
								<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
									<div>
										<div class="fw-bold small text-dark">Two-Factor Authenticator App (2FA) <span class="eemts-soft-badge ms-1" id="eemts-set-2fa-badge">Off</span></div>
										<div class="text-muted small">Compatible with <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong>, and <strong>1Password</strong>.</div>
									</div>
									<div class="d-flex gap-2">
										<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="eemts-prof-totp-start-btn">Configure 2FA</button>
										<button type="button" class="btn btn-sm btn-outline-danger fw-semibold" id="eemts-prof-totp-disable-open-btn" style="display:none;">Disable 2FA</button>
									</div>
								</div>

								<div id="eemts-prof-totp-setup-box" style="display:none;" class="p-3 rounded-3 bg-light border mt-2">
									<div class="row g-3 align-items-center">
										<div class="col-12 col-sm-auto text-center">
											<div id="eemts-prof-totp-qr" class="d-inline-flex p-2 rounded-3 bg-white border shadow-sm"></div>
											<div class="text-muted mt-1" style="font-size:0.7rem;">Scan with Authenticator App</div>
										</div>
										<div class="col-12 col-sm">
											<div class="small fw-semibold text-dark mb-1">1. Scan QR Code or Copy Setup Key:</div>
											<div class="d-flex align-items-center gap-2 mb-2">
												<code class="fw-bold eemts-tabular text-dark px-2 py-1 rounded bg-white border flex-grow-1" id="eemts-prof-totp-secret" style="letter-spacing:0.1em;word-break:break-all;font-size:0.8rem;"></code>
												<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold flex-shrink-0" id="eemts-prof-totp-copy-btn">Copy</button>
											</div>
											<div class="small fw-semibold text-dark mb-1">2. Enter the 6-digit verification code to activate:</div>
											<div class="d-flex gap-2">
												<input type="text" id="eemts-prof-totp-code" class="form-control form-control-sm eemts-tabular" maxlength="6" inputmode="numeric" placeholder="000000">
												<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold flex-shrink-0" id="eemts-prof-totp-confirm-btn">Verify &amp; Activate</button>
											</div>
										</div>
									</div>
								</div>

								<div id="eemts-prof-totp-backup-box" style="display:none;" class="p-3 rounded-3 bg-light border mt-2">
									<div class="fw-bold small text-dark mb-1">Save Your Single-Use Backup Recovery Codes</div>
									<div class="text-muted small mb-2">Store these 8 codes safely. Each code can sign you in once if you lose access to your authenticator app.</div>
									<div id="eemts-prof-totp-backup-list" class="row g-1 eemts-tabular small fw-bold"></div>
								</div>

								<div id="eemts-prof-totp-disable-box" style="display:none;" class="p-3 rounded-3 bg-light border mt-2">
									<div class="small fw-semibold text-dark mb-1">Enter your current 4-digit Login PIN to disable 2FA:</div>
									<div class="d-flex gap-2">
										<input type="password" id="eemts-prof-totp-disable-pin" class="form-control form-control-sm eemts-tabular" maxlength="4" inputmode="numeric" placeholder="••••">
										<button type="button" class="btn btn-sm btn-danger fw-semibold flex-shrink-0" id="eemts-prof-totp-disable-confirm-btn">Confirm Disable</button>
									</div>
								</div>
							</div>

							<!-- 4. Workspace & Display Preferences -->
							<div class="eemts-card p-3">
								<div class="fw-bold small text-dark mb-2">Workspace &amp; Display</div>
								<div class="row g-2">
									<div class="col-md-6">
										<label for="eemts-set-landing-scope" class="form-label small fw-semibold mb-1">Default Landing Scope</label>
										<select id="eemts-set-landing-scope" class="form-select form-select-sm">
											<option value="remember">Remember Last Selected Jurisdiction</option>
											<option value="highest">Always Open at Highest Assigned Jurisdiction</option>
										</select>
									</div>
									<div class="col-md-6">
										<label class="form-label small fw-semibold mb-1" id="eemts-set-theme-lbl">Appearance Theme</label>
										<div class="d-flex gap-2" role="group" aria-labelledby="eemts-set-theme-lbl">
											<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold flex-fill" id="eemts-set-theme-light">Light Mode</button>
											<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold flex-fill" id="eemts-set-theme-dark">Dark Mode</button>
										</div>
									</div>
								</div>
							</div>

							<!-- 5. Email Alerts & Offline Sync -->
							<div class="eemts-card p-3">
								<div class="fw-bold small text-dark mb-2">Email Notifications &amp; Offline Sync</div>
								<div class="d-flex flex-column gap-2 mb-2">
									<label class="d-flex align-items-center gap-2 small text-dark" style="cursor:pointer;">
										<input type="checkbox" id="eemts-set-notify-milestones" class="form-check-input mt-0" checked>
										<span>Receive instant Story &amp; Milestone completion alerts</span>
									</label>
									<label class="d-flex align-items-center gap-2 small text-dark" style="cursor:pointer;">
										<input type="checkbox" id="eemts-set-notify-digest" class="form-check-input mt-0" checked>
										<span>Receive Monday Weekly Operational Briefing</span>
									</label>
								</div>
								<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-2 border-top">
									<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="eemts-set-save-prefs-btn">Save Preferences</button>
									<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="eemts-set-sync-now-btn">Sync Offline Queue Now</button>
								</div>
							</div>
						</div>
					</div>
				</div>

				<div class="modal-footer justify-content-between">
					<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold text-danger d-inline-flex align-items-center gap-1" id="prof-report-bug-btn">
						<i data-lucide="bug" class="eemts-icon-xs"></i> Report a Bug
					</button>
					<div class="d-flex gap-2">
						<button type="button" class="btn eemts-btn-outline" data-bs-dismiss="modal">Close</button>
						<button type="button" class="btn eemts-btn-primary fw-semibold px-4" id="prof-save-btn">Save Profile</button>
					</div>
				</div>
			</div>
		</div>
	</div>

	<!-- MODAL 6: NATIONAL DIRECTOR ANNUAL STRATEGIC PLAN -->
	<div class="modal fade" id="eemtsStrategicPlanModal" tabindex="-1" data-bs-backdrop="static" aria-labelledby="sp-modal-title">
		<div class="modal-dialog modal-lg modal-dialog-centered">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<h5 class="modal-title fw-semibold" id="sp-modal-title">Annual Strategic Plan — Planned Training Events</h5>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body">
					<p class="small text-muted mb-3">National Directors are required to enter the intended number of training events for the current year across <strong>all active training programs</strong> in their nation (enter <code>0</code> if a program is not scheduled this year).</p>
					<div class="row g-2 mb-3">
						<div class="col-md-6">
							<label for="sp-modal-nation" class="form-label small fw-bold">Nation *</label>
							<select class="form-select" id="sp-modal-nation" required></select>
						</div>
						<div class="col-md-6">
							<label for="sp-modal-year" class="form-label small fw-bold">Plan Year *</label>
							<input type="number" class="form-control" id="sp-modal-year" min="2024" max="2040" required>
						</div>
					</div>
					<div id="sp-modal-rows" class="d-flex flex-column gap-2" style="max-height:360px;overflow:auto;"></div>
				</div>
				<div class="modal-footer">
					<button type="button" class="btn eemts-btn-outline" data-bs-dismiss="modal">Cancel</button>
					<button type="button" class="btn eemts-btn-primary fw-semibold px-4" id="sp-save-btn">Save Annual Strategic Plan</button>
				</div>
			</div>
		</div>
	</div>

	<!-- MODAL 7: CLEAN STEP-BY-STEP INSTALL EEMTS APP GUIDE -->
	<div class="modal fade" id="eemtsInstallModal" tabindex="-1" aria-hidden="true" aria-labelledby="eemtsInstallModal-title">
		<div class="modal-dialog modal-dialog-centered">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<h5 id="eemtsInstallModal-title" class="modal-title fw-semibold d-flex align-items-center gap-2">
						<i data-lucide="smartphone" class="eemts-icon-sm"></i>
						<span>Install EEMTS App</span>
					</h5>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body bg-white p-4">
					<div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
						<span class="eemts-delta-pill eemts-delta-blue" id="eemts-pwa-device-badge">Detecting device...</span>
						<span class="small text-muted">Full-screen &bull; Fast &bull; Offline ready</span>
					</div>

					<div id="eemts-pwa-native-box" class="mb-3" style="display:none;">
						<button type="button" class="btn eemts-btn-primary w-100 fw-semibold py-2" id="eemts-pwa-trigger-btn">
							<i data-lucide="download" class="eemts-icon-sm"></i> <span>Install EEMTS App Now</span>
						</button>
					</div>

					<div id="eemts-pwa-device-steps"></div>

					<div id="eemts-pwa-copy-wrap" class="mt-3 pt-3 border-top" style="display:none;">
						<button type="button" class="btn eemts-btn-light-blue w-100 fw-semibold" id="eemts-pwa-copy-link-btn">
							<i data-lucide="copy" class="eemts-icon-sm"></i> <span>Copy EEMTS Portal Link</span>
						</button>
					</div>
				</div>
				<div class="modal-footer py-2 px-4">
					<button type="button" class="btn eemts-btn-outline" data-bs-dismiss="modal">Close</button>
				</div>
			</div>
		</div>
	</div>

	<!-- MODAL 8: EEI INTERNAL TERMS, PRIVACY & CHILD SAFEGUARDING POLICY -->
	<div class="modal fade" id="eemtsPolicyModal" tabindex="-1" aria-hidden="true" aria-labelledby="eemtsPolicyModal-title">
		<div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<h5 id="eemtsPolicyModal-title" class="modal-title fw-semibold">Evangelism Explosion International &mdash; Internal Policies</h5>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body">
					<ul class="nav nav-pills mb-3 gap-2" id="eemtsPolicyTabs" role="tablist">
						<li class="nav-item" role="presentation">
							<button class="btn btn-sm eemts-btn-outline active" id="pol-tab-terms" data-bs-toggle="pill" data-bs-target="#pol-pane-terms" type="button" role="tab">Internal Terms of Use</button>
						</li>
						<li class="nav-item" role="presentation">
							<button class="btn btn-sm eemts-btn-outline" id="pol-tab-privacy" data-bs-toggle="pill" data-bs-target="#pol-pane-privacy" type="button" role="tab">Privacy &amp; Storage Notice</button>
						</li>
						<li class="nav-item" role="presentation">
							<button class="btn btn-sm eemts-btn-outline" id="pol-tab-safeguarding" data-bs-toggle="pill" data-bs-target="#pol-pane-safeguarding" type="button" role="tab">Child Safeguarding &amp; Media</button>
						</li>
					</ul>
					<div class="tab-content bg-white p-3 p-md-4 rounded-4 border small" style="line-height:1.65;">
						<div class="tab-pane fade show active" id="pol-pane-terms" role="tabpanel">
							<h6 class="fw-bold eemts-text-blue">1. Strictly Internal Affiliated Use Only</h6>
							<p>The <strong>EE Ministry Tracking System (EEMTS)</strong> is an internal ministry reporting platform operated exclusively for <strong>Evangelism Explosion International (EEI)</strong> and its officially affiliated national, regional, and continental ministries. Public registration is disabled; access is granted solely to verified Evangelism Explosion personnel and ministry partners following manual administrative verification.</p>
							<h6 class="fw-bold eemts-text-blue">2. Account, PIN &amp; Biometric Security</h6>
							<p>Authorized leaders must never share their personal 4-digit Login PIN, Welcome Setup Link, or Authenticator App 2FA codes, nor allow unauthorized individuals to access their session. All login attempts, approvals, and administrative changes are logged for ministry accountability.</p>
							<h6 class="fw-bold eemts-text-blue">3. Responsible Stewardship of Ministry Data</h6>
							<p>Exported CSV reports, contact details, and stories remain the confidential property of Evangelism Explosion International and may only be used to advance the Gospel, steward ministry resources, and support local churches.</p>
						</div>
						<div class="tab-pane fade" id="pol-pane-privacy" role="tabpanel">
							<h6 class="fw-bold eemts-text-blue">1. Data Controller &amp; Information Collected</h6>
							<p>Evangelism Explosion International (Arden, NC) acts as Data Controller for EEMTS. We collect only the information required to verify leader identity and steward global training impact: leader profile details (name, email, nation, role, optional phone and photo), workshop and church implementation reports, field stories, and security/performance telemetry.</p>
							<h6 class="fw-bold eemts-text-blue">2. Strictly Necessary Cookies &amp; Offline Storage</h6>
							<p>EEMTS uses <strong>zero advertising or third-party tracking cookies</strong>. It uses only strictly necessary storage: a 30-minute sliding inactivity HTTP-only session cookie (<code>eemts_auth_token</code>), <code>localStorage</code> for language and offline dashboard caching, and IndexedDB to queue field submissions in low-connectivity regions.</p>
							<h6 class="fw-bold eemts-text-blue">3. External Sub-Processors &amp; Data Rights</h6>
							<p>Where enabled by your Administrator, EEMTS transmits data strictly to deliver core features via authenticated SMTP (Welcome Setup, PIN Reset, and Ministry Alerts), Google Gemini / Translation API (language translation), and Google Drive (secondary story backup). To request access, correction, or erasure of your personal profile, contact <strong>communications@eeworks.org</strong> or your System Administrator.</p>
						</div>
						<div class="tab-pane fade" id="pol-pane-safeguarding" role="tabpanel">
							<h6 class="fw-bold eemts-text-blue">1. Child &amp; Youth Protection (Hope for Kids, Kids EE, EE4G)</h6>
							<p>Before uploading any identifiable photograph, video, or story featuring children or minors, authorized leaders must confirm that verifiable <strong>parental or legal guardian consent</strong> has been obtained in compliance with local child-protection laws and EEI safeguarding standards.</p>
							<h6 class="fw-bold eemts-text-blue">2. Sensitive &amp; Restricted-Access Nations</h6>
							<p>To protect believers serving in restricted-access regions, use <strong>first names or initials only</strong>, avoid publishing recognizable church landmarks or street addresses in story captions, and confirm that uploaded photos do not compromise the safety of trainers, pastors, or new believers.</p>
						</div>
					</div>
				</div>
				<div class="modal-footer py-2">
					<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" data-bs-dismiss="modal">Close</button>
				</div>
			</div>
		</div>
	</div>

	<!-- MODAL 9: 30-MINUTE INACTIVITY SESSION CONTINUATION PROMPT (Light-First EEI Executive Card) -->
	<div class="modal fade" id="eemtsSessionModal" data-bs-backdrop="static" data-bs-keyboard="false" tabindex="-1" aria-hidden="true" role="alertdialog" aria-labelledby="eemts-session-title" aria-describedby="eemts-session-desc">
		<div class="modal-dialog modal-dialog-centered" style="max-width:410px;">
			<div class="modal-content eemts-session-card border-0">
				<div class="modal-body p-4 text-center">
					<div class="eemts-session-icon-wrap mx-auto mb-3" aria-hidden="true">
						<i data-lucide="clock" class="eemts-icon-md"></i>
					</div>
					<div class="eemts-session-eyebrow mb-1">30 Minutes Inactive</div>
					<h5 class="eemts-session-title mb-2" id="eemts-session-title">Still working in EEMTS?</h5>
					<p class="eemts-session-desc mb-3" id="eemts-session-desc">
						For ministry data security, you will be signed out in
						<strong class="eemts-text-blue" id="eemts-idle-countdown">60</strong> seconds unless you continue.
					</p>
					<div class="eemts-session-progress mb-4" aria-hidden="true">
						<div class="eemts-session-progress-fill" id="eemts-idle-progress-fill" style="width:100%;"></div>
					</div>
					<div class="d-flex align-items-center justify-content-center gap-2">
						<button type="button" class="btn eemts-btn-outline fw-semibold flex-fill" id="eemts-idle-signout-btn">Sign Out</button>
						<button type="button" class="btn eemts-btn-primary fw-semibold flex-fill" id="eemts-idle-continue-btn">Continue Session</button>
					</div>
				</div>
			</div>
		</div>
	</div>

	<!-- STICKY MOBILE BOTTOM NAVIGATION BAR (<= 768px) -->
	<nav id="eemts-mobile-bottom-nav" class="eemts-mobile-bottom-nav d-md-none"<?php echo $server_authed ? '' : ' style="display:none;"'; ?> aria-label="Mobile Navigation">
		<button type="button" class="eemts-mbn-item active" data-tab-target="tab-btn-analytics">
			<i data-lucide="layout-dashboard" class="eemts-icon-sm"></i><span>Dashboard</span>
		</button>
		<button type="button" class="eemts-mbn-item" data-tab-target="tab-btn-workshops">
			<i data-lucide="presentation" class="eemts-icon-sm"></i><span>Workshops</span>
		</button>
		<button type="button" class="eemts-mbn-item eemts-mbn-quick" id="mbn-btn-quick" data-bs-toggle="offcanvas" data-bs-target="#eemtsMobileQuickSheet" aria-controls="eemtsMobileQuickSheet" aria-haspopup="dialog" aria-label="New record or request" style="display:none;">
			<span class="eemts-mbn-quick-disc" aria-hidden="true"><i data-lucide="plus" class="eemts-icon-sm"></i></span><span data-i18n="New">New</span>
		</button>
		<button type="button" class="eemts-mbn-item" data-tab-target="tab-btn-implementations">
			<i data-lucide="building-2" class="eemts-icon-sm"></i><span>Impl.</span>
		</button>
		<button type="button" class="eemts-mbn-item eemts-mbn-more" id="mbn-btn-more" data-bs-toggle="offcanvas" data-bs-target="#eemtsMobileMoreSheet" aria-controls="eemtsMobileMoreSheet" aria-haspopup="dialog">
			<i data-lucide="layout-grid" class="eemts-icon-sm"></i><span data-i18n="More">More</span>
			<span class="eemts-mbn-badge eemts-tabular" id="mbn-more-badge" style="display:none;"></span>
		</button>
	</nav>

	<!-- Mobile "More" sheet: the tabs that do not fit in the bottom bar (state.js syncMobileNav) -->
	<div class="offcanvas offcanvas-bottom eemts-mbn-sheet d-md-none" tabindex="-1" id="eemtsMobileMoreSheet" aria-labelledby="eemtsMobileMoreSheet-title">
		<div class="offcanvas-header">
			<h5 class="offcanvas-title eemts-card-title mb-0" id="eemtsMobileMoreSheet-title">More</h5>
			<button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Close"></button>
		</div>
		<div class="offcanvas-body pt-0">
			<div class="eemts-mbn-sheet-list">
				<button type="button" class="eemts-mbn-sheet-item" data-tab-target="tab-btn-calendar">
					<i data-lucide="calendar" class="eemts-icon-sm"></i><span data-i18n="Calendar">Calendar</span>
				</button>
				<button type="button" class="eemts-mbn-sheet-item" data-tab-target="tab-btn-restocks">
					<i data-lucide="compass" class="eemts-icon-sm"></i><span id="eemts-mbn-governance-label">Nation</span>
					<span class="eemts-mbn-badge eemts-tabular ms-auto" id="mbn-badge-restocks" style="display:none;"></span>
				</button>
				<button type="button" class="eemts-mbn-sheet-item" data-tab-target="tab-btn-stories">
					<i data-lucide="book-open" class="eemts-icon-sm"></i><span data-i18n="Stories">Stories</span>
				</button>
				<button type="button" class="eemts-mbn-sheet-item" id="mbn-btn-admin" data-tab-target="tab-btn-admin" style="display:none;">
					<i data-lucide="shield-check" class="eemts-icon-sm"></i><span data-i18n="Admin">Admin</span>
				</button>
			</div>
		</div>
	</div>

	<!-- Mobile "+" sheet: the same create actions as the hero New Record menu and the Nation tab, for roles that have them -->
	<div class="offcanvas offcanvas-bottom eemts-mbn-sheet d-md-none" tabindex="-1" id="eemtsMobileQuickSheet" aria-labelledby="eemtsMobileQuickSheet-title">
		<div class="offcanvas-header">
			<h5 class="offcanvas-title eemts-card-title mb-0" id="eemtsMobileQuickSheet-title">Create</h5>
			<button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Close"></button>
		</div>
		<div class="offcanvas-body pt-0">
			<div class="eemts-mbn-sheet-list">
				<button type="button" class="eemts-mbn-sheet-item" data-proxy-click="btn-hero-add-ws">
					<i data-lucide="calendar-plus" class="eemts-icon-sm"></i><span data-i18n="Add Workshop">Add Workshop</span>
				</button>
				<button type="button" class="eemts-mbn-sheet-item" data-proxy-click="btn-hero-add-impl">
					<i data-lucide="church" class="eemts-icon-sm"></i><span data-i18n="Add Implementation">Add Implementation</span>
				</button>
				<button type="button" class="eemts-mbn-sheet-item" data-proxy-click="btn-open-restock-tab">
					<i data-lucide="package-plus" class="eemts-icon-sm"></i><span>Request HFK Restock</span>
				</button>
				<button type="button" class="eemts-mbn-sheet-item" data-proxy-click="btn-tab-add-books">
					<i data-lucide="book-plus" class="eemts-icon-sm"></i><span>Add Books to Inventory</span>
				</button>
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

	<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/js/bootstrap.bundle.min.js" integrity="sha384-C6RzsynM9kWDrMNeT87bh95OGNyZPhcTNXj1NW7RuBCsyN/o0jlpcV8Qyq46cDfL" crossorigin="anonymous"></script>
	<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js" integrity="sha384-9nhczxUqK87bcKHh20fSQcTGD4qq5GhayNYSYWqwBkINBhOfQLg/P5HG5lF1urn4" crossorigin="anonymous"></script>
	<script src="https://unpkg.com/lucide@0.469.0/dist/umd/lucide.min.js" integrity="sha384-hJnF5AwidE18GSWTAGHv3ByzzvfNZ1Tcx5y1UUV3WkauuMCEzBJBMSwSt/PUPXnM" crossorigin="anonymous"></script>
	<script src="<?php echo esc_url( EEMTS_PLUGIN_URL . 'assets/js/ui.min.js?ver=' . EEMTS_VERSION ); ?>"></script>
	<script src="<?php echo esc_url( EEMTS_PLUGIN_URL . 'assets/js/i18n.min.js?ver=' . EEMTS_VERSION ); ?>"></script>
	<script src="<?php echo esc_url( EEMTS_PLUGIN_URL . 'assets/js/identity-wall.min.js?ver=' . EEMTS_VERSION ); ?>"></script>
	<script src="<?php echo esc_url( EEMTS_PLUGIN_URL . 'assets/js/offline-queue.min.js?ver=' . EEMTS_VERSION ); ?>"></script>
	<script src="<?php echo esc_url( EEMTS_PLUGIN_URL . 'assets/js/story-coach.min.js?ver=' . EEMTS_VERSION ); ?>"></script>
	<!-- Governance Status & Registration Modal (Multiplying Status + Gov Registration Only) -->
<div class="modal fade" id="eemtsGovProfileModal" tabindex="-1" aria-hidden="true" aria-labelledby="gov-modal-title">
	<div class="modal-dialog modal-lg modal-dialog-centered">
		<div class="modal-content">
			<div class="modal-header border-bottom">
				<div>
					<h5 class="modal-title fw-semibold mb-0" id="gov-modal-title">Edit Nation Status &amp; Registration</h5>
				</div>
				<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
			</div>
			<form id="eemts-gov-profile-form">
				<div class="modal-body">
					<div class="row g-3">
						<div class="col-md-4 gov-nation-only">
							<label for="gov-ee-started" class="form-label small fw-semibold">Year EE Started</label>
							<input type="number" class="form-control eemts-studio-input" id="gov-ee-started" min="1962" max="2035" placeholder="e.g., 1988">
						</div>
						<div class="col-md-4 gov-nation-only">
							<label for="gov-mult-status" class="form-label small fw-semibold">Multiplying Status</label>
							<select class="form-select eemts-studio-select" id="gov-mult-status">
								<option value="Associate Nation">Associate Nation</option>
								<option value="Guardian Nation">Guardian Nation</option>
								<option value="Emerging Nation">Emerging Nation</option>
								<option value="Growing Nation">Growing Nation</option>
								<option value="Multiplying Nation">Multiplying Nation</option>
							</select>
						</div>
						<div class="col-md-4 gov-nation-only">
							<label for="gov-mult-year" class="form-label small fw-semibold">Year Status Achieved</label>
							<input type="number" class="form-control eemts-studio-input" id="gov-mult-year" min="1962" max="2035" placeholder="e.g., 2018">
						</div>
						<div class="col-md-4 gov-nation-only">
							<label for="gov-reg-status" class="form-label small fw-semibold">Government Registration</label>
							<select class="form-select eemts-studio-select" id="gov-reg-status">
								<option value="Registered NGO / FBO">Registered NGO / FBO</option>
								<option value="Registered Trust / Society">Registered Trust / Society</option>
								<option value="In Progress">In Progress</option>
								<option value="Church-Hosted">Church-Hosted</option>
							</select>
						</div>
						<div class="col-md-4 gov-nation-only">
							<label for="gov-reg-year" class="form-label small fw-semibold">Registration Year</label>
							<input type="number" class="form-control eemts-studio-input" id="gov-reg-year" min="1962" max="2035" placeholder="e.g., 2004">
						</div>
						<div class="col-md-4 gov-nation-only">
							<label for="gov-reg-number" class="form-label small fw-semibold">Registration Ref.</label>
							<input type="text" class="form-control eemts-studio-input" id="gov-reg-number" placeholder="e.g., NGO-2004-812">
						</div>
					</div>
				</div>
				<div class="modal-footer border-top">
					<button type="button" class="btn btn-sm eemts-btn-outline" data-bs-dismiss="modal">Cancel</button>
					<button type="submit" class="btn btn-sm eemts-btn-primary">Save Changes</button>
				</div>
			</form>
		</div>
	</div>
</div>

<!-- National Director Profile Modal (Reveals ND Photo & Profile Details) -->
<div class="modal fade" id="eemtsNatDirectorModal" tabindex="-1" aria-hidden="true" aria-labelledby="eemtsNatDirectorModal-title">
	<div class="modal-dialog modal-dialog-centered">
		<div class="modal-content">
			<div class="modal-header border-bottom">
				<div>
					<h5 id="eemtsNatDirectorModal-title" class="modal-title fw-semibold mb-0">National Director Profile</h5>
				</div>
				<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
			</div>
			<div class="modal-body" id="eemts-nd-profile-body"></div>
			<div class="modal-footer border-top">
				<button type="button" class="btn btn-sm eemts-btn-outline" data-bs-dismiss="modal">Close</button>
			</div>
		</div>
	</div>
</div>

<!-- National Team Add/Edit Modal (Name, Role, Phone Number, Year Joined, Area of Expertise, Current/Left Status) -->
<div class="modal fade" id="eemtsGovTeamModal" tabindex="-1" aria-hidden="true" aria-labelledby="gov-team-modal-title">
	<div class="modal-dialog modal-dialog-centered">
		<div class="modal-content">
			<div class="modal-header border-bottom">
				<div>
					<h5 class="modal-title fw-semibold mb-0" id="gov-team-modal-title">Add Board Member</h5>
				</div>
				<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
			</div>
			<form id="eemts-gov-team-form">
				<input type="hidden" id="gov-team-id" value="">
				<div class="modal-body">
					<div class="row g-3">
						<div class="col-md-6">
							<label for="gov-team-group" class="form-label small fw-semibold">Team Group *</label>
							<select class="form-select eemts-studio-select" id="gov-team-group">
								<option value="board">National Board</option>
								<option value="staff">National Staff</option>
							</select>
						</div>
						<div class="col-md-6">
							<label for="gov-team-status" class="form-label small fw-semibold">Status *</label>
							<select class="form-select eemts-studio-select" id="gov-team-status">
								<option value="Current">Current</option>
								<option value="Left">Left</option>
							</select>
						</div>
						<div class="col-12">
							<label for="gov-team-name" class="form-label small fw-semibold">Name *</label>
							<input type="text" class="form-control eemts-studio-input" id="gov-team-name" placeholder="Full name" required>
						</div>
						<div class="col-md-6">
							<label for="gov-team-role" class="form-label small fw-semibold">Role *</label>
							<input type="text" class="form-control eemts-studio-input" id="gov-team-role" placeholder="e.g., Board Chair, National Trainer" required>
						</div>
						<div class="col-md-6">
							<label for="gov-team-phone" class="form-label small fw-semibold">Phone Number</label>
							<input type="text" class="form-control eemts-studio-input" id="gov-team-phone" placeholder="e.g., +256 700 000 000">
						</div>
						<div class="col-md-6">
							<label for="gov-team-year" class="form-label small fw-semibold">Year Joined</label>
							<input type="number" class="form-control eemts-studio-input" id="gov-team-year" min="1962" max="2035" placeholder="e.g., 2019">
						</div>
						<div class="col-md-6" id="gov-team-year-left-wrap" style="display:none;">
							<label for="gov-team-year-left" class="form-label small fw-semibold">Year Left</label>
							<input type="number" class="form-control eemts-studio-input" id="gov-team-year-left" min="1962" max="2035" placeholder="e.g., 2025">
						</div>
						<div class="col-12">
							<label for="gov-team-expertise" class="form-label small fw-semibold">Area of Expertise</label>
							<input type="text" class="form-control eemts-studio-input" id="gov-team-expertise" placeholder="e.g., Evangelism Training, Youth Ministry, Finance">
						</div>
					</div>
				</div>
				<div class="modal-footer border-top">
					<button type="button" class="btn btn-sm eemts-btn-outline" data-bs-dismiss="modal">Cancel</button>
					<button type="submit" class="btn btn-sm eemts-btn-primary">Save Record</button>
				</div>
			</form>
		</div>
	</div>
</div>

<!-- Team Member Record Inspector Modal -->
<div class="modal fade" id="eemtsGovMemberDetailModal" tabindex="-1" aria-hidden="true" aria-labelledby="gov-detail-name">
	<div class="modal-dialog modal-dialog-centered">
		<div class="modal-content">
			<div class="modal-header border-bottom">
				<div>
					<div class="eemts-section-eyebrow" id="gov-detail-category"></div>
					<h5 class="modal-title fw-semibold mb-0" id="gov-detail-name">Member Record</h5>
				</div>
				<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
			</div>
			<div class="modal-body" id="gov-detail-body"></div>
			<div class="modal-footer border-top justify-content-between" id="gov-detail-footer"></div>
		</div>
	</div>
</div>

<!-- Pin Upcoming Event Modal -->
<div class="modal fade" id="eemtsGovPinEventModal" tabindex="-1" aria-hidden="true" aria-labelledby="eemtsGovPinEventModal-title">
	<div class="modal-dialog modal-dialog-centered">
		<div class="modal-content">
			<div class="modal-header border-bottom">
				<h5 id="eemtsGovPinEventModal-title" class="modal-title fw-semibold">Pin Upcoming Event</h5>
				<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
			</div>
			<form id="eemts-gov-pin-form">
				<div class="modal-body">
					<div class="row g-3">
						<div class="col-12">
							<label for="gov-pin-title" class="form-label small fw-semibold">Event Title *</label>
							<input type="text" class="form-control eemts-studio-input" id="gov-pin-title" required>
						</div>
						<div class="col-md-6">
							<label for="gov-pin-start" class="form-label small fw-semibold">Start Date *</label>
							<input type="date" class="form-control eemts-studio-input" id="gov-pin-start" required>
						</div>
						<div class="col-md-6">
							<label for="gov-pin-end" class="form-label small fw-semibold">End Date</label>
							<input type="date" class="form-control eemts-studio-input" id="gov-pin-end">
						</div>
						<div class="col-md-6">
							<label for="gov-pin-location" class="form-label small fw-semibold">Venue / City</label>
							<input type="text" class="form-control eemts-studio-input" id="gov-pin-location">
						</div>
						<div class="col-md-6">
							<label for="gov-pin-program" class="form-label small fw-semibold">Training Program</label>
							<input type="text" class="form-control eemts-studio-input" id="gov-pin-program" value="Hope for Kids">
						</div>
					</div>
				</div>
				<div class="modal-footer border-top">
					<button type="button" class="btn btn-sm eemts-btn-outline" data-bs-dismiss="modal">Cancel</button>
					<button type="submit" class="btn btn-sm eemts-btn-primary">Pin to Schedule</button>
				</div>
			</form>
		</div>
	</div>
</div>

<!-- Upcoming Event Details Modal -->
<div class="modal fade" id="eemtsGovEventDetailModal" tabindex="-1" aria-hidden="true" aria-labelledby="gov-ev-detail-title">
	<div class="modal-dialog modal-dialog-centered">
		<div class="modal-content">
			<div class="modal-header border-bottom">
				<div>
					<div class="eemts-section-eyebrow" id="gov-ev-detail-eyebrow"></div>
					<h5 class="modal-title fw-semibold mb-0" id="gov-ev-detail-title">Event Details</h5>
				</div>
				<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
			</div>
			<div class="modal-body" id="gov-ev-detail-body"></div>
			<div class="modal-footer border-top">
				<button type="button" class="btn btn-sm eemts-btn-outline" data-bs-dismiss="modal">Close</button>
			</div>
		</div>
	</div>
</div>

<!-- Offline Items Refused by the Server (opened from the sync bar; filled by offline-queue.js) -->
<div class="modal fade" id="eemtsOfflineReviewModal" tabindex="-1" aria-hidden="true" aria-labelledby="eemtsOfflineReviewModal-title">
	<div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
		<div class="modal-content">
			<div class="modal-header border-bottom">
				<h5 id="eemtsOfflineReviewModal-title" class="modal-title fw-semibold mb-0">Offline Items to Review</h5>
				<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
			</div>
			<div class="modal-body">
				<p class="eemts-card-sub mb-3">You saved these while offline, but the server did not accept them, so they are not in the portal yet. They stay on this device until you act: download a copy to re-enter the details, try again once the problem is fixed, or discard them. Signing out clears them from this device.</p>
				<div id="eemts-offline-review-list"></div>
			</div>
		</div>
	</div>
</div>

<!-- Role-Gated Hope for Kids Restock Approvals Modal (Nation Page) -->
<div class="modal fade" id="eemtsHfkApprovalsModal" tabindex="-1" aria-hidden="true" aria-labelledby="eemtsHfkApprovalsModal-title">
	<div class="modal-dialog modal-lg modal-dialog-centered">
		<div class="modal-content">
			<div class="modal-header border-bottom">
				<div>
					<h5 id="eemtsHfkApprovalsModal-title" class="modal-title fw-semibold mb-0">Hope for Kids Restock Approvals</h5>
				</div>
				<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
			</div>
			<div class="modal-body" id="eemts-hfk-approvals-modal-body">
				<div class="eemts-card-sub mb-3">Hope for Kids restock requests for this nation:</div>
				<div id="eemts-hfk-modal-list"></div>
			</div>
		</div>
	</div>
</div>

<!-- Report a Bug Modal (Launched from My Profile) -->
<div class="modal fade" id="eemtsBugReportModal" tabindex="-1" aria-hidden="true" aria-labelledby="eemtsBugReportModal-title">
	<div class="modal-dialog modal-dialog-centered">
		<div class="modal-content eemts-modal-content">
			<div class="modal-header">
				<div>
					<h5 id="eemtsBugReportModal-title" class="modal-title fw-semibold mb-0">Report a Bug</h5>
				</div>
				<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
			</div>
			<form id="eemtsBugReportForm">
				<div class="modal-body">
					<div class="row g-3">
						<div class="col-md-7">
							<label for="bug-area" class="form-label">Affected Area *</label>
							<select class="form-select" id="bug-area">
								<option value="Dashboard & Analytics">Dashboard &amp; Analytics</option>
								<option value="Workshops">Workshops</option>
								<option value="Implementations">Implementations</option>
								<option value="Nation / Region / Continent Page">Nation / Region / Continent Page</option>
								<option value="National Stock & Restock">National Stock &amp; Restock</option>
								<option value="EE Story Studio">EE Story Studio</option>
								<option value="Translation / Language">Translation / Language</option>
								<option value="My Profile / Login">My Profile / Login</option>
								<option value="Other">Other</option>
							</select>
						</div>
						<div class="col-md-5">
							<label for="bug-severity" class="form-label">Severity *</label>
							<select class="form-select" id="bug-severity">
								<option value="Low">Low — Minor UI issue</option>
								<option value="Medium" selected>Medium — Feature impaired</option>
								<option value="High">High — Blocking workflow</option>
							</select>
						</div>
						<div class="col-12">
							<label for="bug-description" class="form-label">Describe what happened *</label>
							<textarea class="form-control" id="bug-description" rows="4" placeholder="Explain what you were doing, what happened, and what you expected..." required></textarea>
						</div>
						<div class="col-12">
							<div class="eemts-soft-badge eemts-tabular" id="bug-env-badge">System diagnostics attached automatically</div>
						</div>
					</div>
				</div>
				<div class="modal-footer">
					<button type="button" class="btn eemts-btn-outline" data-bs-dismiss="modal">Cancel</button>
					<button type="submit" class="btn eemts-btn-primary fw-semibold" id="bug-submit-btn">Submit Bug Report</button>
				</div>
			</form>
		</div>
	</div>
</div>

<!-- Calendar Day & Event Inspector Modal -->
<div class="modal fade" id="eemtsCalendarEventModal" tabindex="-1" aria-hidden="true" aria-labelledby="eemts-cal-modal-title">
	<div class="modal-dialog modal-dialog-centered">
		<div class="modal-content eemts-modal-content">
			<div class="modal-header">
				<div>
					<div class="eemts-section-eyebrow mb-1" id="eemts-cal-modal-eyebrow"></div>
					<h5 class="modal-title fw-semibold mb-0" id="eemts-cal-modal-title">Event Details</h5>
				</div>
				<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
			</div>
			<div class="modal-body" id="eemts-cal-modal-body"></div>
			<div class="modal-footer justify-content-between" id="eemts-cal-modal-footer">
				<button type="button" class="btn btn-sm eemts-btn-outline" data-bs-dismiss="modal">Close</button>
			</div>
		</div>
	</div>
</div>

<!-- Command Search Modal (Ctrl/Cmd + K) -->
<div class="modal fade" id="eemtsCommandSearchModal" tabindex="-1" aria-hidden="true" aria-label="Search EEMTS">
	<div class="modal-dialog modal-dialog-centered">
		<div class="modal-content eemts-modal-content">
			<div class="modal-header py-3 px-3 px-md-4 gap-2">
				<div class="eemts-cmd-search-box flex-grow-1">
					<i data-lucide="search" class="eemts-icon-sm eemts-text-blue flex-shrink-0"></i>
					<input type="text" class="eemts-cmd-search-field" id="eemts-cmd-search-input" aria-label="Search nations, regions, workshops, implementations or programs" role="combobox" aria-autocomplete="list" aria-controls="eemts-cmd-search-results" aria-expanded="false" placeholder="Search nations, regions, workshops, implementations, or programs..." autocomplete="off" spellcheck="false">
					<button type="button" class="eemts-cmd-clear-btn" id="eemts-cmd-search-clear" style="display:none;" title="Clear search" aria-label="Clear search">
						<i data-lucide="x" class="eemts-icon-xs"></i>
					</button>
				</div>
				<button type="button" class="btn-close flex-shrink-0 ms-1" data-bs-dismiss="modal" aria-label="Close"></button>
			</div>
			<div class="modal-body p-2 p-md-3" id="eemts-cmd-search-results" role="listbox" aria-label="Search results" style="max-height:360px;overflow-y:auto;"></div>
			<div id="eemts-cmd-search-status" class="visually-hidden" role="status" aria-live="polite"></div>
		</div>
	</div>
</div>

<!-- Slide-Over Record Detail & Approval Drawer -->
<div class="offcanvas offcanvas-end eemts-record-drawer" tabindex="-1" id="eemtsRecordDetailDrawer" aria-labelledby="eemtsRecordDrawerTitle">
	<div class="offcanvas-header border-bottom py-3 px-4">
		<div class="d-flex align-items-center gap-2 min-w-0">
			<button type="button" class="btn btn-sm eemts-btn-outline px-2 py-1 flex-shrink-0" id="eemtsRecordDrawerBackBtn" style="display:none;" title="Back to previous layer" aria-label="Back to previous layer">
				<i data-lucide="arrow-left" class="eemts-icon-xs"></i>
			</button>
			<div class="min-w-0">
				<div class="eemts-section-eyebrow mb-1" id="eemtsRecordDrawerEyebrow"></div>
			<h5 class="offcanvas-title eemts-card-title mb-0 text-truncate" id="eemtsRecordDrawerTitle">Record Details</h5>
			</div>
		</div>
		<button type="button" class="btn-close flex-shrink-0" data-bs-dismiss="offcanvas" aria-label="Close"></button>
	</div>
	<div class="offcanvas-body p-4" id="eemtsRecordDrawerBody"></div>
	<div class="offcanvas-footer border-top p-3 px-4 d-flex justify-content-between align-items-center gap-2 bg-light" id="eemtsRecordDrawerFooter"></div>
</div>

<script src="<?php echo esc_url( EEMTS_PLUGIN_URL . 'assets/js/stories.min.js?ver=' . EEMTS_VERSION ); ?>"></script>
	<script src="<?php echo esc_url( EEMTS_PLUGIN_URL . 'assets/js/governance-hub.min.js?ver=' . EEMTS_VERSION ); ?>"></script>
	<script src="<?php echo esc_url( EEMTS_PLUGIN_URL . 'assets/js/calendar-hub.min.js?ver=' . EEMTS_VERSION ); ?>"></script>
	<script src="<?php echo esc_url( EEMTS_PLUGIN_URL . 'assets/js/analytics.min.js?ver=' . EEMTS_VERSION ); ?>"></script>
	<script src="<?php echo esc_url( EEMTS_PLUGIN_URL . 'assets/js/modals.min.js?ver=' . EEMTS_VERSION ); ?>"></script>
	<script src="<?php echo esc_url( EEMTS_PLUGIN_URL . 'assets/js/state.min.js?ver=' . EEMTS_VERSION ); ?>"></script>
	<?php echo \EEMTS\Frontend\ReactScreens::script_tag(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- built with esc_url(); must follow state.min.js. ?>
	<!-- 360° LOCAL CHURCH MINISTRY PROFILE MODAL (Phase 1 & 2 Deep Hierarchy) -->
	<div class="modal fade" id="eemtsChurchProfileModal" tabindex="-1" aria-hidden="true" aria-labelledby="eemts-cp-title">
		<div class="modal-dialog modal-lg modal-dialog-scrollable">
			<div class="modal-content eemts-modal-content">
				<div class="modal-header">
					<div>
						<h5 class="modal-title fw-semibold" id="eemts-cp-title">Church Profile</h5>
					</div>
					<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
				</div>
				<div class="modal-body" id="eemts-cp-body">
					<div class="text-center py-4 text-muted small">Loading church profile...</div>
				</div>
				<div class="modal-footer">
					<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" data-bs-dismiss="modal">Close</button>
				</div>
			</div>
		</div>
	</div>

</body>
</html>
