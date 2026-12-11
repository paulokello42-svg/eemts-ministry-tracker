<?php
namespace EEMTS\Compliance;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * WordPress Core Privacy Policy Guide, Personal Data Exporter, and Personal Data Eraser
 * tailored for Evangelism Explosion International's strictly internal EEMTS platform.
 */
class PrivacyCompliance {

	public const OPTION_DELETE_ON_UNINSTALL = 'eemts_delete_data_on_uninstall';

	public static function init(): void {
		add_action( 'admin_init', [ __CLASS__, 'register_privacy_policy_content' ] );
		add_filter( 'wp_privacy_personal_data_exporters', [ __CLASS__, 'register_exporter' ] );
		add_filter( 'wp_privacy_personal_data_erasers', [ __CLASS__, 'register_eraser' ] );
	}

	public static function register_privacy_policy_content(): void {
		if ( ! function_exists( 'wp_add_privacy_policy_content' ) ) {
			return;
		}

		$content = '<h2>Evangelism Explosion International &mdash; EE Ministry Tracking System (EEMTS)</h2>'
			. '<p><strong>Strictly Internal Ministry Platform:</strong> The EE Ministry Tracking System (EEMTS) is an internal ministry reporting and discipleship tracking platform operated for Evangelism Explosion International (EEI) and its officially affiliated national, regional, and continental ministries. Public registration is disabled; access is granted exclusively to verified Evangelism Explosion affiliates following manual administrative review.</p>'
			. '<h3>Personal Data Collected</h3>'
			. '<ul>'
			. '<li><strong>Authorized Leader Profile:</strong> Full name, first and last name, email address, nation, leadership role(s), international phone number, profile photograph, and login timestamps.</li>'
			. '<li><strong>Ministry Records &amp; Field Testimonies:</strong> Workshop and local church implementation reports, local coordinator contact details, written testimonies, photographs, optional videos, and timestamped Child Safeguarding &amp; Media Consent confirmations.</li>'
			. '<li><strong>Security &amp; Operational Logs:</strong> Audit trail entries (approvals, PIN/Biometric/SSO sign-ins, blocked unauthorized attempts) and EEMTS-only performance/error logs retained for 30 days.</li>'
			. '</ul>'
			. '<h3>Strictly Necessary Browser Storage</h3>'
			. '<p>EEMTS uses zero advertising or third-party tracking cookies. It uses only strictly necessary storage: an HTTP-only session cookie (<code>eemts_auth_token</code>) with a 30-minute sliding inactivity timeout, <code>localStorage</code> for language and offline dashboard read-caching, and IndexedDB for queuing field submissions in low-connectivity environments.</p>'
			. '<h3>External Sub-Processors</h3>'
			. '<ul>'
			. '<li><strong>Authenticated SMTP Provider:</strong> Delivers Welcome First-Time Setup links, 4-digit PIN reset links, and operational ministry notifications.</li>'
			. '<li><strong>Translation Provider (Optional):</strong> When enabled, non-English UI labels and ministry text are translated via Google Gemini API, Google Cloud Translation, or a self-hosted Ollama endpoint and cached in MySQL.</li>'
			. '<li><strong>Google Drive Secondary Backup (Optional):</strong> When enabled, story folders and media are mirrored asynchronously to EEI\'s designated Google Drive archive.</li>'
			. '</ul>'
			. '<h3>Child Safeguarding &amp; Restricted-Access Nations</h3>'
			. '<p>Authorized leaders submitting testimonies involving children or youth (such as Hope for Kids, Kids EE, or EE4G) must confirm verifiable parental or legal guardian consent before uploading identifiable photographs or videos. Leaders serving in restricted-access nations are instructed to use first names or initials only and avoid identifiable locations.</p>'
			. '<p>For privacy inquiries or access/erasure requests, contact the EEI Communications &amp; Data Protection team at <strong>communications@eeworks.org</strong>.</p>';

		wp_add_privacy_policy_content( 'EE Ministry Tracking System (EEMTS)', wp_kses_post( $content ) );
	}

	public static function register_exporter( array $exporters ): array {
		$exporters['eemts-ministry-tracker'] = [
			'exporter_friendly_name' => 'EE Ministry Tracking System (EEMTS)',
			'callback'               => [ __CLASS__, 'export_personal_data' ],
		];
		return $exporters;
	}

