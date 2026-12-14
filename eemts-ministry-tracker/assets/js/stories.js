/**
 * EE Story Studio — Interactive Living Storytelling & Editorial Story Reader (v2.6.0)
 * Supports 10 EE Story Archetypes (5 Workshop x 5 Implementation), unrestricted per story,
 * Visual 2 Timothy 2:2 Multiplication Chain Builder, Voice Dictation, Live Story Card,
 * Story Vitality Meter, Cover Photo + Captions, and the 3-Option Consent Model (Yes / No / Context).
 */
window.EEMTS_Stories = (() => {
	let activeType = 'workshop';
	let activeCode = '';
	let loadedStories = [];
	const storyCache = new Map();
	/* Arguments of the latest openStoryManager() call: the modal's delegated click handler is bound
	   once, so it must not keep the first record's canEdit and callbacks. */
	let storyManagerArgs = null;
	let currentStep = 1;
	let activeRecognition = null;

	const WORKSHOP_ARCHETYPES = [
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
			shotTip: 'Candid photo of trainees practicing illustrations, using Flipcharts/books, or smiling in small-group discussion.',
			beats: [
				{ key: 'who', label: '1. Who experienced the breakthrough? (pastor, teacher, trainee)', placeholder: 'e.g. A longtime Sunday school teacher or youth leader attending the workshop...' },
				{ key: 'before', label: '2. What felt unclear or difficult for them before this training?', placeholder: 'e.g. They loved Jesus but never knew how to explain the Gospel simply or felt unsure of assurance...' },
				{ key: 'moment', label: '3. Which EE lesson, question, or illustration brought clarity?', placeholder: 'e.g. Practicing the Gospel outline or the gift illustration unlocked how simple grace really is...' },
				{ key: 'after', label: '4. How has this clarity changed their confidence to witness?', placeholder: 'e.g. They practiced aloud with joy and planned who they will share with back home...' },
			],
			dryExample: 'The teachers understood the Gospel very well and liked the training.',
			vividExample: 'For six years, Ruth taught children every Sunday yet quietly struggled to explain salvation in simple words. During the workshop, when she practiced the five-finger Gospel outline with a partner, everything clicked. "For the first time," she said, "I can share the whole Gospel clearly without getting lost—even a nine-year-old can understand and pass it on."',
		},
		{
			key: 'leader_mobilization',
			title: 'Leader / Pastor Mobilization',
			short: 'A pastor or church leader caught the vision to equip and mobilize their church',
			icon: 'compass',
			shotTip: 'Photo of pastors praying together, receiving materials, or planning their launch calendar.',
			beats: [
				{ key: 'who', label: '1. Which pastor or church leader was impacted & from what church?', placeholder: 'e.g. Pastor Samuel from a growing suburban church with few active witnesses...' },
				{ key: 'before', label: '2. What ministry challenge or bottleneck did their church face before?', placeholder: 'e.g. Only the pastor was doing evangelism while congregation members stayed silent...' },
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

	const IMPLEMENTATION_ARCHETYPES = [
		{
			key: 'life_transformation',
			title: 'Life Transformation',
			short: 'A child, youth, or adult trusted Christ or grew deeply in faith during the semester',
			icon: 'heart',
			shotTip: 'Eye-level candid photo of the class learning with their books, praying, or celebrating graduation.',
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
				{ key: 'gen1', label: 'Gen 1 — Who was trained at the EE Workshop?', placeholder: 'e.g. Sarah was equipped at the Regional Hope for Kids Workshop in March...' },
				{ key: 'gen2', label: 'Gen 2 — Who did they return and train in the local church?', placeholder: 'e.g. Sarah returned to Grace Church and trained 6 youth & Sunday school teachers...' },
				{ key: 'gen3', label: 'Gen 3 — How did those trainees share Christ AND equip others?', placeholder: 'e.g. Teacher Peter led 14-year-old Joel to Christ and trained him to share the Gospel...' },
				{ key: 'gen4', label: 'Gen 4 (Optional) — How is the multiplication chain still rippling?', placeholder: 'e.g. Joel has already led two classmates to Christ and started teaching them the outline...' },
			],
			dryExample: 'Our trainee went back to church and trained more people to share the Gospel.',
			vividExample: 'After completing the EE Workshop in March (Gen 1), Sarah returned to Grace Church and equipped six Sunday school teachers (Gen 2). One of those teachers, Peter, launched a Saturday class where he led 13-year-old Joel to Christ and trained him to witness (Gen 3). Last week, Joel led his older sister to faith and began walking her through the Activity Book so she can tell her friends at school (Gen 4).',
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
			vividExample: 'Eight youth trainees from Hope Chapel spent Saturday afternoon doing OJT at the local bus stage alongside two mentors. Though hesitant at first, one team struck up a conversation with three young boda-boda riders. Two riders prayed to trust Christ on the spot and exchanged contacts with the youth leader to join Sunday’s discipleship group.',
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
			vividExample: 'Before launching Hope for Kids, New Life Fellowship’s children’s ministry struggled with low attendance. Halfway through Semester 1, parents started showing up on Sundays asking what their kids were learning because their children were explaining the Gospel at the dinner table. On graduation day, six parents signed up to train for Semester 2, and a sister church two miles away asked them to help launch there.',
		},
	];

	function getArchetypes(type) {
		return type === 'implementation' ? IMPLEMENTATION_ARCHETYPES : WORKSHOP_ARCHETYPES;
	}

	function findArchetype(type, key) {
		const all = [...WORKSHOP_ARCHETYPES, ...IMPLEMENTATION_ARCHETYPES];
		return all.find((a) => a.key === key) || getArchetypes(type)[0];
	}

	function getSubjectRoles(category = 'adult', type = 'workshop') {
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

	function countWords(text) {
		const cleaned = String(text || '').trim();
		return cleaned ? cleaned.split(/\s+/).length : 0;
	}

	function formatMb(bytes) {
		return (bytes / (1024 * 1024)).toFixed(2);
	}

	function consentBadgeHtml(status, notes) {
		const esc = window.EEMTS_UI.escapeHtml;
		if (status === 'no') {
			return `<span class="eemts-consent-pill is-no">Private / Internal Only (No Public Sharing)</span>`;
		}
		if (status === 'context') {
			return `<span class="eemts-consent-pill is-context" title="${esc(notes || '')}">Conditional Permission${notes ? `: ${esc(notes.slice(0, 60))}${notes.length > 60 ? '…' : ''}` : ''}</span>`;
		}
		return `<span class="eemts-consent-pill is-yes">Permission Granted (Photo/Video/Name)</span>`;
	}

	function renderMultiplicationChainVisual(chainArr) {
		const esc = window.EEMTS_UI.escapeHtml;
		const labels = ['Gen 1 • Workshop Trained', 'Gen 2 • Trained in Church', 'Gen 3 • Shared & Equipped', 'Gen 4 • Ongoing Ripple'];
		const colors = ['#003595', '#4f87a9', '#34635c', '#d3b337'];
		const nodes = labels.map((lbl, idx) => {
			const val = String((chainArr && chainArr[idx]) || '').trim();
			if (!val && idx === 3) return '';
			return `
				<div class="eemts-mult-node ${val ? 'is-filled' : ''}">
					<div class="eemts-mult-dot" style="background:${val ? colors[idx] : '#c7c8ca'};color:${idx === 3 && val ? '#231f20' : '#ffffff'};">G${idx + 1}</div>
					<div class="eemts-mult-node-body">
						<div class="eemts-mult-node-lbl">${esc(lbl)}</div>
						<div class="eemts-mult-node-txt">${val ? esc(val) : '<span class="text-muted fst-italic">Waiting for details...</span>'}</div>
					</div>
				</div>
			`;
		}).filter(Boolean).join('');
		return `<div class="eemts-mult-chain-visual">${nodes}</div>`;
	}

	function startVoiceDictation(targetEl, btnEl) {
		const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
		if (!SR || !targetEl) {
			window.EEMTS_UI.toast('Voice dictation is not supported in this browser. Type naturally in your own words.', 'warning');
			return;
		}
		if (activeRecognition) {
			try { activeRecognition.stop(); } catch (e) {}
			activeRecognition = null;
			document.querySelectorAll('.eemts-mic-btn.is-listening').forEach((b) => b.classList.remove('is-listening'));
			return;
		}
		const rec = new SR();
		activeRecognition = rec;
		rec.continuous = false;
		rec.interimResults = false;
		const loc = (window.EEMTS_I18N && window.EEMTS_I18N.getLocale) ? window.EEMTS_I18N.getLocale() : 'en-US';
		rec.lang = loc === 'fr-AF' ? 'fr-FR' : loc;
		if (btnEl) btnEl.classList.add('is-listening');
		window.EEMTS_UI.toast('Listening… speak naturally what happened in the field.', 'primary');

		rec.onresult = (ev) => {
			const spoken = Array.from(ev.results || []).map((r) => r[0]?.transcript || '').join(' ').trim();
			if (spoken) {
				targetEl.value = targetEl.value.trim() ? `${targetEl.value.trim()} ${spoken}` : spoken;
				targetEl.dispatchEvent(new Event('input', { bubbles: true }));
			}
		};
		rec.onerror = () => {
			window.EEMTS_UI.toast('Could not capture voice audio. Check microphone permissions or type directly.', 'warning');
		};
		rec.onend = () => {
			activeRecognition = null;
			if (btnEl) btnEl.classList.remove('is-listening');
		};
		try { rec.start(); } catch (e) { activeRecognition = null; if (btnEl) btnEl.classList.remove('is-listening'); }
	}

	function evaluateVitality({ caption, quote, beats, isMult, minWords }) {
		const words = countWords(caption);
		const text = `${caption || ''} ${quote || ''}`.toLowerCase();
		const hasHuman = (beats && Object.values(beats).some((v) => String(v || '').trim().length > 8)) || words >= 12;
		const hasArc = isMult
			? (Array.isArray(beats?.chain) && beats.chain.filter((c) => String(c || '').trim().length > 5).length >= 2)
			: /\b(before|used to|then|after|now|changed|realized|repented|trusted|began|started|decided|finally|instead|first time)\b/i.test(text) || words >= Math.max(25, minWords);
		const hasDetail = words >= minWords;
		const hasVoice = Boolean(String(quote || '').trim().length >= 6) || /["“”‘’'][^"“”]{8,}["“”‘’']/.test(caption || '');
		const score = [hasHuman, hasArc, hasDetail, hasVoice].filter(Boolean).length;
		return { words, hasHuman, hasArc, hasDetail, hasVoice, score };
	}

	async function defaultStoryApiFetch(path, options = {}) {
		const cfg = window.EEMTS_CONFIG || {};
		const authHeaders = (window.EEMTS_Auth && typeof window.EEMTS_Auth.headers === 'function') ? window.EEMTS_Auth.headers(options.method || 'GET') : {};
		const headers = {
			'X-WP-Nonce': cfg.nonce || cfg.restNonce || '',
			...authHeaders,
			...(options.headers || {}),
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
		const data = await resp.json().catch(() => ({}));
		if (!resp.ok) {
			throw new Error((data && (data.error || data.message)) || `Request failed (${resp.status})`);
		}
		return data;
	}

	async function openStoryManager(type, code, fetchFn, deleteMediaFn, saveStoryFn, onSaved, storyConfig = {}, canEdit = true) {
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openStoryManager === 'function') {
			const handled = window.EEMTS_ReactOverlays.openStoryManager({
				type: type === 'implementation' ? 'implementation' : 'workshop',
				code,
				fetchFn: typeof fetchFn === 'function' ? fetchFn : (t, c) => defaultStoryApiFetch(`/stories/${t}/${encodeURIComponent(c)}`),
				deleteMediaFn: typeof deleteMediaFn === 'function' ? deleteMediaFn : (mediaId) => defaultStoryApiFetch(`/stories/media/${mediaId}`, { method: 'DELETE' }),
				saveStoryFn: typeof saveStoryFn === 'function' ? saveStoryFn : async (t, c, bundles) => {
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
		const esc = window.EEMTS_UI.escapeHtml;
		activeType = type === 'implementation' ? 'implementation' : 'workshop';
		activeCode = code;

		const resolvedFetchFn = typeof fetchFn === 'function'
			? fetchFn
			: (t, c) => defaultStoryApiFetch(`/stories/${t}/${encodeURIComponent(c)}`);
		const resolvedDeleteMediaFn = typeof deleteMediaFn === 'function'
			? deleteMediaFn
			: (mediaId) => defaultStoryApiFetch(`/stories/media/${mediaId}`, { method: 'DELETE' });
		const resolvedSaveStoryFn = typeof saveStoryFn === 'function'
			? saveStoryFn
			: async (t, c, bundles) => {
				await defaultStoryApiFetch(`/stories/${t}/${encodeURIComponent(c)}`, {
					method: 'POST',
					body: JSON.stringify({ stories: bundles }),
				});
			};
		const resolvedOnSaved = typeof onSaved === 'function' ? onSaved : () => {};
		storyManagerArgs = { fetchFn, deleteMediaFn, saveStoryFn, onSaved, storyConfig, canEdit, resolvedOnSaved };

		const minWords = Number(storyConfig?.min_words ?? 30);
		const maxMb = Number(storyConfig?.max_mb ?? 40);

		const modalEl = document.getElementById('eemtsStoryModal');
		const headerEl = modalEl?.querySelector('.modal-header');
		const bodyEl = document.getElementById('eemts-story-modal-body');
		const titleEl = document.getElementById('eemts-story-modal-title');
		const saveBtn = document.getElementById('eemts-save-story-btn');
		if (!modalEl || !bodyEl) return;

		if (headerEl) {
			headerEl.classList.remove('eemts-modal-header', 'eemts-modal-header-green');
			headerEl.classList.add(activeType === 'implementation' ? 'eemts-modal-header-green' : 'eemts-modal-header');
		}
		titleEl.textContent = canEdit
			? `EE Story Studio — ${activeType === 'implementation' ? 'Implementation' : 'Workshop'} (${code})`
			: `EE Story Reader — ${code}`;
		bodyEl.innerHTML = `<div class="text-center py-4 text-muted small"><div class="spinner-border spinner-border-sm me-2"></div> ${canEdit ? 'Loading EE Story Studio...' : 'Loading story...'}</div>`;
		if (saveBtn) saveBtn.style.display = canEdit ? 'inline-flex' : 'none';

		const modal = window.bootstrap?.Modal.getOrCreateInstance(modalEl);
		if (!modalEl.dataset.cleanupBound) {
			modalEl.dataset.cleanupBound = '1';
			modalEl.addEventListener('click', async (ev) => {
				const shareBtn = ev.target.closest('.btn-share-story-item');
				if (shareBtn && window.EEMTS_UI && window.EEMTS_UI.shareContent) {
					window.EEMTS_UI.shareContent({
						title: shareBtn.getAttribute('data-share-title') || 'EE Field Story',
						text: shareBtn.getAttribute('data-share-text') || '',
						url: window.location.href,
					});
					return;
				}
				const vidFacade = ev.target.closest('.eemts-video-facade');
				if (vidFacade) {
					const vSrc = vidFacade.getAttribute('data-video-src');
					if (vSrc) {
						const vEl = document.createElement('video');
						vEl.src = vSrc;
						vEl.controls = true;
						vEl.autoplay = true;
						vEl.playsInline = true;
						vEl.preload = 'metadata';
						vEl.style.cssText = 'width:100%;height:190px;object-fit:cover;display:block;background:#0f172a;';
						const poster = vidFacade.querySelector('.eemts-video-facade-poster');
						if (poster) poster.replaceWith(vEl);
						vidFacade.classList.remove('eemts-video-facade');
					}
					return;
				}
				const syncBtn = ev.target.closest('.btn-sync-story-drive');
				if (!syncBtn) return;
				syncBtn.disabled = true;
				const origHtml = syncBtn.innerHTML;
				syncBtn.textContent = 'Syncing Drive...';
				try {
					const syncRes = await defaultStoryApiFetch(`/stories/${activeType}/${encodeURIComponent(activeCode)}/sync-drive`, { method: 'POST' });
					if (window.EEMTS_UI) {
						window.EEMTS_UI.toast(syncRes.message || `Synced ${Number(syncRes.importedMedia || 0)} media file(s) from Google Drive.`, 'success');
					}
					storyCache.delete(`${activeType}:${activeCode}`);
					const cur = storyManagerArgs || {};
					await (cur.resolvedOnSaved || (() => {}))();
					openStoryManager(activeType, activeCode, cur.fetchFn, cur.deleteMediaFn, cur.saveStoryFn, cur.onSaved, cur.storyConfig, cur.canEdit);
				} catch (err) {
					if (window.EEMTS_UI) window.EEMTS_UI.toast(err.message || 'Drive sync failed.', 'danger');
					syncBtn.disabled = false;
					syncBtn.innerHTML = origHtml;
				}
			});
			modalEl.addEventListener('hidden.bs.modal', () => {
				if (activeRecognition) {
					try { activeRecognition.stop(); } catch (e) {}
					activeRecognition = null;
				}
			});
		}
		modal?.show();

		const cacheKey = `${activeType}:${code}`;
		let res = storyCache.get(cacheKey) || null;
		if (!res) {
			try {
				res = await resolvedFetchFn(activeType, code);
				if (res && Array.isArray(res.stories)) {
					storyCache.set(cacheKey, res);
				}
			} catch (err) {
				bodyEl.innerHTML = `<div class="eemts-error-callout small mb-0">${esc(err.message || 'Unable to load stories.')}</div>`;
				return;
			}
		}

		loadedStories = (res && Array.isArray(res.stories)) ? res.stories : [];
		const parentMeta = (res && res.parent) ? res.parent : { program_category: 'adult', program_name: '', nation: '', host: '' };
		if (loadedStories.length && window.EEMTS_I18N && window.EEMTS_I18N.translateDynamic && window.EEMTS_I18N.getLocale && window.EEMTS_I18N.getLocale() !== 'en-US') {
			Promise.race([
				window.EEMTS_I18N.translateDynamic(loadedStories.map((s) => `${s.story_title || ''} ${s.caption || ''} ${s.direct_quote || ''}`)),
				new Promise((r) => setTimeout(r, 1500)),
			]).catch(() => {});
		}

		const nextStoryNum = loadedStories.reduce((acc, s) => Math.max(acc, Number(s.story_number) || 0), 0) + 1;
		const archetypes = getArchetypes(activeType);
		const subjectRoles = getSubjectRoles(parentMeta.program_category || 'adult', activeType);

		// =====================================================================
		// A. MAGAZINE-STYLE READ-ONLY STORY READER (View-Only Leaders & Non-Owners)
		// =====================================================================
		if (!canEdit) {
			if (saveBtn) saveBtn.style.display = 'none';
			if (!loadedStories.length) {
				bodyEl.innerHTML = `<div class="text-center text-muted py-5 small">No field stories have been submitted for <strong>${esc(code)}</strong> yet.</div>`;
				return;
			}
			bodyEl.innerHTML = `
				<div class="d-flex flex-wrap align-items-center gap-2 mb-3 pb-2 border-bottom small text-muted">
					<span class="${activeType === 'implementation' ? 'eemts-badge-green' : 'eemts-badge-blue'}">${activeType === 'implementation' ? 'Church Implementation' : 'Training Workshop'}</span>
					${parentMeta.program_name ? `<span><strong>${esc(parentMeta.program_name)}</strong></span>` : ''}
					${parentMeta.nation ? window.EEMTS_UI.renderNationBadge(parentMeta.nation) : ''}
					${parentMeta.host ? `<span>&bull; ${esc(parentMeta.host)}</span>` : ''}
				</div>
				<div class="d-flex flex-column gap-4">
					${loadedStories.map((st) => {
						const arch = findArchetype(activeType, st.story_type);
						const chainArr = Array.isArray(st.structured_beats?.chain) ? st.structured_beats.chain : [];
						const translatedBlock = (window.EEMTS_I18N && window.EEMTS_I18N.getLocale() !== 'en-US' && st.caption)
							? `<div class="p-3 rounded-3 mb-3 small eemts-translated-callout"><div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1"><strong class="eemts-text-blue">Translated (${esc(window.EEMTS_I18N.getLocale())})</strong><span class="eemts-provenance-pill"><i data-lucide="sparkles" class="eemts-icon-xs"></i> Translated &middot; EEI Glossary Verified</span></div><div class="mt-1">${esc(window.EEMTS_I18N.d(st.caption))}</div></div>`
							: '';
						const isLowData = Boolean(window.EEMTS_UI && typeof window.EEMTS_UI.isLowDataMode === 'function' && window.EEMTS_UI.isLowDataMode());
						const seenMediaUrls = new Set();
						const uniqueMedia = (st.media_files || []).filter((m) => {
							const uKey = String(m.url || m.name || '').trim();
							if (!uKey || seenMediaUrls.has(uKey)) return false;
							seenMediaUrls.add(uKey);
							return true;
						});
						const galleryHtml = uniqueMedia.map((m) => {
							const isImg = String(m.mime_type || '').startsWith('image/');
							const isVid = String(m.mime_type || '').startsWith('video/') || /\.(mp4|mov|webm)(\?|$)/i.test(String(m.url || ''));
							if (isImg) {
								if (isLowData) {
									return `<button type="button" class="eemts-reader-photo-card eemts-deferred-media-box border-0 text-center p-3" data-load-reader-img="${esc(m.url)}" data-load-reader-alt="${esc(m.photo_caption || m.name)}">
											<i data-lucide="image" class="eemts-icon-md eemts-text-blue mb-1"></i>
											<span class="small fw-semibold text-dark d-block">Tap to load photo</span>
											<span class="text-muted" style="font-size:0.7rem;">Low-Data Mode active</span>
											${m.photo_caption ? `<div class="eemts-reader-photo-cap mt-1">${esc(m.photo_caption)}</div>` : ''}
									   </button>`;
								}
								return `<a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer" class="eemts-reader-photo-card text-decoration-none">
										<img src="${esc(m.url)}" alt="${esc(m.photo_caption || m.name)}" decoding="async" loading="lazy">
										${m.is_cover ? '<span class="eemts-cover-tag">Cover</span>' : ''}
										${m.photo_caption ? `<div class="eemts-reader-photo-cap">${esc(m.photo_caption)}</div>` : ''}
								   </a>`;
							}
							if (isVid) {
								return `<div class="eemts-reader-photo-card eemts-video-facade" data-video-src="${esc(m.url)}" role="button" tabindex="0" aria-label="Play video ${esc(m.photo_caption || m.name)}">
										<div class="eemts-video-facade-poster">
											<span class="eemts-video-play-circle"><i data-lucide="play" class="eemts-icon-sm"></i></span>
											<span class="small fw-semibold text-white">Tap to Play Video</span>
										</div>
										<div class="eemts-reader-photo-cap">${esc(m.photo_caption || m.name)}</div>
								   </div>`;
							}
							return `<a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm eemts-btn-outline"><i data-lucide="file-text" class="eemts-icon-xs"></i> ${esc(m.name)}</a>`;
						}).join('');
						return `
							<article class="eemts-reader-article">
								<div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
									<div class="d-flex flex-wrap align-items-center gap-2">
										<span class="eemts-badge-gray">Story ${String(st.story_number).padStart(2, '0')}</span>
										${st.story_type ? `<span class="eemts-soft-badge">${esc(arch.title)}</span>` : ''}
										${st.subject_role ? `<span class="eemts-soft-badge">${esc(st.subject_role.replace(/_/g, ' '))}</span>` : ''}
										${st.story_date ? `<span class="small text-muted eemts-tabular">&bull; ${esc(st.story_date)}</span>` : ''}
										${st.submitted_by ? `<span class="small text-muted">&bull; Submitted by <strong>${esc(st.submitted_by)}</strong></span>` : ''}
									</div>
									${consentBadgeHtml(st.consent_status, st.consent_notes)}
								</div>
								${st.story_title ? `<h4 class="fw-bold text-dark mb-2" style="font-size:1.15rem;">${esc(st.story_title)}</h4>` : ''}
								${st.consent_status === 'context' && st.consent_notes ? `<div class="small p-2 rounded-3 mb-3 eemts-consent-context-note"><strong>Permission Context:</strong> ${esc(st.consent_notes)}</div>` : ''}
								${chainArr.some((c) => String(c || '').trim()) ? `<div class="mb-3">${renderMultiplicationChainVisual(chainArr)}</div>` : ''}
								${st.direct_quote ? `<blockquote class="eemts-reader-quote mb-3">&ldquo;${esc(st.direct_quote)}&rdquo;</blockquote>` : ''}
								${translatedBlock}
								<div class="eemts-reader-body mb-3">${esc(st.caption || '').replace(/\n/g, '<br>')}</div>
								<div class="d-flex flex-wrap gap-2 mb-3"><button type="button" class="btn btn-sm eemts-btn-outline fw-semibold d-inline-flex align-items-center gap-2 btn-share-story-item" data-share-title="${esc(st.story_title || (code + ' Field Story'))}" data-share-text="${esc((st.direct_quote || st.caption || '').slice(0, 180))}"><i data-lucide="share-2" class="eemts-icon-xs"></i><span>Share Story</span></button>${st.drive_folder_url ? `<a href="${esc(st.drive_folder_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm eemts-btn-outline fw-semibold d-inline-flex align-items-center gap-2"><i data-lucide="folder-open" class="eemts-icon-xs eemts-text-blue"></i><span>Open Google Drive Story Folder</span><i data-lucide="external-link" class="eemts-icon-xs"></i></a><button type="button" class="btn btn-sm eemts-btn-light-blue fw-semibold d-inline-flex align-items-center gap-2 btn-sync-story-drive"><i data-lucide="refresh-cw" class="eemts-icon-xs"></i><span>Sync Media &amp; Notes From Drive</span></button>` : ''}</div>
								${galleryHtml ? `<div class="eemts-reader-gallery">${galleryHtml}</div>` : (st.drive_folder_url && st.drive_folder_url.indexOf('/folders/') !== -1 ? `<div class="mt-2 rounded-3 overflow-hidden border"><iframe src="https://drive.google.com/embeddedfolderview?id=${encodeURIComponent((st.drive_folder_url.match(/\/folders\/([a-zA-Z0-9_-]+)/) || [])[1] || '')}#grid" style="width:100%;height:320px;border:0;" loading="lazy" title="Google Drive Story Folder"></iframe></div>` : '')}
							</article>
						`;
					}).join('')}
				</div>
			`;
			if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
			bodyEl.querySelectorAll('[data-load-reader-img]').forEach((btn) => {
				btn.addEventListener('click', () => {
					const imgUrl = btn.getAttribute('data-load-reader-img') || '';
					const imgAlt = btn.getAttribute('data-load-reader-alt') || '';
					const link = document.createElement('a');
					link.href = imgUrl;
					link.target = '_blank';
					link.rel = 'noopener noreferrer';
					link.className = 'eemts-reader-photo-card text-decoration-none';
					link.innerHTML = `<img src="${esc(imgUrl)}" alt="${esc(imgAlt)}" decoding="async">`;
					btn.replaceWith(link);
				});
			});
			return;
		}

		// =====================================================================
		// B. INTERACTIVE EE STORY STUDIO (Editable Mode)
		// =====================================================================
		const existingHtml = loadedStories.length > 0 ? `
			<div class="mb-3">
				<div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
					<span class="small fw-bold eemts-text-blue text-uppercase" style="letter-spacing:0.06em;">Submitted Stories (${loadedStories.length})</span>
					<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="sb-launch-new-wizard">
						<i data-lucide="plus" class="eemts-icon-xs"></i> Add Story ${String(nextStoryNum).padStart(2, '0')} (Any Archetype)
					</button>
				</div>
				${loadedStories.map((st, idx) => {
					const arch = findArchetype(activeType, st.story_type);
					const mediaHtml = (st.media_files || []).map((m) => `
						<div class="d-flex align-items-center justify-content-between border rounded-3 p-2 mb-1 bg-white" id="media-row-${Number(m.id)}">
							<div class="d-flex align-items-center gap-2 text-truncate">
								${String(m.mime_type || '').startsWith('image/') ? `<img src="${esc(m.url)}" style="width:36px;height:36px;object-fit:cover;border-radius:6px;">` : ''}
								<div class="text-truncate">
									<a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer" class="small fw-semibold text-truncate d-block">${esc(m.name)}</a>
									${m.photo_caption ? `<span class="text-muted" style="font-size:0.72rem;">${esc(m.photo_caption)}</span>` : ''}
								</div>
							</div>
							<button type="button" class="btn btn-sm btn-outline-danger btn-del-media" data-media-id="${Number(m.id)}"><i data-lucide="trash-2" class="eemts-icon-xs"></i></button>
						</div>
					`).join('');
					const mList = Array.isArray(st.media_files) ? st.media_files : [];
					const coverMedia = mList.find((m) => Number(m.is_cover) === 1) || mList[0] || null;
					const coverIsVid = coverMedia && (String(coverMedia.mime_type || '').startsWith('video/') || /\.(mp4|mov|webm)(\?|$)/i.test(String(coverMedia.url || '')));
					const visualPreviewHtml = coverMedia
						? (coverIsVid
							? `<div class="eemts-gov-story-img"><video src="${esc(coverMedia.url)}" controls preload="metadata" playsinline style="width:100%;height:100%;object-fit:cover;background:#0f172a;"></video></div>`
							: `<div class="eemts-gov-story-img"><img src="${esc(coverMedia.url)}" alt="${esc(st.story_title || arch.title)}" loading="lazy"></div>`)
						: (st.drive_folder_url && st.drive_folder_url.indexOf('/folders/') !== -1
							? `<div class="border-bottom"><iframe src="https://drive.google.com/embeddedfolderview?id=${encodeURIComponent((st.drive_folder_url.match(/\/folders\/([a-zA-Z0-9_-]+)/) || [])[1] || '')}#grid" style="width:100%;height:210px;border:0;display:block;" loading="lazy" title="Google Drive Story Folder"></iframe></div>`
							: '');
					return `
						<article class="eemts-gov-story-card mb-3 overflow-hidden p-0">
							${visualPreviewHtml}
							<div class="eemts-gov-story-body">
								<div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
									<div class="d-flex flex-wrap align-items-center gap-2">
										<span class="eemts-badge-green">Story ${String(st.story_number).padStart(2, '0')}</span>
										<span class="eemts-soft-badge">${esc(arch.title)}</span>
										${consentBadgeHtml(st.consent_status, st.consent_notes)}
									</div>
									<div class="d-flex flex-wrap align-items-center gap-1">
										${st.drive_folder_url ? `<a href="${esc(st.drive_folder_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm eemts-btn-light-blue py-1 px-2 fw-semibold d-inline-flex align-items-center gap-1" style="font-size:0.75rem;"><i data-lucide="folder-open" class="eemts-icon-xs"></i><span>Drive</span></a><button type="button" class="btn btn-sm eemts-btn-outline py-1 px-2 fw-semibold d-inline-flex align-items-center gap-1 btn-sync-story-drive" style="font-size:0.75rem;"><i data-lucide="refresh-cw" class="eemts-icon-xs"></i><span>Sync</span></button>` : ''}
										<button type="button" class="btn btn-sm eemts-btn-outline py-1 px-2 btn-toggle-edit" data-idx="${idx}">Edit</button>
									</div>
								</div>
								<h6 class="eemts-card-title mb-2">${esc(st.story_title || parentMeta.host || arch.title)}</h6>
								${st.direct_quote ? `<blockquote class="eemts-gov-quote mb-2">&ldquo;${esc(st.direct_quote)}&rdquo;</blockquote>` : ''}
								${st.caption ? `<p class="eemts-gov-story-excerpt mb-0" style="white-space:pre-line;">${esc(st.caption)}</p>` : ''}
							</div>
						</article>
						<div class="eemts-card p-3 mb-2 d-none" id="story-editor-${idx}">
							<div class="row g-2 mb-2">
								<div class="col-md-6">
									<label class="form-label small fw-bold mb-1">Story Headline</label>
									<input type="text" class="form-control eemts-studio-input story-edit-title" data-story-id="${Number(st.story_id)}">
								</div>
								<div class="col-md-6">
									<label class="form-label small fw-bold mb-1">Pull-Quote (Optional)</label>
									<input type="text" class="form-control eemts-studio-input story-edit-quote" data-story-id="${Number(st.story_id)}">
								</div>
							</div>
							<label class="form-label small fw-bold mb-1">Authentic Story Testimony</label>
							<textarea class="form-control mb-2 story-caption-input" data-story-id="${Number(st.story_id)}" rows="3"></textarea>
							<div class="row g-2 mb-2">
								<div class="col-md-5">
									<label class="form-label small fw-bold mb-1">Photo/Video &amp; Name Permission</label>
									<select class="form-select eemts-studio-select story-edit-consent" data-story-id="${Number(st.story_id)}">
										<option value="yes">Yes — Permission Granted</option>
										<option value="no">No — Keep Private / Internal Only</option>
										<option value="context">Conditional — Specific Context</option>
									</select>
								</div>
								<div class="col-md-7">
									<label class="form-label small fw-bold mb-1">Permission Context / Notes</label>
									<input type="text" class="form-control eemts-studio-input story-edit-consent-notes" data-story-id="${Number(st.story_id)}" placeholder="Optional details or conditions for sharing...">
								</div>
							</div>
							<div>${mediaHtml}</div>
						</div>
					`;
				}).join('')}
			</div>
		` : '';

		// Studio State for New Story
		let selectedArchetypeKey = archetypes[0].key;
		let selectedSubjectRole = subjectRoles[0].key;
		let selectedConsent = '';
		let freeWriteMode = false;
		let beatValues = {};
		// Set once the draft saver below is defined; beat inputs are rendered before it.
		let saveDraftSoon = () => {};
		let selectedPhotos = []; // [{ file, url, caption, isCover }]
		let selectedVideos = [];
		const hasSpeech = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

		const wizardHtml = `
			<div id="sb-wizard-root" style="${loadedStories.length > 0 ? 'display:none;' : ''}">
				<div class="eemts-studio-authentic-banner mb-3">
					<i data-lucide="heart-handshake" class="eemts-icon-sm flex-shrink-0"></i>
					<div>
						<strong>Write in your own voice — no AI needed.</strong> Every encounter is unique; share honestly in your own words what God did in the field.
					</div>
				</div>

				<div class="eemts-wizard-steps mb-3">
					<button type="button" class="eemts-wstep is-active" id="sb-step-pill-1" data-step="1"><span>1</span> Story Type &amp; Who</button>
					<button type="button" class="eemts-wstep" id="sb-step-pill-2" data-step="2"><span>2</span> Tell the Story</button>
					<button type="button" class="eemts-wstep" id="sb-step-pill-3" data-step="3"><span>3</span> Media &amp; Permission</button>
				</div>

				<div class="row g-4">
					<!-- LEFT PANE: GUIDED INTERACTIVE BEATS -->
					<div class="col-lg-7">
						<!-- STEP 1: ARCHETYPE & SUBJECT ROLE -->
						<div id="sb-step-pane-1" class="eemts-studio-pane">
							<div class="d-flex align-items-center justify-content-between mb-2">
								<h6 class="fw-bold eemts-text-blue mb-0">What kind of ${activeType === 'implementation' ? 'Implementation' : 'Workshop'} story is Story ${String(nextStoryNum).padStart(2, '0')}?</h6>
								<span class="small text-muted">Pick freely — duplicates allowed</span>
							</div>
							<div class="eemts-arch-grid mb-3" id="sb-arch-grid">
								${archetypes.map((a, idx) => `
									<button type="button" class="eemts-arch-card ${idx === 0 ? 'is-selected' : ''}" data-arch="${a.key}">
										<div class="eemts-arch-icon"><i data-lucide="${a.icon}" class="eemts-icon-sm"></i></div>
										<div class="text-start">
											<div class="eemts-arch-title">${esc(a.title)}</div>
											<div class="eemts-arch-sub">${esc(a.short)}</div>
										</div>
									</button>
								`).join('')}
							</div>

							<label class="form-label small fw-bold text-dark mb-2">Who is at the center of this story?</label>
							<div class="d-flex flex-wrap gap-2 mb-3" id="sb-role-chips">
								${subjectRoles.map((r, idx) => `
									<button type="button" class="eemts-role-chip ${idx === 0 ? 'is-selected' : ''}" data-role="${r.key}">${esc(r.label)}</button>
								`).join('')}
							</div>

							<div class="mb-2">
								<label class="form-label small fw-bold mb-1">Short Story Headline <span class="text-muted fw-normal">(optional)</span></label>
								<input type="text" class="form-control eemts-studio-input" id="sb-title-input" placeholder="e.g. From Quiet Usher to Bold Witness on Day 2">
							</div>
						</div>

						<!-- STEP 2: GUIDED BEATS / VISUAL MULTIPLICATION CHAIN / FREE-WRITE -->
						<div id="sb-step-pane-2" class="eemts-studio-pane" style="display:none;">
							<div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
								<h6 class="fw-bold eemts-text-blue mb-0" id="sb-beats-heading">Walk Through What Happened</h6>
								<div class="d-flex align-items-center gap-2">
									<button type="button" class="btn btn-sm eemts-btn-outline" id="sb-toggle-example-btn">
										<i data-lucide="eye" class="eemts-icon-xs"></i> See Vivid Example
									</button>
									<button type="button" class="btn btn-sm eemts-btn-outline" id="sb-toggle-freewrite-btn">
										Free-Write Mode
									</button>
								</div>
							</div>

							<div id="sb-example-drawer" class="eemts-example-drawer mb-3" style="display:none;"></div>

							<div id="sb-beats-container"></div>

							<div class="eemts-quote-field-box mt-3">
								<label class="form-label small fw-bold mb-1 d-flex align-items-center justify-content-between">
									<span><i data-lucide="quote" class="eemts-icon-xs me-1"></i> Memorable Quote They Spoke <span class="text-muted fw-normal">(Optional — makes stories shine)</span></span>
									${hasSpeech ? '<button type="button" class="eemts-mic-btn" id="sb-mic-quote" title="Dictate quote"><i data-lucide="mic" class="eemts-icon-xs"></i></button>' : ''}
								</label>
								<input type="text" class="form-control eemts-studio-input" id="sb-quote-input" placeholder="Exact sentence someone shared in their own words...">
							</div>

							<div class="mt-3">
								<div class="d-flex align-items-center justify-content-between mb-1">
									<label class="form-label small fw-bold mb-0">Full Editable Story <span class="text-danger">*</span> <span class="text-muted fw-normal">(auto-weaves from your beats above, or edit directly)</span></label>
									${hasSpeech ? '<button type="button" class="eemts-mic-btn" id="sb-mic-caption" title="Dictate full story"><i data-lucide="mic" class="eemts-icon-xs"></i></button>' : ''}
								</div>
								<textarea class="form-control" id="sb-caption-input" rows="5" placeholder="Share what happened in your own authentic words (min. ${minWords} words)..."></textarea>
							</div>
						</div>

						<!-- STEP 3: PHOTOS, VIDEO & 3-OPTION CONSENT -->
						<div id="sb-step-pane-3" class="eemts-studio-pane" style="display:none;">
							<div class="eemts-shot-tip-box mb-3" id="sb-shot-tip-box"></div>

							<div class="mb-3">
								<div class="d-flex justify-content-between align-items-center mb-1">
									<label class="form-label small fw-bold mb-0">Photos / Pictures <span class="text-danger">*</span></label>
									<span class="eemts-soft-badge" id="sb-photo-size">0 photos selected</span>
								</div>
								<p class="small text-muted mb-2">At least <strong>1 photo</strong> is required. Photos auto-compress for low-internet connections. Pick a Cover Photo and add optional 1-line captions below.</p>
								<input type="file" class="form-control eemts-studio-input mb-2" id="sb-photo-input" multiple accept="image/jpeg,image/png,image/webp,image/gif">
								<div id="sb-photo-previews" class="d-flex flex-column gap-2 mt-2"></div>
							</div>

							<div class="mb-3">
								<div class="d-flex justify-content-between align-items-center mb-1">
									<label class="form-label small fw-bold mb-0">Video Testimony <span class="eemts-badge-gray">Optional</span></label>
									<span class="eemts-soft-badge" id="sb-video-size">0.00 / ${maxMb} MB</span>
								</div>
								<input type="file" class="form-control eemts-studio-input" id="sb-video-input" multiple accept="video/mp4,video/quicktime,video/webm">
								<div class="small text-muted mt-1">Keep clips short (30–60 sec) for smooth uploads on mobile data.</div>
							</div>

							<!-- AMENDED 3-OPTION CHILD SAFEGUARDING & PHOTO/VIDEO/NAME PERMISSION -->
							<div class="eemts-consent-box p-3">
								<div class="fw-bold small text-dark mb-1">
									<i data-lucide="shield-check" class="eemts-icon-xs me-1 eemts-text-blue"></i>
									Photo, Video &amp; Name Permission / Child Safeguarding <span class="text-danger">*</span>
								</div>
								<p class="small text-muted mb-2">Confirm whether permission has been obtained to share the photo/video and/or name of the person(s) featured (including parent/guardian consent if a child is pictured):</p>
								<div class="eemts-consent-options">
									<label class="eemts-consent-card" data-consent-opt="yes">
										<input type="radio" name="sbConsentStatus" value="yes" class="form-check-input mt-0">
										<div>
											<div class="fw-bold small text-dark">Yes — Permission Granted</div>
											<div class="text-muted" style="font-size:0.75rem;">Consent was given to share the photo/video and/or name in ministry stories.</div>
										</div>
									</label>
									<label class="eemts-consent-card" data-consent-opt="no">
										<input type="radio" name="sbConsentStatus" value="no" class="form-check-input mt-0">
										<div>
											<div class="fw-bold small text-dark">No — Keep Private / Internal Only</div>
											<div class="text-muted" style="font-size:0.75rem;">Do not publish identifiable photos, video, or names externally (internal reporting/prayer only).</div>
										</div>
									</label>
									<label class="eemts-consent-card" data-consent-opt="context">
										<input type="radio" name="sbConsentStatus" value="context" class="form-check-input mt-0">
										<div>
											<div class="fw-bold small text-dark">Conditional — Add Permission Context</div>
											<div class="text-muted" style="font-size:0.75rem;">Specify exact sharing conditions (e.g. group photo okay without child’s name, initials only, or internal church newsletter only).</div>
										</div>
									</label>
								</div>
								<div id="sb-consent-notes-wrap" class="mt-2" style="display:none;">
									<label class="form-label small fw-bold mb-1">Permission Context / Details <span class="text-danger">*</span></label>
									<textarea class="form-control eemts-studio-input" id="sb-consent-notes" rows="2" placeholder="Explain clearly what permission covers (e.g. 'Mother approved photo and first name only' or 'Approved for internal prayer letter, not social media')..."></textarea>
								</div>
							</div>
						</div>

						<div class="d-flex justify-content-between align-items-center mt-3 pt-2 border-top">
							<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="sb-btn-prev" style="display:none;"><i data-lucide="chevron-left" class="eemts-icon-xs me-1"></i>Previous Step</button>
							<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold ms-auto" id="sb-btn-next">Next Step <i data-lucide="chevron-right" class="eemts-icon-xs ms-1"></i></button>
						</div>
					</div>

					<!-- RIGHT PANE: LIVE STORY CARD & VITALITY METER -->
					<div class="col-lg-5">
						<div class="eemts-live-story-card" id="sb-live-card">
							<div class="d-flex align-items-center justify-content-between mb-2">
								<span class="eemts-section-eyebrow">LIVE STORY PREVIEW</span>
								<span class="eemts-soft-badge" id="sb-word-badge">0 / ${minWords} words</span>
							</div>
							<div class="d-flex flex-wrap gap-1 mb-2" id="sb-live-badges"></div>
							<h6 class="fw-bold text-dark mb-2" id="sb-live-title">Your EE Story Preview</h6>
							<div id="sb-live-chain" class="mb-2" style="display:none;"></div>
							<div id="sb-live-quote" class="eemts-reader-quote mb-2" style="display:none;"></div>
							<div id="sb-live-text" class="eemts-live-story-text mb-3">
								<span class="text-muted fst-italic">As you answer the guided beats on the left, your authentic testimony comes to life here.</span>
							</div>

							<div class="eemts-vitality-box">
								<div class="d-flex align-items-center justify-content-between mb-2">
									<span class="small fw-bold text-dark">Story Vitality</span>
									<span class="small fw-semibold eemts-text-blue" id="sb-vitality-label">Getting started</span>
								</div>
								<div class="eemts-vitality-grid" id="sb-vitality-grid">
									<span class="eemts-vpill" id="sb-v-human">Human Focus</span>
									<span class="eemts-vpill" id="sb-v-arc">Before &rarr; After</span>
									<span class="eemts-vpill" id="sb-v-detail">Field Depth</span>
									<span class="eemts-vpill" id="sb-v-voice">Authentic Voice</span>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		`;

		bodyEl.innerHTML = existingHtml + wizardHtml;

		// Populate existing story editors cleanly
		loadedStories.forEach((st) => {
			const sid = Number(st.story_id);
			const ta = bodyEl.querySelector(`.story-caption-input[data-story-id="${sid}"]`);
			const ti = bodyEl.querySelector(`.story-edit-title[data-story-id="${sid}"]`);
			const qi = bodyEl.querySelector(`.story-edit-quote[data-story-id="${sid}"]`);
			const cs = bodyEl.querySelector(`.story-edit-consent[data-story-id="${sid}"]`);
			const cn = bodyEl.querySelector(`.story-edit-consent-notes[data-story-id="${sid}"]`);
			if (ta) ta.value = st.caption || '';
			if (ti) ti.value = st.story_title || '';
			if (qi) qi.value = st.direct_quote || '';
			if (cs) cs.value = ['yes', 'no', 'context'].includes(st.consent_status) ? st.consent_status : 'yes';
			if (cn) cn.value = st.consent_notes || '';
		});

		const setStudioStep = (step) => {
			currentStep = Math.max(1, Math.min(3, step));
			[1, 2, 3].forEach((n) => {
				const pane = document.getElementById(`sb-step-pane-${n}`);
				const pill = document.getElementById(`sb-step-pill-${n}`);
				if (pane) pane.style.display = n === currentStep ? 'block' : 'none';
				if (pill) {
					pill.classList.toggle('is-active', n === currentStep);
					pill.classList.toggle('is-done', n < currentStep);
				}
			});
			const prevBtn = document.getElementById('sb-btn-prev');
			const nextBtn = document.getElementById('sb-btn-next');
			if (prevBtn) prevBtn.style.display = currentStep > 1 ? 'inline-flex' : 'none';
			if (nextBtn) nextBtn.style.display = currentStep < 3 ? 'inline-flex' : 'none';
			const wizardVisible = document.getElementById('sb-wizard-root')?.style.display !== 'none';
			if (saveBtn) {
				saveBtn.style.display = (!wizardVisible || currentStep === 3) ? 'inline-flex' : 'none';
			}
		};

		const weaveFromBeats = () => {
			if (freeWriteMode) return;
			const arch = findArchetype(activeType, selectedArchetypeKey);
			const parts = arch.beats
				.map((b) => String(beatValues[b.key] || '').trim())
				.filter(Boolean);
			const capEl = document.getElementById('sb-caption-input');
			if (capEl && parts.length > 0) {
				capEl.value = parts.join('\n\n');
			}
		};

		const updateLivePreview = () => {
			const arch = findArchetype(activeType, selectedArchetypeKey);
			const roleObj = subjectRoles.find((r) => r.key === selectedSubjectRole) || subjectRoles[0];
			const titleVal = (document.getElementById('sb-title-input')?.value || '').trim();
			const quoteVal = (document.getElementById('sb-quote-input')?.value || '').trim();
			const capVal = (document.getElementById('sb-caption-input')?.value || '').trim();

			const badgesEl = document.getElementById('sb-live-badges');
			if (badgesEl) {
				badgesEl.innerHTML = `
					<span class="${activeType === 'implementation' ? 'eemts-badge-green' : 'eemts-badge-blue'}">${activeType === 'implementation' ? 'Implementation' : 'Workshop'}</span>
					<span class="eemts-soft-badge">${esc(arch.title)}</span>
					<span class="eemts-soft-badge">${esc(roleObj.label)}</span>
				`;
			}
			const titleElLive = document.getElementById('sb-live-title');
			if (titleElLive) titleElLive.textContent = titleVal || `${arch.title} — Story ${String(nextStoryNum).padStart(2, '0')}`;

			const chainWrap = document.getElementById('sb-live-chain');
			if (chainWrap) {
				if (arch.isMultiplication) {
					const chainArr = [beatValues.gen1 || '', beatValues.gen2 || '', beatValues.gen3 || '', beatValues.gen4 || ''];
					chainWrap.innerHTML = renderMultiplicationChainVisual(chainArr);
					chainWrap.style.display = 'block';
				} else {
					chainWrap.style.display = 'none';
				}
			}

			const qWrap = document.getElementById('sb-live-quote');
			if (qWrap) {
				if (quoteVal) {
					qWrap.innerHTML = `&ldquo;${esc(quoteVal)}&rdquo;`;
					qWrap.style.display = 'block';
				} else {
					qWrap.style.display = 'none';
				}
			}

			const txtWrap = document.getElementById('sb-live-text');
			if (txtWrap) {
				txtWrap.innerHTML = capVal
					? esc(capVal).replace(/\n/g, '<br>')
					: '<span class="text-muted fst-italic">As you answer the guided beats on the left, your authentic testimony comes to life here.</span>';
			}

			const vit = evaluateVitality({
				caption: capVal,
				quote: quoteVal,
				beats: arch.isMultiplication ? { chain: [beatValues.gen1, beatValues.gen2, beatValues.gen3, beatValues.gen4] } : beatValues,
				isMult: Boolean(arch.isMultiplication),
				minWords,
			});

			const wb = document.getElementById('sb-word-badge');
			if (wb) {
				wb.textContent = `${vit.words} / ${minWords} words`;
				wb.className = vit.words >= minWords ? 'eemts-badge-green' : 'eemts-badge-gold';
			}
			document.getElementById('sb-v-human')?.classList.toggle('is-lit', vit.hasHuman);
			document.getElementById('sb-v-arc')?.classList.toggle('is-lit', vit.hasArc);
			document.getElementById('sb-v-detail')?.classList.toggle('is-lit', vit.hasDetail);
			document.getElementById('sb-v-voice')?.classList.toggle('is-lit', vit.hasVoice);
			const vl = document.getElementById('sb-vitality-label');
			if (vl) {
				const labels = ['Getting started', 'Taking shape', 'Growing vivid', 'Strong testimony', 'Publication ready'];
				vl.textContent = labels[vit.score] || 'Getting started';
			}
		};

		const renderBeatsForArchetype = () => {
			const arch = findArchetype(activeType, selectedArchetypeKey);
			const headEl = document.getElementById('sb-beats-heading');
			if (headEl) headEl.textContent = arch.isMultiplication ? 'Build the 2 Timothy 2:2 Multiplication Chain' : arch.title;

			const exEl = document.getElementById('sb-example-drawer');
			if (exEl) {
				exEl.innerHTML = `
					<div class="small fw-bold eemts-text-blue mb-2">How to bring a “${esc(arch.title)}” story to life:</div>
					<div class="eemts-ex-dry mb-2"><span class="eemts-coach-badge-avoid">DRY REPORT</span> <span>${esc(arch.dryExample)}</span></div>
					<div class="eemts-ex-vivid"><span class="eemts-coach-badge-do">LIVING STORY</span> <span>${esc(arch.vividExample)}</span></div>
				`;
			}

			const tipEl = document.getElementById('sb-shot-tip-box');
			if (tipEl) {
				tipEl.innerHTML = `<i data-lucide="camera" class="eemts-icon-sm flex-shrink-0 eemts-text-blue"></i> <div><strong>Photo Idea for ${esc(arch.title)}:</strong> ${esc(arch.shotTip)}</div>`;
			}

			const beatsWrap = document.getElementById('sb-beats-container');
			if (!beatsWrap) return;
			if (freeWriteMode) {
				beatsWrap.style.display = 'none';
			} else {
				beatsWrap.style.display = 'block';
				beatsWrap.innerHTML = arch.beats.map((b, idx) => `
					<div class="eemts-beat-card mb-2 ${arch.isMultiplication ? 'is-mult-beat' : ''}">
						<div class="d-flex align-items-center justify-content-between mb-1">
							<label class="form-label small fw-bold mb-0">${esc(b.label)}</label>
							${hasSpeech ? `<button type="button" class="eemts-mic-btn sb-beat-mic" data-beat-key="${b.key}" title="Speak your answer"><i data-lucide="mic" class="eemts-icon-xs"></i></button>` : ''}
						</div>
						<textarea class="form-control eemts-beat-textarea sb-beat-input" data-beat-key="${b.key}" rows="3" placeholder="${esc(b.placeholder)}"></textarea>
					</div>
				`).join('');

				beatsWrap.querySelectorAll('.sb-beat-input').forEach((ta) => {
					const k = ta.getAttribute('data-beat-key');
					ta.value = beatValues[k] || '';
					ta.addEventListener('input', () => {
						ta.style.height = 'auto';
						ta.style.height = `${Math.max(84, ta.scrollHeight)}px`;
						beatValues[k] = ta.value;
						weaveFromBeats();
						updateLivePreview();
						saveDraftSoon();
					});
				});
				beatsWrap.querySelectorAll('.sb-beat-mic').forEach((mb) => {
					mb.addEventListener('click', () => {
						const k = mb.getAttribute('data-beat-key');
						const ta = beatsWrap.querySelector(`.sb-beat-input[data-beat-key="${k}"]`);
						startVoiceDictation(ta, mb);
					});
				});
			}

			updateLivePreview();
			if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
		};

		const revokePhotoUrls = (list) => {
			(list || []).forEach((p) => {
				try { if (p && p.url) URL.revokeObjectURL(p.url); } catch (e) {}
			});
		};

		const renderPhotoPreviewList = () => {
			const prev = document.getElementById('sb-photo-previews');
			const badge = document.getElementById('sb-photo-size');
			if (badge) badge.textContent = `${selectedPhotos.length} photo(s) selected`;
			if (!prev) return;
			prev.innerHTML = selectedPhotos.map((p, idx) => `
				<div class="eemts-photo-upload-row">
					<img src="${p.url}" alt="Selected photo ${idx + 1}">
					<div class="flex-grow-1">
						<div class="d-flex align-items-center justify-content-between gap-2 mb-1">
							<span class="small fw-semibold text-truncate" style="max-width:165px;">${esc(p.file.name)}</span>
							<div class="d-flex align-items-center gap-1">
								<button type="button" class="btn btn-sm ${p.isCover ? 'eemts-btn-primary' : 'eemts-btn-outline'} py-0 px-2 sb-set-cover" data-idx="${idx}" style="font-size:0.71rem;">
									${p.isCover ? 'Cover' : 'Set Cover'}
								</button>
								<button type="button" class="btn btn-sm btn-outline-danger py-0 px-1 sb-rem-photo" data-idx="${idx}" title="Remove photo" style="font-size:0.71rem;">&times;</button>
							</div>
						</div>
						<input type="text" class="form-control eemts-studio-input sb-photo-cap-inp" data-idx="${idx}" value="${esc(p.caption || '')}" placeholder="Optional 1-line photo caption (who/what is in this photo)...">
					</div>
				</div>
			`).join('');
			prev.querySelectorAll('.sb-set-cover').forEach((b) => {
				b.addEventListener('click', () => {
					const i = Number(b.getAttribute('data-idx'));
					selectedPhotos.forEach((p, idx) => { p.isCover = (idx === i); });
					renderPhotoPreviewList();
				});
			});
			prev.querySelectorAll('.sb-rem-photo').forEach((b) => {
				b.addEventListener('click', () => {
					const i = Number(b.getAttribute('data-idx'));
					const removed = selectedPhotos.splice(i, 1);
					revokePhotoUrls(removed);
					if (selectedPhotos.length && !selectedPhotos.some((p) => p.isCover)) {
						selectedPhotos[0].isCover = true;
					}
					renderPhotoPreviewList();
				});
			});
			prev.querySelectorAll('.sb-photo-cap-inp').forEach((inp) => {
				inp.addEventListener('input', () => {
					const i = Number(inp.getAttribute('data-idx'));
					if (selectedPhotos[i]) selectedPhotos[i].caption = inp.value;
				});
			});
		};

		// Bind existing stories controls
		bodyEl.querySelectorAll('.btn-toggle-edit').forEach((btn) => {
			btn.addEventListener('click', () => {
				const box = document.getElementById(`story-editor-${btn.getAttribute('data-idx')}`);
				if (box) box.classList.toggle('d-none');
			});
		});

		bodyEl.querySelectorAll('.btn-del-media').forEach((btn) => {
			btn.addEventListener('click', async () => {
				const mid = btn.getAttribute('data-media-id');
				const ok = await window.EEMTS_UI.confirmDialog('Delete Media File', 'Remove this file from local storage and Drive backup?', 'Delete', true);
				if (!ok) return;
				try {
					await resolvedDeleteMediaFn(mid);
					storyCache.delete(`${activeType}:${activeCode}`);
					document.getElementById(`media-row-${mid}`)?.remove();
					window.EEMTS_UI.toast('Media file removed.', 'success');
				} catch (err) {
					window.EEMTS_UI.toast(err.message || 'Unable to delete media file.', 'danger');
				}
			});
		});

		const draftKey = `story_${activeType}_${activeCode}`;
		let draftTimer = null;
		const persistStudioDraft = () => {
			if (!window.EEMTS_Offline || typeof window.EEMTS_Offline.saveStoryDraft !== 'function') return;
			clearTimeout(draftTimer);
			draftTimer = setTimeout(() => {
				const titleVal = (document.getElementById('sb-title-input')?.value || '').trim();
				const quoteVal = (document.getElementById('sb-quote-input')?.value || '').trim();
				const captionVal = (document.getElementById('sb-caption-input')?.value || '').trim();
				if (!titleVal && !quoteVal && !captionVal) return;
				window.EEMTS_Offline.saveStoryDraft(draftKey, {
					title: titleVal,
					quote: quoteVal,
					caption: captionVal,
					archetype: selectedArchetypeKey,
					role: selectedSubjectRole,
					beats: beatValues,
				});
			}, 1200);
		};
		saveDraftSoon = persistStudioDraft;
		['sb-title-input', 'sb-quote-input', 'sb-caption-input'].forEach((id) => {
			document.getElementById(id)?.addEventListener('input', persistStudioDraft);
		});
		if (window.EEMTS_Offline && typeof window.EEMTS_Offline.loadStoryDraft === 'function') {
			window.EEMTS_Offline.loadStoryDraft(draftKey).then((savedDraft) => {
				if (!savedDraft || !savedDraft.caption) return;
				const tEl = document.getElementById('sb-title-input');
				const qEl = document.getElementById('sb-quote-input');
				const cEl = document.getElementById('sb-caption-input');
				if (tEl && !tEl.value && savedDraft.title) tEl.value = savedDraft.title;
				if (qEl && !qEl.value && savedDraft.quote) qEl.value = savedDraft.quote;
				if (cEl && !cEl.value && savedDraft.caption) {
					if (savedDraft.archetype && archetypes.some((a) => a.key === savedDraft.archetype)) {
						selectedArchetypeKey = savedDraft.archetype;
						bodyEl.querySelectorAll('#sb-arch-grid .eemts-arch-card').forEach((c) => c.classList.toggle('is-selected', c.getAttribute('data-arch') === selectedArchetypeKey));
					}
					if (savedDraft.role && subjectRoles.some((r) => r.key === savedDraft.role)) {
						selectedSubjectRole = savedDraft.role;
						bodyEl.querySelectorAll('#sb-role-chips .eemts-role-chip').forEach((c) => c.classList.toggle('is-selected', c.getAttribute('data-role') === selectedSubjectRole));
					}
					if (savedDraft.beats && typeof savedDraft.beats === 'object') {
						beatValues = Object.assign({}, savedDraft.beats);
						renderBeatsForArchetype();
					}
					cEl.value = savedDraft.caption;
					cEl.dispatchEvent(new Event('input'));
					window.EEMTS_UI?.toast('Restored your unsaved local story draft.', 'info');
				}
			}).catch(() => {});
		}

		document.getElementById('sb-launch-new-wizard')?.addEventListener('click', () => {
			const root = document.getElementById('sb-wizard-root');
			if (root) root.style.display = 'block';
			setStudioStep(1);
			renderBeatsForArchetype();
		});

		// Bind Step 1 Archetype & Role selection
		bodyEl.querySelectorAll('#sb-arch-grid .eemts-arch-card').forEach((card) => {
			card.addEventListener('click', () => {
				selectedArchetypeKey = card.getAttribute('data-arch') || archetypes[0].key;
				bodyEl.querySelectorAll('#sb-arch-grid .eemts-arch-card').forEach((c) => c.classList.toggle('is-selected', c === card));
				renderBeatsForArchetype();
			});
		});
		bodyEl.querySelectorAll('#sb-role-chips .eemts-role-chip').forEach((chip) => {
			chip.addEventListener('click', () => {
				selectedSubjectRole = chip.getAttribute('data-role') || subjectRoles[0].key;
				bodyEl.querySelectorAll('#sb-role-chips .eemts-role-chip').forEach((c) => c.classList.toggle('is-selected', c === chip));
				updateLivePreview();
			});
		});

		document.getElementById('sb-title-input')?.addEventListener('input', updateLivePreview);
		document.getElementById('sb-quote-input')?.addEventListener('input', updateLivePreview);
		document.getElementById('sb-caption-input')?.addEventListener('input', updateLivePreview);
		document.getElementById('sb-mic-quote')?.addEventListener('click', (e) => startVoiceDictation(document.getElementById('sb-quote-input'), e.currentTarget));
		document.getElementById('sb-mic-caption')?.addEventListener('click', (e) => startVoiceDictation(document.getElementById('sb-caption-input'), e.currentTarget));

		document.getElementById('sb-toggle-example-btn')?.addEventListener('click', () => {
			const dr = document.getElementById('sb-example-drawer');
			if (dr) dr.style.display = dr.style.display === 'none' ? 'block' : 'none';
		});

		document.getElementById('sb-toggle-freewrite-btn')?.addEventListener('click', (e) => {
			freeWriteMode = !freeWriteMode;
			e.currentTarget.textContent = freeWriteMode ? 'Show Guided Beats' : 'Free-Write Mode';
			renderBeatsForArchetype();
		});

		// Bind Step 3 Media & 3-Option Consent
		document.getElementById('sb-photo-input')?.addEventListener('change', (e) => {
			revokePhotoUrls(selectedPhotos);
			const files = Array.from(e.target.files || []);
			selectedPhotos = files.map((f, idx) => ({
				file: f,
				url: URL.createObjectURL(f),
				caption: '',
				isCover: idx === 0,
			}));
			renderPhotoPreviewList();
		});

		document.getElementById('sb-video-input')?.addEventListener('change', (e) => {
			selectedVideos = Array.from(e.target.files || []);
			const bytes = selectedVideos.reduce((s, f) => s + (f.size || 0), 0);
			const badge = document.getElementById('sb-video-size');
			if (badge) {
				const over = bytes > maxMb * 1024 * 1024;
				badge.textContent = `${formatMb(bytes)} / ${maxMb} MB`;
				badge.className = over ? 'eemts-badge-red' : 'eemts-soft-badge';
			}
		});

		bodyEl.querySelectorAll('input[name="sbConsentStatus"]').forEach((rad) => {
			rad.addEventListener('change', () => {
				selectedConsent = rad.value;
				bodyEl.querySelectorAll('.eemts-consent-card').forEach((lbl) => {
					lbl.classList.toggle('is-selected', lbl.getAttribute('data-consent-opt') === selectedConsent);
				});
				const notesWrap = document.getElementById('sb-consent-notes-wrap');
				if (notesWrap) notesWrap.style.display = selectedConsent === 'context' ? 'block' : 'none';
			});
		});

		const validateStudioStep = (step) => {
			if (step === 2) {
				const txt = (document.getElementById('sb-caption-input')?.value || '').trim();
				if (!txt || countWords(txt) < minWords) {
					window.EEMTS_UI.toast(`Please share at least ${minWords} words in your own authentic voice before moving on.`, 'warning');
					document.getElementById('sb-caption-input')?.focus();
					return false;
				}
			}
			if (step === 3) {
				if (selectedPhotos.length === 0) {
					window.EEMTS_UI.toast('Please select at least 1 photo for this story.', 'warning');
					document.getElementById('sb-photo-input')?.focus();
					return false;
				}
				if (!selectedConsent) {
					window.EEMTS_UI.toast('Please select a Photo/Video & Name Permission option (Yes, No, or Conditional Context).', 'warning');
					return false;
				}
				if (selectedConsent === 'context' && !(document.getElementById('sb-consent-notes')?.value || '').trim()) {
					window.EEMTS_UI.toast('Please enter the permission context / conditions before saving.', 'warning');
					document.getElementById('sb-consent-notes')?.focus();
					return false;
				}
			}
			return true;
		};

		document.getElementById('sb-btn-prev')?.addEventListener('click', () => setStudioStep(currentStep - 1));
		document.getElementById('sb-btn-next')?.addEventListener('click', () => {
			if (validateStudioStep(currentStep)) setStudioStep(currentStep + 1);
		});
		bodyEl.querySelectorAll('.eemts-wstep').forEach((pill) => {
			pill.addEventListener('click', () => {
				const target = Number(pill.getAttribute('data-step')) || 1;
				if (target > currentStep && !validateStudioStep(currentStep)) return;
				setStudioStep(target);
			});
		});

		// Initialize view state
		renderBeatsForArchetype();
		setStudioStep(1);
		if (loadedStories.length > 0 && saveBtn) saveBtn.style.display = 'inline-flex';
		if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();

		saveBtn.onclick = async () => {
			const bundles = [];

			// 1. Collect updates to existing stories
			for (const st of loadedStories) {
				const sid = Number(st.story_id);
				const ta = bodyEl.querySelector(`.story-caption-input[data-story-id="${sid}"]`);
				const ti = bodyEl.querySelector(`.story-edit-title[data-story-id="${sid}"]`);
				const qi = bodyEl.querySelector(`.story-edit-quote[data-story-id="${sid}"]`);
				const cs = bodyEl.querySelector(`.story-edit-consent[data-story-id="${sid}"]`);
				const cn = bodyEl.querySelector(`.story-edit-consent-notes[data-story-id="${sid}"]`);
				const cVal = cs ? cs.value : (st.consent_status || 'yes');
				const cNotes = cn ? cn.value.trim() : (st.consent_notes || '');
				if (cVal === 'context' && !cNotes) {
					window.EEMTS_UI.toast(`Story ${String(st.story_number).padStart(2, '0')}: Please enter permission context notes when Conditional is selected.`, 'warning');
					return;
				}
				const editedCap = ta ? ta.value.trim() : (st.caption || '');
				if (!editedCap) {
					window.EEMTS_UI.toast(`Story ${String(st.story_number).padStart(2, '0')}: Story testimony cannot be empty.`, 'warning');
					return;
				}
				bundles.push({
					story_id: st.story_id,
					story_number: st.story_number,
					story_type: st.story_type || '',
					subject_role: st.subject_role || '',
					story_title: ti ? ti.value.trim() : (st.story_title || ''),
					direct_quote: qi ? qi.value.trim() : (st.direct_quote || ''),
					caption: ta ? ta.value.trim() : (st.caption || ''),
					consent_status: cVal,
					consent_notes: cNotes,
					safeguarding_confirmed: true,
					files: [],
				});
			}

			// 2. Collect new EE Story Studio entry if wizard is open
			const wizardVisible = document.getElementById('sb-wizard-root')?.style.display !== 'none';
			if (wizardVisible) {
				if (!validateStudioStep(2) || !validateStudioStep(3)) return;

				const arch = findArchetype(activeType, selectedArchetypeKey);
				const chainArr = arch.isMultiplication
					? [beatValues.gen1 || '', beatValues.gen2 || '', beatValues.gen3 || '', beatValues.gen4 || ''].map((s) => s.trim())
					: [];

				saveBtn.disabled = true;
				saveBtn.textContent = 'Compressing & Saving...';

				try {
					const compressedPhotos = [];
					for (const pObj of selectedPhotos) {
						const comp = await window.EEMTS_UI.compressImageFile(pObj.file, 1600, 0.78);
						comp.photo_caption = (pObj.caption || '').trim();
						comp.is_cover = Boolean(pObj.isCover);
						compressedPhotos.push(comp);
					}
					const encodedVideos = [];
					let totalBytes = compressedPhotos.reduce((s, f) => s + (f.size || 0), 0);
					if (totalBytes > maxMb * 1024 * 1024) {
						window.EEMTS_UI.toast(`Selected photos exceed the ${maxMb} MB limit. Please upload fewer photos at once.`, 'danger');
						saveBtn.disabled = false;
						saveBtn.textContent = 'Save Story';
						return;
					}
					for (const vf of selectedVideos) {
						totalBytes += (vf.size || 0);
						if (totalBytes > maxMb * 1024 * 1024) {
							window.EEMTS_UI.toast(`Total upload size exceeds ${maxMb} MB limit.`, 'danger');
							saveBtn.disabled = false;
							saveBtn.textContent = 'Save Story';
							return;
						}
						encodedVideos.push(await window.EEMTS_UI.compressImageFile(vf));
					}

					bundles.push({
						story_number: nextStoryNum,
						story_type: selectedArchetypeKey,
						subject_role: selectedSubjectRole,
						story_title: (document.getElementById('sb-title-input')?.value || '').trim(),
						direct_quote: (document.getElementById('sb-quote-input')?.value || '').trim(),
						multiplication_depth: chainArr.filter(Boolean).length,
						structured_beats: arch.isMultiplication ? { ...beatValues, chain: chainArr } : { ...beatValues },
						caption: (document.getElementById('sb-caption-input')?.value || '').trim(),
						checklist: arch.beats.map((b) => b.label),
						consent_status: selectedConsent,
						consent_notes: (document.getElementById('sb-consent-notes')?.value || '').trim(),
						safeguarding_confirmed: true,
						files: [...compressedPhotos, ...encodedVideos],
					});
				} catch (err) {
					window.EEMTS_UI.toast('Failed to process selected media files.', 'danger');
					saveBtn.disabled = false;
					saveBtn.textContent = 'Save Story';
					return;
				}
			}

			saveBtn.disabled = true;
			saveBtn.textContent = 'Saving...';
			try {
				await resolvedSaveStoryFn(activeType, activeCode, bundles);
				// The next open must show the saved story, not the copy cached before it.
				storyCache.delete(`${activeType}:${activeCode}`);
				if (window.EEMTS_Offline && typeof window.EEMTS_Offline.clearStoryDraft === 'function') {
					await window.EEMTS_Offline.clearStoryDraft(draftKey);
				}
				modal?.hide();
				window.EEMTS_UI.toast('EE Story saved successfully!', 'success');
				resolvedOnSaved();
			} catch (err) {
				window.EEMTS_UI.toast(err.message || 'Failed to save story.', 'danger');
			} finally {
				saveBtn.disabled = false;
				saveBtn.textContent = 'Save Story';
			}
		};
	}

	return { openStoryManager, getArchetypes, getSubjectRoles, findArchetype, startVoiceDictation, renderMultiplicationChainVisual, evaluateVitality };
})();
