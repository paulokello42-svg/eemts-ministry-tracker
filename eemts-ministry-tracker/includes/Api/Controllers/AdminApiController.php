<?php
namespace EEMTS\Api\Controllers;

use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Auth\UserManager;
use EEMTS\CustomFields\CustomFieldRegistry;
use EEMTS\Jobs\BackgroundJobRunner;
use EEMTS\Mail\EmailTemplate;
use EEMTS\Mail\SmtpMailer;
use EEMTS\Pwa\PwaHandler;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Handles portal admin operations: user management, custom roles, Google SSO config,
 * audit logs, Google Sheet import, and custom field definitions.
 */
class AdminApiController {

	public static function handle_fetch_gsheet( \WP_REST_Request $request ): \WP_REST_Response {
		$params   = $request->get_json_params() ?: $request->get_params();
		$raw_url  = trim( (string) ( $params['sheetUrl'] ?? '' ) );
		$tab_name = sanitize_text_field( trim( (string) ( $params['tabName'] ?? '' ) ) );

		if ( '' === $raw_url ) {
			return new \WP_REST_Response( [ 'error' => 'Please enter a Google Sheets URL or Sheet ID.' ], 400 );
		}

		$sheet_id = $raw_url;
		if ( preg_match( '#/spreadsheets/d/([a-zA-Z0-9-_]+)#', $raw_url, $m ) ) {
			$sheet_id = $m[1];
		}
		$sheet_id = preg_replace( '/[^a-zA-Z0-9-_]/', '', $sheet_id );
		if ( '' === $sheet_id ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid Google Sheet ID.' ], 400 );
		}

		$export_url = 'https://docs.google.com/spreadsheets/d/' . rawurlencode( $sheet_id ) . '/gviz/tq?tqx=out:csv&headers=1';
		if ( '' !== $tab_name ) {
			$export_url .= '&sheet=' . rawurlencode( $tab_name );
		} elseif ( preg_match( '/[#&?]gid=(\d+)/', $raw_url, $gm ) ) {
			$export_url .= '&gid=' . rawurlencode( $gm[1] );
		}

		$headers = [];
		if ( class_exists( '\EEMTS\Storage\DriveBackupWorker' ) ) {
			$tok = \EEMTS\Storage\DriveBackupWorker::get_access_token();
			if ( is_string( $tok ) && '' !== $tok ) {
				$headers['Authorization'] = 'Bearer ' . $tok;
			}
		}

		$resp = wp_remote_get( $export_url, [ 'headers' => $headers, 'timeout' => 20 ] );
		if ( is_wp_error( $resp ) ) {
			return new \WP_REST_Response( [ 'error' => 'Google Sheets connection error: ' . $resp->get_error_message() ], 502 );
		}

		$code = (int) wp_remote_retrieve_response_code( $resp );
		$body = (string) wp_remote_retrieve_body( $resp );
		if ( $code < 200 || $code >= 300 || '' === trim( $body ) || stripos( ltrim( $body ), '<!DOCTYPE html' ) === 0 ) {
			return new \WP_REST_Response( [ 'error' => "Could not read Google Sheet (HTTP {$code}). Ensure the sheet is shared with 'Anyone with the link' or your Google Service Account email." ], 400 );
		}

		return new \WP_REST_Response( [ 'success' => true, 'csv' => $body ], 200 );
	}

	public static function handle_list_custom_fields( \WP_REST_Request $request ): \WP_REST_Response {
		$entity = sanitize_key( (string) ( $request->get_param( 'entity' ) ?? '' ) );
		return new \WP_REST_Response( [
			'success' => true,
			'fields'  => CustomFieldRegistry::list_fields( '' !== $entity ? $entity : null, false ),
		], 200 );
	}

	public static function handle_save_custom_field( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$input = $request->get_json_params();
		if ( ! is_array( $input ) || empty( $input ) ) {
			$input = $request->get_params();
		}
		$res = CustomFieldRegistry::save_field( is_array( $input ) ? $input : [], (string) ( $ctx['email'] ?? '' ) );
		if ( isset( $res['error'] ) ) {
			return new \WP_REST_Response( [ 'error' => $res['error'] ], (int) ( $res['status'] ?? 400 ) );
		}
		$f = $res['field'] ?? [];
		RbacGuard::log_audit(
			(string) $ctx['email'],
			(string) $ctx['name'],
			(string) $ctx['role'],
			'SAVE_CUSTOM_FIELD',
			'Saved custom field ' . (string) ( $f['fieldKey'] ?? '' ) . ' (' . (string) ( $f['entityType'] ?? '' ) . ').'
		);
		return new \WP_REST_Response( [
			'success' => true,
			'field'   => $f,
			'fields'  => CustomFieldRegistry::list_fields( null, false ),
		], 200 );
	}

