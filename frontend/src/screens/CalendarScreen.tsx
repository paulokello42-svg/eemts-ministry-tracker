/**
 * Calendar tab (#pane-calendar), migrated from assets/js/calendar-hub.js.
 *
 * Month / Week / Agenda views of workshops and implementations, with type, status and text filters,
 * event pinning (POST /calendar/pin-toggle through the shared legacy action) and a details modal.
 * The legacy module keeps running on its hidden pane; this screen reads the same legacy state.
 */
import { useCallback, useDeferredValue, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FlagImg } from '../components/FlagImg';
import { Icon } from '../components/Icon';
import { Modal } from '../ui';
import { rovingTabProps } from '../components/rovingTabs';
import { useDismiss } from '../components/useDismiss';
import { tr } from '../i18n';
import { CALENDAR_JUMP_EVENT, getLegacy } from '../legacy';
import { LoadErrorAlert } from '../components/LoadErrorAlert';
import { useLegacyState } from '../useLegacyState';
import {
	WEEKDAYS,
	addDays,
	agendaItems,
	buildDateIndex,
	countByType,
	filterEvents,
	fmtRangeShort,
	jumpTarget,
	longDate,
	monthCells,
	normalizeEvents,
	pad2,
	pillClass,
	pillTag,
	shiftCursor,
	startOfWeekMonday,
	toIsoDate,
	weekCells,
	type CalendarEvent,
	type DayEntry,
	type GridCell,
	type StatusFilter,
	type TypeFilter,
	type ViewMode,
} from './calendar/model';

type Ctx = { canEnterRecords?: boolean; canApproveRecords?: boolean; isAdmin?: boolean } | null;

type ModalState = { kind: 'event'; ev: CalendarEvent } | { kind: 'day'; iso: string; events: CalendarEvent[] } | null;

const TYPE_TABS: Array<{ id: TypeFilter; label: string }> = [
	{ id: 'all', label: 'All Events' },
	{ id: 'workshop', label: 'Workshops' },
	{ id: 'implementation', label: 'Implementations' },
	{ id: 'pinned', label: 'Pinned Events' },
];

