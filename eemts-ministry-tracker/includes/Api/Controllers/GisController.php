<?php
namespace EEMTS\Api\Controllers;

use EEMTS\Api\RestRoutes;
use EEMTS\Geography\WorldNations;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Gamified GIS Ministry Saturation Map endpoint (v6.12.1 Option A Overhaul).
 * Supports jurisdiction-adaptive views (Global, Continent, Region, Nation + Zones),
 * timeframe/program filters, clamped XP progression, achievement badges, and GPS spots.
 */
class GisController {

	/**
	 * Classifies a nation's ministry saturation score into a 5-tier gamified progression.
	 *
	 * @return array<string, mixed>
	 */
	public static function classify_saturation( int $active_churches, int $completed_workshops, int $graduated ): array {
		$points = ( max( 0, $active_churches ) * 50 ) + ( max( 0, $completed_workshops ) * 15 ) + (int) round( max( 0, $graduated ) * 0.5 );

		if ( $points >= 2500 || $active_churches >= 25 ) {
			return [
				'tier'           => 4,
				'label'          => 'Multiplying',
				'badge'          => 'Great Commission Hub',
				'points'         => $points,
				'nextTierPoints' => 2500,
				'progressPct'    => 100,
			];
		}
		if ( $points >= 800 || $active_churches >= 10 ) {
			$xp_pct = (int) round( ( ( $points - 800 ) / 1700 ) * 100 );
			$ch_pct = (int) round( ( ( $active_churches - 10 ) / 15 ) * 100 );
			return [
				'tier'           => 3,
				'label'          => 'Thriving',
				'badge'          => 'Growing Movement',
				'points'         => $points,
				'nextTierPoints' => 2500,
				'progressPct'    => min( 99, max( 1, $xp_pct, $ch_pct ) ),
			];
		}
		if ( $points >= 250 || $active_churches >= 3 ) {
			$xp_pct = (int) round( ( ( $points - 250 ) / 550 ) * 100 );
			$ch_pct = (int) round( ( ( $active_churches - 3 ) / 7 ) * 100 );
			return [
				'tier'           => 2,
				'label'          => 'Growing',
				'badge'          => 'Active Equipping',
				'points'         => $points,
				'nextTierPoints' => 800,
				'progressPct'    => min( 99, max( 1, $xp_pct, $ch_pct ) ),
			];
		}
		if ( $points > 0 ) {
			return [
				'tier'           => 1,
				'label'          => 'Seeded',
				'badge'          => 'First Fruits',
				'points'         => $points,
				'nextTierPoints' => 250,
				'progressPct'    => min( 99, max( 1, (int) round( ( $points / 250 ) * 100 ) ) ),
			];
		}
		return [
			'tier'           => 0,
			'label'          => 'Unreached',
			'badge'          => 'Frontier Opportunity',
			'points'         => 0,
			'nextTierPoints' => 1,
			'progressPct'    => 0,
		];
	}

	/**
	 * Classifies a sub-national Zone's saturation progression (ND / Nation focus view).
	 *
	 * @return array<string, mixed>
	 */
	public static function classify_zone_saturation( int $active_churches, int $completed_workshops, int $graduated ): array {
		$points = ( max( 0, $active_churches ) * 50 ) + ( max( 0, $completed_workshops ) * 15 ) + (int) round( max( 0, $graduated ) * 0.5 );

		if ( $points >= 600 || $active_churches >= 8 ) {
			return [
				'tier'           => 4,
				'label'          => 'Multiplying',
				'badge'          => 'Multiplying Zone',
				'points'         => $points,
				'nextTierPoints' => 600,
				'progressPct'    => 100,
			];
		}
		if ( $points >= 250 || $active_churches >= 4 ) {
			$xp_pct = (int) round( ( ( $points - 250 ) / 350 ) * 100 );
			$ch_pct = (int) round( ( ( $active_churches - 4 ) / 4 ) * 100 );
			return [
				'tier'           => 3,
				'label'          => 'Thriving',
				'badge'          => 'Growing Zone',
				'points'         => $points,
				'nextTierPoints' => 600,
				'progressPct'    => min( 99, max( 1, $xp_pct, $ch_pct ) ),
			];
		}
		if ( $points >= 80 || $active_churches >= 2 ) {
			$xp_pct = (int) round( ( ( $points - 80 ) / 170 ) * 100 );
			$ch_pct = (int) round( ( ( $active_churches - 2 ) / 2 ) * 100 );
			return [
				'tier'           => 2,
				'label'          => 'Growing',
				'badge'          => 'Active Equipping',
				'points'         => $points,
				'nextTierPoints' => 250,
				'progressPct'    => min( 99, max( 1, $xp_pct, $ch_pct ) ),
			];
		}
		if ( $points > 0 ) {
			return [
				'tier'           => 1,
				'label'          => 'Seeded',
				'badge'          => 'First Fruits',
				'points'         => $points,
				'nextTierPoints' => 80,
				'progressPct'    => min( 99, max( 1, (int) round( ( $points / 80 ) * 100 ) ) ),
			];
		}
		return [
			'tier'           => 0,
			'label'          => 'Unreached',
			'badge'          => 'Frontier Zone',
			'points'         => 0,
			'nextTierPoints' => 1,
			'progressPct'    => 0,
		];
	}

