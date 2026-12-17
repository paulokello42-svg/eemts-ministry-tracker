<?php
/**
 * EEMTS Scale Benchmark & EXPLAIN Verifier (MySQL & SQLite PDO).
 *
 * Seeds synthetic ministry data (workshops, implementations, stories, and pre-aggregated
 * monthly rollups) using the composite indexes from Installer.php, asserts zero full table
 * scans on canonical v2 queries via EXPLAIN / EXPLAIN QUERY PLAN, and reports P50 / P95 /
 * P99 / Max latency across timed iterations.
 *
 * Usage:
 *   php -d extension=pdo_sqlite bin/bench-million.php --smoke
 *   php -d extension=pdo_sqlite bin/bench-million.php --rows=1000000
 *   php -d extension=pdo_sqlite bin/bench-million.php --sqlite=/tmp/eemts-bench.db --rows=250000
 *   php bin/bench-million.php --dsn="mysql:host=127.0.0.1;dbname=eemts_bench;charset=utf8mb4" --user=root --pass=secret --rows=1000000
 *
 * Environment variables (overridden by CLI flags):
 *   WP_DB_DSN, WP_DB_USER, WP_DB_PASS
 */

declare( strict_types=1 );

if ( PHP_SAPI !== 'cli' ) {
	fwrite( STDERR, "This script must be run from the command line.\n" );
	exit( 1 );
}

const DEFAULT_ROWS       = 1000000;
const SMOKE_ROWS         = 25000;
const DEFAULT_ITERATIONS = 50;
const DEFAULT_MAX_P95_MS = 100.0;
const BATCH_SIZE         = 500;
const NATION_COUNT       = 20;
const PROGRAM_COUNT      = 4;
const ZONE_COUNT         = 5;
const START_YEAR         = 2021;
const YEAR_SPAN          = 5; // 2021..2025

/**
 * Prints CLI usage instructions.
 */
function print_usage(): void {
	$msg = <<<'TXT'
EEMTS 1M-Row Benchmark & EXPLAIN Verifier

Options:
  --rows=N          Total base records to seed (40% workshops, 40% implementations, 20% stories).
                    Default: 1000000 (or 25000 when --smoke is passed).
  --smoke           Quick verification preset (25,000 rows).
  --dsn=DSN         PDO DSN for live MySQL (e.g. "mysql:host=127.0.0.1;dbname=eemts;charset=utf8mb4").
                    Falls back to WP_DB_DSN env var, then standalone SQLite PDO.
  --user=USER       Database username (falls back to WP_DB_USER env var).
  --pass=PASS       Database password (falls back to WP_DB_PASS env var).
  --sqlite=PATH     SQLite database file path (default when no MySQL DSN: ":memory:").
  --iterations=N    Timed iterations per benchmark query (default: 50).
  --prefix=PREFIX   Table prefix (default: "wp_").
  --max-p95=MS      Maximum allowed P95 latency in ms (default: 100).
  --help            Show this help message.

Examples:
  php -d extension=pdo_sqlite bin/bench-million.php --smoke
  php -d extension=pdo_sqlite bin/bench-million.php --rows=1000000
  php bin/bench-million.php --dsn="mysql:host=127.0.0.1;dbname=eemts_bench;charset=utf8mb4" --user=root

TXT;
	fwrite( STDOUT, $msg );
}

/**
 * Parses CLI flags and resolves environment defaults.
 *
 * @return array{
 *   rows: int,
 *   smoke: bool,
 *   dsn: string,
 *   user: string,
 *   pass: string,
 *   sqlite: string,
 *   iterations: int,
 *   prefix: string,
 *   maxP95: float
 * }
 */
function parse_cli_options(): array {
	$opts = getopt( 'h', [
		'rows:',
		'smoke',
		'dsn:',
		'user:',
		'pass:',
		'sqlite:',
		'iterations:',
		'prefix:',
		'max-p95:',
		'help',
	] );

	if ( false === $opts ) {
		fwrite( STDERR, "Failed to parse CLI options. Run with --help for usage.\n" );
		exit( 1 );
	}

	if ( isset( $opts['help'] ) || isset( $opts['h'] ) ) {
		print_usage();
		exit( 0 );
	}

	$smoke = isset( $opts['smoke'] );
	if ( isset( $opts['rows'] ) ) {
		$rows = max( 100, (int) $opts['rows'] );
	} else {
		$rows = $smoke ? SMOKE_ROWS : DEFAULT_ROWS;
	}

	$dsn = isset( $opts['dsn'] ) ? trim( (string) $opts['dsn'] ) : trim( (string) ( getenv( 'WP_DB_DSN' ) ?: '' ) );
	$user = isset( $opts['user'] ) ? (string) $opts['user'] : (string) ( getenv( 'WP_DB_USER' ) ?: '' );
	$pass = isset( $opts['pass'] ) ? (string) $opts['pass'] : (string) ( getenv( 'WP_DB_PASS' ) ?: '' );
	$sqlite = isset( $opts['sqlite'] ) ? trim( (string) $opts['sqlite'] ) : ':memory:';
	$iterations = isset( $opts['iterations'] ) ? max( 1, (int) $opts['iterations'] ) : DEFAULT_ITERATIONS;
	$prefix = isset( $opts['prefix'] ) ? trim( (string) $opts['prefix'] ) : 'wp_';
	$max_p95 = isset( $opts['max-p95'] ) ? max( 1.0, (float) $opts['max-p95'] ) : DEFAULT_MAX_P95_MS;

	if ( ! preg_match( '/^[a-zA-Z0-9_]+$/', $prefix ) ) {
		fwrite( STDERR, "Invalid --prefix '{$prefix}'. Only alphanumeric characters and underscores are allowed.\n" );
		exit( 1 );
	}

	return [
		'rows'       => $rows,
		'smoke'      => $smoke,
		'dsn'        => $dsn,
		'user'       => $user,
		'pass'       => $pass,
		'sqlite'     => '' !== $sqlite ? $sqlite : ':memory:',
		'iterations' => $iterations,
		'prefix'     => $prefix,
		'maxP95'     => $max_p95,
	];
}

/**
 * Establishes PDO connection (MySQL if --dsn/WP_DB_DSN is given, otherwise SQLite fallback).
 *
 * @param array{dsn: string, user: string, pass: string, sqlite: string} $cfg
 * @return array{pdo: PDO, driver: string, target: string}
 */
