/**
 * EE Story Coaching — 30 field storytelling guides across 6 pillars + brand-token SVG diagrams.
 * Migrated from assets/js/story-coach.js. All SVG fills/strokes use BRAND_TOKENS.md values only.
 */
import type { ReactNode } from 'react';
import { FONT_STACK } from '../../ui/font';

export type CoachPillarId = 'spotlight' | 'spotting' | 'questions' | 'writing' | 'photography' | 'video' | 'safeguarding';

export type CoachDiagramId =
	| 'one_person'
	| 'salvation_vs_clarity'
	| 'ojt_mentoring'
	| 'church_mobilize'
	| 'multiplication'
	| 'questions'
	| 'writing_arc'
	| 'authentic_voice'
	| 'watermark'
	| 'lighting'
	| 'wall_distance'
	| 'framing'
	| 'eye_level'
	| 'video'
	| 'consent';

export interface CoachGuide {
	pillar: Exclude<CoachPillarId, 'spotlight'>;
	pillarLabel: string;
	diagram: CoachDiagramId;
	title: string;
	body: string;
	doTip: string;
	avoidTip: string;
}

export const COACH_PILLARS: ReadonlyArray<{ id: CoachPillarId; label: string }> = [
	{ id: 'spotlight', label: 'Spotlight' },
	{ id: 'spotting', label: 'Spotting EE Stories' },
	{ id: 'questions', label: 'Asking Questions' },
	{ id: 'writing', label: 'Authentic Writing' },
	{ id: 'photography', label: 'Phone Photos' },
	{ id: 'video', label: 'Phone Video' },
	{ id: 'safeguarding', label: 'Consent' },
];

