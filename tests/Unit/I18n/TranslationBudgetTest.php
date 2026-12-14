<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\I18n;

use Brain\Monkey\Functions;
use EEMTS\I18n\Translator;
use EEMTS\Tests\TestCase;

/**
 * 6.9.6 (audit P2-2): a daily cap on strings sent to the paid translation provider.
 */
final class TranslationBudgetTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubTransients();
		$this->stubOptions();
		Functions\when( 'current_time' )->justReturn( '2026-12-14 10:00:00' );
	}

	private function errorLogs(): array {
		return array_values(
			array_filter(
				$this->wpdb->calls,
				static fn ( array $c ): bool => 'insert' === $c['method'] && 'wp_eemts_system_logs' === $c['query'] && 'ERROR' === $c['args'][0]['level']
			)
		);
	}

	public function test_usage_is_counted_per_utc_day(): void {
		$this->options[ Translator::OPTION_USAGE ] = [ 'date' => '2000-01-01', 'count' => 999 ];
		$this->assertSame( 0, Translator::translation_usage_today()['count'] );
		$this->assertSame( 40, Translator::consume_translation_budget( 40 ) );
		$this->assertSame( [ 'date' => gmdate( 'Y-m-d' ), 'count' => 40 ], $this->options[ Translator::OPTION_USAGE ] );
		$this->assertSame( Translator::DEFAULT_DAILY_BUDGET, Translator::translation_usage_today()['budget'] );
	}

	public function test_the_last_strings_of_the_budget_are_allowed_then_nothing_more(): void {
		$this->options[ Translator::OPTION_DAILY_BUDGET ] = 100;
		$this->options[ Translator::OPTION_USAGE ]        = [ 'date' => gmdate( 'Y-m-d' ), 'count' => 90 ];

		$this->assertSame( 10, Translator::consume_translation_budget( 25 ) );
		$this->assertSame( 100, $this->options[ Translator::OPTION_USAGE ]['count'] );
		$this->assertSame( 0, Translator::consume_translation_budget( 5 ) );
		$this->assertSame( 100, $this->options[ Translator::OPTION_USAGE ]['count'] );
	}

	public function test_admins_are_alerted_once_a_day(): void {
		$this->options[ Translator::OPTION_DAILY_BUDGET ] = 10;
		$this->options[ Translator::OPTION_USAGE ]        = [ 'date' => gmdate( 'Y-m-d' ), 'count' => 10 ];

		Translator::consume_translation_budget( 3 );
		Translator::consume_translation_budget( 3 );
		Translator::consume_translation_budget( 3 );

		$logs = $this->errorLogs();
		$this->assertCount( 1, $logs );
		$this->assertSame( 'translation', $logs[0]['args'][0]['category'] );
		$this->assertStringContainsString( 'budget', $logs[0]['args'][0]['message'] );
	}

	public function test_zero_means_unlimited(): void {
		$this->options[ Translator::OPTION_DAILY_BUDGET ] = 0;
		$this->options[ Translator::OPTION_USAGE ]        = [ 'date' => gmdate( 'Y-m-d' ), 'count' => 5000000 ];
		$this->assertSame( 300, Translator::consume_translation_budget( 300 ) );
		$this->assertSame( [], $this->errorLogs() );
	}

	public function test_a_bad_option_value_falls_back_to_the_default(): void {
		$this->options[ Translator::OPTION_DAILY_BUDGET ] = 'lots';
		$this->assertSame( Translator::DEFAULT_DAILY_BUDGET, Translator::daily_translation_budget() );
		$this->options[ Translator::OPTION_DAILY_BUDGET ] = -5;
		$this->assertSame( 0, Translator::daily_translation_budget() );
	}
}
