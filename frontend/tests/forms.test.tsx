import { act } from 'react';
import { cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
configure({ asyncUtilTimeout: 8000 });
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountForms } from '../src/forms/FormsHost';
import { MAX_MEDIA_BYTES, countWords, emptyStory, encodeStoryMedia, storyBundle, validateStory, weaveBeats } from '../src/forms/story/model';
import { dateYearError, initialWorkshopValues, materialLabels, saveConfirmations, validateWorkshop, workshopPayload, type FormProgram, type WorkshopValues } from '../src/forms/workshop/model';
import type { CategoryLabels } from '../src/legacy';
import { expectGridChildrenSpanned } from './layoutChecks';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LABELS: CategoryLabels = { participant_term: 'Adults', reached_label: '', ongoing_label: '', graduated_label: '', target_label: '', enrolled_label: '' };
const CLASSIC: FormProgram = { id: 1, name: 'EE Classic', category: 'adult', code_prefix: 'EEC', data_collection_config: { primary_material_name: 'Leader Guide', secondary_material_name: 'Workbook', primary_per_trainee: 1, secondary_per_trainee: 2 } };
const HFK: FormProgram = { id: 2, name: 'Hope for Kids', category: 'children', code_prefix: 'HFK', data_collection_config: {} };
const SINGLE: FormProgram = { id: 3, name: 'One Book', category: 'adult', data_collection_config: { single_book_only: true } };
const PROGRAMS = [CLASSIC, HFK, SINGLE];
const ROW = { code: 'KEN-WS-007', programId: 2, nation: 'Kenya', zoneId: 0, startDate: '2026-03-01', endDate: '2026-03-03', host: 'Grace', location: 'Nairobi', churches: 4, participants: 30, language: 'Swahili', status: 'Pending', tbUsed: 5, storyCount: 0 };

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
const valid = (over: Partial<WorkshopValues> = {}): WorkshopValues => ({
	...initialWorkshopValues(null, 1, 'Kenya', PROGRAMS, ['Kenya']),
	startDate: '2026-05-01',
	endDate: '2026-05-02',
	host: ' Grace ',
	location: 'Nairobi',
	participants: '20',
	...over,
});

const ARCH: EemtsStoryArchetype = {
	key: 'transformation',
	title: 'Life Transformation',
	dryExample: 'dry',
	vividExample: 'vivid',
	beats: [
		{ key: 'before', label: 'Before', placeholder: 'Who was it?' },
		{ key: 'after', label: 'After', placeholder: 'What changed?' },
	],
};
const MULT: EemtsStoryArchetype = {
	key: 'spiritual_multiplication',
	title: 'Multiplication',
	isMultiplication: true,
	beats: [
		{ key: 'gen1', label: 'Gen 1', placeholder: 'g1' },
		{ key: 'gen2', label: 'Gen 2', placeholder: 'g2' },
	],
};

