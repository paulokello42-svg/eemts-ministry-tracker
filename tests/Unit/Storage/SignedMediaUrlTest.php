<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Storage;

use Brain\Monkey\Functions;
use EEMTS\Api\RestRoutes;
use EEMTS\Auth\SessionManager;
use EEMTS\Storage\LocalMediaStore;
use EEMTS\Tests\TestCase;

/**
 * Story media URLs for <img>/<video>: they cannot send the session header, so on hosts that strip the
 * session cookie they carry a signature bound to the media id, an expiry and the viewer's live session.
 */
final class SignedMediaUrlTest extends TestCase {

	private const TOKEN = 'viewer-session-token';
	private const EMAIL = 'viewer@example.org';

	private string $tokenHash;

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->tokenHash = hash( 'sha256', self::TOKEN );

		Functions\stubs(
			[
				'wp_upload_dir'     => [ 'basedir' => '/srv/wp/wp-content/uploads', 'baseurl' => 'https://portal.example.org/wp-content/uploads' ],
				'wp_normalize_path' => static fn ( $p ) => str_replace( '\\', '/', (string) $p ),
				'trailingslashit'   => static fn ( $p ) => rtrim( (string) $p, '/\\' ) . '/',
				'rest_url'          => static fn ( $path = '' ) => 'https://portal.example.org/wp-json/' . ltrim( (string) $path, '/' ),
				'add_query_arg'     => static fn ( array $args, string $url ) => $url . ( false === strpos( $url, '?' ) ? '?' : '&' ) . http_build_query( $args ),
			]
		);
		// The viewer's session row is live.
		$this->wpdb->on(
			'get_row',
			'/eemts_sessions WHERE token_hash = \'' . $this->tokenHash . '\'/',
			[ 'email' => self::EMAIL, 'issued_at' => time() - 60, 'last_active' => time() - 5, 'expires_at' => time() + 600 ]
		);
	}

	private static function row( int $id = 12 ): array {
		return [ 'id' => $id, 'local_path' => '/srv/wp/wp-content/uploads/eemts-stories/Kenya/KEN-WS-001/Story 01/a.jpg', 'local_url' => 'https://portal.example.org/wp-content/uploads/eemts-stories/Kenya/a.jpg' ];
	}

	/** @return array{0: string, 1: array<string, string>} */
	private static function parse( string $url ): array {
		$parts = parse_url( $url );
		parse_str( $parts['query'] ?? '', $q );
		return [ $parts['path'], $q ];
	}

	public function test_signed_in_viewer_gets_a_signed_protected_url_never_the_raw_upload_url(): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		[ $path, $q ] = self::parse( LocalMediaStore::client_url( self::row() ) );

		$this->assertSame( '/wp-json/eemts/v1/media/12', $path );
		$this->assertSame( [ 'exp', 'sh', 'sig' ], array_keys( $q ) );
		$this->assertSame( $this->tokenHash, $q['sh'] );
		$this->assertGreaterThan( time() + 6 * 3600 - 1, (int) $q['exp'] );
		$this->assertStringNotContainsString( self::TOKEN, LocalMediaStore::client_url( self::row() ), 'The raw session token never appears in a URL.' );
	}

	public function test_url_is_unsigned_without_a_session(): void {
		$this->assertSame( 'https://portal.example.org/wp-json/eemts/v1/media/12', LocalMediaStore::client_url( self::row() ) );
	}

	public function test_files_outside_the_protected_folder_keep_their_url(): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		$row = [ 'id' => 5, 'local_path' => '/elsewhere/a.jpg', 'local_url' => 'https://cdn.example.org/a.jpg' ];
		$this->assertSame( 'https://cdn.example.org/a.jpg', LocalMediaStore::client_url( $row ) );
	}

	public function test_valid_signature_identifies_the_viewer(): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		$q = LocalMediaStore::signed_media_query( 12 );
		unset( $_SERVER['HTTP_X_EEMTS_SESSION'] );
		self::resetPluginStaticState();

		$this->assertSame( self::EMAIL, LocalMediaStore::verify_signed_media( 12, (string) $q['exp'], $q['sh'], $q['sig'] ) );
	}

	public function test_signature_cannot_be_reused_for_other_media_or_altered(): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		$q = LocalMediaStore::signed_media_query( 12 );

		$this->assertSame( '', LocalMediaStore::verify_signed_media( 13, $q['exp'], $q['sh'], $q['sig'] ), 'Other media id.' );
		$this->assertSame( '', LocalMediaStore::verify_signed_media( 12, $q['exp'] + 3600, $q['sh'], $q['sig'] ), 'Extended expiry.' );
		$this->assertSame( '', LocalMediaStore::verify_signed_media( 12, $q['exp'], hash( 'sha256', 'other' ), $q['sig'] ), 'Other session.' );
		$this->assertSame( '', LocalMediaStore::verify_signed_media( 12, $q['exp'], $q['sh'], str_repeat( '0', 64 ) ), 'Forged signature.' );
		$this->assertSame( '', LocalMediaStore::verify_signed_media( 12, null, null, null ), 'Missing parameters.' );
		$this->assertSame( '', LocalMediaStore::verify_signed_media( 12, [ 'x' ], [ 'y' ], [ 'z' ] ), 'Array parameters.' );
	}

	public function test_expired_signature_is_rejected(): void {
		$exp = time() - 1;
		$sig = hash_hmac( 'sha256', 'media|12|' . $exp . '|' . $this->tokenHash, 'eemts-unit-test-salt|auth' );
		$this->assertSame( '', LocalMediaStore::verify_signed_media( 12, $exp, $this->tokenHash, $sig ) );
	}

	public function test_far_future_expiry_is_rejected_even_if_correctly_signed(): void {
		$exp = time() + 30 * 86400;
		$sig = hash_hmac( 'sha256', 'media|12|' . $exp . '|' . $this->tokenHash, 'eemts-unit-test-salt|auth' );
		$this->assertSame( '', LocalMediaStore::verify_signed_media( 12, $exp, $this->tokenHash, $sig ) );
	}

	public function test_signed_url_stops_working_when_the_session_ends(): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		$q = LocalMediaStore::signed_media_query( 12 );

		$this->wpdb->on( 'get_row', '/eemts_sessions/', null ); // signed out / revoked
		$this->assertSame( '', LocalMediaStore::verify_signed_media( 12, $q['exp'], $q['sh'], $q['sig'] ) );
	}

	public function test_media_route_accepts_signed_request_without_cookie_and_rejects_unsigned(): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		$q = LocalMediaStore::signed_media_query( 12 );
		unset( $_SERVER['HTTP_X_EEMTS_SESSION'] );
		self::resetPluginStaticState();

		$unsigned = new \WP_REST_Request( 'GET', '/eemts/v1/media/12' );
		$unsigned->set_param( 'id', '12' );
		$this->assertFalse( RestRoutes::require_media_access( $unsigned ) );

		$signed = new \WP_REST_Request( 'GET', '/eemts/v1/media/12' );
		foreach ( [ 'id' => '12', 'exp' => (string) $q['exp'], 'sh' => $q['sh'], 'sig' => $q['sig'] ] as $k => $v ) {
			$signed->set_param( $k, $v );
		}
		$this->assertTrue( RestRoutes::require_media_access( $signed ) );

		$signed->set_param( 'id', '99' );
		$this->assertFalse( RestRoutes::require_media_access( $signed ), 'Signature for media 12 does not open media 99.' );
	}

	public function test_media_route_still_accepts_a_normal_session(): void {
		$_COOKIE['eemts_auth_token'] = self::TOKEN;
		$req = new \WP_REST_Request( 'GET', '/eemts/v1/media/12' );
		$req->set_param( 'id', '12' );
		$this->assertTrue( RestRoutes::require_media_access( $req ) );
	}

	public function test_token_source_reports_how_the_session_arrived(): void {
		$this->assertSame( '', SessionManager::current_token_source() );
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		$this->assertSame( 'header', SessionManager::current_token_source() );
		$_COOKIE['eemts_auth_token'] = self::TOKEN;
		$this->assertSame( 'cookie', SessionManager::current_token_source() );
	}
}