function connect_database( array $cfg ): array {
	if ( ! class_exists( 'PDO' ) ) {
		fwrite( STDERR, "ERROR: PHP PDO extension is not loaded.\n" );
		exit( 1 );
	}

	$drivers = PDO::getAvailableDrivers();
	$has_mysql  = in_array( 'mysql', $drivers, true );
	$has_sqlite = in_array( 'sqlite', $drivers, true );

	if ( '' !== $cfg['dsn'] ) {
		if ( 0 === stripos( $cfg['dsn'], 'mysql:' ) && ! $has_mysql ) {
			fwrite(
				STDERR,
				"ERROR: MySQL DSN provided, but PHP PDO driver 'pdo_mysql' is not loaded.\n"
				. "Loaded PDO drivers: " . ( empty( $drivers ) ? '(none)' : implode( ', ', $drivers ) ) . "\n"
				. "Enable extension=pdo_mysql or omit --dsn and run with SQLite:\n"
				. "  php -d extension=pdo_sqlite bin/bench-million.php\n"
			);
			exit( 1 );
		}
		if ( 0 === stripos( $cfg['dsn'], 'sqlite:' ) && ! $has_sqlite ) {
			fwrite(
				STDERR,
				"ERROR: SQLite DSN provided, but PHP PDO driver 'pdo_sqlite' is not loaded.\n"
				. "Run with: php -d extension=pdo_sqlite bin/bench-million.php\n"
			);
			exit( 1 );
		}
		try {
			$pdo = new PDO( $cfg['dsn'], $cfg['user'], $cfg['pass'], [
				PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
				PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
				PDO::ATTR_EMULATE_PREPARES   => false,
			] );
			$driver = (string) $pdo->getAttribute( PDO::ATTR_DRIVER_NAME );
			return [ 'pdo' => $pdo, 'driver' => $driver, 'target' => $cfg['dsn'] ];
		} catch ( Throwable $e ) {
			fwrite( STDERR, "ERROR: Failed to connect via DSN '{$cfg['dsn']}': {$e->getMessage()}\n" );
			exit( 1 );
		}
	}

	if ( ! $has_sqlite ) {
		if ( $has_mysql ) {
			fwrite(
				STDERR,
				"ERROR: No --dsn / WP_DB_DSN was supplied and 'pdo_sqlite' is not loaded for standalone fallback.\n"
				. "Either pass --dsn=\"mysql:host=127.0.0.1;dbname=...\" or enable pdo_sqlite:\n"
				. "  php -d extension=pdo_sqlite bin/bench-million.php\n"
			);
		} else {
			fwrite(
				STDERR,
				"ERROR: Neither 'pdo_mysql' nor 'pdo_sqlite' PDO drivers are loaded (available: none).\n"
				. "On Windows/CLI, run with SQLite PDO enabled:\n"
				. "  php -d extension=pdo_sqlite bin/bench-million.php --smoke\n"
				. "Or enable extension=pdo_mysql in php.ini and pass --dsn / WP_DB_DSN.\n"
			);
		}
		exit( 1 );
	}

	$sqlite_dsn = 'sqlite:' . $cfg['sqlite'];
	try {
		$pdo = new PDO( $sqlite_dsn, null, null, [
			PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
			PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
		] );
		$pdo->exec( 'PRAGMA temp_store = MEMORY' );
		$pdo->exec( 'PRAGMA cache_size = -131072' );
		$pdo->exec( 'PRAGMA synchronous = OFF' );
		if ( ':memory:' !== $cfg['sqlite'] ) {
			$pdo->exec( 'PRAGMA journal_mode = WAL' );
		}
		return [ 'pdo' => $pdo, 'driver' => 'sqlite', 'target' => $sqlite_dsn ];
	} catch ( Throwable $e ) {
		fwrite( STDERR, "ERROR: Failed to open SQLite database '{$sqlite_dsn}': {$e->getMessage()}\n" );
		exit( 1 );
	}
}

/**
 * Drops and recreates benchmark tables with exact composite indexes from Installer.php.
 */
