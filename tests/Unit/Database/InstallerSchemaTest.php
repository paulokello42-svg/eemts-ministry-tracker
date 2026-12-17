<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Database;

use PHPUnit\Framework\TestCase;

/**
 * Verifies every CREATE TABLE definition in Installer::create_tables() only indexes columns
 * that actually exist in that table, preventing silent dbDelta() failures like missing tables.
 */
final class InstallerSchemaTest extends TestCase {

	public function test_every_table_key_references_existing_columns(): void {
		$path = dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/Database/Installer.php';
		$src  = (string) file_get_contents( $path );

		preg_match_all( '/CREATE TABLE\s+([^\(\s]+)\s*\(([\s\S]*?)\)\s*\{\$charset\}/', $src, $matches, PREG_SET_ORDER );
		$this->assertGreaterThanOrEqual( 25, count( $matches ), 'Expected all EEMTS tables in Installer::create_tables().' );

		$table_names = [];
		foreach ( $matches as $match ) {
			$table         = trim( $match[1] );
			$table_names[] = $table;
			$body          = $match[2];
			$cols          = [];
			$keys          = [];

			foreach ( preg_split( '/\r?\n/', $body ) ?: [] as $raw_line ) {
				$line = rtrim( trim( $raw_line ), ',' );
				if ( '' === $line ) {
					continue;
				}
				if ( preg_match( '/^(?:PRIMARY|UNIQUE|FULLTEXT|SPATIAL)?\s*(?:KEY|INDEX)\b/i', $line ) ) {
					if ( preg_match( '/\((.+)\)\s*$/', $line, $km ) ) { // outer parentheses: keeps prefix lengths like col(191)
						$key_cols = array_map(
							static fn ( string $c ): string => trim( preg_replace( '/\(\d+\)$/', '', str_replace( '`', '', trim( $c ) ) ) ?? '' ),
							explode( ',', $km[1] )
						);
						$keys[]   = [ 'line' => $line, 'cols' => $key_cols ];
					}
				} elseif ( preg_match( '/^`?([a-zA-Z0-9_]+)`?\s+/', $line, $cm ) ) {
					$cols[ $cm[1] ] = true;
				}
			}

			foreach ( $keys as $key ) {
				foreach ( $key['cols'] as $col ) {
					$this->assertArrayHasKey(
						$col,
						$cols,
						sprintf( 'Table %s key "%s" references missing column "%s".', $table, $key['line'], $col )
					);
				}
			}
		}

		$this->assertContains( '{$p}eemts_workshops', $table_names );
	}

	public function test_sessions_table_carries_the_mfa_pending_flag(): void {
		$src = (string) file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/Database/Installer.php' );
		$this->assertMatchesRegularExpression( '/CREATE TABLE \{\$p\}eemts_sessions \([^;]*\bmfa_pending TINYINT\(1\) NOT NULL DEFAULT 0,/', $src );
	}

	public function test_upgrade_runs_the_6_9_5_privacy_migration_once(): void {
		$src = (string) file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/Database/Installer.php' );
		$this->assertStringContainsString( 'self::migrate_privacy_6_9_5();', $src );
		$this->assertMatchesRegularExpression( '/function migrate_privacy_6_9_5\(\)[\s\S]*?eemts_translation_cache_purged_695[\s\S]*?Translator::clear_cache\(\)/', $src );
	}

	public function test_zones_table_includes_geo_code_and_composite_index(): void {
		$src = (string) file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/Database/Installer.php' );
		$this->assertMatchesRegularExpression(
			'/CREATE TABLE \{\$p\}eemts_zones \([^;]*\bgeo_code VARCHAR\(40\) NOT NULL DEFAULT \'\',[^;]*KEY idx_zone_geo \(nation_id, geo_code\)/',
			$src
		);
		$this->assertStringContainsString( 'ADD COLUMN geo_code VARCHAR(40)', $src );
		$this->assertStringContainsString( 'ADD KEY idx_zone_geo (nation_id, geo_code)', $src );
	}

