<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Database;

use EEMTS\Database\RollupEngine;
use EEMTS\Tests\TestCase;

final class RollupEngineTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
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
}
