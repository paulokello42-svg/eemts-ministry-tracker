<?php
namespace EEMTS\Api\Controllers;

use EEMTS\Api\StoryExportKeyManager;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Geography\WorldNations;
use EEMTS\Logging\SystemLogger;
use EEMTS\Storage\DriveBackupWorker;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Read-only External Story Export API (`GET /eemts/v1/stories/export`).
 * Authenticates via dedicated encrypted API keys, enforces strict publication and consent
 * exclusions, applies IP and per-key rate limits, and exports hierarchical or flat JSON.
 */
class StoryExportController {

	public const DEFAULT_PER_PAGE   = 50;
	public const MAX_PER_PAGE       = 200;
	public const IP_FAIL_LIMIT      = 30;
	public const KEY_RATE_LIMIT     = 60;
	public const RATE_WINDOW_SECS   = 60;

	/**
	 * GET /eemts/v1/stories/export
	 */
	public static function handle_export( \WP_REST_Request $request ): \WP_REST_Response {
		$ip = class_exists( SessionManager::class ) ? SessionManager::client_ip() : 'unknown';

		// Reject API keys passed in the query string to prevent access-log / proxy leakage.
		$query_api_key = $request->get_param( 'api_key' );
		if ( null !== $query_api_key && '' !== trim( (string) $query_api_key ) ) {
			return self::handle_auth_failure( $ip, 'query_string_key_rejected', 'API keys must not be passed in the query string. Use Authorization: Bearer <key> or X-EEMTS-API-Key.' );
		}

		$provided_key = self::extract_api_key( $request );
		if ( '' === $provided_key ) {
			return self::handle_auth_failure( $ip, 'missing_api_key', 'Missing Story Export API key. Provide Authorization: Bearer <key> or X-EEMTS-API-Key.' );
		}

		$key_meta = StoryExportKeyManager::verify_key( $provided_key );
		if ( null === $key_meta ) {
			return self::handle_auth_failure( $ip, 'invalid_or_revoked_api_key', 'Invalid or revoked Story Export API key.' );
		}

		// Per-key rate limit (default 60 requests per 60s window, filterable via eemts_story_export_rate_limit).
		$key_limit = self::KEY_RATE_LIMIT;
		if ( function_exists( 'apply_filters' ) ) {
			$key_limit = (int) apply_filters( 'eemts_story_export_rate_limit', $key_limit, $key_meta );
		}
		if ( $key_limit > 0 ) {
			$retry_after = self::consume_rate_limit_slot( 'eemts_sx_key_rl_' . md5( $key_meta['id'] ), $key_limit, self::RATE_WINDOW_SECS );
			if ( $retry_after > 0 ) {
				return self::with_security_headers(
					new \WP_REST_Response(
						[
							'success'    => false,
							'error'      => 'Story Export API rate limit exceeded. Please retry later.',
							'retryAfter' => $retry_after,
						],
						429
					),
					$retry_after
				);
			}
		}

		// Parse and validate query parameters.
		$raw_format = (string) ( $request->get_param( 'format' ) ?? 'tree' );
		$format     = '' === trim( $raw_format ) ? 'tree' : strtolower( sanitize_key( $raw_format ) );
		if ( ! in_array( $format, [ 'tree', 'flat' ], true ) ) {
			return self::error_response( 'Invalid format parameter. Allowed values: tree, flat.', 400 );
		}

		$raw_category = (string) ( $request->get_param( 'category' ) ?? '' );
		$category     = '' === trim( $raw_category ) ? '' : strtolower( sanitize_key( $raw_category ) );
		if ( '' !== $category && ! in_array( $category, [ 'workshop', 'implementation', 'standalone' ], true ) ) {
			return self::error_response( 'Invalid category parameter. Allowed values: workshop, implementation, standalone.', 400 );
		}

		$continent = trim( sanitize_text_field( (string) ( $request->get_param( 'continent' ) ?? '' ) ) );
		$region    = trim( sanitize_text_field( (string) ( $request->get_param( 'region' ) ?? '' ) ) );
		$nation    = trim( sanitize_text_field( (string) ( $request->get_param( 'nation' ) ?? '' ) ) );
		$program   = trim( sanitize_text_field( (string) ( $request->get_param( 'program' ) ?? '' ) ) );

		$date_from = trim( sanitize_text_field( (string) ( $request->get_param( 'date_from' ) ?? '' ) ) );
		if ( '' !== $date_from && ! self::is_valid_ymd( $date_from ) ) {
			return self::error_response( 'Invalid date_from parameter. Expected YYYY-MM-DD.', 400 );
		}

		$date_to = trim( sanitize_text_field( (string) ( $request->get_param( 'date_to' ) ?? '' ) ) );
		if ( '' !== $date_to && ! self::is_valid_ymd( $date_to ) ) {
			return self::error_response( 'Invalid date_to parameter. Expected YYYY-MM-DD.', 400 );
		}

		$since_raw  = trim( sanitize_text_field( (string) ( $request->get_param( 'since' ) ?? '' ) ) );
		$since_spec = null;
		if ( '' !== $since_raw ) {
			$since_spec = self::parse_since_param( $since_raw );
			if ( null === $since_spec ) {
				return self::error_response( 'Invalid since parameter. Expected YYYY-MM-DD or ISO-8601 datetime.', 400 );
			}
		}

		$page     = max( 1, (int) ( $request->get_param( 'page' ) ?: 1 ) );
		$per_page_param = $request->get_param( 'per_page' );
		$per_page = null !== $per_page_param && '' !== (string) $per_page_param
			? max( 1, min( self::MAX_PER_PAGE, (int) $per_page_param ) )
			: self::DEFAULT_PER_PAGE;

		$active_filters = [
			'continent' => $continent,
			'region'    => $region,
			'nation'    => $nation,
			'category'  => $category,
			'program'   => $program,
			'date_from' => $date_from,
			'date_to'   => $date_to,
			'since'     => $since_raw,
		];

		$result = self::query_stories( $active_filters, $since_spec, $page, $per_page );
		$total  = $result['total'];
		$rows   = $result['rows'];

		$world_meta = self::build_world_lookups();
		$stories    = self::hydrate_stories( $rows, $world_meta );

		$total_pages = $total > 0 ? (int) ceil( $total / $per_page ) : 0;
		$has_more    = $page < $total_pages;
		$pagination  = [
			'page'       => $page,
			'perPage'    => $per_page,
			'total'      => $total,
			'totalPages' => $total_pages,
			'hasMore'    => $has_more,
		];

		self::log_export_success( $key_meta, $active_filters, count( $stories ) );

		$payload = [
			'success'     => true,
			'format'      => $format,
			'generatedAt' => gmdate( 'c' ),
			'pagination'  => $pagination,
			'filters'     => $active_filters,
		];

		if ( 'flat' === $format ) {
			$payload['stories'] = array_map(
				static function ( array $item ): array {
					$story              = $item['story'];
					$story['continent'] = $item['geo']['continentName'];
					$story['region']    = $item['geo']['regionName'];
					$story['nation']    = $item['geo']['nationName'];
					$story['iso2']      = $item['geo']['iso2'];
					return $story;
				},
				$stories
			);
		} else {
			$payload['global'] = self::build_tree( $stories );
		}

		return self::with_security_headers( new \WP_REST_Response( $payload, 200 ) );
	}

