<?php
/**
 * Builds the distributable plugin ZIP: dist/eemts-ministry-tracker-vX.Y.Z.zip
 *
 * Usage:  php bin/build-plugin-zip.php [--out=<dir>]      (or: composer build:zip)
 *
 * Only files under eemts-ministry-tracker/ are packaged, rooted at "eemts-ministry-tracker/".
 * Development files (tests/, vendor/, Composer and PHPUnit config, caches, VCS metadata, previous
 * ZIPs) are excluded even if someone copies them into the plugin folder. The build fails unless the
 * archive holds exactly EEMTS_ZIP_EXPECTED_FILES non-empty files (CLAUDE.md §2.5 / Gate 1) and the
 * React bundle (assets/react/) is a production build.
 */

declare( strict_types=1 );

const EEMTS_ZIP_PLUGIN_SLUG     = 'eemts-ministry-tracker';
const EEMTS_ZIP_EXPECTED_FILES  = 284;
const EEMTS_ZIP_REACT_BUNDLE    = 'assets/react/eemts-react.min.js';

/**
 * The bundled icons in assets/icons/. Replace them with real artwork by overwriting these files (same
 * names, real PNGs) and rebuilding; never by editing a finished ZIP. Shape rules come from how each is
 * used: the badge is forced to 56x56 in emails and is the favicon, and the PWA manifest declares the
 * app icons as exactly 192x192 and 512x512. Emails embed every icon as image/png.
 */
const EEMTS_ZIP_ICONS = [
	'ee-badge.png'        => 'square',
	'ee-emblem-dark.png'  => 'any',
	'ee-emblem-light.png' => 'any',
	'ee-logo-dark.png'    => 'any',
	'ee-logo-light.png'   => 'any',
	'eemts-icon-192.png'  => '192x192',
	'eemts-icon-512.png'  => '512x512',
];

/**
 * True when a path (relative to the plugin folder, forward slashes) must never ship.
 */
function eemts_zip_should_exclude( string $rel_path ): bool {
	$rel_path = ltrim( str_replace( '\\', '/', $rel_path ), '/' );
	$segments = explode( '/', $rel_path );
	$basename = strtolower( (string) end( $segments ) );

	$excluded_dirs = [ 'tests', 'test', 'vendor', 'node_modules', '.git', '.github', '.idea', '.vscode', '.phpunit.cache', 'dist', 'bin', '.claude' ];
	// React sources live at the repository root; only a top-level frontend/ is dev-only (includes/Frontend/ ships).
	if ( count( $segments ) > 1 && 'frontend' === $segments[0] ) {
		return true;
	}
	foreach ( array_slice( $segments, 0, -1 ) as $dir ) {
		if ( in_array( strtolower( $dir ), $excluded_dirs, true ) ) {
			return true;
		}
	}

	$excluded_files = [
		'composer.json', 'composer.lock', 'phpunit.xml', 'phpunit.xml.dist', '.phpunit.result.cache',
		'.gitignore', '.gitattributes', '.editorconfig', '.ds_store', 'thumbs.db', 'package.json',
		'package-lock.json', 'audit_report.md', 'claude.md', 'patchwork.json', 'vite.config.ts', 'tsconfig.json',
		'desktop.ini',
	];
	if ( in_array( $basename, $excluded_files, true ) ) {
		return true;
	}

	return (bool) preg_match( '/\.(zip|log|bak|tmp|swp)$|~$/', $basename );
}

/**
 * Lists the files to package as [ zip entry name => absolute path ], sorted.
 *
 * @return array<string, string>
 */
function eemts_zip_collect_files( string $plugin_dir ): array {
	$plugin_dir = rtrim( str_replace( '\\', '/', $plugin_dir ), '/' );
	$files      = [];
	$iterator   = new RecursiveIteratorIterator(
		new RecursiveDirectoryIterator( $plugin_dir, FilesystemIterator::SKIP_DOTS ),
		RecursiveIteratorIterator::LEAVES_ONLY
	);
	foreach ( $iterator as $file ) {
		/** @var SplFileInfo $file */
		if ( ! $file->isFile() || $file->isLink() ) {
			continue;
		}
		$abs = str_replace( '\\', '/', $file->getPathname() );
		$rel = substr( $abs, strlen( $plugin_dir ) + 1 );
		if ( eemts_zip_should_exclude( $rel ) ) {
			continue;
		}
		$files[ EEMTS_ZIP_PLUGIN_SLUG . '/' . $rel ] = $abs;
	}
	ksort( $files, SORT_STRING );
	return $files;
}

