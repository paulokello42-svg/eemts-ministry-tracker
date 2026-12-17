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
		$this->assertStringContainsString( 'at least 60 words', (string) ( $data['error'] ?? '' ) );

		// 59 words must also be rejected under the 60-word minimum.
		$fifty_nine = implode( ' ', array_map( static fn ( int $i ): string => 'word' . $i, range( 1, 59 ) ) );
		$req->set_param( 'caption', $fifty_nine );
		$resp_59 = StandaloneStories::handle_create( $req );
		$this->assertSame( 400, $resp_59->get_status() );
		$this->assertStringContainsString( 'at least 60 words', (string) ( $resp_59->get_data()['error'] ?? '' ) );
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

	public function test_published_standalone_story_requires_at_least_one_photo_while_video_is_optional(): void {
		$this->stubOptions();
		$tmp_base = sys_get_temp_dir() . '/eemts-test-uploads-' . uniqid( '', true );
		@mkdir( $tmp_base, 0777, true );
		Functions\stubs(
			[
				'wp_upload_dir'           => [ 'basedir' => $tmp_base, 'baseurl' => 'https://portal.example.org/wp-content/uploads' ],
				'trailingslashit'         => static fn ( string $s ): string => rtrim( $s, '/\\' ) . '/',
				'wp_mkdir_p'              => static fn ( string $dir ): bool => is_dir( $dir ) || @mkdir( $dir, 0777, true ),
				'sanitize_textarea_field' => static fn ( $s ): string => trim( (string) $s ),
				'sanitize_file_name'      => static fn ( string $f ): string => (string) preg_replace( '/[^A-Za-z0-9._-]/', '-', $f ),
				'wp_normalize_path'       => static fn ( string $p ): string => str_replace( '\\', '/', $p ),
				'rest_url'                => static fn ( string $p = '' ): string => 'https://portal.example.org/wp-json/' . ltrim( $p, '/' ),
				'add_query_arg'           => static fn ( array $args, string $url ): string => $url . '?' . http_build_query( $args ),
				'wp_next_scheduled'       => 1234567890,
				'wp_kses_post'            => static fn ( $s ): string => (string) $s,
				'wp_check_filetype'       => static fn ( string $f ): array => [ 'ext' => pathinfo( $f, PATHINFO_EXTENSION ), 'type' => '' ],
			]
		);

		$email = 'writer@example.org';
		$token = 'standalone-tok-photo';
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

		$this->wpdb->on( 'get_row', '/eemts_nations/i', (object) [ 'id' => 12, 'name' => 'Kenya', 'iso_code' => 'KEN' ] );
		$long_caption = implode( ' ', array_map( static fn ( int $i ): string => 'word' . $i, range( 1, 62 ) ) );
		// Valid 1x1 transparent PNG so finfo detects image/png cleanly.
		$png_b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

		try {
			// 1. Create published with 0 files -> 400 photo required.
			$no_photo_req = new \WP_REST_Request( 'POST', '/eemts/v1/stories/standalone' );
			$no_photo_req->set_param( 'nation', 'Kenya' );
			$no_photo_req->set_param( 'status', 'published' );
			$no_photo_req->set_param( 'caption', $long_caption );
			$no_photo_req->set_param( 'consent_status', 'yes' );
			$no_photo_req->set_param( 'files', [] );

			$no_photo_res = StandaloneStories::handle_create( $no_photo_req );
			$this->assertSame( 400, $no_photo_res->get_status() );
			$this->assertStringContainsString( 'at least one photo', (string) ( $no_photo_res->get_data()['error'] ?? '' ) );

			// 2. Create published with only a video -> still 400 (photo mandatory, video optional).
			$video_only_req = new \WP_REST_Request( 'POST', '/eemts/v1/stories/standalone' );
			$video_only_req->set_param( 'nation', 'Kenya' );
			$video_only_req->set_param( 'status', 'published' );
			$video_only_req->set_param( 'caption', $long_caption );
			$video_only_req->set_param( 'consent_status', 'yes' );
			$video_only_req->set_param(
				'files',
				[
					[ 'name' => 'clip.mp4', 'mimeType' => 'video/mp4', 'base64' => base64_encode( 'fake-mp4' ) ],
				]
			);

			$video_only_res = StandaloneStories::handle_create( $video_only_req );
			$this->assertSame( 400, $video_only_res->get_status() );
			$this->assertStringContainsString( 'at least one photo', (string) ( $video_only_res->get_data()['error'] ?? '' ) );

			// 3. Create published with >= 1 photo (no video required) passes photo validation and saves story (201).
			$this->wpdb->on( 'get_var', '/eemts_code_sequences|MAX\(id\)/i', null );
			$this->wpdb->on( 'get_row', '/eemts_code_sequences/i', null );
			$with_photo_req = new \WP_REST_Request( 'POST', '/eemts/v1/stories/standalone' );
			$with_photo_req->set_param( 'nation', 'Kenya' );
			$with_photo_req->set_param( 'status', 'published' );
			$with_photo_req->set_param( 'caption', $long_caption );
			$with_photo_req->set_param( 'consent_status', 'yes' );
			$with_photo_req->set_param(
				'files',
				[
					[ 'name' => 'field.png', 'mimeType' => 'image/png', 'base64' => $png_b64 ],
				]
			);

			$with_photo_res = StandaloneStories::handle_create( $with_photo_req );
			$this->assertSame( 201, $with_photo_res->get_status() );
			$this->assertTrue( (bool) ( $with_photo_res->get_data()['success'] ?? false ) );

			// 4. Publishing an existing draft via handle_update without existing or uploaded photo -> 400.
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
					'church_id'        => 0,
					'program_id'       => 0,
					'status'           => 'draft',
					'caption_text'     => $long_caption,
					'story_title'      => 'Draft Title',
					'consent_status'   => 'yes',
					'created_by_email' => $email,
				]
			);
			$this->wpdb->on( 'get_var', '/FROM wp_eemts_story_media/i', 0 );

			$pub_no_img_req = new \WP_REST_Request( 'POST', '/eemts/v1/stories/standalone/ST-KEN-0001' );
			$pub_no_img_req->set_param( 'code', 'ST-KEN-0001' );
			$pub_no_img_req->set_param( 'status', 'published' );
			$pub_no_img_res = StandaloneStories::handle_update( $pub_no_img_req );
			$this->assertSame( 400, $pub_no_img_res->get_status() );
			$this->assertStringContainsString( 'at least one photo', (string) ( $pub_no_img_res->get_data()['error'] ?? '' ) );

			// 5. Publishing an existing draft that already has >= 1 stored image succeeds (200) without re-upload.
			$this->wpdb->on( 'get_var', '/FROM wp_eemts_story_media/i', 1 );
			$pub_has_img_req = new \WP_REST_Request( 'POST', '/eemts/v1/stories/standalone/ST-KEN-0001' );
			$pub_has_img_req->set_param( 'code', 'ST-KEN-0001' );
			$pub_has_img_req->set_param( 'status', 'published' );
			$pub_has_img_res = StandaloneStories::handle_update( $pub_has_img_req );
			$this->assertSame( 200, $pub_has_img_res->get_status() );
		} finally {
			if ( is_dir( $tmp_base ) ) {
				$it = new \RecursiveIteratorIterator(
					new \RecursiveDirectoryIterator( $tmp_base, \FilesystemIterator::SKIP_DOTS ),
					\RecursiveIteratorIterator::CHILD_FIRST
				);
				foreach ( $it as $f ) {
					$f->isDir() ? @rmdir( $f->getPathname() ) : @unlink( $f->getPathname() );
				}
				@rmdir( $tmp_base );
			}
		}
	}
}
