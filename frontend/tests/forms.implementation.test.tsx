import { act } from 'react';
import { cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
configure({ asyncUtilTimeout: 8000 });
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountForms } from '../src/forms/FormsHost';
import {
	graduationConfirmations,
	graduationState,
	implementationLabels,
	implementationPayload,
	initialImplementationValues,
	programLevels,
	sourceWorkshops,
	stockHint,
	validateImplementation,
	type ImplementationContext,
	type ImplementationValues,
} from '../src/forms/implementation/model';
import type { FormProgram } from '../src/forms/workshop/model';
import type { CategoryLabels } from '../src/legacy';
import { expectGridChildrenSpanned } from './layoutChecks';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LABELS: CategoryLabels = { participant_term: 'Children', reached_label: '', ongoing_label: '', graduated_label: 'Children Graduated', target_label: 'Target Children', enrolled_label: 'Actual Children Enrolled' };
const CLASSIC: FormProgram = { id: 1, name: 'EE Classic', category: 'adult', data_collection_config: { primary_material_name: 'Leader Guide', secondary_material_name: 'Workbook', secondary_per_trainee: 1 } };
const HFK: FormProgram = { id: 2, name: 'Hope for Kids', category: 'children', code_prefix: 'HFK', data_collection_config: { primary_material_name: 'TB', secondary_material_name: 'AB' } };
const SINGLE: FormProgram = { id: 3, name: 'One Book', category: 'adult', data_collection_config: { primary_material_name: 'Guide' } };
const PROGRAMS = [CLASSIC, HFK, SINGLE];
const NEW: ImplementationContext = { previousStatus: '', nextSemesterCode: '' };
const ROW = {
	code: 'KEN-IM-004',
	programId: 2,
	nation: 'Kenya',
	church: 'Grace',
	location: 'Nairobi',
	semester: '2',
	startDate: '2026-01-10',
	distDate: '2026-04-10',
	status: 'Currently Ongoing',
	targetChildren: 40,
	actualEnrolled: 35,
	gradChildren: 0,
	abIssued: 30,
	sourceWorkshopCode: 'KEN-WS-001',
	curriculumLevelId: 7,
	storyCount: 0,
};

const valid = (over: Partial<ImplementationValues> = {}): ImplementationValues => ({
	...initialImplementationValues(null, 1, 'Kenya', PROGRAMS, ['Kenya']),
	church: 'Grace',
	location: 'Nairobi',
	startDate: '2026-01-10',
	distDate: '2026-04-10',
	targetChildren: '40',
	...over,
});

