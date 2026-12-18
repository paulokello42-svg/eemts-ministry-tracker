<?php
namespace EEMTS\Api\Controllers;

use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\CustomFields\CustomFieldRegistry;
use EEMTS\Database\RollupEngine;
use EEMTS\Storage\LocalMediaStore;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Millions-scale v2 Read & Export API Controller (Item #5).
 * Provides O(1) keyset cursor pagination, pre-aggregated rollups with ETag 304 support,
 * and formula-safe chunked CSV export.
 */
class ScaleReadController {

	public const DEFAULT_LIMIT = 50;
	public const MAX_LIMIT     = 200;

	/**
	 * Neutralizes Excel/Google Sheets CSV formula injection (=, +, -, @, tab, CR, including after leading whitespace).
	 */
	public static function csv_safe_cell( $value ): string {
		$str = (string) ( $value ?? '' );
		if ( '' !== $str && preg_match( '/^[\t\r\n ]*[=+\-@\t\r]/', $str ) ) {
			return "'" . $str;
		}
		return $str;
	}

	/**
	 * Sanitizes every cell in a CSV row through `csv_safe_cell()`.
	 *
	 * @param array<int, mixed> $cells
	 * @return list<string>
	 */
	public static function csv_safe_row( array $cells ): array {
		$out = [];
		foreach ( $cells as $cell ) {
			$out[] = self::csv_safe_cell( $cell );
		}
		return $out;
	}

	/**
	 * Returns active custom fields configured with `showInExport: true` for the given entity type.
	 *
	 * @return list<array<string, mixed>>
	 */
	public static function exportable_custom_fields( string $entity_type ): array {
		return CustomFieldRegistry::list_export_fields( $entity_type );
	}

	/**
	 * Appends `showInExport: true` custom field cells onto a base CSV row and sanitizes every cell.
	 *
	 * @param array<int, mixed>              $base_cells
	 * @param list<array<string, mixed>>     $export_fields
	 * @return list<string>
	 */
	public static function append_custom_fields_to_csv_row( array $base_cells, ?string $custom_data_json, array $export_fields ): array {
		$cf_map = CustomFieldRegistry::decode_custom_fields( $custom_data_json );
		$cells  = array_values( $base_cells );
		foreach ( $export_fields as $field ) {
			$key     = (string) ( $field['fieldKey'] ?? '' );
			$type    = (string) ( $field['fieldType'] ?? 'text' );
			$cells[] = '' !== $key && array_key_exists( $key, $cf_map )
				? CustomFieldRegistry::format_export_value( $cf_map[ $key ], $type )
				: '';
		}
		return self::csv_safe_row( $cells );
	}

	/**
	 * Resolves nation IDs allowed for the current session context (respecting optional ?nation= filter).
	 *
	 * @param array<string, mixed> $ctx
	 * @return int[]
	 */
	public static function resolve_scoped_nation_ids( array $ctx, string $filter_nation = '' ): array {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return [];
		}
		$p           = $wpdb->prefix;
		$is_unscoped = ! empty( $ctx['isAdmin'] ) || ! empty( $ctx['isGlobal'] );
		$allow       = $is_unscoped ? [] : RestRoutes::collect_allowed_nations( $ctx );

		if ( ! $is_unscoped && empty( $allow ) ) {
			return [];
		}

		$active_hierarchy_sql = "is_active = 1 AND (continent_id = 0 OR NOT EXISTS (SELECT 1 FROM {$p}eemts_continents c WHERE c.id = {$p}eemts_nations.continent_id AND c.is_active = 0)) AND (region_id = 0 OR NOT EXISTS (SELECT 1 FROM {$p}eemts_regions r WHERE r.id = {$p}eemts_nations.region_id AND r.is_active = 0))";

		$filter_nation = trim( $filter_nation );
		if ( '' !== $filter_nation && 'ALL_REGION' !== $filter_nation ) {
			if ( ! $is_unscoped && ! in_array( strtolower( $filter_nation ), array_map( 'strtolower', $allow ), true ) ) {
				return [];
			}
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- fixed table & active hierarchy clause.
			$nid = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$p}eemts_nations WHERE LOWER(name) = LOWER(%s) AND {$active_hierarchy_sql} LIMIT 1", $filter_nation ) );
			return $nid > 0 ? [ $nid ] : [];
		}

		if ( ! empty( $allow ) ) {
			$ph = implode( ',', array_fill( 0, count( $allow ), '%s' ) );
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- dynamic IN list.
			return array_values( array_filter( array_map( 'intval', (array) $wpdb->get_col( $wpdb->prepare( "SELECT id FROM {$p}eemts_nations WHERE name IN ({$ph}) AND {$active_hierarchy_sql}", ...$allow ) ) ) ) );
		}

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- fixed table & active hierarchy clause.
		return array_values( array_filter( array_map( 'intval', (array) $wpdb->get_col( "SELECT id FROM {$p}eemts_nations WHERE {$active_hierarchy_sql}" ) ) ) );
	}

	/**
	 * Builds a sub-scope SQL WHERE fragment for zone- or local-church-scoped sessions.
	 *
	 * @param array<string, mixed> $ctx
	 * @return array{sql: string, params: int[]}
	 */
	public static function subscope_sql_clause( array $ctx, string $zone_col = 'zone_id', string $church_col = 'church_id' ): array {
		if ( ! empty( $ctx['isChurchScoped'] ) || ! empty( $ctx['isLocalChurchScoped'] ) ) {
			$cids = array_values( array_filter( array_map( 'intval', (array) ( $ctx['allowedChurchIds'] ?? [] ) ), static fn ( int $v ): bool => $v > 0 ) );
			if ( empty( $cids ) ) {
				return [ 'sql' => '1 = 0', 'params' => [] ];
			}
			$ph = implode( ',', array_fill( 0, count( $cids ), '%d' ) );
			return [ 'sql' => "{$church_col} IN ({$ph})", 'params' => $cids ];
		}
		if ( ! empty( $ctx['isZoneScoped'] ) ) {
			$zids = array_values( array_filter( array_map( 'intval', (array) ( $ctx['allowedZoneIds'] ?? [] ) ), static fn ( int $v ): bool => $v > 0 ) );
			if ( empty( $zids ) ) {
				return [ 'sql' => '1 = 0', 'params' => [] ];
			}
			$ph = implode( ',', array_fill( 0, count( $zids ), '%d' ) );
			return [ 'sql' => "{$zone_col} IN ({$ph})", 'params' => $zids ];
		}
		return [ 'sql' => '', 'params' => [] ];
	}

	/**
	 * GET /v2/rollups/summary
	 */
	public static function handle_rollup_summary( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$nation = sanitize_text_field( (string) ( $request->get_param( 'nation' ) ?? '' ) );
		$nids   = self::resolve_scoped_nation_ids( $ctx, $nation );
		$filters = [
			'year'      => sanitize_text_field( (string) ( $request->get_param( 'year' ) ?? '' ) ),
			'fromMonth' => sanitize_text_field( (string) ( $request->get_param( 'fromMonth' ) ?? '' ) ),
			'toMonth'   => sanitize_text_field( (string) ( $request->get_param( 'toMonth' ) ?? '' ) ),
			'programId' => max( 0, (int) $request->get_param( 'programId' ) ),
		];

		$data_ver = (string) get_option( 'eemts_data_version', '1' );
		$etag     = '"eemts-r-' . $data_ver . '-' . substr( md5( wp_json_encode( [ $nids, $filters ] ) ?: '' ), 0, 12 ) . '"';
		$if_none  = trim( (string) $request->get_header( 'If-None-Match' ) );
		if ( '' !== $if_none ) {
			foreach ( explode( ',', $if_none ) as $candidate ) {
				$cand_norm = trim( (string) preg_replace( '/^W\//', '', trim( $candidate ) ) );
				if ( $cand_norm === $etag ) {
					$not_mod = new \WP_REST_Response( null, 304 );
					$not_mod->header( 'ETag', $etag );
					return $not_mod;
				}
			}
		}

		$summary = RollupEngine::query_summary( $nids, $filters );
		$resp    = new \WP_REST_Response( [ 'success' => true, 'dataVersion' => $data_ver ] + $summary, 200 );
		$resp->header( 'ETag', $etag );
		$resp->header( 'Cache-Control', 'private, max-age=30, must-revalidate' );
		return $resp;
	}

	/**
	 * GET /v2/workshops
	 */
	public static function handle_paged_workshops( \WP_REST_Request $request ): \WP_REST_Response {
		return self::paged_event_query( 'workshop', $request );
	}

	/**
	 * GET /v2/implementations
	 */
	public static function handle_paged_implementations( \WP_REST_Request $request ): \WP_REST_Response {
		return self::paged_event_query( 'implementation', $request );
	}

	private static function paged_event_query( string $kind, \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$limit = max( 1, min( self::MAX_LIMIT, (int) ( $request->get_param( 'limit' ) ?: self::DEFAULT_LIMIT ) ) );
		if ( ! isset( $wpdb ) ) {
			return new \WP_REST_Response( [ 'success' => true, 'items' => [], 'nextCursor' => null, 'hasMore' => false, 'limit' => $limit ], 200 );
		}

		$nation = sanitize_text_field( (string) ( $request->get_param( 'nation' ) ?? '' ) );
		$nids   = self::resolve_scoped_nation_ids( $ctx, $nation );
		if ( empty( $nids ) ) {
			return new \WP_REST_Response( [ 'success' => true, 'items' => [], 'nextCursor' => null, 'hasMore' => false, 'limit' => $limit ], 200 );
		}

		$p      = $wpdb->prefix;
		$table  = 'workshop' === $kind ? "{$p}eemts_workshops" : "{$p}eemts_implementations";
		$id_ph  = implode( ',', array_fill( 0, count( $nids ), '%d' ) );
		$where  = [ "r.nation_id IN ({$id_ph})" ];
		$params = $nids;
		$sub    = self::subscope_sql_clause( $ctx, 'r.zone_id', 'r.church_id' );
		if ( '' !== $sub['sql'] ) {
			$where[] = $sub['sql'];
			$params  = array_merge( $params, $sub['params'] );
		}

		$pid = max( 0, (int) $request->get_param( 'programId' ) );
		if ( $pid > 0 ) {
			$where[]  = 'r.program_id = %d';
			$params[] = $pid;
		}
		$status = sanitize_text_field( (string) ( $request->get_param( 'status' ) ?? '' ) );
		if ( '' !== $status && 'ALL' !== strtoupper( $status ) ) {
			$where[]  = 'r.status = %s';
			$params[] = $status;
		}
		$year = sanitize_text_field( (string) ( $request->get_param( 'year' ) ?? '' ) );
		if ( preg_match( '/^\d{4}$/', $year ) ) {
			$where[]  = 'r.start_date BETWEEN %s AND %s';
			$params[] = $year . '-01-01';
			$params[] = $year . '-12-31';
		}
		$q = trim( sanitize_text_field( (string) ( $request->get_param( 'q' ) ?? '' ) ) );
		if ( '' !== $q ) {
			$like     = '%' . $wpdb->esc_like( $q ) . '%';
			$name_col = 'workshop' === $kind ? 'r.host' : 'r.church';
			$where[]  = "(r.code LIKE %s OR {$name_col} LIKE %s OR r.location LIKE %s)";
			$params[] = $like;
			$params[] = $like;
			$params[] = $like;
		}

		$base_where  = $where;
		$base_params = $params;
		$cursor      = RollupEngine::decode_cursor( (string) ( $request->get_param( 'cursor' ) ?? '' ) );

		if ( 'workshop' === $kind ) {
			$select_cols = "r.id, r.code, r.program_id, r.nation_id, r.zone_id, r.church_id,
				r.start_date, r.end_date, r.host, r.location, r.latitude, r.longitude,
				r.churches, r.participants_count, r.language, r.status,
				r.tb_used, r.ab_used, r.ab_impl, r.cancel_reason,
				r.custom_data_json, r.comms_archived, r.created_by_email,
				n.name AS nation_name, COALESCE(z.name, '') AS zone_name,
				pr.name AS program_name, pr.code_prefix AS program_prefix, pr.category AS program_category";
			$extra_joins = '';
		} else {
			$select_cols = "r.id, r.code, r.program_id, r.nation_id, r.zone_id, r.church_id,
				r.source_workshop_code, r.curriculum_level_id, r.church, r.location,
				r.coord_name, r.coord_phone, r.coord_email, r.semester, r.language,
				r.status, r.start_date, r.grad_date, r.target_participants,
				r.enrolled_participants, r.grad_participants, r.materials_issued,
				r.materials_used, r.continuing, r.reason_text,
				r.custom_data_json, r.comms_archived, r.created_by_email,
				n.name AS nation_name, COALESCE(z.name, '') AS zone_name,
				pr.name AS program_name, pr.code_prefix AS program_prefix, pr.category AS program_category,
				COALESCE(lv.level_name, '') AS level_name";
			$extra_joins = "LEFT JOIN {$p}eemts_program_levels lv ON r.curriculum_level_id = lv.id";
		}

		$run_query = static function ( array $q_where, array $q_params, int $q_limit ) use ( $wpdb, $select_cols, $table, $p, $extra_joins ): array {
			$where_sql  = implode( ' AND ', $q_where );
			$q_params[] = $q_limit;
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- placeholders match $q_params.
			return (array) $wpdb->get_results(
				$wpdb->prepare(
					"SELECT {$select_cols}
					 FROM {$table} r
					 INNER JOIN {$p}eemts_nations n ON r.nation_id = n.id
					 LEFT JOIN {$p}eemts_zones z ON r.zone_id = z.id
					 LEFT JOIN {$p}eemts_programs pr ON r.program_id = pr.id
					 {$extra_joins}
					 WHERE {$where_sql}
					 ORDER BY r.start_date DESC, r.id DESC
					 LIMIT %d",
					...$q_params
				),
				ARRAY_A
			);
		};

		$c_sort = null !== $cursor ? $cursor['sort'] : '';
		if ( null !== $cursor && ( '' === $c_sort || '0000-00-00' === $c_sort ) ) {
			$null_where    = $base_where;
			$null_params   = $base_params;
			$null_where[]  = 'r.start_date IS NULL AND r.id < %d';
			$null_params[] = $cursor['id'];
			$rows          = $run_query( $null_where, $null_params, $limit + 1 );
		} elseif ( null !== $cursor && preg_match( '/^\d{4}-\d{2}-\d{2}$/', $c_sort ) ) {
			$dated_where    = $base_where;
			$dated_params   = $base_params;
			$dated_where[]  = 'r.start_date <= %s';
			$dated_where[]  = '(r.start_date < %s OR (r.start_date = %s AND r.id < %d))';
			$dated_params[] = $c_sort;
			$dated_params[] = $c_sort;
			$dated_params[] = $c_sort;
			$dated_params[] = $cursor['id'];
			$rows           = $run_query( $dated_where, $dated_params, $limit + 1 );

			if ( count( $rows ) < $limit + 1 ) {
				$remaining   = ( $limit + 1 ) - count( $rows );
				$null_where  = $base_where;
				$null_where[] = 'r.start_date IS NULL';
				$tail_rows   = $run_query( $null_where, $base_params, $remaining );
				if ( ! empty( $tail_rows ) ) {
					$seen_ids = [];
					foreach ( $rows as $existing_row ) {
						$eid = (int) ( $existing_row['id'] ?? 0 );
						if ( $eid > 0 ) {
							$seen_ids[ $eid ] = true;
						}
					}
					foreach ( $tail_rows as $tr ) {
						$tid = (int) ( $tr['id'] ?? 0 );
						if ( $tid > 0 && isset( $seen_ids[ $tid ] ) ) {
							continue;
						}
						$rows[] = $tr;
					}
				}
			}
		} else {
			$rows = $run_query( $base_where, $base_params, $limit + 1 );
		}

		$has_more = count( $rows ) > $limit;
		if ( $has_more ) {
			$rows = array_slice( $rows, 0, $limit );
		}
		$last        = ! empty( $rows ) ? end( $rows ) : null;
		$last_date   = is_array( $last ) ? trim( (string) ( $last['start_date'] ?? ( $last['cursor_date'] ?? '' ) ) ) : '';
		$cursor_sort = '' !== $last_date ? $last_date : '0000-00-00';
		$next_cursor = $has_more && is_array( $last )
			? RollupEngine::encode_cursor( $cursor_sort, (int) ( $last['id'] ?? 0 ) )
			: null;

		$story_counts = [];
		$codes        = array_values( array_unique( array_filter( array_map(
			static fn ( array $r ): string => (string) ( $r['code'] ?? '' ),
			$rows
		) ) ) );
		if ( ! empty( $codes ) ) {
			$s_table = "{$p}eemts_stories";
			foreach ( array_chunk( $codes, 500 ) as $code_chunk ) {
				$c_ph = implode( ',', array_fill( 0, count( $code_chunk ), '%s' ) );
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare, WordPress.DB.PreparedSQLPlaceholders.ReplacementsWrongNumber -- dynamic IN list.
				$s_rows = (array) $wpdb->get_results(
					// phpcs:ignore WordPress.DB.PreparedSQLPlaceholders.ReplacementsWrongNumber -- dynamic IN ({$c_ph}) variadic spread.
					$wpdb->prepare(
						"SELECT record_code, COUNT(id) AS cnt FROM {$s_table}
						 WHERE record_type = %s AND record_code IN ({$c_ph})
						 GROUP BY record_code",
						$kind,
						...$code_chunk
					),
					ARRAY_A
				);
				foreach ( $s_rows as $sr ) {
					$rc = (string) ( $sr['record_code'] ?? '' );
					if ( '' !== $rc ) {
						$story_counts[ $rc ] = (int) ( $sr['cnt'] ?? 0 );
					}
				}
			}
		}

		$items = array_map( static function ( array $r ) use ( $kind, $story_counts ): array {
			$code = (string) ( $r['code'] ?? '' );
			return self::format_event_row( $kind, $r, (int) ( $story_counts[ $code ] ?? 0 ) );
		}, $rows );

		return new \WP_REST_Response( [
			'success'    => true,
			'items'      => $items,
			'nextCursor' => $next_cursor,
			'hasMore'    => $has_more,
			'limit'      => $limit,
		], 200 );
	}

	/**
	 * Maps a workshop or implementation row into camelCase `RecordRow` shape matching `RestRoutes::handle_get_data()`.
	 *
	 * @param array<string, mixed> $r
	 * @return array<string, mixed>
	 */
	private static function format_event_row( string $kind, array $r, int $story_count ): array {
		$raw_json = isset( $r['custom_data_json'] ) ? (string) $r['custom_data_json'] : null;
		$meta     = null !== $raw_json && '' !== $raw_json ? json_decode( $raw_json, true ) : [];
		if ( ! is_array( $meta ) ) {
			$meta = [];
		}
		$cf = CustomFieldRegistry::normalize_custom_fields_map( $raw_json );

		if ( 'workshop' === $kind ) {
			return [
				'id'                  => (int) ( $r['id'] ?? 0 ),
				'code'                => (string) ( $r['code'] ?? '' ),
				'programId'           => (int) ( $r['program_id'] ?? 0 ),
				'programPrefix'       => (string) ( $r['program_prefix'] ?? '' ),
				'programName'         => (string) ( $r['program_name'] ?? '' ),
				'programCategory'     => (string) ( ( $r['program_category'] ?? '' ) ?: 'adult' ),
				'nation'              => (string) ( $r['nation_name'] ?? '' ),
				'zoneId'              => (int) ( $r['zone_id'] ?? 0 ),
				'zoneName'            => (string) ( $r['zone_name'] ?? '' ),
				'churchId'            => (int) ( $r['church_id'] ?? 0 ),
				'startDate'           => (string) ( $r['start_date'] ?? '' ),
				'endDate'             => (string) ( $r['end_date'] ?? '' ),
				'host'                => (string) ( $r['host'] ?? '' ),
				'location'            => (string) ( $r['location'] ?? '' ),
				'latitude'            => isset( $r['latitude'] ) && '' !== (string) $r['latitude'] ? (float) $r['latitude'] : null,
				'longitude'           => isset( $r['longitude'] ) && '' !== (string) $r['longitude'] ? (float) $r['longitude'] : null,
				'churches'            => (int) ( $r['churches'] ?? 0 ),
				'participants'        => (int) ( $r['participants_count'] ?? 0 ),
				'language'            => (string) ( $r['language'] ?? '' ),
				'status'              => (string) ( $r['status'] ?? '' ),
				'approvalStatus'      => (string) ( $meta['approval_status'] ?? 'Pending Review' ),
				'deletionRequested'   => ! empty( $meta['deletion_requested'] ),
				'deletionRequestedBy' => strtolower( trim( (string) ( $meta['deletion_requested_by'] ?? '' ) ) ),
				'createdByEmail'      => strtolower( trim( (string) ( $r['created_by_email'] ?? '' ) ) ),
				'tbUsed'              => (int) ( $r['tb_used'] ?? 0 ),
				'abUsed'              => (int) ( $r['ab_used'] ?? 0 ),
				'abImpl'              => (int) ( $r['ab_impl'] ?? 0 ),
				'traineePaidBooks'    => (int) ( $meta['trainee_paid_books'] ?? 0 ),
				'cancelReason'        => (string) ( $r['cancel_reason'] ?? '' ),
				'storyCount'          => $story_count,
				'hasStory'            => $story_count > 0,
				'commsArchived'       => ! empty( $r['comms_archived'] ),
				'customFields'        => $cf,
			];
		}

		$status     = (string) ( $r['status'] ?? '' );
		$mat_issued = (int) ( $r['materials_issued'] ?? 0 );

		return [
			'id'                        => (int) ( $r['id'] ?? 0 ),
			'code'                      => (string) ( $r['code'] ?? '' ),
			'programId'                 => (int) ( $r['program_id'] ?? 0 ),
			'programPrefix'             => (string) ( $r['program_prefix'] ?? '' ),
			'programName'               => (string) ( $r['program_name'] ?? '' ),
			'programCategory'           => (string) ( ( $r['program_category'] ?? '' ) ?: 'adult' ),
			'nation'                    => (string) ( $r['nation_name'] ?? '' ),
			'zoneId'                    => (int) ( $r['zone_id'] ?? 0 ),
			'zoneName'                  => (string) ( $r['zone_name'] ?? '' ),
			'churchId'                  => (int) ( $r['church_id'] ?? 0 ),
			'church'                    => (string) ( $r['church'] ?? '' ),
			'location'                  => (string) ( $r['location'] ?? '' ),
			'coordName'                 => (string) ( $r['coord_name'] ?? '' ),
			'coordPhone'                => (string) ( $r['coord_phone'] ?? '' ),
			'coordEmail'                => (string) ( $r['coord_email'] ?? '' ),
			'semester'                  => (string) ( $r['semester'] ?? '' ),
			'sourceWorkshopCode'        => (string) ( $r['source_workshop_code'] ?? '' ),
			'curriculumLevelId'         => (int) ( $r['curriculum_level_id'] ?? 0 ),
			'curriculumLevelName'       => (string) ( $r['level_name'] ?? '' ),
			'language'                  => (string) ( $r['language'] ?? '' ),
			'status'                    => $status,
			'approvalStatus'            => (string) ( $meta['approval_status'] ?? 'Pending Review' ),
			'deletionRequested'         => ! empty( $meta['deletion_requested'] ),
			'deletionRequestedBy'       => strtolower( trim( (string) ( $meta['deletion_requested_by'] ?? '' ) ) ),
			'createdByEmail'            => strtolower( trim( (string) ( $r['created_by_email'] ?? '' ) ) ),
			'startDate'                 => (string) ( $r['start_date'] ?? '' ),
			'distDate'                  => (string) ( $r['grad_date'] ?? '' ),
			'targetChildren'            => (int) ( $r['target_participants'] ?? 0 ),
			'actualEnrolled'            => (int) ( $r['enrolled_participants'] ?? 0 ),
			'gradChildren'              => in_array( $status, [ 'Scheduled', 'Currently Ongoing' ], true ) ? 0 : (int) ( $r['grad_participants'] ?? 0 ),
			'abIssued'                  => $mat_issued,
			'abUsed'                    => (int) ( $r['materials_used'] ?? 0 ),
			'materialsIssuedByNational' => (string) ( $meta['materials_issued_by_national'] ?? ( $mat_issued > 0 ? 'Yes' : '' ) ),
			'continuing'                => (string) ( $r['continuing'] ?? '' ),
			'nextSemesterCode'          => (string) ( $meta['next_semester_code'] ?? '' ),
			'haltReason'                => (string) ( $r['reason_text'] ?? '' ),
			'storyCount'                => $story_count,
			'hasStory'                  => $story_count > 0,
			'commsArchived'             => ! empty( $r['comms_archived'] ),
			'customFields'              => $cf,
		];
	}

	/**
	 * GET /v2/stories
	 */
	public static function handle_paged_stories( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$limit = max( 1, min( self::MAX_LIMIT, (int) ( $request->get_param( 'limit' ) ?: self::DEFAULT_LIMIT ) ) );
		if ( ! isset( $wpdb ) ) {
			return new \WP_REST_Response( [ 'success' => true, 'items' => [], 'nextCursor' => null, 'hasMore' => false, 'limit' => $limit ], 200 );
		}

		$nation = sanitize_text_field( (string) ( $request->get_param( 'nation' ) ?? '' ) );
		$nids   = self::resolve_scoped_nation_ids( $ctx, $nation );
		if ( empty( $nids ) ) {
			return new \WP_REST_Response( [ 'success' => true, 'items' => [], 'nextCursor' => null, 'hasMore' => false, 'limit' => $limit ], 200 );
		}

		$p      = $wpdb->prefix;
		$id_ph  = implode( ',', array_fill( 0, count( $nids ), '%d' ) );
		$viewer = strtolower( trim( (string) ( $ctx['email'] ?? '' ) ) );
		$where  = [
			"s.nation_id IN ({$id_ph})",
			"(s.status = 'published' OR s.status = '' OR (s.status = 'draft' AND LOWER(s.created_by_email) = %s))",
		];
		$params = array_merge( $nids, [ $viewer ] );
		$sub    = self::subscope_sql_clause( $ctx, 's.zone_id', 's.church_id' );
		if ( '' !== $sub['sql'] ) {
			$where[] = $sub['sql'];
			$params  = array_merge( $params, $sub['params'] );
		}

		$rtype = sanitize_key( (string) ( $request->get_param( 'recordType' ) ?? '' ) );
		if ( in_array( $rtype, [ 'workshop', 'implementation', 'standalone' ], true ) ) {
			$where[]  = 's.record_type = %s';
			$params[] = $rtype;
		}
		$pid = max( 0, (int) $request->get_param( 'programId' ) );
		if ( $pid > 0 ) {
			$where[]  = 's.program_id = %d';
			$params[] = $pid;
		}
		$year = sanitize_text_field( (string) ( $request->get_param( 'year' ) ?? '' ) );
		if ( preg_match( '/^\d{4}$/', $year ) ) {
			$where[]  = 's.created_at BETWEEN %s AND %s';
			$params[] = $year . '-01-01 00:00:00';
			$params[] = $year . '-12-31 23:59:59';
		}
		$q = trim( sanitize_text_field( (string) ( $request->get_param( 'q' ) ?? '' ) ) );
		if ( '' !== $q ) {
			$like     = '%' . $wpdb->esc_like( $q ) . '%';
			$where[]  = '(s.story_title LIKE %s OR s.record_code LIKE %s OR s.location_label LIKE %s OR s.direct_quote LIKE %s)';
			$params[] = $like;
			$params[] = $like;
			$params[] = $like;
			$params[] = $like;
		}
		$cursor = RollupEngine::decode_cursor( (string) ( $request->get_param( 'cursor' ) ?? '' ) );
		if ( null !== $cursor && preg_match( '/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/', $cursor['sort'] ) ) {
			$where[]  = '(s.created_at < %s OR (s.created_at = %s AND s.id < %d))';
			$params[] = $cursor['sort'];
			$params[] = $cursor['sort'];
			$params[] = $cursor['id'];
		}

		$where_sql = implode( ' AND ', $where );
		$params[]  = $limit + 1;

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- dynamic placeholders match $params.
		$rows = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT s.id, s.record_type, s.record_code, s.program_id, s.nation_id, s.zone_id, s.church_id,
				        s.story_date, s.location_label, s.story_category, s.status, s.story_title, s.story_type,
				        s.subject_role, s.direct_quote, s.caption_text, s.multiplication_depth,
				        s.structured_beats_json, s.consent_status, s.consent_notes, s.custom_data_json,
				        s.created_by_email, s.created_at,
				        n.name AS nation_name, COALESCE(pr.name, '') AS program_name
				 FROM {$p}eemts_stories s
				 INNER JOIN {$p}eemts_nations n ON s.nation_id = n.id
				 LEFT JOIN {$p}eemts_programs pr ON s.program_id = pr.id
				 WHERE {$where_sql}
				 ORDER BY s.created_at DESC, s.id DESC
				 LIMIT %d",
				...$params
			),
			ARRAY_A
		);

		$has_more = count( $rows ) > $limit;
		if ( $has_more ) {
			$rows = array_slice( $rows, 0, $limit );
		}
		$last        = ! empty( $rows ) ? end( $rows ) : null;
		$next_cursor = $has_more && is_array( $last )
			? RollupEngine::encode_cursor( (string) ( $last['created_at'] ?? '' ), (int) ( $last['id'] ?? 0 ) )
			: null;

		$media_map    = [];
		$image_map    = [];
		$featured_ids = [];
		$story_ids    = array_values( array_filter( array_map( static fn ( array $r ): int => (int) ( $r['id'] ?? 0 ), $rows ) ) );
		if ( ! empty( $story_ids ) ) {
			$s_ph = implode( ',', array_fill( 0, count( $story_ids ), '%d' ) );
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- dynamic IN list.
			$m_rows = (array) $wpdb->get_results(
				$wpdb->prepare(
					"SELECT id, story_id, file_name, local_path, local_url, mime_type, is_cover
					 FROM {$p}eemts_story_media
					 WHERE story_id IN ({$s_ph})
					 ORDER BY is_cover DESC, id ASC",
					...$story_ids
				),
				ARRAY_A
			);
			foreach ( $m_rows as $mr ) {
				$sid = (int) ( $mr['story_id'] ?? 0 );
				if ( $sid <= 0 ) {
					continue;
				}
				if ( ! isset( $media_map[ $sid ] ) ) {
					$media_map[ $sid ] = $mr;
				}
				if ( ! isset( $image_map[ $sid ] ) && 0 === strpos( strtolower( (string) ( $mr['mime_type'] ?? '' ) ), 'image/' ) ) {
					$image_map[ $sid ] = $mr;
				}
			}

			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin table only.
			$prof_rows = (array) $wpdb->get_results(
				"SELECT featured_story_ids_json FROM {$p}eemts_scope_profiles WHERE featured_story_ids_json IS NOT NULL AND featured_story_ids_json <> ''",
				ARRAY_A
			);
			foreach ( $prof_rows as $pr ) {
				$dec = json_decode( (string) ( $pr['featured_story_ids_json'] ?? '[]' ), true );
				if ( is_array( $dec ) ) {
					foreach ( $dec as $fid ) {
						$fi = (int) $fid;
						if ( $fi > 0 ) {
							$featured_ids[ $fi ] = true;
						}
					}
				}
			}
		}

		$generic_prefixes = [ 'hello', 'info', 'admin', 'support', 'noreply', 'no-reply', 'contact', 'office', 'mail', 'system', 'wp-admin' ];
		$has_wp_media_fns = function_exists( 'wp_upload_dir' ) && function_exists( 'rest_url' );

		$items = array_map( static function ( array $r ) use ( $ctx, $media_map, $image_map, $featured_ids, $generic_prefixes, $has_wp_media_fns ): array {
			$sid         = (int) ( $r['id'] ?? 0 );
			$nation_name = (string) ( $r['nation_name'] ?? '' );
			$raw_caption = (string) ( $r['caption_text'] ?? '' );
			$clean_cap   = class_exists( '\EEMTS\Storage\DriveBackupWorker' )
				? \EEMTS\Storage\DriveBackupWorker::clean_extracted_story_text( $raw_caption )
				: $raw_caption;
			$beats_arr   = json_decode( (string) ( $r['structured_beats_json'] ?? '' ), true );
			$doc_author  = is_array( $beats_arr ) ? trim( (string) ( $beats_arr['submittedBy'] ?? '' ) ) : '';
			if ( '' === $doc_author && isset( $r['submitted_by'] ) ) {
				$doc_author = trim( (string) $r['submitted_by'] );
			}
			if ( '' === $doc_author && class_exists( '\EEMTS\Storage\DriveBackupWorker' ) ) {
				$doc_author = \EEMTS\Storage\DriveBackupWorker::extract_submitted_by_from_text( $raw_caption );
			}
			$raw_em       = strtolower( trim( (string) ( $r['created_by_email'] ?? '' ) ) );
			$email_prefix = ( '' !== $raw_em && false !== strpos( $raw_em, '@' ) ) ? trim( explode( '@', $raw_em )[0] ) : '';
			if ( '' !== $doc_author && ! in_array( strtolower( $doc_author ), $generic_prefixes, true ) ) {
				$submitted_by = $doc_author;
			} elseif ( '' !== $email_prefix && ! in_array( $email_prefix, $generic_prefixes, true ) ) {
				$submitted_by = ucwords( str_replace( [ '.', '_', '-' ], ' ', $email_prefix ) );
			} else {
				$submitted_by = 'EE Field Team';
			}

			$story_date_iso = trim( (string) ( $r['story_date'] ?? '' ) );
			if ( '' === $story_date_iso ) {
				$story_date_iso = substr( trim( (string) ( $r['created_at'] ?? '' ) ), 0, 10 );
			}
			$consent_raw = (string) ( $r['consent_status'] ?? 'yes' );
			$consent_lc  = strtolower( $consent_raw );
			$show_media  = 'no' !== $consent_lc || RbacGuard::can_edit_nation( $ctx, $nation_name );
			$cov         = $media_map[ $sid ] ?? null;
			$poster      = $image_map[ $sid ] ?? null;
			$is_video    = is_array( $cov ) && 0 === strpos( strtolower( (string) ( $cov['mime_type'] ?? '' ) ), 'video/' );
			$cover_url   = '';
			$poster_url  = '';
			if ( $show_media && is_array( $cov ) ) {
				$cover_url = $has_wp_media_fns ? LocalMediaStore::client_url( $cov ) : (string) ( $cov['local_url'] ?? '' );
			}
			if ( $show_media && $is_video && is_array( $poster ) ) {
				$poster_url = $has_wp_media_fns ? LocalMediaStore::client_url( $poster ) : (string) ( $poster['local_url'] ?? '' );
			}

			$pid = (int) ( $r['program_id'] ?? 0 );
			return [
				'id'                  => $sid,
				'recordType'          => (string) ( $r['record_type'] ?? '' ),
				'recordCode'          => (string) ( $r['record_code'] ?? '' ),
				'programId'           => $pid,
				'programName'         => (string) ( ( $r['program_name'] ?? '' ) ?: ( $pid > 0 ? 'EE Training' : 'General Field Ministry' ) ),
				'nationId'            => (int) ( $r['nation_id'] ?? 0 ),
				'nationName'          => $nation_name,
				'zoneId'              => (int) ( $r['zone_id'] ?? 0 ),
				'churchId'            => (int) ( $r['church_id'] ?? 0 ),
				'storyTitle'          => (string) ( $r['story_title'] ?? '' ),
				'storyType'           => (string) ( $r['story_type'] ?? '' ),
				'subjectRole'         => (string) ( $r['subject_role'] ?? '' ),
				'storyCategory'       => (string) ( ( $r['story_category'] ?? '' ) ?: 'general' ),
				'storyDate'           => $story_date_iso,
				'locationLabel'       => (string) ( $r['location_label'] ?? '' ),
				'hostChurch'          => (string) ( $r['location_label'] ?? '' ),
				'storyStatus'         => (string) ( ( $r['status'] ?? '' ) ?: 'published' ),
				'directQuote'         => (string) ( $r['direct_quote'] ?? '' ),
				'captionText'         => mb_strlen( $clean_cap, 'UTF-8' ) > 320 ? mb_substr( $clean_cap, 0, 320, 'UTF-8' ) . '...' : $clean_cap,
				'multiplicationDepth' => (int) ( $r['multiplication_depth'] ?? 0 ),
				'consentStatus'       => $consent_raw,
				'consentNotes'        => (string) ( $r['consent_notes'] ?? '' ),
				'coverUrl'            => $cover_url,
				'coverMime'           => is_array( $cov ) ? (string) ( $cov['mime_type'] ?? '' ) : '',
				'posterUrl'           => $poster_url,
				'isFeatured'          => isset( $featured_ids[ $sid ] ) || ! empty( $r['is_featured'] ),
				'submittedBy'         => $submitted_by,
				'createdAt'           => (string) ( $r['created_at'] ?? '' ),
				'customFields'        => CustomFieldRegistry::normalize_custom_fields_map(
					isset( $r['custom_data_json'] ) ? (string) $r['custom_data_json'] : null
				),
			];
		}, $rows );

		return new \WP_REST_Response( [
			'success'    => true,
			'items'      => $items,
			'nextCursor' => $next_cursor,
			'hasMore'    => $has_more,
			'limit'      => $limit,
		], 200 );
	}

	/**
	 * GET /v2/churches
	 */
	public static function handle_paged_churches( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$limit = max( 1, min( self::MAX_LIMIT, (int) ( $request->get_param( 'limit' ) ?: self::DEFAULT_LIMIT ) ) );
		if ( ! isset( $wpdb ) ) {
			return new \WP_REST_Response( [ 'success' => true, 'items' => [], 'nextCursor' => null, 'hasMore' => false, 'limit' => $limit ], 200 );
		}

		$nation = sanitize_text_field( (string) ( $request->get_param( 'nation' ) ?? '' ) );
		$nids   = self::resolve_scoped_nation_ids( $ctx, $nation );
		if ( empty( $nids ) ) {
			return new \WP_REST_Response( [ 'success' => true, 'items' => [], 'nextCursor' => null, 'hasMore' => false, 'limit' => $limit ], 200 );
		}

		$p      = $wpdb->prefix;
		$id_ph  = implode( ',', array_fill( 0, count( $nids ), '%d' ) );
		$where  = [ "c.nation_id IN ({$id_ph})", 'c.is_active = 1' ];
		$params = $nids;
		$sub    = self::subscope_sql_clause( $ctx, 'c.zone_id', 'c.id' );
		if ( '' !== $sub['sql'] ) {
			$where[] = $sub['sql'];
			$params  = array_merge( $params, $sub['params'] );
		}

		$q = trim( sanitize_text_field( (string) ( $request->get_param( 'q' ) ?? '' ) ) );
		if ( '' !== $q ) {
			$like     = '%' . $wpdb->esc_like( $q ) . '%';
			$where[]  = '(c.name LIKE %s OR c.city_town LIKE %s OR c.pastor_name LIKE %s)';
			$params[] = $like;
			$params[] = $like;
			$params[] = $like;
		}
		$cursor = RollupEngine::decode_cursor( (string) ( $request->get_param( 'cursor' ) ?? '' ) );
		if ( null !== $cursor ) {
			$where[]  = '(c.name > %s OR (c.name = %s AND c.id > %d))';
			$params[] = $cursor['sort'];
			$params[] = $cursor['sort'];
			$params[] = $cursor['id'];
		}

		$where_sql = implode( ' AND ', $where );
		$params[]  = $limit + 1;

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- dynamic placeholders match $params.
		$rows = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT c.id, c.nation_id, c.zone_id, c.name, c.denomination, c.city_town,
				        c.latitude, c.longitude, c.pastor_name, c.pastor_phone,
				        c.coord_name, c.coord_phone, c.coord_email, c.source_workshop_code,
				        c.is_active, c.custom_data_json, c.created_at,
				        n.name AS nation_name, COALESCE(z.name, '') AS zone_name
				 FROM {$p}eemts_churches c
				 INNER JOIN {$p}eemts_nations n ON c.nation_id = n.id
				 LEFT JOIN {$p}eemts_zones z ON c.zone_id = z.id
				 WHERE {$where_sql}
				 ORDER BY c.name ASC, c.id ASC
				 LIMIT %d",
				...$params
			),
			ARRAY_A
		);

		$has_more = count( $rows ) > $limit;
		if ( $has_more ) {
			$rows = array_slice( $rows, 0, $limit );
		}
		$last        = ! empty( $rows ) ? end( $rows ) : null;
		$next_cursor = $has_more && is_array( $last )
			? RollupEngine::encode_cursor( (string) ( $last['name'] ?? '' ), (int) ( $last['id'] ?? 0 ) )
			: null;

		$items = array_map( static function ( array $r ): array {
			return [
				'id'                 => (int) ( $r['id'] ?? 0 ),
				'nationId'           => (int) ( $r['nation_id'] ?? 0 ),
				'nation'             => (string) ( $r['nation_name'] ?? '' ),
				'nationName'         => (string) ( $r['nation_name'] ?? '' ),
				'zoneId'             => (int) ( $r['zone_id'] ?? 0 ),
				'zoneName'           => (string) ( $r['zone_name'] ?? '' ),
				'name'               => (string) ( $r['name'] ?? '' ),
				'denomination'       => (string) ( $r['denomination'] ?? '' ),
				'cityTown'           => (string) ( $r['city_town'] ?? '' ),
				'latitude'           => isset( $r['latitude'] ) && '' !== (string) $r['latitude'] ? (float) $r['latitude'] : null,
				'longitude'          => isset( $r['longitude'] ) && '' !== (string) $r['longitude'] ? (float) $r['longitude'] : null,
				'pastorName'         => (string) ( $r['pastor_name'] ?? '' ),
				'pastorPhone'        => (string) ( $r['pastor_phone'] ?? '' ),
				'coordName'          => (string) ( $r['coord_name'] ?? '' ),
				'coordPhone'         => (string) ( $r['coord_phone'] ?? '' ),
				'coordEmail'         => (string) ( $r['coord_email'] ?? '' ),
				'sourceWorkshopCode' => (string) ( $r['source_workshop_code'] ?? '' ),
				'isActive'           => ! isset( $r['is_active'] ) || ! empty( $r['is_active'] ),
				'createdAt'          => (string) ( $r['created_at'] ?? '' ),
				'customFields'       => CustomFieldRegistry::normalize_custom_fields_map(
					isset( $r['custom_data_json'] ) ? (string) $r['custom_data_json'] : null
				),
			];
		}, $rows );

		return new \WP_REST_Response( [
			'success'    => true,
			'items'      => $items,
			'nextCursor' => $next_cursor,
			'hasMore'    => $has_more,
			'limit'      => $limit,
		], 200 );
	}
}
