<?php
namespace EEMTS\Api;

use EEMTS\Auth\RbacGuard;
use EEMTS\Security\Crypto;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Manages read-only external Story Export API keys.
 * Keys are encrypted at rest via Crypto::encrypt(), never stored in plaintext,
 * and last-used timestamps live in a separate option to avoid write contention.
 */
class StoryExportKeyManager {

	public const OPTION_KEYS      = 'eemts_story_export_api_keys';
	public const OPTION_LAST_USED = 'eemts_story_export_key_last_used';
	public const KEY_PREFIX       = 'eemts_sx_';

	private const LAST_USED_THROTTLE_SECONDS = 60;

	/**
	 * Lists all API keys with safe metadata only (never secret_enc or decrypted plaintext).
	 *
	 * @return list<array<string, string>>
	 */
	public static function list_keys(): array {
		$entries       = self::load_entries();
		$last_used_map = self::load_last_used_map();
		$out           = [];
		foreach ( $entries as $entry ) {
			$out[] = self::to_meta( $entry, $last_used_map );
		}
		return $out;
	}

	/**
	 * Creates a new active API key and returns the plaintext once alongside metadata.
	 *
	 * @return array{id: string, key: string, meta: array<string, string>}
	 */
	public static function create_key( string $label, string $actor_email = '' ): array {
		$created = self::create_entry( $label, $actor_email, '', true );
		return $created;
	}

	/**
	 * Revokes an active key and mints a replacement referencing rotated_from.
	 * Returns null if the key ID is unknown or already revoked.
	 *
	 * @return array{id: string, key: string, meta: array<string, string>}|null
	 */
	public static function rotate_key( string $key_id, string $actor_email = '' ): ?array {
		$target_id = trim( $key_id );
		if ( '' === $target_id ) {
			return null;
		}
		$entries = self::load_entries();
		$found   = null;
		$now_utc = gmdate( 'Y-m-d H:i:s' );

		foreach ( $entries as $idx => $entry ) {
			if ( (string) ( $entry['id'] ?? '' ) === $target_id ) {
				if ( 'active' !== (string) ( $entry['status'] ?? '' ) ) {
					return null;
				}
				$entries[ $idx ]['status']     = 'revoked';
				$entries[ $idx ]['revoked_at'] = $now_utc;
				$found                         = $entries[ $idx ];
				break;
			}
		}

		if ( null === $found ) {
			return null;
		}

		self::save_entries( $entries );
		$replacement = self::create_entry( (string) ( $found['label'] ?? '' ), $actor_email, $target_id, false );

		self::log_key_audit(
			$actor_email,
			'STORY_EXPORT_KEY_ROTATED',
			sprintf(
				'Rotated Story Export API key %s (%s) to %s (%s).',
				(string) ( $found['prefix'] ?? '' ),
				$target_id,
				$replacement['meta']['prefix'],
				$replacement['id']
			)
		);

		return $replacement;
	}

	/**
	 * Revokes a key by ID. Returns true if the key exists (idempotent when already revoked).
	 */
	public static function revoke_key( string $key_id, string $actor_email = '' ): bool {
		$target_id = trim( $key_id );
		if ( '' === $target_id ) {
			return false;
		}
		$entries      = self::load_entries();
		$found_idx    = null;
		$was_active   = false;
		$entry_prefix = '';
		$entry_label  = '';

		foreach ( $entries as $idx => $entry ) {
			if ( (string) ( $entry['id'] ?? '' ) === $target_id ) {
				$found_idx    = $idx;
				$was_active   = 'active' === (string) ( $entry['status'] ?? '' );
				$entry_prefix = (string) ( $entry['prefix'] ?? '' );
				$entry_label  = (string) ( $entry['label'] ?? '' );
				break;
			}
		}

		if ( null === $found_idx ) {
			return false;
		}

		if ( $was_active ) {
			$entries[ $found_idx ]['status']     = 'revoked';
			$entries[ $found_idx ]['revoked_at'] = gmdate( 'Y-m-d H:i:s' );
			self::save_entries( $entries );
			self::log_key_audit(
				$actor_email,
				'STORY_EXPORT_KEY_REVOKED',
				sprintf( 'Revoked Story Export API key "%s" (%s, %s).', $entry_label, $entry_prefix, $target_id )
			);
		}

		return true;
	}

