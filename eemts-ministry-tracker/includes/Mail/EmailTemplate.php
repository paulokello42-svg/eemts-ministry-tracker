<?php
namespace EEMTS\Mail;

use EEMTS\Geography\WorldNations;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class EmailTemplate {

	public const OPTION_CUSTOM_TEMPLATES = 'eemts_mail_templates';

	/**
	 * Mail apps rarely load web fonts: Open Sans where installed, then each platform's own UI
	 * font (San Francisco, Segoe UI, Roboto), then Helvetica/Arial. Same order as the portal.
	 */
	private const FONT = "'Open Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

	/** Brand tokens (BRAND_TOKENS.md): text, secondary text (5.69:1 on white), border, surfaces, EEI Blue. */
	private const C_TEXT   = '#231f20';
	private const C_MUTED  = '#5f686d';
	private const C_BORDER = '#e4e8ec';
	private const C_CANVAS = '#ebf0f9';
	private const C_BAND   = '#f3f5f7';
	private const C_BLUE   = '#003595';

	/** Card width in px (Outlook holds it with a fixed-width table). */
	private const WIDTH = 560;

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
	 * Copy rules: subject and heading say what the email is about; the lead says what to do;
	 * plain words, sentence case, no bracket prefixes.
	 *
	 * @return array<string, array<string, string>>
	 */
	public static function get_template_catalog(): array {
		return [
			'welcome' => [
				'label'        => '1. Leader Access Granted & First-Time Setup Link',
				'category'     => 'Identity & Access',
				'subject'      => 'Set up your EEMTS account',
				'lead'         => 'Hi {{first_name}}, you now have {{role_name}} access to the EE Ministry Tracking System for {{scope_name}}. Set your 4-digit PIN to sign in. This link works for 72 hours.',
				'callout_body' => 'You can also turn on fingerprint or Face ID sign-in, or an authenticator app, for extra security.',
				'cta_label'    => 'Set up your account',
				'help_line'    => 'Questions about your access? Contact your Continental Communications Coordinator or EEMTS administrator.',
				'placeholders' => '{{first_name}}, {{role_name}}, {{scope_name}}, {{continent_name}}, {{portal_url}}',
			],
			'pin_reset' => [
				'label'        => '2. 4-Digit Login PIN Reset Link',
				'category'     => 'Identity & Access',
				'subject'      => 'Reset your EEMTS PIN',
				'lead'         => 'Hi {{first_name}}, we received a request to reset the PIN for your EEMTS account. This link works for 15 minutes and can be used once.',
				'callout_body' => 'You can ignore this email. Your current PIN will keep working.',
				'cta_label'    => 'Reset your PIN',
				'help_line'    => 'Need help? Contact your EEMTS administrator.',
				'placeholders' => '{{first_name}}, {{portal_url}}',
			],
			'nation_setup_complete' => [
				'label'        => '3. National Setup Completed (Team Unlock)',
				'category'     => 'Setup & Strategic Planning',
				'subject'      => '{{nation_name}} is live in EEMTS',
				'lead'         => '{{nd_name}}, National Director for {{nation_name}}, has finished setting up programs and book stock for {{year}}. You can now sign in to record workshops, implementations and stories.',
				'callout_body' => '',
				'cta_label'    => 'Open EEMTS',
				'help_line'    => 'Questions about your access? Contact your Continental Communications Coordinator or EEMTS administrator.',
				'placeholders' => '{{nation_name}}, {{nd_name}}, {{year}}, {{programs_list}}, {{portal_url}}',
			],
			'strategic_plan_reminder' => [
				'label'        => '4. Annual Strategic Plan & Target Reminder',
				'category'     => 'Setup & Strategic Planning',
				'subject'      => 'Set {{nation_name}}\'s {{year}} training targets',
				'lead'         => 'Hi {{first_name}}, please enter the training events {{nation_name}} plans to hold in {{year}} for each EE program you offer. Your targets help EE plan prayer support and book supply.',
				'callout_body' => '',
				'cta_label'    => 'Set {{year}} targets',
				'help_line'    => 'Need help setting targets? Contact your Continental Communications Coordinator.',
				'placeholders' => '{{first_name}}, {{nd_name}}, {{nation_name}}, {{year}}, {{portal_url}}',
			],
			'restock_submitted' => [
				'label'        => '5. New Material Restock / Local Book Request',
				'category'     => 'Inventory & Logistics',
				'subject'      => 'Review a {{program_name}} book request from {{nation_name}}',
				'lead'         => '{{requester_name}} asked for {{copies}} of the {{material_label}} in {{language}} for {{program_name}}. Check your stock, then approve the request or send guidance.',
				'callout_body' => '',
				'cta_label'    => 'Review request',
				'help_line'    => '',
				'placeholders' => '{{req_code}}, {{nation_name}}, {{program_name}}, {{requester_name}}, {{material_label}}, {{language}}, {{copies}}, {{quantity}}, {{portal_url}}',
			],
			'restock_guidance' => [
				'label'        => '6. Restock / Book Request Decision & Guidance',
				'category'     => 'Inventory & Logistics',
				'subject'      => 'Book request {{req_code}}: {{status_label}}',
				'lead'         => '{{manager_name}} reviewed request {{req_code}} for {{copies}} of the {{material_label}} and sent the update below.',
				'callout_body' => 'Follow the steps below, then confirm delivery in EEMTS when the books arrive.',
				'cta_label'    => 'Open book requests',
				'help_line'    => '',
				'placeholders' => '{{req_code}}, {{nation_name}}, {{material_label}}, {{copies}}, {{quantity}}, {{status_label}}, {{pathway_label}}, {{manager_name}}, {{portal_url}}',
			],
			'record_deletion' => [
				'label'        => '7. Record Deletion Request & Resolution Notice',
				'category'     => 'Governance & Integrity',
				'subject'      => 'Deletion {{status_label}}: {{record_type}} at {{host_or_church}}',
				'lead'         => '{{actor_name}} {{status_label}} the deletion of {{record_type}} {{record_code}} at {{host_or_church}}, {{nation_name}}.',
				'callout_body' => 'Every deletion request and approval is kept in the EEMTS audit log.',
				'cta_label'    => 'Open EEMTS',
				'help_line'    => '',
				'placeholders' => '{{record_type}}, {{record_code}}, {{host_or_church}}, {{nation_name}}, {{actor_name}}, {{status_label}}, {{portal_url}}',
			],
			'milestone_story' => [
				'label'        => '8. Milestone Completed / Graduated + Field Story',
				'category'     => 'Milestones & Stories',
				'subject'      => '{{host_or_church}} completed {{program_name}}',
				'lead'         => 'Praise God! {{host_or_church}} in {{zone_name}}, {{nation_name}}, has completed {{program_name}}.',
				'callout_body' => '',
				'cta_label'    => 'Read the story',
				'help_line'    => '',
				'placeholders' => '{{record_code}}, {{program_name}}, {{host_or_church}}, {{zone_name}}, {{nation_name}}, {{outcome_summary}}, {{portal_url}}',
			],
			'weekly_digest' => [
				'label'        => '9. Weekly Operational Digest (Overdue & Stories)',
				'category'     => 'Milestones & Stories',
				'subject'      => '{{nation_name}} this week: {{overdue_text}}, {{stories_text}}',
				'lead'         => 'Hi {{first_name}}, here is what needs your attention in {{nation_name}} this week.',
				'callout_body' => '',
				'cta_label'    => 'Open dashboard',
				'help_line'    => 'Need help with reports or stories? Contact your Continental Communications Coordinator.',
				'placeholders' => '{{first_name}}, {{nd_name}}, {{nation_name}}, {{overdue_text}}, {{stories_text}}, {{overdue_count}}, {{missing_stories}}, {{ongoing_count}}, {{portal_url}}',
			],
			'system_alert' => [
				'label'        => '10. System Health & Critical Integration Alert',
				'category'     => 'System Reliability',
				'subject'      => 'EEMTS alert: {{category}} on {{site_host}}',
				'lead'         => 'EEMTS logged a problem on {{site_host}} that needs an administrator to look at it.',
				'callout_body' => '',
				'cta_label'    => 'View system logs',
				'help_line'    => '',
				'placeholders' => '{{category}}, {{site_host}}, {{timestamp_local}}, {{details}}, {{admin_url}}',
			],
			'story_comment' => [
				'label'        => '11. Story Review Comment',
				'category'     => 'Milestones & Stories',
				'subject'      => '{{commenter_name}} commented on “{{story_title}}”',
				'lead'         => '{{commenter_name}} left a comment on “{{story_title}}” from {{host_or_church}}, {{nation_name}}.',
				'callout_body' => '',
				'cta_label'    => 'Open the story',
				'help_line'    => '',
				'placeholders' => '{{commenter_name}}, {{story_title}}, {{host_or_church}}, {{nation_name}}, {{story_url}}',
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
	 * The EE logo with Light Mode and Dark Mode variants.
	 */
	private static function get_ee_logo_html( bool $inline_base64 = false ): string {
		$custom_color = trim( (string) get_option( 'eemts_brand_logo_color', '' ) );
		$custom_white = trim( (string) get_option( 'eemts_brand_logo_white', '' ) );
		$src_light    = '' !== $custom_color ? $custom_color : self::get_ee_asset_src( 'ee-logo-light', 'ee-logo-light.png', $inline_base64 );
		$src_dark     = '' !== $custom_white ? $custom_white : ( '' !== $custom_color ? $custom_color : self::get_ee_asset_src( 'ee-logo-dark', 'ee-logo-dark.png', $inline_base64 ) );
		return '<img class="eemts-logo-light" src="' . esc_attr( $src_light ) . '" height="36" alt="Evangelism Explosion" style="display:block;max-height:36px;max-width:180px;width:auto;height:36px;border:0;margin:0;">'
			. '<img class="eemts-logo-dark" src="' . esc_attr( $src_dark ) . '" height="36" alt="Evangelism Explosion" style="display:none;max-height:0;max-width:180px;width:auto;border:0;overflow:hidden;margin:0;">';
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
	 * text, which is the logo's alt text. Trailing zero-width spacers keep body text out of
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
	 * Shared Light/Dark Mode and phone CSS for all EEMTS email templates. Dark values are the
	 * portal's dark theme tokens (BRAND_TOKENS.md); the button stays EEI Blue.
	 */
	private static function get_adaptive_dark_css(): string {
		$dark = [
			'.eemts-mail-body,.eemts-mail-canvas{background-color:#0b1120 !important;color:#f1f5f9 !important;}',
			'.eemts-mail-card{background-color:#131c31 !important;border-color:#253452 !important;}',
			'.eemts-mail-footerband{background-color:#0f172a !important;border-color:#253452 !important;}',
			'.eemts-mail-heading,.eemts-mail-text,.eemts-mail-val,.eemts-mail-strong{color:#f1f5f9 !important;}',
			'.eemts-mail-muted{color:#94a3b8 !important;}',
			'.eemts-mail-callout{background-color:#0f172a !important;border-color:#253452 !important;}',
			'.eemts-mail-divider,.eemts-mail-details{border-color:#253452 !important;}',
			'.eemts-mail-cta,.eemts-mail-cta-cell{background-color:#003595 !important;border-color:#5896ff !important;color:#ffffff !important;}',
			'.eemts-mail-link{color:#5896ff !important;}',
			'.eemts-logo-light{display:none !important;max-height:0 !important;overflow:hidden !important;}',
			'.eemts-logo-dark{display:block !important;max-height:36px !important;overflow:visible !important;}',
		];
		$ogsc = array_map(
			static function ( string $rule ): string {
				[ $sel, $body ] = explode( '{', $rule, 2 );
				$scoped = implode( ',', array_map( static fn( $s ) => '[data-ogsc] ' . trim( $s ), explode( ',', $sel ) ) );
				return $scoped . '{' . $body;
			},
			$dark
		);
		return '<style>'
			. ':root{color-scheme:light dark;supported-color-schemes:light dark;}'
			. '@media (prefers-color-scheme:dark){' . implode( '', $dark ) . '}'
			. implode( '', $ogsc )
			. '@media only screen and (max-width:600px){'
			. '.eemts-mail-canvas{padding:16px 8px !important;}'
			. '.eemts-mail-head{padding:28px 24px 0 !important;}'
			. '.eemts-mail-content{padding:24px 24px 28px !important;}'
			. '.eemts-mail-footerband{padding:20px 24px !important;}'
			. '.eemts-mail-heading{font-size:22px !important;}'
			. '}'
			. '@media only screen and (max-width:480px){'
			. '.eemts-mail-row-lbl,.eemts-mail-row-val{display:block !important;width:auto !important;text-align:left !important;}'
			. '.eemts-mail-row-lbl{padding-bottom:0 !important;border-bottom:0 !important;}'
			. '.eemts-mail-row-val{padding-top:2px !important;}'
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

	/** First word of a name, or "there" ("Hi there,") when the name is empty. */
	private static function first_name( string $full_name ): string {
		$parts = preg_split( '/\s+/', trim( $full_name ), 2 );
		$first = is_array( $parts ) ? (string) ( $parts[0] ?? '' ) : '';
		return '' !== $first ? $first : 'there';
	}

	/** "1 story", "2 stories". */
	private static function count_label( int $n, string $one, string $many ): string {
		return number_format( $n ) . ' ' . ( 1 === $n ? $one : $many );
	}

	/**
	 * Shared layout for every EEMTS email: logo, heading, lead, optional details list, optional
	 * note box, one button (with a copy-the-link fallback for sign-in links), a help line and a
	 * footer that says why the reader got the email.
	 *
	 * @param array{
	 *   subject: string, heading: string, lead: string,
	 *   rows?: array<int, array{label: string, value: string}>,
	 *   callout_title?: string, callout_body?: string,
	 *   cta_label?: string, cta_url?: string, link_fallback?: bool,
	 *   help?: string, reason?: string, inline_base64?: bool,
	 *   nation_hint?: string, recipient_email?: string
	 * } $m
	 * @return array{subject: string, html: string, text: string}
	 */
	private static function render_layout( array $m ): array {
		$subject       = (string) $m['subject'];
		$heading       = (string) $m['heading'];
		$lead          = (string) $m['lead'];
		$rows          = array_values( array_filter( (array) ( $m['rows'] ?? [] ), static fn( $r ) => '' !== trim( (string) ( $r['value'] ?? '' ) ) ) );
		$callout_title = (string) ( $m['callout_title'] ?? '' );
		$callout_body  = (string) ( $m['callout_body'] ?? '' );
		$cta_label     = (string) ( $m['cta_label'] ?? '' );
		$cta_url       = (string) ( $m['cta_url'] ?? '' );
		$help          = (string) ( $m['help'] ?? '' );
		$reason        = (string) ( $m['reason'] ?? '' );
		$nation_hint   = (string) ( $m['nation_hint'] ?? '' );
		$recip_email   = (string) ( $m['recipient_email'] ?? '' );

		$portal_title = (string) get_option( 'eemts_brand_portal_title', 'EE Ministry Tracking System' );
		$org_name     = (string) get_option( 'eemts_brand_org_name', 'Evangelism Explosion International' );
		$year         = self::format_local_timestamp( $nation_hint, $recip_email, 'Y' );
		$logo_html    = self::get_ee_logo_html( ! empty( $m['inline_base64'] ) );
		$font         = self::FONT;

		$rows_html = '';
		$rows_txt  = '';
		if ( ! empty( $rows ) ) {
			$tr_parts = [];
			foreach ( $rows as $r ) {
				$cell       = 'padding:12px 0;font-size:14px;line-height:1.5;vertical-align:top;border-bottom:1px solid ' . self::C_BORDER . ';';
				$tr_parts[] = '<tr>'
					. '<td class="eemts-mail-muted eemts-mail-divider eemts-mail-row-lbl" style="' . $cell . 'padding-right:16px;width:40%;color:' . self::C_MUTED . ';">' . esc_html( $r['label'] ) . '</td>'
					. '<td class="eemts-mail-val eemts-mail-divider eemts-mail-row-val" style="' . $cell . 'text-align:right;color:' . self::C_TEXT . ';">' . esc_html( $r['value'] ) . '</td>'
					. '</tr>';
				$rows_txt .= $r['label'] . ': ' . $r['value'] . "\n";
			}
			$rows_html = '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eemts-mail-details" style="margin:0 0 24px;border-top:1px solid ' . self::C_BORDER . ';">'
				. implode( '', $tr_parts )
				. '</table>';
			$rows_txt .= "\n";
		}

		$callout_html = '';
		$callout_txt  = '';
		if ( '' !== trim( $callout_body ) ) {
			$callout_html = '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px;">'
				. '<tr><td align="left" class="eemts-mail-callout" style="background-color:#ffffff;border:1px solid ' . self::C_BORDER . ';border-radius:12px;padding:16px 20px;">'
				. ( '' !== $callout_title ? '<p class="eemts-mail-strong eemts-mail-callout-title" style="margin:0 0 4px;font-size:16px;line-height:1.4;font-weight:600;color:' . self::C_TEXT . ';">' . esc_html( $callout_title ) . '</p>' : '' )
				. '<div class="eemts-mail-text" style="font-size:14px;line-height:1.6;color:' . self::C_TEXT . ';white-space:pre-line;">' . esc_html( $callout_body ) . '</div>'
				. '</td></tr></table>';
			$callout_txt = ( '' !== $callout_title ? $callout_title . ":\n" : '' ) . $callout_body . "\n\n";
		}

		$cta_html = '';
		$cta_txt  = '';
		if ( '' !== $cta_label && '' !== $cta_url ) {
			// Outlook drops padding on links: the table cell carries the colour and (mso-padding-alt)
			// the padding there, while other clients pad the link so the whole button is clickable.
			$cta_html = '<table role="presentation" cellspacing="0" cellpadding="0" border="0" class="eemts-mail-cta-wrap eemts-mail-cta-table" style="margin:0 0 24px;">'
				. '<tr><td align="center" bgcolor="' . self::C_BLUE . '" class="eemts-mail-cta-cell" style="background-color:' . self::C_BLUE . ';border-radius:12px;mso-padding-alt:14px 28px;">'
				. '<a class="eemts-mail-cta" href="' . esc_url( $cta_url ) . '" style="display:inline-block;padding:14px 28px;mso-padding-alt:0;background-color:' . self::C_BLUE . ';border:1px solid ' . self::C_BLUE . ';color:#ffffff;text-decoration:none;text-align:center;border-radius:12px;font-family:' . $font . ';font-size:16px;line-height:1.2;font-weight:600;">' . esc_html( $cta_label ) . '</a>'
				. '</td></tr></table>';
			if ( ! empty( $m['link_fallback'] ) ) {
				$cta_html .= '<p class="eemts-mail-muted eemts-mail-fallback" style="margin:0 0 24px;font-size:13px;line-height:1.6;color:' . self::C_MUTED . ';">If the button doesn\'t work, copy this link into your browser:<br>'
					. '<a class="eemts-mail-link" href="' . esc_url( $cta_url ) . '" style="color:' . self::C_BLUE . ';text-decoration:underline;word-break:break-all;">' . esc_html( $cta_url ) . '</a></p>';
			}
			$cta_txt = $cta_label . ': ' . $cta_url . "\n\n";
		}

		$help_html = '';
		$help_txt  = '';
		if ( '' !== trim( $help ) ) {
			$help_html = '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0;">'
				. '<tr><td align="left">'
				. '<p class="eemts-mail-muted eemts-mail-help" style="margin:0;font-size:14px;line-height:1.6;color:' . self::C_MUTED . ';">' . esc_html( $help ) . '</p>'
				. '</td></tr></table>';
			$help_txt = $help . "\n\n";
		}

		$foot_p = 'margin:0;font-size:12px;line-height:1.6;color:' . self::C_MUTED . ';';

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
			. '<body class="eemts-mail-body" style="margin:0;padding:0;background-color:' . self::C_CANVAS . ';font-family:' . $font . ';color:' . self::C_TEXT . ';-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%;">'
			. self::preheader_html( $lead )
			. '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eemts-mail-canvas" style="background-color:' . self::C_CANVAS . ';width:100%;margin:0;padding:40px 16px;">'
			. '<tr><td align="center">'
			. self::mso_width_open( self::WIDTH )
			. '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="eemts-mail-card" style="max-width:' . self::WIDTH . 'px;background-color:#ffffff;border:1px solid ' . self::C_BORDER . ';border-radius:16px;overflow:hidden;font-family:' . $font . ';">'
			. '<tr><td align="left" class="eemts-mail-head" style="padding:36px 40px 0;">' . $logo_html . '</td></tr>'
			. '<tr><td align="left" class="eemts-mail-content" style="padding:28px 40px 32px;">'
			. '<h1 class="eemts-mail-heading" style="margin:0 0 16px;font-family:' . $font . ';font-size:24px;line-height:1.3;font-weight:600;letter-spacing:-0.01em;color:' . self::C_TEXT . ';">' . esc_html( $heading ) . '</h1>'
			. '<p class="eemts-mail-text" style="margin:0 0 24px;font-size:16px;line-height:1.6;color:' . self::C_TEXT . ';white-space:pre-line;">' . esc_html( $lead ) . '</p>'
			. $rows_html
			. $callout_html
			. $cta_html
			. $help_html
			. '</td></tr>'
			. '<tr><td align="left" class="eemts-mail-footerband" style="background-color:' . self::C_BAND . ';border-top:1px solid ' . self::C_BORDER . ';padding:24px 40px;">'
			. ( '' !== $reason ? '<p class="eemts-mail-muted" style="' . $foot_p . 'margin-bottom:12px;">' . esc_html( $reason ) . '</p>' : '' )
			. '<p class="eemts-mail-strong" style="margin:0;font-size:12px;line-height:1.6;font-weight:600;color:' . self::C_TEXT . ';">' . esc_html( $portal_title ) . '</p>'
			. '<p class="eemts-mail-muted" style="' . $foot_p . '">&copy; ' . esc_html( $year ) . ' ' . esc_html( $org_name ) . '</p>'
			. '</td></tr>'
			. '</table>'
			. self::mso_width_close()
			. '</td></tr></table>'
			. '</body></html>';

		$text = $heading . "\n\n"
			. $lead . "\n\n"
			. $rows_txt
			. $callout_txt
			. $cta_txt
			. $help_txt
			. "--\n"
			. ( '' !== $reason ? $reason . "\n" : '' )
			. $portal_title . "\n© " . $year . ' ' . $org_name . "\n";

		return [
			'subject' => $subject,
			'html'    => self::wrap_html_lines( $html ),
			'text'    => $text,
		];
	}

	/**
	 * 1. Leader Access Granted / First-Time Setup Link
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
		$cat      = self::get_template_catalog()['welcome'];
		$resolved = self::resolve_template_copy(
			'welcome',
			$cat['subject'],
			$cat['lead'],
			[
				'first_name'     => self::first_name( $recipient_name ),
				'role_name'      => $role_label,
				'scope_name'     => $nation_label,
				'continent_name' => $continent_label,
				'portal_url'     => $portal_url,
			],
			$cat['callout_body'],
			$cat['cta_label'],
			$cat['help_line']
		);

		return self::render_layout(
			[
				'subject'       => $resolved['subject'],
				'heading'       => 'Set up your EEMTS account',
				'lead'          => $resolved['lead'],
				'rows'          => [
					[ 'label' => 'Role', 'value' => $role_label ],
					[ 'label' => 'Area', 'value' => $nation_label ],
					[ 'label' => 'Continent', 'value' => $continent_label ],
				],
				'callout_title' => 'After you set your PIN',
				'callout_body'  => $resolved['callout_body'],
				'cta_label'     => $resolved['cta_label'],
				'cta_url'       => $portal_url,
				'link_fallback' => true,
				'help'          => $resolved['help_line'],
				'reason'        => 'You\'re receiving this because an EEMTS administrator gave you access. If you weren\'t expecting it, you can ignore this email.',
				'inline_base64' => $inline_base64,
				'nation_hint'   => $nation_label,
			]
		);
	}

	/**
	 * 2. 4-Digit Login PIN Reset Email
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function build_pin_reset_email(
		string $recipient_name,
		string $reset_url,
		bool $by_admin = false,
		bool $inline_base64 = false
	): array {
		$cat      = self::get_template_catalog()['pin_reset'];
		$lead     = $by_admin
			? 'Hi {{first_name}}, your EEMTS administrator sent you a link to set a new PIN. This link works for 15 minutes and can be used once.'
			: $cat['lead'];
		$resolved = self::resolve_template_copy(
			'pin_reset',
			$cat['subject'],
			$lead,
			[
				'first_name' => self::first_name( $recipient_name ),
				'portal_url' => $reset_url,
			],
			$cat['callout_body'],
			$cat['cta_label'],
			$cat['help_line']
		);

		return self::render_layout(
			[
				'subject'       => $resolved['subject'],
				'heading'       => 'Reset your PIN',
				'lead'          => $resolved['lead'],
				'callout_title' => $by_admin ? 'Not expecting this?' : 'Didn\'t ask for this?',
				'callout_body'  => $resolved['callout_body'],
				'cta_label'     => $resolved['cta_label'],
				'cta_url'       => $reset_url,
				'link_fallback' => true,
				'help'          => $resolved['help_line'],
				'reason'        => 'You\'re receiving this because a PIN reset was requested for your EEMTS account.',
				'inline_base64' => $inline_base64,
			]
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
		$cat      = self::get_template_catalog()['nation_setup_complete'];
		$resolved = self::resolve_template_copy(
			'nation_setup_complete',
			$cat['subject'],
			$cat['lead'],
			[
				'nation_name'   => $nation_name,
				'nd_name'       => $nd_name,
				'year'          => (string) $year,
				'programs_list' => $programs_list,
				'portal_url'    => $portal_url,
			],
			$cat['callout_body'],
			$cat['cta_label'],
			$cat['help_line']
		);

		return self::render_layout(
			[
				'subject'       => $resolved['subject'],
				'heading'       => "{$nation_name} is live in EEMTS",
				'lead'          => $resolved['lead'],
				'rows'          => [
					[ 'label' => 'National Director', 'value' => $nd_name ],
					[ 'label' => 'Programs', 'value' => '' !== $programs_list ? $programs_list : 'All configured programs' ],
				],
				'callout_title' => 'Getting started',
				'callout_body'  => $resolved['callout_body'],
				'cta_label'     => $resolved['cta_label'],
				'cta_url'       => $portal_url,
				'help'          => $resolved['help_line'],
				'reason'        => "You're receiving this because you're on the {$nation_name} team in EEMTS.",
				'inline_base64' => $inline_base64,
				'nation_hint'   => $nation_name,
			]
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
		$cat      = self::get_template_catalog()['strategic_plan_reminder'];
		$resolved = self::resolve_template_copy(
			'strategic_plan_reminder',
			$cat['subject'],
			$cat['lead'],
			[
				'first_name'  => self::first_name( $nd_name ),
				'nd_name'     => $nd_name,
				'nation_name' => $nation_name,
				'year'        => (string) $year,
				'portal_url'  => $portal_url,
			],
			$cat['callout_body'],
			$cat['cta_label'],
			$cat['help_line']
		);

		return self::render_layout(
			[
				'subject'       => $resolved['subject'],
				'heading'       => "Set your {$year} training targets",
				'lead'          => $resolved['lead'],
				'rows'          => [
					[ 'label' => 'Nation', 'value' => $nation_name ],
					[ 'label' => 'Planning year', 'value' => (string) $year ],
				],
				'callout_title' => 'Planning guidance',
				'callout_body'  => $resolved['callout_body'],
				'cta_label'     => $resolved['cta_label'],
				'cta_url'       => $portal_url,
				'help'          => $resolved['help_line'],
				'reason'        => "You're receiving this as National Director for {$nation_name} in EEMTS.",
				'inline_base64' => $inline_base64,
				'nation_hint'   => $nation_name,
			]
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
		$cat      = self::get_template_catalog()['restock_submitted'];
		$notes    = trim( $notes );
		$resolved = self::resolve_template_copy(
			'restock_submitted',
			$cat['subject'],
			$cat['lead'],
			[
				'req_code'       => $req_code,
				'nation_name'    => $nation_name,
				'program_name'   => $program_name,
				'requester_name' => $requester_name,
				'material_label' => $material_label,
				'language'       => $language,
				'quantity'       => number_format( $quantity ),
				'copies'         => self::count_label( $quantity, 'copy', 'copies' ),
				'portal_url'     => $portal_url,
			],
			$notes,
			$cat['cta_label'],
			$cat['help_line']
		);

		return self::render_layout(
			[
				'subject'       => $resolved['subject'],
				'heading'       => "Review a book request from {$nation_name}",
				'lead'          => $resolved['lead'],
				'rows'          => [
					[ 'label' => 'Request', 'value' => $req_code ],
					[ 'label' => 'Program', 'value' => $program_name ],
					[ 'label' => 'Book', 'value' => $material_label ],
					[ 'label' => 'Language', 'value' => $language ],
					[ 'label' => 'Quantity', 'value' => self::count_label( $quantity, 'copy', 'copies' ) ],
				],
				'callout_title' => '' !== $notes ? "Note from {$requester_name}" : 'Note',
				'callout_body'  => $resolved['callout_body'],
				'cta_label'     => $resolved['cta_label'],
				'cta_url'       => $portal_url,
				'help'          => $resolved['help_line'],
				'reason'        => "You're receiving this because you review book requests for {$nation_name} in EEMTS.",
				'inline_base64' => $inline_base64,
				'nation_hint'   => $nation_name,
			]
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
		$cat      = self::get_template_catalog()['restock_guidance'];
		$resolved = self::resolve_template_copy(
			'restock_guidance',
			$cat['subject'],
			$cat['lead'],
			[
				'req_code'       => $req_code,
				'nation_name'    => $nation_name,
				'material_label' => $material_label,
				'quantity'       => number_format( $quantity ),
				'copies'         => self::count_label( $quantity, 'copy', 'copies' ),
				'status_label'   => $status_label,
				'pathway_label'  => $pathway_label,
				'manager_name'   => $manager_name,
				'portal_url'     => $portal_url,
			],
			$next_steps_text,
			$cat['cta_label'],
			$cat['help_line']
		);

		return self::render_layout(
			[
				'subject'       => $resolved['subject'],
				'heading'       => 'Update on your book request',
				'lead'          => $resolved['lead'],
				'rows'          => [
					[ 'label' => 'Status', 'value' => $status_label ],
					[ 'label' => 'Delivery route', 'value' => $pathway_label ],
					[ 'label' => 'Expected', 'value' => $delivery_window ],
					[ 'label' => 'Tracking number', 'value' => $tracking_ref ],
				],
				'callout_title' => 'Next steps',
				'callout_body'  => $resolved['callout_body'],
				'cta_label'     => $resolved['cta_label'],
				'cta_url'       => $portal_url,
				'help'          => $resolved['help_line'],
				'reason'        => "You're receiving this because you're following book request {$req_code} for {$nation_name}.",
				'inline_base64' => $inline_base64,
				'nation_hint'   => $nation_name,
			]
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
		$cat = self::get_template_catalog()['record_deletion'];

		// Callers pass the stored status ("Pending Approval", "Approved & Deleted"): say it as a verb.
		$status_key = strtolower( $status_label );
		if ( false !== strpos( $status_key, 'pending' ) || false !== strpos( $status_key, 'request' ) ) {
			$verb = 'requested';
			$shown_status = 'Waiting for approval';
		} elseif ( false !== strpos( $status_key, 'declin' ) || false !== strpos( $status_key, 'reject' ) ) {
			$verb = 'declined';
			$shown_status = 'Kept';
		} elseif ( false !== strpos( $status_key, 'approv' ) || false !== strpos( $status_key, 'delet' ) ) {
			$verb = 'approved';
			$shown_status = 'Deleted';
		} else {
			$verb = $status_key;
			$shown_status = $status_label;
		}
		$is_request = 'requested' === $verb;
		$host       = trim( $host_or_church );
		$type_word  = strtolower( $record_type );

		$resolved = self::resolve_template_copy(
			'record_deletion',
			'' !== $host ? $cat['subject'] : 'Deletion {{status_label}}: {{record_type}} {{record_code}}',
			'' !== $host ? $cat['lead'] : '{{actor_name}} {{status_label}} the deletion of {{record_type}} {{record_code}} in {{nation_name}}.',
			[
				'record_type'    => $type_word,
				'record_code'    => $record_code,
				'host_or_church' => $host,
				'nation_name'    => $nation_name,
				'actor_name'     => $actor_name,
				'status_label'   => $verb,
				'portal_url'     => $portal_url,
			],
			$reason_or_note,
			$is_request ? 'Review request' : $cat['cta_label'],
			$cat['help_line']
		);

		return self::render_layout(
			[
				'subject'       => $resolved['subject'],
				'heading'       => 'Deletion ' . $verb,
				'lead'          => $resolved['lead'],
				'rows'          => [
					[ 'label' => 'Record', 'value' => $record_code ],
					[ 'label' => 'Church or host', 'value' => $host ],
					[ 'label' => 'Nation', 'value' => $nation_name ],
					[ 'label' => 'Status', 'value' => $shown_status ],
				],
				'callout_title' => 'Note',
				'callout_body'  => $resolved['callout_body'],
				'cta_label'     => $resolved['cta_label'],
				'cta_url'       => $portal_url,
				'help'          => $resolved['help_line'],
				'reason'        => $is_request
					? "You're receiving this because you approve record deletions for {$nation_name} in EEMTS."
					: "You're receiving this because you asked for this record to be deleted.",
				'inline_base64' => $inline_base64,
				'nation_hint'   => $nation_name,
			]
		);
	}

	/**
	 * 8. Milestone Completed / Graduated (+ Field Story when one was shared)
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
		$cat       = self::get_template_catalog()['milestone_story'];
		$has_story = '' !== trim( $quote_excerpt );
		$zone      = trim( $zone_name );
		$resolved  = self::resolve_template_copy(
			'milestone_story',
			$cat['subject'],
			'' !== $zone ? $cat['lead'] : 'Praise God! {{host_or_church}} in {{nation_name}} has completed {{program_name}}.',
			[
				'record_code'     => $record_code,
				'program_name'    => $program_name,
				'host_or_church'  => $host_or_church,
				'zone_name'       => '' !== $zone ? $zone : $nation_name,
				'nation_name'     => $nation_name,
				'outcome_summary' => $outcome_summary,
				'portal_url'      => $portal_url,
			],
			$quote_excerpt,
			$has_story ? $cat['cta_label'] : 'View in EEMTS',
			$cat['help_line']
		);

		return self::render_layout(
			[
				'subject'       => $resolved['subject'],
				'heading'       => "{$host_or_church} completed {$program_name}",
				'lead'          => $resolved['lead'],
				'rows'          => [
					[ 'label' => 'Record', 'value' => $record_code ],
					[ 'label' => 'Nation', 'value' => $nation_name ],
					[ 'label' => 'Result', 'value' => $outcome_summary ],
				],
				'callout_title' => 'From the field',
				'callout_body'  => $resolved['callout_body'],
				'cta_label'     => $resolved['cta_label'],
				'cta_url'       => $portal_url,
				'help'          => $resolved['help_line'],
				'reason'        => "You're receiving this as National Director for {$nation_name} in EEMTS.",
				'inline_base64' => $inline_base64,
				'nation_hint'   => $nation_name,
			]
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
		bool $inline_base64 = false,
		int $open_comment_stories = 0
	): array {
		$cat      = self::get_template_catalog()['weekly_digest'];
		$rows     = [
			[ 'label' => 'Classes due to graduate', 'value' => number_format( $overdue_count ) ],
			[ 'label' => 'Events without a story', 'value' => number_format( $missing_stories ) ],
			[ 'label' => 'Classes in progress', 'value' => number_format( $ongoing_count ) ],
		];
		if ( $open_comment_stories > 0 ) {
			// 6.11: the National Director is not emailed per comment; the weekly summary counts them instead.
			$rows[] = [ 'label' => 'Stories with open comments', 'value' => number_format( $open_comment_stories ) ];
		}
		$resolved = self::resolve_template_copy(
			'weekly_digest',
			$cat['subject'],
			$cat['lead'],
			[
				'first_name'      => self::first_name( $nd_name ),
				'nd_name'         => $nd_name,
				'nation_name'     => $nation_name,
				'overdue_text'    => self::count_label( $overdue_count, 'class', 'classes' ) . ' to graduate',
				'stories_text'    => self::count_label( $missing_stories, 'story', 'stories' ) . ' to add',
				'overdue_count'   => (string) $overdue_count,
				'missing_stories' => (string) $missing_stories,
				'ongoing_count'   => (string) $ongoing_count,
				'portal_url'      => $portal_url,
			],
			$cat['callout_body'],
			$cat['cta_label'],
			$cat['help_line']
		);

		return self::render_layout(
			[
				'subject'       => $resolved['subject'],
				'heading'       => "{$nation_name} this week",
				'lead'          => $resolved['lead'],
				'rows'          => $rows,
				'callout_title' => 'This week',
				'callout_body'  => $resolved['callout_body'],
				'cta_label'     => $resolved['cta_label'],
				'cta_url'       => $portal_url,
				'help'          => $resolved['help_line'],
				'reason'        => "You're receiving this weekly summary as National Director for {$nation_name} in EEMTS.",
				'inline_base64' => $inline_base64,
				'nation_hint'   => $nation_name,
			]
		);
	}

	/**
	 * 11. Story review comment (6.11). Carries the commenter's name, the story title and a link, never the
	 * comment itself: comments can hold personal details and stay inside the portal.
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function build_story_comment_email(
		string $commenter_name,
		string $story_title,
		string $host_or_church,
		string $nation_name,
		string $story_url,
		bool $is_author = true,
		bool $inline_base64 = false
	): array {
		$cat      = self::get_template_catalog()['story_comment'];
		$title    = '' !== trim( $story_title ) ? trim( $story_title ) : 'a field story';
		$place    = trim( $host_or_church );
		$resolved = self::resolve_template_copy(
			'story_comment',
			$cat['subject'],
			'' !== $place ? $cat['lead'] : '{{commenter_name}} left a comment on “{{story_title}}” from {{nation_name}}.',
			[
				'commenter_name' => $commenter_name,
				'story_title'    => $title,
				'host_or_church' => $place,
				'nation_name'    => $nation_name,
				'story_url'      => $story_url,
			],
			$cat['callout_body'],
			$cat['cta_label'],
			$cat['help_line']
		);

		return self::render_layout(
			[
				'subject'       => $resolved['subject'],
				'heading'       => $is_author ? 'New comment on your story' : 'New reply in a story conversation',
				'lead'          => $resolved['lead'],
				'rows'          => [],
				'callout_title' => '',
				'callout_body'  => $resolved['callout_body'],
				'cta_label'     => $resolved['cta_label'],
				'cta_url'       => $story_url,
				'help'          => $resolved['help_line'],
				'reason'        => "You're receiving this because you wrote this story or took part in this conversation.",
				'inline_base64' => $inline_base64,
				'nation_hint'   => $nation_name,
			]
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
		$cat       = self::get_template_catalog()['system_alert'];
		$site_host = wp_parse_url( home_url(), PHP_URL_HOST ) ?: 'Portal';
		$local_now = self::format_local_timestamp( '', $user_email, 'd M Y, H:i:s T' );
		$target    = $admin_url !== '' ? $admin_url : admin_url( 'admin.php?page=eemts-dashboard&tab=logs' );
		$cat_label = ucfirst( strtolower( trim( $category ) ) );

		$resolved = self::resolve_template_copy(
			'system_alert',
			$cat['subject'],
			$cat['lead'],
			[
				'category'        => $cat_label,
				'site_host'       => $site_host,
				'timestamp_local' => $local_now,
				'details'         => $details,
				'admin_url'       => $target,
			],
			$details,
			$cat['cta_label'],
			$cat['help_line']
		);

		return self::render_layout(
			[
				'subject'         => $resolved['subject'],
				'heading'         => "{$cat_label} alert on {$site_host}",
				'lead'            => $resolved['lead'],
				'rows'            => [
					[ 'label' => 'Time', 'value' => $local_now ],
					[ 'label' => 'Triggered by', 'value' => $user_email ],
				],
				'callout_title'   => 'Details',
				'callout_body'    => $resolved['callout_body'],
				'cta_label'       => $resolved['cta_label'],
				'cta_url'         => $target,
				'help'            => $resolved['help_line'],
				'reason'          => "You're receiving this because you're an administrator of {$site_host}.",
				'inline_base64'   => $inline_base64,
				'recipient_email' => $user_email,
			]
		);
	}

	/**
	 * Renders a realistic sample preview for any of the 11 templates in WP Admin Template Studio
	 * using Base64 embedded EE logos so the iframe renders 100% locally.
	 *
	 * @return array{subject: string, html: string, text: string}
	 */
	public static function render_sample( string $template_key, string $recipient_name = 'Paul Okello', bool $inline_base64 = true ): array {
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
				return self::build_hfk_guidance_email( 'Uganda', 'HFK-84A2C1', 'Activity Book (AB)', 500, 'In Production', 'Continental Hub Shipment', "1. Shipment dispatched from Africa HFK Hub.\n2. Confirm receipt in EEMTS upon arrival to credit national stock.", '10–14 business days', 'DHL-9928410', 'Continental HFK Manager', $portal_url, $inline_base64 );
			case 'record_deletion':
				return self::build_record_deletion_email( 'implementation', 'IMP-UGA-104', 'Grace Community Church', 'Uganda', $recipient_name, 'Approved & Deleted', 'Duplicate entry consolidated into IMP-UGA-102.', $portal_url, $inline_base64 );
			case 'milestone_story':
				return self::build_milestone_story_email( 'IMP-UGA-102', 'Hope for Kids', 'Grace Community Church', 'Kampala', 'Uganda', '48 children graduated (Semester 1)', 'Three children shared the Gospel with their parents the same week they graduated!', $portal_url, $inline_base64 );
			case 'weekly_digest':
				return self::build_weekly_digest_email( $recipient_name, 'Uganda', 2, 1, 14, $portal_url, $inline_base64 );
			case 'story_comment':
				return self::build_story_comment_email( 'Sarah Namukasa', 'Three children shared the Gospel at home', 'Grace Community Church', 'Uganda', $portal_url . '#story/implementation/IMP-UGA-102/41', true, $inline_base64 );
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
