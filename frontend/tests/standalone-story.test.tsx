import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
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
	it('allows saving sparse drafts while requiring >= 30 words and consent to publish', () => {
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
		expect(publishShortCheck.storyErrors.caption).toContain('30 words');
		expect(publishShortCheck.storyErrors.consent).toBeTruthy();

		const longText = Array.from({ length: 34 }, (_, i) => `word${i + 1}`).join(' ');
		const publishValid = validateStandaloneStory(meta, { ...titledDraft, caption: longText, consent: 'yes' }, 'published');
		expect(publishValid.metaErrors).toEqual({});
		expect(publishValid.storyErrors).toEqual({});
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
});
