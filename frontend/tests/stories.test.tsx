import { act } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GovernanceHub, GovernanceScope, GovernanceStory } from '../src/governance';
import { StoriesScreen } from '../src/screens/StoriesScreen';
import {
	DEFAULT_FILTERS,
	consentBadge,
	excerpt,
	filterStories,
	fmtStoryDate,
	hasActiveFilters,
	storyFacets,
	wallTitle,
	type StoryFilters,
} from '../src/screens/stories/model';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeGovernanceHub, makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ST = (over: Partial<GovernanceStory>): GovernanceStory => ({
	id: 1,
	recordType: 'workshop',
	recordCode: 'KEN-WS-001',
	storyTitle: 'Revival in Nakuru',
	nationName: 'Kenya',
	iso2: 'ke',
	programId: 1,
	programName: 'EE Classic',
	hostChurch: 'Grace Church',
	consentStatus: 'yes',
	isFeatured: false,
	createdAt: '2026-03-01',
	...over,
});

const STORIES: GovernanceStory[] = [
	ST({ id: 1, storyDate: '2026-03-04', coverUrl: '/m/1.jpg', coverMime: 'image/jpeg', directQuote: 'He changed my life', submittedBy: 'Mary' }),
	ST({ id: 2, recordType: 'implementation', recordCode: 'UGA-IM-002', storyTitle: 'Children learn', nationName: 'Uganda', iso2: 'ug', programId: 2, programName: 'Hope for Kids', consentStatus: 'conditional', isFeatured: true, createdAt: '2026-02-01', coverUrl: '/m/2.mp4' }),
	ST({ id: 3, recordCode: 'KEN-WS-003', storyTitle: 'Pastors trained', consentStatus: 'no', captionText: 'x'.repeat(220), createdAt: '2026-04-01' }),
];

const f = (over: Partial<StoryFilters>): StoryFilters => ({ ...DEFAULT_FILTERS, ...over });
const ids = (list: GovernanceStory[]) => list.map((s) => s.id);

describe('stories model (same rules as renderStoriesWall)', () => {
	it('filters by kind, nation, program, consent and media', () => {
		expect(ids(filterStories(STORIES, f({ kind: 'workshop' })))).toEqual([1, 3]);
		expect(ids(filterStories(STORIES, f({ kind: 'implementation' })))).toEqual([2]);
		expect(ids(filterStories(STORIES, f({ kind: 'featured' })))).toEqual([2]);
		expect(ids(filterStories(STORIES, f({ nation: 'Uganda' })))).toEqual([2]);
		expect(ids(filterStories(STORIES, f({ programId: 1 })))).toEqual([1, 3]);
		expect(ids(filterStories(STORIES, f({ consent: 'no' })))).toEqual([3]);
		expect(ids(filterStories(STORIES, f({ media: 'photo' })))).toEqual([1]);
		expect(ids(filterStories(STORIES, f({ media: 'video' })))).toEqual([2]);
		expect(ids(filterStories(STORIES, f({ media: 'quote' })))).toEqual([1]);
	});

	it('searches title, nation, program, church, code, quote and caption', () => {
		expect(ids(filterStories(STORIES, f({ search: '  CHANGED my ' })))).toEqual([1]);
		expect(ids(filterStories(STORIES, f({ search: 'uga-im' })))).toEqual([2]);
		expect(ids(filterStories(STORIES, f({ search: 'hope for' })))).toEqual([2]);
		expect(ids(filterStories(STORIES, f({ search: 'xxxx' })))).toEqual([3]);
	});

	it('sorts by nation, program, or featured then newest; newest keeps the server order', () => {
		expect(ids(filterStories(STORIES, f({ sort: 'newest' })))).toEqual([1, 2, 3]);
		expect(ids(filterStories(STORIES, f({ sort: 'nation' })))).toEqual([1, 3, 2]);
		expect(ids(filterStories(STORIES, f({ sort: 'program' })))).toEqual([1, 3, 2]);
		expect(ids(filterStories(STORIES, f({ sort: 'featured' })))).toEqual([2, 3, 1]);
	});

	it('lists facets and formats badges, dates and excerpts', () => {
		expect(storyFacets(STORIES)).toEqual({ nations: ['Kenya', 'Uganda'], programs: [{ id: 1, name: 'EE Classic' }, { id: 2, name: 'Hope for Kids' }] });
		expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false);
		expect(hasActiveFilters(f({ sort: 'nation' }))).toBe(false);
		expect(hasActiveFilters(f({ search: ' a ' }))).toBe(true);
		expect(consentBadge(STORIES[1]!)).toEqual({ cls: 'eemts-badge-gold', label: 'Conditional' });
		expect(consentBadge(STORIES[2]!).label).toBe('Internal Only');
		// Safeguarding: the forms and database store conditional consent as 'context'.
		expect(consentBadge(ST({ consentStatus: 'context' }))).toEqual({ cls: 'eemts-badge-gold', label: 'Conditional' });
		const stored = [ST({ id: 9, consentStatus: 'context' }), ST({ id: 10, consentStatus: 'yes' })];
		expect(ids(filterStories(stored, f({ consent: 'conditional' })))).toEqual([9]);
		expect(ids(filterStories(stored, f({ consent: 'yes' })))).toEqual([10]);
		expect(fmtStoryDate('2026-03-04')).toBe('Mar 4, 2026');
		expect(fmtStoryDate('soon')).toBe('soon');
		expect(excerpt('x'.repeat(220))).toHaveLength(213);
		expect(wallTitle({ displayName: ' Kenya ' }, 'ALL')).toBe('Kenya');
		expect(wallTitle({ displayName: '' }, 'ALL')).toBe('Global');
		expect(wallTitle({ displayName: 'East Africa' }, 'Uganda')).toBe('Uganda');
	});
});

