/**
 * Nation / Region / Continent / Global tab (#pane-restocks), migrated from renderGovernanceView() in
 * assets/js/governance-hub.js: breadcrumbs, hero and KPIs, Upcoming Events, Offered Training Programs,
 * the Continents / Regions / Nations directory and the annual targets.
 *
 * The governance hub keeps the scope, history and program filter, and loads `/governance`; this
 * screen reads them through its bridge and asks it to drill, go back, filter by program or open its
 * modals. The National Stock card (driven by state.js and shown by the hub for nation scopes) is a
 * legacy island.
 */
import { Fragment, useEffect, useId, useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { FlagImg } from '../components/FlagImg';
import { Icon } from '../components/Icon';
import { LegacyIsland } from '../components/LegacyIsland';
import { rovingTabProps } from '../components/rovingTabs';
import { getGovernanceHub, type GovernanceScope, type TeamMemberRecord, type TrainingProgram, type UpcomingEvent } from '../governance';
import { getLegacy } from '../legacy';
import { tr } from '../i18n';
import { useLegacyState } from '../useLegacyState';
import { usePaneOpened } from '../usePaneOpened';
import {
	continentPath,
	defaultDirectoryTab,
	directoryHeading,
	directoryList,
	eventDates,
	eventMetric,
	filterContinents,
	filterNations,
	filterRegions,
	filterUpcoming,
	heroKpis,
	initialEventView,
	metaPills,
	monthTabs,
	pickDay,
	pickMonth,
	safeColor,
	scopeEyebrow,
	shiftWeek,
	stripDays,
	targetBar,
	targetsSummary,
	todayEventView,
	toneClass,
	type DirectoryTab,
	type EventView,
} from './restocks/model';

const fmt = (v: unknown): string => Number(v || 0).toLocaleString();
const initials = (name: string): string =>
	name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w.charAt(0).toUpperCase())
		.join('');
/** An id usable inside url(#...). */
const svgId = (raw: string, suffix: string): string => `ee${raw.replace(/[^a-zA-Z0-9]/g, '')}${suffix}`;

/* ------------------------------------------------------------------ emblems and logos */

function ScopeEmblem({ scope }: { scope: GovernanceScope }) {
	const uid = useId();
	const name = String(scope.displayName || '');
	if (scope.scopeType === 'nation') {
		return <FlagImg nation={name} iso2={scope.iso2} className="eemts-real-flag-hero" />;
	}
	if (scope.scopeType === 'continent') {
		const grad = svgId(uid, 'cont');
		return (
			<div className="eemts-gov-globe-badge is-continent" title={`Continent: ${name}`} aria-hidden="true">
				<svg viewBox="0 0 48 48" width="34" height="34" fill="none">
					<defs>
						<linearGradient id={grad} x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
							<stop offset="0%" stopColor="#003595" />
							<stop offset="100%" stopColor="#34635c" />
						</linearGradient>
					</defs>
					<rect x="5" y="5" width="38" height="38" rx="11" fill="#ebf0f9" stroke="#cfe0f5" strokeWidth="1.4" />
					<line x1="5" y1="18" x2="43" y2="18" stroke="#d6e2f5" strokeWidth="1" />
					<line x1="5" y1="30" x2="43" y2="30" stroke="#d6e2f5" strokeWidth="1" />
					<line x1="18" y1="5" x2="18" y2="43" stroke="#d6e2f5" strokeWidth="1" />
					<line x1="30" y1="5" x2="30" y2="43" stroke="#d6e2f5" strokeWidth="1" />
					<path d={continentPath(name)} fill={`url(#${grad})`} stroke="#ffffff" strokeWidth="1.2" strokeLinejoin="round" />
				</svg>
			</div>
		);
	}
	if (scope.scopeType === 'region') {
		return (
			<div className="eemts-gov-globe-badge is-region" title={`Region: ${name}`} aria-hidden="true">
				<svg viewBox="0 0 48 48" width="34" height="34" fill="none">
					<rect x="5" y="5" width="38" height="38" rx="11" fill="#eef5f4" stroke="#cde3df" strokeWidth="1.4" />
					<path d="M10 31 Q18 22 25 26 T38 17" stroke="#81a7a1" strokeWidth="2" strokeDasharray="3 2" fill="none" />
					<line x1="16" y1="20" x2="25" y2="27" stroke="#003595" strokeWidth="1.6" />
					<line x1="25" y1="27" x2="33" y2="18" stroke="#003595" strokeWidth="1.6" />
					<circle cx="16" cy="20" r="4" fill="#003595" stroke="#ffffff" strokeWidth="1.5" />
					<circle cx="25" cy="27" r="4.5" fill="#34635c" stroke="#ffffff" strokeWidth="1.5" />
					<circle cx="33" cy="18" r="4" fill="#d3b337" stroke="#ffffff" strokeWidth="1.5" />
				</svg>
			</div>
		);
	}
	const ocean = svgId(uid, 'ocean');
	return (
		<div className="eemts-gov-globe-badge is-global" title="Global Ministry" aria-hidden="true">
			<svg viewBox="0 0 48 48" width="34" height="34" fill="none">
				<defs>
					<radialGradient id={ocean} cx="35%" cy="30%" r="70%">
						<stop offset="0%" stopColor="#3b82f6" />
						<stop offset="55%" stopColor="#003595" />
						<stop offset="100%" stopColor="#001f5c" />
					</radialGradient>
				</defs>
				<circle cx="24" cy="24" r="19" fill={`url(#${ocean})`} />
				<path d="M11 14 C14 11, 18 12, 19 16 C18 19, 15 21, 16 24 C19 26, 20 31, 17 35 C15 33, 14 28, 12 24 C10 20, 9 17, 11 14 Z" fill="#52b788" opacity="0.92" />
				<path d="M23 11 C28 10, 34 12, 37 16 C35 20, 32 21, 30 23 C33 26, 32 33, 28 36 C25 34, 24 29, 25 25 C22 22, 21 15, 23 11 Z" fill="#74c69d" opacity="0.92" />
				<path d="M33 29 C36 28, 39 30, 38 33 C36 35, 33 34, 33 29 Z" fill="#74c69d" opacity="0.92" />
				<ellipse cx="24" cy="24" rx="10" ry="19" stroke="#ffffff" strokeOpacity="0.24" strokeWidth="1" />
				<path d="M6 24 H42" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1" />
				<circle cx="24" cy="24" r="19" stroke="#93c5fd" strokeOpacity="0.45" strokeWidth="1.2" />
			</svg>
		</div>
	);
}

