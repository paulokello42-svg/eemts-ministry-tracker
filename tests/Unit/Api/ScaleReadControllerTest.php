<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use Brain\Monkey\Functions;
use EEMTS\Api\Controllers\ScaleReadController;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Tests\TestCase;

final class ScaleReadControllerTest extends TestCase {

	private const EMAIL = 'director@example.org';
	private const TOKEN = 'scale-read-token-1';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubOptions();
		Functions\stubs( [
			'wp_cache_get'      => false,
			'wp_cache_set'      => true,
			'wp_upload_dir'     => [ 'basedir' => '/tmp/wp-uploads', 'baseurl' => 'https://portal.example.org/wp-content/uploads' ],
			'trailingslashit'   => static fn ( string $s ): string => rtrim( $s, '/\\' ) . '/',
			'wp_normalize_path' => static fn ( string $p ): string => str_replace( '\\', '/', $p ),
			'rest_url'          => static fn ( string $p = '' ): string => 'https://portal.example.org/wp-json/' . ltrim( $p, '/' ),
		] );
	}

	public function test_csv_safe_cell_prefixes_formula_triggers_and_preserves_safe_text(): void {
		$this->assertSame( "'=SUM(A1:A2)", ScaleReadController::csv_safe_cell( '=SUM(A1:A2)' ) );
		$this->assertSame( "'+cmd|' /C calc'!A0", ScaleReadController::csv_safe_cell( "+cmd|' /C calc'!A0" ) );
		$this->assertSame( "'-123", ScaleReadController::csv_safe_cell( '-123' ) );
		$this->assertSame( "'@mention", ScaleReadController::csv_safe_cell( '@mention' ) );
		$this->assertSame( "'\tleading", ScaleReadController::csv_safe_cell( "\tleading" ) );
		$this->assertSame( "'\rcr", ScaleReadController::csv_safe_cell( "\rcr" ) );
		$this->assertSame( 'Grace Chapel Nairobi', ScaleReadController::csv_safe_cell( 'Grace Chapel Nairobi' ) );
		$this->assertSame( '', ScaleReadController::csv_safe_cell( null ) );
	}

	public function test_csv_safe_cell_neutralizes_leading_whitespace_before_formula_triggers(): void {
		$this->assertSame( "' =cmd()", ScaleReadController::csv_safe_cell( ' =cmd()' ) );
		$this->assertSame( "'  +1", ScaleReadController::csv_safe_cell( '  +1' ) );
		$this->assertSame( "' -2+3", ScaleReadController::csv_safe_cell( ' -2+3' ) );
		$this->assertSame( "' @SUM(1,2)", ScaleReadController::csv_safe_cell( ' @SUM(1,2)' ) );
	}

	public function test_handle_rollup_summary_requires_authentication(): void {
		$req = new \WP_REST_Request( 'GET', '/eemts/v1/v2/rollups/summary' );
		$res = ScaleReadController::handle_rollup_summary( $req );
		$this->assertSame( 401, $res->get_status() );
	}

	public function test_handle_rollup_summary_sets_etag_and_returns_304_on_if_none_match(): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', self::TOKEN ) => self::EMAIL ] );
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [
			self::EMAIL => [
				'email'    => self::EMAIL,
				'name'     => 'Global Leader',
				'role'     => 'System Administrator',
				'isAdmin'  => true,
				'isGlobal' => true,
			],
		] );
		$this->options['eemts_data_version'] = '7';
		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 1, 2 ] );
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_rollup_monthly/', [
			'workshops_total'           => 10,
			'workshops_completed'       => 8,
			'trainees_equipped'         => 140,
			'churches_represented'      => 12,
			'tb_used'                   => 140,
			'ab_used'                   => 140,
			'implementations_total'     => 15,
			'implementations_graduated' => 9,
			'enrolled_participants'     => 300,
			'graduated_participants'    => 220,
			'stories_published'         => 11,
		] );
		$this->wpdb->on( 'get_results', '/GROUP BY `?year_month`?/', [] );
		$this->wpdb->on( 'get_results', '/GROUP BY program_id/', [] );

		$first = ScaleReadController::handle_rollup_summary( new \WP_REST_Request( 'GET', '/eemts/v1/v2/rollups/summary' ) );
		$this->assertSame( 200, $first->get_status() );
		$headers = $first->get_headers();
		$this->assertArrayHasKey( 'ETag', $headers );

		$req304 = new \WP_REST_Request( 'GET', '/eemts/v1/v2/rollups/summary' );
		$req304->set_header( 'If-None-Match', (string) $headers['ETag'] );
		$cached = ScaleReadController::handle_rollup_summary( $req304 );
		$this->assertSame( 304, $cached->get_status() );
	}

	public function test_subscope_sql_clause_enforces_church_and_zone_restrictions(): void {
		$unscoped = ScaleReadController::subscope_sql_clause( [] );
		$this->assertSame( '', $unscoped['sql'] );
		$this->assertSame( [], $unscoped['params'] );

		$church_scoped = ScaleReadController::subscope_sql_clause(
			[ 'isChurchScoped' => true, 'allowedChurchIds' => [ 7, 11 ] ],
			'r.zone_id',
			'r.church_id'
		);
		$this->assertSame( 'r.church_id IN (%d,%d)', $church_scoped['sql'] );
		$this->assertSame( [ 7, 11 ], $church_scoped['params'] );

		$zone_scoped = ScaleReadController::subscope_sql_clause(
			[ 'isZoneScoped' => true, 'allowedZoneIds' => [ 3 ] ],
			's.zone_id',
			's.church_id'
		);
		$this->assertSame( 's.zone_id IN (%d)', $zone_scoped['sql'] );
		$this->assertSame( [ 3 ], $zone_scoped['params'] );

		$empty_church = ScaleReadController::subscope_sql_clause( [ 'isChurchScoped' => true, 'allowedChurchIds' => [] ] );
		$this->assertSame( '1 = 0', $empty_church['sql'] );
	}

	public function test_paged_workshops_and_implementations_return_normalized_custom_fields_map(): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', self::TOKEN ) => self::EMAIL ] );
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [
			self::EMAIL => [
				'email'    => self::EMAIL,
				'name'     => 'Global Leader',
				'role'     => 'System Administrator',
				'isAdmin'  => true,
				'isGlobal' => true,
			],
		] );

		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 1 ] );
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_workshops r/i',
			[
				[
					'id'               => 10,
					'code'             => 'KEN-WS-010',
					'nation_name'      => 'Kenya',
					'program_name'     => 'EE Classic',
					'cursor_date'      => '2026-04-01',
					'custom_data_json' => '{"custom_fields":{"venue_sponsor":"East Africa Partners","verified":true}}',
				],
				[
					'id'               => 11,
					'code'             => 'KEN-WS-011',
					'nation_name'      => 'Kenya',
					'program_name'     => 'EE Classic',
					'cursor_date'      => '2026-03-01',
					'custom_data_json' => '',
				],
			]
		);

		$wsRes = ScaleReadController::handle_paged_workshops( new \WP_REST_Request( 'GET', '/eemts/v1/v2/workshops' ) );
		$this->assertSame( 200, $wsRes->get_status() );
		$wsItems = $wsRes->get_data()['items'];
		$this->assertCount( 2, $wsItems );
		$this->assertSame( [ 'venue_sponsor' => 'East Africa Partners', 'verified' => true ], $wsItems[0]['customFields'] );
		$this->assertInstanceOf( \stdClass::class, $wsItems[1]['customFields'] );

		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_implementations r/i',
			[
				[
					'id'               => 20,
					'code'             => 'KEN-IM-020',
					'nation_name'      => 'Kenya',
					'program_name'     => 'Hope for Kids',
					'cursor_date'      => '2026-05-01',
					'custom_data_json' => '{"custom_fields":{"cohort_size":35}}',
				],
			]
		);

		$imRes = ScaleReadController::handle_paged_implementations( new \WP_REST_Request( 'GET', '/eemts/v1/v2/implementations' ) );
		$this->assertSame( 200, $imRes->get_status() );
		$imItems = $imRes->get_data()['items'];
		$this->assertCount( 1, $imItems );
		$this->assertSame( [ 'cohort_size' => 35 ], $imItems[0]['customFields'] );
	}

	public function test_exportable_custom_fields_and_append_custom_fields_to_csv_row_apply_csv_safe_cell(): void {
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_custom_fields/i',
			[
				[
					'id'                => 1,
					'field_key'         => 'partner_org',
					'entity_type'       => 'workshop',
					'label'             => 'Partner Org',
					'field_type'        => 'text',
					'options_json'      => '[]',
					'validation_json'   => '{}',
					'scope_filter_json' => '{}',
					'show_in_table'     => 1,
					'show_in_export'    => 1,
					'sort_order'        => 10,
					'is_active'         => 1,
				],
				[
					'id'                => 2,
					'field_key'         => 'mentor_check',
					'entity_type'       => 'workshop',
					'label'             => 'Mentor Check',
					'field_type'        => 'checkbox',
					'options_json'      => '[]',
					'validation_json'   => '{}',
					'scope_filter_json' => '{}',
					'show_in_table'     => 0,
					'show_in_export'    => 1,
					'sort_order'        => 20,
					'is_active'         => 1,
				],
				[
					'id'                => 3,
					'field_key'         => 'private_note',
					'entity_type'       => 'workshop',
					'label'             => 'Private Note',
					'field_type'        => 'text',
					'options_json'      => '[]',
					'validation_json'   => '{}',
					'scope_filter_json' => '{}',
					'show_in_table'     => 0,
					'show_in_export'    => 0,
					'sort_order'        => 30,
					'is_active'         => 1,
				],
			]
		);

		$exportFields = ScaleReadController::exportable_custom_fields( 'workshop' );
		$this->assertCount( 2, $exportFields );
		$this->assertSame( [ 'partner_org', 'mentor_check' ], array_column( $exportFields, 'fieldKey' ) );

		$row = ScaleReadController::append_custom_fields_to_csv_row(
			[ 'KEN-WS-010', '+Grace Chapel' ],
			'{"custom_fields":{"partner_org":"=CMD|calc","mentor_check":true,"private_note":"secret"}}',
			$exportFields
		);
		$this->assertSame( [ 'KEN-WS-010', "'+Grace Chapel", "'=CMD|calc", 'Yes' ], $row );
	}

	public function test_resolve_scoped_nation_ids_fails_closed_for_empty_allowed_nations_and_matches_case_insensitively(): void {
		// SEC-1: non-admin, non-global user with empty collect_allowed_nations() must NEVER fall back to all active nations.
		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 1, 2, 3 ] );
		$this->wpdb->on( 'get_var', '/FROM wp_eemts_nations/', 12 );

		$emptyCtx = [
			'email'        => 'unassigned@example.org',
			'isAdmin'      => false,
			'isGlobal'     => false,
			'continentMap' => [],
		];

		$this->assertSame( [], ScaleReadController::resolve_scoped_nation_ids( $emptyCtx, '' ) );
		$this->assertSame( [], ScaleReadController::resolve_scoped_nation_ids( $emptyCtx, 'Kenya' ) );

		// Mixed-case allowed nation in continentMap ('Kenya') must match lowercase/uppercase ?nation= parameter.
		$scopedCtx = [
			'email'        => 'nd@example.org',
			'isAdmin'      => false,
			'isGlobal'     => false,
			'continentMap' => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
		];

		$this->assertSame( [ 12 ], ScaleReadController::resolve_scoped_nation_ids( $scopedCtx, 'kenya' ) );
		$this->assertSame( [ 12 ], ScaleReadController::resolve_scoped_nation_ids( $scopedCtx, 'KENYA' ) );
		$this->assertSame( [], ScaleReadController::resolve_scoped_nation_ids( $scopedCtx, 'uganda' ) );
	}

	public function test_sec7_source_has_no_select_star_queries(): void {
		$src = file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/Api/Controllers/ScaleReadController.php' );
		$this->assertIsString( $src );
		$this->assertDoesNotMatchRegularExpression( '/SELECT\s+(?:[a-z]+\.)?\*/i', $src );
	}

	public function test_paged_workshops_and_implementations_return_camel_case_record_rows_omit_total_count_and_use_index_friendly_order(): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', self::TOKEN ) => self::EMAIL ] );
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [
			self::EMAIL => [
				'email'    => self::EMAIL,
				'name'     => 'Global Leader',
				'role'     => 'System Administrator',
				'isAdmin'  => true,
				'isGlobal' => true,
			],
		] );

		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 1 ] );
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_workshops r/i',
			[
				[
					'id'                 => 101,
					'code'               => 'KEN-WS-101',
					'program_id'         => 1,
					'program_prefix'     => 'EE',
					'program_name'       => 'EE Classic',
					'program_category'   => 'adult',
					'nation_id'          => 1,
					'nation_name'        => 'Kenya',
					'zone_id'            => 4,
					'zone_name'          => 'Nairobi',
					'church_id'          => 9,
					'start_date'         => '2026-06-15',
					'end_date'           => '2026-06-17',
					'host'               => 'Grace Chapel',
					'location'           => 'Nairobi',
					'latitude'           => '-1.292100',
					'longitude'          => '36.821900',
					'churches'           => 5,
					'participants_count' => 32,
					'language'           => 'Swahili',
					'status'             => 'Completed',
					'tb_used'            => 10,
					'ab_used'            => 22,
					'ab_impl'            => 15,
					'cancel_reason'      => '',
					'comms_archived'     => 0,
					'created_by_email'   => 'Coord@Example.ORG',
					'custom_data_json'   => '{"approval_status":"Approved","trainee_paid_books":6,"custom_fields":{"partner_org":"Westlands"}}',
				],
			]
		);
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_stories\s+WHERE record_type/i',
			[
				[ 'record_code' => 'KEN-WS-101', 'cnt' => 3 ],
			]
		);

		$wsRes  = ScaleReadController::handle_paged_workshops( new \WP_REST_Request( 'GET', '/eemts/v1/v2/workshops' ) );
		$wsData = $wsRes->get_data();
		$this->assertSame( 200, $wsRes->get_status() );
		$this->assertArrayNotHasKey( 'totalCount', $wsData );
		$this->assertFalse( $wsData['hasMore'] );
		$this->assertNull( $wsData['nextCursor'] );
		$wsRow = $wsData['items'][0];
		$this->assertSame( 'KEN-WS-101', $wsRow['code'] );
		$this->assertSame( 1, $wsRow['programId'] );
		$this->assertSame( 'EE Classic', $wsRow['programName'] );
		$this->assertSame( 'Kenya', $wsRow['nation'] );
		$this->assertSame( '2026-06-15', $wsRow['startDate'] );
		$this->assertSame( 'Grace Chapel', $wsRow['host'] );
		$this->assertSame( 32, $wsRow['participants'] );
		$this->assertSame( 3, $wsRow['storyCount'] );
		$this->assertTrue( $wsRow['hasStory'] );
		$this->assertSame( 'Approved', $wsRow['approvalStatus'] );
		$this->assertSame( 6, $wsRow['traineePaidBooks'] );
		$this->assertSame( [ 'partner_org' => 'Westlands' ], $wsRow['customFields'] );

		$wsQueries = array_values( array_filter( $this->wpdb->calls, static fn ( array $c ): bool => str_contains( $c['query'], 'FROM wp_eemts_workshops r' ) ) );
		$this->assertNotEmpty( $wsQueries );
		$this->assertDoesNotMatchRegularExpression( '/\br\.\*/i', $wsQueries[0]['query'] );
		$this->assertStringContainsString( 'ORDER BY r.start_date DESC, r.id DESC', $wsQueries[0]['query'] );
		$this->assertDoesNotMatchRegularExpression( '/(?:WHERE|ORDER BY)[^;]*COALESCE\(/i', $wsQueries[0]['query'] );

		$this->wpdb->calls = [];
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_implementations r/i',
			[
				[
					'id'                    => 202,
					'code'                  => 'KEN-IM-202',
					'program_id'            => 2,
					'program_prefix'        => 'HFK',
					'program_name'          => 'Hope for Kids',
					'program_category'      => 'children',
					'nation_id'             => 1,
					'nation_name'           => 'Kenya',
					'zone_id'               => 4,
					'zone_name'             => 'Nairobi',
					'church_id'             => 9,
					'church'                => 'Bethel Church',
					'location'              => 'Kisumu',
					'coord_name'            => 'Jane Doe',
					'coord_phone'           => '+254700000000',
					'coord_email'           => 'jane@example.org',
					'semester'              => '2',
					'source_workshop_code'  => 'KEN-WS-101',
					'curriculum_level_id'   => 1,
					'level_name'            => 'Level 1',
					'language'              => 'Swahili',
					'status'                => 'Graduated',
					'start_date'            => '2026-03-01',
					'grad_date'             => '2026-06-01',
					'target_participants'   => 50,
					'enrolled_participants' => 45,
					'grad_participants'     => 40,
					'materials_issued'      => 50,
					'materials_used'        => 44,
					'continuing'            => 'Yes',
					'reason_text'           => '',
					'comms_archived'        => 0,
					'created_by_email'      => 'jane@example.org',
					'custom_data_json'      => '{"custom_fields":{"mentor_group":"North"}}',
				],
			]
		);
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_stories\s+WHERE record_type/i',
			[]
		);

		$imRes  = ScaleReadController::handle_paged_implementations( new \WP_REST_Request( 'GET', '/eemts/v1/v2/implementations' ) );
		$imData = $imRes->get_data();
		$this->assertSame( 200, $imRes->get_status() );
		$this->assertArrayNotHasKey( 'totalCount', $imData );
		$imRow = $imData['items'][0];
		$this->assertSame( 'KEN-IM-202', $imRow['code'] );
		$this->assertSame( 2, $imRow['programId'] );
		$this->assertSame( 'Hope for Kids', $imRow['programName'] );
		$this->assertSame( 'Kenya', $imRow['nation'] );
		$this->assertSame( '2026-03-01', $imRow['startDate'] );
		$this->assertSame( 'Bethel Church', $imRow['church'] );
		$this->assertSame( 0, $imRow['storyCount'] );
		$this->assertFalse( $imRow['hasStory'] );
		$this->assertSame( [ 'mentor_group' => 'North' ], $imRow['customFields'] );

		$imQueries = array_values( array_filter( $this->wpdb->calls, static fn ( array $c ): bool => str_contains( $c['query'], 'FROM wp_eemts_implementations r' ) ) );
		$this->assertNotEmpty( $imQueries );
		$this->assertDoesNotMatchRegularExpression( '/\br\.\*/i', $imQueries[0]['query'] );
		$this->assertStringContainsString( 'ORDER BY r.start_date DESC, r.id DESC', $imQueries[0]['query'] );
		$this->assertDoesNotMatchRegularExpression( '/(?:WHERE|ORDER BY)[^;]*COALESCE\(/i', $imQueries[0]['query'] );
	}

	public function test_paged_stories_and_churches_use_explicit_columns_and_return_camel_case_outputs(): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', self::TOKEN ) => self::EMAIL ] );
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [
			self::EMAIL => [
				'email'    => self::EMAIL,
				'name'     => 'Global Leader',
				'role'     => 'System Administrator',
				'isAdmin'  => true,
				'isGlobal' => true,
			],
		] );

		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 1 ] );
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_stories s/i',
			[
				[
					'id'                    => 55,
					'record_type'           => 'workshop',
					'record_code'           => 'KEN-WS-101',
					'program_id'            => 1,
					'nation_id'             => 1,
					'zone_id'               => 4,
					'church_id'             => 9,
					'story_date'            => '2026-06-20',
					'location_label'        => 'Grace Chapel',
					'story_category'        => 'testimony',
					'status'                => 'published',
					'story_title'           => 'New Believers in Nairobi',
					'story_type'            => 'Decision for Christ',
					'subject_role'          => 'Participant',
					'direct_quote'          => 'God transformed our church.',
					'caption_text'          => 'Twelve people prayed to receive Christ.',
					'multiplication_depth'  => 2,
					'structured_beats_json' => '{"submittedBy":"Samuel K."}',
					'consent_status'        => 'yes',
					'consent_notes'         => '',
					'custom_data_json'      => '{"custom_fields":{"verified_by":"ND"}}',
					'created_by_email'      => 'info@example.org',
					'created_at'            => '2026-06-20 12:00:00',
					'nation_name'           => 'Kenya',
					'program_name'          => 'EE Classic',
				],
			]
		);
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_story_media/i',
			[
				[
					'id'         => 801,
					'story_id'   => 55,
					'file_name'  => 'photo.jpg',
					'local_path' => '/tmp/photo.jpg',
					'local_url'  => 'https://portal.example.org/media/801',
					'mime_type'  => 'image/jpeg',
					'is_cover'   => 1,
				],
			]
		);
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_scope_profiles/i',
			[
				[ 'featured_story_ids_json' => '[55]' ],
			]
		);

		$stRes  = ScaleReadController::handle_paged_stories( new \WP_REST_Request( 'GET', '/eemts/v1/v2/stories' ) );
		$stData = $stRes->get_data();
		$this->assertSame( 200, $stRes->get_status() );
		$this->assertArrayNotHasKey( 'totalCount', $stData );
		$stRow = $stData['items'][0];
		$this->assertSame( 55, $stRow['id'] );
		$this->assertSame( 'workshop', $stRow['recordType'] );
		$this->assertSame( 'KEN-WS-101', $stRow['recordCode'] );
		$this->assertSame( 'New Believers in Nairobi', $stRow['storyTitle'] );
		$this->assertSame( 'Kenya', $stRow['nationName'] );
		$this->assertSame( 'Samuel K.', $stRow['submittedBy'] );
		$this->assertTrue( $stRow['isFeatured'] );
		$this->assertSame( 'https://portal.example.org/media/801', $stRow['coverUrl'] );
		$this->assertSame( [ 'verified_by' => 'ND' ], $stRow['customFields'] );

		$stQueries = array_values( array_filter( $this->wpdb->calls, static fn ( array $c ): bool => str_contains( $c['query'], 'FROM wp_eemts_stories s' ) ) );
		$this->assertNotEmpty( $stQueries );
		$this->assertDoesNotMatchRegularExpression( '/\bs\.\*/i', $stQueries[0]['query'] );
		$this->assertStringContainsString( 'ORDER BY s.created_at DESC, s.id DESC', $stQueries[0]['query'] );

		$this->wpdb->calls = [];
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_churches c/i',
			[
				[
					'id'                   => 301,
					'nation_id'            => 1,
					'zone_id'              => 4,
					'name'                 => 'Bethel Fellowship',
					'denomination'         => 'Baptist',
					'city_town'            => 'Kisumu',
					'latitude'             => '-0.091700',
					'longitude'            => '34.768000',
					'pastor_name'          => 'Rev. Peter O.',
					'pastor_phone'         => '+254711111111',
					'coord_name'           => 'Mary A.',
					'coord_phone'          => '+254722222222',
					'coord_email'          => 'mary@bethel.org',
					'source_workshop_code' => 'KEN-WS-101',
					'is_active'            => 1,
					'custom_data_json'     => '{"custom_fields":{"congregation_size":240}}',
					'created_at'           => '2026-01-10 08:00:00',
					'nation_name'          => 'Kenya',
					'zone_name'            => 'Nyanza',
				],
			]
		);

		$chRes  = ScaleReadController::handle_paged_churches( new \WP_REST_Request( 'GET', '/eemts/v1/v2/churches' ) );
		$chData = $chRes->get_data();
		$this->assertSame( 200, $chRes->get_status() );
		$this->assertArrayNotHasKey( 'totalCount', $chData );
		$chRow = $chData['items'][0];
		$this->assertSame( 301, $chRow['id'] );
		$this->assertSame( 'Kenya', $chRow['nation'] );
		$this->assertSame( 'Bethel Fellowship', $chRow['name'] );
		$this->assertSame( 'Kisumu', $chRow['cityTown'] );
		$this->assertSame( 'mary@bethel.org', $chRow['coordEmail'] );
		$this->assertTrue( $chRow['isActive'] );
		$this->assertSame( [ 'congregation_size' => 240 ], $chRow['customFields'] );

		$chQueries = array_values( array_filter( $this->wpdb->calls, static fn ( array $c ): bool => str_contains( $c['query'], 'FROM wp_eemts_churches c' ) ) );
		$this->assertNotEmpty( $chQueries );
		$this->assertDoesNotMatchRegularExpression( '/\bc\.\*/i', $chQueries[0]['query'] );
		$this->assertStringContainsString( 'ORDER BY c.name ASC, c.id ASC', $chQueries[0]['query'] );
	}

	public function test_handle_rollup_summary_accepts_weak_and_comma_separated_etags(): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', self::TOKEN ) => self::EMAIL ] );
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [
			self::EMAIL => [
				'email'    => self::EMAIL,
				'name'     => 'Global Leader',
				'role'     => 'System Administrator',
				'isAdmin'  => true,
				'isGlobal' => true,
			],
		] );
		$this->options['eemts_data_version'] = '7';
		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 1, 2 ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_rollup_monthly/', [] );

		$first = ScaleReadController::handle_rollup_summary( new \WP_REST_Request( 'GET', '/eemts/v1/v2/rollups/summary' ) );
		$etag  = (string) $first->get_headers()['ETag'];

		$weakReq = new \WP_REST_Request( 'GET', '/eemts/v1/v2/rollups/summary' );
		$weakReq->set_header( 'If-None-Match', '"stale-etag", W/' . $etag );
		$weakRes = ScaleReadController::handle_rollup_summary( $weakReq );
		$this->assertSame( 304, $weakRes->get_status() );
	}

	public function test_dated_cursor_uses_bounded_range_and_separate_null_tail_without_or_is_null(): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', self::TOKEN ) => self::EMAIL ] );
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [
			self::EMAIL => [
				'email'    => self::EMAIL,
				'name'     => 'Global Leader',
				'role'     => 'System Administrator',
				'isAdmin'  => true,
				'isGlobal' => true,
			],
		] );

		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 1 ] );
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_workshops r.*r\.start_date IS NULL/is',
			[
				[ 'id' => 2, 'code' => 'KEN-WS-NULL-2', 'nation_name' => 'Kenya', 'program_name' => 'EE', 'start_date' => null ],
				[ 'id' => 1, 'code' => 'KEN-WS-NULL-1', 'nation_name' => 'Kenya', 'program_name' => 'EE', 'start_date' => null ],
			]
		);
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_workshops r.*r\.start_date <=/is',
			[
				[ 'id' => 10, 'code' => 'KEN-WS-010', 'nation_name' => 'Kenya', 'program_name' => 'EE', 'start_date' => '2025-01-10' ],
			]
		);

		$req = new \WP_REST_Request( 'GET', '/eemts/v1/v2/workshops' );
		$req->set_param( 'limit', 2 );
		$req->set_param( 'cursor', \EEMTS\Database\RollupEngine::encode_cursor( '2026-01-01', 50 ) );

		$res  = ScaleReadController::handle_paged_workshops( $req );
		$data = $res->get_data();

		$this->assertSame( 200, $res->get_status() );
		$this->assertSame( [ 'KEN-WS-010', 'KEN-WS-NULL-2' ], array_column( $data['items'], 'code' ) );
		$this->assertTrue( $data['hasMore'] );
		$decoded = \EEMTS\Database\RollupEngine::decode_cursor( (string) $data['nextCursor'] );
		$this->assertSame( [ 'sort' => '0000-00-00', 'id' => 2 ], $decoded );

		$wsQueries = array_values( array_filter( $this->wpdb->calls, static fn ( array $c ): bool => str_contains( $c['query'], 'FROM wp_eemts_workshops r' ) ) );
		$this->assertCount( 2, $wsQueries );
		$this->assertStringContainsString( "r.start_date <= '2026-01-01'", $wsQueries[0]['query'] );
		$this->assertStringNotContainsString( 'OR r.start_date IS NULL', $wsQueries[0]['query'] );
		$this->assertStringContainsString( 'r.start_date IS NULL', $wsQueries[1]['query'] );
	}
}
