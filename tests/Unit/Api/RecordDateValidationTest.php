<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use EEMTS\Api\RestRoutes;
use EEMTS\Tests\TestCase;

/**
 * 6.11.1: workshop and implementation dates must be real dates with a year from 1960 to two years
 * ahead. A saved typo such as 2908 stretched the dashboard charts over centuries.
 */
final class RecordDateValidationTest extends TestCase {

	private static function check( string $param, $value ): ?\WP_REST_Response {
		$req = new \WP_REST_Request( 'POST', '/eemts/v1/workshops' );
		if ( null !== $value ) {
			$req->set_param( $param, $value );
		}
		return self::callPrivate( RestRoutes::class, 'invalid_date_param', $req, $param );
	}

	public function test_empty_and_plausible_dates_are_allowed(): void {
		$this->assertNull( self::check( 'startDate', null ) );
		$this->assertNull( self::check( 'startDate', '' ) );
		$this->assertNull( self::check( 'startDate', '2026-05-01' ) );
		$this->assertNull( self::check( 'endDate', '1960-01-01' ) );
		$this->assertNull( self::check( 'endDate', ( (int) gmdate( 'Y' ) + 2 ) . '-12-31' ) );
	}

	public function test_impossible_years_are_a_400_with_the_field_name(): void {
		foreach ( [ '2908-05-01', '1959-12-31', ( (int) gmdate( 'Y' ) + 3 ) . '-01-01' ] as $bad ) {
			$res = self::check( 'startDate', $bad );
			$this->assertInstanceOf( \WP_REST_Response::class, $res, $bad );
			$this->assertSame( 400, $res->get_status() );
			$this->assertSame( 'startDate', $res->get_data()['field'] );
			$this->assertStringStartsWith( 'Check the year', $res->get_data()['error'] );
		}
	}

	public function test_malformed_or_non_existent_dates_are_rejected(): void {
		foreach ( [ '05/01/2026', '2026-02-30', '2026-13-01', 'soon' ] as $bad ) {
			$res = self::check( 'distDate', $bad );
			$this->assertInstanceOf( \WP_REST_Response::class, $res, $bad );
			$this->assertSame( 'Enter a valid date.', $res->get_data()['error'] );
		}
	}

	public function test_both_record_saves_check_their_dates_before_writing(): void {
		$src = (string) file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/Api/RestRoutes.php' );
		foreach ( [ 'handle_save_workshop' => "[ 'startDate', 'endDate' ]", 'handle_save_implementation' => "[ 'startDate', 'distDate' ]" ] as $fn => $params ) {
			$start = strpos( $src, 'public static function ' . $fn . '(' );
			$this->assertNotFalse( $start, $fn );
			$body  = substr( $src, $start, 6000 );
			$check = strpos( $body, "foreach ( {$params} as \$date_param )" );
			$this->assertNotFalse( $check, $fn . ' validates its dates' );
			$write = strpos( $body, '$wpdb->insert' ) ?: strpos( $body, '$wpdb->update' );
			if ( false !== $write ) {
				$this->assertLessThan( $write, $check, $fn . ' validates before writing' );
			}
		}
	}
}
