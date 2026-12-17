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
		$this->assertSame( '', self::mime( "GIF89a<?php echo 1; ?>" . str_repeat( "\0", 16 ), 'photo.gif' ) );
		$this->assertSame( '', self::mime( "\xFF\xD8\xFF\xE0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00<?php echo 1; ?>", 'fake.jpg' ) );
	}

	public function test_svg_and_html_are_rejected(): void {
		$this->assertSame( '', self::mime( '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', 'a.svg' ) );
		$this->assertSame( '', self::mime( '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', 'a.jpg' ) );
		$this->assertSame( '', self::mime( '<html><script>alert(1)</script></html>', 'a.html' ) );
	}

	public static function dangerousNames(): array {
		return [
			[ 'x.php' ],
			[ 'x.php3' ],
			[ 'x.php4' ],
			[ 'x.php5' ],
			[ 'x.php7' ],
			[ 'x.php8' ],
			[ 'x.pht' ],
			[ 'x.phps' ],
			[ 'x.PHTML' ],
			[ 'x.phar' ],
			[ 'x.cgi' ],
			[ 'x.pl' ],
			[ 'x.svg' ],
			[ 'x.html' ],
			[ 'x.htm' ],
			[ 'x.js' ],
			[ 'x.exe' ],
			[ 'x.sh' ],
			[ 'photo.jpg.php' ],
			[ 'a.jpg.php5' ],
			[ 'a.jpg.php7' ],
			[ 'a.jpg.phps' ],
			[ 'a.jpg.cgi' ],
			[ 'a.jpg.pl' ],
			[ 'a.jpg.pht' ],
			[ 'shell.php . ' ],
			[ "shell.php\t.\n" ],
			[ 'a.jpg.php5 . ' ],
			[ 'shell.php .jpg' ],
			[ 'shell.php.jpg' ],
		];
	}

	#[DataProvider( 'dangerousNames' )]
	public function test_valid_image_bytes_with_executable_name_are_rejected( string $name ): void {
		$this->assertSame( '', self::mime( self::png(), $name ) );
	}

	public function test_decode_base64_payload_strips_data_uri_prefix_and_rejects_invalid_strings(): void {
		$b64 = base64_encode( self::png() );
		$this->assertSame( self::png(), LocalMediaStore::decode_base64_payload( $b64 ) );
		$this->assertSame( self::png(), LocalMediaStore::decode_base64_payload( 'data:image/png;base64,' . $b64 ) );
		$this->assertSame( '', LocalMediaStore::decode_base64_payload( 'not!valid!base64' ) );
		$this->assertSame( '', LocalMediaStore::decode_base64_payload( '' ) );
	}

	public function test_detect_safe_upload_mime_validates_base64_and_rejects_non_uploaded_tmp_paths(): void {
		if ( ! class_exists( \finfo::class ) ) {
			$this->markTestSkipped( 'fileinfo extension is not enabled.' );
		}
		$b64 = base64_encode( self::png() );
		$this->assertSame( 'image/png', LocalMediaStore::detect_safe_upload_mime( [ 'filename' => 'photo.png', 'base64' => $b64 ] ) );
		$this->assertSame( 'image/png', LocalMediaStore::detect_safe_upload_mime( [ 'name' => 'photo.jpg', 'base64' => 'data:image/png;base64,' . $b64 ] ) );
		$this->assertSame( '', LocalMediaStore::detect_safe_upload_mime( [ 'filename' => 'xss.jpg', 'mimeType' => 'image/jpeg', 'base64' => base64_encode( '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>' ) ] ) );
		$this->assertSame( '', LocalMediaStore::detect_safe_upload_mime( [ 'filename' => 'fake.jpg', 'mimeType' => 'image/jpeg', 'base64' => base64_encode( "\xFF\xD8\xFF\xE0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00<?php echo 1; ?>" ) ] ) );
		$this->assertSame( '', LocalMediaStore::detect_safe_upload_mime( [ 'filename' => 'shell.php', 'base64' => $b64 ] ) );
		$this->assertSame( '', LocalMediaStore::detect_safe_upload_mime( [ 'filename' => 'local.png', 'tmp_path' => __FILE__ ] ) );
		$this->assertSame( '', LocalMediaStore::detect_safe_upload_mime( [ 'filename' => [ 'shell.php' ], 'base64' => $b64 ] ) );
		$this->assertSame( '', LocalMediaStore::detect_safe_upload_mime( [ 'name' => [ 'shell.php' ], 'base64' => $b64 ] ) );
		$this->assertSame( '', LocalMediaStore::detect_safe_upload_mime( [ 'filename' => 'photo.png', 'base64' => [ 'bad' ] ] ) );
		$this->assertSame( '', LocalMediaStore::detect_safe_upload_mime( [ 'filename' => 'shell.php . ', 'base64' => $b64 ] ) );
		$this->assertSame( '', LocalMediaStore::detect_safe_upload_mime( [ 'filename' => "shell.php\t.\n", 'base64' => $b64 ] ) );
		$this->assertSame( '', LocalMediaStore::detect_safe_upload_mime( [ 'filename' => 'a.jpg.php5 . ', 'base64' => $b64 ] ) );
		$this->assertSame( '', LocalMediaStore::detect_safe_upload_mime( [ 'filename' => 'shell.php .jpg', 'base64' => $b64 ] ) );
		$this->assertSame( '', LocalMediaStore::detect_safe_upload_mime( [ 'filename' => 'poly.png', 'base64' => base64_encode( self::png() . str_repeat( 'A', 600 ) . '<?php system($_GET["x"]); ?>' ) ] ) );
		$this->assertSame( '', LocalMediaStore::detect_safe_upload_mime( [ 'filename' => 'poly-js.png', 'base64' => base64_encode( self::png() . str_repeat( 'A', 600 ) . '<script>alert(1)</script>' ) ] ) );
	}

	public function test_sanitize_media_stem_and_save_story_bundle_strip_inner_dots_from_double_extensions(): void {
		Functions\when( 'sanitize_file_name' )->alias(
			static fn ( string $f ): string => (string) preg_replace( '/[^A-Za-z0-9._-]/', '-', $f )
		);
		$this->assertSame( 'shell-php', LocalMediaStore::sanitize_media_stem( 'shell.php.jpg' ) );
		$this->assertSame( 'my-photo-v2', LocalMediaStore::sanitize_media_stem( 'my.photo.v2.png' ) );
		$this->assertSame( 'media_1', LocalMediaStore::sanitize_media_stem( '...jpg', 'media_1' ) );

		$tmp_base = sys_get_temp_dir() . '/eemts-r26-' . uniqid( '', true );
		@mkdir( $tmp_base, 0777, true );
		Functions\stubs(
			[
				'wp_upload_dir'           => [ 'basedir' => $tmp_base, 'baseurl' => 'https://portal.example.org/wp-content/uploads' ],
				'trailingslashit'         => static fn ( string $s ): string => rtrim( $s, '/\\' ) . '/',
				'wp_mkdir_p'              => static fn ( string $dir ): bool => is_dir( $dir ) || @mkdir( $dir, 0777, true ),
				'current_time'            => '2026-12-17',
				'sanitize_textarea_field' => static fn ( $s ): string => trim( (string) $s ),
				'wp_normalize_path'       => static fn ( string $p ): string => str_replace( '\\', '/', $p ),
				'wp_next_scheduled'       => 1234567890,
			]
		);

		try {
			LocalMediaStore::save_story_bundle(
				'workshop',
				'KEN-WS-100',
				1,
				[
					[
						'filename' => 'my.photo.v2.jpg',
						'base64'   => 'data:image/png;base64,' . base64_encode( self::png() ),
					],
					[
						'filename' => 'shell.php.jpg',
						'base64'   => 'data:image/png;base64,' . base64_encode( self::png() ),
					],
				],
				[
					'nation'         => 'Kenya',
					'caption_text'   => 'Double extension test',
					'consent_status' => 'yes',
				]
			);

			$media_inserts = array_values(
				array_filter(
					$this->wpdb->writes(),
					static fn ( array $w ): bool => 'insert' === $w['method'] && str_contains( (string) ( $w['query'] ?? '' ), 'eemts_story_media' )
				)
			);
			$this->assertCount( 1, $media_inserts );
			$saved_name = (string) ( $media_inserts[0]['args'][0]['file_name'] ?? '' );
			$this->assertStringNotContainsString( '.php.', $saved_name );
			$this->assertStringContainsString( '_my-photo-v2.png', $saved_name );
		} finally {
			if ( is_dir( $tmp_base ) ) {
				$it = new \RecursiveIteratorIterator(
					new \RecursiveDirectoryIterator( $tmp_base, \FilesystemIterator::SKIP_DOTS ),
					\RecursiveIteratorIterator::CHILD_FIRST
				);
				foreach ( $it as $f ) {
					$f->isDir() ? @rmdir( $f->getPathname() ) : @unlink( $f->getPathname() );
				}
				@rmdir( $tmp_base );
			}
		}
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
