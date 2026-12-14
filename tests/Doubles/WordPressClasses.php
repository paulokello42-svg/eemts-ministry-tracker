<?php
/**
 * Minimal stand-ins for the WordPress core classes EEMTS code instantiates or type-hints.
 *
 * They implement only the methods the plugin calls (get_param, get_json_params, get_header,
 * get_route, get_method, get_body; WP_REST_Response data/status/headers; WP_Error code/message/data),
 * with the same semantics as core. They are defined only when the real classes are absent.
 */

// phpcs:disable Generic.Files.OneObjectStructurePerFile.MultipleFound

if ( ! class_exists( 'WP_Error' ) ) {
	class WP_Error {
		/** @var array<string, string[]> */
		public array $errors = [];
		/** @var array<string, mixed> */
		public array $error_data = [];

		public function __construct( string $code = '', string $message = '', $data = '' ) {
			if ( '' === $code ) {
				return;
			}
			$this->errors[ $code ][] = $message;
			if ( '' !== $data ) {
				$this->error_data[ $code ] = $data;
			}
		}

		public function get_error_code(): string {
			$codes = array_keys( $this->errors );
			return (string) ( $codes[0] ?? '' );
		}

		public function get_error_message( string $code = '' ): string {
			$code = '' !== $code ? $code : $this->get_error_code();
			return (string) ( $this->errors[ $code ][0] ?? '' );
		}

		public function get_error_data( string $code = '' ) {
			$code = '' !== $code ? $code : $this->get_error_code();
			return $this->error_data[ $code ] ?? null;
		}
	}
}

if ( ! class_exists( 'WP_HTTP_Response' ) ) {
	class WP_HTTP_Response {
		/** @var mixed */
		public $data;
		public int $status;
		/** @var array<string, string> */
		public array $headers = [];

		public function __construct( $data = null, int $status = 200, array $headers = [] ) {
			$this->data    = $data;
			$this->status  = $status;
			$this->headers = $headers;
		}

		public function get_data() {
			return $this->data;
		}

		public function set_data( $data ): void {
			$this->data = $data;
		}

		public function get_status(): int {
			return $this->status;
		}

		public function set_status( int $status ): void {
			$this->status = $status;
		}

		public function header( string $key, string $value, bool $replace = true ): void {
			if ( $replace || ! isset( $this->headers[ $key ] ) ) {
				$this->headers[ $key ] = $value;
			} else {
				$this->headers[ $key ] .= ', ' . $value;
			}
		}

		/** @return array<string, string> */
		public function get_headers(): array {
			return $this->headers;
		}
	}
}

if ( ! class_exists( 'WP_REST_Response' ) ) {
	class WP_REST_Response extends WP_HTTP_Response {
	}
}

if ( ! class_exists( 'WP_REST_Request' ) ) {
	class WP_REST_Request {
		private string $method;
		private string $route;
		/** @var array<string, mixed> */
		private array $params = [];
		/** @var array<string, mixed>|null */
		private ?array $json = null;
		/** @var array<string, string> Header names are normalised like core: lowercase, "-" -> "_". */
		private array $headers = [];
		private string $body = '';
		/** @var array<string, mixed> Like $_FILES. */
		private array $files = [];

		public function __construct( string $method = 'GET', string $route = '' ) {
			$this->method = strtoupper( $method );
			$this->route  = $route;
		}

		private static function canonical_header( string $key ): string {
			return str_replace( '-', '_', strtolower( $key ) );
		}

		public function get_method(): string {
			return $this->method;
		}

		public function get_route(): string {
			return $this->route;
		}

		public function set_header( string $key, string $value ): void {
			$this->headers[ self::canonical_header( $key ) ] = $value;
		}

		public function get_header( string $key ): ?string {
			return $this->headers[ self::canonical_header( $key ) ] ?? null;
		}

		public function set_param( string $key, $value ): void {
			$this->params[ $key ] = $value;
		}

		/** Like core, JSON body params take precedence over query/body params. */
		public function get_param( string $key ) {
			if ( is_array( $this->json ) && array_key_exists( $key, $this->json ) ) {
				return $this->json[ $key ];
			}
			return $this->params[ $key ] ?? null;
		}

		/** @return array<string, mixed> */
		public function get_params(): array {
			return array_merge( $this->params, is_array( $this->json ) ? $this->json : [] );
		}

		public function set_json_params( array $json ): void {
			$this->json = $json;
			$this->body = (string) json_encode( $json );
		}

		/** @return array<string, mixed>|null */
		public function get_json_params(): ?array {
			return $this->json;
		}

		public function get_body(): string {
			return $this->body;
		}

		/** @param array<string, mixed> $files */
		public function set_file_params( array $files ): void {
			$this->files = $files;
		}

		/** @return array<string, mixed> */
		public function get_file_params(): array {
			return $this->files;
		}
	}
}
