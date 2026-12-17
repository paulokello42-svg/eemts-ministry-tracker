<?php
/**
 * Safe Uninstall Routine for EE Ministry Tracking System (EEMTS).
 *
 * By default, deleting the plugin preserves all 34 database tables and uploaded ministry stories.
 * Permanent removal only executes if an Administrator explicitly enabled the
 * "Delete all EEMTS data on uninstall" safeguard toggle under WP Admin -> EEMTS Portal -> System Health.
 *
 * @package EEMTS
 * @author  Paul Okello
 */

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

if ( ! get_option( 'eemts_delete_data_on_uninstall', false ) ) {
	return;
}

global $wpdb;

$tables = [
	'eemts_background_jobs',
	'eemts_dq_anomalies',
	'eemts_push_subscriptions',
	'eemts_rollup_monthly',
	'eemts_custom_fields',
	'eemts_sessions',
	'eemts_user_passkeys',
	'eemts_mail_logs',
	'eemts_multiplication_nodes',
	'eemts_church_custody',
	'eemts_program_levels',
	'eemts_churches',
	'eemts_zones',
	'eemts_system_logs',
	'eemts_telemetry_events',
		'eemts_scope_profiles',
		'eemts_scope_team',
	'eemts_strategic_plans',
	'eemts_translation_cache',
	'eemts_audit_logs',
	'eemts_restock_requests',
	'eemts_inventory',
	'eemts_story_comments',
	'eemts_story_media',
	'eemts_stories',
	'eemts_implementations',
	'eemts_workshops',
	'eemts_code_sequences',
	'eemts_users',
	'eemts_roles',
	'eemts_programs',
	'eemts_nations',
	'eemts_regions',
	'eemts_continents',
];

foreach ( $tables as $tbl ) {
	$full = $wpdb->prefix . $tbl;
	$wpdb->query( "DROP TABLE IF EXISTS {$full}" );
}

// Delete dedicated EEMTS Portal page
$eemts_pages = get_pages( [
	'meta_key'   => '_eemts_full_portal',
	'meta_value' => '1',
] );
foreach ( (array) $eemts_pages as $pg ) {
	wp_delete_post( (int) $pg->ID, true );
}

// Delete plugin options & transients
$wpdb->query( "DELETE FROM {$wpdb->options} WHERE option_name LIKE 'eemts\_%' OR option_name LIKE '\_transient\_eemts\_%' OR option_name LIKE '\_transient\_timeout\_eemts\_%'" );
