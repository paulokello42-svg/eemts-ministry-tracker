<?php
namespace EEMTS\Database;

use EEMTS\Auth\UserManager;
use EEMTS\Programs\ProgramRegistry;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Installer {

	private const DB_VERSION_OPTION = 'eemts_db_version';
	private const DB_VERSION        = '6.14.1';

	public static function activate(): void {
		self::migrate_integrity_6_9_6(); // idempotent; also lets "Verify & Repair Schema" finish a manual user merge
		self::create_tables();
		self::maybe_upgrade_columns();
		self::seed_defaults();
		self::write_security_shields();
		self::ensure_cron_scheduled();
		if ( class_exists( '\EEMTS\Storage\LocalMediaStore' ) ) {
			\EEMTS\Storage\LocalMediaStore::ensure_story_root_guards();
		}
		if ( did_action( 'init' ) ) {
			self::ensure_portal_page();
		} else {
			add_action( 'init', [ __CLASS__, 'ensure_portal_page' ], 20 );
		}
		update_option( self::DB_VERSION_OPTION, self::DB_VERSION );
	}

	public static function maybe_upgrade(): void {
		self::ensure_cron_scheduled();
		if ( get_option( self::DB_VERSION_OPTION ) !== self::DB_VERSION ) {
			// Must run before create_tables(): dbDelta cannot add a UNIQUE key over duplicate rows or
			// turn an existing plain index into a unique one.
			self::migrate_integrity_6_9_6();
			self::create_tables();
			self::maybe_upgrade_columns();
			self::seed_defaults();
			if ( class_exists( '\EEMTS\Database\RollupEngine' ) ) {
				try {
					\EEMTS\Database\RollupEngine::reconcile_recent( 24, 500 );
				} catch ( \Throwable $e ) {
					// Non-fatal on upgrade; daily maintenance cron also reconciles.
				}
			}
			self::write_security_shields();
			if ( did_action( 'init' ) ) {
				self::ensure_portal_page();
			} else {
				add_action( 'init', [ __CLASS__, 'ensure_portal_page' ], 20 );
			}
			self::migrate_security_6_9_1();
			self::migrate_privacy_6_9_5();
			if ( class_exists( '\EEMTS\Storage\DriveBackupWorker' ) ) {
				\EEMTS\Storage\DriveBackupWorker::deduplicate_story_media();
				// 6.11: photo sizes for the cover story, and story authors resolved once here instead of
				// reading story folders on every GET /governance.
				\EEMTS\Storage\DriveBackupWorker::backfill_media_dimensions();
				\EEMTS\Storage\DriveBackupWorker::backfill_all_story_authors();
			}
			if ( class_exists( '\EEMTS\I18n\Translator' ) ) {
				$cur_g = (string) get_option( \EEMTS\I18n\Translator::OPTION_GLOSSARY, '' );
				if ( '' === trim( $cur_g ) || substr_count( $cur_g, "\n" ) < 25 ) {
					update_option( \EEMTS\I18n\Translator::OPTION_GLOSSARY, \EEMTS\I18n\Translator::get_default_glossary(), false );
				}
				\EEMTS\I18n\Translator::migrate_deprecated_gemini_model();
				update_option( 'eemts_gemini_model_migrated_6141', '1', true );
			}
			update_option( self::DB_VERSION_OPTION, self::DB_VERSION );
		} elseif ( function_exists( 'is_admin' ) && is_admin() && ! get_option( 'eemts_workshops_table_verified_692' ) ) {
			global $wpdb;
			$ws_table = $wpdb->prefix . 'eemts_workshops';
			if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $ws_table ) ) !== $ws_table ) {
				self::create_tables();
			}
			if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $ws_table ) ) === $ws_table ) {
				update_option( 'eemts_workshops_table_verified_692', '1', true );
			}
		}

		// 6.13.0 self-healing (runs even when DB_VERSION already reads 6.13.0): ensure eemts_rollup_monthly exists and is populated.
		if ( ! get_option( 'eemts_rollup_table_verified_6130' ) ) {
			global $wpdb;
			if ( isset( $wpdb ) ) {
				$rollup_table = $wpdb->prefix . 'eemts_rollup_monthly';
				if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $rollup_table ) ) !== $rollup_table ) {
					self::create_tables();
				}
				if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $rollup_table ) ) === $rollup_table ) {
					if ( class_exists( '\EEMTS\Database\RollupEngine' ) ) {
						try {
							\EEMTS\Database\RollupEngine::reconcile_recent( 24, 500 );
						} catch ( \Throwable $e ) {
							// Non-fatal; daily maintenance cron also reconciles.
						}
					}
					update_option( 'eemts_rollup_table_verified_6130', '1', true );
				}
			}
		}

		// 6.13.0 one-time idempotent DB mojibake repair (independent of DB_VERSION so sites already on 6.13.0 self-heal).
		if ( ! get_option( 'eemts_mojibake_repaired_6130' ) ) {
			self::migrate_mojibake_6_13_0();
		}

		// 6.14.0 one-time idempotent minimum story word count migration (30 -> 60).
		if ( ! get_option( 'eemts_min_words_60_migrated_6140' ) ) {
			self::migrate_min_words_60_6_14_0();
		}

		// 6.14.1 one-time idempotent deprecated Gemini model migration (gemini-2.5-flash -> gemini-3.5-flash-lite).
		if ( ! get_option( 'eemts_gemini_model_migrated_6141' ) ) {
			if ( class_exists( '\EEMTS\I18n\Translator' ) ) {
				\EEMTS\I18n\Translator::migrate_deprecated_gemini_model();
			}
			update_option( 'eemts_gemini_model_migrated_6141', '1', true );
		}
	}

	/**
	 * DATA INTEGRITY (6.9.6, audit P2-4 / P2-5): removes duplicate rows, then makes these keys unique:
	 *  - inventory (nation, programme, language, material type): duplicate stock lines are merged
	 *    into the oldest row with their quantities summed (every reader already sums them);
	 *  - passkey credential_id: the oldest binding is kept, with the highest signature counter;
	 *  - users.email: inactive rows are dropped when the email has an active row, and active rows
	 *    that grant exactly the same roles, scopes and programmes are collapsed into the one with a
	 *    PIN (then 2FA, then most sign-ins). Active rows that grant DIFFERENT access are never merged
	 *    automatically (that could pair one row's role with another row's scope); they are listed in
	 *    the `eemts_duplicate_user_emails` option for System Health, and users.email becomes unique
	 *    on the first upgrade or schema repair after an administrator merges them.
	 * Idempotent; safe on a fresh install (tables that do not exist yet are skipped).
	 */
	public static function migrate_integrity_6_9_6(): void {
		global $wpdb;
		$p = $wpdb->prefix;

		// Inventory stock lines.
		$inv = "{$p}eemts_inventory";
		if ( self::table_exists( $inv ) ) {
			$groups = (array) $wpdb->get_results(
				"SELECT nation_id, program_id, LOWER(TRIM(language)) AS lang, UPPER(TRIM(material_type)) AS mat,
				        MIN(id) AS keep_id, SUM(init_qty) AS total, COUNT(*) AS cnt
				 FROM {$inv} GROUP BY nation_id, program_id, LOWER(TRIM(language)), UPPER(TRIM(material_type)) HAVING COUNT(*) > 1",
				ARRAY_A
			);
			foreach ( $groups as $g ) {
				$wpdb->query( $wpdb->prepare( "UPDATE {$inv} SET init_qty = %d WHERE id = %d", (int) $g['total'], (int) $g['keep_id'] ) );
				$wpdb->query(
					$wpdb->prepare(
						"DELETE FROM {$inv} WHERE nation_id = %d AND program_id = %d AND LOWER(TRIM(language)) = %s AND UPPER(TRIM(material_type)) = %s AND id <> %d",
						(int) $g['nation_id'],
						(int) $g['program_id'],
						(string) $g['lang'],
						(string) $g['mat'],
						(int) $g['keep_id']
					)
				);
			}
			if ( null === self::index_is_unique( $inv, 'uniq_stock_line' ) ) {
				$wpdb->query( "ALTER TABLE {$inv} ADD UNIQUE KEY uniq_stock_line (nation_id,program_id,language,material_type)" );
			}
		}

		// Passkey credential IDs.
		$pk = "{$p}eemts_user_passkeys";
		if ( self::table_exists( $pk ) ) {
			$dups = (array) $wpdb->get_results(
				"SELECT credential_id, MIN(id) AS keep_id, MAX(sign_count) AS max_count FROM {$pk} GROUP BY credential_id HAVING COUNT(*) > 1",
				ARRAY_A
			);
			foreach ( $dups as $d ) {
				$wpdb->query( $wpdb->prepare( "UPDATE {$pk} SET sign_count = %d WHERE id = %d", (int) $d['max_count'], (int) $d['keep_id'] ) );
				$wpdb->query( $wpdb->prepare( "DELETE FROM {$pk} WHERE credential_id = %s AND id <> %d", (string) $d['credential_id'], (int) $d['keep_id'] ) );
			}
			if ( false === self::index_is_unique( $pk, 'credential_id' ) ) {
				$wpdb->query( "ALTER TABLE {$pk} DROP INDEX credential_id" );
			}
			if ( true !== self::index_is_unique( $pk, 'credential_id' ) ) {
				$wpdb->query( "ALTER TABLE {$pk} ADD UNIQUE KEY credential_id (credential_id(191))" );
			}
		}

		// User emails.
		$users = "{$p}eemts_users";
		if ( self::table_exists( $users ) ) {
			$conflicts = self::dedupe_user_emails( $users );
			update_option( 'eemts_duplicate_user_emails', $conflicts, false );
			if ( empty( $conflicts ) && true !== self::index_is_unique( $users, 'email' ) ) {
				if ( false === self::index_is_unique( $users, 'email' ) ) {
					$wpdb->query( "ALTER TABLE {$users} DROP INDEX email" );
				}
				$wpdb->query( "ALTER TABLE {$users} ADD UNIQUE KEY email (email)" );
			}
		}
	}

	/**
	 * Collapses duplicate user rows that are safe to collapse (see migrate_integrity_6_9_6) and
	 * returns the emails whose active rows grant different access and need a manual merge.
	 *
	 * @return list<string>
	 */
	public static function dedupe_user_emails( string $users ): array {
		global $wpdb;
		$emails    = (array) $wpdb->get_col( "SELECT email FROM {$users} GROUP BY email HAVING COUNT(*) > 1" );
		$conflicts = [];
		foreach ( $emails as $email ) {
			$rows = (array) $wpdb->get_results(
				$wpdb->prepare(
					"SELECT id, is_active, role, jurisdiction_scope, program_ids, nation, is_comms, pin_hash, totp_enabled, login_count
					 FROM {$users} WHERE email = %s
					 ORDER BY is_active DESC, (pin_hash <> '') DESC, totp_enabled DESC, login_count DESC, id ASC",
					(string) $email
				),
				ARRAY_A
			);
			if ( count( $rows ) < 2 ) {
				continue;
			}
			$active = array_values( array_filter( $rows, static fn ( array $r ): bool => 1 === (int) $r['is_active'] ) );
			$pool   = ! empty( $active ) ? $active : $rows;
			$grants = array_unique(
				array_map(
					static fn ( array $r ): string => implode( '|', [ trim( (string) $r['role'] ), trim( (string) $r['jurisdiction_scope'] ), trim( (string) $r['program_ids'] ), strtolower( trim( (string) $r['nation'] ) ), (int) $r['is_comms'] ] ),
					$pool
				)
			);
			if ( count( $active ) > 1 && count( $grants ) > 1 ) {
				$conflicts[] = (string) $email;
				// Still drop inactive rows: they grant nothing and can shadow the active PIN.
				$wpdb->query( $wpdb->prepare( "DELETE FROM {$users} WHERE email = %s AND is_active = 0", (string) $email ) );
				continue;
			}
			$keep_id = (int) $rows[0]['id']; // best row by the ORDER BY above
			$wpdb->query( $wpdb->prepare( "DELETE FROM {$users} WHERE email = %s AND id <> %d", (string) $email, $keep_id ) );
		}
		return $conflicts;
	}

	private static function table_exists( string $table ): bool {
		global $wpdb;
		return $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $table ) ) === $table;
	}

	/**
	 * Idempotent column & index migrations for pre-existing tables.
	 */
	public static function maybe_upgrade_columns(): void {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return;
		}
		$p     = $wpdb->prefix;
		$zones = "{$p}eemts_zones";
		if ( self::table_exists( $zones ) ) {
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
			$col = $wpdb->get_var( $wpdb->prepare( "SHOW COLUMNS FROM {$zones} LIKE %s", 'geo_code' ) );
			if ( null === $col || '' === (string) $col ) {
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				$wpdb->query( "ALTER TABLE {$zones} ADD COLUMN geo_code VARCHAR(40) NOT NULL DEFAULT '' AFTER code" );
			}
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
			$idx = (array) $wpdb->get_results( $wpdb->prepare( "SHOW INDEX FROM {$zones} WHERE Key_name = %s", 'idx_zone_geo' ), ARRAY_A );
			if ( empty( $idx ) ) {
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				$wpdb->query( "ALTER TABLE {$zones} ADD KEY idx_zone_geo (nation_id, geo_code)" );
			}
		}
	}

	/**
	 * true = the index exists and is unique, false = it exists and is not unique, null = no such index.
	 */
	private static function index_is_unique( string $table, string $index ): ?bool {
		global $wpdb;
		$rows = (array) $wpdb->get_results( $wpdb->prepare( "SHOW INDEX FROM {$table} WHERE Key_name = %s", $index ), ARRAY_A );
		if ( empty( $rows ) ) {
			return null;
		}
		return 0 === (int) ( $rows[0]['Non_unique'] ?? 1 );
	}

	/**
	 * One-time 6.9.5 privacy migration: empties the machine-translation cache. Before 6.9.5 the
	 * portal also sent record and story text (names, places, notes) for translation, and the cache
	 * kept those results. Interface text is translated again on demand.
	 */
	private static function migrate_privacy_6_9_5(): void {
		if ( get_option( 'eemts_translation_cache_purged_695' ) ) {
			return;
		}
		if ( class_exists( '\EEMTS\I18n\Translator' ) ) {
			\EEMTS\I18n\Translator::clear_cache();
		}
		update_option( 'eemts_translation_cache_purged_695', '1', false );
	}

	/**
	 * One-time 6.9.1 security migration (idempotent; safe to re-run).
	 *  - Normalises stored emails to lowercase so equality lookups use the email index.
	 *  - Moves legacy option-stored sessions into the eemts_sessions table.
	 *  - Encrypts legacy plaintext TOTP secrets at rest.
	 *  - Removes passkey rows that have no stored public key (they can no longer authenticate).
	 *  - Logs users whose role strings no longer resolve, since admin status is now capability-based.
	 *  - Writes the deny-all guard into the story media folder.
	 */
	private static function migrate_security_6_9_1(): void {
		global $wpdb;
		$p = $wpdb->prefix;

		$wpdb->query( "UPDATE {$p}eemts_users SET email = LOWER(TRIM(email)) WHERE email <> LOWER(TRIM(email))" );
		$wpdb->query( "UPDATE {$p}eemts_user_passkeys SET user_email = LOWER(TRIM(user_email)) WHERE user_email <> LOWER(TRIM(user_email))" );

		// Legacy sessions (option store) -> table.
		$legacy = get_option( 'eemts_active_sessions', null );
		if ( is_array( $legacy ) ) {
			$now = time();
			foreach ( $legacy as $hash => $entry ) {
				if ( ! is_array( $entry ) || empty( $entry['email'] ) || ! preg_match( '/^[a-f0-9]{64}$/', (string) $hash ) ) {
					continue;
				}
				$exp = (int) ( $entry['expires_at'] ?? 0 );
				if ( $exp <= $now ) {
					continue;
				}
				$wpdb->query(
					$wpdb->prepare(
						"INSERT IGNORE INTO {$p}eemts_sessions (token_hash, email, issued_at, last_active, expires_at) VALUES (%s, %s, %d, %d, %d)",
						(string) $hash,
						strtolower( trim( (string) $entry['email'] ) ),
						(int) ( $entry['issued_at'] ?? $now ),
						(int) ( $entry['last_active'] ?? $now ),
						$exp
					)
				);
			}
		}
		if ( null !== $legacy ) {
			delete_option( 'eemts_active_sessions' );
		}

		// Encrypt plaintext TOTP secrets.
		if ( class_exists( '\EEMTS\Security\Crypto' ) && \EEMTS\Security\Crypto::is_available() ) {
			$rows = $wpdb->get_results( "SELECT id, totp_secret FROM {$p}eemts_users WHERE totp_secret <> '' AND totp_secret NOT LIKE 'enc:v1:%'" );
			foreach ( (array) $rows as $r ) {
				$enc = \EEMTS\Security\Crypto::encrypt( (string) $r->totp_secret );
				if ( '' !== $enc && 0 === strpos( $enc, 'enc:v1:' ) ) {
					$wpdb->update( "{$p}eemts_users", [ 'totp_secret' => $enc ], [ 'id' => (int) $r->id ], [ '%s' ], [ '%d' ] );
				}
			}
		}

		// Passkeys registered before signature verification have no public key and must be re-enrolled.
		$removed = (int) $wpdb->query( "DELETE FROM {$p}eemts_user_passkeys WHERE public_key IS NULL OR public_key = ''" );
		if ( $removed > 0 && class_exists( '\EEMTS\Logging\SystemLogger' ) ) {
			\EEMTS\Logging\SystemLogger::caution( 'SECURITY_MIGRATION', sprintf( '%d legacy passkey(s) without a public key were removed; affected users must re-enroll Fingerprint / Face ID.', $removed ) );
		}

		// Flag users whose roles do not resolve to a defined role.
		$role_names = array_map( 'strtolower', array_merge( (array) $wpdb->get_col( "SELECT role_name FROM {$p}eemts_roles" ), (array) $wpdb->get_col( "SELECT role_slug FROM {$p}eemts_roles" ) ) );
		$users      = $wpdb->get_results( "SELECT email, role FROM {$p}eemts_users WHERE is_active = 1" );
		$unresolved = [];
		foreach ( (array) $users as $u ) {
			foreach ( array_filter( array_map( 'trim', explode( ',', (string) $u->role ) ) ) as $rn ) {
				if ( ! in_array( strtolower( $rn ), $role_names, true ) ) {
					$unresolved[] = $u->email . ' (' . $rn . ')';
				}
			}
		}
		if ( $unresolved && class_exists( '\EEMTS\Logging\SystemLogger' ) ) {
			\EEMTS\Logging\SystemLogger::caution( 'SECURITY_MIGRATION', 'Users with undefined role names (no longer treated as admin by name): ' . implode( ', ', array_slice( $unresolved, 0, 50 ) ) );
		}

		if ( class_exists( '\EEMTS\Storage\LocalMediaStore' ) ) {
			\EEMTS\Storage\LocalMediaStore::ensure_story_root_guards();
		}
	}

	/**
	 * Writes server-level .htaccess rules inside the plugin folder so direct HTTP requests
	 * to internal PHP classes, Markdown docs, or directory indexes return 403 Forbidden.
	 */
	public static function write_security_shields(): void {
		if ( ! defined( 'EEMTS_PLUGIN_DIR' ) || ! is_writable( EEMTS_PLUGIN_DIR ) ) {
			return;
		}
		$htaccess_file = trailingslashit( EEMTS_PLUGIN_DIR ) . '.htaccess';
		$rules         = "# EEMTS Security Shield v4 — Deny Direct Access to Internal & Unminified Source (Allow .topo.json)\n"
			. "Options -Indexes\n"
			. "<FilesMatch \"(?i)^(\\.|composer\\.|package\\.|phpcs\\.|phpunit\\.)\">\n"
			. "  <IfModule mod_authz_core.c>\n"
			. "    Require all denied\n"
			. "  </IfModule>\n"
			. "  <IfModule !mod_authz_core.c>\n"
			. "    Order allow,deny\n"
			. "    Deny from all\n"
			. "  </IfModule>\n"
			. "</FilesMatch>\n"
			. "<IfModule mod_authz_core.c>\n"
			. "  <FilesMatch \"(?i)\\.(php|md|txt|log|sql|sh|bak|yml|yaml|xml)$\">\n"
			. "    Require all denied\n"
			. "  </FilesMatch>\n"
			. "  <FilesMatch \"(?i)(?<!\\.topo)\\.json$\">\n"
			. "    Require all denied\n"
			. "  </FilesMatch>\n"
			. "  <FilesMatch \"(?i)(?<!\\.min)\\.(js|css)$\">\n"
			. "    Require all denied\n"
			. "  </FilesMatch>\n"
			. "</IfModule>\n"
			. "<IfModule !mod_authz_core.c>\n"
			. "  <FilesMatch \"(?i)\\.(php|md|txt|log|sql|sh|bak|yml|yaml|xml)$\">\n"
			. "    Order allow,deny\n"
			. "    Deny from all\n"
			. "  </FilesMatch>\n"
			. "  <FilesMatch \"(?i)(?<!\\.topo)\\.json$\">\n"
			. "    Order allow,deny\n"
			. "    Deny from all\n"
			. "  </FilesMatch>\n"
			. "  <FilesMatch \"(?i)(?<!\\.min)\\.(js|css)$\">\n"
			. "    Order allow,deny\n"
			. "    Deny from all\n"
			. "  </FilesMatch>\n"
			. "</IfModule>\n";
		if ( ! file_exists( $htaccess_file ) || strpos( (string) file_get_contents( $htaccess_file ), 'EEMTS Security Shield v4' ) === false ) {
			@file_put_contents( $htaccess_file, $rules );
		}
	}

	public static function ensure_cron_scheduled(): void {
		if ( ! wp_next_scheduled( 'eemts_daily_maintenance' ) ) {
			wp_schedule_event( time() + 300, 'daily', 'eemts_daily_maintenance' );
		}
	}

	/**
	 * PRIVACY (6.9.6, audit P2-6): default retention, in days, for logs that hold personal data.
	 * Override per site with a wp-config.php constant (EEMTS_AUDIT_RETENTION_DAYS, ...) or the
	 * `eemts_log_retention_days` filter (int $days, string $log). 0 keeps that log forever.
	 */
	public const LOG_RETENTION_DAYS = [
		'audit'     => 365, // sign-ins, approvals, admin changes
		'mail'      => 90,  // recipient addresses, subjects, bodies
		'telemetry' => 365, // portal usage events
	];

	/** Effective retention in days for one log ('audit', 'mail' or 'telemetry'); 0 = keep forever. */
	public static function log_retention_days( string $log ): int {
		$days  = (int) ( self::LOG_RETENTION_DAYS[ $log ] ?? 0 );
		$const = 'EEMTS_' . strtoupper( $log ) . '_RETENTION_DAYS';
		if ( defined( $const ) ) {
			$days = (int) constant( $const );
		}
		if ( function_exists( 'apply_filters' ) ) {
			$days = (int) apply_filters( 'eemts_log_retention_days', $days, $log );
		}
		return max( 0, $days );
	}

	/**
	 * Deletes audit, mail and telemetry rows older than their retention, in batches of 5,000 rows a
	 * table a run so a large backlog never locks a table for long. Mail still queued or retrying is
	 * never deleted. Returns the rows deleted per log.
	 *
	 * @return array<string, int>
	 */
	public static function prune_retained_logs(): array {
		global $wpdb;
		$p       = $wpdb->prefix;
		$targets = [
			'audit'     => [ "{$p}eemts_audit_logs", 'logged_at', '' ],
			'mail'      => [ "{$p}eemts_mail_logs", 'created_at', " AND status NOT IN ('queued', 'retrying')" ],
			'telemetry' => [ "{$p}eemts_telemetry_events", 'event_at', '' ],
		];
		$deleted = [];
		foreach ( $targets as $log => [ $table, $col, $extra ] ) {
			$days            = self::log_retention_days( $log );
			$deleted[ $log ] = 0;
			if ( $days <= 0 ) {
				continue;
			}
			$cutoff          = gmdate( 'Y-m-d H:i:s', time() - $days * 86400 );
			$deleted[ $log ] = (int) $wpdb->query(
				$wpdb->prepare( "DELETE FROM {$table} WHERE {$col} < %s{$extra} ORDER BY {$col} ASC LIMIT 5000", $cutoff )
			);
		}
		return $deleted;
	}

	public static function run_daily_maintenance(): void {
		global $wpdb;
		$p       = $wpdb->prefix;
		$today   = current_time( 'Y-m-d' );
		$month   = (int) gmdate( 'n' );
		$cur_yr  = (int) gmdate( 'Y' );
		$next_yr = $cur_yr + 1;

		$daily_flag = 'eemts_maint_ran_' . $today;
		if ( ! get_transient( $daily_flag ) ) {
			set_transient( $daily_flag, 1, 86400 );
			if ( class_exists( '\EEMTS\Auth\SessionManager' ) ) {
				\EEMTS\Auth\SessionManager::purge_expired_sessions();
			}
			self::prune_retained_logs();
			if ( class_exists( '\EEMTS\Jobs\BackgroundJobRunner' ) ) {
				try {
					\EEMTS\Jobs\BackgroundJobRunner::cleanup_expired();
				} catch ( \Throwable $job_err ) {}
			}
			if ( class_exists( '\EEMTS\Database\RollupEngine' ) ) {
				\EEMTS\Database\RollupEngine::reconcile_recent( 12, 500 );
			}
			if ( class_exists( '\EEMTS\Quality\DataQualityEngine' ) ) {
				try {
					\EEMTS\Quality\DataQualityEngine::scan_recent( 500 );
				} catch ( \Throwable $dq_err ) {}
			}
			$overdue_cnt = (int) $wpdb->get_var(
				$wpdb->prepare(
					"SELECT COUNT(id) FROM {$p}eemts_implementations WHERE status = 'Currently Ongoing' AND grad_date IS NOT NULL AND grad_date < %s",
					$today
				)
			);
			if ( $overdue_cnt > 0 && class_exists( '\EEMTS\Logging\SystemLogger' ) ) {
				\EEMTS\Logging\SystemLogger::caution(
					'maintenance',
					sprintf( 'Daily Maintenance Audit: %d ongoing implementation(s) have passed their scheduled graduation date.', $overdue_cnt ),
					[ 'overdueGraduations' => $overdue_cnt, 'date' => $today ]
				);
			}
		}

		if ( 12 === $month ) {
			$nations = $wpdb->get_results( "SELECT id, name, nd_name, nd_email FROM {$p}eemts_nations WHERE is_active = 1 AND nd_email <> ''" );
			foreach ( (array) $nations as $nat ) {
				$nid      = (int) $nat->id;
				$nd_email = sanitize_email( (string) $nat->nd_email );
				if ( ! is_email( $nd_email ) ) {
					continue;
				}
				$rem_opt = "eemts_sp_reminded_{$next_yr}_{$nid}";
				if ( get_option( $rem_opt ) ) {
					continue;
				}
				$target_sum = (int) $wpdb->get_var(
					$wpdb->prepare( "SELECT COALESCE(SUM(target_events), 0) FROM {$p}eemts_strategic_plans WHERE nation_id = %d AND plan_year = %d", $nid, $next_yr )
				);
				if ( 0 === $target_sum && class_exists( '\EEMTS\Mail\SmtpMailer' ) && class_exists( '\EEMTS\Mail\EmailTemplate' ) ) {
					update_option( $rem_opt, 1, false );
					$nd_name    = sanitize_text_field( (string) ( $nat->nd_name ?: 'National Director' ) );
					$portal_url = class_exists( '\EEMTS\Pwa\PwaHandler' ) ? \EEMTS\Pwa\PwaHandler::get_portal_url() : home_url( '/eemts-portal/' );
					$tpl        = \EEMTS\Mail\EmailTemplate::build_strategic_plan_reminder_email( $nd_name, (string) $nat->name, $next_yr, $portal_url );
					\EEMTS\Mail\SmtpMailer::send( $nd_email, $tpl['subject'], $tpl['html'], false, 'strategic_plan_reminder', $tpl['text'] );
				}
			}
		}

		// Monday Weekly Operational Digest (Overdue Graduations & Missing Stories)
		if ( '1' === gmdate( 'N' ) && class_exists( '\EEMTS\Mail\SmtpMailer' ) && class_exists( '\EEMTS\Mail\EmailTemplate' ) ) {
			$wk_key = 'eemts_weekly_digest_' . gmdate( 'o_W' );
			if ( ! get_transient( $wk_key ) ) {
				set_transient( $wk_key, 1, 604800 );
				$portal_url = class_exists( '\EEMTS\Pwa\PwaHandler' ) ? \EEMTS\Pwa\PwaHandler::get_portal_url() : home_url( '/eemts-portal/' );
				$nations    = $wpdb->get_results( "SELECT id, name, nd_name, nd_email FROM {$p}eemts_nations WHERE is_active = 1 AND is_setup_complete = 1 AND nd_email <> ''" ) ?: [];
				foreach ( $nations as $nat ) {
					$nid      = (int) $nat->id;
					$nd_email = sanitize_email( (string) $nat->nd_email );
					if ( ! is_email( $nd_email ) ) {
						continue;
					}
					$overdue = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$p}eemts_implementations WHERE nation_id = %d AND status = 'Currently Ongoing' AND grad_date IS NOT NULL AND grad_date < %s", $nid, $today ) );
					$ongoing = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$p}eemts_implementations WHERE nation_id = %d AND status = 'Currently Ongoing'", $nid ) );
					$miss_ws = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(w.id) FROM {$p}eemts_workshops w WHERE w.nation_id = %d AND w.status = 'Completed' AND NOT EXISTS (SELECT 1 FROM {$p}eemts_stories s WHERE s.record_type = 'workshop' AND s.record_code = w.code)", $nid ) );
					$miss_im = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(i.id) FROM {$p}eemts_implementations i WHERE i.nation_id = %d AND i.status = 'Graduated' AND NOT EXISTS (SELECT 1 FROM {$p}eemts_stories s WHERE s.record_type = 'implementation' AND s.record_code = i.code)", $nid ) );
					$missing = $miss_ws + $miss_im;
					// 6.11: stories with unresolved review comments (the ND is not emailed per comment).
					$open_cm = (int) $wpdb->get_var(
						$wpdb->prepare(
							"SELECT COUNT(DISTINCT c.story_id) FROM {$wpdb->prefix}eemts_story_comments c
							 INNER JOIN {$wpdb->prefix}eemts_stories s ON c.story_id = s.id
							 LEFT JOIN {$wpdb->prefix}eemts_workshops w ON s.record_type = 'workshop' AND w.code = s.record_code
							 LEFT JOIN {$wpdb->prefix}eemts_implementations i ON s.record_type = 'implementation' AND i.code = s.record_code
							 WHERE c.parent_id = 0 AND c.resolved_at IS NULL AND COALESCE(w.nation_id, i.nation_id) = %d",
							$nid
						)
					);
					if ( $overdue > 0 || $missing > 0 || $open_cm > 0 ) {
						$nd_name = sanitize_text_field( (string) ( $nat->nd_name ?: 'National Director' ) );
						$tpl     = \EEMTS\Mail\EmailTemplate::build_weekly_digest_email( $nd_name, (string) $nat->name, $overdue, $missing, $ongoing, $portal_url, false, $open_cm );
						\EEMTS\Mail\SmtpMailer::send( $nd_email, $tpl['subject'], $tpl['html'], false, 'weekly_digest', $tpl['text'] );
					}
				}
			}
		}

		// Monday Web Push Weekly Digest & Overdue Class Alerts (guarded by per-ISO-week dedupe transients)
		if ( '1' === gmdate( 'N' ) ) {
			self::dispatch_monday_push_alerts( $today );
		}
	}

	/**
	 * Dispatches Monday Web Push notifications (`pushWeeklyDigest` and `pushOverdue`) to National Directors
	 * with active subscriptions, guarded by weekly transients so repeated maintenance runs never spam.
	 *
	 * @return array{weeklyDigestSent: int, overdueSent: int}
	 */
	public static function dispatch_monday_push_alerts( string $today, ?string $iso_week = null ): array {
		global $wpdb;
		$stats = [ 'weeklyDigestSent' => 0, 'overdueSent' => 0 ];
		if ( ! isset( $wpdb ) || ! class_exists( '\EEMTS\Notifications\PushNotificationService' ) ) {
			return $stats;
		}

		$week         = ( null !== $iso_week && '' !== $iso_week ) ? $iso_week : gmdate( 'o_W' );
		$push_wk_key  = 'eemts_push_weekly_digest_' . $week;
		$push_od_key  = 'eemts_push_overdue_' . $week;
		$has_trans    = function_exists( 'get_transient' ) && function_exists( 'set_transient' );
		$need_digest  = ! $has_trans || ! get_transient( $push_wk_key );
		$need_overdue = ! $has_trans || ! get_transient( $push_od_key );

		if ( ! $need_digest && ! $need_overdue ) {
			return $stats;
		}
		if ( $has_trans ) {
			if ( $need_digest ) {
				set_transient( $push_wk_key, 1, 604800 );
			}
			if ( $need_overdue ) {
				set_transient( $push_od_key, 1, 604800 );
			}
		}

		$p          = $wpdb->prefix;
		$portal_url = class_exists( '\EEMTS\Pwa\PwaHandler' )
			? \EEMTS\Pwa\PwaHandler::get_portal_url()
			: ( function_exists( 'home_url' ) ? home_url( '/eemts-portal/' ) : '' );
		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin table prefix.
		$nations    = $wpdb->get_results( "SELECT id, name, nd_name, nd_email FROM {$p}eemts_nations WHERE is_active = 1 AND is_setup_complete = 1 AND nd_email <> ''" ) ?: [];

		foreach ( $nations as $nat ) {
			$nid    = (int) ( $nat->id ?? 0 );
			$raw_em = (string) ( $nat->nd_email ?? '' );
			if ( $nid <= 0 || '' === trim( $raw_em ) ) {
				continue;
			}
			$emails = [];
			foreach ( preg_split( '/[,;\s]+/', $raw_em ) ?: [] as $cand ) {
				$em = function_exists( 'sanitize_email' ) ? sanitize_email( trim( $cand ) ) : strtolower( trim( $cand ) );
				$ok = function_exists( 'is_email' ) ? (bool) is_email( $em ) : (bool) filter_var( $em, FILTER_VALIDATE_EMAIL );
				if ( $ok && ! in_array( strtolower( $em ), $emails, true ) ) {
					$emails[] = strtolower( $em );
				}
			}
			if ( empty( $emails ) ) {
				continue;
			}

			$overdue = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$p}eemts_implementations WHERE nation_id = %d AND status = 'Currently Ongoing' AND grad_date IS NOT NULL AND grad_date < %s", $nid, $today ) );
			$ongoing = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$p}eemts_implementations WHERE nation_id = %d AND status = 'Currently Ongoing'", $nid ) );
			$miss_ws = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(w.id) FROM {$p}eemts_workshops w WHERE w.nation_id = %d AND w.status = 'Completed' AND NOT EXISTS (SELECT 1 FROM {$p}eemts_stories s WHERE s.record_type = 'workshop' AND s.record_code = w.code)", $nid ) );
			$miss_im = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(i.id) FROM {$p}eemts_implementations i WHERE i.nation_id = %d AND i.status = 'Graduated' AND NOT EXISTS (SELECT 1 FROM {$p}eemts_stories s WHERE s.record_type = 'implementation' AND s.record_code = i.code)", $nid ) );
			$missing = $miss_ws + $miss_im;
			$open_cm = (int) $wpdb->get_var(
				$wpdb->prepare(
					"SELECT COUNT(DISTINCT c.story_id) FROM {$p}eemts_story_comments c
					 INNER JOIN {$p}eemts_stories s ON c.story_id = s.id
					 LEFT JOIN {$p}eemts_workshops w ON s.record_type = 'workshop' AND w.code = s.record_code
					 LEFT JOIN {$p}eemts_implementations i ON s.record_type = 'implementation' AND i.code = s.record_code
					 WHERE c.parent_id = 0 AND c.resolved_at IS NULL AND COALESCE(w.nation_id, i.nation_id, s.nation_id) = %d",
					$nid
				)
			);
			// phpcs:enable WordPress.DB.PreparedSQL.InterpolatedNotPrepared

			$nat_name = (string) ( $nat->name ?? '' );
			foreach ( $emails as $nd_em ) {
				if ( $need_digest && ( $overdue > 0 || $missing > 0 || $open_cm > 0 ) ) {
					try {
						$res = \EEMTS\Notifications\PushNotificationService::notify_user_if_enabled(
							$nd_em,
							'pushWeeklyDigest',
							[
								'title' => "Weekly Ministry Digest ({$nat_name})",
								'body'  => "{$ongoing} ongoing class(es), {$overdue} overdue, {$missing} missing story/stories.",
								'url'   => $portal_url,
								'tag'   => 'eemts-weekly-digest-' . $week,
							]
						);
						$stats['weeklyDigestSent'] += (int) ( $res['sent'] ?? 0 );
					} catch ( \Throwable $e ) {}
				}
				if ( $need_overdue && $overdue > 0 ) {
					try {
						$res = \EEMTS\Notifications\PushNotificationService::notify_user_if_enabled(
							$nd_em,
							'pushOverdue',
							[
								'title' => "Overdue Classes Alert ({$nat_name})",
								'body'  => "{$overdue} ongoing class(es) have passed their scheduled graduation date.",
								'url'   => $portal_url,
								'tag'   => 'eemts-overdue-' . $week,
							]
						);
						$stats['overdueSent'] += (int) ( $res['sent'] ?? 0 );
					} catch ( \Throwable $e ) {}
				}
			}
		}

		return $stats;
	}

	public static function ensure_portal_page(): int {
		if ( ! did_action( 'init' ) ) {
			return 0;
		}
		$existing = get_pages( [
			'meta_key'    => '_eemts_full_portal',
			'meta_value'  => '1',
			'post_status' => [ 'publish', 'draft', 'private' ],
			'number'      => 1,
		] );
		if ( ! empty( $existing ) ) {
			return (int) $existing[0]->ID;
		}

		$page_id = wp_insert_post( [
			'post_title'   => 'EEMTS Ministry Portal',
			'post_name'    => 'eemts-portal',
			'post_content' => '[eemts_portal]',
			'post_status'  => 'publish',
			'post_type'    => 'page',
		] );

		if ( $page_id && ! is_wp_error( $page_id ) ) {
			update_post_meta( (int) $page_id, '_eemts_full_portal', '1' );
			return (int) $page_id;
		}
		return 0;
	}

	private static function create_tables(): void {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';

		$charset = $wpdb->get_charset_collate();
		$p       = $wpdb->prefix;

		$sql = [];

		$sql[] = "CREATE TABLE {$p}eemts_continents (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			slug VARCHAR(60) NOT NULL,
			name VARCHAR(100) NOT NULL,
			sort_order INT NOT NULL DEFAULT 0,
			is_active TINYINT(1) NOT NULL DEFAULT 1,
			PRIMARY KEY  (id),
			UNIQUE KEY slug (slug)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_regions (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			continent_id BIGINT UNSIGNED NOT NULL,
			name VARCHAR(120) NOT NULL,
			sort_order INT NOT NULL DEFAULT 0,
			is_active TINYINT(1) NOT NULL DEFAULT 1,
			PRIMARY KEY  (id),
			KEY continent_id (continent_id),
			KEY region_name (name)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_nations (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			continent_id BIGINT UNSIGNED NOT NULL,
			region_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			name VARCHAR(120) NOT NULL,
			iso_code VARCHAR(10) NOT NULL,
			nd_name VARCHAR(150) NOT NULL DEFAULT '',
			nd_email VARCHAR(255) NOT NULL DEFAULT '',
			coord_name VARCHAR(150) NOT NULL DEFAULT '',
			coord_email VARCHAR(255) NOT NULL DEFAULT '',
			is_setup_complete TINYINT(1) NOT NULL DEFAULT 0,
			offered_program_ids LONGTEXT NULL,
			is_active TINYINT(1) NOT NULL DEFAULT 1,
			PRIMARY KEY  (id),
			KEY continent_id (continent_id),
			KEY region_id (region_id),
			KEY nation_name (name)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_programs (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			code_prefix VARCHAR(20) NOT NULL,
			name VARCHAR(150) NOT NULL,
			category VARCHAR(30) NOT NULL DEFAULT 'adult',
			logo_url TEXT NULL,
			description TEXT NULL,
			data_collection_config LONGTEXT NULL,
			story_collection_config LONGTEXT NULL,
			is_active TINYINT(1) NOT NULL DEFAULT 1,
			PRIMARY KEY  (id),
			UNIQUE KEY code_prefix (code_prefix),
			KEY category (category)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_roles (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			role_slug VARCHAR(100) NOT NULL,
			role_name VARCHAR(120) NOT NULL,
			scope_level VARCHAR(30) NOT NULL DEFAULT 'nation',
			capabilities_json LONGTEXT NULL,
			is_system TINYINT(1) NOT NULL DEFAULT 0,
			is_active TINYINT(1) NOT NULL DEFAULT 1,
			PRIMARY KEY  (id),
			UNIQUE KEY role_slug (role_slug)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_users (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			wp_user_id BIGINT UNSIGNED NULL,
			full_name VARCHAR(150) NOT NULL,
			first_name VARCHAR(80) NOT NULL DEFAULT '',
			last_name VARCHAR(80) NOT NULL DEFAULT '',
			email VARCHAR(190) NOT NULL,
			nation VARCHAR(120) NOT NULL DEFAULT '',
			phone_country_code VARCHAR(15) NOT NULL DEFAULT '',
			phone_number VARCHAR(40) NOT NULL DEFAULT '',
			avatar_url TEXT NULL,
			role VARCHAR(255) NOT NULL,
			jurisdiction_scope LONGTEXT NULL,
			program_ids LONGTEXT NULL,
			is_comms TINYINT(1) NOT NULL DEFAULT 0,
			is_active TINYINT(1) NOT NULL DEFAULT 1,
			pin_hash VARCHAR(255) NOT NULL DEFAULT '',
			pin_updated_at DATETIME NULL,
			email_verified_at DATETIME NULL,
			totp_secret VARCHAR(255) NOT NULL DEFAULT '',
			totp_enabled TINYINT(1) NOT NULL DEFAULT 0,
			totp_backup_codes LONGTEXT NULL,
			login_count INT UNSIGNED NOT NULL DEFAULT 0,
			last_login_at DATETIME NULL,
			PRIMARY KEY  (id),
			UNIQUE KEY email (email)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_code_sequences (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			entity_type VARCHAR(30) NOT NULL,
			nation_id BIGINT UNSIGNED NOT NULL,
			last_number BIGINT UNSIGNED NOT NULL DEFAULT 0,
			PRIMARY KEY  (id),
			UNIQUE KEY entity_nation (entity_type, nation_id)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_workshops (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			code VARCHAR(60) NOT NULL,
			program_id BIGINT UNSIGNED NOT NULL,
			nation_id BIGINT UNSIGNED NOT NULL,
			zone_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			church_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			trained_church_ids_json LONGTEXT NULL,
			start_date DATE NULL,
			end_date DATE NULL,
			host VARCHAR(200) NOT NULL DEFAULT '',
			location VARCHAR(200) NOT NULL DEFAULT '',
			latitude DECIMAL(9,6) NULL,
			longitude DECIMAL(9,6) NULL,
			churches INT NOT NULL DEFAULT 0,
			participants_count INT NOT NULL DEFAULT 0,
			language VARCHAR(60) NOT NULL DEFAULT 'English (US)',
			status VARCHAR(40) NOT NULL DEFAULT 'Scheduled',
			tb_used INT NOT NULL DEFAULT 0,
			ab_used INT NOT NULL DEFAULT 0,
			ab_impl INT NOT NULL DEFAULT 0,
			cancel_reason TEXT NULL,
			custom_data_json LONGTEXT NULL,
			comms_archived TINYINT(1) NOT NULL DEFAULT 0,
			created_by_email VARCHAR(190) NOT NULL DEFAULT '',
			created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			UNIQUE KEY code (code),
			KEY program_id (program_id),
			KEY nation_id (nation_id),
			KEY status (status),
			KEY church_id (church_id),
			KEY idx_nat_prog_status (nation_id, program_id, status),
			KEY idx_nat_start (nation_id, start_date),
			KEY idx_cursor_nat_date (nation_id, start_date, id),
			KEY idx_prog_start (program_id, start_date),
			KEY idx_updated (updated_at)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_implementations (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			code VARCHAR(60) NOT NULL,
			program_id BIGINT UNSIGNED NOT NULL,
			nation_id BIGINT UNSIGNED NOT NULL,
			zone_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			church_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			source_workshop_code VARCHAR(60) NOT NULL DEFAULT '',
			curriculum_level_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			church VARCHAR(200) NOT NULL DEFAULT '',
			location VARCHAR(200) NOT NULL DEFAULT '',
			coord_name VARCHAR(150) NOT NULL DEFAULT '',
			coord_phone VARCHAR(80) NOT NULL DEFAULT '',
			coord_email VARCHAR(190) NOT NULL DEFAULT '',
			semester VARCHAR(40) NOT NULL DEFAULT '1',
			language VARCHAR(60) NOT NULL DEFAULT 'English (US)',
			status VARCHAR(40) NOT NULL DEFAULT 'Scheduled',
			start_date DATE NULL,
			grad_date DATE NULL,
			target_participants INT NOT NULL DEFAULT 0,
			enrolled_participants INT NOT NULL DEFAULT 0,
			grad_participants INT NOT NULL DEFAULT 0,
			materials_issued INT NOT NULL DEFAULT 0,
			materials_used INT NOT NULL DEFAULT 0,
			continuing VARCHAR(10) NULL,
			reason_text TEXT NULL,
			prev_children INT NOT NULL DEFAULT 0,
			prev_ab_count INT NOT NULL DEFAULT 0,
			custom_data_json LONGTEXT NULL,
			comms_archived TINYINT(1) NOT NULL DEFAULT 0,
			created_by_email VARCHAR(190) NOT NULL DEFAULT '',
			created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			UNIQUE KEY code (code),
			KEY program_id (program_id),
			KEY nation_id (nation_id),
			KEY status (status),
			KEY church_id (church_id),
			KEY idx_nat_prog_status (nation_id, program_id, status),
			KEY idx_nat_start (nation_id, start_date),
			KEY idx_cursor_nat_date (nation_id, start_date, id),
			KEY idx_prog_start (program_id, start_date),
			KEY idx_updated (updated_at)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_stories (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			record_type VARCHAR(20) NOT NULL,
			record_code VARCHAR(60) NOT NULL,
			program_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			nation_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			zone_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			church_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			story_date DATE NULL,
			location_label VARCHAR(200) NOT NULL DEFAULT '',
			story_category VARCHAR(50) NOT NULL DEFAULT 'general',
			status VARCHAR(20) NOT NULL DEFAULT 'published',
			custom_data_json LONGTEXT NULL,
			story_number INT NOT NULL DEFAULT 1,
			story_type VARCHAR(50) NOT NULL DEFAULT '',
			subject_role VARCHAR(40) NOT NULL DEFAULT '',
			story_title VARCHAR(255) NOT NULL DEFAULT '',
			direct_quote TEXT NULL,
			multiplication_depth TINYINT UNSIGNED NOT NULL DEFAULT 0,
			structured_beats_json LONGTEXT NULL,
			caption_text LONGTEXT NULL,
			checklist_json TEXT NULL,
			local_folder_path TEXT NULL,
			drive_folder_id VARCHAR(190) NULL,
			drive_folder_url TEXT NULL,
			backup_status VARCHAR(20) NOT NULL DEFAULT 'pending',
			backup_error TEXT NULL,
			consent_status VARCHAR(20) NOT NULL DEFAULT 'yes',
			consent_notes TEXT NULL,
			safeguarding_confirmed TINYINT(1) NOT NULL DEFAULT 0,
			safeguarding_confirmed_at DATETIME NULL,
			created_by_email VARCHAR(190) NOT NULL DEFAULT '',
			created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			KEY record_lookup (record_type, record_code),
			KEY record_code_idx (record_code),
			KEY story_type_idx (story_type),
			KEY backup_status (backup_status),
			KEY idx_prog_created (program_id, created_at),
			KEY idx_nation_created (nation_id, created_at),
			KEY idx_type_nation_status (record_type, nation_id, status),
			KEY idx_cursor_nat_created (nation_id, created_at, id)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_story_media (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			story_id BIGINT UNSIGNED NOT NULL,
			file_name VARCHAR(255) NOT NULL,
			local_path TEXT NOT NULL,
			local_url TEXT NOT NULL,
			mime_type VARCHAR(120) NOT NULL DEFAULT '',
			file_size BIGINT NOT NULL DEFAULT 0,
			photo_caption VARCHAR(255) NOT NULL DEFAULT '',
			is_cover TINYINT(1) NOT NULL DEFAULT 0,
			width INT UNSIGNED NOT NULL DEFAULT 0,
			height INT UNSIGNED NOT NULL DEFAULT 0,
			drive_file_id VARCHAR(190) NULL,
			backup_status VARCHAR(20) NOT NULL DEFAULT 'pending',
			created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			KEY story_id (story_id),
			KEY backup_status (backup_status),
			KEY idx_story_cover (story_id, is_cover),
			KEY idx_story_drive_fid (story_id, drive_file_id)
		) {$charset};";

		// 6.11: review comments on a story, anchored to a quoted passage of one field. Plain text only;
		// never sent to Google Drive or to machine translation. Deleted with the story.
		$sql[] = "CREATE TABLE {$p}eemts_story_comments (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			story_id BIGINT UNSIGNED NOT NULL,
			parent_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			field_key VARCHAR(40) NOT NULL DEFAULT '',
			quote TEXT NULL,
			quote_occurrence SMALLINT UNSIGNED NOT NULL DEFAULT 1,
			body TEXT NOT NULL,
			author_email VARCHAR(190) NOT NULL DEFAULT '',
			author_name VARCHAR(150) NOT NULL DEFAULT '',
			created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			edited_at DATETIME NULL,
			resolved_at DATETIME NULL,
			resolved_by VARCHAR(190) NOT NULL DEFAULT '',
			PRIMARY KEY  (id),
			KEY story_id (story_id),
			KEY parent_id (parent_id),
			KEY author_email (author_email)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_inventory (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			nation_id BIGINT UNSIGNED NOT NULL,
			program_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			language VARCHAR(60) NOT NULL DEFAULT 'English (US)',
			material_type VARCHAR(20) NOT NULL DEFAULT 'AB',
			init_qty BIGINT NOT NULL DEFAULT 0,
			PRIMARY KEY  (id),
			UNIQUE KEY uniq_stock_line (nation_id,program_id,language,material_type),
			KEY nation_program (nation_id, program_id),
			KEY idx_nat_prog_mat (nation_id, program_id, material_type)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_restock_requests (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			req_code VARCHAR(40) NOT NULL,
			nation_id BIGINT UNSIGNED NOT NULL,
			program_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			requester_name VARCHAR(150) NOT NULL DEFAULT '',
			requester_email VARCHAR(190) NOT NULL DEFAULT '',
			material_type VARCHAR(20) NOT NULL DEFAULT 'AB',
			language VARCHAR(60) NOT NULL DEFAULT 'English (US)',
			quantity BIGINT NOT NULL DEFAULT 0,
			notes TEXT NULL,
			status VARCHAR(40) NOT NULL DEFAULT 'Pending Review',
			tracking_info TEXT NULL,
			approver_email VARCHAR(190) NOT NULL DEFAULT '',
			created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			UNIQUE KEY req_code (req_code),
			KEY status (status)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_audit_logs (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			logged_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			user_email VARCHAR(190) NOT NULL DEFAULT '',
			user_name VARCHAR(150) NOT NULL DEFAULT '',
			user_role VARCHAR(80) NOT NULL DEFAULT '',
			action_type VARCHAR(80) NOT NULL,
			details LONGTEXT NULL,
			PRIMARY KEY  (id),
			KEY action_type (action_type),
			KEY idx_logged_at (logged_at),
			KEY idx_user_email (user_email),
			KEY idx_cursor_logged (logged_at, id)
		) {$charset};";


		$sql[] = "CREATE TABLE {$p}eemts_translation_cache (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			source_hash CHAR(64) NOT NULL,
			target_locale VARCHAR(20) NOT NULL,
			source_text LONGTEXT NOT NULL,
			translated_text LONGTEXT NOT NULL,
			created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			UNIQUE KEY hash_locale (source_hash, target_locale)
		) {$charset};";


		$sql[] = "CREATE TABLE {$p}eemts_strategic_plans (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			nation_id BIGINT UNSIGNED NOT NULL,
			program_id BIGINT UNSIGNED NOT NULL,
			plan_year SMALLINT UNSIGNED NOT NULL,
			target_events INT UNSIGNED NOT NULL DEFAULT 0,
			notes TEXT NULL,
			updated_by_email VARCHAR(190) NOT NULL DEFAULT '',
			updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			UNIQUE KEY nation_prog_year (nation_id, program_id, plan_year),
			KEY plan_year (plan_year)
		) {$charset};";


		$sql[] = "CREATE TABLE {$p}eemts_scope_profiles (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			scope_type VARCHAR(20) NOT NULL,
			scope_key VARCHAR(120) NOT NULL,
			ee_started_year SMALLINT UNSIGNED NULL,
			multiplying_status VARCHAR(40) NOT NULL DEFAULT 'Emerging Nation',
			multiplying_year SMALLINT UNSIGNED NULL,
			gov_reg_status VARCHAR(60) NOT NULL DEFAULT 'Registered',
			gov_reg_year SMALLINT UNSIGNED NULL,
			gov_reg_number VARCHAR(100) NOT NULL DEFAULT '',
			office_city VARCHAR(120) NOT NULL DEFAULT '',
			about_summary TEXT NULL,
			prayer_focus TEXT NULL,
			pinned_events_json LONGTEXT NULL,
			featured_story_ids_json LONGTEXT NULL,
			updated_by BIGINT UNSIGNED NULL,
			updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			UNIQUE KEY scope_unique (scope_type, scope_key),
			KEY scope_type (scope_type)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_scope_team (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			scope_type VARCHAR(20) NOT NULL,
			scope_key VARCHAR(120) NOT NULL,
			group_type VARCHAR(20) NOT NULL DEFAULT 'board',
			full_name VARCHAR(160) NOT NULL,
			role_title VARCHAR(140) NOT NULL,
			phone_number VARCHAR(50) NOT NULL DEFAULT '',
			year_joined SMALLINT UNSIGNED NULL,
			expertise_area VARCHAR(180) NOT NULL DEFAULT '',
			member_status VARCHAR(20) NOT NULL DEFAULT 'Current',
			year_left SMALLINT UNSIGNED NULL,
			affiliation VARCHAR(160) NOT NULL DEFAULT '',
			city VARCHAR(120) NOT NULL DEFAULT '',
			bio TEXT NULL,
			sort_order INT NOT NULL DEFAULT 10,
			is_active TINYINT(1) NOT NULL DEFAULT 1,
			created_by BIGINT UNSIGNED NULL,
			updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			KEY team_scope (scope_type, scope_key, group_type, is_active)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_telemetry_events (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			event_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			session_hash VARCHAR(64) NOT NULL DEFAULT '',
			user_email VARCHAR(190) NOT NULL DEFAULT '',
			user_role VARCHAR(100) NOT NULL DEFAULT '',
			event_type VARCHAR(40) NOT NULL DEFAULT 'tab_view',
			event_target VARCHAR(100) NOT NULL DEFAULT '',
			geo_country VARCHAR(100) NOT NULL DEFAULT '',
			geo_country_code VARCHAR(10) NOT NULL DEFAULT '',
			geo_region VARCHAR(120) NOT NULL DEFAULT '',
			geo_city VARCHAR(120) NOT NULL DEFAULT '',
			geo_timezone VARCHAR(80) NOT NULL DEFAULT '',
			device_type VARCHAR(30) NOT NULL DEFAULT 'Desktop',
			os_name VARCHAR(40) NOT NULL DEFAULT '',
			browser_name VARCHAR(40) NOT NULL DEFAULT '',
			access_mode VARCHAR(30) NOT NULL DEFAULT 'Web Browser',
			network_type VARCHAR(30) NOT NULL DEFAULT '',
			locale_code VARCHAR(20) NOT NULL DEFAULT 'en-GB',
			PRIMARY KEY  (id),
			KEY event_at (event_at),
			KEY event_type (event_type),
			KEY geo_country (geo_country),
			KEY geo_country_date (geo_country, event_at),
			KEY device_type (device_type),
			KEY idx_cursor_event (event_at, id)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_system_logs (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			logged_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			level VARCHAR(20) NOT NULL DEFAULT 'INFO',
			category VARCHAR(40) NOT NULL DEFAULT 'system',
			message TEXT NOT NULL,
			context_json LONGTEXT NULL,
			duration_ms INT UNSIGNED NOT NULL DEFAULT 0,
			memory_kb INT UNSIGNED NOT NULL DEFAULT 0,
			user_email VARCHAR(190) NOT NULL DEFAULT '',
			request_uri VARCHAR(255) NOT NULL DEFAULT '',
			PRIMARY KEY  (id),
			KEY level (level),
			KEY category (category),
			KEY logged_at (logged_at)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_zones (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			nation_id BIGINT UNSIGNED NOT NULL,
			name VARCHAR(150) NOT NULL,
			code VARCHAR(40) NOT NULL DEFAULT '',
			geo_code VARCHAR(40) NOT NULL DEFAULT '',
			coord_name VARCHAR(150) NOT NULL DEFAULT '',
			coord_email VARCHAR(190) NOT NULL DEFAULT '',
			sort_order INT NOT NULL DEFAULT 0,
			is_active TINYINT(1) NOT NULL DEFAULT 1,
			PRIMARY KEY  (id),
			KEY nation_id (nation_id),
			KEY idx_nation_zone (nation_id, is_active),
			KEY idx_zone_geo (nation_id, geo_code)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_churches (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			nation_id BIGINT UNSIGNED NOT NULL,
			zone_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			name VARCHAR(200) NOT NULL,
			denomination VARCHAR(120) NOT NULL DEFAULT '',
			city_town VARCHAR(160) NOT NULL DEFAULT '',
			latitude DECIMAL(9,6) NULL,
			longitude DECIMAL(9,6) NULL,
			pastor_name VARCHAR(150) NOT NULL DEFAULT '',
			pastor_phone VARCHAR(60) NOT NULL DEFAULT '',
			coord_name VARCHAR(150) NOT NULL DEFAULT '',
			coord_phone VARCHAR(60) NOT NULL DEFAULT '',
			coord_email VARCHAR(190) NOT NULL DEFAULT '',
			source_workshop_code VARCHAR(60) NOT NULL DEFAULT '',
			custom_data_json LONGTEXT NULL,
			is_active TINYINT(1) NOT NULL DEFAULT 1,
			created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			KEY nation_id (nation_id),
			KEY zone_id (zone_id),
			KEY idx_nation_church (nation_id, zone_id, is_active),
			KEY idx_nat_name (nation_id, name(100), id)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_program_levels (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			program_id BIGINT UNSIGNED NOT NULL,
			level_order INT NOT NULL DEFAULT 1,
			level_code VARCHAR(40) NOT NULL,
			level_name VARCHAR(160) NOT NULL,
			next_program_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			description TEXT NULL,
			is_active TINYINT(1) NOT NULL DEFAULT 1,
			PRIMARY KEY  (id),
			UNIQUE KEY level_code (level_code),
			KEY program_id (program_id)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_church_custody (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			church_id BIGINT UNSIGNED NOT NULL,
			nation_id BIGINT UNSIGNED NOT NULL,
			program_id BIGINT UNSIGNED NOT NULL,
			language VARCHAR(60) NOT NULL DEFAULT 'English (US)',
			material_type VARCHAR(20) NOT NULL DEFAULT 'AB',
			books_issued BIGINT NOT NULL DEFAULT 0,
			books_used BIGINT NOT NULL DEFAULT 0,
			books_remaining BIGINT NOT NULL DEFAULT 0,
			updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			UNIQUE KEY church_prog_lang_mat (church_id, program_id, language, material_type),
			KEY church_id (church_id),
			KEY nation_id (nation_id)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_multiplication_nodes (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			nation_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			zone_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			church_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			program_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			record_type VARCHAR(20) NOT NULL DEFAULT 'implementation',
			record_code VARCHAR(60) NOT NULL DEFAULT '',
			story_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			generation_num TINYINT UNSIGNED NOT NULL DEFAULT 1,
			equipper_name VARCHAR(150) NOT NULL DEFAULT '',
			disciple_name VARCHAR(150) NOT NULL DEFAULT '',
			role_label VARCHAR(80) NOT NULL DEFAULT '',
			testimony_note TEXT NULL,
			created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			KEY church_id (church_id),
			KEY nation_id (nation_id),
			KEY story_id (story_id)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_mail_logs (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			template_key VARCHAR(60) NOT NULL DEFAULT 'general',
			recipient_email VARCHAR(190) NOT NULL,
			subject VARCHAR(255) NOT NULL,
			html_body LONGTEXT NULL,
			text_body LONGTEXT NULL,
			transport VARCHAR(120) NOT NULL DEFAULT '',
			status VARCHAR(20) NOT NULL DEFAULT 'sent',
			error_message TEXT NULL,
			duration_ms INT UNSIGNED NOT NULL DEFAULT 0,
			attempts TINYINT UNSIGNED NOT NULL DEFAULT 1,
			next_retry_at DATETIME NULL,
			message_id VARCHAR(190) NOT NULL DEFAULT '',
			created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			KEY template_key (template_key),
			KEY status (status),
			KEY next_retry_at (next_retry_at),
			KEY created_at (created_at)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_user_passkeys (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			user_email VARCHAR(190) NOT NULL,
			credential_id VARCHAR(255) NOT NULL,
			public_key LONGTEXT NULL,
			public_key_alg INT NOT NULL DEFAULT 0,
			sign_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
			device_label VARCHAR(120) NOT NULL DEFAULT 'Biometric Device',
			last_ip VARCHAR(64) NOT NULL DEFAULT '',
			last_ua_hash VARCHAR(64) NOT NULL DEFAULT '',
			created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			last_used_at DATETIME NULL,
			PRIMARY KEY  (id),
			KEY user_email (user_email),
			UNIQUE KEY credential_id (credential_id(191))
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_sessions (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			token_hash VARCHAR(64) NOT NULL,
			email VARCHAR(190) NOT NULL,
			issued_at BIGINT UNSIGNED NOT NULL DEFAULT 0,
			last_active BIGINT UNSIGNED NOT NULL DEFAULT 0,
			expires_at BIGINT UNSIGNED NOT NULL DEFAULT 0,
			mfa_pending TINYINT(1) NOT NULL DEFAULT 0,
			PRIMARY KEY  (id),
			UNIQUE KEY token_hash (token_hash),
			KEY email (email),
			KEY expires_at (expires_at)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_custom_fields (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			field_key VARCHAR(64) NOT NULL,
			entity_type VARCHAR(30) NOT NULL DEFAULT 'workshop',
			label VARCHAR(120) NOT NULL,
			help_text VARCHAR(255) NOT NULL DEFAULT '',
			field_type VARCHAR(24) NOT NULL DEFAULT 'text',
			options_json LONGTEXT NULL,
			validation_json TEXT NULL,
			scope_filter_json TEXT NULL,
			show_in_table TINYINT(1) NOT NULL DEFAULT 0,
			show_in_export TINYINT(1) NOT NULL DEFAULT 1,
			sort_order INT NOT NULL DEFAULT 10,
			is_active TINYINT(1) NOT NULL DEFAULT 1,
			created_by_email VARCHAR(190) NOT NULL DEFAULT '',
			created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			UNIQUE KEY field_key (field_key),
			KEY idx_entity_active (entity_type, is_active, sort_order)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_rollup_monthly (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			`year_month` CHAR(7) NOT NULL,
			nation_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			zone_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			program_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			ws_total INT UNSIGNED NOT NULL DEFAULT 0,
			ws_completed INT UNSIGNED NOT NULL DEFAULT 0,
			ws_cancelled INT UNSIGNED NOT NULL DEFAULT 0,
			ws_churches INT UNSIGNED NOT NULL DEFAULT 0,
			ws_participants INT UNSIGNED NOT NULL DEFAULT 0,
			ws_tb_used INT UNSIGNED NOT NULL DEFAULT 0,
			ws_ab_used INT UNSIGNED NOT NULL DEFAULT 0,
			impl_total INT UNSIGNED NOT NULL DEFAULT 0,
			impl_ongoing INT UNSIGNED NOT NULL DEFAULT 0,
			impl_graduated INT UNSIGNED NOT NULL DEFAULT 0,
			impl_halted INT UNSIGNED NOT NULL DEFAULT 0,
			impl_enrolled INT UNSIGNED NOT NULL DEFAULT 0,
			impl_graduated_pax INT UNSIGNED NOT NULL DEFAULT 0,
			impl_materials_issued INT UNSIGNED NOT NULL DEFAULT 0,
			impl_materials_used INT UNSIGNED NOT NULL DEFAULT 0,
			stories_total INT UNSIGNED NOT NULL DEFAULT 0,
			standalone_stories INT UNSIGNED NOT NULL DEFAULT 0,
			updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			UNIQUE KEY uniq_bucket (`year_month`, nation_id, zone_id, program_id),
			KEY idx_ym_nat (`year_month`, nation_id),
			KEY idx_nat_prog (nation_id, program_id, `year_month`),
			KEY idx_ym_prog (`year_month`, program_id)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_push_subscriptions (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			user_email VARCHAR(190) NOT NULL,
			endpoint_hash CHAR(64) NOT NULL,
			endpoint TEXT NOT NULL,
			p256dh VARCHAR(255) NOT NULL DEFAULT '',
			auth_secret VARCHAR(120) NOT NULL DEFAULT '',
			device_label VARCHAR(120) NOT NULL DEFAULT '',
			user_agent VARCHAR(255) NOT NULL DEFAULT '',
			is_active TINYINT(1) NOT NULL DEFAULT 1,
			fail_count INT NOT NULL DEFAULT 0,
			created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			last_sent_at DATETIME NULL,
			PRIMARY KEY  (id),
			UNIQUE KEY idx_endpoint_hash (endpoint_hash),
			KEY idx_email_active (user_email, is_active)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_dq_anomalies (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			fingerprint CHAR(40) NOT NULL,
			nation_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			zone_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			entity_type VARCHAR(30) NOT NULL,
			entity_ref VARCHAR(80) NOT NULL,
			rule_code VARCHAR(50) NOT NULL,
			severity VARCHAR(16) NOT NULL DEFAULT 'medium',
			title VARCHAR(200) NOT NULL,
			details_json LONGTEXT NULL,
			status VARCHAR(20) NOT NULL DEFAULT 'open',
			resolved_by VARCHAR(190) NOT NULL DEFAULT '',
			resolved_at DATETIME NULL,
			detected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
			PRIMARY KEY  (id),
			UNIQUE KEY idx_fp (fingerprint),
			KEY idx_nat_status (nation_id, status, severity)
		) {$charset};";

		$sql[] = "CREATE TABLE {$p}eemts_background_jobs (
			id CHAR(36) NOT NULL,
			job_type VARCHAR(40) NOT NULL,
			status VARCHAR(20) NOT NULL DEFAULT 'queued',
			created_by_email VARCHAR(190) NOT NULL DEFAULT '',
			nation_scope VARCHAR(255) NOT NULL DEFAULT '',
			params_json LONGTEXT NOT NULL,
			cursor_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			processed_rows BIGINT UNSIGNED NOT NULL DEFAULT 0,
			total_rows BIGINT UNSIGNED NOT NULL DEFAULT 0,
			artifact_path VARCHAR(512) NOT NULL DEFAULT '',
			error_message TEXT NOT NULL,
			created_at DATETIME NOT NULL,
			updated_at DATETIME NOT NULL,
			expires_at DATETIME NOT NULL,
			PRIMARY KEY  (id),
			KEY idx_status_updated (status, updated_at),
			KEY idx_creator_created (created_by_email, created_at),
			KEY idx_expires (expires_at)
		) {$charset};";

		foreach ( $sql as $query ) {
			dbDelta( $query );
		}
	}

	private static function seed_defaults(): void {
		global $wpdb;
		$p = $wpdb->prefix;

		// 1. Seed 7 Continents
		$continents = [
			[ 'africa',        'Africa',        1 ],
			[ 'asia',          'Asia',          2 ],
			[ 'europe',        'Europe',        3 ],
			[ 'oceania',       'Oceania',       4 ],
			[ 'eurasia',       'Eurasia',       5 ],
			[ 'latin-america', 'Latin America', 6 ],
			[ 'north-america', 'North America', 7 ],
		];
		$continent_ids = [];
		foreach ( $continents as $c ) {
			$cid = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$p}eemts_continents WHERE slug = %s", $c[0] ) );
			if ( $cid <= 0 ) {
				$wpdb->insert(
					"{$p}eemts_continents",
					[
						'slug'       => $c[0],
						'name'       => $c[1],
						'sort_order' => $c[2],
						'is_active'  => 1,
					],
					[ '%s', '%s', '%d', '%d' ]
				);
				$cid = (int) $wpdb->insert_id;
			}
			$continent_ids[ $c[0] ] = $cid;
		}

		// 2. Seed Africa's 5 Operational Regions & Full Global Nations Catalog (All 7 Continents)
		$cont_id_by_name = [
			'Africa'        => (int) ( $continent_ids['africa'] ?? 0 ),
			'Asia'          => (int) ( $continent_ids['asia'] ?? 0 ),
			'Europe'        => (int) ( $continent_ids['europe'] ?? 0 ),
			'Oceania'       => (int) ( $continent_ids['oceania'] ?? 0 ),
			'Eurasia'       => (int) ( $continent_ids['eurasia'] ?? 0 ),
			'Latin America' => (int) ( $continent_ids['latin-america'] ?? 0 ),
			'North America' => (int) ( $continent_ids['north-america'] ?? 0 ),
		];

		// Rename any legacy nation labels so existing ND/Coordinator setups migrate seamlessly
		$legacy_renames = [
			'United States'           => 'United States of America',
			'Czechia'                 => 'Czech Republic',
			'Bosnia and Herzegovina'  => 'Bosnia-Herzegovina',
			'North Macedonia'         => 'Macedonia',
			'Timor-Leste'             => 'Timor Leste',
			'Republic of the Congo'   => 'Congo Brazzaville',
			'Congo (Republic of the)' => 'Congo Brazzaville',
			'Côte d’Ivoire'           => "Cote d'Ivoire",
			"Côte d'Ivoire"           => "Cote d'Ivoire",
		];
		foreach ( $legacy_renames as $old_nm => $new_nm ) {
			$wpdb->query(
				$wpdb->prepare(
					"UPDATE {$p}eemts_nations SET name = %s WHERE LOWER(name) = %s",
					$new_nm,
					strtolower( $old_nm )
				)
			);
		}

		$africa_id  = $cont_id_by_name['Africa'] ?? 0;
		$region_ids = [];
		if ( $africa_id > 0 ) {
			$africa_regions = [
				'East Africa'         => 1,
				'Great Lakes'         => 2,
				'West Africa English' => 3,
				'West Africa French'  => 4,
				'Southern Africa'     => 5,
			];
			foreach ( $africa_regions as $rname => $order ) {
				$rid = (int) $wpdb->get_var(
					$wpdb->prepare( "SELECT id FROM {$p}eemts_regions WHERE continent_id = %d AND LOWER(name) = %s", $africa_id, strtolower( $rname ) )
				);
				if ( $rid <= 0 ) {
					$wpdb->insert(
						"{$p}eemts_regions",
						[
							'continent_id' => $africa_id,
							'name'         => $rname,
							'sort_order'   => $order,
							'is_active'    => 1,
						],
						[ '%d', '%s', '%d', '%d' ]
					);
					$rid = (int) $wpdb->insert_id;
				} else {
					$wpdb->update(
						"{$p}eemts_regions",
						[ 'sort_order' => $order, 'is_active' => 1 ],
						[ 'id' => $rid ],
						[ '%d', '%d' ],
						[ '%d' ]
					);
				}
				$region_ids[ $rname ] = $rid;
			}
		}

		foreach ( \EEMTS\Geography\WorldNations::all() as $wn ) {
			$c_name = (string) $wn['continent'];
			$r_name = (string) ( $wn['region'] ?? '' );
			$n_name = (string) $wn['name'];
			$iso3   = (string) $wn['iso3'];
			$cid    = (int) ( $cont_id_by_name[ $c_name ] ?? 0 );
			if ( $cid <= 0 ) {
				continue;
			}
			$rid = ( 'Africa' === $c_name && '' !== $r_name ) ? (int) ( $region_ids[ $r_name ] ?? 0 ) : 0;

			// Match by continent + name first; fallback to global name match (except Cyprus which exists in both Europe and Asia)
			$existing_id = (int) $wpdb->get_var(
				$wpdb->prepare( "SELECT id FROM {$p}eemts_nations WHERE continent_id = %d AND LOWER(name) = %s LIMIT 1", $cid, strtolower( $n_name ) )
			);
			if ( $existing_id <= 0 && 'cyprus' !== strtolower( $n_name ) ) {
				$existing_id = (int) $wpdb->get_var(
					$wpdb->prepare( "SELECT id FROM {$p}eemts_nations WHERE LOWER(name) = %s LIMIT 1", strtolower( $n_name ) )
				);
			}

			if ( $existing_id > 0 ) {
				$wpdb->update(
					"{$p}eemts_nations",
					[
						'continent_id' => $cid,
						'region_id'    => $rid,
						'name'         => $n_name,
						'iso_code'     => $iso3,
						'is_active'    => 1,
					],
					[ 'id' => $existing_id ],
					[ '%d', '%d', '%s', '%s', '%d' ],
					[ '%d' ]
				);
			} else {
				$wpdb->insert(
					"{$p}eemts_nations",
					[
						'continent_id' => $cid,
						'region_id'    => $rid,
						'name'         => $n_name,
						'iso_code'     => $iso3,
						'is_active'    => 1,
					],
					[ '%d', '%d', '%s', '%s', '%d' ]
				);
			}
		}

		// Deactivate legacy empty 'West & Central Africa' region once nations are migrated into West Africa English / French / Great Lakes
		if ( $africa_id > 0 ) {
			$legacy_wca_id = (int) $wpdb->get_var(
				$wpdb->prepare( "SELECT id FROM {$p}eemts_regions WHERE continent_id = %d AND LOWER(name) = %s", $africa_id, 'west & central africa' )
			);
			if ( $legacy_wca_id > 0 ) {
				$rem_cnt = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$p}eemts_nations WHERE region_id = %d AND is_active = 1", $legacy_wca_id ) );
				if ( 0 === $rem_cnt ) {
					$wpdb->update( "{$p}eemts_regions", [ 'is_active' => 0 ], [ 'id' => $legacy_wca_id ], [ '%d' ], [ '%d' ] );
				}
			}
		}

		// 3. Seed all 14 EE Training Programs & enforce canonical program categories
		foreach ( ProgramRegistry::get_default_programs() as $prog ) {
			$prog_exists = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$p}eemts_programs WHERE code_prefix = %s", $prog['code_prefix'] ) );
			if ( $prog_exists <= 0 ) {
				$wpdb->insert( $p . 'eemts_programs', $prog );
			} else {
				$wpdb->update(
					$p . 'eemts_programs',
					[ 'category' => (string) $prog['category'] ],
					[ 'id' => $prog_exists ],
					[ '%s' ],
					[ '%d' ]
				);
			}
		}

		// Normalize legacy pre-graduation rows: Scheduled/Ongoing classes cannot have graduated participants before graduation
		$wpdb->query(
			"UPDATE {$p}eemts_implementations
			 SET enrolled_participants = CASE WHEN enrolled_participants = 0 AND grad_participants > 0 THEN grad_participants ELSE enrolled_participants END,
			     grad_participants = 0
			 WHERE status IN ('Scheduled', 'Currently Ongoing') AND grad_participants > 0"
		);

		// Backfill nation setup state for existing nations that already configured strategic plans or inventory
		$unconfigured_nations = $wpdb->get_results( "SELECT id FROM {$p}eemts_nations WHERE is_setup_complete = 0" );
		foreach ( (array) $unconfigured_nations as $un ) {
			$nid      = (int) $un->id;
			$sp_pids  = array_map( 'intval', (array) $wpdb->get_col( $wpdb->prepare( "SELECT DISTINCT program_id FROM {$p}eemts_strategic_plans WHERE nation_id = %d AND target_events > 0", $nid ) ) );
			$inv_pids = array_map( 'intval', (array) $wpdb->get_col( $wpdb->prepare( "SELECT DISTINCT program_id FROM {$p}eemts_inventory WHERE nation_id = %d AND init_qty > 0", $nid ) ) );
			$merged   = array_values( array_unique( array_filter( array_merge( $sp_pids, $inv_pids ) ) ) );
			if ( ! empty( $merged ) ) {
				$wpdb->update(
					"{$p}eemts_nations",
					[
						'is_setup_complete'   => 1,
						'offered_program_ids' => wp_json_encode( $merged ),
					],
					[ 'id' => $nid ],
					[ '%d', '%s' ],
					[ '%d' ]
				);
			}
		}

		// 4. Seed Default System Roles in wp_eemts_roles (including Zonal & Church Coordinators)
		foreach ( UserManager::get_seed_roles() as $rl ) {
			$role_exists = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$p}eemts_roles WHERE role_slug = %s", $rl['role_slug'] ) );
			if ( $role_exists <= 0 ) {
				$wpdb->insert( $p . 'eemts_roles', $rl );
			}
		}

		// 5. Phase 1 Deep Hierarchy Migration: Ensure every active nation has a default 'National / General Zone'
		$active_nations = $wpdb->get_results( "SELECT id, name, iso_code FROM {$p}eemts_nations WHERE is_active = 1" ) ?: [];
		$default_zone_by_nation = [];
		foreach ( $active_nations as $an ) {
			$nid   = (int) $an->id;
			$z_id  = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$p}eemts_zones WHERE nation_id = %d ORDER BY sort_order ASC, id ASC LIMIT 1", $nid ) );
			if ( $z_id <= 0 ) {
				$z_code = 'ZN-' . strtoupper( substr( preg_replace( '/[^A-Za-z]/', '', (string) ( $an->iso_code ?: $an->name ) ), 0, 3 ) ) . '-01';
				$wpdb->insert(
					"{$p}eemts_zones",
					[
						'nation_id'  => $nid,
						'name'       => 'National / General LAT',
						'code'       => $z_code,
						'sort_order' => 1,
						'is_active'  => 1,
					],
					[ '%d', '%s', '%s', '%d', '%d' ]
				);
				$z_id = (int) $wpdb->insert_id;
			}
			$default_zone_by_nation[ $nid ] = $z_id;
		}

		// Normalize legacy default 'National / General Zone' labels to EE's official 'National / General LAT'
		$wpdb->query( "UPDATE {$p}eemts_zones SET name = 'National / General LAT' WHERE name = 'National / General Zone'" );
		$wpdb->query( "UPDATE {$p}eemts_roles SET role_name = 'LAT Coordinator' WHERE role_slug = 'zonal-coordinator' AND role_name = 'Zonal Coordinator'" );

		// Deduplicate historical Workshops & Implementations into wp_eemts_churches and link church_id / zone_id
		$unlinked_ws = $wpdb->get_results( "SELECT id, code, nation_id, zone_id, host, location FROM {$p}eemts_workshops WHERE church_id = 0 AND host <> ''" ) ?: [];
		foreach ( $unlinked_ws as $uw ) {
			$nid    = (int) $uw->nation_id;
			$zid    = (int) $uw->zone_id > 0 ? (int) $uw->zone_id : ( $default_zone_by_nation[ $nid ] ?? 0 );
			$ch_id  = \EEMTS\Geography\JurisdictionManager::ensure_church_for_record( $nid, $zid, (string) $uw->host, (string) $uw->location, [], (string) $uw->code );
			if ( $ch_id > 0 ) {
				$wpdb->update( "{$p}eemts_workshops", [ 'zone_id' => $zid, 'church_id' => $ch_id ], [ 'id' => (int) $uw->id ], [ '%d', '%d' ], [ '%d' ] );
			}
		}

		$unlinked_im = $wpdb->get_results( "SELECT id, code, nation_id, zone_id, church, location, coord_name, coord_phone, coord_email FROM {$p}eemts_implementations WHERE church_id = 0 AND church <> ''" ) ?: [];
		foreach ( $unlinked_im as $ui ) {
			$nid   = (int) $ui->nation_id;
			$zid   = (int) $ui->zone_id > 0 ? (int) $ui->zone_id : ( $default_zone_by_nation[ $nid ] ?? 0 );
			$ch_id = \EEMTS\Geography\JurisdictionManager::ensure_church_for_record(
				$nid,
				$zid,
				(string) $ui->church,
				(string) $ui->location,
				[
					'coord_name'  => (string) ( $ui->coord_name ?? '' ),
					'coord_phone' => (string) ( $ui->coord_phone ?? '' ),
					'coord_email' => (string) ( $ui->coord_email ?? '' ),
				]
			);
			if ( $ch_id > 0 ) {
				$wpdb->update( "{$p}eemts_implementations", [ 'zone_id' => $zid, 'church_id' => $ch_id ], [ 'id' => (int) $ui->id ], [ '%d', '%d' ], [ '%d' ] );
			}
		}

		// 6. Phase 2 Curriculum Levels Seeding
		$prog_id_by_prefix = [];
		foreach ( (array) $wpdb->get_results( "SELECT id, code_prefix FROM {$p}eemts_programs" ) as $pr ) {
			$prog_id_by_prefix[ strtoupper( trim( (string) $pr->code_prefix ) ) ] = (int) $pr->id;
		}
		foreach ( ProgramRegistry::get_default_program_levels() as $lvl ) {
			$p_pref  = strtoupper( (string) $lvl[0] );
			$np_pref = strtoupper( (string) $lvl[4] );
			$pid     = $prog_id_by_prefix[ $p_pref ] ?? 0;
			$npid    = $prog_id_by_prefix[ $np_pref ] ?? $pid;
			if ( $pid <= 0 ) {
				continue;
			}
			$l_code   = (string) $lvl[2];
			$l_exists = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$p}eemts_program_levels WHERE level_code = %s", $l_code ) );
			if ( $l_exists <= 0 ) {
				$wpdb->insert(
					"{$p}eemts_program_levels",
					[
						'program_id'      => $pid,
						'level_order'     => (int) $lvl[1],
						'level_code'      => $l_code,
						'level_name'      => (string) $lvl[3],
						'next_program_id' => $npid,
						'description'     => (string) $lvl[5],
						'is_active'       => 1,
					],
					[ '%d', '%d', '%s', '%s', '%d', '%s', '%d' ]
				);
			}
		}

		// Backfill Local Church Book Custody from historical implementations if table is currently empty
		$custody_cnt = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$p}eemts_church_custody" );
		if ( 0 === $custody_cnt ) {
			$cust_rows = $wpdb->get_results(
				"SELECT church_id, nation_id, program_id, language, SUM(materials_issued) AS tot_iss, SUM(materials_used) AS tot_usd
				 FROM {$p}eemts_implementations
				 WHERE church_id > 0 AND status <> 'Halted' AND (materials_issued > 0 OR materials_used > 0)
				 GROUP BY church_id, nation_id, program_id, language"
			) ?: [];
			foreach ( $cust_rows as $cr ) {
				$iss = max( 0, (int) $cr->tot_iss );
				$usd = max( 0, (int) $cr->tot_usd );
				$rem = max( 0, $iss - $usd );
				$wpdb->insert(
					"{$p}eemts_church_custody",
					[
						'church_id'       => (int) $cr->church_id,
						'nation_id'       => (int) $cr->nation_id,
						'program_id'      => (int) $cr->program_id,
						'language'        => (string) ( $cr->language ?: 'English (US)' ),
						'material_type'   => 'AB',
						'books_issued'    => $iss,
						'books_used'      => $usd,
						'books_remaining' => $rem,
					],
					[ '%d', '%d', '%d', '%s', '%s', '%d', '%d', '%d' ]
				);
			}
		}

		// Backfill Generational Multiplication Nodes from existing stories containing structured_beats_json.chain
		$mult_cnt = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$p}eemts_multiplication_nodes" );
		if ( 0 === $mult_cnt ) {
			$story_chains = $wpdb->get_results( "SELECT id, record_type, record_code, program_id, structured_beats_json FROM {$p}eemts_stories WHERE structured_beats_json LIKE '%chain%'" ) ?: [];
			foreach ( $story_chains as $sc_row ) {
				$beats = json_decode( (string) $sc_row->structured_beats_json, true );
				if ( is_array( $beats ) && ! empty( $beats['chain'] ) && is_array( $beats['chain'] ) ) {
					\EEMTS\Storage\LocalMediaStore::sync_story_multiplication_nodes(
						(int) $sc_row->id,
						(string) $sc_row->record_type,
						(string) $sc_row->record_code,
						(int) $sc_row->program_id,
						$beats['chain']
					);
				}
			}
		}
	}

	/**
	 * Unicode codepoints in Windows-1252 0x80..0x9F that differ from ISO-8859-1.
	 *
	 * @var array<int, int>
	 */
	private const CP1252_UNICODE_TO_BYTE = [
		0x20AC => 0x80,
		0x201A => 0x82,
		0x0192 => 0x83,
		0x201E => 0x84,
		0x2026 => 0x85,
		0x2020 => 0x86,
		0x2021 => 0x87,
		0x02C6 => 0x88,
		0x2030 => 0x89,
		0x0160 => 0x8A,
		0x2039 => 0x8B,
		0x0152 => 0x8C,
		0x017D => 0x8E,
		0x2018 => 0x91,
		0x2019 => 0x92,
		0x201C => 0x93,
		0x201D => 0x94,
		0x2022 => 0x95,
		0x2013 => 0x96,
		0x2014 => 0x97,
		0x02DC => 0x98,
		0x2122 => 0x99,
		0x0161 => 0x9A,
		0x203A => 0x9B,
		0x0153 => 0x9C,
		0x017E => 0x9E,
		0x0178 => 0x9F,
	];

	private static function utf8_char_codepoint( string $ch ): int {
		$len = strlen( $ch );
		if ( 1 === $len ) {
			return ord( $ch[0] );
		}
		if ( 2 === $len ) {
			return ( ( ord( $ch[0] ) & 0x1F ) << 6 ) | ( ord( $ch[1] ) & 0x3F );
		}
		if ( 3 === $len ) {
			return ( ( ord( $ch[0] ) & 0x0F ) << 12 ) | ( ( ord( $ch[1] ) & 0x3F ) << 6 ) | ( ord( $ch[2] ) & 0x3F );
		}
		if ( 4 === $len ) {
			return ( ( ord( $ch[0] ) & 0x07 ) << 18 ) | ( ( ord( $ch[1] ) & 0x3F ) << 12 ) | ( ( ord( $ch[2] ) & 0x3F ) << 6 ) | ( ord( $ch[3] ) & 0x3F );
		}
		return -1;
	}

	private static function decode_mojibake_pass( string $str ): ?string {
		if ( '' === $str || false === preg_match_all( '/./us', $str, $matches ) || empty( $matches[0] ) ) {
			return null;
		}
		$bytes = '';
		foreach ( $matches[0] as $ch ) {
			$cp = self::utf8_char_codepoint( $ch );
			if ( $cp >= 0 && $cp <= 0xFF ) {
				$bytes .= chr( $cp );
			} elseif ( isset( self::CP1252_UNICODE_TO_BYTE[ $cp ] ) ) {
				$bytes .= chr( self::CP1252_UNICODE_TO_BYTE[ $cp ] );
			} else {
				return null;
			}
		}
		if ( $bytes === $str || 1 !== preg_match( '//u', $bytes ) ) {
			return null;
		}
		if ( function_exists( 'mb_check_encoding' ) && ! mb_check_encoding( $bytes, 'UTF-8' ) ) {
			return null;
		}
		return $bytes;
	}

	private static function repair_mojibake_segment( string $seg ): string {
		if ( '' === $seg || ! preg_match( '/[^\x00-\x7f]/', $seg ) ) {
			return $seg;
		}
		$cur = $seg;
		for ( $pass = 0; $pass < 3; $pass++ ) {
			$next = self::decode_mojibake_pass( $cur );
			if ( null === $next || $next === $cur ) {
				break;
			}
			$cur = $next;
		}
		if ( $cur === $seg ) {
			return $seg;
		}
		// Reject if final output introduces control characters (outside \t \r \n) or U+FFFD replacement chars.
		if ( preg_match( '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]|\xC2[\x80-\x9F]|\xEF\xBF\xBD/', $cur ) ) {
			return $seg;
		}
		return $cur;
	}

	/**
	 * Pure, idempotent repair for double/triple-encoded UTF-8 mojibake (e.g. UTF-8 read as Latin-1/Windows-1252).
	 * Preserves valid UTF-8 characters (accented letters, CJK, Arabic, emojis, punctuation) without data loss.
	 */
	public static function repair_mojibake_string( string $s ): string {
		if ( '' === $s || ! preg_match( '/[^\x00-\x7f]/', $s ) || 1 !== preg_match( '//u', $s ) ) {
			return $s;
		}
		$whole = self::repair_mojibake_segment( $s );
		if ( $whole !== $s ) {
			return $whole;
		}
		// Mixed valid UTF-8 + mojibake in the same string: repair non-ASCII runs individually.
		$repaired = preg_replace_callback(
			'/[^\x00-\x7f]+/u',
			static function ( array $m ): string {
				$seg = self::repair_mojibake_segment( $m[0] );
				if ( $seg !== $m[0] ) {
					return $seg;
				}
				if ( preg_match( '/\xC3[\x82\x83\xA2]/', $m[0] ) ) {
					return (string) preg_replace_callback(
						'/[\x{00C3}\x{00C2}\x{00E2}][\x{0080}-\x{00FF}\x{20AC}\x{201A}\x{0192}\x{201E}\x{2026}\x{2020}\x{2021}\x{02C6}\x{2030}\x{0160}\x{2039}\x{0152}\x{017D}\x{2018}-\x{201D}\x{2022}\x{2013}\x{2014}\x{02DC}\x{2122}\x{0161}\x{203A}\x{0153}\x{017E}\x{0178}]{1,7}/u',
						static fn ( array $inner ): string => self::repair_mojibake_segment( $inner[0] ),
						$m[0]
					);
				}
				return $m[0];
			},
			$s
		);
		return is_string( $repaired ) ? $repaired : $s;
	}

	private static function repair_mojibake_recursive( $val, bool &$changed ) {
		if ( is_string( $val ) ) {
			$fixed = self::repair_mojibake_string( $val );
			if ( $fixed !== $val ) {
				$changed = true;
			}
			return $fixed;
		}
		if ( is_array( $val ) ) {
			$out = [];
			foreach ( $val as $k => $v ) {
				$nk         = is_string( $k ) ? self::repair_mojibake_string( $k ) : $k;
				if ( $nk !== $k ) {
					$changed = true;
				}
				$out[ $nk ] = self::repair_mojibake_recursive( $v, $changed );
			}
			return $out;
		}
		return $val;
	}

	private static function repair_mojibake_field( string $raw, bool $maybe_json = false ): string {
		if ( '' === $raw ) {
			return '';
		}
		if ( $maybe_json && ( '{' === $raw[0] || '[' === $raw[0] ) ) {
			$decoded = json_decode( $raw, true );
			if ( is_array( $decoded ) ) {
				$changed = false;
				$fixed   = self::repair_mojibake_recursive( $decoded, $changed );
				if ( $changed ) {
					$encoded = wp_json_encode( $fixed, JSON_UNESCAPED_UNICODE );
					if ( is_string( $encoded ) && '' !== $encoded ) {
						return $encoded;
					}
				}
				return $raw;
			}
		}
		return self::repair_mojibake_string( $raw );
	}

	/**
	 * One-time idempotent 6.13.0 migration repairing double-encoded UTF-8 mojibake across options and tables.
	 */
	public static function migrate_mojibake_6_13_0(): void {
		if ( get_option( 'eemts_mojibake_repaired_6130' ) ) {
			return;
		}

		foreach ( [ 'eemts_brand_portal_title', 'eemts_brand_org_name' ] as $opt_key ) {
			$raw_opt = get_option( $opt_key, '' );
			if ( is_string( $raw_opt ) && '' !== $raw_opt ) {
				$fixed_opt = self::repair_mojibake_string( $raw_opt );
				if ( $fixed_opt !== $raw_opt ) {
					update_option( $opt_key, $fixed_opt );
				}
			}
		}

		global $wpdb;
		if ( isset( $wpdb ) ) {
			$p           = $wpdb->prefix;
			$table_specs = [
				"{$p}eemts_audit_logs"        => [ 'cols' => [ 'details' ], 'json' => [], 'desc' => true, 'max_rows' => 5000 ],
				"{$p}eemts_translation_cache" => [ 'cols' => [ 'translated_text' ], 'json' => [], 'desc' => true, 'max_rows' => 10000 ],
				"{$p}eemts_nations"           => [ 'cols' => [ 'name', 'nd_name', 'coord_name' ], 'json' => [], 'desc' => false, 'max_rows' => 1000 ],
				"{$p}eemts_programs"          => [ 'cols' => [ 'name', 'description' ], 'json' => [], 'desc' => false, 'max_rows' => 500 ],
				"{$p}eemts_workshops"         => [ 'cols' => [ 'host', 'location', 'language', 'cancel_reason', 'custom_data_json' ], 'json' => [ 'custom_data_json' ], 'desc' => false, 'max_rows' => 25000 ],
				"{$p}eemts_implementations"   => [ 'cols' => [ 'church', 'location', 'coord_name', 'language', 'reason_text', 'custom_data_json' ], 'json' => [ 'custom_data_json' ], 'desc' => false, 'max_rows' => 25000 ],
				"{$p}eemts_stories"           => [ 'cols' => [ 'location_label', 'story_title', 'direct_quote', 'structured_beats_json', 'caption_text', 'consent_notes', 'custom_data_json' ], 'json' => [ 'structured_beats_json', 'custom_data_json' ], 'desc' => false, 'max_rows' => 25000 ],
				"{$p}eemts_churches"          => [ 'cols' => [ 'name', 'denomination', 'city_town', 'pastor_name', 'coord_name', 'custom_data_json' ], 'json' => [ 'custom_data_json' ], 'desc' => false, 'max_rows' => 25000 ],
			];

			foreach ( $table_specs as $table => $spec ) {
				if ( ! self::table_exists( $table ) ) {
					continue;
				}
				$cols       = $spec['cols'];
				$json_cols  = array_flip( $spec['json'] );
				$select_sql = 'id, ' . implode( ', ', $cols );
				$batch_size = 500;
				$scanned    = 0;
				$cursor_id  = $spec['desc'] ? PHP_INT_MAX : 0;

				while ( $scanned < $spec['max_rows'] ) {
					// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal table and column whitelist.
					if ( $spec['desc'] ) {
						$rows = (array) $wpdb->get_results(
							$wpdb->prepare(
								"SELECT {$select_sql} FROM {$table} WHERE id < %d ORDER BY id DESC LIMIT %d",
								$cursor_id,
								$batch_size
							),
							ARRAY_A
						);
					} else {
						$rows = (array) $wpdb->get_results(
							$wpdb->prepare(
								"SELECT {$select_sql} FROM {$table} WHERE id > %d ORDER BY id ASC LIMIT %d",
								$cursor_id,
								$batch_size
							),
							ARRAY_A
						);
					}
					// phpcs:enable WordPress.DB.PreparedSQL.InterpolatedNotPrepared
					if ( empty( $rows ) ) {
						break;
					}
					foreach ( $rows as $row ) {
						$row_id = (int) ( $row['id'] ?? 0 );
						if ( $row_id <= 0 ) {
							continue;
						}
						$cursor_id = $row_id;
						$scanned++;
						$updates = [];
						$formats = [];
						foreach ( $cols as $col ) {
							if ( ! isset( $row[ $col ] ) || ! is_string( $row[ $col ] ) || '' === $row[ $col ] ) {
								continue;
							}
							$orig  = $row[ $col ];
							$fixed = self::repair_mojibake_field( $orig, isset( $json_cols[ $col ] ) );
							if ( $fixed !== $orig ) {
								$updates[ $col ] = $fixed;
								$formats[]       = '%s';
							}
						}
						if ( ! empty( $updates ) ) {
							$wpdb->update( $table, $updates, [ 'id' => $row_id ], $formats, [ '%d' ] );
						}
					}
					if ( count( $rows ) < $batch_size ) {
						break;
					}
				}
			}
		}

		update_option( 'eemts_mojibake_repaired_6130', '1', true );
	}

	/**
	 * One-time idempotent 6.14.0 migration raising legacy program story_collection_config.min_words (< 60) to 60.
	 */
	public static function migrate_min_words_60_6_14_0(): void {
		if ( get_option( 'eemts_min_words_60_migrated_6140' ) ) {
			return;
		}
		global $wpdb;
		if ( isset( $wpdb ) ) {
			$p     = $wpdb->prefix;
			$table = "{$p}eemts_programs";
			if ( self::table_exists( $table ) ) {
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin table.
				$rows = (array) $wpdb->get_results( "SELECT id, story_collection_config FROM {$table}", ARRAY_A );
				foreach ( $rows as $row ) {
					$id = (int) ( $row['id'] ?? 0 );
					if ( $id <= 0 ) {
						continue;
					}
					$raw = trim( (string) ( $row['story_collection_config'] ?? '' ) );
					if ( '' === $raw ) {
						continue;
					}
					$cfg = json_decode( $raw, true );
					if ( ! is_array( $cfg ) ) {
						continue;
					}
					$cur_min = isset( $cfg['min_words'] ) ? (int) $cfg['min_words'] : 0;
					if ( $cur_min < 60 ) {
						$cfg['min_words'] = 60;
						$encoded          = wp_json_encode( $cfg );
						if ( is_string( $encoded ) && '' !== $encoded ) {
							$wpdb->update( $table, [ 'story_collection_config' => $encoded ], [ 'id' => $id ], [ '%s' ], [ '%d' ] );
						}
					}
				}
			}
		}
		update_option( 'eemts_min_words_60_migrated_6140', '1', true );
	}
}
