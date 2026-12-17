<?php
namespace EEMTS\Storage;

use EEMTS\Auth\SessionManager;
use EEMTS\Logging\SystemLogger;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class LocalMediaStore {

	private const BASE_SUBDIR = 'eemts-stories';
	private const MAX_BYTES   = 41943040; // 40 MB
	private const SIG_WINDOW  = 3600;     // Signed media URLs change at most hourly (browser-cacheable).
	private const SIG_WINDOWS = 7;        // ...and stay valid for 6-7 hours (always capped by the session).

	private const ALLOWED_MIME_EXT = [
		'image/jpeg'      => 'jpg',
		'image/png'       => 'png',
		'image/webp'      => 'webp',
		'image/gif'       => 'gif',
		'video/mp4'       => 'mp4',
		'video/quicktime' => 'mov',
		'video/webm'      => 'webm',
	];

	/**
	 * Absolute path of the field-story media root (wp-content/uploads/eemts-stories).
	 */
	public static function media_root(): string {
		$upload_dir = wp_upload_dir();
		return trailingslashit( $upload_dir['basedir'] ) . self::BASE_SUBDIR;
	}

	/**
	 * Field-story media (which may depict children under the Child Safeguarding policy) is
	 * never served directly: the folder denies all web access on Apache/LiteSpeed and files
	 * are streamed only through the authenticated GET /eemts/v1/media/{id} endpoint.
	 * nginx ignores .htaccess — see docs/ADMIN-GUIDE.md for the equivalent location rule.
	 */
	public static function ensure_story_root_guards(): void {
		$root = self::media_root();
		if ( ! wp_mkdir_p( $root ) ) {
			return;
		}
		$index_file = trailingslashit( $root ) . 'index.php';
		if ( ! file_exists( $index_file ) ) {
			@file_put_contents( $index_file, "<?php\n// Silence is golden.\n" );
		}
		$ht_file  = trailingslashit( $root ) . '.htaccess';
		$existing = file_exists( $ht_file ) ? (string) @file_get_contents( $ht_file ) : '';
		if ( false === strpos( $existing, 'EEMTS-DENY-ALL' ) ) {
			$rules = "# EEMTS-DENY-ALL: field-story media is streamed only via the authenticated REST endpoint.\n"
				. "Options -Indexes\n"
				. "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n"
				. "<IfModule !mod_authz_core.c>\n  Order allow,deny\n  Deny from all\n</IfModule>\n";
			@file_put_contents( $ht_file, $rules );
		}
	}

	/** Longest side kept for story photos, on upload (client) and Drive import (server). */
	public const IMAGE_MAX_DIM = 1600;

	/**
	 * Pixel size of a stored image, [0, 0] when it is not an image or cannot be read (6.11: the cover
	 * story needs a wide photo).
	 *
	 * @return array{0: int, 1: int}
	 */
	public static function image_dimensions( string $abs_path, string $mime = '' ): array {
		if ( '' === $abs_path || ( '' !== $mime && 0 !== strpos( $mime, 'image/' ) ) || ! is_readable( $abs_path ) ) {
			return [ 0, 0 ];
		}
		$info = @getimagesize( $abs_path );
		return is_array( $info ) ? [ max( 0, (int) $info[0] ), max( 0, (int) $info[1] ) ] : [ 0, 0 ];
	}

	/**
	 * URL the portal should use for a media row: the authenticated streaming endpoint for
	 * files stored under the protected media root, otherwise the stored (external) URL.
	 *
	 * @param array<string, mixed>|object $row Media row with id, local_path, local_url.
	 */
	public static function client_url( $row ): string {
		$r     = (array) $row;
		$id    = (int) ( $r['id'] ?? 0 );
		$path  = (string) ( $r['local_path'] ?? '' );
		$url   = (string) ( $r['local_url'] ?? '' );
		$root  = wp_normalize_path( self::media_root() );
		if ( $id > 0 && '' !== $path && 0 === strpos( wp_normalize_path( $path ), trailingslashit( $root ) ) ) {
			$endpoint = rest_url( 'eemts/v1/media/' . $id );
			$signed   = self::signed_media_query( $id );
			return $signed ? add_query_arg( $signed, $endpoint ) : $endpoint;
		}
		return $url;
	}

	/**
	 * <img> and <video> tags cannot send the X-EEMTS-Session header, so on hosts that strip the
	 * session cookie a plain /media/{id} request arrives signed out. The signature binds the media id,
	 * an expiry and the viewer's live session; GET /media/{id} still applies that viewer's consent and
	 * jurisdiction checks, and the URL stops working as soon as the session ends.
	 *
	 * @return array{exp?: int, sh?: string, sig?: string}
	 */
	public static function signed_media_query( int $id ): array {
		$token_hash = SessionManager::current_token_hash();
		if ( $id <= 0 || '' === $token_hash ) {
			return [];
		}
		$exp = ( intdiv( time(), self::SIG_WINDOW ) + self::SIG_WINDOWS ) * self::SIG_WINDOW;
		return [
			'exp' => $exp,
			'sh'  => $token_hash,
			'sig' => self::media_signature( $id, $exp, $token_hash ),
		];
	}

	/**
	 * Email of the viewer a signed media URL was issued to, or '' when the signature is invalid, expired,
	 * issued for another media item, or the session has ended.
	 *
	 * @param mixed $exp
	 * @param mixed $token_hash
	 * @param mixed $sig
	 */
	public static function verify_signed_media( int $id, $exp, $token_hash, $sig ): string {
		$exp        = is_numeric( $exp ) ? (int) $exp : 0;
		$token_hash = is_string( $token_hash ) ? $token_hash : '';
		$sig        = is_string( $sig ) ? $sig : '';
		$now        = time();
		if ( $id <= 0 || $exp < $now || $exp > $now + ( self::SIG_WINDOWS + 1 ) * self::SIG_WINDOW ) {
			return '';
		}
		if ( ! preg_match( '/^[a-f0-9]{64}$/', $token_hash ) || ! preg_match( '/^[a-f0-9]{64}$/', $sig ) ) {
			return '';
		}
		if ( ! hash_equals( self::media_signature( $id, $exp, $token_hash ), $sig ) ) {
			return '';
		}
		return SessionManager::email_for_token_hash( $token_hash );
	}

	private static function media_signature( int $id, int $exp, string $token_hash ): string {
		return hash_hmac( 'sha256', 'media|' . $id . '|' . $exp . '|' . $token_hash, wp_salt( 'auth' ) );
	}

	/**
	 * Streams a protected media file (with HTTP Range support for video) and exits.
	 * Authorization is enforced by the caller.
	 */
	public static function stream_file( string $path, string $mime ): void {
		$root = trailingslashit( wp_normalize_path( (string) realpath( self::media_root() ) ) );
		$real = wp_normalize_path( (string) realpath( $path ) );
		if ( '' === $real || 0 !== strpos( $real, $root ) || ! is_file( $real ) || ! is_readable( $real ) ) {
			status_header( 404 );
			exit;
		}
		$size  = (int) filesize( $real );
		$start = 0;
		$end   = $size - 1;
		$range = isset( $_SERVER['HTTP_RANGE'] ) ? sanitize_text_field( wp_unslash( (string) $_SERVER['HTTP_RANGE'] ) ) : '';
		if ( '' !== $range && preg_match( '/bytes=(\d*)-(\d*)/', $range, $m ) ) {
			if ( '' !== $m[1] ) {
				$start = (int) $m[1];
				$end   = '' !== $m[2] ? min( (int) $m[2], $size - 1 ) : $size - 1;
			} elseif ( '' !== $m[2] ) {
				$start = max( 0, $size - (int) $m[2] );
			}
			if ( $start > $end || $start >= $size ) {
				status_header( 416 );
				header( 'Content-Range: bytes */' . $size );
				exit;
			}
			status_header( 206 );
			header( 'Content-Range: bytes ' . $start . '-' . $end . '/' . $size );
		} else {
			status_header( 200 );
		}
		$length = $end - $start + 1;
		nocache_headers();
		header( 'Cache-Control: private, max-age=300' );
		header( 'Content-Type: ' . ( in_array( $mime, array_keys( self::ALLOWED_MIME_EXT ), true ) ? $mime : 'application/octet-stream' ) );
		header( 'Content-Length: ' . $length );
		header( 'Accept-Ranges: bytes' );
		header( 'X-Content-Type-Options: nosniff' );
		header( 'Content-Disposition: inline' );
		$fh = fopen( $real, 'rb' );
		if ( false === $fh ) {
			exit;
		}
		fseek( $fh, $start );
		$left = $length;
		while ( $left > 0 && ! feof( $fh ) ) {
			$chunk = fread( $fh, (int) min( 8192, $left ) );
			if ( false === $chunk ) {
				break;
			}
			echo $chunk; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- binary media stream.
			$left -= strlen( $chunk );
		}
		fclose( $fh );
		exit;
	}

	private static function ensure_upload_guards( string $root_dir ): void {
		if ( ! wp_mkdir_p( $root_dir ) ) {
			return;
		}
		if ( wp_normalize_path( $root_dir ) === wp_normalize_path( self::media_root() ) ) {
			self::ensure_story_root_guards();
			return;
		}
		$index_file = trailingslashit( $root_dir ) . 'index.php';
		if ( ! file_exists( $index_file ) ) {
			@file_put_contents( $index_file, "<?php\n// Silence is golden.\n" );
		}
		$ht_file = trailingslashit( $root_dir ) . '.htaccess';
		if ( ! file_exists( $ht_file ) ) {
			$ht_rules = "Options -Indexes\n"
				. "<IfModule mod_php.c>\n  php_flag engine off\n</IfModule>\n"
				. "<FilesMatch \"\\.(php|phtml|php3|php4|php5|phar|cgi|pl|sh)$\">\n"
				. "  <IfModule mod_authz_core.c>\n    Require all denied\n  </IfModule>\n"
				. "  <IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n  </IfModule>\n"
				. "</FilesMatch>\n";
			@file_put_contents( $ht_file, $ht_rules );
		}
	}

	/**
	 * Strips an optional `data:...;base64,` URI prefix and strictly decodes a base64 payload.
	 * Returns '' when the payload is empty or invalid base64.
	 */
	public static function decode_base64_payload( string $raw ): string {
		$clean = trim( $raw );
		if ( '' === $clean ) {
			return '';
		}
		if ( 0 === stripos( $clean, 'data:' ) ) {
			$comma_pos = strpos( $clean, ',' );
			if ( false !== $comma_pos ) {
				$meta = substr( $clean, 0, $comma_pos );
				if ( false !== stripos( $meta, ';base64' ) ) {
					$clean = substr( $clean, $comma_pos + 1 );
				}
			}
		}
		$clean = (string) preg_replace( '/\s+/', '', $clean );
		if ( '' === $clean ) {
			return '';
		}
		$decoded = base64_decode( $clean, true );
		return false === $decoded ? '' : $decoded;
	}

	/**
	 * Sanitizes the filename stem for stored media so inner dots (e.g. `shell.php.jpg`)
	 * are replaced with `-` before assembling the final unique filename.
	 */
	public static function sanitize_media_stem( string $filename, string $fallback = 'media' ): string {
		$raw_stem  = (string) pathinfo( $filename, PATHINFO_FILENAME );
		$base_stem = sanitize_file_name( $raw_stem );
		$base_stem = trim( (string) preg_replace( '/[^A-Za-z0-9_-]+/', '-', $base_stem ), '-_' );
		return '' !== $base_stem ? $base_stem : $fallback;
	}

	/**
	 * Inspects an incoming upload entry (`tmp_path` or `base64`) and returns its binary-verified
	 * allowed MIME type (`image/*` or `video/*`), or '' when invalid, unsafe, or non-uploaded.
	 *
	 * @param array<string, mixed> $file
	 */
	public static function detect_safe_upload_mime( array $file ): string {
		$filename = '';
		if ( array_key_exists( 'filename', $file ) ) {
			if ( ! is_string( $file['filename'] ) ) {
				return '';
			}
			$filename = trim( $file['filename'] );
		}
		if ( array_key_exists( 'name', $file ) ) {
			if ( ! is_string( $file['name'] ) ) {
				return '';
			}
			if ( '' === $filename ) {
				$filename = trim( $file['name'] );
			}
		}
		if ( self::has_dangerous_extension( $filename ) ) {
			return '';
		}

		$bytes = '';
		if ( ! empty( $file['tmp_path'] ) ) {
			$tmp = $file['tmp_path'];
			if ( ! is_string( $tmp ) || ! self::is_php_upload( $tmp ) || ! is_readable( $tmp ) ) {
				return '';
			}
			$bytes = (string) @file_get_contents( $tmp, false, null, 0, 65536 );
		} elseif ( ! empty( $file['base64'] ) ) {
			if ( ! is_string( $file['base64'] ) ) {
				return '';
			}
			$bytes = self::decode_base64_payload( $file['base64'] );
		}

		if ( '' === $bytes ) {
			return '';
		}

		return self::detect_safe_mime( $bytes, $filename );
	}

	private static function has_dangerous_extension( string $filename ): bool {
		$pattern = '/^(php|php3|php4|php5|php7|php8|pht|phps|phtml|phar|cgi|pl|js|html|htm|svg|exe|sh)$/i';
		$trimmed = rtrim( trim( $filename ), " \t\n\r\0\x0B." );
		if ( '' === $trimmed ) {
			return false;
		}
		$base     = basename( str_replace( '\\', '/', $trimmed ) );
		$segments = explode( '.', $base );
		if ( count( $segments ) > 1 ) {
			foreach ( array_slice( $segments, 1 ) as $seg ) {
				$seg_clean = trim( $seg );
				if ( '' !== $seg_clean && 1 === preg_match( $pattern, $seg_clean ) ) {
					return true;
				}
			}
		}
		$ext = trim( strtolower( (string) pathinfo( $trimmed, PATHINFO_EXTENSION ) ) );
		if ( '' !== $ext && 1 === preg_match( $pattern, $ext ) ) {
			return true;
		}
		if ( function_exists( 'wp_check_filetype' ) ) {
			$check = wp_check_filetype( $trimmed );
			if ( ! empty( $check['ext'] ) && 1 === preg_match( $pattern, trim( (string) $check['ext'] ) ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Inspects actual binary bytes via finfo + getimagesizefromstring (never trusts client-supplied MIME header).
	 */
	private static function detect_safe_mime( string $binary, string $filename ): string {
		if ( '' === $binary || self::has_dangerous_extension( $filename ) ) {
			return '';
		}

		$detected = '';
		if ( class_exists( '\finfo' ) ) {
			$finfo    = new \finfo( FILEINFO_MIME_TYPE );
			$detected = (string) $finfo->buffer( $binary );
		} elseif ( function_exists( 'getimagesizefromstring' ) ) {
			$img = @getimagesizefromstring( $binary );
			if ( is_array( $img ) && (int) $img[0] > 0 && (int) $img[1] > 0 && '' !== $img['mime'] ) {
				$detected = (string) $img['mime'];
			}
		}

		$detected = strtolower( trim( $detected ) );
		if ( ! isset( self::ALLOWED_MIME_EXT[ $detected ] ) ) {
			return '';
		}

		if ( 0 === strpos( $detected, 'image/' ) ) {
			if ( 1 === preg_match( '/<\?=/', substr( $binary, 0, 512 ) )
				|| 1 === preg_match( '/<\?php|<script\b/i', substr( $binary, 0, 65536 ) ) ) {
				return '';
			}
			if ( function_exists( 'getimagesizefromstring' ) ) {
				$img = @getimagesizefromstring( $binary );
				if ( ! is_array( $img ) || (int) $img[0] <= 0 || (int) $img[1] <= 0 ) {
					return '';
				}
				$img_mime = strtolower( trim( (string) $img['mime'] ) );
				if ( ! isset( self::ALLOWED_MIME_EXT[ $img_mime ] ) || 0 !== strpos( $img_mime, 'image/' ) ) {
					return '';
				}
				$detected = $img_mime;
			}
		}

		return $detected;
	}

	/** Real size of one incoming story file (multipart temp file, or decoded base64). */
	public static function incoming_file_size( array $f ): int {
		$tmp = is_string( $f['tmp_path'] ?? null ) ? $f['tmp_path'] : '';
		if ( '' !== $tmp ) {
			return self::is_php_upload( $tmp ) ? (int) filesize( $tmp ) : 0;
		}
		$b64 = is_string( $f['base64'] ?? null ) ? trim( $f['base64'] ) : '';
		if ( 0 === stripos( $b64, 'data:' ) ) {
			$comma_pos = strpos( $b64, ',' );
			if ( false !== $comma_pos && false !== stripos( substr( $b64, 0, $comma_pos ), ';base64' ) ) {
				$b64 = substr( $b64, $comma_pos + 1 );
			}
		}
		$b64 = (string) preg_replace( '/\s+/', '', $b64 );
		return (int) floor( strlen( rtrim( $b64, '=' ) ) * 3 / 4 );
	}

	/** Only files PHP received in this request may be moved into story storage. */
	private static function is_php_upload( string $path ): bool {
		return '' !== $path && is_uploaded_file( $path );
	}

	public static function save_story_bundle( string $record_type, string $record_code, int $program_id, array $files, array $meta ): array {
		global $wpdb;

		// 6.9.6: count real bytes, never a size the client states.
		$total_bytes = 0;
		foreach ( $files as $f ) {
			$total_bytes += self::incoming_file_size( is_array( $f ) ? $f : [] );
		}
		if ( $total_bytes > self::MAX_BYTES ) {
			SystemLogger::caution( 'media', "Blocked oversized story upload for {$record_code} (" . round( $total_bytes / 1048576, 2 ) . ' MB)', [ 'record_code' => $record_code, 'bytes' => $total_bytes ] );
			return [ 'error' => 'Total file size exceeds the 40MB limit.' ];
		}

		$upload_dir  = wp_upload_dir();
		$base_root   = trailingslashit( $upload_dir['basedir'] ) . self::BASE_SUBDIR;
		self::ensure_upload_guards( $base_root );

		$nation_slug = sanitize_file_name( (string) ( $meta['nation'] ?? 'General' ) );
		$date_str    = current_time( 'Y-m-d' );
		$story_num   = max( 1, (int) ( $meta['story_number'] ?? 1 ) );
		$story_label = sprintf( 'Story %02d', $story_num );

		$rel_dir  = trailingslashit( self::BASE_SUBDIR ) . $nation_slug . '/' . sanitize_file_name( $record_code . ' - ' . $date_str ) . '/' . $story_label;
		$abs_dir  = trailingslashit( $upload_dir['basedir'] ) . $rel_dir;
		$base_url = trailingslashit( $upload_dir['baseurl'] ) . $rel_dir;

		if ( ! wp_mkdir_p( $abs_dir ) ) {
			return [ 'error' => 'Unable to create local story storage directory.' ];
		}

		$caption        = sanitize_textarea_field( (string) ( $meta['caption_text'] ?? '' ) );
		$checklist      = isset( $meta['checklist'] ) ? wp_json_encode( $meta['checklist'] ) : '[]';
		$user_email     = sanitize_email( (string) ( $meta['user_email'] ?? '' ) );
		$story_type     = sanitize_key( (string) ( $meta['story_type'] ?? '' ) );
		$subject_role   = sanitize_key( (string) ( $meta['subject_role'] ?? '' ) );
		$story_title    = sanitize_text_field( (string) ( $meta['story_title'] ?? '' ) );
		$direct_quote   = sanitize_textarea_field( (string) ( $meta['direct_quote'] ?? '' ) );
		$mult_depth     = max( 0, min( 10, (int) ( $meta['multiplication_depth'] ?? 0 ) ) );
		$beats_json     = isset( $meta['structured_beats'] ) && is_array( $meta['structured_beats'] )
			? wp_json_encode( $meta['structured_beats'] )
			: '';
		$raw_consent    = sanitize_key( (string) ( $meta['consent_status'] ?? '' ) );
		$consent_status = in_array( $raw_consent, [ 'yes', 'no', 'context' ], true ) ? $raw_consent : ( ! empty( $meta['safeguarding_confirmed'] ) ? 'yes' : '' );
		$consent_notes  = sanitize_textarea_field( (string) ( $meta['consent_notes'] ?? '' ) );
		$is_consented   = $consent_status !== '' || ! empty( $meta['safeguarding_confirmed'] );

		$stories_table = $wpdb->prefix . 'eemts_stories';
		$media_table   = $wpdb->prefix . 'eemts_story_media';

		$existing_story_id = isset( $meta['story_id'] ) ? (int) $meta['story_id'] : 0;
		if ( $existing_story_id > 0 ) {
			// Verify the target story actually belongs to the authorized parent record (prevents cross-record/cross-nation IDOR).
			$existing_row = $wpdb->get_row(
				$wpdb->prepare(
					"SELECT id, local_folder_path FROM {$stories_table} WHERE id = %d AND record_type = %s AND record_code = %s LIMIT 1",
					$existing_story_id,
					$record_type,
					$record_code
				)
			);
			if ( ! $existing_row ) {
				return [ 'error' => 'Story not found for this record.' ];
			}
			$upd_cols = [
				'caption_text'   => $caption,
				'checklist_json' => $checklist,
				'backup_status'  => 'pending',
			];
			foreach ( [ 'nation_id', 'zone_id', 'church_id', 'program_id' ] as $int_col ) {
				if ( isset( $meta[ $int_col ] ) ) {
					$upd_cols[ $int_col ] = (int) $meta[ $int_col ];
				}
			}
			if ( array_key_exists( 'story_date', $meta ) ) {
				$upd_cols['story_date'] = $meta['story_date'] ? sanitize_text_field( (string) $meta['story_date'] ) : null;
			}
			if ( array_key_exists( 'location_label', $meta ) ) {
				$upd_cols['location_label'] = sanitize_text_field( (string) $meta['location_label'] );
			}
			if ( ! empty( $meta['story_category'] ) ) {
				$upd_cols['story_category'] = sanitize_key( (string) $meta['story_category'] );
			}
			if ( ! empty( $meta['status'] ) ) {
				$upd_cols['status'] = sanitize_key( (string) $meta['status'] );
			}
			if ( array_key_exists( 'custom_data_json', $meta ) && is_string( $meta['custom_data_json'] ) ) {
				$upd_cols['custom_data_json'] = $meta['custom_data_json'];
			}
			if ( $story_type !== '' ) {
				$upd_cols['story_type'] = $story_type;
			}
			if ( $subject_role !== '' ) {
				$upd_cols['subject_role'] = $subject_role;
			}
			if ( array_key_exists( 'story_title', $meta ) ) {
				$upd_cols['story_title'] = $story_title;
			}
			if ( array_key_exists( 'direct_quote', $meta ) ) {
				$upd_cols['direct_quote'] = $direct_quote;
			}
			if ( array_key_exists( 'multiplication_depth', $meta ) ) {
				$upd_cols['multiplication_depth'] = $mult_depth;
			}
			if ( $beats_json !== '' ) {
				$upd_cols['structured_beats_json'] = $beats_json;
			}
			if ( $consent_status !== '' ) {
				$upd_cols['consent_status']            = $consent_status;
				$upd_cols['consent_notes']             = $consent_notes;
				$upd_cols['safeguarding_confirmed']    = 1;
				$upd_cols['safeguarding_confirmed_at'] = current_time( 'mysql' );
			} elseif ( ! empty( $meta['safeguarding_confirmed'] ) ) {
				$upd_cols['safeguarding_confirmed']    = 1;
				$upd_cols['safeguarding_confirmed_at'] = current_time( 'mysql' );
			}
			$wpdb->update(
				$stories_table,
				$upd_cols,
				[
					'id'          => $existing_story_id,
					'record_type' => $record_type,
					'record_code' => $record_code,
				]
			);
			$story_id = $existing_story_id;
			if ( ! empty( $existing_row->local_folder_path ) ) {
				$abs_dir = (string) $existing_row->local_folder_path;
			}
		} else {
			$wpdb->insert(
				$stories_table,
				[
					'record_type'               => $record_type,
					'record_code'               => $record_code,
					'program_id'                => $program_id,
					'nation_id'                 => (int) ( $meta['nation_id'] ?? 0 ),
					'zone_id'                   => (int) ( $meta['zone_id'] ?? 0 ),
					'church_id'                 => (int) ( $meta['church_id'] ?? 0 ),
					'story_date'                => ! empty( $meta['story_date'] ) ? sanitize_text_field( (string) $meta['story_date'] ) : null,
					'location_label'            => sanitize_text_field( (string) ( $meta['location_label'] ?? '' ) ),
					'story_category'            => sanitize_key( (string) ( $meta['story_category'] ?? 'general' ) ) ?: 'general',
					'status'                    => sanitize_key( (string) ( $meta['status'] ?? 'published' ) ) ?: 'published',
					'custom_data_json'          => isset( $meta['custom_data_json'] ) && is_string( $meta['custom_data_json'] ) ? $meta['custom_data_json'] : null,
					'story_number'              => $story_num,
					'story_type'                => $story_type,
					'subject_role'              => $subject_role,
					'story_title'               => $story_title,
					'direct_quote'              => $direct_quote,
					'multiplication_depth'      => $mult_depth,
					'structured_beats_json'     => $beats_json,
					'caption_text'              => $caption,
					'checklist_json'            => $checklist,
					'local_folder_path'         => $abs_dir,
					'backup_status'             => 'pending',
					'consent_status'            => $consent_status !== '' ? $consent_status : 'yes',
					'consent_notes'             => $consent_notes,
					'safeguarding_confirmed'    => $is_consented ? 1 : 0,
					'safeguarding_confirmed_at' => $is_consented ? current_time( 'mysql' ) : null,
					'created_by_email'          => $user_email,
				]
			);
			$story_id = (int) $wpdb->insert_id;
		}

		$context_text = self::format_context_document( $record_code, $caption, $meta, $date_str );
		file_put_contents( trailingslashit( $abs_dir ) . sanitize_file_name( $record_code . '_Story_Context.txt' ), $context_text );

		foreach ( $files as $idx => $f ) {
			if ( ! is_array( $f ) ) {
				continue;
			}
			// 6.9.6 (audit P2-8): a multipart upload arrives as a PHP temp file and is moved into place
			// without loading it into memory. Base64 in JSON still works (offline queue replays).
			$tmp_path = is_string( $f['tmp_path'] ?? null ) ? $f['tmp_path'] : '';
			$binary   = '';
			if ( '' !== $tmp_path ) {
				if ( ! self::is_php_upload( $tmp_path ) ) {
					SystemLogger::caution( 'media', "Ignored a story file on {$record_code} that was not an HTTP upload", [ 'record_code' => $record_code ] );
					continue;
				}
				$sniff = (string) file_get_contents( $tmp_path, false, null, 0, 65536 );
			} else {
				$raw_b64 = is_string( $f['base64'] ?? null ) ? $f['base64'] : '';
				if ( '' === $raw_b64 ) {
					continue;
				}
				$binary = self::decode_base64_payload( $raw_b64 );
				if ( '' === $binary ) {
					continue;
				}
				$sniff = $binary;
			}
			if ( '' === $sniff ) {
				continue;
			}

			$raw_name_val = $f['filename'] ?? ( $f['name'] ?? null );
			if ( null !== $raw_name_val && ! is_string( $raw_name_val ) ) {
				continue;
			}
			$orig_name = sanitize_file_name( is_string( $raw_name_val ) ? $raw_name_val : ( 'media_' . ( $idx + 1 ) ) );
			$real_mime = self::detect_safe_mime( $sniff, $orig_name );
			if ( $real_mime === '' ) {
				SystemLogger::caution( 'media', "Rejected unsupported or spoofed file upload '{$orig_name}' on {$record_code}", [ 'record_code' => $record_code, 'filename' => $orig_name ] );
				continue;
			}

			$safe_ext  = self::ALLOWED_MIME_EXT[ $real_mime ];
			$base_stem = self::sanitize_media_stem( $orig_name, 'media_' . ( $idx + 1 ) );
			// Unguessable component (128-bit) so files cannot be enumerated even where .htaccess is ignored.
			$dest_name = sanitize_file_name( $record_code . '_' . bin2hex( random_bytes( 16 ) ) . '_' . $idx . '_' . $base_stem . '.' . $safe_ext );
			$dest_path = trailingslashit( $abs_dir ) . $dest_name;
			$dest_url  = trailingslashit( $base_url ) . $dest_name;

			$stored = '' !== $tmp_path ? move_uploaded_file( $tmp_path, $dest_path ) : ( false !== file_put_contents( $dest_path, $binary ) );
			if ( $stored ) {
				[ $img_w, $img_h ] = self::image_dimensions( $dest_path, $real_mime );
				$wpdb->insert(
					$media_table,
					[
						'story_id'      => $story_id,
						'file_name'     => $dest_name,
						'local_path'    => $dest_path,
						'local_url'     => $dest_url,
						'mime_type'     => $real_mime,
						'file_size'     => '' !== $tmp_path ? (int) filesize( $dest_path ) : strlen( $binary ),
						'photo_caption' => sanitize_text_field( is_string( $f['photo_caption'] ?? null ) ? $f['photo_caption'] : '' ),
						'is_cover'      => ! empty( $f['is_cover'] ) ? 1 : 0,
						'width'         => $img_w,
						'height'        => $img_h,
						'backup_status' => 'pending',
					]
				);
			}
		}

		if ( ! empty( $meta['structured_beats']['chain'] ) && is_array( $meta['structured_beats']['chain'] ) ) {
			self::sync_story_multiplication_nodes( $story_id, $record_type, $record_code, $program_id, $meta['structured_beats']['chain'] );
		}

		DriveBackupWorker::enqueue_story_backup( $story_id );

		return [
			'story_id'   => $story_id,
			'folder_url' => $base_url,
		];
	}

	/**
	 * Synchronizes a story's 2 Timothy 2:2 generational chain into wp_eemts_multiplication_nodes
	 * linked to the parent record's nation_id, zone_id, church_id, and program_id.
	 *
	 * @param array<int, mixed> $chain
	 */
	public static function sync_story_multiplication_nodes( int $story_id, string $record_type, string $record_code, int $program_id, array $chain ): void {
		global $wpdb;
		$m_table = $wpdb->prefix . 'eemts_multiplication_nodes';
		if ( 'standalone' === $record_type ) {
			$parent = $wpdb->get_row( $wpdb->prepare( "SELECT nation_id, zone_id, church_id, program_id FROM {$wpdb->prefix}eemts_stories WHERE id = %d LIMIT 1", $story_id ) );
		} else {
			$p_table = $wpdb->prefix . ( 'workshop' === $record_type ? 'eemts_workshops' : 'eemts_implementations' );
			$parent  = $wpdb->get_row( $wpdb->prepare( "SELECT nation_id, zone_id, church_id, program_id FROM {$p_table} WHERE code = %s LIMIT 1", $record_code ) );
		}

		$nation_id = $parent ? (int) $parent->nation_id : 0;
		$zone_id   = $parent ? (int) $parent->zone_id : 0;
		$church_id = $parent ? (int) $parent->church_id : 0;
		$pid       = $program_id > 0 ? $program_id : ( $parent ? (int) $parent->program_id : 0 );

		$wpdb->delete( $m_table, [ 'story_id' => $story_id ], [ '%d' ] );

		$prev_actor = 'Equipper';
		foreach ( array_values( $chain ) as $idx => $entry ) {
			$txt = trim( sanitize_text_field( (string) $entry ) );
			if ( '' === $txt ) {
				continue;
			}
			$gen_num = min( 6, $idx + 1 );
			$wpdb->insert(
				$m_table,
				[
					'nation_id'      => $nation_id,
					'zone_id'        => $zone_id,
					'church_id'      => $church_id,
					'program_id'     => $pid,
					'record_type'    => $record_type,
					'record_code'    => $record_code,
					'story_id'       => $story_id,
					'generation_num' => $gen_num,
					'equipper_name'  => $prev_actor,
					'disciple_name'  => mb_substr( $txt, 0, 140, 'UTF-8' ),
					'role_label'     => 'Generation ' . $gen_num,
					'testimony_note' => $txt,
				],
				[ '%d', '%d', '%d', '%d', '%s', '%s', '%d', '%d', '%s', '%s', '%s', '%s' ]
			);
			$prev_actor = mb_substr( $txt, 0, 140, 'UTF-8' );
		}
	}

	public static function delete_media_item( int $media_id ): bool {
		global $wpdb;
		$media_table = $wpdb->prefix . 'eemts_story_media';
		$item        = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$media_table} WHERE id = %d", $media_id ) );
		if ( ! $item ) {
			return false;
		}

		if ( ! empty( $item->local_path ) && file_exists( (string) $item->local_path ) ) {
			@unlink( (string) $item->local_path );
		}

		if ( ! empty( $item->drive_file_id ) ) {
			DriveBackupWorker::enqueue_file_trash( (string) $item->drive_file_id );
		}

		$wpdb->delete( $media_table, [ 'id' => $media_id ], [ '%d' ] );
		return true;
	}

	private static function format_context_document( string $code, string $caption, array $meta, string $date_str ): string {
		$type_labels = [
			'trainee_salvation'        => 'Workshop — Trainee Salvation / New Faith at Training',
			'ojt_encounter'            => 'Workshop — On-the-Job Training (OJT) Encounter',
			'gospel_clarity'           => 'Workshop — Gospel Clarity / Assurance Breakthrough',
			'leader_mobilization'      => 'Workshop — Leader / Pastor Mobilization',
			'general_workshop'         => 'Workshop — General Workshop Experience',
			'life_transformation'      => 'Implementation — Life Transformation',
			'gospel_witness'           => 'Implementation — Gospel Witness Story',
			'spiritual_multiplication' => 'Implementation — Spiritual Multiplication (2 Tim 2:2)',
			'impl_ojt_outreach'        => 'Implementation — Implementation OJT / Outreach',
			'church_renewal'           => 'Implementation — Local Church Renewal',
		];
		$st_key   = (string) ( $meta['story_type'] ?? '' );
		$st_label = $type_labels[ $st_key ] ?? ( $st_key !== '' ? ucwords( str_replace( '_', ' ', $st_key ) ) : 'Ministry Impact Story' );
		$c_stat   = (string) ( $meta['consent_status'] ?? 'yes' );
		$c_map    = [
			'yes'     => 'YES — Permission granted to share photo/video and/or name',
			'no'      => 'NO — Keep private / internal ministry reporting only (do not publish identifiable faces or names)',
			'context' => 'CONDITIONAL — See specific permission context below',
		];
		$c_line  = $c_map[ $c_stat ] ?? 'Confirmed';
		$c_notes = trim( (string) ( $meta['consent_notes'] ?? '' ) );

		$doc = "EVANGELISM EXPLOSION INTERNATIONAL — EE STORY STUDIO BRIEF\n"
			. "==========================================================\n"
			. 'Event Code: ' . $code . "\n"
			. 'Story Archetype: ' . $st_label . "\n"
			. ( ! empty( $meta['story_title'] ) ? 'Headline: ' . (string) $meta['story_title'] . "\n" : '' )
			. ( ! empty( $meta['subject_role'] ) ? 'Main Subject Role: ' . ucfirst( (string) $meta['subject_role'] ) . "\n" : '' )
			. 'Program: ' . (string) ( $meta['program_name'] ?? '' ) . "\n"
			. 'Nation: ' . (string) ( $meta['nation'] ?? '' ) . "\n"
			. 'Host / Church & Location: ' . (string) ( $meta['host'] ?? '' ) . ' (' . (string) ( $meta['location'] ?? '' ) . ")\n"
			. 'Submitted By: ' . (string) ( $meta['user_name'] ?? '' ) . ' (' . (string) ( $meta['user_email'] ?? '' ) . ")\n"
			. 'Date Saved: ' . $date_str . "\n"
			. 'Photo/Video & Name Permission: ' . $c_line . "\n"
			. ( $c_notes !== '' ? 'Permission Context: ' . $c_notes . "\n" : '' );

		$beats = is_array( $meta['structured_beats'] ?? null ) ? $meta['structured_beats'] : [];
		if ( ! empty( $beats['chain'] ) && is_array( $beats['chain'] ) ) {
			$doc .= "\nSPIRITUAL MULTIPLICATION CHAIN (2 TIMOTHY 2:2):\n"
				. "-----------------------------------------------\n";
			foreach ( $beats['chain'] as $idx => $gen ) {
				$g_txt = trim( (string) $gen );
				if ( $g_txt !== '' ) {
					$doc .= sprintf( "Generation %d: %s\n", $idx + 1, $g_txt );
				}
			}
		}

		if ( ! empty( $meta['direct_quote'] ) ) {
			$doc .= "\nPULL-QUOTE:\n"
				. "-----------\n\"" . trim( (string) $meta['direct_quote'] ) . "\"\n";
		}

		$doc .= "\nAUTHENTIC TESTIMONY / STORY:\n"
			. "----------------------------\n"
			. $caption . "\n";

		return $doc;
	}

	/**
	 * Saves a verified profile photo into wp-content/uploads/eemts-avatars/ using finfo binary inspection.
	 */
	public static function save_user_avatar( string $email, string $base64, string $filename ): array {
		$binary = self::decode_base64_payload( $base64 );
		if ( '' === $binary ) {
			return [ 'error' => 'Invalid image data.' ];
		}
		if ( strlen( $binary ) > 5242880 ) { // 5 MB max for avatar
			return [ 'error' => 'Profile photo exceeds 5MB limit.' ];
		}
		$mime = self::detect_safe_mime( $binary, $filename );
		if ( ! in_array( $mime, [ 'image/jpeg', 'image/png', 'image/webp', 'image/gif' ], true ) ) {
			return [ 'error' => 'Profile photo must be JPG, PNG, WebP, or GIF.' ];
		}

		$upload_dir = wp_upload_dir();
		$avatar_dir = trailingslashit( $upload_dir['basedir'] ) . 'eemts-avatars';
		$avatar_url = trailingslashit( $upload_dir['baseurl'] ) . 'eemts-avatars';
		self::ensure_upload_guards( $avatar_dir );

		$ext       = self::ALLOWED_MIME_EXT[ $mime ] ?? 'jpg';
		$dest_name = 'avatar_' . substr( hash( 'sha256', strtolower( trim( $email ) ) ), 0, 12 ) . '_' . time() . '.' . $ext;
		$dest_path = trailingslashit( $avatar_dir ) . $dest_name;

		if ( false === file_put_contents( $dest_path, $binary ) ) {
			return [ 'error' => 'Failed to save profile photo.' ];
		}
		return [ 'url' => trailingslashit( $avatar_url ) . $dest_name ];
	}
}
