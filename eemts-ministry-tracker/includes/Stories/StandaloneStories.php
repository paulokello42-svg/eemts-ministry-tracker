<?php
namespace EEMTS\Stories;

use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\CustomFields\CustomFieldRegistry;
use EEMTS\Database\CodeGenerator;
use EEMTS\Database\RollupEngine;
use EEMTS\Notifications\PushNotificationService;
use EEMTS\Pwa\PwaHandler;
use EEMTS\Storage\LocalMediaStore;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Standalone field stories (record_type = 'standalone'), independent of workshops or implementations.
 * Supports draft/published workflow, optional program/zone/church linkage, custom fields, and
 * full media/Drive/comment parity.
 */
class StandaloneStories {

	public const MIN_WORDS = 60;

	public const ALLOWED_CATEGORIES = [
		'gospel_encounter',
		'church_transformation',
		'leader_testimony',
		'youth_impact',
		'community_outreach',
		'multiplication_ripple',
		'general',
	];

	public const ALLOWED_STATUSES = [ 'draft', 'published', 'archived' ];

	public static function can_author_story( array $ctx ): bool {
		if ( ! empty( $ctx['isAdmin'] ) || ! empty( $ctx['canEnterRecords'] ) || ! empty( $ctx['isNationalComms'] ) ) {
			return true;
		}
		if ( ! empty( $ctx['nationalCommsNations'] ) && is_array( $ctx['nationalCommsNations'] ) ) {
			return true;
		}
		return false;
	}