	public function test_write_security_shields_v4_exempts_topo_json_while_denying_plain_json(): void {
		$src = (string) file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/Database/Installer.php' );
		$this->assertStringContainsString( 'EEMTS Security Shield v4', $src );
		$this->assertMatchesRegularExpression( '/<FilesMatch \\\\"([^"]*topo[^"]*)\\\\"/', $src );
		preg_match( '/<FilesMatch \\\\"([^"]*topo[^"]*)\\\\"/', $src, $m );
		$apacheRegex = stripcslashes( $m[1] );
		$this->assertSame( '(?i)(?<!\.topo)\.json$', $apacheRegex );

		$pcre = '/' . $apacheRegex . '/';
		$this->assertSame( 0, preg_match( $pcre, 'world-countries-110m.topo.json' ) );
		$this->assertSame( 0, preg_match( $pcre, 'KE.topo.json' ) );
		$this->assertSame( 0, preg_match( $pcre, 'KE.TOPO.JSON' ) );
		$this->assertSame( 1, preg_match( $pcre, 'composer.json' ) );
		$this->assertSame( 1, preg_match( $pcre, 'secrets.json' ) );
		$this->assertSame( 1, preg_match( $pcre, 'SECRETS.JSON' ) );
	}

	public function test_background_jobs_schema_db_version_and_34_table_parity(): void {
		$root          = dirname( __DIR__, 3 );
		$installerSrc  = (string) file_get_contents( $root . '/eemts-ministry-tracker/includes/Database/Installer.php' );
		$uninstallSrc  = (string) file_get_contents( $root . '/eemts-ministry-tracker/uninstall.php' );
		$adminMenuSrc  = (string) file_get_contents( $root . '/eemts-ministry-tracker/includes/Admin/AdminMenu.php' );

		// 1. DB_VERSION === '6.13.0'
		$ref = new \ReflectionClass( \EEMTS\Database\Installer::class );
		$this->assertSame( '6.13.0', $ref->getConstant( 'DB_VERSION' ) );

		// 2. eemts_background_jobs table structure & indexes
		$this->assertMatchesRegularExpression(
			'/CREATE TABLE \{\$p\}eemts_background_jobs \([\s\S]*?\bid CHAR\(36\) NOT NULL,[\s\S]*?\bcreated_by_email VARCHAR\(190\) NOT NULL DEFAULT \'\',[\s\S]*?PRIMARY KEY  \(id\),[\s\S]*?KEY idx_status_updated \(status, updated_at\),[\s\S]*?KEY idx_creator_created \(created_by_email, created_at\),[\s\S]*?KEY idx_expires \(expires_at\)/',
			$installerSrc
		);

		// 3. Extract all 34 tables from Installer::create_tables()
		preg_match_all( '/CREATE TABLE\s+\{\$p\}(eemts_[a-z0-9_]+)\s*\(/', $installerSrc, $instMatches );
		$installerTables = array_values( array_unique( $instMatches[1] ) );
		sort( $installerTables );
		$this->assertCount( 34, $installerTables );
		$this->assertContains( 'eemts_background_jobs', $installerTables );

		// 4. uninstall.php 34-table parity
		$this->assertTrue( (bool) preg_match( '/\$tables\s*=\s*\[([\s\S]*?)\];/', $uninstallSrc, $unMatch ) );
		preg_match_all( '/\'(eemts_[a-z0-9_]+)\'/', $unMatch[1], $unTables );
		$uninstallTables = array_values( array_unique( $unTables[1] ) );
		sort( $uninstallTables );
		$this->assertCount( 34, $uninstallTables );
		$this->assertSame( $installerTables, $uninstallTables );

		// 5. AdminMenu.php System Health 34-table parity
		$this->assertTrue( (bool) preg_match( '/DEDICATED SYSTEM HEALTH[\s\S]*?\$tables\s*=\s*\[([\s\S]*?)\];/', $adminMenuSrc, $amMatch ) );
		preg_match_all( '/\'(eemts_[a-z0-9_]+)\'/', $amMatch[1], $amTables );
		$adminTables = array_values( array_unique( $amTables[1] ) );
		sort( $adminTables );
		$this->assertCount( 34, $adminTables );
		$this->assertSame( $installerTables, $adminTables );
	}
}
