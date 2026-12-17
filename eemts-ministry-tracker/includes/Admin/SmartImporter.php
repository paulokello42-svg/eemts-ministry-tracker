<?php
namespace EEMTS\Admin;

use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Auth\UserManager;
use EEMTS\Database\Installer;
use EEMTS\Geography\JurisdictionManager;
use EEMTS\Geography\WorldNations;
use EEMTS\Logging\SystemLogger;
use EEMTS\Programs\ProgramRegistry;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Handles Smart Importer parsing, sanitization, deduplication, ledger cleanup, and batch execution.
 */
class SmartImporter {
	public static function parse_csv_rows_php( string $raw ): array {
		if ( strncmp( $raw, "\xFF\xFE", 2 ) === 0 || strncmp( $raw, "\xFE\xFF", 2 ) === 0 ) {
			if ( function_exists( 'mb_convert_encoding' ) ) {
				$raw = (string) mb_convert_encoding( $raw, 'UTF-8', 'UTF-16' );
			}
		}
		$raw = (string) preg_replace( '/^\xEF\xBB\xBF/', '', $raw );
		$raw = trim( $raw );
		if ( '' === $raw ) {
			return [];
		}

		$first_line = strtok( $raw, "\r\n" ) ?: '';
		$delim      = ( strpos( $first_line, "\t" ) !== false && strpos( $first_line, ',' ) === false ) ? "\t" : ',';

		$fp = fopen( 'php://temp', 'r+' );
		if ( false === $fp ) {
			return [];
		}
		fwrite( $fp, $raw );
		rewind( $fp );

		$rows = [];
		while ( ( $parsed = fgetcsv( $fp, 0, $delim, '"', '\\' ) ) !== false ) {
			$clean_row = array_map(
				static function ( $v ): string {
					$s          = (string) $v;
					$valid_utf8 = ( 1 === preg_match( '//u', $s ) ) && ( ! function_exists( 'seems_utf8' ) || seems_utf8( $s ) );
					if ( ! $valid_utf8 ) {
						if ( function_exists( 'mb_convert_encoding' ) ) {
							$s = (string) mb_convert_encoding( $s, 'UTF-8', 'Windows-1252' );
						} elseif ( function_exists( 'iconv' ) ) {
							$conv = @iconv( 'Windows-1252', 'UTF-8//IGNORE', $s );
							if ( is_string( $conv ) ) {
								$s = $conv;
							}
						}
					}
					if ( function_exists( 'wp_check_invalid_utf8' ) ) {
						$s = wp_check_invalid_utf8( $s, true );
					}
					if ( class_exists( '\EEMTS\Database\Installer' ) ) {
						$s = Installer::repair_mojibake_string( $s );
					}
					return trim( $s );
				},
				$parsed
			);
			if ( ! empty( array_filter( $clean_row, static fn( $v ) => '' !== $v ) ) ) {
				$rows[] = $clean_row;
			}
		}
		fclose( $fp );
		return $rows;
	}

	public static function extract_headers_and_data_php( array $rows ): array {
		$best_idx   = 0;
		$best_score = -1;
		$limit      = min( 15, count( $rows ) );

		for ( $r = 0; $r < $limit; $r++ ) {
			$cand = $rows[ $r ];
			$non_empty = array_filter( $cand, static fn( $v ) => '' !== trim( (string) $v ) );
			if ( count( $non_empty ) < 2 ) {
				continue;
			}
			$score = 0;
			foreach ( $cand as $cell ) {
				$c = strtolower( trim( (string) $cell ) );
				if ( '' === $c ) {
					continue;
				}
				if ( preg_match( '/^(event code|impl\.?\s*code|implementation code|nation|country|start date|end date|host church|church name|location|#\s*churches|#\s*participants|material language|status|tb used|ab used|init\s+|full name|email)/i', $c ) ) {
					$score += 4;
				} elseif ( null !== self::parse_matrix_stock_header_php( (string) $cell ) ) {
					$score += 3;
				}
			}
			if ( $score > $best_score ) {
				$best_score = $score;
				$best_idx   = $r;
			}
		}

		if ( $best_score <= 0 ) {
			$best_idx = 0;
		}

		return [
			'headerIdx' => $best_idx,
			'headers'   => $rows[ $best_idx ] ?? [],
			'dataRows'  => array_slice( $rows, $best_idx + 1 ),
		];
	}