	/**
	 * POST /stories/standalone
	 */
	public static function handle_create( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		if ( ! self::can_author_story( $ctx ) ) {
			return new \WP_REST_Response( [ 'error' => 'View-Only Role: You do not have permission to submit stories.' ], 403 );
		}

		$nation_name = sanitize_text_field( (string) ( $request->get_param( 'nation' ) ?: ( $ctx['nation'] ?? '' ) ) );
		if ( '' === $nation_name ) {
			return new \WP_REST_Response( [ 'error' => 'Please select a Nation for this story.' ], 400 );
		}
		$nation_row = $wpdb->get_row(
			$wpdb->prepare( "SELECT id, name FROM {$wpdb->prefix}eemts_nations WHERE LOWER(name) = LOWER(%s) LIMIT 1", $nation_name )
		);
		if ( ! $nation_row ) {
			return new \WP_REST_Response( [ 'error' => 'Selected nation not found.' ], 400 );
		}
		$nation_id   = (int) $nation_row->id;
		$nation_name = (string) $nation_row->name;

		if ( ! RbacGuard::can_edit_nation( $ctx, $nation_name ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied for nation: ' . $nation_name ], 403 );
		}

		$zone_id = max( 0, (int) $request->get_param( 'zoneId' ) );
		if ( $zone_id > 0 ) {
			$zone_ok = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_zones WHERE id = %d AND nation_id = %d LIMIT 1", $zone_id, $nation_id ) );
			if ( $zone_ok <= 0 ) {
				$zone_id = 0;
			}
		}

		$church_id = max( 0, (int) $request->get_param( 'churchId' ) );
		if ( $church_id > 0 ) {
			$church_ok = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_churches WHERE id = %d AND nation_id = %d LIMIT 1", $church_id, $nation_id ) );
			if ( $church_ok <= 0 ) {
				$church_id = 0;
			}
		}

		if ( ! RbacGuard::can_access_subscope( $ctx, $zone_id, $church_id ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied: You can only share stories within your assigned Local Church.' ], 403 );
		}

		$program_id   = max( 0, (int) $request->get_param( 'programId' ) );
		$program_name = 'General Field Ministry';
		if ( $program_id > 0 ) {
			$prog_row = $wpdb->get_row( $wpdb->prepare( "SELECT id, name FROM {$wpdb->prefix}eemts_programs WHERE id = %d LIMIT 1", $program_id ) );
			if ( $prog_row ) {
				$program_name = (string) $prog_row->name;
			} else {
				$program_id = 0;
			}
		}

		$status = sanitize_key( (string) ( $request->get_param( 'status' ) ?: 'published' ) );
		if ( ! in_array( $status, [ 'draft', 'published' ], true ) ) {
			$status = 'published';
		}

		$category = sanitize_key( (string) ( $request->get_param( 'storyCategory' ) ?: 'general' ) );
		if ( ! in_array( $category, self::ALLOWED_CATEGORIES, true ) ) {
			$category = 'general';
		}

		$story_date = sanitize_text_field( (string) ( $request->get_param( 'storyDate' ) ?: '' ) );
		if ( '' !== $story_date && ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $story_date ) ) {
			return new \WP_REST_Response( [ 'error' => 'Story Date must use YYYY-MM-DD format.' ], 400 );
		}
		if ( '' === $story_date ) {
			$story_date = current_time( 'Y-m-d' );
		}

		$location_label = sanitize_text_field( (string) ( $request->get_param( 'location' ) ?: '' ) );
		$stories_param  = $request->get_param( 'stories' );
		$st             = is_array( $stories_param ) && isset( $stories_param[0] ) && is_array( $stories_param[0] )
			? $stories_param[0]
			: (array) $request->get_json_params();

		// When submitted via top-level JSON fields instead of stories[0], lift direct fields cleanly.
		foreach ( [ 'story_title', 'direct_quote', 'caption', 'story_type', 'subject_role', 'structured_beats', 'checklist', 'consent_status', 'consent_notes', 'multiplication_depth', 'files', 'safeguarding_confirmed' ] as $k ) {
			if ( ! isset( $st[ $k ] ) && null !== $request->get_param( $k ) ) {
				$st[ $k ] = $request->get_param( $k );
			}
		}

		$caption = trim( (string) ( $st['caption'] ?? '' ) );
		$files   = is_array( $st['files'] ?? null ) ? $st['files'] : [];

		if ( 'published' === $status ) {
			if ( str_word_count( $caption ) < self::MIN_WORDS ) {
				return new \WP_REST_Response( [ 'error' => 'Published stories must contain at least ' . self::MIN_WORDS . ' words in your own voice.' ], 400 );
			}
			$consent = strtolower( sanitize_key( (string) ( $st['consent_status'] ?? '' ) ) );
			$notes   = trim( (string) ( $st['consent_notes'] ?? '' ) );
			if ( ! in_array( $consent, [ 'yes', 'no', 'context' ], true ) || ( 'context' === $consent && '' === $notes ) ) {
				return new \WP_REST_Response( [ 'error' => 'Please select a Photo/Video & Name Permission option (Yes, No, or Conditional Context with details).' ], 400 );
			}
			if ( ! RestRoutes::has_uploaded_image( $files ) ) {
				return new \WP_REST_Response( [ 'error' => 'Please upload at least one photo before publishing this story.' ], 400 );
			}
		} elseif ( '' === $caption && '' === trim( (string) ( $st['story_title'] ?? '' ) ) && empty( $files ) ) {
			return new \WP_REST_Response( [ 'error' => 'Please enter a title, story text, or attach a photo before saving a draft.' ], 400 );
		}

		$raw_cf = is_array( $request->get_param( 'custom_fields' ) ) ? $request->get_param( 'custom_fields' ) : [];
		$cf_res = CustomFieldRegistry::validate_and_sanitize_values(
			'story',
			$raw_cf,
			[ 'programId' => $program_id, 'nation' => $nation_name ]
		);
		if ( ! empty( $cf_res['errors'] ) ) {
			return new \WP_REST_Response( [ 'error' => reset( $cf_res['errors'] ), 'customFieldErrors' => $cf_res['errors'] ], 400 );
		}

		$gen = CodeGenerator::next_code( 'story', $nation_id, 'ST' );
		if ( isset( $gen['error'] ) ) {
			return new \WP_REST_Response( $gen, 500 );
		}
		$code = (string) $gen['code'];

		$meta = RestRoutes::build_story_meta( $st, $nation_name, $program_name, $location_label, $location_label, $ctx );
		$meta['nation_id']        = $nation_id;
		$meta['zone_id']          = $zone_id;
		$meta['church_id']        = $church_id;
		$meta['story_date']       = $story_date;
		$meta['location_label']   = $location_label;
		$meta['story_category']   = $category;
		$meta['status']           = $status;
		$meta['custom_data_json'] = wp_json_encode( [ 'custom_fields' => $cf_res['values'] ] );

		$res = LocalMediaStore::save_story_bundle( 'standalone', $code, $program_id, $files, $meta );
		if ( isset( $res['error'] ) ) {
			return new \WP_REST_Response( $res, 400 );
		}

		RollupEngine::refresh_bucket(
			RollupEngine::month_key( $story_date ?: null ),
			$nation_id,
			$zone_id,
			$program_id
		);

		if ( 'published' === $status ) {
			$nd_raw = (string) $wpdb->get_var( $wpdb->prepare( "SELECT nd_email FROM {$wpdb->prefix}eemts_nations WHERE id = %d", $nation_id ) );
			if ( '' !== $nd_raw ) {
				foreach ( array_filter( array_map( 'trim', preg_split( '/[,;\s]+/', $nd_raw ) ?: [] ), 'is_email' ) as $nd_em ) {
					if ( strtolower( $nd_em ) === strtolower( (string) $ctx['email'] ) ) {
						continue;
					}
					try {
						PushNotificationService::notify_user(
							$nd_em,
							"New Story Shared ({$nation_name})",
							"{$ctx['name']} published field story {$code}.",
							PwaHandler::get_portal_url(),
							'eemts-story-' . strtolower( $code )
						);
					} catch ( \Throwable $push_err ) {}
				}
			}
		}

		RbacGuard::log_audit(
			$ctx['email'],
			$ctx['name'],
			$ctx['role'],
			'CREATE_STANDALONE_STORY',
			"Saved standalone field story {$code} ({$nation_name}, status={$status})."
		);

		return new \WP_REST_Response( [
			'success' => true,
			'code'    => $code,
			'storyId' => (int) ( $res['story_id'] ?? 0 ),
			'status'  => $status,
		], 201 );
	}

	/**
	 * POST/PATCH /stories/standalone/{code}
	 */
	public static function handle_update( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$code = sanitize_text_field( (string) $request->get_param( 'code' ) );
		$row  = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT s.*, n.name AS nation_name
				 FROM {$wpdb->prefix}eemts_stories s
				 LEFT JOIN {$wpdb->prefix}eemts_nations n ON s.nation_id = n.id
				 WHERE s.record_type = 'standalone' AND s.record_code = %s
				 LIMIT 1",
				$code
			),
			ARRAY_A
		);
		if ( ! is_array( $row ) ) {
			return new \WP_REST_Response( [ 'error' => 'Standalone story not found.' ], 404 );
		}