	/**
	 * Extracts Bearer token (with Apache/FastCGI $_SERVER fallbacks) or X-EEMTS-API-Key header.
	 */
	public static function extract_api_key( \WP_REST_Request $request ): string {
		$auth_header = trim( (string) $request->get_header( 'authorization' ) );
		if ( '' === $auth_header && ! empty( $_SERVER['HTTP_AUTHORIZATION'] ) ) {
			$auth_header = trim( sanitize_text_field( wp_unslash( (string) $_SERVER['HTTP_AUTHORIZATION'] ) ) );
		}
		if ( '' === $auth_header && ! empty( $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ) ) {
			$auth_header = trim( sanitize_text_field( wp_unslash( (string) $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ) ) );
		}
		if ( '' !== $auth_header && 1 === preg_match( '/^Bearer\s+(.+)$/i', $auth_header, $m ) ) {
			return trim( (string) $m[1] );
		}

		$header_key = trim( (string) $request->get_header( 'X-EEMTS-API-Key' ) );
		return $header_key;
	}

	private static function handle_auth_failure( string $ip, string $reason, string $message ): \WP_REST_Response {
		$retry_after = self::consume_rate_limit_slot( 'eemts_sx_ip_rl_' . md5( $ip ), self::IP_FAIL_LIMIT, self::RATE_WINDOW_SECS );
		if ( $retry_after > 0 ) {
			return self::with_security_headers(
				new \WP_REST_Response(
					[
						'success'    => false,
						'error'      => 'Too many failed authentication attempts. Please retry later.',
						'retryAfter' => $retry_after,
					],
					429
				),
				$retry_after
			);
		}

		if ( class_exists( SystemLogger::class ) ) {
			SystemLogger::caution(
				'story_export',
				'Story Export API authentication failed.',
				[
					'reason' => $reason,
					'ip'     => $ip,
				]
			);
		}

		global $wpdb;
		if ( isset( $wpdb ) && class_exists( RbacGuard::class ) && function_exists( 'current_time' ) && function_exists( 'wp_kses_post' ) ) {
			RbacGuard::log_audit(
				'',
				'Story Export API',
				'External API Key',
				'STORY_EXPORT_AUTH_FAILED',
				wp_json_encode( [ 'reason' => $reason, 'ip' => $ip ] ) ?: ''
			);
		}

		return self::error_response( $message, 401 );
	}

