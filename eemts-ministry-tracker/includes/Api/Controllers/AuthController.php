<?php
namespace EEMTS\Api\Controllers;

use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Auth\UserManager;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Handles authentication flows (PIN, passkey, TOTP MFA, Google Workspace SSO,
 * first-time setup, heartbeat, logout, and per-user preferences).
 */
class AuthController {

	public static function handle_login_initiate( \WP_REST_Request $request ): \WP_REST_Response {
		$email = (string) $request->get_param( 'email' );
		$res   = SessionManager::initiate_login( $email );
		$code  = isset( $res['error'] ) ? ( ! empty( $res['securityAlert'] ) ? 403 : 400 ) : 200;
		return new \WP_REST_Response( $res, $code );
	}

	public static function handle_pin_verify( \WP_REST_Request $request ): \WP_REST_Response {
		$email = (string) $request->get_param( 'email' );
		$pin   = (string) $request->get_param( 'pin' );
		$res   = SessionManager::login_with_pin( $email, $pin );
		return new \WP_REST_Response( $res, isset( $res['error'] ) ? 401 : 200 );
	}

	public static function handle_pin_setup( \WP_REST_Request $request ): \WP_REST_Response {
		$setup_tok = (string) $request->get_param( 'pinSetupToken' );
		$pin       = (string) $request->get_param( 'pin' );
		if ( '' !== trim( $setup_tok ) ) {
			$res = SessionManager::complete_initial_pin_setup( $setup_tok, $pin );
			return new \WP_REST_Response( $res, isset( $res['error'] ) ? 400 : 200 );
		}
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$res = SessionManager::save_authenticated_pin( (string) $ctx['email'], $pin );
		return new \WP_REST_Response( $res, isset( $res['error'] ) ? 400 : 200 );
	}

	public static function handle_pin_forgot( \WP_REST_Request $request ): \WP_REST_Response {
		$email = (string) $request->get_param( 'email' );
		$res   = SessionManager::request_pin_reset_public( $email );
		return new \WP_REST_Response( $res, isset( $res['error'] ) ? 400 : 200 );
	}

	public static function handle_pin_reset_complete( \WP_REST_Request $request ): \WP_REST_Response {
		$token = (string) $request->get_param( 'token' );
		$pin   = (string) $request->get_param( 'pin' );
		$res   = SessionManager::complete_pin_reset( $token, $pin );
		return new \WP_REST_Response( $res, isset( $res['error'] ) ? 400 : 200 );
	}

	public static function handle_passkey_challenge( \WP_REST_Request $request ): \WP_REST_Response {
		$email = (string) $request->get_param( 'email' );
		return new \WP_REST_Response( SessionManager::issue_webauthn_challenge( $email ), 200 );
	}

	public static function handle_passkey_register( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$cred_id = sanitize_text_field( (string) $request->get_param( 'credentialId' ) );
		$label   = sanitize_text_field( (string) ( $request->get_param( 'deviceLabel' ) ?: 'Fingerprint / Touch ID' ) );
		if ( '' === $cred_id ) {
			return new \WP_REST_Response( [ 'error' => 'Missing credential ID.' ], 400 );
		}
		$reg = SessionManager::verify_webauthn_registration(
			(string) $ctx['email'],
			$cred_id,
			(string) $request->get_param( 'clientDataJSON' ),
			(string) $request->get_param( 'authenticatorData' ),
			(string) $request->get_param( 'publicKey' ),
			(int) $request->get_param( 'publicKeyAlgorithm' )
		);
		if ( isset( $reg['error'] ) ) {
			return new \WP_REST_Response( $reg, 400 );
		}
		$ok = UserManager::save_user_passkey( (string) $ctx['email'], $cred_id, (string) $reg['publicKeyPem'], (int) $reg['alg'], (int) $reg['signCount'], $label );
		if ( $ok ) {
			RbacGuard::log_audit( (string) $ctx['email'], (string) $ctx['name'], (string) $ctx['role'], 'PASSKEY_REGISTERED', 'Enrolled a verified Fingerprint / Face ID passkey (' . $label . ').' );
		}
		return new \WP_REST_Response( $ok ? [ 'success' => true ] : [ 'error' => 'Unable to save this biometric credential.' ], $ok ? 200 : 400 );
	}

	public static function handle_passkey_verify( \WP_REST_Request $request ): \WP_REST_Response {
		$cred_id   = sanitize_text_field( (string) $request->get_param( 'credentialId' ) );
		$client_b  = (string) $request->get_param( 'clientDataJSON' );
		$auth_b    = (string) $request->get_param( 'authenticatorData' );
		$sig_b     = (string) $request->get_param( 'signature' );
		$exp_email = (string) $request->get_param( 'email' );
		$res       = SessionManager::verify_webauthn_assertion( $cred_id, $client_b, $exp_email, $auth_b, $sig_b );
		return new \WP_REST_Response( $res, isset( $res['error'] ) ? 401 : 200 );
	}

	public static function handle_totp_setup( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$email  = (string) $ctx['email'];
		$secret = UserManager::generate_totp_secret( 20 );
		set_transient( 'eemts_totp_pending_' . hash( 'sha256', $email ), $secret, 600 );
		$issuer  = rawurlencode( 'EEMTS' );
		$account = rawurlencode( $email );
		$uri     = "otpauth://totp/{$issuer}:{$account}?secret={$secret}&issuer={$issuer}&algorithm=SHA1&digits=6&period=30";
		return new \WP_REST_Response( [
			'success'    => true,
			'secret'     => $secret,
			'otpauthUri' => $uri,
		], 200 );
	}

