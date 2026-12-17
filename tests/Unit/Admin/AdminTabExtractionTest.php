<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Admin;

use EEMTS\Admin\AdminMenu;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * Verifies that all 14 WP Admin tabs live as dedicated autoloadable classes under
 * EEMTS\Admin\Tabs\* with public static render() methods and clean delegation from AdminMenu.
 */
final class AdminTabExtractionTest extends TestCase {

	/** @return array<string, array{0: string, 1: class-string}> */
	public static function tabClasses(): array {
		return [
			'overview'    => [ 'OverviewTab', \EEMTS\Admin\Tabs\OverviewTab::class ],
			'analytics'   => [ 'AnalyticsTab', \EEMTS\Admin\Tabs\AnalyticsTab::class ],
			'branding'    => [ 'BrandingTab', \EEMTS\Admin\Tabs\BrandingTab::class ],
			'programs'    => [ 'ProgramsTab', \EEMTS\Admin\Tabs\ProgramsTab::class ],
			'geography'   => [ 'GeographyTab', \EEMTS\Admin\Tabs\GeographyTab::class ],
			'users'       => [ 'UsersTab', \EEMTS\Admin\Tabs\UsersTab::class ],
			'inventory'   => [ 'InventoryTab', \EEMTS\Admin\Tabs\InventoryTab::class ],
			'importer'    => [ 'ImporterTab', \EEMTS\Admin\Tabs\ImporterTab::class ],
			'mail'        => [ 'MailTab', \EEMTS\Admin\Tabs\MailTab::class ],
			'templates'   => [ 'TemplatesTab', \EEMTS\Admin\Tabs\TemplatesTab::class ],
			'translation' => [ 'TranslationTab', \EEMTS\Admin\Tabs\TranslationTab::class ],
			'backup'      => [ 'BackupTab', \EEMTS\Admin\Tabs\BackupTab::class ],
			'logs'        => [ 'LogsTab', \EEMTS\Admin\Tabs\LogsTab::class ],
			'diagnostics' => [ 'DiagnosticsTab', \EEMTS\Admin\Tabs\DiagnosticsTab::class ],
		];
	}

	#[DataProvider( 'tabClasses' )]
	public function test_extracted_tab_class_exists_and_exposes_static_render( string $shortName, string $fqcn ): void {
		$root    = dirname( __DIR__, 3 );
		$tabPath = $root . '/eemts-ministry-tracker/includes/Admin/Tabs/' . $shortName . '.php';
		$this->assertFileExists( $tabPath );
		$this->assertTrue( class_exists( $fqcn ), "{$fqcn} must be autoloadable." );

		$ref = new \ReflectionMethod( $fqcn, 'render' );
		$this->assertTrue( $ref->isPublic(), "{$fqcn}::render() must be public." );
		$this->assertTrue( $ref->isStatic(), "{$fqcn}::render() must be static." );
		$ret = $ref->getReturnType();
		$this->assertNotNull( $ret );
		$this->assertSame( 'void', (string) $ret );
	}

	public function test_tabs_directory_has_index_guard_and_admin_menu_delegates_to_every_tab(): void {
		$root = dirname( __DIR__, 3 );
		$this->assertFileExists( $root . '/eemts-ministry-tracker/includes/Admin/Tabs/index.php' );

		$adminMenuSrc = (string) file_get_contents( $root . '/eemts-ministry-tracker/includes/Admin/AdminMenu.php' );
		foreach ( self::tabClasses() as $slug => [ $shortName ] ) {
			$this->assertStringContainsString(
				"Tabs\\{$shortName}::render(",
				$adminMenuSrc,
				"AdminMenu::render_page() must delegate '{$slug}' to Tabs\\{$shortName}::render()."
			);
		}
		$this->assertLessThan( 1800, substr_count( $adminMenuSrc, "\n" ), 'AdminMenu.php should remain lean after tab extraction.' );
		$this->assertTrue( method_exists( AdminMenu::class, 'post_run_data_import' ) );
		$this->assertTrue( method_exists( AdminMenu::class, 'post_cleanup_zero_inventory' ) );
	}
}
