<?php
namespace EEMTS\Geography;

use EEMTS\Database\CodeGenerator;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class JurisdictionManager {

	public const DEFAULT_CONTINENTS = [
		'Africa',
		'Asia',
		'Europe',
		'Oceania',
		'Eurasia',
		'Latin America',
		'North America',
	];

	/**
	 * Returns complete 4-tier hierarchy: Global -> Continents[] -> Regions[] -> Nations[]
	 *
	 * @return array<string, mixed>
	 */
	public static function get_four_tier_tree( bool $include_inactive = false ): array {
		global $wpdb;
		$c_table = $wpdb->prefix . 'eemts_continents';
		$r_table = $wpdb->prefix . 'eemts_regions';
		$n_table = $wpdb->prefix . 'eemts_nations';

		$c_where = $include_inactive ? '' : 'WHERE is_active = 1';
		$r_where = $include_inactive ? '' : 'WHERE is_active = 1';
		$n_where = $include_inactive ? '' : 'WHERE is_active = 1';

		$continents = $wpdb->get_results( "SELECT * FROM {$c_table} {$c_where} ORDER BY sort_order ASC, name ASC" );
		$regions    = $wpdb->get_results( "SELECT * FROM {$r_table} {$r_where} ORDER BY sort_order ASC, name ASC" );
		$nations    = $wpdb->get_results( "SELECT * FROM {$n_table} {$n_where} ORDER BY name ASC" );

		$nations_by_region  = [];
		$unassigned_by_cont = [];

		foreach ( (array) $nations as $n ) {
			$item = [
				'id'           => (int) $n->id,
				'continent_id' => (int) $n->continent_id,
				'region_id'    => (int) $n->region_id,
				'name'         => (string) $n->name,
				'iso_code'     => (string) $n->iso_code,
				'flag'         => WorldNations::get_flag( (string) $n->name ),
				'nd_name'      => (string) $n->nd_name,
				'nd_email'     => (string) $n->nd_email,
				'coord_name'   => (string) $n->coord_name,
				'coord_email'  => (string) $n->coord_email,
				'is_active'    => (bool) $n->is_active,
			];

			if ( (int) $n->region_id > 0 ) {
				$nations_by_region[ (int) $n->region_id ][] = $item;
			} else {
				$unassigned_by_cont[ (int) $n->continent_id ][] = $item;
			}
		}

		$regions_by_cont = [];
		foreach ( (array) $regions as $r ) {
			$rid = (int) $r->id;
			$cid = (int) $r->continent_id;
			$regions_by_cont[ $cid ][] = [
				'id'           => $rid,
				'continent_id' => $cid,
				'name'         => (string) $r->name,
				'sort_order'   => (int) $r->sort_order,
				'is_active'    => (bool) $r->is_active,
				'nations'      => $nations_by_region[ $rid ] ?? [],
			];
		}

		$continent_nodes = [];
		foreach ( (array) $continents as $c ) {
			$cid        = (int) $c->id;
			$reg_list   = $regions_by_cont[ $cid ] ?? [];
			$unassigned = $unassigned_by_cont[ $cid ] ?? [];

			if ( ! empty( $unassigned ) ) {
				$reg_list[] = [
					'id'           => 0,
					'continent_id' => $cid,
					'name'         => 'General Region',
					'sort_order'   => 999,
					'is_active'    => true,
					'nations'      => $unassigned,
				];
			}

			$continent_nodes[] = [
				'id'         => $cid,
				'slug'       => (string) $c->slug,
				'name'       => (string) $c->name,
				'sort_order' => (int) $c->sort_order,
				'is_active'  => (bool) $c->is_active,
				'regions'    => $reg_list,
			];
		}

		return [
			'tier'       => 'Global',
			'label'      => 'Global (All Continents)',
			'continents' => $continent_nodes,
		];
	}

	public static function add_continent( string $name, int $sort_order = 99 ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_continents';
		$clean = sanitize_text_field( trim( $name ) );
		if ( $clean === '' ) {
			return [ 'error' => 'Continent name cannot be empty.' ];
		}
		$slug   = sanitize_title( $clean );
		$exists = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$table} WHERE slug = %s OR LOWER(name) = %s", $slug, strtolower( $clean ) ) );
		if ( $exists > 0 ) {
			return [ 'id' => $exists ];
		}
		$ok = $wpdb->insert(
			$table,
			[
				'slug'       => $slug,
				'name'       => $clean,
				'sort_order' => $sort_order,
				'is_active'  => 1,
			],
			[ '%s', '%s', '%d', '%d' ]
		);
		return $ok ? [ 'id' => (int) $wpdb->insert_id ] : [ 'error' => 'Could not add continent.' ];
	}

	public static function upsert_region( array $input ): array {
		global $wpdb;
		$r_table = $wpdb->prefix . 'eemts_regions';
		$c_table = $wpdb->prefix . 'eemts_continents';

		$id           = isset( $input['id'] ) ? (int) $input['id'] : 0;
		$continent_id = isset( $input['continent_id'] ) ? (int) $input['continent_id'] : 0;
		$name         = sanitize_text_field( (string) ( $input['name'] ?? '' ) );
		$sort_order   = isset( $input['sort_order'] ) ? (int) $input['sort_order'] : 0;

		if ( $name === '' ) {
			return [ 'error' => 'Region name is required.' ];
		}

		if ( $continent_id <= 0 && ! empty( $input['continent_name'] ) ) {
			$continent_id = (int) $wpdb->get_var(
				$wpdb->prepare( "SELECT id FROM {$c_table} WHERE name = %s", sanitize_text_field( (string) $input['continent_name'] ) )
			);
		}
		if ( $continent_id <= 0 ) {
			return [ 'error' => 'A valid parent Continent is required.' ];
		}

		$data = [
			'continent_id' => $continent_id,
			'name'         => $name,
			'sort_order'   => $sort_order,
			'is_active'    => isset( $input['is_active'] ) ? (int) (bool) $input['is_active'] : 1,
		];

		if ( $id > 0 ) {
			$ok = $wpdb->update( $r_table, $data, [ 'id' => $id ], [ '%d', '%s', '%d', '%d' ], [ '%d' ] );
			return false !== $ok ? [ 'id' => $id ] : [ 'error' => 'Failed to update region.' ];
		}

		$existing = (int) $wpdb->get_var(
			$wpdb->prepare( "SELECT id FROM {$r_table} WHERE continent_id = %d AND LOWER(name) = %s", $continent_id, strtolower( $name ) )
		);
		if ( $existing > 0 ) {
			$wpdb->update( $r_table, $data, [ 'id' => $existing ], [ '%d', '%s', '%d', '%d' ], [ '%d' ] );
			return [ 'id' => $existing ];
		}

		$ok = $wpdb->insert( $r_table, $data, [ '%d', '%s', '%d', '%d' ] );
		return false !== $ok ? [ 'id' => (int) $wpdb->insert_id ] : [ 'error' => 'Failed to create region.' ];
	}

	public static function upsert_nation( array $input ): array {
		global $wpdb;
		$n_table = $wpdb->prefix . 'eemts_nations';
		$r_table = $wpdb->prefix . 'eemts_regions';
		$c_table = $wpdb->prefix . 'eemts_continents';

		$id           = isset( $input['id'] ) ? (int) $input['id'] : 0;
		$continent_id = isset( $input['continent_id'] ) ? (int) $input['continent_id'] : 0;
		$region_id    = isset( $input['region_id'] ) ? (int) $input['region_id'] : 0;
		$name         = sanitize_text_field( (string) ( $input['name'] ?? '' ) );

		if ( $name === '' ) {
			return [ 'error' => 'Nation name is required.' ];
		}

		if ( $region_id > 0 && $continent_id <= 0 ) {
			$continent_id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT continent_id FROM {$r_table} WHERE id = %d", $region_id ) );
		}
		if ( $continent_id <= 0 && ! empty( $input['continent_name'] ) ) {
			$continent_id = (int) $wpdb->get_var(
				$wpdb->prepare( "SELECT id FROM {$c_table} WHERE name = %s", sanitize_text_field( (string) $input['continent_name'] ) )
			);
		}
		if ( $continent_id <= 0 ) {
			return [ 'error' => 'Valid Continent is required.' ];
		}

		$raw_iso  = strtoupper( preg_replace( '/[^A-Za-z]/', '', (string) ( $input['iso_code'] ?? '' ) ) );
		$wn_meta  = WorldNations::find_by_name( $name );
		$iso_code = strlen( $raw_iso ) === 3 ? $raw_iso : ( $wn_meta ? (string) $wn_meta['iso3'] : CodeGenerator::get_smart_iso_prefix( $name ) );

		$record = [
			'continent_id' => $continent_id,
			'region_id'    => $region_id,
			'name'         => $name,
			'iso_code'     => $iso_code,
			'nd_name'      => sanitize_text_field( (string) ( $input['nd_name'] ?? '' ) ),
			'nd_email'     => sanitize_email( (string) ( $input['nd_email'] ?? '' ) ),
			'coord_name'   => sanitize_text_field( (string) ( $input['coord_name'] ?? '' ) ),
			'coord_email'  => sanitize_email( (string) ( $input['coord_email'] ?? '' ) ),
			'is_active'    => isset( $input['is_active'] ) ? (int) (bool) $input['is_active'] : 1,
		];
		$formats = [ '%d', '%d', '%s', '%s', '%s', '%s', '%s', '%s', '%d' ];

		if ( $id > 0 ) {
			$ok = $wpdb->update( $n_table, $record, [ 'id' => $id ], $formats, [ '%d' ] );
			return false !== $ok ? [ 'id' => $id ] : [ 'error' => 'Failed to update nation.' ];
		}

		$existing = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$n_table} WHERE continent_id = %d AND LOWER(name) = %s", $continent_id, strtolower( $name ) ) );
		if ( $existing > 0 ) {
			$wpdb->update( $n_table, $record, [ 'id' => $existing ], $formats, [ '%d' ] );
			return [ 'id' => $existing ];
		}

		$ok = $wpdb->insert( $n_table, $record, $formats );
		return false !== $ok ? [ 'id' => (int) $wpdb->insert_id ] : [ 'error' => 'Failed to create nation.' ];
	}

	/**
	 * Validates and normalizes an optional ISO 3166-2 / TopoJSON zone geo_code.
	 *
	 * @param mixed $raw
	 * @return array{geo_code: string, error?: string}
	 */
	public static function sanitize_geo_code( $raw ): array {
		$clean = strtoupper( trim( sanitize_text_field( (string) ( $raw ?? '' ) ) ) );
		if ( ! preg_match( '/^[A-Z0-9-]{0,40}$/', $clean ) ) {
			return [
				'geo_code' => '',
				'error'    => 'Zone geo_code must be at most 40 uppercase alphanumeric or hyphen characters.',
			];
		}
		return [ 'geo_code' => $clean ];
	}

	/**
	 * Lists Local Area Teams (LAT / zones) for a nation, including optional geo_code.
	 *
	 * @return list<array<string, mixed>>
	 */
	public static function get_zones( int $nation_id, bool $include_inactive = false ): array {
		global $wpdb;
		if ( $nation_id <= 0 ) {
			return [];
		}
		$z_table = $wpdb->prefix . 'eemts_zones';
		$where   = $include_inactive ? 'nation_id = %d' : 'nation_id = %d AND is_active = 1';
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$rows = (array) $wpdb->get_results(
			$wpdb->prepare(
				"SELECT id, nation_id, name, code, geo_code, coord_name, coord_email, sort_order, is_active FROM {$z_table} WHERE {$where} ORDER BY sort_order ASC, name ASC",
				$nation_id
			),
			ARRAY_A
		);
		$out = [];
		foreach ( $rows as $r ) {
			$out[] = [
				'id'          => (int) ( $r['id'] ?? 0 ),
				'nation_id'   => (int) ( $r['nation_id'] ?? 0 ),
				'name'        => (string) ( $r['name'] ?? '' ),
				'code'        => (string) ( $r['code'] ?? '' ),
				'geo_code'    => (string) ( $r['geo_code'] ?? '' ),
				'coord_name'  => (string) ( $r['coord_name'] ?? '' ),
				'coord_email' => (string) ( $r['coord_email'] ?? '' ),
				'sort_order'  => (int) ( $r['sort_order'] ?? 0 ),
				'is_active'   => (bool) ( $r['is_active'] ?? true ),
			];
		}
		return $out;
	}

	/**
	 * Creates or updates a Local Area Team — LAT (Tier 5).
	 *
	 * @param array<string, mixed> $input
	 * @return array<string, mixed>
	 */
	public static function upsert_zone( array $input ): array {
		global $wpdb;
		$z_table   = $wpdb->prefix . 'eemts_zones';
		$id        = (int) ( $input['id'] ?? 0 );
		$nation_id = (int) ( $input['nation_id'] ?? 0 );
		$name      = sanitize_text_field( (string) ( $input['name'] ?? '' ) );

		if ( $nation_id <= 0 || '' === $name ) {
			return [ 'error' => 'Nation and LAT (Local Area Team) Name are required.' ];
		}

		$code = sanitize_text_field( (string) ( $input['code'] ?? '' ) );
		if ( '' === $code ) {
			$cnt  = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$z_table} WHERE nation_id = %d", $nation_id ) );
			$code = sprintf( 'ZN-%d-%02d', $nation_id, $cnt + 1 );
		}

		$has_geo  = array_key_exists( 'geo_code', $input ) || array_key_exists( 'geoCode', $input );
		$geo_code = '';
		if ( $has_geo ) {
			$geo_check = self::sanitize_geo_code( $input['geo_code'] ?? $input['geoCode'] ?? '' );
			if ( isset( $geo_check['error'] ) ) {
				return [ 'error' => $geo_check['error'] ];
			}
			$geo_code = $geo_check['geo_code'];
		}

		$record = [
			'nation_id'   => $nation_id,
			'name'        => $name,
			'code'        => $code,
			'coord_name'  => sanitize_text_field( (string) ( $input['coord_name'] ?? '' ) ),
			'coord_email' => sanitize_email( (string) ( $input['coord_email'] ?? '' ) ),
			'sort_order'  => (int) ( $input['sort_order'] ?? 0 ),
			'is_active'   => isset( $input['is_active'] ) ? (int) (bool) $input['is_active'] : 1,
		];
		$formats = [ '%d', '%s', '%s', '%s', '%s', '%d', '%d' ];
		if ( $has_geo ) {
			$record['geo_code'] = $geo_code;
			$formats[]          = '%s';
		}

		if ( $id > 0 ) {
			$ok = $wpdb->update( $z_table, $record, [ 'id' => $id ], $formats, [ '%d' ] );
			return false !== $ok ? [ 'id' => $id ] : [ 'error' => 'Failed to update LAT.' ];
		}

		$existing = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$z_table} WHERE nation_id = %d AND LOWER(name) = %s LIMIT 1", $nation_id, strtolower( $name ) ) );
		if ( $existing > 0 ) {
			$wpdb->update( $z_table, $record, [ 'id' => $existing ], $formats, [ '%d' ] );
			return [ 'id' => $existing ];
		}

		$ok = $wpdb->insert( $z_table, $record, $formats );
		return false !== $ok ? [ 'id' => (int) $wpdb->insert_id ] : [ 'error' => 'Failed to create LAT.' ];
	}

	/**
	 * Creates or updates a persistent Local Church / Partner Organization profile (Tier 6).
	 *
	 * @param array<string, mixed> $input
	 * @return array<string, mixed>
	 */
	public static function upsert_church( array $input ): array {
		global $wpdb;
		$c_table   = $wpdb->prefix . 'eemts_churches';
		$id        = (int) ( $input['id'] ?? 0 );
		$nation_id = (int) ( $input['nation_id'] ?? 0 );
		$zone_id   = (int) ( $input['zone_id'] ?? 0 );
		$name      = sanitize_text_field( (string) ( $input['name'] ?? '' ) );

		if ( $nation_id <= 0 || '' === $name ) {
			return [ 'error' => 'Nation and Local Church Name are required.' ];
		}

		if ( $zone_id <= 0 ) {
			$zone_id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_zones WHERE nation_id = %d AND is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 1", $nation_id ) );
		}

		$record = [
			'nation_id'            => $nation_id,
			'zone_id'              => $zone_id,
			'name'                 => $name,
			'denomination'         => sanitize_text_field( (string) ( $input['denomination'] ?? '' ) ),
			'city_town'            => sanitize_text_field( (string) ( $input['city_town'] ?? '' ) ),
			'pastor_name'          => sanitize_text_field( (string) ( $input['pastor_name'] ?? '' ) ),
			'pastor_phone'         => sanitize_text_field( (string) ( $input['pastor_phone'] ?? '' ) ),
			'coord_name'           => sanitize_text_field( (string) ( $input['coord_name'] ?? '' ) ),
			'coord_phone'          => sanitize_text_field( (string) ( $input['coord_phone'] ?? '' ) ),
			'coord_email'          => sanitize_email( (string) ( $input['coord_email'] ?? '' ) ),
			'source_workshop_code' => sanitize_text_field( (string) ( $input['source_workshop_code'] ?? '' ) ),
			'is_active'            => isset( $input['is_active'] ) ? (int) (bool) $input['is_active'] : 1,
		];
		$formats = [ '%d', '%d', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%d' ];
		if ( array_key_exists( 'latitude', $input ) && array_key_exists( 'longitude', $input ) ) {
			$record['latitude']  = null !== $input['latitude'] ? (float) $input['latitude'] : null;
			$record['longitude'] = null !== $input['longitude'] ? (float) $input['longitude'] : null;
			$formats[]           = '%f';
			$formats[]           = '%f';
		}

		if ( $id > 0 ) {
			$ok = $wpdb->update( $c_table, $record, [ 'id' => $id ], $formats, [ '%d' ] );
			return false !== $ok ? [ 'id' => $id ] : [ 'error' => 'Failed to update local church.' ];
		}

		$existing = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$c_table} WHERE nation_id = %d AND LOWER(name) = %s LIMIT 1", $nation_id, strtolower( $name ) ) );
		if ( $existing > 0 ) {
			if ( '' === $record['source_workshop_code'] ) {
				unset( $record['source_workshop_code'] );
				$formats = [ '%d', '%d', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%d' ];
				if ( array_key_exists( 'latitude', $record ) ) {
					$formats[] = '%f';
					$formats[] = '%f';
				}
			}
			$wpdb->update( $c_table, $record, [ 'id' => $existing ], $formats, [ '%d' ] );
			return [ 'id' => $existing ];
		}

		$ok = $wpdb->insert( $c_table, $record, $formats );
		return false !== $ok ? [ 'id' => (int) $wpdb->insert_id ] : [ 'error' => 'Failed to create local church.' ];
	}

	/**
	 * Finds or creates a persistent Local Church record when saving or importing a Workshop or Implementation.
	 *
	 * @param array<string, string> $contact
	 */
	public static function ensure_church_for_record( int $nation_id, int $zone_id, string $church_name, string $city_town = '', array $contact = [], string $source_ws_code = '' ): int {
		global $wpdb;
		$clean_name = trim( $church_name );
		if ( $nation_id <= 0 || '' === $clean_name ) {
			return 0;
		}
		$c_table  = $wpdb->prefix . 'eemts_churches';
		$existing = $wpdb->get_row( $wpdb->prepare( "SELECT id, zone_id, source_workshop_code, coord_name, coord_phone, coord_email FROM {$c_table} WHERE nation_id = %d AND LOWER(name) = %s LIMIT 1", $nation_id, strtolower( $clean_name ) ) );

		if ( $zone_id <= 0 ) {
			$zone_id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_zones WHERE nation_id = %d AND is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 1", $nation_id ) );
		}

		if ( $existing ) {
			$upd = [];
			if ( (int) $existing->zone_id <= 0 && $zone_id > 0 ) {
				$upd['zone_id'] = $zone_id;
			}
			if ( '' === (string) $existing->source_workshop_code && '' !== $source_ws_code ) {
				$upd['source_workshop_code'] = sanitize_text_field( $source_ws_code );
			}
			if ( '' === (string) $existing->coord_name && ! empty( $contact['coord_name'] ) ) {
				$upd['coord_name'] = sanitize_text_field( (string) $contact['coord_name'] );
			}
			if ( '' === (string) $existing->coord_phone && ! empty( $contact['coord_phone'] ) ) {
				$upd['coord_phone'] = sanitize_text_field( (string) $contact['coord_phone'] );
			}
			if ( '' === (string) $existing->coord_email && ! empty( $contact['coord_email'] ) ) {
				$upd['coord_email'] = sanitize_email( (string) $contact['coord_email'] );
			}
			if ( ! empty( $upd ) ) {
				$wpdb->update( $c_table, $upd, [ 'id' => (int) $existing->id ] );
			}
			return (int) $existing->id;
		}

		$res = self::upsert_church( [
			'nation_id'            => $nation_id,
			'zone_id'              => $zone_id,
			'name'                 => $clean_name,
			'city_town'            => $city_town,
			'coord_name'           => $contact['coord_name'] ?? '',
			'coord_phone'          => $contact['coord_phone'] ?? '',
			'coord_email'          => $contact['coord_email'] ?? '',
			'source_workshop_code' => $source_ws_code,
		] );
		return (int) ( $res['id'] ?? 0 );
	}
}