		$nation_name  = (string) ( $row['nation_name'] ?? '' );
		$is_author    = strtolower( trim( (string) ( $row['created_by_email'] ?? '' ) ) ) === strtolower( (string) $ctx['email'] );
		$nation_power = '' !== $nation_name && ( ! empty( $ctx['isAdmin'] ) || ! empty( $ctx['isContinentalCommsOrAdmin'] ) || in_array( $nation_name, $ctx['ndNations'] ?? [], true ) || in_array( $nation_name, $ctx['nationalCommsNations'] ?? [], true ) );
		if ( ! $is_author && ! $nation_power ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied to edit this field story.' ], 403 );
		}

		$status = sanitize_key( (string) ( $request->get_param( 'status' ) ?: ( $row['status'] ?? 'published' ) ) );
		if ( ! in_array( $status, self::ALLOWED_STATUSES, true ) ) {
			$status = (string) ( $row['status'] ?? 'published' );
		}
		$category = sanitize_key( (string) ( $request->get_param( 'storyCategory' ) ?: ( $row['story_category'] ?? 'general' ) ) );
		if ( ! in_array( $category, self::ALLOWED_CATEGORIES, true ) ) {
			$category = (string) ( $row['story_category'] ?? 'general' );
		}

		$program_id = null !== $request->get_param( 'programId' ) ? max( 0, (int) $request->get_param( 'programId' ) ) : (int) ( $row['program_id'] ?? 0 );
		$program_nm = 'General Field Ministry';
		if ( $program_id > 0 ) {
			$pname = (string) $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_programs WHERE id = %d LIMIT 1", $program_id ) );
			if ( '' !== $pname ) {
				$program_nm = $pname;
			}
		}