function create_schema( PDO $pdo, string $driver, string $p ): void {
	$tables = [
		"{$p}eemts_rollup_monthly",
		"{$p}eemts_stories",
		"{$p}eemts_implementations",
		"{$p}eemts_workshops",
		"{$p}eemts_programs",
		"{$p}eemts_nations",
	];
	foreach ( $tables as $t ) {
		$pdo->exec( "DROP TABLE IF EXISTS {$t}" );
	}

	if ( 'mysql' === $driver ) {
		$pdo->exec(
			"CREATE TABLE {$p}eemts_nations (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				continent_id BIGINT UNSIGNED NOT NULL DEFAULT 1,
				region_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
				name VARCHAR(120) NOT NULL,
				iso_code VARCHAR(10) NOT NULL,
				nd_name VARCHAR(150) NOT NULL DEFAULT '',
				nd_email VARCHAR(255) NOT NULL DEFAULT '',
				coord_name VARCHAR(150) NOT NULL DEFAULT '',
				coord_email VARCHAR(255) NOT NULL DEFAULT '',
				is_setup_complete TINYINT(1) NOT NULL DEFAULT 1,
				offered_program_ids LONGTEXT NULL,
				is_active TINYINT(1) NOT NULL DEFAULT 1,
				PRIMARY KEY (id),
				KEY continent_id (continent_id),
				KEY region_id (region_id),
				KEY nation_name (name)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
		);

		$pdo->exec(
			"CREATE TABLE {$p}eemts_programs (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				code_prefix VARCHAR(20) NOT NULL,
				name VARCHAR(150) NOT NULL,
				category VARCHAR(30) NOT NULL DEFAULT 'adult',
				logo_url TEXT NULL,
				description TEXT NULL,
				data_collection_config LONGTEXT NULL,
				story_collection_config LONGTEXT NULL,
				is_active TINYINT(1) NOT NULL DEFAULT 1,
				PRIMARY KEY (id),
				UNIQUE KEY code_prefix (code_prefix),
				KEY category (category)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
		);

		$pdo->exec(
			"CREATE TABLE {$p}eemts_workshops (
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
				updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
				PRIMARY KEY (id),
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
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
		);

		$pdo->exec(
			"CREATE TABLE {$p}eemts_implementations (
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
				updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
				PRIMARY KEY (id),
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
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
		);

		$pdo->exec(
			"CREATE TABLE {$p}eemts_stories (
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
				updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
				PRIMARY KEY (id),
				KEY record_lookup (record_type, record_code),
				KEY record_code_idx (record_code),
				KEY story_type_idx (story_type),
				KEY backup_status (backup_status),
				KEY idx_prog_created (program_id, created_at),
				KEY idx_nation_created (nation_id, created_at),
				KEY idx_type_nation_status (record_type, nation_id, status),
				KEY idx_cursor_nat_created (nation_id, created_at, id),
				KEY idx_cursor_created (nation_id, created_at, id)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
		);

		$pdo->exec(
			"CREATE TABLE {$p}eemts_rollup_monthly (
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
				updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
				PRIMARY KEY (id),
				UNIQUE KEY idx_uniq_bucket (`year_month`, nation_id, zone_id, program_id),
				KEY idx_ym_nat (`year_month`, nation_id),
				KEY idx_nat_prog (nation_id, program_id, `year_month`),
				KEY idx_ym_prog (`year_month`, program_id)
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
		);
		return;
	}

	// SQLite schema mirroring Installer.php columns & composite indexes
	$pdo->exec(
		"CREATE TABLE {$p}eemts_nations (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			continent_id INTEGER NOT NULL DEFAULT 1,
			region_id INTEGER NOT NULL DEFAULT 0,
			name TEXT NOT NULL,
			iso_code TEXT NOT NULL,
			nd_name TEXT NOT NULL DEFAULT '',
			nd_email TEXT NOT NULL DEFAULT '',
			coord_name TEXT NOT NULL DEFAULT '',
			coord_email TEXT NOT NULL DEFAULT '',
			is_setup_complete INTEGER NOT NULL DEFAULT 1,
			offered_program_ids TEXT NULL,
			is_active INTEGER NOT NULL DEFAULT 1
		)"
	);
	$pdo->exec( "CREATE INDEX {$p}nations_continent_id ON {$p}eemts_nations (continent_id)" );
	$pdo->exec( "CREATE INDEX {$p}nations_region_id ON {$p}eemts_nations (region_id)" );
	$pdo->exec( "CREATE INDEX {$p}nations_name ON {$p}eemts_nations (name)" );

	$pdo->exec(
		"CREATE TABLE {$p}eemts_programs (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			code_prefix TEXT NOT NULL,
			name TEXT NOT NULL,
			category TEXT NOT NULL DEFAULT 'adult',
			logo_url TEXT NULL,
			description TEXT NULL,
			data_collection_config TEXT NULL,
			story_collection_config TEXT NULL,
			is_active INTEGER NOT NULL DEFAULT 1
		)"
	);
	$pdo->exec( "CREATE UNIQUE INDEX {$p}programs_code_prefix ON {$p}eemts_programs (code_prefix)" );
	$pdo->exec( "CREATE INDEX {$p}programs_category ON {$p}eemts_programs (category)" );

	$pdo->exec(
		"CREATE TABLE {$p}eemts_workshops (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			code TEXT NOT NULL,
			program_id INTEGER NOT NULL,
			nation_id INTEGER NOT NULL,
			zone_id INTEGER NOT NULL DEFAULT 0,
			church_id INTEGER NOT NULL DEFAULT 0,
			trained_church_ids_json TEXT NULL,
			start_date TEXT NULL,
			end_date TEXT NULL,
			host TEXT NOT NULL DEFAULT '',
			location TEXT NOT NULL DEFAULT '',
			latitude REAL NULL,
			longitude REAL NULL,
			churches INTEGER NOT NULL DEFAULT 0,
			participants_count INTEGER NOT NULL DEFAULT 0,
			language TEXT NOT NULL DEFAULT 'English (US)',
			status TEXT NOT NULL DEFAULT 'Scheduled',
			tb_used INTEGER NOT NULL DEFAULT 0,
			ab_used INTEGER NOT NULL DEFAULT 0,
			ab_impl INTEGER NOT NULL DEFAULT 0,
			cancel_reason TEXT NULL,
			custom_data_json TEXT NULL,
			comms_archived INTEGER NOT NULL DEFAULT 0,
			created_by_email TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		)"
	);
	$pdo->exec( "CREATE UNIQUE INDEX {$p}ws_code ON {$p}eemts_workshops (code)" );
	// Note: secondary indexes are created via create_sqlite_secondary_indexes() right after bulk seeding
	// so 1,000,000-row inserts build B-trees bottom-up in seconds instead of updating 26 trees per batch.

	$pdo->exec(
		"CREATE TABLE {$p}eemts_implementations (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			code TEXT NOT NULL,
			program_id INTEGER NOT NULL,
			nation_id INTEGER NOT NULL,
			zone_id INTEGER NOT NULL DEFAULT 0,
			church_id INTEGER NOT NULL DEFAULT 0,
			source_workshop_code TEXT NOT NULL DEFAULT '',
			curriculum_level_id INTEGER NOT NULL DEFAULT 0,
			church TEXT NOT NULL DEFAULT '',
			location TEXT NOT NULL DEFAULT '',
			coord_name TEXT NOT NULL DEFAULT '',
			coord_phone TEXT NOT NULL DEFAULT '',
			coord_email TEXT NOT NULL DEFAULT '',
			semester TEXT NOT NULL DEFAULT '1',
			language TEXT NOT NULL DEFAULT 'English (US)',
			status TEXT NOT NULL DEFAULT 'Scheduled',
			start_date TEXT NULL,
			grad_date TEXT NULL,
			target_participants INTEGER NOT NULL DEFAULT 0,
			enrolled_participants INTEGER NOT NULL DEFAULT 0,
			grad_participants INTEGER NOT NULL DEFAULT 0,
			materials_issued INTEGER NOT NULL DEFAULT 0,
			materials_used INTEGER NOT NULL DEFAULT 0,
			continuing TEXT NULL,
			reason_text TEXT NULL,
			prev_children INTEGER NOT NULL DEFAULT 0,
			prev_ab_count INTEGER NOT NULL DEFAULT 0,
			custom_data_json TEXT NULL,
			comms_archived INTEGER NOT NULL DEFAULT 0,
			created_by_email TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		)"
	);
	$pdo->exec( "CREATE UNIQUE INDEX {$p}im_code ON {$p}eemts_implementations (code)" );

	$pdo->exec(
		"CREATE TABLE {$p}eemts_stories (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			record_type TEXT NOT NULL,
			record_code TEXT NOT NULL,
			program_id INTEGER NOT NULL DEFAULT 0,
			nation_id INTEGER NOT NULL DEFAULT 0,
			zone_id INTEGER NOT NULL DEFAULT 0,
			church_id INTEGER NOT NULL DEFAULT 0,
			story_date TEXT NULL,
			location_label TEXT NOT NULL DEFAULT '',
			story_category TEXT NOT NULL DEFAULT 'general',
			status TEXT NOT NULL DEFAULT 'published',
			custom_data_json TEXT NULL,
			story_number INTEGER NOT NULL DEFAULT 1,
			story_type TEXT NOT NULL DEFAULT '',
			subject_role TEXT NOT NULL DEFAULT '',
			story_title TEXT NOT NULL DEFAULT '',
			direct_quote TEXT NULL,
			multiplication_depth INTEGER NOT NULL DEFAULT 0,
			structured_beats_json TEXT NULL,
			caption_text TEXT NULL,
			checklist_json TEXT NULL,
			local_folder_path TEXT NULL,
			drive_folder_id TEXT NULL,
			drive_folder_url TEXT NULL,
			backup_status TEXT NOT NULL DEFAULT 'pending',
			backup_error TEXT NULL,
			consent_status TEXT NOT NULL DEFAULT 'yes',
			consent_notes TEXT NULL,
			safeguarding_confirmed INTEGER NOT NULL DEFAULT 0,
			safeguarding_confirmed_at TEXT NULL,
			created_by_email TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		)"
	);
	// Secondary indexes created after bulk seed via create_sqlite_secondary_indexes().

	$pdo->exec(
		"CREATE TABLE {$p}eemts_rollup_monthly (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			`year_month` TEXT NOT NULL,
			nation_id INTEGER NOT NULL DEFAULT 0,
			zone_id INTEGER NOT NULL DEFAULT 0,
			program_id INTEGER NOT NULL DEFAULT 0,
			ws_total INTEGER NOT NULL DEFAULT 0,
			ws_completed INTEGER NOT NULL DEFAULT 0,
			ws_cancelled INTEGER NOT NULL DEFAULT 0,
			ws_churches INTEGER NOT NULL DEFAULT 0,
			ws_participants INTEGER NOT NULL DEFAULT 0,
			ws_tb_used INTEGER NOT NULL DEFAULT 0,
			ws_ab_used INTEGER NOT NULL DEFAULT 0,
			impl_total INTEGER NOT NULL DEFAULT 0,
			impl_ongoing INTEGER NOT NULL DEFAULT 0,
			impl_graduated INTEGER NOT NULL DEFAULT 0,
			impl_halted INTEGER NOT NULL DEFAULT 0,
			impl_enrolled INTEGER NOT NULL DEFAULT 0,
			impl_graduated_pax INTEGER NOT NULL DEFAULT 0,
			impl_materials_issued INTEGER NOT NULL DEFAULT 0,
			impl_materials_used INTEGER NOT NULL DEFAULT 0,
			stories_total INTEGER NOT NULL DEFAULT 0,
			standalone_stories INTEGER NOT NULL DEFAULT 0,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		)"
	);
	$pdo->exec( "CREATE UNIQUE INDEX idx_uniq_bucket ON {$p}eemts_rollup_monthly (`year_month`, nation_id, zone_id, program_id)" );
	$pdo->exec( "CREATE INDEX idx_ym_nat ON {$p}eemts_rollup_monthly (`year_month`, nation_id)" );
	$pdo->exec( "CREATE INDEX idx_nat_prog ON {$p}eemts_rollup_monthly (nation_id, program_id, `year_month`)" );
	$pdo->exec( "CREATE INDEX idx_ym_prog ON {$p}eemts_rollup_monthly (`year_month`, program_id)" );
}