	public static function handle_toggle_custom_field( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$id     = (int) $request->get_param( 'id' );
		$active = (bool) ( $request->get_param( 'restore' ) ?? false );
		$res    = CustomFieldRegistry::set_active( $id, $active );
		if ( isset( $res['error'] ) ) {
			return new \WP_REST_Response( [ 'error' => $res['error'] ], (int) ( $res['status'] ?? 404 ) );
		}
		$f = $res['field'] ?? [];
		RbacGuard::log_audit(
			(string) $ctx['email'],
			(string) $ctx['name'],
			(string) $ctx['role'],
			$active ? 'RESTORE_CUSTOM_FIELD' : 'ARCHIVE_CUSTOM_FIELD',
			( $active ? 'Restored' : 'Archived' ) . ' custom field ' . (string) ( $f['fieldKey'] ?? '' ) . '.'
		);
		return new \WP_REST_Response( [
			'success' => true,
			'field'   => $f,
			'fields'  => CustomFieldRegistry::list_fields( null, false ),
		], 200 );
	}

	/**
	 * Highest tier the acting (non-admin) user manager holds: 4 global, 3 continent, 2 region, 1 nation.
	 */
	private static function actor_scope_rank( array $ctx ): int {
		if ( ! empty( $ctx['isAdmin'] ) || ! empty( $ctx['isGlobal'] ) ) {
			return 4;
		}
		if ( ! empty( $ctx['authContinents'] ) || ! empty( $ctx['isContinentalCommsOrAdmin'] ) ) {
			return 3;
		}
		if ( ! empty( $ctx['authRegions'] ) ) {
			return 2;
		}
		return 1;
	}

	/**
	 * Scope names (lowercase) a non-admin user manager may grant.
	 *
	 * @return array<int, string>
	 */
	private static function manageable_scope_names( array $ctx ): array {
		$rank  = self::actor_scope_rank( $ctx );
		$cmap  = is_array( $ctx['continentMap'] ?? null ) ? $ctx['continentMap'] : [];
		$names = RestRoutes::collect_allowed_nations( $ctx );
		if ( $rank >= 4 ) {
			foreach ( $cmap as $c_name => $regions ) {
				$names[] = (string) $c_name;
				$names   = array_merge( $names, array_map( 'strval', array_keys( is_array( $regions ) ? $regions : [] ) ) );
			}
		} else {
			if ( $rank >= 3 ) {
				foreach ( (array) ( $ctx['authContinents'] ?? [] ) as $c_name ) {
					$names[] = (string) $c_name;
					$regions = $cmap[ $c_name ] ?? [];
					$names   = array_merge( $names, array_map( 'strval', array_keys( is_array( $regions ) ? $regions : [] ) ) );
				}
			}
			if ( $rank >= 2 ) {
				$names = array_merge( $names, array_map( 'strval', (array) ( $ctx['authRegions'] ?? [] ) ) );
			}
		}
		$names = array_filter( array_map( 'trim', $names ), static fn( $n ) => '' !== $n );
		return array_values( array_unique( array_map( 'strtolower', $names ) ) );
	}

	/**
	 * Checks that a role list is grantable by a non-admin actor within their tier ceiling.
	 */
	private static function roles_within_ceiling( $roles, array $ctx ): ?string {
		$list = is_array( $roles )
			? array_values( array_filter( array_map( 'trim', array_map( 'strval', $roles ) ) ) )
			: array_values( array_filter( array_map( 'trim', explode( ',', (string) $roles ) ) ) );
		if ( empty( $list ) ) {
			return 'At least one role is required.';
		}
		$actor_rank = self::actor_scope_rank( $ctx );
		foreach ( $list as $r_name ) {
			$r_def = UserManager::get_role_by_name( $r_name );
			if ( ! $r_def ) {
				return "Unknown role '{$r_name}'.";
			}
			if ( RbacGuard::role_grants_user_management( $r_def ) ) {
				return "Only a System Administrator can assign the '{$r_def['name']}' role.";
			}
			if ( RbacGuard::scope_rank( (string) ( $r_def['scope_level'] ?? 'nation' ) ) > $actor_rank ) {
				return "You cannot assign the '{$r_def['name']}' role above your own leadership tier.";
			}
		}
		return null;
	}

