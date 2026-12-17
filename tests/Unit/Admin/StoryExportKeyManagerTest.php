<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Admin;

use Brain\Monkey\Functions;
use EEMTS\Admin\AdminMenu;
use EEMTS\Admin\Tabs\AnalyticsTab;
use EEMTS\Api\StoryExportKeyManager;
use EEMTS\Logging\SystemLogger;
use EEMTS\Security\Crypto;
use EEMTS\Tests\TestCase;

final class StoryExportKeyManagerTest extends TestCase {

	/** @var array<string, mixed> */
	private array $optionAutoloads = [];

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubTransients();
		$this->stubOptionsWithAutoload();
		Functions\stubs(
			[
				'current_time' => '2026-12-17 12:00:00',
				'wp_kses_post' => static fn ( $s ): string => (string) $s,
			]
		);
	}

	private function stubOptionsWithAutoload(): void {
		Functions\when( 'get_option' )->alias(
			function ( $key, $default = false ) {
				return array_key_exists( $key, $this->options ) ? $this->options[ $key ] : $default;
			}
		);
		Functions\when( 'update_option' )->alias(
			function ( $key, $value, $autoload = null ) {
				$this->options[ $key ] = $value;
				if ( null !== $autoload ) {
					$this->optionAutoloads[ $key ] = $autoload;
				}
				return true;
			}
		);
		Functions\when( 'delete_option' )->alias(
			function ( $key ) {
				unset( $this->options[ $key ], $this->optionAutoloads[ $key ] );
				return true;
			}
		);
	}

	public function test_create_list_verify_rotate_and_revoke_lifecycle(): void {
		$created = StoryExportKeyManager::create_key( 'Global Comms Feed', 'admin@example.org' );
		$this->assertStringStartsWith( StoryExportKeyManager::KEY_PREFIX, $created['key'] );
		$this->assertNotEmpty( $created['id'] );
		$this->assertSame( 'Global Comms Feed', $created['meta']['label'] );
		$this->assertSame( 'active', $created['meta']['status'] );
		$this->assertSame( false, $this->optionAutoloads[ StoryExportKeyManager::OPTION_KEYS ] ?? null );

		// Raw secret is encrypted at rest and never exposed in list_keys().
		$stored_raw = json_decode( (string) $this->options[ StoryExportKeyManager::OPTION_KEYS ], true );
		$this->assertIsArray( $stored_raw );
		$this->assertCount( 1, $stored_raw );
		if ( Crypto::is_available() ) {
			$this->assertStringStartsWith( 'enc:v1:', (string) $stored_raw[0]['secret_enc'] );
		}
		$this->assertNotSame( $created['key'], $stored_raw[0]['secret_enc'] );

		$listed = StoryExportKeyManager::list_keys();
		$this->assertCount( 1, $listed );
		$this->assertArrayNotHasKey( 'secret_enc', $listed[0] );
		$this->assertArrayNotHasKey( 'key', $listed[0] );
		$this->assertSame( $created['id'], $listed[0]['id'] );
		$this->assertSame( '', $listed[0]['last_used_at'] );

		// Verification rejects wrong keys and accepts the real key.
		$this->assertNull( StoryExportKeyManager::verify_key( '' ) );
		$this->assertNull( StoryExportKeyManager::verify_key( 'wrong_prefix_123456' ) );
		$this->assertNull( StoryExportKeyManager::verify_key( $created['key'] . 'x' ) );

		$verified = StoryExportKeyManager::verify_key( $created['key'] );
		$this->assertNotNull( $verified );
		$this->assertSame( $created['id'], $verified['id'] );
		$this->assertSame( 'Global Comms Feed', $verified['label'] );
		$this->assertSame( false, $this->optionAutoloads[ StoryExportKeyManager::OPTION_LAST_USED ] ?? null );

		$listed_after_use = StoryExportKeyManager::list_keys();
		$this->assertNotSame( '', $listed_after_use[0]['last_used_at'] );

		// Throttling: immediate second verify_key() does not rewrite OPTION_LAST_USED within 60s.
		$first_map = $this->options[ StoryExportKeyManager::OPTION_LAST_USED ];
		$this->assertNotNull( StoryExportKeyManager::verify_key( $created['key'] ) );
		$this->assertSame( $first_map, $this->options[ StoryExportKeyManager::OPTION_LAST_USED ] );

		// Rotate key: old key revoked & fails verification; new key active & references rotated_from.
		$rotated = StoryExportKeyManager::rotate_key( $created['id'], 'admin@example.org' );
		$this->assertNotNull( $rotated );
		$this->assertNotSame( $created['id'], $rotated['id'] );
		$this->assertNotSame( $created['key'], $rotated['key'] );
		$this->assertSame( $created['id'], $rotated['meta']['rotated_from'] );
		$this->assertNull( StoryExportKeyManager::verify_key( $created['key'] ) );
		$this->assertSame( $rotated['id'], StoryExportKeyManager::verify_key( $rotated['key'] )['id'] );
		$this->assertNull( StoryExportKeyManager::rotate_key( $created['id'], 'admin@example.org' ), 'Already-revoked key cannot be rotated again.' );
		$this->assertNull( StoryExportKeyManager::rotate_key( 'non-existent-id', 'admin@example.org' ) );

		// Revoke replacement key.
		$this->assertFalse( StoryExportKeyManager::revoke_key( 'missing-id', 'admin@example.org' ) );
		$this->assertTrue( StoryExportKeyManager::revoke_key( $rotated['id'], 'admin@example.org' ) );
		$this->assertNull( StoryExportKeyManager::verify_key( $rotated['key'] ) );

		// Audit log writes recorded CREATE, ROTATE, and REVOKE events.
		$audits  = array_values( array_filter( $this->wpdb->calls, static fn ( array $c ): bool => 'insert' === $c['method'] && str_contains( $c['query'], 'eemts_audit_logs' ) ) );
		$actions = array_map( static fn ( array $c ): string => (string) ( $c['args'][0]['action_type'] ?? '' ), $audits );
		$this->assertSame(
			[ 'STORY_EXPORT_KEY_CREATED', 'STORY_EXPORT_KEY_ROTATED', 'STORY_EXPORT_KEY_REVOKED' ],
			$actions
		);
	}

	public function test_admin_handlers_create_rotate_revoke_and_analytics_tab_one_time_reveal(): void {
		Functions\stubs(
			[
				'check_admin_referer' => static fn (): int => 1,
				'current_user_can'    => static fn ( string $cap ): bool => 'manage_options' === $cap,
				'get_current_user_id' => static fn (): int => 42,
				'wp_get_current_user' => static fn (): object => (object) [ 'user_email' => 'admin@example.org', 'display_name' => 'Site Admin' ],
				'admin_url'           => static fn ( string $path = '' ): string => 'https://portal.example.org/wp-admin/' . ltrim( $path, '/' ),
				'rest_url'            => static fn ( string $path = '' ): string => 'https://portal.example.org/wp-json/' . ltrim( $path, '/' ),
				'wp_nonce_field'      => static fn ( string $action ): string => '<input type="hidden" name="_wpnonce" value="n-' . $action . '">',
				'wp_generate_password'=> static fn (): string => 'generated_bi_key_1234',
				'number_format_i18n'  => static fn ( $number, int $decimals = 0 ): string => number_format( (float) $number, $decimals ),
			]
		);

		$redirects = [];
		Functions\when( 'wp_safe_redirect' )->alias(
			static function ( string $url ) use ( &$redirects ): bool {
				$redirects[] = $url;
				throw new \RuntimeException( 'redirect:' . $url );
			}
		);

		// 1. Create key via AdminMenu handler.
		$_POST['key_label'] = 'Partner Portal Key';
		try {
			AdminMenu::post_create_story_export_key();
		} catch ( \RuntimeException $e ) {
			$this->assertStringContainsString( 'updated=1', $e->getMessage() );
		}
		$reveal = $this->transients['eemts_story_export_new_key_42'] ?? null;
		$this->assertIsArray( $reveal );
		$plain_key = (string) $reveal['key'];
		$key_id    = (string) $reveal['id'];
		$this->assertStringStartsWith( StoryExportKeyManager::KEY_PREFIX, $plain_key );

		// 2. Render AnalyticsTab: shows one-time key once and deletes transient immediately.
		$this->wpdb->on( 'get_var', '/eemts_telemetry_events/', 0 );
		$this->wpdb->on( 'get_results', '/eemts_telemetry_events/', [] );
		ob_start();
		try {
			AnalyticsTab::render( 'Webhook placeholder', '', 'BI placeholder' );
			$html = (string) ob_get_contents();
		} finally {
			ob_end_clean();
		}

		$this->assertStringContainsString( 'Story Export API Keys', $html );
		$this->assertStringContainsString( $plain_key, $html );
		$this->assertStringContainsString( 'Partner Portal Key', $html );
		$this->assertStringNotContainsString( 'class="eemts-icon-xs"', $html );
		$this->assertArrayNotHasKey( 'eemts_story_export_new_key_42', $this->transients );

		// Second render no longer exposes the plaintext key.
		ob_start();
		try {
			AnalyticsTab::render( 'Webhook placeholder', '', 'BI placeholder' );
			$html2 = (string) ob_get_contents();
		} finally {
			ob_end_clean();
		}
		$this->assertStringNotContainsString( $plain_key, $html2 );

		// 3. Rotate and revoke via AdminMenu handlers.
		$_POST['key_id'] = $key_id;
		try {
			AdminMenu::post_rotate_story_export_key();
		} catch ( \RuntimeException $e ) {
			$this->assertStringContainsString( 'updated=1', $e->getMessage() );
		}
		$rotated_reveal = $this->transients['eemts_story_export_new_key_42'] ?? null;
		$this->assertIsArray( $rotated_reveal );
		$this->assertNotSame( $key_id, $rotated_reveal['id'] );

		$_POST['key_id'] = (string) $rotated_reveal['id'];
		try {
			AdminMenu::post_revoke_story_export_key();
		} catch ( \RuntimeException $e ) {
			$this->assertStringContainsString( 'updated=1', $e->getMessage() );
		}
		$keys_final = StoryExportKeyManager::list_keys();
		$this->assertCount( 2, $keys_final );
		$this->assertSame( 'revoked', $keys_final[0]['status'] );
		$this->assertSame( 'revoked', $keys_final[1]['status'] );
	}
}