describe('workshop form rules (same as modals.js)', () => {
	it('opens blank on the given program and an editable nation, or on an existing row', () => {
		const blank = initialWorkshopValues(null, 2, 'Peru', PROGRAMS, ['Kenya', 'Uganda']);
		expect(blank).toMatchObject({ mode: 'add', programId: '2', nation: 'Kenya', churches: '1', participants: '0', language: 'English (US)', status: 'Scheduled' });
		const edit = initialWorkshopValues(ROW, 0, '', PROGRAMS, ['Kenya']);
		expect(edit).toMatchObject({ mode: 'edit', code: 'KEN-WS-007', programId: '2', status: 'Scheduled', language: 'Swahili', tbUsed: '5', abUsed: '0' });
		expect(initialWorkshopValues(null, 99, '', PROGRAMS, []).programId).toBe('1');
	});

	it('labels materials per program: Hope for Kids, two-book and single-book programs', () => {
		expect(materialLabels(HFK, LABELS)).toMatchObject({ participants: 'Teachers / Trainees Trained', primary: 'TBs Used (1x)', secondary: 'ABs Used (1x)', showSecondary: true, showAbImpl: true, showTraineePaid: false });
		expect(materialLabels(CLASSIC, LABELS)).toMatchObject({ participants: 'Adults Trained', primary: 'Leader Guide Given by National (1x)', secondary: 'Workbook Given by National (2x)', showAbImpl: false, showTraineePaid: true });
		expect(materialLabels(CLASSIC, LABELS).heading).toBe('EE Classic Materials Given vs. Trainee-Purchased Books');
		expect(materialLabels(SINGLE, LABELS).showSecondary).toBe(false);
	});

	it('validates required fields, dates, counts and the cancellation reason', () => {
		const blank = initialWorkshopValues(null, 1, 'Kenya', PROGRAMS, ['Kenya']);
		expect(Object.keys(validateWorkshop(blank)).sort()).toEqual(['endDate', 'host', 'location', 'startDate']);
		expect(validateWorkshop(valid())).toEqual({});
		expect(validateWorkshop(valid({ endDate: '2026-04-30' })).endDate).toBe('End date cannot be earlier than the start date.');
		expect(validateWorkshop(valid({ churches: '-1' })).churches).toBe('Enter 0 or more.');
		expect(validateWorkshop(valid({ status: 'Cancelled' })).cancelReason).toBe('Please provide a cancellation reason.');
		expect(validateWorkshop(valid({ status: 'Cancelled', cancelReason: 'Rain' }))).toEqual({});
	});

	it('refuses impossible years in record dates (6.11.1)', () => {
		const now = new Date(2026, 11, 15);
		expect(dateYearError('', now)).toBeUndefined();
		expect(dateYearError('2026-05-01', now)).toBeUndefined();
		expect(dateYearError('2028-12-31', now)).toBeUndefined();
		expect(dateYearError('2908-05-01', now)).toBe('Check the year: use a year from 1960 to 2028.');
		expect(dateYearError('1959-12-31', now)).toBe('Check the year: use a year from 1960 to 2028.');
		expect(dateYearError('05/01/2026', now)).toBe('Enter a valid date.');
		expect(validateWorkshop(valid({ startDate: '2908-05-01', endDate: '2908-05-03' })).startDate).toMatch(/^Check the year/);
	});

	it('asks to confirm high attendance and empty completed counts', () => {
		expect(saveConfirmations(valid())).toEqual([]);
		expect(saveConfirmations(valid({ participants: '151' })).map((c) => c.title)).toEqual(['Verify High Attendance']);
		expect(saveConfirmations(valid({ status: 'Completed', churches: '0' })).map((c) => c.title)).toEqual(['Verify Completed Counts']);
	});

	it('builds the POST /workshops body with numbers and trimmed text', () => {
		const body = workshopPayload(valid({ cancelReason: ' x ' }), []);
		expect(body).toMatchObject({ mode: 'add', programId: 1, nation: 'Kenya', zoneId: 0, host: 'Grace', churches: 1, participants: 20, reason: 'x', stories: [] });
	});
});

