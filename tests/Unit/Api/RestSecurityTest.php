<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use Brain\Monkey\Functions;
use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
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

	// ---- Wave E Security Fixes (SEC-2, SEC-3, SEC-4, SEC-5) --------------------------------------

	public function test_sec2_stream_media_enforces_nation_subscope_draft_and_consent(): void {
		$this->stubOptions();
		$this->signIn( 'header', self::EMAIL );

		$mediaRow = (object) [
			'local_path'       => '2026/12/nonexistent-photo.jpg',
			'mime_type'        => 'image/jpeg',
			'record_type'      => 'standalone',
			'record_code'      => 'ST-KEN-001',
			'consent_status'   => 'yes',
			'status'           => 'published',
			'created_by_email' => 'author@example.org',
			'zone_id'          => 5,
			'church_id'        => 12,
		];
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_story_media m/i', $mediaRow );
		$this->wpdb->on( 'get_var', '/FROM wp_eemts_stories s/i', 'Kenya' );

		// 1. User in Uganda cannot stream Kenya media.
		self::primeContext( self::EMAIL, [
			'email'        => self::EMAIL,
			'isAdmin'      => false,
			'continentMap' => [ 'Africa' => [ 'East Africa' => [ 'Uganda' ] ] ],
		] );
		$req = self::request( 'GET', '/eemts/v1/media/10' );
		$req->set_param( 'id', 10 );
		$res = RestRoutes::handle_stream_media( $req );
		$this->assertSame( 403, $res->get_status() );

		// 2. Church-scoped user in Kenya with mismatched church ID is blocked.
		self::primeContext( self::EMAIL, [
			'email'            => self::EMAIL,
			'isAdmin'          => false,
			'continentMap'     => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
			'isChurchScoped'   => true,
			'allowedChurchIds' => [ 99 ],
		] );
		$resSubscope = RestRoutes::handle_stream_media( $req );
		$this->assertSame( 403, $resSubscope->get_status() );

		// 3. Draft story media is blocked for a non-owner viewer who cannot edit the nation.
		$draftRow = clone $mediaRow;
		$draftRow->status = 'draft';
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_story_media m/i', $draftRow );
		self::primeContext( self::EMAIL, [
			'email'           => self::EMAIL,
			'isAdmin'         => false,
			'continentMap'    => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
			'editableNations' => [],
		] );
		$resDraft = RestRoutes::handle_stream_media( $req );
		$this->assertSame( 403, $resDraft->get_status() );

		// 4. Draft story media is permitted for the story owner (passes auth checks and reaches LocalMediaStore::stream_file).
		Functions\stubs( [
			'wp_upload_dir'     => static fn () => [ 'basedir' => sys_get_temp_dir() ],
			'trailingslashit'   => static fn ( string $s ) => rtrim( $s, '/\\' ) . '/',
			'wp_normalize_path' => static fn ( string $s ) => str_replace( '\\', '/', $s ),
			'status_header'     => static function ( int $code ): void {
				throw new \RuntimeException( 'stream_reached:' . $code );
			},
		] );
		self::primeContext( 'author@example.org', [
			'email'           => 'author@example.org',
			'isAdmin'         => false,
			'continentMap'    => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
			'editableNations' => [],
		] );
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', self::TOKEN ) => 'author@example.org' ] );
		$reachedStream = false;
		try {
			RestRoutes::handle_stream_media( $req );
		} catch ( \RuntimeException $e ) {
			$reachedStream = ( 'stream_reached:404' === $e->getMessage() );
		}
		$this->assertTrue( $reachedStream, 'Story owner should pass auth and reach stream_file()' );

		// 5. Consent = 'no' blocks non-editor viewer in the same nation.
		$noConsentRow = clone $mediaRow;
		$noConsentRow->consent_status = 'no';
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_story_media m/i', $noConsentRow );
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', self::TOKEN ) => self::EMAIL ] );
		self::primeContext( self::EMAIL, [
			'email'           => self::EMAIL,
			'isAdmin'         => false,
			'continentMap'    => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
			'editableNations' => [],
		] );
		$resConsent = RestRoutes::handle_stream_media( $req );
		$this->assertSame( 403, $resConsent->get_status() );
	}

	public function test_sec2_stream_media_enforces_parent_record_subscope_for_workshop_stories(): void {
		$this->stubOptions();
		$this->signIn( 'header', self::EMAIL );

		// Workshop story rows in eemts_stories have zone_id = 0, church_id = 0 because build_story_meta() omits them;
		// the parent workshop belongs to zone_id = 9, church_id = 25.
		$wsMediaRow = (object) [
			'local_path'       => '2026/12/nonexistent-ws-photo.jpg',
			'mime_type'        => 'image/jpeg',
			'record_type'      => 'workshop',
			'record_code'      => 'KEN-WS-050',
			'consent_status'   => 'yes',
			'status'           => 'published',
			'created_by_email' => 'author@example.org',
			'zone_id'          => 0,
			'church_id'        => 0,
		];
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_story_media m/i', $wsMediaRow );
		$this->wpdb->on( 'get_var', '/FROM wp_eemts_workshops r/i', 'Kenya' );
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_workshops\b/i', [ 'zone_id' => 9, 'church_id' => 25 ] );

		Functions\stubs( [
			'wp_upload_dir'     => static fn () => [ 'basedir' => sys_get_temp_dir() ],
			'trailingslashit'   => static fn ( string $s ) => rtrim( $s, '/\\' ) . '/',
			'wp_normalize_path' => static fn ( string $s ) => str_replace( '\\', '/', $s ),
			'status_header'     => static function ( int $code ): void {
				throw new \RuntimeException( 'stream_reached:' . $code );
			},
		] );

		// 1. Zone-scoped user for Zone 4 MUST NOT stream Zone 9 workshop story media.
		self::primeContext( self::EMAIL, [
			'email'          => self::EMAIL,
			'isAdmin'        => false,
			'continentMap'   => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
			'isZoneScoped'   => true,
			'allowedZoneIds' => [ 4 ],
		] );
		$req = self::request( 'GET', '/eemts/v1/media/25' );
		$req->set_param( 'id', 25 );
		$zoneRes = null;
		try {
			$zoneRes = RestRoutes::handle_stream_media( $req );
		} catch ( \RuntimeException $e ) {
			$this->fail( 'Zone-scoped user (zone 4) bypassed sub-scope check and reached stream_file() for Zone 9 workshop story: ' . $e->getMessage() );
		}
		$this->assertSame( 403, $zoneRes->get_status() );

		// 2. Church-scoped user for Church 25 MUST be allowed to stream their own church's workshop story media.
		self::primeContext( self::EMAIL, [
			'email'            => self::EMAIL,
			'isAdmin'          => false,
			'continentMap'     => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
			'isChurchScoped'   => true,
			'allowedChurchIds' => [ 25 ],
		] );
		$reachedStream = false;
		try {
			$churchRes = RestRoutes::handle_stream_media( $req );
			$this->fail( 'Church-scoped user (church 25) was blocked with status ' . $churchRes->get_status() . ' on their own church workshop story.' );
		} catch ( \RuntimeException $e ) {
			$reachedStream = ( 'stream_reached:404' === $e->getMessage() );
		}
		$this->assertTrue( $reachedStream );
	}

	public function test_sec2_standalone_story_belongs_to_scope_and_delete_media_lookup(): void {
		$this->stubOptions();
		$this->signIn( 'header', self::EMAIL );

		// story_belongs_to_scope() queries eemts_stories directly for 'standalone'.
		$this->wpdb->on( 'get_row', '/SELECT record_type, record_code FROM wp_eemts_stories/i', [
			'record_type' => 'standalone',
			'record_code' => 'ST-KEN-001',
		] );
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_stories s/i', [
			'nation'    => 'Kenya',
			'region'    => 'East Africa',
			'continent' => 'Africa',
		] );

		$this->assertTrue( RestRoutes::story_belongs_to_scope( 42, 'nation', 'Kenya' ) );
		$this->assertTrue( RestRoutes::story_belongs_to_scope( 42, 'region', 'East Africa' ) );
		$this->assertFalse( RestRoutes::story_belongs_to_scope( 42, 'nation', 'Uganda' ) );

		// handle_delete_story_media() resolves 'standalone' against eemts_stories, enforcing nation & archived lock.
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_story_media m/i', (object) [
			'record_type' => 'standalone',
			'record_code' => 'ST-KEN-001',
			'status'      => 'archived',
			'zone_id'     => 0,
			'church_id'   => 0,
		] );
		$this->wpdb->on( 'get_var', '/FROM wp_eemts_stories s/i', 'Kenya' );
		self::primeContext( self::EMAIL, [
			'email'           => self::EMAIL,
			'isAdmin'         => false,
			'editableNations' => [ 'Kenya' ],
			'isComms'         => false,
			'isNationalDirector' => false,
		] );
		$req = self::request( 'DELETE', '/eemts/v1/stories/media/5' );
		$req->set_param( 'media_id', 5 );
		$res = RestRoutes::handle_delete_story_media( $req );
		$this->assertSame( 403, $res->get_status() );
		$this->assertStringContainsString( 'archived by Communications', (string) ( $res->get_data()['error'] ?? '' ) );
	}

	public function test_sec3_church_profile_enforces_church_and_zone_subscopes(): void {
		$this->stubOptions();
		$this->signIn( 'header', self::EMAIL );

		$this->wpdb->on( 'get_row', '/FROM wp_eemts_churches c/i', [
			'id'          => 15,
			'name'        => 'Grace Chapel',
			'nation_id'   => 1,
			'nation_name' => 'Kenya',
			'zone_id'     => 4,
			'zone_name'   => 'Rift Valley',
		] );

		$req = self::request( 'GET', '/eemts/v1/churches/15' );
		$req->set_param( 'id', 15 );

		// Church-scoped user without church 15 is denied.
		self::primeContext( self::EMAIL, [
			'email'               => self::EMAIL,
			'isAdmin'             => false,
			'continentMap'        => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
			'isChurchScoped'      => true,
			'allowedChurchIds'    => [ 99 ],
		] );
		$this->assertSame( 403, RestRoutes::handle_get_church_profile( $req )->get_status() );

		// Zone-scoped user without zone 4 is denied.
		self::primeContext( self::EMAIL, [
			'email'          => self::EMAIL,
			'isAdmin'        => false,
			'continentMap'   => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
			'isZoneScoped'   => true,
			'allowedZoneIds' => [ 8 ],
		] );
		$this->assertSame( 403, RestRoutes::handle_get_church_profile( $req )->get_status() );

		// Matching zone-scoped user is allowed.
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_workshops w/i', [] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_implementations i/i', [] );
		self::primeContext( self::EMAIL, [
			'email'          => self::EMAIL,
			'isAdmin'        => false,
			'continentMap'   => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
			'isZoneScoped'   => true,
			'allowedZoneIds' => [ 4 ],
		] );
		$this->assertSame( 200, RestRoutes::handle_get_church_profile( $req )->get_status() );
	}

	public function test_sec4_toggle_pinned_record_enforces_nation_scope(): void {
		$this->stubOptions();
		Functions\stubs( [
			'current_time' => '2026-12-17 12:00:00',
			'wp_kses_post' => static fn ( string $s ) => $s,
		] );
		$this->signIn( 'header', self::EMAIL );

		$this->wpdb->on( 'get_var', '/FROM wp_eemts_workshops r/i', 'Kenya' );

		self::primeContext( self::EMAIL, [
			'email'           => self::EMAIL,
			'name'            => 'Uganda Editor',
			'role'            => 'Field Worker',
			'isAdmin'         => false,
			'canEnterRecords' => true,
			'continentMap'    => [ 'Africa' => [ 'East Africa' => [ 'Uganda' ] ] ],
		] );

		$req = self::request( 'POST', '/eemts/v1/calendar/pin-toggle' );
		$req->set_param( 'code', 'KEN-WS-001' );
		$res = RestRoutes::handle_toggle_pinned_record( $req );
		$this->assertSame( 403, $res->get_status() );

		// User covering Kenya succeeds.
		self::primeContext( self::EMAIL, [
			'email'           => self::EMAIL,
			'name'            => 'Kenya Editor',
			'role'            => 'Field Worker',
			'isAdmin'         => false,
			'canEnterRecords' => true,
			'continentMap'    => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
		] );
		$ok = RestRoutes::handle_toggle_pinned_record( $req );
		$this->assertSame( 200, $ok->get_status() );
		$this->assertTrue( ! empty( $ok->get_data()['pinned'] ) );
	}

	public function test_sec5_push_test_endpoint_is_rate_limited(): void {
		$this->stubTransients();
		$this->signIn( 'header', self::EMAIL );

		$this->assertArrayHasKey( 'push_test', RestRoutes::USER_RATE_LIMITS );
		$rule = RestRoutes::USER_RATE_LIMITS['push_test'];
		$this->assertSame( 'POST', $rule[0] );
		$this->assertSame( 10, $rule[2] );
		$this->assertSame( 60, $rule[3] );

		$req = self::request( 'POST', '/eemts/v1/push/test' );
		for ( $i = 0; $i < 10; $i++ ) {
			$this->assertNull( RestRoutes::enforce_user_rate_limits( null, null, $req ) );
		}
		$limited = RestRoutes::enforce_user_rate_limits( null, null, $req );
		$this->assertInstanceOf( \WP_Error::class, $limited );
		$this->assertSame( 'eemts_rate_limited', $limited->get_error_code() );
		$data = $limited->get_error_data();
		$this->assertIsArray( $data );
		$this->assertSame( 429, $data['status'] ?? 0 );
	}
}
