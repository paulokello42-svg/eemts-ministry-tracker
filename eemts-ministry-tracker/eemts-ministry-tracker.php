<?php
/**
 * Plugin Name:       EE Ministry Tracking System (EEMTS)
 * Plugin URI:        https://www.eeafrica.org
 * Description:       Evangelism Explosion International's global ministry intelligence portal for tracking training workshops, local church implementations, annual strategic plans, material inventory, and field testimonies across 4 tiers (Global, Continent, Region, Nation) with 6-digit OTP security, offline low-connectivity support, and 9-language LLM translation.
 * Version:           6.14.1
 * Requires at least: 6.2
 * Requires PHP:      8.1
 * Author:            Paul Okello
 * License:           GPL-2.0-or-later
 * Text Domain:       eemts-ministry-tracker
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'EEMTS_VERSION', '6.14.1' );
define( 'EEMTS_AUTHOR', 'Paul Okello' );
define( 'EEMTS_PLUGIN_FILE', __FILE__ );
define( 'EEMTS_PLUGIN_DIR', plugin_dir_path( __FILE__ ) );
define( 'EEMTS_PLUGIN_URL', plugin_dir_url( __FILE__ ) );

spl_autoload_register( function ( string $class ): void {
	$prefix = 'EEMTS\\';
	if ( strncmp( $prefix, $class, strlen( $prefix ) ) !== 0 ) {
		return;
	}
	$relative = substr( $class, strlen( $prefix ) );
	$file     = EEMTS_PLUGIN_DIR . 'includes/' . str_replace( '\\', '/', $relative ) . '.php';
	if ( file_exists( $file ) ) {
		require_once $file;
	}
} );

register_activation_hook( __FILE__, function (): void {
	\EEMTS\Database\Installer::activate();
} );

add_action( 'plugins_loaded', function (): void {
	\EEMTS\Database\Installer::maybe_upgrade();
	add_action( 'eemts_daily_maintenance', [ '\EEMTS\Database\Installer', 'run_daily_maintenance' ] );
	\EEMTS\Logging\SystemLogger::init();
	\EEMTS\Mail\SmtpMailer::init();
	\EEMTS\Pwa\PwaHandler::init();
	\EEMTS\Compliance\PrivacyCompliance::init();
	\EEMTS\Storage\DriveBackupWorker::init();
	\EEMTS\Jobs\BackgroundJobRunner::init();
	\EEMTS\Api\RestRoutes::init();
	if ( is_admin() ) {
		\EEMTS\Admin\AdminMenu::init();
	}
} );

/**
 * Override active WordPress theme header and footer for the dedicated EEMTS Portal page.
 */
add_filter( 'template_include', function ( string $template ): string {
	if ( is_page() && get_post_meta( get_the_ID(), '_eemts_full_portal', true ) === '1' ) {
		remove_action( 'wp_head', 'wp_generator' );
		$portal_shell = EEMTS_PLUGIN_DIR . 'templates/portal-shell.php';
		if ( file_exists( $portal_shell ) ) {
			return $portal_shell;
		}
	}
	return $template;
}, 99 );

/**
 * Source & Enumeration Hardening:
 * - Disable XML-RPC & pingbacks to eliminate brute-force amplification and SSRF vectors.
 * - Block WordPress's built-in Plugin File Editor from viewing or modifying EEMTS source files.
 * - Block unauthenticated WP user enumeration and hide EEMTS routes from the public REST discovery index.
 */
add_action( 'load-plugin-editor.php', function (): void {
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only plugin-editor block check before WP renders the editor.
	$target = strtolower( sanitize_text_field( wp_unslash( $_REQUEST['file'] ?? ( $_REQUEST['plugin'] ?? '' ) ) ) );
	if ( false !== strpos( $target, 'eemts-ministry-tracker' ) ) {
		wp_die( 'Direct source code editing for EEMTS is disabled for security.', 'Access Restricted', [ 'response' => 403 ] );
	}
}, 1 );
add_filter( 'xmlrpc_enabled', '__return_false' );
add_filter( 'xmlrpc_methods', function ( array $methods ): array {
	unset( $methods['pingback.ping'], $methods['pingback.extensions.getPingbacks'], $methods['system.multicall'] );
	return $methods;
} );
add_filter( 'rest_endpoints', function ( array $endpoints ): array {
	if ( ! is_user_logged_in() ) {
		unset( $endpoints['/wp/v2/users'], $endpoints['/wp/v2/users/(?P<id>[\d]+)'] );
	}
	return $endpoints;
} );
$eemts_hide_rest_discovery = static function ( \WP_REST_Response $response ): \WP_REST_Response {
	if ( is_user_logged_in() ) {
		return $response;
	}
	if ( class_exists( '\EEMTS\Auth\SessionManager' ) && '' !== \EEMTS\Auth\SessionManager::get_current_email() ) {
		return $response;
	}
	$data = $response->get_data();
	if ( ! is_array( $data ) ) {
		return $response;
	}
	if ( isset( $data['namespaces'] ) && is_array( $data['namespaces'] ) ) {
		$data['namespaces'] = array_values(
			array_filter(
				$data['namespaces'],
				static fn ( $ns ): bool => 'eemts/v1' !== $ns
			)
		);
	}
	if ( isset( $data['routes'] ) && is_array( $data['routes'] ) ) {
		foreach ( array_keys( $data['routes'] ) as $route_key ) {
			if ( 0 === strpos( (string) $route_key, '/eemts/v1' ) ) {
				unset( $data['routes'][ $route_key ] );
			}
		}
	}
	$response->set_data( $data );
	return $response;
};
add_filter( 'rest_index', $eemts_hide_rest_discovery, 20 );
add_filter( 'rest_namespace_index', $eemts_hide_rest_discovery, 20 );

add_shortcode( 'eemts_portal', function (): string {
	$pages = get_pages( [
		'meta_key'   => '_eemts_full_portal',
		'meta_value' => '1',
		'number'     => 1,
	] );
	$url = ! empty( $pages ) ? get_permalink( $pages[0]->ID ) : home_url( '/eemts-portal/' );
	return '<div style="padding:24px;border:1px solid #e4e8ec;border-radius:16px;background:#ffffff;text-align:center;box-shadow:0 6px 20px rgba(16,24,40,0.05);">'
		. '<h3 style="color:#003595;margin-top:0;">EE Ministry Tracking System (EEMTS)</h3>'
		. '<p style="color:#7b858b;">Launch the full-screen branded EEMTS Portal (isolated from theme styles).</p>'
		. '<a href="' . esc_url( $url ) . '" style="display:inline-block;padding:10px 24px;background:#003595;color:#ffffff;text-decoration:none;border-radius:12px;font-weight:600;">Open EEMTS Portal</a>'
		. '</div>';
} );
