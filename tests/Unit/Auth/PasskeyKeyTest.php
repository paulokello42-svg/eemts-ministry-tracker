<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Auth;

use EEMTS\Auth\SessionManager;
use EEMTS\Tests\TestCase;

/**
 * WebAuthn: the passkey public key comes from the authenticator's COSE_Key, never from the client.
 */
final class PasskeyKeyTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		if ( ! function_exists( 'openssl_pkey_get_private' ) ) {
			$this->markTestSkipped( 'OpenSSL extension is not enabled.' );
		}
	}

	private static function fixtureKey( string $name ): \OpenSSLAsymmetricKey {
		$key = openssl_pkey_get_private( (string) file_get_contents( dirname( __DIR__, 2 ) . '/fixtures/' . $name ) );
		self::assertNotFalse( $key, $name );
		return $key;
	}

	private static function esCose( \OpenSSLAsymmetricKey $key ): array {
		$ec = openssl_pkey_get_details( $key )['ec'];
		return [ 1 => 2, 3 => -7, -1 => 1, -2 => str_pad( $ec['x'], 32, "\0", STR_PAD_LEFT ), -3 => str_pad( $ec['y'], 32, "\0", STR_PAD_LEFT ) ];
	}

	public function test_es256_cose_key_converts_to_the_matching_public_key(): void {
		$priv = self::fixtureKey( 'passkey-es256-private.pem' );
		$res  = SessionManager::cose_key_to_pem( self::esCose( $priv ) );

		$this->assertSame( -7, $res['alg'] ?? null, json_encode( $res ) );
		$this->assertSame( openssl_pkey_get_details( $priv )['key'], $res['pem'] );

		openssl_sign( 'authData|clientDataHash', $sig, $priv, OPENSSL_ALGO_SHA256 );
		$this->assertSame( 1, openssl_verify( 'authData|clientDataHash', $sig, $res['pem'], OPENSSL_ALGO_SHA256 ) );
	}

	public function test_signature_from_another_key_does_not_verify(): void {
		$res = SessionManager::cose_key_to_pem( self::esCose( self::fixtureKey( 'passkey-es256-private.pem' ) ) );
		openssl_sign( 'payload', $sig, self::fixtureKey( 'attacker-es256-private.pem' ), OPENSSL_ALGO_SHA256 );

		$this->assertSame( 0, openssl_verify( 'payload', $sig, $res['pem'], OPENSSL_ALGO_SHA256 ) );
	}

	public function test_rs256_cose_key_converts_to_the_matching_public_key(): void {
		$priv = self::fixtureKey( 'passkey-rs256-private.pem' );
		$rsa  = openssl_pkey_get_details( $priv )['rsa'];
		$res  = SessionManager::cose_key_to_pem( [ 1 => 3, 3 => -257, -1 => $rsa['n'], -2 => $rsa['e'] ] );

		$this->assertSame( -257, $res['alg'] ?? null, json_encode( $res ) );
		$this->assertSame( openssl_pkey_get_details( $priv )['key'], $res['pem'] );
	}

	public function test_point_not_on_the_curve_is_rejected(): void {
		$cose      = self::esCose( self::fixtureKey( 'passkey-es256-private.pem' ) );
		$cose[-3]  = str_repeat( "\x01", 32 );
		$this->assertArrayHasKey( 'error', SessionManager::cose_key_to_pem( $cose ) );
	}

	public function test_unsupported_or_weak_keys_are_rejected(): void {
		$es = self::esCose( self::fixtureKey( 'passkey-es256-private.pem' ) );

		$this->assertArrayHasKey( 'error', SessionManager::cose_key_to_pem( [ 1 => 1, 3 => -8, -1 => 6, -2 => str_repeat( 'a', 32 ) ] ), 'EdDSA is not supported.' );
		$this->assertArrayHasKey( 'error', SessionManager::cose_key_to_pem( array_replace( $es, [ -1 => 2 ] ) ), 'Only P-256 (crv 1) is accepted.' );
		$this->assertArrayHasKey( 'error', SessionManager::cose_key_to_pem( [ 1 => 2, 3 => -7, -1 => 1, -2 => 'short', -3 => $es[-3] ] ) );
		$this->assertArrayHasKey( 'error', SessionManager::cose_key_to_pem( [ 1 => 3, 3 => -257, -1 => str_repeat( "\xff", 128 ), -2 => "\x01\x00\x01" ] ), 'RSA-1024 is too weak.' );
		$this->assertArrayHasKey( 'error', SessionManager::cose_key_to_pem( [] ) );
	}
}
