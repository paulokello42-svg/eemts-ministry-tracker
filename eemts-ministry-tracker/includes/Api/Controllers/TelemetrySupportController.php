<?php
namespace EEMTS\Api\Controllers;

use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\I18n\Translator;
use EEMTS\Logging\SystemLogger;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Handles system telemetry, bug reports, client error logging, health checks,
 * and dynamic batch translation endpoints.
 */
class TelemetrySupportController {

	public static function handle_translate_batch( \WP_REST_Request $request ): \WP_REST_Response {
		$locale = sanitize_text_field( (string) ( $request->get_param( 'locale' ) ?: 'en-US' ) );
		$texts  = $request->get_param( 'texts' );
		if ( ! is_array( $texts ) ) {
			return new \WP_REST_Response( [ 'translations' => [] ], 200 );
		}
		$clean_texts = array_slice( array_map( 'strval', $texts ), 0, 150 );
		$map         = Translator::translate_dynamic_batch( $clean_texts, $locale );
		return new \WP_REST_Response( [ 'translations' => $map ], 200 );
	}

	/**
	 * Returns non-secret translation engine configuration and failover diagnostics for portal admins.
	 */
	public static function handle_translation_status( \WP_REST_Request $request ): \WP_REST_Response {
		return new \WP_REST_Response( Translator::get_public_engine_status(), 200 );
	}

	public static function handle_health_check( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$t0     = microtime( true );
		$db_ok  = (int) $wpdb->get_var( 'SELECT 1' ) === 1;
		$db_ms  = round( ( microtime( true ) - $t0 ) * 1000, 2 );
		$status = $db_ok ? 'healthy' : 'degraded';
		$resp   = new \WP_REST_Response( [
			'status'    => $status,
			'database'  => $db_ok ? 'ok' : 'error',
			'dbLatency' => $db_ms,
			'timestamp' => gmdate( 'c' ),
		], $db_ok ? 200 : 503 );
		$resp->header( 'Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0, private' );
		return $resp;
	}

	private static function resolve_telemetry_geo( array $ctx, string $client_tz = '' ): array {
		$edge_cc   = '';
		$edge_city = '';
		foreach ( [ 'HTTP_CF_IPCOUNTRY', 'HTTP_X_VERCEL_IP_COUNTRY', 'HTTP_X_APPENGINE_COUNTRY', 'HTTP_X_COUNTRY_CODE', 'HTTP_GEOIP_COUNTRY_CODE' ] as $hk ) {
			if ( ! empty( $_SERVER[ $hk ] ) ) {
				$cand = strtoupper( trim( sanitize_text_field( wp_unslash( $_SERVER[ $hk ] ) ) ) );
				if ( preg_match( '/^[A-Z]{2}$/', $cand ) && 'XX' !== $cand && 'T1' !== $cand ) {
					$edge_cc = $cand;
					break;
				}
			}
		}
		foreach ( [ 'HTTP_CF_IPCITY', 'HTTP_X_VERCEL_IP_CITY', 'HTTP_X_APPENGINE_CITY', 'HTTP_GEOIP_CITY' ] as $ck ) {
			if ( ! empty( $_SERVER[ $ck ] ) ) {
				// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Decoded via rawurldecode() immediately before sanitize_text_field().
				$edge_city = sanitize_text_field( rawurldecode( (string) wp_unslash( $_SERVER[ $ck ] ) ) );
				break;
			}
		}

		$geo_country = '';
		$geo_cc      = $edge_cc;
		$geo_region  = '';
		$geo_city    = $edge_city;

		if ( '' !== $edge_cc ) {
			foreach ( \EEMTS\Geography\WorldNations::all() as $wn ) {
				if ( strtoupper( (string) ( $wn['iso2'] ?? '' ) ) === $edge_cc ) {
					$geo_country = (string) $wn['name'];
					$geo_region  = (string) ( $wn['continent'] ?? '' );
					break;
				}
			}
		}

		if ( '' === $geo_country && '' !== trim( $client_tz ) ) {
			$tz_hit = \EEMTS\Geography\WorldNations::get_country_for_timezone( $client_tz );
			if ( is_array( $tz_hit ) && ! empty( $tz_hit['country'] ) ) {
				$geo_country = (string) $tz_hit['country'];
				$geo_cc      = (string) ( $tz_hit['iso2'] ?? '' );
				$geo_region  = (string) ( $tz_hit['continent'] ?? '' );
				if ( '' === $geo_city && ! empty( $tz_hit['city'] ) ) {
					$geo_city = (string) $tz_hit['city'];
				}
			}
		}

		$cand_nation = trim( (string) ( $ctx['userNation'] ?? '' ) );
		if ( '' === $cand_nation && ! empty( $ctx['ndNations'][0] ) ) {
			$cand_nation = trim( (string) $ctx['ndNations'][0] );
		}
		if ( '' === $geo_country && '' !== $cand_nation && 'all' !== strtolower( $cand_nation ) ) {
			$geo_country = $cand_nation;
			foreach ( \EEMTS\Geography\WorldNations::all() as $wn ) {
				if ( strcasecmp( (string) ( $wn['name'] ?? '' ), $cand_nation ) === 0 ) {
					$geo_cc     = strtoupper( (string) ( $wn['iso2'] ?? '' ) );
					$geo_region = (string) ( $wn['continent'] ?? '' );
					break;
				}
			}
		}

		if ( '' === $geo_country ) {
			$geo_country = 'Global / Unspecified';
		}

		return [
			'country' => $geo_country,
			'cc'      => $geo_cc,
			'region'  => $geo_region,
			'city'    => $geo_city,
		];
	}

