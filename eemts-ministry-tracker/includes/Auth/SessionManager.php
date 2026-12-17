<?php
namespace EEMTS\Auth;

use EEMTS\Logging\SystemLogger;
use EEMTS\Mail\EmailTemplate;
use EEMTS\Mail\SmtpMailer;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class SessionManager {

	private const COOKIE_NAME         = 'eemts_auth_token';
	public const SESSIONS_OPTION      = 'eemts_active_sessions'; // Legacy (pre-6.9.1) store, migrated by Installer.
	private const IDLE_SECONDS        = 1800; // 30 minutes of inactivity before prompt
	private const TTL_SECONDS         = 2700; // 45 minutes server session buffer (30m idle + 15m grace)
	private const COOKIE_TTL_SECONDS  = 3600; // 60 minutes sliding browser cookie TTL
	private const MAX_ATTEMPTS        = 5;
	private const DAILY_PIN_FAIL_CAP  = 15;   // Per-account failed PIN attempts per rolling 24h before a 24h lock

	public const OPTION_FROM_NAME  = 'eemts_mail_from_name';
	public const OPTION_FROM_EMAIL = 'eemts_mail_from_email';

	/** @var string 'cookie' | 'header' | '' — where the current request's session token came from. */
	private static string $token_source = '';

	/** @var array<string, string> Per-request memo of token_hash => email. */
	private static array $email_memo = [];

	/** @var array<string, bool> Per-request memo of token_hash => "second factor still to be enrolled". */
	private static array $mfa_pending_memo = [];

	/**
	 * Reads the active session token from the HTTP-only cookie first, falling back to
	 * the X-EEMTS-Session header if a reverse proxy / CDN strips cookies on /wp-json/.
	 */
	private static function extract_request_token(): string {
		if ( ! empty( $_COOKIE[ self::COOKIE_NAME ] ) ) {
			self::$token_source = 'cookie';
			return sanitize_text_field( wp_unslash( (string) $_COOKIE[ self::COOKIE_NAME ] ) );
		}
		if ( ! empty( $_SERVER['HTTP_X_EEMTS_SESSION'] ) ) {
			self::$token_source = 'header';
			return sanitize_text_field( wp_unslash( (string) $_SERVER['HTTP_X_EEMTS_SESSION'] ) );
		}
		self::$token_source = '';
		return '';
	}

	private static function sessions_table(): string {
		global $wpdb;
		return $wpdb->prefix . 'eemts_sessions';
	}

	/**
	 * Persists a hashed session in the indexed `eemts_sessions` table (one row per session),
	 * replacing the pre-6.9.1 single-option store that was rewritten on every heartbeat.
	 */
	private static function store_session_payload( string $token_hash, array $payload ): void {
		global $wpdb;
		$now   = time();
		$table = self::sessions_table();
		$wpdb->query(
			$wpdb->prepare(
				"INSERT INTO {$table} (token_hash, email, issued_at, last_active, expires_at)
				 VALUES (%s, %s, %d, %d, %d)
				 ON DUPLICATE KEY UPDATE last_active = VALUES(last_active), expires_at = VALUES(expires_at)",
				$token_hash,
				strtolower( trim( (string) ( $payload['email'] ?? '' ) ) ),
				(int) ( $payload['issued_at'] ?? $now ),
				(int) ( $payload['last_active'] ?? $now ),
				$now + self::TTL_SECONDS
			)
		);
		// Opportunistic cleanup (~2% of writes) so expired rows never accumulate between daily cron runs.
		if ( wp_rand( 1, 50 ) === 1 ) {
			self::purge_expired_sessions();
		}
	}

	private static function load_session_payload( string $token_hash ): ?array {
		global $wpdb;
		$table = self::sessions_table();
		$row   = $wpdb->get_row(
			// SELECT * keeps sign-in working even if a later column (mfa_pending, 6.9.5) is not there yet.
			$wpdb->prepare( "SELECT * FROM {$table} WHERE token_hash = %s LIMIT 1", $token_hash ),
			ARRAY_A
		);
		if ( ! is_array( $row ) || empty( $row['email'] ) ) {
			return null;
		}
		if ( (int) $row['expires_at'] <= time() ) {
			self::delete_session_payload( $token_hash );
			return null;
		}
		return [
			'email'       => (string) $row['email'],
			'issued_at'   => (int) $row['issued_at'],
			'last_active' => (int) $row['last_active'],
			'expires_at'  => (int) $row['expires_at'],
			'mfa_pending' => ! empty( $row['mfa_pending'] ),
		];
	}

	private static function delete_session_payload( string $token_hash ): void {
		global $wpdb;
		$wpdb->delete( self::sessions_table(), [ 'token_hash' => $token_hash ], [ '%s' ] );
		unset( self::$email_memo[ $token_hash ], self::$mfa_pending_memo[ $token_hash ] );
	}

	/**
	 * Deletes expired sessions. Called from daily maintenance and opportunistically on writes.
	 */
	public static function purge_expired_sessions(): void {
		global $wpdb;
		$table = self::sessions_table();
		$wpdb->query( $wpdb->prepare( "DELETE FROM {$table} WHERE expires_at <= %d", time() ) );
	}

	/**
	 * Revokes every active session for an email (used when access is suspended or revoked).
	 */
	public static function revoke_sessions_for_email( string $email ): void {
		global $wpdb;
		$clean = strtolower( trim( $email ) );
		if ( '' === $clean ) {
			return;
		}
		$wpdb->delete( self::sessions_table(), [ 'email' => $clean ], [ '%s' ] );
		self::$email_memo       = [];
		self::$mfa_pending_memo = [];
	}

	/**
	 * Resolves the signed-in portal user from a session token issued by
	 * PIN, PIN + TOTP, passkey, or PIN-reset sign-in.
	 * No public signup and no WordPress auto-login bypass on the frontend portal.
	 */
	public static function get_current_email(): string {
		$token = self::extract_request_token();
		if ( $token === '' ) {
			return '';
		}

		$token_hash = hash( 'sha256', $token );
		if ( isset( self::$email_memo[ $token_hash ] ) ) {
			return self::$email_memo[ $token_hash ];
		}
		$payload = self::load_session_payload( $token_hash );
		if ( ! is_array( $payload ) || empty( $payload['email'] ) ) {
			return '';
		}

		$now = time();
		// Slide server-side inactivity TTL (throttle writes to once per 60s)
		if ( ( $now - (int) ( $payload['last_active'] ?? 0 ) ) >= 60 ) {
			$payload['last_active'] = $now;
			self::store_session_payload( $token_hash, $payload );
			if ( ! headers_sent() ) {
				self::set_auth_cookie( $token, $now + self::COOKIE_TTL_SECONDS );
			}
		}

		$email                                 = strtolower( trim( (string) $payload['email'] ) );
		self::$email_memo[ $token_hash ]       = $email;
		self::$mfa_pending_memo[ $token_hash ] = ! empty( $payload['mfa_pending'] );
		return $email;
	}

	/**
	 * SECURITY (6.9.5): true while the current session belongs to an account that must use a second
	 * factor but signed in with its PIN alone and has not yet set up an Authenticator App. Such a
	 * session may only enrol 2FA, keep itself alive and sign out (RestRoutes::enforce_mfa_enrolment).
	 */
	public static function current_session_mfa_pending(): bool {
		if ( '' === self::get_current_email() ) {
			return false;
		}
		return ! empty( self::$mfa_pending_memo[ self::current_token_hash() ] );
	}

	/**
	 * Marks the current session as fully verified once the Authenticator App has been enrolled.
	 */
	public static function clear_mfa_pending_for_current_session(): void {
		global $wpdb;
		$token_hash = self::current_token_hash();
		if ( '' === $token_hash ) {
			return;
		}
		$wpdb->update( self::sessions_table(), [ 'mfa_pending' => 0 ], [ 'token_hash' => $token_hash ], [ '%d' ], [ '%s' ] );
		self::$mfa_pending_memo[ $token_hash ] = false;
	}

	/**
	 * Per-session CSRF token: HMAC of the session hash with the site nonce salt.
	 * Cross-site pages can never read or derive it, so requiring it as the
	 * X-EEMTS-CSRF header on cookie-authenticated writes blocks CSRF.
	 */
	private static function csrf_for_hash( string $token_hash ): string {
		return hash_hmac( 'sha256', 'csrf|' . $token_hash, wp_salt( 'nonce' ) );
	}

	/**
	 * Returns the CSRF token for the current request's session ('' when not signed in).
	 */
	public static function get_csrf_token(): string {
		$token = self::extract_request_token();
		if ( '' === $token || '' === self::get_current_email() ) {
			return '';
		}
		return self::csrf_for_hash( hash( 'sha256', $token ) );
	}

	/**
	 * SHA-256 hash of the current request's session token ('' when there is none). Signed media URLs
	 * are bound to it, so signing out or revoking the session also revokes those URLs.
	 */
	public static function current_token_hash(): string {
		$token = self::extract_request_token();
		return '' === $token ? '' : hash( 'sha256', $token );
	}

	/**
	 * Where the current request's session token came from: 'cookie', 'header' or ''. Reported by
	 * /bootstrap so a host that strips the session cookie can be diagnosed from the browser.
	 */
	public static function current_token_source(): string {
		self::extract_request_token();
		return self::$token_source;
	}

	/**
	 * Email of the live (unexpired) session with this token hash, or '' when there is none.
	 */
	public static function email_for_token_hash( string $token_hash ): string {
		if ( ! preg_match( '/^[a-f0-9]{64}$/', $token_hash ) ) {
			return '';
		}
		$payload = self::load_session_payload( $token_hash );
		return is_array( $payload ) ? strtolower( trim( (string) $payload['email'] ) ) : '';
	}

	/**
	 * Non-secret, per-user cache partition key used by the service worker so cached API
	 * responses are never shared between different people on the same device.
	 */
	public static function get_cache_scope( string $email ): string {
		return substr( hash_hmac( 'sha256', 'scope|' . strtolower( trim( $email ) ), wp_salt( 'nonce' ) ), 0, 16 );
	}

	/**
	 * CSRF gate for state-changing requests. Requests authenticated purely by the
	 * X-EEMTS-Session header are inherently CSRF-safe (a cross-site page cannot know the
	 * token). Cookie-authenticated writes must echo the session's CSRF token.
	 */
	public static function request_passes_csrf( \WP_REST_Request $request ): bool {
		$method = strtoupper( (string) $request->get_method() );
		if ( in_array( $method, [ 'GET', 'HEAD', 'OPTIONS' ], true ) ) {
			return true;
		}
		$token = self::extract_request_token();
		if ( '' === $token || 'cookie' !== self::$token_source ) {
			return true;
		}
		if ( '' === self::get_current_email() ) {
			return true; // Not signed in: nothing to forge; handlers enforce their own auth.
		}
		$provided = trim( (string) $request->get_header( 'X-EEMTS-CSRF' ) );
		return '' !== $provided && hash_equals( self::csrf_for_hash( hash( 'sha256', $token ) ), $provided );
	}

	/**
	 * Client IP for rate limiting and device signatures. Behind a reverse proxy / CDN, define
	 * EEMTS_TRUSTED_PROXY_HEADER in wp-config.php (e.g. 'HTTP_CF_CONNECTING_IP' or
	 * 'HTTP_X_FORWARDED_FOR'); otherwise REMOTE_ADDR is used. Never trusts headers by default.
	 */
	public static function client_ip(): string {
		if ( defined( 'EEMTS_TRUSTED_PROXY_HEADER' ) ) {
			$hdr = (string) EEMTS_TRUSTED_PROXY_HEADER;
			if ( '' !== $hdr && ! empty( $_SERVER[ $hdr ] ) ) {
				$first = trim( explode( ',', sanitize_text_field( wp_unslash( (string) $_SERVER[ $hdr ] ) ) )[0] );
				if ( filter_var( $first, FILTER_VALIDATE_IP ) ) {
					return $first;
				}
			}
		}
		$ip = sanitize_text_field( wp_unslash( (string) ( $_SERVER['REMOTE_ADDR'] ?? '' ) ) );
		return filter_var( $ip, FILTER_VALIDATE_IP ) ? $ip : 'unknown';
	}

	/**
	 * Builds reliable RFC-compliant email headers using configured Sender Name & Email
	 * so shared hosts / Gmail do not silently reject default wordpress@domain messages.
	 *
	 * @return array<string, mixed> SmtpMailer::send() result (sent, error, ...).
	 */
	public static function deliver_email( string $to, string $subject, string $html_body, bool $capture_debug = false, string $purpose = 'welcome', string $alt_text = '' ): array {
		EmailTemplate::set_recipient_context( $to );
		return SmtpMailer::send( $to, $subject, $html_body, $capture_debug, $purpose, $alt_text );
	}

	private static function set_auth_cookie( string $value, int $expires ): void {
		$forwarded_proto = isset( $_SERVER['HTTP_X_FORWARDED_PROTO'] )
			? strtolower( trim( sanitize_text_field( wp_unslash( (string) $_SERVER['HTTP_X_FORWARDED_PROTO'] ) ) ) )
			: '';
		$is_https = is_ssl() || 'https' === $forwarded_proto;
		$opts = [
			'expires'  => $expires,
			'path'     => '/',
			'secure'   => $is_https,
			'httponly' => true,
			'samesite' => 'Lax',
		];
		if ( defined( 'COOKIE_DOMAIN' ) && '' !== (string) COOKIE_DOMAIN ) {
			$opts['domain'] = (string) COOKIE_DOMAIN;
		}
		setcookie( self::COOKIE_NAME, $value, $opts );
	}

	public static function refresh_session(): array {
		$token = self::extract_request_token();
		if ( $token === '' ) {
			return [ 'error' => 'Session expired. Please sign in again.' ];
		}

		$token_hash = hash( 'sha256', $token );
		$payload    = self::load_session_payload( $token_hash );
		if ( ! is_array( $payload ) || empty( $payload['email'] ) ) {
			return [ 'error' => 'Session expired due to inactivity. Please sign in again.' ];
		}

		$now                    = time();
		$payload['last_active'] = $now;
		self::store_session_payload( $token_hash, $payload );
		if ( ! headers_sent() ) {
			self::set_auth_cookie( $token, $now + self::COOKIE_TTL_SECONDS );
		}

		return [
			'authenticated'  => true,
			'idleTimeoutSec' => self::IDLE_SECONDS,
		];
	}

	public static function clear_session(): void {
		$token = self::extract_request_token();
		if ( $token !== '' ) {
			self::delete_session_payload( hash( 'sha256', $token ) );
		}
		if ( ! headers_sent() ) {
			self::set_auth_cookie( '', time() - 3600 );
		}
	}

	private static function issue_ephemeral_auth_token( string $purpose, string $email, int $ttl = 600 ): string {
		$raw = bin2hex( random_bytes( 24 ) );
		set_transient( 'eemts_eph_' . $purpose . '_' . hash( 'sha256', $raw ), strtolower( trim( $email ) ), $ttl );
		return $raw;
	}

	private static function consume_ephemeral_auth_token( string $purpose, string $raw_token ): string {
		$clean = sanitize_text_field( trim( $raw_token ) );
		if ( '' === $clean ) {
			return '';
		}
		$k     = 'eemts_eph_' . $purpose . '_' . hash( 'sha256', $clean );
		$email = strtolower( sanitize_email( (string) get_transient( $k ) ) );
		if ( is_email( $email ) ) {
			delete_transient( $k );
			return $email;
		}
		return '';
	}

	private static function check_client_ip_rate_limit( string $bucket, int $max_per_15m = 25 ): bool {
		$ip  = self::client_ip();
		$key = 'eemts_iprl_' . $bucket . '_' . md5( $ip );
		$cnt = (int) get_transient( $key );
		if ( $cnt >= $max_per_15m ) {
			return false;
		}
		set_transient( $key, $cnt + 1, 900 );
		return true;
	}

	public static function initiate_login( string $email ): array {
		if ( ! self::check_client_ip_rate_limit( 'init', 30 ) ) {
			return [ 'error' => 'Too many sign-in attempts from this network. Please wait 15 minutes and try again.' ];
		}
		$clean = strtolower( sanitize_email( $email ) );
		if ( ! is_email( $clean ) ) {
			return [ 'error' => 'Please enter a valid registered email address.' ];
		}

		// Uniform response for unregistered and PIN-configured accounts so this public endpoint
		// cannot be used to enumerate registered leaders or harvest names / 2FA / passkey status.
		$uniform_pin_step = [
			'success'       => true,
			'authStep'      => 'pin',
			'isFirstAccess' => false,
			'hasPin'        => true,
		];

		$ctx = RbacGuard::build_context_for_email( $clean );
		if ( isset( $ctx['error'] ) ) {
			RbacGuard::log_audit( $clean, 'Unauthorized Visitor', 'None', 'UNAUTHORIZED_LOGIN_ATTEMPT', "Blocked login attempt for unregistered email: {$clean}." );
			SystemLogger::caution( 'auth', "Unauthorized login attempt blocked for {$clean}", [ 'email' => $clean ], 0, $clean );
			return $uniform_pin_step;
		}

		$auth_prof  = UserManager::get_auth_profile( $clean );
		$name_parts = preg_split( '/\s+/', trim( (string) $ctx['name'] ), 2 );
		$first_name = $name_parts[0] ?? (string) $ctx['name'];

		if ( ! empty( $auth_prof['hasPin'] ) ) {
			return $uniform_pin_step;
		}

		// First-time user without a 4-digit PIN -> send Welcome First-Time Setup Link email
		$setup_url  = self::issue_first_time_setup_link( $clean );
		$scope_lbl  = ! empty( $ctx['userNation'] ) ? (string) $ctx['userNation'] : ( ! empty( $ctx['authRegions'] ) ? (string) $ctx['authRegions'][0] : 'Global' );
		$cont_lbl   = ! empty( $ctx['authContinents'] ) ? (string) $ctx['authContinents'][0] : 'Global';
		$tpl        = EmailTemplate::build_welcome_email( (string) $ctx['name'], (string) $ctx['role'], $scope_lbl, $cont_lbl, $setup_url );
		$mail_res   = self::deliver_email( $clean, $tpl['subject'], $tpl['html'], false, 'welcome', $tpl['text'] );
		if ( ! $mail_res['sent'] ) {
			return [ 'error' => 'Unable to send your First-Time Setup Link email: ' . ( $mail_res['error'] ?: 'SMTP error' ) ];
		}
		RbacGuard::log_audit( $clean, (string) $ctx['name'], (string) $ctx['role'], 'FIRST_SETUP_LINK_SENT', 'Sent First-Time Setup Link to ' . $clean );
		return [
			'success'       => true,
			'authStep'      => 'welcome-sent',
			'isFirstAccess' => true,
			'firstName'     => $first_name,
		];
	}

	/**
	 * Verifies a user's 4-digit Login PIN.
	 * When Authenticator App TOTP 2FA is enabled on the account, returns a short-lived
	 * `totpChallengeToken` to complete the second factor before issuing a portal session.
	 */
	public static function login_with_pin( string $email, string $pin ): array {
		if ( ! self::check_client_ip_rate_limit( 'pin', 25 ) ) {
			return [ 'error' => 'Too many PIN attempts from this network. Please wait 15 minutes.' ];
		}
		$clean     = strtolower( sanitize_email( $email ) );
		$clean_pin = preg_replace( '/\D/', '', $pin );
		if ( ! is_email( $clean ) || strlen( $clean_pin ) !== 4 ) {
			return [ 'error' => 'Please enter your valid email and 4-digit Login PIN.' ];
		}

		$hash     = hash( 'sha256', $clean );
		$lock_key = 'eemts_pin_lock_' . $hash;
		$fail_key = 'eemts_pin_fail_' . $hash;
		$day_key  = 'eemts_pin_day_' . $hash;
		if ( get_transient( $lock_key ) ) {
			return [ 'error' => 'Too many incorrect PIN attempts. Please wait or select "Forgot PIN?" to reset via email.' ];
		}

		if ( ! UserManager::verify_user_pin( $clean, $clean_pin ) ) {
			// Rolling 24h cap: a 4-digit PIN space cannot be walked by repeated 15-minute windows.
			$day      = get_transient( $day_key );
			$day      = is_array( $day ) ? $day : [ 'count' => 0, 'since' => time(), 'locks' => 0 ];
			$day['count'] = (int) $day['count'] + 1;
			$day_ttl  = max( 60, 86400 - ( time() - (int) $day['since'] ) );
			set_transient( $day_key, $day, $day_ttl );
			if ( $day['count'] >= self::DAILY_PIN_FAIL_CAP ) {
				set_transient( $lock_key, 1, 86400 );
				delete_transient( $fail_key );
				RbacGuard::log_audit( $clean, $clean, 'Auth', 'PIN_DAILY_LOCKOUT', '4-digit PIN locked for 24 hours after ' . self::DAILY_PIN_FAIL_CAP . ' failed attempts in 24 hours.' );
				return [ 'error' => 'Too many incorrect PIN attempts today. Sign-in is locked for 24 hours—select "Forgot PIN?" to reset via email and unlock.' ];
			}

			$attempts = (int) get_transient( $fail_key ) + 1;
			if ( $attempts >= self::MAX_ATTEMPTS ) {
				// Progressive backoff within the rolling day: 15 min, then 60 min; the daily cap above
				// then holds the lock until the emailed "Forgot PIN?" reset (complete_pin_reset clears it).
				$day['locks'] = (int) ( $day['locks'] ?? 0 ) + 1;
				set_transient( $day_key, $day, $day_ttl );
				$lock_secs    = $day['locks'] > 1 ? 3600 : 900;
				$lock_minutes = (int) ( $lock_secs / 60 );
				set_transient( $lock_key, 1, $lock_secs );
				delete_transient( $fail_key );
				RbacGuard::log_audit( $clean, $clean, 'Auth', 'PIN_LOCKOUT', "4-digit PIN locked for {$lock_minutes} minutes after " . self::MAX_ATTEMPTS . ' failed attempts (lock #' . (int) $day['locks'] . ' today).' );
				return [ 'error' => "Too many incorrect PIN attempts. Locked for {$lock_minutes} minutes—select \"Forgot PIN?\" to reset by email and unlock now." ];
			}
			set_transient( $fail_key, $attempts, 900 );
			$left = self::MAX_ATTEMPTS - $attempts;
			return [ 'error' => "Incorrect 4-digit PIN. {$left} attempt(s) remaining." ];
		}

		delete_transient( $fail_key );
		delete_transient( $day_key );
		$auth_prof = UserManager::get_auth_profile( $clean );
		if ( ! empty( $auth_prof['totpEnabled'] ) ) {
			$totp_token = self::issue_ephemeral_auth_token( 'totp_verify', $clean, 900 );
			return [
				'success'       => true,
				'requiresTotp'  => true,
				'totpToken'     => $totp_token,
				'totpExpiresIn' => 900,
			];
		}

		return self::issue_session_for_email( $clean, 'PIN_LOGIN', 'Verified access via 4-digit Login PIN.' );
	}

	/**
	 * Completes the 2nd factor (6-digit Authenticator App TOTP code) after PIN or Biometric check.
	 * Peeks the 15-minute `totpToken` first so a retry or slight delay does not destroy the 2FA session.
	 */
	public static function verify_totp_step( string $totp_token, string $code ): array {
		$clean_tok = sanitize_text_field( trim( $totp_token ) );
		$t_key     = '' !== $clean_tok ? 'eemts_eph_totp_verify_' . hash( 'sha256', $clean_tok ) : '';
		$email     = '' !== $t_key ? strtolower( sanitize_email( (string) get_transient( $t_key ) ) ) : '';
		if ( ! is_email( $email ) ) {
			return [ 'error' => 'Authenticator verification session expired. Please sign in again.' ];
		}
		$fail_key = 'eemts_totp_fail_' . hash( 'sha256', $clean_tok );
		if ( ! UserManager::verify_user_totp( $email, $code ) ) {
			$attempts = (int) get_transient( $fail_key ) + 1;
			if ( $attempts >= self::MAX_ATTEMPTS ) {
				delete_transient( $t_key );
				delete_transient( $fail_key );
				RbacGuard::log_audit( $email, $email, 'Auth', 'TOTP_LOCKOUT', '2FA session locked after 5 invalid Authenticator codes.' );
				return [ 'error' => 'Too many invalid 2FA attempts (5/5). Please sign in with your PIN again.' ];
			}
			set_transient( $fail_key, $attempts, 900 );
			$left = self::MAX_ATTEMPTS - $attempts;
			RbacGuard::log_audit( $email, $email, 'Auth', 'TOTP_FAILED', 'Invalid 6-digit Authenticator App 2FA code.' );
			return [ 'error' => "Invalid 6-digit Authenticator App code. {$left} attempt(s) remaining." ];
		}
		delete_transient( $t_key );
		delete_transient( $fail_key );
		return self::issue_session_for_email( $email, 'PIN_TOTP_LOGIN', 'Verified access via 4-digit PIN + Authenticator App 2FA.', true );
	}

	/**
	 * Completes initial 4-digit PIN setup using the single-use `pinSetupToken`
	 * issued after email OTP or Google Workspace (@eeworks.org) verification.
	 */
	public static function complete_initial_pin_setup( string $setup_token, string $pin ): array {
		$email = self::consume_ephemeral_auth_token( 'pin_setup', $setup_token );
		if ( '' === $email ) {
			return [ 'error' => 'PIN setup session expired. Please verify your email or Google Workspace account again.' ];
		}
		$ctx = RbacGuard::build_context_for_email( $email );
		if ( isset( $ctx['error'] ) ) {
			return [ 'error' => 'Unauthorized user.' ];
		}
		$res = UserManager::set_user_pin( $email, $pin, $ctx );
		if ( isset( $res['error'] ) ) {
			// Re-issue setup token so user can correct a weak PIN without restarting OTP
			$retry_tok = self::issue_ephemeral_auth_token( 'pin_setup', $email, 600 );
			$res['pinSetupToken'] = $retry_tok;
			return $res;
		}
		RbacGuard::log_audit( $email, (string) $ctx['name'], (string) $ctx['role'], 'PIN_CONFIGURED', 'Configured initial 4-digit Login PIN.' );
		return self::issue_session_for_email( $email, 'INITIAL_PIN_LOGIN', 'Completed email verification and 4-digit Login PIN setup.' );
	}

	public static function save_authenticated_pin( string $email, string $pin ): array {
		$clean = strtolower( sanitize_email( $email ) );
		$ctx   = RbacGuard::build_context_for_email( $clean );
		if ( isset( $ctx['error'] ) ) {
			return [ 'error' => 'Unauthorized user.' ];
		}
		$res = UserManager::set_user_pin( $clean, $pin, $ctx );
		if ( isset( $res['error'] ) ) {
			return $res;
		}
		RbacGuard::log_audit( $clean, (string) $ctx['name'], (string) $ctx['role'], 'PIN_CONFIGURED', 'Updated 4-digit Login PIN.' );
		return [ 'success' => true ];
	}

	/**
	 * Public "Forgot PIN?" entry point. Always returns the same response for registered and
	 * unregistered emails (no account enumeration) and never exposes SMTP errors; failures are
	 * logged for administrators instead. Admin-initiated resets call send_pin_reset_link() directly.
	 */
	public static function request_pin_reset_public( string $email ): array {
		if ( ! self::check_client_ip_rate_limit( 'pin_forgot', 10 ) ) {
			return [ 'error' => 'Too many reset requests from this network. Please wait 15 minutes.' ];
		}
		$clean = strtolower( sanitize_email( $email ) );
		if ( ! is_email( $clean ) ) {
			return [ 'error' => 'Please enter a valid email address.' ];
		}
		$res = self::send_pin_reset_link( $clean, false );
		if ( isset( $res['error'] ) && class_exists( '\EEMTS\Logging\SystemLogger' ) ) {
			\EEMTS\Logging\SystemLogger::caution( 'AUTH', 'Forgot-PIN request not delivered: ' . (string) $res['error'], [ 'email_hash' => substr( hash( 'sha256', $clean ), 0, 16 ) ] );
		}
		return [
			'success' => true,
			'message' => 'If this email is registered in EEMTS, a sign-in link is on its way. Please check your inbox (and spam folder).',
		];
	}

	public static function send_pin_reset_link( string $email, bool $by_admin = false ): array {
		$clean = strtolower( sanitize_email( $email ) );
		if ( ! is_email( $clean ) ) {
			return [ 'error' => 'Please enter a valid registered email address.' ];
		}
		$ctx = RbacGuard::build_context_for_email( $clean );
		if ( isset( $ctx['error'] ) ) {
			return [ 'error' => 'This email address is not registered in EEMTS.' ];
		}

		// Per-account throttle covers both branches so neither can be used to flood an inbox.
		$hash     = hash( 'sha256', $clean );
		$rate_key = 'eemts_pin_rst_rl_' . $hash;
		if ( ! $by_admin && get_transient( $rate_key ) ) {
			return [ 'error' => 'A PIN reset link was recently sent. Please check your inbox or wait 60 seconds.' ];
		}

		$auth_prof = UserManager::get_auth_profile( $clean );
		if ( empty( $auth_prof['isEmailVerified'] ) || empty( $auth_prof['hasPin'] ) ) {
			if ( ! $by_admin ) {
				set_transient( $rate_key, 1, 60 );
			}
			$setup_url = self::issue_first_time_setup_link( $clean );
			$scope_lbl = ! empty( $ctx['userNation'] )
				? (string) $ctx['userNation']
				: ( ! empty( $ctx['authRegions'] ) ? (string) $ctx['authRegions'][0] : ( ! empty( $ctx['authContinents'] ) ? (string) $ctx['authContinents'][0] : 'Global' ) );
			$cont_lbl  = ! empty( $ctx['authContinents'] ) ? (string) $ctx['authContinents'][0] : 'Global';
			$tpl_w     = EmailTemplate::build_welcome_email( (string) $ctx['name'], (string) $ctx['role'], $scope_lbl, $cont_lbl, $setup_url, false );
			$mail_w    = self::deliver_email( $clean, $tpl_w['subject'], $tpl_w['html'], false, 'welcome', $tpl_w['text'] );
			if ( ! $mail_w['sent'] ) {
				return [ 'error' => 'Unable to send your First-Time Setup Link email: ' . ( $mail_w['error'] ?: 'SMTP error' ) ];
			}
			RbacGuard::log_audit( $clean, (string) $ctx['name'], (string) $ctx['role'], 'FIRST_SETUP_LINK_SENT', 'Sent First-Time Setup Link via Forgot-PIN fallback to ' . $clean . '.' );
			return [
				'success'          => true,
				'sentWelcomeSetup' => true,
				'message'          => "A First-Time Setup Link has been sent to {$clean}. Open it in your inbox to create your 4-digit Login PIN.",
			];
		}

		$raw_token = bin2hex( random_bytes( 24 ) );
		set_transient( 'eemts_pin_rst_' . hash( 'sha256', $raw_token ), $clean, 900 );
		if ( ! $by_admin ) {
			set_transient( $rate_key, 1, 60 );
		}

		$portal_url = class_exists( '\EEMTS\Pwa\PwaHandler' ) ? \EEMTS\Pwa\PwaHandler::get_portal_url() : home_url( '/eemts-portal/' );
		$reset_url  = add_query_arg(
			[
				'eemts_pin_reset' => $raw_token,
				'email'           => rawurlencode( $clean ),
			],
			$portal_url
		);

		$tpl      = EmailTemplate::build_pin_reset_email( (string) $ctx['name'], $reset_url, $by_admin, false );
		$mail_res = self::deliver_email( $clean, $tpl['subject'], $tpl['html'], false, 'pin_reset', $tpl['text'] );
		if ( ! $mail_res['sent'] ) {
			delete_transient( $rate_key );
			return [ 'error' => 'Unable to send PIN reset email: ' . ( $mail_res['error'] ?: 'SMTP error' ) ];
		}

		RbacGuard::log_audit( $clean, (string) $ctx['name'], (string) $ctx['role'], $by_admin ? 'ADMIN_PIN_RESET_SENT' : 'PIN_RESET_REQUESTED', 'Sent 4-digit PIN reset link to ' . $clean );
		return [ 'success' => true ];
	}

	public static function complete_pin_reset( string $token, string $new_pin ): array {
		$clean_tok = sanitize_text_field( trim( $token ) );
		$digits    = preg_replace( '/\D/', '', $new_pin );
		if ( '' === $clean_tok || strlen( $digits ) !== 4 ) {
			return [ 'error' => 'Please enter a valid 4-digit Login PIN.' ];
		}
		$t_key = 'eemts_pin_rst_' . hash( 'sha256', $clean_tok );
		$email = strtolower( sanitize_email( (string) get_transient( $t_key ) ) );
		if ( ! is_email( $email ) ) {
			return [ 'error' => 'This PIN reset link has expired or was already used. Please request a new reset link.' ];
		}

		$save = self::save_authenticated_pin( $email, $digits );
		if ( isset( $save['error'] ) ) {
			return $save;
		}
		delete_transient( $t_key );
		global $wpdb;
		$u_tbl = $wpdb->prefix . 'eemts_users';
		$now_v = current_time( 'mysql' );
		$wpdb->query( $wpdb->prepare( "UPDATE {$u_tbl} SET email_verified_at = COALESCE(email_verified_at, %s) WHERE email = %s", $now_v, $email ) );
		delete_transient( 'eemts_pin_lock_' . hash( 'sha256', $email ) );
		delete_transient( 'eemts_pin_day_' . hash( 'sha256', $email ) );
		delete_transient( 'eemts_pin_fail_' . hash( 'sha256', $email ) );
		return self::issue_session_for_email( $email, 'PIN_RESET_LOGIN', 'Reset 4-digit Login PIN and signed in.' );
	}

	/**
	 * Issues a server-side 32-byte WebAuthn challenge for Fingerprint / Face ID login.
	 */
	public static function issue_webauthn_challenge( string $email = '' ): array {
		$clean = strtolower( sanitize_email( $email ) );
		$nonce = rtrim( strtr( base64_encode( random_bytes( 32 ) ), '+/', '-_' ), '=' );
		set_transient( 'eemts_webauthn_ch_' . hash( 'sha256', $nonce ), '' !== $clean ? $clean : '*', 180 );
		// Credential IDs are public identifiers in WebAuthn: possession of one is useless
		// without the device's private key, which every assertion is now verified against.
		$allow = is_email( $clean ) ? UserManager::list_passkey_credential_ids( $clean ) : [];
		return [
			'challenge'          => $nonce,
			'allowCredentialIds' => $allow,
		];
	}

	private static function b64url_decode( string $in ): string {
		$in  = trim( $in );
		$pad = strlen( $in ) % 4;
		if ( $pad ) {
			$in .= str_repeat( '=', 4 - $pad );
		}
		$out = base64_decode( strtr( $in, '-_', '+/' ), true );
		return is_string( $out ) ? $out : '';
	}

	/**
	 * Allowed WebAuthn origins (scheme://host[:port]) for the portal and home URLs.
	 *
	 * @return array<int, string>
	 */
	private static function webauthn_allowed_origins(): array {
		$urls = [ home_url( '/' ), site_url( '/' ) ];
		if ( class_exists( '\EEMTS\Pwa\PwaHandler' ) ) {
			$urls[] = \EEMTS\Pwa\PwaHandler::get_portal_url();
		}
		$out = [];
		foreach ( $urls as $u ) {
			$p = wp_parse_url( (string) $u );
			if ( empty( $p['host'] ) ) {
				continue;
			}
			$scheme = ! empty( $p['scheme'] ) ? strtolower( (string) $p['scheme'] ) : ( is_ssl() ? 'https' : 'http' );
			$origin = $scheme . '://' . strtolower( (string) $p['host'] ) . ( ! empty( $p['port'] ) ? ':' . (int) $p['port'] : '' );
			$out[]  = $origin;
			if ( 'http' === $scheme ) {
				$out[] = 'https://' . strtolower( (string) $p['host'] ) . ( ! empty( $p['port'] ) ? ':' . (int) $p['port'] : '' );
			}
		}
		return array_values( array_unique( $out ) );
	}

	/**
	 * Allowed relying-party IDs (hostnames). Browsers default rp.id to the page hostname.
	 *
	 * @return array<int, string>
	 */
	private static function webauthn_rp_ids(): array {
		$ids = [];
		foreach ( self::webauthn_allowed_origins() as $o ) {
			$h = (string) wp_parse_url( $o, PHP_URL_HOST );
			if ( '' !== $h ) {
				$ids[] = $h;
			}
		}
		return array_values( array_unique( $ids ) );
	}

	/**
	 * Validates clientDataJSON (type, one-time challenge, exact origin) and authenticatorData
	 * (RP ID hash, user-present + user-verified flags). Returns parsed parts or an error.
	 *
	 * @return array<string, mixed>
	 */
	private static function webauthn_validate_common( string $client_data_b64, string $auth_data_b64, string $expected_type ): array {
		$cd_raw = self::b64url_decode( $client_data_b64 );
		$cdata  = '' !== $cd_raw ? json_decode( $cd_raw, true ) : null;
		if ( ! is_array( $cdata ) || ( $cdata['type'] ?? '' ) !== $expected_type ) {
			return [ 'error' => 'Invalid biometric payload type.' ];
		}

		$ch_b64 = (string) ( $cdata['challenge'] ?? '' );
		$ch_key = 'eemts_webauthn_ch_' . hash( 'sha256', $ch_b64 );
		$ch_val = get_transient( $ch_key );
		if ( false === $ch_val || '' === $ch_b64 ) {
			return [ 'error' => 'Biometric challenge expired or already used. Please try again.' ];
		}
		delete_transient( $ch_key );

		$origin = strtolower( rtrim( (string) ( $cdata['origin'] ?? '' ), '/' ) );
		if ( '' === $origin || ! in_array( $origin, self::webauthn_allowed_origins(), true ) ) {
			return [ 'error' => 'Biometric origin mismatch.' ];
		}

		$auth_data = self::b64url_decode( $auth_data_b64 );
		if ( strlen( $auth_data ) < 37 ) {
			return [ 'error' => 'Missing or malformed authenticator data.' ];
		}
		$rp_hash = substr( $auth_data, 0, 32 );
		$rp_ok   = false;
		foreach ( self::webauthn_rp_ids() as $rp_id ) {
			if ( hash_equals( hash( 'sha256', $rp_id, true ), $rp_hash ) ) {
				$rp_ok = true;
				break;
			}
		}
		if ( ! $rp_ok ) {
			return [ 'error' => 'Biometric relying-party mismatch.' ];
		}
		$flags = ord( $auth_data[32] );
		if ( ! ( $flags & 0x01 ) || ! ( $flags & 0x04 ) ) {
			return [ 'error' => 'Fingerprint / Face ID user verification was not performed.' ];
		}
		$sign_count = unpack( 'N', substr( $auth_data, 33, 4 ) );

		return [
			'cdRaw'         => $cd_raw,
			'authData'      => $auth_data,
			'flags'         => $flags,
			'signCount'     => is_array( $sign_count ) ? (int) $sign_count[1] : 0,
			'challengeUser' => (string) $ch_val,
		];
	}

	/**
	 * Minimal, bounded CBOR decoder for the COSE_Key inside WebAuthn attested credential data.
	 * Supports unsigned/negative ints, byte/text strings, arrays, maps and simple values; rejects
	 * indefinite lengths, floats, tags and anything deeper than 4 levels.
	 *
	 * @return mixed
	 * @throws \RuntimeException On malformed or unsupported input.
	 */
	private static function cbor_decode_item( string $buf, int &$pos, int $depth = 0 ) {
		if ( $depth > 4 || $pos >= strlen( $buf ) ) {
			throw new \RuntimeException( 'cbor' );
		}
		$ib    = ord( $buf[ $pos++ ] );
		$major = $ib >> 5;
		$info  = $ib & 0x1f;
		if ( $info < 24 ) {
			$val = $info;
		} elseif ( $info >= 24 && $info <= 27 ) {
			$n = 1 << ( $info - 24 );
			if ( $pos + $n > strlen( $buf ) || $n > 4 ) {
				throw new \RuntimeException( 'cbor' ); // 8-byte lengths/ints never occur in a COSE key.
			}
			$val = 0;
			for ( $i = 0; $i < $n; $i++ ) {
				$val = ( $val << 8 ) | ord( $buf[ $pos++ ] );
			}
		} else {
			throw new \RuntimeException( 'cbor' );
		}
		switch ( $major ) {
			case 0:
				return $val;
			case 1:
				return -1 - $val;
			case 2:
			case 3:
				if ( $val > 4096 || $pos + $val > strlen( $buf ) ) {
					throw new \RuntimeException( 'cbor' );
				}
				$out  = substr( $buf, $pos, $val );
				$pos += $val;
				return $out;
			case 4:
			case 5:
				if ( $val > 32 ) {
					throw new \RuntimeException( 'cbor' );
				}
				$out = [];
				for ( $i = 0; $i < $val; $i++ ) {
					if ( 4 === $major ) {
						$out[] = self::cbor_decode_item( $buf, $pos, $depth + 1 );
					} else {
						$k = self::cbor_decode_item( $buf, $pos, $depth + 1 );
						if ( ! is_int( $k ) && ! is_string( $k ) ) {
							throw new \RuntimeException( 'cbor' );
						}
						$out[ $k ] = self::cbor_decode_item( $buf, $pos, $depth + 1 );
					}
				}
				return $out;
			case 7:
				if ( 20 === $val ) {
					return false;
				}
				if ( 21 === $val ) {
					return true;
				}
				if ( 22 === $val ) {
					return null;
				}
				throw new \RuntimeException( 'cbor' );
		}
		throw new \RuntimeException( 'cbor' );
	}

	private static function der_len( int $len ): string {
		if ( $len < 0x80 ) {
			return chr( $len );
		}
		$bytes = ltrim( pack( 'N', $len ), "\x00" );
		return chr( 0x80 | strlen( $bytes ) ) . $bytes;
	}

	private static function der_uint( string $raw ): string {
		$raw = ltrim( $raw, "\x00" );
		if ( '' === $raw || ( ord( $raw[0] ) & 0x80 ) ) {
			$raw = "\x00" . $raw;
		}
		return "\x02" . self::der_len( strlen( $raw ) ) . $raw;
	}

	/**
	 * Converts a decoded COSE_Key (ES256 / P-256 or RS256) to a PEM SubjectPublicKeyInfo.
	 *
	 * @param array<int|string, mixed> $cose
	 * @return array{pem: string, alg: int}|array{error: string}
	 */
	public static function cose_key_to_pem( array $cose ): array {
		$kty = $cose[1] ?? null;
		$alg = $cose[3] ?? null;
		if ( 2 === $kty && -7 === $alg ) {
			$crv = $cose[-1] ?? null;
			$x   = $cose[-2] ?? '';
			$y   = $cose[-3] ?? '';
			if ( 1 !== $crv || ! is_string( $x ) || ! is_string( $y ) || 32 !== strlen( $x ) || 32 !== strlen( $y ) ) {
				return [ 'error' => 'Unsupported elliptic-curve passkey key.' ];
			}
			// SEQUENCE { SEQUENCE { id-ecPublicKey, prime256v1 }, BIT STRING 0x04||X||Y }
			$der = hex2bin( '3059301306072a8648ce3d020106082a8648ce3d03010703420004' ) . $x . $y;
		} elseif ( 3 === $kty && -257 === $alg ) {
			$n = $cose[-1] ?? '';
			$e = $cose[-2] ?? '';
			if ( ! is_string( $n ) || ! is_string( $e ) || strlen( $n ) < 256 || '' === $e ) {
				return [ 'error' => 'Unsupported RSA passkey key (minimum 2048 bits).' ];
			}
			$rsa_key = self::der_uint( $n ) . self::der_uint( $e );
			$rsa_seq = "\x30" . self::der_len( strlen( $rsa_key ) ) . $rsa_key;
			$bitstr  = "\x03" . self::der_len( strlen( $rsa_seq ) + 1 ) . "\x00" . $rsa_seq;
			$algid   = hex2bin( '300d06092a864886f70d0101010500' );
			$body    = $algid . $bitstr;
			$der     = "\x30" . self::der_len( strlen( $body ) ) . $body;
		} else {
			return [ 'error' => 'Unsupported biometric key algorithm. Fingerprint / Face ID keys must use ES256 or RS256.' ];
		}
		$pem = "-----BEGIN PUBLIC KEY-----\n" . chunk_split( base64_encode( $der ), 64, "\n" ) . "-----END PUBLIC KEY-----\n";
		if ( ! function_exists( 'openssl_pkey_get_public' ) || false === openssl_pkey_get_public( $pem ) ) {
			return [ 'error' => 'Invalid biometric public key.' ];
		}
		return [ 'pem' => $pem, 'alg' => (int) $alg ];
	}

	/**
	 * Extracts the credential public key from attested credential data (authenticatorData bytes
	 * 55+credIdLen onward) and returns it as PEM. This is the key the authenticator itself signed
	 * into authenticatorData, so the client cannot substitute a different one.
	 *
	 * @return array{pem: string, alg: int}|array{error: string}
	 */
	private static function attested_public_key( string $auth_data, int $cred_len ): array {
		$pos = 55 + $cred_len;
		try {
			$cose = self::cbor_decode_item( $auth_data, $pos );
		} catch ( \RuntimeException $e ) {
			return [ 'error' => 'Malformed passkey public key in authenticator data.' ];
		}
		if ( ! is_array( $cose ) ) {
			return [ 'error' => 'Malformed passkey public key in authenticator data.' ];
		}
		return self::cose_key_to_pem( $cose );
	}

	/**
	 * Verifies a WebAuthn registration (navigator.credentials.create) for the signed-in user
	 * and returns the PEM public key to store. The credential ID in the attested credential
	 * data must match the submitted rawId. The public key and algorithm are taken from the
	 * COSE key inside authenticatorData; the client-supplied SPKI ($spki_b64) and $alg are
	 * accepted for API compatibility but are not trusted.
	 *
	 * @return array<string, mixed>
	 */
	public static function verify_webauthn_registration( string $session_email, string $credential_id_b64, string $client_data_b64, string $auth_data_b64, string $spki_b64, int $alg ): array {
		$chk = self::webauthn_validate_common( $client_data_b64, $auth_data_b64, 'webauthn.create' );
		if ( isset( $chk['error'] ) ) {
			return $chk;
		}
		if ( '*' !== $chk['challengeUser'] && strtolower( $chk['challengeUser'] ) !== strtolower( $session_email ) ) {
			return [ 'error' => 'Biometric challenge was issued for a different account.' ];
		}
		if ( ! ( $chk['flags'] & 0x40 ) ) {
			return [ 'error' => 'Authenticator did not return attested credential data.' ];
		}
		$auth_data = (string) $chk['authData'];
		if ( strlen( $auth_data ) < 55 ) {
			return [ 'error' => 'Malformed attested credential data.' ];
		}
		$len_arr  = unpack( 'n', substr( $auth_data, 53, 2 ) );
		$cred_len = is_array( $len_arr ) ? (int) $len_arr[1] : 0;
		$att_cred = substr( $auth_data, 55, $cred_len );
		$raw_id   = base64_decode( strtr( trim( $credential_id_b64 ), '-_', '+/' ), true );
		if ( $cred_len <= 0 || ! is_string( $raw_id ) || ! hash_equals( $att_cred, $raw_id ) ) {
			return [ 'error' => 'Credential ID does not match the authenticator data.' ];
		}
		$key = self::attested_public_key( $auth_data, $cred_len );
		if ( isset( $key['error'] ) ) {
			return $key;
		}
		return [
			'publicKeyPem' => $key['pem'],
			'alg'          => $key['alg'],
			'signCount'    => (int) $chk['signCount'],
		];
	}

	/**
	 * Verifies a WebAuthn assertion: one-time challenge, exact origin, RP ID hash,
	 * user-verification flag, the ECDSA/RSA signature over authenticatorData || SHA-256(clientDataJSON)
	 * with the stored public key, and a non-decreasing signature counter.
	 */
	public static function verify_webauthn_assertion( string $credential_id, string $client_data_b64, string $expected_email = '', string $auth_data_b64 = '', string $signature_b64 = '' ): array {
		if ( '' === trim( $credential_id ) || '' === trim( $client_data_b64 ) || '' === trim( $auth_data_b64 ) || '' === trim( $signature_b64 ) ) {
			return [ 'error' => 'Missing biometric verification payload. Please refresh the page and try again.' ];
		}
		$chk = self::webauthn_validate_common( $client_data_b64, $auth_data_b64, 'webauthn.get' );
		if ( isset( $chk['error'] ) ) {
			return $chk;
		}

		$key_row = UserManager::get_passkey_key( $credential_id );
		if ( ! $key_row ) {
			return [ 'error' => 'Fingerprint / Face ID passkey not recognized for this account on this device. Please sign in with your 4-digit PIN.' ];
		}
		if ( '' === (string) $key_row['public_key'] ) {
			return [ 'error' => 'This Fingerprint / Face ID enrollment predates a security upgrade. Sign in with your 4-digit PIN and enable Fingerprint / Face ID again.' ];
		}
		if ( '' !== $expected_email && strtolower( trim( $expected_email ) ) !== strtolower( (string) $key_row['user_email'] ) ) {
			return [ 'error' => 'Fingerprint / Face ID passkey not recognized for this account on this device. Please sign in with your 4-digit PIN.' ];
		}

		$signature = self::b64url_decode( $signature_b64 );
		$signed    = (string) $chk['authData'] . hash( 'sha256', (string) $chk['cdRaw'], true );
		$pub       = function_exists( 'openssl_pkey_get_public' ) ? openssl_pkey_get_public( (string) $key_row['public_key'] ) : false;
		if ( '' === $signature || false === $pub || 1 !== openssl_verify( $signed, $signature, $pub, OPENSSL_ALGO_SHA256 ) ) {
			RbacGuard::log_audit( (string) $key_row['user_email'], (string) $key_row['user_email'], 'Auth', 'PASSKEY_SIGNATURE_INVALID', 'Rejected a biometric sign-in with an invalid signature.' );
			return [ 'error' => 'Fingerprint / Face ID verification failed. Please sign in with your 4-digit PIN.' ];
		}

		$stored_count = (int) $key_row['sign_count'];
		$new_count    = (int) $chk['signCount'];
		if ( ( $stored_count > 0 || $new_count > 0 ) && $new_count <= $stored_count ) {
			RbacGuard::log_audit( (string) $key_row['user_email'], (string) $key_row['user_email'], 'Auth', 'PASSKEY_COUNTER_REPLAY', 'Rejected a biometric sign-in with a non-increasing signature counter (possible cloned authenticator).' );
			return [ 'error' => 'Fingerprint / Face ID verification failed. Please sign in with your 4-digit PIN.' ];
		}

		$eval  = UserManager::evaluate_passkey_assertion( $credential_id, (string) $key_row['user_email'], $new_count );
		$email = (string) ( $eval['email'] ?? '' );
		if ( '' === $email ) {
			return [ 'error' => 'Fingerprint / Face ID passkey not recognized for this account on this device. Please sign in with your 4-digit PIN.' ];
		}

		// Biometric hardware verification satisfies 2-factor security unless a network/device discrepancy is detected
		if ( ! empty( $eval['discrepancy'] ) ) {
			$auth_prof = UserManager::get_auth_profile( $email );
			$reasons   = implode( ', ', (array) ( $eval['reasons'] ?? [] ) );
			RbacGuard::log_audit( $email, $email, 'Auth', 'PASSKEY_DISCREPANCY_DETECTED', 'Biometric sign-in flagged discrepancy (' . $reasons . ').' );
			if ( ! empty( $auth_prof['totpEnabled'] ) ) {
				$totp_token = self::issue_ephemeral_auth_token( 'totp_verify', $email, 900 );
				return [
					'success'         => true,
					'requiresTotp'    => true,
					'totpToken'       => $totp_token,
					'discrepancyNote' => 'Additional verification required due to a change in network or browser signature.',
				];
			}
		}

		// A passkey with user verification is itself multi-factor (the device plus its fingerprint, face or screen lock).
		return self::issue_session_for_email( $email, 'PASSKEY_LOGIN', 'Verified access via device Fingerprint / Face ID passkey.', true );
	}

	/**
	 * Validates the format of a Google OAuth 2.0 Web Client ID.
	 */
	public static function is_valid_google_client_id( string $client_id ): bool {
		return 1 === preg_match( '/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/', trim( $client_id ) );
	}

	/**
	 * Verifies a Google Workspace (@eeworks.org) OAuth 2.0 ID Token AND still requires
	 * the user's 4-digit Login PIN (or initial 4-digit PIN creation on first login)
	 * so a compromised Google session alone cannot breach EEMTS!
	 */
	public static function login_with_google_workspace( string $id_token ): array {
		$client_id = trim( (string) get_option( 'eemts_google_workspace_client_id', '' ) );
		if ( '' === $client_id || ! self::is_valid_google_client_id( $client_id ) ) {
			return [ 'error' => 'Google Workspace (@eeworks.org) SSO is not configured yet.' ];
		}
		$tok = trim( $id_token );
		if ( '' === $tok ) {
			return [ 'error' => 'Missing Google Workspace credential token.' ];
		}

		$tokeninfo_url = 'https://oauth2.googleapis.com/tokeninfo?id_token=' . rawurlencode( $tok );
		$resp          = function_exists( 'wp_safe_remote_get' )
			? wp_safe_remote_get( $tokeninfo_url, [ 'timeout' => 15 ] )
			: wp_remote_get( $tokeninfo_url, [ 'timeout' => 15 ] );
		if ( is_wp_error( $resp ) ) {
			return [ 'error' => 'Unable to verify Google Workspace token: ' . $resp->get_error_message() ];
		}
		if ( function_exists( 'wp_remote_retrieve_response_code' ) ) {
			$code = (int) wp_remote_retrieve_response_code( $resp );
			if ( 200 !== $code ) {
				return [ 'error' => 'Google Workspace token verification was rejected (HTTP ' . $code . ').' ];
			}
		}

		$claims = json_decode( wp_remote_retrieve_body( $resp ), true );
		if ( ! is_array( $claims ) || empty( $claims['email'] ) ) {
			return [ 'error' => 'Invalid Google Workspace sign-in token.' ];
		}

		$iss       = (string) ( $claims['iss'] ?? '' );
		$exp       = isset( $claims['exp'] ) && is_numeric( $claims['exp'] ) ? (int) $claims['exp'] : 0;
		$aud       = (string) ( $claims['aud'] ?? '' );
		$email     = strtolower( sanitize_email( (string) $claims['email'] ) );
		$hd        = strtolower( trim( (string) ( $claims['hd'] ?? '' ) ) );
		$verified  = in_array( (string) ( $claims['email_verified'] ?? '' ), [ 'true', '1' ], true ) || true === ( $claims['email_verified'] ?? false );
		$is_issuer = in_array( $iss, [ 'accounts.google.com', 'https://accounts.google.com' ], true );
		$is_fresh  = $exp > ( time() - 60 );
		$is_eework = ( substr( $email, -12 ) === '@eeworks.org' ) && ( '' === $hd || 'eeworks.org' === $hd );

		if ( ! $is_issuer || ! $is_fresh || '' === $aud || ! hash_equals( $client_id, $aud ) || ! $verified || ! $is_eework ) {
			RbacGuard::log_audit( $email ?: 'unknown', 'Google SSO', 'None', 'GOOGLE_SSO_BLOCKED', 'Blocked expired, mismatched, non-eeworks.org, or invalid Google Workspace token.' );
			return [ 'error' => 'Google Workspace sign-in is restricted strictly to verified @eeworks.org accounts.' ];
		}

		$ctx = RbacGuard::build_context_for_email( $email );
		if ( isset( $ctx['error'] ) ) {
			return [ 'error' => 'Your @eeworks.org account is not yet authorized in EEMTS. Please ask your System Administrator to grant access.' ];
		}

		$auth_prof  = UserManager::get_auth_profile( $email );
		$name_parts = preg_split( '/\s+/', trim( (string) $ctx['name'] ), 2 );
		$first_name = $name_parts[0] ?? (string) $ctx['name'];

		// Mandatory 4-Digit PIN step even after Google Workspace (@eeworks.org) verification
		if ( empty( $auth_prof['hasPin'] ) ) {
			$setup_token = self::issue_ephemeral_auth_token( 'pin_setup', $email, 600 );
			RbacGuard::log_audit( $email, (string) $ctx['name'], (string) $ctx['role'], 'GOOGLE_SSO_AWAITING_PIN', 'Verified @eeworks.org SSO; awaiting initial 4-digit PIN creation.' );
			return [
				'success'          => true,
				'authStep'         => 'setup-pin',
				'email'            => $email,
				'firstName'        => $first_name,
				'requiresPinSetup' => true,
				'pinSetupToken'    => $setup_token,
			];
		}

		RbacGuard::log_audit( $email, (string) $ctx['name'], (string) $ctx['role'], 'GOOGLE_SSO_VERIFIED', 'Verified @eeworks.org SSO; prompting for mandatory 4-digit Login PIN.' );
		return [
			'success'     => true,
			'authStep'    => 'pin',
			'email'       => $email,
			'firstName'   => $first_name,
			'hasPin'      => true,
			'hasPasskey'  => ! empty( $auth_prof['hasPasskey'] ),
			'totpEnabled' => ! empty( $auth_prof['totpEnabled'] ),
		];
	}

	/**
	 * Issues a portal session after a successful sign-in step.
	 *
	 * SECURITY (6.9.5): $second_factor_verified is true only when the caller has checked an
	 * Authenticator App code or a passkey. Otherwise:
	 *  - an account with 2FA turned on gets the Authenticator step instead of a session, whatever
	 *    the route (PIN, first-time setup or emailed PIN reset), so no path skips the second factor;
	 *  - an account whose role requires 2FA (RbacGuard::requires_mfa) but has none gets a session that
	 *    can only enrol it (mfa_pending), and the response carries mfaEnrolmentRequired.
	 */
	public static function issue_session_for_email( string $clean_email, string $audit_action, string $audit_msg, bool $second_factor_verified = false ): array {
		$ctx = RbacGuard::build_context_for_email( $clean_email );
		if ( isset( $ctx['error'] ) ) {
			return [ 'error' => $ctx['error'] ];
		}

		$mfa_pending = false;
		if ( ! $second_factor_verified ) {
			$auth_prof = UserManager::get_auth_profile( $clean_email );
			if ( ! empty( $auth_prof['totpEnabled'] ) ) {
				return [
					'success'       => true,
					'requiresTotp'  => true,
					'totpToken'     => self::issue_ephemeral_auth_token( 'totp_verify', $clean_email, 900 ),
					'totpExpiresIn' => 900,
				];
			}
			$mfa_pending = ! empty( $ctx['requiresMfa'] );
		}

		$now        = time();
		$raw_token  = bin2hex( random_bytes( 32 ) );
		$token_hash = hash( 'sha256', $raw_token );
		self::store_session_payload(
			$token_hash,
			[
				'email'       => $clean_email,
				'issued_at'   => $now,
				'last_active' => $now,
			]
		);
		if ( $mfa_pending ) {
			global $wpdb;
			$marked = $wpdb->update( self::sessions_table(), [ 'mfa_pending' => 1 ], [ 'token_hash' => $token_hash ], [ '%d' ], [ '%s' ] );
			if ( false === $marked ) {
				// Fail closed: never hand out a full session to an account that must enrol 2FA.
				self::delete_session_payload( $token_hash );
				return [ 'error' => 'Two-step verification set-up could not start. Please ask your System Administrator to check the EEMTS database update.' ];
			}
			self::$mfa_pending_memo[ $token_hash ] = true;
		}
		self::set_auth_cookie( $raw_token, $now + self::COOKIE_TTL_SECONDS );
		UserManager::record_login( $clean_email, $ctx );
		RbacGuard::log_audit( $clean_email, (string) $ctx['name'], (string) $ctx['role'], $audit_action, $audit_msg . ( $mfa_pending ? ' Authenticator App set-up required before portal access.' : '' ) );

		$out = [
			'context'      => $ctx,
			'sessionToken' => $raw_token,
			'csrfToken'    => self::csrf_for_hash( $token_hash ),
			'cacheScope'   => self::get_cache_scope( $clean_email ),
		];
		if ( $mfa_pending ) {
			$out['mfaEnrolmentRequired'] = true;
		}
		return $out;
	}


	/**
	 * Generates a 72-hour single-use First-Time Setup Link for the Welcome Email.
	 */
	public static function issue_first_time_setup_link( string $email ): string {
		$clean     = strtolower( sanitize_email( $email ) );
		$raw_token = bin2hex( random_bytes( 24 ) );
		set_transient( 'eemts_first_setup_' . hash( 'sha256', $raw_token ), $clean, 259200 ); // 72 hours
		$portal_url = class_exists( '\EEMTS\Pwa\PwaHandler' ) ? \EEMTS\Pwa\PwaHandler::get_portal_url() : home_url( '/eemts-portal/' );
		return add_query_arg(
			[
				'eemts_first_setup' => $raw_token,
				'email'             => rawurlencode( $clean ),
			],
			$portal_url
		);
	}

	/**
	 * Validates a Welcome Email First-Time Setup Link, marks the email as verified,
	 * and issues a short-lived `pinSetupToken` for 4-digit PIN + optional Fingerprint/Face ID/2FA setup.
	 */
	public static function verify_first_time_setup_token( string $token ): array {
		$clean_tok = sanitize_text_field( trim( $token ) );
		if ( '' === $clean_tok ) {
			return [ 'error' => 'Missing first-time setup token.' ];
		}
		$t_key = 'eemts_first_setup_' . hash( 'sha256', $clean_tok );
		$email = strtolower( sanitize_email( (string) get_transient( $t_key ) ) );
		if ( ! is_email( $email ) ) {
			return [ 'error' => 'This First-Time Setup link has expired or was already used. Enter your email below to receive a fresh setup link.' ];
		}

		$ctx = RbacGuard::build_context_for_email( $email );
		if ( isset( $ctx['error'] ) ) {
			return [ 'error' => 'This email address is no longer authorized in EEMTS.' ];
		}

		delete_transient( $t_key );
		$name_parts  = preg_split( '/\s+/', trim( (string) $ctx['name'] ), 2 );
		$first_name  = $name_parts[0] ?? (string) $ctx['name'];
		$setup_token = self::issue_ephemeral_auth_token( 'pin_setup', $email, 900 );
		RbacGuard::log_audit( $email, (string) $ctx['name'], (string) $ctx['role'], 'FIRST_SETUP_LINK_OPENED', 'Opened Welcome First-Time Setup link.' );

		return [
			'success'       => true,
			'email'         => $email,
			'firstName'     => $first_name,
			'pinSetupToken' => $setup_token,
		];
	}

	/**
	 * Changes an authenticated user's 4-digit Login PIN after verifying their current PIN.
	 */
	public static function change_authenticated_pin( string $email, string $current_pin, string $new_pin ): array {
		$clean = strtolower( sanitize_email( $email ) );
		if ( ! UserManager::verify_user_pin( $clean, $current_pin ) ) {
			return [ 'error' => 'Your current 4-digit Login PIN is incorrect.' ];
		}
		return self::save_authenticated_pin( $clean, $new_pin );
	}
}