/** renderProminentProgramLogo(): the program's own logo, else a brand-coloured badge + wordmark. */
function ProgramLogo({ program }: { program: TrainingProgram }) {
	const uid = useId();
	const name = String(program.programName || 'EE Program');
	if (program.logoUrl) {
		return <img src={String(program.logoUrl)} alt={name} className="eemts-prog-logo-prominent" loading="lazy" />;
	}
	const prefix = String(program.codePrefix || 'EE').toUpperCase();
	const primary = safeColor(program.brandPrimary, '#003595');
	const accent = safeColor(program.brandAccent, '#4f87a9');
	const grad = svgId(uid, 'pg');
	const word = name.length > 18 ? prefix : name;
	const width = Math.max(138, Math.min(220, 62 + word.length * 8.4));
	let glyph = <path d="M12 26 C17 17, 25 13, 32 12 C28 19, 21 25, 12 26 Z" fill="#ffffff" />;
	if (prefix === 'HFK' || prefix === 'DSC') {
		glyph = (
			<>
				<circle cx="17" cy="15" r="3" fill="#ffffff" />
				<circle cx="26" cy="16" r="2.6" fill="#ffffff" />
				<path d="M11 28 C12 22, 22 22, 23 28 M21 28 C22 23, 30 23, 31 28" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" fill="none" />
			</>
		);
	} else if (prefix === 'XEE' || prefix === 'EE4G' || prefix === 'FTK') {
		glyph = (
			<>
				<path d="M14 13 L28 27 M28 13 L14 27" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" />
				<circle cx="21" cy="20" r="3.5" fill={accent} />
			</>
		);
	} else if (prefix === 'WVR') {
		glyph = <path d="M11 16 Q16 11, 21 16 T31 16 M11 23 Q16 18, 21 23 T31 23" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" fill="none" />;
	} else if (prefix === 'FLP' || prefix === 'SYF') {
		glyph = (
			<>
				<rect x="13" y="12" width="16" height="18" rx="3" fill="none" stroke="#ffffff" strokeWidth="2.4" />
				<line x1="17" y1="17" x2="25" y2="17" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
				<line x1="17" y1="22" x2="23" y2="22" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
			</>
		);
	} else if (prefix === 'PEE') {
		glyph = <path d="M21 11 L21 31 M14 18 L28 18" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" />;
	}
	return (
		<svg className="eemts-prog-svg-prominent" viewBox={`0 0 ${width} 48`} width={width} height="48" role="img" aria-label={name}>
			<defs>
				<linearGradient id={grad} x1="0" y1="0" x2="1" y2="1">
					<stop offset="0%" stopColor={primary} />
					<stop offset="100%" stopColor={accent} />
				</linearGradient>
			</defs>
			<rect x="2" y="3" width="42" height="42" rx="12" fill={`url(#${grad})`} />
			{glyph}
			<text x="54" y="29" fontFamily="Open Sans" fontSize="15.5" fontWeight="700" letterSpacing="-0.2" className="eemts-rx-prog-word">
				{word}
			</text>
		</svg>
	);
}

/* ------------------------------------------------------------------ sections */

function Breadcrumbs({ scope }: { scope: GovernanceScope }) {
	const history = useLegacyState(() => getGovernanceHub()?.getHistory() ?? []);
	if (!history.length) return null;
	return (
		<nav className="eemts-gov-breadcrumb tw-mb-4" aria-label="Scope">
			{history.map((h, idx) => (
				<Fragment key={`${h.scopeType}:${h.scopeKey}:${idx}`}>
					<button type="button" className="eemts-gov-crumb-btn" onClick={() => getGovernanceHub()?.goToCrumb(idx)}>
						{h.displayName}
					</button>
					<span className="eemts-gov-crumb-sep">/</span>
				</Fragment>
			))}
			<span className="eemts-gov-crumb-current">{scope.displayName}</span>
		</nav>
	);
}

function Hero({ scope }: { scope: GovernanceScope }) {
	const isNation = scope.scopeType === 'nation';
	const nd = isNation ? scope.nationalDirector : null;
	return (
		<>
			<section className="eemts-card tw-p-6 tw-mb-6">
				<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-4">
					<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-4">
						<ScopeEmblem scope={scope} />
						<div>
							<div className="eemts-section-eyebrow tw-mb-1">{scopeEyebrow(scope.scopeType)}</div>
							<h2 className="eemts-gov-title tw-mb-2">{scope.displayName}</h2>
							<div className="tw-flex tw-flex-wrap tw-gap-2">
								{metaPills(scope).map((p, i) => (
									<span key={i} className={p.cls}>
										{p.text}
									</span>
								))}
							</div>
						</div>
					</div>
					<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
						{nd ? (
							<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-light-blue tw-font-semibold tw-inline-flex tw-items-center tw-gap-2" onClick={() => getGovernanceHub()?.openNationalDirector()}>
								{nd.avatarUrl ? <img src={String(nd.avatarUrl)} alt={nd.fullName} className="eemts-nd-btn-avatar" /> : <span className="eemts-nd-btn-initials">{initials(String(nd.fullName || ''))}</span>}
								<span>National Director: {nd.fullName}</span>
							</button>
						) : null}
						{scope.canEdit && isNation ? (
							<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={() => getGovernanceHub()?.openProfileEditor()}>
								<Icon name="pencil" className="eemts-icon-xs tw-me-1" />
								Edit Status &amp; Registration
							</button>
						) : null}
					</div>
				</div>
			</section>
			<div className="tw-grid tw-grid-cols-12 tw-gap-4 md:tw-gap-6 tw-mb-6">
				{heroKpis(scope).map((k) => (
					<div key={k.icon} className="tw-col-span-6 md:tw-col-span-3">
						<div className="eemts-mini-kpi">
							<div className="eemts-mini-kpi-icon">
								<Icon name={k.icon} className="eemts-icon-md" />
							</div>
							<div className="eemts-mini-kpi-val">{fmt(k.value)}</div>
							<div className="eemts-mini-kpi-lbl">{k.label}</div>
						</div>
					</div>
				))}
			</div>
		</>
	);
}

