<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Admin;

use Brain\Monkey\Functions;
use EEMTS\Admin\AdminMenu;
use EEMTS\Tests\Doubles\NonceCheckFailed;
use EEMTS\Tests\Doubles\WpDieException;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * Every WP Admin form handler (admin-post.php?action=eemts_*) must:
 *   1. verify its own nonce before doing anything, and
 *   2. require the manage_options capability,
 * and must write nothing when either check fails.
 *
 * Handlers are discovered from AdminMenu::init()'s source, so a newly added handler is covered
 * automatically (and fails here if it skips either check).
 */
final class AdminFormSecurityTest extends TestCase {

	/** @var array<string, array{0: string, 1: string}>|null */
	private static ?array $handlers = null;

	/** @return array<string, array{0: string, 1: string}> hook => [ method, nonce action ] */
	public static function adminPostHandlers(): array {
		if ( null !== self::$handlers ) {
			return self::$handlers;
		}
		$src = (string) file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/Admin/AdminMenu.php' );
		preg_match_all( "/add_action\(\s*'admin_post_(\w+)'\s*,\s*\[\s*__CLASS__\s*,\s*'(\w+)'\s*\]/", $src, $m, PREG_SET_ORDER );
		$out = [];
		foreach ( $m as [ , $hook, $method ] ) {
			$body = '';
			if ( preg_match( '/function\s+' . $method . '\s*\([^)]*\)[^{]*\{(.{0,300})/s', $src, $b ) ) {
				$body = $b[1];
			}
			$nonce = preg_match( "/check_admin_referer\(\s*'([^']+)'/", $body, $n ) ? $n[1] : '';
			$out[ $hook ] = [ $method, $nonce ];
		}
		return self::$handlers = $out;
	}

	public function test_handler_discovery_found_the_admin_forms(): void {
		$handlers = self::adminPostHandlers();
		$this->assertGreaterThanOrEqual( 42, count( $handlers ), 'Expected at least the 42 admin-post handlers present in 6.9.1.' );
		foreach ( $handlers as $hook => [ $method ] ) {
			$this->assertTrue( method_exists( AdminMenu::class, $method ), "admin_post_{$hook} points at missing method {$method} (fatal TypeError when the form is submitted)." );
		}
	}

	public function test_every_handler_uses_its_own_named_nonce(): void {
		$nonces = [];
		foreach ( self::adminPostHandlers() as $hook => [ $method, $nonce ] ) {
			$this->assertNotSame( '', $nonce, "{$method} must call check_admin_referer( '<action>' ) as its first statement." );
			$this->assertNotSame( '-1', $nonce, "{$method} must not use the default (-1) nonce action." );
			$nonces[] = $nonce;
		}
		$this->assertSame( array_unique( $nonces ), $nonces, 'Each form must have a distinct nonce action so a nonce for one form cannot authorise another.' );
	}

	public function test_init_registers_handlers_for_logged_in_users_only(): void {
		$this->stubWordPressBasics();
		AdminMenu::init();

		foreach ( self::adminPostHandlers() as $hook => [ $method ] ) {
			$this->assertNotFalse(
				has_action( 'admin_post_' . $hook, [ AdminMenu::class, $method ] ),
				"admin_post_{$hook} is not registered by AdminMenu::init()."
			);
			$this->assertFalse(
				has_action( 'admin_post_nopriv_' . $hook ),
				"admin_post_nopriv_{$hook} would expose an admin action to logged-out visitors."
			);
		}
	}

	#[DataProvider( 'adminPostHandlers' )]
	public function test_invalid_nonce_stops_the_request_before_any_capability_check_or_write( string $method, string $nonce ): void {
		Functions\expect( 'check_admin_referer' )
			->once()
			->with( $nonce )
			->andReturnUsing(
				static function () use ( $nonce ) {
					throw new NonceCheckFailed( $nonce );
				}
			);
		Functions\expect( 'current_user_can' )->never();

		$stopped = false;
		try {
			AdminMenu::{$method}();
		} catch ( NonceCheckFailed $e ) {
			$stopped = true;
		}

		$this->assertTrue( $stopped, "{$method} continued after a failed nonce check." );
		$this->assertNoDatabaseWrites( $method );
	}

	#[DataProvider( 'adminPostHandlers' )]
	public function test_user_without_manage_options_is_rejected_with_no_side_effects( string $method, string $nonce ): void {
		Functions\expect( 'check_admin_referer' )->once()->with( $nonce )->andReturn( 1 );
		Functions\expect( 'current_user_can' )->once()->with( 'manage_options' )->andReturn( false );
		$this->stubWpDie();

		$died = false;
		try {
			AdminMenu::{$method}();
		} catch ( WpDieException $e ) {
			$died = true;
		}

		$this->assertTrue( $died, "{$method} did not call wp_die() for a user lacking manage_options." );
		$this->assertNoDatabaseWrites( $method );
	}

	public function test_data_version_bump_requires_admin_capability(): void {
		$this->stubWordPressBasics();
		$_POST['action'] = 'eemts_save_program';

		Functions\when( 'current_user_can' )->justReturn( false );
		Functions\expect( 'update_option' )->never();
		AdminMenu::maybe_bump_data_version();

		Functions\when( 'current_user_can' )->justReturn( true );
		Functions\expect( 'update_option' )->once()->with( 'eemts_data_version', \Mockery::type( 'string' ), false );
		AdminMenu::maybe_bump_data_version();
	}

	public function test_data_version_is_not_bumped_for_non_eemts_actions(): void {
		$this->stubWordPressBasics();
		Functions\when( 'current_user_can' )->justReturn( true );
		Functions\expect( 'update_option' )->never();

		$_POST['action'] = 'some_other_plugin_save';
		AdminMenu::maybe_bump_data_version();

		unset( $_POST['action'] );
		AdminMenu::maybe_bump_data_version();
		$this->addToAssertionCount( 1 );
	}

	public function test_cdn_scripts_get_subresource_integrity(): void {
		Functions\stubEscapeFunctions();
		$tag = "<script src='https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js' id='eemts-admin-chartjs-js'></script>\n";

		$out = AdminMenu::add_cdn_sri_attributes( $tag, 'eemts-admin-chartjs' );
		$this->assertStringContainsString( 'integrity="sha384-', $out );
		$this->assertStringContainsString( 'crossorigin="anonymous"', $out );

		$this->assertSame( $tag, AdminMenu::add_cdn_sri_attributes( $tag, 'some-other-handle' ), 'Unrelated scripts are untouched.' );
		$this->assertSame( $out, AdminMenu::add_cdn_sri_attributes( $out, 'eemts-admin-chartjs' ), 'Never adds a second integrity attribute.' );
	}
}
