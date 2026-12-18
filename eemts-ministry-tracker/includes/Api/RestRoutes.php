<?php
namespace EEMTS\Api;

use EEMTS\Api\Controllers\AdminApiController;
use EEMTS\Api\Controllers\AuthController;
use EEMTS\Api\Controllers\GisController;
use EEMTS\Api\Controllers\ProfileController;
use EEMTS\Api\Controllers\ScaleReadController;
use EEMTS\Api\Controllers\StoryExportController;
use EEMTS\Api\Controllers\TelemetrySupportController;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Auth\UserManager;
use EEMTS\CustomFields\CustomFieldRegistry;
use EEMTS\Database\CodeGenerator;
use EEMTS\Database\RollupEngine;
use EEMTS\Geography\JurisdictionManager;
use EEMTS\Geography\WorldNations;
use EEMTS\I18n\Translator;
use EEMTS\Logging\SystemLogger;
use EEMTS\Mail\EmailTemplate;
use EEMTS\Mail\SmtpMailer;
use EEMTS\Notifications\PushNotificationService;
use EEMTS\Pwa\PwaHandler;
use EEMTS\Quality\DataQualityEngine;
use EEMTS\Storage\LocalMediaStore;
use EEMTS\Stories\StandaloneStories;
use EEMTS\Stories\StoryComments;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class RestRoutes {

	public const NAMESPACE            = 'eemts/v1';
	public const SCALE_MODE_THRESHOLD = 5000;
	public const SCALE_MODE_OPTION    = 'eemts_scale_mode_enabled';

	/**
	 * Routes exempt from the CSRF header check: pre-authentication endpoints (they never act on
	 * an existing session) and fire-and-forget telemetry/log beacons (navigator.sendBeacon cannot
	 * set headers; these only append diagnostics).
	 */
	private const CSRF_EXEMPT_ROUTES = [
		'/eemts/v1/auth/login/initiate',
		'/eemts/v1/auth/pin/verify',
		'/eemts/v1/auth/pin/forgot',
		'/eemts/v1/auth/pin/reset-complete',
		'/eemts/v1/auth/passkey/challenge',
		'/eemts/v1/auth/passkey/verify',
		'/eemts/v1/auth/totp/verify',
		'/eemts/v1/auth/first-setup/verify',
		'/eemts/v1/auth/google',
		'/eemts/v1/auth/otp/request',
		'/eemts/v1/auth/otp/verify',
		'/eemts/v1/telemetry/track',
		'/eemts/v1/telemetry/batch',
		'/eemts/v1/logs/client',
	];

	/**
	 * Routes a session that still has to enrol its required second factor may call (6.9.5):
	 * the public sign-in steps and beacons above, plus enrolling the Authenticator App, keeping the
	 * session alive, signing out and the bootstrap (which reports such a session as signed out).
	 */
	private const MFA_ENROLMENT_ROUTES = [
		'/eemts/v1/bootstrap',
		'/eemts/v1/auth/totp/setup',
		'/eemts/v1/auth/totp/enable',
		'/eemts/v1/auth/heartbeat',
		'/eemts/v1/auth/logout',
	];

	public static function init(): void {
		add_filter( 'rest_authentication_errors', [ __CLASS__, 'allow_otp_session_rest_auth' ], 120 );
		add_filter( 'rest_pre_dispatch', [ __CLASS__, 'unpack_multipart_payload' ], 4, 3 );
		add_filter( 'rest_pre_dispatch', [ __CLASS__, 'enforce_csrf' ], 5, 3 );
		add_filter( 'rest_pre_dispatch', [ __CLASS__, 'enforce_mfa_enrolment' ], 6, 3 );
		add_filter( 'rest_pre_dispatch', [ __CLASS__, 'enforce_user_rate_limits' ], 7, 3 );
		add_filter( 'rest_post_dispatch', [ __CLASS__, 'bump_data_version_after_write' ], 20, 3 );
		add_action( 'rest_api_init', [ __CLASS__, 'register_routes' ] );
	}

	/**
	 * Rejects cookie-authenticated state-changing EEMTS requests that lack the per-session
	 * X-EEMTS-CSRF token (SameSite=Lax alone does not stop same-site sibling-subdomain CSRF).
	 *
	 * @param mixed            $result
	 * @param \WP_REST_Server  $server
	 * @param \WP_REST_Request $request
	 * @return mixed
	 */
	public static function enforce_csrf( $result, $server, $request ) {
		if ( null !== $result || ! ( $request instanceof \WP_REST_Request ) ) {
			return $result;
		}
		$route = (string) $request->get_route();
		if ( strpos( $route, '/eemts/v1/' ) !== 0 || in_array( $route, self::CSRF_EXEMPT_ROUTES, true ) ) {
			return $result;
		}
		if ( SessionManager::request_passes_csrf( $request ) ) {
			return $result;
		}
		return new \WP_Error(
			'eemts_csrf_invalid',
			'Your session security token is missing or expired. Please refresh the page and try again.',
			[ 'status' => 403 ]
		);
	}

	/**
	 * SECURITY (6.9.5): an account whose role requires 2FA but signed in with its PIN alone gets a
	 * session that can only set up the Authenticator App (see SessionManager::issue_session_for_email).
	 * Every other EEMTS route refuses it until enrolment finishes.
	 *
	 * @param mixed            $result
	 * @param \WP_REST_Server  $server
	 * @param \WP_REST_Request $request
	 * @return mixed
	 */
	public static function enforce_mfa_enrolment( $result, $server, $request ) {
		if ( null !== $result || ! ( $request instanceof \WP_REST_Request ) ) {
			return $result;
		}
		$route = (string) $request->get_route();
		if ( '/eemts/v1/stories/export' === $route ) {
			return $result;
		}
		if ( ! self::route_blocked_while_mfa_pending( $route ) ) {
			return $result;
		}
		if ( ! SessionManager::current_session_mfa_pending() ) {
			return $result;
		}
		return new \WP_Error(
			'eemts_mfa_enrolment_required',
			'Your role requires two-step verification. Finish setting up your Authenticator App to continue.',
			[ 'status' => 403 ]
		);
	}

	/**
	 * 6.9.6 (P2-2): per-user limits for expensive or abusable signed-in routes.
	 * Each rule: [method, route regex, max requests, window seconds]. The first
	 * matching rule wins; the last rule is the generic write ceiling.
	 */
	public const USER_RATE_LIMITS = [
		'translate'            => [ 'POST', '#^/eemts/v1/translate$#', 120, 600 ],
		'story_save'           => [ 'POST', '#^/eemts/v1/stories/(workshop|implementation)/[A-Za-z0-9\-_]+$#', 60, 3600 ],
		'drive_sync'           => [ 'POST', '#^/eemts/v1/stories/(workshop|implementation)/[A-Za-z0-9\-_]+/sync-drive$#', 20, 3600 ],
		'drive_all'            => [ 'POST', '#^/eemts/v1/stories/sync-all-drive$#', 3, 3600 ],
		'story_comment'        => [ 'POST', '#^/eemts/v1/stories/(\d+/comments|comments/\d+/(resolve|edit|delete))$#', 60, 3600 ],
		'bug_report'           => [ 'POST', '#^/eemts/v1/support/bug-report$#', 10, 3600 ],
		'user_support'         => [ 'POST', '#^/eemts/v1/admin/users/\d+/support$#', 20, 3600 ],
		'push_test'            => [ 'POST', '#^/eemts/v1/push/test$#', 10, 60 ],
		'jobs_export'          => [ 'POST', '#^/eemts/v1/v2/jobs/export$#', 10, 300 ],
		'jobs_rebuild_rollups' => [ 'POST', '#^/eemts/v1/admin/jobs/rebuild-rollups$#', 5, 300 ],
		'write'                => [ 'WRITE', '#^/eemts/v1/(?!telemetry/|logs/client$|auth/heartbeat$)#', 300, 300 ],
	];

	/**
	 * Which rate-limit rule applies to a request, or '' for none.
	 */
	public static function rate_limit_rule_for( string $method, string $route ): string {
		$method = strtoupper( $method );
		foreach ( self::USER_RATE_LIMITS as $name => $rule ) {
			$rule_method = $rule[0];
			$is_write    = in_array( $method, [ 'POST', 'PUT', 'PATCH', 'DELETE' ], true );
			if ( 'WRITE' === $rule_method ? ! $is_write : $rule_method !== $method ) {
				continue;
			}
			if ( preg_match( $rule[1], $route ) ) {
				return (string) $name;
			}
		}
		return '';
	}

	/**
	 * Fixed-window per-user limiter (keyed by signed-in email, else client IP).
	 * Returns 429, which the offline queue treats as retryable.
	 *
	 * @param mixed            $result
	 * @param \WP_REST_Server  $server
	 * @param \WP_REST_Request $request
	 * @return mixed
	 */
	public static function enforce_user_rate_limits( $result, $server, $request ) {
		if ( null !== $result || ! ( $request instanceof \WP_REST_Request ) ) {
			return $result;
		}
		$route = (string) $request->get_route();
		if ( strpos( $route, '/eemts/v1/' ) !== 0 || in_array( $route, self::CSRF_EXEMPT_ROUTES, true ) ) {
			return $result;
		}
		$name = self::rate_limit_rule_for( (string) $request->get_method(), $route );
		if ( '' === $name ) {
			return $result;
		}
		[ , , $max, $window ] = self::USER_RATE_LIMITS[ $name ];
		$max = (int) apply_filters( 'eemts_user_rate_limit', (int) $max, $name );
		if ( $max <= 0 ) {
			return $result;
		}
		$who    = SessionManager::get_current_email();
		$who    = '' !== $who ? 'u:' . strtolower( $who ) : 'ip:' . SessionManager::client_ip();
		$bucket = (int) floor( time() / $window );
		$key    = 'eemts_url_' . $name . '_' . md5( $who ) . '_' . $bucket;
		$count  = (int) get_transient( $key );
		if ( $count >= $max ) {
			$retry = max( 1, ( $bucket + 1 ) * $window - time() );
			return new \WP_Error(
				'eemts_rate_limited',
				'Too many requests. Please wait a moment and try again.',
				[ 'status' => 429, 'retryAfter' => $retry ]
			);
		}
		set_transient( $key, $count + 1, $window );
		return $result;
	}

	/**
	 * Whether a route is closed to a session that has not yet enrolled its required second factor.
	 */
	public static function route_blocked_while_mfa_pending( string $route ): bool {
		if ( strpos( $route, '/eemts/v1/' ) !== 0 ) {
			return false;
		}
		return ! in_array( $route, self::CSRF_EXEMPT_ROUTES, true ) && ! in_array( $route, self::MFA_ENROLMENT_ROUTES, true );
	}

	/**
	 * Bumps a global data version after any successful EEMTS write so short-lived read caches
	 * (e.g. /governance) are invalidated immediately.
	 *
	 * @param \WP_REST_Response|\WP_HTTP_Response|\WP_Error|mixed $response
	 * @param \WP_REST_Server  $server
	 * @param \WP_REST_Request $request
	 * @return mixed
	 */
	public static function bump_data_version_after_write( $response, $server, $request ) {
		if ( ! ( $request instanceof \WP_REST_Request ) ) {
			return $response;
		}
		$route  = (string) $request->get_route();
		$method = strtoupper( (string) $request->get_method() );
		if ( strpos( $route, '/eemts/v1/' ) !== 0 || in_array( $method, [ 'GET', 'HEAD', 'OPTIONS' ], true ) ) {
			return $response;
		}
		if ( 0 === strpos( $route, '/eemts/v1/auth/' ) || 0 === strpos( $route, '/eemts/v1/telemetry/' ) || '/eemts/v1/logs/client' === $route || '/eemts/v1/translate' === $route ) {
			return $response;
		}
		$status = ( $response instanceof \WP_HTTP_Response ) ? (int) $response->get_status() : 0;
		if ( $status >= 200 && $status < 300 ) {
			self::bump_data_version();
		}
		return $response;
	}

	public static function bump_data_version(): void {
		static $seq = 0;
		++$seq;
		$next = sprintf( '%.6f.%d', microtime( true ), $seq );
		if ( function_exists( 'update_option' ) ) {
			update_option( 'eemts_data_version', $next, false );
		}
	}

	private static function data_version(): string {
		return (string) get_option( 'eemts_data_version', '0' );
	}

	/**
	 * Strict portal-administrator gate (System Administrator role or WordPress manage_options).
	 */
	public static function require_portal_admin( \WP_REST_Request $request ): bool {
		if ( current_user_can( 'manage_options' ) ) {
			return true;
		}
		$ctx = self::current_context();
		return ! isset( $ctx['error'] ) && ! empty( $ctx['isAdmin'] );
	}

	public static function allow_otp_session_rest_auth( $errors ) {
		$uri = isset( $_SERVER['REQUEST_URI'] ) ? sanitize_text_field( rawurldecode( wp_unslash( (string) $_SERVER['REQUEST_URI'] ) ) ) : '';
		if ( strpos( $uri, '/eemts/v1/' ) === false ) {
			return $errors;
		}
		if ( is_wp_error( $errors ) && 'rest_cookie_invalid_nonce' === $errors->get_error_code() ) {
			return true;
		}
		return $errors;
	}

	public static function register_routes(): void {
		$ns = self::NAMESPACE;

				register_rest_route( $ns, '/translate', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ TelemetrySupportController::class, 'handle_translate_batch' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/bootstrap', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_bootstrap' ], $req ); },
			'permission_callback' => '__return_true',
		] );

		register_rest_route( $ns, '/health', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ TelemetrySupportController::class, 'handle_health_check' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/auth/otp/request', [
			'methods'             => 'POST',
			'callback'            => static function () {
				return new \WP_REST_Response( [ 'error' => 'Email OTP sign-in has been retired. Use /auth/login/initiate with your Welcome Email setup link or 4-digit Login PIN.' ], 410 );
			},
			'permission_callback' => '__return_true',
		] );

		register_rest_route( $ns, '/auth/otp/verify', [
			'methods'             => 'POST',
			'callback'            => static function () {
				return new \WP_REST_Response( [ 'error' => 'Email OTP verification has been retired. Use your 4-digit Login PIN or Authenticator App 2FA.' ], 410 );
			},
			'permission_callback' => '__return_true',
		] );

		register_rest_route( $ns, '/auth/login/initiate', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_login_initiate' ], $req ); },
			'permission_callback' => '__return_true',
		] );

		register_rest_route( $ns, '/auth/pin/verify', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_pin_verify' ], $req ); },
			'permission_callback' => '__return_true',
		] );

		register_rest_route( $ns, '/auth/pin/setup', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_pin_setup' ], $req ); },
			'permission_callback' => '__return_true',
		] );

		register_rest_route( $ns, '/auth/pin/forgot', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_pin_forgot' ], $req ); },
			'permission_callback' => '__return_true',
		] );

		register_rest_route( $ns, '/auth/pin/reset-complete', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_pin_reset_complete' ], $req ); },
			'permission_callback' => '__return_true',
		] );

		register_rest_route( $ns, '/auth/passkey/challenge', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_passkey_challenge' ], $req ); },
			'permission_callback' => '__return_true',
		] );

		register_rest_route( $ns, '/auth/passkey/register', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_passkey_register' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/auth/passkey/verify', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_passkey_verify' ], $req ); },
			'permission_callback' => '__return_true',
		] );

		register_rest_route( $ns, '/auth/totp/setup', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_totp_setup' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/auth/totp/enable', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_totp_enable' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/auth/totp/disable', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_totp_disable' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/auth/totp/verify', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_totp_verify' ], $req ); },
			'permission_callback' => '__return_true',
		] );

		register_rest_route( $ns, '/auth/first-setup/verify', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_first_setup_verify' ], $req ); },
			'permission_callback' => '__return_true',
		] );

		register_rest_route( $ns, '/auth/pin/change', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_pin_change' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/auth/passkey/list', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_passkey_list' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/auth/passkey/revoke', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_passkey_revoke' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/user/preferences', [
			[
				'methods'             => 'GET',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_get_user_prefs' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
			[
				'methods'             => 'POST',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_save_user_prefs' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
		] );

		register_rest_route( $ns, '/auth/google', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_google_sso' ], $req ); },
			'permission_callback' => '__return_true',
		] );

				register_rest_route( $ns, '/auth/heartbeat', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_session_heartbeat' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/auth/logout', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AuthController::class, 'handle_logout' ], $req ); },
			'permission_callback' => '__return_true',
		] );

				register_rest_route( $ns, '/profile', [
			[
				'methods'             => 'GET',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ ProfileController::class, 'handle_get_profile' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
			[
				'methods'             => 'POST',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ ProfileController::class, 'handle_save_profile' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
		] );
		register_rest_route( $ns, '/governance', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_get_governance' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/governance/profile', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_save_governance_profile' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/governance/team', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_save_governance_team' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/governance/team/delete', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_delete_governance_team' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/governance/feature-story', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_toggle_featured_story' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/calendar/pin-toggle', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_toggle_pinned_record' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );


				register_rest_route( $ns, '/notifications', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_get_notifications' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/strategic-plan', [
			[
				'methods'             => 'GET',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_get_strategic_plan' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
			[
				'methods'             => 'POST',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_save_strategic_plan' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
		] );

		register_rest_route( $ns, '/nation-setup', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_save_nation_setup' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/nation-programs', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_update_nation_programs' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/deep-hierarchy', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_get_deep_hierarchy' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/zones', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_save_zone' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/churches', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_save_church' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/church-profile/(?P<id>\d+)', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_get_church_profile' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/data', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_get_data' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/inventory', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_get_inventory' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/inventory/restock', [
			[
				'methods'             => 'GET',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_list_restocks' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
			[
				'methods'             => 'POST',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_create_restock' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
		] );

		register_rest_route( $ns, '/inventory/restock/process', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_process_restock' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/inventory/add-books', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_add_inventory_books' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/workshops', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_save_workshop' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/implementations', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_save_implementation' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/records/(?P<type>workshop|implementation)/approval', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_record_approval' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/records/(?P<type>workshop|implementation)/status', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_record_status_update' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/records/(?P<type>workshop|implementation)/(?P<code>[A-Za-z0-9\-_]+)', [
			'methods'             => 'DELETE',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_delete_record' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/records/(?P<type>workshop|implementation)/(?P<code>[A-Za-z0-9\-_]+)/delete-request', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_request_delete_record' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/records/(?P<type>workshop|implementation)/(?P<code>[A-Za-z0-9\-_]+)/reject-delete', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_reject_delete_record' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/stories/export', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ StoryExportController::class, 'handle_export' ], $req ); },
			'permission_callback' => '__return_true',
		] );

		register_rest_route( $ns, '/stories/standalone', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ StandaloneStories::class, 'handle_create' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/stories/standalone/(?P<code>[A-Za-z0-9\-_]+)', [
			[
				'methods'             => [ 'POST', 'PATCH' ],
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ StandaloneStories::class, 'handle_update' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
			[
				'methods'             => 'DELETE',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ StandaloneStories::class, 'handle_delete' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
		] );

		register_rest_route( $ns, '/stories/(?P<type>workshop|implementation|standalone)/(?P<code>[A-Za-z0-9\-_]+)', [
			[
				'methods'             => 'GET',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_get_story' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
			[
				'methods'             => 'POST',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_save_stories' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
		] );

		register_rest_route( $ns, '/stories/(?P<type>workshop|implementation|standalone)/(?P<code>[A-Za-z0-9\-_]+)/sync-drive', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_sync_story_drive' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/stories/sync-all-drive', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_sync_all_stories_drive' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/stories/media/(?P<media_id>\d+)', [
			'methods'             => 'DELETE',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_delete_story_media' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/media/(?P<id>\d+)', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_stream_media' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_media_access' ],
		] );

		// 6.11: review comments on a story (StoryComments; access is checked inside every handler).
		register_rest_route( $ns, '/stories/(?P<id>\d+)/comments', [
			[
				'methods'             => 'GET',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ StoryComments::class, 'handle_list' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
			[
				'methods'             => 'POST',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ StoryComments::class, 'handle_create' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			],
		] );

		foreach ( [ 'resolve' => 'handle_resolve', 'edit' => 'handle_edit', 'delete' => 'handle_delete' ] as $sc_action => $sc_handler ) {
			register_rest_route( $ns, '/stories/comments/(?P<comment_id>\d+)/' . $sc_action, [
				'methods'             => 'POST',
				'callback'            => static function ( \WP_REST_Request $req ) use ( $sc_handler ) { return self::safe_dispatch( [ StoryComments::class, $sc_handler ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_authenticated' ],
			] );
		}

		register_rest_route( $ns, '/stories/archive', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_toggle_story_archive' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/admin/users', [
			[
				'methods'             => 'GET',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_list_users' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_user_manager' ],
			],
			[
				'methods'             => 'POST',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_save_user' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_user_manager' ],
			],
		] );

		register_rest_route( $ns, '/admin/users/(?P<id>\d+)', [
			'methods'             => 'DELETE',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_delete_user' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_user_manager' ],
		] );

		register_rest_route( $ns, '/admin/users/(?P<id>\d+)/support', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_user_support' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_user_manager' ],
		] );

		register_rest_route( $ns, '/admin/roles', [
			[
				'methods'             => 'GET',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_list_roles' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_user_manager' ],
			],
			[
				'methods'             => 'POST',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_create_role' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
			],
		] );

				register_rest_route( $ns, '/logs/client', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ TelemetrySupportController::class, 'handle_log_client_event' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/telemetry/track', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ TelemetrySupportController::class, 'handle_track_telemetry' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/telemetry/batch', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ TelemetrySupportController::class, 'handle_track_telemetry_batch' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/support/bug-report', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ TelemetrySupportController::class, 'handle_report_bug' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/admin/system-logs', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ TelemetrySupportController::class, 'handle_get_system_logs' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
		] );

		register_rest_route( $ns, '/admin/google-sso', [
			[
				'methods'             => 'GET',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_get_google_sso_config' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
			],
			[
				'methods'             => 'POST',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_save_google_sso_config' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
			],
		] );

		register_rest_route( $ns, '/admin/audit-logs', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_audit_logs' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_user_manager' ],
		] );

		register_rest_route( $ns, '/admin/fetch-gsheet', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_fetch_gsheet' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
		] );

		register_rest_route( $ns, '/admin/custom-fields', [
			[
				'methods'             => 'GET',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_list_custom_fields' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
			],
			[
				'methods'             => 'POST',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_save_custom_field' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
			],
		] );

		register_rest_route( $ns, '/admin/custom-fields/(?P<id>\d+)', [
			'methods'             => 'DELETE',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_toggle_custom_field' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
		] );

		register_rest_route( $ns, '/bi/summary', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_bi_summary' ], $req ); },
			'permission_callback' => '__return_true',
		] );

		// v2 High-scale keyset pagination & pre-aggregated rollup endpoints.
		register_rest_route( $ns, '/v2/rollups/summary', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ ScaleReadController::class, 'handle_rollup_summary' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/v2/workshops', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ ScaleReadController::class, 'handle_paged_workshops' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/v2/implementations', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ ScaleReadController::class, 'handle_paged_implementations' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/v2/stories', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ ScaleReadController::class, 'handle_paged_stories' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/v2/churches', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ ScaleReadController::class, 'handle_paged_churches' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		// Wave D (v6.12.0): Web Push notifications, Admin Data Quality Scorecard & GIS Ministry Map.
		register_rest_route( $ns, '/push/vapid-public-key', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ PushNotificationService::class, 'handle_vapid_key' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/push/subscribe', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ PushNotificationService::class, 'handle_subscribe' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/push/unsubscribe', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ PushNotificationService::class, 'handle_unsubscribe' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/push/test', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ PushNotificationService::class, 'handle_send_test' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/quality/scorecard', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ DataQualityEngine::class, 'handle_get_scorecard' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
		] );

		register_rest_route( $ns, '/quality/anomalies/(?P<id>\d+)/status', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ DataQualityEngine::class, 'handle_update_anomaly_status' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
		] );

		register_rest_route( $ns, '/v2/gis/saturation', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ GisController::class, 'handle_saturation_map' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		// Wave G (v6.13.0): Async chunked background jobs (formula-safe CSV export & rollup rebuilds).
		register_rest_route( $ns, '/v2/jobs/export', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_enqueue_export_job' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/admin/jobs/rebuild-rollups', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_enqueue_rebuild_rollups_job' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
		] );

		register_rest_route( $ns, '/v2/jobs', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_list_jobs' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/v2/jobs/(?P<uuid>[a-fA-F0-9-]+)', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_get_job' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/v2/jobs/(?P<uuid>[a-fA-F0-9-]+)/download', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_download_job' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/v2/jobs/(?P<uuid>[a-fA-F0-9-]+)/cancel', [
			'methods'             => 'POST',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ AdminApiController::class, 'handle_cancel_job' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_authenticated' ],
		] );

		register_rest_route( $ns, '/admin/scale-mode', [
			[
				'methods'             => 'GET',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_get_scale_mode' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
			],
			[
				'methods'             => 'POST',
				'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ __CLASS__, 'handle_set_scale_mode' ], $req ); },
				'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
			],
		] );

		register_rest_route( $ns, '/admin/translation/status', [
			'methods'             => 'GET',
			'callback'            => static function ( \WP_REST_Request $req ) { return self::safe_dispatch( [ TelemetrySupportController::class, 'handle_translation_status' ], $req ); },
			'permission_callback' => [ __CLASS__, 'require_portal_admin' ],
		] );
	}

	/**
	 * Executes a REST endpoint callback inside a \Throwable guard so unexpected PHP/DB errors
	 * log cleanly to SystemLogger and return structured JSON instead of raw HTML 500s.
	 *
	 * @param callable         $handler
	 * @param \WP_REST_Request $request
	 * @return \WP_REST_Response|\WP_Error
	 */
	public static function safe_dispatch( callable $handler, \WP_REST_Request $request ) {
		try {
			return call_user_func( $handler, $request );
		} catch ( \Throwable $e ) {
			$route   = (string) $request->get_route();
			$err_ref = 'ERR-' . strtoupper( substr( md5( wp_generate_uuid4() ), 0, 6 ) );
			if ( class_exists( '\EEMTS\Logging\SystemLogger' ) ) {
				SystemLogger::error(
					'rest_fatal',
					sprintf(
						'[%s] REST %s failed: %s in %s:%d',
						$err_ref,
						$route,
						$e->getMessage(),
						basename( $e->getFile() ),
						$e->getLine()
					),
					[
						'ref'   => $err_ref,
						'route' => $route,
						'file'  => $e->getFile(),
						'line'  => $e->getLine(),
					]
				);
			}
			return new \WP_REST_Response(
				[
					'error' => "Server error processing request ({$err_ref}). Please refresh and try again.",
					'code'  => 'eemts_server_error',
					'ref'   => $err_ref,
				],
				500
			);
		}
	}

	public static function require_authenticated( \WP_REST_Request $request ): bool {
		return SessionManager::get_current_email() !== '';
	}

	/**
	 * GET /media/{id}: a signed-in session, or a signed URL issued to a live session (for <img>/<video>
	 * tags on hosts that strip the session cookie). The handler applies the viewer's own checks.
	 */
	public static function require_media_access( \WP_REST_Request $request ): bool {
		return self::media_viewer_email( $request ) !== '';
	}

	private static function media_viewer_email( \WP_REST_Request $request ): string {
		$email = SessionManager::get_current_email();
		if ( '' !== $email ) {
			return $email;
		}
		return LocalMediaStore::verify_signed_media(
			(int) $request->get_param( 'id' ),
			$request->get_param( 'exp' ),
			$request->get_param( 'sh' ),
			$request->get_param( 'sig' )
		);
	}

	public static function require_admin_or_user_manager( \WP_REST_Request $request ): bool {
		if ( current_user_can( 'manage_options' ) ) {
			return true;
		}
		return self::require_user_manager( $request );
	}


	public static function require_user_manager( \WP_REST_Request $request ): bool {
		$email = SessionManager::get_current_email();
		if ( $email === '' ) {
			return false;
		}
		$ctx = RbacGuard::build_context_for_email( $email );
		return ! empty( $ctx['isAdmin'] ) || ! empty( $ctx['canManageUsers'] ) || ! empty( $ctx['capabilities']['can_manage_users'] );
	}

	public static function current_context(): array {
		$email = SessionManager::get_current_email();
		if ( $email === '' ) {
			return [ 'error' => 'Not authenticated.' ];
		}
		return RbacGuard::build_context_for_email( $email );
	}


	public static function handle_bootstrap( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		if ( ! headers_sent() && function_exists( 'nocache_headers' ) ) {
			nocache_headers();
		}
		$email = SessionManager::get_current_email();
		// A session still enrolling its required 2FA must not receive portal data: after a reload the
		// person signs in again and is taken back to the enrolment step.
		if ( '' !== $email && SessionManager::current_session_mfa_pending() ) {
			$email = '';
		}

		$programs = isset( $wpdb )
			? $wpdb->get_results( "SELECT id, code_prefix, name, category, logo_url, description, data_collection_config, story_collection_config FROM {$wpdb->prefix}eemts_programs WHERE is_active = 1 ORDER BY name ASC" )
			: [];
		$prog_out = array_map( static function ( $p ): array {
			return [
				'id'                      => (int) $p->id,
				'code_prefix'             => (string) $p->code_prefix,
				'name'                    => (string) $p->name,
				'category'                => (string) $p->category,
				'logo_url'                => (string) $p->logo_url,
				'description'             => (string) $p->description,
				'data_collection_config'  => json_decode( (string) $p->data_collection_config, true ) ?: [],
				'story_collection_config' => json_decode( (string) $p->story_collection_config, true ) ?: [],
			];
		}, (array) $programs );

		$payload = [
			'authenticated'     => false,
			'restNonce'         => wp_create_nonce( 'wp_rest' ),
			'requireCustomAuth' => true,
			'hierarchy'         => [ 'continents' => [] ],
			'worldNations'      => [],
			'programs'          => [],
			'allPrograms'       => [],
			'ministryLanguages' => [],
			'locales'           => Translator::SUPPORTED_LOCALES,
			'branding'          => [
				'portalTitle' => (string) get_option( 'eemts_brand_portal_title', 'EE Ministry Tracking System' ),
				'orgName'     => (string) get_option( 'eemts_brand_org_name', 'Evangelism Explosion International' ),
				'logoColor'   => (string) get_option( 'eemts_brand_logo_color', '' ),
				'logoWhite'   => (string) get_option( 'eemts_brand_logo_white', '' ),
				'favicon'     => (string) get_option( 'eemts_brand_favicon', '' ),
				'appIcon'     => (string) get_option( 'eemts_brand_app_icon', '' ),
			],
			'translations'          => [],
			'customFields'          => [],
			'dynamicTranslateReady' => false,
			'pinnedRecordCodes'     => [],
			'scaleMode'             => false,
			'bootstrapMode'         => 'full',
			'scopedRowCount'        => 0,
		];

		if ( $email !== '' ) {
			$ctx = RbacGuard::build_context_for_email( $email );
			if ( ! isset( $ctx['error'] ) ) {
				$payload['authenticated']         = true;
				$payload['requireCustomAuth']     = false;
				$payload['csrfToken']             = SessionManager::get_csrf_token();
				$payload['cacheScope']            = SessionManager::get_cache_scope( $email );
				$payload['authVia']               = SessionManager::current_token_source();
				$payload['context']               = $ctx;
				$payload['hierarchy']             = JurisdictionManager::get_four_tier_tree();
				$payload['worldNations']          = WorldNations::all();
				$payload['programs']              = $prog_out;
				$payload['allPrograms']           = $prog_out;
				$payload['ministryLanguages']     = Translator::get_all_ministry_languages();
				$payload['translations']          = Translator::get_custom_overrides();
				$payload['customFields']          = CustomFieldRegistry::list_fields( null, true );
				$payload['dynamicTranslateReady'] = Translator::is_server_translator_configured();
				if ( ! empty( $ctx['isAdmin'] ) ) {
					$payload['translateEngine'] = Translator::get_public_engine_status();
				}
				$raw_pins = get_option( 'eemts_pinned_record_codes', [] );
				$payload['pinnedRecordCodes'] = is_array( $raw_pins ) ? array_values( array_unique( array_filter( array_map( 'strval', $raw_pins ) ) ) ) : [];
				TelemetrySupportController::record_bootstrap_telemetry( $ctx );

				// Filter visible programs if user is restricted to specific program IDs
				if ( is_array( $ctx['allowedPrograms'] ?? null ) && ! empty( $ctx['allowedPrograms'] ) ) {
					$allowed_ids         = array_map( 'intval', $ctx['allowedPrograms'] );
					$payload['programs'] = array_values( array_filter( $prog_out, static function ( array $pr ) use ( $allowed_ids ): bool {
						return in_array( (int) $pr['id'], $allowed_ids, true );
					} ) );
				}

				$req_mode     = strtolower( sanitize_text_field( (string) ( $request->get_param( 'mode' ) ?? '' ) ) );
				$admin_toggle = filter_var( get_option( self::SCALE_MODE_OPTION, false ), FILTER_VALIDATE_BOOLEAN );
				$nids         = ScaleReadController::resolve_scoped_nation_ids( $ctx );
				$scoped_count = self::count_scoped_records( $ctx, $nids );
				$scale_mode   = ( 'thin' === $req_mode ) || ( 'full' !== $req_mode && ( $admin_toggle || $scoped_count > self::SCALE_MODE_THRESHOLD ) );

				$payload['scaleMode']      = $scale_mode;
				$payload['bootstrapMode']  = $scale_mode ? 'thin' : 'full';
				$payload['scopedRowCount'] = $scoped_count;
				if ( $scale_mode ) {
					$payload['rollupSummary'] = RollupEngine::query_summary( $nids, [] );
				}
			}
		}

		$resp = new \WP_REST_Response( $payload, 200 );
		$resp->header( 'Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0, private' );
		$resp->header( 'Pragma', 'no-cache' );
		$resp->header( 'Expires', 'Wed, 11 Jan 1984 05:00:00 GMT' );
		return $resp;
	}

	/**
	 * Counts total scoped records across workshops, implementations, and stories for adaptive scaleMode.
	 *
	 * @param array<string, mixed> $ctx
	 * @param int[]                $nids
	 */
	private static function count_scoped_records( array $ctx, array $nids ): int {
		global $wpdb;
		if ( empty( $nids ) || ! isset( $wpdb ) ) {
			return 0;
		}
		$sub = ScaleReadController::subscope_sql_clause( $ctx, 'zone_id', 'church_id' );
		if ( '1 = 0' === $sub['sql'] ) {
			return 0;
		}
		$id_ph  = implode( ',', array_fill( 0, count( $nids ), '%d' ) );
		$where  = "nation_id IN ({$id_ph})";
		$params = $nids;
		if ( '' !== $sub['sql'] ) {
			$where .= " AND {$sub['sql']}";
			$params = array_merge( $params, $sub['params'] );
		}
		$p = $wpdb->prefix;
		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- dynamic IN list matches $params.
		$ws_cnt = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$p}eemts_workshops WHERE {$where}", ...$params ) );
		$im_cnt = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$p}eemts_implementations WHERE {$where}", ...$params ) );
		$st_cnt = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$p}eemts_stories WHERE {$where}", ...$params ) );
		// phpcs:enable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		return max( 0, $ws_cnt ) + max( 0, $im_cnt ) + max( 0, $st_cnt );
	}

	/**
	 * GET /admin/scale-mode — returns current adaptive scaleMode toggle and threshold.
	 */
	public static function handle_get_scale_mode( \WP_REST_Request $request ): \WP_REST_Response {
		if ( ! current_user_can( 'manage_options' ) ) {
			$ctx = self::current_context();
			if ( isset( $ctx['error'] ) ) {
				return new \WP_REST_Response( $ctx, 401 );
			}
			if ( empty( $ctx['isAdmin'] ) ) {
				return new \WP_REST_Response( [ 'error' => 'Portal administrator permission required.' ], 403 );
			}
		}
		$enabled = filter_var( get_option( self::SCALE_MODE_OPTION, false ), FILTER_VALIDATE_BOOLEAN );
		return new \WP_REST_Response( [
			'success'          => true,
			'scaleModeEnabled' => $enabled,
			'threshold'        => self::SCALE_MODE_THRESHOLD,
		], 200 );
	}

	/**
	 * POST /admin/scale-mode — updates the eemts_scale_mode_enabled portal option.
	 */
	public static function handle_set_scale_mode( \WP_REST_Request $request ): \WP_REST_Response {
		if ( ! current_user_can( 'manage_options' ) ) {
			$ctx = self::current_context();
			if ( isset( $ctx['error'] ) ) {
				return new \WP_REST_Response( $ctx, 401 );
			}
			if ( empty( $ctx['isAdmin'] ) ) {
				return new \WP_REST_Response( [ 'error' => 'Portal administrator permission required.' ], 403 );
			}
		}

		$body    = $request->get_json_params() ?: $request->get_params();
		$raw_val = is_array( $body ) ? ( $body['enabled'] ?? ( $body['scaleMode'] ?? null ) ) : null;
		if ( null === $raw_val ) {
			$raw_val = $request->get_param( 'enabled' ) ?? $request->get_param( 'scaleMode' );
		}
		if ( null === $raw_val ) {
			return new \WP_REST_Response( [ 'error' => 'Boolean enabled or scaleMode value is required.' ], 400 );
		}

		$enabled = filter_var( $raw_val, FILTER_VALIDATE_BOOLEAN );
		update_option( self::SCALE_MODE_OPTION, $enabled ? '1' : '0', false );

		$ctx = self::current_context();
		if ( ! isset( $ctx['error'] ) && function_exists( 'current_time' ) && function_exists( 'wp_kses_post' ) ) {
			RbacGuard::log_audit(
				(string) ( $ctx['email'] ?? 'wp-admin' ),
				(string) ( $ctx['name'] ?? 'Administrator' ),
				(string) ( $ctx['role'] ?? 'System Administrator' ),
				'SET_SCALE_MODE',
				( $enabled ? 'Enabled' : 'Disabled' ) . ' adaptive scale mode.'
			);
		}

		return new \WP_REST_Response( [
			'success'          => true,
			'scaleModeEnabled' => $enabled,
			'threshold'        => self::SCALE_MODE_THRESHOLD,
		], 200 );
	}




	public static function handle_toggle_pinned_record( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$can_pin = ! empty( $ctx['isAdmin'] ) || ! empty( $ctx['canApproveRecords'] ) || ! empty( $ctx['canEnterRecords'] );
		if ( ! $can_pin ) {
			return new \WP_REST_Response( [ 'error' => 'You do not have permission to pin calendar events.' ], 403 );
		}
		$body = $request->get_json_params() ?: $request->get_params();
		$code = strtoupper( sanitize_text_field( (string) ( $body['code'] ?? '' ) ) );
		if ( '' === $code ) {
			return new \WP_REST_Response( [ 'error' => 'Event reference code is required.' ], 400 );
		}
		$nation = self::record_nation_name( 'workshop', $code );
		if ( '' === $nation ) {
			$nation = self::record_nation_name( 'implementation', $code );
		}
		if ( ! self::ctx_covers_nation( $ctx, $nation ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied for this event nation.' ], 403 );
		}
		$current = get_option( 'eemts_pinned_record_codes', [] );
		if ( ! is_array( $current ) ) {
			$current = [];
		}
		$current = array_values( array_unique( array_filter( array_map( static fn( $v ) => strtoupper( trim( (string) $v ) ), $current ) ) ) );
		if ( in_array( $code, $current, true ) ) {
			$current = array_values( array_diff( $current, [ $code ] ) );
			$pinned  = false;
		} else {
			$current[] = $code;
			$pinned    = true;
		}
		update_option( 'eemts_pinned_record_codes', $current, false );
		RbacGuard::log_audit(
			(string) $ctx['email'],
			(string) ( $ctx['name'] ?? $ctx['email'] ),
			(string) ( $ctx['role'] ?? 'Leader' ),
			$pinned ? 'PIN_EVENT' : 'UNPIN_EVENT',
			( $pinned ? 'Pinned' : 'Unpinned' ) . " calendar event {$code}."
		);
		return new \WP_REST_Response( [
			'success'           => true,
			'code'              => $code,
			'pinned'            => $pinned,
			'pinnedRecordCodes' => $current,
		], 200 );
	}


	private static function check_idempotency_key( \WP_REST_Request $request, string $bucket ): ?\WP_REST_Response {
		$raw_key = trim( (string) $request->get_param( 'idempotencyKey' ) );
		if ( '' === $raw_key ) {
			return null;
		}
		$clean_key = substr( preg_replace( '/[^a-zA-Z0-9\-_]/', '', $raw_key ), 0, 80 );
		if ( '' === $clean_key ) {
			return null;
		}
		$cached = get_transient( 'eemts_idem_' . md5( $bucket . '|' . $clean_key ) );
		if ( is_array( $cached ) ) {
			$cached['deduplicated'] = true;
			return new \WP_REST_Response( $cached, 200 );
		}
		return null;
	}

	private static function store_idempotency_response( \WP_REST_Request $request, string $bucket, array $payload ): void {
		$raw_key = trim( (string) $request->get_param( 'idempotencyKey' ) );
		if ( '' === $raw_key ) {
			return;
		}
		$clean_key = substr( preg_replace( '/[^a-zA-Z0-9\-_]/', '', $raw_key ), 0, 80 );
		if ( '' !== $clean_key ) {
			set_transient( 'eemts_idem_' . md5( $bucket . '|' . $clean_key ), $payload, 86400 );
		}
	}

	public static function handle_get_deep_hierarchy( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$allowed_nations = self::collect_allowed_nations( $ctx );
		if ( empty( $allowed_nations ) ) {
			return new \WP_REST_Response( [ 'zones' => [], 'churches' => [], 'programLevels' => [], 'custody' => [] ], 200 );
		}

		$ph         = implode( ',', array_fill( 0, count( $allowed_nations ), '%s' ) );
		$nation_ids = array_map( 'intval', (array) $wpdb->get_col( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_nations WHERE name IN ({$ph})", ...$allowed_nations ) ) );
		if ( empty( $nation_ids ) ) {
			return new \WP_REST_Response( [ 'zones' => [], 'churches' => [], 'programLevels' => [], 'custody' => [] ], 200 );
		}

		$n_ph  = implode( ',', array_fill( 0, count( $nation_ids ), '%d' ) );
		$zones = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT z.*, n.name AS nation_name FROM {$wpdb->prefix}eemts_zones z INNER JOIN {$wpdb->prefix}eemts_nations n ON z.nation_id = n.id WHERE z.nation_id IN ({$n_ph}) AND z.is_active = 1 ORDER BY n.name ASC, z.sort_order ASC, z.name ASC",
				...$nation_ids
			),
			ARRAY_A
		) ?: [];

		$churches = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT c.*, n.name AS nation_name, COALESCE(z.name, '') AS zone_name
				 FROM {$wpdb->prefix}eemts_churches c
				 INNER JOIN {$wpdb->prefix}eemts_nations n ON c.nation_id = n.id
				 LEFT JOIN {$wpdb->prefix}eemts_zones z ON c.zone_id = z.id
				 WHERE c.nation_id IN ({$n_ph}) AND c.is_active = 1
				 ORDER BY n.name ASC, c.name ASC",
				...$nation_ids
			),
			ARRAY_A
		) ?: [];

		$levels = $wpdb->get_results(
			"SELECT l.*, p.name AS program_name, p.code_prefix AS program_prefix
			 FROM {$wpdb->prefix}eemts_program_levels l
			 INNER JOIN {$wpdb->prefix}eemts_programs p ON l.program_id = p.id
			 WHERE l.is_active = 1
			 ORDER BY l.program_id ASC, l.level_order ASC",
			ARRAY_A
		) ?: [];

		$custody = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT cc.*, c.name AS church_name, n.name AS nation_name, p.name AS program_name
				 FROM {$wpdb->prefix}eemts_church_custody cc
				 INNER JOIN {$wpdb->prefix}eemts_churches c ON cc.church_id = c.id
				 INNER JOIN {$wpdb->prefix}eemts_nations n ON cc.nation_id = n.id
				 INNER JOIN {$wpdb->prefix}eemts_programs p ON cc.program_id = p.id
				 WHERE cc.nation_id IN ({$n_ph})
				 ORDER BY cc.books_remaining DESC",
				...$nation_ids
			),
			ARRAY_A
		) ?: [];

		if ( ! empty( $ctx['isChurchScoped'] ) && ! empty( $ctx['allowedChurchIds'] ) ) {
			$allow_c  = array_map( 'intval', (array) $ctx['allowedChurchIds'] );
			$churches = array_values( array_filter( $churches, static fn( $c ) => in_array( (int) ( $c['id'] ?? 0 ), $allow_c, true ) ) );
			$custody  = array_values( array_filter( $custody, static fn( $cu ) => in_array( (int) ( $cu['church_id'] ?? 0 ), $allow_c, true ) ) );
		} elseif ( ! empty( $ctx['isZoneScoped'] ) && ! empty( $ctx['allowedZoneIds'] ) ) {
			$allow_z  = array_map( 'intval', (array) $ctx['allowedZoneIds'] );
			$zones    = array_values( array_filter( $zones, static fn( $z ) => in_array( (int) ( $z['id'] ?? 0 ), $allow_z, true ) ) );
			$churches = array_values( array_filter( $churches, static fn( $c ) => in_array( (int) ( $c['zone_id'] ?? 0 ), $allow_z, true ) ) );
		}

		return new \WP_REST_Response( [
			'zones'         => $zones,
			'churches'      => $churches,
			'programLevels' => $levels,
			'custody'       => $custody,
		], 200 );
	}

	/**
	 * A 400 response when an optional email parameter is filled in but not a valid address, else null.
	 * sanitize_email() would otherwise turn it into '' and the save would look successful (6.11.1).
	 */
	private static function invalid_email_param( \WP_REST_Request $request, string $param ): ?\WP_REST_Response {
		$raw = trim( (string) $request->get_param( $param ) );
		if ( '' === $raw || is_email( $raw ) ) {
			return null;
		}
		return new \WP_REST_Response( [ 'error' => 'Enter a valid email address.', 'field' => $param ], 400 );
	}

	/**
	 * A record date that is filled in must be a real YYYY-MM-DD date with a year from 1960 to two years
	 * ahead (6.11.1). A mistyped year such as 2908 used to be saved and stretched every dashboard chart.
	 */
	private static function invalid_date_param( \WP_REST_Request $request, string $param ): ?\WP_REST_Response {
		$raw = trim( (string) $request->get_param( $param ) );
		if ( '' === $raw ) {
			return null;
		}
		$max = (int) gmdate( 'Y' ) + 2;
		if ( ! preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', $raw, $m ) || ! checkdate( (int) $m[2], (int) $m[3], (int) $m[1] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Enter a valid date.', 'field' => $param ], 400 );
		}
		if ( (int) $m[1] < 1960 || (int) $m[1] > $max ) {
			return new \WP_REST_Response( [ 'error' => "Check the year: use a year from 1960 to {$max}.", 'field' => $param ], 400 );
		}
		return null;
	}

	public static function handle_save_zone( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$nation_name = sanitize_text_field( (string) $request->get_param( 'nation' ) );
		if ( ! RbacGuard::can_edit_nation( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied for nation: ' . $nation_name ], 403 );
		}
		$bad_email = self::invalid_email_param( $request, 'coordEmail' );
		if ( null !== $bad_email ) {
			return $bad_email;
		}
		$nid = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_nations WHERE name = %s LIMIT 1", $nation_name ) );
		if ( $nid <= 0 ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid nation.' ], 400 );
		}
		$res = \EEMTS\Geography\JurisdictionManager::upsert_zone( [
			'id'          => (int) $request->get_param( 'id' ),
			'nation_id'   => $nid,
			'name'        => (string) $request->get_param( 'name' ),
			'code'        => (string) $request->get_param( 'code' ),
			'coord_name'  => (string) $request->get_param( 'coordName' ),
			'coord_email' => (string) $request->get_param( 'coordEmail' ),
		] );
		if ( isset( $res['error'] ) ) {
			return new \WP_REST_Response( $res, 400 );
		}
		return new \WP_REST_Response( [ 'success' => true, 'id' => (int) $res['id'] ], 200 );
	}

	public static function handle_save_church( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$nation_name = sanitize_text_field( (string) $request->get_param( 'nation' ) );
		if ( ! RbacGuard::can_edit_nation( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied for nation: ' . $nation_name ], 403 );
		}
		$bad_email = self::invalid_email_param( $request, 'coordEmail' );
		if ( null !== $bad_email ) {
			return $bad_email;
		}
		$nid = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_nations WHERE name = %s LIMIT 1", $nation_name ) );
		if ( $nid <= 0 ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid nation.' ], 400 );
		}
		$coords = GisController::parse_optional_coords( $request->get_param( 'latitude' ), $request->get_param( 'longitude' ) );
		if ( ! empty( $coords['error'] ) ) {
			return new \WP_REST_Response( [ 'error' => $coords['error'] ], 400 );
		}
		$res = \EEMTS\Geography\JurisdictionManager::upsert_church( [
			'id'           => (int) $request->get_param( 'id' ),
			'nation_id'    => $nid,
			'zone_id'      => (int) $request->get_param( 'zoneId' ),
			'name'         => (string) $request->get_param( 'name' ),
			'denomination' => (string) $request->get_param( 'denomination' ),
			'city_town'    => (string) $request->get_param( 'cityTown' ),
			'latitude'     => $coords['lat'],
			'longitude'    => $coords['lng'],
			'pastor_name'  => (string) $request->get_param( 'pastorName' ),
			'pastor_phone' => (string) $request->get_param( 'pastorPhone' ),
			'coord_name'   => (string) $request->get_param( 'coordName' ),
			'coord_phone'  => (string) $request->get_param( 'coordPhone' ),
			'coord_email'  => (string) $request->get_param( 'coordEmail' ),
		] );
		if ( isset( $res['error'] ) ) {
			return new \WP_REST_Response( $res, 400 );
		}
		return new \WP_REST_Response( [ 'success' => true, 'id' => (int) $res['id'] ], 200 );
	}

	public static function handle_get_church_profile( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$cid    = (int) $request->get_param( 'id' );
		$church = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT c.*, n.name AS nation_name, COALESCE(z.name, '') AS zone_name
				 FROM {$wpdb->prefix}eemts_churches c
				 INNER JOIN {$wpdb->prefix}eemts_nations n ON c.nation_id = n.id
				 LEFT JOIN {$wpdb->prefix}eemts_zones z ON c.zone_id = z.id
				 WHERE c.id = %d",
				$cid
			),
			ARRAY_A
		);
		if ( ! $church ) {
			return new \WP_REST_Response( [ 'error' => 'Local church not found.' ], 404 );
		}
		if ( ! self::ctx_covers_nation( $ctx, (string) $church['nation_name'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Access denied for this church.' ], 403 );
		}
		$church_zone_id = (int) ( $church['zone_id'] ?? 0 );
		if ( empty( $ctx['isAdmin'] ) ) {
			if ( ! empty( $ctx['isChurchScoped'] ) || ! empty( $ctx['isLocalChurchScoped'] ) ) {
				$allowed_c = array_map( 'intval', (array) ( $ctx['allowedChurchIds'] ?? [] ) );
				if ( $cid <= 0 || ! in_array( $cid, $allowed_c, true ) ) {
					return new \WP_REST_Response( [ 'error' => 'Access denied for this local church.' ], 403 );
				}
			} elseif ( ! empty( $ctx['isZoneScoped'] ) ) {
				$allowed_z = array_map( 'intval', (array) ( $ctx['allowedZoneIds'] ?? [] ) );
				if ( $church_zone_id <= 0 || ! in_array( $church_zone_id, $allowed_z, true ) ) {
					return new \WP_REST_Response( [ 'error' => 'Access denied for this zone church.' ], 403 );
				}
			} elseif ( ! RbacGuard::can_access_subscope( $ctx, $church_zone_id, $cid ) ) {
				return new \WP_REST_Response( [ 'error' => 'Access denied for this church.' ], 403 );
			}
		}

		$workshops = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT w.code, w.start_date, w.end_date, w.status, w.churches, w.participants_count, p.name AS program_name
				 FROM {$wpdb->prefix}eemts_workshops w
				 LEFT JOIN {$wpdb->prefix}eemts_programs p ON w.program_id = p.id
				 WHERE w.church_id = %d OR (w.nation_id = %d AND LOWER(w.host) = %s)
				 ORDER BY w.start_date DESC",
				$cid,
				(int) $church['nation_id'],
				strtolower( (string) $church['name'] )
			),
			ARRAY_A
		) ?: [];

		$impls = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT i.code, i.semester, i.status, i.start_date, i.grad_date, i.target_participants, i.enrolled_participants, i.grad_participants, i.materials_issued, i.materials_used, i.source_workshop_code, p.name AS program_name, COALESCE(l.level_name, '') AS level_name
				 FROM {$wpdb->prefix}eemts_implementations i
				 LEFT JOIN {$wpdb->prefix}eemts_programs p ON i.program_id = p.id
				 LEFT JOIN {$wpdb->prefix}eemts_program_levels l ON i.curriculum_level_id = l.id
				 WHERE i.church_id = %d OR (i.nation_id = %d AND LOWER(i.church) = %s)
				 ORDER BY i.start_date ASC, i.id ASC",
				$cid,
				(int) $church['nation_id'],
				strtolower( (string) $church['name'] )
			),
			ARRAY_A
		) ?: [];

		$custody = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT cc.*, p.name AS program_name
				 FROM {$wpdb->prefix}eemts_church_custody cc
				 LEFT JOIN {$wpdb->prefix}eemts_programs p ON cc.program_id = p.id
				 WHERE cc.church_id = %d
				 ORDER BY cc.updated_at DESC",
				$cid
			),
			ARRAY_A
		) ?: [];

		$mult_nodes = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT m.*, p.name AS program_name
				 FROM {$wpdb->prefix}eemts_multiplication_nodes m
				 LEFT JOIN {$wpdb->prefix}eemts_programs p ON m.program_id = p.id
				 WHERE m.church_id = %d
				 ORDER BY m.story_id DESC, m.generation_num ASC",
				$cid
			),
			ARRAY_A
		) ?: [];

		return new \WP_REST_Response( [
			'church'              => $church,
			'workshops'           => $workshops,
			'implementations'     => $impls,
			'custody'             => $custody,
			'multiplicationNodes' => $mult_nodes,
		], 200 );
	}

	private static function update_church_book_custody( int $church_id, int $nation_id, int $program_id, string $language, string $material_type, int $delta_issued, int $delta_used ): void {
		global $wpdb;
		if ( $church_id <= 0 || $nation_id <= 0 || $program_id <= 0 || ( 0 === $delta_issued && 0 === $delta_used ) ) {
			return;
		}
		$c_table  = $wpdb->prefix . 'eemts_church_custody';
		$lang_val = trim( $language ) ?: 'English (US)';
		$existing = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT * FROM {$c_table} WHERE church_id = %d AND program_id = %d AND language = %s AND material_type = %s LIMIT 1",
				$church_id,
				$program_id,
				$lang_val,
				$material_type
			)
		);
		if ( $existing ) {
			$new_iss = max( 0, (int) $existing->books_issued + $delta_issued );
			$new_usd = max( 0, (int) $existing->books_used + $delta_used );
			$new_rem = max( 0, $new_iss - $new_usd );
			$wpdb->update(
				$c_table,
				[
					'books_issued'    => $new_iss,
					'books_used'      => $new_usd,
					'books_remaining' => $new_rem,
				],
				[ 'id' => (int) $existing->id ],
				[ '%d', '%d', '%d' ],
				[ '%d' ]
			);
		} else {
			$new_iss = max( 0, $delta_issued );
			$new_usd = max( 0, $delta_used );
			$new_rem = max( 0, $new_iss - $new_usd );
			$wpdb->insert(
				$c_table,
				[
					'church_id'       => $church_id,
					'nation_id'       => $nation_id,
					'program_id'      => $program_id,
					'language'        => $lang_val,
					'material_type'   => $material_type,
					'books_issued'    => $new_iss,
					'books_used'      => $new_usd,
					'books_remaining' => $new_rem,
				],
				[ '%d', '%d', '%d', '%s', '%s', '%d', '%d', '%d' ]
			);
		}
	}

	public static function handle_get_data( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$allowed_nations = self::collect_allowed_nations( $ctx );
		$req_nations     = $request->get_param( 'nations' );
		if ( is_array( $req_nations ) && ! empty( $req_nations ) ) {
			$filtered = array_values( array_intersect( $allowed_nations, array_map( 'sanitize_text_field', $req_nations ) ) );
			if ( ! empty( $filtered ) ) {
				$allowed_nations = $filtered;
			}
		}

		$program_id = (int) $request->get_param( 'program_id' );

		$n_table = $wpdb->prefix . 'eemts_nations';
		$p_table = $wpdb->prefix . 'eemts_programs';
		$w_table = $wpdb->prefix . 'eemts_workshops';
		$i_table = $wpdb->prefix . 'eemts_implementations';
		$s_table = $wpdb->prefix . 'eemts_stories';
		$z_table = $wpdb->prefix . 'eemts_zones';
		$l_table = $wpdb->prefix . 'eemts_program_levels';

		if ( empty( $allowed_nations ) ) {
			return new \WP_REST_Response( [ 'workshops' => [], 'implementations' => [] ], 200 );
		}

		// 6.9.6 (audit P2-7): filter, window and page in SQL, and read only the columns the portal uses.
		$window_from = self::data_window_from( $request );
		$page        = max( 1, (int) $request->get_param( 'page' ) );
		$per_page    = (int) $request->get_param( 'per_page' );
		$limit       = '';
		if ( $per_page > 0 ) {
			$per_page = min( 250, max( 10, $per_page ) );
			$limit    = sprintf( ' LIMIT %d OFFSET %d', $per_page, ( $page - 1 ) * $per_page );
		}

		$data_ver = (string) ( function_exists( 'get_option' ) ? get_option( 'eemts_data_version', '1' ) : '1' );
		$hash_key = md5( wp_json_encode( [ $data_ver, $allowed_nations, $program_id, $window_from, $page, $per_page ] ) ?: '' );
		$etag     = '"eemts-d-' . $data_ver . '-' . substr( $hash_key, 0, 12 ) . '"';
		$if_none  = trim( (string) $request->get_header( 'If-None-Match' ) );
		if ( '' !== $if_none ) {
			foreach ( explode( ',', $if_none ) as $candidate ) {
				$cand_norm = trim( (string) preg_replace( '/^W\//', '', trim( $candidate ) ) );
				if ( $cand_norm === $etag ) {
					$not_mod = new \WP_REST_Response( null, 304 );
					$not_mod->header( 'ETag', $etag );
					$not_mod->header( 'Cache-Control', 'private, max-age=30, must-revalidate' );
					return $not_mod;
				}
			}
		}

		$cache_key = 'eemts_data_c_' . $hash_key;
		if ( function_exists( 'get_transient' ) ) {
			$cached_payload = get_transient( $cache_key );
			if ( is_array( $cached_payload ) ) {
				$cached_payload['dataVersion'] = $data_ver;
				$cached_resp                   = new \WP_REST_Response( $cached_payload, 200 );
				$cached_resp->header( 'ETag', $etag );
				$cached_resp->header( 'Cache-Control', 'private, max-age=30, must-revalidate' );
				return $cached_resp;
			}
		}

		$placeholders = implode( ',', array_fill( 0, count( $allowed_nations ), '%s' ) );

		$w_where  = "FROM {$w_table} w
						 LEFT JOIN {$n_table} n ON w.nation_id = n.id
						 WHERE n.name IN ({$placeholders})" . ( $program_id > 0 ? ' AND w.program_id = %d' : '' );
		$w_params = $program_id > 0 ? array_merge( $allowed_nations, [ $program_id ] ) : $allowed_nations;
		$i_where  = "FROM {$i_table} i
						 LEFT JOIN {$n_table} n ON i.nation_id = n.id
						 WHERE n.name IN ({$placeholders})" . ( $program_id > 0 ? ' AND i.program_id = %d' : '' );
		$i_params = $w_params;
		if ( '' !== $window_from ) {
			// Older records stay out only when they are finished; anything still open is always loaded.
			$w_where   .= " AND ( w.start_date IS NULL OR w.start_date >= %s OR w.status NOT IN ('Completed', 'Cancelled') )";
			$w_params[] = $window_from;
			$i_where   .= " AND ( i.start_date IS NULL OR i.start_date >= %s OR i.grad_date >= %s OR i.status NOT IN ('Graduated', 'Halted', 'Cancelled', 'Completed') )";
			$i_params[] = $window_from;
			$i_params[] = $window_from;
		}

		$w_cols = 'w.code, w.program_id, w.zone_id, w.church_id, w.start_date, w.end_date, w.host, w.location, w.latitude, w.longitude, w.churches,
				   w.participants_count, w.language, w.status, w.tb_used, w.ab_used, w.ab_impl, w.cancel_reason,
				   w.custom_data_json, w.comms_archived, w.created_by_email';
		$i_cols = 'i.code, i.program_id, i.zone_id, i.church_id, i.church, i.location, i.coord_name, i.coord_phone, i.coord_email,
				   i.semester, i.source_workshop_code, i.curriculum_level_id, i.language, i.status, i.start_date, i.grad_date,
				   i.target_participants, i.enrolled_participants, i.grad_participants, i.materials_issued, i.materials_used,
				   i.continuing, i.reason_text, i.custom_data_json, i.comms_archived, i.created_by_email';

		$w_join = str_replace(
			"WHERE n.name IN",
			"LEFT JOIN {$z_table} z ON w.zone_id = z.id
						 LEFT JOIN {$p_table} p ON w.program_id = p.id
						 WHERE n.name IN",
			$w_where
		);
		$i_join = str_replace(
			"WHERE n.name IN",
			"LEFT JOIN {$z_table} z ON i.zone_id = z.id
						 LEFT JOIN {$p_table} p ON i.program_id = p.id
						 LEFT JOIN {$l_table} lv ON i.curriculum_level_id = lv.id
						 WHERE n.name IN",
			$i_where
		);

		$workshops = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT {$w_cols}, n.name AS nation_name, COALESCE(z.name, '') AS zone_name, p.name AS program_name, p.code_prefix AS program_prefix, p.category AS program_category
				 {$w_join} ORDER BY w.id DESC{$limit}",
				...$w_params
			)
		);
		$impls = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT {$i_cols}, n.name AS nation_name, COALESCE(z.name, '') AS zone_name, p.name AS program_name, p.code_prefix AS program_prefix, p.category AS program_category, COALESCE(lv.level_name, '') AS level_name
				 {$i_join} ORDER BY i.id DESC{$limit}",
				...$i_params
			)
		);

		if ( $per_page > 0 ) {
			$ws_total = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) {$w_where}", ...$w_params ) );
			$im_total = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) {$i_where}", ...$i_params ) );
		} else {
			$ws_total = count( (array) $workshops );
			$im_total = count( (array) $impls );
		}

		// Story counts only for the records being returned.
		$story_counts = [];
		$codes        = array_merge(
			array_map( static fn ( $r ): string => (string) $r->code, (array) $workshops ),
			array_map( static fn ( $r ): string => (string) $r->code, (array) $impls )
		);
		foreach ( array_chunk( array_values( array_unique( array_filter( $codes ) ) ), 500 ) as $code_chunk ) {
			$s_rows = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT record_type, record_code, COUNT(id) AS cnt FROM {$s_table}
					 WHERE record_code IN (" . implode( ',', array_fill( 0, count( $code_chunk ), '%s' ) ) . ')
					 GROUP BY record_type, record_code',
					...$code_chunk
				)
			);
			foreach ( (array) $s_rows as $sr ) {
				$story_counts[ $sr->record_type . ':' . $sr->record_code ] = (int) $sr->cnt;
			}
		}
		$ws_out = array_map( static function ( $r ) use ( $story_counts ): array {
			$sc   = $story_counts[ 'workshop:' . $r->code ] ?? 0;
			$meta = json_decode( (string) $r->custom_data_json, true ) ?: [];
			return [
				'code'                => (string) $r->code,
				'programId'           => (int) $r->program_id,
				'programPrefix'       => (string) ( $r->program_prefix ?? '' ),
				'programName'         => (string) $r->program_name,
				'programCategory'     => (string) ( $r->program_category ?: 'adult' ),
				'nation'              => (string) $r->nation_name,
				'zoneId'              => (int) ( $r->zone_id ?? 0 ),
				'zoneName'            => (string) ( $r->zone_name ?? '' ),
				'churchId'            => (int) ( $r->church_id ?? 0 ),
				'startDate'           => (string) $r->start_date,
				'endDate'             => (string) $r->end_date,
				'host'                => (string) $r->host,
				'location'            => (string) $r->location,
				'latitude'            => isset( $r->latitude ) && '' !== (string) $r->latitude ? (float) $r->latitude : null,
				'longitude'           => isset( $r->longitude ) && '' !== (string) $r->longitude ? (float) $r->longitude : null,
				'churches'            => (int) $r->churches,
				'participants'        => (int) $r->participants_count,
				'language'            => (string) $r->language,
				'status'              => (string) $r->status,
				'approvalStatus'      => (string) ( $meta['approval_status'] ?? 'Pending Review' ),
				'deletionRequested'   => ! empty( $meta['deletion_requested'] ),
				'deletionRequestedBy' => strtolower( trim( (string) ( $meta['deletion_requested_by'] ?? '' ) ) ),
				'createdByEmail'      => strtolower( trim( (string) ( $r->created_by_email ?? '' ) ) ),
				'tbUsed'              => (int) $r->tb_used,
				'abUsed'              => (int) $r->ab_used,
				'abImpl'              => (int) $r->ab_impl,
				'traineePaidBooks'    => (int) ( $meta['trainee_paid_books'] ?? 0 ),
				'cancelReason'        => (string) $r->cancel_reason,
				'storyCount'          => $sc,
				'hasStory'            => $sc > 0,
				'commsArchived'       => (bool) $r->comms_archived,
				'customFields'        => CustomFieldRegistry::normalize_custom_fields_map( isset( $r->custom_data_json ) ? (string) $r->custom_data_json : null ),
			];
		}, (array) $workshops );

		$impl_out = array_map( static function ( $r ) use ( $story_counts ): array {
			$sc   = $story_counts[ 'implementation:' . $r->code ] ?? 0;
			$meta = json_decode( (string) $r->custom_data_json, true ) ?: [];
			return [
				'code'                => (string) $r->code,
				'programId'           => (int) $r->program_id,
				'programPrefix'       => (string) ( $r->program_prefix ?? '' ),
				'programName'         => (string) $r->program_name,
				'programCategory'     => (string) ( $r->program_category ?: 'adult' ),
				'nation'              => (string) $r->nation_name,
				'zoneId'              => (int) ( $r->zone_id ?? 0 ),
				'zoneName'            => (string) ( $r->zone_name ?? '' ),
				'churchId'            => (int) ( $r->church_id ?? 0 ),
				'church'              => (string) $r->church,
				'location'            => (string) $r->location,
				'coordName'           => (string) $r->coord_name,
				'coordPhone'          => (string) $r->coord_phone,
				'coordEmail'          => (string) $r->coord_email,
				'semester'            => (string) $r->semester,
				'sourceWorkshopCode'  => (string) ( $r->source_workshop_code ?? '' ),
				'curriculumLevelId'   => (int) ( $r->curriculum_level_id ?? 0 ),
				'curriculumLevelName' => (string) ( $r->level_name ?? '' ),
				'language'            => (string) $r->language,
				'status'              => (string) $r->status,
				'approvalStatus'      => (string) ( $meta['approval_status'] ?? 'Pending Review' ),
				'deletionRequested'   => ! empty( $meta['deletion_requested'] ),
				'deletionRequestedBy' => strtolower( trim( (string) ( $meta['deletion_requested_by'] ?? '' ) ) ),
				'createdByEmail'      => strtolower( trim( (string) ( $r->created_by_email ?? '' ) ) ),
				'startDate'           => (string) $r->start_date,
				'distDate'            => (string) $r->grad_date,
				'targetChildren'      => (int) $r->target_participants,
				'actualEnrolled'      => (int) $r->enrolled_participants,
				'gradChildren'        => in_array( (string) $r->status, [ 'Scheduled', 'Currently Ongoing' ], true ) ? 0 : (int) $r->grad_participants,
				'abIssued'                  => (int) $r->materials_issued,
				'abUsed'                    => (int) $r->materials_used,
				'materialsIssuedByNational' => (string) ( $meta['materials_issued_by_national'] ?? ( (int) $r->materials_issued > 0 ? 'Yes' : '' ) ),
				'continuing'                => (string) $r->continuing,
				'nextSemesterCode'    => (string) ( $meta['next_semester_code'] ?? '' ),
				'haltReason'          => (string) $r->reason_text,
				'storyCount'          => $sc,
				'hasStory'            => $sc > 0,
				'commsArchived'       => (bool) $r->comms_archived,
				'customFields'        => CustomFieldRegistry::normalize_custom_fields_map( isset( $r->custom_data_json ) ? (string) $r->custom_data_json : null ),
			];
		}, (array) $impls );

		// Month rollups over the whole windowed scope, not just this page.
		$monthly_rollups = array_fill( 0, 12, [ 'trained' => 0, 'churches' => 0, 'reached' => 0, 'classes' => 0 ] );
		$w_months        = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT MONTH(w.start_date) AS m, SUM(w.participants_count) AS trained, SUM(w.churches) AS churches
				 {$w_where} AND w.status = 'Completed' AND w.start_date IS NOT NULL GROUP BY MONTH(w.start_date)",
				...$w_params
			)
		);
		foreach ( (array) $w_months as $row ) {
			$m_idx = (int) $row->m - 1;
			if ( $m_idx >= 0 && $m_idx < 12 ) {
				$monthly_rollups[ $m_idx ]['trained']  += (int) $row->trained;
				$monthly_rollups[ $m_idx ]['churches'] += (int) $row->churches;
			}
		}
		$i_months = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT MONTH(COALESCE(i.grad_date, i.start_date)) AS m,
				        SUM(CASE WHEN i.status = 'Graduated' THEN i.grad_participants WHEN i.status = 'Currently Ongoing' THEN i.target_participants ELSE 0 END) AS reached,
				        SUM(CASE WHEN i.status <> 'Halted' THEN 1 ELSE 0 END) AS classes
				 {$i_where} AND COALESCE(i.grad_date, i.start_date) IS NOT NULL GROUP BY MONTH(COALESCE(i.grad_date, i.start_date))",
				...$i_params
			)
		);
		foreach ( (array) $i_months as $row ) {
			$m_idx = (int) $row->m - 1;
			if ( $m_idx >= 0 && $m_idx < 12 ) {
				$monthly_rollups[ $m_idx ]['reached'] += (int) $row->reached;
				$monthly_rollups[ $m_idx ]['classes'] += (int) $row->classes;
			}
		}

		// Years with finished records outside the window, so the year filter can offer them.
		$older_years = [];
		if ( '' !== $window_from ) {
			$older_years = array_map(
				'strval',
				(array) $wpdb->get_col(
					$wpdb->prepare(
						"SELECT DISTINCT YEAR(w.start_date) AS y FROM {$w_table} w LEFT JOIN {$n_table} n ON w.nation_id = n.id
						 WHERE n.name IN ({$placeholders})" . ( $program_id > 0 ? ' AND w.program_id = %d' : '' ) . " AND w.start_date < %s AND w.status IN ('Completed', 'Cancelled')
						 UNION
						 SELECT DISTINCT YEAR(COALESCE(i.start_date, i.grad_date)) AS y FROM {$i_table} i LEFT JOIN {$n_table} n ON i.nation_id = n.id
						 WHERE n.name IN ({$placeholders})" . ( $program_id > 0 ? ' AND i.program_id = %d' : '' ) . " AND i.start_date < %s AND ( i.grad_date IS NULL OR i.grad_date < %s ) AND i.status IN ('Graduated', 'Halted', 'Cancelled', 'Completed')
						 ORDER BY y DESC",
						...array_merge(
							$allowed_nations,
							$program_id > 0 ? [ $program_id ] : [],
							[ $window_from ],
							$allowed_nations,
							$program_id > 0 ? [ $program_id ] : [],
							[ $window_from, $window_from ]
						)
					)
				)
			);
			$older_years = array_values( array_filter( $older_years, static fn ( string $y ): bool => (bool) preg_match( '/^\d{4}$/', $y ) && '0000' !== $y ) );
		}

		$payload = [
			'workshops'        => $ws_out,
			'implementations'  => $impl_out,
			'pagination'       => [
				'page'                 => $page,
				'perPage'              => $per_page,
				'workshopsTotal'       => $ws_total,
				'implementationsTotal' => $im_total,
			],
			'window'           => [
				'from'       => $window_from,
				'olderYears' => $older_years,
			],
			'serverAggregates' => [
				'monthly' => $monthly_rollups,
			],
			'dataVersion'      => $data_ver,
		];
		if ( function_exists( 'set_transient' ) ) {
			set_transient( $cache_key, $payload, 300 );
		}

		$resp = new \WP_REST_Response( $payload, 200 );
		$resp->header( 'ETag', $etag );
		$resp->header( 'Cache-Control', 'private, max-age=30, must-revalidate' );
		return $resp;
	}

	/** Default /data window in years (6.9.6). Filter `eemts_data_window_years`; 0 loads every year. */
	public const DATA_WINDOW_YEARS = 5;

	/**
	 * First date of the /data window ('' = no window). `window=all` loads every year; `from_year=YYYY`
	 * starts the window at that year; otherwise the window covers the current year and the
	 * DATA_WINDOW_YEARS - 1 years before it.
	 */
	public static function data_window_from( \WP_REST_Request $request ): string {
		if ( 'all' === strtolower( (string) $request->get_param( 'window' ) ) ) {
			return '';
		}
		$cur_year  = (int) gmdate( 'Y' );
		$from_year = (int) $request->get_param( 'from_year' );
		if ( $from_year >= 1900 && $from_year <= $cur_year + 1 ) {
			return sprintf( '%04d-01-01', $from_year );
		}
		$years = (int) apply_filters( 'eemts_data_window_years', self::DATA_WINDOW_YEARS );
		if ( $years <= 0 ) {
			return '';
		}
		return sprintf( '%04d-01-01', $cur_year - $years + 1 );
	}

	public static function handle_get_inventory( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$allowed_nations = self::collect_allowed_nations( $ctx );
		$req_nations     = $request->get_param( 'nations' );
		if ( is_array( $req_nations ) && ! empty( $req_nations ) ) {
			$filtered = array_values( array_intersect( $allowed_nations, array_map( 'sanitize_text_field', $req_nations ) ) );
			if ( ! empty( $filtered ) ) {
				$allowed_nations = $filtered;
			} elseif ( ! empty( $request->get_param( 'exact' ) ) ) {
				// exact=1 (the stock approval cards): answer for the requested nations only, never
				// fall back to every nation in scope.
				$allowed_nations = [];
			}
		}

		$program_id = (int) $request->get_param( 'program_id' );
		if ( empty( $allowed_nations ) ) {
			return new \WP_REST_Response( [
				'byProgram' => [],
				'totals'    => [ 'initPrimary' => 0, 'initSecondary' => 0, 'currPrimary' => 0, 'currSecondary' => 0 ],
			], 200 );
		}

		$n_table   = $wpdb->prefix . 'eemts_nations';
		$p_table   = $wpdb->prefix . 'eemts_programs';
		$inv_table = $wpdb->prefix . 'eemts_inventory';
		$w_table   = $wpdb->prefix . 'eemts_workshops';
		$i_table   = $wpdb->prefix . 'eemts_implementations';

		$placeholders = implode( ',', array_fill( 0, count( $allowed_nations ), '%s' ) );
		$nation_ids   = array_map( 'intval', (array) $wpdb->get_col( $wpdb->prepare( "SELECT id FROM {$n_table} WHERE name IN ({$placeholders})", ...$allowed_nations ) ) );
		if ( empty( $nation_ids ) ) {
			return new \WP_REST_Response( [
				'byProgram' => [],
				'totals'    => [ 'initPrimary' => 0, 'initSecondary' => 0, 'currPrimary' => 0, 'currSecondary' => 0 ],
			], 200 );
		}

		$id_ph    = implode( ',', array_fill( 0, count( $nation_ids ), '%d' ) );
		$programs = $wpdb->get_results(
			$program_id > 0
				? $wpdb->prepare( "SELECT * FROM {$p_table} WHERE id = %d AND is_active = 1", $program_id )
				: "SELECT * FROM {$p_table} WHERE is_active = 1 ORDER BY name ASC"
		);
		if ( $program_id === 0 && is_array( $ctx['allowedPrograms'] ?? null ) && ! empty( $ctx['allowedPrograms'] ) ) {
			$al_ids   = array_map( 'intval', $ctx['allowedPrograms'] );
			$programs = array_values( array_filter( (array) $programs, static fn( $pr ): bool => in_array( (int) $pr->id, $al_ids, true ) ) );
		}

		$by_program = [];
		$totals     = [ 'initPrimary' => 0, 'initSecondary' => 0, 'currPrimary' => 0, 'currSecondary' => 0 ];

		// Aggregate once per table, grouped by program (was 4 queries per program).
		$inv_sums = [];
		foreach ( (array) $wpdb->get_results( $wpdb->prepare( "SELECT program_id, material_type, COALESCE(SUM(init_qty), 0) AS qty FROM {$inv_table} WHERE material_type IN ('TB', 'AB') AND nation_id IN ({$id_ph}) GROUP BY program_id, material_type", ...$nation_ids ) ) as $agg ) {
			$inv_sums[ (int) $agg->program_id ][ (string) $agg->material_type ] = (int) $agg->qty;
		}
		$ws_sums = [];
		foreach ( (array) $wpdb->get_results( $wpdb->prepare( "SELECT program_id, COALESCE(SUM(tb_used), 0) AS p_used, COALESCE(SUM(ab_used + ab_impl), 0) AS s_used FROM {$w_table} WHERE status = 'Completed' AND nation_id IN ({$id_ph}) GROUP BY program_id", ...$nation_ids ) ) as $agg ) {
			$ws_sums[ (int) $agg->program_id ] = $agg;
		}
		$impl_sums = [];
		foreach ( (array) $wpdb->get_results( $wpdb->prepare( "SELECT program_id, COALESCE(SUM(materials_issued), 0) AS issued FROM {$i_table} WHERE status != 'Halted' AND nation_id IN ({$id_ph}) GROUP BY program_id", ...$nation_ids ) ) as $agg ) {
			$impl_sums[ (int) $agg->program_id ] = (int) $agg->issued;
		}

		foreach ( (array) $programs as $prog ) {
			$pid = (int) $prog->id;
			$cfg = json_decode( (string) $prog->data_collection_config, true ) ?: [];

			$init_primary   = (int) ( $inv_sums[ $pid ]['TB'] ?? 0 );
			$init_secondary = (int) ( $inv_sums[ $pid ]['AB'] ?? 0 );
			$ws_consumed    = $ws_sums[ $pid ] ?? (object) [ 'p_used' => 0, 's_used' => 0 ];
			$impl_consumed  = (int) ( $impl_sums[ $pid ] ?? 0 );

			$is_single_book = ! empty( $cfg['single_book_only'] )
				|| ( isset( $cfg['secondary_per_trainee'] ) && (float) $cfg['secondary_per_trainee'] <= 0.0 )
				|| trim( (string) ( $cfg['secondary_material_name'] ?? '' ) ) === '';

			// Mathematically enforced: Current = Initial (incl. confirmed restocks) - Consumed
			// Single-book programs deduct implementation books from Primary stock (TB)
			if ( $is_single_book ) {
				$curr_primary   = $init_primary - ( (int) ( $ws_consumed->p_used ?? 0 ) + $impl_consumed );
				$curr_secondary = 0;
				$init_secondary = 0;
			} else {
				$curr_primary   = $init_primary - (int) ( $ws_consumed->p_used ?? 0 );
				$curr_secondary = $init_secondary - ( (int) ( $ws_consumed->s_used ?? 0 ) + $impl_consumed );
			}

			$by_program[] = [
				'programId'             => $pid,
				'programName'           => (string) $prog->name,
				'codePrefix'            => (string) $prog->code_prefix,
				'category'              => (string) $prog->category,
				'singleBookOnly'        => $is_single_book,
				'primaryMaterialName'   => (string) ( $cfg['primary_material_name'] ?? "Teacher's Book (TB)" ),
				'secondaryMaterialName' => $is_single_book ? '' : (string) ( $cfg['secondary_material_name'] ?? 'Activity Book (AB)' ),
				'primaryPerTrainee'     => (float) ( $cfg['primary_per_trainee'] ?? 1.0 ),
				'secondaryPerTrainee'   => $is_single_book ? 0.0 : (float) ( $cfg['secondary_per_trainee'] ?? 1.0 ),
				'initPrimary'           => $init_primary,
				'initSecondary'         => $init_secondary,
				'currPrimary'           => $curr_primary,
				'currSecondary'         => $curr_secondary,
			];

			$totals['initPrimary']   += $init_primary;
			$totals['initSecondary'] += $init_secondary;
			$totals['currPrimary']   += $curr_primary;
			$totals['currSecondary'] += $curr_secondary;
		}

		return new \WP_REST_Response( [
			'byProgram' => $by_program,
			'totals'    => $totals,
		], 200 );
	}

	private static function is_hfk_program( object $prog_row ): bool {
		$prefix = strtoupper( trim( (string) ( $prog_row->code_prefix ?? '' ) ) );
		$name   = strtolower( trim( (string) ( $prog_row->name ?? '' ) ) );
		return 'HFK' === $prefix || strpos( $name, 'hope for kids' ) !== false;
	}

	public static function handle_list_restocks( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$allowed_nations = self::collect_allowed_nations( $ctx );
		if ( empty( $allowed_nations ) ) {
			return new \WP_REST_Response( [ 'requests' => [] ], 200 );
		}

		$r_table      = $wpdb->prefix . 'eemts_restock_requests';
		$n_table      = $wpdb->prefix . 'eemts_nations';
		$p_table      = $wpdb->prefix . 'eemts_programs';
		$placeholders = implode( ',', array_fill( 0, count( $allowed_nations ), '%s' ) );

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT r.*, n.name AS nation_name, p.name AS program_name, p.code_prefix AS program_prefix
				 FROM {$r_table} r
				 LEFT JOIN {$n_table} n ON r.nation_id = n.id
				 LEFT JOIN {$p_table} p ON r.program_id = p.id
				 WHERE n.name IN ({$placeholders})
				 ORDER BY r.id DESC LIMIT 200",
				...$allowed_nations
			)
		);

		$is_hfk_mgr = ! empty( $ctx['isContinentalHfkManager'] );
		$is_admin   = ! empty( $ctx['isAdmin'] );
		$nd_nations = (array) ( $ctx['ndNations'] ?? [] );

		$filtered = [];
		foreach ( (array) $rows as $row ) {
			$is_book_req = strpos( (string) $row->req_code, 'BOOK-' ) === 0;
			if ( $is_hfk_mgr && ! $is_admin && empty( $nd_nations ) ) {
				if ( $is_book_req || ! self::is_hfk_program( $row ) ) {
					continue;
				}
				if ( 'Pending ND Approval' === (string) $row->status ) {
					continue;
				}
			}
			$filtered[] = $row;
		}

		return new \WP_REST_Response( [ 'requests' => $filtered ], 200 );
	}

	private static function parse_email_list( string $raw ): array {
		$out = [];
		foreach ( explode( ',', $raw ) as $part ) {
			$em = sanitize_email( trim( $part ) );
			if ( is_email( $em ) && ! in_array( strtolower( $em ), $out, true ) ) {
				$out[] = strtolower( $em );
			}
		}
		return $out;
	}

	private static function get_continental_hfk_manager_emails( int $nation_id ): array {
		global $wpdb;
		$cont_name = (string) $wpdb->get_var(
			$wpdb->prepare(
				"SELECT c.name FROM {$wpdb->prefix}eemts_nations n INNER JOIN {$wpdb->prefix}eemts_continents c ON n.continent_id = c.id WHERE n.id = %d",
				$nation_id
			)
		);
		$u_rows = $wpdb->get_results( "SELECT email, role, jurisdiction_scope FROM {$wpdb->prefix}eemts_users WHERE is_active = 1" ) ?: [];
		$emails = [];
		foreach ( $u_rows as $ur ) {
			$r_low = strtolower( (string) ( $ur->role ?? '' ) );
			$s_low = strtolower( (string) ( $ur->jurisdiction_scope ?? '' ) );
			if ( strpos( $r_low, 'continental' ) !== false && strpos( $r_low, 'hope for kids' ) !== false ) {
				if ( '' === $cont_name || strpos( $s_low, strtolower( $cont_name ) ) !== false || strpos( $s_low, 'all' ) !== false ) {
					$em = sanitize_email( (string) $ur->email );
					if ( is_email( $em ) && ! in_array( $em, $emails, true ) ) {
						$emails[] = $em;
					}
				}
			}
		}
		return $emails;
	}

	public static function handle_create_restock( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		if ( empty( $ctx['canRequestHfkRestock'] ) && empty( $ctx['isAdmin'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Only National Directors or Fieldworkers can submit material restock requests.' ], 403 );
		}

		$idem_hit = self::check_idempotency_key( $request, 'restock' );
		if ( null !== $idem_hit ) {
			return $idem_hit;
		}

		$nation_name = sanitize_text_field( (string) $request->get_param( 'nation' ) );
		if ( ! RbacGuard::can_edit_nation( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied to request restock for ' . $nation_name ], 403 );
		}

		$nation_id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_nations WHERE name = %s", $nation_name ) );
		if ( $nation_id <= 0 ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid nation.' ], 400 );
		}

		$program_id = (int) $request->get_param( 'programId' );
		$prog_row   = $wpdb->get_row( $wpdb->prepare( "SELECT id, name, code_prefix FROM {$wpdb->prefix}eemts_programs WHERE id = %d", $program_id ) );
		if ( ! $prog_row ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid training program.' ], 400 );
		}

		if ( ! self::is_hfk_program( $prog_row ) ) {
			return new \WP_REST_Response( [
				'error' => 'Only Hope for Kids (HFK) can be restocked outside the national level. Please restock ' . $prog_row->name . ' locally using "Add Books to Inventory".',
			], 400 );
		}

		$mat_type = strtoupper( sanitize_text_field( (string) ( $request->get_param( 'materialType' ) ?: 'AB' ) ) );
		$mat_type = in_array( $mat_type, [ 'TB', 'AB' ], true ) ? $mat_type : 'AB';
		$language = sanitize_text_field( (string) ( $request->get_param( 'language' ) ?: 'English (US)' ) );
		$qty      = max( 1, (int) $request->get_param( 'quantity' ) );
		$notes    = sanitize_textarea_field( (string) $request->get_param( 'notes' ) );

		$is_nd_or_admin = ! empty( $ctx['isAdmin'] ) || in_array( $nation_name, $ctx['ndNations'] ?? [], true );
		$initial_status = $is_nd_or_admin ? 'Pending Continental HFK Manager' : 'Pending ND Approval';
		$req_code       = 'HFK-' . strtoupper( substr( md5( uniqid( '', true ) ), 0, 6 ) );

		$wpdb->insert(
			$wpdb->prefix . 'eemts_restock_requests',
			[
				'req_code'        => $req_code,
				'nation_id'       => $nation_id,
				'program_id'      => $program_id,
				'requester_name'  => $ctx['name'],
				'requester_email' => $ctx['email'],
				'material_type'   => $mat_type,
				'language'        => $language,
				'quantity'        => $qty,
				'notes'           => $notes,
				'status'          => $initial_status,
			]
		);

		RbacGuard::log_audit(
			$ctx['email'],
			$ctx['name'],
			$ctx['role'],
			'HFK_RESTOCK_REQUEST',
			"Requested {$qty} Hope for Kids {$mat_type} ({$language}) for {$nation_name} [{$req_code}] -> Status: {$initial_status}."
		);

		$portal_url = PwaHandler::get_portal_url();
		$mat_lbl    = 'TB' === $mat_type ? "Teacher's Book (TB)" : 'Activity Book (AB)';
		$tpl_sub    = EmailTemplate::build_restock_submitted_email( $req_code, $nation_name, 'Hope for Kids', (string) $ctx['name'], $mat_lbl, $language, $qty, $notes, $portal_url );
		$approvers  = [];
		if ( $is_nd_or_admin ) {
			$approvers = self::get_continental_hfk_manager_emails( $nation_id );
		} else {
			$nd_raw    = (string) $wpdb->get_var( $wpdb->prepare( "SELECT nd_email FROM {$wpdb->prefix}eemts_nations WHERE id = %d", $nation_id ) );
			$approvers = self::parse_email_list( $nd_raw );
		}
		$actor_email = strtolower( trim( (string) ( $ctx['email'] ?? '' ) ) );
		foreach ( $approvers as $app_em ) {
			SmtpMailer::send( $app_em, $tpl_sub['subject'], $tpl_sub['html'], false, 'restock_submitted', $tpl_sub['text'] );
			if ( strtolower( $app_em ) !== $actor_email ) {
				try {
					PushNotificationService::notify_user_if_enabled(
						$app_em,
						'pushRestocks',
						[
							'title' => "HFK Restock Request ({$nation_name})",
							'body'  => "{$ctx['name']} requested {$qty} {$mat_type} ({$language}) [{$req_code}].",
							'url'   => $portal_url,
							'tag'   => 'eemts-restock-' . strtolower( $req_code ),
						]
					);
				} catch ( \Throwable $push_err ) {}
			}
		}

		$msg = $is_nd_or_admin
			? "Hope for Kids restock request ({$req_code}) sent directly to your Continental Hope for Kids Project Manager."
			: "Hope for Kids restock request ({$req_code}) submitted. Your National Director must approve it before it is routed to the Continental Hope for Kids Project Manager.";

		$idem_out = [
			'success' => true,
			'reqCode' => $req_code,
			'status'  => $initial_status,
			'message' => $msg,
		];
		self::store_idempotency_response( $request, 'restock', $idem_out );
		return new \WP_REST_Response( $idem_out, 200 );
	}

	public static function handle_process_restock( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$req_code = sanitize_text_field( (string) $request->get_param( 'reqCode' ) );
		$action   = sanitize_text_field( (string) $request->get_param( 'action' ) );
		$tracking = sanitize_textarea_field( (string) $request->get_param( 'trackingInfo' ) );

		$r_table = $wpdb->prefix . 'eemts_restock_requests';
		$n_table = $wpdb->prefix . 'eemts_nations';

		$req = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$r_table} WHERE req_code = %s", $req_code ) );
		if ( ! $req ) {
			return new \WP_REST_Response( [ 'error' => 'Request not found.' ], 404 );
		}
		if ( 'Completed' === $req->status || 'Denied' === $req->status ) {
			return new \WP_REST_Response( [ 'error' => 'This request is already finalized (' . $req->status . ') and cannot be credited twice.' ], 400 );
		}

		$nation_row   = $wpdb->get_row( $wpdb->prepare( "SELECT name, nd_email FROM {$n_table} WHERE id = %d", (int) $req->nation_id ) );
		$req_nation   = $nation_row ? (string) $nation_row->name : '';
		$is_admin     = ! empty( $ctx['isAdmin'] );
		$is_nd_nation = in_array( $req_nation, $ctx['ndNations'] ?? [], true );
		$is_hfk_mgr   = ! empty( $ctx['isContinentalHfkManager'] ) && in_array( $req_nation, self::collect_allowed_nations( $ctx ), true );
		$is_book_req  = strpos( (string) $req->req_code, 'BOOK-' ) === 0;

		if ( $is_book_req ) {
			if ( ! $is_admin && ! $is_nd_nation ) {
				return new \WP_REST_Response( [ 'error' => 'Only the National Director for ' . $req_nation . ' can approve local book additions.' ], 403 );
			}
			if ( ! in_array( $action, [ 'Completed', 'Denied' ], true ) ) {
				return new \WP_REST_Response( [ 'error' => 'Invalid action for local book addition.' ], 400 );
			}

			// Atomic status transition prevents concurrent double-crediting of inventory.
			$book_updated = (int) $wpdb->query(
				$wpdb->prepare(
					// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin table name.
					"UPDATE {$r_table} SET status = %s, tracking_info = %s, approver_email = %s WHERE id = %d AND status NOT IN ('Completed', 'Denied')",
					$action,
					$tracking,
					$ctx['email'],
					(int) $req->id
				)
			);
			if ( 1 !== $book_updated ) {
				return new \WP_REST_Response( [ 'error' => 'This request is already finalized and cannot be credited twice.' ], 409 );
			}

			if ( 'Completed' === $action ) {
				self::credit_inventory_qty( (int) $req->nation_id, (int) $req->program_id, (string) $req->language, (string) $req->material_type, (int) $req->quantity );
			}

			$req_em = strtolower( trim( (string) ( $req->requester_email ?? '' ) ) );
			if ( '' !== $req_em && is_email( $req_em ) && $req_em !== strtolower( trim( (string) ( $ctx['email'] ?? '' ) ) ) ) {
				try {
					PushNotificationService::notify_user_if_enabled(
						$req_em,
						'pushRestocks',
						[
							'title' => "Book Addition {$action} ({$req_nation})",
							'body'  => "Your local book addition {$req_code} ({$req->quantity} {$req->material_type}) was marked {$action}.",
							'url'   => class_exists( '\EEMTS\Pwa\PwaHandler' ) ? PwaHandler::get_portal_url() : '',
							'tag'   => 'eemts-restock-' . strtolower( $req_code ),
						]
					);
				} catch ( \Throwable $push_err ) {}
			}

			RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'PROCESS_BOOK_ADDITION', "Marked local book addition {$req_code} ({$req_nation}) as {$action}." );
			return new \WP_REST_Response( [ 'success' => true, 'status' => $action ], 200 );
		}

		if ( 'Pending ND Approval' === (string) $req->status ) {
			if ( ! $is_admin && ! $is_nd_nation ) {
				return new \WP_REST_Response( [ 'error' => 'This Hope for Kids request must first be approved by the National Director for ' . $req_nation . '.' ], 403 );
			}
			if ( 'Denied' === $action ) {
				$wpdb->update( $r_table, [ 'status' => 'Denied', 'tracking_info' => $tracking, 'approver_email' => $ctx['email'] ], [ 'id' => (int) $req->id ] );
				$req_em = strtolower( trim( (string) ( $req->requester_email ?? '' ) ) );
				if ( '' !== $req_em && is_email( $req_em ) && $req_em !== strtolower( trim( (string) ( $ctx['email'] ?? '' ) ) ) ) {
					try {
						PushNotificationService::notify_user_if_enabled(
							$req_em,
							'pushRestocks',
							[
								'title' => "HFK Restock Denied ({$req_nation})",
								'body'  => "Your HFK restock request {$req_code} was denied by the National Director.",
								'url'   => class_exists( '\EEMTS\Pwa\PwaHandler' ) ? PwaHandler::get_portal_url() : '',
								'tag'   => 'eemts-restock-' . strtolower( $req_code ),
							]
						);
					} catch ( \Throwable $push_err ) {}
				}
				RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'ND_DENY_HFK_RESTOCK', "National Director denied HFK restock {$req_code} ({$req_nation})." );
				return new \WP_REST_Response( [ 'success' => true, 'status' => 'Denied' ], 200 );
			}
			if ( 'ND Approve' !== $action ) {
				return new \WP_REST_Response( [ 'error' => 'National Director must approve and forward this request to the Continental Hope for Kids Project Manager first.' ], 400 );
			}

			$wpdb->update(
				$r_table,
				[
					'status'         => 'Pending Continental HFK Manager',
					'approver_email' => $ctx['email'],
				],
				[ 'id' => (int) $req->id ]
			);
			RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'ND_APPROVE_HFK_RESTOCK', "National Director approved HFK restock {$req_code} ({$req_nation}) and forwarded to Continental Hope for Kids Project Manager." );
			$portal_url = PwaHandler::get_portal_url();
			$mat_lbl_s1 = 'TB' === strtoupper( (string) $req->material_type ) ? "Teacher's Book (TB)" : 'Activity Book (AB)';
			$tpl_s1     = EmailTemplate::build_restock_submitted_email(
				$req_code,
				$req_nation,
				'Hope for Kids',
				(string) $req->requester_name . ' (Approved by ND ' . (string) $ctx['name'] . ')',
				$mat_lbl_s1,
				(string) $req->language,
				(int) $req->quantity,
				(string) ( $req->notes ?? '' ),
				$portal_url
			);
			$actor_em = strtolower( trim( (string) ( $ctx['email'] ?? '' ) ) );
			foreach ( self::get_continental_hfk_manager_emails( (int) $req->nation_id ) as $mgr_em ) {
				SmtpMailer::send( $mgr_em, $tpl_s1['subject'], $tpl_s1['html'], false, 'restock_submitted', $tpl_s1['text'] );
				if ( strtolower( $mgr_em ) !== $actor_em ) {
					try {
						PushNotificationService::notify_user_if_enabled(
							$mgr_em,
							'pushRestocks',
							[
								'title' => "HFK Restock Ready for Review ({$req_nation})",
								'body'  => "ND approved {$req_code} ({$req->quantity} {$req->material_type}) for Continental HFK review.",
								'url'   => $portal_url,
								'tag'   => 'eemts-restock-' . strtolower( $req_code ),
							]
						);
					} catch ( \Throwable $push_err ) {}
				}
			}
			$req_em = strtolower( trim( (string) ( $req->requester_email ?? '' ) ) );
			if ( '' !== $req_em && is_email( $req_em ) && $req_em !== $actor_em ) {
				try {
					PushNotificationService::notify_user_if_enabled(
						$req_em,
						'pushRestocks',
						[
							'title' => "HFK Restock Forwarded ({$req_nation})",
							'body'  => "ND approved {$req_code} and forwarded it to the Continental HFK Manager.",
							'url'   => $portal_url,
							'tag'   => 'eemts-restock-' . strtolower( $req_code ),
						]
					);
				} catch ( \Throwable $push_err ) {}
			}
			return new \WP_REST_Response( [
				'success' => true,
				'status'  => 'Pending Continental HFK Manager',
				'message' => "Approved and forwarded {$req_code} to your Continental Hope for Kids Project Manager.",
			], 200 );
		}

		if ( ! $is_admin && ! $is_hfk_mgr ) {
			return new \WP_REST_Response( [ 'error' => 'Only the Continental Hope for Kids Project Manager can approve and issue next-steps guidance for Hope for Kids restock requests.' ], 403 );
		}

		$allowed_stage2 = [ 'Approved - Guidance Sent', 'In Production', 'Completed', 'Denied' ];
		if ( ! in_array( $action, $allowed_stage2, true ) ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid Continental Hope for Kids Project Manager action.' ], 400 );
		}

		$pathway         = sanitize_text_field( (string) ( $request->get_param( 'pathway' ) ?: 'Continental HFK Fulfillment' ) );
		$next_steps_text = sanitize_textarea_field( (string) ( $request->get_param( 'nextSteps' ) ?: '' ) );
		$delivery_window = sanitize_text_field( (string) ( $request->get_param( 'deliveryWindow' ) ?: '' ) );

		$compiled_guidance = $tracking;
		if ( $next_steps_text !== '' ) {
			$parts = [ "Pathway: {$pathway}" ];
			if ( $delivery_window !== '' ) {
				$parts[] = "Timeline: {$delivery_window}";
			}
			if ( $tracking !== '' ) {
				$parts[] = "Ref/Tracking: {$tracking}";
			}
			$parts[]           = "Next Steps: {$next_steps_text}";
			$compiled_guidance = implode( ' | ', $parts );
		}

		// Atomic status transition prevents concurrent double-crediting of inventory.
		$hfk_updated = (int) $wpdb->query(
			$wpdb->prepare(
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin table name.
				"UPDATE {$r_table} SET status = %s, tracking_info = %s, approver_email = %s WHERE id = %d AND status NOT IN ('Completed', 'Denied')",
				$action,
				$compiled_guidance,
				$ctx['email'],
				(int) $req->id
			)
		);
		if ( 1 !== $hfk_updated ) {
			return new \WP_REST_Response( [ 'error' => 'This request is already finalized and cannot be credited twice.' ], 409 );
		}

		if ( 'Completed' === $action ) {
			self::credit_inventory_qty( (int) $req->nation_id, (int) $req->program_id, (string) $req->language, (string) $req->material_type, (int) $req->quantity );
		}

		$portal_url = PwaHandler::get_portal_url();
		$recipients = array_unique( array_filter( array_merge(
			[ strtolower( trim( (string) $req->requester_email ) ) ],
			array_map( 'trim', explode( ',', strtolower( (string) ( $nation_row->nd_email ?? '' ) ) ) )
		), 'is_email' ) );

		if ( $next_steps_text !== '' ) {
			$mat_lbl = 'TB' === strtoupper( (string) $req->material_type ) ? "Teacher's Book (TB)" : 'Activity Book (AB)';
			$tpl     = EmailTemplate::build_hfk_guidance_email(
				$req_nation,
				$req_code,
				$mat_lbl,
				(int) $req->quantity,
				$action,
				$pathway,
				$next_steps_text,
				$delivery_window,
				$tracking,
				(string) $ctx['name'],
				$portal_url
			);

			foreach ( $recipients as $rcpt ) {
				SmtpMailer::send( $rcpt, $tpl['subject'], $tpl['html'], false, 'hfk_guidance', $tpl['text'] );
			}
		}

		$actor_em = strtolower( trim( (string) ( $ctx['email'] ?? '' ) ) );
		foreach ( $recipients as $rcpt ) {
			if ( strtolower( $rcpt ) === $actor_em ) {
				continue;
			}
			try {
				PushNotificationService::notify_user_if_enabled(
					$rcpt,
					'pushRestocks',
					[
						'title' => "HFK Restock {$action} ({$req_nation})",
						'body'  => "Request {$req_code} ({$req->quantity} {$req->material_type}) updated to {$action}.",
						'url'   => $portal_url,
						'tag'   => 'eemts-restock-' . strtolower( $req_code ),
					]
				);
			} catch ( \Throwable $push_err ) {}
		}

		RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'CONTINENTAL_HFK_PROCESS', "Continental HFK Project Manager updated {$req_code} ({$req_nation}) to '{$action}'." );
		return new \WP_REST_Response( [
			'success' => true,
			'status'  => $action,
			'message' => "Updated {$req_code} ({$action}) and notified {$req_nation} leaders.",
		], 200 );
	}

	private static function credit_inventory_qty( int $nation_id, int $program_id, string $language, string $mat_type, int $qty ): void {
		self::upsert_stock_line( $nation_id, $program_id, $language, $mat_type, $qty, true );
	}

	/**
	 * DATA INTEGRITY (6.9.6, audit P2-4): writes one stock line in a single atomic statement on the
	 * `uniq_stock_line` key, so two approvals at the same moment can no longer lose an update or
	 * create a duplicate line. $add = true adds $qty to the balance; false sets it.
	 *
	 * @return int 1 = new line, 2 = existing line changed, 0 = unchanged (MySQL affected rows)
	 */
	public static function upsert_stock_line( int $nation_id, int $program_id, string $language, string $mat_type, int $qty, bool $add, bool $floor_zero = false ): int {
		global $wpdb;
		$inv_table = $wpdb->prefix . 'eemts_inventory';
		$new_qty   = $add ? 'init_qty + VALUES(init_qty)' : 'VALUES(init_qty)';
		if ( $floor_zero ) {
			$new_qty = "GREATEST(0, {$new_qty})";
			$qty     = max( 0, $qty );
		}
		return (int) $wpdb->query(
			$wpdb->prepare(
				"INSERT INTO {$inv_table} (nation_id, program_id, language, material_type, init_qty) VALUES (%d, %d, %s, %s, %d)
				 ON DUPLICATE KEY UPDATE init_qty = {$new_qty}",
				$nation_id,
				$program_id,
				$language,
				strtoupper( trim( $mat_type ) ),
				$qty
			)
		);
	}

	public static function handle_add_inventory_books( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		if ( empty( $ctx['canRequestBooks'] ) && empty( $ctx['isAdmin'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'You do not have permission to add or request inventory books.' ], 403 );
		}

		$idem_hit = self::check_idempotency_key( $request, 'add_books' );
		if ( null !== $idem_hit ) {
			return $idem_hit;
		}

		$nation_name = sanitize_text_field( (string) $request->get_param( 'nation' ) );
		if ( ! RbacGuard::can_edit_nation( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied for nation: ' . $nation_name ], 403 );
		}

		$nation_id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_nations WHERE name = %s", $nation_name ) );
		if ( $nation_id <= 0 ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid nation.' ], 400 );
		}

		$program_id = (int) $request->get_param( 'programId' );
		$mat_type   = strtoupper( sanitize_text_field( (string) ( $request->get_param( 'materialType' ) ?: 'AB' ) ) );
		$mat_type   = in_array( $mat_type, [ 'TB', 'AB' ], true ) ? $mat_type : 'AB';
		$language   = sanitize_text_field( (string) ( $request->get_param( 'language' ) ?: 'English (US)' ) );
		$qty        = max( 1, (int) $request->get_param( 'quantity' ) );
		$notes      = sanitize_textarea_field( (string) $request->get_param( 'notes' ) );

		if ( trim( $notes ) === '' ) {
			return new \WP_REST_Response( [ 'error' => 'Please enter a brief source/justification note (e.g., Local print run or Hub shipment).' ], 400 );
		}

		$is_direct_nd = ! empty( $ctx['isAdmin'] ) || in_array( $nation_name, $ctx['ndNations'] ?? [], true );

		if ( $is_direct_nd ) {
			self::credit_inventory_qty( $nation_id, $program_id, $language, $mat_type, $qty );
			RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'ADD_INVENTORY_BOOKS', "Directly added {$qty} {$mat_type} ({$language}) to {$nation_name} inventory. Note: {$notes}" );
			$direct_out = [
				'success'       => true,
				'directApplied' => true,
				'message'       => "Added {$qty} {$mat_type} book(s) directly to {$nation_name} inventory.",
			];
			// A retried or replayed submit (offline queue, double click) must not credit the stock twice.
			self::store_idempotency_response( $request, 'add_books', $direct_out );
			return new \WP_REST_Response( $direct_out, 200 );
		}

		$req_code = 'BOOK-' . strtoupper( substr( md5( uniqid( '', true ) ), 0, 6 ) );
		$wpdb->insert(
			$wpdb->prefix . 'eemts_restock_requests',
			[
				'req_code'        => $req_code,
				'nation_id'       => $nation_id,
				'program_id'      => $program_id,
				'requester_name'  => $ctx['name'],
				'requester_email' => $ctx['email'],
				'material_type'   => $mat_type,
				'language'        => $language,
				'quantity'        => $qty,
				'notes'           => '[LOCAL BOOK ADDITION] ' . $notes,
				'status'          => 'Pending Review',
			]
		);

		RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'BOOK_ADDITION_REQUEST', "Submitted book addition request [{$req_code}] for {$qty} {$mat_type} ({$language}) in {$nation_name} (awaiting ND approval)." );
		$nd_raw = (string) $wpdb->get_var( $wpdb->prepare( "SELECT nd_email FROM {$wpdb->prefix}eemts_nations WHERE id = %d", $nation_id ) );
		$nd_list = self::parse_email_list( $nd_raw );
		if ( ! empty( $nd_list ) ) {
			$p_name  = (string) $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_programs WHERE id = %d", $program_id ) ) ?: 'EE Training';
			$tpl_bk  = EmailTemplate::build_restock_submitted_email( $req_code, $nation_name, $p_name, (string) $ctx['name'], $mat_type, $language, $qty, $notes, PwaHandler::get_portal_url() );
			foreach ( $nd_list as $nd_em ) {
				SmtpMailer::send( $nd_em, $tpl_bk['subject'], $tpl_bk['html'], false, 'restock_submitted', $tpl_bk['text'] );
			}
		}
		$idem_out = [
			'success'       => true,
			'directApplied' => false,
			'reqCode'       => $req_code,
			'message'       => "Book addition request ({$req_code}) submitted. It will be added to {$nation_name} stock once approved by your National Director.",
		];
		self::store_idempotency_response( $request, 'add_books', $idem_out );
		return new \WP_REST_Response( $idem_out, 200 );
	}

	/**
	 * Returns true if a story file entry represents a valid uploaded image (base64 or multipart temp file).
	 *
	 * @param array<string, mixed> $file
	 */
	public static function is_image_upload_entry( array $file ): bool {
		$mime = LocalMediaStore::detect_safe_upload_mime( $file );
		return in_array( $mime, [ 'image/jpeg', 'image/png', 'image/webp', 'image/gif' ], true );
	}

	/**
	 * Returns true if the given files list contains at least one uploaded image entry.
	 *
	 * @param array<int, mixed> $files
	 */
	public static function has_uploaded_image( array $files ): bool {
		foreach ( $files as $f ) {
			if ( is_array( $f ) && self::is_image_upload_entry( $f ) ) {
				return true;
			}
		}
		return false;
	}

	private static function is_valid_story_consent( array $st ): bool {
		$c_stat  = sanitize_key( (string) ( $st['consent_status'] ?? '' ) );
		$c_notes = trim( (string) ( $st['consent_notes'] ?? '' ) );
		if ( in_array( $c_stat, [ 'yes', 'no' ], true ) ) {
			return true;
		}
		if ( 'context' === $c_stat ) {
			return $c_notes !== '';
		}
		return ! empty( $st['safeguarding_confirmed'] );
	}

	public static function build_story_meta( array $st, string $nation_name, string $program_name, string $host, string $location, array $ctx, int $nation_id = 0, int $zone_id = 0, int $church_id = 0 ): array {
		$c_stat = sanitize_key( (string) ( $st['consent_status'] ?? '' ) );
		$beats  = is_array( $st['structured_beats'] ?? null ) ? $st['structured_beats'] : [];
		$depth  = isset( $st['multiplication_depth'] ) ? (int) $st['multiplication_depth'] : 0;
		if ( $depth === 0 && ! empty( $beats['chain'] ) && is_array( $beats['chain'] ) ) {
			foreach ( $beats['chain'] as $g ) {
				if ( trim( (string) $g ) !== '' ) {
					$depth++;
				}
			}
		}
		return [
			'story_id'               => (int) ( $st['story_id'] ?? 0 ),
			'story_number'           => (int) ( $st['story_number'] ?? 1 ),
			'story_type'             => sanitize_key( (string) ( $st['story_type'] ?? '' ) ),
			'subject_role'           => sanitize_key( (string) ( $st['subject_role'] ?? '' ) ),
			'story_title'            => sanitize_text_field( (string) ( $st['story_title'] ?? '' ) ),
			'direct_quote'           => sanitize_textarea_field( (string) ( $st['direct_quote'] ?? '' ) ),
			'multiplication_depth'   => $depth,
			'structured_beats'       => $beats,
			'caption_text'           => (string) ( $st['caption'] ?? '' ),
			'checklist'              => $st['checklist'] ?? [],
			'consent_status'         => in_array( $c_stat, [ 'yes', 'no', 'context' ], true ) ? $c_stat : ( ! empty( $st['safeguarding_confirmed'] ) ? 'yes' : '' ),
			'consent_notes'          => sanitize_textarea_field( (string) ( $st['consent_notes'] ?? '' ) ),
			'safeguarding_confirmed' => self::is_valid_story_consent( $st ),
			'nation'                 => $nation_name,
			'nation_id'              => $nation_id > 0 ? $nation_id : (int) ( $st['nation_id'] ?? 0 ),
			'zone_id'                => $zone_id > 0 ? $zone_id : (int) ( $st['zone_id'] ?? 0 ),
			'church_id'              => $church_id > 0 ? $church_id : (int) ( $st['church_id'] ?? 0 ),
			'program_name'           => $program_name,
			'host'                   => $host,
			'location'               => $location,
			'user_name'              => $ctx['name'],
			'user_email'             => $ctx['email'],
		];
	}

	public static function handle_save_workshop( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		if ( empty( $ctx['canEnterRecords'] ) && empty( $ctx['isAdmin'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'View-Only Role: Regional, Continental, and Global leaders cannot enter or modify records.' ], 403 );
		}

		$idem_hit = self::check_idempotency_key( $request, 'workshop' );
		if ( null !== $idem_hit ) {
			return $idem_hit;
		}

		$nation_name = sanitize_text_field( (string) $request->get_param( 'nation' ) );
		if ( ! RbacGuard::can_edit_nation( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied for nation: ' . $nation_name ], 403 );
		}

		$nation_row = $wpdb->get_row( $wpdb->prepare( "SELECT id, name FROM {$wpdb->prefix}eemts_nations WHERE name = %s", $nation_name ) );
		if ( ! $nation_row ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid nation.' ], 400 );
		}

		$program_id = (int) $request->get_param( 'programId' );
		$prog_row   = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}eemts_programs WHERE id = %d", $program_id ) );
		if ( ! $prog_row ) {
			$prog_row = $wpdb->get_row( "SELECT * FROM {$wpdb->prefix}eemts_programs WHERE is_active = 1 ORDER BY id ASC LIMIT 1" );
		}
		if ( ! $prog_row ) {
			return new \WP_REST_Response( [ 'error' => 'No active program found.' ], 400 );
		}

		$mode         = sanitize_key( (string) ( $request->get_param( 'mode' ) ?: 'add' ) );
		$code         = sanitize_text_field( (string) $request->get_param( 'code' ) );
		$participants = max( 0, (int) $request->get_param( 'participants' ) );
		$status       = sanitize_text_field( (string) ( $request->get_param( 'status' ) ?: 'Scheduled' ) );
		$start_date   = sanitize_text_field( (string) $request->get_param( 'startDate' ) ) ?: null;
		$end_date     = sanitize_text_field( (string) $request->get_param( 'endDate' ) ) ?: null;
		foreach ( [ 'startDate', 'endDate' ] as $date_param ) {
			$bad_date = self::invalid_date_param( $request, $date_param );
			if ( null !== $bad_date ) {
				return $bad_date;
			}
		}

		if ( $start_date && $end_date && $end_date < $start_date ) {
			return new \WP_REST_Response( [ 'error' => 'End Date cannot be earlier than Start Date.' ], 400 );
		}

		$prog_cfg        = json_decode( (string) $prog_row->data_collection_config, true ) ?: [];
		$is_single_book  = ! empty( $prog_cfg['single_book_only'] )
			|| ( isset( $prog_cfg['secondary_per_trainee'] ) && (float) $prog_cfg['secondary_per_trainee'] <= 0.0 )
			|| trim( (string) ( $prog_cfg['secondary_material_name'] ?? '' ) ) === '';
		$primary_ratio   = isset( $prog_cfg['primary_per_trainee'] ) ? (float) $prog_cfg['primary_per_trainee'] : 1.0;
		$secondary_ratio = $is_single_book ? 0.0 : ( isset( $prog_cfg['secondary_per_trainee'] ) ? (float) $prog_cfg['secondary_per_trainee'] : 1.0 );

		$is_hfk        = self::is_hfk_program( $prog_row );
		$default_tb    = (int) round( $participants * $primary_ratio );
		$default_ab    = $is_single_book ? 0 : (int) round( $participants * $secondary_ratio );
		$tb_used_param = $request->get_param( 'tbUsed' );
		$ab_used_param = $request->get_param( 'abUsed' );
		$ab_impl       = ( $is_hfk && ! $is_single_book ) ? max( 0, (int) $request->get_param( 'abImpl' ) ) : 0;
		$trainee_paid  = ( 'Completed' === $status && ! $is_hfk ) ? max( 0, (int) $request->get_param( 'traineePaidBooks' ) ) : 0;

		$existing_ws_meta = [];
		if ( 'edit' === $mode && '' !== $code ) {
			$raw_ws_meta = (string) $wpdb->get_var( $wpdb->prepare( "SELECT custom_data_json FROM {$wpdb->prefix}eemts_workshops WHERE code = %s", $code ) );
			$existing_ws_meta = json_decode( $raw_ws_meta, true ) ?: [];
		}
		$existing_ws_meta['trainee_paid_books'] = $trainee_paid;
		$raw_ws_cf = $request->get_param( 'custom_fields' );
		if ( is_array( $raw_ws_cf ) ) {
			$cf_res = CustomFieldRegistry::validate_and_sanitize_values(
				'workshop',
				$raw_ws_cf,
				[ 'programId' => (int) $prog_row->id, 'nation' => $nation_name ]
			);
			if ( ! empty( $cf_res['errors'] ) ) {
				return new \WP_REST_Response( [ 'error' => reset( $cf_res['errors'] ), 'customFieldErrors' => $cf_res['errors'] ], 400 );
			}
			$existing_ws_meta['custom_fields'] = $cf_res['values'];
		}

		$ws_zone_id   = max( 0, (int) $request->get_param( 'zoneId' ) );
		$ws_host_str  = sanitize_text_field( (string) $request->get_param( 'host' ) );
		$ws_loc_str   = sanitize_text_field( (string) $request->get_param( 'location' ) );
		$ws_church_id = max( 0, (int) $request->get_param( 'churchId' ) );
		if ( $ws_church_id <= 0 && '' !== $ws_host_str ) {
			$ws_church_id = \EEMTS\Geography\JurisdictionManager::ensure_church_for_record( (int) $nation_row->id, $ws_zone_id, $ws_host_str, $ws_loc_str, [], $code );
		}

		if ( ! RbacGuard::can_access_subscope( $ctx, $ws_zone_id, $ws_church_id ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied: You can only record workshops within your assigned Local Church.' ], 403 );
		}

		$ws_coords = GisController::parse_optional_coords( $request->get_param( 'latitude' ), $request->get_param( 'longitude' ) );
		if ( ! empty( $ws_coords['error'] ) ) {
			return new \WP_REST_Response( [ 'error' => $ws_coords['error'] ], 400 );
		}

		$row_data = [
			'program_id'         => (int) $prog_row->id,
			'nation_id'          => (int) $nation_row->id,
			'zone_id'            => $ws_zone_id,
			'church_id'          => $ws_church_id,
			'start_date'         => $start_date,
			'end_date'           => $end_date,
			'host'               => sanitize_text_field( (string) $request->get_param( 'host' ) ),
			'location'           => sanitize_text_field( (string) $request->get_param( 'location' ) ),
			'latitude'           => $ws_coords['lat'],
			'longitude'          => $ws_coords['lng'],
			'churches'           => max( 0, (int) $request->get_param( 'churches' ) ),
			'participants_count' => $participants,
			'language'           => sanitize_text_field( (string) ( $request->get_param( 'language' ) ?: 'English (US)' ) ),
			'status'             => $status,
			'tb_used'            => 'Completed' === $status ? ( null !== $tb_used_param && '' !== $tb_used_param ? max( 0, (int) $tb_used_param ) : $default_tb ) : 0,
			'ab_used'            => ( 'Completed' === $status && ! $is_single_book ) ? ( null !== $ab_used_param && '' !== $ab_used_param ? max( 0, (int) $ab_used_param ) : $default_ab ) : 0,
			'ab_impl'            => ( 'Completed' === $status && $is_hfk && ! $is_single_book ) ? $ab_impl : 0,
			'cancel_reason'      => sanitize_textarea_field( (string) $request->get_param( 'reason' ) ),
			'custom_data_json'   => wp_json_encode( $existing_ws_meta ),
			'created_by_email'   => $ctx['email'],
		];

		$story_cfg = json_decode( (string) $prog_row->story_collection_config, true ) ?: [];
		$min_words = max( 0, (int) ( $story_cfg['min_words'] ?? 60 ) );
		$stories   = $request->get_param( 'stories' );
		if ( 'Completed' === $status ) {
			$existing_story_cnt = ( 'edit' === $mode && $code !== '' )
				? (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$wpdb->prefix}eemts_stories WHERE record_type = 'workshop' AND record_code = %s", $code ) )
				: 0;
			if ( $existing_story_cnt === 0 ) {
				$has_valid_new_story = false;
				if ( is_array( $stories ) ) {
					foreach ( $stories as $st ) {
						$cap_words = str_word_count( trim( (string) ( $st['caption'] ?? '' ) ) );
						$has_photo = self::has_uploaded_image( is_array( $st['files'] ?? null ) ? $st['files'] : [] );
						if ( $cap_words >= $min_words && $has_photo && self::is_valid_story_consent( $st ) ) {
							$has_valid_new_story = true;
							break;
						}
					}
				}
				if ( ! $has_valid_new_story ) {
					return new \WP_REST_Response( [ 'error' => "Story required before completion: Please provide a written story (at least {$min_words} words), at least 1 photo, and Photo/Video & Name Permission status (Yes, No, or Context)." ], 400 );
				}
			}
		}

		$w_table = $wpdb->prefix . 'eemts_workshops';
		if ( 'edit' === $mode && $code !== '' ) {
			$existing_ws = $wpdb->get_row( $wpdb->prepare( "SELECT nation_id, zone_id, church_id, status, created_by_email FROM {$w_table} WHERE code = %s", $code ) );
			if ( ! $existing_ws ) {
				return new \WP_REST_Response( [ 'error' => 'Workshop not found.' ], 404 );
			}
			if ( ! RbacGuard::can_access_subscope( $ctx, (int) ( $existing_ws->zone_id ?? 0 ), (int) ( $existing_ws->church_id ?? 0 ) ) ) {
				return new \WP_REST_Response( [ 'error' => 'Permission denied: This workshop belongs to another Local Church.' ], 403 );
			}
			$existing_nation = (string) $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_nations WHERE id = %d", (int) $existing_ws->nation_id ) );
			if ( $existing_nation !== '' && ! RbacGuard::can_edit_nation( $ctx, $existing_nation ) ) {
				return new \WP_REST_Response( [ 'error' => 'Permission denied to edit records belonging to ' . $existing_nation ], 403 );
			}
			$can_edit_any_in_nation = ! empty( $ctx['isAdmin'] )
				|| ! empty( $ctx['isContinentalCommsOrAdmin'] )
				|| in_array( $existing_nation ?: $nation_name, $ctx['ndNations'] ?? [], true );
			if ( ! $can_edit_any_in_nation && strtolower( trim( (string) $existing_ws->created_by_email ) ) !== strtolower( (string) $ctx['email'] ) ) {
				return new \WP_REST_Response( [ 'error' => 'You can only edit workshop records that you personally entered.' ], 403 );
			}
			unset( $row_data['created_by_email'] );
			$wpdb->update( $w_table, $row_data, [ 'code' => $code ] );
			RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'UPDATE_WORKSHOP', "Updated workshop {$code} ({$nation_name})." );
		} else {
			$gen = CodeGenerator::next_code( 'workshop', (int) $nation_row->id, (string) $prog_row->code_prefix );
			if ( isset( $gen['error'] ) ) {
				return new \WP_REST_Response( $gen, 500 );
			}
			$code             = (string) $gen['code'];
			$row_data['code'] = $code;
			$wpdb->insert( $w_table, $row_data );
			RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'CREATE_WORKSHOP', "Created workshop {$code} ({$nation_name})." );
		}

		if ( is_array( $stories ) ) {
			foreach ( $stories as $st ) {
				if ( ! is_array( $st ) ) {
					continue;
				}
				$files = is_array( $st['files'] ?? null ) ? $st['files'] : [];
				if ( ! empty( $files ) || ! empty( $st['caption'] ) || ! empty( $st['story_id'] ) ) {
					LocalMediaStore::save_story_bundle(
						'workshop',
						$code,
						(int) $prog_row->id,
						$files,
						self::build_story_meta( $st, $nation_name, (string) $prog_row->name, (string) $row_data['host'], (string) $row_data['location'], $ctx, (int) $nation_row->id, (int) $row_data['zone_id'], (int) $row_data['church_id'] )
					);
				}
			}
		}

		$prev_ws_status = isset( $existing_ws ) && $existing_ws ? (string) ( $existing_ws->status ?? '' ) : '';
		if ( 'Completed' === $status && 'Completed' !== $prev_ws_status ) {
			$nd_raw  = (string) $wpdb->get_var( $wpdb->prepare( "SELECT nd_email FROM {$wpdb->prefix}eemts_nations WHERE id = %d", (int) $nation_row->id ) );
			$nd_list = array_filter( self::parse_email_list( $nd_raw ), static fn( $e ) => $e !== strtolower( (string) $ctx['email'] ) );
			if ( ! empty( $nd_list ) ) {
				$z_nm   = (string) $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_zones WHERE id = %d", $ws_zone_id ) );
				$q_ex   = is_array( $stories ) && ! empty( $stories[0]['direct_quote'] ) ? (string) $stories[0]['direct_quote'] : '';
				$tpl_ms = EmailTemplate::build_milestone_story_email( $code, (string) $prog_row->name, (string) $row_data['host'], $z_nm, $nation_name, "{$participants} Trainees Equipped · {$row_data['churches']} Churches", $q_ex, PwaHandler::get_portal_url() );
				foreach ( $nd_list as $nd_em ) {
					try {
						SmtpMailer::send( $nd_em, $tpl_ms['subject'], $tpl_ms['html'], false, 'milestone_story', $tpl_ms['text'] );
					} catch ( \Throwable $mail_err ) {}
					try {
						PushNotificationService::notify_user_if_enabled(
							$nd_em,
							'pushMilestones',
							[
								'title' => "Workshop Completed ({$nation_name})",
								'body'  => "{$code}: {$participants} trainees equipped across {$row_data['churches']} churches.",
								'url'   => PwaHandler::get_portal_url(),
								'tag'   => 'eemts-ws-' . strtolower( $code ),
							]
						);
					} catch ( \Throwable $push_err ) {}
				}
			}
		}
		RollupEngine::refresh_bucket(
			RollupEngine::month_key( (string) ( $row_data['start_date'] ?? '' ) ),
			(int) $nation_row->id,
			$ws_zone_id,
			(int) $prog_row->id
		);
		$ws_out_payload = [ 'success' => true, 'code' => $code ];
		self::store_idempotency_response( $request, 'workshop', $ws_out_payload );
		return new \WP_REST_Response( $ws_out_payload, 200 );
	}

	public static function handle_save_implementation( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		if ( empty( $ctx['canEnterRecords'] ) && empty( $ctx['isAdmin'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'View-Only Role: Regional, Continental, and Global leaders cannot enter or modify records.' ], 403 );
		}

		$idem_hit = self::check_idempotency_key( $request, 'implementation' );
		if ( null !== $idem_hit ) {
			return $idem_hit;
		}

		$nation_name = sanitize_text_field( (string) $request->get_param( 'nation' ) );
		if ( ! RbacGuard::can_edit_nation( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied for nation: ' . $nation_name ], 403 );
		}
		$bad_email = self::invalid_email_param( $request, 'coordEmail' );
		if ( null !== $bad_email ) {
			return $bad_email;
		}

		$nation_row = $wpdb->get_row( $wpdb->prepare( "SELECT id, name FROM {$wpdb->prefix}eemts_nations WHERE name = %s", $nation_name ) );
		if ( ! $nation_row ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid nation.' ], 400 );
		}

		$program_id = (int) $request->get_param( 'programId' );
		$prog_row   = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}eemts_programs WHERE id = %d", $program_id ) );
		if ( ! $prog_row ) {
			$prog_row = $wpdb->get_row( "SELECT * FROM {$wpdb->prefix}eemts_programs WHERE is_active = 1 ORDER BY id ASC LIMIT 1" );
		}
		if ( ! $prog_row ) {
			return new \WP_REST_Response( [ 'error' => 'No active program found.' ], 400 );
		}

		$mode       = sanitize_key( (string) ( $request->get_param( 'mode' ) ?: 'add' ) );
		$code       = sanitize_text_field( (string) $request->get_param( 'code' ) );
		$status     = sanitize_text_field( (string) ( $request->get_param( 'status' ) ?: 'Scheduled' ) );
		$continuing = sanitize_text_field( (string) $request->get_param( 'continuing' ) );
		$start_date = sanitize_text_field( (string) $request->get_param( 'startDate' ) ) ?: null;
		$grad_date  = sanitize_text_field( (string) $request->get_param( 'distDate' ) ) ?: null;
		foreach ( [ 'startDate', 'distDate' ] as $date_param ) {
			$bad_date = self::invalid_date_param( $request, $date_param );
			if ( null !== $bad_date ) {
				return $bad_date;
			}
		}

		if ( $start_date && $grad_date && $grad_date < $start_date ) {
			return new \WP_REST_Response( [ 'error' => 'Graduation Date cannot be earlier than Start Date.' ], 400 );
		}
		if ( 'Graduated' === $status && ! in_array( $continuing, [ 'Yes', 'No' ], true ) ) {
			return new \WP_REST_Response( [ 'error' => 'Please indicate whether this church is continuing to the next semester (Yes or No).' ], 400 );
		}

		$is_hfk_impl        = self::is_hfk_program( $prog_row );
		$nat_issued_raw     = sanitize_text_field( (string) $request->get_param( 'materialsIssuedByNational' ) );
		$nat_issued_flag    = in_array( strtolower( $nat_issued_raw ), [ 'yes', 'y', '1', 'true' ], true ) ? 'Yes' : 'No';
		$raw_mat_issued     = max( 0, (int) $request->get_param( 'abIssued' ) );
		$raw_mat_used       = max( 0, (int) $request->get_param( 'abUsed' ) );
		$final_mat_issued   = $is_hfk_impl ? $raw_mat_issued : ( 'Yes' === $nat_issued_flag ? $raw_mat_issued : 0 );
		$final_mat_used     = $is_hfk_impl ? $raw_mat_used : 0;

		$existing_im_meta = [];
		if ( 'edit' === $mode && '' !== $code ) {
			$raw_im_meta = (string) $wpdb->get_var( $wpdb->prepare( "SELECT custom_data_json FROM {$wpdb->prefix}eemts_implementations WHERE code = %s", $code ) );
			$existing_im_meta = json_decode( $raw_im_meta, true ) ?: [];
		}
		$existing_im_meta['materials_issued_by_national'] = $is_hfk_impl ? ( $final_mat_issued > 0 ? 'Yes' : 'No' ) : $nat_issued_flag;
		$raw_im_cf = $request->get_param( 'custom_fields' );
		if ( is_array( $raw_im_cf ) ) {
			$cf_res = CustomFieldRegistry::validate_and_sanitize_values(
				'implementation',
				$raw_im_cf,
				[ 'programId' => (int) $prog_row->id, 'nation' => $nation_name ]
			);
			if ( ! empty( $cf_res['errors'] ) ) {
				return new \WP_REST_Response( [ 'error' => reset( $cf_res['errors'] ), 'customFieldErrors' => $cf_res['errors'] ], 400 );
			}
			$existing_im_meta['custom_fields'] = $cf_res['values'];
		}

		$im_zone_id   = max( 0, (int) $request->get_param( 'zoneId' ) );
		$im_church    = sanitize_text_field( (string) $request->get_param( 'church' ) );
		$im_loc       = sanitize_text_field( (string) $request->get_param( 'location' ) );
		$im_src_ws    = sanitize_text_field( (string) $request->get_param( 'sourceWorkshopCode' ) );
		$im_level_id  = max( 0, (int) $request->get_param( 'curriculumLevelId' ) );
		$im_church_id = max( 0, (int) $request->get_param( 'churchId' ) );
		if ( $im_church_id <= 0 && '' !== $im_church ) {
			$im_church_id = \EEMTS\Geography\JurisdictionManager::ensure_church_for_record(
				(int) $nation_row->id,
				$im_zone_id,
				$im_church,
				$im_loc,
				[
					'coord_name'  => sanitize_text_field( (string) $request->get_param( 'coordName' ) ),
					'coord_phone' => sanitize_text_field( (string) $request->get_param( 'coordPhone' ) ),
					'coord_email' => sanitize_email( (string) $request->get_param( 'coordEmail' ) ),
				],
				$im_src_ws
			);
		}

		if ( ! RbacGuard::can_access_subscope( $ctx, $im_zone_id, $im_church_id ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied: You can only record implementations within your assigned Local Church.' ], 403 );
		}

		$row_data = [
			'program_id'            => (int) $prog_row->id,
			'nation_id'             => (int) $nation_row->id,
			'zone_id'               => $im_zone_id,
			'church_id'             => $im_church_id,
			'source_workshop_code'  => $im_src_ws,
			'curriculum_level_id'   => $im_level_id,
			'church'                => $im_church,
			'location'              => sanitize_text_field( (string) $request->get_param( 'location' ) ),
			'coord_name'            => sanitize_text_field( (string) $request->get_param( 'coordName' ) ),
			'coord_phone'           => sanitize_text_field( (string) $request->get_param( 'coordPhone' ) ),
			'coord_email'           => sanitize_email( (string) $request->get_param( 'coordEmail' ) ),
			'semester'              => sanitize_text_field( (string) ( $request->get_param( 'semester' ) ?: '1' ) ),
			'language'              => sanitize_text_field( (string) ( $request->get_param( 'language' ) ?: 'English (US)' ) ),
			'status'                => $status,
			'start_date'            => $start_date,
			'grad_date'             => $grad_date,
			'target_participants'   => max( 0, (int) $request->get_param( 'targetChildren' ) ),
			'enrolled_participants' => max( 0, (int) $request->get_param( 'actualEnrolled' ) ),
			'grad_participants'     => in_array( $status, [ 'Scheduled', 'Currently Ongoing' ], true ) ? 0 : max( 0, (int) $request->get_param( 'gradChildren' ) ),
			'materials_issued'      => $final_mat_issued,
			'materials_used'        => $final_mat_used,
			'continuing'            => $continuing !== '' ? $continuing : null,
			'reason_text'           => sanitize_textarea_field( (string) $request->get_param( 'reason' ) ),
			'custom_data_json'      => wp_json_encode( $existing_im_meta ),
			'created_by_email'      => $ctx['email'],
		];

		$story_cfg = json_decode( (string) $prog_row->story_collection_config, true ) ?: [];
		$min_words = max( 0, (int) ( $story_cfg['min_words'] ?? 60 ) );
		$stories   = $request->get_param( 'stories' );
		if ( 'Graduated' === $status ) {
			$existing_story_cnt = ( 'edit' === $mode && $code !== '' )
				? (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$wpdb->prefix}eemts_stories WHERE record_type = 'implementation' AND record_code = %s", $code ) )
				: 0;
			if ( $existing_story_cnt === 0 ) {
				$has_valid_new_story = false;
				if ( is_array( $stories ) ) {
					foreach ( $stories as $st ) {
						$cap_words = str_word_count( trim( (string) ( $st['caption'] ?? '' ) ) );
						$has_photo = self::has_uploaded_image( is_array( $st['files'] ?? null ) ? $st['files'] : [] );
						if ( $cap_words >= $min_words && $has_photo && self::is_valid_story_consent( $st ) ) {
							$has_valid_new_story = true;
							break;
						}
					}
				}
				if ( ! $has_valid_new_story ) {
					return new \WP_REST_Response( [ 'error' => "Story required before graduation: Please provide a written story (at least {$min_words} words), at least 1 photo, and Photo/Video & Name Permission status (Yes, No, or Context)." ], 400 );
				}
			}
		}

		$i_table       = $wpdb->prefix . 'eemts_implementations';
		$existing_meta = [];
		if ( 'edit' === $mode && $code !== '' ) {
			$existing_impl = $wpdb->get_row( $wpdb->prepare( "SELECT nation_id, zone_id, church_id, created_by_email, custom_data_json FROM {$i_table} WHERE code = %s", $code ) );
			if ( ! $existing_impl ) {
				return new \WP_REST_Response( [ 'error' => 'Implementation not found.' ], 404 );
			}
			if ( ! RbacGuard::can_access_subscope( $ctx, (int) ( $existing_impl->zone_id ?? 0 ), (int) ( $existing_impl->church_id ?? 0 ) ) ) {
				return new \WP_REST_Response( [ 'error' => 'Permission denied: This implementation belongs to another Local Church.' ], 403 );
			}
			$existing_nation = (string) $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_nations WHERE id = %d", (int) $existing_impl->nation_id ) );
			if ( $existing_nation !== '' && ! RbacGuard::can_edit_nation( $ctx, $existing_nation ) ) {
				return new \WP_REST_Response( [ 'error' => 'Permission denied to edit records belonging to ' . $existing_nation ], 403 );
			}
			$can_edit_any_in_nation = ! empty( $ctx['isAdmin'] )
				|| ! empty( $ctx['isContinentalCommsOrAdmin'] )
				|| in_array( $existing_nation ?: $nation_name, $ctx['ndNations'] ?? [], true );
			if ( ! $can_edit_any_in_nation && strtolower( trim( (string) $existing_impl->created_by_email ) ) !== strtolower( (string) $ctx['email'] ) ) {
				return new \WP_REST_Response( [ 'error' => 'You can only edit church implementation records that you personally entered.' ], 403 );
			}
			$decoded_meta  = json_decode( (string) $existing_impl->custom_data_json, true );
			$existing_meta = is_array( $decoded_meta ) ? $decoded_meta : [];
			unset( $row_data['created_by_email'] );
			$wpdb->update( $i_table, $row_data, [ 'code' => $code ] );
			RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'UPDATE_IMPL', "Updated implementation {$code} ({$nation_name})." );
		} else {
			$gen = CodeGenerator::next_code( 'implementation', (int) $nation_row->id, (string) $prog_row->code_prefix );
			if ( isset( $gen['error'] ) ) {
				return new \WP_REST_Response( $gen, 500 );
			}
			$code             = (string) $gen['code'];
			$row_data['code'] = $code;
			$wpdb->insert( $i_table, $row_data );
			RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'CREATE_IMPL', "Created implementation {$code} ({$nation_name})." );
		}

		if ( is_array( $stories ) ) {
			foreach ( $stories as $st ) {
				if ( ! is_array( $st ) ) {
					continue;
				}
				$files = is_array( $st['files'] ?? null ) ? $st['files'] : [];
				if ( ! empty( $files ) || ! empty( $st['caption'] ) || ! empty( $st['story_id'] ) ) {
					LocalMediaStore::save_story_bundle(
						'implementation',
						$code,
						(int) $prog_row->id,
						$files,
						self::build_story_meta( $st, $nation_name, (string) $prog_row->name, (string) $row_data['church'], (string) $row_data['location'], $ctx, (int) $nation_row->id, (int) $row_data['zone_id'], (int) $row_data['church_id'] )
					);
				}
			}
		}

		// Idempotent Next-Semester Auto-Scheduling: create ONLY once per graduated parent record
		$created_next_code = (string) ( $existing_meta['next_semester_code'] ?? '' );
		if ( 'Graduated' === $status && 'Yes' === $continuing && $created_next_code === '' ) {
			$next_sem_val  = sanitize_text_field( (string) ( $request->get_param( 'nextSemester' ) ?: ( (int) $row_data['semester'] + 1 ) ) );
			$next_start    = sanitize_text_field( (string) $request->get_param( 'nextStartDate' ) ) ?: null;
			$next_dist     = sanitize_text_field( (string) $request->get_param( 'nextDistDate' ) ) ?: null;
			if ( $next_start && $next_dist && $next_dist < $next_start ) {
				$next_dist = null;
			}
			$next_gen = CodeGenerator::next_code( 'implementation', (int) $nation_row->id, (string) $prog_row->code_prefix );
			if ( ! isset( $next_gen['error'] ) ) {
				$created_next_code = (string) $next_gen['code'];
				$wpdb->insert(
					$i_table,
					[
						'code'                  => $created_next_code,
						'program_id'            => (int) $prog_row->id,
						'nation_id'             => (int) $nation_row->id,
						'zone_id'               => (int) $row_data['zone_id'],
						'church_id'             => (int) $row_data['church_id'],
						'source_workshop_code'  => (string) $row_data['source_workshop_code'],
						'curriculum_level_id'   => (int) $row_data['curriculum_level_id'],
						'church'                => $row_data['church'],
						'location'              => $row_data['location'],
						'coord_name'            => $row_data['coord_name'],
						'coord_phone'           => $row_data['coord_phone'],
						'coord_email'           => $row_data['coord_email'],
						'semester'              => $next_sem_val,
						'language'              => $row_data['language'],
						'status'                => 'Scheduled',
						'start_date'            => $next_start,
						'grad_date'             => $next_dist,
						'target_participants'   => max( 0, (int) $request->get_param( 'nextTargetChildren' ) ),
						'materials_issued'      => max( 0, (int) $request->get_param( 'nextAbIssued' ) ),
						'prev_children'         => (int) $row_data['grad_participants'],
						'prev_ab_count'         => (int) $row_data['materials_used'],
						'created_by_email'      => $ctx['email'],
					]
				);
				$existing_meta['next_semester_code'] = $created_next_code;
				$wpdb->update(
					$i_table,
					[ 'custom_data_json' => wp_json_encode( $existing_meta ) ],
					[ 'code' => $code ]
				);
				RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'AUTO_SCHEDULE_NEXT_SEM', "Auto-scheduled next-semester implementation {$created_next_code} from {$code} ({$nation_name})." );
			}
		}

		if ( 'Graduated' === $status ) {
			$nd_em = sanitize_email( (string) $wpdb->get_var( $wpdb->prepare( "SELECT nd_email FROM {$wpdb->prefix}eemts_nations WHERE id = %d", (int) $nation_row->id ) ) );
			if ( is_email( $nd_em ) && strtolower( $nd_em ) !== strtolower( (string) $ctx['email'] ) ) {
				$z_nm   = (string) $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_zones WHERE id = %d", $im_zone_id ) );
				$q_ex   = is_array( $stories ) && ! empty( $stories[0]['direct_quote'] ) ? (string) $stories[0]['direct_quote'] : '';
				$g_cnt  = (int) $row_data['grad_participants'];
				$tpl_ms = EmailTemplate::build_milestone_story_email( $code, (string) $prog_row->name, (string) $row_data['church'], $z_nm, $nation_name, "{$g_cnt} Graduated (Semester {$row_data['semester']})", $q_ex, PwaHandler::get_portal_url() );
				SmtpMailer::send( $nd_em, $tpl_ms['subject'], $tpl_ms['html'], false, 'milestone_story', $tpl_ms['text'] );
				try {
					PushNotificationService::notify_user_if_enabled(
						$nd_em,
						'pushMilestones',
						[
							'title' => "Class Graduated ({$nation_name})",
							'body'  => "{$code}: {$g_cnt} graduated in {$row_data['church']} (Semester {$row_data['semester']}).",
							'url'   => PwaHandler::get_portal_url(),
							'tag'   => 'eemts-impl-' . strtolower( $code ),
						]
					);
				} catch ( \Throwable $push_err ) {}
			}
		}
		RollupEngine::refresh_bucket(
			RollupEngine::month_key( (string) ( $row_data['start_date'] ?? '' ) ),
			(int) $nation_row->id,
			$im_zone_id,
			(int) $prog_row->id
		);
		if ( '' !== $created_next_code ) {
			RollupEngine::refresh_bucket(
				RollupEngine::month_key( $next_start ?? null ),
				(int) $nation_row->id,
				$im_zone_id,
				(int) $prog_row->id
			);
		}
		$im_out_payload = [
			'success'          => true,
			'code'             => $code,
			'nextSemesterCode' => $created_next_code,
		];
		self::store_idempotency_response( $request, 'implementation', $im_out_payload );
		return new \WP_REST_Response( $im_out_payload, 200 );
	}

	public static function handle_record_approval( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) || empty( $ctx['isLeaderOrAbove'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Approval requires leadership permissions.' ], 403 );
		}

		$type     = (string) $request->get_param( 'type' );
		$code     = sanitize_text_field( (string) $request->get_param( 'code' ) );
		$decision = sanitize_text_field( (string) $request->get_param( 'decision' ) );
		$table    = $wpdb->prefix . ( 'workshop' === $type ? 'eemts_workshops' : 'eemts_implementations' );

		$row = $wpdb->get_row( $wpdb->prepare( "SELECT id, nation_id, zone_id, church_id, custom_data_json FROM {$table} WHERE code = %s", $code ) );
		if ( ! $row ) {
			return new \WP_REST_Response( [ 'error' => 'Record not found.' ], 404 );
		}

		if ( ! RbacGuard::can_access_subscope( $ctx, (int) ( $row->zone_id ?? 0 ), (int) ( $row->church_id ?? 0 ) ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied: Record belongs to another Local Church.' ], 403 );
		}

		$nation_name = (string) $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_nations WHERE id = %d", (int) $row->nation_id ) );
		if ( empty( $ctx['isAdmin'] ) && empty( $ctx['isGlobal'] ) ) {
			$allowed = self::collect_allowed_nations( $ctx );
			if ( ! in_array( $nation_name, $allowed, true ) ) {
				return new \WP_REST_Response( [ 'error' => 'Outside your assigned jurisdiction.' ], 403 );
			}
		}

		$meta = json_decode( (string) $row->custom_data_json, true );
		if ( ! is_array( $meta ) ) {
			$meta = [];
		}
		$meta['approval_status'] = $decision;
		$meta['approved_by']     = $ctx['email'];
		$meta['approved_at']     = current_time( 'mysql' );

		$wpdb->update( $table, [ 'custom_data_json' => wp_json_encode( $meta ) ], [ 'id' => (int) $row->id ] );
		RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'APPROVE_RECORD', "Marked {$code} as {$decision}." );

		return new \WP_REST_Response( [ 'success' => true, 'code' => $code, 'approvalStatus' => $decision ], 200 );
	}

	public static function handle_record_status_update( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) || empty( $ctx['canEnterRecords'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Unauthorized to update record status.' ], 403 );
		}

		$type       = (string) $request->get_param( 'type' );
		$code       = sanitize_text_field( (string) $request->get_param( 'code' ) );
		$new_status = sanitize_text_field( (string) $request->get_param( 'status' ) );
		$table      = $wpdb->prefix . ( 'workshop' === $type ? 'eemts_workshops' : 'eemts_implementations' );
		$t_stories  = $wpdb->prefix . 'eemts_stories';

		$allowed_statuses = 'workshop' === $type
			? [ 'Scheduled', 'Completed', 'Cancelled' ]
			: [ 'Scheduled', 'Currently Ongoing', 'Graduated', 'Halted' ];
		if ( ! in_array( $new_status, $allowed_statuses, true ) ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid status.' ], 400 );
		}

		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE code = %s", $code ), ARRAY_A );
		if ( ! $row ) {
			return new \WP_REST_Response( [ 'error' => 'Record not found.' ], 404 );
		}
		if ( ! RbacGuard::can_access_subscope( $ctx, (int) ( $row['zone_id'] ?? 0 ), (int) ( $row['church_id'] ?? 0 ) ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied: Record belongs to another Local Church.' ], 403 );
		}

		$nation_name = (string) $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_nations WHERE id = %d", (int) $row['nation_id'] ) );
		$is_admin    = ! empty( $ctx['isAdmin'] );
		$editable    = (array) ( $ctx['editableNations'] ?? [] );
		if ( ! $is_admin && ! in_array( $nation_name, $editable, true ) ) {
			return new \WP_REST_Response( [ 'error' => 'Outside your editable nations.' ], 403 );
		}

		$meta       = json_decode( (string) ( $row['custom_data_json'] ?? '{}' ), true ) ?: [];
		$owner_mail = strtolower( trim( (string) ( $row['created_by_email'] ?? ( $meta['created_by_email'] ?? '' ) ) ) );
		$my_mail    = strtolower( trim( (string) ( $ctx['email'] ?? '' ) ) );
		$is_leader  = $is_admin || ! empty( $ctx['isContinentalCommsOrAdmin'] ) || in_array( $nation_name, (array) ( $ctx['ndNations'] ?? [] ), true );
		if ( ! $is_leader && $owner_mail !== '' && $owner_mail !== $my_mail ) {
			return new \WP_REST_Response( [ 'error' => 'You can only update your own records.' ], 403 );
		}

		if ( in_array( $new_status, [ 'Completed', 'Graduated' ], true ) ) {
			$story_cnt = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$t_stories} WHERE record_type = %s AND record_code = %s", $type, $code ) );
			if ( $story_cnt < 1 ) {
				return new \WP_REST_Response( [
					'requiresStory' => true,
					'recordType'    => $type,
					'recordCode'    => $code,
					'message'       => 'Please add at least 1 field story & photo before marking this record ' . $new_status . '.',
				], 200 );
			}
		}

		$update_cols = [ 'status' => $new_status ];
		if ( 'implementation' === $type && 'Graduated' === $new_status && (int) ( $row['grad_participants'] ?? 0 ) === 0 ) {
			$fallback_grad = max( (int) ( $row['enrolled_participants'] ?? 0 ), (int) ( $row['target_participants'] ?? 0 ) );
			if ( $fallback_grad > 0 ) {
				$update_cols['grad_participants'] = $fallback_grad;
			}
		}

		$wpdb->update( $table, $update_cols, [ 'id' => (int) $row['id'] ] );
		RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'QUICK_STATUS_UPDATE', "Updated {$code} status to {$new_status}." );

		return new \WP_REST_Response( [ 'success' => true, 'code' => $code, 'status' => $new_status ], 200 );
	}

	public static function handle_delete_record( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$type  = (string) $request->get_param( 'type' );
		$code  = sanitize_text_field( (string) $request->get_param( 'code' ) );
		$table = $wpdb->prefix . ( 'workshop' === $type ? 'eemts_workshops' : 'eemts_implementations' );

		$row = $wpdb->get_row( $wpdb->prepare( "SELECT id, nation_id, zone_id, church_id, program_id, start_date, %i AS place, created_by_email, custom_data_json FROM {$table} WHERE code = %s", 'workshop' === $type ? 'host' : 'church', $code ) );
		if ( ! $row ) {
			return new \WP_REST_Response( [ 'error' => 'Record not found.' ], 404 );
		}

		if ( ! RbacGuard::can_access_subscope( $ctx, (int) ( $row->zone_id ?? 0 ), (int) ( $row->church_id ?? 0 ) ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied: Record belongs to another Local Church.' ], 403 );
		}

		$nation_name = (string) $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_nations WHERE id = %d", (int) $row->nation_id ) );
		if ( ! RbacGuard::can_delete_in_nation( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Deletion requires National Director, National Communications Coordinator, Continental Communications Coordinator, or System Administrator approval.' ], 403 );
		}

		// No Self-Approval Rule: A user (other than System Admin) cannot approve their own deletion request
		$meta   = json_decode( (string) $row->custom_data_json, true ) ?: [];
		$req_by = strtolower( trim( (string) ( $meta['deletion_requested_by'] ?? '' ) ) );
		if ( empty( $ctx['isAdmin'] ) && ! empty( $meta['deletion_requested'] ) && $req_by !== '' && $req_by === strtolower( (string) $ctx['email'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Governance Rule: You cannot approve your own deletion request. Your National Director or Continental Administrator must approve it.' ], 403 );
		}

		// Transactional cascade delete: remove stories, media rows/files, story comments, and multiplication nodes.
		$t_stories     = $wpdb->prefix . 'eemts_stories';
		$t_media       = $wpdb->prefix . 'eemts_story_media';
		$t_mult        = $wpdb->prefix . 'eemts_multiplication_nodes';
		$story_ids     = array_values(
			array_filter(
				array_map(
					'intval',
					// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin table name.
					(array) $wpdb->get_col( $wpdb->prepare( "SELECT id FROM {$t_stories} WHERE record_type = %s AND record_code = %s", $type, $code ) )
				),
				static fn ( int $sid ): bool => $sid > 0
			)
		);
		$media_paths   = [];
		if ( ! empty( $story_ids ) ) {
			$ph          = implode( ',', array_fill( 0, count( $story_ids ), '%d' ) );
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- $ph is one %d per id.
			$media_paths = (array) $wpdb->get_col( $wpdb->prepare( "SELECT local_path FROM {$t_media} WHERE story_id IN ({$ph}) AND local_path <> ''", ...$story_ids ) );
		}

		$wpdb->query( 'START TRANSACTION' );
		try {
			if ( ! empty( $story_ids ) ) {
				StoryComments::delete_for_stories( $story_ids );
				$ph = implode( ',', array_fill( 0, count( $story_ids ), '%d' ) );
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- $ph is one %d per id.
				$wpdb->query( $wpdb->prepare( "DELETE FROM {$t_media} WHERE story_id IN ({$ph})", ...$story_ids ) );
				$wpdb->delete( $t_stories, [ 'record_type' => $type, 'record_code' => $code ], [ '%s', '%s' ] );
			}
			$wpdb->delete( $t_mult, [ 'record_type' => $type, 'record_code' => $code ], [ '%s', '%s' ] );
			$wpdb->delete( $table, [ 'id' => (int) $row->id ], [ '%d' ] );
			$wpdb->query( 'COMMIT' );
		} catch ( \Throwable $del_err ) {
			$wpdb->query( 'ROLLBACK' );
			throw $del_err;
		}

		// Clean up local media files strictly inside the protected story media root after commit.
		$media_root = wp_normalize_path( (string) realpath( LocalMediaStore::media_root() ) );
		if ( '' !== $media_root ) {
			$media_root = trailingslashit( $media_root );
			foreach ( $media_paths as $mpath ) {
				$real_m = wp_normalize_path( (string) realpath( (string) $mpath ) );
				if ( '' !== $real_m && 0 === strpos( $real_m, $media_root ) && is_file( $real_m ) ) {
					@unlink( $real_m );
				}
			}
		}

		RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'DELETE_' . strtoupper( $type ), "Deleted {$type} row {$code} ({$nation_name})." );
		RollupEngine::refresh_bucket(
			RollupEngine::month_key( (string) ( $row->start_date ?? '' ) ),
			(int) $row->nation_id,
			(int) ( $row->zone_id ?? 0 ),
			(int) ( $row->program_id ?? 0 )
		);
		if ( '' !== $req_by && is_email( $req_by ) && $req_by !== strtolower( (string) $ctx['email'] ) ) {
			$tpl_del = EmailTemplate::build_record_deletion_email( $type, $code, (string) ( $row->place ?? '' ), $nation_name, (string) $ctx['name'], 'Approved & Deleted', '', PwaHandler::get_portal_url() );
			SmtpMailer::send( $req_by, $tpl_del['subject'], $tpl_del['html'], false, 'record_deletion', $tpl_del['text'] );
		}

		return new \WP_REST_Response( [ 'success' => true, 'code' => $code ], 200 );
	}

	public static function handle_request_delete_record( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$type  = (string) $request->get_param( 'type' );
		$code  = sanitize_text_field( (string) $request->get_param( 'code' ) );
		$table = $wpdb->prefix . ( 'workshop' === $type ? 'eemts_workshops' : 'eemts_implementations' );

		$row = $wpdb->get_row( $wpdb->prepare( "SELECT id, nation_id, zone_id, church_id, program_id, start_date, %i AS place, created_by_email, custom_data_json FROM {$table} WHERE code = %s", 'workshop' === $type ? 'host' : 'church', $code ) );
		if ( ! $row ) {
			return new \WP_REST_Response( [ 'error' => 'Record not found.' ], 404 );
		}

		if ( ! RbacGuard::can_access_subscope( $ctx, (int) ( $row->zone_id ?? 0 ), (int) ( $row->church_id ?? 0 ) ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied: Record belongs to another Local Church.' ], 403 );
		}

		$nation_name = (string) $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_nations WHERE id = %d", (int) $row->nation_id ) );
		if ( ! RbacGuard::can_edit_nation( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied for ' . $nation_name ], 403 );
		}

		if ( empty( $ctx['isAdmin'] ) && strtolower( trim( (string) $row->created_by_email ) ) !== strtolower( (string) $ctx['email'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'You can only request deletion for records that you personally entered.' ], 403 );
		}

		$meta = json_decode( (string) $row->custom_data_json, true );
		if ( ! is_array( $meta ) ) {
			$meta = [];
		}
		$meta['deletion_requested']    = true;
		$meta['deletion_requested_by'] = (string) $ctx['email'];
		$meta['deletion_requested_at'] = current_time( 'mysql' );

		$wpdb->update( $table, [ 'custom_data_json' => wp_json_encode( $meta ) ], [ 'id' => (int) $row->id ] );
		RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'REQUEST_DELETE_' . strtoupper( $type ), "Requested deletion of {$type} {$code} ({$nation_name}) — awaiting approval." );
		$nd_em = sanitize_email( (string) $wpdb->get_var( $wpdb->prepare( "SELECT nd_email FROM {$wpdb->prefix}eemts_nations WHERE id = %d", (int) $row->nation_id ) ) );
		if ( is_email( $nd_em ) && strtolower( $nd_em ) !== strtolower( (string) $ctx['email'] ) ) {
			$tpl_del = EmailTemplate::build_record_deletion_email( $type, $code, (string) ( $row->place ?? '' ), $nation_name, (string) $ctx['name'], 'Pending Approval', '', PwaHandler::get_portal_url() );
			SmtpMailer::send( $nd_em, $tpl_del['subject'], $tpl_del['html'], false, 'record_deletion', $tpl_del['text'] );
		}

		return new \WP_REST_Response( [
			'success' => true,
			'code'    => $code,
			'message' => "Deletion request for {$code} submitted. Your National Director or National Communications Coordinator must approve it.",
		], 200 );
	}

	public static function handle_reject_delete_record( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$type  = (string) $request->get_param( 'type' );
		$code  = sanitize_text_field( (string) $request->get_param( 'code' ) );
		$table = $wpdb->prefix . ( 'workshop' === $type ? 'eemts_workshops' : 'eemts_implementations' );

		$row = $wpdb->get_row( $wpdb->prepare( "SELECT id, nation_id, zone_id, church_id, custom_data_json FROM {$table} WHERE code = %s", $code ) );
		if ( ! $row ) {
			return new \WP_REST_Response( [ 'error' => 'Record not found.' ], 404 );
		}

		if ( ! RbacGuard::can_access_subscope( $ctx, (int) ( $row->zone_id ?? 0 ), (int) ( $row->church_id ?? 0 ) ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied: Record belongs to another Local Church.' ], 403 );
		}

		$nation_name = (string) $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_nations WHERE id = %d", (int) $row->nation_id ) );
		if ( ! RbacGuard::can_delete_in_nation( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Approval permissions required.' ], 403 );
		}

		$meta = json_decode( (string) $row->custom_data_json, true );
		if ( ! is_array( $meta ) ) {
			$meta = [];
		}
		unset( $meta['deletion_requested'], $meta['deletion_requested_by'], $meta['deletion_requested_at'] );

		$wpdb->update( $table, [ 'custom_data_json' => wp_json_encode( $meta ) ], [ 'id' => (int) $row->id ] );
		RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'REJECT_DELETE_' . strtoupper( $type ), "Declined deletion request for {$type} {$code} ({$nation_name})." );

		return new \WP_REST_Response( [ 'success' => true, 'code' => $code ], 200 );
	}

	public static function handle_sync_all_stories_drive( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		if ( empty( $ctx['isAdmin'] ) && empty( $ctx['isGlobal'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Only Global leaders and System Administrators can run a full Google Drive story sync.' ], 403 );
		}
		$rl_key = 'eemts_sync_all_rl_' . md5( (string) $ctx['email'] );
		if ( (int) $request->get_param( 'offset' ) === 0 && get_transient( $rl_key ) ) {
			return new \WP_REST_Response( [ 'error' => 'A full Drive sync was started recently. Please wait a few minutes.' ], 429 );
		}
		if ( (int) $request->get_param( 'offset' ) === 0 ) {
			set_transient( $rl_key, 1, 300 );
		}
		if ( ! class_exists( '\EEMTS\Storage\DriveBackupWorker' ) ) {
			return new \WP_REST_Response( [ 'error' => 'Google Drive worker unavailable.' ], 500 );
		}

		$batch_size = max( 1, min( 10, (int) ( $request->get_param( 'batchSize' ) ?: 5 ) ) );
		$offset     = max( 0, (int) ( $request->get_param( 'offset' ) ?: 0 ) );
		$s_table    = $wpdb->prefix . 'eemts_stories';
		$m_table    = $wpdb->prefix . 'eemts_story_media';

		$rows = $wpdb->get_results(
			"SELECT id, caption_text, drive_folder_url, drive_folder_id FROM {$s_table} WHERE (drive_folder_url IS NOT NULL AND drive_folder_url != '') OR (drive_folder_id IS NOT NULL AND drive_folder_id != '') ORDER BY id DESC LIMIT 600"
		) ?: [];

		// One grouped count instead of a COUNT(*) per story (up to 600 queries).
		$media_counts = [];
		$story_ids    = array_map( static fn( $r ): int => (int) $r->id, (array) $rows );
		if ( ! empty( $story_ids ) ) {
			$sid_ph = implode( ',', array_fill( 0, count( $story_ids ), '%d' ) );
			foreach ( (array) $wpdb->get_results( $wpdb->prepare( "SELECT story_id, COUNT(*) AS cnt FROM {$m_table} WHERE story_id IN ({$sid_ph}) GROUP BY story_id", ...$story_ids ) ) as $mc ) {
				$media_counts[ (int) $mc->story_id ] = (int) $mc->cnt;
			}
		}

		$candidates = [];
		foreach ( $rows as $st ) {
			$sid     = (int) $st->id;
			$m_cnt   = $media_counts[ $sid ] ?? 0;
			$cap_raw = trim( (string) ( $st->caption_text ?? '' ) );
			$is_stub = '' === $cap_raw
				|| strpos( $cap_raw, 'Imported field story from Google Drive archive' ) === 0
				|| strpos( $cap_raw, 'Imported field testimony from Google Drive archive' ) === 0
				|| false !== strpos( $cap_raw, 'STORY CONTEXT' );
			if ( 0 === $m_cnt || $is_stub ) {
				$candidates[] = $sid;
			}
		}

		$total_pending  = count( $candidates );
		$slice          = array_slice( $candidates, $offset, $batch_size );
		$synced_stories = 0;
		$imported_media = 0;
		$updated_texts  = 0;

		foreach ( $slice as $sid ) {
			$res            = \EEMTS\Storage\DriveBackupWorker::ingest_story_folder( (int) $sid );
			$synced_stories++;
			$imported_media += (int) ( $res['imported_media'] ?? 0 );
			if ( ! empty( $res['updated_text'] ) ) {
				$updated_texts++;
			}
		}

		\EEMTS\Storage\DriveBackupWorker::deduplicate_story_media();
		\EEMTS\Storage\DriveBackupWorker::optimize_oversized_media_batch( 12 );
		$next_offset = $offset + $synced_stories;
		$remaining   = max( 0, $total_pending - $next_offset );

		return new \WP_REST_Response( [
			'success'       => true,
			'totalPending'  => $total_pending,
			'checked'       => $synced_stories,
			'nextOffset'    => $next_offset,
			'remaining'     => $remaining,
			'importedMedia' => $imported_media,
			'updatedTexts'  => $updated_texts,
			'message'       => $synced_stories > 0
				? sprintf( 'Synced %d Drive folder(s): imported %d story text(s) and %d media file(s).', $synced_stories, $updated_texts, $imported_media )
				: 'All linked Google Drive stories are up to date.',
		], 200 );
	}

	public static function handle_sync_story_drive( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$type = (string) $request->get_param( 'type' );
		$code = sanitize_text_field( (string) $request->get_param( 'code' ) );
		// 6.11 (S3): starting a Drive import changes the story, so it needs edit rights, not just read access.
		$sync_nation = self::record_nation_name( $type, $code );
		if ( '' === $sync_nation || ! RbacGuard::can_edit_nation( $ctx, $sync_nation ) ) {
			return new \WP_REST_Response( [ 'error' => 'Only editors of this nation can sync its stories from Google Drive.' ], 403 );
		}

		$s_table = $wpdb->prefix . 'eemts_stories';
		$stories = (array) $wpdb->get_results(
			$wpdb->prepare( "SELECT id FROM {$s_table} WHERE record_type = %s AND record_code = %s ORDER BY story_number ASC", $type, $code )
		);
		if ( empty( $stories ) ) {
			return new \WP_REST_Response( [ 'error' => 'No story record found for this event.' ], 404 );
		}

		$total_media = 0;
		$any_text    = false;
		$last_err    = '';
		foreach ( $stories as $st ) {
			$res = \EEMTS\Storage\DriveBackupWorker::ingest_story_folder( (int) $st->id );
			$total_media += (int) ( $res['imported_media'] ?? 0 );
			if ( ! empty( $res['updated_text'] ) ) {
				$any_text = true;
			}
			if ( ! empty( $res['error'] ) ) {
				$last_err = (string) $res['error'];
			}
		}

		if ( 0 === $total_media && ! $any_text && '' !== $last_err ) {
			return new \WP_REST_Response( [ 'error' => $last_err ], 400 );
		}

		$existing_total = (int) $wpdb->get_var(
			$wpdb->prepare(
				"SELECT COUNT(m.id) FROM {$wpdb->prefix}eemts_story_media m INNER JOIN {$s_table} s ON m.story_id = s.id WHERE s.record_type = %s AND s.record_code = %s",
				$type,
				$code
			)
		);
		if ( $total_media > 0 && $any_text ) {
			$msg = sprintf( 'Synced %d media file(s) and imported written story from Google Drive.', $total_media );
		} elseif ( $total_media > 0 ) {
			$msg = sprintf( 'Synced %d new media file(s) from Google Drive.', $total_media );
		} elseif ( $any_text ) {
			$msg = 'Imported written story from Google Drive.';
		} elseif ( $existing_total > 0 ) {
			$msg = sprintf( 'All Drive files are already synced (%d media file(s) in story).', $existing_total );
		} else {
			$msg = 'Drive folder checked — no new image, video, or text files were found.';
		}

		return new \WP_REST_Response( [
			'success'       => true,
			'importedMedia' => $total_media,
			'existingMedia' => $existing_total,
			'updatedText'   => $any_text,
			'message'       => $msg,
		], 200 );
	}

	public static function handle_get_story( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$type = (string) $request->get_param( 'type' );
		$code = sanitize_text_field( (string) $request->get_param( 'code' ) );

		if ( 'standalone' === $type ) {
			$parent_row = $wpdb->get_row(
				$wpdb->prepare(
					"SELECT s.program_id, s.location_label AS host_name, s.location_label AS location, s.zone_id, s.church_id,
					        s.story_date, s.story_category, s.status AS story_status, s.custom_data_json, s.created_by_email,
					        n.name AS nation_name, COALESCE(pr.name, 'General Field Ministry') AS program_name, COALESCE(pr.category, 'adult') AS program_category
					 FROM {$wpdb->prefix}eemts_stories s
					 INNER JOIN {$wpdb->prefix}eemts_nations n ON s.nation_id = n.id
					 LEFT JOIN {$wpdb->prefix}eemts_programs pr ON s.program_id = pr.id
					 WHERE s.record_type = 'standalone' AND s.record_code = %s LIMIT 1",
					$code
				)
			);
			if ( $parent_row && 'draft' === (string) ( $parent_row->story_status ?? 'published' ) ) {
				$viewer_em = strtolower( trim( (string) $ctx['email'] ) );
				$author_em = strtolower( trim( (string) ( $parent_row->created_by_email ?? '' ) ) );
				if ( $viewer_em !== $author_em && empty( $ctx['isAdmin'] ) && ! RbacGuard::can_edit_nation( $ctx, (string) $parent_row->nation_name ) ) {
					return new \WP_REST_Response( [ 'error' => 'Draft stories are private until published.' ], 403 );
				}
			}
		} else {
			$parent_table = $wpdb->prefix . ( 'workshop' === $type ? 'eemts_workshops' : 'eemts_implementations' );
			$host_col     = 'workshop' === $type ? 'host' : 'church';
			$parent_row   = $wpdb->get_row(
				$wpdb->prepare(
					"SELECT p.program_id, p.{$host_col} AS host_name, p.location, p.zone_id, p.church_id, n.name AS nation_name,
					        pr.name AS program_name, pr.category AS program_category
					 FROM {$parent_table} p
					 INNER JOIN {$wpdb->prefix}eemts_nations n ON p.nation_id = n.id
					 LEFT JOIN {$wpdb->prefix}eemts_programs pr ON p.program_id = pr.id
					 WHERE p.code = %s",
					$code
				)
			);
		}
		if ( ! $parent_row ) {
			return new \WP_REST_Response( [ 'error' => 'Parent record not found.' ], 404 );
		}
		$nation_name = (string) $parent_row->nation_name;
		if ( empty( $ctx['isAdmin'] ) && empty( $ctx['isGlobal'] ) ) {
			$allowed = self::collect_allowed_nations( $ctx );
			if ( ! in_array( $nation_name, $allowed, true ) ) {
				return new \WP_REST_Response( [ 'error' => 'Access denied for this nation.' ], 403 );
			}
		}

		$s_table = $wpdb->prefix . 'eemts_stories';
		$m_table = $wpdb->prefix . 'eemts_story_media';

		$stories = $wpdb->get_results(
			$wpdb->prepare( "SELECT * FROM {$s_table} WHERE record_type = %s AND record_code = %s ORDER BY story_number ASC", $type, $code )
		);

		// Queue background Drive ingest if un-synced so Read Story modal opens instantaneously (< 50ms)
		if ( class_exists( '\EEMTS\Storage\DriveBackupWorker' ) ) {
			foreach ( (array) $stories as $st_check ) {
				$has_drive_ref = ! empty( $st_check->drive_folder_url ) || ! empty( $st_check->drive_folder_id );
				if ( ! $has_drive_ref ) {
					continue;
				}
				$m_cnt   = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$m_table} WHERE story_id = %d", (int) $st_check->id ) );
				$cap_raw = trim( (string) ( $st_check->caption_text ?? '' ) );
				$is_stub = '' === $cap_raw
					|| strpos( $cap_raw, 'Imported field story from Google Drive archive' ) === 0
					|| strpos( $cap_raw, 'Imported field testimony from Google Drive archive' ) === 0
					|| false !== strpos( $cap_raw, 'STORY CONTEXT' );
				if ( 0 === $m_cnt || $is_stub ) {
					\EEMTS\Storage\DriveBackupWorker::enqueue_folder_ingest( (int) $st_check->id );
				}
			}
		}

		// 6.11: editors see Drive and Sync; the national team sees comments (STORIES_MAGAZINE_SPEC §4.2, §5.1).
		$can_edit_nation = RbacGuard::can_edit_nation( $ctx, $nation_name );
		$covered_nations = self::collect_allowed_nations( $ctx );
		$open_by_story   = StoryComments::open_counts( array_map( static fn( $s ): int => (int) $s->id, (array) $stories ) );

		$out = [];
		foreach ( (array) $stories as $st ) {
			if ( class_exists( '\EEMTS\Storage\DriveBackupWorker' ) ) {
				\EEMTS\Storage\DriveBackupWorker::deduplicate_story_media( (int) $st->id );
			}
			$raw_files   = $wpdb->get_results(
				$wpdb->prepare( "SELECT id, file_name, local_path, local_url, mime_type, photo_caption, is_cover, width, height, drive_file_id, file_size, backup_status FROM {$m_table} WHERE story_id = %d ORDER BY is_cover DESC, id ASC", (int) $st->id )
			);
			$files       = [];
			$seen_m_keys = [];
			foreach ( (array) $raw_files as $rf ) {
				$dfid = trim( (string) ( $rf->drive_file_id ?? '' ) );
				$lurl = trim( (string) ( $rf->local_url ?? '' ) );
				$msig = strtolower( trim( (string) ( $rf->mime_type ?? '' ) ) ) . '|' . (int) ( $rf->file_size ?? 0 );
				$k1   = '' !== $dfid ? 'fid:' . $dfid : '';
				$k2   = '' !== $lurl ? 'url:' . $lurl : '';
				$k3   = (int) ( $rf->file_size ?? 0 ) > 0 ? 'sig:' . $msig : '';
				if ( ( '' !== $k1 && isset( $seen_m_keys[ $k1 ] ) ) || ( '' !== $k2 && isset( $seen_m_keys[ $k2 ] ) ) || ( '' !== $k3 && isset( $seen_m_keys[ $k3 ] ) ) ) {
					continue;
				}
				if ( '' !== $k1 ) $seen_m_keys[ $k1 ] = true;
				if ( '' !== $k2 ) $seen_m_keys[ $k2 ] = true;
				if ( '' !== $k3 ) $seen_m_keys[ $k3 ] = true;
				$files[] = $rf;
			}
			$beats_gs    = json_decode( (string) ( $st->structured_beats_json ?? '' ), true ) ?: [];
			$doc_auth_gs = trim( (string) ( $beats_gs['submittedBy'] ?? '' ) );
			if ( '' === $doc_auth_gs && class_exists( '\EEMTS\Storage\DriveBackupWorker' ) ) {
				$doc_auth_gs = \EEMTS\Storage\DriveBackupWorker::extract_submitted_by_from_text( (string) ( $st->caption_text ?? '' ) );
			}
			$generic_gs  = [ 'hello', 'info', 'admin', 'support', 'noreply', 'no-reply', 'contact', 'office', 'mail', 'system', 'wp-admin' ];
			$sub_em_gs   = strtolower( trim( (string) ( $st->created_by_email ?? '' ) ) );
			$em_pref_gs  = ( '' !== $sub_em_gs && false !== strpos( $sub_em_gs, '@' ) ) ? trim( explode( '@', $sub_em_gs )[0] ) : '';
			$sub_name_gs = ( '' !== $doc_auth_gs && ! in_array( strtolower( $doc_auth_gs ), $generic_gs, true ) )
				? $doc_auth_gs
				: ( '' !== $sub_em_gs ? (string) $wpdb->get_var( $wpdb->prepare( "SELECT full_name FROM {$wpdb->prefix}eemts_users WHERE email = %s LIMIT 1", $sub_em_gs ) ) : '' );
			if ( '' === trim( $sub_name_gs ) || in_array( strtolower( trim( $sub_name_gs ) ), $generic_gs, true ) ) {
				$sub_name_gs = ( '' !== $em_pref_gs && ! in_array( $em_pref_gs, $generic_gs, true ) )
					? ucwords( str_replace( [ '.', '_', '-' ], ' ', $em_pref_gs ) )
					: 'EE Field Team';
			}
			$can_comment  = RbacGuard::can_comment_on_story( $ctx, $nation_name, (int) ( $parent_row->zone_id ?? 0 ), (int) ( $parent_row->church_id ?? 0 ), (string) ( $st->created_by_email ?? '' ), $covered_nations );
			$media_hidden = 'no' === strtolower( (string) ( $st->consent_status ?? '' ) ) && ! $can_edit_nation;
			$out[]        = [
				'story_id'             => (int) $st->id,
				'can_comment'          => $can_comment,
				'open_comments'        => $can_comment ? (int) ( $open_by_story[ (int) $st->id ] ?? 0 ) : 0,
				'media_hidden'         => $media_hidden,
				'story_date'           => substr( trim( (string) ( $st->created_at ?? '' ) ), 0, 10 ),
				'submitted_by'         => $sub_name_gs,
				'story_number'         => (int) $st->story_number,
				'story_type'           => (string) ( $st->story_type ?? '' ),
				'subject_role'         => (string) ( $st->subject_role ?? '' ),
				'story_title'          => (string) ( $st->story_title ?? '' ),
				'direct_quote'         => (string) ( $st->direct_quote ?? '' ),
				'multiplication_depth' => (int) ( $st->multiplication_depth ?? 0 ),
				'structured_beats'     => json_decode( (string) ( $st->structured_beats_json ?? '' ), true ) ?: [],
				'caption'              => class_exists( '\EEMTS\Storage\DriveBackupWorker' ) ? \EEMTS\Storage\DriveBackupWorker::clean_extracted_story_text( (string) $st->caption_text ) : (string) $st->caption_text,
				'checklist'            => json_decode( (string) $st->checklist_json, true ) ?: [],
				'consent_status'       => (string) ( $st->consent_status ?? ( ! empty( $st->safeguarding_confirmed ) ? 'yes' : 'yes' ) ),
				'consent_notes'        => (string) ( $st->consent_notes ?? '' ),
				'drive_folder_url'     => $can_edit_nation ? (string) $st->drive_folder_url : '',
				'backup_status'        => (string) $st->backup_status,
				'media_files'          => $media_hidden ? [] : array_map( static function ( $f ): array {
					return [
						'id'            => (int) $f->id,
						'name'          => (string) $f->file_name,
						'url'           => LocalMediaStore::client_url( $f ),
						'mime_type'     => (string) $f->mime_type,
						'photo_caption' => (string) ( $f->photo_caption ?? '' ),
						'is_cover'      => ! empty( $f->is_cover ),
						'width'         => (int) ( $f->width ?? 0 ),
						'height'        => (int) ( $f->height ?? 0 ),
						'backup_status' => (string) $f->backup_status,
					];
				}, (array) $files ),
			];
		}

		return new \WP_REST_Response( [
			'success' => true,
			'parent'  => [
				'type'             => $type,
				'code'             => $code,
				'nation'           => $nation_name,
				'host'             => (string) ( $parent_row->host_name ?? '' ),
				'location'         => (string) ( $parent_row->location ?? '' ),
				'program_id'       => (int) ( $parent_row->program_id ?? 0 ),
				'program_name'     => (string) ( $parent_row->program_name ?? '' ),
				'program_category' => (string) ( $parent_row->program_category ?? 'adult' ),
				'story_category'   => (string) ( $parent_row->story_category ?? '' ),
				'story_date'       => (string) ( $parent_row->story_date ?? '' ),
				'story_status'     => (string) ( $parent_row->story_status ?? 'published' ),
				'custom_fields'    => ( static function () use ( $parent_row ) {
					$dec = json_decode( (string) ( $parent_row->custom_data_json ?? '' ), true );
					return is_array( $dec['custom_fields'] ?? null ) ? $dec['custom_fields'] : new \stdClass();
				} )(),
				'can_edit'         => $can_edit_nation,
			],
			'stories' => $out,
		], 200 );
	}

	/**
	 * Dedicated endpoint to save or update EE Story Studio bundles on an existing Workshop or Implementation
	 * WITHOUT touching or overwriting any fields on the parent record.
	 */
	public static function handle_save_stories( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		if ( empty( $ctx['canEnterRecords'] ) && empty( $ctx['isAdmin'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'View-Only Role: You do not have permission to add or edit stories.' ], 403 );
		}

		$type         = (string) $request->get_param( 'type' );
		$code         = sanitize_text_field( (string) $request->get_param( 'code' ) );

		$idem_hit = self::check_idempotency_key( $request, 'stories_' . $type . '_' . $code );
		if ( null !== $idem_hit ) {
			return $idem_hit;
		}
		$parent_table = $wpdb->prefix . ( 'workshop' === $type ? 'eemts_workshops' : 'eemts_implementations' );
		$host_col     = 'workshop' === $type ? 'host' : 'church';

		$parent = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT p.id, p.program_id, p.nation_id, p.zone_id, p.church_id, p.{$host_col} AS host_name, p.location, p.created_by_email,
				        n.name AS nation_name, pr.name AS program_name, pr.story_collection_config
				 FROM {$parent_table} p
				 INNER JOIN {$wpdb->prefix}eemts_nations n ON p.nation_id = n.id
				 LEFT JOIN {$wpdb->prefix}eemts_programs pr ON p.program_id = pr.id
				 WHERE p.code = %s",
				$code
			)
		);
		if ( ! $parent ) {
			return new \WP_REST_Response( [ 'error' => 'Parent record not found.' ], 404 );
		}

		$nation_name = (string) $parent->nation_name;
		if ( ! RbacGuard::can_edit_nation( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied for nation: ' . $nation_name ], 403 );
		}

		$can_edit_any_in_nation = ! empty( $ctx['isAdmin'] )
			|| ! empty( $ctx['isContinentalCommsOrAdmin'] )
			|| in_array( $nation_name, $ctx['ndNations'] ?? [], true );
		if ( ! $can_edit_any_in_nation && strtolower( trim( (string) $parent->created_by_email ) ) !== strtolower( (string) $ctx['email'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'You can only add or edit stories on records that you personally entered.' ], 403 );
		}

		$stories = $request->get_param( 'stories' );
		if ( ! is_array( $stories ) || empty( $stories ) ) {
			return new \WP_REST_Response( [ 'error' => 'No story updates provided.' ], 400 );
		}

		$story_cfg = json_decode( (string) ( $parent->story_collection_config ?? '' ), true ) ?: [];
		$min_words = max( 0, (int) ( $story_cfg['min_words'] ?? 60 ) );
		$saved     = 0;

		foreach ( $stories as $st ) {
			if ( ! is_array( $st ) ) {
				continue;
			}
			$story_id = (int) ( $st['story_id'] ?? 0 );
			$files    = is_array( $st['files'] ?? null ) ? $st['files'] : [];
			$caption  = trim( (string) ( $st['caption'] ?? '' ) );

			if ( $story_id <= 0 ) {
				if ( str_word_count( $caption ) < $min_words ) {
					return new \WP_REST_Response( [ 'error' => "Written story must contain at least {$min_words} words." ], 400 );
				}
				if ( ! self::has_uploaded_image( $files ) ) {
					return new \WP_REST_Response( [ 'error' => 'Please upload at least one photo for this story.' ], 400 );
				}
				if ( ! self::is_valid_story_consent( $st ) ) {
					return new \WP_REST_Response( [ 'error' => 'Please select a Photo/Video & Name Permission option (Yes, No, or Conditional Context with details).' ], 400 );
				}
			}

			if ( ! empty( $files ) || $caption !== '' || $story_id > 0 ) {
				$meta = self::build_story_meta(
					$st,
					$nation_name,
					(string) ( $parent->program_name ?: '' ),
					(string) ( $parent->host_name ?: '' ),
					(string) ( $parent->location ?: '' ),
					$ctx,
					(int) ( $parent->nation_id ?? 0 ),
					(int) ( $parent->zone_id ?? 0 ),
					(int) ( $parent->church_id ?? 0 )
				);
				$res = LocalMediaStore::save_story_bundle(
					$type,
					$code,
					(int) $parent->program_id,
					$files,
					$meta
				);
				if ( isset( $res['error'] ) ) {
					return new \WP_REST_Response( $res, 400 );
				}
				$saved++;
			}
		}

		RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'SAVE_STORIES', "Saved {$saved} EE Story Studio bundle(s) for {$type} {$code} ({$nation_name})." );

		$st_out_payload = [ 'success' => true, 'code' => $code, 'saved' => $saved ];
		self::store_idempotency_response( $request, 'stories_' . $type . '_' . $code, $st_out_payload );
		return new \WP_REST_Response( $st_out_payload, 200 );
	}

	/**
	 * 6.9.6 (audit P2-8): story photos and videos can arrive as multipart/form-data instead of base64
	 * inside JSON. The client sends the usual JSON body as a `payload` field and each file as its own
	 * part, named by the file entry's `upload` key. This unpacks it before any handler runs, so the
	 * story, workshop and implementation routes read `stories` exactly as before.
	 *
	 * @param mixed            $result
	 * @param \WP_REST_Server  $server
	 * @param \WP_REST_Request $request
	 * @return mixed
	 */
	public static function unpack_multipart_payload( $result, $server, $request ) {
		if ( null !== $result || ! ( $request instanceof \WP_REST_Request ) || 'POST' !== strtoupper( (string) $request->get_method() ) ) {
			return $result;
		}
		if ( strpos( (string) $request->get_route(), '/eemts/v1/' ) !== 0 ) {
			return $result;
		}
		if ( false === stripos( (string) $request->get_header( 'Content-Type' ), 'multipart/form-data' ) ) {
			return $result;
		}
		$payload = $request->get_param( 'payload' );
		$decoded = is_string( $payload ) ? json_decode( $payload, true ) : null;
		if ( ! is_array( $decoded ) ) {
			return $result;
		}
		$failed  = [];
		$decoded = self::attach_upload_parts( $decoded, (array) $request->get_file_params(), $failed );
		if ( ! empty( $failed ) ) {
			return new \WP_Error(
				'eemts_upload_failed',
				'A photo or video could not be uploaded (it may be larger than this server accepts). Please try a smaller file.',
				[ 'status' => 413, 'files' => $failed ]
			);
		}
		foreach ( $decoded as $key => $value ) {
			if ( is_string( $key ) && 'payload' !== $key ) {
				$request->set_param( $key, $value );
			}
		}
		return $result;
	}

	/**
	 * Swaps each story file's `upload` key for the temp path of that uploaded part. A temp path is
	 * only ever set here: one sent by the client is removed, and LocalMediaStore also refuses any
	 * path that is not an HTTP upload of this request.
	 *
	 * @param array<string, mixed> $body
	 * @param array<string, mixed> $parts  get_file_params()
	 * @param list<string>         $failed Receives the names of parts that did not arrive.
	 * @return array<string, mixed>
	 */
	public static function attach_upload_parts( array $body, array $parts, array &$failed = [] ): array {
		if ( ! is_array( $body['stories'] ?? null ) ) {
			return $body;
		}
		foreach ( $body['stories'] as $si => $st ) {
			if ( ! is_array( $st ) || ! is_array( $st['files'] ?? null ) ) {
				continue;
			}
			$files = [];
			foreach ( $st['files'] as $file ) {
				if ( ! is_array( $file ) ) {
					continue;
				}
				unset( $file['tmp_path'] );
				$key = isset( $file['upload'] ) ? (string) $file['upload'] : '';
				unset( $file['upload'] );
				if ( '' !== $key ) {
					$part = $parts[ $key ] ?? null;
					if ( ! is_array( $part ) || (int) ( $part['error'] ?? UPLOAD_ERR_NO_FILE ) !== UPLOAD_ERR_OK || empty( $part['tmp_name'] ) || ! is_string( $part['tmp_name'] ) ) {
						$failed[] = $key;
						continue;
					}
					$file['tmp_path'] = $part['tmp_name'];
					if ( empty( $file['filename'] ) ) {
						$file['filename'] = (string) ( $part['name'] ?? '' );
					}
					unset( $file['base64'] );
				}
				$files[] = $file;
			}
			$body['stories'][ $si ]['files'] = $files;
		}
		return $body;
	}

	public static function handle_delete_story_media( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$media_id = (int) $request->get_param( 'media_id' );

		// Verify caller has edit permission for the parent record's nation
		$story_row = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT s.record_type, s.record_code, s.status, s.zone_id, s.church_id FROM {$wpdb->prefix}eemts_story_media m
				 INNER JOIN {$wpdb->prefix}eemts_stories s ON m.story_id = s.id
				 WHERE m.id = %d",
				$media_id
			)
		);
		if ( ! $story_row ) {
			return new \WP_REST_Response( [ 'error' => 'Media file not found.' ], 404 );
		}
		$rtype       = strtolower( (string) ( $story_row->record_type ?? '' ) );
		$nation_name = self::record_nation_name( $rtype, (string) $story_row->record_code );
		if ( '' === $nation_name || ! RbacGuard::can_edit_nation( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied to delete media in ' . $nation_name ], 403 );
		}
		$subscope = self::resolve_story_subscope(
			$rtype,
			(string) $story_row->record_code,
			(int) ( $story_row->zone_id ?? 0 ),
			(int) ( $story_row->church_id ?? 0 )
		);
		if ( ! RbacGuard::can_access_subscope( $ctx, $subscope['zone_id'], $subscope['church_id'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied for this sub-scope.' ], 403 );
		}
		if ( 'standalone' === $rtype ) {
			$is_archived = 'archived' === strtolower( (string) ( $story_row->status ?? '' ) ) ? 1 : 0;
		} else {
			$parent_table = $wpdb->prefix . ( 'workshop' === $rtype ? 'eemts_workshops' : 'eemts_implementations' );
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin table name.
			$is_archived  = (int) $wpdb->get_var( $wpdb->prepare( "SELECT comms_archived FROM {$parent_table} WHERE code = %s", (string) $story_row->record_code ) );
		}
		if ( $is_archived === 1 && empty( $ctx['isAdmin'] ) && empty( $ctx['isComms'] ) && empty( $ctx['isNationalDirector'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'This story has been reviewed and archived by Communications and its media is locked.' ], 403 );
		}

		$ok = LocalMediaStore::delete_media_item( $media_id );
		if ( ! $ok ) {
			return new \WP_REST_Response( [ 'error' => 'Media file not found.' ], 404 );
		}
		RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'DELETE_STORY_MEDIA', "Deleted story media ID #{$media_id}." );
		return new \WP_REST_Response( [ 'success' => true ], 200 );
	}

	/**
	 * Resolves the effective zone_id and church_id for a story, reading from the parent
	 * workshop/implementation record when available so historical stories with 0/0 still
	 * enforce accurate sub-scope access.
	 *
	 * @return array{zone_id: int, church_id: int}
	 */
	private static function resolve_story_subscope( string $record_type, string $record_code, int $story_zone_id, int $story_church_id ): array {
		global $wpdb;
		$rtype = strtolower( trim( $record_type ) );
		if ( 'standalone' === $rtype || '' === trim( $record_code ) || ! isset( $wpdb ) ) {
			return [ 'zone_id' => $story_zone_id, 'church_id' => $story_church_id ];
		}
		$parent_table = $wpdb->prefix . ( ( 'implementation' === $rtype || 'impl' === $rtype ) ? 'eemts_implementations' : 'eemts_workshops' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin table name.
		$parent_sub = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT zone_id, church_id FROM {$parent_table} WHERE code = %s LIMIT 1",
				$record_code
			),
			ARRAY_A
		);
		$p_zone   = is_array( $parent_sub ) ? (int) ( $parent_sub['zone_id'] ?? 0 ) : ( is_object( $parent_sub ) ? (int) ( $parent_sub->zone_id ?? 0 ) : 0 );
		$p_church = is_array( $parent_sub ) ? (int) ( $parent_sub['church_id'] ?? 0 ) : ( is_object( $parent_sub ) ? (int) ( $parent_sub->church_id ?? 0 ) : 0 );
		return [
			'zone_id'   => $p_zone > 0 ? $p_zone : $story_zone_id,
			'church_id' => $p_church > 0 ? $p_church : $story_church_id,
		];
	}

	/**
	 * Streams protected field-story media to signed-in portal users. Enforces nation coverage,
	 * subscope access, draft ownership/edit rights, and Child Safeguarding consent='no' checks.
	 */
	public static function handle_stream_media( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$viewer = self::media_viewer_email( $request );
		$ctx    = '' !== $viewer ? RbacGuard::build_context_for_email( $viewer ) : [ 'error' => 'Not authenticated.' ];
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Not authenticated.' ], 401 );
		}
		$mid = (int) $request->get_param( 'id' );
		$row = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT m.local_path, m.mime_type, s.record_type, s.record_code, s.consent_status,
				        s.status, s.created_by_email, s.zone_id, s.church_id
				 FROM {$wpdb->prefix}eemts_story_media m
				 INNER JOIN {$wpdb->prefix}eemts_stories s ON m.story_id = s.id
				 WHERE m.id = %d LIMIT 1",
				$mid
			)
		);
		if ( ! $row || '' === (string) $row->local_path ) {
			return new \WP_REST_Response( [ 'error' => 'Media not found.' ], 404 );
		}
		$nation = self::record_nation_name( (string) $row->record_type, (string) $row->record_code );
		if ( ! self::ctx_covers_nation( $ctx, $nation ) ) {
			return new \WP_REST_Response( [ 'error' => 'Access denied for this nation.' ], 403 );
		}
		$subscope = self::resolve_story_subscope(
			(string) $row->record_type,
			(string) $row->record_code,
			(int) ( $row->zone_id ?? 0 ),
			(int) ( $row->church_id ?? 0 )
		);
		if ( ! RbacGuard::can_access_subscope( $ctx, $subscope['zone_id'], $subscope['church_id'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Access denied for this sub-scope.' ], 403 );
		}
		if ( 'draft' === strtolower( trim( (string) ( $row->status ?? '' ) ) ) ) {
			$viewer_em = strtolower( trim( (string) ( $ctx['email'] ?? '' ) ) );
			$author_em = strtolower( trim( (string) ( $row->created_by_email ?? '' ) ) );
			if ( ( '' === $viewer_em || $viewer_em !== $author_em ) && empty( $ctx['isAdmin'] ) && ! RbacGuard::can_edit_nation( $ctx, $nation ) ) {
				return new \WP_REST_Response( [ 'error' => 'Draft story media is private until published.' ], 403 );
			}
		}
		if ( 'no' === strtolower( (string) $row->consent_status ) && empty( $ctx['isAdmin'] ) && ! RbacGuard::can_edit_nation( $ctx, $nation ) ) {
			return new \WP_REST_Response( [ 'error' => 'This media is restricted under the Child Safeguarding consent policy.' ], 403 );
		}
		LocalMediaStore::stream_file( (string) $row->local_path, (string) $row->mime_type );
		return new \WP_REST_Response( [ 'error' => 'Media unavailable.' ], 404 );
	}

	public static function handle_toggle_story_archive( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) || empty( $ctx['isComms'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Communications permission required.' ], 403 );
		}

		$type        = sanitize_key( (string) $request->get_param( 'type' ) );
		$code        = sanitize_text_field( (string) $request->get_param( 'code' ) );
		$is_archived = (int) (bool) $request->get_param( 'isArchived' );
		$table       = $wpdb->prefix . ( 'ws' === $type || 'workshop' === $type ? 'eemts_workshops' : 'eemts_implementations' );
		$rec_type    = ( 'ws' === $type || 'workshop' === $type ) ? 'workshop' : 'implementation';
		if ( ! self::ctx_covers_nation( $ctx, self::record_nation_name( $rec_type, $code ) ) ) {
			return new \WP_REST_Response( [ 'error' => 'Access denied for this nation.' ], 403 );
		}

		$updated = $wpdb->update( $table, [ 'comms_archived' => $is_archived ], [ 'code' => $code ], [ '%d' ], [ '%s' ] );
		if ( false === $updated ) {
			return new \WP_REST_Response( [ 'error' => 'Failed to update archive status.' ], 500 );
		}

		RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'TOGGLE_ARCHIVE', ( $is_archived ? 'Archived' : 'Unarchived' ) . " story for {$code}." );
		return new \WP_REST_Response( [ 'success' => true, 'commsArchived' => (bool) $is_archived ], 200 );
	}

	/** Backward-compatible delegator for tests calling RestRoutes::handle_user_support(). */
	public static function handle_user_support( \WP_REST_Request $request ): \WP_REST_Response {
		return AdminApiController::handle_user_support( $request );
	}


	/**
	 * Strategic Plan Live Progress Tracker across all 4 tiers (Nation -> Region -> Continent -> Global).
	 * Aggregates annual planned training events per active program vs. Completed Workshops in that year.
	 */

	/**
	 * Role-aware actionable notifications for the top-bar Notification Bell.
	 * Alerts National Directors / Leaders of submissions needing approval, pending restocks,
	 * missing strategic plans, overdue workshops/implementations, and missing stories.
	 */
	public static function handle_get_notifications( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$allowed_nations = self::collect_allowed_nations( $ctx );
		if ( empty( $allowed_nations ) ) {
			return new \WP_REST_Response( [ 'count' => 0, 'items' => [] ], 200 );
		}

		$n_ph       = implode( ',', array_fill( 0, count( $allowed_nations ), '%s' ) );
		$n_table    = $wpdb->prefix . 'eemts_nations';
		$w_table    = $wpdb->prefix . 'eemts_workshops';
		$i_table    = $wpdb->prefix . 'eemts_implementations';
		$r_table    = $wpdb->prefix . 'eemts_restock_requests';
		$s_table    = $wpdb->prefix . 'eemts_stories';
		$sp_table   = $wpdb->prefix . 'eemts_strategic_plans';
		$p_table    = $wpdb->prefix . 'eemts_programs';
		$today      = current_time( 'Y-m-d' );
		$cur_year   = (int) gmdate( 'Y' );
		$is_admin   = ! empty( $ctx['isAdmin'] );
		$is_leader  = ! empty( $ctx['isLeaderOrAbove'] ) || $is_admin;
		$is_hfk_mgr = ! empty( $ctx['isContinentalHfkManager'] );
		$can_del    = ! empty( $ctx['canDeleteRecords'] ) || $is_admin;
		$nd_nations = (array) ( $ctx['ndNations'] ?? [] );
		$my_email   = strtolower( (string) ( $ctx['email'] ?? '' ) );

		$items = [];

		// 1. Exclusive Hope for Kids Restock Notifications for Continental Hope for Kids Project Manager (ONLY after ND approval!)
		if ( $is_hfk_mgr || $is_admin ) {
			$hfk_pending = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT r.req_code, r.material_type, r.quantity, r.language, n.name AS nation_name
					 FROM {$r_table} r
					 INNER JOIN {$n_table} n ON r.nation_id = n.id
					 INNER JOIN {$p_table} p ON r.program_id = p.id
					 WHERE n.name IN ({$n_ph})
					   AND r.status = 'Pending Continental HFK Manager'
					   AND (UPPER(p.code_prefix) = 'HFK' OR LOWER(p.name) LIKE %s)
					 ORDER BY r.id DESC LIMIT 10",
					...array_merge( $allowed_nations, [ '%' . $wpdb->esc_like( 'hope for kids' ) . '%' ] )
				)
			);
			foreach ( (array) $hfk_pending as $hp ) {
				$items[] = [
					'id'       => 'hfk-cont-' . $hp->req_code,
					'type'     => 'hfk_restock',
					'severity' => 'caution',
					'title'    => "HFK Restock Approval: {$hp->nation_name} ({$hp->req_code})",
					'body'     => "{$hp->quantity} {$hp->material_type} ({$hp->language}) approved by ND — issue approval & next-steps guidance.",
					'target'   => 'restocks',
				];
			}
		}

		// 2. For National Directors: Pending IFW HFK Restock Approvals + Local Book Addition Requests
		if ( ! empty( $nd_nations ) || $is_admin ) {
			$nd_scope_nations = $is_admin ? $allowed_nations : $nd_nations;
			$nd_ph            = implode( ',', array_fill( 0, count( $nd_scope_nations ), '%s' ) );
			$nd_pending_reqs  = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT r.req_code, r.material_type, r.quantity, r.status, r.requester_name, n.name AS nation_name
					 FROM {$r_table} r
					 INNER JOIN {$n_table} n ON r.nation_id = n.id
					 WHERE n.name IN ({$nd_ph})
					   AND r.status IN ('Pending ND Approval', 'Pending Review')
					 ORDER BY r.id DESC LIMIT 10",
					...$nd_scope_nations
				)
			);
			foreach ( (array) $nd_pending_reqs as $nr ) {
				$is_hfk_nd = 'Pending ND Approval' === (string) $nr->status;
				$items[]   = [
					'id'       => 'nd-req-' . $nr->req_code,
					'type'     => 'nd_restock',
					'severity' => 'caution',
					'title'    => $is_hfk_nd
						? "Approve HFK Restock ({$nr->req_code})"
						: "Approve Local Book Addition ({$nr->req_code})",
					'body'     => $is_hfk_nd
						? "{$nr->nation_name} • {$nr->requester_name} requested {$nr->quantity} {$nr->material_type}. Approve to forward to Continental HFK Manager."
						: "{$nr->nation_name} • {$nr->requester_name} requested adding {$nr->quantity} {$nr->material_type} to inventory.",
					'target'   => 'restocks',
				];
			}
		}

		// 3. Pending Deletion Requests (respecting No Self-Approval) & Explicit Pending Review Records
		if ( $is_leader || $can_del ) {
			$ws_rows = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT w.code, w.host, w.status, w.custom_data_json, n.name AS nation_name
					 FROM {$w_table} w
					 INNER JOIN {$n_table} n ON w.nation_id = n.id
					 WHERE n.name IN ({$n_ph})
					 ORDER BY w.id DESC LIMIT 60",
					...$allowed_nations
				)
			);
			$ws_pending_rev = [];
			foreach ( (array) $ws_rows as $pw ) {
				$meta   = json_decode( (string) $pw->custom_data_json, true ) ?: [];
				$req_by = strtolower( trim( (string) ( $meta['deletion_requested_by'] ?? '' ) ) );
				if ( $can_del && ! empty( $meta['deletion_requested'] ) && ( $is_admin || $req_by !== $my_email ) ) {
					$items[] = [
						'id'       => 'ws-del-' . $pw->code,
						'type'     => 'delete_approval',
						'severity' => 'error',
						'title'    => "Approve Deletion: Workshop {$pw->code}",
						'body'     => "{$pw->nation_name} • Requested by {$req_by}. Review on Workshops tab.",
						'target'   => 'workshops',
					];
				} elseif ( $is_leader && ( $meta['approval_status'] ?? '' ) === 'Pending Review' ) {
					$ws_pending_rev[] = $pw;
				}
			}
			if ( count( $ws_pending_rev ) === 1 ) {
				$pw      = $ws_pending_rev[0];
				$items[] = [
					'id'       => 'ws-rev-' . $pw->code,
					'type'     => 'approval',
					'severity' => 'caution',
					'title'    => "Equipping Workshop Verification: {$pw->code}",
					'body'     => "{$pw->nation_name} • {$pw->host} ({$pw->status}) is awaiting leadership verification.",
					'target'   => 'workshops',
				];
			} elseif ( count( $ws_pending_rev ) > 1 ) {
				$items[] = [
					'id'       => 'ws-rev-batch-' . count( $ws_pending_rev ),
					'type'     => 'approval',
					'severity' => 'caution',
					'title'    => count( $ws_pending_rev ) . ' Equipping Workshop(s) Awaiting Verification',
					'body'     => 'Open the Workshops tab to verify newly submitted training workshops.',
					'target'   => 'workshops',
				];
			}

			$impl_rows = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT i.code, i.church, i.status, i.custom_data_json, n.name AS nation_name
					 FROM {$i_table} i
					 INNER JOIN {$n_table} n ON i.nation_id = n.id
					 WHERE n.name IN ({$n_ph})
					 ORDER BY i.id DESC LIMIT 60",
					...$allowed_nations
				)
			);
			$impl_pending_rev = [];
			foreach ( (array) $impl_rows as $pi ) {
				$meta   = json_decode( (string) $pi->custom_data_json, true ) ?: [];
				$req_by = strtolower( trim( (string) ( $meta['deletion_requested_by'] ?? '' ) ) );
				if ( $can_del && ! empty( $meta['deletion_requested'] ) && ( $is_admin || $req_by !== $my_email ) ) {
					$items[] = [
						'id'       => 'impl-del-' . $pi->code,
						'type'     => 'delete_approval',
						'severity' => 'error',
						'title'    => "Approve Deletion: Implementation {$pi->code}",
						'body'     => "{$pi->nation_name} • Requested by {$req_by}. Review on Implementations tab.",
						'target'   => 'implementations',
					];
				} elseif ( $is_leader && ( $meta['approval_status'] ?? '' ) === 'Pending Review' ) {
					$impl_pending_rev[] = $pi;
				}
			}
			if ( count( $impl_pending_rev ) === 1 ) {
				$pi      = $impl_pending_rev[0];
				$items[] = [
					'id'       => 'impl-rev-' . $pi->code,
					'type'     => 'approval',
					'severity' => 'caution',
					'title'    => "Local Church Implementation Review: {$pi->code}",
					'body'     => "{$pi->nation_name} • {$pi->church} ({$pi->status}) is ready for leadership confirmation.",
					'target'   => 'implementations',
				];
			} elseif ( count( $impl_pending_rev ) > 1 ) {
				$items[] = [
					'id'       => 'impl-rev-batch-' . count( $impl_pending_rev ),
					'type'     => 'approval',
					'severity' => 'caution',
					'title'    => count( $impl_pending_rev ) . ' Local Church Implementation(s) Awaiting Review',
					'body'     => 'Open the Implementations tab to confirm newly submitted church semesters.',
					'target'   => 'implementations',
				];
			}
		}

		// 4. For National Directors: New Calendar Year Strategic Plan Target Prompt (non-blocking)
		if ( ! empty( $nd_nations ) ) {
			foreach ( $nd_nations as $nd_nat ) {
				$nat_row     = $wpdb->get_row( $wpdb->prepare( "SELECT id, offered_program_ids FROM {$n_table} WHERE name = %s", $nd_nat ) );
				$nid         = $nat_row ? (int) $nat_row->id : 0;
				$offered_ids = $nat_row ? ( json_decode( (string) $nat_row->offered_program_ids, true ) ?: [] ) : [];
				$target_cnt  = ! empty( $offered_ids ) ? count( $offered_ids ) : (int) $wpdb->get_var( "SELECT COUNT(id) FROM {$p_table} WHERE is_active = 1" );
				$set_cnt     = $nid > 0 ? (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$sp_table} WHERE nation_id = %d AND plan_year = %d", $nid, $cur_year ) ) : 0;
				if ( $nid > 0 && $set_cnt < $target_cnt ) {
					$missing = $target_cnt - $set_cnt;
					$items[] = [
						'id'       => 'sp-missing-' . $cur_year . '-' . $nid,
						'type'     => 'strategic_plan',
						'severity' => 'caution',
						'title'    => "Complete {$cur_year} Strategic Plan ({$nd_nat})",
						'body'     => "{$missing} offered program(s) in {$nd_nat} still need {$cur_year} training targets.",
						'target'   => 'strategic_plan',
					];
				}
			}
		}

		// 5. Overdue Workshops needing completion
		$overdue_ws = (int) $wpdb->get_var(
			$wpdb->prepare(
				"SELECT COUNT(w.id) FROM {$w_table} w
				 INNER JOIN {$n_table} n ON w.nation_id = n.id
				 WHERE n.name IN ({$n_ph})
				   AND w.status IN ('Scheduled', 'Confirmed', 'Ongoing', 'Pending')
				   AND COALESCE(w.end_date, w.start_date) < %s",
				...array_merge( $allowed_nations, [ $today ] )
			)
		);
		if ( $overdue_ws > 0 ) {
			$items[] = [
				'id'       => 'ws-overdue',
				'type'     => 'overdue',
				'severity' => 'error',
				'title'    => "{$overdue_ws} Overdue Workshop(s)",
				'body'     => 'Update status to Completed (with story & photo) or reschedule.',
				'target'   => 'workshops',
			];
		}

		// 6. Implementations pending graduation
		$pending_grad = (int) $wpdb->get_var(
			$wpdb->prepare(
				"SELECT COUNT(i.id) FROM {$i_table} i
				 INNER JOIN {$n_table} n ON i.nation_id = n.id
				 WHERE n.name IN ({$n_ph})
				   AND i.status = 'Currently Ongoing'
				   AND i.grad_date IS NOT NULL AND i.grad_date < %s",
				...array_merge( $allowed_nations, [ $today ] )
			)
		);
		if ( $pending_grad > 0 ) {
			$items[] = [
				'id'       => 'impl-grad-due',
				'type'     => 'overdue',
				'severity' => 'caution',
				'title'    => "{$pending_grad} Implementation(s) Pending Graduation",
				'body'     => 'Graduation date has passed. Update status to Graduated with story.',
				'target'   => 'implementations',
			];
		}

		// 7. Completed Workshops missing stories
		$missing_stories = (int) $wpdb->get_var(
			$wpdb->prepare(
				"SELECT COUNT(w.id) FROM {$w_table} w
				 INNER JOIN {$n_table} n ON w.nation_id = n.id
				 LEFT JOIN {$s_table} s ON s.record_type = 'workshop' AND s.record_code = w.code
				 WHERE n.name IN ({$n_ph}) AND w.status = 'Completed' AND s.id IS NULL",
				...$allowed_nations
			)
		);
		if ( $missing_stories > 0 ) {
			$items[] = [
				'id'       => 'ws-missing-stories',
				'type'     => 'story',
				'severity' => 'info',
				'title'    => "{$missing_stories} Completed Workshop(s) Missing Stories",
				'body'     => 'Add a written story & photo via the Guided Story Builder.',
				'target'   => 'workshops',
			];
		}

		return new \WP_REST_Response( [
			'count' => count( $items ),
			'items' => array_slice( $items, 0, 15 ),
		], 200 );
	}

	public static function handle_get_strategic_plan( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$year = (int) ( $request->get_param( 'year' ) ?: gmdate( 'Y' ) );
		if ( $year < 2020 || $year > 2100 ) {
			$year = (int) gmdate( 'Y' );
		}

		$allowed_nations = self::collect_allowed_nations( $ctx );
		$req_nations     = $request->get_param( 'nations' );
		if ( is_array( $req_nations ) && ! empty( $req_nations ) ) {
			$filtered = array_values( array_intersect( $allowed_nations, array_map( 'sanitize_text_field', $req_nations ) ) );
			if ( ! empty( $filtered ) ) {
				$allowed_nations = $filtered;
			}
		}

		$program_id = (int) $request->get_param( 'program_id' );

		if ( empty( $allowed_nations ) ) {
			return new \WP_REST_Response( [
				'year'            => $year,
				'totalTarget'     => 0,
				'totalCompleted'  => 0,
				'overallPct'      => 0,
				'byProgram'       => [],
				'byNation'        => [],
				'missingPrograms' => [],
				'canEditPlan'     => false,
			], 200 );
		}

		$n_table  = $wpdb->prefix . 'eemts_nations';
		$p_table  = $wpdb->prefix . 'eemts_programs';
		$sp_table = $wpdb->prefix . 'eemts_strategic_plans';
		$w_table  = $wpdb->prefix . 'eemts_workshops';

		$n_ph        = implode( ',', array_fill( 0, count( $allowed_nations ), '%s' ) );
		$nation_rows = $wpdb->get_results( $wpdb->prepare( "SELECT id, name FROM {$n_table} WHERE name IN ({$n_ph}) ORDER BY name ASC", ...$allowed_nations ) );
		$nation_ids  = array_map( static function ( $nr ): int {
			return (int) $nr->id;
		}, (array) $nation_rows );
		$nation_name_by_id = [];
		foreach ( (array) $nation_rows as $nr ) {
			$nation_name_by_id[ (int) $nr->id ] = (string) $nr->name;
		}

		if ( empty( $nation_ids ) ) {
			return new \WP_REST_Response( [
				'year'            => $year,
				'totalTarget'     => 0,
				'totalCompleted'  => 0,
				'overallPct'      => 0,
				'byProgram'       => [],
				'byNation'        => [],
				'missingPrograms' => [],
				'canEditPlan'     => false,
			], 200 );
		}

		$programs = $wpdb->get_results(
			$program_id > 0
				? $wpdb->prepare( "SELECT id, name, code_prefix, category FROM {$p_table} WHERE id = %d AND is_active = 1", $program_id )
				: "SELECT id, name, code_prefix, category FROM {$p_table} WHERE is_active = 1 ORDER BY name ASC"
		);
		if ( $program_id === 0 && is_array( $ctx['allowedPrograms'] ?? null ) && ! empty( $ctx['allowedPrograms'] ) ) {
			$al_ids   = array_map( 'intval', $ctx['allowedPrograms'] );
			$programs = array_values( array_filter( (array) $programs, static fn( $pr ): bool => in_array( (int) $pr->id, $al_ids, true ) ) );
		}

		$id_ph = implode( ',', array_fill( 0, count( $nation_ids ), '%d' ) );

		$plan_rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT nation_id, program_id, target_events, notes FROM {$sp_table} WHERE plan_year = %d AND nation_id IN ({$id_ph})",
				$year,
				...$nation_ids
			)
		);

		$plan_matrix = []; // [nation_id][program_id] => target_events
		foreach ( (array) $plan_rows as $pr ) {
			$plan_matrix[ (int) $pr->nation_id ][ (int) $pr->program_id ] = (int) $pr->target_events;
		}

		$ws_rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT nation_id, program_id, COUNT(id) AS cnt
				 FROM {$w_table}
				 WHERE status = 'Completed'
				   AND YEAR(COALESCE(start_date, created_at)) = %d
				   AND nation_id IN ({$id_ph})
				 GROUP BY nation_id, program_id",
				$year,
				...$nation_ids
			)
		);

		$comp_matrix = []; // [nation_id][program_id] => completed count
		foreach ( (array) $ws_rows as $wr ) {
			$comp_matrix[ (int) $wr->nation_id ][ (int) $wr->program_id ] = (int) $wr->cnt;
		}

		$by_program      = [];
		$by_nation       = [];
		$total_target    = 0;
		$total_completed = 0;

		foreach ( (array) $programs as $prog ) {
			$pid    = (int) $prog->id;
			$p_targ = 0;
			$p_comp = 0;
			foreach ( $nation_ids as $nid ) {
				$p_targ += (int) ( $plan_matrix[ $nid ][ $pid ] ?? 0 );
				$p_comp += (int) ( $comp_matrix[ $nid ][ $pid ] ?? 0 );
			}
			$total_target    += $p_targ;
			$total_completed += $p_comp;
			$by_program[]     = [
				'programId'   => $pid,
				'programName' => (string) $prog->name,
				'category'    => (string) $prog->category,
				'target'      => $p_targ,
				'completed'   => $p_comp,
				'pct'         => $p_targ > 0 ? round( ( $p_comp / $p_targ ) * 100 ) : 0,
			];
		}

		foreach ( $nation_ids as $nid ) {
			$n_targ = 0;
			$n_comp = 0;
			$n_progs = [];
			foreach ( (array) $programs as $prog ) {
				$pid    = (int) $prog->id;
				$t_val  = (int) ( $plan_matrix[ $nid ][ $pid ] ?? 0 );
				$c_val  = (int) ( $comp_matrix[ $nid ][ $pid ] ?? 0 );
				$n_targ += $t_val;
				$n_comp += $c_val;
				$n_progs[] = [
					'programId'   => $pid,
					'programName' => (string) $prog->name,
					'target'      => $t_val,
					'completed'   => $c_val,
					'hasPlan'     => isset( $plan_matrix[ $nid ][ $pid ] ),
				];
			}
			$n_name     = $nation_name_by_id[ $nid ] ?? '';
			$by_nation[] = [
				'nationId'  => $nid,
				'nation'    => $n_name,
				'flag'      => WorldNations::get_flag( $n_name ),
				'target'    => $n_targ,
				'completed' => $n_comp,
				'pct'       => $n_targ > 0 ? round( ( $n_comp / $n_targ ) * 100 ) : 0,
				'programs'  => $n_progs,
			];
		}

		// Determine if caller can edit strategic plan (System Admin, or National Director strictly for their own ND nation(s))
		$nd_nations    = (array) ( $ctx['ndNations'] ?? [] );
		$can_edit_plan = ! empty( $ctx['isAdmin'] )
			|| ( ! empty( $nd_nations ) && ! empty( array_intersect( $allowed_nations, $nd_nations ) ) );

		// Check missing active program targets for single-nation ND prompt
		$missing_programs = [];
		if ( $can_edit_plan && count( $nation_ids ) === 1 ) {
			$single_nid = $nation_ids[0];
			foreach ( (array) $programs as $prog ) {
				if ( ! isset( $plan_matrix[ $single_nid ][ (int) $prog->id ] ) ) {
					$missing_programs[] = (string) $prog->name;
				}
			}
		}

		return new \WP_REST_Response( [
			'year'            => $year,
			'totalTarget'     => $total_target,
			'totalCompleted'  => $total_completed,
			'overallPct'      => $total_target > 0 ? round( ( $total_completed / $total_target ) * 100 ) : 0,
			'byProgram'       => $by_program,
			'byNation'        => $by_nation,
			'missingPrograms' => $missing_programs,
			'canEditPlan'     => $can_edit_plan,
		], 200 );
	}

	public static function handle_save_strategic_plan( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$can_edit_plan = ! empty( $ctx['isAdmin'] )
			|| ! empty( $ctx['capabilities']['can_manage_strategic_plan'] )
			|| stripos( (string) ( $ctx['role'] ?? '' ), 'national director' ) !== false;

		if ( ! $can_edit_plan ) {
			return new \WP_REST_Response( [ 'error' => 'Only National Directors or System Administrators can set annual Strategic Plan targets.' ], 403 );
		}

		$nation_name = sanitize_text_field( (string) $request->get_param( 'nation' ) );
		if ( ! RbacGuard::can_manage_nation_setup( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Only the National Director for ' . $nation_name . ' or a System Administrator can set annual Strategic Plan targets.' ], 403 );
		}

		$nation_id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_nations WHERE name = %s", $nation_name ) );
		if ( $nation_id <= 0 ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid nation.' ], 400 );
		}

		$year    = (int) ( $request->get_param( 'year' ) ?: gmdate( 'Y' ) );
		$targets = $request->get_param( 'targets' );
		if ( ! is_array( $targets ) || empty( $targets ) ) {
			return new \WP_REST_Response( [ 'error' => 'Please provide target training event numbers for active programs.' ], 400 );
		}

		$sp_table = $wpdb->prefix . 'eemts_strategic_plans';
		$saved    = 0;

		foreach ( $targets as $item ) {
			$pid = (int) ( $item['programId'] ?? 0 );
			$qty = max( 0, (int) ( $item['targetEvents'] ?? 0 ) );
			if ( $pid <= 0 ) {
				continue;
			}
			$wpdb->replace(
				$sp_table,
				[
					'nation_id'        => $nation_id,
					'program_id'       => $pid,
					'plan_year'        => $year,
					'target_events'    => $qty,
					'notes'            => sanitize_textarea_field( (string) ( $item['notes'] ?? '' ) ),
					'updated_by_email' => (string) $ctx['email'],
				],
				[ '%d', '%d', '%d', '%d', '%s', '%s' ]
			);
			$saved++;
		}

		RbacGuard::log_audit(
			(string) $ctx['email'],
			(string) $ctx['name'],
			(string) $ctx['role'],
			'SAVE_STRATEGIC_PLAN',
			"Saved {$year} Strategic Plan targets for {$nation_name} across {$saved} active program(s)."
		);

		return new \WP_REST_Response( [ 'success' => true, 'saved' => $saved ], 200 );
	}

	public static function handle_save_nation_setup( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$nation_name = sanitize_text_field( (string) $request->get_param( 'nation' ) );
		if ( ! RbacGuard::can_manage_nation_setup( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Only the National Director for ' . $nation_name . ' can complete national setup.' ], 403 );
		}

		$n_table    = $wpdb->prefix . 'eemts_nations';
		$sp_table   = $wpdb->prefix . 'eemts_strategic_plans';
		$inv_table  = $wpdb->prefix . 'eemts_inventory';
		$nation_row = $wpdb->get_row( $wpdb->prepare( "SELECT id, name FROM {$n_table} WHERE name = %s", $nation_name ) );
		if ( ! $nation_row ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid nation.' ], 400 );
		}
		$nation_id = (int) $nation_row->id;

		$raw_progs = $request->get_param( 'programIds' );
		$prog_ids  = is_array( $raw_progs ) ? array_values( array_unique( array_filter( array_map( 'intval', $raw_progs ) ) ) ) : [];
		if ( empty( $prog_ids ) ) {
			return new \WP_REST_Response( [ 'error' => 'Step 1 Required: Select at least one training program offered in your nation.' ], 400 );
		}

		$year    = (int) ( $request->get_param( 'year' ) ?: gmdate( 'Y' ) );
		$targets = is_array( $request->get_param( 'targets' ) ) ? $request->get_param( 'targets' ) : [];
		$inv_in  = is_array( $request->get_param( 'inventory' ) ) ? $request->get_param( 'inventory' ) : [];

		foreach ( $prog_ids as $pid ) {
			$t_val = isset( $targets[ $pid ] ) ? max( 0, (int) $targets[ $pid ] ) : ( isset( $targets[ (string) $pid ] ) ? max( 0, (int) $targets[ (string) $pid ] ) : 0 );
			$wpdb->replace(
				$sp_table,
				[
					'nation_id'        => $nation_id,
					'program_id'       => $pid,
					'plan_year'        => $year,
					'target_events'    => $t_val,
					'notes'            => 'Set during National Director initial setup',
					'updated_by_email' => (string) $ctx['email'],
				],
				[ '%d', '%d', '%d', '%d', '%s', '%s' ]
			);
		}

		$p_ph            = implode( ',', array_fill( 0, count( $prog_ids ), '%d' ) );
		$prog_rows       = $wpdb->get_results( $wpdb->prepare( "SELECT id, data_collection_config FROM {$wpdb->prefix}eemts_programs WHERE id IN ({$p_ph})", ...$prog_ids ) ) ?: [];
		$single_book_map = [];
		foreach ( $prog_rows as $pr ) {
			$cfg                               = json_decode( (string) ( $pr->data_collection_config ?? '' ), true ) ?: [];
			$sec_name                          = trim( (string) ( $cfg['secondary_material_name'] ?? '' ) );
			$single_book_map[ (int) $pr->id ]  = ! empty( $cfg['single_book_only'] )
				|| ( isset( $cfg['secondary_per_trainee'] ) && (float) $cfg['secondary_per_trainee'] <= 0.0 )
				|| ( '' === $sec_name && isset( $cfg['primary_material_name'] ) );
		}

		foreach ( $prog_ids as $pid ) {
			$item      = $inv_in[ $pid ] ?? ( $inv_in[ (string) $pid ] ?? [] );
			$lang      = sanitize_text_field( (string) ( $item['language'] ?? 'English (US)' ) ) ?: 'English (US)';
			$tb        = max( 0, (int) ( $item['tbQty'] ?? 0 ) );
			$ab        = max( 0, (int) ( $item['abQty'] ?? 0 ) );
			$is_single = ! empty( $single_book_map[ $pid ] );

			self::credit_or_set_inventory_qty( $nation_id, $pid, $lang, 'TB', $tb );
			if ( ! $is_single ) {
				self::credit_or_set_inventory_qty( $nation_id, $pid, $lang, 'AB', $ab );
			}
		}

		$wpdb->update(
			$n_table,
			[
				'is_setup_complete'   => 1,
				'offered_program_ids' => wp_json_encode( $prog_ids ),
			],
			[ 'id' => $nation_id ],
			[ '%d', '%s' ],
			[ '%d' ]
		);

		RbacGuard::log_audit(
			(string) $ctx['email'],
			(string) $ctx['name'],
			(string) $ctx['role'],
			'COMPLETE_NATION_SETUP',
			"Completed National Director 3-step setup for {$nation_name}: " . count( $prog_ids ) . " program(s), {$year} targets, and initial inventory."
		);

		$team_emails = $wpdb->get_col( $wpdb->prepare( "SELECT DISTINCT email FROM {$wpdb->prefix}eemts_users WHERE is_active = 1 AND LOWER(nation) = %s AND LOWER(email) <> %s", strtolower( $nation_name ), strtolower( (string) $ctx['email'] ) ) ) ?: [];
		if ( ! empty( $team_emails ) ) {
			$p_ph    = implode( ',', array_fill( 0, count( $prog_ids ), '%d' ) );
			$p_names = $wpdb->get_col( $wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_programs WHERE id IN ({$p_ph})", ...$prog_ids ) ) ?: [];
			$tpl_ns  = EmailTemplate::build_nation_setup_email( $nation_name, (string) $ctx['name'], $year, implode( ', ', $p_names ), PwaHandler::get_portal_url() );
			foreach ( array_slice( $team_emails, 0, 25 ) as $tem ) {
				$clean_tem = sanitize_email( (string) $tem );
				if ( is_email( $clean_tem ) ) {
					SmtpMailer::send( $clean_tem, $tpl_ns['subject'], $tpl_ns['html'], false, 'nation_setup_complete', $tpl_ns['text'] );
				}
			}
		}

		return self::build_setup_refresh_response( (string) $ctx['email'] );
	}

	private static function credit_or_set_inventory_qty( int $nation_id, int $program_id, string $language, string $mtype, int $qty ): void {
		self::upsert_stock_line( $nation_id, $program_id, $language, $mtype, $qty, false );
	}

	public static function handle_update_nation_programs( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = self::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$nation_name = sanitize_text_field( (string) $request->get_param( 'nation' ) );
		if ( ! RbacGuard::can_manage_nation_setup( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Only the National Director for ' . $nation_name . ' can manage offered programs.' ], 403 );
		}

		$n_table    = $wpdb->prefix . 'eemts_nations';
		$nation_row = $wpdb->get_row( $wpdb->prepare( "SELECT id, offered_program_ids FROM {$n_table} WHERE name = %s", $nation_name ) );
		if ( ! $nation_row ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid nation.' ], 400 );
		}
		$nation_id = (int) $nation_row->id;

		$raw_progs = $request->get_param( 'programIds' );
		$prog_ids  = is_array( $raw_progs ) ? array_values( array_unique( array_filter( array_map( 'intval', $raw_progs ) ) ) ) : [];
		if ( empty( $prog_ids ) ) {
			return new \WP_REST_Response( [ 'error' => 'At least one active training program must remain selected.' ], 400 );
		}

		$ws_pids   = array_map( 'intval', (array) $wpdb->get_col( $wpdb->prepare( "SELECT DISTINCT program_id FROM {$wpdb->prefix}eemts_workshops WHERE nation_id = %d", $nation_id ) ) );
		$impl_pids = array_map( 'intval', (array) $wpdb->get_col( $wpdb->prepare( "SELECT DISTINCT program_id FROM {$wpdb->prefix}eemts_implementations WHERE nation_id = %d", $nation_id ) ) );
		$locked    = array_values( array_unique( array_filter( array_merge( $ws_pids, $impl_pids ) ) ) );
		$final_ids = array_values( array_unique( array_merge( $prog_ids, $locked ) ) );

		$wpdb->update(
			$n_table,
			[
				'is_setup_complete'   => 1,
				'offered_program_ids' => wp_json_encode( $final_ids ),
			],
			[ 'id' => $nation_id ],
			[ '%d', '%s' ],
			[ '%d' ]
		);

		RbacGuard::log_audit(
			(string) $ctx['email'],
			(string) $ctx['name'],
			(string) $ctx['role'],
			'UPDATE_NATION_PROGRAMS',
			"Updated offered training programs for {$nation_name} (" . count( $final_ids ) . " active program(s))."
		);

		return self::build_setup_refresh_response( (string) $ctx['email'] );
	}

	private static function build_setup_refresh_response( string $email ): \WP_REST_Response {
		global $wpdb;
		$fresh_ctx = RbacGuard::build_context_for_email( $email );
		$all_progs = $wpdb->get_results( "SELECT * FROM {$wpdb->prefix}eemts_programs WHERE is_active = 1 ORDER BY name ASC" );
		$prog_out  = array_map( static function ( $p ): array {
			return [
				'id'                      => (int) $p->id,
				'code_prefix'             => (string) $p->code_prefix,
				'name'                    => (string) $p->name,
				'category'                => (string) $p->category,
				'logo_url'                => (string) $p->logo_url,
				'description'             => (string) $p->description,
				'data_collection_config'  => json_decode( (string) $p->data_collection_config, true ) ?: [],
				'story_collection_config' => json_decode( (string) $p->story_collection_config, true ) ?: [],
			];
		}, (array) $all_progs );

		$visible_progs = $prog_out;
		if ( is_array( $fresh_ctx['allowedPrograms'] ?? null ) && ! empty( $fresh_ctx['allowedPrograms'] ) ) {
			$allowed_ids   = array_map( 'intval', $fresh_ctx['allowedPrograms'] );
			$visible_progs = array_values( array_filter( $prog_out, static function ( array $pr ) use ( $allowed_ids ): bool {
				return in_array( (int) $pr['id'], $allowed_ids, true );
			} ) );
		}

		return new \WP_REST_Response( [
			'success'     => true,
			'context'     => $fresh_ctx,
			'programs'    => $visible_progs,
			'allPrograms' => $prog_out,
		], 200 );
	}

	private static function can_manage_governance_scope( array $ctx, string $scope_type, string $scope_key ): bool {
		if ( ! empty( $ctx['isAdmin'] ) || ! empty( $ctx['isGlobal'] ) ) {
			return true;
		}
		$role = strtolower( (string) ( $ctx['role'] ?? '' ) );
		if ( 'nation' === $scope_type ) {
			$allowed_nations = array_map( 'strtolower', array_merge(
				(array) ( $ctx['ndNations'] ?? [] ),
				(array) ( $ctx['nationalCommsNations'] ?? [] )
			) );
			return in_array( strtolower( $scope_key ), $allowed_nations, true );
		}
		if ( 'region' === $scope_type ) {
			$allowed_regions = array_map( 'strtolower', (array) ( $ctx['authRegions'] ?? [] ) );
			return in_array( strtolower( $scope_key ), $allowed_regions, true )
				&& ( strpos( $role, 'regional' ) !== false || ! empty( $allowed_regions ) );
		}
		if ( 'continent' === $scope_type ) {
			$is_cont_mgr = ! empty( $ctx['isContinentalCommsOrAdmin'] )
				|| ( strpos( $role, 'continental' ) !== false && ( strpos( $role, 'vp' ) !== false || strpos( $role, 'vice' ) !== false || strpos( $role, 'comm' ) !== false ) );
			$allowed_conts = array_map( 'strtolower', (array) ( $ctx['authContinents'] ?? [] ) );
			return $is_cont_mgr && in_array( strtolower( $scope_key ), $allowed_conts, true );
		}
		return false;
	}

	private static function world_flag_lookup(): array {
		$map = [];
		foreach ( \EEMTS\Geography\WorldNations::all() as $wn ) {
			$name = strtolower( trim( (string) ( $wn['name'] ?? '' ) ) );
			$iso2 = strtolower( trim( (string) ( $wn['iso2'] ?? '' ) ) );
			$iso3 = strtolower( trim( (string) ( $wn['iso3'] ?? '' ) ) );
			$flag = (string) ( $wn['flag'] ?? '' );
			if ( in_array( $name, [ 'drc-east', 'drc-west', 'democratic republic of the congo' ], true ) ) {
				$iso2 = 'cd';
			}
			$entry = [ 'iso2' => $iso2, 'flagEmoji' => $flag ];
			if ( '' !== $name ) $map[ $name ] = $entry;
			if ( '' !== $iso2 ) $map[ $iso2 ] = $entry;
			if ( '' !== $iso3 ) $map[ $iso3 ] = $entry;
		}
		return $map;
	}

	/**
	 * /governance is the heaviest read (~55 queries). Responses are cached per user + scope
	 * parameters for 2 minutes and invalidated instantly by the global data version, which
	 * every successful EEMTS write (REST or WP Admin) bumps.
	 */
	public static function handle_get_governance( \WP_REST_Request $request ): \WP_REST_Response {
		$email = SessionManager::get_current_email();
		if ( '' === $email ) {
			return new \WP_REST_Response( [ 'error' => 'Not authenticated.' ], 403 );
		}
		$cache_key = 'eemts_gov_' . md5(
			$email . '|' . self::data_version() . '|' . current_time( 'Y-m-d' ) . '|'
			. sanitize_key( (string) $request->get_param( 'scope_type' ) ) . '|'
			. sanitize_text_field( (string) $request->get_param( 'scope_key' ) ) . '|'
			. (int) $request->get_param( 'program_id' )
		);
		$cached = get_transient( $cache_key );
		if ( is_array( $cached ) ) {
			return new \WP_REST_Response( $cached, 200 );
		}
		$resp = self::build_governance_response( $request );
		if ( 200 === $resp->get_status() && is_array( $resp->get_data() ) ) {
			set_transient( $cache_key, $resp->get_data(), 120 );
		}
		return $resp;
	}

	private static function build_governance_response( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$email = SessionManager::get_current_email();
		$ctx   = RbacGuard::build_context_for_email( $email );
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( [ 'error' => $ctx['error'] ], 403 );
		}

		$req_type    = sanitize_key( (string) $request->get_param( 'scope_type' ) );
		$req_key     = sanitize_text_field( (string) $request->get_param( 'scope_key' ) );
		$filter_prog = (int) $request->get_param( 'program_id' );

		$t_nations    = $wpdb->prefix . 'eemts_nations';
		$t_regions    = $wpdb->prefix . 'eemts_regions';
		$t_continents = $wpdb->prefix . 'eemts_continents';
		$t_profiles   = $wpdb->prefix . 'eemts_scope_profiles';
		$t_team       = $wpdb->prefix . 'eemts_scope_team';
		$t_ws         = $wpdb->prefix . 'eemts_workshops';
		$t_impl       = $wpdb->prefix . 'eemts_implementations';
		$t_stories    = $wpdb->prefix . 'eemts_stories';
		$t_media      = $wpdb->prefix . 'eemts_story_media';
		$t_users      = $wpdb->prefix . 'eemts_users';
		$t_programs   = $wpdb->prefix . 'eemts_programs';
		$t_plans      = $wpdb->prefix . 'eemts_strategic_plans';

		$nations_rows = $wpdb->get_results(
			"SELECT n.*, r.name AS region_name, c.name AS continent_name
			 FROM {$t_nations} n
			 LEFT JOIN {$t_regions} r ON n.region_id = r.id
			 LEFT JOIN {$t_continents} c ON n.continent_id = c.id
			 WHERE n.is_active = 1
			 ORDER BY n.name ASC",
			ARRAY_A
		) ?: [];

		$nations_by_id = [];
		foreach ( $nations_rows as $nr ) {
			$nations_by_id[ (int) $nr['id'] ] = $nr;
		}

		if ( ! in_array( $req_type, [ 'nation', 'region', 'continent', 'global' ], true ) || ( 'global' !== $req_type && '' === $req_key ) ) {
			if ( ! empty( $ctx['ndNations'] ) ) {
				$req_type = 'nation';
				$req_key  = (string) $ctx['ndNations'][0];
			} elseif ( ! empty( $ctx['nationalCommsNations'] ) ) {
				$req_type = 'nation';
				$req_key  = (string) $ctx['nationalCommsNations'][0];
			} elseif ( ! empty( $ctx['authRegions'] ) ) {
				$req_type = 'region';
				$req_key  = (string) $ctx['authRegions'][0];
			} elseif ( ! empty( $ctx['authContinents'] ) ) {
				$req_type = 'continent';
				$req_key  = (string) $ctx['authContinents'][0];
			} elseif ( ! empty( $ctx['userNation'] ) ) {
				$req_type = 'nation';
				$req_key  = (string) $ctx['userNation'];
			} elseif ( ! empty( $ctx['isGlobal'] ) || ! empty( $ctx['isAdmin'] ) ) {
				$req_type = 'global';
				$req_key  = 'Global';
			} else {
				$req_type = 'continent';
				$req_key  = 'Africa';
			}
		}

		if ( 'global' === $req_type ) {
			$req_key = 'Global';
		}

		$flag_lookup    = self::world_flag_lookup();
		$scoped_nations = [];
		foreach ( $nations_rows as $nr ) {
			$n_name = (string) $nr['name'];
			$r_name = (string) ( $nr['region_name'] ?: 'General Region' );
			$c_name = (string) ( $nr['continent_name'] ?: 'Africa' );
			if ( 'global' === $req_type ) {
				$scoped_nations[] = $nr;
			} elseif ( 'nation' === $req_type && strcasecmp( $n_name, $req_key ) === 0 ) {
				$scoped_nations[] = $nr;
			} elseif ( 'region' === $req_type && strcasecmp( $r_name, $req_key ) === 0 ) {
				$scoped_nations[] = $nr;
			} elseif ( 'continent' === $req_type && strcasecmp( $c_name, $req_key ) === 0 ) {
				$scoped_nations[] = $nr;
			}
		}

		if ( empty( $scoped_nations ) && 'nation' === $req_type ) {
			foreach ( \EEMTS\Geography\WorldNations::all() as $wn ) {
				if ( strcasecmp( (string) $wn['name'], $req_key ) === 0 ) {
					$scoped_nations[] = [
						'id'                  => 0,
						'name'                => $wn['name'],
						'iso_code'            => $wn['iso2'],
						'region_name'         => '',
						'continent_name'      => $wn['continent'],
						'nd_name'             => '',
						'nd_email'            => '',
						'coord_name'          => '',
						'offered_program_ids' => '[]',
					];
					break;
				}
			}
		}

		$nation_ids = array_values( array_filter( array_map( static function ( $n ) { return (int) ( $n['id'] ?? 0 ); }, $scoped_nations ) ) );
		$today      = current_time( 'Y-m-d' );
		$cur_year   = (int) gmdate( 'Y' );

		// Programs catalog with logos & EEI Style Guide colors
		$prog_rows = $wpdb->get_results( "SELECT id, code_prefix, name, category, logo_url, data_collection_config FROM {$t_programs} WHERE is_active = 1 ORDER BY name ASC", ARRAY_A ) ?: [];
		$prog_map  = [];
		foreach ( $prog_rows as $pr ) {
			$cfg = json_decode( (string) ( $pr['data_collection_config'] ?? '{}' ), true ) ?: [];
			$pid = (int) $pr['id'];
			$prog_map[ $pid ] = [
				'programId'    => $pid,
				'codePrefix'   => (string) $pr['code_prefix'],
				'programName'  => (string) $pr['name'],
				'category'     => (string) $pr['category'],
				'logoUrl'      => (string) ( $pr['logo_url'] ?? '' ),
				'brandPrimary' => (string) ( $cfg['brand_primary'] ?? '#003595' ),
				'brandAccent'  => (string) ( $cfg['brand_accent'] ?? '#4f87a9' ),
			];
		}

		// Determine offered programs for this scope
		$offered_prog_ids = [];
		if ( 'nation' === $req_type && ! empty( $scoped_nations[0]['offered_program_ids'] ) ) {
			$dec = json_decode( (string) $scoped_nations[0]['offered_program_ids'], true );
			if ( is_array( $dec ) ) {
				$offered_prog_ids = array_values( array_filter( array_map( 'intval', $dec ) ) );
			}
		} else {
			foreach ( $scoped_nations as $sn ) {
				$dec = json_decode( (string) ( $sn['offered_program_ids'] ?? '[]' ), true );
				if ( is_array( $dec ) ) {
					foreach ( $dec as $pid_val ) {
						$pid_i = (int) $pid_val;
						if ( $pid_i > 0 && ! in_array( $pid_i, $offered_prog_ids, true ) ) {
							$offered_prog_ids[] = $pid_i;
						}
					}
				}
			}
		}

		$ws_rows   = [];
		$impl_rows = [];
		if ( ! empty( $nation_ids ) ) {
			$id_ph     = implode( ',', array_fill( 0, count( $nation_ids ), '%d' ) );
			$ws_rows   = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$t_ws} WHERE nation_id IN ({$id_ph}) ORDER BY start_date DESC", ...$nation_ids ), ARRAY_A ) ?: [];
			$impl_rows = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$t_impl} WHERE nation_id IN ({$id_ph}) ORDER BY start_date DESC", ...$nation_ids ), ARRAY_A ) ?: [];
		}

		// Strictly display offered training programs selected by the National Director
		$active_prog_ids = $offered_prog_ids;
		if ( empty( $active_prog_ids ) && 'nation' === $req_type && ! empty( $nation_ids ) ) {
			$plan_pids = $wpdb->get_col(
				$wpdb->prepare( "SELECT DISTINCT program_id FROM {$t_plans} WHERE nation_id = %d", (int) $nation_ids[0] )
			) ?: [];
			$active_prog_ids = array_values( array_filter( array_map( 'intval', $plan_pids ) ) );
		}
		if ( empty( $active_prog_ids ) && 'nation' !== $req_type ) {
			foreach ( $ws_rows as $w ) {
				$pid = (int) $w['program_id'];
				if ( $pid > 0 && ! in_array( $pid, $active_prog_ids, true ) ) $active_prog_ids[] = $pid;
			}
			foreach ( $impl_rows as $im ) {
				$pid = (int) $im['program_id'];
				if ( $pid > 0 && ! in_array( $pid, $active_prog_ids, true ) ) $active_prog_ids[] = $pid;
			}
		}

		$training_programs_out = [];
		foreach ( $active_prog_ids as $apid ) {
			if ( isset( $prog_map[ $apid ] ) ) {
				$training_programs_out[] = $prog_map[ $apid ];
			}
		}

		$stats = [
			'workshopsTotal'      => 0,
			'workshopsCompleted'  => 0,
			'leadersEquipped'     => 0,
			'churchesMobilized'   => 0,
			'implTotal'           => 0,
			'implOngoing'         => 0,
			'implGraduated'       => 0,
			'participantsReached' => 0,
			'storiesCount'        => 0,
		];

		$nation_rollup = [];
		foreach ( $scoped_nations as $sn ) {
			$n_key  = (string) $sn['name'];
			$n_code = (string) ( $sn['iso_code'] ?? '' );
			$f_meta = $flag_lookup[ strtolower( $n_key ) ] ?? ( $flag_lookup[ strtolower( $n_code ) ] ?? [ 'iso2' => strtolower( substr( $n_code, 0, 2 ) ), 'flagEmoji' => '' ] );

			$nation_rollup[ strtolower( $n_key ) ] = [
				'nationId'          => (int) ( $sn['id'] ?? 0 ),
				'nationName'        => $n_key,
				'iso2'              => $f_meta['iso2'],
				'flagEmoji'         => $f_meta['flagEmoji'],
				'region'            => (string) ( $sn['region_name'] ?: 'General Region' ),
				'continent'         => (string) ( $sn['continent_name'] ?: 'Africa' ),
				'workshops'         => 0,
				'leaders'           => 0,
				'churches'          => 0,
				'participants'      => 0,
				'stories'           => 0,
				'leadersList'       => array_values( array_filter( [
					! empty( $sn['nd_name'] ) ? [ 'name' => (string) $sn['nd_name'], 'role' => 'National Director' ] : null,
					! empty( $sn['coord_name'] ) ? [ 'name' => (string) $sn['coord_name'], 'role' => 'Coordinator' ] : null,
				] ) ),
				'multiplyingStatus' => 'Emerging Nation',
				'multiplyingYear'   => null,
				'govRegStatus'      => '',
			];
		}

		$upcoming          = [];
		$ws_code_meta      = [];
		$impl_code_meta    = [];
		$completed_ws_year = [];

		foreach ( $ws_rows as $w ) {
			$nid   = (int) $w['nation_id'];
			$pid   = (int) $w['program_id'];
			$n_obj = $nations_by_id[ $nid ] ?? null;
			$n_key = $n_obj ? (string) $n_obj['name'] : '';
			$n_cd  = $n_obj ? (string) ( $n_obj['iso_code'] ?? '' ) : '';
			$f_m   = $flag_lookup[ strtolower( $n_key ) ] ?? ( $flag_lookup[ strtolower( $n_cd ) ] ?? [ 'iso2' => '', 'flagEmoji' => '' ] );
			$p_obj = $prog_map[ $pid ] ?? null;
			$p_lbl = $p_obj ? $p_obj['programName'] : 'EE Training';
			$p_clr = $p_obj ? $p_obj['brandPrimary'] : '#003595';
			$st    = (string) ( $w['status'] ?? '' );

			$ws_code_meta[ (string) $w['code'] ] = [
				'nationName'  => $n_key,
				'iso2'        => $f_m['iso2'],
				'flagEmoji'   => $f_m['flagEmoji'],
				'programId'   => $pid,
				'programName' => $p_lbl,
				'host'        => (string) ( $w['host'] ?? '' ),
				'eventDate'   => (string) ( $w['end_date'] ?: ( $w['start_date'] ?? '' ) ),
				'createdBy'   => (string) ( $w['created_by_email'] ?? '' ),
				'zoneId'      => (int) ( $w['zone_id'] ?? 0 ),
				'churchId'    => (int) ( $w['church_id'] ?? 0 ),
			];

			if ( 'Cancelled' === $st ) {
				continue;
			}
			if ( 'Completed' === $st && strpos( (string) ( $w['start_date'] ?? '' ), (string) $cur_year ) === 0 ) {
				$completed_ws_year[ $pid ] = ( $completed_ws_year[ $pid ] ?? 0 ) + 1;
			}

			if ( $filter_prog > 0 && $pid !== $filter_prog ) {
				continue;
			}

			$stats['workshopsTotal']++;
			if ( 'Completed' === $st ) {
				$stats['workshopsCompleted']++;
			}
			$tr_cnt = (int) ( $w['participants_count'] ?? 0 );
			$ch_cnt = (int) ( $w['churches'] ?? 0 );
			$stats['leadersEquipped']   += $tr_cnt;
			$stats['churchesMobilized'] += $ch_cnt;

			if ( $n_key && isset( $nation_rollup[ strtolower( $n_key ) ] ) ) {
				$nation_rollup[ strtolower( $n_key ) ]['workshops']++;
				$nation_rollup[ strtolower( $n_key ) ]['leaders']  += $tr_cnt;
				$nation_rollup[ strtolower( $n_key ) ]['churches'] += $ch_cnt;
			}

			$sdate = (string) ( $w['start_date'] ?? '' );
			if ( '' !== $sdate ) {
				$edate      = (string) ( $w['end_date'] ?? $sdate );
				$detail_met = ( $ch_cnt > 0 || $tr_cnt > 0 )
					? number_format( $ch_cnt ) . ' Church' . ( 1 === $ch_cnt ? '' : 'es' ) . ' · ' . number_format( $tr_cnt ) . ' Trainees'
					: ( (string) ( $w['language'] ?? '' ) ?: 'Training Session' );
				$upcoming[] = [
					'eventKind'    => 'workshop',
					'code'         => (string) $w['code'],
					'title'        => (string) ( $w['host'] ?: $w['location'] ?: $w['code'] ),
					'location'     => (string) ( $w['location'] ?? '' ),
					'detailMetric' => $detail_met,
					'programId'    => $pid,
					'programName'  => $p_lbl,
					'brandPrimary' => $p_clr,
					'nationName'   => $n_key,
					'iso2'         => $f_m['iso2'],
					'flagEmoji'    => $f_m['flagEmoji'],
					'startDate'    => $sdate,
					'endDate'      => ( '' !== $edate && $edate >= $sdate ) ? $edate : $sdate,
					'status'       => $st ?: 'Scheduled',
					'isPinned'     => false,
				];
			}
		}

		foreach ( $impl_rows as $im ) {
			$nid   = (int) $im['nation_id'];
			$pid   = (int) $im['program_id'];
			$n_obj = $nations_by_id[ $nid ] ?? null;
			$n_key = $n_obj ? (string) $n_obj['name'] : '';
			$n_cd  = $n_obj ? (string) ( $n_obj['iso_code'] ?? '' ) : '';
			$f_m   = $flag_lookup[ strtolower( $n_key ) ] ?? ( $flag_lookup[ strtolower( $n_cd ) ] ?? [ 'iso2' => '', 'flagEmoji' => '' ] );
			$p_obj = $prog_map[ $pid ] ?? null;
			$p_lbl = $p_obj ? $p_obj['programName'] : 'EE Training';
			$p_clr = $p_obj ? $p_obj['brandPrimary'] : '#34635c';
			$st    = (string) ( $im['status'] ?? '' );

			$impl_code_meta[ (string) $im['code'] ] = [
				'nationName'  => $n_key,
				'iso2'        => $f_m['iso2'],
				'flagEmoji'   => $f_m['flagEmoji'],
				'programId'   => $pid,
				'programName' => $p_lbl,
				'host'        => (string) ( $im['church'] ?? '' ),
				'eventDate'   => (string) ( $im['grad_date'] ?: ( $im['start_date'] ?? '' ) ),
				'createdBy'   => (string) ( $im['coord_name'] ?: ( $im['created_by_email'] ?? '' ) ),
				'zoneId'      => (int) ( $im['zone_id'] ?? 0 ),
				'churchId'    => (int) ( $im['church_id'] ?? 0 ),
			];

			if ( $filter_prog > 0 && $pid !== $filter_prog ) {
				continue;
			}

			$stats['implTotal']++;
			if ( 'Currently Ongoing' === $st ) $stats['implOngoing']++;
			elseif ( 'Graduated' === $st ) $stats['implGraduated']++;

			$reached = max( (int) ( $im['enrolled_participants'] ?? 0 ), (int) ( $im['grad_participants'] ?? 0 ) );
			$stats['participantsReached'] += $reached;

			if ( $n_key && isset( $nation_rollup[ strtolower( $n_key ) ] ) ) {
				$nation_rollup[ strtolower( $n_key ) ]['participants'] += $reached;
			}

			$sdate = (string) ( $im['start_date'] ?? '' );
			$gdate = (string) ( $im['grad_date'] ?? $sdate );
			if ( 'Halted' !== $st && ( '' !== $sdate || '' !== $gdate ) ) {
				$start_clean = $sdate ?: $gdate;
				$end_clean   = ( '' !== $gdate && $gdate >= $start_clean ) ? $gdate : $start_clean;
				$sem_num     = (string) ( $im['semester'] ?? '1' );
				$tgt_num     = max( (int) ( $im['target_participants'] ?? 0 ), $reached );
				$detail_met  = $tgt_num > 0
					? 'Sem ' . $sem_num . ' · ' . number_format( $tgt_num ) . ' Participants'
					: 'Semester ' . $sem_num;
				$upcoming[] = [
					'eventKind'    => 'implementation',
					'code'         => (string) $im['code'],
					'title'        => (string) ( $im['church'] ?: $im['code'] ),
					'location'     => (string) ( $im['location'] ?? '' ),
					'detailMetric' => $detail_met,
					'programId'    => $pid,
					'programName'  => $p_lbl,
					'brandPrimary' => $p_clr,
					'nationName'   => $n_key,
					'iso2'         => $f_m['iso2'],
					'flagEmoji'    => $f_m['flagEmoji'],
					'startDate'    => $start_clean,
					'endDate'      => $end_clean,
					'status'       => $st ?: 'Scheduled',
					'isPinned'     => false,
				];
			}
		}

		$profile = $wpdb->get_row(
			$wpdb->prepare( "SELECT * FROM {$t_profiles} WHERE scope_type = %s AND scope_key = %s LIMIT 1", $req_type, $req_key ),
			ARRAY_A
		);

		$pinned_events = $profile && ! empty( $profile['pinned_events_json'] )
			? ( json_decode( (string) $profile['pinned_events_json'], true ) ?: [] )
			: [];
		$featured_ids = $profile && ! empty( $profile['featured_story_ids_json'] )
			? array_map( 'intval', ( json_decode( (string) $profile['featured_story_ids_json'], true ) ?: [] ) )
			: [];

		foreach ( $pinned_events as $pe ) {
			$ps_date = (string) ( $pe['startDate'] ?? '' );
			if ( '' === $ps_date || $ps_date < $today ) {
				continue;
			}
			$p_n = (string) ( $pe['nationName'] ?? ( 'nation' === $req_type ? $req_key : '' ) );
			$f_m = $flag_lookup[ strtolower( $p_n ) ] ?? [ 'iso2' => '', 'flagEmoji' => '' ];
			$upcoming[] = [
				'eventKind'    => 'pinned',
				'code'         => 'SPECIAL',
				'title'        => (string) ( $pe['title'] ?? '' ),
				'location'     => (string) ( $pe['location'] ?? '' ),
				'programId'    => 0,
				'programName'  => (string) ( $pe['programName'] ?? 'Ministry Event' ),
				'brandPrimary' => '#d3b337',
				'nationName'   => $p_n,
				'iso2'         => $f_m['iso2'],
				'flagEmoji'    => $f_m['flagEmoji'],
				'startDate'    => $ps_date,
				'endDate'      => (string) ( $pe['endDate'] ?? $ps_date ),
				'status'       => 'Pinned',
				'isPinned'     => true,
			];
		}

		usort( $upcoming, static function ( array $a, array $b ): int {
			return strcmp( $a['startDate'], $b['startDate'] );
		} );

		// Stories Wall (event-linked + standalone field stories)
		$event_codes  = array_values( array_unique( array_merge( array_keys( $ws_code_meta ), array_keys( $impl_code_meta ) ) ) );
		$stories      = [];
		$story_cover  = [ 'id' => 0, 'photo' => false ];
		$story_covers = [];
		$story_rows   = [];
		if ( ! empty( $event_codes ) ) {
			$c_ph       = implode( ',', array_fill( 0, count( $event_codes ), '%s' ) );
			$story_rows = $wpdb->get_results(
				$wpdb->prepare( "SELECT * FROM {$t_stories} WHERE record_code IN ({$c_ph}) ORDER BY created_at DESC LIMIT 2000", ...$event_codes ),
				ARRAY_A
			) ?: [];
		}
		if ( ! empty( $nation_ids ) ) {
			$n_ph      = implode( ',', array_fill( 0, count( $nation_ids ), '%d' ) );
			$st_viewer = strtolower( trim( (string) ( $ctx['email'] ?? '' ) ) );
			$standalone_rows = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT * FROM {$t_stories} WHERE record_type = 'standalone' AND nation_id IN ({$n_ph}) AND (status = 'published' OR (status = 'draft' AND LOWER(created_by_email) = %s)) ORDER BY created_at DESC LIMIT 500",
					...array_merge( $nation_ids, [ $st_viewer ] )
				),
				ARRAY_A
			) ?: [];
			if ( ! empty( $standalone_rows ) ) {
				$story_rows = array_merge( $story_rows, $standalone_rows );
			}
		}
		$nation_by_id = [];
		foreach ( $scoped_nations as $sn ) {
			$sn_id = (int) ( $sn['id'] ?? 0 );
			if ( $sn_id > 0 ) {
				$nation_by_id[ $sn_id ] = (string) ( $sn['name'] ?? '' );
			}
		}
		if ( ! empty( $story_rows ) ) {

			// Enqueue un-synced Google Drive story folders in background (never block GET /governance with 35 HTTP downloads)
			if ( class_exists( '\EEMTS\Storage\DriveBackupWorker' ) ) {
				$enqueued_cnt = 0;
				foreach ( $story_rows as $sr_chk ) {
					if ( $enqueued_cnt >= 25 ) {
						break;
					}
					$sid_chk = (int) ( $sr_chk['id'] ?? 0 );
					$has_drv = ! empty( $sr_chk['drive_folder_url'] ) || ! empty( $sr_chk['drive_folder_id'] );
					if ( $sid_chk <= 0 || ! $has_drv ) {
						continue;
					}
					$c_raw = trim( (string) ( $sr_chk['caption_text'] ?? '' ) );
					$stub  = '' === $c_raw
						|| strpos( $c_raw, 'Imported field story from Google Drive archive' ) === 0
						|| strpos( $c_raw, 'Imported field testimony from Google Drive archive' ) === 0
						|| false !== strpos( $c_raw, 'STORY CONTEXT' );
					if ( $stub ) {
						\EEMTS\Storage\DriveBackupWorker::enqueue_folder_ingest( $sid_chk );
						$enqueued_cnt++;
					}
				}
			}

			$s_ids     = array_map( 'intval', wp_list_pluck( $story_rows, 'id' ) );
			$media_map = [];
			$image_map = []; // First photo per story: the poster of a video cover and the photo the cover check measures.
			if ( ! empty( $s_ids ) ) {
				$s_ph   = implode( ',', array_fill( 0, count( $s_ids ), '%d' ) );
				$m_rows = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$t_media} WHERE story_id IN ({$s_ph}) ORDER BY is_cover DESC, id ASC", ...$s_ids ), ARRAY_A ) ?: [];
				foreach ( $m_rows as $mr ) {
					$sid = (int) $mr['story_id'];
					if ( ! isset( $media_map[ $sid ] ) ) {
						$media_map[ $sid ] = $mr;
					}
					if ( ! isset( $image_map[ $sid ] ) && 0 === strpos( strtolower( (string) ( $mr['mime_type'] ?? '' ) ), 'image/' ) ) {
						$image_map[ $sid ] = $mr;
					}
				}
			}
			// 6.11: comment counts only travel to people who may comment (STORIES_MAGAZINE_SPEC §5.1); the cover
			// pick uses them for everyone but never reveals them.
			$open_by_story   = StoryComments::open_counts( $s_ids );
			$covered_nations = self::collect_allowed_nations( $ctx );
			$cover_inputs    = [];

			$user_name_lookup = [];
			$u_dir_rows       = $wpdb->get_results( "SELECT email, full_name FROM {$t_users}", ARRAY_A ) ?: [];
			foreach ( $u_dir_rows as $udr ) {
				$uem = strtolower( trim( (string) ( $udr['email'] ?? '' ) ) );
				$ufn = trim( (string) ( $udr['full_name'] ?? '' ) );
				if ( '' !== $uem && '' !== $ufn ) {
					$user_name_lookup[ $uem ] = $ufn;
				}
			}

			foreach ( $story_rows as $sr ) {
				$sid   = (int) $sr['id'];
				$rcode = (string) $sr['record_code'];
				$rtype = (string) $sr['record_type'];
				if ( 'standalone' === $rtype ) {
					$st_nid   = (int) ( $sr['nation_id'] ?? 0 );
					$st_nat   = $nation_by_id[ $st_nid ] ?? '';
					$st_pid   = (int) ( $sr['program_id'] ?? 0 );
					$st_fm    = $flag_lookup[ strtolower( $st_nat ) ] ?? [ 'iso2' => '', 'flagEmoji' => '' ];
					$st_pname = $st_pid > 0 && isset( $prog_map[ $st_pid ] ) ? (string) $prog_map[ $st_pid ]['programName'] : 'General Field Ministry';
					$meta     = [
						'nationName'  => $st_nat,
						'iso2'        => $st_fm['iso2'],
						'flagEmoji'   => $st_fm['flagEmoji'],
						'programId'   => $st_pid,
						'programName' => $st_pname,
						'host'        => (string) ( $sr['location_label'] ?? '' ),
						'eventDate'   => (string) ( $sr['story_date'] ?? '' ),
						'createdBy'   => (string) ( $sr['created_by_email'] ?? '' ),
						'zoneId'      => (int) ( $sr['zone_id'] ?? 0 ),
						'churchId'    => (int) ( $sr['church_id'] ?? 0 ),
					];
				} else {
					$meta = 'workshop' === $rtype ? ( $ws_code_meta[ $rcode ] ?? [] ) : ( $impl_code_meta[ $rcode ] ?? [] );
				}
				$spid = (int) ( $meta['programId'] ?? 0 );
				if ( $filter_prog > 0 && $spid !== $filter_prog ) {
					continue;
				}
				$n_nm = (string) ( $meta['nationName'] ?? '' );
				$stats['storiesCount']++;
				if ( $n_nm && isset( $nation_rollup[ strtolower( $n_nm ) ] ) ) {
					$nation_rollup[ strtolower( $n_nm ) ]['stories']++;
				}
				$cov       = $media_map[ $sid ] ?? null;
				$clean_cap = class_exists( '\EEMTS\Storage\DriveBackupWorker' )
					? \EEMTS\Storage\DriveBackupWorker::clean_extracted_story_text( (string) ( $sr['caption_text'] ?? '' ) )
					: (string) ( $sr['caption_text'] ?? '' );
				$beats_arr  = json_decode( (string) ( $sr['structured_beats_json'] ?? '' ), true ) ?: [];
				$doc_author = trim( (string) ( $beats_arr['submittedBy'] ?? '' ) );
				if ( '' === $doc_author && class_exists( '\EEMTS\Storage\DriveBackupWorker' ) ) {
					$doc_author = \EEMTS\Storage\DriveBackupWorker::extract_submitted_by_from_text( (string) ( $sr['caption_text'] ?? '' ) );
				}
				$generic_prefixes = [ 'hello', 'info', 'admin', 'support', 'noreply', 'no-reply', 'contact', 'office', 'mail', 'system', 'wp-admin' ];
				$raw_sub          = trim( (string) ( $sr['created_by_email'] ?? '' ) );
				$sub_lower        = strtolower( $raw_sub );
				$email_prefix     = ( '' !== $sub_lower && false !== strpos( $sub_lower, '@' ) ) ? trim( explode( '@', $sub_lower )[0] ) : '';

				if ( '' !== $doc_author && ! in_array( strtolower( $doc_author ), $generic_prefixes, true ) ) {
					$submitter_name = $doc_author;
				} elseif ( '' !== $sub_lower && isset( $user_name_lookup[ $sub_lower ] ) && ! in_array( strtolower( $user_name_lookup[ $sub_lower ] ), $generic_prefixes, true ) ) {
					$submitter_name = $user_name_lookup[ $sub_lower ];
				} elseif ( '' !== $email_prefix && ! in_array( $email_prefix, $generic_prefixes, true ) ) {
					$submitter_name = ucwords( str_replace( [ '.', '_', '-' ], ' ', $email_prefix ) );
				} else {
					$fallback_by    = trim( (string) ( $meta['createdBy'] ?? '' ) );
					$fb_lower       = strtolower( $fallback_by );
					$submitter_name = ( '' !== $fb_lower && isset( $user_name_lookup[ $fb_lower ] ) )
						? $user_name_lookup[ $fb_lower ]
						: ( '' !== $fallback_by && false === strpos( $fallback_by, '@' ) && ! in_array( $fb_lower, $generic_prefixes, true ) ? $fallback_by : 'EE Field Team' );
				}
				$story_date_iso = trim( (string) ( $meta['eventDate'] ?? '' ) );
				if ( '' === $story_date_iso ) {
					$story_date_iso = substr( trim( (string) ( $sr['created_at'] ?? '' ) ), 0, 10 );
				}
				$consent_lc  = strtolower( (string) ( $sr['consent_status'] ?? '' ) );
				$show_media  = 'no' !== $consent_lc || RbacGuard::can_edit_nation( $ctx, (string) $n_nm );
				$poster      = $image_map[ $sid ] ?? null;
				$is_video    = $cov && 0 === strpos( strtolower( (string) ( $cov['mime_type'] ?? '' ) ), 'video/' );
				$can_comment = RbacGuard::can_comment_on_story( $ctx, (string) $n_nm, (int) ( $meta['zoneId'] ?? 0 ), (int) ( $meta['churchId'] ?? 0 ), (string) ( $sr['created_by_email'] ?? '' ), $covered_nations );
				$cover_inputs[] = [
					'id'           => $sid,
					'title'        => (string) ( $sr['story_title'] ?? '' ),
					'quote'        => (string) ( $sr['direct_quote'] ?? '' ),
					'consent'      => $consent_lc,
					'hasVideo'     => (bool) $is_video,
					'photoWidth'   => $poster ? (int) ( $poster['width'] ?? 0 ) : 0,
					'photoHeight'  => $poster ? (int) ( $poster['height'] ?? 0 ) : 0,
					'openComments' => (int) ( $open_by_story[ $sid ] ?? 0 ),
					'isFeatured'   => in_array( $sid, $featured_ids, true ),
					'createdAt'    => (string) ( $sr['created_at'] ?? '' ),
				];
				$stories[] = [
					'storyDate'           => $story_date_iso,
					'submittedBy'         => $submitter_name,
					'id'                  => $sid,
					'recordType'          => $rtype,
					'recordCode'          => $rcode,
					'storyCategory'       => (string) ( $sr['story_category'] ?? 'general' ),
					'storyStatus'         => (string) ( $sr['status'] ?? 'published' ),
					'programId'           => $spid,
					'programName'         => (string) ( $meta['programName'] ?? 'EE Training' ),
					'nationName'          => $n_nm,
					'iso2'                => (string) ( $meta['iso2'] ?? '' ),
					'flagEmoji'           => (string) ( $meta['flagEmoji'] ?? '' ),
					'hostChurch'          => (string) ( $meta['host'] ?? '' ),
					'storyTitle'          => (string) ( $sr['story_title'] ?? '' ),
					'storyType'           => (string) ( $sr['story_type'] ?? '' ),
					'subjectRole'         => (string) ( $sr['subject_role'] ?? '' ),
					'directQuote'         => (string) ( $sr['direct_quote'] ?? '' ),
					'captionText'         => mb_strlen( $clean_cap, 'UTF-8' ) > 320 ? mb_substr( $clean_cap, 0, 320, 'UTF-8' ) . '...' : $clean_cap,
					'multiplicationDepth' => (int) ( $sr['multiplication_depth'] ?? 0 ),
					'consentStatus'       => (string) ( $sr['consent_status'] ?? 'yes' ),
					'consentNotes'        => (string) ( $sr['consent_notes'] ?? '' ),
					'coverUrl'            => $cov && $show_media ? LocalMediaStore::client_url( $cov ) : '',
					'coverMime'           => $cov ? (string) ( $cov['mime_type'] ?? '' ) : '',
					'posterUrl'           => $is_video && $poster && $show_media ? LocalMediaStore::client_url( $poster ) : '',
					'canComment'          => $can_comment,
					'openComments'        => $can_comment ? (int) ( $open_by_story[ $sid ] ?? 0 ) : 0,
					'driveFolderUrl'      => (string) ( $sr['drive_folder_url'] ?? '' ),
					'isFeatured'          => in_array( $sid, $featured_ids, true ),
					'createdAt'           => (string) ( $sr['created_at'] ?? '' ),
				];
			}

			usort( $stories, static function ( array $a, array $b ): int {
				if ( $a['isFeatured'] !== $b['isFeatured'] ) {
					return $a['isFeatured'] ? -1 : 1;
				}
				return strcmp( $b['createdAt'], $a['createdAt'] );
			} );
			$story_covers = self::pick_cover_stories( $cover_inputs, time(), 2 );
			$story_cover  = $story_covers[0] ?? [ 'id' => 0, 'photo' => false ];
		}

		// Hydrate child nation profiles
		if ( ! empty( $nation_rollup ) ) {
			$child_profs = $wpdb->get_results(
				"SELECT scope_key, multiplying_status, multiplying_year, gov_reg_status, gov_reg_year FROM {$t_profiles} WHERE scope_type = 'nation'",
				ARRAY_A
			) ?: [];
			foreach ( $child_profs as $cp ) {
				$ck = strtolower( (string) $cp['scope_key'] );
				if ( isset( $nation_rollup[ $ck ] ) ) {
					$nation_rollup[ $ck ]['multiplyingStatus'] = (string) $cp['multiplying_status'];
					$nation_rollup[ $ck ]['multiplyingYear']   = $cp['multiplying_year'] ? (int) $cp['multiplying_year'] : null;
					$nation_rollup[ $ck ]['govRegStatus']      = (string) $cp['gov_reg_status'];
				}
			}
		}

		$all_users       = $wpdb->get_results( "SELECT id, full_name, email, role, nation, phone_country_code, phone_number, avatar_url, jurisdiction_scope, is_active FROM {$t_users} WHERE is_active = 1", ARRAY_A ) ?: [];
		$portal_staff    = [];
		$scope_leaders   = [];
		$regions_summary = [];
		$continents_summary = [];
		$national_director  = null;

		if ( 'continent' === $req_type || 'global' === $req_type ) {
			foreach ( $nation_rollup as $nr ) {
				$rg = $nr['region'] ?: 'General Region';
				if ( ! isset( $regions_summary[ $rg ] ) ) {
					$regions_summary[ $rg ] = [
						'regionName'   => $rg,
						'continent'    => $nr['continent'],
						'nationsCount' => 0,
						'workshops'    => 0,
						'churches'     => 0,
						'participants' => 0,
						'stories'      => 0,
						'flags'        => [],
						'director'     => '',
					];
				}
				$regions_summary[ $rg ]['nationsCount']++;
				$regions_summary[ $rg ]['workshops']    += $nr['workshops'];
				$regions_summary[ $rg ]['churches']     += $nr['churches'];
				$regions_summary[ $rg ]['participants'] += $nr['participants'];
				$regions_summary[ $rg ]['stories']      += $nr['stories'];
				if ( count( $regions_summary[ $rg ]['flags'] ) < 6 && $nr['iso2'] ) {
					$regions_summary[ $rg ]['flags'][] = [ 'iso2' => $nr['iso2'], 'flagEmoji' => $nr['flagEmoji'], 'name' => $nr['nationName'] ];
				}

				$ct = $nr['continent'] ?: 'Africa';
				if ( ! isset( $continents_summary[ $ct ] ) ) {
					$continents_summary[ $ct ] = [
						'continentName' => $ct,
						'nationsCount'  => 0,
						'workshops'     => 0,
						'churches'      => 0,
						'participants'  => 0,
						'stories'       => 0,
						'flags'         => [],
					];
				}
				$continents_summary[ $ct ]['nationsCount']++;
				$continents_summary[ $ct ]['workshops']    += $nr['workshops'];
				$continents_summary[ $ct ]['churches']     += $nr['churches'];
				$continents_summary[ $ct ]['participants'] += $nr['participants'];
				$continents_summary[ $ct ]['stories']      += $nr['stories'];
				if ( count( $continents_summary[ $ct ]['flags'] ) < 6 && $nr['iso2'] ) {
					$continents_summary[ $ct ]['flags'][] = [ 'iso2' => $nr['iso2'], 'flagEmoji' => $nr['flagEmoji'], 'name' => $nr['nationName'] ];
				}
			}
		}

		foreach ( $all_users as $u ) {
			$u_role = (string) ( $u['role'] ?? '' );
			$u_nat  = (string) ( $u['nation'] ?? '' );
			$u_sc   = (string) ( $u['jurisdiction_scope'] ?? '' );
			$u_ph   = trim( (string) ( $u['phone_country_code'] ?? '' ) . ' ' . (string) ( $u['phone_number'] ?? '' ) );

			if ( 'nation' === $req_type && ( strcasecmp( $u_nat, $req_key ) === 0 || ( '' === $u_nat && strcasecmp( $u_sc, $req_key ) === 0 ) ) ) {
				$portal_staff[] = [
					'id'            => 'u-' . (int) $u['id'],
					'fullName'      => (string) $u['full_name'],
					'roleTitle'     => $u_role,
					'phoneNumber'   => $u_ph,
					'yearJoined'    => null,
					'expertiseArea' => 'Portal Ministry Staff',
					'memberStatus'  => 'Current',
					'yearLeft'      => null,
					'isPortal'      => true,
				];
				if ( null === $national_director && ( stripos( $u_role, 'national director' ) !== false || preg_match( '/\bnd\b/i', $u_role ) ) ) {
					$national_director = [
						'fullName'  => (string) $u['full_name'],
						'email'     => (string) ( $u['email'] ?? '' ),
						'role'      => $u_role,
						'nation'    => $req_key,
						'phone'     => $u_ph,
						'avatarUrl' => (string) ( $u['avatar_url'] ?? '' ),
					];
				}
			} elseif ( 'region' === $req_type && stripos( $u_sc, $req_key ) !== false && stripos( $u_role, 'regional' ) !== false ) {
				$scope_leaders[] = [ 'name' => (string) $u['full_name'], 'role' => $u_role ];
			} elseif ( 'continent' === $req_type && stripos( $u_sc, $req_key ) !== false ) {
				if ( stripos( $u_role, 'continental' ) !== false || stripos( $u_role, 'vp' ) !== false ) {
					$scope_leaders[] = [ 'name' => (string) $u['full_name'], 'role' => $u_role ];
				}
				if ( stripos( $u_role, 'regional' ) !== false && isset( $regions_summary[ $u_sc ] ) ) {
					$regions_summary[ $u_sc ]['director'] = (string) $u['full_name'];
				}
			}
		}

		// Fallback National Director metadata from eemts_nations if ND hasn't created a portal user row yet
		if ( 'nation' === $req_type && null === $national_director && ! empty( $scoped_nations[0]['nd_name'] ) ) {
			$nd_em = (string) ( $scoped_nations[0]['nd_email'] ?? '' );
			$nd_u  = '' !== $nd_em
				? $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$t_users} WHERE email = %s LIMIT 1", strtolower( trim( $nd_em ) ) ), ARRAY_A )
				: null;
			$national_director = [
				'fullName'  => (string) $scoped_nations[0]['nd_name'],
				'email'     => $nd_em,
				'role'      => 'National Director',
				'nation'    => $req_key,
				'phone'     => $nd_u ? trim( (string) ( $nd_u['phone_country_code'] ?? '' ) . ' ' . (string) ( $nd_u['phone_number'] ?? '' ) ) : '',
				'avatarUrl' => $nd_u ? (string) ( $nd_u['avatar_url'] ?? '' ) : '',
			];
		}

		$custom_team = $wpdb->get_results(
			$wpdb->prepare( "SELECT * FROM {$t_team} WHERE scope_type = %s AND scope_key = %s AND is_active = 1 ORDER BY member_status ASC, sort_order ASC, full_name ASC", $req_type, $req_key ),
			ARRAY_A
		) ?: [];

		// Live Annual Targets with per-program progress bars
		$targets_out = [];
		if ( 'nation' === $req_type && ! empty( $nation_ids ) ) {
			$plan_rows = $wpdb->get_results(
				$wpdb->prepare( "SELECT * FROM {$t_plans} WHERE nation_id = %d AND plan_year = %d", (int) $nation_ids[0], $cur_year ),
				ARRAY_A
			) ?: [];
			$plan_by_prog = [];
			foreach ( $plan_rows as $pl ) {
				$plan_by_prog[ (int) $pl['program_id'] ] = (int) $pl['target_events'];
			}
			$base_prog_ids   = ! empty( $offered_prog_ids ) ? $offered_prog_ids : $active_prog_ids;
			$target_prog_ids = array_values( array_unique( array_merge( $base_prog_ids, array_keys( $plan_by_prog ) ) ) );
			foreach ( $target_prog_ids as $tpid ) {
				if ( $filter_prog > 0 && $tpid !== $filter_prog ) continue;
				if ( ! isset( $prog_map[ $tpid ] ) ) continue;
				$tgt  = $plan_by_prog[ $tpid ] ?? 0;
				$comp = $completed_ws_year[ $tpid ] ?? 0;
				$pct  = $tgt > 0 ? min( 100, (int) round( ( $comp / $tgt ) * 100 ) ) : 0;
				$targets_out[] = [
					'programId'    => $tpid,
					'programName'  => $prog_map[ $tpid ]['programName'],
					'brandPrimary' => $prog_map[ $tpid ]['brandPrimary'],
					'planYear'     => $cur_year,
					'target'       => $tgt,
					'completed'    => $comp,
					'pct'          => $pct,
				];
			}
		}

		$first_n     = $scoped_nations[0] ?? [];
		$first_fmeta = 'nation' === $req_type
			? ( $flag_lookup[ strtolower( $req_key ) ] ?? ( $flag_lookup[ strtolower( (string) ( $first_n['iso_code'] ?? '' ) ) ] ?? [ 'iso2' => '', 'flagEmoji' => '' ] ) )
			: [ 'iso2' => '', 'flagEmoji' => '' ];

		$ribbon_flags = [];
		foreach ( array_slice( array_values( $nation_rollup ), 0, 10 ) as $nr ) {
			if ( $nr['iso2'] ) {
				$ribbon_flags[] = [ 'iso2' => $nr['iso2'], 'flagEmoji' => $nr['flagEmoji'], 'name' => $nr['nationName'] ];
			}
		}

		// Aggregated Team & Board Analytics
		$nation_names_list = array_values( array_filter( array_map( static function ( $n ) { return (string) ( $n['name'] ?? '' ); }, $scoped_nations ) ) );
		$all_scope_team    = [];
		if ( ! empty( $nation_names_list ) ) {
			$n_ph           = implode( ',', array_fill( 0, count( $nation_names_list ), '%s' ) );
			$all_scope_team = $wpdb->get_results(
				$wpdb->prepare( "SELECT * FROM {$t_team} WHERE scope_type = 'nation' AND scope_key IN ({$n_ph}) AND is_active = 1 AND member_status = 'Current'", ...$nation_names_list ),
				ARRAY_A
			) ?: [];
		}

		$total_board_cnt = 0;
		$total_staff_cnt = 0;
		$by_nation_team  = [];
		$code_to_nk      = [];

		foreach ( $nation_rollup as $nk => $nr ) {
			$code_to_nk[ strtolower( (string) ( $nr['iso2'] ?? '' ) ) ] = $nk;
			$by_nation_team[ $nk ] = [
				'nationName' => $nr['nationName'],
				'iso2'       => $nr['iso2'],
				'flagEmoji'  => $nr['flagEmoji'],
				'boardCount' => 0,
				'staffCount' => 0,
			];
		}

		foreach ( $all_scope_team as $tm ) {
			$raw_k = strtolower( (string) ( $tm['scope_key'] ?? '' ) );
			$nk    = isset( $by_nation_team[ $raw_k ] ) ? $raw_k : ( $code_to_nk[ $raw_k ] ?? $raw_k );
			$grp   = (string) ( $tm['group_type'] ?? 'board' );
			if ( 'board' === $grp ) {
				$total_board_cnt++;
				if ( isset( $by_nation_team[ $nk ] ) ) $by_nation_team[ $nk ]['boardCount']++;
			} else {
				$total_staff_cnt++;
				if ( isset( $by_nation_team[ $nk ] ) ) $by_nation_team[ $nk ]['staffCount']++;
			}
		}

		foreach ( $all_users as $u ) {
			$nk = strtolower( (string) ( $u['nation'] ?? '' ) );
			if ( isset( $by_nation_team[ $nk ] ) ) {
				$total_staff_cnt++;
				$by_nation_team[ $nk ]['staffCount']++;
			}
		}

		$is_nd_for_nation   = ( 'nation' === $req_type ) && in_array( strtolower( $req_key ), array_map( 'strtolower', (array) ( $ctx['ndNations'] ?? [] ) ), true );
		$can_edit_scope     = self::can_manage_governance_scope( $ctx, $req_type, $req_key );
		$can_manage_team    = ( 'nation' === $req_type ) && $can_edit_scope;
		$can_manage_progs   = ( 'nation' === $req_type ) && ( ! empty( $ctx['isAdmin'] ) || $is_nd_for_nation );
		$can_approve_hfk    = ( 'nation' === $req_type ) && ( ! empty( $ctx['isAdmin'] ) || ! empty( $ctx['isContinentalHfkManager'] ) || $is_nd_for_nation );

		$deep_zones           = [];
		$deep_churches        = [];
		$awaiting_churches    = [];
		$custody_summary      = [];
		$multiplication_tree  = [];
		if ( ! empty( $nation_ids ) ) {
			$dn_ph      = implode( ',', array_fill( 0, count( $nation_ids ), '%d' ) );
			$deep_zones = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT z.*, n.name AS nation_name,
					        (SELECT COUNT(*) FROM {$wpdb->prefix}eemts_churches c WHERE c.zone_id = z.id AND c.is_active = 1) AS churches_count
					 FROM {$wpdb->prefix}eemts_zones z
					 INNER JOIN {$wpdb->prefix}eemts_nations n ON z.nation_id = n.id
					 WHERE z.nation_id IN ({$dn_ph}) AND z.is_active = 1
					 ORDER BY n.name ASC, z.sort_order ASC, z.name ASC",
					...$nation_ids
				),
				ARRAY_A
			) ?: [];

			$deep_churches = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT c.*, n.name AS nation_name, COALESCE(z.name, '') AS zone_name,
					        (SELECT COUNT(*) FROM {$t_impl} im WHERE im.church_id = c.id AND im.status <> 'Halted') AS impl_count,
					        (SELECT COALESCE(SUM(im.grad_participants), 0) FROM {$t_impl} im WHERE im.church_id = c.id AND im.status = 'Graduated') AS grad_total
					 FROM {$wpdb->prefix}eemts_churches c
					 INNER JOIN {$wpdb->prefix}eemts_nations n ON c.nation_id = n.id
					 LEFT JOIN {$wpdb->prefix}eemts_zones z ON c.zone_id = z.id
					 WHERE c.nation_id IN ({$dn_ph}) AND c.is_active = 1
					 ORDER BY impl_count DESC, c.name ASC
					 LIMIT 120",
					...$nation_ids
				),
				ARRAY_A
			) ?: [];

			foreach ( $deep_churches as $dc ) {
				if ( (int) ( $dc['impl_count'] ?? 0 ) === 0 ) {
					$awaiting_churches[] = $dc;
				}
			}

			$custody_summary = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT cc.*, c.name AS church_name, n.name AS nation_name, p.name AS program_name
					 FROM {$wpdb->prefix}eemts_church_custody cc
					 INNER JOIN {$wpdb->prefix}eemts_churches c ON cc.church_id = c.id
					 INNER JOIN {$wpdb->prefix}eemts_nations n ON cc.nation_id = n.id
					 INNER JOIN {$wpdb->prefix}eemts_programs p ON cc.program_id = p.id
					 WHERE cc.nation_id IN ({$dn_ph})
					 ORDER BY cc.books_remaining DESC
					 LIMIT 60",
					...$nation_ids
				),
				ARRAY_A
			) ?: [];

			$multiplication_tree = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT m.*, COALESCE(c.name, m.record_code) AS church_name, n.name AS nation_name, p.name AS program_name
					 FROM {$wpdb->prefix}eemts_multiplication_nodes m
					 LEFT JOIN {$wpdb->prefix}eemts_churches c ON m.church_id = c.id
					 LEFT JOIN {$wpdb->prefix}eemts_nations n ON m.nation_id = n.id
					 LEFT JOIN {$wpdb->prefix}eemts_programs p ON m.program_id = p.id
					 WHERE m.nation_id IN ({$dn_ph})
					 ORDER BY m.story_id DESC, m.generation_num ASC
					 LIMIT 60",
					...$nation_ids
				),
				ARRAY_A
			) ?: [];
		}

		return new \WP_REST_Response( [
			'scopeType'              => $req_type,
			'zones'                  => $deep_zones,
			'churches'               => $deep_churches,
			'awaitingLaunchChurches' => array_slice( $awaiting_churches, 0, 24 ),
			'churchCustodySummary'   => $custody_summary,
			'multiplicationTree'     => $multiplication_tree,
			'scopeKey'          => $req_key,
			'displayName'       => $req_key,
			'iso2'              => $first_fmeta['iso2'],
			'flagEmoji'         => $first_fmeta['flagEmoji'],
			'ribbonFlags'       => $ribbon_flags,
			'canEdit'           => $can_edit_scope,
			'canManageTeam'     => $can_manage_team,
			'canManagePrograms' => $can_manage_progs,
			'canApproveHfk'     => $can_approve_hfk,
			'showStock'        => ( 'nation' === $req_type ),
			'nationalDirector' => $national_director,
			'filterProgramId'  => $filter_prog,
			'trainingPrograms' => $training_programs_out,
			'teamSummary'      => [
				'totalBoard'    => $total_board_cnt,
				'totalStaff'    => $total_staff_cnt,
				'combinedTotal' => $total_board_cnt + $total_staff_cnt,
				'byNation'      => array_values( $by_nation_team ),
			],
			'profile'          => [
				'eeStartedYear'     => $profile && $profile['ee_started_year'] ? (int) $profile['ee_started_year'] : null,
				'multiplyingStatus' => $profile ? (string) $profile['multiplying_status'] : 'Emerging Nation',
				'multiplyingYear'   => $profile && $profile['multiplying_year'] ? (int) $profile['multiplying_year'] : null,
				'govRegStatus'      => $profile ? (string) $profile['gov_reg_status'] : 'Registered NGO / FBO',
				'govRegYear'        => $profile && $profile['gov_reg_year'] ? (int) $profile['gov_reg_year'] : null,
				'govRegNumber'      => $profile ? (string) $profile['gov_reg_number'] : '',
				'pinnedEvents'      => $pinned_events,
			],
			'scopeLeaders'     => $scope_leaders,
			'stats'            => $stats,
			'upcoming'         => $upcoming,
			'team'             => [ 'custom' => $custom_team, 'portalStaff' => $portal_staff ],
			'nations'          => array_values( $nation_rollup ),
			'regions'          => array_values( $regions_summary ),
			'continents'       => array_values( $continents_summary ),
			'targets'          => $targets_out,
			'stories'          => $stories,
			'storyCover'       => $story_cover,
			'storyCovers'      => $story_covers,
		], 200 );
	}

	/** Minimum width, in pixels, of a landscape photo that can carry the cover story. */
	public const COVER_MIN_WIDTH = 1200;
	/** A cover story posted within this many days counts as fresh. */
	public const COVER_FRESH_DAYS = 90;

	/**
	 * The Stories tab's cover stories (up to $limit distinct items). Worked out here because it uses
	 * comment state that read-only users never receive.
	 *
	 * Candidates must be showable (never "Internal only") and have no open comments. Among them: Featured
	 * first, then complete (title, quote and a real photo: landscape, at least COVER_MIN_WIDTH wide; a video
	 * counts only with such a photo as its poster), then fresh (last COVER_FRESH_DAYS days), then newest.
	 * When at least one eligible candidate exists, returns ONLY eligible ranked candidates up to $limit.
	 * Only when zero eligible candidates exist and $items is non-empty, falls back to the top newest
	 * items with 'photo' => false.
	 *
	 * @param list<array{id:int, title:string, quote:string, consent:string, hasVideo:bool, photoWidth:int, photoHeight:int, openComments:int, isFeatured:bool, createdAt:string}> $items
	 * @return list<array{id:int, photo:bool}>
	 */
	public static function pick_cover_stories( array $items, int $now, int $limit = 2 ): array {
		if ( empty( $items ) || $limit <= 0 ) {
			return [];
		}
		$fresh_after = gmdate( 'Y-m-d H:i:s', $now - self::COVER_FRESH_DAYS * 86400 );
		$real_photo  = static fn( array $s ): bool => (int) $s['photoWidth'] >= self::COVER_MIN_WIDTH && (int) $s['photoWidth'] > (int) $s['photoHeight'];
		$ranked      = [];
		foreach ( $items as $s ) {
			if ( 'no' === strtolower( (string) $s['consent'] ) || (int) $s['openComments'] > 0 ) {
				continue;
			}
			$photo    = $real_photo( $s );
			$complete = '' !== trim( (string) $s['title'] ) && '' !== trim( (string) $s['quote'] ) && $photo;
			$ranked[] = [
				'key'   => [ ! empty( $s['isFeatured'] ) ? 1 : 0, $complete ? 1 : 0, (string) $s['createdAt'] >= $fresh_after ? 1 : 0, (string) $s['createdAt'], (int) $s['id'] ],
				'id'    => (int) $s['id'],
				'photo' => $photo,
			];
		}
		if ( empty( $ranked ) ) {
			$fallback = $items;
			usort(
				$fallback,
				static fn( array $a, array $b ): int => [ (string) $b['createdAt'], (int) $b['id'] ] <=> [ (string) $a['createdAt'], (int) $a['id'] ]
			);
			$out  = [];
			$seen = [];
			foreach ( $fallback as $s ) {
				$id = (int) $s['id'];
				if ( isset( $seen[ $id ] ) ) {
					continue;
				}
				$seen[ $id ] = true;
				$out[]       = [ 'id' => $id, 'photo' => false ];
				if ( count( $out ) >= $limit ) {
					break;
				}
			}
			return $out;
		}
		usort( $ranked, static fn( array $a, array $b ): int => $b['key'] <=> $a['key'] );
		$out  = [];
		$seen = [];
		foreach ( $ranked as $entry ) {
			$id = (int) $entry['id'];
			if ( isset( $seen[ $id ] ) ) {
				continue;
			}
			$seen[ $id ] = true;
			$out[]       = [ 'id' => $id, 'photo' => (bool) $entry['photo'] ];
			if ( count( $out ) >= $limit ) {
				break;
			}
		}
		return $out;
	}

	/**
	 * The Stories tab's primary cover story (STORIES_MAGAZINE_SPEC §3.2).
	 *
	 * @param list<array{id:int, title:string, quote:string, consent:string, hasVideo:bool, photoWidth:int, photoHeight:int, openComments:int, isFeatured:bool, createdAt:string}> $items
	 * @return array{id:int, photo:bool}
	 */
	public static function pick_cover_story( array $items, int $now ): array {
		return self::pick_cover_stories( $items, $now, 1 )[0] ?? [ 'id' => 0, 'photo' => false ];
	}

	public static function handle_save_governance_profile( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$email = SessionManager::get_current_email();
		$ctx   = RbacGuard::build_context_for_email( $email );
		$body  = (array) $request->get_json_params();
		$stype = sanitize_key( (string) ( $body['scopeType'] ?? '' ) );
		$skey  = sanitize_text_field( (string) ( $body['scopeKey'] ?? '' ) );

		if ( ! in_array( $stype, [ 'nation', 'region', 'continent', 'global' ], true ) || '' === $skey ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid scope.' ], 400 );
		}
		if ( ! self::can_manage_governance_scope( $ctx, $stype, $skey ) ) {
			return new \WP_REST_Response( [ 'error' => 'Unauthorized for this scope.' ], 403 );
		}

		$allowed_statuses = [ 'Associate Nation', 'Guardian Nation', 'Emerging Nation', 'Growing Nation', 'Multiplying Nation' ];
		$mult_status      = sanitize_text_field( (string) ( $body['multiplyingStatus'] ?? 'Emerging Nation' ) );
		if ( ! in_array( $mult_status, $allowed_statuses, true ) ) {
			$mult_status = 'Emerging Nation';
		}

		$t_profiles = $wpdb->prefix . 'eemts_scope_profiles';
		$existing   = $wpdb->get_row(
			$wpdb->prepare( "SELECT id, pinned_events_json, featured_story_ids_json FROM {$t_profiles} WHERE scope_type = %s AND scope_key = %s", $stype, $skey ),
			ARRAY_A
		);

		$pinned_json = $existing ? (string) $existing['pinned_events_json'] : '[]';
		if ( isset( $body['pinnedEvents'] ) && is_array( $body['pinnedEvents'] ) ) {
			$clean = [];
			foreach ( array_slice( $body['pinnedEvents'], 0, 20 ) as $pe ) {
				$title = sanitize_text_field( (string) ( $pe['title'] ?? '' ) );
				$sdate = sanitize_text_field( (string) ( $pe['startDate'] ?? '' ) );
				if ( '' !== $title && '' !== $sdate ) {
					$clean[] = [
						'title'       => $title,
						'location'    => sanitize_text_field( (string) ( $pe['location'] ?? '' ) ),
						'startDate'   => $sdate,
						'endDate'     => sanitize_text_field( (string) ( $pe['endDate'] ?? $sdate ) ),
						'programName' => sanitize_text_field( (string) ( $pe['programName'] ?? 'Ministry Event' ) ),
						'nationName'  => sanitize_text_field( (string) ( $pe['nationName'] ?? '' ) ),
					];
				}
			}
			$pinned_json = wp_json_encode( $clean );
		}

		$row = [
			'scope_type'              => $stype,
			'scope_key'               => $skey,
			'ee_started_year'         => ! empty( $body['eeStartedYear'] ) ? (int) $body['eeStartedYear'] : null,
			'multiplying_status'      => $mult_status,
			'multiplying_year'        => ! empty( $body['multiplyingYear'] ) ? (int) $body['multiplyingYear'] : null,
			'gov_reg_status'          => sanitize_text_field( (string) ( $body['govRegStatus'] ?? 'Registered NGO / FBO' ) ),
			'gov_reg_year'            => ! empty( $body['govRegYear'] ) ? (int) $body['govRegYear'] : null,
			'gov_reg_number'          => sanitize_text_field( (string) ( $body['govRegNumber'] ?? '' ) ),
			'pinned_events_json'      => $pinned_json,
			'featured_story_ids_json' => $existing ? (string) $existing['featured_story_ids_json'] : '[]',
			'updated_by'              => (int) ( $ctx['userId'] ?? 0 ),
			'updated_at'              => current_time( 'mysql' ),
		];

		if ( $existing ) {
			$wpdb->update( $t_profiles, $row, [ 'id' => (int) $existing['id'] ] );
		} else {
			$wpdb->insert( $t_profiles, $row );
		}

		return new \WP_REST_Response( [ 'saved' => true ], 200 );
	}

	public static function handle_save_governance_team( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$email = SessionManager::get_current_email();
		$ctx   = RbacGuard::build_context_for_email( $email );
		$body  = (array) $request->get_json_params();
		$stype = sanitize_key( (string) ( $body['scopeType'] ?? '' ) );
		$skey  = sanitize_text_field( (string) ( $body['scopeKey'] ?? '' ) );

		if ( 'nation' !== $stype || ! self::can_manage_governance_scope( $ctx, 'nation', $skey ) ) {
			return new \WP_REST_Response( [ 'error' => 'Only the National Director or National Communications Coordinator can manage National Board & Staff.' ], 403 );
		}

		$full_name      = sanitize_text_field( (string) ( $body['fullName'] ?? '' ) );
		$role_title     = sanitize_text_field( (string) ( $body['roleTitle'] ?? '' ) );
		$phone_number   = sanitize_text_field( (string) ( $body['phoneNumber'] ?? '' ) );
		$expertise_area = sanitize_text_field( (string) ( $body['expertiseArea'] ?? '' ) );
		$member_status  = in_array( (string) ( $body['memberStatus'] ?? 'Current' ), [ 'Current', 'Left' ], true ) ? (string) $body['memberStatus'] : 'Current';

		if ( '' === $full_name || '' === $role_title ) {
			return new \WP_REST_Response( [ 'error' => 'Name and Role are required.' ], 400 );
		}

		$t_team = $wpdb->prefix . 'eemts_scope_team';
		$row    = [
			'scope_type'     => 'nation',
			'scope_key'      => $skey,
			'group_type'     => in_array( (string) ( $body['groupType'] ?? 'board' ), [ 'board', 'staff' ], true ) ? (string) $body['groupType'] : 'board',
			'full_name'      => $full_name,
			'role_title'     => $role_title,
			'phone_number'   => $phone_number,
			'year_joined'    => ! empty( $body['yearJoined'] ) ? (int) $body['yearJoined'] : null,
			'expertise_area' => $expertise_area,
			'member_status'  => $member_status,
			'year_left'      => ( 'Left' === $member_status && ! empty( $body['yearLeft'] ) ) ? (int) $body['yearLeft'] : null,
			'is_active'      => 1,
			'created_by'     => (int) ( $ctx['userId'] ?? 0 ),
			'updated_at'     => current_time( 'mysql' ),
		];

		$mid = (int) ( $body['id'] ?? 0 );
		if ( $mid > 0 ) {
			$wpdb->update( $t_team, $row, [ 'id' => $mid, 'scope_type' => 'nation', 'scope_key' => $skey ] );
		} else {
			$wpdb->insert( $t_team, $row );
			$mid = (int) $wpdb->insert_id;
		}

		return new \WP_REST_Response( [ 'saved' => true, 'id' => $mid ], 200 );
	}

	public static function handle_delete_governance_team( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$email = SessionManager::get_current_email();
		$ctx   = RbacGuard::build_context_for_email( $email );
		$body  = (array) $request->get_json_params();
		$stype = sanitize_key( (string) ( $body['scopeType'] ?? '' ) );
		$skey  = sanitize_text_field( (string) ( $body['scopeKey'] ?? '' ) );
		$mid   = (int) ( $body['id'] ?? 0 );

		if ( 'nation' !== $stype || ! self::can_manage_governance_scope( $ctx, 'nation', $skey ) ) {
			return new \WP_REST_Response( [ 'error' => 'Unauthorized.' ], 403 );
		}

		$t_team = $wpdb->prefix . 'eemts_scope_team';
		$wpdb->update( $t_team, [ 'is_active' => 0, 'updated_at' => current_time( 'mysql' ) ], [ 'id' => $mid, 'scope_type' => 'nation', 'scope_key' => $skey ] );

		return new \WP_REST_Response( [ 'deleted' => true ], 200 );
	}

	/**
	 * Stars or un-stars a story on a governance scope's Stories Wall.
	 *
	 * SECURITY (6.9.6, audit P2-1): only people who manage that scope (can_manage_governance_scope:
	 * admins, global, the nation's ND or comms, the region's leaders, continental comms/VPs) may change
	 * it; the scope type is validated, a story can only be starred on a scope it belongs to, and every
	 * change is audited. Un-starring a story already on the list is always allowed to the scope's
	 * managers, so stale entries can be cleaned up.
	 */
	public static function handle_toggle_featured_story( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$email = SessionManager::get_current_email();
		$ctx   = RbacGuard::build_context_for_email( $email );
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Not authenticated.' ], 401 );
		}
		$body  = (array) $request->get_json_params();
		$stype = sanitize_key( (string) ( $body['scopeType'] ?? '' ) );
		$skey  = sanitize_text_field( (string) ( $body['scopeKey'] ?? '' ) );
		$sid   = (int) ( $body['storyId'] ?? 0 );

		if ( ! in_array( $stype, [ 'nation', 'region', 'continent', 'global' ], true ) || '' === $skey || $sid <= 0 ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid scope or story.' ], 400 );
		}
		if ( ! self::can_manage_governance_scope( $ctx, $stype, $skey ) ) {
			return new \WP_REST_Response( [ 'error' => 'You do not have permission to feature stories in this scope.' ], 403 );
		}

		$t_profiles = $wpdb->prefix . 'eemts_scope_profiles';
		$existing   = $wpdb->get_row(
			$wpdb->prepare( "SELECT id, featured_story_ids_json FROM {$t_profiles} WHERE scope_type = %s AND scope_key = %s", $stype, $skey ),
			ARRAY_A
		);

		$ids = $existing && ! empty( $existing['featured_story_ids_json'] )
			? array_map( 'intval', ( json_decode( (string) $existing['featured_story_ids_json'], true ) ?: [] ) )
			: [];

		if ( in_array( $sid, $ids, true ) ) {
			$ids  = array_values( array_diff( $ids, [ $sid ] ) );
			$feat = false;
		} else {
			if ( ! self::story_belongs_to_scope( $sid, $stype, $skey ) ) {
				return new \WP_REST_Response( [ 'error' => 'This story does not belong to this scope.' ], 403 );
			}
			$ids[] = $sid;
			$feat  = true;
		}

		if ( $existing ) {
			$wpdb->update( $t_profiles, [ 'featured_story_ids_json' => wp_json_encode( $ids ) ], [ 'id' => (int) $existing['id'] ] );
		} else {
			$wpdb->insert( $t_profiles, [
				'scope_type'              => $stype,
				'scope_key'               => $skey,
				'featured_story_ids_json' => wp_json_encode( $ids ),
				'updated_by'              => (int) ( $ctx['userId'] ?? 0 ),
				'updated_at'              => current_time( 'mysql' ),
			] );
		}

		RbacGuard::log_audit(
			$email,
			(string) ( $ctx['name'] ?? '' ),
			(string) ( $ctx['role'] ?? '' ),
			$feat ? 'STORY_FEATURED' : 'STORY_UNFEATURED',
			sprintf( '%s story #%d on the %s scope "%s".', $feat ? 'Featured' : 'Removed featured', $sid, $stype, $skey )
		);

		return new \WP_REST_Response( [ 'featured' => $feat, 'storyId' => $sid ], 200 );
	}

	/**
	 * Whether a story's record lies inside a governance scope (nation, region or continent by name;
	 * any story for the global scope).
	 */
	public static function story_belongs_to_scope( int $story_id, string $scope_type, string $scope_key ): bool {
		global $wpdb;
		$p   = $wpdb->prefix;
		$row = $wpdb->get_row(
			$wpdb->prepare( "SELECT record_type, record_code FROM {$p}eemts_stories WHERE id = %d LIMIT 1", $story_id ),
			ARRAY_A
		);
		if ( ! is_array( $row ) || '' === (string) ( $row['record_code'] ?? '' ) ) {
			return false;
		}
		if ( 'global' === $scope_type ) {
			return true;
		}
		$rtype = strtolower( (string) ( $row['record_type'] ?? '' ) );
		if ( 'standalone' === $rtype ) {
			// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin table names.
			$geo = $wpdb->get_row(
				$wpdb->prepare(
					"SELECT n.name AS nation, r.name AS region, c.name AS continent
					 FROM {$p}eemts_stories s
					 INNER JOIN {$p}eemts_nations n ON s.nation_id = n.id
					 LEFT JOIN {$p}eemts_regions r ON n.region_id = r.id
					 LEFT JOIN {$p}eemts_continents c ON n.continent_id = c.id
					 WHERE s.id = %d LIMIT 1",
					$story_id
				),
				ARRAY_A
			);
			// phpcs:enable WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		} else {
			$is_impl = in_array( $rtype, [ 'implementation', 'impl' ], true );
			$table   = $is_impl ? "{$p}eemts_implementations" : "{$p}eemts_workshops";
			$geo     = $wpdb->get_row(
				$wpdb->prepare(
					"SELECT n.name AS nation, r.name AS region, c.name AS continent
					 FROM {$table} rec
					 INNER JOIN {$p}eemts_nations n ON rec.nation_id = n.id
					 LEFT JOIN {$p}eemts_regions r ON n.region_id = r.id
					 LEFT JOIN {$p}eemts_continents c ON n.continent_id = c.id
					 WHERE rec.code = %s LIMIT 1",
					(string) $row['record_code']
				),
				ARRAY_A
			);
		}
		if ( ! is_array( $geo ) ) {
			return false;
		}
		$have = strtolower( trim( (string) ( $geo[ $scope_type ] ?? '' ) ) );
		return '' !== $have && strtolower( trim( $scope_key ) ) === $have;
	}

	/**
	 * Resolves the nation name of a workshop / implementation record ('' when not found).
	 */
	private static function record_nation_name( string $type, string $code ): string {
		global $wpdb;
		if ( 'standalone' === $type ) {
			return (string) $wpdb->get_var(
				$wpdb->prepare(
					"SELECT n.name FROM {$wpdb->prefix}eemts_stories s INNER JOIN {$wpdb->prefix}eemts_nations n ON s.nation_id = n.id WHERE s.record_type = 'standalone' AND s.record_code = %s LIMIT 1",
					$code
				)
			);
		}
		$table = ( 'implementation' === $type || 'impl' === $type ) ? $wpdb->prefix . 'eemts_implementations' : $wpdb->prefix . 'eemts_workshops';
		return (string) $wpdb->get_var(
			$wpdb->prepare(
				"SELECT n.name FROM {$table} r INNER JOIN {$wpdb->prefix}eemts_nations n ON r.nation_id = n.id WHERE r.code = %s LIMIT 1",
				$code
			)
		);
	}

	/**
	 * True when the context may act on records of the given nation.
	 */
	private static function ctx_covers_nation( array $ctx, string $nation ): bool {
		if ( ! empty( $ctx['isAdmin'] ) ) {
			return true;
		}
		return '' !== $nation && in_array( $nation, self::collect_allowed_nations( $ctx ), true );
	}

	public static function collect_allowed_nations( array $ctx ): array {
		$out  = [];
		$cmap = $ctx['continentMap'] ?? [];
		foreach ( $cmap as $regions ) {
			if ( ! is_array( $regions ) ) {
				continue;
			}
			foreach ( $regions as $nations ) {
				if ( is_array( $nations ) ) {
					foreach ( $nations as $nat ) {
						if ( is_string( $nat ) && $nat !== '' && ! in_array( $nat, $out, true ) ) {
							$out[] = $nat;
						}
					}
				} elseif ( is_string( $nations ) && $nations !== '' && ! in_array( $nations, $out, true ) ) {
					$out[] = $nations;
				}
			}
		}
		return $out;
	}

	/**
	 * Dispatches a signed HMAC-SHA256 JSON webhook payload when configured by the administrator.
	 */
	public static function dispatch_outbound_webhook( string $event_name, array $payload ): void {
		$hook_url = trim( (string) get_option( 'eemts_outbound_webhook_url', '' ) );
		$scheme   = strtolower( (string) parse_url( $hook_url, PHP_URL_SCHEME ) );
		if ( '' === $hook_url || ! in_array( $scheme, [ 'http', 'https' ], true ) || ! filter_var( $hook_url, FILTER_VALIDATE_URL ) ) {
			return;
		}
		if ( function_exists( 'wp_http_validate_url' ) && false === wp_http_validate_url( $hook_url ) ) {
			return;
		}
		$secret = class_exists( '\EEMTS\Security\Crypto' )
			? \EEMTS\Security\Crypto::get_secret_option( 'eemts_outbound_webhook_secret', 'EEMTS_WEBHOOK_SECRET' )
			: (string) get_option( 'eemts_outbound_webhook_secret', '' );
		$body = (string) wp_json_encode( [
			'event'     => $event_name,
			'timestamp' => gmdate( 'c' ),
			'version'   => defined( 'EEMTS_VERSION' ) ? EEMTS_VERSION : '6.5.0',
			'data'      => $payload,
		] );
		$sig      = '' !== $secret ? hash_hmac( 'sha256', $body, $secret ) : '';
		$post_fn  = function_exists( 'wp_safe_remote_post' ) ? 'wp_safe_remote_post' : 'wp_remote_post';
		$post_fn( $hook_url, [
			'headers'  => [
				'Content-Type'      => 'application/json',
				'X-EEMTS-Event'     => $event_name,
				'X-EEMTS-Signature' => $sig,
			],
			'body'     => $body,
			'timeout'  => 6,
			'blocking' => false,
		] );
	}

	/**
	 * Read-Only BI / Power BI / Looker Studio Connector (`GET /eemts/v1/bi/summary`).
	 * Authenticated via either an active EEMTS session or the `X-EEMTS-BI-Key` header.
	 */
	public static function handle_bi_summary( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$stored_key = class_exists( '\EEMTS\Security\Crypto' )
			? \EEMTS\Security\Crypto::get_secret_option( 'eemts_bi_connector_key', 'EEMTS_BI_API_KEY' )
			: (string) get_option( 'eemts_bi_connector_key', '' );
		// Header only: query-string keys leak into access logs, proxies, and browser history.
		$provided_key = trim( (string) $request->get_header( 'X-EEMTS-BI-Key' ) );

		$authorized = false;
		if ( '' !== $stored_key && '' !== $provided_key && hash_equals( $stored_key, $provided_key ) ) {
			$authorized = true;
		} else {
			$ctx = self::current_context();
			if ( ! isset( $ctx['error'] ) && ( ! empty( $ctx['isAdmin'] ) || ! empty( $ctx['isGlobal'] ) ) ) {
				$authorized = true;
			}
		}

		if ( ! $authorized ) {
			return new \WP_REST_Response( [ 'error' => 'Unauthorized BI connector request. Provide a valid X-EEMTS-BI-Key header.' ], 401 );
		}

		$nations = $wpdb->get_results(
			"SELECT n.id, n.name AS nation, n.iso_code, r.name AS region, c.name AS continent,
			        (SELECT COUNT(*) FROM {$wpdb->prefix}eemts_workshops w WHERE w.nation_id = n.id AND w.status <> 'Cancelled') AS workshops,
			        (SELECT COALESCE(SUM(w.participants_count), 0) FROM {$wpdb->prefix}eemts_workshops w WHERE w.nation_id = n.id AND w.status <> 'Cancelled') AS trainees,
			        (SELECT COUNT(*) FROM {$wpdb->prefix}eemts_implementations im WHERE im.nation_id = n.id AND im.status <> 'Halted') AS implementations,
			        (SELECT COALESCE(SUM(GREATEST(im.enrolled_participants, im.grad_participants)), 0) FROM {$wpdb->prefix}eemts_implementations im WHERE im.nation_id = n.id AND im.status <> 'Halted') AS participants_reached
			 FROM {$wpdb->prefix}eemts_nations n
			 LEFT JOIN {$wpdb->prefix}eemts_regions r ON n.region_id = r.id
			 LEFT JOIN {$wpdb->prefix}eemts_continents c ON n.continent_id = c.id
			 WHERE n.is_active = 1
			 ORDER BY c.name ASC, n.name ASC",
			ARRAY_A
		) ?: [];

		return new \WP_REST_Response( [
			'generatedAt' => gmdate( 'c' ),
			'version'     => defined( 'EEMTS_VERSION' ) ? EEMTS_VERSION : '6.5.0',
			'nations'     => $nations,
		], 200 );
	}
}
