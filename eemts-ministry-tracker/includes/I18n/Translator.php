<?php
namespace EEMTS\I18n;

use EEMTS\Logging\SystemLogger;
use EEMTS\Security\Crypto;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Translator {

	public const OPTION_PROVIDER           = 'eemts_translate_provider';           // gemini | azure | google_v2 | ollama
	public const OPTION_SECONDARY_PROVIDER = 'eemts_translate_secondary_provider'; // auto | azure | gemini | google_v2 | ollama | none
	public const OPTION_FAILOVER_ENABLED   = 'eemts_translate_failover_enabled';   // '1' | '0'
	public const OPTION_API_KEY            = 'eemts_translate_api_key';            // Gemini, Google v2, or Ollama Bearer key
	public const OPTION_GEMINI_MODEL       = 'eemts_translate_gemini_model';       // e.g. gemini-3.5-flash-lite
	public const OPTION_AZURE_KEY          = 'eemts_translate_azure_key';          // Azure AI Translator subscription key
	public const OPTION_AZURE_REGION       = 'eemts_translate_azure_region';       // e.g. eastus, westeurope, or '' for global
	public const OPTION_AZURE_ENDPOINT     = 'eemts_translate_azure_endpoint';     // HTTPS Cognitive Services / Translator endpoint
	public const OPTION_OLLAMA_URL         = 'eemts_translate_ollama_url';         // e.g. http://localhost:11434/v1/chat/completions
	public const OPTION_OLLAMA_MODEL       = 'eemts_translate_ollama_model';       // e.g. qwen3:14b
	public const OPTION_GLOSSARY           = 'eemts_translate_ee_glossary';
	public const OPTION_SYSTEM_PROMPT      = 'eemts_translate_system_prompt';
	public const TRANSIENT_LAST_STATUS     = 'eemts_translate_last_status';

	public const DEFAULT_GEMINI_MODEL   = 'gemini-3.5-flash-lite';
	public const DEFAULT_AZURE_ENDPOINT = 'https://api.cognitive.microsofttranslator.com';

	/** @var list<string> */
	public const DEPRECATED_GEMINI_MODELS = [
		'gemini-1.5-flash',
		'gemini-1.5-pro',
		'gemini-2.0-flash',
		'gemini-2.0-flash-lite',
		'gemini-2.5-flash',
		'gemini-2.5-flash-lite',
		'gemini-2.5-pro',
	];

	public const SUPPORTED_LOCALES = [
		'en-GB' => [ 'label' => 'English (UK)',   'flag' => 'EN-GB', 'dir' => 'ltr', 'api_code' => 'en',    'azure_code' => 'en',      'llm_name' => 'British English (en-GB)' ],
		'en-US' => [ 'label' => 'English (US)',   'flag' => 'EN-US', 'dir' => 'ltr', 'api_code' => 'en',    'azure_code' => 'en',      'llm_name' => 'American English (en-US)' ],
		'fr-AF' => [ 'label' => 'African French', 'flag' => 'FR-AF', 'dir' => 'ltr', 'api_code' => 'fr',    'azure_code' => 'fr',      'llm_name' => 'African French (natural Francophone Africa ministry phrasing)' ],
		'sw'    => [ 'label' => 'Swahili',        'flag' => 'SW',    'dir' => 'ltr', 'api_code' => 'sw',    'azure_code' => 'sw',      'llm_name' => 'East African Kiswahili' ],
		'fr'    => [ 'label' => 'French',         'flag' => 'FR',    'dir' => 'ltr', 'api_code' => 'fr',    'azure_code' => 'fr',      'llm_name' => 'Standard French (fr-FR)' ],
		'es'    => [ 'label' => 'Spanish',        'flag' => 'ES',    'dir' => 'ltr', 'api_code' => 'es',    'azure_code' => 'es',      'llm_name' => 'Spanish (Latin America & International)' ],
		'pt'    => [ 'label' => 'Portuguese',     'flag' => 'PT',    'dir' => 'ltr', 'api_code' => 'pt',    'azure_code' => 'pt',      'llm_name' => 'Portuguese' ],
		'zh'    => [ 'label' => 'Mandarin',       'flag' => 'ZH',    'dir' => 'ltr', 'api_code' => 'zh-CN', 'azure_code' => 'zh-Hans', 'llm_name' => 'Simplified Mandarin Chinese' ],
		'ar'    => [ 'label' => 'Arabic',         'flag' => 'AR',    'dir' => 'rtl', 'api_code' => 'ar',    'azure_code' => 'ar',      'llm_name' => 'Modern Standard Arabic' ],
	];

	/**
	 * Canonical list of Core EE & Regional Ministry Languages + World Languages
	 * available across every language selector in EEMTS.
	 *
	 * @return array<string, array<int, string>>
	 */
	public static function get_all_ministry_languages(): array {
		return [
			'Core EE & Regional Ministry Languages' => [
				'English (US)',
				'English (UK)',
				'French',
				'African French',
				'Portuguese',
				'Spanish',
				'Arabic',
				'Mandarin',
				'Swahili',
				'Kiswahili-Congo',
				'Amharic',
				'Oromo',
				'Tigrinya',
				'Somali',
				'Kirundi',
				'Kinyarwanda',
				'Luganda',
				'Chichewa',
				'Afrikaans',
				'Zulu',
				'Xhosa',
				'Sesotho',
				'Setswana',
				'Shona',
				'Ndebele',
				'Chitonga',
				'Bemba',
				'Nyanja',
				'Malagasy',
				'Hausa',
				'Yoruba',
				'Igbo',
				'Twi',
				'Ewe',
				'Ga',
				'Moore',
				'Bambara',
				'Wolof',
				'Lingala',
				'Sango',
			],
			'World Languages (A–Z)' => [
				'Albanian',
				'Armenian',
				'Assamese',
				'Azerbaijani',
				'Bengali',
				'Bosnian',
				'Bulgarian',
				'Burmese',
				'Catalan',
				'Cebuano',
				'Croatian',
				'Czech',
				'Danish',
				'Dutch',
				'Estonian',
				'Fijian',
				'Finnish',
				'Georgian',
				'German',
				'Greek',
				'Gujarati',
				'Haitian Creole',
				'Hebrew',
				'Hindi',
				'Hungarian',
				'Indonesian',
				'Italian',
				'Japanese',
				'Kannada',
				'Kazakh',
				'Khmer',
				'Korean',
				'Kyrgyz',
				'Lao',
				'Latvian',
				'Lithuanian',
				'Macedonian',
				'Malay',
				'Malayalam',
				'Marathi',
				'Mongolian',
				'Nepali',
				'Norwegian',
				'Oriya',
				'Persian (Farsi)',
				'Polish',
				'Punjabi',
				'Romanian',
				'Russian',
				'Serbian',
				'Sinhala',
				'Slovak',
				'Slovenian',
				'Swedish',
				'Tagalog',
				'Tamil',
				'Telugu',
				'Thai',
				'Tok Pisin',
				'Turkish',
				'Ukrainian',
				'Urdu',
				'Uzbek',
				'Vietnamese',
			],
		];
	}

	public static function get_official_glossary_entries(): array {
		return [
			[ 'category' => 'Core organization names', 'term' => 'Evangelism Explosion International', 'short' => 'EEI', 'guidance' => 'Full organizational name. Use the approved local organizational name. Do not translate “Explosion” as literal violence; it is part of the established ministry name.' ],
			[ 'category' => 'Core organization names', 'term' => 'Evangelism Explosion', 'short' => 'EE', 'guidance' => 'Shorter ministry name; also used for EE training in context. Preserve the distinction between the organization and a specific training program. EEI and EE are both used; follow the source and local convention.' ],
			[ 'category' => 'Core organization names', 'term' => 'National EE ministry', 'short' => '—', 'guidance' => 'EE’s ministry within a particular nation.' ],
			[ 'category' => 'Core organization names', 'term' => 'EE national ministry', 'short' => '—', 'guidance' => 'Alternate word order for National EE ministry. Refers to EE’s organized ministry work within a particular nation; use the same approved translation as National EE ministry.' ],
			[ 'category' => 'Core organization names', 'term' => 'EE Nation', 'short' => '—', 'guidance' => 'Short organizational expression for an EE national ministry or the nation represented by that ministry. It does not mean the government, every resident, or the sovereign state acting officially. Confirm from context whether a document means the ministry, its leadership, or its national delegation.' ],
			[ 'category' => 'Ministry history and founder references', 'term' => 'Dr. D. James Kennedy', 'short' => '—', 'guidance' => 'Founder of Evangelism Explosion. On first formal reference, write “Dr. D. James Kennedy.” On later references, “Dr. Kennedy” is acceptable. Keep the middle initial and punctuation; do not translate or reorder his personal name. [9]' ],
			[ 'category' => 'Ministry history and founder references', 'term' => 'Founder of Evangelism Explosion', 'short' => '—', 'guidance' => 'Title identifying Dr. D. James Kennedy’s relationship to the ministry. Do not use co-founder unless an approved historical source requires it. [9]' ],
			[ 'category' => 'Ministry history and founder references', 'term' => '1962', 'short' => '—', 'guidance' => 'Year Evangelism Explosion began at Coral Ridge Presbyterian Church in Fort Lauderdale, Florida. Use “founded” or “began” for this date. [10][11]' ],
			[ 'category' => 'Ministry history and founder references', 'term' => 'Coral Ridge Presbyterian Church', 'short' => 'CRPC', 'guidance' => 'Church in Fort Lauderdale, Florida, where Evangelism Explosion began. Preserve the church’s proper name and distinguish it from EE International. [11]' ],
			[ 'category' => 'Ministry history and founder references', 'term' => '1972', 'short' => '—', 'guidance' => 'Year Evangelism Explosion was incorporated with its own staff and Board of Directors. Do not substitute 1972 for the 1962 founding year. [11]' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'President and Chief Executive Officer', 'short' => 'CEO', 'guidance' => 'Organizational leadership title. Preserve both President and Chief Executive Officer when both appear in the source.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Senior Vice President', 'short' => 'SVP', 'guidance' => 'Leadership title. Preserve “Senior” and any named area of responsibility.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Vice President', 'short' => 'VP', 'guidance' => 'Leadership title. Retain the portfolio or region when stated; do not substitute National Director.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Continental Vice President', 'short' => 'CVP', 'guidance' => 'Leadership title associated with a continent or continental region. Confirm the exact formal title for the document.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Assistant Vice President', 'short' => 'AVP', 'guidance' => 'Leadership title. Preserve “Assistant”; do not change it to “Associate” or “Deputy” without confirmation.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Chief Program Officer', 'short' => 'CPO', 'guidance' => 'Leadership title for the program function. Preserve the official title rather than replacing it with a generic director title.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Chief Financial Officer', 'short' => 'CFO', 'guidance' => 'Leadership title for the finance function. Use the approved title; preserve its distinction from other finance roles.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Chief Communications Officer', 'short' => 'CCO', 'guidance' => 'Leadership title for the communications function. Preserve “Communications”; do not substitute marketing or information technology.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Chief Information Officer', 'short' => 'CIO', 'guidance' => 'Leadership title for the information and technology function. Preserve its distinction from Chief Communications Officer.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Chief Development Officer', 'short' => 'CDO', 'guidance' => 'Leadership title for the development and fundraising function. In this context, “development” does not mean software or curriculum development.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'National Director', 'short' => 'ND', 'guidance' => 'Person leading EE’s ministry in a nation. “National” describes ministry scope, not a government position.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Implementation Field Worker', 'short' => 'IFW', 'guidance' => 'Role supporting the implementation of EE ministry or training in the field. This is a functional description; confirm exact responsibilities locally. “Field” means practical ministry work, not agriculture.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Board of Directors', 'short' => '—', 'guidance' => 'Governing board. Use the established organizational term in the target language.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Board Chair', 'short' => '—', 'guidance' => 'Person chairing a board. Distinguish this role from the National Director and the organization’s President.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Hope for Kids director or coordinator', 'short' => '—', 'guidance' => 'Role serving Hope for Kids. Preserve the specific title and national or regional scope given in the source.' ],
			[ 'category' => 'Leadership and ministry roles', 'term' => 'Field worker', 'short' => '—', 'guidance' => 'Person serving in practical ministry work. Do not automatically assign the formal IFW title unless the source does so.' ],
			[ 'category' => 'Training and implementation', 'term' => 'On-the-job training', 'short' => 'OJT', 'guidance' => 'Supervised, practical training through real Gospel conversations. In EE materials, this means learning to share the Gospel through observation and participation, not ordinary workplace training.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Clinic or leadership clinic', 'short' => '—', 'guidance' => 'Structured ministry training event, often equipping leaders to train others. Never translate as a medical clinic. Preserve the stated duration and purpose.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Workshop', 'short' => '—', 'guidance' => 'Practical training session or event. Do not automatically equate it with a leadership clinic or imply certification.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Implementation', 'short' => '—', 'guidance' => 'Putting EE training into regular practice in a church or ministry. More than translating materials or holding a single event.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Trainer', 'short' => '—', 'guidance' => 'Person who trains others. Preserve distinctions between a trainer, teacher trainer, facilitator, and trainee.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Teacher Trainer', 'short' => '—', 'guidance' => 'Specific training or certification designation where used. Confirm the program’s approved title and requirements; do not imply that every trainer holds this designation.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Trainee', 'short' => '—', 'guidance' => 'Person receiving training. Use a term appropriate for adults or children in context, without implying employment.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Facilitator', 'short' => '—', 'guidance' => 'Person guiding learning or group participation. Do not replace with “certified trainer” unless the source establishes that qualification.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Training team', 'short' => '—', 'guidance' => 'Group learning and practicing together. Do not add a fixed team size unless specified.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Gospel presentation or Gospel outline', 'short' => '—', 'guidance' => 'A presentation communicates the Gospel; an outline organizes its key points. Preserve the source curriculum’s sequence, wording, and transitions.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Diagnostic questions', 'short' => '—', 'guidance' => 'Questions used to understand a person’s spiritual understanding and introduce a Gospel conversation. Not medical questions or an examination; use approved curriculum wording.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Personal testimony', 'short' => '—', 'guidance' => 'A person’s account of God’s work in their life, often including coming to faith in Christ. Avoid language suggesting courtroom testimony unless context requires it.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Means of Spiritual Growth', 'short' => '—', 'guidance' => 'EE term for practices that help a Christian grow: Bible, prayer, worship, fellowship, and witnessing. Preserve the approved curriculum wording and order where these are taught as a defined list.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Assurance Question', 'short' => '—', 'guidance' => 'A question used to explore whether a person knows for certain that they have eternal life. When the question is quoted from an EE curriculum, use its approved wording rather than paraphrasing it. Distinguish it from the diagnostic question about why God should allow someone into heaven.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Eternal Life', 'short' => '—', 'guidance' => 'The free gift of God: a personal relationship with God that begins when a person receives Jesus Christ and continues forever with Him. It is received through saving faith in Jesus Christ alone and is not earned or deserved. Avoid reducing the term to endless existence.' ],
			[ 'category' => 'Training and implementation', 'term' => 'Prospect', 'short' => '—', 'guidance' => 'A person with whom an EE trainee or witnessing team intends to build a relationship and share the Gospel. This is ministry language, not a commercial sales lead. Use a respectful, person-centered translation.' ],
			[ 'category' => 'Training and implementation', 'term' => '7-day callback', 'short' => '—', 'guidance' => 'A planned follow-up with a person approximately seven days after a Gospel visit or response. It supports assurance, questions, spiritual growth, discipleship, and connection with a local church. “Callback” may involve a visit or another locally appropriate form of contact; it is not limited to a telephone call.' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'Classic EE', 'short' => '—', 'guidance' => 'EE evangelism training program. Preserve the program name; do not render “Classic” as obsolete or outdated.' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'EE Refresh', 'short' => '—', 'guidance' => 'Name used for work updating Classic EE materials. Confirm whether a document refers to the development initiative or the approved curriculum title.' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'Everyday Evangelism', 'short' => '—', 'guidance' => 'Named evangelism training program. Distinguish the title from a general statement about daily evangelism.' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'Everyday Evangelism Leadership Clinic', 'short' => '—', 'guidance' => 'Leadership training event for Everyday Evangelism. Preserve any certification designation stated in the source.' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'XEE', 'short' => 'XEE', 'guidance' => 'Named EE training program. Preserve the lettering; do not invent an expanded form.' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'Hope for Kids', 'short' => 'HFK', 'guidance' => 'Children’s evangelism and discipleship curriculum, identified as Level 1 in the Hope for Kids and Discover Club pathway.' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'Discover Club', 'short' => 'DC', 'guidance' => 'Level 2 follow-up curriculum helping children grow in faith after Hope for Kids. “Club” is part of the program name.' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'Faith Talks', 'short' => 'FT', 'guidance' => 'Student evangelism curriculum. Treat as a program title when referring to the curriculum.' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'Youth EE', 'short' => '—', 'guidance' => 'Name used for EE training for young people. Preserve its distinction from other student curricula.' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'Ethnic EE', 'short' => '—', 'guidance' => 'Named EE program referenced in ministry stories. Use the approved local name; do not infer its exact audience from the English adjective alone.' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'Equip America', 'short' => 'EA', 'guidance' => 'Named evangelism training initiative or event. Preserve the geographic name and use “Online” when included in the source.' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'Share Life Today', 'short' => 'SLT', 'guidance' => 'Named radio and communications ministry. Preserve the title’s identity and leave sharelife.today unchanged when it appears as a URL.' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'Share Your Faith Workshop', 'short' => 'SYF', 'guidance' => 'EE workshop that teaches five key Gospel points using the five fingers of the hand as a memory aid. Preserve the approved program name and distinguish the workshop from the broader act of sharing one’s faith. [12]' ],
			[ 'category' => 'Curricula programs and communications', 'term' => 'Come and See', 'short' => '—', 'guidance' => 'EE evangelism program for Muslim nations and communities, helping believers share the Gospel in those contexts. Also presented as EE Come and See. Preserve the proper name and the Muslim-ministry context; do not translate it as a general invitation or an unrelated event title. Definition supplied by EE Communications; the program is also listed by EE Kenya. [13]' ],
			[ 'category' => 'Additional international ministries and training', 'term' => 'EE for Generations', 'short' => 'EE4G', 'guidance' => 'Evangelism and discipleship training for teens and youth, equipping them to share Christ. Keep EE4G intact and use the approved local program name. [1]' ],
			[ 'category' => 'Additional international ministries and training', 'term' => 'EE Changemakers', 'short' => '—', 'guidance' => 'EEI ministry equipping a global network of young leaders to share the Gospel and train others. Included here in the university-ministry context supplied by EE Communications; the public description also covers young leaders more broadly. [2]' ],
			[ 'category' => 'Additional international ministries and training', 'term' => 'Changemakers', 'short' => '—', 'guidance' => 'Alternate short name for EE Changemakers in this glossary. Use the same approved translation as EE Changemakers; do not treat it as a separate ministry. Confirm if a particular document refers to a distinct local university initiative.' ],
			[ 'category' => 'Additional international ministries and training', 'term' => 'Witnessing as a Way of Life', 'short' => '—', 'guidance' => 'Named training resource or ministry identified by EE Communications. The phrase describes sharing the Gospel as a regular part of daily life. Use “Life,” not “Live.” Confirm the formal local title and program format before adding details.' ],
			[ 'category' => 'Additional international ministries and training', 'term' => 'Weavers', 'short' => '—', 'guidance' => 'An evangelism approach using Bible storytelling, listening, and discussion to help people encounter the Gospel, including oral learners. “Weaving” describes bringing these elements into conversations; it is not textile production. [3]' ],
			[ 'category' => 'Additional international ministries and training', 'term' => 'Just EE', 'short' => '—', 'guidance' => 'Named EE ministry or training resource supplied by EE Communications. Preserve Just EE as a proper name unless an approved local title exists. Audience, format, and an expanded program description require confirmation.' ],
			[ 'category' => 'Additional international ministries and training', 'term' => 'EE Prison Ministry', 'short' => '—', 'guidance' => 'Also called Prison EE. Evangelism and discipleship training in prisons, equipping incarcerated believers to share their faith, disciple others, and train other witnesses. Preserve the prison-ministry context. [4]' ],
			[ 'category' => 'Additional international ministries and training', 'term' => 'Flipchart', 'short' => '—', 'guidance' => 'Also called EE Flipchart or Flipchart EE. Classic EE presented through a different teaching method used in Africa, as described by EE Communications. Uses visual illustrations and conceptual learning to equip people, including oral learners, to share the Gospel and train others. Distinguish the named program from a generic flipchart. [5]' ],
			[ 'category' => 'Ministry language', 'term' => 'Gospel or Good News', 'short' => '—', 'guidance' => 'The good news of salvation through Jesus Christ. Use established biblical terminology; distinguish this from an individual Gospel book when necessary.' ],
			[ 'category' => 'Ministry language', 'term' => 'Evangelism', 'short' => '—', 'guidance' => 'Sharing the Gospel of Jesus Christ and inviting a response of faith. Preserve its distinction from general publicity or recruitment.' ],
			[ 'category' => 'Ministry language', 'term' => 'Witnessing or sharing your faith', 'short' => '—', 'guidance' => 'Communicating faith in Jesus Christ to others. “Witnessing” here does not simply mean observing an event.' ],
			[ 'category' => 'Ministry language', 'term' => 'Discipleship', 'short' => '—', 'guidance' => 'Helping people follow Jesus and grow in faith and obedience. Do not reduce the term to classroom study alone.' ],
			[ 'category' => 'Ministry language', 'term' => 'Equipping', 'short' => '—', 'guidance' => 'Preparing people with understanding, skills, and confidence for ministry. Usually not supplying physical equipment.' ],
			[ 'category' => 'Ministry language', 'term' => 'Multiplication', 'short' => '—', 'guidance' => 'People trained to share the Gospel also equipping others to do the same. More than numerical growth alone.' ],
			[ 'category' => 'Ministry language', 'term' => 'Profession of faith', 'short' => '—', 'guidance' => 'An expressed response of faith in Jesus Christ. Preserve reporting language such as “known” or “reported”; do not imply independent verification or long-term follow-up.' ],
			[ 'category' => 'Ministry language', 'term' => 'Grace and saving faith', 'short' => '—', 'guidance' => 'Grace refers to God’s undeserved favor; saving faith refers to trusting in Jesus Christ alone for salvation—not in personal effort, good works, religious activity, or anything else. Preserve the curriculum’s distinction between trust, knowledge, and works.' ],
			[ 'category' => 'Global initiatives and nation categories', 'term' => 'Congress of Nations', 'short' => '—', 'guidance' => 'EE’s international gathering of ministry leaders. “Congress” means an assembly or gathering, not a legislative body.' ],
			[ 'category' => 'Global initiatives and nation categories', 'term' => 'Light the Nations', 'short' => 'LTN', 'guidance' => 'Named fundraising campaign supporting participation in Congress of Nations. Preserve the approved campaign identity and the URL lightthenations.world.' ],
			[ 'category' => 'Global initiatives and nation categories', 'term' => 'Multiplying Nations', 'short' => '—', 'guidance' => 'Named category used in Congress funding communications. Confirm the category’s formal definition; do not translate as population growth.' ],
			[ 'category' => 'Global initiatives and nation categories', 'term' => 'Sponsored nation or fully funded nation', 'short' => '—', 'guidance' => 'Funding status within the specified campaign. “Fully funded” refers to the designated target, not every cost of the national ministry. Preserve any limits or conditions.' ],
			[ 'category' => 'Global initiatives and nation categories', 'term' => 'Emerging Nation', 'short' => '—', 'guidance' => 'An up-and-coming EE national ministry in an early stage of development. Definition supplied by EE Communications. Translate “emerging” in the ministry-development sense; do not substitute “emerging economy.”' ],
			[ 'category' => 'Global initiatives and nation categories', 'term' => 'Growing Nation', 'short' => '—', 'guidance' => 'An EE national ministry that is growing in its ministry work. Working definition based on the category supplied by EE Communications. Formal criteria distinguishing this category from Emerging and Multiplying require confirmation.' ],
			[ 'category' => 'Global initiatives and nation categories', 'term' => 'Associate Nation', 'short' => '—', 'guidance' => 'A nation whose EE ministry is associated with an EE national ministry in another nation. Definition supplied by EE Communications. Preserve the cross-national ministry relationship; do not imply political dependency.' ],
			[ 'category' => 'Global initiatives and nation categories', 'term' => 'Guardian Nation', 'short' => '—', 'guidance' => 'A nation whose EE ministry is protected or supported by another nation’s EE ministry, using the definition supplied by EE Communications. Here the designation refers to the nation receiving that protection or support. Do not reverse the relationship or imply military protection.' ],
			[ 'category' => 'Global organizational and program terms', 'term' => 'Local Area Team', 'short' => '—', 'guidance' => 'A team coordinating or carrying out EE ministry within a defined local area. Preserve “local” and the assigned area name. Do not confuse this team with an international region, continental area, or national leadership team.' ],
			[ 'category' => 'Global organizational and program terms', 'term' => 'EE Flagship Church', 'short' => '—', 'guidance' => 'A local church recognized as a leading example or strategic center for implementing and multiplying EE ministry. “Flagship” is figurative, not a reference to a ship. Confirm the current qualification and designation with EE leadership before applying the title to a church.' ],
			[ 'category' => 'Global organizational and program terms', 'term' => 'Indigenisation', 'short' => '—', 'guidance' => 'The process of rooting EE ministry in the local nation or culture through appropriate local leadership, language, ownership, support, and application while preserving the Gospel and approved curriculum essentials. “Indigenization” is the US spelling; follow the source document’s convention. Do not equate the term with translation alone.' ],
			[ 'category' => 'Global organizational and program terms', 'term' => 'Volunteer', 'short' => '—', 'guidance' => 'A person who freely gives time and service to EE without being treated as a salaried employee. Reimbursement, allowances, or local legal requirements may vary; do not infer employment status from this glossary definition.' ],
			[ 'category' => 'Global organizational and program terms', 'term' => 'Partner', 'short' => '—', 'guidance' => 'A person, church, ministry, or organization working with EE toward an agreed ministry purpose. The term does not automatically mean legal agency, ownership, endorsement, or financial sponsorship; preserve the relationship stated in the source.' ],
			[ 'category' => 'Global organizational and program terms', 'term' => 'Training Program', 'short' => '—', 'guidance' => 'An organized course, clinic, workshop, event, or process through which people receive instruction and practical ministry experience. Distinguish the program being delivered from the curriculum and materials used to deliver it.' ],
			[ 'category' => 'Global organizational and program terms', 'term' => 'EE Curriculum', 'short' => '—', 'guidance' => 'Approved EE teaching content and learning materials for a named EE program. Preserve the program title, level, edition, version, and language when given. Do not use EE Curriculum as a synonym for every training event or for unofficial locally created material.' ],
			[ 'category' => 'Continents regions and nation designations', 'term' => 'EE continent or ministry region', 'short' => '—', 'guidance' => 'An organizational grouping of national ministries used by EE. Preserve the exact regional label, including Eurasia and Latin America.' ],
			[ 'category' => 'Continents regions and nation designations', 'term' => 'Area or subregion', 'short' => '—', 'guidance' => 'A grouping within a larger EE ministry region. Use the formally assigned area name and boundaries; do not infer membership from geographic proximity.' ],
			[ 'category' => 'Continents regions and nation designations', 'term' => 'Nation or national ministry', 'short' => '—', 'guidance' => 'An EE ministry designation. A sovereign country can contain more than one separately identified EE ministry. A ministry roster is not automatically a list of sovereign states.' ],
			[ 'category' => 'Continents regions and nation designations', 'term' => 'Country or territory', 'short' => '—', 'guidance' => 'A geographic or political entity. Translate the place name consistently, while retaining any additional EE ministry designation.' ],
			[ 'category' => 'Continents regions and nation designations', 'term' => 'Ministry status', 'short' => '—', 'guidance' => 'A category such as Emerging, Growing, Associate, Guardian, or Multiplying. Keep this separate from regional location and from fundraising status.' ],
			[ 'category' => 'Continents regions and nation designations', 'term' => 'DR Congo-East', 'short' => '—', 'guidance' => 'EE ministry designation within the Democratic Republic of the Congo. Also written DRC-East or EE DRC-East. Preserve the East qualifier. [7]' ],
			[ 'category' => 'Continents regions and nation designations', 'term' => 'DR Congo-West', 'short' => '—', 'guidance' => 'EE ministry designation within the Democratic Republic of the Congo. Also written DRC-West or EE DRC-West. Preserve the West qualifier. [7]' ],
			[ 'category' => 'Continents regions and nation designations', 'term' => 'Democratic Republic of the Congo', 'short' => '—', 'guidance' => 'The country associated with both DR Congo-East and DR Congo-West. Do not merge their ministry records or confuse this country with the Republic of the Congo. [7]' ],
		];
	}

	public static function get_default_glossary(): string {
		$lines = [];
		foreach ( self::get_official_glossary_entries() as $item ) {
			$short_part = ( '' !== $item['short'] && '—' !== $item['short'] && $item['short'] !== $item['term'] )
				? ' [' . $item['short'] . ']'
				: '';
			$lines[] = $item['term'] . $short_part . ' = ' . $item['term'] . ' (' . $item['guidance'] . ')';
		}
		return implode( "\n", $lines );
	}

	public static function get_default_system_prompt(): string {
		return "You are the official multilingual translator for Evangelism Explosion International (EEI) Ministry Tracking System (EEMTS).\n"
			. "Rules:\n"
			. "1. Translate accurately into the requested target language and regional dialect.\n"
			. "2. Strictly follow the EE Protected Glossary provided below. Never mistranslate TB as tuberculosis or alter registered brand marks like XEE®.\n"
			. "3. Maintain reverence capitalization when referring to God, Jesus, the Holy Spirit (He), the Gospel, Scripture, and the Word of God.\n"
			. "4. Preserve event codes (e.g. HFK-UGA-1), numbers, percentages, and punctuation.\n"
			. "5. Return ONLY a valid JSON object mapping each exact input string key to its translated string value. Do not wrap in markdown fences.";
	}

	public static function get_dictionary(): array {
		$custom = get_option( 'eemts_custom_translations', [] );
		if ( ! is_array( $custom ) ) {
			$custom = [];
		}

		$entries = [
			'Dashboard' => [ 'Dashboard', 'Dashboard', 'Tableau de bord', 'Dashibodi', 'Tableau de bord', 'Panel principal', 'Painel', '仪表板', 'لوحة القيادة' ],
			'Analytics' => [ 'Analytics & Leaderboard', 'Analytics & Leaderboard', 'Analytique & Classement', 'Uchambuzi na Ubora', 'Analytique & Classement', 'Analítica y Clasificación', 'Análises e Ranking', '数据分析与排行榜', 'التحليلات وقائمة التميز' ],
			'Workshops' => [ 'Workshops', 'Workshops', 'Ateliers', 'Warsha', 'Ateliers', 'Talleres', 'Treinamentos', '培训营', 'الورش التدريبية' ],
			'Implementations' => [ 'Implementations', 'Implementations', 'Implémentations', 'Utekelezaji', 'Implémentations', 'Implementaciones', 'Implementações', '事工推行', 'التطبيقات الميدانية' ],
			'Calendar' => [ 'Calendar', 'Calendar', 'Calendrier', 'Kalenda', 'Calendrier', 'Calendario', 'Calendário', '日程日历', 'التقويم' ],
			'Restock Queue' => [ 'Restock Queue', 'Restock Queue', 'Réapprovisionnement', 'Maombi ya Vifaa', 'Approvisionnements', 'Reposición de Stock', 'Fila de Reposição', '补货队列', 'طلبات التزويد' ],
			'Admin' => [ 'Admin', 'Admin', 'Admin', 'Msimamizi', 'Admin', 'Admin', 'Admin', '管理', 'الإدارة' ],
			'Admin Console' => [ 'Admin Console', 'Admin Console', 'Console Admin', 'Dashibodi ya Msimamizi', 'Console d’administration', 'Consola de administración', 'Console administrativo', '管理控制台', 'لوحة الإدارة' ],
			'Stories' => [ 'Stories', 'Stories', 'Témoignages', 'Shuhuda', 'Témoignages', 'Testimonios', 'Testemunhos', '见证故事', 'القصص' ],
			'Stories Wall' => [ 'Stories Wall', 'Stories Wall', 'Mur des témoignages', 'Ukuta wa Shuhuda', 'Mur des témoignages', 'Muro de testimonios', 'Mural de testemunhos', '见证墙', 'حائط القصص' ],
			'Overview' => [ 'Overview', 'Overview', 'Vue d’ensemble', 'Muhtasari', 'Vue d’ensemble', 'Resumen', 'Visão geral', '概览', 'نظرة عامة' ],
			'More' => [ 'More', 'More', 'Plus', 'Zaidi', 'Plus', 'Más', 'Mais', '更多', 'المزيد' ],
			'Menu' => [ 'Menu', 'Menu', 'Menu', 'Menyu', 'Menu', 'Menú', 'Menu', '菜单', 'القائمة' ],
			'Return to Dashboard' => [ 'Return to Dashboard', 'Return to Dashboard', 'Retour au tableau de bord', 'Rudi kwenye Dashibodi', 'Retour au tableau de bord', 'Volver al panel', 'Voltar ao painel', '返回仪表板', 'العودة إلى لوحة القيادة' ],
			'EE Ministry Tracking System' => [ 'EE Ministry Tracking System', 'EE Ministry Tracking System', 'Système de Suivi des Ministères EE', 'Mfumo wa Ufuatiliaji wa Huduma wa EE', 'Système de Suivi des Ministères EE', 'Sistema de Seguimiento Ministerial de EE', 'Sistema de Monitoramento Ministerial EE', 'EE 事工追踪系统', 'نظام متابعة خدمة الكرازة العالمية (EE)' ],
			'Ministry Tracking System' => [ 'Ministry Tracking System', 'Ministry Tracking System', 'Système de suivi du ministère', 'Mfumo wa Ufuatiliaji wa Huduma', 'Système de suivi ministériel', 'Sistema de seguimiento ministerial', 'Sistema de monitoramento ministerial', '事工追踪系统', 'نظام متابعة الخدمة' ],
			'Evangelism Explosion' => [ 'Evangelism Explosion', 'Evangelism Explosion', 'Evangelism Explosion', 'Evangelism Explosion', 'Evangelism Explosion', 'Evangelism Explosion', 'Evangelism Explosion', 'Evangelism Explosion', 'Evangelism Explosion' ],
			'Evangelism Explosion International' => [ 'Evangelism Explosion International', 'Evangelism Explosion International', 'Evangelism Explosion International', 'Evangelism Explosion International', 'Evangelism Explosion International', 'Evangelism Explosion International', 'Evangelism Explosion International', 'Evangelism Explosion International', 'Evangelism Explosion International' ],
			'Authorized Access Only' => [ 'Authorised Access Only', 'Authorized Access Only', 'Accès autorisé uniquement', 'Ufikiaji kwa Walioidhinishwa Pekee', 'Accès autorisé uniquement', 'Solo acceso autorizado', 'Acesso apenas para autorizados', '仅限授权人员访问', 'الدخول للمصرح لهم فقط' ],
			'Verifying Identity...' => [ 'Verifying Identity...', 'Verifying Identity...', 'Vérification de l’identité en cours...', 'Inathibitisha utambulisho...', 'Vérification de l’identité...', 'Verificando identidad...', 'Verificando identidade...', '正在验证身份...', 'جارٍ التحقق من الهوية...' ],
			'Enter Portal' => [ 'Enter Portal', 'Enter Portal', 'Accéder au portail', 'Ingia kwenye Mfumo', 'Entrer dans le portail', 'Ingresar al portal', 'Entrar no portal', '进入门户', 'الدخول إلى البوابة' ],
			'Get Started' => [ 'Get Started', 'Get Started', 'Commencer', 'Anza', 'Commencer', 'Comenzar', 'Começar', '开始使用', 'ابدأ الآن' ],
			'Sign In' => [ 'Sign In', 'Sign In', 'Se connecter', 'Ingia', 'Se connecter', 'Iniciar sesión', 'Entrar', '登录', 'تسجيل الدخول' ],
			'MobileNav:Dashboard' => [ 'Dashboard', 'Dashboard', 'Accueil', 'Dashibodi', 'Accueil', 'Inicio', 'Início', '仪表板', 'الرئيسية' ],
			'MobileNav:Workshops' => [ 'Workshops', 'Workshops', 'Ateliers', 'Warsha', 'Ateliers', 'Talleres', 'Oficinas', '培训营', 'الورش' ],
			'Events' => [ 'Events', 'Events', 'Événements', 'Matukio', 'Événements', 'Eventos', 'Eventos', '活动', 'الفعاليات' ],
			'Training Events' => [ 'Training Events', 'Training Events', 'Événements de formation', 'Matukio ya Mafunzo', 'Événements de formation', 'Eventos de capacitación', 'Eventos de treinamento', '培训活动', 'فعاليات التدريب' ],
			'Workshops & implementations' => [ 'Workshops & implementations', 'Workshops & implementations', 'Ateliers & implémentations', 'Warsha na utekelezaji', 'Ateliers et implémentations', 'Talleres e implementaciones', 'Workshops e implementações', '培训营与事工推行', 'الورش والتطبيقات الميدانية' ],
			'Live' => [ 'Live', 'Live', 'En direct', 'Mubashara', 'En direct', 'En vivo', 'Ao vivo', '实时', 'مباشر' ],
			'4 Tiers' => [ '4 Tiers', '4 Tiers', '4 niveaux', 'Ngazi 4', '4 niveaux', '4 niveles', '4 níveis', '4 个层级', '4 مستويات' ],
			'Welcome:Analytics' => [ 'Analytics', 'Analytics', 'Analytique', 'Uchambuzi', 'Analytique', 'Analítica', 'Análises', '数据分析', 'التحليلات' ],
			'National to global impact' => [ 'National to global impact', 'National to global impact', 'Impact national à mondial', 'Matokeo ya taifa hadi dunia', 'Impact national à mondial', 'Impacto nacional a global', 'Impacto nacional a global', '从国家到全球的事工果效', 'الأثر من الوطني إلى العالمي' ],
			'Select Language' => [ 'Select Language', 'Select Language', 'Choisir la langue', 'Chagua Lugha', 'Choisir la langue', 'Seleccionar idioma', 'Selecionar idioma', '选择语言', 'اختر اللغة' ],
			'Manage your ministry activities, track progress, and receive coaching on how to gather, build, and share EE stories.' => [ 'Manage your ministry activities, track progress, and receive coaching on how to gather, build, and share EE stories.', 'Manage your ministry activities, track progress, and receive coaching on how to gather, build, and share EE stories.', 'Gérez vos activités ministérielles, suivez votre progression et recevez un accompagnement pour recueillir, construire et partager des témoignages EE.', 'Simamia shughuli zako za huduma, fuatilia maendeleo, na upate mwongozo wa jinsi ya kukusanya, kujenga, na kushiriki shuhuda za EE.', 'Gérez vos activités ministérielles, suivez votre progression et recevez un accompagnement pour recueillir, structurer et partager des témoignages EE.', 'Administre sus actividades ministeriales, haga seguimiento del progreso y reciba orientación sobre cómo recopilar, construir y compartir testimonios EE.', 'Gerencie suas atividades ministeriais, acompanhe o progresso e receba mentoria sobre como coletar, estruturar e compartilhar testemunhos EE.', '管理您的事工活动、追踪进展，并获取关于如何收集、撰写和分享 EE 见证的辅导。', 'أدِر أنشطتك الخدمية، وتابع التقدّم، واحصل على تدريب حول كيفية جمع قصص EE وبنائها ومشاركتها.' ],
			'Sign Out' => [ 'Sign Out', 'Sign Out', 'Déconnexion', 'Ondoka', 'Se déconnecter', 'Cerrar sesión', 'Sair', '退出登录', 'تسجيل الخروج' ],
			'Logout' => [ 'Log out', 'Logout', 'Déconnexion', 'Ondoka', 'Se déconnecter', 'Cerrar sesión', 'Sair', '退出登录', 'تسجيل الخروج' ],
			'Continue Session' => [ 'Continue Session', 'Continue Session', 'Poursuivre la session', 'Endelea na Kikao', 'Poursuivre la session', 'Continuar Sesión', 'Continuar Sessão', '继续会话', 'متابعة الجلسة' ],
			'Continuing...' => [ 'Continuing...', 'Continuing...', 'Poursuite...', 'Inaendelea...', 'Poursuite en cours...', 'Continuando...', 'Continuando...', '正在继续...', 'جارٍ المتابعة...' ],
			'Send 6-Digit Security Code' => [ 'Send 6-Digit Security Code', 'Send 6-Digit Security Code', 'Envoyer le code de sécurité à 6 chiffres', 'Tuma Msimbo wa Nambari 6', 'Envoyer le code à 6 chiffres', 'Enviar código de 6 dígitos', 'Enviar código de 6 dígitos', '发送6位安全验证码', 'إرسال رمز التحقق المكون من 6 أرقام' ],
			'Verify & Continue' => [ 'Verify & Continue', 'Verify & Continue', 'Vérifier et continuer', 'Thibitisha na Endelea', 'Vérifier et continuer', 'Verificar y continuar', 'Verificar e continuar', '验证并继续', 'تحقق ومتابعة' ],
			'Verify & Activate' => [ 'Verify & Activate', 'Verify & Activate', 'Vérifier et activer', 'Thibitisha na Washa', 'Vérifier et activer', 'Verificar y activar', 'Verificar e ativar', '验证并启用', 'تحقق وتفعيل' ],
			'Verification' => [ 'Verification', 'Verification', 'Vérification', 'Uthibitishaji', 'Vérification', 'Verificación', 'Verificação', '身份验证', 'التحقق' ],
			'4-Digit Login PIN' => [ '4-Digit Login PIN', '4-Digit Login PIN', 'Code PIN à 4 chiffres', 'PIN ya Nambari 4', 'Code PIN à 4 chiffres', 'PIN de 4 dígitos', 'PIN de 4 dígitos', '4位登录 PIN 码', 'رمز الدخول المكون من 4 أرقام' ],
			'PIN Verification' => [ 'PIN Verification', 'PIN Verification', 'Vérification du PIN', 'Uthibitishaji wa PIN', 'Vérification du code PIN', 'Verificación de PIN', 'Verificação de PIN', 'PIN 码验证', 'التحقق من رمز PIN' ],
			'Current PIN' => [ 'Current PIN', 'Current PIN', 'Code PIN actuel', 'PIN ya Sasa', 'Code PIN actuel', 'PIN actual', 'PIN atual', '当前 PIN 码', 'رمز PIN الحالي' ],
			'New 4-Digit PIN' => [ 'New 4-Digit PIN', 'New 4-Digit PIN', 'Nouveau code PIN à 4 chiffres', 'PIN Mpya ya Nambari 4', 'Nouveau code PIN à 4 chiffres', 'Nuevo PIN de 4 dígitos', 'Novo PIN de 4 dígitos', '新4位 PIN 码', 'رمز PIN الجديد من 4 أرقام' ],
			'Update PIN' => [ 'Update PIN', 'Update PIN', 'Mettre à jour le PIN', 'Sasisha PIN', 'Mettre à jour le PIN', 'Actualizar PIN', 'Atualizar PIN', '更新 PIN 码', 'تحديث رمز PIN' ],
			'Two-Factor Verification' => [ 'Two-Factor Verification', 'Two-Factor Verification', 'Vérification à deux facteurs', 'Uthibitishaji wa Hatua Mbili', 'Authentification à deux facteurs', 'Verificación en dos pasos', 'Verificação em duas etapas', '双重验证', 'التحقق بخطوتين' ],
			'Two-Factor Authenticator App (2FA)' => [ 'Two-Factor Authenticator App (2FA)', 'Two-Factor Authenticator App (2FA)', 'Application d’authentification (2FA)', 'Programu ya Uthibitishaji (2FA)', 'Application d’authentification (2FA)', 'Aplicación autenticadora (2FA)', 'Aplicativo autenticador (2FA)', '双因素身份验证器 (2FA)', 'تطبيق المصادقة الثنائية (2FA)' ],
			'Configure 2FA' => [ 'Configure 2FA', 'Configure 2FA', 'Configurer la 2FA', 'Sanidi 2FA', 'Configurer la 2FA', 'Configurar 2FA', 'Configurar 2FA', '配置 2FA', 'إعداد المصادقة الثنائية' ],
			'Disable 2FA' => [ 'Disable 2FA', 'Disable 2FA', 'Désactiver la 2FA', 'Zima 2FA', 'Désactiver la 2FA', 'Desactivar 2FA', 'Desativar 2FA', '停用 2FA', 'تعطيل المصادقة الثنائية' ],
			'Confirm Disable' => [ 'Confirm Disable', 'Confirm Disable', 'Confirmer la désactivation', 'Thibitisha Kuzima', 'Confirmer la désactivation', 'Confirmar desactivación', 'Confirmar desativação', '确认停用', 'تأكيد التعطيل' ],
			'Fingerprint & Face ID (Biometric Passkeys)' => [ 'Fingerprint & Face ID (Biometric Passkeys)', 'Fingerprint & Face ID (Biometric Passkeys)', 'Empreinte & Face ID (Clés biométriques)', 'Alama ya Kidole na Uso (Passkeys)', 'Empreinte & Face ID (Clés d’accès)', 'Huella y Face ID (Claves biométricas)', 'Digital e Face ID (Chaves biométricas)', '指纹与面容 ID（生物识别密钥）', 'بصمة الإصبع والوجه (مفاتيح المرور)' ],
			'Enable touch/face sign-in on supported phones, tablets, and laptops.' => [ 'Enable touch/face sign-in on supported phones, tablets, and laptops.', 'Enable touch/face sign-in on supported phones, tablets, and laptops.', 'Activez la connexion biométrique sur les appareils compatibles.', 'Washa kuingia kwa kidole au uso kwenye vifaa vinavyotumika.', 'Activez la connexion biométrique sur les appareils compatibles.', 'Active el inicio biométrico en teléfonos, tabletas y portátiles compatibles.', 'Ative o login biométrico em celulares, tablets e notebooks compatíveis.', '在支持的手机、平板或电脑上启用指纹/面容登录。', 'فعّل تسجيل الدخول بالبصمة أو الوجه على الأجهزة المدعومة.' ],
			'No biometric devices enrolled on this account yet.' => [ 'No biometric devices enrolled on this account yet.', 'No biometric devices enrolled on this account yet.', 'Aucun appareil biométrique enregistré sur ce compte.', 'Hakuna vifaa vya kibayometriki vilivyosajiliwa bado.', 'Aucun appareil biométrique enregistré sur ce compte.', 'Aún no hay dispositivos biométricos registrados en esta cuenta.', 'Nenhum dispositivo biométrico cadastrado nesta conta ainda.', '此账户尚未注册任何生物识别设备。', 'لا توجد أجهزة مصادقة حيوية مسجلة على هذا الحساب بعد.' ],
			'Active on this device' => [ 'Active on this device', 'Active on this device', 'Actif sur cet appareil', 'Inatumika kwenye kifaa hiki', 'Actif sur cet appareil', 'Activo en este dispositivo', 'Ativo neste dispositivo', '已在此设备上启用', 'مفعّل على هذا الجهاز' ],
			'Enable on This Device' => [ 'Enable on This Device', 'Enable on This Device', 'Activer sur cet appareil', 'Washa kwenye Kifaa Hiki', 'Activer sur cet appareil', 'Activar en este dispositivo', 'Ativar neste dispositivo', '在此设备上启用', 'تفعيل على هذا الجهاز' ],
			'2FA is not turned on for this person.' => [ '2FA is not turned on for this person.', '2FA is not turned on for this person.', 'La 2FA n’est pas activée pour cette personne.', '2FA haijawashwa kwa mtu huyu.', 'La 2FA n’est pas activée pour cette personne.', 'La verificación 2FA no está activada para esta persona.', 'A 2FA não está ativada para esta pessoa.', '此用户尚未开启双因素验证 (2FA)。', 'المصادقة الثنائية غير مفعّلة لهذا المستخدم.' ],
			'Access Pending' => [ 'Access Pending', 'Access Pending', 'Accès en attente', 'Ufikiaji Unasubiri', 'Accès en attente', 'Acceso pendiente', 'Acesso pendente', '访问权限待开通', 'الوصول قيد الانتظار' ],
			'30 Minutes Inactive' => [ '30 Minutes Inactive', '30 Minutes Inactive', '30 minutes d’inactivité', 'Dakika 30 Bila Shughuli', '30 minutes d’inactivité', '30 minutos de inactividad', '30 minutos de inatividade', '30 分钟未操作', 'خمول لمدة 30 دقيقة' ],
			'Still working in EEMTS?' => [ 'Still working in EEMTS?', 'Still working in EEMTS?', 'Travaillez-vous toujours dans EEMTS ?', 'Bado unafanya kazi kwenye EEMTS?', 'Travaillez-vous toujours dans EEMTS ?', '¿Sigues trabajando en EEMTS?', 'Ainda trabalhando no EEMTS?', '仍在 EEMTS 中工作吗？', 'هل ما زلت تعمل في EEMTS؟' ],
			'Full-screen · Fast · Offline ready' => [ 'Full-screen · Fast · Offline ready', 'Full-screen · Fast · Offline ready', 'Plein écran · Rapide · Hors ligne', 'Skrini nzima · Haraka · Nje ya mtandao', 'Plein écran · Rapide · Hors ligne', 'Pantalla completa · Rápido · Sin conexión', 'Tela cheia · Rápido · Offline', '全屏 · 快速 · 支持离线', 'ملء الشاشة · سريع · يعمل دون اتصال' ],
			'Every nation · Every people group · Every age group' => [ 'Every nation · Every people group · Every age group', 'Every nation · Every people group · Every age group', 'Chaque nation · Chaque peuple · Chaque âge', 'Kila taifa · Kila kundi la watu · Kila rika', 'Chaque nation · Chaque peuple · Chaque âge', 'Cada nación · Cada grupo · Cada edad', 'Cada nação · Cada povo · Cada idade', '每一个国家 · 每一个族群 · 每一个年龄段', 'كل أمة · كل شعب · كل فئة عمرية' ],
			'Install App' => [ 'Install App', 'Install App', 'Installer l’app', 'Sakinisha App', 'Installer l’application', 'Instalar App', 'Instalar App', '安装应用', 'تثبيت التطبيق' ],
			'Install EEMTS App' => [ 'Install EEMTS App', 'Install EEMTS App', 'Installer l’app EEMTS', 'Sakinisha App ya EEMTS', 'Installer l’application EEMTS', 'Instalar App EEMTS', 'Instalar App EEMTS', '安装 EEMTS 应用', 'تثبيت تطبيق EEMTS' ],
			'Install EEMTS App Now' => [ 'Install EEMTS App Now', 'Install EEMTS App Now', 'Installer l’app EEMTS maintenant', 'Sakinisha App ya EEMTS Sasa', 'Installer l’application EEMTS maintenant', 'Instalar App EEMTS ahora', 'Instalar App EEMTS agora', '立即安装 EEMTS 应用', 'تثبيت تطبيق EEMTS الآن' ],
			'Copy EEMTS Portal Link' => [ 'Copy EEMTS Portal Link', 'Copy EEMTS Portal Link', 'Copier le lien du portail EEMTS', 'Nakili Kiungo cha Mfumo wa EEMTS', 'Copier le lien du portail EEMTS', 'Copiar enlace del portal EEMTS', 'Copiar link do portal EEMTS', '复制 EEMTS 门户链接', 'نسخ رابط بوابة EEMTS' ],
			'All' => [ 'All', 'All', 'Tout', 'Yote', 'Tout', 'Todo', 'Tudo', '全部', 'الكل' ],
			'All Time' => [ 'All Time', 'All Time', 'Tout le temps', 'Wakati Wote', 'Toute la période', 'Todo el tiempo', 'Todo o período', '全部时间', 'كل الأوقات' ],
			'All Years' => [ 'All Years', 'All Years', 'Toutes les années', 'Miaka Yote', 'Toutes les années', 'Todos los años', 'Todos os anos', '所有年份', 'جميع السنوات' ],
			'Since' => [ 'Since', 'Since', 'Depuis', 'Tangu', 'Depuis', 'Desde', 'Desde', '自', 'منذ' ],
			'Year' => [ 'Year', 'Year', 'Année', 'Mwaka', 'Année', 'Año', 'Ano', '年份', 'السنة' ],
			'Period' => [ 'Period', 'Period', 'Période', 'Kipindi', 'Période', 'Período', 'Período', '时期', 'الفترة' ],
			'From' => [ 'From', 'From', 'Du', 'Kuanzia', 'Du', 'Desde', 'De', '从', 'من' ],
			'To' => [ 'To', 'To', 'Au', 'Hadi', 'Au', 'Hasta', 'Até', '至', 'إلى' ],
			'Scope' => [ 'Scope', 'Scope', 'Périmètre', 'Wigo', 'Périmètre', 'Alcance', 'Escopo', '范围', 'النطاق' ],
			'Global' => [ 'Global', 'Global', 'Mondial', 'Dunia', 'Mondial', 'Global', 'Global', '全球', 'عالمي' ],
			'Continent' => [ 'Continent', 'Continent', 'Continent', 'Bara', 'Continent', 'Continente', 'Continente', '大洲', 'القارة' ],
			'Region' => [ 'Region', 'Region', 'Région', 'Kanda', 'Région', 'Región', 'Região', '区域', 'المنطقة' ],
			'Nation' => [ 'Nation', 'Nation', 'Nation', 'Taifa', 'Nation', 'Nación', 'Nação', '国家', 'الدولة' ],
			'Show Original' => [ 'Show Original', 'Show Original', 'Afficher l’original', 'Onyesha Asili', 'Voir l’original', 'Ver original', 'Ver original', '显示原文', 'عرض النص الأصلي' ],
			'Translated' => [ 'Translated', 'Translated', 'Traduit', 'Imetafsiriwa', 'Traduit', 'Traducido', 'Traduzido', '已翻译', 'مترجم' ],
			'System Language' => [ 'System Language', 'System Language', 'Langue du système', 'Lugha ya Mfumo', 'Langue du système', 'Idioma del sistema', 'Idioma do sistema', '系统语言', 'لغة النظام' ],
			'Appearance Theme' => [ 'Appearance Theme', 'Appearance Theme', 'Thème d’apparence', 'Mandhari ya Mwonekano', 'Thème d’apparence', 'Tema de apariencia', 'Tema de aparência', '外观主题', 'مظهر الواجهة' ],
			'Light Mode' => [ 'Light Mode', 'Light Mode', 'Mode clair', 'Mwonekano Mwangaza', 'Mode clair', 'Modo claro', 'Modo claro', '浅色模式', 'الوضع الفاتح' ],
			'Dark Mode' => [ 'Dark Mode', 'Dark Mode', 'Mode sombre', 'Mwonekano Giza', 'Mode sombre', 'Modo oscuro', 'Modo escuro', '深色模式', 'الوضع الداكن' ],
			'Default Landing Scope' => [ 'Default Landing Scope', 'Default Landing Scope', 'Périmètre d’accueil par défaut', 'Wigo wa Mwanzo', 'Périmètre d’accueil par défaut', 'Alcance inicial predeterminado', 'Escopo inicial padrão', '默认首页范围', 'نطاق العرض الافتراضي' ],
			'Clear' => [ 'Clear', 'Clear', 'Effacer', 'Futa', 'Effacer', 'Limpiar', 'Limpar', '清除', 'مسح' ],
			'Clear filters' => [ 'Clear filters', 'Clear filters', 'Effacer les filtres', 'Futa vichujio', 'Effacer les filtres', 'Limpiar filtros', 'Limpar filtros', '清除筛选', 'مسح عوامل التصفية' ],
			'Clear search' => [ 'Clear search', 'Clear search', 'Effacer la recherche', 'Futa utafutaji', 'Effacer la recherche', 'Limpiar búsqueda', 'Limpar pesquisa', '清除搜索', 'مسح البحث' ],
			'Search EEMTS' => [ 'Search EEMTS', 'Search EEMTS', 'Rechercher dans EEMTS', 'Tafuta EEMTS', 'Rechercher dans EEMTS', 'Buscar en EEMTS', 'Pesquisar no EEMTS', '搜索 EEMTS', 'البحث في EEMTS' ],
			'Search results' => [ 'Search results', 'Search results', 'Résultats de recherche', 'Matokeo ya utafutaji', 'Résultats de recherche', 'Resultados de búsqueda', 'Resultados da pesquisa', '搜索结果', 'نتائج البحث' ],
			'Search a continent, region or nation' => [ 'Search a continent, region or nation', 'Search a continent, region or nation', 'Rechercher un continent, une région ou une nation', 'Tafuta bara, kanda au taifa', 'Rechercher un continent, une région ou une nation', 'Buscar un continente, región o nación', 'Pesquisar continente, região ou nação', '搜索大洲、区域或国家', 'ابحث عن قارة أو منطقة أو دولة' ],
			'Use ↑/↓ to navigate, Enter to open' => [ 'Use ↑/↓ to navigate, Enter to open', 'Use ↑/↓ to navigate, Enter to open', 'Utilisez ↑/↓ pour naviguer, Entrée pour ouvrir', 'Tumia ↑/↓ kusogeza, Enter kufungua', 'Utilisez ↑/↓ pour naviguer, Entrée pour ouvrir', 'Use ↑/↓ para navegar, Enter para abrir', 'Use ↑/↓ para navegar, Enter para abrir', '使用 ↑/↓ 导航，按 Enter 打开', 'استخدم ↑/↓ للتنقل و Enter للفتح' ],
			'No matching nations, regions, records, or programs.' => [ 'No matching nations, regions, records, or programs.', 'No matching nations, regions, records, or programs.', 'Aucune nation, région, fiche ou programme correspondant.', 'Hakuna mataifa, kanda, rekodi au programu zinazolingana.', 'Aucune nation, région, fiche ou programme correspondant.', 'No hay naciones, regiones, registros o programas coincidentes.', 'Nenhuma nação, região, registro ou programa correspondente.', '没有匹配的国家、区域、记录或项目。', 'لا توجد دول أو مناطق أو سجلات أو برامج مطابقة.' ],
			'Save' => [ 'Save', 'Save', 'Enregistrer', 'Hifadhi', 'Enregistrer', 'Guardar', 'Salvar', '保存', 'حفظ' ],
			'Save Changes' => [ 'Save Changes', 'Save Changes', 'Enregistrer les modifications', 'Hifadhi Mabadiliko', 'Enregistrer les modifications', 'Guardar cambios', 'Salvar alterações', '保存更改', 'حفظ التغييرات' ],
			'Save Preferences' => [ 'Save Preferences', 'Save Preferences', 'Enregistrer les préférences', 'Hifadhi Mapendeleo', 'Enregistrer les préférences', 'Guardar preferencias', 'Salvar preferências', '保存偏好设置', 'حفظ التفضيلات' ],
			'Save Profile' => [ 'Save Profile', 'Save Profile', 'Enregistrer le profil', 'Hifadhi Wasifu', 'Enregistrer le profil', 'Guardar perfil', 'Salvar perfil', '保存个人资料', 'حفظ الملف الشخصي' ],
			'Cancel' => [ 'Cancel', 'Cancel', 'Annuler', 'Ghairi', 'Annuler', 'Cancelar', 'Cancelar', '取消', 'إلغاء' ],
			'Close' => [ 'Close', 'Close', 'Fermer', 'Funga', 'Fermer', 'Cerrar', 'Fechar', '关闭', 'إغلاق' ],
			'Back' => [ 'Back', 'Back', 'Retour', 'Nyuma', 'Retour', 'Atrás', 'Voltar', '返回', 'رجوع' ],
			'Next' => [ 'Next', 'Next', 'Suivant', 'Inayofuata', 'Suivant', 'Siguiente', 'Próximo', '下一步', 'التالي' ],
			'Previous' => [ 'Previous', 'Previous', 'Précédent', 'Iliyopita', 'Précédent', 'Anterior', 'Anterior', '上一步', 'السابق' ],
			'Create' => [ 'Create', 'Create', 'Créer', 'Unda', 'Créer', 'Crear', 'Criar', '创建', 'إنشاء' ],
			'Edit' => [ 'Edit', 'Edit', 'Modifier', 'Hariri', 'Modifier', 'Editar', 'Editar', '编辑', 'تعديل' ],
			'Remove' => [ 'Remove', 'Remove', 'Retirer', 'Ondoa', 'Supprimer', 'Eliminar', 'Remover', '移除', 'إزالة' ],
			'Discard' => [ 'Discard', 'Discard', 'Ignorer', 'Tupa', 'Ignorer', 'Descartar', 'Descartar', '丢弃', 'تجاهل' ],
			'Dismiss' => [ 'Dismiss', 'Dismiss', 'Fermer', 'Ondoa', 'Fermer', 'Descartar', 'Dispensar', '关闭', 'إخفاء' ],
			'Retry' => [ 'Retry', 'Retry', 'Réessayer', 'Jaribu tena', 'Réessayer', 'Reintentar', 'Tentar novamente', '重试', 'إعادة المحاولة' ],
			'Try again' => [ 'Try again', 'Try again', 'Réessayer', 'Jaribu tena', 'Réessayer', 'Intentar de nuevo', 'Tentar novamente', '重试', 'حاول مجدداً' ],
			'Refresh' => [ 'Refresh', 'Refresh', 'Actualiser', 'Onyesha upya', 'Actualiser', 'Actualizar', 'Atualizar', '刷新', 'تحديث' ],
			'Resolve' => [ 'Resolve', 'Resolve', 'Résoudre', 'Tatua', 'Résoudre', 'Resolver', 'Resolver', '解决', 'حل' ],
			'Restore' => [ 'Restore', 'Restore', 'Restaurer', 'Rejesha', 'Restaurer', 'Restaurar', 'Restaurar', '恢复', 'استعادة' ],
			'Revoke' => [ 'Revoke', 'Revoke', 'Révoquer', 'Batilisha', 'Révoquer', 'Revocar', 'Revogar', '撤销', 'سحب الصلاحية' ],
			'Copy' => [ 'Copy', 'Copy', 'Copier', 'Nakili', 'Copier', 'Copiar', 'Copiar', '复制', 'نسخ' ],
			'Print' => [ 'Print', 'Print', 'Imprimer', 'Chapisha', 'Imprimer', 'Imprimir', 'Imprimir', '打印', 'طباعة' ],
			'Done' => [ 'Done', 'Done', 'Terminé', 'Imekamilika', 'Terminé', 'Listo', 'Concluído', '完成', 'تم' ],
			'done' => [ 'done', 'done', 'terminé', 'imekamilika', 'terminé', 'listo', 'concluído', '完成', 'تم' ],
			'Saving...' => [ 'Saving...', 'Saving...', 'Enregistrement...', 'Inahifadhi...', 'Enregistrement...', 'Guardando...', 'Salvando...', '正在保存...', 'جارٍ الحفظ...' ],
			'Updating...' => [ 'Updating...', 'Updating...', 'Mise à jour...', 'Inasasisha...', 'Mise à jour...', 'Actualizando...', 'Atualizando...', '正在更新...', 'جارٍ التحديث...' ],
			'Removing...' => [ 'Removing...', 'Removing...', 'Suppression...', 'Inaondoa...', 'Suppression...', 'Eliminando...', 'Removendo...', '正在移除...', 'جارٍ الإزالة...' ],
			'Sending...' => [ 'Sending...', 'Sending...', 'Envoi...', 'Inatuma...', 'Envoi...', 'Enviando...', 'Enviando...', '正在发送...', 'جارٍ الإرسال...' ],
			'Cancelling...' => [ 'Cancelling...', 'Cancelling...', 'Annulation...', 'Inaghairi...', 'Annulation...', 'Cancelando...', 'Cancelando...', '正在取消...', 'جارٍ الإلغاء...' ],
			'Working...' => [ 'Working...', 'Working...', 'Traitement...', 'Inafanya kazi...', 'Traitement en cours...', 'Procesando...', 'Processando...', '正在处理...', 'جارٍ التنفيذ...' ],
			'Loading...' => [ 'Loading...', 'Loading...', 'Chargement...', 'Inapakia...', 'Chargement...', 'Cargando...', 'Carregando...', '正在加载...', 'جارٍ التحميل...' ],
			'Downloading...' => [ 'Downloading...', 'Downloading...', 'Téléchargement...', 'Inapakua...', 'Téléchargement...', 'Descargando...', 'Baixando...', '正在下载...', 'جارٍ التنزيل...' ],
			'Download CSV' => [ 'Download CSV', 'Download CSV', 'Télécharger CSV', 'Pakua CSV', 'Télécharger CSV', 'Descargar CSV', 'Baixar CSV', '下载 CSV', 'تنزيل CSV' ],
			'Download a copy' => [ 'Download a copy', 'Download a copy', 'Télécharger une copie', 'Pakua nakala', 'Télécharger une copie', 'Descargar una copia', 'Baixar uma cópia', '下载副本', 'تنزيل نسخة' ],
			'Export CSV' => [ 'Export CSV', 'Export CSV', 'Exporter CSV', 'Hamisha CSV', 'Exporter CSV', 'Exportar CSV', 'Exportar CSV', '导出 CSV', 'تصدير CSV' ],
			'Action' => [ 'Action', 'Action', 'Action', 'Kitendo', 'Action', 'Acción', 'Ação', '操作', 'إجراء' ],
			'Actions' => [ 'Actions', 'Actions', 'Actions', 'Vitendo', 'Actions', 'Acciones', 'Ações', '操作', 'الإجراءات' ],
			'Active' => [ 'Active', 'Active', 'Actif', 'Inatumika', 'Actif', 'Activo', 'Ativo', '活跃', 'نشط' ],
			'Open' => [ 'Open', 'Open', 'Ouvert', 'Wazi', 'Ouvert', 'Abierto', 'Aberto', '开放', 'مفتوح' ],
			'Load more' => [ 'Load more', 'Load more', 'Charger plus', 'Pakia zaidi', 'Charger plus', 'Cargar más', 'Carregar mais', '加载更多', 'تحميل المزيد' ],
			'Total' => [ 'Total', 'Total', 'Total', 'Jumla', 'Total', 'Total', 'Total', '总计', 'الإجمالي' ],
			'Progress' => [ 'Progress', 'Progress', 'Progression', 'Maendeleo', 'Progression', 'Progreso', 'Progresso', '进度', 'التقدم' ],
			'Person' => [ 'Person', 'Person', 'Personne', 'Mtu', 'Personne', 'Persona', 'Pessoa', '人员', 'الشخص' ],
			'Status' => [ 'Status', 'Status', 'Statut', 'Hali', 'Statut', 'Estado', 'Status', '状态', 'الحالة' ],
			'Status *' => [ 'Status *', 'Status *', 'Statut *', 'Hali *', 'Statut *', 'Estado *', 'Status *', '状态 *', 'الحالة *' ],
			'All Statuses' => [ 'All Statuses', 'All Statuses', 'Tous les statuts', 'Hali Zote', 'Tous les statuts', 'Todos los estados', 'Todos os status', '全部状态', 'جميع الحالات' ],
			'Approval Stage' => [ 'Approval Stage', 'Approval Stage', 'Étape d’approbation', 'Hatua ya Uidhinishaji', 'Étape d’approbation', 'Etapa de aprobación', 'Etapa de aprovação', '审批阶段', 'مرحلة الاعتماد' ],
			'Pending Review' => [ 'Pending Review', 'Pending Review', 'En attente de révision', 'Inasubiri Ukaguzi', 'En attente de révision', 'Pendiente de revisión', 'Pendente de revisão', '待审核', 'قيد المراجعة' ],
			'Approved' => [ 'Approved', 'Approved', 'Approuvé', 'Imeidhinishwa', 'Approuvé', 'Aprobado', 'Aprovado', '已批准', 'معتمد' ],
			'Scheduled' => [ 'Scheduled', 'Scheduled', 'Planifié', 'Imepangwa', 'Planifié', 'Programado', 'Agendado', '已计划', 'مجدول' ],
			'Completed' => [ 'Completed', 'Completed', 'Terminé', 'Imekamilika', 'Terminé', 'Completado', 'Concluído', '已完成', 'مكتمل' ],
			'Halted' => [ 'Halted', 'Halted', 'Interrompu', 'Imesimamishwa', 'Interrompu', 'Detenido', 'Interrompido', '已暂停', 'متوقف' ],
			'Published' => [ 'Published', 'Published', 'Publié', 'Imechapishwa', 'Publié', 'Publicado', 'Publicado', '已发布', 'منشور' ],
			'Draft' => [ 'Draft', 'Draft', 'Brouillon', 'Rasimu', 'Brouillon', 'Borrador', 'Rascunho', '草稿', 'مسودة' ],
			'Type' => [ 'Type', 'Type', 'Type', 'Aina', 'Type', 'Tipo', 'Tipo', '类型', 'النوع' ],
			'Category' => [ 'Category', 'Category', 'Catégorie', 'Kategoria', 'Catégorie', 'Categoría', 'Categoria', '类别', 'الفئة' ],
			'Name' => [ 'Name', 'Name', 'Nom', 'Jina', 'Nom', 'Nombre', 'Nome', '名称', 'الاسم' ],
			'Name *' => [ 'Name *', 'Name *', 'Nom *', 'Jina *', 'Nom *', 'Nombre *', 'Nome *', '名称 *', 'الاسم *' ],
			'First Name *' => [ 'First Name *', 'First Name *', 'Prénom *', 'Jina la Kwanza *', 'Prénom *', 'Nombre *', 'Nome *', '名 *', 'الاسم الأول *' ],
			'Last Name *' => [ 'Last Name *', 'Last Name *', 'Nom de famille *', 'Jina la Mwisho *', 'Nom de famille *', 'Apellido *', 'Sobrenome *', '姓 *', 'اسم العائلة *' ],
			'Email' => [ 'Email', 'Email', 'E-mail', 'Barua pepe', 'E-mail', 'Correo electrónico', 'E-mail', '电子邮箱', 'البريد الإلكتروني' ],
			'Phone Number' => [ 'Phone Number', 'Phone Number', 'Numéro de téléphone', 'Namba ya Simu', 'Numéro de téléphone', 'Número de teléfono', 'Número de telefone', '电话号码', 'رقم الهاتف' ],
			'Country code' => [ 'Country code', 'Country code', 'Indicatif du pays', 'Msimbo wa nchi', 'Indicatif pays', 'Código de país', 'Código do país', '国家代码', 'رمز الدولة' ],
			'Country Code' => [ 'Country Code', 'Country Code', 'Indicatif du pays', 'Msimbo wa Nchi', 'Indicatif pays', 'Código de país', 'Código do país', '国家代码', 'رمز الدولة' ],
			'Language' => [ 'Language', 'Language', 'Langue', 'Lugha', 'Langue', 'Idioma', 'Idioma', '语言', 'اللغة' ],
			'Dates' => [ 'Dates', 'Dates', 'Dates', 'Tarehe', 'Dates', 'Fechas', 'Datas', '日期', 'التواريخ' ],
			'Time' => [ 'Time', 'Time', 'Heure', 'Muda', 'Heure', 'Hora', 'Hora', '时间', 'الوقت' ],
			'Details' => [ 'Details', 'Details', 'Détails', 'Maelezo', 'Détails', 'Detalles', 'Detalhes', '详情', 'التفاصيل' ],
			'Message' => [ 'Message', 'Message', 'Message', 'Ujumbe', 'Message', 'Mensaje', 'Mensagem', '消息', 'الرسالة' ],
			'Required' => [ 'Required', 'Required', 'Obligatoire', 'Inahitajika', 'Requis', 'Obligatorio', 'Obrigatório', '必填', 'مطلوب' ],
			'Choose...' => [ 'Choose...', 'Choose...', 'Choisir...', 'Chagua...', 'Choisir...', 'Elegir...', 'Escolher...', '请选择...', 'اختر...' ],
			'Choose date' => [ 'Choose date', 'Choose date', 'Choisir une date', 'Chagua tarehe', 'Choisir une date', 'Elegir fecha', 'Escolher data', '选择日期', 'اختر التاريخ' ],
			'Today' => [ 'Today', 'Today', 'Aujourd\'hui', 'Leo', 'Aujourd\'hui', 'Hoy', 'Hoje', '今天', 'اليوم' ],
			'My Profile' => [ 'My Profile', 'My Profile', 'Mon profil', 'Wasifu Wangu', 'Mon profil', 'Mi perfil', 'Meu perfil', '我的资料', 'ملفي الشخصي' ],
			'My Profile Sections' => [ 'My Profile Sections', 'My Profile Sections', 'Sections de mon profil', 'Sehemu za Wasifu Wangu', 'Sections du profil', 'Secciones de mi perfil', 'Seções do meu perfil', '个人资料栏目', 'أقسام ملفي الشخصي' ],
			'Profile' => [ 'Profile', 'Profile', 'Profil', 'Wasifu', 'Profil', 'Perfil', 'Perfil', '个人资料', 'الملف الشخصي' ],
			'Account' => [ 'Account', 'Account', 'Compte', 'Akaunti', 'Compte', 'Cuenta', 'Conta', '账户', 'الحساب' ],
			'Account help' => [ 'Account help', 'Account help', 'Aide compte', 'Msaada wa akaunti', 'Aide du compte', 'Ayuda de la cuenta', 'Ajuda da conta', '账户帮助', 'مساعدة الحساب' ],
			'Account menu' => [ 'Account menu', 'Account menu', 'Menu du compte', 'Menyu ya akaunti', 'Menu du compte', 'Menú de cuenta', 'Menu da conta', '账户菜单', 'قائمة الحساب' ],
			'Settings' => [ 'Settings', 'Settings', 'Paramètres', 'Mipangilio', 'Paramètres', 'Configuración', 'Configurações', '设置', 'الإعدادات' ],
			'Settings & Security' => [ 'Settings & Security', 'Settings & Security', 'Paramètres & Sécurité', 'Mipangilio na Usalama', 'Paramètres & Sécurité', 'Configuración y Seguridad', 'Configurações e Segurança', '设置与安全', 'الإعدادات والأمان' ],
			'Notifications' => [ 'Notifications', 'Notifications', 'Notifications', 'Arifa', 'Notifications', 'Notificaciones', 'Notificações', '通知', 'الإشعارات' ],
			'Personal & Contact Details' => [ 'Personal & Contact Details', 'Personal & Contact Details', 'Coordonnées personnelles', 'Taarifa Binafsi na Mawasiliano', 'Coordonnées personnelles', 'Datos personales y de contacto', 'Dados pessoais e de contato', '个人与联系信息', 'البيانات الشخصية وبيانات الاتصال' ],
			'Workspace & Display' => [ 'Workspace & Display', 'Workspace & Display', 'Espace de travail & Affichage', 'Eneo la Kazi na Mwonekano', 'Espace de travail & Affichage', 'Espacio de trabajo y pantalla', 'Espaço de trabalho e exibição', '工作区与显示', 'مساحة العمل والعرض' ],
			'Upload Profile Photo' => [ 'Upload Profile Photo', 'Upload Profile Photo', 'Téléverser une photo de profil', 'Pakia Picha ya Wasifu', 'Téléverser une photo de profil', 'Subir foto de perfil', 'Enviar foto de perfil', '上传头像', 'رفع صورة الملف الشخصي' ],
			'Change Photo' => [ 'Change Photo', 'Change Photo', 'Changer la photo', 'Badilisha Picha', 'Changer la photo', 'Cambiar foto', 'Alterar foto', '更换照片', 'تغيير الصورة' ],
			'The email identifies the account, so it cannot be changed here.' => [ 'The email identifies the account, so it cannot be changed here.', 'The email identifies the account, so it cannot be changed here.', 'L’e-mail identifie le compte et ne peut pas être modifié ici.', 'Barua pepe hutambulisha akaunti, kwa hivyo haiwezi kubadilishwa hapa.', 'L’e-mail identifie le compte et ne peut donc pas être modifié ici.', 'El correo identifica la cuenta, por lo que no puede cambiarse aquí.', 'O e-mail identifica a conta e não pode ser alterado aqui.', '电子邮箱用于识别账户，不能在此处修改。', 'البريد الإلكتروني يحدّد الحساب ولا يمكن تغييره هنا.' ],
			'Keep your ministry profile and phone contact up to date.' => [ 'Keep your ministry profile and phone contact up to date.', 'Keep your ministry profile and phone contact up to date.', 'Gardez votre profil et numéro de téléphone à jour.', 'Tunza wasifu wako na namba ya simu vikiwa vya sasa.', 'Gardez votre profil et votre numéro de téléphone à jour.', 'Mantenga actualizados su perfil ministerial y teléfono.', 'Mantenha seu perfil ministerial e telefone atualizados.', '请及时更新您的事工资料和联系电话。', 'حافظ على تحديث ملفك الخدمي ورقم هاتفك.' ],
			'Choose your default ministry view and preferred theme.' => [ 'Choose your default ministry view and preferred theme.', 'Choose your default ministry view and preferred theme.', 'Choisissez votre vue par défaut et votre thème préféré.', 'Chagua mwonekano wako wa mwanzo na mandhari unayopendelea.', 'Choisissez votre vue par défaut et votre thème préféré.', 'Elija su vista ministerial predeterminada y tema preferido.', 'Escolha sua visualização padrão e tema preferido.', '选择您的默认事工视图和首选主题。', 'اختر عرض الخدمة الافتراضي والمظهر المفضل لديك.' ],
			'Update your personal 4-digit PIN used on every sign-in.' => [ 'Update your personal 4-digit PIN used on every sign-in.', 'Update your personal 4-digit PIN used on every sign-in.', 'Modifiez votre code PIN personnel à 4 chiffres utilisé à chaque connexion.', 'Sasisha PIN yako ya nambari 4 inayotumika kila unapoingia.', 'Modifiez votre code PIN à 4 chiffres utilisé à chaque connexion.', 'Actualice su PIN personal de 4 dígitos usado al iniciar sesión.', 'Atualize seu PIN pessoal de 4 dígitos usado em cada login.', '更新您每次登录使用的个人4位 PIN 码。', 'حدّث رمز PIN الشخصي المكون من 4 أرقام المستخدم عند كل تسجيل دخول.' ],
			'Report a Bug' => [ 'Report a Bug', 'Report a Bug', 'Signaler un bogue', 'Ripoti Hitilafu', 'Signaler un bug', 'Reportar un error', 'Reportar um erro', '报告问题', 'الإبلاغ عن خطأ' ],
			'Submit Bug Report' => [ 'Submit Bug Report', 'Submit Bug Report', 'Envoyer le rapport', 'Tuma Ripoti ya Hitilafu', 'Envoyer le rapport de bug', 'Enviar reporte de error', 'Enviar relatório de erro', '提交问题报告', 'إرسال بلاغ الخطأ' ],
			'Submitting...' => [ 'Submitting...', 'Submitting...', 'Envoi en cours...', 'Inatuma...', 'Envoi en cours...', 'Enviando...', 'Enviando...', '正在提交...', 'جارٍ الإرسال...' ],
			'Describe what happened *' => [ 'Describe what happened *', 'Describe what happened *', 'Décrivez ce qui s’est passé *', 'Eleza kilichotokea *', 'Décrivez ce qui s’est passé *', 'Describa lo sucedido *', 'Descreva o que aconteceu *', '描述发生的问题 *', 'صف ما حدث *' ],
			'Affected Area *' => [ 'Affected Area *', 'Affected Area *', 'Zone concernée *', 'Sehemu Iliyoathiriwa *', 'Zone concernée *', 'Área afectada *', 'Área afetada *', '受影响模块 *', 'القسم المتأثر *' ],
			'Severity *' => [ 'Severity *', 'Severity *', 'Gravité *', 'Ukubwa wa Tatizo *', 'Gravité *', 'Gravedad *', 'Gravidade *', '严重程度 *', 'درجة الخطورة *' ],
			'Explain what you were doing, what happened, and what you expected...' => [ 'Explain what you were doing, what happened, and what you expected...', 'Explain what you were doing, what happened, and what you expected...', 'Expliquez ce que vous faisiez, ce qui s’est passé et ce que vous attendiez...', 'Eleza ulichokuwa ukifanya, kilichotokea, na ulichotarajia...', 'Expliquez ce que vous faisiez, ce qui s’est passé et le résultat attendu...', 'Explique qué estaba haciendo, qué ocurrió y qué esperaba...', 'Explique o que estava fazendo, o que ocorreu e o que esperava...', '请说明您当时正在进行的操作、实际发生的情况以及预期结果...', 'اشرح ما كنت تفعله، وما الذي حدث، وما كنت تتوقعه...' ],
			'Footer could not load' => [ 'Footer could not load', 'Footer could not load', 'Impossible de charger le pied de page', 'Sehemu ya chini haikuweza kupakia', 'Impossible de charger le pied de page', 'No se pudo cargar el pie de página', 'Não foi possível carregar o rodapé', '页脚加载失败', 'تعذر تحميل التذييل' ],
			'Developed by' => [ 'Developed by', 'Developed by', 'Développé par', 'Imetengenezwa na', 'Développé par', 'Desarrollado por', 'Desenvolvido por', '开发团队：', 'تم التطوير بواسطة' ],
			'EE Internal Policies' => [ 'EE Internal Policies', 'EE Internal Policies', 'Politiques internes EE', 'Sera za Ndani za EE', 'Politiques internes EE', 'Políticas internas de EE', 'Políticas internas da EE', 'EE 内部政策', 'السياسات الداخلية لـ EE' ],
			'Internal Governance & Stewardship Standards' => [ 'Internal Governance & Stewardship Standards', 'Internal Governance & Stewardship Standards', 'Normes internes de gouvernance et d’intendance', 'Viwango vya Ndani vya Utawala na Uwakili', 'Normes internes de gouvernance et d’intendance', 'Estándares internos de gobernanza y mayordomía', 'Padrões internos de governança e mordomia', '内部治理与管家职分标准', 'معايير الحوكمة الداخلية والوكالة' ],
			'Policy sections' => [ 'Policy sections', 'Policy sections', 'Sections des politiques', 'Sehemu za sera', 'Sections de politique', 'Secciones de política', 'Seções de política', '政策条款', 'أقسام السياسات' ],
			'Terms, Privacy & Safeguarding' => [ 'Terms, Privacy & Safeguarding', 'Terms, Privacy & Safeguarding', 'Conditions, confidentialité et protection', 'Masharti, Faragha na Ulinzi', 'Conditions, confidentialité et protection', 'Términos, privacidad y protección', 'Termos, privacidade e proteção', '条款、隐私与安全保障', 'الشروط والخصوصية والحماية' ],
			'No records in selected filter window' => [ 'No records in selected filter window', 'No records in selected filter window', 'Aucune fiche dans cette fenêtre de filtre', 'Hakuna rekodi katika kichujio hiki', 'Aucun enregistrement dans cette plage de filtres', 'No hay registros en el filtro seleccionado', 'Nenhum registro na janela de filtro selecionada', '所选筛选范围内无记录', 'لا توجد سجلات ضمن نطاق التصفية المحدد' ],
			'Workshop' => [ 'Workshop', 'Workshop', 'Atelier', 'Warsha', 'Atelier', 'Taller', 'Treinamento', '培训营', 'ورشة عمل' ],
			'workshop' => [ 'workshop', 'workshop', 'atelier', 'warsha', 'atelier', 'taller', 'treinamento', '培训营', 'ورشة عمل' ],
			'workshops' => [ 'workshops', 'workshops', 'ateliers', 'warsha', 'ateliers', 'talleres', 'treinamentos', '培训营', 'ورش عمل' ],
			'Add Workshop' => [ 'Add Workshop', 'Add Workshop', 'Ajouter un atelier', 'Ongeza Warsha', 'Ajouter un atelier', 'Agregar Taller', 'Adicionar Workshop', '添加培训班', 'إضافة ورشة عمل' ],
			'Schedule Workshop' => [ 'Schedule Workshop', 'Schedule Workshop', 'Planifier un atelier', 'Panga Warsha', 'Planifier un atelier', 'Programar taller', 'Agendar workshop', '安排培训营', 'جدولة ورشة عمل' ],
			'Completed Workshops' => [ 'Completed Workshops', 'Completed Workshops', 'Ateliers terminés', 'Warsha Zilizokamilika', 'Ateliers terminés', 'Talleres completados', 'Workshops concluídos', '已完成培训营', 'الورش المكتملة' ],
			'Completed WS' => [ 'Completed WS', 'Completed WS', 'Ateliers term.', 'Warsha Kam.', 'Ateliers term.', 'Talleres comp.', 'Workshops concl.', '已完成', 'الورش المكتملة' ],
			'Workshop Completion Rate' => [ 'Workshop Completion Rate', 'Workshop Completion Rate', 'Taux d’achèvement des ateliers', 'Kiwango cha Kukamilisha Warsha', 'Taux de réalisation des ateliers', 'Tasa de finalización de talleres', 'Taxa de conclusão de workshops', '培训营完成率', 'معدل إتمام الورش' ],
			'View Workshops' => [ 'View Workshops', 'View Workshops', 'Voir les ateliers', 'Tazama Warsha', 'Voir les ateliers', 'Ver talleres', 'Ver workshops', '查看培训营', 'عرض الورش' ],
			'Open Workshops' => [ 'Open Workshops', 'Open Workshops', 'Ateliers ouverts', 'Warsha Wazi', 'Ateliers ouverts', 'Talleres abiertos', 'Workshops abertos', '进行中培训营', 'الورش المفتوحة' ],
			'Implementation' => [ 'Implementation', 'Implementation', 'Implémentation', 'Utekelezaji', 'Implémentation', 'Implementación', 'Implementação', '事工推行', 'التطبيق الميداني' ],
			'Implementation Lifecycle' => [ 'Implementation Lifecycle', 'Implementation Lifecycle', 'Cycle de vie des implémentations', 'Mzunguko wa Utekelezaji', 'Cycle de vie des implémentations', 'Ciclo de implementación', 'Ciclo de implementação', '事工推行周期', 'دورة حياة التطبيق' ],
			'Add Implementation' => [ 'Add Implementation', 'Add Implementation', 'Ajouter une mise en œuvre', 'Ongeza Utekelezaji', 'Ajouter une mise en œuvre', 'Agregar Implementación', 'Adicionar Implementação', '添加教会实施', 'إضافة تطبيق كنسي' ],
			'Schedule Implementation' => [ 'Schedule Implementation', 'Schedule Implementation', 'Planifier une implémentation', 'Panga Utekelezaji', 'Planifier une implémentation', 'Programar implementación', 'Agendar implementação', '安排教会实施', 'جدولة تطبيق كنسي' ],
			'Completed / Graduated' => [ 'Completed / Graduated', 'Completed / Graduated', 'Terminé / Diplômé', 'Imekamilika / Walihitimu', 'Terminé / Diplômé', 'Completado / Graduado', 'Concluído / Graduado', '已完成 / 已结业', 'مكتمل / متخرج' ],
			'New Record' => [ 'New Record', 'New Record', 'Nouvelle fiche', 'Rekodi Mpya', 'Nouvel enregistrement', 'Nuevo registro', 'Novo registro', '新建记录', 'سجل جديد' ],
			'New' => [ 'New', 'New', 'Nouveau', 'Mpya', 'Nouveau', 'Nuevo', 'Novo', '新建', 'جديد' ],
			'Edit Record' => [ 'Edit Record', 'Edit Record', 'Modifier la fiche', 'Hariri Rekodi', 'Modifier l’enregistrement', 'Editar registro', 'Editar registro', '编辑记录', 'تعديل السجل' ],
			'Save Record' => [ 'Save Record', 'Save Record', 'Enregistrer la fiche', 'Hifadhi Rekodi', 'Enregistrer la fiche', 'Guardar registro', 'Salvar registro', '保存记录', 'حفظ السجل' ],
			'Inspect' => [ 'Inspect', 'Inspect', 'Inspecter', 'Kagua', 'Inspecter', 'Inspeccionar', 'Inspecionar', '查看详情', 'معاينة' ],
			'Inspect records' => [ 'Inspect records', 'Inspect records', 'Inspecter les fiches', 'Kagua rekodi', 'Inspecter les fiches', 'Inspeccionar registros', 'Inspecionar registros', '查看记录', 'معاينة السجلات' ],
			'Share Record' => [ 'Share Record', 'Share Record', 'Partager la fiche', 'Shiriki Rekodi', 'Partager la fiche', 'Compartir registro', 'Compartilhar registro', '分享记录', 'مشاركة السجل' ],
			'Record is not in the current view.' => [ 'Record is not in the current view.', 'Record is not in the current view.', 'Cette fiche n’est pas dans la vue actuelle.', 'Rekodi haipo katika mwonekano wa sasa.', 'Cette fiche n’est pas dans la vue actuelle.', 'El registro no está en la vista actual.', 'O registro não está na visualização atual.', '该记录不在当前视图中。', 'السجل غير موجود في العرض الحالي.' ],
			'No create actions are enabled for your current role.' => [ 'No create actions are enabled for your current role.', 'No create actions are enabled for your current role.', 'Aucune action de création n’est activée pour votre rôle.', 'Hakuna hatua za kuunda zilizowezeshwa kwa jukumu lako.', 'Aucune action de création n’est activée pour votre rôle.', 'No hay acciones de creación habilitadas para su rol.', 'Nenhuma ação de criação está habilitada para seu perfil.', '当前角色未启用创建权限。', 'لا توجد صلاحيات إنشاء مفعّلة لدورك الحالي.' ],
			'Classes' => [ 'Classes', 'Classes', 'Classes', 'Madarasa', 'Classes', 'Clases', 'Turmas', '课程班', 'الفصول' ],
			'class' => [ 'class', 'class', 'classe', 'darasa', 'classe', 'clase', 'turma', '班级', 'فصل' ],
			'classes' => [ 'classes', 'classes', 'classes', 'madarasa', 'classes', 'clases', 'turmas', '班级', 'فصول' ],
			'Classes by status' => [ 'Classes by status', 'Classes by status', 'Classes par statut', 'Madarasa kwa hali', 'Classes par statut', 'Clases por estado', 'Turmas por status', '按状态分类的课程班', 'الفصول حسب الحالة' ],
			'Classes past their graduation date' => [ 'Classes past their graduation date', 'Classes past their graduation date', 'Classes ayant dépassé leur date de remise', 'Madarasa yaliyopita tarehe ya kuhitimu', 'Classes ayant dépassé la date de remise de diplôme', 'Clases con fecha de graduación vencida', 'Turmas com data de formatura vencida', '已过结业日期的课程班', 'فصول تجاوزت تاريخ التخرج' ],
			'Launching Classes' => [ 'Launching Classes', 'Launching Classes', 'Lancement de classes', 'Madarasa Yanayoanza', 'Lancement de classes', 'Clases en lanzamiento', 'Turmas em lançamento', '新开课程班', 'الفصول المنطلقة' ],
			'launching classes' => [ 'launching classes', 'launching classes', 'classes lancées', 'madarasa yanayoanza', 'classes lancées', 'clases en lanzamiento', 'turmas em lançamento', '新开课程班', 'فصول منطلقة' ],
			'1 graduation due' => [ '1 graduation due', '1 graduation due', '1 remise de diplôme due', 'Mahafali 1 yanastahili', '1 remise de diplôme prévue', '1 graduación pendiente', '1 formatura pendente', '1 个班级待结业', 'تخرج واحد مستحق' ],
			'graduations due' => [ 'graduations due', 'graduations due', 'remises de diplômes dues', 'mahafali yanayostahili', 'remises de diplômes dues', 'graduaciones pendientes', 'formaturas pendentes', '个班级待结业', 'تخرجات مستحقة' ],
			'Grad.' => [ 'Grad.', 'Grad.', 'Dipl.', 'Wahit.', 'Dipl.', 'Grad.', 'Grad.', '结业', 'تخرج' ],
			'Graduated' => [ 'Graduated', 'Graduated', 'Diplômé', 'Walihitimu', 'Diplômé', 'Graduado', 'Graduado', '已结业', 'متخرج' ],
			'Ongoing' => [ 'Ongoing', 'Ongoing', 'En cours', 'Inaendelea', 'En cours', 'En curso', 'Em andamento', '进行中', 'جارٍ' ],
			'Cancelled' => [ 'Cancelled', 'Cancelled', 'Annulé', 'Imeghairiwa', 'Annulé', 'Cancelado', 'Cancelado', '已取消', 'ملغى' ],
			'Archived' => [ 'Archived', 'Archived', 'Archivé', 'Imehifadhiwa', 'Archivé', 'Archivado', 'Arquivado', '已归档', 'مؤرشف' ],
			'Archive' => [ 'Archive', 'Archive', 'Archiver', 'Hifadhi kwenye kumbukumbu', 'Archiver', 'Archivar', 'Arquivar', '归档', 'أرشفة' ],
			'On schedule' => [ 'On schedule', 'On schedule', 'Dans les temps', 'Kwa wakati', 'Dans les temps', 'A tiempo', 'No prazo', '按计划进行', 'في الموعد' ],
			'WS' => [ 'WS', 'WS', 'AT', 'WS', 'AT', 'TL', 'WS', '培训', 'ورشة' ],
			'Sem.' => [ 'Sem.', 'Sem.', 'Sem.', 'Muh.', 'Sem.', 'Sem.', 'Sem.', '学期', 'فصل' ],
			'Code' => [ 'Code', 'Code', 'Code', 'Msimbo', 'Code', 'Código', 'Código', '代码', 'الرمز' ],
			'Code & Type' => [ 'Code & Type', 'Code & Type', 'Code & Type', 'Msimbo na Aina', 'Code & Type', 'Código y tipo', 'Código e tipo', '代码与类型', 'الرمز والنوع' ],
			'Event Code' => [ 'Event Code', 'Event Code', 'Code de l’événement', 'Msimbo wa Tukio', 'Code de l’événement', 'Código del evento', 'Código do evento', '活动代码', 'رمز الفعالية' ],
			'Host Church & Location' => [ 'Host Church & Location', 'Host Church & Location', 'Église hôte & Lieu', 'Kanisa Mwenyeji na Eneo', 'Église hôte & Lieu', 'Iglesia anfitriona y ubicación', 'Igreja anfitriã e local', '主办教会与地点', 'الكنيسة المستضيفة والموقع' ],
			'Church, City, or Community' => [ 'Church, City, or Community', 'Church, City, or Community', 'Église, ville ou communauté', 'Kanisa, Mji au Jamii', 'Église, ville ou communauté', 'Iglesia, ciudad o comunidad', 'Igreja, cidade ou comunidade', '教会、城市或社区', 'الكنيسة أو المدينة أو المجتمع' ],
			'Venue / City' => [ 'Venue / City', 'Venue / City', 'Lieu / Ville', 'Ukumbi / Mji', 'Lieu / Ville', 'Lugar / Ciudad', 'Local / Cidade', '场地 / 城市', 'المكان / المدينة' ],
			'Location' => [ 'Location', 'Location', 'Lieu', 'Eneo', 'Lieu', 'Ubicación', 'Localização', '地点', 'الموقع' ],
			'Coordinator' => [ 'Coordinator', 'Coordinator', 'Coordinateur', 'Mratibu', 'Coordinateur', 'Coordinador', 'Coordenador', '协调员', 'المنسق' ],
			'Local Coordinator:' => [ 'Local Coordinator:', 'Local Coordinator:', 'Coordinateur local :', 'Mratibu wa Eneo:', 'Coordinateur local :', 'Coordinador local:', 'Coordenador local:', '当地协调员：', 'المنسق المحلي:' ],
			'Local Church' => [ 'Local Church', 'Local Church', 'Église locale', 'Kanisa la Mtaa', 'Église locale', 'Iglesia local', 'Igreja local', '地方教会', 'الكنيسة المحلية' ],
			'Churches' => [ 'Churches', 'Churches', 'Églises', 'Makanisa', 'Églises', 'Iglesias', 'Igrejas', '教会', 'الكنائس' ],
			'Churches Impl.' => [ 'Churches Impl.', 'Churches Impl.', 'Églises impl.', 'Makanisa Yanayotekeleza', 'Églises impl.', 'Iglesias impl.', 'Igrejas impl.', '实施教会', 'كنائس مطبّقة' ],
			'Churches Trained' => [ 'Churches Trained', 'Churches Trained', 'Églises formées', 'Makanisa Yaliyofunzwa', 'Églises formées', 'Iglesias capacitadas', 'Igrejas capacitadas', '受训教会', 'الكنائس المدرَّبة' ],
			'Churches trained vs. launching classes' => [ 'Churches trained vs. launching classes', 'Churches trained vs. launching classes', 'Églises formées vs lancement de classes', 'Makanisa yaliyofunzwa dhidi ya madarasa yanayoanza', 'Églises formées vs classes lancées', 'Iglesias capacitadas vs. clases iniciadas', 'Igrejas capacitadas vs. turmas iniciadas', '受训教会与新开课程对比', 'الكنائس المدرّبة مقابل الفصول المنطلقة' ],
			'Active Churches' => [ 'Active Churches', 'Active Churches', 'Églises actives', 'Makanisa Hai', 'Églises actives', 'Iglesias activas', 'Igrejas ativas', '活跃教会', 'الكنائس النشطة' ],
			'360° Local Church Profile' => [ '360° Local Church Profile', '360° Local Church Profile', 'Profil complet de l’église locale', 'Wasifu Kamili wa Kanisa la Mtaa', 'Profil 360° de l’église locale', 'Perfil 360° de iglesia local', 'Perfil 360° da igreja local', '地方教会全景档案', 'الملف الشامل للكنيسة المحلية' ],
			'No workshops or implementations linked to this church yet.' => [ 'No workshops or implementations linked to this church yet.', 'No workshops or implementations linked to this church yet.', 'Aucun atelier ou implémentation lié à cette église.', 'Hakuna warsha au utekelezaji uliounganishwa na kanisa hili bado.', 'Aucun atelier ni aucune implémentation liés à cette église.', 'Aún no hay talleres ni implementaciones vinculados a esta iglesia.', 'Nenhum workshop ou implementação vinculado a esta igreja ainda.', '尚无与该教会关联的培训营或实施记录。', 'لا توجد ورش أو تطبيقات مرتبطة بهذه الكنيسة بعد.' ],
			'Mark them Completed to count the people trained.' => [ 'Mark them Completed to count the people trained.', 'Mark them Completed to count the people trained.', 'Marquez-les comme Terminés pour compter les personnes formées.', 'Ziweke kuwa Zimekamilika ili kuhesabu waliofunzwa.', 'Marquez-les comme Terminés pour comptabiliser les personnes formées.', 'Márquelos como Completados para contar a los capacitados.', 'Marque-os como Concluídos para contabilizar os treinados.', '将其标记为“已完成”即可计入受训人数。', 'حدّدها كمكتملة لاحتساب عدد المتدربين.' ],
			'Apply first language to all' => [ 'Apply first language to all', 'Apply first language to all', 'Appliquer la première langue à tous', 'Tumia lugha ya kwanza kwa wote', 'Appliquer la première langue à tous', 'Aplicar el primer idioma a todos', 'Aplicar o primeiro idioma a todos', '将第一种语言应用到全部', 'تطبيق اللغة الأولى على الجميع' ],
			'Training Program' => [ 'Training Program', 'Training Program', 'Programme de formation', 'Programu ya Mafunzo', 'Programme de formation', 'Programa de capacitación', 'Programa de treinamento', '培训项目', 'البرنامج التدريبي' ],
			'EE Training Program' => [ 'EE Training Program', 'EE Training Program', 'Programme de formation EE', 'Programu ya Mafunzo ya EE', 'Programme de formation EE', 'Programa de capacitación EE', 'Programa de treinamento EE', 'EE 培训项目', 'برنامج تدريب EE' ],
			'EE Training Program (Optional)' => [ 'EE Training Program (Optional)', 'EE Training Program (Optional)', 'Programme de formation EE (Optionnel)', 'Programu ya Mafunzo ya EE (Si lazima)', 'Programme de formation EE (Optionnel)', 'Programa de capacitación EE (Opcional)', 'Programa de treinamento EE (Opcional)', 'EE 培训项目（可选）', 'برنامج تدريب EE (اختياري)' ],
			'Offered Programs' => [ 'Offered Programs', 'Offered Programs', 'Programmes offerts', 'Programu Zinazotolewa', 'Programmes proposés', 'Programas ofrecidos', 'Programas oferecidos', '已开设项目', 'البرامج المقدمة' ],
			'Offered Training Programs' => [ 'Offered Training Programs', 'Offered Training Programs', 'Programmes de formation offerts', 'Programu za Mafunzo Zinazotolewa', 'Programmes de formation proposés', 'Programas de capacitación ofrecidos', 'Programas de treinamento oferecidos', '开设的培训项目', 'برامج التدريب المقدمة' ],
			'Offered' => [ 'Offered', 'Offered', 'Offert', 'Inatolewa', 'Proposé', 'Ofrecido', 'Oferecido', '已开设', 'مقدّم' ],
			'Not Offered' => [ 'Not Offered', 'Not Offered', 'Non offert', 'Haitolewi', 'Non proposé', 'No ofrecido', 'Não oferecido', '未开设', 'غير مقدّم' ],
			'No training programs available for this nation yet.' => [ 'No training programs available for this nation yet.', 'No training programs available for this nation yet.', 'Aucun programme disponible pour cette nation.', 'Hakuna programu za mafunzo zinazopatikana kwa taifa hili bado.', 'Aucun programme de formation disponible pour cette nation.', 'Aún no hay programas disponibles para esta nación.', 'Nenhum programa disponível para esta nação ainda.', '该国家暂无可用培训项目。', 'لا توجد برامج تدريبية متاحة لهذه الدولة بعد.' ],
			'No training programs configured.' => [ 'No training programs configured.', 'No training programs configured.', 'Aucun programme configuré.', 'Hakuna programu za mafunzo zilizosanidiwa.', 'Aucun programme configuré.', 'No hay programas configurados.', 'Nenhum programa configurado.', '尚未配置培训项目。', 'لم يتم إعداد أي برامج تدريبية.' ],
			'Loading available training programs. Please refresh if this list remains empty.' => [ 'Loading available training programs. Please refresh if this list remains empty.', 'Loading available training programs. Please refresh if this list remains empty.', 'Chargement des programmes disponibles. Actualisez si la liste reste vide.', 'Inapakia programu zinazopatikana. Tafadhali onyesha upya kama orodha ni tupu.', 'Chargement des programmes disponibles. Actualisez si la liste reste vide.', 'Cargando programas disponibles. Actualice si la lista permanece vacía.', 'Carregando programas disponíveis. Atualize se a lista continuar vazia.', '正在加载可用培训项目；若列表仍为空请刷新。', 'جارٍ تحميل البرامج التدريبية المتاحة. يرجى التحديث إذا بقيت القائمة فارغة.' ],
			'View Only' => [ 'View Only', 'View Only', 'Lecture seule', 'Kuona Tu', 'Lecture seule', 'Solo lectura', 'Somente leitura', '仅查看', 'للعرض فقط' ],
			'View Only — You can inspect offered training programs across jurisdictions. Only National Directors, National Communications Coordinators, or System Administrators can make changes.' => [ 'View Only — You can inspect offered training programs across jurisdictions. Only National Directors, National Communications Coordinators, or System Administrators can make changes.', 'View Only — You can inspect offered training programs across jurisdictions. Only National Directors, National Communications Coordinators, or System Administrators can make changes.', 'Lecture seule — Vous pouvez consulter les programmes offerts. Seuls les Directeurs Nationaux, Coordinateurs de Communication ou Administrateurs peuvent modifier.', 'Kuona Tu — Unaweza kukagua programu katika kanda mbalimbali. Wakurugenzi wa Taifa, Waratibu wa Mawasiliano au Wasimamizi pekee wanaweza kubadilisha.', 'Lecture seule — Vous pouvez consulter les programmes proposés. Seuls les directeurs nationaux, coordinateurs ou administrateurs peuvent modifier.', 'Solo lectura — Puede inspeccionar los programas ofrecidos. Solo Directores Nacionales, Coordinadores o Administradores pueden realizar cambios.', 'Somente leitura — Você pode visualizar os programas oferecidos. Apenas Diretores Nacionais, Coordenadores ou Administradores podem alterar.', '仅查看 — 您可浏览各辖区开设的项目；仅国家主任、国家传播协调员或系统管理员可修改。', 'للعرض فقط — يمكنك استعراض البرامج المقدمة، ويقتصر التعديل على المديرين الوطنيين ومنسقي الإعلام ومسؤولي النظام.' ],
			'EE Story Studio' => [ 'EE Story Studio', 'EE Story Studio', 'Studio de Témoignages EE', 'Studio ya Shuhuda za EE', 'Studio de Témoignages EE', 'Estudio de Testimonios EE', 'Estúdio de Testemunhos EE', 'EE 见证工作室', 'استوديو قصص EE' ],
			'EE Story Coaching' => [ 'EE Story Coaching', 'EE Story Coaching', 'Coaching Témoignages EE', 'Mwongozo wa Shuhuda za EE', 'Coaching Témoignages EE', 'Guía de Testimonios EE', 'Mentoria de Testemunhos EE', 'EE 见证辅导', 'تدريب قصص EE' ],
			'EE STORY COACHING' => [ 'EE STORY COACHING', 'EE STORY COACHING', 'COACHING TÉMOIGNAGES EE', 'MWONGOZO WA SHUHUDA ZA EE', 'COACHING TÉMOIGNAGES EE', 'GUÍA DE TESTIMONIOS EE', 'MENTORIA DE TESTEMUNHOS EE', 'EE 见证辅导', 'تدريب قصص EE' ],
			'Story Studio' => [ 'Story Studio', 'Story Studio', 'Studio de témoignages', 'Studio ya Shuhuda', 'Studio de témoignages', 'Estudio de testimonios', 'Estúdio de testemunhos', '见证工作室', 'استوديو القصص' ],
			'New Field Story' => [ 'New Field Story', 'New Field Story', 'Nouveau témoignage de terrain', 'Ushuhuda Mpya wa Shambani', 'Nouveau témoignage de terrain', 'Nuevo testimonio de campo', 'Novo testemunho de campo', '新建一线见证', 'قصة ميدانية جديدة' ],
			'Edit Field Story' => [ 'Edit Field Story', 'Edit Field Story', 'Modifier le témoignage', 'Hariri Ushuhuda wa Shambani', 'Modifier le témoignage', 'Editar testimonio de campo', 'Editar testemunho de campo', '编辑一线见证', 'تعديل القصة الميدانية' ],
			'New story' => [ 'New story', 'New story', 'Nouveau témoignage', 'Ushuhuda mpya', 'Nouveau récit', 'Nuevo testimonio', 'Novo testemunho', '新建见证', 'قصة جديدة' ],
			'Add another story' => [ 'Add another story', 'Add another story', 'Ajouter un autre témoignage', 'Ongeza ushuhuda mwingine', 'Ajouter un autre récit', 'Agregar otro testimonio', 'Adicionar outro testemunho', '添加另一篇见证', 'إضافة شهادة أخرى' ],
			'Cancel new story' => [ 'Cancel new story', 'Cancel new story', 'Annuler le nouveau témoignage', 'Ghairi ushuhuda mpya', 'Annuler le nouveau récit', 'Cancelar nuevo testimonio', 'Cancelar novo testemunho', '取消新建见证', 'إلغاء القصة الجديدة' ],
			'Save Story' => [ 'Save Story', 'Save Story', 'Enregistrer le témoignage', 'Hifadhi Ushuhuda', 'Enregistrer le récit', 'Guardar testimonio', 'Salvar testemunho', '保存见证', 'حفظ القصة' ],
			'Publish Story' => [ 'Publish Story', 'Publish Story', 'Publier le témoignage', 'Chapisha Ushuhuda', 'Publier le récit', 'Publicar testimonio', 'Publicar testemunho', '发布见证', 'نشر القصة' ],
			'Save Draft' => [ 'Save Draft', 'Save Draft', 'Enregistrer le brouillon', 'Hifadhi Rasimu', 'Enregistrer le brouillon', 'Guardar borrador', 'Salvar rascunho', '保存草稿', 'حفظ المسودة' ],
			'Restore Draft' => [ 'Restore Draft', 'Restore Draft', 'Restaurer le brouillon', 'Rejesha Rasimu', 'Restaurer le brouillon', 'Restaurar borrador', 'Restaurar rascunho', '恢复草稿', 'استعادة المسودة' ],
			'You have an unsaved field story draft from an earlier session.' => [ 'You have an unsaved field story draft from an earlier session.', 'You have an unsaved field story draft from an earlier session.', 'Vous avez un brouillon de témoignage non enregistré.', 'Una rasimu ya ushuhuda ambayo haijahifadhiwa kutoka kikao kilichopita.', 'Vous avez un brouillon de récit non enregistré d’une session précédente.', 'Tiene un borrador de testimonio sin guardar de una sesión anterior.', 'Você tem um rascunho de testemunho não salvo de uma sessão anterior.', '您有一份上次会话未保存的见证草稿。', 'لديك مسودة قصة ميدانية غير محفوظة من جلسة سابقة.' ],
			'EE Field Storytelling Playbook' => [ 'EE Field Storytelling Playbook', 'EE Field Storytelling Playbook', 'Guide pratique des témoignages EE', 'Mwongozo wa Kuandika Shuhuda za EE', 'Guide pratique des témoignages EE', 'Manual de testimonios de campo EE', 'Manual de testemunhos de campo EE', 'EE 一线见证采写手册', 'دليل سرد القصص الميدانية لـ EE' ],
			'Field Storytelling Guide' => [ 'Field Storytelling Guide', 'Field Storytelling Guide', 'Guide de narration de terrain', 'Mwongozo wa Shuhuda za Shambani', 'Guide de récit de terrain', 'Guía de testimonios de campo', 'Guia de testemunhos de campo', '一线见证采写指南', 'دليل سرد القصص الميدانية' ],
			'Browse all 30 EE field guides' => [ 'Browse all 30 EE field guides', 'Browse all 30 EE field guides', 'Parcourir les 30 guides pratiques EE', 'Vinjari miongozo yote 30 ya EE', 'Parcourir les 30 guides de terrain EE', 'Explorar las 30 guías de campo EE', 'Explorar todos os 30 guias de campo EE', '浏览全部 30 篇 EE 采写指南', 'استعراض جميع الأدلة الميدانية الـ 30 لـ EE' ],
			'No storytelling guides match your search.' => [ 'No storytelling guides match your search.', 'No storytelling guides match your search.', 'Aucun guide ne correspond à votre recherche.', 'Hakuna miongozo inayolingana na utafutaji wako.', 'Aucun guide ne correspond à votre recherche.', 'Ninguna guía coincide con su búsqueda.', 'Nenhum guia corresponde à sua pesquisa.', '没有匹配您搜索的采写指南。', 'لا توجد أدلة قصص مطابقة لبحثك.' ],
			'Close Guide' => [ 'Close Guide', 'Close Guide', 'Fermer le guide', 'Funga Mwongozo', 'Fermer le guide', 'Cerrar guía', 'Fechar guia', '关闭指南', 'إغلاق الدليل' ],
			'Next coaching guide' => [ 'Next coaching guide', 'Next coaching guide', 'Guide suivant', 'Mwongozo unaofuata', 'Guide suivant', 'Siguiente guía', 'Próximo guia', '下一篇指南', 'الدليل التالي' ],
			'Previous coaching guide' => [ 'Previous coaching guide', 'Previous coaching guide', 'Guide précédent', 'Mwongozo uliopita', 'Guide précédent', 'Guía anterior', 'Guia anterior', '上一篇指南', 'الدليل السابق' ],
			'Playbook pillars' => [ 'Playbook pillars', 'Playbook pillars', 'Piliers du guide', 'Nguzo za mwongozo', 'Piliers du guide', 'Pilares del manual', 'Pilares do manual', '手册核心支柱', 'ركائز الدليل' ],
			'Story coaching pillars' => [ 'Story coaching pillars', 'Story coaching pillars', 'Piliers du coaching témoignage', 'Nguzo za mwongozo wa shuhuda', 'Piliers du coaching récit', 'Pilares de orientación de testimonios', 'Pilares de mentoria de testemunhos', '见证辅导支柱', 'ركائز تدريب القصص' ],
			'Select any question below to reveal its visual guide, EE coaching insight, and practical field DO / AVOID checklist.' => [ 'Select any question below to reveal its visual guide, EE coaching insight, and practical field DO / AVOID checklist.', 'Select any question below to reveal its visual guide, EE coaching insight, and practical field DO / AVOID checklist.', 'Sélectionnez une question ci-dessous pour afficher le guide visuel et la liste À FAIRE / À ÉVITER.', 'Chagua swali lolote hapa chini kuona mwongozo, maarifa ya EE na orodha ya FANYA / EPUKA.', 'Sélectionnez une question ci-dessous pour afficher le guide visuel et les conseils À FAIRE / À ÉVITER.', 'Seleccione cualquier pregunta para ver su guía visual y lista práctica de HACER / EVITAR.', 'Selecione qualquer pergunta abaixo para ver o guia visual e a lista FAZER / EVITAR.', '选择下方任意问题，查看图解指南、EE 辅导要点及实地“建议 / 避免”清单。', 'اختر أي سؤال أدناه لعرض الدليل المرئي ونصائح EE وقائمة افعل / تجنب العملية.' ],
			'Spotlight' => [ 'Spotlight', 'Spotlight', 'À la une', 'Angazio', 'À la une', 'Destacado', 'Destaque', '精选', 'إضاءة' ],
			'Spotting EE Stories' => [ 'Spotting EE Stories', 'Spotting EE Stories', 'Repérer les témoignages', 'Kutambua Shuhuda za EE', 'Repérer les témoignages', 'Identificar Testimonios EE', 'Identificar Histórias EE', '发掘 EE 见证', 'اكتشاف قصص EE' ],
			'Asking Questions' => [ 'Asking Questions', 'Asking Questions', 'Poser les bonnes questions', 'Kuuliza Maswali Sahihi', 'Poser les bonnes questions', 'Hacer Buenas Preguntas', 'Fazer Boas Perguntas', '提出好问题', 'طرح الأسئلة الصحيحة' ],
			'Authentic Writing' => [ 'Authentic Writing', 'Authentic Writing', 'Écriture authentique', 'Uandishi Halisi', 'Écriture authentique', 'Escritura Auténtica', 'Escrita Autêntica', '真实书写', 'كتابة أصيلة' ],
			'Phone Photos' => [ 'Phone Photos', 'Phone Photos', 'Photos téléphone', 'Picha za Simu', 'Photos smartphone', 'Fotos con Teléfono', 'Fotos no Celular', '手机摄影', 'تصوير بالهاتف' ],
			'Phone Video' => [ 'Phone Video', 'Phone Video', 'Vidéo téléphone', 'Video za Simu', 'Vidéo smartphone', 'Video con Teléfono', 'Vídeo no Celular', '手机视频', 'فيديو بالهاتف' ],
			'Consent' => [ 'Consent', 'Consent', 'Consentement', 'Ruhusa', 'Consentement', 'Permiso', 'Permissão', '授权同意', 'الموافقة' ],
			'Consent Guide' => [ 'Consent Guide', 'Consent Guide', 'Guide de consentement', 'Mwongozo wa Ruhusa', 'Guide du consentement', 'Guía de consentimiento', 'Guia de consentimento', '授权同意指南', 'دليل الموافقة' ],
			'Do' => [ 'Do', 'Do', 'À faire', 'Fanya', 'À faire', 'Hacer', 'Fazer', '建议', 'افعل' ],
			'Avoid' => [ 'Avoid', 'Avoid', 'À éviter', 'Epuka', 'À éviter', 'Evitar', 'Evitar', '避免', 'تجنب' ],
			'Story Category' => [ 'Story Category', 'Story Category', 'Catégorie de témoignage', 'Aina ya Ushuhuda', 'Catégorie du récit', 'Categoría del testimonio', 'Categoria do testemunho', '见证类别', 'فئة القصة' ],
			'Story Completeness' => [ 'Story Completeness', 'Story Completeness', 'Complétude des témoignages', 'Ukamilifu wa Shuhuda', 'Complétude des récits', 'Integridad de testimonios', 'Completude dos testemunhos', '见证完整度', 'اكتمال القصة' ],
			'Story Context' => [ 'Story Context', 'Story Context', 'Contexte du témoignage', 'Muktadha wa Ushuhuda', 'Contexte du récit', 'Contexto del testimonio', 'Contexto do testemunho', '见证背景', 'سياق القصة' ],
			'Story coverage' => [ 'Story coverage', 'Story coverage', 'Couverture en témoignages', 'Upatikanaji wa shuhuda', 'Couverture en récits', 'Cobertura de testimonios', 'Cobertura de testemunhos', '见证覆盖率', 'تغطية القصص' ],
			'Story coverage details' => [ 'Story coverage details', 'Story coverage details', 'Détails de couverture des témoignages', 'Maelezo ya upatikanaji wa shuhuda', 'Détails de couverture des récits', 'Detalles de cobertura de testimonios', 'Detalhes de cobertura de testemunhos', '见证覆盖详情', 'تفاصيل تغطية القصص' ],
			'Story coverage summary' => [ 'Story coverage summary', 'Story coverage summary', 'Résumé de couverture des témoignages', 'Muhtasari wa upatikanaji wa shuhuda', 'Résumé de couverture des récits', 'Resumen de cobertura de testimonios', 'Resumo de cobertura de testemunhos', '见证覆盖汇总', 'ملخص تغطية القصص' ],
			'Toggle story coverage details' => [ 'Toggle story coverage details', 'Toggle story coverage details', 'Afficher/masquer les détails de couverture', 'Geuza maelezo ya shuhuda', 'Afficher/masquer les détails de couverture', 'Alternar detalles de cobertura', 'Alternar detalhes de cobertura', '切换见证覆盖详情', 'إظهار أو إخفاء تفاصيل تغطية القصص' ],
			'Story Date' => [ 'Story Date', 'Story Date', 'Date du témoignage', 'Tarehe ya Ushuhuda', 'Date du récit', 'Fecha del testimonio', 'Data do testemunho', '见证日期', 'تاريخ القصة' ],
			'Story Tracker' => [ 'Story Tracker', 'Story Tracker', 'Suivi des témoignages', 'Kifuatiliaji cha Shuhuda', 'Suivi des récits', 'Seguimiento de testimonios', 'Rastreador de testemunhos', '见证追踪', 'متابع القصص' ],
			'Story type' => [ 'Story type', 'Story type', 'Type de témoignage', 'Aina ya ushuhuda', 'Type de récit', 'Tipo de testimonio', 'Tipo de testemunho', '见证类型', 'نوع القصة' ],
			'Open implementation stories' => [ 'Open implementation stories', 'Open implementation stories', 'Ouvrir les témoignages d’implémentation', 'Fungua shuhuda za utekelezaji', 'Ouvrir les récits d’implémentation', 'Abrir testimonios de implementación', 'Abrir testemunhos de implementação', '查看实施见证', 'فتح قصص التطبيق' ],
			'Open workshop stories' => [ 'Open workshop stories', 'Open workshop stories', 'Ouvrir les témoignages d’atelier', 'Fungua shuhuda za warsha', 'Ouvrir les récits d’atelier', 'Abrir testimonios de taller', 'Abrir testemunhos de workshop', '查看培训见证', 'فتح قصص الورش' ],
			'Show stories' => [ 'Show stories', 'Show stories', 'Afficher les témoignages', 'Onyesha shuhuda', 'Afficher les récits', 'Mostrar testimonios', 'Mostrar testemunhos', '显示见证', 'عرض القصص' ],
			'Hide stories' => [ 'Hide stories', 'Hide stories', 'Masquer les témoignages', 'Ficha shuhuda', 'Masquer les récits', 'Ocultar testimonios', 'Ocultar testemunhos', '隐藏见证', 'إخفاء القصص' ],
			'View stories' => [ 'View stories', 'View stories', 'Voir les témoignages', 'Tazama shuhuda', 'Voir les récits', 'Ver testimonios', 'Ver testemunhos', '查看见证', 'عرض القصص' ],
			'Auto-compressed for fast upload' => [ 'Auto-compressed for fast upload', 'Auto-compressed for fast upload', 'Compressé automatiquement pour un envoi rapide', 'Imebanwa kiotomatiki kwa upakiaji wa haraka', 'Compressé automatiquement pour un envoi rapide', 'Comprimido automáticamente para carga rápida', 'Comprimido automaticamente para envio rápido', '自动压缩以便快速上传', 'مضغوط تلقائياً لسرعة الرفع' ],
			'All Events' => [ 'All Events', 'All Events', 'Tous les événements', 'Matukio Yote', 'Tous les événements', 'Todos los eventos', 'Todos os eventos', '全部活动', 'جميع الفعاليات' ],
			'Pinned Events' => [ 'Pinned Events', 'Pinned Events', 'Événements épinglés', 'Matukio Maalum', 'Événements épinglés', 'Eventos fijados', 'Eventos fixados', '置顶活动', 'الفعاليات المثبتة' ],
			'Upcoming Events' => [ 'Upcoming Events', 'Upcoming Events', 'Événements à venir', 'Matukio Yajayo', 'Événements à venir', 'Próximos eventos', 'Próximos eventos', '近期活动', 'الفعاليات القادمة' ],
			'Upcoming & Ongoing' => [ 'Upcoming & Ongoing', 'Upcoming & Ongoing', 'À venir & En cours', 'Yajayo na Yanayoendelea', 'À venir & En cours', 'Próximos y en curso', 'Próximos e em andamento', '即将开始与进行中', 'القادمة والجارية' ],
			'Month' => [ 'Month', 'Month', 'Mois', 'Mwezi', 'Mois', 'Mes', 'Mês', '月', 'الشهر' ],
			'Month View' => [ 'Month View', 'Month View', 'Vue mensuelle', 'Mwonekano wa Mwezi', 'Vue mensuelle', 'Vista mensual', 'Visão mensal', '月视图', 'عرض شهري' ],
			'Week' => [ 'Week', 'Week', 'Semaine', 'Wiki', 'Semaine', 'Semana', 'Semana', '周', 'الأسبوع' ],
			'Week View' => [ 'Week View', 'Week View', 'Vue hebdomadaire', 'Mwonekano wa Wiki', 'Vue hebdomadaire', 'Vista semanal', 'Visão semanal', '周视图', 'عرض أسبوعي' ],
			'Agenda' => [ 'Agenda', 'Agenda', 'Agenda', 'Ratiba', 'Agenda', 'Agenda', 'Agenda', '日程', 'الجدول' ],
			'Agenda List' => [ 'Agenda List', 'Agenda List', 'Liste agenda', 'Orodha ya Ratiba', 'Liste agenda', 'Lista de agenda', 'Lista de agenda', '日程列表', 'قائمة الجدول' ],
			'List' => [ 'List', 'List', 'Liste', 'Orodha', 'Liste', 'Lista', 'Lista', '列表', 'قائمة' ],
			'Carousel' => [ 'Carousel', 'Carousel', 'Carrousel', 'Mzunguko', 'Carrousel', 'Carrusel', 'Carrossel', '轮播', 'عرض شرائح' ],
			'Calendar View Mode' => [ 'Calendar View Mode', 'Calendar View Mode', 'Mode d’affichage du calendrier', 'Mwonekano wa Kalenda', 'Mode d’affichage du calendrier', 'Modo de vista del calendario', 'Modo de visualização do calendário', '日历视图模式', 'نمط عرض التقويم' ],
			'Events Layout Mode' => [ 'Events Layout Mode', 'Events Layout Mode', 'Disposition des événements', 'Mpangilio wa Matukio', 'Disposition des événements', 'Diseño de eventos', 'Layout de eventos', '活动布局模式', 'تخطيط الفعاليات' ],
			'Add Event' => [ 'Add Event', 'Add Event', 'Ajouter un événement', 'Ongeza Tukio', 'Ajouter un événement', 'Agregar evento', 'Adicionar evento', '添加活动', 'إضافة فعالية' ],
			'Pin Event' => [ 'Pin Event', 'Pin Event', 'Épingler un événement', 'Bandika Tukio', 'Épingler un événement', 'Fijar evento', 'Fixar evento', '置顶活动', 'تثبيت فعالية' ],
			'Pin to Schedule' => [ 'Pin to Schedule', 'Pin to Schedule', 'Épingler au calendrier', 'Bandika kwenye Ratiba', 'Épingler au planning', 'Fijar en la agenda', 'Fixar na agenda', '固定到日程', 'تثبيت في الجدول' ],
			'Pin Upcoming Event' => [ 'Pin Upcoming Event', 'Pin Upcoming Event', 'Épingler un événement à venir', 'Bandika Tukio Linalokuja', 'Épingler un événement à venir', 'Fijar próximo evento', 'Fixar próximo evento', '置顶近期活动', 'تثبيت فعالية قادمة' ],
			'Pinning...' => [ 'Pinning...', 'Pinning...', 'Épinglage...', 'Inabandika...', 'Épinglage...', 'Fijando...', 'Fixando...', '正在置顶...', 'جارٍ التثبيت...' ],
			'Event Title *' => [ 'Event Title *', 'Event Title *', 'Titre de l’événement *', 'Kichwa cha Tukio *', 'Titre de l’événement *', 'Título del evento *', 'Título do evento *', '活动标题 *', 'عنوان الفعالية *' ],
			'Event Details' => [ 'Event Details', 'Event Details', 'Détails de l’événement', 'Maelezo ya Tukio', 'Détails de l’événement', 'Detalles del evento', 'Detalhes do evento', '活动详情', 'تفاصيل الفعالية' ],
			'Event type' => [ 'Event type', 'Event type', 'Type d’événement', 'Aina ya tukio', 'Type d’événement', 'Tipo de evento', 'Tipo de evento', '活动类型', 'نوع الفعالية' ],
			'Start Date *' => [ 'Start Date *', 'Start Date *', 'Date de début *', 'Tarehe ya Kuanza *', 'Date de début *', 'Fecha de inicio *', 'Data de início *', '开始日期 *', 'تاريخ البدء *' ],
			'End Date' => [ 'End Date', 'End Date', 'Date de fin', 'Tarehe ya Mwisho', 'Date de fin', 'Fecha de fin', 'Data de término', '结束日期', 'تاريخ الانتهاء' ],
			'Next month' => [ 'Next month', 'Next month', 'Mois suivant', 'Mwezi ujao', 'Mois suivant', 'Mes siguiente', 'Próximo mês', '下个月', 'الشهر التالي' ],
			'Previous month' => [ 'Previous month', 'Previous month', 'Mois précédent', 'Mwezi uliopita', 'Mois précédent', 'Mes anterior', 'Mês anterior', '上个月', 'الشهر السابق' ],
			'No events match these filters.' => [ 'No events match these filters.', 'No events match these filters.', 'Aucun événement ne correspond à ces filtres.', 'Hakuna matukio yanayolingana na vichujio hivi.', 'Aucun événement ne correspond à ces filtres.', 'Ningún evento coincide con estos filtros.', 'Nenhum evento corresponde a estes filtros.', '没有符合当前筛选条件的活动。', 'لا توجد فعاليات تطابق هذه الفلاتر.' ],
			'event' => [ 'event', 'event', 'événement', 'tukio', 'événement', 'evento', 'evento', '场活动', 'فعالية' ],
			'events' => [ 'events', 'events', 'événements', 'matukio', 'événements', 'eventos', 'eventos', '场活动', 'فعاليات' ],
			'Planned Events:' => [ 'Planned Events:', 'Planned Events:', 'Événements prévus :', 'Matukio Yaliyopangwa:', 'Événements prévus :', 'Eventos planificados:', 'Eventos planejados:', '计划活动：', 'الفعاليات المخططة:' ],
			'Scheduled in this period:' => [ 'Scheduled in this period:', 'Scheduled in this period:', 'Planifiés sur cette période :', 'Yaliyopangwa katika kipindi hiki:', 'Planifiés sur cette période :', 'Programados en este período:', 'Agendados neste período:', '本周期内已安排：', 'المجدولة في هذه الفترة:' ],
			'National Stock' => [ 'National Stock', 'National Stock', 'Stock national', 'Hifadhi ya Taifa', 'Stock national', 'Inventario nacional', 'Estoque nacional', '国家库存', 'المخزون الوطني' ],
			'National Board' => [ 'National Board', 'National Board', 'Conseil national', 'Bodi ya Taifa', 'Conseil national', 'Junta nacional', 'Conselho nacional', '国家董事会', 'المجلس الوطني' ],
			'National Staff' => [ 'National Staff', 'National Staff', 'Équipe nationale', 'Wafanyakazi wa Taifa', 'Personnel national', 'Personal nacional', 'Equipe nacional', '国家同工团队', 'الفريق الوطني' ],
			'National Team' => [ 'National Team', 'National Team', 'Équipe nationale', 'Timu ya Taifa', 'Équipe nationale', 'Equipo nacional', 'Equipe nacional', '国家团队', 'الفريق الوطني' ],
			'National Director' => [ 'National Director', 'National Director', 'Directeur national', 'Mkurugenzi wa Taifa', 'Directeur national', 'Director nacional', 'Diretor nacional', '国家主任', 'المدير الوطني' ],
			'National Director Profile' => [ 'National Director Profile', 'National Director Profile', 'Profil du Directeur national', 'Wasifu wa Mkurugenzi wa Taifa', 'Profil du directeur national', 'Perfil del Director Nacional', 'Perfil do Diretor Nacional', '国家主任资料', 'ملف المدير الوطني' ],
			'National Director Access Only' => [ 'National Director Access Only', 'National Director Access Only', 'Accès réservé au Directeur national', 'Ufikiaji wa Mkurugenzi wa Taifa Pekee', 'Accès réservé au directeur national', 'Acceso exclusivo para el Director Nacional', 'Acesso exclusivo ao Diretor Nacional', '仅限国家主任访问', 'الوصول للمدير الوطني فقط' ],
			'Add Board' => [ 'Add Board', 'Add Board', 'Ajouter au conseil', 'Ongeza Bodi', 'Ajouter au conseil', 'Agregar junta', 'Adicionar conselho', '添加董事会成员', 'إضافة عضو مجلس' ],
			'Add Board Member' => [ 'Add Board Member', 'Add Board Member', 'Ajouter un membre du conseil', 'Ongeza Mjumbe wa Bodi', 'Ajouter un membre du conseil', 'Agregar miembro de junta', 'Adicionar membro do conselho', '添加董事会成员', 'إضافة عضو مجلس إدارة' ],
			'Add Staff' => [ 'Add Staff', 'Add Staff', 'Ajouter du personnel', 'Ongeza Mfanyakazi', 'Ajouter du personnel', 'Agregar personal', 'Adicionar equipe', '添加同工', 'إضافة موظف' ],
			'Add Staff Member' => [ 'Add Staff Member', 'Add Staff Member', 'Ajouter un membre du personnel', 'Ongeza Mfanyakazi', 'Ajouter un membre du personnel', 'Agregar miembro del personal', 'Adicionar membro da equipe', '添加同工成员', 'إضافة عضو فريق' ],
			'Edit Member Record' => [ 'Edit Member Record', 'Edit Member Record', 'Modifier la fiche du membre', 'Hariri Taarifa za Mwanachama', 'Modifier la fiche du membre', 'Editar registro de miembro', 'Editar registro do membro', '编辑成员档案', 'تعديل سجل العضو' ],
			'Member Record' => [ 'Member Record', 'Member Record', 'Fiche du membre', 'Taarifa za Mwanachama', 'Fiche du membre', 'Registro de miembro', 'Registro do membro', '成员档案', 'سجل العضو' ],
			'Filter team status' => [ 'Filter team status', 'Filter team status', 'Filtrer le statut de l’équipe', 'Chuja hali ya timu', 'Filtrer le statut de l’équipe', 'Filtrar estado del equipo', 'Filtrar status da equipe', '筛选团队状态', 'تصفية حالة الفريق' ],
			'Team Group *' => [ 'Team Group *', 'Team Group *', 'Groupe d’équipe *', 'Kikundi cha Timu *', 'Groupe d’équipe *', 'Grupo del equipo *', 'Grupo da equipe *', '团队组别 *', 'مجموعة الفريق *' ],
			'Current' => [ 'Current', 'Current', 'Actuel', 'Wa Sasa', 'Actuel', 'Actual', 'Atual', '现任', 'حالي' ],
			'Left' => [ 'Left', 'Left', 'Ancien', 'Aliondoka', 'Ancien', 'Retirado', 'Saiu', '已离任', 'سابق' ],
			'Board' => [ 'Board', 'Board', 'Conseil', 'Bodi', 'Conseil', 'Junta', 'Conselho', '董事会', 'مجلس الإدارة' ],
			'Staff' => [ 'Staff', 'Staff', 'Équipe', 'Wafanyakazi', 'Personnel', 'Personal', 'Equipe', '同工团队', 'فريق العمل' ],
			'Edit About' => [ 'Edit About', 'Edit About', 'Modifier À propos', 'Hariri Kuhusu', 'Modifier À propos', 'Editar Acerca de', 'Editar Sobre', '编辑简介', 'تعديل النبذة' ],
			'Area of Expertise' => [ 'Area of Expertise', 'Area of Expertise', 'Domaine d’expertise', 'Eneo la Utaalamu', 'Domaine d’expertise', 'Área de especialidad', 'Área de especialidade', '专业领域', 'مجال الخبرة' ],
			'Year Joined' => [ 'Year Joined', 'Year Joined', 'Année d’entrée', 'Mwaka wa Kujiunga', 'Année d’arrivée', 'Año de ingreso', 'Ano de entrada', '加入年份', 'سنة الانضمام' ],
			'Year Left' => [ 'Year Left', 'Year Left', 'Année de départ', 'Mwaka wa Kuondoka', 'Année de départ', 'Año de salida', 'Ano de saída', '离任年份', 'سنة المغادرة' ],
			'Year EE Started' => [ 'Year EE Started', 'Year EE Started', 'Année de début d’EE', 'Mwaka EE Ilipoanza', 'Année de lancement d’EE', 'Año de inicio de EE', 'Ano de início da EE', 'EE 事工起始年份', 'سنة بدء خدمة EE' ],
			'Year Status Achieved' => [ 'Year Status Achieved', 'Year Status Achieved', 'Année d’obtention du statut', 'Mwaka Hali Ilipofikiwa', 'Année d’obtention du statut', 'Año en que alcanzó el estado', 'Ano em que o status foi alcançado', '达到该状态年份', 'سنة تحقيق التصنيف' ],
			'Government Registration' => [ 'Government Registration', 'Government Registration', 'Enregistrement officiel', 'Usajili wa Serikali', 'Enregistrement officiel', 'Registro gubernamental', 'Registro governamental', '政府注册情况', 'التسجيل الحكومي' ],
			'Registration Ref.' => [ 'Registration Ref.', 'Registration Ref.', 'Réf. d’enregistrement', 'Namba ya Usajili', 'Réf. d’enregistrement', 'Ref. de registro', 'Ref. de registro', '注册编号', 'مرجع التسجيل' ],
			'Registration Year' => [ 'Registration Year', 'Registration Year', 'Année d’enregistrement', 'Mwaka wa Usajili', 'Année d’enregistrement', 'Año de registro', 'Ano de registro', '注册年份', 'سنة التسجيل' ],
			'Multiplying Status' => [ 'Multiplying Status', 'Multiplying Status', 'Statut de multiplication', 'Hali ya Kuzidisha', 'Statut de multiplication', 'Estado de multiplicación', 'Status de multiplicação', '倍增状态', 'تصنيف التضاعف' ],
			'Associate Nation' => [ 'Associate Nation', 'Associate Nation', 'Nation associée', 'Taifa Shirikishi', 'Nation associée', 'Nación asociada', 'Nação associada', '联系国家', 'دولة منتسبة' ],
			'Guardian Nation' => [ 'Guardian Nation', 'Guardian Nation', 'Nation tutrice', 'Taifa Mlezi', 'Nation tutrice', 'Nación guardiana', 'Nação guardiã', '监护国家', 'دولة راعية' ],
			'Emerging Nation' => [ 'Emerging Nation', 'Emerging Nation', 'Nation émergente', 'Taifa Linaloibuka', 'Nation émergente', 'Nación emergente', 'Nação emergente', '新兴国家', 'دولة ناشئة' ],
			'Growing Nation' => [ 'Growing Nation', 'Growing Nation', 'Nation en croissance', 'Taifa Linalokua', 'Nation en croissance', 'Nación en crecimiento', 'Nação em crescimento', '成长国家', 'دولة نامية' ],
			'Multiplying Nation' => [ 'Multiplying Nation', 'Multiplying Nation', 'Nation multiplicatrice', 'Taifa Linalozidisha', 'Nation multiplicatrice', 'Nación multiplicadora', 'Nação multiplicadora', '倍增国家', 'دولة متضاعفة' ],
			'Edit Nation Status & Registration' => [ 'Edit Nation Status & Registration', 'Edit Nation Status & Registration', 'Modifier le statut et l’enregistrement', 'Hariri Hali ya Taifa na Usajili', 'Modifier le statut et l’enregistrement', 'Editar estado y registro de nación', 'Editar status e registro da nação', '编辑国家状态与注册信息', 'تعديل حالة الدولة والتسجيل' ],
			'Hope for Kids Restock' => [ 'Hope for Kids Restock', 'Hope for Kids Restock', 'Réapprovisionnement Hope for Kids', 'Agizo la Vitabu vya Hope for Kids', 'Réapprovisionnement Hope for Kids', 'Reabastecimiento Hope for Kids', 'Reposição Hope for Kids', 'Hope for Kids 补货审批', 'إعادة تزويد Hope for Kids' ],
			'Request Restock' => [ 'Request Restock', 'Request Restock', 'Demander un réapprovisionnement', 'Omba Vifaa Vipya', 'Demander un réapprovisionnement', 'Solicitar reposición', 'Solicitar reposição', '申请补货', 'طلب إعادة تزويد' ],
			'Request HFK Restock' => [ 'Request HFK Restock', 'Request HFK Restock', 'Demander un réapprovisionnement HFK', 'Omba Vifaa vya HFK', 'Demander un réapprovisionnement HFK', 'Solicitar reposición HFK', 'Solicitar reposição HFK', '申请 HFK 补货', 'طلب إعادة تزويد HFK' ],
			'Pending Restocks' => [ 'Pending Restocks', 'Pending Restocks', 'Réapprovisionnements en attente', 'Maombi Yanayosubiri', 'Réapprovisionnements en attente', 'Reposiciones pendientes', 'Reposições pendentes', '待处理补货', 'طلبات التزويد المعلقة' ],
			'Material restock requests & decisions' => [ 'Material restock requests & decisions', 'Material restock requests & decisions', 'Demandes et décisions de réapprovisionnement', 'Maombi na maamuzi ya vifaa', 'Demandes et décisions de réapprovisionnement', 'Solicitudes y decisiones de reposición', 'Solicitações e decisões de reposição', '教材补货申请与审批', 'طلبات وقرارات إعادة التزويد' ],
			'National stock balances, 60-day runway, and material restock requests' => [ 'National stock balances, 60-day runway, and material restock requests', 'National stock balances, 60-day runway, and material restock requests', 'Soldes nationaux, autonomie 60 jours et demandes de réapprovisionnement', 'Salio la hifadhi ya taifa, akiba ya siku 60 na maombi ya vifaa', 'Stocks nationaux, couverture 60 jours et demandes d’approvisionnement', 'Saldos nacionales, cobertura a 60 días y solicitudes de reposición', 'Saldos nacionais, autonomia de 60 dias e pedidos de reposição', '国家库存余额、60天消耗预估与补货申请', 'أرصدة المخزون الوطني وكفاية 60 يوماً وطلبات إعادة التزويد' ],
			'Add Books' => [ 'Add Books', 'Add Books', 'Ajouter des livres', 'Ongeza Vitabu', 'Ajouter des livres', 'Agregar libros', 'Adicionar livros', '添加教材', 'إضافة كتب' ],
			'Add Books to Inventory' => [ 'Add Books to Inventory', 'Add Books to Inventory', 'Ajouter des livres au stock', 'Ongeza Vitabu Kwenye Hifadhi', 'Ajouter des livres au stock', 'Agregar libros al inventario', 'Adicionar livros ao estoque', '将教材加入库存', 'إضافة كتب إلى المخزون' ],
			'Initial Stock' => [ 'Initial Stock', 'Initial Stock', 'Stock initial', 'Hifadhi ya Awali', 'Stock initial', 'Inventario inicial', 'Estoque inicial', '初始库存', 'المخزون الأولي' ],
			'Current Stock' => [ 'Current Stock', 'Current Stock', 'Stock actuel', 'Hifadhi ya Sasa', 'Stock actuel', 'Inventario actual', 'Estoque atual', '当前库存', 'المخزون الحالي' ],
			'Primary Material (Initial / Current)' => [ 'Primary Material (Initial / Current)', 'Primary Material (Initial / Current)', 'Matériel principal (Initial / Actuel)', 'Kifaa Kikuu (Awali / Sasa)', 'Matériel principal (Initial / Actuel)', 'Material principal (Inicial / Actual)', 'Material principal (Inicial / Atual)', '主教材（初始 / 当前）', 'المادة الأساسية (الأولي / الحالي)' ],
			'Secondary Material (Initial / Current)' => [ 'Secondary Material (Initial / Current)', 'Secondary Material (Initial / Current)', 'Matériel secondaire (Initial / Actuel)', 'Kifaa cha Pili (Awali / Sasa)', 'Matériel secondaire (Initial / Actuel)', 'Material secundario (Inicial / Actual)', 'Material secundário (Inicial / Atual)', '辅助教材（初始 / 当前）', 'المادة الثانوية (الأولي / الحالي)' ],
			'Material & Language' => [ 'Material & Language', 'Material & Language', 'Matériel & Langue', 'Vifaa na Lugha', 'Matériel & Langue', 'Material e idioma', 'Material e idioma', '教材与语言', 'المواد واللغة' ],
			'Material Inventory' => [ 'Material Inventory', 'Material Inventory', 'Stock de matériel', 'Hifadhi ya Vifaa', 'Stock de matériel', 'Inventario de materiales', 'Estoque de materiais', '教材库存', 'مخزون المواد' ],
			'Materials' => [ 'Materials', 'Materials', 'Matériel', 'Vifaa', 'Matériel', 'Materiales', 'Materiais', '教材', 'المواد' ],
			'Materials On Hand' => [ 'Materials On Hand', 'Materials On Hand', 'Matériel disponible', 'Vifaa Vilivyopo', 'Matériel disponible', 'Materiales disponibles', 'Materiais em mãos', '现有教材', 'المواد المتوفرة' ],
			'No material stock balances recorded yet.' => [ 'No material stock balances recorded yet.', 'No material stock balances recorded yet.', 'Aucun solde de stock enregistré pour le moment.', 'Hakuna salio la vifaa lililorekodiwa bado.', 'Aucun solde de stock enregistré pour le moment.', 'Aún no se han registrado saldos de inventario.', 'Nenhum saldo de estoque registrado ainda.', '尚未记录任何教材库存余额。', 'لم تُسجّل أي أرصدة مخزون للمواد بعد.' ],
			'Dispensed' => [ 'Dispensed', 'Dispensed', 'Distribué', 'Imetolewa', 'Distribué', 'Entregado', 'Distribuído', '已发放', 'مصروف' ],
			'Qty' => [ 'Qty', 'Qty', 'Qté', 'Idadi', 'Qté', 'Cant.', 'Qtd.', '数量', 'الكمية' ],
			'Next-Steps Guidance' => [ 'Next-Steps Guidance', 'Next-Steps Guidance', 'Prochaines étapes', 'Mwongozo wa Hatua Zijazo', 'Prochaines étapes', 'Guía de próximos pasos', 'Orientação dos próximos passos', '后续步骤指引', 'إرشادات الخطوات التالية' ],
			'Review / Edit' => [ 'Review / Edit', 'Review / Edit', 'Consulter / Modifier', 'Kagua / Hariri', 'Consulter / Modifier', 'Revisar / Editar', 'Revisar / Editar', '查看 / 编辑', 'مراجعة / تعديل' ],
			'Save Offered Programs' => [ 'Save Offered Programs', 'Save Offered Programs', 'Enregistrer les programmes offerts', 'Hifadhi Programu Zinazotolewa', 'Enregistrer les programmes proposés', 'Guardar programas ofrecidos', 'Salvar programas oferecidos', '保存开设项目', 'حفظ البرامج المقدمة' ],
			'Analytics & Leaderboard' => [ 'Analytics & Leaderboard', 'Analytics & Leaderboard', 'Analytique & Classement', 'Uchambuzi na Ubora', 'Analytique & Classement', 'Analítica y clasificación', 'Análises e ranking', '数据分析与排行榜', 'التحليلات وقائمة التميز' ],
			'At a Glance' => [ 'At a Glance', 'At a Glance', 'En un coup d’œil', 'Kwa Muhtasari', 'En un coup d’œil', 'De un vistazo', 'Visão geral', '一目了然', 'لمحة سريعة' ],
			'Children' => [ 'Children', 'Children', 'Enfants', 'Watoto', 'Enfants', 'Niños', 'Crianças', '儿童', 'الأطفال' ],
			'Youth' => [ 'Youth', 'Youth', 'Jeunes', 'Vijana', 'Jeunes', 'Jóvenes', 'Jovens', '青少年', 'الشباب' ],
			'Adults' => [ 'Adults', 'Adults', 'Adultes', 'Watu Wazima', 'Adultes', 'Adultos', 'Adultos', '成人', 'البالغون' ],
			'Trainees' => [ 'Trainees', 'Trainees', 'Apprenants', 'Wanafunzi', 'Participants', 'Participantes', 'Participantes', '学员', 'المتدربون' ],
			'People trained' => [ 'People trained', 'People trained', 'Personnes formées', 'Watu waliofunzwa', 'Personnes formées', 'Personas capacitadas', 'Pessoas treinadas', '受训人数', 'الأشخاص المتدربون' ],
			'People reached' => [ 'People reached', 'People reached', 'Personnes atteintes', 'Watu waliofikiwa', 'Personnes atteintes', 'Personas alcanzadas', 'Pessoas alcançadas', '触达人数', 'الأشخاص المخدومون' ],
			'People trained and reached' => [ 'People trained and reached', 'People trained and reached', 'Personnes formées et atteintes', 'Watu waliofunzwa na waliofikiwa', 'Personnes formées et atteintes', 'Personas capacitadas y alcanzadas', 'Pessoas treinadas e alcançadas', '受训与触达人数', 'المتدربون والمخدومون' ],
			'Leaders Trained' => [ 'Leaders Trained', 'Leaders Trained', 'Formateurs équipés', 'Viongozi Waliofunzwa', 'Responsables formés', 'Líderes capacitados', 'Líderes treinados', '受训领袖', 'القادة المتدربون' ],
			'Activation' => [ 'Activation', 'Activation', 'Activation', 'Uanzishaji', 'Activation', 'Activación', 'Ativação', '启动率', 'التفعيل' ],
			'Audience Discipleship Rate' => [ 'Audience Discipleship Rate', 'Audience Discipleship Rate', 'Taux de discipulat', 'Kiwango cha Ufuasi', 'Taux de discipulat', 'Tasa de discipulado', 'Taxa de discipulado', '门训转化率', 'معدل التلمذة' ],
			'Church Activation Rate & Launch Velocity' => [ 'Church Activation Rate & Launch Velocity', 'Church Activation Rate & Launch Velocity', 'Taux d’activation des églises & rythme de lancement', 'Kiwango cha Kuanzisha na Kasi ya Makanisa', 'Taux d’activation des églises & vélocité', 'Tasa de activación y velocidad de lanzamiento', 'Taxa de ativação e velocidade de lançamento', '教会启动率与开班速度', 'معدل تفعيل الكنائس وسرعة الإطلاق' ],
			'Church Retention Rate & Primary Obstacle Classifier' => [ 'Church Retention Rate & Primary Obstacle Classifier', 'Church Retention Rate & Primary Obstacle Classifier', 'Taux de rétention & obstacles principaux', 'Kiwango cha Kudumu na Vikwazo Vikuu', 'Taux de rétention & obstacles principaux', 'Tasa de retención y obstáculos principales', 'Taxa de retenção e principais obstáculos', '教会留存率与主要障碍分类', 'معدل استبقاء الكنائس وتصنيف العوائق' ],
			'Leader Multiplier (ROI) & Material Efficiency Ratio' => [ 'Leader Multiplier (ROI) & Material Efficiency Ratio', 'Leader Multiplier (ROI) & Material Efficiency Ratio', 'Multiplicateur de leaders & efficacité matérielle', 'Kizidishi cha Viongozi na Ufanisi wa Vifaa', 'Multiplicateur de leaders & efficience matérielle', 'Multiplicador de líderes y eficiencia de materiales', 'Multiplicador de líderes e eficiência de materiais', '领袖倍增比与教材使用效率', 'مضاعف القادة وكفاءة المواد' ],
			'Monthly Church Mobilization' => [ 'Monthly Church Mobilisation', 'Monthly Church Mobilization', 'Mobilisation mensuelle des églises', 'Uhamasishaji wa Makanisa kwa Mwezi', 'Mobilisation mensuelle des églises', 'Movilización mensual de iglesias', 'Mobilização mensal de igrejas', '月度教会动员趋势', 'تعبئة الكنائس الشهرية' ],
			'Active Ministry' => [ 'Active Ministry', 'Active Ministry', 'Ministère actif', 'Huduma Hai', 'Ministère actif', 'Ministerio activo', 'Ministério ativo', '活跃事工', 'خدمة نشطة' ],
			'Inventory' => [ 'Inventory', 'Inventory', 'Stock', 'Hifadhi', 'Stock', 'Inventario', 'Estoque', '库存', 'المخزون' ],
			'Programs' => [ 'Programs', 'Programs', 'Programmes', 'Programu', 'Programmes', 'Programas', 'Programas', '项目', 'البرامج' ],
			'Program' => [ 'Program', 'Program', 'Programme', 'Programu', 'Programme', 'Programa', 'Programa', '项目', 'البرنامج' ],
			'Top EE Programs' => [ 'Top EE Programs', 'Top EE Programs', 'Principaux programmes EE', 'Programu Bora za EE', 'Principaux programmes EE', 'Principales programas EE', 'Principais programas EE', '主要 EE 项目', 'أبرز برامج EE' ],
			'Top Nations' => [ 'Top Nations', 'Top Nations', 'Principales nations', 'Mataifa Bora', 'Principales nations', 'Principales naciones', 'Principais nações', '主要国家', 'أبرز الدول' ],
			'Top 10 nations' => [ 'Top 10 nations', 'Top 10 nations', 'Top 10 des nations', 'Mataifa 10 Bora', 'Top 10 des nations', 'Top 10 de naciones', 'Top 10 nações', '前 10 名国家', 'أفضل 10 دول' ],
			'Top 10 Composite Performance Index' => [ 'Top 10 Composite Performance Index', 'Top 10 Composite Performance Index', 'Indice de performance composite (Top 10)', 'Kielelezo cha Ubora wa Mataifa 10 Bora', 'Indice de performance composite (Top 10)', 'Índice de desempeño compuesto (Top 10)', 'Índice de desempenho composto (Top 10)', '综合绩效前 10 强指数', 'مؤشر الأداء المركب لأفضل 10' ],
			'Top Performers (Top 10)' => [ 'Top Performers (Top 10)', 'Top Performers (Top 10)', 'Meilleures performances (Top 10)', 'Mataifa 10 Bora', 'Top 10 des nations', 'Mejores desempeños (Top 10)', 'Melhores desempenhos (Top 10)', '前10名表现榜单', 'أفضل 10 دول أداءً' ],
			'Export Top 10' => [ 'Export Top 10', 'Export Top 10', 'Exporter le Top 10', 'Hamisha 10 Bora', 'Exporter le Top 10', 'Exportar Top 10', 'Exportar Top 10', '导出前 10 名', 'تصدير أفضل 10' ],
			'How the score works' => [ 'How the score works', 'How the score works', 'Comment le score est calculé', 'Jinsi alama zinavyohesabiwa', 'Comment le score est calculé', 'Cómo funciona el puntaje', 'Como a pontuação funciona', '评分规则说明', 'كيفية احتساب النقاط' ],
			'Score' => [ 'Score', 'Score', 'Score', 'Alama', 'Score', 'Puntaje', 'Pontuação', '得分', 'النتيجة' ],
			'Rank' => [ 'Rank', 'Rank', 'Rang', 'Nafasi', 'Rang', 'Posición', 'Posição', '排名', 'الترتيب' ],
			'Grade' => [ 'Grade', 'Grade', 'Note', 'Daraja', 'Note', 'Calificación', 'Nota', '等级', 'التقدير' ],
			'Performance score' => [ 'Performance score', 'Performance score', 'Score de performance', 'Alama ya utendaji', 'Score de performance', 'Puntaje de desempeño', 'Pontuação de desempenho', '绩效得分', 'درجة الأداء' ],
			'No nations in the active jurisdiction filter.' => [ 'No nations in the active jurisdiction filter.', 'No nations in the active jurisdiction filter.', 'Aucune nation dans le filtre de juridiction actif.', 'Hakuna mataifa katika kichujio hiki cha eneo.', 'Aucune nation dans le filtre de juridiction actif.', 'No hay naciones en el filtro de jurisdicción activo.', 'Nenhuma nação no filtro de jurisdição ativo.', '当前管辖区筛选下无国家。', 'لا توجد دول في نطاق الولاية المحدد.' ],
			'No nations with at least 1 completed workshop in the selected scope & period.' => [ 'No nations with at least 1 completed workshop in the selected scope & period.', 'No nations with at least 1 completed workshop in the selected scope & period.', 'Aucune nation avec au moins 1 atelier terminé sur la période.', 'Hakuna mataifa yenye angalau warsha 1 iliyokamilika katika kipindi hiki.', 'Aucune nation avec au moins 1 atelier terminé sur la période.', 'No hay naciones con al menos 1 taller completado en el período.', 'Nenhuma nação com pelo menos 1 workshop concluído no período.', '所选范围与时期内尚无完成至少 1 场培训营的国家。', 'لا توجد دول أتمّت ورشة واحدة على الأقل في النطاق والفترة المحددين.' ],
			'No obstacles logged' => [ 'No obstacles logged', 'No obstacles logged', 'Aucun obstacle signalé', 'Hakuna vikwazo vilivyorekodiwa', 'Aucun obstacle signalé', 'Sin obstáculos registrados', 'Nenhum obstáculo registrado', '暂无障碍记录', 'لا توجد عوائق مسجلة' ],
			'No Activity Logged' => [ 'No Activity Logged', 'No Activity Logged', 'Aucune activité enregistrée', 'Hakuna Shughuli Iliyorekodiwa', 'Aucune activité enregistrée', 'Sin actividad registrada', 'Nenhuma atividade registrada', '暂无活动记录', 'لا يوجد نشاط مسجل' ],
			'Peak Activity Month' => [ 'Peak Activity Month', 'Peak Activity Month', 'Mois de pic d’activité', 'Mwezi wa Shughuli Zaidi', 'Mois de pic d’activité', 'Mes de mayor actividad', 'Mês de pico de atividade', '最高活跃月份', 'شهر ذروة النشاط' ],
			'peak impact' => [ 'peak impact', 'peak impact', 'impact maximal', 'athari ya juu', 'impact maximal', 'impacto máximo', 'impacto máximo', '峰值影响', 'ذروة الأثر' ],
			'of peak' => [ 'of peak', 'of peak', 'du pic', 'ya kilele', 'du pic', 'del pico', 'do pico', '占峰值', 'من الذروة' ],
			'Timely' => [ 'Timely', 'Timely', 'À temps', 'Kwa wakati', 'À temps', 'Oportuno', 'Pontual', '及时', 'في الوقت المحدد' ],
			'Reporting Timeliness' => [ 'Reporting Timeliness', 'Reporting Timeliness', 'Ponctualité des rapports', 'Uwasilishaji kwa Wakati', 'Ponctualité des rapports', 'Puntualidad de reportes', 'Pontualidade dos relatórios', '报告及时率', 'الالتزام بمواعيد التقارير' ],
			'Ministry Health' => [ 'Ministry Health', 'Ministry Health', 'Indicateurs de santé du ministère', 'Viashiria vya Afya ya Huduma', 'Indicateurs de santé ministérielle', 'Indicadores de salud ministerial', 'Indicadores de saúde ministerial', '事工健康指标', 'مؤشرات صحة الخدمة' ],
			'Ministry Health Glossary' => [ 'Ministry Health Glossary', 'Ministry Health Glossary', 'Glossaire de santé du ministère', 'Faharasa ya Afya ya Huduma', 'Glossaire des indicateurs', 'Glosario de salud ministerial', 'Glossário de saúde ministerial', '事工健康词汇表', 'دليل مؤشرات الخدمة' ],
			'Ministry Health & Leaderboard Glossary' => [ 'Ministry Health & Leaderboard Glossary', 'Ministry Health & Leaderboard Glossary', 'Glossaire santé du ministère & classement', 'Faharasa ya Afya ya Huduma na Ubora', 'Glossaire santé ministérielle & classement', 'Glosario de salud ministerial y ranking', 'Glossário de saúde ministerial e ranking', '事工健康指标与排行榜术语表', 'دليل مؤشرات الخدمة وقائمة التميز' ],
			'Open Health Glossary' => [ 'Open Health Glossary', 'Open Health Glossary', 'Ouvrir le glossaire', 'Fungua Faharasa ya Afya', 'Ouvrir le glossaire des indicateurs', 'Abrir glosario de salud', 'Abrir glossário de saúde', '打开指标术语表', 'فتح دليل المؤشرات' ],
			'Health metric' => [ 'Health metric', 'Health metric', 'Indicateur de santé', 'Kipimo cha afya', 'Indicateur de santé', 'Métrica de salud', 'Métrica de saúde', '健康指标', 'مؤشر الصحة' ],
			'Annual Strategic Plan' => [ 'Annual Strategic Plan', 'Annual Strategic Plan', 'Plan stratégique annuel', 'Mpango Mkakati wa Mwaka', 'Plan stratégique annuel', 'Plan estratégico anual', 'Plano estratégico anual', '年度战略规划', 'الخطة الاستراتيجية السنوية' ],
			'Annual training event targets and progress across offered programs.' => [ 'Annual training event targets and progress across offered programs.', 'Annual training event targets and progress across offered programs.', 'Objectifs annuels de formation et progression par programme.', 'Malengo ya mwaka ya mafunzo na maendeleo katika programu zinazotolewa.', 'Objectifs annuels de formation et progression par programme.', 'Metas anuales de capacitación y progreso por programa.', 'Metas anuais de treinamento e progresso por programa.', '各开设项目的年度培训目标与进度。', 'أهداف التدريب السنوية والتقدم عبر البرامج المقدمة.' ],
			'Set / Update Annual Strategic Plan' => [ 'Set / Update Annual Strategic Plan', 'Set / Update Annual Strategic Plan', 'Définir / Mettre à jour le plan stratégique', 'Weka / Sasisha Mpango Mkakati', 'Définir / Mettre à jour le plan stratégique', 'Definir / Actualizar plan estratégico', 'Definir / Atualizar plano estratégico', '设置 / 更新年度战略规划', 'تعيين / تحديث الخطة الاستراتيجية السنوية' ],
			'Set / Update Plan' => [ 'Set / Update Plan', 'Set / Update Plan', 'Définir / Mettre à jour', 'Weka / Sasisha Mpango', 'Définir / Mettre à jour', 'Definir / Actualizar plan', 'Definir / Atualizar plano', '设置 / 更新规划', 'تعيين / تحديث الخطة' ],
			'Save Annual Strategic Plan' => [ 'Save Annual Strategic Plan', 'Save Annual Strategic Plan', 'Enregistrer le plan stratégique annuel', 'Hifadhi Mpango Mkakati wa Mwaka', 'Enregistrer le plan stratégique annuel', 'Guardar plan estratégico anual', 'Salvar plano estratégico anual', '保存年度战略规划', 'حفظ الخطة الاستراتيجية السنوية' ],
			'Strategic Plan' => [ 'Strategic Plan', 'Strategic Plan', 'Plan stratégique', 'Mpango Mkakati', 'Plan stratégique', 'Plan estratégico', 'Plano estratégico', '战略规划', 'الخطة الاستراتيجية' ],
			'Strategic plan progress' => [ 'Strategic plan progress', 'Strategic plan progress', 'Progression du plan stratégique', 'Maendeleo ya mpango mkakati', 'Progression du plan stratégique', 'Progreso del plan estratégico', 'Progresso do plano estratégico', '战略规划进度', 'تقدم الخطة الاستراتيجية' ],
			'Strategic Planning' => [ 'Strategic Planning', 'Strategic Planning', 'Planification stratégique', 'Mipango ya Kimkakati', 'Planification stratégique', 'Planificación estratégica', 'Planejamento estratégico', '战略规划', 'التخطيط الاستراتيجي' ],
			'Strategic planning, material inventory, and national ministry governance are restricted exclusively to National Directors.' => [ 'Strategic planning, material inventory, and national ministry governance are restricted exclusively to National Directors.', 'Strategic planning, material inventory, and national ministry governance are restricted exclusively to National Directors.', 'La planification stratégique, le stock et la gouvernance nationale sont réservés aux Directeurs nationaux.', 'Mipango ya kimkakati, hifadhi ya vifaa na utawala wa taifa ni kwa Wakurugenzi wa Taifa pekee.', 'La planification stratégique, le stock et la gouvernance nationale sont réservés aux directeurs nationaux.', 'La planificación estratégica, inventario y gobernanza nacional son exclusivos de los Directores Nacionales.', 'O planejamento estratégico, estoque e governança nacional são restritos aos Diretores Nacionais.', '战略规划、教材库存与国家事工治理仅限国家主任操作。', 'يقتصر التخطيط الاستراتيجي ومخزون المواد والحوكمة الوطنية على المديرين الوطنيين فقط.' ],
			'PLANNED TRAINING EVENTS BY OFFERED PROGRAM' => [ 'PLANNED TRAINING EVENTS BY OFFERED PROGRAM', 'PLANNED TRAINING EVENTS BY OFFERED PROGRAM', 'ÉVÉNEMENTS PLANIFIÉS PAR PROGRAMME OFFERT', 'MATUKIO YALIYOPANGWA KWA PROGRAMU', 'ÉVÉNEMENTS PLANIFIÉS PAR PROGRAMME PROPOSÉ', 'EVENTOS PLANIFICADOS POR PROGRAMA OFRECIDO', 'EVENTOS PLANEJADOS POR PROGRAMA OFERECIDO', '各开设项目计划培训活动', 'فعاليات التدريب المخططة حسب البرنامج المقدم' ],
			'Planning Year' => [ 'Planning Year', 'Planning Year', 'Année de planification', 'Mwaka wa Mipango', 'Année de planification', 'Año de planificación', 'Ano de planejamento', '规划年份', 'سنة التخطيط' ],
			'Targets' => [ 'Targets', 'Targets', 'Objectifs', 'Malengo', 'Objectifs', 'Metas', 'Metas', '目标', 'الأهداف' ],
			'No annual training event targets configured for this selection yet.' => [ 'No annual training event targets configured for this selection yet.', 'No annual training event targets configured for this selection yet.', 'Aucun objectif annuel configuré pour cette sélection.', 'Hakuna malengo ya mwaka yaliyowekwa kwa uteuzi huu bado.', 'Aucun objectif annuel configuré pour cette sélection.', 'Aún no hay metas anuales configuradas para esta selección.', 'Nenhuma meta anual configurada para esta seleção ainda.', '此筛选下尚未配置年度培训目标。', 'لم تُحدد أهداف تدريب سنوية لهذا الاختيار بعد.' ],
			'Collapse or expand leaderboard' => [ 'Collapse or expand leaderboard', 'Collapse or expand leaderboard', 'Réduire ou développer le classement', 'Kunja au kunjua orodha ya ubora', 'Réduire ou développer le classement', 'Contraer o expandir clasificación', 'Recolher ou expandir ranking', '折叠或展开排行榜', 'طي أو توسيع قائمة التميز' ],
			'Collapse or expand map' => [ 'Collapse or expand map', 'Collapse or expand map', 'Réduire ou développer la carte', 'Kunja au kunjua ramani', 'Réduire ou développer la carte', 'Contraer o expandir mapa', 'Recolher ou expandir mapa', '折叠或展开地图', 'طي أو توسيع الخريطة' ],
			'Collapse or expand Strategic Plan' => [ 'Collapse or expand Strategic Plan', 'Collapse or expand Strategic Plan', 'Réduire ou développer le plan stratégique', 'Kunja au kunjua Mpango Mkakati', 'Réduire ou développer le plan stratégique', 'Contraer o expandir Plan Estratégico', 'Recolher ou expandir Plano Estratégico', '折叠或展开战略规划', 'طي أو توسيع الخطة الاستراتيجية' ],
			'Collapse All' => [ 'Collapse All', 'Collapse All', 'Tout réduire', 'Kunja Zote', 'Tout réduire', 'Contraer todo', 'Recolher tudo', '全部折叠', 'طي الكل' ],
			'Expand All' => [ 'Expand All', 'Expand All', 'Tout développer', 'Kunjua Zote', 'Tout développer', 'Expandir todo', 'Expandir tudo', '全部展开', 'توسيع الكل' ],
			'Start Autoplay' => [ 'Start Autoplay', 'Start Autoplay', 'Démarrer le défilement', 'Anza kucheza kiotomatiki', 'Démarrer la lecture auto', 'Iniciar reproducción automática', 'Iniciar reprodução automática', '开始自动播放', 'بدء التشغيل التلقائي' ],
			'Pause Autoplay' => [ 'Pause Autoplay', 'Pause Autoplay', 'Mettre en pause', 'Simamisha kucheza', 'Mettre en pause', 'Pausar reproducción automática', 'Pausar reprodução automática', '暂停自动播放', 'إيقاف التشغيل التلقائي' ],
			'Global Ministry Map' => [ 'Global Ministry Map', 'Global Ministry Map', 'Carte mondiale du ministère', 'Ramani ya Huduma Duniani', 'Carte mondiale du ministère', 'Mapa ministerial global', 'Mapa ministerial global', '全球事工地图', 'خريطة الخدمة العالمية' ],
			'Continental Ministry Map' => [ 'Continental Ministry Map', 'Continental Ministry Map', 'Carte continentale du ministère', 'Ramani ya Huduma ya Bara', 'Carte continentale du ministère', 'Mapa ministerial continental', 'Mapa ministerial continental', '大洲事工地图', 'خريطة الخدمة القارية' ],
			'Regional Ministry Map' => [ 'Regional Ministry Map', 'Regional Ministry Map', 'Carte régionale du ministère', 'Ramani ya Huduma ya Kanda', 'Carte régionale du ministère', 'Mapa ministerial regional', 'Mapa ministerial regional', '区域事工地图', 'خريطة الخدمة الإقليمية' ],
			'National Ministry Map' => [ 'National Ministry Map', 'National Ministry Map', 'Carte nationale du ministère', 'Ramani ya Huduma ya Taifa', 'Carte nationale du ministère', 'Mapa ministerial nacional', 'Mapa ministerial nacional', '国家事工地图', 'خريطة الخدمة الوطنية' ],
			'Ministry Map' => [ 'Ministry Map', 'Ministry Map', 'Carte du ministère', 'Ramani ya Huduma', 'Carte du ministère', 'Mapa ministerial', 'Mapa ministerial', '事工地图', 'خريطة الخدمة' ],
			'Expand Map' => [ 'Expand Map', 'Expand Map', 'Agrandir la carte', 'Panua Ramani', 'Agrandir la carte', 'Ampliar mapa', 'Expandir mapa', '展开地图', 'توسيع الخريطة' ],
			'Heat Map' => [ 'Heat Map', 'Heat Map', 'Carte thermique', 'Ramani ya Joto', 'Carte de chaleur', 'Mapa de calor', 'Mapa de calor', '热力图', 'خريطة حرارية' ],
			'Layers' => [ 'Layers', 'Layers', 'Couches', 'Tabaka', 'Couches', 'Capas', 'Camadas', '图层', 'الطبقات' ],
			'Map Layers' => [ 'Map Layers', 'Map Layers', 'Couches de la carte', 'Tabaka za Ramani', 'Couches de la carte', 'Capas del mapa', 'Camadas do mapa', '地图图层', 'طبقات الخريطة' ],
			'Map Legend' => [ 'Map Legend', 'Map Legend', 'Légende de la carte', 'Maelezo ya Ramani', 'Légende de la carte', 'Leyenda del mapa', 'Legenda do mapa', '地图图例', 'مفتاح الخريطة' ],
			'Map layers and legend' => [ 'Map layers and legend', 'Map layers and legend', 'Couches et légende de la carte', 'Tabaka na maelezo ya ramani', 'Couches et légende de la carte', 'Capas y leyenda del mapa', 'Camadas e legenda do mapa', '地图图层与图例', 'طبقات ومفتاح الخريطة' ],
			'Map region' => [ 'Map region', 'Map region', 'Région de la carte', 'Eneo la ramani', 'Région de la carte', 'Región del mapa', 'Região do mapa', '地图区域', 'منطقة الخريطة' ],
			'Map zoom controls' => [ 'Map zoom controls', 'Map zoom controls', 'Contrôles de zoom', 'Vidhibiti vya kukuza ramani', 'Contrôles de zoom', 'Controles de zoom del mapa', 'Controles de zoom do mapa', '地图缩放控制', 'أدوات تكبير الخريطة' ],
			'Region Borders' => [ 'Region Borders', 'Region Borders', 'Frontières régionales', 'Mipaka ya Kanda', 'Frontières régionales', 'Fronteras regionales', 'Fronteiras regionais', '区域边界', 'حدود المنطقة' ],
			'Zoom in map' => [ 'Zoom in map', 'Zoom in map', 'Zoomer sur la carte', 'Kuza ramani', 'Zoomer sur la carte', 'Acercar mapa', 'Aumentar zoom', '放大地图', 'تكبير الخريطة' ],
			'Zoom out map' => [ 'Zoom out map', 'Zoom out map', 'Dézoomer la carte', 'Punguza ramani', 'Dézoomer la carte', 'Alejar mapa', 'Diminuir zoom', '缩小地图', 'تصغير الخريطة' ],
			'Reset map zoom' => [ 'Reset map zoom', 'Reset map zoom', 'Réinitialiser le zoom', 'Weka upya ukubwa wa ramani', 'Réinitialiser le zoom', 'Restablecer zoom', 'Redefinir zoom', '重置地图缩放', 'إعادة ضبط تكبير الخريطة' ],
			'Refresh map data' => [ 'Refresh map data', 'Refresh map data', 'Actualiser la carte', 'Onyesha upya data ya ramani', 'Actualiser la carte', 'Actualizar datos del mapa', 'Atualizar dados do mapa', '刷新地图数据', 'تحديث بيانات الخريطة' ],
			'Loading map geometry' => [ 'Loading map geometry', 'Loading map geometry', 'Chargement des contours...', 'Inapakia mipaka ya ramani', 'Chargement de la géométrie...', 'Cargando geometría del mapa', 'Carregando geometria do mapa', '正在加载地图轮廓', 'جارٍ تحميل حدود الخريطة' ],
			'Loading ministry map' => [ 'Loading ministry map', 'Loading ministry map', 'Chargement de la carte...', 'Inapakia ramani ya huduma', 'Chargement de la carte...', 'Cargando mapa ministerial', 'Carregando mapa ministerial', '正在加载事工地图', 'جارٍ تحميل خريطة الخدمة' ],
			'Unable to load ministry map' => [ 'Unable to load ministry map', 'Unable to load ministry map', 'Impossible de charger la carte', 'Imeshindwa kupakia ramani ya huduma', 'Impossible de charger la carte', 'No se pudo cargar el mapa ministerial', 'Não foi possível carregar o mapa', '无法加载事工地图', 'تعذر تحميل خريطة الخدمة' ],
			'Offline or map borders unavailable. Showing active field markers.' => [ 'Offline or map borders unavailable. Showing active field markers.', 'Offline or map borders unavailable. Showing active field markers.', 'Hors ligne ou bordures indisponibles. Marqueurs de terrain affichés.', 'Nje ya mtandao au mipaka haipatikani. Inaonyesha alama za shambani.', 'Hors ligne ou contours indisponibles. Affichage des marqueurs actifs.', 'Sin conexión o fronteras no disponibles. Mostrando marcadores activos.', 'Offline ou fronteiras indisponíveis. Exibindo marcadores ativos.', '离线或地图边界不可用，仅显示活跃外展标记。', 'غير متصل أو الحدود غير متاحة. يتم عرض العلامات الميدانية النشطة.' ],
			'High Ministry Presence' => [ 'High Ministry Presence', 'High Ministry Presence', 'Forte présence ministérielle', 'Uwepo Mkubwa wa Huduma', 'Forte présence ministérielle', 'Alta presencia ministerial', 'Alta presença ministerial', '高活跃事工区域', 'حضور خدمي مرتفع' ],
			'Field Spots clustered here' => [ 'Field Spots clustered here', 'Field Spots clustered here', 'Points de terrain regroupés ici', 'Maeneo ya shambani yaliyo hapa', 'Points de terrain regroupés ici', 'Puntos de campo agrupados aquí', 'Pontos de campo agrupados aqui', '此处聚集的外展点', 'نقاط ميدانية متجمعة هنا' ],
			'field records mapped with GPS coordinates in this nation.' => [ 'field records mapped with GPS coordinates in this nation.', 'field records mapped with GPS coordinates in this nation.', 'fiches géolocalisées par GPS dans cette nation.', 'rekodi za shambani zenye GPS katika taifa hili.', 'fiches géolocalisées par GPS dans cette nation.', 'registros de campo mapeados con GPS en esta nación.', 'registros de campo mapeados com GPS nesta nação.', '条带有 GPS 坐标的本国外展记录。', 'سجلات ميدانية محددة بإحداثيات GPS في هذه الدولة.' ],
			'GPS' => [ 'GPS', 'GPS', 'GPS', 'GPS', 'GPS', 'GPS', 'GPS', 'GPS', 'GPS' ],
			'Workshop GPS' => [ 'Workshop GPS', 'Workshop GPS', 'GPS de l’atelier', 'GPS ya Warsha', 'GPS de l’atelier', 'GPS del taller', 'GPS do workshop', '培训营 GPS', 'إحداثيات الورشة' ],
			'Church GPS' => [ 'Church GPS', 'Church GPS', 'GPS de l’église', 'GPS ya Kanisa', 'GPS de l’église', 'GPS de la iglesia', 'GPS da igreja', '教会 GPS', 'إحداثيات الكنيسة' ],
			'Latitude (optional)' => [ 'Latitude (optional)', 'Latitude (optional)', 'Latitude (optionnel)', 'Latitudo (si lazima)', 'Latitude (optionnel)', 'Latitud (opcional)', 'Latitude (opcional)', '纬度（可选）', 'خط العرض (اختياري)' ],
			'Longitude (optional)' => [ 'Longitude (optional)', 'Longitude (optional)', 'Longitude (optionnel)', 'Longitudo (si lazima)', 'Longitude (optionnel)', 'Longitud (opcional)', 'Longitude (opcional)', '经度（可选）', 'خط الطول (اختياري)' ],
			'Use Current GPS' => [ 'Use Current GPS', 'Use Current GPS', 'Utiliser le GPS actuel', 'Tumia GPS ya Sasa', 'Utiliser le GPS actuel', 'Usar GPS actual', 'Usar GPS atual', '使用当前 GPS', 'استخدام الموقع الحالي' ],
			'Detecting location...' => [ 'Detecting location...', 'Detecting location...', 'Détection de la position...', 'Inatambua eneo...', 'Détection de la position...', 'Detectando ubicación...', 'Detectando localização...', '正在定位...', 'جارٍ تحديد الموقع...' ],
			'GPS coordinates captured.' => [ 'GPS coordinates captured.', 'GPS coordinates captured.', 'Coordonnées GPS enregistrées.', 'Kuratibu za GPS zimechukuliwa.', 'Coordonnées GPS enregistrées.', 'Coordenadas GPS capturadas.', 'Coordenadas GPS capturadas.', '已获取 GPS 坐标。', 'تم التقاط إحداثيات GPS.' ],
			'Device GPS unavailable; coordinates remain optional.' => [ 'Device GPS unavailable; coordinates remain optional.', 'Device GPS unavailable; coordinates remain optional.', 'GPS indisponible ; les coordonnées restent optionnelles.', 'GPS ya kifaa haipatikani; kuratibu si lazima.', 'GPS indisponible ; les coordonnées restent optionnelles.', 'GPS no disponible; las coordenadas son opcionales.', 'GPS indisponível; as coordenadas continuam opcionais.', '设备 GPS 不可用；坐标仍为选填项。', 'نظام GPS غير متاح؛ الإحداثيات اختيارية.' ],
			'Unable to read device GPS; you can enter coordinates manually or leave blank.' => [ 'Unable to read device GPS; you can enter coordinates manually or leave blank.', 'Unable to read device GPS; you can enter coordinates manually or leave blank.', 'Impossible de lire le GPS ; saisissez manuellement ou laissez vide.', 'Imeshindwa kusoma GPS; unaweza kuingiza mwenyewe au kuacha wazi.', 'Impossible de lire le GPS ; saisissez manuellement ou laissez vide.', 'No se pudo leer el GPS; ingrese manualmente o deje en blanco.', 'Não foi possível ler o GPS; insira manualmente ou deixe em branco.', '无法读取设备 GPS；可手动输入或留空。', 'تعذر قراءة GPS؛ يمكنك إدخال الإحداثيات يدوياً أو تركها فارغة.' ],
			'Add optional GPS coordinates in Workshop or Church forms to map local field pins.' => [ 'Add optional GPS coordinates in Workshop or Church forms to map local field pins.', 'Add optional GPS coordinates in Workshop or Church forms to map local field pins.', 'Ajoutez des coordonnées GPS dans les fiches Atelier ou Église pour afficher les repères.', 'Ongeza GPS katika fomu za Warsha au Kanisa ili kuonyesha alama kwenye ramani.', 'Ajoutez des coordonnées GPS dans les formulaires Atelier ou Église pour afficher les marqueurs.', 'Agregue coordenadas GPS en talleres o iglesias para ubicar puntos en el mapa.', 'Adicione coordenadas GPS em workshops ou igrejas para mapear pontos locais.', '在培训营或教会表单中添加可选 GPS 坐标即可在地图上显示标记。', 'أضف إحداثيات GPS الاختيارية في نماذج الورش أو الكنائس لعرض النقاط على الخريطة.' ],
			'Add a workshop or a class to start this chart.' => [ 'Add a workshop or a class to start this chart.', 'Add a workshop or a class to start this chart.', 'Ajoutez un atelier ou une classe pour démarrer ce graphique.', 'Ongeza warsha au darasa kuanzisha chati hii.', 'Ajoutez un atelier ou une classe pour afficher ce graphique.', 'Agregue un taller o una clase para iniciar este gráfico.', 'Adicione um workshop ou turma para iniciar este gráfico.', '添加培训营或课程班以生成此图表。', 'أضف ورشة أو فصلاً لبدء هذا الرسم البياني.' ],
			'Bars appear when a workshop is Completed or a class is Ongoing or Graduated.' => [ 'Bars appear when a workshop is Completed or a class is Ongoing or Graduated.', 'Bars appear when a workshop is Completed or a class is Ongoing or Graduated.', 'Les barres apparaissent lorsqu’un atelier est Terminé ou une classe En cours/Diplômée.', 'Michoro huonekana warsha ikikamilika au darasa likiendelea au kuhitimu.', 'Les barres apparaissent lorsqu’un atelier est Terminé ou une classe En cours/Diplômée.', 'Las barras aparecen cuando un taller está Completado o una clase En curso/Graduada.', 'As barras aparecem quando um workshop é Concluído ou uma turma está Em andamento/Graduada.', '当培训营“已完成”或课程班“进行中/已结业”时将显示柱状图。', 'تظهر الأعمدة عند إتمام ورشة أو عند استمرار/تخرج فصل.' ],
			'churches implementing × 100, plus children in ongoing classes × 10, plus graduates × 5, plus completed workshops × 1. Each class past its graduation date lowers the score by 50.' => [ 'churches implementing × 100, plus children in ongoing classes × 10, plus graduates × 5, plus completed workshops × 1. Each class past its graduation date lowers the score by 50.', 'churches implementing × 100, plus children in ongoing classes × 10, plus graduates × 5, plus completed workshops × 1. Each class past its graduation date lowers the score by 50.', 'églises en implémentation × 100, plus enfants en cours × 10, plus diplômés × 5, plus ateliers terminés × 1. Chaque classe en retard retire 50 points.', 'makanisa yanayotekeleza × 100, pamoja na watoto wanaoendelea × 10, waliohitimu × 5, na warsha zilizokamilika × 1. Kila darasa lililopita muda hupunguza alama 50.', 'églises en implémentation × 100, plus enfants en cours × 10, plus diplômés × 5, plus ateliers terminés × 1. Chaque classe en retard retire 50 points.', 'iglesias implementando × 100, más niños en curso × 10, graduados × 5 y talleres completados × 1. Cada clase vencida resta 50 puntos.', 'igrejas implementando × 100, mais crianças em curso × 10, graduados × 5 e workshops concluídos × 1. Cada turma atrasada reduz 50 pontos.', '实施教会 × 100 + 在读学员 × 10 + 结业人数 × 5 + 已完成培训营 × 1；每逾期 1 个班级扣 50 分。', 'الكنائس المطبّقة × 100 + المشاركون في الفصول الجارية × 10 + الخريجون × 5 + الورش المكتملة × 1. كل فصل متأخر يخصم 50 نقطة.' ],
			'left out of this chart because its date is before 1960 or after' => [ 'left out of this chart because its date is before 1960 or after', 'left out of this chart because its date is before 1960 or after', 'exclu de ce graphique car sa date est antérieure à 1960 ou postérieure à', 'imeachwa nje ya chati kwa sababu tarehe iko kabla ya 1960 au baada ya', 'exclu de ce graphique car sa date est antérieure à 1960 ou postérieure à', 'excluido de este gráfico por tener fecha anterior a 1960 o posterior a', 'omitido deste gráfico pois a data é anterior a 1960 ou posterior a', '因日期早于 1960 年或晚于以下年份而未计入此图：', 'استُبعد من الرسم البياني لأن تاريخه قبل 1960 أو بعد' ],
			'Vision' => [ 'Vision', 'Vision', 'Vision', 'Maono', 'Vision', 'Visión', 'Visão', '异象', 'الرؤية' ],
			'Mission' => [ 'Mission', 'Mission', 'Mission', 'Utume', 'Mission', 'Misión', 'Missão', '使命', 'الرسالة' ],
			'Core Values' => [ 'Core Values', 'Core Values', 'Valeurs fondamentales', 'Maadili Makuu', 'Valeurs clés', 'Valores fundamentales', 'Valores centrais', '核心价值观', 'القيم الأساسية' ],
			'Beliefs' => [ 'Beliefs', 'Beliefs', 'Croyances', 'Imani Yetu', 'Déclaration de foi', 'Creencias', 'Crenças', '信仰告白', 'المعتقدات' ],
			'Ministry History' => [ 'Ministry History', 'Ministry History', 'Historique du ministère', 'Historia ya Huduma', 'Historique du ministère', 'Historia ministerial', 'História ministerial', '事工历史', 'تاريخ الخدمة' ],
			'Nation & Health' => [ 'Nation & Health', 'Nation & Health', 'Nation & Santé', 'Taifa na Afya', 'Nation & Santé', 'Nación y salud', 'Nação e saúde', '国家与健康度', 'الدولة ومؤشرات الصحة' ],
			'Nation Overview' => [ 'Nation Overview', 'Nation Overview', 'Aperçu national', 'Muhtasari wa Taifa', 'Aperçu national', 'Resumen nacional', 'Visão geral da nação', '国家概览', 'نظرة عامة على الدولة' ],
			'Nation Scorecard' => [ 'Nation Scorecard', 'Nation Scorecard', 'Tableau de bord national', 'Kadi ya Alama ya Taifa', 'Tableau de bord national', 'Tarjeta de puntuación nacional', 'Painel de pontuação nacional', '国家绩效卡', 'بطاقة أداء الدولة' ],
			'Nations' => [ 'Nations', 'Nations', 'Nations', 'Mataifa', 'Nations', 'Naciones', 'Nações', '国家', 'الدول' ],
			'Focus Nation Scope' => [ 'Focus Nation Scope', 'Focus Nation Scope', 'Cibler cette nation', 'Lenga Taifa Hili', 'Cibler cette nation', 'Enfocar alcance en esta nación', 'Focar escopo nesta nação', '聚焦国家范围', 'تركيز النطاق على الدولة' ],
			'General Field Ministry' => [ 'General Field Ministry', 'General Field Ministry', 'Ministère général de terrain', 'Huduma ya Jumla ya Shambani', 'Ministère général de terrain', 'Ministerio general de campo', 'Ministério geral de campo', '综合外展事工', 'الخدمة الميدانية العامة' ],
			'Combined' => [ 'Combined', 'Combined', 'Combiné', 'Imeunganishwa', 'Combiné', 'Combinado', 'Combinado', '合计', 'مدمج' ],
			'All Zones / National' => [ 'All Zones / National', 'All Zones / National', 'Toutes zones / National', 'Kanda Zote / Taifa', 'Toutes zones / National', 'Todas las zonas / Nacional', 'Todas as zonas / Nacional', '全部区域 / 全国', 'جميع المناطق / وطني' ],
			'Ministry Zone' => [ 'Ministry Zone', 'Ministry Zone', 'Zone ministérielle', 'Eneo la Huduma', 'Zone ministérielle', 'Zona ministerial', 'Zona ministerial', '事工区域', 'منطقة الخدمة' ],
			'Ministry Zone (Optional)' => [ 'Ministry Zone (Optional)', 'Ministry Zone (Optional)', 'Zone ministérielle (Optionnel)', 'Eneo la Huduma (Si lazima)', 'Zone ministérielle (Optionnel)', 'Zona ministerial (Opcional)', 'Zona ministerial (Opcional)', '事工区域（可选）', 'منطقة الخدمة (اختياري)' ],
			'Zones' => [ 'Zones', 'Zones', 'Zones', 'Kanda', 'Zones', 'Zonas', 'Zonas', '区域', 'المناطق' ],
			'Zone or church' => [ 'Zone or church', 'Zone or church', 'Zone ou église', 'Eneo au kanisa', 'Zone ou église', 'Zona o iglesia', 'Zona ou igreja', '区域或教会', 'منطقة أو كنيسة' ],
			'Places' => [ 'Places', 'Places', 'Lieux', 'Maeneo', 'Lieux', 'Lugares', 'Locais', '地点', 'الأماكن' ],
			'Chosen places' => [ 'Chosen places', 'Chosen places', 'Lieux choisis', 'Maeneo yaliyochaguliwa', 'Lieux choisis', 'Lugares seleccionados', 'Locais escolhidos', '已选地点', 'الأماكن المختارة' ],
			'Add another place' => [ 'Add another place', 'Add another place', 'Ajouter un autre lieu', 'Ongeza eneo lingine', 'Ajouter un autre lieu', 'Agregar otro lugar', 'Adicionar outro local', '添加其他地点', 'إضافة مكان آخر' ],
			'Pick places from the list. For a zone or church, type its name and press Enter.' => [ 'Pick places from the list. For a zone or church, type its name and press Enter.', 'Pick places from the list. For a zone or church, type its name and press Enter.', 'Choisissez des lieux dans la liste. Pour une zone ou église, tapez son nom puis Entrée.', 'Chagua maeneo kwenye orodha. Kwa eneo au kanisa, andika jina na ubonyeze Enter.', 'Choisissez des lieux dans la liste. Pour une zone ou église, saisissez le nom et appuyez sur Entrée.', 'Elija lugares de la lista. Para zona o iglesia, escriba el nombre y presione Enter.', 'Escolha locais na lista. Para zona ou igreja, digite o nome e pressione Enter.', '从列表中选择地点；如需添加区域或教会，请输入名称并按回车。', 'اختر الأماكن من القائمة. للمنطقة أو الكنيسة اكتب الاسم واضغط Enter.' ],
			'and' => [ 'and', 'and', 'et', 'na', 'et', 'y', 'e', '和', 'و' ],
			'of' => [ 'of', 'of', 'de', 'kati ya', 'sur', 'de', 'de', '/', 'من' ],
			'more' => [ 'more', 'more', 'de plus', 'zaidi', 'de plus', 'más', 'mais', '更多', 'المزيد' ],
			'missing' => [ 'missing', 'missing', 'manquant', 'inakosekana', 'manquant', 'faltante', 'ausente', '缺失', 'مفقود' ],
			'trained' => [ 'trained', 'trained', 'formés', 'waliofunzwa', 'formés', 'capacitados', 'treinados', '已受训', 'متدربين' ],
			'reached' => [ 'reached', 'reached', 'atteints', 'waliofikiwa', 'atteints', 'alcanzados', 'alcançadas', '已触达', 'مخدومين' ],
			'coverage' => [ 'coverage', 'coverage', 'couverture', 'upatikanaji', 'couverture', 'cobertura', 'cobertura', '覆盖率', 'التغطية' ],
			'registered' => [ 'registered', 'registered', 'enregistrés', 'waliosajiliwa', 'enregistrés', 'registrados', 'registrados', '已注册', 'مسجلين' ],
			'Everyone' => [ 'Everyone', 'Everyone', 'Tout le monde', 'Kila mtu', 'Tout le monde', 'Todos', 'Todos', '所有人', 'الجميع' ],
			'Effective' => [ 'Effective', 'Effective', 'Efficace', 'Ufanisi', 'Efficace', 'Efectivo', 'Eficaz', '有效', 'فعّال' ],
			'Speed' => [ 'Speed', 'Speed', 'Vitesse', 'Kasi', 'Rapidité', 'Velocidad', 'Velocidade', '速度', 'السرعة' ],
			'Grant / Update User Access' => [ 'Grant / Update User Access', 'Grant / Update User Access', 'Accorder / Mettre à jour l’accès', 'Toa / Sasisha Ruhusa ya Mtumiaji', 'Accorder / Mettre à jour l’accès', 'Conceder / Actualizar acceso', 'Conceder / Atualizar acesso', '授予 / 更新用户权限', 'منح / تحديث صلاحية المستخدم' ],
			'Directory' => [ 'Directory', 'Directory', 'Répertoire', 'Orodha ya Watumiaji', 'Annuaire', 'Directorio', 'Diretório', '用户目录', 'الدليل' ],
			'User' => [ 'User', 'User', 'Utilisateur', 'Mtumiaji', 'Utilisateur', 'Usuario', 'Usuário', '用户', 'المستخدم' ],
			'person' => [ 'person', 'person', 'personne', 'mtu', 'personne', 'persona', 'pessoa', '人', 'شخص' ],
			'people' => [ 'people', 'people', 'personnes', 'watu', 'personnes', 'personas', 'pessoas', '人', 'أشخاص' ],
			'Role' => [ 'Role', 'Role', 'Rôle', 'Jukumu', 'Rôle', 'Rol', 'Função', '角色', 'الدور' ],
			'Role *' => [ 'Role *', 'Role *', 'Rôle *', 'Jukumu *', 'Rôle *', 'Rol *', 'Função *', '角色 *', 'الدور *' ],
			'Roles' => [ 'Roles', 'Roles', 'Rôles', 'Majukumu', 'Rôles', 'Roles', 'Funções', '角色', 'الأدوار' ],
			'Last sign-in' => [ 'Last sign-in', 'Last sign-in', 'Dernière connexion', 'Mara ya mwisho kuingia', 'Dernière connexion', 'Último acceso', 'Último acesso', '上次登录', 'آخر تسجيل دخول' ],
			'Edit access' => [ 'Edit access', 'Edit access', 'Modifier l’accès', 'Hariri ruhusa', 'Modifier l’accès', 'Editar acceso', 'Editar acesso', '编辑权限', 'تعديل الصلاحية' ],
			'Edit access for' => [ 'Edit access for', 'Edit access for', 'Modifier l’accès pour', 'Hariri ruhusa ya', 'Modifier l’accès de', 'Editar acceso para', 'Editar acesso para', '编辑权限：', 'تعديل صلاحية' ],
			'Editing access for' => [ 'Editing access for', 'Editing access for', 'Modification de l’accès pour', 'Inahariri ruhusa ya', 'Modification de l’accès de', 'Editando acceso para', 'Editando acesso para', '正在编辑权限：', 'جارٍ تعديل صلاحية' ],
			'Each action emails the person or changes their sign-in, and is written to the audit log.' => [ 'Each action emails the person or changes their sign-in, and is written to the audit log.', 'Each action emails the person or changes their sign-in, and is written to the audit log.', 'Chaque action envoie un e-mail ou modifie la connexion et est enregistrée dans le journal d’audit.', 'Kila hatua hutuma barua pepe au kubadilisha kuingia kwao, na huandikwa kwenye kumbukumbu ya ukaguzi.', 'Chaque action envoie un e-mail ou modifie la connexion et est consignée dans le journal d’audit.', 'Cada acción envía un correo o modifica su acceso y queda registrada en la auditoría.', 'Cada ação envia e-mail ou altera o acesso e é registrada no log de auditoria.', '每项操作都会向该用户发送邮件或变更其登录状态，并记入审计日志。', 'كل إجراء يرسل بريداً للشخص أو يغيّر حالة دخوله ويُسجل في سجل التدقيق.' ],
			'Recent System Audit Log' => [ 'Recent System Audit Log', 'Recent System Audit Log', 'Journal d’audit récent', 'Kumbukumbu ya Ukaguzi wa Hivi Karibuni', 'Journal d’audit système récent', 'Registro de auditoría reciente', 'Log de auditoria recente', '近期系统审计日志', 'سجل التدقيق الحديث للنظام' ],
			'Filter the audit log' => [ 'Filter the audit log', 'Filter the audit log', 'Filtrer le journal d’audit', 'Chuja kumbukumbu ya ukaguzi', 'Filtrer le journal d’audit', 'Filtrar el registro de auditoría', 'Filtrar log de auditoria', '筛选审计日志', 'تصفية سجل التدقيق' ],
			'All actions' => [ 'All actions', 'All actions', 'Toutes les actions', 'Hatua zote', 'Toutes les actions', 'Todas las acciones', 'Todas as ações', '全部操作', 'جميع الإجراءات' ],
			'No one matches this search.' => [ 'No one matches this search.', 'No one matches this search.', 'Personne ne correspond à cette recherche.', 'Hakuna mtu anayelingana na utafutaji huu.', 'Personne ne correspond à cette recherche.', 'Nadie coincide con esta búsqueda.', 'Ninguém corresponde a esta pesquisa.', '没有匹配的用户。', 'لا يوجد أحد يطابق هذا البحث.' ],
			'Google Workspace (@eeworks.org) OAuth 2.0' => [ 'Google Workspace (@eeworks.org) OAuth 2.0', 'Google Workspace (@eeworks.org) OAuth 2.0', 'Google Workspace (@eeworks.org) OAuth 2.0', 'Google Workspace (@eeworks.org) OAuth 2.0', 'Google Workspace (@eeworks.org) OAuth 2.0', 'Google Workspace (@eeworks.org) OAuth 2.0', 'Google Workspace (@eeworks.org) OAuth 2.0', 'Google Workspace (@eeworks.org) OAuth 2.0', 'Google Workspace (@eeworks.org) OAuth 2.0' ],
			'Authorized JavaScript Origin' => [ 'Authorised JavaScript Origin', 'Authorized JavaScript Origin', 'Origine JavaScript autorisée', 'Chanzo Kilichoidhinishwa cha JavaScript', 'Origine JavaScript autorisée', 'Origen de JavaScript autorizado', 'Origem JavaScript autorizada', '已授权的 JavaScript 来源', 'مصدر JavaScript المصرح به' ],
			'Enabled (@eeworks.org)' => [ 'Enabled (@eeworks.org)', 'Enabled (@eeworks.org)', 'Activé (@eeworks.org)', 'Imewashwa (@eeworks.org)', 'Activé (@eeworks.org)', 'Habilitado (@eeworks.org)', 'Ativado (@eeworks.org)', '已启用 (@eeworks.org)', 'مفعّل (@eeworks.org)' ],
			'Optional direct sign-in strictly for verified @eeworks.org staff accounts alongside the 4-digit Login PIN.' => [ 'Optional direct sign-in strictly for verified @eeworks.org staff accounts alongside the 4-digit Login PIN.', 'Optional direct sign-in strictly for verified @eeworks.org staff accounts alongside the 4-digit Login PIN.', 'Connexion directe optionnelle réservée aux comptes @eeworks.org vérifiés avec le PIN à 4 chiffres.', 'Kuingia moja kwa moja kwa akaunti za wafanyakazi za @eeworks.org zilizothibitishwa pamoja na PIN.', 'Connexion directe optionnelle réservée aux comptes @eeworks.org vérifiés, en complément du code PIN.', 'Inicio de sesión directo opcional para cuentas @eeworks.org verificadas junto con el PIN.', 'Login direto opcional restrito a contas @eeworks.org verificadas junto ao PIN.', '仅限已验证的 @eeworks.org 同工账户使用的可选直接登录方式（配合 4 位 PIN 码）。', 'تسجيل دخول مباشر اختياري لحسابات @eeworks.org الموثقة فقط إلى جانب رمز PIN.' ],
			'Not Configured' => [ 'Not Configured', 'Not Configured', 'Non configuré', 'Haijasanidiwa', 'Non configuré', 'No configurado', 'Não configurado', '未配置', 'غير مُعدّ' ],
			'EEMTS System Logs & Performance Telemetry' => [ 'EEMTS System Logs & Performance Telemetry', 'EEMTS System Logs & Performance Telemetry', 'Journaux système EEMTS & télémétrie', 'Kumbukumbu za Mfumo wa EEMTS na Utendaji', 'Journaux système EEMTS & télémétrie', 'Registros del sistema EEMTS y telemetría', 'Logs do sistema EEMTS e telemetria', 'EEMTS 系统日志与性能遥测', 'سجلات نظام EEMTS وقياسات الأداء' ],
			'All Levels' => [ 'All Levels', 'All Levels', 'Tous niveaux', 'Viwango Vyote', 'Tous niveaux', 'Todos los niveles', 'Todos os níveis', '全部级别', 'جميع المستويات' ],
			'System' => [ 'System', 'System', 'Système', 'Mfumo', 'Système', 'Sistema', 'Sistema', '系统', 'النظام' ],
			'Version' => [ 'Version', 'Version', 'Version', 'Toleo', 'Version', 'Versión', 'Versão', '版本', 'الإصدار' ],
			'Custom Ministry Fields' => [ 'Custom Ministry Fields', 'Custom Ministry Fields', 'Champs personnalisés du ministère', 'Sehemu Maalum za Huduma', 'Champs personnalisés ministériels', 'Campos ministeriales personalizados', 'Campos ministeriais personalizados', '自定义事工字段', 'الحقول الخدمية المخصصة' ],
			'Add Custom Field' => [ 'Add Custom Field', 'Add Custom Field', 'Ajouter un champ personnalisé', 'Ongeza Sehemu Maalum', 'Ajouter un champ personnalisé', 'Agregar campo personalizado', 'Adicionar campo personalizado', '添加自定义字段', 'إضافة حقل مخصص' ],
			'New Custom Field' => [ 'New Custom Field', 'New Custom Field', 'Nouveau champ personnalisé', 'Sehemu Mpya Maalum', 'Nouveau champ personnalisé', 'Nuevo campo personalizado', 'Novo campo personalizado', '新建自定义字段', 'حقل مخصص جديد' ],
			'Edit Custom Field' => [ 'Edit Custom Field', 'Edit Custom Field', 'Modifier le champ personnalisé', 'Hariri Sehemu Maalum', 'Modifier le champ personnalisé', 'Editar campo personalizado', 'Editar campo personalizado', '编辑自定义字段', 'تعديل الحقل المخصص' ],
			'Save Custom Field' => [ 'Save Custom Field', 'Save Custom Field', 'Enregistrer le champ personnalisé', 'Hifadhi Sehemu Maalum', 'Enregistrer le champ personnalisé', 'Guardar campo personalizado', 'Salvar campo personalizado', '保存自定义字段', 'حفظ الحقل المخصص' ],
			'Add extra fields to Workshops, Implementations, Churches, or Stories without modifying the database schema.' => [ 'Add extra fields to Workshops, Implementations, Churches, or Stories without modifying the database schema.', 'Add extra fields to Workshops, Implementations, Churches, or Stories without modifying the database schema.', 'Ajoutez des champs aux Ateliers, Implémentations, Églises ou Témoignages sans modifier la base de données.', 'Ongeza sehemu za ziada kwa Warsha, Utekelezaji, Makanisa au Shuhuda bila kubadilisha muundo wa hifadhidata.', 'Ajoutez des champs aux Ateliers, Implémentations, Églises ou Récits sans modifier la base de données.', 'Agregue campos adicionales a Talleres, Implementaciones, Iglesias o Testimonios sin alterar la base de datos.', 'Adicione campos extras a Workshops, Implementações, Igrejas ou Testemunhos sem alterar o banco de dados.', '无需修改数据库结构即可为培训营、实施、教会或见证添加扩展字段。', 'أضف حقولاً إضافية للورش أو التطبيقات أو الكنائس أو القصص دون تعديل قاعدة البيانات.' ],
			'Additional Fields' => [ 'Additional Fields', 'Additional Fields', 'Champs supplémentaires', 'Sehemu za Ziada', 'Champs supplémentaires', 'Campos adicionales', 'Campos adicionais', '附加字段', 'حقول إضافية' ],
			'Additional Ministry Fields' => [ 'Additional Ministry Fields', 'Additional Ministry Fields', 'Champs ministériels supplémentaires', 'Sehemu za Ziada za Huduma', 'Champs ministériels supplémentaires', 'Campos ministeriales adicionales', 'Campos ministeriais adicionais', '附加事工字段', 'حقول خدمية إضافية' ],
			'Filter custom fields by record type' => [ 'Filter custom fields by record type', 'Filter custom fields by record type', 'Filtrer les champs par type de fiche', 'Chuja sehemu maalum kwa aina ya rekodi', 'Filtrer les champs personnalisés par type', 'Filtrar campos personalizados por tipo', 'Filtrar campos personalizados por tipo', '按记录类型筛选自定义字段', 'تصفية الحقول المخصصة حسب نوع السجل' ],
			'No custom fields configured for this view yet.' => [ 'No custom fields configured for this view yet.', 'No custom fields configured for this view yet.', 'Aucun champ personnalisé configuré pour cette vue.', 'Hakuna sehemu maalum zilizowekwa kwa mwonekano huu bado.', 'Aucun champ personnalisé configuré pour cette vue.', 'Aún no hay campos personalizados para esta vista.', 'Nenhum campo personalizado configurado para esta visão.', '此视图尚未配置自定义字段。', 'لم تُضبط حقول مخصصة لهذا العرض بعد.' ],
			'Field Key' => [ 'Field Key', 'Field Key', 'Clé du champ', 'Ufunguo wa Sehemu', 'Clé du champ', 'Clave del campo', 'Chave do campo', '字段键名', 'مفتاح الحقل' ],
			'Field Label' => [ 'Field Label', 'Field Label', 'Libellé du champ', 'Lebo ya Sehemu', 'Libellé du champ', 'Etiqueta del campo', 'Rótulo do campo', '字段标签', 'تسمية الحقل' ],
			'Key' => [ 'Key', 'Key', 'Clé', 'Ufunguo', 'Clé', 'Clave', 'Chave', '键', 'المفتاح' ],
			'Label' => [ 'Label', 'Label', 'Libellé', 'Lebo', 'Libellé', 'Etiqueta', 'Rótulo', '标签', 'التسمية' ],
			'Input Type' => [ 'Input Type', 'Input Type', 'Type de saisie', 'Aina ya Uingizaji', 'Type de saisie', 'Tipo de entrada', 'Tipo de entrada', '输入类型', 'نوع الإدخال' ],
			'Display Order' => [ 'Display Order', 'Display Order', 'Ordre d’affichage', 'Mpangilio wa Kuonyesha', 'Ordre d’affichage', 'Orden de visualización', 'Ordem de exibição', '显示顺序', 'ترتيب العرض' ],
			'Helper Hint (optional)' => [ 'Helper Hint (optional)', 'Helper Hint (optional)', 'Aide à la saisie (optionnel)', 'Kidokezo (si lazima)', 'Texte d’aide (optionnel)', 'Texto de ayuda (opcional)', 'Dica de ajuda (opcional)', '帮助提示（可选）', 'نص إرشادي (اختياري)' ],
			'Options (one per line)' => [ 'Options (one per line)', 'Options (one per line)', 'Options (une par ligne)', 'Chaguo (moja kwa mstari)', 'Options (une par ligne)', 'Opciones (una por línea)', 'Opções (uma por linha)', '选项（每行一个）', 'الخيارات (خيار واحد في كل سطر)' ],
			'Include in Exports' => [ 'Include in Exports', 'Include in Exports', 'Inclure dans les exports', 'Jumuisha kwenye Uhamishaji', 'Inclure dans les exports', 'Incluir en exportaciones', 'Incluir nas exportações', '包含在导出中', 'تضمين في التصدير' ],
			'Target Form' => [ 'Target Form', 'Target Form', 'Formulaire cible', 'Fomu Lengwa', 'Formulaire cible', 'Formulario destino', 'Formulário de destino', '目标表单', 'النموذج المستهدف' ],
			'Form' => [ 'Form', 'Form', 'Formulaire', 'Fomu', 'Formulaire', 'Formulario', 'Formulário', '表单', 'النموذج' ],
			'Fields' => [ 'Fields', 'Fields', 'Champs', 'Sehemu', 'Champs', 'Campos', 'Campos', '字段', 'الحقول' ],
			'Has Records (Protected)' => [ 'Has Records (Protected)', 'Has Records (Protected)', 'Contient des fiches (Protégé)', 'Ina Rekodi (Imelindwa)', 'Contient des fiches (Protégé)', 'Tiene registros (Protegido)', 'Possui registros (Protegido)', '已有记录（受保护）', 'يحتوي على سجلات (محمي)' ],
			'Required for your role' => [ 'Required for your role', 'Required for your role', 'Requis pour votre rôle', 'Inahitajika kwa jukumu lako', 'Requis pour votre rôle', 'Requerido para su rol', 'Obrigatório para sua função', '您的角色必填', 'مطلوب لدورك' ],
			'Data Quality & Completeness Scorecard' => [ 'Data Quality & Completeness Scorecard', 'Data Quality & Completeness Scorecard', 'Score de qualité & complétude des données', 'Kadi ya Ubora na Ukamilifu wa Data', 'Score de qualité & complétude des données', 'Calidad y completitud de datos', 'Qualidade e completude dos dados', '数据质量与完整度评分卡', 'بطاقة جودة واكتمال البيانات' ],
			'Loading scorecard' => [ 'Loading scorecard', 'Loading scorecard', 'Chargement du score de qualité', 'Inapakia kadi ya ubora', 'Chargement du tableau de qualité', 'Cargando scorecard', 'Carregando painel de qualidade', '正在加载评分卡', 'جارٍ تحميل بطاقة الجودة' ],
			'Quality views' => [ 'Quality views', 'Quality views', 'Vues qualité', 'Mionekano ya ubora', 'Vues qualité', 'Vistas de calidad', 'Visões de qualidade', '质量视图', 'عروض الجودة' ],
			'Field Completeness' => [ 'Field Completeness', 'Field Completeness', 'Complétude des champs', 'Ukamilifu wa Sehemu', 'Complétude des champs', 'Completitud de campos', 'Completude dos campos', '字段完整度', 'اكتمال الحقول' ],
			'Anomalies' => [ 'Anomalies', 'Anomalies', 'Anomalies', 'Kasoro', 'Anomalies', 'Anomalías', 'Anomalias', '异常项', 'الشذوذات' ],
			'Open Flags' => [ 'Open Flags', 'Open Flags', 'Alertes ouvertes', 'Alama Wazi', 'Signalements ouverts', 'Alertas abiertas', 'Alertas abertos', '待处理标记', 'التنبيهات المفتوحة' ],
			'Duplicate Churches' => [ 'Duplicate Churches', 'Duplicate Churches', 'Églises en double', 'Makanisa Yanayorudiwa', 'Églises en double', 'Iglesias duplicadas', 'Igrejas duplicadas', '重复教会', 'الكنائس المكررة' ],
			'No active data quality anomalies detected.' => [ 'No active data quality anomalies detected.', 'No active data quality anomalies detected.', 'Aucune anomalie de qualité détectée.', 'Hakuna kasoro za ubora wa data zilizogunduliwa.', 'Aucune anomalie de qualité détectée.', 'No se detectaron anomalías activas de calidad.', 'Nenhuma anomalia de qualidade detectada.', '未检测到活跃的数据质量异常。', 'لم يتم رصد أي شذوذات في جودة البيانات.' ],
			'No potential duplicate churches found.' => [ 'No potential duplicate churches found.', 'No potential duplicate churches found.', 'Aucun doublon d’église potentiel trouvé.', 'Hakuna makanisa yanayoweza kuwa nakala.', 'Aucun doublon d’église potentiel trouvé.', 'No se encontraron posibles iglesias duplicadas.', 'Nenhuma possível igreja duplicada encontrada.', '未发现潜在重复教会。', 'لم يتم العثور على كنائس مكررة محتملة.' ],
			'No quality scorecard records found for the active scope.' => [ 'No quality scorecard records found for the active scope.', 'No quality scorecard records found for the active scope.', 'Aucune fiche qualité pour ce périmètre.', 'Hakuna rekodi za ubora kwa wigo huu.', 'Aucune fiche qualité pour ce périmètre.', 'No hay registros de calidad para el alcance activo.', 'Nenhum registro de qualidade encontrado para o escopo ativo.', '当前范围内暂无质量评分记录。', 'لا توجد سجلات جودة للنطاق النشط.' ],
			'Automated detection for outlier ratios, date anomalies, overdue reports, missing stories, and duplicate churches.' => [ 'Automated detection for outlier ratios, date anomalies, overdue reports, missing stories, and duplicate churches.', 'Automated detection for outlier ratios, date anomalies, overdue reports, missing stories, and duplicate churches.', 'Détection automatique des ratios anormaux, dates incohérentes, retards, récits manquants et doublons.', 'Utambuzi wa kiotomatiki wa uwiano usio wa kawaida, kasoro za tarehe, ripoti zilizochelewa, shuhuda zilizokosekana na makanisa yaliyorudiwa.', 'Détection automatique des écarts, anomalies de dates, retards, récits manquants et doublons.', 'Detección automática de valores atípicos, fechas anómalas, retrasos, testimonios faltantes y duplicados.', 'Detecção automática de desvios, datas anômalas, atrasos, testemunhos ausentes e duplicidades.', '自动检测异常比例、日期异常、逾期报告、缺失见证与重复教会。', 'كشف تلقائي للنسب الشاذة وتواريخ غير متسقة وتقارير متأخرة وقصص مفقودة وكنائس مكررة.' ],
			'Re-scan' => [ 'Re-scan', 'Re-scan', 'Réanalyser', 'Changanua tena', 'Réanalyser', 'Volver a analizar', 'Reanalisar', '重新扫描', 'إعادة الفحص' ],
			'Data Integrity' => [ 'Data Integrity', 'Data Integrity', 'Intégrité des données', 'Uadilifu wa Data', 'Intégrité des données', 'Integridad de datos', 'Integridade dos dados', '数据完整性', 'سلامة البيانات' ],
			'Background Jobs' => [ 'Background Jobs', 'Background Jobs', 'Tâches en arrière-plan', 'Kazi za Chinichini', 'Tâches en arrière-plan', 'Tareas en segundo plano', 'Tarefas em segundo plano', '后台任务', 'المهام الخلفية' ],
			'Monitor async CSV exports and multi-year rollup rebuilds.' => [ 'Monitor async CSV exports and multi-year rollup rebuilds.', 'Monitor async CSV exports and multi-year rollup rebuilds.', 'Suivez les exports CSV asynchrones et les recalculs pluriannuels.', 'Fuatilia uhamishaji wa CSV na ujenzi upya wa takwimu za miaka mingi.', 'Suivez les exports CSV asynchrones et la reconstruction des agrégats.', 'Supervise exportaciones CSV asíncronas y recálculos multianuales.', 'Acompanhe exportações CSV assíncronas e reconstruções de agregados.', '监控异步 CSV 导出与多年汇总重建任务。', 'راقب تصديرات CSV غير المتزامنة وإعادة بناء الملخصات متعددة السنوات.' ],
			'Export All (Background)' => [ 'Export All (Background)', 'Export All (Background)', 'Tout exporter (arrière-plan)', 'Hamisha Zote (Chinichini)', 'Tout exporter (arrière-plan)', 'Exportar todo (segundo plano)', 'Exportar tudo (segundo plano)', '全部导出（后台）', 'تصدير الكل (في الخلفية)' ],
			'Export failed' => [ 'Export failed', 'Export failed', 'Échec de l’export', 'Uhamishaji umeshindwa', 'Échec de l’export', 'Error en la exportación', 'Falha na exportação', '导出失败', 'فشل التصدير' ],
			'Export ready' => [ 'Export ready', 'Export ready', 'Export prêt', 'Uhamishaji uko tayari', 'Export prêt', 'Exportación lista', 'Exportação pronta', '导出已就绪', 'التصدير جاهز' ],
			'Exporting' => [ 'Exporting', 'Exporting', 'Exportation', 'Inahamisha', 'Exportation', 'Exportando', 'Exportando', '正在导出', 'جارٍ التصدير' ],
			'Background export progress' => [ 'Background export progress', 'Background export progress', 'Progression de l’export en arrière-plan', 'Maendeleo ya uhamishaji wa chinichini', 'Progression de l’export en arrière-plan', 'Progreso de exportación en segundo plano', 'Progresso da exportação em segundo plano', '后台导出进度', 'تقدم التصدير في الخلفية' ],
			'Dismiss export status' => [ 'Dismiss export status', 'Dismiss export status', 'Fermer le statut d’export', 'Ondoa hali ya uhamishaji', 'Fermer le statut d’export', 'Ocultar estado de exportación', 'Dispensar status da exportação', '关闭导出状态', 'إخفاء حالة التصدير' ],
			'Rebuild Rollups' => [ 'Rebuild Rollups', 'Rebuild Rollups', 'Recalculer les agrégats', 'Jenga Upya Takwimu', 'Reconstruire les agrégats', 'Reconstruir agregados', 'Reconstruir agregados', '重建汇总数据', 'إعادة بناء الملخصات' ],
			'No background jobs have been queued yet.' => [ 'No background jobs have been queued yet.', 'No background jobs have been queued yet.', 'Aucune tâche en attente pour le moment.', 'Hakuna kazi za chinichini zilizopangwa bado.', 'Aucune tâche en file d’attente pour le moment.', 'Aún no hay tareas en segundo plano en cola.', 'Nenhuma tarefa em segundo plano na fila ainda.', '暂无排队的后台任务。', 'لم تُدرج أي مهام خلفية بعد.' ],
			'Job' => [ 'Job', 'Job', 'Tâche', 'Kazi', 'Tâche', 'Tarea', 'Tarefa', '任务', 'المهمة' ],
			'Queued' => [ 'Queued', 'Queued', 'En file d’attente', 'Imepangwa', 'En file d’attente', 'En cola', 'Na fila', '已排队', 'في الانتظار' ],
			'Queuing...' => [ 'Queuing...', 'Queuing...', 'Mise en file...', 'Inapanga...', 'Mise en file...', 'Poniendo en cola...', 'Enfileirando...', '正在排队...', 'جارٍ الإدراج...' ],
			'Columns' => [ 'Columns', 'Columns', 'Colonnes', 'Safu wima', 'Colonnes', 'Columnas', 'Colunas', '列', 'الأعمدة' ],
			'National Setup' => [ 'National Setup', 'National Setup', 'Configuration nationale', 'Usanidi wa Taifa', 'Configuration nationale', 'Configuración nacional', 'Configuração nacional', '国家初始化设置', 'إعداد الدولة' ],
			'Setup progress' => [ 'Setup progress', 'Setup progress', 'Progression de la configuration', 'Maendeleo ya usanidi', 'Progression de la configuration', 'Progreso de configuración', 'Progresso da configuração', '设置进度', 'تقدم الإعداد' ],
			'Leaving targets at 0 lets you enter your dashboard now and set annual targets later in Strategic Plan.' => [ 'Leaving targets at 0 lets you enter your dashboard now and set annual targets later in Strategic Plan.', 'Leaving targets at 0 lets you enter your dashboard now and set annual targets later in Strategic Plan.', 'Laisser les objectifs à 0 vous permet d’accéder au tableau de bord et de les définir plus tard.', 'Kuacha malengo kuwa 0 kunakuwezesha kuingia sasa na kuweka malengo baadaye kwenye Mpango Mkakati.', 'Laisser les objectifs à 0 permet d’entrer maintenant et de les définir plus tard dans le Plan stratégique.', 'Dejar las metas en 0 le permite entrar ahora y fijarlas luego en el Plan Estratégico.', 'Deixar as metas em 0 permite entrar agora e defini-las depois no Plano Estratégico.', '将目标保留为 0 可立即进入仪表板，稍后在战略规划中设置年度目标。', 'ترك الأهداف عند 0 يتيح لك دخول لوحة القيادة الآن وتحديدها لاحقاً في الخطة الاستراتيجية.' ],
			'Programs & lifecycle' => [ 'Programs & lifecycle', 'Programs & lifecycle', 'Programmes & cycle de vie', 'Programu na mzunguko', 'Programmes & cycle de vie', 'Programas y ciclo de vida', 'Programas e ciclo de vida', '项目与周期', 'البرامج ودورة الحياة' ],
			'Programs Tracked' => [ 'Programs Tracked', 'Programs Tracked', 'Programmes suivis', 'Programu Zinazofuatiliwa', 'Programmes suivis', 'Programas rastreados', 'Programas monitorados', '追踪项目数', 'البرامج المتابَعة' ],
			'Level' => [ 'Level', 'Level', 'Niveau', 'Kiwango', 'Niveau', 'Nivel', 'Nível', '层级', 'المستوى' ],
			'National Zones & Field Mapping' => [ 'National Zones & Field Mapping', 'National Zones & Field Mapping', 'Zones nationales & cartographie', 'Kanda za Taifa na Ramani', 'Zones nationales & cartographie', 'Zonas nacionales y mapeo', 'Zonas nacionais e mapeamento', '国家区域与实地映射', 'المناطق الوطنية والخرائط الميدانية' ],
			'Offline Items to Review' => [ 'Offline Items to Review', 'Offline Items to Review', 'Éléments hors ligne à vérifier', 'Vipengee vya Nje ya Mtandao vya Kukagua', 'Éléments hors ligne à vérifier', 'Elementos sin conexión por revisar', 'Itens offline para revisar', '待审核离线记录', 'عناصر غير متصلة للمراجعة' ],
			'Nothing needs review. Every offline item was sent or is still waiting to sync.' => [ 'Nothing needs review. Every offline item was sent or is still waiting to sync.', 'Nothing needs review. Every offline item was sent or is still waiting to sync.', 'Rien à vérifier. Chaque élément hors ligne a été envoyé ou attend sa synchronisation.', 'Hakuna kinachohitaji ukaguzi. Kila kitu kimetumwa au kinasubiri kusawazishwa.', 'Rien à vérifier. Tous les éléments hors ligne ont été envoyés ou attendent la synchronisation.', 'Nada requiere revisión. Todo se envió o espera sincronización.', 'Nada precisa de revisão. Todos os itens offline foram enviados ou aguardam sincronização.', '无需审核。所有离线记录已发送或正等待同步。', 'لا يوجد ما يحتاج مراجعة. تم إرسال جميع العناصر أو هي بانتظار المزامنة.' ],
			'You saved these while offline, but the server did not accept them, so they are not in the portal yet. They stay on this device until you act: download a copy to re-enter the details, try again once the problem is fixed, or discard them. Signing out clears them from this device.' => [ 'You saved these while offline, but the server did not accept them, so they are not in the portal yet. They stay on this device until you act: download a copy to re-enter the details, try again once the problem is fixed, or discard them. Signing out clears them from this device.', 'You saved these while offline, but the server did not accept them, so they are not in the portal yet. They stay on this device until you act: download a copy to re-enter the details, try again once the problem is fixed, or discard them. Signing out clears them from this device.', 'Enregistrés hors ligne mais refusés par le serveur. Ils restent sur cet appareil jusqu’à votre action : téléchargez une copie, réessayez ou supprimez-les. La déconnexion les efface.', 'Ulihifadhi haya ukiwa nje ya mtandao lakini seva ilikataa. Yatasalia kwenye kifaa hiki hadi uchukue hatua: pakua nakala, jaribu tena au yafute. Kuondoka kutayafuta.', 'Enregistrés hors ligne mais refusés par le serveur. Ils restent sur cet appareil jusqu’à votre action : téléchargez une copie, réessayez ou supprimez-les. La déconnexion les efface.', 'Guardados sin conexión pero rechazados por el servidor. Permanecen en este dispositivo hasta que descargue una copia, reintente o los descarte. Cerrar sesión los borra.', 'Salvos offline, mas recusados pelo servidor. Permanecem neste dispositivo até você baixar uma cópia, tentar novamente ou descartar. Sair os apaga.', '这些记录在离线时保存，但未被服务器接收。在您下载副本、重试或丢弃前它们将留在此设备；退出登录会清除它们。', 'تم حفظ هذه العناصر دون اتصال لكن الخادم لم يقبلها. ستبقى على جهازك حتى تنزّل نسخة أو تعيد المحاولة أو تتجاهلها، وسيؤدي تسجيل الخروج إلى مسحها.' ],
			'Sync Offline Queue Now' => [ 'Sync Offline Queue Now', 'Sync Offline Queue Now', 'Synchroniser maintenant', 'Sawazisha Foleni Sasa', 'Synchroniser la file maintenant', 'Sincronizar cola ahora', 'Sincronizar fila agora', '立即同步离线队列', 'مزامنة قائمة الانتظار الآن' ],
			'Syncing...' => [ 'Syncing...', 'Syncing...', 'Synchronisation...', 'Inasawazisha...', 'Synchronisation...', 'Sincronizando...', 'Sincronizando...', '正在同步...', 'جارٍ المزامنة...' ],
			'Network' => [ 'Network', 'Network', 'Réseau', 'Mtandao', 'Réseau', 'Red', 'Rede', '网络', 'الشبكة' ],
			'Alerts & Browser Push' => [ 'Alerts & Browser Push', 'Alerts & Browser Push', 'Alertes & Notifications Push', 'Arifa na Arifa za Kivinjari', 'Alertes & Notifications Push', 'Alertas y notificaciones Push', 'Alertas e notificações Push', '提醒与浏览器推送', 'التنبيهات وإشعارات المتصفح' ],
			'Browser Push Alerts' => [ 'Browser Push Alerts', 'Browser Push Alerts', 'Notifications Push navigateur', 'Arifa za Kivinjari', 'Notifications Push navigateur', 'Notificaciones Push del navegador', 'Notificações Push do navegador', '浏览器推送提醒', 'إشعارات المتصفح الفورية' ],
			'Enable Browser Push' => [ 'Enable Browser Push', 'Enable Browser Push', 'Activer les notifications Push', 'Washa Arifa za Kivinjari', 'Activer les notifications Push', 'Activar notificaciones Push', 'Ativar notificações Push', '启用浏览器推送', 'تفعيل إشعارات المتصفح' ],
			'Disable Push' => [ 'Disable Push', 'Disable Push', 'Désactiver les notifications', 'Zima Arifa', 'Désactiver le Push', 'Desactivar Push', 'Desativar Push', '关闭推送', 'تعطيل الإشعارات' ],
			'Enabling...' => [ 'Enabling...', 'Enabling...', 'Activation...', 'Inawasha...', 'Activation...', 'Activando...', 'Ativando...', '正在启用...', 'جارٍ التفعيل...' ],
			'Push Notification Triggers' => [ 'Push Notification Triggers', 'Push Notification Triggers', 'Déclencheurs de notifications', 'Vichocheo vya Arifa', 'Déclencheurs de notifications', 'Disparadores de notificaciones', 'Gatilhos de notificações', '推送通知触发条件', 'مُشغّلات الإشعارات الفورية' ],
			'Push alerts are not supported in this browser.' => [ 'Push alerts are not supported in this browser.', 'Push alerts are not supported in this browser.', 'Les notifications Push ne sont pas prises en charge par ce navigateur.', 'Arifa za Push hazitumiki kwenye kivinjari hiki.', 'Les notifications Push ne sont pas prises en charge par ce navigateur.', 'Las alertas Push no son compatibles con este navegador.', 'Alertas Push não são suportados neste navegador.', '当前浏览器不支持推送提醒。', 'إشعارات الدفع غير مدعومة في هذا المتصفح.' ],
			'Push server keys unavailable on this host.' => [ 'Push server keys unavailable on this host.', 'Push server keys unavailable on this host.', 'Clés serveur Push indisponibles sur cet hôte.', 'Funguo za seva ya arifa hazipatikani hapa.', 'Clés serveur Push indisponibles sur cet hôte.', 'Claves de servidor Push no disponibles en este host.', 'Chaves de servidor Push indisponíveis neste host.', '此服务器未配置推送密钥。', 'مفاتيح خادم الإشعارات غير متوفرة على هذا المضيف.' ],
			'Receive instant milestone & story alerts when offline or in another tab.' => [ 'Receive instant milestone & story alerts when offline or in another tab.', 'Receive instant milestone & story alerts when offline or in another tab.', 'Recevez des alertes instantanées d’étapes et de témoignages en arrière-plan.', 'Pokea arifa za haraka za hatua na shuhuda ukiwa nje ya mtandao au kwenye kichupo kingine.', 'Recevez des alertes instantanées d’étapes et de récits en arrière-plan.', 'Reciba alertas instantáneas de hitos y testimonios sin conexión o en otra pestaña.', 'Receba alertas instantâneos de marcos e testemunhos offline ou em outra aba.', '在离线或切换标签页时接收即时里程碑与见证提醒。', 'استقبل تنبيهات فورية للإنجازات والقصص عند عدم الاتصال أو في تبويب آخر.' ],
			'Manage automated email briefings, push triggers, and queued offline records.' => [ 'Manage automated email briefings, push triggers, and queued offline records.', 'Manage automated email briefings, push triggers, and queued offline records.', 'Gérez les résumés par e-mail, les notifications Push et la file hors ligne.', 'Simamia muhtasari wa barua pepe, vichocheo vya arifa na rekodi za nje ya mtandao.', 'Gérez les synthèses par e-mail, les déclencheurs Push et les éléments hors ligne.', 'Administre resúmenes automáticos por correo, alertas Push y registros sin conexión.', 'Gerencie resumos por e-mail, gatilhos Push e registros offline na fila.', '管理自动邮件简报、推送触发器与离线队列记录。', 'إدارة الملخصات البريدية التلقائية ومشغلات الإشعارات وسجلات الانتظار غير المتصلة.' ],
			'Send test notification' => [ 'Send test notification', 'Send test notification', 'Envoyer une notification test', 'Tuma arifa ya majaribio', 'Envoyer une notification test', 'Enviar notificación de prueba', 'Enviar notificação de teste', '发送测试通知', 'إرسال إشعار تجريبي' ],
			'Low Stock Alerts' => [ 'Low Stock Alerts', 'Low Stock Alerts', 'Alertes de stock faible', 'Arifa za Hifadhi Ndogo', 'Alertes de stock faible', 'Alertas de stock bajo', 'Alertas de estoque baixo', '低库存提醒', 'تنبيهات انخفاض المخزون' ],
			'Milestone & graduation alerts' => [ 'Milestone & graduation alerts', 'Milestone & graduation alerts', 'Alertes d’étapes & remises de diplômes', 'Arifa za hatua na mahafali', 'Alertes d’étapes & diplômes', 'Alertas de hitos y graduaciones', 'Alertas de marcos e formaturas', '里程碑与结业提醒', 'تنبيهات الإنجازات والتخرج' ],
			'Overdue classes alerts' => [ 'Overdue classes alerts', 'Overdue classes alerts', 'Alertes de classes en retard', 'Arifa za madarasa yaliyochelewa', 'Alertes de classes en retard', 'Alertas de clases atrasadas', 'Alertas de turmas atrasadas', '逾期班级提醒', 'تنبيهات الفصول المتأخرة' ],
			'Weekly Monday digest' => [ 'Weekly Monday digest', 'Weekly Monday digest', 'Résumé hebdomadaire du lundi', 'Muhtasari wa kila Jumatatu', 'Résumé hebdomadaire du lundi', 'Resumen semanal de los lunes', 'Resumo semanal de segunda-feira', '每周一摘要', 'ملخص الإثنين الأسبوعي' ],
			'Countdown' => [ 'Countdown', 'Countdown', 'Compte à rebours', 'Kuhesabu chini', 'Compte à rebours', 'Cuenta regresiva', 'Contagem regressiva', '倒计时', 'العد التنازلي' ],
		];
		$locales = [ 'en-GB', 'en-US', 'fr-AF', 'sw', 'fr', 'es', 'pt', 'zh', 'ar' ];
		$base = array_fill_keys( $locales, [] );
		foreach ( $entries as $key => $row ) {
			foreach ( $locales as $idx => $loc ) {
				$base[ $loc ][ $key ] = $row[ $idx ];
			}
		}

		foreach ( $custom as $locale => $entries ) {
			if ( isset( $base[ $locale ] ) && is_array( $entries ) ) {
				$base[ $locale ] = array_merge( $base[ $locale ], $entries );
			}
		}

		return $base;
	}

	/**
	 * Returns only admin-authored custom translation overrides keyed by canonical locale,
	 * leaving the static dictionary bundled in the React client to avoid redundant bootstrap weight.
	 *
	 * @return array<string, array<string, string>>
	 */
	public static function get_custom_overrides(): array {
		$custom = get_option( 'eemts_custom_translations', [] );
		if ( ! is_array( $custom ) ) {
			$custom = [];
		}
		$locales = array_keys( self::SUPPORTED_LOCALES );
		$out     = array_fill_keys( $locales, [] );
		foreach ( $custom as $locale => $entries ) {
			if ( isset( $out[ $locale ] ) && is_array( $entries ) ) {
				foreach ( $entries as $key => $val ) {
					if ( is_string( $key ) && '' !== $key && is_string( $val ) && '' !== $val ) {
						$out[ $locale ][ $key ] = $val;
					}
				}
			}
		}
		return $out;
	}

	public static function normalize_locale( string $locale ): string {
		$trim = trim( $locale );
		return isset( self::SUPPORTED_LOCALES[ $trim ] ) ? $trim : 'en-US';
	}

	public static function translate( string $text, string $locale = 'en-US' ): string {
		$loc  = self::normalize_locale( $locale );
		$dict = self::get_dictionary();
		return $dict[ $loc ][ $text ] ?? $text;
	}

	/** Option holding the daily string budget (0 = unlimited). */
	public const OPTION_DAILY_BUDGET = 'eemts_translate_daily_budget';
	/** Option holding today's usage: ['date' => 'Y-m-d', 'count' => int]. */
	public const OPTION_USAGE = 'eemts_translate_usage';
	public const DEFAULT_DAILY_BUDGET = 20000;

	public static function daily_translation_budget(): int {
		$raw = get_option( self::OPTION_DAILY_BUDGET, self::DEFAULT_DAILY_BUDGET );
		$val = is_numeric( $raw ) ? (int) $raw : self::DEFAULT_DAILY_BUDGET;
		return max( 0, $val );
	}

	/**
	 * Today's machine-translation usage (UTC day).
	 *
	 * @return array{date: string, count: int, budget: int}
	 */
	public static function translation_usage_today(): array {
		$today = gmdate( 'Y-m-d' );
		$usage = get_option( self::OPTION_USAGE, [] );
		$count = ( is_array( $usage ) && ( $usage['date'] ?? '' ) === $today ) ? (int) ( $usage['count'] ?? 0 ) : 0;
		return [ 'date' => $today, 'count' => $count, 'budget' => self::daily_translation_budget() ];
	}

	/**
	 * Reserve up to $wanted strings from today's budget and return how many
	 * may go to the provider. Alerts admins once a day when the budget runs out.
	 */
	public static function consume_translation_budget( int $wanted ): int {
		if ( $wanted <= 0 ) {
			return 0;
		}
		$usage  = self::translation_usage_today();
		$budget = $usage['budget'];
		if ( 0 === $budget ) {
			$allowed = $wanted;
		} else {
			$allowed = max( 0, min( $wanted, $budget - $usage['count'] ) );
		}
		if ( $allowed > 0 ) {
			update_option( self::OPTION_USAGE, [ 'date' => $usage['date'], 'count' => $usage['count'] + $allowed ], false );
		}
		if ( $allowed < $wanted ) {
			$flag = 'eemts_translate_budget_alerted_' . $usage['date'];
			if ( ! get_transient( $flag ) ) {
				set_transient( $flag, 1, DAY_IN_SECONDS );
				SystemLogger::error(
					'translation',
					"Daily machine-translation budget of {$budget} strings reached. Untranslated text is shown in the source language until tomorrow (UTC). Raise the budget in Settings if this is expected.",
					[ 'budget' => $budget, 'used' => $usage['count'] + $allowed ]
				);
			}
		}
		return $allowed;
	}

	/**
	 * Normalizes a Gemini model identifier, stripping any leading 'models/' prefix
	 * and replacing empty or deprecated models with DEFAULT_GEMINI_MODEL.
	 */
	public static function normalize_gemini_model( string $model ): string {
		$clean = trim( $model );
		if ( stripos( $clean, 'models/' ) === 0 ) {
			$clean = trim( substr( $clean, 7 ) );
		}
		if ( '' === $clean || in_array( strtolower( $clean ), self::DEPRECATED_GEMINI_MODELS, true ) ) {
			return self::DEFAULT_GEMINI_MODEL;
		}
		return $clean;
	}

	/**
	 * Migrates any saved deprecated or prefixed Gemini model option to its normalized form.
	 * Returns true if the stored option was updated.
	 */
	public static function migrate_deprecated_gemini_model(): bool {
		$stored = get_option( self::OPTION_GEMINI_MODEL, null );
		if ( ! is_string( $stored ) ) {
			return false;
		}
		$normalized = self::normalize_gemini_model( $stored );
		if ( $normalized !== $stored ) {
			update_option( self::OPTION_GEMINI_MODEL, $normalized, false );
			return true;
		}
		return false;
	}

	/**
	 * Resolves the active Gemini model, normalizing and updating a deprecated stored option if present.
	 */
	public static function resolve_gemini_model(): string {
		$stored = get_option( self::OPTION_GEMINI_MODEL, null );
		if ( is_string( $stored ) ) {
			$normalized = self::normalize_gemini_model( $stored );
			if ( $normalized !== $stored ) {
				update_option( self::OPTION_GEMINI_MODEL, $normalized, false );
			}
			return $normalized;
		}
		return self::DEFAULT_GEMINI_MODEL;
	}

	/**
	 * Maps an EEMTS locale code to the Azure AI Translator v3.0 target language code.
	 */
	public static function azure_locale_code( string $loc ): string {
		$norm = self::normalize_locale( $loc );
		return self::SUPPORTED_LOCALES[ $norm ]['azure_code'] ?? 'en';
	}

	/**
	 * Validates an Azure AI Translator endpoint URL (HTTPS-only, SSRF-safe).
	 * Blank input falls back to DEFAULT_AZURE_ENDPOINT; invalid URLs return ''.
	 */
	public static function validate_azure_endpoint( string $raw ): string {
		$clean = trim( $raw );
		if ( '' === $clean ) {
			return self::DEFAULT_AZURE_ENDPOINT;
		}
		if ( preg_match( '/[\x00-\x1F\x7F]/', $clean ) ) {
			return '';
		}

		$parts = function_exists( 'wp_parse_url' ) ? wp_parse_url( $clean ) : parse_url( $clean );
		if ( ! is_array( $parts ) ) {
			return '';
		}
		$scheme = strtolower( (string) ( $parts['scheme'] ?? '' ) );
		if ( 'https' !== $scheme ) {
			return '';
		}
		if ( isset( $parts['user'] ) || isset( $parts['pass'] ) ) {
			return '';
		}
		$host = strtolower( rtrim( (string) ( $parts['host'] ?? '' ), '.' ) );
		if ( '' === $host ) {
			return '';
		}

		$ip_candidate = trim( $host, '[]' );
		if (
			'localhost' === $ip_candidate
			|| str_ends_with( $ip_candidate, '.localhost' )
			|| str_ends_with( $ip_candidate, '.local' )
			|| str_ends_with( $ip_candidate, '.localdomain' )
			|| str_ends_with( $ip_candidate, '.internal' )
		) {
			return '';
		}

		if ( filter_var( $ip_candidate, FILTER_VALIDATE_IP ) !== false ) {
			if ( filter_var( $ip_candidate, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 ) !== false ) {
				if ( filter_var( $ip_candidate, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE ) === false ) {
					return '';
				}
				// Also block CGNAT 100.64.0.0/10 and explicit loopback/link-local/unspecified prefixes.
				$octets = array_map( 'intval', explode( '.', $ip_candidate ) );
				if (
					count( $octets ) !== 4
					|| 0 === $octets[0]
					|| 127 === $octets[0]
					|| 10 === $octets[0]
					|| ( 169 === $octets[0] && 254 === $octets[1] )
					|| ( 172 === $octets[0] && $octets[1] >= 16 && $octets[1] <= 31 )
					|| ( 192 === $octets[0] && 168 === $octets[1] )
					|| ( 100 === $octets[0] && $octets[1] >= 64 && $octets[1] <= 127 )
				) {
					return '';
				}
			} elseif ( filter_var( $ip_candidate, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6 ) !== false ) {
				if ( filter_var( $ip_candidate, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE ) === false ) {
					return '';
				}
				$packed = @inet_pton( $ip_candidate );
				if ( false === $packed || 16 !== strlen( $packed ) ) {
					return '';
				}
				$b0 = ord( $packed[0] );
				$b1 = ord( $packed[1] );
				// Reject :: / ::1, ULA fc00::/7, link-local fe80::/10, and IPv4-mapped ::ffff:0:0/96 with non-public IPv4.
				$is_unspec_or_loopback = ( str_repeat( "\x00", 15 ) . "\x00" === $packed ) || ( str_repeat( "\x00", 15 ) . "\x01" === $packed );
				$is_ula                = ( $b0 & 0xFE ) === 0xFC;
				$is_link_local         = ( $b0 === 0xFE ) && ( ( $b1 & 0xC0 ) === 0x80 );
				$is_v4_mapped          = ( substr( $packed, 0, 12 ) === str_repeat( "\x00", 10 ) . "\xff\xff" );
				if ( $is_unspec_or_loopback || $is_ula || $is_link_local ) {
					return '';
				}
				if ( $is_v4_mapped ) {
					$v4 = inet_ntop( substr( $packed, 12, 4 ) );
					if ( false === $v4 || filter_var( $v4, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE ) === false ) {
						return '';
					}
				}
			}
		}

		if ( function_exists( 'wp_http_validate_url' ) && ! wp_http_validate_url( $clean ) ) {
			return '';
		}

		return $clean;
	}

	/**
	 * Returns the validated Azure AI Translator endpoint URL (constant override takes precedence).
	 */
	public static function get_azure_endpoint(): string {
		$raw = defined( 'EEMTS_TRANSLATE_AZURE_ENDPOINT' )
			? (string) constant( 'EEMTS_TRANSLATE_AZURE_ENDPOINT' )
			: (string) get_option( self::OPTION_AZURE_ENDPOINT, '' );
		$valid = self::validate_azure_endpoint( $raw );
		return '' !== $valid ? $valid : self::DEFAULT_AZURE_ENDPOINT;
	}

	/**
	 * Returns the trimmed Azure AI Translator region slug (constant override takes precedence).
	 */
	public static function get_azure_region(): string {
		$raw = defined( 'EEMTS_TRANSLATE_AZURE_REGION' )
			? (string) constant( 'EEMTS_TRANSLATE_AZURE_REGION' )
			: (string) get_option( self::OPTION_AZURE_REGION, '' );
		return trim( $raw );
	}

	/**
	 * Normalizes an Azure endpoint base and builds the v3.0 HTML translate request URL.
	 */
	public static function build_azure_translate_url( string $endpoint, string $azure_to ): string {
		$parts = function_exists( 'wp_parse_url' ) ? wp_parse_url( trim( $endpoint ) ) : parse_url( trim( $endpoint ) );
		if ( ! is_array( $parts ) || empty( $parts['scheme'] ) || empty( $parts['host'] ) ) {
			$parts = parse_url( self::DEFAULT_AZURE_ENDPOINT );
		}
		$scheme = strtolower( (string) ( $parts['scheme'] ?? 'https' ) );
		$host   = (string) ( $parts['host'] ?? 'api.cognitive.microsofttranslator.com' );
		$port   = isset( $parts['port'] ) ? ':' . (int) $parts['port'] : '';
		$path   = rtrim( (string) ( $parts['path'] ?? '' ), '/' );

		if ( strlen( $path ) >= 10 && strcasecmp( substr( $path, -10 ), '/translate' ) === 0 ) {
			$path = rtrim( substr( $path, 0, -10 ), '/' );
		}
		if ( preg_match( '/\.cognitiveservices\.azure\.com$/i', $host ) && stripos( $path, '/translator/text/v3.0' ) === false ) {
			$path .= '/translator/text/v3.0';
		}

		return $scheme . '://' . $host . $port . $path . '/translate?api-version=3.0&from=en&to=' . rawurlencode( $azure_to ) . '&textType=html';
	}

	private static function normalize_provider( string $provider ): string {
		$clean = strtolower( trim( $provider ) );
		return in_array( $clean, [ 'gemini', 'azure', 'google_v2', 'ollama' ], true ) ? $clean : 'gemini';
	}

	/**
	 * Returns true when the given translation provider has its required credentials/URL configured.
	 */
	public static function is_provider_configured( string $provider ): bool {
		$norm = strtolower( trim( $provider ) );
		if ( 'gemini' === $norm || 'google_v2' === $norm ) {
			return Crypto::get_secret_option( self::OPTION_API_KEY, 'EEMTS_TRANSLATE_API_KEY' ) !== '';
		}
		if ( 'azure' === $norm ) {
			return Crypto::get_secret_option( self::OPTION_AZURE_KEY, 'EEMTS_TRANSLATE_AZURE_KEY' ) !== '';
		}
		if ( 'ollama' === $norm ) {
			return trim( (string) get_option( self::OPTION_OLLAMA_URL, '' ) ) !== '';
		}
		return false;
	}

	/**
	 * Whether automatic secondary-provider failover is enabled (defaults to true).
	 */
	public static function is_failover_enabled(): bool {
		return '1' === (string) get_option( self::OPTION_FAILOVER_ENABLED, '1' );
	}

	/**
	 * Resolves the candidate secondary failover provider for the given primary provider, or ''.
	 */
	public static function resolve_secondary_provider( string $primary ): string {
		if ( ! self::is_failover_enabled() ) {
			return '';
		}
		$sec = strtolower( trim( (string) get_option( self::OPTION_SECONDARY_PROVIDER, 'auto' ) ) );
		if ( '' === $sec ) {
			$sec = 'auto';
		}
		if ( 'none' === $sec ) {
			return '';
		}
		if ( 'auto' === $sec ) {
			if ( 'gemini' === $primary ) {
				return 'azure';
			}
			if ( 'azure' === $primary ) {
				return 'gemini';
			}
			if ( 'google_v2' === $primary || 'ollama' === $primary ) {
				if ( self::is_provider_configured( 'gemini' ) ) {
					return 'gemini';
				}
				return self::is_provider_configured( 'azure' ) ? 'azure' : '';
			}
			return '';
		}
		if ( in_array( $sec, [ 'gemini', 'azure', 'google_v2', 'ollama' ], true ) && $sec !== $primary ) {
			return $sec;
		}
		return '';
	}

	/**
	 * Ordered list of configured providers in the active failover chain.
	 *
	 * @return list<string>
	 */
	public static function get_provider_chain(): array {
		$primary   = self::normalize_provider( (string) get_option( self::OPTION_PROVIDER, 'gemini' ) );
		$secondary = self::resolve_secondary_provider( $primary );
		$chain     = [];
		if ( self::is_provider_configured( $primary ) ) {
			$chain[] = $primary;
		}
		if ( '' !== $secondary && ! in_array( $secondary, $chain, true ) && self::is_provider_configured( $secondary ) ) {
			$chain[] = $secondary;
		}
		return $chain;
	}

	/**
	 * Must never call get_transient() or set_transient() (see TranslatorPrivacyTest).
	 */
	public static function is_server_translator_configured(): bool {
		return ! empty( self::get_provider_chain() );
	}

	/**
	 * Non-secret engine configuration and diagnostics snapshot for WP Admin / portal admin REST.
	 *
	 * @return array<string, mixed>
	 */
	public static function get_public_engine_status(): array {
		$primary        = self::normalize_provider( (string) get_option( self::OPTION_PROVIDER, 'gemini' ) );
		$secondary      = self::resolve_secondary_provider( $primary );
		$failover       = self::is_failover_enabled();
		$chain          = self::get_provider_chain();
		$gemini_model   = self::normalize_gemini_model( (string) get_option( self::OPTION_GEMINI_MODEL, self::DEFAULT_GEMINI_MODEL ) );
		$azure_endpoint = self::get_azure_endpoint();
		$azure_region   = self::get_azure_region();
		$usage          = self::translation_usage_today();
		$last_status    = function_exists( 'get_transient' ) ? get_transient( self::TRANSIENT_LAST_STATUS ) : false;
		if ( ! is_array( $last_status ) ) {
			$last_status = null;
		}

		return [
			'configured'      => ! empty( $chain ),
			'primary'         => $primary,
			'secondary'       => $secondary,
			'failoverEnabled' => $failover,
			'providerChain'   => $chain,
			'providers'       => [
				'gemini' => [
					'configured' => self::is_provider_configured( 'gemini' ),
					'model'      => $gemini_model,
					'api'        => 'interactions+generateContent',
				],
				'azure' => [
					'configured' => self::is_provider_configured( 'azure' ),
					'endpoint'   => $azure_endpoint,
					'region'     => $azure_region,
				],
				'google_v2' => [
					'configured' => self::is_provider_configured( 'google_v2' ),
				],
				'ollama' => [
					'configured' => self::is_provider_configured( 'ollama' ),
					'model'      => trim( (string) get_option( self::OPTION_OLLAMA_MODEL, 'qwen3:14b' ) ) ?: 'qwen3:14b',
				],
			],
			'glossaryCount'   => count( self::get_official_glossary_entries() ),
			'usageToday'      => $usage,
			'lastStatus'      => $last_status,
		];
	}

	/**
	 * Verbatim EEI proper names, program titles, acronyms, and founding years protected across all engines.
	 *
	 * @return list<string>
	 */
	private static function get_protected_eei_terms(): array {
		static $sorted = null;
		if ( null !== $sorted ) {
			return $sorted;
		}
		$terms = [
			'Evangelism Explosion International',
			'Evangelism Explosion',
			'Dr. D. James Kennedy',
			'Dr. Kennedy',
			'Coral Ridge Presbyterian Church',
			'DR Congo-East',
			'DR Congo-West',
			'EE DRC-East',
			'EE DRC-West',
			'DRC-East',
			'DRC-West',
			'Everyday Evangelism Leadership Clinic',
			'Share Your Faith Workshop',
			'Witnessing as a Way of Life',
			'EE for Generations',
			'EE Prison Ministry',
			'EE Flagship Church',
			'EE Changemakers',
			'Hope for Kids',
			'Discover Club',
			'Everyday Evangelism',
			'Share Life Today',
			'Equip America',
			'Congress of Nations',
			'Light the Nations',
			'EE Come and See',
			'Come and See',
			'Local Area Team',
			'Classic EE',
			'EE Refresh',
			'Faith Talks',
			'Youth EE',
			'Ethnic EE',
			'EE Flipchart',
			'Flipchart EE',
			'Prison EE',
			'Just EE',
			'EE Nation',
			'EEMTS',
			'XEE®',
			'XEE',
			'EE4G',
			'EEI',
			'CRPC',
			'HFK',
			'SYF',
			'OJT',
			'IFW',
			'SVP',
			'AVP',
			'CVP',
			'CEO',
			'CFO',
			'CCO',
			'CIO',
			'CDO',
			'CPO',
			'LTN',
			'SLT',
			'EA',
			'FT',
			'DC',
			'ND',
			'VP',
			'TB',
			'AB',
			'EE',
			'1962',
			'1972',
		];
		usort(
			$terms,
			static function ( string $a, string $b ): int {
				$cmp = strlen( $b ) <=> strlen( $a );
				return 0 !== $cmp ? $cmp : strcmp( $a, $b );
			}
		);
		$sorted = $terms;
		return $sorted;
	}

	/**
	 * Protects HTML tags, format placeholders, event codes, URLs, and verbatim EEI glossary terms
	 * with collision-free deterministic markers prior to calling a translation engine.
	 *
	 * @return array{prepared: string, tokens: array<string, string>, prefix: string, html_tags: list<string>, placeholders: list<string>}
	 */
	public static function protect_text_tokens( string $text, string $mode = 'azure' ): array {
		$prefix  = 'EEMTSX';
		$attempt = 0;
		while ( strpos( $text, $prefix ) !== false ) {
			$attempt++;
			$prefix = 'EEMTSX' . $attempt . 'Q';
		}

		$tag_regex    = '/(<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*?)?\/?>)/u';
		$parts        = preg_split( $tag_regex, $text, -1, PREG_SPLIT_DELIM_CAPTURE );
		if ( false === $parts ) {
			$parts = [ $text ];
		}

		$placeholder_regex = '/(?:\{\{[^{}]+\}\}|\{[a-zA-Z0-9_.-]+\}|%(?:\d+\$)?[+\-#0]*(?:\d+)?(?:\.\d+)?[bcdeEfFgGopsuxX]|(?:^|(?<=\s)):[a-zA-Z_][a-zA-Z0-9_]*\b)/u';
		$code_url_regex    = '/(?:https?:\/\/[^\s<>"\']+|(?:sharelife\.today|lightthenations\.world)\b|\b[A-Z]{2,6}-[A-Z]{2,6}-\d+\b)/u';
		$term_alts         = implode( '|', array_map( static fn ( string $t ): string => preg_quote( $t, '/' ), self::get_protected_eei_terms() ) );
		$glossary_regex    = '/(?<![A-Za-z0-9_])(?:' . $term_alts . ')(?![A-Za-z0-9_])/u';

		$tokens       = [];
		$html_tags    = [];
		$placeholders = [];
		$counter      = 0;
		$prepared     = '';
		$is_azure     = ( 'azure' === $mode );

		foreach ( $parts as $idx => $segment ) {
			if ( 1 === ( $idx % 2 ) ) {
				$html_tags[] = $segment;
				$prepared   .= $segment;
				continue;
			}
			if ( '' === $segment ) {
				continue;
			}

			$spans = [];
			$claim = static function ( string $regex, bool $is_ph ) use ( $segment, &$spans ): void {
				if ( ! preg_match_all( $regex, $segment, $matches, PREG_OFFSET_CAPTURE ) ) {
					return;
				}
				foreach ( $matches[0] as $m ) {
					$val   = (string) $m[0];
					$start = (int) $m[1];
					$end   = $start + strlen( $val );
					if ( '' === $val ) {
						continue;
					}
					$overlaps = false;
					foreach ( $spans as $existing ) {
						if ( $start < $existing['end'] && $end > $existing['start'] ) {
							$overlaps = true;
							break;
						}
					}
					if ( ! $overlaps ) {
						$spans[] = [
							'start'          => $start,
							'end'            => $end,
							'value'          => $val,
							'is_placeholder' => $is_ph,
						];
					}
				}
			};

			// Strict priority: 1) format placeholders, 2) EE event codes & URLs, 3) verbatim EEI terms/acronyms/years.
			$claim( $placeholder_regex, true );
			$claim( $code_url_regex, false );
			$claim( $glossary_regex, false );

			usort( $spans, static fn ( array $a, array $b ): int => $a['start'] <=> $b['start'] );

			$cursor = 0;
			foreach ( $spans as $sp ) {
				if ( $sp['start'] > $cursor ) {
					$plain     = substr( $segment, $cursor, $sp['start'] - $cursor );
					$prepared .= $is_azure ? htmlspecialchars( $plain, ENT_NOQUOTES, 'UTF-8' ) : $plain;
				}
				$marker            = $prefix . $counter . 'X';
				$counter++;
				$tokens[ $marker ] = $sp['value'];
				if ( $sp['is_placeholder'] ) {
					$placeholders[] = $sp['value'];
				}
				$prepared .= $is_azure
					? '<span class="notranslate" translate="no">' . $marker . '</span>'
					: $marker;
				$cursor    = $sp['end'];
			}
			if ( $cursor < strlen( $segment ) ) {
				$tail      = substr( $segment, $cursor );
				$prepared .= $is_azure ? htmlspecialchars( $tail, ENT_NOQUOTES, 'UTF-8' ) : $tail;
			}
		}

		return [
			'prepared'     => $prepared,
			'tokens'       => $tokens,
			'prefix'       => $prefix,
			'html_tags'    => $html_tags,
			'placeholders' => $placeholders,
		];
	}

	/**
	 * Restores protected markers (and strips Azure notranslate spans + decodes non-tag HTML entities before token replacement).
	 *
	 * @param array{prepared?: string, tokens?: array<string, string>, prefix?: string, html_tags?: list<string>, placeholders?: list<string>} $protected
	 */
	public static function restore_protected_text( string $translated, array $protected, string $mode = 'azure' ): string {
		$prefix = (string) ( $protected['prefix'] ?? 'EEMTSX' );
		$tokens = is_array( $protected['tokens'] ?? null ) ? $protected['tokens'] : [];
		$out    = $translated;

		if ( 'azure' === $mode ) {
			if ( '' !== $prefix ) {
				$span_pattern = '/<span\b[^>]*\bnotranslate\b[^>]*>\s*(' . preg_quote( $prefix, '/' ) . '\d+X)\s*<\/span>/iu';
				$stripped     = preg_replace( $span_pattern, '$1', $out );
				if ( is_string( $stripped ) ) {
					$out = $stripped;
				}
			}

			$tag_regex = '/(<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*?)?\/?>)/u';
			$parts     = preg_split( $tag_regex, $out, -1, PREG_SPLIT_DELIM_CAPTURE );
			if ( is_array( $parts ) ) {
				$rebuilt = '';
				foreach ( $parts as $idx => $segment ) {
					if ( 1 === ( $idx % 2 ) ) {
						$rebuilt .= $segment;
					} else {
						$rebuilt .= html_entity_decode( $segment, ENT_QUOTES | ENT_HTML5, 'UTF-8' );
					}
				}
				$out = $rebuilt;
			}
		}

		if ( ! empty( $tokens ) ) {
			$out = strtr( $out, $tokens );
		}

		return $out;
	}

	/**
	 * Verifies after restoration that no unreplaced token markers remain, all protected values
	 * appear at least as many times as masked, and all HTML tags/attributes survived intact.
	 *
	 * @param array{prepared?: string, tokens?: array<string, string>, prefix?: string, html_tags?: list<string>, placeholders?: list<string>} $protected
	 */
	public static function verify_restored_translation( string $src, string $restored, array $protected ): bool {
		if ( '' !== trim( $src ) && '' === trim( $restored ) ) {
			return false;
		}

		$prefix = (string) ( $protected['prefix'] ?? 'EEMTSX' );
		if ( '' !== $prefix && preg_match( '/' . preg_quote( $prefix, '/' ) . '\d+X/', $restored ) ) {
			return false;
		}

		$tokens = is_array( $protected['tokens'] ?? null ) ? $protected['tokens'] : [];
		if ( ! empty( $tokens ) ) {
			$expected_counts = array_count_values( array_map( 'strval', $tokens ) );
			foreach ( $expected_counts as $orig_val => $expected_cnt ) {
				if ( '' !== $orig_val && substr_count( $restored, $orig_val ) < $expected_cnt ) {
					return false;
				}
			}
		}

		$expected_tags = array_values( is_array( $protected['html_tags'] ?? null ) ? $protected['html_tags'] : [] );
		$actual_tags   = [];
		if ( preg_match_all( '/<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*?)?\/?>/u', $restored, $m ) ) {
			$actual_tags = $m[0];
		}

		return $actual_tags === $expected_tags;
	}

	/** Longest string sent for machine translation: interface text is short, people's stories are not. */
	public const MAX_MACHINE_TRANSLATE_LENGTH = 400;

	/**
	 * PRIVACY (6.9.5): backstop for what may be sent to the translation provider. The portal only
	 * sends interface text (headings, labels, statuses, programme names); this refuses anything that
	 * still looks like personal data or a person's story: an email address, a phone number, a web or
	 * social handle, or text longer than MAX_MACHINE_TRANSLATE_LENGTH. Refused strings are shown in
	 * the original language and never cached.
	 */
	public static function is_safe_for_machine_translation( string $text ): bool {
		$clean = trim( $text );
		if ( '' === $clean ) {
			return false;
		}
		$len = function_exists( 'mb_strlen' ) ? mb_strlen( $clean, 'UTF-8' ) : strlen( $clean );
		if ( $len > self::MAX_MACHINE_TRANSLATE_LENGTH ) {
			return false;
		}
		if ( preg_match( '/[^\s@]+@[^\s@]+\.[^\s@]+/u', $clean ) ) {
			return false; // email address
		}
		if ( preg_match( '/(?:\+|\b)\d(?:[\s().\-]*\d){6,}/', $clean ) ) {
			return false; // phone or ID number (7+ digits, separators allowed)
		}
		if ( preg_match( '#https?://|www\.|(?:^|\s)@\w#i', $clean ) ) {
			return false; // links and social handles
		}
		return true;
	}

	public static function clear_cache(): int {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_translation_cache';
		return (int) $wpdb->query( "TRUNCATE TABLE {$table}" );
	}

	/**
	 * Intelligent, non-destructive batch translator with MySQL caching and automatic provider failover.
	 * Supports Google AI Studio (Gemini Interactions + generateContent fallback), Azure AI Translator v3.0,
	 * Google Cloud Translation v2, and custom Ollama / OpenAI-compatible endpoints.
	 *
	 * @param array<int, string> $texts
	 * @return array<string, string>
	 */
	public static function translate_dynamic_batch( array $texts, string $target_locale ): array {
		global $wpdb;

		$loc     = self::normalize_locale( $target_locale );
		$results = [];
		$unique  = [];

		foreach ( $texts as $raw ) {
			$clean = trim( (string) $raw );
			if ( '' === $clean || is_numeric( $clean ) || strlen( $clean ) < 2 ) {
				continue;
			}
			if ( ! self::is_safe_for_machine_translation( $clean ) ) {
				$results[ $clean ] = $clean; // Never sent or cached; shown in the original language.
				continue;
			}
			$unique[ hash( 'sha256', $clean ) ] = $clean;
		}

		if ( empty( $unique ) ) {
			return $results;
		}

		$table   = $wpdb->prefix . 'eemts_translation_cache';
		$missing = [];

		foreach ( $unique as $h => $src ) {
			$cached = $wpdb->get_var(
				$wpdb->prepare( "SELECT translated_text FROM {$table} WHERE source_hash = %s AND target_locale = %s", $h, $loc )
			);
			if ( is_string( $cached ) && '' !== $cached ) {
				$results[ $src ] = $cached;
			} else {
				$missing[ $h ] = $src;
			}
		}

		if ( empty( $missing ) ) {
			return $results;
		}

		if ( ! self::is_server_translator_configured() ) {
			$dict = self::get_dictionary()[ $loc ] ?? [];
			foreach ( $missing as $src ) {
				$results[ $src ] = $dict[ $src ] ?? $src;
			}
			return $results;
		}

		// 6.9.6 (P2-2): daily machine-translation budget charged once per missing batch (never double-charged on failover).
		$allowed = self::consume_translation_budget( count( $missing ) );
		if ( $allowed < count( $missing ) ) {
			$dict = self::get_dictionary()[ $loc ] ?? [];
			$over = array_slice( $missing, $allowed, null, true );
			foreach ( $over as $h => $src ) {
				$results[ $src ] = $dict[ $src ] ?? $src;
				unset( $missing[ $h ] );
			}
			if ( empty( $missing ) ) {
				return $results;
			}
		}

		$primary   = self::normalize_provider( (string) get_option( self::OPTION_PROVIDER, 'gemini' ) );
		$secondary = self::resolve_secondary_provider( $primary );
		$chunks    = array_chunk( $missing, 50, true );

		foreach ( $chunks as $chunk ) {
			$t0            = microtime( true );
			$res1          = self::invoke_provider( $primary, $chunk, $loc );
			$merged        = $res1['translations'];
			$used_provider = $primary;
			$did_failover  = false;
			$last_err      = $res1['error'];

			$remaining = [];
			foreach ( $chunk as $h => $src ) {
				if ( ! isset( $merged[ $src ] ) || ! is_string( $merged[ $src ] ) || '' === trim( $merged[ $src ] ) ) {
					$remaining[ $h ] = $src;
				}
			}

			if ( ! empty( $remaining ) && '' !== $secondary && self::is_provider_configured( $secondary ) ) {
				$did_failover = true;
				$err_note     = '' !== $last_err ? $last_err : 'incomplete or empty translation response';
				SystemLogger::caution(
					'translation',
					"Primary provider '{$primary}' failed ({$err_note}); failing over to '{$secondary}' for {$loc}.",
					[
						'primary'   => $primary,
						'secondary' => $secondary,
						'locale'    => $loc,
						'remaining' => count( $remaining ),
					]
				);
				$res2 = self::invoke_provider( $secondary, $remaining, $loc );
				if ( ! empty( $res2['translations'] ) ) {
					$merged        = array_merge( $merged, $res2['translations'] );
					$used_provider = $secondary;
				}
				if ( count( $merged ) < count( $chunk ) && '' !== $res2['error'] ) {
					$last_err = $res2['error'];
				}
			}

			$t_ms   = (int) round( ( microtime( true ) - $t0 ) * 1000 );
			$all_ok = ( count( $merged ) === count( $chunk ) );

			if ( empty( $merged ) ) {
				SystemLogger::error(
					'translation',
					"Translation failed for {$loc} (primary: {$primary}" . ( $did_failover ? ", failover: {$secondary}" : '' ) . "): {$last_err}",
					[ 'primary' => $primary, 'used_provider' => $used_provider, 'failover' => $did_failover, 'locale' => $loc, 'batch_size' => count( $chunk ) ],
					$t_ms
				);
			} elseif ( $did_failover ) {
				SystemLogger::info(
					'translation',
					'Translated ' . count( $merged ) . '/' . count( $chunk ) . " string(s) via failover {$secondary} ({$loc}) in {$t_ms}ms",
					[ 'primary' => $primary, 'used_provider' => $used_provider, 'failover' => true, 'locale' => $loc ],
					$t_ms
				);
			} elseif ( $t_ms >= 9000 ) {
				SystemLogger::caution( 'translation', "Slow translation batch ({$used_provider} -> {$loc}): {$t_ms}ms", [ 'provider' => $used_provider, 'locale' => $loc, 'batch_size' => count( $chunk ) ], $t_ms );
			} else {
				SystemLogger::perf( 'translation', 'Translated ' . count( $chunk ) . " string(s) via {$used_provider} ({$loc}) in {$t_ms}ms", [ 'provider' => $used_provider, 'locale' => $loc ], $t_ms );
			}

			if ( function_exists( 'set_transient' ) ) {
				set_transient(
					self::TRANSIENT_LAST_STATUS,
					[
						'ts'            => gmdate( 'c' ),
						'primary'       => $primary,
						'used_provider' => $used_provider,
						'failover'      => $did_failover,
						'locale'        => $loc,
						'ok'            => $all_ok,
						'latency_ms'    => $t_ms,
						'error'         => $all_ok ? '' : $last_err,
					],
					DAY_IN_SECONDS
				);
			}

			foreach ( $chunk as $h => $src ) {
				$out_str         = isset( $merged[ $src ] ) && is_string( $merged[ $src ] ) && '' !== trim( $merged[ $src ] )
					? trim( $merged[ $src ] )
					: $src;
				$results[ $src ] = $out_str;

				if ( $out_str !== $src || 'en-GB' === $loc || 'en-US' === $loc ) {
					$wpdb->replace(
						$table,
						[
							'source_hash'     => $h,
							'target_locale'   => $loc,
							'source_text'     => $src,
							'translated_text' => $out_str,
						],
						[ '%s', '%s', '%s', '%s' ]
					);
				}
			}
		}

		return $results;
	}

	/**
	 * Dispatches a translation chunk to the specified provider.
	 *
	 * @param array<int|string, string> $chunk
	 * @return array{ok: bool, translations: array<string, string>, error: string, http_code: int}
	 */
	private static function invoke_provider( string $provider, array $chunk, string $loc ): array {
		if ( 'azure' === $provider ) {
			return self::call_azure_translator( $chunk, $loc );
		}
		if ( 'google_v2' === $provider ) {
			return self::call_google_v2( $chunk, $loc );
		}
		if ( 'ollama' === $provider ) {
			return self::call_ollama_compatible( $chunk, $loc );
		}
		return self::call_gemini_llm( $chunk, $loc );
	}

	/**
	 * Uses compact numeric keys ("0", "1", ...) instead of duplicating full English strings
	 * as JSON keys—cutting output tokens in half (~2x faster) and preventing quote/apostrophe
	 * key-mismatch failures. Also returns $key_map mapping numeric index -> original $chunk key
	 * so distinct source strings with identical masked templates never collide.
	 *
	 * @param array<int|string, string> $chunk
	 * @return array{0: string, 1: string, 2: array<int|string, string>, 3: array<int|string, string>}
	 */
	private static function build_llm_prompt( array $chunk, string $loc, string $token_prefix = 'EEMTSX' ): array {
		$target_name = self::SUPPORTED_LOCALES[ $loc ]['llm_name'] ?? $loc;
		$sys_prompt  = trim( (string) get_option( self::OPTION_SYSTEM_PROMPT, '' ) ) ?: self::get_default_system_prompt();
		$glossary    = trim( (string) get_option( self::OPTION_GLOSSARY, '' ) ) ?: self::get_default_glossary();

		$indexed_input = [];
		$key_map       = [];
		$idx           = 0;
		foreach ( $chunk as $chunk_key => $src ) {
			$str_idx                   = (string) $idx;
			$indexed_input[ $str_idx ] = (string) $src;
			$key_map[ $str_idx ]       = (string) $chunk_key;
			$idx++;
		}

		$preservation_rules = "\n\nSTRICT PRESERVATION RULES:\n"
			. "- Preserve all HTML tags and attributes (e.g. <strong>, <a href=\"...\">) verbatim without translating tag names or attribute values.\n"
			. "- Preserve all format placeholders ({count}, {{name}}, %s, %1\$d, :count), event codes (e.g. HFK-UGA-1), URLs, and {$token_prefix}0X/{$token_prefix}1X protected token markers verbatim with exact spelling and spacing.\n"
			. '- Keep all official EEI proper names, program titles, and acronyms from the 96-term glossary (including Evangelism Explosion International, Evangelism Explosion, Hope for Kids, Discover Club, XEE®, EE4G, EEI, EE, TB, CRPC, DR Congo-East, DR Congo-West) verbatim.';

		$full_system = $sys_prompt . $preservation_rules . "\n\nEE PROTECTED GLOSSARY:\n" . $glossary;
		$user_msg    = "Target Language: {$target_name}\n\n"
			. "Translate every string value in this JSON object into {$target_name}. "
			. "Return ONLY a valid JSON object with the exact same numeric string keys (\"0\", \"1\", ...):\n"
			. wp_json_encode( $indexed_input, JSON_UNESCAPED_UNICODE | JSON_FORCE_OBJECT );

		return [ $full_system, $user_msg, $indexed_input, $key_map ];
	}

	/**
	 * Maps decoded LLM JSON back to [ chunk_key => translated_text ] (or [ original_source => translated_text ] when $key_map is empty).
	 * Supports numeric-indexed objects, arrays, or original-keyed objects.
	 *
	 * @param array<int|string, string> $indexed_input
	 * @param array<int|string, string> $key_map
	 * @return array<string, string>
	 */
	private static function parse_llm_json( string $raw_text, array $indexed_input = [], array $key_map = [] ): array {
		$clean = trim( $raw_text );
		$clean = preg_replace( '/^```(?:json)?\s*/i', '', $clean );
		$clean = preg_replace( '/\s*```$/', '', (string) $clean );

		$decoded = json_decode( (string) $clean, true );
		if ( ! is_array( $decoded ) ) {
			if ( preg_match( '/\{.*\}/s', (string) $clean, $m ) ) {
				$decoded = json_decode( $m[0], true );
			}
		}
		if ( ! is_array( $decoded ) ) {
			return [];
		}

		if ( empty( $indexed_input ) ) {
			$out = [];
			foreach ( $decoded as $k => $v ) {
				if ( is_string( $v ) ) {
					$out[ (string) $k ] = $v;
				}
			}
			return $out;
		}

		$mapped = [];
		foreach ( $indexed_input as $key => $orig ) {
			$str_key    = (string) $key;
			$target_key = isset( $key_map[ $key ] )
				? (string) $key_map[ $key ]
				: ( isset( $key_map[ $str_key ] ) ? (string) $key_map[ $str_key ] : (string) $orig );

			if ( isset( $decoded[ $str_key ] ) && is_string( $decoded[ $str_key ] ) && '' !== trim( $decoded[ $str_key ] ) ) {
				$mapped[ $target_key ] = trim( $decoded[ $str_key ] );
			} elseif ( isset( $decoded[ (int) $key ] ) && is_string( $decoded[ (int) $key ] ) && '' !== trim( $decoded[ (int) $key ] ) ) {
				$mapped[ $target_key ] = trim( $decoded[ (int) $key ] );
			} elseif ( isset( $decoded[ $orig ] ) && is_string( $decoded[ $orig ] ) && '' !== trim( $decoded[ $orig ] ) ) {
				$mapped[ $target_key ] = trim( $decoded[ $orig ] );
			}
		}
		return $mapped;
	}

	/**
	 * Extracts text from a Google AI Studio Interactions API response body.
	 *
	 * @param array<string, mixed> $i_body
	 */
	private static function extract_interactions_text( array $i_body ): string {
		// 1. steps array (scan reverse: prefer model_output, then any step with text/content parts).
		if ( ! empty( $i_body['steps'] ) && is_array( $i_body['steps'] ) ) {
			for ( $pass = 0; $pass < 2; $pass++ ) {
				for ( $idx = count( $i_body['steps'] ) - 1; $idx >= 0; $idx-- ) {
					$step = $i_body['steps'][ $idx ];
					if ( ! is_array( $step ) ) {
						continue;
					}
					$step_type = strtolower( (string) ( $step['type'] ?? '' ) );
					if ( 0 === $pass && 'model_output' !== $step_type ) {
						continue;
					}
					if ( isset( $step['text'] ) && is_string( $step['text'] ) && '' !== trim( $step['text'] ) ) {
						return $step['text'];
					}
					if ( ! empty( $step['content'] ) && is_array( $step['content'] ) ) {
						$parts_txt = '';
						foreach ( $step['content'] as $part ) {
							if ( ! is_array( $part ) ) {
								continue;
							}
							$part_type = strtolower( (string) ( $part['type'] ?? '' ) );
							if ( ( '' === $part_type || 'text' === $part_type ) && isset( $part['text'] ) && is_string( $part['text'] ) ) {
								$parts_txt .= $part['text'];
							}
						}
						if ( '' !== trim( $parts_txt ) ) {
							return $parts_txt;
						}
					}
				}
			}
		}

		// 2. outputs array (scan reverse for out['text'] or out['content'][0]['text']).
		if ( ! empty( $i_body['outputs'] ) && is_array( $i_body['outputs'] ) ) {
			for ( $idx = count( $i_body['outputs'] ) - 1; $idx >= 0; $idx-- ) {
				$out_item = $i_body['outputs'][ $idx ];
				if ( ! is_array( $out_item ) ) {
					continue;
				}
				if ( ! empty( $out_item['text'] ) && is_string( $out_item['text'] ) ) {
					return $out_item['text'];
				}
				if ( ! empty( $out_item['content'][0]['text'] ) && is_string( $out_item['content'][0]['text'] ) ) {
					return $out_item['content'][0]['text'];
				}
			}
		}

		// 3. candidates fallback.
		if ( ! empty( $i_body['candidates'][0]['content']['parts'][0]['text'] ) && is_string( $i_body['candidates'][0]['content']['parts'][0]['text'] ) ) {
			return $i_body['candidates'][0]['content']['parts'][0]['text'];
		}

		return '';
	}

	/**
	 * Calls Google AI Studio (Interactions API primary, generateContent fallback).
	 *
	 * @param array<int|string, string> $chunk
	 * @return array{ok: bool, translations: array<string, string>, error: string, http_code: int}
	 */
	private static function call_gemini_llm( array $chunk, string $loc ): array {
		$api_key = Crypto::get_secret_option( self::OPTION_API_KEY, 'EEMTS_TRANSLATE_API_KEY' );
		if ( '' === $api_key ) {
			SystemLogger::caution( 'translation', 'Gemini API key is empty. Configure it under WP Admin -> Translation.' );
			return [
				'ok'           => false,
				'translations' => [],
				'error'        => 'Gemini API key is not configured.',
				'http_code'    => 0,
			];
		}

		$raw_stored           = get_option( self::OPTION_GEMINI_MODEL, null );
		$saved_was_deprecated = false;
		if ( is_string( $raw_stored ) ) {
			$clean_raw = trim( $raw_stored );
			if ( stripos( $clean_raw, 'models/' ) === 0 ) {
				$clean_raw = trim( substr( $clean_raw, 7 ) );
			}
			if ( '' === $clean_raw || in_array( strtolower( $clean_raw ), self::DEPRECATED_GEMINI_MODELS, true ) ) {
				$saved_was_deprecated = true;
			}
		}
		$saved = self::resolve_gemini_model();

		$protected_map  = [];
		$prepared_chunk = [];
		$token_prefix   = 'EEMTSX';
		foreach ( $chunk as $h => $src ) {
			$src_str              = (string) $src;
			$prot                 = self::protect_text_tokens( $src_str, 'gemini' );
			$protected_map[ $h ]  = $prot;
			$prepared_chunk[ $h ] = $prot['prepared'];
			if ( strlen( $prot['prefix'] ) > strlen( $token_prefix ) ) {
				$token_prefix = $prot['prefix'];
			}
		}

		[ $sys, $usr, $indexed_input, $key_map ] = self::build_llm_prompt( $prepared_chunk, $loc, $token_prefix );

		$restore_and_verify = static function ( array $parsed ) use ( $chunk, $protected_map ): array {
			$out = [];
			foreach ( $chunk as $h => $src ) {
				$src_str = (string) $src;
				$h_key   = (string) $h;
				if ( ! isset( $parsed[ $h_key ] ) || ! is_string( $parsed[ $h_key ] ) || '' === trim( $parsed[ $h_key ] ) ) {
					continue;
				}
				$restored = trim( self::restore_protected_text( $parsed[ $h_key ], $protected_map[ $h ], 'gemini' ) );
				if ( self::verify_restored_translation( $src_str, $restored, $protected_map[ $h ] ) ) {
					$out[ $src_str ] = $restored;
				}
			}
			return $out;
		};

		$models_to_try   = array_values( array_unique( [ $saved, self::DEFAULT_GEMINI_MODEL ] ) );
		$last_err        = '';
		$last_code       = 0;
		$prior_model_404 = false;

		foreach ( $models_to_try as $model ) {
			// 1. Primary: Google AI Studio Interactions API (v1beta/interactions).
			$inter_endpoint = 'https://generativelanguage.googleapis.com/v1beta/interactions';
			$inter_resp     = wp_remote_post(
				$inter_endpoint,
				[
					'headers'            => [
						'Content-Type'   => 'application/json',
						'x-goog-api-key' => $api_key,
					],
					'body'               => wp_json_encode(
						[
							'model'              => $model,
							'system_instruction' => $sys,
							'input'              => $usr,
							'generation_config'  => [
								'temperature' => 0.1,
							],
							'response_format'    => [
								'type'      => 'text',
								'mime_type' => 'application/json',
							],
						]
					),
					'timeout'            => 15,
					'redirection'        => 0,
					'reject_unsafe_urls' => true,
				]
			);

			if ( is_wp_error( $inter_resp ) ) {
				$last_err = $inter_resp->get_error_message();
			} else {
				$i_code = (int) wp_remote_retrieve_response_code( $inter_resp );
				$i_raw  = (string) wp_remote_retrieve_body( $inter_resp );
				$i_body = json_decode( $i_raw, true );
				if ( 401 === $i_code ) {
					$api_err   = is_array( $i_body ) && is_array( $i_body['error'] ?? null ) ? (string) ( $i_body['error']['message'] ?? '' ) : substr( $i_raw, 0, 240 );
					$last_err  = "HTTP {$i_code} ({$model}): {$api_err}";
					$last_code = $i_code;
					break;
				}
				if ( $i_code >= 200 && $i_code < 300 && is_array( $i_body ) ) {
					$i_status  = strtolower( (string) ( $i_body['status'] ?? '' ) );
					$i_err_msg = is_array( $i_body['error'] ?? null ) ? (string) ( $i_body['error']['message'] ?? '' ) : '';
					if ( in_array( $i_status, [ 'failed', 'cancelled', 'incomplete' ], true ) || '' !== trim( $i_err_msg ) ) {
						$last_err = '' !== trim( $i_err_msg ) ? $i_err_msg : 'Interactions status: ' . $i_status;
					} else {
						$i_text   = self::extract_interactions_text( $i_body );
						$parsed   = self::parse_llm_json( $i_text, $indexed_input, $key_map );
						$restored = $restore_and_verify( $parsed );
						if ( ! empty( $restored ) ) {
							if ( $model !== $saved && ( $saved_was_deprecated || $prior_model_404 ) ) {
								update_option( self::OPTION_GEMINI_MODEL, $model, false );
							}
							$complete = ( count( $restored ) === count( $chunk ) );
							return [
								'ok'           => $complete,
								'translations' => $restored,
								'error'        => $complete ? '' : 'Partial translation coverage from ' . $model,
								'http_code'    => $i_code,
							];
						}
						$last_err = 'Empty, unparseable, or verification-failed JSON returned by ' . $model . ' (interactions)';
					}
				} else {
					$api_err   = is_array( $i_body ) && is_array( $i_body['error'] ?? null ) ? (string) ( $i_body['error']['message'] ?? '' ) : substr( $i_raw, 0, 240 );
					$last_err  = "HTTP {$i_code} ({$model}): {$api_err}";
					$last_code = $i_code;
				}
			}

			// 2. Fallback: Standard generateContent endpoint.
			$endpoint = sprintf(
				'https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent',
				rawurlencode( $model )
			);

			$resp = wp_remote_post(
				$endpoint,
				[
					'headers'            => [
						'Content-Type'   => 'application/json',
						'x-goog-api-key' => $api_key,
					],
					'body'               => wp_json_encode(
						[
							'systemInstruction' => [
								'parts' => [ [ 'text' => $sys ] ],
							],
							'contents'          => [
								[
									'role'  => 'user',
									'parts' => [ [ 'text' => $usr ] ],
								],
							],
							'generationConfig'  => [
								'temperature'      => 0.1,
								'responseMimeType' => 'application/json',
							],
						]
					),
					'timeout'            => 15,
					'redirection'        => 0,
					'reject_unsafe_urls' => true,
				]
			);

			if ( is_wp_error( $resp ) ) {
				$last_err  = $resp->get_error_message();
				$last_code = 0;
				continue;
			}

			$code = (int) wp_remote_retrieve_response_code( $resp );
			$raw  = (string) wp_remote_retrieve_body( $resp );
			$body = json_decode( $raw, true );

			if ( $code >= 200 && $code < 300 && is_array( $body ) ) {
				$text     = (string) ( $body['candidates'][0]['content']['parts'][0]['text'] ?? '' );
				$parsed   = self::parse_llm_json( $text, $indexed_input, $key_map );
				$restored = $restore_and_verify( $parsed );
				if ( ! empty( $restored ) ) {
					if ( $model !== $saved && ( $saved_was_deprecated || $prior_model_404 ) ) {
						update_option( self::OPTION_GEMINI_MODEL, $model, false );
					}
					$complete = ( count( $restored ) === count( $chunk ) );
					return [
						'ok'           => $complete,
						'translations' => $restored,
						'error'        => $complete ? '' : 'Partial translation coverage from ' . $model,
						'http_code'    => $code,
					];
				}
				$last_err  = 'Empty, unparseable, or verification-failed JSON returned by ' . $model;
				$last_code = $code;
				continue;
			}

			$api_err   = is_array( $body ) && is_array( $body['error'] ?? null ) ? (string) ( $body['error']['message'] ?? '' ) : substr( $raw, 0, 240 );
			$last_err  = "HTTP {$code} ({$model}): {$api_err}";
			$last_code = $code;
			if ( 401 === $code || 403 === $code ) {
				break;
			}
			if ( 404 === $code ) {
				$prior_model_404 = true;
			}
		}

		SystemLogger::error( 'translation', 'Gemini translation failed: ' . $last_err, [ 'locale' => $loc, 'batch_size' => count( $chunk ) ] );
		return [
			'ok'           => false,
			'translations' => [],
			'error'        => $last_err,
			'http_code'    => $last_code,
		];
	}

	/**
	 * Calls Azure AI Translator v3.0 with HTML protection/restoration and 40k-char / 100-item sub-chunking.
	 *
	 * @param array<int|string, string> $chunk
	 * @return array{ok: bool, translations: array<string, string>, error: string, http_code: int}
	 */
	private static function call_azure_translator( array $chunk, string $loc ): array {
		$azure_key = Crypto::get_secret_option( self::OPTION_AZURE_KEY, 'EEMTS_TRANSLATE_AZURE_KEY' );
		if ( '' === $azure_key ) {
			SystemLogger::caution( 'translation', 'Azure Translator API key is empty. Configure it under WP Admin -> Translation.' );
			return [
				'ok'           => false,
				'translations' => [],
				'error'        => 'Azure Translator API key is not configured.',
				'http_code'    => 0,
			];
		}

		$endpoint = self::get_azure_endpoint();
		$region   = self::get_azure_region();
		$azure_to = self::azure_locale_code( $loc );
		$url      = self::build_azure_translate_url( $endpoint, $azure_to );

		$items = [];
		foreach ( $chunk as $src ) {
			$src_str = (string) $src;
			$prot    = self::protect_text_tokens( $src_str, 'azure' );
			$prep    = $prot['prepared'];
			$items[] = [
				'src'       => $src_str,
				'protected' => $prot,
				'len'       => function_exists( 'mb_strlen' ) ? mb_strlen( $prep, 'UTF-8' ) : strlen( $prep ),
			];
		}

		$sub_chunks = [];
		$cur_batch  = [];
		$cur_chars  = 0;
		foreach ( $items as $item ) {
			if ( ! empty( $cur_batch ) && ( count( $cur_batch ) >= 100 || ( $cur_chars + $item['len'] ) > 40000 ) ) {
				$sub_chunks[] = $cur_batch;
				$cur_batch    = [];
				$cur_chars    = 0;
			}
			$cur_batch[] = $item;
			$cur_chars  += $item['len'];
		}
		if ( ! empty( $cur_batch ) ) {
			$sub_chunks[] = $cur_batch;
		}

		$headers = [
			'Content-Type'              => 'application/json; charset=UTF-8',
			'Ocp-Apim-Subscription-Key' => $azure_key,
		];
		if ( '' !== $region ) {
			$headers['Ocp-Apim-Subscription-Region'] = $region;
		}

		$partial   = [];
		$last_code = 200;

		foreach ( $sub_chunks as $sub ) {
			$payload = array_map(
				static fn ( array $it ): array => [ 'Text' => $it['protected']['prepared'] ],
				$sub
			);

			$resp = wp_remote_post(
				$url,
				[
					'headers'            => $headers,
					'body'               => wp_json_encode( $payload ),
					'timeout'            => 20,
					'redirection'        => 0,
					'reject_unsafe_urls' => true,
				]
			);

			if ( is_wp_error( $resp ) ) {
				$err = $resp->get_error_message();
				SystemLogger::error( 'translation', 'Azure Translator failed: ' . $err, [ 'locale' => $loc, 'batch_size' => count( $sub ) ] );
				return [
					'ok'           => false,
					'translations' => $partial,
					'error'        => $err,
					'http_code'    => 0,
				];
			}

			$code      = (int) wp_remote_retrieve_response_code( $resp );
			$raw       = (string) wp_remote_retrieve_body( $resp );
			$body      = json_decode( $raw, true );
			$last_code = $code;

			if ( $code < 200 || $code >= 300 ) {
				$api_err = is_array( $body ) && is_array( $body['error'] ?? null ) ? (string) ( $body['error']['message'] ?? '' ) : substr( $raw, 0, 240 );
				$err     = "HTTP {$code}: {$api_err}";
				SystemLogger::error( 'translation', 'Azure Translator failed: ' . $err, [ 'locale' => $loc, 'http_code' => $code ] );
				return [
					'ok'           => false,
					'translations' => $partial,
					'error'        => $err,
					'http_code'    => $code,
				];
			}

			if ( ! is_array( $body ) || count( $body ) !== count( $sub ) ) {
				$err = 'Azure Translator returned malformed JSON or mismatched item count.';
				SystemLogger::error( 'translation', $err, [ 'locale' => $loc, 'http_code' => $code ] );
				return [
					'ok'           => false,
					'translations' => $partial,
					'error'        => $err,
					'http_code'    => $code,
				];
			}

			$sub_err = '';
			foreach ( $sub as $idx => $item ) {
				$raw_tr = $body[ $idx ]['translations'][0]['text'] ?? null;
				if ( ! is_string( $raw_tr ) || '' === trim( $raw_tr ) ) {
					$sub_err = 'Missing translated text for one or more Azure response items.';
					continue;
				}
				$restored = trim( self::restore_protected_text( $raw_tr, $item['protected'], 'azure' ) );
				if ( ! self::verify_restored_translation( $item['src'], $restored, $item['protected'] ) ) {
					$sub_err = 'Restored Azure translation failed placeholder/HTML/EEI terminology verification.';
					continue;
				}
				$partial[ $item['src'] ] = $restored;
			}

			if ( '' !== $sub_err ) {
				return [
					'ok'           => false,
					'translations' => $partial,
					'error'        => $sub_err,
					'http_code'    => $code,
				];
			}
		}

		$complete = ( count( $partial ) === count( $chunk ) );
		return [
			'ok'           => $complete,
			'translations' => $partial,
			'error'        => $complete ? '' : 'Partial Azure translation coverage.',
			'http_code'    => $last_code,
		];
	}

	/**
	 * Calls an Ollama or OpenAI-compatible chat completions endpoint.
	 *
	 * @param array<int|string, string> $chunk
	 * @return array{ok: bool, translations: array<string, string>, error: string, http_code: int}
	 */
	private static function call_ollama_compatible( array $chunk, string $loc ): array {
		$url   = trim( (string) get_option( self::OPTION_OLLAMA_URL, '' ) );
		$model = trim( (string) get_option( self::OPTION_OLLAMA_MODEL, 'qwen3:14b' ) ) ?: 'qwen3:14b';
		$key   = Crypto::get_secret_option( self::OPTION_API_KEY, 'EEMTS_TRANSLATE_API_KEY' );
		if ( '' === $url ) {
			return [
				'ok'           => false,
				'translations' => [],
				'error'        => 'Ollama endpoint URL is not configured.',
				'http_code'    => 0,
			];
		}

		$protected_map  = [];
		$prepared_chunk = [];
		$token_prefix   = 'EEMTSX';
		foreach ( $chunk as $h => $src ) {
			$src_str              = (string) $src;
			$prot                 = self::protect_text_tokens( $src_str, 'gemini' );
			$protected_map[ $h ]  = $prot;
			$prepared_chunk[ $h ] = $prot['prepared'];
			if ( strlen( $prot['prefix'] ) > strlen( $token_prefix ) ) {
				$token_prefix = $prot['prefix'];
			}
		}

		[ $sys, $usr, $indexed_input, $key_map ] = self::build_llm_prompt( $prepared_chunk, $loc, $token_prefix );
		$headers                                 = [ 'Content-Type' => 'application/json' ];
		if ( '' !== $key ) {
			$headers['Authorization'] = 'Bearer ' . $key;
		}

		$resp = wp_remote_post(
			$url,
			[
				'headers'            => $headers,
				'body'               => wp_json_encode(
					[
						'model'       => $model,
						'temperature' => 0.1,
						'messages'    => [
							[ 'role' => 'system', 'content' => $sys ],
							[ 'role' => 'user',   'content' => $usr ],
						],
					]
				),
				'timeout'            => 45,
				'redirection'        => 0,
				'reject_unsafe_urls' => true,
			]
		);

		if ( is_wp_error( $resp ) ) {
			return [
				'ok'           => false,
				'translations' => [],
				'error'        => $resp->get_error_message(),
				'http_code'    => 0,
			];
		}

		$code = (int) wp_remote_retrieve_response_code( $resp );
		$raw  = (string) wp_remote_retrieve_body( $resp );
		$body = json_decode( $raw, true );
		if ( $code < 200 || $code >= 300 || ! is_array( $body ) ) {
			return [
				'ok'           => false,
				'translations' => [],
				'error'        => "HTTP {$code} from Ollama endpoint.",
				'http_code'    => $code,
			];
		}

		$text   = (string) ( $body['choices'][0]['message']['content'] ?? '' );
		$parsed = self::parse_llm_json( $text, $indexed_input, $key_map );
		$out    = [];
		foreach ( $chunk as $h => $src ) {
			$src_str = (string) $src;
			$h_key   = (string) $h;
			if ( ! isset( $parsed[ $h_key ] ) || ! is_string( $parsed[ $h_key ] ) || '' === trim( $parsed[ $h_key ] ) ) {
				continue;
			}
			$restored = trim( self::restore_protected_text( $parsed[ $h_key ], $protected_map[ $h ], 'gemini' ) );
			if ( self::verify_restored_translation( $src_str, $restored, $protected_map[ $h ] ) ) {
				$out[ $src_str ] = $restored;
			}
		}

		$complete = ( ! empty( $out ) && count( $out ) === count( $chunk ) );
		return [
			'ok'           => $complete,
			'translations' => $out,
			'error'        => empty( $out ) ? 'Ollama returned empty or unverified translations.' : ( $complete ? '' : 'Partial Ollama translation coverage.' ),
			'http_code'    => $code,
		];
	}

	/**
	 * Calls Google Cloud Translation v2.
	 *
	 * @param array<int|string, string> $chunk
	 * @return array{ok: bool, translations: array<string, string>, error: string, http_code: int}
	 */
	private static function call_google_v2( array $chunk, string $loc ): array {
		$api_key  = Crypto::get_secret_option( self::OPTION_API_KEY, 'EEMTS_TRANSLATE_API_KEY' );
		$api_code = self::SUPPORTED_LOCALES[ $loc ]['api_code'] ?? 'en';
		if ( '' === $api_key ) {
			return [
				'ok'           => false,
				'translations' => [],
				'error'        => 'Google Translation API key is not configured.',
				'http_code'    => 0,
			];
		}

		$items  = [];
		$values = [];
		foreach ( $chunk as $src ) {
			$src_str  = (string) $src;
			$prot     = self::protect_text_tokens( $src_str, 'azure' );
			$items[]  = [ 'src' => $src_str, 'protected' => $prot ];
			$values[] = $prot['prepared'];
		}

		$resp = wp_remote_post(
			'https://translation.googleapis.com/language/translate/v2?key=' . rawurlencode( $api_key ),
			[
				'headers'            => [ 'Content-Type' => 'application/json' ],
				'body'               => wp_json_encode(
					[
						'q'      => $values,
						'target' => $api_code,
						'format' => 'html',
					]
				),
				'timeout'            => 25,
				'redirection'        => 0,
				'reject_unsafe_urls' => true,
			]
		);

		if ( is_wp_error( $resp ) ) {
			return [
				'ok'           => false,
				'translations' => [],
				'error'        => $resp->get_error_message(),
				'http_code'    => 0,
			];
		}

		$code = (int) wp_remote_retrieve_response_code( $resp );
		$raw  = (string) wp_remote_retrieve_body( $resp );
		$body = json_decode( $raw, true );
		if ( $code < 200 || $code >= 300 || ! is_array( $body ) ) {
			$api_err = is_array( $body ) && is_array( $body['error'] ?? null ) ? (string) ( $body['error']['message'] ?? '' ) : substr( $raw, 0, 240 );
			return [
				'ok'           => false,
				'translations' => [],
				'error'        => "HTTP {$code}: {$api_err}",
				'http_code'    => $code,
			];
		}

		$resp_items = $body['data']['translations'] ?? [];
		$out        = [];
		if ( is_array( $resp_items ) ) {
			foreach ( $items as $idx => $item ) {
				if ( isset( $resp_items[ $idx ]['translatedText'] ) && is_string( $resp_items[ $idx ]['translatedText'] ) ) {
					$restored = trim( self::restore_protected_text( $resp_items[ $idx ]['translatedText'], $item['protected'], 'azure' ) );
					if ( self::verify_restored_translation( $item['src'], $restored, $item['protected'] ) ) {
						$out[ $item['src'] ] = $restored;
					}
				}
			}
		}

		$complete = ( ! empty( $out ) && count( $out ) === count( $chunk ) );
		return [
			'ok'           => $complete,
			'translations' => $out,
			'error'        => empty( $out ) ? 'Google v2 returned empty or unverified translations.' : ( $complete ? '' : 'Partial Google v2 translation coverage.' ),
			'http_code'    => $code,
		];
	}

	/**
	 * Live test helper for WP Admin -> Translation & EE Glossary.
	 * Modes: 'auto' (primary with failover), 'gemini', 'azure', or 'failover' (non-destructive simulated primary failure).
	 *
	 * @return array{ok: bool, provider: string, primary: string, failover: bool, sample: string, error: string, latency_ms: int}
	 */
	public static function test_connection( string $target_locale = 'fr', string $mode = 'auto' ): array {
		$loc  = self::normalize_locale( $target_locale );
		$mode = strtolower( trim( $mode ) );
		if ( ! in_array( $mode, [ 'auto', 'gemini', 'azure', 'failover' ], true ) ) {
			$mode = 'auto';
		}

		$sample        = 'Hope for Kids <strong>{count}</strong> workshop at Evangelism Explosion International';
		$primary       = self::normalize_provider( (string) get_option( self::OPTION_PROVIDER, 'gemini' ) );
		$secondary     = self::resolve_secondary_provider( $primary );
		$t0            = microtime( true );
		$used_provider = $primary;
		$did_failover  = false;
		$res           = [
			'ok'           => false,
			'translations' => [],
			'error'        => '',
			'http_code'    => 0,
		];

		if ( 'gemini' === $mode ) {
			$used_provider = 'gemini';
			$res           = self::invoke_provider( 'gemini', [ $sample ], $loc );
		} elseif ( 'azure' === $mode ) {
			$used_provider = 'azure';
			$res           = self::invoke_provider( 'azure', [ $sample ], $loc );
		} elseif ( 'failover' === $mode ) {
			if ( '' === $secondary || ! self::is_provider_configured( $secondary ) ) {
				$ms  = (int) round( ( microtime( true ) - $t0 ) * 1000 );
				$err = 'No configured secondary failover provider is available for primary "' . $primary . '".';
				if ( function_exists( 'set_transient' ) ) {
					set_transient(
						self::TRANSIENT_LAST_STATUS,
						[
							'ts'            => gmdate( 'c' ),
							'primary'       => $primary,
							'used_provider' => '',
							'failover'      => true,
							'locale'        => $loc,
							'ok'            => false,
							'latency_ms'    => $ms,
							'error'         => $err,
						],
						DAY_IN_SECONDS
					);
				}
				return [
					'ok'         => false,
					'provider'   => $primary,
					'primary'    => $primary,
					'failover'   => false,
					'sample'     => '',
					'error'      => $err,
					'latency_ms' => $ms,
				];
			}
			$did_failover  = true;
			$used_provider = $secondary;
			SystemLogger::caution( 'translation', "Simulated primary failure on '{$primary}'; exercising secondary '{$secondary}' ({$loc})." );
			$res = self::invoke_provider( $secondary, [ $sample ], $loc );
		} else {
			$res = self::invoke_provider( $primary, [ $sample ], $loc );
			if ( empty( $res['translations'][ $sample ] ) && '' !== $secondary && self::is_provider_configured( $secondary ) ) {
				$did_failover  = true;
				$used_provider = $secondary;
				$p_err         = '' !== $res['error'] ? $res['error'] : 'unknown error';
				SystemLogger::caution( 'translation', "Primary provider '{$primary}' failed during test ({$p_err}); failing over to '{$secondary}'." );
				$res = self::invoke_provider( $secondary, [ $sample ], $loc );
			}
		}

		$ms                = (int) round( ( microtime( true ) - $t0 ) * 1000 );
		$translated_sample = (string) ( $res['translations'][ $sample ] ?? '' );
		$ok                = '' !== trim( $translated_sample );
		$err               = $ok ? '' : ( '' !== $res['error'] ? $res['error'] : 'Provider returned no translation. Check System Logs (category: translation) for the exact API response.' );

		if ( function_exists( 'set_transient' ) ) {
			set_transient(
				self::TRANSIENT_LAST_STATUS,
				[
					'ts'            => gmdate( 'c' ),
					'primary'       => $primary,
					'used_provider' => $used_provider,
					'failover'      => $did_failover,
					'locale'        => $loc,
					'ok'            => $ok,
					'latency_ms'    => $ms,
					'error'         => $err,
				],
				DAY_IN_SECONDS
			);
		}

		if ( $ok ) {
			SystemLogger::info(
				'translation',
				"Translation Self-Test PASSED ({$used_provider} -> {$loc} in {$ms}ms).",
				[ 'sample' => $translated_sample, 'mode' => $mode, 'failover' => $did_failover ],
				$ms
			);
		}

		return [
			'ok'         => $ok,
			'provider'   => $used_provider,
			'primary'    => $primary,
			'failover'   => $did_failover,
			'sample'     => $translated_sample,
			'error'      => $err,
			'latency_ms' => $ms,
		];
	}
}