	public static function record_bootstrap_telemetry( array $ctx ): void {
		$email = (string) ( $ctx['email'] ?? '' );
		if ( '' === $email ) {
			return;
		}
		$dedup_key = 'eemts_bt_tel_' . hash( 'sha256', $email );
		if ( get_transient( $dedup_key ) ) {
			return;
		}
		set_transient( $dedup_key, 1, 900 );

		$ua          = isset( $_SERVER['HTTP_USER_AGENT'] ) ? sanitize_text_field( wp_unslash( $_SERVER['HTTP_USER_AGENT'] ) ) : '';
		$device_type = 'Desktop';
		if ( preg_match( '/iPad|Tablet|Android(?!.*Mobile)/i', $ua ) ) {
			$device_type = 'Tablet';
		} elseif ( preg_match( '/Mobile|iPhone|iPod|Android/i', $ua ) ) {
			$device_type = 'Mobile';
		}

		$os_name = 'Other';
		if ( preg_match( '/iPhone|iPad|iPod/i', $ua ) ) {
			$os_name = 'iOS / iPadOS';
		} elseif ( preg_match( '/Android/i', $ua ) ) {
			$os_name = 'Android';
		} elseif ( preg_match( '/Windows/i', $ua ) ) {
			$os_name = 'Windows';
		} elseif ( preg_match( '/Macintosh|Mac OS/i', $ua ) ) {
			$os_name = 'macOS';
		} elseif ( preg_match( '/Linux/i', $ua ) ) {
			$os_name = 'Linux';
		}

		$browser_name = 'Browser';
		if ( preg_match( '/Edg\//i', $ua ) ) {
			$browser_name = 'Microsoft Edge';
		} elseif ( preg_match( '/SamsungBrowser/i', $ua ) ) {
			$browser_name = 'Samsung Internet';
		} elseif ( preg_match( '/Chrome|CriOS/i', $ua ) ) {
			$browser_name = 'Google Chrome';
		} elseif ( preg_match( '/Safari/i', $ua ) ) {
			$browser_name = 'Safari';
		} elseif ( preg_match( '/Firefox|FxiOS/i', $ua ) ) {
			$browser_name = 'Firefox';
		}

		$geo = self::resolve_telemetry_geo( $ctx, '' );

		SystemLogger::record_telemetry( [
			'sessionHash'    => hash( 'sha256', $email . '|' . gmdate( 'Y-m-d-H' ) ),
			'userEmail'      => $email,
			'userRole'       => (string) ( $ctx['role'] ?? '' ),
			'eventType'      => 'portal_load',
			'eventTarget'    => 'Portal Entry',
			'geoCountry'     => $geo['country'],
			'geoCountryCode' => $geo['cc'],
			'geoRegion'      => $geo['region'],
			'geoCity'        => $geo['city'],
			'deviceType'     => $device_type,
			'osName'         => $os_name,
			'browserName'    => $browser_name,
			'accessMode'     => 'Web Browser',
		] );
	}

