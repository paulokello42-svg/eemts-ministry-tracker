<?php
namespace EEMTS\I18n;

use EEMTS\Logging\SystemLogger;
use EEMTS\Security\Crypto;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Translator {

	public const OPTION_PROVIDER      = 'eemts_translate_provider';       // gemini | google_v2 | ollama
	public const OPTION_API_KEY       = 'eemts_translate_api_key';        // Gemini or Google Cloud key
	public const OPTION_GEMINI_MODEL  = 'eemts_translate_gemini_model';   // e.g. gemini-3.5-flash-lite
	public const OPTION_OLLAMA_URL    = 'eemts_translate_ollama_url';     // e.g. http://localhost:11434/v1/chat/completions
	public const OPTION_OLLAMA_MODEL  = 'eemts_translate_ollama_model';   // e.g. qwen3:14b
	public const OPTION_GLOSSARY      = 'eemts_translate_ee_glossary';
	public const OPTION_SYSTEM_PROMPT = 'eemts_translate_system_prompt';

	public const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

	public const SUPPORTED_LOCALES = [
		'en-GB' => [ 'label' => 'English (UK)',   'flag' => 'EN-GB', 'dir' => 'ltr', 'api_code' => 'en',    'llm_name' => 'British English (en-GB)' ],
		'en-US' => [ 'label' => 'English (US)',   'flag' => 'EN-US', 'dir' => 'ltr', 'api_code' => 'en',    'llm_name' => 'American English (en-US)' ],
		'fr-AF' => [ 'label' => 'African French', 'flag' => 'FR-AF', 'dir' => 'ltr', 'api_code' => 'fr',    'llm_name' => 'African French (natural Francophone Africa ministry phrasing)' ],
		'sw'    => [ 'label' => 'Swahili',        'flag' => 'SW',    'dir' => 'ltr', 'api_code' => 'sw',    'llm_name' => 'East African Kiswahili' ],
		'fr'    => [ 'label' => 'French',         'flag' => 'FR',    'dir' => 'ltr', 'api_code' => 'fr',    'llm_name' => 'Standard French (fr-FR)' ],
		'es'    => [ 'label' => 'Spanish',        'flag' => 'ES',    'dir' => 'ltr', 'api_code' => 'es',    'llm_name' => 'Spanish (Latin America & International)' ],
		'pt'    => [ 'label' => 'Portuguese',     'flag' => 'PT',    'dir' => 'ltr', 'api_code' => 'pt',    'llm_name' => 'Portuguese' ],
		'zh'    => [ 'label' => 'Mandarin',       'flag' => 'ZH',    'dir' => 'ltr', 'api_code' => 'zh-CN', 'llm_name' => 'Simplified Mandarin Chinese' ],
		'ar'    => [ 'label' => 'Arabic',         'flag' => 'AR',    'dir' => 'rtl', 'api_code' => 'ar',    'llm_name' => 'Modern Standard Arabic' ],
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

		$base = [
			'en-GB' => [
				'Calendar' => 'Calendar',
				'All Events' => 'All Events',
				'Pinned Events' => 'Pinned Events',
				'Today' => 'Today',
				'Month View' => 'Month View',
				'Week View' => 'Week View',
				'Agenda List' => 'Agenda List',
				'Add Event' => 'Add Event',
				'Global' => 'Global',
				'National Stock' => 'National Stock',
				'National Board' => 'National Board',
				'National Staff' => 'National Staff',
				'Add Board' => 'Add Board',
				'Add Staff' => 'Add Staff',
				'Current' => 'Current',
				'Left' => 'Left',
				'Associate Nation' => 'Associate Nation',
				'Guardian Nation' => 'Guardian Nation',
				'Emerging Nation' => 'Emerging Nation',
				'Growing Nation' => 'Growing Nation',
				'Multiplying Nation' => 'Multiplying Nation',
				'Nation' => 'Nation',
				'Region' => 'Region',
				'Continent' => 'Continent',
				'Upcoming Events' => 'Upcoming Events',
				'Stories Wall' => 'Stories Wall',
				'Board' => 'Board',
				'Staff' => 'Staff',
				'Edit About' => 'Edit About',
				'Pin Event' => 'Pin Event',
				'Hope for Kids Restock' => 'Hope for Kids Restock',
				'View Only' => 'View Only',
				'Initial Stock' => 'Initial Stock',
				'Current Stock' => 'Current Stock',
				'EE Story Studio' => 'EE Story Studio',
				'EE Story Coaching' => 'EE Story Coaching',
				'Spotlight' => 'Spotlight',
				'Spotting EE Stories' => 'Spotting EE Stories',
				'Asking Questions' => 'Asking Questions',
				'Authentic Writing' => 'Authentic Writing',
				'Phone Photos' => 'Phone Photos',
				'Phone Video' => 'Phone Video',
				'Consent' => 'Consent',
				'Add Workshop' => 'Add Workshop',
				'Add Implementation' => 'Add Implementation',
				'Install App' => 'Install App',
				'Continue Session' => 'Continue Session',
				'EE Ministry Tracking System' => 'EE Ministry Tracking System',
				'Verifying Identity...'       => 'Verifying Identity...',
				'Enter Portal'                => 'Enter Portal',
				'Workshops'                   => 'Workshops',
				'Implementations'             => 'Implementations',
				'Analytics'                   => 'Analytics & Leaderboard',
				'Restock Queue'               => 'Restock Queue',
				'Admin Console'               => 'Admin Console',
				'Request Restock'             => 'Request Restock',
				'Review / Edit'               => 'Review / Edit',
				'Add another story'           => 'Add another story',
				'Logout'                      => 'Log out',
				'Authorized Access Only'      => 'Authorised Access Only',
				'Send 6-Digit Security Code'  => 'Send 6-Digit Security Code',
				'Verify & Continue'           => 'Verify & Continue',
				'Vision'                      => 'Vision',
				'Mission'                     => 'Mission',
				'Core Values'                 => 'Core Values',
				'Beliefs'                     => 'Beliefs',
				'Ministry Health'  => 'Ministry Health',
				'Ministry Health Glossary'    => 'Ministry Health Glossary',
				'Top Performers (Top 10)'     => 'Top Performers (Top 10)',
				'All Years'                   => 'All Years',
				'Show Original'               => 'Show Original',
				'Translated'                  => 'Translated',
			],
			'en-US' => [
				'Calendar' => 'Calendar',
				'All Events' => 'All Events',
				'Pinned Events' => 'Pinned Events',
				'Today' => 'Today',
				'Month View' => 'Month View',
				'Week View' => 'Week View',
				'Agenda List' => 'Agenda List',
				'Add Event' => 'Add Event',
				'Global' => 'Global',
				'National Stock' => 'National Stock',
				'National Board' => 'National Board',
				'National Staff' => 'National Staff',
				'Add Board' => 'Add Board',
				'Add Staff' => 'Add Staff',
				'Current' => 'Current',
				'Left' => 'Left',
				'Associate Nation' => 'Associate Nation',
				'Guardian Nation' => 'Guardian Nation',
				'Emerging Nation' => 'Emerging Nation',
				'Growing Nation' => 'Growing Nation',
				'Multiplying Nation' => 'Multiplying Nation',
				'Nation' => 'Nation',
				'Region' => 'Region',
				'Continent' => 'Continent',
				'Upcoming Events' => 'Upcoming Events',
				'Stories Wall' => 'Stories Wall',
				'Board' => 'Board',
				'Staff' => 'Staff',
				'Edit About' => 'Edit About',
				'Pin Event' => 'Pin Event',
				'Hope for Kids Restock' => 'Hope for Kids Restock',
				'View Only' => 'View Only',
				'Initial Stock' => 'Initial Stock',
				'Current Stock' => 'Current Stock',
				'EE Story Studio' => 'EE Story Studio',
				'EE Story Coaching' => 'EE Story Coaching',
				'Spotlight' => 'Spotlight',
				'Spotting EE Stories' => 'Spotting EE Stories',
				'Asking Questions' => 'Asking Questions',
				'Authentic Writing' => 'Authentic Writing',
				'Phone Photos' => 'Phone Photos',
				'Phone Video' => 'Phone Video',
				'Consent' => 'Consent',
				'Add Workshop' => 'Add Workshop',
				'Add Implementation' => 'Add Implementation',
				'Install App' => 'Install App',
				'Continue Session' => 'Continue Session',
				'EE Ministry Tracking System' => 'EE Ministry Tracking System',
				'Verifying Identity...'       => 'Verifying Identity...',
				'Enter Portal'                => 'Enter Portal',
				'Workshops'                   => 'Workshops',
				'Implementations'             => 'Implementations',
				'Analytics'                   => 'Analytics & Leaderboard',
				'Restock Queue'               => 'Restock Queue',
				'Admin Console'               => 'Admin Console',
				'Request Restock'             => 'Request Restock',
				'Review / Edit'               => 'Review / Edit',
				'Add another story'           => 'Add another story',
				'Logout'                      => 'Logout',
				'Authorized Access Only'      => 'Authorized Access Only',
				'Send 6-Digit Security Code'  => 'Send 6-Digit Security Code',
				'Verify & Continue'           => 'Verify & Continue',
				'Vision'                      => 'Vision',
				'Mission'                     => 'Mission',
				'Core Values'                 => 'Core Values',
				'Beliefs'                     => 'Beliefs',
				'Ministry Health'  => 'Ministry Health',
				'Ministry Health Glossary'    => 'Ministry Health Glossary',
				'Top Performers (Top 10)'     => 'Top Performers (Top 10)',
				'All Years'                   => 'All Years',
				'Show Original'               => 'Show Original',
				'Translated'                  => 'Translated',
			],
			'fr-AF' => [
				'Calendar' => 'Calendrier',
				'All Events' => 'Tous les événements',
				'Pinned Events' => 'Événements épinglés',
				'Today' => 'Aujourd\'hui',
				'Month View' => 'Vue mensuelle',
				'Week View' => 'Vue hebdomadaire',
				'Agenda List' => 'Liste agenda',
				'Add Event' => 'Ajouter un événement',
				'Global' => 'Mondial',
				'National Stock' => 'Stock national',
				'National Board' => 'Conseil national',
				'National Staff' => 'Équipe nationale',
				'Add Board' => 'Ajouter au conseil',
				'Add Staff' => 'Ajouter du personnel',
				'Current' => 'Actuel',
				'Left' => 'Ancien',
				'Associate Nation' => 'Nation associée',
				'Guardian Nation' => 'Nation tutrice',
				'Emerging Nation' => 'Nation émergente',
				'Growing Nation' => 'Nation en croissance',
				'Multiplying Nation' => 'Nation multiplicatrice',
				'Nation' => 'Nation',
				'Region' => 'Région',
				'Continent' => 'Continent',
				'Upcoming Events' => 'Événements à venir',
				'Stories Wall' => 'Mur des témoignages',
				'Board' => 'Conseil',
				'Staff' => 'Équipe',
				'Edit About' => 'Modifier À propos',
				'Pin Event' => 'Épingler un événement',
				'Hope for Kids Restock' => 'Réapprovisionnement Hope for Kids',
				'View Only' => 'Lecture seule',
				'Initial Stock' => 'Stock initial',
				'Current Stock' => 'Stock actuel',
				'EE Story Studio' => 'Studio de Témoignages EE',
				'EE Story Coaching' => 'Coaching Témoignages EE',
				'Spotlight' => 'À la une',
				'Spotting EE Stories' => 'Repérer les témoignages',
				'Asking Questions' => 'Poser les bonnes questions',
				'Authentic Writing' => 'Écriture authentique',
				'Phone Photos' => 'Photos téléphone',
				'Phone Video' => 'Vidéo téléphone',
				'Consent' => 'Consentement',
				'Add Workshop' => 'Ajouter un atelier',
				'Add Implementation' => 'Ajouter une mise en œuvre',
				'Install App' => 'Installer l’app',
				'Continue Session' => 'Poursuivre la session',
				'EE Ministry Tracking System' => 'Système de Suivi des Ministères EE',
				'Verifying Identity...'       => 'Vérification de l’identité en cours...',
				'Enter Portal'                => 'Accéder au portail',
				'Workshops'                   => 'Ateliers',
				'Implementations'             => 'Implémentations',
				'Analytics'                   => 'Analytique & Classement',
				'Restock Queue'               => 'Réapprovisionnement',
				'Admin Console'               => 'Console Admin',
				'Request Restock'             => 'Demander un réapprovisionnement',
				'Review / Edit'               => 'Consulter / Modifier',
				'Add another story'           => 'Ajouter un autre témoignage',
				'Logout'                      => 'Déconnexion',
				'Authorized Access Only'      => 'Accès autorisé uniquement',
				'Send 6-Digit Security Code'  => 'Envoyer le code de sécurité à 6 chiffres',
				'Verify & Continue'           => 'Vérifier et continuer',
				'Vision'                      => 'Vision',
				'Mission'                     => 'Mission',
				'Core Values'                 => 'Valeurs fondamentales',
				'Beliefs'                     => 'Croyances',
				'Ministry Health'  => 'Indicateurs de santé du ministère',
				'Ministry Health Glossary'    => 'Glossaire de santé du ministère',
				'Top Performers (Top 10)'     => 'Meilleures performances (Top 10)',
				'All Years'                   => 'Toutes les années',
				'Show Original'               => 'Afficher l’original',
				'Translated'                  => 'Traduit',
			],
			'fr' => [
				'Calendar' => 'Calendrier',
				'All Events' => 'Tous les événements',
				'Pinned Events' => 'Événements épinglés',
				'Today' => 'Aujourd\'hui',
				'Month View' => 'Vue mensuelle',
				'Week View' => 'Vue hebdomadaire',
				'Agenda List' => 'Liste agenda',
				'Add Event' => 'Ajouter un événement',
				'Global' => 'Mondial',
				'National Stock' => 'Stock national',
				'National Board' => 'Conseil national',
				'National Staff' => 'Personnel national',
				'Add Board' => 'Ajouter au conseil',
				'Add Staff' => 'Ajouter du personnel',
				'Current' => 'Actuel',
				'Left' => 'Ancien',
				'Associate Nation' => 'Nation associée',
				'Guardian Nation' => 'Nation tutrice',
				'Emerging Nation' => 'Nation émergente',
				'Growing Nation' => 'Nation en croissance',
				'Multiplying Nation' => 'Nation multiplicatrice',
				'Nation' => 'Nation',
				'Region' => 'Région',
				'Continent' => 'Continent',
				'Upcoming Events' => 'Événements à venir',
				'Stories Wall' => 'Mur des témoignages',
				'Board' => 'Conseil',
				'Staff' => 'Personnel',
				'Edit About' => 'Modifier À propos',
				'Pin Event' => 'Épingler un événement',
				'Hope for Kids Restock' => 'Réapprovisionnement Hope for Kids',
				'View Only' => 'Lecture seule',
				'Initial Stock' => 'Stock initial',
				'Current Stock' => 'Stock actuel',
				'EE Story Studio' => 'Studio de Témoignages EE',
				'EE Story Coaching' => 'Coaching Témoignages EE',
				'Spotlight' => 'À la une',
				'Spotting EE Stories' => 'Repérer les témoignages',
				'Asking Questions' => 'Poser les bonnes questions',
				'Authentic Writing' => 'Écriture authentique',
				'Phone Photos' => 'Photos smartphone',
				'Phone Video' => 'Vidéo smartphone',
				'Consent' => 'Consentement',
				'Add Workshop' => 'Ajouter un atelier',
				'Add Implementation' => 'Ajouter une mise en œuvre',
				'Install App' => 'Installer l’application',
				'Continue Session' => 'Poursuivre la session',
				'EE Ministry Tracking System' => 'Système de Suivi des Ministères EE',
				'Verifying Identity...'       => 'Vérification de l’identité...',
				'Enter Portal'                => 'Entrer dans le portail',
				'Workshops'                   => 'Ateliers',
				'Implementations'             => 'Implémentations',
				'Analytics'                   => 'Analytique & Classement',
				'Restock Queue'               => 'Approvisionnements',
				'Admin Console'               => 'Console d’administration',
				'Request Restock'             => 'Demander un réapprovisionnement',
				'Review / Edit'               => 'Consulter / Modifier',
				'Add another story'           => 'Ajouter un autre récit',
				'Logout'                      => 'Se déconnecter',
				'Authorized Access Only'      => 'Accès autorisé uniquement',
				'Send 6-Digit Security Code'  => 'Envoyer le code à 6 chiffres',
				'Verify & Continue'           => 'Vérifier et continuer',
				'Vision'                      => 'Vision',
				'Mission'                     => 'Mission',
				'Core Values'                 => 'Valeurs clés',
				'Beliefs'                     => 'Déclaration de foi',
				'Ministry Health'  => 'Indicateurs de santé ministérielle',
				'Ministry Health Glossary'    => 'Glossaire des indicateurs',
				'Top Performers (Top 10)'     => 'Top 10 des nations',
				'All Years'                   => 'Toutes les années',
				'Show Original'               => 'Voir l’original',
				'Translated'                  => 'Traduit',
			],
			'sw' => [
				'Calendar' => 'Kalenda',
				'All Events' => 'Matukio Yote',
				'Pinned Events' => 'Matukio Maalum',
				'Today' => 'Leo',
				'Month View' => 'Mwonekano wa Mwezi',
				'Week View' => 'Mwonekano wa Wiki',
				'Agenda List' => 'Orodha ya Ratiba',
				'Add Event' => 'Ongeza Tukio',
				'Global' => 'Dunia',
				'National Stock' => 'Hifadhi ya Taifa',
				'National Board' => 'Bodi ya Taifa',
				'National Staff' => 'Wafanyakazi wa Taifa',
				'Add Board' => 'Ongeza Bodi',
				'Add Staff' => 'Ongeza Mfanyakazi',
				'Current' => 'Wa Sasa',
				'Left' => 'Aliondoka',
				'Associate Nation' => 'Taifa Shirikishi',
				'Guardian Nation' => 'Taifa Mlezi',
				'Emerging Nation' => 'Taifa Linaloibuka',
				'Growing Nation' => 'Taifa Linalokua',
				'Multiplying Nation' => 'Taifa Linalozidisha',
				'Nation' => 'Taifa',
				'Region' => 'Kanda',
				'Continent' => 'Bara',
				'Upcoming Events' => 'Matukio Yajayo',
				'Stories Wall' => 'Ukuta wa Shuhuda',
				'Board' => 'Bodi',
				'Staff' => 'Wafanyakazi',
				'Edit About' => 'Hariri Kuhusu',
				'Pin Event' => 'Bandika Tukio',
				'Hope for Kids Restock' => 'Agizo la Vitabu vya Hope for Kids',
				'View Only' => 'Kuona Tu',
				'Initial Stock' => 'Hifadhi ya Awali',
				'Current Stock' => 'Hifadhi ya Sasa',
				'EE Story Studio' => 'Studio ya Shuhuda za EE',
				'EE Story Coaching' => 'Mwongozo wa Shuhuda za EE',
				'Spotlight' => 'Angazio',
				'Spotting EE Stories' => 'Kutambua Shuhuda za EE',
				'Asking Questions' => 'Kuuliza Maswali Sahihi',
				'Authentic Writing' => 'Uandishi Halisi',
				'Phone Photos' => 'Picha za Simu',
				'Phone Video' => 'Video za Simu',
				'Consent' => 'Ruhusa',
				'Add Workshop' => 'Ongeza Warsha',
				'Add Implementation' => 'Ongeza Utekelezaji',
				'Install App' => 'Sakinisha App',
				'Continue Session' => 'Endelea na Kikao',
				'EE Ministry Tracking System' => 'Mfumo wa Ufuatiliaji wa Huduma wa EE',
				'Verifying Identity...'       => 'Inathibitisha utambulisho...',
				'Enter Portal'                => 'Ingia kwenye Mfumo',
				'Workshops'                   => 'Warsha',
				'Implementations'             => 'Utekelezaji',
				'Analytics'                   => 'Uchambuzi na Ubora',
				'Restock Queue'               => 'Maombi ya Vifaa',
				'Admin Console'               => 'Dashibodi ya Msimamizi',
				'Request Restock'             => 'Omba Vifaa Vipya',
				'Review / Edit'               => 'Kagua / Hariri',
				'Add another story'           => 'Ongeza ushuhuda mwingine',
				'Logout'                      => 'Ondoka',
				'Authorized Access Only'      => 'Ufikiaji kwa Walioidhinishwa Pekee',
				'Send 6-Digit Security Code'  => 'Tuma Msimbo wa Nambari 6',
				'Verify & Continue'           => 'Thibitisha na Endelea',
				'Vision'                      => 'Maono',
				'Mission'                     => 'Utume',
				'Core Values'                 => 'Maadili Makuu',
				'Beliefs'                     => 'Imani Yetu',
				'Ministry Health'  => 'Viashiria vya Afya ya Huduma',
				'Ministry Health Glossary'    => 'Faharasa ya Afya ya Huduma',
				'Top Performers (Top 10)'     => 'Mataifa 10 Bora',
				'All Years'                   => 'Miaka Yote',
				'Show Original'               => 'Onyesha Asili',
				'Translated'                  => 'Imetafsiriwa',
			],
			'es' => [
				'Calendar' => 'Calendario',
				'All Events' => 'Todos los eventos',
				'Pinned Events' => 'Eventos fijados',
				'Today' => 'Hoy',
				'Month View' => 'Vista mensual',
				'Week View' => 'Vista semanal',
				'Agenda List' => 'Lista de agenda',
				'Add Event' => 'Agregar evento',
				'Global' => 'Global',
				'National Stock' => 'Inventario nacional',
				'National Board' => 'Junta nacional',
				'National Staff' => 'Personal nacional',
				'Add Board' => 'Agregar junta',
				'Add Staff' => 'Agregar personal',
				'Current' => 'Actual',
				'Left' => 'Retirado',
				'Associate Nation' => 'Nación asociada',
				'Guardian Nation' => 'Nación guardiana',
				'Emerging Nation' => 'Nación emergente',
				'Growing Nation' => 'Nación en crecimiento',
				'Multiplying Nation' => 'Nación multiplicadora',
				'Nation' => 'Nación',
				'Region' => 'Región',
				'Continent' => 'Continente',
				'Upcoming Events' => 'Próximos eventos',
				'Stories Wall' => 'Muro de testimonios',
				'Board' => 'Junta',
				'Staff' => 'Personal',
				'Edit About' => 'Editar Acerca de',
				'Pin Event' => 'Fijar evento',
				'Hope for Kids Restock' => 'Reabastecimiento Hope for Kids',
				'View Only' => 'Solo lectura',
				'Initial Stock' => 'Inventario inicial',
				'Current Stock' => 'Inventario actual',
				'EE Story Studio' => 'Estudio de Testimonios EE',
				'EE Story Coaching' => 'Guía de Testimonios EE',
				'Spotlight' => 'Destacado',
				'Spotting EE Stories' => 'Identificar Testimonios EE',
				'Asking Questions' => 'Hacer Buenas Preguntas',
				'Authentic Writing' => 'Escritura Auténtica',
				'Phone Photos' => 'Fotos con Teléfono',
				'Phone Video' => 'Video con Teléfono',
				'Consent' => 'Permiso',
				'Add Workshop' => 'Agregar Taller',
				'Add Implementation' => 'Agregar Implementación',
				'Install App' => 'Instalar App',
				'Continue Session' => 'Continuar Sesión',
				'EE Ministry Tracking System' => 'Sistema de Seguimiento Ministerial de EE',
				'Verifying Identity...'       => 'Verificando identidad...',
				'Enter Portal'                => 'Ingresar al portal',
				'Workshops'                   => 'Talleres',
				'Implementations'             => 'Implementaciones',
				'Analytics'                   => 'Analítica y Clasificación',
				'Restock Queue'               => 'Reposición de Stock',
				'Admin Console'               => 'Consola de administración',
				'Request Restock'             => 'Solicitar reposición',
				'Review / Edit'               => 'Revisar / Editar',
				'Add another story'           => 'Agregar otro testimonio',
				'Logout'                      => 'Cerrar sesión',
				'Authorized Access Only'      => 'Solo acceso autorizado',
				'Send 6-Digit Security Code'  => 'Enviar código de 6 dígitos',
				'Verify & Continue'           => 'Verificar y continuar',
				'Vision'                      => 'Visión',
				'Mission'                     => 'Misión',
				'Core Values'                 => 'Valores fundamentales',
				'Beliefs'                     => 'Creencias',
				'Ministry Health'  => 'Indicadores de salud ministerial',
				'Ministry Health Glossary'    => 'Glosario de salud ministerial',
				'Top Performers (Top 10)'     => 'Mejores desempeños (Top 10)',
				'All Years'                   => 'Todos los años',
				'Show Original'               => 'Ver original',
				'Translated'                  => 'Traducido',
			],
			'pt' => [
				'Calendar' => 'Calendário',
				'All Events' => 'Todos os eventos',
				'Pinned Events' => 'Eventos fixados',
				'Today' => 'Hoje',
				'Month View' => 'Visão mensal',
				'Week View' => 'Visão semanal',
				'Agenda List' => 'Lista de agenda',
				'Add Event' => 'Adicionar evento',
				'Global' => 'Global',
				'National Stock' => 'Estoque nacional',
				'National Board' => 'Conselho nacional',
				'National Staff' => 'Equipe nacional',
				'Add Board' => 'Adicionar conselho',
				'Add Staff' => 'Adicionar equipe',
				'Current' => 'Atual',
				'Left' => 'Saiu',
				'Associate Nation' => 'Nação associada',
				'Guardian Nation' => 'Nação guardiã',
				'Emerging Nation' => 'Nação emergente',
				'Growing Nation' => 'Nação em crescimento',
				'Multiplying Nation' => 'Nação multiplicadora',
				'Nation' => 'Nação',
				'Region' => 'Região',
				'Continent' => 'Continente',
				'Upcoming Events' => 'Próximos eventos',
				'Stories Wall' => 'Mural de testemunhos',
				'Board' => 'Conselho',
				'Staff' => 'Equipe',
				'Edit About' => 'Editar Sobre',
				'Pin Event' => 'Fixar evento',
				'Hope for Kids Restock' => 'Reposição Hope for Kids',
				'View Only' => 'Somente leitura',
				'Initial Stock' => 'Estoque inicial',
				'Current Stock' => 'Estoque atual',
				'EE Story Studio' => 'Estúdio de Testemunhos EE',
				'EE Story Coaching' => 'Mentoria de Testemunhos EE',
				'Spotlight' => 'Destaque',
				'Spotting EE Stories' => 'Identificar Histórias EE',
				'Asking Questions' => 'Fazer Boas Perguntas',
				'Authentic Writing' => 'Escrita Autêntica',
				'Phone Photos' => 'Fotos no Celular',
				'Phone Video' => 'Vídeo no Celular',
				'Consent' => 'Permissão',
				'Add Workshop' => 'Adicionar Workshop',
				'Add Implementation' => 'Adicionar Implementação',
				'Install App' => 'Instalar App',
				'Continue Session' => 'Continuar Sessão',
				'EE Ministry Tracking System' => 'Sistema de Monitoramento Ministerial EE',
				'Verifying Identity...'       => 'Verificando identidade...',
				'Enter Portal'                => 'Entrar no portal',
				'Workshops'                   => 'Treinamentos',
				'Implementations'             => 'Implementações',
				'Analytics'                   => 'Análises e Ranking',
				'Restock Queue'               => 'Fila de Reposição',
				'Admin Console'               => 'Console administrativo',
				'Request Restock'             => 'Solicitar reposição',
				'Review / Edit'               => 'Revisar / Editar',
				'Add another story'           => 'Adicionar outro testemunho',
				'Logout'                      => 'Sair',
				'Authorized Access Only'      => 'Acesso apenas para autorizados',
				'Send 6-Digit Security Code'  => 'Enviar código de 6 dígitos',
				'Verify & Continue'           => 'Verificar e continuar',
				'Vision'                      => 'Visão',
				'Mission'                     => 'Missão',
				'Core Values'                 => 'Valores centrais',
				'Beliefs'                     => 'Crenças',
				'Ministry Health'  => 'Indicadores de saúde ministerial',
				'Ministry Health Glossary'    => 'Glossário de saúde ministerial',
				'Top Performers (Top 10)'     => 'Melhores desempenhos (Top 10)',
				'All Years'                   => 'Todos os anos',
				'Show Original'               => 'Ver original',
				'Translated'                  => 'Traduzido',
			],
			'zh' => [
				'Calendar' => '日程日历',
				'All Events' => '全部活动',
				'Pinned Events' => '置顶活动',
				'Today' => '今天',
				'Month View' => '月视图',
				'Week View' => '周视图',
				'Agenda List' => '日程列表',
				'Add Event' => '添加活动',
				'Global' => '全球',
				'National Stock' => '国家库存',
				'National Board' => '国家董事会',
				'National Staff' => '国家同工团队',
				'Add Board' => '添加董事会成员',
				'Add Staff' => '添加同工',
				'Current' => '现任',
				'Left' => '已离任',
				'Associate Nation' => '联系国家',
				'Guardian Nation' => '监护国家',
				'Emerging Nation' => '新兴国家',
				'Growing Nation' => '成长国家',
				'Multiplying Nation' => '倍增国家',
				'Nation' => '国家',
				'Region' => '区域',
				'Continent' => '大洲',
				'Upcoming Events' => '近期活动',
				'Stories Wall' => '见证墙',
				'Board' => '董事会',
				'Staff' => '同工团队',
				'Edit About' => '编辑简介',
				'Pin Event' => '置顶活动',
				'Hope for Kids Restock' => 'Hope for Kids 补货审批',
				'View Only' => '仅查看',
				'Initial Stock' => '初始库存',
				'Current Stock' => '当前库存',
				'EE Story Studio' => 'EE 见证工作室',
				'EE Story Coaching' => 'EE 见证辅导',
				'Spotlight' => '精选',
				'Spotting EE Stories' => '发掘 EE 见证',
				'Asking Questions' => '提出好问题',
				'Authentic Writing' => '真实书写',
				'Phone Photos' => '手机摄影',
				'Phone Video' => '手机视频',
				'Consent' => '授权同意',
				'Add Workshop' => '添加培训班',
				'Add Implementation' => '添加教会实施',
				'Install App' => '安装应用',
				'Continue Session' => '继续会话',
				'EE Ministry Tracking System' => 'EE 事工追踪系统',
				'Verifying Identity...'       => '正在验证身份...',
				'Enter Portal'                => '进入门户',
				'Workshops'                   => '培训营',
				'Implementations'             => '事工推行',
				'Analytics'                   => '数据分析与排行榜',
				'Restock Queue'               => '补货队列',
				'Admin Console'               => '管理控制台',
				'Request Restock'             => '申请补货',
				'Review / Edit'               => '查看 / 编辑',
				'Add another story'           => '添加另一篇见证',
				'Logout'                      => '退出登录',
				'Authorized Access Only'      => '仅限授权人员访问',
				'Send 6-Digit Security Code'  => '发送6位安全验证码',
				'Verify & Continue'           => '验证并继续',
				'Vision'                      => '异象',
				'Mission'                     => '使命',
				'Core Values'                 => '核心价值观',
				'Beliefs'                     => '信仰告白',
				'Ministry Health'  => '事工健康指标',
				'Ministry Health Glossary'    => '事工健康词汇表',
				'Top Performers (Top 10)'     => '前10名表现榜单',
				'All Years'                   => '所有年份',
				'Show Original'               => '显示原文',
				'Translated'                  => '已翻译',
			],
			'ar' => [
				'Calendar' => 'التقويم',
				'All Events' => 'جميع الفعاليات',
				'Pinned Events' => 'الفعاليات المثبتة',
				'Today' => 'اليوم',
				'Month View' => 'عرض شهري',
				'Week View' => 'عرض أسبوعي',
				'Agenda List' => 'قائمة الجدول',
				'Add Event' => 'إضافة فعالية',
				'Global' => 'عالمي',
				'National Stock' => 'المخزون الوطني',
				'National Board' => 'المجلس الوطني',
				'National Staff' => 'الفريق الوطني',
				'Add Board' => 'إضافة عضو مجلس',
				'Add Staff' => 'إضافة موظف',
				'Current' => 'حالي',
				'Left' => 'سابق',
				'Associate Nation' => 'دولة منتسبة',
				'Guardian Nation' => 'دولة راعية',
				'Emerging Nation' => 'دولة ناشئة',
				'Growing Nation' => 'دولة نامية',
				'Multiplying Nation' => 'دولة متضاعفة',
				'Nation' => 'الدولة',
				'Region' => 'المنطقة',
				'Continent' => 'القارة',
				'Upcoming Events' => 'الفعاليات القادمة',
				'Stories Wall' => 'حائط القصص',
				'Board' => 'مجلس الإدارة',
				'Staff' => 'فريق العمل',
				'Edit About' => 'تعديل النبذة',
				'Pin Event' => 'تثبيت فعالية',
				'Hope for Kids Restock' => 'إعادة تزويد Hope for Kids',
				'View Only' => 'للعرض فقط',
				'Initial Stock' => 'المخزون الأولي',
				'Current Stock' => 'المخزون الحالي',
				'EE Story Studio' => 'استوديو قصص EE',
				'EE Story Coaching' => 'تدريب قصص EE',
				'Spotlight' => 'إضاءة',
				'Spotting EE Stories' => 'اكتشاف قصص EE',
				'Asking Questions' => 'طرح الأسئلة الصحيحة',
				'Authentic Writing' => 'كتابة أصيلة',
				'Phone Photos' => 'تصوير بالهاتف',
				'Phone Video' => 'فيديو بالهاتف',
				'Consent' => 'الموافقة',
				'Add Workshop' => 'إضافة ورشة عمل',
				'Add Implementation' => 'إضافة تطبيق كنسي',
				'Install App' => 'تثبيت التطبيق',
				'Continue Session' => 'متابعة الجلسة',
				'EE Ministry Tracking System' => 'نظام متابعة خدمة الكرازة العالمية (EE)',
				'Verifying Identity...'       => 'جارٍ التحقق من الهوية...',
				'Enter Portal'                => 'الدخول إلى البوابة',
				'Workshops'                   => 'الورش التدريبية',
				'Implementations'             => 'التطبيقات الميدانية',
				'Analytics'                   => 'التحليلات وقائمة التميز',
				'Restock Queue'               => 'طلبات التزويد',
				'Admin Console'               => 'لوحة الإدارة',
				'Request Restock'             => 'طلب إعادة تزويد',
				'Review / Edit'               => 'مراجعة / تعديل',
				'Add another story'           => 'إضافة شهادة أخرى',
				'Logout'                      => 'تسجيل الخروج',
				'Authorized Access Only'      => 'الدخول للمصرح لهم فقط',
				'Send 6-Digit Security Code'  => 'إرسال رمز التحقق المكون من 6 أرقام',
				'Verify & Continue'           => 'تحقق ومتابعة',
				'Vision'                      => 'الرؤية',
				'Mission'                     => 'الرسالة',
				'Core Values'                 => 'القيم الأساسية',
				'Beliefs'                     => 'المعتقدات',
				'Ministry Health'  => 'مؤشرات صحة الخدمة',
				'Ministry Health Glossary'    => 'دليل مؤشرات الخدمة',
				'Top Performers (Top 10)'     => 'أفضل 10 دول أداءً',
				'All Years'                   => 'جميع السنوات',
				'Show Original'               => 'عرض النص الأصلي',
				'Translated'                  => 'مترجم',
			],
		];

		foreach ( $custom as $locale => $entries ) {
			if ( isset( $base[ $locale ] ) && is_array( $entries ) ) {
				$base[ $locale ] = array_merge( $base[ $locale ], $entries );
			}
		}

		return $base;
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

	public static function is_server_translator_configured(): bool {
		$provider = (string) get_option( self::OPTION_PROVIDER, 'gemini' );
		if ( 'ollama' === $provider ) {
			return trim( (string) get_option( self::OPTION_OLLAMA_URL, '' ) ) !== '';
		}
		return Crypto::get_secret_option( self::OPTION_API_KEY, 'EEMTS_TRANSLATE_API_KEY' ) !== '';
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
	 * Intelligent, non-destructive batch translator with MySQL caching.
	 * Supports Gemini Free Tier LLM (with editable EE Glossary & System Prompt),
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
			if ( $clean === '' || is_numeric( $clean ) || strlen( $clean ) < 2 ) {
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
			if ( is_string( $cached ) && $cached !== '' ) {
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

		// 6.9.6 (P2-2): daily machine-translation budget. Past it, serve the
		// dictionary or the source text instead of calling the paid provider,
		// and alert the site admins (SystemLogger::error emails admin_email).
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
		$provider = (string) get_option( self::OPTION_PROVIDER, 'gemini' );
		$chunks   = array_chunk( $missing, 50, true );

		foreach ( $chunks as $chunk ) {
			$t0             = microtime( true );
			$translated_map = [];
			if ( 'google_v2' === $provider ) {
				$translated_map = self::call_google_v2( $chunk, $loc );
			} elseif ( 'ollama' === $provider ) {
				$translated_map = self::call_ollama_compatible( $chunk, $loc );
			} else {
				$translated_map = self::call_gemini_llm( $chunk, $loc );
			}
			$t_ms = (int) round( ( microtime( true ) - $t0 ) * 1000 );
			if ( empty( $translated_map ) ) {
				SystemLogger::error( 'translation', "Translation provider '{$provider}' returned empty result for {$loc}", [ 'provider' => $provider, 'locale' => $loc, 'batch_size' => count( $chunk ) ], $t_ms );
			} elseif ( $t_ms >= 9000 ) {
				SystemLogger::caution( 'translation', "Slow translation batch ({$provider} -> {$loc}): {$t_ms}ms", [ 'provider' => $provider, 'locale' => $loc, 'batch_size' => count( $chunk ) ], $t_ms );
			} else {
				SystemLogger::perf( 'translation', "Translated " . count( $chunk ) . " string(s) via {$provider} ({$loc}) in {$t_ms}ms", [ 'provider' => $provider, 'locale' => $loc ], $t_ms );
			}

			foreach ( $chunk as $h => $src ) {
				$out_str         = isset( $translated_map[ $src ] ) && is_string( $translated_map[ $src ] ) && trim( $translated_map[ $src ] ) !== ''
					? trim( $translated_map[ $src ] )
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
	 * Uses compact numeric keys ("0", "1", ...) instead of duplicating full English strings
	 * as JSON keys—cutting output tokens in half (~2x faster) and preventing quote/apostrophe
	 * key-mismatch failures.
	 *
	 * @return array{0: string, 1: string, 2: array<int|string, string>}
	 */
	private static function build_llm_prompt( array $chunk, string $loc ): array {
		$target_name = self::SUPPORTED_LOCALES[ $loc ]['llm_name'] ?? $loc;
		$sys_prompt  = trim( (string) get_option( self::OPTION_SYSTEM_PROMPT, '' ) ) ?: self::get_default_system_prompt();
		$glossary    = trim( (string) get_option( self::OPTION_GLOSSARY, '' ) ) ?: self::get_default_glossary();

		$indexed_input = [];
		$idx           = 0;
		foreach ( $chunk as $src ) {
			$indexed_input[ (string) $idx ] = (string) $src;
			$idx++;
		}

		$full_system = $sys_prompt . "\n\nEE PROTECTED GLOSSARY:\n" . $glossary;
		$user_msg    = "Target Language: {$target_name}\n\n"
			. "Translate every string value in this JSON object into {$target_name}. "
			. "Return ONLY a valid JSON object with the exact same numeric string keys (\"0\", \"1\", ...):\n"
			. wp_json_encode( $indexed_input, JSON_UNESCAPED_UNICODE );

		return [ $full_system, $user_msg, $indexed_input ];
	}

	/**
	 * Maps decoded LLM JSON back to [ original_source => translated_text ].
	 * Supports numeric-indexed objects, arrays, or original-keyed objects.
	 */
	private static function parse_llm_json( string $raw_text, array $indexed_input = [] ): array {
		$clean = trim( $raw_text );
		$clean = preg_replace( '/^```(?:json)?\s*/i', '', $clean );
		$clean = preg_replace( '/\s*```$/', '', $clean );

		$decoded = json_decode( (string) $clean, true );
		if ( ! is_array( $decoded ) ) {
			// Attempt to extract first JSON object if wrapped in prose
			if ( preg_match( '/\{.*\}/s', (string) $clean, $m ) ) {
				$decoded = json_decode( $m[0], true );
			}
		}
		if ( ! is_array( $decoded ) ) {
			return [];
		}

		if ( empty( $indexed_input ) ) {
			return $decoded;
		}

		$mapped = [];
		foreach ( $indexed_input as $key => $orig ) {
			if ( isset( $decoded[ $key ] ) && is_string( $decoded[ $key ] ) && trim( $decoded[ $key ] ) !== '' ) {
				$mapped[ $orig ] = trim( $decoded[ $key ] );
			} elseif ( isset( $decoded[ (int) $key ] ) && is_string( $decoded[ (int) $key ] ) && trim( $decoded[ (int) $key ] ) !== '' ) {
				$mapped[ $orig ] = trim( $decoded[ (int) $key ] );
			} elseif ( isset( $decoded[ $orig ] ) && is_string( $decoded[ $orig ] ) && trim( $decoded[ $orig ] ) !== '' ) {
				$mapped[ $orig ] = trim( $decoded[ $orig ] );
			}
		}
		return $mapped;
	}

	private static function call_gemini_llm( array $chunk, string $loc ): array {
		$api_key = Crypto::get_secret_option( self::OPTION_API_KEY, 'EEMTS_TRANSLATE_API_KEY' );
		$saved   = trim( (string) get_option( self::OPTION_GEMINI_MODEL, self::DEFAULT_GEMINI_MODEL ) );

		$deprecated_models = [
			'gemini-1.5-flash',
			'gemini-1.5-pro',
			'gemini-2.0-flash',
			'gemini-2.0-flash-lite',
			'gemini-2.5-flash',
			'gemini-2.5-flash-lite',
			'gemini-2.5-pro',
		];
		if ( $saved === '' || in_array( strtolower( $saved ), $deprecated_models, true ) ) {
			$saved = self::DEFAULT_GEMINI_MODEL;
			update_option( self::OPTION_GEMINI_MODEL, self::DEFAULT_GEMINI_MODEL );
		}
		if ( $api_key === '' ) {
			SystemLogger::caution( 'translation', 'Gemini API key is empty. Configure it under WP Admin -> LLM Translation.' );
			return [];
		}

		[ $sys, $usr, $indexed_input ] = self::build_llm_prompt( $chunk, $loc );

		$models_to_try = array_values( array_unique( [ $saved, self::DEFAULT_GEMINI_MODEL ] ) );
		$last_err      = '';

		foreach ( $models_to_try as $model ) {
			// 1. Primary: Google AI Studio Interactions API (v1beta/interactions)
			$inter_endpoint = 'https://generativelanguage.googleapis.com/v1beta/interactions?key=' . rawurlencode( $api_key );
			$inter_resp     = wp_remote_post( $inter_endpoint, [
				'headers' => [
					'Content-Type'   => 'application/json',
					'x-goog-api-key' => $api_key,
				],
				'body'    => wp_json_encode( [
					'model'              => $model,
					'system_instruction' => $sys,
					'input'              => $usr,
					'generation_config'  => [
						'temperature'        => 0.1,
						'response_mime_type' => 'application/json',
					],
				] ),
				'timeout' => 15,
			] );

			if ( ! is_wp_error( $inter_resp ) ) {
				$i_code = (int) wp_remote_retrieve_response_code( $inter_resp );
				$i_raw  = (string) wp_remote_retrieve_body( $inter_resp );
				$i_body = json_decode( $i_raw, true );
				if ( $i_code >= 200 && $i_code < 300 && is_array( $i_body ) ) {
					$i_text = '';
					if ( ! empty( $i_body['outputs'] ) && is_array( $i_body['outputs'] ) ) {
						for ( $idx = count( $i_body['outputs'] ) - 1; $idx >= 0; $idx-- ) {
							$out_item = $i_body['outputs'][ $idx ];
							if ( ! empty( $out_item['text'] ) ) {
								$i_text = (string) $out_item['text'];
								break;
							}
						}
					}
					if ( $i_text === '' && ! empty( $i_body['candidates'][0]['content']['parts'][0]['text'] ) ) {
						$i_text = (string) $i_body['candidates'][0]['content']['parts'][0]['text'];
					}
					$parsed = self::parse_llm_json( $i_text, $indexed_input );
					if ( ! empty( $parsed ) ) {
						if ( $model !== $saved ) {
							update_option( self::OPTION_GEMINI_MODEL, $model );
						}
						return $parsed;
					}
				} elseif ( $i_code === 401 ) {
					$api_err  = (string) ( $i_body['error']['message'] ?? substr( $i_raw, 0, 240 ) );
					$last_err = "HTTP {$i_code} ({$model}): {$api_err}";
					break;
				}
			}

			// 2. Fallback: Standard generateContent endpoint with gemini-3.5-flash-lite
			$endpoint = sprintf(
				'https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s',
				rawurlencode( $model ),
				rawurlencode( $api_key )
			);

			$resp = wp_remote_post( $endpoint, [
				'headers' => [
					'Content-Type'   => 'application/json',
					'x-goog-api-key' => $api_key,
				],
				'body'    => wp_json_encode( [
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
				] ),
				'timeout' => 15,
			] );

			if ( is_wp_error( $resp ) ) {
				$last_err = $resp->get_error_message();
				continue;
			}

			$code = (int) wp_remote_retrieve_response_code( $resp );
			$raw  = (string) wp_remote_retrieve_body( $resp );
			$body = json_decode( $raw, true );

			if ( $code >= 200 && $code < 300 ) {
				$text   = (string) ( $body['candidates'][0]['content']['parts'][0]['text'] ?? '' );
				$parsed = self::parse_llm_json( $text, $indexed_input );
				if ( ! empty( $parsed ) ) {
					if ( $model !== $saved ) {
						update_option( self::OPTION_GEMINI_MODEL, $model );
					}
					return $parsed;
				}
				$last_err = 'Empty or unparseable JSON returned by ' . $model;
				continue;
			}

			$api_err  = (string) ( $body['error']['message'] ?? substr( $raw, 0, 240 ) );
			$last_err = "HTTP {$code} ({$model}): {$api_err}";
			if ( $code === 401 ) {
				break;
			}
		}

		SystemLogger::error( 'translation', 'Gemini translation failed: ' . $last_err, [ 'locale' => $loc, 'batch_size' => count( $chunk ) ] );
		return [];
	}

	private static function call_ollama_compatible( array $chunk, string $loc ): array {
		$url   = trim( (string) get_option( self::OPTION_OLLAMA_URL, '' ) );
		$model = trim( (string) get_option( self::OPTION_OLLAMA_MODEL, 'qwen3:14b' ) ) ?: 'qwen3:14b';
		$key   = Crypto::get_secret_option( self::OPTION_API_KEY, 'EEMTS_TRANSLATE_API_KEY' );
		if ( $url === '' ) {
			return [];
		}

		[ $sys, $usr, $indexed_input ] = self::build_llm_prompt( $chunk, $loc );
		$headers = [ 'Content-Type' => 'application/json' ];
		if ( $key !== '' ) {
			$headers['Authorization'] = 'Bearer ' . $key;
		}

		$resp = wp_remote_post( $url, [
			'headers' => $headers,
			'body'    => wp_json_encode( [
				'model'       => $model,
				'temperature' => 0.1,
				'messages'    => [
					[ 'role' => 'system', 'content' => $sys ],
					[ 'role' => 'user',   'content' => $usr ],
				],
			] ),
			'timeout' => 45,
		] );

		if ( is_wp_error( $resp ) ) {
			return [];
		}

		$body = json_decode( wp_remote_retrieve_body( $resp ), true );
		$text = (string) ( $body['choices'][0]['message']['content'] ?? '' );
		return self::parse_llm_json( $text, $indexed_input );
	}

	private static function call_google_v2( array $chunk, string $loc ): array {
		$api_key  = Crypto::get_secret_option( self::OPTION_API_KEY, 'EEMTS_TRANSLATE_API_KEY' );
		$api_code = self::SUPPORTED_LOCALES[ $loc ]['api_code'] ?? 'en';
		if ( $api_key === '' ) {
			return [];
		}

		$values = array_values( $chunk );
		$resp   = wp_remote_post(
			'https://translation.googleapis.com/language/translate/v2?key=' . rawurlencode( $api_key ),
			[
				'headers' => [ 'Content-Type' => 'application/json' ],
				'body'    => wp_json_encode( [
					'q'      => $values,
					'target' => $api_code,
					'format' => 'text',
				] ),
				'timeout' => 25,
			]
		);

		if ( is_wp_error( $resp ) ) {
			return [];
		}

		$body  = json_decode( wp_remote_retrieve_body( $resp ), true );
		$items = $body['data']['translations'] ?? [];
		$out   = [];
		$idx   = 0;
		foreach ( $chunk as $src ) {
			if ( isset( $items[ $idx ]['translatedText'] ) ) {
				$out[ $src ] = html_entity_decode( (string) $items[ $idx ]['translatedText'], ENT_QUOTES | ENT_HTML5, 'UTF-8' );
			}
			$idx++;
		}
		return $out;
	}
	/**
	 * Live test helper for WP Admin -> LLM Translation.
	 *
	 * @return array{ok: bool, provider: string, sample: string, error: string}
	 */
	public static function test_connection( string $target_locale = 'fr' ): array {
		$provider = (string) get_option( self::OPTION_PROVIDER, 'gemini' );
		$sample   = 'Equipping believers to multiply in and through local churches worldwide.';
		$t0       = microtime( true );

		if ( 'google_v2' === $provider ) {
			$res = self::call_google_v2( [ $sample ], $target_locale );
		} elseif ( 'ollama' === $provider ) {
			$res = self::call_ollama_compatible( [ $sample ], $target_locale );
		} else {
			$res = self::call_gemini_llm( [ $sample ], $target_locale );
		}

		$ms = (int) round( ( microtime( true ) - $t0 ) * 1000 );
		if ( ! empty( $res[ $sample ] ) ) {
			SystemLogger::info( 'translation', "Translation Self-Test PASSED ({$provider} -> {$target_locale} in {$ms}ms).", [ 'sample' => $res[ $sample ] ], $ms );
			return [
				'ok'       => true,
				'provider' => $provider,
				'sample'   => (string) $res[ $sample ],
				'error'    => '',
			];
		}

		return [
			'ok'       => false,
			'provider' => $provider,
			'sample'   => '',
			'error'    => 'Provider returned no translation. Check System Logs (category: translation) for the exact API response.',
		];
	}
}
