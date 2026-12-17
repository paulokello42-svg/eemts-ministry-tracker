<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Admin;

use EEMTS\Admin\SmartImporter;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * Spreadsheet / CSV bulk-import cleaning (WP Admin → EEMTS → Import).
 */
final class ImportSanitizerTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		// Core-equivalent UTF-8 helpers (stubbed for every test so results never depend on test order).
		\Brain\Monkey\Functions\when( 'seems_utf8' )->alias( static fn ( $s ) => (bool) preg_match( '//u', (string) $s ) );
		\Brain\Monkey\Functions\when( 'wp_check_invalid_utf8' )->returnArg();
	}

	private static function call( string $method, ...$args ) {
		return self::callPrivate( SmartImporter::class, $method, ...$args );
	}

	public function test_import_text_strips_control_characters_and_collapses_whitespace(): void {
		$this->assertSame( 'Grace Chapel Nairobi', self::call( 'sanitize_import_text_php', "  Grace\x00 Chapel\t\n\x1B Nairobi \x7F " ) );
		$this->assertSame( '', self::call( 'sanitize_import_text_php', "   \n " ) );
	}

	public function test_import_text_is_length_capped_on_characters_not_bytes(): void {
		$this->assertSame( 'Égl', self::call( 'sanitize_import_text_php', 'Église', 3 ) );
	}

	public function test_import_text_converts_windows_1252_to_utf8(): void {
		$this->assertSame( 'Côte', self::call( 'sanitize_import_text_php', "C\xF4te" ) );
	}

	public function test_import_code_is_upper_kebab(): void {
		$this->assertSame( 'KEN-WS-001', self::call( 'normalize_import_code_php', '  ken  ws 001 ' ) );
		$this->assertSame( 'ABC', self::call( 'normalize_import_code_php', '-abc-' ) );
	}

	public static function dates(): array {
		return [
			'Excel serial'                 => [ '45658', '2025-01-01' ],
			'Excel serial with time'       => [ '45658.75', '2025-01-01' ],
			'ISO'                          => [ '2024-07-15', '2024-07-15' ],
			'ISO datetime'                 => [ '2024-07-15 09:30:00', '2024-07-15' ],
			'd-M-Y'                        => [ '05-Mar-2024', '2024-03-05' ],
			'j-M-Y'                        => [ '5-Mar-2024', '2024-03-05' ],
			'd/m/Y preferred when valid'   => [ '03/04/2024', '2024-04-03' ],
			'US m/d/Y when day > 12'       => [ '02/13/2025', '2025-02-13' ],
			'd.m.Y'                        => [ '31.12.2023', '2023-12-31' ],
			'F d, Y'                       => [ 'January 09, 2025', '2025-01-09' ],
			'Y/m/d'                        => [ '2025/06/30', '2025-06-30' ],
			'2-digit d/m/y'                => [ '15/06/25', '2025-06-15' ],
			'2-digit US m/d/y'             => [ '02/13/25', '2025-02-13' ],
			'2-digit j-M-y'                => [ '5-Mar-26', '2026-03-05' ],
		];
	}

	#[DataProvider( 'dates' )]
	public function test_parse_import_date( string $raw, string $expected ): void {
		$this->assertSame( $expected, self::call( 'parse_import_date_php', $raw ) );
	}

	public function test_impossible_dates_are_not_rolled_over(): void {
		// Previously "31/02/2025" silently imported as 2025-03-03, and 2-digit years became 0025-06-15.
		$this->assertNull( self::call( 'parse_import_date_php', '31/02/2025' ) );
		$this->assertSame( '2025-01-01', self::call( 'parse_import_date_php', '31/02/2025', '2025-01-01' ) );
		$this->assertNull( self::call( 'parse_import_date_php', '0025-06-15' ) );
		$this->assertNull( self::call( 'parse_import_date_php', '2908-05-01' ) );
	}

	public function test_empty_and_unparseable_dates_use_fallback(): void {
		$this->assertNull( self::call( 'parse_import_date_php', '' ) );
		$this->assertSame( '2020-01-01', self::call( 'parse_import_date_php', '', '2020-01-01' ) );
		$this->assertNull( self::call( 'parse_import_date_php', 'not a date at all' ) );
	}

	public static function materials(): array {
		return [
			[ 'AB', 'AB' ],
			[ 'ab', 'AB' ],
			[ 'Activity Book', 'AB' ],
			[ 'Secondary Workbook', 'AB' ],
			[ 'Textbook', 'TB' ],
			[ '', 'TB' ],
			[ 'anything else', 'TB' ],
		];
	}

	#[DataProvider( 'materials' )]
	public function test_material_code( string $raw, string $expected ): void {
		$this->assertSame( $expected, self::call( 'normalize_material_code_php', $raw ) );
	}

	public static function driveUrls(): array {
		return [
			'boolean-ish cells'    => [ 'TRUE', '' ],
			'dash'                 => [ '-', '' ],
			'relative folders'     => [ '/folders/abc', 'https://drive.google.com/drive/folders/abc' ],
			'bare folders'         => [ 'folders/abc', 'https://drive.google.com/drive/folders/abc' ],
			'schemeless'           => [ 'drive.google.com/drive/folders/x', 'https://drive.google.com/drive/folders/x' ],
			'bare folder id'       => [ '1AbCdEfGhIjKlMnOpQrStUv', 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUv' ],
			'full URL kept'        => [ 'https://drive.google.com/file/d/z', 'https://drive.google.com/file/d/z' ],
			'javascript: dropped'  => [ 'javascript:alert(1)', '' ],
		];
	}

	#[DataProvider( 'driveUrls' )]
	public function test_drive_url_normalisation( string $raw, string $expected ): void {
		$this->assertSame( $expected, self::call( 'normalize_drive_url_php', $raw ) );
	}
}
