<?php
namespace EEMTS\Auth;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class RbacGuard {

	/**
	 * Builds full 4-tier access context with strict multi-role scope isolation:
	 * - National Director (even if holding other roles simultaneously) must complete 3-step nation setup
	 *   for their ND nation(s), and ND powers apply strictly to $nd_nations.
	 * - IFW / National Coordinator are blocked until their ND completes setup, see ND-selected programs,
	 *   can add records/stories, edit only their own records, and must request deletion approval (with no self-approval).
	 * - Continental Hope for Kids Project Manager exclusively receives Hope for Kids restock notifications
	 *   (after ND approval when requested by an IFW) and approves/provides next-steps guidance for HFK restocks.
	 * - Regional / Continental VP / Global Leaders (excluding Continental Comms Coord & Global/System Admin)
	 *   do not set up a dashboard, cannot enter workshops/implementations, cannot set targets, and cannot delete records they didn't enter.
	 * - Continental Communications Coordinators & Continental Admins can add/delete records and manage users in their continent.
	 * - Global Admin / System Admin can do anything across the entire platform.
	 *
	 * @return array<string, mixed>
	 */
	/** @var array<string, array<string, mixed>> Per-request memo: the context is needed by permission callbacks AND handlers. */
	private static array $context_cache = [];

	/**
	 * Clears memoized contexts after user, role, or scope changes within the same request.
	 */
	public static function flush_context_cache(): void {
		self::$context_cache = [];
	}

	/**
	 * Builds (once per request per email) the full RBAC context.
	 */
	public static function build_context_for_email( string $email ): array {
		$clean = strtolower( trim( $email ) );
		if ( isset( self::$context_cache[ $clean ] ) ) {
			return self::$context_cache[ $clean ];
		}
		$ctx = self::compute_context_for_email( $clean );
		if ( count( self::$context_cache ) > 50 ) {
			self::$context_cache = [];
		}
		self::$context_cache[ $clean ] = $ctx;
		return $ctx;
	}

	/**
	 * Numeric rank of a role scope tier.
	 */
	/**
	 * True when holding this role makes a user a user manager or administrator, either through
	 * stored capabilities or through the legacy continental comms/admin naming rule applied in
	 * compute_context_for_email(). Used by RestRoutes so only System Administrators can grant it.
	 *
	 * @param array<string, mixed>|null $r_def Role definition from UserManager::get_role_by_name().
	 */
	public static function role_grants_user_management( ?array $r_def ): bool {
		if ( ! $r_def ) {
			return false;
		}
		$caps = (array) ( $r_def['capabilities'] ?? [] );
		if ( ! empty( $caps['can_manage_users'] ) || ! empty( $caps['can_configure_system'] ) ) {
			return true;
		}
		return self::is_continental_comms_or_admin_role( $r_def );
	}

	/**
	 * Legacy naming rule: a DEFINED continent-or-higher tier role whose name contains "continental"
	 * and "comm" or "admin" receives record editing/approval and user-management powers.
	 *
	 * @param array<string, mixed> $r_def
	 */
	private static function is_continental_comms_or_admin_role( array $r_def ): bool {
		$low = strtolower( (string) ( $r_def['name'] ?? '' ) );
		return self::scope_rank( (string) ( $r_def['scope_level'] ?? 'nation' ) ) >= 3
			&& false !== strpos( $low, 'continental' )
			&& ( false !== strpos( $low, 'comm' ) || false !== strpos( $low, 'admin' ) );
	}

	public static function scope_rank( string $scope_level ): int {
		$ranks = [ 'church' => 0, 'zone' => 0, 'nation' => 1, 'region' => 2, 'continent' => 3, 'global' => 4 ];
		return $ranks[ strtolower( $scope_level ) ] ?? 1;
	}

	/**
	 * SECURITY (6.9.5): whether an account must use a second factor (Authenticator App or passkey).
	 * True for System Administrators, Global and Continent tiers, and anyone who can manage users:
	 * accounts that can see or change the whole ministry's data. Sites can widen or narrow the rule
	 * with the `eemts_require_mfa` filter (bool $required, array $facts).
	 *
	 * @param array $facts Keys: email, isAdmin, isGlobal, isContinentalCommsOrAdmin, canManageUsers,
	 *                     authContinents (string[]), scopeTier (int, see scope_rank()).
	 */
	public static function requires_mfa( array $facts ): bool {
		$required = ! empty( $facts['isAdmin'] )
			|| ! empty( $facts['isGlobal'] )
			|| ! empty( $facts['isContinentalCommsOrAdmin'] )
			|| ! empty( $facts['canManageUsers'] )
			|| ! empty( $facts['authContinents'] )
			|| (int) ( $facts['scopeTier'] ?? 0 ) >= 3;
		if ( function_exists( 'apply_filters' ) ) {
			$required = (bool) apply_filters( 'eemts_require_mfa', $required, $facts );
		}
		return $required;
	}