	public static function handle_totp_enable( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$email   = (string) $ctx['email'];
		$code    = (string) $request->get_param( 'code' );
		$pending = (string) get_transient( 'eemts_totp_pending_' . hash( 'sha256', $email ) );
		if ( '' === $pending || ! UserManager::verify_totp_code( $pending, $code, 1 ) ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid 6-digit code from your Authenticator App. Please verify your device time and try again.' ], 400 );
		}
		delete_transient( 'eemts_totp_pending_' . hash( 'sha256', $email ) );
		$totp_res = UserManager::set_user_totp( $email, $pending, true );
		if ( empty( $totp_res['success'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Your Authenticator App could not be saved. Please try again.' ], 500 );
		}
		SessionManager::clear_mfa_pending_for_current_session();
		RbacGuard::log_audit( $email, (string) $ctx['name'], (string) $ctx['role'], 'TOTP_2FA_ENABLED', 'Enabled Authenticator App 2FA.' );
		return new \WP_REST_Response( [
			'success'     => true,
			'backupCodes' => $totp_res['backupCodes'] ?? [],
		], 200 );
	}

	public static function handle_totp_disable( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$email = (string) $ctx['email'];
		if ( ! empty( $ctx['requiresMfa'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'Your role requires two-step verification, so it cannot be turned off. To move it to a new phone, set up the Authenticator App again; if you have lost your phone, ask a System Administrator to reset it.' ], 403 );
		}
		$pin   = (string) $request->get_param( 'pin' );
		if ( ! UserManager::verify_user_pin( $email, $pin ) ) {
			return new \WP_REST_Response( [ 'error' => 'Please enter your current 4-digit Login PIN to disable Authenticator App 2FA.' ], 400 );
		}
		UserManager::set_user_totp( $email, '', false );
		RbacGuard::log_audit( $email, (string) $ctx['name'], (string) $ctx['role'], 'TOTP_2FA_DISABLED', 'Disabled Authenticator App 2FA.' );
		return new \WP_REST_Response( [ 'success' => true ], 200 );
	}

	public static function handle_totp_verify( \WP_REST_Request $request ): \WP_REST_Response {
		$tok  = (string) $request->get_param( 'totpToken' );
		$code = (string) $request->get_param( 'code' );
		$res  = SessionManager::verify_totp_step( $tok, $code );
		return new \WP_REST_Response( $res, isset( $res['error'] ) ? 401 : 200 );
	}

	public static function handle_first_setup_verify( \WP_REST_Request $request ): \WP_REST_Response {
		$token = (string) $request->get_param( 'token' );
		$res   = SessionManager::verify_first_time_setup_token( $token );
		return new \WP_REST_Response( $res, isset( $res['error'] ) ? 400 : 200 );
	}

	public static function handle_pin_change( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$cur_pin = (string) $request->get_param( 'currentPin' );
		$new_pin = (string) $request->get_param( 'newPin' );
		$res     = SessionManager::change_authenticated_pin( (string) $ctx['email'], $cur_pin, $new_pin );
		return new \WP_REST_Response( $res, isset( $res['error'] ) ? 400 : 200 );
	}

	public static function handle_passkey_list( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$email = (string) $ctx['email'];
		$prof  = UserManager::get_auth_profile( $email );
		return new \WP_REST_Response( [
			'passkeys'    => UserManager::list_user_passkeys( $email ),
			'totpEnabled' => ! empty( $prof['totpEnabled'] ),
		], 200 );
	}

	public static function handle_passkey_revoke( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$pk_id = (int) $request->get_param( 'passkeyId' );
		$ok    = $pk_id > 0 && UserManager::revoke_user_passkey( (string) $ctx['email'], $pk_id );
		return new \WP_REST_Response( [ 'success' => $ok ], $ok ? 200 : 400 );
	}

	public static function handle_get_user_prefs( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		return new \WP_REST_Response( [ 'preferences' => UserManager::get_user_preferences( (string) $ctx['email'] ) ], 200 );
	}

	public static function handle_save_user_prefs( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		$prefs = $request->get_json_params() ?: $request->get_params();
		$saved = UserManager::save_user_preferences( (string) $ctx['email'], is_array( $prefs ) ? $prefs : [] );
		return new \WP_REST_Response( [ 'success' => true, 'preferences' => $saved ], 200 );
	}

	public static function handle_google_sso( \WP_REST_Request $request ): \WP_REST_Response {
		$id_token = (string) $request->get_param( 'idToken' );
		$res      = SessionManager::login_with_google_workspace( $id_token );
		return new \WP_REST_Response( $res, isset( $res['error'] ) ? 401 : 200 );
	}

	public static function handle_session_heartbeat(): \WP_REST_Response {
		$res = SessionManager::refresh_session();
		if ( ! isset( $res['error'] ) ) {
			$res['restNonce'] = wp_create_nonce( 'wp_rest' );
			$res['csrfToken'] = SessionManager::get_csrf_token();
		}
		return new \WP_REST_Response( $res, isset( $res['error'] ) ? 401 : 200 );
	}

	public static function handle_logout( \WP_REST_Request $request ): \WP_REST_Response {
		SessionManager::clear_session();
		return new \WP_REST_Response( [ 'success' => true ], 200 );
	}
}
