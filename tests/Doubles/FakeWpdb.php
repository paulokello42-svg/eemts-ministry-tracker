<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Doubles;

/**
 * In-memory stand-in for WordPress's global $wpdb.
 *
 * - Records every call in $calls so tests can assert, for example, that a rejected request never wrote.
 * - Returns canned results registered with on( method, regex, result ); unmatched reads return
 *   WordPress's "nothing found" values (null / [] ) and unmatched writes report one affected row.
 * - prepare() substitutes %d %s %f %i placeholders like core and THROWS when the argument count does
 *   not match the placeholder count, so malformed queries in plugin code fail the test loudly.
 */
final class FakeWpdb {

	public string $prefix = 'wp_';
	public string $options = 'wp_options';
	public string $posts = 'wp_posts';
	public string $postmeta = 'wp_postmeta';
	public string $users = 'wp_users';
	public string $usermeta = 'wp_usermeta';
	public int $insert_id = 0;
	public string $last_error = '';

	/** @var list<array{method: string, query: string, args: array<int, mixed>}> */
	public array $calls = [];

	/** @var list<array{method: string, pattern: string, result: mixed}> */
	private array $responders = [];

	private bool $suppress = false;

	/**
	 * Registers a canned result. $result may be a value or a callable receiving ( string $query, array $args ).
	 * Later registrations win over earlier ones for the same query.
	 */
	public function on( string $method, string $pattern, $result ): self {
		array_unshift( $this->responders, [ 'method' => $method, 'pattern' => $pattern, 'result' => $result ] );
		return $this;
	}

	/** @return mixed */
	private function respond( string $method, string $query, array $args, $default ) {
		$this->calls[] = [ 'method' => $method, 'query' => $query, 'args' => $args ];
		foreach ( $this->responders as $r ) {
			if ( $r['method'] === $method && preg_match( $r['pattern'], $query ) ) {
				return is_callable( $r['result'] ) ? ( $r['result'] )( $query, $args ) : $r['result'];
			}
		}
		return $default;
	}

	/**
	 * @param mixed ...$args Either variadic values or a single array, as in core.
	 */
	public function prepare( string $query, ...$args ): string {
		if ( 1 === count( $args ) && is_array( $args[0] ) ) {
			$args = $args[0];
		}
		$args = array_values( $args );

		$expected = preg_match_all( '/(?<!%)%(?:\d+\$)?[dsfi]/', $query );
		if ( $expected !== count( $args ) ) {
			throw new \LogicException( sprintf( 'wpdb::prepare() got %d argument(s) for %d placeholder(s) in: %s', count( $args ), $expected, $query ) );
		}

		$i = 0;
		$sql = (string) preg_replace_callback(
			'/%%|%(?:\d+\$)?([dsfi])/',
			static function ( array $m ) use ( &$i, $args ): string {
				if ( '%%' === $m[0] ) {
					return '%';
				}
				$v = $args[ $i++ ];
				switch ( $m[1] ) {
					case 'd':
						return (string) (int) $v;
					case 'f':
						return (string) (float) $v;
					case 'i':
						return '`' . str_replace( '`', '``', (string) $v ) . '`';
					default:
						return "'" . addslashes( (string) $v ) . "'";
				}
			},
			$query
		);
		return $sql;
	}

	public function esc_like( string $text ): string {
		return addcslashes( $text, '_%\\' );
	}

	public function get_charset_collate(): string {
		return 'DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci';
	}

	public function suppress_errors( bool $suppress = true ): bool {
		$prev           = $this->suppress;
		$this->suppress = $suppress;
		return $prev;
	}

	/** @return int|bool */
	public function query( string $query ) {
		return $this->respond( 'query', $query, [], 1 );
	}

	/** @return mixed */
	public function get_var( ?string $query = null, int $x = 0, int $y = 0 ) {
		return $this->respond( 'get_var', (string) $query, [], null );
	}

	/** @return mixed */
	public function get_row( ?string $query = null, string $output = 'OBJECT', int $y = 0 ) {
		return $this->respond( 'get_row', (string) $query, [ $output ], null );
	}

	/** @return array<int, mixed> */
	public function get_col( ?string $query = null, int $x = 0 ): array {
		return (array) $this->respond( 'get_col', (string) $query, [], [] );
	}

	/** @return mixed */
	public function get_results( ?string $query = null, string $output = 'OBJECT' ) {
		return $this->respond( 'get_results', (string) $query, [ $output ], [] );
	}

	/** @return int|false */
	public function insert( string $table, array $data, $format = null ) {
		$res = $this->respond( 'insert', $table, [ $data ], 1 );
		if ( false !== $res ) {
			++$this->insert_id;
		}
		return $res;
	}

	/** @return int|false */
	public function replace( string $table, array $data, $format = null ) {
		return $this->respond( 'replace', $table, [ $data ], 1 );
	}

	/** @return int|false */
	public function update( string $table, array $data, array $where, $format = null, $where_format = null ) {
		return $this->respond( 'update', $table, [ $data, $where ], 1 );
	}

	/** @return int|false */
	public function delete( string $table, array $where, $where_format = null ) {
		return $this->respond( 'delete', $table, [ $where ], 1 );
	}

	/**
	 * Calls that change data: insert/update/delete/replace and any non-SELECT/SHOW query().
	 *
	 * @return list<array{method: string, query: string, args: array<int, mixed>}>
	 */
	public function writes(): array {
		return array_values(
			array_filter(
				$this->calls,
				static function ( array $c ): bool {
					if ( in_array( $c['method'], [ 'insert', 'update', 'delete', 'replace' ], true ) ) {
						return true;
					}
					return 'query' === $c['method'] && ! preg_match( '/^\s*(SELECT|SHOW|DESCRIBE)\b/i', $c['query'] );
				}
			)
		);
	}
}
