<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Mail;

use Brain\Monkey\Functions;
use EEMTS\Mail\EmailTemplate;
use EEMTS\Tests\TestCase;

/**
 * Transactional emails must escape user-controlled names and admin-edited copy.
 */
final class EmailTemplateTest extends TestCase {

	private const XSS = '<img/src=x/onerror=alert(1)>';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubOptions();
		Functions\stubs(
			[
				'wp_timezone'       => static fn () => new \DateTimeZone( 'UTC' ),
				'wp_date'           => static fn ( $format, $ts = null ) => gmdate( (string) $format, $ts ?? time() ),
				'get_bloginfo'      => 'EEMTS Test',
				'current_time'      => static fn () => '2026-01-01 00:00:00',
				'trailingslashit'   => static fn ( $s ) => rtrim( (string) $s, '/' ) . '/',
				'wp_get_attachment_url' => false,
				'get_site_icon_url' => '',
			]
		);
	}

	public function test_pin_reset_email_escapes_recipient_name(): void {
		$mail = EmailTemplate::build_pin_reset_email( self::XSS . ' Smith', 'https://portal.example.org/?reset=abc' );

		$this->assertStringNotContainsString( '<img/src=x', $mail['html'] );
		$this->assertStringContainsString( '&lt;img/src=x/onerror=alert(1)&gt;', $mail['html'] );
	}

	public function test_admin_custom_copy_with_placeholder_cannot_inject_markup(): void {
		$this->options[ EmailTemplate::OPTION_CUSTOM_TEMPLATES ] = [
			'pin_reset' => [ 'lead' => 'Hi {{first_name}}, <script>alert("copy")</script>', 'subject' => 'PIN for {{first_name}}' ],
		];
		$mail = EmailTemplate::build_pin_reset_email( self::XSS, 'https://portal.example.org/?reset=abc' );

		$this->assertStringNotContainsString( '<script>alert', $mail['html'] );
		$this->assertStringNotContainsString( '<img/src=x', $mail['html'] );
		$this->assertStringNotContainsString( "\n", $mail['subject'] );
	}

	public function test_reset_link_is_url_escaped(): void {
		$mail = EmailTemplate::build_pin_reset_email( 'Grace', 'https://portal.example.org/?a=1&b="><script>x</script>' );

		$this->assertStringNotContainsString( '"><script>x', $mail['html'] );
	}

	private function guidance( string $next_steps ): array {
		return EmailTemplate::build_hfk_guidance_email( 'Kenya', 'HFK-AB12CD', 'Activity Books', 40, 'Approved', 'Local print', $next_steps, '2 weeks', '', 'Grace Manager', 'https://portal.example.org/' );
	}

	public function test_saved_default_callout_keeps_the_runtime_guidance(): void {
		$catalog = EmailTemplate::get_template_catalog();
		// The admin form pre-fills and saves the catalog text: that must not replace the manager's guidance.
		$this->options[ EmailTemplate::OPTION_CUSTOM_TEMPLATES ] = [
			'restock_guidance' => [ 'callout_body' => $catalog['restock_guidance']['callout_body'] ],
		];
		$this->assertStringContainsString( 'Print 40 books at Nairobi Press', $this->guidance( 'Print 40 books at Nairobi Press' )['html'] );

		$this->options[ EmailTemplate::OPTION_CUSTOM_TEMPLATES ] = [ 'restock_guidance' => [ 'callout_body' => '' ] ];
		$this->assertStringContainsString( 'Print 40 books at Nairobi Press', $this->guidance( 'Print 40 books at Nairobi Press' )['html'] );
	}

	public function test_custom_callout_places_or_appends_the_runtime_text(): void {
		$this->options[ EmailTemplate::OPTION_CUSTOM_TEMPLATES ] = [
			'restock_guidance' => [ 'callout_body' => 'Steps from your manager: {{runtime_callout}} Thank you.' ],
		];
		$html = $this->guidance( 'Print locally' )['html'];
		$this->assertStringContainsString( 'Steps from your manager: Print locally Thank you.', $html );
		$this->assertStringNotContainsString( '{{runtime_callout}}', $html );

		$this->options[ EmailTemplate::OPTION_CUSTOM_TEMPLATES ] = [ 'restock_guidance' => [ 'callout_body' => 'Please read carefully.' ] ];
		$html = $this->guidance( 'Print locally' )['html'];
		$this->assertStringContainsString( 'Please read carefully.', $html );
		$this->assertStringContainsString( 'Print locally', $html );
	}

	public function test_static_callout_can_still_be_cleared_or_replaced(): void {
		$catalog = EmailTemplate::get_template_catalog();
		$stock   = $catalog['pin_reset']['callout_body'];
		$this->assertStringContainsString( 'no action is needed', $stock );

		$this->options[ EmailTemplate::OPTION_CUSTOM_TEMPLATES ] = [ 'pin_reset' => [ 'callout_body' => '' ] ];
		$this->assertStringNotContainsString( 'no action is needed', EmailTemplate::build_pin_reset_email( 'Grace', 'https://portal.example.org/?reset=abc' )['html'] );

		$this->options[ EmailTemplate::OPTION_CUSTOM_TEMPLATES ] = [ 'pin_reset' => [ 'callout_body' => 'Ignore this if it was not you.' ] ];
		$html = EmailTemplate::build_pin_reset_email( 'Grace', 'https://portal.example.org/?reset=abc' )['html'];
		$this->assertStringContainsString( 'Ignore this if it was not you.', $html );
		$this->assertStringNotContainsString( 'no action is needed', $html );
	}

	public function test_layout_holds_its_width_and_fonts_in_classic_outlook(): void {
		$html = $this->guidance( 'Collect at the depot.' )['html'];

		$this->assertStringContainsString( 'xmlns:o="urn:schemas-microsoft-com:office:office"', $html );
		$this->assertStringContainsString( '<o:PixelsPerInch>96</o:PixelsPerInch>', $html );
		$this->assertMatchesRegularExpression( '~<!--\[if mso\]><noscript>.*?</noscript><style>body,table,td,div,p,a,h1,span\{font-family:Arial,sans-serif !important;\}</style>\s*<!\[endif\]-->~s', $html );
		$this->assertMatchesRegularExpression( '~<!--\[if mso\]><table role="presentation" align="center" width="540"~', $html );
		// Every Outlook-only opening table is closed (line breaks are added after </tr> and </table>).
		$this->assertSame( 1, preg_match_all( '~<!--\[if mso\]><table~', $html ) );
		$this->assertSame( 1, preg_match_all( '~<!--\[if mso\]></td></tr>\s*</table>\s*<!\[endif\]-->~', $html ) );
	}

	public function test_cta_is_a_table_button_outlook_can_pad(): void {
		$html = $this->guidance( 'Collect at the depot.' )['html'];

		$this->assertMatchesRegularExpression( '~<td align="center" bgcolor="#003595" class="eemts-mail-cta-cell" style="[^"]*mso-padding-alt:12px 28px;~', $html );
		$this->assertMatchesRegularExpression( '~<a class="eemts-mail-cta" href="https://portal\.example\.org/" style="display:inline-block;padding:12px 28px;mso-padding-alt:0;~', $html );
	}

	public function test_detail_rows_stack_on_small_phones(): void {
		$html = $this->guidance( 'Collect at the depot.' )['html'];

		$this->assertStringContainsString( 'class="eemts-mail-muted eemts-mail-divider eemts-mail-row-lbl"', $html );
		$this->assertStringContainsString( 'class="eemts-mail-val eemts-mail-divider eemts-mail-row-val"', $html );
		$this->assertMatchesRegularExpression( '~@media only screen and \(max-width:480px\)\{\.eemts-mail-row-lbl,\.eemts-mail-row-val\{display:block !important;~', $html );
	}

	public function test_inbox_preview_shows_the_lead_not_the_timestamp(): void {
		$html = EmailTemplate::build_pin_reset_email( 'Grace', 'https://portal.example.org/?reset=abc' )['html'];

		$pre = strpos( $html, 'class="eemts-mail-preheader"' );
		$this->assertNotFalse( $pre );
		$this->assertLessThan( strpos( $html, 'class="eemts-mail-topband"' ), $pre, 'The preheader must be the first text in the body.' );
		$this->assertMatchesRegularExpression( '~class="eemts-mail-preheader" style="display:none;[^"]*mso-hide:all;">[^<&]{10,}~', $html );
	}

	public function test_sign_in_code_preheader_keeps_the_code_off_the_lock_screen(): void {
		$html = EmailTemplate::build_otp_email( 'Grace Achieng', '482913' )['html'];

		$this->assertMatchesRegularExpression( '~class="eemts-mail-preheader"[^>]*>([^<]*)<~', $html );
		preg_match( '~class="eemts-mail-preheader"[^>]*>([^<]*)<~', $html, $m );
		$this->assertStringNotContainsString( '482913', $m[1] );
		$this->assertStringContainsString( '6-digit code', $m[1] );
		$this->assertMatchesRegularExpression( '~<!--\[if mso\]><table role="presentation" align="center" width="460"~', $html );
	}

	public function test_preview_can_read_the_runtime_callout_of_the_last_email(): void {
		$this->guidance( 'Collect at the depot.' );
		$this->assertStringContainsString( 'Collect at the depot.', EmailTemplate::last_default_callout() );
	}
}
