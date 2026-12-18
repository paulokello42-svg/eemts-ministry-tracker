<?php
namespace EEMTS\Admin;

use EEMTS\Api\StoryExportKeyManager;
use EEMTS\Auth\SessionManager;
use EEMTS\Auth\UserManager;
use EEMTS\Compliance\PrivacyCompliance;
use EEMTS\Database\Installer;
use EEMTS\Frontend\ReactScreens;
use EEMTS\Geography\JurisdictionManager;
use EEMTS\Geography\WorldNations;
use EEMTS\I18n\Translator;
use EEMTS\Logging\SystemLogger;
use EEMTS\Mail\EmailTemplate;
use EEMTS\Mail\SmtpMailer;
use EEMTS\Security\Crypto;
use EEMTS\Storage\DriveBackupWorker;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class AdminMenu {

	public static function init(): void {
		add_action( 'admin_menu', [ __CLASS__, 'register_menus' ] );
		add_action( 'admin_head', [ __CLASS__, 'render_admin_menu_icon_css' ] );
		add_action( 'admin_enqueue_scripts', [ __CLASS__, 'enqueue_admin_assets' ] );
		add_filter( 'script_loader_tag', [ __CLASS__, 'add_cdn_sri_attributes' ], 10, 2 );
		add_action( 'admin_post_eemts_save_program', [ __CLASS__, 'post_save_program' ] );
		add_action( 'admin_post_eemts_save_continent', [ __CLASS__, 'post_save_continent' ] );
		add_action( 'admin_post_eemts_save_region', [ __CLASS__, 'post_save_region' ] );
		add_action( 'admin_post_eemts_save_zone', [ __CLASS__, 'post_save_zone' ] );
		add_action( 'admin_post_eemts_save_church', [ __CLASS__, 'post_save_church' ] );
		add_action( 'admin_post_eemts_save_nation', [ __CLASS__, 'post_save_nation' ] );
		add_action( 'admin_post_eemts_save_role', [ __CLASS__, 'post_save_role' ] );
		add_action( 'admin_post_eemts_delete_role', [ __CLASS__, 'post_delete_role' ] );
		add_action( 'admin_post_eemts_save_user', [ __CLASS__, 'post_save_user' ] );
		add_action( 'admin_post_eemts_admin_reset_pin', [ __CLASS__, 'post_admin_reset_pin' ] );
		add_action( 'admin_post_eemts_admin_resend_welcome', [ __CLASS__, 'post_admin_resend_welcome' ] );
		add_action( 'admin_post_eemts_toggle_user_status', [ __CLASS__, 'post_toggle_user_status' ] );
		add_action( 'admin_post_eemts_admin_reset_2fa', [ __CLASS__, 'post_admin_reset_2fa' ] );
		add_action( 'admin_post_eemts_save_inventory', [ __CLASS__, 'post_save_inventory' ] );
		add_action( 'admin_post_eemts_save_drive', [ __CLASS__, 'post_save_drive' ] );
		add_action( 'admin_post_eemts_drive_discover', [ __CLASS__, 'post_drive_discover' ] );
		add_action( 'admin_post_eemts_drive_sync_now', [ __CLASS__, 'post_drive_sync_now' ] );
		add_action( 'admin_post_eemts_drive_test_hierarchy', [ __CLASS__, 'post_drive_test_hierarchy' ] );
		add_action( 'admin_post_eemts_drive_backfill_authors', [ __CLASS__, 'post_drive_backfill_authors' ] );
		add_action( 'admin_post_eemts_ensure_portal', [ __CLASS__, 'post_ensure_portal' ] );
		add_action( 'admin_post_eemts_save_translation', [ __CLASS__, 'post_save_translation' ] );
		add_action( 'admin_post_eemts_clear_trans_cache', [ __CLASS__, 'post_clear_trans_cache' ] );
		add_action( 'admin_post_eemts_test_translation', [ __CLASS__, 'post_test_translation' ] );
		add_action( 'admin_post_eemts_reset_glossary', [ __CLASS__, 'post_reset_glossary' ] );
		add_action( 'admin_post_eemts_save_governance', [ __CLASS__, 'post_save_governance' ] );
		add_action( 'admin_post_eemts_save_react_screens', [ __CLASS__, 'post_save_react_screens' ] );
		add_action( 'admin_post_eemts_repair_schema', [ __CLASS__, 'post_repair_schema' ] );
		add_action( 'admin_post_eemts_recompute_geo', [ __CLASS__, 'post_recompute_geo' ] );
		add_action( 'admin_post_eemts_save_bi_webhooks', [ __CLASS__, 'post_save_bi_webhooks' ] );
		add_action( 'admin_post_eemts_create_story_export_key', [ __CLASS__, 'post_create_story_export_key' ] );
		add_action( 'admin_post_eemts_rotate_story_export_key', [ __CLASS__, 'post_rotate_story_export_key' ] );
		add_action( 'admin_post_eemts_revoke_story_export_key', [ __CLASS__, 'post_revoke_story_export_key' ] );
		add_action( 'admin_post_eemts_toggle_entity', [ __CLASS__, 'post_toggle_entity' ] );
		add_action( 'admin_post_eemts_save_branding', [ __CLASS__, 'post_save_branding' ] );
		add_action( 'admin_post_eemts_save_mail', [ __CLASS__, 'post_save_mail' ] );
		add_action( 'admin_post_eemts_test_mail', [ __CLASS__, 'post_test_mail' ] );
		add_action( 'admin_post_eemts_save_mail_template', [ __CLASS__, 'post_save_mail_template' ] );
		add_action( 'admin_post_eemts_retry_mail', [ __CLASS__, 'post_retry_mail' ] );
		add_action( 'admin_post_eemts_probe_smtp', [ __CLASS__, 'post_probe_smtp' ] );
		add_action( 'admin_post_eemts_save_log_settings', [ __CLASS__, 'post_save_log_settings' ] );
		add_action( 'admin_post_eemts_prune_logs', [ __CLASS__, 'post_prune_logs' ] );
		add_action( 'admin_post_eemts_clear_logs', [ __CLASS__, 'post_clear_logs' ] );
		add_action( 'admin_post_eemts_export_logs', [ __CLASS__, 'post_export_logs' ] );
		add_action( 'admin_post_eemts_export_analytics_csv', [ __CLASS__, 'post_export_analytics_csv' ] );
		add_action( 'admin_post_eemts_run_data_import', [ __CLASS__, 'post_run_data_import' ] );
		add_action( 'admin_post_eemts_cleanup_zero_inventory', [ __CLASS__, 'post_cleanup_zero_inventory' ] );
		// Any EEMTS admin-post write invalidates short-lived portal read caches (e.g. /governance).
		add_action( 'admin_init', [ __CLASS__, 'maybe_bump_data_version' ], 1 );
	}

	public static function maybe_bump_data_version(): void {
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Early cache-invalidation check; live WordPress verifies the action nonce below and every admin_post_eemts_* handler calls check_admin_referer().
		$action = isset( $_POST['action'] ) ? sanitize_key( wp_unslash( (string) $_POST['action'] ) ) : '';
		if ( '' === $action || 0 !== strpos( $action, 'eemts_' ) ) {
			return;
		}
		if ( function_exists( 'wp_verify_nonce' ) ) {
			$nonce_action = 'eemts_export_analytics_csv' === $action ? 'eemts_export_analytics_nonce' : $action . '_nonce';
			// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Verified via wp_verify_nonce() immediately below.
			$nonce = isset( $_POST['_wpnonce'] ) ? sanitize_text_field( wp_unslash( (string) $_POST['_wpnonce'] ) ) : '';
			if ( '' === $nonce || ! wp_verify_nonce( $nonce, $nonce_action ) ) {
				return;
			}
		}
		if ( current_user_can( 'manage_options' ) && class_exists( '\EEMTS\Api\RestRoutes' ) ) {
			\EEMTS\Api\RestRoutes::bump_data_version();
		}
	}

	/**
	 * Lucide 0.469.0 glyphs used in WP Admin, inlined (6.11.1) so admin pages no longer load the icon
	 * library from unpkg at runtime. Same markup lucide.createIcons() produced. ISC licence (lucide.dev).
	 */
	private const ICONS = [
		'activity' => '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
		'alert-circle' => '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
		'alert-triangle' => '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
		'arrow-up-right' => '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
		'award' => '<path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526"/><circle cx="12" cy="8" r="6"/>',
		'bar-chart-3' => '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
		'book-open' => '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
		'chevron-left' => '<path d="m15 18-6-6 6-6"/>',
		'chevron-right' => '<path d="m9 18 6-6-6-6"/>',
		'clock' => '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
		'cloud-upload' => '<path d="M12 13v8"/><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="m8 17 4-4 4 4"/>',
		'cpu' => '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
		'database' => '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>',
		'database-zap' => '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 15 21.84"/><path d="M21 5V8"/><path d="M21 12L18 17H22L19 22"/><path d="M3 12A9 3 0 0 0 14.59 14.87"/>',
		'download' => '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
		'file-spreadsheet' => '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h2"/><path d="M14 13h2"/><path d="M8 17h2"/><path d="M14 17h2"/>',
		'folder-check' => '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/><path d="m9 13 2 2 4-4"/>',
		'gauge' => '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
		'globe' => '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
		'hard-drive' => '<line x1="22" x2="2" y1="12" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" x2="6.01" y1="16" y2="16"/><line x1="10" x2="10.01" y1="16" y2="16"/>',
		'image' => '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
		'key-round' => '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/>',
		'languages' => '<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>',
		'layout-dashboard' => '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
		'link' => '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
		'lock' => '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
		'mail' => '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
		'mail-check' => '<path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/><path d="m16 19 2 2 4-4"/>',
		'mouse-pointer-click' => '<path d="M14 4.1 12 6"/><path d="m5.1 8-2.9-.8"/><path d="m6 12-1.9 2"/><path d="M7.2 2.2 8 5.1"/><path d="M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z"/>',
		'package' => '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7"/><path d="m7.5 4.27 9 5.15"/>',
		'palette' => '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
		'refresh-cw' => '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
		'send' => '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
		'server' => '<rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/>',
		'shield-check' => '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
		'smartphone' => '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
		'sparkles' => '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
		'terminal' => '<polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/>',
		'user-check' => '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/>',
		'users' => '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
		'wrench' => '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
	];

	/** Prints an inline Lucide icon (see icon()). */
	public static function the_icon( string $name, string $class = '' ): void {
		echo self::icon( $name, $class ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- static markup from self::ICONS; the class attribute is escaped in icon().
	}
	/** An inline Lucide icon; an unknown name renders nothing. Internal names only, never user input. */
	private static function icon( string $name, string $class = '' ): string {
		if ( ! isset( self::ICONS[ $name ] ) ) {
			return '';
		}
		return '<svg class="' . esc_attr( trim( 'lucide lucide-' . $name . ' ' . $class ) ) . '" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' . self::ICONS[ $name ] . '</svg>';
	}

	public static function enqueue_admin_assets( string $hook ): void {
		if ( strpos( $hook, 'eemts-dashboard' ) === false ) {
			return;
		}
		wp_enqueue_media();
		wp_enqueue_style( 'eemts-admin-inter', 'https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;500;600;700;800&display=swap', [], EEMTS_VERSION );
		wp_enqueue_style( 'eemts-admin-css', EEMTS_PLUGIN_URL . 'assets/css/eemts-admin.min.css', [ 'eemts-admin-inter' ], EEMTS_VERSION );
		// Version is pinned in the URL; null keeps WordPress from appending ?ver= so the SRI hash always matches.
		wp_enqueue_script( 'eemts-admin-chartjs', 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js', [], null, true );
	}

	/**
	 * Adds Subresource Integrity to the version-pinned CDN scripts so a compromised CDN cannot
	 * inject code into wp-admin.
	 */
	public static function add_cdn_sri_attributes( string $tag, string $handle ): string {
		$sri = [
			'eemts-admin-chartjs' => 'sha384-9nhczxUqK87bcKHh20fSQcTGD4qq5GhayNYSYWqwBkINBhOfQLg/P5HG5lF1urn4',
		];
		if ( ! isset( $sri[ $handle ] ) || false !== strpos( $tag, 'integrity=' ) ) {
			return $tag;
		}
		return str_replace( ' src=', ' integrity="' . esc_attr( $sri[ $handle ] ) . '" crossorigin="anonymous" src=', $tag );
	}

	public static function register_menus(): void {
		$icon_url = '';
		foreach ( [ 'eemts_brand_app_icon', 'eemts_brand_favicon', 'eemts_brand_logo_color' ] as $opt_key ) {
			$cand = trim( (string) get_option( $opt_key, '' ) );
			if ( '' !== $cand ) {
				$icon_url = $cand;
				break;
			}
		}
		if ( '' === $icon_url ) {
			$icon_url = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMDAgMTAwIiB3aWR0aD0iMjAiIGhlaWdodD0iMjAiPjxjaXJjbGUgY3g9IjUwIiBjeT0iNTAiIHI9IjQ0IiBmaWxsPSJub25lIiBzdHJva2U9ImJsYWNrIiBzdHJva2Utd2lkdGg9IjciLz48ZWxsaXBzZSBjeD0iNTAiIGN5PSI1MCIgcng9IjIyIiByeT0iNDQiIGZpbGw9Im5vbmUiIHN0cm9rZT0iYmxhY2siIHN0cm9rZS13aWR0aD0iNSIvPjxsaW5lIHgxPSI2IiB5MT0iNTAiIHgyPSI5NCIgeTI9IjUwIiBzdHJva2U9ImJsYWNrIiBzdHJva2Utd2lkdGg9IjUiLz48cGF0aCBkPSJNMTQgMjggUTUwIDM4IDg2IDI4IiBmaWxsPSJub25lIiBzdHJva2U9ImJsYWNrIiBzdHJva2Utd2lkdGg9IjUiLz48cGF0aCBkPSJNMTQgNzIgUTUwIDYyIDg2IDcyIiBmaWxsPSJub25lIiBzdHJva2U9ImJsYWNrIiBzdHJva2Utd2lkdGg9IjUiLz48cGF0aCBkPSJNMjIgNjggQzM1IDQ1LCA1OCAzMCwgODIgMjYgQzcyIDQ4LCA1MiA2MywgMjIgNjggWiIgZmlsbD0iYmxhY2siLz48cGF0aCBkPSJNMTYgNjIgTDI3IDY2IEwyMCA3NyIgZmlsbD0ibm9uZSIgc3Ryb2tlPSJibGFjayIgc3Ryb2tlLXdpZHRoPSI2IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48L3N2Zz4=';
		}
		add_menu_page(
			'EEMTS Control Panel',
			'EEMTS',
			'manage_options',
			'eemts-dashboard',
			[ __CLASS__, 'render_page' ],
			$icon_url,
			26
		);

		// Same order as the five groups of the in-page navigation (6.11.1): Setup, People, Operations,
		// Communications, System.
		$sub_pages = [
			'overview'    => 'Admin Dashboard',
			'branding'    => 'Branding & Logos',
			'programs'    => 'Programs & Materials',
			'geography'   => 'Geography',
			'users'       => 'Roles & Users',
			'inventory'   => 'Program Stock',
			'importer'    => 'Data Importer',
			'mail'        => 'SMTP Auth',
			'templates'   => 'Email Templates',
			'translation' => 'Translation',
			'backup'      => 'Cloud Backup',
			'analytics'   => 'System Analytics',
			'diagnostics' => 'System Health',
			'logs'        => 'System Logs',
		];
		foreach ( $sub_pages as $slug => $label ) {
			$sub_slug = 'overview' === $slug ? 'eemts-dashboard' : 'eemts-dashboard&tab=' . $slug;
			add_submenu_page(
				'eemts-dashboard',
				$label . ' — EEMTS',
				$label,
				'manage_options',
				$sub_slug,
				[ __CLASS__, 'render_page' ]
			);
		}

		add_filter( 'submenu_file', static function ( $submenu_file ) {
			// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin navigation highlight query parameter.
			$page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( (string) $_GET['page'] ) ) : '';
			// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin navigation highlight query parameter.
			$tab  = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( (string) $_GET['tab'] ) ) : 'overview';
			if ( 'eemts-dashboard' === $page && '' !== $tab && 'overview' !== $tab ) {
				return 'eemts-dashboard&tab=' . $tab;
			}
			return $submenu_file;
		} );
	}

	public static function render_admin_menu_icon_css(): void {
		echo '<style>#adminmenu .toplevel_page_eemts-dashboard .wp-menu-image img{width:20px;height:20px;object-fit:contain;padding:7px 0;opacity:.92;}#adminmenu .toplevel_page_eemts-dashboard:hover .wp-menu-image img,#adminmenu .toplevel_page_eemts-dashboard.current .wp-menu-image img{opacity:1;}</style>';
	}

	public static function render_page(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		global $wpdb;

		$valid_tabs = [ 'overview', 'analytics', 'branding', 'programs', 'geography', 'users', 'inventory', 'importer', 'mail', 'templates', 'translation', 'backup', 'diagnostics', 'logs' ];
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin tab selection query parameter.
		$raw_tab    = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( (string) $_GET['tab'] ) ) : 'overview';
		$active_tab = in_array( $raw_tab, $valid_tabs, true ) ? $raw_tab : 'overview';

		$portal_pages = get_pages( [
			'meta_key'   => '_eemts_full_portal',
			'meta_value' => '1',
			'number'     => 1,
		] );
		$portal_url = ! empty( $portal_pages ) ? (string) get_permalink( $portal_pages[0]->ID ) : '';

		$tree           = JurisdictionManager::get_four_tier_tree();
		$programs       = $wpdb->get_results( "SELECT * FROM {$wpdb->prefix}eemts_programs ORDER BY is_active DESC, name ASC" ) ?: [];
		$roles          = UserManager::get_roles();
		$users          = $wpdb->get_results( "SELECT * FROM {$wpdb->prefix}eemts_users ORDER BY is_active DESC, role ASC, full_name ASC" ) ?: [];
		$log_stats      = SystemLogger::get_summary_stats();
		$mail_cfg       = SmtpMailer::get_settings();
		$adm_logo_color = (string) get_option( 'eemts_brand_logo_color', '' );
		if ( '' === $adm_logo_color && is_readable( EEMTS_PLUGIN_DIR . 'assets/icons/ee-logo-light.png' ) ) {
			$adm_logo_color = EEMTS_PLUGIN_URL . 'assets/icons/ee-logo-light.png?ver=' . rawurlencode( EEMTS_VERSION );
		}
		$adm_title    = (string) get_option( 'eemts_brand_portal_title', 'EE Ministry Tracking System' );
		$current_user = wp_get_current_user();

		$flat_continents = [];
		$flat_regions    = [];
		$flat_nations    = [];
		foreach ( $tree['continents'] as $c ) {
			$flat_continents[] = [ 'id' => (int) $c['id'], 'name' => (string) $c['name'] ];
			foreach ( $c['regions'] as $r ) {
				$flat_regions[] = [ 'id' => (int) $r['id'], 'name' => (string) $r['name'], 'continent_name' => (string) $c['name'] ];
				foreach ( $r['nations'] as $n ) {
					$flat_nations[] = [
						'id'             => (int) $n['id'],
						'name'           => (string) $n['name'],
						'iso_code'       => (string) $n['iso_code'],
						'is_active'      => (bool) $n['is_active'],
						'flag'           => WorldNations::get_flag( (string) $n['name'] ),
						'nd_name'        => (string) ( $n['nd_name'] ?? '' ),
						'nd_email'       => (string) ( $n['nd_email'] ?? '' ),
						'coord_name'     => (string) ( $n['coord_name'] ?? '' ),
						'coord_email'    => (string) ( $n['coord_email'] ?? '' ),
						'region_name'    => (string) $r['name'],
						'continent_name' => (string) $c['name'],
					];
				}
			}
		}

		$flat_churches = $wpdb->get_results(
			"SELECT c.id, c.name, c.city_town, n.name AS nation_name
			 FROM {$wpdb->prefix}eemts_churches c
			 INNER JOIN {$wpdb->prefix}eemts_nations n ON c.nation_id = n.id
			 WHERE c.is_active = 1
			 ORDER BY n.name ASC, c.name ASC",
			ARRAY_A
		) ?: [];

		$nav_groups = [
			'Overview' => [
				[ 'slug' => 'overview',    'label' => 'Admin Dashboard',      'icon' => 'layout-dashboard' ],
			],
			'Setup' => [
				[ 'slug' => 'branding',    'label' => 'Branding & Logos',     'icon' => 'palette' ],
				[ 'slug' => 'programs',    'label' => 'Programs & Materials', 'icon' => 'book-open' ],
				[ 'slug' => 'geography',   'label' => 'Geography',            'icon' => 'globe' ],
			],
			'People' => [
				[ 'slug' => 'users',       'label' => 'Roles & Users',        'icon' => 'users' ],
			],
			'Operations' => [
				[ 'slug' => 'inventory',   'label' => 'Program Stock',        'icon' => 'package' ],
				[ 'slug' => 'importer',    'label' => 'Data Importer',        'icon' => 'file-spreadsheet' ],
			],
			'Communications' => [
				[ 'slug' => 'mail',        'label' => 'SMTP Auth',            'icon' => 'server' ],
				[ 'slug' => 'templates',   'label' => 'Email Templates',      'icon' => 'mail-check' ],
				[ 'slug' => 'translation', 'label' => 'Translation',          'icon' => 'languages' ],
			],
			'System' => [
				[ 'slug' => 'backup',      'label' => 'Cloud Backup',         'icon' => 'cloud-upload' ],
				[ 'slug' => 'analytics',   'label' => 'System Analytics',     'icon' => 'bar-chart-3' ],
				[ 'slug' => 'diagnostics', 'label' => 'System Health',        'icon' => 'activity' ],
				[ 'slug' => 'logs',        'label' => 'System Logs',          'icon' => 'terminal', 'badge' => (int) ( $log_stats['errors24h'] ?? 0 ) ],
			],
		];

		$smtp_ready = ( 'smtp' === $mail_cfg['transport'] && $mail_cfg['host'] !== '' );
		?>
		<div class="wrap eemts-adm-wrap">

			<!-- TOP EXECUTIVE HEADER BAR -->
			<header class="eemts-adm-topbar">
				<div class="eemts-adm-brand">
					<div class="eemts-adm-logo-box">
						<?php if ( $adm_logo_color !== '' ) : ?>
							<img src="<?php echo esc_url( $adm_logo_color ); ?>" alt="Logo">
						<?php else : ?>
							<svg viewBox="0 0 100 100" width="28" height="28" aria-hidden="true">
								<circle cx="50" cy="50" r="44" fill="none" stroke="#003595" stroke-width="5.5"/>
								<ellipse cx="50" cy="50" rx="22" ry="44" fill="none" stroke="#003595" stroke-width="4"/>
								<line x1="6" y1="50" x2="94" y2="50" stroke="#003595" stroke-width="4"/>
								<path d="M22 68 C35 45, 58 30, 82 26 C72 48, 52 63, 22 68 Z" fill="#ffffff" stroke="#003595" stroke-width="5.5"/>
							</svg>
						<?php endif; ?>
					</div>
					<div>
						<h1 class="eemts-adm-brand-title"><?php echo esc_html( $adm_title ); ?></h1>
						<div class="eemts-adm-brand-sub">
							<span>Control Panel</span>
							<span class="eemts-adm-ver-pill">v<?php echo esc_html( EEMTS_VERSION ); ?></span>
							<span>&bull; Author: <?php echo esc_html( EEMTS_AUTHOR ); ?></span>
						</div>
					</div>
				</div>

				<div class="eemts-adm-top-actions">
					<a class="eemts-adm-btn eemts-adm-btn-outline" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=mail' ) ); ?>">
						<?php self::the_icon( 'mail', 'eemts-adm-icon-xs' ); ?>
						<span><?php echo $smtp_ready ? 'SMTP Active' : 'Configure SMTP'; ?></span>
					</a>
					<?php if ( $portal_url ) : ?>
						<a class="eemts-adm-btn eemts-adm-btn-primary" href="<?php echo esc_url( $portal_url ); ?>" target="_blank" rel="noopener noreferrer">
							<span>Launch EEMTS Portal</span>
							<?php self::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?>
						</a>
					<?php else : ?>
						<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
							<input type="hidden" name="action" value="eemts_ensure_portal">
							<?php wp_nonce_field( 'eemts_ensure_portal_nonce' ); ?>
							<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">Create Portal Page</button>
						</form>
					<?php endif; ?>
				</div>
			</header>

			<!-- MAIN 2-COLUMN SAAS SETTINGS SHELL -->
			<div class="eemts-adm-shell">

				<!-- LEFT GROUPED SIDEBAR NAVIGATION -->
				<aside class="eemts-adm-sidebar" aria-label="EEMTS Admin Navigation">
					<?php foreach ( $nav_groups as $group_label => $items ) : ?>
						<div class="eemts-adm-nav-group">
							<div class="eemts-adm-nav-label"><?php echo esc_html( $group_label ); ?></div>
							<?php foreach ( $items as $item ) :
								$is_cur = ( $active_tab === $item['slug'] );
								$url    = admin_url( 'admin.php?page=eemts-dashboard&tab=' . $item['slug'] );
							?>
								<a href="<?php echo esc_url( $url ); ?>" class="eemts-adm-nav-link <?php echo $is_cur ? 'is-active' : ''; ?>">
									<span class="eemts-adm-nav-link-left">
										<?php self::the_icon( (string) $item['icon'], 'eemts-adm-icon-sm' ); ?>
										<span><?php echo esc_html( $item['label'] ); ?></span>
									</span>
									<?php if ( ! empty( $item['badge'] ) ) : ?>
										<span class="eemts-adm-nav-badge"><?php echo esc_html( (string) $item['badge'] ); ?></span>
									<?php endif; ?>
								</a>
							<?php endforeach; ?>
						</div>
					<?php endforeach; ?>
				</aside>

				<!-- RIGHT CONTENT CANVAS -->
				<div class="eemts-adm-main">

					<?php
					// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
					if ( ! empty( $_GET['updated'] ) ) : ?>
						<div class="eemts-adm-alert eemts-adm-alert-success">
							<strong>Saved:</strong> Your EEMTS configuration has been updated.
						</div>
					<?php endif; ?>

					<?php
					// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
					if ( isset( $_GET['err'] ) && '' !== $_GET['err'] ) :
						// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
						$err_msg = sanitize_text_field( wp_unslash( (string) $_GET['err'] ) );
					?>
						<div class="eemts-adm-alert eemts-adm-alert-error">
							<strong>Not completed:</strong> <?php echo esc_html( $err_msg ); ?>
						</div>
					<?php endif; ?>

					<?php
					// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
					if ( ! empty( $_GET['drive_err'] ) ) :
						// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
						$de_msg = isset( $_GET['drive_msg'] ) ? sanitize_text_field( wp_unslash( (string) $_GET['drive_msg'] ) ) : '';
					?>
						<div class="eemts-adm-alert eemts-adm-alert-error">
							<strong>Google Drive connection failed:</strong> <?php echo esc_html( '' !== $de_msg ? $de_msg : 'The service account could not sign in to Google Drive. Check the Service Account JSON key and that the Drive API is enabled.' ); ?>
						</div>
					<?php endif; ?>

					<?php
					// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
					if ( isset( $_GET['authors_mapped'] ) ) :
						// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
						$authors_mapped_cnt = absint( wp_unslash( $_GET['authors_mapped'] ) );
					?>
						<div class="eemts-adm-alert eemts-adm-alert-success">
							<strong>Story authors:</strong> <?php echo esc_html( sprintf( '%d story author name(s) updated from the Drive story files.', $authors_mapped_cnt ) ); ?>
						</div>
					<?php endif; ?>

					<?php
					// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
					if ( isset( $_GET['welcome_mail'] ) ) :
						// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
						$wm_ok  = 'ok' === sanitize_key( wp_unslash( (string) $_GET['welcome_mail'] ) );
						// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
						$wm_msg = isset( $_GET['welcome_msg'] ) ? sanitize_text_field( wp_unslash( (string) $_GET['welcome_msg'] ) ) : '';
					?>
						<div class="eemts-adm-alert <?php echo $wm_ok ? 'eemts-adm-alert-success' : 'eemts-adm-alert-error'; ?>">
							<strong>Welcome Email:</strong> <?php echo esc_html( $wm_msg ); ?>
						</div>
					<?php endif; ?>

					<?php
					// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
					if ( isset( $_GET['mail_test'] ) ) :
						// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
						$mt_ok    = 'ok' === sanitize_key( wp_unslash( (string) $_GET['mail_test'] ) );
						// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
						$mt_msg   = isset( $_GET['mail_msg'] ) ? sanitize_text_field( wp_unslash( (string) $_GET['mail_msg'] ) ) : '';
						$mt_trace = (string) get_transient( 'eemts_last_mail_test_trace' );
					?>
						<div class="eemts-adm-alert <?php echo $mt_ok ? 'eemts-adm-alert-success' : 'eemts-adm-alert-error'; ?>">
							<div>
								<strong>Mail Delivery Self-Test:</strong> <?php echo esc_html( $mt_msg ); ?>
								&nbsp;&mdash;&nbsp;
								<a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=logs&log_cat=mail' ) ); ?>" style="color:inherit;font-weight:700;">View in System Logs &rarr;</a>
							</div>
							<?php if ( $mt_trace !== '' ) : ?>
								<details style="margin-top:8px;">
									<summary style="cursor:pointer;font-weight:600;font-size:12.5px;">View Live SMTP Server Transcript</summary>
									<pre class="eemts-adm-trace-pre"><?php echo esc_html( $mt_trace ); ?></pre>
								</details>
							<?php endif; ?>
						</div>
					<?php endif; ?>

					<?php
					// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
					if ( isset( $_GET['trans_test'] ) ) :
						// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
						$tt_ok  = 'ok' === sanitize_key( wp_unslash( (string) $_GET['trans_test'] ) );
						// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
						$tt_msg = isset( $_GET['trans_msg'] ) ? sanitize_text_field( wp_unslash( (string) $_GET['trans_msg'] ) ) : '';
					?>
						<div class="eemts-adm-alert <?php echo $tt_ok ? 'eemts-adm-alert-success' : 'eemts-adm-alert-error'; ?>">
							<strong>Translation Self-Test:</strong> <?php echo esc_html( $tt_msg ); ?>
							&nbsp;&mdash;&nbsp;
							<a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=logs&log_cat=translation' ) ); ?>" style="color:inherit;font-weight:700;">View Translation Logs &rarr;</a>
						</div>
					<?php endif; ?>

					<?php
					// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
					if ( isset( $_GET['import_res'] ) ) :
						// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
						$ir_ok  = 'ok' === sanitize_key( wp_unslash( (string) $_GET['import_res'] ) );
						// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin status notice query parameter.
						$ir_msg = isset( $_GET['import_msg'] ) ? sanitize_text_field( wp_unslash( (string) $_GET['import_msg'] ) ) : '';
					?>
						<div class="eemts-adm-alert <?php echo $ir_ok ? 'eemts-adm-alert-success' : 'eemts-adm-alert-error'; ?>">
							<strong>Data Importer:</strong> <?php echo esc_html( $ir_msg ); ?>
						</div>
					<?php endif; ?>

					<?php
					switch ( $active_tab ) {
						case 'overview':
							Tabs\OverviewTab::render( $programs, $roles, $users, $flat_regions, $flat_nations, $log_stats, $mail_cfg, $smtp_ready );
							break;
						case 'analytics':
							$bi_key_saved = Crypto::get_secret_option( 'eemts_bi_connector_key', 'EEMTS_BI_API_KEY' );
							Tabs\AnalyticsTab::render(
								self::secret_placeholder( Crypto::get_secret_option( 'eemts_outbound_webhook_secret', 'EEMTS_WEBHOOK_SECRET' ), 'Enter a signing secret (encrypted at rest)' ),
								$bi_key_saved,
								self::secret_placeholder( $bi_key_saved, 'Enter or generate a key' )
							);
							break;
						case 'branding':
							Tabs\BrandingTab::render();
							break;
						case 'programs':
							Tabs\ProgramsTab::render( $programs );
							break;
						case 'geography':
							Tabs\GeographyTab::render( $flat_continents, $flat_regions, $flat_nations );
							break;
						case 'users':
							Tabs\UsersTab::render( $roles, $users, $flat_continents, $flat_regions, $flat_nations, $flat_churches, $programs, $portal_url );
							break;
						case 'inventory':
							Tabs\InventoryTab::render( $programs, $flat_nations );
							break;
						case 'importer':
							Tabs\ImporterTab::render( $programs, $flat_nations );
							break;
						case 'mail':
							Tabs\MailTab::render( $mail_cfg, $smtp_ready );
							break;
						case 'templates':
							Tabs\TemplatesTab::render( $current_user );
							break;
						case 'translation':
							$gemini_key_placeholder = self::secret_placeholder(
								Crypto::get_secret_option( Translator::OPTION_API_KEY, 'EEMTS_TRANSLATE_API_KEY' ),
								'AIza... (encrypted at rest)'
							);
							$azure_key_placeholder  = self::secret_placeholder(
								Crypto::get_secret_option( Translator::OPTION_AZURE_KEY, 'EEMTS_TRANSLATE_AZURE_KEY' ),
								'Enter Azure Translator key (encrypted at rest)'
							);
							Tabs\TranslationTab::render( $gemini_key_placeholder, $azure_key_placeholder );
							break;
						case 'backup':
							Tabs\BackupTab::render( self::service_json_placeholder( Crypto::get_secret_option( DriveBackupWorker::OPTION_SERVICE_JSON, 'EEMTS_DRIVE_SERVICE_JSON' ) ) );
							break;
						case 'logs':
							Tabs\LogsTab::render( $log_stats );
							break;
						default:
							Tabs\DiagnosticsTab::render( $portal_url, $mail_cfg, $smtp_ready );
							break;
					}
					?>

				</div>
			</div>

			<script>
			jQuery(function($){
				$(document).on('click', '.eemts-media-pick', function(e){
					e.preventDefault();
					var btn = $(this);
					var targetId = btn.data('target');
					var prevId = btn.data('preview');
					var frame = wp.media({ title: 'Select or Upload Image', button: { text: 'Use Image' }, multiple: false });
					frame.on('select', function(){
						var att = frame.state().get('selection').first().toJSON();
						$('#' + targetId).val(att.url);
						if (prevId) {
							$('#' + prevId).html('<img src="' + att.url + '" alt="Preview">');
						}
					});
					frame.open();
				});
			});
			</script>
		</div>
		<?php
	}

	public static function post_save_mail_template(): void {
		check_admin_referer( 'eemts_save_mail_template_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$catalog = EmailTemplate::get_template_catalog();
		$key     = sanitize_key( wp_unslash( $_POST['template_key'] ?? 'welcome' ) );
		$op      = sanitize_key( wp_unslash( $_POST['tpl_op'] ?? 'save' ) );
		if ( ! isset( $catalog[ $key ] ) ) {
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=mail' ) );
			exit;
		}
		$saved = get_option( EmailTemplate::OPTION_CUSTOM_TEMPLATES, [] );
		if ( ! is_array( $saved ) ) {
			$saved = [];
		}
		if ( 'reset' === $op ) {
			unset( $saved[ $key ] );
		} else {
			$saved[ $key ] = [
				'subject'      => sanitize_text_field( wp_unslash( $_POST['tpl_subject'] ?? '' ) ),
				'lead'         => sanitize_textarea_field( wp_unslash( $_POST['tpl_lead'] ?? '' ) ),
				'callout_body' => sanitize_textarea_field( wp_unslash( $_POST['tpl_callout'] ?? '' ) ),
				'cta_label'    => sanitize_text_field( wp_unslash( $_POST['tpl_cta'] ?? '' ) ),
				'help_line'    => sanitize_text_field( wp_unslash( $_POST['tpl_help'] ?? '' ) ),
			];
		}
		update_option( EmailTemplate::OPTION_CUSTOM_TEMPLATES, $saved, false );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=templates&tpl=' . rawurlencode( $key ) . '&updated=1' ) );
		exit;
	}

	public static function post_retry_mail(): void {
		check_admin_referer( 'eemts_retry_mail_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$log_id = absint( wp_unslash( $_POST['mail_log_id'] ?? 0 ) );
		$res    = $log_id > 0 ? SmtpMailer::retry_mail_log( $log_id ) : [ 'sent' => false, 'error' => 'Invalid log ID.' ];
		$status = ! empty( $res['sent'] ) ? 'ok' : 'fail';
		$msg    = ! empty( $res['sent'] )
			? sprintf( 'Retry succeeded via %s in %dms.', $res['transport'], (int) $res['duration_ms'] )
			: sprintf( 'Retry failed: %s', $res['error'] ?: 'SMTP error' );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=mail&mail_test=' . $status . '&mail_msg=' . rawurlencode( $msg ) ) );
		exit;
	}

	public static function post_admin_reset_pin(): void {
		check_admin_referer( 'eemts_admin_reset_pin_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$email = sanitize_email( wp_unslash( $_POST['user_email'] ?? '' ) );
		$res   = SessionManager::send_pin_reset_link( $email, true );
		$flag  = ! empty( $res['success'] ) ? 'updated=1' : 'err=' . rawurlencode( (string) ( $res['error'] ?? 'Failed to send reset link.' ) );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=users&' . $flag ) );
		exit;
	}

	public static function post_admin_resend_welcome(): void {
		check_admin_referer( 'eemts_admin_resend_welcome_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		global $wpdb;
		$uid = absint( wp_unslash( $_POST['user_id'] ?? 0 ) );
		$row = $uid > 0 ? $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}eemts_users WHERE id = %d", $uid ) ) : null;
		if ( ! $row ) {
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=users&err=' . rawurlencode( 'User not found.' ) ) );
			exit;
		}
		$setup_url = SessionManager::issue_first_time_setup_link( (string) $row->email );
		$tpl       = EmailTemplate::build_welcome_email( (string) $row->full_name, (string) $row->role, (string) ( $row->jurisdiction_scope ?: 'All' ), 'Global', $setup_url );
		$res       = SmtpMailer::send( (string) $row->email, $tpl['subject'], $tpl['html'], false, 'welcome', $tpl['text'] );
		$flag      = ! empty( $res['sent'] ) ? 'updated=1' : 'err=' . rawurlencode( (string) ( $res['error'] ?? 'Failed to send setup link.' ) );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=users&' . $flag ) );
		exit;
	}

	public static function post_ensure_portal(): void {
		check_admin_referer( 'eemts_ensure_portal_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		Installer::ensure_portal_page();
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=diagnostics&updated=1' ) );
		exit;
	}

	public static function post_save_program(): void {
		check_admin_referer( 'eemts_save_program_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		global $wpdb;
		$table  = $wpdb->prefix . 'eemts_programs';
		$prefix = strtoupper( sanitize_text_field( wp_unslash( $_POST['code_prefix'] ?? '' ) ) );
		$name   = sanitize_text_field( wp_unslash( $_POST['name'] ?? '' ) );
		$cat    = sanitize_key( wp_unslash( $_POST['category'] ?? 'adult' ) );
		$logo   = esc_url_raw( wp_unslash( $_POST['logo_url'] ?? '' ) );
		$desc   = sanitize_textarea_field( wp_unslash( $_POST['description'] ?? '' ) );

		$edit_id = absint( wp_unslash( $_POST['edit_program_id'] ?? 0 ) );
		if ( $edit_id <= 0 && $prefix !== '' ) {
			$edit_id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_programs WHERE code_prefix = %s", $prefix ) );
		}

		$existing_row  = $edit_id > 0 ? $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}eemts_programs WHERE id = %d", $edit_id ) ) : null;
		$old_cfg       = $existing_row ? ( json_decode( (string) $existing_row->data_collection_config, true ) ?: [] ) : [];
		$old_story_cfg = $existing_row ? ( json_decode( (string) $existing_row->story_collection_config, true ) ?: [] ) : [];

		$lines     = isset( $_POST['checklist_lines'] )
			? array_values( array_filter( array_map( 'trim', explode( "\n", sanitize_textarea_field( wp_unslash( $_POST['checklist_lines'] ) ) ) ) ) )
			: ( is_array( $old_story_cfg['checklist'] ?? null ) ? $old_story_cfg['checklist'] : [] );
		$min_words = isset( $_POST['min_words'] )
			? max( 0, (int) sanitize_text_field( wp_unslash( (string) $_POST['min_words'] ) ) )
			: 60;
		$story_cfg = wp_json_encode( [
			'require_media' => ! empty( $_POST['require_media'] ),
			'min_words'     => $min_words,
			'max_mb'        => 40,
			'checklist'     => $lines,
		] );
		$single_book = ! empty( $_POST['single_book_only'] );
		$p_ratio     = isset( $_POST['primary_per_trainee'] ) ? max( 0.0, (float) sanitize_text_field( wp_unslash( (string) $_POST['primary_per_trainee'] ) ) ) : (float) ( $old_cfg['primary_per_trainee'] ?? 1.0 );
		$s_ratio     = $single_book ? 0.0 : ( isset( $_POST['secondary_per_trainee'] ) ? max( 0.0, (float) sanitize_text_field( wp_unslash( (string) $_POST['secondary_per_trainee'] ) ) ) : (float) ( $old_cfg['secondary_per_trainee'] ?? 1.0 ) );
		$data_cfg    = wp_json_encode( [
			'track_churches'          => true,
			'track_materials'         => true,
			'track_semesters'         => true,
			'single_book_only'        => $single_book,
			'primary_material_name'   => sanitize_text_field( wp_unslash( $_POST['primary_material_name'] ?? ( $old_cfg['primary_material_name'] ?? "Teacher's Book (TB)" ) ) ),
			'secondary_material_name' => $single_book ? '' : sanitize_text_field( wp_unslash( $_POST['secondary_material_name'] ?? ( $old_cfg['secondary_material_name'] ?? 'Activity Book (AB)' ) ) ),
			'primary_per_trainee'     => $p_ratio,
			'secondary_per_trainee'   => $s_ratio,
			'brand_primary'           => (string) ( $old_cfg['brand_primary'] ?? '#003595' ),
			'brand_accent'            => (string) ( $old_cfg['brand_accent'] ?? '#d3b337' ),
			'custom_fields'           => $old_cfg['custom_fields'] ?? [],
		] );

		if ( $existing_row ) {
			$update_fields = [
				'name'                    => $name,
				'category'                => $cat,
				'logo_url'                => $logo,
				'description'             => $desc,
				'data_collection_config'  => $data_cfg,
				'story_collection_config' => $story_cfg,
			];
			// Safely update code_prefix in place if non-empty and not colliding with another program
			if ( $prefix !== '' && $prefix !== (string) $existing_row->code_prefix ) {
				$collision_id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_programs WHERE code_prefix = %s AND id != %d", $prefix, (int) $existing_row->id ) );
				if ( $collision_id <= 0 ) {
					$update_fields['code_prefix'] = $prefix;
				}
			}
			$wpdb->update( $table, $update_fields, [ 'id' => (int) $existing_row->id ] );
		} else {
			$wpdb->insert(
				$table,
				[
					'code_prefix'             => $prefix !== '' ? $prefix : 'PRG' . wp_rand( 100, 999 ),
					'name'                    => $name,
					'category'                => $cat,
					'logo_url'                => $logo,
					'description'             => $desc,
					'data_collection_config'  => $data_cfg,
					'story_collection_config' => $story_cfg,
					'is_active'               => 1,
				]
			);
		}

		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=programs&updated=1' ) );
		exit;
	}

	public static function post_save_continent(): void {
		check_admin_referer( 'eemts_save_continent_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		JurisdictionManager::add_continent( sanitize_text_field( wp_unslash( $_POST['name'] ?? '' ) ) );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=geography&updated=1' ) );
		exit;
	}

	public static function post_save_region(): void {
		check_admin_referer( 'eemts_save_region_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		JurisdictionManager::upsert_region( [
			'continent_id' => absint( wp_unslash( $_POST['continent_id'] ?? 0 ) ),
			'name'         => sanitize_text_field( wp_unslash( $_POST['name'] ?? '' ) ),
		] );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=geography&updated=1' ) );
		exit;
	}

	public static function post_save_nation(): void {
		check_admin_referer( 'eemts_save_nation_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		JurisdictionManager::upsert_nation( [
			'id'           => absint( wp_unslash( $_POST['nation_id'] ?? 0 ) ),
			'continent_id' => absint( wp_unslash( $_POST['continent_id'] ?? 0 ) ),
			'region_id'    => absint( wp_unslash( $_POST['region_id'] ?? 0 ) ),
			'name'         => sanitize_text_field( wp_unslash( $_POST['name'] ?? '' ) ),
			'iso_code'     => sanitize_text_field( wp_unslash( $_POST['iso_code'] ?? '' ) ),
			'nd_name'      => sanitize_text_field( wp_unslash( $_POST['nd_name'] ?? '' ) ),
			'nd_email'     => sanitize_email( wp_unslash( $_POST['nd_email'] ?? '' ) ),
			'coord_name'   => sanitize_text_field( wp_unslash( $_POST['coord_name'] ?? '' ) ),
			'coord_email'  => sanitize_email( wp_unslash( $_POST['coord_email'] ?? '' ) ),
		] );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=geography&updated=1' ) );
		exit;
	}

	public static function post_save_zone(): void {
		check_admin_referer( 'eemts_save_zone_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		JurisdictionManager::upsert_zone( [
			'nation_id'   => absint( wp_unslash( $_POST['nation_id'] ?? 0 ) ),
			'name'        => sanitize_text_field( wp_unslash( $_POST['name'] ?? '' ) ),
			'coord_name'  => sanitize_text_field( wp_unslash( $_POST['coord_name'] ?? '' ) ),
			'coord_email' => sanitize_email( wp_unslash( $_POST['coord_email'] ?? '' ) ),
		] );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=geography&updated=1' ) );
		exit;
	}

	public static function post_save_church(): void {
		check_admin_referer( 'eemts_save_church_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		JurisdictionManager::upsert_church( [
			'nation_id'  => absint( wp_unslash( $_POST['nation_id'] ?? 0 ) ),
			'name'       => sanitize_text_field( wp_unslash( $_POST['name'] ?? '' ) ),
			'city_town'  => sanitize_text_field( wp_unslash( $_POST['city_town'] ?? '' ) ),
			'coord_name' => sanitize_text_field( wp_unslash( $_POST['coord_name'] ?? '' ) ),
		] );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=geography&updated=1' ) );
		exit;
	}

	public static function post_save_role(): void {
		check_admin_referer( 'eemts_save_role_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		UserManager::create_custom_role(
			[
				'role_name'    => sanitize_text_field( wp_unslash( $_POST['role_name'] ?? '' ) ),
				'scope_level'  => sanitize_key( wp_unslash( $_POST['scope_level'] ?? 'nation' ) ),
				'capabilities' => [
					'can_edit_records'          => ! empty( $_POST['can_edit_records'] ),
					'can_approve_records'       => ! empty( $_POST['can_approve_records'] ),
					'can_view_reports'          => ! empty( $_POST['can_view_reports'] ),
					'can_approve_logistics'     => ! empty( $_POST['can_approve_logistics'] ),
					'can_archive_stories'       => ! empty( $_POST['can_archive_stories'] ),
					'can_manage_strategic_plan' => ! empty( $_POST['can_manage_strategic_plan'] ),
					'can_manage_users'          => ! empty( $_POST['can_manage_users'] ),
				],
			],
			self::actor_meta(),
			true
		);
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=users&updated=1' ) );
		exit;
	}

	public static function post_save_user(): void {
		check_admin_referer( 'eemts_save_user_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$scopes = isset( $_POST['jurisdiction_scope'] ) && is_array( $_POST['jurisdiction_scope'] )
			? array_map( 'sanitize_text_field', wp_unslash( $_POST['jurisdiction_scope'] ) )
			: [ 'All' ];
		$progs = isset( $_POST['program_ids'] ) && is_array( $_POST['program_ids'] )
			? array_map( 'intval', wp_unslash( $_POST['program_ids'] ) )
			: 'ALL';
		$email        = sanitize_email( wp_unslash( $_POST['email'] ?? '' ) );
		$send_welcome = ! empty( $_POST['send_welcome_email'] );

		$res = UserManager::upsert_user(
			[
				'full_name'          => sanitize_text_field( wp_unslash( $_POST['full_name'] ?? '' ) ),
				'email'              => $email,
				'roles'              => isset( $_POST['roles'] ) && is_array( $_POST['roles'] ) ? array_map( 'sanitize_text_field', wp_unslash( $_POST['roles'] ) ) : [ sanitize_text_field( wp_unslash( $_POST['role'] ?? 'Implementation Fieldworker (IFW)' ) ) ],
				'jurisdiction_scope' => $scopes,
				'program_ids'        => $progs,
				'send_welcome_email' => $send_welcome,
			],
			[ 'email' => wp_get_current_user()->user_email ?? 'wp-admin', 'name' => 'WP Admin', 'role' => 'System Administrator' ]
		);

		$redirect_args = [ 'page' => 'eemts-dashboard', 'tab' => 'users', 'updated' => '1' ];
		if ( isset( $res['error'] ) ) {
			$redirect_args = [
				'page'         => 'eemts-dashboard',
				'tab'          => 'users',
				'welcome_mail' => 'fail',
				'welcome_msg'  => 'User was not saved: ' . (string) $res['error'],
			];
		}
		if ( $send_welcome && ! isset( $res['error'] ) ) {
			if ( ! empty( $res['welcome_email_sent'] ) ) {
				$redirect_args['welcome_mail'] = 'ok';
				$redirect_args['welcome_msg']  = 'Automated welcome notification delivered to ' . $email . '.';
			} else {
				$redirect_args['welcome_mail'] = 'fail';
				$redirect_args['welcome_msg']  = 'Access was saved, but the welcome email to ' . $email . ' could not be delivered' . ( ! empty( $res['welcome_email_error'] ) ? ' (' . $res['welcome_email_error'] . ')' : '' ) . '. Check Email & SMTP Auth or System Logs.';
			}
		}

		wp_safe_redirect( add_query_arg( $redirect_args, admin_url( 'admin.php' ) ) );
		exit;
	}

	public static function post_save_inventory(): void {
		check_admin_referer( 'eemts_save_inventory_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$nation_id  = absint( wp_unslash( $_POST['nation_id'] ?? 0 ) );
		$program_id = absint( wp_unslash( $_POST['program_id'] ?? 0 ) );
		$mat_type   = strtoupper( sanitize_text_field( wp_unslash( $_POST['material_type'] ?? 'AB' ) ) );
		$mat_type   = in_array( $mat_type, [ 'TB', 'AB' ], true ) ? $mat_type : 'AB';
		$language   = sanitize_text_field( wp_unslash( $_POST['language'] ?? 'English (US)' ) );
		$init_qty   = max( 0, (int) sanitize_text_field( wp_unslash( (string) ( $_POST['init_qty'] ?? 0 ) ) ) );

		// 6.9.6: one atomic upsert on the uniq_stock_line key (audit P2-4).
		\EEMTS\Api\RestRoutes::upsert_stock_line( $nation_id, $program_id, $language, $mat_type, $init_qty, false );

		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=inventory&updated=1' ) );
		exit;
	}

	public static function post_save_drive(): void {
		check_admin_referer( 'eemts_save_drive_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		update_option( DriveBackupWorker::OPTION_ENABLED, ! empty( $_POST['drive_enabled'] ) ? 1 : 0 );
		update_option( DriveBackupWorker::OPTION_MASTER_FOLDER_ID, sanitize_text_field( wp_unslash( $_POST['master_folder_id'] ?? '' ) ) );
		self::save_secret_field( DriveBackupWorker::OPTION_SERVICE_JSON, 'service_json', false );
		DriveBackupWorker::discover_and_connect_existing_drive();
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=backup&updated=1' ) );
		exit;
	}

	public static function post_drive_discover(): void {
		check_admin_referer( 'eemts_drive_discover_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		DriveBackupWorker::discover_and_connect_existing_drive();
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=backup&updated=1' ) );
		exit;
	}

	public static function post_drive_sync_now(): void {
		check_admin_referer( 'eemts_drive_sync_now_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		DriveBackupWorker::discover_and_connect_existing_drive();
		DriveBackupWorker::sync_pending_backups_batch( 20 );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=backup&updated=1' ) );
		exit;
	}

	public static function post_save_translation(): void {
		check_admin_referer( 'eemts_save_translation_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$provider = sanitize_key( wp_unslash( $_POST['translate_provider'] ?? 'gemini' ) );
		if ( ! in_array( $provider, [ 'gemini', 'azure', 'google_v2', 'ollama' ], true ) ) {
			$provider = 'gemini';
		}
		$secondary = sanitize_key( wp_unslash( $_POST['translate_secondary_provider'] ?? 'auto' ) );
		if ( ! in_array( $secondary, [ 'auto', 'azure', 'gemini', 'google_v2', 'ollama', 'none' ], true ) ) {
			$secondary = 'auto';
		}
		$failover_enabled   = ! empty( $_POST['translate_failover_enabled'] ) ? '1' : '0';
		$gemini_model       = Translator::normalize_gemini_model( sanitize_text_field( wp_unslash( $_POST['gemini_model'] ?? Translator::DEFAULT_GEMINI_MODEL ) ) );
		$azure_region       = trim( sanitize_text_field( wp_unslash( $_POST['azure_translator_region'] ?? '' ) ) );
		$raw_azure_endpoint = trim( sanitize_text_field( wp_unslash( $_POST['azure_translator_endpoint'] ?? '' ) ) );
		if ( '' === $raw_azure_endpoint ) {
			$azure_endpoint = Translator::DEFAULT_AZURE_ENDPOINT;
		} else {
			$azure_endpoint = Translator::validate_azure_endpoint( $raw_azure_endpoint );
			if ( '' === $azure_endpoint ) {
				wp_safe_redirect(
					add_query_arg(
						[
							'page' => 'eemts-dashboard',
							'tab'  => 'translation',
							'err'  => 'Invalid Azure AI Translator endpoint URL. Use a public HTTPS endpoint (or leave blank for the default global endpoint).',
						],
						admin_url( 'admin.php' )
					)
				);
				exit;
			}
		}

		update_option( Translator::OPTION_PROVIDER, $provider );
		update_option( Translator::OPTION_SECONDARY_PROVIDER, $secondary );
		update_option( Translator::OPTION_FAILOVER_ENABLED, $failover_enabled );
		self::save_secret_field( Translator::OPTION_API_KEY, 'translate_api_key', true );
		update_option( Translator::OPTION_GEMINI_MODEL, $gemini_model );
		self::save_secret_field( Translator::OPTION_AZURE_KEY, 'azure_translator_key', true );
		update_option( Translator::OPTION_AZURE_REGION, $azure_region );
		update_option( Translator::OPTION_AZURE_ENDPOINT, $azure_endpoint );
		if ( isset( $_POST['daily_budget'] ) ) {
			$raw_budget   = trim( sanitize_text_field( wp_unslash( (string) $_POST['daily_budget'] ) ) );
			$daily_budget = '' === $raw_budget ? Translator::DEFAULT_DAILY_BUDGET : max( 0, (int) $raw_budget );
			update_option( Translator::OPTION_DAILY_BUDGET, $daily_budget );
		}
		update_option( Translator::OPTION_OLLAMA_URL, esc_url_raw( wp_unslash( $_POST['ollama_url'] ?? '' ) ) );
		update_option( Translator::OPTION_OLLAMA_MODEL, sanitize_text_field( wp_unslash( $_POST['ollama_model'] ?? 'qwen3:14b' ) ) );
		update_option( Translator::OPTION_GLOSSARY, sanitize_textarea_field( wp_unslash( $_POST['ee_glossary'] ?? Translator::get_default_glossary() ) ) );
		update_option( Translator::OPTION_SYSTEM_PROMPT, sanitize_textarea_field( wp_unslash( $_POST['ee_system_prompt'] ?? Translator::get_default_system_prompt() ) ) );

		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=translation&updated=1' ) );
		exit;
	}

	public static function post_clear_trans_cache(): void {
		check_admin_referer( 'eemts_clear_trans_cache_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		Translator::clear_cache();
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=translation&updated=1' ) );
		exit;
	}

	public static function post_toggle_entity(): void {
		check_admin_referer( 'eemts_toggle_entity_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		global $wpdb;
		$entity = sanitize_key( wp_unslash( $_POST['entity'] ?? '' ) );
		$id     = absint( wp_unslash( $_POST['id'] ?? 0 ) );
		$active = ! empty( $_POST['active'] ) ? 1 : 0;

		$map = [
			'program'   => [ $wpdb->prefix . 'eemts_programs', 'programs' ],
			'continent' => [ $wpdb->prefix . 'eemts_continents', 'geography' ],
			'region'    => [ $wpdb->prefix . 'eemts_regions', 'geography' ],
			'nation'    => [ $wpdb->prefix . 'eemts_nations', 'geography' ],
		];
		if ( isset( $map[ $entity ] ) && $id > 0 ) {
			$wpdb->update( $map[ $entity ][0], [ 'is_active' => $active ], [ 'id' => $id ], [ '%d' ], [ '%d' ] );
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=' . $map[ $entity ][1] . '&updated=1' ) );
			exit;
		}
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard' ) );
		exit;
	}

	public static function post_save_branding(): void {
		check_admin_referer( 'eemts_save_branding_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		update_option( 'eemts_brand_portal_title', sanitize_text_field( wp_unslash( $_POST['brand_portal_title'] ?? 'EE Ministry Tracking System' ) ) );
		update_option( 'eemts_brand_org_name', sanitize_text_field( wp_unslash( $_POST['brand_org_name'] ?? 'Evangelism Explosion International' ) ) );
		update_option( 'eemts_brand_logo_color', esc_url_raw( wp_unslash( $_POST['brand_logo_color'] ?? '' ) ) );
		update_option( 'eemts_brand_logo_white', esc_url_raw( wp_unslash( $_POST['brand_logo_white'] ?? '' ) ) );
		update_option( 'eemts_brand_favicon', esc_url_raw( wp_unslash( $_POST['brand_favicon'] ?? '' ) ) );
		update_option( 'eemts_brand_app_icon', esc_url_raw( wp_unslash( $_POST['brand_app_icon'] ?? '' ) ) );
		$gw_client_id = trim( sanitize_text_field( wp_unslash( $_POST['google_workspace_client_id'] ?? '' ) ) );
		if ( '' !== $gw_client_id && ! SessionManager::is_valid_google_client_id( $gw_client_id ) ) {
			wp_safe_redirect(
				add_query_arg(
					[
						'page' => 'eemts-dashboard',
						'tab'  => 'branding',
						'err'  => 'Invalid Google Workspace OAuth 2.0 Client ID. It must end with .apps.googleusercontent.com.',
					],
					admin_url( 'admin.php' )
				)
			);
			exit;
		}
		update_option( 'eemts_google_workspace_client_id', $gw_client_id );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=branding&updated=1' ) );
		exit;
	}

	public static function post_save_mail(): void {
		check_admin_referer( 'eemts_save_mail_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$transport = sanitize_key( wp_unslash( $_POST['mail_transport'] ?? 'wp_default' ) );
		if ( ! in_array( $transport, [ 'smtp', 'wp_default' ], true ) ) {
			$transport = 'wp_default';
		}
		$enc = sanitize_key( wp_unslash( $_POST['smtp_encryption'] ?? 'tls' ) );
		if ( ! in_array( $enc, [ 'tls', 'ssl', 'none' ], true ) ) {
			$enc = 'tls';
		}
		$port = max( 1, min( 65535, absint( wp_unslash( $_POST['smtp_port'] ?? 587 ) ) ) );

		update_option( SmtpMailer::OPTION_TRANSPORT, $transport );
		update_option( SmtpMailer::OPTION_FROM_NAME, sanitize_text_field( wp_unslash( $_POST['mail_from_name'] ?? 'EE Ministry Tracking System' ) ) );
		update_option( SmtpMailer::OPTION_FROM_EMAIL, sanitize_email( wp_unslash( $_POST['mail_from_email'] ?? '' ) ) );
		update_option( SmtpMailer::OPTION_REPLY_TO, sanitize_email( wp_unslash( $_POST['mail_reply_to'] ?? '' ) ) );
		update_option( SmtpMailer::OPTION_SMTP_HOST, sanitize_text_field( wp_unslash( $_POST['smtp_host'] ?? '' ) ) );
		update_option( SmtpMailer::OPTION_SMTP_PORT, $port );
		update_option( SmtpMailer::OPTION_SMTP_ENC, $enc );
		update_option( SmtpMailer::OPTION_SMTP_USER, sanitize_text_field( wp_unslash( $_POST['smtp_username'] ?? '' ) ) );
		// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Password value encrypted directly via Crypto::encrypt(); sanitize_text_field() would corrupt special characters.
		$submitted_pass = (string) wp_unslash( $_POST['smtp_password'] ?? '' );
		if ( '' !== $submitted_pass ) {
			update_option( SmtpMailer::OPTION_SMTP_PASS, Crypto::encrypt( $submitted_pass ) );
		}
		$fo_enc = sanitize_key( wp_unslash( $_POST['failover_enc'] ?? 'tls' ) );
		update_option( SmtpMailer::OPTION_FAILOVER_HOST, sanitize_text_field( wp_unslash( $_POST['failover_host'] ?? '' ) ) );
		update_option( SmtpMailer::OPTION_FAILOVER_PORT, max( 1, min( 65535, absint( wp_unslash( $_POST['failover_port'] ?? 587 ) ) ) ) );
		update_option( SmtpMailer::OPTION_FAILOVER_ENC, in_array( $fo_enc, [ 'tls', 'ssl', 'none' ], true ) ? $fo_enc : 'tls' );
		update_option( SmtpMailer::OPTION_FAILOVER_USER, sanitize_text_field( wp_unslash( $_POST['failover_user'] ?? '' ) ) );
		// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Failover password encrypted directly via Crypto::encrypt(); sanitize_text_field() would corrupt special characters.
		$submitted_fo_pass = (string) wp_unslash( $_POST['failover_pass'] ?? '' );
		if ( '' !== $submitted_fo_pass ) {
			update_option( SmtpMailer::OPTION_FAILOVER_PASS, Crypto::encrypt( $submitted_fo_pass ) );
		}
		update_option( SmtpMailer::OPTION_ASYNC_QUEUE, ! empty( $_POST['async_queue'] ) ? 1 : 0 );

		SystemLogger::info( 'mail', "Updated EEMTS mail configuration (mode: {$transport})." );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=mail&updated=1' ) );
		exit;
	}

	public static function post_test_mail(): void {
		check_admin_referer( 'eemts_test_mail_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$to = sanitize_email( wp_unslash( $_POST['test_email'] ?? '' ) );
		if ( ! is_email( $to ) ) {
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=mail&mail_test=fail&mail_msg=' . rawurlencode( 'Invalid recipient email address.' ) ) );
			exit;
		}
		$wp_u    = wp_get_current_user();
		$tpl_key = sanitize_key( wp_unslash( $_POST['template_key'] ?? 'welcome' ) ) ?: 'welcome';
		$ret_tab = in_array( sanitize_key( wp_unslash( $_POST['return_tab'] ?? 'mail' ) ), [ 'mail', 'templates' ], true ) ? sanitize_key( wp_unslash( $_POST['return_tab'] ?? 'mail' ) ) : 'mail';
		$tpl     = EmailTemplate::render_sample( $tpl_key, $wp_u && ! empty( $wp_u->display_name ) ? (string) $wp_u->display_name : 'Paul Okello', false );
		$res     = SmtpMailer::send(
			$to,
			$tpl['subject'] . ' [Test]',
			$tpl['html'],
			true,
			'test_' . $tpl_key,
			$tpl['text']
		);

		if ( ! empty( $res['transcript'] ) ) {
			set_transient( 'eemts_last_mail_test_trace', (string) $res['transcript'], 300 );
		} else {
			delete_transient( 'eemts_last_mail_test_trace' );
		}

		if ( $res['sent'] ) {
			$msg = sprintf( 'Sent via %s to %s in %dms. Check inbox & spam folder.', $res['transport'], $to, $res['duration_ms'] );
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=' . $ret_tab . '&tpl=' . rawurlencode( $tpl_key ) . '&mail_test=ok&mail_msg=' . rawurlencode( $msg ) ) );
		} else {
			$msg = sprintf( 'FAILED via %s: %s', $res['transport'], $res['error'] ?: 'wp_mail() returned false.' );
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=' . $ret_tab . '&tpl=' . rawurlencode( $tpl_key ) . '&mail_test=fail&mail_msg=' . rawurlencode( $msg ) ) );
		}
		exit;
	}

	/**
	 * Runs the non-sending SMTP socket / TLS / EHLO pre-flight probe against the saved SMTP settings.
	 */
	public static function post_probe_smtp(): void {
		check_admin_referer( 'eemts_probe_smtp_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$cfg = SmtpMailer::get_settings();
		$res = SmtpMailer::probe_smtp_endpoint(
			(string) ( $cfg['host'] ?? '' ),
			(int) ( $cfg['port'] ?? 0 ),
			(string) ( $cfg['encryption'] ?? 'tls' )
		);
		$msg = sprintf(
			'SMTP probe %s: %s (%dms)',
			! empty( $res['ok'] ) ? 'passed' : 'FAILED',
			(string) ( $res['message'] ?? '' ),
			(int) ( $res['latency_ms'] ?? 0 )
		);
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=mail&mail_test=' . ( ! empty( $res['ok'] ) ? 'ok' : 'fail' ) . '&mail_msg=' . rawurlencode( $msg ) ) );
		exit;
	}

	public static function post_save_log_settings(): void {
		check_admin_referer( 'eemts_save_log_settings_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$slow = max( 100, min( 10000, absint( wp_unslash( $_POST['slow_ms'] ?? SystemLogger::DEFAULT_SLOW_MS ) ) ) );
		update_option( SystemLogger::OPTION_SLOW_MS, $slow );
		update_option( SystemLogger::OPTION_VERBOSE_PERF, ! empty( $_POST['verbose_perf'] ) ? 1 : 0 );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=logs&updated=1' ) );
		exit;
	}

	public static function post_prune_logs(): void {
		check_admin_referer( 'eemts_prune_logs_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		SystemLogger::prune_old_logs( SystemLogger::RETENTION_DAYS );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=logs&updated=1' ) );
		exit;
	}

	public static function post_clear_logs(): void {
		check_admin_referer( 'eemts_clear_logs_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		SystemLogger::clear_all();
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=logs&updated=1' ) );
		exit;
	}

	/**
	 * Neutralizes Excel/Google Sheets CSV formula injection (=, +, -, @, tab, CR, including after leading whitespace).
	 *
	 * @param array<int, mixed> $cells
	 * @return list<string>
	 */
	private static function csv_safe_row( array $cells ): array {
		$out = [];
		foreach ( $cells as $cell ) {
			$str = (string) ( $cell ?? '' );
			if ( '' !== $str && preg_match( '/^[\t\r\n ]*[=+\-@\t\r]/', $str ) ) {
				$str = "'" . $str;
			}
			$out[] = $str;
		}
		return $out;
	}

	public static function post_export_logs(): void {
		check_admin_referer( 'eemts_export_logs_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$rows = SystemLogger::query_logs( [ 'limit' => 500 ] );
		header( 'Content-Type: text/csv; charset=utf-8' );
		header( 'Content-Disposition: attachment; filename="eemts-system-logs-' . gmdate( 'Y-m-d' ) . '.csv"' );
		$out = fopen( 'php://output', 'w' );
		if ( false !== $out ) {
			fwrite( $out, "\xEF\xBB\xBF" );
			fputcsv( $out, [ 'ID', 'Timestamp', 'Level', 'Category', 'Message', 'Duration_ms', 'Memory_KB', 'User_Email', 'Request_URI', 'Context_JSON' ] );
			foreach ( $rows as $r ) {
				fputcsv(
					$out,
					self::csv_safe_row( [ $r->id, $r->logged_at, $r->level, $r->category, $r->message, $r->duration_ms, $r->memory_kb, $r->user_email, $r->request_uri, $r->context_json ] )
				);
			}
			fclose( $out );
		}
		exit;
	}

	public static function post_export_analytics_csv(): void {
		check_admin_referer( 'eemts_export_analytics_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$days = isset( $_POST['sa_days'] ) ? absint( wp_unslash( $_POST['sa_days'] ) ) : 30;
		$sa   = SystemLogger::get_analytics_report( $days );

		header( 'Content-Type: text/csv; charset=utf-8' );
		header( 'Content-Disposition: attachment; filename="eemts-system-analytics-' . (int) $sa['days'] . 'd-' . gmdate( 'Y-m-d' ) . '.csv"' );
		$out = fopen( 'php://output', 'w' );
		if ( false !== $out ) {
			fwrite( $out, "\xEF\xBB\xBF" );
			fputcsv( $out, [ 'Timestamp', 'User_Email', 'Role', 'View_Or_Feature', 'Country', 'Region', 'City', 'Timezone', 'Device_Type', 'OS', 'Browser', 'Access_Mode', 'Network' ] );
			foreach ( (array) $sa['recentSessions'] as $r ) {
				fputcsv(
					$out,
					self::csv_safe_row( [
						$r['event_at'] ?? '',
						$r['user_email'] ?? '',
						$r['user_role'] ?? '',
						$r['event_target'] ?? '',
						$r['geo_country'] ?? '',
						$r['geo_region'] ?? '',
						$r['geo_city'] ?? '',
						$r['geo_timezone'] ?? '',
						$r['device_type'] ?? '',
						$r['os_name'] ?? '',
						$r['browser_name'] ?? '',
						$r['access_mode'] ?? '',
						$r['network_type'] ?? '',
					] )
				);
			}
			fclose( $out );
		}
		exit;
	}

	public static function post_cleanup_zero_inventory(): void {
		check_admin_referer( 'eemts_cleanup_zero_inventory_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		if ( function_exists( 'add_action' ) && class_exists( '\EEMTS\Api\RestRoutes' ) ) {
			add_action( 'shutdown', [ '\EEMTS\Api\RestRoutes', 'bump_data_version' ] );
		}
		SmartImporter::post_cleanup_zero_inventory();
	}

	public static function post_run_data_import(): void {
		check_admin_referer( 'eemts_run_data_import_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		if ( function_exists( 'add_action' ) && class_exists( '\EEMTS\Api\RestRoutes' ) ) {
			add_action( 'shutdown', [ '\EEMTS\Api\RestRoutes', 'bump_data_version' ] );
		}
		SmartImporter::post_run_data_import();
	}

	public static function post_test_translation(): void {
		check_admin_referer( 'eemts_test_translation_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$locale = Translator::normalize_locale( sanitize_text_field( wp_unslash( (string) ( $_POST['test_locale'] ?? 'fr' ) ) ) );
		$mode   = sanitize_key( wp_unslash( (string) ( $_POST['test_mode'] ?? 'auto' ) ) );
		if ( ! in_array( $mode, [ 'auto', 'gemini', 'azure', 'failover' ], true ) ) {
			$mode = 'auto';
		}
		$res = Translator::test_connection( $locale, $mode );
		if ( ! empty( $res['ok'] ) ) {
			$via = (string) ( $res['provider'] ?? 'unknown' );
			if ( ! empty( $res['failover'] ) ) {
				$via .= ' (failover from ' . (string) ( $res['primary'] ?? 'primary' ) . ')';
			}
			$msg = sprintf(
				'Success via %s (%s, %dms): "%s"',
				$via,
				strtoupper( $locale ),
				(int) ( $res['latency_ms'] ?? 0 ),
				(string) ( $res['sample'] ?? '' )
			);
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=translation&trans_test=ok&trans_msg=' . rawurlencode( $msg ) ) );
		} else {
			$err_msg = (string) ( $res['error'] ?? 'Translation test failed.' );
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=translation&trans_test=fail&trans_msg=' . rawurlencode( $err_msg ) ) );
		}
		exit;
	}

	public static function post_save_governance(): void {
		check_admin_referer( 'eemts_save_governance_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		update_option( PrivacyCompliance::OPTION_DELETE_ON_UNINSTALL, ! empty( $_POST['delete_on_uninstall'] ) ? 1 : 0 );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=diagnostics&updated=1' ) );
		exit;
	}

	/** Deletes the stale per-screen option left from before the legacy UI was retired (it is ignored). */
	public static function post_save_react_screens(): void {
		check_admin_referer( 'eemts_save_react_screens_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		ReactScreens::clear_saved_choice();
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=diagnostics&updated=1' ) );
		exit;
	}

	public static function post_delete_role(): void {
		check_admin_referer( 'eemts_delete_role_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$role_id = absint( wp_unslash( $_POST['role_id'] ?? 0 ) );
		if ( $role_id > 0 ) {
			UserManager::delete_custom_role( $role_id, self::actor_meta() );
		}
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=users&updated=1' ) );
		exit;
	}

	public static function post_toggle_user_status(): void {
		check_admin_referer( 'eemts_toggle_user_status_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$user_id    = absint( wp_unslash( $_POST['user_id'] ?? 0 ) );
		$set_active = ! empty( $_POST['set_active'] );
		if ( $user_id > 0 ) {
			UserManager::set_user_active_status( $user_id, $set_active, self::actor_meta() );
		}
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=users&updated=1' ) );
		exit;
	}

	public static function post_admin_reset_2fa(): void {
		check_admin_referer( 'eemts_admin_reset_2fa_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$user_id = absint( wp_unslash( $_POST['user_id'] ?? 0 ) );
		if ( $user_id > 0 ) {
			UserManager::admin_reset_user_totp( $user_id, self::actor_meta() );
		}
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=users&updated=1' ) );
		exit;
	}

	public static function post_reset_glossary(): void {
		check_admin_referer( 'eemts_reset_glossary_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		update_option( Translator::OPTION_GLOSSARY, Translator::get_default_glossary(), false );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=translation&updated=1' ) );
		exit;
	}

	public static function post_repair_schema(): void {
		check_admin_referer( 'eemts_repair_schema_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		Installer::activate();
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=diagnostics&updated=1' ) );
		exit;
	}

	public static function post_recompute_geo(): void {
		check_admin_referer( 'eemts_recompute_geo_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$sa_days = isset( $_POST['sa_days'] ) ? absint( wp_unslash( $_POST['sa_days'] ) ) : 30;
		SystemLogger::backfill_telemetry_geo();
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&sa_days=' . $sa_days . '&updated=1' ) );
		exit;
	}

	/**
	 * Saves a secret posted from a replace-only field: blank keeps the stored value, the
	 * "<field>_clear" checkbox removes it, anything else is encrypted and stored. Stored
	 * secrets are never written back into the page.
	 */
	private static function save_secret_field( string $option, string $field, bool $sanitize_text ): void {
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Private helper; every caller verifies its admin-post nonce first.
		if ( ! empty( $_POST[ $field . '_clear' ] ) ) {
			update_option( $option, '' );
			return;
		}
		// phpcs:ignore WordPress.Security.NonceVerification.Missing, WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Caller verifies nonce; sanitized below when $sanitize_text is true (JSON/secret keys preserve raw characters).
		$raw = (string) wp_unslash( $_POST[ $field ] ?? '' );
		if ( $sanitize_text ) {
			$raw = sanitize_text_field( $raw );
		}
		if ( '' === trim( $raw ) ) {
			return;
		}
		update_option( $option, Crypto::encrypt( $raw ) );
	}

	/** Placeholder for a replace-only secret field: whether one is saved, and its last 4 characters. */
	private static function secret_placeholder( string $saved, string $empty_hint ): string {
		if ( '' === $saved ) {
			return $empty_hint;
		}
		$tail = strlen( $saved ) >= 12 ? ' (ends …' . substr( $saved, -4 ) . ')' : '';
		return '•••••••• Stored encrypted' . $tail . ' — leave blank to keep';
	}

	/** Placeholder for the Drive service-account JSON: names the (public) service account, never the key. */
	private static function service_json_placeholder( string $saved ): string {
		if ( '' === $saved ) {
			return '{"type":"service_account",...}';
		}
		$data  = json_decode( $saved, true );
		$email = is_array( $data ) && ! empty( $data['client_email'] ) ? ' for ' . sanitize_email( (string) $data['client_email'] ) : '';
		return 'Service account key stored encrypted' . $email . ' — leave blank to keep, or paste a new JSON key to replace it.';
	}

	public static function post_save_bi_webhooks(): void {
		check_admin_referer( 'eemts_save_bi_webhooks_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		update_option( 'eemts_outbound_webhook_url', esc_url_raw( wp_unslash( $_POST['webhook_url'] ?? '' ) ) );
		self::save_secret_field( 'eemts_outbound_webhook_secret', 'webhook_secret', false );
		self::save_secret_field( 'eemts_bi_connector_key', 'bi_api_key', true );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&updated=1' ) );
		exit;
	}

	public static function post_create_story_export_key(): void {
		check_admin_referer( 'eemts_create_story_export_key_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$label = sanitize_text_field( wp_unslash( (string) ( $_POST['key_label'] ?? '' ) ) );
		if ( '' === trim( $label ) ) {
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&err=' . rawurlencode( 'Please enter a label for the Story Export API key.' ) ) );
			exit;
		}
		$actor   = self::actor_meta();
		$created = StoryExportKeyManager::create_key( $label, (string) ( $actor['email'] ?? '' ) );
		$uid     = function_exists( 'get_current_user_id' ) ? (int) get_current_user_id() : 0;
		set_transient(
			'eemts_story_export_new_key_' . $uid,
			[
				'id'     => $created['id'],
				'label'  => $created['meta']['label'],
				'prefix' => $created['meta']['prefix'],
				'key'    => $created['key'],
			],
			120
		);
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&updated=1' ) );
		exit;
	}

	public static function post_rotate_story_export_key(): void {
		check_admin_referer( 'eemts_rotate_story_export_key_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$key_id  = sanitize_text_field( wp_unslash( (string) ( $_POST['key_id'] ?? '' ) ) );
		$actor   = self::actor_meta();
		$rotated = StoryExportKeyManager::rotate_key( $key_id, (string) ( $actor['email'] ?? '' ) );
		if ( null === $rotated ) {
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&err=' . rawurlencode( 'Story Export API key could not be rotated (not found or already revoked).' ) ) );
			exit;
		}
		$uid = function_exists( 'get_current_user_id' ) ? (int) get_current_user_id() : 0;
		set_transient(
			'eemts_story_export_new_key_' . $uid,
			[
				'id'     => $rotated['id'],
				'label'  => $rotated['meta']['label'],
				'prefix' => $rotated['meta']['prefix'],
				'key'    => $rotated['key'],
			],
			120
		);
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&updated=1' ) );
		exit;
	}

	public static function post_revoke_story_export_key(): void {
		check_admin_referer( 'eemts_revoke_story_export_key_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$key_id = sanitize_text_field( wp_unslash( (string) ( $_POST['key_id'] ?? '' ) ) );
		$actor  = self::actor_meta();
		$ok     = StoryExportKeyManager::revoke_key( $key_id, (string) ( $actor['email'] ?? '' ) );
		if ( ! $ok ) {
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&err=' . rawurlencode( 'Story Export API key not found.' ) ) );
			exit;
		}
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&updated=1' ) );
		exit;
	}

	public static function post_drive_test_hierarchy(): void {
		check_admin_referer( 'eemts_drive_test_hierarchy_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$tok = DriveBackupWorker::get_access_token();
		$status_q = ( ! is_wp_error( $tok ) && '' !== $tok )
			? 'updated=1'
			: 'drive_err=1' . ( is_wp_error( $tok ) ? '&drive_msg=' . rawurlencode( $tok->get_error_message() ) : '' );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=backup&' . $status_q ) );
		exit;
	}

	public static function post_drive_backfill_authors(): void {
		check_admin_referer( 'eemts_drive_backfill_authors_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$cnt = DriveBackupWorker::backfill_all_story_authors();
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=backup&authors_mapped=' . $cnt ) );
		exit;
	}

	public static function actor_meta(): array {
		$user = wp_get_current_user();
		return [
			'email' => ( $user && ! empty( $user->user_email ) ) ? (string) $user->user_email : 'wp-admin',
			'name'  => ( $user && ! empty( $user->display_name ) ) ? (string) $user->display_name : 'WP Admin',
			'role'  => 'System Administrator',
		];
	}
}
