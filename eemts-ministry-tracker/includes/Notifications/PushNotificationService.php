<?php
namespace EEMTS\Notifications;

use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\UserManager;
use EEMTS\Pwa\PwaHandler;
use EEMTS\Security\Crypto;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Web Push (VAPID / ES256) subscription store & dispatcher (v6.12.0 Wave D, Item #1).
 */
class PushNotificationService {

	public const OPTION_PUBLIC_KEY  = 'eemts_vapid_public_key';
	public const OPTION_PRIVATE_KEY = 'eemts_vapid_private_key';

	public static function base64url_encode( string $bin ): string {
		return rtrim( strtr( base64_encode( $bin ), '+/', '-_' ), '=' );
	}

	/**
	 * Builds OpenSSL EC keygen options, resolving Windows bundled openssl.cnf when OPENSSL_CONF is unset.
	 *
	 * @return array<string, mixed>
	 */
	public static function ec_keygen_options(): array {
		$opts = [
			'private_key_type' => OPENSSL_KEYTYPE_EC,
			'curve_name'       => 'prime256v1',
		];
		$env_cnf = getenv( 'OPENSSL_CONF' );
		if ( ( false === $env_cnf || '' === trim( (string) $env_cnf ) || ! is_readable( (string) $env_cnf ) ) && defined( 'PHP_BINARY' ) ) {
			foreach ( [ dirname( PHP_BINARY ) . '/extras/ssl/openssl.cnf', dirname( PHP_BINARY ) . '/openssl.cnf' ] as $cand ) {
				if ( is_readable( $cand ) ) {
					$opts['config'] = $cand;
					break;
				}
			}
		}
		return $opts;
	}

	public static function base64url_decode( string $data ): ?string {
		$clean = trim( $data );
		if ( '' === $clean ) {
			return null;
		}
		$pad     = str_repeat( '=', ( 4 - ( strlen( $clean ) % 4 ) ) % 4 );
		$decoded = base64_decode( strtr( $clean . $pad, '-_', '+/' ), true );
		return false !== $decoded ? $decoded : null;
	}

	/**
	 * Encrypts a Web Push payload per RFC 8291 (aes128gcm content encoding) using P-256 ECDH + HKDF.
	 *
	 * @return array{body: string}|null
	 */
	public static function encrypt_payload( string $plaintext, string $user_p256dh_b64, string $user_auth_b64 ): ?array {
		if (
			! function_exists( 'openssl_pkey_new' )
			|| ! function_exists( 'openssl_pkey_get_details' )
			|| ! function_exists( 'openssl_pkey_derive' )
			|| ! function_exists( 'hash_hkdf' )
			|| ! function_exists( 'openssl_encrypt' )
		) {
			return null;
		}

		$ua_pub      = self::base64url_decode( $user_p256dh_b64 );
		$auth_secret = self::base64url_decode( $user_auth_b64 );
		if ( null === $ua_pub || null === $auth_secret ) {
			return null;
		}
		if ( 65 !== strlen( $ua_pub ) || "\x04" !== $ua_pub[0] || 16 !== strlen( $auth_secret ) ) {
			return null;
		}

		$spki_prefix = hex2bin( '3059301306072a8648ce3d020106082a8648ce3d030107034200' );
		if ( false === $spki_prefix ) {
			return null;
		}
		$ua_der = $spki_prefix . $ua_pub;
		$ua_pem = "-----BEGIN PUBLIC KEY-----\n" . chunk_split( base64_encode( $ua_der ), 64, "\n" ) . "-----END PUBLIC KEY-----\n";
		$ua_key = @openssl_pkey_get_public( $ua_pem );
		if ( false === $ua_key ) {
			return null;
		}

		$ephem = @openssl_pkey_new( self::ec_keygen_options() );
		if ( false === $ephem ) {
			return null;
		}
		$details = @openssl_pkey_get_details( $ephem );
		$x       = is_array( $details ) && isset( $details['ec']['x'] ) ? (string) $details['ec']['x'] : '';
		$y       = is_array( $details ) && isset( $details['ec']['y'] ) ? (string) $details['ec']['y'] : '';
		if ( '' === $x || '' === $y ) {
			return null;
		}
		$as_pub = "\x04" . str_pad( $x, 32, "\x00", STR_PAD_LEFT ) . str_pad( $y, 32, "\x00", STR_PAD_LEFT );
		if ( 65 !== strlen( $as_pub ) ) {
			return null;
		}

		$shared = @openssl_pkey_derive( $ua_key, $ephem, 32 );
		if ( ! is_string( $shared ) || '' === $shared ) {
			return null;
		}
		$shared = str_pad( $shared, 32, "\x00", STR_PAD_LEFT );

		$salt       = random_bytes( 16 );
		$ikm        = hash_hkdf( 'sha256', $shared, 32, "WebPush: info\x00" . $ua_pub . $as_pub, $auth_secret );
		$cek        = hash_hkdf( 'sha256', $ikm, 16, "Content-Encoding: aes128gcm\x00", $salt );
		$nonce      = hash_hkdf( 'sha256', $ikm, 12, "Content-Encoding: nonce\x00", $salt );
		$tag        = '';
		$ciphertext = @openssl_encrypt( $plaintext . "\x02", 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag, '', 16 );
		if ( ! is_string( $ciphertext ) || 16 !== strlen( $tag ) ) {
			return null;
		}

		$record_size = pack( 'N', 4096 );
		$body        = $salt . $record_size . "\x41" . $as_pub . $ciphertext . $tag;
		return [ 'body' => $body ];
	}

	/**
	 * Converts an ASN.1 DER ECDSA signature into raw 64-byte (r || s) format required by JWS ES256.
	 */
	public static function der_to_raw_ecdsa( string $der ): ?string {
		$len = strlen( $der );
		if ( $len < 8 || "\x30" !== $der[0] ) {
			return null;
		}
		$offset = 2;
		if ( ( ord( $der[1] ) & 0x80 ) !== 0 ) {
			$len_bytes = ord( $der[1] ) & 0x7f;
			$offset   += $len_bytes;
		}
		if ( $offset + 2 > $len || "\x02" !== $der[ $offset ] ) {
			return null;
		}
		$r_len  = ord( $der[ $offset + 1 ] );
		$r_pos  = $offset + 2;
		$s_tag  = $r_pos + $r_len;
		if ( $s_tag + 2 > $len || "\x02" !== $der[ $s_tag ] ) {
			return null;
		}
		$s_len = ord( $der[ $s_tag + 1 ] );
		$s_pos = $s_tag + 2;
		if ( $s_pos + $s_len > $len ) {
			return null;
		}

		$r = substr( $der, $r_pos, $r_len );
		$s = substr( $der, $s_pos, $s_len );
		$r = ltrim( $r, "\x00" );
		$s = ltrim( $s, "\x00" );
		if ( strlen( $r ) > 32 || strlen( $s ) > 32 ) {
			return null;
		}
		return str_pad( $r, 32, "\x00", STR_PAD_LEFT ) . str_pad( $s, 32, "\x00", STR_PAD_LEFT );
	}

	/**
	 * Returns saved VAPID P-256 keys or generates a new pair when OpenSSL EC is supported.
	 *
	 * @return array{available: bool, publicKey: string, privatePem?: string}
	 */
	public static function get_or_create_vapid_keys(): array {
		$pub     = trim( (string) get_option( self::OPTION_PUBLIC_KEY, '' ) );
		$enc_prv = trim( (string) get_option( self::OPTION_PRIVATE_KEY, '' ) );
		$prv     = '' !== $enc_prv ? Crypto::decrypt( $enc_prv ) : '';

		if ( '' !== $pub && '' !== $prv ) {
			return [ 'available' => true, 'publicKey' => $pub, 'privatePem' => $prv ];
		}

		if ( ! function_exists( 'openssl_pkey_new' ) || ! function_exists( 'openssl_pkey_get_details' ) ) {
			return [ 'available' => false, 'publicKey' => '' ];
		}

		$ec_opts = self::ec_keygen_options();
		$res     = @openssl_pkey_new( $ec_opts );
		if ( ! $res ) {
			return [ 'available' => false, 'publicKey' => '' ];
		}

		$pem = '';
		if ( ! @openssl_pkey_export( $res, $pem, null, $ec_opts ) || '' === $pem ) {
			return [ 'available' => false, 'publicKey' => '' ];
		}

		$details = @openssl_pkey_get_details( $res );
		$x       = is_array( $details ) && isset( $details['ec']['x'] ) ? (string) $details['ec']['x'] : '';
		$y       = is_array( $details ) && isset( $details['ec']['y'] ) ? (string) $details['ec']['y'] : '';
		if ( '' === $x || '' === $y ) {
			return [ 'available' => false, 'publicKey' => '' ];
		}

		$raw_pub = "\x04" . str_pad( $x, 32, "\x00", STR_PAD_LEFT ) . str_pad( $y, 32, "\x00", STR_PAD_LEFT );
		$pub     = self::base64url_encode( $raw_pub );
		update_option( self::OPTION_PUBLIC_KEY, $pub, false );
		update_option( self::OPTION_PRIVATE_KEY, Crypto::encrypt( $pem ), false );

		return [ 'available' => true, 'publicKey' => $pub, 'privatePem' => $pem ];
	}

	/**
	 * Validates that a browser push endpoint uses HTTPS and does not target private/loopback hosts.
	 */
	public static function is_valid_push_endpoint( string $url ): bool {
		$url = trim( $url );
		if ( '' === $url || strlen( $url ) > 2000 ) {
			return false;
		}
		$parts = wp_parse_url( $url );
		if ( ! is_array( $parts ) || 'https' !== strtolower( (string) ( $parts['scheme'] ?? '' ) ) ) {
			return false;
		}
		$host = rtrim( strtolower( trim( (string) ( $parts['host'] ?? '' ), '[]' ) ), '.' );
		if (
			'' === $host
			|| in_array( $host, [ 'localhost', '0.0.0.0', '::', '::1', '0:0:0:0:0:0:0:0', '0:0:0:0:0:0:0:1' ], true )
			|| str_ends_with( $host, '.localhost' )
			|| str_ends_with( $host, '.local' )
			|| str_ends_with( $host, '.internal' )
			|| str_ends_with( $host, '.arpa' )
		) {
			return false;
		}
		if ( filter_var( $host, FILTER_VALIDATE_IP ) ) {
			if ( false === filter_var( $host, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE ) ) {
				return false;
			}
		}
		return true;
	}

	/**
	 * Sends an HTTP POST request to a validated push endpoint with SSRF/redirect hardening.
	 *
	 * @param array<string, string> $headers
	 * @return array<string, mixed>|\WP_Error
	 */
	public static function send_to_endpoint( string $endpoint, array $headers, string $body ) {
		if ( ! self::is_valid_push_endpoint( $endpoint ) ) {
			return new \WP_Error( 'eemts_invalid_push_endpoint', 'Push endpoint failed security validation.' );
		}
		return wp_remote_post( $endpoint, [
			'headers'            => $headers,
			'timeout'            => 5,
			'body'               => $body,
			'redirection'        => 0,
			'reject_unsafe_urls' => true,
		] );
	}

	/**
	 * Saves or reactivates a Web Push subscription for an authenticated user.
	 *
	 * @param array<string, mixed> $sub
	 * @return array<string, mixed>
	 */
	public static function subscribe( string $email, array $sub, string $device_label = '' ): array {
		global $wpdb;
		$email    = strtolower( sanitize_email( $email ) );
		$endpoint = trim( (string) ( $sub['endpoint'] ?? '' ) );
		$keys     = is_array( $sub['keys'] ?? null ) ? $sub['keys'] : [];
		$p256dh   = trim( sanitize_text_field( (string) ( $keys['p256dh'] ?? '' ) ) );
		$auth     = trim( sanitize_text_field( (string) ( $keys['auth'] ?? '' ) ) );

		if ( ! is_email( $email ) || ! self::is_valid_push_endpoint( $endpoint ) ) {
			return [ 'error' => 'A valid HTTPS push subscription endpoint is required.' ];
		}
		if ( '' === $p256dh || '' === $auth ) {
			return [ 'error' => 'Push encryption keys (p256dh and auth) are required.' ];
		}

		if ( ! isset( $wpdb ) ) {
			return [ 'error' => 'Database unavailable.' ];
		}

		$table = $wpdb->prefix . 'eemts_push_subscriptions';
		$ehash = hash( 'sha256', $endpoint );
		$ua    = isset( $_SERVER['HTTP_USER_AGENT'] ) ? substr( sanitize_text_field( wp_unslash( $_SERVER['HTTP_USER_AGENT'] ) ), 0, 250 ) : '';
		$label = substr( sanitize_text_field( $device_label ?: 'Browser Device' ), 0, 120 );

		$existing_id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$table} WHERE endpoint_hash = %s LIMIT 1", $ehash ) );
		$data        = [
			'user_email'   => $email,
			'endpoint_hash' => $ehash,
			'endpoint'     => $endpoint,
			'p256dh'       => $p256dh,
			'auth_secret'  => $auth,
			'device_label' => $label,
			'user_agent'   => $ua,
			'is_active'    => 1,
			'fail_count'   => 0,
		];

		if ( $existing_id > 0 ) {
			$wpdb->update( $table, $data, [ 'id' => $existing_id ] );
		} else {
			$wpdb->insert( $table, $data );
		}

		return [ 'success' => true, 'endpointHash' => $ehash ];
	}

	public static function unsubscribe( string $email, string $endpoint ): bool {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return false;
		}
		$email    = strtolower( sanitize_email( $email ) );
		$endpoint = trim( $endpoint );
		if ( '' === $email || '' === $endpoint ) {
			return false;
		}
		$table   = $wpdb->prefix . 'eemts_push_subscriptions';
		$updated = $wpdb->update(
			$table,
			[ 'is_active' => 0 ],
			[ 'user_email' => $email, 'endpoint_hash' => hash( 'sha256', $endpoint ) ],
			[ '%d' ],
			[ '%s', '%s' ]
		);
		return false !== $updated;
	}

	/**
	 * @return array<int, array<string, mixed>>
	 */
	public static function list_for_user( string $email ): array {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return [];
		}
		$email = strtolower( sanitize_email( $email ) );
		if ( '' === $email ) {
			return [];
		}
		$table = $wpdb->prefix . 'eemts_push_subscriptions';
		$rows  = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT id, endpoint, p256dh, auth_secret, device_label, last_sent_at, created_at FROM {$table} WHERE user_email = %s AND is_active = 1 ORDER BY id DESC LIMIT 10",
				$email
			),
			ARRAY_A
		);
		return is_array( $rows ) ? $rows : [];
	}

	public static function build_vapid_jwt( string $audience, string $subject, string $private_pem ): ?string {
		if ( '' === $audience || '' === $private_pem || ! function_exists( 'openssl_sign' ) ) {
			return null;
		}
		$hdr     = self::base64url_encode( (string) wp_json_encode( [ 'typ' => 'JWT', 'alg' => 'ES256' ] ) );
		$claims  = self::base64url_encode( (string) wp_json_encode( [
			'aud' => $audience,
			'exp' => time() + 3600,
			'sub' => $subject,
		] ) );
		$signing = $hdr . '.' . $claims;
		$der     = '';
		if ( ! @openssl_sign( $signing, $der, $private_pem, OPENSSL_ALGO_SHA256 ) ) {
			return null;
		}
		$raw = self::der_to_raw_ecdsa( $der );
		if ( null === $raw ) {
			return null;
		}
		return $signing . '.' . self::base64url_encode( $raw );
	}

	/**
	 * Dispatches a Web Push ping to a user's active devices; prunes gone (404/410) subscriptions.
	 *
	 * @return array{sent: int, failed: int, deactivated: int}
	 */
	public static function notify_user( string $email, string $title, string $body, string $url = '', string $tag = 'eemts-alert' ): array {
		global $wpdb;
		$stats = [ 'sent' => 0, 'failed' => 0, 'deactivated' => 0 ];
		$subs  = self::list_for_user( $email );
		if ( empty( $subs ) ) {
			return $stats;
		}

		$keys  = self::get_or_create_vapid_keys();
		$table = $wpdb->prefix . 'eemts_push_subscriptions';
		$sub_u = 'mailto:' . ( sanitize_email( (string) get_option( 'admin_email', 'portal@eeworks.org' ) ) ?: 'portal@eeworks.org' );

		foreach ( $subs as $sub ) {
			$ep    = (string) ( $sub['endpoint'] ?? '' );
			$parts = wp_parse_url( $ep );
			if ( ! is_array( $parts ) || empty( $parts['scheme'] ) || empty( $parts['host'] ) ) {
				continue;
			}
			$aud     = $parts['scheme'] . '://' . $parts['host'] . ( ! empty( $parts['port'] ) ? ':' . (int) $parts['port'] : '' );
			$headers = [ 'TTL' => '86400', 'Urgency' => 'normal' ];
			if ( ! empty( $keys['available'] ) && ! empty( $keys['privatePem'] ) ) {
				$jwt = self::build_vapid_jwt( $aud, $sub_u, (string) $keys['privatePem'] );
				if ( null !== $jwt ) {
					$headers['Authorization'] = 'vapid t=' . $jwt . ', k=' . $keys['publicKey'];
				}
			}

			$json_payload = (string) wp_json_encode( [
				'title' => sanitize_text_field( $title ),
				'body'  => sanitize_text_field( $body ),
				'url'   => $url ?: PwaHandler::get_portal_url(),
				'tag'   => sanitize_key( $tag ) ?: 'eemts-alert',
			] );
			$encrypted    = self::encrypt_payload(
				$json_payload,
				(string) ( $sub['p256dh'] ?? '' ),
				(string) ( $sub['auth_secret'] ?? '' )
			);
			if ( null !== $encrypted ) {
				$headers['Content-Encoding'] = 'aes128gcm';
				$headers['Content-Type']     = 'application/octet-stream';
				$post_body                   = $encrypted['body'];
			} else {
				// Push services reject plaintext JSON bodies; fall back to an RFC 8030 empty-body VAPID tickle.
				$headers['Content-Length'] = '0';
				$post_body                 = '';
			}

			$resp = self::send_to_endpoint( $ep, $headers, $post_body );

			$sid = (int) ( $sub['id'] ?? 0 );
			if ( is_wp_error( $resp ) ) {
				$stats['failed']++;
				if ( $sid > 0 ) {
					$wpdb->query( $wpdb->prepare( "UPDATE {$table} SET fail_count = fail_count + 1 WHERE id = %d", $sid ) );
				}
				continue;
			}

			$code = (int) wp_remote_retrieve_response_code( $resp );
			if ( 404 === $code || 410 === $code ) {
				$stats['deactivated']++;
				if ( $sid > 0 ) {
					$wpdb->update( $table, [ 'is_active' => 0 ], [ 'id' => $sid ], [ '%d' ], [ '%d' ] );
				}
			} elseif ( $code >= 200 && $code < 300 ) {
				$stats['sent']++;
				if ( $sid > 0 ) {
					$wpdb->update( $table, [ 'last_sent_at' => current_time( 'mysql' ), 'fail_count' => 0 ], [ 'id' => $sid ] );
				}
			} else {
				$stats['failed']++;
			}
		}

		return $stats;
	}

	/**
	 * Dispatches a Web Push notification only when the user has enabled the given preference key
	 * (`pushMilestones`, `pushRestocks`, `pushOverdue`, `pushWeeklyDigest`) and has active subscriptions.
	 *
	 * @param array{title?: string, body?: string, url?: string, tag?: string} $payload
	 * @return array{sent: int, failed: int, deactivated: int, skipped?: string}
	 */
	public static function notify_user_if_enabled( string $email, string $pref_key, array $payload ): array {
		$empty = [ 'sent' => 0, 'failed' => 0, 'deactivated' => 0 ];
		$clean = strtolower( trim( sanitize_email( $email ) ) );
		if ( '' === $clean || ! is_email( $clean ) ) {
			return $empty + [ 'skipped' => 'invalid_email' ];
		}
		if ( '' !== $pref_key ) {
			$prefs = UserManager::get_user_preferences( $clean );
			if ( array_key_exists( $pref_key, $prefs ) && empty( $prefs[ $pref_key ] ) ) {
				return $empty + [ 'skipped' => 'preference_disabled' ];
			}
		}
		if ( empty( self::list_for_user( $clean ) ) ) {
			return $empty + [ 'skipped' => 'no_subscriptions' ];
		}
		$title = (string) ( $payload['title'] ?? '' );
		$body  = (string) ( $payload['body'] ?? '' );
		if ( '' === trim( $title ) && '' === trim( $body ) ) {
			return $empty + [ 'skipped' => 'empty_payload' ];
		}
		$url = (string) ( $payload['url'] ?? '' );
		$tag = (string) ( $payload['tag'] ?? 'eemts-alert' );
		return self::notify_user( $clean, $title, $body, $url, $tag );
	}

	public static function handle_vapid_key( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$keys  = self::get_or_create_vapid_keys();
		$count = count( self::list_for_user( (string) ( $ctx['email'] ?? '' ) ) );
		return new \WP_REST_Response( [
			'success'           => true,
			'available'         => ! empty( $keys['available'] ),
			'publicKey'         => (string) ( $keys['publicKey'] ?? '' ),
			'subscriptionCount' => $count,
		], 200 );
	}

	public static function handle_subscribe( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$params = $request->get_json_params() ?: $request->get_params();
		$sub    = is_array( $params['subscription'] ?? null ) ? $params['subscription'] : ( is_array( $params ) ? $params : [] );
		$label  = sanitize_text_field( (string) ( $params['deviceLabel'] ?? '' ) );
		$res    = self::subscribe( (string) $ctx['email'], $sub, $label );
		if ( isset( $res['error'] ) ) {
			return new \WP_REST_Response( $res, 400 );
		}
		RbacGuard::log_audit( (string) $ctx['email'], (string) $ctx['name'], (string) $ctx['role'], 'PUSH_SUBSCRIBE', 'Enabled browser push alerts.' );
		return new \WP_REST_Response( [
			'success'           => true,
			'subscriptionCount' => count( self::list_for_user( (string) $ctx['email'] ) ),
		], 200 );
	}

	public static function handle_unsubscribe( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$params   = $request->get_json_params() ?: $request->get_params();
		$endpoint = trim( (string) ( $params['endpoint'] ?? '' ) );
		if ( '' === $endpoint ) {
			return new \WP_REST_Response( [ 'error' => 'Subscription endpoint is required.' ], 400 );
		}
		self::unsubscribe( (string) $ctx['email'], $endpoint );
		return new \WP_REST_Response( [
			'success'           => true,
			'subscriptionCount' => count( self::list_for_user( (string) $ctx['email'] ) ),
		], 200 );
	}

	public static function handle_send_test( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$res = self::notify_user(
			(string) $ctx['email'],
			'EEMTS Push Test',
			'Browser push alerts are active for your EEMTS workspace.',
			PwaHandler::get_portal_url(),
			'eemts-test'
		);
		return new \WP_REST_Response( [ 'success' => true ] + $res, 200 );
	}
}
