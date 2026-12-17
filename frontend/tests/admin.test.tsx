import { act } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LegacyBridge, LegacyState } from '../src/legacy';
import { AdminScreen } from '../src/screens/AdminScreen';
import { addScopeToken, auditCsv, canManageUsers, distinctValues, durationText, editValues, filterAudit, filterUsers, lastSignInText, levelClass, scopeOptions, scopeTokens, systemLogSummary, userPayload, validateUserForm } from '../src/screens/admin/model';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('admin model', () => {
	it('uses the same access rule as the legacy tab', () => {
		expect(canManageUsers(null)).toBe(false);
		expect(canManageUsers({})).toBe(false);
		expect(canManageUsers({ isAdmin: true })).toBe(true);
		expect(canManageUsers({ canManageUsers: true })).toBe(true);
		expect(canManageUsers({ capabilities: { can_manage_users: true } })).toBe(true);
	});

	it('validates every field inline before calling the API', () => {
		expect(validateUserForm({ fullName: ' ', email: '', roles: [], scope: '' })).toEqual({
			fullName: 'Enter the person’s full name.',
			email: 'Enter an email address.',
			roles: 'Choose at least one role.',
			scope: 'Choose at least one place this person can see.',
		});
		expect(validateUserForm({ fullName: 'A', email: 'not-an-email', roles: ['Viewer'], scope: 'Kenya' })).toEqual({ email: 'Enter a valid email address, like name@example.org.' });
		expect(validateUserForm({ fullName: 'A', email: 'a@b.org', roles: ['Viewer'], scope: 'Kenya' })).toEqual({});
	});

	it('keeps the scope a clean list of places (6.11.1)', () => {
		expect(scopeTokens(' Kenya, , uganda ,Kenya,Uganda ')).toEqual(['Kenya', 'uganda']);
		expect(addScopeToken(['Kenya'], 'Uganda')).toEqual(['Kenya', 'Uganda']);
		expect(addScopeToken(['Kenya'], 'kenya')).toEqual(['Kenya']);
		expect(addScopeToken(['Kenya', 'Uganda'], 'Global')).toEqual(['Global']);
		expect(addScopeToken(['Global'], 'Kenya')).toEqual(['Kenya']);
		expect(validateUserForm({ fullName: 'A', email: 'a@b.org', roles: ['Viewer'], scope: ' , ' }).scope).toBe('Choose at least one place this person can see.');
		const opts = scopeOptions({ Africa: { 'East Africa': ['Uganda', 'Kenya'] } }, false);
		expect(opts.map((o) => `${o.kind}:${o.value}`)).toEqual(['Continent:Africa', 'Region:East Africa', 'Nation:Kenya', 'Nation:Uganda']);
		expect(opts[2]!.sub).toBe('East Africa · Africa');
		expect(scopeOptions({}, true)[0]).toEqual({ value: 'Global', kind: 'Global', sub: '' });
	});

	it('builds the REST payload with trimmed values', () => {
		expect(userPayload({ fullName: ' Ann ', email: ' ann@ee.org ', roles: ['ND'], scope: ' Kenya ' })).toEqual({ full_name: 'Ann', email: 'ann@ee.org', roles: ['ND'], jurisdiction_scope: 'Kenya' });
	});

	it('fills the edit form, searches people and describes the last sign-in (6.11.1)', () => {
		const u = { id: 1, full_name: 'Ann', email: 'ann@ee.org', role: 'National Director, Data Clerk', jurisdiction_scope: 'Kenya, ,Uganda' };
		expect(editValues(u)).toEqual({ fullName: 'Ann', email: 'ann@ee.org', roles: ['National Director', 'Data Clerk'], scope: 'Kenya, Uganda' });
		const people = [u, { id: 2, full_name: 'Ben Otieno', email: 'ben@ee.org', role: 'Data Clerk', jurisdiction_scope: 'Kenya' }];
		expect(filterUsers(people, '').length).toBe(2);
		expect(filterUsers(people, 'ben clerk').map((p) => p.id)).toEqual([2]);
		expect(filterUsers(people, 'UGANDA').map((p) => p.id)).toEqual([1]);
		const now = new Date(2026, 11, 15, 12, 0, 0);
		expect(lastSignInText(null, now)).toBe('Never');
		expect(lastSignInText('0000-00-00 00:00:00', now)).toBe('Never');
		expect(lastSignInText('2026-12-15 08:00:00', now)).toBe('Today');
		expect(lastSignInText('2026-12-14 23:00:00', now)).toBe('Yesterday');
		expect(lastSignInText('2026-12-10 08:00:00', now)).toBe('5 days ago');
		expect(lastSignInText('2026-01-02 08:00:00', now)).toBe('2026-01-02');
	});

	it('filters the audit log and exports safe CSV (6.11.1)', () => {
		const logs = [
			{ logged_at: '2026-12-01 09:00:00', user_name: 'Ann', action_type: 'USER_SAVE', details: 'Granted "Kenya", ok' },
			{ logged_at: '2026-12-10 09:00:00', user_name: 'Ben', action_type: 'ADMIN_SEND_PIN_RESET', details: '=HYPERLINK("x")' },
		];
		expect(distinctValues(logs, 'user_name')).toEqual(['Ann', 'Ben']);
		expect(filterAudit(logs, { user: 'Ben', action: '', from: '', to: '' }).length).toBe(1);
		expect(filterAudit(logs, { user: '', action: 'USER_SAVE', from: '', to: '' }).length).toBe(1);
		expect(filterAudit(logs, { user: '', action: '', from: '2026-12-02', to: '' }).map((l) => l.user_name)).toEqual(['Ben']);
		expect(filterAudit(logs, { user: '', action: '', from: '', to: '2026-12-01' }).map((l) => l.user_name)).toEqual(['Ann']);
		const csv = auditCsv(logs).split('\r\n');
		expect(csv[0]).toBe('Time,User,Action,Details');
		expect(csv[1]).toBe('2026-12-01 09:00:00,Ann,USER_SAVE,"Granted ""Kenya"", ok"');
		expect(csv[2]).toBe(`2026-12-10 09:00:00,Ben,ADMIN_SEND_PIN_RESET,"'=HYPERLINK(""x"")"`);
	});

	it('formats telemetry like the legacy console', () => {
		expect(systemLogSummary({ errors24h: 2, cautions24h: 1, avgMs24h: 120, maxMs24h: 900, peakMemMb: 64 })).toBe('Last 24h: 2 Error(s) • 1 Caution(s) • Avg API 120ms (Peak 900ms) • Peak Mem 64 MB');
		expect(systemLogSummary(undefined)).toBe('Last 24h: 0 Error(s) • 0 Caution(s) • Avg API 0ms (Peak 0ms) • Peak Mem 0 MB');
		expect(levelClass('ERROR')).toBe('eemts-rx-log-badge is-error');
		expect(levelClass('WHATEVER')).toBe('eemts-rx-log-badge is-info');
		expect(durationText('250')).toBe('250 ms');
		expect(durationText(0)).toBe('—');
	});
});

