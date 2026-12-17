<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use Brain\Monkey\Functions;
use EEMTS\Api\Controllers\AdminApiController;
use EEMTS\Api\Controllers\StoryExportController;
use EEMTS\Api\RestRoutes;
use EEMTS\Api\StoryExportKeyManager;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Jobs\BackgroundJobRunner;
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

	// ---- Wave G Security & Background Jobs (SEC-6) -----------------------------------------------

	public function test_sec6_enqueue_export_job_enforces_scope_fail_closed_and_rate_limit(): void {
		$this->stubOptions();
		$this->stubTransients();
		Functions\when( 'wp_schedule_single_event' )->justReturn( true );
		$this->signIn( 'header', self::EMAIL );

		// 1. Fail-closed when non-admin/non-global user has empty allowed nations.
		self::primeContext( self::EMAIL, [
			'email'        => self::EMAIL,
			'isAdmin'      => false,
			'isGlobal'     => false,
			'continentMap' => [],
		] );
		$reqEmpty = self::request( 'POST', '/eemts/v1/v2/jobs/export' );
		$reqEmpty->set_param( 'entity', 'workshops' );
		$resEmpty = AdminApiController::handle_enqueue_export_job( $reqEmpty );
		$this->assertSame( 403, $resEmpty->get_status() );
		$this->assertNoDatabaseWrites( 'Empty allowed nations must fail closed without inserting a job' );

		// 2. Scoped nation + zone subscope captured in persisted params_json and returns HTTP 202.
		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations WHERE name IN/i', [ 7 ] );
		$this->wpdb->on( 'get_var', '/SELECT COUNT\(r\.id\) FROM wp_eemts_workshops/i', 42 );
		$insertedJob = null;
		$this->wpdb->on(
			'insert',
			'/^wp_eemts_background_jobs$/',
			static function ( string $table, array $args ) use ( &$insertedJob ): int {
				$insertedJob = $args[0];
				return 1;
			}
		);

		self::primeContext( self::EMAIL, [
			'email'          => self::EMAIL,
			'isAdmin'        => false,
			'isGlobal'       => false,
			'continentMap'   => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
			'isZoneScoped'   => true,
			'allowedZoneIds' => [ 14, 15 ],
		] );
		$reqScoped = self::request( 'POST', '/eemts/v1/v2/jobs/export' );
		$reqScoped->set_param( 'entity', 'workshops' );
		$reqScoped->set_param( 'year', '2026' );
		$resScoped = AdminApiController::handle_enqueue_export_job( $reqScoped );
		$this->assertSame( 202, $resScoped->get_status() );
		$data = $resScoped->get_data();
		$this->assertTrue( ! empty( $data['success'] ) );
		$this->assertSame( 'Kenya', $data['job']['nationScope'] ?? '' );

		$this->assertIsArray( $insertedJob );
		$persistedParams = json_decode( (string) $insertedJob['params_json'], true );
		$this->assertSame( [ 7 ], $persistedParams['nationIds'] ?? [] );
		$this->assertTrue( ! empty( $persistedParams['isZoneScoped'] ) );
		$this->assertSame( [ 14, 15 ], $persistedParams['allowedZoneIds'] ?? [] );

		// 3. Rate limit rule `jobs_export`: 10 / 300s -> 429 on 11th request.
		$this->assertArrayHasKey( 'jobs_export', RestRoutes::USER_RATE_LIMITS );
		$rule = RestRoutes::USER_RATE_LIMITS['jobs_export'];
		$this->assertSame( 'POST', $rule[0] );
		$this->assertSame( 10, $rule[2] );
		$this->assertSame( 300, $rule[3] );

		$rlReq = self::request( 'POST', '/eemts/v1/v2/jobs/export' );
		for ( $i = 0; $i < 10; $i++ ) {
			$this->assertNull( RestRoutes::enforce_user_rate_limits( null, null, $rlReq ) );
		}
		$limited = RestRoutes::enforce_user_rate_limits( null, null, $rlReq );
		$this->assertInstanceOf( \WP_Error::class, $limited );
		$this->assertSame( 'eemts_rate_limited', $limited->get_error_code() );
		$this->assertSame( 429, $limited->get_error_data()['status'] ?? 0 );
	}

	public function test_sec6_rebuild_rollups_job_requires_admin_and_is_rate_limited(): void {
		$this->stubOptions();
		$this->stubTransients();
		Functions\when( 'wp_schedule_single_event' )->justReturn( true );
		Functions\when( 'current_time' )->justReturn( '2026-12-17 12:00:00' );
		Functions\when( 'wp_kses_post' )->returnArg();
		$this->signIn( 'header', self::EMAIL );

		// 1. Non-admin gets 403 from both permission callback and handler.
		self::primeContext( self::EMAIL, [
			'email'   => self::EMAIL,
			'isAdmin' => false,
		] );
		$req = self::request( 'POST', '/eemts/v1/admin/jobs/rebuild-rollups' );
		$this->assertFalse( RestRoutes::require_portal_admin( $req ) );
		$resDenied = AdminApiController::handle_enqueue_rebuild_rollups_job( $req );
		$this->assertSame( 403, $resDenied->get_status() );
		$this->assertNoDatabaseWrites();

		// 2. Admin receives HTTP 202.
		$this->wpdb->on( 'get_results', '/SELECT DISTINCT nation_id/i', [ [ 'nation_id' => 1, 'yr' => 2026 ] ] );
		self::primeContext( self::EMAIL, [
			'email'   => self::EMAIL,
			'name'    => 'Admin User',
			'role'    => 'System Administrator',
			'isAdmin' => true,
		] );
		$resOk = AdminApiController::handle_enqueue_rebuild_rollups_job( $req );
		$this->assertSame( 202, $resOk->get_status() );
		$this->assertSame( 'rebuild_rollups', $resOk->get_data()['job']['jobType'] ?? '' );

		// 3. Rate limit rule `jobs_rebuild_rollups`: 5 / 300s -> 429 on 6th request.
		$this->assertArrayHasKey( 'jobs_rebuild_rollups', RestRoutes::USER_RATE_LIMITS );
		$rule = RestRoutes::USER_RATE_LIMITS['jobs_rebuild_rollups'];
		$this->assertSame( 'POST', $rule[0] );
		$this->assertSame( 5, $rule[2] );
		$this->assertSame( 300, $rule[3] );

		for ( $i = 0; $i < 5; $i++ ) {
			$this->assertNull( RestRoutes::enforce_user_rate_limits( null, null, $req ) );
		}
		$limited = RestRoutes::enforce_user_rate_limits( null, null, $req );
		$this->assertInstanceOf( \WP_Error::class, $limited );
		$this->assertSame( 'eemts_rate_limited', $limited->get_error_code() );
		$this->assertSame( 429, $limited->get_error_data()['status'] ?? 0 );
	}

	public function test_sec6_job_endpoints_enforce_uuid_idor_ownership_expiry_containment_and_streaming(): void {
		$this->stubOptions();
		$this->signIn( 'header', 'userb@example.org' );

		$tempBase  = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'eemts-sec6-' . bin2hex( random_bytes( 5 ) );
		$exportDir = $tempBase . DIRECTORY_SEPARATOR . 'eemts-exports';
		mkdir( $exportDir, 0777, true );
		Functions\when( 'wp_upload_dir' )->justReturn( [ 'basedir' => $tempBase ] );

		try {
			$jobUuid    = BackgroundJobRunner::generate_uuid_v4();
			$csvFile    = $exportDir . DIRECTORY_SEPARATOR . 'eemts-workshops-' . $jobUuid . '.csv';
			$csvPayload = "\xEF\xBB\xBFCode,Host\nKEN-WS-1,\"'=CMD()\"\n";
			file_put_contents( $csvFile, $csvPayload );

			$jobRow = [
				'id'               => $jobUuid,
				'job_type'         => 'export_csv',
				'status'           => 'done',
				'created_by_email' => 'usera@example.org',
				'nation_scope'     => 'Kenya',
				'params_json'      => '{"entity":"workshops"}',
				'cursor_id'        => 1,
				'processed_rows'   => 1,
				'total_rows'       => 1,
				'artifact_path'    => $csvFile,
				'error_message'    => '',
				'created_at'       => '2026-12-17 10:00:00',
				'updated_at'       => '2026-12-17 10:01:00',
				'expires_at'       => gmdate( 'Y-m-d H:i:s', time() + 3600 ),
			];
			$this->wpdb->on(
				'get_row',
				'/FROM wp_eemts_background_jobs WHERE id =/i',
				static function () use ( &$jobRow ): array {
					return $jobRow;
				}
			);

			self::primeContext( 'userb@example.org', [
				'email'   => 'userb@example.org',
				'isAdmin' => false,
			] );

			// 1. Invalid UUID -> 400 across get / cancel / download.
			foreach ( [ 'not-a-uuid', '550e8400-e29b-11d4-a716-446655440000', '../secret' ] as $badId ) {
				$rGet = self::request( 'GET', '/eemts/v1/v2/jobs/' . $badId );
				$rGet->set_param( 'uuid', $badId );
				$this->assertSame( 400, AdminApiController::handle_get_job( $rGet )->get_status() );

				$rCan = self::request( 'POST', '/eemts/v1/v2/jobs/' . $badId . '/cancel' );
				$rCan->set_param( 'uuid', $badId );
				$this->assertSame( 400, AdminApiController::handle_cancel_job( $rCan )->get_status() );

				$rDl = self::request( 'GET', '/eemts/v1/v2/jobs/' . $badId . '/download' );
				$rDl->set_param( 'uuid', $badId );
				$this->assertSame( 400, AdminApiController::handle_download_job( $rDl )->get_status() );
			}

			// 2. Non-owner non-admin email (IDOR check userB -> userA's job) -> 403 on get / cancel / download.
			$reqGet = self::request( 'GET', '/eemts/v1/v2/jobs/' . $jobUuid );
			$reqGet->set_param( 'uuid', $jobUuid );
			$this->assertSame( 403, AdminApiController::handle_get_job( $reqGet )->get_status() );

			$reqCancel = self::request( 'POST', '/eemts/v1/v2/jobs/' . $jobUuid . '/cancel' );
			$reqCancel->set_param( 'uuid', $jobUuid );
			$this->assertSame( 403, AdminApiController::handle_cancel_job( $reqCancel )->get_status() );

			$reqDl = self::request( 'GET', '/eemts/v1/v2/jobs/' . $jobUuid . '/download' );
			$reqDl->set_param( 'uuid', $jobUuid );
			$this->assertSame( 403, AdminApiController::handle_download_job( $reqDl )->get_status() );

			// 3. Admin can inspect and download userA's job with strict SEC-6 headers.
			self::primeContext( 'userb@example.org', [
				'email'   => 'userb@example.org',
				'isAdmin' => true,
			] );
			$this->assertSame( 200, AdminApiController::handle_get_job( $reqGet )->get_status() );

			$dlOk    = AdminApiController::handle_download_job( $reqDl );
			$headers = $dlOk->get_headers();
			$this->assertSame( 200, $dlOk->get_status() );
			$this->assertSame( 'text/csv; charset=utf-8', $headers['Content-Type'] ?? '' );
			$this->assertStringContainsString( 'attachment; filename="eemts-export-workshops-', (string) ( $headers['Content-Disposition'] ?? '' ) );
			$this->assertSame( 'nosniff', $headers['X-Content-Type-Options'] ?? '' );
			$this->assertSame( 'no-store', $headers['Cache-Control'] ?? '' );

			// Verify stream_csv_file() streams exact file contents in chunks cleanly.
			ob_start();
			$streamed = AdminApiController::stream_csv_file( $csvFile, 'eemts-export-workshops-2026-12-17.csv' );
			$output   = (string) ob_get_clean();
			$this->assertTrue( $streamed );
			$this->assertSame( $csvPayload, $output );

			// 4. realpath() containment blocks files outside uploads/eemts-exports/.
			$outsideFile = $tempBase . DIRECTORY_SEPARATOR . 'outside.csv';
			file_put_contents( $outsideFile, "secret\n" );
			$jobRow['artifact_path'] = $outsideFile;
			$this->assertSame( 404, AdminApiController::handle_download_job( $reqDl )->get_status() );
			$jobRow['artifact_path'] = $csvFile;

			// 5. Expired job returns 410 Gone.
			$jobRow['expires_at'] = gmdate( 'Y-m-d H:i:s', time() - 60 );
			$this->assertSame( 410, AdminApiController::handle_download_job( $reqDl )->get_status() );
			$jobRow['expires_at'] = gmdate( 'Y-m-d H:i:s', time() + 3600 );

			// 6. Non-done job returns 409 Conflict on download, and succeeds on cancel.
			$jobRow['status'] = 'running';
			$this->assertSame( 409, AdminApiController::handle_download_job( $reqDl )->get_status() );
			$this->assertSame( 200, AdminApiController::handle_cancel_job( $reqCancel )->get_status() );
		} finally {
			$it = new \RecursiveIteratorIterator(
				new \RecursiveDirectoryIterator( $tempBase, \FilesystemIterator::SKIP_DOTS ),
				\RecursiveIteratorIterator::CHILD_FIRST
			);
			foreach ( $it as $f ) {
				$f->isDir() ? @rmdir( $f->getPathname() ) : @unlink( $f->getPathname() );
			}
			@rmdir( $tempBase );
		}
	}

	// ---- v6.14.0 R2 & R4: RestRoutes integration -------------------------------------------------

	public function test_r4_stories_export_route_is_registered_and_passes_pre_dispatch_gates(): void {
		$this->stubOptions();
		$this->stubTransients();
		Functions\stubs(
			[
				'current_time' => '2026-12-17 12:00:00',
				'wp_kses_post' => static fn ( $s ): string => (string) $s,
				'apply_filters'=> static fn ( string $hook, $value ) => $value,
			]
		);

		$registered = [];
		Functions\when( 'register_rest_route' )->alias(
			static function ( string $namespace, string $route, array $args ) use ( &$registered ): void {
				$registered[ $namespace . $route ] = $args;
			}
		);

		RestRoutes::register_routes();

		$this->assertArrayHasKey( 'eemts/v1/stories/export', $registered );
		$routeArgs = $registered['eemts/v1/stories/export'];
		$this->assertSame( 'GET', $routeArgs['methods'] ?? null );
		$this->assertSame( '__return_true', $routeArgs['permission_callback'] ?? null );
		$this->assertIsCallable( $routeArgs['callback'] ?? null );

		// External API-key request without a WP/EEMTS session cookie passes every rest_pre_dispatch hook.
		$created = StoryExportKeyManager::create_key( 'External Sync', 'admin@example.org' );

		$bearerReq = self::request( 'GET', '/eemts/v1/stories/export' );
		$bearerReq->set_header( 'Authorization', 'Bearer ' . $created['key'] );
		$this->assertNull( RestRoutes::unpack_multipart_payload( null, null, $bearerReq ) );
		$this->assertNull( RestRoutes::enforce_csrf( null, null, $bearerReq ) );
		$this->assertNull( RestRoutes::enforce_mfa_enrolment( null, null, $bearerReq ) );
		$this->assertNull( RestRoutes::enforce_user_rate_limits( null, null, $bearerReq ) );

		$xKeyReq = self::request( 'GET', '/eemts/v1/stories/export' );
		$xKeyReq->set_header( 'X-EEMTS-API-Key', $created['key'] );
		$this->assertNull( RestRoutes::enforce_csrf( null, null, $xKeyReq ) );
		$this->assertNull( RestRoutes::enforce_mfa_enrolment( null, null, $xKeyReq ) );
		$this->assertNull( RestRoutes::enforce_user_rate_limits( null, null, $xKeyReq ) );

		// Even if a browser has a stale mfa_pending cookie alongside an API key, /stories/export is not blocked.
		$this->wpdb->on(
			'get_row',
			'/FROM wp_eemts_sessions WHERE token_hash = \'' . hash( 'sha256', self::TOKEN ) . '\'/',
			[ 'email' => self::EMAIL, 'issued_at' => time() - 100, 'last_active' => time() - 5, 'expires_at' => time() + 600, 'mfa_pending' => 1 ]
		);
		$_COOKIE['eemts_auth_token'] = self::TOKEN;
		$this->assertNull( RestRoutes::enforce_mfa_enrolment( null, null, $bearerReq ) );
		unset( $_COOKIE['eemts_auth_token'] );
		self::resetPluginStaticState();

		// Route callback dispatches cleanly to StoryExportController::handle_export.
		Functions\when( 'wp_generate_uuid4' )->justReturn( '11111111-2222-4333-8444-555555555555' );
		$unauthRes = ( $routeArgs['callback'] )( self::request( 'GET', '/eemts/v1/stories/export' ) );
		$this->assertInstanceOf( \WP_REST_Response::class, $unauthRes );
		$this->assertSame( 401, $unauthRes->get_status() );

		$okRes = ( $routeArgs['callback'] )( $bearerReq );
		$this->assertInstanceOf( \WP_REST_Response::class, $okRes );
		$this->assertSame( 200, $okRes->get_status() );
		$this->assertTrue( ! empty( $okRes->get_data()['success'] ) );
	}

	public function test_r2_story_word_minimum_defaults_to_60_on_save_endpoints(): void {
		$this->stubOptions();
		$this->stubTransients();
		Functions\stubs(
			[
				'current_time'            => '2026-12-17 12:00:00',
				'wp_kses_post'            => static fn ( $s ): string => (string) $s,
				'sanitize_textarea_field' => static fn ( $s ): string => trim( strip_tags( (string) $s ) ),
				'wp_check_filetype'       => static fn ( string $f ): array => [ 'ext' => (string) pathinfo( $f, PATHINFO_EXTENSION ), 'type' => 'image/png' ],
			]
		);
		$this->signIn( 'header', self::EMAIL );
		self::primeContext(
			self::EMAIL,
			[
				'email'           => self::EMAIL,
				'name'            => 'Kenya Editor',
				'role'            => 'National Director',
				'isAdmin'         => false,
				'canEnterRecords' => true,
				'editableNations' => [ 'Kenya' ],
				'ndNations'       => [ 'Kenya' ],
				'continentMap'    => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
			]
		);

		$this->wpdb->on( 'get_row', '/FROM wp_eemts_nations WHERE name =/i', (object) [ 'id' => 1, 'name' => 'Kenya' ] );
		$this->wpdb->on(
			'get_row',
			'/FROM wp_eemts_programs/i',
			(object) [
				'id'                      => 1,
				'code_prefix'             => 'CEE',
				'name'                    => 'Classic EE',
				'category'                => 'adult',
				'data_collection_config'  => '{}',
				'story_collection_config' => '{}', // Deliberately omit min_words to test ?? 60 fallback.
			]
		);
		$this->wpdb->on(
			'get_row',
			'/FROM wp_eemts_workshops p/i',
			(object) [
				'id'                      => 10,
				'program_id'              => 1,
				'nation_id'               => 1,
				'zone_id'                 => 0,
				'church_id'               => 0,
				'host_name'               => 'Grace Church',
				'location'                => 'Nairobi',
				'created_by_email'        => self::EMAIL,
				'nation_name'             => 'Kenya',
				'program_name'            => 'Classic EE',
				'story_collection_config' => '{}',
			]
		);

		$png1x1   = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
		$words59  = implode( ' ', array_fill( 0, 59, 'story' ) );
		$words60  = implode( ' ', array_fill( 0, 60, 'story' ) );

		// 1. handle_save_workshop rejects 59 words with 400 and accepts 60 words past the story gate.
		$wsReq = self::request( 'POST', '/eemts/v1/workshops' );
		$wsReq->set_param( 'mode', 'edit' );
		$wsReq->set_param( 'code', 'KEN-WS-NOTFOUND' );
		$wsReq->set_param( 'nation', 'Kenya' );
		$wsReq->set_param( 'programId', 1 );
		$wsReq->set_param( 'status', 'Completed' );
		$wsReq->set_param( 'host', 'Grace Church' );
		$wsReq->set_param( 'location', 'Nairobi' );
		$wsReq->set_param(
			'stories',
			[
				[
					'caption'        => $words59,
					'consent_status' => 'yes',
					'files'          => [ [ 'name' => 'photo.png', 'base64' => $png1x1 ] ],
				],
			]
		);
		$ws59 = RestRoutes::handle_save_workshop( $wsReq );
		$this->assertSame( 400, $ws59->get_status() );
		$this->assertStringContainsString( 'at least 60 words', (string) ( $ws59->get_data()['error'] ?? '' ) );

		$wsReq->set_param(
			'stories',
			[
				[
					'caption'        => $words60,
					'consent_status' => 'yes',
					'files'          => [ [ 'name' => 'photo.png', 'base64' => $png1x1 ] ],
				],
			]
		);
		$ws60 = RestRoutes::handle_save_workshop( $wsReq );
		$this->assertSame( 404, $ws60->get_status() );
		$this->assertSame( 'Workshop not found.', (string) ( $ws60->get_data()['error'] ?? '' ) );

		// 2. handle_save_implementation rejects 59 words with 400 and accepts 60 words past the story gate.
		$imReq = self::request( 'POST', '/eemts/v1/implementations' );
		$imReq->set_param( 'mode', 'edit' );
		$imReq->set_param( 'code', 'KEN-IM-NOTFOUND' );
		$imReq->set_param( 'nation', 'Kenya' );
		$imReq->set_param( 'programId', 1 );
		$imReq->set_param( 'status', 'Graduated' );
		$imReq->set_param( 'continuing', 'No' );
		$imReq->set_param( 'church', 'Grace Church' );
		$imReq->set_param( 'location', 'Nairobi' );
		$imReq->set_param(
			'stories',
			[
				[
					'caption'        => $words59,
					'consent_status' => 'yes',
					'files'          => [ [ 'name' => 'photo.png', 'base64' => $png1x1 ] ],
				],
			]
		);
		$im59 = RestRoutes::handle_save_implementation( $imReq );
		$this->assertSame( 400, $im59->get_status() );
		$this->assertStringContainsString( 'at least 60 words', (string) ( $im59->get_data()['error'] ?? '' ) );

		$imReq->set_param(
			'stories',
			[
				[
					'caption'        => $words60,
					'consent_status' => 'yes',
					'files'          => [ [ 'name' => 'photo.png', 'base64' => $png1x1 ] ],
				],
			]
		);
		$im60 = RestRoutes::handle_save_implementation( $imReq );
		$this->assertSame( 404, $im60->get_status() );
		$this->assertSame( 'Implementation not found.', (string) ( $im60->get_data()['error'] ?? '' ) );

		// 3. handle_save_stories rejects 59 words and accepts 60 words past the word-count check.
		$stReq = self::request( 'POST', '/eemts/v1/stories/workshop/KEN-WS-001' );
		$stReq->set_param( 'type', 'workshop' );
		$stReq->set_param( 'code', 'KEN-WS-001' );
		$stReq->set_param(
			'stories',
			[
				[
					'caption'        => $words59,
					'consent_status' => 'yes',
					'files'          => [],
				],
			]
		);
		$st59 = RestRoutes::handle_save_stories( $stReq );
		$this->assertSame( 400, $st59->get_status() );
		$this->assertSame( 'Written story must contain at least 60 words.', (string) ( $st59->get_data()['error'] ?? '' ) );

		$stReq->set_param(
			'stories',
			[
				[
					'caption'        => $words60,
					'consent_status' => 'yes',
					'files'          => [],
				],
			]
		);
		$st60 = RestRoutes::handle_save_stories( $stReq );
		$this->assertSame( 400, $st60->get_status() );
		$this->assertSame( 'Please upload at least one photo for this story.', (string) ( $st60->get_data()['error'] ?? '' ) );
	}
}
