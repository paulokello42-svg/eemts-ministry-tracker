<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\I18n;

use EEMTS\I18n\Translator;
use EEMTS\Tests\TestCase;

/**
 * Acceptance & regression tests for Welcome Screen keys in Translator::get_dictionary().
 */
final class TranslatorWelcomeKeysTest extends TestCase {

	private const BODY_COPY = 'Manage your ministry activities, track progress, and receive coaching on how to gather, build, and share EE stories.';

	private const WELCOME_KEYS = [
		'Select Language',
		self::BODY_COPY,
		'Evangelism Explosion',
		'Ministry Tracking System',
		'Get Started',
		'Sign In',
		'Language',
		'Active',
	];

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubOptions();
	}

	public function test_supported_locales_contains_all_nine_canonical_locales(): void {
		$this->assertSame(
			[ 'en-GB', 'en-US', 'fr-AF', 'sw', 'fr', 'es', 'pt', 'zh', 'ar' ],
			array_keys( Translator::SUPPORTED_LOCALES )
		);
	}

	public function test_get_dictionary_includes_welcome_keys_for_all_supported_locales(): void {
		$dict = Translator::get_dictionary();

		foreach ( array_keys( Translator::SUPPORTED_LOCALES ) as $locale ) {
			$this->assertArrayHasKey( $locale, $dict, "Missing locale {$locale} in Translator::get_dictionary()." );

			foreach ( [ 'Select Language', self::BODY_COPY ] as $key ) {
				$this->assertArrayHasKey( $key, $dict[ $locale ], "Missing key '{$key}' for locale '{$locale}'." );
				$translated = $dict[ $locale ][ $key ];
				$this->assertIsString( $translated );
				$this->assertNotSame( '', trim( $translated ), "Empty translation for '{$key}' in '{$locale}'." );

				if ( ! in_array( $locale, [ 'en-GB', 'en-US' ], true ) ) {
					$this->assertNotSame(
						$key,
						$translated,
						"Non-English locale '{$locale}' must not fall back to raw English for '{$key}'."
					);
				}
			}

			foreach ( self::WELCOME_KEYS as $key ) {
				$this->assertArrayHasKey( $key, $dict[ $locale ], "Missing welcome key '{$key}' for locale '{$locale}'." );
				$this->assertNotSame( '', trim( (string) $dict[ $locale ][ $key ] ) );
			}
		}
	}

	public function test_translate_resolves_select_language_and_body_copy_across_non_english_locales(): void {
		foreach ( [ 'fr-AF', 'sw', 'fr', 'es', 'pt', 'zh', 'ar' ] as $locale ) {
			$selectLang = Translator::translate( 'Select Language', $locale );
			$bodyCopy   = Translator::translate( self::BODY_COPY, $locale );

			$this->assertNotSame( 'Select Language', $selectLang, "Expected localized 'Select Language' for {$locale}." );
			$this->assertNotSame( self::BODY_COPY, $bodyCopy, "Expected localized BODY_COPY for {$locale}." );
		}
	}

	public function test_get_custom_overrides_returns_only_custom_entries_across_canonical_locales(): void {
		$this->assertSame( [], array_filter( Translator::get_custom_overrides() ) );

		$this->options['eemts_custom_translations'] = [
			'fr'      => [ 'Dashboard' => 'Mon Tableau', '' => 'Ignore Empty Key' ],
			'invalid' => [ 'Dashboard' => 'Should Ignore' ],
		];

		$overrides = Translator::get_custom_overrides();
		$this->assertSame( array_keys( Translator::SUPPORTED_LOCALES ), array_keys( $overrides ) );
		$this->assertSame( [ 'Dashboard' => 'Mon Tableau' ], $overrides['fr'] );
		$this->assertSame( [], $overrides['es'] );
		$this->assertArrayNotHasKey( 'invalid', $overrides );
	}
}
