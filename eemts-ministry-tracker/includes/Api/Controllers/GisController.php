<?php
namespace EEMTS\Api\Controllers;

use EEMTS\Api\RestRoutes;
use EEMTS\Geography\WorldNations;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * GIS Ministry Map endpoint.
 * Supports jurisdiction-adaptive views (Global, all 7 Continents including Eurasia, Region, Nation + Zones),
 * timeframe/program filters, operational ministry metrics, and GPS coordinates.
 */
class GisController {

	/**
	 * Parses & validates optional GPS coordinates; returns [lat, lng] or ['error' => ...].
	 *
	 * @return array{lat: float|null, lng: float|null, error?: string}
	 */
	public static function parse_optional_coords( $raw_lat, $raw_lng ): array {
		$lat_str = trim( (string) ( $raw_lat ?? '' ) );
		$lng_str = trim( (string) ( $raw_lng ?? '' ) );
		if ( '' === $lat_str && '' === $lng_str ) {
			return [ 'lat' => null, 'lng' => null ];
		}
		if ( '' === $lat_str || '' === $lng_str || ! is_numeric( $lat_str ) || ! is_numeric( $lng_str ) ) {
			return [ 'lat' => null, 'lng' => null, 'error' => 'Please enter both Latitude and Longitude as decimal numbers (or leave both blank).' ];
		}
		$lat = (float) $lat_str;
		$lng = (float) $lng_str;
		if ( $lat < -90.0 || $lat > 90.0 || $lng < -180.0 || $lng > 180.0 ) {
			return [ 'lat' => null, 'lng' => null, 'error' => 'GPS coordinates out of range (Latitude -90..90, Longitude -180..180).' ];
		}
		return [ 'lat' => round( $lat, 6 ), 'lng' => round( $lng, 6 ) ];
	}

	/**
	 * Normalizes a continent label for comparison, treating 'South America' and 'Latin America' as equivalent.
	 */
	private static function canonical_continent( string $continent ): string {
		$clean = strtolower( trim( $continent ) );
		if ( 'south america' === $clean ) {
			return 'latin america';
		}
		return $clean;
	}

	/**
	 * Validates an optional YYYY-MM-DD date string; returns normalized date or ''.
	 */
	private static function normalize_ymd_param( $raw ): string {
		$val = sanitize_text_field( (string) ( $raw ?? '' ) );
		if ( 1 !== preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', $val, $m ) ) {
			return '';
		}
		return checkdate( (int) $m[2], (int) $m[3], (int) $m[1] ) ? $val : '';
	}

