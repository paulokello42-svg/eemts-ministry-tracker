import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { validateStandaloneStory, type StandaloneStoryMeta } from '../src/forms/story/standaloneModel';
import { emptyStory } from '../src/forms/story/model';
import { StandaloneStoryForm } from '../src/forms/StandaloneStoryForm';
import { filterStories, typeBadge, DEFAULT_FILTERS } from '../src/screens/stories/model';
import { StoriesScreen } from '../src/screens/StoriesScreen';
import type { GovernanceScope, GovernanceStory } from '../src/governance';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
	cleanup();
	__resetLegacyStoreForTests();
	delete window.EEMTS_GovernanceHub;
	delete window.EEMTS_Legacy;
	delete window.EEMTS_UI;
	delete window.EEMTS_ReactForms;
	delete window.EEMTS_Stories;
	window.localStorage?.clear();
	vi.restoreAllMocks();
});

const SAMPLE_STANDALONE: GovernanceStory = {
	id: 99,
	recordType: 'standalone',
	recordCode: 'ST-KEN-0001',
	storyTitle: 'Pastor John Reaches Market Square',
	storyCategory: 'gospel_encounter',
	storyStatus: 'published',
	programId: 0,
	programName: 'General Field Ministry',
	nationName: 'Kenya',
	directQuote: 'Twelve shopkeepers prayed to receive Christ this week.',
	captionText: 'A spontaneous testimony from Eldoret market outreach.',
	consentStatus: 'yes',
	createdAt: '2026-12-17 10:00:00',
};