export const COACH_GUIDES: ReadonlyArray<CoachGuide> = [
	// PILLAR 1: SPOTTING EE STORIES (7)
	{
		pillar: 'spotting',
		pillarLabel: 'Spotting EE Stories',
		diagram: 'one_person',
		title: 'Beyond the attendance count, how can you spot the one life God touched at your equipping event?',
		body: 'Numbers show reach, but God transforms individuals. Inside a workshop of 40 or a Hope for Kids class of 60, keep your eyes open for one person whose heart visibly shifted—a quiet trainee, a hesitant pastor, a child, or a neighbor met on OJT.',
		doTip: 'Center each EE story on one real person, family, or OJT team encounter.',
		avoidTip: 'Reporting only totals ("38 people attended and the workshop ended well").',
	},
	{
		pillar: 'spotting',
		pillarLabel: 'Spotting EE Stories',
		diagram: 'salvation_vs_clarity',
		title: 'What should you look for when a trainee realizes during training that they had never truly trusted Christ—and repents right there?',
		body: 'Many come to an EE workshop having attended church for years while quietly trusting good works or religion. When the clear, concise Gospel brings conviction—and they repent and place their faith in Christ right there—record it under Trainee Salvation / New Faith.',
		doTip: 'Capture what they relied on before, what convicted them, and their repentance & trust in Christ.',
		avoidTip: 'Overlooking trainee salvations or blending them into a general workshop summary.',
	},
	{
		pillar: 'spotting',
		pillarLabel: 'Spotting EE Stories',
		diagram: 'salvation_vs_clarity',
		title: 'How can you recognize the exact moment a believer shifts from works-based uncertainty to Gospel clarity and assurance?',
		body: 'EE’s Core Value of clear, concise Gospel communication often lifts a heavy burden off sincere believers and Sunday school teachers. Listen for the moment when someone realizes eternal life is a free gift received by faith in Jesus Christ alone—and steps out in joy to share their faith with others.',
		doTip: 'Note the exact Gospel truth, diagnostic question, or illustration that unlocked assurance.',
		avoidTip: 'Writing "they learned a lot" without showing what became clear to them.',
	},
	{
		pillar: 'spotting',
		pillarLabel: 'Spotting EE Stories',
		diagram: 'ojt_mentoring',
		title: 'How do you capture the power of On-the-Job Training (OJT)—when an experienced mentor leads a hesitant trainee into the field?',
		body: 'OJT flows from Jesus’ call, "Follow me, and I will make you fishers of men." A vivid OJT story shows both sides: how the experienced trainer mentored the hesitant trainee side-by-side AND how God moved in the heart of the person they met in the field.',
		doTip: 'Share the trainee’s fear before stepping out, the mentor’s guidance, and the field conversation.',
		avoidTip: 'Skipping the mentoring dynamic and writing only "the team went out and shared."',
	},
	{
		pillar: 'spotting',
		pillarLabel: 'Spotting EE Stories',
		diagram: 'church_mobilize',
		title: 'How can you tell when a pastor has caught the Ephesians 4 vision to equip their whole church—and turn it into an inspiring story?',
		body: 'EE exists to come alongside pastors and key leaders as assistants to the local church (Ephesians 4:11–13). When a weary pastor realizes evangelism is not a solo burden—and sees ordinary church members witnessing joyfully—capture their shift in vision and concrete launch plan.',
		doTip: 'Record the church’s struggle before training and the leader’s next step to equip believers.',
		avoidTip: 'Waiting until after graduation to capture a pastor’s defining mobilization moment.',
	},
	{
		pillar: 'spotting',
		pillarLabel: 'Spotting EE Stories',
		diagram: 'multiplication',
		title: 'Can you spot the difference between a Gospel witness story and a 2 Timothy 2:2 Spiritual Multiplication story?',
		body: 'A Gospel Witness story celebrates someone sharing Christ with a friend, neighbor, or family member. A Spiritual Multiplication story goes even further: a workshop-trained believer equips others in their church, who then share Christ AND train new witnesses to do the same.',
		doTip: 'Use the Spiritual Multiplication archetype whenever Gen 1 equips Gen 2 who equips Gen 3+.',
		avoidTip: 'Stopping the story at the workshop without following who your trainees went on to equip.',
	},
	{
		pillar: 'spotting',
		pillarLabel: 'Spotting EE Stories',
		diagram: 'eye_level',
		title: 'Are you catching the quiet, relational fruit unfolding in children, youth, homes, and local churches?',
		body: 'EE is relational—sharing Christ through the networks God gives you. Some of the strongest testimonies happen quietly: a Hope for Kids child explaining grace at the dinner table, a teen mentoring a classmate in XEE, or parents volunteering to launch Semester 2.',
		doTip: 'Look for ripple effects in homes, schools, workplaces, and neighboring churches.',
		avoidTip: 'Thinking a testimony must be dramatic or public to glorify God.',
	},
	// PILLAR 2: ASKING THE RIGHT QUESTIONS (7)
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		diagram: 'ojt_mentoring',
		title: 'Right after an OJT team returns from the field, which questions will help your trainees share how God moved?',
		body: 'Debrief while hearts are still warm and details are vivid. Ask gently: "How were you feeling before stepping out?", "What happened when you met the person?", and "What surprised you most about how God answered prayer today?"',
		doTip: 'Ask right after OJT debrief or prayer—before the specific wording fades.',
		avoidTip: 'Waiting days later when the trainee can only remember general impressions.',
	},
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		diagram: 'writing_arc',
		title: 'How can you gently invite someone to share what they believed or feared before hearing the Gospel clearly?',
		body: 'Every testimony shines brightest against an honest "Before." Ask with warmth and zero judgment: "Before this training, how would you have answered the question of how a person enters heaven?" or "What held you back most from sharing your faith?"',
		doTip: 'Frame "Before" questions with empathy so people feel safe being honest.',
		avoidTip: 'Putting someone on the spot or making them feel ashamed of past confusion.',
	},
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		diagram: 'questions',
		title: 'What single question can you ask to uncover the exact Gospel truth or illustration that opened someone’s eyes?',
		body: 'Help the witness point to the hinge moment. Ask: "Was there one illustration, Scripture verse, or moment during the class or OJT where everything clicked for you? What shifted in your mind right then?"',
		doTip: 'Listen carefully for the exact Gospel point that moved them from head to heart.',
		avoidTip: 'Jumping straight from arrival to graduation without uncovering the turning point.',
	},
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		diagram: 'authentic_voice',
		title: 'How can you ask open, unscripted questions that draw out a person’s own heartfelt words instead of church clichés?',
		body: 'Yes/no questions ("Did you enjoy the workshop?") produce flat answers. Open "How?" and "What?" questions invite real emotion and unforgettable quotes—jotting down their exact sentence verbatim preserves the power of their own voice.',
		doTip: 'Ask "How would you describe what happened to a close friend?" and note their exact words.',
		avoidTip: 'Coaching people on what to say or rewriting their honest words into stiff church jargon.',
	},
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		diagram: 'multiplication',
		title: 'During local church follow-up, what should you ask to discover whether Spiritual Multiplication is truly taking root?',
		body: 'When checking in with a local church coordinator or trained equipper, ask: "Who have you personally equipped since the workshop?", "Who have your trainees shared Christ with?", and "Are any of them already training someone else to witness?"',
		doTip: 'Ask specifically about each generation (Gen 1 → Gen 2 → Gen 3+) during church visits.',
		avoidTip: 'Asking only for attendance counts without asking how equipping is multiplying.',
	},
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		diagram: 'eye_level',
		title: 'How can you adapt your questions when listening to a child, a teen, a new believer, or a senior pastor?',
		body: 'Every age group speaks differently. With children, kneel and ask simply: "What was your favorite thing you learned about Jesus, and who did you tell?" With youth, ask about courage with friends; with pastors, ask how equipping has changed their congregation.',
		doTip: 'Match your language, tone, and posture to the person sitting in front of you.',
		avoidTip: 'Using complex theological terms when interviewing children or brand-new believers.',
	},
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		diagram: 'questions',
		title: 'Why can pausing in five seconds of warm silence after your question unlock the deepest part of a testimony?',
		body: 'When someone has just encountered Christ or overcome lifelong fear of witnessing, their heart needs a few unhurried seconds to form words. After asking a thoughtful question, smile warmly, stay silent for 5 seconds, and let them speak from the heart.',
		doTip: 'Give unhurried space—often their second sentence holds the richest testimony.',
		avoidTip: 'Interrupting quickly or filling the silence with your own summary.',
	},
	// PILLAR 3: WRITING AUTHENTIC STORIES (4)
	{
		pillar: 'writing',
		pillarLabel: 'Writing Authentic Stories',
		diagram: 'authentic_voice',
		title: 'Why does writing in your own heartfelt voice honor God and the witness far more than letting AI write for you?',
		body: 'You were the one who prayed, walked into the community, and saw the tears or joy firsthand. Every equipper tells stories differently—writing honestly in your own language and heart preserves real spiritual life that AI can never replicate.',
		doTip: 'Write naturally from your own encounter, or tap Voice Dictation to speak it aloud.',
		avoidTip: 'Using AI to draft or rewrite testimonies into generic, impersonal paragraphs.',
	},
	{
		pillar: 'writing',
		pillarLabel: 'Writing Authentic Stories',
		diagram: 'writing_arc',
		title: 'How can you use a simple Before → Turning Point → After flow to bring any EE encounter vividly to life?',
		body: 'A strong EE story follows God’s redemptive arc: introduce the person and their heart before training, describe the specific Gospel or OJT turning point, and show the fruit visible afterward—including one real quote if they shared one.',
		doTip: 'Let readers clearly see the contrast between "Before" and "After" Christ moved.',
		avoidTip: 'Starting with schedule logistics ("On Tuesday morning we registered at 8:30 AM...").',
	},
	{
		pillar: 'writing',
		pillarLabel: 'Writing Authentic Stories',
		diagram: 'one_person',
		title: 'How do concrete details you saw and heard turn a dry summary into a story the global EE family can feel?',
		body: 'Details turn reports into living stories. Instead of writing "OJT was powerful," paint what you witnessed: a nervous mother opening her Flipchart beside a market stall, a shopkeeper pausing mid-stitch, or children praying boldly for their neighbors.',
		doTip: 'Include 2–3 concrete sights, emotions, or real spoken reactions you observed.',
		avoidTip: 'Leaning on vague labels like "amazing," "blessed," or "very impactful" alone.',
	},
	{
		pillar: 'writing',
		pillarLabel: 'Writing Authentic Stories',
		diagram: 'multiplication',
		title: 'How can you write a Spiritual Multiplication testimony that stirs other pastors and churches to multiply?',
		body: 'Show the living chain step by step: name the workshop-equipped believer (Gen 1), the Christians they trained back in their church (Gen 2), and how those believers shared Christ and equipped others (Gen 3+). Seeing multiplication inspires pastors everywhere.',
		doTip: 'Trace both Gospel witness AND equipping others clearly across each generation.',
		avoidTip: 'Leaving out the ongoing discipleship and training steps happening next.',
	},
	// PILLAR 4: SMARTPHONE PHOTOGRAPHY (6)
	{
		pillar: 'photography',
		pillarLabel: 'Smartphone Photography',
		diagram: 'watermark',
		title: 'Have you turned off phone camera watermarks and date stamps so nothing distracts from your ministry photos?',
		body: 'Many Android smartphones (Tecno, Infinix, Redmi, Oppo, Samsung) automatically stamp "Shot on..." or orange timestamps onto photos. Before your workshop or class starts, open Camera → Settings → Watermark and switch it OFF.',
		doTip: 'Turn off Device Watermark and Date Stamp once so every ministry photo stays clean.',
		avoidTip: 'Submitting heartfelt field photos covered with phone brand logos in the corner.',
	},
	{
		pillar: 'photography',
		pillarLabel: 'Smartphone Photography',
		diagram: 'lighting',
		title: 'How can you use simple window light or open shade to bring warmth and clarity to every face you photograph?',
		body: 'Light tells the story. Position trainees, pastors, or children facing toward an open window, doorway, or shaded porch so soft light illuminates their eyes. Outdoors, step into open shade beside a building rather than harsh midday overhead sun.',
		doTip: 'Stand with the window or soft light behind YOU (the photographer), facing your subjects.',
		avoidTip: 'Placing people in front of bright windows or doorways, which turns faces into dark silhouettes.',
	},
	{
		pillar: 'photography',
		pillarLabel: 'Smartphone Photography',
		diagram: 'wall_distance',
		title: 'Why will stepping your subjects 1–2 meters away from the wall—and walking closer instead of zooming—instantly upgrade your phone photos?',
		body: 'Standing people flat against a concrete wall creates harsh shadows and stiff ID-style images. Bring them 1–2 meters forward from the wall for natural depth and soft backgrounds—and walk two steps closer rather than pinching digital zoom.',
		doTip: 'Keep 1–2 meters of breathing room behind subjects and move your feet instead of zooming.',
		avoidTip: 'Pressing people against walls or using pixelated digital zoom from across the room.',
	},
	{
		pillar: 'photography',
		pillarLabel: 'Smartphone Photography',
		diagram: 'framing',
		title: 'Which three quick smartphone habits can help you turn blurry snapshots into clean, dignified ministry photos?',
		body: 'First, wipe pocket dust off your phone lens with a soft cloth. Second, hold your phone with both hands and tap the person’s face to lock focus. Third, switch on the 3×3 Camera Grid and check behind heads for distracting poles or clutter.',
		doTip: 'Wipe the lens, brace with both hands, and place faces along the upper grid line.',
		avoidTip: 'Snapping one-handed with a smudged lens or leaving half the photo empty ceiling.',
	},
	{
		pillar: 'photography',
		pillarLabel: 'Smartphone Photography',
		diagram: 'eye_level',
		title: 'How does kneeling to eye level help you capture the true warmth and dignity of children in Hope for Kids and Discover Club?',
		body: 'When photographing children or seated small groups, lower your camera to meet their eyes. Shooting downward from adult height makes children appear distant; kneeling to their level immediately fills the frame with warmth, joy, and dignity.',
		doTip: 'Bend your knees or sit on a low bench so your phone lens matches their eye height.',
		avoidTip: 'Standing upright and pointing your phone straight down at children.',
	},
	{
		pillar: 'photography',
		pillarLabel: 'Smartphone Photography',
		diagram: 'one_person',
		title: 'How can you capture living ministry in motion—OJT prayer huddles, Flipcharts, and Activity Books—instead of stiff wall lineups?',
		body: 'While a closing group photo has its place, the images that stir the global Church show equipping in action: mentors praying before OJT, partners practicing the Gospel outline, teachers leaning beside children’s Activity Books, and authentic smiles.',
		doTip: 'Capture 3 candid ministry-in-motion photos during sessions for every 1 posed group shot.',
		avoidTip: 'Waiting until the last two minutes to take only one stiff lineup against a wall.',
	},
	// PILLAR 5: SMARTPHONE VIDEO (3)
	{
		pillar: 'video',
		pillarLabel: 'Smartphone Video',
		diagram: 'video',
		title: 'How can you record crystal-clear spoken testimonies on your phone—even in busy church compounds or outdoors?',
		body: 'Clear sound matters more than fancy video. Stand 1–1.5 meters from the speaker so your phone microphone hears them warmly, step away from generators, fans, or road noise, and record a quick 3-second audio check before the full testimony.',
		doTip: 'Move close (1–1.5 m), choose a quiet corner, and test playback for 3 seconds first.',
		avoidTip: 'Filming across an echoing hall or directly into outdoor wind.',
	},
	{
		pillar: 'video',
		pillarLabel: 'Smartphone Video',
		diagram: 'framing',
		title: 'How can you film steady, distraction-free testimonies on your phone without carrying a tripod?',
		body: 'Tuck both elbows firmly against your ribs (or lean gently against a doorway or table) so your footage stays calm and smooth. Pick landscape (horizontal) for reports/YouTube or portrait for phone reels before tapping Record—and never rotate mid-clip.',
		doTip: 'Brace your elbows, choose one orientation beforehand, and hold 2 seconds after they finish.',
		avoidTip: 'Walking while filming or rotating the phone sideways mid-sentence.',
	},
	{
		pillar: 'video',
		pillarLabel: 'Smartphone Video',
		diagram: 'video',
		title: 'Why will a heartfelt 30–60 second testimony help you inspire more people—and upload more reliably—than a long speech?',
		body: 'Focused 30–60 second testimonies capture one vivid before-and-after highlight that holds viewers’ hearts—and keeps files well under the 40 MB limit so uploads succeed cleanly even on 2G/3G field connections.',
		doTip: 'Invite the speaker to share one clear moment of what God did in 30–60 seconds.',
		avoidTip: 'Recording 5-minute speeches that stall or fail on mobile field data.',
	},
	// PILLAR 6: SAFEGUARDING & CONSENT (3)
	{
		pillar: 'safeguarding',
		pillarLabel: 'Safeguarding & Consent',
		diagram: 'consent',
		title: 'How can you respectfully ask for and record clear sharing permission—Yes, No, or Conditional Context—before uploading?',
		body: 'Honoring people reflects the love of Christ. Always ask whether there is permission to share photos, video, and/or names (including parent/guardian consent when children are featured), and record Yes, No, or Conditional Context in EE Story Studio.',
		doTip: 'Use the 3-option Consent selector so Communications knows exact sharing boundaries.',
		avoidTip: 'Uploading identifiable photos or names without confirming permission first.',
	},
	{
		pillar: 'safeguarding',
		pillarLabel: 'Safeguarding & Consent',
		diagram: 'eye_level',
		title: 'When a parent, child, or prospect chooses "No" to public sharing, how can you still capture a dignified photo?',
		body: 'Respecting "No" never stops you from celebrating God’s work. Mark permission as No (Internal Only) or Conditional Context, and capture meaningful non-identifiable frames—hands open over an Activity Book, over-the-shoulder teaching, or praying hands.',
		doTip: 'Honor privacy cheerfully and use creative over-the-shoulder or hands-in-action shots.',
		avoidTip: 'Pressuring anyone into a face-on portrait or publishing images marked private.',
	},
	{
		pillar: 'safeguarding',
		pillarLabel: 'Safeguarding & Consent',
		diagram: 'consent',
		title: 'Which background details and permission context notes should you check to protect believers in sensitive contexts?',
		body: 'Whenever partial permission or regional sensitivity applies, scan the background for school banners, street signs, or license plates, and write a clear 1-line note in the Permission Context box (e.g., "Group photo approved; do not publish child names").',
		doTip: 'Write clear, specific conditions in Permission Context whenever partial sharing applies.',
		avoidTip: 'Leaving sharing limits unwritten where national or global comms teams cannot see them.',
	},
];