	/**
	 * Verifies a bearer/header API key in constant time against active encrypted keys.
	 * Updates last_used_at (throttled >= 60s) in a separate option map.
	 *
	 * @return array{id: string, label: string, prefix: string}|null
	 */
	public static function verify_key( string $provided_key ): ?array {
		$candidate = trim( $provided_key );
		if ( '' === $candidate || 0 !== strpos( $candidate, self::KEY_PREFIX ) ) {
			return null;
		}

		$entries = self::load_entries();
		$matched = null;
		foreach ( $entries as $entry ) {
			if ( 'active' !== (string) ( $entry['status'] ?? '' ) ) {
				continue;
			}
			$stored = Crypto::decrypt( (string) ( $entry['secret_enc'] ?? '' ) );
			if ( '' !== $stored && hash_equals( $stored, $candidate ) ) {
				$matched = [
					'id'     => (string) ( $entry['id'] ?? '' ),
					'label'  => (string) ( $entry['label'] ?? '' ),
					'prefix' => (string) ( $entry['prefix'] ?? '' ),
				];
				break;
			}
		}

		if ( null === $matched ) {
			return null;
		}

		self::touch_last_used( $matched['id'] );
		return $matched;
	}

	/**
	 * @return array{id: string, key: string, meta: array<string, string>}
	 */
	private static function create_entry( string $label, string $actor_email, string $rotated_from, bool $audit_create ): array {
		$clean_label = sanitize_text_field( trim( $label ) );
		if ( '' === $clean_label ) {
			$clean_label = 'Story Export Key';
		} elseif ( mb_strlen( $clean_label, 'UTF-8' ) > 120 ) {
			$clean_label = mb_substr( $clean_label, 0, 120, 'UTF-8' );
		}

		$actor_clean = sanitize_email( trim( $actor_email ) );
		if ( '' === $actor_clean && '' !== trim( $actor_email ) ) {
			$actor_clean = sanitize_text_field( trim( $actor_email ) );
		}

		$id         = self::generate_uuid();
		$raw_key    = self::KEY_PREFIX . bin2hex( random_bytes( 24 ) );
		$prefix     = substr( $raw_key, 0, 13 ) . '...';
		$secret_enc = Crypto::encrypt( $raw_key );
		$now_utc    = gmdate( 'Y-m-d H:i:s' );

		$entry = [
			'id'           => $id,
			'label'        => $clean_label,
			'prefix'       => $prefix,
			'secret_enc'   => $secret_enc,
			'status'       => 'active',
			'created_at'   => $now_utc,
			'created_by'   => $actor_clean,
			'last_used_at' => '',
			'revoked_at'   => '',
			'rotated_from' => $rotated_from,
		];

		$entries   = self::load_entries();
		$entries[] = $entry;
		self::save_entries( $entries );

		if ( $audit_create ) {
			self::log_key_audit(
				$actor_clean,
				'STORY_EXPORT_KEY_CREATED',
				sprintf( 'Created Story Export API key "%s" (%s, %s).', $clean_label, $prefix, $id )
			);
		}

		return [
			'id'   => $id,
			'key'  => $raw_key,
			'meta' => self::to_meta( $entry, self::load_last_used_map() ),
		];
	}

	/**
	 * @return list<array<string, mixed>>
	 */
	private static function load_entries(): array {
		$raw = get_option( self::OPTION_KEYS, '[]' );
		if ( is_string( $raw ) ) {
			$decoded = json_decode( $raw, true );
			$raw     = is_array( $decoded ) ? $decoded : [];
		}
		if ( ! is_array( $raw ) ) {
			return [];
		}
		$out = [];
		foreach ( $raw as $item ) {
			if ( is_array( $item ) && ! empty( $item['id'] ) ) {
				$out[] = $item;
			}
		}
		return $out;
	}