describe('Standalone Field Stories (Item #3)', () => {
	it('allows saving sparse drafts while requiring >= 60 words, >= 1 photo, and consent to publish (video optional)', () => {
		const meta: StandaloneStoryMeta = {
			nation: 'Kenya',
			zoneId: '0',
			programId: '0',
			storyCategory: 'gospel_encounter',
			storyDate: '2026-12-17',
			location: 'Eldoret Market',
			status: 'draft',
		};

		const emptyDraft = emptyStory('changed_life', 'leader');
		const draftEmptyCheck = validateStandaloneStory(meta, emptyDraft, 'draft');
		expect(draftEmptyCheck.storyErrors.caption).toBeTruthy();

		const titledDraft = { ...emptyDraft, title: 'Outreach in Eldoret' };
		const draftOkCheck = validateStandaloneStory(meta, titledDraft, 'draft');
		expect(draftOkCheck.metaErrors).toEqual({});
		expect(draftOkCheck.storyErrors).toEqual({});

		const publishShortCheck = validateStandaloneStory(meta, titledDraft, 'published');
		expect(publishShortCheck.storyErrors.caption).toContain('60 words');
		expect(publishShortCheck.storyErrors.photos).toBe('Please upload at least one photo to publish this story.');
		expect(publishShortCheck.storyErrors.consent).toBeTruthy();

		const fiftyNineWords = Array.from({ length: 59 }, (_, i) => `word${i + 1}`).join(' ');
		expect(validateStandaloneStory(meta, { ...titledDraft, caption: fiftyNineWords, consent: 'yes', photos: [new File(['img'], 'a.jpg', { type: 'image/jpeg' })] }, 'published').storyErrors.caption).toContain('60 words');

		const longText = Array.from({ length: 62 }, (_, i) => `word${i + 1}`).join(' ');
		const fakePhoto = new File(['img'], 'outreach.jpg', { type: 'image/jpeg' });
		const fakeVideo = new File(['vid'], 'clip.mp4', { type: 'video/mp4' });

		// Video alone is optional and does NOT satisfy mandatory photo requirement.
		const videoOnlyCheck = validateStandaloneStory(meta, { ...titledDraft, caption: longText, consent: 'yes', videos: [fakeVideo] }, 'published');
		expect(videoOnlyCheck.storyErrors.photos).toBe('Please upload at least one photo to publish this story.');

		// Photo present with no video passes cleanly.
		const publishValid = validateStandaloneStory(meta, { ...titledDraft, caption: longText, consent: 'yes', photos: [fakePhoto] }, 'published');
		expect(publishValid.metaErrors).toEqual({});
		expect(publishValid.storyErrors).toEqual({});

		// Editing an already-illustrated story (existingImageCount >= 1) passes without re-uploading a photo.
		const editExistingPhotoValid = validateStandaloneStory(meta, { ...titledDraft, caption: longText, consent: 'yes' }, 'published', 1);
		expect(editExistingPhotoValid.metaErrors).toEqual({});
		expect(editExistingPhotoValid.storyErrors).toEqual({});
	});

	it('filters and badges standalone Field Stories alongside workshop and implementation stories', () => {
		const stories: GovernanceStory[] = [
			SAMPLE_STANDALONE,
			{ id: 10, recordType: 'workshop', recordCode: 'EE-KEN-1', programName: 'EE Adult', createdAt: '2026-12-10 09:00:00' },
		];
		expect(filterStories(stories, { ...DEFAULT_FILTERS, kind: 'standalone' })).toHaveLength(1);
		expect(typeBadge(SAMPLE_STANDALONE)).toEqual({ cls: 'eemts-badge-gold', label: 'Field Story' });
	});

	it('shows Field Stories tab on StoriesScreen without a redundant header + New Story button', () => {
		const scope: GovernanceScope = {
			scopeType: 'nation',
			scopeKey: 'Kenya',
			displayName: 'Kenya',
			canEdit: true,
			stories: [SAMPLE_STANDALONE],
		};

		window.EEMTS_GovernanceHub = {
			getCurrent: () => scope,
			getLoadState: () => ({ loading: false, error: null }),
			getStoryRequest: () => null,
			ensureLoaded: vi.fn(),
			reload: vi.fn(),
		} as unknown as NonNullable<Window['EEMTS_GovernanceHub']>;

		window.EEMTS_Legacy = makeLegacy({
			context: { email: 'nd@example.org', canEnterRecords: true, isNationalComms: true },
		}).bridge;

		render(<StoriesScreen />);

		expect(screen.getByRole('button', { name: 'Field Stories' })).toBeTruthy();
		expect(screen.queryByRole('button', { name: /\+? ?New Story/i })).toBeNull();
	});

	it('pre-fills Nation in StandaloneStoryForm (activeNation -> ctx.nation -> nations[0], guarding ALL_REGION/ALL)', () => {
		window.EEMTS_UI = makeUi();
		window.EEMTS_Stories = {
			getArchetypes: () => [{ key: 'changed_life', title: 'Changed Life', beats: [{ key: 'before', label: 'Before', placeholder: '...' }] }],
			findArchetype: () => ({ key: 'changed_life', title: 'Changed Life', beats: [{ key: 'before', label: 'Before', placeholder: '...' }] }),
			getSubjectRoles: () => [{ key: 'leader', label: 'Leader' }],
			evaluateVitality: () => ({ hasHuman: true, hasArc: true, hasDetail: true, hasVoice: true }),
			startVoiceDictation: vi.fn(),
		};

		// 1. activeNation === 'ALL_REGION' falls back to ctx.nation ('Uganda')
		window.EEMTS_Legacy = makeLegacy({
			activeNation: 'ALL_REGION',
			context: { email: 'comms@example.org', nation: 'Uganda', editableNations: ['Kenya', 'Uganda'], isNationalComms: true },
		}).bridge;
		render(<StandaloneStoryForm request={{}} onClose={vi.fn()} />);
		expect(screen.getByRole('button', { name: 'Nation' }).textContent).toContain('Uganda');
		cleanup();

		// 2. activeNation === 'ALL' and empty ctx.nation falls back to nations[0] ('Kenya')
		window.EEMTS_Legacy = makeLegacy({
			activeNation: 'ALL',
			context: { email: 'comms@example.org', nation: '', editableNations: ['Kenya', 'Uganda'], isNationalComms: true },
		}).bridge;
		render(<StandaloneStoryForm request={{}} onClose={vi.fn()} />);
		expect(screen.getByRole('button', { name: 'Nation' }).textContent).toContain('Kenya');
		cleanup();

		// 3. Explicit activeNation ('Tanzania') wins over ctx.nation ('Uganda')
		window.EEMTS_Legacy = makeLegacy({
			activeNation: 'Tanzania',
			context: { email: 'comms@example.org', nation: 'Uganda', editableNations: ['Kenya', 'Tanzania', 'Uganda'] },
		}).bridge;
		render(<StandaloneStoryForm request={{}} onClose={vi.fn()} />);
		expect(screen.getByRole('button', { name: 'Nation' }).textContent).toContain('Tanzania');
	});

	it('pre-fills Nation from real backend ctx.userNation when activeNation is ALL_REGION or ALL', () => {
		window.EEMTS_UI = makeUi();
		window.EEMTS_Stories = {
			getArchetypes: () => [{ key: 'changed_life', title: 'Changed Life', beats: [{ key: 'before', label: 'Before', placeholder: '...' }] }],
			findArchetype: () => ({ key: 'changed_life', title: 'Changed Life', beats: [{ key: 'before', label: 'Before', placeholder: '...' }] }),
			getSubjectRoles: () => [{ key: 'leader', label: 'Leader' }],
			evaluateVitality: () => ({ hasHuman: true, hasArc: true, hasDetail: true, hasVoice: true }),
			startVoiceDictation: vi.fn(),
		};

		window.EEMTS_Legacy = makeLegacy({
			activeNation: 'ALL_REGION',
			context: { email: 'comms@example.org', userNation: 'Uganda', editableNations: ['Kenya', 'Uganda'], isNationalComms: true },
		}).bridge;
		render(<StandaloneStoryForm request={{}} onClose={vi.fn()} />);
		expect(screen.getByRole('button', { name: 'Nation' }).textContent).toContain('Uganda');
	});

	it('enforces mandatory photo on publish in StandaloneStoryForm, keeps video optional, and preserves existingImageCount on edit', async () => {
		const longText = Array.from({ length: 62 }, (_, i) => `word${i + 1}`).join(' ');
		const ui = makeUi();
		ui.compressImageFile = vi.fn(async (f: File) => ({ name: f.name, mimeType: 'image/jpeg', base64: 'ZmFrZQ==', size: 4 }));
		window.EEMTS_UI = ui;
		window.EEMTS_Stories = {
			getArchetypes: () => [{ key: 'changed_life', title: 'Changed Life', beats: [{ key: 'before', label: 'Before', placeholder: '...' }] }],
			findArchetype: () => ({ key: 'changed_life', title: 'Changed Life', beats: [{ key: 'before', label: 'Before', placeholder: '...' }] }),
			getSubjectRoles: () => [{ key: 'leader', label: 'Leader' }],
			evaluateVitality: () => ({ hasHuman: true, hasArc: true, hasDetail: true, hasVoice: true }),
			startVoiceDictation: vi.fn(),
		};

		const legacy = makeLegacy({
			activeNation: 'Kenya',
			context: { email: 'comms@example.org', nation: 'Kenya', editableNations: ['Kenya'], isNationalComms: true },
		});
		const apiFetchSpy = vi.fn(async () => ({ success: true, code: 'ST-KEN-0002' }));
		legacy.bridge.apiFetch = apiFetchSpy as unknown as typeof legacy.bridge.apiFetch;
		window.EEMTS_Legacy = legacy.bridge;

		// 1. New story without photo blocks publish with inline error.
		render(<StandaloneStoryForm request={{}} onClose={vi.fn()} />);
		fireEvent.change(screen.getByLabelText(/Authentic Written Story/), { target: { value: longText } });
		fireEvent.click(screen.getByRole('radio', { name: /Yes — Permission granted/ }));
		fireEvent.click(screen.getByRole('button', { name: 'Publish Story' }));

		expect(screen.getByText('Please upload at least one photo to publish this story.')).toBeTruthy();
		expect(apiFetchSpy).not.toHaveBeenCalled();

		// 2. Attaching 1 photo (with optional video left empty) succeeds and submits.
		const photoInput = screen.getByLabelText(/Step 2: Photos \/ Pictures/) as HTMLInputElement;
		const photoFile = new File(['img'], 'test.jpg', { type: 'image/jpeg' });
		fireEvent.change(photoInput, { target: { files: [photoFile] } });
		fireEvent.click(screen.getByRole('button', { name: 'Publish Story' }));

		await waitFor(() => {
			expect(apiFetchSpy).toHaveBeenCalledWith('/stories/standalone', expect.objectContaining({ method: 'POST' }));
		});

		cleanup();
		apiFetchSpy.mockClear();

		// 3. Editing a draft that only has an existing video (no image) still requires a photo on publish.
		render(
			<StandaloneStoryForm
				request={{
					editCode: 'ST-KEN-0001',
					initial: {
						nation: 'Kenya',
						status: 'draft',
						caption: longText,
						consentStatus: 'yes',
						mediaFiles: [{ mediaKind: 'video', mime_type: 'video/mp4' }],
					},
				}}
				onClose={vi.fn()}
			/>,
		);
		fireEvent.click(screen.getByRole('button', { name: 'Publish Story' }));
		expect(screen.getByText('Please upload at least one photo to publish this story.')).toBeTruthy();
		expect(apiFetchSpy).not.toHaveBeenCalled();

		cleanup();
		apiFetchSpy.mockClear();

		// 4. Editing a story that already has an existing image in mediaFiles publishes cleanly without re-uploading.
		render(
			<StandaloneStoryForm
				request={{
					editCode: 'ST-KEN-0001',
					initial: {
						nation: 'Kenya',
						status: 'published',
						caption: longText,
						consentStatus: 'yes',
						mediaFiles: [{ mediaKind: 'image', mime_type: 'image/jpeg' }],
					},
				}}
				onClose={vi.fn()}
			/>,
		);
		expect(screen.getByText('1 saved')).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Publish Story' }));
		await waitFor(() => {
			expect(apiFetchSpy).toHaveBeenCalledWith('/stories/standalone/ST-KEN-0001', expect.objectContaining({ method: 'POST' }));
		});
	});
});
