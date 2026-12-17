<?php
declare( strict_types=1 );

namespace EEMTS\Jobs;

use EEMTS\Api\Controllers\ScaleReadController;
use EEMTS\Database\RollupEngine;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Chunked asynchronous background job runner (v6.13.0).
 * Supports resumable, formula-safe CSV exports and multi-year monthly rollup rebuilds
 * via Action Scheduler (when active) with automatic WP-Cron fallback.
 */
class BackgroundJobRunner {

	public const HOOK_NAME               = 'eemts_run_background_job';
	public const JOB_EXPORT_CSV          = 'export_csv';
	public const JOB_REBUILD_ROLLUPS     = 'rebuild_rollups';
	public const CHUNK_SIZE              = 2000;
	public const ROLLUP_TARGETS_PER_TICK = 5;
	public const EXPORT_TTL_HOURS        = 24;

	/** @var list<string> */
	public const ALLOWED_EXPORT_ENTITIES = [ 'workshops', 'implementations', 'stories', 'churches' ];

	public static function init(): void {
		if ( function_exists( 'add_action' ) ) {
			add_action(
				self::HOOK_NAME,
				static function ( string $job_id ): void {
					self::process_chunk( $job_id );
				}
			);
		}
	}

	public static function is_valid_uuid( string $uuid ): bool {
		return 1 === preg_match( '/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i', $uuid );
	}

	public static function generate_uuid_v4(): string {
		$bytes    = random_bytes( 16 );
		$bytes[6] = chr( ( ord( $bytes[6] ) & 0x0f ) | 0x40 );
		$bytes[8] = chr( ( ord( $bytes[8] ) & 0x3f ) | 0x80 );
		$hex      = bin2hex( $bytes );
		return sprintf(
			'%s-%s-%s-%s-%s',
			substr( $hex, 0, 8 ),
			substr( $hex, 8, 4 ),
			substr( $hex, 12, 4 ),
			substr( $hex, 16, 4 ),
			substr( $hex, 20, 12 )
		);
	}

	public static function export_dir(): string {
		$basedir = '';
		if ( function_exists( 'wp_upload_dir' ) ) {
			$up = wp_upload_dir();
			if ( is_array( $up ) && ! empty( $up['basedir'] ) ) {
				$basedir = (string) $up['basedir'];
			}
		}
		if ( '' === $basedir ) {
			$basedir = sys_get_temp_dir();
		}
		return rtrim( $basedir, '/\\' ) . DIRECTORY_SEPARATOR . 'eemts-exports';
	}

	/**
	 * Ensures `uploads/eemts-exports/` exists with Apache `.htaccess` + `index.php` guards.
	 *
	 * @return array{ok: bool, dir: string, error?: string}
	 */
	public static function ensure_shielded_export_dir(): array {
		$dir = self::export_dir();
		if ( ! is_dir( $dir ) ) {
			$created = function_exists( 'wp_mkdir_p' ) ? wp_mkdir_p( $dir ) : @mkdir( $dir, 0755, true );
			if ( ! $created && ! is_dir( $dir ) ) {
				return [
					'ok'    => false,
					'dir'   => $dir,
					'error' => 'Unable to create shielded export directory.',
				];
			}
		}
		if ( ! is_writable( $dir ) ) {
			return [
				'ok'    => false,
				'dir'   => $dir,
				'error' => 'Export directory is not writable.',
			];
		}

		$ht_file = $dir . DIRECTORY_SEPARATOR . '.htaccess';
		$rules   = "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nOrder deny,allow\nDeny from all\n</IfModule>\n";
		$cur_ht  = file_exists( $ht_file ) ? (string) @file_get_contents( $ht_file ) : '';
		if ( false === strpos( $cur_ht, 'Require all denied' ) ) {
			if ( false === @file_put_contents( $ht_file, $rules ) ) {
				return [
					'ok'    => false,
					'dir'   => $dir,
					'error' => 'Unable to write export directory .htaccess guard.',
				];
			}
		}

		$idx_file = $dir . DIRECTORY_SEPARATOR . 'index.php';
		if ( ! file_exists( $idx_file ) ) {
			if ( false === @file_put_contents( $idx_file, "<?php // Silence is golden.\n" ) ) {
				return [
					'ok'    => false,
					'dir'   => $dir,
					'error' => 'Unable to write export directory index.php guard.',
				];
			}
		}

		return [
			'ok'  => true,
			'dir' => $dir,
		];
	}

	/**
	 * Enqueues a background job (`export_csv` or `rebuild_rollups`) and schedules its first tick.
	 *
	 * @param array<string, mixed> $params
	 * @return array{success?: bool, job?: array<string, mixed>, error?: string, status?: int}
	 */
	public static function enqueue( string $job_type, string $created_by_email, string $nation_scope, array $params = [] ): array {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return [ 'error' => 'Database unavailable.', 'status' => 500 ];
		}
		if ( ! in_array( $job_type, [ self::JOB_EXPORT_CSV, self::JOB_REBUILD_ROLLUPS ], true ) ) {
			return [ 'error' => 'Unsupported background job type.', 'status' => 400 ];
		}

		$email       = strtolower( self::clean_email( $created_by_email ) );
		$scope_label = substr( self::clean_text( $nation_scope ), 0, 255 );
		$normalized  = [];
		$total_rows  = 0;

