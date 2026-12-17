<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Api;

use EEMTS\Storage\LocalMediaStore;
use EEMTS\Tests\TestCase;

/**
 * 6.11.2 security & integrity regression guards.
 */
final class SecurityHardeningTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
	}

	public function test_story_bundle_rejects_cross_record_story_id_idor(): void {
		\Brain\Monkey\Functions\when( 'wp_upload_dir' )->justReturn( [ 'basedir' => sys_get_temp_dir() . '/eemts-test-uploads', 'baseurl' => 'https://example.org/uploads' ] );
		\Brain\Monkey\Functions\when( 'trailingslashit' )->alias( static fn ( string $s ): string => rtrim( $s, '/\\' ) . '/' );
		\Brain\Monkey\Functions\when( 'wp_normalize_path' )->alias( static fn ( string $p ): string => str_replace( '\\', '/', $p ) );
		\Brain\Monkey\Functions\when( 'wp_mkdir_p' )->justReturn( true );
		\Brain\Monkey\Functions\when( 'sanitize_file_name' )->alias( static fn ( string $s ): string => preg_replace( '/[^A-Za-z0-9._-]/', '-', $s ) ?? $s );
		\Brain\Monkey\Functions\when( 'sanitize_textarea_field' )->returnArg();
		\Brain\Monkey\Functions\when( 'sanitize_key' )->alias( static fn ( string $s ): string => strtolower( preg_replace( '/[^a-z0-9_\-]/i', '', $s ) ?? '' ) );
		\Brain\Monkey\Functions\when( 'current_time' )->justReturn( '2026-12-15' );

		// No row matches (id=999, record_type='workshop', record_code='KEN-WS-001').
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_stories WHERE id = 999 AND record_type = \'workshop\' AND record_code = \'KEN-WS-001\'/', null );

		$res = LocalMediaStore::save_story_bundle(
			'workshop',
			'KEN-WS-001',
			1,
			[],
			[
				'story_id'   => 999,
				'caption'    => 'Attempted cross-nation overwrite',
				'user_email' => 'fieldworker@example.org',
			]
		);

		$this->assertArrayHasKey( 'error', $res );
		$this->assertSame( 'Story not found for this record.', $res['error'] );
		$this->assertNoDatabaseWrites();
	}

	public function test_security_hardening_invariants_in_rest_and_privacy(): void {
		$root = dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/includes/';
		$rest = (string) file_get_contents( $root . 'Api/RestRoutes.php' );
		$priv = (string) file_get_contents( $root . 'Compliance/PrivacyCompliance.php' );
		$mail = (string) file_get_contents( $root . 'Mail/SmtpMailer.php' );
		$user = (string) file_get_contents( $root . 'Auth/UserManager.php' );

		// System logs are restricted to portal admins.
		$this->assertMatchesRegularExpression(
			"#register_rest_route\(\s*\\\$ns,\s*'/admin/system-logs'[\s\S]*?'permission_callback'\s*=>\s*\[\s*__CLASS__,\s*'require_portal_admin'\s*\]#",
			$rest
		);
		// Status update reads the table column created_by_email, not only JSON.
		$this->assertStringContainsString( "\$row['created_by_email']", $rest );
		// Outbound webhooks use wp_safe_remote_post and scheme validation.
		$this->assertStringContainsString( 'wp_safe_remote_post', $rest );
		// Restock approvals guard status atomically in SQL.
		$this->assertStringContainsString( "WHERE id = %d AND status NOT IN ('Completed', 'Denied')", $rest );
		// Record delete cascades story comments inside a transaction.
		$this->assertStringContainsString( 'StoryComments::delete_for_stories(', $rest );
		// GDPR erasure revokes active sessions and deletes passkeys.
		$this->assertStringContainsString( 'SessionManager::revoke_sessions_for_email(', $priv );
		$this->assertStringContainsString( 'eemts_user_passkeys', $priv );
		// Mail log retention cap never deletes queued or retrying messages.
		$this->assertStringContainsString( "AND status NOT IN ('queued', 'retrying')", $mail );
		// UserManager login status queries logged_at, not non-existent created_at.
		$this->assertStringContainsString( 'MAX(logged_at) AS last_at', $user );

		$plugin = (string) file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/eemts-ministry-tracker.php' );
		$shell  = (string) file_get_contents( dirname( __DIR__, 3 ) . '/eemts-ministry-tracker/templates/portal-shell.php' );
		$this->assertStringContainsString( "load-plugin-editor.php", $plugin );
		$this->assertStringContainsString( "add_filter( 'rest_index'", $plugin );
		$this->assertStringContainsString( 'X-Robots-Tag: noindex, nofollow, noarchive', $shell );
		$this->assertStringNotContainsString( 'frontend/src/', $shell );
		$this->assertStringNotContainsString( 'state.js', $shell );
	}
}