/**
 * The React bundle must exist and be a production build (`npm run build`, not `npm run watch`).
 */
function eemts_zip_assert_react_bundle( string $plugin_dir ): void {
	$bundle = rtrim( str_replace( '\\', '/', $plugin_dir ), '/' ) . '/' . EEMTS_ZIP_REACT_BUNDLE;
	if ( ! is_file( $bundle ) ) {
		throw new RuntimeException( 'React bundle missing: run `npm ci && npm run build` at the repository root.' );
	}
	if ( ! preg_match( '/build:\s*[`"\x27]production[`"\x27]/', (string) file_get_contents( $bundle ) ) ) {
		throw new RuntimeException( 'React bundle is a development build: run `npm run build` before packaging.' );
	}
}

/**
 * The icons in assets/icons/ must be exactly the EEMTS_ZIP_ICONS files (names are case-sensitive on the
 * server), each a real PNG of the right shape. Reports every problem at once.
 */
function eemts_zip_assert_icons( string $plugin_dir ): void {
	$dir      = rtrim( str_replace( '\\', '/', $plugin_dir ), '/' ) . '/assets/icons';
	$present  = is_dir( $dir ) ? array_values( array_filter(
		(array) scandir( $dir ),
		static fn ( $f ): bool => is_file( "{$dir}/{$f}" ) && ! eemts_zip_should_exclude( "assets/icons/{$f}" )
	) ) : [];
	$problems = [];

	foreach ( array_diff( $present, array_keys( EEMTS_ZIP_ICONS ) ) as $extra ) {
		$problems[] = "{$extra} is not one of the bundled icon names (replace an existing file instead of adding one)";
	}
	foreach ( EEMTS_ZIP_ICONS as $name => $rule ) {
		if ( ! in_array( $name, $present, true ) ) {
			$problems[] = "{$name} is missing (names must match exactly, including lower case)";
			continue;
		}
		$path = "{$dir}/{$name}";
		$info = "\x89PNG\r\n\x1a\n" === (string) file_get_contents( $path, false, null, 0, 8 ) ? getimagesize( $path ) : false;
		if ( false === $info || IMAGETYPE_PNG !== $info[2] ) {
			$problems[] = "{$name} is not a real PNG (save or export it as PNG; renaming a JPG or WebP is not enough)";
			continue;
		}
		[ $w, $h ] = $info;
		if ( 'square' === $rule && $w !== $h ) {
			$problems[] = "{$name} must be square, but it is {$w}x{$h}";
		} elseif ( 'any' !== $rule && 'square' !== $rule && "{$w}x{$h}" !== $rule ) {
			$problems[] = "{$name} must be exactly {$rule} pixels, but it is {$w}x{$h}";
		}
	}

	if ( $problems ) {
		throw new RuntimeException( "Icons in assets/icons/ need fixing:\n  - " . implode( "\n  - ", $problems ) );
	}
}

function eemts_zip_read_version( string $plugin_dir ): string {
	$main = (string) file_get_contents( $plugin_dir . '/' . EEMTS_ZIP_PLUGIN_SLUG . '.php' );
	if ( ! preg_match( "/define\(\s*'EEMTS_VERSION',\s*'(\d+\.\d+\.\d+)'\s*\)/", $main, $m ) ) {
		throw new RuntimeException( 'Could not read EEMTS_VERSION from the main plugin file.' );
	}
	return $m[1];
}

/**
 * Self-check of a finished archive, run before it is moved into place. Throws if WordPress could fail to
 * unpack it. Checks, in order:
 *  - libzip opens it with its strict consistency check (WordPress's first choice, ZipArchive);
 *  - the headers walk cleanly the way PclZip reads them (WordPress's fallback, which gives
 *    "PCLZIP_ERR_BAD_FORMAT (-10) : Invalid archive structure" when they do not);
 *  - every file is present once and reads back byte-for-byte equal to its source.
 *
 * @param array<string, string> $files [ zip entry name => absolute source path ], as packaged.
 */
