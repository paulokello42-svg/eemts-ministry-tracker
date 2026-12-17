<?php
namespace EEMTS\Api\Controllers;

use EEMTS\Api\RestRoutes;
use EEMTS\Geography\WorldNations;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Gamified GIS Ministry Saturation Map endpoint (v6.12.0 Wave D, Item #7).
 */
class GisController {

	/**
	 * Classifies a nation's ministry saturation score into a 5-tier gamified progression.
	 *
	 * @return array<string, mixed>
	 */
	public static function classify_saturation( int $active_churches, int $completed_workshops, int $graduated ): array {
		$points = ( $active_churches * 50 ) + ( $completed_workshops * 15 ) + (int) round( $graduated * 0.5 );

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
			return [
				'tier'           => 3,
				'label'          => 'Thriving',
				'badge'          => 'Growing Movement',
				'points'         => $points,
				'nextTierPoints' => 2500,
				'progressPct'    => min( 99, (int) round( ( ( $points - 800 ) / 1700 ) * 100 ) ),
			];
		}
		if ( $points >= 250 || $active_churches >= 3 ) {
			return [
				'tier'           => 2,
				'label'          => 'Growing',
				'badge'          => 'Active Equipping',
				'points'         => $points,
				'nextTierPoints' => 800,
				'progressPct'    => min( 99, max( 1, (int) round( ( ( $points - 250 ) / 550 ) * 100 ) ) ),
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

		$nation_filter = sanitize_text_field( (string) ( $request->get_param( 'nation' ) ?? '' ) );
		$nids          = ScaleReadController::resolve_scoped_nation_ids( $ctx, $nation_filter );
		if ( empty( $nids ) ) {
			return new \WP_REST_Response( [
				'success' => true,
				'nations' => [],
				'pins'    => [],
				'tiers'   => [ 0 => 0, 1 => 0, 2 => 0, 3 => 0, 4 => 0 ],
				'xpTotal' => 0,
			], 200 );
		}

		$p      = $wpdb->prefix;
		$ph     = implode( ',', array_fill( 0, count( $nids ), '%d' ) );
		$sub_ch = ScaleReadController::subscope_sql_clause( $ctx, 'zone_id', 'id' );
		$sub_ev = ScaleReadController::subscope_sql_clause( $ctx, 'zone_id', 'church_id' );
		$ch_w   = "nation_id IN ({$ph}) AND is_active = 1" . ( '' !== $sub_ch['sql'] ? ' AND ' . $sub_ch['sql'] : '' );
		$ws_w   = "nation_id IN ({$ph}) AND status = 'Completed'" . ( '' !== $sub_ev['sql'] ? ' AND ' . $sub_ev['sql'] : '' );
		$im_w   = "nation_id IN ({$ph})" . ( '' !== $sub_ev['sql'] ? ' AND ' . $sub_ev['sql'] : '' );

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$nat_rows = (array) $wpdb->get_results( $wpdb->prepare( "SELECT id, name FROM {$p}eemts_nations WHERE id IN ({$ph}) AND is_active = 1 ORDER BY name ASC", ...$nids ), ARRAY_A );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$ch_counts = (array) $wpdb->get_results( $wpdb->prepare( "SELECT nation_id, COUNT(DISTINCT id) AS cnt FROM {$p}eemts_churches WHERE {$ch_w} GROUP BY nation_id", ...array_merge( $nids, $sub_ch['params'] ) ), ARRAY_A );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$ws_counts = (array) $wpdb->get_results( $wpdb->prepare( "SELECT nation_id, COUNT(*) AS completed_ws, COALESCE(SUM(participants_count), 0) AS trained_pax FROM {$p}eemts_workshops WHERE {$ws_w} GROUP BY nation_id", ...array_merge( $nids, $sub_ev['params'] ) ), ARRAY_A );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$im_counts = (array) $wpdb->get_results( $wpdb->prepare( "SELECT nation_id, COALESCE(SUM(grad_participants), 0) AS grad_pax FROM {$p}eemts_implementations WHERE {$im_w} GROUP BY nation_id", ...array_merge( $nids, $sub_ev['params'] ) ), ARRAY_A );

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

		$tier_counts = [ 0 => 0, 1 => 0, 2 => 0, 3 => 0, 4 => 0 ];
		$xp_total    = 0;
		$nations_out = [];

		foreach ( $nat_rows as $nr ) {
			$nid   = (int) $nr['id'];
			$nname = (string) $nr['name'];
			$ch    = $ch_map[ $nid ] ?? 0;
			$ws    = $ws_map[ $nid ]['ws'] ?? 0;
			$tr    = $ws_map[ $nid ]['trained'] ?? 0;
			$gr    = $im_map[ $nid ] ?? 0;
			$sat   = self::classify_saturation( $ch, $ws, $gr );
			$wmeta = $world_idx[ strtolower( trim( $nname ) ) ] ?? [ 'iso2' => '', 'continent' => '' ];

			$tier_counts[ $sat['tier'] ]++;
			$xp_total     += (int) $sat['points'];
			$nations_out[] = [
				'nationId'           => $nid,
				'nation'             => $nname,
				'iso2'               => $wmeta['iso2'],
				'continent'          => $wmeta['continent'],
				'activeChurches'     => $ch,
				'completedWorkshops' => $ws,
				'traineesEquipped'   => $tr,
				'graduatedCount'     => $gr,
			] + $sat;
		}

		$sub_wpin = ScaleReadController::subscope_sql_clause( $ctx, 'w.zone_id', 'w.church_id' );
		$sub_cpin = ScaleReadController::subscope_sql_clause( $ctx, 'c.zone_id', 'c.id' );
		$wpin_w   = "w.nation_id IN ({$ph}) AND w.latitude IS NOT NULL AND w.longitude IS NOT NULL" . ( '' !== $sub_wpin['sql'] ? ' AND ' . $sub_wpin['sql'] : '' );
		$cpin_w   = "c.nation_id IN ({$ph}) AND c.is_active = 1 AND c.latitude IS NOT NULL AND c.longitude IS NOT NULL" . ( '' !== $sub_cpin['sql'] ? ' AND ' . $sub_cpin['sql'] : '' );

		// Optional GPS pins (workshops + churches that recorded decimal coordinates).
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$ws_pins = (array) $wpdb->get_results( $wpdb->prepare(
			"SELECT w.code AS ref, n.name AS nation, w.host AS label, w.status, w.latitude, w.longitude, 'workshop' AS kind
			 FROM {$p}eemts_workshops w
			 JOIN {$p}eemts_nations n ON w.nation_id = n.id
			 WHERE {$wpin_w}
			 ORDER BY w.id DESC LIMIT 250",
			...array_merge( $nids, $sub_wpin['params'] )
		), ARRAY_A );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$ch_pins = (array) $wpdb->get_results( $wpdb->prepare(
			"SELECT CONCAT('CH-', c.id) AS ref, n.name AS nation, c.name AS label, 'Active' AS status, c.latitude, c.longitude, 'church' AS kind
			 FROM {$p}eemts_churches c
			 JOIN {$p}eemts_nations n ON c.nation_id = n.id
			 WHERE {$cpin_w}
			 ORDER BY c.id DESC LIMIT 250",
			...array_merge( $nids, $sub_cpin['params'] )
		), ARRAY_A );

		$pins = [];
		foreach ( array_merge( $ws_pins, $ch_pins ) as $pin ) {
			$pins[] = [
				'ref'       => (string) ( $pin['ref'] ?? '' ),
				'kind'      => (string) ( $pin['kind'] ?? 'workshop' ),
				'nation'    => (string) ( $pin['nation'] ?? '' ),
				'label'     => (string) ( $pin['label'] ?? '' ),
				'status'    => (string) ( $pin['status'] ?? '' ),
				'latitude'  => (float) $pin['latitude'],
				'longitude' => (float) $pin['longitude'],
			];
		}

		return new \WP_REST_Response( [
			'success' => true,
			'nations' => $nations_out,
			'pins'    => $pins,
			'tiers'   => $tier_counts,
			'xpTotal' => $xp_total,
		], 200 );
	}
}