	/**
	 * Derives achievement badges earned by a nation based on saturation milestones & GPS mapping.
	 *
	 * @return string[]
	 */
	public static function nation_achievements( int $active_churches, int $completed_workshops, int $graduated, int $geocoded_pins ): array {
		$badges = [];
		if ( $completed_workshops >= 1 || $active_churches >= 1 ) {
			$badges[] = 'First Fruits';
		}
		if ( $active_churches >= 10 ) {
			$badges[] = '10+ Churches';
		}
		if ( $graduated >= 100 ) {
			$badges[] = '100+ Graduates';
		}
		if ( $geocoded_pins >= 1 ) {
			$badges[] = 'Field Mapped';
		}
		if ( $active_churches >= 25 || ( ( $active_churches * 50 ) + ( $completed_workshops * 15 ) + (int) round( $graduated * 0.5 ) ) >= 2500 ) {
			$badges[] = 'Multiplying Hub';
		}
		return $badges;
	}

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
		$program_filter   = max( 0, (int) ( $request->get_param( 'programId' ) ?? 0 ) );

		$nids = ScaleReadController::resolve_scoped_nation_ids( $ctx, $nation_filter );
		$p    = $wpdb->prefix;

		if ( '' !== $region_filter && 'ALL_CONTINENT' !== $region_filter && ! empty( $nids ) ) {
			$ph_r   = implode( ',', array_fill( 0, count( $nids ), '%d' ) );
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
			$scoped = (array) $wpdb->get_col(
				$wpdb->prepare(
					"SELECT n.id FROM {$p}eemts_nations n INNER JOIN {$p}eemts_regions r ON n.region_id = r.id WHERE n.id IN ({$ph_r}) AND LOWER(r.name) = LOWER(%s)",
					...array_merge( $nids, [ $region_filter ] )
				)
			);
			$nids   = array_values( array_filter( array_map( 'intval', $scoped ), static fn ( int $v ): bool => $v > 0 ) );
		} elseif ( '' !== $continent_filter && 'ALL_GLOBAL' !== $continent_filter && ! empty( $nids ) ) {
			$ph_c   = implode( ',', array_fill( 0, count( $nids ), '%d' ) );
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
			$scoped = (array) $wpdb->get_col(
				$wpdb->prepare(
					"SELECT n.id FROM {$p}eemts_nations n INNER JOIN {$p}eemts_continents c ON n.continent_id = c.id WHERE n.id IN ({$ph_c}) AND LOWER(c.name) = LOWER(%s)",
					...array_merge( $nids, [ $continent_filter ] )
				)
			);
			$nids   = array_values( array_filter( array_map( 'intval', $scoped ), static fn ( int $v ): bool => $v > 0 ) );
		}

