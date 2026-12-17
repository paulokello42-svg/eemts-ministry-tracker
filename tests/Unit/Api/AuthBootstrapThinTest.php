<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use Brain\Monkey\Functions;
use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Tests\TestCase;

final class AuthBootstrapThinTest extends TestCase {

	private const TOKEN       = 'bootstrap-thin-token-1';
	private const ADMIN_EMAIL = 'admin@example.org';
	private const USER_EMAIL  = 'director@example.org';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubOptions();
		$this->stubTransients();
		Functions\stubs( [
			'wp_create_nonce'  => 'nonce-boot-123',
			'wp_cache_get'     => false,
			'wp_cache_set'     => true,
			'current_user_can' => false,
			'current_time'     => '2026-12-17 12:00:00',
			'wp_kses_post'     => static fn ( string $s ): string => $s,
		] );
	}

	private function signInAs( string $email, array $ctx ): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', self::TOKEN ) => $email ] );
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [ strtolower( $email ) => $ctx ] );
		$this->transients[ 'eemts_bt_tel_' . hash( 'sha256', $email ) ] = 1;
		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 1 ] );
	}

	private function stubScopedCounts( int $ws, int $im, int $st ): void {
		$this->wpdb->on( 'get_var', '/FROM wp_eemts_workshops WHERE/', (string) $ws );
		$this->wpdb->on( 'get_var', '/FROM wp_eemts_implementations WHERE/', (string) $im );
		$this->wpdb->on( 'get_var', '/FROM wp_eemts_stories WHERE/', (string) $st );
	}

	private function stubRollupSummary(): void {
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_rollup_monthly/', [
			'workshops_total'           => 2200,
			'workshops_completed'       => 2000,
			'workshops_cancelled'       => 50,
			'trainees_equipped'         => 18000,
			'churches_represented'      => 900,
			'tb_used'                   => 3500,
			'ab_used'                   => 15000,
			'implementations_total'     => 2500,
			'implementations_ongoing'   => 600,
			'implementations_graduated' => 1700,
			'implementations_halted'    => 200,
			'enrolled_participants'     => 40000,
			'graduated_participants'    => 31000,
			'materials_issued'          => 38000,
			'materials_used'            => 34000,
			'stories_published'         => 800,
			'standalone_stories'        => 120,
		] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_rollup_monthly/', [] );
	}

	public function test_small_nation_defaults_to_full_bootstrap_mode(): void {
		$this->signInAs( self::USER_EMAIL, [
			'email'        => self::USER_EMAIL,
			'name'         => 'Kenya ND',
			'role'         => 'National Director',
			'isAdmin'      => false,
			'isGlobal'     => false,
			'continentMap' => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
		] );
		$this->wpdb->on( 'get_var', '/FROM wp_eemts_nations/', '1' );
		$this->stubScopedCounts( 1200, 2800, 1000 ); // 5000 <= 5000 threshold

		$res  = RestRoutes::handle_bootstrap( new \WP_REST_Request( 'GET', '/eemts/v1/bootstrap' ) );
		$data = $res->get_data();

		$this->assertSame( 200, $res->get_status() );
		$this->assertTrue( $data['authenticated'] );
		$this->assertFalse( $data['scaleMode'] );
		$this->assertSame( 'full', $data['bootstrapMode'] );
		$this->assertSame( 5000, $data['scopedRowCount'] );
		$this->assertArrayNotHasKey( 'rollupSummary', $data );
	}

	public function test_scoped_row_count_above_threshold_enables_adaptive_thin_bootstrap_with_rollup_summary(): void {
		$this->signInAs( self::ADMIN_EMAIL, [
			'email'    => self::ADMIN_EMAIL,
			'name'     => 'Global Admin',
			'role'     => 'System Administrator',
			'isAdmin'  => true,
			'isGlobal' => true,
		] );
		$this->stubScopedCounts( 2000, 2001, 1000 ); // 5001 > 5000
		$this->stubRollupSummary();

		$res  = RestRoutes::handle_bootstrap( new \WP_REST_Request( 'GET', '/eemts/v1/bootstrap' ) );
		$data = $res->get_data();

		$this->assertSame( 200, $res->get_status() );
		$this->assertTrue( $data['scaleMode'] );
		$this->assertSame( 'thin', $data['bootstrapMode'] );
		$this->assertSame( 5001, $data['scopedRowCount'] );
		$this->assertArrayHasKey( 'rollupSummary', $data );
		$this->assertIsArray( $data['rollupSummary']['kpis'] );
		$this->assertArrayNotHasKey( 'workshops', $data );
		$this->assertArrayNotHasKey( 'implementations', $data );
		$this->assertArrayNotHasKey( 'stories', $data );
	}

	public function test_mode_query_params_and_admin_option_control_scale_mode_cleanly(): void {
		$this->signInAs( self::ADMIN_EMAIL, [
			'email'    => self::ADMIN_EMAIL,
			'name'     => 'Global Admin',
			'role'     => 'System Administrator',
			'isAdmin'  => true,
			'isGlobal' => true,
		] );
		$this->stubScopedCounts( 10, 20, 5 ); // Small dataset (35 rows)
		$this->stubRollupSummary();

		// ?mode=thin forces scaleMode even on small dataset.
		$thinReq = new \WP_REST_Request( 'GET', '/eemts/v1/bootstrap' );
		$thinReq->set_param( 'mode', 'thin' );
		$thinData = RestRoutes::handle_bootstrap( $thinReq )->get_data();
		$this->assertTrue( $thinData['scaleMode'] );
		$this->assertSame( 'thin', $thinData['bootstrapMode'] );
		$this->assertArrayHasKey( 'rollupSummary', $thinData );

		// Option eemts_scale_mode_enabled forces scaleMode on default request.
		$this->options[ RestRoutes::SCALE_MODE_OPTION ] = '1';
		$optData = RestRoutes::handle_bootstrap( new \WP_REST_Request( 'GET', '/eemts/v1/bootstrap' ) )->get_data();
		$this->assertTrue( $optData['scaleMode'] );
		$this->assertSame( 'thin', $optData['bootstrapMode'] );

		// ?mode=full overrides both option and large scoped counts.
		$this->stubScopedCounts( 4000, 4000, 1000 );
		$fullReq = new \WP_REST_Request( 'GET', '/eemts/v1/bootstrap' );
		$fullReq->set_param( 'mode', 'full' );
		$fullData = RestRoutes::handle_bootstrap( $fullReq )->get_data();
		$this->assertFalse( $fullData['scaleMode'] );
		$this->assertSame( 'full', $fullData['bootstrapMode'] );
		$this->assertArrayNotHasKey( 'rollupSummary', $fullData );
	}

	public function test_admin_scale_mode_endpoint_allows_admin_and_blocks_non_admin_and_unauthenticated(): void {
		// Unauthenticated -> 401
		$unauth = RestRoutes::handle_set_scale_mode( new \WP_REST_Request( 'POST', '/eemts/v1/admin/scale-mode' ) );
		$this->assertSame( 401, $unauth->get_status() );

		// Non-admin -> 403
		$this->signInAs( self::USER_EMAIL, [
			'email'   => self::USER_EMAIL,
			'name'    => 'Kenya ND',
			'role'    => 'National Director',
			'isAdmin' => false,
		] );
		$forbiddenPost = new \WP_REST_Request( 'POST', '/eemts/v1/admin/scale-mode' );
		$forbiddenPost->set_param( 'enabled', true );
		$this->assertSame( 403, RestRoutes::handle_set_scale_mode( $forbiddenPost )->get_status() );
		$this->assertSame( 403, RestRoutes::handle_get_scale_mode( new \WP_REST_Request( 'GET', '/eemts/v1/admin/scale-mode' ) )->get_status() );

		// Admin -> 200 and persists option
		$this->signInAs( self::ADMIN_EMAIL, [
			'email'   => self::ADMIN_EMAIL,
			'name'    => 'Global Admin',
			'role'    => 'System Administrator',
			'isAdmin' => true,
		] );

		$badReq = new \WP_REST_Request( 'POST', '/eemts/v1/admin/scale-mode' );
		$this->assertSame( 400, RestRoutes::handle_set_scale_mode( $badReq )->get_status() );

		$enableReq = new \WP_REST_Request( 'POST', '/eemts/v1/admin/scale-mode' );
		$enableReq->set_param( 'enabled', true );
		$enableRes = RestRoutes::handle_set_scale_mode( $enableReq );
		$this->assertSame( 200, $enableRes->get_status() );
		$this->assertTrue( $enableRes->get_data()['scaleModeEnabled'] );
		$this->assertSame( RestRoutes::SCALE_MODE_THRESHOLD, $enableRes->get_data()['threshold'] );
		$this->assertSame( '1', $this->options[ RestRoutes::SCALE_MODE_OPTION ] );

		$getRes = RestRoutes::handle_get_scale_mode( new \WP_REST_Request( 'GET', '/eemts/v1/admin/scale-mode' ) );
		$this->assertSame( 200, $getRes->get_status() );
		$this->assertTrue( $getRes->get_data()['scaleModeEnabled'] );
	}
}
