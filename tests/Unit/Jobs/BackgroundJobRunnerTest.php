<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Jobs;

use Brain\Monkey\Functions;
use EEMTS\Jobs\BackgroundJobRunner;
use EEMTS\Tests\TestCase;

final class BackgroundJobRunnerTest extends TestCase {

	private string $tempDir = '';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubTransients();
		$this->stubOptions();
		Functions\when( 'wp_mkdir_p' )->alias(
			static fn ( string $dir ): bool => is_dir( $dir ) || @mkdir( $dir, 0777, true )
		);

		$this->tempDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'eemts-job-test-' . bin2hex( random_bytes( 5 ) );
		mkdir( $this->tempDir, 0777, true );
	}

	protected function tearDown(): void {
		if ( '' !== $this->tempDir && ( is_dir( $this->tempDir ) || is_file( $this->tempDir ) ) ) {
			$this->removePath( $this->tempDir );
		}
		parent::tearDown();
	}

	private function removePath( string $path ): void {
		if ( is_file( $path ) || is_link( $path ) ) {
			@unlink( $path );
			return;
		}
		if ( ! is_dir( $path ) ) {
			return;
		}
		$items = new \RecursiveIteratorIterator(
			new \RecursiveDirectoryIterator( $path, \FilesystemIterator::SKIP_DOTS ),
			\RecursiveIteratorIterator::CHILD_FIRST
		);
		foreach ( $items as $item ) {
			if ( $item->isDir() ) {
				@rmdir( $item->getPathname() );
			} else {
				@unlink( $item->getPathname() );
			}
		}
		@rmdir( $path );
	}

	public function test_is_valid_uuid_accepts_only_strict_v4_uuids(): void {
		$generated = BackgroundJobRunner::generate_uuid_v4();
		$this->assertTrue( BackgroundJobRunner::is_valid_uuid( $generated ) );
		$this->assertTrue( BackgroundJobRunner::is_valid_uuid( '550e8400-e29b-41d4-a716-446655440000' ) );
		$this->assertTrue( BackgroundJobRunner::is_valid_uuid( '550E8400-E29B-41D4-A716-446655440000' ) );

		// v1 UUID (version nibble = 1)
		$this->assertFalse( BackgroundJobRunner::is_valid_uuid( '550e8400-e29b-11d4-a716-446655440000' ) );
		// Invalid variant nibble (0 instead of 8/9/a/b)
		$this->assertFalse( BackgroundJobRunner::is_valid_uuid( '550e8400-e29b-41d4-0716-446655440000' ) );
		// Malformed / empty / path traversal attempts
		$this->assertFalse( BackgroundJobRunner::is_valid_uuid( '' ) );
		$this->assertFalse( BackgroundJobRunner::is_valid_uuid( 'not-a-uuid' ) );
		$this->assertFalse( BackgroundJobRunner::is_valid_uuid( '../../../etc/passwd' ) );
		$this->assertFalse( BackgroundJobRunner::is_valid_uuid( '550e8400-e29b-41d4-a716-446655440000/../secret' ) );
		$this->assertFalse( BackgroundJobRunner::is_valid_uuid( '550e8400e29b41d4a716446655440000' ) );
	}

	public function test_ensure_shielded_export_dir_creates_htaccess_and_index_guards(): void {
		$uploadBase = $this->tempDir . DIRECTORY_SEPARATOR . 'uploads';
		mkdir( $uploadBase, 0777, true );
		Functions\when( 'wp_upload_dir' )->justReturn( [ 'basedir' => $uploadBase ] );

		$res = BackgroundJobRunner::ensure_shielded_export_dir();
		$this->assertTrue( $res['ok'] );

		$exportDir = $uploadBase . DIRECTORY_SEPARATOR . 'eemts-exports';
		$this->assertSame( $exportDir, $res['dir'] );
		$this->assertDirectoryExists( $exportDir );

		$htaccess = $exportDir . DIRECTORY_SEPARATOR . '.htaccess';
		$indexPhp = $exportDir . DIRECTORY_SEPARATOR . 'index.php';
		$this->assertFileExists( $htaccess );
		$this->assertFileExists( $indexPhp );

		$htContent = (string) file_get_contents( $htaccess );
		$this->assertStringContainsString( 'Require all denied', $htContent );
		$this->assertStringContainsString( 'Deny from all', $htContent );
		$this->assertStringContainsString( 'Silence is golden', (string) file_get_contents( $indexPhp ) );
	}

	public function test_ensure_shielded_export_dir_handles_unwritable_parent_path_cleanly(): void {
		// Point basedir to a regular file so creating <basedir>/eemts-exports cannot succeed on any OS.
		$blockerFile = $this->tempDir . DIRECTORY_SEPARATOR . 'not-a-directory';
		file_put_contents( $blockerFile, 'blocker' );
		Functions\when( 'wp_upload_dir' )->justReturn( [ 'basedir' => $blockerFile ] );
		Functions\when( 'wp_mkdir_p' )->justReturn( false );

		$res = BackgroundJobRunner::ensure_shielded_export_dir();
		$this->assertFalse( $res['ok'] );
		$this->assertNotEmpty( $res['error'] ?? '' );
	}

	public function test_enqueue_and_process_chunk_for_export_csv_with_keyset_bom_custom_fields_and_formula_safety(): void {
		$uploadBase = $this->tempDir . DIRECTORY_SEPARATOR . 'uploads-export';
		mkdir( $uploadBase, 0777, true );
		Functions\when( 'wp_upload_dir' )->justReturn( [ 'basedir' => $uploadBase ] );

		$scheduled = [];
		Functions\when( 'wp_schedule_single_event' )->alias(
			static function ( int $ts, string $hook, array $args ) use ( &$scheduled ): bool {
				$scheduled[] = [ 'ts' => $ts, 'hook' => $hook, 'args' => $args ];
				return true;
			}
		);

		$this->wpdb->on( 'get_var', '/SELECT COUNT\(r\.id\) FROM wp_eemts_workshops/', 2001 );

		$storedJob = null;
		$this->wpdb->on(
			'insert',
			'/^wp_eemts_background_jobs$/',
			static function ( string $table, array $args ) use ( &$storedJob ): int {
				$storedJob = $args[0];
				return 1;
			}
		);

		$enq = BackgroundJobRunner::enqueue(
			BackgroundJobRunner::JOB_EXPORT_CSV,
			'Leader@Example.org',
			'Kenya',
			[
				'entity'    => 'workshops',
				'nationIds' => [ 1 ],
				'year'      => '2026',
			]
		);

		$this->assertTrue( ! empty( $enq['success'] ) );
		$this->assertIsArray( $storedJob );
		$this->assertSame( 'leader@example.org', $storedJob['created_by_email'] );
		$this->assertSame( 'queued', $storedJob['status'] );
		$this->assertSame( 2001, $storedJob['total_rows'] );
		$this->assertCount( 1, $scheduled );
		$this->assertSame( BackgroundJobRunner::HOOK_NAME, $scheduled[0]['hook'] );

		$jobId = (string) $storedJob['id'];
		$this->assertTrue( BackgroundJobRunner::is_valid_uuid( $jobId ) );

		// Custom fields: one showInExport=1, one showInExport=0.
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_custom_fields/i',
			[
				[
					'id'             => 1,
					'field_key'      => 'partner_org',
					'entity_type'    => 'workshop',
					'label'          => '=Partner Org',
					'field_type'     => 'text',
					'show_in_table'  => 0,
					'show_in_export' => 1,
					'sort_order'     => 10,
					'is_active'      => 1,
				],
				[
					'id'             => 2,
					'field_key'      => 'internal_only',
					'entity_type'    => 'workshop',
					'label'          => 'Internal Secret',
					'field_type'     => 'text',
					'show_in_table'  => 1,
					'show_in_export' => 0,
					'sort_order'     => 20,
					'is_active'      => 1,
				],
			]
		);

		// Simulate atomic SQL claim & chunk state transitions in wp_eemts_background_jobs.
		$this->wpdb->on(
			'query',
			'/UPDATE wp_eemts_background_jobs SET status = \'running\'/i',
			static function () use ( &$storedJob ): int {
				if ( ! is_array( $storedJob ) || ! in_array( $storedJob['status'], [ 'queued', 'running' ], true ) ) {
					return 0;
				}
				$storedJob['status'] = 'running';
				return 1;
			}
		);
		$this->wpdb->on(
			'get_row',
			'/FROM wp_eemts_background_jobs WHERE id =/i',
			static function () use ( &$storedJob ): ?array {
				return $storedJob;
			}
		);
		$this->wpdb->on(
			'query',
			'/UPDATE wp_eemts_background_jobs\s+SET status = \'(queued|done)\'/i',
			static function ( string $sql ) use ( &$storedJob ): int {
				if ( preg_match( "/SET status = '([^']+)', cursor_id = (\d+), processed_rows = (\d+), total_rows = (\d+), artifact_path = '([^']*)'/", $sql, $m ) ) {
					$storedJob['status']         = $m[1];
					$storedJob['cursor_id']      = (int) $m[2];
					$storedJob['processed_rows'] = (int) $m[3];
					$storedJob['total_rows']     = (int) $m[4];
					$storedJob['artifact_path']  = stripslashes( $m[5] );
				}
				return 1;
			}
		);

		// Keyset chunk 1 (2000 rows: id 1..2000), chunk 2 (1 row: id 2001).
		$chunk1Rows = [];
		for ( $i = 1; $i <= BackgroundJobRunner::CHUNK_SIZE; $i++ ) {
			$chunk1Rows[] = [
				'id'                 => $i,
				'code'               => 'KEN-WS-' . $i,
				'program_name'       => 'EE Classic',
				'nation_name'        => 'Kenya',
				'start_date'         => '2026-03-01',
				'end_date'           => '2026-03-03',
				'host'               => 1 === $i ? '=CMD|calc' : 'Grace Church',
				'location'           => 2 === $i ? '+Nairobi' : 'Nairobi',
				'churches'           => 3,
				'participants_count' => 25,
				'language'           => 'English (US)',
				'status'             => 'Completed',
				'tb_used'            => 10,
				'ab_used'            => 10,
				'ab_impl'            => 5,
				'custom_data_json'   => 1 === $i ? '{"custom_fields":{"partner_org":"@evilFormula","internal_only":"should_not_appear"}}' : '',
			];
		}
		$chunk2Rows = [
			[
				'id'                 => 2001,
				'code'               => 'KEN-WS-2001',
				'program_name'       => 'EE Classic',
				'nation_name'        => 'Kenya',
				'start_date'         => '2026-04-01',
				'end_date'           => '2026-04-02',
				'host'               => '-456 Host',
				'location'           => "\tTabTown",
				'churches'           => 1,
				'participants_count' => 12,
				'language'           => 'Swahili',
				'status'             => 'Scheduled',
				'tb_used'            => 2,
				'ab_used'            => 2,
				'ab_impl'            => 0,
				'custom_data_json'   => '{"custom_fields":{"partner_org":"Hope Network"}}',
			],
		];

		$seenCursors = [];
		$this->wpdb->on(
			'get_results',
			'/FROM wp_eemts_workshops r\b/i',
			static function ( string $sql ) use ( &$seenCursors, $chunk1Rows, $chunk2Rows ): array {
				if ( preg_match( '/r\.id > (\d+)/', $sql, $m ) ) {
					$cursor        = (int) $m[1];
					$seenCursors[] = $cursor;
					if ( 0 === $cursor ) {
						return $chunk1Rows;
					}
					if ( BackgroundJobRunner::CHUNK_SIZE === $cursor ) {
						return $chunk2Rows;
					}
				}
				return [];
			}
		);

		$tick1 = BackgroundJobRunner::process_chunk( $jobId );
		$this->assertTrue( $tick1['success'] );
		$this->assertSame( 'queued', $tick1['status'] );
		$this->assertSame( 2000, $tick1['processed'] );
		$this->assertTrue( $tick1['hasMore'] );
		$this->assertCount( 2, $scheduled );

		$tick2 = BackgroundJobRunner::process_chunk( $jobId );
		$this->assertTrue( $tick2['success'] );
		$this->assertSame( 'done', $tick2['status'] );
		$this->assertSame( 2001, $tick2['processed'] );
		$this->assertFalse( $tick2['hasMore'] );
		$this->assertSame( [ 0, 2000 ], $seenCursors );

		$csvPath = BackgroundJobRunner::resolve_download_path( $jobId );
		$this->assertNotNull( $csvPath );
		$rawCsv = (string) file_get_contents( $csvPath );

		// UTF-8 BOM only once at start of file.
		$this->assertStringStartsWith( "\xEF\xBB\xBF", $rawCsv );
		$this->assertSame( 1, substr_count( $rawCsv, "\xEF\xBB\xBF" ) );

		// Exportable custom field header is formula-escaped; non-exportable custom field is omitted.
		$lines = preg_split( "/\r?\n/", substr( $rawCsv, 3 ), -1, PREG_SPLIT_NO_EMPTY ) ?: [];
		$this->assertCount( 2002, $lines ); // 1 header + 2001 data rows
		$this->assertStringContainsString( "'=Partner Org", $lines[0] );
		$this->assertStringNotContainsString( 'Internal Secret', $rawCsv );
		$this->assertStringNotContainsString( 'should_not_appear', $rawCsv );

		// Formula-safe cells in chunk 1 & chunk 2.
		$this->assertStringContainsString( "'=CMD|calc", $lines[1] );
		$this->assertStringContainsString( "'@evilFormula", $lines[1] );
		$this->assertStringContainsString( "'+Nairobi", $lines[2] );
		$this->assertStringContainsString( "'-456 Host", $lines[2001] );
		$this->assertStringContainsString( "'\tTabTown", $lines[2001] );
		$this->assertStringContainsString( 'Hope Network', $lines[2001] );
	}

	public function test_rebuild_rollups_job_processes_targets_in_chunks_across_ticks(): void {
		$targets = [];
		for ( $y = 2020; $y <= 2026; $y++ ) {
			$targets[] = [ 'nation_id' => 1, 'yr' => $y ];
		}
		// 7 targets -> tick 1 processes 5, tick 2 processes 2.
		$this->wpdb->on( 'get_results', '/SELECT DISTINCT nation_id/i', $targets );
		Functions\when( 'wp_schedule_single_event' )->justReturn( true );

		$storedJob = null;
		$this->wpdb->on(
			'insert',
			'/^wp_eemts_background_jobs$/',
			static function ( string $table, array $args ) use ( &$storedJob ): int {
				$storedJob = $args[0];
				return 1;
			}
		);

		$enq = BackgroundJobRunner::enqueue( BackgroundJobRunner::JOB_REBUILD_ROLLUPS, 'admin@example.org', 'Global' );
		$this->assertTrue( ! empty( $enq['success'] ) );
		$this->assertSame( 7, $storedJob['total_rows'] );

		$jobId = (string) $storedJob['id'];
		$this->wpdb->on(
			'query',
			'/UPDATE wp_eemts_background_jobs SET status = \'running\'/i',
			static function () use ( &$storedJob ): int {
				$storedJob['status'] = 'running';
				return 1;
			}
		);
		$this->wpdb->on(
			'get_row',
			'/FROM wp_eemts_background_jobs WHERE id =/i',
			static function () use ( &$storedJob ): ?array {
				return $storedJob;
			}
		);
		$this->wpdb->on(
			'query',
			'/UPDATE wp_eemts_background_jobs\s+SET status = \'(queued|done)\'/i',
			static function ( string $sql ) use ( &$storedJob ): int {
				if ( preg_match( "/SET status = '([^']+)', cursor_id = (\d+), processed_rows = (\d+), total_rows = (\d+)/", $sql, $m ) ) {
					$storedJob['status']         = $m[1];
					$storedJob['cursor_id']      = (int) $m[2];
					$storedJob['processed_rows'] = (int) $m[3];
					$storedJob['total_rows']     = (int) $m[4];
				}
				return 1;
			}
		);

		$rebuiltSlices = [];
		$this->wpdb->on(
			'get_results',
			'/SELECT DISTINCT LEFT\(COALESCE/i',
			static function ( string $sql ) use ( &$rebuiltSlices ): array {
				if ( preg_match( "/BETWEEN '(\d{4})-01-01' AND/", $sql, $m ) ) {
					$rebuiltSlices[] = $m[1];
				}
				return [];
			}
		);

		$tick1 = BackgroundJobRunner::process_chunk( $jobId );
		$this->assertTrue( $tick1['success'] );
		$this->assertSame( 'queued', $tick1['status'] );
		$this->assertSame( 5, $tick1['processed'] );
		$this->assertTrue( $tick1['hasMore'] );

		$tick2 = BackgroundJobRunner::process_chunk( $jobId );
		$this->assertTrue( $tick2['success'] );
		$this->assertSame( 'done', $tick2['status'] );
		$this->assertSame( 7, $tick2['processed'] );
		$this->assertFalse( $tick2['hasMore'] );
		$this->assertNotEmpty( $this->options['eemts_data_version'] ?? '' );
		// 7 nation-years * 3 tables queried inside RollupEngine::rebuild_nation_year().
		$this->assertCount( 21, $rebuiltSlices );
	}

	public function test_atomic_sql_claim_and_transient_lease_block_duplicate_concurrent_ticks(): void {
		$jobId = BackgroundJobRunner::generate_uuid_v4();

		// 1. Transient lease held by another worker blocks immediately without any DB write.
		$this->transients[ 'eemts_job_lock_' . $jobId ] = 1;
		$lockedRes = BackgroundJobRunner::process_chunk( $jobId );
		$this->assertFalse( $lockedRes['success'] );
		$this->assertStringContainsString( 'already being processed', (string) ( $lockedRes['error'] ?? '' ) );
		$this->assertNoDatabaseWrites();

		// 2. Atomic SQL claim returning 0 affected rows (e.g., job already cancelled/done or claimed) blocks processing.
		unset( $this->transients[ 'eemts_job_lock_' . $jobId ] );
		$this->wpdb->on( 'query', '/UPDATE wp_eemts_background_jobs SET status = \'running\'/i', 0 );
		$claimFailed = BackgroundJobRunner::process_chunk( $jobId );
		$this->assertFalse( $claimFailed['success'] );
		$this->assertStringContainsString( 'not runnable', (string) ( $claimFailed['error'] ?? '' ) );
		// Lease must be released in finally block even when claim returns 0.
		$this->assertArrayNotHasKey( 'eemts_job_lock_' . $jobId, $this->transients );
	}

	public function test_cleanup_expired_deletes_expired_rows_and_only_contained_files(): void {
		$uploadBase = $this->tempDir . DIRECTORY_SEPARATOR . 'uploads-cleanup';
		$exportDir  = $uploadBase . DIRECTORY_SEPARATOR . 'eemts-exports';
		mkdir( $exportDir, 0777, true );
		Functions\when( 'wp_upload_dir' )->justReturn( [ 'basedir' => $uploadBase ] );

		$insideFile  = $exportDir . DIRECTORY_SEPARATOR . 'eemts-workshops-expired.csv';
		$outsideFile = $this->tempDir . DIRECTORY_SEPARATOR . 'outside-sensitive.csv';
		file_put_contents( $insideFile, "code\nKEN-WS-1\n" );
		file_put_contents( $outsideFile, "do not delete\n" );

		$this->wpdb->on(
			'get_results',
			'/SELECT id, artifact_path FROM wp_eemts_background_jobs WHERE expires_at </i',
			[
				[ 'id' => BackgroundJobRunner::generate_uuid_v4(), 'artifact_path' => $insideFile ],
				[ 'id' => BackgroundJobRunner::generate_uuid_v4(), 'artifact_path' => $outsideFile ],
			]
		);
		$this->wpdb->on( 'query', '/DELETE FROM wp_eemts_background_jobs WHERE expires_at </i', 2 );

		$deleted = BackgroundJobRunner::cleanup_expired();
		$this->assertSame( 2, $deleted );
		$this->assertFileDoesNotExist( $insideFile );
		$this->assertFileExists( $outsideFile );
	}
}
