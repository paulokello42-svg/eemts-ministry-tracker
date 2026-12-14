import { act } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GovernanceHub, GovernanceScope, UpcomingEvent } from '../src/governance';
import type { LegacyState } from '../src/legacy';
import { RestocksScreen } from '../src/screens/RestocksScreen';
import {
	continentPath,
	eventDates,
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
	toIsoDate,
	todayEventView,
	toneClass,
} from '../src/screens/restocks/model';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeGovernanceHub, makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Monday 15 June 2026, local time. */
const TODAY = new Date(2026, 5, 15, 10, 30);

const EV = (over: Partial<UpcomingEvent>): UpcomingEvent => ({ code: 'X', title: 'Event', eventKind: 'workshop', status: 'Scheduled', programName: 'EE Classic', nationName: 'Kenya', iso2: 'ke', ...over });
const LATER = EV({ code: 'C', title: 'Pinned rally', eventKind: 'pinned', startDate: '2026-07-20', endDate: '2026-07-20' });
const WEEK = EV({ code: 'B', title: 'Church launch', eventKind: 'implementation', startDate: '2026-06-17', endDate: '2026-06-17' });
const LIVE = EV({ code: 'A', title: 'Nairobi workshop', startDate: '2026-06-14', endDate: '2026-06-16', location: 'Nairobi' });
const DONE = EV({ code: 'D', title: 'Finished', status: 'Completed', startDate: '2026-06-10', endDate: '2026-06-20' });
const OLD = EV({ code: 'E', title: 'Year-long cohort', eventKind: 'implementation', startDate: '2026-01-01', endDate: '2026-12-31' });
/** Sorted by start date, as the server sends `upcoming`. */
const EVENTS = [OLD, DONE, LIVE, WEEK, LATER];
const codes = (list: UpcomingEvent[]) => list.map((e) => e.code);

