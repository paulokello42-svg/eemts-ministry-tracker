import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthGate, mountAuthGate } from '../src/auth/AuthGate';
import { LEGACY_EVENTS } from '../src/legacy';
import { OWNED_CLASS, ROOT_ATTR } from '../src/mount';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('React AuthGate & ND 3-Step Setup Wizard (#eemts-auth-screen)', () => {
	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		delete (window as unknown as Record<string, unknown>).bootstrap;
		window.EEMTS_UI = makeUi();
		window.EEMTS_CONFIG = {
			version: '6.9.1',
			restUrl: '/wp-json/eemts/v1',
			nonce: 'n',
			orgName: 'Evangelism Explosion International',
			portalTitle: 'EE Ministry Tracking System',
		};
		document.body.innerHTML = `
			<div id="eemts-auth-screen">
				<div id="eemts-auth-loader" style="display:none;"></div>
				<div id="eemts-otp-box" style="display:block;"></div>
				<select id="eemts-login-locale-select"><option value="en-US">English (US)</option><option value="ar">Arabic</option></select>
			</div>
		`;
	});

	afterEach(() => {
		cleanup();
		__resetLegacyStoreForTests();
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		delete window.EEMTS_CONFIG;
		document.body.innerHTML = '';
	});

	it('validates email inline, advances Email -> PIN -> TOTP -> completeSession, and shows security alerts', async () => {
		const completeSession = vi.fn().mockResolvedValue(undefined);
		const apiFetch = vi.fn(async (path: string, opts?: { body?: string }) => {
			if (path === '/auth/login/initiate') {
				const body = JSON.parse(opts?.body || '{}') as { email?: string };
				if (body.email === 'intruder@example.com') {
					const err = new Error('Unauthorized email logged.') as Error & { securityAlert?: boolean };
					err.securityAlert = true;
					throw err;
				}
				return { authStep: 'pin', isFirstAccess: false, firstName: 'Grace' };
			}
			if (path === '/auth/pin/verify') {
				return { requiresTotp: true, totpToken: 'tok-123' };
			}
			if (path === '/auth/totp/verify') {
				return { sessionToken: 'sess-ok', context: { name: 'Grace Mwangi', email: 'grace@eeworks.org' } };
			}
			return {};
		});

		const { bridge } = makeLegacy();
		bridge.apiFetch = apiFetch as typeof bridge.apiFetch;
		bridge.auth = {
			completeSession,
			routeContext: vi.fn(),
			completeNationSetup: vi.fn(),
			signOut: vi.fn(),
			passkeyRegistrationPayload: vi.fn(),
		};
		window.EEMTS_Legacy = bridge;

		render(<AuthGate />);

		// Welcome screen opens first on a signed-out visit -> press Get Started to enter Email step
		fireEvent.click(screen.getByRole('button', { name: /Get Started/ }));
		await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy());

		// Empty email -> inline validation error
		fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
		expect(screen.getByRole('alert').textContent).toContain('valid registered ministry email');

		// Unauthorized email -> Security Alert banner
		fireEvent.change(screen.getByLabelText('Your Email Address'), { target: { value: 'intruder@example.com' } });
		fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
		await waitFor(() => expect(screen.getByText(/Security Notification/)).toBeTruthy());

		// Valid returning leader -> PIN step -> TOTP step -> completeSession
		fireEvent.change(screen.getByLabelText('Your Email Address'), { target: { value: 'grace@eeworks.org' } });
		fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
		await waitFor(() => expect(screen.getByText('Welcome back, Grace!')).toBeTruthy());
		// The address is checked silently: the PIN step never shows it back.
		expect(document.body.textContent).not.toContain('grace@eeworks.org');

		fireEvent.change(screen.getByLabelText('4-Digit Login PIN'), { target: { value: '1234' } });
		await waitFor(() => expect(screen.getByLabelText('6-Digit Authenticator Code')).toBeTruthy());
		expect(screen.getByText('Two-Factor Verification')).toBeTruthy();
		expect(screen.queryByText('Enter your 4-digit Login PIN to continue')).toBeNull();

		const numericTotpInput = screen.getByLabelText('6-Digit Authenticator Code') as HTMLInputElement;
		expect(numericTotpInput.getAttribute('inputmode')).toBe('numeric');
		expect(numericTotpInput.getAttribute('placeholder')).toBe('000000');

		fireEvent.click(screen.getByRole('button', { name: 'Use a backup recovery code' }));
		const backupInput = screen.getByLabelText('Backup Recovery Code') as HTMLInputElement;
		expect(backupInput.getAttribute('inputmode')).toBe('text');
		expect(backupInput.getAttribute('placeholder')).toBe('XXXX-XXXX');

		fireEvent.change(backupInput, { target: { value: 'ABCD-1234' } });
		fireEvent.click(screen.getByRole('button', { name: 'Verify Authenticator Code' }));
		await waitFor(() => expect(completeSession).toHaveBeenCalledTimes(1));
	});

	it('renders the 3-step National Director Setup Wizard and submits POST /nation-setup', async () => {
		const completeNationSetup = vi.fn();
		const apiFetch = vi.fn(async (path: string) => {
			if (path === '/nation-setup') {
				return { context: { name: 'Samuel', email: 'nd@eeworks.org' }, programs: [], allPrograms: [] };
			}
			return {};
		});

		const { bridge } = makeLegacy({
			allPrograms: [
				{ id: 1, name: 'Hope for Kids', category: 'children', code_prefix: 'HFK', data_collection_config: { primary_material_name: "Teacher's Book", secondary_material_name: 'Activity Book' } },
				{ id: 2, name: 'Share Your Faith', category: 'adults', code_prefix: 'SYF', data_collection_config: { primary_material_name: 'Workbook', single_book_only: true } },
			],
		});
		bridge.apiFetch = apiFetch as typeof bridge.apiFetch;
		bridge.auth = {
			completeSession: vi.fn(),
			routeContext: vi.fn(),
			completeNationSetup,
			signOut: vi.fn(),
			passkeyRegistrationPayload: vi.fn(),
		};
		window.EEMTS_Legacy = bridge;

		render(<AuthGate />);

		// Simulate reload with pre-paint eemts-session-active hiding #eemts-auth-screen
		document.documentElement.classList.add('eemts-session-active');
		document.getElementById('eemts-auth-screen')!.style.display = 'none';

		act(() => {
			window.dispatchEvent(
				new CustomEvent(LEGACY_EVENTS.authState, {
					detail: { mode: 'nd-wizard', context: { name: 'Samuel Kato', ndSetupNation: 'Uganda', ndNations: ['Uganda'] } },
				}),
			);
		});

		expect(document.documentElement.classList.contains('eemts-session-active')).toBe(false);
		expect(document.getElementById('eemts-auth-screen')!.style.display).toBe('');
		expect(screen.getByText('Step 1 of 3')).toBeTruthy();
		expect(screen.getByText('1. Select Training Programs Offered')).toBeTruthy();

		// Step 1 -> Step 2
		fireEvent.click(screen.getByRole('button', { name: /Confirm Programs/ }));
		expect(screen.getByText('Step 2 of 3')).toBeTruthy();
		fireEvent.change(screen.getByLabelText('Hope for Kids annual target'), { target: { value: '12' } });

		// Step 2 -> Step 3
		fireEvent.click(screen.getByRole('button', { name: /Confirm Targets/ }));
		expect(screen.getByText('Step 3 of 3')).toBeTruthy();

		// Finish -> POST /nation-setup
		fireEvent.click(screen.getByRole('button', { name: /Confirm & Enter Dashboard/ }));
		await waitFor(() => expect(completeNationSetup).toHaveBeenCalledTimes(1));
		expect(apiFetch).toHaveBeenCalledWith(
			'/nation-setup',
			expect.objectContaining({ method: 'POST' }),
		);
	});

	it('handles late-arriving programs and hides secondary book stock for single-book programs in ND setup', async () => {
		const completeNationSetup = vi.fn();
		const apiFetch = vi.fn(async (_path: string, _opts?: { method?: string; body?: string }) => ({
			context: { name: 'Samuel Kato' },
			programs: [],
			allPrograms: [],
		}));
		const { state, bridge } = makeLegacy();
		bridge.apiFetch = apiFetch as unknown as typeof bridge.apiFetch;
		state.allPrograms = [];
		state.programs = [];
		bridge.auth = {
			completeSession: vi.fn(),
			routeContext: vi.fn(),
			completeNationSetup,
			signOut: vi.fn(),
			passkeyRegistrationPayload: vi.fn(),
		};
		window.EEMTS_Legacy = bridge;

		render(<AuthGate />);
		act(() => {
			window.dispatchEvent(
				new CustomEvent(LEGACY_EVENTS.authState, {
					detail: { mode: 'nd-wizard', context: { name: 'Samuel Kato', ndSetupNation: 'Uganda', ndNations: ['Uganda'] } },
				}),
			);
		});
		expect(screen.getByText(/Loading available training programs/i)).toBeTruthy();

		// Late /bootstrap reference arrival populates programs without remounting.
		act(() => {
			state.allPrograms = [
				{
					id: 9,
					name: 'Share Your Faith',
					category: 'adult',
					code_prefix: 'SYF',
					data_collection_config: { primary_material_name: 'SYF Workbook', single_book_only: true },
				},
			];
			window.dispatchEvent(new CustomEvent(LEGACY_EVENTS.contextReady));
		});

		expect(screen.getByText('Share Your Faith')).toBeTruthy();
		expect(screen.getByText('Adults')).toBeTruthy();

		fireEvent.click(screen.getByRole('button', { name: /Confirm Programs/ }));
		const targetInput = screen.getByLabelText('Share Your Faith annual target');
		fireEvent.change(targetInput, { target: { value: '07' } });
		expect((targetInput as HTMLInputElement).value).toBe('7');

		fireEvent.click(screen.getByRole('button', { name: /Confirm Targets/ }));
		expect(screen.getByLabelText('SYF Workbook')).toBeTruthy();
		expect(screen.queryByLabelText(/Activity Book/i)).toBeNull();
		fireEvent.change(screen.getByLabelText('SYF Workbook'), { target: { value: '25' } });
		fireEvent.click(screen.getByRole('button', { name: /Confirm & Enter Dashboard/ }));

		await waitFor(() => expect(completeNationSetup).toHaveBeenCalledTimes(1));
		const postCall = apiFetch.mock.calls.find((c) => c[0] === '/nation-setup');
		expect(postCall).toBeTruthy();
		const payload = JSON.parse(String(postCall?.[1]?.body ?? '{}'));
		expect(payload.targets['9']).toBe(7);
		expect(payload.inventory['9']).toEqual({ language: 'English (US)', tbQty: 25 });
	});

	it('renders IFW Pending Setup notice, rechecks /bootstrap, and mounts cleanly over #eemts-auth-screen', async () => {
		const routeContext = vi.fn();
		const apiFetch = vi.fn(async (path: string) => {
			if (path === '/bootstrap') {
				return { authenticated: true, context: { name: 'Ruth', blockedByPendingNdSetup: false } };
			}
			return {};
		});

		const { bridge } = makeLegacy();
		bridge.apiFetch = apiFetch as typeof bridge.apiFetch;
		bridge.auth = {
			completeSession: vi.fn(),
			routeContext,
			completeNationSetup: vi.fn(),
			signOut: vi.fn(),
			passkeyRegistrationPayload: vi.fn(),
		};
		window.EEMTS_Legacy = bridge;

		render(<AuthGate />);
		act(() => {
			window.dispatchEvent(
				new CustomEvent(LEGACY_EVENTS.authState, {
					detail: {
						mode: 'ifw-pending',
						context: {
							name: 'Ruth',
							pendingNdInfo: { nation: 'Kenya', ndName: 'Pastor John', ndEmail: 'john@eeworks.org' },
						},
					},
				}),
			);
		});

		expect(screen.getByText('National Dashboard Setup Pending')).toBeTruthy();
		expect(screen.getByText(/Pastor John \(john@eeworks\.org\)/)).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: /Check Setup Status/ }));
		await waitFor(() => expect(routeContext).toHaveBeenCalledTimes(1));

		// Verify mountAuthGate attaches OWNED_CLASS + ROOT_ATTR
		cleanup();
		let root: ReturnType<typeof mountAuthGate> = null;
		act(() => {
			root = mountAuthGate(document);
		});
		const screenEl = document.getElementById('eemts-auth-screen')!;
		expect(screenEl.classList.contains(OWNED_CLASS)).toBe(true);
		expect(screenEl.querySelector(`[${ROOT_ATTR}="auth-gate"]`)).not.toBeNull();
		act(() => {
			root?.unmount();
		});
	});

	it('6.9.5: a privileged PIN-only sign-in must enrol 2FA before the portal opens (no skip)', async () => {
		// Like the real bridge, storing the token marks the session active, which hides the sign-in screen.
		const completeSession = vi.fn(async () => {
			document.documentElement.classList.add('eemts-session-active');
		});
		const routeContext = vi.fn();
		const signedIn = { sessionToken: 'sess-pending', mfaEnrolmentRequired: true, context: { name: 'Ada Admin', email: 'ada@eeworks.org', requiresMfa: true } };
		const apiFetch = vi.fn(async (path: string) => {
			if (path === '/auth/login/initiate') return { authStep: 'pin', isFirstAccess: false, firstName: 'Ada' };
			if (path === '/auth/pin/verify') return signedIn;
			if (path === '/auth/totp/setup') return { secret: 'JBSWY3DPEHPK3PXP', otpauthUri: 'otpauth://totp/EEMTS:ada?secret=JBSWY3DPEHPK3PXP' };
			if (path === '/auth/totp/enable') return { success: true, backupCodes: ['AAAA-1111', 'BBBB-2222'] };
			return {};
		});

		const { bridge } = makeLegacy();
		bridge.apiFetch = apiFetch as typeof bridge.apiFetch;
		bridge.auth = { completeSession, routeContext, completeNationSetup: vi.fn(), signOut: vi.fn(), passkeyRegistrationPayload: vi.fn() };
		window.EEMTS_Legacy = bridge;

		render(<AuthGate />);
		fireEvent.click(screen.getByRole('button', { name: /Get Started/ }));
		await waitFor(() => expect(screen.getByLabelText('Your Email Address')).toBeTruthy());
		fireEvent.change(screen.getByLabelText('Your Email Address'), { target: { value: 'ada@eeworks.org' } });
		fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
		await waitFor(() => expect(screen.getByLabelText('4-Digit Login PIN')).toBeTruthy());
		fireEvent.change(screen.getByLabelText('4-Digit Login PIN'), { target: { value: '1234' } });

		// The session token is kept but the portal is not entered; enrolment opens with no way to skip it.
		await waitFor(() => expect(screen.getByText(/required for your role/i)).toBeTruthy());
		expect(completeSession).toHaveBeenCalledWith(signedIn, { skipRoute: true });
		expect(screen.queryByText(/Skip 2FA setup/)).toBeNull();
		expect(screen.getByRole('button', { name: /Sign out/ })).toBeTruthy();
		expect(document.documentElement.classList.contains('eemts-session-active')).toBe(false);

		fireEvent.change(screen.getByLabelText(/6-Digit Verification Code/), { target: { value: '123456' } });
		await waitFor(() => expect(screen.getByText('AAAA-1111')).toBeTruthy());

		// Continuing replays the sign-in so the portal data loads now that the session is full.
		fireEvent.click(screen.getByRole('button', { name: /Continue to Portal/ }));
		await waitFor(() => expect(completeSession).toHaveBeenCalledTimes(2));
		expect(completeSession).toHaveBeenLastCalledWith(signedIn);
		expect(routeContext).not.toHaveBeenCalled();
		document.documentElement.classList.remove('eemts-session-active');
	});

	it('6.9.5: an emailed PIN reset goes to the Authenticator step when 2FA is on', async () => {
		window.history.replaceState({}, '', '/portal/?eemts_pin_reset=rst-1');
		const completeSession = vi.fn().mockResolvedValue(undefined);
		const apiFetch = vi.fn(async (path: string) => {
			if (path === '/auth/pin/reset-complete') return { success: true, requiresTotp: true, totpToken: 'tok-9' };
			return {};
		});
		const { bridge } = makeLegacy();
		bridge.apiFetch = apiFetch as typeof bridge.apiFetch;
		bridge.auth = { completeSession, routeContext: vi.fn(), completeNationSetup: vi.fn(), signOut: vi.fn(), passkeyRegistrationPayload: vi.fn() };
		window.EEMTS_Legacy = bridge;

		render(<AuthGate />);
		const fields = await waitFor(() => {
			const els = document.querySelectorAll<HTMLInputElement>('input[type="password"], input[inputmode="numeric"]');
			expect(els.length).toBeGreaterThanOrEqual(2);
			return els;
		});
		fireEvent.change(fields[0]!, { target: { value: '4826' } });
		fireEvent.change(fields[1]!, { target: { value: '4826' } });
		fireEvent.submit(fields[1]!.closest('form')!);

		await waitFor(() => expect(screen.getByLabelText('6-Digit Authenticator Code')).toBeTruthy());
		expect(screen.getByText('Two-Factor Verification')).toBeTruthy();
		expect(completeSession).not.toHaveBeenCalled();
		window.history.replaceState({}, '', '/');
	});

	it('loads Google Workspace GSI script once, surfaces network error cleanly, and routes valid credentials to PIN', async () => {
		const apiFetch = vi.fn(async (path: string) => {
			if (path === '/auth/google') {
				return { success: true, authStep: 'pin', email: 'grace@eeworks.org', firstName: 'Grace', hasPin: true };
			}
			return {};
		});
		const { bridge } = makeLegacy();
		bridge.apiFetch = apiFetch as typeof bridge.apiFetch;
		window.EEMTS_Legacy = bridge;
		window.EEMTS_CONFIG = { version: '6.11.2', restUrl: '/wp-json/eemts/v1', nonce: 'n', googleWorkspaceClientId: '123456-abc.apps.googleusercontent.com' };
		try {
			render(<AuthGate />);
			fireEvent.click(screen.getByRole('button', { name: /Get Started/ }));
			await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy());
			const gsiScripts = document.head.querySelectorAll<HTMLScriptElement>('script[data-eemts-gsi="1"]');
			expect(gsiScripts).toHaveLength(1);

			const btn = screen.getByRole('button', { name: /Continue with Google Workspace/i });
			fireEvent.click(btn);
			gsiScripts[0]!.dispatchEvent(new Event('error'));
			expect(await screen.findByText(/Unable to reach Google Sign-In/)).toBeTruthy();

			let capturedCb: ((r: { credential: string }) => void) | null = null;
			(window as unknown as Record<string, unknown>).google = {
				accounts: {
					id: {
						initialize: (opts: { callback: (r: { credential: string }) => void }) => {
							capturedCb = opts.callback;
						},
						prompt: vi.fn(),
					},
				},
			};
			fireEvent.click(screen.getByRole('button', { name: /Continue with Google Workspace/i }));
			expect(capturedCb).toBeTruthy();
			await act(async () => {
				capturedCb!({ credential: 'header.payload.sig' });
			});
			expect(await screen.findByText(/Welcome back, Grace/i)).toBeTruthy();
			expect(screen.getByLabelText(/4-Digit Login PIN/i)).toBeTruthy();
		} finally {
			document.head.querySelectorAll('script[data-eemts-gsi="1"]').forEach((s) => s.remove());
			delete (window as unknown as Record<string, unknown>).google;
			delete window.EEMTS_CONFIG;
		}
	});
});
