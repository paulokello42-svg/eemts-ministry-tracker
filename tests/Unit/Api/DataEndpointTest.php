<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use Brain\Monkey\Functions;
use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Tests\TestCase;

/**
 * 6.9.6 (audit P2-7): /data filters by a year window, pages in SQL and reads named columns only.
 */
final class DataEndpointTest extends TestCase {

	private const EMAIL = 'nd@example.org';
	private const TOKEN = 'data-token-1';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubOptions();
		$this->stubTransients();
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', self::TOKEN ) => self::EMAIL ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[ self::EMAIL => [ 'email' => self::EMAIL, 'role' => 'National Director', 'continentMap' => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ] ] ]
		);
	}

	private static function get( array $params = [] ): \WP_REST_Response {
		$r = new \WP_REST_Request( 'GET', '/eemts/v1/data' );
		foreach ( $params as $k => $v ) {
			$r->set_param( $k, $v );
		}
		return RestRoutes::handle_get_data( $r );
	}

	/** @return list<string> */
	private function queries( string $method, string $needle ): array {
		$out = [];
		foreach ( $this->wpdb->calls as $c ) {
			if ( $method === $c['method'] && str_contains( $c['query'], $needle ) ) {
				$out[] = $c['query'];
			}
		}
		return $out;
	}

	public function test_default_window_is_the_last_five_years_and_keeps_open_records(): void {
		$from = ( (int) gmdate( 'Y' ) - 4 ) . '-01-01';
		$res  = self::get();
		$this->assertSame( 200, $res->get_status() );
		$this->assertSame( $from, $res->get_data()['window']['from'] );

		$ws = $this->queries( 'get_results', 'FROM wp_eemts_workshops w' )[0];
		$this->assertStringContainsString( "w.start_date >= '{$from}'", $ws );
		$this->assertStringContainsString( "w.status NOT IN ('Completed', 'Cancelled')", $ws );
		$im = $this->queries( 'get_results', 'FROM wp_eemts_implementations i' )[0];
		$this->assertStringContainsString( "i.grad_date >= '{$from}'", $im );
	}

	public function test_selects_named_columns_never_star_or_unused_json(): void {
		self::get();
		foreach ( array_merge( $this->queries( 'get_results', 'FROM wp_eemts_workshops w' ), $this->queries( 'get_results', 'FROM wp_eemts_implementations i' ) ) as $q ) {
			$this->assertDoesNotMatchRegularExpression( '/\b[wi]\.\*/', $q );
			$this->assertStringNotContainsString( 'trained_church_ids_json', $q );
		}
	}

	public function test_window_all_and_from_year(): void {
		self::get( [ 'window' => 'all' ] );
		$this->assertStringNotContainsString( 'start_date >=', $this->queries( 'get_results', 'FROM wp_eemts_workshops w' )[0] );

		$this->wpdb->calls = [];
		$res = self::get( [ 'from_year' => '2019' ] );
		$this->assertSame( '2019-01-01', $res->get_data()['window']['from'] );
	}

	public function test_a_zero_year_filter_turns_the_window_off(): void {
		Functions\when( 'apply_filters' )->alias( static fn ( $hook, $v ) => 'eemts_data_window_years' === $hook ? 0 : $v );
		$this->assertSame( '', self::get()->get_data()['window']['from'] );
	}

	public function test_paging_happens_in_sql_with_sql_totals(): void {
		$this->wpdb->on( 'get_var', '/SELECT COUNT\(\*\) FROM wp_eemts_workshops/', '730' );
		$res = self::get( [ 'per_page' => 50, 'page' => 3 ] );
		$ws  = $this->queries( 'get_results', 'FROM wp_eemts_workshops w' )[0];
		$this->assertStringContainsString( 'LIMIT 50 OFFSET 100', $ws );
		$this->assertSame( 730, $res->get_data()['pagination']['workshopsTotal'] );
		$this->assertSame( 50, $res->get_data()['pagination']['perPage'] );
	}

	public function test_month_rollups_come_from_sql_and_older_years_are_listed(): void {
		$this->wpdb->on( 'get_results', '/SELECT MONTH\(w\.start_date\)/', [ (object) [ 'm' => '3', 'trained' => '40', 'churches' => '6' ] ] );
		$this->wpdb->on( 'get_results', '/SELECT MONTH\(COALESCE/', [ (object) [ 'm' => '3', 'reached' => '120', 'classes' => '4' ] ] );
		$this->wpdb->on( 'get_col', '/SELECT DISTINCT YEAR/', [ '2019', '2018', '0000', null ] );
		$data = self::get()->get_data();
		$this->assertSame( [ 'trained' => 40, 'churches' => 6, 'reached' => 120, 'classes' => 4 ], $data['serverAggregates']['monthly'][2] );
		$this->assertSame( [ '2019', '2018' ], $data['window']['olderYears'] );
	}

	public function test_rows_map_to_the_client_shape_with_story_counts(): void {
		$this->wpdb->on(
			'get_results',
			'/SELECT w\.code, /',
			[ (object) [ 'code' => 'WS-1', 'program_id' => 2, 'zone_id' => 0, 'church_id' => 0, 'start_date' => '2026-03-01', 'end_date' => '2026-03-03', 'host' => 'H', 'location' => 'L', 'churches' => 3, 'participants_count' => 20, 'language' => 'English', 'status' => 'Completed', 'tb_used' => 1, 'ab_used' => 2, 'ab_impl' => 0, 'cancel_reason' => null, 'custom_data_json' => '{"approval_status":"Approved"}', 'comms_archived' => 0, 'created_by_email' => 'A@x.org', 'nation_name' => 'Kenya', 'zone_name' => '', 'program_name' => 'XP', 'program_prefix' => 'XP', 'program_category' => 'adult' ] ]
		);
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_stories/', [ (object) [ 'record_type' => 'workshop', 'record_code' => 'WS-1', 'cnt' => 2 ] ] );
		$row = self::get()->get_data()['workshops'][0];
		$this->assertSame( 'WS-1', $row['code'] );
		$this->assertSame( 'Approved', $row['approvalStatus'] );
		$this->assertSame( 2, $row['storyCount'] );
		$this->assertSame( 'a@x.org', $row['createdByEmail'] );
		$this->assertStringContainsString( "record_code IN ('WS-1')", $this->queries( 'get_results', 'FROM wp_eemts_stories' )[0] );
	}

	public function test_handle_get_data_sets_etag_cache_control_and_returns_304_on_if_none_match(): void {
		$this->options['eemts_data_version'] = '42';
		$first                               = self::get();
		$this->assertSame( 200, $first->get_status() );
		$headers = $first->get_headers();
		$this->assertArrayHasKey( 'ETag', $headers );
		$this->assertSame( 'private, max-age=30, must-revalidate', $headers['Cache-Control'] ?? '' );
		$this->assertSame( '42', $first->get_data()['dataVersion'] ?? '' );

		$this->wpdb->calls = [];
		$req304            = new \WP_REST_Request( 'GET', '/eemts/v1/data' );
		$req304->set_header( 'If-None-Match', (string) $headers['ETag'] );
		$res304 = RestRoutes::handle_get_data( $req304 );
		$this->assertSame( 304, $res304->get_status() );
		$this->assertNull( $res304->get_data() );
		$this->assertSame( (string) $headers['ETag'], $res304->get_headers()['ETag'] ?? '' );
		$this->assertSame( 'private, max-age=30, must-revalidate', $res304->get_headers()['Cache-Control'] ?? '' );
		$this->assertSame( [], $this->wpdb->calls );

		$reqWeak = new \WP_REST_Request( 'GET', '/eemts/v1/data' );
		$reqWeak->set_header( 'If-None-Match', '"stale-tag", W/' . (string) $headers['ETag'] );
		$resWeak = RestRoutes::handle_get_data( $reqWeak );
		$this->assertSame( 304, $resWeak->get_status() );
		$this->assertSame( [], $this->wpdb->calls );
	}

	public function test_handle_get_data_uses_transient_cache_and_invalidates_on_bump_data_version(): void {
		$this->options['eemts_data_version'] = '10';
		$this->wpdb->on(
			'get_results',
			'/SELECT w\.code, /',
			[ (object) [ 'code' => 'WS-CACHE', 'program_id' => 1, 'zone_id' => 0, 'church_id' => 0, 'start_date' => '2026-04-01', 'end_date' => '2026-04-02', 'host' => 'H', 'location' => 'L', 'churches' => 1, 'participants_count' => 10, 'language' => 'English', 'status' => 'Scheduled', 'tb_used' => 0, 'ab_used' => 0, 'ab_impl' => 0, 'cancel_reason' => null, 'custom_data_json' => '', 'comms_archived' => 0, 'created_by_email' => 'a@x.org', 'nation_name' => 'Kenya', 'zone_name' => '', 'program_name' => 'XP', 'program_prefix' => 'XP', 'program_category' => 'adult' ] ]
		);

		$first = self::get();
		$this->assertSame( 200, $first->get_status() );
		$this->assertNotEmpty( $this->wpdb->calls );
		$this->assertNotEmpty( $this->transients );
		$etag_v1 = (string) $first->get_headers()['ETag'];

		// Second request without If-None-Match hits transient cache with zero DB queries.
		$this->wpdb->calls = [];
		$second            = self::get();
		$this->assertSame( 200, $second->get_status() );
		$this->assertSame( [], $this->wpdb->calls );
		$this->assertSame( 'WS-CACHE', $second->get_data()['workshops'][0]['code'] );
		$this->assertSame( $etag_v1, $second->get_headers()['ETag'] ?? '' );

		// Bumping data version invalidates both ETag and transient cache.
		RestRoutes::bump_data_version();
		$reqAfterBump = new \WP_REST_Request( 'GET', '/eemts/v1/data' );
		$reqAfterBump->set_header( 'If-None-Match', $etag_v1 );
		$third = RestRoutes::handle_get_data( $reqAfterBump );
		$this->assertSame( 200, $third->get_status() );
		$this->assertNotSame( $etag_v1, $third->get_headers()['ETag'] ?? '' );
		$this->assertNotEmpty( $this->wpdb->calls );
	}
}
