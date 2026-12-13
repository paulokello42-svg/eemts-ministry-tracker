<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Storage;

use Brain\Monkey\Functions;
use EEMTS\Storage\DriveBackupWorker;
use EEMTS\Storage\LocalMediaStore;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * Story uploads: binary MIME sniffing and submitter attribution from Drive .txt files.
 */
final class StoryInputTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		Functions\when( 'wp_check_filetype' )->alias(
			static function ( $filename ) {
				$ext = strtolower( (string) pathinfo( (string) $filename, PATHINFO_EXTENSION ) );
				return [ 'ext' => $ext, 'type' => false ];
			}
		);
	}

	private static function png(): string {
		return (string) base64_decode( 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' );
	}

	private static function mime( string $binary, string $filename ): string {
		return self::callPrivate( LocalMediaStore::class, 'detect_safe_mime', $binary, $filename );
	}

	public function test_real_image_is_accepted_by_its_bytes(): void {
		if ( ! class_exists( \finfo::class ) ) {
			$this->markTestSkipped( 'fileinfo extension is not enabled.' );
		}
		$this->assertSame( 'image/png', self::mime( self::png(), 'photo.png' ) );
		$this->assertSame( 'image/png', self::mime( self::png(), 'photo.jpg' ), 'The client-supplied extension does not decide the type.' );
	}

	public function test_php_disguised_as_an_image_is_rejected(): void {
		$this->assertSame( '', self::mime( "<?php system(\$_GET['c']); ?>", 'photo.jpg' ) );
		$this->assertSame( '', self::mime( "GIF89a<?php echo 1; ?>" . str_repeat( "\0", 16 ), 'shell.php' ) );
	}

	public function test_svg_and_html_are_rejected(): void {
		$this->assertSame( '', self::mime( '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', 'a.svg' ) );
		$this->assertSame( '', self::mime( '<html><script>alert(1)</script></html>', 'a.html' ) );
	}

	public static function dangerousNames(): array {
		return [ [ 'x.php' ], [ 'x.PHTML' ], [ 'x.phar' ], [ 'x.svg' ], [ 'x.html' ], [ 'x.js' ], [ 'x.exe' ], [ 'x.sh' ] ];
	}

	#[DataProvider( 'dangerousNames' )]
	public function test_valid_image_bytes_with_executable_name_are_rejected( string $name ): void {
		$this->assertSame( '', self::mime( self::png(), $name ) );
	}

	public static function submitters(): array {
		return [
			'Submitted By label'           => [ "Testimony\nSubmitted By: Grace Wanjiru\nBody", 'Grace Wanjiru' ],
			'Author label, any case'       => [ "author:   Samuel Mensah  ", 'Samuel Mensah' ],
			'By label'                     => [ "By: Pastor John", 'Pastor John' ],
			'email in parentheses removed' => [ "Submitted By: Ruth Achieng (ruth@example.org)", 'Ruth Achieng' ],
			'name derived from email'      => [ "Story By: mary.atieno@example.org", 'Mary Atieno' ],
			'generic mailbox skipped'      => [ "Submitted By: info@example.org", '' ],
			'generic word skipped'         => [ "Author: Unknown", '' ],
			'no label'                     => [ "Just a story with no attribution.", '' ],
			'empty'                        => [ '', '' ],
			'tags stripped'                => [ "Submitted By: <b>Esther</b> Njeri", 'Esther Njeri' ],
			'Windows line endings'         => [ "Title\r\nWritten By: David Otieno\r\nBody", 'David Otieno' ],
		];
	}

	#[DataProvider( 'submitters' )]
	public function test_extract_submitted_by_from_text( string $text, string $expected ): void {
		$this->assertSame( $expected, DriveBackupWorker::extract_submitted_by_from_text( $text ) );
	}

	public function test_submitter_name_is_capped(): void {
		$this->assertSame( 120, mb_strlen( DriveBackupWorker::extract_submitted_by_from_text( 'Author: ' . str_repeat( 'é', 300 ) ) ) );
	}
}
