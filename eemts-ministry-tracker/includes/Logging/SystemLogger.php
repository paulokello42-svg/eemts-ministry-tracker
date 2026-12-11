<?php
namespace EEMTS\Logging;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class SystemLogger {

	public const LEVEL_ERROR   = 'ERROR';
	public const LEVEL_CAUTION = 'CAUTION';
	public const LEVEL_PERF    = 'PERF';
	public const LEVEL_INFO    = 'INFO';

	public const OPTION_VERBOSE_PERF  = 'eemts_log_verbose_perf';
	public const OPTION_SLOW_MS       = 'eemts_log_slow_threshold_ms';
	public const DEFAULT_SLOW_MS      = 800;
	public const MAX_RETAINED_ROWS    = 5000;
	public const RETENTION_DAYS       = 30;

	/** @var array<string, float> */
	private static array $timers = [];

	/**
	 * Initializes EEMTS-only REST performance/error telemetry.
	 * Strictly scoped to /eemts/v1/ routes so unrelated WordPress traffic is never logged.
	 */
	public static function init(): void {
		add_filter( 'rest_pre_dispatch', [ __CLASS__, 'on_rest_pre_dispatch' ], 10, 3 );
		add_filter( 'rest_post_dispatch', [ __CLASS__, 'on_rest_post_dispatch' ], 10, 3 );
	}

	/**
	 * @param mixed            $result
	 * @param \WP_REST_Server  $server
	 * @param \WP_REST_Request $request
	 * @return mixed
	 */
	public static function on_rest_pre_dispatch( $result, $server, $request ) {
		if ( $request instanceof \WP_REST_Request ) {
			$route = (string) $request->get_route();
			if ( strpos( $route, '/eemts/v1/' ) === 0 ) {
				self::$timers[ spl_object_hash( $request ) ] = microtime( true );
			}
		}
		return $result;
	}

	/**
	 * @param \WP_HTTP_Response $response
	 * @param \WP_REST_Server   $server
	 * @param \WP_REST_Request  $request
	 * @return \WP_HTTP_Response
	 */
	public static function on_rest_post_dispatch( $response, $server, $request ) {
		if ( ! ( $request instanceof \WP_REST_Request ) ) {
			return $response;
		}
		$route = (string) $request->get_route();
		if ( strpos( $route, '/eemts/v1/' ) !== 0 ) {
			return $response;
		}

		// Avoid recursive logging on the client-log ingestion route itself
		if ( $route === '/eemts/v1/logs/client' ) {
			return $response;
		}

		$key      = spl_object_hash( $request );
		$started  = self::$timers[ $key ] ?? microtime( true );
		unset( self::$timers[ $key ] );

		$duration_ms = (int) round( ( microtime( true ) - $started ) * 1000 );
		$status      = ( $response instanceof \WP_HTTP_Response ) ? (int) $response->get_status() : 200;
		$method      = (string) $request->get_method();
		$slow_ms     = max( 100, (int) get_option( self::OPTION_SLOW_MS, self::DEFAULT_SLOW_MS ) );
		if ( $route === '/eemts/v1/translate' ) {
			$slow_ms = max( $slow_ms, 12000 );
		} elseif ( $route === '/eemts/v1/auth/otp/request' ) {
			$slow_ms = max( $slow_ms, 2500 );
		}
		$verbose     = (bool) get_option( self::OPTION_VERBOSE_PERF, 0 );

		$user_email = class_exists( '\EEMTS\Auth\SessionManager' ) ? \EEMTS\Auth\SessionManager::get_current_email() : '';

		if ( $status >= 500 ) {
			self::error(
				'api',
				sprintf( 'REST %s %s returned HTTP %d (%dms)', $method, $route, $status, $duration_ms ),
				[ 'method' => $method, 'route' => $route, 'status' => $status ],
				$duration_ms,
				$user_email
			);
		} elseif ( $status >= 400 ) {
			$err_detail = '';
			if ( $response instanceof \WP_HTTP_Response ) {
				$rdata = $response->get_data();
				if ( is_array( $rdata ) ) {
					if ( ! empty( $rdata['error'] ) ) {
						$err_detail = (string) $rdata['error'];
					} elseif ( ! empty( $rdata['code'] ) || ! empty( $rdata['message'] ) ) {
						$err_detail = trim( (string) ( $rdata['code'] ?? '' ) . ': ' . (string) ( $rdata['message'] ?? '' ), ': ' );
					}
				}
			}
			self::caution(
				'api',
				sprintf( 'REST %s %s returned HTTP %d (%dms)%s', $method, $route, $status, $duration_ms, $err_detail !== '' ? ' — ' . $err_detail : '' ),
				[ 'method' => $method, 'route' => $route, 'status' => $status ],
				$duration_ms,
				$user_email
			);
		} elseif ( $duration_ms >= $slow_ms ) {
			self::caution(
				'api',
				sprintf( 'Slow EEMTS endpoint: %s %s took %dms (threshold %dms)', $method, $route, $duration_ms, $slow_ms ),
				[ 'method' => $method, 'route' => $route, 'status' => $status, 'threshold_ms' => $slow_ms ],
				$duration_ms,
				$user_email
			);
		} elseif ( $verbose || $duration_ms >= 300 ) {
			self::perf(
				'api',
				sprintf( 'REST %s %s completed in %dms (HTTP %d)', $method, $route, $duration_ms, $status ),
				[ 'method' => $method, 'route' => $route, 'status' => $status ],
				$duration_ms,
				$user_email
			);
		}

		return $response;
	}

