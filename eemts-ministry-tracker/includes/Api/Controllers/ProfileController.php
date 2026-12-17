<?php
namespace EEMTS\Api\Controllers;

use EEMTS\Api\RestRoutes;
use EEMTS\Auth\UserManager;
use EEMTS\Storage\LocalMediaStore;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Handles authenticated user profile retrieval, updates, and avatar uploads.
 */
class ProfileController {

	public static function handle_get_profile( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$profile = UserManager::get_profile( (string) $ctx['email'], $ctx );
		return new \WP_REST_Response( [ 'success' => true, 'profile' => $profile ], 200 );
	}

	public static function handle_save_profile( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$params = $request->get_json_params() ?: $request->get_params();

		if ( ! empty( $params['avatarBase64'] ) ) {
			$saved_av = LocalMediaStore::save_user_avatar(
				(string) $ctx['email'],
				(string) $params['avatarBase64'],
				(string) ( $params['avatarFilename'] ?? 'avatar.jpg' )
			);
			if ( isset( $saved_av['error'] ) ) {
				return new \WP_REST_Response( $saved_av, 400 );
			}
			$params['avatarUrl'] = $saved_av['url'];
		}

		$res = UserManager::save_profile( (string) $ctx['email'], $params, $ctx );
		if ( isset( $res['error'] ) ) {
			return new \WP_REST_Response( $res, 400 );
		}
		return new \WP_REST_Response( [ 'success' => true, 'profile' => $res ], 200 );
	}
}
