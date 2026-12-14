<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Storage;

use EEMTS\Api\RestRoutes;
use EEMTS\Storage\LocalMediaStore;
use EEMTS\Tests\TestCase;

/**
 * 6.9.6 (audit P2-8): story media can arrive as multipart/form-data; the request is unpacked into
 * the same `stories` structure, and only real HTTP uploads are ever moved into story storage.
 */
final class MultipartUploadTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
	}

	private static function multipart( array $payload, array $files ): \WP_REST_Request {
		$r = new \WP_REST_Request( 'POST', '/eemts/v1/stories/workshop/WS-1' );
		$r->set_header( 'Content-Type', 'multipart/form-data; boundary=x' );
		$r->set_param( 'payload', (string) json_encode( $payload ) );
		$r->set_file_params( $files );
		return $r;
	}

	private static function part( string $tmp, int $error = UPLOAD_ERR_OK ): array {
		return [ 'name' => 'photo.jpg', 'type' => 'image/jpeg', 'tmp_name' => $tmp, 'error' => $error, 'size' => 1234 ];
	}

	public function test_payload_is_unpacked_and_parts_become_temp_paths(): void {
		$req = self::multipart(
			[ 'stories' => [ [ 'caption' => 'Hello', 'files' => [ [ 'upload' => 'story_0_file_0', 'photo_caption' => 'Cap', 'is_cover' => true ] ] ] ] ],
			[ 'story_0_file_0' => self::part( '/tmp/phpA1' ) ]
		);
		$this->assertNull( RestRoutes::unpack_multipart_payload( null, null, $req ) );
		$stories = $req->get_param( 'stories' );
		$this->assertSame( 'Hello', $stories[0]['caption'] );
		$this->assertSame( [ 'photo_caption' => 'Cap', 'is_cover' => true, 'tmp_path' => '/tmp/phpA1', 'filename' => 'photo.jpg' ], $stories[0]['files'][0] );
	}

	public function test_a_client_supplied_temp_path_is_removed(): void {
		$body = RestRoutes::attach_upload_parts(
			[ 'stories' => [ [ 'files' => [ [ 'tmp_path' => '/etc/passwd', 'filename' => 'x.jpg', 'base64' => 'AAAA' ] ] ] ] ],
			[]
		);
		$this->assertSame( [ 'filename' => 'x.jpg', 'base64' => 'AAAA' ], $body['stories'][0]['files'][0] );
	}

	public function test_a_part_that_did_not_arrive_is_a_413_not_a_silent_drop(): void {
		$req = self::multipart(
			[ 'stories' => [ [ 'files' => [ [ 'upload' => 'story_0_file_0' ] ] ] ] ],
			[ 'story_0_file_0' => self::part( '', UPLOAD_ERR_INI_SIZE ) ]
		);
		$res = RestRoutes::unpack_multipart_payload( null, null, $req );
		$this->assertInstanceOf( \WP_Error::class, $res );
		$this->assertSame( 'eemts_upload_failed', $res->get_error_code() );
		$this->assertSame( 413, $res->get_error_data()['status'] );
	}

	public function test_json_requests_and_other_plugins_are_untouched(): void {
		$json = new \WP_REST_Request( 'POST', '/eemts/v1/stories/workshop/WS-1' );
		$json->set_header( 'Content-Type', 'application/json' );
		$json->set_param( 'payload', '{"stories":[]}' );
		$this->assertNull( RestRoutes::unpack_multipart_payload( null, null, $json ) );
		$this->assertNull( $json->get_param( 'stories' ) );

		$other = new \WP_REST_Request( 'POST', '/wp/v2/media' );
		$other->set_header( 'Content-Type', 'multipart/form-data' );
		$other->set_param( 'payload', '{"stories":[1]}' );
		RestRoutes::unpack_multipart_payload( null, null, $other );
		$this->assertNull( $other->get_param( 'stories' ) );
	}

	public function test_sizes_are_measured_not_trusted(): void {
		// A stated size is ignored; base64 is measured.
		$this->assertSame( 3, LocalMediaStore::incoming_file_size( [ 'size' => 0, 'base64' => base64_encode( 'abc' ) ] ) );
		$this->assertSame( 4, LocalMediaStore::incoming_file_size( [ 'base64' => base64_encode( 'abcd' ) ] ) );
		// A path that PHP did not receive in this request counts as nothing (and is never moved).
		$this->assertSame( 0, LocalMediaStore::incoming_file_size( [ 'tmp_path' => __FILE__ ] ) );
	}
}