	private static function scopes_within_ceiling( $scopes, array $ctx ): ?string {
		$list = is_array( $scopes )
			? array_values( array_filter( array_map( 'trim', array_map( 'strval', $scopes ) ) ) )
			: array_values( array_filter( array_map( 'trim', explode( ',', (string) $scopes ) ) ) );
		if ( empty( $list ) ) {
			return 'Please specify a nation or continent within your jurisdiction.';
		}
		$allowed = self::manageable_scope_names( $ctx );
		foreach ( $list as $sc ) {
			$sc_l = strtolower( $sc );
			if ( in_array( $sc_l, [ 'all', 'global', 'all continents', 'all global' ], true ) || ! in_array( $sc_l, $allowed, true ) ) {
				return "Scope '{$sc}' is outside your jurisdiction.";
			}
		}
		return null;
	}

	private static function existing_user_within_ceiling( ?object $target, array $ctx ): ?string {
		if ( ! $target ) {
			return null;
		}
		if ( strtolower( (string) $target->email ) === strtolower( (string) ( $ctx['email'] ?? '' ) ) ) {
			return 'You cannot change your own access level. Ask a System Administrator.';
		}
		$role_err = self::roles_within_ceiling( (string) $target->role, $ctx );
		if ( null !== $role_err ) {
			return 'This user holds a role outside your management authority.';
		}
		$scope_err = self::scopes_within_ceiling( (string) $target->jurisdiction_scope, $ctx );
		if ( null !== $scope_err ) {
			return 'This user is outside your jurisdiction.';
		}
		return null;
	}

	public static function handle_list_users( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx  = RestRoutes::current_context();
		$rows = $wpdb->get_results( "SELECT id, full_name, email, role, jurisdiction_scope, program_ids, is_comms, is_active, last_login_at, totp_enabled FROM {$wpdb->prefix}eemts_users WHERE is_active = 1 ORDER BY id DESC" );

		if ( empty( $ctx['isAdmin'] ) ) {
			$allowed = self::manageable_scope_names( $ctx );
			$rows    = array_values( array_filter( (array) $rows, static function ( $u ) use ( $allowed ): bool {
				$scopes = array_filter( array_map( 'trim', explode( ',', strtolower( (string) $u->jurisdiction_scope ) ) ) );
				foreach ( $scopes as $sc ) {
					if ( in_array( $sc, $allowed, true ) ) {
						return true;
					}
				}
				return false;
			} ) );
		}

		return new \WP_REST_Response( [ 'users' => $rows ?: [] ], 200 );
	}

	public static function handle_save_user( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx    = RestRoutes::current_context();
		$params = $request->get_json_params() ?: $request->get_params();
		if ( ! is_array( $params ) ) {
			$params = [];
		}

		if ( empty( $ctx['isAdmin'] ) ) {
			$roles_in = $params['roles'] ?? ( $params['role'] ?? '' );
			$err      = self::roles_within_ceiling( $roles_in, $ctx )
				?? self::scopes_within_ceiling( $params['jurisdiction_scope'] ?? '', $ctx );
			if ( null === $err ) {
				$target_email = strtolower( sanitize_email( (string) ( $params['email'] ?? '' ) ) );
				$target       = '' !== $target_email
					? $wpdb->get_row( $wpdb->prepare( "SELECT email, role, jurisdiction_scope FROM {$wpdb->prefix}eemts_users WHERE email = %s LIMIT 1", $target_email ) )
					: null;
				$err = self::existing_user_within_ceiling( $target ?: null, $ctx );
			}
			if ( null !== $err ) {
				RbacGuard::log_audit( (string) $ctx['email'], (string) $ctx['name'], (string) $ctx['role'], 'USER_GRANT_DENIED', $err );
				return new \WP_REST_Response( [ 'error' => $err ], 403 );
			}
			unset( $params['is_comms'] );
		}

		$res = UserManager::upsert_user( $params, $ctx );
		if ( isset( $res['error'] ) ) {
			return new \WP_REST_Response( $res, 400 );
		}
		$list_resp                    = self::handle_list_users( $request );
		$payload                      = (array) $list_resp->get_data();
		$payload['welcomeEmailSent']  = ! empty( $res['welcome_email_sent'] );
		$payload['welcomeEmailError'] = (string) ( $res['welcome_email_error'] ?? '' );
		return new \WP_REST_Response( $payload, 200 );
	}

