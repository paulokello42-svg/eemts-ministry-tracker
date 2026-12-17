<?php
namespace EEMTS\Database;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Pre-aggregated monthly ministry rollup engine and O(1) keyset pagination helper (v6.12.0).
 * Keeps Dashboard KPIs, trends, and global rollups sub-15ms even across millions of records.
 */
class RollupEngine {

	public const CACHE_GROUP = 'eemts_rollups_v1';
	public const CACHE_TTL   = 300;

	/**
	 * Extracts YYYY-MM from a date/datetime string; falls back to current UTC month.
	 */
	public static function month_key( ?string $date ): string {
		$raw = trim( (string) $date );
		if ( preg_match( '/^(\d{4}-\d{2})/', $raw, $m ) ) {
			return $m[1];
		}
		return gmdate( 'Y-m' );
	}

	/**
	 * Encodes a (sort_value, row_id) pair into a URL-safe opaque cursor for keyset pagination.
	 */
	public static function encode_cursor( string $sort_value, int $id ): string {
		$json = wp_json_encode( [ 's' => $sort_value, 'i' => max( 0, $id ) ] );
		return rtrim( strtr( base64_encode( (string) $json ), '+/', '-_' ), '=' );
	}

	/**
	 * Decodes an opaque cursor into [sort, id], or null when invalid.
	 *
	 * @return array{sort: string, id: int}|null
	 */
	public static function decode_cursor( string $token ): ?array {
		$token = trim( $token );
		if ( '' === $token || strlen( $token ) > 200 ) {
			return null;
		}
		$pad     = str_repeat( '=', ( 4 - strlen( $token ) % 4 ) % 4 );
		$decoded = base64_decode( strtr( $token . $pad, '-_', '+/' ), true );
		if ( false === $decoded ) {
			return null;
		}
		$data = json_decode( $decoded, true );
		if ( ! is_array( $data ) || ! isset( $data['s'], $data['i'] ) || ! is_numeric( $data['i'] ) ) {
			return null;
		}
		$sort = sanitize_text_field( (string) $data['s'] );
		$id   = (int) $data['i'];
		if ( '' === $sort || $id <= 0 ) {
			return null;
		}
		return [ 'sort' => $sort, 'id' => $id ];
	}

