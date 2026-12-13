<?php
namespace EEMTS\Security;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Crypto {

	private const PREFIX = 'enc:v1:';
	private const CIPHER = 'aes-256-cbc';

	private static function get_key_material(): array {
		$salt    = function_exists( 'wp_salt' ) ? wp_salt( 'auth' ) : ( defined( 'AUTH_KEY' ) ? AUTH_KEY : 'eemts-fallback-key' );
		$enc_key = hash( 'sha256', $salt . '|eemts-enc', true );
		$mac_key = hash( 'sha256', $salt . '|eemts-mac', true );
		return [ $enc_key, $mac_key ];
	}

	/**
	 * Encrypts sensitive strings (API keys, Google Service Account JSON) at rest.
	 */
	public static function encrypt( string $plaintext ): string {
		$clean = trim( $plaintext );
		if ( $clean === '' ) {
			return '';
		}
		if ( strpos( $clean, self::PREFIX ) === 0 ) {
			return $clean;
		}
		if ( ! function_exists( 'openssl_encrypt' ) ) {
			self::warn_unavailable();
			return $clean;
		}

		[ $enc_key, $mac_key ] = self::get_key_material();
		$iv_len                = openssl_cipher_iv_length( self::CIPHER );
		$iv                    = random_bytes( $iv_len > 0 ? $iv_len : 16 );
		$ciphertext            = openssl_encrypt( $clean, self::CIPHER, $enc_key, OPENSSL_RAW_DATA, $iv );
		if ( false === $ciphertext ) {
			return $clean;
		}

		$mac = hash_hmac( 'sha256', $iv . $ciphertext, $mac_key, true );
		return self::PREFIX . base64_encode( $iv . $mac . $ciphertext );
	}

	/**
	 * Transparently decrypts encrypted values; safely returns legacy plaintext values as-is.
	 */
	public static function decrypt( string $stored ): string {
		$clean = trim( $stored );
		if ( $clean === '' ) {
			return '';
		}
		if ( strpos( $clean, self::PREFIX ) !== 0 ) {
			return $clean; // Backward-compatible with pre-1.3.1 plaintext options
		}
		if ( ! function_exists( 'openssl_decrypt' ) ) {
			return '';
		}

		$raw = base64_decode( substr( $clean, strlen( self::PREFIX ) ), true );
		if ( false === $raw ) {
			return '';
		}

		$iv_len = openssl_cipher_iv_length( self::CIPHER );
		if ( strlen( $raw ) <= ( $iv_len + 32 ) ) {
			return '';
		}

		$iv         = substr( $raw, 0, $iv_len );
		$mac        = substr( $raw, $iv_len, 32 );
		$ciphertext = substr( $raw, $iv_len + 32 );

		[ $enc_key, $mac_key ] = self::get_key_material();
		$calc_mac              = hash_hmac( 'sha256', $iv . $ciphertext, $mac_key, true );
		if ( ! hash_equals( $mac, $calc_mac ) ) {
			return '';
		}

		$plain = openssl_decrypt( $ciphertext, self::CIPHER, $enc_key, OPENSSL_RAW_DATA, $iv );
		return false !== $plain ? $plain : '';
	}

	/**
	 * Reads a secret from a wp-config.php constant first, otherwise decrypts from wp_options.
	 */
	/**
	 * True when secrets can be encrypted at rest (OpenSSL available).
	 */
	public static function is_available(): bool {
		return function_exists( 'openssl_encrypt' ) && function_exists( 'openssl_decrypt' );
	}

	/**
	 * Records (once per request) that a secret had to be stored without encryption.
	 * Note: encryption keys derive from the WordPress AUTH salt; rotating salts makes
	 * previously stored secrets unreadable, so re-enter API keys / SMTP passwords after rotation.
	 */
	private static function warn_unavailable(): void {
		static $warned = false;
		if ( $warned ) {
			return;
		}
		$warned = true;
		if ( class_exists( '\EEMTS\Logging\SystemLogger' ) ) {
			\EEMTS\Logging\SystemLogger::caution( 'security', 'PHP OpenSSL extension unavailable: an EEMTS secret was stored WITHOUT encryption. Enable OpenSSL and re-save credentials.' );
		}
	}

	public static function get_secret_option( string $option_name, string $constant_name = '' ): string {
		if ( $constant_name !== '' && defined( $constant_name ) ) {
			return trim( (string) constant( $constant_name ) );
		}
		return self::decrypt( (string) get_option( $option_name, '' ) );
	}
}