describe('AdminScreen', () => {
	type Handler = (path: string, options?: { method?: string; body?: string }) => unknown;
	let fake: ReturnType<typeof makeLegacy>;
	let ui: ReturnType<typeof makeUi>;
	let users: Array<Record<string, unknown>>;
	let routes: Record<string, Handler>;

	const api = vi.fn(async (path: string, options?: { method?: string; body?: string }) => {
		const key = `${options?.method ?? 'GET'} ${path.split('?')[0]}`;
		const h = routes[key] ?? Object.entries(routes).find(([k]) => new RegExp(`^${k}$`).test(key))?.[1];
		if (!h) throw new Error(`unexpected ${key}`);
		return h(path, options);
	});

	function setup(state: Partial<LegacyState>, confirm = true) {
		fake = makeLegacy(state);
		fake.bridge.apiFetch = api as unknown as LegacyBridge['apiFetch'];
		window.EEMTS_Legacy = fake.bridge;
		ui = makeUi(confirm);
		window.EEMTS_UI = ui;
		return render(<AdminScreen />);
	}

	beforeEach(() => {
		api.mockClear();
		users = [{ id: 7, full_name: 'Grace N', email: 'grace@ee.org', role: 'National Director', jurisdiction_scope: 'Kenya' }];
		routes = {
			'GET /admin/users': () => ({ users }),
			'GET /admin/roles': () => ({ roles: [{ name: 'National Director' }, { name: 'Data Clerk' }] }),
			'GET /admin/audit-logs': () => ({ logs: [{ id: 1, logged_at: '2026-06-15 09:00', user_name: 'Admin', action_type: 'USER_SAVE', details: 'Granted access' }] }),
			'GET /admin/system-logs': (p) => ({
				logs: p.includes('level=ERROR') ? [] : [{ id: 3, logged_at: '2026-06-15 08:00', level: 'PERF', category: 'rest', message: 'Slow /data', duration_ms: 1200 }],
				stats: { errors24h: 1, avgMs24h: 80 },
			}),
			'GET /admin/google-sso': () => ({
				clientId: '',
				enabled: false,
				allowedDomain: 'eeworks.org',
				origin: 'https://portal.example.org',
			}),
			'POST /admin/google-sso': (_p, o) => {
				const body = JSON.parse(o?.body ?? '{}') as { clientId?: string };
				return {
					success: true,
					clientId: body.clientId ?? '',
					enabled: Boolean(body.clientId),
					allowedDomain: 'eeworks.org',
					origin: 'https://portal.example.org',
				};
			},
			'POST /admin/users': (_p, o) => {
				const body = JSON.parse(o?.body ?? '{}') as Record<string, unknown>;
				users = [{ id: 8, full_name: body.full_name, email: body.email, role: (body.roles as string[]).join(', '), jurisdiction_scope: body.jurisdiction_scope }, ...users];
				return { success: true };
			},
			'DELETE /admin/users/\\d+': () => {
				users = [];
				return { users };
			},
			'GET /quality/scorecard': () => ({
				success: true,
				scorecard: {
					overall: {
						overallScore: 88,
						grade: 'B',
						recordCount: 14,
						openAnomalies: 1,
						pillars: {
							storyCompleteness: 85,
							fieldCompleteness: 92,
							reportingTimeliness: 84,
							dataIntegrity: 91,
						},
					},
					byNation: [
						{
							nationId: 12,
							nationName: 'Kenya',
							overallScore: 88,
							grade: 'B',
							recordCount: 14,
							openAnomalies: 1,
							pillars: {
								storyCompleteness: 85,
								fieldCompleteness: 92,
								reportingTimeliness: 84,
								dataIntegrity: 91,
							},
						},
					],
				},
				anomalies: [],
				duplicates: [],
			}),
		};
	});

	afterEach(() => {
		cleanup();
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		__resetLegacyStoreForTests();
	});

	it('does not call admin endpoints for users without access', () => {
		setup({ context: { email: 'viewer@ee.org' } });
		expect(screen.getByText(/available to administrators and user managers/)).toBeTruthy();
		expect(api).not.toHaveBeenCalled();
	});

	it('loads users, roles, the audit log and system logs', async () => {
		setup({ context: { isAdmin: true } });
		expect(await screen.findByText('grace@ee.org')).toBeTruthy();
		expect(screen.getByRole('checkbox', { name: 'Data Clerk' })).toBeTruthy();
		expect(screen.getByText('USER_SAVE', { selector: 'span' })).toBeTruthy();
		expect(await screen.findByText('Slow /data')).toBeTruthy();
		expect(screen.getByText('1200 ms')).toBeTruthy();
		expect(screen.getByText(/Last 24h: 1 Error\(s\)/)).toBeTruthy();
		expect(screen.getByText('PERF', { selector: 'span' }).className).toContain('is-perf');
	});

	it('filters system logs by level', async () => {
		setup({ context: { isAdmin: true } });
		await screen.findByText('Slow /data');
		fireEvent.click(screen.getByRole('button', { name: 'Log level' }));
		fireEvent.click(screen.getByRole('menuitemradio', { name: 'ERROR' }));
		expect(await screen.findByText('No EEMTS system log entries found.')).toBeTruthy();
		expect(api).toHaveBeenCalledWith('/admin/system-logs?level=ERROR', undefined);
	});

	it('shows inline errors, focuses the first invalid field and does not submit', async () => {
		setup({ context: { isAdmin: true } });
		await screen.findByText('grace@ee.org');
		fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'nope' } });
		fireEvent.click(screen.getByRole('button', { name: 'Save User Access' }));

		expect(screen.getByText('Enter the person’s full name.')).toBeTruthy();
		expect(screen.getByText('Enter a valid email address, like name@example.org.')).toBeTruthy();
		expect(screen.getByText('Choose at least one role.')).toBeTruthy();
		expect(document.activeElement).toBe(screen.getByLabelText('Full Name'));
		expect(screen.getByLabelText('Full Name').getAttribute('aria-invalid')).toBe('true');
		expect(api).not.toHaveBeenCalledWith('/admin/users', expect.objectContaining({ method: 'POST' }));

		// Errors clear as the fields are fixed.
		fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Ann' } });
		expect(screen.queryByText('Enter the person’s full name.')).toBeNull();
	});

	it('picks roles with checkbox chips and the scope from the geography list (6.11.1)', async () => {
		setup({ context: { canManageUsers: true, continentMap: { Africa: { 'East Africa': ['Kenya', 'Uganda'] } } } });
		await screen.findByText('grace@ee.org');
		expect(screen.queryByRole('listbox', { name: /Assign Role/ })).toBeNull();
		const clerk = screen.getByRole('checkbox', { name: 'Data Clerk' }) as HTMLInputElement;
		fireEvent.click(clerk);
		expect(clerk.checked).toBe(true);
		expect(clerk.closest('label')!.className).toContain('is-picked');

		const scope = screen.getByRole('combobox', { name: 'Scope' });
		fireEvent.focus(scope);
		fireEvent.change(scope, { target: { value: 'ug' } });
		const list = screen.getByRole('listbox', { name: 'Places' });
		expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['UgandaNation · East Africa · Africa']);
		fireEvent.keyDown(scope, { key: 'Enter' });
		expect(screen.getByRole('button', { name: 'Remove Uganda' })).toBeTruthy();
		expect((scope as HTMLInputElement).value).toBe('');
		// A zone or church is typed and kept as its own chip.
		fireEvent.change(scope, { target: { value: 'Kampala Zone' } });
		fireEvent.keyDown(scope, { key: 'Enter' });
		expect(screen.getByText('Kampala Zone').closest('li')!.className).toContain('is-custom');
		fireEvent.click(screen.getByRole('button', { name: 'Remove Uganda' }));
		expect(screen.queryByRole('button', { name: 'Remove Uganda' })).toBeNull();
		// Global is offered only to people who see everything.
		fireEvent.change(scope, { target: { value: 'glob' } });
		expect(screen.queryByRole('listbox', { name: 'Places' })?.hidden ?? true).toBe(true);
	});

	it('saves a user with a loading state, resets the form and reloads the table', async () => {
		setup({ context: { canManageUsers: true } });
		await screen.findByText('grace@ee.org');
		fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Ann Wanjiru' } });
		fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'ann@ee.org' } });
		fireEvent.click(screen.getByRole('checkbox', { name: 'Data Clerk' }));
		fireEvent.change(screen.getByLabelText('Scope'), { target: { value: 'Kenya' } });

		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Save User Access' }));
		});
		expect(api).toHaveBeenCalledWith('/admin/users', { method: 'POST', body: JSON.stringify({ full_name: 'Ann Wanjiru', email: 'ann@ee.org', roles: ['Data Clerk'], jurisdiction_scope: 'Kenya' }) });
		expect(await screen.findByText('ann@ee.org')).toBeTruthy();
		expect((screen.getByLabelText('Full Name') as HTMLInputElement).value).toBe('');
		expect(ui.toast).toHaveBeenCalledWith('User access saved.', 'success');
	});

	it('keeps the form and shows the server error inline when saving fails', async () => {
		routes['POST /admin/users'] = () => {
			throw new Error('You cannot assign a scope outside your jurisdiction.');
		};
		setup({ context: { canManageUsers: true } });
		await screen.findByText('grace@ee.org');
		fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Ann' } });
		fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'ann@ee.org' } });
		fireEvent.click(screen.getByRole('checkbox', { name: 'National Director' }));
		fireEvent.change(screen.getByLabelText('Scope'), { target: { value: 'Europe' } });
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Save User Access' }));
		});
		expect(screen.getByRole('alert').textContent).toBe('You cannot assign a scope outside your jurisdiction.');
		expect((screen.getByLabelText('Full Name') as HTMLInputElement).value).toBe('Ann');
		expect((screen.getByRole('button', { name: 'Save User Access' }) as HTMLButtonElement).disabled).toBe(false);
	});

	it('tells the user when the save was queued offline', async () => {
		routes['POST /admin/users'] = () => ({ queued: true });
		setup({ context: { isAdmin: true } });
		await screen.findByText('grace@ee.org');
		fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Ann' } });
		fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'ann@ee.org' } });
		fireEvent.click(screen.getByRole('checkbox', { name: 'National Director' }));
		fireEvent.change(screen.getByLabelText('Scope'), { target: { value: 'Kenya' } });
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Save User Access' }));
		});
		expect(screen.getByRole('status').textContent).toBe('Saved locally — syncing when you are back online.');
	});

	it('revokes access after confirmation and reloads', async () => {
		setup({ context: { isAdmin: true } });
		await screen.findByText('grace@ee.org');
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Revoke access for Grace N' }));
		});
		expect(ui.confirmDialog).toHaveBeenCalledWith('Revoke User Access', 'Revoke portal access for Grace N?', 'Revoke', true);
		expect(api).toHaveBeenCalledWith('/admin/users/7', { method: 'DELETE' });
		await waitFor(() => expect(screen.getByText('No users added yet.')).toBeTruthy());
	});

	it('does nothing when the revoke is cancelled', async () => {
		setup({ context: { isAdmin: true } }, false);
		await screen.findByText('grace@ee.org');
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Revoke access for Grace N' }));
		});
		expect(api).not.toHaveBeenCalledWith('/admin/users/7', { method: 'DELETE' });
	});

	it('edits a person: fills the form, keeps the email fixed and saves the update (6.11.1)', async () => {
		setup({ context: { isAdmin: true } });
		await screen.findByText('grace@ee.org');
		fireEvent.click(screen.getByRole('button', { name: 'Edit access for Grace N' }));
		expect(screen.getByText(/Editing access for/).textContent).toContain('Grace N');
		expect((screen.getByLabelText('Full Name') as HTMLInputElement).value).toBe('Grace N');
		const email = screen.getByLabelText('Email Address') as HTMLInputElement;
		expect(email.value).toBe('grace@ee.org');
		expect(email.readOnly).toBe(true);
		expect((screen.getByRole('checkbox', { name: 'National Director' }) as HTMLInputElement).checked).toBe(true);
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Update Access' }));
		});
		expect(api).toHaveBeenCalledWith('/admin/users', { method: 'POST', body: JSON.stringify({ full_name: 'Grace N', email: 'grace@ee.org', roles: ['National Director'], jurisdiction_scope: 'Kenya' }) });
		expect(screen.queryByText(/Editing access for/)).toBeNull();
		expect((screen.getByLabelText('Full Name') as HTMLInputElement).value).toBe('');
	});

	it('cancels an edit and empties the form', async () => {
		setup({ context: { isAdmin: true } });
		await screen.findByText('grace@ee.org');
		fireEvent.click(screen.getByRole('button', { name: 'Edit access for Grace N' }));
		fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect((screen.getByLabelText('Full Name') as HTMLInputElement).value).toBe('');
		expect((screen.getByLabelText('Email Address') as HTMLInputElement).readOnly).toBe(false);
	});

	it('runs account help after confirmation and only offers a 2FA reset when 2FA is on (6.11.1)', async () => {
		users[0] = { ...users[0], totp_enabled: '0', last_login_at: null };
		routes['POST /admin/users/\\d+/support'] = () => ({ success: true, message: 'PIN reset link sent.' });
		setup({ context: { isAdmin: true } });
		await screen.findByText('grace@ee.org');
		expect(screen.getByText('Never')).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Edit access for Grace N' }));
		expect((screen.getByRole('button', { name: 'Reset 2FA' }) as HTMLButtonElement).disabled).toBe(true);
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Send PIN reset link' }));
		});
		expect(ui.confirmDialog).toHaveBeenCalledWith('Send PIN reset link', 'Email Grace N a link to choose a new PIN?', 'Send', false);
		expect(api).toHaveBeenCalledWith('/admin/users/7/support', { method: 'POST', body: JSON.stringify({ action: 'reset_pin' }) });
		await waitFor(() => expect(ui.toast).toHaveBeenCalledWith('PIN reset link sent.', 'success'));
	});

	it('searches and sorts the people table', async () => {
		users = [
			{ id: 7, full_name: 'Grace N', email: 'grace@ee.org', role: 'National Director', jurisdiction_scope: 'Kenya' },
			{ id: 9, full_name: 'Abel K', email: 'abel@ee.org', role: 'Data Clerk', jurisdiction_scope: 'Uganda' },
		];
		setup({ context: { isAdmin: true } });
		await screen.findByText('grace@ee.org');
		const table = screen.getByText('grace@ee.org').closest('table')!;
		fireEvent.click(within(table).getByRole('button', { name: 'Name' }));
		const names = () => within(table).getAllByRole('row').slice(1).map((r) => r.querySelector('strong')?.textContent);
		expect(names()).toEqual(['Abel K', 'Grace N']);
		fireEvent.change(screen.getByLabelText('Search people'), { target: { value: 'uganda' } });
		await waitFor(() => expect(names()).toEqual(['Abel K']));
		expect(screen.getByText('1 of 2')).toBeTruthy();
	});

	it('filters the audit log by person and exports what is shown', async () => {
		routes['GET /admin/audit-logs'] = () => ({
			logs: [
				{ id: 1, logged_at: '2026-06-15 09:00', user_name: 'Admin', action_type: 'USER_SAVE', details: 'Granted access' },
				{ id: 2, logged_at: '2026-06-16 09:00', user_name: 'Grace N', action_type: 'USER_REVOKE', details: 'Revoked' },
			],
		});
		const created: Blob[] = [];
		const origCreate = URL.createObjectURL;
		const origRevoke = URL.revokeObjectURL;
		URL.createObjectURL = vi.fn((b: Blob) => {
			created.push(b);
			return 'blob:x';
		}) as typeof URL.createObjectURL;
		URL.revokeObjectURL = vi.fn();
		const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
		try {
			setup({ context: { isAdmin: true } });
			await screen.findByText('USER_REVOKE', { selector: 'span' });
			fireEvent.click(screen.getByRole('button', { name: 'Person' }));
			fireEvent.click(screen.getByRole('menuitemradio', { name: 'Grace N' }));
			expect(screen.queryByText('USER_SAVE', { selector: 'span' })).toBeNull();
			expect(screen.getByText('1 of 2 events')).toBeTruthy();
			fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
			expect(click).toHaveBeenCalled();
			const text = await created[0]!.text();
			expect(text).toContain('USER_REVOKE');
			expect(text).not.toContain('USER_SAVE');
			fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
			expect(screen.getByText('USER_SAVE', { selector: 'span' })).toBeTruthy();
		} finally {
			URL.createObjectURL = origCreate;
			URL.revokeObjectURL = origRevoke;
			click.mockRestore();
		}
	});

	it('shows a load error in the table instead of failing the screen', async () => {
		routes['GET /admin/users'] = () => {
			throw new Error('Forbidden');
		};
		setup({ context: { isAdmin: true } });
		const table = (await screen.findByText('Forbidden')).closest('table')!;
		expect(within(table).getByRole('columnheader', { name: 'Name' })).toBeTruthy();
		expect(screen.getByText('USER_SAVE', { selector: 'span' })).toBeTruthy();
	});

	it('validates, saves, and disables the Google Workspace (@eeworks.org) OAuth 2.0 Client ID', async () => {
		window.EEMTS_CONFIG = { version: '6.11.2', restUrl: '/wp-json/eemts/v1', nonce: 'n', googleWorkspaceClientId: '' };
		try {
			setup({ context: { isAdmin: true } });
			const input = await screen.findByLabelText(/Google Workspace \(@eeworks\.org\) OAuth 2\.0 Client ID/);
			expect(screen.getByText('Not Configured')).toBeTruthy();
			expect(screen.getByText('https://portal.example.org')).toBeTruthy();

			// Invalid Client ID stops inline without calling POST.
			fireEvent.change(input, { target: { value: 'bad-id' } });
			fireEvent.click(screen.getByRole('button', { name: 'Save Client ID' }));
			expect(screen.getByText(/ending in \.apps\.googleusercontent\.com/)).toBeTruthy();
			expect(api).not.toHaveBeenCalledWith('/admin/google-sso', expect.objectContaining({ method: 'POST' }));

			// Valid Client ID saves, enables badge, syncs window.EEMTS_CONFIG, and offers Disable SSO.
			const validId = '987654321-xyz.apps.googleusercontent.com';
			fireEvent.change(input, { target: { value: validId } });
			fireEvent.click(screen.getByRole('button', { name: 'Save Client ID' }));
			await waitFor(() => expect(screen.getByText('Enabled (@eeworks.org)')).toBeTruthy());
			expect(window.EEMTS_CONFIG.googleWorkspaceClientId).toBe(validId);

			fireEvent.click(screen.getByRole('button', { name: 'Disable SSO' }));
			await waitFor(() => expect(screen.getByText('Not Configured')).toBeTruthy());
			expect(window.EEMTS_CONFIG.googleWorkspaceClientId).toBe('');
		} finally {
			delete window.EEMTS_CONFIG;
		}
	});

	it('renders DataQualityScorecardCard strictly for admins (isAdmin: true) and hides it from non-admin user managers', async () => {
		setup({ context: { isAdmin: true } });
		expect(await screen.findByText('Data Quality & Completeness Scorecard')).toBeTruthy();
		expect(await screen.findByText('Grade B · 88/100')).toBeTruthy();
		expect(api).toHaveBeenCalledWith('/quality/scorecard?rescan=0', undefined);

		cleanup();
		api.mockClear();
		__resetLegacyStoreForTests();

		setup({ context: { canManageUsers: true, isAdmin: false } });
		await screen.findByText('grace@ee.org');
		expect(screen.queryByText('Data Quality & Completeness Scorecard')).toBeNull();
		expect(api).not.toHaveBeenCalledWith(expect.stringContaining('/quality/scorecard'), expect.anything());
	});

	it('renders all 7 cards expanded by default on desktop (>= 1024px) with responsive spacing (R1.2 / R2-8)', async () => {
		const origMatchMedia = window.matchMedia;
		window.matchMedia = vi.fn().mockImplementation((query: string) => ({
			matches: false,
			media: query,
			onchange: null,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			addListener: vi.fn(),
			removeListener: vi.fn(),
			dispatchEvent: vi.fn(),
		}));
		try {
			const { container } = setup({ context: { isAdmin: true } });
			await screen.findByText('grace@ee.org');
			expect(await screen.findByText('Slow /data')).toBeTruthy();
			expect(await screen.findByRole('heading', { name: 'Data Quality & Completeness Scorecard' })).toBeTruthy();
			expect(screen.getByRole('heading', { name: 'Recent System Audit Log' })).toBeTruthy();
			expect(screen.getByRole('heading', { name: 'Custom Ministry Fields' })).toBeTruthy();
			expect(screen.getByRole('heading', { name: 'Google Workspace (@eeworks.org) OAuth 2.0' })).toBeTruthy();
			expect(screen.getByRole('heading', { name: 'Background Jobs' })).toBeTruthy();

			const root = container.querySelector('.eemts-rx-admin')!;
			expect(root.className).toContain('tw-gap-4');
			expect(root.className).toContain('md:tw-gap-6');
			expect(screen.getByText('EEMTS System Logs & Performance Telemetry').closest('.eemts-card')!.className).toContain('tw-p-4 md:tw-p-6');
			expect(screen.getByText('Google Workspace (@eeworks.org) OAuth 2.0').closest('.eemts-card')!.className).toContain('tw-p-4 md:tw-p-6');
			expect(container.querySelectorAll('.eemts-admin-sec-toggle')).toHaveLength(0);
		} finally {
			window.matchMedia = origMatchMedia;
		}
	});

	it('collapses secondary cards and wires quick-jump pills on narrow viewports (< 1024px) (R1.2 / R2-8)', async () => {
		const origMatchMedia = window.matchMedia;
		window.matchMedia = vi.fn().mockImplementation((query: string) => ({
			matches: query.includes('1023.98px'),
			media: query,
			onchange: null,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			addListener: vi.fn(),
			removeListener: vi.fn(),
			dispatchEvent: vi.fn(),
		}));
		try {
			setup({ context: { isAdmin: true } });
			await screen.findByText('grace@ee.org');

			const nav = screen.getByRole('navigation', { name: 'Admin sections' });
			expect(nav.className).toContain('lg:tw-hidden');
			expect(nav.className).toContain('eemts-admin-jump-bar');
			const pills = within(nav).getAllByRole('button');
			expect(pills.map((b) => b.textContent)).toEqual([
				'Users',
				'Audit',
				'Custom Fields',
				'Workspace SSO',
				'System Logs',
				'Data Quality',
				'Background Jobs',
			]);

			// Users starts expanded; secondary sections start collapsed.
			const usersToggle = screen.getByRole('button', { name: 'Grant / Update User Access' });
			const auditToggle = screen.getByRole('button', { name: 'Recent System Audit Log' });
			const logsToggle = screen.getByRole('button', { name: 'EEMTS System Logs & Performance Telemetry' });
			expect(usersToggle.getAttribute('aria-expanded')).toBe('true');
			expect(auditToggle.getAttribute('aria-expanded')).toBe('false');
			expect(logsToggle.getAttribute('aria-expanded')).toBe('false');
			expect(screen.queryByText('USER_SAVE', { selector: 'span' })).toBeNull();
			expect(screen.queryByText('Slow /data')).toBeNull();

			// Toggle Audit open and closed via its header control.
			fireEvent.click(auditToggle);
			expect(auditToggle.getAttribute('aria-expanded')).toBe('true');
			const auditPanel = document.getElementById(auditToggle.getAttribute('aria-controls')!)!;
			expect(auditPanel.hidden).toBe(false);
			expect(screen.getByText('USER_SAVE', { selector: 'span' })).toBeTruthy();

			fireEvent.click(auditToggle);
			expect(auditToggle.getAttribute('aria-expanded')).toBe('false');
			expect(auditPanel.hidden).toBe(true);

			// Clicking a quick-jump pill expands that section, scrolls to it, and moves focus to its toggle.
			const logsSection = document.getElementById('eemts-admin-sec-system-logs')!;
			const scrollSpy = vi.fn();
			logsSection.scrollIntoView = scrollSpy;

			fireEvent.click(within(nav).getByRole('button', { name: 'System Logs' }));
			expect(logsToggle.getAttribute('aria-expanded')).toBe('true');
			expect(document.activeElement).toBe(logsToggle);
			expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
			expect(await screen.findByText('Slow /data')).toBeTruthy();
		} finally {
			window.matchMedia = origMatchMedia;
		}
	});
});
