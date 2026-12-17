<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use Brain\Monkey\Functions;
use EEMTS\Api\RestRoutes;
use EEMTS\Tests\TestCase;

/**
 * 6.11.1: per-user support actions from the portal Admin tab (resend welcome, PIN reset link,
 * Authenticator 2FA reset).
 */
final class UserSupportActionsTest extends TestCase {

	private static function source(): string {
		return (string) file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/Api/RestRoutes.php' );
	}

	private static function handler_body(): string {
		$src   = (string) file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/Api/Controllers/AdminApiController.php' );
		$start = strpos( $src, 'public static function handle_user_support(' );
		self::assertNotFalse( $start );
		$end = strpos( $src, 'public static function', $start + 10 );
		return substr( $src, $start, $end - $start );
	}

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		Functions\when( 'sanitize_key' )->alias( static fn ( $k ) => strtolower( preg_replace( '/[^a-z0-9_\-]/i', '', (string) $k ) ) );
	}

	private static function req( array $body ): \WP_REST_Request {
		$req = new \WP_REST_Request( 'POST', '/eemts/v1/admin/users/7/support' );
		$req->set_param( 'id', 7 );
		foreach ( $body as $k => $v ) {
			$req->set_param( $k, $v );
		}
		return $req;
	}

	public function test_an_unknown_action_is_rejected_before_any_lookup(): void {
		$this->assertNoDatabaseWrites();
		$res = RestRoutes::handle_user_support( self::req( [ 'action' => 'delete_everything' ] ) );
		$this->assertSame( 400, $res->get_status() );
	}

	public function test_an_inactive_or_missing_user_is_404(): void {
		$this->assertNoDatabaseWrites();
		$res = RestRoutes::handle_user_support( self::req( [ 'action' => 'reset_2fa' ] ) );
		$this->assertSame( 404, $res->get_status() );
	}

	public function test_the_route_is_for_user_managers_only(): void {
		$src = self::source();
		$this->assertMatchesRegularExpression(
			"#'/admin/users/\(\?P<id>\\\\d\+\)/support'.{0,400}'permission_callback' => \[ __CLASS__, 'require_user_manager' \]#s",
			$src
		);
	}

	public function test_non_admins_are_held_to_the_jurisdiction_ceiling_before_acting(): void {
		$body    = self::handler_body();
		$ceiling = strpos( $body, 'existing_user_within_ceiling( $target, $ctx )' );
		$this->assertNotFalse( $ceiling );
		foreach ( [ 'admin_reset_user_totp', 'send_pin_reset_link', 'issue_first_time_setup_link' ] as $call ) {
			$at = strpos( $body, $call );
			$this->assertNotFalse( $at, $call );
			$this->assertLessThan( $at, $ceiling, $call . ' runs after the ceiling check' );
		}
		$this->assertStringContainsString( 'is_active = 1', $body );
	}

	public function test_every_email_action_is_audited(): void {
		$body = self::handler_body();
		$this->assertStringContainsString( "'ADMIN_SEND_PIN_RESET'", $body );
		$this->assertStringContainsString( "'ADMIN_RESEND_WELCOME'", $body );
	}
}
