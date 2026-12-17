<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Notifications;

use Brain\Monkey\Functions;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Notifications\PushNotificationService;
use EEMTS\Tests\TestCase;

final class PushNotificationServiceTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubOptions();
		Functions\stubs(
			[
				'current_time' => '2026-12-17 12:00:00',
				'get_pages'    => [],
				'home_url'     => 'https://portal.example.org/',
				'wp_parse_url' => static function ( string $url ) {
					return parse_url( $url );
				},
			]
		);
	}

	public function test_is_valid_push_endpoint_enforces_https_and_blocks_ssrf_targets(): void {
		$this->assertTrue( PushNotificationService::is_valid_push_endpoint( 'https://fcm.googleapis.com/fcm/send/abc-123' ) );
		$this->assertTrue( PushNotificationService::is_valid_push_endpoint( 'https://updates.push.services.mozilla.com/wpush/v2/token' ) );

		$this->assertFalse( PushNotificationService::is_valid_push_endpoint( '' ) );
		$this->assertFalse( PushNotificationService::is_valid_push_endpoint( 'http://fcm.googleapis.com/fcm/send/abc' ) );
		$this->assertFalse( PushNotificationService::is_valid_push_endpoint( 'https://localhost/push' ) );
		$this->assertFalse( PushNotificationService::is_valid_push_endpoint( 'https://127.0.0.1/push' ) );
		$this->assertFalse( PushNotificationService::is_valid_push_endpoint( 'https://10.0.0.15/push' ) );
		$this->assertFalse( PushNotificationService::is_valid_push_endpoint( 'https://192.168.1.2/push' ) );
		$this->assertFalse( PushNotificationService::is_valid_push_endpoint( 'https://169.254.169.254/latest/meta-data' ) );
		$this->assertFalse( PushNotificationService::is_valid_push_endpoint( 'https://push.local/send' ) );
	}

	public function test_der_to_raw_ecdsa_normalizes_padded_and_short_components_to_64_bytes(): void {
		// 33-byte r with leading 0x00 byte, and 31-byte s (should be left-padded to 32 bytes).
		$r32 = "\x80" . str_repeat( "\x11", 31 );
		$r_der = "\x00" . $r32; // 33 bytes
		$s_der = str_repeat( "\x22", 31 ); // 31 bytes

		$seq_payload = "\x02" . chr( strlen( $r_der ) ) . $r_der . "\x02" . chr( strlen( $s_der ) ) . $s_der;
		$der         = "\x30" . chr( strlen( $seq_payload ) ) . $seq_payload;

		$raw = PushNotificationService::der_to_raw_ecdsa( $der );
		$this->assertNotNull( $raw );
		$this->assertSame( 64, strlen( (string) $raw ) );
		$this->assertSame( $r32 . "\x00" . $s_der, $raw );

		$this->assertNull( PushNotificationService::der_to_raw_ecdsa( 'not-a-der' ) );
		$this->assertNull( PushNotificationService::der_to_raw_ecdsa( "\x30\x02\x02\x01" ) );
	}

	public function test_subscribe_and_unsubscribe_validate_and_persist_records(): void {
		$bad = PushNotificationService::subscribe(
			'user@example.org',
			[
				'endpoint' => 'http://insecure.example.org/push',
				'keys'     => [ 'p256dh' => 'key', 'auth' => 'secret' ],
			]
		);
		$this->assertArrayHasKey( 'error', $bad );

		$missing_keys = PushNotificationService::subscribe(
			'user@example.org',
			[
				'endpoint' => 'https://fcm.googleapis.com/fcm/send/sub-1',
				'keys'     => [],
			]
		);
		$this->assertArrayHasKey( 'error', $missing_keys );

		$this->wpdb->on( 'get_var', '/eemts_push_subscriptions/i', 0 );
		$ok = PushNotificationService::subscribe(
			'user@example.org',
			[
				'endpoint' => 'https://fcm.googleapis.com/fcm/send/sub-1',
				'keys'     => [ 'p256dh' => 'p256dh-val', 'auth' => 'auth-val' ],
			],
			'Chrome on Android'
		);
		$this->assertTrue( ! empty( $ok['success'] ) );
		$this->assertNotEmpty( $ok['endpointHash'] );

		$this->assertTrue( PushNotificationService::unsubscribe( 'user@example.org', 'https://fcm.googleapis.com/fcm/send/sub-1' ) );
		$this->assertFalse( PushNotificationService::unsubscribe( '', '' ) );
	}

	public function test_notify_user_tracks_sent_counts_and_deactivates_410_gone_endpoints(): void {
		$this->options[ PushNotificationService::OPTION_PUBLIC_KEY ]  = '';
		$this->options[ PushNotificationService::OPTION_PRIVATE_KEY ] = '';

		$this->wpdb->on(
			'get_results',
			'/eemts_push_subscriptions/i',
			[
				[
					'id'           => 101,
					'endpoint'     => 'https://fcm.googleapis.com/fcm/send/active-1',
					'p256dh'       => 'k1',
					'auth_secret'  => 'a1',
					'device_label' => 'Pixel Phone',
				],
				[
					'id'           => 102,
					'endpoint'     => 'https://fcm.googleapis.com/fcm/send/expired-2',
					'p256dh'       => 'k2',
					'auth_secret'  => 'a2',
					'device_label' => 'Old Tablet',
				],
			]
		);

		Functions\stubs(
			[
				'wp_remote_post' => static function ( string $url ) {
					return [
						'response' => [
							'code' => str_contains( $url, 'expired-2' ) ? 410 : 201,
						],
					];
				},
				'wp_remote_retrieve_response_code' => static function ( $resp ) {
					return is_array( $resp ) ? (int) ( $resp['response']['code'] ?? 0 ) : 0;
				},
				'is_wp_error' => static function ( $thing ) {
					return $thing instanceof \WP_Error;
				},
			]
		);

		$stats = PushNotificationService::notify_user( 'leader@example.org', 'Workshop Milestone', 'Workshop EE-KEN-10 completed' );
		$this->assertSame( 1, $stats['sent'] );
		$this->assertSame( 1, $stats['deactivated'] );
		$this->assertSame( 0, $stats['failed'] );
	}

	public function test_handle_vapid_key_requires_auth_and_returns_count_when_authenticated(): void {
		$unauth = PushNotificationService::handle_vapid_key( new \WP_REST_Request( 'GET', '/eemts/v1/push/vapid-public-key' ) );
		$this->assertSame( 401, $unauth->get_status() );

		$email = 'pushuser@example.org';
		$token = 'push-tok-1';
		$_SERVER['HTTP_X_EEMTS_SESSION'] = $token;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $token ) => $email ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				$email => [
					'email' => $email,
					'name'  => 'Push User',
					'role'  => 'National Coordinator',
				],
			]
		);
		$this->wpdb->on( 'get_results', '/eemts_push_subscriptions/i', [ [ 'id' => 1, 'endpoint' => 'https://fcm.googleapis.com/x' ] ] );

		$ok = PushNotificationService::handle_vapid_key( new \WP_REST_Request( 'GET', '/eemts/v1/push/vapid-public-key' ) );
		$this->assertSame( 200, $ok->get_status() );
		$data = $ok->get_data();
		$this->assertTrue( ! empty( $data['success'] ) );
		$this->assertSame( 1, $data['subscriptionCount'] );
	}

	public function test_encrypt_payload_generates_rfc8291_aes128gcm_record_and_rejects_invalid_keys(): void {
		$pair = openssl_pkey_new( PushNotificationService::ec_keygen_options() );
		$this->assertNotFalse( $pair );
		$details = openssl_pkey_get_details( $pair );
		$this->assertIsArray( $details );
		$x      = str_pad( (string) $details['ec']['x'], 32, "\x00", STR_PAD_LEFT );
		$y      = str_pad( (string) $details['ec']['y'], 32, "\x00", STR_PAD_LEFT );
		$p256dh = PushNotificationService::base64url_encode( "\x04" . $x . $y );
		$auth   = PushNotificationService::base64url_encode( random_bytes( 16 ) );

		$enc = PushNotificationService::encrypt_payload( '{"title":"Test Alert"}', $p256dh, $auth );
		$this->assertIsArray( $enc );
		$body = $enc['body'];
		$this->assertGreaterThan( 86, strlen( $body ) );
		$rs = unpack( 'N', substr( $body, 16, 4 ) );
		$this->assertSame( 4096, $rs[1] );
		$this->assertSame( 65, ord( $body[20] ) );
		$this->assertSame( "\x04", $body[21] );

		$this->assertNull( PushNotificationService::encrypt_payload( '{"title":"Test Alert"}', 'invalid-key', $auth ) );
		$this->assertNull( PushNotificationService::encrypt_payload( '{"title":"Test Alert"}', $p256dh, 'short' ) );
	}
}