	public static function error( string $category, string $message, array $context = [], int $duration_ms = 0, string $user_email = '' ): void {
		self::log( 'error', $category, $message, $context, $duration_ms, $user_email );
		self::maybe_notify_admin_critical( $category, $message, $user_email );
	}

	private static function maybe_notify_admin_critical( string $category, string $message, string $user_email = '' ): void {
		$rl_key = 'eemts_crit_alert_' . md5( $category );
		if ( get_transient( $rl_key ) ) {
			return;
		}
		set_transient( $rl_key, 1, 900 );
		$admin_email = sanitize_email( (string) get_option( 'admin_email', '' ) );
		if ( ! is_email( $admin_email ) ) {
			return;
		}
		if ( 'mail' === strtolower( $category ) ) {
			return; // Prevent recursive mail alert loop if SMTP itself is down
		}
		if ( class_exists( '\EEMTS\Mail\EmailTemplate' ) && class_exists( '\EEMTS\Mail\SmtpMailer' ) ) {
			$tpl = \EEMTS\Mail\EmailTemplate::build_system_alert_email( $category, $message, $user_email );
			\EEMTS\Mail\SmtpMailer::send( $admin_email, $tpl['subject'], $tpl['html'], false, 'system_alert', $tpl['text'] );
		}
	}

	public static function caution( string $category, string $message, array $context = [], int $duration_ms = 0, string $user_email = '' ): void {
		self::log( self::LEVEL_CAUTION, $category, $message, $context, $duration_ms, $user_email );
	}

	public static function perf( string $category, string $message, array $context = [], int $duration_ms = 0, string $user_email = '' ): void {
		self::log( self::LEVEL_PERF, $category, $message, $context, $duration_ms, $user_email );
	}

	public static function info( string $category, string $message, array $context = [], int $duration_ms = 0, string $user_email = '' ): void {
		self::log( self::LEVEL_INFO, $category, $message, $context, $duration_ms, $user_email );
	}

	/**
	 * Writes a structured EEMTS log entry to wp_eemts_system_logs.
	 * Silently fails if the table is not yet created during early activation.
	 */
	public static function log( string $level, string $category, string $message, array $context = [], int $duration_ms = 0, string $user_email = '' ): void {
		global $wpdb;
		if ( ! isset( $wpdb ) || ! is_object( $wpdb ) ) {
			return;
		}

		$table = $wpdb->prefix . 'eemts_system_logs';
		$level = strtoupper( trim( $level ) );
		if ( ! in_array( $level, [ self::LEVEL_ERROR, self::LEVEL_CAUTION, self::LEVEL_PERF, self::LEVEL_INFO ], true ) ) {
			$level = self::LEVEL_INFO;
		}

		$cat       = sanitize_key( $category ?: 'system' );
		$memory_kb = (int) round( memory_get_usage( true ) / 1024 );
		$req_uri   = isset( $_SERVER['REQUEST_URI'] ) ? substr( sanitize_text_field( wp_unslash( $_SERVER['REQUEST_URI'] ) ), 0, 250 ) : '';

		if ( $user_email === '' && class_exists( '\EEMTS\Auth\SessionManager' ) ) {
			$user_email = \EEMTS\Auth\SessionManager::get_current_email();
		}

		$suppress = $wpdb->suppress_errors( true );
		$wpdb->insert(
			$table,
			[
				'logged_at'    => current_time( 'mysql' ),
				'level'        => $level,
				'category'     => $cat,
				'message'      => substr( sanitize_text_field( $message ), 0, 2000 ),
				'context_json' => ! empty( $context ) ? wp_json_encode( $context ) : null,
				'duration_ms'  => max( 0, $duration_ms ),
				'memory_kb'    => max( 0, $memory_kb ),
				'user_email'   => sanitize_email( $user_email ),
				'request_uri'  => $req_uri,
			],
			[ '%s', '%s', '%s', '%s', '%s', '%d', '%d', '%s', '%s' ]
		);

		// Probabilistic auto-prune (2% of writes) to keep table fast and compact
		if ( random_int( 1, 50 ) === 1 ) {
			self::prune_old_logs( self::RETENTION_DAYS );
		}
		$wpdb->suppress_errors( $suppress );
	}