	private static function compute_context_for_email( string $clean ): array {
		global $wpdb;
		if ( $clean === '' || ! is_email( $clean ) ) {
			return [ 'error' => 'Valid email is required.' ];
		}

		$u_table = $wpdb->prefix . 'eemts_users';
		$n_table = $wpdb->prefix . 'eemts_nations';
		$r_table = $wpdb->prefix . 'eemts_regions';
		$c_table = $wpdb->prefix . 'eemts_continents';

		$nations_rows = $wpdb->get_results(
			"SELECT n.*, c.name AS continent_name, r.name AS region_name
			 FROM {$n_table} n
			 LEFT JOIN {$c_table} c ON n.continent_id = c.id
			 LEFT JOIN {$r_table} r ON n.region_id = r.id
			 WHERE n.is_active = 1
			   AND (n.continent_id = 0 OR c.id IS NULL OR c.is_active = 1)
			   AND (n.region_id = 0 OR r.id IS NULL OR r.is_active = 1)
			 ORDER BY c.sort_order ASC, r.sort_order ASC, n.name ASC"
		);

		$continent_map          = []; // Continent => Region => [Nation, ...]
		$all_nations_meta       = []; // strtolower(nation) => info
		$editable_nations       = [];
		$nd_nations             = []; // Strictly nations where this user is National Director
		$national_comms_nations = []; // Strictly nations where this user is National Comms Coordinator
		$allowed_programs       = 'ALL';

		$user_id         = 0;
		$user_name       = '';
		$user_role       = '';
		$user_nation     = '';
		$wp_lookup_user  = get_user_by( 'email', $clean );
		$is_wp_admin     = (bool) ( $wp_lookup_user && user_can( $wp_lookup_user, 'manage_options' ) );
		$is_admin        = $is_wp_admin;
		$is_global       = false;
		$is_comms        = false;
		$auth_continents = [];
		$auth_regions    = [];
		$matched_user    = false;
		$max_scope_rank  = 0; // Highest defined-role tier across all of the user's rows (see requires_mfa).

		$merged_caps = UserManager::DEFAULT_CAPABILITIES;

		foreach ( (array) $nations_rows as $nr ) {
			$c_name      = (string) ( $nr->continent_name ?: 'Africa' );
			$r_name      = (string) ( $nr->region_name ?: 'General Region' );
			$n_name      = (string) $nr->name;
			$offered_raw = json_decode( (string) ( $nr->offered_program_ids ?? '' ), true );
			$offered_ids = is_array( $offered_raw ) ? array_values( array_filter( array_map( 'intval', $offered_raw ) ) ) : [];

			$all_nations_meta[ strtolower( $n_name ) ] = [
				'id'                => (int) $nr->id,
				'nation'            => $n_name,
				'region'            => $r_name,
				'continent'         => $c_name,
				'ndName'            => (string) ( $nr->nd_name ?? '' ),
				'ndEmail'           => (string) ( $nr->nd_email ?? '' ),
				'isSetupComplete'   => ! empty( $nr->is_setup_complete ),
				'offeredProgramIds' => $offered_ids,
			];

			$nd_emails    = array_filter( array_map( 'trim', explode( ',', strtolower( (string) $nr->nd_email ) ) ) );
			$coord_emails = array_filter( array_map( 'trim', explode( ',', strtolower( (string) $nr->coord_email ) ) ) );

			if ( in_array( $clean, $nd_emails, true ) ) {
				$matched_user = true;
				if ( $user_name === '' && ! empty( $nr->nd_name ) ) {
					$user_name = (string) $nr->nd_name;
				}
				if ( $user_role === '' ) {
					$user_role = 'National Director';
				}
				self::add_to_four_tier_map( $continent_map, $c_name, $r_name, $n_name );
				if ( ! in_array( $n_name, $editable_nations, true ) ) {
					$editable_nations[] = $n_name;
				}
				if ( ! in_array( $n_name, $nd_nations, true ) ) {
					$nd_nations[] = $n_name;
				}
				$merged_caps['can_edit_records']          = true;
				$merged_caps['can_approve_records']       = true;
				$merged_caps['can_view_reports']          = true;
				$merged_caps['can_manage_strategic_plan'] = true;
			}

			if ( in_array( $clean, $coord_emails, true ) ) {
				$matched_user = true;
				if ( $user_name === '' && ! empty( $nr->coord_name ) ) {
					$user_name = (string) $nr->coord_name;
				}
				if ( $user_role === '' ) {
					$user_role = 'National Communications Coordinator';
				}
				self::add_to_four_tier_map( $continent_map, $c_name, $r_name, $n_name );
				if ( ! in_array( $n_name, $editable_nations, true ) ) {
					$editable_nations[] = $n_name;
				}
				if ( ! in_array( $n_name, $national_comms_nations, true ) ) {
					$national_comms_nations[] = $n_name;
				}
				$is_comms                           = true;
				$merged_caps['can_edit_records']    = true;
				$merged_caps['can_archive_stories'] = true;
				$merged_caps['can_view_reports']    = true;
			}
		}

		$user_rows = $wpdb->get_results(
			$wpdb->prepare( "SELECT * FROM {$u_table} WHERE email = %s AND is_active = 1", $clean )
		);

		$collected_roles = [];
		if ( $user_role !== '' ) {
			$collected_roles[] = $user_role;
		}

		$is_continental_comms_or_admin = false;
		$is_continental_hfk_manager    = false;
		$is_upper_comms                = false;
		$allowed_zone_ids              = [];
		$allowed_church_ids            = [];

		$nations_by_id = [];
		foreach ( $all_nations_meta as $nm_info ) {
			$nations_by_id[ (int) $nm_info['id'] ] = $nm_info;
		}
		$all_zones_rows = $wpdb->get_results( "SELECT id, nation_id, name, code FROM {$wpdb->prefix}eemts_zones WHERE is_active = 1" ) ?: [];
		$zones_lookup   = [];
		foreach ( $all_zones_rows as $zr ) {
			$zid_i = (int) $zr->id;
			$z_arr = [ 'id' => $zid_i, 'nation_id' => (int) $zr->nation_id, 'name' => (string) $zr->name, 'code' => (string) $zr->code ];
			if ( '' !== $z_arr['name'] ) {
				$zones_lookup[ strtolower( $z_arr['name'] ) ][] = $z_arr;
			}
			if ( '' !== $z_arr['code'] ) {
				$zones_lookup[ strtolower( $z_arr['code'] ) ][] = $z_arr;
			}
			$zones_lookup[ 'zone:' . $zid_i ][] = $z_arr;
			$zones_lookup[ 'lat:' . $zid_i ][]  = $z_arr;
		}
		$all_churches_rows = $wpdb->get_results( "SELECT id, nation_id, zone_id, name FROM {$wpdb->prefix}eemts_churches WHERE is_active = 1" ) ?: [];
		$churches_lookup   = [];
		foreach ( $all_churches_rows as $cr ) {
			$cid_i = (int) $cr->id;
			$c_arr = [ 'id' => $cid_i, 'nation_id' => (int) $cr->nation_id, 'zone_id' => (int) $cr->zone_id, 'name' => (string) $cr->name ];
			if ( '' !== $c_arr['name'] ) {
				$churches_lookup[ strtolower( $c_arr['name'] ) ][] = $c_arr;
			}
			$churches_lookup[ 'church:' . $cid_i ][] = $c_arr;
		}

		foreach ( (array) $user_rows as $ur ) {
			$matched_user = true;
			if ( $user_id === 0 && ! empty( $ur->id ) ) {
				$user_id = (int) $ur->id;
			}
			if ( $user_nation === '' && ! empty( $ur->nation ) ) {
				$user_nation = trim( (string) $ur->nation );
			}
			if ( ! empty( $ur->full_name ) ) {
				$user_name = (string) $ur->full_name;
			}

			$row_roles         = array_values( array_filter( array_map( 'trim', explode( ',', (string) $ur->role ) ) ) );
			$highest_scope     = 'church';
			$scope_rank        = [ 'church' => 0, 'zone' => 0, 'nation' => 1, 'region' => 2, 'continent' => 3, 'global' => 4 ];
			$row_has_nd_role   = false;
			$row_has_nat_comms = false;

			foreach ( $row_roles as $single_role ) {
				if ( ! in_array( $single_role, $collected_roles, true ) ) {
					$collected_roles[] = $single_role;
				}
				$r_low = strtolower( $single_role );
				$r_def = UserManager::get_role_by_name( $single_role );

				if ( $r_def && is_array( $r_def['capabilities'] ?? null ) ) {
					foreach ( $r_def['capabilities'] as $ck => $cv ) {
						if ( $cv ) {
							$merged_caps[ $ck ] = true;
						}
					}
					$r_scope = (string) ( $r_def['scope_level'] ?? 'nation' );
					if ( ( $scope_rank[ $r_scope ] ?? 1 ) > ( $scope_rank[ $highest_scope ] ?? 1 ) ) {
						$highest_scope = $r_scope;
					}
				}

				if ( strpos( $r_low, 'comm' ) !== false ) {
					$is_comms                           = true;
					$merged_caps['can_archive_stories'] = true;
					// A communications role defined at region tier or above (Continental Communications
					// Coordinator, Chief Communications Officer): may join story review comments (6.11).
					if ( $r_def && self::scope_rank( (string) ( $r_def['scope_level'] ?? 'nation' ) ) >= 2 ) {
						$is_upper_comms = true;
					}
				}
				// SECURITY (6.9.1): System Administrator status comes ONLY from a defined role carrying
				// `can_configure_system` (merged above) or WordPress `manage_options` — never from
				// substrings of a role name. Continental powers require a DEFINED role at continent+ tier.
				$r_is_continent_tier = $r_def && self::scope_rank( (string) ( $r_def['scope_level'] ?? 'nation' ) ) >= 3;
				if ( $r_is_continent_tier && strpos( $r_low, 'continental' ) !== false && strpos( $r_low, 'hope for kids' ) !== false ) {
					$is_continental_hfk_manager           = true;
					$merged_caps['can_approve_logistics'] = true;
					$merged_caps['can_view_reports']      = true;
				}
				if ( $r_def && self::is_continental_comms_or_admin_role( $r_def ) ) {
					$is_continental_comms_or_admin    = true;
					$merged_caps['can_edit_records']    = true;
					$merged_caps['can_approve_records'] = true;
					$merged_caps['can_manage_users']    = true;
				}
				if ( strpos( $r_low, 'national director' ) !== false ) {
					$row_has_nd_role                          = true;
					$merged_caps['can_manage_strategic_plan'] = true;
					$merged_caps['can_edit_records']          = true;
					$merged_caps['can_approve_records']       = true;
				}
				if ( strpos( $r_low, 'national' ) !== false && strpos( $r_low, 'comm' ) !== false ) {
					$row_has_nat_comms               = true;
					$merged_caps['can_edit_records'] = true;
				}
			}

			$user_role      = implode( ', ', $collected_roles );
			$role_low       = strtolower( $user_role );
			$max_scope_rank = max( $max_scope_rank, (int) ( $scope_rank[ $highest_scope ] ?? 0 ) );

			if ( (int) $ur->is_comms === 1 || ! empty( $merged_caps['can_archive_stories'] ) ) {
				$is_comms                           = true;
				$merged_caps['can_archive_stories'] = true;
			}
			if ( ! empty( $merged_caps['can_configure_system'] ) ) {
				$is_admin = true;
			}

			// Program scoping
			$raw_progs = trim( (string) $ur->program_ids );
			if ( $raw_progs !== '' && strtoupper( $raw_progs ) !== 'ALL' ) {
				$decoded = json_decode( $raw_progs, true );
				if ( is_array( $decoded ) && ! empty( $decoded ) ) {
					$allowed_programs = array_values( array_map( 'intval', $decoded ) );
				}
			}

			$scopes      = array_filter( array_map( 'trim', explode( ',', (string) $ur->jurisdiction_scope ) ) );
			$scope_level = $highest_scope;
			$scope_low   = strtolower( trim( (string) $ur->jurisdiction_scope ) );

			$prof_nation = trim( (string) ( $ur->nation ?? '' ) );
			if ( $prof_nation !== '' && isset( $all_nations_meta[ strtolower( $prof_nation ) ] ) && in_array( $highest_scope, [ 'church', 'zone', 'nation' ], true ) ) {
				$p_info = $all_nations_meta[ strtolower( $prof_nation ) ];
				self::add_to_four_tier_map( $continent_map, $p_info['continent'], $p_info['region'], $p_info['nation'] );
				if ( ! empty( $merged_caps['can_edit_records'] ) && ! in_array( $p_info['nation'], $editable_nations, true ) ) {
					$editable_nations[] = $p_info['nation'];
				}
			}
			if ( $row_has_nd_role && $prof_nation !== '' && isset( $all_nations_meta[ strtolower( $prof_nation ) ] ) ) {
				$pn = $all_nations_meta[ strtolower( $prof_nation ) ]['nation'];
				if ( ! in_array( $pn, $nd_nations, true ) ) {
					$nd_nations[] = $pn;
				}
				if ( ! in_array( $pn, $editable_nations, true ) ) {
					$editable_nations[] = $pn;
				}
			}
			if ( $row_has_nat_comms && $prof_nation !== '' && isset( $all_nations_meta[ strtolower( $prof_nation ) ] ) ) {
				$pn = $all_nations_meta[ strtolower( $prof_nation ) ]['nation'];
				if ( ! in_array( $pn, $national_comms_nations, true ) ) {
					$national_comms_nations[] = $pn;
				}
			}

			// Global visibility comes from a defined global-tier role (Global Leader, President,
			// Chief Communications Officer, System Administrator) or an explicit All/Global scope
			// assigned by an administrator — not from words appearing in a role name.
			$is_all_scope = $scope_level === 'global'
				|| ! empty( $merged_caps['can_configure_system'] )
				|| in_array( $scope_low, [ 'all', 'global', 'all continents', 'all global' ], true );

			if ( $is_all_scope ) {
				$is_global = true;
			} else {
				foreach ( $scopes as $sc ) {
					$sc_low = strtolower( $sc );
					if ( isset( $all_nations_meta[ $sc_low ] ) ) {
						$info = $all_nations_meta[ $sc_low ];
						self::add_to_four_tier_map( $continent_map, $info['continent'], $info['region'], $info['nation'] );
						if ( ! empty( $merged_caps['can_edit_records'] ) || strpos( $role_low, 'national' ) !== false || strpos( $role_low, 'coord' ) !== false || strpos( $role_low, 'ifw' ) !== false || strpos( $role_low, 'fieldworker' ) !== false ) {
							if ( ! in_array( $info['nation'], $editable_nations, true ) ) {
								$editable_nations[] = $info['nation'];
							}
						}
						if ( $row_has_nd_role && ! in_array( $info['nation'], $nd_nations, true ) ) {
							$nd_nations[] = $info['nation'];
						}
						if ( $row_has_nat_comms && ! in_array( $info['nation'], $national_comms_nations, true ) ) {
							$national_comms_nations[] = $info['nation'];
						}
					} elseif ( isset( $zones_lookup[ $sc_low ] ) && ( $scope_level === 'zone' || strpos( $role_low, 'lat' ) !== false || strpos( $role_low, 'zonal' ) !== false || strpos( $role_low, 'zone' ) !== false ) ) {
						foreach ( $zones_lookup[ $sc_low ] as $z_match ) {
							$n_info = $nations_by_id[ (int) $z_match['nation_id'] ] ?? null;
							if ( $n_info && ( '' === $prof_nation || strtolower( $prof_nation ) === strtolower( $n_info['nation'] ) ) ) {
								if ( ! in_array( (int) $z_match['id'], $allowed_zone_ids, true ) ) {
									$allowed_zone_ids[] = (int) $z_match['id'];
								}
								self::add_to_four_tier_map( $continent_map, $n_info['continent'], $n_info['region'], $n_info['nation'] );
								if ( ! empty( $merged_caps['can_edit_records'] ) && ! in_array( $n_info['nation'], $editable_nations, true ) ) {
									$editable_nations[] = $n_info['nation'];
								}
							}
						}
					} elseif ( isset( $churches_lookup[ $sc_low ] ) && ( $scope_level === 'church' || strpos( $role_low, 'church' ) !== false ) ) {
						foreach ( $churches_lookup[ $sc_low ] as $c_match ) {
							$n_info = $nations_by_id[ (int) $c_match['nation_id'] ] ?? null;
							if ( $n_info && ( '' === $prof_nation || strtolower( $prof_nation ) === strtolower( $n_info['nation'] ) ) ) {
								if ( ! in_array( (int) $c_match['id'], $allowed_church_ids, true ) ) {
									$allowed_church_ids[] = (int) $c_match['id'];
								}
								self::add_to_four_tier_map( $continent_map, $n_info['continent'], $n_info['region'], $n_info['nation'] );
								if ( ! empty( $merged_caps['can_edit_records'] ) && ! in_array( $n_info['nation'], $editable_nations, true ) ) {
									$editable_nations[] = $n_info['nation'];
								}
							}
						}
					} else {
						$matched_region = false;
						foreach ( $all_nations_meta as $info ) {
							if ( strtolower( $info['region'] ) === $sc_low ) {
								$matched_region = true;
								if ( ! in_array( $info['region'], $auth_regions, true ) ) {
									$auth_regions[] = $info['region'];
								}
							} elseif ( strtolower( $info['continent'] ) === $sc_low ) {
								if ( ! in_array( $info['continent'], $auth_continents, true ) ) {
									$auth_continents[] = $info['continent'];
								}
							}
						}
						if ( ! $matched_region && ( $scope_level === 'region' || strpos( $role_low, 'regional' ) !== false ) ) {
							$auth_regions[] = $sc;
						} elseif ( ! $matched_region && ( $scope_level === 'continent' || strpos( $role_low, 'continental' ) !== false ) ) {
							$auth_continents[] = $sc;
						}
					}
				}
			}
		}

		if ( $is_admin ) {
			foreach ( array_keys( $merged_caps ) as $ck ) {
				$merged_caps[ $ck ] = true;
			}
		}

		// Populate Continent / Region / Global views cleanly into the 4-tier map
		// Regional / Continental VP / Global Leaders (unless Continental Comms Coord / Admin) are VIEW-ONLY on higher tiers.
		if ( $is_admin || $is_global || ! empty( $auth_continents ) || ! empty( $auth_regions ) ) {
			foreach ( $all_nations_meta as $info ) {
				$can_view = $is_admin
					|| $is_global
					|| in_array( $info['continent'], $auth_continents, true )
					|| in_array( $info['region'], $auth_regions, true );

				if ( $can_view ) {
					self::add_to_four_tier_map( $continent_map, $info['continent'], $info['region'], $info['nation'] );
					if ( ( $is_admin || $is_continental_comms_or_admin ) && ! in_array( $info['nation'], $editable_nations, true ) ) {
						$editable_nations[] = $info['nation'];
					}
				}
			}
		}

		if ( ! $matched_user && ! $is_admin ) {
			return [ 'error' => 'Email not found in authorized EEMTS records.' ];
		}

		if ( $user_name === '' ) {
			if ( $wp_lookup_user && ! empty( $wp_lookup_user->display_name ) ) {
				$user_name = (string) $wp_lookup_user->display_name;
			}
			if ( $user_name === '' ) {
				$prefix_part = explode( '@', $clean )[0];
				$user_name   = ucwords( str_replace( [ '.', '_', '-' ], ' ', $prefix_part ) );
			}
		}

		if ( $user_role === '' ) {
			$user_role = $is_admin ? 'System Administrator' : 'User';
		}

		$roles_lower          = array_map( 'strtolower', $collected_roles );
		$is_national_director = ! empty( $nd_nations ) || in_array( 'national director', $roles_lower, true );
		$is_higher_leader     = $is_admin || $is_global || ! empty( $auth_continents ) || ! empty( $auth_regions );
		$is_national_comms    = ! empty( $national_comms_nations )
			|| in_array( 'national communications coordinator', $roles_lower, true )
			|| ( $is_comms && ! $is_higher_leader && ! $is_national_director );

		// 1. Check if this National Director (even if holding multiple roles simultaneously!) still needs to complete nation setup
		$requires_nd_setup  = false;
		$nd_setup_nation    = '';
		$nd_setup_nation_id = 0;
		$nd_setup_continent = '';
		$nd_setup_region    = '';

		if ( $is_national_director && ! empty( $nd_nations ) ) {
			foreach ( $nd_nations as $nd_nat_name ) {
				$meta = $all_nations_meta[ strtolower( $nd_nat_name ) ] ?? null;
				if ( $meta && empty( $meta['isSetupComplete'] ) ) {
					$requires_nd_setup  = true;
					$nd_setup_nation    = $meta['nation'];
					$nd_setup_nation_id = (int) $meta['id'];
					$nd_setup_continent = $meta['continent'];
					$nd_setup_region    = $meta['region'];
					break;
				}
			}
		}

		// 2. Check if a nation-scoped IFW / Coordinator is blocked because their ND has NOT set up the nation yet
		$blocked_by_pending_nd_setup = false;
		$pending_nd_info             = null;
		$assigned_nation_names       = [];
		foreach ( $continent_map as $c_regs ) {
			foreach ( $c_regs as $r_nats ) {
				foreach ( $r_nats as $n_item ) {
					if ( ! in_array( $n_item, $assigned_nation_names, true ) ) {
						$assigned_nation_names[] = $n_item;
					}
				}
			}
		}

		if ( ! $requires_nd_setup && ! $is_higher_leader && ! $is_national_director && ! empty( $assigned_nation_names ) ) {
			$has_any_ready_nation = false;
			$first_pending_meta   = null;
			foreach ( $assigned_nation_names as $an_name ) {
				$meta = $all_nations_meta[ strtolower( $an_name ) ] ?? null;
				if ( $meta ) {
					if ( ! empty( $meta['isSetupComplete'] ) ) {
						$has_any_ready_nation = true;
					} elseif ( null === $first_pending_meta ) {
						$first_pending_meta = $meta;
					}
				}
			}
			if ( ! $has_any_ready_nation && $first_pending_meta ) {
				$blocked_by_pending_nd_setup = true;
				$pending_nd_info             = [
					'nation'  => $first_pending_meta['nation'],
					'ndName'  => $first_pending_meta['ndName'] ?: 'your National Director',
					'ndEmail' => $first_pending_meta['ndEmail'],
				];
			}
		}

		// 3. Build nationProgramsMap & tie nation-scoped user visibility to ND-selected programs
		$nation_programs_map = [];
		foreach ( $all_nations_meta as $meta ) {
			if ( ! empty( $meta['isSetupComplete'] ) && ! empty( $meta['offeredProgramIds'] ) ) {
				$nation_programs_map[ $meta['nation'] ] = $meta['offeredProgramIds'];
			}
		}

		if ( ! $is_higher_leader && ! empty( $assigned_nation_names ) ) {
			$nd_selected_union = [];
			foreach ( $assigned_nation_names as $an_name ) {
				if ( ! empty( $nation_programs_map[ $an_name ] ) ) {
					foreach ( $nation_programs_map[ $an_name ] as $pid ) {
						if ( ! in_array( (int) $pid, $nd_selected_union, true ) ) {
							$nd_selected_union[] = (int) $pid;
						}
					}
				}
			}
			if ( ! empty( $nd_selected_union ) ) {
				if ( is_array( $allowed_programs ) && ! empty( $allowed_programs ) ) {
					$intersected      = array_values( array_intersect( $allowed_programs, $nd_selected_union ) );
					$allowed_programs = ! empty( $intersected ) ? $intersected : $nd_selected_union;
				} else {
					$allowed_programs = $nd_selected_union;
				}
			}
		}

		// 4. Granular Action Permissions
		$can_enter_records       = $is_admin || $is_continental_comms_or_admin || $is_national_director || ( ! $is_higher_leader && ! empty( $merged_caps['can_edit_records'] ) );
		$can_delete_records      = $is_admin || $is_continental_comms_or_admin || $is_national_director || $is_national_comms;
		$can_manage_plan         = $is_admin || $is_national_director;
		$can_direct_add_books    = $is_admin || $is_national_director;
		$can_request_books       = $is_admin || $is_national_director || ( ! $is_higher_leader && ! empty( $merged_caps['can_edit_records'] ) );
		$can_request_hfk_restock = $is_admin || $is_national_director || ( ! $is_higher_leader && ! empty( $merged_caps['can_edit_records'] ) );
		$can_manage_users_portal = $is_admin || $is_continental_comms_or_admin;

		if ( $is_higher_leader && ! $is_admin && ! $is_continental_comms_or_admin && ! $is_national_director ) {
			$merged_caps['can_edit_records']          = false;
			$merged_caps['can_approve_records']       = false;
			$merged_caps['can_manage_strategic_plan'] = false;
			$merged_caps['can_manage_users']          = false;
			if ( ! $is_continental_hfk_manager ) {
				$merged_caps['can_approve_logistics'] = false;
			}
		}

		$is_leader_or_above = $is_higher_leader
			|| $is_national_director
			|| ! empty( $merged_caps['can_approve_records'] )
			|| ! empty( $merged_caps['can_view_reports'] );

		$is_field_only_role = ! $is_higher_leader && ! $is_national_director;
		$is_zone_scoped     = ! empty( $allowed_zone_ids ) && ! $is_higher_leader && ! $is_national_director;
		$is_church_scoped   = ! empty( $allowed_church_ids ) && ! $is_higher_leader && ! $is_national_director && ! $is_zone_scoped;

		return [
			'allowedZoneIds'            => $allowed_zone_ids,
			'allowedChurchIds'          => $allowed_church_ids,
			'isZoneScoped'              => $is_zone_scoped,
			'isChurchScoped'            => $is_church_scoped,
			'userId'                    => $user_id,
			'userNation'                => $user_nation,
			'authRegions'               => $auth_regions,
			'authContinents'            => $auth_continents,
			'email'                     => $clean,
			'name'                      => $user_name,
			'role'                      => $user_role,
			'roles'                     => ! empty( $collected_roles ) ? $collected_roles : [ $user_role ],
			'continentMap'              => $continent_map,
			'editableNations'           => $editable_nations,
			'ndNations'                 => $nd_nations,
			'nationalCommsNations'      => $national_comms_nations,
			'allowedPrograms'           => $allowed_programs,
			'nationProgramsMap'         => $nation_programs_map,
			'capabilities'              => $merged_caps,
			'isAdmin'                   => $is_admin,
			'isGlobal'                  => $is_global || $is_admin,
			'isComms'                   => $is_comms || $is_admin,
			'isContinentalCommsOrAdmin' => $is_continental_comms_or_admin,
			'isUpperComms'              => $is_upper_comms,
			'isContinentalHfkManager'   => $is_continental_hfk_manager,
			'isNationalDirector'        => $is_national_director,
			'isNationalComms'           => $is_national_comms,
			'isFieldOnlyRole'           => $is_field_only_role,
			'canEnterRecords'           => $can_enter_records,
			'canDeleteRecords'          => $can_delete_records,
			'canManageStrategicPlan'    => $can_manage_plan,
			'canDirectAddBooks'         => $can_direct_add_books,
			'canRequestBooks'           => $can_request_books,
			'canRequestHfkRestock'      => $can_request_hfk_restock,
			'canManageUsers'            => $can_manage_users_portal,
			'requiresMfa'               => self::requires_mfa(
				[
					'email'                     => $clean,
					'isAdmin'                   => $is_admin,
					'isGlobal'                  => $is_global || $is_admin,
					'isContinentalCommsOrAdmin' => $is_continental_comms_or_admin,
					'canManageUsers'            => $can_manage_users_portal || ! empty( $merged_caps['can_manage_users'] ),
					'authContinents'            => $auth_continents,
					'scopeTier'                 => $max_scope_rank,
				]
			),
			'isLeaderOrAbove'           => $is_leader_or_above,
			'requiresNdSetup'           => $requires_nd_setup,
			'ndSetupNation'             => $nd_setup_nation,
			'ndSetupNationId'           => $nd_setup_nation_id,
			'ndSetupContinent'          => $nd_setup_continent,
			'ndSetupRegion'             => $nd_setup_region,
			'blockedByPendingNdSetup'   => $blocked_by_pending_nd_setup,
			'pendingNdInfo'             => $pending_nd_info,
			'preferences'               => UserManager::get_user_preferences( $clean ),
			'profile'                   => UserManager::get_profile( $clean, [ 'name' => $user_name, 'role' => $user_role ] ),
		];
	}