		$story_date = null !== $request->get_param( 'storyDate' )
			? sanitize_text_field( (string) $request->get_param( 'storyDate' ) )
			: (string) ( $row['story_date'] ?? '' );
		$location_label = null !== $request->get_param( 'location' )
			? sanitize_text_field( (string) $request->get_param( 'location' ) )
			: (string) ( $row['location_label'] ?? '' );

		$stories_param = $request->get_param( 'stories' );
		$st            = is_array( $stories_param ) && isset( $stories_param[0] ) && is_array( $stories_param[0] )
			? $stories_param[0]
			: (array) $request->get_json_params();
		foreach ( [ 'story_title', 'direct_quote', 'caption', 'story_type', 'subject_role', 'structured_beats', 'checklist', 'consent_status', 'consent_notes', 'multiplication_depth', 'files', 'safeguarding_confirmed' ] as $k ) {
			if ( ! isset( $st[ $k ] ) && null !== $request->get_param( $k ) ) {
				$st[ $k ] = $request->get_param( $k );
			}
		}
		if ( ! isset( $st['caption'] ) ) {
			$st['caption'] = (string) ( $row['caption_text'] ?? '' );
		}
		if ( ! isset( $st['story_title'] ) ) {
			$st['story_title'] = (string) ( $row['story_title'] ?? '' );
		}
		if ( ! isset( $st['consent_status'] ) ) {
			$st['consent_status'] = (string) ( $row['consent_status'] ?? 'yes' );
		}

		$files = is_array( $st['files'] ?? null ) ? $st['files'] : [];
		if ( 'published' === $status ) {
			if ( str_word_count( trim( (string) $st['caption'] ) ) < self::MIN_WORDS ) {
				return new \WP_REST_Response( [ 'error' => 'Published stories must contain at least ' . self::MIN_WORDS . ' words.' ], 400 );
			}
			if ( ! RestRoutes::has_uploaded_image( $files ) ) {
				$existing_image_cnt = (int) $wpdb->get_var(
					$wpdb->prepare(
						"SELECT COUNT(id) FROM {$wpdb->prefix}eemts_story_media WHERE story_id = %d AND LOWER(mime_type) NOT LIKE %s",
						(int) $row['id'],
						'video/%'
					)
				);
				if ( $existing_image_cnt <= 0 ) {
					return new \WP_REST_Response( [ 'error' => 'Please upload at least one photo before publishing this story.' ], 400 );
				}
			}
		}

		$existing_meta = json_decode( (string) ( $row['custom_data_json'] ?? '' ), true ) ?: [];
		if ( is_array( $request->get_param( 'custom_fields' ) ) ) {
			$cf_res = CustomFieldRegistry::validate_and_sanitize_values(
				'story',
				$request->get_param( 'custom_fields' ),
				[ 'programId' => $program_id, 'nation' => $nation_name ]
			);
			if ( ! empty( $cf_res['errors'] ) ) {
				return new \WP_REST_Response( [ 'error' => reset( $cf_res['errors'] ), 'customFieldErrors' => $cf_res['errors'] ], 400 );
			}
			$existing_meta['custom_fields'] = $cf_res['values'];
		}

