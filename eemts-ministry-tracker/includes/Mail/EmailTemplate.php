<?php
namespace EEMTS\Mail;

use EEMTS\Geography\WorldNations;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class EmailTemplate {

	public const OPTION_CUSTOM_TEMPLATES = 'eemts_mail_templates';

	private static string $active_recipient_email  = '';
	private static string $active_recipient_nation = '';

	public static function set_recipient_context( string $email = '', string $nation = '' ): void {
		self::$active_recipient_email  = strtolower( trim( $email ) );
		self::$active_recipient_nation = trim( $nation );
	}

	/**
	 * Formats a timestamp in the recipient's local timezone (derived from their assigned nation,
	 * an explicit nation hint, or the WordPress site local timezone—never hardcoded UTC).
	 */
	public static function format_local_timestamp( string $nation_hint = '', string $recipient_email = '', string $format = 'd M Y, H:i T' ): string {
		global $wpdb;
		$nation = trim( $nation_hint ) !== '' ? trim( $nation_hint ) : self::$active_recipient_nation;
		$email  = strtolower( trim( $recipient_email ) ) !== '' ? strtolower( trim( $recipient_email ) ) : self::$active_recipient_email;

		if ( '' === $nation && '' !== $email && isset( $wpdb ) ) {
			$u_table = $wpdb->prefix . 'eemts_users';
			$found   = (string) $wpdb->get_var( $wpdb->prepare( "SELECT nation FROM {$u_table} WHERE email = %s LIMIT 1", $email ) );
			if ( '' !== trim( $found ) ) {
				$nation = trim( $found );
			}
		}

		$tz_name = '' !== $nation ? WorldNations::get_timezone_for_nation( $nation ) : '';
		try {
			$tz = '' !== $tz_name ? new \DateTimeZone( $tz_name ) : ( function_exists( 'wp_timezone' ) ? wp_timezone() : new \DateTimeZone( date_default_timezone_get() ?: 'UTC' ) );
			$dt = new \DateTimeImmutable( 'now', $tz );
			return $dt->format( $format );
		} catch ( \Throwable $e ) {
			return function_exists( 'date_i18n' ) ? date_i18n( $format ) : gmdate( $format );
		}
	}

	/**
	 * Catalog of all 10 automated EEMTS system email templates with full customizable defaults.
	 *
	 * @return array<string, array<string, string>>
	 */
	public static function get_template_catalog(): array {
		return [
			'welcome' => [
				'label'        => '1. Leader Access Granted & First-Time Setup Link',
				'category'     => 'Identity & Access',
				'subject'      => 'Welcome to EEMTS — Your {{role_name}} access is ready',
				'lead'         => 'We are grateful to serve together toward every nation equipping every people group and every age group to witness to every person. Your EE Ministry Tracking System (EEMTS) account is now active.',
				'callout_body' => 'Click the button below within 72 hours to verify your email, create your personal 4-digit Login PIN, and optionally enable Fingerprint / Face ID or Authenticator App 2FA.',
				'cta_label'    => 'Complete First-Time Setup',
				'help_line'    => 'Questions about your scope, permissions, or technical access? Contact your Continental Communications Coordinator or System Administrator.',
				'placeholders' => '{{first_name}}, {{role_name}}, {{scope_name}}, {{continent_name}}, {{portal_url}}',
			],
			'pin_reset' => [
				'label'        => '2. 4-Digit Login PIN Reset Link',
				'category'     => 'Identity & Access',
				'subject'      => 'Reset your EEMTS 4-digit Login PIN',
				'lead'         => 'We received a request to reset your EEMTS 4-digit Login PIN. Click the button below within 15 minutes to choose a new 4-digit PIN.',
				'callout_body' => 'If you did not request a PIN reset, no action is needed and your current 4-digit Login PIN remains unchanged.',
				'cta_label'    => 'Reset 4-Digit Login PIN',
				'help_line'    => 'Need technical or access assistance? Contact your Continental Communications Coordinator or EEMTS System Administrator.',
				'placeholders' => '{{first_name}}, {{portal_url}}',
			],
			'nation_setup_complete' => [
				'label'        => '3. National Setup Completed (Team Unlock)',
				'category'     => 'Setup & Strategic Planning',
				'subject'      => '{{nation_name}} EEMTS Portal is Live — Start recording ministry activity',
				'lead'         => 'National Director {{nd_name}} has completed {{nation_name}}\'s {{year}} program and inventory setup. You can now sign in to record workshops, implementations, and field stories.',
				'callout_body' => '',
				'cta_label'    => 'Open EEMTS Portal',
				'help_line'    => 'Questions about your scope or technical access? Contact your Continental Communications Coordinator or System Administrator.',
				'placeholders' => '{{nation_name}}, {{nd_name}}, {{year}}, {{programs_list}}, {{portal_url}}',
			],
			'strategic_plan_reminder' => [
				'label'        => '4. Annual Strategic Plan & Target Reminder',
				'category'     => 'Setup & Strategic Planning',
				'subject'      => 'Action Needed: Set {{nation_name}}\'s {{year}} EE training targets',
				'lead'         => 'Hello, {{nd_name}}. Please enter {{nation_name}}\'s planned {{year}} training events across your offered EE programs to align global prayer and material supply.',
				'callout_body' => '',
				'cta_label'    => 'Set {{year}} Targets in EEMTS',
				'help_line'    => 'Need assistance setting targets? Contact your Continental Communications Coordinator or System Administrator.',
				'placeholders' => '{{nd_name}}, {{nation_name}}, {{year}}, {{portal_url}}',
			],
			'restock_submitted' => [
				'label'        => '5. New Material Restock / Local Book Request',
				'category'     => 'Inventory & Logistics',
				'subject'      => '[Approval Needed] {{program_name}} Stock Request ({{req_code}} • {{nation_name}})',
				'lead'         => '{{requester_name}} requested {{quantity}} {{material_label}} ({{language}}) for {{program_name}}. Review stock levels and approve or issue guidance in EEMTS.',
				'callout_body' => 'Please review national stock balances and confirm dispatch or local print authorization.',
				'cta_label'    => 'Review in Governance & Stock',
				'help_line'    => '',
				'placeholders' => '{{req_code}}, {{nation_name}}, {{program_name}}, {{requester_name}}, {{material_label}}, {{language}}, {{quantity}}, {{portal_url}}',
			],
			'restock_guidance' => [
				'label'        => '6. Restock / Book Request Decision & Guidance',
				'category'     => 'Inventory & Logistics',
				'subject'      => 'Material Request Update ({{req_code}} • {{nation_name}}): {{status_label}}',
				'lead'         => '{{manager_name}} reviewed request {{req_code}} ({{quantity}} {{material_label}}) and issued the fulfillment update below.',
				'callout_body' => 'Follow the fulfillment steps below and confirm physical delivery in EEMTS once cartons arrive.',
				'cta_label'    => 'Open Restock Queue in EEMTS',
				'help_line'    => '',
				'placeholders' => '{{req_code}}, {{nation_name}}, {{material_label}}, {{quantity}}, {{status_label}}, {{pathway_label}}, {{manager_name}}, {{portal_url}}',
			],
			'record_deletion' => [
				'label'        => '7. Record Deletion Request & Resolution Notice',
				'category'     => 'Governance & Integrity',
				'subject'      => '[Governance Review] Deletion update for {{record_code}} ({{nation_name}})',
				'lead'         => '{{actor_name}} marked {{record_type}} {{record_code}} ({{host_or_church}}) in {{nation_name}} as {{status_label}}.',
				'callout_body' => 'All deletion requests and approvals are recorded in the permanent EEMTS Governance Audit Log.',
				'cta_label'    => 'Open EEMTS Portal',
				'help_line'    => '',
				'placeholders' => '{{record_type}}, {{record_code}}, {{host_or_church}}, {{nation_name}}, {{actor_name}}, {{status_label}}, {{portal_url}}',
			],
			'milestone_story' => [
				'label'        => '8. Milestone Completed / Graduated + Field Story',
				'category'     => 'Milestones & Stories',
				'subject'      => 'Ministry Milestone: {{record_code}} completed in {{nation_name}}',
				'lead'         => 'Praise God! {{host_or_church}} ({{zone_name}}, {{nation_name}}) completed {{record_code}} and uploaded a verified field story.',
				'callout_body' => '',
				'cta_label'    => 'Read Story in EEMTS',
				'help_line'    => '',
				'placeholders' => '{{record_code}}, {{program_name}}, {{host_or_church}}, {{zone_name}}, {{nation_name}}, {{outcome_summary}}, {{portal_url}}',
			],
			'weekly_digest' => [
				'label'        => '9. Weekly Operational Digest (Overdue & Stories)',
				'category'     => 'Milestones & Stories',
				'subject'      => 'Weekly Ministry Briefing: {{nation_name}} ({{overdue_count}} due graduation · {{missing_stories}} stories needed)',
				'lead'         => 'Hello, {{nd_name}}. Here is this week\'s operational action summary for {{nation_name}}.',
				'callout_body' => '',
				'cta_label'    => 'Open National Dashboard',
				'help_line'    => 'Need support with reporting or story uploads? Contact your Continental Communications Coordinator or System Administrator.',
				'placeholders' => '{{nd_name}}, {{nation_name}}, {{overdue_count}}, {{missing_stories}}, {{ongoing_count}}, {{portal_url}}',
			],
			'system_alert' => [
				'label'        => '10. System Health & Critical Integration Alert',
				'category'     => 'System Reliability',
				'subject'      => '[EEMTS System Alert] {{category}} notice on {{site_host}}',
				'lead'         => 'An operational diagnostic alert was logged by EEMTS and requires administrator review.',
				'callout_body' => '',
				'cta_label'    => 'Inspect System Logs',
				'help_line'    => '',
				'placeholders' => '{{category}}, {{site_host}}, {{timestamp_local}}, {{details}}, {{admin_url}}',
			],
		];
	}

	/**
	 * Resolves a bundled EE logo PNG either as a Base64 data URI (for WP Admin iframe preview)
	 * or a MIME Content-ID (`cid:...`) embedded directly by SmtpMailer (for real email delivery).
	 */
	private static function get_ee_asset_src( string $cid, string $filename, bool $inline_base64 ): string {
		if ( $inline_base64 && defined( 'EEMTS_PLUGIN_DIR' ) ) {
			$fpath = trailingslashit( EEMTS_PLUGIN_DIR ) . 'assets/icons/' . $filename;
			if ( file_exists( $fpath ) && is_readable( $fpath ) ) {
				$bin = (string) file_get_contents( $fpath );
				if ( '' !== $bin ) {
					return 'data:image/png;base64,' . base64_encode( $bin );
				}
			}
		}
		return 'cid:' . $cid;
	}

	/**
	 * Builds the official Evangelism Explosion International (EE) logo HTML
	 * with Light Mode and Dark Mode variants.
	 */
	private static function get_ee_logo_html( bool $emblem_only = false, bool $centered = false, bool $inline_base64 = false ): string {
		$margin_rule = $centered ? 'margin:0 auto;' : 'margin:0;';

		if ( $emblem_only ) {
			$custom_icon = trim( (string) get_option( 'eemts_brand_app_icon', '' ) );
			$src         = '' !== $custom_icon ? $custom_icon : self::get_ee_asset_src( 'ee-brand-badge', 'ee-badge.png', $inline_base64 );
			return '<img src="' . esc_attr( $src ) . '" width="56" height="56" alt="Evangelism Explosion" style="display:block;width:56px;height:56px;border:0;border-radius:14px;' . $margin_rule . '">';
		}

		$custom_color = trim( (string) get_option( 'eemts_brand_logo_color', '' ) );
		$custom_white = trim( (string) get_option( 'eemts_brand_logo_white', '' ) );
		$src_light    = '' !== $custom_color ? $custom_color : self::get_ee_asset_src( 'ee-logo-light', 'ee-logo-light.png', $inline_base64 );
		$src_dark     = '' !== $custom_white ? $custom_white : ( '' !== $custom_color ? $custom_color : self::get_ee_asset_src( 'ee-logo-dark', 'ee-logo-dark.png', $inline_base64 ) );
		return '<img class="eemts-logo-light" src="' . esc_attr( $src_light ) . '" height="40" alt="Evangelism Explosion" style="display:block;max-height:40px;max-width:185px;width:auto;height:40px;border:0;' . $margin_rule . '">'
			. '<img class="eemts-logo-dark" src="' . esc_attr( $src_dark ) . '" height="40" alt="Evangelism Explosion" style="display:none;max-height:0;max-width:185px;width:auto;border:0;overflow:hidden;' . $margin_rule . '">';
	}

	/** Callout text a template would show before any saved custom copy (see last_default_callout()). */
	private static string $last_default_callout = '';

	/**
	 * The default callout of the last email built (runtime text such as coordinator notes, or the
	 * catalog text). WP Admin's live preview uses it to show custom callouts exactly as
	 * resolve_callout() will.
	 */
	public static function last_default_callout(): string {
		return self::$last_default_callout;
	}

	/**
	 * <head> additions for classic Windows Outlook (Word engine): 96 DPI so widths are not
	 * rescaled, and Arial instead of the Times New Roman it falls back to for web fonts.
	 */
	private static function mso_head(): string {
		return '<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>'
			. '<style>body,table,td,div,p,a,h1,span{font-family:Arial,sans-serif !important;}</style><![endif]-->';
	}

	/** Outlook ignores max-width: an Outlook-only fixed-width table holds the card at $width px. */
	private static function mso_width_open( int $width ): string {
		return '<!--[if mso]><table role="presentation" align="center" width="' . $width . '" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->';
	}

	private static function mso_width_close(): string {
		return '<!--[if mso]></td></tr></table><![endif]-->';
	}

	/**
	 * Hidden inbox preview line (the "preheader"). Without it inboxes show the first visible
	 * text, which is the header timestamp. Trailing zero-width spacers keep body text out of
	 * the preview.
	 */
	private static function preheader_html( string $text ): string {
		$text = trim( preg_replace( '/\s+/', ' ', $text ) ?? '' );
		if ( '' === $text ) {
			return '';
		}
		if ( function_exists( 'mb_strlen' ) && mb_strlen( $text ) > 140 ) {
			$text = rtrim( mb_substr( $text, 0, 139 ) ) . '…';
		}
		return '<div class="eemts-mail-preheader" style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">'
			. esc_html( $text ) . str_repeat( '&#847;&zwnj;&nbsp;', 30 ) . '</div>';
	}

	/**
	 * Shared Light/Dark Mode CSS for all EEMTS email templates.
	 */
	private static function get_adaptive_dark_css(): string {
		return '<style>'
			. ':root{color-scheme:light dark;supported-color-schemes:light dark;}'
			. '@media (prefers-color-scheme:dark){'
			. '.eemts-mail-body,.eemts-mail-canvas{background-color:#0b1120 !important;color:#f1f5f9 !important;}'
			. '.eemts-mail-card{background-color:#131c31 !important;border-color:#253452 !important;box-shadow:0 8px 28px rgba(0,0,0,0.35) !important;}'
			. '.eemts-mail-topband{background-color:#18233c !important;border-bottom-color:#253452 !important;}'
			. '.eemts-mail-inset,.eemts-mail-footerband{background-color:#0f172a !important;border-color:#253452 !important;}'
			. '.eemts-mail-heading,.eemts-mail-val,.eemts-mail-strong{color:#f8fafc !important;}'
			. '.eemts-mail-text{color:#cbd5e1 !important;}'
			. '.eemts-mail-muted{color:#94a3b8 !important;}'
			. '.eemts-mail-pill{background-color:#1e2f52 !important;color:#93c5fd !important;border-color:#2d4373 !important;}'
			. '.eemts-mail-digit{background-color:#0f172a !important;border-color:#334155 !important;color:#79b8ff !important;}'
			. '.eemts-mail-callout{background-color:#232018 !important;border-color:#443d26 !important;}'
			. '.eemts-mail-divider{border-top-color:#253452 !important;}'
			. '.eemts-mail-cta,.eemts-mail-cta-cell{background-color:#2563eb !important;border-color:#3b82f6 !important;color:#ffffff !important;}'
			. '.eemts-logo-light{display:none !important;max-height:0 !important;overflow:hidden !important;}'
			. '.eemts-logo-dark{display:block !important;max-height:40px !important;overflow:visible !important;}'
			. '}'
			. '[data-ogsc] .eemts-mail-body,[data-ogsc] .eemts-mail-canvas{background-color:#0b1120 !important;color:#f1f5f9 !important;}'
			. '[data-ogsc] .eemts-mail-card{background-color:#131c31 !important;border-color:#253452 !important;}'
			. '[data-ogsc] .eemts-mail-topband{background-color:#18233c !important;border-bottom-color:#253452 !important;}'
			. '[data-ogsc] .eemts-mail-inset,[data-ogsc] .eemts-mail-footerband{background-color:#0f172a !important;border-color:#253452 !important;}'
			. '[data-ogsc] .eemts-mail-heading,[data-ogsc] .eemts-mail-val,[data-ogsc] .eemts-mail-strong{color:#f8fafc !important;}'
			. '[data-ogsc] .eemts-mail-text{color:#cbd5e1 !important;}'
			. '[data-ogsc] .eemts-mail-muted{color:#94a3b8 !important;}'
			. '[data-ogsc] .eemts-mail-pill{background-color:#1e2f52 !important;color:#93c5fd !important;border-color:#2d4373 !important;}'
			. '[data-ogsc] .eemts-mail-callout{background-color:#232018 !important;border-color:#443d26 !important;}'
			. '[data-ogsc] .eemts-mail-divider{border-top-color:#253452 !important;}'
			. '[data-ogsc] .eemts-mail-cta,[data-ogsc] .eemts-mail-cta-cell{background-color:#2563eb !important;border-color:#3b82f6 !important;color:#ffffff !important;}'
			. '[data-ogsc] .eemts-mail-digit{background-color:#0f172a !important;border-color:#334155 !important;color:#79b8ff !important;}'
			. '[data-ogsc] .eemts-logo-light{display:none !important;max-height:0 !important;overflow:hidden !important;}'
			. '[data-ogsc] .eemts-logo-dark{display:block !important;max-height:40px !important;overflow:visible !important;}'
			. '@media only screen and (max-width:600px){'
			. '.eemts-mail-canvas{padding:18px 10px !important;}'
			. '.eemts-mail-topband{padding:14px 18px !important;}'
			. '.eemts-mail-content{padding:22px 18px 20px !important;}'
			. '.eemts-mail-digit-td{padding-left:4px !important;}'
			. '.eemts-mail-digit{width:36px !important;height:44px !important;line-height:44px !important;font-size:20px !important;}'
			. '}'
			. '@media only screen and (max-width:480px){'
			. '.eemts-mail-row-lbl,.eemts-mail-row-val{display:block !important;width:auto !important;text-align:left !important;}'
			. '.eemts-mail-row-lbl{padding-bottom:0 !important;}'
			. '.eemts-mail-row-val{padding-top:2px !important;border-top:0 !important;}'
			. '.eemts-mail-cta-table{width:100% !important;}'
			. '.eemts-mail-cta{display:block !important;}'
			. '}'
			. '</style>';
	}

	/**
	 * Picks the callout text. A saved custom callout replaces a static default
	 * (and may clear it), but never discards runtime text such as coordinator
	 * notes, guidance, deletion reasons or story quotes: that text is placed at
	 * {{runtime_callout}} when the custom copy has the placeholder, and appended
	 * otherwise. Custom copy left at (or reset to) the catalog default, or left
	 * empty, shows the runtime text unchanged.
	 *
	 * @param array<string, mixed> $custom
	 */
	private static function resolve_callout( string $template_key, array $custom, string $default_callout ): string {
		if ( ! array_key_exists( 'callout_body', $custom ) ) {
			return $default_callout;
		}
		$custom_call  = (string) $custom['callout_body'];
		$catalog      = self::get_template_catalog();
		$catalog_call = (string) ( $catalog[ $template_key ]['callout_body'] ?? '' );
		$is_runtime   = '' !== trim( $default_callout ) && trim( $default_callout ) !== trim( $catalog_call );
		if ( ! $is_runtime ) {
			return str_replace( '{{runtime_callout}}', $default_callout, $custom_call );
		}
		if ( '' === trim( $custom_call ) || trim( $custom_call ) === trim( $catalog_call ) ) {
			return $default_callout;
		}
		if ( false !== strpos( $custom_call, '{{runtime_callout}}' ) ) {
			return str_replace( '{{runtime_callout}}', $default_callout, $custom_call );
		}
		return rtrim( $custom_call ) . "\n\n" . $default_callout;
	}

	/**
	 * Applies admin-configured subject/lead overrides and {{placeholder}} replacements.
	 *
	 * @param array<string, string> $vars
	 * @return array{subject: string, lead: string, callout_body: string, cta_label: string, help_line: string}
	 */
	private static function resolve_template_copy(
		string $template_key,
		string $default_subject,
		string $default_lead,
		array $vars,
		string $default_callout = '',
		string $default_cta = '',
		string $default_help = ''
	): array {
		$saved  = get_option( self::OPTION_CUSTOM_TEMPLATES, [] );
		$custom = ( is_array( $saved ) && isset( $saved[ $template_key ] ) && is_array( $saved[ $template_key ] ) ) ? $saved[ $template_key ] : [];

		self::$last_default_callout = $default_callout;
		$sub  = trim( (string) ( $custom['subject'] ?? '' ) ) !== '' ? (string) $custom['subject'] : $default_subject;
		$lead = trim( (string) ( $custom['lead'] ?? '' ) ) !== '' ? (string) $custom['lead'] : $default_lead;
		$call = self::resolve_callout( $template_key, $custom, $default_callout );
		$cta  = trim( (string) ( $custom['cta_label'] ?? '' ) ) !== '' ? (string) $custom['cta_label'] : $default_cta;
		$help = array_key_exists( 'help_line', $custom ) ? (string) $custom['help_line'] : $default_help;

		foreach ( $vars as $k => $v ) {
			$ph   = '{{' . $k . '}}';
			$val  = (string) $v;
			$sub  = str_replace( $ph, $val, $sub );
			$lead = str_replace( $ph, $val, $lead );
			$call = str_replace( $ph, $val, $call );
			$cta  = str_replace( $ph, $val, $cta );
			$help = str_replace( $ph, $val, $help );
		}

		return [
			'subject'      => $sub,
			'lead'         => $lead,
			'callout_body' => $call,
			'cta_label'    => $cta,
			'help_line'    => $help,
		];
	}

	/**
	 * Shared Master Executive Frame for operational EEMTS emails (Light + Dark Mode native, zero redundancy).
	 *
	 * @param array<int, array{label: string, value: string}> $rows
	 * @return array{subject: string, html: string, text: string}
	 */
	private static function render_layout(
		string $subject,
		string $badge,
		string $heading,
		string $lead_line,
		array $rows = [],
		string $callout_title = '',
		string $callout_body = '',
		string $cta_label = '',
		string $cta_url = '',
		string $help_line = '',
		bool $inline_base64 = false,
		string $nation_hint = '',
		string $recipient_email = ''
	): array {
		$portal_title = (string) get_option( 'eemts_brand_portal_title', 'EE Ministry Tracking System' );
		$org_name     = (string) get_option( 'eemts_brand_org_name', 'Evangelism Explosion International' );
		$year         = self::format_local_timestamp( $nation_hint, $recipient_email, 'Y' );
		$utc_stamp    = self::format_local_timestamp( $nation_hint, $recipient_email, 'd M Y, H:i T' );
		$logo_html    = self::get_ee_logo_html( false, false, $inline_base64 );

		$rows_html = '';
		$rows_txt  = '';
		if ( ! empty( $rows ) ) {
			$tr_parts = [];
			foreach ( $rows as $idx => $r ) {
				$border_top = $idx > 0 ? 'border-top:1px solid #e4e8ec;' : '';
				$tr_parts[] = '<tr>'
					. '<td class="eemts-mail-muted eemts-mail-divider eemts-mail-row-lbl" style="padding:8px 0;font-size:12px;font-weight:600;color:#7b858b;width:38%;vertical-align:top;' . $border_top . '">' . esc_html( $r['label'] ) . '</td>'
					. '<td class="eemts-mail-val eemts-mail-divider eemts-mail-row-val" style="padding:8px 0;font-size:13px;font-weight:600;color:#231f20;text-align:right;vertical-align:top;' . $border_top . '">' . esc_html( $r['value'] ) . '</td>'
					. '</tr>';
				$rows_txt .= $r['label'] . ': ' . $r['value'] . "\n";
			}
			$rows_html = '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eemts-mail-inset" style="margin:0 0 22px;background-color:#f3f5f7;border:1px solid #e4e8ec;border-radius:12px;">'
				. '<tr><td style="padding:14px 20px;">'
				. '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">' . implode( '', $tr_parts ) . '</table>'
				. '</td></tr></table>';
			$rows_txt .= "\n";
		}

		$callout_html = '';
		$callout_txt  = '';
		if ( '' !== trim( $callout_body ) ) {
			$callout_html = '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;">'
				. '<tr><td align="left" class="eemts-mail-callout" style="background-color:#f8f6ee;border:1px solid #e6e1cb;border-radius:12px;padding:15px 18px;">'
				. ( '' !== $callout_title ? '<div class="eemts-mail-muted" style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#7b858b;margin-bottom:5px;">' . esc_html( $callout_title ) . '</div>' : '' )
				. '<div class="eemts-mail-text" style="font-size:13px;line-height:1.6;color:#231f20;white-space:pre-line;">' . esc_html( $callout_body ) . '</div>'
				. '</td></tr></table>';
			$callout_txt = ( '' !== $callout_title ? $callout_title . ":\n" : '' ) . $callout_body . "\n\n";
		}

		$cta_html = '';
		$cta_txt  = '';
		if ( '' !== $cta_label && '' !== $cta_url ) {
			// Outlook drops padding on links: the table cell carries the colour and (mso-padding-alt)
			// the padding there, while other clients pad the link so the whole button is clickable.
			$cta_html = '<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" class="eemts-mail-cta-wrap eemts-mail-cta-table" style="margin:0 auto 18px;">'
				. '<tr><td align="center" bgcolor="#003595" class="eemts-mail-cta-cell" style="background-color:#003595;border-radius:10px;mso-padding-alt:12px 28px;">'
				. '<a class="eemts-mail-cta" href="' . esc_url( $cta_url ) . '" style="display:inline-block;padding:12px 28px;mso-padding-alt:0;background-color:#003595;border:1px solid #00246b;color:#ffffff;text-decoration:none;border-radius:10px;font-family:\'Open Sans\',Arial,sans-serif;font-size:14px;font-weight:600;letter-spacing:-0.005em;">' . esc_html( $cta_label ) . '</a>'
				. '</td></tr></table>';
			$cta_txt = $cta_label . ': ' . $cta_url . "\n\n";
		}

		$help_html = '';
		$help_txt  = '';
		if ( '' !== trim( $help_line ) ) {
			$help_html = '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eemts-mail-divider" style="margin:6px 0 0;border-top:1px solid #e4e8ec;">'
				. '<tr><td align="left" style="padding-top:14px;">'
				. '<div class="eemts-mail-strong" style="font-size:12px;font-weight:700;color:#231f20;margin-bottom:3px;">Need Help?</div>'
				. '<div class="eemts-mail-muted eemts-mail-help" style="font-size:12px;line-height:1.55;color:#7b858b;">' . esc_html( $help_line ) . '</div>'
				. '</td></tr></table>';
			$help_txt = "Need Help?\n" . $help_line . "\n\n";
		}

		$html = '<!DOCTYPE html>'
			. '<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head>'
			. '<meta charset="UTF-8">'
			. '<meta name="viewport" content="width=device-width,initial-scale=1.0">'
			. '<meta name="color-scheme" content="light dark">'
			. '<meta name="supported-color-schemes" content="light dark">'
			. '<title>' . esc_html( $subject ) . '</title>'
			. self::get_adaptive_dark_css()
			. self::mso_head()
			. '</head>'
			. '<body class="eemts-mail-body" style="margin:0;padding:0;background-color:#f3f5f7;font-family:\'Open Sans\',Arial,sans-serif;color:#231f20;-webkit-font-smoothing:antialiased;">'
			. self::preheader_html( $lead_line )
			. '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eemts-mail-canvas" style="background-color:#f3f5f7;width:100%;margin:0;padding:36px 16px;">'
			. '<tr><td align="center">'
			. self::mso_width_open( 540 )
			. '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eemts-mail-card" style="max-width:540px;background-color:#ffffff;border:1px solid #e4e8ec;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(16,24,40,0.04);">'
			// Tinted Top Header Band with EE Logo & Timestamp
			. '<tr><td class="eemts-mail-topband" style="background-color:#ebf0f9;padding:18px 28px;border-bottom:1px solid #dce5f4;">'
			. '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>'
			. '<td align="left" style="vertical-align:middle;">' . $logo_html . '</td>'
			. '<td align="right" class="eemts-mail-muted" style="vertical-align:middle;font-size:11px;font-weight:600;color:#4f87a9;">' . esc_html( $utc_stamp ) . '</td>'
			. '</tr></table>'
			. '</td></tr>'
			// Main Content Body
			. '<tr><td align="left" class="eemts-mail-content" style="padding:32px 32px 26px;">'
			. ( '' !== trim( $badge ) ? '<div class="eemts-mail-muted" style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#4f87a9;">' . esc_html( $badge ) . '</div>' : '' )
			. '<h1 class="eemts-mail-heading" style="margin:0 0 12px;font-size:21px;line-height:1.3;font-weight:700;letter-spacing:-0.015em;color:#231f20;">' . esc_html( $heading ) . '</h1>'
			. '<p class="eemts-mail-text" style="margin:0 0 22px;font-size:14px;line-height:1.65;font-weight:400;color:#4b5563;">' . esc_html( $lead_line ) . '</p>'
			. $rows_html
			. $callout_html
			. $cta_html
			. $help_html
			. '</td></tr>'
			// Clean Footer Band
			. '<tr><td align="center" class="eemts-mail-footerband" style="background-color:#f3f5f7;border-top:1px solid #e4e8ec;padding:18px 24px;">'
			. '<p class="eemts-mail-strong" style="margin:0 0 3px;font-size:12px;font-weight:600;color:#231f20;">' . esc_html( $portal_title ) . '</p>'
			. '<p class="eemts-mail-muted" style="margin:0;font-size:11px;color:#7b858b;">&copy; ' . esc_html( $year ) . ' ' . esc_html( $org_name ) . '. All rights reserved.</p>'
			. '</td></tr>'
			. '</table>'
			. self::mso_width_close()
			. '</td></tr></table>'
			. '</body></html>';

		$text = $badge . "\n"
			. $heading . "\n\n"
			. $lead_line . "\n\n"
			. $rows_txt
			. $callout_txt
			. $cta_txt
			. $help_txt
			. "--\n" . $portal_title . "\n© " . $year . ' ' . $org_name . ". All rights reserved.\n";

		return [
			'subject' => $subject,
			'html'    => self::wrap_html_lines( $html ),
			'text'    => $text,
		];
	}

	/**
	 * 1. 6-Digit Sign-In Verification Code (OTP)
	 * Exact 4-part layout:
	 *   1) EE Logo
	 *   2) "Hello, {first_name}"
	 *   3) Message (intelligently adapted for first-time vs returning users)
	 *   4) 6-Digit Code
	 *   5) Footer
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function build_otp_email(
		string $recipient_name,
		string $otp_code,
		bool $is_first_access = false,
		bool $is_test = false,
		string $scope_name = 'ministry',
		string $client_ip = '',
		string $last_login_at = '',
		bool $inline_base64 = false
	): array {
		$portal_title = (string) get_option( 'eemts_brand_portal_title', 'EE Ministry Tracking System' );
		$org_name     = (string) get_option( 'eemts_brand_org_name', 'Evangelism Explosion International' );
		$year         = gmdate( 'Y' );

		$parts      = preg_split( '/\s+/', trim( $recipient_name ), 2 );
		$first_name = ( $parts[0] ?? '' ) !== '' ? $parts[0] : 'Leader';
		$clean_ip   = trim( $client_ip );
		if ( '' === $clean_ip && ! empty( $_SERVER['REMOTE_ADDR'] ) ) {
			$clean_ip = sanitize_text_field( wp_unslash( (string) $_SERVER['REMOTE_ADDR'] ) );
		}

		$is_first_mode    = (bool) $is_first_access;
		$default_subject  = 'Sign-in verification code - EEMTS';
		$default_first    = 'Enter the single-use 6-digit code below within 10 minutes to access your {{scope_name}} ministry dashboard.';
		$default_returning = 'Welcome back. Enter the single-use 6-digit code below within 10 minutes to access your {{scope_name}} ministry dashboard.';

		$saved  = get_option( self::OPTION_CUSTOM_TEMPLATES, [] );
		$custom = ( is_array( $saved ) && isset( $saved['otp'] ) && is_array( $saved['otp'] ) ) ? $saved['otp'] : [];

		$raw_subject = trim( (string) ( $custom['subject'] ?? '' ) ) !== '' ? (string) $custom['subject'] : $default_subject;
		if ( $is_first_mode ) {
			$raw_lead = trim( (string) ( $custom['first_lead'] ?? '' ) ) !== '' ? (string) $custom['first_lead'] : $default_first;
		} else {
			$raw_lead = trim( (string) ( $custom['lead'] ?? '' ) ) !== '' ? (string) $custom['lead'] : $default_returning;
		}

		$vars = [
			'first_name' => $first_name,
			'scope_name' => $scope_name !== '' ? $scope_name : 'ministry',
			'otp_code'   => $otp_code,
			'client_ip'  => $clean_ip,
		];
		foreach ( $vars as $k => $v ) {
			$raw_subject = str_replace( '{{' . $k . '}}', (string) $v, $raw_subject );
			$raw_lead    = str_replace( '{{' . $k . '}}', (string) $v, $raw_lead );
		}
		$resolved   = [ 'subject' => $raw_subject, 'lead' => $raw_lead ];
		$lead_final = $raw_lead;

		$subject         = $resolved['subject'];
		$greeting_line   = "Hello, {$first_name}";
		$icon_badge_html = self::get_ee_logo_html( true, true, $inline_base64 );

		// Render 6 Individual Rounded Digit Boxes
		$digits    = str_split( preg_replace( '/\s+/', '', $otp_code ) );
		$digit_tds = [];
		foreach ( $digits as $idx => $d_char ) {
			$pad_left    = $idx > 0 ? 'padding-left:7px;' : '';
			$td_cls      = $idx > 0 ? ' class="eemts-mail-digit-td"' : '';
			$digit_tds[] = '<td' . $td_cls . ' style="' . $pad_left . '">'
				. '<div class="eemts-mail-digit" style="width:42px;height:50px;line-height:50px;text-align:center;background-color:#ffffff;border:1.5px solid #d8dee4;border-radius:11px;box-shadow:0 2px 6px rgba(16,24,40,0.05);font-family:\'Open Sans\',Arial,sans-serif;font-size:23px;font-weight:700;color:#003595;">'
				. esc_html( $d_char )
				. '</div>'
				. '</td>';
		}
		$digits_table = '<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;"><tr>'
			. implode( '', $digit_tds )
			. '</tr></table>';

		$html = '<!DOCTYPE html>'
			. '<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head>'
			. '<meta charset="UTF-8">'
			. '<meta name="viewport" content="width=device-width,initial-scale=1.0">'
			. '<meta name="color-scheme" content="light dark">'
			. '<meta name="supported-color-schemes" content="light dark">'
			. '<title>' . esc_html( $subject ) . '</title>'
			. self::get_adaptive_dark_css()
			. self::mso_head()
			. '</head>'
			. '<body class="eemts-mail-body" style="margin:0;padding:0;background-color:#f3f5f7;font-family:\'Open Sans\',Arial,sans-serif;color:#231f20;-webkit-font-smoothing:antialiased;">'
			. self::preheader_html( $lead_final )
			. '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eemts-mail-canvas" style="background-color:#f3f5f7;width:100%;margin:0;padding:40px 16px;">'
			. '<tr><td align="center">'
			. self::mso_width_open( 460 )
			. '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eemts-mail-card" style="max-width:460px;background-color:#ffffff;border:1px solid #e4e8ec;border-radius:18px;box-shadow:0 4px 24px rgba(16,24,40,0.04);">'
			. '<tr><td align="center" class="eemts-mail-content" style="padding:38px 28px 32px;">'
			// 1. EE Logo
			. '<div style="margin:0 0 20px;">' . $icon_badge_html . '</div>'
			// 2. "Hello, name"
			. '<h1 class="eemts-mail-heading" style="margin:0 0 12px;font-size:21px;line-height:1.3;font-weight:700;letter-spacing:-0.015em;color:#231f20;">' . esc_html( $greeting_line ) . '</h1>'
			// 3. Next line/paragraph: the message
			. '<p class="eemts-mail-text" style="margin:0 auto 26px;max-width:365px;font-size:13.5px;line-height:1.6;color:#5a6570;">' . esc_html( $lead_final ) . '</p>'
			// 4. Next line: the code
			. $digits_table
			// 5. Next: the footer
			. '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eemts-mail-divider" style="margin-top:28px;border-top:1px solid #e4e8ec;">'
			. '<tr><td align="center" style="padding-top:16px;">'
			. '<p class="eemts-mail-muted" style="margin:0;font-size:11px;color:#7b858b;">&copy; ' . esc_html( $year ) . ' ' . esc_html( $portal_title ) . ' &middot; ' . esc_html( $org_name ) . '</p>'
			. '</td></tr></table>'
			. '</td></tr></table>'
			. self::mso_width_close()
			. '</td></tr></table>'
			. '</body></html>';

		$plain_text = $greeting_line . "\n\n"
			. $lead_final . "\n\n"
			. $otp_code . "\n\n"
			. "--\n© {$year} {$portal_title} · {$org_name}\n";

		return [
			'subject' => $subject,
			'html'    => self::wrap_html_lines( $html ),
			'text'    => $plain_text,
		];
	}

	/**
	 * 2. Leader Access Granted / Role & Scope Assignment
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function build_welcome_email(
		string $recipient_name,
		string $role_label,
		string $nation_label,
		string $continent_label,
		string $portal_url,
		bool $inline_base64 = false
	): array {
		$parts      = preg_split( '/\s+/', trim( $recipient_name ), 2 );
		$first_name = ( $parts[0] ?? '' ) !== '' ? $parts[0] : 'Leader';

		$default_subject = 'Welcome to EEMTS — Your {{role_name}} access is ready';
		$default_lead    = 'We are grateful to serve together toward every nation equipping every people group and every age group to witness to every person. Your EE Ministry Tracking System (EEMTS) account is now active.';
		$default_callout = 'Click the button below within 72 hours to verify your email, create your personal 4-digit Login PIN, and optionally enable Fingerprint / Face ID or Authenticator App 2FA.';
		$default_cta     = 'Complete First-Time Setup';
		$default_help    = 'Questions about your scope, permissions, or technical access? Contact your Continental Communications Coordinator or System Administrator.';

		$resolved = self::resolve_template_copy(
			'welcome',
			$default_subject,
			$default_lead,
			[
				'first_name'     => $first_name,
				'role_name'      => $role_label,
				'scope_name'     => $nation_label,
				'continent_name' => $continent_label,
				'portal_url'     => $portal_url,
			],
			$default_callout,
			$default_cta,
			$default_help
		);

		return self::render_layout(
			$resolved['subject'],
			'',
			"Hello, {$first_name}",
			$resolved['lead'],
			[
				[ 'label' => 'Assigned Role(s)', 'value' => $role_label ],
				[ 'label' => 'Jurisdiction / Scope', 'value' => $nation_label ],
				[ 'label' => 'Continent', 'value' => $continent_label ],
			],
			'First-Time Security Setup',
			$resolved['callout_body'],
			$resolved['cta_label'],
			$portal_url,
			$resolved['help_line'],
			$inline_base64,
			$nation_label
		);
	}

	/**
	 * 2B. 4-Digit Login PIN Reset Email
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function build_pin_reset_email(
		string $recipient_name,
		string $reset_url,
		bool $by_admin = false,
		bool $inline_base64 = false
	): array {
		$parts      = preg_split( '/\s+/', trim( $recipient_name ), 2 );
		$first_name = ( $parts[0] ?? '' ) !== '' ? $parts[0] : 'Leader';
		$default_subject = 'Reset your EEMTS 4-digit Login PIN';
		$default_lead    = $by_admin
			? 'Your EEMTS System Administrator has issued a secure link for you to set or reset your personal 4-digit Login PIN.'
			: 'We received a request to reset your EEMTS 4-digit Login PIN. Click the button below within 15 minutes to choose a new 4-digit PIN.';
		$default_callout = 'If you did not request a PIN reset, no action is needed and your current 4-digit Login PIN remains unchanged.';
		$default_cta     = 'Reset 4-Digit Login PIN';
		$default_help    = 'Need technical or access assistance? Contact your Continental Communications Coordinator or EEMTS System Administrator.';

		$resolved = self::resolve_template_copy(
			'pin_reset',
			$default_subject,
			$default_lead,
			[
				'first_name' => $first_name,
				'portal_url' => $reset_url,
			],
			$default_callout,
			$default_cta,
			$default_help
		);

		return self::render_layout(
			$resolved['subject'],
			'',
			"Hello, {$first_name}",
			$resolved['lead'],
			[
				[ 'label' => 'Action', 'value' => 'Set New 4-Digit Login PIN' ],
				[ 'label' => 'Link Validity', 'value' => '15 Minutes (Single-Use)' ],
			],
			'Security Notice',
			$resolved['callout_body'],
			$resolved['cta_label'],
			$reset_url,
			$resolved['help_line'],
			$inline_base64
		);
	}

	/**
	 * 3. National Setup Completed (Team Unlock Notification)
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function build_nation_setup_email(
		string $nation_name,
		string $nd_name,
		int $year,
		string $programs_list,
		string $portal_url,
		bool $inline_base64 = false
	): array {
		$resolved = self::resolve_template_copy(
			'nation_setup_complete',
			'{{nation_name}} EEMTS Portal is Live — Start recording ministry activity',
			'National Director {{nd_name}} has completed {{nation_name}}\'s {{year}} program and inventory setup. You can now sign in to record workshops, implementations, and field stories.',
			[
				'nation_name'   => $nation_name,
				'nd_name'       => $nd_name,
				'year'          => (string) $year,
				'programs_list' => $programs_list,
				'portal_url'    => $portal_url,
			],
			'',
			'Open EEMTS Portal',
			'Questions about your scope or technical access? Contact your Continental Communications Coordinator or System Administrator.'
		);

		return self::render_layout(
			$resolved['subject'],
			'',
			"{$nation_name} Is Live for {$year}",
			$resolved['lead'],
			[
				[ 'label' => 'National Director', 'value' => $nd_name ],
				[ 'label' => 'Active Programs', 'value' => $programs_list ?: 'All Configured EE Programs' ],
			],
			$resolved['callout_body'] !== '' ? 'Getting Started' : '',
			$resolved['callout_body'],
			$resolved['cta_label'],
			$portal_url,
			$resolved['help_line'],
			$inline_base64,
			$nation_name
		);
	}

	/**
	 * 4. Annual Strategic Plan & Target Reminder
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function build_strategic_plan_reminder_email(
		string $nd_name,
		string $nation_name,
		int $year,
		string $portal_url,
		bool $inline_base64 = false
	): array {
		$resolved = self::resolve_template_copy(
			'strategic_plan_reminder',
			'Action Needed: Set {{nation_name}}\'s {{year}} EE training targets',
			'Hello, {{nd_name}}. Please enter {{nation_name}}\'s planned {{year}} training events across your offered EE programs to align global prayer and material supply.',
			[
				'nd_name'     => $nd_name,
				'nation_name' => $nation_name,
				'year'        => (string) $year,
				'portal_url'  => $portal_url,
			],
			'',
			"Set {$year} Targets in EEMTS",
			'Need assistance setting targets? Contact your Continental Communications Coordinator or System Administrator.'
		);

		return self::render_layout(
			$resolved['subject'],
			'STRATEGIC PLAN REMINDER',
			"{$nation_name} — {$year} Training Targets",
			$resolved['lead'],
			[
				[ 'label' => 'Planning Year', 'value' => (string) $year ],
				[ 'label' => 'Action Required', 'value' => 'Set planned events per offered program' ],
			],
			$resolved['callout_body'] !== '' ? 'Planning Guidance' : '',
			$resolved['callout_body'],
			$resolved['cta_label'],
			$portal_url,
			$resolved['help_line'],
			$inline_base64,
			$nation_name
		);
	}

	/**
	 * 5. New Material Restock / Local Book Request Submitted
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function build_restock_submitted_email(
		string $req_code,
		string $nation_name,
		string $program_name,
		string $requester_name,
		string $material_label,
		string $language,
		int $quantity,
		string $notes,
		string $portal_url,
		bool $inline_base64 = false
	): array {
		$resolved = self::resolve_template_copy(
			'restock_submitted',
			'[Approval Needed] {{program_name}} Stock Request ({{req_code}} • {{nation_name}})',
			'{{requester_name}} requested {{quantity}} {{material_label}} ({{language}}) for {{program_name}}. Review stock levels and approve or issue guidance in EEMTS.',
			[
				'req_code'       => $req_code,
				'nation_name'    => $nation_name,
				'program_name'   => $program_name,
				'requester_name' => $requester_name,
				'material_label' => $material_label,
				'language'       => $language,
				'quantity'       => number_format( $quantity ),
				'portal_url'     => $portal_url,
			],
			$notes !== '' ? $notes : 'No additional notes provided.',
			'Review in Governance & Stock',
			''
		);

		return self::render_layout(
			$resolved['subject'],
			'',
			"Material Request — {$nation_name}",
			$resolved['lead'],
			[
				[ 'label' => 'Request Code', 'value' => $req_code ],
				[ 'label' => 'Program', 'value' => $program_name ],
				[ 'label' => 'Material & Language', 'value' => "{$material_label} ({$language})" ],
				[ 'label' => 'Quantity', 'value' => number_format( $quantity ) . ' copies' ],
			],
			'Coordinator Notes',
			$resolved['callout_body'],
			$resolved['cta_label'],
			$portal_url,
			$resolved['help_line'],
			$inline_base64,
			$nation_name
		);
	}

	/**
	 * 6. Restock / Book Request Decision & Next-Steps Guidance
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function build_hfk_guidance_email(
		string $nation_name,
		string $req_code,
		string $material_label,
		int $quantity,
		string $status_label,
		string $pathway_label,
		string $next_steps_text,
		string $delivery_window,
		string $tracking_ref,
		string $manager_name,
		string $portal_url,
		bool $inline_base64 = false
	): array {
		$resolved = self::resolve_template_copy(
			'restock_guidance',
			'Material Request Update ({{req_code}} • {{nation_name}}): {{status_label}}',
			'{{manager_name}} reviewed request {{req_code}} ({{quantity}} {{material_label}}) and issued the fulfillment update below.',
			[
				'req_code'       => $req_code,
				'nation_name'    => $nation_name,
				'material_label' => $material_label,
				'quantity'       => number_format( $quantity ),
				'status_label'   => $status_label,
				'pathway_label'  => $pathway_label,
				'manager_name'   => $manager_name,
				'portal_url'     => $portal_url,
			],
			$next_steps_text,
			'Open Restock Queue in EEMTS',
			''
		);

		$rows = [
			[ 'label' => 'Status', 'value' => $status_label ],
			[ 'label' => 'Fulfillment Pathway', 'value' => $pathway_label ],
			[ 'label' => 'Timeline', 'value' => $delivery_window ?: 'See action steps below' ],
		];
		if ( '' !== trim( $tracking_ref ) ) {
			$rows[] = [ 'label' => 'Reference / Waybill', 'value' => $tracking_ref ];
		}

		return self::render_layout(
			$resolved['subject'],
			'LOGISTICS UPDATE',
			"Material Restock Guidance — {$nation_name}",
			$resolved['lead'],
			$rows,
			"Next Steps for {$nation_name}",
			$resolved['callout_body'],
			$resolved['cta_label'],
			$portal_url,
			$resolved['help_line'],
			$inline_base64,
			$nation_name
		);
	}

	/**
	 * 7. Record Deletion Request & Resolution Notice
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function build_record_deletion_email(
		string $record_type,
		string $record_code,
		string $host_or_church,
		string $nation_name,
		string $actor_name,
		string $status_label,
		string $reason_or_note,
		string $portal_url,
		bool $inline_base64 = false
	): array {
		$resolved = self::resolve_template_copy(
			'record_deletion',
			'[Governance Review] Deletion update for {{record_code}} ({{nation_name}})',
			'{{actor_name}} marked {{record_type}} {{record_code}} ({{host_or_church}}) in {{nation_name}} as {{status_label}}.',
			[
				'record_type'    => ucfirst( $record_type ),
				'record_code'    => $record_code,
				'host_or_church' => $host_or_church,
				'nation_name'    => $nation_name,
				'actor_name'     => $actor_name,
				'status_label'   => $status_label,
				'portal_url'     => $portal_url,
			],
			$reason_or_note,
			'Open EEMTS Portal',
			''
		);

		return self::render_layout(
			$resolved['subject'],
			'',
			"Record Deletion {$status_label}",
			$resolved['lead'],
			[
				[ 'label' => 'Record Code', 'value' => $record_code ],
				[ 'label' => 'Host / Church', 'value' => $host_or_church ],
				[ 'label' => 'Nation', 'value' => $nation_name ],
				[ 'label' => 'Status', 'value' => $status_label ],
			],
			$resolved['callout_body'] !== '' ? 'Governance Notes' : '',
			$resolved['callout_body'],
			$resolved['cta_label'],
			$portal_url,
			$resolved['help_line'],
			$inline_base64,
			$nation_name
		);
	}

	/**
	 * 8. Milestone Completed / Graduated + Field Story Captured
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function build_milestone_story_email(
		string $record_code,
		string $program_name,
		string $host_or_church,
		string $zone_name,
		string $nation_name,
		string $outcome_summary,
		string $quote_excerpt,
		string $portal_url,
		bool $inline_base64 = false
	): array {
		$resolved = self::resolve_template_copy(
			'milestone_story',
			'Ministry Milestone: {{record_code}} completed in {{nation_name}}',
			'Praise God! {{host_or_church}} ({{zone_name}}, {{nation_name}}) completed {{record_code}} and uploaded a verified field story.',
			[
				'record_code'     => $record_code,
				'program_name'    => $program_name,
				'host_or_church'  => $host_or_church,
				'zone_name'       => $zone_name ?: 'National Scope',
				'nation_name'     => $nation_name,
				'outcome_summary' => $outcome_summary,
				'portal_url'      => $portal_url,
			],
			$quote_excerpt,
			'Read Story in EEMTS',
			''
		);

		return self::render_layout(
			$resolved['subject'],
			'MINISTRY MILESTONE',
			"{$program_name} Completed — {$host_or_church}",
			$resolved['lead'],
			[
				[ 'label' => 'Record Code', 'value' => $record_code ],
				[ 'label' => 'Nation', 'value' => $nation_name ],
				[ 'label' => 'Outcome', 'value' => $outcome_summary ],
			],
			$resolved['callout_body'] !== '' ? 'Field Story' : '',
			$resolved['callout_body'],
			$resolved['cta_label'],
			$portal_url,
			$resolved['help_line'],
			$inline_base64,
			$nation_name
		);
	}

	/**
	 * 9. Weekly Operational Digest (Overdue Graduations & Missing Stories)
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function build_weekly_digest_email(
		string $nd_name,
		string $nation_name,
		int $overdue_count,
		int $missing_stories,
		int $ongoing_count,
		string $portal_url,
		bool $inline_base64 = false
	): array {
		$resolved = self::resolve_template_copy(
			'weekly_digest',
			'Weekly Ministry Briefing: {{nation_name}} ({{overdue_count}} due graduation · {{missing_stories}} stories needed)',
			'Hello, {{nd_name}}. Here is this week\'s operational action summary for {{nation_name}}.',
			[
				'nd_name'         => $nd_name,
				'nation_name'     => $nation_name,
				'overdue_count'   => (string) $overdue_count,
				'missing_stories' => (string) $missing_stories,
				'ongoing_count'   => (string) $ongoing_count,
				'portal_url'      => $portal_url,
			],
			'',
			'Open National Dashboard',
			'Need support with reporting or story uploads? Contact your Continental Communications Coordinator or System Administrator.'
		);

		return self::render_layout(
			$resolved['subject'],
			'',
			"{$nation_name} Weekly Briefing",
			$resolved['lead'],
			[
				[ 'label' => 'Classes Due Graduation', 'value' => (string) $overdue_count ],
				[ 'label' => 'Events Missing Stories', 'value' => (string) $missing_stories ],
				[ 'label' => 'Active Ongoing Classes', 'value' => (string) $ongoing_count ],
			],
			$resolved['callout_body'] !== '' ? 'Action Summary' : '',
			$resolved['callout_body'],
			$resolved['cta_label'],
			$portal_url,
			$resolved['help_line'],
			$inline_base64,
			$nation_name
		);
	}

	/**
	 * 10. System Health & Critical Integration Alert
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function build_system_alert_email(
		string $category,
		string $details,
		string $user_email = '',
		string $admin_url = '',
		bool $inline_base64 = false
	): array {
		$site_host  = wp_parse_url( home_url(), PHP_URL_HOST ) ?: 'Portal';
		$local_now  = self::format_local_timestamp( '', $user_email, 'd M Y, H:i:s T' );
		$target     = $admin_url !== '' ? $admin_url : admin_url( 'admin.php?page=eemts-dashboard&tab=logs' );

		$resolved = self::resolve_template_copy(
			'system_alert',
			'[EEMTS System Alert] {{category}} notice on {{site_host}}',
			'An operational diagnostic alert was logged by EEMTS and requires administrator review.',
			[
				'category'        => strtoupper( $category ),
				'site_host'       => $site_host,
				'timestamp_local' => $local_now,
				'details'         => $details,
				'admin_url'       => $target,
			],
			$details,
			'Inspect System Logs',
			''
		);

		$rows = [
			[ 'label' => 'Local Time', 'value' => $local_now ],
		];
		if ( '' !== trim( $user_email ) ) {
			$rows[] = [ 'label' => 'Triggered By', 'value' => $user_email ];
		}

		return self::render_layout(
			$resolved['subject'],
			'SYSTEM DIAGNOSTIC',
			strtoupper( $category ) . ' Alert — ' . $site_host,
			$resolved['lead'],
			$rows,
			'Diagnostic Details',
			$resolved['callout_body'],
			$resolved['cta_label'],
			$target,
			$resolved['help_line'],
			$inline_base64,
			'',
			$user_email
		);
	}

	/**
	 * Renders a realistic sample preview for any of the 10 templates in WP Admin Template Studio
	 * using Base64 embedded EE logos so the iframe renders 100% locally.
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function render_sample( string $template_key, string $recipient_name = 'Paul Okello', bool $first_time_otp = false, bool $inline_base64 = true ): array {
		$portal_url = class_exists( '\EEMTS\Pwa\PwaHandler' ) ? \EEMTS\Pwa\PwaHandler::get_portal_url() : home_url( '/eemts-portal/' );
		$yr         = (int) self::format_local_timestamp( 'Uganda', '', 'Y' );
		switch ( $template_key ) {
			case 'pin_reset':
				return self::build_pin_reset_email( $recipient_name, $portal_url, false, $inline_base64 );
			case 'nation_setup_complete':
				return self::build_nation_setup_email( 'Uganda', $recipient_name, $yr, 'Hope for Kids, Classic EE, XEE®', $portal_url, $inline_base64 );
			case 'strategic_plan_reminder':
				return self::build_strategic_plan_reminder_email( $recipient_name, 'Uganda', $yr + 1, $portal_url, $inline_base64 );
			case 'restock_submitted':
				return self::build_restock_submitted_email( 'HFK-84A2C1', 'Uganda', 'Hope for Kids', 'Sarah Namukasa', 'Activity Book (AB)', 'English (US)', 500, 'Preparing for Term 1 school outreach across Kampala.', $portal_url, $inline_base64 );
			case 'restock_guidance':
				return self::build_hfk_guidance_email( 'Uganda', 'HFK-84A2C1', 'Activity Book (AB)', 500, 'In Production', 'Continental Hub Shipment', '1. Shipment dispatched from Africa HFK Hub.\n2. Confirm receipt in EEMTS upon arrival to credit national stock.', '10–14 business days', 'DHL-9928410', 'Continental HFK Manager', $portal_url, $inline_base64 );
			case 'record_deletion':
				return self::build_record_deletion_email( 'implementation', 'IMP-UGA-104', 'Grace Community Church', 'Uganda', $recipient_name, 'Approved', 'Duplicate entry consolidated into IMP-UGA-102.', $portal_url, $inline_base64 );
			case 'milestone_story':
				return self::build_milestone_story_email( 'IMP-UGA-102', 'Hope for Kids', 'Grace Community Church', 'Kampala', 'Uganda', '48 Children Graduated (Semester 1)', 'Three children shared the Gospel with their parents the same week they graduated!', $portal_url, $inline_base64 );
			case 'weekly_digest':
				return self::build_weekly_digest_email( $recipient_name, 'Uganda', 2, 1, 14, $portal_url, $inline_base64 );
			case 'system_alert':
				return self::build_system_alert_email( 'mail', 'Sample diagnostic preview for SMTP & System Health alerts.', 'admin@eeworks.org', '', $inline_base64 );
			case 'welcome':
			default:
				return self::build_welcome_email( $recipient_name, 'National Director', 'Uganda', 'Africa', $portal_url, $inline_base64 );
		}
	}

	/**
	 * Inserts clean CRLF line breaks after HTML block tags so every line stays
	 * well under RFC 5322's 998-character limit (preventing Gmail SMTP 'Data not accepted.').
	 */
	private static function wrap_html_lines( string $html ): string {
		$formatted = preg_replace( '~(</(?:tr|table|div|p|h1|head|style|body|html)>|<br\b[^>]*>)~i', "$1\r\n", $html );
		return is_string( $formatted ) ? $formatted : $html;
	}
}