/**
 * Creates composite & secondary indexes on SQLite after bulk seeding for fast bottom-up B-tree builds.
 */
function create_sqlite_secondary_indexes( PDO $pdo, string $p ): void {
	$pdo->exec( "CREATE INDEX idx_cursor_nat_date ON {$p}eemts_workshops (nation_id, start_date, id)" );
	$pdo->exec( "CREATE INDEX {$p}ws_program_id ON {$p}eemts_workshops (program_id)" );
	$pdo->exec( "CREATE INDEX {$p}ws_nation_id ON {$p}eemts_workshops (nation_id)" );
	$pdo->exec( "CREATE INDEX {$p}ws_status ON {$p}eemts_workshops (status)" );
	$pdo->exec( "CREATE INDEX {$p}ws_church_id ON {$p}eemts_workshops (church_id)" );
	$pdo->exec( "CREATE INDEX {$p}ws_idx_nat_prog_status ON {$p}eemts_workshops (nation_id, program_id, status)" );
	$pdo->exec( "CREATE INDEX {$p}ws_idx_nat_start ON {$p}eemts_workshops (nation_id, start_date)" );
	$pdo->exec( "CREATE INDEX {$p}ws_idx_prog_start ON {$p}eemts_workshops (program_id, start_date)" );
	$pdo->exec( "CREATE INDEX {$p}ws_idx_updated ON {$p}eemts_workshops (updated_at)" );

	$pdo->exec( "CREATE INDEX im_idx_cursor_nat_date ON {$p}eemts_implementations (nation_id, start_date, id)" );
	$pdo->exec( "CREATE INDEX {$p}im_program_id ON {$p}eemts_implementations (program_id)" );
	$pdo->exec( "CREATE INDEX {$p}im_nation_id ON {$p}eemts_implementations (nation_id)" );
	$pdo->exec( "CREATE INDEX {$p}im_status ON {$p}eemts_implementations (status)" );
	$pdo->exec( "CREATE INDEX {$p}im_church_id ON {$p}eemts_implementations (church_id)" );
	$pdo->exec( "CREATE INDEX {$p}im_idx_nat_prog_status ON {$p}eemts_implementations (nation_id, program_id, status)" );
	$pdo->exec( "CREATE INDEX {$p}im_idx_nat_start ON {$p}eemts_implementations (nation_id, start_date)" );
	$pdo->exec( "CREATE INDEX {$p}im_idx_prog_start ON {$p}eemts_implementations (program_id, start_date)" );
	$pdo->exec( "CREATE INDEX {$p}im_idx_updated ON {$p}eemts_implementations (updated_at)" );

	$pdo->exec( "CREATE INDEX idx_cursor_nat_created ON {$p}eemts_stories (nation_id, created_at, id)" );
	$pdo->exec( "CREATE INDEX {$p}st_record_lookup ON {$p}eemts_stories (record_type, record_code)" );
	$pdo->exec( "CREATE INDEX {$p}st_record_code ON {$p}eemts_stories (record_code)" );
	$pdo->exec( "CREATE INDEX {$p}st_story_type ON {$p}eemts_stories (story_type)" );
	$pdo->exec( "CREATE INDEX {$p}st_backup_status ON {$p}eemts_stories (backup_status)" );
	$pdo->exec( "CREATE INDEX {$p}st_idx_prog_created ON {$p}eemts_stories (program_id, created_at)" );
	$pdo->exec( "CREATE INDEX {$p}st_idx_nation_created ON {$p}eemts_stories (nation_id, created_at)" );
	$pdo->exec( "CREATE INDEX {$p}st_idx_type_nation_status ON {$p}eemts_stories (record_type, nation_id, status)" );
}

/**
 * Seeds nations, programs, workshops (40%), implementations (40%), stories (20%), and
 * pre-aggregated monthly rollup buckets in fast multi-row transactions.
 *
 * @return array{
 *   workshops: int,
 *   implementations: int,
 *   stories: int,
 *   rollups: int,
 *   seedSeconds: float
 * }
 */
