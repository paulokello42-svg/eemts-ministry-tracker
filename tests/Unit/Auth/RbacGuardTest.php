<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Auth;

use EEMTS\Auth\RbacGuard;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * Jurisdiction gates used by every record, story and deletion handler.
 */
final class RbacGuardTest extends TestCase {

	private const ADMIN       = [ 'isAdmin' => true ];
	private const KENYA_ND    = [ 'editableNations' => [ 'Kenya' ], 'ndNations' => [ 'Kenya' ] ];
	private const KENYA_COMMS = [ 'editableNations' => [ 'Kenya' ], 'nationalCommsNations' => [ 'Kenya' ] ];
	private const CONTINENTAL = [ 'isContinentalCommsOrAdmin' => true, 'editableNations' => [ 'Kenya', 'Ghana' ] ];
	private const VIEWER      = [ 'editableNations' => [] ];

	public static function scopeRanks(): array {
		return [
			'church'           => [ 'church', 0 ],
			'zone'             => [ 'zone', 0 ],
			'nation'           => [ 'nation', 1 ],
			'region'           => [ 'region', 2 ],
			'continent'        => [ 'continent', 3 ],
			'global'           => [ 'global', 4 ],
			'case-insensitive' => [ 'GLOBAL', 4 ],
			'unknown => nation (least privilege above church)' => [ 'galaxy', 1 ],
		];
	}

	#[DataProvider( 'scopeRanks' )]
	public function test_scope_rank( string $level, int $expected ): void {
		$this->assertSame( $expected, RbacGuard::scope_rank( $level ) );
	}

	public function test_can_edit_nation_only_within_editable_nations(): void {
		$this->assertTrue( RbacGuard::can_edit_nation( self::ADMIN, 'Anywhere' ) );
		$this->assertTrue( RbacGuard::can_edit_nation( self::KENYA_ND, 'Kenya' ) );
		$this->assertFalse( RbacGuard::can_edit_nation( self::KENYA_ND, 'Uganda' ) );
		$this->assertFalse( RbacGuard::can_edit_nation( self::KENYA_ND, 'kenya' ), 'Nation matching is exact (strict in_array).' );
		$this->assertFalse( RbacGuard::can_edit_nation( self::VIEWER, 'Kenya' ) );
		$this->assertFalse( RbacGuard::can_edit_nation( [], 'Kenya' ) );
	}

	public function test_can_delete_in_nation_matrix(): void {
		$this->assertTrue( RbacGuard::can_delete_in_nation( self::ADMIN, 'Ghana' ) );
		$this->assertTrue( RbacGuard::can_delete_in_nation( self::KENYA_ND, 'Kenya' ) );
		$this->assertFalse( RbacGuard::can_delete_in_nation( self::KENYA_ND, 'Ghana' ) );
		$this->assertTrue( RbacGuard::can_delete_in_nation( self::KENYA_COMMS, 'Kenya' ) );
		$this->assertTrue( RbacGuard::can_delete_in_nation( self::CONTINENTAL, 'Ghana' ) );
		$this->assertFalse( RbacGuard::can_delete_in_nation( self::CONTINENTAL, 'France' ), 'Continental leaders are limited to their editable nations.' );
		$this->assertFalse( RbacGuard::can_delete_in_nation( self::VIEWER, 'Kenya' ) );
	}

	public function test_can_manage_nation_setup_requires_national_director(): void {
		$this->assertTrue( RbacGuard::can_manage_nation_setup( self::KENYA_ND, 'Kenya' ) );
		$this->assertFalse( RbacGuard::can_manage_nation_setup( self::KENYA_COMMS, 'Kenya' ) );
		$this->assertTrue( RbacGuard::can_manage_nation_setup( self::ADMIN, 'Kenya' ) );
	}

	public function test_can_access_subscope_for_zone_and_church_scoped_users(): void {
		$zone   = [ 'isZoneScoped' => true, 'allowedZoneIds' => [ '7', 9 ] ];
		$church = [ 'isChurchScoped' => true, 'allowedChurchIds' => [ 42 ] ];

		$this->assertTrue( RbacGuard::can_access_subscope( $zone, 7 ), 'String IDs from the DB are normalised to int.' );
		$this->assertTrue( RbacGuard::can_access_subscope( $zone, 0 ), 'Nation-level records (zone 0) stay visible.' );
		$this->assertFalse( RbacGuard::can_access_subscope( $zone, 8 ) );

		$this->assertTrue( RbacGuard::can_access_subscope( $church, 7, 42 ) );
		$this->assertFalse( RbacGuard::can_access_subscope( $church, 7, 43 ) );
		$this->assertFalse( RbacGuard::can_access_subscope( $church, 7, 0 ), 'Church-scoped users never see unassigned records.' );

		$this->assertTrue( RbacGuard::can_access_subscope( self::ADMIN, 99, 99 ) );
	}
}
