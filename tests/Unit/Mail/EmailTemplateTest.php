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
		$this->options['eemts_email_templates'] = [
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
}