describe('implementation form rules (same as modals.js)', () => {
	it('opens blank, from a row, and from the Graduate button with the count prefilled', () => {
		expect(initialImplementationValues(null, 2, 'Peru', PROGRAMS, ['Kenya'])).toMatchObject({ mode: 'add', programId: '2', nation: 'Kenya', semester: '1', status: 'Scheduled', materialsIssuedByNational: 'No', continuing: '', nextSemester: '2' });
		const edit = initialImplementationValues(ROW, 0, '', PROGRAMS, ['Kenya']);
		expect(edit).toMatchObject({ mode: 'edit', code: 'KEN-IM-004', status: 'Currently Ongoing', materialsIssuedByNational: 'Yes', nextSemester: '3', curriculumLevelId: '7' });
		expect(initialImplementationValues(ROW, 0, '', PROGRAMS, ['Kenya'], 'Graduated')).toMatchObject({ status: 'Graduated', gradChildren: '35' });
		expect(initialImplementationValues({ ...ROW, gradChildren: 20 }, 0, '', PROGRAMS, ['Kenya'], 'Graduated').gradChildren).toBe('20');
	});

	it('labels counts and materials per program', () => {
		expect(implementationLabels(HFK, LABELS, 'No')).toMatchObject({ target: 'Target Children', showNationalFlag: false, showIssued: true, showUsed: true, issued: 'ABs Issued' });
		expect(implementationLabels(CLASSIC, LABELS, 'No')).toMatchObject({ showNationalFlag: true, showIssued: false, showUsed: false });
		expect(implementationLabels(CLASSIC, LABELS, 'Yes')).toMatchObject({ showIssued: true, issued: 'Workbook Issued by National' });
		expect(implementationLabels(SINGLE, LABELS, 'Yes').issued).toBe('Guide Issued by National');
	});

	it('shows national stock of the issued book and warns past it', () => {
		const inv = [{ programId: 1, currPrimary: 9, currSecondary: 50, primaryMaterialName: 'Leader Guide', secondaryMaterialName: 'Workbook' }];
		expect(stockHint(CLASSIC, inv, 10)).toEqual({ available: 50, material: 'Workbook', over: false });
		expect(stockHint(CLASSIC, inv, 60)?.over).toBe(true);
		expect(stockHint(HFK, inv, 1)).toBeNull();
	});

	it('shows the next-semester and reason sections like the legacy form', () => {
		expect(graduationState(valid({ status: 'Graduated', continuing: 'Yes' }), NEW)).toEqual({ graduated: true, alreadyScheduled: false, showNextSemester: true, showReason: false });
		expect(graduationState(valid({ status: 'Graduated', continuing: 'Yes' }), { previousStatus: 'Graduated', nextSemesterCode: 'KEN-IM-009' })).toMatchObject({ alreadyScheduled: true, showNextSemester: false });
		expect(graduationState(valid({ status: 'Graduated', continuing: 'No' }), NEW).showReason).toBe(true);
		expect(graduationState(valid({ status: 'Halted' }), NEW).showReason).toBe(true);
	});

	it('validates fields, dates, email and the graduation choices', () => {
		expect(validateImplementation(valid(), NEW)).toEqual({});
		const blank = initialImplementationValues(null, 1, 'Kenya', PROGRAMS, ['Kenya']);
		expect(Object.keys(validateImplementation(blank, NEW)).sort()).toEqual(['church', 'distDate', 'location', 'startDate']);
		expect(validateImplementation(valid({ distDate: '2026-01-01' }), NEW).distDate).toBe('Graduation date cannot be earlier than the start date.');
		expect(validateImplementation(valid({ coordEmail: 'not-an-email' }), NEW).coordEmail).toBe('Enter a valid email address.');
		expect(validateImplementation(valid({ status: 'Graduated' }), NEW).continuing).toBeDefined();
		expect(validateImplementation(valid({ status: 'Halted' }), NEW).reason).toBe('Please provide an obstacle or halt reason.');
		const yes = validateImplementation(valid({ status: 'Graduated', continuing: 'Yes', nextSemester: '' }), NEW);
		expect(Object.keys(yes).sort()).toEqual(['nextSemester', 'nextStartDate']);
		expect(validateImplementation(valid({ status: 'Graduated', continuing: 'Yes', nextStartDate: '2026-05-01', nextDistDate: '2026-04-01' }), NEW).nextDistDate).toBeDefined();
		expect(validateImplementation(valid({ status: 'Graduated', continuing: 'Yes' }), { previousStatus: 'Graduated', nextSemesterCode: 'X' })).toEqual({});
	});

	it('asks the three graduation confirmations in order', () => {
		expect(graduationConfirmations(valid(), NEW, 'Children')).toEqual([]);
		expect(graduationConfirmations(valid({ status: 'Graduated', gradChildren: '0' }), NEW, 'Children').map((c) => c.title)).toEqual(['Verify Graduated Count']);
		const over = graduationConfirmations(valid({ status: 'Graduated', actualEnrolled: '10', gradChildren: '12' }), NEW, 'Children');
		expect(over.map((c) => c.title)).toEqual(['Verify Graduation vs. Enrollment', 'Confirm Graduation Count']);
		expect(over[1]?.message).toBe('Please confirm that 12 children graduated from this class before marking it Graduated.');
		expect(graduationConfirmations(valid({ status: 'Graduated', gradChildren: '5' }), { previousStatus: 'Graduated', nextSemesterCode: '' }, 'Children')).toEqual([]);
	});

	it('builds the POST body and the funnel-link options', () => {
		expect(implementationPayload(valid({ church: ' Grace ', curriculumLevelId: '7', nextTargetChildren: '15' }), [])).toMatchObject({ mode: 'add', programId: 1, church: 'Grace', curriculumLevelId: 7, targetChildren: 40, materialsIssuedByNational: 'No', nextTargetChildren: 15, stories: [] });
		const ws = [
			{ code: 'KEN-WS-001', nation: 'Kenya', host: 'Grace', startDate: '2026-01-01' },
			{ code: 'UGA-WS-001', nation: 'Uganda', host: 'X' },
		];
		expect(sourceWorkshops(ws, 'kenya')).toEqual([{ code: 'KEN-WS-001', label: 'KEN-WS-001 — Grace (2026-01-01)' }]);
		expect(programLevels([{ id: 7, program_id: 2, level_name: 'Level 2' }, { id: 8, program_id: 1, level_name: 'Other' }], '2')).toEqual([{ id: '7', name: 'Level 2' }]);
	});
});

