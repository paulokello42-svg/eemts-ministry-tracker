<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Database;

use Brain\Monkey\Functions;
use EEMTS\Api\RestRoutes;
use EEMTS\Database\Installer;
use EEMTS\Mail\SmtpMailer;
use EEMTS\Tests\TestCase;

/**
 * 6.9.6: unique stock lines, passkey IDs and user emails (audit P2-4, P2-5), log retention (P2-6)
 * and the stale mail queue check (P2-9).
 */
final class IntegrityMigrationTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubOptions();
		// Every table exists; every index is missing unless a test says otherwise.
		$this->wpdb->on( 'get_var', '/^SHOW TABLES LIKE/', static fn ( string $q ): string => (string) preg_replace( "/^SHOW TABLES LIKE '([^']+)'.*$/s", '$1', $q ) );
	}

	/** @return list<string> */
	private function queries( string $needle ): array {
		$out = [];
		foreach ( $this->wpdb->calls as $c ) {
			if ( 'query' === $c['method'] && str_contains( $c['query'], $needle ) ) {
				$out[] = $c['query'];
			}
		}
		return $out;
	}

	private function index( string $table, string $name, int $non_unique ): void {
		$this->wpdb->on( 'get_results', "/SHOW INDEX FROM {$table} WHERE Key_name = '{$name}'/", [ [ 'Key_name' => $name, 'Non_unique' => $non_unique ] ] );
	}

	public function test_duplicate_stock_lines_are_merged_by_summing_then_made_unique(): void {
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_inventory GROUP BY/', [ [ 'nation_id' => 3, 'program_id' => 2, 'lang' => 'english', 'mat' => 'HFK', 'keep_id' => 10, 'total' => 75, 'cnt' => 2 ] ] );
		Installer::migrate_integrity_6_9_6();

		$this->assertSame( [ 'UPDATE wp_eemts_inventory SET init_qty = 75 WHERE id = 10' ], $this->queries( 'UPDATE wp_eemts_inventory' ) );
		$del = $this->queries( 'DELETE FROM wp_eemts_inventory' );
		$this->assertCount( 1, $del );
		$this->assertStringContainsString( "LOWER(TRIM(language)) = 'english'", $del[0] );
		$this->assertStringContainsString( 'id <> 10', $del[0] );
		$this->assertCount( 1, $this->queries( 'ADD UNIQUE KEY uniq_stock_line' ) );
	}

	public function test_existing_unique_keys_are_left_alone(): void {
		$this->index( 'wp_eemts_inventory', 'uniq_stock_line', 0 );
		$this->index( 'wp_eemts_user_passkeys', 'credential_id', 0 );
		$this->index( 'wp_eemts_users', 'email', 0 );
		Installer::migrate_integrity_6_9_6();
		$this->assertSame( [], $this->queries( 'ALTER TABLE' ) );
		$this->assertSame( [], $this->options['eemts_duplicate_user_emails'] );
	}

	public function test_plain_indexes_are_replaced_with_unique_ones(): void {
		$this->index( 'wp_eemts_inventory', 'uniq_stock_line', 0 );
		$this->index( 'wp_eemts_user_passkeys', 'credential_id', 1 );
		$this->index( 'wp_eemts_users', 'email', 1 );
		Installer::migrate_integrity_6_9_6();
		$this->assertSame( [ 'ALTER TABLE wp_eemts_user_passkeys DROP INDEX credential_id' ], $this->queries( 'DROP INDEX credential_id' ) );
		$this->assertSame( [ 'ALTER TABLE wp_eemts_users DROP INDEX email' ], $this->queries( 'DROP INDEX email' ) );
		$this->assertCount( 1, $this->queries( 'ADD UNIQUE KEY email (email)' ) );
	}

	public function test_duplicate_passkeys_keep_the_oldest_row_with_the_highest_counter(): void {
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_user_passkeys GROUP BY credential_id/', [ [ 'credential_id' => 'abc', 'keep_id' => 5, 'max_count' => 42 ] ] );
		Installer::migrate_integrity_6_9_6();
		$this->assertSame( [ 'UPDATE wp_eemts_user_passkeys SET sign_count = 42 WHERE id = 5' ], $this->queries( 'UPDATE wp_eemts_user_passkeys' ) );
		$this->assertSame( [ "DELETE FROM wp_eemts_user_passkeys WHERE credential_id = 'abc' AND id <> 5" ], $this->queries( 'DELETE FROM wp_eemts_user_passkeys' ) );
	}

	private static function userRow( int $id, int $active, string $role, string $nation = 'Kenya' ): array {
		return [ 'id' => $id, 'is_active' => $active, 'role' => $role, 'jurisdiction_scope' => 'nation', 'program_ids' => '1', 'nation' => $nation, 'is_comms' => 0, 'pin_hash' => 'h', 'totp_enabled' => 0, 'login_count' => 1 ];
	}

	public function test_same_access_duplicates_collapse_to_the_best_row(): void {
		$this->wpdb->on( 'get_col', '/GROUP BY email HAVING/', [ 'dup@example.org' ] );
		$this->wpdb->on( 'get_results', "/FROM wp_eemts_users WHERE email = 'dup@example.org'/", [ self::userRow( 8, 1, 'Leader' ), self::userRow( 3, 1, 'Leader', 'kenya' ), self::userRow( 2, 0, 'Admin' ) ] );
		Installer::migrate_integrity_6_9_6();
		$this->assertSame( [ "DELETE FROM wp_eemts_users WHERE email = 'dup@example.org' AND id <> 8" ], $this->queries( 'DELETE FROM wp_eemts_users' ) );
		$this->assertSame( [], $this->options['eemts_duplicate_user_emails'] );
		$this->assertCount( 1, $this->queries( 'ADD UNIQUE KEY email' ) );
	}

	public function test_active_rows_with_different_access_are_reported_not_merged(): void {
		$this->wpdb->on( 'get_col', '/GROUP BY email HAVING/', [ 'two@example.org' ] );
		$this->wpdb->on( 'get_results', "/FROM wp_eemts_users WHERE email = 'two@example.org'/", [ self::userRow( 8, 1, 'Leader' ), self::userRow( 9, 1, 'National Director' ), self::userRow( 2, 0, 'Leader' ) ] );
		Installer::migrate_integrity_6_9_6();
		$this->assertSame( [ "DELETE FROM wp_eemts_users WHERE email = 'two@example.org' AND is_active = 0" ], $this->queries( 'DELETE FROM wp_eemts_users' ) );
		$this->assertSame( [ 'two@example.org' ], $this->options['eemts_duplicate_user_emails'] );
		$this->assertSame( [], $this->queries( 'ADD UNIQUE KEY email' ) );
	}

	public function test_missing_tables_are_skipped_on_a_fresh_install(): void {
		$this->wpdb->on( 'get_var', '/^SHOW TABLES LIKE/', null );
		Installer::migrate_integrity_6_9_6();
		$this->assertSame( [], $this->wpdb->writes() );
	}

	// ---- Stock line upsert ------------------------------------------------------------------------

	public function test_stock_upsert_is_one_atomic_statement(): void {
		$this->wpdb->on( 'query', '/INSERT INTO wp_eemts_inventory/', 2 );
		$this->assertSame( 2, RestRoutes::upsert_stock_line( 3, 2, 'English', ' hfk ', 10, true ) );
		$q = $this->queries( 'INSERT INTO wp_eemts_inventory' );
		$this->assertCount( 1, $q );
		$this->assertStringContainsString( "VALUES (3, 2, 'English', 'HFK', 10)", $q[0] );
		$this->assertStringContainsString( 'ON DUPLICATE KEY UPDATE init_qty = init_qty + VALUES(init_qty)', $q[0] );
	}

	public function test_stock_set_with_floor_never_goes_negative(): void {
		RestRoutes::upsert_stock_line( 3, 2, 'English', 'HFK', -4, false, true );
		$q = $this->queries( 'INSERT INTO wp_eemts_inventory' )[0];
		$this->assertStringContainsString( "'HFK', 0)", $q );
		$this->assertStringContainsString( 'init_qty = GREATEST(0, VALUES(init_qty))', $q );
	}

	// ---- Log retention ----------------------------------------------------------------------------

	public function test_old_log_rows_are_pruned_in_batches_and_queued_mail_is_kept(): void {
		$this->wpdb->on( 'query', '/DELETE FROM wp_eemts_audit_logs/', 7 );
		$deleted = Installer::prune_retained_logs();
		$this->assertSame( [ 'audit' => 7, 'mail' => 1, 'telemetry' => 1 ], $deleted );

		$mail = $this->queries( 'DELETE FROM wp_eemts_mail_logs' )[0];
		$this->assertStringContainsString( "status NOT IN ('queued', 'retrying')", $mail );
		$this->assertStringContainsString( 'LIMIT 5000', $mail );
		$cutoff = gmdate( 'Y-m-d', time() - 90 * 86400 );
		$this->assertStringContainsString( "created_at < '{$cutoff}", $mail );
	}

	public function test_a_retention_of_zero_keeps_a_log_forever(): void {
		Functions\when( 'apply_filters' )->alias( static fn ( $hook, $days, $log = '' ) => 'audit' === $log ? 0 : $days );
		$this->assertSame( 0, Installer::log_retention_days( 'audit' ) );
		Installer::prune_retained_logs();
		$this->assertSame( [], $this->queries( 'DELETE FROM wp_eemts_audit_logs' ) );
		$this->assertCount( 1, $this->queries( 'DELETE FROM wp_eemts_telemetry_events' ) );
	}

	// ---- Mail queue freshness ---------------------------------------------------------------------

	public function test_stale_queue_summary_counts_mail_overdue_past_the_window(): void {
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_mail_logs/', [ 'cnt' => '4', 'oldest' => '2026-12-14 08:00:00' ] );
		$this->assertSame( [ 'count' => 4, 'oldestDueUtc' => '2026-12-14 08:00:00' ], SmtpMailer::stale_queue_summary( 15 ) );
		$q = $this->wpdb->calls[ array_key_last( $this->wpdb->calls ) ]['query'];
		$this->assertStringContainsString( "status IN ('queued', 'retrying')", $q );
		$this->assertStringContainsString( 'attempts < 3', $q );
	}

	public function test_an_empty_queue_is_fresh(): void {
		$this->assertSame( [ 'count' => 0, 'oldestDueUtc' => '' ], SmtpMailer::stale_queue_summary() );
	}
}