	public static function handle_delete_user( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = RestRoutes::current_context();
		$id  = (int) $request->get_param( 'id' );

		$target_u = $wpdb->get_row( $wpdb->prepare( "SELECT email, role, jurisdiction_scope FROM {$wpdb->prefix}eemts_users WHERE id = %d", $id ) );
		if ( ! $target_u ) {
			return new \WP_REST_Response( [ 'error' => 'User not found.' ], 404 );
		}
		if ( empty( $ctx['isAdmin'] ) ) {
			$err = self::existing_user_within_ceiling( $target_u, $ctx );
			if ( null !== $err ) {
				return new \WP_REST_Response( [ 'error' => $err ], 403 );
			}
		} elseif ( strtolower( (string) $target_u->email ) === strtolower( (string) ( $ctx['email'] ?? '' ) ) ) {
			return new \WP_REST_Response( [ 'error' => 'You cannot revoke your own administrator access.' ], 400 );
		}

		UserManager::deactivate_user( $id, $ctx );
		return self::handle_list_users( $request );
	}

	public static function handle_user_support( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx    = RestRoutes::current_context();
		$id     = (int) $request->get_param( 'id' );
		$params = $request->get_json_params() ?: $request->get_params();
		$action = is_array( $params ) ? sanitize_key( (string) ( $params['action'] ?? '' ) ) : '';
		if ( ! in_array( $action, [ 'resend_welcome', 'reset_pin', 'reset_2fa' ], true ) ) {
			return new \WP_REST_Response( [ 'error' => 'Unknown support action.' ], 400 );
		}

		$target = $wpdb->get_row( $wpdb->prepare( "SELECT id, email, full_name, role, jurisdiction_scope FROM {$wpdb->prefix}eemts_users WHERE id = %d AND is_active = 1", $id ) );
		if ( ! $target ) {
			return new \WP_REST_Response( [ 'error' => 'User not found.' ], 404 );
		}
		if ( empty( $ctx['isAdmin'] ) ) {
			$err = self::existing_user_within_ceiling( $target, $ctx );
			if ( null !== $err ) {
				return new \WP_REST_Response( [ 'error' => $err ], 403 );
			}
		}

		$email = (string) $target->email;
		$who   = "{$email} ({$target->full_name})";
		if ( 'reset_2fa' === $action ) {
			$res = UserManager::admin_reset_user_totp( $id, $ctx );
			if ( isset( $res['error'] ) ) {
				return new \WP_REST_Response( [ 'error' => (string) $res['error'] ], 400 );
			}
			return new \WP_REST_Response( [ 'success' => true, 'message' => 'Authenticator 2FA was reset. They can set it up again at their next sign-in.' ], 200 );
		}

		if ( 'reset_pin' === $action ) {
			$res = SessionManager::send_pin_reset_link( $email, true );
			if ( empty( $res['success'] ) ) {
				return new \WP_REST_Response( [ 'error' => (string) ( $res['error'] ?? 'Could not send the PIN reset link.' ) ], 400 );
			}
			RbacGuard::log_audit( (string) ( $ctx['email'] ?? '' ), (string) ( $ctx['name'] ?? '' ), (string) ( $ctx['role'] ?? '' ), 'ADMIN_SEND_PIN_RESET', "Sent a PIN reset link to {$who}." );
			return new \WP_REST_Response( [ 'success' => true, 'message' => (string) ( $res['message'] ?? 'PIN reset link sent.' ) ], 200 );
		}

		$tctx      = RbacGuard::build_context_for_email( $email );
		$scope_lbl = ! empty( $tctx['userNation'] )
			? (string) $tctx['userNation']
			: ( ! empty( $tctx['authRegions'] ) ? (string) $tctx['authRegions'][0] : ( ! empty( $tctx['authContinents'] ) ? (string) $tctx['authContinents'][0] : 'Global' ) );
		$cont_lbl  = ! empty( $tctx['authContinents'] ) ? (string) $tctx['authContinents'][0] : 'Global';
		$setup_url = SessionManager::issue_first_time_setup_link( $email );
		$tpl       = EmailTemplate::build_welcome_email( (string) $target->full_name, (string) $target->role, $scope_lbl, $cont_lbl, $setup_url );
		$res       = SmtpMailer::send( $email, $tpl['subject'], $tpl['html'], false, 'welcome', $tpl['text'] );
		if ( empty( $res['sent'] ) ) {
			return new \WP_REST_Response( [ 'error' => (string) ( $res['error'] ?? 'Could not send the welcome email.' ) ], 400 );
		}
		RbacGuard::log_audit( (string) ( $ctx['email'] ?? '' ), (string) ( $ctx['name'] ?? '' ), (string) ( $ctx['role'] ?? '' ), 'ADMIN_RESEND_WELCOME', "Resent the welcome email with a new setup link to {$who}." );
		return new \WP_REST_Response( [ 'success' => true, 'message' => 'Welcome email with a new setup link sent.' ], 200 );
	}

