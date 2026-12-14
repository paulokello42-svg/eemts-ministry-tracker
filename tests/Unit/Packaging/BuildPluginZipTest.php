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