describe('StoriesScreen', () => {
	let hub: ReturnType<typeof makeGovernanceHub>;
	let legacy: ReturnType<typeof makeLegacy>;
	let ui: ReturnType<typeof makeUi>;

	const SCOPE = (over: Partial<GovernanceScope> = {}): GovernanceScope => ({ scopeType: 'region', scopeKey: 'East Africa', displayName: 'East Africa', canEdit: true, stories: STORIES, ...over });

	function mount(scope: GovernanceScope | null = SCOPE()) {
		hub = makeGovernanceHub(scope);
		legacy = makeLegacy();
		ui = makeUi();
		window.EEMTS_GovernanceHub = hub as unknown as GovernanceHub;
		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = ui;
		return render(<StoriesScreen />);
	}
	const cards = () => screen.queryAllByRole('article');
	const titles = () => cards().map((c) => within(c).getByRole('heading').textContent);

	beforeEach(() => {
		__resetLegacyStoreForTests();
	});

	afterEach(() => {
		cleanup();
		__resetLegacyStoreForTests();
		delete window.EEMTS_GovernanceHub;
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
	});

	it('shows a skeleton until the hub has a scope', () => {
		const { container } = mount(null);
		expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
		act(() => {
			hub.current = SCOPE();
			hub.emit();
		});
		expect(screen.getByRole('heading', { name: 'East Africa Stories' })).toBeTruthy();
		expect(cards()).toHaveLength(3);
	});

	it('filters by kind pills, type badges, selects and search (the legacy search box did nothing)', () => {
		mount();
		fireEvent.click(screen.getByRole('button', { name: 'Featured' }));
		expect(titles()).toEqual(['Children learn']);
		fireEvent.click(screen.getByRole('button', { name: 'Implementation Story' }));
		expect(screen.getByRole('button', { name: 'Implementation Stories' }).getAttribute('aria-pressed')).toBe('true');
		fireEvent.click(screen.getByRole('button', { name: 'All Stories' }));
		fireEvent.change(screen.getByLabelText('Filter Stories by Nation'), { target: { value: 'Kenya' } });
		expect(screen.getByRole('heading', { name: 'Kenya Stories' })).toBeTruthy();
		expect(titles()).toEqual(['Revival in Nakuru', 'Pastors trained']);
		fireEvent.change(screen.getByLabelText('Search stories'), { target: { value: 'pastors' } });
		expect(titles()).toEqual(['Pastors trained']);
		fireEvent.change(screen.getByLabelText('Search stories'), { target: { value: 'nothing here' } });
		expect(screen.getByText('No stories match the selected search or filters.')).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
		expect(cards()).toHaveLength(3);
		expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
	});

	it('hides the nation filter inside a single nation and shows flags only outside nation scope', () => {
		mount(SCOPE({ scopeType: 'nation', scopeKey: 'Kenya', displayName: 'Kenya', iso2: 'ke', stories: [STORIES[0]!, STORIES[2]!] }));
		expect(screen.queryByLabelText('Filter Stories by Nation')).toBeNull();
		expect(cards()[0]!.querySelector('img.eemts-real-flag-xs')).toBeNull();
	});

	it('pages 24 stories at a time', () => {
		mount(SCOPE({ stories: Array.from({ length: 30 }, (_, i) => ST({ id: i + 1, storyTitle: `S${i + 1}` })) }));
		expect(cards()).toHaveLength(24);
		fireEvent.click(screen.getByRole('button', { name: 'Show More Stories (24 of 30)' }));
		expect(cards()).toHaveLength(30);
	});

	it('pins a featured story optimistically and records the server answer in the hub', async () => {
		mount();
		let resolve!: (v: unknown) => void;
		vi.mocked(legacy.bridge.apiFetch).mockImplementation(() => new Promise((r) => (resolve = r)));
		fireEvent.click(screen.getByRole('button', { name: 'Featured' }));
		fireEvent.click(screen.getByRole('button', { name: 'All Stories' }));
		const star = within(cards()[0]!).getByRole('button', { name: 'Pin as featured story' });
		fireEvent.click(star);
		expect(within(cards()[0]!).getByRole('button', { name: 'Unpin featured story' }).getAttribute('aria-pressed')).toBe('true');
		expect(legacy.bridge.apiFetch).toHaveBeenCalledWith('/governance/feature-story', { method: 'POST', body: JSON.stringify({ scopeType: 'region', scopeKey: 'East Africa', storyId: 1 }) });
		await act(async () => resolve({ featured: true }));
		expect(hub.setStoryFeatured).toHaveBeenCalledWith(1, true);
		expect(ui.toast).toHaveBeenCalledWith('Story pinned as Featured.', 'success');
		fireEvent.click(screen.getByRole('button', { name: 'Featured' }));
		expect(titles()).toEqual(['Revival in Nakuru', 'Children learn']);
	});

	it('rolls the star back when the server refuses', async () => {
		mount();
		vi.mocked(legacy.bridge.apiFetch).mockRejectedValue(new Error('Not allowed'));
		fireEvent.click(within(cards()[0]!).getByRole('button', { name: 'Pin as featured story' }));
		await waitFor(() => expect(ui.toast).toHaveBeenCalledWith('Not allowed', 'danger'));
		expect(within(cards()[0]!).getByRole('button', { name: 'Pin as featured story' }).getAttribute('aria-pressed')).toBe('false');
		expect(hub.setStoryFeatured).not.toHaveBeenCalled();
	});

	it('6.9.6: people who do not manage the scope see featured marks but no star buttons', () => {
		mount(SCOPE({ canEdit: false }));
		expect(screen.queryByRole('button', { name: /featured story/ })).toBeNull();
		expect(screen.getAllByRole('img', { name: 'Featured story' }).length).toBeGreaterThan(0);
	});

	it('opens the Story Studio manager for a card', () => {
		mount();
		fireEvent.click(within(cards()[1]!).getByRole('button', { name: 'Read Story' }));
		expect(hub.openStoryManager).toHaveBeenCalledWith('implementation', 'UGA-IM-002');
	});

	it('applies a jump from another tab, and shows all stories again for a new scope', async () => {
		mount();
		await act(async () => hub.openStoriesView('implementation'));
		expect(titles()).toEqual(['Children learn']);
		act(() => {
			hub.current = SCOPE({ scopeKey: 'West Africa', displayName: 'West Africa' });
			hub.emit();
		});
		expect(cards()).toHaveLength(3);
		await act(async () => hub.openStoriesView('workshop', 'nation', 'Kenya'));
		expect(screen.getByRole('heading', { name: 'Kenya Stories' })).toBeTruthy();
		expect(titles()).toEqual(['Revival in Nakuru', 'Pastors trained']);
	});

	it('clears a nation filter picked in the previous scope', () => {
		mount();
		fireEvent.change(screen.getByLabelText('Filter Stories by Nation'), { target: { value: 'Uganda' } });
		expect(cards()).toHaveLength(1);
		act(() => {
			hub.current = SCOPE({ scopeKey: 'West Africa', displayName: 'West Africa' });
			hub.emit();
		});
		expect((screen.getByLabelText('Filter Stories by Nation') as HTMLSelectElement).value).toBe('ALL');
		expect(cards()).toHaveLength(3);
	});

	it('syncs Drive stories in batches, then reloads the scope', async () => {
		mount();
		vi.mocked(legacy.bridge.apiFetch)
			.mockResolvedValueOnce({ checked: 5, importedMedia: 2, updatedTexts: 1, remaining: 3, totalPending: 8, nextOffset: 5 })
			.mockResolvedValueOnce({ checked: 3, importedMedia: 1, updatedTexts: 3, remaining: 0, totalPending: 8 });
		fireEvent.click(screen.getByRole('button', { name: 'Sync Drive Stories' }));
		await waitFor(() => expect(hub.reload).toHaveBeenCalled());
		expect(vi.mocked(legacy.bridge.apiFetch).mock.calls.map((c) => c[1]?.body)).toEqual([JSON.stringify({ batchSize: 5, offset: 0 }), JSON.stringify({ batchSize: 5, offset: 5 })]);
		expect(ui.toast).toHaveBeenCalledWith('Synced 8 Drive folder(s): imported 4 story text(s) and 3 media file(s).', 'success');
		await waitFor(() => expect((screen.getByRole('button', { name: 'Sync Drive Stories' }) as HTMLButtonElement).disabled).toBe(false));
	});

	it('defers story media in Low-Data Mode until tapped', () => {
		mount();
		window.EEMTS_UI = { ...ui, isLowDataMode: () => true };
		act(() => hub.emit());
		expect(screen.queryByRole('img', { name: 'Revival in Nakuru' })).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: /Tap to load photo/ }));
		expect(screen.getByRole('img', { name: 'Revival in Nakuru' })).toBeTruthy();
		expect(screen.getByRole('button', { name: /Tap to load video/ })).toBeTruthy();
	});
});
