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
		$this->assertStringContainsString( 'ignore this email', $stock );

		$this->options[ EmailTemplate::OPTION_CUSTOM_TEMPLATES ] = [ 'pin_reset' => [ 'callout_body' => '' ] ];
		$this->assertStringNotContainsString( 'ignore this email', EmailTemplate::build_pin_reset_email( 'Grace', 'https://portal.example.org/?reset=abc' )['html'] );

		$this->options[ EmailTemplate::OPTION_CUSTOM_TEMPLATES ] = [ 'pin_reset' => [ 'callout_body' => 'Ignore this if it was not you.' ] ];
		$html = EmailTemplate::build_pin_reset_email( 'Grace', 'https://portal.example.org/?reset=abc' )['html'];
		$this->assertStringContainsString( 'Ignore this if it was not you.', $html );
		$this->assertStringNotContainsString( 'ignore this email', $html );
	}

	public function test_layout_holds_its_width_and_fonts_in_classic_outlook(): void {
		$html = $this->guidance( 'Collect at the depot.' )['html'];

		$this->assertStringContainsString( 'xmlns:o="urn:schemas-microsoft-com:office:office"', $html );
		$this->assertStringContainsString( '<o:PixelsPerInch>96</o:PixelsPerInch>', $html );
		$this->assertMatchesRegularExpression( '~<!--\[if mso\]><noscript>.*?</noscript><style>body,table,td,div,p,a,h1,span\{font-family:Arial,sans-serif !important;\}</style>\s*<!\[endif\]-->~s', $html );
		$this->assertMatchesRegularExpression( '~<!--\[if mso\]><table role="presentation" align="center" width="560"~', $html );
		// Every Outlook-only opening table is closed (line breaks are added after </tr> and </table>).
		$this->assertSame( 1, preg_match_all( '~<!--\[if mso\]><table~', $html ) );
		$this->assertSame( 1, preg_match_all( '~<!--\[if mso\]></td></tr>\s*</table>\s*<!\[endif\]-->~', $html ) );
	}

	public function test_cta_is_a_table_button_outlook_can_pad(): void {
		$html = $this->guidance( 'Collect at the depot.' )['html'];

		$this->assertMatchesRegularExpression( '~<td align="center" bgcolor="#003595" class="eemts-mail-cta-cell" style="[^"]*mso-padding-alt:14px 28px;~', $html );
		$this->assertMatchesRegularExpression( '~<a class="eemts-mail-cta" href="https://portal\.example\.org/" style="display:inline-block;padding:14px 28px;mso-padding-alt:0;~', $html );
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
		$this->assertLessThan( strpos( $html, 'class="eemts-mail-head"' ), $pre, 'The preheader must be the first text in the body.' );
		$this->assertMatchesRegularExpression( '~class="eemts-mail-preheader" style="display:none;[^"]*mso-hide:all;">[^<&]{10,}~', $html );
	}

	/** @return array<string, array{subject: string, html: string, text: string}> */
	private function every_template(): array {
		$url = 'https://portal.example.org/';
		return [
			'welcome'   => EmailTemplate::build_welcome_email( 'Grace Achieng', 'National Director', 'Kenya', 'Africa', $url ),
			'pin_reset' => EmailTemplate::build_pin_reset_email( 'Grace Achieng', $url ),
			'nation'    => EmailTemplate::build_nation_setup_email( 'Kenya', 'Grace Achieng', 2026, 'Hope for Kids', $url ),
			'plan'      => EmailTemplate::build_strategic_plan_reminder_email( 'Grace Achieng', 'Kenya', 2027, $url ),
			'restock'   => EmailTemplate::build_restock_submitted_email( 'HFK-1', 'Kenya', 'Hope for Kids', 'Sarah N', 'Activity Book (AB)', 'English', 40, '', $url ),
			'guidance'  => $this->guidance( 'Collect at the depot.' ),
			'deletion'  => EmailTemplate::build_record_deletion_email( 'implementation', 'IMP-KEN-1', 'Grace Church', 'Kenya', 'Sam', 'Pending Approval', '', $url ),
			'milestone' => EmailTemplate::build_milestone_story_email( 'IMP-KEN-1', 'Hope for Kids', 'Grace Church', 'Nairobi', 'Kenya', '40 graduated', '', $url ),
			'digest'    => EmailTemplate::build_weekly_digest_email( 'Grace Achieng', 'Kenya', 1, 1, 3, $url ),
			'comment'   => EmailTemplate::build_story_comment_email( 'Grace Achieng', 'Revival in Nakuru', 'Grace Church', 'Kenya', $url . '#story/workshop/KEN-WS-001/5' ),
		];
	}

	public function test_story_comment_email_names_the_story_but_never_carries_the_comment(): void {
		$url  = 'https://portal.example.org/portal#story/workshop/KEN-WS-001/5';
		$mail = EmailTemplate::build_story_comment_email( 'Grace Achieng', 'Revival in Nakuru', 'Grace Church', 'Kenya', $url );
		$this->assertSame( 'Grace Achieng commented on “Revival in Nakuru”', $mail['subject'] );
		$this->assertStringContainsString( 'New comment on your story', $mail['html'] );
		$this->assertStringContainsString( 'from Grace Church, Kenya.', $mail['text'] );
		$this->assertStringContainsString( esc_url( $url ), $mail['html'] );
		$this->assertStringContainsString( 'Open the story', $mail['html'] );
		$reply = EmailTemplate::build_story_comment_email( self::XSS, '', '', 'Kenya', $url, false );
		$this->assertStringContainsString( 'New reply in a story conversation', $reply['html'] );
		$this->assertStringContainsString( 'a field story', $reply['text'] );
		$this->assertStringNotContainsString( '<img/src=x', $reply['html'] );
	}

	public function test_weekly_digest_counts_stories_with_open_comments(): void {
		$url = 'https://portal.example.org/';
		$this->assertStringNotContainsString( 'Stories with open comments', EmailTemplate::build_weekly_digest_email( 'Grace', 'Kenya', 1, 1, 3, $url )['html'] );
		$this->assertStringContainsString( 'Stories with open comments', EmailTemplate::build_weekly_digest_email( 'Grace', 'Kenya', 1, 1, 3, $url, false, 2 )['html'] );
	}

	public function test_type_and_colour_follow_the_brand_scale(): void {
		foreach ( $this->every_template() as $key => $mail ) {
			preg_match_all( '~font-size:(\d+(?:\.\d+)?)px~', $mail['html'], $sizes );
			foreach ( $sizes[1] as $px ) {
				// The hidden preheader is 1px on purpose; every visible size is 12px or more.
				$this->assertTrue( '1' === $px || (float) $px >= 12, "{$key}: font-size {$px}px is under 12px" );
			}
			$this->assertStringNotContainsString( '#7b858b', $mail['html'], "{$key}: secondary text must use #5f686d" );
			$this->assertStringNotContainsString( 'font-weight:700', $mail['html'], "{$key}: no 700 weight in emails" );
			$this->assertStringNotContainsString( '#2563eb', $mail['html'], "{$key}: dark button stays EEI Blue" );
			$this->assertStringContainsString( "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif", $mail['html'] );
			$this->assertStringNotContainsString( 'eemts-mail-topband', $mail['html'], "{$key}: no timestamp band" );
			$this->assertDoesNotMatchRegularExpression( '~^\s*\n~', $mail['text'], "{$key}: plain text starts with the heading" );
			$this->assertStringNotContainsString( '[', $mail['subject'], "{$key}: no bracket prefixes in subjects" );
		}
	}

	public function test_every_email_says_why_the_reader_got_it(): void {
		foreach ( $this->every_template() as $key => $mail ) {
			$this->assertMatchesRegularExpression( "~You(&#039;|')re receiving this~", $mail['html'], $key );
			$this->assertStringContainsString( "You're receiving this", $mail['text'], $key );
		}
	}

	public function test_sign_in_links_have_a_copy_the_link_fallback(): void {
		$all = $this->every_template();
		$this->assertStringContainsString( 'copy this link into your browser', $all['welcome']['html'] );
		$this->assertStringContainsString( 'copy this link into your browser', $all['pin_reset']['html'] );
		$this->assertStringNotContainsString( 'copy this link into your browser', $all['digest']['html'] );
	}

	public function test_deletion_email_names_the_church_not_the_code_twice(): void {
		$mail = EmailTemplate::build_record_deletion_email( 'implementation', 'IMP-KEN-1', 'Grace Church', 'Kenya', 'Sam', 'Approved & Deleted', '', 'https://portal.example.org/' );
		$this->assertSame( 'Deletion approved: implementation at Grace Church', $mail['subject'] );
		$this->assertStringContainsString( 'Sam approved the deletion of implementation IMP-KEN-1 at Grace Church, Kenya.', $mail['text'] );

		$no_host = EmailTemplate::build_record_deletion_email( 'workshop', 'WS-KEN-2', '', 'Kenya', 'Sam', 'Pending Approval', '', 'https://portal.example.org/' );
		$this->assertSame( 'Deletion requested: workshop WS-KEN-2', $no_host['subject'] );
		$this->assertStringNotContainsString( 'Church or host', $no_host['text'] );
		$this->assertStringContainsString( 'Review request', $no_host['text'] );
	}

	public function test_milestone_email_only_mentions_a_story_when_there_is_one(): void {
		$without = EmailTemplate::build_milestone_story_email( 'IMP-KEN-1', 'Hope for Kids', 'Grace Church', 'Nairobi', 'Kenya', '40 graduated', '', 'https://portal.example.org/' );
		$this->assertStringNotContainsString( 'story', strtolower( $without['subject'] . $without['text'] ) );
		$this->assertStringContainsString( 'View in EEMTS', $without['text'] );

		$with = EmailTemplate::build_milestone_story_email( 'IMP-KEN-1', 'Hope for Kids', 'Grace Church', 'Nairobi', 'Kenya', '40 graduated', 'They shared the Gospel at home.', 'https://portal.example.org/' );
		$this->assertStringContainsString( 'They shared the Gospel at home.', $with['html'] );
		$this->assertStringContainsString( 'Read the story', $with['text'] );
	}

	public function test_counts_in_subjects_are_singular_or_plural(): void {
		$one = EmailTemplate::build_weekly_digest_email( 'Grace', 'Kenya', 1, 1, 3, 'https://portal.example.org/' );
		$this->assertSame( 'Kenya this week: 1 class to graduate, 1 story to add', $one['subject'] );
		$many = EmailTemplate::build_weekly_digest_email( 'Grace', 'Kenya', 2, 3, 3, 'https://portal.example.org/' );
		$this->assertSame( 'Kenya this week: 2 classes to graduate, 3 stories to add', $many['subject'] );

		$book = EmailTemplate::build_restock_submitted_email( 'HFK-1', 'Kenya', 'Hope for Kids', 'Sarah N', 'Teacher\'s Book (TB)', 'English', 1, '', 'https://portal.example.org/' );
		$this->assertStringContainsString( 'asked for 1 copy of the', $book['text'] );
		$this->assertStringNotContainsString( 'Note', $book['text'], 'No empty notes box when the requester left no note.' );
	}

	public function test_preview_can_read_the_runtime_callout_of_the_last_email(): void {
		$this->guidance( 'Collect at the depot.' );
		$this->assertStringContainsString( 'Collect at the depot.', EmailTemplate::last_default_callout() );
	}
}