describe('governance model (same rules as governance-hub.js)', () => {
	it('names the scope and picks the continent silhouette', () => {
		expect(scopeEyebrow('nation')).toBe('NATIONAL MINISTRY');
		expect(scopeEyebrow('global')).toBe('GLOBAL MINISTRY');
		expect(continentPath('Asia Pacific')).toBe(continentPath('Asia'));
		expect(continentPath('Latin America')).toBe(continentPath('South America'));
		expect(continentPath('Anywhere')).toBe(continentPath('Africa'));
		expect(continentPath('Europe')).not.toBe(continentPath('Africa'));
	});

	it('builds nation and multi-nation meta pills, and KPI labels', () => {
		const nation: GovernanceScope = { scopeType: 'nation', scopeKey: 'Kenya', profile: { multiplyingStatus: 'Multiplying', multiplyingYear: 2019, eeStartedYear: 1985, govRegNumber: 'NGO-1' } };
		expect(metaPills(nation).map((p) => p.text)).toEqual(['Multiplying · 2019', 'EE Since 1985', 'Registered NGO / FBO', 'Ref: NGO-1']);
		const global: GovernanceScope = { scopeType: 'global', scopeKey: 'global', nations: [{ nationName: 'Kenya' }, { nationName: 'Peru' }], continents: [{ continentName: 'Africa' }], scopeLeaders: [{ role: 'President', name: 'J. Doe' }] };
		expect(metaPills(global).map((p) => p.text)).toEqual(['2 Nations', '1 Continents', 'President: J. Doe']);
		const kpis = heroKpis({ scopeType: 'nation', scopeKey: 'Kenya', stats: { workshopsTotal: 12, workshopsCompleted: 9, implOngoing: 3, implGraduated: 1200 } });
		expect(kpis[0]).toEqual({ icon: 'presentation', value: 12, label: '9 completed workshops' });
		expect(kpis[2]?.label).toBe(`3 ongoing · ${(1200).toLocaleString()} graduated`);
	});

	it('starts the strip three days before today, or before a future first event', () => {
		expect(toIsoDate(initialEventView([WEEK], TODAY).stripStart)).toBe('2026-06-14');
		expect(toIsoDate(initialEventView([LIVE], TODAY).stripStart)).toBe('2026-06-12');
		expect(toIsoDate(initialEventView([], TODAY).stripStart)).toBe('2026-06-12');
		expect(initialEventView([], TODAY)).toMatchObject({ selectedDate: null, monthFilter: 'ALL' });
	});

	it('lists live, then this week, then later events, hiding finished and stale ones', () => {
		const view = todayEventView(TODAY);
		expect(codes(filterUpcoming(EVENTS, view, TODAY))).toEqual(['A', 'B', 'C']);
		// Nothing upcoming: the last 16 events instead.
		expect(codes(filterUpcoming([DONE, OLD], view, TODAY))).toEqual(['D', 'E']);
	});

	it('filters by picked day (spanning events, 120-day cap) and by month', () => {
		const day = pickDay(todayEventView(TODAY), '2026-06-15');
		expect(codes(filterUpcoming(EVENTS, day, TODAY))).toEqual(['D', 'A']);
		expect(pickDay(day, '2026-06-15').selectedDate).toBeNull();
		const july = pickMonth(todayEventView(TODAY), '2026-07');
		expect(toIsoDate(july.stripStart)).toBe('2026-07-01');
		expect(codes(filterUpcoming(EVENTS, july, TODAY))).toEqual(['C']);
	});

	it('marks months and strip days', () => {
		const view = todayEventView(TODAY);
		const months = monthTabs(view, TODAY);
		expect(months).toHaveLength(12);
		expect(months.filter((m) => m.current).map((m) => m.ym)).toEqual(['2026-06']);
		expect(months.some((m) => m.active)).toBe(false);
		const days = stripDays(view, EVENTS, TODAY);
		expect(days.map((d) => d.iso)).toEqual(['2026-06-12', '2026-06-13', '2026-06-14', '2026-06-15', '2026-06-16', '2026-06-17', '2026-06-18']);
		expect(days.find((d) => d.isToday)).toMatchObject({ iso: '2026-06-15', weekday: 'Today', isSelected: true });
		expect(days.filter((d) => d.hasEvents).map((d) => d.iso)).toEqual(['2026-06-14', '2026-06-17']);
		expect(days.filter((d) => d.isWeekend).map((d) => d.iso)).toEqual(['2026-06-13', '2026-06-14']);
		expect(toIsoDate(shiftWeek(view, -1).stripStart)).toBe('2026-06-05');
	});

	it('picks tones and date labels', () => {
		expect([LATER, WEEK, LIVE, DONE].map(toneClass)).toEqual(['is-tone-pinned', 'is-tone-implementation', 'is-tone-workshop', 'is-tone-milestone']);
		expect(eventDates(LIVE)).toEqual({ start: 'Jun 14', rangeEnd: ' – Jun 16', listEnd: 'Jun 16', duration: '3 days' });
		expect(eventDates(WEEK)).toEqual({ start: 'Jun 17', rangeEnd: '', listEnd: '2026', duration: '1 day' });
	});

	it('filters the directory', () => {
		expect(filterContinents([{ continentName: 'Africa' }, { continentName: 'Asia' }], ' AFR ').map((c) => c.continentName)).toEqual(['Africa']);
		expect(filterRegions([{ regionName: 'East Africa', director: 'Ann' }, { regionName: 'West Africa' }], 'ann').map((r) => r.regionName)).toEqual(['East Africa']);
		const nations = [
			{ nationName: 'Kenya', region: 'East Africa', leadersList: [{ name: 'Peter' }] },
			{ nationName: 'Ghana', region: 'West Africa' },
		];
		expect(filterNations(nations, 'peter').map((n) => n.nationName)).toEqual(['Kenya']);
		expect(filterNations(nations, 'west').map((n) => n.nationName)).toEqual(['Ghana']);
		expect(filterNations(nations, '')).toHaveLength(2);
	});

	it('sums targets and colours bars, accepting only hex brand colours', () => {
		expect(targetsSummary([{ programId: 1, target: 4, completed: 3 }, { programId: 2, target: 0, completed: 2 }])).toEqual({ total: 4, completed: 5, pct: 100 });
		expect(targetsSummary([])).toEqual({ total: 0, completed: 0, pct: 0 });
		expect(targetBar({ programId: 1, target: 4, pct: 150, brandPrimary: '#4f87a9' })).toEqual({ hasTarget: true, done: true, pct: 150, width: 100, color: '#34635c' });
		expect(targetBar({ programId: 1, target: 4, pct: 50, brandPrimary: '#4f87a9' }).color).toBe('#4f87a9');
		expect(targetBar({ programId: 1, target: 0, pct: 0 })).toMatchObject({ hasTarget: false, width: 0 });
		expect(safeColor('#4f87a9', '#003595')).toBe('#4f87a9');
		expect(safeColor('red;background:url(x)', '#003595')).toBe('#003595');
	});
});