function seed_dataset( PDO $pdo, string $driver, string $p, int $total_rows ): array {
	$t0 = hrtime( true );

	$nations = [
		[ 'Kenya', 'KEN' ],
		[ 'Uganda', 'UGA' ],
		[ 'Tanzania', 'TZA' ],
		[ 'Nigeria', 'NGA' ],
		[ 'Ghana', 'GHA' ],
		[ 'South Africa', 'ZAF' ],
		[ 'Ethiopia', 'ETH' ],
		[ 'Rwanda', 'RWA' ],
		[ 'Zambia', 'ZMB' ],
		[ 'Malawi', 'MWI' ],
		[ 'Brazil', 'BRA' ],
		[ 'India', 'IND' ],
		[ 'Philippines', 'PHL' ],
		[ 'Indonesia', 'IDN' ],
		[ 'Mexico', 'MEX' ],
		[ 'Colombia', 'COL' ],
		[ 'Romania', 'ROU' ],
		[ 'Ukraine', 'UKR' ],
		[ 'Egypt', 'EGY' ],
		[ 'Nepal', 'NPL' ],
	];
	$programs = [
		[ 'EE', 'Everyday Evangelism', 'adult' ],
		[ 'HFK', 'Hope for Kids', 'children' ],
		[ 'YEE', 'Youth EE', 'youth' ],
		[ 'SYF', 'Share Your Faith', 'adult' ],
	];

	$pdo->beginTransaction();
	$st_nat = $pdo->prepare( "INSERT INTO {$p}eemts_nations (continent_id, region_id, name, iso_code, is_setup_complete, is_active) VALUES (?, ?, ?, ?, 1, 1)" );
	foreach ( $nations as $idx => $nat ) {
		$st_nat->execute( [ ( $idx % 5 ) + 1, ( $idx % 5 ) + 1, $nat[0], $nat[1] ] );
	}
	$st_prg = $pdo->prepare( "INSERT INTO {$p}eemts_programs (code_prefix, name, category, is_active) VALUES (?, ?, ?, 1)" );
	foreach ( $programs as $prg ) {
		$st_prg->execute( [ $prg[0], $prg[1], $prg[2] ] );
	}
	$pdo->commit();

	$ws_target = (int) round( $total_rows * 0.40 );
	$im_target = (int) round( $total_rows * 0.40 );
	$st_target = max( 0, $total_rows - $ws_target - $im_target );

	// Pre-compute 60 months of date strings (2021-01 .. 2025-12) for fast O(1) lookup.
	$dates = [];
	$yms   = [];
	for ( $y = START_YEAR; $y < START_YEAR + YEAR_SPAN; $y++ ) {
		for ( $m = 1; $m <= 12; $m++ ) {
			$ym = sprintf( '%04d-%02d', $y, $m );
			for ( $d = 1; $d <= 28; $d++ ) {
				$dates[] = sprintf( '%s-%02d', $ym, $d );
				$yms[]   = $ym;
			}
		}
	}
	$date_count = count( $dates ); // 1,680 deterministic dates across 5 years

	$ws_statuses = [ 'Completed', 'Completed', 'Completed', 'Scheduled', 'Cancelled' ];
	$im_statuses = [ 'Graduated', 'Graduated', 'Currently Ongoing', 'Scheduled', 'Halted' ];
	$st_types    = [ 'Decision for Christ', 'Multiplication', 'Church Planting', 'Leader Testimony' ];

	/** @var array<string, array<int, int>> $rollups */
	$rollups = [];
	$ensure_bucket = static function ( string $ym, int $nid, int $zid, int $pid ) use ( &$rollups ): string {
		$key = "{$ym}|{$nid}|{$zid}|{$pid}";
		if ( ! isset( $rollups[ $key ] ) ) {
			$rollups[ $key ] = [ 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 ];
		}
		return $key;
	};

	// 1. Batch-seed Workshops
	$ws_prefix_sql = "INSERT INTO {$p}eemts_workshops (code, program_id, nation_id, zone_id, church_id, start_date, end_date, host, location, churches, participants_count, status, tb_used, ab_used, ab_impl, custom_data_json, created_by_email, created_at, updated_at) VALUES ";
	$values = [];
	$pdo->beginTransaction();
	for ( $i = 1; $i <= $ws_target; $i++ ) {
		$nid  = ( $i % NATION_COUNT ) + 1;
		$pid  = ( (int) ( $i / NATION_COUNT ) % PROGRAM_COUNT ) + 1;
		$zid  = ( (int) ( $i / ( NATION_COUNT * PROGRAM_COUNT ) ) % ZONE_COUNT ) + 1;
		$didx = ( $i * 7 + $nid * 13 ) % $date_count;
		$sdate = $dates[ $didx ];
		$ym    = $yms[ $didx ];
		$st    = $ws_statuses[ $i % 5 ];
		$churches = 'Completed' === $st ? ( ( $i % 8 ) + 2 ) : 0;
		$pax      = 'Completed' === $st ? ( ( $i % 45 ) + 15 ) : 0;
		$tb       = 2 + ( $i % 4 );
		$ab       = $pax;
		$chid     = ( $i % 500 ) + 1;
		$ts       = "{$sdate} 10:00:00";

		$values[] = "('WS-{$i}',{$pid},{$nid},{$zid},{$chid},'{$sdate}','{$sdate}','Host {$chid}','City {$nid}',{$churches},{$pax},'{$st}',{$tb},{$ab},{$pax},'{\"custom_fields\":{}}','bench@eemts.test','{$ts}','{$ts}')";

		$bk = $ensure_bucket( $ym, $nid, $zid, $pid );
		$rollups[ $bk ][0]++;
		if ( 'Completed' === $st ) {
			$rollups[ $bk ][1]++;
			$rollups[ $bk ][3] += $churches;
			$rollups[ $bk ][4] += $pax;
		} elseif ( 'Cancelled' === $st ) {
			$rollups[ $bk ][2]++;
		}
		$rollups[ $bk ][5] += $tb;
		$rollups[ $bk ][6] += $ab;

		if ( 0 === $i % BATCH_SIZE ) {
			$pdo->exec( $ws_prefix_sql . implode( ',', $values ) );
			$values = [];
			if ( 0 === $i % 25000 ) {
				$pdo->commit();
				$pdo->beginTransaction();
			}
		}
	}
	if ( ! empty( $values ) ) {
		$pdo->exec( $ws_prefix_sql . implode( ',', $values ) );
		$values = [];
	}
	$pdo->commit();

	// 2. Batch-seed Implementations
	$im_prefix_sql = "INSERT INTO {$p}eemts_implementations (code, program_id, nation_id, zone_id, church_id, source_workshop_code, church, location, status, start_date, grad_date, target_participants, enrolled_participants, grad_participants, materials_issued, materials_used, custom_data_json, created_by_email, created_at, updated_at) VALUES ";
	$pdo->beginTransaction();
	for ( $i = 1; $i <= $im_target; $i++ ) {
		$nid   = ( $i % NATION_COUNT ) + 1;
		$pid   = ( (int) ( $i / NATION_COUNT ) % PROGRAM_COUNT ) + 1;
		$zid   = ( (int) ( $i / ( NATION_COUNT * PROGRAM_COUNT ) ) % ZONE_COUNT ) + 1;
		$didx  = ( $i * 11 + $nid * 17 ) % $date_count;
		$sdate = $dates[ $didx ];
		$ym    = $yms[ $didx ];
		$st    = $im_statuses[ $i % 5 ];
		$enr   = 12 + ( $i % 30 );
		$grad  = 'Graduated' === $st ? (int) max( 1, $enr - ( $i % 5 ) ) : 0;
		$iss   = $enr + 2;
		$used  = $enr;
		$chid  = ( $i % 500 ) + 1;
		$ws_ref = ( ( $i - 1 ) % max( 1, $ws_target ) ) + 1;
		$ts    = "{$sdate} 12:00:00";

		$values[] = "('IM-{$i}',{$pid},{$nid},{$zid},{$chid},'WS-{$ws_ref}','Church {$chid}','City {$nid}','{$st}','{$sdate}','{$sdate}',{$enr},{$enr},{$grad},{$iss},{$used},'{\"custom_fields\":{}}','bench@eemts.test','{$ts}','{$ts}')";

		$bk = $ensure_bucket( $ym, $nid, $zid, $pid );
		$rollups[ $bk ][7]++;
		if ( 'Currently Ongoing' === $st ) {
			$rollups[ $bk ][8]++;
		} elseif ( 'Graduated' === $st ) {
			$rollups[ $bk ][9]++;
			$rollups[ $bk ][12] += $grad;
		} elseif ( 'Halted' === $st ) {
			$rollups[ $bk ][10]++;
		}
		$rollups[ $bk ][11] += $enr;
		$rollups[ $bk ][13] += $iss;
		$rollups[ $bk ][14] += $used;

		if ( 0 === $i % BATCH_SIZE ) {
			$pdo->exec( $im_prefix_sql . implode( ',', $values ) );
			$values = [];
			if ( 0 === $i % 25000 ) {
				$pdo->commit();
				$pdo->beginTransaction();
			}
		}
	}
	if ( ! empty( $values ) ) {
		$pdo->exec( $im_prefix_sql . implode( ',', $values ) );
		$values = [];
	}
	$pdo->commit();

	// 3. Batch-seed Stories
	$st_prefix_sql = "INSERT INTO {$p}eemts_stories (record_type, record_code, program_id, nation_id, zone_id, church_id, story_date, location_label, story_category, status, story_number, story_type, subject_role, story_title, direct_quote, multiplication_depth, backup_status, consent_status, safeguarding_confirmed, created_by_email, created_at, updated_at) VALUES ";
	$pdo->beginTransaction();
	for ( $i = 1; $i <= $st_target; $i++ ) {
		$nid    = ( $i % NATION_COUNT ) + 1;
		$pid    = ( (int) ( $i / NATION_COUNT ) % PROGRAM_COUNT ) + 1;
		$zid    = ( (int) ( $i / ( NATION_COUNT * PROGRAM_COUNT ) ) % ZONE_COUNT ) + 1;
		$didx   = ( $i * 19 + $nid * 23 ) % $date_count;
		$sdate  = $dates[ $didx ];
		$ym     = $yms[ $didx ];
		$rtype  = 0 === $i % 5 ? 'standalone' : ( 0 === $i % 2 ? 'workshop' : 'implementation' );
		$rcode  = 'standalone' === $rtype ? "ST-{$i}" : ( 'workshop' === $rtype ? 'WS-' . ( ( ( $i - 1 ) % max( 1, $ws_target ) ) + 1 ) : 'IM-' . ( ( ( $i - 1 ) % max( 1, $im_target ) ) + 1 ) );
		$stype  = $st_types[ $i % 4 ];
		$chid   = ( $i % 500 ) + 1;
		$sec    = $i % 60;
		$min    = (int) ( $i / 60 ) % 60;
		$ts     = sprintf( '%s 14:%02d:%02d', $sdate, $min, $sec );

		$values[] = "('{$rtype}','{$rcode}',{$pid},{$nid},{$zid},{$chid},'{$sdate}','City {$nid}','general','published',1,'{$stype}','Participant','Story {$i}','Equipped to share faith.',1,'synced','yes',1,'bench@eemts.test','{$ts}','{$ts}')";

		$bk = $ensure_bucket( $ym, $nid, $zid, $pid );
		$rollups[ $bk ][15]++;
		if ( 'standalone' === $rtype ) {
			$rollups[ $bk ][16]++;
		}

		if ( 0 === $i % BATCH_SIZE ) {
			$pdo->exec( $st_prefix_sql . implode( ',', $values ) );
			$values = [];
			if ( 0 === $i % 25000 ) {
				$pdo->commit();
				$pdo->beginTransaction();
			}
		}
	}
	if ( ! empty( $values ) ) {
		$pdo->exec( $st_prefix_sql . implode( ',', $values ) );
		$values = [];
	}
	$pdo->commit();

	// 4. Batch-seed Pre-Aggregated Rollup Buckets
	$rm_prefix_sql = "INSERT INTO {$p}eemts_rollup_monthly (`year_month`, nation_id, zone_id, program_id, ws_total, ws_completed, ws_cancelled, ws_churches, ws_participants, ws_tb_used, ws_ab_used, impl_total, impl_ongoing, impl_graduated, impl_halted, impl_enrolled, impl_graduated_pax, impl_materials_issued, impl_materials_used, stories_total, standalone_stories, updated_at) VALUES ";
	$rollup_count = 0;
	$pdo->beginTransaction();
	foreach ( $rollups as $key => $c ) {
		[ $ym, $nid, $zid, $pid ] = explode( '|', $key );
		$values[] = "('{$ym}',{$nid},{$zid},{$pid},{$c[0]},{$c[1]},{$c[2]},{$c[3]},{$c[4]},{$c[5]},{$c[6]},{$c[7]},{$c[8]},{$c[9]},{$c[10]},{$c[11]},{$c[12]},{$c[13]},{$c[14]},{$c[15]},{$c[16]},'2025-12-31 23:59:59')";
		$rollup_count++;
		if ( 0 === $rollup_count % BATCH_SIZE ) {
			$pdo->exec( $rm_prefix_sql . implode( ',', $values ) );
			$values = [];
		}
	}
	if ( ! empty( $values ) ) {
		$pdo->exec( $rm_prefix_sql . implode( ',', $values ) );
		$values = [];
	}
	$pdo->commit();

	// Build secondary indexes & update optimizer statistics so planner selects composite indexes cleanly.
	if ( 'sqlite' === $driver ) {
		create_sqlite_secondary_indexes( $pdo, $p );
		$pdo->exec( 'ANALYZE' );
	} else {
		$pdo->exec( "ANALYZE TABLE {$p}eemts_nations, {$p}eemts_programs, {$p}eemts_workshops, {$p}eemts_implementations, {$p}eemts_stories, {$p}eemts_rollup_monthly" );
	}

	$elapsed = ( hrtime( true ) - $t0 ) / 1_000_000_000.0;
	return [
		'workshops'       => $ws_target,
		'implementations' => $im_target,
		'stories'         => $st_target,
		'rollups'         => $rollup_count,
		'seedSeconds'     => $elapsed,
	];
}

