import { act } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LegacyBridge, LegacyState } from '../src/legacy';
import { AdminScreen } from '../src/screens/AdminScreen';
import { addScopeToken, canManageUsers, durationText, levelClass, scopeOptions, scopeTokens, systemLogSummary, userPayload, validateUserForm } from '../src/screens/admin/model';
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
			'POST /admin/users': (_p, o) => {
				const body = JSON.parse(o?.body ?? '{}') as Record<string, unknown>;
				users = [{ id: 8, full_name: body.full_name, email: body.email, role: (body.roles as string[]).join(', '), jurisdiction_scope: body.jurisdiction_scope }, ...users];
				return { success: true };
			},
			'DELETE /admin/users/\\d+': () => {
				users = [];
				return { users };
			},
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
		expect(screen.getByText('USER_SAVE')).toBeTruthy();
		expect(await screen.findByText('Slow /data')).toBeTruthy();
		expect(screen.getByText('1200 ms')).toBeTruthy();
		expect(screen.getByText(/Last 24h: 1 Error\(s\)/)).toBeTruthy();
		expect(screen.getByText('PERF', { selector: 'span' }).className).toContain('is-perf');
	});

	it('filters system logs by level', async () => {
		setup({ context: { isAdmin: true } });
		await screen.findByText('Slow /data');
		fireEvent.change(screen.getByLabelText('Log level'), { target: { value: 'ERROR' } });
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

	it('shows a load error in the table instead of failing the screen', async () => {
		routes['GET /admin/users'] = () => {
			throw new Error('Forbidden');
		};
		setup({ context: { isAdmin: true } });
		const table = (await screen.findByText('Forbidden')).closest('table')!;
		expect(within(table).getByRole('columnheader', { name: 'Name' })).toBeTruthy();
		expect(screen.getByText('USER_SAVE')).toBeTruthy();
	});
});
