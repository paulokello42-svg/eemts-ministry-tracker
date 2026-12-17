<?php
namespace EEMTS\Programs;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class ProgramRegistry {

	public const CATEGORIES = [
		'children' => [
			'key'              => 'children',
			'label'            => 'Children',
			'participant_term' => 'Children',
			'reached_label'    => 'Children Reached',
			'ongoing_label'    => 'Children Being Taught',
			'graduated_label'  => 'Children Graduated',
			'target_label'     => 'Target Children',
			'enrolled_label'   => 'Actual Children Enrolled',
		],
		'youth' => [
			'key'              => 'youth',
			'label'            => 'Teens & Youth',
			'participant_term' => 'Teens & Youth',
			'reached_label'    => 'Teens & Youth Reached',
			'ongoing_label'    => 'Teens & Youth Being Mentored',
			'graduated_label'  => 'Teens & Youth Graduated',
			'target_label'     => 'Target Teens & Youth',
			'enrolled_label'   => 'Actual Teens & Youth Enrolled',
		],
		'adult' => [
			'key'              => 'adult',
			'label'            => 'Adult',
			'participant_term' => 'Adults / Trainees',
			'reached_label'    => 'Adults Reached',
			'ongoing_label'    => 'Adults Being Equipped',
			'graduated_label'  => 'Adults Graduated',
			'target_label'     => 'Target Adults',
			'enrolled_label'   => 'Actual Adults Enrolled',
		],
	];

