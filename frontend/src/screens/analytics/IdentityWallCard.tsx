/**
 * Evangelism Explosion Identity Wall (Dashboard editorial card).
 * Migrated from assets/js/identity-wall.js + portal-shell.php (#eemts-identity-wall-section).
 */
import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import { Icon } from '../../components/Icon';
import { tr, useLocaleVersion } from '../../i18n';

export type WallPillarId = 'vision' | 'mission' | 'cores' | 'beliefs';

interface WallSlide {
	pillar: WallPillarId;
	counter: string;
	kicker: string;
	body: string;
}

const STORAGE_KEY_IDX = 'eemts_wall_idx';
const AUTOPLAY_MS = 8500;

const PILLARS: ReadonlyArray<{ id: WallPillarId; label: string }> = [
	{ id: 'vision', label: 'Vision' },
	{ id: 'mission', label: 'Mission' },
	{ id: 'cores', label: 'Core Values' },
	{ id: 'beliefs', label: 'Beliefs' },
];

export const IDENTITY_WALL_SLIDES: ReadonlyArray<WallSlide> = [
	{
		pillar: 'vision',
		counter: '01 / 01',
		kicker: 'VISION',
		body: 'Every nation equipping every people group and every age group to witness to every person.',
	},
	{
		pillar: 'mission',
		counter: '01 / 01',
		kicker: 'MISSION',
		body: 'EE exists to glorify God by equipping believers to multiply in and through local churches worldwide for friendship, evangelism, discipleship, and healthy growth.',
	},
	{
		pillar: 'cores',
		counter: '01 / 08',
		kicker: 'CORE VALUE · WE HAVE A MANDATE',
		body: 'We believe that our ministry is mandated by Christ in the Great Commission (Matthew 28:19–20) and endeavor to obey that mandate. Jesus’ last command must be our first concern.',
	},
	{
		pillar: 'cores',
		counter: '02 / 08',
		kicker: 'CORE VALUE · CLEAR COMMUNICATION OF THE GOSPEL',
		body: 'We make an effort to communicate the Good News of the Gospel in as clear and concise a manner as possible without adding offense that blocks hearing or extraneous information that clouds understanding (1 Corinthians 2:1–2).',
	},
	{
		pillar: 'cores',
		counter: '03 / 08',
		kicker: 'CORE VALUE · ON-THE-JOB TRAINING (OJT)',
		body: 'On-the-job training is vital to training Christians to be effective witnesses for Jesus. OJT is practical training in real-life situations by experienced mentors, flowing out of Christ’s command, "Follow me, and I will make you fishers of men." (Matthew 4:19).',
	},
	{
		pillar: 'cores',
		counter: '04 / 08',
		kicker: 'CORE VALUE · SPIRITUAL MULTIPLICATION',
		body: 'We believe that the most effective way to keep up with an exploding population is through an evangelism explosion—multiplying way-of-life witnesses following the Great Commission to "teach them to observe all things whatsoever that I have commanded you" (Matthew 28:20).',
	},
	{
		pillar: 'cores',
		counter: '05 / 08',
		kicker: 'CORE VALUE · WE ARE RELATIONAL',
		body: 'The best way to multiply is by sharing the Gospel through the networks of relationships that God gives us. We are about connecting people with the God of the universe, so relationships are critical (1 Thessalonians 2:8).',
	},
	{
		pillar: 'cores',
		counter: '06 / 08',
		kicker: 'CORE VALUE · WE ARE INDIGENOUS',
		body: 'We believe that the world will be reached through strong national spiritual movements that engage the Church in her rightful role in outreach—self-governing, self-supporting, and multiplying under the guiding call of our commonly held vision statement.',
	},
	{
		pillar: 'cores',
		counter: '07 / 08',
		kicker: 'CORE VALUE · ASSISTANTS TO THE LOCAL CHURCH',
		body: 'We believe in the Church of Jesus Christ and come alongside pastors and key leaders to assist them in equipping the believers for Christ (Ephesians 4:11–13).',
	},
	{
		pillar: 'cores',
		counter: '08 / 08',
		kicker: 'CORE VALUE · WE ARE CHRISTIAN',
		body: 'The ministry of Evangelism Explosion seeks to proclaim the truth of Jesus in every activity of our ministry. Activities that only show good deeds without mentioning Jesus share an "anti-gospel" that leads people away from Christ, not toward Him.',
	},
	{
		pillar: 'beliefs',
		counter: '01 / 11',
		kicker: 'OUR BELIEFS',
		body: 'We believe that the Bible is the inspired, the only infallible, authoritative Word of God.',
	},
	{
		pillar: 'beliefs',
		counter: '02 / 11',
		kicker: 'OUR BELIEFS',
		body: 'We believe that there is one God, eternally existent in three Persons: Father, Son, and Holy Spirit.',
	},
	{
		pillar: 'beliefs',
		counter: '03 / 11',
		kicker: 'OUR BELIEFS',
		body: 'We believe that our Lord Jesus Christ is God and Man in One Person. He was born of a virgin, lived a sinless life, performed miracles, and vicariously atoned for sin through His shed blood and death. He was bodily resurrected from the dead, He ascended to the right hand of God the Father, and He will personally return in power and glory.',
	},
	{
		pillar: 'beliefs',
		counter: '04 / 11',
		kicker: 'OUR BELIEFS',
		body: 'We believe that regeneration by the Holy Spirit is absolutely essential for the salvation of lost and sinful man.',
	},
	{
		pillar: 'beliefs',
		counter: '05 / 11',
		kicker: 'OUR BELIEFS',
		body: 'We believe that eternal life is received by faith—that is, trusting in Jesus Christ alone for salvation.',
	},
	{
		pillar: 'beliefs',
		counter: '06 / 11',
		kicker: 'OUR BELIEFS',
		body: 'We believe that the Holy Spirit indwells all true believers and enables them to live a Godly life.',
	},
	{
		pillar: 'beliefs',
		counter: '07 / 11',
		kicker: 'OUR BELIEFS',
		body: 'We believe that both the saved and the lost will be resurrected from the dead—they that are saved unto the resurrection of life and they that are lost unto the resurrection of damnation.',
	},
	{
		pillar: 'beliefs',
		counter: '08 / 11',
		kicker: 'OUR BELIEFS',
		body: 'We believe that there is a spiritual unity of all true believers in our Lord Jesus Christ.',
	},
	{
		pillar: 'beliefs',
		counter: '09 / 11',
		kicker: 'OUR BELIEFS',
		body: 'We believe that the local church is the primary God-established base of operation for evangelistic activity in the world.',
	},
	{
		pillar: 'beliefs',
		counter: '10 / 11',
		kicker: 'OUR BELIEFS',
		body: 'We believe that every true believer is commissioned of Christ to "preach the Gospel to every creature" and to "make disciples of all nations."',
	},
	{
		pillar: 'beliefs',
		counter: '11 / 11',
		kicker: 'OUR BELIEFS',
		body: 'We believe that inexperienced witnesses are best enabled to share the Gospel by participation in discipleship groups that include on-the-job training in actual witnessing situations led by more experienced witnesses.',
	},
];