	/**
	 * @param list<array<string, mixed>> $entries
	 */
	private static function save_entries( array $entries ): void {
		$encoded = wp_json_encode( array_values( $entries ) );
		update_option( self::OPTION_KEYS, is_string( $encoded ) ? $encoded : '[]', false );
	}

	/**
	 * @return array<string, string>
	 */
	private static function load_last_used_map(): array {
		$raw = get_option( self::OPTION_LAST_USED, '[]' );
		if ( is_string( $raw ) ) {
			$decoded = json_decode( $raw, true );
			$raw     = is_array( $decoded ) ? $decoded : [];
		}
		if ( ! is_array( $raw ) ) {
			return [];
		}
		$out = [];
		foreach ( $raw as $k => $v ) {
			if ( is_string( $k ) && '' !== $k && is_string( $v ) && '' !== $v ) {
				$out[ $k ] = $v;
			}
		}
		return $out;
	}

	private static function touch_last_used( string $key_id ): void {
		if ( '' === $key_id ) {
			return;
		}
		$map     = self::load_last_used_map();
		$prev    = $map[ $key_id ] ?? '';
		$now     = time();
		$prev_ts = '' !== $prev ? (int) strtotime( $prev . ' UTC' ) : 0;
		if ( $prev_ts > 0 && ( $now - $prev_ts ) < self::LAST_USED_THROTTLE_SECONDS ) {
			return;
		}
		$map[ $key_id ] = gmdate( 'Y-m-d H:i:s', $now );
		$encoded        = wp_json_encode( $map );
		update_option( self::OPTION_LAST_USED, is_string( $encoded ) ? $encoded : '{}', false );
	}

	/**
	 * @param array<string, mixed>  $entry
	 * @param array<string, string> $last_used_map
	 * @return array<string, string>
	 */
	private static function to_meta( array $entry, array $last_used_map ): array {
		$id = (string) ( $entry['id'] ?? '' );
		return [
			'id'           => $id,
			'label'        => (string) ( $entry['label'] ?? '' ),
			'prefix'       => (string) ( $entry['prefix'] ?? '' ),
			'status'       => (string) ( $entry['status'] ?? 'active' ),
			'created_at'   => (string) ( $entry['created_at'] ?? '' ),
			'created_by'   => (string) ( $entry['created_by'] ?? '' ),
			'last_used_at' => (string) ( $last_used_map[ $id ] ?? ( $entry['last_used_at'] ?? '' ) ),
			'revoked_at'   => (string) ( $entry['revoked_at'] ?? '' ),
			'rotated_from' => (string) ( $entry['rotated_from'] ?? '' ),
		];
	}

	private static function generate_uuid(): string {
		$bytes    = random_bytes( 16 );
		$bytes[6] = chr( ( ord( $bytes[6] ) & 0x0f ) | 0x40 );
		$bytes[8] = chr( ( ord( $bytes[8] ) & 0x3f ) | 0x80 );
		$hex      = bin2hex( $bytes );
		return sprintf(
			'%s-%s-%s-%s-%s',
			substr( $hex, 0, 8 ),
			substr( $hex, 8, 4 ),
			substr( $hex, 12, 4 ),
			substr( $hex, 16, 4 ),
			substr( $hex, 20, 12 )
		);
	}

	private static function log_key_audit( string $actor_email, string $action, string $details ): void {
		global $wpdb;
		if ( isset( $wpdb ) && class_exists( RbacGuard::class ) && function_exists( 'current_time' ) && function_exists( 'wp_kses_post' ) ) {
			$clean_email = sanitize_email( $actor_email );
			RbacGuard::log_audit(
				$clean_email,
				'' !== $clean_email ? $clean_email : 'WP Admin',
				'System Administrator',
				$action,
				$details
			);
		}
	}
}
