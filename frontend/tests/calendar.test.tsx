import { act } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CALENDAR_JUMP_EVENT, type LegacyState } from '../src/legacy';
import { CalendarScreen } from '../src/screens/CalendarScreen';
import { isScrollLocked } from '../src/ui';
import {
	agendaItems,
	buildDateIndex,
	expandEventDates,
	filterEvents,
	jumpTarget,
	monthCells,
	normalizeEvents,
	pillClass,
	pillTag,
	shiftCursor,
	weekCells,
} from '../src/screens/calendar/model';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const WS = (over: Record<string, unknown> = {}) => ({ code: 'KEN-WS-001', programId: 1, programName: 'EE Classic', nation: 'Kenya', host: 'Grace Church', location: 'Nairobi', status: 'Scheduled', startDate: '2026-06-10', endDate: '2026-06-12', participants: 25, ...over });
const IM = (over: Record<string, unknown> = {}) => ({ code: 'KEN-IM-001', programId: 2, programName: 'Hope for Kids', nation: 'Kenya', church: 'Hope Chapel', status: 'Currently Ongoing', startDate: '2026-06-03', distDate: '2026-06-24', targetChildren: 40, ...over });

const events = (ws: Array<Record<string, unknown>>, im: Array<Record<string, unknown>> = [], pinned: string[] = [], activeProgramId: unknown = 0) =>
	normalizeEvents({ workshops: ws, implementations: im, programs: [{ id: 1, data_collection_config: { brand_primary: '#123456' } }], activeProgramId, pinnedCodes: pinned });

describe('calendar model (same rules as calendar-hub.js)', () => {
	it('normalises workshops and implementations, skipping cancelled, undated and other-program records', () => {
		const all = events([WS(), WS({ code: 'X', status: 'Cancelled' }), WS({ code: 'Y', startDate: '' })], [IM(), IM({ code: 'Z', startDate: '', distDate: '' })], ['ken-ws-001']);
		expect(all.map((e) => [e.id, e.title, e.brandPrimary, e.isPinned])).toEqual([
			['im-KEN-IM-001', 'Hope Chapel', '#34635c', false],
			['ws-KEN-WS-001', 'Grace Church', '#123456', true],
		]);
		expect(all[0]!.participants).toBe(40);
		expect(events([WS()], [IM()], [], 2).map((e) => e.code)).toEqual(['KEN-IM-001']);
	});

	it('spans workshops day by day (max 14) and implementations on start + graduation only', () => {
		const [im, ws] = events([WS({ endDate: '2026-07-30' })], [IM()]);
		expect(expandEventDates(ws!)).toHaveLength(14);
		expect(expandEventDates(im!)).toEqual(['2026-06-03', '2026-06-24']);
		const idx = buildDateIndex([ws!]);
		expect(idx.get('2026-06-10')?.[0]?.isContinuation).toBe(false);
		expect(idx.get('2026-06-11')?.[0]?.isContinuation).toBe(true);
	});

	it('tags graduation days and colours pills by pin, completion and kind', () => {
		const [im, ws] = events([WS()], [IM()]);
		expect(pillTag(im!, '2026-06-24')).toBe('GRAD');
		expect(pillTag(im!, '2026-06-03')).toBe('KEN');
		expect(pillClass(ws!)).toBe('eemts-cal-pill-ws');
		expect(pillClass({ ...ws!, status: 'Completed' })).toBe('eemts-cal-pill-grad');
		expect(pillClass({ ...ws!, isPinned: true })).toBe('eemts-cal-pill-pin');
	});

	it('filters by type, status and text', () => {
		const all = events([WS(), WS({ code: 'DONE', status: 'Completed' }), WS({ code: 'PAST', startDate: '2026-01-01', endDate: '2026-01-02' })], [IM()], ['KEN-IM-001']);
		const codes = (f: Parameters<typeof filterEvents>[1]) => filterEvents(all, f, '2026-06-15').map((e) => e.code);
		expect(codes({ type: 'pinned', status: 'all', query: '' })).toEqual(['KEN-IM-001']);
		expect(codes({ type: 'workshop', status: 'upcoming', query: '' })).toEqual([]);
		expect(codes({ type: 'all', status: 'upcoming', query: '' })).toEqual(['KEN-IM-001']);
		expect(codes({ type: 'all', status: 'completed', query: '' })).toEqual(['DONE']);
		expect(codes({ type: 'all', status: 'all', query: 'hope chapel' })).toEqual(['KEN-IM-001']);
	});

	it('builds Monday-first grids of 35 or 42 days', () => {
		const june = monthCells(new Date(2026, 5, 1));
		expect(june).toHaveLength(35);
		expect(june[0]).toEqual({ iso: '2026-06-01', day: 1, inMonth: true });
		// August 2026 starts on a Saturday and has 31 days: 6 weeks.
		expect(monthCells(new Date(2026, 7, 1))).toHaveLength(42);
		expect(weekCells(new Date(2026, 5, 14)).map((c) => c.iso)).toEqual(['2026-06-08', '2026-06-09', '2026-06-10', '2026-06-11', '2026-06-12', '2026-06-13', '2026-06-14']);
	});

	it('navigates by month or week and parses filter jumps', () => {
		expect(shiftCursor(new Date(2026, 0, 31), 'month', 1)).toEqual(new Date(2026, 1, 1));
		expect(shiftCursor(new Date(2026, 5, 14), 'week', -1)).toEqual(new Date(2026, 5, 7));
		expect(jumpTarget('2025')).toEqual(new Date(2025, 0, 1));
		expect(jumpTarget('2026-03-09')).toEqual(new Date(2026, 2, 9));
		expect(jumpTarget('ALL')).toBeNull();
		expect(jumpTarget('')).toBeNull();
	});

	it('lists the agenda month with proportional bars and open-schedule gaps', () => {
		const all = events([WS({ code: 'A', startDate: '2026-06-01', endDate: '2026-06-02' }), WS({ code: 'B', host: 'B', startDate: '2026-06-10', endDate: '2026-06-10' })]);
		const items = agendaItems(all, new Date(2026, 5, 1));
		expect(items.map((i) => (i.type === 'gap' ? `gap:${i.days}` : `${i.ev.code}:${i.durationDays}:${i.barPct}`))).toEqual(['A:2:28', 'gap:7', 'B:1:18']);
		// Empty month: fall back to the first events overall.
		expect(agendaItems(all, new Date(2027, 0, 1)).filter((i) => i.type === 'event')).toHaveLength(2);
	});
});