	/**
	 * Fixed-window rate limiter using transients; returns Retry-After seconds (>0) when exceeded, else 0.
	 */
	private static function consume_rate_limit_slot( string $prefix, int $limit, int $window_secs ): int {
		if ( ! function_exists( 'get_transient' ) || ! function_exists( 'set_transient' ) ) {
			return 0;
		}
		$now    = time();
		$bucket = (int) floor( $now / $window_secs );
		$key    = $prefix . '_' . $bucket;
		$count  = (int) get_transient( $key );
		if ( $count >= $limit ) {
			return max( 1, ( $bucket + 1 ) * $window_secs - $now );
		}
		set_transient( $key, $count + 1, $window_secs );
		return 0;
	}

	private static function error_response( string $message, int $status ): \WP_REST_Response {
		return self::with_security_headers(
			new \WP_REST_Response(
				[
					'success' => false,
					'error'   => $message,
				],
				$status
			)
		);
	}

	private static function with_security_headers( \WP_REST_Response $response, int $retry_after = 0 ): \WP_REST_Response {
		$response->header( 'Cache-Control', 'no-store' );
		$response->header( 'X-Content-Type-Options', 'nosniff' );
		if ( $retry_after > 0 ) {
			$response->header( 'Retry-After', (string) $retry_after );
		}
		return $response;
	}

	private static function is_valid_ymd( string $value ): bool {
		if ( 1 !== preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', $value, $m ) ) {
			return false;
		}
		return checkdate( (int) $m[2], (int) $m[3], (int) $m[1] );
	}

	/**
	 * Parses `since` as either a date (`YYYY-MM-DD`) or ISO-8601 datetime normalized to UTC `Y-m-d H:i:s`.
	 *
	 * @return array{mode: 'date'|'datetime', value: string}|null
	 */
	private static function parse_since_param( string $raw ): ?array {
		if ( self::is_valid_ymd( $raw ) ) {
			return [ 'mode' => 'date', 'value' => $raw ];
		}
		if ( 1 !== preg_match( '/^(\d{4})-(\d{2})-(\d{2})[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/i', $raw, $m ) ) {
			return null;
		}
		if ( ! checkdate( (int) $m[2], (int) $m[3], (int) $m[1] ) ) {
			return null;
		}
		try {
			$dt = new \DateTimeImmutable( $raw, new \DateTimeZone( 'UTC' ) );
		} catch ( \Throwable $e ) {
			return null;
		}
		return [
			'mode'  => 'datetime',
			'value' => $dt->setTimezone( new \DateTimeZone( 'UTC' ) )->format( 'Y-m-d H:i:s' ),
		];
	}

	/**
	 * @param array<string, string>                         $filters
	 * @param array{mode: 'date'|'datetime', value: string}|null $since_spec
	 * @return array{total: int, rows: list<array<string, mixed>>}
	 */
	private static function query_stories( array $filters, ?array $since_spec, int $page, int $per_page ): array {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return [ 'total' => 0, 'rows' => [] ];
		}
		$p        = $wpdb->prefix;
		$eff_date = 'COALESCE(s.story_date, w.start_date, im.start_date, DATE(s.created_at))';

