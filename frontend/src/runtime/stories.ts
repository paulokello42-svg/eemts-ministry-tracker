/**
 * Native TypeScript runtime for window.EEMTS_Stories (EE Story Studio archetypes, vitality meter,
 * 2 Timothy 2:2 multiplication chain helper, voice dictation, and React StoryManagerModal bridge).
 */

export interface StoryBeatDef {
	key: string;
	label: string;
	placeholder: string;
}

export interface StoryArchetype {
	key: string;
	title: string;
	short: string;
	icon: string;
	isMultiplication?: boolean;
	shotTip: string;
	beats: StoryBeatDef[];
	dryExample: string;
	vividExample: string;
}

export interface SubjectRoleDef {
	key: string;
	label: string;
}

export interface VitalityResult {
	words: number;
	hasHuman: boolean;
	hasArc: boolean;
	hasDetail: boolean;
	hasVoice: boolean;
	score: number;
}

export interface StoriesRuntime {
	openStoryManager: (
		type: string,
		code: string,
		fetchFn?: ((t: string, c: string) => Promise<unknown>) | null,
		deleteMediaFn?: ((mediaId: number | string) => Promise<unknown>) | null,
		saveStoryFn?: ((t: string, c: string, bundles: unknown[]) => Promise<unknown>) | null,
		onSaved?: (() => void) | null,
		storyConfig?: Record<string, unknown>,
		canEdit?: boolean
	) => Promise<void>;
	getArchetypes: (type?: string) => StoryArchetype[];
	getSubjectRoles: (category?: string, type?: string) => SubjectRoleDef[];
	findArchetype: (type: string, key: string) => StoryArchetype;
	startVoiceDictation: (targetEl: HTMLInputElement | HTMLTextAreaElement | null, btnEl?: HTMLElement | null) => void;
	renderMultiplicationChainVisual: (chainArr?: unknown[]) => string;
	evaluateVitality: (input: {
		caption?: string;
		quote?: string;
		beats?: Record<string, unknown> & { chain?: unknown[] };
		isMult?: boolean;
		minWords?: number;
	}) => VitalityResult;
}

