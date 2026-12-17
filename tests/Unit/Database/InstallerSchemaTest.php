<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Database;

use Brain\Monkey\Functions;
use EEMTS\Database\Installer;
use EEMTS\Tests\TestCase;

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
		$adminSrc = (string) file_get_contents( $root . '/eemts-ministry-tracker/includes/Admin/AdminMenu.php' );
		foreach ( glob( $root . '/eemts-ministry-tracker/includes/Admin/Tabs/*.php' ) ?: [] as $tabFile ) {
			$adminSrc .= "\n" . (string) file_get_contents( $tabFile );
		}

		// 1. DB_VERSION === '6.14.1'
		$ref = new \ReflectionClass( \EEMTS\Database\Installer::class );
		$this->assertSame( '6.14.1', $ref->getConstant( 'DB_VERSION' ) );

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

		// 5. System Health 34-table parity (AdminMenu + Tabs/*Tab.php)
		$this->assertTrue( (bool) preg_match( '/DEDICATED SYSTEM HEALTH[\s\S]*?\$tables\s*=\s*\[([\s\S]*?)\];/', $adminSrc, $amMatch ) );
		preg_match_all( '/\'(eemts_[a-z0-9_]+)\'/', $amMatch[1], $amTables );
		$adminTables = array_values( array_unique( $amTables[1] ) );
		sort( $adminTables );
		$this->assertCount( 34, $adminTables );
		$this->assertSame( $installerTables, $adminTables );
	}

	public function test_rollup_monthly_table_backticks_year_month_and_uses_two_space_primary_key(): void {
		$src = (string) file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/Database/Installer.php' );
		$this->assertTrue(
			(bool) preg_match( '/CREATE TABLE \{\$p\}eemts_rollup_monthly \(([\s\S]*?)\)\s*\{\$charset\};/', $src, $m ),
			'eemts_rollup_monthly CREATE TABLE block not found.'
		);
		$body = $m[1];
		$this->assertStringContainsString( '`year_month` CHAR(7) NOT NULL,', $body );
		$this->assertStringContainsString( 'PRIMARY KEY  (id),', $body );
		$this->assertStringContainsString( 'UNIQUE KEY uniq_bucket (`year_month`, nation_id, zone_id, program_id),', $body );
		$this->assertStringContainsString( 'KEY idx_ym_nat (`year_month`, nation_id),', $body );
		$this->assertStringContainsString( 'KEY idx_nat_prog (nation_id, program_id, `year_month`),', $body );
		$this->assertStringContainsString( 'KEY idx_ym_prog (`year_month`, program_id)', $body );
		$this->assertDoesNotMatchRegularExpression( '/(?<!`)year_month/', $body );
	}

	public function test_repair_mojibake_string_repairs_corrupted_utf8_idempotently_and_preserves_clean_utf8(): void {
		// Triple-encoded Windows-1252 em dash ("Ã¢â‚¬â€ "), double-encoded em dash ("â€”"), middot ("Â·"), eacute ("Ã©"), cedilla ("franÃ§ais"), registered ("XEEÃ‚Â®").
		$cases = [
			'Admin ' . "\xC3\x83\xC2\xA2\xC3\xA2\xE2\x80\x9A\xC2\xAC\xC3\xA2\xE2\x82\xAC\xC2\x9D" . ' EEMTS' => 'Admin — EEMTS',
			'Admin ' . "\xC3\xA2\xE2\x82\xAC\xE2\x80\x9D" . ' EEMTS'                                         => 'Admin — EEMTS',
			'Kenya ' . "\xC3\x82\xC2\xB7" . ' East Africa'                                                    => 'Kenya · East Africa',
			'Caf' . "\xC3\x83\xC2\xA9"                                                                        => 'Café',
			'fran' . "\xC3\x83\xC2\xA7" . 'ais'                                                               => 'français',
			'XEE' . "\xC3\x83\xE2\x80\x9A\xC3\x82\xC2\xAE"                                                    => 'XEE®',
		];

		foreach ( $cases as $corrupted => $expected ) {
			$repaired = Installer::repair_mojibake_string( $corrupted );
			$this->assertSame( $expected, $repaired );
			// Idempotency: running repair again must be a strict no-op.
			$this->assertSame( $expected, Installer::repair_mojibake_string( $repaired ) );
		}

		// Clean UTF-8 across Latin accents, punctuation, CJK, Arabic, and emoji must remain untouched.
		$cleanSamples = [
			'Admin — EEMTS · Kenya',
			'français · português · español · mooré',
			'日本語のテスト',
			'اختبار اللغة العربية',
			'Ministry Map 🌍',
			'',
		];
		foreach ( $cleanSamples as $clean ) {
			$this->assertSame( $clean, Installer::repair_mojibake_string( $clean ) );
		}
	}

	public function test_maybe_upgrade_self_heals_rollup_table_and_mojibake_when_already_on_6_13_0(): void {
		$this->stubWordPressBasics();
		$this->stubOptions();
		Functions\stubs(
			[
				'wp_next_scheduled' => 1234567890,
				'is_admin'          => false,
			]
		);

		$this->options['eemts_db_version']        = '6.14.1';
		$this->options['eemts_brand_portal_title'] = 'EEMTS ' . "\xC3\x83\xC2\xA2\xC3\xA2\xE2\x80\x9A\xC2\xAC\xC3\xA2\xE2\x82\xAC\xC2\x9D" . ' Portal';
		$this->options['eemts_brand_org_name']     = 'Evangelism Explosion ' . "\xC3\x82\xC2\xB7" . ' Global';

		$rollup_table = 'wp_eemts_rollup_monthly';
		$this->wpdb->on( 'get_var', '/SHOW TABLES LIKE/i', $rollup_table );

		Installer::maybe_upgrade();

		$this->assertSame( '1', $this->options['eemts_rollup_table_verified_6130'] ?? null );
		$this->assertSame( '1', $this->options['eemts_mojibake_repaired_6130'] ?? null );
		$this->assertSame( '1', $this->options['eemts_min_words_60_migrated_6140'] ?? null );
		$this->assertSame( '1', $this->options['eemts_gemini_model_migrated_6141'] ?? null );
		$this->assertSame( 'EEMTS — Portal', $this->options['eemts_brand_portal_title'] );
		$this->assertSame( 'Evangelism Explosion · Global', $this->options['eemts_brand_org_name'] );

		// Second call when all flags are set must be an idempotent no-op (zero SQL queries).
		$this->wpdb->calls = [];
		Installer::maybe_upgrade();
		$this->assertCount( 0, $this->wpdb->calls );

		// Verify maybe_upgrade() runs self-heal checks outside the DB_VERSION !== branch.
		$src = (string) file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/Database/Installer.php' );
		$this->assertMatchesRegularExpression(
			'/if\s*\(\s*!\s*get_option\(\s*\'eemts_rollup_table_verified_6130\'\s*\)\s*\)[\s\S]*?SHOW TABLES LIKE %s[\s\S]*?self::create_tables\(\)[\s\S]*?update_option\(\s*\'eemts_rollup_table_verified_6130\'/',
			$src
		);
		$this->assertMatchesRegularExpression(
			'/if\s*\(\s*!\s*get_option\(\s*\'eemts_mojibake_repaired_6130\'\s*\)\s*\)\s*\{\s*self::migrate_mojibake_6_13_0\(\);/',
			$src
		);
	}

	public function test_migrate_min_words_60_updates_legacy_programs_idempotently(): void {
		$this->stubWordPressBasics();
		$this->stubOptions();
		Functions\stubs(
			[
				'wp_next_scheduled' => 1234567890,
				'is_admin'          => false,
			]
		);

		$this->options['eemts_db_version']                  = '6.14.1';
		$this->options['eemts_rollup_table_verified_6130']  = '1';
		$this->options['eemts_mojibake_repaired_6130']      = '1';

		$prog_table = 'wp_eemts_programs';
		$this->wpdb->on( 'get_var', '/SHOW TABLES LIKE/i', $prog_table );
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_programs/',
			[
				[
					'id'                      => 1,
					'story_collection_config' => json_encode( [ 'require_media' => true, 'min_words' => 30, 'max_mb' => 40, 'checklist' => [ 'WHO?' ] ] ),
				],
				[
					'id'                      => 2,
					'story_collection_config' => json_encode( [ 'require_media' => false, 'min_words' => 80, 'max_mb' => 40 ] ),
				],
			]
		);

		Installer::maybe_upgrade();

		$this->assertSame( '1', $this->options['eemts_min_words_60_migrated_6140'] ?? null );
		$this->assertSame( '1', $this->options['eemts_gemini_model_migrated_6141'] ?? null );
		$updates = array_values( array_filter( $this->wpdb->calls, static fn ( array $c ): bool => 'update' === $c['method'] ) );
		$this->assertCount( 1, $updates );
		$this->assertSame( [ 'id' => 1 ], $updates[0]['args'][1] );
		$decoded = json_decode( (string) $updates[0]['args'][0]['story_collection_config'], true );
		$this->assertSame( 60, $decoded['min_words'] );
		$this->assertTrue( $decoded['require_media'] );
		$this->assertSame( [ 'WHO?' ], $decoded['checklist'] );

		// Subsequent call on already-migrated 6.14.1 site executes 0 queries.
		$this->wpdb->calls = [];
		Installer::maybe_upgrade();
		$this->assertCount( 0, $this->wpdb->calls );
	}
}