	public static function handle_list_roles( \WP_REST_Request $request ): \WP_REST_Response {
		return new \WP_REST_Response( [ 'roles' => UserManager::get_roles() ], 200 );
	}

	public static function handle_create_role( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		$res = UserManager::create_custom_role( $request->get_json_params() ?: $request->get_params(), $ctx );
		if ( isset( $res['error'] ) ) {
			return new \WP_REST_Response( $res, 400 );
		}
		return new \WP_REST_Response( [ 'success' => true, 'id' => $res['id'], 'roles' => UserManager::get_roles() ], 200 );
	}

	public static function handle_get_google_sso_config( \WP_REST_Request $request ): \WP_REST_Response {
		$client_id = trim( (string) get_option( 'eemts_google_workspace_client_id', '' ) );
		return new \WP_REST_Response( [
			'clientId'      => $client_id,
			'enabled'       => '' !== $client_id && SessionManager::is_valid_google_client_id( $client_id ),
			'allowedDomain' => 'eeworks.org',
			'origin'        => \EEMTS\Frontend\ReactScreens::url_origin( PwaHandler::get_portal_url() ),
		], 200 );
	}

	public static function handle_save_google_sso_config( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$client_id = trim( sanitize_text_field( (string) $request->get_param( 'clientId' ) ) );
		if ( '' !== $client_id && ! SessionManager::is_valid_google_client_id( $client_id ) ) {
			return new \WP_REST_Response(
				[ 'error' => 'Invalid Google OAuth 2.0 Client ID. It must end with .apps.googleusercontent.com (for example: 1234567890-abc.apps.googleusercontent.com).' ],
				400
			);
		}
		update_option( 'eemts_google_workspace_client_id', $client_id );
		RbacGuard::log_audit(
			(string) $ctx['email'],
			(string) $ctx['name'],
			(string) $ctx['role'],
			'UPDATE_GOOGLE_SSO',
			'' !== $client_id ? 'Updated Google Workspace (@eeworks.org) OAuth 2.0 Client ID.' : 'Disabled Google Workspace (@eeworks.org) OAuth 2.0 SSO.'
		);
		return new \WP_REST_Response( [
			'success'       => true,
			'clientId'      => $client_id,
			'enabled'       => '' !== $client_id,
			'allowedDomain' => 'eeworks.org',
			'origin'        => \EEMTS\Frontend\ReactScreens::url_origin( PwaHandler::get_portal_url() ),
		], 200 );
	}

	public static function handle_audit_logs( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$logs = $wpdb->get_results( "SELECT * FROM {$wpdb->prefix}eemts_audit_logs ORDER BY id DESC LIMIT 300" );
		return new \WP_REST_Response( [ 'logs' => $logs ?: [] ], 200 );
	}

	/**
	 * Checks whether the current actor owns a background job or holds portal admin rights.
	 *
	 * @param array<string, mixed> $ctx
	 * @param array<string, mixed> $job
	 */
	private static function can_access_background_job( array $ctx, array $job ): bool {
		if ( ! empty( $ctx['isAdmin'] ) ) {
			return true;
		}
		$actor = strtolower( trim( (string) ( $ctx['email'] ?? '' ) ) );
		$owner = strtolower( trim( (string) ( $job['createdByEmail'] ?? '' ) ) );
		return '' !== $actor && '' !== $owner && hash_equals( $owner, $actor );
	}