/**
 * Resolves exact midpoint keyset cursor coordinates for each nation using O(1) indexed lookup.
 *
 * @return array<int, array{wsDate: string, wsId: int, imDate: string, imId: int, stCreated: string, stId: int}>
 */
function resolve_midpoint_cursors( PDO $pdo, string $p ): array {
	$cursors = [];
	$st_ws = $pdo->prepare(
		"SELECT start_date, id FROM {$p}eemts_workshops
		 WHERE nation_id = ? AND start_date <= '2023-07-01'
		 ORDER BY start_date DESC, id DESC LIMIT 1"
	);
	$st_im = $pdo->prepare(
		"SELECT start_date, id FROM {$p}eemts_implementations
		 WHERE nation_id = ? AND start_date <= '2023-07-01'
		 ORDER BY start_date DESC, id DESC LIMIT 1"
	);
	$st_st = $pdo->prepare(
		"SELECT created_at, id FROM {$p}eemts_stories
		 WHERE nation_id = ? AND created_at <= '2023-07-01 23:59:59'
		 ORDER BY created_at DESC, id DESC LIMIT 1"
	);

	for ( $nid = 1; $nid <= NATION_COUNT; $nid++ ) {
		$st_ws->execute( [ $nid ] );
		$ws_row = $st_ws->fetch() ?: [ 'start_date' => '2023-07-01', 'id' => 1 ];

		$st_im->execute( [ $nid ] );
		$im_row = $st_im->fetch() ?: [ 'start_date' => '2023-07-01', 'id' => 1 ];

		$st_st->execute( [ $nid ] );
		$st_row = $st_st->fetch() ?: [ 'created_at' => '2023-07-01 00:00:00', 'id' => 1 ];

		$cursors[ $nid ] = [
			'wsDate'    => (string) $ws_row['start_date'],
			'wsId'      => (int) $ws_row['id'],
			'imDate'    => (string) $im_row['start_date'],
			'imId'      => (int) $im_row['id'],
			'stCreated' => (string) $st_row['created_at'],
			'stId'      => (int) $st_row['id'],
		];
	}
	return $cursors;
}

/**
 * Builds canonical v2 SQL queries matching ScaleReadController.php & RollupEngine.php.
 *
 * @param array<int, array{wsDate: string, wsId: int, imDate: string, imId: int, stCreated: string, stId: int}> $cursors
 * @return list<array{
 *   name: string,
 *   sql: string,
 *   paramsFn: callable(int): list<int|string>
 * }>
 */
