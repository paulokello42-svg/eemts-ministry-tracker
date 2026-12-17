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
			'wp_cache_get' => false,
			'wp_cache_set' => true,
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
		$this->wpdb->on( 'get_results', '/GROUP BY year_month/', [] );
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
}
