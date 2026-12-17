<?php
namespace EEMTS\Api\Controllers;

use EEMTS\Api\RestRoutes;
use EEMTS\CustomFields\CustomFieldRegistry;
use EEMTS\Database\RollupEngine;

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

		$filter_nation = trim( $filter_nation );
		if ( '' !== $filter_nation && 'ALL_REGION' !== $filter_nation ) {
			if ( ! $is_unscoped && ! in_array( strtolower( $filter_nation ), array_map( 'strtolower', $allow ), true ) ) {
				return [];
			}
			$nid = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$p}eemts_nations WHERE LOWER(name) = LOWER(%s) LIMIT 1", $filter_nation ) );
			return $nid > 0 ? [ $nid ] : [];
		}

		if ( ! empty( $allow ) ) {
			$ph = implode( ',', array_fill( 0, count( $allow ), '%s' ) );
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- dynamic IN list.
			return array_values( array_filter( array_map( 'intval', (array) $wpdb->get_col( $wpdb->prepare( "SELECT id FROM {$p}eemts_nations WHERE name IN ({$ph})", ...$allow ) ) ) ) );
		}

		return array_values( array_filter( array_map( 'intval', (array) $wpdb->get_col( "SELECT id FROM {$p}eemts_nations WHERE is_active = 1" ) ) ) );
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
		if ( '' !== $if_none && $if_none === $etag ) {
			$not_mod = new \WP_REST_Response( null, 304 );
			$not_mod->header( 'ETag', $etag );
			return $not_mod;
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

		$limit  = max( 1, min( self::MAX_LIMIT, (int) ( $request->get_param( 'limit' ) ?: self::DEFAULT_LIMIT ) ) );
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

		$cursor = RollupEngine::decode_cursor( (string) ( $request->get_param( 'cursor' ) ?? '' ) );
		if ( null !== $cursor ) {
			$where[]  = "(COALESCE(r.start_date, '0000-00-00') < %s OR (COALESCE(r.start_date, '0000-00-00') = %s AND r.id < %d))";
			$params[] = $cursor['sort'];
			$params[] = $cursor['sort'];
			$params[] = $cursor['id'];
		}

		$where_sql = implode( ' AND ', $where );
		$params[]  = $limit + 1;

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- placeholders match $params.
		$rows = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT r.*, n.name AS nation_name, pr.name AS program_name,
				        COALESCE(r.start_date, '0000-00-00') AS cursor_date
				 FROM {$table} r
				 INNER JOIN {$p}eemts_nations n ON r.nation_id = n.id
				 LEFT JOIN {$p}eemts_programs pr ON r.program_id = pr.id
				 WHERE {$where_sql}
				 ORDER BY cursor_date DESC, r.id DESC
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
			? RollupEngine::encode_cursor( (string) ( $last['cursor_date'] ?? '0000-00-00' ), (int) ( $last['id'] ?? 0 ) )
			: null;

		$items = array_map( static function ( array $r ): array {
			unset( $r['cursor_date'] );
			$r['customFields'] = CustomFieldRegistry::normalize_custom_fields_map(
				isset( $r['custom_data_json'] ) ? (string) $r['custom_data_json'] : null
			);
			return $r;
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
	 * GET /v2/stories
	 */
	public static function handle_paged_stories( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$limit  = max( 1, min( self::MAX_LIMIT, (int) ( $request->get_param( 'limit' ) ?: self::DEFAULT_LIMIT ) ) );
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
		$cursor = RollupEngine::decode_cursor( (string) ( $request->get_param( 'cursor' ) ?? '' ) );
		if ( null !== $cursor ) {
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
				"SELECT s.id, s.record_type, s.record_code, s.program_id, s.nation_id, s.story_title, s.story_type,
				        s.story_category, s.story_date, s.location_label, s.status, s.direct_quote, s.consent_status, s.created_at,
				        n.name AS nation_name
				 FROM {$p}eemts_stories s
				 INNER JOIN {$p}eemts_nations n ON s.nation_id = n.id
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

		$items = array_map( static function ( array $r ): array {
			$r['customFields'] = CustomFieldRegistry::normalize_custom_fields_map(
				isset( $r['custom_data_json'] ) ? (string) $r['custom_data_json'] : null
			);
			return $r;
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

		$limit  = max( 1, min( self::MAX_LIMIT, (int) ( $request->get_param( 'limit' ) ?: self::DEFAULT_LIMIT ) ) );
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
				"SELECT c.*, n.name AS nation_name
				 FROM {$p}eemts_churches c
				 INNER JOIN {$p}eemts_nations n ON c.nation_id = n.id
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
			$r['customFields'] = CustomFieldRegistry::normalize_custom_fields_map(
				isset( $r['custom_data_json'] ) ? (string) $r['custom_data_json'] : null
			);
			return $r;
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
