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
}
