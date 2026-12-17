<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use EEMTS\Api\Controllers\GisController;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Tests\TestCase;

final class GisControllerTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubOptions();
	}

	public function test_classify_saturation_assigns_expected_tiers_badges_and_progress(): void {
		$unreached = GisController::classify_saturation( 0, 0, 0 );
		$this->assertSame( 0, $unreached['tier'] );
		$this->assertSame( 'Unreached', $unreached['label'] );

		$seeded = GisController::classify_saturation( 1, 1, 10 ); // 50 + 15 + 5 = 70
		$this->assertSame( 1, $seeded['tier'] );
		$this->assertSame( 'Seeded', $seeded['label'] );

		$growing = GisController::classify_saturation( 4, 4, 40 ); // 200 + 60 + 20 = 280
		$this->assertSame( 2, $growing['tier'] );
		$this->assertSame( 'Growing', $growing['label'] );

		$thriving = GisController::classify_saturation( 12, 10, 200 ); // 600 + 150 + 100 = 850
		$this->assertSame( 3, $thriving['tier'] );
		$this->assertSame( 'Thriving', $thriving['label'] );

		$multiplying = GisController::classify_saturation( 30, 50, 600 ); // 1500 + 750 + 300 = 2550
		$this->assertSame( 4, $multiplying['tier'] );
		$this->assertSame( 'Multiplying', $multiplying['label'] );
		$this->assertSame( 100, $multiplying['progressPct'] );
	}

	public function test_parse_optional_coords_validates_blank_paired_and_range_bounds(): void {
		$blank = GisController::parse_optional_coords( '', null );
		$this->assertNull( $blank['lat'] );
		$this->assertNull( $blank['lng'] );
		$this->assertArrayNotHasKey( 'error', $blank );

		$valid = GisController::parse_optional_coords( '-1.2920659', '36.8219462' );
		$this->assertSame( -1.292066, $valid['lat'] );
		$this->assertSame( 36.821946, $valid['lng'] );
		$this->assertArrayNotHasKey( 'error', $valid );

		$half = GisController::parse_optional_coords( '-1.29', '' );
		$this->assertArrayHasKey( 'error', $half );

		$oob_lat = GisController::parse_optional_coords( '95.0', '36.8' );
		$this->assertArrayHasKey( 'error', $oob_lat );

		$oob_lng = GisController::parse_optional_coords( '1.0', '-185.0' );
		$this->assertArrayHasKey( 'error', $oob_lng );
	}

	public function test_handle_saturation_map_requires_auth_and_aggregates_nations_and_pins(): void {
		$unauth = GisController::handle_saturation_map( new \WP_REST_Request( 'GET', '/eemts/v1/v2/gis/saturation' ) );
		$this->assertSame( 401, $unauth->get_status() );

		$email = 'gis@example.org';
		$token = 'gis-tok-1';
		$_SERVER['HTTP_X_EEMTS_SESSION'] = $token;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $token ) => $email ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				$email => [
					'email'    => $email,
					'name'     => 'Global GIS Analyst',
					'role'     => 'System Administrator',
					'isAdmin'  => true,
					'isGlobal' => true,
				],
			]
		);

		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 12 ] );
		$this->wpdb->on( 'get_results', '/SELECT id, name FROM wp_eemts_nations/', [ [ 'id' => 12, 'name' => 'Kenya' ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_churches WHERE nation_id/', [ [ 'nation_id' => 12, 'cnt' => 5 ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_workshops WHERE nation_id/', [ [ 'nation_id' => 12, 'completed_ws' => 4, 'trained_pax' => 90 ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_implementations WHERE nation_id/', [ [ 'nation_id' => 12, 'grad_pax' => 60 ] ] );
		$this->wpdb->on(
			'get_results',
			'/w\.latitude IS NOT NULL/',
			[
				[
					'ref'       => 'EE-KEN-101',
					'nation'    => 'Kenya',
					'label'     => 'Nairobi Central',
					'status'    => 'Completed',
					'latitude'  => '-1.292066',
					'longitude' => '36.821946',
					'kind'      => 'workshop',
				],
			]
		);
		$this->wpdb->on( 'get_results', '/c\.latitude IS NOT NULL/', [] );

		$res  = GisController::handle_saturation_map( new \WP_REST_Request( 'GET', '/eemts/v1/v2/gis/saturation' ) );
		$this->assertSame( 200, $res->get_status() );
		$data = $res->get_data();

		$this->assertTrue( ! empty( $data['success'] ) );
		$this->assertCount( 1, $data['nations'] );
		$this->assertSame( 'Kenya', $data['nations'][0]['nation'] );
		$this->assertSame( 2, $data['nations'][0]['tier'] );
		$this->assertSame( 340, $data['xpTotal'] );
		$this->assertCount( 1, $data['pins'] );
		$this->assertSame( 'EE-KEN-101', $data['pins'][0]['ref'] );
	}
}