		if ( self::JOB_EXPORT_CSV === $job_type ) {
			$entity = self::clean_key( (string) ( $params['entity'] ?? 'workshops' ) );
			if ( ! in_array( $entity, self::ALLOWED_EXPORT_ENTITIES, true ) ) {
				return [ 'error' => 'Unsupported export entity.', 'status' => 400 ];
			}
			$year_raw = trim( (string) ( $params['year'] ?? '' ) );
			$normalized = [
				'entity'           => $entity,
				'nationIds'        => self::sanitize_int_list( (array) ( $params['nationIds'] ?? [] ) ),
				'nation'           => self::clean_text( (string) ( $params['nation'] ?? '' ) ),
				'year'             => preg_match( '/^\d{4}$/', $year_raw ) ? $year_raw : '',
				'status'           => self::clean_text( (string) ( $params['status'] ?? '' ) ),
				'q'                => trim( self::clean_text( (string) ( $params['q'] ?? '' ) ) ),
				'programId'        => max( 0, (int) ( $params['programId'] ?? 0 ) ),
				'isAdmin'          => ! empty( $params['isAdmin'] ),
				'isZoneScoped'     => ! empty( $params['isZoneScoped'] ),
				'allowedZoneIds'   => self::sanitize_int_list( (array) ( $params['allowedZoneIds'] ?? [] ) ),
				'isChurchScoped'   => ! empty( $params['isChurchScoped'] ),
				'allowedChurchIds' => self::sanitize_int_list( (array) ( $params['allowedChurchIds'] ?? [] ) ),
				'viewerEmail'      => strtolower( self::clean_email( (string) ( $params['viewerEmail'] ?? $email ) ) ),
			];
			$total_rows = self::count_export_rows( $normalized );
		} else {
			$filter_nid  = max( 0, (int) ( $params['nationId'] ?? 0 ) );
			$filter_year = preg_match( '/^\d{4}$/', (string) ( $params['year'] ?? '' ) ) ? (int) $params['year'] : 0;
			$targets     = RollupEngine::get_active_rebuild_targets();
			if ( $filter_nid > 0 || $filter_year > 0 ) {
				$targets = array_values(
					array_filter(
						$targets,
						static function ( array $t ) use ( $filter_nid, $filter_year ): bool {
							if ( $filter_nid > 0 && (int) $t['nation_id'] !== $filter_nid ) {
								return false;
							}
							if ( $filter_year > 0 && (int) $t['year'] !== $filter_year ) {
								return false;
							}
							return true;
						}
					)
				);
			}
			$normalized = [
				'nationId' => $filter_nid,
				'year'     => $filter_year,
				'targets'  => $targets,
			];
			$total_rows = count( $targets );
		}

		$id         = self::generate_uuid_v4();
		$now        = gmdate( 'Y-m-d H:i:s' );
		$expires_at = gmdate( 'Y-m-d H:i:s', time() + ( self::EXPORT_TTL_HOURS * 3600 ) );
		$table      = $wpdb->prefix . 'eemts_background_jobs';
		$json       = function_exists( 'wp_json_encode' ) ? wp_json_encode( $normalized ) : json_encode( $normalized );

		$row = [
			'id'               => $id,
			'job_type'         => $job_type,
			'status'           => 'queued',
			'created_by_email' => $email,
			'nation_scope'     => $scope_label,
			'params_json'      => is_string( $json ) ? $json : '{}',
			'cursor_id'        => 0,
			'processed_rows'   => 0,
			'total_rows'       => max( 0, $total_rows ),
			'artifact_path'    => '',
			'error_message'    => '',
			'created_at'       => $now,
			'updated_at'       => $now,
			'expires_at'       => $expires_at,
		];

		$inserted = $wpdb->insert(
			$table,
			$row,
			[ '%s', '%s', '%s', '%s', '%s', '%s', '%d', '%d', '%d', '%s', '%s', '%s', '%s', '%s' ]
		);
		if ( false === $inserted ) {
			return [ 'error' => 'Failed to enqueue background job.', 'status' => 500 ];
		}

		self::schedule_job( $id );