	public static function handle_track_telemetry( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$email  = (string) ( $ctx['email'] ?? '' );
		$rl_key = 'eemts_tel_rl_' . hash( 'sha256', $email );
		$hits   = (int) get_transient( $rl_key );
		if ( $hits >= 90 ) {
			return new \WP_REST_Response( [ 'success' => false, 'throttled' => true ], 429 );
		}
		set_transient( $rl_key, $hits + 1, 60 );

		$params   = $request->get_json_params() ?: $request->get_params();
		$tz_str   = sanitize_text_field( (string) ( $params['timezone'] ?? '' ) );
		$geo      = self::resolve_telemetry_geo( $ctx, $tz_str );
		$raw_sid  = sanitize_text_field( (string) ( $params['sessionId'] ?? '' ) );
		$sid_hash = '' !== $raw_sid ? hash( 'sha256', $email . '|' . $raw_sid ) : hash( 'sha256', $email . '|' . gmdate( 'Y-m-d' ) );

		SystemLogger::record_telemetry( [
			'sessionHash'    => $sid_hash,
			'userEmail'      => $email,
			'userRole'       => (string) ( $ctx['role'] ?? '' ),
			'eventType'      => (string) ( $params['eventType'] ?? 'tab_view' ),
			'eventTarget'    => (string) ( $params['eventTarget'] ?? '' ),
			'geoCountry'     => $geo['country'],
			'geoCountryCode' => $geo['cc'],
			'geoRegion'      => $geo['region'],
			'geoCity'        => $geo['city'],
			'geoTimezone'    => $tz_str,
			'deviceType'     => (string) ( $params['deviceType'] ?? 'Desktop' ),
			'osName'         => (string) ( $params['osName'] ?? '' ),
			'browserName'    => (string) ( $params['browserName'] ?? '' ),
			'accessMode'     => (string) ( $params['accessMode'] ?? 'Web Browser' ),
			'networkType'    => (string) ( $params['networkType'] ?? '' ),
			'localeCode'     => (string) ( $params['locale'] ?? 'en-GB' ),
		] );

		return new \WP_REST_Response( [ 'tracked' => true ], 200 );
	}

	public static function handle_track_telemetry_batch( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$email  = (string) ( $ctx['email'] ?? '' );
		$rl_key = 'eemts_tel_rl_' . hash( 'sha256', $email );
		$hits   = (int) get_transient( $rl_key );
		if ( $hits >= 90 ) {
			return new \WP_REST_Response( [ 'success' => false, 'throttled' => true ], 429 );
		}
		set_transient( $rl_key, $hits + 1, 60 );

		$params = $request->get_json_params();
		if ( ! is_array( $params ) ) {
			$raw_body = (string) $request->get_body();
			$decoded  = json_decode( $raw_body, true );
			$params   = is_array( $decoded ) ? $decoded : (array) $request->get_params();
		}

		$events = isset( $params['events'] ) && is_array( $params['events'] ) ? array_slice( $params['events'], 0, 25 ) : [];
		if ( empty( $events ) ) {
			return new \WP_REST_Response( [ 'tracked' => 0 ], 200 );
		}

		$geo_by_tz = [];
		$recorded  = 0;
		foreach ( $events as $ev ) {
			if ( ! is_array( $ev ) ) {
				continue;
			}
			$ev_tz = sanitize_text_field( (string) ( $ev['timezone'] ?? '' ) );
			if ( ! isset( $geo_by_tz[ $ev_tz ] ) ) {
				$geo_by_tz[ $ev_tz ] = self::resolve_telemetry_geo( $ctx, $ev_tz );
			}
			$geo      = $geo_by_tz[ $ev_tz ];
			$raw_sid  = sanitize_text_field( (string) ( $ev['sessionId'] ?? '' ) );
			$sid_hash = '' !== $raw_sid ? hash( 'sha256', $email . '|' . $raw_sid ) : hash( 'sha256', $email . '|' . gmdate( 'Y-m-d' ) );

			SystemLogger::record_telemetry( [
				'sessionHash'    => $sid_hash,
				'userEmail'      => $email,
				'userRole'       => (string) ( $ctx['role'] ?? '' ),
				'eventType'      => (string) ( $ev['eventType'] ?? 'tab_view' ),
				'eventTarget'    => (string) ( $ev['eventTarget'] ?? '' ),
				'geoCountry'     => $geo['country'],
				'geoCountryCode' => $geo['cc'],
				'geoRegion'      => $geo['region'],
				'geoCity'        => $geo['city'],
				'geoTimezone'    => $ev_tz,
				'deviceType'     => (string) ( $ev['deviceType'] ?? 'Desktop' ),
				'osName'         => (string) ( $ev['osName'] ?? '' ),
				'browserName'    => (string) ( $ev['browserName'] ?? '' ),
				'accessMode'     => (string) ( $ev['accessMode'] ?? 'Web Browser' ),
				'networkType'    => (string) ( $ev['networkType'] ?? '' ),
				'localeCode'     => (string) ( $ev['locale'] ?? 'en-GB' ),
			] );
			$recorded++;
		}

		return new \WP_REST_Response( [ 'tracked' => $recorded ], 200 );
	}

