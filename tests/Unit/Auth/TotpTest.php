<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Auth;

use EEMTS\Auth\UserManager;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * Authenticator-app 2FA (RFC 6238, SHA-1, 6 digits, 30 s steps).
 */
final class TotpTest extends TestCase {

	/** RFC 6238 Appendix B seed "12345678901234567890" in base32. */
	private const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

	/** RFC 6238 Appendix B SHA-1 vectors, truncated to 6 digits. */
	public static function rfcVectors(): array {
		return [
			'T=59'          => [ 59, '287082' ],
			'T=1111111109'  => [ 1111111109, '081804' ],
			'T=1111111111'  => [ 1111111111, '050471' ],
			'T=1234567890'  => [ 1234567890, '005924' ],
			'T=2000000000'  => [ 2000000000, '279037' ],
			'T=20000000000' => [ 20000000000, '353130' ],
		];
	}

	#[DataProvider( 'rfcVectors' )]
	public function test_matches_rfc6238_reference_vectors( int $time, string $code ): void {
		$this->assertSame( intdiv( $time, 30 ), UserManager::verify_totp_code_step( self::RFC_SECRET, $code, 0, $time ) );
	}

	public function test_accepts_one_step_of_clock_drift_and_no_more(): void {
		$t = 1234567890; // code 005924 belongs to step 41152263
		$this->assertSame( 41152263, UserManager::verify_totp_code_step( self::RFC_SECRET, '005924', 1, $t + 30 ) );
		$this->assertSame( 41152263, UserManager::verify_totp_code_step( self::RFC_SECRET, '005924', 1, $t - 30 ) );
		$this->assertNull( UserManager::verify_totp_code_step( self::RFC_SECRET, '005924', 1, $t + 90 ) );
		$this->assertNull( UserManager::verify_totp_code_step( self::RFC_SECRET, '005924', 0, $t + 30 ) );
	}

	public function test_secret_is_normalised_lowercase_and_spaced(): void {
		$pretty = strtolower( implode( ' ', str_split( self::RFC_SECRET, 4 ) ) );
		$this->assertSame( 41152263, UserManager::verify_totp_code_step( $pretty, '005924', 0, 1234567890 ) );
	}

	public function test_code_formatting_is_tolerated(): void {
		$this->assertSame( 41152263, UserManager::verify_totp_code_step( self::RFC_SECRET, '005 924', 0, 1234567890 ) );
	}

	public static function malformedCodes(): array {
		return [
			'empty'       => [ '' ],
			'five digits' => [ '05924' ],
			'seven'       => [ '0059240' ],
			'letters'     => [ 'abcdef' ],
			'wrong code'  => [ '005925' ],
		];
	}

	#[DataProvider( 'malformedCodes' )]
	public function test_rejects_malformed_or_wrong_codes( string $code ): void {
		$this->assertNull( UserManager::verify_totp_code_step( self::RFC_SECRET, $code, 1, 1234567890 ) );
	}

	public function test_empty_secret_never_verifies(): void {
		$this->assertNull( UserManager::verify_totp_code_step( '   ', '005924', 1, 1234567890 ) );
		$this->assertFalse( UserManager::verify_totp_code( '', '005924' ) );
	}

	public function test_verify_totp_code_uses_the_current_time(): void {
		$secret = UserManager::generate_totp_secret();
		$key    = self::callPrivate( UserManager::class, 'base32_decode_secret', $secret );
		$code   = self::hotp( $key, intdiv( time(), 30 ) );
		$this->assertTrue( UserManager::verify_totp_code( $secret, $code ) );
	}

	public function test_generated_secrets_are_valid_base32_and_unique(): void {
		$a = UserManager::generate_totp_secret();
		$b = UserManager::generate_totp_secret();
		$this->assertMatchesRegularExpression( '/^[A-Z2-7]{20}$/', $a );
		$this->assertNotSame( $a, $b );
		$this->assertSame( 32, strlen( UserManager::generate_totp_secret( 32 ) ) );
	}

	public function test_base32_decode_matches_rfc4648(): void {
		$this->assertSame( '12345678901234567890', self::callPrivate( UserManager::class, 'base32_decode_secret', self::RFC_SECRET ) );
		$this->assertSame( 'foobar', self::callPrivate( UserManager::class, 'base32_decode_secret', 'MZXW6YTBOI======' ) );
		$this->assertSame( '', self::callPrivate( UserManager::class, 'base32_decode_secret', '!!!' ) );
	}

	/** Independent RFC 4226 implementation used as the oracle. */
	private static function hotp( string $key, int $counter ): string {
		$hash   = hash_hmac( 'sha1', pack( 'J', $counter ), $key, true );
		$offset = ord( $hash[19] ) & 0xf;
		$value  = unpack( 'N', substr( $hash, $offset, 4 ) )[1] & 0x7fffffff;
		return str_pad( (string) ( $value % 1000000 ), 6, '0', STR_PAD_LEFT );
	}
}
