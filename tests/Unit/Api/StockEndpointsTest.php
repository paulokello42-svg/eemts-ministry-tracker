<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use Brain\Monkey\Functions;
use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\Tests\TestCase;

/**
 * Stock endpoints used by the React stock forms: a replayed Add Books submit must not credit
 * the stock twice, and GET /inventory?exact=1 answers only for the nations asked for.
 */
final class StockEndpointsTest extends TestCase {

	private const TOKEN = 'session-token-stock';
	private const EMAIL = 'nd@example.org';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubTransients();
		Functions\stubs(
			[
				'current_user_can'         => false,
				'current_time'             => '2026-12-13 10:00:00',
				'sanitize_email'           => static fn ( $e ) => strtolower( trim( (string) $e ) ),
				'wp_kses_post'             => static fn ( $s ) => (string) $s,
				'sanitize_textarea_field'  => static fn ( $s ) => trim( (string) $s ),
			]
		);
		$this->wpdb->on(
			'get_row',
			'/FROM wp_eemts_sessions WHERE token_hash = \'' . hash( 'sha256', self::TOKEN ) . '\'/',
			[ 'email' => self::EMAIL, 'issued_at' => time() - 100, 'last_active' => time() - 5, 'expires_at' => time() + 600 ]
		);
		$_COOKIE['eemts_auth_token'] = self::TOKEN;
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				self::EMAIL => [
					'email'           => self::EMAIL,
					'name'            => 'Grace ND',
					'role'            => 'National Director',
					'isAdmin'         => false,
					'canRequestBooks' => true,
					'ndNations'       => [ 'Kenya' ],
					'editableNations' => [ 'Kenya' ],
					'continentMap'    => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ],
				],
			]
		);
	}

	protected function tearDown(): void {
		unset( $_COOKIE['eemts_auth_token'] );
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [] );
		parent::tearDown();
	}

	private function inventoryWrites(): array {
		return array_values( array_filter( $this->wpdb->writes(), static fn ( array $c ): bool => str_contains( $c['query'], 'eemts_inventory' ) ) );
	}

	private static function addBooks( string $key ): \WP_REST_Response {
		$req = new \WP_REST_Request( 'POST', '/eemts/v1/inventory/add-books' );
		$req->set_param( 'nation', 'Kenya' );
		$req->set_param( 'programId', 2 );
		$req->set_param( 'materialType', 'AB' );
		$req->set_param( 'language', 'Swahili' );
		$req->set_param( 'quantity', 40 );
		$req->set_param( 'notes', 'Local print run #2' );
		$req->set_param( 'idempotencyKey', $key );
		return RestRoutes::handle_add_inventory_books( $req );
	}

	public function test_replayed_direct_add_books_credits_the_stock_once(): void {
		$this->wpdb->on( 'get_var', '/FROM wp_eemts_nations WHERE name = \'Kenya\'/', 7 );

		$first = self::addBooks( 'ab-replay-1' );
		$this->assertSame( 200, $first->get_status() );
		$this->assertTrue( $first->get_data()['directApplied'] );
		$this->assertCount( 1, $this->inventoryWrites() );

		$again = self::addBooks( 'ab-replay-1' );
		$this->assertSame( 200, $again->get_status() );
		$this->assertTrue( $again->get_data()['deduplicated'] ?? false );
		$this->assertCount( 1, $this->inventoryWrites(), 'The replay must not credit the stock again.' );

		self::addBooks( 'ab-replay-2' );
		$this->assertCount( 2, $this->inventoryWrites(), 'A new key is a new addition.' );
	}

	public function test_exact_inventory_never_falls_back_to_every_nation(): void {
		$req = new \WP_REST_Request( 'GET', '/eemts/v1/inventory' );
		$req->set_param( 'nations', [ 'Peru' ] );
		$req->set_param( 'exact', '1' );
		$res = RestRoutes::handle_get_inventory( $req );

		$this->assertSame( [], $res->get_data()['byProgram'] );
		$this->assertSame( [], array_filter( $this->wpdb->calls, static fn ( array $c ): bool => str_contains( $c['query'], 'eemts_nations' ) ) );
	}

	public function test_inventory_without_exact_keeps_the_scope_fallback(): void {
		$this->wpdb->on( 'get_col', '/FROM wp_eemts_nations WHERE name IN/', [] );
		$req = new \WP_REST_Request( 'GET', '/eemts/v1/inventory' );
		$req->set_param( 'nations', [ 'Peru' ] );
		RestRoutes::handle_get_inventory( $req );

		$asked = array_values( array_filter( $this->wpdb->calls, static fn ( array $c ): bool => str_contains( $c['query'], 'FROM wp_eemts_nations WHERE name IN' ) ) );
		$this->assertCount( 1, $asked );
		$this->assertStringContainsString( "'Kenya'", $asked[0]['query'] );
	}
}
