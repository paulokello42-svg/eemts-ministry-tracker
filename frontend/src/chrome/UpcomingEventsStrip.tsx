/**
 * Dashboard Upcoming Events Hero Strip (#eemts-dashboard-upcoming-events-section).
 * Replaces the legacy renderDashboardUpcomingEvents() DOM builder in assets/js/state.js with
 * a native React component (0 Bootstrap classes, Bootstrap-free Calendar jump, touch-swipe strip).
 */
import { Component, StrictMode, useMemo, useRef, useState, type ErrorInfo, type KeyboardEvent, type ReactNode, type TouchEvent } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Icon } from '../components/Icon';
import { NationBadge } from '../components/NationBadge';
import { fmt, fmtDate, tr, useLocaleVersion } from '../i18n';
import type { RecordType } from '../legacy';
import { OWNED_CLASS, ROOT_ATTR } from '../mount';
import { showPortalTabByPaneId } from '../overlays/chromeController';
import { addDays, pad2, parseIsoDate, toIsoDate } from '../screens/calendar/model';
import { Button, Segmented } from '../ui';
import { maybeAutoRecover, RecoveryPanel } from '../ui/Recovery';
import { useLegacyState } from '../useLegacyState';

const MONTH_NAMES = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December',
] as const;

export interface DashboardEvent {
	kind: RecordType;
	code: string;
	status: string;
	title: string;
	location: string;
	detailMetric: string;
	programName: string;
	nation: string;
	startDate: string;
	endDate: string;
}

function localToday(): Date {
	const d = new Date();
	d.setHours(0, 0, 0, 0);
	return d;
}

function participantTermOf(rec: Record<string, unknown>): string {
	const cat = String(rec.programCategory ?? '').toLowerCase();
	if (cat === 'children') return 'Children';
	const prog = String(rec.programName ?? '');
	if (/hfk|hope for kids/i.test(prog)) return 'Children';
	return 'Participants';
}

function eventToneClass(ev: DashboardEvent): string {
	if (ev.status === 'Completed' || ev.status === 'Graduated') return 'is-tone-milestone';
	if (ev.kind === 'implementation') return 'is-tone-implementation';
	return 'is-tone-workshop';
}

