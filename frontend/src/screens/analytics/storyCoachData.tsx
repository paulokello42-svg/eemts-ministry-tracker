/**
 * EE Story Coaching — 30 field storytelling guides across 6 pillars. Each guide names its
 * illustration (storyCoachArt.tsx, 6.11.1). Written in clear, international Worldwide English.
 */
import type { CoachArtId } from './storyCoachArt';

export { StoryCoachArt, type CoachArtId } from './storyCoachArt';

export type CoachPillarId = 'spotlight' | 'spotting' | 'questions' | 'writing' | 'photography' | 'video' | 'safeguarding';

export interface CoachGuide {
	pillar: Exclude<CoachPillarId, 'spotlight'>;
	pillarLabel: string;
	/** Illustration (storyCoachArt.tsx); only the two multiplication guides share one. */
	art: CoachArtId;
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
		art: 'spot_one',
		title: 'Beyond attendance numbers, how can you notice the one person God changed at your training event?',
		body: 'Numbers show how many people attended, but God changes individual lives. In a workshop of 40 people or a Hope for Kids class of 60, watch for one person whose heart clearly changed—a quiet trainee, a hesitant pastor, a child, or a neighbor met during On-the-Job Training (OJT).',
		doTip: 'Focus each EE story on one real person, one family, or one OJT encounter.',
		avoidTip: 'Reporting only totals ("38 people attended and the workshop went well").',
	},
	{
		pillar: 'spotting',
		pillarLabel: 'Spotting EE Stories',
		art: 'trainee_salvation',
		title: 'What should you look for when a trainee realizes during training that they had never truly trusted Christ—and turns to Him right there?',
		body: 'Many people come to an EE workshop after attending church for years while still trusting their own good deeds. When the clear Gospel brings conviction—and they repent and place their faith in Christ—record it under Trainee Salvation / New Faith.',
		doTip: 'Note what they trusted before, what convicted them, and how they repented and trusted Christ.',
		avoidTip: 'Missing trainee salvations or mixing them into a general workshop summary.',
	},
	{
		pillar: 'spotting',
		pillarLabel: 'Spotting EE Stories',
		art: 'assurance',
		title: 'How can you recognize the moment a believer moves from doubt about salvation to clear confidence in the Gospel?',
		body: 'EE’s Core Value of clear, concise Gospel communication often lifts a heavy weight from sincere believers and Sunday school teachers. Listen for the moment someone realizes eternal life is a free gift received by faith in Jesus Christ alone—and begins sharing their faith with joy.',
		doTip: 'Write down the exact Gospel truth, diagnostic question, or illustration that gave them confidence.',
		avoidTip: 'Writing "they learned a lot" without showing what became clear to them.',
	},
	{
		pillar: 'spotting',
		pillarLabel: 'Spotting EE Stories',
		art: 'ojt_walk',
		title: 'How can you show the value of On-the-Job Training (OJT)—when an experienced trainer leads a nervous trainee into the community?',
		body: 'OJT follows Jesus’ call, "Follow me, and I will make you fishers of men." A strong OJT story shows both sides: how the experienced trainer guided the hesitant trainee step by step, and how God worked in the heart of the person they met.',
		doTip: 'Describe the trainee’s fear before going out, the trainer’s guidance, and the Gospel conversation.',
		avoidTip: 'Leaving out the mentoring relationship and writing only "the team went out and shared."',
	},
	{
		pillar: 'spotting',
		pillarLabel: 'Spotting EE Stories',
		art: 'church_sends',
		title: 'How can you tell when a pastor catches the Ephesians 4 vision to equip their whole church—and share that as an inspiring story?',
		body: 'EE serves alongside pastors and church leaders as helpers to the local church (Ephesians 4:11–13). When a tired pastor realizes evangelism is not their job alone—and sees ordinary church members witnessing with joy—capture their change in vision and their plan to begin.',
		doTip: 'Record the church’s challenge before training and the leader’s next step to equip believers.',
		avoidTip: 'Waiting until graduation to record a pastor’s key moment of vision.',
	},
	{
		pillar: 'spotting',
		pillarLabel: 'Spotting EE Stories',
		art: 'multiply_tree',
		title: 'What is the difference between a Gospel witness story and a 2 Timothy 2:2 Spiritual Multiplication story?',
		body: 'A Gospel Witness story celebrates someone sharing Christ with a friend, neighbor, or family member. A Spiritual Multiplication story goes further: a workshop-trained believer equips others in their church, who then share Christ and train new witnesses to do the same.',
		doTip: 'Choose the Spiritual Multiplication story type whenever Generation 1 equips Generation 2, who then equips Generation 3 and beyond.',
		avoidTip: 'Ending the story at the workshop without following who the trainees went on to equip.',
	},
	{
		pillar: 'spotting',
		pillarLabel: 'Spotting EE Stories',
		art: 'home_fruit',
		title: 'Are you noticing the quiet fruit growing in children, youth, homes, and local churches?',
		body: 'EE is relational—sharing Christ through the relationships God gives you. Some of the strongest testimonies happen quietly: a Hope for Kids child explaining grace at the family meal, a teenager encouraging a classmate in XEE, or parents volunteering to help start Semester 2.',
		doTip: 'Watch for lasting impact in homes, schools, workplaces, and nearby churches.',
		avoidTip: 'Thinking a testimony must be dramatic or public to honor God.',
	},
	// PILLAR 2: ASKING THE RIGHT QUESTIONS (7)
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		art: 'debrief_huddle',
		title: 'Right after an OJT team returns from the community, which questions help trainees share how God worked?',
		body: 'Talk together while hearts are still warm and memories are fresh. Ask gently: "How did you feel before going out?", "What happened when you met the person?", and "What surprised you most about how God answered prayer today?"',
		doTip: 'Ask right after OJT sharing or prayer—before the specific details fade.',
		avoidTip: 'Waiting several days, when the trainee can only remember general impressions.',
	},
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		art: 'gentle_listen',
		title: 'How can you gently invite someone to share what they believed or feared before hearing the Gospel clearly?',
		body: 'Every testimony shines more clearly when we hear an honest "Before." Ask with warmth and without judgment: "Before this training, how would you have answered the question of how a person enters heaven?" or "What made it hardest for you to share your faith?"',
		doTip: 'Ask "Before" questions with kindness so people feel safe being honest.',
		avoidTip: 'Pressuring someone or making them feel embarrassed about past misunderstanding.',
	},
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		art: 'key_question',
		title: 'What simple question helps uncover the exact Gospel truth or illustration that opened someone’s eyes?',
		body: 'Help the witness name the turning point. Ask: "Was there one illustration, Bible verse, or moment during the class or OJT when the truth became clear to you? What changed in your thinking at that moment?"',
		doTip: 'Listen carefully for the exact Gospel point that helped them understand and believe.',
		avoidTip: 'Skipping from arrival straight to graduation without finding the turning point.',
	},
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		art: 'own_words',
		title: 'How can you ask open questions that bring out a person’s own honest words instead of repeated church phrases?',
		body: 'Yes-or-no questions ("Did you enjoy the workshop?") lead to short, plain answers. Open "How?" and "What?" questions invite real feeling and memorable quotes—writing down their exact words preserves the strength of their own voice.',
		doTip: 'Ask "How would you tell a close friend what happened?" and write down their exact words.',
		avoidTip: 'Telling people what to say or changing their honest words into formal religious phrases.',
	},
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		art: 'gen_chain',
		title: 'During local church follow-up, what should you ask to learn whether Spiritual Multiplication is truly growing?',
		body: 'When visiting or calling a local church coordinator or trained equipper, ask: "Who have you personally equipped since the workshop?", "Who have your trainees shared Christ with?", and "Are any of them already training someone else to witness?"',
		doTip: 'Ask clearly about each generation (Generation 1 → Generation 2 → Generation 3 and beyond) during church visits.',
		avoidTip: 'Asking only for attendance numbers without asking how equipping is multiplying.',
	},
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		art: 'child_level',
		title: 'How can you adjust your questions when listening to a child, a teenager, a new believer, or a senior pastor?',
		body: 'Each age group speaks differently. With children, kneel down and ask simply: "What was your favorite thing you learned about Jesus, and who did you tell?" With youth, ask about courage with friends; with pastors, ask how equipping has changed their church.',
		doTip: 'Match your words, tone, and posture to the person in front of you.',
		avoidTip: 'Using difficult theological words when speaking with children or new believers.',
	},
	{
		pillar: 'questions',
		pillarLabel: 'Asking the Right Questions',
		art: 'warm_silence',
		title: 'Why can waiting in five seconds of quiet after your question bring out the deepest part of a testimony?',
		body: 'When someone has just trusted Christ or overcome a long fear of witnessing, they need a few calm seconds to find the right words. After asking a thoughtful question, smile warmly, stay quiet for 5 seconds, and let them speak in their own time.',
		doTip: 'Give unhurried time—often their second sentence holds the strongest part of the story.',
		avoidTip: 'Interrupting quickly or filling the quiet with your own summary.',
	},
	// PILLAR 3: WRITING AUTHENTIC STORIES (4)
	{
		pillar: 'writing',
		pillarLabel: 'Writing Authentic Stories',
		art: 'own_voice',
		title: 'Why does writing in your own honest voice honor God and the witness far more than letting AI write for you?',
		body: 'You were the one who prayed, walked into the community, and saw the tears or joy in person. Every equipper tells stories differently—writing honestly in your own language preserves real spiritual life that automated tools cannot match.',
		doTip: 'Write naturally from your own experience, or select Voice Dictation to speak it aloud.',
		avoidTip: 'Using AI to write or rewrite testimonies into general, impersonal paragraphs.',
	},
	{
		pillar: 'writing',
		pillarLabel: 'Writing Authentic Stories',
		art: 'story_arc',
		title: 'How can you use a simple Before → Turning Point → After order to make any EE story clear and memorable?',
		body: 'A strong EE story follows a clear flow: introduce the person and their life before training, describe the specific Gospel or OJT turning point, and show the visible change afterward—including one real quote if they shared one.',
		doTip: 'Help readers clearly see the change between "Before" and "After" Christ worked.',
		avoidTip: 'Beginning with schedule details ("On Tuesday morning we registered at 8:30 AM...").',
	},
	{
		pillar: 'writing',
		pillarLabel: 'Writing Authentic Stories',
		art: 'details',
		title: 'How do specific details you saw and heard turn a plain report into a story the global EE family can feel?',
		body: 'Specific details bring a story to life. Instead of writing "OJT was powerful," describe what you saw: a nervous mother opening her Flipchart beside a market stall, a shopkeeper stopping their work to listen, or children praying boldly for their neighbors.',
		doTip: 'Include 2 or 3 real sights, feelings, or spoken reactions you witnessed.',
		avoidTip: 'Using only general words like "amazing," "blessed," or "very impactful" without examples.',
	},
	{
		pillar: 'writing',
		pillarLabel: 'Writing Authentic Stories',
		art: 'multiply_tree',
		title: 'How can you write a Spiritual Multiplication testimony that encourages other pastors and churches to multiply?',
		body: 'Show the chain step by step: name the workshop-equipped believer (Generation 1), the Christians they trained in their church (Generation 2), and how those believers shared Christ and equipped others (Generation 3 and beyond). Seeing multiplication encourages pastors everywhere.',
		doTip: 'Show both Gospel witness and equipping others clearly across each generation.',
		avoidTip: 'Leaving out the ongoing discipleship and training steps happening next.',
	},
	// PILLAR 4: SMARTPHONE PHOTOGRAPHY (6)
	{
		pillar: 'photography',
		pillarLabel: 'Smartphone Photography',
		art: 'watermark',
		title: 'Have you turned off phone camera watermarks and date stamps so nothing distracts from your ministry photos?',
		body: 'Many Android smartphones (Tecno, Infinix, Redmi, Oppo, Samsung) automatically stamp "Shot on..." or orange date text onto photos. Before your workshop or class begins, open Camera → Settings → Watermark and switch it OFF.',
		doTip: 'Turn off Device Watermark and Date Stamp once so every ministry photo stays clean.',
		avoidTip: 'Uploading meaningful field photos covered with phone brand text in the corner.',
	},
	{
		pillar: 'photography',
		pillarLabel: 'Smartphone Photography',
		art: 'lighting',
		title: 'How can you use simple window light or open shade to make every face clear and bright in your photos?',
		body: 'Good light makes every photo clearer. Ask trainees, pastors, or children to face toward an open window, doorway, or shaded porch so soft light falls on their faces. Outdoors, step into open shade beside a building instead of strong midday overhead sun.',
		doTip: 'Stand with the window or soft light behind you (the photographer), facing the people you photograph.',
		avoidTip: 'Placing people in front of bright windows or doorways, which turns their faces into dark shadows.',
	},
	{
		pillar: 'photography',
		pillarLabel: 'Smartphone Photography',
		art: 'wall_distance',
		title: 'Why does moving people 1–2 meters away from the wall—and walking closer instead of zooming—quickly improve phone photos?',
		body: 'Standing people right against a wall creates hard shadows and flat passport-style photos. Ask them to step 1–2 meters forward from the wall for a softer background—and walk two steps closer instead of using phone zoom.',
		doTip: 'Leave 1–2 meters of open space behind people and move closer instead of zooming in.',
		avoidTip: 'Standing people directly against walls or using blurry phone zoom from across the room.',
	},
	{
		pillar: 'photography',
		pillarLabel: 'Smartphone Photography',
		art: 'framing',
		title: 'Which three simple phone habits turn blurry photos into clear, respectful ministry images?',
		body: 'First, wipe dust or fingerprints off your phone camera lens with a soft cloth. Second, hold your phone with both hands and touch the person’s face on screen to focus. Third, turn on the 3×3 Camera Grid and check behind heads for poles or clutter.',
		doTip: 'Wipe the lens, hold the phone with both hands, and place faces along the upper grid line.',
		avoidTip: 'Taking a photo with one hand, using a dirty lens, or leaving half the photo as empty ceiling.',
	},
	{
		pillar: 'photography',
		pillarLabel: 'Smartphone Photography',
		art: 'eye_level',
		title: 'How does kneeling to eye level help you capture the joy and dignity of children in Hope for Kids and Discover Club?',
		body: 'When photographing children or seated groups, lower your camera to their eye height. Taking photos from standing height makes children look distant; kneeling to their level immediately brings warmth, joy, and dignity into the picture.',
		doTip: 'Bend your knees or sit on a low seat so your phone camera matches their eye height.',
		avoidTip: 'Standing tall and pointing your phone straight down at children.',
	},
	{
		pillar: 'photography',
		pillarLabel: 'Smartphone Photography',
		art: 'motion',
		title: 'How can you photograph ministry in action—OJT prayer groups, Flipcharts, and Activity Books—instead of stiff rows against a wall?',
		body: 'A closing group photo is helpful, yet the photos that move the global Church most show equipping in action: mentors praying before OJT, partners practicing the Gospel outline, teachers leaning beside children’s Activity Books, and natural smiles.',
		doTip: 'Take 3 natural ministry-in-action photos during sessions for every 1 posed group photo.',
		avoidTip: 'Waiting until the final two minutes to take only one stiff row against a wall.',
	},
	// PILLAR 5: SMARTPHONE VIDEO (3)
	{
		pillar: 'video',
		pillarLabel: 'Smartphone Video',
		art: 'audio',
		title: 'How can you record clear spoken testimonies on your phone—even in busy church yards or outdoors?',
		body: 'Clear sound matters more than fancy video. Stand 1 to 1.5 meters from the speaker so your phone microphone hears them clearly, move away from generators, fans, or road traffic, and record a short 3-second sound test before the full testimony.',
		doTip: 'Stand close (1 to 1.5 m), choose a quiet spot, and listen to a 3-second test first.',
		avoidTip: 'Recording across an echoing hall or directly into outdoor wind.',
	},
	{
		pillar: 'video',
		pillarLabel: 'Smartphone Video',
		art: 'steady',
		title: 'How can you record steady, clear testimonies on your phone without carrying a tripod?',
		body: 'Hold both elbows close to your sides (or rest your arms gently on a doorway or table) so your video stays steady. Choose horizontal (wide) for reports and YouTube, or vertical for phone videos, before pressing Record—and do not turn the phone while recording.',
		doTip: 'Support your elbows, choose horizontal or vertical before starting, and wait 2 seconds after they finish.',
		avoidTip: 'Walking while recording or turning the phone sideways in the middle of a sentence.',
	},
	{
		pillar: 'video',
		pillarLabel: 'Smartphone Video',
		art: 'short_clip',
		title: 'Why does a heartfelt 30–60 second testimony inspire more people—and upload more reliably—than a long speech?',
		body: 'A focused 30–60 second testimony shares one clear before-and-after moment that keeps viewers engaged—and keeps the file well below the 40 MB limit so uploads succeed even on slow 2G or 3G mobile networks.',
		doTip: 'Invite the speaker to share one clear moment of what God did in 30 to 60 seconds.',
		avoidTip: 'Recording 5-minute speeches that stall or fail on mobile data connections.',
	},
	// PILLAR 6: SAFEGUARDING & CONSENT (3)
	{
		pillar: 'safeguarding',
		pillarLabel: 'Safeguarding & Consent',
		art: 'consent_choices',
		title: 'How can you respectfully ask for and record clear sharing permission—Yes, No, or Conditional Context—before uploading?',
		body: 'Respecting people reflects the love of Christ. Always ask whether there is permission to share photos, video, or names (including parent or guardian consent when children appear), and record Yes, No, or Conditional Context in EE Story Studio.',
		doTip: 'Use the 3-option Consent selector so communications teams know exact sharing limits.',
		avoidTip: 'Uploading identifiable photos or names without confirming permission first.',
	},
	{
		pillar: 'safeguarding',
		pillarLabel: 'Safeguarding & Consent',
		art: 'privacy',
		title: 'When a parent, child, or listener chooses "No" to public sharing, how can you still take a meaningful photo?',
		body: 'Respecting "No" never stops you from celebrating God’s work. Mark permission as No (Internal Only) or Conditional Context, and take respectful non-identifiable photos—hands open over an Activity Book, teaching from behind the shoulder, or praying hands.',
		doTip: 'Honor privacy gladly and take creative photos from behind the shoulder or of hands in action.',
		avoidTip: 'Pressuring anyone for a face-on photo or publishing images marked private.',
	},
	{
		pillar: 'safeguarding',
		pillarLabel: 'Safeguarding & Consent',
		art: 'context_notes',
		title: 'Which background details and permission notes should you check to protect believers in sensitive areas?',
		body: 'Whenever partial permission or local sensitivity applies, check the background for school banners, street signs, or vehicle number plates, and write a clear 1-line note in the Permission Context box (for example, "Group photo approved; do not publish child names").',
		doTip: 'Write clear, specific instructions in Permission Context whenever partial sharing applies.',
		avoidTip: 'Leaving sharing limits unwritten where national or global communications teams cannot see them.',
	},
];
