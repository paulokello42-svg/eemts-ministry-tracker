<?php
/**
 * PHPCS baseline gate (6.9.6, audit P2-10).
 *
 * PHPCS has no baseline of its own. This runs it with phpcs.xml.dist, counts violations per file and
 * sniff, and fails when any count rises above phpcs-baseline.json, so new code meets the rules while
 * the existing findings (mostly table names interpolated from $wpdb->prefix) are paid down over time.
 *
 *   php bin/phpcs-baseline.php            check (CI)
 *   php bin/phpcs-baseline.php --update   rewrite the baseline after fixing findings
 */

declare( strict_types=1 );

$root     = dirname( __DIR__ );
$baseline = $root . '/phpcs-baseline.json';
$update   = in_array( '--update', $argv, true );

$cmd = escapeshellarg( PHP_BINARY ) . ' ' . escapeshellarg( $root . '/vendor/squizlabs/php_codesniffer/bin/phpcs' )
	. ' --standard=' . escapeshellarg( $root . '/phpcs.xml.dist' ) . ' --report=json -q --no-colors --parallel=1';
$prev = getcwd();
chdir( $root );
$json = (string) shell_exec( $cmd );
chdir( (string) $prev );

$report = json_decode( $json, true );
if ( ! is_array( $report ) || ! isset( $report['files'] ) ) {
	fwrite( STDERR, "phpcs did not return a JSON report:\n" . substr( $json, 0, 2000 ) . "\n" );
	exit( 2 );
}

$counts = [];
foreach ( $report['files'] as $file => $data ) {
	$rel = ltrim( str_replace( [ '\\', str_replace( '\\', '/', $root ) ], [ '/', '' ], (string) $file ), '/' );
	foreach ( (array) ( $data['messages'] ?? [] ) as $m ) {
		$key            = $rel . ' :: ' . (string) ( $m['source'] ?? 'unknown' );
		$counts[ $key ] = ( $counts[ $key ] ?? 0 ) + 1;
	}
}
ksort( $counts );

if ( $update ) {
	file_put_contents( $baseline, json_encode( $counts, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES ) . "\n" );
	printf( "Baseline written: %d findings in %d file/sniff pairs.\n", array_sum( $counts ), count( $counts ) );
	exit( 0 );
}

$known = is_readable( $baseline ) ? (array) json_decode( (string) file_get_contents( $baseline ), true ) : [];
$worse = [];
$better = 0;
foreach ( $counts as $key => $n ) {
	$allowed = (int) ( $known[ $key ] ?? 0 );
	if ( $n > $allowed ) {
		$worse[] = sprintf( '  %s: %d (baseline %d)', $key, $n, $allowed );
	} elseif ( $n < $allowed ) {
		$better += $allowed - $n;
	}
}
foreach ( $known as $key => $n ) {
	if ( ! isset( $counts[ $key ] ) ) {
		$better += (int) $n;
	}
}

if ( $worse ) {
	fwrite( STDERR, "New PHPCS findings (run vendor/bin/phpcs to see them):\n" . implode( "\n", $worse ) . "\n" );
	exit( 1 );
}
printf( "PHPCS: no new findings (%d known).%s\n", array_sum( $counts ), $better > 0 ? " {$better} fixed: run with --update to lower the baseline." : '' );
exit( 0 );