		$nid = (int) ( $row['nation_id'] ?? 0 );
		$zone_id = null !== $request->get_param( 'zoneId' ) ? max( 0, (int) $request->get_param( 'zoneId' ) ) : (int) ( $row['zone_id'] ?? 0 );
		if ( $zone_id > 0 ) {
			$zone_ok = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_zones WHERE id = %d AND nation_id = %d LIMIT 1", $zone_id, $nid ) );
			if ( $zone_ok <= 0 ) {
				$zone_id = 0;
			}
		}
		$church_id = null !== $request->get_param( 'churchId' ) ? max( 0, (int) $request->get_param( 'churchId' ) ) : (int) ( $row['church_id'] ?? 0 );
		if ( $church_id > 0 ) {
			$church_ok = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_churches WHERE id = %d AND nation_id = %d LIMIT 1", $church_id, $nid ) );
			if ( $church_ok <= 0 ) {
				$church_id = 0;
			}
		}
		if ( ! RbacGuard::can_access_subscope( $ctx, $zone_id, $church_id ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied: You can only update stories within your assigned Local Church or Zone.' ], 403 );
		}

		$st['story_id'] = (int) $row['id'];
		$meta           = RestRoutes::build_story_meta( $st, $nation_name, $program_nm, $location_label, $location_label, $ctx );
		$meta['nation_id']        = $nid;
		$meta['zone_id']          = $zone_id;
		$meta['church_id']        = $church_id;
		$meta['story_date']       = $story_date ?: null;
		$meta['location_label']   = $location_label;
		$meta['story_category']   = $category;
		$meta['status']           = $status;
		$meta['program_id']       = $program_id;
		$meta['custom_data_json'] = wp_json_encode( $existing_meta );

		$res = LocalMediaStore::save_story_bundle( 'standalone', $code, $program_id, $files, $meta );
		if ( isset( $res['error'] ) ) {
			return new \WP_REST_Response( $res, 400 );
		}

		RollupEngine::refresh_bucket(
			RollupEngine::month_key( $meta['story_date'] ),
			(int) $meta['nation_id'],
			(int) $meta['zone_id'],
			$program_id
		);

		RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'UPDATE_STANDALONE_STORY', "Updated standalone story {$code} (status={$status})." );
		return new \WP_REST_Response( [
			'success' => true,
			'code'    => $code,
			'storyId' => (int) $row['id'],
			'status'  => $status,
		], 200 );
	}

	/**
	 * DELETE /stories/standalone/{code}
	 */
	public static function handle_delete( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$code = sanitize_text_field( (string) $request->get_param( 'code' ) );
		$row  = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT s.id, s.created_by_email, s.nation_id, s.zone_id, s.program_id, s.story_date, s.created_at, n.name AS nation_name
				 FROM {$wpdb->prefix}eemts_stories s
				 LEFT JOIN {$wpdb->prefix}eemts_nations n ON s.nation_id = n.id
				 WHERE s.record_type = 'standalone' AND s.record_code = %s LIMIT 1",
				$code
			),
			ARRAY_A
		);
		if ( ! is_array( $row ) ) {
			return new \WP_REST_Response( [ 'error' => 'Standalone story not found.' ], 404 );
		}

		$nation_name = (string) ( $row['nation_name'] ?? '' );
		$is_author   = strtolower( trim( (string) ( $row['created_by_email'] ?? '' ) ) ) === strtolower( (string) $ctx['email'] );
		$is_leader   = ! empty( $ctx['isAdmin'] ) || ( '' !== $nation_name && in_array( $nation_name, $ctx['ndNations'] ?? [], true ) );
		if ( ! $is_author && ! $is_leader ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied to delete this story.' ], 403 );
		}

		$sid = (int) $row['id'];
		StoryComments::delete_for_stories( [ $sid ] );
		$wpdb->delete( $wpdb->prefix . 'eemts_story_media', [ 'story_id' => $sid ], [ '%d' ] );
		$wpdb->delete( $wpdb->prefix . 'eemts_stories', [ 'id' => $sid ], [ '%d' ] );

		$del_date = (string) ( $row['story_date'] ?? '' ) ?: (string) ( $row['created_at'] ?? '' );
		RollupEngine::refresh_bucket(
			RollupEngine::month_key( $del_date ?: null ),
			(int) ( $row['nation_id'] ?? 0 ),
			(int) ( $row['zone_id'] ?? 0 ),
			(int) ( $row['program_id'] ?? 0 )
		);

		RbacGuard::log_audit( $ctx['email'], $ctx['name'], $ctx['role'], 'DELETE_STANDALONE_STORY', "Deleted standalone story {$code}." );
		return new \WP_REST_Response( [ 'success' => true, 'code' => $code ], 200 );
	}
}
