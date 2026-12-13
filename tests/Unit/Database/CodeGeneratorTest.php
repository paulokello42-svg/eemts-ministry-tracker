<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Database;

use EEMTS\Database\CodeGenerator;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * Three-letter nation prefixes used in every workshop / implementation / event code.
 */
final class CodeGeneratorTest extends TestCase {

	public static function prefixes(): array {
		return [
			'stored ISO wins'                    => [ 'Kenya', 'ken', 'KEN' ],
			'stored ISO is cleaned'              => [ 'Kenya', ' u-g-a ', 'UGA' ],
			'invalid stored ISO falls through'   => [ 'Nigeria', 'NG', 'NGA' ],
			'smart map: Niger vs Nigeria'        => [ 'Niger', '', 'NER' ],
			'smart map: Mali vs Malawi'          => [ 'malawi', '', 'MWI' ],
			'smart map: ASCII apostrophe'        => [ "Cote d'Ivoire", '', 'CIV' ],
			'smart map: alias'                   => [ 'Ivory Coast', '', 'CIV' ],
			'accented, curly apostrophe'         => [ 'Côte d’Ivoire', '', 'CIV' ],
			'accented, straight apostrophe'      => [ "Côte d'Ivoire", '', 'CIV' ],
			'accented, lowercase'                => [ 'côte d’ivoire', '', 'CIV' ],
			// Accented names outside the map keep the same initials fallback as before the mb fix.
			'accented fallback, two words'       => [ 'São Tomé', '', 'STO' ],
			'accented fallback, one word'        => [ 'Réunion', '', 'RNN' ],
			'accented spelling with stored ISO'  => [ 'Côte d’Ivoire', 'CIV', 'CIV' ],
			'smart map: DRC split'               => [ 'DRC-East', '', 'DRE' ],
			'smart map: South Sudan'             => [ 'South Sudan', '', 'SSD' ],
			'three+ words → initials'            => [ 'Sao Tome and Principe', '', 'STA' ],
			'two words → first + two letters'    => [ 'Sierra Leone', '', 'SLE' ],
			'two words, short second word'       => [ 'Cape V', '', 'CVX' ],
			'one word → first + consonants'      => [ 'Kenya', '', 'KNY' ],
			'one word, vowel heavy'              => [ 'Togo', '', 'TOG' ],
			'empty name'                         => [ '   ', '', 'UNK' ],
		];
	}

	#[DataProvider( 'prefixes' )]
	public function test_get_smart_iso_prefix( string $name, string $stored, string $expected ): void {
		$this->assertSame( $expected, CodeGenerator::get_smart_iso_prefix( $name, $stored ) );
	}

	public function test_prefix_is_always_three_uppercase_characters(): void {
		foreach ( [ 'Chad', 'Eswatini', 'Ivory Coast', 'Guinea-Bissau', 'a', 'Oo', 'Ukraine' ] as $nation ) {
			$this->assertMatchesRegularExpression( '/^[A-Z0-9]{3}$/', CodeGenerator::get_smart_iso_prefix( $nation ), $nation );
		}
	}
}
