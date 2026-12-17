<?php
namespace EEMTS\Database;

use EEMTS\Logging\SystemLogger;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class CodeGenerator {

	private const SMART_ISO_MAP = [
		'MALI'                     => 'MLI',
		'MALAWI'                   => 'MWI',
		'NIGER'                    => 'NER',
		'NIGERIA'                  => 'NGA',
		'MADAGASCAR'               => 'MDG',
		'MAURITANIA'               => 'MRT',
		'MAURITIUS'                => 'MUS',
		'ZAMBIA'                   => 'ZMB',
		'ZIMBABWE'                 => 'ZWE',
		"COTE D'IVOIRE"            => 'CIV',
		'CÔTE D’IVOIRE'            => 'CIV',
		"CÔTE D'IVOIRE"            => 'CIV',
		'IVORY COAST'              => 'CIV',
		'CENTRAL AFRICAN REPUBLIC' => 'CAF',
		'SOUTH AFRICA'             => 'ZAF',
		'SOUTH SUDAN'              => 'SSD',
		'BURKINA FASO'             => 'BFA',
		'EQUATORIAL GUINEA'        => 'GNQ',
		'DRC-EAST'                 => 'DRE',
		'DRC-WEST'                 => 'DRW',
		'DRC'                      => 'COD',
		'CONGO'                    => 'COG',
		'SENEGAL'                  => 'SEN',
		'SEYCHELLES'               => 'SYC',
		'GAMBIA'                   => 'GMB',
		'GUINEA'                   => 'GIN',
		'GUINEA-BISSAU'            => 'GNB',
		'SOMALIA'                  => 'SOM',
		'SOMALILAND'               => 'SML',
	];

	public static function get_smart_iso_prefix( string $nation_name, string $stored_iso = '' ): string {
		$stored_clean = strtoupper( preg_replace( '/[^A-Za-z]/', '', $stored_iso ) );
		if ( strlen( $stored_clean ) === 3 ) {
			return $stored_clean;
		}

		// Multibyte-aware so accented names (e.g. "Côte d’Ivoire") match the map. Accented letters are
		// stripped below either way, so the initials fallback is unchanged.
		$clean = function_exists( 'mb_strtoupper' ) ? mb_strtoupper( trim( $nation_name ), 'UTF-8' ) : strtoupper( trim( $nation_name ) );
		if ( $clean === '' ) {
			return 'UNK';
		}

		if ( isset( self::SMART_ISO_MAP[ $clean ] ) ) {
			return self::SMART_ISO_MAP[ $clean ];
		}

		$words = preg_split( '/\s+/', preg_replace( '/[^A-Z0-9\s]/', '', $clean ) );
		$words = array_values( array_filter( (array) $words, static function ( string $w ): bool {
			return $w !== '';
		} ) );

		if ( count( $words ) >= 3 ) {
			return substr( $words[0], 0, 1 ) . substr( $words[1], 0, 1 ) . substr( $words[2], 0, 1 );
		}

		if ( count( $words ) === 2 ) {
			return substr( $words[0], 0, 1 ) . substr( str_pad( $words[1], 2, 'X' ), 0, 2 );
		}

		$single     = $words[0] ?? $clean;
		$first_char = substr( $single, 0, 1 );
		$consonants = preg_replace( '/[AEIOU]/', '', substr( $single, 1 ) );
		$candidate  = $first_char . $consonants;

		if ( strlen( $candidate ) >= 3 ) {
			return substr( $candidate, 0, 3 );
		}

		return str_pad( substr( $single, 0, 3 ), 3, 'X' );
	}

	/**
	 * Generates next unique sequential code inside a MySQL transaction with FOR UPDATE row lock.
	 *
	 * @return array{code?: string, seq?: int, error?: string}
	 */
	public static function next_code( string $entity_type, int $nation_id, string $prefix, bool $use_transaction = true ): array {
		global $wpdb;

		$entity_type = strtolower( trim( $entity_type ) );
		$prefix      = strtoupper( preg_replace( '/[^A-Za-z0-9]/', '', $prefix ) );

		if ( ! in_array( $entity_type, [ 'workshop', 'implementation', 'story' ], true ) ) {
			return [ 'error' => 'Invalid entity type for code generation.' ];
		}
		if ( 'story' === $entity_type && $prefix === '' ) {
			$prefix = 'ST';
		}
		if ( $nation_id <= 0 || $prefix === '' ) {
			return [ 'error' => 'Nation and program prefix are required to generate a code.' ];
		}

		$nations_table = $wpdb->prefix . 'eemts_nations';
		$seq_table     = $wpdb->prefix . 'eemts_code_sequences';
		$data_table    = $wpdb->prefix . ( 'workshop' === $entity_type ? 'eemts_workshops' : ( 'story' === $entity_type ? 'eemts_stories' : 'eemts_implementations' ) );
		$code_col      = 'story' === $entity_type ? 'record_code' : 'code';

		$nation = $wpdb->get_row(
			$wpdb->prepare( "SELECT id, name, iso_code FROM {$nations_table} WHERE id = %d", $nation_id )
		);
		if ( ! $nation ) {
			return [ 'error' => 'Selected nation does not exist.' ];
		}

		$iso3     = self::get_smart_iso_prefix( (string) $nation->name, (string) $nation->iso_code );
		$code_tag = 'story' === $entity_type ? 'ST' : ( 'implementation' === $entity_type ? ( 'IMP-' . $prefix ) : $prefix );

		if ( $use_transaction ) {
			$wpdb->query( 'START TRANSACTION' );
		}

		$seq_row = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT id, last_number FROM {$seq_table} WHERE entity_type = %s AND nation_id = %d FOR UPDATE",
				$entity_type,
				$nation_id
			)
		);

		if ( ! $seq_row ) {
			if ( 'story' === $entity_type ) {
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin table/column identifiers.
				$existing_sql = $wpdb->prepare( "SELECT {$code_col} FROM {$data_table} WHERE nation_id = %d AND record_type = 'standalone'", $nation_id );
			} else {
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- internal plugin table/column identifiers.
				$existing_sql = $wpdb->prepare( "SELECT {$code_col} FROM {$data_table} WHERE nation_id = %d", $nation_id );
			}
			// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- prepared above.
			$existing_codes = $wpdb->get_col( $existing_sql );
			$max_found = 0;
			foreach ( (array) $existing_codes as $existing_code ) {
				$parts = explode( '-', (string) $existing_code );
				$tail  = end( $parts );
				if ( is_numeric( $tail ) && (int) $tail > $max_found ) {
					$max_found = (int) $tail;
				}
			}

			$next_num = $max_found + 1;
			$inserted = $wpdb->insert(
				$seq_table,
				[
					'entity_type' => $entity_type,
					'nation_id'   => $nation_id,
					'last_number' => $next_num,
				],
				[ '%s', '%d', '%d' ]
			);
			if ( false === $inserted ) {
				if ( $use_transaction ) {
					$wpdb->query( 'ROLLBACK' );
				}
				SystemLogger::error( 'database', 'CodeGenerator failed to initialize sequence lock', [ 'entity_type' => $entity_type, 'nation_id' => $nation_id ] );
				return [ 'error' => 'Failed to initialize sequence lock.' ];
			}
		} else {
			$next_num = (int) $seq_row->last_number + 1;
			$updated  = $wpdb->update(
				$seq_table,
				[ 'last_number' => $next_num ],
				[ 'id' => (int) $seq_row->id ],
				[ '%d' ],
				[ '%d' ]
			);
			if ( false === $updated ) {
				if ( $use_transaction ) {
					$wpdb->query( 'ROLLBACK' );
				}
				SystemLogger::error( 'database', 'CodeGenerator failed to increment locked sequence', [ 'entity_type' => $entity_type, 'nation_id' => $nation_id ] );
				return [ 'error' => 'Failed to increment locked sequence.' ];
			}
		}

		$format_code = static function ( int $num ) use ( $entity_type, $code_tag, $iso3 ): string {
			return 'story' === $entity_type
				? sprintf( '%s-%s-%04d', $code_tag, $iso3, $num )
				: sprintf( '%s-%s-%d', $code_tag, $iso3, $num );
		};

		$code = $format_code( $next_num );

		while ( (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$data_table} WHERE {$code_col} = %s", $code ) ) > 0 ) {
			$next_num++;
			$code = $format_code( $next_num );
			$wpdb->update(
				$seq_table,
				[ 'last_number' => $next_num ],
				[ 'entity_type' => $entity_type, 'nation_id' => $nation_id ],
				[ '%d' ],
				[ '%s', '%d' ]
			);
		}

		if ( $use_transaction ) {
			$wpdb->query( 'COMMIT' );
		}

		return [
			'code' => $code,
			'seq'  => $next_num,
		];
	}
}
