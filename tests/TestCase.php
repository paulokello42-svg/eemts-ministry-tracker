<?php
declare( strict_types=1 );

namespace EEMTS\Tests;

use Brain\Monkey;
use Brain\Monkey\Functions;
use EEMTS\Tests\Doubles\FakeWpdb;
use EEMTS\Tests\Doubles\NonceCheckFailed;
use EEMTS\Tests\Doubles\WpDieException;
use Mockery\Adapter\Phpunit\MockeryPHPUnitIntegration;

/**
 * Base class for EEMTS unit tests.
 *
 * Every test gets:
 *  - a fresh Brain Monkey session (WordPress functions are undefined unless the test stubs them, so
 *    an unexpected WordPress call fails the test instead of silently passing);
 *  - a fresh FakeWpdb in $GLOBALS['wpdb'];
 *  - superglobals restored and every EEMTS class's static per-request caches reset.
 *
 * Helpers below stub the core functions most plugin code paths need, with the same semantics as
 * WordPress for the inputs the tests use. Tests opt in so each test states what it depends on.
 */
abstract class TestCase extends \PHPUnit\Framework\TestCase {
	use MockeryPHPUnitIntegration;

	protected FakeWpdb $wpdb;

	/** @var array<string, mixed> In-memory transients (see stubTransients()). */
	protected array $transients = [];

	/** @var array<string, mixed> In-memory options (see stubOptions()). */
	protected array $options = [];

	/** @var array<string, array<mixed>> */
	private array $superglobalBackup = [];

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();

		$this->superglobalBackup = [
			'_COOKIE' => $_COOKIE,
			'_SERVER' => $_SERVER,
			'_POST'   => $_POST,
			'_GET'    => $_GET,
		];
		$_COOKIE = [];
		$_POST   = [];
		$_GET    = [];
		$_SERVER['REMOTE_ADDR'] = '203.0.113.10';
		unset( $_SERVER['HTTP_X_EEMTS_SESSION'] );

		$this->wpdb         = new FakeWpdb();
		$GLOBALS['wpdb']    = $this->wpdb;
		$this->transients   = [];
		$this->options      = [];

