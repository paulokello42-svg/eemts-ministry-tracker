<?php
namespace EEMTS\Storage;

use EEMTS\Logging\SystemLogger;
use EEMTS\Security\Crypto;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class DriveBackupWorker {

	public const OPTION_ENABLED          = 'eemts_drive_backup_enabled';
	public const OPTION_MASTER_FOLDER_ID = 'eemts_drive_master_folder_id';
	public const OPTION_SERVICE_JSON     = 'eemts_drive_service_account_json';

	public static function init(): void {
		add_action( 'eemts_sync_story_to_drive', [ __CLASS__, 'process_story_backup' ], 10, 1 );
		add_action( 'eemts_trash_drive_file', [ __CLASS__, 'process_file_trash' ], 10, 1 );
		add_action( 'eemts_ingest_drive_story_folder', [ __CLASS__, 'ingest_story_folder' ], 10, 1 );
	}

	public static function enqueue_folder_ingest( int $story_id ): void {
		if ( $story_id <= 0 ) {
			return;
		}
		if ( function_exists( 'as_enqueue_async_action' ) ) {
			as_enqueue_async_action( 'eemts_ingest_drive_story_folder', [ 'story_id' => $story_id ], 'eemts-backup' );
		} else {
			if ( ! wp_next_scheduled( 'eemts_ingest_drive_story_folder', [ $story_id ] ) ) {
				wp_schedule_single_event( time() + 2, 'eemts_ingest_drive_story_folder', [ $story_id ] );
			}
			if ( function_exists( 'spawn_cron' ) ) {
				@spawn_cron();
			}
		}
	}

	public static function enqueue_story_backup( int $story_id ): void {
		if ( $story_id <= 0 ) {
			return;
		}
		if ( function_exists( 'as_enqueue_async_action' ) ) {
			as_enqueue_async_action( 'eemts_sync_story_to_drive', [ 'story_id' => $story_id ], 'eemts-backup' );
		} else {
			if ( ! wp_next_scheduled( 'eemts_sync_story_to_drive', [ $story_id ] ) ) {
				wp_schedule_single_event( time() + 2, 'eemts_sync_story_to_drive', [ $story_id ] );
			}
			if ( function_exists( 'spawn_cron' ) ) {
				@spawn_cron();
			}
		}
	}

	public static function enqueue_file_trash( string $drive_file_id ): void {
		$clean = trim( $drive_file_id );
		if ( '' === $clean ) {
			return;
		}
		if ( function_exists( 'as_enqueue_async_action' ) ) {
			as_enqueue_async_action( 'eemts_trash_drive_file', [ 'drive_file_id' => $clean ], 'eemts-backup' );
		} else {
			wp_schedule_single_event( time() + 3, 'eemts_trash_drive_file', [ $clean ] );
		}
	}

	private static function get_service_account_email(): string {
		$raw_json = Crypto::get_secret_option( self::OPTION_SERVICE_JSON, 'EEMTS_DRIVE_SERVICE_JSON' );
		$creds    = json_decode( $raw_json, true );
		return is_array( $creds ) ? trim( (string) ( $creds['client_email'] ?? '' ) ) : '';
	}

	/**
	 * Lists files in a Google Drive folder using Service Account OAuth (with Shared Drives support)
	 * and falls back to public Google Drive folder HTML parsing when shared via link.
	 *
	 * @return array<int, array{id:string, name:string, mimeType:string}>
	 */
	private static function list_drive_folder_children( string $folder_id, string $token, bool $has_tok ): array {
		$files = [];

		// 1. Authenticated Google Drive API v3 (My Drive + Shared Drives, paginated)
		if ( $has_tok ) {
			$page_token = '';
			do {
				$q   = sprintf( "'%s' in parents and trashed = false", addslashes( $folder_id ) );
				$url = 'https://www.googleapis.com/drive/v3/files?q=' . rawurlencode( $q )
					. '&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=nextPageToken,files(id,name,mimeType,size)';
				if ( '' !== $page_token ) {
					$url .= '&pageToken=' . rawurlencode( $page_token );
				}
				$res = wp_remote_get( $url, [
					'headers' => [ 'Authorization' => 'Bearer ' . $token ],
					'timeout' => 20,
				] );
				if ( is_wp_error( $res ) || 200 !== (int) wp_remote_retrieve_response_code( $res ) ) {
					break;
				}
				$body = json_decode( wp_remote_retrieve_body( $res ), true );
				if ( is_array( $body['files'] ?? null ) ) {
					foreach ( $body['files'] as $f_item ) {
						$files[] = $f_item;
					}
				}
				$page_token = (string) ( $body['nextPageToken'] ?? '' );
			} while ( '' !== $page_token && count( $files ) < 300 );
		}

		// 2. Public-shared folder fallback ("Anyone with the link") using full DOMDocument parsing
		if ( empty( $files ) ) {
			$ua_headers = [
				'User-Agent'      => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
				'Accept-Language' => 'en-US,en;q=0.9',
			];
			$seen_ids = [ $folder_id => true ];

			foreach ( [
				'https://drive.google.com/embeddedfolderview?id=' . rawurlencode( $folder_id ) . '#list',
				'https://drive.google.com/drive/folders/' . rawurlencode( $folder_id ) . '?usp=sharing',
			] as $target_url ) {
				$resp = wp_remote_get( $target_url, [
					'headers' => $ua_headers,
					'timeout' => 20,
				] );
				if ( is_wp_error( $resp ) || 200 !== (int) wp_remote_retrieve_response_code( $resp ) ) {
					continue;
				}
				$html = (string) wp_remote_retrieve_body( $resp );
				if ( '' === $html ) {
					continue;
				}

				// 2a. Full DOM parsing of `embeddedfolderview` rows (`id="entry-FILE_ID"`)
				if ( class_exists( '\DOMDocument' ) && strpos( $html, 'entry-' ) !== false ) {
					$dom  = new \DOMDocument();
					$prev = libxml_use_internal_errors( true );
					@$dom->loadHTML( '<?xml encoding="UTF-8">' . $html );
					libxml_clear_errors();
					libxml_use_internal_errors( $prev );

					$xpath = new \DOMXPath( $dom );
					$nodes = $xpath->query( "//*[starts-with(@id, 'entry-')]" );
					if ( $nodes && $nodes->length > 0 ) {
						foreach ( $nodes as $node ) {
							$raw_id = (string) $node->getAttribute( 'id' );
							$fid    = preg_replace( '/^entry-/', '', $raw_id );
							if ( '' === $fid || isset( $seen_ids[ $fid ] ) ) {
								continue;
							}
							$fname = '';
							$t_nodes = $xpath->query( ".//*[contains(@class, 'flip-entry-title')]", $node );
							if ( $t_nodes && $t_nodes->length > 0 ) {
								$fname = trim( (string) $t_nodes->item( 0 )->textContent );
							}
							$is_dir = false;
							$a_nodes = $xpath->query( './/a[@href]', $node );
							if ( $a_nodes ) {
								foreach ( $a_nodes as $an ) {
									$href = (string) $an->getAttribute( 'href' );
									if ( strpos( $href, '/folders/' ) !== false ) {
										$is_dir = true;
									}
									if ( '' === $fname && '' !== trim( (string) $an->textContent ) ) {
										$fname = trim( (string) $an->textContent );
									}
								}
							}
							$seen_ids[ $fid ] = true;
							$files[]          = [
								'id'       => $fid,
								'name'     => $fname ?: ( 'drive_' . substr( $fid, 0, 8 ) ),
								'mimeType' => $is_dir ? 'application/vnd.google-apps.folder' : self::guess_mime_from_filename( $fname ),
							];
						}
					}
				}

				// 2b. Match explicit subfolder links (`/folders/ID`)
				if ( preg_match_all( '#/folders/([a-zA-Z0-9_-]{20,})#', $html, $fm ) ) {
					foreach ( $fm[1] as $sub_id ) {
						$sub_id = trim( (string) $sub_id );
						if ( '' !== $sub_id && ! isset( $seen_ids[ $sub_id ] ) ) {
							$seen_ids[ $sub_id ] = true;
							$files[]             = [
								'id'       => $sub_id,
								'name'     => 'Subfolder_' . substr( $sub_id, 0, 6 ),
								'mimeType' => 'application/vnd.google-apps.folder',
							];
						}
					}
				}

				// 2c. Match modern Drive `data-id="FILE_ID"` cards
				if ( preg_match_all( '#data-id="([a-zA-Z0-9_-]{22,})"[^>]*>#i', $html, $dm, PREG_OFFSET_CAPTURE ) ) {
					foreach ( $dm[1] as $m_entry ) {
						$fid = trim( (string) $m_entry[0] );
						$pos = (int) $m_entry[1];
						if ( '' === $fid || isset( $seen_ids[ $fid ] ) ) {
							continue;
						}
						$slice = substr( $html, max( 0, $pos - 120 ), 900 );
						$fname = '';
						if ( preg_match( '#(?:aria-label|data-tooltip|title)="([^"]+)"#', $slice, $tm ) ) {
							$fname = html_entity_decode( trim( (string) $tm[1] ), ENT_QUOTES, 'UTF-8' );
						}
						$is_dir           = stripos( $slice, 'folder' ) !== false && strpos( $fname, '.' ) === false;
						$seen_ids[ $fid ] = true;
						$files[]          = [
							'id'       => $fid,
							'name'     => $fname ?: ( 'drive_' . substr( $fid, 0, 8 ) ),
							'mimeType' => $is_dir ? 'application/vnd.google-apps.folder' : self::guess_mime_from_filename( $fname ),
						];
					}
				}

				if ( ! empty( $files ) ) {
					break;
				}
			}
		}

		return $files;
	}

	private static function guess_mime_from_filename( string $fname ): string {
		$ext = strtolower( (string) pathinfo( $fname, PATHINFO_EXTENSION ) );
		$map = [
			'jpg'  => 'image/jpeg',
			'jpeg' => 'image/jpeg',
			'png'  => 'image/png',
			'webp' => 'image/webp',
			'gif'  => 'image/gif',
			'mp4'  => 'video/mp4',
			'mov'  => 'video/quicktime',
			'webm' => 'video/webm',
			'txt'  => 'text/plain',
			'md'   => 'text/plain',
			'rtf'  => 'text/plain',
			'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
			'pdf'  => 'application/pdf',
		];
		return $map[ $ext ] ?? 'probe';
	}

	private static function download_drive_binary_candidate( string $fid, string $token, bool $has_tok ): string {
		$urls = [];
		if ( $has_tok ) {
			$urls[] = 'https://www.googleapis.com/drive/v3/files/' . rawurlencode( $fid ) . '?alt=media&supportsAllDrives=true';
		}
		$urls[] = 'https://drive.google.com/uc?export=download&confirm=t&id=' . rawurlencode( $fid );

		foreach ( $urls as $idx => $u ) {
			$headers = ( 0 === $idx && $has_tok ) ? [ 'Authorization' => 'Bearer ' . $token ] : [];
			$res     = wp_remote_get( $u, [
				'headers'     => $headers,
				'timeout'     => 25,
				'redirection' => 5,
			] );
			if ( is_wp_error( $res ) || 200 !== (int) wp_remote_retrieve_response_code( $res ) ) {
				continue;
			}
			$body = (string) wp_remote_retrieve_body( $res );
			if ( '' !== $body && strlen( $body ) <= 41943040 && stripos( ltrim( $body ), '<!DOCTYPE html' ) !== 0 && stripos( ltrim( $body ), '<html' ) !== 0 ) {
				return $body;
			}
		}
		return '';
	}

	private static function export_drive_doc_text_candidate( string $fid, string $token, bool $has_tok ): string {
		$urls = [];
		if ( $has_tok ) {
			$urls[] = 'https://www.googleapis.com/drive/v3/files/' . rawurlencode( $fid ) . '/export?mimeType=text/plain';
		}
		$urls[] = 'https://docs.google.com/document/d/' . rawurlencode( $fid ) . '/export?format=txt';

		foreach ( $urls as $idx => $u ) {
			$headers = ( 0 === $idx && $has_tok ) ? [ 'Authorization' => 'Bearer ' . $token ] : [];
			$res     = wp_remote_get( $u, [
				'headers'     => $headers,
				'timeout'     => 18,
				'redirection' => 5,
			] );
			if ( is_wp_error( $res ) || 200 !== (int) wp_remote_retrieve_response_code( $res ) ) {
				continue;
			}
			$txt = trim( wp_check_invalid_utf8( (string) wp_remote_retrieve_body( $res ), true ) );
			if ( '' !== $txt && stripos( $txt, '<!DOCTYPE html' ) !== 0 && stripos( $txt, '<html' ) !== 0 ) {
				return $txt;
			}
		}
		return '';
	}

	/**
	 * Retrieves photos, videos, and Google Doc / .txt narrative files from a story's
	 * linked Google Drive folder (including `Story 01` subfolders and extensionless Drive names)
	 * and saves them locally into wp_eemts_story_media so they render natively in the portal.
	 *
	 * @return array{imported_media:int, existing_media:int, updated_text:bool, error?:string}
	 */
	public static function ingest_story_folder( int $story_id ): array {
		global $wpdb;
		$stories_table = $wpdb->prefix . 'eemts_stories';
		$media_table   = $wpdb->prefix . 'eemts_story_media';
		$story         = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$stories_table} WHERE id = %d", $story_id ) );
		if ( ! $story ) {
			return [ 'imported_media' => 0, 'existing_media' => 0, 'updated_text' => false, 'error' => 'Story not found.' ];
		}

		// Per-story concurrency mutex so simultaneous WP-Cron & manual syncs never duplicate media
		$lock_key = 'eemts_ingest_lock_' . $story_id;
		if ( get_transient( $lock_key ) ) {
			$existing_cnt = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$media_table} WHERE story_id = %d", $story_id ) );
			return [ 'imported_media' => 0, 'existing_media' => $existing_cnt, 'updated_text' => false ];
		}
		set_transient( $lock_key, 1, 60 );
		self::deduplicate_story_media( $story_id );

		$drive_id    = trim( (string) ( $story->drive_folder_id ?? '' ) );
		$folder_url  = trim( (string) ( $story->drive_folder_url ?? '' ) );
		$is_file_url = false;

		if ( '' !== $folder_url ) {
			if ( preg_match( '#/file/d/([a-zA-Z0-9_-]+)#', $folder_url, $fm ) ) {
				$drive_id    = (string) $fm[1];
				$is_file_url = true;
			} elseif ( preg_match( '#/folders/([a-zA-Z0-9_-]+)|[?&]id=([a-zA-Z0-9_-]+)#', $folder_url, $m ) ) {
				$drive_id = (string) ( $m[1] ?: ( $m[2] ?? '' ) );
			}
		}
		if ( '' === $drive_id ) {
			return [ 'imported_media' => 0, 'existing_media' => 0, 'updated_text' => false, 'error' => 'No Google Drive folder or file ID is attached to this story.' ];
		}

		$token   = self::get_access_token();
		$has_tok = is_string( $token ) && '' !== $token;
		$files   = [];

		if ( $is_file_url ) {
			$files[] = [ 'id' => $drive_id, 'name' => sanitize_file_name( (string) $story->record_code ) . '_media', 'mimeType' => 'probe' ];
		} else {
			$queue_dirs   = [ [ 'id' => $drive_id, 'depth' => 0 ] ];
			$visited_dirs = [ $drive_id => true ];
			$expanded     = [];
			while ( ! empty( $queue_dirs ) ) {
				$cur_dir  = array_shift( $queue_dirs );
				$cur_id   = (string) $cur_dir['id'];
				$cur_dep  = (int) $cur_dir['depth'];
				$children = self::list_drive_folder_children( $cur_id, $has_tok ? $token : '', $has_tok );
				foreach ( $children as $item ) {
					$iid   = (string) ( $item['id'] ?? '' );
					$itype = (string) ( $item['mimeType'] ?? '' );
					if ( '' === $iid ) {
						continue;
					}
					if ( 'application/vnd.google-apps.folder' === $itype ) {
						if ( $cur_dep < 3 && ! isset( $visited_dirs[ $iid ] ) ) {
							$visited_dirs[ $iid ] = true;
							$queue_dirs[]         = [ 'id' => $iid, 'depth' => $cur_dep + 1 ];
						}
						continue;
					}
					if ( 'probe' === $itype && $cur_dep < 2 && ! isset( $visited_dirs[ $iid ] ) ) {
						$sub_children = self::list_drive_folder_children( $iid, $has_tok ? $token : '', $has_tok );
						if ( ! empty( $sub_children ) ) {
							$visited_dirs[ $iid ] = true;
							foreach ( $sub_children as $sc ) {
								if ( 'application/vnd.google-apps.folder' !== ( $sc['mimeType'] ?? '' ) ) {
									$expanded[] = $sc;
								}
							}
							continue;
						}
					}
					$expanded[] = $item;
				}
			}
			$dedup_files   = [];
			$seen_file_ids = [];
			foreach ( $expanded as $ef ) {
				$efid = trim( (string) ( $ef['id'] ?? '' ) );
				if ( '' !== $efid && ! isset( $seen_file_ids[ $efid ] ) ) {
					$seen_file_ids[ $efid ] = true;
					$dedup_files[]          = $ef;
				}
			}
			$files = $dedup_files;
		}

		if ( empty( $files ) ) {
			delete_transient( $lock_key );
			$sa_email = self::get_service_account_email();
			$hint     = '' !== $sa_email
				? "Share the Google Drive folder with '{$sa_email}' (Viewer) or set link access to 'Anyone with the link', then select Sync again."
				: "Set the Google Drive folder sharing to 'Anyone with the link' (Viewer) or configure a Google Service Account under WP Admin → Media & Drive Backup.";
			return [
				'imported_media' => 0,
				'existing_media' => 0,
				'updated_text'   => false,
				'error'          => 'Unable to access files inside this Google Drive folder. ' . $hint,
			];
		}

		$upload_dir = wp_upload_dir();
		$abs_dir    = trim( (string) ( $story->local_folder_path ?? '' ) );
		if ( '' === $abs_dir ) {
			$rel_dir  = 'eemts-stories/drive-sync/' . sanitize_file_name( (string) $story->record_code ) . '/Story_' . max( 1, (int) $story->story_number );
			$abs_dir  = trailingslashit( $upload_dir['basedir'] ) . $rel_dir;
			$base_url = trailingslashit( $upload_dir['baseurl'] ) . $rel_dir;
		} else {
			$base_url = str_replace(
				wp_normalize_path( (string) $upload_dir['basedir'] ),
				(string) $upload_dir['baseurl'],
				wp_normalize_path( $abs_dir )
			);
		}
		wp_mkdir_p( $abs_dir );

		$imported_media = 0;
		$updated_text   = false;
		$has_cover      = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$media_table} WHERE story_id = %d AND is_cover = 1", $story_id ) ) > 0;
		$allowed_mimes  = [
			'image/jpeg'      => 'jpg',
			'image/png'       => 'png',
			'image/webp'      => 'webp',
			'image/gif'       => 'gif',
			'video/mp4'       => 'mp4',
			'video/quicktime' => 'mov',
			'video/webm'      => 'webm',
		];

		foreach ( $files as $f ) {
			$fid   = sanitize_text_field( (string) ( $f['id'] ?? '' ) );
			$fname = sanitize_file_name( (string) ( $f['name'] ?? '' ) );
			$fmime = strtolower( trim( (string) ( $f['mimeType'] ?? 'probe' ) ) );
			if ( '' === $fid ) {
				continue;
			}

			// 1. Handle Google Docs & extensionless Drive Doc probes BEFORE binary download
			if ( 'application/vnd.google-apps.document' === $fmime || 'probe' === $fmime ) {
				$doc_txt = self::export_drive_doc_text_candidate( $fid, $has_tok ? $token : '', $has_tok );
				if ( '' !== $doc_txt ) {
					if ( self::apply_extracted_drive_text( $story, $fname, $doc_txt ) ) {
						$updated_text = true;
					}
					continue;
				}
				if ( 'application/vnd.google-apps.document' === $fmime ) {
					continue;
				}
			}

			// 2. Skip already-synced Drive file IDs
			$already = (int) $wpdb->get_var(
				$wpdb->prepare( "SELECT COUNT(*) FROM {$media_table} WHERE story_id = %d AND drive_file_id = %s", $story_id, $fid )
			);
			if ( $already > 0 ) {
				continue;
			}

			// 3. Download binary and inspect actual MIME via finfo (works even when Drive filename has no .jpg extension!)
			$binary = self::download_drive_binary_candidate( $fid, $has_tok ? $token : '', $has_tok );
			if ( '' !== $binary ) {
				$real_mime = $fmime;
				if ( class_exists( '\finfo' ) ) {
					$finfo     = new \finfo( FILEINFO_MIME_TYPE );
					$real_mime = strtolower( trim( (string) $finfo->buffer( $binary ) ) );
				} elseif ( function_exists( 'getimagesizefromstring' ) ) {
					$img_info = @getimagesizefromstring( $binary );
					if ( is_array( $img_info ) && ! empty( $img_info['mime'] ) ) {
						$real_mime = strtolower( trim( (string) $img_info['mime'] ) );
					}
				}

				if ( isset( $allowed_mimes[ $real_mime ] ) ) {
					$ext       = $allowed_mimes[ $real_mime ];
					$stem      = pathinfo( $fname, PATHINFO_FILENAME ) ?: ( 'story_media_' . substr( $fid, 0, 8 ) );
					$dest_name = sanitize_file_name( (string) $story->record_code . '_' . substr( $fid, 0, 8 ) . '_' . $stem . '.' . $ext );
					$dest_path = trailingslashit( $abs_dir ) . $dest_name;
					$dest_url  = trailingslashit( $base_url ) . $dest_name;

					if ( false !== file_put_contents( $dest_path, $binary ) ) {
						$is_img = strpos( $real_mime, 'image/' ) === 0;
						$is_vid = strpos( $real_mime, 'video/' ) === 0;
						if ( $is_img && 'image/gif' !== $real_mime ) {
							self::optimize_local_image_file( $dest_path, LocalMediaStore::IMAGE_MAX_DIM, 80 );
						}
						[ $img_w, $img_h ] = LocalMediaStore::image_dimensions( $dest_path, $real_mime );
						$final_bytes = file_exists( $dest_path ) ? (int) filesize( $dest_path ) : strlen( $binary );
						// Secondary duplicate check on (story_id, drive_file_id) or identical (story_id, mime_type, file_size)
						$dup_id = (int) $wpdb->get_var(
							$wpdb->prepare(
								"SELECT id FROM {$media_table} WHERE story_id = %d AND (drive_file_id = %s OR (mime_type = %s AND file_size = %d AND file_size > 0)) LIMIT 1",
								$story_id,
								$fid,
								$real_mime,
								$final_bytes
							)
						);
						if ( $dup_id > 0 ) {
							@unlink( $dest_path );
							continue;
						}
						$make_cov    = ( ( $is_img || $is_vid ) && ! $has_cover ) ? 1 : 0;
						if ( 1 === $make_cov ) {
							$has_cover = true;
						}
						$wpdb->insert(
							$media_table,
							[
								'story_id'      => $story_id,
								'file_name'     => $dest_name,
								'local_path'    => $dest_path,
								'local_url'     => $dest_url,
								'mime_type'     => $real_mime,
								'file_size'     => $final_bytes,
								'photo_caption' => sanitize_text_field( str_replace( [ '_', '-' ], ' ', $stem ) ),
								'is_cover'      => $make_cov,
								'width'         => $img_w,
								'height'        => $img_h,
								'drive_file_id' => $fid,
								'backup_status' => 'synced',
							]
						);
						$imported_media++;
					}
					continue;
				}

				$is_text_ext  = (bool) preg_match( '/\.(txt|md|rtf|csv|log)$/i', $fname );
				$is_text_mime = 'text/plain' === $fmime
					|| ( 0 === strpos( $real_mime, 'text/' ) && 'text/html' !== $real_mime )
					|| ( 'application/octet-stream' === $real_mime && strpos( $binary, "\0" ) === false && mb_check_encoding( $binary, 'UTF-8' ) );
				if ( ! $updated_text && ( $is_text_ext || $is_text_mime ) ) {
					$txt_clean = trim( wp_check_invalid_utf8( $binary, true ) );
					if ( '' !== $txt_clean && stripos( $txt_clean, '<!DOCTYPE html' ) !== 0 && stripos( $txt_clean, '<html' ) !== 0 ) {
						$updated_text = self::apply_extracted_drive_text( $story, $fname, $txt_clean );
					}
					continue;
				}
			}

			// 4. Extract text from .docx, .pdf, or native Google Docs
			$is_docx_mime = isset( $real_mime ) && in_array( $real_mime, [ 'application/zip', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/octet-stream' ], true );
			if ( ! $updated_text && isset( $binary ) && '' !== $binary && $is_docx_mime && 0 === strpos( $binary, 'PK' ) && class_exists( '\ZipArchive' ) ) {
				$tmp_zip = wp_tempnam( 'eemts_docx_' );
				if ( $tmp_zip && false !== file_put_contents( $tmp_zip, $binary ) ) {
					$za = new \ZipArchive();
					if ( true === $za->open( $tmp_zip ) ) {
						$xml_raw = (string) $za->getFromName( 'word/document.xml' );
						$za->close();
						if ( '' !== $xml_raw ) {
							$plain_docx = trim( wp_strip_all_tags( preg_replace( '/<\/w:p>/', "\n", $xml_raw ) ) );
							if ( '' !== $plain_docx ) {
								$updated_text = self::apply_extracted_drive_text( $story, $fname, $plain_docx );
							}
						}
					}
					@unlink( $tmp_zip );
				}
			}
			if ( ! $updated_text && isset( $binary ) && '' !== $binary && isset( $real_mime ) && 'application/pdf' === $real_mime ) {
				$pdf_txt = self::extract_text_from_pdf_binary( $binary );
				if ( '' !== $pdf_txt ) {
					$updated_text = self::apply_extracted_drive_text( $story, $fname, $pdf_txt );
				}
			}
			if ( ! $updated_text && ( 'probe' === $fmime || '' === ( $binary ?? '' ) ) ) {
				$doc_txt = self::export_drive_doc_text_candidate( $fid, $has_tok ? $token : '', $has_tok );
				if ( '' !== $doc_txt ) {
					$updated_text = self::apply_extracted_drive_text( $story, $fname, $doc_txt );
				}
			}
		}

		$wpdb->update(
			$stories_table,
			[
				'local_folder_path' => $abs_dir,
				'backup_status'     => 'synced',
				'backup_error'      => '',
			],
			[ 'id' => $story_id ]
		);

		self::deduplicate_story_media( $story_id );
		delete_transient( $lock_key );
		$existing_media = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$media_table} WHERE story_id = %d", $story_id ) );

		if ( ( $imported_media > 0 || $updated_text ) && class_exists( '\EEMTS\Api\RestRoutes' ) ) {
			\EEMTS\Api\RestRoutes::bump_data_version();
		}

		return [
			'imported_media' => $imported_media,
			'existing_media' => $existing_media,
			'updated_text'   => $updated_text,
		];
	}


	/**
	 * Extracts the real story author / submitter name from a Drive story text document
	 * (e.g. "Submitted By: Grace Namukasa (grace@example.org)" -> "Grace Namukasa")
	 * while filtering out generic email prefixes such as "hello", "info", or "admin".
	 */

	/**
	 * Scans existing stories in wp_eemts_stories and their local/Drive story text files
	 * to extract real submitter names ("Submitted By:") and persist them into structured_beats_json.
	 */
	public static function backfill_all_story_authors(): int {
		global $wpdb;
		$s_table = $wpdb->prefix . 'eemts_stories';
		$rows    = $wpdb->get_results( "SELECT id, caption_text, local_folder_path, structured_beats_json, created_by_email FROM {$s_table} ORDER BY id DESC LIMIT 2000" ) ?: [];
		$updated = 0;
		foreach ( $rows as $r ) {
			$beats = json_decode( (string) ( $r->structured_beats_json ?? '' ), true );
			if ( ! is_array( $beats ) ) {
				$beats = [];
			}
			$cur_by = strtolower( trim( (string) ( $beats['submittedBy'] ?? '' ) ) );
			if ( '' !== $cur_by && ! in_array( $cur_by, [ 'hello', 'info', 'admin', 'ee field team' ], true ) ) {
				continue;
			}
			$found = self::extract_submitted_by_from_text( (string) ( $r->caption_text ?? '' ) );
			if ( '' === $found && ! empty( $r->local_folder_path ) ) {
				$l_dir = rtrim( (string) $r->local_folder_path, '/\\' );
				if ( is_dir( $l_dir ) ) {
					foreach ( (array) glob( $l_dir . '/*.txt' ) as $tf ) {
						if ( is_readable( $tf ) ) {
							$cand = self::extract_submitted_by_from_text( (string) file_get_contents( $tf ) );
							if ( '' !== $cand ) {
								$found = $cand;
								break;
							}
						}
					}
				}
			}
			if ( '' !== $found ) {
				$beats['submittedBy'] = $found;
				$wpdb->update(
					$s_table,
					[ 'structured_beats_json' => wp_json_encode( $beats ) ],
					[ 'id' => (int) $r->id ]
				);
				$updated++;
			}
		}
		if ( $updated > 0 && class_exists( '\EEMTS\Api\RestRoutes' ) ) {
			\EEMTS\Api\RestRoutes::bump_data_version();
		}
		return $updated;
	}

	public static function extract_submitted_by_from_text( string $raw_text ): string {
		$txt = str_replace( [ "\r\n", "\r" ], "\n", trim( $raw_text ) );
		if ( '' === $txt ) {
			return '';
		}
		$patterns = [
			'/^(?:Submitted\s*By|Story\s*Submitted\s*By|Author|Story\s*By|Written\s*By|Reported\s*By|Coordinator|Leader)\s*:\s*([^\n\r]+)/im',
			'/^By\s*:\s*([^\n\r]+)/im',
		];
		foreach ( $patterns as $rx ) {
			if ( preg_match( $rx, $txt, $m ) ) {
				$cand = trim( (string) $m[1] );
				$cand = trim( (string) preg_replace( '/\s*\([^)]*@[^)]*\)\s*/', ' ', $cand ) );
				$cand = trim( $cand, " \t\n\r\0\x0B-–—:" );
				if ( '' !== $cand && false !== strpos( $cand, '@' ) ) {
					$prefix = strtolower( trim( explode( '@', $cand )[0] ) );
					if ( in_array( $prefix, [ 'hello', 'info', 'admin', 'support', 'noreply', 'no-reply', 'contact', 'office', 'mail', 'system', 'wp-admin' ], true ) ) {
						continue;
					}
					$cand = ucwords( str_replace( [ '.', '_', '-' ], ' ', $prefix ) );
				}
				if ( '' !== $cand && ! in_array( strtolower( $cand ), [ 'hello', 'info', 'admin', 'unknown', 'n/a', 'none' ], true ) && mb_strlen( $cand, 'UTF-8' ) >= 2 ) {
					return sanitize_text_field( mb_substr( $cand, 0, 120, 'UTF-8' ) );
				}
			}
		}
		return '';
	}

	public static function clean_extracted_story_text( string $raw_text ): string {
		$txt = str_replace( [ "\r\n", "\r" ], "\n", trim( $raw_text ) );
		if ( '' === $txt ) {
			return '';
		}
		if ( preg_match( '/^Imported field (?:testimony|story) from Google Drive archive\s*:.*$/i', $txt ) ) {
			return '';
		}
		// Strip exported EEMTS context metadata headers (`HOPE FOR KIDS - STORY CONTEXT ==== ... -----`)
		if ( preg_match( '/^[A-Z0-9\s\-–—]+STORY CONTEXT\s*\n={5,}[\s\S]*?-{5,}\s*\n/i', $txt, $m ) ) {
			$txt = trim( substr( $txt, strlen( $m[0] ) ) );
		} elseif ( preg_match( '/^={5,}[\s\S]*?-{5,}\s*\n/', $txt, $m ) ) {
			$txt = trim( substr( $txt, strlen( $m[0] ) ) );
		}
		$txt = preg_replace( '/^(?:Event Code|Nation|Submitted By|Host\s*\/\s*Venue|Dates)\s*:[^\n]*\n?/im', '', $txt );
		return trim( (string) $txt );
	}




	/**
	 * Purges duplicate rows in wp_eemts_story_media (matching story_id + drive_file_id,
	 * local_url, or identical mime_type + file_size) while preserving the earliest cover row.
	 */
	public static function deduplicate_story_media( int $story_id = 0 ): int {
		global $wpdb;
		$m_table = $wpdb->prefix . 'eemts_story_media';
		if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $m_table ) ) !== $m_table ) {
			return 0;
		}
		$sql  = "SELECT id, story_id, file_name, local_path, local_url, mime_type, file_size, drive_file_id, is_cover FROM {$m_table}";
		$rows = $story_id > 0
			? $wpdb->get_results( $wpdb->prepare( $sql . ' WHERE story_id = %d ORDER BY is_cover DESC, id ASC', $story_id ) )
			: $wpdb->get_results( $sql . ' ORDER BY story_id ASC, is_cover DESC, id ASC LIMIT 5000' );

		$seen_keys = [];
		$removed   = 0;
		foreach ( (array) $rows as $r ) {
			$sid  = (int) $r->story_id;
			$fid  = trim( (string) ( $r->drive_file_id ?? '' ) );
			$url  = trim( (string) ( $r->local_url ?? '' ) );
			$mime = strtolower( trim( (string) ( $r->mime_type ?? '' ) ) );
			$sz   = (int) ( $r->file_size ?? 0 );

			$keys = [];
			if ( '' !== $fid ) {
				$keys[] = $sid . '|fid|' . $fid;
			}
			if ( '' !== $url ) {
				$keys[] = $sid . '|url|' . $url;
			}
			if ( '' !== $mime && $sz > 0 ) {
				$keys[] = $sid . '|sig|' . $mime . '|' . $sz;
			}

			$is_dup = false;
			foreach ( $keys as $k ) {
				if ( isset( $seen_keys[ $k ] ) ) {
					$is_dup = true;
					break;
				}
			}
			if ( $is_dup ) {
				$wpdb->delete( $m_table, [ 'id' => (int) $r->id ], [ '%d' ] );
				$lp = trim( (string) ( $r->local_path ?? '' ) );
				if ( '' !== $lp && file_exists( $lp ) ) {
					$still_used = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$m_table} WHERE local_path = %s", $lp ) );
					if ( 0 === $still_used ) {
						@unlink( $lp );
					}
				}
				$removed++;
			} else {
				foreach ( $keys as $k ) {
					$seen_keys[ $k ] = true;
				}
			}
		}
		return $removed;
	}

	public static function optimize_local_image_file( string $abs_path, int $max_dim = LocalMediaStore::IMAGE_MAX_DIM, int $quality = 80 ): bool {
		if ( '' === $abs_path || ! file_exists( $abs_path ) || ! is_writable( $abs_path ) ) {
			return false;
		}
		if ( ! function_exists( 'wp_get_image_editor' ) ) {
			require_once ABSPATH . 'wp-admin/includes/image.php';
		}
		$editor = wp_get_image_editor( $abs_path );
		if ( is_wp_error( $editor ) ) {
			return false;
		}
		$sz = $editor->get_size();
		if ( is_array( $sz ) && ( (int) ( $sz['width'] ?? 0 ) > $max_dim || (int) ( $sz['height'] ?? 0 ) > $max_dim ) ) {
			$editor->resize( $max_dim, $max_dim, false );
		}
		$editor->set_quality( $quality );
		$saved = $editor->save( $abs_path );
		return ! is_wp_error( $saved );
	}

	/**
	 * 6.11 upgrade: measures stored story photos that have no recorded size (header read only, no
	 * re-save). Unreadable files are stored as 1×1 so they are not measured again.
	 */
	public static function backfill_media_dimensions( int $limit = 2000 ): int {
		global $wpdb;
		$m_table = $wpdb->prefix . 'eemts_story_media';
		$rows    = $wpdb->get_results(
			$wpdb->prepare( "SELECT id, local_path, mime_type FROM {$wpdb->prefix}eemts_story_media WHERE width = 0 AND mime_type LIKE %s ORDER BY id DESC LIMIT %d", 'image/%', $limit )
		) ?: [];
		foreach ( $rows as $r ) {
			[ $w, $h ] = LocalMediaStore::image_dimensions( (string) ( $r->local_path ?? '' ), (string) $r->mime_type );
			$wpdb->update( $m_table, [ 'width' => $w > 0 ? $w : 1, 'height' => $h > 0 ? $h : 1 ], [ 'id' => (int) $r->id ] );
		}
		return count( $rows );
	}

	/**
	 * Shrinks story photos larger than LocalMediaStore::IMAGE_MAX_DIM and records every photo's size.
	 * 6.11: a photo already within the limit is measured, never re-saved, so repeated runs do not
	 * re-compress the same files. A photo that cannot be read is stored as 1×1 so it is not picked again.
	 */
	public static function optimize_oversized_media_batch( int $limit = 15 ): int {
		global $wpdb;
		$m_table = $wpdb->prefix . 'eemts_story_media';
		$max     = LocalMediaStore::IMAGE_MAX_DIM;
		$rows    = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT id, local_path, mime_type FROM {$m_table} WHERE mime_type IN ('image/jpeg', 'image/png', 'image/webp') AND (width = 0 OR width > %d OR height > %d) ORDER BY id DESC LIMIT %d",
				$max,
				$max,
				$limit
			)
		) ?: [];
		$count = 0;
		foreach ( $rows as $r ) {
			$p = (string) ( $r->local_path ?? '' );
			[ $w, $h ] = LocalMediaStore::image_dimensions( $p, (string) $r->mime_type );
			$upd       = [];
			if ( ( $w > $max || $h > $max ) && self::optimize_local_image_file( $p, $max, 80 ) ) {
				clearstatcache( true, $p );
				$upd['file_size'] = (int) filesize( $p );
				[ $w, $h ]         = LocalMediaStore::image_dimensions( $p, (string) $r->mime_type );
				$count++;
			}
			$upd['width']  = $w > 0 ? $w : 1;
			$upd['height'] = $h > 0 ? $h : 1;
			$wpdb->update( $m_table, $upd, [ 'id' => (int) $r->id ] );
		}
		return $count;
	}

	private static function extract_text_from_pdf_binary( string $binary ): string {
		$chunks = [];
		if ( preg_match_all( '/stream\r?\n(.*?)\r?\nendstream/s', $binary, $sm ) ) {
			foreach ( $sm[1] as $raw_stream ) {
				$decoded = @gzuncompress( $raw_stream );
				if ( false === $decoded ) {
					$decoded = @gzinflate( $raw_stream );
				}
				$src = false !== $decoded ? $decoded : $raw_stream;
				if ( preg_match_all( '/\(([^()\\\\]{2,})\)\s*Tj/s', $src, $tm ) ) {
					$chunks[] = implode( ' ', $tm[1] );
				}
			}
		}
		$joined = trim( preg_replace( '/\s+/', ' ', implode( "\n", $chunks ) ) );
		return mb_strlen( $joined, 'UTF-8' ) >= 20 ? $joined : '';
	}

	private static function apply_extracted_drive_text( object $story, string $fname, string $txt_body ): bool {
		global $wpdb;
		$stories_table = $wpdb->prefix . 'eemts_stories';
		$clean_body    = self::clean_extracted_story_text( $txt_body );
		if ( '' === $clean_body ) {
			return false;
		}
		$cur_cap        = trim( (string) ( $story->caption_text ?? '' ) );
		$clean_cur      = self::clean_extracted_story_text( $cur_cap );
		$is_stub_or_hdr = '' === $clean_cur
			|| strpos( $cur_cap, 'Imported field testimony from Google Drive archive' ) === 0
			|| strpos( $cur_cap, 'Imported field story from Google Drive archive' ) === 0
			|| false !== strpos( $cur_cap, 'STORY CONTEXT' )
			|| ( mb_strlen( $clean_cur, 'UTF-8' ) < 60 && mb_strlen( $clean_body, 'UTF-8' ) > mb_strlen( $clean_cur, 'UTF-8' ) + 40 );
		if ( ! $is_stub_or_hdr ) {
			return false;
		}
		$doc_title = pathinfo( $fname, PATHINFO_FILENAME );
		$quote_str = '';
		if ( preg_match( '/["“]([^"”\r\n]{20,240})["”]/u', $clean_body, $qm ) ) {
			$quote_str = trim( (string) $qm[1] );
		}
		$final_cap           = sanitize_textarea_field( mb_substr( $clean_body, 0, 5000, 'UTF-8' ) );
		$story->caption_text = $final_cap;
		$upd                 = [
			'caption_text' => $final_cap,
		];
		if ( '' !== $doc_title && strpos( $doc_title, 'drive_' ) !== 0 ) {
			$upd['story_title'] = sanitize_text_field( mb_substr( str_replace( [ '_', '-' ], ' ', $doc_title ), 0, 255, 'UTF-8' ) );
		}
		if ( '' !== $quote_str && '' === trim( (string) ( $story->direct_quote ?? '' ) ) ) {
			$upd['direct_quote']  = sanitize_textarea_field( $quote_str );
			$story->direct_quote  = $upd['direct_quote'];
		}
		$extracted_author = self::extract_submitted_by_from_text( $txt_body );
		if ( '' !== $extracted_author ) {
			$beats = json_decode( (string) ( $story->structured_beats_json ?? '' ), true );
			if ( ! is_array( $beats ) ) {
				$beats = [];
			}
			$beats['submittedBy']         = $extracted_author;
			$upd['structured_beats_json'] = wp_json_encode( $beats );
			$story->structured_beats_json = $upd['structured_beats_json'];
		}
		$wpdb->update( $stories_table, $upd, [ 'id' => (int) $story->id ] );
		return true;
	}


	/**
	 * Returns live statistics and connection status for the WP Admin Cloud Backup dashboard.
	 *
	 * @return array{enabled:bool, connected:bool, masterFolderId:string, serviceEmail:string, linkedStories:int, syncedMedia:int, pendingMedia:int}
	 */
	public static function get_backup_status_summary(): array {
		global $wpdb;
		$s_table = $wpdb->prefix . 'eemts_stories';
		$m_table = $wpdb->prefix . 'eemts_story_media';
		$has_s   = $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $s_table ) ) === $s_table;
		$has_m   = $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $m_table ) ) === $m_table;

		$linked_stories = $has_s ? (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$s_table} WHERE COALESCE(drive_folder_id, '') <> '' OR COALESCE(drive_folder_url, '') <> ''" ) : 0;
		$synced_media   = $has_m ? (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$m_table} WHERE COALESCE(drive_file_id, '') <> '' OR backup_status IN ('synced', 'backed_up')" ) : 0;
		$pending_media  = $has_m ? (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$m_table} WHERE COALESCE(drive_file_id, '') = '' AND backup_status NOT IN ('synced', 'backed_up')" ) : 0;
		$sa_email       = self::get_service_account_email();
		$master_id      = trim( (string) get_option( self::OPTION_MASTER_FOLDER_ID, '1igSqGi21BwzSQh5jT2Y5C-CKYQ_1477u' ) );

		return [
			'enabled'        => (bool) get_option( self::OPTION_ENABLED ),
			'connected'      => '' !== $sa_email && '' !== $master_id,
			'masterFolderId' => $master_id,
			'serviceEmail'   => $sa_email,
			'linkedStories'  => $linked_stories,
			'syncedMedia'    => $synced_media,
			'pendingMedia'   => $pending_media,
		];
	}

	/**
	 * Connects Cloud Backup directly to the active Google Drive archive where story photos were
	 * retrieved, auto-detecting the parent Master Folder if unset and matching unlinked stories
	 * by record_code so folders and locations are never duplicated.
	 *
	 * @return array{connectedFolderId:string, linkedExisting:int, deduplicated:int, error?:string}
	 */
	public static function discover_and_connect_existing_drive(): array {
		global $wpdb;
		$s_table   = $wpdb->prefix . 'eemts_stories';
		$master_id = trim( (string) get_option( self::OPTION_MASTER_FOLDER_ID, '1igSqGi21BwzSQh5jT2Y5C-CKYQ_1477u' ) );
		$token     = self::get_access_token();
		$has_tok   = is_string( $token ) && '' !== $token;

		// 1. Normalize any story rows that have `drive_folder_url` without `drive_folder_id`
		$url_only_rows = $wpdb->get_results( "SELECT id, drive_folder_url FROM {$s_table} WHERE COALESCE(drive_folder_id, '') = '' AND COALESCE(drive_folder_url, '') <> ''" ) ?: [];
		foreach ( $url_only_rows as $ur ) {
			if ( preg_match( '#/folders/([a-zA-Z0-9_-]+)|/file/d/([a-zA-Z0-9_-]+)|[?&]id=([a-zA-Z0-9_-]+)#', (string) $ur->drive_folder_url, $m ) ) {
				$extracted = (string) ( $m[1] ?: ( $m[2] ?: ( $m[3] ?? '' ) ) );
				if ( '' !== $extracted ) {
					$wpdb->update( $s_table, [ 'drive_folder_id' => $extracted ], [ 'id' => (int) $ur->id ] );
				}
			}
		}

		// 2. If master_id is empty, inspect an existing linked Drive folder's parent via Drive API v3
		if ( '' === $master_id && $has_tok ) {
			$sample_fid = (string) $wpdb->get_var( "SELECT drive_folder_id FROM {$s_table} WHERE COALESCE(drive_folder_id, '') <> '' ORDER BY id DESC LIMIT 1" );
			if ( '' !== $sample_fid ) {
				$meta_res = wp_remote_get(
					'https://www.googleapis.com/drive/v3/files/' . rawurlencode( $sample_fid ) . '?supportsAllDrives=true&fields=id,name,parents',
					[ 'headers' => [ 'Authorization' => 'Bearer ' . $token ], 'timeout' => 15 ]
				);
				if ( ! is_wp_error( $meta_res ) && 200 === (int) wp_remote_retrieve_response_code( $meta_res ) ) {
					$mbody = json_decode( wp_remote_retrieve_body( $meta_res ), true );
					if ( ! empty( $mbody['parents'][0] ) ) {
						$master_id = sanitize_text_field( (string) $mbody['parents'][0] );
						update_option( self::OPTION_MASTER_FOLDER_ID, $master_id );
					}
				}
			}
		}

		// 3. Map existing Drive folders in Master Folder by record_code so unlinked stories reuse them (zero duplicate folders!)
		$linked_existing = 0;
		if ( '' !== $master_id ) {
			$children = self::list_drive_folder_children( $master_id, $has_tok ? $token : '', $has_tok );
			$code_map = [];
			foreach ( $children as $ch ) {
				if ( 'application/vnd.google-apps.folder' !== ( $ch['mimeType'] ?? '' ) ) {
					continue;
				}
				$cname = (string) ( $ch['name'] ?? '' );
				if ( preg_match( '/\b([A-Z]{2,5}-[A-Z]{2,4}-\d+)\b/i', $cname, $cm ) ) {
					$code_map[ strtoupper( $cm[1] ) ] = (string) $ch['id'];
				}
			}
			if ( ! empty( $code_map ) ) {
				$unlinked = $wpdb->get_results( "SELECT id, record_code FROM {$s_table} WHERE COALESCE(drive_folder_id, '') = ''" ) ?: [];
				foreach ( $unlinked as $ul ) {
					$rc = strtoupper( trim( (string) $ul->record_code ) );
					if ( isset( $code_map[ $rc ] ) ) {
						$fid = $code_map[ $rc ];
						$wpdb->update(
							$s_table,
							[
								'drive_folder_id'  => $fid,
								'drive_folder_url' => 'https://drive.google.com/drive/folders/' . rawurlencode( $fid ),
								'backup_status'    => 'synced',
							],
							[ 'id' => (int) $ul->id ]
						);
						$linked_existing++;
					}
				}
			}
		}

		// 4. Share drive_folder_id across sibling stories with the same record_code so locations never duplicate
		$siblings = $wpdb->get_results( "SELECT record_code, MAX(drive_folder_id) AS fid, MAX(drive_folder_url) AS furl FROM {$s_table} WHERE COALESCE(drive_folder_id, '') <> '' GROUP BY record_code" ) ?: [];
		foreach ( $siblings as $sib ) {
			$wpdb->query(
				$wpdb->prepare(
					"UPDATE {$s_table} SET drive_folder_id = %s, drive_folder_url = %s WHERE record_code = %s AND COALESCE(drive_folder_id, '') = ''",
					(string) $sib->fid,
					(string) $sib->furl,
					(string) $sib->record_code
				)
			);
		}

		$dedup = self::deduplicate_story_media();
		update_option( self::OPTION_ENABLED, 1 );
		if ( ( $linked_existing > 0 || $dedup > 0 ) && class_exists( '\EEMTS\Api\RestRoutes' ) ) {
			\EEMTS\Api\RestRoutes::bump_data_version();
		}

		return [
			'connectedFolderId' => $master_id,
			'linkedExisting'    => $linked_existing,
			'deduplicated'      => $dedup,
		];
	}

	/**
	 * Mirrors a story's local media & narrative to the connected Google Drive folder without
	 * duplicating folders, locations, or already-uploaded files.
	 */
	/**
	 * Resolves the hierarchical folder path for a story inside the Universal Master Drive Folder:
	 *   Master Folder -> Continent -> Region (where applicable) -> Nation -> Training Program -> `{EVENT_CODE} - {YYYY-MM-DD}`
	 *
	 * @return array{continent:string, region:string, nation:string, program:string, eventFolder:string, eventDate:string, venue:string}
	 */
	public static function resolve_story_drive_hierarchy( object $story ): array {
		global $wpdb;
		$parent_table = $wpdb->prefix . ( 'workshop' === $story->record_type ? 'eemts_workshops' : 'eemts_implementations' );
		$host_col     = 'workshop' === $story->record_type ? 'host' : 'church';
		$p_info       = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT p.{$host_col} AS venue, p.start_date AS ev_date, p.program_id,
				        n.name AS nation_name, r.name AS region_name, c.name AS continent_name,
				        pr.name AS program_name
				 FROM {$parent_table} p
				 LEFT JOIN {$wpdb->prefix}eemts_nations n ON p.nation_id = n.id
				 LEFT JOIN {$wpdb->prefix}eemts_regions r ON n.region_id = r.id
				 LEFT JOIN {$wpdb->prefix}eemts_continents c ON n.continent_id = c.id
				 LEFT JOIN {$wpdb->prefix}eemts_programs pr ON p.program_id = pr.id
				 WHERE p.code = %s LIMIT 1",
				(string) $story->record_code
			)
		);

		$nation_name = sanitize_text_field( (string) ( $p_info->nation_name ?? '' ) );
		$region_name = sanitize_text_field( (string) ( $p_info->region_name ?? '' ) );
		$cont_name   = sanitize_text_field( (string) ( $p_info->continent_name ?? '' ) );

		if ( '' !== $nation_name && '' === $cont_name && class_exists( '\EEMTS\Geography\WorldNations' ) ) {
			$wn = \EEMTS\Geography\WorldNations::find_by_name( $nation_name );
			if ( is_array( $wn ) ) {
				$cont_name = sanitize_text_field( (string) ( $wn['continent'] ?? '' ) );
				if ( '' === $region_name ) {
					$region_name = sanitize_text_field( (string) ( $wn['region'] ?? '' ) );
				}
			}
		}

		$cont_folder   = '' !== $cont_name ? $cont_name : 'Global';
		$nation_folder = '' !== $nation_name ? $nation_name : 'General';
		$prog_name     = sanitize_text_field( (string) ( $p_info->program_name ?? '' ) );
		if ( '' === $prog_name && ! empty( $story->program_id ) ) {
			$prog_name = sanitize_text_field( (string) $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_programs WHERE id = %d", (int) $story->program_id ) ) );
		}
		$prog_folder = '' !== $prog_name ? $prog_name : 'EE Training';

		$ev_date = substr( trim( (string) ( $p_info->ev_date ?? '' ) ), 0, 10 );
		if ( '' === $ev_date ) {
			$ev_date = substr( trim( (string) ( $story->created_at ?? gmdate( 'Y-m-d' ) ) ), 0, 10 );
		}
		$clean_code   = sanitize_text_field( (string) $story->record_code );
		$event_folder = trim( $clean_code . ( '' !== $ev_date ? ' - ' . $ev_date : '' ) );

		$applicable_region = '';
		if ( '' !== $region_name && strcasecmp( $region_name, $cont_folder ) !== 0 && strcasecmp( $region_name, $nation_folder ) !== 0 ) {
			$applicable_region = $region_name;
		}

		return [
			'continent'   => $cont_folder,
			'region'      => $applicable_region,
			'nation'      => $nation_folder,
			'program'     => $prog_folder,
			'eventFolder' => $event_folder,
			'eventDate'   => $ev_date,
			'venue'       => sanitize_text_field( (string) ( $p_info->venue ?? '' ) ),
		];
	}

	/**
	 * Mirrors a story's media & narrative into the Universal Google Drive folder hierarchy:
	 *   Master Folder -> Continent -> Region (where applicable) -> Nation -> Training Program -> `{EVENT_CODE} - {YYYY-MM-DD}`
	 */
	public static function process_story_backup( int $story_id ): void {
		global $wpdb;
		if ( $story_id <= 0 || ! get_option( self::OPTION_ENABLED ) ) {
			return;
		}
		$s_table = $wpdb->prefix . 'eemts_stories';
		$m_table = $wpdb->prefix . 'eemts_story_media';
		$story   = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$s_table} WHERE id = %d", $story_id ) );
		if ( ! $story ) {
			return;
		}

		$token = self::get_access_token();
		if ( is_wp_error( $token ) || '' === $token ) {
			return;
		}

		$master_id        = trim( (string) get_option( self::OPTION_MASTER_FOLDER_ID, '1igSqGi21BwzSQh5jT2Y5C-CKYQ_1477u' ) );
		$target_folder_id = trim( (string) ( $story->drive_folder_id ?? '' ) );
		$hier             = self::resolve_story_drive_hierarchy( $story );

		// 1. Reuse existing folder from URL or sibling story with same record_code (never duplicate!)
		if ( '' === $target_folder_id && ! empty( $story->drive_folder_url ) ) {
			if ( preg_match( '#/folders/([a-zA-Z0-9_-]+)|[?&]id=([a-zA-Z0-9_-]+)#', (string) $story->drive_folder_url, $m ) ) {
				$target_folder_id = (string) ( $m[1] ?: ( $m[2] ?? '' ) );
			}
		}
		if ( '' === $target_folder_id ) {
			$sibling_fid = (string) $wpdb->get_var(
				$wpdb->prepare( "SELECT drive_folder_id FROM {$s_table} WHERE record_code = %s AND COALESCE(drive_folder_id, '') <> '' LIMIT 1", (string) $story->record_code )
			);
			if ( '' !== $sibling_fid ) {
				$target_folder_id = $sibling_fid;
			}
		}

		// 2. Otherwise walk/create Master -> Continent -> [Region] -> Nation -> Training Program -> `{EVENT_CODE} - {YYYY-MM-DD}`
		if ( '' === $target_folder_id && '' !== $master_id ) {
			$path_segments = [ $hier['continent'] ];
			if ( '' !== $hier['region'] ) {
				$path_segments[] = $hier['region'];
			}
			$path_segments[] = $hier['nation'];
			$path_segments[] = $hier['program'];
			$path_segments[] = $hier['eventFolder'];

			$cursor_parent = $master_id;
			foreach ( $path_segments as $seg_name ) {
				$next_id = self::get_or_create_drive_folder( $token, $seg_name, $cursor_parent );
				if ( is_wp_error( $next_id ) || '' === $next_id ) {
					$cursor_parent = '';
					break;
				}
				$cursor_parent = (string) $next_id;
			}
			if ( '' !== $cursor_parent && $cursor_parent !== $master_id ) {
				$target_folder_id = $cursor_parent;
			}
		}

		if ( '' === $target_folder_id ) {
			return;
		}

		$wpdb->update(
			$s_table,
			[
				'drive_folder_id'  => $target_folder_id,
				'drive_folder_url' => 'https://drive.google.com/drive/folders/' . rawurlencode( $target_folder_id ),
			],
			[ 'id' => $story_id ]
		);

		// 3. List existing files in target Drive folder to avoid duplicate uploads
		$remote_children = self::list_drive_folder_children( $target_folder_id, $token, true );
		$remote_by_name  = [];
		foreach ( $remote_children as $rc ) {
			$rname = strtolower( trim( (string) ( $rc['name'] ?? '' ) ) );
			if ( '' !== $rname && ! empty( $rc['id'] ) ) {
				$remote_by_name[ $rname ] = (string) $rc['id'];
			}
		}

		// 4. Upload story narrative brief (.txt) if not already present in Drive folder
		$story_num     = max( 1, (int) ( $story->story_number ?? 1 ) );
		$brief_name    = sanitize_file_name( $story->record_code . '-Story-' . str_pad( (string) $story_num, 2, '0', STR_PAD_LEFT ) . '.txt' );
		$brief_name_l  = strtolower( $brief_name );
		$clean_caption = self::clean_extracted_story_text( (string) ( $story->caption_text ?? '' ) );
		if ( '' !== $clean_caption && ! isset( $remote_by_name[ $brief_name_l ] ) ) {
			$beats      = json_decode( (string) ( $story->structured_beats_json ?? '' ), true ) ?: [];
			$author_str = trim( (string) ( $beats['submittedBy'] ?? $story->created_by_email ?? '' ) );
			$brief_body = "EVANGELISM EXPLOSION INTERNATIONAL — FIELD STORY RECORD\n"
				. "=======================================================\n"
				. 'Event Code: ' . $story->record_code . "\n"
				. 'Event Date: ' . $hier['eventDate'] . "\n"
				. 'Continent: ' . $hier['continent'] . "\n"
				. ( '' !== $hier['region'] ? 'Region: ' . $hier['region'] . "\n" : '' )
				. 'Nation: ' . $hier['nation'] . "\n"
				. 'Training Program: ' . $hier['program'] . "\n"
				. ( '' !== $hier['venue'] ? 'Host / Church: ' . $hier['venue'] . "\n" : '' )
				. ( '' !== $story->story_title ? 'Headline: ' . $story->story_title . "\n" : '' )
				. ( '' !== $author_str ? 'Submitted By: ' . $author_str . "\n" : '' )
				. "\nSTORY:\n------\n" . $clean_caption . "\n";
			$b_id = self::upload_file_to_drive( $token, $brief_name, 'text/plain; charset=UTF-8', $brief_body, $target_folder_id );
			if ( ! is_wp_error( $b_id ) && '' !== $b_id ) {
				$remote_by_name[ $brief_name_l ] = $b_id;
			}
		}

		// 5. Upload only local media rows that are not yet in Drive
		$media_rows = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$m_table} WHERE story_id = %d ORDER BY id ASC", $story_id ) ) ?: [];
		foreach ( $media_rows as $mr ) {
			if ( ! empty( $mr->drive_file_id ) ) {
				continue;
			}
			$fname_l = strtolower( trim( (string) ( $mr->file_name ?? '' ) ) );
			if ( '' !== $fname_l && isset( $remote_by_name[ $fname_l ] ) ) {
				$wpdb->update(
					$m_table,
					[
						'drive_file_id' => $remote_by_name[ $fname_l ],
						'backup_status' => 'synced',
					],
					[ 'id' => (int) $mr->id ]
				);
				continue;
			}
			$lpath = trim( (string) ( $mr->local_path ?? '' ) );
			if ( '' === $lpath || ! file_exists( $lpath ) || ! is_readable( $lpath ) ) {
				continue;
			}
			$bin = (string) file_get_contents( $lpath );
			if ( '' === $bin ) {
				continue;
			}
			$up_id = self::upload_file_to_drive(
				$token,
				(string) ( $mr->file_name ?: basename( $lpath ) ),
				(string) ( $mr->mime_type ?: 'application/octet-stream' ),
				$bin,
				$target_folder_id
			);
			if ( ! is_wp_error( $up_id ) && '' !== $up_id ) {
				$wpdb->update(
					$m_table,
					[
						'drive_file_id' => $up_id,
						'backup_status' => 'synced',
					],
					[ 'id' => (int) $mr->id ]
				);
				$remote_by_name[ $fname_l ] = $up_id;
			}
		}

		$wpdb->update(
			$s_table,
			[
				'backup_status' => 'synced',
				'backup_error'  => '',
			],
			[ 'id' => $story_id ]
		);
		if ( class_exists( '\EEMTS\Api\RestRoutes' ) ) {
			\EEMTS\Api\RestRoutes::bump_data_version();
		}
	}

	public static function sync_pending_backups_batch( int $limit = 15 ): int {
		global $wpdb;
		$s_table = $wpdb->prefix . 'eemts_stories';
		$m_table = $wpdb->prefix . 'eemts_story_media';
		$ids     = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT DISTINCT s.id FROM {$s_table} s
				 LEFT JOIN {$m_table} m ON m.story_id = s.id
				 WHERE s.backup_status <> 'synced' OR (m.id IS NOT NULL AND COALESCE(m.drive_file_id, '') = '')
				 ORDER BY s.id DESC LIMIT %d",
				$limit
			)
		) ?: [];
		$count = 0;
		foreach ( $ids as $sid ) {
			self::process_story_backup( (int) $sid );
			$count++;
		}
		return $count;
	}

	public static function process_file_trash( string $drive_file_id ): void {
		$token = self::get_access_token();
		if ( is_wp_error( $token ) || $drive_file_id === '' ) {
			return;
		}
		wp_remote_request(
			'https://www.googleapis.com/drive/v3/files/' . rawurlencode( $drive_file_id ),
			[
				'method'  => 'PATCH',
				'headers' => [
					'Authorization' => 'Bearer ' . $token,
					'Content-Type'  => 'application/json',
				],
				'body'    => wp_json_encode( [ 'trashed' => true ] ),
				'timeout' => 20,
			]
		);
	}

	public static function get_access_token() {
		$cached = get_transient( 'eemts_gdrive_access_token' );
		if ( is_string( $cached ) && $cached !== '' ) {
			return $cached;
		}

		$raw_json = Crypto::get_secret_option( self::OPTION_SERVICE_JSON, 'EEMTS_DRIVE_SERVICE_JSON' );
		$creds    = json_decode( $raw_json, true );
		if ( ! is_array( $creds ) || empty( $creds['client_email'] ) || empty( $creds['private_key'] ) ) {
			return new \WP_Error( 'eemts_drive_config', 'Google Drive Service Account JSON is missing or invalid.' );
		}

		$now     = time();
		$header  = rtrim( strtr( base64_encode( (string) wp_json_encode( [ 'alg' => 'RS256', 'typ' => 'JWT' ] ) ), '+/', '-_' ), '=' );
		$payload = rtrim( strtr( base64_encode( (string) wp_json_encode( [
			'iss'   => $creds['client_email'],
			'scope' => 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive',
			'aud'   => 'https://oauth2.googleapis.com/token',
			'exp'   => $now + 3600,
			'iat'   => $now,
		] ) ), '+/', '-_' ), '=' );

		$signature = '';
		if ( ! function_exists( 'openssl_sign' ) || ! openssl_sign( $header . '.' . $payload, $signature, $creds['private_key'], OPENSSL_ALGO_SHA256 ) ) {
			return new \WP_Error( 'eemts_drive_jwt', 'Failed to sign Google Service Account JWT.' );
		}

		$jwt  = $header . '.' . $payload . '.' . rtrim( strtr( base64_encode( $signature ), '+/', '-_' ), '=' );
		$resp = wp_remote_post( 'https://oauth2.googleapis.com/token', [
			'body'    => [
				'grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer',
				'assertion'  => $jwt,
			],
			'timeout' => 20,
		] );

		if ( is_wp_error( $resp ) ) {
			return $resp;
		}
		$body = json_decode( wp_remote_retrieve_body( $resp ), true );
		if ( empty( $body['access_token'] ) ) {
			return new \WP_Error( 'eemts_drive_oauth', 'Google OAuth token exchange failed.' );
		}

		set_transient( 'eemts_gdrive_access_token', (string) $body['access_token'], 3300 );
		return (string) $body['access_token'];
	}

	private static function get_or_create_drive_folder( string $token, string $name, string $parent_id ) {
		$q   = sprintf( "name = '%s' and '%s' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false", addslashes( $name ), addslashes( $parent_id ) );
		$url = 'https://www.googleapis.com/drive/v3/files?q=' . rawurlencode( $q ) . '&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name)';

		$search = wp_remote_get( $url, [
			'headers' => [ 'Authorization' => 'Bearer ' . $token ],
			'timeout' => 20,
		] );
		if ( ! is_wp_error( $search ) ) {
			$data = json_decode( wp_remote_retrieve_body( $search ), true );
			if ( ! empty( $data['files'][0]['id'] ) ) {
				return (string) $data['files'][0]['id'];
			}
		}

		$create = wp_remote_post( 'https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id', [
			'headers' => [
				'Authorization' => 'Bearer ' . $token,
				'Content-Type'  => 'application/json',
			],
			'body'    => wp_json_encode( [
				'name'     => $name,
				'mimeType' => 'application/vnd.google-apps.folder',
				'parents'  => [ $parent_id ],
			] ),
			'timeout' => 20,
		] );
		if ( is_wp_error( $create ) ) {
			return $create;
		}
		$created = json_decode( wp_remote_retrieve_body( $create ), true );
		return ! empty( $created['id'] )
			? (string) $created['id']
			: new \WP_Error( 'eemts_drive_folder', 'Could not create Drive backup folder: ' . $name );
	}

	private static function upload_file_to_drive( string $token, string $filename, string $mime, string $binary, string $parent_id ) {
		$boundary = 'eemts_' . wp_generate_password( 16, false );
		$meta     = wp_json_encode( [ 'name' => $filename, 'parents' => [ $parent_id ] ] );

		$body  = "--{$boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{$meta}\r\n";
		$body .= "--{$boundary}\r\nContent-Type: {$mime}\r\n\r\n{$binary}\r\n--{$boundary}--";

		$resp = wp_remote_post( 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id', [
			'headers' => [
				'Authorization' => 'Bearer ' . $token,
				'Content-Type'  => 'multipart/related; boundary=' . $boundary,
			],
			'body'    => $body,
			'timeout' => 60,
		] );
		if ( is_wp_error( $resp ) ) {
			return $resp;
		}
		$parsed = json_decode( wp_remote_retrieve_body( $resp ), true );
		return ! empty( $parsed['id'] )
			? (string) $parsed['id']
			: new \WP_Error( 'eemts_drive_upload', 'Drive file upload failed for ' . $filename );
	}
}
