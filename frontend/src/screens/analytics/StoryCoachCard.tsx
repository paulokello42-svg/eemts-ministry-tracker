/**
 * EE Story Coaching card + "All 30" searchable Field Playbook modal.
 * Migrated from assets/js/story-coach.js + portal-shell.php (.eemts-story-coach-card & #eemtsCoachPlaybookModal).
 */
import { useDeferredValue, useMemo, useRef, useState, type TouchEvent } from 'react';
import { Icon } from '../../components/Icon';
import { tr, useLocaleVersion } from '../../i18n';
import { Button, Modal, SearchField } from '../../ui';
import { useLegacyState } from '../../useLegacyState';
import { COACH_GUIDES, COACH_PILLARS, StoryCoachArt, type CoachGuide, type CoachPillarId } from './storyCoachData';

const STORAGE_KEY_IDX = 'eemts_story_coach_idx';

interface IndexedGuide {
	idx: number;
	guide: CoachGuide;
}

function guidesForPillar(pillarId: CoachPillarId | 'all'): IndexedGuide[] {
	const out: IndexedGuide[] = [];
	COACH_GUIDES.forEach((guide, idx) => {
		if (pillarId === 'all' || pillarId === 'spotlight' || guide.pillar === pillarId) {
			out.push({ idx, guide });
		}
	});
	return out;
}

function readSavedCoachIdx(): number {
	try {
		const saved = parseInt(window.localStorage.getItem(STORAGE_KEY_IDX) || '0', 10);
		if (!Number.isNaN(saved) && saved >= 0 && saved < COACH_GUIDES.length) return saved;
	} catch {
		/* storage unavailable */
	}
	return 0;
}

function saveCoachIdx(idx: number): void {
	try {
		window.localStorage.setItem(STORAGE_KEY_IDX, String(idx));
	} catch {
		/* storage unavailable */
	}
}

function GuideDetail({ guide }: { guide: CoachGuide }) {
	return (
		<>
			<div className="eemts-coach-diagram tw-mb-4">
				<StoryCoachArt id={guide.art} />
			</div>
			<p className="eemts-coach-lesson-body tw-mb-4">{tr(guide.body)}</p>
			<div className="eemts-coach-compare">
				<div className="eemts-coach-do">
					<span className="eemts-coach-badge-do">{tr('DO')}</span>
					<span>{tr(guide.doTip)}</span>
				</div>
				<div className="eemts-coach-avoid">
					<span className="eemts-coach-badge-avoid">{tr('AVOID')}</span>
					<span>{tr(guide.avoidTip)}</span>
				</div>
			</div>
		</>
	);
}

