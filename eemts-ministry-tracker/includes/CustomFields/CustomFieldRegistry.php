<?php
namespace EEMTS\CustomFields;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Dynamic Custom Field definitions (managed from Admin Console) and server-side validation.
 * Values are stored non-destructively inside each entity's `custom_data_json` (`custom_fields` key).
 */
class CustomFieldRegistry {

	public const ALLOWED_ENTITIES = [ 'workshop', 'implementation', 'church', 'story', 'restock' ];
	public const ALLOWED_TYPES    = [ 'text', 'textarea', 'number', 'date', 'select', 'multiselect', 'checkbox', 'url', 'phone' ];

	/**
	 * Generates a safe snake_case field key from a human label or key input.
	 */
	public static function sanitize_field_key( string $raw ): string {
		$slug = strtolower( trim( $raw ) );
		$slug = (string) preg_replace( '/[^a-z0-9_]+/', '_', $slug );
		$slug = trim( $slug, '_' );
		if ( '' !== $slug && ! preg_match( '/^[a-z]/', $slug ) ) {
			$slug = 'cf_' . $slug;
		}
		return substr( $slug, 0, 60 );
	}

	/**
	 * @return list<array<string, mixed>>
	 */
	public static function list_fields( ?string $entity_type = null, bool $active_only = true ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_custom_fields';
		if ( ! isset( $wpdb ) ) {
			return [];
		}

		$where  = [];
		$params = [];
		if ( null !== $entity_type && '' !== $entity_type ) {
			$et = sanitize_key( $entity_type );
			if ( in_array( $et, self::ALLOWED_ENTITIES, true ) ) {
				$where[]  = 'entity_type = %s';
				$params[] = $et;
			}
		}
		if ( $active_only ) {
			$where[] = 'is_active = 1';
		}

		$sql = "SELECT * FROM {$table}";
		if ( ! empty( $where ) ) {
			$sql .= ' WHERE ' . implode( ' AND ', $where );
		}
		$sql .= ' ORDER BY entity_type ASC, sort_order ASC, id ASC';

		if ( ! empty( $params ) ) {
			// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared -- placeholders match $params.
			$rows = (array) $wpdb->get_results( $wpdb->prepare( $sql, ...$params ), ARRAY_A );
		} else {
			// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared -- static query with no user input.
			$rows = (array) $wpdb->get_results( $sql, ARRAY_A );
		}

		return array_map( [ __CLASS__, 'format_row' ], $rows );
	}

	/**
	 * @param array<string, mixed> $row
	 * @return array<string, mixed>
	 */
	public static function format_row( array $row ): array {
		$opts = json_decode( (string) ( $row['options_json'] ?? '' ), true );
		$val  = json_decode( (string) ( $row['validation_json'] ?? '' ), true );
		$scp  = json_decode( (string) ( $row['scope_filter_json'] ?? '' ), true );
		return [
			'id'           => (int) ( $row['id'] ?? 0 ),
			'fieldKey'     => (string) ( $row['field_key'] ?? '' ),
			'entityType'   => (string) ( $row['entity_type'] ?? 'workshop' ),
			'label'        => (string) ( $row['label'] ?? '' ),
			'helpText'     => (string) ( $row['help_text'] ?? '' ),
			'fieldType'    => (string) ( $row['field_type'] ?? 'text' ),
			'options'      => is_array( $opts ) ? array_values( array_filter( array_map( 'strval', $opts ), static fn ( string $s ): bool => '' !== trim( $s ) ) ) : [],
			'validation'   => is_array( $val ) ? $val : [],
			'scopeFilter'  => is_array( $scp ) ? $scp : [],
			'showInTable'  => ! empty( $row['show_in_table'] ),
			'showInExport' => ! isset( $row['show_in_export'] ) || ! empty( $row['show_in_export'] ),
			'sortOrder'    => (int) ( $row['sort_order'] ?? 10 ),
			'isActive'     => ! isset( $row['is_active'] ) || ! empty( $row['is_active'] ),
		];
	}

