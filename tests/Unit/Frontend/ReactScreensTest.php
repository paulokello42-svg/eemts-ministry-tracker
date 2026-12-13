<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Frontend;

use Brain\Monkey\Filters;
use EEMTS\Frontend\ReactScreens;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * Screen-by-screen React switchboard: which panes React renders, and when the bundle is loaded.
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

	public function test_nothing_is_enabled_by_default_and_no_tags_are_printed(): void {
		$this->assertSame( [], ReactScreens::enabled_screens() );
		$this->assertSame( [], ReactScreens::active_screens() );
		$this->assertSame( '', ReactScreens::style_tag() );
		$this->assertSame( '', ReactScreens::script_tag() );
		$this->assertSame( [], ReactScreens::precache_urls() );
		$this->assertSame( [ 'screens' => [], 'available' => true ], ReactScreens::client_config() );
	}

	public function test_site_option_enables_screens_in_canonical_order_and_drops_unknown_ids(): void {
		$this->options['eemts_react_screens'] = [ 'stories', 'WORKSHOPS', 'galaxy', 'stories', 42, '<script>' ];
		$this->assertSame( [ 'workshops', 'stories' ], ReactScreens::enabled_screens() );
	}

	public function test_corrupt_option_is_ignored(): void {
		$this->options['eemts_react_screens'] = 'workshops';
		$this->assertSame( [], ReactScreens::enabled_screens() );
	}

	public function test_filter_can_enable_screens(): void {
		Filters\expectApplied( 'eemts_react_screens' )->once()->andReturn( [ 'calendar' ] );
		$this->assertSame( [ 'calendar' ], ReactScreens::enabled_screens() );
	}

	public static function previews(): array {
		return [
			'one screen'        => [ 'workshops', [ 'workshops' ] ],
			'several, spaced'   => [ ' stories , workshops ', [ 'workshops', 'stories' ] ],
			'all'               => [ 'ALL', ReactScreens::SCREENS ],
			'off'               => [ 'off', [] ],
			'zero'              => [ '0', [] ],
			'junk'              => [ '"><script>alert(1)</script>', [] ],
		];
	}

	#[DataProvider( 'previews' )]
	public function test_query_preview_overrides_the_site_setting( string $param, array $expected ): void {
		$this->options['eemts_react_screens'] = [ 'calendar' ];
		$_GET['eemts_react']                  = $param;
		$this->assertSame( $expected, ReactScreens::screens_for_request() );
	}

	public function test_array_query_parameter_is_ignored(): void {
		$this->options['eemts_react_screens'] = [ 'calendar' ];
		$_GET['eemts_react']                  = [ 'workshops' ];
		$this->assertSame( [ 'calendar' ], ReactScreens::screens_for_request() );
	}

	public function test_enabled_screen_prints_versioned_escaped_tags_and_precaches_the_bundle(): void {
		$this->options['eemts_react_screens'] = [ 'workshops' ];

		$this->assertMatchesRegularExpression( '#^<link href="https?://[^"]+/assets/react/eemts-react\.min\.css\?ver=' . preg_quote( EEMTS_VERSION, '#' ) . '\.\d+" rel="stylesheet">\n$#', ReactScreens::style_tag() );
		$this->assertMatchesRegularExpression( '#^<script src="https?://[^"]+/assets/react/eemts-react\.min\.js\?ver=' . preg_quote( EEMTS_VERSION, '#' ) . '\.\d+"></script>\n$#', ReactScreens::script_tag() );
		$this->assertCount( 2, ReactScreens::precache_urls() );
		$this->assertSame( [ 'screens' => [ 'workshops' ], 'available' => true ], ReactScreens::client_config() );
	}

	public function test_preview_alone_does_not_precache_for_everyone(): void {
		$_GET['eemts_react'] = 'workshops';
		$this->assertNotSame( '', ReactScreens::script_tag() );
		$this->assertSame( [], ReactScreens::precache_urls() );
	}
}
