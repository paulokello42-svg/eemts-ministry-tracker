<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use Brain\Monkey\Functions;
use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * REST permission callbacks, the CSRF gate (rest_pre_dispatch) and request-input helpers.
 */
final class RestSecurityTest extends TestCase {

	private const TOKEN = 'session-token-abc123';
	private const EMAIL = 'leader@example.org';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		Functions\when( 'current_user_can' )->justReturn( false );
	}

	/** Registers a live session row for self::TOKEN and returns it via the cookie or header transport. */
	private function signIn( string $via = 'cookie', string $email = self::EMAIL ): void {
		$this->wpdb->on(
			'get_row',
			'/FROM wp_eemts_sessions WHERE token_hash = \'' . hash( 'sha256', self::TOKEN ) . '\'/',
			[ 'email' => $email, 'issued_at' => time() - 100, 'last_active' => time() - 5, 'expires_at' => time() + 600 ]
		);
		if ( 'cookie' === $via ) {
			$_COOKIE['eemts_auth_token'] = self::TOKEN;
		} else {
			$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		}
	}

	private static function csrfFor( string $token ): string {
		return hash_hmac( 'sha256', 'csrf|' . hash( 'sha256', $token ), 'eemts-unit-test-salt|nonce' );
	}

	private static function primeContext( string $email, array $ctx ): void {
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [ strtolower( $email ) => $ctx ] );
	}

	private static function request( string $method, string $route, string $csrf = '' ): \WP_REST_Request {
		$r = new \WP_REST_Request( $method, $route );
		if ( '' !== $csrf ) {
			$r->set_header( 'X-EEMTS-CSRF', $csrf );
		}
		return $r;
	}

	// ---- CSRF gate -------------------------------------------------------------------------------

	public function test_cookie_authenticated_write_without_csrf_header_is_rejected(): void {
		$this->signIn( 'cookie' );
		$result = RestRoutes::enforce_csrf( null, null, self::request( 'POST', '/eemts/v1/workshops' ) );

		$this->assertInstanceOf( \WP_Error::class, $result );
		$this->assertSame( 'eemts_csrf_invalid', $result->get_error_code() );
		$this->assertSame( [ 'status' => 403 ], $result->get_error_data() );
	}

	public function test_cookie_authenticated_write_with_wrong_csrf_header_is_rejected(): void {
		$this->signIn( 'cookie' );
		$forged = self::csrfFor( 'some-other-session' );
		$this->assertInstanceOf( \WP_Error::class, RestRoutes::enforce_csrf( null, null, self::request( 'DELETE', '/eemts/v1/records/5', $forged ) ) );
	}

	public function test_cookie_authenticated_write_with_valid_csrf_header_passes(): void {
		$this->signIn( 'cookie' );
		$this->assertNull( RestRoutes::enforce_csrf( null, null, self::request( 'POST', '/eemts/v1/workshops', self::csrfFor( self::TOKEN ) ) ) );
	}

	public static function safeMethods(): array {
		return [ [ 'GET' ], [ 'HEAD' ], [ 'OPTIONS' ] ];
	}

	#[DataProvider( 'safeMethods' )]
	public function test_safe_methods_need_no_csrf_header( string $method ): void {
		$this->signIn( 'cookie' );
		$this->assertNull( RestRoutes::enforce_csrf( null, null, self::request( $method, '/eemts/v1/data' ) ) );
	}

	public function test_header_authenticated_requests_are_inherently_csrf_safe(): void {
		$this->signIn( 'header' );
		$this->assertNull( RestRoutes::enforce_csrf( null, null, self::request( 'POST', '/eemts/v1/workshops' ) ) );
	}

	public function test_exempt_auth_routes_and_foreign_routes_are_not_checked(): void {
		$this->signIn( 'cookie' );
		$this->assertNull( RestRoutes::enforce_csrf( null, null, self::request( 'POST', '/eemts/v1/auth/pin/verify' ) ) );
		$this->assertNull( RestRoutes::enforce_csrf( null, null, self::request( 'POST', '/wp/v2/posts' ) ) );
	}

	public function test_exemption_is_exact_not_prefix(): void {
		$this->signIn( 'cookie' );
		$this->assertInstanceOf( \WP_Error::class, RestRoutes::enforce_csrf( null, null, self::request( 'POST', '/eemts/v1/auth/pin/verify-and-escalate' ) ) );
	}

	public function test_earlier_filter_results_are_preserved(): void {
		$prior = new \WP_Error( 'other', 'x' );
		$this->assertSame( $prior, RestRoutes::enforce_csrf( $prior, null, self::request( 'POST', '/eemts/v1/workshops' ) ) );
	}

	// ---- Permission callbacks --------------------------------------------------------------------

	public function test_require_authenticated_rejects_missing_and_unknown_sessions(): void {
		$req = self::request( 'GET', '/eemts/v1/data' );
		$this->assertFalse( RestRoutes::require_authenticated( $req ) );

		$_COOKIE['eemts_auth_token'] = 'forged-token';
		$this->assertFalse( RestRoutes::require_authenticated( $req ) );
	}

	public function test_require_authenticated_rejects_expired_sessions_and_deletes_them(): void {
		$this->wpdb->on( 'get_row', '/eemts_sessions/', [ 'email' => self::EMAIL, 'issued_at' => 1, 'last_active' => 1, 'expires_at' => time() - 1 ] );
		$_COOKIE['eemts_auth_token'] = self::TOKEN;

		$this->assertFalse( RestRoutes::require_authenticated( self::request( 'GET', '/eemts/v1/data' ) ) );
		$this->assertSame( 'delete', end( $this->wpdb->calls )['method'] );
	}

	public function test_require_authenticated_accepts_a_live_session(): void {
		$this->signIn( 'cookie' );
		$this->assertTrue( RestRoutes::require_authenticated( self::request( 'GET', '/eemts/v1/data' ) ) );
	}

	public function test_require_portal_admin_rejects_signed_in_non_admin(): void {
		$this->signIn( 'cookie' );
		self::primeContext( self::EMAIL, [ 'isAdmin' => false, 'canManageUsers' => true ] );

		$this->assertFalse( RestRoutes::require_portal_admin( self::request( 'POST', '/eemts/v1/admin/settings' ) ) );
	}

	public function test_require_portal_admin_rejects_anonymous_visitor(): void {
		$this->assertFalse( RestRoutes::require_portal_admin( self::request( 'POST', '/eemts/v1/admin/settings' ) ) );
	}

	public function test_require_portal_admin_accepts_wp_administrator_or_portal_admin(): void {
		Functions\when( 'current_user_can' )->alias( static fn ( $cap ) => 'manage_options' === $cap );
		$this->assertTrue( RestRoutes::require_portal_admin( self::request( 'POST', '/eemts/v1/admin/settings' ) ) );

		Functions\when( 'current_user_can' )->justReturn( false );
		$this->signIn( 'cookie' );
		self::primeContext( self::EMAIL, [ 'isAdmin' => true ] );
		$this->assertTrue( RestRoutes::require_portal_admin( self::request( 'POST', '/eemts/v1/admin/settings' ) ) );
	}

	public function test_require_portal_admin_rejects_unregistered_context(): void {
		$this->signIn( 'cookie' );
		self::primeContext( self::EMAIL, [ 'error' => 'Unauthorized', 'isAdmin' => true ] );
		$this->assertFalse( RestRoutes::require_portal_admin( self::request( 'POST', '/eemts/v1/admin/settings' ) ) );
	}

	public static function managerContexts(): array {
		return [
			'plain viewer'          => [ [ 'isAdmin' => false, 'canManageUsers' => false, 'capabilities' => [] ], false ],
			'user manager flag'     => [ [ 'canManageUsers' => true ], true ],
			'can_manage_users cap'  => [ [ 'capabilities' => [ 'can_manage_users' => true ] ], true ],
			'portal admin'          => [ [ 'isAdmin' => true ], true ],
		];
	}

	#[DataProvider( 'managerContexts' )]
	public function test_require_user_manager( array $ctx, bool $expected ): void {
		$this->signIn( 'cookie' );
		self::primeContext( self::EMAIL, $ctx );
		$this->assertSame( $expected, RestRoutes::require_user_manager( self::request( 'POST', '/eemts/v1/users' ) ) );
	}

	public function test_require_user_manager_rejects_anonymous_without_touching_rbac(): void {
		$this->assertFalse( RestRoutes::require_user_manager( self::request( 'POST', '/eemts/v1/users' ) ) );
		$this->assertSame( [], $this->wpdb->calls );
	}

	public function test_require_admin_or_user_manager_rejects_plain_leader(): void {
		$this->signIn( 'cookie' );
		self::primeContext( self::EMAIL, [ 'editableNations' => [ 'Kenya' ] ] );
		$this->assertFalse( RestRoutes::require_admin_or_user_manager( self::request( 'POST', '/eemts/v1/users' ) ) );
	}

	// ---- Input helpers ---------------------------------------------------------------------------

	public function test_parse_email_list_sanitises_dedupes_and_lowercases(): void {
		$this->assertSame(
			[ 'a@example.org', 'b@example.org' ],
			self::callPrivate( RestRoutes::class, 'parse_email_list', ' A@Example.org , not-an-email, b@example.org,a@example.org,, <script>@x' )
		);
		$this->assertSame( [], self::callPrivate( RestRoutes::class, 'parse_email_list', '' ) );
	}

	public static function consents(): array {
		return [
			'yes'                        => [ [ 'consent_status' => 'yes' ], true ],
			'no (story without faces)'   => [ [ 'consent_status' => 'no' ], true ],
			'context with notes'         => [ [ 'consent_status' => 'context', 'consent_notes' => 'Verbal consent from parent' ], true ],
			'context without notes'      => [ [ 'consent_status' => 'context', 'consent_notes' => '   ' ], false ],
			'missing, legacy confirmed'  => [ [ 'safeguarding_confirmed' => true ], true ],
			'missing'                    => [ [], false ],
			'unknown status'             => [ [ 'consent_status' => 'maybe' ], false ],
			'status is key-sanitised'    => [ [ 'consent_status' => 'YES' ], true ],
		];
	}

	#[DataProvider( 'consents' )]
	public function test_story_consent_validation( array $story, bool $expected ): void {
		$this->assertSame( $expected, self::callPrivate( RestRoutes::class, 'is_valid_story_consent', $story ) );
	}
}