function EventCard({ ev, onOpen }: { ev: UpcomingEvent; onOpen: () => void }) {
	const dates = eventDates(ev);
	return (
		<article
			className={`eemts-cal-event-card ${toneClass(ev)}`}
			role="button"
			tabIndex={0}
			aria-label={`${String(ev.title || 'Event')} (${dates.start})`}
			onClick={onOpen}
			onKeyDown={(e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					onOpen();
				}
			}}
		>
			<div>
				<div className="tw-flex tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
					<span className="eemts-cal-white-date-pill eemts-tabular">
						<Icon name="calendar" />
						<span>
							{dates.start}
							{dates.rangeEnd}
						</span>
					</span>
				</div>
				<h6 className="eemts-cal-event-title tw-mb-2" title={String(ev.title || '')}>
					{ev.title}
				</h6>
				<div className="eemts-cal-event-sub tw-mb-4">
					{ev.location ? (
						<>
							<span>{ev.location}</span> ·{' '}
						</>
					) : null}
					<span>{eventMetric(ev)}</span>
				</div>
			</div>
			<div className="tw-flex tw-justify-between tw-items-center tw-gap-2 tw-pt-2 tw-border-0 tw-border-t tw-border-solid tw-border-eemts-border">
				<span className="eemts-cal-prog-pill tw-truncate">
					<span className="tw-truncate">{ev.programName}</span>
				</span>
				{ev.nationName ? (
					<span className="eemts-nation-badge">
						<FlagImg nation={String(ev.nationName)} iso2={ev.iso2} className="eemts-real-flag-xs" decorative />
						<span>{ev.nationName}</span>
					</span>
				) : null}
			</div>
		</article>
	);
}

function EventRow({ ev, onOpen }: { ev: UpcomingEvent; onOpen: () => void }) {
	const dates = eventDates(ev);
	return (
		<div
			className={`eemts-cal-list-row ${toneClass(ev)}`}
			role="button"
			tabIndex={0}
			aria-label={`${String(ev.title || 'Event')} (${dates.start})`}
			onClick={onOpen}
			onKeyDown={(e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					onOpen();
				}
			}}
		>
			<div className="eemts-cal-list-date eemts-tabular">
				<div className="tw-font-bold eemts-text-blue">{dates.start}</div>
				<div className="tw-text-eemts-muted" style={{ fontSize: '0.7rem' }}>
					to
				</div>
				<div className="tw-font-semibold tw-text-eemts-text">{dates.listEnd}</div>
			</div>
			<div className="eemts-cal-list-meta">
				<div className="tw-flex tw-items-center tw-gap-1 tw-text-eemts-muted eemts-ui-small tw-mb-1">
					<Icon name="users" className="eemts-icon-xs tw-shrink-0" />
					<span className="tw-truncate">{eventMetric(ev)}</span>
				</div>
				<div className="tw-flex tw-items-center tw-gap-1 tw-text-eemts-muted eemts-ui-small tw-truncate">
					<Icon name="mapPin" className="eemts-icon-xs tw-shrink-0" />
					<span className="tw-truncate">
						{String(ev.location || ev.nationName || 'National Venue')} · {dates.duration}
					</span>
				</div>
			</div>
			<div className="eemts-cal-list-main">
				<div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
					<span className="eemts-cal-list-title tw-truncate" title={String(ev.title || '')}>
						{ev.title}
					</span>
				</div>
				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
					{ev.nationName ? (
						<>
							<FlagImg nation={String(ev.nationName)} iso2={ev.iso2} className="eemts-real-flag-xs" decorative />
							<span className="eemts-ui-small tw-font-semibold tw-text-eemts-text">{ev.nationName}</span>
						</>
					) : null}
					<span className="eemts-cal-prog-pill">
						<span>{ev.programName}</span>
					</span>
				</div>
			</div>
			<div className="eemts-cal-list-action">
				<span className="eemts-cal-more-btn" aria-hidden="true">
					<Icon name="arrowUpRight" className="eemts-icon-sm" />
				</span>
			</div>
		</div>
	);
}