const WORKSHOP_ARCHETYPES: StoryArchetype[] = [
	{
		key: 'trainee_salvation',
		title: 'Trainee Salvation / New Faith',
		short: 'Assumed they were a Christian; heard the Gospel clearly, repented & trusted Christ',
		icon: 'sparkles',
		shotTip: 'A warm portrait or joyful group moment with the trainee after praying together—always record their permission status below.',
		beats: [
			{ key: 'who', label: '1. Who came to the training & what did they believe before?', placeholder: 'e.g. A church member or teacher who had attended church for years assuming good works earned heaven...' },
			{ key: 'moment', label: '2. What part of the Gospel presentation brought conviction?', placeholder: 'e.g. When the two diagnostic questions or the illustration of grace vs. works was explained...' },
			{ key: 'response', label: '3. Describe the moment they repented and placed faith in Christ', placeholder: 'e.g. During the session or break, they realized they had never truly trusted Christ alone and prayed to repent...' },
			{ key: 'after', label: '4. What changed right afterward & what next step are they taking?', placeholder: 'e.g. Tears of joy, newfound peace, sharing the testimony with their fellow trainees...' },
		],
		dryExample: 'One trainee got saved during the workshop and thanked God.',
		vividExample: 'David had served as a church usher for twelve years, assuming church attendance made him right with God. When the trainer presented the Gospel clearly on Day 2, David quietly realized he was trusting his own goodness instead of Christ. During the break, he knelt with his trainer, repented of his sins, and placed his trust in Jesus. Smiling through tears, he told the class, "I came to learn how to witness, and instead Jesus saved me."',
	},
	{
		key: 'ojt_encounter',
		title: 'On-the-Job Training (OJT) Encounter',
		short: 'Experienced trainer led an inexperienced trainee into the field to share Christ',
		icon: 'footprints',
		shotTip: 'Photo of the OJT team praying before stepping out or debriefing afterward. Keep prospect faces private unless permission is marked Yes.',
		beats: [
			{ key: 'who', label: '1. Who went out together & who did they meet in the field?', placeholder: 'e.g. An experienced trainer paired with a nervous first-time trainee met a shopkeeper near the church...' },
			{ key: 'before', label: '2. What was the trainee’s mindset (or the prospect’s belief) before?', placeholder: 'e.g. The trainee had never shared the Gospel with a stranger; the prospect thought religion was enough...' },
			{ key: 'moment', label: '3. How did the trainer guide the trainee & what happened in the conversation?', placeholder: 'e.g. The trainer modeled the opening, then invited the trainee to share an illustration; the listener leaned in...' },
			{ key: 'after', label: '4. What was the prospect’s response & how did OJT change the trainee?', placeholder: 'e.g. The shopkeeper prayed to receive Christ, and the trainee returned glowing with courage...' },
		],
		dryExample: 'The team went for OJT and shared with a man who accepted Christ.',
		vividExample: 'Before OJT, Grace whispered that she was terrified of speaking to strangers. Paired with a seasoned EE trainer outside a small tailor shop, she watched her mentor build warm friendship before asking the diagnostic questions. When Grace stepped in to share God’s free gift of eternal life, the tailor paused and said, "I have tried to be good my whole life—I never knew it was already paid for." He prayed to trust Christ, and Grace returned eager to go out again.',
	},
	{
		key: 'gospel_clarity',
		title: 'Gospel Clarity / Assurance Breakthrough',
		short: 'A believer, pastor, or teacher moved from uncertainty to clear grace & confidence',
		icon: 'sun',
		shotTip: 'Natural photo of trainees practicing illustrations, using Flipcharts or books, or smiling in small-group discussion.',
		beats: [
			{ key: 'who', label: '1. Who experienced the breakthrough? (pastor, teacher, trainee)', placeholder: 'e.g. A longtime Sunday school teacher or youth leader attending the workshop...' },
			{ key: 'before', label: '2. What felt unclear or difficult for them before this training?', placeholder: 'e.g. They loved Jesus but never knew how to explain the Gospel simply or felt unsure of assurance...' },
			{ key: 'moment', label: '3. Which EE lesson, question, or illustration brought clarity?', placeholder: 'e.g. Practicing the Gospel outline or the gift illustration unlocked how simple grace really is...' },
			{ key: 'after', label: '4. How has this clarity changed their confidence to witness?', placeholder: 'e.g. They practiced aloud with joy and planned who they will share with back home...' },
		],
		dryExample: 'The teachers understood the Gospel very well and liked the training.',
		vividExample: 'For six years, Ruth taught children every Sunday yet quietly struggled to explain salvation in simple words. During the workshop, when she practiced the five-finger Gospel outline with a partner, everything became clear. "For the first time," she said, "I can share the whole Gospel clearly without getting lost—even a nine-year-old can understand and pass it on."',
	},
	{
		key: 'leader_mobilization',
		title: 'Leader / Pastor Mobilization',
		short: 'A pastor or church leader caught the vision to equip and mobilize their church',
		icon: 'compass',
		shotTip: 'Photo of pastors praying together, receiving materials, or planning their launch calendar.',
		beats: [
			{ key: 'who', label: '1. Which pastor or church leader was impacted & from what church?', placeholder: 'e.g. Pastor Samuel from a growing suburban church with few active witnesses...' },
			{ key: 'before', label: '2. What ministry challenge or barrier did their church face before?', placeholder: 'e.g. Only the pastor was doing evangelism while congregation members stayed silent...' },
			{ key: 'moment', label: '3. What shifted their vision during the workshop?', placeholder: 'e.g. Seeing ordinary believers witness boldly during OJT and realizing multiplication works...' },
			{ key: 'after', label: '4. What concrete commitment or launch plan are they taking back?', placeholder: 'e.g. Launching their first semester next month with 12 trainees and 2 trainers...' },
		],
		dryExample: 'Pastor Samuel attended and promised to start EE in his church.',
		vividExample: 'Pastor Samuel arrived exhausted—he felt like the only evangelist in his 200-member church. After watching his own deacons return energized from their first OJT afternoon, his perspective changed. Before closing prayer, he set a launch date for next month’s semester and told the team, "I don’t need to carry the Great Commission alone anymore; God is equipping our whole church."',
	},
	{
		key: 'general_workshop',
		title: 'General Workshop Experience',
		short: 'Church unity, host hospitality, or a powerful collective breakthrough across the event',
		icon: 'users',
		shotTip: 'Action shots of worship, small-group roleplay, or churches collaborating across denominations.',
		beats: [
			{ key: 'who', label: '1. Who gathered & what made this workshop setting notable?', placeholder: 'e.g. 28 believers from 7 denominations gathered in a rural district...' },
			{ key: 'before', label: '2. What was the atmosphere or challenge entering the workshop?', placeholder: 'e.g. Churches rarely worked together, or trainees traveled long distances in heavy rain...' },
			{ key: 'moment', label: '3. What standout moment unified or energized the entire group?', placeholder: 'e.g. Sharing OJT testimonies on the final afternoon sparked spontaneous worship...' },
			{ key: 'after', label: '4. What momentum is continuing now that the workshop has finished?', placeholder: 'e.g. Three neighboring churches formed a joint prayer and OJT network...' },
		],
		dryExample: 'The workshop went smoothly and 28 trainees graduated happily.',
		vividExample: 'Despite heavy morning rains, 28 believers from seven different churches crowded into the host sanctuary. On Day 1 the room felt shy and divided, yet after pairing across denominations for OJT, walls disappeared. By the closing debrief, leaders from four churches had already scheduled a joint community outreach for the following Saturday.',
	},
];

