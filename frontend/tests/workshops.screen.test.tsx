import { act } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEGACY_EVENTS, type LegacyState } from '../src/legacy';
import { WorkshopsScreen } from '../src/screens/WorkshopsScreen';
import { HIDDEN_COLS_KEY, type Workshop } from '../src/screens/workshops/model';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';
import { expectGridChildrenSpanned } from './layoutChecks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ws = (over: Partial<Workshop>): Workshop => ({
	code: 'KEN-WS-001',
	programId: 7,
	programName: 'EE Classic',
	nation: 'Kenya',
	startDate: '2026-03-01',
	endDate: '2026-03-03',
	host: 'Grace Church',
	location: 'Nairobi',
	status: 'Completed',
	approvalStatus: 'Pending Review',
	storyCount: 1,
	churches: 4,
	participants: 30,
	...over,
});

let fake: ReturnType<typeof makeLegacy>;
let toast: ReturnType<typeof vi.fn<EemtsUi['toast']>>;

function setup(state: Partial<LegacyState>) {
	fake = makeLegacy(state);
	window.EEMTS_Legacy = fake.bridge;
	const ui = makeUi();
	toast = ui.toast;
	window.EEMTS_UI = ui;
	return render(<WorkshopsScreen />);
}

const bodyRows = () => screen.getAllByRole('row').slice(1) as HTMLTableRowElement[];

beforeEach(() => {
	localStorage.clear();
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-06-15T10:00:00Z'));
});

afterEach(() => {
	expectGridChildrenSpanned();
	cleanup();
	vi.useRealTimers();
	delete window.EEMTS_Legacy;
	delete window.EEMTS_UI;
	document.body.innerHTML = '';
	__resetLegacyStoreForTests();
});