	/**
	 * Creates or updates a custom field definition.
	 *
	 * @param array<string, mixed> $input
	 * @return array{field?: array<string, mixed>, error?: string, status?: int}
	 */
	public static function save_field( array $input, string $actor_email ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_custom_fields';

		$id          = max( 0, (int) ( $input['id'] ?? 0 ) );
		$entity_type = sanitize_key( (string) ( $input['entityType'] ?? ( $input['entity_type'] ?? 'workshop' ) ) );
		$field_type  = sanitize_key( (string) ( $input['fieldType'] ?? ( $input['field_type'] ?? 'text' ) ) );
		$label       = sanitize_text_field( (string) ( $input['label'] ?? '' ) );
		$help_text   = sanitize_text_field( (string) ( $input['helpText'] ?? ( $input['help_text'] ?? '' ) ) );

		if ( '' === $label ) {
			return [ 'error' => 'Field label is required.', 'status' => 400 ];
		}
		if ( ! in_array( $entity_type, self::ALLOWED_ENTITIES, true ) ) {
			return [ 'error' => 'Unsupported entity type.', 'status' => 400 ];
		}
		if ( ! in_array( $field_type, self::ALLOWED_TYPES, true ) ) {
			return [ 'error' => 'Unsupported field type.', 'status' => 400 ];
		}

		$raw_key   = (string) ( $input['fieldKey'] ?? ( $input['field_key'] ?? '' ) );
		$field_key = self::sanitize_field_key( '' !== trim( $raw_key ) ? $raw_key : $label );
		if ( strlen( $field_key ) < 2 ) {
			return [ 'error' => 'Field key must contain at least 2 alphanumeric characters.', 'status' => 400 ];
		}

		$raw_opts = $input['options'] ?? [];
		if ( is_string( $raw_opts ) ) {
			$raw_opts = preg_split( '/\r?\n/', $raw_opts ) ?: [];
		}
		$options = [];
		if ( is_array( $raw_opts ) ) {
			foreach ( $raw_opts as $opt ) {
				$clean_opt = sanitize_text_field( (string) $opt );
				if ( '' !== $clean_opt && ! in_array( $clean_opt, $options, true ) ) {
					$options[] = $clean_opt;
				}
			}
		}
		if ( in_array( $field_type, [ 'select', 'multiselect' ], true ) && empty( $options ) ) {
			return [ 'error' => 'Please provide at least one option for choice fields.', 'status' => 400 ];
		}

		$val_in     = is_array( $input['validation'] ?? null ) ? $input['validation'] : [];
		$validation = [
			'required' => ! empty( $val_in['required'] ),
		];
		if ( isset( $val_in['min'] ) && '' !== $val_in['min'] && is_numeric( $val_in['min'] ) ) {
			$validation['min'] = 0 + $val_in['min'];
		}
		if ( isset( $val_in['max'] ) && '' !== $val_in['max'] && is_numeric( $val_in['max'] ) ) {
			$validation['max'] = 0 + $val_in['max'];
		}

		$scope_in     = is_array( $input['scopeFilter'] ?? ( $input['scope_filter'] ?? null ) ) ? ( $input['scopeFilter'] ?? $input['scope_filter'] ) : [];
		$program_ids  = array_values( array_unique( array_filter( array_map( 'intval', (array) ( $scope_in['programIds'] ?? [] ) ), static fn ( int $n ): bool => $n > 0 ) ) );
		$nations      = array_values( array_unique( array_filter( array_map( 'sanitize_text_field', (array) ( $scope_in['nations'] ?? [] ) ), static fn ( string $n ): bool => '' !== $n ) ) );
		$scope_filter = [
			'programIds' => $program_ids,
			'nations'    => $nations,
		];

		$show_in_table  = ! empty( $input['showInTable'] ?? $input['show_in_table'] ?? false ) ? 1 : 0;
		$show_in_export = ( isset( $input['showInExport'] ) || isset( $input['show_in_export'] ) )
			? ( ! empty( $input['showInExport'] ?? $input['show_in_export'] ) ? 1 : 0 )
			: 1;
		$sort_order     = max( 0, min( 9999, (int) ( $input['sortOrder'] ?? ( $input['sort_order'] ?? 10 ) ) ) );
		$is_active      = ( isset( $input['isActive'] ) || isset( $input['is_active'] ) )
			? ( ! empty( $input['isActive'] ?? $input['is_active'] ) ? 1 : 0 )
			: 1;

		$duplicate_id = (int) $wpdb->get_var(
			$wpdb->prepare( "SELECT id FROM {$table} WHERE field_key = %s LIMIT 1", $field_key )
		);
		if ( $duplicate_id > 0 && $duplicate_id !== $id ) {
			return [ 'error' => "A custom field with key '{$field_key}' already exists.", 'status' => 409 ];
		}

		$data = [
			'field_key'         => $field_key,
			'entity_type'       => $entity_type,
			'label'             => $label,
			'help_text'         => $help_text,
			'field_type'        => $field_type,
			'options_json'      => wp_json_encode( $options ),
			'validation_json'   => wp_json_encode( $validation ),
			'scope_filter_json' => wp_json_encode( $scope_filter ),
			'show_in_table'     => $show_in_table,
			'show_in_export'    => $show_in_export,
			'sort_order'        => $sort_order,
			'is_active'         => $is_active,
		];

		if ( $id > 0 ) {
			$existing = $wpdb->get_row( $wpdb->prepare( "SELECT id FROM {$table} WHERE id = %d LIMIT 1", $id ), ARRAY_A );
			if ( ! $existing ) {
				return [ 'error' => 'Custom field not found.', 'status' => 404 ];
			}
			// Preserve historical key identity on edit so previously saved custom_data_json stays mapped.
			unset( $data['field_key'] );
			$wpdb->update( $table, $data, [ 'id' => $id ] );
			$row_id = $id;
		} else {
			$data['created_by_email'] = sanitize_email( $actor_email );
			$wpdb->insert( $table, $data );
			$row_id = (int) $wpdb->insert_id;
		}

		$saved = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d LIMIT 1", $row_id ), ARRAY_A );
		return [
			'field' => is_array( $saved ) ? self::format_row( $saved ) : [],
		];
	}