describe('inline story rules (same as modals.js)', () => {
	it('counts words and validates the story gate in order', () => {
		expect(countWords('  one two\nthree ')).toBe(3);
		expect(Object.keys(validateStory(emptyStory(), 'Completion')).sort()).toEqual(['caption', 'consent', 'photos']);
		const tooShort = { ...emptyStory(), caption: words(59), photos: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })], consent: 'yes' as const };
		expect(validateStory(tooShort, 'Completion').caption).toContain('60 words');
		const ready = { ...emptyStory(), caption: words(60), photos: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })], consent: 'context' as const };
		expect(validateStory(ready, 'Completion')).toEqual({ consentNotes: 'Please describe the permission context.' });
		expect(validateStory({ ...ready, consentNotes: 'no names' }, 'Completion')).toEqual({});
	});

	it('weaves beats into paragraphs', () => {
		expect(weaveBeats(ARCH, { before: ' Lost ', after: '' })).toBe('Lost');
		expect(weaveBeats(ARCH, { before: 'Lost', after: 'Found' })).toBe('Lost\n\nFound');
		expect(weaveBeats(ARCH, {})).toBe('');
	});

	it('compresses photos (first is the cover) and caps media at 40 MB', async () => {
		const compress = vi.fn(async (f: File) => ({ name: f.name, size: f.size }));
		const progress: string[] = [];
		const photos = [new File(['a'], 'a.jpg'), new File(['b'], 'b.jpg')];
		const out = await encodeStoryMedia({ ...emptyStory(), photos }, compress, (l) => progress.push(l));
		expect(out).toEqual({ files: [{ name: 'a.jpg', size: 1, is_cover: true }, { name: 'b.jpg', size: 1, is_cover: false }] });
		expect(progress).toEqual(['Compressing photo 1 of 2...', 'Compressing photo 2 of 2...', 'Saving Record...']);
		const big = new File(['v'], 'v.mp4');
		Object.defineProperty(big, 'size', { value: MAX_MEDIA_BYTES });
		expect(await encodeStoryMedia({ ...emptyStory(), photos, videos: [big] }, compress, () => {})).toEqual({ error: 'Total uploaded media exceeds the 40 MB limit.' });
		// Photos alone are capped too, after compression.
		const heavy = vi.fn(async (f: File) => ({ name: f.name, size: MAX_MEDIA_BYTES / 2 + 1 }));
		expect(await encodeStoryMedia({ ...emptyStory(), photos }, heavy, () => {})).toEqual({ error: 'Total uploaded media exceeds the 40 MB limit.' });
	});

	it('builds the story bundle, with the chain for multiplication stories', () => {
		const d = { ...emptyStory('spiritual_multiplication', 'pastor'), caption: ' text ', beats: { gen1: 'Ann', gen2: '' }, consent: 'yes' as const };
		const b = storyBundle(d, MULT, []);
		expect(b).toMatchObject({ story_number: 1, story_type: 'spiritual_multiplication', subject_role: 'pastor', caption: 'text', multiplication_depth: 1, consent_status: 'yes', safeguarding_confirmed: true, checklist: ['g1', 'g2'] });
		expect(b.structured_beats).toEqual({ gen1: 'Ann', gen2: '', chain: ['Ann', ''] });
		expect(storyBundle({ ...d, type: 'transformation' }, ARCH, []).multiplication_depth).toBe(0);
	});
});

