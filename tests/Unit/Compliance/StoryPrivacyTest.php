<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Compliance;

use Brain\Monkey\Functions;
use EEMTS\Compliance\PrivacyCompliance;
use EEMTS\Tests\TestCase;

/**
 * 6.11: the WordPress privacy tools export and erase a person's field stories and story comments.
 * Stories stay as ministry records without the submitter; comments keep their place in the thread.
 */
final class StoryPrivacyTest extends TestCase {

	private const EMAIL = 'mary@example.org';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		Functions\stubs(
			[
				'sanitize_email' => static fn ( $s ) => trim( (string) $s ),
				'is_email'       => static fn ( $s ) => false !== strpos( (string) $s, '@' ) ? $s : false,
				'wp_json_encode' => static fn ( $v ) => json_encode( $v ),
			]
		);
	}

	public function test_export_lists_the_persons_stories_and_comments(): void {
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_stories WHERE created_by_email = \'mary@example.org\'/', [ (object) [ 'id' => 5, 'record_type' => 'workshop', 'record_code' => 'KEN-WS-001', 'story_title' => 'Revival', 'created_at' => '2026-03-04 10:00:00' ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_story_comments WHERE author_email = \'mary@example.org\'/', [ (object) [ 'id' => 70, 'story_id' => 5, 'body' => 'Can we confirm the number?', 'created_at' => '2026-03-05 10:00:00' ] ] );
		$groups = array_column( PrivacyCompliance::export_personal_data( 'Mary@Example.org' )['data'], 'group_id' );
		$this->assertContains( 'eemts-stories', $groups );
		$this->assertContains( 'eemts-story-comments', $groups );
	}

	public function test_erase_keeps_stories_but_removes_the_submitter_and_comment_text(): void {
		$this->wpdb->on( 'get_var', '/SELECT full_name FROM wp_eemts_users/', 'Mary Wanjiru' );
		$this->wpdb->on( 'get_results', '/SELECT id, structured_beats_json FROM wp_eemts_stories/', [ (object) [ 'id' => 5, 'structured_beats_json' => '{"submittedBy":"Mary Wanjiru","chain":["Mary"]}' ] ] );
		$this->wpdb->on( 'query', '/UPDATE wp_eemts_story_comments SET body = \'\[removed\]\'/', 2 );
		$res = PrivacyCompliance::erase_personal_data( self::EMAIL );

		$this->assertTrue( $res['items_removed'] );
		$this->assertTrue( $res['items_retained'] );
		$this->assertContains( "Field stories were kept as ministry records; the submitter's email and name were removed from them.", $res['messages'] );

		$story = array_values( array_filter( $this->wpdb->writes(), static fn ( array $c ): bool => 'wp_eemts_stories' === $c['query'] ) );
		$this->assertCount( 1, $story );
		$this->assertSame( '', $story[0]['args'][0]['created_by_email'] );
		$this->assertSame( [ 'chain' => [ 'Mary' ] ], json_decode( $story[0]['args'][0]['structured_beats_json'], true ) );

		$sql = implode( "\n", array_column( $this->wpdb->calls, 'query' ) );
		$this->assertStringContainsString( "SET body = '[removed]', author_name = 'Former user', author_email = '' WHERE author_email = 'mary@example.org'", $sql );
		$this->assertStringContainsString( "SET resolved_by = '' WHERE resolved_by = 'mary@example.org'", $sql );
	}

	public function test_privacy_policy_discloses_azure_and_exports_erases_push_mail_and_nation_contacts(): void {
		$captured = '';
		Functions\when( 'wp_add_privacy_policy_content' )->alias(
			static function ( string $plugin_name, string $content ) use ( &$captured ): void {
				$captured = $content;
			}
		);
		Functions\when( 'wp_kses_post' )->returnArg();
		Functions\when( 'wp_json_encode' )->alias( static fn ( $v ) => json_encode( $v ) );

		PrivacyCompliance::register_privacy_policy_content();
		$this->assertStringContainsString( 'Azure AI Translator', $captured );

		$this->wpdb->on( 'get_results', '/FROM wp_eemts_push_subscriptions/', [ (object) [ 'id' => 9, 'device_label' => 'Pixel 8', 'user_agent' => 'Chrome', 'is_active' => 1, 'created_at' => '2026-04-01', 'last_sent_at' => null ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_mail_logs/', [ (object) [ 'id' => 14, 'template_key' => 'welcome', 'subject' => 'Welcome', 'status' => 'sent', 'created_at' => '2026-04-02' ] ] );
		$this->wpdb->on( 'get_results', '/FROM wp_eemts_nations WHERE LOWER\(nd_email\)/', [ (object) [ 'id' => 3, 'name' => 'Kenya', 'nd_name' => 'Mary Wanjiru', 'nd_email' => 'mary@example.org', 'coord_name' => '', 'coord_email' => '' ] ] );

		$groups = array_column( PrivacyCompliance::export_personal_data( self::EMAIL )['data'], 'group_id' );
		$this->assertContains( 'eemts-push-subscriptions', $groups );
		$this->assertContains( 'eemts-mail-logs', $groups );
		$this->assertContains( 'eemts-nation-contacts', $groups );

		PrivacyCompliance::erase_personal_data( self::EMAIL );
		$sql = implode( "\n", array_column( $this->wpdb->calls, 'query' ) );
		$this->assertStringContainsString( "UPDATE wp_eemts_mail_logs SET recipient_email = 'redacted@invalid'", $sql );
	}
}
