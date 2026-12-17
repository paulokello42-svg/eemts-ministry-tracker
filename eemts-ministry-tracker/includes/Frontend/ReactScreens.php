<?php
namespace EEMTS\Frontend;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * The React portal: which React screens and features exist, plus the tags, client config and
 * service-worker precache list for the bundle built from frontend/ into assets/react/.
 *
 * Since the legacy portal UI was retired, React renders every tab, form, overlay and the sign-in
 * screen, so every screen and feature is always on. The old per-screen switch (the
 * eemts_react_screens option, its filter and the ?eemts_react= preview) is ignored: switching a
 * screen off would only leave an empty tab, and switching them all off left a blank page with no
 * sign-in screen. A stale saved option is reported in WP Admin → System Health and can be deleted
 * there (or with: wp option delete eemts_react_screens).
 */
class ReactScreens {

	/** Legacy per-screen option; ignored, kept only so WP Admin can report and delete it. */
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
	 * Every screen, then every feature.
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
	 * Screens and features React renders: always all of them (there is no legacy UI to fall back to).
	 *
	 * @return list<string>
	 */
	public static function enabled_screens(): array {
		return self::all_ids();
	}

	/** Whether a stale per-screen choice from before the legacy UI was retired is still stored (it is ignored). */
	public static function has_saved_choice(): bool {
		return null !== get_option( self::OPTION, null );
	}

	/** Deletes the stale per-screen option. */
	public static function clear_saved_choice(): void {
		delete_option( self::OPTION );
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
		return self::bundle_available() ? self::enabled_screens() : [];
	}

	/**
	 * Opaque short hash for cache busting without exposing raw plugin version strings in HTML.
	 */
	public static function asset_version_hash( string $rel ): string {
		$mtime = @filemtime( EEMTS_PLUGIN_DIR . $rel );
		return substr( hash( 'sha256', EEMTS_VERSION . '|' . (string) $mtime ), 0, 10 );
	}

	/**
	 * Versioned asset URL; the opaque hash busts browser and service-worker caches on every rebuild.
	 */
	public static function asset_url( string $rel ): string {
		return EEMTS_PLUGIN_URL . $rel . '?v=' . rawurlencode( self::asset_version_hash( $rel ) );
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

	/**
	 * <link> for the React stylesheet. Always printed: the portal has no other UI, and when the file
	 * is missing the shell's boot watchdog shows a recovery message instead of a blank page.
	 */
	public static function style_tag(): string {
		return '<link href="' . esc_url( self::asset_url( self::CSS_FILE ) ) . '" rel="stylesheet">' . "\n";
	}

	/** <script type="module"> for the React bundle. Always printed (see style_tag()). */
	public static function script_tag( string $nonce = '' ): string {
		$nonce_attr = '' !== $nonce ? ' nonce="' . esc_attr( $nonce ) . '"' : '';
		return '<script type="module"' . $nonce_attr . ' src="' . esc_url( self::asset_url( self::JS_FILE ) ) . '"></script>' . "\n";
	}

	/** Per-request nonce for the portal shell's own <script> tags (6.9.6, audit P2-3). */
	public static function csp_nonce(): string {
		static $nonce = '';
		if ( '' === $nonce ) {
			$nonce = rtrim( strtr( base64_encode( random_bytes( 18 ) ), '+/', '-_' ), '=' );
		}
		return $nonce;
	}

	/** scheme://host[:port] of a URL, or '' for a relative or unusable one. */
	public static function url_origin( string $url ): string {
		$parts = parse_url( trim( $url ) );
		if ( ! is_array( $parts ) || empty( $parts['host'] ) || ! in_array( strtolower( (string) ( $parts['scheme'] ?? '' ) ), [ 'http', 'https' ], true ) ) {
			return '';
		}
		return strtolower( $parts['scheme'] . '://' . $parts['host'] ) . ( isset( $parts['port'] ) ? ':' . (int) $parts['port'] : '' );
	}

	/**
	 * Content-Security-Policy for the portal shell (6.9.6, audit P2-3). Scripts run only from this
	 * site, the plugin's asset host, Chart.js on jsDelivr (also pinned by SRI) and Google Sign-In;
	 * inline scripts need the nonce. Images and network calls are limited to the hosts the portal
	 * uses. Styles stay open: the React screens and legacy islands set many inline styles.
	 *
	 * @param list<string> $image_urls Admin-configured brand images (logos, favicon, app icon).
	 */
	public static function content_security_policy( string $nonce, array $image_urls = [], string $rest_url = '' ): string {
		$plugin_origin = self::url_origin( EEMTS_PLUGIN_URL );
		$rest_origin   = self::url_origin( $rest_url );

		$script = [ "'self'", "'nonce-{$nonce}'", 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/', 'https://accounts.google.com/gsi/client' ];
		$img    = [ "'self'", 'data:', 'blob:', 'https://flagcdn.com', 'https://cdn.jsdelivr.net/gh/lipis/flag-icons@7.2.3/', 'https://drive.google.com', 'https://*.googleusercontent.com' ];
		$connect = [ "'self'", 'https://accounts.google.com/gsi/' ];
		if ( '' !== $plugin_origin ) {
			$script[]  = $plugin_origin;
			$img[]     = $plugin_origin;
			$connect[] = $plugin_origin;
		}
		if ( '' !== $rest_origin ) {
			$connect[] = $rest_origin;
			$img[]     = $rest_origin; // story photos come from GET /media/{id}
		}
		foreach ( $image_urls as $u ) {
			$o = self::url_origin( (string) $u );
			if ( '' !== $o ) {
				$img[] = $o;
			}
		}

		$directives = [
			'script-src'      => array_values( array_unique( $script ) ),
			'img-src'         => array_values( array_unique( $img ) ),
			'connect-src'     => array_values( array_unique( $connect ) ),
			'frame-ancestors' => [ "'self'" ],
			'object-src'      => [ "'none'" ],
			'base-uri'        => [ "'self'" ],
		];
		$out = [];
		foreach ( $directives as $name => $sources ) {
			$out[] = $name . ' ' . implode( ' ', $sources );
		}
		return implode( '; ', $out );
	}

	/**
	 * Bundle and ES-chunk URLs for the service-worker precache. Chunk file names carry a content hash
	 * (vite.config.ts), so one URL never serves two different builds; they omit `?ver=` so they match
	 * the browser's relative `import('./chunks/...')` requests offline.
	 *
	 * @return list<string>
	 */
	public static function precache_urls(): array {
		if ( ! self::bundle_available() ) {
			return [];
		}
		$urls = [ self::asset_url( self::JS_FILE ), self::asset_url( self::CSS_FILE ) ];
		foreach ( self::chunk_files() as $chunk ) {
			$urls[] = EEMTS_PLUGIN_URL . $chunk;
		}
		return $urls;
	}
}