	private static function add_to_four_tier_map( array &$map, string $continent, string $region, string $nation ): void {
		if ( ! isset( $map[ $continent ] ) ) {
			$map[ $continent ] = [];
		}
		if ( ! isset( $map[ $continent ][ $region ] ) ) {
			$map[ $continent ][ $region ] = [];
		}
		if ( ! in_array( $nation, $map[ $continent ][ $region ], true ) ) {
			$map[ $continent ][ $region ][] = $nation;
		}
	}

	public static function can_edit_nation( array $context, string $nation ): bool {
		if ( ! empty( $context['isAdmin'] ) ) {
			return true;
		}
		$editable = $context['editableNations'] ?? [];
		return in_array( $nation, $editable, true );
	}

	/**
	 * Verifies whether a LAT-scoped or Church-scoped user is authorized to view/modify/approve
	 * a record belonging to the given LAT ($zone_id) and Local Church ($church_id).
	 */
	public static function can_access_subscope( array $context, int $zone_id, int $church_id = 0 ): bool {
		if ( ! empty( $context['isAdmin'] ) ) {
			return true;
		}
		if ( ! empty( $context['isChurchScoped'] ) ) {
			$allowed_c = array_map( 'intval', (array) ( $context['allowedChurchIds'] ?? [] ) );
			return $church_id > 0 && in_array( $church_id, $allowed_c, true );
		}
		if ( ! empty( $context['isZoneScoped'] ) ) {
			$allowed_z = array_map( 'intval', (array) ( $context['allowedZoneIds'] ?? [] ) );
			return 0 === $zone_id || in_array( $zone_id, $allowed_z, true );
		}
		return true;
	}

