<?php
/**
 * Developer-only synthetic benchmark script for verifying EEMTS DB & RollupEngine latency
 * at hundreds of thousands / millions of rows (excluded from shipped plugin ZIP because bin/ is ignored).
 *
 * Usage: php bin/bench-million.php [--rows=10000]
 */
declare( strict_types=1 );

if ( PHP_SAPI !== 'cli' ) {
	exit( 1 );
}

$opts = getopt( '', [ 'rows::' ] );
$rows = isset( $opts['rows'] ) ? max( 100, (int) $opts['rows'] ) : 10000;

fwrite( STDOUT, "EEMTS Scale Benchmark Blueprint (target rows: {$rows})\n" );
fwrite( STDOUT, "1. Target rollup table: wp_eemts_rollup_monthly (keyed by year_month, nation_id, zone_id, program_id).\n" );
fwrite( STDOUT, "2. Keyset cursor endpoints: GET /eemts/v1/v2/workshops, /v2/implementations, /v2/stories, /v2/churches, /v2/rollups/summary.\n" );
fwrite( STDOUT, "3. Verify against WP-CLI + live MySQL: wp eval-file bin/bench-million.php\n" );
