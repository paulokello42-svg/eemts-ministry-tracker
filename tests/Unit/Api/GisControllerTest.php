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
		$this->assertGreaterThan( 0, $thriving['progressPct'] );

		// Church-promoted Tier 3 (10 churches = 500 XP < 800 XP floor): progressPct must NEVER be negative.
		$church_promoted = GisController::classify_saturation( 10, 0, 0 );
		$this->assertSame( 3, $church_promoted['tier'] );
		$this->assertGreaterThanOrEqual( 1, $church_promoted['progressPct'] );
		$this->assertLessThan( 100, $church_promoted['progressPct'] );

		$multiplying = GisController::classify_saturation( 30, 50, 600 ); // 1500 + 750 + 300 = 2550
		$this->assertSame( 4, $multiplying['tier'] );
		$this->assertSame( 'Multiplying', $multiplying['label'] );
		$this->assertSame( 100, $multiplying['progressPct'] );
	}

	public function test_classify_zone_saturation_assigns_expected_zone_tiers(): void {
		$this->assertSame( 0, GisController::classify_zone_saturation( 0, 0, 0 )['tier'] );
		$this->assertSame( 1, GisController::classify_zone_saturation( 1, 0, 0 )['tier'] );
		$this->assertSame( 2, GisController::classify_zone_saturation( 2, 1, 0 )['tier'] );
		$this->assertSame( 3, GisController::classify_zone_saturation( 4, 4, 20 )['tier'] );
		$this->assertSame( 4, GisController::classify_zone_saturation( 8, 12, 50 )['tier'] );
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
		$this->assertSame( 'nation', $data['scope']['level'] );
		$this->assertSame( 1, $data['coverage']['geocodedWorkshops'] );
		$this->assertSame( 4, $data['coverage']['totalWorkshops'] );
	}

	public function test_handle_saturation_map_returns_zones_and_continent_year_filters(): void {
		$email = 'nd@example.org';
		$token = 'gis-tok-nd';
		$_SERVER['HTTP_X_EEMTS_SESSION'] = $token;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $token ) => $email ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				$email => [
					'email'        => $email,
					'name'         => 'National Director',
					'role'         => 'National Director',
					'isGlobal'     => false,
					'continentMap' => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
				],
			]
		);

		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations WHERE name IN/', [ 12 ] );
		$this->wpdb->on( 'get_col', '/JOIN wp_eemts_continents/', [ 12 ] );
		$this->wpdb->on( 'get_results', '/SELECT id, name FROM wp_eemts_nations/', [ [ 'id' => 12, 'name' => 'Kenya' ] ] );
		$this->wpdb->on( 'get_results', '/LEFT JOIN wp_eemts_regions/', [ [ 'nation_id' => 12, 'region_name' => 'East Africa' ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_zones/', [ [ 'id' => 4, 'name' => 'Rift Valley', 'code' => 'RV' ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_churches WHERE nation_id = 12 AND zone_id > 0/', [ [ 'zone_id' => 4, 'cnt' => 3 ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_workshops WHERE nation_id = 12 AND zone_id > 0/', [ [ 'zone_id' => 4, 'completed_ws' => 2, 'trained_pax' => 45 ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_implementations WHERE nation_id = 12 AND zone_id > 0/', [ [ 'zone_id' => 4, 'grad_pax' => 30 ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_churches WHERE nation_id IN/', [ [ 'nation_id' => 12, 'cnt' => 5 ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_workshops WHERE nation_id IN/', [ [ 'nation_id' => 12, 'completed_ws' => 4, 'trained_pax' => 90 ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_implementations WHERE nation_id IN/', [ [ 'nation_id' => 12, 'grad_pax' => 60 ] ] );
		$this->wpdb->on( 'get_results', '/w\.latitude IS NOT NULL/', [] );
		$this->wpdb->on( 'get_results', '/c\.latitude IS NOT NULL/', [] );

		$req = new \WP_REST_Request( 'GET', '/eemts/v1/v2/gis/saturation' );
		$req->set_param( 'continent', 'Africa' );
		$req->set_param( 'year', '2026' );
		$req->set_param( 'programId', '1' );

		$res  = GisController::handle_saturation_map( $req );
		$this->assertSame( 200, $res->get_status() );
		$data = $res->get_data();

		$this->assertSame( 'East Africa', $data['nations'][0]['regionName'] );
		$this->assertCount( 1, $data['zones'] );
		$this->assertSame( 'Rift Valley', $data['zones'][0]['name'] );
		$this->assertSame( 2, $data['zones'][0]['tier'] );
	}

	public function test_handle_saturation_map_sorts_nations_by_impact_includes_zone_geocode_and_enforces_sec1(): void {
		// 1. SEC-1 fail-closed: non-admin, non-global user with empty continentMap gets zero nations even if DB has active nations.
		$unscopedEmail = 'unassigned-gis@example.org';
		$unscopedToken = 'gis-tok-empty';
		$_SERVER['HTTP_X_EEMTS_SESSION'] = $unscopedToken;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $unscopedToken ) => $unscopedEmail ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				$unscopedEmail => [
					'email'        => $unscopedEmail,
					'name'         => 'Unassigned User',
					'role'         => 'Viewer',
					'isAdmin'      => false,
					'isGlobal'     => false,
					'continentMap' => [],
				],
			]
		);
		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 12, 25 ] );

		$emptyRes = GisController::handle_saturation_map( new \WP_REST_Request( 'GET', '/eemts/v1/v2/gis/saturation' ) );
		$this->assertSame( 200, $emptyRes->get_status() );
		$this->assertSame( [], $emptyRes->get_data()['nations'] );
		$this->assertSame( 0, $emptyRes->get_data()['xpTotal'] );

		$withFilter = new \WP_REST_Request( 'GET', '/eemts/v1/v2/gis/saturation' );
		$withFilter->set_param( 'nation', 'Kenya' );
		$emptyFilteredRes = GisController::handle_saturation_map( $withFilter );
		$this->assertSame( 200, $emptyFilteredRes->get_status() );
		$this->assertSame( [], $emptyFilteredRes->get_data()['nations'] );

		// 2. Sorting: points DESC, activeChurches DESC, nation ASC.
		self::resetPluginStaticState();
		$this->wpdb = new \EEMTS\Tests\Doubles\FakeWpdb();
		$GLOBALS['wpdb'] = $this->wpdb;

		$adminEmail = 'global-gis@example.org';
		$adminToken = 'gis-tok-global';
		$_SERVER['HTTP_X_EEMTS_SESSION'] = $adminToken;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $adminToken ) => $adminEmail ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				$adminEmail => [
					'email'    => $adminEmail,
					'name'     => 'Global Admin',
					'role'     => 'System Administrator',
					'isAdmin'  => true,
					'isGlobal' => true,
				],
			]
		);

		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 1, 2, 3, 4, 5, 6 ] );
		$this->wpdb->on(
			'get_results',
			'/SELECT id, name FROM wp_eemts_nations/',
			[
				[ 'id' => 1, 'name' => 'Afghanistan' ], // 0 pts
				[ 'id' => 2, 'name' => 'Zambia' ],      // 1 church = 50 pts
				[ 'id' => 3, 'name' => 'Brazil' ],      // 1 church = 50 pts (ties Zambia -> Brazil first)
				[ 'id' => 4, 'name' => 'Malawi' ],      // 1 church (50) + 3 ws (45) + 10 grad (5) = 100 pts, 1 church
				[ 'id' => 5, 'name' => 'Uganda' ],      // 2 churches (100) = 100 pts, 2 churches (beats Malawi)
				[ 'id' => 6, 'name' => 'Kenya' ],       // 4 churches (200) = 200 pts (highest)
			]
		);
		$this->wpdb->on( 'get_results', '/LEFT JOIN wp_eemts_regions/', [] );
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_churches WHERE nation_id IN/',
			[
				[ 'nation_id' => 2, 'cnt' => 1 ],
				[ 'nation_id' => 3, 'cnt' => 1 ],
				[ 'nation_id' => 4, 'cnt' => 1 ],
				[ 'nation_id' => 5, 'cnt' => 2 ],
				[ 'nation_id' => 6, 'cnt' => 4 ],
			]
		);
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_workshops WHERE nation_id IN/',
			[
				[ 'nation_id' => 4, 'completed_ws' => 3, 'trained_pax' => 40 ],
			]
		);
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_implementations WHERE nation_id IN/',
			[
				[ 'nation_id' => 4, 'grad_pax' => 10 ],
			]
		);
		$this->wpdb->on( 'get_results', '/w\.latitude IS NOT NULL/', [] );
		$this->wpdb->on( 'get_results', '/c\.latitude IS NOT NULL/', [] );

		$sortedRes = GisController::handle_saturation_map( new \WP_REST_Request( 'GET', '/eemts/v1/v2/gis/saturation' ) );
		$this->assertSame( 200, $sortedRes->get_status() );
		$orderedNames = array_column( $sortedRes->get_data()['nations'], 'nation' );
		$this->assertSame( [ 'Kenya', 'Uganda', 'Malawi', 'Brazil', 'Zambia', 'Afghanistan' ], $orderedNames );

		// 3. Single-nation drill-down returns geoCode on zones.
		$this->wpdb->on( 'get_var', '/FROM wp_eemts_nations WHERE LOWER\(name\)/', 6 );
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_zones/',
			[
				[ 'id' => 4, 'name' => 'Rift Valley', 'code' => 'RV', 'geo_code' => 'KE-700' ],
			]
		);
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_churches WHERE nation_id = 6 AND zone_id > 0/', [ [ 'zone_id' => 4, 'cnt' => 2 ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_workshops WHERE nation_id = 6 AND zone_id > 0/', [] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_implementations WHERE nation_id = 6 AND zone_id > 0/', [] );

		$drillReq = new \WP_REST_Request( 'GET', '/eemts/v1/v2/gis/saturation' );
		$drillReq->set_param( 'nation', 'Kenya' );
		$drillRes = GisController::handle_saturation_map( $drillReq );
		$this->assertSame( 200, $drillRes->get_status() );
		$zones = $drillRes->get_data()['zones'];
		$this->assertCount( 1, $zones );
		$this->assertSame( 'KE-700', $zones[0]['geoCode'] );
	}
}