	/**
	 * Returns 24-hour and overall summary statistics for the System Logs dashboard.
	 *
	 * @return array<string, mixed>
	 */
	public static function get_summary_stats(): array {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_system_logs';

		$suppress = $wpdb->suppress_errors( true );
		$since24  = gmdate( 'Y-m-d H:i:s', time() - 86400 );

		$errors_24h   = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$table} WHERE level = 'ERROR' AND logged_at >= %s", $since24 ) );
		$cautions_24h = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$table} WHERE level = 'CAUTION' AND logged_at >= %s", $since24 ) );
		$perf_24h     = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$table} WHERE level = 'PERF' AND logged_at >= %s", $since24 ) );
		$total_rows   = (int) $wpdb->get_var( "SELECT COUNT(id) FROM {$table}" );
		$avg_ms       = (int) round( (float) $wpdb->get_var( $wpdb->prepare( "SELECT COALESCE(AVG(duration_ms), 0) FROM {$table} WHERE duration_ms > 0 AND logged_at >= %s", $since24 ) ) );
		$max_ms       = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COALESCE(MAX(duration_ms), 0) FROM {$table} WHERE logged_at >= %s", $since24 ) );
		$peak_mem_mb  = round( ( (float) $wpdb->get_var( $wpdb->prepare( "SELECT COALESCE(MAX(memory_kb), 0) FROM {$table} WHERE logged_at >= %s", $since24 ) ) ) / 1024, 1 );
		$wpdb->suppress_errors( $suppress );

		return [
			'errors24h'   => $errors_24h,
			'cautions24h' => $cautions_24h,
			'perf24h'     => $perf_24h,
			'totalRows'   => $total_rows,
			'avgMs24h'    => $avg_ms,
			'maxMs24h'    => $max_ms,
			'peakMemMb'   => $peak_mem_mb,
		];
	}

	/**
	 * Queries filtered EEMTS system logs.
	 *
	 * @return array<int, object>
	 */
	public static function query_logs( array $filters = [] ): array {
		global $wpdb;
		$table  = $wpdb->prefix . 'eemts_system_logs';
		$where  = [ '1=1' ];
		$params = [];

		$level = strtoupper( trim( (string) ( $filters['level'] ?? '' ) ) );
		if ( in_array( $level, [ self::LEVEL_ERROR, self::LEVEL_CAUTION, self::LEVEL_PERF, self::LEVEL_INFO ], true ) ) {
			$where[]  = 'level = %s';
			$params[] = $level;
		}

		$category = sanitize_key( (string) ( $filters['category'] ?? '' ) );
		if ( $category !== '' && $category !== 'all' ) {
			$where[]  = 'category = %s';
			$params[] = $category;
		}

		$search = trim( (string) ( $filters['search'] ?? '' ) );
		if ( $search !== '' ) {
			$like     = '%' . $wpdb->esc_like( $search ) . '%';
			$where[]  = '(message LIKE %s OR context_json LIKE %s OR user_email LIKE %s OR request_uri LIKE %s)';
			$params[] = $like;
			$params[] = $like;
			$params[] = $like;
			$params[] = $like;
		}

		$limit    = max( 10, min( 500, (int) ( $filters['limit'] ?? 200 ) ) );
		$where_sq = implode( ' AND ', $where );
		$sql      = "SELECT * FROM {$table} WHERE {$where_sq} ORDER BY id DESC LIMIT %d";
		$params[] = $limit;

		$suppress = $wpdb->suppress_errors( true );
		$rows     = $wpdb->get_results( $wpdb->prepare( $sql, ...$params ) );
		$wpdb->suppress_errors( $suppress );

		return is_array( $rows ) ? $rows : [];
	}

	public static function prune_old_logs( int $days = 30 ): int {
		global $wpdb;
		$table  = $wpdb->prefix . 'eemts_system_logs';
		$cutoff = gmdate( 'Y-m-d H:i:s', time() - ( max( 1, $days ) * 86400 ) );
		$deleted = (int) $wpdb->query( $wpdb->prepare( "DELETE FROM {$table} WHERE logged_at < %s", $cutoff ) );

		// Enforce hard cap of MAX_RETAINED_ROWS
		$count = (int) $wpdb->get_var( "SELECT COUNT(id) FROM {$table}" );
		if ( $count > self::MAX_RETAINED_ROWS ) {
			$excess = $count - self::MAX_RETAINED_ROWS;
			$deleted += (int) $wpdb->query( $wpdb->prepare( "DELETE FROM {$table} ORDER BY id ASC LIMIT %d", $excess ) );
		}
		return $deleted;
	}

	public static function clear_all(): void {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_system_logs';
		$wpdb->query( "TRUNCATE TABLE {$table}" );
	}
	/**
	 * Records a privacy-safe portal usage/geo/device telemetry event into wp_eemts_telemetry_events.
	 */
	public static function record_telemetry( array $data ): void {
		global $wpdb;
		if ( ! isset( $wpdb ) || ! is_object( $wpdb ) ) {
			return;
		}
		$table = $wpdb->prefix . 'eemts_telemetry_events';
		$suppress = $wpdb->suppress_errors( true );
		$wpdb->insert(
			$table,
			[
				'event_at'         => current_time( 'mysql' ),
				'session_hash'     => substr( sanitize_text_field( (string) ( $data['sessionHash'] ?? '' ) ), 0, 64 ),
				'user_email'       => sanitize_email( (string) ( $data['userEmail'] ?? '' ) ),
				'user_role'        => substr( sanitize_text_field( (string) ( $data['userRole'] ?? '' ) ), 0, 100 ),
				'event_type'       => sanitize_key( (string) ( $data['eventType'] ?? 'tab_view' ) ),
				'event_target'     => substr( sanitize_text_field( (string) ( $data['eventTarget'] ?? '' ) ), 0, 100 ),
				'geo_country'      => substr( sanitize_text_field( (string) ( $data['geoCountry'] ?? 'Unknown' ) ), 0, 100 ),
				'geo_country_code' => substr( strtoupper( sanitize_text_field( (string) ( $data['geoCountryCode'] ?? '' ) ) ), 0, 10 ),
				'geo_region'       => substr( sanitize_text_field( (string) ( $data['geoRegion'] ?? '' ) ), 0, 120 ),
				'geo_city'         => substr( sanitize_text_field( (string) ( $data['geoCity'] ?? '' ) ), 0, 120 ),
				'geo_timezone'     => substr( sanitize_text_field( (string) ( $data['geoTimezone'] ?? '' ) ), 0, 80 ),
				'device_type'      => substr( sanitize_text_field( (string) ( $data['deviceType'] ?? 'Desktop' ) ), 0, 30 ),
				'os_name'          => substr( sanitize_text_field( (string) ( $data['osName'] ?? 'Other' ) ), 0, 40 ),
				'browser_name'     => substr( sanitize_text_field( (string) ( $data['browserName'] ?? 'Browser' ) ), 0, 40 ),
				'access_mode'      => substr( sanitize_text_field( (string) ( $data['accessMode'] ?? 'Web Browser' ) ), 0, 30 ),
				'network_type'     => substr( sanitize_text_field( (string) ( $data['networkType'] ?? '' ) ), 0, 30 ),
				'locale_code'      => substr( sanitize_text_field( (string) ( $data['localeCode'] ?? 'en-GB' ) ), 0, 20 ),
			],
			[ '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s' ]
		);

		if ( random_int( 1, 80 ) === 1 ) {
			$cutoff = gmdate( 'Y-m-d H:i:s', time() - ( 90 * 86400 ) );
			$wpdb->query( $wpdb->prepare( "DELETE FROM {$table} WHERE event_at < %s", $cutoff ) );
		}
		$wpdb->suppress_errors( $suppress );
	}

	/**
	 * Aggregates Google-Analytics-style system usage, geo-location, and device access metrics.
	 *
	 * @return array<string, mixed>
	 */

	/**
	 * Backfills historical telemetry rows where geo_country was recorded as 'Unassigned / Global'
	 * or 'Unknown' using stored browser IANA timezones or the leader's assigned nation.
	 */
	public static function backfill_telemetry_geo(): int {
		global $wpdb;
		$t_tel   = $wpdb->prefix . 'eemts_telemetry_events';
		$t_users = $wpdb->prefix . 'eemts_users';
		if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $t_tel ) ) !== $t_tel ) {
			return 0;
		}
		$rows = $wpdb->get_results(
			"SELECT id, user_email, geo_timezone, geo_city FROM {$t_tel}
			 WHERE geo_country IN ('', 'Unknown', 'Unassigned / Global', 'Global / Unspecified')
			 ORDER BY id DESC LIMIT 600"
		) ?: [];
		if ( empty( $rows ) ) {
			return 0;
		}
		$user_nations = [];
		$u_rows       = $wpdb->get_results( "SELECT LOWER(email) AS em, nation FROM {$t_users} WHERE COALESCE(nation, '') <> ''" ) ?: [];
		foreach ( $u_rows as $ur ) {
			$user_nations[ (string) $ur->em ] = (string) $ur->nation;
		}

		$updated = 0;
		foreach ( $rows as $r ) {
			$country = '';
			$cc      = '';
			$region  = '';
			$city    = trim( (string) ( $r->geo_city ?? '' ) );
			$tz      = trim( (string) ( $r->geo_timezone ?? '' ) );

			if ( '' !== $tz && class_exists( '\EEMTS\Geography\WorldNations' ) ) {
				$hit = \EEMTS\Geography\WorldNations::get_country_for_timezone( $tz );
				if ( is_array( $hit ) && ! empty( $hit['country'] ) ) {
					$country = (string) $hit['country'];
					$cc      = (string) ( $hit['iso2'] ?? '' );
					$region  = (string) ( $hit['continent'] ?? '' );
					if ( '' === $city && ! empty( $hit['city'] ) ) {
						$city = (string) $hit['city'];
					}
				}
			}
			if ( '' === $country ) {
				$em = strtolower( trim( (string) ( $r->user_email ?? '' ) ) );
				if ( '' !== $em && isset( $user_nations[ $em ] ) && 'all' !== strtolower( $user_nations[ $em ] ) ) {
					$country = $user_nations[ $em ];
					if ( class_exists( '\EEMTS\Geography\WorldNations' ) ) {
						foreach ( \EEMTS\Geography\WorldNations::all() as $wn ) {
							if ( strcasecmp( (string) ( $wn['name'] ?? '' ), $country ) === 0 ) {
								$cc     = strtoupper( (string) ( $wn['iso2'] ?? '' ) );
								$region = (string) ( $wn['continent'] ?? '' );
								break;
							}
						}
					}
				}
			}
			if ( '' !== $country ) {
				$wpdb->update(
					$t_tel,
					[
						'geo_country'      => $country,
						'geo_country_code' => $cc,
						'geo_region'       => $region,
						'geo_city'         => $city,
					],
					[ 'id' => (int) $r->id ]
				);
				$updated++;
			}
		}
		return $updated;
	}

	public static function get_analytics_report( int $days = 30, string $country_filter = '' ): array {
		global $wpdb;
		self::backfill_telemetry_geo();
		$table          = $wpdb->prefix . 'eemts_telemetry_events';
		$days           = in_array( $days, [ 1, 7, 30, 90 ], true ) ? $days : 30;
		$since          = gmdate( 'Y-m-d H:i:s', time() - ( $days * 86400 ) );
		$country_filter = trim( sanitize_text_field( $country_filter ) );
		$suppress       = $wpdb->suppress_errors( true );

		$total_events   = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$table} WHERE event_at >= %s", $since ) );
		$unique_users   = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(DISTINCT user_email) FROM {$table} WHERE event_at >= %s AND user_email <> ''", $since ) );
		$unique_sessions = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(DISTINCT session_hash) FROM {$table} WHERE event_at >= %s AND session_hash <> ''", $since ) );
		$pwa_sessions   = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(DISTINCT session_hash) FROM {$table} WHERE event_at >= %s AND access_mode = 'Installed PWA' AND session_hash <> ''", $since ) );

		$daily_trend = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DATE(event_at) AS day_date, COUNT(id) AS events_cnt, COUNT(DISTINCT user_email) AS users_cnt
				 FROM {$table}
				 WHERE event_at >= %s
				 GROUP BY DATE(event_at)
				 ORDER BY day_date ASC",
				$since
			),
			ARRAY_A
		) ?: [];

		$by_country = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT geo_country, MAX(geo_country_code) AS country_code, MAX(geo_region) AS geo_region,
				        COUNT(id) AS events_cnt, COUNT(DISTINCT user_email) AS users_cnt
				 FROM {$table}
				 WHERE event_at >= %s AND geo_country <> ''
				 GROUP BY geo_country
				 ORDER BY events_cnt DESC
				 LIMIT 12",
				$since
			),
			ARRAY_A
		) ?: [];

		$by_timezone = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT geo_timezone, COUNT(id) AS events_cnt, COUNT(DISTINCT user_email) AS users_cnt
				 FROM {$table}
				 WHERE event_at >= %s AND geo_timezone <> ''
				 GROUP BY geo_timezone
				 ORDER BY events_cnt DESC
				 LIMIT 8",
				$since
			),
			ARRAY_A
		) ?: [];

		$by_device = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT device_type, COUNT(id) AS events_cnt, COUNT(DISTINCT user_email) AS users_cnt
				 FROM {$table}
				 WHERE event_at >= %s AND device_type <> ''
				 GROUP BY device_type
				 ORDER BY events_cnt DESC",
				$since
			),
			ARRAY_A
		) ?: [];

		$by_os = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT os_name, COUNT(id) AS events_cnt
				 FROM {$table}
				 WHERE event_at >= %s AND os_name <> ''
				 GROUP BY os_name
				 ORDER BY events_cnt DESC
				 LIMIT 6",
				$since
			),
			ARRAY_A
		) ?: [];

		$by_browser = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT browser_name, COUNT(id) AS events_cnt
				 FROM {$table}
				 WHERE event_at >= %s AND browser_name <> ''
				 GROUP BY browser_name
				 ORDER BY events_cnt DESC
				 LIMIT 6",
				$since
			),
			ARRAY_A
		) ?: [];

		$by_access_mode = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT access_mode, COUNT(id) AS events_cnt
				 FROM {$table}
				 WHERE event_at >= %s AND access_mode <> ''
				 GROUP BY access_mode
				 ORDER BY events_cnt DESC",
				$since
			),
			ARRAY_A
		) ?: [];

		$by_target = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT event_type, event_target, COUNT(id) AS events_cnt, COUNT(DISTINCT user_email) AS users_cnt
				 FROM {$table}
				 WHERE event_at >= %s AND event_target <> ''
				 GROUP BY event_type, event_target
				 ORDER BY events_cnt DESC
				 LIMIT 10",
				$since
			),
			ARRAY_A
		) ?: [];

		$by_role = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT user_role, COUNT(DISTINCT user_email) AS users_cnt, COUNT(id) AS events_cnt
				 FROM {$table}
				 WHERE event_at >= %s AND user_role <> ''
				 GROUP BY user_role
				 ORDER BY events_cnt DESC
				 LIMIT 8",
				$since
			),
			ARRAY_A
		) ?: [];

		$by_locale = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT locale_code, COUNT(id) AS events_cnt
				 FROM {$table}
				 WHERE event_at >= %s AND locale_code <> ''
				 GROUP BY locale_code
				 ORDER BY events_cnt DESC",
				$since
			),
			ARRAY_A
		) ?: [];

		$recent_sessions = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT event_at, user_email, user_role, event_target, geo_country, geo_city, geo_timezone, device_type, os_name, browser_name, access_mode, network_type
				 FROM {$table}
				 WHERE event_at >= %s
				 ORDER BY id DESC
				 LIMIT 15",
				$since
			),
			ARRAY_A
		) ?: [];

		$wpdb->suppress_errors( $suppress );

		return [
			'days'           => $days,
			'totalEvents'    => $total_events,
			'uniqueUsers'    => $unique_users,
			'uniqueSessions' => $unique_sessions,
			'pwaSessions'    => $pwa_sessions,
			'dailyTrend'     => $daily_trend,
			'byCountry'      => $by_country,
			'byTimezone'     => $by_timezone,
			'byDevice'       => $by_device,
			'byOs'           => $by_os,
			'byBrowser'      => $by_browser,
			'byAccessMode'   => $by_access_mode,
			'byTarget'       => $by_target,
			'byRole'         => $by_role,
			'byLocale'       => $by_locale,
			'recentSessions' => $recent_sessions,
		];
	}
}