	/**
	 * Story comments (6.11, STORIES_MAGAZINE_SPEC §5.1) belong to the national ministry. Allowed: the story's
	 * author, the nation's National Director and National Communications Coordinator, its field team (users who
	 * edit the nation and are not higher leaders; LAT- and church-scoped users only for their own LAT or church),
	 * communications roles above the nation, and system administrators. Everyone else who can open the story
	 * (regional, continental and global leaders, the Continental HFK manager, Continental Admins) reads and
	 * shares it only.
	 *
	 * @param array<string, mixed> $context
	 * @param string[]             $covered_nations Nations the context may open.
	 */
	public static function can_comment_on_story( array $context, string $nation, int $zone_id, int $church_id, string $author_email, array $covered_nations ): bool {
		if ( ! empty( $context['isAdmin'] ) ) {
			return true;
		}
		if ( '' === $nation || ( empty( $context['isGlobal'] ) && ! in_array( $nation, $covered_nations, true ) ) ) {
			return false;
		}
		$email = strtolower( trim( (string) ( $context['email'] ?? '' ) ) );
		if ( '' !== $email && strtolower( trim( $author_email ) ) === $email ) {
			return true;
		}
		if ( in_array( $nation, (array) ( $context['ndNations'] ?? [] ), true ) || in_array( $nation, (array) ( $context['nationalCommsNations'] ?? [] ), true ) ) {
			return true;
		}
		if ( ! empty( $context['isUpperComms'] ) ) {
			return true;
		}
		$is_higher_leader = ! empty( $context['isGlobal'] )
			|| ! empty( $context['authContinents'] )
			|| ! empty( $context['authRegions'] )
			|| ! empty( $context['isContinentalCommsOrAdmin'] )
			|| ! empty( $context['isContinentalHfkManager'] );
		if ( $is_higher_leader || ! in_array( $nation, (array) ( $context['editableNations'] ?? [] ), true ) ) {
			return false;
		}
		if ( ! empty( $context['isZoneScoped'] ) || ! empty( $context['isChurchScoped'] ) ) {
			return self::can_access_subscope( $context, $zone_id, $church_id );
		}
		return true;
	}