function PlaybookModal({
	open,
	initialPillar,
	initialOpenIdx,
	onClose,
}: {
	open: boolean;
	initialPillar: CoachPillarId;
	initialOpenIdx: number;
	onClose: () => void;
}) {
	const [modalPillar, setModalPillar] = useState<'all' | Exclude<CoachPillarId, 'spotlight'>>(() =>
		initialPillar === 'spotlight' ? 'all' : initialPillar,
	);
	const [query, setQuery] = useState('');
	const [openSet, setOpenSet] = useState<Set<number>>(() => new Set([initialOpenIdx]));

	const pbPillars = useMemo(
		() => [{ id: 'all' as const, label: `All ${COACH_GUIDES.length}` }, ...COACH_PILLARS.filter((p) => p.id !== 'spotlight')],
		[],
	);

	const deferredQuery = useDeferredValue(query);
	const filtered = useMemo(() => {
		const base = guidesForPillar(modalPillar);
		const q = deferredQuery.trim().toLowerCase();
		if (!q) return base;
		return base.filter(({ guide }) =>
			`${guide.title} ${guide.body} ${guide.doTip} ${guide.avoidTip} ${guide.pillarLabel}`.toLowerCase().includes(q),
		);
	}, [modalPillar, deferredQuery]);

	const allOpen = filtered.length > 0 && filtered.every(({ idx }) => openSet.has(idx));

	const selectPillar = (pid: 'all' | Exclude<CoachPillarId, 'spotlight'>) => {
		setModalPillar(pid);
		const nextList = guidesForPillar(pid);
		setOpenSet((prev) => {
			if (nextList.length && !nextList.some(({ idx }) => prev.has(idx))) {
				const copy = new Set(prev);
				copy.add(nextList[0]!.idx);
				return copy;
			}
			return prev;
		});
	};

	const toggleAll = () => {
		setOpenSet((prev) => {
			const copy = new Set(prev);
			if (allOpen) {
				filtered.forEach(({ idx }) => copy.delete(idx));
			} else {
				filtered.forEach(({ idx }) => copy.add(idx));
			}
			return copy;
		});
	};

	const toggleOne = (idx: number) => {
		setOpenSet((prev) => {
			const copy = new Set(prev);
			if (copy.has(idx)) copy.delete(idx);
			else copy.add(idx);
			return copy;
		});
	};

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={tr('EE Field Storytelling Playbook')}
			size="xl"
			footer={
				<span className="eemts-ui-small tw-text-eemts-muted-text">
					{`${filtered.length} / ${COACH_GUIDES.length} ${tr('guides')}`}
				</span>
			}
		>
			<div className="tw-flex tw-flex-col tw-gap-3 tw-mb-4">
				<div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2">
					<div className="tw-flex tw-flex-wrap tw-gap-1" role="tablist" aria-label={tr('Playbook pillars')}>
						{pbPillars.map((p) => {
							const active = modalPillar === p.id;
							const count = p.id === 'all' ? null : guidesForPillar(p.id).length;
							return (
								<button
									key={p.id}
									type="button"
									role="tab"
									aria-selected={active}
									className={`eemts-coach-chip${active ? ' is-active' : ''}`}
									onClick={() => selectPillar(p.id as 'all' | Exclude<CoachPillarId, 'spotlight'>)}
								>
									{tr(p.label)}
									{count !== null && <span className="eemts-coach-chip-cnt">{count}</span>}
								</button>
							);
						})}
					</div>
					<Button variant="outline" size="sm" onClick={toggleAll}>
						{tr(allOpen ? 'Collapse All' : 'Expand All')}
					</Button>
				</div>

				<SearchField className="tw-w-full" placeholder={tr('Search guides...')} label={tr('Search storytelling guides')} value={query} onChange={setQuery} />
			</div>

			<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-4">
				{tr('Select any question below to reveal its visual guide, EE coaching insight, and practical field DO / AVOID checklist.')}
			</p>

			{filtered.length === 0 ? (
				<div className="eemts-gov-empty">{tr('No storytelling guides match your search.')}</div>
			) : (
				<div className="tw-flex tw-flex-col tw-gap-2">
					{filtered.map(({ idx, guide }, localPos) => {
						const isOpen = openSet.has(idx);
						return (
							<div key={idx} className={`eemts-pb-q-card${isOpen ? ' is-open' : ''}`}>
								<button
									type="button"
									className="eemts-coach-q-trigger eemts-pb-q-trigger"
									aria-expanded={isOpen}
									onClick={() => toggleOne(idx)}
								>
									<span className="eemts-coach-q-num">{localPos + 1}</span>
									<div className="tw-grow tw-text-start">
										<div className="eemts-pb-q-pillar">{tr(guide.pillarLabel)}</div>
										<div className="eemts-coach-q-title">{tr(guide.title)}</div>
									</div>
									<Icon name="chevronDown" className="eemts-icon-sm eemts-coach-q-chevron" />
								</button>
								{isOpen && (
									<div className="eemts-pb-q-panel is-entering">
										<div className="tw-grid tw-grid-cols-12 tw-gap-4 tw-items-center">
											<div className="tw-col-span-12 md:tw-col-span-5">
												<div className="eemts-coach-diagram">
													<StoryCoachArt id={guide.art} />
												</div>
											</div>
											<div className="tw-col-span-12 md:tw-col-span-7">
												<p className="eemts-ui-small tw-text-eemts-text tw-mb-4" style={{ lineHeight: 1.6 }}>
													{tr(guide.body)}
												</p>
												<div className="eemts-coach-compare">
													<div className="eemts-coach-do">
														<span className="eemts-coach-badge-do">{tr('DO')}</span>
														<span>{tr(guide.doTip)}</span>
													</div>
													<div className="eemts-coach-avoid">
														<span className="eemts-coach-badge-avoid">{tr('AVOID')}</span>
														<span>{tr(guide.avoidTip)}</span>
													</div>
												</div>
											</div>
										</div>
									</div>
								)}
							</div>
						);
					})}
				</div>
			)}
		</Modal>
	);
}

