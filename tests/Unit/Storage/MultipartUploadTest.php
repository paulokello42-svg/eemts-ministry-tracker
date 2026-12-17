<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Storage;

use Brain\Monkey\Functions;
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
		Functions\when( 'wp_check_filetype' )->alias(
			static function ( $filename ) {
				$ext = strtolower( (string) pathinfo( (string) $filename, PATHINFO_EXTENSION ) );
				return [ 'ext' => $ext, 'type' => false ];
			}
		);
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

	public function test_is_image_upload_entry_requires_binary_image_and_rejects_spoofs_and_non_uploaded_tmp_paths(): void {
		if ( ! class_exists( \finfo::class ) ) {
			$this->markTestSkipped( 'fileinfo extension is not enabled.' );
		}
		$png_b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

		$this->assertTrue( RestRoutes::is_image_upload_entry( [ 'filename' => 'photo.png', 'base64' => $png_b64 ] ) );
		$this->assertTrue( RestRoutes::is_image_upload_entry( [ 'name' => 'photo.png', 'base64' => 'data:image/png;base64,' . $png_b64 ] ) );

		// Spoofed JPEG header with PHP payload must be rejected even when client mimeType claims image/jpeg.
		$fake_jpg = base64_encode( "\xFF\xD8\xFF\xE0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00<?php phpinfo(); ?>" );
		$this->assertFalse( RestRoutes::is_image_upload_entry( [ 'filename' => 'fake.jpg', 'mimeType' => 'image/jpeg', 'base64' => $fake_jpg ] ) );

		// SVG XSS disguised with image/jpeg mimeType and .jpg extension must be rejected.
		$svg_xss = base64_encode( '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>' );
		$this->assertFalse( RestRoutes::is_image_upload_entry( [ 'filename' => 'xss.jpg', 'mimeType' => 'image/jpeg', 'base64' => $svg_xss ] ) );
		$this->assertFalse( RestRoutes::is_image_upload_entry( [ 'filename' => 'xss.svg', 'mimeType' => 'image/svg+xml', 'base64' => $svg_xss ] ) );

		// Double extensions and trailing dot/whitespace bypasses must be rejected even with real PNG bytes.
		foreach ( [ 'photo.jpg.php', 'a.jpg.php5', 'a.jpg.php7', 'a.jpg.phps', 'a.jpg.cgi', 'a.jpg.pl', 'a.jpg.pht', 'shell.php . ', "shell.php\t.\n", 'a.jpg.php5 . ', 'shell.php .jpg' ] as $bad_name ) {
			$this->assertFalse( RestRoutes::is_image_upload_entry( [ 'filename' => $bad_name, 'mimeType' => 'image/jpeg', 'base64' => $png_b64 ] ) );
		}

		// Non-string filename/name/base64 payloads must be rejected cleanly with zero PHP warnings.
		$this->assertFalse( RestRoutes::is_image_upload_entry( [ 'filename' => [ 'shell.php' ], 'base64' => $png_b64 ] ) );
		$this->assertFalse( RestRoutes::is_image_upload_entry( [ 'name' => [ 'shell.php' ], 'base64' => $png_b64 ] ) );
		$this->assertFalse( RestRoutes::is_image_upload_entry( [ 'filename' => 'photo.png', 'base64' => [ 'bad' ] ] ) );

		// Polyglot payloads embedded beyond the first 512 bytes must still be rejected.
		$png_raw = (string) base64_decode( $png_b64 );
		$this->assertFalse( RestRoutes::is_image_upload_entry( [ 'filename' => 'poly.png', 'mimeType' => 'image/png', 'base64' => base64_encode( $png_raw . str_repeat( 'A', 600 ) . '<?php system($_GET["x"]); ?>' ) ] ) );
		$this->assertFalse( RestRoutes::is_image_upload_entry( [ 'filename' => 'poly-js.png', 'mimeType' => 'image/png', 'base64' => base64_encode( $png_raw . str_repeat( 'A', 600 ) . '<script>alert(1)</script>' ) ] ) );

		// Non-HTTP tmp_path (is_uploaded_file() === false) must always be rejected.
		$tmp_file = tempnam( sys_get_temp_dir(), 'eemts_non_upload_' );
		$this->assertIsString( $tmp_file );
		file_put_contents( $tmp_file, (string) base64_decode( $png_b64 ) );
		try {
			$this->assertFalse( RestRoutes::is_image_upload_entry( [ 'filename' => 'photo.png', 'mimeType' => 'image/png', 'tmp_path' => $tmp_file ] ) );
		} finally {
			@unlink( $tmp_file );
		}
	}
}
