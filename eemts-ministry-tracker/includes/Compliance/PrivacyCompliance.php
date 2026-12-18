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
			. '<li><strong>Translation Provider (Optional):</strong> When enabled, non-English interface labels are translated (field stories and story comments are never sent) via Azure AI Translator, Google Gemini API, Google Cloud Translation, or a self-hosted Ollama endpoint and cached in MySQL.</li>'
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
		$u_row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}eemts_users WHERE email = %s LIMIT 1", $clean ) );
		if ( $u_row ) {
			$pk_count      = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$wpdb->prefix}eemts_user_passkeys WHERE user_email = %s", $clean ) );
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
					[ 'name' => 'Two-Factor Auth Enabled', 'value' => ! empty( $u_row->totp_enabled ) ? 'Yes' : 'No' ],
					[ 'name' => 'Enrolled Passkeys Count', 'value' => (string) $pk_count ],
					[ 'name' => 'Email Verified At', 'value' => (string) ( $u_row->email_verified_at ?? '' ) ],
					[ 'name' => 'Login Count', 'value' => (string) ( $u_row->login_count ?? 0 ) ],
					[ 'name' => 'Last Login', 'value' => (string) ( $u_row->last_login_at ?? '' ) ],
				],
			];
		}

		// 2. Audit Log Entries (latest 200)
		$audits = $wpdb->get_results(
			$wpdb->prepare( "SELECT id, logged_at, action_type, details FROM {$wpdb->prefix}eemts_audit_logs WHERE user_email = %s ORDER BY id DESC LIMIT 200", $clean )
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

		// 3. Field stories the person submitted (6.11): the record they belong to, not the media.
		$stories = $wpdb->get_results(
			$wpdb->prepare( "SELECT id, record_type, record_code, story_title, created_at FROM {$wpdb->prefix}eemts_stories WHERE created_by_email = %s ORDER BY id DESC LIMIT 500", $clean )
		);
		foreach ( (array) $stories as $st ) {
			$export_items[] = [
				'group_id'    => 'eemts-stories',
				'group_label' => 'EEMTS Field Stories',
				'item_id'     => 'eemts-story-' . (int) $st->id,
				'data'        => [
					[ 'name' => 'Title', 'value' => (string) $st->story_title ],
					[ 'name' => 'Record', 'value' => ucfirst( (string) $st->record_type ) . ' ' . (string) $st->record_code ],
					[ 'name' => 'Submitted', 'value' => (string) $st->created_at ],
				],
			];
		}

		// 4. Story review comments the person wrote (6.11).
		$comments = $wpdb->get_results(
			$wpdb->prepare( "SELECT id, story_id, body, created_at FROM {$wpdb->prefix}eemts_story_comments WHERE author_email = %s ORDER BY id DESC LIMIT 1000", $clean )
		);
		foreach ( (array) $comments as $cm ) {
			$export_items[] = [
				'group_id'    => 'eemts-story-comments',
				'group_label' => 'EEMTS Story Comments',
				'item_id'     => 'eemts-story-comment-' . (int) $cm->id,
				'data'        => [
					[ 'name' => 'Story', 'value' => '#' . (int) $cm->story_id ],
					[ 'name' => 'Comment', 'value' => (string) $cm->body ],
					[ 'name' => 'Written', 'value' => (string) $cm->created_at ],
				],
			];
		}

		// 5. Push notification device subscriptions.
		$push_rows = $wpdb->get_results(
			$wpdb->prepare( "SELECT id, device_label, user_agent, is_active, created_at, last_sent_at FROM {$wpdb->prefix}eemts_push_subscriptions WHERE user_email = %s ORDER BY id DESC LIMIT 200", $clean )
		);
		foreach ( (array) $push_rows as $pr ) {
			$export_items[] = [
				'group_id'    => 'eemts-push-subscriptions',
				'group_label' => 'EEMTS Browser Push Subscriptions',
				'item_id'     => 'eemts-push-' . (int) $pr->id,
				'data'        => [
					[ 'name' => 'Device', 'value' => (string) ( $pr->device_label ?: 'Browser' ) ],
					[ 'name' => 'Active', 'value' => ! empty( $pr->is_active ) ? 'Yes' : 'No' ],
					[ 'name' => 'Subscribed', 'value' => (string) ( $pr->created_at ?? '' ) ],
					[ 'name' => 'Last Notification Sent', 'value' => (string) ( $pr->last_sent_at ?? '' ) ],
				],
			];
		}

		// 6. Outbound ministry email delivery logs.
		$mail_rows = $wpdb->get_results(
			$wpdb->prepare( "SELECT id, template_key, subject, status, created_at FROM {$wpdb->prefix}eemts_mail_logs WHERE recipient_email = %s ORDER BY id DESC LIMIT 500", $clean )
		);
		foreach ( (array) $mail_rows as $ml ) {
			$export_items[] = [
				'group_id'    => 'eemts-mail-logs',
				'group_label' => 'EEMTS Outbound Email Logs',
				'item_id'     => 'eemts-mail-' . (int) $ml->id,
				'data'        => [
					[ 'name' => 'Template', 'value' => (string) $ml->template_key ],
					[ 'name' => 'Subject', 'value' => (string) $ml->subject ],
					[ 'name' => 'Status', 'value' => (string) $ml->status ],
					[ 'name' => 'Sent At', 'value' => (string) $ml->created_at ],
				],
			];
		}

		// 7. National leadership contact assignments (nd_email / coord_email).
		$like_email  = '%' . $wpdb->esc_like( $clean ) . '%';
		$nation_rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT id, name, nd_name, nd_email, coord_name, coord_email FROM {$wpdb->prefix}eemts_nations WHERE LOWER(nd_email) LIKE %s OR LOWER(coord_email) LIKE %s LIMIT 100",
				$like_email,
				$like_email
			)
		);
		foreach ( (array) $nation_rows as $nr ) {
			$export_items[] = [
				'group_id'    => 'eemts-nation-contacts',
				'group_label' => 'EEMTS National Leadership Directory',
				'item_id'     => 'eemts-nation-contact-' . (int) $nr->id,
				'data'        => [
					[ 'name' => 'Nation', 'value' => (string) $nr->name ],
					[ 'name' => 'National Director', 'value' => trim( (string) $nr->nd_name . ' (' . (string) $nr->nd_email . ')' ) ],
					[ 'name' => 'Nat. Comms Coordinator', 'value' => trim( (string) $nr->coord_name . ' (' . (string) $nr->coord_email . ')' ) ],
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

		// Stories and comments first (6.11): the user row still holds the name to look for.
		$u_table   = $wpdb->prefix . 'eemts_users';
		$full_name = strtolower( trim( (string) $wpdb->get_var( $wpdb->prepare( "SELECT full_name FROM {$wpdb->prefix}eemts_users WHERE email = %s LIMIT 1", $clean ) ) ) );
		$s_table   = $wpdb->prefix . 'eemts_stories';
		$own       = $wpdb->get_results( $wpdb->prepare( "SELECT id, structured_beats_json FROM {$wpdb->prefix}eemts_stories WHERE created_by_email = %s", $clean ) );
		foreach ( (array) $own as $st ) {
			$upd   = [ 'created_by_email' => '' ];
			$beats = json_decode( (string) ( $st->structured_beats_json ?? '' ), true );
			if ( is_array( $beats ) && '' !== $full_name && strtolower( trim( (string) ( $beats['submittedBy'] ?? '' ) ) ) === $full_name ) {
				unset( $beats['submittedBy'] );
				$upd['structured_beats_json'] = wp_json_encode( $beats );
			}
			$wpdb->update( $s_table, $upd, [ 'id' => (int) $st->id ] );
		}
		if ( ! empty( $own ) ) {
			$items_retained = true;
			$messages[]     = "Field stories were kept as ministry records; the submitter's email and name were removed from them.";
		}
		$c_removed = (int) $wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->prefix}eemts_story_comments SET body = '[removed]', author_name = 'Former user', author_email = '' WHERE author_email = %s", $clean ) );
		$wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->prefix}eemts_story_comments SET resolved_by = '' WHERE resolved_by = %s", $clean ) );
		if ( $c_removed > 0 ) {
			$items_removed = true;
		}

		// Revoke active sessions and remove biometric passkeys for the erased email so access ends immediately.
		if ( class_exists( '\EEMTS\Auth\SessionManager' ) ) {
			\EEMTS\Auth\SessionManager::revoke_sessions_for_email( $clean );
		}
		$pk_removed = (int) $wpdb->delete( $wpdb->prefix . 'eemts_user_passkeys', [ 'user_email' => $clean ], [ '%s' ] );
		if ( $pk_removed > 0 ) {
			$items_removed = true;
		}

		// Deactivate & anonymize personal & authentication fields in wp_eemts_users
		$u_row   = $wpdb->get_row( $wpdb->prepare( "SELECT id FROM {$u_table} WHERE email = %s LIMIT 1", $clean ) );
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
					'pin_hash'           => '',
					'pin_updated_at'     => null,
					'email_verified_at'  => null,
					'totp_secret'        => '',
					'totp_enabled'       => 0,
					'totp_backup_codes'  => '',
					'is_active'          => 0,
				],
				[ 'id' => (int) $u_row->id ]
			);
			$items_removed = true;
		}

		// Remove push notification subscriptions for the erased user.
		$push_removed = (int) $wpdb->delete( $wpdb->prefix . 'eemts_push_subscriptions', [ 'user_email' => $clean ], [ '%s' ] );
		if ( $push_removed > 0 ) {
			$items_removed = true;
		}

		// Redact email address from outbound mail logs while retaining delivery telemetry.
		$mail_scrubbed = (int) $wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->prefix}eemts_mail_logs SET recipient_email = 'redacted@invalid', html_body = '', text_body = '' WHERE recipient_email = %s", $clean ) );
		if ( $mail_scrubbed > 0 ) {
			$items_removed = true;
		}

		// Remove erased email from nation-level National Director / Coordinator contact fields.
		$like_email  = '%' . $wpdb->esc_like( $clean ) . '%';
		$nations_hit = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT id, nd_name, nd_email, coord_name, coord_email FROM {$wpdb->prefix}eemts_nations WHERE LOWER(nd_email) LIKE %s OR LOWER(coord_email) LIKE %s",
				$like_email,
				$like_email
			)
		);
		foreach ( (array) $nations_hit as $nh ) {
			$upd_nat = [];
			$nd_list = array_values( array_filter( array_map( 'trim', explode( ',', (string) ( $nh->nd_email ?? '' ) ) ), static fn ( string $e ): bool => strtolower( $e ) !== $clean ) );
			if ( count( $nd_list ) !== count( array_filter( array_map( 'trim', explode( ',', (string) ( $nh->nd_email ?? '' ) ) ) ) ) ) {
				$upd_nat['nd_email'] = implode( ', ', $nd_list );
				if ( empty( $nd_list ) ) {
					$upd_nat['nd_name'] = '';
				}
			}
			$cd_list = array_values( array_filter( array_map( 'trim', explode( ',', (string) ( $nh->coord_email ?? '' ) ) ), static fn ( string $e ): bool => strtolower( $e ) !== $clean ) );
			if ( count( $cd_list ) !== count( array_filter( array_map( 'trim', explode( ',', (string) ( $nh->coord_email ?? '' ) ) ) ) ) ) {
				$upd_nat['coord_email'] = implode( ', ', $cd_list );
				if ( empty( $cd_list ) ) {
					$upd_nat['coord_name'] = '';
				}
			}
			if ( ! empty( $upd_nat ) ) {
				$wpdb->update( $wpdb->prefix . 'eemts_nations', $upd_nat, [ 'id' => (int) $nh->id ] );
				$items_removed = true;
			}
		}

		// Scrub user_email from transient system logs
		$sys_table = $wpdb->prefix . 'eemts_system_logs';
		$scrubbed  = $wpdb->query( $wpdb->prepare( "UPDATE {$sys_table} SET user_email = '' WHERE user_email = %s", $clean ) );
		if ( $scrubbed > 0 ) {
			$items_removed = true;
		}

		// Retain anonymized aggregate ministry records (workshops, implementations, audit security logs)
		$audit_cnt = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$wpdb->prefix}eemts_audit_logs WHERE user_email = %s", $clean ) );
		if ( $audit_cnt > 0 ) {
			$wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->prefix}eemts_audit_logs SET user_email = 'redacted@invalid', user_name = 'Redacted Leader' WHERE user_email = %s", $clean ) );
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