function UpcomingEvents({ events, mode, onMode }: { events: UpcomingEvent[]; mode: 'carousel' | 'list'; onMode: (m: 'carousel' | 'list') => void }) {
	const [view, setView] = useState<EventView>(() => initialEventView(events, new Date()));
	// Like initializeEventStrip(): every fresh load of the scope starts the strip again.
	const lastEvents = useRef(events);
	useEffect(() => {
		if (lastEvents.current === events) return;
		lastEvents.current = events;
		setView(initialEventView(events, new Date()));
	}, [events]);

	const scroller = useRef<HTMLDivElement>(null);
	const touch = useRef<{ x: number; y: number } | null>(null);
	const today = new Date();
	const filtered = filterUpcoming(events, view, today);
	const shown = filtered.slice(0, 28);
	const isCarousel = mode !== 'list';
	const open = (ev: UpcomingEvent) => getGovernanceHub()?.openUpcomingEvent(events.indexOf(ev));
	const scrollBy = (dir: 1 | -1) => {
		const sc = scroller.current;
		if (sc && typeof sc.scrollBy === 'function') sc.scrollBy({ left: dir * Math.max(280, sc.clientWidth * 0.75), behavior: 'smooth' });
	};
	const onTouchStart = (e: TouchEvent) => {
		const t = e.touches[0];
		touch.current = t ? { x: t.clientX, y: t.clientY } : null;
	};
	const onTouchEnd = (e: TouchEvent) => {
		const start = touch.current;
		const t = e.changedTouches[0];
		touch.current = null;
		if (!start || !t) return;
		const dx = t.clientX - start.x;
		const dy = t.clientY - start.y;
		if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) setView((v) => shiftWeek(v, dx < 0 ? 1 : -1));
	};

	const months = monthTabs(view, today);
	return (
		<section className="eemts-card tw-p-6 tw-mb-6" aria-label="Upcoming Events">
			<div className="eemts-cal-months-bar tw-mb-4" role="tablist" aria-label="Select Month">
				{months.map((m, idx) => (
					<button
						key={m.ym}
						type="button"
						{...rovingTabProps(idx, months.findIndex((x) => x.active), months.length, (i) => setView((v) => pickMonth(v, months[i]!.ym)))}
						aria-selected={m.active}
						className={`eemts-cal-month-tab${m.active ? ' is-active' : ''}${m.current ? ' is-current-month' : ''}`}
						onClick={() => setView((v) => pickMonth(v, m.ym))}
					>
						{m.label}
					</button>
				))}
			</div>
			<div className="eemts-cal-strip-shell tw-mb-6">
				<div className="eemts-cal-strip-row">
					<button type="button" className="eemts-cal-nav-arrow" aria-label="Previous week" onClick={() => setView((v) => shiftWeek(v, -1))}>
						<Icon name="chevronLeft" className="eemts-icon-sm" />
					</button>
					<div className="eemts-cal-days-grid" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
						{stripDays(view, events, today).map((d) => (
							<button
								key={d.iso}
								type="button"
								aria-pressed={d.isSelected}
								title={d.isToday ? `Today (${d.iso})` : d.iso}
								className={`eemts-cal-day-pill${d.isSelected ? ' is-selected' : ''}${d.isToday ? ' is-today' : ''}${d.isWeekend ? ' is-weekend' : ''}${d.hasEvents ? ' has-events' : ''}`}
								onClick={() => setView((v) => pickDay(v, d.iso))}
							>
								<span className="eemts-cal-day-wd">{d.weekday}</span>
								<span className="eemts-cal-day-num eemts-tabular">{d.day}</span>
								<span className="eemts-cal-day-dot" aria-hidden="true" />
							</button>
						))}
					</div>
					<button type="button" className="eemts-cal-nav-arrow" aria-label="Next week" onClick={() => setView((v) => shiftWeek(v, 1))}>
						<Icon name="chevronRight" className="eemts-icon-sm" />
					</button>
				</div>
			</div>
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
				<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap">
					<span className="eemts-cal-header-icon">
						<Icon name="calendar" className="eemts-icon-sm" />
					</span>
					<h5 className="eemts-card-title tw-mb-0">{tr('Schedule Overview')}</h5>
					<span className="eemts-soft-badge">
						{fmt(filtered.length)} Event{filtered.length === 1 ? '' : 's'}
					</span>
				</div>
				<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap eemts-ev-toolbar-wrap">
					<div className="tw-flex tw-items-center tw-gap-2 eemts-ev-primary-controls">
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-light-blue tw-font-semibold" title="Jump to Today / Current Events" onClick={() => setView(todayEventView(new Date()))}>
							Today
						</button>
						<div className="eemts-view-switcher" role="group" aria-label="Events Layout Mode">
							<button type="button" className={`eemts-view-btn${!isCarousel ? ' is-active' : ''}`} aria-pressed={!isCarousel} onClick={() => onMode('list')}>
								<Icon name="list" /> <span>List</span>
							</button>
							<button type="button" className={`eemts-view-btn${isCarousel ? ' is-active' : ''}`} aria-pressed={isCarousel} onClick={() => onMode('carousel')}>
								<Icon name="columns" /> <span>Carousel</span>
							</button>
						</div>
					</div>
					<div className="tw-flex tw-items-center tw-gap-2 eemts-ev-secondary-controls">
						{isCarousel ? (
							<div className="eemts-ui-btn-group tw-shrink-0" role="group" aria-label="Scroll Events">
								<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-px-2" title="Scroll Backward" aria-label="Scroll Backward" onClick={() => scrollBy(-1)}>
									<Icon name="arrowLeft" />
								</button>
								<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-px-2" title="Scroll Forward" aria-label="Scroll Forward" onClick={() => scrollBy(1)}>
									<Icon name="arrowRight" />
								</button>
							</div>
						) : null}
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-inline-flex tw-items-center tw-gap-1" onClick={() => getLegacy().actions.showTab('calendar')}>
							<span>Calendar</span>
							<Icon name="arrowUpRight" />
						</button>
					</div>
				</div>
			</div>
			{!shown.length ? (
				<div className="eemts-gov-empty">
					No workshops or implementations scheduled for this selection. Click <strong>Today</strong> to view active events.
				</div>
			) : isCarousel ? (
				<div className="eemts-cal-events-scroller" ref={scroller}>
					{shown.map((ev, i) => (
						<EventCard key={`${String(ev.code || '')}:${i}`} ev={ev} onOpen={() => open(ev)} />
					))}
				</div>
			) : (
				<div className="tw-flex tw-flex-col tw-gap-2">
					{shown.slice(0, 8).map((ev, i) => (
						<EventRow key={`${String(ev.code || '')}:${i}`} ev={ev} onOpen={() => open(ev)} />
					))}
				</div>
			)}
		</section>
	);
}

function TrainingPrograms({ scope }: { scope: GovernanceScope }) {
	const selectedId = useLegacyState(() => Number(getGovernanceHub()?.getSelectedProgramId() || 0));
	const progs = scope.trainingPrograms ?? [];
	const active = selectedId > 0 ? progs.find((p) => Number(p.programId) === selectedId) : undefined;
	if (!progs.length && scope.scopeType !== 'nation') return null;
	const actions = (
		<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap">
			{active ? (
				<>
					<span className="eemts-badge-blue">{active.programName}</span>
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={() => getGovernanceHub()?.selectProgram(selectedId)}>
						All Programs
					</button>
				</>
			) : null}
			{scope.canManagePrograms ? (
				<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={() => getGovernanceHub()?.openManagePrograms()}>
					<Icon name="layers" className="eemts-icon-xs tw-me-1" />
					Offered Programs
				</button>
			) : null}
		</div>
	);
	return (
		<section className="eemts-card tw-p-6 md:tw-p-12 tw-mb-6">
			<div className={`tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 ${progs.length ? 'tw-mb-6' : 'tw-mb-4'}`}>
				<h5 className="eemts-card-title tw-mb-0">{tr('Offered Training Programs')}</h5>
				{actions}
			</div>
			{progs.length ? (
				<div className="eemts-prog-logo-showcase">
					{progs.map((p) => {
						const isSelected = Number(p.programId) === selectedId;
						return (
							<button
								key={String(p.programId)}
								type="button"
								className={`eemts-prog-logo-prominent-btn${isSelected ? ' is-selected' : ''}`}
								title={String(p.programName || '')}
								aria-label={String(p.programName || '')}
								aria-pressed={isSelected}
								onClick={() => getGovernanceHub()?.selectProgram(Number(p.programId))}
							>
								<ProgramLogo program={p} />
							</button>
						);
					})}
				</div>
			) : (
				<div className="eemts-gov-empty">No offered training programs selected yet.</div>
			)}
		</section>
	);
}

