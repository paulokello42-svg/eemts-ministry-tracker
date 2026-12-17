<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\I18n;

use Brain\Monkey\Functions;
use EEMTS\Admin\AdminMenu;
use EEMTS\Api\Controllers\TelemetrySupportController;
use EEMTS\Api\RestRoutes;
use EEMTS\Database\Installer;
use EEMTS\I18n\Translator;
use EEMTS\Security\Crypto;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * M3 suite for Translator upgrade:
 *  - Gemini 3.5 Flash Lite default & deprecated model migration
 *  - Google AI Studio Interactions API (steps/outputs/status/error) & generateContent fallback
 *  - Azure AI Translator v3.0 endpoint normalization, SSRF guard, locale mapping, headers, & sub-chunking
 *  - Bidirectional failover, single-charge daily budget, TRANSIENT_LAST_STATUS, & test_connection()
 *  - 96-term EEI glossary, acronyms, HTML, placeholders, percentages, collision-free tokens & entity decode
 *  - AdminMenu save/test handlers & REST /admin/translation/status contract
 */
final class TranslatorFailoverAndPreservationTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubOptions();
		$this->stubTransients();
		Functions\when( 'current_time' )->justReturn( '2026-12-17 12:00:00' );
		Functions\when( 'is_wp_error' )->alias( static fn ( $thing ): bool => $thing instanceof \WP_Error );
		Functions\when( 'wp_remote_retrieve_response_code' )->alias(
			static fn ( $resp ): int => is_array( $resp ) ? (int) ( $resp['response']['code'] ?? 0 ) : 0
		);
		Functions\when( 'wp_remote_retrieve_body' )->alias(
			static fn ( $resp ): string => is_array( $resp ) ? (string) ( $resp['body'] ?? '' ) : ''
		);
	}

	private static function httpJsonResponse( int $code, $body ): array {
		return [
			'response' => [ 'code' => $code ],
			'body'     => is_string( $body ) ? $body : (string) json_encode( $body ),
		];
	}

	private function configureGemini( string $key = 'AIzaTestGeminiKey1234', string $model = Translator::DEFAULT_GEMINI_MODEL ): void {
		$this->options[ Translator::OPTION_PROVIDER ]     = 'gemini';
		$this->options[ Translator::OPTION_API_KEY ]      = Crypto::encrypt( $key );
		$this->options[ Translator::OPTION_GEMINI_MODEL ] = $model;
	}

	private function configureAzure(
		string $key = 'AzureTestSecretKey5678',
		string $endpoint = Translator::DEFAULT_AZURE_ENDPOINT,
		string $region = ''
	): void {
		$this->options[ Translator::OPTION_AZURE_KEY ]      = Crypto::encrypt( $key );
		$this->options[ Translator::OPTION_AZURE_ENDPOINT ] = $endpoint;
		$this->options[ Translator::OPTION_AZURE_REGION ]   = $region;
	}

	/**
	 * Replaces every EEMTSX... marker in an Interactions/generateContent payload with its
	 * exact marker intact, prefixing translated text so verify_restored_translation() succeeds.
	 */
	private static function translateLlmPayload( string $bodyJson, string $prefix = '[FR] ' ): string {
		$decoded = json_decode( $bodyJson, true );
		$userMsg = (string) ( $decoded['input'] ?? ( $decoded['contents'][0]['parts'][0]['text'] ?? '' ) );
		if ( preg_match( '/(\{.*\})\s*$/s', $userMsg, $m ) ) {
			$inputMap = json_decode( $m[1], true );
			if ( is_array( $inputMap ) ) {
				$out = [];
				foreach ( $inputMap as $k => $v ) {
					$out[ (string) $k ] = $prefix . (string) $v;
				}
				return (string) json_encode( $out );
			}
		}
		return '{}';
	}

	// -------------------------------------------------------------------------
	// 1. Gemini Model Fix & Migration
	// -------------------------------------------------------------------------

	public function test_default_gemini_model_is_gemini_3_5_flash_lite(): void {
		$this->assertSame( 'gemini-3.5-flash-lite', Translator::DEFAULT_GEMINI_MODEL );
	}

	public static function geminiModelNormalizationCases(): array {
		return [
			'deprecated 2.5 flash'         => [ 'gemini-2.5-flash', 'gemini-3.5-flash-lite' ],
			'prefixed deprecated 2.5'      => [ 'models/gemini-2.5-flash', 'gemini-3.5-flash-lite' ],
			'deprecated 2.0 flash'         => [ 'gemini-2.0-flash', 'gemini-3.5-flash-lite' ],
			'deprecated 1.5 pro uppercase' => [ 'MODELS/GEMINI-1.5-PRO', 'gemini-3.5-flash-lite' ],
			'empty string'                 => [ '   ', 'gemini-3.5-flash-lite' ],
			'valid custom override'        => [ 'gemini-3.5-flash', 'gemini-3.5-flash' ],
			'prefixed valid override'      => [ 'models/gemini-3.5-flash', 'gemini-3.5-flash' ],
		];
	}

	#[DataProvider( 'geminiModelNormalizationCases' )]
	public function test_normalize_gemini_model( string $input, string $expected ): void {
		$this->assertSame( $expected, Translator::normalize_gemini_model( $input ) );
	}

	public function test_migrate_deprecated_gemini_model_updates_saved_option_idempotently(): void {
		$this->assertFalse( Translator::migrate_deprecated_gemini_model() );

		$this->options[ Translator::OPTION_GEMINI_MODEL ] = 'gemini-2.5-flash';
		$this->assertTrue( Translator::migrate_deprecated_gemini_model() );
		$this->assertSame( 'gemini-3.5-flash-lite', $this->options[ Translator::OPTION_GEMINI_MODEL ] );

		// Second call is an idempotent no-op.
		$this->assertFalse( Translator::migrate_deprecated_gemini_model() );

		// Valid override is preserved untouched.
		$this->options[ Translator::OPTION_GEMINI_MODEL ] = 'gemini-3.5-flash';
		$this->assertFalse( Translator::migrate_deprecated_gemini_model() );
		$this->assertSame( 'gemini-3.5-flash', $this->options[ Translator::OPTION_GEMINI_MODEL ] );
	}

	public function test_installer_maybe_upgrade_migrates_deprecated_gemini_model_once(): void {
		Functions\stubs(
			[
				'wp_next_scheduled' => 1234567890,
				'is_admin'          => false,
			]
		);
		$this->options['eemts_db_version']                  = '6.14.1';
		$this->options['eemts_rollup_table_verified_6130']  = '1';
		$this->options['eemts_mojibake_repaired_6130']      = '1';
		$this->options['eemts_min_words_60_migrated_6140']  = '1';
		$this->options[ Translator::OPTION_GEMINI_MODEL ]   = 'gemini-2.5-flash';

		Installer::maybe_upgrade();

		$this->assertSame( 'gemini-3.5-flash-lite', $this->options[ Translator::OPTION_GEMINI_MODEL ] );
		$this->assertSame( '1', $this->options['eemts_gemini_model_migrated_6141'] ?? null );

		// Subsequent call performs zero DB queries and preserves any custom model set afterward.
		$this->options[ Translator::OPTION_GEMINI_MODEL ] = 'gemini-3.5-flash';
		$this->wpdb->calls                                = [];
		Installer::maybe_upgrade();
		$this->assertCount( 0, $this->wpdb->calls );
		$this->assertSame( 'gemini-3.5-flash', $this->options[ Translator::OPTION_GEMINI_MODEL ] );
	}

	// -------------------------------------------------------------------------
	// 2. Google AI Studio Interactions API & generateContent Fallback
	// -------------------------------------------------------------------------

	public function test_gemini_interactions_api_supports_steps_and_outputs_and_sends_required_headers_and_schema(): void {
		$this->configureGemini( 'AIzaGeminiSecret001', Translator::DEFAULT_GEMINI_MODEL );
		$captured = [];

		Functions\when( 'wp_remote_post' )->alias(
			static function ( string $url, array $args ) use ( &$captured ): array {
				$captured[] = [ 'url' => $url, 'args' => $args ];
				$jsonText   = self::translateLlmPayload( (string) $args['body'], '[FR] ' );
				if ( count( $captured ) === 1 ) {
					return self::httpJsonResponse(
						200,
						[
							'status' => 'completed',
							'steps'  => [
								[ 'type' => 'thought', 'text' => 'thinking' ],
								[ 'type' => 'model_output', 'content' => [ [ 'type' => 'text', 'text' => $jsonText ] ] ],
							],
						]
					);
				}
				return self::httpJsonResponse(
					200,
					[
						'status'  => 'completed',
						'outputs' => [
							[ 'text' => $jsonText ],
						],
					]
				);
			}
		);

		$resSteps = Translator::translate_dynamic_batch( [ 'Pending Approval' ], 'fr' );
		$this->assertSame( '[FR] Pending Approval', $resSteps['Pending Approval'] );

		$resOutputs = Translator::translate_dynamic_batch( [ 'National Setup' ], 'fr' );
		$this->assertSame( '[FR] National Setup', $resOutputs['National Setup'] );

		$this->assertCount( 2, $captured );
		foreach ( $captured as $req ) {
			$this->assertSame( 'https://generativelanguage.googleapis.com/v1beta/interactions', $req['url'] );
			$this->assertSame( 'AIzaGeminiSecret001', $req['args']['headers']['x-goog-api-key'] ?? '' );
			$body = json_decode( (string) $req['args']['body'], true );
			$this->assertSame( 'gemini-3.5-flash-lite', $body['model'] );
			$this->assertSame(
				[ 'type' => 'text', 'mime_type' => 'application/json' ],
				$body['response_format'] ?? null
			);
		}
	}

	public static function interactionsFailureModes(): array {
		return [
			'http 404'        => [ self::httpJsonResponse( 404, [ 'error' => [ 'message' => 'Not found' ] ] ) ],
			'http 500'        => [ self::httpJsonResponse( 500, [ 'error' => [ 'message' => 'Internal error' ] ] ) ],
			'status failed'   => [ self::httpJsonResponse( 200, [ 'status' => 'failed' ] ) ],
			'error in body'   => [ self::httpJsonResponse( 200, [ 'status' => 'completed', 'error' => [ 'message' => 'Quota hit' ] ] ) ],
		];
	}

	#[DataProvider( 'interactionsFailureModes' )]
	public function test_gemini_falls_back_to_generate_content_on_interactions_failure( array $interResp ): void {
		$this->configureGemini( 'AIzaGeminiSecret002', Translator::DEFAULT_GEMINI_MODEL );
		$this->options[ Translator::OPTION_FAILOVER_ENABLED ] = '0';
		$urls = [];

		Functions\when( 'wp_remote_post' )->alias(
			static function ( string $url, array $args ) use ( &$urls, $interResp ): array {
				$urls[] = $url;
				if ( str_ends_with( $url, '/v1beta/interactions' ) ) {
					return $interResp;
				}
				$jsonText = self::translateLlmPayload( (string) $args['body'], '[ES] ' );
				return self::httpJsonResponse(
					200,
					[
						'candidates' => [
							[ 'content' => [ 'parts' => [ [ 'text' => $jsonText ] ] ] ],
						],
					]
				);
			}
		);

		$out = Translator::translate_dynamic_batch( [ 'Pending Approval' ], 'es' );
		$this->assertSame( '[ES] Pending Approval', $out['Pending Approval'] );
		$this->assertSame(
			[
				'https://generativelanguage.googleapis.com/v1beta/interactions',
				'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
			],
			$urls
		);
	}

	public function test_custom_gemini_model_override_is_preserved_on_transient_429_503_failure(): void {
		$this->configureGemini( 'AIzaGeminiSecret003', 'gemini-3.5-flash' );
		$this->options[ Translator::OPTION_FAILOVER_ENABLED ] = '0';
		$urls = [];

		Functions\when( 'wp_remote_post' )->alias(
			static function ( string $url, array $args ) use ( &$urls ): array {
				$urls[] = $url;
				$body   = json_decode( (string) $args['body'], true );
				// Custom model hits 429 on interactions and 503 on generateContent; default succeeds.
				if ( str_ends_with( $url, '/v1beta/interactions' ) && 'gemini-3.5-flash' === ( $body['model'] ?? '' ) ) {
					return self::httpJsonResponse( 429, [ 'error' => [ 'message' => 'Rate limited' ] ] );
				}
				if ( str_contains( $url, 'models/gemini-3.5-flash:generateContent' ) ) {
					return self::httpJsonResponse( 503, [ 'error' => [ 'message' => 'Service unavailable' ] ] );
				}
				$jsonText = self::translateLlmPayload( (string) $args['body'], '[PT] ' );
				return self::httpJsonResponse( 200, [ 'outputs' => [ [ 'text' => $jsonText ] ] ] );
			}
		);

		$out = Translator::translate_dynamic_batch( [ 'Pending Approval' ], 'pt' );
		$this->assertSame( '[PT] Pending Approval', $out['Pending Approval'] );
		$this->assertSame( 'gemini-3.5-flash', $this->options[ Translator::OPTION_GEMINI_MODEL ] );
		$this->assertCount( 3, $urls );
	}

	public function test_http_401_on_interactions_short_circuits_generate_content_and_triggers_failover(): void {
		$this->configureGemini( 'AIzaBadKey', 'gemini-3.5-flash' );
		$this->configureAzure( 'AzureGoodKey' );
		$urls = [];

		Functions\when( 'wp_remote_post' )->alias(
			static function ( string $url, array $args ) use ( &$urls ): array {
				$urls[] = $url;
				if ( str_contains( $url, 'generativelanguage.googleapis.com' ) ) {
					return self::httpJsonResponse( 401, [ 'error' => [ 'message' => 'API key invalid' ] ] );
				}
				return self::httpJsonResponse( 200, [ [ 'translations' => [ [ 'text' => '[AZ-FR] Pending Approval' ] ] ] ] );
			}
		);

		$out = Translator::translate_dynamic_batch( [ 'Pending Approval' ], 'fr' );
		$this->assertSame( '[AZ-FR] Pending Approval', $out['Pending Approval'] );
		$this->assertCount( 2, $urls, '401 on Interactions must short-circuit generateContent and secondary Gemini model.' );
		$this->assertSame( 'https://generativelanguage.googleapis.com/v1beta/interactions', $urls[0] );
		$this->assertStringStartsWith( 'https://api.cognitive.microsofttranslator.com/translate', $urls[1] );
	}

	// -------------------------------------------------------------------------
	// 3. Azure AI Translator v3.0
	// -------------------------------------------------------------------------

	public function test_azure_endpoint_validation_ssrf_guard_and_url_normalization(): void {
		$this->assertSame( Translator::DEFAULT_AZURE_ENDPOINT, Translator::validate_azure_endpoint( '' ) );
		$this->assertSame( 'https://api.cognitive.microsofttranslator.com', Translator::validate_azure_endpoint( 'https://api.cognitive.microsofttranslator.com' ) );
		$this->assertSame( 'https://my-res.cognitiveservices.azure.com', Translator::validate_azure_endpoint( 'https://my-res.cognitiveservices.azure.com' ) );

		// SSRF & unsafe scheme rejections.
		foreach ( [
			'http://api.cognitive.microsofttranslator.com',
			'https://localhost/translate',
			'https://127.0.0.1/translate',
			'https://169.254.169.254/latest/meta-data',
			'https://10.0.0.5/translate',
			'https://192.168.1.10/translate',
			'https://translator.local/translate',
			'https://[::1]/translate',
			'https://user:pass@api.cognitive.microsofttranslator.com',
		] as $bad ) {
			$this->assertSame( '', Translator::validate_azure_endpoint( $bad ), "Expected unsafe endpoint to be rejected: {$bad}" );
		}

		$this->assertSame(
			'https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&from=en&to=zh-Hans&textType=html',
			Translator::build_azure_translate_url( 'https://api.cognitive.microsofttranslator.com', 'zh-Hans' )
		);
		$this->assertSame(
			'https://my-res.cognitiveservices.azure.com/translator/text/v3.0/translate?api-version=3.0&from=en&to=fr&textType=html',
			Translator::build_azure_translate_url( 'https://my-res.cognitiveservices.azure.com', 'fr' )
		);
		$this->assertSame(
			'https://my-res.cognitiveservices.azure.com/translator/text/v3.0/translate?api-version=3.0&from=en&to=ar&textType=html',
			Translator::build_azure_translate_url( 'https://my-res.cognitiveservices.azure.com/translator/text/v3.0/translate?foo=1', 'ar' )
		);
	}

	public function test_azure_locale_mapping_headers_and_text_type_html_parsing(): void {
		$this->assertSame( 'zh-Hans', Translator::azure_locale_code( 'zh' ) );
		$this->assertSame( 'fr', Translator::azure_locale_code( 'fr-AF' ) );
		$this->assertSame( 'ar', Translator::azure_locale_code( 'ar' ) );
		$this->assertSame( 'zh-CN', Translator::SUPPORTED_LOCALES['zh']['api_code'] );

		// 1. Global endpoint without region -> omits Ocp-Apim-Subscription-Region.
		$this->options[ Translator::OPTION_PROVIDER ] = 'azure';
		$this->configureAzure( 'AzureKeyNoRegion', Translator::DEFAULT_AZURE_ENDPOINT, '' );
		$requests = [];

		Functions\when( 'wp_remote_post' )->alias(
			static function ( string $url, array $args ) use ( &$requests ): array {
				$requests[] = [ 'url' => $url, 'args' => $args ];
				$items      = json_decode( (string) $args['body'], true );
				$resp       = [];
				foreach ( $items as $it ) {
					$resp[] = [ 'translations' => [ [ 'text' => '[ZH] ' . (string) $it['Text'] ] ] ];
				}
				return self::httpJsonResponse( 200, $resp );
			}
		);

		$outZh = Translator::translate_dynamic_batch( [ 'Pending Approval' ], 'zh' );
		$this->assertSame( '[ZH] Pending Approval', $outZh['Pending Approval'] );
		$this->assertStringContainsString( 'to=zh-Hans&textType=html', $requests[0]['url'] );
		$this->assertSame( 'AzureKeyNoRegion', $requests[0]['args']['headers']['Ocp-Apim-Subscription-Key'] );
		$this->assertArrayNotHasKey( 'Ocp-Apim-Subscription-Region', $requests[0]['args']['headers'] );

		// 2. Custom cognitiveservices endpoint with region -> includes Ocp-Apim-Subscription-Region.
		$this->configureAzure( 'AzureKeyEastUs', 'https://my-res.cognitiveservices.azure.com', 'eastus' );
		$outFrAf = Translator::translate_dynamic_batch( [ 'National Setup' ], 'fr-AF' );
		$this->assertSame( '[ZH] National Setup', $outFrAf['National Setup'] );
		$this->assertSame(
			'https://my-res.cognitiveservices.azure.com/translator/text/v3.0/translate?api-version=3.0&from=en&to=fr&textType=html',
			$requests[1]['url']
		);
		$this->assertSame( 'eastus', $requests[1]['args']['headers']['Ocp-Apim-Subscription-Region'] ?? '' );
	}

	public function test_azure_partial_sub_chunk_failure_over_40k_chars_preserves_succeeded_items_for_subset_failover(): void {
		$this->options[ Translator::OPTION_PROVIDER ] = 'azure';
		$this->configureAzure( 'AzureSubChunkKey' );
		$this->options[ Translator::OPTION_API_KEY ]      = Crypto::encrypt( 'GeminiSubsetKey' );
		$this->options[ Translator::OPTION_GEMINI_MODEL ] = Translator::DEFAULT_GEMINI_MODEL;

		// Each source string is <= 100 chars (safe) but repeats "EE " 22x -> ~1,100 protected HTML chars each.
		// Across 45 strings (~49,500 chars > 40,000), Azure splits into 2 sub-chunks.
		$inputs = [];
		for ( $i = 1; $i <= 45; $i++ ) {
			$inputs[] = sprintf( 'Item %02d %s summary', $i, trim( str_repeat( 'EE ', 22 ) ) );
		}

		$azureCalls     = 0;
		$geminiInputCnt = 0;

		Functions\when( 'wp_remote_post' )->alias(
			static function ( string $url, array $args ) use ( &$azureCalls, &$geminiInputCnt ): array {
				if ( str_contains( $url, 'microsofttranslator.com' ) ) {
					$azureCalls++;
					if ( 1 === $azureCalls ) {
						$items = json_decode( (string) $args['body'], true );
						$resp  = [];
						foreach ( $items as $it ) {
							$resp[] = [ 'translations' => [ [ 'text' => '[AZ] ' . (string) $it['Text'] ] ] ];
						}
						return self::httpJsonResponse( 200, $resp );
					}
					return self::httpJsonResponse( 503, [ 'error' => [ 'message' => 'Sub-chunk 2 overloaded' ] ] );
				}

				$body    = json_decode( (string) $args['body'], true );
				$userMsg = (string) ( $body['input'] ?? '' );
				if ( preg_match( '/(\{.*\})\s*$/s', $userMsg, $m ) ) {
					$map            = json_decode( $m[1], true );
					$geminiInputCnt = is_array( $map ) ? count( $map ) : 0;
				}
				return self::httpJsonResponse( 200, [ 'outputs' => [ [ 'text' => self::translateLlmPayload( (string) $args['body'], '[GEM] ' ) ] ] ] );
			}
		);

		$out = Translator::translate_dynamic_batch( $inputs, 'fr' );

		$this->assertSame( 2, $azureCalls );
		$this->assertGreaterThan( 0, $geminiInputCnt );
		$this->assertLessThan( 45, $geminiInputCnt, 'Only failed sub-chunk strings should be sent to Gemini failover.' );
		$this->assertStringStartsWith( '[AZ] ', $out[ $inputs[0] ] );
		$this->assertStringStartsWith( '[GEM] ', $out[ $inputs[44] ] );
		$this->assertCount( 45, $out );
	}

	// -------------------------------------------------------------------------
	// 4. Automatic Failover, Budget & test_connection()
	// -------------------------------------------------------------------------

	public static function primaryFailureModes(): array {
		return [
			'http 429' => [ self::httpJsonResponse( 429, [ 'error' => [ 'message' => 'Too many requests' ] ] ) ],
			'http 503' => [ self::httpJsonResponse( 503, [ 'error' => [ 'message' => 'Unavailable' ] ] ) ],
			'wp_error' => [ new \WP_Error( 'http_request_failed', 'Timed out' ) ],
			'http 401' => [ self::httpJsonResponse( 401, [ 'error' => [ 'message' => 'Unauthorized' ] ] ) ],
		];
	}

	#[DataProvider( 'primaryFailureModes' )]
	public function test_gemini_primary_fails_over_to_azure_and_records_last_status_and_single_budget_charge( $geminiFail ): void {
		$this->configureGemini( 'AIzaPrimaryFailKey' );
		$this->configureAzure( 'AzureBackupKey' );
		$this->options[ Translator::OPTION_DAILY_BUDGET ] = 100;

		Functions\when( 'wp_remote_post' )->alias(
			static function ( string $url ) use ( $geminiFail ) {
				if ( str_contains( $url, 'generativelanguage.googleapis.com' ) ) {
					return $geminiFail;
				}
				return self::httpJsonResponse(
					200,
					[
						[ 'translations' => [ [ 'text' => '[AZ] Approbation en attente' ] ] ],
						[ 'translations' => [ [ 'text' => '[AZ] Configuration nationale' ] ] ],
					]
				);
			}
		);

		$out = Translator::translate_dynamic_batch( [ 'Pending Approval', 'National Setup' ], 'fr' );

		$this->assertSame( '[AZ] Approbation en attente', $out['Pending Approval'] );
		$this->assertSame( '[AZ] Configuration nationale', $out['National Setup'] );

		$status = $this->transients[ Translator::TRANSIENT_LAST_STATUS ] ?? null;
		$this->assertIsArray( $status );
		$this->assertTrue( $status['failover'] );
		$this->assertSame( 'gemini', $status['primary'] );
		$this->assertSame( 'azure', $status['used_provider'] );
		$this->assertTrue( $status['ok'] );

		// Daily budget is charged ONCE (2 strings), never double-charged on failover.
		$this->assertSame( 2, Translator::translation_usage_today()['count'] );
	}

	public function test_azure_primary_fails_over_to_gemini(): void {
		$this->options[ Translator::OPTION_PROVIDER ] = 'azure';
		$this->configureAzure( 'AzureDownKey' );
		$this->options[ Translator::OPTION_API_KEY ]      = Crypto::encrypt( 'GeminiBackupKey' );
		$this->options[ Translator::OPTION_GEMINI_MODEL ] = Translator::DEFAULT_GEMINI_MODEL;

		Functions\when( 'wp_remote_post' )->alias(
			static function ( string $url, array $args ): array {
				if ( str_contains( $url, 'microsofttranslator.com' ) ) {
					return self::httpJsonResponse( 503, [ 'error' => [ 'message' => 'Azure outage' ] ] );
				}
				return self::httpJsonResponse( 200, [ 'outputs' => [ [ 'text' => self::translateLlmPayload( (string) $args['body'], '[GEM-BK] ' ) ] ] ] );
			}
		);

		$out = Translator::translate_dynamic_batch( [ 'Pending Approval' ], 'fr' );
		$this->assertSame( '[GEM-BK] Pending Approval', $out['Pending Approval'] );
		$this->assertTrue( $this->transients[ Translator::TRANSIENT_LAST_STATUS ]['failover'] );
		$this->assertSame( 'gemini', $this->transients[ Translator::TRANSIENT_LAST_STATUS ]['used_provider'] );
	}

	public function test_primary_unconfigured_while_secondary_configured_executes_secondary_cleanly(): void {
		// Primary = gemini (no API key), Secondary = auto -> azure (configured).
		$this->options[ Translator::OPTION_PROVIDER ]           = 'gemini';
		$this->options[ Translator::OPTION_SECONDARY_PROVIDER ] = 'auto';
		$this->configureAzure( 'AzureOnlyKey' );

		$this->assertSame( [ 'azure' ], Translator::get_provider_chain() );
		$this->assertTrue( Translator::is_server_translator_configured() );

		Functions\when( 'wp_remote_post' )->alias(
			static fn (): array => self::httpJsonResponse( 200, [ [ 'translations' => [ [ 'text' => 'En attente' ] ] ] ] )
		);

		$out = Translator::translate_dynamic_batch( [ 'Pending Approval' ], 'fr' );
		$this->assertSame( 'En attente', $out['Pending Approval'] );
		$this->assertSame( 'azure', $this->transients[ Translator::TRANSIENT_LAST_STATUS ]['used_provider'] );
	}

	public function test_corrupted_output_rejected_by_verify_triggers_subset_failover_without_cache_poisoning(): void {
		$this->configureGemini( 'AIzaKey1' );
		$this->configureAzure( 'AzureKey2' );

		$srcGood = 'Pending Approval';
		$srcBad  = 'Hope for Kids <strong>{count}</strong> workshop';

		$azurePayloadCounts = [];
		Functions\when( 'wp_remote_post' )->alias(
			static function ( string $url, array $args ) use ( &$azurePayloadCounts ): array {
				if ( str_contains( $url, 'generativelanguage.googleapis.com' ) ) {
					// Return valid translation for "0", but corrupt HTML + drop placeholder for "1".
					return self::httpJsonResponse(
						200,
						[
							'outputs' => [
								[
									'text' => (string) json_encode(
										[
											'0' => 'Approbation en attente',
											'1' => 'Espoir pour les enfants atelier', // stripped <strong>, {count}, and Hope for Kids!
										]
									),
								],
							],
						]
					);
				}
				$items                = json_decode( (string) $args['body'], true );
				$azurePayloadCounts[] = count( $items );
				$resp                 = [];
				foreach ( $items as $it ) {
					$resp[] = [ 'translations' => [ [ 'text' => str_replace( 'workshop', 'atelier', (string) $it['Text'] ) ] ] ];
				}
				return self::httpJsonResponse( 200, $resp );
			}
		);

		$out = Translator::translate_dynamic_batch( [ $srcGood, $srcBad ], 'fr' );
		$this->assertSame( 'Approbation en attente', $out[ $srcGood ] );
		$this->assertSame( 'Hope for Kids <strong>{count}</strong> atelier', $out[ $srcBad ] );
		$this->assertSame( [ 1 ], $azurePayloadCounts, 'Only the verification-rejected string should fail over to Azure.' );
	}

	public function test_both_providers_failing_falls_back_to_source_without_caching(): void {
		$this->configureGemini( 'AIzaDown' );
		$this->configureAzure( 'AzureDown' );

		Functions\when( 'wp_remote_post' )->alias(
			static fn (): array => self::httpJsonResponse( 503, [ 'error' => [ 'message' => 'Down' ] ] )
		);

		$out = Translator::translate_dynamic_batch( [ 'Pending Approval' ], 'fr' );
		$this->assertSame( 'Pending Approval', $out['Pending Approval'] );
		$this->assertFalse( $this->transients[ Translator::TRANSIENT_LAST_STATUS ]['ok'] );

		$cacheWrites = array_filter( $this->wpdb->writes(), static fn ( array $w ): bool => str_contains( $w['query'], 'eemts_translation_cache' ) );
		$this->assertSame( [], array_values( $cacheWrites ), 'Failed translations must never poison wp_eemts_translation_cache.' );
	}

	public function test_unconfigured_translator_never_calls_transients(): void {
		Functions\expect( 'get_transient' )->never();
		Functions\expect( 'set_transient' )->never();

		$this->assertFalse( Translator::is_server_translator_configured() );
		$out = Translator::translate_dynamic_batch( [ 'Dashboard', 'Untranslated Custom String' ], 'fr' );
		$this->assertSame( 'Tableau de bord', $out['Dashboard'] );
		$this->assertSame( 'Untranslated Custom String', $out['Untranslated Custom String'] );
	}

	public function test_test_connection_across_auto_gemini_azure_and_failover_modes(): void {
		$this->configureGemini( 'AIzaTestConnKey' );
		$this->configureAzure( 'AzureTestConnKey' );

		$geminiHits = 0;
		$azureHits  = 0;

		Functions\when( 'wp_remote_post' )->alias(
			static function ( string $url, array $args ) use ( &$geminiHits, &$azureHits ): array {
				if ( str_contains( $url, 'generativelanguage.googleapis.com' ) ) {
					$geminiHits++;
					return self::httpJsonResponse( 200, [ 'outputs' => [ [ 'text' => self::translateLlmPayload( (string) $args['body'], '' ) ] ] ] );
				}
				$azureHits++;
				$items = json_decode( (string) $args['body'], true );
				return self::httpJsonResponse(
					200,
					[
						[ 'translations' => [ [ 'text' => str_replace( 'workshop at', 'atelier à', (string) $items[0]['Text'] ) ] ] ],
					]
				);
			}
		);

		$rAuto = Translator::test_connection( 'fr', 'auto' );
		$this->assertTrue( $rAuto['ok'] );
		$this->assertSame( 'gemini', $rAuto['provider'] );
		$this->assertFalse( $rAuto['failover'] );
		$this->assertSame( 1, $geminiHits );
		$this->assertSame( 0, $azureHits );

		$rGem = Translator::test_connection( 'fr', 'gemini' );
		$this->assertTrue( $rGem['ok'] );
		$this->assertSame( 'gemini', $rGem['provider'] );
		$this->assertSame( 2, $geminiHits );

		$rAz = Translator::test_connection( 'fr', 'azure' );
		$this->assertTrue( $rAz['ok'] );
		$this->assertSame( 'azure', $rAz['provider'] );
		$this->assertStringContainsString( 'Hope for Kids <strong>{count}</strong> atelier à Evangelism Explosion International', $rAz['sample'] );
		$this->assertSame( 1, $azureHits );

		// Failover mode: must NOT call Gemini; directly exercises secondary (Azure).
		$rFailover = Translator::test_connection( 'fr', 'failover' );
		$this->assertTrue( $rFailover['ok'] );
		$this->assertSame( 'gemini', $rFailover['primary'] );
		$this->assertSame( 'azure', $rFailover['provider'] );
		$this->assertTrue( $rFailover['failover'] );
		$this->assertSame( 2, $geminiHits, 'Simulated failover mode must not issue a real primary HTTP call.' );
		$this->assertSame( 2, $azureHits );

		// Failover mode when no secondary is configured returns a clear error.
		$this->options[ Translator::OPTION_SECONDARY_PROVIDER ] = 'none';
		$rNoSec                                                 = Translator::test_connection( 'fr', 'failover' );
		$this->assertFalse( $rNoSec['ok'] );
		$this->assertStringContainsString( 'No configured secondary failover provider', $rNoSec['error'] );
	}

	// -------------------------------------------------------------------------
	// 5. 96-Term EEI Glossary, Acronyms, HTML & Placeholder Preservation
	// -------------------------------------------------------------------------

	public function test_official_glossary_has_exact_96_entries(): void {
		$entries = Translator::get_official_glossary_entries();
		$this->assertCount( 96, $entries );
		$terms = array_column( $entries, 'term' );
		$this->assertContains( 'Evangelism Explosion International', $terms );
		$this->assertContains( 'Hope for Kids', $terms );
		$this->assertContains( 'DR Congo-East', $terms );
		$this->assertContains( 'XEE', $terms );
	}

	public static function protectionModes(): array {
		return [
			'azure'  => [ 'azure' ],
			'gemini' => [ 'gemini' ],
		];
	}

	#[DataProvider( 'protectionModes' )]
	public function test_protect_restore_and_verify_preserves_html_placeholders_percentages_codes_urls_and_eei_terms( string $mode ): void {
		$src = '<strong>{count}</strong> leaders ({{name}}, %s, %1$s, :count) reached 50% done, 10% of youth, 100% effective for HFK-UGA-1 on https://sharelife.today &amp; lightthenations.world with Evangelism Explosion International, Dr. D. James Kennedy, Hope for Kids, Discover Club, DR Congo-East, XEE®, XEE, OJT, HFK, SYF, EE4G (1962 / 1972) at <a href="https://sharelife.today">link</a>.';

		$prot = Translator::protect_text_tokens( $src, $mode );

		// Percentages must NOT be falsely captured as printf placeholders.
		$this->assertContains( '{count}', $prot['placeholders'] );
		$this->assertContains( '{{name}}', $prot['placeholders'] );
		$this->assertContains( '%s', $prot['placeholders'] );
		$this->assertContains( '%1$s', $prot['placeholders'] );
		$this->assertContains( ':count', $prot['placeholders'] );
		$this->assertNotContains( '% d', $prot['placeholders'] );
		$this->assertNotContains( '% o', $prot['placeholders'] );
		$this->assertNotContains( '% e', $prot['placeholders'] );

		// XEE® must be protected separately from XEE, and HTML attribute href must remain untouched inside html_tags.
		$tokenValues = array_values( $prot['tokens'] );
		$this->assertContains( 'XEE®', $tokenValues );
		$this->assertContains( 'XEE', $tokenValues );
		$this->assertContains( 'HFK-UGA-1', $tokenValues );
		$this->assertContains( 'https://sharelife.today', $tokenValues );
		$this->assertContains( 'lightthenations.world', $tokenValues );
		$this->assertContains( 'Evangelism Explosion International', $tokenValues );
		$this->assertContains( 'Dr. D. James Kennedy', $tokenValues );
		$this->assertContains( 'Hope for Kids', $tokenValues );
		$this->assertContains( 'Discover Club', $tokenValues );
		$this->assertContains( 'DR Congo-East', $tokenValues );
		$this->assertContains( 'OJT', $tokenValues );
		$this->assertContains( 'HFK', $tokenValues );
		$this->assertContains( 'SYF', $tokenValues );
		$this->assertContains( 'EE4G', $tokenValues );
		$this->assertContains( '1962', $tokenValues );
		$this->assertContains( '1972', $tokenValues );
		$this->assertSame(
			[ '<strong>', '</strong>', '<a href="https://sharelife.today">', '</a>' ],
			$prot['html_tags']
		);

		$simulatedTranslated = str_replace( 'leaders', 'dirigeants', $prot['prepared'] );
		$restored            = Translator::restore_protected_text( $simulatedTranslated, $prot, $mode );

		$this->assertTrue( Translator::verify_restored_translation( $src, $restored, $prot ) );
		$this->assertStringContainsString( '50% done', $restored );
		$this->assertStringContainsString( '10% of youth', $restored );
		$this->assertStringContainsString( '100% effective', $restored );
		$this->assertStringContainsString( '<a href="https://sharelife.today">link</a>', $restored );
		$this->assertStringContainsString( 'XEE®, XEE', $restored );
	}

	public function test_collision_free_prefix_when_input_contains_eemtsx(): void {
		$src  = 'Marker EEMTSX and EEMTSX1Q already exist in Hope for Kids';
		$prot = Translator::protect_text_tokens( $src, 'gemini' );

		$this->assertNotSame( 'EEMTSX', $prot['prefix'] );
		$this->assertNotSame( 'EEMTSX1Q', $prot['prefix'] );
		$this->assertStringStartsWith( 'EEMTSX', $prot['prefix'] );
		$this->assertStringContainsString( $prot['prefix'] . '0X', $prot['prepared'] );

		$restored = Translator::restore_protected_text( $prot['prepared'], $prot, 'gemini' );
		$this->assertSame( $src, $restored );
		$this->assertTrue( Translator::verify_restored_translation( $src, $restored, $prot ) );
	}

	public function test_azure_entity_decode_order_does_not_double_decode_restored_token(): void {
		$src  = 'Visit https://sharelife.today/go?a=1&amp;b=2 & Hope for Kids';
		$prot = Translator::protect_text_tokens( $src, 'azure' );

		// Plain text '&' outside tokens was escaped to '&amp;' for Azure HTML mode, while the URL token keeps '&amp;'.
		$this->assertStringContainsString( ' &amp; <span class="notranslate" translate="no">', $prot['prepared'] );

		$azureReturned = str_replace( 'Visit', 'Visitez', $prot['prepared'] );
		$restored      = Translator::restore_protected_text( $azureReturned, $prot, 'azure' );

		// Prose '&amp;' is decoded to '&', while '&amp;' inside the restored URL token stays intact.
		$this->assertSame( 'Visitez https://sharelife.today/go?a=1&amp;b=2 & Hope for Kids', $restored );
		$this->assertTrue( Translator::verify_restored_translation( $src, $restored, $prot ) );
	}

	public function test_verify_restored_translation_rejects_missing_marker_tag_or_term(): void {
		$src  = 'Hope for Kids <strong>{count}</strong> workshop';
		$prot = Translator::protect_text_tokens( $src, 'gemini' );

		$this->assertFalse( Translator::verify_restored_translation( $src, 'EEMTSX0X <strong>{count}</strong> workshop', $prot ), 'Leftover token marker must fail verification.' );
		$this->assertFalse( Translator::verify_restored_translation( $src, 'Hope for Kids {count} workshop', $prot ), 'Dropped HTML tag must fail verification.' );
		$this->assertFalse( Translator::verify_restored_translation( $src, 'Hope for Kids <strong></strong> workshop', $prot ), 'Dropped placeholder must fail verification.' );
		$this->assertFalse( Translator::verify_restored_translation( $src, 'Kids Club <strong>{count}</strong> workshop', $prot ), 'Altered protected EEI term must fail verification.' );
	}

	// -------------------------------------------------------------------------
	// 6. AdminMenu & REST Contracts
	// -------------------------------------------------------------------------

	private function stubAdminRedirectAndSanitizers(): void {
		Functions\stubs(
			[
				'check_admin_referer'     => static fn (): int => 1,
				'current_user_can'        => static fn ( string $cap ): bool => 'manage_options' === $cap,
				'sanitize_textarea_field' => static fn ( $s ): string => trim( strip_tags( (string) $s ) ),
				'admin_url'               => static fn ( string $path = '' ): string => 'https://portal.example.org/wp-admin/' . ltrim( $path, '/' ),
				'add_query_arg'           => static function ( array $args, string $url ): string {
					return $url . ( str_contains( $url, '?' ) ? '&' : '?' ) . http_build_query( $args );
				},
			]
		);
		Functions\when( 'wp_safe_redirect' )->alias(
			static function ( string $url ): void {
				// phpcs:ignore WordPress.Security.EscapeOutput.ExceptionNotEscaped -- Test redirect sentinel.
				throw new \RuntimeException( 'redirect:' . $url );
			}
		);
	}

	public function test_admin_post_save_translation_persists_providers_encrypted_keys_and_rejects_unsafe_azure_endpoint(): void {
		$this->stubAdminRedirectAndSanitizers();

		// 1. Unsafe Azure endpoint redirects with err= without saving.
		$_POST = [
			'translate_provider'           => 'azure',
			'translate_secondary_provider' => 'gemini',
			'translate_failover_enabled'   => '1',
			'gemini_model'                 => 'gemini-2.5-flash',
			'azure_translator_endpoint'    => 'http://127.0.0.1/translator',
		];
		try {
			AdminMenu::post_save_translation();
			$this->fail( 'Expected redirect on invalid Azure endpoint.' );
		} catch ( \RuntimeException $e ) {
			$this->assertStringContainsString( 'err=', $e->getMessage() );
		}
		$this->assertArrayNotHasKey( Translator::OPTION_AZURE_ENDPOINT, $this->options );

		// 2. Valid submission encrypts secrets, normalizes deprecated Gemini model, and saves Azure settings.
		$_POST = [
			'translate_provider'           => 'azure',
			'translate_secondary_provider' => 'gemini',
			'translate_failover_enabled'   => '1',
			'translate_api_key'            => 'AIzaAdminSavedGemini999',
			'gemini_model'                 => 'models/gemini-2.5-flash',
			'azure_translator_key'         => 'AzureAdminSavedKey888',
			'azure_translator_region'      => 'westeurope',
			'azure_translator_endpoint'    => 'https://my-res.cognitiveservices.azure.com',
			'daily_budget'                 => '5000',
			'ollama_url'                   => '',
			'ollama_model'                 => 'qwen3:14b',
			'ee_glossary'                  => Translator::get_default_glossary(),
			'ee_system_prompt'             => Translator::get_default_system_prompt(),
		];
		try {
			AdminMenu::post_save_translation();
			$this->fail( 'Expected redirect on valid translation save.' );
		} catch ( \RuntimeException $e ) {
			$this->assertStringContainsString( 'updated=1', $e->getMessage() );
		}

		$this->assertSame( 'azure', $this->options[ Translator::OPTION_PROVIDER ] );
		$this->assertSame( 'gemini', $this->options[ Translator::OPTION_SECONDARY_PROVIDER ] );
		$this->assertSame( '1', $this->options[ Translator::OPTION_FAILOVER_ENABLED ] );
		$this->assertSame( 'gemini-3.5-flash-lite', $this->options[ Translator::OPTION_GEMINI_MODEL ] );
		$this->assertSame( 'westeurope', $this->options[ Translator::OPTION_AZURE_REGION ] );
		$this->assertSame( 'https://my-res.cognitiveservices.azure.com', $this->options[ Translator::OPTION_AZURE_ENDPOINT ] );
		$this->assertSame( 5000, $this->options[ Translator::OPTION_DAILY_BUDGET ] );

		$this->assertStringStartsWith( 'enc:v1:', (string) $this->options[ Translator::OPTION_API_KEY ] );
		$this->assertSame( 'AIzaAdminSavedGemini999', Crypto::decrypt( (string) $this->options[ Translator::OPTION_API_KEY ] ) );
		$this->assertStringStartsWith( 'enc:v1:', (string) $this->options[ Translator::OPTION_AZURE_KEY ] );
		$this->assertSame( 'AzureAdminSavedKey888', Crypto::decrypt( (string) $this->options[ Translator::OPTION_AZURE_KEY ] ) );
	}

	public function test_admin_post_test_translation_normalizes_locale_and_allowlists_test_mode(): void {
		$this->stubAdminRedirectAndSanitizers();
		$this->configureGemini( 'AIzaAdminTestKey777' );
		$this->configureAzure( 'AzureAdminTestKey777' );

		$seenUrls = [];
		Functions\when( 'wp_remote_post' )->alias(
			static function ( string $url, array $args ) use ( &$seenUrls ): array {
				$seenUrls[] = $url;
				$items      = json_decode( (string) $args['body'], true );
				return self::httpJsonResponse( 200, [ [ 'translations' => [ [ 'text' => (string) $items[0]['Text'] ] ] ] ] );
			}
		);

		// Invalid locale & disallowed mode fall back to 'en-US' and 'auto' (Azure primary).
		$_POST                                     = [
			'test_locale' => 'xx-INVALID',
			'test_mode'   => 'hacked_mode',
		];
		$this->options[ Translator::OPTION_PROVIDER ] = 'azure';
		try {
			AdminMenu::post_test_translation();
			$this->fail( 'Expected redirect.' );
		} catch ( \RuntimeException $e ) {
			$this->assertStringContainsString( 'trans_test=ok', $e->getMessage() );
			$this->assertStringContainsString( 'EN-US', $e->getMessage() );
		}
		$this->assertStringContainsString( 'microsofttranslator.com', $seenUrls[0] );

		// Primary=azure, so 'failover' mode exercises secondary=gemini directly.
		$_POST = [
			'test_locale' => 'fr-AF',
			'test_mode'   => 'failover',
		];
		Functions\when( 'wp_remote_post' )->alias(
			static function ( string $url, array $args ) use ( &$seenUrls ): array {
				$seenUrls[] = $url;
				return self::httpJsonResponse( 200, [ 'outputs' => [ [ 'text' => self::translateLlmPayload( (string) $args['body'], '' ) ] ] ] );
			}
		);
		try {
			AdminMenu::post_test_translation();
			$this->fail( 'Expected redirect.' );
		} catch ( \RuntimeException $e ) {
			$this->assertStringContainsString( 'trans_test=ok', $e->getMessage() );
			$this->assertStringContainsString( 'FR-AF', $e->getMessage() );
			$this->assertStringContainsString( 'failover', rawurldecode( $e->getMessage() ) );
		}
		$this->assertStringContainsString( 'generativelanguage.googleapis.com', $seenUrls[1] );
	}

	public function test_rest_translation_status_returns_public_diagnostics_without_exposing_secrets(): void {
		$this->configureGemini( 'AIzaSuperSecretDoNotLeak' );
		$this->configureAzure( 'AzureSuperSecretDoNotLeak', 'https://my-res.cognitiveservices.azure.com', 'eastus' );
		$this->options[ Translator::OPTION_SECONDARY_PROVIDER ] = 'azure';

		$resp = TelemetrySupportController::handle_translation_status( new \WP_REST_Request( 'GET', '/eemts/v1/admin/translation/status' ) );
		$this->assertSame( 200, $resp->get_status() );
		$data = $resp->get_data();
		$this->assertIsArray( $data );
		$this->assertTrue( $data['configured'] );
		$this->assertSame( 'gemini', $data['primary'] );
		$this->assertSame( 'azure', $data['secondary'] );
		$this->assertSame( [ 'gemini', 'azure' ], $data['providerChain'] );
		$this->assertSame( 96, $data['glossaryCount'] );
		$this->assertSame( 'gemini-3.5-flash-lite', $data['providers']['gemini']['model'] );
		$this->assertSame( 'eastus', $data['providers']['azure']['region'] );

		$json = (string) json_encode( $data );
		$this->assertStringNotContainsString( 'AIzaSuperSecretDoNotLeak', $json );
		$this->assertStringNotContainsString( 'AzureSuperSecretDoNotLeak', $json );
		$this->assertStringNotContainsString( 'enc:v1:', $json );

		// Confirm route is registered with require_portal_admin permission_callback.
		$routes = [];
		Functions\when( 'register_rest_route' )->alias(
			static function ( string $ns, string $route, array $args ) use ( &$routes ): void {
				$routes[ $ns . $route ] = $args;
			}
		);
		RestRoutes::register_routes();
		$key = RestRoutes::NAMESPACE . '/admin/translation/status';
		$this->assertArrayHasKey( $key, $routes );
		$this->assertSame( [ RestRoutes::class, 'require_portal_admin' ], $routes[ $key ]['permission_callback'] );
	}

	public function test_gemini_batch_preserves_distinct_items_with_identical_masked_templates(): void {
		$this->configureGemini( 'AIzaCollisionProbeKey' );
		$this->options[ Translator::OPTION_FAILOVER_ENABLED ] = '0';

		$first  = 'Welcome to EE';
		$second = 'Welcome to Coral Ridge Presbyterian Church';

		Functions\when( 'wp_remote_post' )->alias(
			static function ( string $url, array $args ): array {
				$body    = json_decode( (string) $args['body'], true );
				$userMsg = (string) ( $body['input'] ?? '' );
				preg_match( '/(\{.*\})\s*$/s', $userMsg, $m );
				$in = json_decode( (string) ( $m[1] ?? '{}' ), true );
				return self::httpJsonResponse(
					200,
					[
						'status'  => 'completed',
						'outputs' => [
							[
								'text' => (string) json_encode(
									[
										'0' => 'Bienvenue à ' . (string) ( $in['0'] ?? '' ),
										'1' => "Bienvenue à l'église " . (string) ( $in['1'] ?? '' ),
									]
								),
							],
						],
					]
				);
			}
		);

		$out = Translator::translate_dynamic_batch( [ $first, $second ], 'fr' );
		$this->assertSame( 'Bienvenue à Welcome to EE', $out[ $first ] );
		$this->assertSame( "Bienvenue à l'église Welcome to Coral Ridge Presbyterian Church", $out[ $second ] );
	}
}
