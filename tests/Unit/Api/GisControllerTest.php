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

	public function test_removed_saturation_tier_and_xp_methods_do_not_exist(): void {
		$this->assertFalse( method_exists( GisController::class, 'classify_saturation' ) );
		$this->assertFalse( method_exists( GisController::class, 'classify_zone_saturation' ) );
		$this->assertFalse( method_exists( GisController::class, 'nation_achievements' ) );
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
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_nations n/', [ [ 'id' => 12, 'name' => 'Kenya', 'iso_code' => 'KEN', 'continent_id' => 1, 'region_id' => 1, 'continent_name' => 'Africa', 'region_name' => 'East Africa' ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_churches WHERE nation_id/', [ [ 'nation_id' => 12, 'cnt' => 5 ] ] );
		$this->wpdb->on( 'get_results', '/completed_ws.*FROM wp_eemts_workshops WHERE nation_id IN/s', [ [ 'nation_id' => 12, 'completed_ws' => 4, 'trained_pax' => 90 ] ] );
		$this->wpdb->on( 'get_results', '/upcoming_ws.*FROM wp_eemts_workshops WHERE nation_id IN/s', [ [ 'nation_id' => 12, 'upcoming_ws' => 2 ] ] );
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
		$this->assertArrayNotHasKey( 'xpTotal', $data );
		$this->assertArrayNotHasKey( 'tiers', $data );
		$this->assertCount( 1, $data['nations'] );
		$nat = $data['nations'][0];
		$this->assertSame( 'Kenya', $nat['nation'] );
		$this->assertSame( 'KE', $nat['iso2'] );
		$this->assertSame( 'Africa', $nat['continent'] );
		$this->assertSame( 'East Africa', $nat['regionName'] );
		$this->assertSame( 5, $nat['activeChurches'] );
		$this->assertSame( 4, $nat['completedWorkshops'] );
		$this->assertSame( 2, $nat['upcomingWorkshops'] );
		$this->assertSame( 90, $nat['traineesEquipped'] );
		$this->assertSame( 60, $nat['graduatedCount'] );
		$this->assertArrayNotHasKey( 'tier', $nat );
		$this->assertArrayNotHasKey( 'points', $nat );
		$this->assertArrayNotHasKey( 'nextTierPoints', $nat );
		$this->assertArrayNotHasKey( 'progressPct', $nat );
		$this->assertArrayNotHasKey( 'badge', $nat );
		$this->assertArrayNotHasKey( 'achievements', $nat );
		$json = (string) json_encode( $data );
		$this->assertStringNotContainsString( 'Great Commission Hub', $json );
		$this->assertStringNotContainsString( 'First Fruits', $json );
		$this->assertStringNotContainsString( 'Multiplying Hub', $json );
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
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_nations n/', [ [ 'id' => 12, 'name' => 'Kenya', 'iso_code' => 'KEN', 'continent_id' => 1, 'region_id' => 1, 'continent_name' => 'Africa', 'region_name' => 'East Africa' ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_zones/', [ [ 'id' => 4, 'name' => 'Rift Valley', 'code' => 'RV' ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_churches WHERE nation_id = 12 AND zone_id > 0/', [ [ 'zone_id' => 4, 'cnt' => 3 ] ] );
		$this->wpdb->on( 'get_results', '/completed_ws.*FROM wp_eemts_workshops WHERE nation_id = 12 AND zone_id > 0/s', [ [ 'zone_id' => 4, 'completed_ws' => 2, 'trained_pax' => 45 ] ] );
		$this->wpdb->on( 'get_results', '/upcoming_ws.*FROM wp_eemts_workshops WHERE nation_id = 12 AND zone_id > 0/s', [ [ 'zone_id' => 4, 'upcoming_ws' => 1 ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_implementations WHERE nation_id = 12 AND zone_id > 0/', [ [ 'zone_id' => 4, 'grad_pax' => 30 ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_churches WHERE nation_id IN/', [ [ 'nation_id' => 12, 'cnt' => 5 ] ] );
		$this->wpdb->on( 'get_results', '/completed_ws.*FROM wp_eemts_workshops WHERE nation_id IN/s', [ [ 'nation_id' => 12, 'completed_ws' => 4, 'trained_pax' => 90 ] ] );
		$this->wpdb->on( 'get_results', '/upcoming_ws.*FROM wp_eemts_workshops WHERE nation_id IN/s', [ [ 'nation_id' => 12, 'upcoming_ws' => 3 ] ] );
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
		$this->assertSame( 3, $data['zones'][0]['activeChurches'] );
		$this->assertSame( 2, $data['zones'][0]['completedWorkshops'] );
		$this->assertSame( 1, $data['zones'][0]['upcomingWorkshops'] );
		$this->assertSame( 45, $data['zones'][0]['traineesEquipped'] );
		$this->assertSame( 30, $data['zones'][0]['graduatedCount'] );
		$this->assertArrayNotHasKey( 'tier', $data['zones'][0] );
		$this->assertArrayNotHasKey( 'points', $data['zones'][0] );
		$this->assertArrayNotHasKey( 'badge', $data['zones'][0] );
	}

	public function test_handle_saturation_map_sorts_nations_deterministically_supports_all_7_continents_including_eurasia_and_enforces_sec1(): void {
		$continents = array_values( array_unique( array_column( \EEMTS\Geography\WorldNations::all(), 'continent' ) ) );
		sort( $continents );
		$this->assertSame( [ 'Africa', 'Asia', 'Eurasia', 'Europe', 'Latin America', 'North America', 'Oceania' ], $continents );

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
		$this->assertArrayNotHasKey( 'xpTotal', $emptyRes->get_data() );

		$withFilter = new \WP_REST_Request( 'GET', '/eemts/v1/v2/gis/saturation' );
		$withFilter->set_param( 'nation', 'Kenya' );
		$emptyFilteredRes = GisController::handle_saturation_map( $withFilter );
		$this->assertSame( 200, $emptyFilteredRes->get_status() );
		$this->assertSame( [], $emptyFilteredRes->get_data()['nations'] );

		// 2. Deterministic sorting: activeChurches DESC, completedWorkshops DESC, traineesEquipped DESC, nation ASC; plus Eurasia continent resolution.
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
			'/FROM wp_eemts_nations n/',
			[
				[ 'id' => 1, 'name' => 'Afghanistan', 'iso_code' => 'AFG', 'continent_id' => 5, 'region_id' => 0, 'continent_name' => 'Eurasia', 'region_name' => '' ],
				[ 'id' => 2, 'name' => 'Zambia', 'iso_code' => 'ZMB', 'continent_id' => 1, 'region_id' => 5, 'continent_name' => 'Africa', 'region_name' => 'Southern Africa' ],
				[ 'id' => 3, 'name' => 'Brazil', 'iso_code' => 'BRA', 'continent_id' => 6, 'region_id' => 0, 'continent_name' => 'Latin America', 'region_name' => '' ],
				[ 'id' => 4, 'name' => 'Malawi', 'iso_code' => 'MWI', 'continent_id' => 1, 'region_id' => 5, 'continent_name' => 'Africa', 'region_name' => 'Southern Africa' ],
				[ 'id' => 5, 'name' => 'Uganda', 'iso_code' => 'UGA', 'continent_id' => 1, 'region_id' => 1, 'continent_name' => 'Africa', 'region_name' => 'East Africa' ],
				[ 'id' => 6, 'name' => 'Kenya', 'iso_code' => 'KEN', 'continent_id' => 1, 'region_id' => 1, 'continent_name' => 'Africa', 'region_name' => 'East Africa' ],
			]
		);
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
			'/completed_ws.*FROM wp_eemts_workshops WHERE nation_id IN/s',
			[
				[ 'nation_id' => 4, 'completed_ws' => 3, 'trained_pax' => 40 ],
			]
		);
		$this->wpdb->on( 'get_results', '/upcoming_ws.*FROM wp_eemts_workshops WHERE nation_id IN/s', [] );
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
		$afghanistan = $sortedRes->get_data()['nations'][5];
		$this->assertSame( 'Eurasia', $afghanistan['continent'] );

		// 3. Single-nation drill-down returns geoCode on zones.
		$this->wpdb->on( 'get_var', '/FROM wp_eemts_nations WHERE LOWER\(name\)/', 6 );
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_nations n/',
			[
				[ 'id' => 6, 'name' => 'Kenya', 'iso_code' => 'KEN', 'continent_id' => 1, 'region_id' => 1, 'continent_name' => 'Africa', 'region_name' => 'East Africa' ],
			]
		);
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
		$this->assertSame( 0, $zones[0]['upcomingWorkshops'] );
	}

	public function test_db_continent_region_override_and_world_nations_fallback_with_south_america_equivalence(): void {
		$email = 'gis-geo@example.org';
		$token = 'gis-tok-geo';
		$_SERVER['HTTP_X_EEMTS_SESSION'] = $token;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $token ) => $email ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				$email => [
					'email'    => $email,
					'name'     => 'Global Geo Admin',
					'role'     => 'System Administrator',
					'isAdmin'  => true,
					'isGlobal' => true,
				],
			]
		);

		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 20, 21 ] );
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_nations n/',
			[
				// Israel is 'Europe' in WorldNations, but reassigned to 'Eurasia' + 'Levant' in DB.
				[ 'id' => 20, 'name' => 'Israel', 'iso_code' => 'IL', 'continent_id' => 5, 'region_id' => 9, 'continent_name' => 'Eurasia', 'region_name' => 'Levant' ],
				// Brazil has continent_id = 0 in DB and falls back to WorldNations ('Latin America').
				[ 'id' => 21, 'name' => 'Brazil', 'iso_code' => '', 'continent_id' => 0, 'region_id' => 0, 'continent_name' => '', 'region_name' => '' ],
			]
		);

		$reqEurasia = new \WP_REST_Request( 'GET', '/eemts/v1/v2/gis/saturation' );
		$reqEurasia->set_param( 'continent', 'Eurasia' );
		$resEurasia = GisController::handle_saturation_map( $reqEurasia );
		$this->assertSame( 200, $resEurasia->get_status() );
		$this->assertCount( 1, $resEurasia->get_data()['nations'] );
		$this->assertSame( 'Israel', $resEurasia->get_data()['nations'][0]['nation'] );
		$this->assertSame( 'Eurasia', $resEurasia->get_data()['nations'][0]['continent'] );
		$this->assertSame( 'Levant', $resEurasia->get_data()['nations'][0]['regionName'] );

		$reqRegion = new \WP_REST_Request( 'GET', '/eemts/v1/v2/gis/saturation' );
		$reqRegion->set_param( 'region', 'Levant' );
		$resRegion = GisController::handle_saturation_map( $reqRegion );
		$this->assertCount( 1, $resRegion->get_data()['nations'] );
		$this->assertSame( 'Israel', $resRegion->get_data()['nations'][0]['nation'] );

		// South America filter matches Brazil even when DB continent_id = 0.
		$reqSouthAmerica = new \WP_REST_Request( 'GET', '/eemts/v1/v2/gis/saturation' );
		$reqSouthAmerica->set_param( 'continent', 'South America' );
		$resSouthAmerica = GisController::handle_saturation_map( $reqSouthAmerica );
		$this->assertCount( 1, $resSouthAmerica->get_data()['nations'] );
		$this->assertSame( 'Brazil', $resSouthAmerica->get_data()['nations'][0]['nation'] );
		$this->assertSame( 'Latin America', $resSouthAmerica->get_data()['nations'][0]['continent'] );
		$this->assertSame( 'BR', $resSouthAmerica->get_data()['nations'][0]['iso2'] );
	}

	public function test_date_from_date_to_and_upcoming_workshops_are_applied_to_queries(): void {
		$email = 'gis-dates@example.org';
		$token = 'gis-tok-dates';
		$_SERVER['HTTP_X_EEMTS_SESSION'] = $token;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $token ) => $email ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				$email => [
					'email'    => $email,
					'name'     => 'Global Date Analyst',
					'role'     => 'System Administrator',
					'isAdmin'  => true,
					'isGlobal' => true,
				],
			]
		);

		$this->wpdb->on( 'get_var', '/FROM wp_eemts_nations WHERE LOWER\(name\)/', 12 );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_nations n/', [ [ 'id' => 12, 'name' => 'Kenya', 'iso_code' => 'KEN', 'continent_id' => 1, 'region_id' => 1, 'continent_name' => 'Africa', 'region_name' => 'East Africa' ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_zones/', [ [ 'id' => 4, 'name' => 'Rift Valley', 'code' => 'RV', 'geo_code' => 'KE-700' ] ] );
		$this->wpdb->on( 'get_results', '/upcoming_ws.*FROM wp_eemts_workshops WHERE nation_id IN/s', [ [ 'nation_id' => 12, 'upcoming_ws' => 7 ] ] );
		$this->wpdb->on( 'get_results', '/upcoming_ws.*FROM wp_eemts_workshops WHERE nation_id = 12 AND zone_id > 0/s', [ [ 'zone_id' => 4, 'upcoming_ws' => 5 ] ] );

		$req = new \WP_REST_Request( 'GET', '/eemts/v1/v2/gis/saturation' );
		$req->set_param( 'nation', 'Kenya' );
		$req->set_param( 'dateFrom', '2026-01-15' );
		$req->set_param( 'dateTo', '2026-06-30' );

		$res = GisController::handle_saturation_map( $req );
		$this->assertSame( 200, $res->get_status() );
		$data = $res->get_data();
		$this->assertSame( 7, $data['nations'][0]['upcomingWorkshops'] );
		$this->assertSame( 5, $data['zones'][0]['upcomingWorkshops'] );

		$queries = array_column( $this->wpdb->calls, 'query' );
		$date_filtered = array_values(
			array_filter(
				$queries,
				static fn ( string $q ): bool => str_contains( $q, "start_date >= '2026-01-15'" ) && str_contains( $q, "start_date <= '2026-06-30'" )
			)
		);
		// Completed ws + upcoming ws + implementations + ws pins + zone completed ws + zone upcoming ws + zone implementations = 7 queries.
		$this->assertCount( 7, $date_filtered );
	}

	public function test_ordered_continents_and_active_hierarchy_filter_are_returned(): void {
		$email = 'gis-cont@example.org';
		$token = 'gis-tok-cont';
		$_SERVER['HTTP_X_EEMTS_SESSION'] = $token;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $token ) => $email ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				$email => [
					'email'    => $email,
					'name'     => 'Global Geo Admin',
					'role'     => 'System Administrator',
					'isAdmin'  => true,
					'isGlobal' => true,
				],
			]
		);

		$this->wpdb->on( 'get_results', '/FROM wp_eemts_continents/', [
			[ 'id' => 5, 'name' => 'Eurasia', 'slug' => 'eurasia', 'sort_order' => 1 ],
			[ 'id' => 1, 'name' => 'Africa', 'slug' => 'africa', 'sort_order' => 2 ],
		] );
		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 12 ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_nations n/', [ [ 'id' => 12, 'name' => 'Kenya', 'iso_code' => 'KEN', 'continent_id' => 1, 'region_id' => 1, 'continent_name' => 'Africa', 'region_name' => 'East Africa' ] ] );

		$res = GisController::handle_saturation_map( new \WP_REST_Request( 'GET', '/eemts/v1/v2/gis/saturation' ) );
		$this->assertSame( 200, $res->get_status() );
		$data = $res->get_data();
		$this->assertSame( [ 'Eurasia', 'Africa' ], array_column( $data['continents'], 'name' ) );

		$queries = implode( "\n", array_column( $this->wpdb->calls, 'query' ) );
		$this->assertStringContainsString( 'c.is_active = 1', $queries );
		$this->assertStringContainsString( 'r.is_active = 1', $queries );
	}
}