const IMPLEMENTATION_ARCHETYPES: StoryArchetype[] = [
	{
		key: 'life_transformation',
		title: 'Life Transformation',
		short: 'A child, youth, or adult trusted Christ or grew deeply in faith during the semester',
		icon: 'heart',
		shotTip: 'Eye-level natural photo of the class learning with their books, praying, or celebrating graduation.',
		beats: [
			{ key: 'who', label: '1. Who was transformed during this local church semester?', placeholder: 'e.g. A 10-year-old boy in Hope for Kids, a high school student in XEE, or an adult trainee...' },
			{ key: 'before', label: '2. What was their life or spiritual state before joining the class?', placeholder: 'e.g. Fearful, disengaged at church, or unsure whether God truly loved them...' },
			{ key: 'moment', label: '3. Which class lesson, mentor moment, or Scripture touched their heart?', placeholder: 'e.g. During Week 4 on God’s grace, they stayed after class to ask how to receive Christ...' },
			{ key: 'after', label: '4. What visible change have teachers, parents, or peers noticed since?', placeholder: 'e.g. New peace, bringing friends to church, praying boldly at home...' },
		],
		dryExample: 'A child in our class believed in Jesus and graduated happily.',
		vividExample: 'Ten-year-old Miriam joined the Saturday Hope for Kids club quiet and withdrawn after losing her father. During Week 4, when her teacher explained that God is a loving Father who offers eternal life as a free gift, Miriam stayed behind to pray and trust Christ. By graduation, her grandmother told the church, "Miriam now leads evening prayer for our whole house with joy."',
	},
	{
		key: 'gospel_witness',
		title: 'Gospel Witness Story',
		short: 'A trained student or church member shared the Gospel with family, friends, or neighbors',
		icon: 'message-circle-heart',
		shotTip: 'Photo of the student/trainee holding their Gospel booklet/Activity Book or celebrating with their class.',
		beats: [
			{ key: 'who', label: '1. Who stepped out to witness & who did they share Christ with?', placeholder: 'e.g. A 12-year-old HFK graduate shared with her uncle; a youth trainee witnessed to a classmate...' },
			{ key: 'before', label: '2. Why did they feel burdened for that person?', placeholder: 'e.g. Their neighbor had been sick and anxious about eternity...' },
			{ key: 'moment', label: '3. How did they share what they learned in class?', placeholder: 'e.g. Using the Activity Book illustrations or the Gospel outline over tea...' },
			{ key: 'after', label: '4. How did the person respond & what happened next?', placeholder: 'e.g. They prayed to trust Christ and attended church together the very next Sunday...' },
		],
		dryExample: 'One of our students shared the Gospel with his neighbor and he got saved.',
		vividExample: 'After learning the Gospel hand illustration in class, twelve-year-old Caleb walked home thinking about his elderly neighbor who rarely left his porch. Sitting beside him that afternoon, Caleb opened his Activity Book and walked through every step. The neighbor listened quietly, prayed to receive Jesus, and told Caleb’s mother, "God sent a young preacher right to my doorstep."',
	},
	{
		key: 'spiritual_multiplication',
		title: 'Spiritual Multiplication (2 Tim 2:2)',
		short: 'Workshop trainee equipped believers who shared Christ AND trained others to multiply',
		icon: 'network',
		isMultiplication: true,
		shotTip: 'A group photo showing the equipper alongside the new trainers or class they equipped—celebrating generational multiplication.',
		beats: [
			{ key: 'gen1', label: 'Generation 1 — Who was trained at the EE Workshop?', placeholder: 'e.g. Sarah was equipped at the Regional Hope for Kids Workshop in March...' },
			{ key: 'gen2', label: 'Generation 2 — Who did they return and train in the local church?', placeholder: 'e.g. Sarah returned to Grace Church and trained 6 youth & Sunday school teachers...' },
			{ key: 'gen3', label: 'Generation 3 — How did those trainees share Christ AND equip others?', placeholder: 'e.g. Teacher Peter led 14-year-old Joel to Christ and trained him to share the Gospel...' },
			{ key: 'gen4', label: 'Generation 4 (Optional) — How is the multiplication continuing?', placeholder: 'e.g. Joel has already led two classmates to Christ and started teaching them the outline...' },
		],
		dryExample: 'Our trainee went back to church and trained more people to share the Gospel.',
		vividExample: 'After completing the EE Workshop in March (Generation 1), Sarah returned to Grace Church and equipped six Sunday school teachers (Generation 2). One of those teachers, Peter, launched a Saturday class where he led 13-year-old Joel to Christ and trained him to witness (Generation 3). Last week, Joel led his older sister to faith and began walking her through the Activity Book so she can tell her friends at school (Generation 4).',
	},
	{
		key: 'impl_ojt_outreach',
		title: 'Implementation OJT / Outreach',
		short: 'A local church class or youth group went out together to witness in their community',
		icon: 'map-pin',
		shotTip: 'Action photos of the class preparing materials, praying before outreach, or sharing testimonies back at church.',
		beats: [
			{ key: 'who', label: '1. Which church class or team went out & where did they go?', placeholder: 'e.g. Eight XEE youth trainees and two mentors visited a nearby market / campus...' },
			{ key: 'before', label: '2. How did they prepare & what fears did they overcome?', placeholder: 'e.g. Practiced roleplays in class and prayed for open doors despite nervousness...' },
			{ key: 'moment', label: '3. What stood out most during the community outreach?', placeholder: 'e.g. A group of young mechanics asked to hear the whole Gospel story...' },
			{ key: 'after', label: '4. What fruit or follow-up came from the outreach?', placeholder: 'e.g. Four people trusted Christ and joined the church’s new believers group...' },
		],
		dryExample: 'The class went for outreach in the village and shared the Gospel with many people.',
		vividExample: 'Eight youth trainees from Hope Chapel spent Saturday afternoon doing OJT at the local bus stop alongside two mentors. Though hesitant at first, one team started a conversation with three young motorcycle drivers. Two drivers prayed to trust Christ right there and exchanged contacts with the youth leader to join Sunday’s discipleship group.',
	},
	{
		key: 'church_renewal',
		title: 'Local Church Renewal',
		short: 'Running the semester revitalized the church’s evangelism culture & sparked Semester 2',
		icon: 'church',
		shotTip: 'Graduation celebration photo with pastor, teachers, parents, and graduating participants together.',
		beats: [
			{ key: 'who', label: '1. Which local church ran the implementation & how many participated?', placeholder: 'e.g. New Life Fellowship ran Semester 1 with 35 children and 5 teachers...' },
			{ key: 'before', label: '2. What was the church’s evangelism or ministry culture before?', placeholder: 'e.g. Sunday school had declining attendance and parents rarely engaged in spiritual talks...' },
			{ key: 'moment', label: '3. What shift happened across the church during the semester?', placeholder: 'e.g. Parents began attending because their children were sharing the Gospel at dinner...' },
			{ key: 'after', label: '4. Why is the church continuing into Semester 2 (or mentoring another church)?', placeholder: 'e.g. Six parents volunteered as new trainers and a neighboring church asked for help launching...' },
		],
		dryExample: 'The church finished Semester 1 well and wants to do Semester 2.',
		vividExample: 'Before launching Hope for Kids, New Life Fellowship’s children’s ministry struggled with low attendance. Halfway through Semester 1, parents started coming on Sundays asking what their children were learning because their children were explaining the Gospel at the family meal. On graduation day, six parents signed up to train for Semester 2, and a nearby church asked them for help launching there.',
	},
];