	/**
	 * POST /v2/jobs/export — Enqueue a chunked formula-safe CSV export job.
	 */
	public static function handle_enqueue_export_job( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$body = $request->get_json_params();
		if ( ! is_array( $body ) || empty( $body ) ) {
			$body = $request->get_params();
		}
		$body = is_array( $body ) ? $body : [];

		$entity = sanitize_key( (string) ( $body['entity'] ?? $request->get_param( 'entity' ) ?? '' ) );
		if ( ! in_array( $entity, [ 'workshops', 'implementations', 'stories', 'churches' ], true ) ) {
			return new \WP_REST_Response(
				[ 'error' => 'Invalid export entity. Allowed values: workshops, implementations, stories, churches.' ],
				400
			);
		}

		$raw_nation    = sanitize_text_field( (string) ( $body['nation'] ?? $request->get_param( 'nation' ) ?? '' ) );
		$nation_upper  = strtoupper( trim( $raw_nation ) );
		$nation_filter = ( '' === trim( $raw_nation ) || 'ALL' === $nation_upper || 'ALL_REGION' === $nation_upper )
			? ''
			: trim( $raw_nation );

		$is_unscoped = ! empty( $ctx['isAdmin'] ) || ! empty( $ctx['isGlobal'] );
		$nids        = ScaleReadController::resolve_scoped_nation_ids( $ctx, $nation_filter );
		if ( ! $is_unscoped && empty( $nids ) ) {
			return new \WP_REST_Response(
				[ 'error' => 'You do not have permission to export records for the requested nation scope.' ],
				403
			);
		}
		if ( $is_unscoped && '' !== $nation_filter && empty( $nids ) ) {
			return new \WP_REST_Response(
				[ 'error' => 'Requested nation was not found.' ],
				400
			);
		}

		$is_church_scoped   = ! empty( $ctx['isChurchScoped'] ) || ! empty( $ctx['isLocalChurchScoped'] );
		$is_zone_scoped     = ! $is_church_scoped && ! empty( $ctx['isZoneScoped'] );
		$allowed_zone_ids   = $is_zone_scoped
			? array_values( array_filter( array_map( 'intval', (array) ( $ctx['allowedZoneIds'] ?? [] ) ), static fn ( int $v ): bool => $v > 0 ) )
			: [];
		$allowed_church_ids = $is_church_scoped
			? array_values( array_filter( array_map( 'intval', (array) ( $ctx['allowedChurchIds'] ?? [] ) ), static fn ( int $v ): bool => $v > 0 ) )
			: [];

		if ( $is_church_scoped && empty( $allowed_church_ids ) ) {
			return new \WP_REST_Response( [ 'error' => 'No churches are assigned to your scope for export.' ], 403 );
		}
		if ( $is_zone_scoped && empty( $allowed_zone_ids ) ) {
			return new \WP_REST_Response( [ 'error' => 'No zones are assigned to your scope for export.' ], 403 );
		}

		$year_raw   = trim( sanitize_text_field( (string) ( $body['year'] ?? $request->get_param( 'year' ) ?? '' ) ) );
		$year       = preg_match( '/^\d{4}$/', $year_raw ) ? $year_raw : '';
		$status_raw = trim( sanitize_text_field( (string) ( $body['status'] ?? $request->get_param( 'status' ) ?? '' ) ) );
		$status     = 'ALL' === strtoupper( $status_raw ) ? '' : $status_raw;
		$q          = trim( sanitize_text_field( (string) ( $body['q'] ?? $request->get_param( 'q' ) ?? '' ) ) );
		$program_id = max( 0, (int) ( $body['programId'] ?? $request->get_param( 'programId' ) ?? 0 ) );

		$allowed_nations = RestRoutes::collect_allowed_nations( $ctx );
		if ( '' !== $nation_filter ) {
			$nation_scope = $nation_filter;
		} elseif ( $is_unscoped ) {
			$nation_scope = 'Global';
		} elseif ( count( $allowed_nations ) <= 3 ) {
			$nation_scope = implode( ', ', $allowed_nations );
		} else {
			$nation_scope = count( $allowed_nations ) . ' Nations';
		}
		$nation_scope = substr( $nation_scope, 0, 255 );

		$params = [
			'entity'           => $entity,
			'nation'           => $nation_filter,
			'nationIds'        => $nids,
			'year'             => $year,
			'status'           => $status,
			'q'                => $q,
			'programId'        => $program_id,
			'isZoneScoped'     => $is_zone_scoped,
			'isChurchScoped'   => $is_church_scoped,
			'allowedZoneIds'   => $allowed_zone_ids,
			'allowedChurchIds' => $allowed_church_ids,
			'viewerEmail'      => strtolower( trim( (string) ( $ctx['email'] ?? '' ) ) ),
			'isAdmin'          => ! empty( $ctx['isAdmin'] ),
		];

		$res = BackgroundJobRunner::enqueue(
			BackgroundJobRunner::JOB_EXPORT_CSV,
			(string) ( $ctx['email'] ?? '' ),
			$nation_scope,
			$params
		);
		if ( isset( $res['error'] ) ) {
			return new \WP_REST_Response( [ 'error' => (string) $res['error'] ], (int) ( $res['status'] ?? 400 ) );
		}

		return new \WP_REST_Response( [
			'success' => true,
			'job'     => $res['job'] ?? null,
		], 202 );
	}