	public static function can_manage_nation_setup( array $context, string $nation ): bool {
		if ( ! empty( $context['isAdmin'] ) ) {
			return true;
		}
		$nd_nats = $context['ndNations'] ?? [];
		return in_array( $nation, $nd_nats, true );
	}

	public static function can_delete_in_nation( array $context, string $nation ): bool {
		if ( ! empty( $context['isAdmin'] ) ) {
			return true;
		}
		if ( ! empty( $context['isContinentalCommsOrAdmin'] ) ) {
			return in_array( $nation, $context['editableNations'] ?? [], true );
		}
		if ( in_array( $nation, $context['ndNations'] ?? [], true ) ) {
			return true;
		}
		if ( in_array( $nation, $context['nationalCommsNations'] ?? [], true ) ) {
			return true;
		}
		return false;
	}

	public static function log_audit( string $email, string $name, string $role, string $action, string $details ): void {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_audit_logs';
		$wpdb->insert(
			$table,
			[
				'logged_at'   => current_time( 'mysql' ),
				'user_email'  => sanitize_email( $email ),
				'user_name'   => sanitize_text_field( $name ?: 'System User' ),
				'user_role'   => sanitize_text_field( $role ?: 'User' ),
				'action_type' => sanitize_text_field( $action ),
				'details'     => wp_kses_post( $details ),
			],
			[ '%s', '%s', '%s', '%s', '%s', '%s' ]
		);
	}
}