const FONT = FONT_STACK;

function diagramBody(type: CoachDiagramId): ReactNode {
	switch (type) {
		case 'one_person':
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#ebf0f9" />
					<circle cx="56" cy="52" r="10" fill="#c7c8ca" />
					<path d="M40 84c0-10 7-16 16-16s16 6 16 16" fill="#c7c8ca" />
					<circle cx="92" cy="50" r="10" fill="#c7c8ca" />
					<path d="M76 84c0-10 7-16 16-16s16 6 16 16" fill="#c7c8ca" />
					<circle cx="168" cy="50" r="10" fill="#c7c8ca" />
					<path d="M152 84c0-10 7-16 16-16s16 6 16 16" fill="#c7c8ca" />
					<circle cx="204" cy="52" r="10" fill="#c7c8ca" />
					<path d="M188 84c0-10 7-16 16-16s16 6 16 16" fill="#c7c8ca" />
					<circle cx="130" cy="46" r="14" fill="#003595" />
					<path d="M107 88c0-13 10-21 23-21s23 8 23 21" fill="#003595" />
					<circle cx="130" cy="56" r="32" fill="none" stroke="#d3b337" strokeWidth="2.5" strokeDasharray="5 4" />
				</>
			);
		case 'salvation_vs_clarity':
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#ebf0f9" />
					<rect x="22" y="24" width="96" height="64" rx="10" fill="#ffffff" stroke="#d6e2f5" />
					<text x="70" y="45" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#003595" fontFamily={FONT}>NEW FAITH</text>
					<text x="70" y="61" textAnchor="middle" fontSize="8.5" fill="#7b858b" fontFamily={FONT}>Assumed Christian</text>
					<text x="70" y="74" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#34635c" fontFamily={FONT}>Repents &amp; Trusts</text>
					<rect x="142" y="24" width="96" height="64" rx="10" fill="#ffffff" stroke="#d6e2f5" />
					<text x="190" y="45" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#4f87a9" fontFamily={FONT}>CLARITY</text>
					<text x="190" y="61" textAnchor="middle" fontSize="8.5" fill="#7b858b" fontFamily={FONT}>Already Believer</text>
					<text x="190" y="74" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#34635c" fontFamily={FONT}>Bold to Witness</text>
				</>
			);
		case 'ojt_mentoring':
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#ebf0f9" />
					<circle cx="62" cy="46" r="12" fill="#003595" />
					<path d="M44 82c0-10 8-17 18-17s18 7 18 17" fill="#003595" />
					<text x="62" y="96" textAnchor="middle" fontSize="8" fontWeight="700" fill="#003595" fontFamily={FONT}>MENTOR</text>
					<path d="M84 54h24" stroke="#d3b337" strokeWidth="2.5" strokeLinecap="round" />
					<polygon points="108,49 116,54 108,59" fill="#d3b337" />
					<circle cx="136" cy="48" r="11" fill="#4f87a9" />
					<path d="M120 82c0-9 7-15 16-15s16 6 16 15" fill="#4f87a9" />
					<text x="136" y="96" textAnchor="middle" fontSize="8" fontWeight="700" fill="#4f87a9" fontFamily={FONT}>TRAINEE</text>
					<path d="M156 54h24" stroke="#34635c" strokeWidth="2.5" strokeLinecap="round" />
					<polygon points="180,49 188,54 180,59" fill="#34635c" />
					<circle cx="206" cy="48" r="11" fill="#34635c" />
					<path d="M190 82c0-9 7-15 16-15s16 6 16 15" fill="#34635c" />
					<text x="206" y="96" textAnchor="middle" fontSize="8" fontWeight="700" fill="#34635c" fontFamily={FONT}>PROSPECT</text>
				</>
			);
		case 'church_mobilize':
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#eef5f4" />
					<path d="M130 20v16M122 27h16" stroke="#003595" strokeWidth="3" strokeLinecap="round" />
					<path d="M98 52l32-18 32 18v34H98z" fill="#ffffff" stroke="#34635c" strokeWidth="2" />
					<rect x="121" y="64" width="18" height="22" rx="3" fill="#003595" />
					<circle cx="52" cy="64" r="9" fill="#4f87a9" />
					<circle cx="208" cy="64" r="9" fill="#4f87a9" />
					<path d="M64 64h28M168 64h28" stroke="#d3b337" strokeWidth="2.2" strokeDasharray="4 3" />
					<text x="130" y="98" textAnchor="middle" fontSize="8" fontWeight="700" fill="#34635c" fontFamily={FONT}>Ephesians 4:11–13 — Equipping the Believers</text>
				</>
			);
		case 'multiplication':
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#eef5f4" />
					<circle cx="38" cy="54" r="16" fill="#003595" />
					<text x="38" y="58" textAnchor="middle" fontSize="10" fontWeight="700" fill="#ffffff" fontFamily={FONT}>G1</text>
					<path d="M56 54h22" stroke="#4f87a9" strokeWidth="2.5" strokeLinecap="round" />
					<polygon points="78,49 86,54 78,59" fill="#4f87a9" />
					<circle cx="104" cy="54" r="16" fill="#4f87a9" />
					<text x="104" y="58" textAnchor="middle" fontSize="10" fontWeight="700" fill="#ffffff" fontFamily={FONT}>G2</text>
					<path d="M122 54h22" stroke="#34635c" strokeWidth="2.5" strokeLinecap="round" />
					<polygon points="144,49 152,54 144,59" fill="#34635c" />
					<circle cx="170" cy="54" r="16" fill="#34635c" />
					<text x="170" y="58" textAnchor="middle" fontSize="10" fontWeight="700" fill="#ffffff" fontFamily={FONT}>G3</text>
					<path d="M188 54h18" stroke="#81a7a1" strokeWidth="2.5" strokeLinecap="round" />
					<polygon points="206,49 214,54 206,59" fill="#81a7a1" />
					<circle cx="228" cy="54" r="14" fill="#d3b337" />
					<text x="228" y="58" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#231f20" fontFamily={FONT}>G4</text>
					<text x="130" y="94" textAnchor="middle" fontSize="8.5" fontWeight="600" fill="#34635c" fontFamily={FONT}>2 Timothy 2:2 — Equipping Equippers</text>
				</>
			);
		case 'questions':
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#f8f6ee" />
					<rect x="22" y="20" width="136" height="32" rx="10" fill="#003595" />
					<text x="90" y="40" textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#ffffff" fontFamily={FONT}>“How did God meet you?”</text>
					<rect x="96" y="60" width="142" height="32" rx="10" fill="#ffffff" stroke="#d2cba4" />
					<text x="167" y="80" textAnchor="middle" fontSize="9" fontWeight="600" fill="#231f20" fontFamily={FONT}>Pause, listen &amp; note real words</text>
				</>
			);
		case 'writing_arc':
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#ebf0f9" />
					<path d="M30 80 Q 130 16, 230 72" fill="none" stroke="#003595" strokeWidth="3" strokeLinecap="round" />
					<circle cx="34" cy="78" r="7" fill="#7b858b" />
					<text x="34" y="96" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#7b858b" fontFamily={FONT}>BEFORE</text>
					<circle cx="130" cy="46" r="8" fill="#d3b337" />
					<text x="130" y="31" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#003595" fontFamily={FONT}>TURNING POINT</text>
					<circle cx="226" cy="70" r="7" fill="#34635c" />
					<text x="226" y="96" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#34635c" fontFamily={FONT}>AFTER</text>
				</>
			);
		case 'authentic_voice':
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#f8f6ee" />
					<rect x="24" y="22" width="212" height="68" rx="12" fill="#ffffff" stroke="#d2cba4" />
					<circle cx="52" cy="56" r="14" fill="#ebf0f9" />
					<path d="M47 52h10M47 56h7M47 60h9" stroke="#003595" strokeWidth="2" strokeLinecap="round" />
					<text x="148" y="52" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#003595" fontFamily={FONT}>Your Heart. Your Words.</text>
					<text x="148" y="69" textAnchor="middle" fontSize="8.5" fill="#5f686d" fontFamily={FONT}>In the believer’s own words</text>
				</>
			);
		case 'watermark':
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#ebf0f9" />
					<rect x="66" y="18" width="128" height="76" rx="10" fill="#ffffff" stroke="#003595" strokeWidth="2" />
					<circle cx="114" cy="48" r="12" fill="#4f87a9" opacity="0.35" />
					<path d="M78 82l24-22 18 14 20-20 34 28z" fill="#81a7a1" opacity="0.45" />
					<rect x="74" y="75" width="74" height="12" rx="3" fill="#fdf0f0" stroke="#c22026" />
					<text x="111" y="84" textAnchor="middle" fontSize="7" fontWeight="700" fill="#c22026" fontFamily={FONT}>SHOT ON PHONE</text>
					<line x1="72" y1="88" x2="150" y2="74" stroke="#c22026" strokeWidth="2" />
				</>
			);
		case 'lighting':
			// Window light behind the photographer, falling on the subject's face (6.11.1: it used to show a backlit subject).
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#fbf6e2" />
					<rect x="22" y="20" width="18" height="66" rx="4" fill="#d3b337" />
					<text x="31" y="98" textAnchor="middle" fontSize="8" fontWeight="600" fill="#231f20" fontFamily={FONT}>WINDOW</text>
					<path d="M44 32L172 42M44 53H172M44 74L172 64" stroke="#d3b337" strokeWidth="2" strokeLinecap="round" strokeDasharray="5 5" opacity="0.7" />
					<rect x="80" y="42" width="30" height="21" rx="5" fill="#231f20" />
					<circle cx="102" cy="52.5" r="5" fill="#4f87a9" />
					<text x="95" y="98" textAnchor="middle" fontSize="8" fontWeight="600" fill="#231f20" fontFamily={FONT}>YOU</text>
					<circle cx="196" cy="42" r="12" fill="#003595" />
					<path d="M185 38a12 12 0 0 0 0 8" stroke="#d3b337" strokeWidth="3" strokeLinecap="round" fill="none" />
					<path d="M176 84c0-11 9-18 20-18s20 7 20 18" fill="#003595" />
					<text x="196" y="98" textAnchor="middle" fontSize="8" fontWeight="600" fill="#231f20" fontFamily={FONT}>FACE LIT</text>
				</>
			);
		case 'wall_distance':
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#eef5f4" />
					<rect x="22" y="26" width="12" height="68" rx="3" fill="#7b858b" />
					<text x="28" y="21" textAnchor="middle" fontSize="8" fontWeight="600" fill="#5f686d" fontFamily={FONT}>WALL</text>
					<line x1="40" y1="56" x2="112" y2="56" stroke="#34635c" strokeWidth="2" strokeDasharray="4 3" />
					<rect x="52" y="37" width="48" height="16" rx="6" fill="#ffffff" stroke="#34635c" />
					<text x="76" y="48" textAnchor="middle" fontSize="8" fontWeight="700" fill="#34635c" fontFamily={FONT}>1–2 m</text>
					<circle cx="132" cy="46" r="11" fill="#003595" />
					<path d="M114 82c0-10 8-17 18-17s18 7 18 17" fill="#003595" />
					<rect x="194" y="42" width="34" height="22" rx="5" fill="#231f20" />
					<circle cx="206" cy="53" r="5" fill="#81a7a1" />
					<text x="211" y="78" textAnchor="middle" fontSize="8" fontWeight="700" fill="#231f20" fontFamily={FONT}>CAMERA</text>
				</>
			);
		case 'framing':
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#ebf0f9" />
					<rect x="42" y="18" width="176" height="76" rx="8" fill="#ffffff" stroke="#003595" strokeWidth="1.8" />
					<line x1="100" y1="18" x2="100" y2="94" stroke="#d6e2f5" strokeWidth="1.5" />
					<line x1="160" y1="18" x2="160" y2="94" stroke="#d6e2f5" strokeWidth="1.5" />
					<line x1="42" y1="43" x2="218" y2="43" stroke="#d6e2f5" strokeWidth="1.5" />
					<line x1="42" y1="69" x2="218" y2="69" stroke="#d6e2f5" strokeWidth="1.5" />
					<circle cx="100" cy="43" r="9" fill="#003595" />
					<circle cx="100" cy="43" r="14" fill="none" stroke="#d3b337" strokeWidth="2" />
					<path d="M84 86c0-10 7-16 16-16s16 6 16 16" fill="#4f87a9" />
				</>
			);
		case 'eye_level':
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#eef5f4" />
					<circle cx="76" cy="60" r="10" fill="#34635c" />
					<path d="M62 88c0-8 6-14 14-14s14 6 14 14" fill="#34635c" />
					<line x1="94" y1="60" x2="166" y2="60" stroke="#003595" strokeWidth="2" strokeDasharray="4 3" />
					<rect x="172" y="50" width="32" height="20" rx="5" fill="#003595" />
					<circle cx="183" cy="60" r="4.5" fill="#ffffff" />
					<text x="130" y="34" textAnchor="middle" fontSize="9" fontWeight="700" fill="#003595" fontFamily={FONT}>Kneel to Eye Level</text>
				</>
			);
		case 'video':
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#ebf0f9" />
					<rect x="52" y="22" width="156" height="68" rx="12" fill="#003595" />
					<polygon points="118,41 118,71 146,56" fill="#ffffff" />
					<rect x="164" y="28" width="36" height="16" rx="8" fill="#d3b337" />
					<text x="182" y="39" textAnchor="middle" fontSize="8" fontWeight="700" fill="#231f20" fontFamily={FONT}>45s</text>
				</>
			);
		case 'consent':
		default:
			return (
				<>
					<rect x="8" y="8" width="244" height="96" rx="14" fill="#eef5f4" />
					<path d="M130 20l34 12v24c0 20-14 34-34 40-20-6-34-20-34-40V32l34-12z" fill="#34635c" />
					<path d="M117 56l9 9 18-18" fill="none" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
					<text x="50" y="48" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#34635c" fontFamily={FONT}>YES</text>
					<text x="50" y="64" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#c22026" fontFamily={FONT}>NO</text>
					<text x="210" y="56" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#003595" fontFamily={FONT}>CONTEXT</text>
				</>
			);
	}
}

export function StoryCoachDiagram({ type }: { type: CoachDiagramId }) {
	return (
		<svg viewBox="0 0 260 112" width="100%" height="104" role="img" aria-hidden="true" style={{ display: 'block' }}>
			{diagramBody(type)}
		</svg>
	);
}
