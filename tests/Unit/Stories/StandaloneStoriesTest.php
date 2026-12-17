<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Stories;

use Brain\Monkey\Functions;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Stories\StandaloneStories;
use EEMTS\Stories\StoryComments;
use EEMTS\Tests\TestCase;

final class StandaloneStoriesTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		Functions\stubs(
			[
				'current_time' => '2026-12-17 11:30:00',
			]
		);
	}

	public function test_can_author_story_respects_record_and_comms_roles(): void {
		$this->assertTrue( StandaloneStories::can_author_story( [ 'canEnterRecords' => true ] ) );
		$this->assertTrue( StandaloneStories::can_author_story( [ 'isAdmin' => true ] ) );
		$this->assertTrue( StandaloneStories::can_author_story( [ 'isNationalComms' => true ] ) );
		$this->assertTrue( StandaloneStories::can_author_story( [ 'nationalCommsNations' => [ 'Kenya' ] ] ) );
		$this->assertFalse( StandaloneStories::can_author_story( [] ) );
	}

	public function test_published_standalone_story_enforces_minimum_words(): void {
		$email = 'writer@example.org';
		$token = 'standalone-tok-1';
		$_SERVER['HTTP_X_EEMTS_SESSION'] = $token;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $token ) => $email ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				$email => [
					'email'           => $email,
					'name'            => 'Field Writer',
					'role'            => 'National Coordinator',
					'canEnterRecords' => true,
					'editableNations' => [ 'Kenya' ],
				],
			]
		);

		$this->wpdb->on( 'get_row', '/eemts_nations/i', (object) [ 'id' => 12, 'name' => 'Kenya' ] );

		$req = new \WP_REST_Request( 'POST', '/eemts/v1/stories/standalone' );
		$req->set_param( 'nation', 'Kenya' );
		$req->set_param( 'status', 'published' );
		$req->set_param( 'caption', 'Too short caption.' );
		$req->set_param( 'consent_status', 'yes' );

		$resp = StandaloneStories::handle_create( $req );
		$this->assertSame( 400, $resp->get_status() );
		$data = $resp->get_data();
		$this->assertStringContainsString( 'at least 30 words', (string) ( $data['error'] ?? '' ) );
	}

	public function test_story_comments_story_row_supports_standalone_record_type(): void {
		$this->wpdb->on(
			'get_row',
			'/eemts_stories/i',
			[
				'id'               => 88,
				'record_type'      => 'standalone',
				'record_code'      => 'ST-KEN-0001',
				'nation_id'        => 12,
				'zone_id'          => 4,
				'church_id'        => 19,
				'location_label'   => 'Kisumu Outreach',
				'story_title'      => 'Village Transformation',
				'created_by_email' => 'author@example.org',
			]
		);
		$this->wpdb->on( 'get_var', '/eemts_nations/i', 'Kenya' );

		$row = StoryComments::story_row( 88 );
		$this->assertNotNull( $row );
		$this->assertSame( 'standalone', $row['record_type'] );
		$this->assertSame( 'ST-KEN-0001', $row['record_code'] );
		$this->assertSame( 'Kenya', $row['nation'] );
		$this->assertSame( 4, $row['zone_id'] );
		$this->assertSame( 19, $row['church_id'] );
	}

	public function test_handle_update_rejects_cross_church_subscope_tampering(): void {
		$email = 'churchleader@example.org';
		$token = 'standalone-tok-subscope';
		$_SERVER['HTTP_X_EEMTS_SESSION'] = $token;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', $token ) => $email ] );
		self::setPrivateStatic(
			RbacGuard::class,
			'context_cache',
			[
				$email => [
					'email'            => $email,
					'name'             => 'Church Leader',
					'role'             => 'Local Church Coordinator',
					'isChurchScoped'   => true,
					'allowedChurchIds' => [ 5 ],
				],
			]
		);

		$this->wpdb->on(
			'get_row',
			'/eemts_stories/i',
			[
				'id'               => 88,
				'record_type'      => 'standalone',
				'record_code'      => 'ST-KEN-0001',
				'nation_id'        => 12,
				'nation_name'      => 'Kenya',
				'zone_id'          => 0,
				'church_id'        => 5,
				'program_id'       => 0,
				'status'           => 'draft',
				'caption_text'     => 'Draft text.',
				'story_title'      => 'Draft',
				'created_by_email' => $email,
			]
		);
		$this->wpdb->on( 'get_var', '/eemts_churches/i', 99 );

		$req = new \WP_REST_Request( 'POST', '/eemts/v1/stories/standalone/ST-KEN-0001' );
		$req->set_param( 'code', 'ST-KEN-0001' );
		$req->set_param( 'churchId', 99 );
		$req->set_param( 'status', 'draft' );

		$res = StandaloneStories::handle_update( $req );
		$this->assertSame( 403, $res->get_status() );
	}
}
