<?php
namespace EEMTS\Auth;

use EEMTS\Geography\JurisdictionManager;
use EEMTS\Mail\EmailTemplate;
use EEMTS\Mail\SmtpMailer;
use EEMTS\Pwa\PwaHandler;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class UserManager {

	public const DEFAULT_CAPABILITIES = [
		'can_view_portal'           => true,
		'can_edit_records'          => false,
		'can_approve_records'       => false,
		'can_view_reports'          => false,
		'can_approve_logistics'     => false,
		'can_archive_stories'       => false,
		'can_manage_strategic_plan' => false,
		'can_manage_users'          => false,
		'can_configure_system'      => false,
	];

	/**
	 * Official EE Leadership & Ministry Roles (plus ability to add unlimited custom roles).
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public static function get_seed_roles(): array {
		$d = self::DEFAULT_CAPABILITIES;
		$defs = [
			[ 'church-coordinator',                  'Church Coordinator',                      'church',    array_merge( $d, [ 'can_edit_records' => true ] ) ],
			[ 'zonal-coordinator',                   'LAT Coordinator',                         'zone',      array_merge( $d, [ 'can_edit_records' => true, 'can_approve_records' => true, 'can_view_reports' => true ] ) ],
			[ 'implementation-fieldworker',          'Implementation Fieldworker (IFW)',        'nation',    array_merge( $d, [ 'can_edit_records' => true ] ) ],
			[ 'volunteer',                           'Volunteer',                               'nation',    $d ],
			[ 'hope-for-kids-coordinator',           'Hope for Kids Coordinator',               'nation',    array_merge( $d, [ 'can_edit_records' => true ] ) ],
			[ 'national-communications-coordinator', 'National Communications Coordinator',     'nation',    array_merge( $d, [ 'can_edit_records' => true, 'can_archive_stories' => true, 'can_view_reports' => true ] ) ],
			[ 'regional-coordinator',                'Regional Coordinator',                    'region',    array_merge( $d, [ 'can_view_reports' => true ] ) ],
			[ 'national-director',                   'National Director',                       'nation',    array_merge( $d, [ 'can_edit_records' => true, 'can_approve_records' => true, 'can_view_reports' => true, 'can_manage_strategic_plan' => true ] ) ],
			[ 'regional-director',                   'Regional Director',                       'region',    array_merge( $d, [ 'can_view_reports' => true ] ) ],
			[ 'continental-hfk-project-manager',     'Continental Hope for Kids Project Manager', 'continent', array_merge( $d, [ 'can_approve_logistics' => true, 'can_view_reports' => true ] ) ],
			[ 'continental-communications-coord',    'Continental Communications Coordinator',    'continent', array_merge( $d, [ 'can_edit_records' => true, 'can_approve_records' => true, 'can_archive_stories' => true, 'can_view_reports' => true, 'can_manage_users' => true ] ) ],
			[ 'continental-vice-president',          'Continental Vice President',              'continent', array_merge( $d, [ 'can_view_reports' => true ] ) ],
			[ 'global-leader',                       'Global Leader',                           'global',    array_merge( $d, [ 'can_view_reports' => true ] ) ],
			[ 'president',                           'President',                               'global',    array_merge( $d, [ 'can_view_reports' => true ] ) ],
			[ 'chief-communications-officer',        'Chief Communications Officer',            'global',    array_merge( $d, [ 'can_archive_stories' => true, 'can_view_reports' => true ] ) ],
			[ 'system-administrator',                'System Administrator',                    'global',    array_merge( $d, [ 'can_edit_records' => true, 'can_approve_records' => true, 'can_view_reports' => true, 'can_approve_logistics' => true, 'can_archive_stories' => true, 'can_manage_strategic_plan' => true, 'can_manage_users' => true, 'can_configure_system' => true ] ) ],
		];

		return array_map( static function ( array $r ): array {
			return [
				'role_slug'         => $r[0],
				'role_name'         => $r[1],
				'scope_level'       => $r[2],
				'capabilities_json' => wp_json_encode( $r[3] ),
				'is_system'         => 1,
				'is_active'         => 1,
			];
		}, $defs );
	}

	/**
	 * @return array<int, array<string, mixed>>
	 */
	/** @var array<int, array<string, mixed>>|null Per-request role definitions cache. */
	private static ?array $roles_cache = null;

	public static function flush_roles_cache(): void {
		self::$roles_cache = null;
		if ( class_exists( '\EEMTS\Auth\RbacGuard' ) ) {
			RbacGuard::flush_context_cache();
		}
	}

	public static function get_roles(): array {
		if ( null === self::$roles_cache ) {
			self::$roles_cache = self::load_roles();
		}
		return self::$roles_cache;
	}

	private static function load_roles(): array {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_roles';
		$existing_slugs = (array) $wpdb->get_col( "SELECT role_slug FROM {$table}" );
		if ( ! empty( $existing_slugs ) ) {
			foreach ( self::get_seed_roles() as $seed_rl ) {
				if ( ! in_array( $seed_rl['role_slug'], $existing_slugs, true ) ) {
					$wpdb->insert( $table, $seed_rl );
				}
			}
		}
		$rows  = $wpdb->get_results( "SELECT * FROM {$table} WHERE is_active = 1 ORDER BY is_system DESC, id ASC" );

		if ( empty( $rows ) ) {
			return array_map( static function ( array $s ): array {
				return [
					'id'           => 0,
					'slug'         => $s['role_slug'],
					'name'         => $s['role_name'],
					'scope_level'  => $s['scope_level'],
					'capabilities' => json_decode( (string) $s['capabilities_json'], true ) ?: self::DEFAULT_CAPABILITIES,
					'is_system'    => true,
				];
			}, self::get_seed_roles() );
		}

		return array_map( static function ( $r ): array {
			$caps = json_decode( (string) $r->capabilities_json, true );
			return [
				'id'           => (int) $r->id,
				'slug'         => (string) $r->role_slug,
				'name'         => (string) $r->role_name,
				'scope_level'  => (string) $r->scope_level,
				'capabilities' => wp_parse_args( is_array( $caps ) ? $caps : [], self::DEFAULT_CAPABILITIES ),
				'is_system'    => (bool) $r->is_system,
			];
		}, $rows );
	}

	public static function get_role_by_name( string $role_name ): ?array {
		$target = strtolower( trim( $role_name ) );
		foreach ( self::get_roles() as $rl ) {
			if ( strtolower( (string) $rl['name'] ) === $target || strtolower( (string) $rl['slug'] ) === $target ) {
				return $rl;
			}
		}
		return null;
	}

	/**
	 * Creates a custom role, or updates an existing one with the same slug/name.
	 *
	 * Built-in (is_system) roles can only be changed when $allow_system_overwrite is true, which is
	 * reserved for the WP Admin screen (manage_options). The portal REST endpoint never passes it, so
	 * a portal admin cannot silently rewrite a built-in role's tier or capabilities.
	 */
	public static function create_custom_role( array $input, array $actor, bool $allow_system_overwrite = false ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_roles';

		$name = sanitize_text_field( (string) ( $input['role_name'] ?? '' ) );
		if ( $name === '' ) {
			return [ 'error' => 'Role name is required.' ];
		}

		$slug  = sanitize_title( $name );
		$scope = in_array( (string) ( $input['scope_level'] ?? 'nation' ), [ 'nation', 'region', 'continent', 'global' ], true )
			? (string) $input['scope_level']
			: 'nation';

		$raw_caps = is_array( $input['capabilities'] ?? null ) ? $input['capabilities'] : [];
		$caps     = [];
		foreach ( self::DEFAULT_CAPABILITIES as $cap_key => $default_val ) {
			$caps[ $cap_key ] = isset( $raw_caps[ $cap_key ] ) ? (bool) $raw_caps[ $cap_key ] : $default_val;
		}
		$caps['can_view_portal'] = true;

		$existing = $wpdb->get_row( $wpdb->prepare( "SELECT id, is_system FROM {$table} WHERE role_slug = %s OR LOWER(role_name) = %s LIMIT 1", $slug, strtolower( $name ) ) );
		$exists   = $existing ? (int) $existing->id : 0;
		if ( $exists > 0 && ! empty( $existing->is_system ) && ! $allow_system_overwrite ) {
			RbacGuard::log_audit(
				(string) ( $actor['email'] ?? '' ),
				(string) ( $actor['name'] ?? '' ),
				(string) ( $actor['role'] ?? '' ),
				'ROLE_EDIT_DENIED',
				"Blocked an attempt to overwrite built-in role '{$name}' from the portal."
			);
			return [ 'error' => 'Built-in roles can only be changed in WP Admin → EEMTS → Roles & Users.' ];
		}
		if ( $exists > 0 ) {
			$wpdb->update(
				$table,
				[
					'scope_level'       => $scope,
					'capabilities_json' => wp_json_encode( $caps ),
					'is_active'         => 1,
				],
				[ 'id' => $exists ]
			);
			self::flush_roles_cache();
			RbacGuard::log_audit(
				(string) ( $actor['email'] ?? 'admin' ),
				(string) ( $actor['name'] ?? 'Admin' ),
				(string) ( $actor['role'] ?? 'System Administrator' ),
				'UPDATE_ROLE',
				"Updated role '{$name}' (tier: {$scope})."
			);
			return [ 'id' => $exists ];
		}

		$inserted = $wpdb->insert(
			$table,
			[
				'role_slug'         => $slug,
				'role_name'         => $name,
				'scope_level'       => $scope,
				'capabilities_json' => wp_json_encode( $caps ),
				'is_system'         => 0,
				'is_active'         => 1,
			],
			[ '%s', '%s', '%s', '%s', '%d', '%d' ]
		);

		if ( false === $inserted ) {
			return [ 'error' => 'Failed to save custom role.' ];
		}
		self::flush_roles_cache();

		RbacGuard::log_audit(
			(string) ( $actor['email'] ?? 'admin' ),
			(string) ( $actor['name'] ?? 'Admin' ),
			(string) ( $actor['role'] ?? 'System Administrator' ),
			'CREATE_ROLE',
			"Created custom role '{$name}' (tier: {$scope})."
		);

		return [ 'id' => (int) $wpdb->insert_id ];
	}


	public static function set_user_active_status( int $user_id, bool $active, array $actor ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_users';
		$row   = $wpdb->get_row( $wpdb->prepare( "SELECT id, email, full_name FROM {$table} WHERE id = %d LIMIT 1", $user_id ) );
		if ( ! $row ) {
			return [ 'error' => 'User not found.' ];
		}
		if ( ! $active && strtolower( (string) $row->email ) === strtolower( (string) ( $actor['email'] ?? '' ) ) ) {
			return [ 'error' => 'You cannot suspend your own active administrator account.' ];
		}
		$wpdb->update( $table, [ 'is_active' => $active ? 1 : 0 ], [ 'id' => $user_id ] );
		RbacGuard::flush_context_cache();
		if ( ! $active ) {
			SessionManager::revoke_sessions_for_email( (string) $row->email );
		}
		$act_code = $active ? 'REACTIVATE_USER' : 'SUSPEND_USER';
		RbacGuard::log_audit(
			(string) ( $actor['email'] ?? 'admin' ),
			(string) ( $actor['name'] ?? 'Admin' ),
			(string) ( $actor['role'] ?? 'System Administrator' ),
			$act_code,
			( $active ? 'Reactivated' : 'Suspended' ) . " portal access for {$row->email} ({$row->full_name})."
		);
		return [ 'success' => true ];
	}

	public static function admin_reset_user_totp( int $user_id, array $actor ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_users';
		$row   = $wpdb->get_row( $wpdb->prepare( "SELECT id, email, full_name FROM {$table} WHERE id = %d LIMIT 1", $user_id ) );
		if ( ! $row ) {
			return [ 'error' => 'User not found.' ];
		}
		$reset_ok = $wpdb->update(
			$table,
			[
				'totp_enabled'      => 0,
				'totp_secret'       => '',
				'totp_backup_codes' => null,
			],
			[ 'id' => $user_id ]
		);
		if ( false === $reset_ok ) {
			return [ 'error' => 'Failed to reset Authenticator App 2FA.' ];
		}
		delete_transient( 'eemts_totp_last_step_' . hash( 'sha256', strtolower( (string) $row->email ) ) );
		RbacGuard::log_audit(
			(string) ( $actor['email'] ?? 'admin' ),
			(string) ( $actor['name'] ?? 'Admin' ),
			(string) ( $actor['role'] ?? 'System Administrator' ),
			'ADMIN_RESET_2FA',
			"Reset Authenticator App 2FA for {$row->email} ({$row->full_name})."
		);
		return [ 'success' => true ];
	}

	public static function delete_custom_role( int $role_id, array $actor ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_roles';
		$row   = $wpdb->get_row( $wpdb->prepare( "SELECT id, role_name, is_system FROM {$table} WHERE id = %d LIMIT 1", $role_id ) );
		if ( ! $row ) {
			return [ 'error' => 'Role not found.' ];
		}
		if ( ! empty( $row->is_system ) ) {
			return [ 'error' => 'Built-in EE system roles cannot be deleted.' ];
		}
		$wpdb->delete( $table, [ 'id' => $role_id ], [ '%d' ] );
		self::flush_roles_cache();
		RbacGuard::log_audit(
			(string) ( $actor['email'] ?? 'admin' ),
			(string) ( $actor['name'] ?? 'Admin' ),
			(string) ( $actor['role'] ?? 'System Administrator' ),
			'DELETE_ROLE',
			"Deleted custom role '{$row->role_name}'."
		);
		return [ 'success' => true ];
	}

	public static function upsert_user( array $input, array $actor ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_users';

		$email    = strtolower( sanitize_email( (string) ( $input['email'] ?? '' ) ) );
		$name     = sanitize_text_field( (string) ( $input['full_name'] ?? '' ) );
		$raw_role = $input['roles'] ?? ( $input['role'] ?? 'Implementation Fieldworker (IFW)' );
		if ( is_array( $raw_role ) ) {
			$role_list = array_values( array_unique( array_filter( array_map( 'sanitize_text_field', $raw_role ) ) ) );
		} else {
			$role_list = array_values( array_unique( array_filter( array_map( 'trim', explode( ',', sanitize_text_field( (string) $raw_role ) ) ) ) ) );
		}
		$role = implode( ', ', $role_list );

		if ( ! is_email( $email ) || $name === '' || empty( $role_list ) ) {
			return [ 'error' => 'Full name, valid email, and at least one role are required.' ];
		}

		// Only defined roles may be granted: free-text role names previously conferred
		// admin / global powers through substring matching in RbacGuard.
		$canonical_roles = [];
		foreach ( $role_list as $r_item ) {
			$r_def = self::get_role_by_name( $r_item );
			if ( ! $r_def ) {
				return [ 'error' => "Unknown role '{$r_item}'. Create the role first or choose an existing role." ];
			}
			$canonical_roles[] = (string) $r_def['name'];
		}
		$role_list = array_values( array_unique( $canonical_roles ) );
		$role      = implode( ', ', $role_list );

		$parts      = preg_split( '/\s+/', trim( $name ), 2 );
		$first_name = sanitize_text_field( (string) ( $input['first_name'] ?? ( $parts[0] ?? '' ) ) );
		$last_name  = sanitize_text_field( (string) ( $input['last_name'] ?? ( $parts[1] ?? '' ) ) );

		$scope_items = is_array( $input['jurisdiction_scope'] ?? null )
			? array_values( array_filter( array_map( 'sanitize_text_field', $input['jurisdiction_scope'] ) ) )
			: array_values( array_filter( array_map( 'trim', explode( ',', sanitize_text_field( (string) ( $input['jurisdiction_scope'] ?? 'All' ) ) ) ) ) );

		if ( empty( $scope_items ) ) {
			$scope_items = [ 'All' ];
		}

		$prog_raw = $input['program_ids'] ?? 'ALL';
		if ( is_array( $prog_raw ) ) {
			$prog_clean      = array_values( array_filter( array_map( 'intval', $prog_raw ), static function ( int $v ): bool {
				return $v > 0;
			} ) );
			$program_ids_val = empty( $prog_clean ) ? 'ALL' : wp_json_encode( $prog_clean );
		} else {
			$program_ids_val = ( strtoupper( trim( (string) $prog_raw ) ) === 'ALL' || trim( (string) $prog_raw ) === '' )
				? 'ALL'
				: wp_json_encode( array_values( array_filter( array_map( 'intval', explode( ',', (string) $prog_raw ) ) ) ) );
		}

		$has_comms_role = false;
		foreach ( $role_list as $r_item ) {
			$r_def = self::get_role_by_name( $r_item );
			if ( ( ! empty( $r_def['capabilities']['can_archive_stories'] ) ) || stripos( $r_item, 'comm' ) !== false ) {
				$has_comms_role = true;
				break;
			}
		}
		$is_comms = isset( $input['is_comms'] )
			? (int) (bool) $input['is_comms']
			: ( $has_comms_role ? 1 : 0 );

		$wp_user = get_user_by( 'email', $email );
		$record  = [
			'wp_user_id'         => $wp_user ? (int) $wp_user->ID : null,
			'full_name'          => $name,
			'first_name'         => $first_name,
			'last_name'          => $last_name,
			'email'              => $email,
			'role'               => $role,
			'jurisdiction_scope' => implode( ', ', $scope_items ),
			'program_ids'        => $program_ids_val,
			'is_comms'           => $is_comms,
			'is_active'          => 1,
		];

		$existing_row          = $wpdb->get_row( $wpdb->prepare( "SELECT id, is_active FROM {$table} WHERE email = %s LIMIT 1", $email ) );
		$is_new_or_reactivated = ( ! $existing_row || (int) $existing_row->is_active === 0 );

		if ( $existing_row ) {
			$wpdb->update( $table, $record, [ 'id' => (int) $existing_row->id ] );
			$user_id = (int) $existing_row->id;
			$action  = 'UPDATE_USER';
		} else {
			$ok = $wpdb->insert( $table, $record );
			if ( false === $ok ) {
				return [ 'error' => 'Failed to save user access.' ];
			}
			$user_id = (int) $wpdb->insert_id;
			$action  = 'CREATE_USER';
		}
		RbacGuard::flush_context_cache();

		RbacGuard::log_audit(
			(string) ( $actor['email'] ?? 'admin' ),
			(string) ( $actor['name'] ?? 'Admin' ),
			(string) ( $actor['role'] ?? 'System Administrator' ),
			$action,
			"Saved user {$email} ({$name}) as '{$role}' for scope [" . implode( ', ', $scope_items ) . '].'
		);

		// Automatically send Welcome Email on new/reactivated access or when explicitly requested
		$should_notify = isset( $input['send_welcome_email'] )
			? (bool) $input['send_welcome_email']
			: $is_new_or_reactivated;

		$welcome_sent  = false;
		$welcome_error = '';

		if ( $should_notify ) {
			$resolved   = self::resolve_scope_labels( $scope_items );
			$setup_url  = SessionManager::issue_first_time_setup_link( $email );
			$tpl        = EmailTemplate::build_welcome_email(
				$name,
				$role,
				$resolved['nation'],
				$resolved['continent'],
				$setup_url
			);
			$mail_res = SmtpMailer::send( $email, $tpl['subject'], $tpl['html'], false, 'welcome', $tpl['text'] );
			$welcome_sent  = ! empty( $mail_res['sent'] );
			$welcome_error = (string) ( $mail_res['error'] ?? '' );

			RbacGuard::log_audit(
				(string) ( $actor['email'] ?? 'admin' ),
				(string) ( $actor['name'] ?? 'Admin' ),
				(string) ( $actor['role'] ?? 'System Administrator' ),
				$welcome_sent ? 'WELCOME_EMAIL_SENT' : 'WELCOME_EMAIL_FAILED',
				$welcome_sent
					? "Sent automated welcome email to {$email}."
					: "Failed to send welcome email to {$email}: {$welcome_error}"
			);
		}

		return [
			'id'                  => $user_id,
			'welcome_email_sent'  => $welcome_sent,
			'welcome_email_error' => $welcome_error,
		];
	}

	/**
	 * Fetches or updates an authenticated user's self-service profile.
	 */
	public static function get_profile( string $email, array $ctx ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_users';
		$row   = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE email = %s LIMIT 1", strtolower( trim( $email ) ) ) );

		$full = $row && ! empty( $row->full_name ) ? (string) $row->full_name : (string) ( $ctx['name'] ?? '' );
		$bits = preg_split( '/\s+/', trim( $full ), 2 );

		return [
			'email'            => strtolower( trim( $email ) ),
			'fullName'         => $full,
			'firstName'        => $row && ! empty( $row->first_name ) ? (string) $row->first_name : ( $bits[0] ?? '' ),
			'lastName'         => $row && ! empty( $row->last_name ) ? (string) $row->last_name : ( $bits[1] ?? '' ),
			'role'             => $row && ! empty( $row->role ) ? (string) $row->role : (string) ( $ctx['role'] ?? 'Leader' ),
			'nation'           => $row ? (string) $row->nation : '',
			'phoneCountryCode' => $row && ! empty( $row->phone_country_code ) ? (string) $row->phone_country_code : '+256',
			'phoneNumber'      => $row ? (string) $row->phone_number : '',
			'avatarUrl'        => $row ? (string) $row->avatar_url : '',
		];
	}

	public static function save_profile( string $email, array $input, array $ctx ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_users';
		$clean = strtolower( trim( $email ) );

		$first = sanitize_text_field( (string) ( $input['firstName'] ?? '' ) );
		$last  = sanitize_text_field( (string) ( $input['lastName'] ?? '' ) );
		$full  = trim( $first . ' ' . $last );
		if ( $full === '' ) {
			return [ 'error' => 'First name and last name are required.' ];
		}

		$nation     = sanitize_text_field( (string) ( $input['nation'] ?? '' ) );
		$dial       = sanitize_text_field( (string) ( $input['phoneCountryCode'] ?? '' ) );
		$phone      = sanitize_text_field( (string) ( $input['phoneNumber'] ?? '' ) );
		$avatar_url = isset( $input['avatarUrl'] ) ? esc_url_raw( (string) $input['avatarUrl'] ) : null;

		$existing = $wpdb->get_row( $wpdb->prepare( "SELECT id, avatar_url FROM {$table} WHERE email = %s LIMIT 1", $clean ) );
		$data     = [
			'full_name'          => $full,
			'first_name'         => $first,
			'last_name'          => $last,
			'nation'             => $nation,
			'phone_country_code' => $dial,
			'phone_number'       => $phone,
		];
		if ( null !== $avatar_url && $avatar_url !== '' ) {
			$data['avatar_url'] = $avatar_url;
		}

		if ( $existing ) {
			$wpdb->update( $table, $data, [ 'id' => (int) $existing->id ] );
		} else {
			$data['email']              = $clean;
			$data['role']               = (string) ( $ctx['role'] ?? 'Leader' );
			$data['jurisdiction_scope'] = ! empty( $ctx['isGlobal'] ) ? 'All' : implode( ', ', (array) ( $ctx['editableNations'] ?? [] ) );
			$data['program_ids']        = 'ALL';
			$data['is_active']          = 1;
			$wpdb->insert( $table, $data );
		}

		RbacGuard::log_audit( $clean, $full, (string) ( $ctx['role'] ?? 'Leader' ), 'UPDATE_PROFILE', "Updated personal profile ({$full}, {$nation})." );
		return self::get_profile( $clean, $ctx );
	}


	/**
	 * Determines whether an authorized email is accessing EEMTS for the first time or returning.
	 *
	 * @return array{isFirstAccess: bool, loginCount: int, lastLoginAt: string}
	 */
	public static function get_login_status( string $email ): array {
		global $wpdb;
		$clean   = strtolower( trim( $email ) );
		$u_table = $wpdb->prefix . 'eemts_users';
		$a_table = $wpdb->prefix . 'eemts_audit_logs';

		$row   = $wpdb->get_row( $wpdb->prepare( "SELECT login_count, last_login_at FROM {$u_table} WHERE email = %s LIMIT 1", $clean ) );
		$count = $row ? (int) $row->login_count : 0;
		$last  = $row && ! empty( $row->last_login_at ) ? (string) $row->last_login_at : '';

		// Check verified sign-ins in audit logs (covers Nation ND/Comms & WP Admin users)
		if ( $count === 0 ) {
			$audit_row = $wpdb->get_row(
				$wpdb->prepare( "SELECT COUNT(id) AS cnt, MAX(logged_at) AS last_at FROM {$a_table} WHERE user_email = %s AND action_type IN ('OTP_LOGIN', 'EXTERNAL_LOGIN')", $clean )
			);
			$audit_cnt = $audit_row ? (int) $audit_row->cnt : 0;
			if ( $audit_cnt > 0 ) {
				$count = $audit_cnt;
				if ( '' === $last && ! empty( $audit_row->last_at ) ) {
					$last = (string) $audit_row->last_at;
				}
			}
		}

		return [
			'isFirstAccess' => $count === 0,
			'loginCount'    => $count,
			'lastLoginAt'   => $last,
		];
	}

	/**
	 * Increments login_count and updates last_login_at upon verified OTP sign-in.
	 */
	public static function record_login( string $email, array $ctx ): void {
		global $wpdb;
		$clean   = strtolower( trim( $email ) );
		$u_table = $wpdb->prefix . 'eemts_users';
		$now     = current_time( 'mysql' );

		$existing = $wpdb->get_row( $wpdb->prepare( "SELECT id, login_count FROM {$u_table} WHERE email = %s LIMIT 1", $clean ) );
		if ( $existing ) {
			$wpdb->query(
				$wpdb->prepare(
					"UPDATE {$u_table}
					 SET login_count = login_count + 1,
					     last_login_at = %s,
					     email_verified_at = COALESCE(email_verified_at, %s)
					 WHERE id = %d",
					$now,
					$now,
					(int) $existing->id
				)
			);
		} else {
			$name  = (string) ( $ctx['name'] ?? '' );
			$parts = preg_split( '/\s+/', trim( $name ), 2 );
			$wpdb->insert(
				$u_table,
				[
					'full_name'          => $name ?: $clean,
					'first_name'         => $parts[0] ?? '',
					'last_name'          => $parts[1] ?? '',
					'email'              => $clean,
					'role'               => (string) ( $ctx['role'] ?? 'Leader' ),
					'jurisdiction_scope' => ! empty( $ctx['isGlobal'] ) ? 'All' : implode( ', ', (array) ( $ctx['editableNations'] ?? [] ) ),
					'program_ids'        => 'ALL',
					'is_comms'           => ! empty( $ctx['isComms'] ) ? 1 : 0,
					'is_active'          => 1,
					'login_count'        => 1,
					'last_login_at'      => $now,
				]
			);
		}
	}


	/**
	 * Resolves a user's jurisdiction scope items into clean Nation/Scope and Continent labels
	 * for the automated welcome email.
	 *
	 * @param array<int, string> $scope_items
	 * @return array{nation: string, continent: string}
	 */
	public static function resolve_scope_labels( array $scope_items ): array {
		$clean = array_values( array_filter( array_map( 'trim', $scope_items ) ) );
		if ( empty( $clean ) ) {
			return [ 'nation' => 'Global (All Nations)', 'continent' => 'All Continents' ];
		}

		foreach ( $clean as $item ) {
			$low = strtolower( $item );
			if ( in_array( $low, [ 'all', 'global', 'all continents', 'all global' ], true ) ) {
				return [ 'nation' => 'Global (All Nations)', 'continent' => 'All Continents' ];
			}
		}

		$tree            = JurisdictionManager::get_four_tier_tree();
		$nation_to_cont  = [];
		$region_to_cont  = [];
		$continent_names = [];

		foreach ( (array) ( $tree['continents'] ?? [] ) as $c ) {
			$cname = (string) ( $c['name'] ?? '' );
			if ( $cname === '' ) {
				continue;
			}
			$continent_names[ strtolower( $cname ) ] = $cname;
			foreach ( (array) ( $c['regions'] ?? [] ) as $r ) {
				$rname = (string) ( $r['name'] ?? '' );
				if ( $rname !== '' ) {
					$region_to_cont[ strtolower( $rname ) ] = $cname;
				}
				foreach ( (array) ( $r['nations'] ?? [] ) as $n ) {
					$nname = (string) ( $n['name'] ?? '' );
					if ( $nname !== '' ) {
						$nation_to_cont[ strtolower( $nname ) ] = $cname;
					}
				}
			}
		}

		$matched_nations    = [];
		$matched_continents = [];

		foreach ( $clean as $item ) {
			$low = strtolower( $item );
			if ( isset( $nation_to_cont[ $low ] ) ) {
				$matched_nations[]    = $item;
				$matched_continents[] = $nation_to_cont[ $low ];
			} elseif ( isset( $region_to_cont[ $low ] ) ) {
				$matched_nations[]    = $item . ' Region';
				$matched_continents[] = $region_to_cont[ $low ];
			} elseif ( isset( $continent_names[ $low ] ) ) {
				$matched_nations[]    = 'All Nations in ' . $continent_names[ $low ];
				$matched_continents[] = $continent_names[ $low ];
			} else {
				$matched_nations[] = $item;
			}
		}

		$matched_nations    = array_values( array_unique( $matched_nations ) );
		$matched_continents = array_values( array_unique( $matched_continents ) );

		return [
			'nation'    => ! empty( $matched_nations ) ? implode( ', ', $matched_nations ) : implode( ', ', $clean ),
			'continent' => ! empty( $matched_continents ) ? implode( ', ', $matched_continents ) : 'Global',
		];
	}

	public static function deactivate_user( int $user_id, array $actor ): bool {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_users';
		$row   = $wpdb->get_row( $wpdb->prepare( "SELECT email, full_name FROM {$table} WHERE id = %d", $user_id ) );
		if ( ! $row ) {
			return false;
		}
		$wpdb->update( $table, [ 'is_active' => 0 ], [ 'id' => $user_id ], [ '%d' ], [ '%d' ] );
		RbacGuard::flush_context_cache();
		SessionManager::revoke_sessions_for_email( (string) $row->email );
		RbacGuard::log_audit(
			(string) ( $actor['email'] ?? 'admin' ),
			(string) ( $actor['name'] ?? 'Admin' ),
			(string) ( $actor['role'] ?? 'System Administrator' ),
			'DELETE_USER',
			"Revoked access for {$row->email} ({$row->full_name})."
		);
		return true;
	}


	public static function get_auth_profile( string $email ): array {
		global $wpdb;
		$clean   = strtolower( trim( $email ) );
		$u_table = $wpdb->prefix . 'eemts_users';
		$p_table = $wpdb->prefix . 'eemts_user_passkeys';
		$row     = $wpdb->get_row( $wpdb->prepare( "SELECT id, pin_hash, email_verified_at, totp_enabled, login_count FROM {$u_table} WHERE email = %s LIMIT 1", $clean ) );
		$status  = self::get_login_status( $clean );
		$pk_cnt  = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$p_table} WHERE user_email = %s AND public_key IS NOT NULL AND public_key <> ''", $clean ) );
		return [
			'hasPin'          => $row && ! empty( $row->pin_hash ),
			'isEmailVerified' => ( $row && ! empty( $row->email_verified_at ) ) || ! $status['isFirstAccess'],
			'isFirstAccess'   => (bool) $status['isFirstAccess'],
			'hasPasskey'      => $pk_cnt > 0,
			'totpEnabled'     => $row && ! empty( $row->totp_enabled ),
		];
	}

	public static function set_user_pin( string $email, string $pin, array $ctx = [] ): array {
		global $wpdb;
		$clean  = strtolower( trim( $email ) );
		$digits = preg_replace( '/\D/', '', $pin );
		if ( strlen( $digits ) !== 4 ) {
			return [ 'error' => 'Your Login PIN must be exactly 4 digits.' ];
		}
		$weak_pins = [ '0000', '1111', '2222', '3333', '4444', '5555', '6666', '7777', '8888', '9999', '1234', '4321', '0123', '2580' ];
		if ( in_array( $digits, $weak_pins, true ) ) {
			return [ 'error' => 'Please choose a stronger 4-digit PIN (avoid repeated digits or simple sequences like 1234).' ];
		}
		$u_table = $wpdb->prefix . 'eemts_users';
		$now     = current_time( 'mysql' );
		$hash    = password_hash( $digits, PASSWORD_DEFAULT );
		$row     = $wpdb->get_row( $wpdb->prepare( "SELECT id FROM {$u_table} WHERE email = %s LIMIT 1", $clean ) );
		if ( $row ) {
			$wpdb->update(
				$u_table,
				[
					'pin_hash'          => $hash,
					'pin_updated_at'    => $now,
					'email_verified_at' => $now,
				],
				[ 'id' => (int) $row->id ]
			);
		} else {
			$name  = sanitize_text_field( (string) ( $ctx['name'] ?? $clean ) );
			$parts = preg_split( '/\s+/', trim( $name ), 2 );
			$wpdb->insert(
				$u_table,
				[
					'full_name'          => $name,
					'first_name'         => $parts[0] ?? '',
					'last_name'          => $parts[1] ?? '',
					'email'              => $clean,
					'role'               => sanitize_text_field( (string) ( $ctx['role'] ?? 'Leader' ) ),
					'jurisdiction_scope' => sanitize_text_field( (string) ( $ctx['userNation'] ?? 'All' ) ),
					'is_active'          => 1,
					'pin_hash'           => $hash,
					'pin_updated_at'     => $now,
					'email_verified_at'  => $now,
				]
			);
		}
		return [ 'success' => true ];
	}

	public static function verify_user_pin( string $email, string $pin ): bool {
		global $wpdb;
		$clean  = strtolower( trim( $email ) );
		$digits = preg_replace( '/\D/', '', $pin );
		if ( strlen( $digits ) !== 4 ) {
			return false;
		}
		$u_table = $wpdb->prefix . 'eemts_users';
		$hash    = (string) $wpdb->get_var( $wpdb->prepare( "SELECT pin_hash FROM {$u_table} WHERE email = %s AND is_active = 1 LIMIT 1", $clean ) );
		return '' !== $hash && password_verify( $digits, $hash );
	}

	private static function current_client_network_sig(): array {
		$raw_ip = SessionManager::client_ip();
		$subnet = $raw_ip;
		if ( filter_var( $raw_ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 ) ) {
			$parts  = explode( '.', $raw_ip );
			$subnet = $parts[0] . '.' . $parts[1] . '.' . $parts[2] . '.0/24';
		} elseif ( filter_var( $raw_ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6 ) ) {
			$subnet = substr( $raw_ip, 0, 14 ) . '::/48';
		}
		$ua      = sanitize_text_field( wp_unslash( (string) ( $_SERVER['HTTP_USER_AGENT'] ?? '' ) ) );
		$ua_hash = '' !== $ua ? hash( 'sha256', $ua ) : '';
		return [
			'ip'     => $raw_ip,
			'subnet' => $subnet,
			'uaHash' => $ua_hash,
		];
	}

	public static function list_passkey_credential_ids( string $email ): array {
		global $wpdb;
		$clean   = strtolower( trim( $email ) );
		$p_table = $wpdb->prefix . 'eemts_user_passkeys';
		if ( '' === $clean ) {
			return [];
		}
		$rows = $wpdb->get_col( $wpdb->prepare( "SELECT credential_id FROM {$p_table} WHERE user_email = %s AND public_key IS NOT NULL AND public_key <> '' ORDER BY last_used_at DESC, id DESC LIMIT 10", $clean ) ) ?: [];
		return array_values( array_filter( array_map( 'strval', $rows ) ) );
	}

	/**
	 * Stores a WebAuthn credential whose registration was verified by
	 * SessionManager::verify_webauthn_registration(). A credential ID already bound to a
	 * different account is never re-bound.
	 */
	public static function save_user_passkey( string $email, string $credential_id, string $public_key_pem, int $alg, int $sign_count, string $device_label = 'Biometric Device' ): bool {
		global $wpdb;
		$clean   = strtolower( trim( $email ) );
		$p_table = $wpdb->prefix . 'eemts_user_passkeys';
		$cred    = sanitize_text_field( $credential_id );
		if ( '' === $clean || '' === $cred || '' === $public_key_pem ) {
			return false;
		}
		$net      = self::current_client_network_sig();
		$existing = $wpdb->get_row( $wpdb->prepare( "SELECT id, user_email FROM {$p_table} WHERE credential_id = %s LIMIT 1", $cred ) );
		if ( $existing ) {
			if ( strtolower( (string) $existing->user_email ) !== $clean ) {
				return false;
			}
			return false !== $wpdb->update(
				$p_table,
				[
					'public_key'     => $public_key_pem,
					'public_key_alg' => $alg,
					'sign_count'     => max( 0, $sign_count ),
					'device_label'   => sanitize_text_field( $device_label ?: 'Biometric Device' ),
					'last_used_at'   => current_time( 'mysql' ),
					'last_ip'        => $net['ip'],
					'last_ua_hash'   => $net['uaHash'],
				],
				[ 'id' => (int) $existing->id ]
			);
		}
		return false !== $wpdb->insert(
			$p_table,
			[
				'user_email'     => $clean,
				'credential_id'  => $cred,
				'public_key'     => $public_key_pem,
				'public_key_alg' => $alg,
				'sign_count'     => max( 0, $sign_count ),
				'device_label'   => sanitize_text_field( $device_label ?: 'Biometric Device' ),
				'last_ip'        => $net['ip'],
				'last_ua_hash'   => $net['uaHash'],
				'created_at'     => current_time( 'mysql' ),
				'last_used_at'   => current_time( 'mysql' ),
			]
		);
	}

	/**
	 * Returns the stored key material for a credential ID (or null).
	 *
	 * @return array<string, mixed>|null
	 */
	public static function get_passkey_key( string $credential_id ): ?array {
		global $wpdb;
		$p_table = $wpdb->prefix . 'eemts_user_passkeys';
		$row     = $wpdb->get_row(
			$wpdb->prepare( "SELECT id, user_email, public_key, public_key_alg, sign_count FROM {$p_table} WHERE credential_id = %s LIMIT 1", sanitize_text_field( $credential_id ) ),
			ARRAY_A
		);
		if ( ! is_array( $row ) || empty( $row['user_email'] ) ) {
			return null;
		}
		return [
			'id'         => (int) $row['id'],
			'user_email' => strtolower( (string) $row['user_email'] ),
			'public_key' => (string) ( $row['public_key'] ?? '' ),
			'alg'        => (int) ( $row['public_key_alg'] ?? 0 ),
			'sign_count' => (int) ( $row['sign_count'] ?? 0 ),
		];
	}

	/**
	 * Post-signature risk evaluation (network / browser / staleness discrepancy) and usage bookkeeping.
	 * Call only after the assertion signature has been verified.
	 */
	public static function evaluate_passkey_assertion( string $credential_id, string $expected_email = '', int $new_sign_count = 0 ): array {
		global $wpdb;
		$p_table = $wpdb->prefix . 'eemts_user_passkeys';
		$row     = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$p_table} WHERE credential_id = %s LIMIT 1", $credential_id ) );
		if ( ! $row || empty( $row->user_email ) ) {
			return [ 'email' => '', 'discrepancy' => false, 'reasons' => [] ];
		}
		$matched = strtolower( trim( (string) $row->user_email ) );
		if ( '' !== $expected_email && strtolower( trim( $expected_email ) ) !== $matched ) {
			return [ 'email' => '', 'discrepancy' => false, 'reasons' => [] ];
		}

		$net     = self::current_client_network_sig();
		$reasons = [];

		// 1. Check /24 IPv4 subnet (or IPv6 /48) shift
		$prev_ip = trim( (string) ( $row->last_ip ?? '' ) );
		if ( '' !== $prev_ip && '' !== $net['ip'] ) {
			$prev_sub = $prev_ip;
			if ( filter_var( $prev_ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 ) ) {
				$pp       = explode( '.', $prev_ip );
				$prev_sub = $pp[0] . '.' . $pp[1] . '.' . $pp[2] . '.0/24';
			} elseif ( filter_var( $prev_ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6 ) ) {
				$prev_sub = substr( $prev_ip, 0, 14 ) . '::/48';
			}
			if ( $prev_sub !== $net['subnet'] ) {
				$reasons[] = 'new_network_subnet';
			}
		}

		// 2. Check User-Agent signature mismatch
		$prev_ua = trim( (string) ( $row->last_ua_hash ?? '' ) );
		if ( '' !== $prev_ua && '' !== $net['uaHash'] && ! hash_equals( $prev_ua, $net['uaHash'] ) ) {
			$reasons[] = 'new_browser_signature';
		}

		// 3. Check > 30 days inactivity on this biometric passkey
		$last_used = trim( (string) ( $row->last_used_at ?? '' ) );
		if ( '' !== $last_used ) {
			$ts = strtotime( $last_used );
			if ( false !== $ts && ( current_time( 'timestamp' ) - $ts ) > 2592000 ) {
				$reasons[] = 'stale_passkey_30d';
			}
		}

		$wpdb->update(
			$p_table,
			[
				'last_used_at' => current_time( 'mysql' ),
				'last_ip'      => $net['ip'],
				'last_ua_hash' => $net['uaHash'],
				'sign_count'   => max( (int) ( $row->sign_count ?? 0 ), $new_sign_count ),
			],
			[ 'id' => (int) $row->id ]
		);

		return [
			'email'       => $matched,
			'discrepancy' => ! empty( $reasons ),
			'reasons'     => $reasons,
		];
	}

	public static function generate_totp_secret( int $length = 20 ): string {
		$alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
		$bytes    = random_bytes( $length );
		$secret   = '';
		for ( $i = 0; $i < $length; $i++ ) {
			$secret .= $alphabet[ ord( $bytes[ $i ] ) & 31 ];
		}
		return $secret;
	}

	private static function base32_decode_secret( string $secret ): string {
		$alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
		$clean    = (string) preg_replace( '/[^A-Z2-7]/', '', strtoupper( $secret ) );
		$bits     = '';
		$out      = '';
		$len      = strlen( $clean );
		for ( $i = 0; $i < $len; $i++ ) {
			$val = strpos( $alphabet, $clean[ $i ] );
			if ( false === $val ) {
				continue;
			}
			$bits .= str_pad( decbin( $val ), 5, '0', STR_PAD_LEFT );
		}
		foreach ( str_split( $bits, 8 ) as $byte ) {
			if ( strlen( $byte ) === 8 ) {
				$out .= chr( bindec( $byte ) );
			}
		}
		return $out;
	}

	public static function verify_totp_code( string $secret, string $code, int $window = 1 ): bool {
		$digits = preg_replace( '/\D/', '', $code );
		if ( strlen( $digits ) !== 6 || '' === trim( $secret ) ) {
			return false;
		}
		$key       = self::base32_decode_secret( $secret );
		$time_step = (int) floor( time() / 30 );
		for ( $offset = -$window; $offset <= $window; $offset++ ) {
			$counter = pack( 'N*', 0 ) . pack( 'N*', $time_step + $offset );
			$hash    = hash_hmac( 'sha1', $counter, $key, true );
			$pos     = ord( $hash[19] ) & 0x0F;
			$binary  = ( ( ord( $hash[ $pos ] ) & 0x7F ) << 24 )
				| ( ( ord( $hash[ $pos + 1 ] ) & 0xFF ) << 16 )
				| ( ( ord( $hash[ $pos + 2 ] ) & 0xFF ) << 8 )
				| ( ord( $hash[ $pos + 3 ] ) & 0xFF );
			$otp     = str_pad( (string) ( $binary % 1000000 ), 6, '0', STR_PAD_LEFT );
			if ( hash_equals( $otp, $digits ) ) {
				return true;
			}
		}
		return false;
	}

	public static function verify_totp_code_step( string $secret, string $code, int $window = 1, ?int $timestamp = null ): ?int {
		$digits = preg_replace( '/\D/', '', $code );
		if ( strlen( $digits ) !== 6 || '' === trim( $secret ) ) {
			return null;
		}
		$key       = self::base32_decode_secret( $secret );
		$now_ts    = null !== $timestamp ? $timestamp : time();
		$time_step = (int) floor( $now_ts / 30 );
		for ( $offset = -$window; $offset <= $window; $offset++ ) {
			$step    = $time_step + $offset;
			$counter = pack( 'N*', 0 ) . pack( 'N*', $step );
			$hash    = hash_hmac( 'sha1', $counter, $key, true );
			$pos     = ord( $hash[19] ) & 0x0F;
			$binary  = ( ( ord( $hash[ $pos ] ) & 0x7F ) << 24 )
				| ( ( ord( $hash[ $pos + 1 ] ) & 0xFF ) << 16 )
				| ( ( ord( $hash[ $pos + 2 ] ) & 0xFF ) << 8 )
				| ( ord( $hash[ $pos + 3 ] ) & 0xFF );
			$otp     = str_pad( (string) ( $binary % 1000000 ), 6, '0', STR_PAD_LEFT );
			if ( hash_equals( $otp, $digits ) ) {
				return $step;
			}
		}
		return null;
	}

	public static function set_user_totp( string $email, string $secret, bool $enabled ): array {
		global $wpdb;
		$clean   = strtolower( trim( $email ) );
		$u_table = $wpdb->prefix . 'eemts_users';

		$plain_codes  = [];
		$hashed_codes = [];
		if ( $enabled ) {
			for ( $i = 0; $i < 8; $i++ ) {
				$raw_c          = strtoupper( bin2hex( random_bytes( 4 ) ) );
				$fmt_c          = substr( $raw_c, 0, 4 ) . '-' . substr( $raw_c, 4, 4 );
				$plain_codes[]  = $fmt_c;
				$hashed_codes[] = password_hash( str_replace( '-', '', $fmt_c ), PASSWORD_DEFAULT );
			}
		}

		$ok = false !== $wpdb->update(
			$u_table,
			[
				'totp_secret'       => $enabled ? \EEMTS\Security\Crypto::encrypt( sanitize_text_field( $secret ) ) : '',
				'totp_enabled'      => $enabled ? 1 : 0,
				'totp_backup_codes' => $enabled ? wp_json_encode( $hashed_codes ) : null,
			],
			[ 'email' => $clean ]
		);
		delete_transient( 'eemts_totp_last_step_' . hash( 'sha256', $clean ) );
		return [
			'success'     => $ok,
			'backupCodes' => $plain_codes,
		];
	}

	public static function verify_user_totp( string $email, string $code ): bool {
		global $wpdb;
		$clean   = strtolower( trim( $email ) );
		$u_table = $wpdb->prefix . 'eemts_users';
		$row     = $wpdb->get_row( $wpdb->prepare( "SELECT id, totp_secret, totp_enabled, totp_backup_codes FROM {$u_table} WHERE email = %s AND is_active = 1 LIMIT 1", $clean ) );
		if ( ! $row || empty( $row->totp_enabled ) || empty( $row->totp_secret ) ) {
			return false;
		}

		$secret_plain = \EEMTS\Security\Crypto::decrypt( (string) $row->totp_secret );
		if ( '' === $secret_plain ) {
			return false;
		}
		$matched_step = self::verify_totp_code_step( $secret_plain, $code, 2 );
		if ( null !== $matched_step ) {
			$replay_key = 'eemts_totp_last_step_' . hash( 'sha256', $clean );
			$last_step  = (int) get_transient( $replay_key );
			if ( $last_step > 0 && $matched_step <= $last_step ) {
				return false;
			}
			set_transient( $replay_key, $matched_step, 120 );
			return true;
		}

		$clean_backup = strtoupper( preg_replace( '/[^A-Za-z0-9]/', '', $code ) );
		if ( strlen( $clean_backup ) === 8 && ! empty( $row->totp_backup_codes ) ) {
			$hashes = json_decode( (string) $row->totp_backup_codes, true );
			if ( is_array( $hashes ) ) {
				foreach ( $hashes as $idx => $h_val ) {
					if ( is_string( $h_val ) && password_verify( $clean_backup, $h_val ) ) {
						unset( $hashes[ $idx ] );
						$wpdb->update(
							$u_table,
							[ 'totp_backup_codes' => wp_json_encode( array_values( $hashes ) ) ],
							[ 'id' => (int) $row->id ]
						);
						return true;
					}
				}
			}
		}

		return false;
	}

	public static function list_user_passkeys( string $email ): array {
		global $wpdb;
		$clean   = strtolower( trim( $email ) );
		$p_table = $wpdb->prefix . 'eemts_user_passkeys';
		$rows = $wpdb->get_results(
			$wpdb->prepare( "SELECT id, credential_id, device_label, created_at, last_used_at FROM {$p_table} WHERE user_email = %s ORDER BY id DESC", $clean ),
			ARRAY_A
		) ?: [];
		return array_map( static function ( array $r ): array {
			return [
				'id'           => (int) $r['id'],
				'credentialId' => (string) $r['credential_id'],
				'deviceLabel'  => (string) ( $r['device_label'] ?: 'Biometric Device' ),
				'createdAt'    => (string) ( $r['created_at'] ?? '' ),
				'lastUsedAt'   => (string) ( $r['last_used_at'] ?? '' ),
			];
		}, $rows );
	}

	public static function revoke_user_passkey( string $email, int $passkey_id ): bool {
		global $wpdb;
		$clean   = strtolower( trim( $email ) );
		$p_table = $wpdb->prefix . 'eemts_user_passkeys';
		return false !== $wpdb->delete( $p_table, [ 'id' => $passkey_id, 'user_email' => $clean ], [ '%d', '%s' ] );
	}

	/**
	 * Normalizes a preference boolean from JSON or form-encoded values.
	 *
	 * @param mixed $val
	 */
	private static function pref_bool( $val ): bool {
		if ( is_bool( $val ) ) {
			return $val;
		}
		if ( is_string( $val ) ) {
			$low = strtolower( trim( $val ) );
			if ( in_array( $low, [ '', '0', 'false', 'off', 'no' ], true ) ) {
				return false;
			}
			if ( in_array( $low, [ '1', 'true', 'on', 'yes' ], true ) ) {
				return true;
			}
		}
		return (bool) $val;
	}

	/**
	 * @return array{landingScopeMode: string, notifyMilestones: bool, notifyDigest: bool, pushMilestones: bool, pushRestocks: bool, pushOverdue: bool, pushWeeklyDigest: bool}
	 */
	public static function get_user_preferences( string $email ): array {
		$key  = 'eemts_uprefs_' . hash( 'sha256', strtolower( trim( $email ) ) );
		$vals = function_exists( 'get_option' ) ? get_option( $key, [] ) : [];
		if ( ! is_array( $vals ) ) {
			$vals = [];
		}
		return [
			'landingScopeMode' => (string) ( $vals['landingScopeMode'] ?? 'remember' ),
			'notifyMilestones' => ! isset( $vals['notifyMilestones'] ) || self::pref_bool( $vals['notifyMilestones'] ),
			'notifyDigest'     => ! isset( $vals['notifyDigest'] ) || self::pref_bool( $vals['notifyDigest'] ),
			'pushMilestones'   => ! isset( $vals['pushMilestones'] ) || self::pref_bool( $vals['pushMilestones'] ),
			'pushRestocks'     => ! isset( $vals['pushRestocks'] ) || self::pref_bool( $vals['pushRestocks'] ),
			'pushOverdue'      => ! isset( $vals['pushOverdue'] ) || self::pref_bool( $vals['pushOverdue'] ),
			'pushWeeklyDigest' => ! isset( $vals['pushWeeklyDigest'] ) || self::pref_bool( $vals['pushWeeklyDigest'] ),
		];
	}

	/**
	 * @param array<string, mixed> $prefs
	 * @return array{landingScopeMode: string, notifyMilestones: bool, notifyDigest: bool, pushMilestones: bool, pushRestocks: bool, pushOverdue: bool, pushWeeklyDigest: bool}
	 */
	public static function save_user_preferences( string $email, array $prefs ): array {
		$clean = strtolower( trim( $email ) );
		$curr  = self::get_user_preferences( $clean );
		$next  = [
			'landingScopeMode' => in_array( (string) ( $prefs['landingScopeMode'] ?? '' ), [ 'remember', 'highest' ], true )
				? (string) $prefs['landingScopeMode']
				: $curr['landingScopeMode'],
			'notifyMilestones' => array_key_exists( 'notifyMilestones', $prefs ) ? self::pref_bool( $prefs['notifyMilestones'] ) : $curr['notifyMilestones'],
			'notifyDigest'     => array_key_exists( 'notifyDigest', $prefs ) ? self::pref_bool( $prefs['notifyDigest'] ) : $curr['notifyDigest'],
			'pushMilestones'   => array_key_exists( 'pushMilestones', $prefs ) ? self::pref_bool( $prefs['pushMilestones'] ) : $curr['pushMilestones'],
			'pushRestocks'     => array_key_exists( 'pushRestocks', $prefs ) ? self::pref_bool( $prefs['pushRestocks'] ) : $curr['pushRestocks'],
			'pushOverdue'      => array_key_exists( 'pushOverdue', $prefs ) ? self::pref_bool( $prefs['pushOverdue'] ) : $curr['pushOverdue'],
			'pushWeeklyDigest' => array_key_exists( 'pushWeeklyDigest', $prefs ) ? self::pref_bool( $prefs['pushWeeklyDigest'] ) : $curr['pushWeeklyDigest'],
		];
		if ( function_exists( 'update_option' ) ) {
			update_option( 'eemts_uprefs_' . hash( 'sha256', $clean ), $next, false );
		}
		return $next;
	}
}
