<?php
/**
 * PHPUnit bootstrap for the EEMTS unit test suite.
 *
 * The plugin is never loaded through WordPress here. Plugin classes are autoloaded by Composer
 * (PSR-4: EEMTS\ => eemts-ministry-tracker/includes/), and each test mocks the WordPress functions
 * it touches with Brain Monkey (see tests/TestCase.php). This file only defines the constants and the
 * small WordPress classes (WP_Error, WP_REST_Request, WP_REST_Response) that plugin code type-hints or
 * instantiates, since Brain Monkey mocks functions, not classes.
 */

declare( strict_types=1 );

$root = dirname( __DIR__ );

require_once $root . '/vendor/autoload.php';

// Plugin files start with `if ( ! defined( 'ABSPATH' ) ) exit;`.
if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', $root . '/tests/wp/' );
}

// Keep EEMTS_VERSION in lockstep with the real plugin header instead of hard-coding it.
if ( ! defined( 'EEMTS_VERSION' ) ) {
	$main = (string) file_get_contents( $root . '/eemts-ministry-tracker/eemts-ministry-tracker.php' );
	define( 'EEMTS_VERSION', preg_match( "/define\(\s*'EEMTS_VERSION',\s*'([^']+)'/", $main, $m ) ? $m[1] : '0.0.0' );
}
if ( ! defined( 'EEMTS_PLUGIN_DIR' ) ) {
	define( 'EEMTS_PLUGIN_DIR', $root . '/eemts-ministry-tracker/' );
}
if ( ! defined( 'EEMTS_PLUGIN_URL' ) ) {
	define( 'EEMTS_PLUGIN_URL', 'https://portal.example.org/wp-content/plugins/eemts-ministry-tracker/' );
}

// wpdb output-format and time constants used by plugin code.
foreach (
	[
		'OBJECT'          => 'OBJECT',
		'OBJECT_K'        => 'OBJECT_K',
		'ARRAY_A'         => 'ARRAY_A',
		'ARRAY_N'         => 'ARRAY_N',
		'MINUTE_IN_SECONDS' => 60,
		'HOUR_IN_SECONDS' => 3600,
		'DAY_IN_SECONDS'  => 86400,
		'WEEK_IN_SECONDS' => 604800,
	] as $const => $value
) {
	if ( ! defined( $const ) ) {
		define( $const, $value );
	}
}

require_once __DIR__ . '/Doubles/WordPressClasses.php';