		return [
			'success' => true,
			'job'     => self::format_job( $row ),
		];
	}

	public static function schedule_job( string $job_id ): bool {
		if ( ! self::is_valid_uuid( $job_id ) ) {
			return false;
		}
		if ( function_exists( 'as_enqueue_async_action' ) ) {
			as_enqueue_async_action( self::HOOK_NAME, [ $job_id ], 'eemts' );
			return true;
		}
		if ( function_exists( 'wp_schedule_single_event' ) ) {
			return false !== wp_schedule_single_event( time(), self::HOOK_NAME, [ $job_id ] );
		}
		return false;
	}

	/**
	 * Processes one chunk (`CHUNK_SIZE` rows or `ROLLUP_TARGETS_PER_TICK` nation-years) of a background job.
	 * Uses an atomic SQL status claim and optional transient lease so concurrent workers cannot collide.
	 *
	 * @return array{success: bool, status?: string, processed?: int, hasMore?: bool, error?: string}
	 */
	public static function process_chunk( string $job_id ): array {
		global $wpdb;
		if ( ! self::is_valid_uuid( $job_id ) ) {
			return [ 'success' => false, 'error' => 'Invalid job ID.' ];
		}
		if ( ! isset( $wpdb ) ) {
			return [ 'success' => false, 'error' => 'Database unavailable.' ];
		}

		$has_transients = function_exists( 'get_transient' ) && function_exists( 'set_transient' ) && function_exists( 'delete_transient' );
		$lease_key      = 'eemts_job_lock_' . $job_id;
		if ( $has_transients && get_transient( $lease_key ) ) {
			return [ 'success' => false, 'error' => 'Job chunk is already being processed by another worker.' ];
		}
		if ( $has_transients ) {
			set_transient( $lease_key, 1, 120 );
		}

		$table = $wpdb->prefix . 'eemts_background_jobs';
		try {
			$now = gmdate( 'Y-m-d H:i:s' );
			$claimed = $wpdb->query(
				$wpdb->prepare(
					// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal table name.
					"UPDATE {$table} SET status = 'running', updated_at = %s WHERE id = %s AND status IN ('queued', 'running')",
					$now,
					$job_id
				)
			);
			if ( ! is_int( $claimed ) || $claimed <= 0 ) {
				return [ 'success' => false, 'error' => 'Job is not runnable or was already cancelled.' ];
			}

			$row = self::fetch_job_row( $job_id );
			if ( ! is_array( $row ) || 'running' !== (string) ( $row['status'] ?? '' ) ) {
				return [ 'success' => false, 'error' => 'Job not found or no longer running.' ];
			}

			$job_type = (string) ( $row['job_type'] ?? '' );
			if ( self::JOB_EXPORT_CSV === $job_type ) {
				return self::process_export_chunk( $row );
			}
			if ( self::JOB_REBUILD_ROLLUPS === $job_type ) {
				return self::process_rollup_chunk( $row );
			}

			self::mark_failed( $job_id, 'Unsupported background job type.' );
			return [ 'success' => false, 'error' => 'Unsupported background job type.' ];
		} catch ( \Throwable $e ) {
			self::mark_failed( $job_id, 'Background job error: ' . substr( $e->getMessage(), 0, 200 ) );
			return [ 'success' => false, 'error' => 'Background job failed.' ];
		} finally {
			if ( $has_transients ) {
				delete_transient( $lease_key );
			}
		}
	}

	/**
	 * @param array<string, mixed> $row
	 * @return array{success: bool, status?: string, processed?: int, hasMore?: bool, error?: string}
	 */
	private static function process_export_chunk( array $row ): array {
		global $wpdb;
		$job_id = (string) $row['id'];
		$params = json_decode( (string) ( $row['params_json'] ?? '{}' ), true );
		if ( ! is_array( $params ) ) {
			$params = [];
		}

		$entity = self::clean_key( (string) ( $params['entity'] ?? 'workshops' ) );
		if ( ! in_array( $entity, self::ALLOWED_EXPORT_ENTITIES, true ) ) {
			self::mark_failed( $job_id, 'Unsupported export entity.' );
			return [ 'success' => false, 'error' => 'Unsupported export entity.' ];
		}

		$dir_res = self::ensure_shielded_export_dir();
		if ( empty( $dir_res['ok'] ) ) {
			$err = (string) ( $dir_res['error'] ?? 'Export directory is not writable.' );
			self::mark_failed( $job_id, $err );
			return [ 'success' => false, 'error' => $err ];
		}

		$cursor_id       = max( 0, (int) ( $row['cursor_id'] ?? 0 ) );
		$prev_processed  = max( 0, (int) ( $row['processed_rows'] ?? 0 ) );
		$total_rows      = max( 0, (int) ( $row['total_rows'] ?? 0 ) );
		$existing_path   = (string) ( $row['artifact_path'] ?? '' );
		$is_first_chunk  = ( 0 === $cursor_id );
		$expected_path   = $dir_res['dir'] . DIRECTORY_SEPARATOR . 'eemts-' . $entity . '-' . $job_id . '.csv';
		$file_path       = $expected_path;

		if ( '' !== $existing_path && ! $is_first_chunk ) {
			$real_dir  = realpath( $dir_res['dir'] );
			$real_file = realpath( $existing_path );
			if ( false !== $real_dir && false !== $real_file && self::is_path_inside_dir( $real_file, $real_dir ) ) {
				$file_path = $real_file;
			}
		}

		$fh = @fopen( $file_path, $is_first_chunk ? 'wb' : 'ab' );
		if ( false === $fh ) {
			$err = 'Unable to open export CSV file for writing.';
			self::mark_failed( $job_id, $err );
			return [ 'success' => false, 'error' => $err ];
		}

		try {
			$export_fields = ScaleReadController::exportable_custom_fields( self::singular_entity( $entity ) );
			if ( $is_first_chunk ) {
				fwrite( $fh, "\xEF\xBB\xBF" );
				$headers = self::export_base_headers( $entity );
				foreach ( $export_fields as $cf ) {
					$headers[] = (string) ( ( $cf['label'] ?? '' ) ?: ( $cf['fieldKey'] ?? '' ) );
				}
				fputcsv( $fh, ScaleReadController::csv_safe_row( $headers ) );
			}

			$rows    = self::fetch_export_chunk_rows( $entity, $params, $cursor_id, self::CHUNK_SIZE );
			$last_id = $cursor_id;
			foreach ( $rows as $rec ) {
				$rid = (int) ( $rec['id'] ?? 0 );
				if ( $rid > $last_id ) {
					$last_id = $rid;
				}
				$base_cells = self::map_export_base_cells( $entity, $rec );
				$cf_json    = isset( $rec['custom_data_json'] ) ? (string) $rec['custom_data_json'] : null;
				$safe_cells = ScaleReadController::append_custom_fields_to_csv_row( $base_cells, $cf_json, $export_fields );
				fputcsv( $fh, $safe_cells );
			}
			fflush( $fh );
		} finally {
			fclose( $fh );
		}

		$fetched   = count( $rows );
		$processed = $prev_processed + $fetched;
		$has_more  = ( $fetched >= self::CHUNK_SIZE );
		$now       = gmdate( 'Y-m-d H:i:s' );
		$table     = $wpdb->prefix . 'eemts_background_jobs';

		if ( $has_more ) {
			$wpdb->query(
				$wpdb->prepare(
					// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal table name.
					"UPDATE {$table}
					 SET status = 'queued', cursor_id = %d, processed_rows = %d, total_rows = %d, artifact_path = %s, updated_at = %s
					 WHERE id = %s AND status = 'running'",
					$last_id,
					$processed,
					max( $total_rows, $processed ),
					$file_path,
					$now,
					$job_id
				)
			);
			self::schedule_job( $job_id );
			return [
				'success'   => true,
				'status'    => 'queued',
				'processed' => $processed,
				'hasMore'   => true,
			];
		}

		$wpdb->query(
			$wpdb->prepare(
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal table name.
				"UPDATE {$table}
				 SET status = 'done', cursor_id = %d, processed_rows = %d, total_rows = %d, artifact_path = %s, updated_at = %s
				 WHERE id = %s AND status = 'running'",
				$last_id,
				$processed,
				$processed,
				$file_path,
				$now,
				$job_id
			)
		);

		return [
			'success'   => true,
			'status'    => 'done',
			'processed' => $processed,
			'hasMore'   => false,
		];
	}

	/**
	 * @param array<string, mixed> $row
	 * @return array{success: bool, status?: string, processed?: int, hasMore?: bool, error?: string}
	 */
	private static function process_rollup_chunk( array $row ): array {
		global $wpdb;
		$job_id = (string) $row['id'];
		$params = json_decode( (string) ( $row['params_json'] ?? '{}' ), true );
		if ( ! is_array( $params ) ) {
			$params = [];
		}

		$targets = $params['targets'] ?? null;
		if ( ! is_array( $targets ) ) {
			$targets = RollupEngine::get_active_rebuild_targets();
		}

		$total  = count( $targets );
		$offset = max( 0, (int) ( $row['cursor_id'] ?? 0 ) );
		$slice  = array_slice( $targets, $offset, self::ROLLUP_TARGETS_PER_TICK );
		foreach ( $slice as $target ) {
			if ( ! is_array( $target ) ) {
				continue;
			}
			$nid  = (int) ( $target['nation_id'] ?? 0 );
			$year = (int) ( $target['year'] ?? 0 );
			if ( $nid > 0 && $year > 0 ) {
				RollupEngine::rebuild_nation_year( $nid, $year );
			}
		}

		$next_cursor = $offset + count( $slice );
		$has_more    = ( $next_cursor < $total && count( $slice ) > 0 );
		$now         = gmdate( 'Y-m-d H:i:s' );
		$table       = $wpdb->prefix . 'eemts_background_jobs';

		if ( $has_more ) {
			$wpdb->query(
				$wpdb->prepare(
					// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal table name.
					"UPDATE {$table}
					 SET status = 'queued', cursor_id = %d, processed_rows = %d, total_rows = %d, updated_at = %s
					 WHERE id = %s AND status = 'running'",
					$next_cursor,
					$next_cursor,
					$total,
					$now,
					$job_id
				)
			);
			self::schedule_job( $job_id );
			return [
				'success'   => true,
				'status'    => 'queued',
				'processed' => $next_cursor,
				'hasMore'   => true,
			];
		}

		if ( function_exists( 'update_option' ) ) {
			update_option( 'eemts_data_version', (string) time(), false );
		}
		$wpdb->query(
			$wpdb->prepare(
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal table name.
				"UPDATE {$table}
				 SET status = 'done', cursor_id = %d, processed_rows = %d, total_rows = %d, updated_at = %s
				 WHERE id = %s AND status = 'running'",
				$next_cursor,
				$total,
				$total,
				$now,
				$job_id
			)
		);

		return [
			'success'   => true,
			'status'    => 'done',
			'processed' => $total,
			'hasMore'   => false,
		];
	}

	/**
	 * @return array<string, mixed>|null
	 */
	public static function get_job( string $job_id ): ?array {
		if ( ! self::is_valid_uuid( $job_id ) ) {
			return null;
		}
		$row = self::fetch_job_row( $job_id );
		return is_array( $row ) ? self::format_job( $row ) : null;
	}

	/**
	 * Lists recent background jobs (optionally scoped to one creator email).
	 *
	 * @return list<array<string, mixed>>
	 */
	public static function list_jobs( ?string $created_by_email = null, int $limit = 25 ): array {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return [];
		}
		$table = $wpdb->prefix . 'eemts_background_jobs';
		$limit = max( 1, min( 100, $limit ) );
		$cols  = 'id, job_type, status, created_by_email, nation_scope, params_json, cursor_id, processed_rows, total_rows, artifact_path, error_message, created_at, updated_at, expires_at';

		if ( null !== $created_by_email && '' !== trim( $created_by_email ) ) {
			$email = strtolower( self::clean_email( $created_by_email ) );
			$rows = (array) $wpdb->get_results(
				$wpdb->prepare(
					// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal table and explicit columns.
					"SELECT {$cols} FROM {$table} WHERE created_by_email = %s ORDER BY created_at DESC LIMIT %d",
					$email,
					$limit
				),
				ARRAY_A
			);
		} else {
			$rows = (array) $wpdb->get_results(
				$wpdb->prepare(
					// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal table and explicit columns.
					"SELECT {$cols} FROM {$table} ORDER BY created_at DESC LIMIT %d",
					$limit
				),
				ARRAY_A
			);
		}

		return array_values( array_map( [ __CLASS__, 'format_job' ], $rows ) );
	}

	/**
	 * Cancels a queued or running background job if the actor owns it or is an administrator.
	 *
	 * @return array{success?: bool, job?: array<string, mixed>, error?: string, status?: int}
	 */
	public static function cancel_job( string $job_id, string $actor_email, bool $is_admin ): array {
		global $wpdb;
		if ( ! self::is_valid_uuid( $job_id ) ) {
			return [ 'error' => 'Invalid job ID.', 'status' => 400 ];
		}
		if ( ! isset( $wpdb ) ) {
			return [ 'error' => 'Database unavailable.', 'status' => 500 ];
		}

		$row = self::fetch_job_row( $job_id );
		if ( ! is_array( $row ) ) {
			return [ 'error' => 'Background job not found.', 'status' => 404 ];
		}

		$owner = strtolower( trim( (string) ( $row['created_by_email'] ?? '' ) ) );
		$actor = strtolower( trim( self::clean_email( $actor_email ) ) );
		if ( ! $is_admin && ( '' === $actor || $owner !== $actor ) ) {
			return [ 'error' => 'You are not allowed to cancel this job.', 'status' => 403 ];
		}

		$status = (string) ( $row['status'] ?? '' );
		if ( ! in_array( $status, [ 'queued', 'running' ], true ) ) {
			return [ 'error' => 'Only queued or running jobs can be cancelled.', 'status' => 409 ];
		}

		$table = $wpdb->prefix . 'eemts_background_jobs';
		$now   = gmdate( 'Y-m-d H:i:s' );
		$updated = $wpdb->query(
			$wpdb->prepare(
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal table name.
				"UPDATE {$table} SET status = 'cancelled', updated_at = %s WHERE id = %s AND status IN ('queued', 'running')",
				$now,
				$job_id
			)
		);
		if ( ! is_int( $updated ) || $updated <= 0 ) {
			return [ 'error' => 'Job could not be cancelled (already finished).', 'status' => 409 ];
		}

		$row['status']     = 'cancelled';
		$row['updated_at'] = $now;
		return [
			'success' => true,
			'job'     => self::format_job( $row ),
		];
	}

	/**
	 * Resolves and verifies the on-disk CSV path for a completed job inside `export_dir()`.
	 */
	public static function resolve_download_path( string $job_id ): ?string {
		if ( ! self::is_valid_uuid( $job_id ) ) {
			return null;
		}
		$row = self::fetch_job_row( $job_id );
		if ( ! is_array( $row ) ) {
			return null;
		}
		if ( 'done' !== (string) ( $row['status'] ?? '' ) ) {
			return null;
		}
		$expires_at = (string) ( $row['expires_at'] ?? '' );
		if ( '' !== $expires_at && $expires_at < gmdate( 'Y-m-d H:i:s' ) ) {
			return null;
		}
		$artifact = (string) ( $row['artifact_path'] ?? '' );
		if ( '' === $artifact ) {
			return null;
		}

		$dir_real  = realpath( self::export_dir() );
		$file_real = realpath( $artifact );
		if ( false === $dir_real || false === $file_real ) {
			return null;
		}
		if ( ! self::is_path_inside_dir( $file_real, $dir_real ) ) {
			return null;
		}
		if ( ! is_file( $file_real ) || ! is_readable( $file_real ) ) {
			return null;
		}
		return $file_real;
	}

	/**
	 * Deletes expired job rows and unlinks any associated export files safely inside `export_dir()`.
	 */
	public static function cleanup_expired(): int {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return 0;
		}
		$table    = $wpdb->prefix . 'eemts_background_jobs';
		$now      = gmdate( 'Y-m-d H:i:s' );
		$dir_real = realpath( self::export_dir() );

		$expired = (array) $wpdb->get_results(
			$wpdb->prepare(
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal table name.
				"SELECT id, artifact_path FROM {$table} WHERE expires_at < %s LIMIT 500",
				$now
			),
			ARRAY_A
		);

		foreach ( $expired as $exp ) {
			$artifact = (string) ( $exp['artifact_path'] ?? '' );
			if ( '' === $artifact || false === $dir_real ) {
				continue;
			}
			$file_real = realpath( $artifact );
			if ( false !== $file_real && self::is_path_inside_dir( $file_real, $dir_real ) && is_file( $file_real ) ) {
				@unlink( $file_real );
			}
		}

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal table name.
		$deleted = $wpdb->query( $wpdb->prepare( "DELETE FROM {$table} WHERE expires_at < %s", $now ) );
		return is_int( $deleted ) ? max( 0, $deleted ) : 0;
	}

	/**
	 * @return array<string, mixed>|null
	 */
	private static function fetch_job_row( string $job_id ): ?array {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return null;
		}
		$table = $wpdb->prefix . 'eemts_background_jobs';
		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal table and explicit columns.
		$row = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT id, job_type, status, created_by_email, nation_scope, params_json, cursor_id, processed_rows, total_rows, artifact_path, error_message, created_at, updated_at, expires_at
				 FROM {$table} WHERE id = %s LIMIT 1",
				$job_id
			),
			ARRAY_A
		);
		// phpcs:enable WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		return is_array( $row ) ? $row : null;
	}

	/**
	 * @param array<string, mixed> $row
	 * @return array<string, mixed>
	 */
	public static function format_job( array $row ): array {
		$params = json_decode( (string) ( $row['params_json'] ?? '{}' ), true );
		$entity = is_array( $params ) ? (string) ( $params['entity'] ?? '' ) : '';
		$status = (string) ( $row['status'] ?? 'queued' );
		$proc   = max( 0, (int) ( $row['processed_rows'] ?? 0 ) );
		$total  = max( 0, (int) ( $row['total_rows'] ?? 0 ) );
		$art    = (string) ( $row['artifact_path'] ?? '' );

		if ( 'done' === $status ) {
			$pct = 100;
		} elseif ( $total > 0 ) {
			$pct = min( 99, (int) floor( ( $proc / $total ) * 100 ) );
		} else {
			$pct = 0;
		}

		$download_name = '';
		if ( self::JOB_EXPORT_CSV === (string) ( $row['job_type'] ?? '' ) ) {
			$date_tag      = substr( (string) ( $row['created_at'] ?? gmdate( 'Y-m-d' ) ), 0, 10 );
			$slug_entity   = '' !== $entity ? $entity : 'export';
			$download_name = "eemts-{$slug_entity}-{$date_tag}.csv";
		}

		$has_file = 'done' === $status && '' !== $art;

		return [
			'id'               => (string) ( $row['id'] ?? '' ),
			'jobType'          => (string) ( $row['job_type'] ?? '' ),
			'entity'           => $entity,
			'status'           => $status,
			'createdByEmail'   => (string) ( $row['created_by_email'] ?? '' ),
			'nationScope'      => (string) ( $row['nation_scope'] ?? '' ),
			'cursorId'         => max( 0, (int) ( $row['cursor_id'] ?? 0 ) ),
			'processedRows'    => $proc,
			'totalRows'        => $total,
			'progressPct'      => $pct,
			'hasDownload'      => $has_file,
			'hasArtifact'      => $has_file,
			'downloadFilename' => $download_name,
			'errorMessage'     => (string) ( $row['error_message'] ?? '' ),
			'createdAt'        => (string) ( $row['created_at'] ?? '' ),
			'updatedAt'        => (string) ( $row['updated_at'] ?? '' ),
			'expiresAt'        => (string) ( $row['expires_at'] ?? '' ),
		];
	}

	private static function mark_failed( string $job_id, string $message ): void {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return;
		}
		$table = $wpdb->prefix . 'eemts_background_jobs';
		$wpdb->update(
			$table,
			[
				'status'        => 'failed',
				'error_message' => substr( self::clean_text( $message ), 0, 500 ),
				'updated_at'    => gmdate( 'Y-m-d H:i:s' ),
			],
			[ 'id' => $job_id ],
			[ '%s', '%s', '%s' ],
			[ '%s' ]
		);
	}

	/**
	 * @param array<string, mixed> $params
	 * @return array{table: string, join: string, where_sql: string, bind: array<int, mixed>}
	 */
	private static function build_export_query_parts( string $entity, array $params ): array {
		global $wpdb;
		$p     = $wpdb->prefix;
		$nids  = self::sanitize_int_list( (array) ( $params['nationIds'] ?? [] ) );
		$where = [];
		$bind  = [];

		if ( empty( $nids ) ) {
			$where[] = '1 = 0';
		} else {
			$ph      = implode( ',', array_fill( 0, count( $nids ), '%d' ) );
			$where[] = "r.nation_id IN ({$ph})";
			$bind    = array_merge( $bind, $nids );
		}

		if ( ! empty( $params['isChurchScoped'] ) ) {
			$cids = self::sanitize_int_list( (array) ( $params['allowedChurchIds'] ?? [] ) );
			if ( empty( $cids ) ) {
				$where[] = '1 = 0';
			} else {
				$cph     = implode( ',', array_fill( 0, count( $cids ), '%d' ) );
				$col     = 'churches' === $entity ? 'r.id' : 'r.church_id';
				$where[] = "{$col} IN ({$cph})";
				$bind    = array_merge( $bind, $cids );
			}
		} elseif ( ! empty( $params['isZoneScoped'] ) ) {
			$zids = self::sanitize_int_list( (array) ( $params['allowedZoneIds'] ?? [] ) );
			if ( empty( $zids ) ) {
				$where[] = '1 = 0';
			} else {
				$zph     = implode( ',', array_fill( 0, count( $zids ), '%d' ) );
				$where[] = "r.zone_id IN ({$zph})";
				$bind    = array_merge( $bind, $zids );
			}
		}

		$pid = max( 0, (int) ( $params['programId'] ?? 0 ) );
		if ( $pid > 0 && in_array( $entity, [ 'workshops', 'implementations', 'stories' ], true ) ) {
			$where[] = 'r.program_id = %d';
			$bind[]  = $pid;
		}

		$status = self::clean_text( (string) ( $params['status'] ?? '' ) );
		if ( '' !== $status && 'ALL' !== strtoupper( $status ) && in_array( $entity, [ 'workshops', 'implementations', 'stories' ], true ) ) {
			$where[] = 'r.status = %s';
			$bind[]  = $status;
		}

		$year = trim( (string) ( $params['year'] ?? '' ) );
		if ( preg_match( '/^\d{4}$/', $year ) ) {
			if ( 'workshops' === $entity || 'implementations' === $entity ) {
				$where[] = 'r.start_date BETWEEN %s AND %s';
				$bind[]  = $year . '-01-01';
				$bind[]  = $year . '-12-31';
			} elseif ( 'stories' === $entity ) {
				$where[] = 'r.story_date BETWEEN %s AND %s';
				$bind[]  = $year . '-01-01';
				$bind[]  = $year . '-12-31';
			}
		}

		$q = trim( self::clean_text( (string) ( $params['q'] ?? '' ) ) );
		if ( '' !== $q ) {
			$like = '%' . $wpdb->esc_like( $q ) . '%';
			if ( 'workshops' === $entity ) {
				$where[] = '(r.code LIKE %s OR r.host LIKE %s OR r.location LIKE %s)';
				array_push( $bind, $like, $like, $like );
			} elseif ( 'implementations' === $entity ) {
				$where[] = '(r.code LIKE %s OR r.church LIKE %s OR r.location LIKE %s)';
				array_push( $bind, $like, $like, $like );
			} elseif ( 'stories' === $entity ) {
				$where[] = '(r.record_code LIKE %s OR r.story_title LIKE %s OR r.location_label LIKE %s)';
				array_push( $bind, $like, $like, $like );
			} elseif ( 'churches' === $entity ) {
				$where[] = '(r.name LIKE %s OR r.city_town LIKE %s OR r.pastor_name LIKE %s)';
				array_push( $bind, $like, $like, $like );
			}
		}

		if ( 'stories' === $entity && empty( $params['isAdmin'] ) ) {
			$viewer  = strtolower( self::clean_email( (string) ( $params['viewerEmail'] ?? '' ) ) );
			$where[] = "(r.status = 'published' OR r.status = '' OR (r.status = 'draft' AND LOWER(r.created_by_email) = %s))";
			$bind[]  = $viewer;
		}
		if ( 'churches' === $entity ) {
			$where[] = 'r.is_active = 1';
		}

		$table_map = [
			'workshops'       => "{$p}eemts_workshops",
			'implementations' => "{$p}eemts_implementations",
			'stories'         => "{$p}eemts_stories",
			'churches'        => "{$p}eemts_churches",
		];
		$join = "INNER JOIN {$p}eemts_nations n ON r.nation_id = n.id";
		if ( 'churches' !== $entity ) {
			$join .= " LEFT JOIN {$p}eemts_programs pr ON r.program_id = pr.id";
		}

		return [
			'table'     => $table_map[ $entity ],
			'join'      => $join,
			'where_sql' => implode( ' AND ', $where ),
			'bind'      => $bind,
		];
	}

	/**
	 * @param array<string, mixed> $params
	 */
	private static function count_export_rows( array $params ): int {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return 0;
		}
		$entity = self::clean_key( (string) ( $params['entity'] ?? 'workshops' ) );
		if ( ! in_array( $entity, self::ALLOWED_EXPORT_ENTITIES, true ) ) {
			return 0;
		}
		$q    = self::build_export_query_parts( $entity, $params );
		$sql  = "SELECT COUNT(r.id) FROM {$q['table']} r WHERE {$q['where_sql']}";
		if ( empty( $q['bind'] ) ) {
			// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared -- static query with no parameters.
			return max( 0, (int) $wpdb->get_var( $sql ) );
		}
		// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- dynamic IN list matches $q['bind'].
		return max( 0, (int) $wpdb->get_var( $wpdb->prepare( $sql, ...$q['bind'] ) ) );
	}

	/**
	 * @param array<string, mixed> $params
	 * @return list<array<string, mixed>>
	 */
	private static function fetch_export_chunk_rows( string $entity, array $params, int $cursor_id, int $limit ): array {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return [];
		}
		$q      = self::build_export_query_parts( $entity, $params );
		$cols   = self::export_select_columns( $entity );
		$bind   = array_merge( [ $cursor_id ], $q['bind'], [ $limit ] );
		$sql    = "SELECT {$cols} FROM {$q['table']} r {$q['join']} WHERE r.id > %d AND {$q['where_sql']} ORDER BY r.id ASC LIMIT %d";

		// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- placeholders match $bind.
		$rows = (array) $wpdb->get_results( $wpdb->prepare( $sql, ...$bind ), ARRAY_A );
		return array_values( $rows );
	}

	private static function singular_entity( string $entity ): string {
		$map = [
			'workshops'       => 'workshop',
			'implementations' => 'implementation',
			'stories'         => 'story',
			'churches'        => 'church',
		];
		return $map[ $entity ] ?? 'workshop';
	}

	private static function export_select_columns( string $entity ): string {
		switch ( $entity ) {
			case 'implementations':
				return 'r.id, r.code, pr.name AS program_name, n.name AS nation_name, r.church, r.location, r.coord_name, r.coord_phone, r.coord_email, r.semester, r.language, r.status, r.start_date, r.grad_date, r.target_participants, r.enrolled_participants, r.grad_participants, r.materials_issued, r.materials_used, r.custom_data_json';
			case 'stories':
				return 'r.id, r.record_type, r.record_code, pr.name AS program_name, n.name AS nation_name, r.story_date, r.location_label, r.story_category, r.status, r.story_title, r.story_type, r.subject_role, r.direct_quote, r.consent_status, r.created_at, r.custom_data_json';
			case 'churches':
				return 'r.id, n.name AS nation_name, r.name, r.denomination, r.city_town, r.latitude, r.longitude, r.pastor_name, r.pastor_phone, r.coord_name, r.coord_phone, r.coord_email, r.source_workshop_code, r.created_at, r.custom_data_json';
			case 'workshops':
			default:
				return 'r.id, r.code, pr.name AS program_name, n.name AS nation_name, r.start_date, r.end_date, r.host, r.location, r.churches, r.participants_count, r.language, r.status, r.tb_used, r.ab_used, r.ab_impl, r.custom_data_json';
		}
	}

	/**
	 * @return list<string>
	 */
	private static function export_base_headers( string $entity ): array {
		switch ( $entity ) {
			case 'implementations':
				return [ 'Code', 'Program', 'Nation', 'Church', 'Location', 'Coordinator', 'Coordinator Phone', 'Coordinator Email', 'Semester', 'Language', 'Status', 'Start Date', 'Grad Date', 'Target Participants', 'Enrolled Participants', 'Graduated Participants', 'Materials Issued', 'Materials Used' ];
			case 'stories':
				return [ 'ID', 'Record Type', 'Record Code', 'Program', 'Nation', 'Story Date', 'Location', 'Category', 'Status', 'Title', 'Story Type', 'Subject Role', 'Direct Quote', 'Consent Status', 'Created At' ];
			case 'churches':
				return [ 'ID', 'Nation', 'Name', 'Denomination', 'City/Town', 'Latitude', 'Longitude', 'Pastor Name', 'Pastor Phone', 'Coordinator Name', 'Coordinator Phone', 'Coordinator Email', 'Source Workshop', 'Created At' ];
			case 'workshops':
			default:
				return [ 'Code', 'Program', 'Nation', 'Start Date', 'End Date', 'Host', 'Location', 'Churches', 'Participants', 'Language', 'Status', 'TB Used', 'AB Used', 'AB Impl' ];
		}
	}

	/**
	 * @param array<string, mixed> $rec
	 * @return list<mixed>
	 */
	private static function map_export_base_cells( string $entity, array $rec ): array {
		switch ( $entity ) {
			case 'implementations':
				return [
					$rec['code'] ?? '',
					$rec['program_name'] ?? '',
					$rec['nation_name'] ?? '',
					$rec['church'] ?? '',
					$rec['location'] ?? '',
					$rec['coord_name'] ?? '',
					$rec['coord_phone'] ?? '',
					$rec['coord_email'] ?? '',
					$rec['semester'] ?? '',
					$rec['language'] ?? '',
					$rec['status'] ?? '',
					$rec['start_date'] ?? '',
					$rec['grad_date'] ?? '',
					$rec['target_participants'] ?? 0,
					$rec['enrolled_participants'] ?? 0,
					$rec['grad_participants'] ?? 0,
					$rec['materials_issued'] ?? 0,
					$rec['materials_used'] ?? 0,
				];
			case 'stories':
				return [
					$rec['id'] ?? 0,
					$rec['record_type'] ?? '',
					$rec['record_code'] ?? '',
					$rec['program_name'] ?? '',
					$rec['nation_name'] ?? '',
					$rec['story_date'] ?? '',
					$rec['location_label'] ?? '',
					$rec['story_category'] ?? '',
					$rec['status'] ?? '',
					$rec['story_title'] ?? '',
					$rec['story_type'] ?? '',
					$rec['subject_role'] ?? '',
					$rec['direct_quote'] ?? '',
					$rec['consent_status'] ?? '',
					$rec['created_at'] ?? '',
				];
			case 'churches':
				return [
					$rec['id'] ?? 0,
					$rec['nation_name'] ?? '',
					$rec['name'] ?? '',
					$rec['denomination'] ?? '',
					$rec['city_town'] ?? '',
					$rec['latitude'] ?? '',
					$rec['longitude'] ?? '',
					$rec['pastor_name'] ?? '',
					$rec['pastor_phone'] ?? '',
					$rec['coord_name'] ?? '',
					$rec['coord_phone'] ?? '',
					$rec['coord_email'] ?? '',
					$rec['source_workshop_code'] ?? '',
					$rec['created_at'] ?? '',
				];
			case 'workshops':
			default:
				return [
					$rec['code'] ?? '',
					$rec['program_name'] ?? '',
					$rec['nation_name'] ?? '',
					$rec['start_date'] ?? '',
					$rec['end_date'] ?? '',
					$rec['host'] ?? '',
					$rec['location'] ?? '',
					$rec['churches'] ?? 0,
					$rec['participants_count'] ?? 0,
					$rec['language'] ?? '',
					$rec['status'] ?? '',
					$rec['tb_used'] ?? 0,
					$rec['ab_used'] ?? 0,
					$rec['ab_impl'] ?? 0,
				];
		}
	}

	private static function is_path_inside_dir( string $file_real, string $dir_real ): bool {
		$norm_dir  = rtrim( str_replace( '\\', '/', $dir_real ), '/' ) . '/';
		$norm_file = str_replace( '\\', '/', $file_real );
		if ( DIRECTORY_SEPARATOR === '\\' ) {
			return 0 === stripos( $norm_file, $norm_dir );
		}
		return 0 === strpos( $norm_file, $norm_dir );
	}

	/**
	 * @param array<int|string, mixed> $values
	 * @return list<int>
	 */
	private static function sanitize_int_list( array $values ): array {
		return array_values( array_unique( array_filter( array_map( 'intval', $values ), static fn ( int $v ): bool => $v > 0 ) ) );
	}

	private static function clean_text( string $val ): string {
		if ( function_exists( 'sanitize_text_field' ) ) {
			return sanitize_text_field( $val );
		}
		return trim( strip_tags( $val ) );
	}

	private static function clean_key( string $val ): string {
		if ( function_exists( 'sanitize_key' ) ) {
			return sanitize_key( $val );
		}
		return (string) preg_replace( '/[^a-z0-9_\-]/', '', strtolower( $val ) );
	}

	private static function clean_email( string $val ): string {
		if ( function_exists( 'sanitize_email' ) ) {
			return sanitize_email( $val );
		}
		return (string) filter_var( trim( $val ), FILTER_SANITIZE_EMAIL );
	}
}
