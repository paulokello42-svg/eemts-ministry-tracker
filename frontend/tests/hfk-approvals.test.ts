import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Runs the real legacy assets/js/governance-hub.js: the nation page's "Hope for Kids Restock"
 * approvals modal must offer the same actions as the Restocks tab, per status and role,
 * and send them to POST /inventory/restock/process (the server still decides).
 */
const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../eemts-ministry-tracker');

type Row = Record<string, unknown>;
const ROWS: Row[] = [
	{ req_code: 'HFK-DONE01', nation_name: 'Kenya', program_name: 'Hope for Kids', material_type: 'AB', language: 'English (US)', quantity: 100, status: 'Completed' },
	{ req_code: 'HFK-ND0001', nation_name: 'Kenya', program_name: 'Hope for Kids', material_type: 'AB', language: 'Swahili', quantity: 500, status: 'Pending ND Approval', requester_name: 'Sarah <b>N</b>', notes: 'Term 1' },
	{ req_code: 'HFK-MGR001', nation_name: 'Kenya', program_name: 'Hope for Kids', material_type: 'TB', language: 'English (US)', quantity: 40, status: 'Pending Continental HFK Manager' },
	{ req_code: 'HFK-UGA001', nation_name: 'Uganda', program_name: 'Hope for Kids', material_type: 'AB', language: 'English (US)', quantity: 9, status: 'Pending ND Approval' },
	{ req_code: 'BOOK-K0001', nation_name: 'Kenya', program_name: 'Hope for Kids', material_type: 'AB', language: 'English (US)', quantity: 5, status: 'Pending Review' },
];
const GOV = {
	scopeType: 'nation', scopeKey: 'Kenya', displayName: 'Kenya', showStock: true, canApproveHfk: true, canEdit: true,
	stock: { byProgram: [{ programName: 'Hope for Kids', currPrimary: 120, currSecondary: 1500 }] },
	upcoming: [], children: [], stories: [], team: [], profile: {},
};