	public static function export_personal_data( string $email_address, int $page = 1 ): array {
		global $wpdb;
		$clean        = strtolower( sanitize_email( $email_address ) );
		$export_items = [];

		if ( ! is_email( $clean ) ) {
			return [ 'data' => [], 'done' => true ];
		}

		// 1. Authorized User Profile
		$u_row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}eemts_users WHERE LOWER(email) = %s LIMIT 1", $clean ) );
		if ( $u_row ) {
			$export_items[] = [
				'group_id'    => 'eemts-profile',
				'group_label' => 'EEMTS Authorized Leader Profile',
				'item_id'     => 'eemts-user-' . (int) $u_row->id,
				'data'        => [
					[ 'name' => 'Full Name', 'value' => (string) $u_row->full_name ],
					[ 'name' => 'Email', 'value' => (string) $u_row->email ],
					[ 'name' => 'Role(s)', 'value' => (string) $u_row->role ],
					[ 'name' => 'Nation', 'value' => (string) $u_row->nation ],
					[ 'name' => 'Jurisdiction Scope', 'value' => (string) $u_row->jurisdiction_scope ],
					[ 'name' => 'Phone', 'value' => trim( (string) $u_row->phone_country_code . ' ' . (string) $u_row->phone_number ) ],
					[ 'name' => 'Login Count', 'value' => (string) ( $u_row->login_count ?? 0 ) ],
					[ 'name' => 'Last Login', 'value' => (string) ( $u_row->last_login_at ?? '' ) ],
				],
			];
		}

		// 2. Audit Log Entries (latest 200)
		$audits = $wpdb->get_results(
			$wpdb->prepare( "SELECT id, logged_at, action_type, details FROM {$wpdb->prefix}eemts_audit_logs WHERE LOWER(user_email) = %s ORDER BY id DESC LIMIT 200", $clean )
		);
		foreach ( (array) $audits as $a ) {
			$export_items[] = [
				'group_id'    => 'eemts-audit-logs',
				'group_label' => 'EEMTS Activity & Security Audit Logs',
				'item_id'     => 'eemts-audit-' . (int) $a->id,
				'data'        => [
					[ 'name' => 'Timestamp', 'value' => (string) $a->logged_at ],
					[ 'name' => 'Action', 'value' => (string) $a->action_type ],
					[ 'name' => 'Details', 'value' => (string) $a->details ],
				],
			];
		}

		return [
			'data' => $export_items,
			'done' => true,
		];
	}

	public static function register_eraser( array $erasers ): array {
		$erasers['eemts-ministry-tracker'] = [
			'eraser_friendly_name' => 'EE Ministry Tracking System (EEMTS)',
			'callback'             => [ __CLASS__, 'erase_personal_data' ],
		];
		return $erasers;
	}

	public static function erase_personal_data( string $email_address, int $page = 1 ): array {
		global $wpdb;
		$clean         = strtolower( sanitize_email( $email_address ) );
		$items_removed = false;
		$items_retained = false;
		$messages      = [];

		if ( ! is_email( $clean ) ) {
			return [
				'items_removed'  => false,
				'items_retained' => false,
				'messages'       => [],
				'done'           => true,
			];
		}

		// Deactivate & anonymize personal fields in wp_eemts_users
		$u_table = $wpdb->prefix . 'eemts_users';
		$u_row   = $wpdb->get_row( $wpdb->prepare( "SELECT id FROM {$u_table} WHERE LOWER(email) = %s LIMIT 1", $clean ) );
		if ( $u_row ) {
			$anon_email = 'erased-' . (int) $u_row->id . '@redacted.invalid';
			$wpdb->update(
				$u_table,
				[
					'full_name'          => 'Redacted Leader',
					'first_name'         => '',
					'last_name'          => '',
					'email'              => $anon_email,
					'phone_country_code' => '',
					'phone_number'       => '',
					'avatar_url'         => '',
					'is_active'          => 0,
				],
				[ 'id' => (int) $u_row->id ]
			);
			$items_removed = true;
		}

		// Scrub user_email from transient system logs
		$sys_table = $wpdb->prefix . 'eemts_system_logs';
		$scrubbed  = $wpdb->query( $wpdb->prepare( "UPDATE {$sys_table} SET user_email = '' WHERE LOWER(user_email) = %s", $clean ) );
		if ( $scrubbed > 0 ) {
			$items_removed = true;
		}

		// Retain anonymized aggregate ministry records (workshops, implementations, audit security logs)
		$audit_cnt = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$wpdb->prefix}eemts_audit_logs WHERE LOWER(user_email) = %s", $clean ) );
		if ( $audit_cnt > 0 ) {
			$wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->prefix}eemts_audit_logs SET user_email = 'redacted@invalid', user_name = 'Redacted Leader' WHERE LOWER(user_email) = %s", $clean ) );
			$items_retained = true;
			$messages[]     = 'EEMTS security audit entries were anonymized while preserving aggregate ministry reporting integrity.';
		}

		return [
			'items_removed'  => $items_removed,
			'items_retained' => $items_retained,
			'messages'       => $messages,
			'done'           => true,
		];
	}
}