		// Strict exclusion rules: no drafts/archived, no unsubmitted events, no Internal Only (consent_status = 'no').
		$where = [
			"s.status NOT IN ('draft', 'archived')",
			"(
				(s.record_type = 'standalone' AND s.status = 'published')
				OR (s.record_type = 'workshop' AND (s.status = 'published' OR s.status = '') AND w.id IS NOT NULL AND w.status = 'Completed')
				OR (s.record_type = 'implementation' AND (s.status = 'published' OR s.status = '') AND im.id IS NOT NULL AND im.status IN ('Graduated', 'Completed'))
			)",
			"LOWER(COALESCE(s.consent_status, '')) <> 'no'",
			"(LOWER(COALESCE(s.consent_status, '')) IN ('yes', 'context', 'conditional') OR (COALESCE(s.consent_status, '') = '' AND s.safeguarding_confirmed = 1))",
		];
		$params = [];

		if ( '' !== $filters['category'] ) {
			$where[]  = 's.record_type = %s';
			$params[] = $filters['category'];
		}

		if ( '' !== $filters['program'] ) {
			$prog = $filters['program'];
			if ( ctype_digit( $prog ) && (int) $prog > 0 ) {
				$where[]  = 'COALESCE(NULLIF(s.program_id, 0), w.program_id, im.program_id, 0) = %d';
				$params[] = (int) $prog;
			} else {
				$where[]  = "(LOWER(COALESCE(pr.code_prefix, '')) = LOWER(%s) OR LOWER(COALESCE(pr.name, '')) = LOWER(%s))";
				$params[] = $prog;
				$params[] = $prog;
			}
		}

		if ( '' !== $filters['region'] ) {
			$where[]  = "LOWER(COALESCE(r.name, '')) = LOWER(%s)";
			$params[] = $filters['region'];
		}

		if ( '' !== $filters['nation'] ) {
			$nat_candidates = self::nation_filter_candidates( $filters['nation'] );
			$n_ph           = implode( ',', array_fill( 0, count( $nat_candidates ), '%s' ) );
			$where[]        = "(LOWER(COALESCE(n.name, '')) IN ({$n_ph}) OR LOWER(COALESCE(n.iso_code, '')) IN ({$n_ph}))";
			$params         = array_merge( $params, $nat_candidates, $nat_candidates );
		}

		if ( '' !== $filters['continent'] ) {
			$cont_filter = self::continent_filter_clauses( $filters['continent'] );
			$c_ph        = implode( ',', array_fill( 0, count( $cont_filter['continent_names'] ), '%s' ) );
			if ( ! empty( $cont_filter['fallback_nations'] ) ) {
				$fn_ph   = implode( ',', array_fill( 0, count( $cont_filter['fallback_nations'] ), '%s' ) );
				$where[] = "(LOWER(COALESCE(c.name, '')) IN ({$c_ph}) OR LOWER(COALESCE(c.slug, '')) IN ({$c_ph}) OR (COALESCE(c.name, '') = '' AND LOWER(COALESCE(n.name, '')) IN ({$fn_ph})))";
				$params  = array_merge( $params, $cont_filter['continent_names'], $cont_filter['continent_names'], $cont_filter['fallback_nations'] );
			} else {
				$where[] = "(LOWER(COALESCE(c.name, '')) IN ({$c_ph}) OR LOWER(COALESCE(c.slug, '')) IN ({$c_ph}))";
				$params  = array_merge( $params, $cont_filter['continent_names'], $cont_filter['continent_names'] );
			}
		}

		if ( '' !== $filters['date_from'] ) {
			$where[]  = "{$eff_date} >= %s";
			$params[] = $filters['date_from'];
		}
		if ( '' !== $filters['date_to'] ) {
			$where[]  = "{$eff_date} <= %s";
			$params[] = $filters['date_to'];
		}
		if ( null !== $since_spec ) {
			if ( 'datetime' === $since_spec['mode'] ) {
				$where[]  = 's.updated_at >= %s';
				$params[] = $since_spec['value'];
			} else {
				$where[]  = "{$eff_date} >= %s";
				$params[] = $since_spec['value'];
			}
		}

		$joins = "FROM {$p}eemts_stories s
			LEFT JOIN {$p}eemts_workshops w
			       ON s.record_type = 'workshop' AND w.code = s.record_code
			LEFT JOIN {$p}eemts_implementations im
			       ON s.record_type = 'implementation' AND im.code = s.record_code
			LEFT JOIN {$p}eemts_nations n
			       ON n.id = COALESCE(NULLIF(s.nation_id, 0), w.nation_id, im.nation_id, 0)
			LEFT JOIN {$p}eemts_continents c
			       ON n.continent_id = c.id
			LEFT JOIN {$p}eemts_regions r
			       ON n.region_id = r.id
			LEFT JOIN {$p}eemts_programs pr
			       ON pr.id = COALESCE(NULLIF(s.program_id, 0), w.program_id, im.program_id, 0)";

		$where_sql = implode( ' AND ', $where );
		$count_sql = "SELECT COUNT(*) {$joins} WHERE {$where_sql}";
		// phpcs:disable WordPress.DB.PreparedSQL.NotPrepared, WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare, WordPress.DB.PreparedSQLPlaceholders.ReplacementsWrongNumber -- internal plugin table joins and validated dynamic placeholders.
		if ( empty( $params ) ) {
			$total = (int) $wpdb->get_var( $count_sql );
		} else {
			$total = (int) $wpdb->get_var( $wpdb->prepare( $count_sql, ...$params ) );
		}

		$offset      = ( $page - 1 ) * $per_page;
		$data_params = array_merge( $params, [ $per_page, $offset ] );
		$rows        = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT s.id, s.record_type, s.record_code, s.program_id, s.nation_id, s.zone_id, s.church_id,
				        s.story_date, s.location_label, s.story_category, s.status, s.story_title, s.story_type,
				        s.subject_role, s.direct_quote, s.caption_text, s.multiplication_depth,
				        s.structured_beats_json, s.consent_status, s.consent_notes, s.safeguarding_confirmed,
				        s.created_by_email, s.created_at, s.updated_at,
				        {$eff_date} AS effective_date,
				        COALESCE(NULLIF(s.nation_id, 0), w.nation_id, im.nation_id, 0) AS eff_nation_id,
				        COALESCE(NULLIF(s.program_id, 0), w.program_id, im.program_id, 0) AS eff_program_id,
				        COALESCE(w.host, '') AS w_host,
				        COALESCE(w.location, '') AS w_location,
				        COALESCE(w.status, '') AS w_status,
				        COALESCE(w.start_date, '') AS w_start_date,
				        COALESCE(w.end_date, '') AS w_end_date,
				        COALESCE(im.church, '') AS im_church,
				        COALESCE(im.location, '') AS im_location,
				        COALESCE(im.status, '') AS im_status,
				        COALESCE(im.start_date, '') AS im_start_date,
				        COALESCE(im.grad_date, '') AS im_grad_date,
				        COALESCE(n.name, '') AS nation_name,
				        COALESCE(n.iso_code, '') AS nation_iso_code,
				        COALESCE(n.continent_id, 0) AS continent_id,
				        COALESCE(c.name, '') AS continent_name,
				        COALESCE(c.slug, '') AS continent_slug,
				        COALESCE(n.region_id, 0) AS region_id,
				        COALESCE(r.name, '') AS region_name,
				        COALESCE(pr.name, '') AS program_name,
				        COALESCE(pr.code_prefix, '') AS program_prefix,
				        COALESCE(pr.category, '') AS program_category
				 {$joins}
				 WHERE {$where_sql}
				 ORDER BY {$eff_date} DESC, s.id DESC
				 LIMIT %d OFFSET %d",
				...$data_params
			),
			ARRAY_A
		);
		// phpcs:enable WordPress.DB.PreparedSQL.NotPrepared, WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare, WordPress.DB.PreparedSQLPlaceholders.ReplacementsWrongNumber

		$safe_rows = [];
		foreach ( $rows as $row ) {
			if ( is_array( $row ) && self::is_exportable_story_row( $row ) ) {
				$safe_rows[] = $row;
			}
		}

		return [
			'total' => $total,
			'rows'  => $safe_rows,
		];
	}

	/**
	 * Defense-in-depth PHP guard enforcing publication, submitted-event, and consent exclusions.
	 *
	 * @param array<string, mixed> $row
	 */
	private static function is_exportable_story_row( array $row ): bool {
		$status = strtolower( trim( (string) ( $row['status'] ?? '' ) ) );
		if ( in_array( $status, [ 'draft', 'archived' ], true ) ) {
			return false;
		}
		$rtype = strtolower( trim( (string) ( $row['record_type'] ?? '' ) ) );
		if ( 'standalone' === $rtype ) {
			if ( 'published' !== $status ) {
				return false;
			}
		} elseif ( 'workshop' === $rtype ) {
			if ( 'published' !== $status && '' !== $status ) {
				return false;
			}
			if ( 'Completed' !== trim( (string) ( $row['w_status'] ?? '' ) ) ) {
				return false;
			}
		} elseif ( 'implementation' === $rtype ) {
			if ( 'published' !== $status && '' !== $status ) {
				return false;
			}
			if ( ! in_array( trim( (string) ( $row['im_status'] ?? '' ) ), [ 'Graduated', 'Completed' ], true ) ) {
				return false;
			}
		} else {
			return false;
		}

		$consent = strtolower( trim( (string) ( $row['consent_status'] ?? '' ) ) );
		if ( 'no' === $consent ) {
			return false;
		}
		if ( ! in_array( $consent, [ 'yes', 'context', 'conditional' ], true ) ) {
			if ( '' !== $consent || 1 !== (int) ( $row['safeguarding_confirmed'] ?? 0 ) ) {
				return false;
			}
		}
		return true;
	}

	/**
	 * @return list<string>
	 */
	private static function nation_filter_candidates( string $nation ): array {
		$needle = strtolower( trim( $nation ) );
		$cands  = [ $needle ];
		foreach ( WorldNations::all() as $wn ) {
			$wn_name = strtolower( trim( (string) ( $wn['name'] ?? '' ) ) );
			$wn_iso2 = strtolower( trim( (string) ( $wn['iso2'] ?? '' ) ) );
			$wn_iso3 = strtolower( trim( (string) ( $wn['iso3'] ?? '' ) ) );
			if ( $needle === $wn_name || $needle === $wn_iso2 || $needle === $wn_iso3 ) {
				$cands[] = $wn_name;
				$cands[] = $wn_iso2;
				$cands[] = $wn_iso3;
			}
		}
		return array_values( array_unique( array_filter( $cands, static fn ( string $s ): bool => '' !== $s ) ) );
	}

	/**
	 * @return array{continent_names: list<string>, fallback_nations: list<string>}
	 */
	private static function continent_filter_clauses( string $continent ): array {
		$slug_to_name = [
			'africa'        => 'Africa',
			'asia'          => 'Asia',
			'eurasia'       => 'Eurasia',
			'europe'        => 'Europe',
			'latin-america' => 'Latin America',
			'south-america' => 'Latin America',
			'north-america' => 'North America',
			'oceania'       => 'Oceania',
		];
		$low   = strtolower( trim( $continent ) );
		$canon = $slug_to_name[ $low ] ?? trim( $continent );
		if ( 'south america' === strtolower( $canon ) ) {
			$canon = 'Latin America';
		}

		$names = [ strtolower( $canon ), strtolower( str_replace( ' ', '-', $canon ) ) ];
		if ( 'latin america' === strtolower( $canon ) ) {
			$names[] = 'south america';
			$names[] = 'south-america';
		}

		$fallback_nations = [];
		foreach ( WorldNations::all() as $wn ) {
			if ( 0 === strcasecmp( (string) ( $wn['continent'] ?? '' ), $canon ) ) {
				$fallback_nations[] = strtolower( trim( (string) ( $wn['name'] ?? '' ) ) );
			}
		}

		return [
			'continent_names'  => array_values( array_unique( $names ) ),
			'fallback_nations' => array_values( array_unique( $fallback_nations ) ),
		];
	}

	/**
	 * @return array{by_name: array<string, array{iso2: string, continent: string}>, iso3_to_iso2: array<string, string>}
	 */
	private static function build_world_lookups(): array {
		$by_name      = [];
		$iso3_to_iso2 = [];
		foreach ( WorldNations::all() as $wn ) {
			$nkey             = strtolower( trim( (string) ( $wn['name'] ?? '' ) ) );
			$iso2             = strtoupper( (string) ( $wn['iso2'] ?? '' ) );
			$iso3             = strtoupper( (string) ( $wn['iso3'] ?? '' ) );
			$by_name[ $nkey ] = [
				'iso2'      => $iso2,
				'continent' => (string) ( $wn['continent'] ?? '' ),
			];
			if ( '' !== $iso3 && '' !== $iso2 ) {
				$iso3_to_iso2[ $iso3 ] = $iso2;
			}
		}
		return [
			'by_name'      => $by_name,
			'iso3_to_iso2' => $iso3_to_iso2,
		];
	}

	/**
	 * Hydrates media (strictly omitting local_path/local_url), featured status, and geo hierarchy.
	 *
	 * @param list<array<string, mixed>>                                                                        $rows
	 * @param array{by_name: array<string, array{iso2: string, continent: string}>, iso3_to_iso2: array<string, string>} $world_meta
	 * @return list<array{story: array<string, mixed>, geo: array<string, mixed>}>
	 */
	private static function hydrate_stories( array $rows, array $world_meta ): array {
		global $wpdb;
		if ( empty( $rows ) ) {
			return [];
		}

		$story_ids    = array_values( array_filter( array_map( static fn ( array $r ): int => (int) ( $r['id'] ?? 0 ), $rows ) ) );
		$media_by_sid = [];
		$featured_ids = [];

		if ( isset( $wpdb ) && ! empty( $story_ids ) ) {
			$p    = $wpdb->prefix;
			$s_ph = implode( ',', array_fill( 0, count( $story_ids ), '%d' ) );
			// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- internal plugin table and dynamic IN list.
			$m_rows = (array) $wpdb->get_results(
				$wpdb->prepare(
					"SELECT id, story_id, file_name, mime_type, file_size, photo_caption, is_cover, width, height, drive_file_id
					 FROM {$p}eemts_story_media
					 WHERE story_id IN ({$s_ph})
					 ORDER BY is_cover DESC, id ASC",
					...$story_ids
				),
				ARRAY_A
			);
			// phpcs:enable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
			foreach ( $m_rows as $mr ) {
				$sid = (int) ( $mr['story_id'] ?? 0 );
				if ( $sid <= 0 ) {
					continue;
				}
				$media_by_sid[ $sid ][] = [
					'id'          => (int) ( $mr['id'] ?? 0 ),
					'fileName'    => (string) ( $mr['file_name'] ?? '' ),
					'mimeType'    => (string) ( $mr['mime_type'] ?? '' ),
					'fileSize'    => (int) ( $mr['file_size'] ?? 0 ),
					'width'       => (int) ( $mr['width'] ?? 0 ),
					'height'      => (int) ( $mr['height'] ?? 0 ),
					'isCover'     => ! empty( $mr['is_cover'] ),
					'caption'     => (string) ( $mr['photo_caption'] ?? '' ),
					'driveFileId' => (string) ( $mr['drive_file_id'] ?? '' ),
				];
			}

			// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin table only.
			$prof_rows = (array) $wpdb->get_results(
				"SELECT featured_story_ids_json FROM {$p}eemts_scope_profiles WHERE featured_story_ids_json IS NOT NULL AND featured_story_ids_json <> ''",
				ARRAY_A
			);
			// phpcs:enable WordPress.DB.PreparedSQL.InterpolatedNotPrepared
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
		$out              = [];

		foreach ( $rows as $r ) {
			$sid         = (int) ( $r['id'] ?? 0 );
			$rtype       = (string) ( $r['record_type'] ?? '' );
			$rcode       = (string) ( $r['record_code'] ?? '' );
			$raw_caption = (string) ( $r['caption_text'] ?? '' );
			$narrative   = class_exists( DriveBackupWorker::class )
				? DriveBackupWorker::clean_extracted_story_text( $raw_caption )
				: trim( $raw_caption );

			$beats_arr  = json_decode( (string) ( $r['structured_beats_json'] ?? '' ), true );
			$doc_author = is_array( $beats_arr ) ? trim( (string) ( $beats_arr['submittedBy'] ?? '' ) ) : '';
			if ( '' === $doc_author && class_exists( DriveBackupWorker::class ) ) {
				$doc_author = DriveBackupWorker::extract_submitted_by_from_text( $raw_caption );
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

			$eff_date = trim( (string) ( $r['effective_date'] ?? '' ) );
			if ( '' === $eff_date ) {
				$eff_date = trim( (string) ( $r['story_date'] ?? '' ) );
			}
			if ( '' === $eff_date ) {
				$eff_date = 'workshop' === $rtype ? trim( (string) ( $r['w_start_date'] ?? '' ) ) : trim( (string) ( $r['im_start_date'] ?? '' ) );
			}
			if ( '' === $eff_date ) {
				$eff_date = substr( trim( (string) ( $r['created_at'] ?? '' ) ), 0, 10 );
			}

			if ( 'workshop' === $rtype ) {
				$event = [
					'code'      => $rcode,
					'type'      => 'workshop',
					'title'     => (string) ( $r['w_host'] ?? '' ),
					'location'  => (string) ( ( $r['w_location'] ?? '' ) ?: ( $r['location_label'] ?? '' ) ),
					'status'    => (string) ( $r['w_status'] ?? '' ),
					'startDate' => (string) ( $r['w_start_date'] ?? '' ),
					'endDate'   => (string) ( $r['w_end_date'] ?? '' ),
				];
			} elseif ( 'implementation' === $rtype ) {
				$event = [
					'code'      => $rcode,
					'type'      => 'implementation',
					'title'     => (string) ( $r['im_church'] ?? '' ),
					'location'  => (string) ( ( $r['im_location'] ?? '' ) ?: ( $r['location_label'] ?? '' ) ),
					'status'    => (string) ( $r['im_status'] ?? '' ),
					'startDate' => (string) ( $r['im_start_date'] ?? '' ),
					'endDate'   => (string) ( $r['im_grad_date'] ?? '' ),
				];
			} else {
				$event = [
					'code'      => $rcode,
					'type'      => 'standalone',
					'title'     => (string) ( $r['story_title'] ?? '' ),
					'location'  => (string) ( $r['location_label'] ?? '' ),
					'status'    => (string) ( $r['status'] ?? 'published' ),
					'startDate' => $eff_date,
					'endDate'   => $eff_date,
				];
			}

			$eff_pid = (int) ( $r['eff_program_id'] ?? ( $r['program_id'] ?? 0 ) );
			$prog    = [
				'id'         => $eff_pid,
				'name'       => (string) ( ( $r['program_name'] ?? '' ) ?: ( $eff_pid > 0 ? 'EE Training' : 'General Field Ministry' ) ),
				'codePrefix' => (string) ( $r['program_prefix'] ?? '' ),
				'category'   => (string) ( $r['program_category'] ?? '' ),
			];

			$nation_id   = (int) ( $r['eff_nation_id'] ?? ( $r['nation_id'] ?? 0 ) );
			$nation_name = trim( (string) ( $r['nation_name'] ?? '' ) ) ?: 'Unspecified';
			$nkey        = strtolower( $nation_name );
			$wmeta       = $world_meta['by_name'][ $nkey ] ?? null;
			if ( null === $wmeta && 'Unspecified' !== $nation_name ) {
				$found_wn = WorldNations::find_by_name( $nation_name );
				if ( is_array( $found_wn ) ) {
					$wmeta = [
						'iso2'      => strtoupper( (string) ( $found_wn['iso2'] ?? '' ) ),
						'continent' => (string) ( $found_wn['continent'] ?? '' ),
					];
				}
			}

			$db_iso = strtoupper( trim( (string) ( $r['nation_iso_code'] ?? '' ) ) );
			if ( 2 === strlen( $db_iso ) ) {
				$iso2 = $db_iso;
			} elseif ( 3 === strlen( $db_iso ) && isset( $world_meta['iso3_to_iso2'][ $db_iso ] ) ) {
				$iso2 = $world_meta['iso3_to_iso2'][ $db_iso ];
			} else {
				$iso2 = (string) ( $wmeta['iso2'] ?? $db_iso );
			}

			$cont_id   = (int) ( $r['continent_id'] ?? 0 );
			$cont_name = trim( (string) ( $r['continent_name'] ?? '' ) );
			if ( '' === $cont_name ) {
				$cont_name = trim( (string) ( $wmeta['continent'] ?? '' ) ) ?: 'Unassigned';
			}
			$cont_slug = trim( (string) ( $r['continent_slug'] ?? '' ) );
			if ( '' === $cont_slug ) {
				$cont_slug = sanitize_title( $cont_name );
			}

			$reg_id   = (int) ( $r['region_id'] ?? 0 );
			$reg_name = trim( (string) ( $r['region_name'] ?? '' ) );
			if ( $reg_id <= 0 || '' === $reg_name ) {
				$reg_id   = 0;
				$reg_name = 'General';
			}

			$consent_raw = trim( (string) ( $r['consent_status'] ?? '' ) );
			$story_obj   = [
				'id'                  => $sid,
				'recordCode'          => $rcode,
				'category'            => $rtype,
				'event'               => $event,
				'date'                => $eff_date,
				'training_program'    => $prog,
				'title'               => (string) ( $r['story_title'] ?? '' ),
				'narrative'           => $narrative,
				'quote'               => (string) ( $r['direct_quote'] ?? '' ),
				'storyType'           => (string) ( $r['story_type'] ?? '' ),
				'subjectRole'         => (string) ( $r['subject_role'] ?? '' ),
				'storyCategory'       => (string) ( ( $r['story_category'] ?? '' ) ?: 'general' ),
				'multiplicationDepth' => (int) ( $r['multiplication_depth'] ?? 0 ),
				'submittedBy'         => $submitted_by,
				'consent_status'      => '' !== $consent_raw ? $consent_raw : 'yes',
				'consent_notes'       => (string) ( $r['consent_notes'] ?? '' ),
				'isFeatured'          => isset( $featured_ids[ $sid ] ),
				'createdAt'           => (string) ( $r['created_at'] ?? '' ),
				'media'               => $media_by_sid[ $sid ] ?? [],
			];

			$out[] = [
				'story' => $story_obj,
				'geo'   => [
					'continentId'   => $cont_id,
					'continentName' => $cont_name,
					'continentSlug' => $cont_slug,
					'regionId'      => $reg_id,
					'regionName'    => $reg_name,
					'nationId'      => $nation_id,
					'nationName'    => $nation_name,
					'iso2'          => $iso2,
				],
			];
		}

		return $out;
	}

	/**
	 * Groups current-page stories into Global -> Continents -> Regions -> Nations -> Stories.
	 *
	 * @param list<array{story: array<string, mixed>, geo: array<string, mixed>}> $items
	 * @return array<string, mixed>
	 */
	private static function build_tree( array $items ): array {
		$continents  = [];
		$region_seen = [];
		$nation_seen = [];

		foreach ( $items as $item ) {
			$g     = $item['geo'];
			$story = $item['story'];
			$c_key = $g['continentId'] . '|' . strtolower( (string) $g['continentName'] );
			$r_key = $c_key . '||' . $g['regionId'] . '|' . strtolower( (string) $g['regionName'] );
			$n_key = $r_key . '||' . $g['nationId'] . '|' . strtolower( (string) $g['nationName'] );

			if ( ! isset( $continents[ $c_key ] ) ) {
				$continents[ $c_key ] = [
					'id'           => (int) $g['continentId'],
					'name'         => (string) $g['continentName'],
					'slug'         => (string) $g['continentSlug'],
					'totalStories' => 0,
					'regions'      => [],
				];
			}
			if ( ! isset( $continents[ $c_key ]['regions'][ $r_key ] ) ) {
				$continents[ $c_key ]['regions'][ $r_key ] = [
					'id'           => (int) $g['regionId'],
					'name'         => (string) $g['regionName'],
					'totalStories' => 0,
					'nations'      => [],
				];
				$region_seen[ $r_key ] = true;
			}
			if ( ! isset( $continents[ $c_key ]['regions'][ $r_key ]['nations'][ $n_key ] ) ) {
				$continents[ $c_key ]['regions'][ $r_key ]['nations'][ $n_key ] = [
					'id'           => (int) $g['nationId'],
					'name'         => (string) $g['nationName'],
					'iso2'         => (string) $g['iso2'],
					'totalStories' => 0,
					'stories'      => [],
				];
				$nation_seen[ $n_key ] = true;
			}

			++$continents[ $c_key ]['totalStories'];
			++$continents[ $c_key ]['regions'][ $r_key ]['totalStories'];
			++$continents[ $c_key ]['regions'][ $r_key ]['nations'][ $n_key ]['totalStories'];
			$continents[ $c_key ]['regions'][ $r_key ]['nations'][ $n_key ]['stories'][] = $story;
		}

		$continents_out = [];
		foreach ( $continents as $c ) {
			$regions_out = [];
			foreach ( $c['regions'] as $r ) {
				$r['nations']  = array_values( $r['nations'] );
				$regions_out[] = $r;
			}
			$c['regions']     = $regions_out;
			$continents_out[] = $c;
		}

		return [
			'totalStories'    => count( $items ),
			'totalContinents' => count( $continents_out ),
			'totalRegions'    => count( $region_seen ),
			'totalNations'    => count( $nation_seen ),
			'continents'      => $continents_out,
		];
	}

	/**
	 * @param array{id: string, label: string, prefix: string} $key_meta
	 * @param array<string, string>                            $filters
	 */
	private static function log_export_success( array $key_meta, array $filters, int $count ): void {
		global $wpdb;
		if ( ! isset( $wpdb ) || ! class_exists( RbacGuard::class ) || ! function_exists( 'current_time' ) || ! function_exists( 'wp_kses_post' ) ) {
			return;
		}
		RbacGuard::log_audit(
			'',
			$key_meta['label'] . ' (' . $key_meta['prefix'] . ')',
			'External API Key',
			'STORY_EXPORT_API_READ',
			wp_json_encode(
				[
					'key_id'   => $key_meta['id'],
					'label'    => $key_meta['label'],
					'prefix'   => $key_meta['prefix'],
					'filters'  => $filters,
					'returned' => $count,
				]
			) ?: ''
		);
	}
}
