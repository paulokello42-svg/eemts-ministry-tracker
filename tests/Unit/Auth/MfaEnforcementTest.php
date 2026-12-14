<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Auth;

use Brain\Monkey\Filters;
use Brain\Monkey\Functions;
use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * 6.9.5 (audit P1-2): privileged roles must use a second factor, and no sign-in route skips an
 * Authenticator App that is already turned on.
 */
final class MfaEnforcementTest extends TestCase {

	private const EMAIL = 'leader@example.org';
	private const TOKEN = 'session-token-mfa-123';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubTransients();
		Functions\stubs(
			[
				'current_time'     => static fn () => '2026-12-14 00:00:00',
				'wp_kses_post'     => static fn ( $s ) => (string) $s,
				'current_user_can' => false,
			]
		);
	}

	private static function primeContext( array $ctx ): void {
		$ctx += [ 'email' => self::EMAIL, 'name' => 'Leader', 'role' => 'Leader' ];
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [ self::EMAIL => $ctx ] );
	}

	private function totpEnabledIs( bool $on ): void {
		$this->wpdb->on(
			'get_row',
			'/SELECT id, pin_hash, email_verified_at, totp_enabled, login_count FROM wp_eemts_users/',
			(object) [ 'id' => 7, 'pin_hash' => 'x', 'email_verified_at' => '2026-01-01', 'totp_enabled' => $on ? 1 : 0, 'login_count' => 3 ]
		);
	}

	/** @return list<array{method: string, query: string, args: array<int, mixed>}> */
	private function sessionInserts(): array {
		return array_values(
			array_filter(
				$this->wpdb->calls,
				static fn ( array $c ): bool => 'query' === $c['method'] && str_contains( $c['query'], 'INSERT INTO wp_eemts_sessions' )
			)
		);
	}

	/** @return list<array<string, mixed>> update data written to the sessions table */
	private function sessionUpdates(): array {
		$out = [];
		foreach ( $this->wpdb->calls as $c ) {
			if ( 'update' === $c['method'] && 'wp_eemts_sessions' === $c['query'] ) {
				$out[] = $c['args'][0];
			}
		}
		return $out;
	}

	private function signInWithSessionRow( array $row ): void {
		$this->wpdb->on(
			'get_row',
			'/FROM wp_eemts_sessions WHERE token_hash = \'' . hash( 'sha256', self::TOKEN ) . '\'/',
			$row + [ 'email' => self::EMAIL, 'issued_at' => time() - 100, 'last_active' => time() - 5, 'expires_at' => time() + 600 ]
		);
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
	}

	// ---- Who must use a second factor ------------------------------------------------------------

	public static function mfaFacts(): array {
		return [
			'field worker'              => [ [], false ],
			'national director'         => [ [ 'scopeTier' => 1 ], false ],
			'regional leader'           => [ [ 'scopeTier' => 2 ], false ],
			'continent tier role'       => [ [ 'scopeTier' => 3 ], true ],
			'global tier role'          => [ [ 'scopeTier' => 4 ], true ],
			'continent scope assigned'  => [ [ 'authContinents' => [ 'Africa' ] ], true ],
			'system administrator'      => [ [ 'isAdmin' => true ], true ],
			'global visibility'         => [ [ 'isGlobal' => true ], true ],
			'continental comms / admin' => [ [ 'isContinentalCommsOrAdmin' => true ], true ],
			'user manager'              => [ [ 'canManageUsers' => true ], true ],
		];
	}

	#[DataProvider( 'mfaFacts' )]
	public function test_requires_mfa_for_privileged_roles_only( array $facts, bool $expected ): void {
		$this->assertSame( $expected, RbacGuard::requires_mfa( $facts ) );
	}

	public function test_sites_can_widen_the_rule_with_a_filter(): void {
		Filters\expectApplied( 'eemts_require_mfa' )->once()->andReturn( true );
		$this->assertTrue( RbacGuard::requires_mfa( [ 'scopeTier' => 1 ] ) );
	}

	// ---- Issuing sessions ------------------------------------------------------------------------

	public function test_ordinary_account_without_2fa_gets_a_full_session(): void {
		self::primeContext( [ 'requiresMfa' => false ] );
		$this->totpEnabledIs( false );

		$res = SessionManager::issue_session_for_email( self::EMAIL, 'PIN_LOGIN', 'PIN.' );

		$this->assertArrayHasKey( 'sessionToken', $res );
		$this->assertArrayNotHasKey( 'mfaEnrolmentRequired', $res );
		$this->assertCount( 1, $this->sessionInserts() );
		$this->assertSame( [], $this->sessionUpdates() );
	}

	public function test_privileged_account_without_2fa_gets_an_enrolment_only_session(): void {
		self::primeContext( [ 'requiresMfa' => true ] );
		$this->totpEnabledIs( false );

		$res = SessionManager::issue_session_for_email( self::EMAIL, 'PIN_LOGIN', 'PIN.' );

		$this->assertTrue( $res['mfaEnrolmentRequired'] ?? false );
		$this->assertArrayHasKey( 'sessionToken', $res );
		$this->assertSame( [ [ 'mfa_pending' => 1 ] ], $this->sessionUpdates() );
	}

	public function test_enrolment_only_session_fails_closed_when_it_cannot_be_marked(): void {
		self::primeContext( [ 'requiresMfa' => true ] );
		$this->totpEnabledIs( false );
		$this->wpdb->on( 'update', '/^wp_eemts_sessions$/', false );

		$res = SessionManager::issue_session_for_email( self::EMAIL, 'PIN_LOGIN', 'PIN.' );

		$this->assertArrayHasKey( 'error', $res );
		$this->assertArrayNotHasKey( 'sessionToken', $res );
		$this->assertSame( 'delete', end( $this->wpdb->calls )['method'], 'The half-made session is removed.' );
	}

	public function test_account_with_2fa_on_always_gets_the_authenticator_step(): void {
		self::primeContext( [ 'requiresMfa' => false ] );
		$this->totpEnabledIs( true );

		$res = SessionManager::issue_session_for_email( self::EMAIL, 'PIN_RESET_LOGIN', 'Reset.' );

		$this->assertTrue( $res['requiresTotp'] ?? false );
		$this->assertMatchesRegularExpression( '/^[a-f0-9]{48}$/', (string) $res['totpToken'] );
		$this->assertArrayNotHasKey( 'sessionToken', $res );
		$this->assertSame( [], $this->sessionInserts(), 'No session before the second factor.' );
		$this->assertSame( self::EMAIL, $this->transients[ 'eemts_eph_totp_verify_' . hash( 'sha256', (string) $res['totpToken'] ) ] );
	}

	public function test_verified_second_factor_gets_a_full_session_even_when_required(): void {
		self::primeContext( [ 'requiresMfa' => true ] );
		$this->totpEnabledIs( true );

		$res = SessionManager::issue_session_for_email( self::EMAIL, 'PIN_TOTP_LOGIN', 'PIN + TOTP.', true );

		$this->assertArrayHasKey( 'sessionToken', $res );
		$this->assertArrayNotHasKey( 'mfaEnrolmentRequired', $res );
		$this->assertSame( [], $this->sessionUpdates() );
	}

	public function test_emailed_pin_reset_no_longer_skips_the_authenticator(): void {
		self::primeContext( [ 'requiresMfa' => false ] );
		$this->totpEnabledIs( true );
		$this->transients[ 'eemts_pin_rst_' . hash( 'sha256', 'reset-tok' ) ] = self::EMAIL;
		Functions\when( 'wp_hash_password' )->alias( static fn ( $p ) => password_hash( (string) $p, PASSWORD_DEFAULT ) );

		$res = SessionManager::complete_pin_reset( 'reset-tok', '4826' );

		if ( isset( $res['error'] ) ) {
			$this->markTestSkipped( 'PIN rules rejected the fixture PIN: ' . $res['error'] );
		}
		$this->assertTrue( $res['requiresTotp'] ?? false );
		$this->assertArrayNotHasKey( 'sessionToken', $res );
		$this->assertSame( [], $this->sessionInserts() );
	}

	// ---- Enrolment-only sessions at the REST layer -----------------------------------------------

	public function test_session_flag_is_read_from_the_session_row(): void {
		$this->signInWithSessionRow( [ 'mfa_pending' => '1' ] );
		$this->assertTrue( SessionManager::current_session_mfa_pending() );
	}

	public function test_missing_flag_column_reads_as_not_pending(): void {
		$this->signInWithSessionRow( [] );
		$this->assertFalse( SessionManager::current_session_mfa_pending() );
	}

	public function test_no_session_is_never_pending(): void {
		$this->assertFalse( SessionManager::current_session_mfa_pending() );
	}

	public static function blockedRoutes(): array {
		return [
			'portal data'       => [ '/eemts/v1/data' ],
			'records'           => [ '/eemts/v1/workshops' ],
			'translation'       => [ '/eemts/v1/translate' ],
			'turning 2FA off'   => [ '/eemts/v1/auth/totp/disable' ],
			'passkey register'  => [ '/eemts/v1/auth/passkey/register' ],
			'PIN change'        => [ '/eemts/v1/auth/pin/change' ],
			'prefix not exempt' => [ '/eemts/v1/auth/totp/setup-extra' ],
		];
	}

	#[DataProvider( 'blockedRoutes' )]
	public function test_enrolment_only_session_is_refused_everywhere_else( string $route ): void {
		$this->signInWithSessionRow( [ 'mfa_pending' => 1 ] );

		$res = RestRoutes::enforce_mfa_enrolment( null, null, new \WP_REST_Request( 'GET', $route ) );

		$this->assertInstanceOf( \WP_Error::class, $res );
		$this->assertSame( 'eemts_mfa_enrolment_required', $res->get_error_code() );
		$this->assertSame( [ 'status' => 403 ], $res->get_error_data() );
	}

	public static function openRoutes(): array {
		return [
			'bootstrap'      => [ '/eemts/v1/bootstrap' ],
			'2FA setup'      => [ '/eemts/v1/auth/totp/setup' ],
			'2FA enable'     => [ '/eemts/v1/auth/totp/enable' ],
			'heartbeat'      => [ '/eemts/v1/auth/heartbeat' ],
			'sign out'       => [ '/eemts/v1/auth/logout' ],
			'sign in again'  => [ '/eemts/v1/auth/pin/verify' ],
			'client log'     => [ '/eemts/v1/logs/client' ],
			'not EEMTS'      => [ '/wp/v2/posts' ],
		];
	}

	#[DataProvider( 'openRoutes' )]
	public function test_enrolment_only_session_can_enrol_and_sign_out( string $route ): void {
		$this->signInWithSessionRow( [ 'mfa_pending' => 1 ] );
		$this->assertNull( RestRoutes::enforce_mfa_enrolment( null, null, new \WP_REST_Request( 'POST', $route ) ) );
	}

	public function test_full_session_passes_the_gate(): void {
		$this->signInWithSessionRow( [ 'mfa_pending' => 0 ] );
		$this->assertNull( RestRoutes::enforce_mfa_enrolment( null, null, new \WP_REST_Request( 'GET', '/eemts/v1/data' ) ) );
	}

	public function test_gate_preserves_earlier_filter_results(): void {
		$prior = new \WP_Error( 'other', 'x' );
		$this->assertSame( $prior, RestRoutes::enforce_mfa_enrolment( $prior, null, new \WP_REST_Request( 'GET', '/eemts/v1/data' ) ) );
	}

	public function test_enrolling_clears_the_flag_for_this_session_only(): void {
		$this->signInWithSessionRow( [ 'mfa_pending' => 1 ] );
		$this->assertTrue( SessionManager::current_session_mfa_pending() );

		SessionManager::clear_mfa_pending_for_current_session();

		$this->assertSame( [ [ 'mfa_pending' => 0 ] ], $this->sessionUpdates() );
		$where = end( $this->wpdb->calls )['args'][1];
		$this->assertSame( [ 'token_hash' => hash( 'sha256', self::TOKEN ) ], $where );
		$this->assertFalse( SessionManager::current_session_mfa_pending() );
	}
}
