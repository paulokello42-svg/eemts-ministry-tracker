import { act } from 'react';
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GovernanceHub, GovernanceScope, TeamMemberRecord } from '../src/governance';
import { OverlaysHost } from '../src/overlays/OverlaysHost';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeGovernanceHub, makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
configure({ asyncUtilTimeout: 8000 });

describe('React OverlaysHost (Health Glossary, Command Search, Offline Review, Record & Cohort Drawer)', () => {
	let fake: ReturnType<typeof makeLegacy>;
	let ui: ReturnType<typeof makeUi>;

	beforeEach(() => {
		fake = makeLegacy({
			context: {
				isAdmin: true,
				canEnterRecords: true,
				editableNations: ['Kenya'],
				continentMap: { Africa: { 'East Africa': ['Kenya', 'Uganda'] } },
			},
			programs: [
				{ id: 1, name: 'EE Classic', code_prefix: 'EEC', category: 'adults' },
				{ id: 2, name: 'Hope for Kids', code_prefix: 'HFK', category: 'children' },
			],
			workshops: [
				{
					code: 'KEN-WS-001',
					programId: 1,
					programName: 'EE Classic',
					nation: 'Kenya',
					host: 'Grace Chapel',
					location: 'Nairobi',
					status: 'Completed',
					startDate: '2026-03-10',
					endDate: '2026-03-12',
					churches: 4,
					participants: 22,
					storyCount: 2,
				},
			],
			implementations: [
				{
					code: 'KEN-IM-001',
					programId: 2,
					programName: 'Hope for Kids',
					nation: 'Kenya',
					church: 'Hope Chapel',
					location: 'Nairobi',
					status: 'Graduated',
					startDate: '2026-04-01',
					distDate: '2026-06-15',
					targetChildren: 30,
					actualEnrolled: 28,
					gradChildren: 25,
					continuing: 'Yes',
					coordName: 'Jane Doe',
					coordPhone: '+254700000',
					storyCount: 1,
				},
			],
		});
		ui = makeUi(true);
		window.EEMTS_Legacy = fake.bridge;
		window.EEMTS_UI = ui;
	});

	afterEach(() => {
		cleanup();
		__resetLegacyStoreForTests();
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		delete window.EEMTS_Offline;
		delete window.EEMTS_GovernanceHub;
		delete window.EEMTS_ReactOverlays;
		window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
		document.body.innerHTML = '';
	});

	it('6.11: a #story link opens that story in the reader for a signed-in user', async () => {
		vi.mocked(fake.bridge.apiFetch).mockImplementation(async (path: string) =>
			path === '/stories/implementation/UGA-IM-002'
				? { parent: { nation: 'Uganda', program_name: 'Hope for Kids' }, stories: [{ story_id: 4, story_number: 1, story_title: 'Children learn', caption: 'Forty children came.', media_files: [] }, { story_id: 7, story_number: 2, story_title: 'A teacher trained', caption: 'She now teaches.', media_files: [] }] }
				: { ok: true },
		);
		window.history.replaceState(null, '', '#story/implementation/UGA-IM-002/7');
		render(<OverlaysHost />);
		const dialog = await screen.findByRole('dialog');
		expect(await within(dialog).findByRole('heading', { name: 'A teacher trained' })).toBeTruthy();
		expect(within(dialog).getByText('Story 2 of 2')).toBeTruthy();
		fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' })[0]!);
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		await waitFor(() => expect(window.location.hash).toBe(''));
	});

	it('opens the Health Glossary modal and closes cleanly', async () => {
		render(<OverlaysHost />);
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openHealthGlossary()).toBe(true);
		});
		const dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('Ministry Health & Leaderboard Glossary')).toBeTruthy();
		expect(within(dialog).getByText('Church Activation Rate & Launch Velocity')).toBeTruthy();
		fireEvent.click(within(dialog).getByRole('button', { name: 'Close Guide' }));
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('opens Command Search, filters records and executes keyboard selection', async () => {
		render(<OverlaysHost />);
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openCommandSearch()).toBe(true);
		});
		const combo = await screen.findByRole('combobox');
		fireEvent.change(combo, { target: { value: 'Grace Chapel' } });
		expect(screen.getByRole('option', { name: /KEN-WS-001 — Grace Chapel/ })).toBeTruthy();
		fireEvent.keyDown(combo, { key: 'Enter' });
		expect(fake.actions.openRecordInTab).toHaveBeenCalledWith('workshop', 'KEN-WS-001');
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('opens Offline Sync Review modal, retries and discards refused items', async () => {
		const refused: EemtsOfflineItem[] = [
			{
				id: 42,
				endpoint: '/workshops',
				payload: { code: 'KEN-WS-999', nation: 'Kenya' },
				queuedAt: Date.now() - 60_000,
				refused: true,
				refusedAt: Date.now() - 10_000,
				refusedStatus: 422,
				refusedMessage: 'Invalid end date',
			},
		];
		const retryRefused = vi.fn(async () => ({ synced: 1 }));
		const discardRefused = vi.fn(async () => {
			refused.length = 0;
		});
		window.EEMTS_Offline = {
			getRefused: vi.fn(async () => [...refused]),
			retryRefused,
			discardRefused,
			describeItem: () => ({ label: 'Workshop', details: 'KEN-WS-999 · Kenya' }),
		};

		render(<OverlaysHost />);
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openOfflineReview()).toBe(true);
		});

		await waitFor(() => expect(screen.getByText(/Workshop · KEN-WS-999 · Kenya/)).toBeTruthy());
		expect(screen.getByText(/Reason: Invalid end date/)).toBeTruthy();

		fireEvent.click(screen.getByRole('button', { name: /Try sending Workshop/ }));
		await waitFor(() => expect(retryRefused).toHaveBeenCalledWith(42));

		fireEvent.click(screen.getByRole('button', { name: /Discard Workshop/ }));
		await waitFor(() => expect(discardRefused).toHaveBeenCalledWith(42));
		await waitFor(() => expect(screen.getByText(/Nothing needs review/)).toBeTruthy());
	});

	it('drills from Tier 2 KPI cohort into Tier 3 Record Detail and navigates Back', async () => {
		render(<OverlaysHost />);
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openDrilldown({ kind: 'kpi', kpiKey: 'ws' })).toBe(true);
		});
		const drawer = await screen.findByRole('dialog');
		expect(within(drawer).getByText('Active & Completed Workshops')).toBeTruthy();
		expect(within(drawer).queryByText(/TIER 2|4-Tier Drill-Down/)).toBeNull();

		// Drill into Tier 3 record from the cohort list
		fireEvent.click(within(drawer).getByRole('button', { name: /KEN-WS-001/ }));
		expect(within(drawer).getByText('KEN-WS-001 — Grace Chapel')).toBeTruthy();
		expect(within(drawer).getByRole('button', { name: /Edit Record/ })).toBeTruthy();

		// Back returns to Tier 2 cohort
		fireEvent.click(within(drawer).getByRole('button', { name: 'Back' }));
		expect(within(drawer).getByText('Active & Completed Workshops')).toBeTruthy();

		// Direct Tier 3 open triggers Edit action cleanly
		act(() => {
			window.EEMTS_ReactOverlays?.openRecord('implementation', 'KEN-IM-001');
		});
		expect(within(drawer).getByText('KEN-IM-001 — Hope Chapel')).toBeTruthy();
		expect(within(drawer).getByText('Jane Doe')).toBeTruthy();
		fireEvent.click(within(drawer).getByRole('button', { name: /Edit Record/ }));
		expect(fake.actions.editImplementation).toHaveBeenCalledWith('KEN-IM-001');
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('opens Strategic Plan and Offered Programs modals and saves payloads via apiFetch', async () => {
		const apiFetch = fake.bridge.apiFetch as ReturnType<typeof vi.fn>;
		render(<OverlaysHost />);

		// Strategic Plan
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openStrategicPlan()).toBe(true);
		});
		let dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('Set / Update Annual Strategic Plan')).toBeTruthy();
		const plannedInputs = within(dialog).getAllByLabelText('Planned Events:') as HTMLInputElement[];
		expect(plannedInputs).toHaveLength(2);
		fireEvent.change(plannedInputs[0]!, { target: { value: '15' } });
		fireEvent.click(within(dialog).getByRole('button', { name: 'Save Annual Strategic Plan' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(apiFetch).toHaveBeenCalledWith(
			'/strategic-plan',
			expect.objectContaining({
				method: 'POST',
				body: expect.stringContaining('"targetEvents":15'),
			}),
		);
		expect(fake.bridge.refreshWorkspace).toHaveBeenCalled();

		// Offered Programs (protected programs with existing records are disabled)
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openManagePrograms()).toBe(true);
		});
		dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('Offered Training Programs')).toBeTruthy();
		expect(within(dialog).getAllByText('Has Records (Protected)')).toHaveLength(2);
		fireEvent.click(within(dialog).getByRole('button', { name: 'Save Offered Programs' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(apiFetch).toHaveBeenCalledWith(
			'/nation-programs',
			expect.objectContaining({
				method: 'POST',
				body: expect.stringContaining('"nation":"Kenya"'),
			}),
		);

		// Non-ND/Admin/Comms user can still open Offered Programs in read-only View Only mode.
		cleanup();
		const viewer = makeLegacy({
			context: { isAdmin: false, isNationalDirector: false, isNationalComms: false, continentMap: { Africa: { 'East Africa': ['Kenya'] } }, nationProgramsMap: { Kenya: [1] } },
			programs: fake.state.programs,
		});
		window.EEMTS_Legacy = viewer.bridge;
		render(<OverlaysHost />);
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openManagePrograms()).toBe(true);
		});
		dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText(/View Only/)).toBeTruthy();
		expect(within(dialog).queryByRole('button', { name: 'Save Offered Programs' })).toBeNull();
		expect((within(dialog).getAllByRole('checkbox')[0] as HTMLInputElement).disabled).toBe(true);
		window.EEMTS_Legacy = fake.bridge;
	});

	it('validates and submits Bug Report modal and loads 360 Church Profile modal', async () => {
		const apiFetch = fake.bridge.apiFetch as ReturnType<typeof vi.fn>;
		render(<OverlaysHost />);

		// Bug report inline validation + submit
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openBugReport()).toBe(true);
		});
		let dialog = await screen.findByRole('dialog');
		fireEvent.click(within(dialog).getByRole('button', { name: 'Submit Bug Report' }));
		expect(within(dialog).getByText(/Please describe what happened/)).toBeTruthy();
		fireEvent.change(within(dialog).getByLabelText(/Describe what happened/), { target: { value: 'Filter button misaligned' } });
		fireEvent.click(within(dialog).getByRole('button', { name: 'Submit Bug Report' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(apiFetch).toHaveBeenCalledWith(
			'/support/bug-report',
			expect.objectContaining({
				method: 'POST',
				body: expect.stringContaining('Filter button misaligned'),
			}),
		);

		// 360 Church Profile
		apiFetch.mockResolvedValueOnce({
			church: { name: 'Grace Chapel', nation_name: 'Kenya', city_town: 'Nairobi', coord_name: 'Pastor Paul' },
			workshops: [{ code: 'KEN-WS-001', program_name: 'EE Classic', status: 'Completed', start_date: '2026-03-10', participants_count: 22 }],
			implementations: [{ code: 'KEN-IM-001', program_name: 'Hope for Kids', status: 'Graduated', semester: 1, start_date: '2026-04-01', grad_participants: 25 }],
		});
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openChurchProfile(7)).toBe(true);
		});
		dialog = await screen.findByRole('dialog');
		await waitFor(() => expect(within(dialog).getByText('Grace Chapel')).toBeTruthy());
		expect(within(dialog).getByText('Pastor Paul')).toBeTruthy();
		expect(within(dialog).getByText(/KEN-IM-001 · Hope for Kids/)).toBeTruthy();
		expect(within(dialog).getByText(/KEN-WS-001 · EE Classic/)).toBeTruthy();
	});

	it('opens Governance Profile, ND, Event Detail, Team Inspector and Team Form modals', async () => {
		const apiFetch = fake.bridge.apiFetch as ReturnType<typeof vi.fn>;
		const scope: GovernanceScope = {
			scopeType: 'nation',
			scopeKey: 'Kenya',
			displayName: 'Kenya',
			canEdit: true,
			canManageTeam: true,
			profile: { eeStartedYear: '1988', multiplyingStatus: 'Multiplying Nation', govRegStatus: 'Registered NGO / FBO' },
			nationalDirector: { fullName: 'Dr. Samuel Kip', role: 'National Director', email: 'nd@ee.org', phone: '+254711111' },
		};
		const hub = makeGovernanceHub(scope);
		window.EEMTS_GovernanceHub = hub as unknown as GovernanceHub;

		render(<OverlaysHost />);

		// 1. Nation Profile modal
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openGovProfile(scope)).toBe(true);
		});
		let dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('Edit Kenya Status & Registration')).toBeTruthy();
		fireEvent.change(within(dialog).getByLabelText('Registration Ref.'), { target: { value: 'NGO-900' } });
		fireEvent.click(within(dialog).getByRole('button', { name: 'Save Changes' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(apiFetch).toHaveBeenCalledWith(
			'/governance/profile',
			expect.objectContaining({ method: 'POST', body: expect.stringContaining('"govRegNumber":"NGO-900"') }),
		);
		expect(hub.reload).toHaveBeenCalled();

		// 2. National Director modal
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openGovNd(scope)).toBe(true);
		});
		dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('Dr. Samuel Kip')).toBeTruthy();
		expect(within(dialog).getByText('nd@ee.org')).toBeTruthy();
		fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' })[0]!);
		expect(screen.queryByRole('dialog')).toBeNull();

		// 3. Upcoming Event Detail modal
		act(() => {
			expect(
				window.EEMTS_ReactOverlays?.openGovEventDetail({
					code: 'KEN-WS-010',
					title: 'Nairobi Equipping Summit',
					eventKind: 'workshop',
					programName: 'EE Classic',
					nationName: 'Kenya',
					location: 'Nairobi',
					startDate: '2026-12-20',
				}),
			).toBe(true);
		});
		dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('Nairobi Equipping Summit')).toBeTruthy();
		expect(within(dialog).getByText('KEN-WS-010')).toBeTruthy();
		fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' })[0]!);

		// 4. Team Member Inspector -> Edit -> Team Form save
		const member: TeamMemberRecord = {
			id: 5,
			groupType: 'board',
			fullName: 'Elder John',
			roleTitle: 'Board Chair',
			phoneNumber: '+254722222',
			yearJoined: '2019',
			expertiseArea: 'Governance',
			memberStatus: 'Current',
			yearLeft: '',
			isPortal: false,
		};
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openGovTeamDetail(scope, member)).toBe(true);
		});
		dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('NATIONAL BOARD')).toBeTruthy();
		fireEvent.click(within(dialog).getByRole('button', { name: 'Edit' }));

		dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('Edit Member Record')).toBeTruthy();
		fireEvent.change(within(dialog).getByLabelText('Role *'), { target: { value: 'Board Chairman' } });
		fireEvent.click(within(dialog).getByRole('button', { name: 'Save Record' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(apiFetch).toHaveBeenCalledWith(
			'/governance/team',
			expect.objectContaining({ method: 'POST', body: expect.stringContaining('"roleTitle":"Board Chairman"') }),
		);

		// 5. Team Member Inspector -> Remove
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openGovTeamDetail(scope, member)).toBe(true);
		});
		dialog = await screen.findByRole('dialog');
		fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(apiFetch).toHaveBeenCalledWith(
			'/governance/team/delete',
			expect.objectContaining({ method: 'POST', body: expect.stringContaining('"id":5') }),
		);
	});

	it('opens My Profile & Security modal: saves profile, changes PIN, enables 2FA with backup codes, and opens Bug Report', async () => {
		Object.defineProperty(window, 'PushManager', { value: function PushManager() {}, configurable: true });
		Object.defineProperty(window, 'Notification', { value: { permission: 'granted' }, configurable: true });
		Object.defineProperty(navigator, 'serviceWorker', {
			value: {
				ready: Promise.resolve({
					pushManager: {
						getSubscription: vi.fn(async () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1' })),
					},
				}),
			},
			configurable: true,
		});

		const apiFetch = fake.bridge.apiFetch as ReturnType<typeof vi.fn>;
		apiFetch.mockImplementation(async (path: string) => {
			if (path === '/profile') {
				return {
					profile: {
						firstName: 'Paulo',
						lastName: 'Mwangi',
						fullName: 'Paulo Mwangi',
						nation: 'Kenya',
						role: 'National Director',
						email: 'paulo@ee.org',
						phoneCountryCode: '+254',
						phoneNumber: '700111222',
					},
				};
			}
			if (path === '/auth/passkey/list') return { totpEnabled: false, passkeys: [] };
			if (path === '/user/preferences') {
				return {
					preferences: {
						landingScopeMode: 'remember',
						notifyMilestones: true,
						notifyDigest: true,
						pushMilestones: true,
						pushRestocks: true,
						pushOverdue: false,
						pushWeeklyDigest: true,
					},
				};
			}
			if (path === '/push/vapid-public-key') return { available: true, publicKey: 'BAES_pub', subscriptionCount: 1 };
			if (path === '/push/test') return { success: true, sent: 1, failed: 0, deactivated: 0 };
			if (path === '/auth/totp/setup') return { secret: 'JBSWY3DPEHPK3PXP', otpauthUri: 'otpauth://totp/EEMTS:paulo@ee.org?secret=JBSWY3DPEHPK3PXP' };
			if (path === '/auth/totp/enable') return { backupCodes: ['AAAA-1111', 'BBBB-2222'] };
			return { ok: true };
		});
		ui.getWorldNations = () => [{ name: 'Kenya', dial: '+254', iso2: 'KE', flag: '🇰🇪' }];

		render(<OverlaysHost />);
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openProfile()).toBe(true);
		});

		const dialog = await screen.findByRole('dialog');
		await waitFor(() => expect((within(dialog).getByLabelText('First Name *') as HTMLInputElement).value).toBe('Paulo'));
		// Role & Email appear in the avatar hero, never duplicated in a separate administrator card below.
		expect(within(dialog).getByText('National Director')).toBeTruthy();
		expect(within(dialog).getByText('paulo@ee.org')).toBeTruthy();
		expect(within(dialog).queryByText('Managed by your administrator')).toBeNull();

		// Switch to Settings tab: update PIN, enable 2FA, verify per-trigger push toggles & Send test notification
		fireEvent.click(within(dialog).getByRole('tab', { name: /Settings/ }));
		expect(within(dialog).getByText('Settings & Security')).toBeTruthy();

		// Per-trigger push preferences & Send test notification
		const milestoneToggle = within(dialog).getByLabelText('Milestone & graduation alerts') as HTMLInputElement;
		const restocksToggle = within(dialog).getByLabelText('Material restock requests & decisions') as HTMLInputElement;
		const overdueToggle = within(dialog).getByLabelText('Overdue classes alerts') as HTMLInputElement;
		const digestToggle = within(dialog).getByLabelText('Weekly Monday digest') as HTMLInputElement;
		expect(milestoneToggle.checked).toBe(true);
		expect(restocksToggle.checked).toBe(true);
		expect(overdueToggle.checked).toBe(false);
		expect(digestToggle.checked).toBe(true);

		fireEvent.click(restocksToggle);
		fireEvent.click(overdueToggle);
		fireEvent.click(within(dialog).getByRole('button', { name: 'Save Preferences' }));
		await waitFor(() =>
			expect(apiFetch).toHaveBeenCalledWith(
				'/user/preferences',
				expect.objectContaining({
					method: 'POST',
					body: JSON.stringify({
						landingScopeMode: 'remember',
						notifyMilestones: true,
						notifyDigest: true,
						pushMilestones: true,
						pushRestocks: false,
						pushOverdue: true,
						pushWeeklyDigest: true,
					}),
				}),
			),
		);

		const testPushBtn = await within(dialog).findByRole('button', { name: 'Send test notification' });
		await waitFor(() => expect((testPushBtn as HTMLButtonElement).disabled).toBe(false));
		fireEvent.click(testPushBtn);
		await waitFor(() =>
			expect(apiFetch).toHaveBeenCalledWith('/push/test', expect.objectContaining({ method: 'POST' })),
		);
		expect(await within(dialog).findByText('Test notification sent (1 delivered).')).toBeTruthy();

		fireEvent.change(within(dialog).getByLabelText('Current PIN'), { target: { value: '1234' } });
		fireEvent.change(within(dialog).getByLabelText('New 4-Digit PIN'), { target: { value: '5678' } });
		fireEvent.click(within(dialog).getByRole('button', { name: 'Update PIN' }));
		await waitFor(() =>
			expect(apiFetch).toHaveBeenCalledWith(
				'/auth/pin/change',
				expect.objectContaining({ method: 'POST', body: JSON.stringify({ currentPin: '1234', newPin: '5678' }) }),
			),
		);

		fireEvent.click(within(dialog).getByRole('button', { name: 'Configure 2FA' }));
		await waitFor(() => expect(within(dialog).getByText('JBSWY3DPEHPK3PXP')).toBeTruthy());
		fireEvent.change(within(dialog).getByLabelText(/6-digit verification code/), { target: { value: '654321' } });
		fireEvent.click(within(dialog).getByRole('button', { name: 'Verify & Activate' }));
		await waitFor(() => expect(within(dialog).getByText('AAAA-1111')).toBeTruthy());
		expect(within(dialog).getByText('Active')).toBeTruthy();

		// Switch back to Profile tab & save
		fireEvent.click(within(dialog).getByRole('tab', { name: /Profile/ }));
		fireEvent.change(within(dialog).getByLabelText('First Name *'), { target: { value: 'Paul' } });
		fireEvent.click(within(dialog).getByRole('button', { name: 'Save Profile' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(apiFetch).toHaveBeenCalledWith(
			'/profile',
			expect.objectContaining({ method: 'POST', body: expect.stringContaining('"firstName":"Paul"') }),
		);
	});

	it('opens Policy modal, Install App modal, and Story Manager (Reader + Editable Studio)', async () => {
		window.EEMTS_Stories = {
			getArchetypes: () => [
				{
					key: 'trainee_salvation',
					title: 'Trainee Salvation',
					short: 'A trainee trusts Christ',
					beats: [{ key: 'before', label: 'Before', placeholder: 'What they believed before...' }],
				},
			],
			findArchetype: () => ({
				key: 'trainee_salvation',
				title: 'Trainee Salvation',
				beats: [{ key: 'before', label: 'Before', placeholder: 'What they believed before...' }],
			}),
			getSubjectRoles: () => [{ key: 'trainee', label: 'Trainee' }],
			evaluateVitality: () => ({ hasHuman: true, hasArc: true, hasDetail: false, hasVoice: true }),
			startVoiceDictation: vi.fn(),
		};

		render(<OverlaysHost />);

		// 1. Policy modal tab switching
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openPolicy()).toBe(true);
		});
		let dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText(/Strictly Internal Affiliated Use Only/)).toBeTruthy();
		expect(within(dialog).getByText(/Exclusive EE Data Ownership & AI Protection/)).toBeTruthy();
		fireEvent.click(within(dialog).getByRole('tab', { name: 'Privacy' }));
		expect(within(dialog).getByText(/Exclusive EE Ownership & Prohibition of AI Claims/)).toBeTruthy();
		fireEvent.click(within(dialog).getByRole('tab', { name: 'Child Safeguarding' }));
		expect(within(dialog).getByText(/Child & Youth Protection/)).toBeTruthy();
		fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' })[0]!);
		expect(screen.queryByRole('dialog')).toBeNull();

		// 2. Install App guide modal
		const triggerNative = vi.fn();
		act(() => {
			expect(
				window.EEMTS_ReactOverlays?.openInstallGuide({
					deviceLabel: 'Android',
					browserLabel: 'Chrome',
					stepsHtml: '<p>Tap Install</p>',
					hasNativePrompt: true,
					needsCopy: true,
					onTriggerNative: triggerNative,
				}),
			).toBe(true);
		});
		dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('Android • Chrome')).toBeTruthy();
		fireEvent.click(within(dialog).getByRole('button', { name: /Install EEMTS App Now/ }));
		expect(triggerNative).toHaveBeenCalledTimes(1);
		fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' })[0]!);

		// 3. Story Manager (read-only): 6.11 opens the story reader, with a #story link in the address
		const fetchFn = vi.fn(async () => ({
			parent: { program_category: 'adult', program_name: 'EE Classic', nation: 'Kenya', host: 'Grace Chapel' },
			stories: [
				{
					story_id: 10,
					story_number: 1,
					story_type: 'trainee_salvation',
					story_title: 'A Bold Step of Faith',
					direct_quote: 'Jesus changed my heart.',
					caption: 'During OJT in Nairobi, a quiet trainee shared the Gospel clearly and saw a neighbor trust Christ.',
					consent_status: 'yes',
					media_files: [],
				},
			],
		}));
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openStoryManager({ type: 'workshop', code: 'KEN-WS-001', fetchFn, canEdit: false })).toBe(true);
		});
		dialog = await screen.findByRole('dialog');
		await waitFor(() => expect(within(dialog).getByText('A Bold Step of Faith')).toBeTruthy());
		expect(within(dialog).getByText(/Jesus changed my heart/)).toBeTruthy();
		expect(within(dialog).getByRole('heading', { name: 'A Bold Step of Faith' }).getAttribute('translate')).toBe('no');
		await waitFor(() => expect(window.location.hash).toBe('#story/workshop/KEN-WS-001/10'));
		fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' })[0]!);
		await waitFor(() => expect(window.location.hash).toBe(''));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

		// 4. Story Manager (Editable Studio — edits existing story and saves)
		const saveStoryFn = vi.fn(async () => {});
		const onSaved = vi.fn();
		act(() => {
			expect(
				window.EEMTS_ReactOverlays?.openStoryManager({
					type: 'workshop',
					code: 'KEN-WS-001',
					fetchFn,
					saveStoryFn,
					onSaved,
					canEdit: true,
				}),
			).toBe(true);
		});
		dialog = await screen.findByRole('dialog');
		await waitFor(() => expect(within(dialog).getByText('Submitted Stories (1)')).toBeTruthy());
		// 6.11.1: one footer flow. Only Close shows until something can be saved.
		expect(within(dialog).queryByRole('button', { name: 'Save Story' })).toBeNull();
		fireEvent.click(within(dialog).getByRole('button', { name: 'Add another story' }));
		expect(within(dialog).getByRole('heading', { name: 'New story 02' })).toBeTruthy();
		expect(dialog.querySelector('.eemts-studio-mini-list')?.textContent).toContain('A Bold Step of Faith');
		expect(within(dialog).getByRole('button', { name: /^Next/ })).toBeTruthy();
		expect(within(dialog).queryByRole('button', { name: 'Save Story' })).toBeNull();
		expect(within(dialog).queryByRole('button', { name: /Next Step|Previous Step/ })).toBeNull();
		fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel new story' }));
		expect(dialog.querySelector('.eemts-studio-mini-list')).toBeNull();
		fireEvent.click(within(dialog).getByRole('button', { name: 'Edit' }));
		fireEvent.change(within(dialog).getByLabelText('Story Headline'), { target: { value: 'Updated Bold Step' } });
		fireEvent.click(within(dialog).getByRole('button', { name: 'Save Story' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(saveStoryFn).toHaveBeenCalledWith(
			'workshop',
			'KEN-WS-001',
			expect.arrayContaining([expect.objectContaining({ story_id: 10, story_title: 'Updated Bold Step' })]),
		);
		expect(onSaved).toHaveBeenCalledTimes(1);
		delete window.EEMTS_Stories;
	});

	it('opens mandatory SessionTimeoutModal and GovPinEventModal', async () => {
		const apiFetch = fake.bridge.apiFetch as ReturnType<typeof vi.fn>;
		const scope: GovernanceScope = {
			scopeType: 'nation',
			scopeKey: 'Kenya',
			displayName: 'Kenya',
			canEdit: true,
			profile: { eeStartedYear: '1988', multiplyingStatus: 'Multiplying Nation', pinnedEvents: [] },
		};
		const hub = makeGovernanceHub(scope);
		window.EEMTS_GovernanceHub = hub as unknown as GovernanceHub;

		render(<OverlaysHost />);

		// 1. Session Timeout mandatory alertdialog (Escape does not dismiss)
		const onContinue = vi.fn(async () => {});
		const onSignOut = vi.fn();
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openSessionTimeout({ totalSeconds: 60, onContinue, onSignOut })).toBe(true);
		});
		const alertDialog = await screen.findByRole('alertdialog');
		expect(within(alertDialog).getByText('Still working in EEMTS?')).toBeTruthy();
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(screen.getByRole('alertdialog')).toBeTruthy();
		fireEvent.click(within(alertDialog).getByRole('button', { name: 'Continue Session' }));
		await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
		expect(onContinue).toHaveBeenCalledTimes(1);

		// 2. Pin Upcoming Event modal (validates required fields and appends pinned event)
		act(() => {
			expect(window.EEMTS_ReactOverlays?.openGovPinEvent(scope)).toBe(true);
		});
		const dialog = await screen.findByRole('dialog');
		fireEvent.click(within(dialog).getByRole('button', { name: 'Pin to Schedule' }));
		expect(within(dialog).getByText('Event title is required.')).toBeTruthy();
		fireEvent.change(within(dialog).getByLabelText('Event Title *'), { target: { value: 'National Prayer Summit' } });
		fireEvent.change(within(dialog).getByLabelText('Start Date *'), { target: { value: '2026-12-25' } });
		fireEvent.click(within(dialog).getByRole('button', { name: 'Pin to Schedule' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(apiFetch).toHaveBeenCalledWith(
			'/governance/profile',
			expect.objectContaining({ method: 'POST', body: expect.stringContaining('National Prayer Summit') }),
		);
		expect(hub.reload).toHaveBeenCalled();
	});

	it('mounts zero closed overlays at boot so idle modals never subscribe to workspace data updates', () => {
		const getStateSpy = vi.spyOn(fake.bridge, 'getState');
		render(<OverlaysHost />);
		expect(getStateSpy).not.toHaveBeenCalled();

		act(() => {
			window.dispatchEvent(new CustomEvent('eemts:data-updated'));
		});
		expect(getStateSpy).not.toHaveBeenCalled();
	});
});