function readSavedIndex(): number {
	try {
		const stored = Number(window.localStorage.getItem(STORAGE_KEY_IDX));
		if (!Number.isNaN(stored) && stored >= 0 && stored < IDENTITY_WALL_SLIDES.length) {
			return stored;
		}
	} catch {
		/* storage unavailable */
	}
	return 0;
}

function saveIndex(idx: number): void {
	try {
		window.localStorage.setItem(STORAGE_KEY_IDX, String(idx));
	} catch {
		/* storage unavailable */
	}
}

export function IdentityWallCard() {
	useLocaleVersion();
	const [index, setIndex] = useState<number>(() => readSavedIndex());
	const [paused, setPaused] = useState<boolean>(true);
	const [animateKey, setAnimateKey] = useState<number>(0);
	const touchRef = useRef<{ x: number; y: number } | null>(null);

	const goTo = useCallback((nextIdx: number) => {
		const wrapped = ((nextIdx % IDENTITY_WALL_SLIDES.length) + IDENTITY_WALL_SLIDES.length) % IDENTITY_WALL_SLIDES.length;
		setIndex(wrapped);
		setAnimateKey((k) => k + 1);
		saveIndex(wrapped);
	}, []);

	const step = useCallback(
		(delta: number) => {
			setIndex((cur) => {
				const wrapped = (cur + delta + IDENTITY_WALL_SLIDES.length) % IDENTITY_WALL_SLIDES.length;
				saveIndex(wrapped);
				return wrapped;
			});
			setAnimateKey((k) => k + 1);
		},
		[],
	);

	const jumpToPillar = (pillar: WallPillarId) => {
		const first = IDENTITY_WALL_SLIDES.findIndex((s) => s.pillar === pillar);
		if (first !== -1) goTo(first);
	};

	useEffect(() => {
		if (paused) return undefined;
		let id: number | null = null;
		const start = () => {
			if (id !== null) return;
			id = window.setInterval(() => {
				if (!document.hidden) step(1);
			}, AUTOPLAY_MS);
		};
		const stop = () => {
			if (id !== null) {
				window.clearInterval(id);
				id = null;
			}
		};
		const onVis = () => {
			if (document.hidden) stop();
			else start();
		};
		if (!document.hidden) start();
		document.addEventListener('visibilitychange', onVis);
		return () => {
			stop();
			document.removeEventListener('visibilitychange', onVis);
		};
	}, [paused, step]);

	const handleTouchStart = (e: TouchEvent<HTMLElement>) => {
		const t = e.touches?.[0];
		if (!t) return;
		touchRef.current = { x: t.clientX, y: t.clientY };
	};

	const handleTouchEnd = (e: TouchEvent<HTMLElement>) => {
		const start = touchRef.current;
		touchRef.current = null;
		const t = e.changedTouches?.[0];
		if (!start || !t) return;
		const dx = t.clientX - start.x;
		const dy = t.clientY - start.y;
		if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.25) {
			step(dx < 0 ? 1 : -1);
		}
	};

	const slide = IDENTITY_WALL_SLIDES[index] ?? IDENTITY_WALL_SLIDES[0]!;

	return (
		<section
			className="eemts-identity-wall tw-h-full tw-flex tw-flex-col tw-justify-between"
			aria-label={tr('Evangelism Explosion Identity Wall')}
			onTouchStart={handleTouchStart}
			onTouchEnd={handleTouchEnd}
		>
			<div className="eemts-wall-inner tw-flex tw-flex-col tw-justify-between tw-grow">
				<div className="eemts-wall-header tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2 tw-pb-4">
					<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-1" role="tablist" aria-label={tr('EE Identity Pillars')}>
						{PILLARS.map((p) => {
							const active = slide.pillar === p.id;
							return (
								<button
									key={p.id}
									type="button"
									role="tab"
									aria-selected={active}
									aria-current={active ? 'true' : 'false'}
									className={`eemts-wall-pillar${active ? ' is-active' : ''}`}
									onClick={() => jumpToPillar(p.id)}
								>
									{tr(p.label)}
								</button>
							);
						})}
					</div>
					<span className="eemts-wall-counter-pill eemts-tabular">{slide.counter}</span>
				</div>

				<div className="eemts-wall-quote-wrap tw-my-auto" key={animateKey}>
					<div className="eemts-wall-quote-mark" aria-hidden="true">
						&ldquo;
					</div>
					<div className={`eemts-wall-kicker${animateKey > 0 ? ' is-entering' : ''}`}>{tr(slide.kicker)}</div>
					<p className={`eemts-wall-text tw-mb-0${animateKey > 0 ? ' is-entering' : ''}`}>{tr(slide.body)}</p>
				</div>

				<div className="eemts-wall-footer tw-pt-4 tw-flex tw-items-center tw-justify-between tw-gap-4">
					<span className="eemts-wall-motto">
						{tr('Every nation · Every people group · Every age group')}
					</span>
					<div className="tw-flex tw-items-center tw-gap-2 tw-shrink-0">
						<button
							type="button"
							className="eemts-wall-icon-btn"
							title={tr('Previous')}
							aria-label={tr('Previous')}
							onClick={() => step(-1)}
						>
							<Icon name="chevronLeft" className="eemts-icon-xs" />
						</button>
						<button
							type="button"
							className={`eemts-wall-icon-btn${!paused ? ' is-playing' : ''}`}
							title={tr(paused ? 'Start Autoplay' : 'Pause Autoplay')}
							aria-label={tr(paused ? 'Start Autoplay' : 'Pause Autoplay')}
							aria-pressed={!paused}
							onClick={() => setPaused((p) => !p)}
						>
							<Icon name={paused ? 'play' : 'pause'} className="eemts-icon-xs" />
						</button>
						<button
							type="button"
							className="eemts-wall-icon-btn"
							title={tr('Next')}
							aria-label={tr('Next')}
							onClick={() => step(1)}
						>
							<Icon name="chevronRight" className="eemts-icon-xs" />
						</button>
					</div>
				</div>
			</div>
		</section>
	);
}