	/**
	 * Default 14 EE training programs mapped to categories, EEI Style Guide brand colors,
	 * custom material names, and books-per-trainee ratios.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public static function get_default_programs(): array {
		$default_story_rules = [
			'require_media' => true,
			'min_words'     => 60,
			'max_mb'        => 40,
			'checklist'     => [
				'WHO was impacted and what is their background/age group?',
				'WHAT was their situation before encountering this EE program?',
				'HOW did the training or ministry implementation change their perspective or faith?',
				'WHAT was their reaction or testimony (include a quote, emotion, or outcome)?',
			],
		];

		$programs = [
			// [prefix, name, category, desc, primary_mat, secondary_mat, p_ratio, s_ratio, brand_primary, brand_accent]
			[ 'HFK',  'Hope for Kids',               'children', 'A ministry partnership clarifying the Gospel for children and equipping them as witnesses for Jesus Christ.', "Teacher's Book (TB)",     'Activity Book (AB)',       1.0, 1.0, '#4379ae', '#de2528' ],
			[ 'DSC',  'Discover Club',               'children', 'Interactive children club evangelism and discipleship curriculum.',                                         'Leader Guide',            'Discover Workbook',        1.0, 1.0, '#0f4b82', '#faa21d' ],
			[ 'XEE',  'XEE®',                        'youth',    'Video-based EE training for teens and young adults focused on relational Gospel sharing.',                  'XEE® Mentor Guide',       'XEE® Participant Guide',   1.0, 1.0, '#e2211c', '#231f20' ],
			[ 'FTK',  'FaithTalks',                  'youth',    'Evangelism discipleship curriculum equipping teens and students to engage peers with the Gospel.',        'FaithTalks Leader Guide', 'FaithTalks Journal',       1.0, 1.0, '#1c779e', '#6abcae' ],
			[ 'EE4G', 'EE4G',                        'youth',    'Evangelism Explosion for Generations equipping teens and youth to grow in faith and share Christ.',       'EE4G Facilitator Manual', 'EE4G Trainee Book',        1.0, 1.0, '#7f1416', '#bf393e' ],
			[ 'CEE',  'Classic EE',                  'adult',    'Foundational semester-long Evangelism Explosion equipping course in the local church.',                   'Trainer Manual',          'Trainee Notebook',         1.0, 1.0, '#436a3d', '#d3b337' ],
			[ 'FLP',  'Flipchart',                   'adult',    'Visual flipchart-guided Gospel presentation training and outreach resource.',                             'Presentation Flipchart',  'Trainee Pocket Guide',     1.0, 1.0, '#003595', '#4f87a9' ],
			[ 'WVR',  'Weavers',                     'adult',    'EE training developed for oral learners using Bible story techniques to share the Gospel.',               'Weavers Leader Manual',   'Weavers Story Booklet',    1.0, 1.0, '#449285', '#e05f28' ],
			[ 'JEE',  'Just EE',                     'adult',    'Streamlined Evangelism Explosion equipping track for local churches.',                                    'Just EE Leader Guide',    'Just EE Participant Book', 1.0, 1.0, '#003595', '#d3b337' ],
			[ 'EVE',  'Everyday Evangelism',         'adult',    'Five-part lifestyle evangelism training series beginning with the Share Your Faith workshop.',            'Facilitator Guide',       'Participant Workbook',     1.0, 1.0, '#215d6c', '#f15d32' ],
			[ 'WAWL', 'Witnessing As A Way Of Life', 'adult',    'Cultivating ongoing Gospel witness as a daily way of life in the local church.',                          'Leader Manual',           'Participant Guide',        1.0, 1.0, '#003595', '#81a7a1' ],
			[ 'PEE',  'Prison EE',                   'adult',    'EE training ministry offering spiritual guidance and Gospel discipleship inside prisons.',                 'Chaplain / Leader Guide', 'Inmate Study Workbook',    1.0, 1.0, '#003595', '#636466' ],
			[ 'SYF',  'Share Your Faith',            'adult',    'One-day workshop introducing believers and churches to sharing the Gospel clearly.',                      'Share Your Faith Booklet', '',                         1.0, 0.0, '#526b66', '#d3b337' ],
			[ 'CAS',  'Come and See',                'adult',    'Introductory experiential Gospel equipping track for local church mobilization.',                         'Host Guide',              'Guest Journey Booklet',    1.0, 1.0, '#4f87a9', '#d3b337' ],
		];

		return array_map( static function ( array $row ) use ( $default_story_rules ): array {
			$is_single_book = ( trim( (string) $row[5] ) === '' || (float) $row[7] <= 0.0 );
			$data_rules = [
				'track_churches'          => true,
				'track_materials'         => true,
				'track_semesters'         => true,
				'single_book_only'        => $is_single_book,
				'primary_material_name'   => $row[4],
				'secondary_material_name' => $is_single_book ? '' : $row[5],
				'primary_per_trainee'     => (float) $row[6],
				'secondary_per_trainee'   => $is_single_book ? 0.0 : (float) $row[7],
				'brand_primary'           => $row[8],
				'brand_accent'            => $row[9],
				'custom_fields'           => [],
			];

			return [
				'code_prefix'             => $row[0],
				'name'                    => $row[1],
				'category'                => $row[2],
				'logo_url'                => '',
				'description'             => $row[3],
				'data_collection_config'  => wp_json_encode( $data_rules ),
				'story_collection_config' => wp_json_encode( $default_story_rules ),
				'is_active'               => 1,
			];
		}, $programs );
	}

	/**
	 * Ordered multi-level curriculum progression tracks across all 14 EE programs.
	 * Format: [program_prefix, level_order, level_code, level_name, next_program_prefix, description]
	 *
	 * @return array<int, array<int, mixed>>
	 */
	public static function get_default_program_levels(): array {
		return [
			[ 'HFK',  1, 'HFK-S1',   'Hope for Kids — Semester 1 (Gospel & Witnessing)',   'HFK',  'Foundational 10-week children evangelism equipping semester.' ],
			[ 'HFK',  2, 'HFK-S2',   'Hope for Kids — Semester 2 (Discipleship & Outreach)', 'DSC',  'Second semester deepening discipleship and peer outreach.' ],
			[ 'DSC',  1, 'DSC-L2',   'Discover Club — Level 2 (Ongoing Club Rhythms)',       'DSC',  'Sustained weekly Bible club multiplication for HFK graduates.' ],
			[ 'XEE',  1, 'XEE-S1',   'XEE® — Semester 1 (Relational Foundations)',           'XEE',  'First semester relational Gospel sharing for teens and young adults.' ],
			[ 'XEE',  2, 'XEE-S2',   'XEE® — Semester 2 (Mentor & Multiplier)',              'XEE',  'Second semester mentoring new youth witnesses in OJT.' ],
			[ 'XEE',  3, 'XEE-S3',   'XEE® — Semester 3 (Campus / Youth Movement Leader)',   'XEE',  'Advanced youth leadership and movement multiplication.' ],
			[ 'FTK',  1, 'FTK-L1',   'FaithTalks — Core Conversations Track',                'XEE',  'Peer-to-peer Gospel conversation equipping for students.' ],
			[ 'EE4G', 1, 'EE4G-L1',  'EE4G — Generational Youth Equipping',                  'XEE',  'Foundational youth discipleship and witness track.' ],
			[ 'SYF',  1, 'SYF-C1',   'Share Your Faith — 1-Day Clinic',                      'EVE',  'Introductory 1-day clinic launching believers into Everyday Evangelism.' ],
			[ 'CAS',  1, 'CAS-L1',   'Come and See — Experiential Mobilization',             'JEE',  'Introductory church mobilization track leading into Just EE.' ],
			[ 'EVE',  1, 'EVE-L1',   'Everyday Evangelism — 5-Part Lifestyle Series',        'CEE',  'Five-part lifestyle witnessing series.' ],
			[ 'WAWL', 1, 'WAWL-L1',  'Witnessing As A Way Of Life — Core Track',             'CEE',  'Cultivating daily conversational Gospel witness.' ],
			[ 'JEE',  1, 'JEE-S1',   'Just EE — Streamlined Local Church Track',             'CEE',  'Streamlined 8-week local church equipping semester.' ],
			[ 'CEE',  1, 'CEE-S1',   'Classic EE — Semester 1 (Trainee)',                    'CEE',  'Foundational 13-week local church OJT semester.' ],
			[ 'CEE',  2, 'CEE-S2',   'Classic EE — Semester 2 (Associate Trainer)',          'CEE',  'Second semester co-leading OJT teams.' ],
			[ 'CEE',  3, 'CEE-S3',   'Classic EE — Semester 3 (Certified Trainer)',          'CEE',  'Third semester leading OJT teams and training trainers.' ],
			[ 'CEE',  4, 'CEE-S4',   'Classic EE — Semester 4 (Clinic Teacher / Mentor)',    'CEE',  'Advanced local church equipping leadership.' ],
			[ 'FLP',  1, 'FLP-L1',   'Flipchart — Visual Gospel Presentation',               'CEE',  'Visual flipchart evangelism equipping.' ],
			[ 'WVR',  1, 'WVR-L1',   'Weavers — Oral Bible Storying Track',                  'WVR',  'Oral learner Bible storying and multiplication track.' ],
			[ 'PEE',  1, 'PEE-L1',   'Prison EE — Correctional Facility Discipleship',       'PEE',  'In-prison Gospel equipping and mentoring.' ],
		];
	}

	public static function get_category_labels( string $category ): array {
		return self::CATEGORIES[ $category ] ?? self::CATEGORIES['adult'];
	}
}