	/**
	 * POST /admin/jobs/rebuild-rollups — Admin-only async multi-year rollup rebuild.
	 */
	public static function handle_enqueue_rebuild_rollups_job( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		if ( empty( $ctx['isAdmin'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Only System Administrators can rebuild monthly rollups.' ], 403 );
		}

		$body = $request->get_json_params();
		if ( ! is_array( $body ) ) {
			$body = [];
		}
		$params = [];
		if ( ! empty( $body['nationId'] ) ) {
			$params['nationId'] = max( 0, (int) $body['nationId'] );
		}
		if ( ! empty( $body['year'] ) && preg_match( '/^\d{4}$/', (string) $body['year'] ) ) {
			$params['year'] = (string) $body['year'];
		}

		$res = BackgroundJobRunner::enqueue(
			BackgroundJobRunner::JOB_REBUILD_ROLLUPS,
			(string) ( $ctx['email'] ?? '' ),
			'Global',
			$params
		);
		if ( isset( $res['error'] ) ) {
			return new \WP_REST_Response( [ 'error' => (string) $res['error'] ], (int) ( $res['status'] ?? 400 ) );
		}

		if ( function_exists( 'current_time' ) ) {
			RbacGuard::log_audit(
				(string) ( $ctx['email'] ?? '' ),
				(string) ( $ctx['name'] ?? '' ),
				(string) ( $ctx['role'] ?? '' ),
				'REBUILD_ROLLUPS_ENQUEUED',
				'Enqueued background monthly rollup rebuild job.'
			);
		}

		return new \WP_REST_Response( [
			'success' => true,
			'job'     => $res['job'] ?? null,
		], 202 );
	}

	/**
	 * GET /v2/jobs — Lists background jobs visible to the caller.
	 */
	public static function handle_list_jobs( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$is_admin = ! empty( $ctx['isAdmin'] );
		$mine     = filter_var( $request->get_param( 'mine' ), FILTER_VALIDATE_BOOLEAN );
		$limit    = max( 1, min( 100, (int) ( $request->get_param( 'limit' ) ?: 25 ) ) );

		$owner_filter = null;
		if ( ! $is_admin || $mine ) {
			$owner_filter = strtolower( trim( (string) ( $ctx['email'] ?? '' ) ) );
			if ( '' === $owner_filter ) {
				return new \WP_REST_Response( [ 'error' => 'Not authenticated.' ], 401 );
			}
		}

		return new \WP_REST_Response( [
			'success' => true,
			'jobs'    => BackgroundJobRunner::list_jobs( $owner_filter, $limit ),
		], 200 );
	}

	/**
	 * GET /v2/jobs/{uuid} — Polls status and progress of a single background job.
	 */
	public static function handle_get_job( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$uuid = trim( (string) $request->get_param( 'uuid' ) );
		if ( ! BackgroundJobRunner::is_valid_uuid( $uuid ) ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid job ID format.' ], 400 );
		}

		$job = BackgroundJobRunner::get_job( $uuid );
		if ( null === $job ) {
			return new \WP_REST_Response( [ 'error' => 'Background job not found.' ], 404 );
		}
		if ( ! self::can_access_background_job( $ctx, $job ) ) {
			return new \WP_REST_Response( [ 'error' => 'You do not have permission to view this background job.' ], 403 );
		}

		return new \WP_REST_Response( [
			'success' => true,
			'job'     => $job,
		], 200 );
	}

	/**
	 * POST /v2/jobs/{uuid}/cancel — Cancels a queued or running background job.
	 */
	public static function handle_cancel_job( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$uuid = trim( (string) $request->get_param( 'uuid' ) );
		if ( ! BackgroundJobRunner::is_valid_uuid( $uuid ) ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid job ID format.' ], 400 );
		}

		$job = BackgroundJobRunner::get_job( $uuid );
		if ( null === $job ) {
			return new \WP_REST_Response( [ 'error' => 'Background job not found.' ], 404 );
		}
		if ( ! self::can_access_background_job( $ctx, $job ) ) {
			return new \WP_REST_Response( [ 'error' => 'You do not have permission to cancel this background job.' ], 403 );
		}

		$res = BackgroundJobRunner::cancel_job(
			$uuid,
			(string) ( $ctx['email'] ?? '' ),
			! empty( $ctx['isAdmin'] )
		);
		if ( isset( $res['error'] ) ) {
			return new \WP_REST_Response( [ 'error' => (string) $res['error'] ], (int) ( $res['status'] ?? 409 ) );
		}

		return new \WP_REST_Response( [
			'success' => true,
			'job'     => $res['job'] ?? BackgroundJobRunner::get_job( $uuid ),
		], 200 );
	}

	/**
	 * GET /v2/jobs/{uuid}/download — Streams a completed CSV export in bounded 64 KB chunks (SEC-6).
	 */
	public static function handle_download_job( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$uuid = trim( (string) $request->get_param( 'uuid' ) );
		if ( ! BackgroundJobRunner::is_valid_uuid( $uuid ) ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid job ID format.' ], 400 );
		}

		$job = BackgroundJobRunner::get_job( $uuid );
		if ( null === $job ) {
			return new \WP_REST_Response( [ 'error' => 'Background job not found.' ], 404 );
		}
		if ( ! self::can_access_background_job( $ctx, $job ) ) {
			return new \WP_REST_Response( [ 'error' => 'You do not have permission to download this export.' ], 403 );
		}
		if ( 'done' !== (string) ( $job['status'] ?? '' ) ) {
			return new \WP_REST_Response( [ 'error' => 'Export is not ready for download.' ], 409 );
		}

		$expires_raw = trim( (string) ( $job['expiresAt'] ?? '' ) );
		if ( '' !== $expires_raw && $expires_raw < gmdate( 'Y-m-d H:i:s' ) ) {
			return new \WP_REST_Response( [ 'error' => 'This export has expired. Please run a new export.' ], 410 );
		}

		$path = BackgroundJobRunner::resolve_download_path( $uuid );
		if ( null === $path || '' === $path || ! is_file( $path ) || ! is_readable( $path ) ) {
			return new \WP_REST_Response( [ 'error' => 'Export file is missing or unavailable.' ], 404 );
		}

		$entity = '';
		if ( ! empty( $job['entity'] ) && is_string( $job['entity'] ) ) {
			$entity = sanitize_key( $job['entity'] );
		} elseif ( is_array( $job['params'] ?? null ) && ! empty( $job['params']['entity'] ) ) {
			$entity = sanitize_key( (string) $job['params']['entity'] );
		} elseif ( preg_match( '/-(workshops|implementations|stories|churches)-/i', basename( $path ), $em ) ) {
			$entity = strtolower( $em[1] );
		}
		if ( '' === $entity ) {
			$entity = BackgroundJobRunner::JOB_EXPORT_CSV === (string) ( $job['jobType'] ?? '' ) ? 'export' : 'data';
		}

		$created_raw = trim( (string) ( $job['createdAt'] ?? '' ) );
		$created_ts  = '' !== $created_raw ? strtotime( $created_raw . ' UTC' ) : false;
		$date_str    = false !== $created_ts ? gmdate( 'Y-m-d', $created_ts ) : gmdate( 'Y-m-d' );
		$filename    = sprintf( 'eemts-export-%s-%s.csv', $entity, $date_str );
		$filename    = (string) preg_replace( '/[^a-zA-Z0-9._-]/', '-', $filename );

		$response = new \WP_REST_Response(
			[
				'success'  => true,
				'jobId'    => $uuid,
				'filename' => $filename,
			],
			200
		);
		$response->header( 'Content-Type', 'text/csv; charset=utf-8' );
		$response->header( 'Content-Disposition', 'attachment; filename="' . $filename . '"' );
		$response->header( 'X-Content-Type-Options', 'nosniff' );
		$response->header( 'Cache-Control', 'no-store' );
		$size = @filesize( $path );
		if ( false !== $size ) {
			$response->header( 'Content-Length', (string) $size );
		}

		if ( function_exists( 'add_filter' ) ) {
			add_filter(
				'rest_pre_serve_request',
				static function ( $served, $result ) use ( $response, $path, $filename ) {
					if ( $served || $result !== $response ) {
						return $served;
					}
					self::stream_csv_file( $path, $filename );
					return true;
				},
				10,
				2
			);
		}

		return $response;
	}

	/**
	 * Streams a CSV export file in bounded 64 KB chunks without calling exit() (PHPUnit-safe).
	 */
	public static function stream_csv_file( string $path, string $filename ): bool {
		if ( '' === $path || ! is_file( $path ) || ! is_readable( $path ) ) {
			return false;
		}
		$safe_name = (string) preg_replace( '/[^a-zA-Z0-9._-]/', '-', basename( $filename ) );
		if ( '' === $safe_name ) {
			$safe_name = 'eemts-export.csv';
		}

		if ( ! headers_sent() ) {
			header( 'Content-Type: text/csv; charset=utf-8' );
			header( 'Content-Disposition: attachment; filename="' . $safe_name . '"' );
			header( 'X-Content-Type-Options: nosniff' );
			header( 'Cache-Control: no-store' );
			$size = @filesize( $path );
			if ( false !== $size ) {
				header( 'Content-Length: ' . (string) $size );
			}
		}

		$fh = @fopen( $path, 'rb' );
		if ( false === $fh ) {
			return false;
		}

		while ( ! feof( $fh ) ) {
			$chunk = fread( $fh, 65536 );
			if ( false === $chunk ) {
				fclose( $fh );
				return false;
			}
			if ( '' !== $chunk ) {
				// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- streaming sanitized CSV bytes.
				echo $chunk;
			}
		}

		fclose( $fh );
		return true;
	}
}