function build_v2_queries( string $p, array $cursors ): array {
	return [
		[
			'name'     => 'v2/workshops page 1',
			'sql'      => "SELECT r.id, r.code, r.program_id, r.nation_id, r.zone_id, r.church_id,
			                      r.start_date, r.end_date, r.host, r.location, r.churches,
			                      r.participants_count, r.status, n.name AS nation_name, pr.name AS program_name
			               FROM {$p}eemts_workshops r
			               INNER JOIN {$p}eemts_nations n ON r.nation_id = n.id
			               LEFT JOIN {$p}eemts_programs pr ON r.program_id = pr.id
			               WHERE r.nation_id IN (?)
			               ORDER BY r.start_date DESC, r.id DESC
			               LIMIT 50",
			'paramsFn' => static fn ( int $iter ): array => [ ( $iter % NATION_COUNT ) + 1 ],
		],
		[
			'name'     => 'v2/workshops deep cursor',
			'sql'      => "SELECT r.id, r.code, r.program_id, r.nation_id, r.zone_id, r.church_id,
			                      r.start_date, r.end_date, r.host, r.location, r.churches,
			                      r.participants_count, r.status, n.name AS nation_name, pr.name AS program_name
			               FROM {$p}eemts_workshops r
			               INNER JOIN {$p}eemts_nations n ON r.nation_id = n.id
			               LEFT JOIN {$p}eemts_programs pr ON r.program_id = pr.id
			               WHERE r.nation_id IN (?)
			                 AND r.start_date <= ?
			                 AND (r.start_date < ? OR (r.start_date = ? AND r.id < ?))
			               ORDER BY r.start_date DESC, r.id DESC
			               LIMIT 50",
			'paramsFn' => static function ( int $iter ) use ( $cursors ): array {
				$nid = ( $iter % NATION_COUNT ) + 1;
				$c   = $cursors[ $nid ];
				return [ $nid, $c['wsDate'], $c['wsDate'], $c['wsDate'], $c['wsId'] ];
			},
		],
		[
			'name'     => 'v2/workshops nation+year filter',
			'sql'      => "SELECT r.id, r.code, r.program_id, r.nation_id, r.zone_id, r.church_id,
			                      r.start_date, r.end_date, r.host, r.location, r.churches,
			                      r.participants_count, r.status, n.name AS nation_name, pr.name AS program_name
			               FROM {$p}eemts_workshops r
			               INNER JOIN {$p}eemts_nations n ON r.nation_id = n.id
			               LEFT JOIN {$p}eemts_programs pr ON r.program_id = pr.id
			               WHERE r.nation_id IN (?)
			                 AND r.start_date BETWEEN ? AND ?
			               ORDER BY r.start_date DESC, r.id DESC
			               LIMIT 50",
			'paramsFn' => static function ( int $iter ): array {
				$nid  = ( $iter % NATION_COUNT ) + 1;
				$year = START_YEAR + ( $iter % YEAR_SPAN );
				return [ $nid, "{$year}-01-01", "{$year}-12-31" ];
			},
		],
		[
			'name'     => 'v2/implementations deep cursor',
			'sql'      => "SELECT r.id, r.code, r.program_id, r.nation_id, r.zone_id, r.church_id,
			                      r.start_date, r.grad_date, r.church, r.location, r.enrolled_participants,
			                      r.grad_participants, r.status, n.name AS nation_name, pr.name AS program_name
			               FROM {$p}eemts_implementations r
			               INNER JOIN {$p}eemts_nations n ON r.nation_id = n.id
			               LEFT JOIN {$p}eemts_programs pr ON r.program_id = pr.id
			               WHERE r.nation_id IN (?)
			                 AND r.start_date <= ?
			                 AND (r.start_date < ? OR (r.start_date = ? AND r.id < ?))
			               ORDER BY r.start_date DESC, r.id DESC
			               LIMIT 50",
			'paramsFn' => static function ( int $iter ) use ( $cursors ): array {
				$nid = ( $iter % NATION_COUNT ) + 1;
				$c   = $cursors[ $nid ];
				return [ $nid, $c['imDate'], $c['imDate'], $c['imDate'], $c['imId'] ];
			},
		],
		[
			'name'     => 'v2/stories deep cursor',
			'sql'      => "SELECT s.id, s.record_type, s.record_code, s.program_id, s.nation_id, s.story_title,
			                      s.story_type, s.story_category, s.story_date, s.location_label, s.status,
			                      s.created_at, n.name AS nation_name
			               FROM {$p}eemts_stories s
			               INNER JOIN {$p}eemts_nations n ON s.nation_id = n.id
			               WHERE s.nation_id IN (?)
			                 AND (s.status = 'published' OR s.status = '' OR (s.status = 'draft' AND LOWER(s.created_by_email) = ?))
			                 AND s.created_at <= ?
			                 AND (s.created_at < ? OR (s.created_at = ? AND s.id < ?))
			               ORDER BY s.created_at DESC, s.id DESC
			               LIMIT 50",
			'paramsFn' => static function ( int $iter ) use ( $cursors ): array {
				$nid = ( $iter % NATION_COUNT ) + 1;
				$c   = $cursors[ $nid ];
				return [ $nid, 'bench@eemts.test', $c['stCreated'], $c['stCreated'], $c['stCreated'], $c['stId'] ];
			},
		],
		[
			'name'     => 'v2/rollups/summary (multi-nation+year)',
			'sql'      => "SELECT `year_month`, nation_id, program_id,
			                      SUM(ws_total) AS ws_total, SUM(ws_completed) AS ws_completed, SUM(ws_cancelled) AS ws_cancelled,
			                      SUM(ws_churches) AS ws_churches, SUM(ws_participants) AS ws_participants,
			                      SUM(ws_tb_used) AS ws_tb_used, SUM(ws_ab_used) AS ws_ab_used,
			                      SUM(impl_total) AS impl_total, SUM(impl_ongoing) AS impl_ongoing, SUM(impl_graduated) AS impl_graduated,
			                      SUM(impl_halted) AS impl_halted, SUM(impl_enrolled) AS impl_enrolled, SUM(impl_graduated_pax) AS impl_graduated_pax,
			                      SUM(stories_total) AS stories_total, SUM(standalone_stories) AS standalone_stories
			               FROM {$p}eemts_rollup_monthly
			               WHERE nation_id IN (?, ?, ?)
			                 AND `year_month` BETWEEN ? AND ?
			               GROUP BY `year_month`, nation_id, program_id
			               ORDER BY `year_month` ASC",
			'paramsFn' => static function ( int $iter ): array {
				$n1   = ( $iter % NATION_COUNT ) + 1;
				$n2   = ( ( $iter + 1 ) % NATION_COUNT ) + 1;
				$n3   = ( ( $iter + 2 ) % NATION_COUNT ) + 1;
				$year = START_YEAR + ( $iter % YEAR_SPAN );
				return [ $n1, $n2, $n3, "{$year}-01", "{$year}-12" ];
			},
		],
	];
}

/**
 * Runs EXPLAIN / EXPLAIN QUERY PLAN on every canonical v2 query and asserts zero full table scans.
 *
 * @param list<array{name: string, sql: string, paramsFn: callable(int): list<int|string>}> $queries
 */
