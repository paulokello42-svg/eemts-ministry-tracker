<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Security;

use Brain\Monkey\Functions;
use EEMTS\Security\Crypto;
use EEMTS\Tests\TestCase;

/**
 * Secrets at rest (API keys, SMTP passwords, service-account JSON): AES-256-CBC + HMAC-SHA256.
 */
final class CryptoTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		if ( ! function_exists( 'openssl_encrypt' ) ) {
			$this->markTestSkipped( 'OpenSSL extension is not enabled.' );
		}
		$this->stubWordPressBasics();
	}

	public function test_round_trip(): void {
		$secret = '{"type":"service_account","private_key":"-----BEGIN PRIVATE KEY-----\nabc\n"}';
		$stored = Crypto::encrypt( $secret );

		$this->assertStringStartsWith( 'enc:v1:', $stored );
		$this->assertStringNotContainsString( 'service_account', $stored );
		$this->assertSame( $secret, Crypto::decrypt( $stored ) );
	}

	public function test_each_encryption_uses_a_fresh_iv(): void {
		$this->assertNotSame( Crypto::encrypt( 'same-secret' ), Crypto::encrypt( 'same-secret' ) );
	}

	public function test_already_encrypted_values_are_not_double_encrypted(): void {
		$stored = Crypto::encrypt( 'sk-live-123' );
		$this->assertSame( $stored, Crypto::encrypt( $stored ) );
	}

	public function test_empty_values_stay_empty(): void {
		$this->assertSame( '', Crypto::encrypt( '   ' ) );
		$this->assertSame( '', Crypto::decrypt( '' ) );
	}

	public function test_legacy_plaintext_passes_through(): void {
		$this->assertSame( 'legacy-plain-api-key', Crypto::decrypt( 'legacy-plain-api-key' ) );
	}

	public function test_tampered_ciphertext_is_rejected(): void {
		$stored = Crypto::encrypt( 'smtp-password' );
		$raw    = base64_decode( substr( $stored, 7 ) );
		$raw[ strlen( $raw ) - 1 ] = chr( ord( $raw[ strlen( $raw ) - 1 ] ) ^ 0x01 );

		$this->assertSame( '', Crypto::decrypt( 'enc:v1:' . base64_encode( $raw ) ) );
	}

	public function test_garbage_and_truncated_payloads_are_rejected(): void {
		$this->assertSame( '', Crypto::decrypt( 'enc:v1:not base64!!' ) );
		$this->assertSame( '', Crypto::decrypt( 'enc:v1:' . base64_encode( str_repeat( 'x', 40 ) ) ) );
	}

	public function test_a_different_site_salt_cannot_decrypt(): void {
		$stored = Crypto::encrypt( 'webhook-secret' );

		Functions\when( 'wp_salt' )->justReturn( 'another-site-salt' );
		$this->assertSame( '', Crypto::decrypt( $stored ) );
	}

	public function test_get_secret_option_prefers_constant_then_decrypts_option(): void {
		$this->stubOptions();
		$this->options['eemts_api_key'] = Crypto::encrypt( 'from-option' );

		$this->assertSame( 'from-option', Crypto::get_secret_option( 'eemts_api_key', 'EEMTS_TEST_UNDEFINED_CONSTANT' ) );

		define( 'EEMTS_TEST_SECRET_CONSTANT', '  from-wp-config  ' );
		$this->assertSame( 'from-wp-config', Crypto::get_secret_option( 'eemts_api_key', 'EEMTS_TEST_SECRET_CONSTANT' ) );
	}
}