function eemts_zip_verify( string $zip_path, array $files ): void {
	$fail = static function ( string $why ) use ( $zip_path ): never {
		throw new RuntimeException( 'ZIP self-check failed for ' . basename( $zip_path ) . ": {$why}" );
	};

	$zip  = new ZipArchive();
	$open = $zip->open( $zip_path, ZipArchive::CHECKCONS );
	if ( true !== $open ) {
		$fail( "ZipArchive rejects it (libzip error {$open})" );
	}
	try {
		$file_entries = 0;
		for ( $i = 0; $i < $zip->numFiles; $i++ ) {
			$name = (string) $zip->getNameIndex( $i );
			if ( ! str_ends_with( $name, '/' ) ) {
				++$file_entries;
			}
		}
		if ( count( $files ) !== $file_entries ) {
			$fail( sprintf( 'it holds %d files, expected %d', $file_entries, count( $files ) ) );
		}
		foreach ( $files as $entry => $abs ) {
			$data = $zip->getFromName( (string) $entry );
			if ( false === $data ) {
				$fail( "{$entry} is missing or unreadable" );
			}
			if ( $data !== file_get_contents( $abs ) ) {
				$fail( "{$entry} does not match its source file" );
			}
		}
	} finally {
		$zip->close();
	}

	eemts_zip_verify_structure( $zip_path, $fail );
}

/**
 * Walks the central directory and every local file header the way PclZip does. A single wrong size or
 * offset here is what makes every later file unreadable to WordPress's fallback unzipper.
 *
 * @param callable(string): never $fail
 */
function eemts_zip_verify_structure( string $zip_path, callable $fail ): void {
	$data = (string) file_get_contents( $zip_path );
	$size = strlen( $data );
	$eocd = strrpos( $data, "PK\x05\x06" );
	if ( false === $eocd || $eocd + 22 > $size ) {
		$fail( 'no end-of-central-directory record' );
	}
	$end = unpack( 'vdisk/vcd_disk/vdisk_entries/ventries/Vcd_size/Vcd_offset/vcomment_len', substr( $data, $eocd + 4, 18 ) );
	if ( $eocd + 22 + $end['comment_len'] !== $size ) {
		$fail( 'unexpected bytes after the end-of-central-directory record' );
	}
	if ( $end['disk_entries'] !== $end['entries'] || $end['cd_offset'] + $end['cd_size'] !== $eocd ) {
		$fail( 'the central directory is not where the end record says it is' );
	}

	$pos = $end['cd_offset'];
	for ( $i = 0; $i < $end['entries']; $i++ ) {
		if ( "PK\x01\x02" !== substr( $data, $pos, 4 ) ) {
			$fail( "central directory entry #{$i} has a bad signature" );
		}
		$c    = unpack( 'vmade/vneed/vflag/vmethod/vtime/vdate/Vcrc/Vcsize/Vusize/vname_len/vextra_len/vcomment_len/vdisk/viattr/Vxattr/Voffset', substr( $data, $pos + 4, 42 ) );
		$name = substr( $data, $pos + 46, $c['name_len'] );
		$off  = $c['offset'];

		if ( "PK\x03\x04" !== substr( $data, $off, 4 ) ) {
			$fail( "{$name}: no local file header at offset {$off}" );
		}
		$l = unpack( 'vneed/vflag/vmethod/vtime/vdate/Vcrc/Vcsize/Vusize/vname_len/vextra_len', substr( $data, $off + 4, 26 ) );
		if ( substr( $data, $off + 30, $l['name_len'] ) !== $name ) {
			$fail( "{$name}: its local header names a different file" );
		}
		$sizes_in_local = 0 === ( $l['flag'] & 0x08 ); // Bit 3 set = sizes follow the data instead.
		if ( $l['method'] !== $c['method'] || ( $sizes_in_local && ( $l['crc'] !== $c['crc'] || $l['csize'] !== $c['csize'] || $l['usize'] !== $c['usize'] ) ) ) {
			$fail( "{$name}: its local header and central directory entry disagree" );
		}
		if ( $off + 30 + $l['name_len'] + $l['extra_len'] + $c['csize'] > $end['cd_offset'] ) {
			$fail( "{$name}: its data runs into the central directory" );
		}
		$pos += 46 + $c['name_len'] + $c['extra_len'] + $c['comment_len'];
	}
	if ( $pos !== $eocd ) {
		$fail( 'the central directory has more entries than the end record counts' );
	}
}

/**
 * Builds the ZIP and returns its path. Throws on any problem (nothing is left half-written), including
 * a failed self-check of the finished archive (eemts_zip_verify).
 */
