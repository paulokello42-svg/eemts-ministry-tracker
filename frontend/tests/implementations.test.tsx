import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LegacyState } from '../src/legacy';
import { ImplementationsScreen } from '../src/screens/ImplementationsScreen';
import {
	HIDDEN_COLS_KEY,
	activeCount,
	filterImplementations,
	isNeedsActivation,
	isPendingGrad,
	materialsIssued,
	rowClass,
	summarize,
	type Implementation,
} from '../src/screens/implementations/model';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';
import { expectGridChildrenSpanned } from './layoutChecks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TODAY = '2026-06-15';
const impl = (over: Partial<Implementation>): Implementation => ({
	code: 'KEN-IM-001',
	programId: 3,
	programName: 'Hope for Kids',
	nation: 'Kenya',
	semester: 1,
	startDate: '2026-02-01',
	distDate: '2026-05-30',
	church: 'Grace Church',
	location: 'Nairobi',
	status: 'Graduated',
	storyCount: 1,
	targetChildren: 40,
	actualEnrolled: 35,
	gradChildren: 30,
	abIssued: 40,
	...over,
});

describe('implementation rules (same as state.js renderTables)', () => {
	it('detects classes needing activation or graduation', () => {
		expect(isNeedsActivation(impl({ status: 'Scheduled', startDate: '2026-06-01' }), TODAY)).toBe(true);
		expect(isNeedsActivation(impl({ status: 'Scheduled', startDate: '2026-06-15' }), TODAY)).toBe(false);
		expect(isPendingGrad(impl({ status: 'Currently Ongoing', distDate: '2026-06-14' }), TODAY)).toBe(true);
		expect(isPendingGrad(impl({ status: 'Currently Ongoing', distDate: '' }), TODAY)).toBe(false);
	});

	it('highlights rows in the legacy priority order', () => {
		expect(rowClass(impl({ status: 'Currently Ongoing', distDate: '2026-01-01' }), TODAY)).toBe('eemts-row-overdue-green');
		expect(rowClass(impl({ status: 'Scheduled', startDate: '2026-01-01' }), TODAY)).toBe('eemts-row-overdue-orange');
		expect(rowClass(impl({ storyCount: 0 }), TODAY)).toBe('eemts-row-missing-story');
		expect(rowClass(impl({}), TODAY)).toBe('');
	});

	it('summarises classes, people and materials (halted classes issue nothing)', () => {
		const s = summarize(
			[
				impl({}),
				impl({ status: 'Currently Ongoing', distDate: '2026-01-01', targetChildren: 20, abIssued: 10 }),
				impl({ status: 'Halted', targetChildren: 5, abIssued: 99 }),
				impl({ status: 'Scheduled', startDate: '2026-01-01', targetChildren: 7, abIssued: 0 }),
			],
			TODAY,
		);
		expect(s).toEqual({ total: 4, ongoing: 1, graduated: 1, target: 72, graduatedPeople: 30, materialsIssued: 50, needsActivation: 1, pendingGrad: 1, missingStory: 0 });
	});

	it('shows the headcount for the current stage', () => {
		expect(activeCount(impl({}))).toEqual({ value: 30, stage: 'Graduated' });
		expect(activeCount(impl({ status: 'Currently Ongoing' }))).toEqual({ value: 35, stage: 'Enrolled' });
		expect(activeCount(impl({ status: 'Currently Ongoing', actualEnrolled: 0 }))).toEqual({ value: 40, stage: 'Target' });
		expect(activeCount(impl({ status: 'Scheduled' }))).toEqual({ value: 40, stage: 'Target' });
	});

	it('reports national materials as issued when flagged or counted', () => {
		expect(materialsIssued(impl({ materialsIssuedByNational: 'Yes', abIssued: 0 }))).toBe(true);
		expect(materialsIssued(impl({ materialsIssuedByNational: 'No', abIssued: '3' }))).toBe(true);
		expect(materialsIssued(impl({ materialsIssuedByNational: 'No', abIssued: 0 }))).toBe(false);
	});

	it('searches coordinator names and filters by alert', () => {
		const rows = [impl({ code: 'A', coordName: 'Mary Wanjiru' }), impl({ code: 'B', status: 'Scheduled', startDate: '2026-01-01' })];
		expect(filterImplementations(rows, { query: 'wanjiru', status: 'ALL', alert: 'ALL' }, TODAY).map((r) => r.code)).toEqual(['A']);
		expect(filterImplementations(rows, { query: '', status: 'ALL', alert: 'NEEDS_ACTIVATION' }, TODAY).map((r) => r.code)).toEqual(['B']);
		expect(filterImplementations(rows, { query: '', status: 'Graduated', alert: 'ALL' }, TODAY).map((r) => r.code)).toEqual(['A']);
	});
});

