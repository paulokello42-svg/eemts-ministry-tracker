<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use Brain\Monkey\Functions;
use EEMTS\Api\RestRoutes;
use EEMTS\Auth\SessionManager;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * 6.9.6 (audit P2-2): per-user limits on expensive signed-in routes.
 */
final class UserRateLimitTest extends TestCase {

	private const TOKEN = 'rate-limit-token-1';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubTransients();
		$_SERVER['REMOTE_ADDR'] = '203.0.113.9';
	}

	private function signIn( string $email ): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', self::TOKEN ) => $email ] );
	}

	private static function req( string $method, string $route ): \WP_REST_Request {
		return new \WP_REST_Request( $method, $route );
	}

	/** @return array<string, array{string, string, string}> */
	public static function routes(): array {
		return [
			'translate'        => [ 'POST', '/eemts/v1/translate', 'translate' ],
			'story save'       => [ 'POST', '/eemts/v1/stories/workshop/WS-2026-001', 'story_save' ],
			'drive sync'       => [ 'POST', '/eemts/v1/stories/implementation/IM-7/sync-drive', 'drive_sync' ],
			'drive sync all'   => [ 'POST', '/eemts/v1/stories/sync-all-drive', 'drive_all' ],
			'bug report'       => [ 'POST', '/eemts/v1/support/bug-report', 'bug_report' ],
			'user support'     => [ 'POST', '/eemts/v1/admin/users/12/support', 'user_support' ],
			'generic write'    => [ 'DELETE', '/eemts/v1/records/5', 'write' ],
			'generic put'      => [ 'PUT', '/eemts/v1/workshops/9', 'write' ],
			'read'             => [ 'GET', '/eemts/v1/data', '' ],
			'telemetry exempt' => [ 'POST', '/eemts/v1/telemetry/batch', '' ],
			'client log'       => [ 'POST', '/eemts/v1/logs/client', '' ],
			'heartbeat'        => [ 'POST', '/eemts/v1/auth/heartbeat', '' ],
			'other plugin'     => [ 'POST', '/wp/v2/posts', '' ],
		];
	}

	#[DataProvider( 'routes' )]
	public function test_each_route_maps_to_the_expected_rule( string $method, string $route, string $rule ): void {
		$this->assertSame( $rule, RestRoutes::rate_limit_rule_for( $method, $route ) );
	}

	public function test_a_user_is_stopped_with_429_after_the_limit_and_others_are_not(): void {
		$this->signIn( 'a@example.org' );
		for ( $i = 0; $i < 3; $i++ ) {
			$this->assertNull( RestRoutes::enforce_user_rate_limits( null, null, self::req( 'POST', '/eemts/v1/stories/sync-all-drive' ) ) );
		}
		$blocked = RestRoutes::enforce_user_rate_limits( null, null, self::req( 'POST', '/eemts/v1/stories/sync-all-drive' ) );
		$this->assertInstanceOf( \WP_Error::class, $blocked );
		$this->assertSame( 'eemts_rate_limited', $blocked->get_error_code() );
		$this->assertSame( 429, $blocked->get_error_data()['status'] );
		$this->assertGreaterThan( 0, $blocked->get_error_data()['retryAfter'] );

		// A different user has a separate allowance.
		self::resetPluginStaticState();
		$this->signIn( 'b@example.org' );
		$this->assertNull( RestRoutes::enforce_user_rate_limits( null, null, self::req( 'POST', '/eemts/v1/stories/sync-all-drive' ) ) );
	}

	public function test_signed_out_requests_are_counted_by_ip(): void {
		for ( $i = 0; $i < 10; $i++ ) {
			RestRoutes::enforce_user_rate_limits( null, null, self::req( 'POST', '/eemts/v1/support/bug-report' ) );
		}
		$this->assertInstanceOf( \WP_Error::class, RestRoutes::enforce_user_rate_limits( null, null, self::req( 'POST', '/eemts/v1/support/bug-report' ) ) );
		$_SERVER['REMOTE_ADDR'] = '198.51.100.4';
		$this->assertNull( RestRoutes::enforce_user_rate_limits( null, null, self::req( 'POST', '/eemts/v1/support/bug-report' ) ) );
	}

	public function test_public_auth_routes_and_earlier_errors_pass_through(): void {
		foreach ( [ '/eemts/v1/auth/login/initiate', '/eemts/v1/auth/pin/verify', '/eemts/v1/auth/otp/request' ] as $route ) {
			$this->assertNull( RestRoutes::enforce_user_rate_limits( null, null, self::req( 'POST', $route ) ) );
		}
		$this->assertSame( [], $this->transients );
		$earlier = new \WP_Error( 'x', 'y' );
		$this->assertSame( $earlier, RestRoutes::enforce_user_rate_limits( $earlier, null, self::req( 'POST', '/eemts/v1/translate' ) ) );
	}

	public function test_the_filter_can_switch_a_limit_off(): void {
		Functions\when( 'apply_filters' )->alias( static fn ( $hook, $value, $name = '' ) => 'eemts_user_rate_limit' === $hook ? 0 : $value );
		$this->signIn( 'a@example.org' );
		for ( $i = 0; $i < 5; $i++ ) {
			$this->assertNull( RestRoutes::enforce_user_rate_limits( null, null, self::req( 'POST', '/eemts/v1/stories/sync-all-drive' ) ) );
		}
	}
}
