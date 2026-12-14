<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Packaging;

use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

require_once dirname( __DIR__, 3 ) . '/bin/build-plugin-zip.php';

/**
 * The production ZIP must never contain the test suite, vendor/ or other development files.
 */
final class BuildPluginZipTest extends TestCase {

	private string $scratch = '';

	protected function tearDown(): void {
		if ( '' !== $this->scratch && is_dir( $this->scratch ) ) {
			$it = new \RecursiveIteratorIterator( new \RecursiveDirectoryIterator( $this->scratch, \FilesystemIterator::SKIP_DOTS ), \RecursiveIteratorIterator::CHILD_FIRST );
			foreach ( $it as $f ) {
				$f->isDir() ? rmdir( $f->getPathname() ) : unlink( $f->getPathname() );
			}
			rmdir( $this->scratch );
		}
		parent::tearDown();
	}

	public static function excluded(): array {
		return [
			[ 'tests/Unit/FooTest.php' ],
			[ 'vendor/autoload.php' ],
			[ 'vendor/brain/monkey/inc/api.php' ],
			[ 'composer.json' ],
			[ 'composer.lock' ],
			[ 'phpunit.xml.dist' ],
			[ '.phpunit.cache/test-results' ],
			[ 'node_modules/x/index.js' ],
			[ '.git/HEAD' ],
			[ '.gitignore' ],
			[ 'dist/eemts-ministry-tracker-v6.9.1.zip' ],
			[ 'old-build.zip' ],
			[ 'assets/.DS_Store' ],
			[ 'includes\\Tests\\Something.php' ],
			[ 'debug.log' ],
			[ 'frontend/src/main.tsx' ],
			[ 'node_modules/react/index.js' ],
			[ 'package.json' ],
			[ 'vite.config.ts' ],
			[ 'tsconfig.json' ],
			[ 'assets/icons/desktop.ini' ],
			[ 'assets/icons/Thumbs.db' ],
		];
	}

	#[DataProvider( 'excluded' )]
	public function test_development_paths_are_excluded( string $path ): void {
		$this->assertTrue( eemts_zip_should_exclude( $path ), $path );
	}

	public static function shipped(): array {
		return [
			[ 'eemts-ministry-tracker.php' ],
			[ 'uninstall.php' ],
			[ 'includes/Auth/SessionManager.php' ],
			[ 'assets/css/eemts-portal.min.css' ],
			[ 'assets/icons/icon-192.png' ],
			[ 'templates/portal-shell.php' ],
			[ 'CLAUDE.md' ],
			[ 'README.txt' ],
			[ 'docs/ADMIN-GUIDE.md' ],
			[ 'assets/react/eemts-react.min.js' ],
			[ 'assets/react/eemts-react.min.css' ],
			[ 'includes/Frontend/ReactScreens.php' ],
			[ 'includes/frontend/Anything.php' ],
		];
	}

	#[DataProvider( 'shipped' )]
	public function test_plugin_files_are_kept( string $path ): void {
		$this->assertFalse( eemts_zip_should_exclude( $path ), $path );
	}

	public function test_real_plugin_builds_with_the_expected_files_and_no_dev_files(): void {
		if ( ! class_exists( \ZipArchive::class ) ) {
			$this->markTestSkipped( 'zip extension is not enabled.' );
		}
		$this->scratch = sys_get_temp_dir() . '/eemts-zip-test-' . bin2hex( random_bytes( 4 ) );
		$root          = dirname( __DIR__, 3 );

		$zip_path = eemts_zip_build( $root . '/eemts-ministry-tracker', $this->scratch );
		$this->assertSame( 'eemts-ministry-tracker-v' . EEMTS_VERSION . '.zip', basename( $zip_path ) );

		$zip = new \ZipArchive();
		$this->assertTrue( $zip->open( $zip_path ) );
		$names = [];
		$dirs  = [];
		for ( $i = 0; $i < $zip->numFiles; $i++ ) {
			$entry = (string) $zip->getNameIndex( $i );
			$this->assertStringNotContainsString( '\\', $entry, 'ZIP entries must use forward slashes only.' );
			if ( str_ends_with( $entry, '/' ) ) {
				$dirs[] = $entry;
			} else {
				$names[] = $entry;
			}
		}
		$zip->close();

		$this->assertCount( EEMTS_ZIP_EXPECTED_FILES, $names );
		$this->assertContains( 'eemts-ministry-tracker/', $dirs );
		$this->assertContains( 'eemts-ministry-tracker/assets/', $dirs );
		$this->assertContains( 'eemts-ministry-tracker/assets/react/eemts-react.min.js', $names );
		$this->assertContains( 'eemts-ministry-tracker/assets/react/eemts-react.min.css', $names );
		foreach ( $names as $name ) {
			$this->assertStringStartsWith( 'eemts-ministry-tracker/', $name );
			$this->assertDoesNotMatchRegularExpression( '#/(tests|vendor|node_modules|\.phpunit\.cache)/|composer\.(json|lock)$|phpunit\.xml#i', $name );
		}
		$this->assertContains( 'eemts-ministry-tracker/eemts-ministry-tracker.php', $names );

		// The build already self-checked the archive; run the check again on the final file.
		eemts_zip_verify( $zip_path, eemts_zip_collect_files( $root . '/eemts-ministry-tracker' ) );
		$this->assertFileDoesNotExist( $zip_path . '.tmp' );
	}

