<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Frontend;

use EEMTS\Frontend\ReactScreens;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * The React portal is the only portal UI: every screen and feature is always on, the bundle tags are
 * always printed, and nothing (a stale option, a filter, a ?eemts_react= link) can switch it to a
 * blank page.
 */
final class ReactScreensTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubOptions();
		if ( ! ReactScreens::bundle_available() ) {
			$this->markTestSkipped( 'React bundle not built: run `npm run build`.' );
		}
	}

	protected function tearDown(): void {
		unset( $_GET['eemts_react'] );
		parent::tearDown();
	}

	public function test_every_screen_and_feature_is_on(): void {
		$this->assertFalse( ReactScreens::has_saved_choice() );
		$this->assertSame( ReactScreens::all_ids(), ReactScreens::enabled_screens() );
		$this->assertContains( 'forms', ReactScreens::enabled_screens() );
		$this->assertSame( [ 'screens' => ReactScreens::all_ids(), 'available' => true ], ReactScreens::client_config() );
		$this->assertNotSame( '', ReactScreens::script_tag() );
		$this->assertNotEmpty( ReactScreens::chunk_files() );
		$this->assertCount( 2 + count( ReactScreens::chunk_files() ), ReactScreens::precache_urls() );
	}

	public static function stale_options(): array {
		return [
			'saved empty list' => [ [] ],
			'saved subset'     => [ [ 'workshops' ] ],
			'corrupt value'    => [ 'workshops' ],
		];
	}

	/**
	 * Before the legacy UI was retired an admin could save a subset, or nothing. Those choices would
	 * now mean empty tabs or a blank page with no sign-in, so they are ignored.
	 *
	 * @param mixed $saved
	 */
	#[DataProvider( 'stale_options' )]
	public function test_a_stale_saved_choice_is_reported_but_ignored( $saved ): void {
		$this->options['eemts_react_screens'] = $saved;
		$this->assertTrue( ReactScreens::has_saved_choice() );
		$this->assertSame( ReactScreens::all_ids(), ReactScreens::enabled_screens() );
		$this->assertSame( ReactScreens::all_ids(), ReactScreens::active_screens() );
		$this->assertNotSame( '', ReactScreens::style_tag() );
		$this->assertNotSame( '', ReactScreens::script_tag() );
		$this->assertNotSame( [], ReactScreens::precache_urls() );
	}

	public function test_clear_saved_choice_deletes_the_stale_option(): void {
		$this->options['eemts_react_screens'] = [];
		ReactScreens::clear_saved_choice();
		$this->assertFalse( ReactScreens::has_saved_choice() );
	}

	public function test_the_old_filter_cannot_switch_screens_off(): void {
		add_filter( 'eemts_react_screens', static fn (): array => [] );
		$this->assertSame( ReactScreens::all_ids(), ReactScreens::enabled_screens() );
	}

	public function test_every_screen_has_an_admin_label(): void {
		$this->assertSame( ReactScreens::all_ids(), array_keys( ReactScreens::LABELS ) );
	}

	public static function previews(): array {
		return [
			'off'   => [ 'off' ],
			'zero'  => [ '0' ],
			'one'   => [ 'workshops' ],
			'junk'  => [ '"><script>alert(1)</script>' ],
		];
	}

	/** A shared ?eemts_react=off link used to open a blank portal; the parameter no longer does anything. */
	#[DataProvider( 'previews' )]
	public function test_query_parameter_never_switches_screens_off( string $param ): void {
		$_GET['eemts_react'] = $param;
		$this->assertSame( ReactScreens::all_ids(), ReactScreens::active_screens() );
		$this->assertNotSame( '', ReactScreens::script_tag() );
	}

	public function test_prints_versioned_escaped_module_tags(): void {
		$this->assertMatchesRegularExpression( '#^<link href="https?://[^"]+/assets/react/eemts-react\.min\.css\?v=[a-f0-9]{10}" rel="stylesheet">\n$#', ReactScreens::style_tag() );
		$this->assertMatchesRegularExpression( '#^<script type="module" src="https?://[^"]+/assets/react/eemts-react\.min\.js\?v=[a-f0-9]{10}"></script>\n$#', ReactScreens::script_tag() );
		$this->assertStringNotContainsString( EEMTS_VERSION, ReactScreens::style_tag() );
		$this->assertStringNotContainsString( EEMTS_VERSION, ReactScreens::script_tag() );
	}

	public function test_chunk_file_names_carry_a_content_hash(): void {
		foreach ( ReactScreens::chunk_files() as $chunk ) {
			$this->assertMatchesRegularExpression( '#^assets/react/chunks/[a-z0-9-]+-[A-Za-z0-9_-]{8}\.min\.js$#', $chunk );
		}
	}
}