function DirCard({ scopeType, scopeKey, children }: { scopeType: 'continent' | 'region' | 'nation'; scopeKey: string; children: ReactNode }) {
	const go = () => void getGovernanceHub()?.openScope(scopeType, scopeKey);
	return (
		<div className="tw-col-span-12 md:tw-col-span-6 xl:tw-col-span-4">
			<article
				className="eemts-gov-dir-card tw-h-full"
				role="button"
				tabIndex={0}
				aria-label={`Open ${scopeKey}`}
				onClick={go}
				onKeyDown={(e) => {
					if (e.key === 'Enter' || e.key === ' ') {
						e.preventDefault();
						go();
					}
				}}
			>
				{children}
			</article>
		</div>
	);
}

function FlagRibbon({ flags }: { flags?: Array<{ iso2?: string; name?: string }> }) {
	return (
		<div className="eemts-gov-flag-ribbon is-sm">
			{(flags ?? []).map((f, i) => (
				<FlagImg key={`${String(f.iso2 || f.name || '')}:${i}`} nation={String(f.name || '')} iso2={f.iso2} className="eemts-real-flag-ribbon-sm" />
			))}
		</div>
	);
}

function Directory({ scope, tab, onTab }: { scope: GovernanceScope; tab: DirectoryTab; onTab: (t: DirectoryTab) => void }) {
	const [query, setQuery] = useState('');
	if (scope.scopeType === 'nation') return null;
	const list = directoryList(scope.scopeType, tab);
	const continents = scope.continents ?? [];
	const regions = scope.regions ?? [];
	const nations = scope.nations ?? [];
	const segTabs: Array<{ id: DirectoryTab; label: string }> =
		scope.scopeType === 'global'
			? [
					{ id: 'continents', label: `Continents (${continents.length})` },
					{ id: 'nations', label: `Nations (${nations.length})` },
				]
			: scope.scopeType === 'continent'
				? [
						{ id: 'regions', label: `Regions (${regions.length})` },
						{ id: 'nations', label: `Nations (${nations.length})` },
					]
				: [];

	let grid: ReactNode;
	if (list === 'continents') {
		const rows = filterContinents(continents, query);
		grid = rows.length ? (
			<div className="tw-grid tw-grid-cols-12 tw-gap-4">
				{rows.map((ct) => (
					<DirCard key={ct.continentName} scopeType="continent" scopeKey={ct.continentName}>
						<div className="tw-flex tw-justify-between tw-items-center tw-mb-2">
							<FlagRibbon flags={ct.flags} />
							<span className="eemts-badge-blue">{fmt(ct.nationsCount)} Nations</span>
						</div>
						<h6 className="eemts-card-title tw-mb-2">{ct.continentName}</h6>
						<div className="eemts-gov-dir-metrics">
							<span><strong>{fmt(ct.workshops)}</strong> Workshops</span>
							<span><strong>{fmt(ct.churches)}</strong> Churches</span>
							<span><strong>{fmt(ct.participants)}</strong> Reached</span>
						</div>
					</DirCard>
				))}
			</div>
		) : (
			<div className="eemts-gov-empty">
				<div>No continents match your search.</div>
				{query && (
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-mt-2" onClick={() => setQuery('')}>
						Clear search
					</button>
				)}
			</div>
		);
	} else if (list === 'regions') {
		const rows = filterRegions(regions, query);
		grid = rows.length ? (
			<div className="tw-grid tw-grid-cols-12 tw-gap-4">
				{rows.map((rg) => (
					<DirCard key={rg.regionName} scopeType="region" scopeKey={rg.regionName}>
						<div className="tw-flex tw-justify-between tw-items-center tw-mb-2">
							<FlagRibbon flags={rg.flags} />
							<span className="eemts-badge-blue">{fmt(rg.nationsCount)} Nations</span>
						</div>
						<h6 className="eemts-card-title tw-mb-1">{rg.regionName}</h6>
						<div className="eemts-card-sub tw-mb-4">{rg.director ? `Regional Director: ${rg.director}` : 'Regional Scope'}</div>
						<div className="eemts-gov-dir-metrics">
							<span><strong>{fmt(rg.workshops)}</strong> Workshops</span>
							<span><strong>{fmt(rg.churches)}</strong> Churches</span>
							<span><strong>{fmt(rg.stories)}</strong> Stories</span>
						</div>
					</DirCard>
				))}
			</div>
		) : (
			<div className="eemts-gov-empty">
				<div>No regions match your search.</div>
				{query && (
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-mt-2" onClick={() => setQuery('')}>
						Clear search
					</button>
				)}
			</div>
		);
	} else {
		const rows = filterNations(nations, query);
		grid = rows.length ? (
			<div className="tw-grid tw-grid-cols-12 tw-gap-4">
				{rows.map((nat) => (
					<DirCard key={nat.nationName} scopeType="nation" scopeKey={nat.nationName}>
						<div className="tw-flex tw-items-center tw-gap-2 tw-mb-2">
							<FlagImg nation={nat.nationName} iso2={nat.iso2} className="eemts-real-flag-sm" decorative />
							<div>
								<h6 className="eemts-card-title tw-mb-0">{nat.nationName}</h6>
								<div className="eemts-card-sub">{`${nat.multiplyingStatus || 'Emerging Nation'}${nat.multiplyingYear ? ` · ${String(nat.multiplyingYear)}` : ''}`}</div>
							</div>
						</div>
						<div className="eemts-card-sub tw-mb-4">{(nat.leadersList ?? []).length ? (nat.leadersList ?? []).map((l) => l.name).join(' · ') : 'National Ministry'}</div>
						<div className="eemts-gov-dir-metrics">
							<span><strong>{fmt(nat.workshops)}</strong> WS</span>
							<span><strong>{fmt(nat.churches)}</strong> Churches</span>
							<span><strong>{fmt(nat.participants)}</strong> Reached</span>
							<span><strong>{fmt(nat.stories)}</strong> Stories</span>
						</div>
					</DirCard>
				))}
			</div>
		) : (
			<div className="eemts-gov-empty">
				<div>No nations match your search.</div>
				{query && (
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-mt-2" onClick={() => setQuery('')}>
						Clear search
					</button>
				)}
			</div>
		);
	}

	return (
		<section className="eemts-card tw-p-6 tw-mb-6">
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
				<h5 className="eemts-card-title tw-mb-0">{directoryHeading(scope.scopeType)}</h5>
				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
					<input
						type="search"
						className="eemts-ui-control eemts-ui-control-sm eemts-pill-input eemts-rx-search-input"
						placeholder="Filter directory..."
						aria-label="Filter directory"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
					/>
					{segTabs.length ? (
						<div className="eemts-seg-pills" role="group" aria-label="Directory">
							{segTabs.map((t) => (
								<button key={t.id} type="button" aria-pressed={list === t.id} className={`eemts-seg-pill${list === t.id ? ' is-active' : ''}`} onClick={() => onTab(t.id)}>
									{t.label}
								</button>
							))}
						</div>
					) : null}
				</div>
			</div>
			{grid}
		</section>
	);
}