	/**
	 * Writes two source files and a ZIP of them; returns [ zip path, [ entry => source path ] ].
	 *
	 * @return array{0: string, 1: array<string, string>}
	 */
	private function small_archive(): array {
		if ( ! class_exists( \ZipArchive::class ) ) {
			$this->markTestSkipped( 'zip extension is not enabled.' );
		}
		$this->scratch = sys_get_temp_dir() . '/eemts-zip-test-' . bin2hex( random_bytes( 4 ) );
		mkdir( $this->scratch . '/src', 0777, true );
		$files = [
			'eemts-ministry-tracker/a.php' => $this->scratch . '/src/a.php',
			'eemts-ministry-tracker/b.php' => $this->scratch . '/src/b.php',
		];
		file_put_contents( $files['eemts-ministry-tracker/a.php'], str_repeat( "<?php // first file\n", 200 ) );
		file_put_contents( $files['eemts-ministry-tracker/b.php'], str_repeat( "<?php // second file\n", 200 ) );

		$zip_path = $this->scratch . '/test.zip';
		$zip      = new \ZipArchive();
		$zip->open( $zip_path, \ZipArchive::CREATE | \ZipArchive::OVERWRITE );
		$zip->addEmptyDir( 'eemts-ministry-tracker' );
		foreach ( $files as $entry => $abs ) {
			$zip->addFile( $abs, $entry );
		}
		$zip->close();
		return [ $zip_path, $files ];
	}

	/** Overwrites bytes of a file in place. */
	private function patch_bytes( string $path, int $offset, string $bytes ): void {
		$data = (string) file_get_contents( $path );
		file_put_contents( $path, substr_replace( $data, $bytes, $offset, strlen( $bytes ) ) );
	}

	/** Offset of the local file header of the n-th file entry (0-based) in the archive. */
	private function local_header_offset( string $path, int $n ): int {
		$data = (string) file_get_contents( $path );
		$pos  = -1;
		for ( $i = 0; $i <= $n + 1; $i++ ) { // +1 skips the directory entry, which is written first.
			$pos = strpos( $data, "PK\x03\x04", $pos + 1 );
		}
		return (int) $pos;
	}

	private function assert_self_check_fails( string $zip_path, array $files, string $why ): void {
		try {
			eemts_zip_verify( $zip_path, $files );
			$this->fail( 'The self-check should have rejected the archive: ' . $why );
		} catch ( \RuntimeException $e ) {
			$this->assertStringContainsString( 'ZIP self-check failed', $e->getMessage(), $why );
		}
	}

	public function test_self_check_accepts_a_sound_archive(): void {
		[ $zip_path, $files ] = $this->small_archive();
		eemts_zip_verify( $zip_path, $files );
		$this->addToAssertionCount( 1 );
	}

	public function test_self_check_rejects_a_local_header_whose_size_disagrees(): void {
		// The 6.9.3 upload failure: one entry's local header gave a different size, so PclZip lost its place.
		[ $zip_path, $files ] = $this->small_archive();
		$this->patch_bytes( $zip_path, $this->local_header_offset( $zip_path, 0 ) + 18, pack( 'V', 7 ) );
		$this->assert_self_check_fails( $zip_path, $files, 'local compressed size changed' );
	}

	public function test_self_check_rejects_a_missing_local_header(): void {
		[ $zip_path, $files ] = $this->small_archive();
		$this->patch_bytes( $zip_path, $this->local_header_offset( $zip_path, 1 ), 'XXXX' );
		$this->assert_self_check_fails( $zip_path, $files, 'local header signature destroyed' );
	}

	public function test_self_check_rejects_damaged_file_data(): void {
		[ $zip_path, $files ] = $this->small_archive();
		$this->patch_bytes( $zip_path, $this->local_header_offset( $zip_path, 1 ) - 20, "\xFF\xFF\xFF\xFF" ); // Inside a.php's data.
		$this->assert_self_check_fails( $zip_path, $files, 'compressed data damaged' );
	}

	public function test_self_check_rejects_a_file_that_differs_from_its_source(): void {
		[ $zip_path, $files ] = $this->small_archive();
		file_put_contents( $files['eemts-ministry-tracker/b.php'], '<?php // changed after packaging' );
		$this->assert_self_check_fails( $zip_path, $files, 'source changed' );
	}