	public static function handle_report_bug( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$params   = $request->get_json_params() ?: $request->get_params();
		$area     = sanitize_text_field( (string) ( $params['area'] ?? 'General Portal' ) );
		$severity = sanitize_text_field( (string) ( $params['severity'] ?? 'Medium' ) );
		$desc     = sanitize_textarea_field( (string) ( $params['description'] ?? '' ) );
		$page_url = esc_url_raw( (string) ( $params['pageUrl'] ?? '' ) );
		$ua_info  = sanitize_text_field( (string) ( $params['userAgent'] ?? '' ) );

		if ( '' === trim( $desc ) ) {
			return new \WP_REST_Response( [ 'error' => 'Please describe the issue before submitting.' ], 400 );
		}

		$ref_id    = 'BUG-' . gmdate( 'Ymd' ) . '-' . strtoupper( substr( md5( wp_generate_uuid4() ), 0, 4 ) );
		$user_name = (string) ( $ctx['name'] ?? 'EEMTS User' );
		$user_mail = (string) ( $ctx['email'] ?? '' );
		$user_role = (string) ( $ctx['role'] ?? '' );

		SystemLogger::error(
			'bug_report',
			"[{$ref_id}] ({$severity}) {$area}: {$desc}",
			[
				'refId'     => $ref_id,
				'area'      => $area,
				'severity'  => $severity,
				'userName'  => $user_name,
				'userEmail' => $user_mail,
				'userRole'  => $user_role,
				'pageUrl'   => $page_url,
				'userAgent' => $ua_info,
				'version'   => EEMTS_VERSION,
			]
		);

		RbacGuard::log_audit( $user_mail, $user_name, $user_role, 'BUG_REPORT', "Submitted bug report {$ref_id} ({$area} / {$severity})." );

		return new \WP_REST_Response( [
			'success' => true,
			'refId'   => $ref_id,
			'message' => "Bug report {$ref_id} submitted. Thank you for helping improve EEMTS!",
		], 200 );
	}

	public static function handle_log_client_event( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$email = (string) ( $ctx['email'] ?? '' );

		$rl_key = 'eemts_cl_rl_' . hash( 'sha256', $email );
		$hits   = (int) get_transient( $rl_key );
		if ( $hits >= 20 ) {
			return new \WP_REST_Response( [ 'success' => false, 'throttled' => true ], 429 );
		}
		set_transient( $rl_key, $hits + 1, 60 );

		$level   = strtoupper( sanitize_text_field( (string) ( $request->get_param( 'level' ) ?: 'ERROR' ) ) );
		$message = sanitize_text_field( (string) ( $request->get_param( 'message' ) ?: 'Frontend runtime error' ) );
		$source  = sanitize_text_field( (string) ( $request->get_param( 'source' ) ?: '' ) );
		$line    = (int) ( $request->get_param( 'line' ) ?: 0 );
		$dur_ms  = max( 0, (int) ( $request->get_param( 'durationMs' ) ?: 0 ) );

		SystemLogger::log(
			$level,
			'frontend',
			$message,
			[
				'source' => $source,
				'line'   => $line,
			],
			$dur_ms,
			$email
		);

		return new \WP_REST_Response( [ 'success' => true ], 200 );
	}

	public static function handle_get_system_logs( \WP_REST_Request $request ): \WP_REST_Response {
		$level    = sanitize_text_field( (string) ( $request->get_param( 'level' ) ?: '' ) );
		$category = sanitize_text_field( (string) ( $request->get_param( 'category' ) ?: '' ) );
		$search   = sanitize_text_field( (string) ( $request->get_param( 'search' ) ?: '' ) );

		$stats = SystemLogger::get_summary_stats();
		$rows  = SystemLogger::query_logs( [
			'level'    => $level,
			'category' => $category,
			'search'   => $search,
			'limit'    => 150,
		] );

		return new \WP_REST_Response( [
			'stats' => $stats,
			'logs'  => $rows,
		], 200 );
	}
}