describe('ImplementationsScreen', () => {
	let fake: ReturnType<typeof makeLegacy>;
	const bodyRows = () => screen.getAllByRole('row').slice(1) as HTMLTableRowElement[];

	function setup(state: Partial<LegacyState>) {
		fake = makeLegacy(state);
		window.EEMTS_Legacy = fake.bridge;
		window.EEMTS_UI = makeUi();
		return render(<ImplementationsScreen />);
	}

	beforeEach(() => {
		localStorage.clear();
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date(`${TODAY}T10:00:00Z`));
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

	it('shows category-aware KPIs, the three alert pills and stage headcounts', () => {
		setup({
			implementations: [
				impl({ code: 'G-1' }),
				impl({ code: 'O-1', status: 'Currently Ongoing', distDate: '2026-01-01' }),
				impl({ code: 'S-1', status: 'Scheduled', startDate: '2026-01-01' }),
				impl({ code: 'M-1', storyCount: 0 }),
			],
		});
		expect(screen.getByText('Classes (1 Ongoing · 2 Grad.)').previousElementSibling?.textContent).toBe('4');
		expect(screen.getByText('Target Children')).toBeTruthy();
		expect(screen.getByText('Children Graduated').previousElementSibling?.textContent).toBe('60');
		expect(screen.getByRole('button', { name: /1 Needs Activation/ })).toBeTruthy();
		expect(screen.getByRole('button', { name: /1 Pending Graduation/ })).toBeTruthy();
		expect(screen.getByRole('button', { name: /1 Missing Stories/ })).toBeTruthy();
		expect(bodyRows()[1]!.className).toContain('eemts-row-overdue-green');
		expect(bodyRows()[1]!.textContent).toContain('Enrolled');
		// HFK classes show issued / used counts.
		expect(screen.getAllByText('Used: 0')).toHaveLength(4);
	});

	it('shows the coordinator with phone and email, and a dash when unknown', () => {
		setup({ implementations: [impl({ code: 'C-1', coordName: 'Mary', coordPhone: '+254700', coordEmail: 'mary@example.org' }), impl({ code: 'C-2' })] });
		expect(screen.getByText('+254700 · mary@example.org')).toBeTruthy();
		expect(bodyRows()[1]!.querySelector('.col-coordinator')?.textContent).toBe('—');
	});

	it('offers Graduate on ongoing classes and routes it through the shared action', async () => {
		setup({
			context: { email: 'nd@example.org', editableNations: ['Kenya'], ndNations: ['Kenya'], canEnterRecords: true },
			implementations: [impl({ code: 'O-1', status: 'Currently Ongoing', distDate: '2026-12-01' }), impl({ code: 'G-1' })],
		});
		expect(screen.getAllByRole('button', { name: 'Graduate' })).toHaveLength(1);
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Graduate' }));
		});
		expect(fake.actions.quickStatus).toHaveBeenCalledWith('implementation', 'O-1', 'Graduated');
		fireEvent.click(screen.getByRole('button', { name: 'Edit G-1' }));
		expect(fake.actions.editImplementation).toHaveBeenCalledWith('G-1');
		fireEvent.click(screen.getByRole('button', { name: /Implementation$/ }));
		expect(fake.actions.addImplementation).toHaveBeenCalledOnce();
		fireEvent.click(screen.getByRole('button', { name: /Export CSV/ }));
		expect(fake.actions.exportImplementationsCsv).toHaveBeenCalledOnce();
	});

	it('opens the record drawer from a row click and archives with the impl kind', async () => {
		setup({ context: { isComms: true }, implementations: [impl({ code: 'K-1' })] });
		fireEvent.click(bodyRows()[0]!.cells[0]!);
		expect(fake.actions.inspectRecord).toHaveBeenCalledWith('implementation', 'K-1');
		await act(async () => {
			fireEvent.click(screen.getByRole('checkbox', { name: 'Mark K-1 story reviewed by Comms' }));
		});
		expect(fake.actions.setArchived).toHaveBeenCalledWith('impl', 'K-1', true);
		expect(fake.actions.inspectRecord).toHaveBeenCalledOnce();
	});

	it('uses its own saved column choices (eemts_impl_hidden_cols) and full-width empty state', () => {
		localStorage.setItem(HIDDEN_COLS_KEY, JSON.stringify(['col-coordinator', 'col-semester']));
		setup({ implementations: [impl({})] });
		expect(screen.queryByRole('columnheader', { name: 'Coordinator' })).toBeNull();
		expect(bodyRows()[0]!.cells).toHaveLength(12);

		fireEvent.change(screen.getByLabelText('Search implementations'), { target: { value: 'nothing-matches' } });
		expect(screen.getByText('No implementations match the current filter.').closest('td')?.colSpan).toBe(12);
	});

	it('adopts searches written into the hidden legacy box (command palette jump)', () => {
		const legacyInput = document.createElement('input');
		legacyInput.id = 'impl-search';
		document.body.appendChild(legacyInput);
		setup({ implementations: [impl({ code: 'A-1' }), impl({ code: 'B-2' })] });
		act(() => {
			legacyInput.value = 'B-2';
			legacyInput.dispatchEvent(new Event('input'));
		});
		expect(bodyRows().map((r) => r.cells[0]?.textContent)).toEqual(['B-2']);
	});
});