	/**
	 * Soft-archives or restores a field definition without deleting recorded JSON values.
	 *
	 * @return array{field?: array<string, mixed>, error?: string, status?: int}
	 */
	public static function set_active( int $id, bool $active ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_custom_fields';
		$row   = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d LIMIT 1", $id ), ARRAY_A );
		if ( ! is_array( $row ) ) {
			return [ 'error' => 'Custom field not found.', 'status' => 404 ];
		}
		$wpdb->update( $table, [ 'is_active' => $active ? 1 : 0 ], [ 'id' => $id ], [ '%d' ], [ '%d' ] );
		$row['is_active'] = $active ? 1 : 0;
		return [ 'field' => self::format_row( $row ) ];
	}

	/**
	 * Validates and sanitizes submitted custom field values for one record save.
	 *
	 * @param array<string, mixed> $raw_values
	 * @param array{programId?: int, nation?: string} $context
	 * @param list<array<string, mixed>>|null $defs Optional definitions (injectable for unit tests).
	 * @return array{values: array<string, mixed>, errors: array<string, string>}
	 */
	public static function validate_and_sanitize_values( string $entity_type, array $raw_values, array $context = [], ?array $defs = null ): array {
		$fields = $defs ?? self::list_fields( $entity_type, true );
		$prog   = (int) ( $context['programId'] ?? 0 );
		$nation = trim( (string) ( $context['nation'] ?? '' ) );

		$values = [];
		$errors = [];

		foreach ( $fields as $f ) {
			if ( empty( $f['isActive'] ) || (string) ( $f['entityType'] ?? '' ) !== $entity_type ) {
				continue;
			}
			$scope = (array) ( $f['scopeFilter'] ?? [] );
			$pids  = array_map( 'intval', (array) ( $scope['programIds'] ?? [] ) );
			if ( ! empty( $pids ) && $prog > 0 && ! in_array( $prog, $pids, true ) ) {
				continue;
			}
			if ( ! empty( $pids ) && $prog <= 0 ) {
				continue;
			}
			$nats = array_map( 'strtolower', array_map( 'strval', (array) ( $scope['nations'] ?? [] ) ) );
			if ( ! empty( $nats ) && ( '' === $nation || ! in_array( strtolower( $nation ), $nats, true ) ) ) {
				continue;
			}

			$key      = (string) ( $f['fieldKey'] ?? '' );
			$label    = (string) ( $f['label'] ?? $key );
			$type     = (string) ( $f['fieldType'] ?? 'text' );
			$rules    = (array) ( $f['validation'] ?? [] );
			$required = ! empty( $rules['required'] );
			$raw      = $raw_values[ $key ] ?? null;

			if ( 'checkbox' === $type ) {
				$bool = in_array( $raw, [ true, 1, '1', 'true', 'yes', 'on' ], true );
				if ( $required && ! $bool ) {
					$errors[ $key ] = "{$label} is required.";
					continue;
				}
				$values[ $key ] = $bool;
				continue;
			}

			if ( 'multiselect' === $type ) {
				$allowed = (array) ( $f['options'] ?? [] );
				$picked  = is_array( $raw ) ? array_values( array_unique( array_filter( array_map( 'sanitize_text_field', array_map( 'strval', $raw ) ) ) ) ) : [];
				if ( ! empty( $allowed ) ) {
					$picked = array_values( array_intersect( $picked, $allowed ) );
				}
				if ( $required && empty( $picked ) ) {
					$errors[ $key ] = "Please select at least one option for {$label}.";
					continue;
				}
				if ( ! empty( $picked ) ) {
					$values[ $key ] = $picked;
				}
				continue;
			}

			$str_val = trim( (string) ( is_scalar( $raw ) ? $raw : '' ) );
			if ( '' === $str_val ) {
				if ( $required ) {
					$errors[ $key ] = "{$label} is required.";
				}
				continue;
			}

			if ( 'number' === $type ) {
				if ( ! is_numeric( $str_val ) ) {
					$errors[ $key ] = "{$label} must be a valid number.";
					continue;
				}
				$num = 0 + $str_val;
				if ( isset( $rules['min'] ) && is_numeric( $rules['min'] ) && $num < ( 0 + $rules['min'] ) ) {
					$errors[ $key ] = "{$label} must be at least {$rules['min']}.";
					continue;
				}
				if ( isset( $rules['max'] ) && is_numeric( $rules['max'] ) && $num > ( 0 + $rules['max'] ) ) {
					$errors[ $key ] = "{$label} must be at most {$rules['max']}.";
					continue;
				}
				$values[ $key ] = $num;
			} elseif ( 'date' === $type ) {
				if ( ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $str_val ) ) {
					$errors[ $key ] = "{$label} must be a valid date (YYYY-MM-DD).";
					continue;
				}
				$values[ $key ] = $str_val;
			} elseif ( 'select' === $type ) {
				$allowed = (array) ( $f['options'] ?? [] );
				if ( ! empty( $allowed ) && ! in_array( $str_val, $allowed, true ) ) {
					$errors[ $key ] = "Invalid selection for {$label}.";
					continue;
				}
				$values[ $key ] = sanitize_text_field( $str_val );
			} elseif ( 'url' === $type ) {
				$clean_url = esc_url_raw( $str_val );
				if ( '' === $clean_url || ! preg_match( '#^https?://#i', $clean_url ) ) {
					$errors[ $key ] = "{$label} must be a valid http(s) URL.";
					continue;
				}
				$values[ $key ] = $clean_url;
			} elseif ( 'textarea' === $type ) {
				$values[ $key ] = sanitize_textarea_field( $str_val );
			} else {
				$values[ $key ] = sanitize_text_field( $str_val );
			}
		}

