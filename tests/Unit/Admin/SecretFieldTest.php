<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Admin;

use EEMTS\Admin\AdminMenu;
use EEMTS\Security\Crypto;
use EEMTS\Tests\TestCase;

/**
 * Replace-only secret fields in WP Admin (webhook secret, BI key, Translate key, Drive JSON):
 * a stored secret is never written back into the page, a blank submit keeps it, and the
 * "Clear saved value" box removes it.
 */
final class SecretFieldTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		if ( ! function_exists( 'openssl_encrypt' ) ) {
			$this->markTestSkipped( 'OpenSSL extension is not enabled.' );
		}
		$this->stubWordPressBasics();
		$this->stubOptions();
		$_POST = [];
	}

	protected function tearDown(): void {
		$_POST = [];
		parent::tearDown();
	}

	private static function save( string $option, string $field, bool $sanitize = true ): void {
		self::callPrivate( AdminMenu::class, 'save_secret_field', $option, $field, $sanitize );
	}

	public function test_blank_submit_keeps_the_stored_secret(): void {
		$this->options['eemts_bi_connector_key'] = Crypto::encrypt( 'old-key-1234567890' );
		$before                                  = $this->options['eemts_bi_connector_key'];

		$_POST['bi_api_key'] = '   ';
		self::save( 'eemts_bi_connector_key', 'bi_api_key' );

		$this->assertSame( $before, $this->options['eemts_bi_connector_key'] );
	}

	public function test_new_value_replaces_and_is_encrypted(): void {
		$this->options['eemts_bi_connector_key'] = Crypto::encrypt( 'old-key-1234567890' );

		$_POST['bi_api_key'] = 'new-key-abcdefghij';
		self::save( 'eemts_bi_connector_key', 'bi_api_key' );

		$stored = $this->options['eemts_bi_connector_key'];
		$this->assertStringStartsWith( 'enc:v1:', $stored );
		$this->assertSame( 'new-key-abcdefghij', Crypto::decrypt( $stored ) );
	}

	public function test_clear_box_removes_the_secret_even_with_a_value_typed(): void {
		$this->options['eemts_outbound_webhook_secret'] = Crypto::encrypt( 'whsec' );

		$_POST['webhook_secret']       = 'typed-by-mistake';
		$_POST['webhook_secret_clear'] = '1';
		self::save( 'eemts_outbound_webhook_secret', 'webhook_secret', false );

		$this->assertSame( '', $this->options['eemts_outbound_webhook_secret'] );
	}

	public function test_json_is_saved_without_text_sanitizing(): void {
		$json = "{\n  \"type\": \"service_account\",\n  \"private_key\": \"-----BEGIN PRIVATE KEY-----\\nabc\\n\"\n}";
		$_POST['service_json'] = addslashes( $json ); // WordPress slashes $_POST; the handler unslashes.
		self::save( 'eemts_drive_service_json', 'service_json', false );

		$this->assertSame( $json, Crypto::decrypt( $this->options['eemts_drive_service_json'] ) );
	}

	public function test_placeholder_never_contains_the_secret(): void {
		$secret = 'AIzaSyD-very-secret-key-WXYZ';
		$ph     = self::callPrivate( AdminMenu::class, 'secret_placeholder', $secret, 'hint' );

		$this->assertStringNotContainsString( 'very-secret', $ph );
		$this->assertStringContainsString( 'WXYZ', $ph );
		$this->assertSame( 'hint', self::callPrivate( AdminMenu::class, 'secret_placeholder', '', 'hint' ) );
		// Short secrets do not reveal a tail at all.
		$this->assertStringNotContainsString( 'abcd', self::callPrivate( AdminMenu::class, 'secret_placeholder', 'abcd', 'hint' ) );
	}

	public function test_drive_placeholder_names_the_account_not_the_key(): void {
		\Brain\Monkey\Functions\when( 'sanitize_email' )->returnArg();
		$json = '{"type":"service_account","client_email":"bot@proj.iam.gserviceaccount.com","private_key":"-----BEGIN PRIVATE KEY-----\nSECRETBODY\n"}';
		$ph   = self::callPrivate( AdminMenu::class, 'service_json_placeholder', $json );

		$this->assertStringContainsString( 'bot@proj.iam.gserviceaccount.com', $ph );
		$this->assertStringNotContainsString( 'SECRETBODY', $ph );
	}
}
