<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Auth;

use Brain\Monkey\Functions;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * Public sign-in endpoints: input validation, brute-force limits and anti-enumeration.
 */
final class SessionLoginTest extends TestCase {

	private const EMAIL = 'leader@example.org';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubTransients();
		Functions\stubs(
			[
				'current_time'  => static fn () => '2026-01-01 00:00:00',
				'wp_kses_post'  => static fn ( $s ) => (string) $s,
			]
		);
	}

	private function pinHashIs( string $pin ): void {
		$hash = password_hash( $pin, PASSWORD_DEFAULT );
		$this->wpdb->on( 'get_var', '/SELECT pin_hash FROM wp_eemts_users/', $hash );
	}

	private function auditActions(): array {
		$actions = [];
		foreach ( $this->wpdb->calls as $c ) {
			if ( 'insert' === $c['method'] && 'wp_eemts_audit_logs' === $c['query'] ) {
				$actions[] = $c['args'][0]['action_type'];
			}
		}
		return $actions;
	}

	public static function badCredentials(): array {
		return [
			'invalid email'    => [ 'not-an-email', '1234' ],
			'empty email'      => [ '', '1234' ],
			'3-digit PIN'      => [ self::EMAIL, '123' ],
			'5-digit PIN'      => [ self::EMAIL, '12345' ],
			'letters PIN'      => [ self::EMAIL, 'abcd' ],
			'SQL-ish email'    => [ "x' OR '1'='1", '1234' ],
		];
	}

	#[DataProvider( 'badCredentials' )]
	public function test_malformed_credentials_are_rejected_before_any_lookup( string $email, string $pin ): void {
		$res = SessionManager::login_with_pin( $email, $pin );

		$this->assertSame( 'Please enter your valid email and 4-digit Login PIN.', $res['error'] ?? null );
		$this->assertSame( [], $this->wpdb->calls, 'No database access for malformed input.' );
	}

	public function test_wrong_pin_counts_down_then_locks_for_15_minutes(): void {
		$this->pinHashIs( '4826' );

		for ( $i = 4; $i >= 1; $i-- ) {
			$res = SessionManager::login_with_pin( self::EMAIL, '1111' );
			$this->assertSame( "Incorrect 4-digit PIN. {$i} attempt(s) remaining.", $res['error'] );
		}
		$res = SessionManager::login_with_pin( self::EMAIL, '1111' );
		$this->assertStringContainsString( 'Locked for 15 minutes', $res['error'] );
		$this->assertContains( 'PIN_LOCKOUT', $this->auditActions() );

		// While locked even the correct PIN is refused and never checked.
		$before = count( $this->wpdb->calls );
		$res    = SessionManager::login_with_pin( self::EMAIL, '4826' );
		$this->assertStringContainsString( 'Too many incorrect PIN attempts', $res['error'] );
		$this->assertCount( $before, $this->wpdb->calls );
		$this->assertArrayNotHasKey( 'success', $res );
	}

	public function test_second_lock_in_a_day_lasts_an_hour(): void {
		$this->pinHashIs( '4826' );
		$lock_key = 'eemts_pin_lock_' . hash( 'sha256', self::EMAIL );

		for ( $i = 0; $i < 5; $i++ ) {
			SessionManager::login_with_pin( self::EMAIL, '1111' );
		}
		unset( $this->transients[ $lock_key ] ); // first 15-minute lock expires

		$res = null;
		for ( $i = 0; $i < 5; $i++ ) {
			$res = SessionManager::login_with_pin( self::EMAIL, '1111' );
		}
		$this->assertStringContainsString( 'Locked for 60 minutes', $res['error'] );
	}

	public function test_daily_cap_locks_for_24_hours(): void {
		$this->pinHashIs( '4826' );
		$lock_key = 'eemts_pin_lock_' . hash( 'sha256', self::EMAIL );

		$res = null;
		for ( $i = 0; $i < 15; $i++ ) {
			unset( $this->transients[ $lock_key ] ); // walk past each short lock
			$res = SessionManager::login_with_pin( self::EMAIL, '1111' );
		}
		$this->assertStringContainsString( 'locked for 24 hours', $res['error'] );
		$this->assertContains( 'PIN_DAILY_LOCKOUT', $this->auditActions() );
	}

	public function test_ip_rate_limit_blocks_spraying_across_accounts(): void {
		$res = null;
		for ( $i = 0; $i < 26; $i++ ) {
			$res = SessionManager::login_with_pin( "user{$i}@example.org", 'bad' );
		}
		$this->assertSame( 'Too many PIN attempts from this network. Please wait 15 minutes.', $res['error'] );
	}

	public function test_ip_rate_limit_is_per_address(): void {
		$this->transients[ 'eemts_iprl_pin_' . md5( '203.0.113.10' ) ] = 25;
		$this->assertStringContainsString( 'Too many PIN attempts', SessionManager::login_with_pin( self::EMAIL, '1234' )['error'] );

		$_SERVER['REMOTE_ADDR'] = '198.51.100.7';
		$this->assertStringNotContainsString( 'Too many PIN attempts', SessionManager::login_with_pin( self::EMAIL, 'xx' )['error'] );
	}

	public function test_spoofed_forwarded_for_header_is_ignored_by_default(): void {
		$_SERVER['HTTP_X_FORWARDED_FOR'] = '10.9.9.9';
		$this->assertSame( '203.0.113.10', SessionManager::client_ip() );

		$_SERVER['REMOTE_ADDR'] = 'garbage';
		$this->assertSame( 'unknown', SessionManager::client_ip() );
	}

	public function test_initiate_login_gives_identical_answer_for_unregistered_email(): void {
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [ 'ghost@example.org' => [ 'error' => 'Unauthorized' ] ] );

		$res = SessionManager::initiate_login( 'Ghost@Example.org' );

		$this->assertSame( [ 'success' => true, 'authStep' => 'pin', 'isFirstAccess' => false, 'hasPin' => true ], $res );
		$this->assertContains( 'UNAUTHORIZED_LOGIN_ATTEMPT', $this->auditActions() );
	}

	public function test_initiate_login_validates_email(): void {
		$this->assertSame( 'Please enter a valid registered email address.', SessionManager::initiate_login( '<script>' )['error'] );
	}

	public function test_public_pin_reset_is_uniform_and_rate_limited(): void {
		$invalid = SessionManager::request_pin_reset_public( 'nope' );
		$this->assertSame( 'Please enter a valid email address.', $invalid['error'] );

		$this->transients[ 'eemts_iprl_pin_forgot_' . md5( '203.0.113.10' ) ] = 10;
		$limited = SessionManager::request_pin_reset_public( self::EMAIL );
		$this->assertStringContainsString( 'Too many reset requests', $limited['error'] );
	}

	public function test_csrf_token_is_bound_to_the_session(): void {
		Functions\when( 'current_user_can' )->justReturn( false );
		$this->wpdb->on( 'get_row', '/eemts_sessions/', [ 'email' => self::EMAIL, 'issued_at' => time(), 'last_active' => time(), 'expires_at' => time() + 600 ] );

		$this->assertSame( '', SessionManager::get_csrf_token(), 'No token without a session.' );

		$_COOKIE['eemts_auth_token'] = 'token-one';
		$one = SessionManager::get_csrf_token();
		self::resetPluginStaticState();
		$_COOKIE['eemts_auth_token'] = 'token-two';
		$two = SessionManager::get_csrf_token();

		$this->assertMatchesRegularExpression( '/^[a-f0-9]{64}$/', $one );
		$this->assertNotSame( $one, $two );
	}

	public function test_cache_scope_is_per_user_and_not_reversible(): void {
		$a = SessionManager::get_cache_scope( 'A@example.org ' );
		$this->assertSame( $a, SessionManager::get_cache_scope( 'a@example.org' ) );
		$this->assertNotSame( $a, SessionManager::get_cache_scope( 'b@example.org' ) );
		$this->assertSame( 16, strlen( $a ) );
		$this->assertStringNotContainsString( 'example', $a );
	}
}