describe('CalendarScreen', () => {
	let fake: ReturnType<typeof makeLegacy>;

	function setup(state: Partial<LegacyState>) {
		fake = makeLegacy(state);
		window.EEMTS_Legacy = fake.bridge;
		window.EEMTS_UI = makeUi();
		return render(<CalendarScreen />);
	}

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date(2026, 5, 15, 9, 0, 0));
		Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		document.body.innerHTML = '';
		document.body.className = '';
		__resetLegacyStoreForTests();
	});

	const cell = (iso: string) => document.querySelector<HTMLElement>(`[data-cal-cell-iso="${iso}"]`)!;

	it('renders the current month with today, counts and event pills', () => {
		setup({ workshops: [WS()], implementations: [IM()], pinnedRecordCodes: ['KEN-IM-001'] });
		expect(screen.getByRole('heading', { name: 'June 2026' })).toBeTruthy();
		expect(cell('2026-06-15').className).toContain('is-today');
		expect(screen.getByRole('tab', { name: /All Events \(2\)/ })).toBeTruthy();
		expect(screen.getByRole('tab', { name: /Pinned Events \(1\)/ })).toBeTruthy();
		expect(within(cell('2026-06-11')).getByText('Grace Church').closest('button')?.className).toContain('is-cont');
		expect(within(cell('2026-06-24')).getByText('GRAD')).toBeTruthy();
	});

	it('navigates months, switches to week view and back to today', () => {
		setup({ workshops: [WS()] });
		fireEvent.click(screen.getByRole('button', { name: 'Next period' }));
		expect(screen.getByRole('heading', { name: 'July 2026' })).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Today' }));
		fireEvent.click(screen.getByRole('button', { name: 'Week' }));
		expect(screen.getByText('Jun 15, 2026 – Jun 21, 2026')).toBeTruthy();
		expect(document.querySelectorAll('[data-cal-cell-iso]')).toHaveLength(7);
		fireEvent.click(screen.getByRole('button', { name: 'Previous period' }));
		expect(screen.getByText('Jun 8, 2026 – Jun 14, 2026')).toBeTruthy();
	});

	it('follows the global Year / From filters', () => {
		setup({});
		act(() => {
			window.dispatchEvent(new CustomEvent(CALENDAR_JUMP_EVENT, { detail: { target: '2025' } }));
		});
		expect(screen.getByRole('heading', { name: 'January 2025' })).toBeTruthy();
	});

	it('opens event details, pins through the shared action and jumps to the record tab', async () => {
		setup({ context: { canEnterRecords: true }, workshops: [WS()] });
		fireEvent.click(within(cell('2026-06-10')).getByText('Grace Church'));
		const dialog = screen.getByRole('dialog', { name: 'Grace Church' });
		expect(within(dialog).getByText('Jun 10, 2026 – Jun 12, 2026')).toBeTruthy();
		expect(isScrollLocked()).toBe(true);

		await act(async () => {
			fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as Pinned' }));
		});
		expect(fake.actions.togglePin).toHaveBeenCalledWith('KEN-WS-001');
		// The modal and the pill follow the new pinned state from legacy.
		expect(within(dialog).getByRole('button', { name: 'Pinned (Unpin)' })).toBeTruthy();
		expect(screen.getByRole('tab', { name: /Pinned Events \(1\)/ })).toBeTruthy();

		fireEvent.click(within(dialog).getByRole('button', { name: 'Open in Workshops' }));
		expect(fake.actions.openRecordInTab).toHaveBeenCalledWith('workshop', 'KEN-WS-001');
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(isScrollLocked()).toBe(false);
	});

	it('hides the pin button from users who cannot pin, and closes on Escape', () => {
		setup({ context: {}, workshops: [WS()] });
		fireEvent.click(within(cell('2026-06-10')).getByText('Grace Church'));
		expect(screen.queryByRole('button', { name: 'Mark as Pinned' })).toBeNull();
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('lists a busy day and drills into one event', () => {
		setup({ workshops: [WS(), WS({ code: 'KEN-WS-002', host: 'Second Church' })] });
		fireEvent.click(cell('2026-06-10'));
		const dialog = screen.getByRole('dialog', { name: 'Wednesday, June 10, 2026' });
		fireEvent.click(within(dialog).getByText('Second Church'));
		expect(screen.getByRole('dialog', { name: 'Second Church' })).toBeTruthy();
	});

	it('offers quick scheduling with the date on an empty day for editors only', () => {
		setup({ context: { canEnterRecords: true } });
		fireEvent.click(cell('2026-06-18'));
		fireEvent.click(screen.getByRole('button', { name: '+ Schedule Implementation' }));
		expect(fake.actions.addImplementation).toHaveBeenCalledWith('2026-06-18');
		expect(screen.queryByRole('dialog')).toBeNull();

		const addBtn = screen.getByRole('button', { name: /Add Event/ });
		fireEvent.click(addBtn);
		// Fixed to the viewport so the calendar card's overflow clipping cannot cut it off.
		const menu = screen.getByRole('menuitem', { name: /Schedule Workshop/ }).closest('ul')!;
		expect(menu.style.position).toBe('fixed');
		fireEvent.scroll(window);
		expect(menu.classList.contains('is-open')).toBe(false);
		fireEvent.click(addBtn);
		fireEvent.click(screen.getByRole('menuitem', { name: /Schedule Workshop/ }));
		expect(fake.actions.addWorkshop).toHaveBeenCalledWith(undefined);
	});

	it('keeps read-only users away from scheduling', () => {
		setup({ context: {} });
		expect(screen.queryByRole('button', { name: /Add Event/ })).toBeNull();
		fireEvent.click(cell('2026-06-18'));
		expect(screen.getByText('No events scheduled on this date.')).toBeTruthy();
		expect(screen.queryByRole('button', { name: '+ Schedule Workshop' })).toBeNull();
	});

	it('filters by type tab, status and search', () => {
		setup({ workshops: [WS()], implementations: [IM()] });
		fireEvent.click(screen.getByRole('tab', { name: /Implementations/ }));
		expect(screen.queryByText('Grace Church')).toBeNull();
		expect(screen.getAllByText('Hope Chapel').length).toBeGreaterThan(0);
		fireEvent.click(screen.getByRole('tab', { name: /All Events/ }));
		fireEvent.change(screen.getByLabelText('Search events'), { target: { value: 'grace' } });
		expect(screen.queryByText('Hope Chapel')).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'Filter Event Status' }));
		fireEvent.click(screen.getByRole('menuitemradio', { name: 'Completed / Graduated' }));
		expect(screen.queryByText('Grace Church')).toBeNull();
	});

	it('type tabs use a roving tab stop and arrow keys move selection and focus', () => {
		setup({ workshops: [WS()], implementations: [IM()] });
		const tabs = screen.getAllByRole('tab');
		expect(tabs.map((t) => t.tabIndex)).toEqual(tabs.map((_, i) => (i === 0 ? 0 : -1)));
		tabs[0]!.focus();
		fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' });
		const after = screen.getAllByRole('tab');
		expect(after[1]!.getAttribute('aria-selected')).toBe('true');
		expect(after[1]!.tabIndex).toBe(0);
		expect(document.activeElement).toBe(after[1]);
		fireEvent.keyDown(after[1]!, { key: 'End' });
		expect(document.activeElement).toBe(screen.getAllByRole('tab').at(-1));
		fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
		expect(document.activeElement).toBe(screen.getAllByRole('tab')[0]);
	});

	it('shows the agenda with pin toggles (default on narrow screens)', async () => {
		Object.defineProperty(window, 'innerWidth', { configurable: true, value: 500 });
		setup({ workshops: [WS({ startDate: '2026-06-01', endDate: '2026-06-02' }), WS({ code: 'B', host: 'Bethel', startDate: '2026-06-20', endDate: '2026-06-20' })] });
		expect(screen.getByText('Open schedule window · 17 days available')).toBeTruthy();
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Pin B' }));
		});
		expect(fake.actions.togglePin).toHaveBeenCalledWith('B');
		expect(screen.getByRole('button', { name: 'Unpin B' })).toBeTruthy();
		// The pin button does not also open the details.
		expect(screen.queryByRole('dialog')).toBeNull();
	});

});