	public function test_self_check_rejects_missing_or_extra_files(): void {
		[ $zip_path, $files ] = $this->small_archive();
		$this->assert_self_check_fails( $zip_path, $files + [ 'eemts-ministry-tracker/c.php' => $files['eemts-ministry-tracker/a.php'] ], 'file missing from archive' );
		$this->assert_self_check_fails( $zip_path, array_slice( $files, 0, 1, true ), 'extra file in archive' );
	}

	/** A minimal but valid PNG of the given size (getimagesize reads it from the IHDR chunk). */
	private static function png( int $w, int $h ): string {
		$chunk = static fn ( string $type, string $data ): string => pack( 'N', strlen( $data ) ) . $type . $data . pack( 'N', crc32( $type . $data ) );
		$rows  = str_repeat( "\0" . str_repeat( "\0", $w ), $h ); // Filter byte + one grey byte per pixel.
		return "\x89PNG\r\n\x1a\n"
			. $chunk( 'IHDR', pack( 'NNCCCCC', $w, $h, 8, 0, 0, 0, 0 ) )
			. $chunk( 'IDAT', (string) gzcompress( $rows ) )
			. $chunk( 'IEND', '' );
	}

	/** A plugin folder whose assets/icons/ holds a valid set; returns the plugin path. */
	private function plugin_with_icons(): string {
		$this->scratch = sys_get_temp_dir() . '/eemts-zip-test-' . bin2hex( random_bytes( 4 ) );
		$plugin        = $this->scratch . '/eemts-ministry-tracker';
		mkdir( $plugin . '/assets/icons', 0777, true );
		$sizes = [
			'ee-badge.png'        => [ 250, 250 ],
			'ee-emblem-dark.png'  => [ 250, 250 ],
			'ee-emblem-light.png' => [ 250, 250 ],
			'ee-logo-dark.png'    => [ 360, 84 ],
			'ee-logo-light.png'   => [ 250, 250 ],
			'eemts-icon-192.png'  => [ 192, 192 ],
			'eemts-icon-512.png'  => [ 512, 512 ],
		];
		foreach ( $sizes as $name => [ $w, $h ] ) {
			file_put_contents( "{$plugin}/assets/icons/{$name}", self::png( $w, $h ) );
		}
		return $plugin;
	}

	private function assert_icons_rejected( string $plugin, string ...$expected ): void {
		try {
			eemts_zip_assert_icons( $plugin );
			$this->fail( 'The icon check should have failed.' );
		} catch ( \RuntimeException $e ) {
			foreach ( $expected as $text ) {
				$this->assertStringContainsString( $text, $e->getMessage() );
			}
		}
	}