	public static function server_guess_column_map_php( array $headers, string $dataset, array $sample_rows = [] ): array {
		$map  = [];
		$used = [];
		$synonyms = [
			'code'                         => [ 'event code', 'workshop code', 'impl code', 'implementation code', 'record code', 'code', 'ref' ],
			'req_code'                     => [ 'request code', 'req code', 'restock code', 'code' ],
			'program'                      => [ 'training program', 'program', 'course', 'curriculum' ],
			'nation'                       => [ 'nation (auto)', 'nation auto', 'nation', 'country', 'nation name', 'country name', 'scope key' ],
			'continent'                    => [ 'continent', 'continent name' ],
			'region'                       => [ 'region', 'region name', 'subregion' ],
			'iso_code'                     => [ 'iso', 'iso code', 'iso3', 'country code' ],
			'start_date'                   => [ 'start dates', 'start date', 'startdate', 'date started', 'event date', 'start' ],
			'end_date'                     => [ 'end dates', 'end date', 'enddate', 'date ended', 'completion date', 'finish date', 'end' ],
			'grad_date'                    => [ 'expected / actual graduation date', 'graduation date', 'grad dates', 'grad date', 'dist date', 'distribution date' ],
			'host'                         => [ 'host church / org', 'host church', 'host', 'leader', 'facilitator', 'trainer' ],
			'church'                       => [ 'host church / org', 'host church', 'church name', 'class name', 'church', 'host' ],
			'location'                     => [ 'location / venue / city', 'location / city', 'location', 'venue', 'city', 'town', 'district', 'address' ],
			'churches'                     => [ 'churches (# churches)', '# churches', 'no of churches', 'no. of churches', 'number of churches', 'churches trained', 'churches', 'church count' ],
			'participants'                 => [ 'trainees (# participants)', '# participants (trainees)', 'participants (trainees)', '# participants', '# trainees', 'participants', 'trainees', 'teachers trained', 'trained' ],
			'target'                       => [ 'target children', 'target youth', 'target participants', 'target' ],
			'enrolled'                     => [ 'actual enrolled', 'current enrolled', 'enrolled participants', 'enrolled' ],
			'graduated'                    => [ 'graduated children', 'graduated participants', 'graduated', 'grads' ],
			'materials_issued'             => [ 'abs issued', 'ab issued', 'materials issued', 'books issued', 'issued' ],
			'materials_used'               => [ 'abs used', 'materials used', 'books used' ],
			'continuing'                   => [ 'continuing (yes/no)', 'continuing next semester', 'continuing', 'continue', 'next semester' ],
			'reason_text'                  => [ 'halt / no-continue reason', 'halt reason', 'non-continue reason', 'reason', 'notes' ],
			'cancel_reason'                => [ 'notes / cancellation reason', 'cancellation reason', 'cancel reason', 'notes', 'reason' ],
			'semester'                     => [ 'current semester', 'semester', 'sem', 'term' ],
			'status'                       => [ 'semester status', 'workshop status', 'implementation status', 'status', 'state', 'stage' ],
			'tb_used'                      => [ 'tbs used', 'tb used', 'primary book', 'teacher book', 'teachers book' ],
			'ab_used'                      => [ 'abs used', 'ab used', 'secondary book', 'activity book', 'workbook' ],
			'ab_impl'                      => [ 'ab implementation', 'ab impl.', 'ab impl', 'ab to impl' ],
			'trainee_paid_books'           => [ 'books paid by trainee', 'trainee paid books', 'paid by trainee' ],
			'materials_issued_by_national' => [ 'issued by national ministry', 'issued by national', 'materials issued by national', 'national issued' ],
			'init_qty'                     => [ 'init qty', 'initial opening stock', 'initial stock', 'opening stock', 'quantity', 'qty', 'stock' ],
			'quantity'                     => [ 'quantity requested', 'quantity', 'qty', 'books requested', 'amount' ],
			'language'                     => [ 'material language', 'language', 'lang' ],
			'material_type'                => [ 'material type', 'material', 'book type' ],
			'plan_year'                    => [ 'plan year', 'target year', 'year' ],
			'target_events'                => [ 'target events', 'planned events', 'annual target', 'events target' ],
			'record_code'                  => [ 'linked workshop / impl code', 'record code', 'event code', 'workshop code', 'impl code', 'code' ],
			'record_type'                  => [ 'record type', 'entity type', 'type' ],
			'story_title'                  => [ 'story title', 'title', 'headline' ],
			'story_type'                   => [ 'story category', 'story type' ],
			'subject_role'                 => [ 'subject role', 'person role' ],
			'story_caption'                => [ 'story / testimony text', 'story caption', 'testimony', 'caption', 'narrative', 'summary' ],
			'direct_quote'                 => [ 'direct quote', 'quote' ],
			'multiplication_depth'         => [ 'multiplication depth', 'generations', 'depth' ],
			'consent_status'               => [ 'consent status', 'consent', 'safeguarding' ],
			'drive_url'                    => [ 'google drive story folder / link', 'drive folder link', 'stories?', 'stories', 'story folder', 'drive link', 'drive url', 'google drive', 'folder', 'drive' ],
			'full_name'                    => [ 'member full name', 'full name', 'name', 'leader name', 'member name' ],
			'first_name'                   => [ 'first name', 'given name' ],
			'last_name'                    => [ 'last name', 'surname', 'family name' ],
			'email'                        => [ 'email address', 'email', 'user email' ],
			'role'                         => [ 'leadership / ministry role', 'user role', 'role', 'position' ],
			'phone_country_code'           => [ 'phone dial code', 'phone code', 'dial code' ],
			'phone_number'                 => [ 'phone number', 'phone', 'mobile', 'whatsapp' ],
			'jurisdiction_scope'           => [ 'jurisdiction scope', 'jurisdiction', 'scope' ],
			'programs'                     => [ 'restricted programs', 'allowed programs', 'programs' ],
			'is_comms'                     => [ 'communications role', 'is comms', 'comms' ],
			'group_type'                   => [ 'group type', 'group', 'board or staff' ],
			'role_title'                   => [ 'board / staff title', 'role title', 'board role', 'staff title', 'title' ],
			'year_joined'                  => [ 'year joined', 'joined', 'start year' ],
			'expertise_area'               => [ 'expertise area', 'expertise', 'specialty' ],
			'member_status'                => [ 'member status', 'active status' ],
			'year_left'                    => [ 'year left', 'left year' ],
			'affiliation'                  => [ 'church / org affiliation', 'affiliation', 'organization', 'home church' ],
			'city'                         => [ 'office city', 'city', 'town' ],
			'bio'                          => [ 'short bio', 'biography', 'bio' ],
			'nd_name'                      => [ 'national director name', 'national director', 'nd name' ],
			'nd_email'                     => [ 'national director email', 'nd email' ],
			'coord_name'                   => [ 'teacher / coordinator name', 'coordinator name', 'coordinator', 'coord name' ],
			'coord_phone'                  => [ 'coordinator phone number', 'coordinator phone', 'coord phone' ],
			'coord_email'                  => [ 'coordinator email address', 'coordinator email', 'coord email' ],
			'ee_started_year'              => [ 'ee started year', 'ee started', 'founded year' ],
			'multiplying_status'           => [ 'multiplying status', 'nation status' ],
			'multiplying_year'             => [ 'multiplying year' ],
			'gov_reg_status'               => [ 'gov registration status', 'gov reg status', 'registration status' ],
			'gov_reg_year'                 => [ 'gov registration year', 'gov reg year', 'registration year' ],
			'gov_reg_number'               => [ 'gov registration number', 'gov reg number', 'registration number' ],
			'office_city'                  => [ 'national office city', 'office city', 'headquarters' ],
			'about_summary'                => [ 'about ministry summary', 'about summary', 'about' ],
			'prayer_focus'                 => [ 'prayer focus', 'prayer' ],
			'requester_name'               => [ 'requester name', 'requested by' ],
			'requester_email'              => [ 'requester email' ],
			'tracking_info'                => [ 'waybill / tracking info', 'tracking info', 'tracking', 'waybill' ],
			'approver_email'               => [ 'approver email', 'approver' ],
			'notes'                        => [ 'notes', 'remarks', 'comments' ],
		];

		$dataset_allowed = [
			'workshops'          => [ 'code', 'program', 'nation', 'start_date', 'end_date', 'host', 'location', 'churches', 'participants', 'language', 'status', 'tb_used', 'ab_used', 'ab_impl', 'trainee_paid_books', 'cancel_reason', 'story_caption', 'direct_quote', 'drive_url' ],
			'implementations'    => [ 'code', 'program', 'nation', 'church', 'location', 'coord_name', 'coord_phone', 'coord_email', 'start_date', 'end_date', 'grad_date', 'semester', 'language', 'churches', 'participants', 'target', 'enrolled', 'graduated', 'materials_issued', 'materials_issued_by_national', 'materials_used', 'continuing', 'reason_text', 'status', 'story_caption', 'direct_quote', 'drive_url' ],
			'inventory'          => [ 'matrix_stock', 'nation', 'program', 'language', 'material_type', 'init_qty' ],
			'restocks'           => [ 'req_code', 'nation', 'program', 'requester_name', 'requester_email', 'material_type', 'language', 'quantity', 'status', 'tracking_info', 'approver_email', 'notes' ],
			'strategic_plans'    => [ 'nation', 'program', 'plan_year', 'target_events', 'notes' ],
			'stories'            => [ 'record_code', 'record_type', 'program', 'nation', 'story_title', 'story_type', 'subject_role', 'story_caption', 'direct_quote', 'multiplication_depth', 'consent_status', 'drive_url' ],
			'users'              => [ 'full_name', 'first_name', 'last_name', 'email', 'role', 'nation', 'phone_country_code', 'phone_number', 'jurisdiction_scope', 'programs', 'is_comms' ],
			'team'               => [ 'nation', 'scope_type', 'group_type', 'full_name', 'role_title', 'phone_number', 'year_joined', 'expertise_area', 'member_status', 'year_left', 'affiliation', 'city', 'bio' ],
			'profiles_geography' => [ 'continent', 'region', 'nation', 'iso_code', 'nd_name', 'nd_email', 'coord_name', 'coord_email', 'ee_started_year', 'multiplying_status', 'multiplying_year', 'gov_reg_status', 'gov_reg_year', 'gov_reg_number', 'office_city', 'about_summary', 'prayer_focus' ],
		];
		$allowed = $dataset_allowed[ $dataset ] ?? $dataset_allowed['workshops'];

		foreach ( $headers as $idx => $raw_h ) {
			$map[ $idx ] = '';
			$h = strtolower( trim( (string) preg_replace( '/\s+/', ' ', (string) preg_replace( '/[_\/\\\\-]+/', ' ', (string) preg_replace( '/\[[^\]]+\]/', ' ', (string) $raw_h ) ) ) ) );
			if ( '' === $h || in_array( $h, [ 'tb total', 'ab total', 'month', 'quarter', 'year', 'total curr tb', 'total curr ab' ], true ) ) {
				continue;
			}
			if ( 'inventory' === $dataset && null !== self::parse_matrix_stock_header_php( (string) $raw_h ) ) {
				$map[ $idx ] = 'matrix_stock';
				continue;
			}

			// Collect up to 3 sample values for data-type verification
			$s_vals = [];
			foreach ( array_slice( $sample_rows, 0, 5 ) as $sr ) {
				$sv = isset( $sr[ $idx ] ) ? trim( (string) $sr[ $idx ] ) : '';
				if ( '' !== $sv ) {
					$s_vals[] = $sv;
				}
			}
			$has_email = ! empty( $s_vals ) && false !== strpos( $s_vals[0], '@' );
			$has_date  = ! empty( $s_vals ) && (bool) preg_match( '/^(?:\d{4}[-\/]\d{1,2}[-\/]\d{1,2}|\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4}|\d{1,2}-[A-Za-z]{3}-\d{2,4})$/', $s_vals[0] );

			$best_key   = '';
			$best_score = 0;
			foreach ( $allowed as $fkey ) {
				if ( isset( $used[ $fkey ] ) || ! isset( $synonyms[ $fkey ] ) ) {
					continue;
				}
				$sc = 0;
				foreach ( $synonyms[ $fkey ] as $cand ) {
					if ( $h === $cand ) {
						$sc = max( $sc, 100 );
					} elseif ( strlen( $cand ) >= 4 && substr( $h, -strlen( $cand ) ) === $cand ) {
						$sc = max( $sc, 85 );
					} elseif ( strlen( $cand ) >= 4 && strpos( $h, $cand ) !== false ) {
						$sc = max( $sc, 68 + min( 12, (int) floor( strlen( $cand ) / 2 ) ) );
					}
				}
				if ( $has_email && in_array( $fkey, [ 'email', 'coord_email', 'nd_email', 'requester_email', 'approver_email' ], true ) ) {
					$sc += 25;
				} elseif ( $has_email && in_array( $fkey, [ 'coord_name', 'coord_phone', 'full_name', 'host', 'church' ], true ) ) {
					$sc -= 35;
				}
				if ( $has_date && in_array( $fkey, [ 'start_date', 'end_date', 'grad_date' ], true ) ) {
					$sc += 20;
				}
				if ( $sc > $best_score ) {
					$best_score = $sc;
					$best_key   = $fkey;
				}
			}
			if ( $best_score >= 60 && '' !== $best_key ) {
				$map[ $idx ]       = $best_key;
				$used[ $best_key ] = true;
			}
		}
		return $map;
	}

