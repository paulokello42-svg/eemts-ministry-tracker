import { act } from 'react';
import { cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
configure({ asyncUtilTimeout: 8000 });
import type { Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountForms } from '../src/forms/FormsHost';
import {
	GUIDANCE_PATHWAYS,
	GUIDANCE_PATHWAY_NAMES,
	initialStockValues,
	materialOptions,
	stockAccess,
	stockDelta,
	stockNations,
	stockPayload,
	validateStock,
	withProgram,
} from '../src/forms/stock/model';
import type { FormProgram } from '../src/forms/workshop/model';
import { expectGridChildrenSpanned } from './layoutChecks';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HFK: FormProgram = { id: 2, name: 'Hope for Kids', category: 'children', code_prefix: 'HFK', data_collection_config: { primary_material_name: "Teacher's Book (TB)", secondary_material_name: 'Activity Book (AB)' } };
const CLASSIC: FormProgram = { id: 1, name: 'EE Classic', category: 'adult', code_prefix: 'EEC', data_collection_config: { primary_material_name: 'Leader Guide', secondary_material_name: 'Workbook' } };
const SINGLE: FormProgram = { id: 3, name: 'One Book', category: 'adult', data_collection_config: { primary_material_name: 'Guide', single_book_only: true } };
const PROGRAMS = [CLASSIC, HFK, SINGLE];
const ND = { canRequestHfkRestock: true, canRequestBooks: true, ndNations: ['Kenya'], editableNations: ['Kenya', 'Uganda'] };
const INV = { byProgram: [{ programId: 2, primaryMaterialName: "Teacher's Book (TB)", secondaryMaterialName: 'Activity Book (AB)', currPrimary: 120, currSecondary: 1500 }] };
const REQ = { req_code: 'HFK-84A2C1', nation_name: 'Kenya', program_id: 2, material_type: 'AB', language: 'Swahili', quantity: 500, status: 'Pending Continental HFK Manager', requester_name: 'Sarah N', notes: 'Term 1 outreach' };

describe('stock form rules (same as modals.js and the server)', () => {
	it('offers a National Director their own nations, others every editable nation', () => {
		expect(stockNations(ND)).toEqual(['Kenya']);
		expect(stockNations({ ...ND, isAdmin: true })).toEqual(['Kenya', 'Uganda']);
		expect(stockNations({ editableNations: ['Peru'] })).toEqual(['Peru']);
	});

	it('refuses with the legacy messages', () => {
		expect(stockAccess('restock', {}, PROGRAMS)).toMatch(/Only National Directors or Fieldworkers/);
		expect(stockAccess('restock', { canRequestHfkRestock: true }, PROGRAMS)).toMatch(/nation-level access/);
		expect(stockAccess('restock', ND, [CLASSIC])).toMatch(/not currently active in your scope/);
		expect(stockAccess('restock', ND, PROGRAMS)).toBe('');
		expect(stockAccess('addBooks', { canRequestHfkRestock: true, editableNations: ['Kenya'] }, PROGRAMS)).toMatch(/permission to add books/);
		expect(stockAccess('addBooks', ND, PROGRAMS)).toBe('');
	});

	it('lists one material for single-book programs and programs without a secondary material', () => {
		expect(materialOptions(HFK).map((m) => m.value)).toEqual(['TB', 'AB']);
		expect(materialOptions(SINGLE)).toEqual([{ value: 'TB', label: 'Guide' }]);
		expect(materialOptions({ id: 9, data_collection_config: {} }).map((m) => m.value)).toEqual(['TB']);
		const v = initialStockValues('addBooks', 2, 'Kenya', PROGRAMS, ['Kenya']);
		expect(v.materialType).toBe('AB');
		expect(withProgram(v, '3', PROGRAMS).materialType).toBe('TB');
	});

	it('opens the restock form on Hope for Kids only', () => {
		expect(initialStockValues('restock', 1, 'Uganda', PROGRAMS, ['Kenya'])).toMatchObject({ programId: '2', nation: 'Kenya', quantity: '500' });
	});

	it('validates whole quantities and a note', () => {
		const v = initialStockValues('restock', 2, 'Kenya', PROGRAMS, ['Kenya']);
		expect(Object.keys(validateStock(v, 'restock'))).toEqual(['notes']);
		expect(validateStock({ ...v, notes: 'x', quantity: '2.5' }, 'restock').quantity).toMatch(/whole number/);
		expect(validateStock({ ...v, notes: 'x', quantity: '0' }, 'restock').quantity).toMatch(/whole number/);
		expect(validateStock({ ...v, notes: 'x', quantity: '2000000' }, 'restock').quantity).toMatch(/or fewer/);
		expect(stockPayload({ ...v, notes: ' plan ', quantity: ' 40 ' }, 'rs-k')).toEqual({ nation: 'Kenya', programId: 2, materialType: 'AB', language: 'English (US)', quantity: 40, notes: 'plan', idempotencyKey: 'rs-k' });
	});

	it('computes the approval delta per decision', () => {
		const row = INV.byProgram[0]!;
		expect(stockDelta(row, 'AB', 500, 'In Production')).toMatchObject({ current: 1500, requested: 500, projected: 2000, creditsNow: false });
		expect(stockDelta(row, 'TB', 50, 'Completed')).toMatchObject({ materialName: "Teacher's Book (TB)", current: 120, projected: 170, creditsNow: true });
		expect(stockDelta(row, 'AB', 500, 'Denied')).toMatchObject({ projected: 1500, declined: true });
		expect(stockDelta(null, 'AB', 1, 'Completed')).toBeNull();
	});
});

describe('stock forms (React, served through EEMTS_ReactForms)', () => {
	let root: Root | null = null;
	let legacy: ReturnType<typeof makeLegacy>;
	let ui: ReturnType<typeof makeUi>;
	const legacyModals = { notifySaved: vi.fn(async () => {}), openRestockModal: vi.fn(), openAddBooksModal: vi.fn(), openHfkGuidanceModal: vi.fn() };
	let posts: Array<{ path: string; body: Record<string, unknown> }> = [];

	function setup(context: Record<string, unknown> = ND, { failFirstPost = false, inventory = INV as unknown, confirm = true } = {}) {
		posts = [];
		legacy = makeLegacy({ programs: PROGRAMS as Array<Record<string, unknown>>, context: context as never });
		let failed = !failFirstPost;
		legacy.bridge.apiFetch = vi.fn(async (path: string, opts?: { method?: string; body?: string }) => {
			if (path.startsWith('/inventory?')) return inventory;
			const body = JSON.parse(opts?.body || '{}') as Record<string, unknown>;
			posts.push({ path, body });
			if (!failed) {
				failed = true;
				throw new Error('Network error');
			}
			return { message: `Saved ${path}`, reqCode: 'HFK-NEW' };
		}) as never;
		ui = makeUi(confirm);
		ui.getLanguageCatalog = () => ({ Core: ['English (US)', 'Swahili'] });
		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = ui;
		window.EEMTS_Modals = legacyModals;
		act(() => {
			root = mountForms();
		});
	}
	const dialog = () => screen.queryByRole('dialog');
	const field = (label: RegExp) => within(dialog()!).getByLabelText(label) as HTMLInputElement;
	const change = (label: RegExp, value: string) => fireEvent.change(field(label), { target: { value } });
	const click = async (name: RegExp) => {
		await act(async () => {
			fireEvent.click(within(dialog()!).getByRole('button', { name }));
		});
	};

	afterEach(() => {
		expectGridChildrenSpanned();
		act(() => root?.unmount());
		root = null;
		cleanup();
		document.body.innerHTML = '';
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		delete window.EEMTS_Modals;
		delete window.EEMTS_ReactForms;
		Object.values(legacyModals).forEach((f) => f.mockClear());
	});

	it('registers the three stock forms with modals.js', () => {
		setup();
		expect(typeof window.EEMTS_ReactForms?.openRestock).toBe('function');
		expect(typeof window.EEMTS_ReactForms?.openAddBooks).toBe('function');
		expect(typeof window.EEMTS_ReactForms?.openHfkGuidance).toBe('function');
	});

	it('refuses a restock without permission, with the legacy message and no dialog', () => {
		setup({ editableNations: ['Kenya'] });
		let handled = false;
		act(() => {
			handled = window.EEMTS_ReactForms!.openRestock(2, 'Kenya');
		});
		expect(handled).toBe(true);
		expect(dialog()).toBeNull();
		expect(ui.toast).toHaveBeenCalledWith('Only National Directors or Fieldworkers can request Hope for Kids material restocks.', 'warning');
	});

	it('requests a restock with inline errors, an approval card, and one idempotency key across retries', async () => {
		setup(ND, { failFirstPost: true });
		act(() => {
			window.EEMTS_ReactForms!.openRestock(1, 'Kenya');
		});
		await screen.findByRole('dialog');
		expect(within(dialog()!).getByRole('heading', { name: 'Request Hope for Kids Material Restock' })).toBeTruthy();
		expect((field(/Training Program/) as unknown as HTMLSelectElement).value).toBe('2');
		await waitFor(() => expect(within(dialog()!).getByRole('region', { name: /Activity Book \(AB\) stock in Kenya/ })).toBeTruthy());
		const card = within(dialog()!).getByRole('region', { name: /stock in Kenya/ });
		expect(card.textContent).toContain('1,500');
		expect(card.textContent).toContain('+500');
		expect(card.textContent).toContain('2,000');
		expect(legacy.bridge.apiFetch).toHaveBeenCalledWith('/inventory?nations%5B%5D=Kenya&program_id=2&exact=1');

		await click(/Submit HFK Restock Request/);
		expect(field(/Justification/).getAttribute('aria-invalid')).toBe('true');
		expect(posts).toHaveLength(0);

		change(/Justification/, 'Term 1 school outreach');
		change(/Quantity/, '40');
		await click(/Submit HFK Restock Request/);
		expect(within(dialog()!).getByRole('alert').textContent).toBe('Network error');
		await click(/Submit HFK Restock Request/);
		expect(dialog()).toBeNull();
		expect(posts).toHaveLength(2);
		expect(posts[0]!.path).toBe('/inventory/restock');
		expect(posts[1]!.body).toMatchObject({ nation: 'Kenya', programId: 2, materialType: 'AB', quantity: 40, notes: 'Term 1 school outreach' });
		expect(posts[0]!.body.idempotencyKey).toBeTruthy();
		expect(posts[1]!.body.idempotencyKey).toBe(posts[0]!.body.idempotencyKey);
		expect(ui.toast).toHaveBeenCalledWith('Saved /inventory/restock', 'success');
		expect(legacyModals.notifySaved).toHaveBeenCalledWith(expect.objectContaining({ type: 'restock', code: 'HFK-NEW', programId: 2 }));
	});

	it('adds books directly for the nation’s National Director, and asks for approval elsewhere', async () => {
		setup({ ...ND, isAdmin: false, ndNations: ['Kenya'], editableNations: ['Kenya'] });
		act(() => {
			window.EEMTS_ReactForms!.openAddBooks(1, 'Kenya');
		});
		await screen.findByRole('dialog');
		expect(within(dialog()!).getByRole('button', { name: 'Add Books to Inventory' })).toBeTruthy();
		expect(dialog()!.textContent).toContain('National Director Direct Stock Entry');
		act(() => root?.unmount());
		cleanup();

		setup({ canRequestBooks: true, editableNations: ['Uganda'] });
		act(() => {
			window.EEMTS_ReactForms!.openAddBooks(1, 'Uganda');
		});
		await screen.findByRole('dialog');
		expect(within(dialog()!).getByRole('button', { name: 'Submit for ND Approval' })).toBeTruthy();
		expect(dialog()!.textContent).toContain('National Director of Uganda');
		change(/Source \/ Justification/, 'Print run #2');
		await click(/Submit for ND Approval/);
		expect(posts[0]).toMatchObject({ path: '/inventory/add-books', body: { nation: 'Uganda', programId: 1, notes: 'Print run #2' } });
	});

	it('serves the HFK guidance tool to a manager without editable nations, with the decision’s effect on stock', async () => {
		setup({ isContinentalHfkManager: true, editableNations: [] });
		let handled = false;
		act(() => {
			handled = window.EEMTS_ReactForms!.openHfkGuidance(REQ);
		});
		expect(handled).toBe(true);
		await screen.findByRole('dialog');
		expect(dialog()!.textContent).toContain('HFK-84A2C1 • Kenya');
		await waitFor(() => expect(within(dialog()!).getByRole('region', { name: /stock in Kenya/ }).textContent).toContain('2,000'));

		const steps = field(/Next-Steps Guidance/) as unknown as HTMLTextAreaElement;
		expect(steps.value).toBe(GUIDANCE_PATHWAYS[GUIDANCE_PATHWAY_NAMES[0]!]);
		change(/Fulfillment Pathway/, GUIDANCE_PATHWAY_NAMES[1]!);
		expect(steps.value).toBe(GUIDANCE_PATHWAYS[GUIDANCE_PATHWAY_NAMES[1]!]);
		change(/Next-Steps Guidance/, 'Call the printer on Monday.');
		change(/Fulfillment Pathway/, GUIDANCE_PATHWAY_NAMES[2]!);
		expect(steps.value).toBe('Call the printer on Monday.');

		change(/Approval Decision/, 'Denied');
		expect(within(dialog()!).getByRole('region', { name: /stock in Kenya/ }).textContent).toContain('Stays at');
		change(/Approval Decision/, 'Completed');
		expect(within(dialog()!).getByRole('region', { name: /stock in Kenya/ }).textContent).toContain('After crediting');
		change(/Waybill/, ' DHL-1 ');
		await click(/Save Decision/);
		expect(ui.confirmDialog).toHaveBeenCalledWith('Confirm Delivery', expect.stringContaining('500 AB (Swahili) arrived in Kenya'), 'Confirm Delivered', false);
		expect(posts[0]).toEqual({
			path: '/inventory/restock/process',
			body: { reqCode: 'HFK-84A2C1', action: 'Completed', pathway: GUIDANCE_PATHWAY_NAMES[2], deliveryWindow: '', trackingInfo: 'DHL-1', nextSteps: 'Call the printer on Monday.' },
		});
		expect(dialog()).toBeNull();
	});

	it('does not send a delivery or a decline the manager did not confirm', async () => {
		setup({ isContinentalHfkManager: true }, { confirm: false });
		act(() => {
			window.EEMTS_ReactForms!.openHfkGuidance(REQ);
		});
		await screen.findByRole('dialog');
		change(/Approval Decision/, 'Completed');
		await click(/Save Decision/);
		change(/Approval Decision/, 'Denied');
		await click(/Save Decision/);
		expect(ui.confirmDialog).toHaveBeenLastCalledWith('Decline Request', expect.stringContaining('Decline HFK-84A2C1 for Kenya?'), 'Decline', true);
		expect(posts).toHaveLength(0);
		expect(dialog()).not.toBeNull();
	});

	it('says when the nation’s stock is not available instead of guessing', async () => {
		setup(ND, { inventory: null });
		act(() => {
			window.EEMTS_ReactForms!.openRestock(2, 'Kenya');
		});
		await screen.findByRole('dialog');
		await waitFor(() => expect(dialog()!.textContent).toContain('Kenya stock balance is not available here.'));
	});

	it('closes a crashed stock form, says so with a Reload action, and keeps the forms registered', async () => {
		setup();
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const bad = { ...REQ };
		Object.defineProperty(bad, 'req_code', {
			get() {
				throw new Error('boom');
			},
		});
		act(() => {
			window.EEMTS_ReactForms!.openHfkGuidance(bad);
		});
		await waitFor(() => expect(ui.toast).toHaveBeenCalledWith(expect.stringContaining('could not open'), 'danger', 9000, expect.objectContaining({ actionLabel: 'Reload' })));
		spy.mockRestore();
		expect(legacyModals.openHfkGuidanceModal).not.toHaveBeenCalled();
		expect(typeof window.EEMTS_ReactForms?.openHfkGuidance).toBe('function');
	});

	it('a crashed Add Books form reopens cleanly on the next request', async () => {
		setup();
		const state = legacy.bridge.getState();
		let reads = 0;
		Object.defineProperty(state, 'programs', {
			get() {
				reads += 1;
				if (reads > 1) throw new Error('boom');
				return PROGRAMS;
			},
		});
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		act(() => {
			window.EEMTS_ReactForms!.openAddBooks(1, 'Kenya');
		});
		await waitFor(() => expect(ui.toast).toHaveBeenCalledWith(expect.stringContaining('could not open'), 'danger', 9000, expect.objectContaining({ actionLabel: 'Reload' })));
		spy.mockRestore();
		expect(legacyModals.openAddBooksModal).not.toHaveBeenCalled();
		expect(legacyModals.openRestockModal).not.toHaveBeenCalled();
		reads = -100;
		act(() => {
			window.EEMTS_ReactForms!.openAddBooks(1, 'Kenya');
		});
		expect(await screen.findByRole('dialog')).toBeTruthy();
	});
});
