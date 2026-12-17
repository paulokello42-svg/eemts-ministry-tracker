<?php
namespace EEMTS\Admin;

use EEMTS\Auth\RbacGuard;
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
use EEMTS\Programs\ProgramRegistry;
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
		$action = isset( $_POST['action'] ) ? sanitize_key( wp_unslash( (string) $_POST['action'] ) ) : '';
		if ( '' !== $action && 0 === strpos( $action, 'eemts_' ) && current_user_can( 'manage_options' ) && class_exists( '\EEMTS\Api\RestRoutes' ) ) {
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
	private static function the_icon( string $name, string $class = '' ): void {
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
			'eemts-admin-chartjs'  => 'sha384-9nhczxUqK87bcKHh20fSQcTGD4qq5GhayNYSYWqwBkINBhOfQLg/P5HG5lF1urn4',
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
			$page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : '';
			$tab  = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : 'overview';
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
		$raw_tab    = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : 'overview';
		$active_tab = in_array( $raw_tab, $valid_tabs, true ) ? $raw_tab : 'overview';

		$portal_pages = get_pages( [
			'meta_key'   => '_eemts_full_portal',
			'meta_value' => '1',
			'number'     => 1,
		] );
		$portal_url = ! empty( $portal_pages ) ? get_permalink( $portal_pages[0]->ID ) : '';

		$tree           = JurisdictionManager::get_four_tier_tree();
		$programs       = $wpdb->get_results( "SELECT * FROM {$wpdb->prefix}eemts_programs ORDER BY is_active DESC, name ASC" );
		$roles          = UserManager::get_roles();
		$users          = $wpdb->get_results( "SELECT * FROM {$wpdb->prefix}eemts_users ORDER BY is_active DESC, role ASC, full_name ASC" );
		$log_stats      = SystemLogger::get_summary_stats();
		$mail_cfg       = SmtpMailer::get_settings();
		$adm_logo_color = (string) get_option( 'eemts_brand_logo_color', '' );
		if ( '' === $adm_logo_color && is_readable( EEMTS_PLUGIN_DIR . 'assets/icons/ee-logo-light.png' ) ) {
			$adm_logo_color = EEMTS_PLUGIN_URL . 'assets/icons/ee-logo-light.png?ver=' . rawurlencode( EEMTS_VERSION );
		}
		$adm_title      = (string) get_option( 'eemts_brand_portal_title', 'EE Ministry Tracking System' );
		$current_user   = wp_get_current_user();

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

		$flat_zones = $wpdb->get_results(
			"SELECT z.id, z.name, z.code, n.name AS nation_name
			 FROM {$wpdb->prefix}eemts_zones z
			 INNER JOIN {$wpdb->prefix}eemts_nations n ON z.nation_id = n.id
			 WHERE z.is_active = 1
			 ORDER BY n.name ASC, z.sort_order ASC, z.name ASC",
			ARRAY_A
		) ?: [];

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

					<?php if ( ! empty( $_GET['updated'] ) ) : ?>
						<div class="eemts-adm-alert eemts-adm-alert-success">
							<strong>Saved:</strong> Your EEMTS configuration has been updated.
						</div>
					<?php endif; ?>

					<?php if ( isset( $_GET['err'] ) && '' !== $_GET['err'] ) : ?>
						<div class="eemts-adm-alert eemts-adm-alert-error">
							<strong>Not completed:</strong> <?php echo esc_html( sanitize_text_field( wp_unslash( $_GET['err'] ) ) ); ?>
						</div>
					<?php endif; ?>

					<?php if ( ! empty( $_GET['drive_err'] ) ) :
						$de_msg = isset( $_GET['drive_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['drive_msg'] ) ) : '';
					?>
						<div class="eemts-adm-alert eemts-adm-alert-error">
							<strong>Google Drive connection failed:</strong> <?php echo esc_html( '' !== $de_msg ? $de_msg : 'The service account could not sign in to Google Drive. Check the Service Account JSON key and that the Drive API is enabled.' ); ?>
						</div>
					<?php endif; ?>

					<?php if ( isset( $_GET['authors_mapped'] ) ) : ?>
						<div class="eemts-adm-alert eemts-adm-alert-success">
							<strong>Story authors:</strong> <?php echo esc_html( sprintf( '%d story author name(s) updated from the Drive story files.', (int) $_GET['authors_mapped'] ) ); ?>
						</div>
					<?php endif; ?>

					<?php if ( isset( $_GET['welcome_mail'] ) ) :
						$wm_ok  = 'ok' === sanitize_key( wp_unslash( $_GET['welcome_mail'] ) );
						$wm_msg = isset( $_GET['welcome_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['welcome_msg'] ) ) : '';
					?>
						<div class="eemts-adm-alert <?php echo $wm_ok ? 'eemts-adm-alert-success' : 'eemts-adm-alert-error'; ?>">
							<strong>Welcome Email:</strong> <?php echo esc_html( $wm_msg ); ?>
						</div>
					<?php endif; ?>

					<?php if ( isset( $_GET['mail_test'] ) ) :
						$mt_ok    = 'ok' === sanitize_key( wp_unslash( $_GET['mail_test'] ) );
						$mt_msg   = isset( $_GET['mail_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['mail_msg'] ) ) : '';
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

										<?php if ( isset( $_GET['trans_test'] ) ) :
						$tt_ok  = 'ok' === sanitize_key( wp_unslash( $_GET['trans_test'] ) );
						$tt_msg = isset( $_GET['trans_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['trans_msg'] ) ) : '';
					?>
						<div class="eemts-adm-alert <?php echo $tt_ok ? 'eemts-adm-alert-success' : 'eemts-adm-alert-error'; ?>">
							<strong>Translation Self-Test:</strong> <?php echo esc_html( $tt_msg ); ?>
							&nbsp;&mdash;&nbsp;
							<a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=logs&log_cat=translation' ) ); ?>" style="color:inherit;font-weight:700;">View Translation Logs &rarr;</a>
						</div>
					<?php endif; ?>

					<?php if ( isset( $_GET['import_res'] ) ) :
						$ir_ok  = 'ok' === sanitize_key( wp_unslash( $_GET['import_res'] ) );
						$ir_msg = isset( $_GET['import_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['import_msg'] ) ) : '';
					?>
						<div class="eemts-adm-alert <?php echo $ir_ok ? 'eemts-adm-alert-success' : 'eemts-adm-alert-error'; ?>">
							<strong>Data Importer:</strong> <?php echo esc_html( $ir_msg ); ?>
						</div>
					<?php endif; ?>

					<?php if ( 'overview' === $active_tab ) :
						$active_progs = count( array_filter( (array) $programs, static fn( $p ): bool => ! empty( $p->is_active ) ) );
						$cache_count  = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->prefix}eemts_translation_cache" );
						$ws_total     = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->prefix}eemts_workshops" );
						$impl_total   = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->prefix}eemts_implementations" );
					?>
						<div class="eemts-adm-page-head">
							<div>
								<h2 class="eemts-adm-page-title">Admin Dashboard</h2>
								<p class="eemts-adm-page-desc">Manage global Evangelism Explosion branding, programs, 4-tier geography, user roles, SMTP authentication, and system telemetry.</p>
							</div>
						</div>

						<div class="eemts-adm-grid-4" style="margin-bottom:20px;">
							<a class="eemts-adm-kpi" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=users' ) ); ?>">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'users', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-blue"><?php echo esc_html( count( $roles ) . ' Roles' ); ?></span></div>
								<div class="eemts-adm-kpi-val"><?php echo esc_html( number_format_i18n( count( (array) $users ) ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Authorized Leaders</div>
							</a>
							<a class="eemts-adm-kpi" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=programs' ) ); ?>">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'book-open', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-ok">Active</span></div>
								<div class="eemts-adm-kpi-val"><?php echo esc_html( (string) $active_progs ); ?></div>
								<div class="eemts-adm-kpi-lbl">EE Training Programs</div>
							</a>
							<a class="eemts-adm-kpi" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=geography' ) ); ?>">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'globe', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-neutral"><?php echo esc_html( count( $flat_regions ) . ' Regions' ); ?></span></div>
								<div class="eemts-adm-kpi-val"><?php echo esc_html( (string) count( $flat_nations ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Configured Nations</div>
							</a>
							<a class="eemts-adm-kpi" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=logs' ) ); ?>">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'activity', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill <?php echo (int) $log_stats['errors24h'] > 0 ? 'eemts-adm-pill-err' : 'eemts-adm-pill-ok'; ?>"><?php echo (int) $log_stats['errors24h'] > 0 ? esc_html( $log_stats['errors24h'] . ' Errors' ) : 'Healthy'; ?></span></div>
								<div class="eemts-adm-kpi-val"><?php echo esc_html( ( $log_stats['avgMs24h'] ?? 0 ) . ' ms' ); ?></div>
								<div class="eemts-adm-kpi-lbl">Avg EEMTS API Speed (24h)</div>
							</a>
						</div>

						<div class="eemts-adm-card">
							<div class="eemts-adm-card-head">
								<div>
									<h3 class="eemts-adm-card-title">Quick Configuration</h3>
									<p class="eemts-adm-card-sub">Jump directly to any EEMTS configuration module. Currently tracking <strong><?php echo esc_html( number_format_i18n( $ws_total ) ); ?></strong> workshops, <strong><?php echo esc_html( number_format_i18n( $impl_total ) ); ?></strong> implementations, and <strong><?php echo esc_html( number_format_i18n( $cache_count ) ); ?></strong> cached translations.</p>
								</div>
							</div>
							<div class="eemts-adm-grid-3">
								<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=mail' ) ); ?>">
									<div>
										<h4 class="eemts-adm-qtile-title">SMTP Auth &amp; Transport</h4>
										<p class="eemts-adm-qtile-sub"><?php echo $smtp_ready ? 'Authenticated SMTP active (' . esc_html( (string) $mail_cfg['host'] ) . '). Run socket &amp; delivery probes.' : 'Configure authenticated SMTP so Welcome Setup &amp; system emails land in Primary inbox.'; ?></p>
									</div>
									<span class="eemts-adm-arrow-circle"><?php self::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
								</a>
								<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=templates' ) ); ?>">
									<div>
										<h4 class="eemts-adm-qtile-title">Email Templates (10)</h4>
										<p class="eemts-adm-qtile-sub">Customize Welcome Setup, PIN Reset, Logistics, Governance &amp; Digest emails with Light/Dark preview.</p>
									</div>
									<span class="eemts-adm-arrow-circle"><?php self::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
								</a>
								<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=backup' ) ); ?>">
									<div>
										<h4 class="eemts-adm-qtile-title">Cloud Backup &amp; Drive</h4>
										<p class="eemts-adm-qtile-sub">Connect &amp; deduplicate your active Google Drive story archive for zero-duplicate mirroring.</p>
									</div>
									<span class="eemts-adm-arrow-circle"><?php self::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
								</a>
								<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=branding' ) ); ?>">
									<div>
										<h4 class="eemts-adm-qtile-title">Branding &amp; Logos</h4>
										<p class="eemts-adm-qtile-sub">Upload your ministry color logo, navbar logo, and browser favicon.</p>
									</div>
									<span class="eemts-adm-arrow-circle"><?php self::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
								</a>
								<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=geography' ) ); ?>">
									<div>
										<h4 class="eemts-adm-qtile-title">4-Tier Geography</h4>
										<p class="eemts-adm-qtile-sub">Organize Continents, Regions, and World Nations with National Directors.</p>
									</div>
									<span class="eemts-adm-arrow-circle"><?php self::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
								</a>
								<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=users' ) ); ?>">
									<div>
										<h4 class="eemts-adm-qtile-title">Roles &amp; Multi-Role Access</h4>
										<p class="eemts-adm-qtile-sub">Grant multi-role access across nations, regions, continents, and programs.</p>
									</div>
									<span class="eemts-adm-arrow-circle"><?php self::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
								</a>
								<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=inventory' ) ); ?>">
									<div>
										<h4 class="eemts-adm-qtile-title">Program Stock &amp; Restocks</h4>
										<p class="eemts-adm-qtile-sub">Audit national book balances and process Hope for Kids restock requests.</p>
									</div>
									<span class="eemts-adm-arrow-circle"><?php self::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
								</a>
								<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=translation' ) ); ?>">
									<div>
										<h4 class="eemts-adm-qtile-title">LLM Translation &amp; Glossary</h4>
										<p class="eemts-adm-qtile-sub">Configure Gemini Free Tier / Ollama and protect EE ministry terms.</p>
									</div>
									<span class="eemts-adm-arrow-circle"><?php self::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
								</a>
								<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=analytics' ) ); ?>">
									<div>
										<h4 class="eemts-adm-qtile-title">System Analytics</h4>
										<p class="eemts-adm-qtile-sub">Track active leaders, geo-location access, device/OS/browser mix, and PWA installs.</p>
									</div>
									<span class="eemts-adm-arrow-circle"><?php self::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
								</a>
								<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=diagnostics' ) ); ?>">
									<div>
										<h4 class="eemts-adm-qtile-title">System Health</h4>
										<p class="eemts-adm-qtile-sub">Verify all 28 MySQL tables, Portal page, OpenSSL, and Fileinfo security.</p>
									</div>
									<span class="eemts-adm-arrow-circle"><?php self::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
								</a>
							</div>
						</div>

					<?php elseif ( 'analytics' === $active_tab ) :
						$sa_days    = isset( $_GET['sa_days'] ) ? (int) $_GET['sa_days'] : 30;
						$sa_country = isset( $_GET['sa_country'] ) ? sanitize_text_field( wp_unslash( $_GET['sa_country'] ) ) : '';
						$sa         = SystemLogger::get_analytics_report( $sa_days, $sa_country );
						$sa_days    = (int) $sa['days'];
						$pwa_pct    = (int) $sa['uniqueSessions'] > 0
							? (int) round( ( (int) $sa['pwaSessions'] / (int) $sa['uniqueSessions'] ) * 100 )
							: 0;
						$avg_actions_per_session = (int) $sa['uniqueSessions'] > 0
							? round( ( (int) $sa['totalEvents'] / (int) $sa['uniqueSessions'] ), 1 )
							: 0;
						$active_countries_cnt = count( array_filter( (array) $sa['byCountry'], static fn( $c ) => ( $c['geo_country'] ?? '' ) !== '' && ( $c['geo_country'] ?? '' ) !== 'Global / Unspecified' ) );

						$recent_filtered = (array) $sa['recentSessions'];
						if ( '' !== $sa_country ) {
							$recent_filtered = array_values( array_filter( $recent_filtered, static fn( $r ) => strcasecmp( (string) ( $r['geo_country'] ?? '' ), $sa_country ) === 0 ) );
						}

						$chart_payload = [
							'trendLabels' => array_map( static fn( $r ) => substr( (string) $r['day_date'], 5 ), (array) $sa['dailyTrend'] ),
							'trendEvents' => array_map( static fn( $r ) => (int) $r['events_cnt'], (array) $sa['dailyTrend'] ),
							'trendUsers'  => array_map( static fn( $r ) => (int) $r['users_cnt'], (array) $sa['dailyTrend'] ),
							'devLabels'   => array_map( static fn( $r ) => (string) $r['device_type'], (array) $sa['byDevice'] ),
							'devValues'   => array_map( static fn( $r ) => (int) $r['events_cnt'], (array) $sa['byDevice'] ),
							'geoLabels'   => array_map( static fn( $r ) => (string) $r['geo_country'], array_slice( (array) $sa['byCountry'], 0, 10 ) ),
							'geoEvents'   => array_map( static fn( $r ) => (int) $r['events_cnt'], array_slice( (array) $sa['byCountry'], 0, 10 ) ),
							'geoUsers'    => array_map( static fn( $r ) => (int) $r['users_cnt'], array_slice( (array) $sa['byCountry'], 0, 10 ) ),
							'featLabels'  => array_map( static fn( $r ) => (string) $r['event_target'], array_slice( (array) $sa['byTarget'], 0, 8 ) ),
							'featValues'  => array_map( static fn( $r ) => (int) $r['events_cnt'], array_slice( (array) $sa['byTarget'], 0, 8 ) ),
						];
					?>
						<div class="eemts-adm-page-head">
							<div>
								<h2 class="eemts-adm-page-title">System Analytics</h2>
								<p class="eemts-adm-page-desc">Self-hosted portal usage telemetry, multi-source geo-location by country, and device access breakdown.</p>
							</div>
							<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
								<div class="eemts-adm-seg-bar" role="group" aria-label="Analytics Timeframe">
									<?php foreach ( [ 1 => '24h', 7 => '7 Days', 30 => '30 Days', 90 => '90 Days' ] as $d_opt => $d_lbl ) :
										$d_url = admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&sa_days=' . $d_opt . ( '' !== $sa_country ? '&sa_country=' . rawurlencode( $sa_country ) : '' ) );
										$d_cls = ( $sa_days === $d_opt ) ? 'eemts-adm-seg-btn is-active' : 'eemts-adm-seg-btn';
									?>
										<a href="<?php echo esc_url( $d_url ); ?>" class="<?php echo esc_attr( $d_cls ); ?>"><?php echo esc_html( $d_lbl ); ?></a>
									<?php endforeach; ?>
								</div>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
									<input type="hidden" name="action" value="eemts_recompute_geo">
									<input type="hidden" name="sa_days" value="<?php echo esc_attr( (string) $sa_days ); ?>">
									<?php wp_nonce_field( 'eemts_recompute_geo_nonce' ); ?>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" title="Resolve any unmapped geo-location entries from browser timezones and leader profiles">
										<?php self::the_icon( 'globe', 'eemts-adm-icon-xs' ); ?>
										<span>Re-Resolve Geo</span>
									</button>
								</form>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
									<input type="hidden" name="action" value="eemts_export_analytics_csv">
									<input type="hidden" name="sa_days" value="<?php echo esc_attr( (string) $sa_days ); ?>">
									<?php wp_nonce_field( 'eemts_export_analytics_nonce' ); ?>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">
										<?php self::the_icon( 'download', 'eemts-adm-icon-xs' ); ?>
										<span>Export CSV</span>
									</button>
								</form>
							</div>
						</div>

						<?php if ( '' !== $sa_country ) : ?>
							<div class="eemts-adm-alert eemts-adm-alert-success" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
								<span>Filtering recent session stream by country: <strong><?php echo esc_html( $sa_country ); ?></strong></span>
								<a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&sa_days=' . $sa_days ) ); ?>" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Show All Countries</a>
							</div>
						<?php endif; ?>

						<!-- 4 EXECUTIVE ANALYTICS KPIs -->
						<div class="eemts-adm-grid-4" style="margin-bottom:20px;">
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'users', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-blue"><?php echo esc_html( $sa_days . 'd Window' ); ?></span></div>
								<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $sa['uniqueUsers'] ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Active Leaders</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'globe', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-ok">Geo Active</span></div>
								<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( $active_countries_cnt ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Countries Reached</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'mouse-pointer-click', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-neutral eemts-adm-num"><?php echo esc_html( $avg_actions_per_session . ' / session' ); ?></span></div>
								<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $sa['totalEvents'] ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Portal Views &amp; Actions</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'smartphone', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-blue eemts-adm-num"><?php echo esc_html( $pwa_pct . '% Share' ); ?></span></div>
								<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $sa['pwaSessions'] ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Installed App (PWA) Sessions</div>
							</div>
						</div>

						<!-- ROW 1: PORTAL ACTIVITY TRAJECTORY (67%) + DEVICE ACCESS RING (33%) -->
						<div class="eemts-adm-grid-70-30" style="margin-bottom:20px;">
							<div class="eemts-adm-card" style="margin-bottom:0;">
								<div class="eemts-adm-card-head">
									<div>
										<h3 class="eemts-adm-card-title">Portal Activity &amp; Leader Trajectory</h3>
										<p class="eemts-adm-card-sub">Daily portal views &amp; actions compared with active authenticated leaders</p>
									</div>
									<div style="display:flex;align-items:center;gap:12px;font-size:12px;color:var(--ee-muted);">
										<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:9px;height:9px;border-radius:50%;background:#003595;display:inline-block;"></span>Views &amp; Actions</span>
										<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:9px;height:9px;border-radius:50%;background:#81a7a1;display:inline-block;"></span>Active Leaders</span>
									</div>
								</div>
								<div class="eemts-adm-chart-box" style="height:250px;">
									<canvas id="eemtsAdminTrajectoryChart"></canvas>
								</div>
							</div>

							<div class="eemts-adm-card" style="margin-bottom:0;display:flex;flex-direction:column;justify-content:space-between;">
								<div class="eemts-adm-card-head" style="margin-bottom:8px;">
									<div>
										<h3 class="eemts-adm-card-title">Device Access Mix</h3>
										<p class="eemts-adm-card-sub">Hardware form factors across sessions</p>
									</div>
								</div>
								<div class="eemts-adm-donut-wrap">
									<canvas id="eemtsAdminDeviceChart"></canvas>
									<div class="eemts-adm-donut-center">
										<div class="eemts-adm-donut-val eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $sa['totalEvents'] ) ); ?></div>
										<div class="eemts-adm-donut-lbl">Total Hits</div>
									</div>
								</div>
								<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--ee-border);">
									<?php if ( empty( $sa['byDevice'] ) ) : ?>
										<div class="eemts-adm-muted" style="font-size:12.5px;text-align:center;">Awaiting first portal session</div>
									<?php else :
										$dev_colors = [ 'Desktop' => '#003595', 'Mobile' => '#4f87a9', 'Tablet' => '#81a7a1' ];
										$tot_d = max( 1, (int) $sa['totalEvents'] );
										foreach ( $sa['byDevice'] as $drow ) :
											$dt_nm = (string) $drow['device_type'];
											$dt_c  = (int) $drow['events_cnt'];
											$dt_p  = (int) round( ( $dt_c / $tot_d ) * 100 );
											$dot_c = $dev_colors[ $dt_nm ] ?? '#7b858b';
									?>
										<div class="eemts-adm-kv-line">
											<span style="display:inline-flex;align-items:center;gap:7px;"><span style="width:8px;height:8px;border-radius:50%;background:<?php echo esc_attr( $dot_c ); ?>;"></span><strong><?php echo esc_html( $dt_nm ); ?></strong></span>
											<span class="eemts-adm-num"><?php echo esc_html( $dt_p . '% (' . number_format_i18n( $dt_c ) . ')' ); ?></span>
										</div>
									<?php endforeach; endif; ?>
								</div>
							</div>
						</div>

						<!-- ROW 2: GEO-LOCATION DISTRIBUTION CHART + COUNTRY & TIMEZONE BREAKDOWN -->
						<div class="eemts-adm-grid-2" style="margin-bottom:20px;">
							<div class="eemts-adm-card" style="margin-bottom:0;">
								<div class="eemts-adm-card-head">
									<div>
										<h3 class="eemts-adm-card-title">Geo-Location Access by Country</h3>
										<p class="eemts-adm-card-sub">Resolved via CDN edge headers, client IANA timezone &amp; leader nation (zero IP storage)</p>
									</div>
								</div>
								<div class="eemts-adm-chart-box" style="height:240px;margin-bottom:14px;">
									<canvas id="eemtsAdminGeoChart"></canvas>
								</div>
								<?php if ( ! empty( $sa['byCountry'] ) ) : ?>
									<div style="border-top:1px solid var(--ee-border);padding-top:10px;">
										<?php foreach ( array_slice( $sa['byCountry'], 0, 8 ) as $crow ) :
											$c_name = (string) $crow['geo_country'];
											$c_fl   = WorldNations::get_flag( $c_name );
											$c_url  = admin_url( 'admin.php?page=eemts-dashboard&tab=analytics&sa_days=' . $sa_days . '&sa_country=' . rawurlencode( $c_name ) );
										?>
											<div class="eemts-adm-kv-line">
												<a href="<?php echo esc_url( $c_url ); ?>" style="text-decoration:none;color:inherit;">
													<strong><?php echo esc_html( ( $c_fl ? $c_fl . ' ' : '' ) . $c_name ); ?></strong>
													<?php if ( ! empty( $crow['geo_region'] ) ) : ?> <span class="eemts-adm-muted">&middot; <?php echo esc_html( (string) $crow['geo_region'] ); ?></span><?php endif; ?>
												</a>
												<span class="eemts-adm-num"><strong><?php echo esc_html( number_format_i18n( (int) $crow['users_cnt'] ) ); ?></strong> leader(s) &middot; <?php echo esc_html( number_format_i18n( (int) $crow['events_cnt'] ) ); ?> views</span>
											</div>
										<?php endforeach; ?>
									</div>
								<?php endif; ?>
								<?php if ( ! empty( $sa['byTimezone'] ) ) : ?>
									<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--ee-border);">
										<div class="eemts-adm-label" style="margin-bottom:6px;">Active Timezone Hubs</div>
										<div style="display:flex;flex-wrap:wrap;gap:6px;">
											<?php foreach ( $sa['byTimezone'] as $tz_row ) : ?>
												<span class="eemts-adm-pill eemts-adm-pill-neutral eemts-adm-num"><?php echo esc_html( $tz_row['geo_timezone'] . ' (' . $tz_row['events_cnt'] . ')' ); ?></span>
											<?php endforeach; ?>
										</div>
									</div>
								<?php endif; ?>
							</div>

							<!-- TOP FEATURES CHART + OS / BROWSER / PWA ACCESS -->
							<div class="eemts-adm-card" style="margin-bottom:0;">
								<div class="eemts-adm-card-head">
									<div>
										<h3 class="eemts-adm-card-title">Top Portal Views &amp; Platform Stack</h3>
										<p class="eemts-adm-card-sub">Most visited screens, operating systems, browsers &amp; PWA adoption</p>
									</div>
								</div>
								<div class="eemts-adm-chart-box" style="height:240px;margin-bottom:14px;">
									<canvas id="eemtsAdminFeaturesChart"></canvas>
								</div>
								<div class="eemts-adm-grid-2" style="padding-top:12px;border-top:1px solid var(--ee-border);">
									<div>
										<div class="eemts-adm-label" style="margin-bottom:6px;">Operating Systems</div>
										<?php if ( empty( $sa['byOs'] ) ) : ?>
											<div class="eemts-adm-muted" style="font-size:12px;">No OS data yet</div>
										<?php else : foreach ( $sa['byOs'] as $os_r ) : ?>
											<div class="eemts-adm-kv-line"><span><?php echo esc_html( (string) $os_r['os_name'] ); ?></span><strong class="eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $os_r['events_cnt'] ) ); ?></strong></div>
										<?php endforeach; endif; ?>
									</div>
									<div>
										<div class="eemts-adm-label" style="margin-bottom:6px;">Browsers &amp; App Mode</div>
										<?php if ( empty( $sa['byBrowser'] ) && empty( $sa['byAccessMode'] ) ) : ?>
											<div class="eemts-adm-muted" style="font-size:12px;">No browser data yet</div>
										<?php else : ?>
											<?php foreach ( $sa['byBrowser'] as $br_r ) : ?>
												<div class="eemts-adm-kv-line"><span><?php echo esc_html( (string) $br_r['browser_name'] ); ?></span><strong class="eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $br_r['events_cnt'] ) ); ?></strong></div>
											<?php endforeach; ?>
											<?php foreach ( $sa['byAccessMode'] as $am_r ) : ?>
												<div class="eemts-adm-kv-line"><span><?php echo esc_html( (string) $am_r['access_mode'] ); ?></span><strong class="eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $am_r['events_cnt'] ) ); ?></strong></div>
											<?php endforeach; ?>
										<?php endif; ?>
									</div>
								</div>
							</div>
						</div>

						<!-- ROW 3: ROLE ENGAGEMENT & RECENT ACCESS STREAM -->
						<div class="eemts-adm-grid-2" style="margin-bottom:20px;">
							<div class="eemts-adm-card" style="margin-bottom:0;">
								<div class="eemts-adm-card-head">
									<div>
										<h3 class="eemts-adm-card-title">Engagement by Leadership Role</h3>
										<p class="eemts-adm-card-sub">Active leaders and interaction volume per role</p>
									</div>
								</div>
								<?php if ( empty( $sa['byRole'] ) ) : ?>
									<div class="eemts-adm-empty">No role telemetry recorded yet.</div>
								<?php else : ?>
									<div class="eemts-adm-table-wrap">
										<table class="eemts-adm-table">
											<thead><tr><th>Role</th><th>Leaders</th><th>Views &amp; Actions</th></tr></thead>
											<tbody>
												<?php foreach ( $sa['byRole'] as $rl_r ) : ?>
													<tr>
														<td><strong><?php echo esc_html( (string) $rl_r['user_role'] ); ?></strong></td>
														<td class="eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $rl_r['users_cnt'] ) ); ?></td>
														<td class="eemts-adm-num"><strong><?php echo esc_html( number_format_i18n( (int) $rl_r['events_cnt'] ) ); ?></strong></td>
													</tr>
												<?php endforeach; ?>
											</tbody>
										</table>
									</div>
								<?php endif; ?>
								<?php if ( ! empty( $sa['byLocale'] ) ) : ?>
									<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--ee-border);display:flex;flex-wrap:wrap;gap:6px;">
										<?php foreach ( $sa['byLocale'] as $lc_r ) : ?>
											<span class="eemts-adm-pill eemts-adm-pill-blue eemts-adm-num"><?php echo esc_html( strtoupper( (string) $lc_r['locale_code'] ) . ': ' . $lc_r['events_cnt'] ); ?></span>
										<?php endforeach; ?>
									</div>
								<?php endif; ?>
							</div>

							<div class="eemts-adm-card" style="margin-bottom:0;">
								<div class="eemts-adm-card-head">
									<div>
										<h3 class="eemts-adm-card-title">Recent Access &amp; Device Stream</h3>
										<p class="eemts-adm-card-sub">Latest authenticated portal sessions</p>
									</div>
								</div>
								<?php if ( empty( $recent_filtered ) ) : ?>
									<div class="eemts-adm-empty">No recent sessions match this filter yet.</div>
								<?php else : ?>
									<div style="overflow-x:auto;">
										<table class="eemts-adm-table">
											<thead><tr><th>Time</th><th>Leader</th><th>View</th><th>Location</th><th>Device</th></tr></thead>
											<tbody>
												<?php foreach ( array_slice( $recent_filtered, 0, 10 ) as $rs_r ) :
													$loc_str = trim( ( $rs_r['geo_city'] ? $rs_r['geo_city'] . ', ' : '' ) . $rs_r['geo_country'] );
												?>
													<tr>
														<td class="eemts-adm-num" style="white-space:nowrap;font-size:12px;"><?php echo esc_html( substr( (string) $rs_r['event_at'], 5, 11 ) ); ?></td>
														<td><strong style="font-size:12.5px;"><?php echo esc_html( (string) $rs_r['user_email'] ); ?></strong><div class="eemts-adm-muted" style="font-size:11px;"><?php echo esc_html( (string) $rs_r['user_role'] ); ?></div></td>
														<td style="font-size:12.5px;"><?php echo esc_html( (string) $rs_r['event_target'] ); ?></td>
														<td style="font-size:12.5px;"><?php echo esc_html( $loc_str ); ?></td>
														<td><span class="eemts-adm-pill <?php echo 'Installed PWA' === $rs_r['access_mode'] ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-neutral'; ?>"><?php echo esc_html( (string) $rs_r['device_type'] ); ?></span></td>
													</tr>
												<?php endforeach; ?>
											</tbody>
										</table>
									</div>
								<?php endif; ?>
							</div>
						</div>


						<!-- ROW 4: OUTBOUND HMAC-SHA256 WEBHOOKS & READ-ONLY BI CONNECTOR -->
						<div class="eemts-adm-card">
							<div class="eemts-adm-card-head" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
								<div>
									<h3 class="eemts-adm-card-title">Enterprise BI Connector &amp; Outbound HMAC-SHA256 Webhooks</h3>
									<p class="eemts-adm-card-sub">Connect Power BI, Looker Studio, or external data warehouses via read-only REST JSON and signed webhook streams.</p>
								</div>
								<span class="eemts-adm-pill eemts-adm-pill-blue">REST v6.5.0</span>
							</div>
							<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
								<input type="hidden" name="action" value="eemts_save_bi_webhooks">
								<?php wp_nonce_field( 'eemts_save_bi_webhooks_nonce' ); ?>
								<div class="eemts-adm-grid-2" style="gap:14px;margin-bottom:14px;">
									<div>
										<label for="eemts-adm-f-webhook_url" class="eemts-adm-label">Outbound Webhook Endpoint URL (Optional)</label>
										<input id="eemts-adm-f-webhook_url" type="url" name="webhook_url" class="eemts-adm-input" value="<?php echo esc_attr( (string) get_option( 'eemts_outbound_webhook_url', '' ) ); ?>" placeholder="https://hooks.your-warehouse.org/eemts">
									</div>
									<div>
										<label for="eemts-adm-f-webhook_secret" class="eemts-adm-label">Webhook HMAC-SHA256 Signing Secret</label>
										<input id="eemts-adm-f-webhook_secret" type="password" name="webhook_secret" class="eemts-adm-input" value="" autocomplete="new-password" placeholder="<?php echo esc_attr( self::secret_placeholder( Crypto::get_secret_option( 'eemts_outbound_webhook_secret', 'EEMTS_WEBHOOK_SECRET' ), 'Enter a signing secret (encrypted at rest)' ) ); ?>">
										<label style="display:block;margin-top:6px;font-size:12.5px;"><input type="checkbox" name="webhook_secret_clear" value="1"> Clear saved value</label>
									</div>
								</div>
								<div class="eemts-adm-grid-2" style="gap:14px;margin-bottom:14px;">
									<div>
										<label for="eemts-adm-f-bi-endpoint" class="eemts-adm-label">Read-Only BI Connector Endpoint</label>
										<input type="text" id="eemts-adm-f-bi-endpoint" class="eemts-adm-input" readonly value="<?php echo esc_attr( rest_url( 'eemts/v1/bi/summary' ) ); ?>">
									</div>
									<div>
										<label for="eemts-adm-f-bi_api_key" class="eemts-adm-label">BI Connector API Key (<code>X-EEMTS-BI-Key</code> Header)</label>
										<?php $bi_key_saved = Crypto::get_secret_option( 'eemts_bi_connector_key', 'EEMTS_BI_API_KEY' ); ?>
										<input id="eemts-adm-f-bi_api_key" type="text" name="bi_api_key" class="eemts-adm-input" autocomplete="off" value="<?php echo '' === $bi_key_saved ? esc_attr( wp_generate_password( 32, false ) ) : ''; ?>" placeholder="<?php echo esc_attr( self::secret_placeholder( $bi_key_saved, 'Enter or generate a key' ) ); ?>">
										<?php if ( '' !== $bi_key_saved ) : ?><div class="eemts-adm-help" style="font-size:12px;margin-top:4px;">The saved key is not shown again. To replace it, enter a new key and update your BI tool.</div><?php endif; ?>
										<label style="display:block;margin-top:6px;font-size:12.5px;"><input type="checkbox" name="bi_api_key_clear" value="1"> Clear saved value</label>
									</div>
								</div>
								<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Save BI &amp; Webhook Settings</button>
							</form>
						</div>

						<script>
						window.EEMTS_ADMIN_ANALYTICS = <?php echo wp_json_encode( $chart_payload ); ?>;
						</script>

					<?php elseif ( 'branding' === $active_tab ) :
						$b_title   = (string) get_option( 'eemts_brand_portal_title', 'EE Ministry Tracking System' );
						$b_org     = (string) get_option( 'eemts_brand_org_name', 'Evangelism Explosion International' );
						$b_color   = (string) get_option( 'eemts_brand_logo_color', '' );
						$b_white   = (string) get_option( 'eemts_brand_logo_white', '' );
						$b_favicon  = (string) get_option( 'eemts_brand_favicon', '' );
						$b_app_icon = (string) get_option( 'eemts_brand_app_icon', '' );
					?>
						<div class="eemts-adm-page-head">
							<div>
								<h2 class="eemts-adm-page-title">Branding &amp; Logos</h2>
								<p class="eemts-adm-page-desc">Customize your organization identity across the Login Screen, Executive Portal, Welcome &amp; System emails, and browser tab icon.</p>
							</div>
						</div>

						<div class="eemts-adm-card">
							<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
								<input type="hidden" name="action" value="eemts_save_branding">
								<?php wp_nonce_field( 'eemts_save_branding_nonce' ); ?>

								<div class="eemts-adm-grid-2" style="margin-bottom:18px;">
									<div class="eemts-adm-field">
										<label class="eemts-adm-label" for="b_portal_title">Portal Name</label>
										<input type="text" id="b_portal_title" name="brand_portal_title" class="eemts-adm-input" value="<?php echo esc_attr( $b_title ); ?>" required>
									</div>
									<div class="eemts-adm-field">
										<label class="eemts-adm-label" for="b_org_name">Organization Name</label>
										<input type="text" id="b_org_name" name="brand_org_name" class="eemts-adm-input" value="<?php echo esc_attr( $b_org ); ?>" required>
									</div>
								</div>

								<?php
								$bundled_logo_light = is_readable( EEMTS_PLUGIN_DIR . 'assets/icons/ee-logo-light.png' ) ? EEMTS_PLUGIN_URL . 'assets/icons/ee-logo-light.png?ver=' . rawurlencode( EEMTS_VERSION ) : '';
								$bundled_logo_dark  = is_readable( EEMTS_PLUGIN_DIR . 'assets/icons/ee-logo-dark.png' ) ? EEMTS_PLUGIN_URL . 'assets/icons/ee-logo-dark.png?ver=' . rawurlencode( EEMTS_VERSION ) : '';
								$bundled_favicon    = is_readable( EEMTS_PLUGIN_DIR . 'assets/icons/ee-badge.png' ) ? EEMTS_PLUGIN_URL . 'assets/icons/ee-badge.png?ver=' . rawurlencode( EEMTS_VERSION ) : '';
								$bundled_app_icon   = is_readable( EEMTS_PLUGIN_DIR . 'assets/icons/eemts-icon-192.png' ) ? EEMTS_PLUGIN_URL . 'assets/icons/eemts-icon-192.png?ver=' . rawurlencode( EEMTS_VERSION ) : '';
								?>
								<div class="eemts-adm-field">
									<label class="eemts-adm-label" for="b_logo_color">Ministry Logo (Color / Blue &mdash; Login Screen, Portal Header &amp; System Emails)</label>
									<div class="eemts-adm-input-row">
										<input type="url" id="b_logo_color" name="brand_logo_color" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( $b_color ); ?>" placeholder="Leave blank to use bundled assets/icons/ee-logo-light.png">
										<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-media-pick" data-target="b_logo_color" data-preview="prev_logo_color">Upload / Select Logo</button>
									</div>
									<p class="eemts-adm-help">Bundled default: <code>assets/icons/ee-logo-light.png</code>. Leave blank to load directly from the plugin folder.</p>
									<div id="prev_logo_color" class="eemts-adm-preview-box">
										<?php if ( $b_color || $bundled_logo_light ) : ?><img src="<?php echo esc_url( $b_color ?: $bundled_logo_light ); ?>" alt="Color Logo"><?php endif; ?>
									</div>
								</div>

								<div class="eemts-adm-field">
									<label class="eemts-adm-label" for="b_logo_white">Alternate White / Light Logo (Dark Mode &amp; Dark Email Surfaces)</label>
									<div class="eemts-adm-input-row">
										<input type="url" id="b_logo_white" name="brand_logo_white" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( $b_white ); ?>" placeholder="Leave blank to use bundled assets/icons/ee-logo-dark.png">
										<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-media-pick" data-target="b_logo_white" data-preview="prev_logo_white">Upload / Select Logo</button>
									</div>
									<p class="eemts-adm-help">Bundled default: <code>assets/icons/ee-logo-dark.png</code>.</p>
									<div id="prev_logo_white" class="eemts-adm-preview-box is-dark">
										<?php if ( $b_white || $bundled_logo_dark ) : ?><img src="<?php echo esc_url( $b_white ?: $bundled_logo_dark ); ?>" alt="White Logo"><?php endif; ?>
									</div>
								</div>

								<div class="eemts-adm-field">
									<label class="eemts-adm-label" for="b_favicon">Browser Favicon &amp; WP Admin Sidebar Menu Icon (32&times;32 or 64&times;64 PNG/SVG/ICO)</label>
									<div class="eemts-adm-input-row">
										<input type="url" id="b_favicon" name="brand_favicon" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( $b_favicon ); ?>" placeholder="Leave blank to use bundled assets/icons/ee-badge.png">
										<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-media-pick" data-target="b_favicon" data-preview="prev_favicon">Upload / Select Favicon</button>
									</div>
									<p class="eemts-adm-help">Bundled default: <code>assets/icons/ee-badge.png</code>.</p>
									<div id="prev_favicon" class="eemts-adm-preview-box">
										<?php if ( $b_favicon || $bundled_favicon ) : ?><img src="<?php echo esc_url( $b_favicon ?: $bundled_favicon ); ?>" style="height:32px;width:32px;" alt="Favicon"><?php endif; ?>
									</div>
								</div>

								<div class="eemts-adm-field">
									<label class="eemts-adm-label" for="b_app_icon">Mobile &amp; Desktop App Icon (512&times;512 PNG &mdash; Android, iOS Home Screen &amp; Desktop PWA)</label>
									<div class="eemts-adm-input-row">
										<input type="url" id="b_app_icon" name="brand_app_icon" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( $b_app_icon ); ?>" placeholder="Leave blank to use bundled assets/icons/eemts-icon-192.png &amp; 512.png">
										<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-media-pick" data-target="b_app_icon" data-preview="prev_app_icon">Upload / Select App Icon</button>
									</div>
									<p class="eemts-adm-help">Bundled defaults: <code>assets/icons/eemts-icon-192.png</code> &amp; <code>assets/icons/eemts-icon-512.png</code>. Leave blank to load directly from the plugin folder.</p>
									<div id="prev_app_icon" class="eemts-adm-preview-box">
										<?php if ( $b_app_icon || $bundled_app_icon ) : ?><img src="<?php echo esc_url( $b_app_icon ?: $bundled_app_icon ); ?>" style="height:56px;width:56px;border-radius:12px;" alt="App Icon"><?php endif; ?>
									</div>
								</div>

								<?php
								$gw_client_id = trim( (string) get_option( 'eemts_google_workspace_client_id', '' ) );
								$gw_enabled   = '' !== $gw_client_id && SessionManager::is_valid_google_client_id( $gw_client_id );
								$gw_origin    = ReactScreens::url_origin( \EEMTS\Pwa\PwaHandler::get_portal_url() );
								?>
								<div class="eemts-adm-field" style="margin-top:18px;padding-top:18px;border-top:1px solid #e4e8ec;">
									<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
										<label class="eemts-adm-label" for="b_gw_client_id" style="margin-bottom:0;">Google Workspace (@eeworks.org) OAuth 2.0 Client ID (Optional Direct Sign-In)</label>
										<span class="eemts-adm-badge <?php echo $gw_enabled ? 'eemts-adm-badge-ok' : 'eemts-adm-badge-muted'; ?>">
											<?php echo $gw_enabled ? 'Enabled (@eeworks.org)' : 'Not Configured'; ?>
										</span>
									</div>
									<input type="text" id="b_gw_client_id" name="google_workspace_client_id" class="eemts-adm-input" value="<?php echo esc_attr( $gw_client_id ); ?>" placeholder="1234567890-abc.apps.googleusercontent.com" pattern="[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com" title="Must end with .apps.googleusercontent.com (leave blank to disable)">
									<p class="eemts-adm-help">Enables direct <strong>Continue with Google Workspace</strong> sign-in exclusively for verified <code>@eeworks.org</code> accounts alongside 4-digit PIN and Fingerprint login. In Google Cloud Console &rarr; APIs &amp; Services &rarr; Credentials &rarr; OAuth 2.0 Web Client ID, authorize JavaScript origin: <code><?php echo esc_html( $gw_origin ); ?></code>.</p>
								</div>

								<div style="margin-top:22px;">
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">Save Branding &amp; Logos</button>
								</div>
							</form>
						</div>

					<?php elseif ( 'programs' === $active_tab ) :
						$edit_prog_id = isset( $_GET['edit_program'] ) ? (int) $_GET['edit_program'] : 0;
						$edit_prog    = $edit_prog_id > 0 ? $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}eemts_programs WHERE id = %d", $edit_prog_id ) ) : null;
						$ep_data      = $edit_prog ? ( json_decode( (string) $edit_prog->data_collection_config, true ) ?: [] ) : [];
						$ep_story     = $edit_prog ? ( json_decode( (string) $edit_prog->story_collection_config, true ) ?: [] ) : [];
					?>
						<div class="eemts-adm-page-head">
							<div>
								<h2 class="eemts-adm-page-title">Programs &amp; Materials</h2>
								<p class="eemts-adm-page-desc">Configure Evangelism Explosion training programs, custom material names, per-trainee ratios, and story requirements.</p>
							</div>
						</div>

						<div class="eemts-adm-card">
							<div class="eemts-adm-card-head">
								<div>
									<h3 class="eemts-adm-card-title"><?php echo $edit_prog ? 'Edit Program: ' . esc_html( (string) $edit_prog->name ) : 'Add or Update Training Program'; ?></h3>
									<p class="eemts-adm-card-sub">Matching an existing Code Prefix updates that program automatically.</p>
								</div>
								<?php if ( $edit_prog ) : ?>
									<a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=programs' ) ); ?>" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Cancel Edit</a>
								<?php endif; ?>
							</div>

							<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
								<input type="hidden" name="action" value="eemts_save_program">
								<input type="hidden" name="edit_program_id" value="<?php echo $edit_prog ? (int) $edit_prog->id : 0; ?>">
								<?php wp_nonce_field( 'eemts_save_program_nonce' ); ?>

								<div class="eemts-adm-grid-3" style="margin-bottom:16px;">
									<div class="eemts-adm-field">
										<label class="eemts-adm-label" for="prog_name">Program Name *</label>
										<input type="text" id="prog_name" name="name" class="eemts-adm-input" placeholder="e.g. Hope for Kids, Classic EE, XEE®" value="<?php echo esc_attr( $edit_prog ? (string) $edit_prog->name : '' ); ?>" required>
									</div>
									<div class="eemts-adm-field">
										<label class="eemts-adm-label" for="prog_prefix">Code Prefix *</label>
										<input type="text" id="prog_prefix" name="code_prefix" class="eemts-adm-input" placeholder="HFK" maxlength="12" value="<?php echo esc_attr( $edit_prog ? (string) $edit_prog->code_prefix : '' ); ?>" required>
									</div>
									<div class="eemts-adm-field">
										<label class="eemts-adm-label" for="prog_cat">Target Audience *</label>
										<select id="prog_cat" name="category" class="eemts-adm-select">
											<?php foreach ( ProgramRegistry::CATEGORIES as $ck => $cinfo ) : ?>
												<option value="<?php echo esc_attr( $ck ); ?>" <?php selected( $edit_prog ? (string) $edit_prog->category : 'adult', $ck ); ?>><?php echo esc_html( $cinfo['label'] ); ?></option>
											<?php endforeach; ?>
										</select>
									</div>
								</div>

								<div class="eemts-adm-field">
									<label class="eemts-adm-label" for="prog_logo">Program Logo</label>
									<div class="eemts-adm-input-row">
										<input type="url" id="prog_logo" name="logo_url" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( $edit_prog ? (string) $edit_prog->logo_url : '' ); ?>" placeholder="https://...">
										<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-media-pick" data-target="prog_logo" data-preview="prev_prog_logo">Upload / Select Logo</button>
									</div>
									<div id="prev_prog_logo" class="eemts-adm-preview-box">
										<?php if ( $edit_prog && ! empty( $edit_prog->logo_url ) ) : ?><img src="<?php echo esc_url( (string) $edit_prog->logo_url ); ?>" alt="Program Logo"><?php endif; ?>
									</div>
								</div>

								<div class="eemts-adm-field">
									<label class="eemts-adm-label" for="prog_desc">Short Description</label>
									<textarea id="prog_desc" name="description" rows="2" class="eemts-adm-textarea"><?php echo esc_textarea( $edit_prog ? (string) $edit_prog->description : '' ); ?></textarea>
								</div>

								<div class="eemts-adm-grid-2" style="margin-bottom:16px;">
									<div class="eemts-adm-field">
										<label for="eemts-adm-f-primary_material_name" class="eemts-adm-label">Primary Material Name &amp; Qty / Trainee</label>
										<div class="eemts-adm-input-row">
											<input id="eemts-adm-f-primary_material_name" type="text" name="primary_material_name" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( (string) ( $ep_data['primary_material_name'] ?? "Teacher's Book (TB)" ) ); ?>" required>
											<input type="number" step="0.1" min="0" name="primary_per_trainee" aria-label="Primary material quantity per trainee" class="eemts-adm-input" style="width:90px;" value="<?php echo esc_attr( (string) ( $ep_data['primary_per_trainee'] ?? 1 ) ); ?>">
										</div>
									</div>
									<div class="eemts-adm-field">
										<label for="ep_sec_mat" class="eemts-adm-label">Secondary Material Name &amp; Qty / Trainee</label>
										<div class="eemts-adm-input-row">
											<input type="text" id="ep_sec_mat" name="secondary_material_name" class="eemts-adm-input" style="flex:1;" value="<?php echo esc_attr( (string) ( $ep_data['secondary_material_name'] ?? 'Activity Book (AB)' ) ); ?>">
											<input type="number" step="0.1" min="0" id="ep_sec_ratio" name="secondary_per_trainee" aria-label="Secondary material quantity per trainee" class="eemts-adm-input" style="width:90px;" value="<?php echo esc_attr( (string) ( $ep_data['secondary_per_trainee'] ?? 1 ) ); ?>">
										</div>
									</div>
									<div class="eemts-adm-field" style="grid-column:1 / -1;">
										<label style="display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer;">
											<input type="checkbox" id="ep_single_book" name="single_book_only" value="1" <?php checked( ! empty( $ep_data['single_book_only'] ) || ( isset( $ep_data['secondary_per_trainee'] ) && (float) $ep_data['secondary_per_trainee'] <= 0.0 ) ); ?>>
											<span><strong>Single-Book Program</strong> (uses only one book—e.g. <em>Share Your Faith</em>—instead of separate teacher &amp; student books)</span>
										</label>
										<script>
										(function(){
											var cb = document.getElementById('ep_single_book');
											var sec = document.getElementById('ep_sec_mat');
											var secR = document.getElementById('ep_sec_ratio');
											function syncSB(){
												if (!cb || !sec) return;
												sec.disabled = cb.checked;
												if (secR) secR.disabled = cb.checked;
												if (cb.checked) { sec.value = ''; if (secR) secR.value = '0'; }
											}
										if (cb) { cb.addEventListener('change', syncSB); syncSB(); }
										})();
										</script>
									</div>
								</div>

								<div class="eemts-adm-grid-2" style="margin-bottom:16px;">
									<div class="eemts-adm-field">
										<label class="eemts-adm-label" id="eemts-adm-story-rules-lbl">Story Rules</label>
										<div class="eemts-adm-input-row" role="group" aria-labelledby="eemts-adm-story-rules-lbl">
											<label style="font-size:13px;"><input type="checkbox" name="require_media" value="1" <?php checked( ! isset( $ep_story['require_media'] ) || ! empty( $ep_story['require_media'] ) ); ?>> Require Photo/Media</label>
											<span style="margin-left:10px;font-size:13px;">Min Words:</span>
											<input type="number" name="min_words" aria-label="Minimum words per story" value="<?php echo esc_attr( (string) ( $ep_story['min_words'] ?? 30 ) ); ?>" min="0" class="eemts-adm-input" style="width:84px;">
										</div>
									</div>

								</div>

								<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary"><?php echo $edit_prog ? 'Update Program' : 'Save Training Program'; ?></button>
							</form>
						</div>

						<div class="eemts-adm-card">
							<div class="eemts-adm-card-head">
								<div>
									<h3 class="eemts-adm-card-title">Configured Programs (<?php echo esc_html( (string) count( (array) $programs ) ); ?>)</h3>
								</div>
							</div>
							<div class="eemts-adm-table-wrap">
								<table class="eemts-adm-table">
									<thead>
										<tr>
											<th>Prefix</th>
											<th>Program Name</th>
											<th>Category</th>
											<th>Primary Material</th>
											<th>Secondary Material</th>
											<th>Status</th>
											<th>Actions</th>
										</tr>
									</thead>
									<tbody>
										<?php foreach ( (array) $programs as $p ) :
											$d_cfg = json_decode( (string) $p->data_collection_config, true ) ?: [];
										?>
											<tr>
												<td><span class="eemts-adm-pill eemts-adm-pill-blue"><?php echo esc_html( (string) $p->code_prefix ); ?></span></td>
												<td><strong><?php echo esc_html( (string) $p->name ); ?></strong></td>
												<td><?php echo esc_html( ucfirst( (string) $p->category ) ); ?></td>
												<td><?php echo esc_html( (string) ( $d_cfg['primary_material_name'] ?? "Teacher's Book" ) ); ?> <small style="color:#7b858b;">(<?php echo esc_html( (string) ( $d_cfg['primary_per_trainee'] ?? 1 ) ); ?>x)</small></td>
												<td><?php if ( ! empty( $d_cfg['single_book_only'] ) || ( isset( $d_cfg['secondary_per_trainee'] ) && (float) $d_cfg['secondary_per_trainee'] <= 0.0 ) ) : ?><span class="eemts-adm-pill eemts-adm-pill-neutral">Single-Book</span><?php else : ?><?php echo esc_html( (string) ( $d_cfg['secondary_material_name'] ?? 'Activity Book' ) ); ?> <small style="color:#7b858b;">(<?php echo esc_html( (string) ( $d_cfg['secondary_per_trainee'] ?? 1 ) ); ?>x)</small><?php endif; ?></td>
												<td><span class="eemts-adm-pill <?php echo $p->is_active ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-neutral'; ?>"><?php echo $p->is_active ? 'Active' : 'Inactive'; ?></span></td>
												<td style="white-space:nowrap;">
													<a class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=programs&edit_program=' . (int) $p->id ) ); ?>">Edit</a>
													<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline;margin:0;">
														<input type="hidden" name="action" value="eemts_toggle_entity">
														<input type="hidden" name="entity" value="program">
														<input type="hidden" name="id" value="<?php echo esc_attr( (string) $p->id ); ?>">
														<input type="hidden" name="active" value="<?php echo $p->is_active ? '0' : '1'; ?>">
														<?php wp_nonce_field( 'eemts_toggle_entity_nonce' ); ?>
														<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm"><?php echo $p->is_active ? 'Deactivate' : 'Activate'; ?></button>
													</form>
												</td>
											</tr>
										<?php endforeach; ?>
									</tbody>
								</table>
							</div>
						</div>

					<?php elseif ( 'geography' === $active_tab ) :
						$edit_nat_id = isset( $_GET['edit_nation'] ) ? (int) $_GET['edit_nation'] : 0;
						$edit_nat    = $edit_nat_id > 0 ? $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}eemts_nations WHERE id = %d", $edit_nat_id ) ) : null;
					?>
						<div class="eemts-adm-page-head">
							<div>
								<h2 class="eemts-adm-page-title">4-Tier Geography</h2>
								<p class="eemts-adm-page-desc">Manage Global &rarr; Continent &rarr; Region &rarr; Nation hierarchy with world flags and National Director contacts.</p>
							</div>
						</div>

						<div class="eemts-adm-grid-3" style="margin-bottom:20px;">
							<!-- Tier 2: Continent -->
							<div class="eemts-adm-card" style="margin-bottom:0;">
								<h3 class="eemts-adm-card-title" style="margin-bottom:14px;">Add Continent (Tier 2)</h3>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
									<input type="hidden" name="action" value="eemts_save_continent">
									<?php wp_nonce_field( 'eemts_save_continent_nonce' ); ?>
									<div class="eemts-adm-field">
										<label for="eemts-adm-f-name" class="eemts-adm-label">Continent Name *</label>
										<input id="eemts-adm-f-name" type="text" name="name" class="eemts-adm-input" placeholder="e.g. Middle East" required>
									</div>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Save Continent</button>
								</form>
							</div>

							<!-- Tier 3: Region -->
							<div class="eemts-adm-card" style="margin-bottom:0;">
								<h3 class="eemts-adm-card-title" style="margin-bottom:14px;">Add Region (Tier 3)</h3>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
									<input type="hidden" name="action" value="eemts_save_region">
									<?php wp_nonce_field( 'eemts_save_region_nonce' ); ?>
									<div class="eemts-adm-field">
										<label for="eemts-adm-f-continent_id" class="eemts-adm-label">Parent Continent *</label>
										<select id="eemts-adm-f-continent_id" name="continent_id" class="eemts-adm-select" required>
											<?php foreach ( $flat_continents as $c ) : ?>
												<option value="<?php echo esc_attr( (string) $c['id'] ); ?>"><?php echo esc_html( $c['name'] ); ?></option>
											<?php endforeach; ?>
										</select>
									</div>
									<div class="eemts-adm-field">
										<label for="eemts-adm-f-name-2" class="eemts-adm-label">Region Name *</label>
										<input id="eemts-adm-f-name-2" type="text" name="name" class="eemts-adm-input" placeholder="e.g. East Africa" required>
									</div>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Save Region</button>
								</form>
							</div>

							<!-- Tier 4: Place/Edit Nation -->
							<div class="eemts-adm-card" style="margin-bottom:0;">
								<div class="eemts-adm-card-head" style="margin-bottom:12px;">
									<h3 class="eemts-adm-card-title"><?php echo $edit_nat ? 'Edit: ' . esc_html( WorldNations::get_flag( (string) $edit_nat->name ) . ' ' . $edit_nat->name ) : 'Place Nation in Region (Tier 4)'; ?></h3>
									<?php if ( $edit_nat ) : ?>
										<a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=geography' ) ); ?>" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Cancel</a>
									<?php endif; ?>
								</div>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
									<input type="hidden" name="action" value="eemts_save_nation">
									<input type="hidden" name="nation_id" value="<?php echo esc_attr( (string) ( $edit_nat ? (int) $edit_nat->id : 0 ) ); ?>">
									<?php wp_nonce_field( 'eemts_save_nation_nonce' ); ?>
									<div class="eemts-adm-field">
										<label for="eemts_adm_world_nation" class="eemts-adm-label">Select World Nation *</label>
										<select name="name" id="eemts_adm_world_nation" class="eemts-adm-select" required>
											<option value="">&mdash; Select Nation &mdash;</option>
											<?php foreach ( WorldNations::all() as $wn ) : ?>
												<option value="<?php echo esc_attr( $wn['name'] ); ?>" data-iso3="<?php echo esc_attr( $wn['iso3'] ); ?>" data-continent="<?php echo esc_attr( $wn['continent'] ); ?>" <?php selected( $edit_nat ? (string) $edit_nat->name : '', $wn['name'] ); ?>><?php echo esc_html( $wn['flag'] . ' ' . $wn['name'] . ' (' . $wn['iso3'] . ')' ); ?></option>
											<?php endforeach; ?>
										</select>
									</div>
									<div class="eemts-adm-grid-2" style="gap:10px;margin-bottom:12px;">
										<div>
											<label for="eemts_adm_continent" class="eemts-adm-label">Continent *</label>
											<select name="continent_id" id="eemts_adm_continent" class="eemts-adm-select" required>
												<?php foreach ( $flat_continents as $c ) : ?>
													<option value="<?php echo esc_attr( (string) $c['id'] ); ?>" data-cname="<?php echo esc_attr( (string) $c['name'] ); ?>" <?php selected( $edit_nat ? (int) $edit_nat->continent_id : 0, (int) $c['id'] ); ?>><?php echo esc_html( $c['name'] ); ?></option>
												<?php endforeach; ?>
											</select>
										</div>
										<div>
											<label for="eemts-adm-f-region_id" class="eemts-adm-label">Region</label>
											<select id="eemts-adm-f-region_id" name="region_id" class="eemts-adm-select">
												<option value="0">&mdash; General &mdash;</option>
												<?php foreach ( $flat_regions as $r ) : ?>
													<option value="<?php echo esc_attr( (string) $r['id'] ); ?>" <?php selected( $edit_nat ? (int) $edit_nat->region_id : 0, (int) $r['id'] ); ?>><?php echo esc_html( $r['continent_name'] . ' › ' . $r['name'] ); ?></option>
												<?php endforeach; ?>
											</select>
										</div>
									</div>
									<input type="hidden" name="iso_code" id="eemts_adm_iso3" value="<?php echo esc_attr( $edit_nat ? (string) $edit_nat->iso_code : '' ); ?>">
									<div class="eemts-adm-field">
										<label for="eemts-adm-f-nd_name" class="eemts-adm-label">National Director Name *</label>
										<input id="eemts-adm-f-nd_name" type="text" name="nd_name" class="eemts-adm-input" placeholder="Full Name" value="<?php echo esc_attr( $edit_nat ? (string) $edit_nat->nd_name : '' ); ?>" required>
									</div>
									<div class="eemts-adm-field">
										<label for="eemts-adm-f-nd_email" class="eemts-adm-label">National Director Email *</label>
										<input id="eemts-adm-f-nd_email" type="email" name="nd_email" class="eemts-adm-input" placeholder="nd@nation.org" value="<?php echo esc_attr( $edit_nat ? (string) $edit_nat->nd_email : '' ); ?>" required>
									</div>
									<div class="eemts-adm-grid-2" style="gap:10px;margin-bottom:14px;">
										<div>
											<label for="eemts-adm-f-coord_name" class="eemts-adm-label">Nat. Comms Name</label>
											<input id="eemts-adm-f-coord_name" type="text" name="coord_name" class="eemts-adm-input" placeholder="Optional" value="<?php echo esc_attr( $edit_nat ? (string) $edit_nat->coord_name : '' ); ?>">
										</div>
										<div>
											<label for="eemts-adm-f-coord_email" class="eemts-adm-label">Nat. Comms Email</label>
											<input id="eemts-adm-f-coord_email" type="email" name="coord_email" class="eemts-adm-input" placeholder="Optional" value="<?php echo esc_attr( $edit_nat ? (string) $edit_nat->coord_email : '' ); ?>">
										</div>
									</div>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm"><?php echo $edit_nat ? 'Update Nation' : 'Save Nation'; ?></button>
								</form>
							</div>
						</div>

						<div class="eemts-adm-card">
							<div class="eemts-adm-card-head">
								<h3 class="eemts-adm-card-title">Configured Nations (<?php echo esc_html( (string) count( $flat_nations ) ); ?>)</h3>
							</div>
							<div class="eemts-adm-table-wrap">
								<table class="eemts-adm-table">
									<thead>
										<tr>
											<th>Continent</th>
											<th>Region</th>
											<th>Nation</th>
											<th>ISO-3</th>
											<th>National Director</th>
											<th>Nat. Comms Coord.</th>
											<th>Actions</th>
										</tr>
									</thead>
									<tbody>
										<?php foreach ( $flat_nations as $fn ) : ?>
											<tr>
												<td><?php echo esc_html( $fn['continent_name'] ); ?></td>
												<td><?php echo esc_html( $fn['region_name'] ); ?></td>
												<td><strong><?php echo esc_html( $fn['flag'] . ' ' . $fn['name'] ); ?></strong></td>
												<td><span class="eemts-adm-pill eemts-adm-pill-neutral"><?php echo esc_html( $fn['iso_code'] ); ?></span></td>
												<td><?php echo esc_html( $fn['nd_name'] ?: '—' ); ?><div style="font-size:11.5px;color:#7b858b;"><?php echo esc_html( $fn['nd_email'] ); ?></div></td>
												<td><?php echo esc_html( $fn['coord_name'] ?: '—' ); ?><div style="font-size:11.5px;color:#7b858b;"><?php echo esc_html( $fn['coord_email'] ); ?></div></td>
												<td style="white-space:nowrap;">
													<a class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=geography&edit_nation=' . (int) $fn['id'] ) ); ?>">Edit</a>
													<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline;margin:0;">
														<input type="hidden" name="action" value="eemts_toggle_entity">
														<input type="hidden" name="entity" value="nation">
														<input type="hidden" name="id" value="<?php echo esc_attr( (string) $fn['id'] ); ?>">
														<input type="hidden" name="active" value="<?php echo ! empty( $fn['is_active'] ) ? '0' : '1'; ?>">
														<?php wp_nonce_field( 'eemts_toggle_entity_nonce' ); ?>
														<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm"><?php echo ! empty( $fn['is_active'] ) ? 'Deactivate' : 'Activate'; ?></button>
													</form>
												</td>
											</tr>
										<?php endforeach; ?>
									</tbody>
								</table>
							</div>
						</div>

						<!-- Tier 4 Local Church Profiles -->
						<div style="margin-top:20px;">
							<div class="eemts-adm-card" style="margin-bottom:0;">
								<h3 class="eemts-adm-card-title" style="margin-bottom:12px;">Add Local Church Profile (Tier 6)</h3>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
									<input type="hidden" name="action" value="eemts_save_church">
									<?php wp_nonce_field( 'eemts_save_church_nonce' ); ?>
									<div class="eemts-adm-grid-2" style="gap:10px;margin-bottom:12px;">
										<div>
											<label for="eemts-adm-f-nation_id" class="eemts-adm-label">Nation *</label>
											<select id="eemts-adm-f-nation_id" name="nation_id" class="eemts-adm-select" required>
												<?php foreach ( $flat_nations as $fn ) : ?>
													<option value="<?php echo esc_attr( (string) $fn['id'] ); ?>"><?php echo esc_html( $fn['flag'] . ' ' . $fn['name'] ); ?></option>
												<?php endforeach; ?>
											</select>
										</div>
										<div>
											<label for="eemts-adm-f-name-3" class="eemts-adm-label">Local Church Name *</label>
											<input id="eemts-adm-f-name-3" type="text" name="name" class="eemts-adm-input" placeholder="e.g. Grace Community Church" required>
										</div>
									</div>
									<div class="eemts-adm-grid-2" style="gap:10px;margin-bottom:12px;">
										<div>
											<label for="eemts-adm-f-city_town" class="eemts-adm-label">City / Town</label>
											<input id="eemts-adm-f-city_town" type="text" name="city_town" class="eemts-adm-input" placeholder="e.g. Kampala">
										</div>
										<div>
											<label for="eemts-adm-f-coord_name-2" class="eemts-adm-label">Local Coordinator</label>
											<input id="eemts-adm-f-coord_name-2" type="text" name="coord_name" class="eemts-adm-input" placeholder="Optional">
										</div>
									</div>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Save Local Church</button>
								</form>
							</div>
						</div>

					<?php elseif ( 'users' === $active_tab ) :
						$active_user_cnt = count( array_filter( (array) $users, static fn( $u ) => ! empty( $u->is_active ) ) );
						$verified_cnt    = count( array_filter( (array) $users, static fn( $u ) => ! empty( $u->email_verified_at ) || ! empty( $u->pin_hash ) ) );
						$totp_user_cnt   = count( array_filter( (array) $users, static fn( $u ) => ! empty( $u->totp_enabled ) ) );
					?>
						<div class="eemts-adm-page-head">
							<div>
								<h2 class="eemts-adm-page-title">Roles &amp; User Access</h2>
								<p class="eemts-adm-page-desc">Authorize leaders with one or more EE leadership roles, multi-jurisdiction scope, and program access.</p>
							</div>
						</div>

						<div class="eemts-adm-alert eemts-adm-alert-info">
							<strong>Day-to-day access is managed in the portal.</strong>
							Grant, edit and revoke access, resend welcome emails, send PIN reset links and reset 2FA from the portal's Admin tab<?php if ( $portal_url ) : ?> (<a href="<?php echo esc_url( $portal_url ); ?>" target="_blank" rel="noopener noreferrer">open the portal</a>)<?php endif; ?>. Use this page for roles and their capabilities, and for emergency recovery when no one can sign in.
						</div>

						<div class="eemts-adm-grid-4" style="margin-bottom:20px;">
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'users', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-ok">Active</span></div>
								<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( $active_user_cnt ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Active Leaders</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'key-round', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-blue">PIN Ready</span></div>
								<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( $verified_cnt ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Onboarded Accounts</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'shield-check', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-neutral">2FA</span></div>
								<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( $totp_user_cnt ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Authenticator 2FA Active</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'award', 'eemts-adm-icon-md' ); ?></div>
								<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( number_format_i18n( count( $roles ) ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Configured Roles</div>
							</div>
						</div>

						<div class="eemts-adm-grid-2" style="margin-bottom:20px;">
							<!-- Grant / Update User Access -->
							<div class="eemts-adm-card" id="eemts-user-editor-card" style="margin-bottom:0;">
								<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:14px;">
									<h3 class="eemts-adm-card-title" id="eemts-user-form-title" style="margin:0;">Grant / Update User Access</h3>
									<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="eemts-user-form-clear-btn" style="display:none;">New User</button>
								</div>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" id="eemts-user-access-form">
									<input type="hidden" name="action" value="eemts_save_user">
									<?php wp_nonce_field( 'eemts_save_user_nonce' ); ?>
									<div class="eemts-adm-grid-2" style="gap:12px;margin-bottom:14px;">
										<div>
											<label for="eemts_usr_name" class="eemts-adm-label">Full Name *</label>
											<input type="text" id="eemts_usr_name" name="full_name" class="eemts-adm-input" placeholder="e.g. Jane Doe" required>
										</div>
										<div>
											<label for="eemts_usr_email" class="eemts-adm-label">Authorized Email *</label>
											<input type="email" id="eemts_usr_email" name="email" class="eemts-adm-input" placeholder="leader@eeworks.org" required>
										</div>
									</div>

									<div class="eemts-adm-field">
										<label class="eemts-adm-label" id="eemts_usr_roles_lbl">Assign Role(s) &mdash; Select one or more *</label>
										<div class="eemts-adm-checklist" id="eemts_usr_roles_box" role="group" aria-labelledby="eemts_usr_roles_lbl">
											<?php foreach ( $roles as $rl ) : ?>
												<label>
													<input type="checkbox" class="eemts-usr-role-cb" name="roles[]" value="<?php echo esc_attr( (string) $rl['name'] ); ?>">
													<span><strong><?php echo esc_html( (string) $rl['name'] ); ?></strong> <span style="color:#7b858b;font-size:11.5px;">(<?php echo esc_html( ucfirst( (string) $rl['scope_level'] ) ); ?>)</span></span>
												</label>
											<?php endforeach; ?>
										</div>
									</div>

									<div class="eemts-adm-grid-2" style="gap:12px;margin-bottom:16px;">
										<div>
											<label for="eemts_usr_scopes" class="eemts-adm-label">Jurisdiction Scope(s)</label>
											<select id="eemts_usr_scopes" name="jurisdiction_scope[]" multiple size="5" class="eemts-adm-select" style="height:auto;">
												<option value="All">Global (All Continents)</option>
												<?php foreach ( $flat_continents as $c ) : ?>
													<option value="<?php echo esc_attr( $c['name'] ); ?>">[Continent] <?php echo esc_html( $c['name'] ); ?></option>
												<?php endforeach; ?>
												<?php foreach ( $flat_regions as $r ) : ?>
													<option value="<?php echo esc_attr( $r['name'] ); ?>">[Region] <?php echo esc_html( $r['name'] ); ?></option>
												<?php endforeach; ?>
												<?php foreach ( $flat_nations as $fn ) : ?>
													<option value="<?php echo esc_attr( $fn['name'] ); ?>">[Nation] <?php echo esc_html( $fn['flag'] . ' ' . $fn['name'] ); ?></option>
												<?php endforeach; ?>
												<?php foreach ( $flat_churches as $fc ) : ?>
													<option value="<?php echo esc_attr( 'church:' . (int) $fc['id'] ); ?>">[Church] <?php echo esc_html( $fc['nation_name'] . ' › ' . $fc['name'] ); ?></option>
												<?php endforeach; ?>
											</select>
											<p class="eemts-adm-help">Hold Ctrl/Cmd to select multiple.</p>
										</div>
										<div>
											<label for="eemts_usr_progs" class="eemts-adm-label">Program Access</label>
											<select id="eemts_usr_progs" name="program_ids[]" multiple size="5" class="eemts-adm-select" style="height:auto;">
												<option value="0" selected>All EE Programs</option>
												<?php foreach ( (array) $programs as $p ) : ?>
													<option value="<?php echo esc_attr( (string) $p->id ); ?>"><?php echo esc_html( (string) $p->name ); ?></option>
												<?php endforeach; ?>
											</select>
										</div>
									</div>

									<div class="eemts-adm-field" style="margin-bottom:14px;">
										<label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
											<input type="checkbox" id="eemts_usr_send_welcome" name="send_welcome_email" value="1" checked>
											<span>Send automated Welcome &amp; First-Time Setup Link email to this leader</span>
										</label>
									</div>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">Save User Access</button>
								</form>
							</div>

							<!-- Create / Manage Leadership Roles -->
							<div class="eemts-adm-card" style="margin-bottom:0;">
								<h3 class="eemts-adm-card-title" style="margin-bottom:14px;">Create Custom Leadership Role</h3>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
									<input type="hidden" name="action" value="eemts_save_role">
									<?php wp_nonce_field( 'eemts_save_role_nonce' ); ?>
									<div class="eemts-adm-field">
										<label for="eemts-adm-f-role_name" class="eemts-adm-label">Role Name *</label>
										<input id="eemts-adm-f-role_name" type="text" name="role_name" class="eemts-adm-input" placeholder="e.g. Youth Evangelism Specialist" required>
									</div>
									<div class="eemts-adm-field">
										<label for="eemts-adm-f-scope_level" class="eemts-adm-label">Default Hierarchy Tier</label>
										<select id="eemts-adm-f-scope_level" name="scope_level" class="eemts-adm-select">
											<option value="nation">Nation (Tier 4)</option>
											<option value="region">Region (Tier 3)</option>
											<option value="continent">Continent (Tier 2)</option>
											<option value="global">Global (Tier 1)</option>
										</select>
									</div>
									<div class="eemts-adm-field">
										<label class="eemts-adm-label" id="eemts-adm-role-caps-lbl">Capabilities</label>
										<div class="eemts-adm-checklist" role="group" aria-labelledby="eemts-adm-role-caps-lbl">
											<label><input type="checkbox" name="can_edit_records" value="1"> Create &amp; Edit Workshops / Implementations</label>
											<label><input type="checkbox" name="can_approve_records" value="1"> Approve / Flag Records</label>
											<label><input type="checkbox" name="can_view_reports" value="1"> View Executive Reports &amp; Analytics</label>
											<label><input type="checkbox" name="can_approve_logistics" value="1"> Approve / Dispatch Restock Logistics</label>
											<label><input type="checkbox" name="can_archive_stories" value="1"> Communications Story Review / Archive</label>
											<label><input type="checkbox" name="can_manage_strategic_plan" value="1"> Manage Annual Strategic Plan</label>
											<label><input type="checkbox" name="can_manage_users" value="1"> Manage Users &amp; Roles</label>
										</div>
									</div>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline">Save Custom Role</button>
								</form>

								<?php
								$custom_roles_only = array_filter( $roles, static fn( $r ) => empty( $r['is_system'] ) && (int) ( $r['id'] ?? 0 ) > 0 );
								if ( ! empty( $custom_roles_only ) ) :
								?>
									<div style="margin-top:16px;padding-top:12px;border-top:1px solid #e4e8ec;">
										<div class="eemts-adm-label" style="margin-bottom:8px;">Custom Roles Created</div>
										<?php foreach ( $custom_roles_only as $cr ) : ?>
											<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #f1f5f9;">
												<span class="small"><strong><?php echo esc_html( (string) $cr['name'] ); ?></strong> (<?php echo esc_html( ucfirst( (string) $cr['scope_level'] ) ); ?>)</span>
												<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
													<input type="hidden" name="action" value="eemts_delete_role">
													<input type="hidden" name="role_id" value="<?php echo esc_attr( (string) (int) $cr['id'] ); ?>">
													<?php wp_nonce_field( 'eemts_delete_role_nonce' ); ?>
													<button type="submit" class="eemts-adm-btn eemts-adm-btn-danger eemts-adm-btn-sm" onclick="return confirm('Delete custom role?');">Delete</button>
												</form>
											</div>
										<?php endforeach; ?>
									</div>
								<?php endif; ?>
							</div>
						</div>

						<div class="eemts-adm-card">
							<div class="eemts-adm-card-head" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
								<div>
									<h3 class="eemts-adm-card-title">Authorized Leaders (<span id="eemts_usr_visible_cnt"><?php echo esc_html( (string) count( (array) $users ) ); ?></span>)</h3>
									<p class="eemts-adm-card-sub">Select Edit on any leader to update roles, multi-jurisdiction scopes, or program access.</p>
								</div>
								<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
									<input type="search" id="eemts_usr_search_inp" class="eemts-adm-input" style="min-width:210px;" placeholder="Search name, email, or nation...">
									<select id="eemts_usr_role_filter" class="eemts-adm-select" style="width:auto;">
										<option value="">All Roles</option>
										<?php foreach ( $roles as $rl ) : ?>
											<option value="<?php echo esc_attr( strtolower( (string) $rl['name'] ) ); ?>"><?php echo esc_html( (string) $rl['name'] ); ?></option>
										<?php endforeach; ?>
									</select>
									<select id="eemts_usr_status_filter" class="eemts-adm-select" style="width:auto;">
										<option value="all">All Statuses</option>
										<option value="active">Active Only</option>
										<option value="suspended">Suspended Only</option>
									</select>
								</div>
							</div>
							<div class="eemts-adm-table-wrap">
								<table class="eemts-adm-table" id="eemts_authorized_users_table">
									<thead><tr><th>Name &amp; Email</th><th>Role(s) &amp; Scope</th><th>Security Status</th><th>Logins</th><th>Actions</th></tr></thead>
									<tbody>
										<?php foreach ( (array) $users as $u ) :
											$is_u_act  = ! empty( $u->is_active );
											$has_pin   = ! empty( $u->pin_hash );
											$has_2fa   = ! empty( $u->totp_enabled );
											$is_verif  = ! empty( $u->email_verified_at ) || $has_pin;
											$p_ids_raw = (string) ( $u->program_ids ?? 'ALL' );
											$p_ids_arr = ( 'ALL' === strtoupper( trim( $p_ids_raw ) ) || '' === trim( $p_ids_raw ) )
												? [ 0 ]
												: ( json_decode( $p_ids_raw, true ) ?: [ 0 ] );
										?>
											<tr class="eemts-usr-row"
												data-search="<?php echo esc_attr( strtolower( (string) $u->full_name . ' ' . (string) $u->email . ' ' . (string) $u->jurisdiction_scope . ' ' . (string) $u->role ) ); ?>"
												data-role="<?php echo esc_attr( strtolower( (string) $u->role ) ); ?>"
												data-status="<?php echo $is_u_act ? 'active' : 'suspended'; ?>">
												<td>
													<strong><?php echo esc_html( (string) $u->full_name ); ?></strong>
													<?php if ( ! $is_u_act ) : ?><span class="eemts-adm-pill eemts-adm-pill-err" style="margin-left:4px;">Suspended</span><?php endif; ?>
													<div style="font-size:12px;color:#7b858b;"><?php echo esc_html( (string) $u->email ); ?></div>
												</td>
												<td>
													<div style="font-size:12.5px;font-weight:600;"><?php echo esc_html( (string) $u->role ); ?></div>
													<span class="eemts-adm-pill eemts-adm-pill-neutral" style="margin-top:3px;"><?php echo esc_html( (string) $u->jurisdiction_scope ); ?></span>
												</td>
												<td>
													<div style="display:flex;flex-wrap:wrap;gap:4px;">
														<span class="eemts-adm-pill <?php echo $has_pin ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>"><?php echo $has_pin ? 'PIN Set' : ( $is_verif ? 'Verified' : 'Setup Pending' ); ?></span>
														<?php if ( $has_2fa ) : ?><span class="eemts-adm-pill eemts-adm-pill-blue">2FA Active</span><?php endif; ?>
													</div>
												</td>
												<td class="eemts-adm-num">
													<strong><?php echo esc_html( (string) ( $u->login_count ?? 0 ) ); ?></strong>
													<?php if ( ! empty( $u->last_login_at ) ) : ?>
														<div style="font-size:11px;color:#7b858b;"><?php echo esc_html( substr( (string) $u->last_login_at, 0, 10 ) ); ?></div>
													<?php endif; ?>
												</td>
												<td>
													<div style="display:flex;gap:6px;flex-wrap:wrap;">
														<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm eemts-edit-user-btn"
															data-name="<?php echo esc_attr( (string) $u->full_name ); ?>"
															data-email="<?php echo esc_attr( (string) $u->email ); ?>"
															data-roles="<?php echo esc_attr( (string) $u->role ); ?>"
															data-scopes="<?php echo esc_attr( (string) $u->jurisdiction_scope ); ?>"
															data-progs="<?php echo esc_attr( wp_json_encode( $p_ids_arr ) ); ?>">Edit</button>
														<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
															<input type="hidden" name="action" value="eemts_admin_resend_welcome">
															<input type="hidden" name="user_id" value="<?php echo esc_attr( (string) (int) $u->id ); ?>">
															<?php wp_nonce_field( 'eemts_admin_resend_welcome_nonce' ); ?>
															<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Send Setup Link</button>
														</form>
														<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
															<input type="hidden" name="action" value="eemts_admin_reset_pin">
															<input type="hidden" name="user_email" value="<?php echo esc_attr( (string) $u->email ); ?>">
															<?php wp_nonce_field( 'eemts_admin_reset_pin_nonce' ); ?>
															<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Reset PIN</button>
														</form>
														<?php if ( $has_2fa ) : ?>
															<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
																<input type="hidden" name="action" value="eemts_admin_reset_2fa">
																<input type="hidden" name="user_id" value="<?php echo esc_attr( (string) (int) $u->id ); ?>">
																<?php wp_nonce_field( 'eemts_admin_reset_2fa_nonce' ); ?>
																<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" onclick="return confirm('Reset Authenticator 2FA for this user?');">Reset 2FA</button>
															</form>
														<?php endif; ?>
														<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
															<input type="hidden" name="action" value="eemts_toggle_user_status">
															<input type="hidden" name="user_id" value="<?php echo esc_attr( (string) (int) $u->id ); ?>">
															<input type="hidden" name="set_active" value="<?php echo $is_u_act ? '0' : '1'; ?>">
															<?php wp_nonce_field( 'eemts_toggle_user_status_nonce' ); ?>
															<button type="submit" class="eemts-adm-btn <?php echo $is_u_act ? 'eemts-adm-btn-danger' : 'eemts-adm-btn-primary'; ?> eemts-adm-btn-sm" onclick="return confirm('<?php echo $is_u_act ? 'Suspend portal access for this leader?' : 'Reactivate portal access for this leader?'; ?>');"><?php echo $is_u_act ? 'Suspend' : 'Reactivate'; ?></button>
														</form>
													</div>
												</td>
											</tr>
										<?php endforeach; ?>
									</tbody>
								</table>
							</div>
						</div>

						<script>
						(function(){
							var sInp = document.getElementById('eemts_usr_search_inp');
							var rSel = document.getElementById('eemts_usr_role_filter');
							var stSel = document.getElementById('eemts_usr_status_filter');
							var cntEl = document.getElementById('eemts_usr_visible_cnt');
							function filterUsers(){
								var q = (sInp ? sInp.value : '').toLowerCase().trim();
								var rf = (rSel ? rSel.value : '').toLowerCase().trim();
								var sf = (stSel ? stSel.value : 'all');
								var vis = 0;
								document.querySelectorAll('#eemts_authorized_users_table tbody .eemts-usr-row').forEach(function(tr){
									var hay = tr.getAttribute('data-search') || '';
									var rl = tr.getAttribute('data-role') || '';
									var st = tr.getAttribute('data-status') || 'active';
									var ok = (!q || hay.indexOf(q) !== -1) && (!rf || rl.indexOf(rf) !== -1) && (sf === 'all' || st === sf);
									tr.style.display = ok ? '' : 'none';
									if (ok) vis++;
								});
								if (cntEl) cntEl.textContent = String(vis);
							}
							if (sInp) sInp.addEventListener('input', filterUsers);
							if (rSel) rSel.addEventListener('change', filterUsers);
							if (stSel) stSel.addEventListener('change', filterUsers);

							document.querySelectorAll('.eemts-edit-user-btn').forEach(function(btn){
								btn.addEventListener('click', function(){
									var nm = btn.getAttribute('data-name') || '';
									var em = btn.getAttribute('data-email') || '';
									var roles = (btn.getAttribute('data-roles') || '').split(',').map(function(s){ return s.trim(); }).filter(Boolean);
									var scopes = (btn.getAttribute('data-scopes') || '').split(',').map(function(s){ return s.trim(); }).filter(Boolean);
									var progs = [];
									try { progs = JSON.parse(btn.getAttribute('data-progs') || '[0]').map(String); } catch (e) { progs = ['0']; }

									var nInp = document.getElementById('eemts_usr_name');
									var eInp = document.getElementById('eemts_usr_email');
									if (nInp) nInp.value = nm;
									if (eInp) eInp.value = em;
									document.querySelectorAll('.eemts-usr-role-cb').forEach(function(cb){
										cb.checked = roles.indexOf(cb.value) !== -1;
									});
									var scSel = document.getElementById('eemts_usr_scopes');
									if (scSel) {
										Array.from(scSel.options).forEach(function(opt){
											opt.selected = scopes.indexOf(opt.value) !== -1;
										});
									}
									var prSel = document.getElementById('eemts_usr_progs');
									if (prSel) {
										Array.from(prSel.options).forEach(function(opt){
											opt.selected = progs.indexOf(opt.value) !== -1;
										});
									}
									var wChk = document.getElementById('eemts_usr_send_welcome');
									if (wChk) wChk.checked = false;
									var tLbl = document.getElementById('eemts-user-form-title');
									if (tLbl) tLbl.textContent = 'Edit Leader Access: ' + nm;
									var clrBtn = document.getElementById('eemts-user-form-clear-btn');
									if (clrBtn) clrBtn.style.display = 'inline-flex';
									document.getElementById('eemts-user-editor-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
								});
							});
							document.getElementById('eemts-user-form-clear-btn')?.addEventListener('click', function(){
								document.getElementById('eemts-user-access-form')?.reset();
								var tLbl = document.getElementById('eemts-user-form-title');
								if (tLbl) tLbl.textContent = 'Grant / Update User Access';
								this.style.display = 'none';
							});
						})();
						</script>

					<?php elseif ( 'inventory' === $active_tab ) :
						$inv_rows = $wpdb->get_results(
							"SELECT inv.*, n.name AS nation_name, p.name AS program_name
							 FROM {$wpdb->prefix}eemts_inventory inv
							 INNER JOIN {$wpdb->prefix}eemts_nations n ON inv.nation_id = n.id
							 INNER JOIN {$wpdb->prefix}eemts_programs p ON inv.program_id = p.id
							 ORDER BY n.name ASC, p.name ASC"
						);
					?>
						<div class="eemts-adm-page-head">
							<div>
								<h2 class="eemts-adm-page-title">Program Material Stock</h2>
								<p class="eemts-adm-page-desc">Allocate initial primary and secondary training materials per nation, program, and language.</p>
							</div>
						</div>

						<?php if ( isset( $_GET['purged'] ) ) : ?>
							<div class="eemts-adm-alert eemts-adm-alert-success">
								<strong>Stock Ledger Cleaned:</strong> Removed <?php echo esc_html( (string) max( 0, (int) $_GET['purged'] ) ); ?> zero-stock / non-applicable / <code>CURR</code> row(s) and normalized language labels. Nations with zero stock have been removed until added via setup or manual allocation.
							</div>
						<?php endif; ?>

						<div class="eemts-adm-card">
							<h3 class="eemts-adm-card-title" style="margin-bottom:16px;">Allocate / Update Initial Stock</h3>
							<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
								<input type="hidden" name="action" value="eemts_save_inventory">
								<?php wp_nonce_field( 'eemts_save_inventory_nonce' ); ?>
								<div class="eemts-adm-grid-3" style="margin-bottom:16px;">
									<div>
										<label for="eemts-adm-f-nation_id-2" class="eemts-adm-label">Nation *</label>
										<select id="eemts-adm-f-nation_id-2" name="nation_id" class="eemts-adm-select" required>
											<?php foreach ( $flat_nations as $fn ) : ?>
												<option value="<?php echo esc_attr( (string) $fn['id'] ); ?>"><?php echo esc_html( $fn['flag'] . ' ' . $fn['name'] ); ?></option>
											<?php endforeach; ?>
										</select>
									</div>
									<div>
										<label for="eemts-adm-f-program_id" class="eemts-adm-label">Training Program *</label>
										<select id="eemts-adm-f-program_id" name="program_id" class="eemts-adm-select" required>
											<?php foreach ( (array) $programs as $p ) : ?>
												<option value="<?php echo esc_attr( (string) $p->id ); ?>"><?php echo esc_html( (string) $p->name ); ?></option>
											<?php endforeach; ?>
										</select>
									</div>
									<div>
										<label for="eemts-adm-f-material_type" class="eemts-adm-label">Material Type *</label>
										<select id="eemts-adm-f-material_type" name="material_type" class="eemts-adm-select" required>
											<option value="TB">Primary Material (Teacher's Book / Guide)</option>
											<option value="AB" selected>Secondary Material (Activity Book / Workbook)</option>
										</select>
									</div>
								</div>
								<div class="eemts-adm-grid-2" style="margin-bottom:18px;">
									<div>
										<label for="eemts-adm-f-language" class="eemts-adm-label">Language *</label>
										<select id="eemts-adm-f-language" name="language" class="eemts-adm-select" required>
											<?php foreach ( \EEMTS\I18n\Translator::get_all_ministry_languages() as $grp_lbl => $lang_list ) : ?>
												<optgroup label="<?php echo esc_attr( $grp_lbl ); ?>">
													<?php foreach ( $lang_list as $l_opt ) : ?>
														<option value="<?php echo esc_attr( $l_opt ); ?>" <?php selected( 'English (US)', $l_opt ); ?>><?php echo esc_html( $l_opt ); ?></option>
													<?php endforeach; ?>
												</optgroup>
											<?php endforeach; ?>
										</select>
									</div>
									<div>
										<label for="eemts-adm-f-init_qty" class="eemts-adm-label">Initial Stock Quantity *</label>
										<input id="eemts-adm-f-init_qty" type="number" name="init_qty" class="eemts-adm-input" min="0" value="500" required>
									</div>
								</div>
								<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">Save Stock Allocation</button>
							</form>
						</div>

						<div class="eemts-adm-card">
							<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
								<h3 class="eemts-adm-card-title" style="margin:0;">Current Stock Ledger (<?php echo esc_html( (string) count( (array) $inv_rows ) ); ?>)</h3>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
									<input type="hidden" name="action" value="eemts_cleanup_zero_inventory">
									<?php wp_nonce_field( 'eemts_cleanup_zero_inventory_nonce' ); ?>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" title="Removes all 0-stock rows, zero-stock nations, and CURR-prefixed rows while normalizing INIT language labels">
										<?php self::the_icon( 'sparkles', 'eemts-adm-icon-xs' ); ?>
										<span>Clean Up 0-Stock &amp; CURR Rows</span>
									</button>
								</form>
							</div>
							<div class="eemts-adm-table-wrap">
								<table class="eemts-adm-table">
									<thead><tr><th>Nation</th><th>Program</th><th>Type</th><th>Language</th><th>Initial Qty</th></tr></thead>
									<tbody>
										<?php if ( empty( $inv_rows ) ) : ?>
											<tr><td colspan="5" style="text-align:center;color:#7b858b;">No stock allocations recorded yet.</td></tr>
										<?php else : ?>
											<?php foreach ( (array) $inv_rows as $ir ) : ?>
												<tr>
													<td><strong><?php echo esc_html( WorldNations::get_flag( (string) $ir->nation_name ) . ' ' . $ir->nation_name ); ?></strong></td>
													<td><?php echo esc_html( (string) $ir->program_name ); ?></td>
													<td><span class="eemts-adm-pill eemts-adm-pill-blue"><?php echo esc_html( (string) $ir->material_type ); ?></span></td>
													<td><?php echo esc_html( (string) $ir->language ); ?></td>
													<td><strong><?php echo esc_html( number_format_i18n( (int) $ir->init_qty ) ); ?></strong></td>
												</tr>
											<?php endforeach; ?>
										<?php endif; ?>
									</tbody>
								</table>
							</div>
						</div>

					<?php elseif ( 'importer' === $active_tab ) :
						$imp_rest_nonce = wp_create_nonce( 'wp_rest' );
						$imp_rest_url   = rest_url( 'eemts/v1/admin/fetch-gsheet' );
						$prog_lookup_js = [];
						foreach ( (array) $programs as $pr_js ) {
							$prog_lookup_js[] = [
								'id'     => (int) $pr_js->id,
								'name'   => strtolower( trim( (string) $pr_js->name ) ),
								'prefix' => strtolower( trim( (string) $pr_js->code_prefix ) ),
								'label'  => (string) $pr_js->name,
							];
						}
					?>
						<div class="eemts-adm-page-head">
							<div>
								<h2 class="eemts-adm-page-title">Universal Global &amp; Hope for Kids Data Importer</h2>
								<p class="eemts-adm-page-desc">Import any EEMTS dataset from Google Sheets or CSV—including wide Hope for Kids <code>Inventory_Master</code> matrices, Workshops, Implementations, Strategic Plans, Restocks, Stories/Drive Media, Users, Board/Staff, and 4-Tier Geography.</p>
							</div>
							<div style="display:flex;gap:8px;flex-wrap:wrap;">
								<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="imp-dl-template-btn">
									<?php self::the_icon( 'download', 'eemts-adm-icon-xs' ); ?>
									<span>Download Sample CSV</span>
								</button>
							</div>
						</div>

						<!-- 3-STEP GUIDED WIZARD STEPPER -->
						<div class="eemts-adm-wizard-bar" id="imp-wizard-stepper" style="margin-bottom:18px;">
							<button type="button" class="eemts-adm-wiz-step is-active" data-wiz-goto="1"><span>1</span> Dataset &amp; Source</button>
							<button type="button" class="eemts-adm-wiz-step" data-wiz-goto="2"><span>2</span> Smart Column Map</button>
							<button type="button" class="eemts-adm-wiz-step" data-wiz-goto="3"><span>3</span> Validate, Preview &amp; Import</button>
						</div>

						<div class="eemts-adm-card">
							<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" enctype="multipart/form-data" id="eemts-data-importer-form">
								<input type="hidden" name="action" value="eemts_run_data_import">
								<?php wp_nonce_field( 'eemts_run_data_import_nonce' ); ?>

								<!-- STEP 1: TARGET DATASET & DATA SOURCE -->
								<div class="imp-wiz-pane" data-wiz-pane="1">
									<div class="eemts-adm-grid-3" style="margin-bottom:16px;">
										<div>
											<label for="imp-target-dataset" class="eemts-adm-label">Target EEMTS Dataset *</label>
											<select name="target_dataset" id="imp-target-dataset" class="eemts-adm-select">
												<optgroup label="Ministry Operations &amp; Stock">
													<option value="workshops">1. Workshops (Training Events)</option>
													<option value="implementations">2. Implementations (Church Classes)</option>
													<option value="inventory">3. Program Material Stock (Normalized or HFK Matrix)</option>
													<option value="restocks">4. Restock &amp; Book Requests</option>
													<option value="strategic_plans">5. Annual Strategic Plans &amp; Targets</option>
													<option value="stories">6. Field Stories &amp; Google Drive Media</option>
												</optgroup>
												<optgroup label="Leadership, Governance &amp; Geography">
													<option value="users">7. Portal Users &amp; Leadership Roster</option>
													<option value="team">8. National Board &amp; Staff Directory</option>
													<option value="profiles_geography">9. National Profiles &amp; 4-Tier Geography</option>
												</optgroup>
											</select>
										</div>
										<div>
											<label for="imp-default-program" class="eemts-adm-label">Default EE Training Program</label>
											<select name="default_program_id" id="imp-default-program" class="eemts-adm-select">
												<?php foreach ( (array) $programs as $pr ) : ?>
													<option value="<?php echo esc_attr( (string) $pr->id ); ?>" <?php selected( 'HFK', (string) $pr->code_prefix ); ?>><?php echo esc_html( (string) $pr->name . ' (' . strtoupper( (string) $pr->category ) . ')' ); ?></option>
												<?php endforeach; ?>
											</select>
										</div>
										<div>
											<label for="imp-default-nation" class="eemts-adm-label">Fallback Nation (If Row Has No Nation)</label>
											<select name="default_nation" id="imp-default-nation" class="eemts-adm-select">
												<option value="">Auto-Detect From Row</option>
												<?php foreach ( $flat_nations as $fn ) : ?>
													<option value="<?php echo esc_attr( $fn['name'] ); ?>"><?php echo esc_html( $fn['flag'] . ' ' . $fn['name'] ); ?></option>
												<?php endforeach; ?>
											</select>
										</div>
									</div>

									<!-- Inventory-Specific Import Mode (Visible when Dataset = Program Material Stock) -->
									<div id="imp-inventory-options-box" style="display:none;background:#f0f6fc;border:1px solid #cfe0f5;border-radius:12px;padding:12px 14px;margin-bottom:16px;">
										<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;">
											<div style="flex:1;min-width:260px;">
												<strong style="font-size:13px;color:#003595;">Initial Stock Only (`INIT`) &amp; Zero-Stock Exclusion Active</strong>
												<div class="eemts-adm-help" style="margin:2px 0 0;"><code>INIT &lt;Language&gt; TB/AB</code> imports initial stock; <code>CURR &lt;Language&gt; TB/AB</code> is recognized as calculated current stock and ignored. Nations or languages with <code>0</code> stock are excluded completely so nations add stock at setup or via manual allocation.</div>
											</div>
											<div style="min-width:240px;">
												<label for="eemts-adm-f-inventory_import_mode" class="eemts-adm-label" style="margin-bottom:4px;">Stock Quantity Update Mode</label>
												<select id="eemts-adm-f-inventory_import_mode" name="inventory_import_mode" class="eemts-adm-select">
													<option value="replace">Set / Replace Initial Opening Stock</option>
													<option value="add">Add Quantity to Existing Initial Stock</option>
												</select>
											</div>
										</div>
										<label style="display:inline-flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600;color:#231f20;cursor:pointer;">
											<input type="checkbox" name="purge_zero_stock_languages" value="1" checked>
											<span>Remove all existing 0-stock rows, zero-stock nations, and legacy CURR-prefixed rows</span>
										</label>
									</div>

									<div class="eemts-adm-grid-2" style="margin-bottom:16px;">
										<div>
											<label for="imp-gsheet-url" class="eemts-adm-label">Server-Side Google Sheets Fetch (URL or Sheet ID)</label>
											<div class="eemts-adm-input-row">
												<input type="text" name="gsheet_url" id="imp-gsheet-url" class="eemts-adm-input" style="flex:1;" placeholder="https://docs.google.com/spreadsheets/d/...">
												<input type="text" name="gsheet_tab" id="imp-gsheet-tab" class="eemts-adm-input" style="width:150px;" placeholder="Tab (e.g. Inventory_Master)">
												<button type="button" class="eemts-adm-btn eemts-adm-btn-soft" id="imp-fetch-gsheet-btn">Fetch Sheet</button>
											</div>
											<div class="eemts-adm-help">Fetches via WordPress server using your Google Service Account or shared link (zero browser CORS errors).</div>
										</div>
										<div>
											<label for="imp-csv-file" class="eemts-adm-label">Or Upload CSV / TSV File</label>
											<input type="file" name="csv_file" id="imp-csv-file" accept=".csv,.tsv,.txt" class="eemts-adm-input">
											<div class="eemts-adm-help">Supports UTF-8 CSV or tab-separated rows copied directly from Google Sheets / Excel.</div>
										</div>
									</div>

									<div class="eemts-adm-field">
										<label for="imp-raw-csv" class="eemts-adm-label">Spreadsheet / CSV Rows (Header Row + Data Rows) *</label>
										<textarea name="raw_csv_data" id="imp-raw-csv" rows="6" class="eemts-adm-textarea" style="font-family:monospace;font-size:12px;" placeholder="Paste CSV or tab-separated rows from Google Sheets (or select Download Sample CSV above)..."></textarea>
									</div>

									<div style="display:flex;justify-content:flex-end;">
										<button type="button" class="eemts-adm-btn eemts-adm-btn-primary" data-wiz-next="2">
											<span>Next: Map Columns</span>
											<?php self::the_icon( 'chevron-right', 'eemts-adm-icon-xs' ); ?>
										</button>
									</div>
								</div>

								<!-- STEP 2: INTERACTIVE COLUMN AUTO-MAPPER -->
								<div class="imp-wiz-pane" data-wiz-pane="2" style="display:none;">
									<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
										<div>
											<strong style="font-size:14px;">Step 2: Match Google Sheet Columns &rarr; EEMTS Database Columns</strong>
											<div class="eemts-adm-help" style="margin:0;">Each card shows your <strong>Google Sheet Column Title</strong> + <strong>Sample Row Value</strong> on top, and the target <strong>EEMTS Database Column Title</strong> in the selector below.</div>
										</div>
										<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="imp-auto-map-btn">Re-Run Auto-Map</button>
									</div>

									<!-- Live EEMTS Target Database Schema Legend -->
									<div id="imp-db-schema-guide" style="background:#f8fafc;border:1px solid var(--ee-border);border-radius:12px;padding:12px 14px;margin-bottom:14px;"></div>

									<div id="imp-column-mapper-grid" class="eemts-adm-grid-3" style="margin-bottom:16px;"></div>

									<div class="eemts-adm-field" id="imp-drive-mode-wrap">
										<label for="imp-drive-mode" class="eemts-adm-label">Google Drive Story &amp; Media Import Mode</label>
										<select name="drive_story_mode" id="imp-drive-mode" class="eemts-adm-select" style="max-width:460px;">
											<option value="link_and_record">Create Story Record + Direct Drive Thumbnail &amp; Folder Link</option>
											<option value="skip">Do Not Import Drive Links</option>
										</select>
									</div>

									<div style="display:flex;justify-content:space-between;gap:10px;">
										<button type="button" class="eemts-adm-btn eemts-adm-btn-outline" data-wiz-prev="1">
											<?php self::the_icon( 'chevron-left', 'eemts-adm-icon-xs' ); ?>
											<span>Back</span>
										</button>
										<button type="button" class="eemts-adm-btn eemts-adm-btn-primary" id="imp-preview-btn" data-wiz-next="3">
											<span>Next: Validate &amp; Preview Rows</span>
											<?php self::the_icon( 'chevron-right', 'eemts-adm-icon-xs' ); ?>
										</button>
									</div>
								</div>

								<!-- STEP 3 & 4: ROW-LEVEL VALIDATION PREVIEW & CONFIRMATION -->
								<div class="imp-wiz-pane" data-wiz-pane="3" style="display:none;">
									<div id="imp-live-preview-box" style="margin-bottom:16px;"></div>

									<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
										<button type="button" class="eemts-adm-btn eemts-adm-btn-outline" data-wiz-prev="2">
											<?php self::the_icon( 'chevron-left', 'eemts-adm-icon-xs' ); ?>
											<span>Back to Column Mapping</span>
										</button>
										<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary" id="imp-confirm-btn">
											<?php self::the_icon( 'database-zap', 'eemts-adm-icon-xs' ); ?>
											<span>Confirm &amp; Execute Transactional Import</span>
										</button>
									</div>
								</div>
							</form>
						</div>

						<script>
						window.EEMTS_IMPORTER_CFG = {
							fetchUrl: <?php echo wp_json_encode( $imp_rest_url ); ?>,
							restNonce: <?php echo wp_json_encode( $imp_rest_nonce ); ?>,
							nations: <?php echo wp_json_encode( array_map( static fn( $n ) => strtolower( (string) $n['name'] ), $flat_nations ) ); ?>,
							programs: <?php echo wp_json_encode( $prog_lookup_js ); ?>
						};
						</script>

					<?php elseif ( 'mail' === $active_tab ) :
						$ml_table  = $wpdb->prefix . 'eemts_mail_logs';
						$mail_logs = ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $ml_table ) ) === $ml_table )
							? ( $wpdb->get_results( "SELECT id, template_key, recipient_email, subject, transport, status, error_message, duration_ms, attempts, created_at FROM {$ml_table} ORDER BY id DESC LIMIT 25" ) ?: [] )
							: [];
					?>
						<!-- DEDICATED SMTP AUTHENTICATION & TRANSPORT TAB -->
						<div class="eemts-adm-page-head">
							<div>
								<h2 class="eemts-adm-page-title">SMTP Auth &amp; Mail Transport</h2>
								<p class="eemts-adm-page-desc">Configure EEMTS's authenticated SMTP server, automatic failover node, and live connection diagnostics. <a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=templates' ) ); ?>" style="color:#003595;font-weight:600;text-decoration:none;">Customize Email Templates &rarr;</a></p>
							</div>
							<span class="eemts-adm-pill <?php echo $smtp_ready ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>">
								<?php echo $smtp_ready ? 'Authenticated SMTP Active' : 'Default PHP mail() Active'; ?>
							</span>
						</div>

						<div class="eemts-adm-grid-mail">
							<!-- Left: SMTP Configuration Card -->
							<div class="eemts-adm-card">
								<div class="eemts-adm-card-head">
									<div>
										<h3 class="eemts-adm-card-title">SMTP Server &amp; Sender Settings</h3>
										<p class="eemts-adm-card-sub">Credentials are encrypted at rest with AES-256-CBC and apply strictly to EEMTS emails.</p>
									</div>
								</div>

								<div class="eemts-adm-preset-bar">
									<span style="font-size:12px;font-weight:700;color:#7b858b;margin-right:4px;">Quick Presets:</span>
									<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm eemts-smtp-preset" data-host="smtp.gmail.com" data-port="587" data-enc="tls">Gmail / Workspace</button>
									<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm eemts-smtp-preset" data-host="smtp.office365.com" data-port="587" data-enc="tls">Microsoft 365</button>
									<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm eemts-smtp-preset" data-host="smtp-relay.brevo.com" data-port="587" data-enc="tls">Brevo</button>
									<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm eemts-smtp-preset" data-host="mail.<?php echo esc_attr( wp_parse_url( home_url(), PHP_URL_HOST ) ?: 'yourdomain.org' ); ?>" data-port="465" data-enc="ssl">cPanel Mail</button>
								</div>

								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
									<input type="hidden" name="action" value="eemts_save_mail">
									<?php wp_nonce_field( 'eemts_save_mail_nonce' ); ?>

									<div class="eemts-adm-field">
										<label class="eemts-adm-label" for="eemts_mail_transport">Transport Mode</label>
										<select name="mail_transport" id="eemts_mail_transport" class="eemts-adm-select">
											<option value="wp_default" <?php selected( $mail_cfg['transport'], 'wp_default' ); ?>>WordPress Default Mailer (wp_mail)</option>
											<option value="smtp" <?php selected( $mail_cfg['transport'], 'smtp' ); ?>>Built-In Authenticated SMTP (Recommended)</option>
										</select>
									</div>

									<div class="eemts-adm-grid-3" style="gap:10px;margin-bottom:14px;">
										<div>
											<label for="eemts_smtp_host" class="eemts-adm-label">SMTP Host</label>
											<input type="text" id="eemts_smtp_host" name="smtp_host" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['host'] ); ?>" placeholder="smtp.gmail.com">
										</div>
										<div>
											<label for="eemts_smtp_port" class="eemts-adm-label">Port</label>
											<input type="number" id="eemts_smtp_port" name="smtp_port" class="eemts-adm-input" value="<?php echo esc_attr( (string) $mail_cfg['port'] ); ?>" placeholder="587">
										</div>
										<div>
											<label for="eemts_smtp_enc" class="eemts-adm-label">Encryption</label>
											<select id="eemts_smtp_enc" name="smtp_encryption" class="eemts-adm-select">
												<option value="tls" <?php selected( $mail_cfg['encryption'], 'tls' ); ?>>STARTTLS (587)</option>
												<option value="ssl" <?php selected( $mail_cfg['encryption'], 'ssl' ); ?>>SSL/TLS (465)</option>
												<option value="none" <?php selected( $mail_cfg['encryption'], 'none' ); ?>>None (25)</option>
											</select>
										</div>
									</div>

									<div class="eemts-adm-grid-2" style="gap:10px;margin-bottom:14px;">
										<div>
											<label for="eemts-adm-f-smtp_username" class="eemts-adm-label">SMTP Username</label>
											<input id="eemts-adm-f-smtp_username" type="text" name="smtp_username" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['username'] ); ?>" autocomplete="off">
										</div>
										<div>
											<label for="eemts-adm-f-smtp_password" class="eemts-adm-label">SMTP Password / App Password</label>
											<input id="eemts-adm-f-smtp_password" type="password" name="smtp_password" class="eemts-adm-input" value="" placeholder="<?php echo ! empty( $mail_cfg['password'] ) ? '•••••••••••• (Stored Encrypted — leave blank to keep)' : 'Enter SMTP password'; ?>" autocomplete="new-password">
										</div>
									</div>

									<div class="eemts-adm-grid-3" style="gap:10px;margin-bottom:12px;">
										<div>
											<label for="eemts-adm-f-mail_from_name" class="eemts-adm-label">From Name</label>
											<input id="eemts-adm-f-mail_from_name" type="text" name="mail_from_name" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['from_name'] ); ?>">
										</div>
										<div>
											<label for="eemts-adm-f-mail_from_email" class="eemts-adm-label">From Email</label>
											<input id="eemts-adm-f-mail_from_email" type="email" name="mail_from_email" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['from_email'] ); ?>">
										</div>
										<div>
											<label for="eemts-adm-f-mail_reply_to" class="eemts-adm-label">Reply-To Email</label>
											<input id="eemts-adm-f-mail_reply_to" type="email" name="mail_reply_to" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['reply_to'] ); ?>" placeholder="communications@eeworks.org">
										</div>
									</div>

									<div style="margin:14px 0;padding:12px 14px;background:#f7f9fa;border:1px solid #e4e8ec;border-radius:12px;">
										<div style="font-size:12px;font-weight:700;color:#231f20;margin-bottom:8px;">High-Availability Failover &amp; Async Queue (Optional)</div>
										<div class="eemts-adm-grid-3" style="gap:8px;margin-bottom:8px;">
											<div>
												<label for="eemts-adm-f-failover_host" class="eemts-adm-label">Backup SMTP Host</label>
												<input id="eemts-adm-f-failover_host" type="text" name="failover_host" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['failover_host'] ); ?>" placeholder="smtp-relay.brevo.com">
											</div>
											<div>
												<label for="eemts-adm-f-failover_port" class="eemts-adm-label">Backup Port</label>
												<input id="eemts-adm-f-failover_port" type="number" name="failover_port" class="eemts-adm-input" value="<?php echo esc_attr( (string) $mail_cfg['failover_port'] ); ?>">
											</div>
											<div>
												<label for="eemts-adm-f-failover_enc" class="eemts-adm-label">Backup Encryption</label>
												<select id="eemts-adm-f-failover_enc" name="failover_enc" class="eemts-adm-select">
													<option value="tls" <?php selected( $mail_cfg['failover_enc'], 'tls' ); ?>>STARTTLS</option>
													<option value="ssl" <?php selected( $mail_cfg['failover_enc'], 'ssl' ); ?>>SSL/TLS</option>
													<option value="none" <?php selected( $mail_cfg['failover_enc'], 'none' ); ?>>None</option>
												</select>
											</div>
										</div>
										<div class="eemts-adm-grid-2" style="gap:8px;margin-bottom:8px;">
											<div>
												<label for="eemts-adm-f-failover_user" class="eemts-adm-label">Backup Username</label>
												<input id="eemts-adm-f-failover_user" type="text" name="failover_user" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['failover_user'] ); ?>">
											</div>
											<div>
												<label for="eemts-adm-f-failover_pass" class="eemts-adm-label">Backup Password</label>
												<input id="eemts-adm-f-failover_pass" type="password" name="failover_pass" class="eemts-adm-input" value="" placeholder="<?php echo ! empty( $mail_cfg['failover_pass'] ) ? '•••••••••••• (Encrypted — leave blank to keep)' : 'Optional'; ?>" autocomplete="new-password">
											</div>
										</div>
										<label style="display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600;color:#231f20;cursor:pointer;">
											<input type="checkbox" name="async_queue" value="1" <?php checked( ! empty( $mail_cfg['async_queue'] ) ); ?>>
											<span>Queue non-urgent digests &amp; operational notifications in background WP-Cron (Welcome Setup &amp; PIN Reset emails always send immediately)</span>
										</label>
									</div>

									<p class="eemts-adm-help" style="margin-bottom:16px;">For Google Workspace / Gmail, generate a 16-character App Password at <strong>myaccount.google.com/apppasswords</strong>. You can also define <code>EEMTS_SMTP_PASSWORD</code> in <code>wp-config.php</code>.</p>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">Save SMTP Auth Settings</button>
								</form>
							</div>

							<!-- Right: Live SMTP Transport Test Card -->
							<div class="eemts-adm-card">
								<div class="eemts-adm-card-head">
									<div>
										<h3 class="eemts-adm-card-title">Test SMTP Delivery &amp; Socket</h3>
										<p class="eemts-adm-card-sub">Send a live Welcome Setup test email and inspect the real-time SMTP server transcript.</p>
									</div>
								</div>

								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
									<input type="hidden" name="action" value="eemts_test_mail">
									<input type="hidden" name="return_tab" value="mail">
									<input type="hidden" name="template_key" value="welcome">
									<?php wp_nonce_field( 'eemts_test_mail_nonce' ); ?>
									<div class="eemts-adm-field">
										<label for="eemts-adm-f-test_email" class="eemts-adm-label">Recipient Test Email *</label>
										<input id="eemts-adm-f-test_email" type="email" name="test_email" class="eemts-adm-input" value="<?php echo esc_attr( (string) get_option( 'admin_email', '' ) ); ?>" required>
									</div>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary" style="width:100%;">
										<?php self::the_icon( 'send', 'eemts-adm-icon-xs' ); ?>
										<span>Send Live Test Welcome Email</span>
									</button>
								</form>

								<div style="margin-top:18px;padding:14px;background:#f7f9fa;border:1px solid #e4e8ec;border-radius:14px;font-size:12.5px;color:#7b858b;line-height:1.55;">
									<div style="font-weight:700;color:#231f20;margin-bottom:4px;">Active Transport Summary</div>
									<?php if ( $smtp_ready ) : ?>
										<div>Host: <code><?php echo esc_html( $mail_cfg['host'] . ':' . $mail_cfg['port'] . ' (' . strtoupper( $mail_cfg['encryption'] ) . ')' ); ?></code></div>
										<div>Sender: <code><?php echo esc_html( (string) $mail_cfg['from_email'] ); ?></code></div>
									<?php else : ?>
										<div>Currently using default WordPress <code>wp_mail()</code>. Switch to Built-In SMTP for reliable Primary inbox placement.</div>
									<?php endif; ?>
									<div style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
										<a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=logs&log_cat=mail' ) ); ?>" style="color:#003595;font-weight:600;text-decoration:none;">Open Mail Telemetry in System Logs &rarr;</a>
										<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
											<input type="hidden" name="action" value="eemts_probe_smtp">
											<?php wp_nonce_field( 'eemts_probe_smtp_nonce' ); ?>
											<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Test SMTP Socket &amp; EHLO</button>
										</form>
									</div>
								</div>
							</div>
						</div>

						<!-- Mail Outbox & Delivery Log -->
						<div class="eemts-adm-card" style="margin-top:20px;">
							<div class="eemts-adm-card-head">
								<div>
									<h3 class="eemts-adm-card-title">Mail Outbox &amp; Delivery Log (Latest 25)</h3>
									<p class="eemts-adm-card-sub">Track every outbound welcome setup, PIN reset, logistics, governance, and digest email with automatic backoff status and single-step retry.</p>
								</div>
							</div>
							<div class="eemts-adm-table-wrap">
								<table class="eemts-adm-table">
									<thead>
										<tr>
											<th>Sent (Local / Server)</th>
											<th>Template</th>
											<th>Recipient</th>
											<th>Subject</th>
											<th>Status</th>
											<th>Action</th>
										</tr>
									</thead>
									<tbody>
										<?php if ( empty( $mail_logs ) ) : ?>
											<tr><td colspan="6" style="text-align:center;color:#7b858b;padding:20px;">No outbound emails logged yet. Send a test email above to verify delivery.</td></tr>
										<?php else : ?>
											<?php foreach ( $mail_logs as $ml ) : ?>
												<tr>
													<td style="white-space:nowrap;font-size:12px;"><?php echo esc_html( (string) $ml->created_at ); ?></td>
													<td><span class="eemts-adm-pill eemts-adm-pill-neutral"><?php echo esc_html( (string) $ml->template_key ); ?></span></td>
													<td style="font-size:12.5px;"><?php echo esc_html( (string) $ml->recipient_email ); ?></td>
													<td style="font-size:12.5px;"><?php echo esc_html( (string) $ml->subject ); ?><?php if ( ! empty( $ml->error_message ) ) : ?><div style="color:#c22026;font-size:11px;margin-top:2px;"><?php echo esc_html( (string) $ml->error_message ); ?></div><?php endif; ?></td>
													<td>
														<span class="eemts-adm-pill <?php echo 'sent' === $ml->status ? 'eemts-adm-pill-ok' : ( in_array( $ml->status, [ 'queued', 'retrying' ], true ) ? 'eemts-adm-pill-warn' : 'eemts-adm-pill-err' ); ?>">
															<?php echo 'sent' === $ml->status ? 'Delivered (' . (int) $ml->duration_ms . 'ms)' : esc_html( ucfirst( (string) $ml->status ) . ' (Attempt ' . (int) ( $ml->attempts ?? 1 ) . ')' ); ?>
														</span>
													</td>
													<td>
														<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
															<input type="hidden" name="action" value="eemts_retry_mail">
															<input type="hidden" name="mail_log_id" value="<?php echo esc_attr( (string) (int) $ml->id ); ?>">
															<?php wp_nonce_field( 'eemts_retry_mail_nonce' ); ?>
															<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Retry</button>
														</form>
													</td>
												</tr>
											<?php endforeach; ?>
										<?php endif; ?>
									</tbody>
								</table>
							</div>
						</div>

					<?php elseif ( 'templates' === $active_tab ) :
						$tpl_catalog      = EmailTemplate::get_template_catalog();
						$sel_tpl_key      = isset( $_GET['tpl'] ) ? sanitize_key( wp_unslash( $_GET['tpl'] ) ) : 'welcome';
						if ( ! isset( $tpl_catalog[ $sel_tpl_key ] ) ) {
							$sel_tpl_key = 'welcome';
						}
						$saved_tpls       = get_option( EmailTemplate::OPTION_CUSTOM_TEMPLATES, [] );
						if ( ! is_array( $saved_tpls ) ) {
							$saved_tpls = [];
						}
						$cur_custom       = ( isset( $saved_tpls[ $sel_tpl_key ] ) && is_array( $saved_tpls[ $sel_tpl_key ] ) ) ? $saved_tpls[ $sel_tpl_key ] : [];
						$cur_sub_val      = (string) ( $cur_custom['subject'] ?? $tpl_catalog[ $sel_tpl_key ]['subject'] );
						$cur_lead_val     = (string) ( $cur_custom['lead'] ?? $tpl_catalog[ $sel_tpl_key ]['lead'] );
						$cur_callout_val  = (string) ( $cur_custom['callout_body'] ?? ( $tpl_catalog[ $sel_tpl_key ]['callout_body'] ?? '' ) );
						$cur_cta_val      = (string) ( $cur_custom['cta_label'] ?? ( $tpl_catalog[ $sel_tpl_key ]['cta_label'] ?? '' ) );
						$cur_help_val     = (string) ( $cur_custom['help_line'] ?? ( $tpl_catalog[ $sel_tpl_key ]['help_line'] ?? '' ) );
						$custom_count     = count( array_intersect_key( $saved_tpls, $tpl_catalog ) );
						$preview_arr      = EmailTemplate::render_sample( $sel_tpl_key, $current_user->display_name ?: 'Paul Okello', true );
						// Callout text of the sample before custom copy, so the live preview resolves a custom callout like the real email.
						$preview_runtime_callout = EmailTemplate::last_default_callout();
						$preview_catalog_callout = (string) ( $tpl_catalog[ $sel_tpl_key ]['callout_body'] ?? '' );
					?>
						<!-- DEDICATED EMAIL TEMPLATES CONFIGURATION & LIVE STUDIO -->
						<div class="eemts-adm-page-head" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
							<div>
								<h2 class="eemts-adm-page-title">Email Templates</h2>
								<p class="eemts-adm-page-desc">Customize subject lines, lead copy, guidance callouts, action button labels, and support footers across all 10 automated EEMTS emails. <a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=mail' ) ); ?>" style="color:#003595;font-weight:600;text-decoration:none;">Configure SMTP Auth &rarr;</a></p>
							</div>
							<span class="eemts-adm-pill <?php echo $custom_count > 0 ? 'eemts-adm-pill-blue' : 'eemts-adm-pill-neutral'; ?>">
								<?php echo esc_html( $custom_count . ' of ' . count( $tpl_catalog ) . ' Customized' ); ?>
							</span>
						</div>

						<div class="eemts-adm-card">
							<div class="eemts-adm-grid-2" style="gap:24px;align-items:start;">
								<div>
									<div class="eemts-adm-field">
										<label class="eemts-adm-label" for="eemts_tpl_selector">Select System Email Template (10)</label>
										<select id="eemts_tpl_selector" class="eemts-adm-select" onchange="window.location.href='<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=templates&tpl=' ) ); ?>'+encodeURIComponent(this.value);">
											<?php foreach ( $tpl_catalog as $tk => $tmeta ) :
												$is_cust = isset( $saved_tpls[ $tk ] ) && ! empty( $saved_tpls[ $tk ] );
											?>
												<option value="<?php echo esc_attr( $tk ); ?>" <?php selected( $sel_tpl_key, $tk ); ?>><?php echo esc_html( $tmeta['label'] . ' [' . $tmeta['category'] . '] ' . ( $is_cust ? '★ Customized' : '(Default)' ) ); ?></option>
											<?php endforeach; ?>
										</select>
									</div>

									<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" id="eemts_tpl_editor_form">
										<input type="hidden" name="action" value="eemts_save_mail_template">
										<input type="hidden" name="template_key" value="<?php echo esc_attr( $sel_tpl_key ); ?>">
										<?php wp_nonce_field( 'eemts_save_mail_template_nonce' ); ?>

										<div class="eemts-adm-field">
											<label class="eemts-adm-label" for="eemts_tpl_subject_inp">Email Subject Line *</label>
											<input type="text" id="eemts_tpl_subject_inp" name="tpl_subject" class="eemts-adm-input eemts-tpl-bind" value="<?php echo esc_attr( $cur_sub_val ); ?>" required>
										</div>

										<div class="eemts-adm-field">
											<label class="eemts-adm-label" for="eemts_tpl_lead_inp">Primary Body / Lead Message *</label>
											<textarea id="eemts_tpl_lead_inp" name="tpl_lead" rows="3" class="eemts-adm-input eemts-tpl-bind" style="height:auto;padding:10px 12px;" required><?php echo esc_textarea( $cur_lead_val ); ?></textarea>
										</div>

										<div class="eemts-adm-field">
											<label class="eemts-adm-label" for="eemts_tpl_callout_inp">Callout / Security &amp; Guidance Note (Optional)</label>
											<textarea id="eemts_tpl_callout_inp" name="tpl_callout" rows="2" class="eemts-adm-input eemts-tpl-bind" style="height:auto;padding:10px 12px;" placeholder="Optional highlighted guidance box..."><?php echo esc_textarea( $cur_callout_val ); ?></textarea>
										</div>

										<div class="eemts-adm-grid-2" style="gap:10px;margin-bottom:12px;">
											<div>
												<label class="eemts-adm-label" for="eemts_tpl_cta_inp">Action Button Label</label>
												<input type="text" id="eemts_tpl_cta_inp" name="tpl_cta" class="eemts-adm-input eemts-tpl-bind" value="<?php echo esc_attr( $cur_cta_val ); ?>">
											</div>
											<div>
												<label class="eemts-adm-label" for="eemts_tpl_help_inp">Support / Help Footer Line</label>
												<input type="text" id="eemts_tpl_help_inp" name="tpl_help" class="eemts-adm-input eemts-tpl-bind" value="<?php echo esc_attr( $cur_help_val ); ?>">
											</div>
										</div>

										<div style="margin-bottom:14px;padding:10px 12px;background:#f8fafc;border:1px solid #e4e8ec;border-radius:10px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
											<span style="font-size:11.5px;font-weight:700;color:#4b5563;">Insert Merge Tag:</span>
											<?php foreach ( array_map( 'trim', explode( ',', (string) $tpl_catalog[ $sel_tpl_key ]['placeholders'] ) ) as $mtag ) : ?>
												<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm eemts-insert-merge-tag" data-tag="<?php echo esc_attr( $mtag ); ?>" style="padding:2px 8px;font-size:11px;font-family:monospace;"><?php echo esc_html( $mtag ); ?></button>
											<?php endforeach; ?>
										</div>

										<div style="display:flex;gap:10px;flex-wrap:wrap;">
											<button type="submit" name="tpl_op" value="save" class="eemts-adm-btn eemts-adm-btn-primary">Save Template Copy</button>
											<button type="submit" name="tpl_op" value="reset" formnovalidate class="eemts-adm-btn eemts-adm-btn-outline" onclick="return confirm('Reset this template back to its default EEMTS copy?');">Reset to Default</button>
										</div>
									</form>

									<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin-top:16px;padding-top:14px;border-top:1px solid #e4e8ec;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
										<input type="hidden" name="action" value="eemts_test_mail">
										<input type="hidden" name="return_tab" value="templates">
										<input type="hidden" name="template_key" value="<?php echo esc_attr( $sel_tpl_key ); ?>">
										<?php wp_nonce_field( 'eemts_test_mail_nonce' ); ?>
										<input type="email" name="test_email" class="eemts-adm-input" style="flex:1;min-width:200px;" value="<?php echo esc_attr( (string) get_option( 'admin_email', '' ) ); ?>" required>
										<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline">
											<?php self::the_icon( 'send', 'eemts-adm-icon-xs' ); ?>
											<span>Send Live Test</span>
										</button>
									</form>
								</div>

								<div>
									<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
										<div style="font-size:12px;font-weight:700;color:#7b858b;">Subject: <span id="eemts_tpl_live_subj" style="color:#231f20;"><?php echo esc_html( $preview_arr['subject'] ); ?></span></div>
										<div style="display:flex;gap:5px;flex-wrap:wrap;">
											<button type="button" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm" id="eemts_prev_html_btn" style="padding:3px 9px;font-size:11px;">HTML</button>
											<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="eemts_prev_text_btn" style="padding:3px 9px;font-size:11px;">Plain Text</button>
											<button type="button" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm" id="eemts_prev_desk_btn" style="padding:3px 9px;font-size:11px;">Desktop</button>
											<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="eemts_prev_mob_btn" style="padding:3px 9px;font-size:11px;">Mobile</button>
											<button type="button" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm" id="eemts_prev_light_btn" style="padding:3px 9px;font-size:11px;">Light</button>
											<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="eemts_prev_dark_btn" style="padding:3px 9px;font-size:11px;">Dark</button>
											<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="eemts_prev_copy_btn" style="padding:3px 9px;font-size:11px;">Copy</button>
										</div>
									</div>
									<div id="eemts_tpl_preview_stage" style="display:flex;justify-content:center;background:#eef2f6;border:1px solid #e4e8ec;border-radius:14px;padding:10px;transition:background-color 0.2s ease;">
										<iframe id="eemts_tpl_preview_frame" srcdoc="<?php echo esc_attr( $preview_arr['html'] ); ?>" style="width:100%;max-width:100%;height:540px;border:0;border-radius:10px;background:#f3f5f7;transition:max-width 0.22s ease;" title="Email Template Live Preview"></iframe>
										<pre id="eemts_tpl_preview_text" style="display:none;width:100%;height:540px;margin:0;padding:16px;overflow:auto;background:#ffffff;border-radius:10px;font-size:12.5px;line-height:1.6;color:#231f20;white-space:pre-wrap;"><?php echo esc_html( $preview_arr['text'] ); ?></pre>
									</div>
									<script>
									(function(){
										var frame = document.getElementById('eemts_tpl_preview_frame');
										var textPre = document.getElementById('eemts_tpl_preview_text');
										var stageBox = document.getElementById('eemts_tpl_preview_stage');
										var subInp = document.getElementById('eemts_tpl_subject_inp');
										var leadInp = document.getElementById('eemts_tpl_lead_inp');
										var calloutInp = document.getElementById('eemts_tpl_callout_inp');
										var ctaInp = document.getElementById('eemts_tpl_cta_inp');
										var helpInp = document.getElementById('eemts_tpl_help_inp');
										var subLbl = document.getElementById('eemts_tpl_live_subj');
										var lightBtn = document.getElementById('eemts_prev_light_btn');
										var darkBtn = document.getElementById('eemts_prev_dark_btn');
										var deskBtn = document.getElementById('eemts_prev_desk_btn');
										var mobBtn = document.getElementById('eemts_prev_mob_btn');
										var htmlBtn = document.getElementById('eemts_prev_html_btn');
										var textBtn = document.getElementById('eemts_prev_text_btn');
										var copyBtn = document.getElementById('eemts_prev_copy_btn');
										var lastFocusedField = leadInp;
										var currentDark = false;
										var currentMode = 'html';
										// The frame starts with the server's real render (HTML and plain text); the editor
										// fields only take over once one of them is edited.
										var dirty = false;
										var runtimeCallout = <?php echo wp_json_encode( $preview_runtime_callout ); ?>;
										var catalogCallout = <?php echo wp_json_encode( $preview_catalog_callout ); ?>;
										var schemeRules = null;

										[subInp, leadInp, calloutInp, ctaInp, helpInp].forEach(function(el){
											if (el) el.addEventListener('focus', function(){ lastFocusedField = el; });
										});

										var sampleMap = {
											'{{first_name}}': <?php echo wp_json_encode( explode( ' ', trim( (string) ( $current_user->display_name ?: 'Paul' ) ) )[0] ); ?>,
											'{{scope_name}}': 'Uganda',
											'{{role_name}}': 'National Director',
											'{{continent_name}}': 'Africa',
											'{{nation_name}}': 'Uganda',
											'{{nd_name}}': <?php echo wp_json_encode( (string) ( $current_user->display_name ?: 'Paul Okello' ) ); ?>,
											'{{year}}': <?php echo wp_json_encode( (string) gmdate( 'Y' ) ); ?>,
											'{{programs_list}}': 'Hope for Kids, Classic EE, XEE®',
											'{{req_code}}': 'HFK-84A2C1',
											'{{program_name}}': 'Hope for Kids',
											'{{requester_name}}': 'Sarah Namukasa',
											'{{material_label}}': 'Activity Book (AB)',
											'{{language}}': 'English (US)',
											'{{quantity}}': '500',
											'{{copies}}': '500 copies',
											'{{status_label}}': <?php echo wp_json_encode( 'record_deletion' === $sel_tpl_key ? 'approved' : 'In Production' ); ?>,
											'{{pathway_label}}': 'Continental Hub Shipment',
											'{{manager_name}}': 'Continental HFK Manager',
											'{{record_type}}': 'implementation',
											'{{record_code}}': 'IMP-UGA-102',
											'{{host_or_church}}': 'Grace Community Church',
											'{{actor_name}}': <?php echo wp_json_encode( (string) ( $current_user->display_name ?: 'Paul Okello' ) ); ?>,
											'{{zone_name}}': 'Kampala',
											'{{outcome_summary}}': '48 Children Graduated',
											'{{overdue_count}}': '2',
											'{{missing_stories}}': '1',
											'{{ongoing_count}}': '14',
											'{{overdue_text}}': '2 classes to graduate',
											'{{stories_text}}': '1 story to add',
											'{{commenter_name}}': 'Sarah Namukasa',
											'{{story_title}}': 'Three children shared the Gospel at home',
											'{{story_url}}': '#story/implementation/IMP-UGA-102/41',
											'{{category}}': 'Mail',
											'{{site_host}}': <?php echo wp_json_encode( wp_parse_url( home_url(), PHP_URL_HOST ) ?: 'Portal' ); ?>,
											'{{timestamp_local}}': <?php echo wp_json_encode( EmailTemplate::format_local_timestamp( 'Uganda' ) ); ?>,
											'{{portal_url}}': <?php echo wp_json_encode( class_exists( '\EEMTS\Pwa\PwaHandler' ) ? \EEMTS\Pwa\PwaHandler::get_portal_url() : home_url( '/eemts-portal/' ) ); ?>,
											'{{admin_url}}': <?php echo wp_json_encode( admin_url( 'admin.php?page=eemts-dashboard&tab=logs' ) ); ?>
										};
										function applyVars(str){
											var out = String(str || '');
											Object.keys(sampleMap).forEach(function(k){ out = out.split(k).join(sampleMap[k]); });
											return out;
										}
										function getFrameDoc(){
											if (!frame) return null;
											return frame.contentDocument || (frame.contentWindow && frame.contentWindow.document) || null;
										}
										// Light/Dark preview: switch the email's own @media (prefers-color-scheme:dark)
										// rules on or off, so the preview always matches what mail apps get.
										function colorSchemeRules(doc){
											if (schemeRules) return schemeRules;
											var found = [];
											Array.prototype.forEach.call(doc.styleSheets || [], function(sheet){
												var rules;
												try { rules = sheet.cssRules; } catch (e) { return; }
												Array.prototype.forEach.call(rules || [], function(rule){
													if (rule.media && /prefers-color-scheme\s*:\s*dark/.test(rule.media.mediaText || '')) found.push(rule);
												});
											});
											schemeRules = found;
											return found;
										}
										function applyForcedTheme(dark){
											currentDark = Boolean(dark);
											var doc = getFrameDoc();
											if (doc) {
												colorSchemeRules(doc).forEach(function(rule){
													try { rule.media.mediaText = currentDark ? 'all' : 'not all'; } catch (e) {}
												});
											}
											if (stageBox) stageBox.style.backgroundColor = currentDark ? '#0f172a' : '#eef2f6';
											if (textPre) {
												textPre.style.backgroundColor = currentDark ? '#131c31' : '#ffffff';
												textPre.style.color = currentDark ? '#f1f5f9' : '#231f20';
											}
											if (lightBtn) lightBtn.className = currentDark ? 'eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm' : 'eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm';
											if (darkBtn) darkBtn.className = currentDark ? 'eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm' : 'eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm';
										}
										// Same rules as EmailTemplate::resolve_callout(): runtime text (notes, guidance,
										// reasons) is never dropped by custom copy.
										function resolveCallout(custom){
											custom = String(custom || '');
											var rt = String(runtimeCallout || '');
											var isRuntime = rt.trim() !== '' && rt.trim() !== String(catalogCallout || '').trim();
											if (!isRuntime) return custom.split('{{runtime_callout}}').join(rt);
											if (custom.trim() === '' || custom.trim() === String(catalogCallout || '').trim()) return rt;
											if (custom.indexOf('{{runtime_callout}}') !== -1) return custom.split('{{runtime_callout}}').join(rt);
											return custom.replace(/\s+$/, '') + '\n\n' + rt;
										}
										function shown(el){
											for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
												if (n.style && n.style.display === 'none') return false;
											}
											return true;
										}
										function txt(el){ return el ? String(el.textContent || '').trim() : ''; }
										// Plain-text version built from the rendered email, in the same order and format as
										// the text part EmailTemplate sends (detail rows included).
										function textFromDoc(doc, subject){
											var out = [];
											out.push(txt(doc.querySelector('.eemts-mail-heading')) + '\n\n');
											var lead = doc.querySelector('.eemts-mail-heading + .eemts-mail-text');
											if (lead) out.push(txt(lead) + '\n\n');
											var rows = '';
											doc.querySelectorAll('.eemts-mail-row-lbl').forEach(function(lbl){
												rows += txt(lbl) + ': ' + txt(lbl.nextElementSibling) + '\n';
											});
											if (rows) out.push(rows + '\n');
											var call = doc.querySelector('.eemts-mail-callout');
											if (call && shown(call)) {
												var cTitle = call.querySelector('.eemts-mail-callout-title');
												var cBody = call.querySelector('.eemts-mail-text');
												if (txt(cBody)) out.push((txt(cTitle) ? txt(cTitle) + ':\n' : '') + String(cBody.textContent || '') + '\n\n');
											}
											var cta = doc.querySelector('a.eemts-mail-cta');
											if (cta && shown(cta) && txt(cta)) out.push(txt(cta) + ': ' + (cta.getAttribute('href') || '') + '\n\n');
											var help = doc.querySelector('.eemts-mail-help');
											if (help && shown(help) && txt(help)) out.push(txt(help) + '\n\n');
											var foot = doc.querySelectorAll('.eemts-mail-footerband p');
											if (foot.length) out.push('--\n' + Array.prototype.map.call(foot, txt).join('\n') + '\n');
											return 'Subject: ' + subject + '\n\n' + out.join('');
										}
										function syncLive(){
											var sVal = subInp ? applyVars(subInp.value) : '';
											var lVal = leadInp ? applyVars(leadInp.value) : '';
											var cVal = calloutInp ? applyVars(resolveCallout(calloutInp.value)) : '';
											var bVal = ctaInp ? applyVars(ctaInp.value) : '';
											var hVal = helpInp ? applyVars(helpInp.value) : '';

											if (subLbl) subLbl.textContent = sVal;
											var doc = getFrameDoc();
											if (doc) {
												var pEl = doc.querySelector('.eemts-mail-heading + .eemts-mail-text');
												if (pEl) pEl.textContent = lVal;

												var callCell = doc.querySelector('.eemts-mail-callout');
												if (cVal.trim() !== '') {
													if (callCell) {
														callCell.closest('table').style.display = '';
														var callTxt = callCell.querySelector('.eemts-mail-text');
														if (callTxt) callTxt.textContent = cVal;
													} else if (pEl) {
														var tbl = doc.createElement('table');
														tbl.setAttribute('role', 'presentation');
														tbl.setAttribute('width', '100%');
														tbl.style.margin = '0 0 24px';
														tbl.innerHTML = '<tr><td align="left" class="eemts-mail-callout" style="background-color:#ffffff;border:1px solid #e4e8ec;border-radius:12px;padding:16px 20px;"><div class="eemts-mail-text" style="font-size:14px;line-height:1.6;color:#231f20;white-space:pre-line;"></div></td></tr>';
														tbl.querySelector('.eemts-mail-text').textContent = cVal;
														// Same place as EmailTemplate::render_layout(): after the details list, before the button.
														var ctaSpot = doc.querySelector('.eemts-mail-cta-wrap');
														var detailsSpot = doc.querySelector('.eemts-mail-details');
														if (ctaSpot) ctaSpot.insertAdjacentElement('beforebegin', tbl);
														else (detailsSpot || pEl).insertAdjacentElement('afterend', tbl);
													}
												} else if (callCell) {
													callCell.closest('table').style.display = 'none';
												}

												var ctaEl = doc.querySelector('a.eemts-mail-cta');
												if (ctaEl) {
													var ctaWrap = ctaEl.closest('.eemts-mail-cta-wrap') || ctaEl.parentElement;
													if (bVal.trim() !== '') {
														ctaWrap.style.display = '';
														ctaEl.textContent = bVal;
													} else {
														ctaWrap.style.display = 'none';
													}
												}

												var helpEl = doc.querySelector('.eemts-mail-help');
												if (hVal.trim() !== '') {
													if (helpEl) {
														helpEl.closest('table').style.display = '';
														helpEl.textContent = hVal;
													} else {
														var mainTd = doc.querySelector('.eemts-mail-heading') && doc.querySelector('.eemts-mail-heading').parentElement;
														if (mainTd) {
															var hTbl = doc.createElement('table');
															hTbl.setAttribute('role', 'presentation');
															hTbl.setAttribute('width', '100%');
															hTbl.style.cssText = 'margin:0;';
															hTbl.innerHTML = '<tr><td align="left"><p class="eemts-mail-muted eemts-mail-help" style="margin:0;font-size:14px;line-height:1.6;color:#5f686d;"></p></td></tr>';
															hTbl.querySelector('.eemts-mail-help').textContent = hVal;
															mainTd.appendChild(hTbl);
														}
													}
												} else if (helpEl) {
													helpEl.closest('table').style.display = 'none';
												}
											}
											if (textPre && doc) {
												textPre.textContent = textFromDoc(doc, sVal);
											}
										}
										function markDirty(){ dirty = true; syncLive(); }

										if (frame) {
											frame.addEventListener('load', function(){
												schemeRules = null;
												applyForcedTheme(currentDark);
												if (dirty) syncLive();
											});
										}
										if (getFrameDoc() && getFrameDoc().readyState === 'complete') applyForcedTheme(currentDark);

										document.querySelectorAll('.eemts-tpl-bind').forEach(function(inp){
											inp.addEventListener('input', markDirty);
										});
										document.querySelectorAll('.eemts-insert-merge-tag').forEach(function(btn){
											btn.addEventListener('click', function(){
												var t = btn.getAttribute('data-tag') || '';
												var target = lastFocusedField || leadInp;
												if (!target || !t) return;
												var start = target.selectionStart || target.value.length;
												target.value = target.value.slice(0, start) + t + target.value.slice(start);
												target.focus();
												markDirty();
											});
										});
										if (lightBtn) lightBtn.addEventListener('click', function(){ applyForcedTheme(false); });
										if (darkBtn) darkBtn.addEventListener('click', function(){ applyForcedTheme(true); });
										if (deskBtn) deskBtn.addEventListener('click', function(){
											if (frame) frame.style.maxWidth = '100%';
											deskBtn.className = 'eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm';
											if (mobBtn) mobBtn.className = 'eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm';
										});
										if (mobBtn) mobBtn.addEventListener('click', function(){
											if (frame) frame.style.maxWidth = '375px';
											mobBtn.className = 'eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm';
											if (deskBtn) deskBtn.className = 'eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm';
										});
										if (htmlBtn) htmlBtn.addEventListener('click', function(){
											currentMode = 'html';
											if (frame) frame.style.display = 'block';
											if (textPre) textPre.style.display = 'none';
											htmlBtn.className = 'eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm';
											if (textBtn) textBtn.className = 'eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm';
										});
										if (textBtn) textBtn.addEventListener('click', function(){
											currentMode = 'text';
											if (dirty) syncLive();
											if (frame) frame.style.display = 'none';
											if (textPre) textPre.style.display = 'block';
											textBtn.className = 'eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm';
											if (htmlBtn) htmlBtn.className = 'eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm';
										});
										if (copyBtn) copyBtn.addEventListener('click', function(){
											if (dirty) syncLive();
											var doc = getFrameDoc();
											var payload = currentMode === 'text'
												? (textPre ? textPre.textContent : '')
												: (doc && doc.documentElement ? '<!DOCTYPE html>' + doc.documentElement.outerHTML : '');
											if (!payload || !navigator.clipboard) return;
											navigator.clipboard.writeText(payload).then(function(){
												var orig = copyBtn.textContent;
												copyBtn.textContent = 'Copied!';
												setTimeout(function(){ copyBtn.textContent = orig; }, 1400);
											}).catch(function(){});
										});
									})();
									</script>
								</div>
							</div>
						</div>

					<?php elseif ( 'translation' === $active_tab ) :
						$cur_provider     = (string) get_option( Translator::OPTION_PROVIDER, 'gemini' );
						$cur_gem_model    = (string) get_option( Translator::OPTION_GEMINI_MODEL, Translator::DEFAULT_GEMINI_MODEL );
						if ( '' === trim( $cur_gem_model ) ) {
							$cur_gem_model = Translator::DEFAULT_GEMINI_MODEL;
						}
						$cur_ollama_url   = (string) get_option( Translator::OPTION_OLLAMA_URL, '' );
						$cur_ollama_mod   = (string) get_option( Translator::OPTION_OLLAMA_MODEL, 'qwen3:14b' );
						$cur_glossary     = (string) get_option( Translator::OPTION_GLOSSARY, Translator::get_default_glossary() );
						$cur_sys_prompt   = (string) get_option( Translator::OPTION_SYSTEM_PROMPT, Translator::get_default_system_prompt() );
						$cache_count      = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->prefix}eemts_translation_cache" );
						$official_entries = Translator::get_official_glossary_entries();
					?>
						<div class="eemts-adm-page-head">
							<div>
								<h2 class="eemts-adm-page-title">LLM Translation &amp; EE Glossary</h2>
								<p class="eemts-adm-page-desc">Real-time 9-language translation backed by permanent MySQL caching (<strong><?php echo esc_html( number_format_i18n( $cache_count ) ); ?></strong> cached entries) and <strong><?php echo esc_html( (string) count( $official_entries ) ); ?></strong> official EEI Glossary terms.</p>
							</div>
							<div style="display:flex;gap:8px;flex-wrap:wrap;">
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
									<input type="hidden" name="action" value="eemts_test_translation">
									<?php wp_nonce_field( 'eemts_test_translation_nonce' ); ?>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-soft eemts-adm-btn-sm">Test Live Translation</button>
								</form>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
									<input type="hidden" name="action" value="eemts_reset_glossary">
									<?php wp_nonce_field( 'eemts_reset_glossary_nonce' ); ?>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" onclick="return confirm('Reset EE Protected Glossary to the latest official EEI Reference (<?php echo esc_attr( (string) count( $official_entries ) ); ?> terms)?');">Reset Glossary to EEI Reference</button>
								</form>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
									<input type="hidden" name="action" value="eemts_clear_trans_cache">
									<?php wp_nonce_field( 'eemts_clear_trans_cache_nonce' ); ?>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" onclick="return confirm('Flush all cached translations?');">Flush Cache (<?php echo esc_html( (string) $cache_count ); ?>)</button>
								</form>
							</div>
						</div>

						<div class="eemts-adm-card">
							<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
								<input type="hidden" name="action" value="eemts_save_translation">
								<?php wp_nonce_field( 'eemts_save_translation_nonce' ); ?>

								<div class="eemts-adm-grid-2" style="margin-bottom:16px;">
									<div>
										<label for="eemts-adm-f-translate_provider" class="eemts-adm-label">Translation Engine</label>
										<select id="eemts-adm-f-translate_provider" name="translate_provider" class="eemts-adm-select">
											<option value="gemini" <?php selected( $cur_provider, 'gemini' ); ?>>Gemini LLM (Google AI Studio — Recommended)</option>
											<option value="google_v2" <?php selected( $cur_provider, 'google_v2' ); ?>>Google Cloud Translation API v2</option>
											<option value="ollama" <?php selected( $cur_provider, 'ollama' ); ?>>Self-Hosted Ollama / OpenAI-Compatible Endpoint</option>
										</select>
									</div>
									<div>
										<label for="eemts-adm-f-translate_api_key" class="eemts-adm-label">API Key (Gemini or Google Cloud)</label>
										<input id="eemts-adm-f-translate_api_key" type="password" name="translate_api_key" class="eemts-adm-input" value="" autocomplete="new-password" placeholder="<?php echo esc_attr( self::secret_placeholder( Crypto::get_secret_option( Translator::OPTION_API_KEY, 'EEMTS_TRANSLATE_API_KEY' ), 'AIza... (encrypted at rest)' ) ); ?>">
										<label style="display:block;margin-top:6px;font-size:12.5px;"><input type="checkbox" name="translate_api_key_clear" value="1"> Clear saved value</label>
									</div>
								</div>

								<div class="eemts-adm-grid-3" style="margin-bottom:16px;">
									<div>
										<label for="eemts-adm-f-gemini_model" class="eemts-adm-label">Gemini Model</label>
										<input id="eemts-adm-f-gemini_model" type="text" name="gemini_model" class="eemts-adm-input" value="<?php echo esc_attr( $cur_gem_model ); ?>">
									</div>
									<div>
										<label for="eemts-adm-f-ollama_url" class="eemts-adm-label">Ollama Endpoint URL</label>
										<input id="eemts-adm-f-ollama_url" type="url" name="ollama_url" class="eemts-adm-input" value="<?php echo esc_attr( $cur_ollama_url ); ?>" placeholder="http://your-vps:11434/v1/chat/completions">
									</div>
									<div>
										<label for="eemts-adm-f-ollama_model" class="eemts-adm-label">Ollama Model</label>
										<input id="eemts-adm-f-ollama_model" type="text" name="ollama_model" class="eemts-adm-input" value="<?php echo esc_attr( $cur_ollama_mod ); ?>" placeholder="qwen3:14b">
									</div>
								</div>

								<div class="eemts-adm-field">
									<label for="eemts-adm-f-ee_glossary" class="eemts-adm-label">EE Protected Terminology Glossary (<?php echo esc_html( (string) count( $official_entries ) ); ?> Official EEI Rules Active)</label>
									<textarea id="eemts-adm-f-ee_glossary" name="ee_glossary" rows="8" class="eemts-adm-textarea is-code"><?php echo esc_textarea( $cur_glossary ); ?></textarea>
									<p class="eemts-adm-help">Enforces official EEI terminology across all 9 portal languages (e.g., <code>Dr. D. James Kennedy</code>, <code>1962</code> / <code>1972</code>, <code>OJT</code>, <code>Clinic</code>, <code>XEE®</code>, <code>HFK</code>, <code>DC</code>, <code>SYF</code>, <code>EE4G</code>, <code>DR Congo-East</code> / <code>DR Congo-West</code>).</p>
								</div>

								<div class="eemts-adm-field">
									<label for="eemts-adm-f-ee_system_prompt" class="eemts-adm-label">EE LLM System Prompt</label>
									<textarea id="eemts-adm-f-ee_system_prompt" name="ee_system_prompt" rows="5" class="eemts-adm-textarea is-code"><?php echo esc_textarea( $cur_sys_prompt ); ?></textarea>
								</div>

								<div style="margin-top:18px;">
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">Save Translation &amp; Glossary Settings</button>
								</div>
							</form>
						</div>

						<!-- Searchable Official EEI Translation Glossary Reference -->
						<div class="eemts-adm-card" style="margin-top:20px;">
							<div class="eemts-adm-card-head" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
								<div>
									<h3 class="eemts-adm-card-title">Official EEI Translation Glossary Reference (<?php echo esc_html( (string) count( $official_entries ) ); ?> Terms)</h3>
									<p class="eemts-adm-card-sub">Authoritative English reference for translators, reviewers, and LLM translation prompts.</p>
								</div>
								<div style="display:flex;gap:8px;flex-wrap:wrap;">
									<input type="search" id="eemts_gloss_search" class="eemts-adm-input" style="min-width:220px;" placeholder="Search EE term, acronym, or guidance...">
									<select id="eemts_gloss_cat_filter" class="eemts-adm-select" style="width:auto;">
										<option value="">All Categories</option>
										<?php
										$g_cats = array_values( array_unique( array_map( static fn( $e ) => $e['category'], $official_entries ) ) );
										foreach ( $g_cats as $gc ) :
										?>
											<option value="<?php echo esc_attr( strtolower( $gc ) ); ?>"><?php echo esc_html( $gc ); ?></option>
										<?php endforeach; ?>
									</select>
								</div>
							</div>
							<div class="eemts-adm-table-wrap" style="max-height:420px;overflow-y:auto;">
								<table class="eemts-adm-table" id="eemts_gloss_ref_table">
									<thead><tr><th>English Term</th><th>Short Form</th><th>Category</th><th>Meaning &amp; Translation Guidance</th></tr></thead>
									<tbody>
										<?php foreach ( $official_entries as $ge ) : ?>
											<tr class="eemts-gloss-row"
												data-search="<?php echo esc_attr( strtolower( $ge['term'] . ' ' . $ge['short'] . ' ' . $ge['category'] . ' ' . $ge['guidance'] ) ); ?>"
												data-cat="<?php echo esc_attr( strtolower( $ge['category'] ) ); ?>">
												<td><strong><?php echo esc_html( $ge['term'] ); ?></strong></td>
												<td><?php echo '—' !== $ge['short'] && '' !== $ge['short'] ? '<span class="eemts-adm-pill eemts-adm-pill-blue">' . esc_html( $ge['short'] ) . '</span>' : '<span style="color:#7b858b;">&mdash;</span>'; ?></td>
												<td style="font-size:12px;color:#7b858b;white-space:nowrap;"><?php echo esc_html( $ge['category'] ); ?></td>
												<td style="font-size:12.5px;line-height:1.5;"><?php echo esc_html( $ge['guidance'] ); ?></td>
											</tr>
										<?php endforeach; ?>
									</tbody>
								</table>
							</div>
						</div>

						<script>
						(function(){
							var gSearch = document.getElementById('eemts_gloss_search');
							var gCat = document.getElementById('eemts_gloss_cat_filter');
							function filterGlossary(){
								var q = (gSearch ? gSearch.value : '').toLowerCase().trim();
								var c = (gCat ? gCat.value : '').toLowerCase().trim();
								document.querySelectorAll('#eemts_gloss_ref_table tbody .eemts-gloss-row').forEach(function(tr){
									var hay = tr.getAttribute('data-search') || '';
									var cat = tr.getAttribute('data-cat') || '';
									tr.style.display = ((!q || hay.indexOf(q) !== -1) && (!c || cat === c)) ? '' : 'none';
								});
							}
							if (gSearch) gSearch.addEventListener('input', filterGlossary);
							if (gCat) gCat.addEventListener('change', filterGlossary);
						})();
						</script>

					<?php elseif ( 'backup' === $active_tab ) :
						$bk_stats = DriveBackupWorker::get_backup_status_summary();
					?>
						<div class="eemts-adm-page-head" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
							<div>
								<h2 class="eemts-adm-page-title">Cloud Backup &amp; Active Google Drive Archive</h2>
								<p class="eemts-adm-page-desc">Connected bidirectionally to your active Google Drive story archive so retrieved folders, locations, and media files are reused without duplication.</p>
							</div>
							<span class="eemts-adm-pill <?php echo $bk_stats['connected'] ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>">
								<?php echo $bk_stats['connected'] ? 'Connected to Active Drive' : 'Service Account Needed'; ?>
							</span>
						</div>

						<div class="eemts-adm-grid-4" style="margin-bottom:20px;">
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'folder-check', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-blue">Deduplicated</span></div>
								<div class="eemts-adm-kpi-val"><?php echo esc_html( number_format_i18n( $bk_stats['linkedStories'] ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Linked Drive Story Folders</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'image', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-ok">Synced</span></div>
								<div class="eemts-adm-kpi-val"><?php echo esc_html( number_format_i18n( $bk_stats['syncedMedia'] ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Mirrored Photos &amp; Videos</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'clock', 'eemts-adm-icon-md' ); ?></div>
								<div class="eemts-adm-kpi-val"><?php echo esc_html( number_format_i18n( $bk_stats['pendingMedia'] ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Pending Local Media</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'hard-drive', 'eemts-adm-icon-md' ); ?></div>
								<div class="eemts-adm-kpi-val" style="font-size:0.95rem;word-break:break-all;"><?php echo esc_html( $bk_stats['masterFolderId'] ?: 'Not Set' ); ?></div>
								<div class="eemts-adm-kpi-lbl">Connected Master Folder ID</div>
							</div>
						</div>

						<div class="eemts-adm-card">
							<div class="eemts-adm-card-head" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
								<div>
									<h3 class="eemts-adm-card-title">Google Drive Archive Connection &amp; Deduplication Controls</h3>
									<p class="eemts-adm-card-sub">
										<?php if ( '' !== $bk_stats['serviceEmail'] ) : ?>
											Service Account: <code><?php echo esc_html( $bk_stats['serviceEmail'] ); ?></code> (share your Master Drive Folder with Editor access).
										<?php else : ?>
											Paste your Google Service Account JSON below to enable bidirectional zero-duplicate mirroring.
										<?php endif; ?>
									</p>
								</div>
								<div style="display:flex;gap:8px;flex-wrap:wrap;">
									<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
										<input type="hidden" name="action" value="eemts_drive_test_hierarchy">
										<?php wp_nonce_field( 'eemts_drive_test_hierarchy_nonce' ); ?>
										<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">
											<?php self::the_icon( 'shield-check', 'eemts-adm-icon-xs' ); ?>
											<span>Verify Drive Connection &amp; Hierarchy</span>
										</button>
									</form>
									<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
										<input type="hidden" name="action" value="eemts_drive_backfill_authors">
										<?php wp_nonce_field( 'eemts_drive_backfill_authors_nonce' ); ?>
										<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">
											<?php self::the_icon( 'user-check', 'eemts-adm-icon-xs' ); ?>
											<span>Map Story Authors from Text Files</span>
										</button>
									</form>
									<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
										<input type="hidden" name="action" value="eemts_drive_discover">
										<?php wp_nonce_field( 'eemts_drive_discover_nonce' ); ?>
										<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">
											<?php self::the_icon( 'link', 'eemts-adm-icon-xs' ); ?>
											<span>Connect &amp; Deduplicate Existing Archive</span>
										</button>
									</form>
									<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
										<input type="hidden" name="action" value="eemts_drive_sync_now">
										<?php wp_nonce_field( 'eemts_drive_sync_now_nonce' ); ?>
										<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">
											<?php self::the_icon( 'refresh-cw', 'eemts-adm-icon-xs' ); ?>
											<span>Sync Pending Stories Now</span>
										</button>
									</form>
								</div>
							</div>

							<div style="background:#f8fafd;border:1px solid #e4e8ec;border-radius:12px;padding:12px 14px;margin-bottom:16px;font-size:12.5px;">
								<div style="font-weight:700;color:#003595;margin-bottom:4px;">Universal Google Drive Story Storage Hierarchy (Active)</div>
								<code>Master Folder &rarr; Continent &rarr; Region (where applicable) &rarr; Nation &rarr; Training Program &rarr; {EVENT_CODE} - {YYYY-MM-DD}</code>
							</div>

							<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
								<input type="hidden" name="action" value="eemts_save_drive">
								<?php wp_nonce_field( 'eemts_save_drive_nonce' ); ?>

								<div class="eemts-adm-field">
									<label style="display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:600;cursor:pointer;">
										<input type="checkbox" name="drive_enabled" value="1" <?php checked( $bk_stats['enabled'] ); ?>>
										<span>Enable background Google Drive mirroring (reuses existing story &amp; event folders without duplicating locations)</span>
									</label>
								</div>

								<div class="eemts-adm-field">
									<label for="eemts-adm-f-master_folder_id" class="eemts-adm-label">Master Google Drive Folder ID (Active Story Archive)</label>
									<input id="eemts-adm-f-master_folder_id" type="text" name="master_folder_id" class="eemts-adm-input" value="<?php echo esc_attr( $bk_stats['masterFolderId'] ); ?>">
								</div>

								<div class="eemts-adm-field">
									<label for="eemts-adm-f-service_json" class="eemts-adm-label">Google Service Account JSON</label>
									<?php $sa_json_saved = Crypto::get_secret_option( DriveBackupWorker::OPTION_SERVICE_JSON, 'EEMTS_DRIVE_SERVICE_JSON' ); ?>
									<textarea id="eemts-adm-f-service_json" name="service_json" rows="6" class="eemts-adm-textarea is-code" placeholder="<?php echo esc_attr( self::service_json_placeholder( $sa_json_saved ) ); ?>"></textarea>
										<label style="display:block;margin-top:6px;font-size:12.5px;"><input type="checkbox" name="service_json_clear" value="1"> Clear saved value</label>
									<p class="eemts-adm-help">Encrypted at rest (AES-256-CBC). Optionally set <code>EEMTS_DRIVE_SERVICE_JSON</code> in <code>wp-config.php</code>.</p>
								</div>

								<div style="margin-top:18px;">
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">Save Cloud Backup Settings</button>
								</div>
							</form>
						</div>

					<?php elseif ( 'logs' === $active_tab ) :
						$log_level    = isset( $_GET['log_level'] ) ? strtoupper( sanitize_text_field( wp_unslash( $_GET['log_level'] ) ) ) : '';
						$log_cat      = isset( $_GET['log_cat'] ) ? sanitize_key( wp_unslash( $_GET['log_cat'] ) ) : 'all';
						$log_q        = isset( $_GET['log_q'] ) ? sanitize_text_field( wp_unslash( $_GET['log_q'] ) ) : '';
						$stats        = $log_stats;
						$log_rows     = SystemLogger::query_logs( [
							'level'    => $log_level,
							'category' => $log_cat,
							'search'   => $log_q,
							'limit'    => 250,
						] );
						$verbose_perf = (bool) get_option( SystemLogger::OPTION_VERBOSE_PERF, 0 );
						$slow_ms      = (int) get_option( SystemLogger::OPTION_SLOW_MS, SystemLogger::DEFAULT_SLOW_MS );
					?>
						<div class="eemts-adm-page-head">
							<div>
								<h2 class="eemts-adm-page-title">EEMTS System Logs</h2>
								<p class="eemts-adm-page-desc">EEMTS-only performance telemetry, errors, cautions, and mail delivery transcripts (auto-pruned after 30 days).</p>
							</div>
							<div style="display:flex;gap:8px;flex-wrap:wrap;">
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
									<input type="hidden" name="action" value="eemts_export_logs">
									<?php wp_nonce_field( 'eemts_export_logs_nonce' ); ?>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Export CSV</button>
								</form>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
									<input type="hidden" name="action" value="eemts_prune_logs">
									<?php wp_nonce_field( 'eemts_prune_logs_nonce' ); ?>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Prune &gt;30d</button>
								</form>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
									<input type="hidden" name="action" value="eemts_clear_logs">
									<?php wp_nonce_field( 'eemts_clear_logs_nonce' ); ?>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-danger eemts-adm-btn-sm" onclick="return confirm('Clear all EEMTS system logs?');">Clear All</button>
								</form>
							</div>
						</div>

						<div class="eemts-adm-grid-4" style="margin-bottom:20px;">
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'alert-circle', 'eemts-adm-icon-md' ); ?></div>
								<div class="eemts-adm-kpi-val" style="color:<?php echo $stats['errors24h'] > 0 ? '#c22026' : '#34635c'; ?>;"><?php echo esc_html( (string) $stats['errors24h'] ); ?></div>
								<div class="eemts-adm-kpi-lbl">Errors (Last 24h)</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'alert-triangle', 'eemts-adm-icon-md' ); ?></div>
								<div class="eemts-adm-kpi-val" style="color:<?php echo $stats['cautions24h'] > 0 ? '#231f20' : '#003595'; ?>;"><?php echo esc_html( (string) $stats['cautions24h'] ); ?></div>
								<div class="eemts-adm-kpi-lbl">Cautions (Last 24h)</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'gauge', 'eemts-adm-icon-md' ); ?></div>
								<div class="eemts-adm-kpi-val"><?php echo esc_html( $stats['avgMs24h'] . ' ms' ); ?></div>
								<div class="eemts-adm-kpi-lbl">Avg Speed (Peak <?php echo esc_html( $stats['maxMs24h'] . ' ms' ); ?>)</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'cpu', 'eemts-adm-icon-md' ); ?></div>
								<div class="eemts-adm-kpi-val"><?php echo esc_html( $stats['peakMemMb'] . ' MB' ); ?></div>
								<div class="eemts-adm-kpi-lbl"><?php echo esc_html( number_format_i18n( (int) $stats['totalRows'] ) ); ?> Total Stored Logs</div>
							</div>
						</div>

						<div class="eemts-adm-card">
							<form method="get" action="<?php echo esc_url( admin_url( 'admin.php' ) ); ?>" class="eemts-adm-input-row" style="margin-bottom:14px;">
								<input type="hidden" name="page" value="eemts-dashboard">
								<input type="hidden" name="tab" value="logs">
								<select name="log_level" class="eemts-adm-select" style="width:140px;">
									<option value="">All Levels</option>
									<option value="ERROR" <?php selected( $log_level, 'ERROR' ); ?>>ERROR</option>
									<option value="CAUTION" <?php selected( $log_level, 'CAUTION' ); ?>>CAUTION</option>
									<option value="PERF" <?php selected( $log_level, 'PERF' ); ?>>PERF</option>
									<option value="INFO" <?php selected( $log_level, 'INFO' ); ?>>INFO</option>
								</select>
								<select name="log_cat" class="eemts-adm-select" style="width:160px;">
									<option value="all">All Categories</option>
									<?php foreach ( [ 'api', 'auth', 'mail', 'translation', 'backup', 'media', 'database', 'frontend', 'system' ] as $cat_opt ) : ?>
										<option value="<?php echo esc_attr( $cat_opt ); ?>" <?php selected( $log_cat, $cat_opt ); ?>><?php echo esc_html( strtoupper( $cat_opt ) ); ?></option>
									<?php endforeach; ?>
								</select>
								<input type="search" name="log_q" value="<?php echo esc_attr( $log_q ); ?>" placeholder="Search message, user, route..." class="eemts-adm-input" style="flex:1;min-width:180px;">
								<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Filter</button>
								<a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=logs' ) ); ?>" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Reset</a>
							</form>

							<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="eemts-adm-preset-bar">
								<input type="hidden" name="action" value="eemts_save_log_settings">
								<?php wp_nonce_field( 'eemts_save_log_settings_nonce' ); ?>
								<span style="font-size:12px;font-weight:700;color:#003595;">Telemetry:</span>
								<label style="font-size:12.5px;">Slow Caution (ms): <input type="number" name="slow_ms" value="<?php echo esc_attr( (string) $slow_ms ); ?>" min="100" max="10000" style="width:76px;padding:4px 8px;border-radius:8px;border:1px solid #c7c8ca;"></label>
								<label style="font-size:12.5px;"><input type="checkbox" name="verbose_perf" value="1" <?php checked( $verbose_perf ); ?>> Verbose API Performance Mode</label>
								<button type="submit" class="eemts-adm-btn eemts-adm-btn-soft eemts-adm-btn-sm">Save</button>
							</form>

							<div class="eemts-adm-table-wrap">
								<table class="eemts-adm-table">
									<thead>
										<tr>
											<th>Timestamp</th>
											<th>Level</th>
											<th>Category</th>
											<th>Message &amp; Context</th>
											<th>Speed</th>
											<th>User</th>
										</tr>
									</thead>
									<tbody>
										<?php if ( empty( $log_rows ) ) : ?>
											<tr><td colspan="6" style="text-align:center;color:#7b858b;padding:24px;">No EEMTS log entries match the current filter.</td></tr>
										<?php else : ?>
											<?php foreach ( $log_rows as $lr ) :
												$pill_cls = [
													'ERROR'   => 'eemts-adm-pill-err',
													'CAUTION' => 'eemts-adm-pill-warn',
													'PERF'    => 'eemts-adm-pill-blue',
													'INFO'    => 'eemts-adm-pill-ok',
												][ $lr->level ] ?? 'eemts-adm-pill-neutral';
											?>
												<tr>
													<td style="white-space:nowrap;font-size:12px;color:#7b858b;"><?php echo esc_html( (string) $lr->logged_at ); ?></td>
													<td><span class="eemts-adm-pill <?php echo esc_attr( $pill_cls ); ?>"><?php echo esc_html( (string) $lr->level ); ?></span></td>
													<td><code><?php echo esc_html( (string) $lr->category ); ?></code></td>
													<td>
														<div style="font-weight:600;"><?php echo esc_html( (string) $lr->message ); ?></div>
														<?php if ( ! empty( $lr->context_json ) ) : ?>
															<details style="margin-top:4px;font-size:11.5px;color:#7b858b;">
																<summary style="cursor:pointer;">View Context</summary>
																<pre class="eemts-adm-trace-pre"><?php echo esc_html( (string) $lr->context_json ); ?></pre>
															</details>
														<?php endif; ?>
													</td>
													<td style="white-space:nowrap;font-weight:600;"><?php echo (int) $lr->duration_ms > 0 ? esc_html( $lr->duration_ms . ' ms' ) : '&mdash;'; ?></td>
													<td style="font-size:12px;color:#7b858b;"><?php echo esc_html( (string) ( $lr->user_email ?: 'system' ) ); ?></td>
												</tr>
											<?php endforeach; ?>
										<?php endif; ?>
									</tbody>
								</table>
							</div>
						</div>

					<?php else :
						// DEDICATED SYSTEM HEALTH & DIAGNOSTICS TAB (ALL 29 TABLES, INDEXES, CRON & STORAGE)
						$tables = [
							'eemts_continents', 'eemts_regions', 'eemts_nations', 'eemts_zones',
							'eemts_churches', 'eemts_programs', 'eemts_program_levels',
							'eemts_roles', 'eemts_users', 'eemts_user_passkeys', 'eemts_sessions',
							'eemts_code_sequences', 'eemts_workshops', 'eemts_implementations',
							'eemts_stories', 'eemts_story_media', 'eemts_story_comments', 'eemts_multiplication_nodes',
							'eemts_inventory', 'eemts_church_custody', 'eemts_restock_requests',
							'eemts_scope_profiles', 'eemts_scope_team', 'eemts_strategic_plans',
							'eemts_translation_cache', 'eemts_mail_logs', 'eemts_telemetry_events',
							'eemts_audit_logs', 'eemts_system_logs',
						];
						$tables_ok  = 0;
						$total_idx  = 0;
						$table_meta = [];
						foreach ( $tables as $tbl ) {
							$full_tbl = $wpdb->prefix . $tbl;
							$exists   = $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $full_tbl ) ) === $full_tbl;
							$count    = $exists ? (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$full_tbl}" ) : 0;
							$idx_rows = $exists ? ( $wpdb->get_results( "SHOW INDEX FROM {$full_tbl}" ) ?: [] ) : [];
							$idx_keys = [];
							foreach ( $idx_rows as $ir ) {
								if ( ! empty( $ir->Key_name ) ) {
									$idx_keys[ (string) $ir->Key_name ] = true;
								}
							}
							$idx_cnt = count( $idx_keys );
							$total_idx += $idx_cnt;
							if ( $exists ) {
								$tables_ok++;
							}
							$table_meta[] = [ 'name' => $full_tbl, 'exists' => $exists, 'count' => $count, 'indexes' => $idx_cnt ];
						}
						$db_ver_saved = (string) get_option( 'eemts_db_version', '0.0.0' );
						$up_dir       = wp_upload_dir();
						$stories_dir  = trailingslashit( $up_dir['basedir'] ) . 'eemts-stories';
						$dir_writable = wp_mkdir_p( $stories_dir ) && is_writable( $stories_dir );
						$shield_ok    = file_exists( trailingslashit( $stories_dir ) . 'index.php' ) && file_exists( trailingslashit( $stories_dir ) . '.htaccess' );
						$cron_mail    = wp_next_scheduled( 'eemts_process_mail_queue' );
						$stale_mail   = \EEMTS\Mail\SmtpMailer::stale_queue_summary( 15 );
						$cron_drive   = wp_next_scheduled( 'eemts_ingest_drive_story_folder' );
					?>
						<div class="eemts-adm-page-head" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
							<div>
								<h2 class="eemts-adm-page-title">System Health &amp; Diagnostics</h2>
								<p class="eemts-adm-page-desc">Infrastructure verification across all 28 custom EEMTS tables, MySQL indexes, security shields, PHP runtime, and background workers.</p>
							</div>
							<div style="display:flex;gap:8px;flex-wrap:wrap;">
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
									<input type="hidden" name="action" value="eemts_repair_schema">
									<?php wp_nonce_field( 'eemts_repair_schema_nonce' ); ?>
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">
										<?php self::the_icon( 'wrench', 'eemts-adm-icon-xs' ); ?>
										<span>Verify &amp; Repair Schema / Indexes</span>
									</button>
								</form>
								<a class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=mail' ) ); ?>">
									<?php self::the_icon( 'server', 'eemts-adm-icon-xs' ); ?>
									<span>SMTP Auth</span>
								</a>
							</div>
						</div>

						<div class="eemts-adm-grid-4" style="margin-bottom:20px;">
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'database', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill <?php echo $tables_ok === count( $tables ) ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo $tables_ok === count( $tables ) ? 'All OK' : 'Check'; ?></span></div>
								<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( $tables_ok . ' / ' . count( $tables ) ); ?></div>
								<div class="eemts-adm-kpi-lbl">Tables (<?php echo esc_html( (string) $total_idx ); ?> Indexes)</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'server', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-ok">Compatible</span></div>
								<div class="eemts-adm-kpi-val">PHP <?php echo esc_html( PHP_MAJOR_VERSION . '.' . PHP_MINOR_VERSION ); ?></div>
								<div class="eemts-adm-kpi-lbl"><?php echo esc_html( PHP_VERSION . ' • ' . ini_get( 'memory_limit' ) ); ?></div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'lock', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill <?php echo function_exists( 'openssl_sign' ) ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo function_exists( 'openssl_sign' ) ? 'Active' : 'Missing'; ?></span></div>
								<div class="eemts-adm-kpi-val">OpenSSL</div>
								<div class="eemts-adm-kpi-lbl">AES-256 &amp; Drive JWT</div>
							</div>
							<div class="eemts-adm-kpi">
								<div class="eemts-adm-kpi-top"><?php self::the_icon( 'shield-check', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill <?php echo $dir_writable ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo $dir_writable ? 'Writable' : 'Check'; ?></span></div>
								<div class="eemts-adm-kpi-val">Media Store</div>
								<div class="eemts-adm-kpi-lbl"><?php echo $shield_ok ? '.htaccess & index.php active' : 'Upload guards ready'; ?></div>
							</div>
						</div>

						<div class="eemts-adm-card">
							<div class="eemts-adm-card-head">
								<div>
									<h3 class="eemts-adm-card-title">Portal Page, Security &amp; Runtime Environment</h3>
								</div>
							</div>
							<div class="eemts-adm-table-wrap">
								<table class="eemts-adm-table">
									<thead><tr><th>Component</th><th>Status</th><th>Details</th></tr></thead>
									<tbody>
										<tr>
											<td><strong>Full-Canvas Portal Page</strong></td>
											<td><span class="eemts-adm-pill <?php echo $portal_url ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo $portal_url ? 'OK' : 'MISSING'; ?></span></td>
											<td><?php echo $portal_url ? '<a href="' . esc_url( $portal_url ) . '" target="_blank">' . esc_html( $portal_url ) . '</a>' : 'Select "Create Portal Page" in the top bar.'; ?></td>
										</tr>
										<tr>
											<td><strong>Database Schema Version</strong></td>
											<td><span class="eemts-adm-pill <?php echo EEMTS_VERSION === $db_ver_saved ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>"><?php echo esc_html( 'v' . $db_ver_saved ); ?></span></td>
											<td>Plugin v<?php echo esc_html( EEMTS_VERSION ); ?> &bull; WP <?php echo esc_html( get_bloginfo( 'version' ) ); ?> &bull; MySQL <?php echo esc_html( (string) $wpdb->db_version() ); ?></td>
										</tr>
										<tr>
											<td><strong>Authenticated SMTP Engine</strong></td>
											<td><span class="eemts-adm-pill <?php echo $smtp_ready ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>"><?php echo $smtp_ready ? 'CONFIGURED' : 'DEFAULT'; ?></span></td>
											<td><?php echo $smtp_ready ? esc_html( $mail_cfg['host'] . ':' . $mail_cfg['port'] ) : 'Configure under SMTP Auth.'; ?></td>
										</tr>
										<tr>
											<td><strong>Upload Directory &amp; PHP Execution Shield</strong></td>
											<td><span class="eemts-adm-pill <?php echo $dir_writable ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo $dir_writable ? 'PROTECTED' : 'ERROR'; ?></span></td>
											<td><code><?php echo esc_html( $stories_dir ); ?></code> (cURL: <?php echo function_exists( 'curl_init' ) ? 'Enabled' : 'Disabled'; ?>, Image Editor: <?php echo function_exists( 'wp_get_image_editor' ) ? 'Ready' : 'Missing'; ?>)</td>
										</tr>
										<tr>
											<td><strong>WP-Cron Background Workers</strong></td>
											<td><span class="eemts-adm-pill <?php echo defined( 'DISABLE_WP_CRON' ) && DISABLE_WP_CRON ? 'eemts-adm-pill-warn' : 'eemts-adm-pill-ok'; ?>"><?php echo defined( 'DISABLE_WP_CRON' ) && DISABLE_WP_CRON ? 'EXTERNAL CRON' : 'ACTIVE'; ?></span></td>
											<td>Mail Queue: <?php echo $cron_mail ? 'Scheduled' : 'On-Demand'; ?> &bull; Drive Sync: <?php echo $cron_drive ? 'Scheduled' : 'On-Demand'; ?></td>
										</tr>
										<tr>
											<td><strong>Mail Queue Freshness</strong></td>
											<td><span class="eemts-adm-pill <?php echo $stale_mail['count'] > 0 ? 'eemts-adm-pill-warn' : 'eemts-adm-pill-ok'; ?>"><?php echo $stale_mail['count'] > 0 ? 'DELAYED' : 'OK'; ?></span></td>
											<td>
												<?php if ( $stale_mail['count'] > 0 ) : ?>
													<?php echo esc_html( sprintf( '%d email(s) have waited more than 15 minutes (oldest due %s UTC). WP-Cron only runs when the site gets visits: set up a real server cron (see the Admin Guide, "Background jobs").', $stale_mail['count'], $stale_mail['oldestDueUtc'] ) ); ?>
												<?php else : ?>
													No queued email has waited more than 15 minutes.
												<?php endif; ?>
											</td>
										</tr>
										<?php $dup_emails = array_filter( (array) get_option( 'eemts_duplicate_user_emails', [] ) ); ?>
										<tr>
											<td><strong>Unique User Emails</strong></td>
											<td><span class="eemts-adm-pill <?php echo empty( $dup_emails ) ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>"><?php echo empty( $dup_emails ) ? 'OK' : 'MERGE NEEDED'; ?></span></td>
											<td>
												<?php if ( empty( $dup_emails ) ) : ?>
													Every portal user has exactly one account row.
												<?php else : ?>
													<?php echo esc_html( sprintf( 'These emails have more than one active account with different roles or areas, so EEMTS did not merge them: %s. In Roles & Users, give each person one account with all of their roles and areas, then select "Verify & Repair Schema / Indexes".', implode( ', ', $dup_emails ) ) ); ?>
												<?php endif; ?>
											</td>
										</tr>
										<tr>
											<td><strong>Log Retention</strong></td>
											<td><span class="eemts-adm-pill eemts-adm-pill-ok">DAILY</span></td>
											<td><?php
												$ret_txt = [];
												foreach ( [ 'audit' => 'Audit log', 'mail' => 'Mail log', 'telemetry' => 'Usage telemetry' ] as $ret_key => $ret_lbl ) {
													$ret_days  = \EEMTS\Database\Installer::log_retention_days( $ret_key );
													$ret_txt[] = $ret_lbl . ': ' . ( $ret_days > 0 ? $ret_days . ' days' : 'kept forever' );
												}
												echo esc_html( implode( ' • ', $ret_txt ) . ' • System logs: 30 days' );
											?></td>
										</tr>
										<?php
										$tr_usage = \EEMTS\I18n\Translator::translation_usage_today();
										$tr_over  = $tr_usage['budget'] > 0 && $tr_usage['count'] >= $tr_usage['budget'];
										$tr_near  = $tr_usage['budget'] > 0 && ! $tr_over && $tr_usage['count'] >= (int) ( $tr_usage['budget'] * 0.8 );
										?>
										<tr>
											<td><strong>Translation Budget</strong></td>
											<td><span class="eemts-adm-pill <?php echo $tr_over ? 'eemts-adm-pill-err' : ( $tr_near ? 'eemts-adm-pill-warn' : 'eemts-adm-pill-ok' ); ?>"><?php echo $tr_over ? 'REACHED' : ( $tr_near ? 'NEAR LIMIT' : 'OK' ); ?></span></td>
											<td><?php
												if ( $tr_usage['budget'] > 0 ) {
													echo esc_html( sprintf( '%s of %s machine-translated strings used today (UTC). Past the budget, text stays in the source language until tomorrow. Change it with the eemts_translate_daily_budget option (0 = unlimited).', number_format_i18n( $tr_usage['count'] ), number_format_i18n( $tr_usage['budget'] ) ) );
												} else {
													echo esc_html( sprintf( '%s strings machine-translated today. No daily budget is set (eemts_translate_daily_budget = 0).', number_format_i18n( $tr_usage['count'] ) ) );
												}
											?></td>
										</tr>
									</tbody>
								</table>
							</div>
						</div>

						<div class="eemts-adm-card">
							<div class="eemts-adm-card-head">
								<div>
									<h3 class="eemts-adm-card-title">All Custom Database Tables (<?php echo esc_html( (string) count( $tables ) ); ?>)</h3>
								</div>
							</div>
							<div class="eemts-adm-table-wrap">
								<table class="eemts-adm-table">
									<thead><tr><th>Table Name</th><th>Status</th><th>Indexes</th><th>Row Count</th></tr></thead>
									<tbody>
										<?php foreach ( $table_meta as $tm ) : ?>
											<tr>
												<td><code><?php echo esc_html( (string) $tm['name'] ); ?></code></td>
												<td><span class="eemts-adm-pill <?php echo $tm['exists'] ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo $tm['exists'] ? 'OK' : 'MISSING'; ?></span></td>
												<td class="eemts-adm-num"><?php echo esc_html( (string) $tm['indexes'] ); ?> keys</td>
												<td class="eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $tm['count'] ) ); ?> rows</td>
											</tr>
										<?php endforeach; ?>
									</tbody>
								</table>
							</div>
						</div>
<?php
							$react_on     = ReactScreens::enabled_screens();
							$react_saved  = ReactScreens::has_saved_choice();
							$react_built  = ReactScreens::bundle_available();
							$react_chunks = ReactScreens::chunk_files();
						?>
						<div class="eemts-adm-card">
							<div class="eemts-adm-card-head">
								<div>
									<h3 class="eemts-adm-card-title">Portal Interface (React 19 ES Modules)</h3>
									<p class="eemts-adm-card-sub">All portal screens, overlays, forms, and authentication flows run natively on the code-split React 19 ES-module bundle with on-demand chunk loading and offline PWA precaching.</p>
								</div>
								<span class="eemts-adm-pill <?php echo $react_built ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo $react_built ? esc_html( sprintf( 'Active (%d chunks)', count( $react_chunks ) ) ) : 'Bundle missing'; ?></span>
							</div>
							<?php if ( ! $react_built ) : ?>
								<p><span class="eemts-adm-pill eemts-adm-pill-err">Interface files missing</span> Run <code>npm run build</code> or reinstall the plugin ZIP to restore <code>assets/react/</code>.</p>
							<?php endif; ?>
							<div class="eemts-adm-field" style="margin-bottom:12px;">
								<div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#7b858b;margin-bottom:8px;">Active React Screens &amp; Features</div>
								<div style="display:flex;flex-wrap:wrap;gap:8px;">
									<?php foreach ( ReactScreens::all_ids() as $react_id ) :
										$react_label = ReactScreens::LABELS[ $react_id ] ?? $react_id;
										$is_active   = in_array( $react_id, $react_on, true );
									?>
										<span class="eemts-adm-pill <?php echo $is_active ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>"><?php echo esc_html( $react_label ); ?></span>
									<?php endforeach; ?>
								</div>
							</div>
							<?php if ( $react_saved ) : ?>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin-top:12px;">
									<input type="hidden" name="action" value="eemts_save_react_screens">
									<?php wp_nonce_field( 'eemts_save_react_screens_nonce' ); ?>
									<p class="eemts-adm-card-sub" style="margin-bottom:10px;">An old per-screen list from before 6.9.1 is still stored in the database. It is ignored (every screen is always on); delete it to tidy up.</p>
									<button type="submit" name="reset_react_default" value="1" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Delete Old Screen Setting</button>
								</form>
							<?php endif; ?>
						</div>
						<div class="eemts-adm-card">
							<div class="eemts-adm-card-head">
								<div>
									<h3 class="eemts-adm-card-title">Data Governance, Privacy Compliance &amp; Safe Uninstall</h3>
									<p class="eemts-adm-card-sub">EEMTS integrates natively with WordPress Privacy Policy Guide, Personal Data Export, and Personal Data Erasure tools.</p>
								</div>
							</div>
							<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
								<input type="hidden" name="action" value="eemts_save_governance">
								<?php wp_nonce_field( 'eemts_save_governance_nonce' ); ?>
								<div class="eemts-adm-field">
									<label style="display:flex;align-items:flex-start;gap:10px;font-size:13px;cursor:pointer;">
										<input type="checkbox" name="delete_on_uninstall" value="1" <?php checked( (bool) get_option( PrivacyCompliance::OPTION_DELETE_ON_UNINSTALL, false ) ); ?> style="margin-top:3px;">
										<span><strong>Delete all EEMTS database tables and settings if plugin is uninstalled</strong><br><span style="color:#7b858b;font-size:12px;">Keep this <strong>unchecked</strong> (default) to protect global ministry records during updates or troubleshooting.</span></span>
									</label>
								</div>
								<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
									<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Save Governance Setting</button>
									<a href="<?php echo esc_url( admin_url( 'export-personal-data.php' ) ); ?>" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">WP Personal Data Export</a>
									<a href="<?php echo esc_url( admin_url( 'erase-personal-data.php' ) ); ?>" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">WP Personal Data Erasure</a>
								</div>
							</form>
						</div>
					<?php endif; ?>

				</div>
			</div>

			<script>
			jQuery(function($){
				$('#eemts_adm_world_nation').on('change', function(){
					var opt = $(this).find('option:selected');
					$('#eemts_adm_iso3').val(opt.data('iso3') || '');
					var cont = opt.data('continent');
					if (cont) {
						$('#eemts_adm_continent option').each(function(){
							if ($(this).data('cname') === cont) {
								$('#eemts_adm_continent').val($(this).val());
							}
						});
					}
				});
				$(document).on('click', '.eemts-smtp-preset', function(){
					$('#eemts_mail_transport').val('smtp');
					$('#eemts_smtp_host').val($(this).data('host'));
					$('#eemts_smtp_port').val($(this).data('port'));
					$('#eemts_smtp_enc').val($(this).data('enc'));
				});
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

				var impCsvArea = document.getElementById('imp-raw-csv');
				var impFileInp = document.getElementById('imp-csv-file');
				var impMapperGrid = document.getElementById('imp-column-mapper-grid');
				var impPreviewBox = document.getElementById('imp-live-preview-box');

				function syncDatasetSpecificUi() {
					var ds = document.getElementById('imp-target-dataset')?.value || 'workshops';
					var invBox = document.getElementById('imp-inventory-options-box');
					var drvBox = document.getElementById('imp-drive-mode-wrap');
					if (invBox) invBox.style.display = (ds === 'inventory') ? 'block' : 'none';
					if (drvBox) drvBox.style.display = (['workshops', 'implementations', 'stories'].indexOf(ds) !== -1) ? 'block' : 'none';
				}
				syncDatasetSpecificUi();

				function setImporterStep(stepNum) {
					var s = String(stepNum);
					document.querySelectorAll('.imp-wiz-pane').forEach(function (pane) {
						pane.style.display = (pane.getAttribute('data-wiz-pane') === s) ? 'block' : 'none';
					});
					document.querySelectorAll('.eemts-adm-wiz-step').forEach(function (btn) {
						btn.classList.toggle('is-active', btn.getAttribute('data-wiz-goto') === s);
					});
					if (s === '2') rebuildColumnMapper();
					if (s === '3') { rebuildColumnMapper(); renderDryRunPreview(); }
				}

				document.querySelectorAll('[data-wiz-goto], [data-wiz-next], [data-wiz-prev]').forEach(function (btn) {
					btn.addEventListener('click', function () {
						var target = btn.getAttribute('data-wiz-goto') || btn.getAttribute('data-wiz-next') || btn.getAttribute('data-wiz-prev');
						if (target) setImporterStep(target);
					});
				});

				var SAMPLE_TEMPLATES = {
					workshops: 'Event Code,Program,Nation (Auto),Start Date,End Date,Host Church,Location,Material Language,# Churches,# Participants,TB Used,AB Used,AB Implementation,Books Paid by Trainee,Status,Notes,Stories?\nHFK-UGA-001,Hope for Kids,Uganda,2026-03-10,2026-03-12,St. Paul Parish,Kampala,English (US),8,34,34,34,840,0,Completed,Thirty-four teachers equipped,https://drive.google.com/drive/folders/EXAMPLE_FOLDER_ID',
					implementations: 'Implementation Code,Program,Nation,Current Semester,Start Date,Graduation Date,Host Church / Org,Location,Coordinator Name,Coordinator Phone,Coordinator Email,Material Language,Target,Enrolled,Graduated,ABs Issued,ABs Used,Issued by National,Semester Status,Continuing,Halt / No-Continue Reason,Drive Folder Link\nIMP-HFK-UGA-001,Hope for Kids,Uganda,1,2026-04-01,2026-06-28,Grace Community Church,Entebbe,Sarah Namukasa,+256700111222,sarah@example.org,English (US),60,58,52,58,52,Yes,Graduated,Yes,,https://drive.google.com/drive/folders/EXAMPLE_FOLDER_ID',
					inventory: 'Nation,INIT English TB,INIT English AB,INIT French TB,INIT French AB,INIT Swahili TB,INIT Swahili AB,TOTAL INIT TB,TOTAL INIT AB\nUganda,250,1500,0,0,100,600,350,2100\nKenya,300,1800,0,0,150,900,450,2700\nRwanda,80,400,120,700,0,0,200,1100',
					restocks: 'Request Code,Nation,Program,Requester Name,Requester Email,Material Type,Language,Quantity,Status,Tracking Info,Notes\nRSK-HFK-UGA-001,Uganda,Hope for Kids,John Mukasa,jmukasa@example.org,AB,English (US),1000,Completed,DHL Waybill #88412,Approved continental HFK shipment',
					strategic_plans: 'Nation,Year,Hope for Kids,Discover Club,Classic EE,XEE,Everyday Evangelism\nUganda,2026,18,6,12,8,10\nKenya,2026,20,8,15,10,12',
					stories: 'Record Code,Record Type,Program,Nation,Story Title,Story Type,Subject Role,Direct Quote,Story Caption,Multiplication Depth,Consent Status,Drive Link\nHFK-UGA-001,workshop,Hope for Kids,Uganda,Kampala Teachers Launch Clubs,changed_life,trained_leader,Seeing children boldly share their faith transformed our church.,Teachers immediately launched Saturday clubs across four parishes.,2,yes,https://drive.google.com/file/d/EXAMPLE_ID/view',
					users: 'Full Name,Email,Role,Nation,Phone Code,Phone Number,Jurisdiction Scope,Is Comms\nGrace Ochieng,grace.ochieng@example.org,National Director,Kenya,+254,712345678,Kenya,0\nDavid Mensah,david.mensah@example.org,Implementation Fieldworker (IFW),Ghana,+233,244123456,Ghana,0',
					team: 'Nation,Group Type,Full Name,Role Title,Phone Number,Year Joined,Expertise Area,Member Status,Affiliation,City\nUganda,board,Rev. Samuel Byaruhanga,Board Chairperson,+256772000111,2019,Pastoral Leadership,Current, Kampala Baptist Church,Kampala\nUganda,staff,Esther Nansubuga,National HFK Coordinator,+256701222333,2021,Children Ministry,Current,EE Uganda Office,Kampala',
					profiles_geography: 'Continent,Region,Nation,ISO Code,ND Name,ND Email,Coord Name,Coord Email,EE Started Year,Multiplying Status,Multiplying Year,Gov Reg Status,Gov Reg Year,Gov Reg Number,Office City\nAfrica,East Africa,Uganda,UGA,Paul Okello,pokello@eeworks.org,Esther Nansubuga,esther@example.org,1988,Multiplying Nation,2014,Registered NGO / FBO,1992,NGO-1142,Kampala'
				};

				document.getElementById('imp-dl-template-btn')?.addEventListener('click', function () {
					var ds = document.getElementById('imp-target-dataset')?.value || 'workshops';
					var csvContent = SAMPLE_TEMPLATES[ds] || SAMPLE_TEMPLATES.workshops;
					var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
					var link = document.createElement('a');
					link.href = URL.createObjectURL(blob);
					link.download = 'eemts-sample-' + ds + '.csv';
					link.click();
				});

				var DATASET_TARGET_TABLES = {
					workshops: 'wp_eemts_workshops (+ wp_eemts_stories)',
					implementations: 'wp_eemts_implementations (+ wp_eemts_stories)',
					inventory: 'wp_eemts_inventory',
					restocks: 'wp_eemts_restock_requests',
					strategic_plans: 'wp_eemts_strategic_plans',
					stories: 'wp_eemts_stories (+ wp_eemts_story_media)',
					users: 'wp_eemts_users (+ wp_eemts_nations)',
					team: 'wp_eemts_scope_team',
					profiles_geography: 'wp_eemts_nations + wp_eemts_regions + wp_eemts_scope_profiles'
				};

				var TARGET_FIELDS_BY_DATASET = {
					workshops: [
						{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
						{ key: 'code', dbCol: 'code', req: true, label: 'Event / Workshop Code [code]' },
						{ key: 'program', dbCol: 'program_id', label: 'Training Program [program_id]' },
						{ key: 'nation', dbCol: 'nation_id', req: true, label: 'Nation / Country [nation_id]' },
						{ key: 'start_date', dbCol: 'start_date', req: true, label: 'Start Date [start_date]' },
						{ key: 'end_date', dbCol: 'end_date', label: 'End Date [end_date]' },
						{ key: 'host', dbCol: 'host', req: true, label: 'Host Church / Leader [host]' },
						{ key: 'location', dbCol: 'location', label: 'Location / Venue / City [location]' },
						{ key: 'churches', dbCol: 'churches', label: 'Churches Trained [churches]' },
						{ key: 'participants', dbCol: 'participants_count', label: 'Trainees / Participants [participants_count]' },
						{ key: 'language', dbCol: 'language', label: 'Material Language [language]' },
						{ key: 'status', dbCol: 'status', label: 'Workshop Status [status]' },
						{ key: 'tb_used', dbCol: 'tb_used', label: 'Primary Books / TB Used [tb_used]' },
						{ key: 'ab_used', dbCol: 'ab_used', label: 'Secondary Books / AB Used [ab_used]' },
						{ key: 'ab_impl', dbCol: 'ab_impl', label: 'AB Issued to Impl [ab_impl]' },
						{ key: 'trainee_paid_books', dbCol: 'custom_data_json.trainee_paid_books', label: 'Books Paid by Trainee [trainee_paid_books]' },
						{ key: 'cancel_reason', dbCol: 'cancel_reason', label: 'Notes / Cancellation Reason [cancel_reason]' },
						{ key: 'story_caption', dbCol: 'caption_text', label: 'Story / Testimony Text [eemts_stories.caption_text]' },
						{ key: 'direct_quote', dbCol: 'direct_quote', label: 'Direct Quote [eemts_stories.direct_quote]' },
						{ key: 'drive_url', dbCol: 'drive_folder_url', label: 'Google Drive Story Folder / Link [eemts_stories.drive_folder_url]' }
					],
					implementations: [
						{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
						{ key: 'code', dbCol: 'code', req: true, label: 'Implementation Code [code]' },
						{ key: 'program', dbCol: 'program_id', label: 'Training Program [program_id]' },
						{ key: 'nation', dbCol: 'nation_id', req: true, label: 'Nation / Country [nation_id]' },
						{ key: 'church', dbCol: 'church', req: true, label: 'Host Church / Class Name [church]' },
						{ key: 'location', dbCol: 'location', label: 'Location / City [location]' },
						{ key: 'coord_name', dbCol: 'coord_name', label: 'Coordinator Name [coord_name]' },
						{ key: 'coord_phone', dbCol: 'coord_phone', label: 'Coordinator Phone [coord_phone]' },
						{ key: 'coord_email', dbCol: 'coord_email', label: 'Coordinator Email [coord_email]' },
						{ key: 'start_date', dbCol: 'start_date', req: true, label: 'Start Date [start_date]' },
						{ key: 'end_date', dbCol: 'grad_date', label: 'End / Graduation Date [grad_date]' },
						{ key: 'grad_date', dbCol: 'grad_date', label: 'Graduation Date [grad_date]' },
						{ key: 'semester', dbCol: 'semester', label: 'Semester [semester]' },
						{ key: 'language', dbCol: 'language', label: 'Material Language [language]' },
						{ key: 'churches', dbCol: 'churches', label: 'Churches Count [churches]' },
						{ key: 'participants', dbCol: 'enrolled_participants', label: 'Participants / Trainees [enrolled_participants]' },
						{ key: 'target', dbCol: 'target_participants', label: 'Target Participants [target_participants]' },
						{ key: 'enrolled', dbCol: 'enrolled_participants', label: 'Enrolled Participants [enrolled_participants]' },
						{ key: 'graduated', dbCol: 'grad_participants', label: 'Graduated Participants [grad_participants]' },
						{ key: 'materials_issued', dbCol: 'materials_issued', label: 'Materials Issued [materials_issued]' },
						{ key: 'materials_issued_by_national', dbCol: 'custom_data_json.materials_issued_by_national', label: 'Issued by National Ministry (Yes/No) [materials_issued_by_national]' },
						{ key: 'materials_used', dbCol: 'materials_used', label: 'Materials Used [materials_used]' },
						{ key: 'continuing', dbCol: 'continuing', label: 'Continuing (Yes/No) [continuing]' },
						{ key: 'reason_text', dbCol: 'reason_text', label: 'Notes / Halt Reason [reason_text]' },
						{ key: 'status', dbCol: 'status', label: 'Implementation Status [status]' },
						{ key: 'story_caption', dbCol: 'caption_text', label: 'Story / Testimony Text [eemts_stories.caption_text]' },
						{ key: 'direct_quote', dbCol: 'direct_quote', label: 'Direct Quote [eemts_stories.direct_quote]' },
						{ key: 'drive_url', dbCol: 'drive_folder_url', label: 'Google Drive Story Folder / Link [eemts_stories.drive_folder_url]' }
					],
					inventory: [
						{ key: '', dbCol: '', label: '-- Ignore / Calculated Column --' },
						{ key: 'matrix_stock', dbCol: 'language + material_type + init_qty', label: 'Init Stock Matrix Column [language, material_type, init_qty]' },
						{ key: 'nation', dbCol: 'nation_id', req: true, label: 'Nation / Country [nation_id]' },
						{ key: 'program', dbCol: 'program_id', label: 'Training Program [program_id]' },
						{ key: 'language', dbCol: 'language', label: 'Material Language [language]' },
						{ key: 'material_type', dbCol: 'material_type', label: 'Material Type (TB / AB) [material_type]' },
						{ key: 'init_qty', dbCol: 'init_qty', label: 'Initial Opening Stock [init_qty]' }
					],
					restocks: [
						{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
						{ key: 'req_code', dbCol: 'req_code', req: true, label: 'Request Code [req_code]' },
						{ key: 'nation', dbCol: 'nation_id', req: true, label: 'Nation / Country [nation_id]' },
						{ key: 'program', dbCol: 'program_id', label: 'Training Program [program_id]' },
						{ key: 'requester_name', dbCol: 'requester_name', label: 'Requester Name [requester_name]' },
						{ key: 'requester_email', dbCol: 'requester_email', label: 'Requester Email [requester_email]' },
						{ key: 'material_type', dbCol: 'material_type', label: 'Material Type (TB / AB) [material_type]' },
						{ key: 'language', dbCol: 'language', label: 'Language [language]' },
						{ key: 'quantity', dbCol: 'quantity', req: true, label: 'Quantity Requested [quantity]' },
						{ key: 'status', dbCol: 'status', label: 'Request Status [status]' },
						{ key: 'tracking_info', dbCol: 'tracking_info', label: 'Waybill / Tracking Info [tracking_info]' },
						{ key: 'approver_email', dbCol: 'approver_email', label: 'Approver Email [approver_email]' },
						{ key: 'notes', dbCol: 'notes', label: 'Notes [notes]' }
					],
					strategic_plans: [
						{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
						{ key: 'matrix_program', dbCol: 'program_id + target_events', label: 'Program Target Matrix Column [program_id, target_events]' },
						{ key: 'nation', dbCol: 'nation_id', req: true, label: 'Nation / Country [nation_id]' },
						{ key: 'program', dbCol: 'program_id', label: 'Training Program [program_id]' },
						{ key: 'plan_year', dbCol: 'plan_year', req: true, label: 'Plan Year (e.g. 2026) [plan_year]' },
						{ key: 'target_events', dbCol: 'target_events', label: 'Target Events Count [target_events]' },
						{ key: 'notes', dbCol: 'notes', label: 'Strategic Notes [notes]' }
					],
					stories: [
						{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
						{ key: 'record_code', dbCol: 'record_code', req: true, label: 'Linked Workshop / Impl Code [record_code]' },
						{ key: 'record_type', dbCol: 'record_type', label: 'Record Type (workshop / implementation) [record_type]' },
						{ key: 'program', dbCol: 'program_id', label: 'Training Program [program_id]' },
						{ key: 'nation', dbCol: 'nation_id', label: 'Nation / Country [nation_id]' },
						{ key: 'story_title', dbCol: 'story_title', label: 'Story Title [story_title]' },
						{ key: 'story_type', dbCol: 'story_type', label: 'Story Category [story_type]' },
						{ key: 'subject_role', dbCol: 'subject_role', label: 'Subject Role [subject_role]' },
						{ key: 'story_caption', dbCol: 'caption_text', label: 'Story / Testimony Caption [caption_text]' },
						{ key: 'direct_quote', dbCol: 'direct_quote', label: 'Direct Quote [direct_quote]' },
						{ key: 'multiplication_depth', dbCol: 'multiplication_depth', label: 'Multiplication Depth [multiplication_depth]' },
						{ key: 'consent_status', dbCol: 'consent_status', label: 'Consent Status [consent_status]' },
						{ key: 'drive_url', dbCol: 'drive_folder_url', label: 'Google Drive Photo / Folder URL [drive_folder_url]' }
					],
					users: [
						{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
						{ key: 'full_name', dbCol: 'full_name', req: true, label: 'Full Name [full_name]' },
						{ key: 'first_name', dbCol: 'first_name', label: 'First Name [first_name]' },
						{ key: 'last_name', dbCol: 'last_name', label: 'Last Name [last_name]' },
						{ key: 'email', dbCol: 'email', req: true, label: 'Email Address [email]' },
						{ key: 'role', dbCol: 'role', req: true, label: 'Leadership / Ministry Role [role]' },
						{ key: 'nation', dbCol: 'nation', label: 'Assigned Nation [nation]' },
						{ key: 'phone_country_code', dbCol: 'phone_country_code', label: 'Phone Dial Code [phone_country_code]' },
						{ key: 'phone_number', dbCol: 'phone_number', label: 'Phone Number [phone_number]' },
						{ key: 'jurisdiction_scope', dbCol: 'jurisdiction_scope', label: 'Jurisdiction Scope [jurisdiction_scope]' },
						{ key: 'programs', dbCol: 'program_ids', label: 'Restricted Programs [program_ids]' },
						{ key: 'is_comms', dbCol: 'is_comms', label: 'Communications Role (1/0) [is_comms]' }
					],
					team: [
						{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
						{ key: 'nation', dbCol: 'scope_key', req: true, label: 'Nation / Scope Name [scope_key]' },
						{ key: 'scope_type', dbCol: 'scope_type', label: 'Scope Type [scope_type]' },
						{ key: 'group_type', dbCol: 'group_type', label: 'Group Type (board / staff) [group_type]' },
						{ key: 'full_name', dbCol: 'full_name', req: true, label: 'Member Full Name [full_name]' },
						{ key: 'role_title', dbCol: 'role_title', req: true, label: 'Board / Staff Title [role_title]' },
						{ key: 'phone_number', dbCol: 'phone_number', label: 'Phone Number [phone_number]' },
						{ key: 'year_joined', dbCol: 'year_joined', label: 'Year Joined [year_joined]' },
						{ key: 'expertise_area', dbCol: 'expertise_area', label: 'Expertise Area [expertise_area]' },
						{ key: 'member_status', dbCol: 'member_status', label: 'Status (Current / Left) [member_status]' },
						{ key: 'year_left', dbCol: 'year_left', label: 'Year Left [year_left]' },
						{ key: 'affiliation', dbCol: 'affiliation', label: 'Church / Org Affiliation [affiliation]' },
						{ key: 'city', dbCol: 'city', label: 'City [city]' },
						{ key: 'bio', dbCol: 'bio', label: 'Short Bio [bio]' }
					],
					profiles_geography: [
						{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
						{ key: 'continent', dbCol: 'continent_id', label: 'Continent Name [continent_id]' },
						{ key: 'region', dbCol: 'region_id', label: 'Region Name [region_id]' },
						{ key: 'nation', dbCol: 'name', req: true, label: 'Nation Name [name]' },
						{ key: 'iso_code', dbCol: 'iso_code', label: 'ISO-3 Code [iso_code]' },
						{ key: 'nd_name', dbCol: 'nd_name', label: 'National Director Name [nd_name]' },
						{ key: 'nd_email', dbCol: 'nd_email', label: 'National Director Email [nd_email]' },
						{ key: 'coord_name', dbCol: 'coord_name', label: 'Coordinator Name [coord_name]' },
						{ key: 'coord_email', dbCol: 'coord_email', label: 'Coordinator Email [coord_email]' },
						{ key: 'ee_started_year', dbCol: 'ee_started_year', label: 'EE Started Year [ee_started_year]' },
						{ key: 'multiplying_status', dbCol: 'multiplying_status', label: 'Multiplying Status [multiplying_status]' },
						{ key: 'multiplying_year', dbCol: 'multiplying_year', label: 'Multiplying Year [multiplying_year]' },
						{ key: 'gov_reg_status', dbCol: 'gov_reg_status', label: 'Gov Registration Status [gov_reg_status]' },
						{ key: 'gov_reg_year', dbCol: 'gov_reg_year', label: 'Gov Registration Year [gov_reg_year]' },
						{ key: 'gov_reg_number', dbCol: 'gov_reg_number', label: 'Gov Registration Number [gov_reg_number]' },
						{ key: 'office_city', dbCol: 'office_city', label: 'National Office City [office_city]' },
						{ key: 'about_summary', dbCol: 'about_summary', label: 'About Ministry Summary [about_summary]' },
						{ key: 'prayer_focus', dbCol: 'prayer_focus', label: 'Prayer Focus [prayer_focus]' }
					]
				};

				var HEADER_SYNONYMS = {
					code: ['event code', 'workshop code', 'impl code', 'implementation code', 'record code', 'code', 'ref'],
					req_code: ['request code', 'req code', 'restock code', 'code'],
					program: ['training program', 'program', 'course', 'curriculum'],
					nation: ['nation (auto)', 'nation auto', 'nation', 'country', 'nation name', 'country name', 'scope key'],
					continent: ['continent', 'continent name'],
					region: ['region', 'region name', 'subregion'],
					iso_code: ['iso', 'iso code', 'iso3', 'country code'],
					start_date: ['start dates', 'start date', 'startdate', 'date started', 'event date', 'start'],
					end_date: ['end dates', 'end date', 'enddate', 'date ended', 'completion date', 'finish date', 'end'],
					grad_date: ['expected / actual graduation date', 'expected graduation date', 'actual graduation date', 'graduation date', 'grad dates', 'grad date', 'dist date', 'distribution date'],
					host: ['host church / org', 'host church / leader', 'host church', 'host', 'leader', 'facilitator', 'trainer'],
					church: ['host church / org', 'host church', 'church name', 'class name', 'church', 'host'],
					location: ['location / venue / city', 'location / city', 'location', 'venue', 'city', 'town', 'district', 'address'],
					churches: ['churches (# churches)', 'churches (#churches)', '# churches', '#churches', 'no of churches', 'no. of churches', 'number of churches', 'churches trained', 'churches', 'church count', 'local churches'],
					participants: ['trainees (# participants)', 'trainees (#participants)', '# participants (trainees)', '#participants (trainees)', 'participants (trainees)', '# participants', '#participants', '# trainees', '#trainees', 'participants', 'trainees', 'teachers trained', 'trained', 'attendance', 'attendees'],
					target: ['target children', 'target youth', 'target participants', 'target'],
					enrolled: ['actual enrolled', 'current enrolled', 'enrolled participants', 'enrolled', 'being taught'],
					graduated: ['graduated children', 'graduated participants', 'graduated', 'grads', 'grad children'],
					materials_issued: ['abs issued', 'ab issued', 'materials issued', 'books issued', 'issued'],
					materials_used: ['abs used', 'materials used', 'books used'],
					continuing: ['continuing (yes/no)', 'continuing next semester', 'continuing', 'continue', 'next semester'],
					reason_text: ['halt / no-continue reason', 'halt reason', 'non-continue reason', 'reason', 'notes'],
					cancel_reason: ['notes / cancellation reason', 'cancellation reason', 'cancel reason', 'notes', 'reason'],
					semester: ['current semester', 'semester', 'sem', 'term'],
					status: ['semester status', 'workshop status', 'implementation status', 'status', 'state', 'stage'],
					tb_used: ['tbs used', 'tb used', 'primary book', 'teacher book', 'teachers book'],
					ab_used: ['abs used', 'ab used', 'secondary book', 'activity book', 'workbook'],
					ab_impl: ['ab implementation', 'ab impl.', 'ab impl', 'ab to impl'],
					trainee_paid_books: ['books paid by trainee', 'trainee paid books', 'paid by trainee'],
					materials_issued_by_national: ['issued by national ministry', 'issued by national', 'materials issued by national', 'national issued'],
					init_qty: ['init qty', 'initial opening stock', 'initial stock', 'opening stock', 'quantity', 'qty', 'stock'],
					quantity: ['quantity requested', 'quantity', 'qty', 'books requested', 'amount'],
					language: ['material language', 'language', 'lang'],
					material_type: ['material type', 'material', 'book type'],
					plan_year: ['plan year', 'target year', 'year'],
					target_events: ['target events', 'planned events', 'annual target', 'events target'],
					record_code: ['linked workshop / impl code', 'record code', 'event code', 'workshop code', 'impl code', 'code'],
					record_type: ['record type', 'entity type', 'type'],
					story_title: ['story title', 'title', 'headline'],
					story_type: ['story category', 'story type'],
					subject_role: ['subject role', 'person role'],
					story_caption: ['story / testimony text', 'story / testimony caption', 'story caption', 'testimony', 'caption', 'narrative', 'summary'],
					direct_quote: ['direct quote', 'quote'],
					multiplication_depth: ['multiplication depth', 'generations', 'gen', 'depth'],
					consent_status: ['consent status', 'consent', 'safeguarding'],
					drive_url: ['google drive story folder / link', 'google drive story folder', 'drive folder link', 'stories?', 'stories', 'story folder', 'stories folder', 'story link', 'stories link', 'google drive folder', 'drive link', 'drive url', 'google drive', 'photo link', 'photos', 'folder', 'media', 'drive'],
					full_name: ['member full name', 'full name', 'name', 'leader name', 'member name', 'user name'],
					first_name: ['first name', 'given name'],
					last_name: ['last name', 'surname', 'family name'],
					email: ['email address', 'email', 'user email'],
					role: ['leadership / ministry role', 'user role', 'role', 'position'],
					phone_country_code: ['phone dial code', 'phone code', 'dial code', 'country dial'],
					phone_number: ['phone number', 'phone', 'mobile', 'whatsapp', 'telephone'],
					jurisdiction_scope: ['jurisdiction scope', 'jurisdiction', 'scope'],
					programs: ['restricted programs', 'allowed programs', 'assigned programs', 'programs'],
					is_comms: ['communications role', 'is comms', 'comms'],
					group_type: ['group type', 'group', 'board or staff', 'category'],
					role_title: ['board / staff title', 'role title', 'board role', 'staff title', 'title'],
					year_joined: ['year joined', 'joined', 'start year'],
					expertise_area: ['expertise area', 'expertise', 'specialty'],
					member_status: ['member status', 'active status'],
					year_left: ['year left', 'left year'],
					affiliation: ['church / org affiliation', 'affiliation', 'organization', 'home church'],
					city: ['office city', 'city', 'town'],
					bio: ['short bio', 'biography', 'bio', 'profile'],
					nd_name: ['national director name', 'national director', 'nd name'],
					nd_email: ['national director email', 'nd email'],
					coord_name: ['teacher / coordinator name', 'coordinator name', 'coordinator', 'coord name'],
					coord_phone: ['coordinator phone number', 'coordinator phone', 'coord phone'],
					coord_email: ['coordinator email address', 'coordinator email', 'coord email'],
					ee_started_year: ['ee started year', 'ee started', 'founded year'],
					multiplying_status: ['multiplying status', 'nation status', 'stage'],
					multiplying_year: ['multiplying year'],
					gov_reg_status: ['gov registration status', 'gov reg status', 'registration status', 'legal status'],
					gov_reg_year: ['gov registration year', 'gov reg year', 'registration year'],
					gov_reg_number: ['gov registration number', 'gov reg number', 'registration number', 'reg number'],
					office_city: ['national office city', 'office city', 'headquarters'],
					about_summary: ['about ministry summary', 'about summary', 'about', 'overview'],
					prayer_focus: ['prayer focus', 'prayer'],
					requester_name: ['requester name', 'requested by'],
					requester_email: ['requester email'],
					tracking_info: ['waybill / tracking info', 'tracking info', 'tracking', 'waybill'],
					approver_email: ['approver email', 'approver'],
					notes: ['notes', 'remarks', 'comments']
				};

				var CALCULATED_IGNORE_HEADERS = [
					'tb total', 'ab total', 'month', 'quarter', 'year',
					'total curr tb', 'total curr ab', 'curr tb', 'curr ab',
					'total used tb', 'total used ab', 'used tb', 'used ab'
				];

				function normalizeHeaderForMatch(rawH) {
					return String(rawH || '')
						.replace(/^\uFEFF/, '')
						.replace(new RegExp('\\[[^\\]]+\\]', 'g'), ' ')
						.toLowerCase()
						.replace(new RegExp('[_/\\\\-]+', 'g'), ' ')
						.replace(/[^\w\s#?+]/g, ' ')
						.replace(/\s+/g, ' ')
						.trim();
				}

				function isWideInventoryMatrixHeader(headerText) {
					var norm = String(headerText || '').trim();
					if (!norm || /^total\s+/i.test(norm) || /curr|used|remaining/i.test(norm)) return false;
					if (/^(?:init(?:ial)?|opening)\s+(?:tb|ab|teacher\x27?s?\s*books?|activity\s*books?)$/i.test(norm)) return true;
					if (/^(?:init(?:ial)?|opening)?\s*[A-Za-z\(\)\-\s]+?\s+(?:tb|ab|teacher\x27?s?\s*books?|activity\s*books?)$/i.test(norm)) return true;
					if (/^(?:init(?:ial)?|opening)?\s*(?:tb|ab)\s*[\(\-\s]+[A-Za-z\(\)\-\s]+[\)]?$/i.test(norm)) return true;
					return false;
				}

				function isWideProgramMatrixHeader(headerText) {
					var norm = String(headerText || '').toLowerCase().trim();
					var progs = (window.EEMTS_IMPORTER_CFG && Array.isArray(window.EEMTS_IMPORTER_CFG.programs)) ? window.EEMTS_IMPORTER_CFG.programs : [];
					return progs.some(function (p) {
						return p.name === norm || p.prefix === norm;
					});
				}

				function parseDelimitedRows(text) {
					var cleanText = String(text || '').replace(/^\uFEFF/, '');
					var rows = [];
					var row = [];
					var cur = '';
					var inQ = false;
					var firstLine = cleanText.split(/\r\n|\r|\n/)[0] || '';
					var delim = (firstLine.indexOf('\t') !== -1 && firstLine.indexOf(',') === -1) ? '\t' : ',';
					for (var i = 0; i < cleanText.length; i++) {
						var ch = cleanText[i];
						var nx = cleanText[i + 1];
						if (inQ) {
							if (ch === '"' && nx === '"') { cur += '"'; i++; }
							else if (ch === '"') { inQ = false; }
							else { cur += ch; }
						} else {
							if (ch === '"') { inQ = true; }
							else if (ch === delim) { row.push(cur.trim()); cur = ''; }
							else if (ch === '\n' || ch === '\r') {
								if (ch === '\r' && nx === '\n') i++;
								row.push(cur.trim());
								if (row.some(function (c) { return c !== ''; })) rows.push(row);
								row = []; cur = '';
							} else { cur += ch; }
						}
					}
					if (cur.length > 0 || row.length > 0) {
						row.push(cur.trim());
						if (row.some(function (c) { return c !== ''; })) rows.push(row);
					}
					return rows;
				}

				/**
				 * Analyzes up to 5 non-empty sample values in a column to infer its semantic data type.
				 */
				function profileColumnSamples(colIdx, dataRows) {
					var samples = [];
					for (var r = 0; r < dataRows.length && samples.length < 5; r++) {
						var v = (dataRows[r] && dataRows[r][colIdx] != null) ? String(dataRows[r][colIdx]).trim() : '';
						if (v !== '' && !/^(true|false|n\/a|-|—)$/i.test(v)) samples.push(v);
					}
					var prof = {
						hasSamples: samples.length > 0,
						isDate: false,
						isEmail: false,
						isPhone: false,
						isDriveUrl: false,
						isYesNo: false,
						isStatus: false,
						isCode: false,
						isNation: false,
						isProgram: false,
						isNumeric: false,
						isLanguage: false
					};
					if (!samples.length) return prof;

					var knownNations = (window.EEMTS_IMPORTER_CFG && Array.isArray(window.EEMTS_IMPORTER_CFG.nations)) ? window.EEMTS_IMPORTER_CFG.nations : [];
					var knownProgs = (window.EEMTS_IMPORTER_CFG && Array.isArray(window.EEMTS_IMPORTER_CFG.programs)) ? window.EEMTS_IMPORTER_CFG.programs : [];

					var dateHits = 0, emailHits = 0, phoneHits = 0, driveHits = 0, ynHits = 0, statusHits = 0, codeHits = 0, natHits = 0, progHits = 0, numHits = 0, langHits = 0;
					samples.forEach(function (s) {
						var sl = s.toLowerCase();
						if (/^(?:\d{4}[-\/]\d{1,2}[-\/]\d{1,2}|\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4}|\d{1,2}-[A-Za-z]{3}-\d{2,4})$/.test(s)) dateHits++;
						if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) emailHits++;
						if (/^\+?[\d\s().-]{7,20}$/.test(s) && s.replace(/\D/g, '').length >= 7 && !/^\d{4}-\d{2}-\d{2}$/.test(s)) phoneHits++;
						if (/drive\.google\.com|\/folders\/|\/file\/d\/|^folders\//i.test(s)) driveHits++;
						if (/^(yes|no|y|n)$/i.test(s)) ynHits++;
						if (/^(scheduled|confirmed|pending|completed|cancelled|currently ongoing|ongoing|graduated|halted)$/i.test(s)) statusHits++;
						if (/^(?:HFK|IMP|DSC|XEE|FTK|EE4G|CEE|FLP|WVR|JEE|EVE|WAWL|PEE|SYF|CAS|RSK)-[A-Z0-9-]+$/i.test(s)) codeHits++;
						if (knownNations.indexOf(sl) !== -1 || sl === 'united states' || sl === 'czechia') natHits++;
						if (knownProgs.some(function (p) { return p.name === sl || p.prefix === sl; })) progHits++;
						if (/^[\d,]+(?:\.\d+)?$/.test(s)) numHits++;
						if (/^(english|french|african french|swahili|kiswahili|portuguese|spanish|arabic|mandarin|amharic|oromo|kirundi|chichewa|afrikaans)/i.test(sl)) langHits++;
					});

					var half = Math.ceil(samples.length / 2);
					prof.isDate = dateHits >= half;
					prof.isEmail = emailHits >= half;
					prof.isPhone = phoneHits >= half;
					prof.isDriveUrl = driveHits >= 1;
					prof.isYesNo = ynHits >= half;
					prof.isStatus = statusHits >= half;
					prof.isCode = codeHits >= half;
					prof.isNation = natHits >= half;
					prof.isProgram = progHits >= half;
					prof.isNumeric = numHits >= half && !prof.isPhone && !prof.isDate;
					prof.isLanguage = langHits >= half;
					return prof;
				}

				/**
				 * Scores every candidate target field for a column by combining header lexical similarity
				 * and sample data type compatibility.
				 */
				function scoreColumnCandidates(colHeader, dsKey, sampleProf) {
					var rawH = String(colHeader || '').trim();
					var norm = normalizeHeaderForMatch(rawH);
					var results = [];
					if (!norm) return results;
					if (dsKey !== 'strategic_plans' && CALCULATED_IGNORE_HEADERS.indexOf(norm) !== -1) {
						return results;
					}
					if (dsKey === 'inventory') {
						if (/^total\s+/i.test(norm)) return results;
						if (isWideInventoryMatrixHeader(rawH)) {
							return [{ key: 'matrix_stock', score: 120, reason: 'Matrix Stock Header' }];
						}
					}
					if (dsKey === 'strategic_plans' && isWideProgramMatrixHeader(rawH)) {
						return [{ key: 'matrix_program', score: 120, reason: 'Program Matrix Header' }];
					}

					var allowed = (TARGET_FIELDS_BY_DATASET[dsKey] || []).map(function (f) { return f.key; }).filter(Boolean);
					var hTokens = norm.split(' ').filter(Boolean);

					allowed.forEach(function (fKey) {
						var syns = HEADER_SYNONYMS[fKey] || [fKey.replace(/_/g, ' ')];
						var score = 0;
						var reason = '';

						// 1. Lexical header scoring
						for (var s = 0; s < syns.length; s++) {
							var cand = normalizeHeaderForMatch(syns[s]);
							if (!cand) continue;
							if (norm === cand) {
								if (100 > score) { score = 100; reason = 'Exact Header'; }
							} else if (cand.length >= 4 && norm.slice(-cand.length) === cand) {
								var sufScore = 84 + Math.min(10, Math.floor(cand.length / 3));
								if (sufScore > score) { score = sufScore; reason = 'Suffix Match'; }
							} else if (cand.length >= 4 && norm.indexOf(cand) !== -1) {
								var subScore = 66 + Math.min(12, Math.floor(cand.length / 2));
								if (subScore > score) { score = subScore; reason = 'Header Match'; }
							} else {
								var cTokens = cand.split(' ').filter(function (t) { return t.length >= 3; });
								if (cTokens.length > 0) {
									var overlap = cTokens.filter(function (t) { return hTokens.indexOf(t) !== -1; }).length;
									if (overlap > 0 && overlap === cTokens.length) {
										var tokScore = 62 + overlap * 4;
										if (tokScore > score) { score = tokScore; reason = 'Token Match'; }
									}
								}
							}
						}

						// 2. Sample data type boost / penalty when sample rows exist
						if (sampleProf && sampleProf.hasSamples) {
							if (['start_date', 'end_date', 'grad_date'].indexOf(fKey) !== -1) {
								if (sampleProf.isDate) { score += 22; reason = reason || 'Date Sample'; }
								else if (sampleProf.isNumeric || sampleProf.isEmail) score -= 40;
							}
							if (['email', 'coord_email', 'nd_email', 'requester_email', 'approver_email'].indexOf(fKey) !== -1) {
								if (sampleProf.isEmail) { score += 28; reason = reason || 'Email Sample'; }
								else score -= 35;
							}
							if (['phone_number', 'coord_phone'].indexOf(fKey) !== -1) {
								if (sampleProf.isPhone) { score += 28; reason = reason || 'Phone Sample'; }
								else if (sampleProf.isEmail || sampleProf.isDate) score -= 35;
							}
							if (fKey === 'drive_url') {
								if (sampleProf.isDriveUrl) { score += 30; reason = reason || 'Drive Link'; }
							}
							if (['continuing', 'materials_issued_by_national'].indexOf(fKey) !== -1) {
								if (sampleProf.isYesNo) { score += 24; reason = reason || 'Yes/No Sample'; }
							}
							if (fKey === 'status') {
								if (sampleProf.isStatus) { score += 26; reason = reason || 'Status Sample'; }
							}
							if (['code', 'record_code', 'req_code'].indexOf(fKey) !== -1) {
								if (sampleProf.isCode) { score += 26; reason = reason || 'Code Pattern'; }
							}
							if (fKey === 'nation') {
								if (sampleProf.isNation) { score += 26; reason = reason || 'Nation Sample'; }
							}
							if (fKey === 'program') {
								if (sampleProf.isProgram) { score += 26; reason = reason || 'Program Sample'; }
							}
							if (fKey === 'language') {
								if (sampleProf.isLanguage) { score += 22; reason = reason || 'Language Sample'; }
							}
							if (['churches', 'participants', 'target', 'enrolled', 'graduated', 'tb_used', 'ab_used', 'ab_impl', 'trainee_paid_books', 'materials_issued', 'materials_used', 'init_qty', 'quantity', 'target_events'].indexOf(fKey) !== -1) {
								if (sampleProf.isNumeric) { score += 14; reason = reason || 'Numeric Sample'; }
								else if (sampleProf.isDate || sampleProf.isEmail || sampleProf.isDriveUrl) score -= 45;
							}
							if (['host', 'church', 'coord_name', 'full_name', 'location'].indexOf(fKey) !== -1) {
								if (sampleProf.isEmail || sampleProf.isPhone || sampleProf.isDate || sampleProf.isNumeric) score -= 35;
							}
						}

						if (score >= 55) {
							results.push({ key: fKey, score: score, reason: reason || 'Smart Match' });
						}
					});

					results.sort(function (a, b) { return b.score - a.score; });
					return results;
				}

				function guessMappingKey(colHeader, dsKey, sampleProf) {
					var cands = scoreColumnCandidates(colHeader, dsKey, sampleProf || null);
					return cands.length ? cands[0].key : '';
				}

				/**
				 * Conflict-free sheet-wide assignment: assigns highest-confidence matches first so two columns
				 * do not accidentally steal the same target DB column.
				 */
				function autoMapSheetColumns(headers, dataRows, dsKey) {
					var colChoices = new Array(headers.length).fill('');
					var colMeta = new Array(headers.length).fill(null);
					var allPairs = [];

					headers.forEach(function (h, idx) {
						var prof = profileColumnSamples(idx, dataRows);
						var cands = scoreColumnCandidates(h, dsKey, prof);
						cands.forEach(function (c) {
							allPairs.push({ idx: idx, key: c.key, score: c.score, reason: c.reason });
						});
					});

					allPairs.sort(function (a, b) { return b.score - a.score; });
					var usedKeys = {};
					allPairs.forEach(function (pair) {
						if (colChoices[pair.idx] !== '') return;
						var allowMulti = (pair.key === 'matrix_stock' || pair.key === 'matrix_program');
						if (!allowMulti && usedKeys[pair.key]) return;
						colChoices[pair.idx] = pair.key;
						colMeta[pair.idx] = { score: pair.score, reason: pair.reason };
						if (!allowMulti) usedKeys[pair.key] = true;
					});

					return { choices: colChoices, meta: colMeta };
				}

				/**
				 * Scans the top 15 non-empty rows to locate the true header row (e.g., Row 5 in Hope for Kids
				 * Workshop & Implementation sheets where Rows 1-4 are title/KPI banners).
				 */
				function detectTableHeaderAndData(parsedRows, dsKey) {
					if (!parsedRows.length) return { headerRowIdx: 0, headers: [], dataRows: [] };
					var bestIdx = 0;
					var bestScore = -1;
					var limit = Math.min(15, parsedRows.length);
					for (var r = 0; r < limit; r++) {
						var candidate = parsedRows[r];
						var nonEmptyCells = candidate.filter(function (c) { return String(c || '').trim() !== ''; });
						if (nonEmptyCells.length < 2) continue;
						var score = 0;
						for (var cIdx = 0; cIdx < candidate.length; cIdx++) {
							var cell = String(candidate[cIdx] || '').trim();
							if (!cell) continue;
							var mk = guessMappingKey(cell, dsKey, null);
							if (mk !== '') score += 3;
							if (/^(event code|implementation code|impl\.?\s*code|nation|start dates?|end dates?|graduation date|host church|church name|current semester|#\s*churches|#\s*participants|trainees|semester status|status|tb used|ab used|init\s+)/i.test(cell)) {
								score += 4;
							}
						}
						if (score > bestScore) {
							bestScore = score;
							bestIdx = r;
						}
					}
					if (bestScore <= 0) bestIdx = 0;
					return {
						headerRowIdx: bestIdx,
						headers: parsedRows[bestIdx] || [],
						dataRows: parsedRows.slice(bestIdx + 1)
					};
				}

				function colIndexToLetter(idx) {
					var n = idx + 1;
					var letters = '';
					while (n > 0) {
						var rem = (n - 1) % 26;
						letters = String.fromCharCode(65 + rem) + letters;
						n = Math.floor((n - 1) / 26);
					}
					return letters;
				}

				function updateDbSchemaGuide() {
					var guideEl = document.getElementById('imp-db-schema-guide');
					if (!guideEl) return;
					var dsKey = document.getElementById('imp-target-dataset')?.value || 'workshops';
					var fields = (TARGET_FIELDS_BY_DATASET[dsKey] || []).filter(function (f) { return f.key !== ''; });
					var tableLabel = DATASET_TARGET_TABLES[dsKey] || 'wp_eemts_records';

					var mappedKeys = {};
					var mappedCount = 0;
					document.querySelectorAll('.imp-col-sel').forEach(function (sel) {
						if (sel.value) {
							mappedKeys[sel.value] = true;
							mappedCount++;
						}
					});

					var chipsHtml = fields.map(function (f) {
						var isDone = Boolean(mappedKeys[f.key]);
						var cls = isDone ? 'eemts-adm-pill-ok' : (f.req ? 'eemts-adm-pill-warn' : 'eemts-adm-pill-neutral');
						var prefix = isDone ? '✓ ' : (f.req ? '* ' : '');
						return '<span class="eemts-adm-pill ' + cls + '" style="font-size:11.5px;">'
							+ prefix + f.label.replace(/\s*\[.*\]$/, '') + ' <code style="font-size:10.5px;background:rgba(0,0,0,0.06);padding:1px 4px;border-radius:4px;">' + f.dbCol + '</code>'
							+ '</span>';
					}).join('');

					guideEl.innerHTML = ''
						+ '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px;">'
						+ '  <span style="font-size:12.5px;font-weight:700;color:#003595;">Target EEMTS Database Table: <code style="background:#ebf0f9;padding:2px 7px;border-radius:6px;">' + tableLabel + '</code> &nbsp;<span class="eemts-adm-pill eemts-adm-pill-blue">' + mappedCount + ' Column(s) Matched</span></span>'
						+ '  <span style="font-size:11.5px;color:var(--ee-muted);"><strong>✓</strong> Mapped &nbsp;&bull;&nbsp; <strong>*</strong> Recommended &nbsp;&bull;&nbsp; Select any dropdown below to override</span>'
						+ '</div>'
						+ '<div style="display:flex;flex-wrap:wrap;gap:6px;">' + chipsHtml + '</div>';
				}

				function rebuildColumnMapper() {
					if (!impMapperGrid || !impCsvArea) return;
					var prevSelected = {};
					impMapperGrid.querySelectorAll('.imp-col-sel').forEach(function (sel) {
						prevSelected[sel.name] = sel.value;
					});

					var dsKey = document.getElementById('imp-target-dataset')?.value || 'workshops';
					var fields = TARGET_FIELDS_BY_DATASET[dsKey] || TARGET_FIELDS_BY_DATASET.workshops;
					var parsed = parseDelimitedRows(impCsvArea.value || '');
					var detected = detectTableHeaderAndData(parsed, dsKey);
					var headers = detected.headers;
					var firstRow = detected.dataRows.length ? detected.dataRows[0] : [];

					if (!headers.length) {
						impMapperGrid.innerHTML = '<div class="eemts-adm-muted" style="font-size:12.5px;">Return to Step 1 and paste spreadsheet rows or fetch a Google Sheet first.</div>';
						updateDbSchemaGuide();
						return;
					}

					var autoRes = autoMapSheetColumns(headers, detected.dataRows, dsKey);
					var bannerNote = detected.headerRowIdx > 0
						? '<div style="grid-column:1 / -1;background:#ebf0f9;border:1px solid #cfe0f5;border-radius:10px;padding:8px 12px;font-size:12px;color:#003595;font-weight:600;">Smart Header Detection: Automatically skipped ' + detected.headerRowIdx + ' title/banner row(s) above the table headers.</div>'
						: '';

					impMapperGrid.innerHTML = bannerNote + headers.map(function (h, idx) {
						var fieldName = 'col_map[' + idx + ']';
						var hasManual = Object.prototype.hasOwnProperty.call(prevSelected, fieldName);
						var chosen = hasManual ? prevSelected[fieldName] : (autoRes.choices[idx] || '');
						var meta = (!hasManual && autoRes.meta[idx]) ? autoRes.meta[idx] : null;
						var isMatched = chosen !== '';
						var isMatrix = chosen === 'matrix_stock' || chosen === 'matrix_program';
						var isCurrCol = dsKey === 'inventory' && /^curr(?:ent)?\s+/i.test(String(h || '').trim());
						var pillCls = isMatrix ? 'eemts-adm-pill-blue' : (isMatched ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-neutral');
						var pillTxt = isMatrix
							? (chosen === 'matrix_stock' ? 'Init Stock (Auto)' : 'Matrix Auto')
							: (isMatched ? (meta && meta.reason ? meta.reason : 'Mapped') : (isCurrCol ? 'Curr Stock (Calc)' : 'Ignored'));

						var sampleVal = (firstRow[idx] != null && String(firstRow[idx]).trim() !== '')
							? String(firstRow[idx]).trim()
							: '';
						if (sampleVal.length > 42) sampleVal = sampleVal.slice(0, 39) + '...';

						var optsHtml = fields.map(function (f) {
							return '<option value="' + f.key + '"' + (f.key === chosen ? ' selected' : '') + '>' + f.label + '</option>';
						}).join('');

						var escImp = function (v) {
							return String(v == null ? '' : v)
								.replace(/&/g, '&amp;')
								.replace(/</g, '&lt;')
								.replace(/>/g, '&gt;')
								.replace(/"/g, '&quot;')
								.replace(/'/g, '&#39;');
						};

						var colLetter = colIndexToLetter(idx);
						return '<div class="imp-map-card" style="background:#ffffff;border:1.5px solid ' + (isMatched ? '#81a7a1' : 'var(--ee-border)') + ';border-radius:11px;padding:10px 12px;">'
							+ '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;margin-bottom:4px;">'
							+ '  <div style="font-size:12.5px;font-weight:700;color:#231f20;line-height:1.3;word-break:break-word;">'
							+ '    <span style="display:inline-block;background:#eef2f6;color:#4a5568;font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:5px;margin-right:5px;">Col ' + colLetter + '</span>'
							+      escImp(h || ('Column ' + (idx + 1)))
							+ '  </div>'
							+ '  <span class="eemts-adm-pill imp-card-pill ' + pillCls + '" style="flex-shrink:0;">' + escImp(pillTxt) + '</span>'
							+ '</div>'
							+ '<div style="font-size:11px;color:var(--ee-muted);margin-bottom:7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">'
							+ (sampleVal ? ('Sample: <code style="color:#231f20;">' + escImp(sampleVal) + '</code>') : 'Sample: <em>(empty in row 1)</em>')
							+ '</div>'
							+ '<label for="imp-col-sel-' + idx + '" style="display:block;font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#003595;margin-bottom:3px;">Target EEMTS Database Column:</label>'
							+ '<input type="hidden" name="col_header[' + idx + ']" value="' + escImp(h) + '">'
							+ '<select id="imp-col-sel-' + idx + '" name="' + fieldName + '" class="eemts-adm-select imp-col-sel">' + optsHtml + '</select>'
							+ '</div>';
					}).join('');

					impMapperGrid.querySelectorAll('.imp-col-sel').forEach(function (sel) {
						sel.addEventListener('change', function () {
							var card = sel.closest('.imp-map-card');
							var pill = card ? card.querySelector('.imp-card-pill') : null;
							var val = sel.value;
							var isM = val !== '';
							var isMat = val === 'matrix_stock' || val === 'matrix_program';
							if (card) card.style.borderColor = isM ? '#81a7a1' : 'var(--ee-border)';
							if (pill) {
								pill.className = 'eemts-adm-pill imp-card-pill ' + (isMat ? 'eemts-adm-pill-blue' : (isM ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-neutral'));
								pill.textContent = isMat ? (val === 'matrix_stock' ? 'Init Stock (Auto)' : 'Matrix Auto') : (isM ? 'Manual Map' : 'Ignored');
							}
							updateDbSchemaGuide();
						});
					});

					updateDbSchemaGuide();
				}

				function renderDryRunPreview() {
					if (!impPreviewBox || !impCsvArea) return;
					var dsKey = document.getElementById('imp-target-dataset')?.value || 'workshops';
					var parsed = parseDelimitedRows(impCsvArea.value || '');
					var detected = detectTableHeaderAndData(parsed, dsKey);
					if (detected.dataRows.length < 1) {
						impPreviewBox.innerHTML = '<div class="eemts-adm-alert eemts-adm-alert-error">Add a header row and at least 1 data row in Step 1 before previewing.</div>';
						return;
					}
					var headers = detected.headers;
					var dataRows = detected.dataRows;
					var sels = Array.from(document.querySelectorAll('.imp-col-sel'));
					var mapByIdx = sels.map(function (s) { return s.value; });
					var codeIdx = mapByIdx.indexOf('code');
					var reqCodeIdx = mapByIdx.indexOf('req_code');
					var emailIdx = mapByIdx.indexOf('email');
					var natIdx = mapByIdx.indexOf('nation');
					var defNat = (document.getElementById('imp-default-nation')?.value || '').trim().toLowerCase();
					var knownNations = (window.EEMTS_IMPORTER_CFG && Array.isArray(window.EEMTS_IMPORTER_CFG.nations)) ? window.EEMTS_IMPORTER_CFG.nations : [];
					var needsNation = (['users', 'stories'].indexOf(dsKey) === -1);

					var seenKeys = {};
					var newCnt = 0;
					var dupCnt = 0;
					var errCnt = 0;

					var evaluatedRows = dataRows.map(function (r) {
						var rawNat = (natIdx !== -1 && r[natIdx]) ? r[natIdx].trim().toLowerCase() : defNat;
						var natValid = !needsNation || (rawNat !== '' && (knownNations.length === 0 || knownNations.indexOf(rawNat) !== -1 || rawNat === 'united states' || rawNat === 'czechia'));
						if (!natValid) {
							errCnt++;
							return { cells: r, statusBadge: '<span class="eemts-adm-pill eemts-adm-pill-err">Error: Unknown Nation</span>' };
						}
						if (dsKey === 'inventory') {
							var activeLangSet = {};
							for (var ci = 0; ci < headers.length; ci++) {
								if (mapByIdx[ci] === 'matrix_stock' && r[ci]) {
									var numVal = parseInt(String(r[ci]).replace(/\D/g, ''), 10) || 0;
									if (numVal > 0) {
										var langLbl = String(headers[ci]).replace(/^init(?:ial)?\s+/i, '').replace(/\s+(?:tb|ab|teacher.*|activity.*)$/i, '').trim() || 'English';
										activeLangSet[langLbl] = true;
									}
								}
							}
							var activeLangList = Object.keys(activeLangSet);
							newCnt++;
							// Labels come from the CSV's column headers: escape before building HTML.
							var escLang = function (v) {
								return String(v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
							};
							var badgeLbl = activeLangList.length
								? ('Import Initial: ' + activeLangList.map(escLang).join(', '))
								: 'Skip (0 Stock — Add at Setup)';
							return { cells: r, statusBadge: '<span class="eemts-adm-pill ' + (activeLangList.length ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-neutral') + '">' + badgeLbl + '</span>' };
						}
						if (dsKey === 'users') {
							var em = (emailIdx !== -1 && r[emailIdx]) ? r[emailIdx].trim().toLowerCase() : '';
							if (!em || em.indexOf('@') === -1) {
								errCnt++;
								return { cells: r, statusBadge: '<span class="eemts-adm-pill eemts-adm-pill-err">Error: Invalid Email</span>' };
							}
							if (seenKeys[em]) {
								dupCnt++;
								return { cells: r, statusBadge: '<span class="eemts-adm-pill eemts-adm-pill-warn">Deduplicate / Merge</span>' };
							}
							seenKeys[em] = true;
							newCnt++;
							return { cells: r, statusBadge: '<span class="eemts-adm-pill eemts-adm-pill-ok">Ready (Upsert)</span>' };
						}
						var primaryKey = '';
						if (codeIdx !== -1 && r[codeIdx]) primaryKey = r[codeIdx].trim().toUpperCase();
						else if (reqCodeIdx !== -1 && r[reqCodeIdx]) primaryKey = r[reqCodeIdx].trim().toUpperCase();
						else primaryKey = rawNat + '|' + r.slice(0, 4).join('|').toLowerCase();

						if (seenKeys[primaryKey]) {
							dupCnt++;
							return { cells: r, statusBadge: '<span class="eemts-adm-pill eemts-adm-pill-warn">Deduplicate / Merge</span>' };
						}
						seenKeys[primaryKey] = true;
						newCnt++;
						return { cells: r, statusBadge: '<span class="eemts-adm-pill eemts-adm-pill-ok">Ready (Upsert)</span>' };
					});

					var escPreview = function (v) {
						return String(v == null ? '' : v)
							.replace(/&/g, '&amp;')
							.replace(/</g, '&lt;')
							.replace(/>/g, '&gt;')
							.replace(/"/g, '&quot;')
							.replace(/'/g, '&#39;');
					};

					var headCells = '<th>Validation</th>' + headers.map(function (h, i) {
						var mk = mapByIdx[i] || 'ignored';
						return '<th>' + escPreview(h || ('Col ' + (i + 1))) + '<div style="font-size:10px;color:#003595;">→ ' + escPreview(mk) + '</div></th>';
					}).join('');

					var bodyRows = evaluatedRows.slice(0, 12).map(function (ev) {
						return '<tr><td>' + ev.statusBadge + '</td>' + headers.map(function (_, i) {
							return '<td>' + (ev.cells[i] ? escPreview(ev.cells[i]) : '<span class="eemts-adm-muted">—</span>') + '</td>';
						}).join('') + '</tr>';
					}).join('');

					impPreviewBox.innerHTML = '<div class="eemts-adm-alert ' + (errCnt > 0 ? 'eemts-adm-alert-error' : 'eemts-adm-alert-success') + '" style="margin-bottom:12px;">'
						+ '<strong>Step 3 Validation Summary:</strong> ' + newCnt + ' ready row(s), ' + dupCnt + ' duplicate row(s) will merge safely, ' + errCnt + ' row(s) flagged with validation issues.'
						+ '</div>'
						+ '<div style="overflow-x:auto;border:1px solid var(--ee-border);border-radius:12px;">'
						+ '<table class="eemts-adm-table"><thead><tr>' + headCells + '</tr></thead><tbody>' + bodyRows + '</tbody></table>'
						+ '</div>';
				}

document.getElementById('imp-target-dataset')?.addEventListener('change', function () {
					syncDatasetSpecificUi();
					if (impMapperGrid) impMapperGrid.innerHTML = '';
					rebuildColumnMapper();
				});
				document.getElementById('imp-auto-map-btn')?.addEventListener('click', function () {
					if (impMapperGrid) impMapperGrid.innerHTML = '';
					rebuildColumnMapper();
				});

				impFileInp?.addEventListener('change', function (e) {
					var f = e.target.files && e.target.files[0];
					if (!f) return;
					var reader = new FileReader();
					reader.onload = function (ev) {
						if (impCsvArea) {
							impCsvArea.value = String(ev.target.result || '');
							if (impMapperGrid) impMapperGrid.innerHTML = '';
							setImporterStep('2');
						}
					};
					reader.readAsText(f);
				});

				document.getElementById('imp-fetch-gsheet-btn')?.addEventListener('click', async function () {
					var btn = this;
					var rawUrl = (document.getElementById('imp-gsheet-url')?.value || '').trim();
					var tabName = (document.getElementById('imp-gsheet-tab')?.value || '').trim();
					if (!rawUrl) {
						alert('Please enter a Google Sheets URL or Sheet ID.');
						return;
					}
					var cfgObj = window.EEMTS_IMPORTER_CFG || {};
					btn.disabled = true;
					btn.textContent = 'Fetching...';
					try {
						var resp = await fetch(cfgObj.fetchUrl || '/wp-json/eemts/v1/admin/fetch-gsheet', {
							method: 'POST',
							credentials: 'same-origin',
							headers: {
								'Content-Type': 'application/json',
								'X-WP-Nonce': cfgObj.restNonce || ''
							},
							body: JSON.stringify({ sheetUrl: rawUrl, tabName: tabName })
						});
						var data = await resp.json();
						if (!resp.ok || !data.csv) {
							throw new Error((data && (data.error || data.message)) || ('HTTP ' + resp.status));
						}
						if (impCsvArea) {
							impCsvArea.value = String(data.csv);
							if (impMapperGrid) impMapperGrid.innerHTML = '';
							setImporterStep('2');
						}
					} catch (err) {
						alert('Google Sheets Fetch Notice: ' + err.message);
					} finally {
						btn.disabled = false;
						btn.textContent = 'Fetch Sheet';
					}
				});

				rebuildColumnMapper();

				if (window.EEMTS_ADMIN_ANALYTICS && window.Chart) {
					var ad = window.EEMTS_ADMIN_ANALYTICS;
					Chart.defaults.font.family = "'Open Sans'";
					Chart.defaults.color = '#7b858b';
					var tipStyle = {
						backgroundColor: '#ffffff',
						titleColor: '#231f20',
						bodyColor: '#231f20',
						borderColor: '#e4e8ec',
						borderWidth: 1,
						padding: 10,
						cornerRadius: 10,
						displayColors: true
					};

					var trajCanvas = document.getElementById('eemtsAdminTrajectoryChart');
					if (trajCanvas) {
						var tLabels = ad.trendLabels.length ? ad.trendLabels : ['Today'];
						var tEvents = ad.trendEvents.length ? ad.trendEvents : [0];
						var tUsers  = ad.trendUsers.length ? ad.trendUsers : [0];
						new Chart(trajCanvas, {
							type: 'bar',
							data: {
								labels: tLabels,
								datasets: [
									{ label: 'Views & Actions', data: tEvents, backgroundColor: '#003595', borderRadius: 8, maxBarThickness: 28 },
									{ label: 'Active Leaders', data: tUsers, backgroundColor: '#81a7a1', borderRadius: 8, maxBarThickness: 28 }
								]
							},
							options: {
								responsive: true,
								maintainAspectRatio: false,
								plugins: { legend: { display: false }, tooltip: tipStyle },
								scales: {
									x: { grid: { display: false }, border: { display: false } },
									y: { beginAtZero: true, border: { display: false }, grid: { color: '#eef2f6' }, ticks: { precision: 0 } }
								}
							}
						});
					}

					var devCanvas = document.getElementById('eemtsAdminDeviceChart');
					if (devCanvas) {
						var dLabels = ad.devLabels.length ? ad.devLabels : ['No Sessions Yet'];
						var dValues = ad.devValues.length ? ad.devValues : [1];
						var dColors = ad.devLabels.length ? ['#003595', '#4f87a9', '#81a7a1', '#d3b337'] : ['#e4e8ec'];
						new Chart(devCanvas, {
							type: 'doughnut',
							data: {
								labels: dLabels,
								datasets: [{ data: dValues, backgroundColor: dColors, borderWidth: 2, borderColor: '#ffffff', hoverOffset: 4 }]
							},
							options: {
								responsive: true,
								maintainAspectRatio: false,
								cutout: '72%',
								plugins: { legend: { display: false }, tooltip: tipStyle }
							}
						});
					}

					var geoCanvas = document.getElementById('eemtsAdminGeoChart');
					if (geoCanvas) {
						var gLabels = ad.geoLabels.length ? ad.geoLabels : ['Awaiting Visits'];
						var gEvents = ad.geoEvents.length ? ad.geoEvents : [0];
						var gUsers  = (ad.geoUsers && ad.geoUsers.length) ? ad.geoUsers : [0];
						new Chart(geoCanvas, {
							type: 'bar',
							data: {
								labels: gLabels,
								datasets: [
									{ label: 'Portal Views', data: gEvents, backgroundColor: '#003595', borderRadius: 6, maxBarThickness: 18 },
									{ label: 'Active Leaders', data: gUsers, backgroundColor: '#81a7a1', borderRadius: 6, maxBarThickness: 18 }
								]
							},
							options: {
								indexAxis: 'y',
								responsive: true,
								maintainAspectRatio: false,
								plugins: { legend: { display: false }, tooltip: tipStyle },
								scales: {
									x: { beginAtZero: true, border: { display: false }, grid: { color: '#eef2f6' }, ticks: { precision: 0 } },
									y: { grid: { display: false }, border: { display: false } }
								}
							}
						});
					}

					var featCanvas = document.getElementById('eemtsAdminFeaturesChart');
					if (featCanvas) {
						var fLabels = ad.featLabels.length ? ad.featLabels : ['Dashboard'];
						var fValues = ad.featValues.length ? ad.featValues : [0];
						new Chart(featCanvas, {
							type: 'bar',
							data: {
								labels: fLabels,
								datasets: [{ label: 'Interactions', data: fValues, backgroundColor: '#34635c', borderRadius: 8, maxBarThickness: 22 }]
							},
							options: {
								indexAxis: 'y',
								responsive: true,
								maintainAspectRatio: false,
								plugins: { legend: { display: false }, tooltip: tipStyle },
								scales: {
									x: { beginAtZero: true, border: { display: false }, grid: { color: '#eef2f6' }, ticks: { precision: 0 } },
									y: { grid: { display: false }, border: { display: false } }
								}
							}
						});
					}
				}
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
		$log_id = (int) ( $_POST['mail_log_id'] ?? 0 );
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
		$res   = \EEMTS\Auth\SessionManager::send_pin_reset_link( $email, true );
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
		$uid = (int) ( $_POST['user_id'] ?? 0 );
		$row = $uid > 0 ? $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}eemts_users WHERE id = %d", $uid ) ) : null;
		if ( ! $row ) {
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=users&err=' . rawurlencode( 'User not found.' ) ) );
			exit;
		}
		$setup_url = \EEMTS\Auth\SessionManager::issue_first_time_setup_link( (string) $row->email );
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

		$edit_id = (int) ( $_POST['edit_program_id'] ?? 0 );
		if ( $edit_id <= 0 && $prefix !== '' ) {
			$edit_id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$table} WHERE code_prefix = %s", $prefix ) );
		}

		$existing_row  = $edit_id > 0 ? $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d", $edit_id ) ) : null;
		$old_cfg       = $existing_row ? ( json_decode( (string) $existing_row->data_collection_config, true ) ?: [] ) : [];
		$old_story_cfg = $existing_row ? ( json_decode( (string) $existing_row->story_collection_config, true ) ?: [] ) : [];

		$lines     = isset( $_POST['checklist_lines'] )
			? array_values( array_filter( array_map( 'trim', explode( "\n", sanitize_textarea_field( wp_unslash( $_POST['checklist_lines'] ) ) ) ) ) )
			: ( is_array( $old_story_cfg['checklist'] ?? null ) ? $old_story_cfg['checklist'] : [] );
		$story_cfg = wp_json_encode( [
			'require_media' => ! empty( $_POST['require_media'] ),
			'min_words'     => max( 0, (int) ( $_POST['min_words'] ?? 30 ) ),
			'max_mb'        => 40,
			'checklist'     => $lines,
		] );
		$single_book = ! empty( $_POST['single_book_only'] );
		$p_ratio     = isset( $_POST['primary_per_trainee'] ) ? max( 0.0, (float) wp_unslash( $_POST['primary_per_trainee'] ) ) : (float) ( $old_cfg['primary_per_trainee'] ?? 1.0 );
		$s_ratio     = $single_book ? 0.0 : ( isset( $_POST['secondary_per_trainee'] ) ? max( 0.0, (float) wp_unslash( $_POST['secondary_per_trainee'] ) ) : (float) ( $old_cfg['secondary_per_trainee'] ?? 1.0 ) );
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
				$collision_id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$table} WHERE code_prefix = %s AND id != %d", $prefix, (int) $existing_row->id ) );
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
			'continent_id' => (int) ( $_POST['continent_id'] ?? 0 ),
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
			'id'           => (int) ( $_POST['nation_id'] ?? 0 ),
			'continent_id' => (int) ( $_POST['continent_id'] ?? 0 ),
			'region_id'    => (int) ( $_POST['region_id'] ?? 0 ),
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
		\EEMTS\Geography\JurisdictionManager::upsert_zone( [
			'nation_id'   => (int) ( $_POST['nation_id'] ?? 0 ),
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
		\EEMTS\Geography\JurisdictionManager::upsert_church( [
			'nation_id'  => (int) ( $_POST['nation_id'] ?? 0 ),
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
					'can_edit_records'      => ! empty( $_POST['can_edit_records'] ),
					'can_approve_records'   => ! empty( $_POST['can_approve_records'] ),
					'can_view_reports'      => ! empty( $_POST['can_view_reports'] ),
					'can_approve_logistics' => ! empty( $_POST['can_approve_logistics'] ),
					'can_archive_stories'   => ! empty( $_POST['can_archive_stories'] ),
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
		$nation_id  = (int) ( $_POST['nation_id'] ?? 0 );
		$program_id = (int) ( $_POST['program_id'] ?? 0 );
		$mat_type   = strtoupper( sanitize_text_field( wp_unslash( $_POST['material_type'] ?? 'AB' ) ) );
		$mat_type   = in_array( $mat_type, [ 'TB', 'AB' ], true ) ? $mat_type : 'AB';
		$language   = sanitize_text_field( wp_unslash( $_POST['language'] ?? 'English (US)' ) );
		$init_qty   = max( 0, (int) ( $_POST['init_qty'] ?? 0 ) );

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
		if ( ! in_array( $provider, [ 'gemini', 'google_v2', 'ollama' ], true ) ) {
			$provider = 'gemini';
		}
		update_option( Translator::OPTION_PROVIDER, $provider );
		self::save_secret_field( Translator::OPTION_API_KEY, 'translate_api_key', true );
		update_option( Translator::OPTION_GEMINI_MODEL, sanitize_text_field( wp_unslash( $_POST['gemini_model'] ?? Translator::DEFAULT_GEMINI_MODEL ) ) );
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
		$id     = (int) ( $_POST['id'] ?? 0 );
		$active = ! empty( $_POST['active'] ) ? 1 : 0;

		$map = [
			'program' => [ $wpdb->prefix . 'eemts_programs', 'programs' ],
			'region'  => [ $wpdb->prefix . 'eemts_regions', 'geography' ],
			'nation'  => [ $wpdb->prefix . 'eemts_nations', 'geography' ],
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
		$port = max( 1, min( 65535, (int) ( $_POST['smtp_port'] ?? 587 ) ) );

		update_option( SmtpMailer::OPTION_TRANSPORT, $transport );
		update_option( SmtpMailer::OPTION_FROM_NAME, sanitize_text_field( wp_unslash( $_POST['mail_from_name'] ?? 'EE Ministry Tracking System' ) ) );
		update_option( SmtpMailer::OPTION_FROM_EMAIL, sanitize_email( wp_unslash( $_POST['mail_from_email'] ?? '' ) ) );
		update_option( SmtpMailer::OPTION_REPLY_TO, sanitize_email( wp_unslash( $_POST['mail_reply_to'] ?? '' ) ) );
		update_option( SmtpMailer::OPTION_SMTP_HOST, sanitize_text_field( wp_unslash( $_POST['smtp_host'] ?? '' ) ) );
		update_option( SmtpMailer::OPTION_SMTP_PORT, $port );
		update_option( SmtpMailer::OPTION_SMTP_ENC, $enc );
		update_option( SmtpMailer::OPTION_SMTP_USER, sanitize_text_field( wp_unslash( $_POST['smtp_username'] ?? '' ) ) );
		$submitted_pass = (string) wp_unslash( $_POST['smtp_password'] ?? '' );
		if ( '' !== $submitted_pass ) {
			update_option( SmtpMailer::OPTION_SMTP_PASS, Crypto::encrypt( $submitted_pass ) );
		}
		$fo_enc = sanitize_key( wp_unslash( $_POST['failover_enc'] ?? 'tls' ) );
		update_option( SmtpMailer::OPTION_FAILOVER_HOST, sanitize_text_field( wp_unslash( $_POST['failover_host'] ?? '' ) ) );
		update_option( SmtpMailer::OPTION_FAILOVER_PORT, max( 1, min( 65535, (int) ( $_POST['failover_port'] ?? 587 ) ) ) );
		update_option( SmtpMailer::OPTION_FAILOVER_ENC, in_array( $fo_enc, [ 'tls', 'ssl', 'none' ], true ) ? $fo_enc : 'tls' );
		update_option( SmtpMailer::OPTION_FAILOVER_USER, sanitize_text_field( wp_unslash( $_POST['failover_user'] ?? '' ) ) );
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
		$slow = max( 100, min( 10000, (int) ( $_POST['slow_ms'] ?? SystemLogger::DEFAULT_SLOW_MS ) ) );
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

	public static function post_export_logs(): void {
		check_admin_referer( 'eemts_export_logs_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$rows = SystemLogger::query_logs( [ 'limit' => 500 ] );
		header( 'Content-Type: text/csv; charset=utf-8' );
		header( 'Content-Disposition: attachment; filename="eemts-system-logs-' . gmdate( 'Y-m-d' ) . '.csv"' );
		$out = fopen( 'php://output', 'w' );
		fputcsv( $out, [ 'ID', 'Timestamp', 'Level', 'Category', 'Message', 'Duration_ms', 'Memory_KB', 'User_Email', 'Request_URI', 'Context_JSON' ] );
		foreach ( $rows as $r ) {
			fputcsv( $out, [ $r->id, $r->logged_at, $r->level, $r->category, $r->message, $r->duration_ms, $r->memory_kb, $r->user_email, $r->request_uri, $r->context_json ] );
		}
		fclose( $out );
		exit;
	}

	public static function post_export_analytics_csv(): void {
		check_admin_referer( 'eemts_export_analytics_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$days = isset( $_POST['sa_days'] ) ? (int) $_POST['sa_days'] : 30;
		$sa   = SystemLogger::get_analytics_report( $days );

		header( 'Content-Type: text/csv; charset=utf-8' );
		header( 'Content-Disposition: attachment; filename="eemts-system-analytics-' . (int) $sa['days'] . 'd-' . gmdate( 'Y-m-d' ) . '.csv"' );
		$out = fopen( 'php://output', 'w' );
		fputcsv( $out, [ 'Timestamp', 'User_Email', 'Role', 'View_Or_Feature', 'Country', 'Region', 'City', 'Timezone', 'Device_Type', 'OS', 'Browser', 'Access_Mode', 'Network' ] );
		foreach ( (array) $sa['recentSessions'] as $r ) {
			fputcsv( $out, [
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
			] );
		}
		fclose( $out );
		exit;
	}


	private static function parse_csv_rows_php( string $raw ): array {
		if ( strncmp( $raw, "\xFF\xFE", 2 ) === 0 || strncmp( $raw, "\xFE\xFF", 2 ) === 0 ) {
			if ( function_exists( 'mb_convert_encoding' ) ) {
				$raw = (string) mb_convert_encoding( $raw, 'UTF-8', 'UTF-16' );
			}
		}
		$raw = (string) preg_replace( '/^\xEF\xBB\xBF/', '', $raw );
		if ( function_exists( 'seems_utf8' ) && ! seems_utf8( $raw ) ) {
			if ( function_exists( 'mb_convert_encoding' ) ) {
				$raw = (string) mb_convert_encoding( $raw, 'UTF-8', 'Windows-1252' );
			} elseif ( function_exists( 'iconv' ) ) {
				$conv = @iconv( 'Windows-1252', 'UTF-8//IGNORE', $raw );
				if ( is_string( $conv ) ) {
					$raw = $conv;
				}
			}
		}
		$raw = trim( $raw );
		if ( '' === $raw ) {
			return [];
		}

		$first_line = strtok( $raw, "\r\n" ) ?: '';
		$delim      = ( strpos( $first_line, "\t" ) !== false && strpos( $first_line, ',' ) === false ) ? "\t" : ',';

		$fp = fopen( 'php://temp', 'r+' );
		if ( false === $fp ) {
			return [];
		}
		fwrite( $fp, $raw );
		rewind( $fp );

		$rows = [];
		while ( ( $parsed = fgetcsv( $fp, 0, $delim, '"', '\\' ) ) !== false ) {
			if ( ! is_array( $parsed ) ) {
				continue;
			}
			$clean_row = array_map(
				static function ( $v ): string {
					$s = (string) $v;
					if ( function_exists( 'wp_check_invalid_utf8' ) ) {
						$s = wp_check_invalid_utf8( $s, true );
					}
					return trim( $s );
				},
				$parsed
			);
			if ( ! empty( array_filter( $clean_row, static fn( $v ) => '' !== $v ) ) ) {
				$rows[] = $clean_row;
			}
		}
		fclose( $fp );
		return $rows;
	}

	private static function extract_headers_and_data_php( array $rows ): array {
		$best_idx   = 0;
		$best_score = -1;
		$limit      = min( 15, count( $rows ) );

		for ( $r = 0; $r < $limit; $r++ ) {
			$cand = $rows[ $r ];
			$non_empty = array_filter( $cand, static fn( $v ) => '' !== trim( (string) $v ) );
			if ( count( $non_empty ) < 2 ) {
				continue;
			}
			$score = 0;
			foreach ( $cand as $cell ) {
				$c = strtolower( trim( (string) $cell ) );
				if ( '' === $c ) {
					continue;
				}
				if ( preg_match( '/^(event code|impl\.?\s*code|implementation code|nation|country|start date|end date|host church|church name|location|#\s*churches|#\s*participants|material language|status|tb used|ab used|init\s+|full name|email)/i', $c ) ) {
					$score += 4;
				} elseif ( null !== self::parse_matrix_stock_header_php( (string) $cell ) ) {
					$score += 3;
				}
			}
			if ( $score > $best_score ) {
				$best_score = $score;
				$best_idx   = $r;
			}
		}

		if ( $best_score <= 0 ) {
			$best_idx = 0;
		}

		return [
			'headerIdx' => $best_idx,
			'headers'   => $rows[ $best_idx ] ?? [],
			'dataRows'  => array_slice( $rows, $best_idx + 1 ),
		];
	}

	private static function server_guess_column_map_php( array $headers, string $dataset, array $sample_rows = [] ): array {
		$map  = [];
		$used = [];
		$synonyms = [
			'code'                         => [ 'event code', 'workshop code', 'impl code', 'implementation code', 'record code', 'code', 'ref' ],
			'req_code'                     => [ 'request code', 'req code', 'restock code', 'code' ],
			'program'                      => [ 'training program', 'program', 'course', 'curriculum' ],
			'nation'                       => [ 'nation (auto)', 'nation auto', 'nation', 'country', 'nation name', 'country name', 'scope key' ],
			'continent'                    => [ 'continent', 'continent name' ],
			'region'                       => [ 'region', 'region name', 'subregion' ],
			'iso_code'                     => [ 'iso', 'iso code', 'iso3', 'country code' ],
			'start_date'                   => [ 'start dates', 'start date', 'startdate', 'date started', 'event date', 'start' ],
			'end_date'                     => [ 'end dates', 'end date', 'enddate', 'date ended', 'completion date', 'finish date', 'end' ],
			'grad_date'                    => [ 'expected / actual graduation date', 'graduation date', 'grad dates', 'grad date', 'dist date', 'distribution date' ],
			'host'                         => [ 'host church / org', 'host church', 'host', 'leader', 'facilitator', 'trainer' ],
			'church'                       => [ 'host church / org', 'host church', 'church name', 'class name', 'church', 'host' ],
			'location'                     => [ 'location / venue / city', 'location / city', 'location', 'venue', 'city', 'town', 'district', 'address' ],
			'churches'                     => [ 'churches (# churches)', '# churches', 'no of churches', 'no. of churches', 'number of churches', 'churches trained', 'churches', 'church count' ],
			'participants'                 => [ 'trainees (# participants)', '# participants (trainees)', 'participants (trainees)', '# participants', '# trainees', 'participants', 'trainees', 'teachers trained', 'trained' ],
			'target'                       => [ 'target children', 'target youth', 'target participants', 'target' ],
			'enrolled'                     => [ 'actual enrolled', 'current enrolled', 'enrolled participants', 'enrolled' ],
			'graduated'                    => [ 'graduated children', 'graduated participants', 'graduated', 'grads' ],
			'materials_issued'             => [ 'abs issued', 'ab issued', 'materials issued', 'books issued', 'issued' ],
			'materials_used'               => [ 'abs used', 'materials used', 'books used' ],
			'continuing'                   => [ 'continuing (yes/no)', 'continuing next semester', 'continuing', 'continue', 'next semester' ],
			'reason_text'                  => [ 'halt / no-continue reason', 'halt reason', 'non-continue reason', 'reason', 'notes' ],
			'cancel_reason'                => [ 'notes / cancellation reason', 'cancellation reason', 'cancel reason', 'notes', 'reason' ],
			'semester'                     => [ 'current semester', 'semester', 'sem', 'term' ],
			'status'                       => [ 'semester status', 'workshop status', 'implementation status', 'status', 'state', 'stage' ],
			'tb_used'                      => [ 'tbs used', 'tb used', 'primary book', 'teacher book', 'teachers book' ],
			'ab_used'                      => [ 'abs used', 'ab used', 'secondary book', 'activity book', 'workbook' ],
			'ab_impl'                      => [ 'ab implementation', 'ab impl.', 'ab impl', 'ab to impl' ],
			'trainee_paid_books'           => [ 'books paid by trainee', 'trainee paid books', 'paid by trainee' ],
			'materials_issued_by_national' => [ 'issued by national ministry', 'issued by national', 'materials issued by national', 'national issued' ],
			'init_qty'                     => [ 'init qty', 'initial opening stock', 'initial stock', 'opening stock', 'quantity', 'qty', 'stock' ],
			'quantity'                     => [ 'quantity requested', 'quantity', 'qty', 'books requested', 'amount' ],
			'language'                     => [ 'material language', 'language', 'lang' ],
			'material_type'                => [ 'material type', 'material', 'book type' ],
			'plan_year'                    => [ 'plan year', 'target year', 'year' ],
			'target_events'                => [ 'target events', 'planned events', 'annual target', 'events target' ],
			'record_code'                  => [ 'linked workshop / impl code', 'record code', 'event code', 'workshop code', 'impl code', 'code' ],
			'record_type'                  => [ 'record type', 'entity type', 'type' ],
			'story_title'                  => [ 'story title', 'title', 'headline' ],
			'story_type'                   => [ 'story category', 'story type' ],
			'subject_role'                 => [ 'subject role', 'person role' ],
			'story_caption'                => [ 'story / testimony text', 'story caption', 'testimony', 'caption', 'narrative', 'summary' ],
			'direct_quote'                 => [ 'direct quote', 'quote' ],
			'multiplication_depth'         => [ 'multiplication depth', 'generations', 'depth' ],
			'consent_status'               => [ 'consent status', 'consent', 'safeguarding' ],
			'drive_url'                    => [ 'google drive story folder / link', 'drive folder link', 'stories?', 'stories', 'story folder', 'drive link', 'drive url', 'google drive', 'folder', 'drive' ],
			'full_name'                    => [ 'member full name', 'full name', 'name', 'leader name', 'member name' ],
			'first_name'                   => [ 'first name', 'given name' ],
			'last_name'                    => [ 'last name', 'surname', 'family name' ],
			'email'                        => [ 'email address', 'email', 'user email' ],
			'role'                         => [ 'leadership / ministry role', 'user role', 'role', 'position' ],
			'phone_country_code'           => [ 'phone dial code', 'phone code', 'dial code' ],
			'phone_number'                 => [ 'phone number', 'phone', 'mobile', 'whatsapp' ],
			'jurisdiction_scope'           => [ 'jurisdiction scope', 'jurisdiction', 'scope' ],
			'programs'                     => [ 'restricted programs', 'allowed programs', 'programs' ],
			'is_comms'                     => [ 'communications role', 'is comms', 'comms' ],
			'group_type'                   => [ 'group type', 'group', 'board or staff' ],
			'role_title'                   => [ 'board / staff title', 'role title', 'board role', 'staff title', 'title' ],
			'year_joined'                  => [ 'year joined', 'joined', 'start year' ],
			'expertise_area'               => [ 'expertise area', 'expertise', 'specialty' ],
			'member_status'                => [ 'member status', 'active status' ],
			'year_left'                    => [ 'year left', 'left year' ],
			'affiliation'                  => [ 'church / org affiliation', 'affiliation', 'organization', 'home church' ],
			'city'                         => [ 'office city', 'city', 'town' ],
			'bio'                          => [ 'short bio', 'biography', 'bio' ],
			'nd_name'                      => [ 'national director name', 'national director', 'nd name' ],
			'nd_email'                     => [ 'national director email', 'nd email' ],
			'coord_name'                   => [ 'teacher / coordinator name', 'coordinator name', 'coordinator', 'coord name' ],
			'coord_phone'                  => [ 'coordinator phone number', 'coordinator phone', 'coord phone' ],
			'coord_email'                  => [ 'coordinator email address', 'coordinator email', 'coord email' ],
			'ee_started_year'              => [ 'ee started year', 'ee started', 'founded year' ],
			'multiplying_status'           => [ 'multiplying status', 'nation status' ],
			'multiplying_year'             => [ 'multiplying year' ],
			'gov_reg_status'               => [ 'gov registration status', 'gov reg status', 'registration status' ],
			'gov_reg_year'                 => [ 'gov registration year', 'gov reg year', 'registration year' ],
			'gov_reg_number'               => [ 'gov registration number', 'gov reg number', 'registration number' ],
			'office_city'                  => [ 'national office city', 'office city', 'headquarters' ],
			'about_summary'                => [ 'about ministry summary', 'about summary', 'about' ],
			'prayer_focus'                 => [ 'prayer focus', 'prayer' ],
			'requester_name'               => [ 'requester name', 'requested by' ],
			'requester_email'              => [ 'requester email' ],
			'tracking_info'                => [ 'waybill / tracking info', 'tracking info', 'tracking', 'waybill' ],
			'approver_email'               => [ 'approver email', 'approver' ],
			'notes'                        => [ 'notes', 'remarks', 'comments' ],
		];

		$dataset_allowed = [
			'workshops'          => [ 'code', 'program', 'nation', 'start_date', 'end_date', 'host', 'location', 'churches', 'participants', 'language', 'status', 'tb_used', 'ab_used', 'ab_impl', 'trainee_paid_books', 'cancel_reason', 'story_caption', 'direct_quote', 'drive_url' ],
			'implementations'    => [ 'code', 'program', 'nation', 'church', 'location', 'coord_name', 'coord_phone', 'coord_email', 'start_date', 'end_date', 'grad_date', 'semester', 'language', 'churches', 'participants', 'target', 'enrolled', 'graduated', 'materials_issued', 'materials_issued_by_national', 'materials_used', 'continuing', 'reason_text', 'status', 'story_caption', 'direct_quote', 'drive_url' ],
			'inventory'          => [ 'matrix_stock', 'nation', 'program', 'language', 'material_type', 'init_qty' ],
			'restocks'           => [ 'req_code', 'nation', 'program', 'requester_name', 'requester_email', 'material_type', 'language', 'quantity', 'status', 'tracking_info', 'approver_email', 'notes' ],
			'strategic_plans'    => [ 'nation', 'program', 'plan_year', 'target_events', 'notes' ],
			'stories'            => [ 'record_code', 'record_type', 'program', 'nation', 'story_title', 'story_type', 'subject_role', 'story_caption', 'direct_quote', 'multiplication_depth', 'consent_status', 'drive_url' ],
			'users'              => [ 'full_name', 'first_name', 'last_name', 'email', 'role', 'nation', 'phone_country_code', 'phone_number', 'jurisdiction_scope', 'programs', 'is_comms' ],
			'team'               => [ 'nation', 'scope_type', 'group_type', 'full_name', 'role_title', 'phone_number', 'year_joined', 'expertise_area', 'member_status', 'year_left', 'affiliation', 'city', 'bio' ],
			'profiles_geography' => [ 'continent', 'region', 'nation', 'iso_code', 'nd_name', 'nd_email', 'coord_name', 'coord_email', 'ee_started_year', 'multiplying_status', 'multiplying_year', 'gov_reg_status', 'gov_reg_year', 'gov_reg_number', 'office_city', 'about_summary', 'prayer_focus' ],
		];
		$allowed = $dataset_allowed[ $dataset ] ?? $dataset_allowed['workshops'];

		foreach ( $headers as $idx => $raw_h ) {
			$map[ $idx ] = '';
			$h = strtolower( trim( (string) preg_replace( '/\s+/', ' ', (string) preg_replace( '/[_\/\\\\-]+/', ' ', (string) preg_replace( '/\[[^\]]+\]/', ' ', (string) $raw_h ) ) ) ) );
			if ( '' === $h || in_array( $h, [ 'tb total', 'ab total', 'month', 'quarter', 'year', 'total curr tb', 'total curr ab' ], true ) ) {
				continue;
			}
			if ( 'inventory' === $dataset && null !== self::parse_matrix_stock_header_php( (string) $raw_h ) ) {
				$map[ $idx ] = 'matrix_stock';
				continue;
			}

			// Collect up to 3 sample values for data-type verification
			$s_vals = [];
			foreach ( array_slice( $sample_rows, 0, 5 ) as $sr ) {
				$sv = isset( $sr[ $idx ] ) ? trim( (string) $sr[ $idx ] ) : '';
				if ( '' !== $sv ) {
					$s_vals[] = $sv;
				}
			}
			$has_email = ! empty( $s_vals ) && false !== strpos( $s_vals[0], '@' );
			$has_date  = ! empty( $s_vals ) && (bool) preg_match( '/^(?:\d{4}[-\/]\d{1,2}[-\/]\d{1,2}|\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4}|\d{1,2}-[A-Za-z]{3}-\d{2,4})$/', $s_vals[0] );

			$best_key   = '';
			$best_score = 0;
			foreach ( $allowed as $fkey ) {
				if ( isset( $used[ $fkey ] ) || ! isset( $synonyms[ $fkey ] ) ) {
					continue;
				}
				$sc = 0;
				foreach ( $synonyms[ $fkey ] as $cand ) {
					if ( $h === $cand ) {
						$sc = max( $sc, 100 );
					} elseif ( strlen( $cand ) >= 4 && substr( $h, -strlen( $cand ) ) === $cand ) {
						$sc = max( $sc, 85 );
					} elseif ( strlen( $cand ) >= 4 && strpos( $h, $cand ) !== false ) {
						$sc = max( $sc, 68 + min( 12, (int) floor( strlen( $cand ) / 2 ) ) );
					}
				}
				if ( $has_email && in_array( $fkey, [ 'email', 'coord_email', 'nd_email', 'requester_email', 'approver_email' ], true ) ) {
					$sc += 25;
				} elseif ( $has_email && in_array( $fkey, [ 'coord_name', 'coord_phone', 'full_name', 'host', 'church' ], true ) ) {
					$sc -= 35;
				}
				if ( $has_date && in_array( $fkey, [ 'start_date', 'end_date', 'grad_date' ], true ) ) {
					$sc += 20;
				}
				if ( $sc > $best_score ) {
					$best_score = $sc;
					$best_key   = $fkey;
				}
			}
			if ( $best_score >= 60 && '' !== $best_key ) {
				$map[ $idx ]       = $best_key;
				$used[ $best_key ] = true;
			}
		}
		return $map;
	}

	private static function sanitize_import_text_php( string $raw, int $max_len = 255 ): string {
		$s = trim( $raw );
		if ( '' === $s ) {
			return '';
		}
		if ( function_exists( 'seems_utf8' ) && ! seems_utf8( $s ) && function_exists( 'mb_convert_encoding' ) ) {
			$s = (string) mb_convert_encoding( $s, 'UTF-8', 'Windows-1252' );
		}
		if ( function_exists( 'wp_check_invalid_utf8' ) ) {
			$s = wp_check_invalid_utf8( $s, true );
		}
		$s = (string) preg_replace( '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $s );
		$s = (string) preg_replace( '/\s+/u', ' ', $s );
		$s = trim( $s );
		if ( $max_len > 0 ) {
			$s = function_exists( 'mb_substr' ) ? mb_substr( $s, 0, $max_len, 'UTF-8' ) : substr( $s, 0, $max_len );
		}
		return $s;
	}

	private static function normalize_import_code_php( string $raw ): string {
		$s = self::sanitize_import_text_php( $raw, 60 );
		$s = (string) preg_replace( '/\s+/', '-', $s );
		return strtoupper( trim( $s, '-' ) );
	}

	private static function parse_import_date_php( string $raw, string $fallback = '' ): ?string {
		$val = self::sanitize_import_text_php( $raw, 40 );
		if ( '' === $val ) {
			return '' !== $fallback ? $fallback : null;
		}
		$max_year   = (int) gmdate( 'Y' ) + 5;
		$valid_date = static function ( string $iso ) use ( $max_year ): ?string {
			if ( ! preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', $iso, $m ) ) {
				return null;
			}
			$y = (int) $m[1];
			if ( $y < 1960 || $y > $max_year || ! checkdate( (int) $m[2], (int) $m[3], $y ) ) {
				return null;
			}
			return $iso;
		};
		if ( preg_match( '/^\d{5}(?:\.\d+)?$/', $val ) ) {
			$serial = (int) floor( (float) $val );
			if ( $serial > 20000 && $serial < 80000 ) {
				$unix = ( $serial - 25569 ) * 86400;
				$iso  = $valid_date( gmdate( 'Y-m-d', $unix ) );
				if ( null !== $iso ) {
					return $iso;
				}
			}
		}
		if ( preg_match( '/^\d{4}-\d{2}-\d{2}/', $val ) ) {
			$iso = $valid_date( substr( $val, 0, 10 ) );
			if ( null !== $iso ) {
				return $iso;
			}
			return '' !== $fallback ? $fallback : null;
		}
		$formats = [
			'd-M-Y', 'j-M-Y', 'd/m/Y', 'm/d/Y', 'd-m-Y', 'm-d-Y', 'M d, Y', 'F d, Y', 'Y/m/d', 'd.m.Y',
			'd-M-y', 'j-M-y', 'd/m/y', 'm/d/y', 'd-m-y', 'm-d-y', 'd.m.y',
		];
		foreach ( $formats as $fmt ) {
			$dt = \DateTimeImmutable::createFromFormat( '!' . $fmt, $val );
			// Reject overflowed dates (e.g. "02/13/2025" as d/m/Y rolling into 2026-01-02, or 31 Feb)
			// and reject 2-digit years matched by 'Y' (which PHP parses as year 0025 AD).
			$errs = \DateTimeImmutable::getLastErrors();
			if ( is_array( $errs ) && ( $errs['warning_count'] > 0 || $errs['error_count'] > 0 ) ) {
				continue;
			}
			if ( $dt instanceof \DateTimeImmutable ) {
				$iso = $valid_date( $dt->format( 'Y-m-d' ) );
				if ( null !== $iso ) {
					return $iso;
				}
			}
		}
		$ts = strtotime( $val );
		if ( false !== $ts ) {
			$iso = $valid_date( gmdate( 'Y-m-d', $ts ) );
			if ( null !== $iso ) {
				return $iso;
			}
		}
		return '' !== $fallback ? $fallback : null;
	}

	private static function normalize_material_code_php( string $raw ): string {
		$clean = strtolower( self::sanitize_import_text_php( $raw, 60 ) );
		if ( '' === $clean ) {
			return 'TB';
		}
		if ( 'ab' === $clean || strpos( $clean, 'activity' ) !== false || strpos( $clean, 'secondary' ) !== false || strpos( $clean, 'workbook' ) !== false ) {
			return 'AB';
		}
		return 'TB';
	}

	private static function normalize_import_language_php( string $raw ): string {
		$clean = self::sanitize_import_text_php( $raw, 120 );
		$clean = trim( (string) preg_replace( '/^(?:init(?:ial)?|curr(?:ent)?|opening)\s+/i', '', $clean ) );
		if ( '' === $clean ) {
			return 'English (US)';
		}
		if ( mb_strlen( $clean, 'UTF-8' ) > 35 && preg_match( '/[,;\/|]/', $clean ) ) {
			$parts = preg_split( '/[,;\/|]/', $clean );
			if ( ! empty( $parts[0] ) && '' !== trim( (string) $parts[0] ) ) {
				$clean = trim( (string) $parts[0] );
			}
		}

		$map = [
			'english'         => 'English (US)',
			'english us'      => 'English (US)',
			'english (us)'    => 'English (US)',
			'english uk'      => 'English (UK)',
			'english (uk)'    => 'English (UK)',
			'en'              => 'English (US)',
			'en-us'           => 'English (US)',
			'en-gb'           => 'English (UK)',
			'anglais'         => 'English (US)',
			'french'          => 'French',
			'français'        => 'French',
			'francais'        => 'French',
			'fr'              => 'French',
			'african french'  => 'African French',
			'fr-af'           => 'African French',
			'swahili'         => 'Swahili',
			'kiswahili'       => 'Swahili',
			'sw'              => 'Swahili',
			'kiswahili-congo' => 'Kiswahili-Congo',
			'congo swahili'   => 'Kiswahili-Congo',
			'portuguese'      => 'Portuguese',
			'português'       => 'Portuguese',
			'portugues'       => 'Portuguese',
			'pt'              => 'Portuguese',
			'spanish'         => 'Spanish',
			'español'         => 'Spanish',
			'espanol'         => 'Spanish',
			'es'              => 'Spanish',
			'arabic'          => 'Arabic',
			'ar'              => 'Arabic',
			'mandarin'        => 'Mandarin',
			'chinese'         => 'Mandarin',
			'zh'              => 'Mandarin',
			'amharic'         => 'Amharic',
			'oromo'           => 'Oromo',
			'tigrinya'        => 'Tigrinya',
			'somali'          => 'Somali',
			'kirundi'         => 'Kirundi',
			'kinyarwanda'     => 'Kinyarwanda',
			'luganda'         => 'Luganda',
			'chichewa'        => 'Chichewa',
			'afrikaans'       => 'Afrikaans',
			'mooré'           => 'Moore',
			'moore'           => 'Moore',
			'moré'            => 'Moore',
			'bambara'         => 'Bambara',
			'wolof'           => 'Wolof',
			'lingala'         => 'Lingala',
			'hausa'           => 'Hausa',
			'yoruba'          => 'Yoruba',
			'igbo'            => 'Igbo',
			'twi'             => 'Twi',
			'ewe'             => 'Ewe',
			'shona'           => 'Shona',
			'zulu'            => 'Zulu',
			'xhosa'           => 'Xhosa',
			'sesotho'         => 'Sesotho',
			'setswana'        => 'Setswana',
			'malagasy'        => 'Malagasy',
		];

		$lc = function_exists( 'mb_strtolower' ) ? mb_strtolower( $clean, 'UTF-8' ) : strtolower( $clean );
		if ( isset( $map[ $lc ] ) ) {
			return $map[ $lc ];
		}

		foreach ( \EEMTS\I18n\Translator::get_all_ministry_languages() as $lang_list ) {
			foreach ( $lang_list as $canon ) {
				if ( strcasecmp( $canon, $clean ) === 0 ) {
					return $canon;
				}
			}
		}

		return self::sanitize_import_text_php( $clean, 60 ) ?: 'English (US)';
	}

	private static function parse_matrix_stock_header_php( string $header, bool $allow_total_fallback = false ): ?array {
		$h = trim( $header );
		if ( '' === $h || preg_match( '/curr|used|remaining/i', $h ) ) {
			return null;
		}
		if ( preg_match( '/^total\s+init(?:ial)?\s+(tb|ab|teacher\'?s?\s*books?|activity\s*books?)$/i', $h, $tm ) ) {
			if ( ! $allow_total_fallback ) {
				return null;
			}
			return [
				'language'      => 'English (US)',
				'material_type' => self::normalize_material_code_php( (string) $tm[1] ),
			];
		}
		if ( preg_match( '/^total\s+/i', $h ) ) {
			return null;
		}
		if ( preg_match( '/^(?:init(?:ial)?|opening)\s+(tb|ab|teacher\'?s?\s*books?|activity\s*books?)$/i', $h, $sm ) ) {
			return [
				'language'      => 'English (US)',
				'material_type' => self::normalize_material_code_php( (string) $sm[1] ),
			];
		}
		if ( preg_match( '/^(?:init(?:ial)?|opening)?\s*(tb|ab)\s*[\(\-\s]+([A-Za-z\(\)\-\s]+)[\)]?$/i', $h, $pm ) ) {
			return [
				'language'      => self::normalize_import_language_php( (string) $pm[2] ),
				'material_type' => self::normalize_material_code_php( (string) $pm[1] ),
			];
		}
		if ( preg_match( '/^(?:init(?:ial)?|opening)?\s*([A-Za-z\(\)\-\s]+?)\s+(tb|ab|teacher\'?s?\s*books?|activity\s*books?)$/i', $h, $m ) ) {
			return [
				'language'      => self::normalize_import_language_php( (string) $m[1] ),
				'material_type' => self::normalize_material_code_php( (string) $m[2] ),
			];
		}
		return null;
	}

	private static function resolve_nation_id_for_import( string $nation_raw, string $fallback_nation ): int {
		global $wpdb;
		$t_nat = $wpdb->prefix . 'eemts_nations';
		$cand  = trim( $nation_raw ) !== '' ? trim( $nation_raw ) : trim( $fallback_nation );
		if ( '' === $cand ) {
			return 0;
		}
		$nid = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_nat} WHERE LOWER(name) = %s LIMIT 1", strtolower( $cand ) ) );
		if ( $nid > 0 ) {
			return $nid;
		}
		$wn = \EEMTS\Geography\WorldNations::find_by_name( $cand );
		if ( $wn ) {
			$nid = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_nat} WHERE LOWER(name) = %s LIMIT 1", strtolower( (string) $wn['name'] ) ) );
		}
		return $nid;
	}

	private static function upsert_inventory_row_php( int $nid, int $pid, string $lang, string $mtyp, int $qty, string $inv_mode, int &$inserted, int &$deduped ): void {
		// 6.9.6: one atomic upsert on the uniq_stock_line key (audit P2-4).
		$affected = \EEMTS\Api\RestRoutes::upsert_stock_line( $nid, $pid, $lang, $mtyp, $qty, 'add' === $inv_mode, true );
		if ( 1 === $affected ) {
			$inserted++;
		} else {
			$deduped++;
		}
	}

	private static function normalize_drive_url_php( string $raw ): string {
		$val = trim( $raw );
		if ( '' === $val || in_array( strtoupper( $val ), [ 'TRUE', 'FALSE', 'YES', 'NO', '0', '1', '-' ], true ) ) {
			return '';
		}
		if ( strpos( $val, '/folders/' ) === 0 || strpos( $val, '/file/' ) === 0 ) {
			$val = 'https://drive.google.com/drive' . $val;
		} elseif ( strpos( $val, 'folders/' ) === 0 ) {
			$val = 'https://drive.google.com/drive/' . $val;
		} elseif ( strpos( $val, 'drive.google.com/' ) === 0 ) {
			$val = 'https://' . $val;
		} elseif ( preg_match( '/^[a-zA-Z0-9_-]{20,}$/', $val ) ) {
			$val = 'https://drive.google.com/drive/folders/' . $val;
		}
		return esc_url_raw( $val );
	}

	private static function attach_drive_story_if_present( string $record_type, string $record_code, int $program_id, string $title, string $caption, string $quote, string $drive_url, string $drive_mode, array $extra = [] ): void {
		global $wpdb;
		$clean_url = self::normalize_drive_url_php( $drive_url );
		if ( 'skip' === $drive_mode || ( '' === $clean_url && '' === trim( $caption ) ) ) {
			return;
		}
		$t_stories = $wpdb->prefix . 'eemts_stories';
		$t_media   = $wpdb->prefix . 'eemts_story_media';
		$actor     = self::actor_meta();

		$existing_id = (int) $wpdb->get_var(
			$wpdb->prepare( "SELECT id FROM {$t_stories} WHERE record_type = %s AND record_code = %s ORDER BY id ASC LIMIT 1", $record_type, $record_code )
		);

		$final_caption = '' !== trim( $caption )
			? trim( $caption )
			: 'Imported field testimony from Google Drive archive: ' . ( '' !== trim( $title ) ? trim( $title ) : $record_code );

		$drive_id = '';
		if ( '' !== $clean_url && preg_match( '#/d/([a-zA-Z0-9_-]+)|/folders/([a-zA-Z0-9_-]+)|[?&]id=([a-zA-Z0-9_-]+)#', $clean_url, $m ) ) {
			$drive_id = sanitize_text_field( (string) ( $m[1] ?: ( $m[2] ?: ( $m[3] ?? '' ) ) ) );
		}
		$is_folder_link    = '' !== $clean_url && strpos( $clean_url, '/folders/' ) !== false;
		$display_media_url = ( '' !== $drive_id && ! $is_folder_link )
			? 'https://drive.google.com/thumbnail?id=' . rawurlencode( $drive_id ) . '&sz=w1200'
			: $clean_url;

		$s_type   = sanitize_key( (string) ( $extra['story_type'] ?? '' ) ) ?: ( 'implementation' === $record_type ? 'church_transformation' : 'changed_life' );
		$s_role   = sanitize_key( (string) ( $extra['subject_role'] ?? '' ) ) ?: ( 'implementation' === $record_type ? 'child_student' : 'trained_leader' );
		$m_depth  = max( 0, min( 10, (int) ( $extra['multiplication_depth'] ?? 0 ) ) );
		$c_stat   = in_array( strtolower( (string) ( $extra['consent_status'] ?? 'yes' ) ), [ 'yes', 'conditional', 'no' ], true )
			? strtolower( (string) $extra['consent_status'] )
			: 'yes';

		if ( $existing_id > 0 ) {
			$story_id = $existing_id;
			if ( '' !== $clean_url ) {
				$wpdb->update(
					$t_stories,
					[
						'drive_folder_url' => $clean_url,
						'drive_folder_id'  => $drive_id ?: null,
						'backup_status'    => 'backed_up',
					],
					[ 'id' => $story_id ]
				);
			}
		} else {
			$wpdb->insert(
				$t_stories,
				[
					'record_type'            => $record_type,
					'record_code'            => $record_code,
					'program_id'             => $program_id,
					'story_number'           => 1,
					'story_type'             => $s_type,
					'subject_role'           => $s_role,
					'story_title'            => substr( sanitize_text_field( $title ?: ( $record_code . ' Story' ) ), 0, 255 ),
					'direct_quote'           => sanitize_textarea_field( $quote ),
					'multiplication_depth'   => $m_depth,
					'structured_beats_json'  => wp_json_encode( [ 'driveUrl' => $clean_url ] ),
					'caption_text'           => sanitize_textarea_field( $final_caption ),
					'checklist_json'         => '[]',
					'drive_folder_id'        => $drive_id ?: null,
					'drive_folder_url'       => $clean_url ?: null,
					'backup_status'          => '' !== $clean_url ? 'backed_up' : 'pending',
					'consent_status'         => $c_stat,
					'consent_notes'          => '',
					'safeguarding_confirmed' => 1,
					'created_by_email'       => $actor['email'],
					'created_at'             => current_time( 'mysql' ),
				]
			);
			$story_id = (int) $wpdb->insert_id;
		}

		if ( $story_id > 0 && $is_folder_link && class_exists( '\EEMTS\Storage\DriveBackupWorker' ) ) {
			static $sync_ingest_count = 0;
			if ( $sync_ingest_count < 8 ) {
				$sync_ingest_count++;
				\EEMTS\Storage\DriveBackupWorker::ingest_story_folder( $story_id );
			} else {
				\EEMTS\Storage\DriveBackupWorker::enqueue_folder_ingest( $story_id );
			}
		}

		if ( $story_id > 0 && '' !== $display_media_url && ! $is_folder_link ) {
			$already_m = (int) $wpdb->get_var(
				$wpdb->prepare( "SELECT COUNT(*) FROM {$t_media} WHERE story_id = %d AND (local_url = %s OR drive_file_id = %s)", $story_id, $display_media_url, $drive_id )
			);
			if ( 0 === $already_m ) {
				$wpdb->insert(
					$t_media,
					[
						'story_id'      => $story_id,
						'file_name'     => 'gdrive-' . sanitize_file_name( $drive_id ?: $record_code ) . '.jpg',
						'local_path'    => '',
						'local_url'     => $display_media_url,
						'mime_type'     => 'image/jpeg',
						'file_size'     => 0,
						'photo_caption' => substr( sanitize_text_field( $title ?: $record_code ), 0, 255 ),
						'is_cover'      => 1,
						'drive_file_id' => $drive_id ?: null,
						'backup_status' => 'backed_up',
						'created_at'    => current_time( 'mysql' ),
					]
				);
			}
		}
	}

	private static function cleanup_inventory_ledger_php( int $filter_nid = 0, int $filter_pid = 0 ): int {
		global $wpdb;
		$t_inv   = $wpdb->prefix . 'eemts_inventory';
		$removed = 0;

		$where  = 'WHERE 1=1';
		$params = [];
		if ( $filter_nid > 0 ) {
			$where   .= ' AND nation_id = %d';
			$params[] = $filter_nid;
		}
		if ( $filter_pid > 0 ) {
			$where   .= ' AND program_id = %d';
			$params[] = $filter_pid;
		}

		$sql  = "SELECT * FROM {$t_inv} {$where} ORDER BY id ASC";
		$rows = ! empty( $params ) ? $wpdb->get_results( $wpdb->prepare( $sql, ...$params ) ) : $wpdb->get_results( $sql );

		foreach ( (array) $rows as $row ) {
			$rid      = (int) $row->id;
			$nid      = (int) $row->nation_id;
			$pid      = (int) $row->program_id;
			$raw_lang = trim( (string) $row->language );
			$mtyp     = strtoupper( trim( (string) $row->material_type ) );
			$qty      = (int) $row->init_qty;

			// 1. Delete any row from a CURR / Current column (Current stock is calculated dynamically, not stored as Initial stock)
			if ( preg_match( '/^curr(?:ent)?\s+/i', $raw_lang ) ) {
				$removed += (int) $wpdb->delete( $t_inv, [ 'id' => $rid ], [ '%d' ] );
				continue;
			}

			// 2. Delete any zero-stock row so non-applicable languages and zero-stock nations are removed entirely
			if ( $qty <= 0 ) {
				$removed += (int) $wpdb->delete( $t_inv, [ 'id' => $rid ], [ '%d' ] );
				continue;
			}

			// 3. Normalize INIT-prefixed or raw language names (e.g. "INIT English" -> "English (US)", "Kiswahili" -> "Swahili")
			$norm_lang = self::normalize_import_language_php( $raw_lang );
			if ( $norm_lang !== $raw_lang ) {
				$dup_row = $wpdb->get_row(
					$wpdb->prepare(
						"SELECT id, init_qty FROM {$t_inv} WHERE nation_id = %d AND program_id = %d AND LOWER(language) = %s AND UPPER(material_type) = %s AND id <> %d LIMIT 1",
						$nid,
						$pid,
						strtolower( $norm_lang ),
						$mtyp,
						$rid
					)
				);
				if ( $dup_row ) {
					$wpdb->update(
						$t_inv,
						[ 'init_qty' => max( (int) $dup_row->init_qty, $qty ) ],
						[ 'id' => (int) $dup_row->id ],
						[ '%d' ],
						[ '%d' ]
					);
					$removed += (int) $wpdb->delete( $t_inv, [ 'id' => $rid ], [ '%d' ] );
				} else {
					$wpdb->update(
						$t_inv,
						[ 'language' => $norm_lang ],
						[ 'id' => $rid ],
						[ '%s' ],
						[ '%d' ]
					);
				}
			}
		}

		return $removed;
	}

	public static function post_cleanup_zero_inventory(): void {
		check_admin_referer( 'eemts_cleanup_zero_inventory_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$removed = self::cleanup_inventory_ledger_php( 0, 0 );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=inventory&updated=1&purged=' . $removed ) );
		exit;
	}

	public static function post_run_data_import(): void {
		check_admin_referer( 'eemts_run_data_import_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		global $wpdb;

		$dataset    = sanitize_key( wp_unslash( $_POST['target_dataset'] ?? 'workshops' ) );
		$def_prog   = max( 1, (int) ( $_POST['default_program_id'] ?? 0 ) );
		$def_nation = sanitize_text_field( wp_unslash( $_POST['default_nation'] ?? '' ) );
		$inv_mode   = sanitize_key( wp_unslash( $_POST['inventory_import_mode'] ?? 'replace' ) );
		$drive_mode = sanitize_key( wp_unslash( $_POST['drive_story_mode'] ?? 'link_and_record' ) );
		$raw_csv    = (string) wp_unslash( $_POST['raw_csv_data'] ?? '' );
		$col_map    = isset( $_POST['col_map'] ) && is_array( $_POST['col_map'] ) ? array_map( 'sanitize_key', $_POST['col_map'] ) : [];

		if ( ! empty( $_FILES['csv_file']['tmp_name'] ) && is_uploaded_file( $_FILES['csv_file']['tmp_name'] ) ) {
			$uploaded_txt = file_get_contents( (string) $_FILES['csv_file']['tmp_name'] );
			if ( is_string( $uploaded_txt ) && '' !== trim( $uploaded_txt ) ) {
				$raw_csv = $uploaded_txt;
			}
		}

		$raw_rows = self::parse_csv_rows_php( $raw_csv );
		$extracted = self::extract_headers_and_data_php( $raw_rows );
		$headers   = $extracted['headers'];
		$rows      = $extracted['dataRows'];

		if ( empty( $headers ) || empty( $rows ) ) {
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=importer&import_res=fail&import_msg=' . rawurlencode( 'Provide a header row and at least one data row.' ) ) );
			exit;
		}

		// Server-side auto-mapping fallback if col_map was empty or unsubmitted
		$non_empty_maps = array_filter( $col_map, static fn( $v ) => '' !== trim( (string) $v ) );
		if ( empty( $non_empty_maps ) ) {
			$col_map = self::server_guess_column_map_php( $headers, $dataset, $rows );
		}

		$t_prog   = $wpdb->prefix . 'eemts_programs';
		$t_nat    = $wpdb->prefix . 'eemts_nations';
		$t_ws     = $wpdb->prefix . 'eemts_workshops';
		$t_impl   = $wpdb->prefix . 'eemts_implementations';
		$t_rs     = $wpdb->prefix . 'eemts_restock_requests';
		$t_plans  = $wpdb->prefix . 'eemts_strategic_plans';
		$t_users  = $wpdb->prefix . 'eemts_users';
		$t_team   = $wpdb->prefix . 'eemts_scope_team';
		$t_prof   = $wpdb->prefix . 'eemts_scope_profiles';
		$actor    = self::actor_meta();
		$inserted = 0;
		$deduped  = 0;
		$skipped  = 0;

		$all_progs   = $wpdb->get_results( "SELECT id, name, code_prefix FROM {$t_prog} WHERE is_active = 1" ) ?: [];
		$prog_by_key = [];
		foreach ( $all_progs as $ap ) {
			$prog_by_key[ strtolower( trim( (string) $ap->name ) ) ]        = (int) $ap->id;
			$prog_by_key[ strtolower( trim( (string) $ap->code_prefix ) ) ] = (int) $ap->id;
		}

		// Pre-check if Inventory sheet has per-language INIT columns; only fall back to TOTAL INIT if no per-language columns exist
		$has_lang_matrix_cols = false;
		if ( 'inventory' === $dataset ) {
			foreach ( $headers as $h_lbl ) {
				if ( null !== self::parse_matrix_stock_header_php( (string) $h_lbl, false ) ) {
					$has_lang_matrix_cols = true;
					break;
				}
			}
		}

		$wpdb->query( 'START TRANSACTION' );
		try {
			foreach ( $rows as $r ) {
				$mapped = [];
				foreach ( $col_map as $idx => $field_key ) {
					$i = (int) $idx;
					if ( '' !== $field_key && isset( $r[ $i ] ) ) {
						$mapped[ $field_key ] = $r[ $i ];
					}
				}

				$pid = $def_prog;
				if ( ! empty( $mapped['program'] ) ) {
					$pk = strtolower( trim( (string) $mapped['program'] ) );
					if ( isset( $prog_by_key[ $pk ] ) ) {
						$pid = $prog_by_key[ $pk ];
					}
				}

				$drive_url = self::normalize_drive_url_php( (string) ( $mapped['drive_url'] ?? '' ) );
				$caption   = (string) ( $mapped['story_caption'] ?? '' );
				$quote     = (string) ( $mapped['direct_quote'] ?? '' );

				if ( 'workshops' === $dataset ) {
					$nid = self::resolve_nation_id_for_import( (string) ( $mapped['nation'] ?? '' ), $def_nation );
					if ( $nid <= 0 ) {
						$skipped++;
						continue;
					}
					$code   = self::normalize_import_code_php( (string) ( $mapped['code'] ?? '' ) );
					if ( '' === $code && '' === trim( (string) ( $mapped['host'] ?? '' ) ) && '' === trim( (string) ( $mapped['location'] ?? '' ) ) && '' === trim( (string) ( $mapped['start_date'] ?? '' ) ) ) {
						$skipped++;
						continue;
					}
					$s_date = self::parse_import_date_php( (string) ( $mapped['start_date'] ?? '' ), current_time( 'Y-m-d' ) );
					$e_date = self::parse_import_date_php( (string) ( $mapped['end_date'] ?? '' ), (string) $s_date );
					$host   = sanitize_text_field( (string) ( $mapped['host'] ?? '' ) );
					$loc    = sanitize_text_field( (string) ( $mapped['location'] ?? '' ) );
					$ch_cnt = max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['churches'] ?? 0 ) ) );
					$tr_cnt = max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['participants'] ?? 0 ) ) );
					$st_raw = sanitize_text_field( (string) ( $mapped['status'] ?? 'Scheduled' ) );
					$status = in_array( $st_raw, [ 'Scheduled', 'Completed', 'Cancelled' ], true ) ? $st_raw : 'Scheduled';

					$existing_ws = 0;
					if ( '' !== $code ) {
						$existing_ws = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_ws} WHERE code = %s LIMIT 1", $code ) );
					}
					if ( 0 === $existing_ws && '' !== $host ) {
						$existing_ws = (int) $wpdb->get_var(
							$wpdb->prepare(
								"SELECT id FROM {$t_ws} WHERE nation_id = %d AND program_id = %d AND start_date = %s AND LOWER(host) = %s LIMIT 1",
								$nid,
								$pid,
								$s_date,
								strtolower( $host )
							)
						);
						if ( $existing_ws > 0 && '' === $code ) {
							$code = (string) $wpdb->get_var( $wpdb->prepare( "SELECT code FROM {$t_ws} WHERE id = %d", $existing_ws ) );
						}
					}
					if ( '' === $code ) {
						$p_pref = (string) $wpdb->get_var( $wpdb->prepare( "SELECT code_prefix FROM {$t_prog} WHERE id = %d", $pid ) ) ?: 'WS';
						$cg_out = \EEMTS\Database\CodeGenerator::next_code( 'workshop', $nid, $p_pref, false );
						$code   = (string) ( $cg_out['code'] ?? ( strtoupper( $p_pref ) . '-' . $nid . '-' . time() ) );
					}

					$imp_ws_zone_id   = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_zones WHERE nation_id = %d AND is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 1", $nid ) );
					$imp_ws_church_id = \EEMTS\Geography\JurisdictionManager::ensure_church_for_record( $nid, $imp_ws_zone_id, $host, $loc, [], $code );

					$notes_val = sanitize_textarea_field( (string) ( $mapped['cancel_reason'] ?? ( $mapped['notes'] ?? '' ) ) );
					$ws_data = [
						'code'               => $code,
						'program_id'         => $pid,
						'nation_id'          => $nid,
						'zone_id'            => $imp_ws_zone_id,
						'church_id'          => $imp_ws_church_id,
						'start_date'         => $s_date,
						'end_date'           => $e_date,
						'host'               => self::sanitize_import_text_php( $host, 180 ),
						'location'           => self::sanitize_import_text_php( $loc, 180 ),
						'churches'           => $ch_cnt,
						'participants_count' => $tr_cnt,
						'language'           => self::normalize_import_language_php( (string) ( $mapped['language'] ?? 'English (US)' ) ),
						'status'             => $status,
						'tb_used'            => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['tb_used'] ?? 0 ) ) ),
						'ab_used'            => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['ab_used'] ?? 0 ) ) ),
						'ab_impl'            => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['ab_impl'] ?? 0 ) ) ),
						'cancel_reason'      => $notes_val,
						'custom_data_json'   => wp_json_encode( [ 'trainee_paid_books' => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['trainee_paid_books'] ?? 0 ) ) ) ] ),
						'created_by_email'   => $actor['email'],
					];
					if ( $existing_ws > 0 ) {
						$u_ok = $wpdb->update( $t_ws, $ws_data, [ 'id' => $existing_ws ] );
						if ( false === $u_ok ) {
							throw new \RuntimeException( 'Workshop update failed for ' . $code . ': ' . ( $wpdb->last_error ?: 'Database error' ) );
						}
						$deduped++;
					} else {
						$i_ok = $wpdb->insert( $t_ws, $ws_data );
						if ( false === $i_ok ) {
							throw new \RuntimeException( 'Workshop insert failed for ' . $code . ': ' . ( $wpdb->last_error ?: 'Database error' ) );
						}
						$inserted++;
					}
					self::attach_drive_story_if_present( 'workshop', $code, $pid, $host ?: $code, $caption, $quote, $drive_url, $drive_mode );
				} elseif ( 'implementations' === $dataset ) {
					$nid = self::resolve_nation_id_for_import( (string) ( $mapped['nation'] ?? '' ), $def_nation );
					if ( $nid <= 0 ) {
						$skipped++;
						continue;
					}
					$code   = self::normalize_import_code_php( (string) ( $mapped['code'] ?? '' ) );
					if ( '' === $code && '' === trim( (string) ( $mapped['church'] ?? '' ) ) && '' === trim( (string) ( $mapped['location'] ?? '' ) ) && '' === trim( (string) ( $mapped['start_date'] ?? '' ) ) ) {
						$skipped++;
						continue;
					}
					$church = sanitize_text_field( (string) ( $mapped['church'] ?? '' ) );
					$loc    = sanitize_text_field( (string) ( $mapped['location'] ?? '' ) );
					$s_date = self::parse_import_date_php( (string) ( $mapped['start_date'] ?? '' ), current_time( 'Y-m-d' ) );
					$raw_gd = '' !== trim( (string) ( $mapped['grad_date'] ?? '' ) )
						? (string) $mapped['grad_date']
						: (string) ( $mapped['end_date'] ?? '' );
					$g_date = self::parse_import_date_php( $raw_gd, '' );
					$st_raw = sanitize_text_field( (string) ( $mapped['status'] ?? 'Currently Ongoing' ) );
					if ( in_array( strtolower( $st_raw ), [ 'ongoing', 'active', 'confirmed' ], true ) ) {
						$st_raw = 'Currently Ongoing';
					} elseif ( 'pending' === strtolower( $st_raw ) ) {
						$st_raw = 'Scheduled';
					}
					$status = in_array( $st_raw, [ 'Scheduled', 'Currently Ongoing', 'Graduated', 'Halted' ], true ) ? $st_raw : 'Currently Ongoing';

					$existing_im = 0;
					if ( '' !== $code ) {
						$existing_im = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_impl} WHERE code = %s LIMIT 1", $code ) );
					}
					if ( 0 === $existing_im && '' !== $church ) {
						$existing_im = (int) $wpdb->get_var(
							$wpdb->prepare(
								"SELECT id FROM {$t_impl} WHERE nation_id = %d AND program_id = %d AND start_date = %s AND LOWER(church) = %s LIMIT 1",
								$nid,
								$pid,
								$s_date,
								strtolower( $church )
							)
						);
						if ( $existing_im > 0 && '' === $code ) {
							$code = (string) $wpdb->get_var( $wpdb->prepare( "SELECT code FROM {$t_impl} WHERE id = %d", $existing_im ) );
						}
					}
					if ( '' === $code ) {
						$p_pref = (string) $wpdb->get_var( $wpdb->prepare( "SELECT code_prefix FROM {$t_prog} WHERE id = %d", $pid ) ) ?: 'IM';
						$cg_out = \EEMTS\Database\CodeGenerator::next_code( 'implementation', $nid, $p_pref, false );
						$code   = (string) ( $cg_out['code'] ?? ( 'IMP-' . strtoupper( $p_pref ) . '-' . $nid . '-' . time() ) );
					}

					$cont_raw = strtolower( trim( (string) ( $mapped['continuing'] ?? '' ) ) );
					$cont_val = in_array( $cont_raw, [ 'yes', 'y', '1', 'true' ], true ) ? 'Yes' : ( in_array( $cont_raw, [ 'no', 'n', '0', 'false' ], true ) ? 'No' : null );

					$imp_im_zone_id   = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_zones WHERE nation_id = %d AND is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 1", $nid ) );
					$imp_im_coord_nm  = self::sanitize_import_text_php( (string) ( $mapped['coord_name'] ?? '' ), 140 );
					$imp_im_coord_ph  = self::sanitize_import_text_php( (string) ( $mapped['coord_phone'] ?? '' ), 60 );
					$imp_im_coord_em  = self::sanitize_import_text_php( sanitize_email( (string) ( $mapped['coord_email'] ?? '' ) ), 160 );
					$imp_im_church_id = \EEMTS\Geography\JurisdictionManager::ensure_church_for_record(
						$nid,
						$imp_im_zone_id,
						$church,
						$loc,
						[
							'coord_name'  => $imp_im_coord_nm,
							'coord_phone' => $imp_im_coord_ph,
							'coord_email' => $imp_im_coord_em,
						]
					);

					$im_data = [
						'code'                  => $code,
						'program_id'            => $pid,
						'nation_id'             => $nid,
						'zone_id'               => $imp_im_zone_id,
						'church_id'             => $imp_im_church_id,
						'church'                => self::sanitize_import_text_php( $church, 180 ),
						'location'              => self::sanitize_import_text_php( $loc, 180 ),
						'coord_name'            => self::sanitize_import_text_php( (string) ( $mapped['coord_name'] ?? '' ), 140 ),
						'coord_phone'           => self::sanitize_import_text_php( (string) ( $mapped['coord_phone'] ?? '' ), 60 ),
						'coord_email'           => self::sanitize_import_text_php( sanitize_email( (string) ( $mapped['coord_email'] ?? '' ) ), 160 ),
						'semester'              => self::sanitize_import_text_php( (string) ( $mapped['semester'] ?? '1' ), 30 ) ?: '1',
						'language'              => self::normalize_import_language_php( (string) ( $mapped['language'] ?? 'English (US)' ) ),
						'status'                => $status,
						'start_date'            => $s_date,
						'grad_date'             => $g_date,
						'target_participants'   => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['target'] ?? ( $mapped['participants'] ?? 0 ) ) ) ),
						'enrolled_participants' => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['enrolled'] ?? ( $mapped['participants'] ?? 0 ) ) ) ),
						'grad_participants'     => in_array( $status, [ 'Scheduled', 'Currently Ongoing' ], true ) ? 0 : max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['graduated'] ?? ( 'Graduated' === $status ? ( $mapped['participants'] ?? 0 ) : 0 ) ) ) ),
						'materials_issued'      => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['materials_issued'] ?? 0 ) ) ),
						'materials_used'        => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['materials_used'] ?? 0 ) ) ),
						'continuing'            => $cont_val,
						'reason_text'           => sanitize_textarea_field( (string) ( $mapped['reason_text'] ?? ( $mapped['notes'] ?? '' ) ) ),
						'custom_data_json'      => wp_json_encode( [ 'materials_issued_by_national' => ( in_array( strtolower( trim( (string) ( $mapped['materials_issued_by_national'] ?? '' ) ) ), [ 'yes', 'y', '1', 'true' ], true ) || max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['materials_issued'] ?? 0 ) ) ) > 0 ) ? 'Yes' : 'No' ] ),
						'created_by_email'      => $actor['email'],
					];
					if ( $existing_im > 0 ) {
						$prev_im_row = $wpdb->get_row( $wpdb->prepare( "SELECT materials_issued, materials_used FROM {$t_impl} WHERE id = %d", $existing_im ) );
						$u_ok = $wpdb->update( $t_impl, $im_data, [ 'id' => $existing_im ] );
						if ( false === $u_ok ) {
							throw new \RuntimeException( 'Implementation update failed for ' . $code . ': ' . ( $wpdb->last_error ?: 'Database error' ) );
						}
						$deduped++;
						$d_iss = (int) $im_data['materials_issued'] - (int) ( $prev_im_row->materials_issued ?? 0 );
						$d_usd = (int) $im_data['materials_used'] - (int) ( $prev_im_row->materials_used ?? 0 );
						if ( $imp_im_church_id > 0 && ( 0 !== $d_iss || 0 !== $d_usd ) ) {
							$cust_tbl = $wpdb->prefix . 'eemts_church_custody';
							$ex_cust  = $wpdb->get_row( $wpdb->prepare( "SELECT id, books_issued, books_used FROM {$cust_tbl} WHERE church_id = %d AND program_id = %d AND language = %s AND material_type = 'AB' LIMIT 1", $imp_im_church_id, $pid, $im_data['language'] ) );
							if ( $ex_cust ) {
								$n_iss = max( 0, (int) $ex_cust->books_issued + $d_iss );
								$n_usd = max( 0, (int) $ex_cust->books_used + $d_usd );
								$wpdb->update( $cust_tbl, [ 'books_issued' => $n_iss, 'books_used' => $n_usd, 'books_remaining' => max( 0, $n_iss - $n_usd ) ], [ 'id' => (int) $ex_cust->id ], [ '%d', '%d', '%d' ], [ '%d' ] );
							}
						}
					} else {
						$i_ok = $wpdb->insert( $t_impl, $im_data );
						if ( false === $i_ok ) {
							throw new \RuntimeException( 'Implementation insert failed for ' . $code . ': ' . ( $wpdb->last_error ?: 'Database error' ) );
						}
						$inserted++;
						if ( $imp_im_church_id > 0 && ( $im_data['materials_issued'] > 0 || $im_data['materials_used'] > 0 ) ) {
							$cust_tbl = $wpdb->prefix . 'eemts_church_custody';
							$ex_cust  = $wpdb->get_row( $wpdb->prepare( "SELECT id, books_issued, books_used FROM {$cust_tbl} WHERE church_id = %d AND program_id = %d AND language = %s AND material_type = 'AB' LIMIT 1", $imp_im_church_id, $pid, $im_data['language'] ) );
							if ( $ex_cust ) {
								$n_iss = max( 0, (int) $ex_cust->books_issued + (int) $im_data['materials_issued'] );
								$n_usd = max( 0, (int) $ex_cust->books_used + (int) $im_data['materials_used'] );
								$wpdb->update( $cust_tbl, [ 'books_issued' => $n_iss, 'books_used' => $n_usd, 'books_remaining' => max( 0, $n_iss - $n_usd ) ], [ 'id' => (int) $ex_cust->id ], [ '%d', '%d', '%d' ], [ '%d' ] );
							} else {
								$n_iss = max( 0, (int) $im_data['materials_issued'] );
								$n_usd = max( 0, (int) $im_data['materials_used'] );
								$wpdb->insert( $cust_tbl, [ 'church_id' => $imp_im_church_id, 'nation_id' => $nid, 'program_id' => $pid, 'language' => $im_data['language'], 'material_type' => 'AB', 'books_issued' => $n_iss, 'books_used' => $n_usd, 'books_remaining' => max( 0, $n_iss - $n_usd ) ], [ '%d', '%d', '%d', '%s', '%s', '%d', '%d', '%d' ] );
							}
						}
					}
					self::attach_drive_story_if_present( 'implementation', $code, $pid, $church ?: $code, $caption, $quote, $drive_url, $drive_mode );
				} elseif ( 'inventory' === $dataset ) {
					$nid = self::resolve_nation_id_for_import( (string) ( $mapped['nation'] ?? '' ), $def_nation );
					if ( $nid <= 0 ) {
						$skipped++;
						continue;
					}

					$purge_zero_langs = ! empty( $_POST['purge_zero_stock_languages'] );

					// Group wide matrix columns by normalized language so TB and AB are evaluated together
					$lang_buckets    = [];
					$has_matrix_cols = false;
					foreach ( $headers as $h_idx => $h_label ) {
						$map_choice = (string) ( $col_map[ $h_idx ] ?? '' );
						if ( 'matrix_stock' !== $map_choice && '' !== $map_choice ) {
							continue;
						}
						$parsed_m = self::parse_matrix_stock_header_php( (string) $h_label, ! $has_lang_matrix_cols );
						if ( null !== $parsed_m ) {
							$has_matrix_cols = true;
							$lang            = ! empty( $mapped['language'] )
								? self::normalize_import_language_php( (string) $mapped['language'] )
								: $parsed_m['language'];
							if ( ! isset( $lang_buckets[ $lang ] ) ) {
								$lang_buckets[ $lang ] = [ 'TB' => null, 'AB' => null ];
							}
							$raw_cell = isset( $r[ $h_idx ] ) ? trim( (string) $r[ $h_idx ] ) : '';
							$qty      = '' !== $raw_cell ? max( 0, (int) preg_replace( '/\D/', '', $raw_cell ) ) : 0;
							$mtype    = strtoupper( $parsed_m['material_type'] );
							$lang_buckets[ $lang ][ $mtype ] = (int) ( $lang_buckets[ $lang ][ $mtype ] ?? 0 ) + $qty;
						}
					}

					if ( $has_matrix_cols ) {
						$imported_any_for_nation = false;
						foreach ( $lang_buckets as $lang => $pair ) {
							$tb_q = (int) ( $pair['TB'] ?? 0 );
							$ab_q = (int) ( $pair['AB'] ?? 0 );
							if ( $tb_q > 0 || $ab_q > 0 ) {
								if ( $tb_q > 0 ) {
									self::upsert_inventory_row_php( $nid, $pid, $lang, 'TB', $tb_q, $inv_mode, $inserted, $deduped );
								}
								if ( $ab_q > 0 ) {
									self::upsert_inventory_row_php( $nid, $pid, $lang, 'AB', $ab_q, $inv_mode, $inserted, $deduped );
								}
								$imported_any_for_nation = true;
							} else {
								$skipped++;
							}
						}
						if ( ! $imported_any_for_nation ) {
							$skipped++;
						}
						if ( $purge_zero_langs ) {
							self::cleanup_inventory_ledger_php( $nid, $pid );
						}
					} else {
						// Normalized single-row format (Nation, Program, Language, Material Type, Initial Stock)
						$lang = self::normalize_import_language_php( (string) ( $mapped['language'] ?? 'English (US)' ) );
						$mtyp = self::normalize_material_code_php( (string) ( $mapped['material_type'] ?? 'TB' ) );
						$qty  = max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['init_qty'] ?? 0 ) ) );

						if ( $qty > 0 ) {
							self::upsert_inventory_row_php( $nid, $pid, $lang, $mtyp, $qty, $inv_mode, $inserted, $deduped );
						} else {
							$skipped++;
						}
						if ( $purge_zero_langs ) {
							self::cleanup_inventory_ledger_php( $nid, $pid );
						}
					}
				} elseif ( 'restocks' === $dataset ) {
					$nid = self::resolve_nation_id_for_import( (string) ( $mapped['nation'] ?? '' ), $def_nation );
					if ( $nid <= 0 ) {
						$skipped++;
						continue;
					}
					$rcode = sanitize_text_field( (string) ( $mapped['req_code'] ?? '' ) );
					if ( '' === $rcode ) {
						$rcode = 'RSK-IMP-' . $nid . '-' . strtoupper( substr( md5( wp_generate_uuid4() ), 0, 5 ) );
					}
					$mtyp   = self::normalize_material_code_php( (string) ( $mapped['material_type'] ?? 'AB' ) );
					$lang   = self::normalize_import_language_php( (string) ( $mapped['language'] ?? 'English (US)' ) );
					$qty    = max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['quantity'] ?? 0 ) ) );
					$status = sanitize_text_field( (string) ( $mapped['status'] ?? 'Pending Review' ) ) ?: 'Pending Review';

					$existing_rs = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_rs} WHERE req_code = %s LIMIT 1", $rcode ) );
					$rs_data = [
						'req_code'        => $rcode,
						'nation_id'       => $nid,
						'program_id'      => $pid,
						'requester_name'  => sanitize_text_field( (string) ( $mapped['requester_name'] ?? $actor['name'] ) ),
						'requester_email' => sanitize_email( (string) ( $mapped['requester_email'] ?? $actor['email'] ) ),
						'material_type'   => $mtyp,
						'language'        => $lang,
						'quantity'        => $qty,
						'notes'           => sanitize_textarea_field( (string) ( $mapped['notes'] ?? '' ) ),
						'status'          => $status,
						'tracking_info'   => sanitize_textarea_field( (string) ( $mapped['tracking_info'] ?? '' ) ),
						'approver_email'  => sanitize_email( (string) ( $mapped['approver_email'] ?? '' ) ),
					];
					if ( $existing_rs > 0 ) {
						$wpdb->update( $t_rs, $rs_data, [ 'id' => $existing_rs ] );
						$deduped++;
					} else {
						$wpdb->insert( $t_rs, $rs_data );
						$inserted++;
					}
				} elseif ( 'strategic_plans' === $dataset ) {
					$nid = self::resolve_nation_id_for_import( (string) ( $mapped['nation'] ?? '' ), $def_nation );
					if ( $nid <= 0 ) {
						$skipped++;
						continue;
					}
					$yr    = max( 2020, min( 2099, (int) preg_replace( '/\D/', '', (string) ( $mapped['plan_year'] ?? gmdate( 'Y' ) ) ) ) );
					$notes = sanitize_textarea_field( (string) ( $mapped['notes'] ?? '' ) );

					$plan_matrix_hits = 0;
					foreach ( $headers as $h_idx => $h_label ) {
						$map_choice = (string) ( $col_map[ $h_idx ] ?? '' );
						$hk         = strtolower( trim( (string) $h_label ) );
						if ( ( 'matrix_program' === $map_choice || '' === $map_choice ) && isset( $prog_by_key[ $hk ] ) ) {
							$mpid = $prog_by_key[ $hk ];
							$tgt  = max( 0, (int) preg_replace( '/\D/', '', (string) ( $r[ $h_idx ] ?? 0 ) ) );
							$ex_p = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_plans} WHERE nation_id = %d AND program_id = %d AND plan_year = %d LIMIT 1", $nid, $mpid, $yr ) );
							if ( $ex_p > 0 ) {
								$wpdb->update( $t_plans, [ 'target_events' => $tgt, 'updated_by_email' => $actor['email'] ], [ 'id' => $ex_p ] );
								$deduped++;
							} else {
								$wpdb->insert( $t_plans, [ 'nation_id' => $nid, 'program_id' => $mpid, 'plan_year' => $yr, 'target_events' => $tgt, 'notes' => $notes, 'updated_by_email' => $actor['email'] ] );
								$inserted++;
							}
							$plan_matrix_hits++;
						}
					}

					if ( 0 === $plan_matrix_hits ) {
						$tgt  = max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['target_events'] ?? 0 ) ) );
						$ex_p = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_plans} WHERE nation_id = %d AND program_id = %d AND plan_year = %d LIMIT 1", $nid, $pid, $yr ) );
						if ( $ex_p > 0 ) {
							$wpdb->update( $t_plans, [ 'target_events' => $tgt, 'notes' => $notes, 'updated_by_email' => $actor['email'] ], [ 'id' => $ex_p ] );
							$deduped++;
						} else {
							$wpdb->insert( $t_plans, [ 'nation_id' => $nid, 'program_id' => $pid, 'plan_year' => $yr, 'target_events' => $tgt, 'notes' => $notes, 'updated_by_email' => $actor['email'] ] );
							$inserted++;
						}
					}
				} elseif ( 'stories' === $dataset ) {
					$rcode = sanitize_text_field( (string) ( $mapped['record_code'] ?? '' ) );
					if ( '' !== $rcode ) {
						$stitle = sanitize_text_field( (string) ( $mapped['story_title'] ?? $rcode ) );
						$rtype  = sanitize_key( (string) ( $mapped['record_type'] ?? '' ) );
						if ( ! in_array( $rtype, [ 'workshop', 'implementation' ], true ) ) {
							$rtype = stripos( $rcode, 'IMP-' ) === 0 ? 'implementation' : 'workshop';
						}
						self::attach_drive_story_if_present(
							$rtype,
							$rcode,
							$pid,
							$stitle,
							$caption,
							$quote,
							$drive_url,
							$drive_mode,
							[
								'story_type'           => $mapped['story_type'] ?? '',
								'subject_role'         => $mapped['subject_role'] ?? '',
								'multiplication_depth' => $mapped['multiplication_depth'] ?? 0,
								'consent_status'       => $mapped['consent_status'] ?? 'yes',
							]
						);
						$inserted++;
					} else {
						$skipped++;
					}
				} elseif ( 'users' === $dataset ) {
					$u_email = strtolower( sanitize_email( (string) ( $mapped['email'] ?? '' ) ) );
					if ( ! is_email( $u_email ) ) {
						$skipped++;
						continue;
					}
					$u_name  = sanitize_text_field( (string) ( $mapped['full_name'] ?? '' ) );
					$u_first = sanitize_text_field( (string) ( $mapped['first_name'] ?? '' ) );
					$u_last  = sanitize_text_field( (string) ( $mapped['last_name'] ?? '' ) );
					if ( '' === $u_name ) {
						$u_name = trim( $u_first . ' ' . $u_last ) ?: $u_email;
					}
					$u_role  = sanitize_text_field( (string) ( $mapped['role'] ?? 'Implementation Fieldworker (IFW)' ) ) ?: 'Implementation Fieldworker (IFW)';
					$u_nat   = sanitize_text_field( (string) ( $mapped['nation'] ?? $def_nation ) );
					$u_scope = sanitize_text_field( (string) ( $mapped['jurisdiction_scope'] ?? $u_nat ) );
					$is_c    = in_array( strtolower( trim( (string) ( $mapped['is_comms'] ?? '' ) ) ), [ '1', 'yes', 'true' ], true ) || stripos( $u_role, 'communications' ) !== false ? 1 : 0;

					$ex_u = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_users} WHERE email = %s LIMIT 1", $u_email ) );
					$u_data = [
						'full_name'          => $u_name,
						'first_name'         => $u_first,
						'last_name'          => $u_last,
						'email'              => $u_email,
						'nation'             => $u_nat,
						'phone_country_code' => sanitize_text_field( (string) ( $mapped['phone_country_code'] ?? '' ) ),
						'phone_number'       => sanitize_text_field( (string) ( $mapped['phone_number'] ?? '' ) ),
						'role'               => $u_role,
						'jurisdiction_scope' => $u_scope,
						'is_comms'           => $is_c,
						'is_active'          => 1,
					];
					if ( $ex_u > 0 ) {
						$wpdb->update( $t_users, $u_data, [ 'id' => $ex_u ] );
						$deduped++;
					} else {
						$wpdb->insert( $t_users, $u_data );
						$inserted++;
					}

					if ( '' !== $u_nat ) {
						if ( stripos( $u_role, 'national director' ) !== false ) {
							$wpdb->query( $wpdb->prepare( "UPDATE {$t_nat} SET nd_name = %s, nd_email = %s WHERE LOWER(name) = %s", $u_name, $u_email, strtolower( $u_nat ) ) );
						} elseif ( stripos( $u_role, 'national communications' ) !== false ) {
							$wpdb->query( $wpdb->prepare( "UPDATE {$t_nat} SET coord_name = %s, coord_email = %s WHERE LOWER(name) = %s", $u_name, $u_email, strtolower( $u_nat ) ) );
						}
					}
				} elseif ( 'team' === $dataset ) {
					$s_key  = sanitize_text_field( (string) ( $mapped['nation'] ?? $def_nation ) );
					$s_type = sanitize_key( (string) ( $mapped['scope_type'] ?? 'nation' ) );
					if ( ! in_array( $s_type, [ 'nation', 'region', 'continent', 'global' ], true ) ) {
						$s_type = 'nation';
					}
					$m_name  = sanitize_text_field( (string) ( $mapped['full_name'] ?? '' ) );
					$m_title = sanitize_text_field( (string) ( $mapped['role_title'] ?? '' ) );
					if ( '' === $s_key || '' === $m_name || '' === $m_title ) {
						$skipped++;
						continue;
					}
					$grp = strtolower( trim( (string) ( $mapped['group_type'] ?? 'board' ) ) ) === 'staff' ? 'staff' : 'board';
					$mst = strtolower( trim( (string) ( $mapped['member_status'] ?? 'current' ) ) ) === 'left' ? 'Left' : 'Current';

					$ex_tm = (int) $wpdb->get_var(
						$wpdb->prepare(
							"SELECT id FROM {$t_team} WHERE scope_type = %s AND LOWER(scope_key) = %s AND group_type = %s AND LOWER(full_name) = %s LIMIT 1",
							$s_type,
							strtolower( $s_key ),
							$grp,
							strtolower( $m_name )
						)
					);
					$tm_data = [
						'scope_type'     => $s_type,
						'scope_key'      => $s_key,
						'group_type'     => $grp,
						'full_name'      => $m_name,
						'role_title'     => $m_title,
						'phone_number'   => sanitize_text_field( (string) ( $mapped['phone_number'] ?? '' ) ),
						'year_joined'    => ! empty( $mapped['year_joined'] ) ? (int) $mapped['year_joined'] : null,
						'expertise_area' => sanitize_text_field( (string) ( $mapped['expertise_area'] ?? '' ) ),
						'member_status'  => $mst,
						'year_left'      => ( 'Left' === $mst && ! empty( $mapped['year_left'] ) ) ? (int) $mapped['year_left'] : null,
						'affiliation'    => sanitize_text_field( (string) ( $mapped['affiliation'] ?? '' ) ),
						'city'           => sanitize_text_field( (string) ( $mapped['city'] ?? '' ) ),
						'bio'            => sanitize_textarea_field( (string) ( $mapped['bio'] ?? '' ) ),
						'is_active'      => 1,
						'updated_at'     => current_time( 'mysql' ),
					];
					if ( $ex_tm > 0 ) {
						$wpdb->update( $t_team, $tm_data, [ 'id' => $ex_tm ] );
						$deduped++;
					} else {
						$wpdb->insert( $t_team, $tm_data );
						$inserted++;
					}
				} elseif ( 'profiles_geography' === $dataset ) {
					$n_name = sanitize_text_field( (string) ( $mapped['nation'] ?? $def_nation ) );
					if ( '' === $n_name ) {
						$skipped++;
						continue;
					}
					$c_name = sanitize_text_field( (string) ( $mapped['continent'] ?? '' ) );
					$r_name = sanitize_text_field( (string) ( $mapped['region'] ?? '' ) );
					if ( '' === $c_name ) {
						$wn     = \EEMTS\Geography\WorldNations::find_by_name( $n_name );
						$c_name = $wn ? (string) $wn['continent'] : 'Africa';
						if ( '' === $r_name && $wn && ! empty( $wn['region'] ) ) {
							$r_name = (string) $wn['region'];
						}
					}

					$rid = 0;
					if ( '' !== $r_name ) {
						$reg_res = \EEMTS\Geography\JurisdictionManager::upsert_region( [
							'continent_name' => $c_name,
							'name'           => $r_name,
						] );
						$rid = (int) ( $reg_res['id'] ?? 0 );
					}

					$nat_res = \EEMTS\Geography\JurisdictionManager::upsert_nation( [
						'continent_name' => $c_name,
						'region_id'      => $rid,
						'name'           => $n_name,
						'iso_code'       => sanitize_text_field( (string) ( $mapped['iso_code'] ?? '' ) ),
						'nd_name'        => sanitize_text_field( (string) ( $mapped['nd_name'] ?? '' ) ),
						'nd_email'       => sanitize_email( (string) ( $mapped['nd_email'] ?? '' ) ),
						'coord_name'     => sanitize_text_field( (string) ( $mapped['coord_name'] ?? '' ) ),
						'coord_email'    => sanitize_email( (string) ( $mapped['coord_email'] ?? '' ) ),
					] );
					if ( isset( $nat_res['error'] ) ) {
						$skipped++;
						continue;
					}

					$ex_pr = (int) $wpdb->get_var(
						$wpdb->prepare( "SELECT id FROM {$t_prof} WHERE scope_type = 'nation' AND LOWER(scope_key) = %s LIMIT 1", strtolower( $n_name ) )
					);
					$allowed_m = [ 'Associate Nation', 'Guardian Nation', 'Emerging Nation', 'Growing Nation', 'Multiplying Nation' ];
					$m_stat    = sanitize_text_field( (string) ( $mapped['multiplying_status'] ?? 'Emerging Nation' ) );
					if ( ! in_array( $m_stat, $allowed_m, true ) ) {
						$m_stat = 'Emerging Nation';
					}
					$prof_data = [
						'scope_type'         => 'nation',
						'scope_key'          => $n_name,
						'ee_started_year'    => ! empty( $mapped['ee_started_year'] ) ? (int) $mapped['ee_started_year'] : null,
						'multiplying_status' => $m_stat,
						'multiplying_year'   => ! empty( $mapped['multiplying_year'] ) ? (int) $mapped['multiplying_year'] : null,
						'gov_reg_status'     => sanitize_text_field( (string) ( $mapped['gov_reg_status'] ?? 'Registered NGO / FBO' ) ) ?: 'Registered NGO / FBO',
						'gov_reg_year'       => ! empty( $mapped['gov_reg_year'] ) ? (int) $mapped['gov_reg_year'] : null,
						'gov_reg_number'     => sanitize_text_field( (string) ( $mapped['gov_reg_number'] ?? '' ) ),
						'office_city'        => sanitize_text_field( (string) ( $mapped['office_city'] ?? '' ) ),
						'about_summary'      => sanitize_textarea_field( (string) ( $mapped['about_summary'] ?? '' ) ),
						'prayer_focus'       => sanitize_textarea_field( (string) ( $mapped['prayer_focus'] ?? '' ) ),
						'updated_at'         => current_time( 'mysql' ),
					];
					if ( $ex_pr > 0 ) {
						$wpdb->update( $t_prof, $prof_data, [ 'id' => $ex_pr ] );
						$deduped++;
					} else {
						$wpdb->insert( $t_prof, $prof_data );
						$inserted++;
					}
				}
			}
			$wpdb->query( 'COMMIT' );
		} catch ( \Throwable $e ) {
			$wpdb->query( 'ROLLBACK' );
			SystemLogger::error( 'importer', 'Transactional batch import rolled back: ' . $e->getMessage() );
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=importer&import_res=fail&import_msg=' . rawurlencode( 'Import rolled back: ' . $e->getMessage() ) ) );
			exit;
		}

		\EEMTS\Auth\RbacGuard::log_audit(
			$actor['email'],
			$actor['name'],
			$actor['role'],
			'DATA_IMPORT',
			"Imported {$dataset}: {$inserted} added, {$deduped} deduplicated/updated, {$skipped} skipped."
		);

		$summary = sprintf( '%d added, %d deduplicated/updated, %d skipped.', $inserted, $deduped, $skipped );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=importer&import_res=ok&import_msg=' . rawurlencode( $summary ) ) );
		exit;
	}

	public static function post_test_translation(): void {
		check_admin_referer( 'eemts_test_translation_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$res = Translator::test_connection( 'fr' );
		if ( $res['ok'] ) {
			$msg = sprintf( 'Success via %s (FR): "%s"', $res['provider'], $res['sample'] );
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=translation&trans_test=ok&trans_msg=' . rawurlencode( $msg ) ) );
		} else {
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=translation&trans_test=fail&trans_msg=' . rawurlencode( $res['error'] ) ) );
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
		$role_id = (int) ( $_POST['role_id'] ?? 0 );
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
		$user_id    = (int) ( $_POST['user_id'] ?? 0 );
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
		$user_id = (int) ( $_POST['user_id'] ?? 0 );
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
		$sa_days = isset( $_POST['sa_days'] ) ? (int) $_POST['sa_days'] : 30;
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
		if ( ! empty( $_POST[ $field . '_clear' ] ) ) {
			update_option( $option, '' );
			return;
		}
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

	private static function actor_meta(): array {
		$user = wp_get_current_user();
		return [
			'email' => ( $user && ! empty( $user->user_email ) ) ? (string) $user->user_email : 'wp-admin',
			'name'  => ( $user && ! empty( $user->display_name ) ) ? (string) $user->display_name : 'WP Admin',
			'role'  => 'System Administrator',
		];
	}
}