	public static function sanitize_import_text_php( string $raw, int $max_len = 255 ): string {
		$s = trim( $raw );
		if ( '' === $s ) {
			return '';
		}
		$valid_utf8 = ( 1 === preg_match( '//u', $s ) ) && ( ! function_exists( 'seems_utf8' ) || seems_utf8( $s ) );
		if ( ! $valid_utf8 ) {
			if ( function_exists( 'mb_convert_encoding' ) ) {
				$s = (string) mb_convert_encoding( $s, 'UTF-8', 'Windows-1252' );
			} elseif ( function_exists( 'iconv' ) ) {
				$conv = @iconv( 'Windows-1252', 'UTF-8//IGNORE', $s );
				if ( is_string( $conv ) ) {
					$s = $conv;
				}
			}
		}
		if ( function_exists( 'wp_check_invalid_utf8' ) ) {
			$s = wp_check_invalid_utf8( $s, true );
		}
		if ( class_exists( '\EEMTS\Database\Installer' ) ) {
			$s = Installer::repair_mojibake_string( $s );
		}
		$s = (string) preg_replace( '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $s );
		$s = (string) preg_replace( '/\s+/u', ' ', $s );
		$s = trim( $s );
		if ( $max_len > 0 ) {
			$s = function_exists( 'mb_substr' ) ? mb_substr( $s, 0, $max_len, 'UTF-8' ) : substr( $s, 0, $max_len );
		}
		return $s;
	}

	public static function normalize_import_code_php( string $raw ): string {
		$s = self::sanitize_import_text_php( $raw, 60 );
		$s = (string) preg_replace( '/\s+/', '-', $s );
		return strtoupper( trim( $s, '-' ) );
	}

	public static function parse_import_date_php( string $raw, string $fallback = '' ): ?string {
		$val = self::sanitize_import_text_php( $raw, 40 );
		if ( '' === $val ) {
			return '' !== $fallback ? $fallback : null;
		}
		$max_year   = (int) gmdate( 'Y' ) + 5;
		$valid_date = static function ( string $iso ) use ( $max_year ): ?string {
			if ( ! preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', $iso, $m ) ) {
				return null;
			}
			$y = (int) $m[1];
			if ( $y < 1960 || $y > $max_year || ! checkdate( (int) $m[2], (int) $m[3], $y ) ) {
				return null;
			}
			return $iso;
		};
		if ( preg_match( '/^\d{5}(?:\.\d+)?$/', $val ) ) {
			$serial = (int) floor( (float) $val );
			if ( $serial > 20000 && $serial < 80000 ) {
				$unix = ( $serial - 25569 ) * 86400;
				$iso  = $valid_date( gmdate( 'Y-m-d', $unix ) );
				if ( null !== $iso ) {
					return $iso;
				}
			}
		}
		if ( preg_match( '/^\d{4}-\d{2}-\d{2}/', $val ) ) {
			$iso = $valid_date( substr( $val, 0, 10 ) );
			if ( null !== $iso ) {
				return $iso;
			}
			return '' !== $fallback ? $fallback : null;
		}
		$formats = [
			'd-M-Y', 'j-M-Y', 'd/m/Y', 'm/d/Y', 'd-m-Y', 'm-d-Y', 'M d, Y', 'F d, Y', 'Y/m/d', 'd.m.Y',
			'd-M-y', 'j-M-y', 'd/m/y', 'm/d/y', 'd-m-y', 'm-d-y', 'd.m.y',
		];
		foreach ( $formats as $fmt ) {
			$dt = \DateTimeImmutable::createFromFormat( '!' . $fmt, $val );
			// Reject overflowed dates (e.g. "02/13/2025" as d/m/Y rolling into 2026-01-02, or 31 Feb)
			// and reject 2-digit years matched by 'Y' (which PHP parses as year 0025 AD).
			$errs = \DateTimeImmutable::getLastErrors();
			if ( is_array( $errs ) && ( $errs['warning_count'] > 0 || $errs['error_count'] > 0 ) ) {
				continue;
			}
			if ( $dt instanceof \DateTimeImmutable ) {
				$iso = $valid_date( $dt->format( 'Y-m-d' ) );
				if ( null !== $iso ) {
					return $iso;
				}
			}
		}
		$ts = strtotime( $val );
		if ( false !== $ts ) {
			$iso = $valid_date( gmdate( 'Y-m-d', $ts ) );
			if ( null !== $iso ) {
				return $iso;
			}
		}
		return '' !== $fallback ? $fallback : null;
	}

	public static function normalize_material_code_php( string $raw ): string {
		$clean = strtolower( self::sanitize_import_text_php( $raw, 60 ) );
		if ( '' === $clean ) {
			return 'TB';
		}
		if ( 'ab' === $clean || strpos( $clean, 'activity' ) !== false || strpos( $clean, 'secondary' ) !== false || strpos( $clean, 'workbook' ) !== false ) {
			return 'AB';
		}
		return 'TB';
	}

	public static function normalize_import_language_php( string $raw ): string {
		$clean = self::sanitize_import_text_php( $raw, 120 );
		$clean = trim( (string) preg_replace( '/^(?:init(?:ial)?|curr(?:ent)?|opening)\s+/i', '', $clean ) );
		if ( '' === $clean ) {
			return 'English (US)';
		}
		if ( mb_strlen( $clean, 'UTF-8' ) > 35 && preg_match( '/[,;\/|]/', $clean ) ) {
			$parts = preg_split( '/[,;\/|]/', $clean );
			if ( ! empty( $parts[0] ) && '' !== trim( (string) $parts[0] ) ) {
				$clean = trim( (string) $parts[0] );
			}
		}

		$map = [
			'english'         => 'English (US)',
			'english us'      => 'English (US)',
			'english (us)'    => 'English (US)',
			'english uk'      => 'English (UK)',
			'english (uk)'    => 'English (UK)',
			'en'              => 'English (US)',
			'en-us'           => 'English (US)',
			'en-gb'           => 'English (UK)',
			'anglais'         => 'English (US)',
			'french'          => 'French',
			'français'        => 'French',
			'francais'        => 'French',
			'fr'              => 'French',
			'african french'  => 'African French',
			'fr-af'           => 'African French',
			'swahili'         => 'Swahili',
			'kiswahili'       => 'Swahili',
			'sw'              => 'Swahili',
			'kiswahili-congo' => 'Kiswahili-Congo',
			'congo swahili'   => 'Kiswahili-Congo',
			'portuguese'      => 'Portuguese',
			'português'       => 'Portuguese',
			'portugues'       => 'Portuguese',
			'pt'              => 'Portuguese',
			'spanish'         => 'Spanish',
			'español'         => 'Spanish',
			'espanol'         => 'Spanish',
			'es'              => 'Spanish',
			'arabic'          => 'Arabic',
			'ar'              => 'Arabic',
			'mandarin'        => 'Mandarin',
			'chinese'         => 'Mandarin',
			'zh'              => 'Mandarin',
			'amharic'         => 'Amharic',
			'oromo'           => 'Oromo',
			'tigrinya'        => 'Tigrinya',
			'somali'          => 'Somali',
			'kirundi'         => 'Kirundi',
			'kinyarwanda'     => 'Kinyarwanda',
			'luganda'         => 'Luganda',
			'chichewa'        => 'Chichewa',
			'afrikaans'       => 'Afrikaans',
			'mooré'           => 'Moore',
			'moore'           => 'Moore',
			'moré'            => 'Moore',
			'bambara'         => 'Bambara',
			'wolof'           => 'Wolof',
			'lingala'         => 'Lingala',
			'hausa'           => 'Hausa',
			'yoruba'          => 'Yoruba',
			'igbo'            => 'Igbo',
			'twi'             => 'Twi',
			'ewe'             => 'Ewe',
			'shona'           => 'Shona',
			'zulu'            => 'Zulu',
			'xhosa'           => 'Xhosa',
			'sesotho'         => 'Sesotho',
			'setswana'        => 'Setswana',
			'malagasy'        => 'Malagasy',
		];

		$lc = function_exists( 'mb_strtolower' ) ? mb_strtolower( $clean, 'UTF-8' ) : strtolower( $clean );
		if ( isset( $map[ $lc ] ) ) {
			return $map[ $lc ];
		}

		foreach ( \EEMTS\I18n\Translator::get_all_ministry_languages() as $lang_list ) {
			foreach ( $lang_list as $canon ) {
				if ( strcasecmp( $canon, $clean ) === 0 ) {
					return $canon;
				}
			}
		}

		return self::sanitize_import_text_php( $clean, 60 ) ?: 'English (US)';
	}

	public static function parse_matrix_stock_header_php( string $header, bool $allow_total_fallback = false ): ?array {
		$h = trim( $header );
		if ( '' === $h || preg_match( '/curr|used|remaining/i', $h ) ) {
			return null;
		}
		if ( preg_match( '/^total\s+init(?:ial)?\s+(tb|ab|teacher\'?s?\s*books?|activity\s*books?)$/i', $h, $tm ) ) {
			if ( ! $allow_total_fallback ) {
				return null;
			}
			return [
				'language'      => 'English (US)',
				'material_type' => self::normalize_material_code_php( (string) $tm[1] ),
			];
		}
		if ( preg_match( '/^total\s+/i', $h ) ) {
			return null;
		}
		if ( preg_match( '/^(?:init(?:ial)?|opening)\s+(tb|ab|teacher\'?s?\s*books?|activity\s*books?)$/i', $h, $sm ) ) {
			return [
				'language'      => 'English (US)',
				'material_type' => self::normalize_material_code_php( (string) $sm[1] ),
			];
		}
		if ( preg_match( '/^(?:init(?:ial)?|opening)?\s*(tb|ab)\s*[\(\-\s]+([A-Za-z\(\)\-\s]+)[\)]?$/i', $h, $pm ) ) {
			return [
				'language'      => self::normalize_import_language_php( (string) $pm[2] ),
				'material_type' => self::normalize_material_code_php( (string) $pm[1] ),
			];
		}
		if ( preg_match( '/^(?:init(?:ial)?|opening)?\s*([A-Za-z\(\)\-\s]+?)\s+(tb|ab|teacher\'?s?\s*books?|activity\s*books?)$/i', $h, $m ) ) {
			return [
				'language'      => self::normalize_import_language_php( (string) $m[1] ),
				'material_type' => self::normalize_material_code_php( (string) $m[2] ),
			];
		}
		return null;
	}

	public static function resolve_nation_id_for_import( string $nation_raw, string $fallback_nation ): int {
		global $wpdb;
		$t_nat = $wpdb->prefix . 'eemts_nations';
		$cand  = trim( $nation_raw ) !== '' ? trim( $nation_raw ) : trim( $fallback_nation );
		if ( '' === $cand ) {
			return 0;
		}
		$nid = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_nat} WHERE LOWER(name) = %s LIMIT 1", strtolower( $cand ) ) );
		if ( $nid > 0 ) {
			return $nid;
		}
		$wn = \EEMTS\Geography\WorldNations::find_by_name( $cand );
		if ( $wn ) {
			$nid = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_nat} WHERE LOWER(name) = %s LIMIT 1", strtolower( (string) $wn['name'] ) ) );
		}
		return $nid;
	}

	public static function upsert_inventory_row_php( int $nid, int $pid, string $lang, string $mtyp, int $qty, string $inv_mode, int &$inserted, int &$deduped ): void {
		// 6.9.6: one atomic upsert on the uniq_stock_line key (audit P2-4).
		$affected = \EEMTS\Api\RestRoutes::upsert_stock_line( $nid, $pid, $lang, $mtyp, $qty, 'add' === $inv_mode, true );
		if ( 1 === $affected ) {
			$inserted++;
		} else {
			$deduped++;
		}
	}

	public static function normalize_drive_url_php( string $raw ): string {
		$val = trim( $raw );
		if ( '' === $val || in_array( strtoupper( $val ), [ 'TRUE', 'FALSE', 'YES', 'NO', '0', '1', '-' ], true ) ) {
			return '';
		}
		if ( strpos( $val, '/folders/' ) === 0 || strpos( $val, '/file/' ) === 0 ) {
			$val = 'https://drive.google.com/drive' . $val;
		} elseif ( strpos( $val, 'folders/' ) === 0 ) {
			$val = 'https://drive.google.com/drive/' . $val;
		} elseif ( strpos( $val, 'drive.google.com/' ) === 0 ) {
			$val = 'https://' . $val;
		} elseif ( preg_match( '/^[a-zA-Z0-9_-]{20,}$/', $val ) ) {
			$val = 'https://drive.google.com/drive/folders/' . $val;
		}
		return esc_url_raw( $val );
	}

	public static function attach_drive_story_if_present( string $record_type, string $record_code, int $program_id, string $title, string $caption, string $quote, string $drive_url, string $drive_mode, array $extra = [] ): void {
		global $wpdb;
		$clean_url = self::normalize_drive_url_php( $drive_url );
		if ( 'skip' === $drive_mode || ( '' === $clean_url && '' === trim( $caption ) ) ) {
			return;
		}
		$t_stories = $wpdb->prefix . 'eemts_stories';
		$t_media   = $wpdb->prefix . 'eemts_story_media';
		$actor     = AdminMenu::actor_meta();

		$existing_id = (int) $wpdb->get_var(
			$wpdb->prepare( "SELECT id FROM {$t_stories} WHERE record_type = %s AND record_code = %s ORDER BY id ASC LIMIT 1", $record_type, $record_code )
		);

		$final_caption = '' !== trim( $caption )
			? trim( $caption )
			: 'Imported field testimony from Google Drive archive: ' . ( '' !== trim( $title ) ? trim( $title ) : $record_code );

		$drive_id = '';
		if ( '' !== $clean_url && preg_match( '#/d/([a-zA-Z0-9_-]+)|/folders/([a-zA-Z0-9_-]+)|[?&]id=([a-zA-Z0-9_-]+)#', $clean_url, $m ) ) {
			$drive_id = sanitize_text_field( (string) ( $m[1] ?: ( $m[2] ?: ( $m[3] ?? '' ) ) ) );
		}
		$is_folder_link    = '' !== $clean_url && strpos( $clean_url, '/folders/' ) !== false;
		$display_media_url = ( '' !== $drive_id && ! $is_folder_link )
			? 'https://drive.google.com/thumbnail?id=' . rawurlencode( $drive_id ) . '&sz=w1200'
			: $clean_url;

		$s_type   = sanitize_key( (string) ( $extra['story_type'] ?? '' ) ) ?: ( 'implementation' === $record_type ? 'church_transformation' : 'changed_life' );
		$s_role   = sanitize_key( (string) ( $extra['subject_role'] ?? '' ) ) ?: ( 'implementation' === $record_type ? 'child_student' : 'trained_leader' );
		$m_depth  = max( 0, min( 10, (int) ( $extra['multiplication_depth'] ?? 0 ) ) );
		$c_stat   = in_array( strtolower( (string) ( $extra['consent_status'] ?? 'yes' ) ), [ 'yes', 'conditional', 'no' ], true )
			? strtolower( (string) $extra['consent_status'] )
			: 'yes';

		if ( $existing_id > 0 ) {
			$story_id = $existing_id;
			if ( '' !== $clean_url ) {
				$wpdb->update(
					$t_stories,
					[
						'drive_folder_url' => $clean_url,
						'drive_folder_id'  => $drive_id ?: null,
						'backup_status'    => 'backed_up',
					],
					[ 'id' => $story_id ]
				);
			}
		} else {
			$wpdb->insert(
				$t_stories,
				[
					'record_type'            => $record_type,
					'record_code'            => $record_code,
					'program_id'             => $program_id,
					'story_number'           => 1,
					'story_type'             => $s_type,
					'subject_role'           => $s_role,
					'story_title'            => substr( sanitize_text_field( $title ?: ( $record_code . ' Story' ) ), 0, 255 ),
					'direct_quote'           => sanitize_textarea_field( $quote ),
					'multiplication_depth'   => $m_depth,
					'structured_beats_json'  => wp_json_encode( [ 'driveUrl' => $clean_url ] ),
					'caption_text'           => sanitize_textarea_field( $final_caption ),
					'checklist_json'         => '[]',
					'drive_folder_id'        => $drive_id ?: null,
					'drive_folder_url'       => $clean_url ?: null,
					'backup_status'          => '' !== $clean_url ? 'backed_up' : 'pending',
					'consent_status'         => $c_stat,
					'consent_notes'          => '',
					'safeguarding_confirmed' => 1,
					'created_by_email'       => $actor['email'],
					'created_at'             => current_time( 'mysql' ),
				]
			);
			$story_id = (int) $wpdb->insert_id;
		}

		if ( $story_id > 0 && $is_folder_link && class_exists( '\EEMTS\Storage\DriveBackupWorker' ) ) {
			static $sync_ingest_count = 0;
			if ( $sync_ingest_count < 8 ) {
				$sync_ingest_count++;
				\EEMTS\Storage\DriveBackupWorker::ingest_story_folder( $story_id );
			} else {
				\EEMTS\Storage\DriveBackupWorker::enqueue_folder_ingest( $story_id );
			}
		}

		if ( $story_id > 0 && '' !== $display_media_url && ! $is_folder_link ) {
			$already_m = (int) $wpdb->get_var(
				$wpdb->prepare( "SELECT COUNT(*) FROM {$t_media} WHERE story_id = %d AND (local_url = %s OR drive_file_id = %s)", $story_id, $display_media_url, $drive_id )
			);
			if ( 0 === $already_m ) {
				$wpdb->insert(
					$t_media,
					[
						'story_id'      => $story_id,
						'file_name'     => 'gdrive-' . sanitize_file_name( $drive_id ?: $record_code ) . '.jpg',
						'local_path'    => '',
						'local_url'     => $display_media_url,
						'mime_type'     => 'image/jpeg',
						'file_size'     => 0,
						'photo_caption' => substr( sanitize_text_field( $title ?: $record_code ), 0, 255 ),
						'is_cover'      => 1,
						'drive_file_id' => $drive_id ?: null,
						'backup_status' => 'backed_up',
						'created_at'    => current_time( 'mysql' ),
					]
				);
			}
		}
	}

	public static function cleanup_inventory_ledger_php( int $filter_nid = 0, int $filter_pid = 0 ): int {
		global $wpdb;
		$t_inv   = $wpdb->prefix . 'eemts_inventory';
		$removed = 0;

		$where  = 'WHERE 1=1';
		$params = [];
		if ( $filter_nid > 0 ) {
			$where   .= ' AND nation_id = %d';
			$params[] = $filter_nid;
		}
		if ( $filter_pid > 0 ) {
			$where   .= ' AND program_id = %d';
			$params[] = $filter_pid;
		}

		$sql  = "SELECT * FROM {$t_inv} {$where} ORDER BY id ASC";
		// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared -- $sql is prepared above when $params is non-empty.
		$rows = ! empty( $params ) ? $wpdb->get_results( $wpdb->prepare( $sql, ...$params ) ) : $wpdb->get_results( $sql );

		foreach ( (array) $rows as $row ) {
			$rid      = (int) $row->id;
			$nid      = (int) $row->nation_id;
			$pid      = (int) $row->program_id;
			$raw_lang = trim( (string) $row->language );
			$mtyp     = strtoupper( trim( (string) $row->material_type ) );
			$qty      = (int) $row->init_qty;

			// 1. Delete any row from a CURR / Current column (Current stock is calculated dynamically, not stored as Initial stock)
			if ( preg_match( '/^curr(?:ent)?\s+/i', $raw_lang ) ) {
				$removed += (int) $wpdb->delete( $t_inv, [ 'id' => $rid ], [ '%d' ] );
				continue;
			}

			// 2. Delete any zero-stock row so non-applicable languages and zero-stock nations are removed entirely
			if ( $qty <= 0 ) {
				$removed += (int) $wpdb->delete( $t_inv, [ 'id' => $rid ], [ '%d' ] );
				continue;
			}

			// 3. Normalize INIT-prefixed or raw language names (e.g. "INIT English" -> "English (US)", "Kiswahili" -> "Swahili")
			$norm_lang = self::normalize_import_language_php( $raw_lang );
			if ( $norm_lang !== $raw_lang ) {
				$dup_row = $wpdb->get_row(
					$wpdb->prepare(
						"SELECT id, init_qty FROM {$t_inv} WHERE nation_id = %d AND program_id = %d AND LOWER(language) = %s AND UPPER(material_type) = %s AND id <> %d LIMIT 1",
						$nid,
						$pid,
						strtolower( $norm_lang ),
						$mtyp,
						$rid
					)
				);
				if ( $dup_row ) {
					$wpdb->update(
						$t_inv,
						[ 'init_qty' => max( (int) $dup_row->init_qty, $qty ) ],
						[ 'id' => (int) $dup_row->id ],
						[ '%d' ],
						[ '%d' ]
					);
					$removed += (int) $wpdb->delete( $t_inv, [ 'id' => $rid ], [ '%d' ] );
				} else {
					$wpdb->update(
						$t_inv,
						[ 'language' => $norm_lang ],
						[ 'id' => $rid ],
						[ '%s' ],
						[ '%d' ]
					);
				}
			}
		}

		return $removed;
	}

	public static function post_cleanup_zero_inventory(): void {
		check_admin_referer( 'eemts_cleanup_zero_inventory_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		$removed = self::cleanup_inventory_ledger_php( 0, 0 );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=inventory&updated=1&purged=' . $removed ) );
		exit;
	}

	public static function post_run_data_import(): void {
		check_admin_referer( 'eemts_run_data_import_nonce' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Unauthorized' );
		}
		global $wpdb;

		$dataset    = sanitize_key( wp_unslash( $_POST['target_dataset'] ?? 'workshops' ) );
		$def_prog   = max( 1, absint( wp_unslash( $_POST['default_program_id'] ?? 0 ) ) );
		$def_nation = sanitize_text_field( wp_unslash( $_POST['default_nation'] ?? '' ) );
		$inv_mode   = sanitize_key( wp_unslash( $_POST['inventory_import_mode'] ?? 'replace' ) );
		$drive_mode = sanitize_key( wp_unslash( $_POST['drive_story_mode'] ?? 'link_and_record' ) );
		// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Raw CSV payload is parsed structurally into cells and sanitized per-field.
		$raw_csv    = (string) wp_unslash( $_POST['raw_csv_data'] ?? '' );
		$col_map    = isset( $_POST['col_map'] ) && is_array( $_POST['col_map'] ) ? array_map( 'sanitize_key', $_POST['col_map'] ) : [];

		// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Validated via is_uploaded_file() before reading temporary upload path.
		$csv_tmp_name = isset( $_FILES['csv_file']['tmp_name'] ) ? (string) $_FILES['csv_file']['tmp_name'] : '';
		if ( '' !== $csv_tmp_name && is_uploaded_file( $csv_tmp_name ) ) {
			$uploaded_txt = file_get_contents( $csv_tmp_name );
			if ( is_string( $uploaded_txt ) && '' !== trim( $uploaded_txt ) ) {
				$raw_csv = $uploaded_txt;
			}
		}

		$raw_rows = self::parse_csv_rows_php( $raw_csv );
		$extracted = self::extract_headers_and_data_php( $raw_rows );
		$headers   = $extracted['headers'];
		$rows      = $extracted['dataRows'];

		if ( empty( $headers ) || empty( $rows ) ) {
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=importer&import_res=fail&import_msg=' . rawurlencode( 'Provide a header row and at least one data row.' ) ) );
			exit;
		}

		// Server-side auto-mapping fallback if col_map was empty or unsubmitted
		$non_empty_maps = array_filter( $col_map, static fn( $v ) => '' !== trim( (string) $v ) );
		if ( empty( $non_empty_maps ) ) {
			$col_map = self::server_guess_column_map_php( $headers, $dataset, $rows );
		}

		$t_prog   = $wpdb->prefix . 'eemts_programs';
		$t_nat    = $wpdb->prefix . 'eemts_nations';
		$t_ws     = $wpdb->prefix . 'eemts_workshops';
		$t_impl   = $wpdb->prefix . 'eemts_implementations';
		$t_rs     = $wpdb->prefix . 'eemts_restock_requests';
		$t_plans  = $wpdb->prefix . 'eemts_strategic_plans';
		$t_users  = $wpdb->prefix . 'eemts_users';
		$t_team   = $wpdb->prefix . 'eemts_scope_team';
		$t_prof   = $wpdb->prefix . 'eemts_scope_profiles';
		$actor    = AdminMenu::actor_meta();
		$inserted = 0;
		$deduped  = 0;
		$skipped  = 0;

		$all_progs   = $wpdb->get_results( "SELECT id, name, code_prefix FROM {$t_prog} WHERE is_active = 1" ) ?: [];
		$prog_by_key = [];
		foreach ( $all_progs as $ap ) {
			$prog_by_key[ strtolower( trim( (string) $ap->name ) ) ]        = (int) $ap->id;
			$prog_by_key[ strtolower( trim( (string) $ap->code_prefix ) ) ] = (int) $ap->id;
		}

		// Pre-check if Inventory sheet has per-language INIT columns; only fall back to TOTAL INIT if no per-language columns exist
		$has_lang_matrix_cols = false;
		if ( 'inventory' === $dataset ) {
			foreach ( $headers as $h_lbl ) {
				if ( null !== self::parse_matrix_stock_header_php( (string) $h_lbl, false ) ) {
					$has_lang_matrix_cols = true;
					break;
				}
			}
		}

		$wpdb->query( 'START TRANSACTION' );
		try {
			foreach ( $rows as $r ) {
				$mapped = [];
				foreach ( $col_map as $idx => $field_key ) {
					$i = (int) $idx;
					if ( '' !== $field_key && isset( $r[ $i ] ) ) {
						$mapped[ $field_key ] = $r[ $i ];
					}
				}

				$pid = $def_prog;
				if ( ! empty( $mapped['program'] ) ) {
					$pk = strtolower( trim( (string) $mapped['program'] ) );
					if ( isset( $prog_by_key[ $pk ] ) ) {
						$pid = $prog_by_key[ $pk ];
					}
				}

				$drive_url = self::normalize_drive_url_php( (string) ( $mapped['drive_url'] ?? '' ) );
				$caption   = (string) ( $mapped['story_caption'] ?? '' );
				$quote     = (string) ( $mapped['direct_quote'] ?? '' );

				if ( 'workshops' === $dataset ) {
					$nid = self::resolve_nation_id_for_import( (string) ( $mapped['nation'] ?? '' ), $def_nation );
					if ( $nid <= 0 ) {
						$skipped++;
						continue;
					}
					$code   = self::normalize_import_code_php( (string) ( $mapped['code'] ?? '' ) );
					if ( '' === $code && '' === trim( (string) ( $mapped['host'] ?? '' ) ) && '' === trim( (string) ( $mapped['location'] ?? '' ) ) && '' === trim( (string) ( $mapped['start_date'] ?? '' ) ) ) {
						$skipped++;
						continue;
					}
					$s_date = self::parse_import_date_php( (string) ( $mapped['start_date'] ?? '' ), current_time( 'Y-m-d' ) );
					$e_date = self::parse_import_date_php( (string) ( $mapped['end_date'] ?? '' ), (string) $s_date );
					$host   = sanitize_text_field( (string) ( $mapped['host'] ?? '' ) );
					$loc    = sanitize_text_field( (string) ( $mapped['location'] ?? '' ) );
					$ch_cnt = max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['churches'] ?? 0 ) ) );
					$tr_cnt = max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['participants'] ?? 0 ) ) );
					$st_raw = sanitize_text_field( (string) ( $mapped['status'] ?? 'Scheduled' ) );
					$status = in_array( $st_raw, [ 'Scheduled', 'Completed', 'Cancelled' ], true ) ? $st_raw : 'Scheduled';

					$existing_ws = 0;
					if ( '' !== $code ) {
						$existing_ws = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_ws} WHERE code = %s LIMIT 1", $code ) );
					}
					if ( 0 === $existing_ws && '' !== $host ) {
						$existing_ws = (int) $wpdb->get_var(
							$wpdb->prepare(
								"SELECT id FROM {$t_ws} WHERE nation_id = %d AND program_id = %d AND start_date = %s AND LOWER(host) = %s LIMIT 1",
								$nid,
								$pid,
								$s_date,
								strtolower( $host )
							)
						);
						if ( $existing_ws > 0 && '' === $code ) {
							$code = (string) $wpdb->get_var( $wpdb->prepare( "SELECT code FROM {$t_ws} WHERE id = %d", $existing_ws ) );
						}
					}
					if ( '' === $code ) {
						$p_pref = (string) $wpdb->get_var( $wpdb->prepare( "SELECT code_prefix FROM {$t_prog} WHERE id = %d", $pid ) ) ?: 'WS';
						$cg_out = \EEMTS\Database\CodeGenerator::next_code( 'workshop', $nid, $p_pref, false );
						$code   = (string) ( $cg_out['code'] ?? ( strtoupper( $p_pref ) . '-' . $nid . '-' . time() ) );
					}

					$imp_ws_zone_id   = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_zones WHERE nation_id = %d AND is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 1", $nid ) );
					$imp_ws_church_id = \EEMTS\Geography\JurisdictionManager::ensure_church_for_record( $nid, $imp_ws_zone_id, $host, $loc, [], $code );

					$notes_val = sanitize_textarea_field( (string) ( $mapped['cancel_reason'] ?? ( $mapped['notes'] ?? '' ) ) );
					$ws_data = [
						'code'               => $code,
						'program_id'         => $pid,
						'nation_id'          => $nid,
						'zone_id'            => $imp_ws_zone_id,
						'church_id'          => $imp_ws_church_id,
						'start_date'         => $s_date,
						'end_date'           => $e_date,
						'host'               => self::sanitize_import_text_php( $host, 180 ),
						'location'           => self::sanitize_import_text_php( $loc, 180 ),
						'churches'           => $ch_cnt,
						'participants_count' => $tr_cnt,
						'language'           => self::normalize_import_language_php( (string) ( $mapped['language'] ?? 'English (US)' ) ),
						'status'             => $status,
						'tb_used'            => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['tb_used'] ?? 0 ) ) ),
						'ab_used'            => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['ab_used'] ?? 0 ) ) ),
						'ab_impl'            => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['ab_impl'] ?? 0 ) ) ),
						'cancel_reason'      => $notes_val,
						'custom_data_json'   => wp_json_encode( [ 'trainee_paid_books' => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['trainee_paid_books'] ?? 0 ) ) ) ] ),
						'created_by_email'   => $actor['email'],
					];
					if ( $existing_ws > 0 ) {
						$u_ok = $wpdb->update( $t_ws, $ws_data, [ 'id' => $existing_ws ] );
						if ( false === $u_ok ) {
							throw new \RuntimeException( 'Workshop update failed for ' . $code . ': ' . ( $wpdb->last_error ?: 'Database error' ) );
						}
						$deduped++;
					} else {
						$i_ok = $wpdb->insert( $t_ws, $ws_data );
						if ( false === $i_ok ) {
							throw new \RuntimeException( 'Workshop insert failed for ' . $code . ': ' . ( $wpdb->last_error ?: 'Database error' ) );
						}
						$inserted++;
					}
					self::attach_drive_story_if_present( 'workshop', $code, $pid, $host ?: $code, $caption, $quote, $drive_url, $drive_mode );
				} elseif ( 'implementations' === $dataset ) {
					$nid = self::resolve_nation_id_for_import( (string) ( $mapped['nation'] ?? '' ), $def_nation );
					if ( $nid <= 0 ) {
						$skipped++;
						continue;
					}
					$code   = self::normalize_import_code_php( (string) ( $mapped['code'] ?? '' ) );
					if ( '' === $code && '' === trim( (string) ( $mapped['church'] ?? '' ) ) && '' === trim( (string) ( $mapped['location'] ?? '' ) ) && '' === trim( (string) ( $mapped['start_date'] ?? '' ) ) ) {
						$skipped++;
						continue;
					}
					$church = sanitize_text_field( (string) ( $mapped['church'] ?? '' ) );
					$loc    = sanitize_text_field( (string) ( $mapped['location'] ?? '' ) );
					$s_date = self::parse_import_date_php( (string) ( $mapped['start_date'] ?? '' ), current_time( 'Y-m-d' ) );
					$raw_gd = '' !== trim( (string) ( $mapped['grad_date'] ?? '' ) )
						? (string) $mapped['grad_date']
						: (string) ( $mapped['end_date'] ?? '' );
					$g_date = self::parse_import_date_php( $raw_gd, '' );
					$st_raw = sanitize_text_field( (string) ( $mapped['status'] ?? 'Currently Ongoing' ) );
					if ( in_array( strtolower( $st_raw ), [ 'ongoing', 'active', 'confirmed' ], true ) ) {
						$st_raw = 'Currently Ongoing';
					} elseif ( 'pending' === strtolower( $st_raw ) ) {
						$st_raw = 'Scheduled';
					}
					$status = in_array( $st_raw, [ 'Scheduled', 'Currently Ongoing', 'Graduated', 'Halted' ], true ) ? $st_raw : 'Currently Ongoing';

					$existing_im = 0;
					if ( '' !== $code ) {
						$existing_im = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_impl} WHERE code = %s LIMIT 1", $code ) );
					}
					if ( 0 === $existing_im && '' !== $church ) {
						$existing_im = (int) $wpdb->get_var(
							$wpdb->prepare(
								"SELECT id FROM {$t_impl} WHERE nation_id = %d AND program_id = %d AND start_date = %s AND LOWER(church) = %s LIMIT 1",
								$nid,
								$pid,
								$s_date,
								strtolower( $church )
							)
						);
						if ( $existing_im > 0 && '' === $code ) {
							$code = (string) $wpdb->get_var( $wpdb->prepare( "SELECT code FROM {$t_impl} WHERE id = %d", $existing_im ) );
						}
					}
					if ( '' === $code ) {
						$p_pref = (string) $wpdb->get_var( $wpdb->prepare( "SELECT code_prefix FROM {$t_prog} WHERE id = %d", $pid ) ) ?: 'IM';
						$cg_out = \EEMTS\Database\CodeGenerator::next_code( 'implementation', $nid, $p_pref, false );
						$code   = (string) ( $cg_out['code'] ?? ( 'IMP-' . strtoupper( $p_pref ) . '-' . $nid . '-' . time() ) );
					}

					$cont_raw = strtolower( trim( (string) ( $mapped['continuing'] ?? '' ) ) );
					$cont_val = in_array( $cont_raw, [ 'yes', 'y', '1', 'true' ], true ) ? 'Yes' : ( in_array( $cont_raw, [ 'no', 'n', '0', 'false' ], true ) ? 'No' : null );

					$imp_im_zone_id   = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}eemts_zones WHERE nation_id = %d AND is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 1", $nid ) );
					$imp_im_coord_nm  = self::sanitize_import_text_php( (string) ( $mapped['coord_name'] ?? '' ), 140 );
					$imp_im_coord_ph  = self::sanitize_import_text_php( (string) ( $mapped['coord_phone'] ?? '' ), 60 );
					$imp_im_coord_em  = self::sanitize_import_text_php( sanitize_email( (string) ( $mapped['coord_email'] ?? '' ) ), 160 );
					$imp_im_church_id = \EEMTS\Geography\JurisdictionManager::ensure_church_for_record(
						$nid,
						$imp_im_zone_id,
						$church,
						$loc,
						[
							'coord_name'  => $imp_im_coord_nm,
							'coord_phone' => $imp_im_coord_ph,
							'coord_email' => $imp_im_coord_em,
						]
					);

					$im_data = [
						'code'                  => $code,
						'program_id'            => $pid,
						'nation_id'             => $nid,
						'zone_id'               => $imp_im_zone_id,
						'church_id'             => $imp_im_church_id,
						'church'                => self::sanitize_import_text_php( $church, 180 ),
						'location'              => self::sanitize_import_text_php( $loc, 180 ),
						'coord_name'            => self::sanitize_import_text_php( (string) ( $mapped['coord_name'] ?? '' ), 140 ),
						'coord_phone'           => self::sanitize_import_text_php( (string) ( $mapped['coord_phone'] ?? '' ), 60 ),
						'coord_email'           => self::sanitize_import_text_php( sanitize_email( (string) ( $mapped['coord_email'] ?? '' ) ), 160 ),
						'semester'              => self::sanitize_import_text_php( (string) ( $mapped['semester'] ?? '1' ), 30 ) ?: '1',
						'language'              => self::normalize_import_language_php( (string) ( $mapped['language'] ?? 'English (US)' ) ),
						'status'                => $status,
						'start_date'            => $s_date,
						'grad_date'             => $g_date,
						'target_participants'   => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['target'] ?? ( $mapped['participants'] ?? 0 ) ) ) ),
						'enrolled_participants' => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['enrolled'] ?? ( $mapped['participants'] ?? 0 ) ) ) ),
						'grad_participants'     => in_array( $status, [ 'Scheduled', 'Currently Ongoing' ], true ) ? 0 : max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['graduated'] ?? ( 'Graduated' === $status ? ( $mapped['participants'] ?? 0 ) : 0 ) ) ) ),
						'materials_issued'      => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['materials_issued'] ?? 0 ) ) ),
						'materials_used'        => max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['materials_used'] ?? 0 ) ) ),
						'continuing'            => $cont_val,
						'reason_text'           => sanitize_textarea_field( (string) ( $mapped['reason_text'] ?? ( $mapped['notes'] ?? '' ) ) ),
						'custom_data_json'      => wp_json_encode( [ 'materials_issued_by_national' => ( in_array( strtolower( trim( (string) ( $mapped['materials_issued_by_national'] ?? '' ) ) ), [ 'yes', 'y', '1', 'true' ], true ) || max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['materials_issued'] ?? 0 ) ) ) > 0 ) ? 'Yes' : 'No' ] ),
						'created_by_email'      => $actor['email'],
					];
					if ( $existing_im > 0 ) {
						$prev_im_row = $wpdb->get_row( $wpdb->prepare( "SELECT materials_issued, materials_used FROM {$t_impl} WHERE id = %d", $existing_im ) );
						$u_ok = $wpdb->update( $t_impl, $im_data, [ 'id' => $existing_im ] );
						if ( false === $u_ok ) {
							throw new \RuntimeException( 'Implementation update failed for ' . $code . ': ' . ( $wpdb->last_error ?: 'Database error' ) );
						}
						$deduped++;
						$d_iss = (int) $im_data['materials_issued'] - (int) ( $prev_im_row->materials_issued ?? 0 );
						$d_usd = (int) $im_data['materials_used'] - (int) ( $prev_im_row->materials_used ?? 0 );
						if ( $imp_im_church_id > 0 && ( 0 !== $d_iss || 0 !== $d_usd ) ) {
							$cust_tbl = $wpdb->prefix . 'eemts_church_custody';
							$ex_cust  = $wpdb->get_row( $wpdb->prepare( "SELECT id, books_issued, books_used FROM {$cust_tbl} WHERE church_id = %d AND program_id = %d AND language = %s AND material_type = 'AB' LIMIT 1", $imp_im_church_id, $pid, $im_data['language'] ) );
							if ( $ex_cust ) {
								$n_iss = max( 0, (int) $ex_cust->books_issued + $d_iss );
								$n_usd = max( 0, (int) $ex_cust->books_used + $d_usd );
								$wpdb->update( $cust_tbl, [ 'books_issued' => $n_iss, 'books_used' => $n_usd, 'books_remaining' => max( 0, $n_iss - $n_usd ) ], [ 'id' => (int) $ex_cust->id ], [ '%d', '%d', '%d' ], [ '%d' ] );
							}
						}
					} else {
						$i_ok = $wpdb->insert( $t_impl, $im_data );
						if ( false === $i_ok ) {
							throw new \RuntimeException( 'Implementation insert failed for ' . $code . ': ' . ( $wpdb->last_error ?: 'Database error' ) );
						}
						$inserted++;
						if ( $imp_im_church_id > 0 && ( $im_data['materials_issued'] > 0 || $im_data['materials_used'] > 0 ) ) {
							$cust_tbl = $wpdb->prefix . 'eemts_church_custody';
							$ex_cust  = $wpdb->get_row( $wpdb->prepare( "SELECT id, books_issued, books_used FROM {$cust_tbl} WHERE church_id = %d AND program_id = %d AND language = %s AND material_type = 'AB' LIMIT 1", $imp_im_church_id, $pid, $im_data['language'] ) );
							if ( $ex_cust ) {
								$n_iss = max( 0, (int) $ex_cust->books_issued + (int) $im_data['materials_issued'] );
								$n_usd = max( 0, (int) $ex_cust->books_used + (int) $im_data['materials_used'] );
								$wpdb->update( $cust_tbl, [ 'books_issued' => $n_iss, 'books_used' => $n_usd, 'books_remaining' => max( 0, $n_iss - $n_usd ) ], [ 'id' => (int) $ex_cust->id ], [ '%d', '%d', '%d' ], [ '%d' ] );
							} else {
								$n_iss = max( 0, (int) $im_data['materials_issued'] );
								$n_usd = max( 0, (int) $im_data['materials_used'] );
								$wpdb->insert( $cust_tbl, [ 'church_id' => $imp_im_church_id, 'nation_id' => $nid, 'program_id' => $pid, 'language' => $im_data['language'], 'material_type' => 'AB', 'books_issued' => $n_iss, 'books_used' => $n_usd, 'books_remaining' => max( 0, $n_iss - $n_usd ) ], [ '%d', '%d', '%d', '%s', '%s', '%d', '%d', '%d' ] );
							}
						}
					}
					self::attach_drive_story_if_present( 'implementation', $code, $pid, $church ?: $code, $caption, $quote, $drive_url, $drive_mode );
				} elseif ( 'inventory' === $dataset ) {
					$nid = self::resolve_nation_id_for_import( (string) ( $mapped['nation'] ?? '' ), $def_nation );
					if ( $nid <= 0 ) {
						$skipped++;
						continue;
					}

					$purge_zero_langs = ! empty( $_POST['purge_zero_stock_languages'] );

					// Group wide matrix columns by normalized language so TB and AB are evaluated together
					$lang_buckets    = [];
					$has_matrix_cols = false;
					foreach ( $headers as $h_idx => $h_label ) {
						$map_choice = (string) ( $col_map[ $h_idx ] ?? '' );
						if ( 'matrix_stock' !== $map_choice && '' !== $map_choice ) {
							continue;
						}
						$parsed_m = self::parse_matrix_stock_header_php( (string) $h_label, ! $has_lang_matrix_cols );
						if ( null !== $parsed_m ) {
							$has_matrix_cols = true;
							$lang            = ! empty( $mapped['language'] )
								? self::normalize_import_language_php( (string) $mapped['language'] )
								: $parsed_m['language'];
							if ( ! isset( $lang_buckets[ $lang ] ) ) {
								$lang_buckets[ $lang ] = [ 'TB' => null, 'AB' => null ];
							}
							$raw_cell = isset( $r[ $h_idx ] ) ? trim( (string) $r[ $h_idx ] ) : '';
							$qty      = '' !== $raw_cell ? max( 0, (int) preg_replace( '/\D/', '', $raw_cell ) ) : 0;
							$mtype    = strtoupper( $parsed_m['material_type'] );
							$lang_buckets[ $lang ][ $mtype ] = (int) ( $lang_buckets[ $lang ][ $mtype ] ?? 0 ) + $qty;
						}
					}

					if ( $has_matrix_cols ) {
						$imported_any_for_nation = false;
						foreach ( $lang_buckets as $lang => $pair ) {
							$tb_q = (int) ( $pair['TB'] ?? 0 );
							$ab_q = (int) ( $pair['AB'] ?? 0 );
							if ( $tb_q > 0 || $ab_q > 0 ) {
								if ( $tb_q > 0 ) {
									self::upsert_inventory_row_php( $nid, $pid, $lang, 'TB', $tb_q, $inv_mode, $inserted, $deduped );
								}
								if ( $ab_q > 0 ) {
									self::upsert_inventory_row_php( $nid, $pid, $lang, 'AB', $ab_q, $inv_mode, $inserted, $deduped );
								}
								$imported_any_for_nation = true;
							} else {
								$skipped++;
							}
						}
						if ( ! $imported_any_for_nation ) {
							$skipped++;
						}
						if ( $purge_zero_langs ) {
							self::cleanup_inventory_ledger_php( $nid, $pid );
						}
					} else {
						// Normalized single-row format (Nation, Program, Language, Material Type, Initial Stock)
						$lang = self::normalize_import_language_php( (string) ( $mapped['language'] ?? 'English (US)' ) );
						$mtyp = self::normalize_material_code_php( (string) ( $mapped['material_type'] ?? 'TB' ) );
						$qty  = max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['init_qty'] ?? 0 ) ) );

						if ( $qty > 0 ) {
							self::upsert_inventory_row_php( $nid, $pid, $lang, $mtyp, $qty, $inv_mode, $inserted, $deduped );
						} else {
							$skipped++;
						}
						if ( $purge_zero_langs ) {
							self::cleanup_inventory_ledger_php( $nid, $pid );
						}
					}
				} elseif ( 'restocks' === $dataset ) {
					$nid = self::resolve_nation_id_for_import( (string) ( $mapped['nation'] ?? '' ), $def_nation );
					if ( $nid <= 0 ) {
						$skipped++;
						continue;
					}
					$rcode = sanitize_text_field( (string) ( $mapped['req_code'] ?? '' ) );
					if ( '' === $rcode ) {
						$rcode = 'RSK-IMP-' . $nid . '-' . strtoupper( substr( md5( wp_generate_uuid4() ), 0, 5 ) );
					}
					$mtyp   = self::normalize_material_code_php( (string) ( $mapped['material_type'] ?? 'AB' ) );
					$lang   = self::normalize_import_language_php( (string) ( $mapped['language'] ?? 'English (US)' ) );
					$qty    = max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['quantity'] ?? 0 ) ) );
					$status = sanitize_text_field( (string) ( $mapped['status'] ?? 'Pending Review' ) ) ?: 'Pending Review';

					$existing_rs = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_rs} WHERE req_code = %s LIMIT 1", $rcode ) );
					$rs_data = [
						'req_code'        => $rcode,
						'nation_id'       => $nid,
						'program_id'      => $pid,
						'requester_name'  => sanitize_text_field( (string) ( $mapped['requester_name'] ?? $actor['name'] ) ),
						'requester_email' => sanitize_email( (string) ( $mapped['requester_email'] ?? $actor['email'] ) ),
						'material_type'   => $mtyp,
						'language'        => $lang,
						'quantity'        => $qty,
						'notes'           => sanitize_textarea_field( (string) ( $mapped['notes'] ?? '' ) ),
						'status'          => $status,
						'tracking_info'   => sanitize_textarea_field( (string) ( $mapped['tracking_info'] ?? '' ) ),
						'approver_email'  => sanitize_email( (string) ( $mapped['approver_email'] ?? '' ) ),
					];
					if ( $existing_rs > 0 ) {
						$wpdb->update( $t_rs, $rs_data, [ 'id' => $existing_rs ] );
						$deduped++;
					} else {
						$wpdb->insert( $t_rs, $rs_data );
						$inserted++;
					}
				} elseif ( 'strategic_plans' === $dataset ) {
					$nid = self::resolve_nation_id_for_import( (string) ( $mapped['nation'] ?? '' ), $def_nation );
					if ( $nid <= 0 ) {
						$skipped++;
						continue;
					}
					$yr    = max( 2020, min( 2099, (int) preg_replace( '/\D/', '', (string) ( $mapped['plan_year'] ?? gmdate( 'Y' ) ) ) ) );
					$notes = sanitize_textarea_field( (string) ( $mapped['notes'] ?? '' ) );

					$plan_matrix_hits = 0;
					foreach ( $headers as $h_idx => $h_label ) {
						$map_choice = (string) ( $col_map[ $h_idx ] ?? '' );
						$hk         = strtolower( trim( (string) $h_label ) );
						if ( ( 'matrix_program' === $map_choice || '' === $map_choice ) && isset( $prog_by_key[ $hk ] ) ) {
							$mpid = $prog_by_key[ $hk ];
							$tgt  = max( 0, (int) preg_replace( '/\D/', '', (string) ( $r[ $h_idx ] ?? 0 ) ) );
							$ex_p = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_plans} WHERE nation_id = %d AND program_id = %d AND plan_year = %d LIMIT 1", $nid, $mpid, $yr ) );
							if ( $ex_p > 0 ) {
								$wpdb->update( $t_plans, [ 'target_events' => $tgt, 'updated_by_email' => $actor['email'] ], [ 'id' => $ex_p ] );
								$deduped++;
							} else {
								$wpdb->insert( $t_plans, [ 'nation_id' => $nid, 'program_id' => $mpid, 'plan_year' => $yr, 'target_events' => $tgt, 'notes' => $notes, 'updated_by_email' => $actor['email'] ] );
								$inserted++;
							}
							$plan_matrix_hits++;
						}
					}

					if ( 0 === $plan_matrix_hits ) {
						$tgt  = max( 0, (int) preg_replace( '/\D/', '', (string) ( $mapped['target_events'] ?? 0 ) ) );
						$ex_p = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_plans} WHERE nation_id = %d AND program_id = %d AND plan_year = %d LIMIT 1", $nid, $pid, $yr ) );
						if ( $ex_p > 0 ) {
							$wpdb->update( $t_plans, [ 'target_events' => $tgt, 'notes' => $notes, 'updated_by_email' => $actor['email'] ], [ 'id' => $ex_p ] );
							$deduped++;
						} else {
							$wpdb->insert( $t_plans, [ 'nation_id' => $nid, 'program_id' => $pid, 'plan_year' => $yr, 'target_events' => $tgt, 'notes' => $notes, 'updated_by_email' => $actor['email'] ] );
							$inserted++;
						}
					}
				} elseif ( 'stories' === $dataset ) {
					$rcode = sanitize_text_field( (string) ( $mapped['record_code'] ?? '' ) );
					if ( '' !== $rcode ) {
						$stitle = sanitize_text_field( (string) ( $mapped['story_title'] ?? $rcode ) );
						$rtype  = sanitize_key( (string) ( $mapped['record_type'] ?? '' ) );
						if ( ! in_array( $rtype, [ 'workshop', 'implementation' ], true ) ) {
							$rtype = stripos( $rcode, 'IMP-' ) === 0 ? 'implementation' : 'workshop';
						}
						self::attach_drive_story_if_present(
							$rtype,
							$rcode,
							$pid,
							$stitle,
							$caption,
							$quote,
							$drive_url,
							$drive_mode,
							[
								'story_type'           => $mapped['story_type'] ?? '',
								'subject_role'         => $mapped['subject_role'] ?? '',
								'multiplication_depth' => $mapped['multiplication_depth'] ?? 0,
								'consent_status'       => $mapped['consent_status'] ?? 'yes',
							]
						);
						$inserted++;
					} else {
						$skipped++;
					}
				} elseif ( 'users' === $dataset ) {
					$u_email = strtolower( sanitize_email( (string) ( $mapped['email'] ?? '' ) ) );
					if ( ! is_email( $u_email ) ) {
						$skipped++;
						continue;
					}
					$u_name  = sanitize_text_field( (string) ( $mapped['full_name'] ?? '' ) );
					$u_first = sanitize_text_field( (string) ( $mapped['first_name'] ?? '' ) );
					$u_last  = sanitize_text_field( (string) ( $mapped['last_name'] ?? '' ) );
					if ( '' === $u_name ) {
						$u_name = trim( $u_first . ' ' . $u_last ) ?: $u_email;
					}
					$u_role  = sanitize_text_field( (string) ( $mapped['role'] ?? 'Implementation Fieldworker (IFW)' ) ) ?: 'Implementation Fieldworker (IFW)';
					$u_nat   = sanitize_text_field( (string) ( $mapped['nation'] ?? $def_nation ) );
					$u_scope = sanitize_text_field( (string) ( $mapped['jurisdiction_scope'] ?? $u_nat ) );
					$is_c    = in_array( strtolower( trim( (string) ( $mapped['is_comms'] ?? '' ) ) ), [ '1', 'yes', 'true' ], true ) || stripos( $u_role, 'communications' ) !== false ? 1 : 0;

					$ex_u = (int) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$t_users} WHERE email = %s LIMIT 1", $u_email ) );
					$u_data = [
						'full_name'          => $u_name,
						'first_name'         => $u_first,
						'last_name'          => $u_last,
						'email'              => $u_email,
						'nation'             => $u_nat,
						'phone_country_code' => sanitize_text_field( (string) ( $mapped['phone_country_code'] ?? '' ) ),
						'phone_number'       => sanitize_text_field( (string) ( $mapped['phone_number'] ?? '' ) ),
						'role'               => $u_role,
						'jurisdiction_scope' => $u_scope,
						'is_comms'           => $is_c,
						'is_active'          => 1,
					];
					if ( $ex_u > 0 ) {
						$wpdb->update( $t_users, $u_data, [ 'id' => $ex_u ] );
						$deduped++;
					} else {
						$wpdb->insert( $t_users, $u_data );
						$inserted++;
					}

					if ( '' !== $u_nat ) {
						if ( stripos( $u_role, 'national director' ) !== false ) {
							$wpdb->query( $wpdb->prepare( "UPDATE {$t_nat} SET nd_name = %s, nd_email = %s WHERE LOWER(name) = %s", $u_name, $u_email, strtolower( $u_nat ) ) );
						} elseif ( stripos( $u_role, 'national communications' ) !== false ) {
							$wpdb->query( $wpdb->prepare( "UPDATE {$t_nat} SET coord_name = %s, coord_email = %s WHERE LOWER(name) = %s", $u_name, $u_email, strtolower( $u_nat ) ) );
						}
					}
				} elseif ( 'team' === $dataset ) {
					$s_key  = sanitize_text_field( (string) ( $mapped['nation'] ?? $def_nation ) );
					$s_type = sanitize_key( (string) ( $mapped['scope_type'] ?? 'nation' ) );
					if ( ! in_array( $s_type, [ 'nation', 'region', 'continent', 'global' ], true ) ) {
						$s_type = 'nation';
					}
					$m_name  = sanitize_text_field( (string) ( $mapped['full_name'] ?? '' ) );
					$m_title = sanitize_text_field( (string) ( $mapped['role_title'] ?? '' ) );
					if ( '' === $s_key || '' === $m_name || '' === $m_title ) {
						$skipped++;
						continue;
					}
					$grp = strtolower( trim( (string) ( $mapped['group_type'] ?? 'board' ) ) ) === 'staff' ? 'staff' : 'board';
					$mst = strtolower( trim( (string) ( $mapped['member_status'] ?? 'current' ) ) ) === 'left' ? 'Left' : 'Current';

					$ex_tm = (int) $wpdb->get_var(
						$wpdb->prepare(
							"SELECT id FROM {$t_team} WHERE scope_type = %s AND LOWER(scope_key) = %s AND group_type = %s AND LOWER(full_name) = %s LIMIT 1",
							$s_type,
							strtolower( $s_key ),
							$grp,
							strtolower( $m_name )
						)
					);
					$tm_data = [
						'scope_type'     => $s_type,
						'scope_key'      => $s_key,
						'group_type'     => $grp,
						'full_name'      => $m_name,
						'role_title'     => $m_title,
						'phone_number'   => sanitize_text_field( (string) ( $mapped['phone_number'] ?? '' ) ),
						'year_joined'    => ! empty( $mapped['year_joined'] ) ? (int) $mapped['year_joined'] : null,
						'expertise_area' => sanitize_text_field( (string) ( $mapped['expertise_area'] ?? '' ) ),
						'member_status'  => $mst,
						'year_left'      => ( 'Left' === $mst && ! empty( $mapped['year_left'] ) ) ? (int) $mapped['year_left'] : null,
						'affiliation'    => sanitize_text_field( (string) ( $mapped['affiliation'] ?? '' ) ),
						'city'           => sanitize_text_field( (string) ( $mapped['city'] ?? '' ) ),
						'bio'            => sanitize_textarea_field( (string) ( $mapped['bio'] ?? '' ) ),
						'is_active'      => 1,
						'updated_at'     => current_time( 'mysql' ),
					];
					if ( $ex_tm > 0 ) {
						$wpdb->update( $t_team, $tm_data, [ 'id' => $ex_tm ] );
						$deduped++;
					} else {
						$wpdb->insert( $t_team, $tm_data );
						$inserted++;
					}
				} elseif ( 'profiles_geography' === $dataset ) {
					$n_name = sanitize_text_field( (string) ( $mapped['nation'] ?? $def_nation ) );
					if ( '' === $n_name ) {
						$skipped++;
						continue;
					}
					$c_name = sanitize_text_field( (string) ( $mapped['continent'] ?? '' ) );
					$r_name = sanitize_text_field( (string) ( $mapped['region'] ?? '' ) );
					if ( '' === $c_name ) {
						$wn     = \EEMTS\Geography\WorldNations::find_by_name( $n_name );
						$c_name = $wn ? (string) $wn['continent'] : 'Africa';
						if ( '' === $r_name && $wn && ! empty( $wn['region'] ) ) {
							$r_name = (string) $wn['region'];
						}
					}

					$rid = 0;
					if ( '' !== $r_name ) {
						$reg_res = \EEMTS\Geography\JurisdictionManager::upsert_region( [
							'continent_name' => $c_name,
							'name'           => $r_name,
						] );
						$rid = (int) ( $reg_res['id'] ?? 0 );
					}

					$nat_res = \EEMTS\Geography\JurisdictionManager::upsert_nation( [
						'continent_name' => $c_name,
						'region_id'      => $rid,
						'name'           => $n_name,
						'iso_code'       => sanitize_text_field( (string) ( $mapped['iso_code'] ?? '' ) ),
						'nd_name'        => sanitize_text_field( (string) ( $mapped['nd_name'] ?? '' ) ),
						'nd_email'       => sanitize_email( (string) ( $mapped['nd_email'] ?? '' ) ),
						'coord_name'     => sanitize_text_field( (string) ( $mapped['coord_name'] ?? '' ) ),
						'coord_email'    => sanitize_email( (string) ( $mapped['coord_email'] ?? '' ) ),
					] );
					if ( isset( $nat_res['error'] ) ) {
						$skipped++;
						continue;
					}

					$ex_pr = (int) $wpdb->get_var(
						$wpdb->prepare( "SELECT id FROM {$t_prof} WHERE scope_type = 'nation' AND LOWER(scope_key) = %s LIMIT 1", strtolower( $n_name ) )
					);
					$allowed_m = [ 'Associate Nation', 'Guardian Nation', 'Emerging Nation', 'Growing Nation', 'Multiplying Nation' ];
					$m_stat    = sanitize_text_field( (string) ( $mapped['multiplying_status'] ?? 'Emerging Nation' ) );
					if ( ! in_array( $m_stat, $allowed_m, true ) ) {
						$m_stat = 'Emerging Nation';
					}
					$prof_data = [
						'scope_type'         => 'nation',
						'scope_key'          => $n_name,
						'ee_started_year'    => ! empty( $mapped['ee_started_year'] ) ? (int) $mapped['ee_started_year'] : null,
						'multiplying_status' => $m_stat,
						'multiplying_year'   => ! empty( $mapped['multiplying_year'] ) ? (int) $mapped['multiplying_year'] : null,
						'gov_reg_status'     => sanitize_text_field( (string) ( $mapped['gov_reg_status'] ?? 'Registered NGO / FBO' ) ) ?: 'Registered NGO / FBO',
						'gov_reg_year'       => ! empty( $mapped['gov_reg_year'] ) ? (int) $mapped['gov_reg_year'] : null,
						'gov_reg_number'     => sanitize_text_field( (string) ( $mapped['gov_reg_number'] ?? '' ) ),
						'office_city'        => sanitize_text_field( (string) ( $mapped['office_city'] ?? '' ) ),
						'about_summary'      => sanitize_textarea_field( (string) ( $mapped['about_summary'] ?? '' ) ),
						'prayer_focus'       => sanitize_textarea_field( (string) ( $mapped['prayer_focus'] ?? '' ) ),
						'updated_at'         => current_time( 'mysql' ),
					];
					if ( $ex_pr > 0 ) {
						$wpdb->update( $t_prof, $prof_data, [ 'id' => $ex_pr ] );
						$deduped++;
					} else {
						$wpdb->insert( $t_prof, $prof_data );
						$inserted++;
					}
				}
			}
			$wpdb->query( 'COMMIT' );
		} catch ( \Throwable $e ) {
			$wpdb->query( 'ROLLBACK' );
			SystemLogger::error( 'importer', 'Transactional batch import rolled back: ' . $e->getMessage() );
			wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=importer&import_res=fail&import_msg=' . rawurlencode( 'Import rolled back: ' . $e->getMessage() ) ) );
			exit;
		}

		\EEMTS\Auth\RbacGuard::log_audit(
			$actor['email'],
			$actor['name'],
			$actor['role'],
			'DATA_IMPORT',
			"Imported {$dataset}: {$inserted} added, {$deduped} deduplicated/updated, {$skipped} skipped."
		);

		$summary = sprintf( '%d added, %d deduplicated/updated, %d skipped.', $inserted, $deduped, $skipped );
		wp_safe_redirect( admin_url( 'admin.php?page=eemts-dashboard&tab=importer&import_res=ok&import_msg=' . rawurlencode( $summary ) ) );
		exit;
	}
}
