<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use Brain\Monkey\Functions;
use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Tests\TestCase;

/**
 * 6.9.6 (audit P2-1): only people who manage a governance scope may change its featured stories,
 * and only stories from inside that scope can be featured there.
 */
final class FeaturedStoryScopeTest extends TestCase {

	private const EMAIL = 'nd@example.org';
	private const TOKEN = 'featured-token-1';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubTransients();
		Functions\stubs( [ 'current_time' => '2026-12-14 10:00:00', 'wp_kses_post' => static fn ( $s ) => (string) $s ] );
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', self::TOKEN ) => self::EMAIL ] );
	}

	private static function context( array $ctx ): void {
		$ctx += [ 'email' => self::EMAIL, 'name' => 'Nation Director', 'role' => 'National Director', 'userId' => 4 ];
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [ self::EMAIL => $ctx ] );
	}

	private static function toggle( array $body ): \WP_REST_Response {
		$r = new \WP_REST_Request( 'POST', '/eemts/v1/governance/featured-story' );
		$r->set_json_params( $body );
		return RestRoutes::handle_toggle_featured_story( $r );
	}

	private function storyIn( string $nation, string $region = 'East Africa', string $continent = 'Africa' ): void {
		$this->wpdb->on( 'get_row', '/SELECT record_type, record_code FROM wp_eemts_stories/', [ 'record_type' => 'workshop', 'record_code' => 'WS-1' ] );
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_workshops rec/', [ 'nation' => $nation, 'region' => $region, 'continent' => $continent ] );
	}

	private function profileWrites(): array {
		return array_values(
			array_filter(
				$this->wpdb->writes(),
				static fn ( array $c ): bool => 'wp_eemts_scope_profiles' === $c['query']
			)
		);
	}

	public function test_a_user_outside_the_scope_is_refused_and_nothing_is_written(): void {
		self::context( [ 'ndNations' => [ 'Kenya' ] ] );
		$this->storyIn( 'Uganda' );
		$res = self::toggle( [ 'scopeType' => 'nation', 'scopeKey' => 'Uganda', 'storyId' => 12 ] );
		$this->assertSame( 403, $res->get_status() );
		$this->assertSame( [], $this->profileWrites() );
	}

	public function test_a_manager_can_feature_a_story_from_their_scope(): void {
		self::context( [ 'ndNations' => [ 'Kenya' ] ] );
		$this->storyIn( 'Kenya' );
		$res = self::toggle( [ 'scopeType' => 'nation', 'scopeKey' => 'kenya', 'storyId' => 12 ] );
		$this->assertSame( 200, $res->get_status() );
		$this->assertSame( [ 'featured' => true, 'storyId' => 12 ], $res->get_data() );
		$writes = $this->profileWrites();
		$this->assertCount( 1, $writes );
		$this->assertSame( '[12]', $writes[0]['args'][0]['featured_story_ids_json'] );
	}

	public function test_a_story_from_another_nation_cannot_be_featured_on_mine(): void {
		self::context( [ 'ndNations' => [ 'Kenya' ] ] );
		$this->storyIn( 'Tanzania' );
		$res = self::toggle( [ 'scopeType' => 'nation', 'scopeKey' => 'Kenya', 'storyId' => 12 ] );
		$this->assertSame( 403, $res->get_status() );
		$this->assertSame( [], $this->profileWrites() );
	}

	public function test_a_manager_can_unfeature_a_story_already_on_the_list(): void {
		self::context( [ 'ndNations' => [ 'Kenya' ] ] );
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_scope_profiles/', [ 'id' => 3, 'featured_story_ids_json' => '[12,40]' ] );
		$res = self::toggle( [ 'scopeType' => 'nation', 'scopeKey' => 'Kenya', 'storyId' => 12 ] );
		$this->assertSame( 200, $res->get_status() );
		$this->assertFalse( $res->get_data()['featured'] );
		$this->assertSame( '[40]', $this->profileWrites()[0]['args'][0]['featured_story_ids_json'] );
	}

	public function test_bad_input_is_rejected(): void {
		self::context( [ 'isAdmin' => true ] );
		$this->assertSame( 400, self::toggle( [ 'scopeType' => 'planet', 'scopeKey' => 'Earth', 'storyId' => 1 ] )->get_status() );
		$this->assertSame( 400, self::toggle( [ 'scopeType' => 'nation', 'scopeKey' => '', 'storyId' => 1 ] )->get_status() );
		$this->assertSame( 400, self::toggle( [ 'scopeType' => 'nation', 'scopeKey' => 'Kenya', 'storyId' => 0 ] )->get_status() );
	}

	public function test_story_scope_matching(): void {
		$this->storyIn( 'Kenya', 'East Africa', 'Africa' );
		$this->assertTrue( RestRoutes::story_belongs_to_scope( 1, 'region', 'east africa' ) );
		$this->assertTrue( RestRoutes::story_belongs_to_scope( 1, 'continent', 'Africa' ) );
		$this->assertFalse( RestRoutes::story_belongs_to_scope( 1, 'continent', 'Europe' ) );
		$this->assertTrue( RestRoutes::story_belongs_to_scope( 1, 'global', 'Global' ) );
	}

	public function test_a_missing_story_belongs_nowhere(): void {
		$this->assertFalse( RestRoutes::story_belongs_to_scope( 99, 'global', 'Global' ) );
	}
}