export function StoryCoachCard() {
	useLocaleVersion();
	const activeProgramId = useLegacyState((s) => s.activeProgramId);
	const programs = useLegacyState((s) => s.programs);

	const [activePillar, setActivePillar] = useState<CoachPillarId>('spotlight');
	const [currentIdx, setCurrentIdx] = useState<number>(() => readSavedCoachIdx());
	const [expandedIdx, setExpandedIdx] = useState<number>(-1);
	const [playbookOpen, setPlaybookOpen] = useState(false);
	const [playbookSession, setPlaybookSession] = useState(0);
	const touchRef = useRef<{ x: number; y: number } | null>(null);

	const activeProgramLabel = useMemo(() => {
		if (activeProgramId !== null && activeProgramId !== '') {
			const match = programs.find((p) => String(p.id) === String(activeProgramId));
			if (match) return String(match.name || match.programName || '').trim();
		}
		const sel = document.getElementById('filter-program') as HTMLSelectElement | null;
		return sel?.selectedOptions?.[0]?.textContent?.trim() ?? '';
	}, [activeProgramId, programs]);

	const isKidsProgram = /hope for kids|children|youth/i.test(activeProgramLabel);

	const step = (delta: number) => {
		setActivePillar('spotlight');
		setCurrentIdx((cur) => {
			const next = (cur + delta + COACH_GUIDES.length) % COACH_GUIDES.length;
			saveCoachIdx(next);
			return next;
		});
	};

	const selectPillar = (pillarId: CoachPillarId, focusIdx?: number) => {
		setActivePillar(pillarId);
		if (pillarId !== 'spotlight') {
			const list = guidesForPillar(pillarId);
			setExpandedIdx(focusIdx !== undefined ? focusIdx : list.length ? list[0]!.idx : -1);
		}
	};

	const openPlaybook = () => {
		setPlaybookSession((s) => s + 1);
		setPlaybookOpen(true);
	};

	const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
		const t = e.touches?.[0];
		if (!t) return;
		touchRef.current = { x: t.clientX, y: t.clientY };
	};

	const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
		const start = touchRef.current;
		touchRef.current = null;
		const t = e.changedTouches?.[0];
		if (!start || !t) return;
		const dx = t.clientX - start.x;
		const dy = t.clientY - start.y;
		if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
			step(dx < 0 ? 1 : -1);
		}
	};

	const spotlightGuide = COACH_GUIDES[currentIdx] ?? COACH_GUIDES[0]!;
	const samePillarCount = guidesForPillar(spotlightGuide.pillar).length;
	const pillarList = activePillar === 'spotlight' ? [] : guidesForPillar(activePillar);
	const activePillarObj = COACH_PILLARS.find((p) => p.id === activePillar);

	return (
		<>
			<aside className="eemts-card eemts-story-coach-card tw-p-6 tw-grow tw-flex tw-flex-col" aria-label={tr('EE Story Coaching')}>
				<div className="eemts-coach-inner tw-flex tw-flex-col tw-grow">
					<div className="tw-flex tw-items-start tw-justify-between tw-gap-2 tw-mb-4">
						<div>
							<div className="eemts-coach-eyebrow tw-mb-1">{tr('EE STORY COACHING')}</div>
							<h6 className="eemts-card-title tw-mb-0">{tr('Field Storytelling Guide')}</h6>
						</div>
						<button
							type="button"
							className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-shrink-0 tw-whitespace-nowrap"
							title={tr('Browse all 30 EE field guides')}
							onClick={openPlaybook}
						>
							<Icon name="bookOpen" className="eemts-icon-xs" /> {`${tr('All')} ${COACH_GUIDES.length}`}
						</button>
					</div>

					<div className="eemts-coach-pills tw-mb-4" role="tablist" aria-label={tr('Story coaching pillars')}>
						{COACH_PILLARS.map((p) => {
							const active = activePillar === p.id;
							const count = p.id === 'spotlight' ? null : guidesForPillar(p.id).length;
							return (
								<button
									key={p.id}
									type="button"
									role="tab"
									aria-selected={active}
									className={`eemts-coach-chip${active ? ' is-active' : ''}`}
									onClick={() => selectPillar(p.id)}
								>
									{tr(p.label)}
									{count !== null && <span className="eemts-coach-chip-cnt">{count}</span>}
								</button>
							);
						})}
					</div>

					<div className="tw-grow" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
						{activePillar === 'spotlight' ? (
							<>
								{isKidsProgram && (
									<div
										className="tw-p-2 tw-px-4 tw-rounded-eemts-pill tw-mb-4 eemts-ui-small tw-flex tw-items-center tw-justify-between tw-gap-2 tw-bg-eemts-green-soft tw-border tw-border-solid tw-border-eemts-green-border dark:tw-border-eemts-border tw-text-eemts-text"
									>
										<span>
											<strong>{`${activeProgramLabel} ${tr('Tip:')}`}</strong> {tr('Confirm parent/guardian consent before capturing child photos.')}
										</span>
										<button
											type="button"
											className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-py-0 tw-px-2 tw-font-semibold tw-shrink-0"
											onClick={() => selectPillar('safeguarding')}
										>
											{tr('Consent Guide')}
										</button>
									</div>
								)}
								<div className="eemts-coach-stage is-entering" key={currentIdx}>
									<div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-x-2 tw-gap-y-1 tw-mb-2">
										<span className="eemts-coach-pillar-tag">{tr(spotlightGuide.pillarLabel)}</span>
										<button
											type="button"
											className="eemts-coach-explore-link"
											onClick={() => selectPillar(spotlightGuide.pillar, currentIdx)}
										>
											{`${tr('See all')} ${samePillarCount} ${tr('questions')} →`}
										</button>
									</div>
									<h6 className="eemts-coach-lesson-title tw-mb-4">{tr(spotlightGuide.title)}</h6>
									<GuideDetail guide={spotlightGuide} />
								</div>
							</>
						) : (
							<div className="eemts-coach-stage is-entering eemts-coach-q-list" key={activePillar}>
								{pillarList.map(({ idx, guide }, localPos) => {
									const isOpen = idx === expandedIdx;
									return (
										<div key={idx} className={`eemts-coach-q-item${isOpen ? ' is-open' : ''}`}>
											<button
												type="button"
												className="eemts-coach-q-trigger"
												aria-expanded={isOpen}
												onClick={() => {
													const next = expandedIdx === idx ? -1 : idx;
													setExpandedIdx(next);
													if (next >= 0) {
														setCurrentIdx(next);
														saveCoachIdx(next);
													}
												}}
											>
												<span className="eemts-coach-q-num">{localPos + 1}</span>
												<span className="eemts-coach-q-title">{tr(guide.title)}</span>
												<Icon name="chevronDown" className="eemts-icon-xs eemts-coach-q-chevron" />
											</button>
											{isOpen && (
												<div className="eemts-coach-q-panel is-entering">
													<GuideDetail guide={guide} />
												</div>
											)}
										</div>
									);
								})}
							</div>
						)}
					</div>

					<div className="eemts-coach-footer tw-mt-4 tw-pt-4 tw-flex tw-items-center tw-justify-between">
						<span className="eemts-ui-small tw-font-semibold eemts-coach-count-txt">
							{activePillar === 'spotlight'
								? `${tr('Spotlight')} ${currentIdx + 1} / ${COACH_GUIDES.length}`
								: `${pillarList.length} ${tr('questions in')} ${activePillarObj ? tr(activePillarObj.label) : activePillar} • ${tr('Select any title')}`}
						</span>
						{activePillar === 'spotlight' && (
							<div className="tw-flex tw-items-center tw-gap-2">
								<button
									type="button"
									className="eemts-coach-nav-btn"
									aria-label={tr('Previous coaching guide')}
									onClick={() => step(-1)}
								>
									<Icon name="chevronLeft" className="eemts-icon-xs" />
								</button>
								<button
									type="button"
									className="eemts-coach-nav-btn"
									aria-label={tr('Next coaching guide')}
									onClick={() => step(1)}
								>
									<Icon name="chevronRight" className="eemts-icon-xs" />
								</button>
							</div>
						)}
					</div>
				</div>
			</aside>

			{playbookOpen && (
				<PlaybookModal
					key={playbookSession}
					open={playbookOpen}
					initialPillar={activePillar}
					initialOpenIdx={currentIdx}
					onClose={() => setPlaybookOpen(false)}
				/>
			)}
		</>
	);
}
