import { act } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GovernanceHub, GovernanceScope, GovernanceStory } from '../src/governance';
import { StoriesScreen } from '../src/screens/StoriesScreen';
import {
	DEFAULT_FILTERS,
	activeFilterCount,
	consentBadge,
	excerpt,
	filterStories,
	fmtStoryDate,
	hasActiveFilters,
	mastheadLine,
	permissionLabel,
	pickCover,
	pickCovers,
	standfirst,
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

	it('6.11 magazine helpers: cover pick, standfirst, permission label, masthead and filter count', () => {
		// Photo/media-bearing stories are preferred; server pick wins when it has media.
		expect(pickCover(STORIES, { id: 2, photo: true })).toEqual({ story: STORIES[1], photo: true });
		// If the server pick lacks media, fall back to the highest-priority story with media.
		expect(pickCover(STORIES, { id: 3, photo: true })).toEqual({ story: STORIES[1], photo: true });
		// No (or a stale) server pick still prefers featured/recent photo-bearing stories.
		expect(pickCover(STORIES, { id: 99, photo: true })).toEqual({ story: STORIES[1], photo: true });
		expect(pickCover(STORIES, undefined)?.story.id).toBe(2);
		// When no story has media, fall back cleanly to editorial type (photo: false).
		const textOnly = [ST({ id: 3, createdAt: '2026-04-01' }), ST({ id: 4, createdAt: '2026-03-01' })];
		expect(pickCover(textOnly, undefined)).toEqual({ story: textOnly[0], photo: false });
		expect(pickCover([], undefined)).toBeNull();
		// One line under a title: the quote, else the excerpt, never both.
		expect(standfirst(STORIES[0]!)).toBe('“He changed my life”');
		expect(standfirst(STORIES[2]!)).toHaveLength(163);
		expect(standfirst(ST({ captionText: '' }))).toBe('');
		expect(permissionLabel(STORIES[0]!)).toBe('');
		expect(permissionLabel(STORIES[1]!)).toBe('Conditional');
		expect(permissionLabel(ST({ consentStatus: 'context' }))).toBe('Conditional');
		expect(permissionLabel(STORIES[2]!)).toBe('Internal only');
		expect(mastheadLine(STORIES, 3)).toBe('3 stories · latest Mar 4, 2026');
		expect(mastheadLine(STORIES, 1)).toBe('1 of 3 stories · latest Mar 4, 2026');
		expect(mastheadLine([ST({})], 1)).toBe('1 story');
		expect(activeFilterCount(DEFAULT_FILTERS)).toBe(0);
		expect(activeFilterCount(f({ nation: 'Kenya', media: 'photo', search: 'x', kind: 'featured' }))).toBe(2);
	});

	it('R5: pickCovers selects up to 2 eligible covers, excludes consentStatus=no when eligible stories exist, and falls back cleanly', () => {
		// Picks 2 distinct eligible covers from STORIES (skips id:3 because consentStatus === 'no').
		expect(pickCovers(STORIES, [{ id: 1, photo: true }, { id: 2, photo: true }]).map((c) => c.story.id)).toEqual([1, 2]);
		// Safeguarding: when only 1 eligible story exists alongside a consentStatus='no' story, return 1 cover (never promote 'no' to slot #2).
		const oneEligibleOnePrivate = [
			ST({ id: 1, coverUrl: '/m/1.jpg', consentStatus: 'yes' }),
			ST({ id: 3, coverUrl: '/m/3.jpg', consentStatus: 'no', isFeatured: true }),
		];
		expect(pickCovers(oneEligibleOnePrivate, [{ id: 1, photo: true }, { id: 3, photo: true }]).map((c) => c.story.id)).toEqual([1]);
		// Only falls back to 'no' when zero non-'no' stories exist in scope.
		const onlyPrivate = [ST({ id: 3, consentStatus: 'no' }), ST({ id: 4, consentStatus: 'no' })];
		expect(pickCovers(onlyPrivate).map((c) => c.story.id)).toEqual([3, 4]);
		// Empty list returns [].
		expect(pickCovers([])).toEqual([]);
	});
});