		self::resetPluginStaticState();
	}

	protected function tearDown(): void {
		foreach ( $this->superglobalBackup as $name => $value ) {
			$GLOBALS[ $name ] = $value;
		}
		unset( $GLOBALS['wpdb'] );
		Monkey\tearDown();
		parent::tearDown();
	}

	/**
	 * Restores every static property declared by EEMTS classes to its declared default, so per-request
	 * memo caches (session email, RBAC context, roles) never leak between tests.
	 */
	public static function resetPluginStaticState(): void {
		foreach ( get_declared_classes() as $class ) {
			if ( 0 !== strpos( $class, 'EEMTS\\' ) || 0 === strpos( $class, 'EEMTS\\Tests\\' ) ) {
				continue;
			}
			$ref = new \ReflectionClass( $class );
			foreach ( $ref->getProperties( \ReflectionProperty::IS_STATIC ) as $prop ) {
				if ( $prop->getDeclaringClass()->getName() !== $class || ! $prop->hasDefaultValue() ) {
					continue;
				}
				$prop->setAccessible( true );
				$prop->setValue( null, $prop->getDefaultValue() );
			}
		}
	}

	/** Invokes a private/protected static method on a plugin class. */
	protected static function callPrivate( string $class, string $method, ...$args ) {
		$ref = new \ReflectionMethod( $class, $method );
		$ref->setAccessible( true );
		return $ref->invoke( null, ...$args );
	}

	/** Sets a private static property on a plugin class. */
	protected static function setPrivateStatic( string $class, string $property, $value ): void {
		$ref = new \ReflectionProperty( $class, $property );
		$ref->setAccessible( true );
		$ref->setValue( null, $value );
	}

	/**
	 * Escaping, translation, sanitisation and salt functions with core semantics for the inputs used
	 * in these tests.
	 */
	protected function stubWordPressBasics(): void {
		Functions\stubEscapeFunctions();
		Functions\stubTranslationFunctions();
		Functions\stubs(
			[
				'wp_unslash'          => static function ( $value ) {
					return is_string( $value ) ? stripslashes( $value ) : ( is_array( $value ) ? array_map( 'stripslashes', $value ) : $value );
				},
				'wp_strip_all_tags'   => static function ( $text ) {
					$text = (string) preg_replace( '@<(script|style)[^>]*?>.*?</\\1>@si', '', (string) $text );
					return trim( strip_tags( $text ) );
				},
				'sanitize_text_field' => static function ( $str ) {
					// Core: strip tags, drop line breaks/tabs, collapse whitespace, remove %-encoded octets, trim.
					$s = (string) preg_replace( '@<(script|style)[^>]*?>.*?</\\1>@si', '', (string) $str );
					$s = strip_tags( $s );
					$s = (string) preg_replace( '/[\r\n\t ]+/', ' ', $s );
					$s = (string) preg_replace( '/%[a-f0-9]{2}/i', '', $s );
					return trim( $s );
				},
				'sanitize_key'        => static function ( $key ) {
					return (string) preg_replace( '/[^a-z0-9_\-]/', '', strtolower( (string) $key ) );
				},
				'sanitize_email'      => static function ( $email ) {
					return (string) filter_var( trim( (string) $email ), FILTER_SANITIZE_EMAIL );
				},
				'is_email'            => static function ( $email ) {
					$email = (string) $email;
					return false !== filter_var( $email, FILTER_VALIDATE_EMAIL ) ? $email : false;
				},
				'sanitize_title'      => static function ( $title ) {
					return trim( (string) preg_replace( '/[^a-z0-9]+/', '-', strtolower( (string) $title ) ), '-' );
				},
				// Brain Monkey's esc_url stub leaves quotes and angle brackets in place; core strips them.
				'esc_url'             => static function ( $url ) {
					$url = (string) preg_replace( '|[^a-z0-9-~+_.?#=!&;,/:%@$\|*\'()\[\]\x80-\xff]|i', '', trim( (string) $url ) );
					if ( '' === $url || ! preg_match( '#^(https?:|mailto:|/|\#|\?)#i', $url ) ) {
						return '';
					}
					return str_replace( [ '&amp;', '&', "'" ], [ '&#038;', '&#038;', '&#039;' ], $url );
				},
				'esc_url_raw'         => static function ( $url ) {
					$url = trim( (string) $url );
					return preg_match( '#^https?://#i', $url ) ? $url : '';
				},
				'absint'              => static function ( $v ) {
					return abs( (int) $v );
				},
				'wp_salt'             => static function ( $scheme = 'auth' ) {
					return 'eemts-unit-test-salt|' . $scheme;
				},
				'wp_json_encode'      => static function ( $data, $flags = 0 ) {
					return json_encode( $data, $flags );
				},
				'home_url'            => static function ( $path = '' ) {
					return 'https://portal.example.org/' . ltrim( (string) $path, '/' );
				},
				'site_url'            => static function ( $path = '' ) {
					return 'https://portal.example.org/' . ltrim( (string) $path, '/' );
				},
				'is_ssl'              => true,
				'wp_parse_url'        => static function ( $url, $component = -1 ) {
					return parse_url( (string) $url, $component );
				},
				'wp_rand'             => static function ( $min = 0, $max = 0 ) {
					return 2; // Deterministic: never triggers the 1-in-50 opportunistic session purge.
				},
			]
		);
	}

	/** In-memory get/set/delete_transient backed by $this->transients. */
	protected function stubTransients(): void {
		Functions\when( 'get_transient' )->alias(
			function ( $key ) {
				return $this->transients[ $key ] ?? false;
			}
		);
		Functions\when( 'set_transient' )->alias(
			function ( $key, $value, $ttl = 0 ) {
				$this->transients[ $key ] = $value;
				return true;
			}
		);
		Functions\when( 'delete_transient' )->alias(
			function ( $key ) {
				unset( $this->transients[ $key ] );
				return true;
			}
		);
	}

	/** In-memory get/update/delete_option backed by $this->options. */
	protected function stubOptions(): void {
		Functions\when( 'get_option' )->alias(
			function ( $key, $default = false ) {
				return array_key_exists( $key, $this->options ) ? $this->options[ $key ] : $default;
			}
		);
		Functions\when( 'update_option' )->alias(
			function ( $key, $value ) {
				$this->options[ $key ] = $value;
				return true;
			}
		);
		Functions\when( 'delete_option' )->alias(
			function ( $key ) {
				unset( $this->options[ $key ] );
				return true;
			}
		);
	}

	/** wp_die() ends the request in core; here it throws so tests can assert the request stopped. */
	protected function stubWpDie(): void {
		Functions\when( 'wp_die' )->alias(
			static function ( $message = '' ) {
				throw new WpDieException( is_string( $message ) ? $message : 'wp_die' );
			}
		);
	}

	/** Makes check_admin_referer() behave like core with an invalid or missing nonce. */
	protected function failNonceChecks(): void {
		Functions\when( 'check_admin_referer' )->alias(
			static function ( $action = -1 ) {
				throw new NonceCheckFailed( 'Nonce check failed for action: ' . (string) $action );
			}
		);
		Functions\when( 'check_ajax_referer' )->alias(
			static function ( $action = -1 ) {
				throw new NonceCheckFailed( 'AJAX nonce check failed for action: ' . (string) $action );
			}
		);
	}

	/** Asserts that nothing was written to the database (insert/update/delete/replace/DML query). */
	protected function assertNoDatabaseWrites( string $context = '' ): void {
		$writes = $this->wpdb->writes();
		$this->assertSame(
			[],
			$writes,
			( '' !== $context ? $context . ': ' : '' ) . 'expected no database writes, got ' . count( $writes ) . ': ' . json_encode( $writes )
		);
	}
}