interface SpeechRecLike {
	continuous: boolean;
	interimResults: boolean;
	lang: string;
	onresult: ((ev: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
	onerror: (() => void) | null;
	onend: (() => void) | null;
	start: () => void;
	stop: () => void;
}

export function createStoriesRuntime(): StoriesRuntime {
	let activeRecognition: SpeechRecLike | null = null;

	function getArchetypes(type?: string): StoryArchetype[] {
		return type === 'implementation' ? IMPLEMENTATION_ARCHETYPES : WORKSHOP_ARCHETYPES;
	}

	function findArchetype(type: string, key: string): StoryArchetype {
		const all = [...WORKSHOP_ARCHETYPES, ...IMPLEMENTATION_ARCHETYPES];
		return all.find((a) => a.key === key) || getArchetypes(type)[0]!;
	}

	function getSubjectRoles(category = 'adult', _type = 'workshop'): SubjectRoleDef[] {
		if (category === 'children') {
			return [
				{ key: 'child', label: 'Child' },
				{ key: 'teacher', label: 'Teacher / Equipper' },
				{ key: 'parent', label: 'Parent / Family' },
				{ key: 'pastor', label: 'Pastor / Leader' },
				{ key: 'trainee', label: 'Trainee' },
				{ key: 'group', label: 'Class / Group' },
			];
		}
		if (category === 'youth') {
			return [
				{ key: 'youth', label: 'Teen / Youth' },
				{ key: 'mentor', label: 'Youth Mentor' },
				{ key: 'trainee', label: 'Trainee' },
				{ key: 'prospect', label: 'Friend / Prospect' },
				{ key: 'pastor', label: 'Youth Pastor' },
				{ key: 'group', label: 'Youth Group' },
			];
		}
		return [
			{ key: 'trainee', label: 'Trainee' },
			{ key: 'trainer', label: 'Trainer / Equipper' },
			{ key: 'pastor', label: 'Pastor / Leader' },
			{ key: 'prospect', label: 'Prospect / Listener' },
			{ key: 'host', label: 'Host Church' },
			{ key: 'group', label: 'Team / Group' },
		];
	}

	function countWords(text?: string): number {
		const cleaned = String(text || '').trim();
		return cleaned ? cleaned.split(/\s+/).length : 0;
	}

	function renderMultiplicationChainVisual(chainArr?: unknown[]): string {
		const esc = (s: unknown) => window.EEMTS_UI?.escapeHtml ? window.EEMTS_UI.escapeHtml(s) : String(s ?? '');
		const labels = ['Generation 1 • Workshop Trained', 'Generation 2 • Trained in Church', 'Generation 3 • Shared & Equipped', 'Generation 4 • Ongoing Growth'];
		const colors = ['#003595', '#4f87a9', '#34635c', '#d3b337'];
		const nodes = labels.map((lbl, idx) => {
			const val = String((chainArr && chainArr[idx]) || '').trim();
			if (!val && idx === 3) return '';
			return `
				<div class="eemts-mult-node ${val ? 'is-filled' : ''}">
					<div class="eemts-mult-dot" style="background:${val ? colors[idx] : '#c7c8ca'};color:${idx === 3 && val ? '#231f20' : '#ffffff'};">G${idx + 1}</div>
					<div class="eemts-mult-node-body">
						<div class="eemts-mult-node-lbl">${esc(lbl)}</div>
						<div class="eemts-mult-node-txt">${val ? esc(val) : '<span class="tw-text-eemts-muted-text">Waiting for details...</span>'}</div>
					</div>
				</div>
			`;
		}).filter(Boolean).join('');
		return `<div class="eemts-mult-chain-visual">${nodes}</div>`;
	}

	function startVoiceDictation(targetEl: HTMLInputElement | HTMLTextAreaElement | null, btnEl?: HTMLElement | null): void {
		const w = window as unknown as { SpeechRecognition?: new () => SpeechRecLike; webkitSpeechRecognition?: new () => SpeechRecLike };
		const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
		if (!SR || !targetEl) {
			window.EEMTS_UI?.toast('Voice dictation is not supported in this browser. Type naturally in your own words.', 'warning');
			return;
		}
		if (activeRecognition) {
			try { activeRecognition.stop(); } catch { /* noop */ }
			activeRecognition = null;
			document.querySelectorAll('.eemts-mic-btn.is-listening').forEach((b) => b.classList.remove('is-listening'));
			return;
		}
		const rec = new SR();
		activeRecognition = rec;
		rec.continuous = false;
		rec.interimResults = false;
		const loc = window.EEMTS_I18N?.getLocale ? window.EEMTS_I18N.getLocale() : 'en-US';
		rec.lang = loc === 'fr-AF' ? 'fr-FR' : loc;
		if (btnEl) btnEl.classList.add('is-listening');
		window.EEMTS_UI?.toast('Listening… speak naturally what happened in the field.', 'primary');

		rec.onresult = (ev) => {
			const spoken = Array.from(ev.results || []).map((r) => r?.[0]?.transcript || '').join(' ').trim();
			if (spoken) {
				targetEl.value = targetEl.value.trim() ? `${targetEl.value.trim()} ${spoken}` : spoken;
				targetEl.dispatchEvent(new Event('input', { bubbles: true }));
			}
		};
		rec.onerror = () => {
			window.EEMTS_UI?.toast('Could not capture voice audio. Check microphone permissions or type directly.', 'warning');
		};
		rec.onend = () => {
			activeRecognition = null;
			if (btnEl) btnEl.classList.remove('is-listening');
		};
		try {
			rec.start();
		} catch {
			activeRecognition = null;
			if (btnEl) btnEl.classList.remove('is-listening');
		}
	}

	function evaluateVitality({
		caption,
		quote,
		beats,
		isMult,
		minWords = 60,
	}: {
		caption?: string;
		quote?: string;
		beats?: Record<string, unknown> & { chain?: unknown[] };
		isMult?: boolean;
		minWords?: number;
	}): VitalityResult {
		const words = countWords(caption);
		const text = `${caption || ''} ${quote || ''}`.toLowerCase();
		const hasHuman = Boolean(beats && Object.values(beats).some((v) => String(v || '').trim().length > 8)) || words >= 12;
		const hasArc = isMult
			? Boolean(Array.isArray(beats?.chain) && beats.chain.filter((c) => String(c || '').trim().length > 5).length >= 2)
			: /\b(before|used to|then|after|now|changed|realized|repented|trusted|began|started|decided|finally|instead|first time)\b/i.test(text) || words >= Math.max(60, minWords);
		const hasDetail = words >= minWords;
		const hasVoice = Boolean(String(quote || '').trim().length >= 6) || /["“”‘’'][^"“”]{8,}["“”‘’']/.test(caption || '');
		const score = [hasHuman, hasArc, hasDetail, hasVoice].filter(Boolean).length;
		return { words, hasHuman, hasArc, hasDetail, hasVoice, score };
	}

	async function defaultStoryApiFetch(path: string, options: RequestInit = {}): Promise<unknown> {
		const cfg = (window.EEMTS_CONFIG || {}) as { restUrl?: string; nonce?: string; restNonce?: string };
		const auth = (window as unknown as { EEMTS_Auth?: { headers?: (m: string) => Record<string, string> } }).EEMTS_Auth;
		const authHeaders = auth?.headers ? auth.headers(options.method || 'GET') : {};
		const headers: Record<string, string> = {
			'X-WP-Nonce': cfg.nonce || cfg.restNonce || '',
			...authHeaders,
			...((options.headers as Record<string, string>) || {}),
		};
		if (options.body && typeof options.body === 'string') {
			headers['Content-Type'] = 'application/json';
		}
		const resp = await fetch(`${cfg.restUrl || '/wp-json/eemts/v1'}${path}`, {
			...options,
			headers,
			credentials: 'same-origin',
			cache: 'no-store',
		});
		const data = (await resp.json().catch(() => ({}))) as { error?: string; message?: string };
		if (!resp.ok) {
			throw new Error(data?.error || data?.message || `Request failed (${resp.status})`);
		}
		return data;
	}

	async function openStoryManager(
		type: string,
		code: string,
		fetchFn?: ((t: string, c: string) => Promise<unknown>) | null,
		deleteMediaFn?: ((mediaId: number | string) => Promise<unknown>) | null,
		saveStoryFn?: ((t: string, c: string, bundles: unknown[]) => Promise<unknown>) | null,
		onSaved?: (() => void) | null,
		storyConfig: Record<string, unknown> = {},
		canEdit = true
	): Promise<void> {
		const overlays = (window as unknown as { EEMTS_ReactOverlays?: { openStoryManager?: (args: Record<string, unknown>) => boolean } }).EEMTS_ReactOverlays;
		if (overlays && typeof overlays.openStoryManager === 'function') {
			const handled = overlays.openStoryManager({
				type: type === 'implementation' ? 'implementation' : 'workshop',
				code,
				fetchFn: typeof fetchFn === 'function' ? fetchFn : (t: string, c: string) => defaultStoryApiFetch(`/stories/${t}/${encodeURIComponent(c)}`),
				deleteMediaFn: typeof deleteMediaFn === 'function' ? deleteMediaFn : (mediaId: number | string) => defaultStoryApiFetch(`/stories/media/${mediaId}`, { method: 'DELETE' }),
				saveStoryFn: typeof saveStoryFn === 'function' ? saveStoryFn : async (t: string, c: string, bundles: unknown[]) => {
					await defaultStoryApiFetch(`/stories/${t}/${encodeURIComponent(c)}`, {
						method: 'POST',
						body: JSON.stringify({ stories: bundles }),
					});
				},
				onSaved: typeof onSaved === 'function' ? onSaved : () => {},
				storyConfig,
				canEdit,
			});
			if (handled) return;
		}
		window.EEMTS_UI?.toast('Story Studio could not open. Reload the portal and try again; your saved and queued work is kept.', 'danger', 9000, {
			actionLabel: 'Reload',
			onAction: () => { if (typeof window.EEMTS_recoverReload === 'function') window.EEMTS_recoverReload(); else window.location.reload(); },
			dedupeKey: 'eemts-form-failed',
		});
	}

	return { openStoryManager, getArchetypes, getSubjectRoles, findArchetype, startVoiceDictation, renderMultiplicationChainVisual, evaluateVitality };
}

export function initStoriesRuntime(force = false): StoriesRuntime {
	const w = window as unknown as { EEMTS_Stories?: StoriesRuntime };
	if (force || !w.EEMTS_Stories) {
		w.EEMTS_Stories = createStoriesRuntime();
	}
	return w.EEMTS_Stories;
}
