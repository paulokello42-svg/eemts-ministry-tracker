<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Database;

use Brain\Monkey\Functions;
use EEMTS\Database\RollupEngine;
use EEMTS\Tests\TestCase;

final class RollupEngineTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		Functions\stubs(
			[
				'wp_cache_get' => false,
				'wp_cache_set' => true,
			]
		);
	}

	public function test_month_key_extracts_yyyy_mm_or_falls_back_to_current_utc_month(): void {
		$this->assertSame( '2026-07', RollupEngine::month_key( '2026-07-19' ) );
		$this->assertSame( '2025-12', RollupEngine::month_key( '2025-12-01 14:30:00' ) );
		$this->assertSame( gmdate( 'Y-m' ), RollupEngine::month_key( '' ) );
		$this->assertSame( gmdate( 'Y-m' ), RollupEngine::month_key( null ) );
		$this->assertSame( gmdate( 'Y-m' ), RollupEngine::month_key( 'invalid-date' ) );
	}

	public function test_cursor_round_trip_and_invalid_cursor_rejection(): void {
		$token = RollupEngine::encode_cursor( '2026-05-11', 4289 );
		$this->assertNotSame( '', $token );

		$decoded = RollupEngine::decode_cursor( $token );
		$this->assertSame( [ 'sort' => '2026-05-11', 'id' => 4289 ], $decoded );

		$this->assertNull( RollupEngine::decode_cursor( '' ) );
		$this->assertNull( RollupEngine::decode_cursor( '!!!not-base64!!!' ) );
		$this->assertNull( RollupEngine::decode_cursor( RollupEngine::encode_cursor( '2026-05-11', 0 ) ) );
		$this->assertNull( RollupEngine::decode_cursor( str_repeat( 'A', 205 ) ) );
	}

	public function test_refresh_bucket_and_query_summary_backtick_year_month_keyword(): void {
		$this->stubOptions();
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_workshops/i', [
			'ws_total'        => 2,
			'ws_completed'    => 1,
			'ws_cancelled'    => 0,
			'ws_churches'     => 3,
			'ws_participants' => 25,
			'ws_tb_used'      => 10,
			'ws_ab_used'      => 15,
		] );
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_implementations/i', [
			'impl_total'            => 1,
			'impl_ongoing'          => 0,
			'impl_graduated'        => 1,
			'impl_halted'           => 0,
			'impl_enrolled'         => 20,
			'impl_graduated_pax'    => 18,
			'impl_materials_issued' => 20,
			'impl_materials_used'   => 18,
		] );
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_stories/i', [
			'stories_total'      => 1,
			'standalone_stories' => 0,
		] );

		RollupEngine::refresh_bucket( '2026-07', 12, 4, 1 );

		$insertCalls = array_values(
			array_filter(
				$this->wpdb->calls,
				static fn ( array $c ): bool => 'query' === $c['method'] && str_contains( $c['query'], 'wp_eemts_rollup_monthly' )
			)
		);
		$this->assertCount( 1, $insertCalls );
		$this->assertStringContainsString( '(`year_month`, nation_id, zone_id, program_id', $insertCalls[0]['query'] );
		$this->assertStringNotContainsString( '(year_month,', $insertCalls[0]['query'] );

		$this->wpdb->calls = [];
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_rollup_monthly/i',
			[
				[
					'year_month'         => '2026-07',
					'nation_id'          => 12,
					'program_id'         => 1,
					'ws_total'           => 2,
					'ws_completed'       => 1,
					'ws_cancelled'       => 0,
					'ws_churches'        => 3,
					'ws_participants'    => 25,
					'ws_tb_used'         => 10,
					'ws_ab_used'         => 15,
					'impl_total'         => 1,
					'impl_ongoing'       => 0,
					'impl_graduated'     => 1,
					'impl_halted'        => 0,
					'impl_enrolled'      => 20,
					'impl_graduated_pax' => 18,
					'impl_materials_issued' => 20,
					'impl_materials_used'   => 18,
					'stories_total'      => 1,
					'standalone_stories' => 0,
				],
			]
		);

		$summary = RollupEngine::query_summary( [ 12 ], [ 'year' => '2026', 'programId' => 1 ] );
		$this->assertSame( 1, $summary['kpis']['ws_completed'] );
		$this->assertSame( '2026-07', $summary['monthlyTrend'][0]['yearMonth'] );

		$selectCalls = array_values(
			array_filter(
				$this->wpdb->calls,
				static fn ( array $c ): bool => 'get_results' === $c['method'] && str_contains( $c['query'], 'wp_eemts_rollup_monthly' )
			)
		);
		$this->assertCount( 1, $selectCalls );
		$sql = $selectCalls[0]['query'];
		$this->assertStringContainsString( 'SELECT `year_month`, nation_id, program_id', $sql );
		$this->assertStringContainsString( "`year_month` BETWEEN '2026-01' AND '2026-12'", $sql );
		$this->assertStringContainsString( 'GROUP BY `year_month`, nation_id, program_id', $sql );
		$this->assertStringContainsString( 'ORDER BY `year_month` ASC', $sql );

		$this->wpdb->calls = [];
		RollupEngine::query_summary( [ 12 ], [ 'fromMonth' => '2026-01', 'toMonth' => '2026-12' ] );
		$rangeSql = $this->wpdb->calls[0]['query'];
		$this->assertStringContainsString( "`year_month` >= '2026-01'", $rangeSql );
		$this->assertStringContainsString( "`year_month` <= '2026-12'", $rangeSql );
	}
}
