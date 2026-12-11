window.EEMTS_IdentityWall = (() => {
	const SLIDES = [
		// 1. VISION
		{
			pillar: 'vision',
			counter: '01 / 01',
			kicker: 'VISION',
			body: 'Every nation equipping every people group and every age group to witness to every person.'
		},
		// 2. MISSION
		{
			pillar: 'mission',
			counter: '01 / 01',
			kicker: 'MISSION',
			body: 'EE exists to glorify God by equipping believers to multiply in and through local churches worldwide for friendship, evangelism, discipleship, and healthy growth.'
		},
		// 3. CORE VALUES (8 Individual Slides)
		{
			pillar: 'cores',
			counter: '01 / 08',
			kicker: 'CORE VALUE · WE HAVE A MANDATE',
			body: 'We believe that our ministry is mandated by Christ in the Great Commission (Matthew 28:19–20) and endeavor to obey that mandate. Jesus’ last command must be our first concern.'
		},
		{
			pillar: 'cores',
			counter: '02 / 08',
			kicker: 'CORE VALUE · CLEAR COMMUNICATION OF THE GOSPEL',
			body: 'We make an effort to communicate the Good News of the Gospel in as clear and concise a manner as possible without adding offense that blocks hearing or extraneous information that clouds understanding (1 Corinthians 2:1–2).'
		},
		{
			pillar: 'cores',
			counter: '03 / 08',
			kicker: 'CORE VALUE · ON-THE-JOB TRAINING (OJT)',
			body: 'On-the-job training is vital to training Christians to be effective witnesses for Jesus. OJT is practical training in real-life situations by experienced mentors, flowing out of Christ’s command, "Follow me, and I will make you fishers of men." (Matthew 4:19).'
		},
		{
			pillar: 'cores',
			counter: '04 / 08',
			kicker: 'CORE VALUE · SPIRITUAL MULTIPLICATION',
			body: 'We believe that the most effective way to keep up with an exploding population is through an evangelism explosion—multiplying way-of-life witnesses following the Great Commission to "teach them to observe all things whatsoever that I have commanded you" (Matthew 28:20).'
		},
		{
			pillar: 'cores',
			counter: '05 / 08',
			kicker: 'CORE VALUE · WE ARE RELATIONAL',
			body: 'The best way to multiply is by sharing the Gospel through the networks of relationships that God gives us. We are about connecting people with the God of the universe, so relationships are critical (1 Thessalonians 2:8).'
		},
		{
			pillar: 'cores',
			counter: '06 / 08',
			kicker: 'CORE VALUE · WE ARE INDIGENOUS',
			body: 'We believe that the world will be reached through strong national spiritual movements that engage the Church in her rightful role in outreach—self-governing, self-supporting, and multiplying under the guiding call of our commonly held vision statement.'
		},
		{
			pillar: 'cores',
			counter: '07 / 08',
			kicker: 'CORE VALUE · ASSISTANTS TO THE LOCAL CHURCH',
			body: 'We believe in the Church of Jesus Christ and come alongside pastors and key leaders to assist them in equipping the believers for Christ (Ephesians 4:11–13).'
		},
		{
			pillar: 'cores',
			counter: '08 / 08',
			kicker: 'CORE VALUE · WE ARE CHRISTIAN',
			body: 'The ministry of Evangelism Explosion seeks to proclaim the truth of Jesus in every activity of our ministry. Activities that only show good deeds without mentioning Jesus share an "anti-gospel" that leads people away from Christ, not toward Him.'
		},
		// 4. BELIEFS (11 Complete "We believe..." Statements)
		{
			pillar: 'beliefs',
			counter: '01 / 11',
			kicker: 'OUR BELIEFS',
			body: 'We believe that the Bible is the inspired, the only infallible, authoritative Word of God.'
		},
		{
			pillar: 'beliefs',
			counter: '02 / 11',
			kicker: 'OUR BELIEFS',
			body: 'We believe that there is one God, eternally existent in three Persons: Father, Son, and Holy Spirit.'
		},
		{
			pillar: 'beliefs',
			counter: '03 / 11',
			kicker: 'OUR BELIEFS',
			body: 'We believe that our Lord Jesus Christ is God and Man in One Person. He was born of a virgin, lived a sinless life, performed miracles, and vicariously atoned for sin through His shed blood and death. He was bodily resurrected from the dead, He ascended to the right hand of God the Father, and He will personally return in power and glory.'
		},
		{
			pillar: 'beliefs',
			counter: '04 / 11',
			kicker: 'OUR BELIEFS',
			body: 'We believe that regeneration by the Holy Spirit is absolutely essential for the salvation of lost and sinful man.'
		},
		{
			pillar: 'beliefs',
			counter: '05 / 11',
			kicker: 'OUR BELIEFS',
			body: 'We believe that eternal life is received by faith—that is, trusting in Jesus Christ alone for salvation.'
		},
		{
			pillar: 'beliefs',
			counter: '06 / 11',
			kicker: 'OUR BELIEFS',
			body: 'We believe that the Holy Spirit indwells all true believers and enables them to live a Godly life.'
		},
		{
			pillar: 'beliefs',
			counter: '07 / 11',
			kicker: 'OUR BELIEFS',
			body: 'We believe that both the saved and the lost will be resurrected from the dead—they that are saved unto the resurrection of life and they that are lost unto the resurrection of damnation.'
		},
		{
			pillar: 'beliefs',
			counter: '08 / 11',
			kicker: 'OUR BELIEFS',
			body: 'We believe that there is a spiritual unity of all true believers in our Lord Jesus Christ.'
		},
		{
			pillar: 'beliefs',
			counter: '09 / 11',
			kicker: 'OUR BELIEFS',
			body: 'We believe that the local church is the primary God-established base of operation for evangelistic activity in the world.'
		},
		{
			pillar: 'beliefs',
			counter: '10 / 11',
			kicker: 'OUR BELIEFS',
			body: 'We believe that every true believer is commissioned of Christ to "preach the Gospel to every creature" and to "make disciples of all nations."'
		},
		{
			pillar: 'beliefs',
			counter: '11 / 11',
			kicker: 'OUR BELIEFS',
			body: 'We believe that inexperienced witnesses are best enabled to share the Gospel by participation in discipleship groups that include on-the-job training in actual witnessing situations led by more experienced witnesses.'
		}
	];

	let index = 0;
	let timer = null;
	let paused = true;

	function renderSlide(animate = false) {
		const slide = SLIDES[index] || SLIDES[0];
		const headingEl = document.getElementById('eemts-wall-slide-heading');
		const bodyEl = document.getElementById('eemts-wall-body');
		const counterEl = document.getElementById('eemts-wall-counter');

		const tr = (s) => (window.EEMTS_I18N ? window.EEMTS_I18N.d(s) : s);
		const kickerTxt = tr(slide.kicker);
		const bodyTxt = tr(slide.body);

		if (counterEl) counterEl.textContent = slide.counter;
		if (headingEl) headingEl.textContent = kickerTxt;

		if (animate && bodyEl) {
			bodyEl.classList.remove('is-entering');
			if (headingEl) headingEl.classList.remove('is-entering');
			void bodyEl.offsetWidth;
			bodyEl.textContent = bodyTxt;
			bodyEl.classList.add('is-entering');
			if (headingEl) headingEl.classList.add('is-entering');
		} else if (bodyEl) {
			bodyEl.textContent = bodyTxt;
		}

		const wallEl = document.getElementById('eemts-identity-wall-section');
		if (wallEl && !wallEl.dataset.swipeBound) {
			wallEl.dataset.swipeBound = '1';
			let touchStartX = 0;
			let touchStartY = 0;
			wallEl.addEventListener('touchstart', (e) => {
				if (!e.touches || !e.touches.length) return;
				touchStartX = e.touches[0].clientX;
				touchStartY = e.touches[0].clientY;
			}, { passive: true });
			wallEl.addEventListener('touchend', (e) => {
				if (!e.changedTouches || !e.changedTouches.length) return;
				const dx = e.changedTouches[0].clientX - touchStartX;
				const dy = e.changedTouches[0].clientY - touchStartY;
				if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.25) {
					if (dx < 0) next();
					else prev();
					localStorage.setItem('eemts_wall_idx', String(index));
				}
			}, { passive: true });
		}

		document.querySelectorAll('.eemts-wall-pillar').forEach((pill) => {
			const isMatch = pill.getAttribute('data-pillar') === slide.pillar;
			pill.classList.toggle('is-active', isMatch);
			pill.setAttribute('aria-current', isMatch ? 'true' : 'false');
		});
	}

	function jumpToPillar(pillarKey) {
		const firstIdx = SLIDES.findIndex((s) => s.pillar === pillarKey);
		if (firstIdx !== -1) {
			index = firstIdx;
			renderSlide(true);
		}
	}

	function next() {
		index = (index + 1) % SLIDES.length;
		renderSlide(true);
	}

	function prev() {
		index = (index - 1 + SLIDES.length) % SLIDES.length;
		renderSlide(true);
	}

	function syncPlayPauseButton() {
		const btn = document.getElementById('eemts-wall-pause');
		if (!btn) return;
		btn.classList.toggle('is-playing', !paused);
		btn.title = paused ? 'Start Autoplay' : 'Pause Autoplay';
		btn.innerHTML = paused
			? '<i data-lucide="play" class="eemts-icon-xs"></i>'
			: '<i data-lucide="pause" class="eemts-icon-xs"></i>';
		if (window.lucide && window.lucide.createIcons) window.lucide.createIcons({ root: btn });
	}

	function togglePause() {
		paused = !paused;
		syncPlayPauseButton();
	}

	function init(intervalMs = 8500, { advanceSlide = false } = {}) {
		const stored = Number(localStorage.getItem('eemts_wall_idx'));
		if (!Number.isNaN(stored) && stored >= 0 && stored < SLIDES.length) {
			index = advanceSlide ? ((stored + 1) % SLIDES.length) : stored;
		} else {
			index = 0;
		}
		localStorage.setItem('eemts_wall_idx', String(index));

		paused = true;
		renderSlide();
		syncPlayPauseButton();

		const prevBtn = document.getElementById('eemts-wall-prev');
		const nextBtn = document.getElementById('eemts-wall-next');
		const pauseBtn = document.getElementById('eemts-wall-pause');

		if (prevBtn && !prevBtn.dataset.bound) {
			prevBtn.dataset.bound = '1';
			prevBtn.addEventListener('click', () => { prev(); localStorage.setItem('eemts_wall_idx', String(index)); });
		}
		if (nextBtn && !nextBtn.dataset.bound) {
			nextBtn.dataset.bound = '1';
			nextBtn.addEventListener('click', () => { next(); localStorage.setItem('eemts_wall_idx', String(index)); });
		}
		if (pauseBtn && !pauseBtn.dataset.bound) {
			pauseBtn.dataset.bound = '1';
			pauseBtn.addEventListener('click', togglePause);
		}

		document.querySelectorAll('.eemts-wall-pillar').forEach((pill) => {
			if (pill.dataset.bound) return;
			pill.dataset.bound = '1';
			pill.addEventListener('click', () => {
				jumpToPillar(pill.getAttribute('data-pillar'));
				localStorage.setItem('eemts_wall_idx', String(index));
			});
		});

		if (timer) clearInterval(timer);
		timer = setInterval(() => {
			if (!paused) {
				next();
				localStorage.setItem('eemts_wall_idx', String(index));
			}
		}, intervalMs);
	}

	function getAllTexts() {
		const out = [];
		SLIDES.forEach((s) => {
			if (s.kicker) out.push(s.kicker);
			out.push(s.body);
		});
		return out;
	}

	return { init, next, prev, togglePause, jumpToPillar, renderSlide, getAllTexts };
})();
