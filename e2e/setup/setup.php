<?php
/**
 * E2E fixture (6.9.6, audit P2-11). Runs inside WordPress after the plugin is active:
 *   wp-env (CI):  npx wp-env run cli wp eval-file wp-content/e2e/setup/setup.php
 *   Playground:   the e2e/blueprint.json runPHP step
 * Creates the portal page and one nation-level fieldworker who signs in with a PIN.
 * Idempotent. Test-only: never ship this file (it lives outside the plugin folder).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

global $wpdb;
$p = $wpdb->prefix;

// Tables and seed data (continents, nations, programs, roles).
if ( class_exists( '\EEMTS\Database\Installer' ) ) {
	\EEMTS\Database\Installer::activate();
}

// Portal page.
$page_id = (int) get_option( 'eemts_e2e_portal_page', 0 );
if ( ! $page_id || ! get_post( $page_id ) ) {
	$page_id = (int) wp_insert_post(
		[
			'post_title'  => 'Portal',
			'post_name'   => 'portal',
			'post_status' => 'publish',
			'post_type'   => 'page',
		]
	);
	update_option( 'eemts_e2e_portal_page', $page_id );
}
update_post_meta( $page_id, '_eemts_full_portal', '1' );

// Fieldworker in Kenya. Nation-level roles need no 2FA (RbacGuard::requires_mfa).
$email = 'e2e.fieldworker@example.org';
$users = "{$p}eemts_users";
$row   = [
	'full_name'          => 'E2E Fieldworker',
	'first_name'         => 'E2E',
	'last_name'          => 'Fieldworker',
	'email'              => $email,
	'nation'             => 'Kenya',
	'role'               => 'Implementation Fieldworker (IFW)',
	'jurisdiction_scope' => 'Kenya',
	'program_ids'        => '',
	'is_active'          => 1,
	'pin_hash'           => password_hash( '2468', PASSWORD_DEFAULT ),
	'pin_updated_at'     => current_time( 'mysql' ),
	'email_verified_at'  => current_time( 'mysql' ),
	'login_count'        => 3,
];
$existing = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$users} WHERE email = %s", $email ) );
if ( $existing ) {
	$wpdb->update( $users, $row, [ 'id' => $existing ] );
} else {
	$wpdb->insert( $users, $row );
}

// The sign-in rate limits are per IP; every test run shares one.
$wpdb->query( "DELETE FROM {$wpdb->options} WHERE option_name LIKE '\_transient\_eemts\_%' OR option_name LIKE '\_transient\_timeout\_eemts\_%'" );

echo 'EEMTS e2e ready: ' . esc_url_raw( get_permalink( $page_id ) ) . "\n";
