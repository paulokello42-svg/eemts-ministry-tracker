<?php
namespace EEMTS\Frontend;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Screen-by-screen React migration switchboard.
 *
 * Each portal tab pane (#pane-<id> in templates/portal-shell.php) can be handed to a React screen
 * built from frontend/ into assets/react/. A screen is React-rendered when it is enabled here AND
 * the bundle implements it; otherwise the legacy markup keeps working. With no screens enabled the
 * bundle is not loaded at all.
 *
 * Every screen is React by default (since 6.9.1). Admins pick screens in WP Admin → EEMTS → System
 * Health → Portal Interface, which saves the option; a saved list, even an empty one, replaces the
 * default. The legacy markup stays in the shell, so switching a screen back is immediate.
 *
 * Pick screens for everyone:     the admin card, or wp option update eemts_react_screens '["workshops"]' --format=json
 *                                (or the `eemts_react_screens` filter); wp option delete eemts_react_screens restores the default
 * Preview for one page view:     ?eemts_react=workshops,stories   |   ?eemts_react=all   |   ?eemts_react=off
 */
class ReactScreens {

	public const OPTION = 'eemts_react_screens';

	/** Must match SCREEN_IDS in frontend/src/screens/index.ts. */
	public const SCREENS = [ 'analytics', 'workshops', 'implementations', 'calendar', 'restocks', 'stories', 'admin' ];

	/** React features that are not tab panes; must match FEATURE_IDS in frontend/src/features.ts. */
	public const FEATURES = [ 'forms' ];

	/** Admin labels, named after the portal tabs. */
	public const LABELS = [
		'analytics'       => 'Dashboard',
		'workshops'       => 'Workshops',
		'implementations' => 'Implementations',
		'calendar'        => 'Calendar',
		'restocks'        => 'Nation / Region / Continent / Global',
		'stories'         => 'Stories',
		'admin'           => 'Admin Console',
		'forms'           => 'Record forms (Workshop, Implementation)',
	];

	/**
	 * Every switchable id: the screens, then the features.
	 *
	 * @return list<string>
	 */
	public static function all_ids(): array {
		return array_merge( self::SCREENS, self::FEATURES );
	}

	public const JS_FILE    = 'assets/react/eemts-react.min.js';
	public const CSS_FILE   = 'assets/react/eemts-react.min.css';
	public const CHUNKS_DIR = 'assets/react/chunks/';

	/**
	 * Relative paths of all built ES module chunk files in assets/react/chunks/, sorted.
	 *
	 * @return list<string>
	 */
	public static function chunk_files(): array {
		$dir = EEMTS_PLUGIN_DIR . self::CHUNKS_DIR;
		if ( ! is_dir( $dir ) ) {
			return [];
		}
		$found = glob( $dir . '*.min.js' );
		if ( ! is_array( $found ) ) {
			return [];
		}
		sort( $found, SORT_STRING );
		return array_values(
			array_map(
				static fn ( string $abs ): string => self::CHUNKS_DIR . basename( $abs ),
				$found
			)
		);
	}

	/**
	 * Screens enabled site-wide (option + filter), validated and in canonical order. With no saved
	 * option every screen is on; a corrupt option falls back to the legacy screens.
	 *
	 * @return list<string>
	 */
	public static function enabled_screens(): array {
		$saved = get_option( self::OPTION, null );
		if ( null === $saved ) {
			$saved = self::all_ids();
		}
		$list = apply_filters( 'eemts_react_screens', is_array( $saved ) ? $saved : [] );
		return self::sanitize_list( $list );
	}

	/** Whether an admin has saved a choice (otherwise the default, every screen, applies). */
	public static function has_saved_choice(): bool {
		return null !== get_option( self::OPTION, null );
	}

	/**
	 * Saves the site-wide choice (unknown ids are dropped; an empty list means all legacy).
	 *
	 * @param mixed $list
	 * @return list<string> What was saved.
	 */
	public static function save_screens( $list ): array {
		$clean = self::sanitize_list( $list );
		update_option( self::OPTION, $clean );
		return $clean;
	}

	/**
	 * Screens for the current page view: the site setting, unless the viewer previews with
	 * ?eemts_react=. The preview only changes which UI renders for that viewer; every REST endpoint
	 * still enforces its own permissions.
	 *
	 * @return list<string>
	 */
	public static function screens_for_request(): array {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only UI preview switch.
		if ( ! isset( $_GET['eemts_react'] ) || ! is_string( $_GET['eemts_react'] ) ) {
			return self::enabled_screens();
		}
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$raw = strtolower( trim( sanitize_text_field( wp_unslash( $_GET['eemts_react'] ) ) ) );
		if ( 'off' === $raw || '0' === $raw ) {
			return [];
		}
		if ( 'all' === $raw ) {
			return self::all_ids();
		}
		return self::sanitize_list( explode( ',', $raw ) );
	}

	/**
	 * @param mixed $list
	 * @return list<string>
	 */
	public static function sanitize_list( $list ): array {
		if ( ! is_array( $list ) ) {
			return [];
		}
		$wanted = [];
		foreach ( $list as $item ) {
			if ( is_string( $item ) ) {
				$wanted[ sanitize_key( $item ) ] = true;
			}
		}
		return array_values( array_filter( self::all_ids(), static fn ( string $id ): bool => isset( $wanted[ $id ] ) ) );
	}

	public static function bundle_available(): bool {
		return is_readable( EEMTS_PLUGIN_DIR . self::JS_FILE ) && is_readable( EEMTS_PLUGIN_DIR . self::CSS_FILE );
	}

	/**
	 * Screens React will render on this page view ([] when the bundle is missing).
	 *
	 * @return list<string>
	 */
	public static function active_screens(): array {
		return self::bundle_available() ? self::screens_for_request() : [];
	}

	/**
	 * Versioned asset URL; the file time busts browser and service-worker caches on every rebuild.
	 */
	public static function asset_url( string $rel ): string {
		$mtime = @filemtime( EEMTS_PLUGIN_DIR . $rel );
		return EEMTS_PLUGIN_URL . $rel . '?ver=' . rawurlencode( EEMTS_VERSION . ( $mtime ? '.' . $mtime : '' ) );
	}

	/**
	 * Value for window.EEMTS_CONFIG.react.
	 *
	 * @return array{screens: list<string>, available: bool}
	 */
	public static function client_config(): array {
		return [
			'screens'   => self::active_screens(),
			'available' => self::bundle_available(),
		];
	}

	/** <link> for the React stylesheet, or '' when no screen is active. */
	public static function style_tag(): string {
		if ( ! self::active_screens() ) {
			return '';
		}
		return '<link href="' . esc_url( self::asset_url( self::CSS_FILE ) ) . '" rel="stylesheet">' . "\n";
	}

	/** <script type="module"> for the React bundle (must follow state.min.js), or '' when no screen is active. */
	public static function script_tag(): string {
		if ( ! self::active_screens() ) {
			return '';
		}
		return '<script type="module" src="' . esc_url( self::asset_url( self::JS_FILE ) ) . '"></script>' . "\n";
	}

	/**
	 * Bundle and ES-chunk URLs for the service-worker precache when screens are enabled site-wide.
	 * Chunk URLs omit `?ver=` so they match browser relative `import('./chunks/...')` requests offline,
	 * while PwaHandler hashes every chunk's mtime into the shell cache version on every rebuild.
	 *
	 * @return list<string>
	 */
	public static function precache_urls(): array {
		if ( ! self::bundle_available() || ! self::enabled_screens() ) {
			return [];
		}
		$urls = [ self::asset_url( self::JS_FILE ), self::asset_url( self::CSS_FILE ) ];
		foreach ( self::chunk_files() as $chunk ) {
			$urls[] = EEMTS_PLUGIN_URL . $chunk;
		}
		return $urls;
	}
}
