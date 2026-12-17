<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Auth;

use Brain\Monkey\Functions;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Tests\TestCase;

final class SessionManagerGoogleSsoTest extends TestCase {

	private const VALID_CLIENT_ID = '1234567890-abc123def.apps.googleusercontent.com';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubTransients();
		$this->stubOptions();
		$this->options['eemts_google_workspace_client_id'] = self::VALID_CLIENT_ID;
		Functions\stubs( [
			'current_time' => static fn () => '2026-12-17 09:00:00',
			'wp_kses_post' => static fn ( $s ) => (string) $s,
		] );
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [] );
	}

	protected function tearDown(): void {
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [] );
		parent::tearDown();
	}

	public function test_validates_google_client_id_format(): void {
		$this->assertTrue( SessionManager::is_valid_google_client_id( self::VALID_CLIENT_ID ) );
		$this->assertFalse( SessionManager::is_valid_google_client_id( '' ) );
		$this->assertFalse( SessionManager::is_valid_google_client_id( 'not-a-client-id' ) );
		$this->assertFalse( SessionManager::is_valid_google_client_id( 'abc.apps.googleusercontent.com' ) );
	}

	public function test_rejects_expired_wrong_audience_or_wrong_domain_tokens(): void {
		$future = time() + 600;
		$cases  = [
			'wrong audience' => [
				'iss'            => 'https://accounts.google.com',
				'aud'            => '999999-other.apps.googleusercontent.com',
				'email'          => 'leader@eeworks.org',
				'hd'             => 'eeworks.org',
				'email_verified' => true,
				'exp'            => $future,
			],
			'expired token' => [
				'iss'            => 'https://accounts.google.com',
				'aud'            => self::VALID_CLIENT_ID,
				'email'          => 'leader@eeworks.org',
				'hd'             => 'eeworks.org',
				'email_verified' => true,
				'exp'            => time() - 120,
			],
			'wrong issuer' => [
				'iss'            => 'https://evil.example.com',
				'aud'            => self::VALID_CLIENT_ID,
				'email'          => 'leader@eeworks.org',
				'hd'             => 'eeworks.org',
				'email_verified' => true,
				'exp'            => $future,
			],
			'non eeworks domain' => [
				'iss'            => 'https://accounts.google.com',
				'aud'            => self::VALID_CLIENT_ID,
				'email'          => 'user@gmail.com',
				'hd'             => '',
				'email_verified' => true,
				'exp'            => $future,
			],
		];

		$current = [];
		Functions\when( 'wp_safe_remote_get' )->justReturn( [ 'response' => [ 'code' => 200 ] ] );
		Functions\when( 'wp_remote_retrieve_response_code' )->justReturn( 200 );
		Functions\when( 'wp_remote_retrieve_body' )->alias( static function () use ( &$current ): string {
			return (string) wp_json_encode( $current );
		} );

		foreach ( $cases as $label => $claims ) {
			$current = $claims;
			$res     = SessionManager::login_with_google_workspace( 'fake-jwt' );
			$this->assertArrayHasKey( 'error', $res, $label );
		}
	}

	public function test_returns_pin_setup_or_pin_challenge_for_verified_eeworks_leader(): void {
		$email  = 'leader@eeworks.org';
		$claims = [
			'iss'            => 'https://accounts.google.com',
			'aud'            => self::VALID_CLIENT_ID,
			'email'          => $email,
			'hd'             => 'eeworks.org',
			'email_verified' => true,
			'exp'            => time() + 600,
		];
		Functions\when( 'wp_safe_remote_get' )->justReturn( [ 'response' => [ 'code' => 200 ] ] );
		Functions\when( 'wp_remote_retrieve_response_code' )->justReturn( 200 );
		Functions\when( 'wp_remote_retrieve_body' )->justReturn( (string) wp_json_encode( $claims ) );

		self::setPrivateStatic( RbacGuard::class, 'context_cache', [
			$email => [
				'email' => $email,
				'name'  => 'Grace Wanjiku',
				'role'  => 'National Director',
			],
		] );
		$this->wpdb->on(
			'get_row',
			'/SELECT id, pin_hash, email_verified_at, totp_enabled, login_count FROM wp_eemts_users/',
			(object) [
				'id'                => 12,
				'pin_hash'          => '',
				'email_verified_at' => '2026-01-01',
				'totp_enabled'      => 0,
				'login_count'       => 0,
			]
		);

		$res = SessionManager::login_with_google_workspace( 'valid-id-token' );
		$this->assertTrue( $res['success'] ?? false, (string) ( $res['error'] ?? '' ) );
		$this->assertSame( 'setup-pin', $res['authStep'] ?? '' );
		$this->assertTrue( $res['requiresPinSetup'] ?? false );
		$this->assertNotEmpty( $res['pinSetupToken'] ?? '' );
	}
}