describe('WorkshopsScreen', () => {
	it('shows a load error with Retry instead of an empty table when the data never loaded', async () => {
		setup({ isLoading: false, hasLoadedData: false, loadError: 'Request failed (500)' });
		const alert = screen.getByRole('alert');
		expect(alert.textContent).toContain('Ministry data could not be loaded. Request failed (500)');
		expect(screen.queryByRole('table')).toBeNull();
		await act(async () => {
			fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
		});
		expect(fake.bridge.refreshWorkspace).toHaveBeenCalledTimes(1);
	});

	it('keeps showing loaded records when a later refresh fails', () => {
		setup({ hasLoadedData: true, loadError: 'Request failed (500)', activeYear: '2026', workshops: [ws({ code: 'KEN-WS-001' })] });
		expect(screen.queryByText(/could not be loaded/)).toBeNull();
		expect(screen.getByText('KEN-WS-001')).toBeTruthy();
	});

	it('shows KPIs, alert pills and rows for the global timeframe', () => {
		setup({
			activeYear: '2026',
			workshops: [
				ws({ code: 'KEN-WS-001' }),
				ws({ code: 'KEN-WS-002', status: 'Scheduled', startDate: '2026-05-01', endDate: '2026-05-02' }),
				ws({ code: 'KEN-WS-003', storyCount: 0 }),
				ws({ code: 'KEN-WS-OLD', startDate: '2025-01-01', endDate: '2025-01-02' }),
			],
		});

		expect(screen.getByText('Workshops (2 Completed)').previousElementSibling?.textContent).toBe('3');
		expect(screen.getByText('Churches Trained').previousElementSibling?.textContent).toBe('8');
		expect(screen.getByRole('button', { name: /1 Overdue Workshop/ })).toBeTruthy();
		expect(screen.getByRole('button', { name: /1 Missing Stories/ })).toBeTruthy();
		expect(bodyRows().map((r) => r.cells[0]?.textContent)).toEqual(['KEN-WS-001', 'KEN-WS-002', 'KEN-WS-003']);
		expect(screen.getByText('Showing 3 records')).toBeTruthy();
		// Real flag image (no innerHTML from the legacy helper).
		expect(document.querySelector('img.eemts-nation-flag-img')?.getAttribute('src')).toBe('https://flagcdn.com/ke.svg');
	});

	it('filters by search, status and alert pill, and can clear everything from the empty state', () => {
		setup({ workshops: [ws({ code: 'A-1', host: 'Grace' }), ws({ code: 'B-2', host: 'Hope', storyCount: 0 }), ws({ code: 'C-3', status: 'Cancelled' })] });

		fireEvent.change(screen.getByLabelText('Search workshops'), { target: { value: 'hope' } });
		expect(bodyRows().map((r) => r.cells[0]?.textContent)).toEqual(['B-2']);

		fireEvent.change(screen.getByLabelText('Search workshops'), { target: { value: '' } });
		fireEvent.click(screen.getByRole('button', { name: /Missing Stories/ }));
		expect(bodyRows().map((r) => r.cells[0]?.textContent)).toEqual(['B-2']);
		fireEvent.click(screen.getByRole('button', { name: 'Clear alert filter' }));

		fireEvent.click(screen.getByRole('button', { name: 'Filter by status' }));
		fireEvent.click(screen.getByRole('menuitemradio', { name: 'Scheduled' }));
		expect(screen.getByText('No workshops match the current filter.')).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: /Clear Search/ }));
		expect(bodyRows()).toHaveLength(3);
	});

	it('paginates with the legacy page size', () => {
		setup({ pageSize: 2, workshops: [ws({ code: 'W1' }), ws({ code: 'W2' }), ws({ code: 'W3' })] });
		expect(screen.getByText('Page 1 of 2')).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: /Next/ }));
		expect(bodyRows().map((r) => r.cells[0]?.textContent)).toEqual(['W3']);
		expect((screen.getByRole('button', { name: /Next/ }) as HTMLButtonElement).disabled).toBe(true);
	});

	it('re-renders when the legacy app reports new data', () => {
		const { container } = setup({ workshops: [ws({ code: 'W1' })] });
		expect(bodyRows()).toHaveLength(1);
		fake.state.workshops = [ws({ code: 'W1' }), ws({ code: 'W2' })];
		act(() => {
			window.dispatchEvent(new CustomEvent(LEGACY_EVENTS.dataUpdated));
		});
		expect(within(container).getAllByRole('row')).toHaveLength(3);
	});

	it('adopts searches written into the hidden legacy box (command palette jump)', () => {
		const legacyInput = document.createElement('input');
		legacyInput.id = 'ws-search';
		document.body.appendChild(legacyInput);
		setup({ workshops: [ws({ code: 'W1' }), ws({ code: 'W2' })] });

		act(() => {
			legacyInput.value = 'W2';
			legacyInput.dispatchEvent(new Event('input'));
		});
		expect((screen.getByLabelText('Search workshops') as HTMLInputElement).value).toBe('W2');
		expect(bodyRows().map((r) => r.cells[0]?.textContent)).toEqual(['W2']);
	});

	it('routes row clicks and buttons to the shared legacy actions', async () => {
		setup({
			context: { email: 'nd@example.org', editableNations: ['Kenya'], ndNations: ['Kenya'], canEnterRecords: true, canDeleteRecords: true },
			workshops: [ws({ code: 'KEN-WS-009', status: 'Scheduled', storyCount: 2 })],
		});
		const row = bodyRows()[0]!;

		fireEvent.click(row.cells[4]!);
		expect(fake.actions.inspectRecord).toHaveBeenCalledWith('workshop', 'KEN-WS-009');

		fireEvent.click(screen.getByRole('button', { name: 'Stories (2)' }));
		expect(fake.actions.openStories).toHaveBeenCalledWith('workshop', 'KEN-WS-009', 7);
		fireEvent.click(screen.getByRole('button', { name: 'Edit KEN-WS-009' }));
		expect(fake.actions.editWorkshop).toHaveBeenCalledWith('KEN-WS-009');
		fireEvent.click(screen.getByRole('button', { name: 'Delete KEN-WS-009' }));
		expect(fake.actions.deleteRecord).toHaveBeenCalledWith('workshop', 'KEN-WS-009', true);
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Complete' }));
		});
		expect(fake.actions.quickStatus).toHaveBeenCalledWith('workshop', 'KEN-WS-009', 'Completed');
		// Buttons inside the row never also open the drawer.
		expect(fake.actions.inspectRecord).toHaveBeenCalledTimes(1);

		fireEvent.click(screen.getByRole('button', { name: /Export CSV/ }));
		fireEvent.click(screen.getByRole('button', { name: /Workshop$/ }));
		expect(fake.actions.exportWorkshopsCsv).toHaveBeenCalledOnce();
		expect(fake.actions.addWorkshop).toHaveBeenCalledOnce();
	});

	it('hides write controls from read-only users', () => {
		setup({ context: { email: 'viewer@example.org' }, workshops: [ws({ status: 'Scheduled' })] });
		expect(screen.queryByRole('button', { name: /Workshop$/ })).toBeNull();
		expect(screen.queryByRole('button', { name: /^Edit / })).toBeNull();
		expect(screen.queryByRole('button', { name: /^Delete / })).toBeNull();
		expect(screen.queryByRole('combobox', { name: /Verification/ })).toBeNull();
		expect(screen.getByText('Pending Review')).toBeTruthy();
	});

	it('offers approve/decline on a deletion requested by someone else', () => {
		setup({
			context: { email: 'nd@example.org', editableNations: ['Kenya'], canDeleteRecords: true },
			workshops: [ws({ code: 'K-1', deletionRequested: true, deletionRequestedBy: 'clerk@example.org', storyCount: 0 })],
		});
		expect(screen.getByText('Deletion Requested')).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Decline deletion of K-1' }));
		expect(fake.actions.rejectDelete).toHaveBeenCalledWith('workshop', 'K-1');
		fireEvent.click(screen.getByRole('button', { name: 'Approve deletion of K-1' }));
		expect(fake.actions.deleteRecord).toHaveBeenCalledWith('workshop', 'K-1', false);
	});

	it('saves verification and rolls back with an error toast when the API refuses', async () => {
		setup({ context: { isLeaderOrAbove: true }, workshops: [ws({ code: 'K-1' })] });
		const sel = screen.getByRole('combobox', { name: 'Verification for K-1' }) as HTMLSelectElement;

		await act(async () => {
			fireEvent.change(sel, { target: { value: 'Approved' } });
		});
		expect(fake.actions.setApproval).toHaveBeenCalledWith('workshop', 'K-1', 'Approved');
		expect(sel.value).toBe('Approved');

		fake.actions.setApproval.mockRejectedValueOnce(new Error('Not allowed'));
		await act(async () => {
			fireEvent.change(sel, { target: { value: 'Flagged' } });
		});
		expect(sel.value).toBe('Approved');
		expect(toast).toHaveBeenCalledWith('Not allowed', 'danger');
	});

	it('toggles the Comms review checkbox for Comms users', async () => {
		setup({ context: { isComms: true }, workshops: [ws({ code: 'K-1', commsArchived: false })] });
		const cb = screen.getByRole('checkbox', { name: 'Mark K-1 story reviewed by Comms' }) as HTMLInputElement;
		await act(async () => {
			fireEvent.click(cb);
		});
		expect(fake.actions.setArchived).toHaveBeenCalledWith('ws', 'K-1', true);
		expect(cb.checked).toBe(true);
	});

	it('shares hidden columns with the legacy Columns menu', () => {
		localStorage.setItem(HIDDEN_COLS_KEY, JSON.stringify(['col-dates']));
		setup({ workshops: [ws({})] });
		expect(screen.queryByRole('columnheader', { name: 'Dates' })).toBeNull();

		fireEvent.click(screen.getByRole('button', { name: /Columns/ }));
		fireEvent.click(screen.getByRole('checkbox', { name: /Program/ }));
		expect(screen.queryByRole('columnheader', { name: 'Program' })).toBeNull();
		expect(JSON.parse(localStorage.getItem(HIDDEN_COLS_KEY)!)).toEqual(['col-dates', 'col-program']);

		fireEvent.click(screen.getByRole('checkbox', { name: /Dates/ }));
		expect(screen.getByRole('columnheader', { name: 'Dates' })).toBeTruthy();
		expect(bodyRows()[0]!.cells).toHaveLength(12);
	});

	it('sorts by a column header across all loaded rows and keeps the choice for the session (T1)', () => {
		sessionStorage.clear();
		setup({
			workshops: [ws({ code: 'B', participants: 10 }), ws({ code: 'C', participants: 5 }), ws({ code: 'A', participants: 0 })],
		});
		const codes = () => bodyRows().map((r) => r.cells[0]!.textContent);
		expect(codes()).toEqual(['B', 'C', 'A']);
		const code = screen.getByRole('button', { name: 'Code' });
		fireEvent.click(code);
		expect(codes()).toEqual(['A', 'B', 'C']);
		expect(code.closest('th')!.getAttribute('aria-sort')).toBe('ascending');
		fireEvent.click(screen.getByRole('button', { name: 'Trainees' }));
		expect(codes()).toEqual(['B', 'C', 'A']);
		expect(screen.getByRole('columnheader', { name: 'Trainees' }).getAttribute('aria-sort')).toBe('descending');
		expect(code.closest('th')!.hasAttribute('aria-sort')).toBe(false);
		expect(JSON.parse(sessionStorage.getItem('eemts_sort_workshops')!)).toEqual({ key: 'trainees', dir: 'desc' });
		sessionStorage.clear();
	});

	it('shows HFK book columns for Hope for Kids workshops', () => {
		setup({ workshops: [ws({ programName: 'Hope for Kids', tbUsed: 4, abUsed: 6, abImpl: 2 })] });
		expect(screen.getByText('AB Impl: 2')).toBeTruthy();
	});

	it('offers the quick Complete action for Scheduled, Confirmed and Ongoing workshops, and not Completed/Cancelled (R2-5)', async () => {
		setup({
			context: { email: 'nd@example.org', editableNations: ['Kenya'], ndNations: ['Kenya'], canEnterRecords: true },
			workshops: [
				ws({ code: 'W-SCHED', status: 'Scheduled' }),
				ws({ code: 'W-CONF', status: 'Confirmed' }),
				ws({ code: 'W-ONG', status: 'Ongoing' }),
				ws({ code: 'W-DONE', status: 'Completed' }),
				ws({ code: 'W-CANC', status: 'Cancelled' }),
			],
		});

		const rows = bodyRows();
		const rowFor = (code: string) => rows.find((r) => r.cells[0]?.textContent === code)!;

		for (const code of ['W-SCHED', 'W-CONF', 'W-ONG']) {
			const btn = within(rowFor(code)).getByRole('button', { name: 'Complete' });
			expect(btn).toBeTruthy();
			await act(async () => {
				fireEvent.click(btn);
			});
			expect(fake.actions.quickStatus).toHaveBeenCalledWith('workshop', code, 'Completed');
		}

		expect(within(rowFor('W-DONE')).queryByRole('button', { name: 'Complete' })).toBeNull();
		expect(within(rowFor('W-CANC')).queryByRole('button', { name: 'Complete' })).toBeNull();
	});
});