describe('Implementation form (React, served through EEMTS_ReactForms)', () => {
	let legacy: ReturnType<typeof makeLegacy>;
	let ui: ReturnType<typeof makeUi>;
	let root: Root | null = null;
	const notifySaved = vi.fn(async () => {});
	const legacyOpen = vi.fn();

	function setup({ confirm = true }: { confirm?: boolean } = {}) {
		legacy = makeLegacy({ programs: PROGRAMS as Array<Record<string, unknown>>, context: { editableNations: ['Kenya'] } as never });
		(legacy.state as unknown as { inventory: unknown }).inventory = { byProgram: [{ programId: 1, currPrimary: 5, currSecondary: 20, primaryMaterialName: 'Leader Guide', secondaryMaterialName: 'Workbook' }] };
		ui = makeUi(confirm);
		ui.compressImageFile = vi.fn(async (f: File) => ({ name: f.name, size: f.size }));
		ui.getLanguageCatalog = () => ({ Core: ['English (US)', 'Swahili'] });
		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = ui;
		window.EEMTS_Modals = { notifySaved, openImplementationModal: legacyOpen };
		window.EEMTS_DEEP_HIERARCHY = {
			zones: [],
			programLevels: [{ id: 7, program_id: 2, level_name: 'Level 2' }],
			workshops: [{ code: 'KEN-WS-001', nation: 'Kenya', host: 'Grace', startDate: '2026-01-01' }],
		};
		window.EEMTS_Stories = {
			getArchetypes: () => [{ key: 'church_launch', title: 'Church Launch', beats: [] }],
			findArchetype: () => ({ key: 'church_launch', title: 'Church Launch', beats: [] }),
			getSubjectRoles: () => [{ key: 'child', label: 'Child' }],
			evaluateVitality: () => ({ hasHuman: false, hasArc: false, hasDetail: false, hasVoice: false }),
			startVoiceDictation: () => {},
		};
		act(() => {
			root = mountForms();
		});
	}
	const open = async (row: Record<string, unknown> | null = null, prog = 1, opts: { forceStatus?: string } = {}) => {
		await act(async () => {
			window.EEMTS_ReactForms!.openImplementation(row, prog, 'Kenya', opts);
			await Promise.resolve();
		});
	};
	const dialog = () => screen.queryByRole('dialog');
	const field = (label: RegExp) => within(dialog()!).getByLabelText(label) as HTMLInputElement;
	const type = (label: RegExp, value: string) => fireEvent.change(field(label), { target: { value } });
	const save = async () => {
		await act(async () => {
			fireEvent.click(within(dialog()!).getByRole('button', { name: /Save Implementation|Saving|Validating|Compressing/ }));
		});
	};
	const body = (call = 0) => JSON.parse(String(vi.mocked(legacy.bridge.apiFetch).mock.calls[call]![1]?.body));

	beforeEach(() => {
		notifySaved.mockClear();
		legacyOpen.mockClear();
	});

	afterEach(() => {
		expectGridChildrenSpanned();
		act(() => root?.unmount());
		root = null;
		cleanup();
		document.body.innerHTML = '';
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		delete window.EEMTS_Modals;
		delete window.EEMTS_Stories;
		delete window.EEMTS_DEEP_HIERARCHY;
		delete window.EEMTS_ReactForms;
	});

	it('modals.js reaches the React form and a new record saves', async () => {
		setup();
		await open();
		await screen.findByRole('dialog');
		expect(within(dialog()!).getByRole('heading', { name: 'Add Implementation' })).toBeTruthy();
		type(/Local Church/, 'Grace');
		type(/^Location/, 'Nairobi');
		type(/^Start Date/, '2026-01-10');
		type(/^Graduation Date/, '2026-04-10');
		type(/Target Children/, '40');
		vi.mocked(legacy.bridge.apiFetch).mockResolvedValueOnce({ code: 'KEN-IM-050' });
		await save();
		expect(vi.mocked(legacy.bridge.apiFetch).mock.calls[0]![0]).toBe('/implementations');
		expect(body()).toMatchObject({ mode: 'add', church: 'Grace', targetChildren: 40, status: 'Scheduled' });
		await waitFor(() => expect(dialog()).toBeNull());
		expect(notifySaved).toHaveBeenCalledWith({ type: 'implementation', status: 'Scheduled', code: 'KEN-IM-050', programId: 1 });
	});

	it('shows the national-supply question and the stock hint for non-HFK programs', async () => {
		setup();
		await open();
		await screen.findByRole('dialog');
		expect(within(dialog()!).queryByLabelText(/Issued by National$/)).toBeNull();
		type(/Issued by National Ministry/, 'Yes');
		type(/Workbook Issued by National/, '25');
		expect(dialog()!.textContent).toContain('exceeds available national stock (20 Workbook)');
		type(/Workbook Issued by National/, '5');
		expect(dialog()!.textContent).toContain('Available national stock: 20 Workbook');
	});

	it('keeps the saved funnel link and level, and resets them when nation or program changes', async () => {
		setup();
		await open(ROW, 2);
		await screen.findByRole('dialog');
		expect(field(/Source Training Workshop/).value).toBe('KEN-WS-001');
		expect(field(/Curriculum Level/).value).toBe('7');
		type(/Training Program/, '1');
		expect(field(/Curriculum Level/).value).toBe('0');
		expect(field(/Source Training Workshop/).value).toBe('KEN-WS-001');
	});

	it('graduates from the Graduate button: prefilled count, continuing choice, next semester, story', async () => {
		setup();
		await open(ROW, 2, { forceStatus: 'Graduated' });
		await screen.findByRole('dialog');
		expect(field(/Status/).value).toBe('Graduated');
		expect(field(/Children Graduated/).value).toBe('35');
		await save();
		expect(legacy.bridge.apiFetch).not.toHaveBeenCalled();
		expect(dialog()!.textContent).toContain('Choose whether this church continues to the next semester.');
		expect(dialog()!.textContent).toContain('Story required before Graduation');

		fireEvent.click(within(dialog()!).getByRole('radio', { name: /Yes — Auto-schedule/ }));
		type(/Next Start/, '2026-05-01');
		type(/Authentic Written Story/, Array.from({ length: 59 }, () => 'word').join(' '));
		fireEvent.change(field(/Step 2: Photos/), { target: { files: [new File(['p'], 'p.jpg', { type: 'image/jpeg' })] } });
		fireEvent.click(within(dialog()!).getByRole('radio', { name: /^Yes — Permission/ }));
		await save();
		expect(legacy.bridge.apiFetch).not.toHaveBeenCalled();
		expect(dialog()!.textContent).toContain('at least 60 words');

		type(/Authentic Written Story/, Array.from({ length: 60 }, () => 'word').join(' '));
		vi.mocked(legacy.bridge.apiFetch).mockResolvedValueOnce({ code: 'KEN-IM-004', nextSemesterCode: 'KEN-IM-051' });
		await save();
		expect(ui.confirmDialog).toHaveBeenCalledWith('Confirm Graduation Count', 'Please confirm that 35 children graduated from this class before marking it Graduated.', 'Confirm & Save', false);
		expect(body()).toMatchObject({ mode: 'edit', status: 'Graduated', gradChildren: 35, continuing: 'Yes', nextSemester: '3', nextStartDate: '2026-05-01' });
		expect(body().stories[0]).toMatchObject({ story_type: 'church_launch', subject_role: 'child', consent_status: 'yes' });
		expect(ui.toast).toHaveBeenCalledWith('Implementation saved & next semester auto-scheduled (KEN-IM-051)!', 'success');
	});

	it('requires a reason when halted and stops when a graduation confirmation is declined', async () => {
		setup({ confirm: false });
		await open({ ...ROW, status: 'Graduated', storyCount: 1, gradChildren: 10 }, 2);
		await screen.findByRole('dialog');
		type(/^Status/, 'Halted');
		await save();
		expect(field(/Obstacle \/ Halt Reason/).getAttribute('aria-invalid')).toBe('true');
		type(/^Status/, 'Graduated');
		fireEvent.click(within(dialog()!).getByRole('radio', { name: /No — Halting/ }));
		type(/Obstacle \/ Halt Reason/, 'Pastor moved');
		type(/Children Graduated/, '0');
		await save();
		expect(ui.confirmDialog).toHaveBeenCalledWith('Verify Graduated Count', expect.stringContaining('0 graduated children'), 'Yes, Save', false);
		expect(legacy.bridge.apiFetch).not.toHaveBeenCalled();
	});

	it('closes a crashed form and says so with a Reload action instead of a dead end', async () => {
		setup();
		Object.defineProperty(legacy.state, 'programs', {
			get() {
				throw new Error('boom');
			},
		});
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		await open(ROW, 2, { forceStatus: 'Graduated' });
		await waitFor(() => expect(ui.toast).toHaveBeenCalledWith(expect.stringContaining('could not open'), 'danger', 9000, expect.objectContaining({ actionLabel: 'Reload' })));
		spy.mockRestore();
		expect(legacyOpen).not.toHaveBeenCalled();
		expect(typeof window.EEMTS_ReactForms?.openImplementation).toBe('function');
	});
});