function eemts_zip_build( string $plugin_dir, string $out_dir, int $expected = EEMTS_ZIP_EXPECTED_FILES, bool $flat = false ): string {
	if ( ! class_exists( ZipArchive::class ) ) {
		throw new RuntimeException( 'The PHP zip extension is required.' );
	}
	$files = eemts_zip_collect_files( $plugin_dir );

	$empty = array_keys( array_filter( $files, static fn ( string $abs ): bool => 0 === filesize( $abs ) ) );
	if ( $empty ) {
		throw new RuntimeException( 'Empty files would ship: ' . implode( ', ', $empty ) );
	}
	eemts_zip_assert_react_bundle( $plugin_dir );
	eemts_zip_assert_icons( $plugin_dir );
	if ( $expected > 0 && count( $files ) !== $expected ) {
		throw new RuntimeException( sprintf( 'Expected %d files but found %d. Update the count (CLAUDE.md §2.5) if a file was added or removed on purpose.', $expected, count( $files ) ) );
	}

	if ( ! is_dir( $out_dir ) && ! mkdir( $out_dir, 0775, true ) && ! is_dir( $out_dir ) ) {
		throw new RuntimeException( "Cannot create output directory {$out_dir}" );
	}
	$zip_name = $flat
		? EEMTS_ZIP_PLUGIN_SLUG . '.zip'
		: EEMTS_ZIP_PLUGIN_SLUG . '-v' . eemts_zip_read_version( $plugin_dir ) . '.zip';
	$zip_path = rtrim( $out_dir, '/\\' ) . '/' . $zip_name;
	$tmp_path = $zip_path . '.tmp';
	@unlink( $tmp_path );

	if ( $flat ) {
		$prefix     = EEMTS_ZIP_PLUGIN_SLUG . '/';
		$flat_files = [];
		foreach ( $files as $entry => $abs ) {
			$flat_files[ substr( $entry, strlen( $prefix ) ) ] = $abs;
		}
		$files = $flat_files;
	}

	$zip = new ZipArchive();
	if ( true !== $zip->open( $tmp_path, ZipArchive::CREATE | ZipArchive::OVERWRITE ) ) {
		throw new RuntimeException( "Cannot write {$tmp_path}" );
	}
	// Emit explicit forward-slash directory entries first (0755) for maximum WordPress / ZipArchive / PclZip compatibility.
	$dirs = $flat ? [] : [ EEMTS_ZIP_PLUGIN_SLUG => true ];
	foreach ( array_keys( $files ) as $entry ) {
		$dir = dirname( $entry );
		while ( '' !== $dir && '.' !== $dir && ! isset( $dirs[ $dir ] ) ) {
			$dirs[ $dir ] = true;
			$dir          = dirname( $dir );
		}
	}
	$dir_list = array_keys( $dirs );
	sort( $dir_list, SORT_STRING );
	foreach ( $dir_list as $dir ) {
		$zip->addEmptyDir( $dir );
		$zip->setExternalAttributesName( $dir . '/', ZipArchive::OPSYS_UNIX, 040755 << 16 );
	}
	foreach ( $files as $entry => $abs ) {
		$zip->addFile( $abs, $entry );
		$zip->setExternalAttributesName( $entry, ZipArchive::OPSYS_UNIX, 0100644 << 16 );
	}
	if ( ! $zip->close() ) {
		@unlink( $tmp_path );
		throw new RuntimeException( "Cannot finish writing {$tmp_path}" );
	}

	try {
		eemts_zip_verify( $tmp_path, $files );
	} catch ( RuntimeException $e ) {
		@unlink( $tmp_path );
		throw $e;
	}

	if ( ! rename( $tmp_path, $zip_path ) ) {
		@unlink( $tmp_path );
		throw new RuntimeException( "Cannot move archive into place at {$zip_path}" );
	}
	return $zip_path;
}

// Run only when executed directly (the test suite includes this file to test the functions).
if ( PHP_SAPI === 'cli' && isset( $argv[0] ) && realpath( $argv[0] ) === __FILE__ ) {
	$root    = dirname( __DIR__ );
	$out_dir = $root . '/dist';
	$flat    = false;
	foreach ( array_slice( $argv, 1 ) as $arg ) {
		if ( 0 === strpos( $arg, '--out=' ) ) {
			$out_dir = substr( $arg, 6 );
		} elseif ( '--flat' === $arg ) {
			$flat = true;
		}
	}
	try {
		$path = eemts_zip_build( $root . '/' . EEMTS_ZIP_PLUGIN_SLUG, $out_dir, EEMTS_ZIP_EXPECTED_FILES, $flat );
		fwrite( STDOUT, "Built {$path} (" . EEMTS_ZIP_EXPECTED_FILES . " files)\n" );
		exit( 0 );
	} catch ( Throwable $e ) {
		fwrite( STDERR, 'Build failed: ' . $e->getMessage() . "\n" );
		exit( 1 );
	}
}
