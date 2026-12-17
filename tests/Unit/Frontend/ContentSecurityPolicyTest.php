<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Frontend;

use EEMTS\Frontend\ReactScreens;
use EEMTS\Tests\TestCase;

/**
 * 6.9.6 (audit P2-3): the portal shell sends a script-src with a per-request nonce, plus img-src and
 * connect-src allowlists.
 */
final class ContentSecurityPolicyTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
	}

	/** @return array<string, list<string>> */
	private static function parse( string $csp ): array {
		$out = [];
		foreach ( explode( ';', $csp ) as $d ) {
			$parts = preg_split( '/\s+/', trim( $d ) );
			$out[ (string) array_shift( $parts ) ] = $parts;
		}
		return $out;
	}

	public function test_scripts_are_limited_to_known_sources_and_the_nonce(): void {
		$csp = self::parse( ReactScreens::content_security_policy( 'abc123' ) );
		$this->assertSame(
			[ "'self'", "'nonce-abc123'", 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/', 'https://accounts.google.com/gsi/client', 'https://portal.example.org' ],
			$csp['script-src']
		);
		$this->assertNotContains( "'unsafe-inline'", $csp['script-src'] );
		$this->assertNotContains( "'unsafe-eval'", $csp['script-src'] );
		$this->assertSame( [ "'none'" ], $csp['object-src'] );
		$this->assertSame( [ "'self'" ], $csp['frame-ancestors'] );
		$this->assertSame( [ "'self'" ], $csp['base-uri'] );
	}

	public function test_images_and_connections_are_allowlisted(): void {
		$csp = self::parse(
			ReactScreens::content_security_policy(
				'n',
				[ 'https://cdn.example.net/logo.png', '', '/relative.png', 'javascript:alert(1)', 'https://cdn.example.net/icon.png' ],
				'https://api.example.org/wp-json/eemts/v1'
			)
		);
		$this->assertContains( 'https://flagcdn.com', $csp['img-src'] );
		$this->assertContains( 'https://cdn.example.net', $csp['img-src'] );
		$this->assertContains( 'https://api.example.org', $csp['img-src'] );
		$this->assertSame( 1, count( array_keys( $csp['img-src'], 'https://cdn.example.net', true ) ) );
		$this->assertNotContains( 'https:', $csp['img-src'] );
		$this->assertNotContains( '*', $csp['img-src'] );
		$this->assertContains( 'https://portal.example.org', $csp['connect-src'] );
		$this->assertSame( [ "'self'", 'https://accounts.google.com/gsi/', 'https://portal.example.org', 'https://api.example.org' ], $csp['connect-src'] );
	}

	public function test_url_origin(): void {
		$this->assertSame( 'https://a.example.org', ReactScreens::url_origin( 'HTTPS://A.example.org/x/y?z=1' ) );
		$this->assertSame( 'http://localhost:8888', ReactScreens::url_origin( 'http://localhost:8888/wp' ) );
		$this->assertSame( '', ReactScreens::url_origin( 'data:image/png;base64,xx' ) );
		$this->assertSame( '', ReactScreens::url_origin( '//no-scheme.example.org/a' ) );
	}

	public function test_the_nonce_is_stable_per_request_and_header_safe(): void {
		$n = ReactScreens::csp_nonce();
		$this->assertSame( $n, ReactScreens::csp_nonce() );
		$this->assertMatchesRegularExpression( '/^[A-Za-z0-9_-]{24}$/', $n );
	}

	public function test_every_script_tag_in_the_shell_carries_the_nonce_and_no_inline_handlers(): void {
		$shell = (string) file_get_contents( EEMTS_PLUGIN_DIR . 'templates/portal-shell.php' );
		$markup = (string) preg_replace( '/<!--.*?-->/s', '', $shell );
		preg_match_all( '/<script\b.*$/mi', $markup, $m );
		$tags = $m[0];
		$this->assertCount( 2, $tags );
		foreach ( $tags as $tag ) {
			$this->assertStringContainsString( 'nonce="<?php echo esc_attr( $eemts_csp_nonce ); ?>"', $tag );
		}
		$this->assertStringContainsString( 'script_tag( $eemts_csp_nonce )', $shell );
		$this->assertDoesNotMatchRegularExpression( '/\son(click|error|load|change|submit|input)=/i', $shell );
		$this->assertStringContainsString( ' nonce="n0nce"', ReactScreens::script_tag( 'n0nce' ) );
	}
}
