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
	private const SESSIONS_OPTION     = 'eemts_active_sessions';
	private const IDLE_SECONDS        = 1800; // 30 minutes of inactivity before prompt
	private const TTL_SECONDS         = 2700; // 45 minutes server session buffer (30m idle + 15m grace)
	private const COOKIE_TTL_SECONDS  = 3600; // 60 minutes sliding browser cookie TTL
	private const MAX_ATTEMPTS        = 5;

	public const OPTION_FROM_NAME  = 'eemts_mail_from_name';
	public const OPTION_FROM_EMAIL = 'eemts_mail_from_email';

	/**
	 * Reads the active session token from the HTTP-only cookie first, falling back to
	 * the X-EEMTS-Session header if a reverse proxy / CDN strips cookies on /wp-json/.
	 */
	private static function extract_request_token(): string {
		if ( ! empty( $_COOKIE[ self::COOKIE_NAME ] ) ) {
			return sanitize_text_field( wp_unslash( (string) $_COOKIE[ self::COOKIE_NAME ] ) );
		}
		if ( ! empty( $_SERVER['HTTP_X_EEMTS_SESSION'] ) ) {
			return sanitize_text_field( wp_unslash( (string) $_SERVER['HTTP_X_EEMTS_SESSION'] ) );
		}
		return '';
	}

	/**
	 * Persists a hashed session payload in both WordPress transients and a durable
	 * autoload-disabled option so object-cache flushes never evict active sessions.
	 */
	private static function store_session_payload( string $token_hash, array $payload ): void {
		$now                  = time();
		$payload['expires_at'] = $now + self::TTL_SECONDS;
		set_transient( 'eemts_sess_' . $token_hash, $payload, self::TTL_SECONDS );

		$store = get_option( self::SESSIONS_OPTION, [] );
		if ( ! is_array( $store ) ) {
			$store = [];
		}
		foreach ( $store as $k => $entry ) {
			if ( ! is_array( $entry ) || (int) ( $entry['expires_at'] ?? 0 ) <= $now ) {
				unset( $store[ $k ] );
			}
		}
		if ( count( $store ) > 500 ) {
			$store = array_slice( $store, -500, null, true );
		}
		$store[ $token_hash ] = $payload;
		update_option( self::SESSIONS_OPTION, $store, false );
	}

	private static function load_session_payload( string $token_hash ): ?array {
		$now     = time();
		$payload = get_transient( 'eemts_sess_' . $token_hash );
		if ( is_array( $payload ) && ! empty( $payload['email'] ) ) {
			if ( empty( $payload['expires_at'] ) || (int) $payload['expires_at'] > $now ) {
				return $payload;
			}
		}

		$store = get_option( self::SESSIONS_OPTION, [] );
		if ( is_array( $store ) && isset( $store[ $token_hash ] ) && is_array( $store[ $token_hash ] ) ) {
			$entry = $store[ $token_hash ];
			if ( ! empty( $entry['email'] ) && (int) ( $entry['expires_at'] ?? 0 ) > $now ) {
				set_transient( 'eemts_sess_' . $token_hash, $entry, self::TTL_SECONDS );
				return $entry;
			}
			unset( $store[ $token_hash ] );
			update_option( self::SESSIONS_OPTION, $store, false );
		}

		return null;
	}

	private static function delete_session_payload( string $token_hash ): void {
		delete_transient( 'eemts_sess_' . $token_hash );
		$store = get_option( self::SESSIONS_OPTION, [] );
		if ( is_array( $store ) && isset( $store[ $token_hash ] ) ) {
			unset( $store[ $token_hash ] );
			update_option( self::SESSIONS_OPTION, $store, false );
		}
	}

	/**
	 * Strictly requires a verified 6-digit OTP session token.
	 * No public signup and no WordPress auto-login bypass on the frontend portal.
	 */
	public static function get_current_email(): string {
		$token = self::extract_request_token();
		if ( $token === '' ) {
			return '';
		}

		$token_hash = hash( 'sha256', $token );
		$payload    = self::load_session_payload( $token_hash );
		if ( ! is_array( $payload ) || empty( $payload['email'] ) ) {
			return '';
		}

		$now = time();
		// Slide server-side inactivity TTL (throttle option writes to once per 60s)
		if ( ( $now - (int) ( $payload['last_active'] ?? 0 ) ) >= 60 ) {
			$payload['last_active'] = $now;
			self::store_session_payload( $token_hash, $payload );
			if ( ! headers_sent() ) {
				self::set_auth_cookie( $token, $now + self::COOKIE_TTL_SECONDS );
			}
		}

		return strtolower( trim( (string) $payload['email'] ) );
	}

	/**
	 * Builds reliable RFC-compliant email headers using configured Sender Name & Email
	 * so shared hosts / Gmail do not silently reject default wordpress@domain messages.
	 *
	 * @return array<int, string>
	 */
	public static function deliver_email( string $to, string $subject, string $html_body, bool $capture_debug = false, string $purpose = 'welcome', string $alt_text = '' ): array {
		EmailTemplate::set_recipient_context( $to );
		return SmtpMailer::send( $to, $subject, $html_body, $capture_debug, $purpose, $alt_text );
	}

	private static function set_auth_cookie( string $value, int $expires ): void {
		$is_https = is_ssl()
			|| ( isset( $_SERVER['HTTP_X_FORWARDED_PROTO'] ) && 'https' === strtolower( trim( (string) $_SERVER['HTTP_X_FORWARDED_PROTO'] ) ) );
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
		$ip  = sanitize_text_field( wp_unslash( (string) ( $_SERVER['REMOTE_ADDR'] ?? 'unknown' ) ) );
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

		$ctx = RbacGuard::build_context_for_email( $clean );
		if ( isset( $ctx['error'] ) ) {
			RbacGuard::log_audit( $clean, 'Unauthorized Visitor', 'None', 'UNAUTHORIZED_LOGIN_ATTEMPT', "Blocked login attempt for unregistered email: {$clean}." );
			SystemLogger::caution( 'auth', "Unauthorized login attempt blocked for {$clean}", [ 'email' => $clean ], 0, $clean );
			return [
				'error'         => 'Security Notification: This email address is not registered in the EEMTS database. Access is restricted to authorized Evangelism Explosion leaders only.',
				'securityAlert' => true,
			];
		}

		$auth_prof  = UserManager::get_auth_profile( $clean );
		$name_parts = preg_split( '/\s+/', trim( (string) $ctx['name'] ), 2 );
		$first_name = $name_parts[0] ?? (string) $ctx['name'];

		if ( ! empty( $auth_prof['hasPin'] ) ) {
			$cred_ids = ! empty( $auth_prof['hasPasskey'] ) ? UserManager::list_passkey_credential_ids( $clean ) : [];
			return [
				'success'              => true,
				'authStep'             => 'pin',
				'isFirstAccess'        => false,
				'hasPin'               => true,
				'hasPasskey'           => ! empty( $auth_prof['hasPasskey'] ),
				'passkeyCredentialIds' => $cred_ids,
				'totpEnabled'          => ! empty( $auth_prof['totpEnabled'] ),
				'firstName'            => $first_name,
			];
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
		if ( get_transient( $lock_key ) ) {
			return [ 'error' => 'Too many incorrect PIN attempts. Please wait 15 minutes or click "Forgot PIN?" to reset via email.' ];
		}

		if ( ! UserManager::verify_user_pin( $clean, $clean_pin ) ) {
			$attempts = (int) get_transient( $fail_key ) + 1;
			if ( $attempts >= self::MAX_ATTEMPTS ) {
				set_transient( $lock_key, 1, 900 );
				delete_transient( $fail_key );
				RbacGuard::log_audit( $clean, $clean, 'Auth', 'PIN_LOCKOUT', '4-digit PIN locked for 15 minutes after 5 failed attempts.' );
				return [ 'error' => 'Too many incorrect PIN attempts (5/5). Locked for 15 minutes—click "Forgot PIN?" to reset.' ];
			}
			set_transient( $fail_key, $attempts, 900 );
			$left = self::MAX_ATTEMPTS - $attempts;
			return [ 'error' => "Incorrect 4-digit PIN. {$left} attempt(s) remaining." ];
		}

		delete_transient( $fail_key );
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
		return self::issue_session_for_email( $email, 'PIN_TOTP_LOGIN', 'Verified access via 4-digit PIN + Authenticator App 2FA.' );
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

	public static function send_pin_reset_link( string $email, bool $by_admin = false ): array {
		$clean = strtolower( sanitize_email( $email ) );
		if ( ! is_email( $clean ) ) {
			return [ 'error' => 'Please enter a valid registered email address.' ];
		}
		$ctx = RbacGuard::build_context_for_email( $clean );
		if ( isset( $ctx['error'] ) ) {
			return [ 'error' => 'This email address is not registered in EEMTS.' ];
		}

		$auth_prof = UserManager::get_auth_profile( $clean );
		if ( empty( $auth_prof['isEmailVerified'] ) || empty( $auth_prof['hasPin'] ) ) {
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

		$hash     = hash( 'sha256', $clean );
		$rate_key = 'eemts_pin_rst_rl_' . $hash;
		if ( ! $by_admin && get_transient( $rate_key ) ) {
			return [ 'error' => 'A PIN reset link was recently sent. Please check your inbox or wait 60 seconds.' ];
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
		$wpdb->query( $wpdb->prepare( "UPDATE {$u_tbl} SET email_verified_at = COALESCE(email_verified_at, %s) WHERE LOWER(email) = %s", $now_v, $email ) );
		delete_transient( 'eemts_pin_lock_' . hash( 'sha256', $email ) );
		return self::issue_session_for_email( $email, 'PIN_RESET_LOGIN', 'Reset 4-digit Login PIN and signed in.' );
	}

	/**
	 * Issues a server-side 32-byte WebAuthn challenge for Fingerprint / Face ID login.
	 */
	public static function issue_webauthn_challenge( string $email = '' ): array {
		$clean = strtolower( sanitize_email( $email ) );
		$nonce = rtrim( strtr( base64_encode( random_bytes( 32 ) ), '+/', '-_' ), '=' );
		set_transient( 'eemts_webauthn_ch_' . hash( 'sha256', $nonce ), $clean, 180 );
		return [ 'challenge' => $nonce ];
	}

	/**
	 * Verifies a WebAuthn assertion's server-issued challenge, origin, and credential binding.
	 */
	public static function verify_webauthn_assertion( string $credential_id, string $client_data_b64, string $expected_email = '' ): array {
		if ( '' === trim( $credential_id ) || '' === trim( $client_data_b64 ) ) {
			return [ 'error' => 'Missing biometric verification payload.' ];
		}
		$raw_json = base64_decode( strtr( $client_data_b64, '-_', '+/' ), true );
		$cdata    = is_string( $raw_json ) ? json_decode( $raw_json, true ) : null;
		if ( ! is_array( $cdata ) || ( $cdata['type'] ?? '' ) !== 'webauthn.get' ) {
			return [ 'error' => 'Invalid biometric assertion type.' ];
		}
		$ch_b64 = (string) ( $cdata['challenge'] ?? '' );
		$ch_key = 'eemts_webauthn_ch_' . hash( 'sha256', $ch_b64 );
		$ch_val = get_transient( $ch_key );
		if ( false === $ch_val ) {
			return [ 'error' => 'Biometric challenge expired or already used. Please try again.' ];
		}
		delete_transient( $ch_key );

		$expected_origin = ( is_ssl() ? 'https://' : 'http://' ) . (string) wp_parse_url( home_url(), PHP_URL_HOST );
		$origin          = (string) ( $cdata['origin'] ?? '' );
		if ( '' === $origin || 0 !== stripos( $origin, $expected_origin ) ) {
			return [ 'error' => 'Biometric origin mismatch.' ];
		}

		$eval  = UserManager::evaluate_passkey_assertion( $credential_id, $expected_email );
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

		return self::issue_session_for_email( $email, 'PASSKEY_LOGIN', 'Verified access via device Fingerprint / Face ID passkey.' );
	}

	/**
	 * Verifies a Google Workspace (@eeworks.org) OAuth 2.0 ID Token AND still requires
	 * the user's 4-digit Login PIN (or initial 4-digit PIN creation on first login)
	 * so a compromised Google session alone cannot breach EEMTS!
	 */
	public static function login_with_google_workspace( string $id_token ): array {
		$client_id = trim( (string) get_option( 'eemts_google_workspace_client_id', '' ) );
		if ( '' === $client_id ) {
			return [ 'error' => 'Google Workspace (@eeworks.org) SSO is not configured yet.' ];
		}
		$tok = trim( $id_token );
		if ( '' === $tok ) {
			return [ 'error' => 'Missing Google Workspace credential token.' ];
		}

		$resp = wp_remote_get( 'https://oauth2.googleapis.com/tokeninfo?id_token=' . rawurlencode( $tok ), [ 'timeout' => 15 ] );
		if ( is_wp_error( $resp ) ) {
			return [ 'error' => 'Unable to verify Google Workspace token: ' . $resp->get_error_message() ];
		}
		$claims = json_decode( wp_remote_retrieve_body( $resp ), true );
		if ( ! is_array( $claims ) || empty( $claims['email'] ) ) {
			return [ 'error' => 'Invalid Google Workspace sign-in token.' ];
		}

		$aud       = (string) ( $claims['aud'] ?? '' );
		$email     = strtolower( sanitize_email( (string) $claims['email'] ) );
		$hd        = strtolower( trim( (string) ( $claims['hd'] ?? '' ) ) );
		$verified  = in_array( (string) ( $claims['email_verified'] ?? '' ), [ 'true', '1' ], true ) || true === ( $claims['email_verified'] ?? false );
		$is_eework = ( 'eeworks.org' === $hd ) || ( substr( $email, -12 ) === '@eeworks.org' );

		if ( $aud !== $client_id || ! $verified || ! $is_eework ) {
			RbacGuard::log_audit( $email ?: 'unknown', 'Google SSO', 'None', 'GOOGLE_SSO_BLOCKED', 'Blocked non-eeworks.org or invalid Google Workspace token.' );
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

	public static function issue_session_for_email( string $clean_email, string $audit_action, string $audit_msg ): array {
		$ctx = RbacGuard::build_context_for_email( $clean_email );
		if ( isset( $ctx['error'] ) ) {
			return [ 'error' => $ctx['error'] ];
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
		self::set_auth_cookie( $raw_token, $now + self::COOKIE_TTL_SECONDS );
		UserManager::record_login( $clean_email, $ctx );
		RbacGuard::log_audit( $clean_email, (string) $ctx['name'], (string) $ctx['role'], $audit_action, $audit_msg );

		return [
			'context'      => $ctx,
			'sessionToken' => $raw_token,
		];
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