	/**
	 * GET /v2/gis/saturation
	 */
	public static function handle_saturation_map( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$nation_filter    = sanitize_text_field( (string) ( $request->get_param( 'nation' ) ?? '' ) );
		$region_filter    = sanitize_text_field( (string) ( $request->get_param( 'region' ) ?? '' ) );
		$continent_filter = sanitize_text_field( (string) ( $request->get_param( 'continent' ) ?? '' ) );
		$year_filter      = sanitize_text_field( (string) ( $request->get_param( 'year' ) ?? '' ) );
		$date_from        = self::normalize_ymd_param( $request->get_param( 'dateFrom' ) );
		$date_to          = self::normalize_ymd_param( $request->get_param( 'dateTo' ) );
		$program_filter   = max( 0, (int) ( $request->get_param( 'programId' ) ?? 0 ) );

		$nids = ScaleReadController::resolve_scoped_nation_ids( $ctx, $nation_filter );
		$p    = $wpdb->prefix;

		$continent_rows = (array) $wpdb->get_results(
			"SELECT id, name, slug, sort_order
			 FROM {$p}eemts_continents
			 WHERE is_active = 1
			 ORDER BY sort_order ASC, name ASC",
			ARRAY_A
		);
		$continents_out = array_values(
			array_map(
				static fn ( array $cr ): array => [
					'id'        => (int) ( $cr['id'] ?? 0 ),
					'name'      => (string) ( $cr['name'] ?? '' ),
					'slug'      => (string) ( $cr['slug'] ?? '' ),
					'sortOrder' => (int) ( $cr['sort_order'] ?? 0 ),
				],
				array_filter( $continent_rows, static fn ( $cr ): bool => is_array( $cr ) && '' !== trim( (string) ( $cr['name'] ?? '' ) ) )
			)
		);

		$empty_response = static function () use ( $continents_out ): \WP_REST_Response {
			return new \WP_REST_Response( [
				'success'    => true,
				'scope'      => [
					'level'     => 'global',
					'label'     => 'Global Ministry',
					'continent' => '',
					'region'    => '',
					'nation'    => '',
					'iso2'      => '',
				],
				'continents' => $continents_out,
				'nations'    => [],
				'zones'      => [],
				'pins'       => [],
				'coverage'   => [
					'totalWorkshops'    => 0,
					'totalChurches'     => 0,
					'geocodedWorkshops' => 0,
					'geocodedChurches'  => 0,
				],
			], 200 );
		};

		if ( empty( $nids ) ) {
			return $empty_response();
		}

		$world_idx    = [];
		$iso3_to_iso2 = [];
		foreach ( WorldNations::all() as $wn ) {
			$key               = strtolower( trim( (string) ( $wn['name'] ?? '' ) ) );
			$iso2_wn           = strtoupper( (string) ( $wn['iso2'] ?? '' ) );
			$iso3_wn           = strtoupper( (string) ( $wn['iso3'] ?? '' ) );
			$world_idx[ $key ] = [
				'iso2'      => $iso2_wn,
				'continent' => (string) ( $wn['continent'] ?? '' ),
			];
			if ( '' !== $iso3_wn && '' !== $iso2_wn ) {
				$iso3_to_iso2[ $iso3_wn ] = $iso2_wn;
			}
		}

		$nation_aliases = [
			'turkiye'             => 'turkey',
			'republic of moldova' => 'moldova',
			'drc west'            => 'drc-west',
			'drc east'            => 'drc-east',
		];

		$ph_n = implode( ',', array_fill( 0, count( $nids ), '%d' ) );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$nat_rows = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT n.id, n.name, n.iso_code, n.continent_id, n.region_id,
				        COALESCE(c.name, '') AS continent_name,
				        COALESCE(r.name, '') AS region_name
				 FROM {$p}eemts_nations n
				 LEFT JOIN {$p}eemts_continents c ON n.continent_id = c.id
				 LEFT JOIN {$p}eemts_regions r ON n.region_id = r.id
				 WHERE n.id IN ({$ph_n}) AND n.is_active = 1
				   AND (n.continent_id = 0 OR c.id IS NULL OR c.is_active = 1)
				   AND (n.region_id = 0 OR r.id IS NULL OR r.is_active = 1)
				 ORDER BY COALESCE(c.sort_order, 999) ASC, n.name ASC",
				...$nids
			),
			ARRAY_A
		);

		$resolved_nations = [];
		foreach ( $nat_rows as $nr ) {
			$nid   = (int) ( $nr['id'] ?? 0 );
			$nname = (string) ( $nr['name'] ?? '' );
			if ( $nid <= 0 || '' === $nname ) {
				continue;
			}
			$nkey  = strtolower( trim( $nname ) );
			$wmeta = $world_idx[ $nkey ] ?? null;
			if ( null === $wmeta && isset( $nation_aliases[ $nkey ] ) ) {
				$wmeta = $world_idx[ $nation_aliases[ $nkey ] ] ?? null;
			}
			if ( null === $wmeta ) {
				$found_wn = WorldNations::find_by_name( $nname );
				$wmeta    = $found_wn
					? [
						'iso2'      => strtoupper( (string) ( $found_wn['iso2'] ?? '' ) ),
						'continent' => (string) ( $found_wn['continent'] ?? '' ),
					]
					: [ 'iso2' => '', 'continent' => '' ];
			}

			$db_continent = trim( (string) ( $nr['continent_name'] ?? '' ) );
			$db_region    = trim( (string) ( $nr['region_name'] ?? '' ) );
			$db_iso       = strtoupper( trim( (string) ( $nr['iso_code'] ?? '' ) ) );

			$continent = '' !== $db_continent ? $db_continent : $wmeta['continent'];
			$region    = $db_region;
			if ( 2 === strlen( $db_iso ) ) {
				$iso2 = $db_iso;
			} elseif ( 3 === strlen( $db_iso ) && isset( $iso3_to_iso2[ $db_iso ] ) ) {
				$iso2 = $iso3_to_iso2[ $db_iso ];
			} elseif ( '' !== $wmeta['iso2'] ) {
				$iso2 = $wmeta['iso2'];
			} else {
				$iso2 = $db_iso;
			}

			if ( '' !== $region_filter && 'ALL_CONTINENT' !== $region_filter ) {
				if ( 0 !== strcasecmp( $region, $region_filter ) ) {
					continue;
				}
			}
			if ( '' !== $continent_filter && 'ALL_GLOBAL' !== $continent_filter ) {
				if ( self::canonical_continent( $continent ) !== self::canonical_continent( $continent_filter ) ) {
					continue;
				}
			}

			$resolved_nations[] = [
				'id'        => $nid,
				'name'      => $nname,
				'nkey'      => $nkey,
				'iso2'      => $iso2,
				'continent' => $continent,
				'region'    => $region,
			];
		}

		$nids = array_values( array_map( static fn ( array $r ): int => (int) $r['id'], $resolved_nations ) );
		if ( empty( $nids ) ) {
			return $empty_response();
		}

		$ph     = implode( ',', array_fill( 0, count( $nids ), '%d' ) );
		$sub_ch = ScaleReadController::subscope_sql_clause( $ctx, 'zone_id', 'id' );
		$sub_ev = ScaleReadController::subscope_sql_clause( $ctx, 'zone_id', 'church_id' );

		$ev_extra_sql    = '';
		$ev_extra_params = [];
		if ( preg_match( '/^\d{4}$/', $year_filter ) ) {
			$ev_extra_sql     .= ' AND start_date BETWEEN %s AND %s';
			$ev_extra_params[] = $year_filter . '-01-01';
			$ev_extra_params[] = $year_filter . '-12-31';
		}
		if ( '' !== $date_from ) {
			$ev_extra_sql     .= ' AND start_date >= %s';
			$ev_extra_params[] = $date_from;
		}
		if ( '' !== $date_to ) {
			$ev_extra_sql     .= ' AND start_date <= %s';
			$ev_extra_params[] = $date_to;
		}
		if ( $program_filter > 0 ) {
			$ev_extra_sql     .= ' AND program_id = %d';
			$ev_extra_params[] = $program_filter;
		}

		$up_sub_sql = '' !== $sub_ev['sql'] ? ' AND ' . $sub_ev['sql'] : '';
		$ch_w       = "nation_id IN ({$ph}) AND is_active = 1" . ( '' !== $sub_ch['sql'] ? ' AND ' . $sub_ch['sql'] : '' );
		$ws_w       = "nation_id IN ({$ph}) AND status = 'Completed'{$up_sub_sql}{$ev_extra_sql}";
		$up_ws_w    = "nation_id IN ({$ph}) AND status NOT IN ('Completed', 'Cancelled'){$up_sub_sql}{$ev_extra_sql}";
		$im_w       = "nation_id IN ({$ph}){$up_sub_sql}{$ev_extra_sql}";

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$ch_counts = (array) $wpdb->get_results( $wpdb->prepare( "SELECT nation_id, COUNT(DISTINCT id) AS cnt FROM {$p}eemts_churches WHERE {$ch_w} GROUP BY nation_id", ...array_merge( $nids, $sub_ch['params'] ) ), ARRAY_A );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$ws_counts = (array) $wpdb->get_results( $wpdb->prepare( "SELECT nation_id, COUNT(*) AS completed_ws, COALESCE(SUM(participants_count), 0) AS trained_pax FROM {$p}eemts_workshops WHERE {$ws_w} GROUP BY nation_id", ...array_merge( $nids, $sub_ev['params'], $ev_extra_params ) ), ARRAY_A );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$up_ws_counts = (array) $wpdb->get_results( $wpdb->prepare( "SELECT nation_id, COUNT(*) AS upcoming_ws FROM {$p}eemts_workshops WHERE {$up_ws_w} GROUP BY nation_id", ...array_merge( $nids, $sub_ev['params'], $ev_extra_params ) ), ARRAY_A );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$im_counts = (array) $wpdb->get_results( $wpdb->prepare( "SELECT nation_id, COALESCE(SUM(grad_participants), 0) AS grad_pax FROM {$p}eemts_implementations WHERE {$im_w} GROUP BY nation_id", ...array_merge( $nids, $sub_ev['params'], $ev_extra_params ) ), ARRAY_A );

		$ch_map = [];
		foreach ( $ch_counts as $r ) {
			$ch_map[ (int) $r['nation_id'] ] = (int) $r['cnt'];
		}
		$ws_map = [];
		foreach ( $ws_counts as $r ) {
			$ws_map[ (int) $r['nation_id'] ] = [ 'ws' => (int) $r['completed_ws'], 'trained' => (int) $r['trained_pax'] ];
		}
		$up_ws_map = [];
		foreach ( $up_ws_counts as $r ) {
			$up_ws_map[ (int) $r['nation_id'] ] = (int) $r['upcoming_ws'];
		}
		$im_map = [];
		foreach ( $im_counts as $r ) {
			$im_map[ (int) $r['nation_id'] ] = (int) $r['grad_pax'];
		}

		$sub_wpin    = ScaleReadController::subscope_sql_clause( $ctx, 'w.zone_id', 'w.church_id' );
		$sub_cpin    = ScaleReadController::subscope_sql_clause( $ctx, 'c.zone_id', 'c.id' );
		$wpin_extra  = '';
		$wpin_params = [];
		if ( preg_match( '/^\d{4}$/', $year_filter ) ) {
			$wpin_extra   .= ' AND w.start_date BETWEEN %s AND %s';
			$wpin_params[] = $year_filter . '-01-01';
			$wpin_params[] = $year_filter . '-12-31';
		}
		if ( '' !== $date_from ) {
			$wpin_extra   .= ' AND w.start_date >= %s';
			$wpin_params[] = $date_from;
		}
		if ( '' !== $date_to ) {
			$wpin_extra   .= ' AND w.start_date <= %s';
			$wpin_params[] = $date_to;
		}
		if ( $program_filter > 0 ) {
			$wpin_extra   .= ' AND w.program_id = %d';
			$wpin_params[] = $program_filter;
		}
		$wpin_w = "w.nation_id IN ({$ph}) AND w.latitude IS NOT NULL AND w.longitude IS NOT NULL" . ( '' !== $sub_wpin['sql'] ? ' AND ' . $sub_wpin['sql'] : '' ) . $wpin_extra;
		$cpin_w = "c.nation_id IN ({$ph}) AND c.is_active = 1 AND c.latitude IS NOT NULL AND c.longitude IS NOT NULL" . ( '' !== $sub_cpin['sql'] ? ' AND ' . $sub_cpin['sql'] : '' );

		// Optional GPS pins (workshops + churches that recorded decimal coordinates).
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$ws_pins = (array) $wpdb->get_results( $wpdb->prepare(
			"SELECT w.code AS ref, n.name AS nation, w.zone_id, w.host AS label, w.status, w.participants_count AS participants, w.start_date AS event_date, w.latitude, w.longitude, 'workshop' AS kind
			 FROM {$p}eemts_workshops w
			 JOIN {$p}eemts_nations n ON w.nation_id = n.id
			 WHERE {$wpin_w}
			 ORDER BY w.id DESC LIMIT 250",
			...array_merge( $nids, $sub_wpin['params'], $wpin_params )
		), ARRAY_A );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$ch_pins = (array) $wpdb->get_results( $wpdb->prepare(
			"SELECT CONCAT('CH-', c.id) AS ref, n.name AS nation, c.zone_id, c.name AS label, c.city_town AS city, 'Active' AS status, c.latitude, c.longitude, 'church' AS kind
			 FROM {$p}eemts_churches c
			 JOIN {$p}eemts_nations n ON c.nation_id = n.id
			 WHERE {$cpin_w}
			 ORDER BY c.id DESC LIMIT 250",
			...array_merge( $nids, $sub_cpin['params'] )
		), ARRAY_A );

		$pins            = [];
		$pins_by_nation  = [];
		$zone_pin_coords = [];
		$geo_ws          = 0;
		$geo_ch          = 0;
		foreach ( array_merge( $ws_pins, $ch_pins ) as $pin ) {
			$kind   = (string) ( $pin['kind'] ?? 'workshop' );
			$nation = (string) ( $pin['nation'] ?? '' );
			$zid    = (int) ( $pin['zone_id'] ?? 0 );
			$lat    = (float) $pin['latitude'];
			$lng    = (float) $pin['longitude'];
			if ( 'workshop' === $kind ) {
				$geo_ws++;
			} else {
				$geo_ch++;
			}
			$nkey                    = strtolower( trim( $nation ) );
			$pins_by_nation[ $nkey ] = ( $pins_by_nation[ $nkey ] ?? 0 ) + 1;
			if ( $zid > 0 ) {
				$zone_pin_coords[ $zid ][] = [ $lat, $lng ];
			}
			$pins[] = [
				'ref'          => (string) ( $pin['ref'] ?? '' ),
				'kind'         => $kind,
				'nation'       => $nation,
				'zoneId'       => $zid,
				'label'        => (string) ( $pin['label'] ?? '' ),
				'status'       => (string) ( $pin['status'] ?? '' ),
				'participants' => (int) ( $pin['participants'] ?? 0 ),
				'city'         => (string) ( $pin['city'] ?? '' ),
				'date'         => (string) ( $pin['event_date'] ?? '' ),
				'latitude'     => $lat,
				'longitude'    => $lng,
			];
		}

		$tot_ws      = 0;
		$tot_ch      = 0;
		$nations_out = [];

		foreach ( $resolved_nations as $rn ) {
			$nid   = (int) $rn['id'];
			$nname = (string) $rn['name'];
			$nkey  = (string) $rn['nkey'];
			$ch    = $ch_map[ $nid ] ?? 0;
			$ws    = $ws_map[ $nid ]['ws'] ?? 0;
			$up_ws = $up_ws_map[ $nid ] ?? 0;
			$tr    = $ws_map[ $nid ]['trained'] ?? 0;
			$gr    = $im_map[ $nid ] ?? 0;
			$geo_n = $pins_by_nation[ $nkey ] ?? 0;

			$tot_ws       += $ws;
			$tot_ch       += $ch;
			$nations_out[] = [
				'nationId'           => $nid,
				'nation'             => $nname,
				'iso2'               => (string) $rn['iso2'],
				'continent'          => (string) $rn['continent'],
				'regionName'         => (string) $rn['region'],
				'activeChurches'     => $ch,
				'completedWorkshops' => $ws,
				'upcomingWorkshops'  => $up_ws,
				'traineesEquipped'   => $tr,
				'graduatedCount'     => $gr,
				'geocodedCount'      => $geo_n,
			];
		}

		usort(
			$nations_out,
			static function ( array $a, array $b ): int {
				$ch = (int) $b['activeChurches'] <=> (int) $a['activeChurches'];
				if ( 0 !== $ch ) {
					return $ch;
				}
				$ws = (int) $b['completedWorkshops'] <=> (int) $a['completedWorkshops'];
				if ( 0 !== $ws ) {
					return $ws;
				}
				$tr = (int) $b['traineesEquipped'] <=> (int) $a['traineesEquipped'];
				if ( 0 !== $tr ) {
					return $tr;
				}
				return strcasecmp( (string) $a['nation'], (string) $b['nation'] ) ?: strcmp( (string) $a['nation'], (string) $b['nation'] );
			}
		);

		// Sub-national Zone breakdown when inspecting a single Nation (ND or drilled Nation scope).
		$zones_out = [];
		if ( 1 === count( $nids ) ) {
			$single_nid = (int) $nids[0];
			$z_sub_sql  = '' !== $sub_ev['sql'] ? ' AND ' . $sub_ev['sql'] : '';
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
			$zone_rows = (array) $wpdb->get_results(
				$wpdb->prepare(
					"SELECT id, name, code, geo_code FROM {$p}eemts_zones WHERE nation_id = %d AND is_active = 1 ORDER BY sort_order ASC, name ASC LIMIT 100",
					$single_nid
				),
				ARRAY_A
			);
			if ( ! empty( $zone_rows ) ) {
				$zch_where = 'nation_id = %d AND zone_id > 0 AND is_active = 1' . ( '' !== $sub_ch['sql'] ? ' AND ' . $sub_ch['sql'] : '' );
				$zws_where = "nation_id = %d AND zone_id > 0 AND status = 'Completed'{$z_sub_sql}{$ev_extra_sql}";
				$zup_where = "nation_id = %d AND zone_id > 0 AND status NOT IN ('Completed', 'Cancelled'){$z_sub_sql}{$ev_extra_sql}";
				$zim_where = "nation_id = %d AND zone_id > 0{$z_sub_sql}{$ev_extra_sql}";

				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
				$z_ch = (array) $wpdb->get_results( $wpdb->prepare( "SELECT zone_id, COUNT(DISTINCT id) AS cnt FROM {$p}eemts_churches WHERE {$zch_where} GROUP BY zone_id", ...array_merge( [ $single_nid ], $sub_ch['params'] ) ), ARRAY_A );
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
				$z_ws = (array) $wpdb->get_results( $wpdb->prepare( "SELECT zone_id, COUNT(*) AS completed_ws, COALESCE(SUM(participants_count), 0) AS trained_pax FROM {$p}eemts_workshops WHERE {$zws_where} GROUP BY zone_id", ...array_merge( [ $single_nid ], $sub_ev['params'], $ev_extra_params ) ), ARRAY_A );
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
				$z_up = (array) $wpdb->get_results( $wpdb->prepare( "SELECT zone_id, COUNT(*) AS upcoming_ws FROM {$p}eemts_workshops WHERE {$zup_where} GROUP BY zone_id", ...array_merge( [ $single_nid ], $sub_ev['params'], $ev_extra_params ) ), ARRAY_A );
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
				$z_im = (array) $wpdb->get_results( $wpdb->prepare( "SELECT zone_id, COALESCE(SUM(grad_participants), 0) AS grad_pax FROM {$p}eemts_implementations WHERE {$zim_where} GROUP BY zone_id", ...array_merge( [ $single_nid ], $sub_ev['params'], $ev_extra_params ) ), ARRAY_A );

				$zch_map = [];
				foreach ( $z_ch as $zr ) {
					$zch_map[ (int) $zr['zone_id'] ] = (int) $zr['cnt'];
				}
				$zws_map = [];
				foreach ( $z_ws as $zr ) {
					$zws_map[ (int) $zr['zone_id'] ] = [ 'ws' => (int) $zr['completed_ws'], 'trained' => (int) $zr['trained_pax'] ];
				}
				$zup_map = [];
				foreach ( $z_up as $zr ) {
					$zup_map[ (int) $zr['zone_id'] ] = (int) $zr['upcoming_ws'];
				}
				$zim_map = [];
				foreach ( $z_im as $zr ) {
					$zim_map[ (int) $zr['zone_id'] ] = (int) $zr['grad_pax'];
				}

				foreach ( $zone_rows as $zr ) {
					$zid  = (int) $zr['id'];
					$ch_z = $zch_map[ $zid ] ?? 0;
					$ws_z = $zws_map[ $zid ]['ws'] ?? 0;
					$up_z = $zup_map[ $zid ] ?? 0;
					$tr_z = $zws_map[ $zid ]['trained'] ?? 0;
					$gr_z = $zim_map[ $zid ] ?? 0;
					$zlat = null;
					$zlng = null;
					if ( ! empty( $zone_pin_coords[ $zid ] ) ) {
						$sum_lat = 0.0;
						$sum_lng = 0.0;
						$cnt_p   = count( $zone_pin_coords[ $zid ] );
						foreach ( $zone_pin_coords[ $zid ] as $pt ) {
							$sum_lat += $pt[0];
							$sum_lng += $pt[1];
						}
						$zlat = round( $sum_lat / $cnt_p, 6 );
						$zlng = round( $sum_lng / $cnt_p, 6 );
					}
					$zones_out[] = [
						'zoneId'             => $zid,
						'name'               => (string) ( $zr['name'] ?? '' ),
						'code'               => (string) ( $zr['code'] ?? '' ),
						'geoCode'            => (string) ( $zr['geo_code'] ?? '' ),
						'activeChurches'     => $ch_z,
						'completedWorkshops' => $ws_z,
						'upcomingWorkshops'  => $up_z,
						'traineesEquipped'   => $tr_z,
						'graduatedCount'     => $gr_z,
						'latitude'           => $zlat,
						'longitude'          => $zlng,
					];
				}
			}
		}

		// Determine resolved jurisdiction scope metadata for frontend camera auto-framing.
		$first_nat = $nations_out[0] ?? null;
		$level     = 'global';
		$label     = 'Global Ministry';
		$eff_cont  = ( '' === $continent_filter || 'ALL_GLOBAL' === $continent_filter ) ? '' : $continent_filter;
		$eff_reg   = 'ALL_CONTINENT' === $region_filter ? '' : $region_filter;
		if ( 1 === count( $nations_out ) && is_array( $first_nat ) ) {
			$level = 'nation';
			$label = (string) $first_nat['nation'];
		} elseif ( '' !== $eff_reg ) {
			$level = 'region';
			$label = $eff_reg;
		} elseif ( '' !== $eff_cont ) {
			$level = 'continent';
			$label = $eff_cont;
		}

		return new \WP_REST_Response( [
			'success'    => true,
			'scope'      => [
				'level'     => $level,
				'label'     => $label,
				'continent' => is_array( $first_nat ) && '' === $eff_cont ? (string) $first_nat['continent'] : $eff_cont,
				'region'    => $eff_reg,
				'nation'    => 'nation' === $level && is_array( $first_nat ) ? (string) $first_nat['nation'] : '',
				'iso2'      => 'nation' === $level && is_array( $first_nat ) ? (string) $first_nat['iso2'] : '',
			],
			'continents' => $continents_out,
			'nations'    => $nations_out,
			'zones'    => $zones_out,
			'pins'     => $pins,
			'coverage' => [
				'totalWorkshops'    => $tot_ws,
				'totalChurches'     => $tot_ch,
				'geocodedWorkshops' => $geo_ws,
				'geocodedChurches'  => $geo_ch,
			],
		], 200 );
	}
}