const localToday = (): Date => {
	const d = new Date();
	return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

function EventPill({ entry, iso, onOpen }: { entry: DayEntry; iso: string; onOpen: (ev: CalendarEvent) => void }) {
	const { ev } = entry;
	return (
		<button
			type="button"
			className={`eemts-cal-pill-item ${pillClass(ev)}${entry.isContinuation ? ' is-cont' : ''}`}
			title={`${ev.title} (${ev.programName})`}
			onClick={(e) => {
				e.stopPropagation();
				onOpen(ev);
			}}
		>
			{ev.isPinned && <Icon name="pin" className="eemts-icon-xs tw-shrink-0" />}
			<span className="eemts-cal-pill-txt">{ev.title}</span>
			<span className="eemts-cal-pill-tag eemts-tabular">{pillTag(ev, iso)}</span>
		</button>
	);
}

function DayCell({ cell, entries, isToday, week, onDay, onEvent }: { cell: GridCell; entries: DayEntry[]; isToday: boolean; week: boolean; onDay: (iso: string) => void; onEvent: (ev: CalendarEvent) => void }) {
	const visible = week ? entries : entries.slice(0, 3);
	const extra = entries.length - visible.length;
	return (
		<div
			className={`eemts-cal-cell${week ? ' is-week-cell' : ''}${cell.inMonth ? '' : ' is-outside'}${isToday ? ' is-today' : ''}`}
			data-cal-cell-iso={cell.iso}
			onClick={() => onDay(cell.iso)}
		>
			<div className="eemts-cal-cell-top">
				<button
					type="button"
					className="eemts-cal-day-badge eemts-tabular"
					aria-label={longDate(cell.iso)}
					onClick={(e) => {
						e.stopPropagation();
						onDay(cell.iso);
					}}
				>
					{cell.day}
				</button>
			</div>
			<div className="eemts-cal-cell-events">
				{visible.map((entry) => (
					<EventPill key={entry.ev.id} entry={entry} iso={cell.iso} onOpen={onEvent} />
				))}
				{extra > 0 && (
					<button
						type="button"
						className="eemts-cal-more-link"
						onClick={(e) => {
							e.stopPropagation();
							onDay(cell.iso);
						}}
					>{`${extra} more...`}</button>
				)}
				{week && !entries.length && (
					<div className="tw-text-eemts-muted tw-text-center tw-py-6" style={{ fontSize: '0.74rem' }}>
						—
					</div>
				)}
			</div>
		</div>
	);
}

function GridView({ cells, byDate, todayIso, week, onDay, onEvent }: { cells: GridCell[]; byDate: Map<string, DayEntry[]>; todayIso: string; week: boolean; onDay: (iso: string) => void; onEvent: (ev: CalendarEvent) => void }) {
	return (
		<>
			<div className="eemts-cal-wk-row">
				{WEEKDAYS.map((w) => (
					<div className="eemts-cal-wk-cell" key={w}>
						{w}
					</div>
				))}
			</div>
			<div className={`eemts-cal-month-grid${week ? ' is-week-grid' : ''}`}>
				{cells.map((c) => (
					<DayCell key={c.iso} cell={c} entries={byDate.get(c.iso) ?? []} isToday={c.iso === todayIso} week={week} onDay={onDay} onEvent={onEvent} />
				))}
			</div>
		</>
	);
}

function AgendaView({
	events,
	cursor,
	onEvent,
	onPin,
	hasFilters,
	onClearFilters,
}: {
	events: CalendarEvent[];
	cursor: Date;
	onEvent: (ev: CalendarEvent) => void;
	onPin: (ev: CalendarEvent) => void;
	hasFilters: boolean;
	onClearFilters: () => void;
}) {
	const items = agendaItems(events, cursor);
	if (!items.length) {
		return (
			<div className="tw-p-6">
				<div className="eemts-gov-empty">
					<div>No ministry events match the current filter.</div>
					{hasFilters && (
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-mt-2" onClick={onClearFilters}>
							Clear Filters
						</button>
					)}
				</div>
			</div>
		);
	}
	return (
		<div className="tw-p-4 md:tw-p-6 tw-flex tw-flex-col tw-gap-2">
			{items.map((it) =>
				it.type === 'gap' ? (
					<div className="eemts-cal-gap-divider" key={it.key}>
						<span>{`Open schedule window · ${it.days} days available`}</span>
					</div>
				) : (
					<div
						key={it.ev.id}
						className={`eemts-cal-agenda-row${it.ev.isPinned ? ' is-pinned-row' : ''}`}
						onClick={() => onEvent(it.ev)}
					>
						<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2">
							<button
								type="button"
								className="eemts-rx-row-trigger tw-flex tw-items-center tw-gap-4 tw-flex-wrap"
								onClick={(e) => {
									e.stopPropagation();
									onEvent(it.ev);
								}}
							>
								<span className="eemts-cal-agenda-date eemts-tabular">{fmtRangeShort(it.ev.startDate, it.ev.endDate)}</span>
								<strong className="tw-text-eemts-text">{it.ev.title}</strong>
								{it.ev.isPinned && (
									<span className="eemts-badge-gold tw-inline-flex tw-items-center tw-gap-1">
										<Icon name="pin" />
										Pinned
									</span>
								)}
							</button>
							<div className="tw-flex tw-items-center tw-gap-2">
								{it.ev.nation && (
									<span className="eemts-ui-small tw-font-semibold tw-text-eemts-text">
										<FlagImg nation={it.ev.nation} className="eemts-real-flag-xs" decorative />
										{it.ev.nation}
									</span>
								)}
								<span className="eemts-cal-prog-pill">
									<span>{it.ev.programName}</span>
								</span>
								<button
									type="button"
									className={`eemts-ui-btn eemts-ui-btn-sm eemts-cal-pin-icon-btn${it.ev.isPinned ? ' is-pinned' : ''}`}
									title={it.ev.isPinned ? 'Unpin event' : 'Mark event as pinned'}
									aria-label={it.ev.isPinned ? `Unpin ${it.ev.code}` : `Pin ${it.ev.code}`}
									aria-pressed={it.ev.isPinned}
									onClick={(e) => {
										e.stopPropagation();
										onPin(it.ev);
									}}
								>
									<Icon name="pin" />
								</button>
							</div>
						</div>
						<div className="eemts-cal-proportional-bar-row tw-mt-2">
							<div className="eemts-cal-proportional-track">
								<div className="eemts-cal-proportional-fill" style={{ width: `${it.barPct}%`, background: it.ev.brandPrimary || '#003595' }} />
							</div>
							<span className="eemts-ui-small tw-text-eemts-muted eemts-tabular">{it.durationDays === 1 ? '1 day' : `${it.durationDays} days`}</span>
						</div>
					</div>
				),
			)}
		</div>
	);
}

function AddEventMenu({ onAdd }: { onAdd: (kind: 'workshop' | 'implementation') => void }) {
	const [open, setOpen] = useState(false);
	/** Fixed position measured from the button: the calendar card clips its overflow, which cut the menu off. */
	const [place, setPlace] = useState<CSSProperties>({});
	const ref = useRef<HTMLDivElement>(null);
	const btnRef = useRef<HTMLButtonElement>(null);
	const close = useCallback(() => {
		setOpen(false);
		btnRef.current?.focus();
	}, []);
	useDismiss(ref, open, close);
	// A fixed menu would drift from its button, so it closes on scroll or resize instead.
	useEffect(() => {
		if (!open) return;
		const shut = () => setOpen(false);
		window.addEventListener('scroll', shut, true);
		window.addEventListener('resize', shut);
		return () => {
			window.removeEventListener('scroll', shut, true);
			window.removeEventListener('resize', shut);
		};
	}, [open]);
	const toggle = () => {
		if (!open && btnRef.current) {
			const r = btnRef.current.getBoundingClientRect();
			const rtl = document.documentElement.dir === 'rtl';
			setPlace({ position: 'fixed', top: r.bottom + 4, zIndex: 1060, margin: 0, ...(rtl ? { left: Math.max(8, r.left), right: 'auto' } : { right: Math.max(8, window.innerWidth - r.right), left: 'auto' }) });
		}
		setOpen((o) => !o);
	};
	const pick = (kind: 'workshop' | 'implementation') => {
		setOpen(false);
		onAdd(kind);
	};
	return (
		<div className="eemts-ui-menu-anchor" ref={ref}>
			<button
				ref={btnRef}
				type="button"
				className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary tw-font-semibold eemts-ui-caret tw-inline-flex tw-items-center tw-gap-1"
				aria-haspopup="menu"
				aria-expanded={open}
				onClick={toggle}
			>
				<Icon name="plus" />
				<span>{tr('Add Event')}</span>
			</button>
			<ul className={`eemts-ui-menu is-end eemts-dropdown-menu${open ? ' is-open' : ''}`} style={open ? place : undefined}>
				<li>
					<button type="button" className="eemts-ui-menu-item eemts-ui-small tw-font-semibold tw-py-2 tw-flex tw-items-center tw-gap-2" onClick={() => pick('workshop')}>
						<Icon name="calendarPlus" className="eemts-icon-xs eemts-text-blue" /> Schedule Workshop
					</button>
				</li>
				<li>
					<button type="button" className="eemts-ui-menu-item eemts-ui-small tw-font-semibold tw-py-2 tw-flex tw-items-center tw-gap-2" onClick={() => pick('implementation')}>
						<Icon name="church" className="eemts-icon-xs eemts-text-green" /> Schedule Implementation
					</button>
				</li>
			</ul>
		</div>
	);
}

function EventDetails({ ev }: { ev: CalendarEvent }) {
	const row = (label: string, value: ReactNode, tabular = false) => (
		<div className="eemts-gov-record-row">
			<span className="eemts-gov-record-lbl">{label}</span>
			<span className={`eemts-gov-record-val${tabular ? ' eemts-tabular' : ''}`}>{value}</span>
		</div>
	);
	return (
		<div className="eemts-gov-record-grid">
			{row('Event Type', `${ev.kindLabel} (${ev.status})`)}
			{row('Reference Code', ev.code, true)}
			{row('Training Program', ev.programName)}
			{ev.nation &&
				row(
					'Nation',
					<>
						<FlagImg nation={ev.nation} className="eemts-real-flag-xs" decorative />
						{ev.nation}
					</>,
				)}
			{row('Venue / Location', ev.location || 'Confirmed Venue')}
			{row('Dates', fmtRangeShort(ev.startDate, ev.endDate), true)}
			{ev.participants > 0 && row('Participants', ev.participants.toLocaleString(), true)}
		</div>
	);
}

export function CalendarScreen() {
	const legacy = getLegacy();
	const workshops = useLegacyState((s) => s.workshops);
	const implementations = useLegacyState((s) => s.implementations);
	const programs = useLegacyState((s) => s.programs);
	const activeProgramId = useLegacyState((s) => s.activeProgramId);
	const pinnedCodes = useLegacyState((s) => s.pinnedRecordCodes ?? []);
	const isLoading = useLegacyState((s) => Boolean(s.isLoading && !s.hasLoadedData));
	const ctx = useLegacyState((s) => s.context) as Ctx;

	const [viewMode, setViewMode] = useState<ViewMode>(() => (window.innerWidth < 640 ? 'agenda' : 'month'));
	const [cursor, setCursor] = useState<Date>(() => {
		const t = localToday();
		return new Date(t.getFullYear(), t.getMonth(), 1);
	});
	const [type, setType] = useState<TypeFilter>('all');
	const [status, setStatus] = useState<StatusFilter>('all');
	const [query, setQuery] = useState('');
	const deferredQuery = useDeferredValue(query);
	const [modal, setModal] = useState<ModalState>(null);
	const [pinBusy, setPinBusy] = useState(false);
	const closeModal = useCallback(() => setModal(null), []);

	// The global Year / From filters move the calendar (legacy EEMTS_CalendarHub.jumpToDate).
	useEffect(() => {
		const onJump = (e: Event) => {
			const dt = jumpTarget((e as CustomEvent<{ target?: string }>).detail?.target);
			if (dt) setCursor(dt);
		};
		window.addEventListener(CALENDAR_JUMP_EVENT, onJump);
		return () => window.removeEventListener(CALENDAR_JUMP_EVENT, onJump);
	}, []);

	const today = localToday();
	const todayIso = toIsoDate(today);
	const all = normalizeEvents({ workshops, implementations, programs, activeProgramId, pinnedCodes });
	const counts = countByType(all);
	const filtered = filterEvents(all, { type, status, query: deferredQuery }, todayIso);
	const byDate = buildDateIndex(filtered);
	const canAdd = Boolean(ctx?.canEnterRecords || ctx?.isAdmin);
	const canPin = Boolean(ctx?.canEnterRecords || ctx?.canApproveRecords || ctx?.isAdmin);

	// Keep an open event modal in step with pin changes and data refreshes.
	const modalEvent = modal?.kind === 'event' ? (all.find((e) => e.id === modal.ev.id) ?? modal.ev) : null;

	const openEvent = (ev: CalendarEvent) => setModal({ kind: 'event', ev });
	const openDay = (iso: string) => setModal({ kind: 'day', iso, events: (byDate.get(iso) ?? []).map((d) => d.ev) });
	const add = (kind: 'workshop' | 'implementation', startDate?: string) => {
		setModal(null);
		if (kind === 'workshop') legacy.actions.addWorkshop(startDate);
		else legacy.actions.addImplementation(startDate);
	};
	const togglePin = async (ev: CalendarEvent) => {
		setPinBusy(true);
		try {
			await legacy.actions.togglePin(ev.code);
		} finally {
			setPinBusy(false);
		}
	};

	const weekStart = startOfWeekMonday(cursor);
	const hasFilters = type !== 'all' || status !== 'all' || query.trim() !== '';
	const clearFilters = () => {
		setType('all');
		setStatus('all');
		setQuery('');
	};

	const loadError = useLegacyState((s) => (s.hasLoadedData ? '' : s.loadError || ''));
	if (loadError) return <LoadErrorAlert message={loadError} />;
	return (
		<div className="eemts-rx-calendar">
			<div className="eemts-cal-single-toolbar tw-mb-4">
				<div className="eemts-seg-pills tw-shrink-0" role="tablist" aria-label="Event type">
					{TYPE_TABS.map((t, idx) => (
						<button
							key={t.id}
							type="button"
							{...rovingTabProps(idx, TYPE_TABS.findIndex((x) => x.id === type), TYPE_TABS.length, (i) => setType(TYPE_TABS[i]!.id))}
							aria-selected={type === t.id}
							aria-controls="eemts-rx-cal-panel"
							className={`eemts-seg-pill${type === t.id ? ' is-active' : ''}`}
							onClick={() => setType(t.id)}
						>
							<span>{tr(t.label)}</span> <span className="eemts-tabular tw-opacity-75 tw-ms-1">{`(${counts[t.id]})`}</span>
						</button>
					))}
				</div>
				<div className="eemts-cal-toolbar-right">
					<select className="eemts-ui-control eemts-ui-select eemts-ui-control-sm eemts-cal-view-sel" aria-label="Filter Event Status" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
						<option value="all">All Statuses</option>
						<option value="upcoming">Upcoming &amp; Ongoing</option>
						<option value="completed">Completed / Graduated</option>
					</select>
					<div className="eemts-cal-search-wrap">
						<Icon name="search" className="eemts-icon-xs tw-text-eemts-muted" />
						<input type="text" className="eemts-cal-search-input" placeholder="Search events, churches, cities..." aria-label="Search events" value={query} onChange={(e) => setQuery(e.target.value)} />
					</div>
				</div>
			</div>

			<section className="eemts-card tw-p-0 tw-overflow-hidden tw-mb-6" aria-label="Ministry Calendar">
				<div className="eemts-cal-board-head">
					<div className="tw-flex tw-items-center tw-gap-4">
						<button type="button" className="eemts-cal-date-tile" title="Today's Date — Click to jump to Today" onClick={() => setCursor(localToday())}>
							<span className="eemts-cal-tile-mon">{today.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}</span>
							<span className="eemts-cal-tile-day eemts-tabular">{pad2(today.getDate())}</span>
						</button>
						<div>
							<h4 className="eemts-card-title tw-mb-0">{cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h4>
							{viewMode === 'week' && <div className="eemts-card-sub eemts-tabular">{fmtRangeShort(toIsoDate(weekStart), toIsoDate(addDays(weekStart, 6)))}</div>}
						</div>
					</div>

					<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap tw-ms-auto">
						<div className="eemts-cal-nav-group" role="group" aria-label="Calendar Navigation">
							<button type="button" className="eemts-cal-grp-btn" aria-label="Previous period" onClick={() => setCursor((c) => shiftCursor(c, viewMode, -1))}>
								<Icon name="chevronLeft" />
							</button>
							<button type="button" className="eemts-cal-grp-btn is-today" onClick={() => setCursor(localToday())}>
								{tr('Today')}
							</button>
							<button type="button" className="eemts-cal-grp-btn" aria-label="Next period" onClick={() => setCursor((c) => shiftCursor(c, viewMode, 1))}>
								<Icon name="chevronRight" />
							</button>
						</div>

						<div className="eemts-view-switcher" role="group" aria-label="Calendar View Mode">
							{(['month', 'week', 'agenda'] as const).map((m) => (
								<button key={m} type="button" className={`eemts-view-btn${viewMode === m ? ' is-active' : ''}`} aria-pressed={viewMode === m} onClick={() => setViewMode(m)}>
									{m === 'month' ? 'Month' : m === 'week' ? 'Week' : 'Agenda'}
								</button>
							))}
						</div>

						{canAdd && <AddEventMenu onAdd={(k) => add(k)} />}
					</div>
				</div>

				<div id="eemts-rx-cal-panel" role="tabpanel" className="eemts-rx-cal-canvas">
					{isLoading && !all.length ? (
						<div className="tw-p-6" aria-busy="true" aria-label="Loading calendar">
							<div className="eemts-skel tw-mb-4" style={{ height: 42, width: '100%' }} />
							<div className="eemts-skel tw-mb-2" style={{ height: 180, width: '100%' }} />
						</div>
					) : viewMode === 'agenda' ? (
						<AgendaView events={filtered} cursor={cursor} onEvent={openEvent} onPin={(ev) => void togglePin(ev)} hasFilters={hasFilters} onClearFilters={clearFilters} />
					) : (
						<>
							{hasFilters && !filtered.length && (
								<div className="tw-px-4 md:tw-px-6 tw-pt-4">
									<div className="eemts-gov-empty tw-py-2">
										No events match the current filter.{' '}
										<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-link tw-p-0 tw-ms-1 tw-font-semibold" onClick={clearFilters}>
											Clear Filters
										</button>
									</div>
								</div>
							)}
							<GridView cells={viewMode === 'week' ? weekCells(cursor) : monthCells(cursor)} byDate={byDate} todayIso={todayIso} week={viewMode === 'week'} onDay={openDay} onEvent={openEvent} />
						</>
					)}
				</div>
			</section>

			<Modal
				open={modal !== null}
				onClose={closeModal}
				eyebrow={modalEvent ? modalEvent.kindLabel.toUpperCase() : 'SCHEDULED EVENTS'}
				title={modalEvent ? modalEvent.title : modal?.kind === 'day' ? longDate(modal.iso) : ''}
				footer={
					modalEvent ? (
						<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap">
							{canPin && modalEvent.code && (
								<button
									type="button"
									className={`eemts-ui-btn eemts-ui-btn-sm ${modalEvent.isPinned ? 'eemts-btn-light-blue' : 'eemts-btn-outline'} tw-font-semibold tw-inline-flex tw-items-center tw-gap-1`}
									disabled={pinBusy}
									aria-pressed={modalEvent.isPinned}
									onClick={() => void togglePin(modalEvent)}
								>
									<Icon name="pin" />
									<span>{modalEvent.isPinned ? 'Pinned (Unpin)' : 'Mark as Pinned'}</span>
								</button>
							)}
							<button
								type="button"
								className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary tw-font-semibold"
								onClick={() => {
									setModal(null);
									legacy.actions.openRecordInTab(modalEvent.kind, modalEvent.code);
								}}
							>
								{`Open in ${modalEvent.kind === 'workshop' ? 'Workshops' : 'Implementations'}`}
							</button>
						</div>
					) : undefined
				}
			>
				{modalEvent ? (
					<EventDetails ev={modalEvent} />
				) : modal?.kind === 'day' && modal.events.length ? (
					<div className="tw-flex tw-flex-col tw-gap-2">
						{modal.events.map((ev) => (
							<div
								key={ev.id}
								className="eemts-cal-event-card tw-p-4"
								role="button"
								tabIndex={0}
								onClick={() => openEvent(ev)}
								onKeyDown={(e) => {
									if (e.key === 'Enter' || e.key === ' ') {
										e.preventDefault();
										openEvent(ev);
									}
								}}
							>
								<div className="tw-flex tw-justify-between tw-items-center tw-mb-1">
									<strong className="eemts-ui-small tw-text-eemts-text">{ev.title}</strong>
									<span className="eemts-cal-code-pill eemts-tabular">{ev.code}</span>
								</div>
								<div className="eemts-card-sub">
									{ev.nation && <FlagImg nation={ev.nation} className="eemts-real-flag-xs" decorative />}
									{`${ev.nation ? `${ev.nation} · ` : ''}${ev.programName} · ${ev.status}`}
								</div>
							</div>
						))}
					</div>
				) : modal?.kind === 'day' ? (
					<div className="eemts-gov-empty">
						No events scheduled on this date.
						{canAdd && (
							<div className="tw-flex tw-flex-wrap tw-justify-center tw-gap-2 tw-mt-4">
								<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary tw-font-semibold" onClick={() => add('workshop', modal.iso)}>
									+ Schedule Workshop
								</button>
								<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-green tw-font-semibold" onClick={() => add('implementation', modal.iso)}>
									+ Schedule Implementation
								</button>
							</div>
						)}
					</div>
				) : null}
			</Modal>
		</div>
	);
}