		return [
			'values' => $values,
			'errors' => $errors,
		];
	}

	/**
	 * Lists active custom field definitions flagged for CSV export (`showInExport: true`).
	 *
	 * @return list<array<string, mixed>>
	 */
	public static function list_export_fields( string $entity_type ): array {
		return array_values(
			array_filter(
				self::list_fields( $entity_type, true ),
				static fn ( array $f ): bool => ! empty( $f['showInExport'] ) && '' !== (string) ( $f['fieldKey'] ?? '' )
			)
		);
	}

	/**
	 * Decodes a record's `custom_data_json` column into an associative `fieldKey => value` array.
	 *
	 * @return array<string, mixed>
	 */
	public static function decode_custom_fields( ?string $custom_data_json ): array {
		if ( null === $custom_data_json || '' === trim( $custom_data_json ) ) {
			return [];
		}
		$meta = json_decode( $custom_data_json, true );
		if ( ! is_array( $meta ) || ! is_array( $meta['custom_fields'] ?? null ) ) {
			return [];
		}
		$out = [];
		foreach ( $meta['custom_fields'] as $k => $v ) {
			$key = (string) $k;
			if ( '' !== $key ) {
				$out[ $key ] = $v;
			}
		}
		return $out;
	}

	/**
	 * Returns a JSON-object-safe value (`stdClass` when empty, associative array when non-empty)
	 * for `customFields` in REST payloads.
	 *
	 * @return array<string, mixed>|\stdClass
	 */
	public static function normalize_custom_fields_map( ?string $custom_data_json ) {
		$map = self::decode_custom_fields( $custom_data_json );
		return ! empty( $map ) ? $map : new \stdClass();
	}

	/**
	 * Formats one custom field value into a flat string suitable for CSV export.
	 *
	 * @param mixed $value
	 */
	public static function format_export_value( $value, string $field_type = 'text' ): string {
		if ( null === $value ) {
			return '';
		}
		if ( 'checkbox' === $field_type || is_bool( $value ) ) {
			if ( is_bool( $value ) ) {
				return $value ? 'Yes' : 'No';
			}
			$low = strtolower( trim( (string) ( is_scalar( $value ) ? $value : '' ) ) );
			if ( '' === $low ) {
				return '';
			}
			return in_array( $low, [ '1', 'true', 'yes', 'on' ], true ) ? 'Yes' : 'No';
		}
		if ( is_array( $value ) ) {
			$clean = array_values(
				array_filter(
					array_map( static fn ( $v ): string => trim( (string) ( is_scalar( $v ) ? $v : '' ) ), $value ),
					static fn ( string $s ): bool => '' !== $s
				)
			);
			return implode( ', ', $clean );
		}
		return is_scalar( $value ) ? (string) $value : '';
	}
}