function AnnualTargets({ scope }: { scope: GovernanceScope }) {
	if (scope.scopeType !== 'nation') return null;
	const targets = scope.targets ?? [];
	const sum = targetsSummary(targets);
	return (
		<section className="eemts-card tw-p-4 md:tw-p-6 tw-mb-6">
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
				<div>
					<h5 className="eemts-card-title tw-mb-0">{tr('Annual Training Targets & Progress')}</h5>
				</div>
				<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap">
					<span className="eemts-period-chip eemts-tabular">
						{fmt(sum.completed)} / {fmt(sum.total)} Events ({sum.pct}%)
					</span>
					{scope.canEdit ? (
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary tw-font-semibold" onClick={() => getGovernanceHub()?.openStrategicPlan()}>
							<Icon name="target" className="eemts-icon-xs tw-me-1" />
							Set / Update Plan
						</button>
					) : null}
				</div>
			</div>
			<div className="eemts-runway-track tw-mb-6" style={{ height: 12 }} role="progressbar" aria-label="Annual training targets progress" aria-valuenow={sum.pct} aria-valuemin={0} aria-valuemax={100}>
				<div className="eemts-runway-fill" style={{ width: `${sum.pct}%` }} />
			</div>
			{targets.length ? (
				<div className="tw-grid tw-grid-cols-12 tw-gap-4">
					{targets.map((t) => {
						const bar = targetBar(t);
						return (
							<div key={String(t.programId)} className="tw-col-span-12 md:tw-col-span-6 xl:tw-col-span-4">
								<button type="button" className="eemts-sp-prog tw-w-full tw-text-start" onClick={() => getGovernanceHub()?.selectProgram(Number(t.programId))}>
									<div className="tw-flex tw-justify-between tw-items-center eemts-ui-small tw-mb-1">
										<span className="tw-font-semibold tw-text-eemts-text tw-truncate tw-pe-2">{t.programName}</span>
										{bar.hasTarget ? <span className={`tw-font-bold eemts-tabular ${bar.done ? 'eemts-text-green' : 'eemts-text-blue'}`}>{`${bar.pct}%`}</span> : <span className="eemts-soft-badge">No Target Set</span>}
									</div>
									<div className="eemts-card-sub eemts-tabular tw-mb-2" style={{ fontSize: '0.74rem' }}>
										{`${fmt(t.completed)} / ${fmt(t.target)} events completed`}
									</div>
									<div className="eemts-sp-bar-track">
										<div className="eemts-sp-bar-fill" style={{ width: `${bar.width}%`, background: safeColor(bar.color, '#003595') }} />
									</div>
								</button>
							</div>
						);
					})}
				</div>
			) : (
				<div className="eemts-gov-empty">No annual training event targets set yet.</div>
			)}
		</section>
	);
}

