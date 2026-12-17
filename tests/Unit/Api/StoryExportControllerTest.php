<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use Brain\Monkey\Functions;
use EEMTS\Api\Controllers\StoryExportController;
use EEMTS\Api\StoryExportKeyManager;
use EEMTS\Tests\TestCase;

final class StoryExportControllerTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubTransients();
		$this->stubOptions();
		Functions\stubs(
			[
				'current_time' => '2026-12-17 12:00:00',
				'wp_kses_post' => static fn ( $s ): string => (string) $s,
				'apply_filters'=> static fn ( string $hook, $value ) => $value,
			]
		);
	}

	private function makeAuthRequest( string $key, array $params = [], bool $via_x_header = false ): \WP_REST_Request {
		$req = new \WP_REST_Request( 'GET', '/eemts/v1/stories/export' );
		if ( $via_x_header ) {
			$req->set_header( 'X-EEMTS-API-Key', $key );
		} else {
			$req->set_header( 'Authorization', 'Bearer ' . $key );
		}
		foreach ( $params as $k => $v ) {
			$req->set_param( $k, $v );
		}
		return $req;
	}

	public function test_authentication_failures_query_key_rejection_and_rate_limits(): void {
		// 1. Missing key -> 401 + security headers + caution/audit log.
		$missing = StoryExportController::handle_export( new \WP_REST_Request( 'GET', '/eemts/v1/stories/export' ) );
		$this->assertSame( 401, $missing->get_status() );
		$this->assertSame( 'no-store', $missing->get_headers()['Cache-Control'] ?? '' );
		$this->assertSame( 'nosniff', $missing->get_headers()['X-Content-Type-Options'] ?? '' );

		$sys_cautions = array_values(
			array_filter(
				$this->wpdb->calls,
				static fn ( array $c ): bool => 'insert' === $c['method']
					&& str_contains( $c['query'], 'eemts_system_logs' )
					&& 'story_export' === ( $c['args'][0]['category'] ?? '' )
			)
		);
		$this->assertNotEmpty( $sys_cautions );

		$auth_audits = array_values(
			array_filter(
				$this->wpdb->calls,
				static fn ( array $c ): bool => 'insert' === $c['method']
					&& str_contains( $c['query'], 'eemts_audit_logs' )
					&& 'STORY_EXPORT_AUTH_FAILED' === ( $c['args'][0]['action_type'] ?? '' )
			)
		);
		$this->assertNotEmpty( $auth_audits );

		// 2. Query-string api_key is always rejected even if header is also present.
		$created = StoryExportKeyManager::create_key( 'Export Client', 'admin@example.org' );
		$qs_req  = $this->makeAuthRequest( $created['key'], [ 'api_key' => $created['key'] ] );
		$qs_res  = StoryExportController::handle_export( $qs_req );
		$this->assertSame( 401, $qs_res->get_status() );

		// 3. Revoked key -> 401.
		$revoked = StoryExportKeyManager::create_key( 'Old Key', 'admin@example.org' );
		StoryExportKeyManager::revoke_key( $revoked['id'], 'admin@example.org' );
		$rev_res = StoryExportController::handle_export( $this->makeAuthRequest( $revoked['key'] ) );
		$this->assertSame( 401, $rev_res->get_status() );

		// 4. Pre-auth IP invalid-key rate limit (30 / 60s -> 31st returns 429 + Retry-After).
		$bucket = (int) floor( time() / 60 );
		$ip_rl_key = 'eemts_sx_ip_rl_' . md5( '203.0.113.10' ) . '_' . $bucket;
		$this->transients[ $ip_rl_key ] = StoryExportController::IP_FAIL_LIMIT;
		$ip_429 = StoryExportController::handle_export( $this->makeAuthRequest( 'eemts_sx_badkey' ) );
		$this->assertSame( 429, $ip_429->get_status() );
		$this->assertArrayHasKey( 'Retry-After', $ip_429->get_headers() );

		// 5. Per-key rate limit (filterable via eemts_story_export_rate_limit).
		Functions\when( 'apply_filters' )->alias(
			static fn ( string $hook, $value ) => 'eemts_story_export_rate_limit' === $hook ? 2 : $value
		);
		$this->assertSame( 200, StoryExportController::handle_export( $this->makeAuthRequest( $created['key'] ) )->get_status() );
		$this->assertSame( 200, StoryExportController::handle_export( $this->makeAuthRequest( $created['key'], [], true ) )->get_status() );
		$key_429 = StoryExportController::handle_export( $this->makeAuthRequest( $created['key'] ) );
		$this->assertSame( 429, $key_429->get_status() );
		$this->assertArrayHasKey( 'Retry-After', $key_429->get_headers() );
	}

	public function test_apache_fastcgi_http_authorization_fallback_and_input_validation(): void {
		$created = StoryExportKeyManager::create_key( 'FastCGI Sync', 'admin@example.org' );

		$_SERVER['REDIRECT_HTTP_AUTHORIZATION'] = 'bearer ' . $created['key'];
		$req = new \WP_REST_Request( 'GET', '/eemts/v1/stories/export' );
		$this->assertSame( $created['key'], StoryExportController::extract_api_key( $req ) );
		$this->assertSame( 200, StoryExportController::handle_export( $req )->get_status() );

		// Invalid params return 400.
		$bad_format = StoryExportController::handle_export( $this->makeAuthRequest( $created['key'], [ 'format' => 'xml' ] ) );
		$this->assertSame( 400, $bad_format->get_status() );

		$bad_cat = StoryExportController::handle_export( $this->makeAuthRequest( $created['key'], [ 'category' => 'invalid' ] ) );
		$this->assertSame( 400, $bad_cat->get_status() );

		$bad_date = StoryExportController::handle_export( $this->makeAuthRequest( $created['key'], [ 'date_from' => '2026-02-30' ] ) );
		$this->assertSame( 400, $bad_date->get_status() );

		$bad_since = StoryExportController::handle_export( $this->makeAuthRequest( $created['key'], [ 'since' => 'yesterday' ] ) );
		$this->assertSame( 400, $bad_since->get_status() );
	}

	public function test_tree_and_flat_exports_enforce_exclusions_media_privacy_and_filters(): void {
		$created = StoryExportKeyManager::create_key( 'External CMS', 'admin@example.org' );

		$this->wpdb->on( 'get_var', '/SELECT COUNT\(\*\)/', 2 );
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_stories s/',
			[
				// 1. Valid completed workshop story (s.nation_id = 0, resolved from w.nation_id; region_id = 0 -> General; WorldNations continent fallback).
				[
					'id'                    => 101,
					'record_type'           => 'workshop',
					'record_code'           => 'WS-BRA-01',
					'program_id'            => 0,
					'eff_program_id'        => 6,
					'nation_id'             => 0,
					'eff_nation_id'         => 33,
					'zone_id'               => 0,
					'church_id'             => 0,
					'story_date'            => null,
					'location_label'        => 'Sao Paulo Church',
					'story_category'        => 'church_transformation',
					'status'                => '',
					'story_title'           => 'Church Awakened',
					'story_type'            => 'Leader',
					'subject_role'          => 'Pastor',
					'direct_quote'          => 'We saw families transformed.',
					'caption_text'          => "Event Code: WS-BRA-01\nSubmitted By: Maria Silva\nPastors gathered across the city for training.",
					'multiplication_depth'  => 2,
					'structured_beats_json' => '{}',
					'consent_status'        => 'yes',
					'consent_notes'         => '',
					'safeguarding_confirmed'=> 1,
					'created_by_email'      => 'hello@example.org',
					'created_at'            => '2026-10-01 08:00:00',
					'updated_at'            => '2026-10-02 09:00:00',
					'effective_date'        => '2026-09-28',
					'w_host'                => 'Igreja Batista Central',
					'w_location'            => 'Sao Paulo',
					'w_status'              => 'Completed',
					'w_start_date'          => '2026-09-28',
					'w_end_date'            => '2026-09-30',
					'nation_name'           => 'Brazil',
					'nation_iso_code'       => '',
					'continent_id'          => 0,
					'continent_name'        => '',
					'continent_slug'        => '',
					'region_id'             => 0,
					'region_name'           => '',
					'program_name'          => 'Classic EE',
					'program_prefix'        => 'CEE',
					'program_category'      => 'adult',
				],
				// 2. Valid standalone story in Kenya (DB continent & region).
				[
					'id'                    => 102,
					'record_type'           => 'standalone',
					'record_code'           => 'ST-KEN-09',
					'program_id'            => 1,
					'eff_program_id'        => 1,
					'nation_id'             => 12,
					'eff_nation_id'         => 12,
					'zone_id'               => 4,
					'church_id'             => 9,
					'story_date'            => '2026-11-12',
					'location_label'        => 'Kisumu',
					'story_category'        => 'youth_impact',
					'status'                => 'published',
					'story_title'           => 'Hope for Kids Joy',
					'story_type'            => 'Child',
					'subject_role'          => 'Student',
					'direct_quote'          => 'Jesus loves every child.',
					'caption_text'          => 'Children shared the Gospel with their neighbors across Kisumu.',
					'multiplication_depth'  => 1,
					'structured_beats_json' => '{"submittedBy":"Grace Achieng"}',
					'consent_status'        => 'context',
					'consent_notes'         => 'First name only',
					'safeguarding_confirmed'=> 1,
					'created_by_email'      => 'writer@example.org',
					'created_at'            => '2026-11-12 10:00:00',
					'updated_at'            => '2026-11-12 10:00:00',
					'effective_date'        => '2026-11-12',
					'nation_name'           => 'Kenya',
					'nation_iso_code'       => 'KEN',
					'continent_id'          => 1,
					'continent_name'        => 'Africa',
					'continent_slug'        => 'africa',
					'region_id'             => 1,
					'region_name'           => 'East Africa',
					'program_name'          => 'Hope for Kids',
					'program_prefix'        => 'HFK',
					'program_category'      => 'children',
				],
				// 3. Defense-in-depth exclusions (must be stripped even if returned by SQL mock):
				[
					'id' => 991, 'record_type' => 'standalone', 'record_code' => 'ST-DRF', 'status' => 'draft', 'consent_status' => 'yes', 'nation_name' => 'Kenya',
				],
				[
					'id' => 992, 'record_type' => 'standalone', 'record_code' => 'ST-ARC', 'status' => 'archived', 'consent_status' => 'yes', 'nation_name' => 'Kenya',
				],
				[
					'id' => 993, 'record_type' => 'standalone', 'record_code' => 'ST-INT', 'status' => 'published', 'consent_status' => 'no', 'nation_name' => 'Kenya',
				],
				[
					'id' => 994, 'record_type' => 'workshop', 'record_code' => 'WS-SCH', 'status' => 'published', 'w_status' => 'Scheduled', 'consent_status' => 'yes', 'nation_name' => 'Kenya',
				],
				[
					'id' => 995, 'record_type' => 'implementation', 'record_code' => 'IM-ONG', 'status' => 'published', 'im_status' => 'Currently Ongoing', 'consent_status' => 'yes', 'nation_name' => 'Kenya',
				],
			]
		);
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_story_media/',
			[
				[
					'id'            => 501,
					'story_id'      => 102,
					'file_name'     => 'kids.jpg',
					'mime_type'     => 'image/jpeg',
					'file_size'     => 12345,
					'photo_caption' => 'Smiling class',
					'is_cover'      => 1,
					'width'         => 1200,
					'height'        => 800,
					'drive_file_id' => 'drv_abc',
					'local_path'    => '/var/www/secret/kids.jpg',
					'local_url'     => 'https://portal.example.org/wp-content/uploads/eemts-stories/kids.jpg',
				],
			]
		);
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_scope_profiles/',
			[ [ 'featured_story_ids_json' => '[102]' ] ]
		);

		$res = StoryExportController::handle_export( $this->makeAuthRequest( $created['key'], [ 'per_page' => 25 ] ) );
		$this->assertSame( 200, $res->get_status() );
		$data = $res->get_data();

		$this->assertTrue( $data['success'] );
		$this->assertSame( 'tree', $data['format'] );
		$this->assertSame( 2, $data['pagination']['total'] );
		$this->assertSame( 2, $data['global']['totalStories'] );
		$this->assertSame( 2, $data['global']['totalContinents'] );
		$this->assertSame( 2, $data['global']['totalRegions'] );
		$this->assertSame( 2, $data['global']['totalNations'] );

		// Verify SQL includes strict exclusions and COALESCE expressions.
		$queries = implode( "\n", array_column( $this->wpdb->calls, 'query' ) );
		$this->assertStringContainsString( "s.status NOT IN ('draft', 'archived')", $queries );
		$this->assertStringContainsString( "w.status = 'Completed'", $queries );
		$this->assertStringContainsString( "im.status IN ('Graduated', 'Completed')", $queries );
		$this->assertStringContainsString( "LOWER(COALESCE(s.consent_status, '')) <> 'no'", $queries );
		$this->assertStringContainsString( 'COALESCE(NULLIF(s.nation_id, 0), w.nation_id, im.nation_id, 0)', $queries );
		$this->assertStringContainsString( 'COALESCE(s.story_date, w.start_date, im.start_date, DATE(s.created_at))', $queries );
		$this->assertStringNotContainsString( 'local_path', $queries );
		$this->assertStringNotContainsString( 'local_url', $queries );

		// Check tree grouping + WorldNations fallback + General region.
		$brazil_cont = $data['global']['continents'][0];
		$this->assertSame( 'Latin America', $brazil_cont['name'] );
		$this->assertSame( 'latin-america', $brazil_cont['slug'] );
		$this->assertSame( 'General', $brazil_cont['regions'][0]['name'] );
		$this->assertSame( 'BR', $brazil_cont['regions'][0]['nations'][0]['iso2'] );
		$s101 = $brazil_cont['regions'][0]['nations'][0]['stories'][0];
		$this->assertSame( 'Pastors gathered across the city for training.', $s101['narrative'] );
		$this->assertSame( 'Maria Silva', $s101['submittedBy'] );
		$this->assertSame( '2026-09-28', $s101['date'] );

		$africa_cont = $data['global']['continents'][1];
		$this->assertSame( 'Africa', $africa_cont['name'] );
		$this->assertSame( 'East Africa', $africa_cont['regions'][0]['name'] );
		$this->assertSame( 'KE', $africa_cont['regions'][0]['nations'][0]['iso2'] );
		$s102 = $africa_cont['regions'][0]['nations'][0]['stories'][0];
		$this->assertTrue( $s102['isFeatured'] );
		$this->assertSame( 'Grace Achieng', $s102['submittedBy'] );
		$this->assertCount( 1, $s102['media'] );
		$this->assertArrayNotHasKey( 'local_path', $s102['media'][0] );
		$this->assertArrayNotHasKey( 'local_url', $s102['media'][0] );
		$this->assertSame( 'drv_abc', $s102['media'][0]['driveFileId'] );

		// Verify audit log for successful API read.
		$read_audits = array_values(
			array_filter(
				$this->wpdb->calls,
				static fn ( array $c ): bool => 'insert' === $c['method']
					&& str_contains( $c['query'], 'eemts_audit_logs' )
					&& 'STORY_EXPORT_API_READ' === ( $c['args'][0]['action_type'] ?? '' )
			)
		);
		$this->assertNotEmpty( $read_audits );

		// Test flat format + filters (continent, nation, category, program, date_from, date_to, since datetime).
		$this->wpdb->calls = [];
		$flat_req = $this->makeAuthRequest(
			$created['key'],
			[
				'format'    => 'flat',
				'continent' => 'South America',
				'region'    => 'East Africa',
				'nation'    => 'KE',
				'category'  => 'standalone',
				'program'   => 'HFK',
				'date_from' => '2026-01-01',
				'date_to'   => '2026-12-31',
				'since'     => '2026-11-01T12:30:00+02:00',
				'page'      => 2,
				'per_page'  => 10,
			]
		);
		$flat_res = StoryExportController::handle_export( $flat_req );
		$this->assertSame( 200, $flat_res->get_status() );
		$flat_data = $flat_res->get_data();
		$this->assertSame( 'flat', $flat_data['format'] );
		$this->assertCount( 2, $flat_data['stories'] );
		$this->assertSame( 'Latin America', $flat_data['stories'][0]['continent'] );
		$this->assertSame( 'General', $flat_data['stories'][0]['region'] );
		$this->assertSame( 'Brazil', $flat_data['stories'][0]['nation'] );
		$this->assertSame( 'BR', $flat_data['stories'][0]['iso2'] );

		$flat_queries = implode( "\n", array_column( $this->wpdb->calls, 'query' ) );
		// since with +02:00 offset normalized to UTC 10:30:00 on s.updated_at.
		$this->assertStringContainsString( "s.updated_at >= '2026-11-01 10:30:00'", $flat_queries );
		$this->assertStringContainsString( "s.record_type = 'standalone'", $flat_queries );
		$this->assertStringContainsString( "'latin america'", $flat_queries );
		$this->assertStringContainsString( 'LIMIT 10 OFFSET 10', $flat_queries );
	}
}
