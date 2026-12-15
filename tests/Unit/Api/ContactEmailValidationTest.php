<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use Brain\Monkey\Functions;
use EEMTS\Api\RestRoutes;
use EEMTS\Tests\TestCase;

/**
 * 6.11.1: a coordinator email that is filled in but invalid is rejected with a field error, instead of
 * sanitize_email() silently turning it into '' while the save reports success.
 */
final class ContactEmailValidationTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		Functions\when( 'is_email' )->alias( static fn ( $e ) => (bool) filter_var( $e, FILTER_VALIDATE_EMAIL ) ? $e : false );
	}

	private static function check( $value ): ?\WP_REST_Response {
		$req = new \WP_REST_Request( 'POST', '/eemts/v1/implementations' );
		if ( null !== $value ) {
			$req->set_param( 'coordEmail', $value );
		}
		return self::callPrivate( RestRoutes::class, 'invalid_email_param', $req, 'coordEmail' );
	}

	public function test_empty_or_missing_email_is_allowed(): void {
		$this->assertNull( self::check( null ) );
		$this->assertNull( self::check( '' ) );
		$this->assertNull( self::check( '   ' ) );
	}

	public function test_valid_email_is_allowed(): void {
		$this->assertNull( self::check( 'coordinator@church.org' ) );
		$this->assertNull( self::check( '  coordinator@church.org ' ) );
	}

	public function test_invalid_email_is_a_400_with_the_field_name(): void {
		$res = self::check( 'coordinator at church' );
		$this->assertInstanceOf( \WP_REST_Response::class, $res );
		$this->assertSame( 400, $res->get_status() );
		$this->assertSame( 'coordEmail', $res->get_data()['field'] );
	}

	public function test_every_contact_save_route_checks_the_email_before_writing(): void {
		$src = (string) file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/Api/RestRoutes.php' );
		foreach ( [ 'handle_save_zone', 'handle_save_church', 'handle_save_implementation' ] as $fn ) {
			$start = strpos( $src, 'public static function ' . $fn . '(' );
			$this->assertNotFalse( $start, $fn );
			$body  = substr( $src, $start, 3000 );
			$check = strpos( $body, "invalid_email_param( \$request, 'coordEmail' )" );
			$this->assertNotFalse( $check, $fn . ' validates coordEmail' );
			$write = strpos( $body, '$wpdb->insert' ) ?: strpos( $body, 'upsert_' );
			if ( false !== $write ) {
				$this->assertLessThan( $write, $check, $fn . ' validates before writing' );
			}
		}
	}
}