		$empty_tiers = [ 0 => 0, 1 => 0, 2 => 0, 3 => 0, 4 => 0 ];
		if ( empty( $nids ) ) {
			return new \WP_REST_Response( [
				'success'  => true,
				'scope'    => [
					'level'     => 'global',
					'label'     => 'Global Ministry',
					'continent' => '',
					'region'    => '',
					'nation'    => '',
					'iso2'      => '',
				],
				'nations'  => [],
				'zones'    => [],
				'pins'     => [],
				'tiers'    => $empty_tiers,
				'xpTotal'  => 0,
				'coverage' => [
					'totalWorkshops'    => 0,
					'totalChurches'     => 0,
					'geocodedWorkshops' => 0,
					'geocodedChurches'  => 0,
				],
			], 200 );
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
		if ( $program_filter > 0 ) {
			$ev_extra_sql     .= ' AND program_id = %d';
			$ev_extra_params[] = $program_filter;
		}

		$ch_w = "nation_id IN ({$ph}) AND is_active = 1" . ( '' !== $sub_ch['sql'] ? ' AND ' . $sub_ch['sql'] : '' );
		$ws_w = "nation_id IN ({$ph}) AND status = 'Completed'" . ( '' !== $sub_ev['sql'] ? ' AND ' . $sub_ev['sql'] : '' ) . $ev_extra_sql;
		$im_w = "nation_id IN ({$ph})" . ( '' !== $sub_ev['sql'] ? ' AND ' . $sub_ev['sql'] : '' ) . $ev_extra_sql;

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$nat_rows = (array) $wpdb->get_results( $wpdb->prepare( "SELECT id, name FROM {$p}eemts_nations WHERE id IN ({$ph}) AND is_active = 1 ORDER BY name ASC", ...$nids ), ARRAY_A );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$ch_counts = (array) $wpdb->get_results( $wpdb->prepare( "SELECT nation_id, COUNT(DISTINCT id) AS cnt FROM {$p}eemts_churches WHERE {$ch_w} GROUP BY nation_id", ...array_merge( $nids, $sub_ch['params'] ) ), ARRAY_A );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$ws_counts = (array) $wpdb->get_results( $wpdb->prepare( "SELECT nation_id, COUNT(*) AS completed_ws, COALESCE(SUM(participants_count), 0) AS trained_pax FROM {$p}eemts_workshops WHERE {$ws_w} GROUP BY nation_id", ...array_merge( $nids, $sub_ev['params'], $ev_extra_params ) ), ARRAY_A );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$im_counts = (array) $wpdb->get_results( $wpdb->prepare( "SELECT nation_id, COALESCE(SUM(grad_participants), 0) AS grad_pax FROM {$p}eemts_implementations WHERE {$im_w} GROUP BY nation_id", ...array_merge( $nids, $sub_ev['params'], $ev_extra_params ) ), ARRAY_A );

		// Optional region names (graceful empty array when unmocked in isolated unit tests).
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$reg_rows = (array) $wpdb->get_results(
			$wpdb->prepare( "SELECT n.id AS nation_id, r.name AS region_name FROM {$p}eemts_nations n LEFT JOIN {$p}eemts_regions r ON n.region_id = r.id WHERE n.id IN ({$ph})", ...$nids ),
			ARRAY_A
		);
		$reg_map  = [];
		foreach ( $reg_rows as $rr ) {
			if ( ! empty( $rr['nation_id'] ) ) {
				$reg_map[ (int) $rr['nation_id'] ] = (string) ( $rr['region_name'] ?? '' );
			}
		}

		$ch_map = [];
		foreach ( $ch_counts as $r ) {
			$ch_map[ (int) $r['nation_id'] ] = (int) $r['cnt'];
		}
		$ws_map = [];
		foreach ( $ws_counts as $r ) {
			$ws_map[ (int) $r['nation_id'] ] = [ 'ws' => (int) $r['completed_ws'], 'trained' => (int) $r['trained_pax'] ];
		}
		$im_map = [];
		foreach ( $im_counts as $r ) {
			$im_map[ (int) $r['nation_id'] ] = (int) $r['grad_pax'];
		}

		$world_idx = [];
		foreach ( WorldNations::all() as $wn ) {
			$key               = strtolower( trim( (string) ( $wn['name'] ?? '' ) ) );
			$world_idx[ $key ] = [
				'iso2'      => strtoupper( (string) ( $wn['iso2'] ?? '' ) ),
				'continent' => (string) ( $wn['continent'] ?? '' ),
			];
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

		$tier_counts  = $empty_tiers;
		$xp_total     = 0;
		$tot_ws       = 0;
		$tot_ch       = 0;
		$nations_out  = [];

		foreach ( $nat_rows as $nr ) {
			$nid   = (int) $nr['id'];
			$nname = (string) $nr['name'];
			$ch    = $ch_map[ $nid ] ?? 0;
			$ws    = $ws_map[ $nid ]['ws'] ?? 0;
			$tr    = $ws_map[ $nid ]['trained'] ?? 0;
			$gr    = $im_map[ $nid ] ?? 0;
			$sat   = self::classify_saturation( $ch, $ws, $gr );
			$wmeta = $world_idx[ strtolower( trim( $nname ) ) ] ?? [ 'iso2' => '', 'continent' => '' ];
			$geo_n = $pins_by_nation[ strtolower( trim( $nname ) ) ] ?? 0;

			$tier_counts[ $sat['tier'] ]++;
			$xp_total     += (int) $sat['points'];
			$tot_ws       += $ws;
			$tot_ch       += $ch;
			$nations_out[] = [
				'nationId'           => $nid,
				'nation'             => $nname,
				'iso2'               => $wmeta['iso2'],
				'continent'          => $wmeta['continent'],
				'regionName'         => $reg_map[ $nid ] ?? '',
				'activeChurches'     => $ch,
				'completedWorkshops' => $ws,
				'traineesEquipped'   => $tr,
				'graduatedCount'     => $gr,
				'geocodedCount'      => $geo_n,
				'achievements'       => self::nation_achievements( $ch, $ws, $gr, $geo_n ),
			] + $sat;
		}

		usort(
			$nations_out,
			static function ( array $a, array $b ): int {
				$pts = (int) $b['points'] <=> (int) $a['points'];
				if ( 0 !== $pts ) {
					return $pts;
				}
				$ch = (int) $b['activeChurches'] <=> (int) $a['activeChurches'];
				if ( 0 !== $ch ) {
					return $ch;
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
				$zim_where = "nation_id = %d AND zone_id > 0{$z_sub_sql}{$ev_extra_sql}";

				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
				$z_ch = (array) $wpdb->get_results( $wpdb->prepare( "SELECT zone_id, COUNT(DISTINCT id) AS cnt FROM {$p}eemts_churches WHERE {$zch_where} GROUP BY zone_id", ...array_merge( [ $single_nid ], $sub_ch['params'] ) ), ARRAY_A );
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
				$z_ws = (array) $wpdb->get_results( $wpdb->prepare( "SELECT zone_id, COUNT(*) AS completed_ws, COALESCE(SUM(participants_count), 0) AS trained_pax FROM {$p}eemts_workshops WHERE {$zws_where} GROUP BY zone_id", ...array_merge( [ $single_nid ], $sub_ev['params'], $ev_extra_params ) ), ARRAY_A );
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
				$zim_map = [];
				foreach ( $z_im as $zr ) {
					$zim_map[ (int) $zr['zone_id'] ] = (int) $zr['grad_pax'];
				}

				foreach ( $zone_rows as $zr ) {
					$zid  = (int) $zr['id'];
					$ch_z = $zch_map[ $zid ] ?? 0;
					$ws_z = $zws_map[ $zid ]['ws'] ?? 0;
					$tr_z = $zws_map[ $zid ]['trained'] ?? 0;
					$gr_z = $zim_map[ $zid ] ?? 0;
					$zsat = self::classify_zone_saturation( $ch_z, $ws_z, $gr_z );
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
						'traineesEquipped'   => $tr_z,
						'graduatedCount'     => $gr_z,
						'latitude'           => $zlat,
						'longitude'          => $zlng,
					] + $zsat;
				}
			}
		}

		// Determine resolved jurisdiction scope metadata for frontend camera auto-framing.
		$first_nat = $nations_out[0] ?? null;
		$level     = 'global';
		$label     = 'Global Ministry';
		if ( 1 === count( $nations_out ) && is_array( $first_nat ) ) {
			$level = 'nation';
			$label = (string) $first_nat['nation'];
		} elseif ( '' !== $region_filter && 'ALL_CONTINENT' !== $region_filter ) {
			$level = 'region';
			$label = $region_filter;
		} elseif ( '' !== $continent_filter && 'ALL_GLOBAL' !== $continent_filter ) {
			$level = 'continent';
			$label = $continent_filter;
		}

		return new \WP_REST_Response( [
			'success'  => true,
			'scope'    => [
				'level'     => $level,
				'label'     => $label,
				'continent' => is_array( $first_nat ) && '' === $continent_filter ? (string) $first_nat['continent'] : $continent_filter,
				'region'    => $region_filter,
				'nation'    => 'nation' === $level && is_array( $first_nat ) ? (string) $first_nat['nation'] : '',
				'iso2'      => 'nation' === $level && is_array( $first_nat ) ? (string) $first_nat['iso2'] : '',
			],
			'nations'  => $nations_out,
			'zones'    => $zones_out,
			'pins'     => $pins,
			'tiers'    => $tier_counts,
			'xpTotal'  => $xp_total,
			'coverage' => [
				'totalWorkshops'    => $tot_ws,
				'totalChurches'     => $tot_ch,
				'geocodedWorkshops' => $geo_ws,
				'geocodedChurches'  => $geo_ch,
			],
		], 200 );
	}
}
