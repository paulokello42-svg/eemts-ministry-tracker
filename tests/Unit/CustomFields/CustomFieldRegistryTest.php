<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\CustomFields;

use Brain\Monkey\Functions;
use EEMTS\CustomFields\CustomFieldRegistry;
use EEMTS\Tests\TestCase;

final class CustomFieldRegistryTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		Functions\stubs(
			[
				'sanitize_textarea_field' => static fn ( $s ) => trim( strip_tags( (string) $s ) ),
				'esc_url_raw'             => static fn ( $u ) => filter_var( trim( (string) $u ), FILTER_VALIDATE_URL ) ? trim( (string) $u ) : '',
			]
		);
	}

	public function test_sanitize_field_key_generates_safe_snake_case(): void {
		$this->assertSame( 'sponsoring_network', CustomFieldRegistry::sanitize_field_key( 'Sponsoring Network!' ) );
		$this->assertSame( 'cf_2nd_cohort_year', CustomFieldRegistry::sanitize_field_key( '2nd Cohort Year' ) );
		$this->assertSame( '', CustomFieldRegistry::sanitize_field_key( '---' ) );
	}

	public function test_validate_and_sanitize_enforces_required_number_bounds_choices_and_urls(): void {
		$defs = [
			[
				'fieldKey'    => 'network_name',
				'entityType'  => 'workshop',
				'label'       => 'Sponsoring Network',
				'fieldType'   => 'text',
				'validation'  => [ 'required' => true ],
				'scopeFilter' => [],
				'isActive'    => true,
			],
			[
				'fieldKey'    => 'pastors_count',
				'entityType'  => 'workshop',
				'label'       => 'Senior Pastors',
				'fieldType'   => 'number',
				'validation'  => [ 'min' => 1, 'max' => 500 ],
				'scopeFilter' => [],
				'isActive'    => true,
			],
			[
				'fieldKey'    => 'venue_type',
				'entityType'  => 'workshop',
				'label'       => 'Venue Type',
				'fieldType'   => 'select',
				'options'     => [ 'Church', 'School', 'Conference Hall' ],
				'validation'  => [],
				'scopeFilter' => [],
				'isActive'    => true,
			],
			[
				'fieldKey'    => 'report_url',
				'entityType'  => 'workshop',
				'label'       => 'Report Link',
				'fieldType'   => 'url',
				'validation'  => [],
				'scopeFilter' => [],
				'isActive'    => true,
			],
		];

		$bad = CustomFieldRegistry::validate_and_sanitize_values(
			'workshop',
			[
				'network_name'  => '',
				'pastors_count' => 0,
				'venue_type'    => 'Stadium',
				'report_url'    => 'javascript:alert(1)',
			],
			[ 'programId' => 1, 'nation' => 'Kenya' ],
			$defs
		);

		$this->assertArrayHasKey( 'network_name', $bad['errors'] );
		$this->assertArrayHasKey( 'pastors_count', $bad['errors'] );
		$this->assertArrayHasKey( 'venue_type', $bad['errors'] );
		$this->assertArrayHasKey( 'report_url', $bad['errors'] );

		$good = CustomFieldRegistry::validate_and_sanitize_values(
			'workshop',
			[
				'network_name'  => 'East Africa Baptist Union',
				'pastors_count' => '24',
				'venue_type'    => 'Church',
				'report_url'    => 'https://example.org/report',
			],
			[ 'programId' => 1, 'nation' => 'Kenya' ],
			$defs
		);

		$this->assertSame( [], $good['errors'] );
		$this->assertSame( 'East Africa Baptist Union', $good['values']['network_name'] );
		$this->assertSame( 24, $good['values']['pastors_count'] );
		$this->assertSame( 'Church', $good['values']['venue_type'] );
		$this->assertSame( 'https://example.org/report', $good['values']['report_url'] );
	}

	public function test_scope_filter_skips_fields_not_matching_program_or_nation(): void {
		$defs = [
			[
				'fieldKey'    => 'hfk_school',
				'entityType'  => 'workshop',
				'label'       => 'Partner School',
				'fieldType'   => 'text',
				'validation'  => [ 'required' => true ],
				'scopeFilter' => [ 'programIds' => [ 2 ], 'nations' => [ 'Kenya' ] ],
				'isActive'    => true,
			],
		];

		$non_matching = CustomFieldRegistry::validate_and_sanitize_values(
			'workshop',
			[],
			[ 'programId' => 1, 'nation' => 'Uganda' ],
			$defs
		);
		$this->assertSame( [], $non_matching['errors'] );

		$matching = CustomFieldRegistry::validate_and_sanitize_values(
			'workshop',
			[],
			[ 'programId' => 2, 'nation' => 'Kenya' ],
			$defs
		);
		$this->assertArrayHasKey( 'hfk_school', $matching['errors'] );
	}
}