	/**
	 * Recomputes exact totals for one (year_month, nation_id, zone_id, program_id) bucket
	 * and upserts into wp_eemts_rollup_monthly.
	 */
	public static function refresh_bucket( string $ym, int $nation_id, int $zone_id, int $program_id ): void {
		global $wpdb;
		if ( ! isset( $wpdb ) || ! preg_match( '/^\d{4}-\d{2}$/', $ym ) || $nation_id <= 0 ) {
			return;
		}
		$p     = $wpdb->prefix;
		$start = $ym . '-01';
		$end   = gmdate( 'Y-m-t', (int) strtotime( $start . ' 00:00:00 UTC' ) );

		$ws = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT COUNT(id) AS ws_total,
				        SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS ws_completed,
				        SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) AS ws_cancelled,
				        COALESCE(SUM(CASE WHEN status = 'Completed' THEN churches ELSE 0 END), 0) AS ws_churches,
				        COALESCE(SUM(CASE WHEN status = 'Completed' THEN participants_count ELSE 0 END), 0) AS ws_participants,
				        COALESCE(SUM(tb_used), 0) AS ws_tb_used,
				        COALESCE(SUM(ab_used), 0) AS ws_ab_used
				 FROM {$p}eemts_workshops
				 WHERE nation_id = %d AND zone_id = %d AND program_id = %d
				   AND COALESCE(start_date, DATE(created_at)) BETWEEN %s AND %s",
				$nation_id,
				$zone_id,
				$program_id,
				$start,
				$end
			),
			ARRAY_A
		) ?: [];

		$im = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT COUNT(id) AS impl_total,
				        SUM(CASE WHEN status = 'Currently Ongoing' THEN 1 ELSE 0 END) AS impl_ongoing,
				        SUM(CASE WHEN status = 'Graduated' THEN 1 ELSE 0 END) AS impl_graduated,
				        SUM(CASE WHEN status = 'Halted' THEN 1 ELSE 0 END) AS impl_halted,
				        COALESCE(SUM(enrolled_participants), 0) AS impl_enrolled,
				        COALESCE(SUM(CASE WHEN status = 'Graduated' THEN grad_participants ELSE 0 END), 0) AS impl_graduated_pax,
				        COALESCE(SUM(materials_issued), 0) AS impl_materials_issued,
				        COALESCE(SUM(materials_used), 0) AS impl_materials_used
				 FROM {$p}eemts_implementations
				 WHERE nation_id = %d AND zone_id = %d AND program_id = %d
				   AND COALESCE(start_date, DATE(created_at)) BETWEEN %s AND %s",
				$nation_id,
				$zone_id,
				$program_id,
				$start,
				$end
			),
			ARRAY_A
		) ?: [];

		$st = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT COUNT(id) AS stories_total,
				        SUM(CASE WHEN record_type = 'standalone' THEN 1 ELSE 0 END) AS standalone_stories
				 FROM {$p}eemts_stories
				 WHERE nation_id = %d AND zone_id = %d AND program_id = %d
				   AND COALESCE(story_date, DATE(created_at)) BETWEEN %s AND %s",
				$nation_id,
				$zone_id,
				$program_id,
				$start,
				$end
			),
			ARRAY_A
		) ?: [];

		$rollup_table = "{$p}eemts_rollup_monthly";
		$wpdb->query(
			$wpdb->prepare(
				"INSERT INTO {$rollup_table}
				 (`year_month`, nation_id, zone_id, program_id, ws_total, ws_completed, ws_cancelled, ws_churches, ws_participants, ws_tb_used, ws_ab_used,
				  impl_total, impl_ongoing, impl_graduated, impl_halted, impl_enrolled, impl_graduated_pax, impl_materials_issued, impl_materials_used,
				  stories_total, standalone_stories)
				 VALUES (%s, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d)
				 ON DUPLICATE KEY UPDATE
				  ws_total = VALUES(ws_total),
				  ws_completed = VALUES(ws_completed),
				  ws_cancelled = VALUES(ws_cancelled),
				  ws_churches = VALUES(ws_churches),
				  ws_participants = VALUES(ws_participants),
				  ws_tb_used = VALUES(ws_tb_used),
				  ws_ab_used = VALUES(ws_ab_used),
				  impl_total = VALUES(impl_total),
				  impl_ongoing = VALUES(impl_ongoing),
				  impl_graduated = VALUES(impl_graduated),
				  impl_halted = VALUES(impl_halted),
				  impl_enrolled = VALUES(impl_enrolled),
				  impl_graduated_pax = VALUES(impl_graduated_pax),
				  impl_materials_issued = VALUES(impl_materials_issued),
				  impl_materials_used = VALUES(impl_materials_used),
				  stories_total = VALUES(stories_total),
				  standalone_stories = VALUES(standalone_stories)",
				$ym,
				$nation_id,
				$zone_id,
				$program_id,
				(int) ( $ws['ws_total'] ?? 0 ),
				(int) ( $ws['ws_completed'] ?? 0 ),
				(int) ( $ws['ws_cancelled'] ?? 0 ),
				(int) ( $ws['ws_churches'] ?? 0 ),
				(int) ( $ws['ws_participants'] ?? 0 ),
				(int) ( $ws['ws_tb_used'] ?? 0 ),
				(int) ( $ws['ws_ab_used'] ?? 0 ),
				(int) ( $im['impl_total'] ?? 0 ),
				(int) ( $im['impl_ongoing'] ?? 0 ),
				(int) ( $im['impl_graduated'] ?? 0 ),
				(int) ( $im['impl_halted'] ?? 0 ),
				(int) ( $im['impl_enrolled'] ?? 0 ),
				(int) ( $im['impl_graduated_pax'] ?? 0 ),
				(int) ( $im['impl_materials_issued'] ?? 0 ),
				(int) ( $im['impl_materials_used'] ?? 0 ),
				(int) ( $st['stories_total'] ?? 0 ),
				(int) ( $st['standalone_stories'] ?? 0 )
			)
		);
	}

	/**
	 * Discovers distinct active (year_month, nation_id, zone_id, program_id) buckets touched
	 * recently and reconciles them in bounded batches (cron-safe).
	 *
	 * @return array{buckets: int}
	 */
	public static function reconcile_recent( int $months_back = 12, int $max_buckets = 500 ): array {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return [ 'buckets' => 0 ];
		}
		$p      = $wpdb->prefix;
		$cutoff = gmdate( 'Y-m-d', (int) strtotime( "-{$months_back} months" ) );

		$ws_buckets = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DISTINCT LEFT(COALESCE(start_date, DATE(created_at)), 7) AS ym, nation_id, zone_id, program_id
				 FROM {$p}eemts_workshops WHERE updated_at >= %s LIMIT %d",
				$cutoff,
				$max_buckets
			),
			ARRAY_A
		);
		$im_buckets = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DISTINCT LEFT(COALESCE(start_date, DATE(created_at)), 7) AS ym, nation_id, zone_id, program_id
				 FROM {$p}eemts_implementations WHERE updated_at >= %s LIMIT %d",
				$cutoff,
				$max_buckets
			),
			ARRAY_A
		);
		$st_buckets = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DISTINCT LEFT(COALESCE(story_date, DATE(created_at)), 7) AS ym, nation_id, zone_id, program_id
				 FROM {$p}eemts_stories WHERE nation_id > 0 AND updated_at >= %s LIMIT %d",
				$cutoff,
				$max_buckets
			),
			ARRAY_A
		);

		$seen  = [];
		$count = 0;
		foreach ( array_merge( $ws_buckets, $im_buckets, $st_buckets ) as $b ) {
			$ym  = (string) ( $b['ym'] ?? '' );
			$nid = (int) ( $b['nation_id'] ?? 0 );
			$zid = (int) ( $b['zone_id'] ?? 0 );
			$pid = (int) ( $b['program_id'] ?? 0 );
			$key = "{$ym}|{$nid}|{$zid}|{$pid}";
			if ( $nid <= 0 || isset( $seen[ $key ] ) ) {
				continue;
			}
			$seen[ $key ] = true;
			self::refresh_bucket( $ym, $nid, $zid, $pid );
			$count++;
			if ( $count >= $max_buckets ) {
				break;
			}
		}

		return [ 'buckets' => $count ];
	}

	/**
	 * Discovers all distinct (nation_id, year) targets across workshops, implementations, and stories
	 * for chunked background rollup rebuilds.
	 *
	 * @return list<array{nation_id: int, year: int}>
	 */
	public static function get_active_rebuild_targets(): array {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return [];
		}
		$p = $wpdb->prefix;

		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin tables only.
		$ws = (array) $wpdb->get_results(
			"SELECT DISTINCT nation_id, LEFT(COALESCE(start_date, DATE(created_at)), 4) AS yr
			 FROM {$p}eemts_workshops WHERE nation_id > 0",
			ARRAY_A
		);
		$im = (array) $wpdb->get_results(
			"SELECT DISTINCT nation_id, LEFT(COALESCE(start_date, DATE(created_at)), 4) AS yr
			 FROM {$p}eemts_implementations WHERE nation_id > 0",
			ARRAY_A
		);
		$st = (array) $wpdb->get_results(
			"SELECT DISTINCT nation_id, LEFT(COALESCE(story_date, DATE(created_at)), 4) AS yr
			 FROM {$p}eemts_stories WHERE nation_id > 0",
			ARRAY_A
		);
		// phpcs:enable WordPress.DB.PreparedSQL.InterpolatedNotPrepared

		$targets = [];
		foreach ( array_merge( $ws, $im, $st ) as $row ) {
			$nid = (int) ( $row['nation_id'] ?? 0 );
			$yr  = (int) ( $row['yr'] ?? 0 );
			if ( $nid <= 0 || $yr < 1970 || $yr > 2100 ) {
				continue;
			}
			$targets[ "{$nid}:{$yr}" ] = [
				'nation_id' => $nid,
				'year'      => $yr,
			];
		}

		$list = array_values( $targets );
		usort(
			$list,
			static fn ( array $a, array $b ): int => ( $a['nation_id'] <=> $b['nation_id'] ) ?: ( $a['year'] <=> $b['year'] )
		);
		return $list;
	}

	/**
	 * Recomputes all active monthly rollup buckets for one (nation_id, year) slice.
	 */
	public static function rebuild_nation_year( int $nation_id, int $year ): int {
		global $wpdb;
		if ( ! isset( $wpdb ) || $nation_id <= 0 || $year < 1970 || $year > 2100 ) {
			return 0;
		}
		$p     = $wpdb->prefix;
		$start = sprintf( '%04d-01-01', $year );
		$end   = sprintf( '%04d-12-31', $year );

		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin tables only.
		$ws = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DISTINCT LEFT(COALESCE(start_date, DATE(created_at)), 7) AS ym, zone_id, program_id
				 FROM {$p}eemts_workshops
				 WHERE nation_id = %d AND COALESCE(start_date, DATE(created_at)) BETWEEN %s AND %s",
				$nation_id,
				$start,
				$end
			),
			ARRAY_A
		);
		$im = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DISTINCT LEFT(COALESCE(start_date, DATE(created_at)), 7) AS ym, zone_id, program_id
				 FROM {$p}eemts_implementations
				 WHERE nation_id = %d AND COALESCE(start_date, DATE(created_at)) BETWEEN %s AND %s",
				$nation_id,
				$start,
				$end
			),
			ARRAY_A
		);
		$st = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DISTINCT LEFT(COALESCE(story_date, DATE(created_at)), 7) AS ym, zone_id, program_id
				 FROM {$p}eemts_stories
				 WHERE nation_id = %d AND COALESCE(story_date, DATE(created_at)) BETWEEN %s AND %s",
				$nation_id,
				$start,
				$end
			),
			ARRAY_A
		);
		// phpcs:enable WordPress.DB.PreparedSQL.InterpolatedNotPrepared

		$seen  = [];
		$count = 0;
		foreach ( array_merge( $ws, $im, $st ) as $b ) {
			$ym  = (string) ( $b['ym'] ?? '' );
			$zid = (int) ( $b['zone_id'] ?? 0 );
			$pid = (int) ( $b['program_id'] ?? 0 );
			if ( ! preg_match( '/^\d{4}-\d{2}$/', $ym ) ) {
				continue;
			}
			$key = "{$ym}|{$zid}|{$pid}";
			if ( isset( $seen[ $key ] ) ) {
				continue;
			}
			$seen[ $key ] = true;
			self::refresh_bucket( $ym, $nation_id, $zid, $pid );
			++$count;
		}
		return $count;
	}

	/**
	 * Aggregates Dashboard KPIs, monthly trajectory, and per-nation totals straight from
	 * wp_eemts_rollup_monthly with optional WP object caching keyed by data version.
	 *
	 * @param int[] $nation_ids
	 * @param array{year?: string, fromMonth?: string, toMonth?: string, programId?: int} $filters
	 * @return array<string, mixed>
	 */
	public static function query_summary( array $nation_ids, array $filters = [] ): array {
		global $wpdb;
		$nation_ids = array_values( array_unique( array_filter( array_map( 'intval', $nation_ids ), static fn ( int $n ): bool => $n > 0 ) ) );
		if ( empty( $nation_ids ) || ! isset( $wpdb ) ) {
			return [
				'kpis'         => self::empty_kpis(),
				'monthlyTrend' => [],
				'byNation'     => [],
				'byProgram'    => [],
				'source'       => 'rollup',
			];
		}

		$data_ver = (string) get_option( 'eemts_data_version', '1' );
		$cache_k  = 'sum_' . $data_ver . '_' . md5( wp_json_encode( [ $nation_ids, $filters ] ) ?: '' );
		if ( function_exists( 'wp_cache_get' ) ) {
			$cached = wp_cache_get( $cache_k, self::CACHE_GROUP );
			if ( is_array( $cached ) ) {
				return $cached;
			}
		}

		$p      = $wpdb->prefix;
		$id_ph  = implode( ',', array_fill( 0, count( $nation_ids ), '%d' ) );
		$where  = [ "nation_id IN ({$id_ph})" ];
		$params = $nation_ids;

		$year = trim( (string) ( $filters['year'] ?? '' ) );
		if ( preg_match( '/^\d{4}$/', $year ) ) {
			$where[]  = '`year_month` BETWEEN %s AND %s';
			$params[] = $year . '-01';
			$params[] = $year . '-12';
		} else {
			$from = trim( (string) ( $filters['fromMonth'] ?? '' ) );
			$to   = trim( (string) ( $filters['toMonth'] ?? '' ) );
			if ( preg_match( '/^\d{4}-\d{2}$/', $from ) ) {
				$where[]  = '`year_month` >= %s';
				$params[] = $from;
			}
			if ( preg_match( '/^\d{4}-\d{2}$/', $to ) ) {
				$where[]  = '`year_month` <= %s';
				$params[] = $to;
			}
		}

		$pid = (int) ( $filters['programId'] ?? 0 );
		if ( $pid > 0 ) {
			$where[]  = 'program_id = %d';
			$params[] = $pid;
		}

		$where_sql = implode( ' AND ', $where );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- dynamic IN list matches $params.
		$rows = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT `year_month`, nation_id, program_id,
				        SUM(ws_total) AS ws_total, SUM(ws_completed) AS ws_completed, SUM(ws_cancelled) AS ws_cancelled,
				        SUM(ws_churches) AS ws_churches, SUM(ws_participants) AS ws_participants,
				        SUM(ws_tb_used) AS ws_tb_used, SUM(ws_ab_used) AS ws_ab_used,
				        SUM(impl_total) AS impl_total, SUM(impl_ongoing) AS impl_ongoing, SUM(impl_graduated) AS impl_graduated,
				        SUM(impl_halted) AS impl_halted, SUM(impl_enrolled) AS impl_enrolled, SUM(impl_graduated_pax) AS impl_graduated_pax,
				        SUM(stories_total) AS stories_total, SUM(standalone_stories) AS standalone_stories
				 FROM {$p}eemts_rollup_monthly
				 WHERE {$where_sql}
				 GROUP BY `year_month`, nation_id, program_id
				 ORDER BY `year_month` ASC",
				...$params
			),
			ARRAY_A
		);

		$kpis      = self::empty_kpis();
		$by_month  = [];
		$by_nation = [];
		$by_prog   = [];

		foreach ( $rows as $r ) {
			$ym  = (string) ( $r['year_month'] ?? '' );
			$nid = (int) ( $r['nation_id'] ?? 0 );
			$p_i = (int) ( $r['program_id'] ?? 0 );

			foreach ( array_keys( $kpis ) as $k ) {
				$kpis[ $k ] += (int) ( $r[ $k ] ?? 0 );
			}

			if ( '' !== $ym ) {
				if ( ! isset( $by_month[ $ym ] ) ) {
					$by_month[ $ym ] = [
						'yearMonth'        => $ym,
						'wsTotal'          => 0,
						'wsCompleted'      => 0,
						'wsParticipants'   => 0,
						'wsChurches'       => 0,
						'implTotal'        => 0,
						'implOngoing'      => 0,
						'implGraduated'    => 0,
						'implGraduatedPax' => 0,
						'storiesTotal'     => 0,
					];
				}
				$by_month[ $ym ]['wsTotal']          += (int) ( $r['ws_total'] ?? 0 );
				$by_month[ $ym ]['wsCompleted']      += (int) ( $r['ws_completed'] ?? 0 );
				$by_month[ $ym ]['wsParticipants']   += (int) ( $r['ws_participants'] ?? 0 );
				$by_month[ $ym ]['wsChurches']       += (int) ( $r['ws_churches'] ?? 0 );
				$by_month[ $ym ]['implTotal']        += (int) ( $r['impl_total'] ?? 0 );
				$by_month[ $ym ]['implOngoing']      += (int) ( $r['impl_ongoing'] ?? 0 );
				$by_month[ $ym ]['implGraduated']    += (int) ( $r['impl_graduated'] ?? 0 );
				$by_month[ $ym ]['implGraduatedPax'] += (int) ( $r['impl_graduated_pax'] ?? 0 );
				$by_month[ $ym ]['storiesTotal']     += (int) ( $r['stories_total'] ?? 0 );
			}

			if ( $nid > 0 ) {
				if ( ! isset( $by_nation[ $nid ] ) ) {
					$by_nation[ $nid ] = [
						'nationId'         => $nid,
						'nationName'       => '',
						'wsTotal'          => 0,
						'wsCompleted'      => 0,
						'wsChurches'       => 0,
						'wsParticipants'   => 0,
						'implTotal'        => 0,
						'implOngoing'      => 0,
						'implGraduated'    => 0,
						'implGraduatedPax' => 0,
						'storiesTotal'     => 0,
					];
				}
				$by_nation[ $nid ]['wsTotal']          += (int) ( $r['ws_total'] ?? 0 );
				$by_nation[ $nid ]['wsCompleted']      += (int) ( $r['ws_completed'] ?? 0 );
				$by_nation[ $nid ]['wsChurches']       += (int) ( $r['ws_churches'] ?? 0 );
				$by_nation[ $nid ]['wsParticipants']   += (int) ( $r['ws_participants'] ?? 0 );
				$by_nation[ $nid ]['implTotal']        += (int) ( $r['impl_total'] ?? 0 );
				$by_nation[ $nid ]['implOngoing']      += (int) ( $r['impl_ongoing'] ?? 0 );
				$by_nation[ $nid ]['implGraduated']    += (int) ( $r['impl_graduated'] ?? 0 );
				$by_nation[ $nid ]['implGraduatedPax'] += (int) ( $r['impl_graduated_pax'] ?? 0 );
				$by_nation[ $nid ]['storiesTotal']     += (int) ( $r['stories_total'] ?? 0 );
			}

			if ( $p_i > 0 ) {
				if ( ! isset( $by_prog[ $p_i ] ) ) {
					$by_prog[ $p_i ] = [
						'programId'        => $p_i,
						'programName'      => '',
						'wsTotal'          => 0,
						'wsCompleted'      => 0,
						'wsParticipants'   => 0,
						'implTotal'        => 0,
						'implOngoing'      => 0,
						'implGraduated'    => 0,
						'implGraduatedPax' => 0,
					];
				}
				$by_prog[ $p_i ]['wsTotal']          += (int) ( $r['ws_total'] ?? 0 );
				$by_prog[ $p_i ]['wsCompleted']      += (int) ( $r['ws_completed'] ?? 0 );
				$by_prog[ $p_i ]['wsParticipants']   += (int) ( $r['ws_participants'] ?? 0 );
				$by_prog[ $p_i ]['implTotal']        += (int) ( $r['impl_total'] ?? 0 );
				$by_prog[ $p_i ]['implOngoing']      += (int) ( $r['impl_ongoing'] ?? 0 );
				$by_prog[ $p_i ]['implGraduated']    += (int) ( $r['impl_graduated'] ?? 0 );
				$by_prog[ $p_i ]['implGraduatedPax'] += (int) ( $r['impl_graduated_pax'] ?? 0 );
			}
		}

		if ( ! empty( $by_nation ) ) {
			$n_keys = array_keys( $by_nation );
			$n_ph   = implode( ',', array_fill( 0, count( $n_keys ), '%d' ) );
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- dynamic IN list.
			$n_rows = (array) $wpdb->get_results( $wpdb->prepare( "SELECT id, name FROM {$p}eemts_nations WHERE id IN ({$n_ph})", ...$n_keys ), ARRAY_A );
			foreach ( $n_rows as $nr ) {
				$nid = (int) ( $nr['id'] ?? 0 );
				if ( $nid > 0 && isset( $by_nation[ $nid ] ) ) {
					$by_nation[ $nid ]['nationName'] = (string) ( $nr['name'] ?? '' );
				}
			}
		}
		if ( ! empty( $by_prog ) ) {
			$p_keys = array_keys( $by_prog );
			$p_ph   = implode( ',', array_fill( 0, count( $p_keys ), '%d' ) );
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- dynamic IN list.
			$p_rows = (array) $wpdb->get_results( $wpdb->prepare( "SELECT id, name FROM {$p}eemts_programs WHERE id IN ({$p_ph})", ...$p_keys ), ARRAY_A );
			foreach ( $p_rows as $pr ) {
				$pid = (int) ( $pr['id'] ?? 0 );
				if ( $pid > 0 && isset( $by_prog[ $pid ] ) ) {
					$by_prog[ $pid ]['programName'] = (string) ( $pr['name'] ?? '' );
				}
			}
		}

		ksort( $by_month );
		$nation_list = array_values( $by_nation );
		usort(
			$nation_list,
			static fn ( array $a, array $b ): int => ( ( $b['wsParticipants'] + $b['implGraduatedPax'] ) <=> ( $a['wsParticipants'] + $a['implGraduatedPax'] ) ) ?: ( $a['nationId'] <=> $b['nationId'] )
		);
		$prog_list = array_values( $by_prog );
		usort(
			$prog_list,
			static fn ( array $a, array $b ): int => ( ( $b['wsParticipants'] + $b['implGraduatedPax'] ) <=> ( $a['wsParticipants'] + $a['implGraduatedPax'] ) ) ?: ( $a['programId'] <=> $b['programId'] )
		);

		$result = [
			'kpis'         => $kpis,
			'monthlyTrend' => array_values( $by_month ),
			'byNation'     => $nation_list,
			'byProgram'    => $prog_list,
			'source'       => 'rollup',
		];

		if ( function_exists( 'wp_cache_set' ) ) {
			wp_cache_set( $cache_k, $result, self::CACHE_GROUP, self::CACHE_TTL );
		}
		return $result;
	}

	/**
	 * @return array<string, int>
	 */
	private static function empty_kpis(): array {
		return [
			'ws_total'           => 0,
			'ws_completed'       => 0,
			'ws_cancelled'       => 0,
			'ws_churches'        => 0,
			'ws_participants'    => 0,
			'ws_tb_used'         => 0,
			'ws_ab_used'         => 0,
			'impl_total'         => 0,
			'impl_ongoing'       => 0,
			'impl_graduated'     => 0,
			'impl_halted'        => 0,
			'impl_enrolled'      => 0,
			'impl_graduated_pax' => 0,
			'stories_total'      => 0,
			'standalone_stories' => 0,
		];
	}
}