for (const file of ['assets/js/governance-hub.js', 'assets/js/governance-hub.min.js']) {
	describe(`HFK restock approvals modal (${file})`, () => {
		let state: { context: Record<string, unknown>; restocks: Row[] };
		let posts: Array<{ url: string; body: Record<string, unknown> }>;
		let postResult: () => Promise<Response>;
		const toast = vi.fn();
		const confirmDialog = vi.fn(async (..._args: unknown[]) => true);
		const refreshWorkspace = vi.fn(async () => {});
		const openHfkGuidanceModal = vi.fn();

		async function setup(context: Record<string, unknown>) {
			document.body.innerHTML = `
				<div id="eemts-governance-root"></div>
				<button id="eemts-hfk-approvals-btn" type="button">Hope for Kids Restock</button>
				<div id="eemtsHfkApprovalsModal"><div id="eemts-hfk-modal-list"></div></div>`;
			state = { context, restocks: ROWS.map((r) => ({ ...r })) };
			posts = [];
			postResult = async () => new Response(JSON.stringify({ success: true, message: 'Approved and forwarded HFK-ND0001.' }), { status: 200 });
			const w = window as unknown as Record<string, unknown>;
			w.EEMTS_CONFIG = { restUrl: '/rest', nonce: 'n' };
			w.EEMTS_UI = {
				toast, confirmDialog,
				escapeHtml: (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
				renderNationBadge: (n: string) => n, getNationIso2: () => 'ke',
			};
			w.EEMTS_Legacy = { getState: () => state, refreshWorkspace };
			w.EEMTS_Modals = { openHfkGuidanceModal };
			vi.stubGlobal('fetch', vi.fn(async (url: string, opts?: RequestInit) => {
				if (opts?.method === 'POST') {
					posts.push({ url, body: JSON.parse(String(opts.body)) });
					return postResult();
				}
				return new Response(JSON.stringify(GOV), { status: 200 });
			}));
			const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
			new Function(readFileSync(resolve(pluginDir, file), 'utf8'))();
			const hub = w.EEMTS_GovernanceHub as { init: () => void; getCurrent: () => unknown };
			hub.init();
			await vi.waitFor(() => expect(hub.getCurrent()).toBeTruthy());
			spy.mockRestore();
			document.getElementById('eemts-hfk-approvals-btn')!.click();
		}
		const list = () => document.getElementById('eemts-hfk-modal-list')!;
		const card = (code: string) => list().querySelector<HTMLElement>(`[data-hfk-row="${code}"]`)!;
		const buttons = (code: string) => Array.from(card(code).querySelectorAll('button')).map((b) => b.textContent);

		beforeEach(() => {
			[toast, confirmDialog, refreshWorkspace, openHfkGuidanceModal].forEach((f) => f.mockClear());
			confirmDialog.mockImplementation(async () => true);
		});
		afterEach(() => {
			vi.unstubAllGlobals();
			document.body.innerHTML = '';
		});

		it('lists this nation’s HFK requests only, open ones first, with escaped details', async () => {
			await setup({ ndNations: ['Kenya'] });
			const codes = Array.from(list().querySelectorAll('[data-hfk-row]')).map((el) => el.getAttribute('data-hfk-row'));
			expect(codes).toEqual(['HFK-ND0001', 'HFK-MGR001', 'HFK-DONE01']);
			expect(card('HFK-ND0001').textContent).toContain('Requested by Sarah <b>N</b>');
			expect(card('HFK-ND0001').querySelector('b')).toBeNull();
			expect(card('HFK-ND0001').textContent).toContain('1,500 → Projected: 2,000');
			expect(card('HFK-DONE01').querySelector('.eemts-diff-strip')).toBeNull();
		});

		it('gives the National Director Approve & Forward and Deny, and the manager’s stage a waiting note', async () => {
			await setup({ ndNations: ['Kenya'] });
			expect(buttons('HFK-ND0001')).toEqual(['Approve & Forward to HFK Manager', 'Deny']);
			expect(buttons('HFK-MGR001')).toEqual([]);
			expect(card('HFK-MGR001').textContent).toContain('Awaiting the Continental Hope for Kids Project Manager.');
			expect(buttons('HFK-DONE01')).toEqual([]);
		});

		it('gives the Continental HFK Manager guidance on their stage and a waiting note on the ND stage', async () => {
			await setup({ isContinentalHfkManager: true });
			expect(buttons('HFK-ND0001')).toEqual([]);
			expect(card('HFK-ND0001').textContent).toContain('Awaiting the National Director of Kenya.');
			expect(buttons('HFK-MGR001')).toEqual(['Approve & Issue Guidance']);
		});

		it('approves and forwards after confirmation, then refreshes the list', async () => {
			await setup({ ndNations: ['Kenya'] });
			refreshWorkspace.mockImplementation(async () => {
				state.restocks = state.restocks.map((r) => (r.req_code === 'HFK-ND0001' ? { ...r, status: 'Pending Continental HFK Manager' } : r));
			});
			card('HFK-ND0001').querySelector<HTMLButtonElement>('[data-hfk-act="ND Approve"]')!.click();
			await vi.waitFor(() => expect(posts).toHaveLength(1));
			expect(confirmDialog).toHaveBeenCalledWith('Approve & Forward', expect.stringContaining('Approve HFK-ND0001 (500 AB (Swahili) for Kenya)'), 'Approve & Forward', false);
			expect(posts[0]).toEqual({ url: '/rest/inventory/restock/process', body: { reqCode: 'HFK-ND0001', action: 'ND Approve', trackingInfo: '' } });
			await vi.waitFor(() => expect(toast).toHaveBeenCalledWith('Approved and forwarded HFK-ND0001.', 'success'));
			await vi.waitFor(() => expect(card('HFK-ND0001').textContent).toContain('Pending Continental HFK Manager'));
			expect(buttons('HFK-ND0001')).toEqual([]);
			expect(document.activeElement).toBe(list());
		});

		it('sends nothing when the denial is not confirmed, and restores the buttons when the server refuses', async () => {
			await setup({ isAdmin: true });
			confirmDialog.mockImplementation(async () => false);
			const deny = () => card('HFK-ND0001').querySelector<HTMLButtonElement>('[data-hfk-act="Denied"]')!;
			deny().click();
			await vi.waitFor(() => expect(confirmDialog).toHaveBeenCalledWith('Deny Request', 'Deny HFK-ND0001 for Kenya? The request is closed and no stock is added.', 'Deny', true));
			expect(posts).toHaveLength(0);

			confirmDialog.mockImplementation(async () => true);
			postResult = async () => new Response(JSON.stringify({ error: 'This Hope for Kids request must first be approved by the National Director for Kenya.' }), { status: 400 });
			deny().click();
			await vi.waitFor(() => expect(toast).toHaveBeenCalledWith('This Hope for Kids request must first be approved by the National Director for Kenya.', 'danger'));
			expect(posts[0]!.body).toEqual({ reqCode: 'HFK-ND0001', action: 'Denied', trackingInfo: '' });
			expect(deny().disabled).toBe(false);
			expect(deny().textContent).toBe('Deny');
			expect(refreshWorkspace).not.toHaveBeenCalled();
		});

		it('opens the guidance tool with the full request row', async () => {
			await setup({ isContinentalHfkManager: true });
			card('HFK-MGR001').querySelector<HTMLButtonElement>('[data-hfk-guidance]')!.click();
			await vi.waitFor(() => expect(openHfkGuidanceModal).toHaveBeenCalledTimes(1));
			expect(openHfkGuidanceModal.mock.calls[0]![0]).toMatchObject({ req_code: 'HFK-MGR001', quantity: 40, status: 'Pending Continental HFK Manager' });
			expect(posts).toHaveLength(0);
		});
	});
}