describe('StoriesScreen (6.11 magazine index)', () => {
	let hub: ReturnType<typeof makeGovernanceHub>;
	let legacy: ReturnType<typeof makeLegacy>;
	let ui: ReturnType<typeof makeUi>;

	const SCOPE = (over: Partial<GovernanceScope> = {}): GovernanceScope => ({ scopeType: 'region', scopeKey: 'East Africa', displayName: 'East Africa', canEdit: true, stories: STORIES, ...over });

	function mount(scope: GovernanceScope | null = SCOPE(), context: Record<string, unknown> | null = null) {
		hub = makeGovernanceHub(scope);
		legacy = makeLegacy({ context });
		ui = makeUi();
		window.EEMTS_GovernanceHub = hub as unknown as GovernanceHub;
		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = ui;
		return render(<StoriesScreen />);
	}
	const cards = () => screen.queryAllByRole('article');
	const titles = () => cards().map((c) => within(c).getByRole('heading').textContent);
	const openFilters = () => fireEvent.click(screen.getByRole('button', { name: /^Filters/ }));

	beforeEach(() => {
		__resetLegacyStoreForTests();
	});

	afterEach(() => {
		cleanup();
		__resetLegacyStoreForTests();
		delete window.EEMTS_GovernanceHub;
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		delete window.EEMTS_ReactOverlays;
		delete window.EEMTS_I18N;
	});

	it('shows a skeleton until the hub has a scope', () => {
		const { container } = mount(null);
		expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
		act(() => {
			hub.current = SCOPE();
			hub.emit();
		});
		expect(screen.getByRole('heading', { name: 'East Africa Stories' })).toBeTruthy();
		expect(screen.getByText('3 stories · latest Mar 4, 2026')).toBeTruthy();
		expect(cards()).toHaveLength(3);
	});

	it('leads with two cover stories side-by-side in .eemts-mag-covers.is-dual, then Featured, then the latest stories; each story once', () => {
		const extended = [
			...STORIES,
			ST({ id: 4, storyTitle: 'Schools reached', isFeatured: true, coverUrl: '/m/4.jpg', createdAt: '2026-01-15' }),
			ST({ id: 5, storyTitle: 'Youth mobilized', isFeatured: true, coverUrl: '/m/5.jpg', createdAt: '2026-01-10' }),
		];
		const { container } = mount(SCOPE({ stories: extended, storyCovers: [{ id: 1, photo: true }, { id: 2, photo: true }] }));
		const dualWrap = container.querySelector('.eemts-mag-covers.is-dual');
		expect(dualWrap).not.toBeNull();
		const covers = screen.getAllByRole('article', { name: 'Cover story' });
		expect(covers).toHaveLength(2);
		expect(within(covers[0]!).getByRole('heading').textContent).toBe('Revival in Nakuru');
		expect(within(covers[0]!).getByRole('img', { name: 'Revival in Nakuru' })).toBeTruthy();
		expect(within(covers[1]!).getByRole('heading').textContent).toBe('Children learn');
		expect(within(screen.getByRole('region', { name: 'Featured stories' })).getAllByRole('article').map((a) => within(a).getByRole('heading').textContent)).toEqual(['Schools reached', 'Youth mobilized']);
		expect(within(screen.getByRole('region', { name: 'Latest stories' })).getAllByRole('article').map((a) => within(a).getByRole('heading').textContent)).toEqual(['Pastors trained']);
		expect(titles()).toEqual(['Revival in Nakuru', 'Children learn', 'Schools reached', 'Youth mobilized', 'Pastors trained']);
	});

	it('falls back cleanly to 1 cover when only 1 story exists and never promotes consentStatus=no into cover #2', () => {
		// 1-story scope: 1 cover, no .is-dual class, no empty-state underneath.
		const { container } = mount(SCOPE({ stories: [STORIES[0]!], storyCovers: [{ id: 1, photo: true }] }));
		expect(container.querySelector('.eemts-mag-covers')).not.toBeNull();
		expect(container.querySelector('.eemts-mag-covers.is-dual')).toBeNull();
		expect(screen.getAllByRole('article', { name: 'Cover story' })).toHaveLength(1);
		expect(screen.queryByText(/No stories from/)).toBeNull();

		// 1 eligible + 1 consentStatus='no' story: only 1 cover rendered; 'no' stays in Latest grid with Internal only.
		cleanup();
		const oneEligiblePlusPrivate = [STORIES[0]!, STORIES[2]!];
		const res = mount(SCOPE({ stories: oneEligiblePlusPrivate, storyCovers: [{ id: 1, photo: true }] }));
		expect(res.container.querySelector('.eemts-mag-covers.is-dual')).toBeNull();
		const covers = screen.getAllByRole('article', { name: 'Cover story' });
		expect(covers).toHaveLength(1);
		expect(within(covers[0]!).getByRole('heading').textContent).toBe('Revival in Nakuru');
		const latest = within(screen.getByRole('region', { name: 'Latest stories' })).getAllByRole('article');
		expect(latest.map((a) => within(a).getByRole('heading').textContent)).toEqual(['Pastors trained']);
		expect(within(latest[0]!).getByText('Internal only')).toBeTruthy();
	});

	it('renders CoverStory media whenever coverUrl/media exists and falls back cleanly without orphaned quotes when no photo exists', () => {
		// Even when server hint says photo: false, coverUrl/media on the story renders <StoryMedia>.
		mount(SCOPE({ storyCover: { id: 1, photo: false } }));
		const cover = screen.getAllByRole('article', { name: 'Cover story' })[0]!;
		expect(within(cover).getByRole('img', { name: 'Revival in Nakuru' })).toBeTruthy();
		expect(within(cover).getByText('“He changed my life”')).toBeTruthy();

		// When no story in scope has media, CoverStory renders the clean editorial card without any orphaned “ glyph.
		cleanup();
		const textOnlyStories = [
			ST({ id: 10, storyTitle: 'Prayer Walk in Eldoret', directQuote: '', captionText: 'Forty leaders prayed across neighborhoods.' }),
		];
		mount(SCOPE({ stories: textOnlyStories, storyCover: { id: 10, photo: false } }));
		const editorialCover = screen.getByRole('article', { name: 'Cover story' });
		expect(editorialCover.classList.contains('is-editorial')).toBe(true);
		expect(within(editorialCover).queryByRole('img')).toBeNull();
		expect(editorialCover.querySelector('.eemts-mag-type-mark')).toBeNull();
		expect(editorialCover.textContent).not.toContain('“');
	});

	it('does not render a standalone + New Story button in the StoriesScreen header', () => {
		mount(SCOPE({ canEdit: true }), { canEnterRecords: true, isNationalComms: true, isAdmin: true });
		expect(screen.queryByRole('button', { name: /\+? ?New Story/i })).toBeNull();
		expect(screen.queryByRole('button', { name: /New Field Story/i })).toBeNull();
	});

	it('shows one standfirst per card (quote or excerpt), labels only unusual permissions, and keeps story text untranslated', () => {
		const extra = ST({ id: 4, storyTitle: 'Schools reached', isFeatured: true, coverUrl: '/m/4.jpg', createdAt: '2026-01-15' });
		mount(SCOPE({ stories: [...STORIES, extra], storyCovers: [{ id: 2, photo: false }, { id: 4, photo: true }] }));
		const nakuru = cards().find((c) => within(c).queryByText('Revival in Nakuru'))!;
		expect(nakuru.querySelectorAll('.eemts-mag-standfirst')).toHaveLength(1);
		expect(within(nakuru).getByText('“He changed my life”').getAttribute('translate')).toBe('no');
		expect(within(nakuru).getByRole('heading').getAttribute('translate')).toBe('no');
		expect(within(nakuru).queryByText('Consent granted')).toBeNull();
		const pastors = cards().find((c) => within(c).queryByText('Pastors trained'))!;
		expect(within(pastors).getByText('Internal only')).toBeTruthy();
		expect(screen.queryByText(/Glossary/)).toBeNull();
	});

	it('filters by kind, search and the Filters drawer; chips clear one filter, Reset clears all', () => {
		mount();
		fireEvent.click(screen.getByRole('button', { name: 'Featured' }));
		expect(titles()).toEqual(['Children learn']);
		expect(screen.queryByRole('article', { name: 'Cover story' })).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'Implementations' }));
		expect(screen.getByRole('button', { name: 'Implementations' }).getAttribute('aria-pressed')).toBe('true');
		fireEvent.click(screen.getByRole('button', { name: 'All' }));
		openFilters();
		fireEvent.change(screen.getByLabelText('Filter Stories by Nation'), { target: { value: 'Kenya' } });
		expect(screen.getByRole('heading', { name: 'Kenya Stories' })).toBeTruthy();
		expect(titles()).toEqual(['Revival in Nakuru', 'Pastors trained']);
		fireEvent.click(screen.getByRole('button', { name: 'Show 2 stories' }));
		expect(screen.getByRole('button', { name: 'Filters · 1' })).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Remove filter Kenya' }));
		expect(cards()).toHaveLength(3);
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
		openFilters();
		expect(screen.queryByLabelText('Filter Stories by Nation')).toBeNull();
		expect(cards()[0]!.querySelector('img.eemts-real-flag-xs')).toBeNull();
	});

	it('pages 24 stories at a time below the covers', () => {
		mount(SCOPE({ stories: Array.from({ length: 30 }, (_, i) => ST({ id: i + 1, storyTitle: `S${i + 1}` })) }));
		expect(cards()).toHaveLength(26);
		fireEvent.click(screen.getByRole('button', { name: 'Show More Stories (24 of 28)' }));
		expect(cards()).toHaveLength(30);
	});

	it('pins a featured story optimistically and records the server answer in the hub', async () => {
		mount();
		let resolve!: (v: unknown) => void;
		vi.mocked(legacy.bridge.apiFetch).mockImplementation(() => new Promise((r) => (resolve = r)));
		fireEvent.change(screen.getByLabelText('Search stories'), { target: { value: 'nakuru' } });
		const star = within(cards()[0]!).getByRole('button', { name: 'Pin as featured story' });
		fireEvent.click(star);
		expect(within(cards()[0]!).getByRole('button', { name: 'Unpin featured story' }).getAttribute('aria-pressed')).toBe('true');
		expect(legacy.bridge.apiFetch).toHaveBeenCalledWith('/governance/feature-story', { method: 'POST', body: JSON.stringify({ scopeType: 'region', scopeKey: 'East Africa', storyId: 1 }) });
		await act(async () => resolve({ featured: true }));
		expect(hub.setStoryFeatured).toHaveBeenCalledWith(1, true);
		expect(ui.toast).toHaveBeenCalledWith('Story pinned as Featured.', 'success');
		fireEvent.change(screen.getByLabelText('Search stories'), { target: { value: '' } });
		fireEvent.click(screen.getByRole('button', { name: 'Featured' }));
		expect(titles()).toEqual(['Revival in Nakuru', 'Children learn']);
	});

	it('rolls the star back when the server refuses', async () => {
		mount();
		vi.mocked(legacy.bridge.apiFetch).mockRejectedValue(new Error('Not allowed'));
		fireEvent.change(screen.getByLabelText('Search stories'), { target: { value: 'nakuru' } });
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

	it('opens a card in the story reader, or the record reader when the reader is not available', () => {
		mount();
		const openStoryReader = vi.fn(() => true);
		window.EEMTS_ReactOverlays = { openStoryReader } as unknown as NonNullable<typeof window.EEMTS_ReactOverlays>;
		fireEvent.click(screen.getByRole('button', { name: 'Children learn' }));
		expect(openStoryReader).toHaveBeenCalledWith({ type: 'implementation', code: 'UGA-IM-002', storyId: 2 });
		delete window.EEMTS_ReactOverlays;
		fireEvent.click(screen.getByRole('button', { name: 'Children learn' }));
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
		openFilters();
		fireEvent.change(screen.getByLabelText('Filter Stories by Nation'), { target: { value: 'Uganda' } });
		expect(cards()).toHaveLength(1);
		act(() => {
			hub.current = SCOPE({ scopeKey: 'West Africa', displayName: 'West Africa' });
			hub.emit();
		});
		expect((screen.getByLabelText('Filter Stories by Nation') as HTMLSelectElement).value).toBe('ALL');
		expect(cards()).toHaveLength(3);
	});

	it('S3: offers the Drive sync only to Global leaders and System Administrators', () => {
		mount(SCOPE(), { isAdmin: false, isGlobal: false });
		openFilters();
		expect(screen.queryByRole('button', { name: 'Sync Drive Stories' })).toBeNull();
	});

	it('syncs Drive stories in batches, then reloads the scope', async () => {
		mount(SCOPE(), { isAdmin: true });
		vi.mocked(legacy.bridge.apiFetch)
			.mockResolvedValueOnce({ checked: 5, importedMedia: 2, updatedTexts: 1, remaining: 3, totalPending: 8, nextOffset: 5 })
			.mockResolvedValueOnce({ checked: 3, importedMedia: 1, updatedTexts: 3, remaining: 0, totalPending: 8 });
		openFilters();
		fireEvent.click(screen.getByRole('button', { name: 'Sync Drive Stories' }));
		await waitFor(() => expect(hub.reload).toHaveBeenCalled());
		expect(vi.mocked(legacy.bridge.apiFetch).mock.calls.map((c) => c[1]?.body)).toEqual([JSON.stringify({ batchSize: 5, offset: 0 }), JSON.stringify({ batchSize: 5, offset: 5 })]);
		expect(ui.toast).toHaveBeenCalledWith('Synced 8 Drive folder(s): imported 4 story text(s) and 3 media file(s).', 'success');
		await waitFor(() => expect((screen.getByRole('button', { name: 'Sync Drive Stories' }) as HTMLButtonElement).disabled).toBe(false));
	});

	it('shows the friendly empty state, with a hint for editors', () => {
		mount(SCOPE({ stories: [] }));
		expect(screen.getByText(/Stories appear here when a workshop or class adds one/)).toBeTruthy();
		expect(screen.getByText(/Stories button in the Workshops or Implementations tab/)).toBeTruthy();
	});

	it('defers story media in Low-Data Mode until tapped', () => {
		mount(SCOPE({ storyCover: { id: 3, photo: false } }));
		window.EEMTS_UI = { ...ui, isLowDataMode: () => true };
		act(() => {
			hub.current = { ...hub.current! };
			hub.emit();
		});
		expect(screen.queryByRole('img', { name: 'Revival in Nakuru' })).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: /Select to load photo/ }));
		expect(screen.getByRole('img', { name: 'Revival in Nakuru' })).toBeTruthy();
		expect(screen.getByRole('button', { name: /Select to load video/ })).toBeTruthy();
	});

	it('R6: translates visible chrome via tr() on eemts:translations-updated while keeping story content untranslated', () => {
		const dict: Record<string, string> = {
			Filters: 'Filtres',
			Reset: 'Réinitialiser',
			Featured: 'En vedette',
			'Latest stories': 'Dernières histoires',
			By: 'Par',
		};
		window.EEMTS_I18N = {
			d: (s: unknown) => dict[String(s)] ?? String(s),
			getLocale: () => 'fr-FR',
		} as unknown as NonNullable<Window['EEMTS_I18N']>;

		const extended = [
			...STORIES,
			ST({ id: 4, storyTitle: 'Schools reached', isFeatured: true, coverUrl: '/m/4.jpg', createdAt: '2026-01-15' }),
		];
		mount(SCOPE({ stories: extended, storyCovers: [{ id: 1, photo: true }, { id: 2, photo: true }] }));

		expect(screen.getByRole('button', { name: 'Filtres' })).toBeTruthy();
		expect(screen.getByRole('heading', { name: 'En vedette' })).toBeTruthy();
		expect(screen.getByRole('heading', { name: 'Dernières histoires' })).toBeTruthy();
		expect(screen.getByText(/Par/)).toBeTruthy();
		// Story content stays untranslated
		expect(screen.getByRole('button', { name: 'Revival in Nakuru' }).closest('h3')?.getAttribute('translate')).toBe('no');

		// Dynamic update via eemts:translations-updated re-renders immediately
		dict.Filters = 'Filter-DE';
		act(() => {
			window.dispatchEvent(new CustomEvent('eemts:translations-updated'));
		});
		expect(screen.getByRole('button', { name: 'Filter-DE' })).toBeTruthy();
	});

	it('renders Load more in scaleMode even when all page-1 stories are promoted to the 2 cover slots', async () => {
		hub = makeGovernanceHub(null);
		legacy = makeLegacy({ scaleMode: true, hasLoadedData: true, context: { isAdmin: true }, activeNation: 'ALL_REGION', activeYear: 'ALL' });
		ui = makeUi();
		vi.mocked(legacy.bridge.apiFetch).mockImplementation(async (path: string) => {
			if (path.includes('cursor=c1')) {
				return {
					items: [ST({ id: 103, storyTitle: 'Page Two Story', createdAt: '2026-01-01' })],
					nextCursor: null,
					hasMore: false,
					limit: 24,
				};
			}
			return {
				items: [
					ST({ id: 101, storyTitle: 'Cover One', coverUrl: '/m/101.jpg', createdAt: '2026-03-01' }),
					ST({ id: 102, storyTitle: 'Cover Two', coverUrl: '/m/102.jpg', createdAt: '2026-02-01' }),
				],
				nextCursor: 'c1',
				hasMore: true,
				limit: 24,
			};
		});
		window.EEMTS_GovernanceHub = hub as unknown as GovernanceHub;
		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = ui;

		render(<StoriesScreen />);
		await waitFor(() => expect(screen.getByText('Cover One')).toBeTruthy());
		expect(screen.getByText('Cover Two')).toBeTruthy();
		expect(screen.getAllByRole('article', { name: 'Cover story' })).toHaveLength(2);

		const loadMoreBtn = screen.getByRole('button', { name: 'Load more' });
		expect(loadMoreBtn).toBeTruthy();
		fireEvent.click(loadMoreBtn);
		await waitFor(() => expect(screen.getByText('Page Two Story')).toBeTruthy());
		expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
	});
});