	public function test_the_shipped_icons_pass_the_icon_check(): void {
		eemts_zip_assert_icons( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker' );
		$this->assertSame( 7, count( EEMTS_ZIP_ICONS ) );
	}

	public function test_replacement_icons_of_other_sizes_are_accepted(): void {
		$plugin = $this->plugin_with_icons();
		file_put_contents( $plugin . '/assets/icons/desktop.ini', '[.ShellClassInfo]' ); // Windows clutter is ignored.
		eemts_zip_assert_icons( $plugin );
		$this->addToAssertionCount( 1 );
	}

	public function test_an_added_or_renamed_icon_is_rejected_by_name(): void {
		$plugin = $this->plugin_with_icons();
		rename( $plugin . '/assets/icons/ee-badge.png', $plugin . '/assets/icons/real-badge.png' );
		$this->assert_icons_rejected( $plugin, 'real-badge.png is not one of the bundled icon names', 'ee-badge.png is missing' );
	}

	public function test_an_icon_name_in_the_wrong_case_is_rejected(): void {
		$plugin = $this->plugin_with_icons();
		unlink( $plugin . '/assets/icons/ee-logo-light.png' );
		file_put_contents( $plugin . '/assets/icons/EE-Logo-Light.png', self::png( 250, 250 ) );
		$this->assert_icons_rejected( $plugin, 'ee-logo-light.png is missing', 'EE-Logo-Light.png is not one of' );
	}

	public function test_a_renamed_jpeg_is_rejected(): void {
		$plugin = $this->plugin_with_icons();
		file_put_contents( $plugin . '/assets/icons/ee-logo-dark.png', "\xFF\xD8\xFF\xE0\0\x10JFIF\0" . str_repeat( "\0", 64 ) );
		$this->assert_icons_rejected( $plugin, 'ee-logo-dark.png is not a real PNG' );
	}

	public function test_icon_shapes_are_enforced(): void {
		$plugin = $this->plugin_with_icons();
		file_put_contents( $plugin . '/assets/icons/ee-badge.png', self::png( 250, 200 ) );
		file_put_contents( $plugin . '/assets/icons/eemts-icon-192.png', self::png( 200, 200 ) );
		file_put_contents( $plugin . '/assets/icons/eemts-icon-512.png', self::png( 512, 500 ) );
		$this->assert_icons_rejected(
			$plugin,
			'ee-badge.png must be square, but it is 250x200',
			'eemts-icon-192.png must be exactly 192x192 pixels, but it is 200x200',
			'eemts-icon-512.png must be exactly 512x512 pixels, but it is 512x500'
		);
	}

	public function test_structure_walk_matches_pclzip_rules(): void {
		[ $zip_path ] = $this->small_archive();
		$fail         = static function ( string $why ): never {
			throw new \RuntimeException( $why );
		};

		eemts_zip_verify_structure( $zip_path, $fail );

		$sound = (string) file_get_contents( $zip_path );
		$cases = [
			'unexpected bytes after'     => $sound . 'trailing',
			'disagree'                   => substr_replace( $sound, pack( 'V', 7 ), $this->local_header_offset( $zip_path, 0 ) + 18, 4 ),
			'no local file header'       => substr_replace( $sound, 'XXXX', $this->local_header_offset( $zip_path, 1 ), 4 ),
			'no end-of-central-directory' => str_replace( "PK\x05\x06", 'XXXX', $sound ),
		];
		foreach ( $cases as $expected => $bytes ) {
			file_put_contents( $zip_path, $bytes );
			try {
				eemts_zip_verify_structure( $zip_path, $fail );
				$this->fail( "Structure walk accepted a broken archive ({$expected})." );
			} catch ( \RuntimeException $e ) {
				$this->assertStringContainsString( $expected, $e->getMessage() );
			}
		}
	}

	public function test_build_fails_when_file_count_drifts(): void {
		$this->scratch = sys_get_temp_dir() . '/eemts-zip-test-' . bin2hex( random_bytes( 4 ) );
		$this->expectException( \RuntimeException::class );
		$this->expectExceptionMessage( sprintf( 'Expected %d files but found %d', EEMTS_ZIP_EXPECTED_FILES - 1, EEMTS_ZIP_EXPECTED_FILES ) );
		eemts_zip_build( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker', $this->scratch, EEMTS_ZIP_EXPECTED_FILES - 1 );
	}

	public function test_missing_or_development_react_bundle_blocks_the_build(): void {
		$this->scratch = sys_get_temp_dir() . '/eemts-zip-test-' . bin2hex( random_bytes( 4 ) );
		$plugin        = $this->scratch . '/eemts-ministry-tracker';
		mkdir( $plugin . '/assets/react', 0777, true );

		try {
			eemts_zip_assert_react_bundle( $plugin );
			$this->fail( 'A missing bundle must block the build.' );
		} catch ( \RuntimeException $e ) {
			$this->assertStringContainsString( 'React bundle missing', $e->getMessage() );
		}

		file_put_contents( $plugin . '/assets/react/eemts-react.min.js', "window.EEMTS_React = { build: \"development\" };" );
		try {
			eemts_zip_assert_react_bundle( $plugin );
			$this->fail( 'A development bundle must block the build.' );
		} catch ( \RuntimeException $e ) {
			$this->assertStringContainsString( 'development build', $e->getMessage() );
		}

		file_put_contents( $plugin . '/assets/react/eemts-react.min.js', 'window.EEMTS_React={build:`production`};' );
		eemts_zip_assert_react_bundle( $plugin );
		$this->addToAssertionCount( 1 );
	}

	public function test_dev_files_dropped_into_the_plugin_folder_are_not_packaged(): void {
		$this->scratch = sys_get_temp_dir() . '/eemts-zip-test-' . bin2hex( random_bytes( 4 ) );
		$plugin        = $this->scratch . '/eemts-ministry-tracker';
		mkdir( $plugin . '/includes', 0777, true );
		mkdir( $plugin . '/tests', 0777, true );
		mkdir( $plugin . '/vendor/bin', 0777, true );
		file_put_contents( $plugin . "/eemts-ministry-tracker.php", "<?php define( 'EEMTS_VERSION', '1.2.3' );" );
		file_put_contents( $plugin . '/includes/A.php', '<?php' );
		file_put_contents( $plugin . '/tests/ATest.php', '<?php' );
		file_put_contents( $plugin . '/vendor/bin/phpunit', '#!' );
		file_put_contents( $plugin . '/composer.json', '{}' );

		$this->assertSame(
			[ 'eemts-ministry-tracker/eemts-ministry-tracker.php', 'eemts-ministry-tracker/includes/A.php' ],
			array_keys( eemts_zip_collect_files( $plugin ) )
		);
	}
}