export function nationToneClass(nation: string): string {
	const clean = String(nation || '').trim().toLowerCase();
	if (!clean) return '';
	let hash = 0x811c9dc5;
	for (let i = 0; i < clean.length; i++) {
		hash ^= clean.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	const idx = (hash >>> 0) % 12;
	return `eemts-nat-tone-${idx}`;
}

export function buildDashboardEvents(
	workshops: ReadonlyArray<Record<string, unknown>>,
	implementations: ReadonlyArray<Record<string, unknown>>,
): DashboardEvent[] {
	const out: DashboardEvent[] = [];

	for (const w of workshops) {
		if (w.status === 'Cancelled' || !w.startDate) continue;
		const sIso = String(w.startDate).slice(0, 10);
		const rawEnd = String(w.endDate || sIso).slice(0, 10);
		const eIso = rawEnd >= sIso ? rawEnd : sIso;
		const ch = Number(w.churches || 0);
		const trn = Number(w.participants || 0);
		const detailMetric =
			ch > 0 || trn > 0
				? `${fmt(ch)} ${tr(ch === 1 ? 'Church' : 'Churches')} · ${fmt(trn)} ${tr('Trainees')}`
				: String(w.language || tr('Training Session'));
		out.push({
			kind: 'workshop',
			code: String(w.code || ''),
			status: String(w.status || 'Scheduled'),
			title: String(w.host || w.location || w.code || tr('Workshop')),
			location: String(w.location || ''),
			detailMetric,
			programName: String(w.programName || 'EE Training'),
			nation: String(w.nation || ''),
			startDate: sIso,
			endDate: eIso,
		});
	}

	for (const im of implementations) {
		const sDate = im.startDate ? String(im.startDate).slice(0, 10) : '';
		const gDate = im.distDate ? String(im.distDate).slice(0, 10) : sDate;
		if (im.status === 'Halted' || (!sDate && !gDate)) continue;
		const startClean = sDate || gDate;
		const endClean = gDate && gDate >= startClean ? gDate : startClean;
		const semNum = String(im.semester || '1');
		const tgtNum = Number(im.targetChildren || 0);
		const enrNum = Number(im.actualEnrolled || 0);
		const term = participantTermOf(im);
		const detailMetric =
			tgtNum > 0
				? `${tr('Sem')} ${semNum} · ${enrNum > 0 ? `${fmt(enrNum)}/` : ''}${fmt(tgtNum)} ${tr(term)}`
				: `${tr('Semester')} ${semNum}`;
		out.push({
			kind: 'implementation',
			code: String(im.code || ''),
			status: String(im.status || 'Scheduled'),
			title: String(im.church || im.code || tr('Implementation')),
			location: String(im.location || ''),
			detailMetric,
			programName: String(im.programName || 'EE Training'),
			nation: String(im.nation || ''),
			startDate: startClean,
			endDate: endClean,
		});
	}

	out.sort((a, b) => a.startDate.localeCompare(b.startDate));
	return out;
}

export function UpcomingEventsStrip() {
	const localeVer = useLocaleVersion();
	const state = useLegacyState((s) => s);
	const today = useMemo(() => localToday(), []);
	const todayIso = useMemo(() => toIsoDate(today), [today]);
	const currentActualYm = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}`;

	const [stripStart, setStripStart] = useState<Date>(() => addDays(localToday(), -3));
	const [selectedDate, setSelectedDate] = useState<string | null>(null);
	const [monthFilter, setMonthFilter] = useState<string>('ALL');
	const [viewMode, setViewMode] = useState<'carousel' | 'list'>('carousel');

	const scrollerRef = useRef<HTMLDivElement>(null);
	const touchStartRef = useRef<{ x: number; y: number } | null>(null);

	const events = useMemo(
		() => buildDashboardEvents(state?.workshops ?? [], state?.implementations ?? []),
		[state?.workshops, state?.implementations, localeVer],
	);

	const byDate = useMemo(() => {
		const map: Record<string, number> = {};
		for (const ev of events) {
			const k = ev.startDate.slice(0, 10);
			map[k] = (map[k] || 0) + 1;
		}
		return map;
	}, [events]);

	const focusDt = useMemo(() => {
		if (selectedDate) return parseIsoDate(selectedDate) ?? stripStart;
		return stripStart;
	}, [selectedDate, stripStart]);

	const curYear = focusDt.getFullYear();

	const weekDays = useMemo(() => {
		const out: Array<{ iso: string; wd: string; num: string; isWknd: boolean; isToday: boolean; isActive: boolean; hasEv: boolean }> = [];
		for (let i = 0; i < 7; i++) {
			const dt = addDays(stripStart, i);
			const iso = toIsoDate(dt);
			const isToday = iso === todayIso;
			out.push({
				iso,
				wd: fmtDate(dt, { weekday: 'short' }),
				num: pad2(dt.getDate()),
				isWknd: dt.getDay() === 0 || dt.getDay() === 6,
				isToday,
				isActive: selectedDate ? selectedDate === iso : isToday,
				hasEv: Boolean(byDate[iso]),
			});
		}
		return out;
	}, [stripStart, todayIso, selectedDate, byDate, localeVer]);

	const filtered = useMemo(() => {
		const weekStartIso = toIsoDate(stripStart);
		const weekEndIso = toIsoDate(addDays(stripStart, 6));
		const maxOngoingAgeIso = toIsoDate(addDays(today, -120));

		if (selectedDate) {
			return events.filter(
				(e) => e.startDate <= selectedDate && e.endDate >= selectedDate && (e.startDate >= maxOngoingAgeIso || e.startDate === selectedDate),
			);
		}
		if (monthFilter !== 'ALL') {
			return events.filter((e) => e.startDate.startsWith(monthFilter) || e.endDate.startsWith(monthFilter));
		}

		const activeAndFuture = events.filter(
			(e) => e.endDate >= todayIso && e.status !== 'Completed' && e.status !== 'Graduated' && e.startDate >= maxOngoingAgeIso,
		);
		const liveToday: DashboardEvent[] = [];
		const thisWeek: DashboardEvent[] = [];
		const future: DashboardEvent[] = [];
		for (const ev of activeAndFuture) {
			if (ev.startDate <= todayIso && ev.endDate >= todayIso) liveToday.push(ev);
			else if (ev.startDate >= weekStartIso && ev.startDate <= weekEndIso) thisWeek.push(ev);
			else future.push(ev);
		}
		const prioritized = [...liveToday, ...thisWeek, ...future];
		return prioritized.length > 0 ? prioritized : events.slice(-16);
	}, [events, selectedDate, monthFilter, stripStart, today, todayIso]);

	const displaySlice = filtered.slice(0, 28);
	const loading = Boolean(state?.isLoading && !state?.hasLoadedData && events.length === 0);

	const handleResetToday = () => {
		const now = localToday();
		setStripStart(addDays(now, -3));
		setSelectedDate(null);
		setMonthFilter('ALL');
	};

	const handleSelectMonth = (ym: string) => {
		if (monthFilter === ym) {
			setMonthFilter('ALL');
			setSelectedDate(null);
			setStripStart(addDays(localToday(), -3));
		} else {
			setMonthFilter(ym);
			setSelectedDate(null);
			const mDt = parseIsoDate(`${ym}-01`);
			if (mDt) setStripStart(mDt);
		}
	};

	const handleScroll = (dir: -1 | 1) => {
		const sc = scrollerRef.current;
		if (!sc) return;
		sc.scrollBy({ left: dir * Math.max(280, sc.clientWidth * 0.75), behavior: 'smooth' });
	};

	const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
		const touch = e.touches[0];
		if (!touch) return;
		touchStartRef.current = { x: touch.clientX, y: touch.clientY };
	};

	const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
		const start = touchStartRef.current;
		touchStartRef.current = null;
		const touch = e.changedTouches[0];
		if (!start || !touch) return;
		const dx = touch.clientX - start.x;
		const dy = touch.clientY - start.y;
		if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
			setStripStart((prev) => addDays(prev, dx < 0 ? 7 : -7));
		}
	};

	const openRecord = (ev: DashboardEvent) => {
		if (window.EEMTS_ReactOverlays?.openRecord?.(ev.kind, ev.code)) return;
		window.EEMTS_Legacy?.actions?.inspectRecord?.(ev.kind, ev.code);
	};

	const onCardKeyDown = (e: KeyboardEvent<HTMLElement>, ev: DashboardEvent) => {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			openRecord(ev);
		}
	};

	return (
		<div className="eemts-rx-upcoming">
			{/* Top Horizontal 12-Month Quick-Jump Bar */}
			<div className="eemts-cal-months-bar tw-mb-3" role="tablist" aria-label={tr('Select Month')}>
				{MONTH_NAMES.map((mName, mIdx) => {
					const ym = `${curYear}-${pad2(mIdx + 1)}`;
					const isSelected = monthFilter === ym;
					const isActualCurrent = ym === currentActualYm;
					const translatedMonth = tr(mName);
					return (
						<button
							key={ym}
							type="button"
							role="tab"
							aria-selected={isSelected}
							className={`eemts-cal-month-tab${isSelected ? ' is-active' : ''}${isActualCurrent ? ' is-current-month' : ''}`}
							title={isActualCurrent ? `${tr('Current Month')} (${translatedMonth})` : translatedMonth}
							onClick={() => handleSelectMonth(ym)}
						>
							{translatedMonth}
						</button>
					);
				})}
			</div>

			{/* 7-Day Date Strip */}
			<div className="eemts-cal-strip-shell tw-mb-4">
				<div className="eemts-cal-strip-row">
					<button
						type="button"
						className="eemts-cal-nav-arrow"
						aria-label={tr('Previous week')}
						onClick={() => setStripStart((prev) => addDays(prev, -7))}
					>
						<Icon name="chevronLeft" className="eemts-icon-sm" />
					</button>
					<div className="eemts-cal-days-grid" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
						{weekDays.map((d) => (
							<button
								key={d.iso}
								type="button"
								aria-pressed={selectedDate === d.iso}
								className={`eemts-cal-day-pill${d.isActive ? ' is-selected' : ''}${d.isToday ? ' is-today' : ''}${d.isWknd ? ' is-weekend' : ''}${d.hasEv ? ' has-events' : ''}`}
								title={d.isToday ? `${tr('Today')} (${d.iso})` : d.iso}
								onClick={() => setSelectedDate((cur) => (cur === d.iso ? null : d.iso))}
							>
								<span className="eemts-cal-day-wd">{d.isToday ? tr('Today') : d.wd}</span>
								<span className="eemts-cal-day-num eemts-tabular">{d.num}</span>
								<span className="eemts-cal-day-dot" aria-hidden="true" />
							</button>
						))}
					</div>
					<button
						type="button"
						className="eemts-cal-nav-arrow"
						aria-label={tr('Next week')}
						onClick={() => setStripStart((prev) => addDays(prev, 7))}
					>
						<Icon name="chevronRight" className="eemts-icon-sm" />
					</button>
				</div>
			</div>

			{/* Schedule Overview Header + View Switcher */}
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-3">
				<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap">
					<span className="eemts-cal-header-icon">
						<Icon name="calendar" className="eemts-icon-sm" />
					</span>
					<h5 className="eemts-card-title tw-m-0">{tr('Schedule Overview')}</h5>
					<span className="eemts-soft-badge eemts-tabular">
						{fmt(filtered.length)} {tr(filtered.length === 1 ? 'Event' : 'Events')}
					</span>
				</div>

				<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap eemts-ev-toolbar-wrap">
					<div className="tw-flex tw-items-center tw-gap-2 eemts-ev-primary-controls">
						<Button size="sm" variant="light-blue" className="eemts-ev-today-btn" title={tr('Jump to Today / Current Events')} onClick={handleResetToday}>
							{tr('Today')}
						</Button>
						<Segmented
							size="sm"
							label={tr('Events Layout Mode')}
							value={viewMode}
							onChange={setViewMode}
							options={[
								{ value: 'list', label: <><Icon name="list" /> <span>{tr('List')}</span></> },
								{ value: 'carousel', label: <><Icon name="columns" /> <span>{tr('Carousel')}</span></> },
							]}
						/>
					</div>

					<div className="tw-flex tw-items-center tw-gap-2 eemts-ev-secondary-controls">
						{viewMode === 'carousel' && (
							<div className="eemts-ui-btn-group tw-shrink-0" role="group" aria-label={tr('Scroll Events')}>
								<Button size="sm" variant="outline" className="tw-px-2" title={tr('Scroll Backward')} aria-label={tr('Scroll Backward')} onClick={() => handleScroll(-1)}>
									<Icon name="arrowLeft" />
								</Button>
								<Button size="sm" variant="outline" className="tw-px-2" title={tr('Scroll Forward')} aria-label={tr('Scroll Forward')} onClick={() => handleScroll(1)}>
									<Icon name="arrowRight" />
								</Button>
							</div>
						)}
						<Button
							size="sm"
							variant="outline"
							className="eemts-ev-calendar-btn"
							onClick={() => showPortalTabByPaneId('calendar')}
						>
							<span>{tr('Calendar')}</span>
							<Icon name="arrowUpRight" />
						</Button>
					</div>
				</div>
			</div>

			{/* Event Cards / Rows / Skeletons / Empty State */}
			{loading ? (
				<div className="tw-grid tw-grid-cols-1 md:tw-grid-cols-3 tw-gap-3" aria-busy="true" aria-label={tr('Loading upcoming events')}>
					{[0, 1, 2].map((i) => (
						<div key={i} className="eemts-skel tw-h-36 tw-rounded-eemts-card" />
					))}
				</div>
			) : !displaySlice.length ? (
				<div className="eemts-gov-empty">
					<span>{tr('No workshops or implementations scheduled for this selection.')}</span>{' '}
					{(selectedDate || monthFilter !== 'ALL') && (
						<Button size="sm" variant="light-blue" className="tw-ms-2" onClick={handleResetToday}>
							{tr('Show Active Events')}
						</Button>
					)}
				</div>
			) : viewMode === 'list' ? (
				<div className="tw-flex tw-flex-col tw-gap-2">
					{displaySlice.slice(0, 8).map((ev) => {
						const sDt = parseIsoDate(ev.startDate);
						const eDt = parseIsoDate(ev.endDate || ev.startDate);
						const diffDays = sDt && eDt ? Math.max(1, Math.round((eDt.getTime() - sDt.getTime()) / 86400000) + 1) : 1;
						const durLabel = diffDays === 1 ? `1 ${tr('day')}` : `${diffDays} ${tr('days')}`;
						const startShort = sDt ? fmtDate(sDt, { month: 'short', day: 'numeric' }) : ev.startDate;
						const endShort =
							eDt && ev.endDate !== ev.startDate
								? fmtDate(eDt, { month: 'short', day: 'numeric' })
								: sDt
									? String(sDt.getFullYear())
									: '';
						const natTone = nationToneClass(ev.nation);
						return (
							<div
								key={`${ev.kind}-${ev.code}`}
								className={`eemts-cal-list-row ${eventToneClass(ev)}${natTone ? ` ${natTone}` : ''}`}
								role="button"
								tabIndex={0}
								onClick={() => openRecord(ev)}
								onKeyDown={(e) => onCardKeyDown(e, ev)}
							>
								<div className="eemts-cal-list-date eemts-tabular">
									<div className="tw-font-semibold eemts-text-blue">{startShort}</div>
									<div className="tw-text-eemts-muted-text tw-text-fs-xs">{tr('to')}</div>
									<div className="tw-font-semibold tw-text-eemts-text">{endShort}</div>
								</div>
								<div className="eemts-cal-list-meta">
									<div className="tw-flex tw-items-center tw-gap-1 tw-text-eemts-muted-text eemts-ui-small tw-mb-1">
										<Icon name="users" className="eemts-icon-xs tw-shrink-0" />
										<span className="tw-truncate">{ev.detailMetric}</span>
									</div>
									<div className="tw-flex tw-items-center tw-gap-1 tw-text-eemts-muted-text eemts-ui-small tw-truncate">
										<Icon name="mapPin" className="eemts-icon-xs tw-shrink-0" />
										<span className="tw-truncate">
											<span translate="no">{ev.location || ev.nation || tr('National Venue')}</span> · {durLabel}
										</span>
									</div>
								</div>
								<div className="eemts-cal-list-main">
									<div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
										<span className="eemts-cal-list-title tw-truncate" title={ev.title} translate="no">
											{ev.title}
										</span>
									</div>
									<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
										{ev.nation && <NationBadge nation={ev.nation} />}
										<span className="eemts-cal-prog-pill" translate="no">
											<span>{ev.programName}</span>
										</span>
									</div>
								</div>
								<div className="eemts-cal-list-action">
									<span className="eemts-cal-more-btn" aria-label={tr('Inspect')}>
										<Icon name="arrowUpRight" className="eemts-icon-sm" />
									</span>
								</div>
							</div>
						);
					})}
				</div>
			) : (
				<div className="eemts-cal-events-scroller" ref={scrollerRef}>
					{displaySlice.map((ev) => {
						const sDt = parseIsoDate(ev.startDate);
						const eDt = parseIsoDate(ev.endDate || ev.startDate);
						const startShort = sDt ? fmtDate(sDt, { month: 'short', day: 'numeric' }) : ev.startDate;
						const endShort =
							eDt && ev.endDate !== ev.startDate
								? ` – ${fmtDate(eDt, { month: 'short', day: 'numeric' })}`
								: '';
						const natTone = nationToneClass(ev.nation);
						return (
							<article
								key={`${ev.kind}-${ev.code}`}
								className={`eemts-cal-event-card ${eventToneClass(ev)}${natTone ? ` ${natTone}` : ''}`}
								role="button"
								tabIndex={0}
								onClick={() => openRecord(ev)}
								onKeyDown={(e) => onCardKeyDown(e, ev)}
							>
								<div>
									<div className="tw-flex tw-justify-between tw-items-center tw-gap-2 tw-mb-3">
										<span className="eemts-cal-white-date-pill eemts-tabular">
											<Icon name="calendar" />
											<span>
												{startShort}
												{endShort}
											</span>
										</span>
									</div>
									<h6 className="eemts-cal-event-title tw-mb-2" title={ev.title} translate="no">
										{ev.title}
									</h6>
									<div className="eemts-cal-event-sub tw-mb-3">
										{ev.location && (
											<>
												<span translate="no">{ev.location}</span> ·{' '}
											</>
										)}
										<span>{ev.detailMetric}</span>
									</div>
								</div>
								<div className="tw-flex tw-justify-between tw-items-center tw-gap-2 tw-pt-2 tw-border-t tw-border-eemts-border">
									<span className="eemts-cal-prog-pill tw-truncate" translate="no">
										<span className="tw-truncate">{ev.programName}</span>
									</span>
									{ev.nation && <NationBadge nation={ev.nation} />}
								</div>
							</article>
						);
					})}
				</div>
			)}
		</div>
	);
}

class StripBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };
	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}
	override componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error('[EEMTS React] UpcomingEventsStrip failed.', error, info.componentStack);
		maybeAutoRecover(error);
	}
	override render(): ReactNode {
		return this.state.failed ? (
			<div className="tw-my-2">
				<RecoveryPanel title="Upcoming events strip could not load" />
			</div>
		) : (
			this.props.children
		);
	}
}

export function mountUpcomingEventsStrip(doc: Document = document): Root | null {
	const section = doc.getElementById('eemts-dashboard-upcoming-events-section');
	if (!section) return null;
	let host = section.querySelector<HTMLElement>(`:scope > [${ROOT_ATTR}="upcoming-events"]`);
	if (!host) {
		host = doc.createElement('div');
		host.setAttribute(ROOT_ATTR, 'upcoming-events');
		section.prepend(host);
	}
	section.classList.add(OWNED_CLASS);
	const root = createRoot(host);
	root.render(
		<StrictMode>
			<StripBoundary>
				<UpcomingEventsStrip />
			</StripBoundary>
		</StrictMode>,
	);
	return root;
}
