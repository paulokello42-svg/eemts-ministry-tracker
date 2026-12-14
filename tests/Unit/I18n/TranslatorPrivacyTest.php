<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\I18n;

use EEMTS\I18n\Translator;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * 6.9.5 (audit P1-1): machine translation only ever receives interface text, never personal data
 * or people's stories.
 */
final class TranslatorPrivacyTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubOptions();
	}

	public static function interfaceText(): array {
		return [
			'heading'          => [ 'Implementation Lifecycle' ],
			'status'           => [ 'Pending Approval' ],
			'programme name'   => [ 'Hope for Kids' ],
			'year in heading'  => [ '2026 Strategic Plan' ],
			'scripture ref'    => [ 'Jesus’ last command must be our first concern (Matthew 28:19–20).' ],
			'accented text'    => [ 'Évangélisation et formation des formateurs' ],
		];
	}

	#[DataProvider( 'interfaceText' )]
	public function test_interface_text_may_be_translated( string $text ): void {
		$this->assertTrue( Translator::is_safe_for_machine_translation( $text ) );
	}

	public static function personalText(): array {
		return [
			'email address'      => [ 'Requested by grace.mwangi@example.org' ],
			'phone number'       => [ 'Call Pastor John on +254 712 345 678' ],
			'local phone'        => [ 'Contact 0712-345-678 after service' ],
			'national ID'        => [ 'ID 29384756' ],
			'web link'           => [ 'See https://example.org/story/42' ],
			'social handle'      => [ 'Follow @gracechurch' ],
			'long testimony'     => [ str_repeat( 'After the training, a woman in our village gave her life to Christ. ', 7 ) ],
			'empty'              => [ '   ' ],
		];
	}

	#[DataProvider( 'personalText' )]
	public function test_personal_data_and_stories_are_refused( string $text ): void {
		$this->assertFalse( Translator::is_safe_for_machine_translation( $text ) );
	}

	public function test_limit_counts_characters_not_bytes(): void {
		$this->assertTrue( Translator::is_safe_for_machine_translation( str_repeat( 'é', Translator::MAX_MACHINE_TRANSLATE_LENGTH ) ) );
		$this->assertFalse( Translator::is_safe_for_machine_translation( str_repeat( 'é', Translator::MAX_MACHINE_TRANSLATE_LENGTH + 1 ) ) );
	}

	public function test_refused_strings_are_returned_unchanged_and_never_looked_up_or_sent(): void {
		$story = trim( str_repeat( 'Our church planted three new cells this year. ', 10 ) );
		$email = 'Requested by grace.mwangi@example.org';

		$out = Translator::translate_dynamic_batch( [ 'Pending Approval', $story, $email ], 'fr' );

		$this->assertSame( $story, $out[ $story ] );
		$this->assertSame( $email, $out[ $email ] );
		$this->assertSame( 'Pending Approval', $out['Pending Approval'] ?? 'Pending Approval' );

		$looked_up = [];
		foreach ( $this->wpdb->calls as $c ) {
			if ( str_contains( $c['query'], 'eemts_translation_cache' ) ) {
				$looked_up[] = $c['query'];
			}
		}
		$this->assertCount( 1, $looked_up, 'Only the interface string reaches the cache (and so the provider).' );
		$this->assertStringContainsString( hash( 'sha256', 'Pending Approval' ), $looked_up[0] );
		$this->assertNoDatabaseWrites( 'Refused strings are never cached' );
	}
}