describe('Workshop form (React, served through EEMTS_ReactForms)', () => {
	let legacy: ReturnType<typeof makeLegacy>;
	let ui: ReturnType<typeof makeUi>;
	let root: Root | null = null;
	const notifySaved = vi.fn(async () => {});
	const legacyOpen = vi.fn();

	function setup({ nations = ['Kenya', 'Uganda'], confirm = true }: { nations?: string[]; confirm?: boolean } = {}) {
		legacy = makeLegacy({ programs: PROGRAMS as Array<Record<string, unknown>>, context: { editableNations: nations } as never });
		ui = makeUi(confirm);
		ui.compressImageFile = vi.fn(async (f: File) => ({ name: f.name, size: f.size, data: 'b64' }));
		ui.getLanguageCatalog = () => ({ Core: ['English (US)', 'Swahili'] });
		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = ui;
		window.EEMTS_Modals = { notifySaved, openWorkshopModal: legacyOpen };
		window.EEMTS_Stories = {
			getArchetypes: () => [ARCH, MULT],
			findArchetype: (_t: string, k: string) => (k === MULT.key ? MULT : ARCH),
			getSubjectRoles: () => [{ key: 'pastor', label: 'Pastor' }],
			evaluateVitality: ({ caption }) => ({ hasHuman: caption.length > 0, hasArc: false, hasDetail: false, hasVoice: false }),
			startVoiceDictation: (target) => {
				target.value = `${target.value} spoken words`.trim();
			},
		};
		act(() => {
			root = mountForms();
		});
	}
	const open = async (row: Record<string, unknown> | null = null, prog = 1, nation = 'Kenya') => {
		let handled = false;
		await act(async () => {
			handled = window.EEMTS_ReactForms!.openWorkshop(row, prog, nation);
			await Promise.resolve();
		});
		return handled;
	};
	const dialog = () => screen.queryByRole('dialog');
	const field = (label: RegExp) => within(dialog()!).getByLabelText(label) as HTMLInputElement;
	const type = (label: RegExp, value: string) => fireEvent.change(field(label), { target: { value } });
	const fillRequired = () => {
		type(/Start Date/, '2026-05-01');
		type(/End Date/, '2026-05-02');
		type(/Host Church/, 'Grace Chapel');
		type(/Location \/ City/, 'Nairobi');
		type(/Trained \*/, '25');
	};
	const save = async () => {
		await act(async () => {
			fireEvent.click(within(dialog()!).getByRole('button', { name: /Save Workshop|Saving|Validating/ }));
		});
	};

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
		delete window.EEMTS_ReactForms;
	});

	it('registers with modals.js and opens an Add Workshop dialog', async () => {
		setup();
		expect(typeof window.EEMTS_ReactForms?.openWorkshop).toBe('function');
		expect(await open()).toBe(true);
		const d = await screen.findByRole('dialog');
		expect(within(d).getByRole('heading', { name: 'Add Workshop' })).toBeTruthy();
		expect(field(/Training Program/).value).toBe('1');
		expect(field(/Nation/).value).toBe('Kenya');
		expect(field(/Material Language/).value).toBe('English (US)');
	});

	it('tells read-only users and opens nothing', async () => {
		setup({ nations: [] });
		expect(await open()).toBe(true);
		expect(dialog()).toBeNull();
		expect(ui.toast).toHaveBeenCalledWith('Your role has read-only access for the selected jurisdiction.', 'warning');
	});

	it('shows field-level errors instead of saving an incomplete form', async () => {
		setup();
		await open();
		await screen.findByRole('dialog');
		await save();
		expect(legacy.bridge.apiFetch).not.toHaveBeenCalled();
		expect(within(dialog()!).getByRole('alert').textContent).toBe('Please fix the highlighted fields.');
		expect(field(/Host Church/).getAttribute('aria-invalid')).toBe('true');
		expect(dialog()!.textContent).toContain('Enter the host church or organization.');
		type(/Host Church/, 'Grace');
		expect(field(/Host Church/).getAttribute('aria-invalid')).toBe('false');
	});

	it('saves a scheduled workshop, closes, and runs the after-save step', async () => {
		setup();
		await open();
		await screen.findByRole('dialog');
		fillRequired();
		vi.mocked(legacy.bridge.apiFetch).mockResolvedValueOnce({ code: 'KEN-WS-100' });
		await save();
		expect(legacy.bridge.apiFetch).toHaveBeenCalledTimes(1);
		const [path, opts] = vi.mocked(legacy.bridge.apiFetch).mock.calls[0]!;
		expect(path).toBe('/workshops');
		expect(JSON.parse(String(opts?.body))).toMatchObject({ mode: 'add', programId: 1, nation: 'Kenya', host: 'Grace Chapel', participants: 25, status: 'Scheduled', stories: [] });
		await waitFor(() => expect(dialog()).toBeNull());
		expect(ui.toast).toHaveBeenCalledWith('Workshop saved successfully.', 'success');
		expect(notifySaved).toHaveBeenCalledWith({ type: 'workshop', status: 'Scheduled', code: 'KEN-WS-100', programId: 1 });
	});

	it('reports offline queueing', async () => {
		setup();
		await open();
		await screen.findByRole('dialog');
		fillRequired();
		vi.mocked(legacy.bridge.apiFetch).mockResolvedValueOnce({ queued: true });
		await save();
		expect(ui.toast).toHaveBeenCalledWith('Saved offline — queued for automatic sync when connection returns.', 'warning');
	});

	it('keeps the form open with the server message when the save fails', async () => {
		setup();
		await open();
		await screen.findByRole('dialog');
		fillRequired();
		vi.mocked(legacy.bridge.apiFetch).mockRejectedValueOnce(new Error('Duplicate workshop'));
		await save();
		expect(within(dialog()!).getByRole('alert').textContent).toBe('Duplicate workshop');
		expect(within(dialog()!).getByRole('button', { name: 'Save Workshop' })).toHaveProperty('disabled', false);
	});

	it('asks before saving high attendance and stops when declined', async () => {
		setup({ confirm: false });
		await open();
		await screen.findByRole('dialog');
		fillRequired();
		type(/Trained \*/, '200');
		await save();
		expect(ui.confirmDialog).toHaveBeenCalledWith('Verify High Attendance', 'You entered 200 trainees. Please confirm this figure is accurate.', 'Yes, Confirm', false);
		expect(legacy.bridge.apiFetch).not.toHaveBeenCalled();
	});

	it('puts Status first and says what the chosen status will ask for (6.11.1)', async () => {
		setup();
		await open();
		await screen.findByRole('dialog');
		const first = dialog()!.querySelector('select, input, textarea');
		expect(first).toBe(within(dialog()!).getByLabelText(/Workshop Status/));
		expect(first!.getAttribute('aria-describedby')).toBeTruthy();
		type(/Workshop Status/, 'Completed');
		expect(dialog()!.textContent).toContain('Completed asks for the books used and one story');
		type(/Workshop Status/, 'Cancelled');
		expect(dialog()!.textContent).toContain('Cancelled asks for a short reason.');
	});

	it('requires the cancellation reason only for cancelled workshops', async () => {
		setup();
		await open();
		await screen.findByRole('dialog');
		expect(within(dialog()!).queryByLabelText(/Cancellation Reason/)).toBeNull();
		type(/Workshop Status/, 'Cancelled');
		fillRequired();
		await save();
		expect(dialog()!.textContent).toContain('Please provide a cancellation reason.');
	});

	it('requires a story with a photo and consent before completion, then sends it compressed', async () => {
		setup();
		await open();
		await screen.findByRole('dialog');
		fillRequired();
		type(/Workshop Status/, 'Completed');
		expect(dialog()!.textContent).toContain('Leader Guide Given by National (1x)');
		expect(within(dialog()!).queryByLabelText(/AB Implementation/)).toBeNull();
		// 6.11.1: two steps, numbers and materials first, then the story; one save at the end.
		expect(within(dialog()!).queryByRole('button', { name: /Save Workshop/ })).toBeNull();
		expect(within(dialog()!).queryByLabelText(/Authentic Written Story/)).toBeNull();
		fireEvent.click(within(dialog()!).getByRole('button', { name: 'Next: Story' }));
		expect(within(dialog()!).getByText('Story').closest('li')!.getAttribute('aria-current')).toBe('step');
		await save();
		expect(legacy.bridge.apiFetch).not.toHaveBeenCalled();
		expect(dialog()!.textContent).toContain('Story required before Completion');
		expect(dialog()!.textContent).toContain('Photo required before Completion');

		type(/Authentic Written Story/, words(59));
		expect(dialog()!.textContent).toContain('59 / 60 words');
		fireEvent.change(field(/Step 2: Photos/), { target: { files: [new File(['p'], 'p.jpg', { type: 'image/jpeg' })] } });
		fireEvent.click(within(dialog()!).getByRole('radio', { name: /Yes/ }));
		await save();
		expect(legacy.bridge.apiFetch).not.toHaveBeenCalled();
		expect(dialog()!.textContent).toContain('at least 60 words');

		type(/Authentic Written Story/, words(61));
		expect(dialog()!.textContent).toContain('61 / 60 words');
		await save();
		expect(ui.compressImageFile).toHaveBeenCalledTimes(1);
		const body = JSON.parse(String(vi.mocked(legacy.bridge.apiFetch).mock.calls[0]![1]?.body));
		expect(body.status).toBe('Completed');
		expect(body.stories).toHaveLength(1);
		expect(body.stories[0]).toMatchObject({ story_type: 'transformation', subject_role: 'pastor', consent_status: 'yes', files: [{ name: 'p.jpg', is_cover: true, data: 'b64' }] });
		expect(ui.toast).toHaveBeenCalledWith('Workshop & story saved successfully!', 'success');
	});

	it('focusFirstInvalid() moves focus directly onto the radio input inside an invalid consent radiogroup (R1.1 / R2-2)', async () => {
		setup();
		await open();
		await screen.findByRole('dialog');
		fillRequired();
		type(/Workshop Status/, 'Completed');
		fireEvent.click(within(dialog()!).getByRole('button', { name: 'Next: Story' }));
		type(/Authentic Written Story/, words(61));
		fireEvent.change(field(/Step 2: Photos/), { target: { files: [new File(['p'], 'p.jpg', { type: 'image/jpeg' })] } });

		const radiogroup = within(dialog()!).getByRole('radiogroup');
		const scrollSpy = vi.fn();
		radiogroup.scrollIntoView = scrollSpy;

		await save();
		await waitFor(() => {
			expect(radiogroup.getAttribute('aria-invalid')).toBe('true');
			const firstRadio = within(radiogroup).getAllByRole('radio')[0] as HTMLInputElement;
			expect(document.activeElement).toBe(firstRadio);
			expect(document.activeElement?.tagName).toBe('INPUT');
			expect((document.activeElement as HTMLInputElement).type).toBe('radio');
		});
		expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
	});

	it('stays on the numbers step until the workshop fields are valid, and Back returns to them (6.11.1)', async () => {
		setup();
		await open();
		await screen.findByRole('dialog');
		type(/Workshop Status/, 'Completed');
		fireEvent.click(within(dialog()!).getByRole('button', { name: 'Next: Story' }));
		expect(dialog()!.textContent).toContain('Please fix the highlighted fields.');
		expect(within(dialog()!).queryByLabelText(/Authentic Written Story/)).toBeNull();
		fillRequired();
		fireEvent.click(within(dialog()!).getByRole('button', { name: 'Next: Story' }));
		expect(within(dialog()!).getByLabelText(/Authentic Written Story/)).toBeTruthy();
		fireEvent.click(within(dialog()!).getByRole('button', { name: 'Back' }));
		expect(field(/Host Church/).value).toBe('Grace Chapel');
	});

	it('weaves beats and takes dictation into the story', async () => {
		setup();
		await open();
		await screen.findByRole('dialog');
		fillRequired();
		type(/Workshop Status/, 'Completed');
		fireEvent.click(within(dialog()!).getByRole('button', { name: 'Next: Story' }));
		type(/^Before$/, 'Lost');
		type(/^After$/, 'Found');
		fireEvent.click(within(dialog()!).getByRole('button', { name: 'Weave into Story' }));
		expect(field(/Authentic Written Story/).value).toBe('Lost\n\nFound');
		fireEvent.click(within(dialog()!).getByRole('button', { name: 'Speak your story' }));
		expect(field(/Authentic Written Story/).value).toBe('Lost\n\nFound spoken words');
	});

	it('edits an existing Hope for Kids workshop and skips the story gate when a story exists', async () => {
		setup();
		await open({ ...ROW, status: 'Completed', storyCount: 2 }, 2, 'Kenya');
		await screen.findByRole('dialog');
		expect(within(dialog()!).getByRole('heading', { name: 'Edit Workshop — KEN-WS-007' })).toBeTruthy();
		expect(field(/Host Church/).value).toBe('Grace');
		expect(field(/TBs Used/).value).toBe('5');
		expect(within(dialog()!).getByLabelText(/AB Implementation/)).toBeTruthy();
		expect(dialog()!.textContent).toContain('Story already submitted (2 story/stories on file)');
		await save();
		const body = JSON.parse(String(vi.mocked(legacy.bridge.apiFetch).mock.calls[0]![1]?.body));
		expect(body).toMatchObject({ mode: 'edit', code: 'KEN-WS-007', programId: 2, stories: [] });
	});

	it('asks before discarding changes and stays open when declined', async () => {
		setup({ confirm: false });
		await open();
		await screen.findByRole('dialog');
		fireEvent.click(within(dialog()!).getByRole('button', { name: 'Cancel' }));
		expect(dialog()).toBeNull();
		await open();
		await screen.findByRole('dialog');
		type(/Host Church/, 'x');
		act(() => {
			fireEvent.click(within(dialog()!).getByRole('button', { name: 'Cancel' }));
		});
		expect(ui.confirmDialog).toHaveBeenCalledWith('Discard Unsaved Changes?', expect.any(String), 'Discard', true);
		expect(dialog()).not.toBeNull();
	});

	it('closes a crashed form, says so with a Reload action, and keeps the forms registered', async () => {
		setup();
		const state = legacy.bridge.getState();
		Object.defineProperty(state, 'programs', {
			get() {
				throw new Error('boom');
			},
		});
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		await open(ROW, 2, 'Kenya');
		await waitFor(() => expect(ui.toast).toHaveBeenCalledWith(expect.stringContaining('could not open'), 'danger', 9000, expect.objectContaining({ actionLabel: 'Reload' })));
		spy.mockRestore();
		expect(legacyOpen).not.toHaveBeenCalled();
		expect(document.querySelector('[role="dialog"]')).toBeNull();
		expect(typeof window.EEMTS_ReactForms?.openWorkshop).toBe('function');
	});
});
