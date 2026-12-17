<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Pwa;

use Brain\Monkey\Functions;
use EEMTS\Pwa\PwaHandler;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\RunInSeparateProcess;

final class PwaHandlerTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		Functions\stubs(
			[
				'get_pages' => [],
				'esc_js'    => static fn ( $text ): string => addslashes( (string) $text ),
			]
		);
	}

	#[RunInSeparateProcess]
	public function test_service_worker_defines_geo_cache_and_registers_topojson_route_before_assets(): void {
		ob_start();
		try {
			self::callPrivate( PwaHandler::class, 'serve_service_worker' );
			$sw = (string) ob_get_contents();
		} finally {
			ob_end_clean();
		}

		$this->assertStringContainsString( "const EEMTS_GEO_CACHE = 'eemts-geo-v" . EEMTS_VERSION . "';", $sw );
		$this->assertStringContainsString( 'const keep = new Set([EEMTS_CACHE, EEMTS_CDN_CACHE, EEMTS_API_CACHE, EEMTS_GEO_CACHE]);', $sw );

		$topoPatternPos  = strpos( $sw, '/\\/assets\\/geo\\/.*\\.topo\\.json$/i' );
		$assetsBranchPos = strpos( $sw, "url.pathname.includes('/assets/')" );
		$this->assertNotFalse( $topoPatternPos, 'Expected TopoJSON cache handler in service worker.' );
		$this->assertNotFalse( $assetsBranchPos, 'Expected generic /assets/ handler in service worker.' );
		$this->assertLessThan( $assetsBranchPos, $topoPatternPos, 'TopoJSON handler must run before the generic /assets/ handler.' );
		$this->assertStringContainsString( 'caches.open(EEMTS_GEO_CACHE)', $sw );
	}
}