function verify_explain_plans( PDO $pdo, string $driver, array $queries ): bool {
	fwrite( STDOUT, "\n--- EXPLAIN Plan Verification (Zero Full Table Scans) ---\n" );
	$all_ok = true;

	foreach ( $queries as $q ) {
		$prefix = 'sqlite' === $driver ? 'EXPLAIN QUERY PLAN ' : 'EXPLAIN ';
		$stmt   = $pdo->prepare( $prefix . $q['sql'] );
		$stmt->execute( ( $q['paramsFn'] )( 0 ) );
		$plan_rows = $stmt->fetchAll();

		$scan_fail = false;
		fwrite( STDOUT, "[EXPLAIN] {$q['name']}\n" );
		foreach ( $plan_rows as $row ) {
			if ( 'sqlite' === $driver ) {
				$detail = (string) ( $row['detail'] ?? '' );
				fwrite( STDOUT, "  - {$detail}\n" );
				// Fail if SQLite performs a table SCAN without USING [COVERING] INDEX.
				if ( preg_match( '/\bSCAN\b/i', $detail ) && ! preg_match( '/\bUSING\s+(?:COVERING\s+)?INDEX\b/i', $detail ) ) {
					$scan_fail = true;
				}
			} else {
				$table = (string) ( $row['table'] ?? '' );
				$type  = (string) ( $row['type'] ?? '' );
				$key   = (string) ( $row['key'] ?? '(none)' );
				$rows  = (string) ( $row['rows'] ?? '?' );
				$extra = (string) ( $row['Extra'] ?? '' );
				fwrite( STDOUT, "  - table={$table} type={$type} key={$key} rows={$rows} extra={$extra}\n" );
				if ( 'all' === strtolower( $type ) ) {
					$scan_fail = true;
				}
			}
		}

		if ( empty( $plan_rows ) ) {
			$scan_fail = true;
			fwrite( STDOUT, "  - ERROR: empty EXPLAIN output\n" );
		}

		if ( $scan_fail ) {
			fwrite( STDOUT, "  => FAIL: Full table scan detected!\n" );
			$all_ok = false;
		} else {
			fwrite( STDOUT, "  => PASS: Indexed access verified.\n" );
		}
	}

	return $all_ok;
}

/**
 * Computes exact nearest-rank percentile on a sorted list of float latencies.
 *
 * @param list<float> $sorted
 */
function percentile( array $sorted, float $pct ): float {
	$n = count( $sorted );
	if ( 0 === $n ) {
		return 0.0;
	}
	$idx = (int) ceil( ( $pct / 100.0 ) * $n ) - 1;
	$idx = max( 0, min( $n - 1, $idx ) );
	return $sorted[ $idx ];
}

/**
 * Executes timed iterations per benchmark query and asserts P95 <= $max_p95_ms.
 *
 * @param list<array{name: string, sql: string, paramsFn: callable(int): list<int|string>}> $queries
 */
function run_latency_benchmarks( PDO $pdo, array $queries, int $iterations, float $max_p95_ms ): bool {
	fwrite( STDOUT, "\n--- Latency Benchmark ({$iterations} timed iterations/query, P95 ceiling: " . number_format( $max_p95_ms, 1 ) . " ms) ---\n" );
	$header = sprintf(
		"%-38s | %5s | %5s | %8s | %8s | %8s | %8s | %s\n",
		'Query',
		'Rows',
		'Iters',
		'P50(ms)',
		'P95(ms)',
		'P99(ms)',
		'Max(ms)',
		'Status'
	);
	fwrite( STDOUT, $header );
	fwrite( STDOUT, str_repeat( '-', strlen( $header ) - 1 ) . "\n" );

	$all_ok = true;
	foreach ( $queries as $q ) {
		$stmt = $pdo->prepare( $q['sql'] );

		// Warmup once before timing loop so statement/page metadata is initialized.
		$stmt->execute( ( $q['paramsFn'] )( 0 ) );
		$stmt->fetchAll();

		$latencies = [];
		$last_rows = 0;
		for ( $i = 0; $i < $iterations; $i++ ) {
			$params = ( $q['paramsFn'] )( $i );
			$t0     = hrtime( true );
			$stmt->execute( $params );
			$rows   = $stmt->fetchAll();
			$t1     = hrtime( true );

			$latencies[] = ( $t1 - $t0 ) / 1_000_000.0;
			$last_rows   = count( $rows );
		}

		sort( $latencies, SORT_NUMERIC );
		$p50 = percentile( $latencies, 50.0 );
		$p95 = percentile( $latencies, 95.0 );
		$p99 = percentile( $latencies, 99.0 );
		$max = (float) end( $latencies );

		$passed = $p95 <= $max_p95_ms && $last_rows > 0;
		if ( ! $passed ) {
			$all_ok = false;
		}
		$status = $passed ? 'PASS' : ( $last_rows <= 0 ? 'FAIL (0 rows)' : 'FAIL (P95>' . number_format( $max_p95_ms, 0 ) . 'ms)' );

		fwrite(
			STDOUT,
			sprintf(
				"%-38s | %5d | %5d | %8.3f | %8.3f | %8.3f | %8.3f | %s\n",
				$q['name'],
				$last_rows,
				$iterations,
				$p50,
				$p95,
				$p99,
				$max,
				$status
			)
		);
	}

	return $all_ok;
}

$cfg  = parse_cli_options();
$conn = connect_database( $cfg );
$pdo  = $conn['pdo'];
$p    = $cfg['prefix'];

fwrite( STDOUT, "EEMTS Scale Benchmark & EXPLAIN Verifier\n" );
fwrite( STDOUT, "Driver: {$conn['driver']} ({$conn['target']}) | Target rows: " . number_format( $cfg['rows'] ) . ( $cfg['smoke'] ? ' [smoke]' : '' ) . "\n" );

create_schema( $pdo, $conn['driver'], $p );
$seeded = seed_dataset( $pdo, $conn['driver'], $p, $cfg['rows'] );

fwrite(
	STDOUT,
	sprintf(
		"Seeded %s workshops + %s implementations + %s stories + %s rollup buckets in %.2fs\n",
		number_format( $seeded['workshops'] ),
		number_format( $seeded['implementations'] ),
		number_format( $seeded['stories'] ),
		number_format( $seeded['rollups'] ),
		$seeded['seedSeconds']
	)
);

$cursors = resolve_midpoint_cursors( $pdo, $p );
$queries = build_v2_queries( $p, $cursors );

$explain_ok = verify_explain_plans( $pdo, $conn['driver'], $queries );
$bench_ok   = run_latency_benchmarks( $pdo, $queries, $cfg['iterations'], $cfg['maxP95'] );

if ( ! $explain_ok || ! $bench_ok ) {
	fwrite( STDERR, "\nBENCHMARK FAILED (" . ( ! $explain_ok ? 'EXPLAIN scan violation' : 'latency threshold exceeded' ) . ").\n" );
	exit( 1 );
}

fwrite( STDOUT, "\nALL CHECKS PASSED: Zero full table scans and all P95 latencies <= " . number_format( $cfg['maxP95'], 1 ) . " ms.\n" );
exit( 0 );