function TeamSection({ scope }: { scope: GovernanceScope }) {
	const [teamTab, setTeamTab] = useState<'board' | 'staff'>('board');
	const [statusFilter, setStatusFilter] = useState<'Current' | 'Left' | 'All'>('Current');

	if (scope.scopeType !== 'nation') {
		if (!scope.teamSummary) return null;
		const ts = scope.teamSummary;
		const byNation = ts.byNation ?? [];
		return (
			<section className="eemts-card tw-p-6 tw-mb-6">
				<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
					<h5 className="eemts-card-title tw-mb-0">{tr('Board & Staff Overview')}</h5>
					<span className="eemts-soft-badge">View Only</span>
				</div>
				<div className="tw-grid tw-grid-cols-12 tw-gap-4 tw-mb-4">
					<div className="tw-col-span-6 md:tw-col-span-4">
						<div className="eemts-mini-kpi">
							<div className="eemts-mini-kpi-val eemts-tabular">{fmt(ts.totalBoard)}</div>
							<div className="eemts-mini-kpi-lbl">Total Board Members</div>
						</div>
					</div>
					<div className="tw-col-span-6 md:tw-col-span-4">
						<div className="eemts-mini-kpi">
							<div className="eemts-mini-kpi-val eemts-tabular">{fmt(ts.totalStaff)}</div>
							<div className="eemts-mini-kpi-lbl">Total Staff Members</div>
						</div>
					</div>
					<div className="tw-col-span-12 md:tw-col-span-4">
						<div className="eemts-mini-kpi">
							<div className="eemts-mini-kpi-val eemts-tabular">{fmt(ts.combinedTotal)}</div>
							<div className="eemts-mini-kpi-lbl">Combined Active Team</div>
						</div>
					</div>
				</div>
				{byNation.length ? (
					<div className="tw-grid tw-grid-cols-12 tw-gap-4">
						{byNation.map((nr) => {
							const tot = Number(nr.boardCount || 0) + Number(nr.staffCount || 0);
							return (
								<div key={nr.nationName} className="tw-col-span-12 md:tw-col-span-6 xl:tw-col-span-4">
									<article
										className="eemts-gov-dir-card tw-h-full"
										role="button"
										tabIndex={0}
										aria-label={`Open ${nr.nationName} team overview`}
										onClick={() => void getGovernanceHub()?.openScope('nation', nr.nationName)}
										onKeyDown={(e) => {
											if (e.key === 'Enter' || e.key === ' ') {
												e.preventDefault();
												void getGovernanceHub()?.openScope('nation', nr.nationName);
											}
										}}
									>
										<div className="tw-flex tw-items-center tw-justify-between tw-gap-2 tw-mb-2">
											<div className="tw-flex tw-items-center tw-gap-2">
												<FlagImg nation={nr.nationName} iso2={nr.iso2} className="eemts-real-flag-sm" decorative />
												<strong className="eemts-card-title tw-mb-0">{nr.nationName}</strong>
											</div>
											<span className="eemts-soft-badge eemts-tabular">{fmt(tot)} Total</span>
										</div>
										<div className="eemts-gov-dir-metrics">
											<span>
												<strong>{fmt(nr.boardCount)}</strong> Board
											</span>
											<span>
												<strong>{fmt(nr.staffCount)}</strong> Staff
											</span>
										</div>
									</article>
								</div>
							);
						})}
					</div>
				) : (
					<div className="eemts-gov-empty">No nation team records available in this scope yet.</div>
				)}
			</section>
		);
	}

	if (!scope.team) return null;
	const custom = scope.team.custom ?? [];
	const portalStaff = scope.team.portalStaff ?? [];
	const boardList: TeamMemberRecord[] = custom
		.filter((m) => m.group_type === 'board')
		.map((m) => ({
			id: m.id,
			groupType: 'board',
			fullName: String(m.full_name || ''),
			roleTitle: String(m.role_title || ''),
			phoneNumber: String(m.phone_number || ''),
			yearJoined: String(m.year_joined || ''),
			expertiseArea: String(m.expertise_area || ''),
			memberStatus: String(m.member_status || 'Current'),
			yearLeft: String(m.year_left || ''),
			isPortal: false,
		}));
	const staffList: TeamMemberRecord[] = [
		...portalStaff.map((u) => ({
			id: u.id,
			groupType: 'staff' as const,
			fullName: String(u.fullName || ''),
			roleTitle: String(u.roleTitle || ''),
			phoneNumber: String(u.phoneNumber || ''),
			yearJoined: String(u.yearJoined || ''),
			expertiseArea: String(u.expertiseArea || 'Portal Ministry Staff'),
			memberStatus: 'Current',
			yearLeft: '',
			isPortal: true,
		})),
		...custom
			.filter((m) => m.group_type === 'staff')
			.map((m) => ({
				id: m.id,
				groupType: 'staff' as const,
				fullName: String(m.full_name || ''),
				roleTitle: String(m.role_title || ''),
				phoneNumber: String(m.phone_number || ''),
				yearJoined: String(m.year_joined || ''),
				expertiseArea: String(m.expertise_area || ''),
				memberStatus: String(m.member_status || 'Current'),
				yearLeft: String(m.year_left || ''),
				isPortal: false,
			})),
	];

	const activeList = teamTab === 'board' ? boardList : staffList;
	const filtered = activeList.filter((m) => {
		if (statusFilter === 'Current') return (m.memberStatus || 'Current') === 'Current';
		if (statusFilter === 'Left') return m.memberStatus === 'Left';
		return true;
	});

	return (
		<section className="eemts-card tw-p-6 tw-mb-6">
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
				<h5 className="eemts-card-title tw-mb-0">{tr('National Team')}</h5>
				{scope.canManageTeam ? (
					<div className="tw-flex tw-flex-wrap tw-gap-2">
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={() => getGovernanceHub()?.openAddTeamMember?.('board')}>
							<Icon name="plus" className="eemts-icon-xs tw-me-1" />
							Add Board
						</button>
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary tw-font-semibold" onClick={() => getGovernanceHub()?.openAddTeamMember?.('staff')}>
							<Icon name="plus" className="eemts-icon-xs tw-me-1" />
							Add Staff
						</button>
					</div>
				) : null}
			</div>

			<div className="tw-grid tw-grid-cols-12 tw-gap-4 tw-mb-6">
				<div className="tw-col-span-12 md:tw-col-span-6">
					<button type="button" className={`eemts-team-cat-card tw-w-full tw-text-start${teamTab === 'board' ? ' is-selected' : ''}`} aria-pressed={teamTab === 'board'} onClick={() => setTeamTab('board')}>
						<div className="tw-flex tw-justify-between tw-items-center">
							<div>
								<h6 className="eemts-card-title tw-mb-1">{tr('National Board')}</h6>
								<div className="eemts-team-cat-count eemts-tabular">
									{fmt(boardList.length)} <span className="eemts-card-sub tw-font-normal">Members</span>
								</div>
							</div>
							<span className="eemts-team-cat-cta">
								View Board <Icon name="arrowUpRight" className="eemts-icon-xs" />
							</span>
						</div>
					</button>
				</div>
				<div className="tw-col-span-12 md:tw-col-span-6">
					<button type="button" className={`eemts-team-cat-card tw-w-full tw-text-start${teamTab === 'staff' ? ' is-selected' : ''}`} aria-pressed={teamTab === 'staff'} onClick={() => setTeamTab('staff')}>
						<div className="tw-flex tw-justify-between tw-items-center">
							<div>
								<h6 className="eemts-card-title tw-mb-1">{tr('National Staff')}</h6>
								<div className="eemts-team-cat-count eemts-tabular">
									{fmt(staffList.length)} <span className="eemts-card-sub tw-font-normal">Members</span>
								</div>
							</div>
							<span className="eemts-team-cat-cta">
								View Staff <Icon name="arrowUpRight" className="eemts-icon-xs" />
							</span>
						</div>
					</button>
				</div>
			</div>

			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
				<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{teamTab === 'board' ? 'National Board Roster' : 'National Staff Roster'}</div>
				<div className="eemts-seg-pills" role="group" aria-label="Filter team status">
					{(['Current', 'Left', 'All'] as const).map((st) => (
						<button key={st} type="button" className={`eemts-seg-pill${statusFilter === st ? ' is-active' : ''}`} aria-pressed={statusFilter === st} onClick={() => setStatusFilter(st)}>
							{st}
						</button>
					))}
				</div>
			</div>

			<div className="eemts-ui-table-wrap">
				<table className="eemts-ui-table eemts-airy-table tw-align-middle tw-mb-0">
					<thead>
						<tr>
							<th>{tr('Name')}</th>
							<th>{tr('Role')}</th>
							<th>{tr('Phone Number')}</th>
							<th>{tr('Year Joined')}</th>
							<th>{tr('Area of Expertise')}</th>
							<th>{tr('Status')}</th>
							<th className="tw-text-end">{tr('Action')}</th>
						</tr>
					</thead>
					<tbody>
						{filtered.length ? (
							filtered.map((m, idx) => {
								const isLeft = m.memberStatus === 'Left';
								return (
									<tr key={`${m.isPortal ? 'p' : 'c'}-${m.id ?? idx}`}>
										<td>
											<button type="button" className="eemts-rx-row-trigger tw-inline-flex tw-items-center tw-gap-2" onClick={() => getGovernanceHub()?.openTeamMember?.(m)}>
												<span className="eemts-gov-avatar-sm">{initials(m.fullName)}</span>
												<span className="tw-font-semibold tw-text-eemts-text">{m.fullName}</span>
											</button>
										</td>
										<td>{m.roleTitle}</td>
										<td className="eemts-tabular">{m.phoneNumber || '—'}</td>
										<td className="eemts-tabular">{m.yearJoined || '—'}</td>
										<td>{m.expertiseArea || '—'}</td>
										<td>
											{isLeft ? (
												<span className="eemts-soft-badge">{m.yearLeft ? `Left (${m.yearLeft})` : 'Left'}</span>
											) : (
												<span className="eemts-badge-green-soft">Current</span>
											)}
										</td>
										<td className="tw-text-end tw-whitespace-nowrap">
											{scope.canManageTeam && !m.isPortal ? (
												<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" onClick={() => getGovernanceHub()?.openEditTeamMember?.(m)}>
													Edit
												</button>
											) : (
												<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" onClick={() => getGovernanceHub()?.openTeamMember?.(m)}>
													Details
												</button>
											)}
										</td>
									</tr>
								);
							})
						) : (
							<tr>
								<td colSpan={7} className="tw-text-center tw-text-eemts-muted tw-py-6">
									No {statusFilter.toLowerCase()} members in this list.
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>
		</section>
	);
}

function Skeleton() {
	return (
		<div aria-busy="true" aria-label="Loading ministry workspace">
			<div className="eemts-card tw-p-6 tw-mb-6">
				<div className="eemts-skel eemts-skel-lg tw-mb-2" style={{ width: '38%' }} />
				<div className="eemts-skel" style={{ width: '55%' }} />
			</div>
			<div className="tw-grid tw-grid-cols-12 tw-gap-4 md:tw-gap-6 tw-mb-6">
				{[0, 1, 2, 3].map((i) => (
					<div key={i} className="tw-col-span-6 md:tw-col-span-3">
						<div className="eemts-mini-kpi">
							<div className="eemts-skel tw-mb-2" style={{ width: 36, height: 36, borderRadius: 10 }} />
							<div className="eemts-skel eemts-skel-lg tw-mb-2" style={{ width: '50%' }} />
							<div className="eemts-skel" style={{ width: '75%' }} />
						</div>
					</div>
				))}
			</div>
			<div className="eemts-card tw-p-6 tw-mb-6">
				<div className="eemts-skel eemts-skel-lg tw-mb-4" style={{ width: '28%' }} />
				<div className="eemts-skel" style={{ height: 84, borderRadius: 14 }} />
			</div>
		</div>
	);
}

/* ------------------------------------------------------------------ screen */

export function RestocksScreen() {
	const scope = useLegacyState(() => getGovernanceHub()?.getCurrent() ?? null);
	const load = useLegacyState(() => getGovernanceHub()?.getLoadState() ?? { loading: false, error: '' });
	const [mode, setMode] = useState<'carousel' | 'list'>('carousel');
	/** The directory tab picked for one scope; a new scope opens on its default, like loadScope(). */
	const [dirPick, setDirPick] = useState<{ scopeId: string; tab: DirectoryTab } | null>(null);

	// The hub loads its first scope when its tab is first opened by a signed-in user.
	const signedIn = useLegacyState((s) => Boolean(s.context));
	const opened = usePaneOpened('restocks');
	useEffect(() => {
		if (!signedIn || !opened) return;
		const hub = getGovernanceHub();
		if (hub && !hub.getCurrent() && !hub.getLoadState().loading) void hub.ensureLoaded();
	}, [signedIn, opened]);

	const scopeId = scope ? `${scope.scopeType}:${scope.scopeKey}` : '';
	const dirTab = dirPick && dirPick.scopeId === scopeId ? dirPick.tab : defaultDirectoryTab(scope?.scopeType ?? 'global');

	let body: ReactNode;
	if (load.error) {
		body = (
			<div className="eemts-card tw-p-6 tw-mb-6 eemts-rx-danger-text eemts-ui-small" role="alert">
				Unable to load ministry workspace: {load.error}{' '}
				<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-ms-2" onClick={() => void getGovernanceHub()?.reload()}>
					<Icon name="refresh" className="eemts-icon-xs tw-me-1" />
					Retry
				</button>
			</div>
		);
	} else if (load.loading || !scope) {
		body = <Skeleton />;
	} else {
		body = (
			<div className="eemts-scope-entering" key={scopeId}>
				<Hero scope={scope} />
				<UpcomingEvents events={scope.upcoming ?? EMPTY_EVENTS} mode={mode} onMode={setMode} />
				<TrainingPrograms scope={scope} />
				<Directory scope={scope} tab={dirTab} onTab={(tab) => setDirPick({ scopeId, tab })} />
				<TeamSection scope={scope} />
				<AnnualTargets scope={scope} />
			</div>
		);
	}

	return (
		<div className="eemts-rx-governance">
			{scope && !load.loading ? <Breadcrumbs scope={scope} /> : null}
			{body}
			<div style={load.loading || Boolean(load.error) || !scope ? { display: 'none' } : undefined}>
				<LegacyIsland selector="#eemts-nation-stock-anchor" />
			</div>
		</div>
	);
}

const EMPTY_EVENTS: UpcomingEvent[] = [];