describe('RestocksScreen', () => {
	let hub: ReturnType<typeof makeGovernanceHub>;
	let legacy: ReturnType<typeof makeLegacy>;

	const NATION = (over: Partial<GovernanceScope> = {}): GovernanceScope => ({
		scopeType: 'nation',
		scopeKey: 'Kenya',
		displayName: 'Kenya',
		iso2: 'ke',
		canEdit: true,
		canManagePrograms: true,
		profile: { multiplyingStatus: 'Multiplying' },
		nationalDirector: { fullName: 'Grace Wanjiru' },
		stats: { workshopsTotal: 12, workshopsCompleted: 9 },
		upcoming: EVENTS,
		trainingPrograms: [
			{ programId: 1, programName: 'EE Classic', codePrefix: 'EE', brandPrimary: '#003595' },
			{ programId: 2, programName: 'Hope for Kids', codePrefix: 'HFK', brandPrimary: 'javascript:alert(1)' },
		],
		targets: [{ programId: 2, programName: 'Hope for Kids', target: 4, completed: 2, pct: 50, brandPrimary: '#4f87a9' }],
		...over,
	});
	const GLOBAL = (over: Partial<GovernanceScope> = {}): GovernanceScope => ({
		scopeType: 'global',
		scopeKey: 'global',
		displayName: 'Global',
		upcoming: [],
		continents: [
			{ continentName: 'Africa', nationsCount: 2, flags: [{ iso2: 'ke', name: 'Kenya' }] },
			{ continentName: 'Asia', nationsCount: 1 },
		],
		nations: [
			{ nationName: 'Kenya', iso2: 'ke', leadersList: [{ name: 'Peter' }] },
			{ nationName: 'Ghana', iso2: 'gh' },
		],
		...over,
	});

	const SIGNED_IN = { context: { email: 'nd@example.org' } } as Partial<LegacyState>;
	function mount(scope: GovernanceScope | null, state: Partial<LegacyState> = SIGNED_IN, container?: HTMLElement) {
		hub = makeGovernanceHub(scope);
		legacy = makeLegacy(state);
		window.EEMTS_GovernanceHub = hub as unknown as GovernanceHub;
		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = makeUi();
		return render(<RestocksScreen />, container ? { container } : undefined);
	}
	const emit = (fn: () => void) =>
		act(() => {
			fn();
			hub.emit();
		});

	beforeEach(() => {
		__resetLegacyStoreForTests();
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(TODAY);
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		__resetLegacyStoreForTests();
		delete window.EEMTS_GovernanceHub;
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		document.body.innerHTML = '';
	});

	it('shows a skeleton while loading, asks the hub to load, then shows the scope', () => {
		const { container } = mount(null);
		expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
		expect(hub.ensureLoaded).toHaveBeenCalledTimes(1);
		emit(() => {
			hub.current = NATION();
		});
		expect(container.querySelector('[aria-busy="true"]')).toBeNull();
		expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Kenya');
	});

	it('does not load before sign-in, or before its tab is first opened', () => {
		mount(null, {});
		expect(hub.ensureLoaded).not.toHaveBeenCalled();
		cleanup();
		__resetLegacyStoreForTests();

		const pane = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'pane-restocks', className: 'eemts-tab-pane' }));
		mount(null, SIGNED_IN, pane);
		expect(hub.ensureLoaded).not.toHaveBeenCalled();
		act(() => pane.classList.add('active'));
		return waitFor(() => expect(hub.ensureLoaded).toHaveBeenCalledTimes(1));
	});

	it('shows a load error with a retry', () => {
		mount(NATION());
		emit(() => {
			hub.loadState = { loading: false, error: 'Network down' };
		});
		expect(screen.getByRole('alert').textContent).toContain('Unable to load ministry workspace: Network down');
		fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
		expect(hub.reload).toHaveBeenCalledTimes(1);
	});

	it('renders a nation hero, KPIs and targets, and opens the hub modals', () => {
		const { container } = mount(NATION());
		expect(container.textContent).toContain('NATIONAL MINISTRY');
		expect(container.querySelector('.eemts-real-flag-hero')).not.toBeNull();
		expect(container.querySelector('.eemts-mini-kpi-lbl')?.textContent).toBe('9 completed workshops');
		fireEvent.click(screen.getByRole('button', { name: /National Director: Grace Wanjiru/ }));
		expect(hub.openNationalDirector).toHaveBeenCalled();
		expect(screen.getByRole('button', { name: /National Director/ }).querySelector('.eemts-nd-btn-initials')?.textContent).toBe('GW');
		fireEvent.click(screen.getByRole('button', { name: /Edit Status & Registration/ }));
		expect(hub.openProfileEditor).toHaveBeenCalled();
		expect(container.textContent).toContain('2 / 4 Events (50%)');
		fireEvent.click(screen.getByRole('button', { name: /Set \/ Update Plan/ }));
		expect(hub.openStrategicPlan).toHaveBeenCalled();
		// Nations have no directory.
		expect(screen.queryByPlaceholderText('Filter directory...')).toBeNull();
	});

	it('hides edit controls for read-only viewers', () => {
		mount(NATION({ canEdit: false, canManagePrograms: false, nationalDirector: null }));
		expect(screen.queryByRole('button', { name: /Edit Status/ })).toBeNull();
		expect(screen.queryByRole('button', { name: /Set \/ Update Plan/ })).toBeNull();
		expect(screen.queryByRole('button', { name: /Offered Programs/ })).toBeNull();
	});

	it('shows upcoming events as cards or a list and opens them through the hub', () => {
		const { container } = mount(NATION());
		const cards = () => [...container.querySelectorAll('.eemts-cal-event-card')];
		expect(cards().map((c) => c.querySelector('h6')?.textContent)).toEqual(['Nairobi workshop', 'Church launch', 'Pinned rally']);
		expect(cards()[0]?.className).toContain('is-tone-workshop');
		expect(container.textContent).toContain('3 Events');
		fireEvent.click(cards()[1]!);
		expect(hub.openUpcomingEvent).toHaveBeenCalledWith(3);

		fireEvent.click(screen.getByRole('button', { name: 'List' }));
		expect(cards()).toHaveLength(0);
		expect(container.querySelectorAll('.eemts-cal-list-row')).toHaveLength(3);
		fireEvent.keyDown(container.querySelector('.eemts-cal-list-row')!, { key: 'Enter' });
		expect(hub.openUpcomingEvent).toHaveBeenLastCalledWith(2);

		fireEvent.click(screen.getByRole('button', { name: /Calendar/ }));
		expect(legacy.actions.showTab).toHaveBeenCalledWith('calendar');
	});

	it('filters events by strip day, month and week, and resets with Today', () => {
		const { container } = mount(NATION());
		const count = () => container.querySelector('.eemts-soft-badge')?.textContent;
		const pill = (iso: string) => container.querySelector(`.eemts-cal-day-pill[title^="${iso}"], .eemts-cal-day-pill[title$="(${iso})"]`)!;
		expect(pill('2026-06-15').className).toContain('is-today');
		expect(pill('2026-06-17').className).toContain('has-events');
		fireEvent.click(pill('2026-06-17'));
		expect(count()).toBe('2 Events');
		expect(pill('2026-06-17').className).toContain('is-selected');
		fireEvent.click(screen.getByRole('tab', { name: 'July' }));
		expect(screen.getByRole('tab', { name: 'July' }).className).toContain('is-active');
		expect(screen.getByRole('tab', { name: 'June' }).className).toContain('is-current-month');
		// Roving tab stop: only the selected month is in the Tab order; arrows move selection and focus.
		expect(screen.getAllByRole('tab').filter((t) => t.tabIndex === 0).map((t) => t.textContent)).toEqual(['July']);
		fireEvent.keyDown(screen.getByRole('tab', { name: 'July' }), { key: 'ArrowLeft' });
		expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'June' }));
		expect(screen.getByRole('tab', { name: 'June' }).getAttribute('aria-selected')).toBe('true');
		fireEvent.click(screen.getByRole('tab', { name: 'July' }));
		expect(container.querySelector('.eemts-cal-day-pill')?.getAttribute('title')).toBe('2026-07-01');
		expect(count()).toBe('1 Event');
		fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
		expect(container.querySelector('.eemts-cal-day-pill')?.getAttribute('title')).toBe('2026-07-08');
		fireEvent.click(screen.getByRole('button', { name: 'Today' }));
		expect(count()).toBe('3 Events');
		expect(container.querySelector('.eemts-cal-day-pill')?.getAttribute('title')).toBe('2026-06-12');
	});

	it('restarts the strip when the hub loads new data', () => {
		const { container } = mount(NATION());
		fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
		expect(container.querySelector('.eemts-cal-day-pill')?.getAttribute('title')).toBe('2026-06-19');
		emit(() => {
			hub.current = NATION({ upcoming: [LIVE] });
		});
		expect(container.querySelector('.eemts-cal-day-pill')?.getAttribute('title')).toBe('2026-06-12');
	});

	it('shows program logos, toggles the program filter and keeps server colours out of styles', () => {
		const { container } = mount(NATION());
		const logos = screen.getAllByRole('button', { name: /EE Classic|Hope for Kids/ }).filter((b) => b.classList.contains('eemts-prog-logo-prominent-btn'));
		expect(logos).toHaveLength(2);
		fireEvent.click(logos[1]!);
		expect(hub.selectProgram).toHaveBeenCalledWith(2);
		expect(logos[1]!.className).toContain('is-selected');
		fireEvent.click(screen.getByRole('button', { name: 'All Programs' }));
		expect(hub.selectProgram).toHaveBeenLastCalledWith(2);
		expect(hub.programId).toBe(0);
		expect(container.innerHTML).not.toContain('javascript:');
		// The wordmark takes its ink from CSS (dark mode), not a fixed fill.
		expect(container.querySelector('.eemts-rx-prog-word')?.getAttribute('fill')).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: /Offered Programs/ }));
		expect(hub.openManagePrograms).toHaveBeenCalled();
		// Clicking a target bar filters by its program too.
		fireEvent.click(container.querySelector('.eemts-sp-prog')!);
		expect(hub.selectProgram).toHaveBeenLastCalledWith(2);
	});

	it('shows the global directory with working search and tabs, and drills down with breadcrumbs', () => {
		const { container } = mount(GLOBAL());
		expect(container.textContent).toContain('GLOBAL MINISTRY');
		expect(container.querySelector('.eemts-gov-globe-badge.is-global')).not.toBeNull();
		const cards = () => [...container.querySelectorAll('.eemts-gov-dir-card h6')].map((h) => h.textContent);
		expect(cards()).toEqual(['Africa', 'Asia']);
		fireEvent.change(screen.getByPlaceholderText('Filter directory...'), { target: { value: 'asi' } });
		expect(cards()).toEqual(['Asia']);
		fireEvent.click(screen.getByRole('button', { name: 'Nations (2)' }));
		fireEvent.change(screen.getByPlaceholderText('Filter directory...'), { target: { value: 'peter' } });
		expect(cards()).toEqual(['Kenya']);

		fireEvent.click(container.querySelector('.eemts-gov-dir-card')!);
		expect(hub.openScope).toHaveBeenCalledWith('nation', 'Kenya');
		const crumbs = container.querySelector('.eemts-gov-breadcrumb')!;
		expect(crumbs.textContent).toBe('Global/Kenya');
		fireEvent.click(within(crumbs as HTMLElement).getByRole('button', { name: 'Global' }));
		expect(hub.goToCrumb).toHaveBeenCalledWith(0);
		expect(container.querySelector('.eemts-gov-breadcrumb')).toBeNull();
	});

	it('opens a continent on its regions and draws its emblem', () => {
		const { container } = mount(GLOBAL({ scopeType: 'continent', scopeKey: 'Africa', displayName: 'Africa', regions: [{ regionName: 'East Africa', director: 'Ann' }] }));
		expect(container.querySelector('.eemts-gov-globe-badge.is-continent path')?.getAttribute('d')).toBe(continentPath('Africa'));
		expect(screen.getByRole('button', { name: 'Regions (1)' }).className).toContain('is-active');
		expect(container.textContent).toContain('Regional Director: Ann');
		fireEvent.click(container.querySelector('.eemts-gov-dir-card')!);
		expect(hub.openScope).toHaveBeenCalledWith('region', 'East Africa');
	});

	it('renders the native React National Stock balances, restocks ledger and approval actions when showStock is true', async () => {
		const openAddBooks = vi.fn();
		const openRestock = vi.fn();
		const openHfkGuidance = vi.fn();
		window.EEMTS_Modals = { openAddBooksModal: openAddBooks, openRestockModal: openRestock, openHfkGuidanceModal: openHfkGuidance };
		try {
			mount(
				NATION({ showStock: true, canApproveHfk: true }),
				{
					context: { isAdmin: true, canRequestBooks: true, canRequestHfkRestock: true },
					programs: [{ id: 1, name: 'Hope for Kids', code_prefix: 'HFK', data_collection_config: { brand_primary: '#003595' } }],
					inventory: {
						byProgram: [
							{
								programId: 1,
								programName: 'Hope for Kids',
								primaryMaterialName: "Teacher's Book (TB)",
								secondaryMaterialName: 'Activity Book (AB)',
								initPrimary: 100,
								currPrimary: 80,
								initSecondary: 200,
								currSecondary: 160,
							},
						],
					},
					restocks: [
						{
							req_code: 'HFK-2026-001',
							nation_name: 'Kenya',
							program_id: 1,
							program_name: 'Hope for Kids',
							material_type: "Teacher's Book (TB)",
							language: 'English (US)',
							quantity: 50,
							status: 'Pending ND Approval',
						},
					],
				},
			);
			expect(screen.getByRole('heading', { name: 'National Stock' })).toBeTruthy();
			expect(screen.getByText('HFK-2026-001')).toBeTruthy();
			fireEvent.click(screen.getByRole('button', { name: /Add Books to Stock/ }));
			expect(openAddBooks).toHaveBeenCalledWith(0, 'Kenya');
			fireEvent.click(screen.getByRole('button', { name: /Request HFK Restock/ }));
			expect(openRestock).toHaveBeenCalledWith(0, 'Kenya');

			// Clicking a healthy stock balance opens the React stock detail modal (no Bootstrap).
			const stockSection = screen.getByRole('region', { name: 'National Stock' });
			fireEvent.click(within(stockSection).getByRole('button', { name: 'Hope for Kids' }));
			expect(screen.getByRole('dialog', { name: 'Hope for Kids' })).toBeTruthy();
			fireEvent.keyDown(document, { key: 'Escape' });

			// Opening the HFK Restock approvals modal shows projected delta (80 + 50 = 130).
			fireEvent.click(screen.getByRole('button', { name: /Hope for Kids Restock \(1\)/ }));
			const hfkDlg = screen.getByRole('dialog', { name: 'Hope for Kids Restock Approvals' });
			expect(within(hfkDlg).getByText('130')).toBeTruthy();
		} finally {
			delete window.EEMTS_Modals;
		}
	});

	it('does not reuse the selectors the legacy governance listeners act on', () => {
		const { container } = mount(GLOBAL({ upcoming: EVENTS }));
		for (const sel of ['[data-open-scope]', '[data-dir-tab]', '[data-cal-day]', '[data-gov-month]', '[data-open-ev-idx]', '[data-filter-prog-id]', '[data-crumb-idx]', '[id^="eemts-gov-"]', 'i[data-lucide]']) {
			expect(container.querySelector(sel), sel).toBeNull();
		}
	});
});
