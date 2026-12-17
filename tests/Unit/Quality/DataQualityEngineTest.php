<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Quality;

use Brain\Monkey\Functions;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Quality\DataQualityEngine;
use EEMTS\Tests\TestCase;

final class DataQualityEngineTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubOptions();
		Functions\stubs(
			[
				'current_time' => '2026-12-17 12:00:00',
				'wp_kses_post' => static function ( $value ) {
					return (string) $value;
				},
				'wp_cache_get' => false,
				'wp_cache_set' => true,
			]
		);
	}

	public function test_normalize_church_name_and_detect_duplicate_churches(): void {
		$this->assertSame( 'st grace', DataQualityEngine::normalize_church_name( 'St. Grace Chapel Church' ) );
		$norm_a = DataQualityEngine::normalize_church_name( 'Grace Chapel Nairobi' );
		$norm_b = DataQualityEngine::normalize_church_name( 'Grace Chapel Nairobi Church' );
		$this->assertSame( $norm_a, $norm_b );

		$pairs = DataQualityEngine::detect_duplicate_churches(
			[
				[ 'id' => 1, 'nation_id' => 12, 'name' => 'Grace Community Church', 'city' => 'Nairobi' ],
				[ 'id' => 2, 'nation_id' => 12, 'name' => 'Grace Community Chapel', 'city' => 'Nairobi' ],
				[ 'id' => 3, 'nation_id' => 12, 'name' => 'Mount Zion Cathedral', 'city' => 'Mombasa' ],
				[ 'id' => 4, 'nation_id' => 99, 'name' => 'Grace Community Church', 'city' => 'Kampala' ],
			]
		);

		$this->assertCount( 1, $pairs );
		$this->assertSame( 12, $pairs[0]['nationId'] );
		$this->assertGreaterThanOrEqual( 80.0, $pairs[0]['similarity'] );
	}

	public function test_detect_record_anomalies_flags_expected_workshop_and_implementation_rules(): void {
		$now_ts = strtotime( '2026-12-17 00:00:00 UTC' );

		$workshops = [
			[
				'code'               => 'EE-KEN-01',
				'nation_id'          => 12,
				'zone_id'            => 1,
				'start_date'         => '2026-12-10',
				'end_date'           => '2026-12-05',
				'status'             => 'Completed',
				'participants_count' => 120,
				'churches'           => 1,
				'tb_used'            => 0,
				'story_count'        => 0,
			],
		];

		$implementations = [
			[
				'code'                  => 'IM-KEN-02',
				'nation_id'             => 12,
				'zone_id'               => 1,
				'start_date'            => '2026-08-01',
				'grad_date'             => '2026-07-01',
				'status'                => 'Graduated',
				'enrolled_participants' => 20,
				'grad_participants'     => 28,
				'story_count'           => 0,
			],
			[
				'code'                  => 'IM-KEN-03',
				'nation_id'             => 12,
				'zone_id'               => 1,
				'start_date'            => '2026-01-01',
				'grad_date'             => '2026-06-01',
				'status'                => 'Currently Ongoing',
				'enrolled_participants' => 15,
				'grad_participants'     => 0,
				'story_count'           => 1,
			],
		];

		$anomalies = DataQualityEngine::detect_record_anomalies( $workshops, $implementations, $now_ts );
		$codes     = array_column( $anomalies, 'ruleCode' );

		$this->assertContains( 'IMPOSSIBLE_DATES', $codes );
		$this->assertContains( 'HIGH_TRAINEE_RATIO', $codes );
		$this->assertContains( 'COMPLETED_MISSING_STORY', $codes );
		$this->assertContains( 'GRAD_EXCEEDS_ENROLLED', $codes );
		$this->assertContains( 'STALE_ONGOING', $codes );
	}

	public function test_compute_scorecard_calculates_weighted_pillars_and_grades(): void {
		$now_ts = strtotime( '2026-12-17 00:00:00 UTC' );

		$nations = [
			[ 'id' => 12, 'name' => 'Kenya' ],
			[ 'id' => 14, 'name' => 'Uganda' ],
		];

		$workshops = [
			[
				'code'               => 'EE-KEN-10',
				'nation_id'          => 12,
				'zone_id'            => 2,
				'church_id'          => 5,
				'host'               => 'Nairobi Central',
				'location'           => 'Nairobi',
				'start_date'         => '2026-11-01',
				'end_date'           => '2026-11-03',
				'status'             => 'Completed',
				'participants_count' => 24,
				'tb_used'            => 24,
				'story_count'        => 1,
			],
		];

		$implementations = [
			[
				'code'                  => 'IM-UGA-01',
				'nation_id'             => 14,
				'zone_id'               => 0,
				'church_id'             => 0,
				'start_date'            => '2026-06-01',
				'grad_date'             => '2026-08-01',
				'status'                => 'Graduated',
				'enrolled_participants' => 20,
				'grad_participants'     => 18,
				'story_count'           => 0,
			],
		];

		$anomalies = [
			[ 'nationId' => 14, 'severity' => 'high', 'status' => 'open' ],
			[ 'nationId' => 14, 'severity' => 'high', 'status' => 'open' ],
		];

		$scorecard = DataQualityEngine::compute_scorecard( $nations, $workshops, $implementations, [], $anomalies, $now_ts );
		$this->assertArrayHasKey( 'overall', $scorecard );
		$this->assertCount( 2, $scorecard['byNation'] );

		$by_id = [];
		foreach ( $scorecard['byNation'] as $row ) {
			$by_id[ $row['nationId'] ] = $row;
		}

		$this->assertSame( 'A', $by_id[12]['grade'] );
		$this->assertSame( 100, $by_id[12]['overallScore'] );
		$this->assertLessThan( $by_id[12]['overallScore'], $by_id[14]['overallScore'] );
	}

	public function test_handle_update_anomaly_status_enforces_auth_permissions_and_updates(): void {
		$unauth = DataQualityEngine::handle_update_anomaly_status( new \WP_REST_Request( 'POST', '/eemts/v1/quality/anomalies/5/status' ) );
		$this->assertSame( 401, $unauth->get_status() );

		$email = 'viewer@example.org';
		$token = 'dq-tok-view';
		$_SERVER['HTTP_X_EEMTS_SESSION'] = $token;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $token ) => $email ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				$email => [
					'email'           => $email,
					'name'            => 'Read Only User',
					'role'            => 'Board Observer',
					'isAdmin'         => false,
					'canEnterRecords' => false,
				],
			]
		);

		$forbidden = DataQualityEngine::handle_update_anomaly_status( new \WP_REST_Request( 'POST', '/eemts/v1/quality/anomalies/5/status' ) );
		$this->assertSame( 403, $forbidden->get_status() );

		$admin_email = 'admin@example.org';
		$admin_token = 'dq-tok-admin';
		$_SERVER['HTTP_X_EEMTS_SESSION'] = $admin_token;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $admin_token ) => $admin_email ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				$admin_email => [
					'email'   => $admin_email,
					'name'    => 'Admin User',
					'role'    => 'System Administrator',
					'isAdmin' => true,
				],
			]
		);

		$bad_req = new \WP_REST_Request( 'POST', '/eemts/v1/quality/anomalies/5/status' );
		$bad_req->set_param( 'id', 5 );
		$bad_req->set_param( 'status', 'bogus' );
		$this->assertSame( 400, DataQualityEngine::handle_update_anomaly_status( $bad_req )->get_status() );

		$this->wpdb->on(
			'get_row',
			'/eemts_dq_anomalies/i',
			(object) [
				'id'         => 5,
				'nation_id'  => 12,
				'entity_ref' => 'EE-KEN-01',
				'rule_code'  => 'IMPOSSIBLE_DATES',
			]
		);
		$ok_req = new \WP_REST_Request( 'POST', '/eemts/v1/quality/anomalies/5/status' );
		$ok_req->set_param( 'id', 5 );
		$ok_req->set_param( 'status', 'resolved' );

		$ok_res = DataQualityEngine::handle_update_anomaly_status( $ok_req );
		$this->assertSame( 200, $ok_res->get_status() );
		$this->assertSame( 'resolved', $ok_res->get_data()['status'] );
	}

	public function test_scorecard_and_anomaly_status_reject_non_admin_roles_and_allow_portal_admins(): void {
		$unauth = DataQualityEngine::handle_get_scorecard( new \WP_REST_Request( 'GET', '/eemts/v1/quality/scorecard' ) );
		$this->assertSame( 401, $unauth->get_status() );

		$non_admin_cases = [
			'record_editor' => [
				'email'           => 'coord@example.org',
				'name'            => 'National Coordinator',
				'role'            => 'National Coordinator',
				'isAdmin'         => false,
				'canEnterRecords' => true,
				'editableNations' => [ 'Kenya' ],
			],
			'continental_comms' => [
				'email'                     => 'comms@example.org',
				'name'                      => 'Continental Comms',
				'role'                      => 'Continental Communications',
				'isAdmin'                   => false,
				'isContinentalCommsOrAdmin' => true,
			],
			'user_manager' => [
				'email'          => 'um@example.org',
				'name'           => 'User Manager',
				'role'           => 'User Manager',
				'isAdmin'        => false,
				'canManageUsers' => true,
			],
		];

		foreach ( $non_admin_cases as $label => $ctx ) {
			$tok = 'dq-nonadmin-' . $label;
			$_SERVER['HTTP_X_EEMTS_SESSION'] = $tok;
			self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $tok ) => $ctx['email'] ] );
			self::setPrivateStatic( RbacGuard::class, 'context_cache', [ $ctx['email'] => $ctx ] );

			$sc_res = DataQualityEngine::handle_get_scorecard( new \WP_REST_Request( 'GET', '/eemts/v1/quality/scorecard' ) );
			$this->assertSame( 403, $sc_res->get_status(), "{$label} must receive 403 on /quality/scorecard" );

			$anom_req = new \WP_REST_Request( 'POST', '/eemts/v1/quality/anomalies/5/status' );
			$anom_req->set_param( 'id', 5 );
			$anom_req->set_param( 'status', 'resolved' );
			$anom_res = DataQualityEngine::handle_update_anomaly_status( $anom_req );
			$this->assertSame( 403, $anom_res->get_status(), "{$label} must receive 403 on /quality/anomalies/{id}/status" );
		}

		// Portal admin receives 200 on /quality/scorecard.
		$admin_email = 'portal-admin@example.org';
		$admin_tok   = 'dq-portal-admin';
		$_SERVER['HTTP_X_EEMTS_SESSION'] = $admin_tok;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $admin_tok ) => $admin_email ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				$admin_email => [
					'email'    => $admin_email,
					'name'     => 'Portal Admin',
					'role'     => 'System Administrator',
					'isAdmin'  => true,
					'isGlobal' => true,
				],
			]
		);

		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations/', [ 12 ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_nations/', [ [ 'id' => 12, 'name' => 'Kenya' ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_workshops/', [] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_implementations/', [] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_churches/', [] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_dq_anomalies/', [] );

		$ok_sc = DataQualityEngine::handle_get_scorecard( new \WP_REST_Request( 'GET', '/eemts/v1/quality/scorecard' ) );
		$this->assertSame( 200, $ok_sc->get_status() );
		$this->assertTrue( (bool) ( $ok_sc->get_data()['success'] ?? false ) );
		$this->assertArrayHasKey( 'scorecard', $ok_sc->get_data() );
	}
}
