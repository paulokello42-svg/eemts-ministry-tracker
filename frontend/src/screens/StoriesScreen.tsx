/**
 * Stories tab (#pane-stories) as a magazine index (6.11, STORIES_MAGAZINE_SPEC §3).
 *
 * Reads the governance hub's current scope (its `stories` and the server-picked `storyCovers` / `storyCover`), filters
 * and pages them locally, and asks the hub for everything that changes data: featured flags (after
 * POST /governance/feature-story) and reloads after a Drive sync. A card opens that one story in the
 * reader (#story/...). Jumps from other tabs (EEMTS_GovernanceHub.openStoriesView) arrive as a
 * stories-view request with a filter.
 *
 * Story content (titles, quotes, names, places) carries translate="no": stories are never machine-translated.
 */
import { memo, useDeferredValue, useEffect, useRef, useState, type CSSProperties } from 'react';
import { FlagImg } from '../components/FlagImg';
import { Icon } from '../components/Icon';
import { LoadErrorAlert } from '../components/LoadErrorAlert';
import { getGovernanceHub, type GovernanceScope, type GovernanceStory, type StoryKind } from '../governance';
import { tr, useLocaleVersion } from '../i18n';
import { Drawer, SearchField, Segmented } from '../ui';
import { apiPost, LEGACY_EVENTS } from '../legacy';
import { fetchPagedStories } from '../runtime/scaleClient';
import { toastError } from '../records/RecordTable';
import { useLegacyState } from '../useLegacyState';
import { usePaneOpened } from '../usePaneOpened';
import {
	DEFAULT_FILTERS,
	PAGE_SIZE,
	activeFilterCount,
	filterStories,
	fmtStoryDate,
	hasActiveFilters,
	hasStoryMedia,
	isVideoCover,
	mastheadLine,
	permissionLabel,
	pickCovers,
	standfirst,
	storyFacets,
	wallTitle,
	type ConsentFilter,
	type MediaFilter,
	type StoryFilters,
	type StorySort,
} from './stories/model';

const KIND_TABS: Array<{ id: StoryKind; label: string }> = [
	{ id: 'all', label: 'All' },
	{ id: 'workshop', label: 'Workshops' },
	{ id: 'implementation', label: 'Implementations' },
	{ id: 'standalone', label: 'Field Stories' },
	{ id: 'featured', label: 'Featured' },
];

const MEDIA_LABEL: Record<MediaFilter, string> = { all: 'All media', photo: 'With photo', video: 'With video', quote: 'With quote' };
const CONSENT_LABEL: Record<ConsentFilter, string> = { all: 'All permissions', yes: 'Consent granted', conditional: 'Conditional', no: 'Internal only' };

interface SyncResult {
	checked?: number;
	importedMedia?: number;
	updatedTexts?: number;
	remaining?: number;
	totalPending?: number;
	nextOffset?: number;
}

const toast = (msg: string, tone: 'success' | 'danger' = 'success'): void => window.EEMTS_UI?.toast(msg, tone);
const isLowData = (): boolean => Boolean(window.EEMTS_UI?.isLowDataMode?.());

/** Opens one story in the reader (falls back to the hub's record reader). */
function openStory(story: GovernanceStory): void {
	const type = story.recordType === 'implementation' ? 'implementation' : story.recordType === 'standalone' ? 'standalone' : 'workshop';
	const overlays = window.EEMTS_ReactOverlays;
	if (overlays?.openStoryReader) {
		overlays.openStoryReader({ type, code: String(story.recordCode), storyId: Number(story.id) });
		return;
	}
	if (type !== 'standalone') {
		getGovernanceHub()?.openStoryManager(type, String(story.recordCode));
	}
}

function firstStoryMedia(story: GovernanceStory): { url: string; isVideo: boolean } {
	const direct = String(story.coverUrl || '');
	if (direct) return { url: direct, isVideo: isVideoCover(story) };
	const media = (story as { media?: unknown }).media;
	if (Array.isArray(media) && media.length > 0) {
		const first = media[0] as Record<string, unknown> | string | undefined;
		if (typeof first === 'string' && first) {
			return { url: first, isVideo: /\.(mp4|mov|webm)(\?|$)/i.test(first) };
		}
		if (first && typeof first === 'object') {
			const u = String(first.url || first.local_url || first.src || '');
			const mime = String(first.mime_type || first.mimeType || '');
			return { url: u, isVideo: mime.startsWith('video/') || /\.(mp4|mov|webm)(\?|$)/i.test(u) };
		}
	}
	return { url: '', isVideo: false };
}

function StoryMedia({ story, eager, ratio, allowPhoto = true }: { story: GovernanceStory; eager: boolean; ratio: 'wide' | 'tile'; allowPhoto?: boolean }) {
	const [loaded, setLoaded] = useState(false);
	const resolved = firstStoryMedia(story);
	const url = resolved.url;
	const video = resolved.isVideo;
	const poster = String(story.posterUrl || '');
	const cls = `eemts-mag-media is-${ratio}`;
	if (!url || !allowPhoto) {
		return (
			<div className={`${cls} is-type`} aria-hidden="true">
				<span className="eemts-mag-type-mark">“</span>
			</div>
		);
	}
	if (isLowData() && !loaded) {
		return (
			<button type="button" className={`${cls} eemts-mag-deferred eemts-deferred-media-box`} onClick={() => setLoaded(true)}>
				<Icon name={video ? 'play' : 'image'} className="eemts-icon-md eemts-text-blue tw-mb-1" />
				<span className="eemts-ui-small tw-font-semibold tw-text-eemts-text">{video ? tr('Select to load video') : tr('Select to load photo')}</span>
				<span className="tw-text-eemts-muted-text tw-text-fs-xs">{tr('Low-Data Mode active')}</span>
			</button>
		);
	}
	const alt = String(story.storyTitle || story.recordCode);
	return (
		<div className={cls}>
			{video && !poster ? (
				<video src={url} preload="metadata" muted playsInline aria-label={alt} />
			) : (
				<img src={video ? poster : url} alt={alt} decoding="async" {...(eager ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })} />
			)}
			{video && (
				<span className="eemts-mag-play" aria-hidden="true">
					<Icon name="play" className="eemts-icon-sm" />
				</span>
			)}
		</div>
	);
}

function Star({ story, scope, onStar, busy }: { story: GovernanceStory; scope: GovernanceScope; onStar: () => void; busy: boolean }) {
	const featured = Boolean(story.isFeatured);
	if (scope.canEdit) {
		return (
			<button
				type="button"
				className={`eemts-gov-star-btn eemts-mag-star${featured ? ' is-featured' : ''}`}
				title={featured ? tr('Featured Story (Select to unpin)') : tr('Pin as Featured Story')}
				aria-label={featured ? tr('Unpin featured story') : tr('Pin as featured story')}
				aria-pressed={featured}
				disabled={busy}
				onClick={onStar}
			>
				<Icon name="star" className="eemts-icon-xs" />
			</button>
		);
	}
	// 6.9.6: only the scope's managers can feature stories; others just see the mark.
	return featured ? (
		<span className="eemts-gov-star-btn eemts-mag-star is-featured" role="img" aria-label={tr('Featured story')} title={tr('Featured Story')}>
			<Icon name="star" className="eemts-icon-xs" />
		</span>
	) : null;
}

function Kicker({ story, showNation }: { story: GovernanceStory; showNation: boolean }) {
	return (
		<p className="eemts-mag-kicker">
			{story.storyStatus === 'draft' && <span className="eemts-badge-gold tw-me-1">{tr('Draft')}</span>}
			{Boolean(story.isFeatured) && <span className="eemts-mag-featured">{tr('Featured')}</span>}
			<span translate="no">{story.programName}</span>
			{showNation && story.nationName && (
				<>
					<span aria-hidden="true"> · </span>
					<span translate="no">{story.nationName}</span>
				</>
			)}
		</p>
	);
}

function Byline({ story, flag }: { story: GovernanceStory; flag: boolean }) {
	const date = fmtStoryDate(story.storyDate);
	return (
		<p className="eemts-mag-byline">
			{flag && story.nationName && <FlagImg nation={String(story.nationName)} iso2={story.iso2} className="eemts-real-flag-xs" decorative />}
			{story.submittedBy && (
				<span>
					{tr('By')} <span translate="no">{story.submittedBy}</span>
				</span>
			)}
			{story.submittedBy && date && <span aria-hidden="true"> · </span>}
			{date && story.storyDate && <time dateTime={String(story.storyDate).slice(0, 10)}>{date}</time>}
		</p>
	);
}

const StoryCard = memo(function StoryCard({
	story,
	index,
	scope,
	onStar,
	starBusy,
}: {
	story: GovernanceStory;
	index: number;
	scope: GovernanceScope;
	onStar: () => void;
	starBusy: boolean;
}) {
	const showNation = scope.scopeType !== 'nation';
	const label = permissionLabel(story);
	const open = Number(story.openComments || 0);
	const title = String(story.storyTitle || story.hostChurch || story.recordCode);
	const line = standfirst(story);
	return (
		<article className="eemts-mag-card eemts-stagger-card" style={{ '--stagger-idx': Math.min(index, 8) } as CSSProperties}>
			<div className="eemts-mag-card-top">
				<StoryMedia story={story} eager={index < 3} ratio="tile" />
				<Star story={story} scope={scope} onStar={onStar} busy={starBusy} />
			</div>
			<div className="eemts-mag-card-body">
				<Kicker story={story} showNation={showNation} />
				<h3 className="eemts-mag-card-title" translate="no">
					<button type="button" className="eemts-mag-card-link" onClick={() => openStory(story)}>
						{title}
					</button>
				</h3>
				{line && (
					<p className="eemts-mag-standfirst" translate="no">
						{line}
					</p>
				)}
				<Byline story={story} flag={showNation} />
				{(label || open > 0) && (
					<p className="eemts-mag-meta">
						{label && <span className="eemts-article-label">{tr(label)}</span>}
						{open > 0 && <span>{`${open} ${tr(open === 1 ? 'open comment' : 'open comments')}`}</span>}
					</p>
				)}
			</div>
		</article>
	);
});

function CoverStory({ story, scope, onStar, starBusy }: { story: GovernanceStory; photo?: boolean; scope: GovernanceScope; onStar: () => void; starBusy: boolean }) {
	const showNation = scope.scopeType !== 'nation';
	const title = String(story.storyTitle || story.hostChurch || story.recordCode);
	const quote = String(story.directQuote || '').trim();
	const hasMedia = hasStoryMedia(story);
	const lead = quote ? `“${quote}”` : standfirst(story, hasMedia ? 160 : 220);
	if (!hasMedia) {
		return (
			<article className="eemts-mag-cover is-editorial" aria-label={tr('Cover story')}>
				<Star story={story} scope={scope} onStar={onStar} busy={starBusy} />
				<div className="eemts-mag-cover-text">
					<Kicker story={story} showNation={showNation} />
					<h3 className="eemts-mag-cover-title" translate="no">
						<button type="button" className="eemts-mag-card-link" onClick={() => openStory(story)}>
							{title}
						</button>
					</h3>
					{lead && (
						<p className="eemts-mag-cover-lead" translate="no">
							{lead}
						</p>
					)}
					<Byline story={story} flag={showNation} />
				</div>
			</article>
		);
	}
	return (
		<article className="eemts-mag-cover" aria-label={tr('Cover story')}>
			<div className="eemts-mag-cover-media">
				<StoryMedia story={story} eager ratio="wide" />
				<Star story={story} scope={scope} onStar={onStar} busy={starBusy} />
			</div>
			<div className="eemts-mag-cover-text">
				<Kicker story={story} showNation={showNation} />
				<h3 className="eemts-mag-cover-title" translate="no">
					<button type="button" className="eemts-mag-card-link" onClick={() => openStory(story)}>
						{title}
					</button>
				</h3>
				{lead && (
					<p className="eemts-mag-cover-lead" translate="no">
						{lead}
					</p>
				)}
				<Byline story={story} flag={showNation} />
			</div>
		</article>
	);
}

function useIsPhone(): boolean {
	const query = '(max-width: 639px)';
	const [phone, setPhone] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia(query).matches);
	useEffect(() => {
		if (typeof window.matchMedia !== 'function') return;
		const mq = window.matchMedia(query);
		const on = () => setPhone(mq.matches);
		mq.addEventListener?.('change', on);
		return () => mq.removeEventListener?.('change', on);
	}, []);
	return phone;
}

export function StoriesScreen() {
	useLocaleVersion();
	const hub = getGovernanceHub();
	const scope = useLegacyState(() => getGovernanceHub()?.getCurrent() ?? null);
	const load = useLegacyState(() => getGovernanceHub()?.getLoadState?.() ?? { loading: false, error: null });
	const request = useLegacyState(() => getGovernanceHub()?.getStoryRequest() ?? null);
	// S3: the full Drive sync is for Global leaders and System Administrators only (the server agrees).
	const canSyncAll = useLegacyState((s) => Boolean(s.context?.isAdmin || s.context?.isGlobal));
	const isPhone = useIsPhone();

	const [filters, setFilters] = useState<StoryFilters>(() => (request && request.seq > 0 ? { ...DEFAULT_FILTERS, kind: request.filter } : DEFAULT_FILTERS));
	const deferredSearch = useDeferredValue(filters.search);
	const [limit, setLimit] = useState(PAGE_SIZE);
	const [filtersOpen, setFiltersOpen] = useState(false);
	/** Optimistic featured flags while POST /governance/feature-story is in flight. */
	const [pendingStars, setPendingStars] = useState<Record<string, boolean>>({});
	const [syncLabel, setSyncLabel] = useState<string | null>(null);
	const mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	// Ensure the governance scope loads when a signed-in user first opens Stories.
	const signedIn = useLegacyState((s) => Boolean(s.context));
	const ctx = useLegacyState((s) => s.context);
	const scaleMode = useLegacyState((s) => Boolean(s.scaleMode));
	const activeNation = useLegacyState((s) => s.activeNation);
	const activeYear = useLegacyState((s) => s.activeYear);
	const activeProgramId = useLegacyState((s) => s.activeProgramId);
	const opened = usePaneOpened('stories');
	useEffect(() => {
		if (!scaleMode && signedIn && opened && !scope && !load.loading && !load.error) {
			void getGovernanceHub()?.ensureLoaded?.();
		}
	}, [scaleMode, signedIn, opened, scope, load.loading, load.error]);

	const [debouncedQ, setDebouncedQ] = useState(filters.search);
	useEffect(() => {
		if (!scaleMode) return undefined;
		if (!filters.search.trim()) {
			setDebouncedQ('');
			return undefined;
		}
		const t = window.setTimeout(() => setDebouncedQ(filters.search), 250);
		return () => window.clearTimeout(t);
	}, [scaleMode, filters.search]);

	const [pagedStories, setPagedStories] = useState<GovernanceStory[]>([]);
	const [nextCursor, setNextCursor] = useState<string | null>(null);
	const [hasMore, setHasMore] = useState(false);
	const [pagedLoading, setPagedLoading] = useState(false);
	const [loadingMore, setLoadingMore] = useState(false);
	const [pagedError, setPagedError] = useState('');
	const [reloadSeq, setReloadSeq] = useState(0);
	const filterGenRef = useRef(0);
	const loadMoreCtrlRef = useRef<AbortController | null>(null);

	useEffect(() => {
		if (!scaleMode) return undefined;
		const onDataUpdated = (ev: Event) => {
			const detail = (ev as CustomEvent<{ loading?: boolean }>).detail;
			if (detail?.loading) return;
			setReloadSeq((n) => n + 1);
		};
		window.addEventListener(LEGACY_EVENTS.dataUpdated, onDataUpdated);
		return () => window.removeEventListener(LEGACY_EVENTS.dataUpdated, onDataUpdated);
	}, [scaleMode]);

	const recordTypeFilter =
		filters.kind === 'workshop' || filters.kind === 'implementation' || filters.kind === 'standalone'
			? filters.kind
			: undefined;

	useEffect(() => {
		if (!scaleMode) return undefined;
		filterGenRef.current += 1;
		const gen = filterGenRef.current;
		loadMoreCtrlRef.current?.abort();
		loadMoreCtrlRef.current = null;
		setLoadingMore(false);

		const ac = new AbortController();
		setPagedLoading(true);
		setPagedError('');
		setPagedStories([]);
		setNextCursor(null);
		setHasMore(false);
		const effectiveNation =
			filters.nation !== 'ALL'
				? filters.nation
				: activeNation && activeNation !== 'ALL_REGION'
					? activeNation
					: undefined;
		const effectiveProgram =
			filters.programId > 0
				? filters.programId
				: Number(activeProgramId) > 0
					? Number(activeProgramId)
					: undefined;
		void fetchPagedStories(
			{
				limit: PAGE_SIZE,
				nation: effectiveNation,
				year: activeYear && activeYear !== 'ALL' ? activeYear : undefined,
				programId: effectiveProgram,
				q: debouncedQ.trim() || undefined,
				recordType: recordTypeFilter,
			},
			{ signal: ac.signal },
		)
			.then((res) => {
				if (ac.signal.aborted || gen !== filterGenRef.current) return;
				setPagedStories(res.items);
				setNextCursor(res.nextCursor);
				setHasMore(res.hasMore);
				setPagedLoading(false);
			})
			.catch((err: unknown) => {
				if (ac.signal.aborted || gen !== filterGenRef.current || (err instanceof Error && err.name === 'AbortError')) return;
				setPagedError(err instanceof Error && err.message ? err.message : 'Unable to load stories.');
				setPagedLoading(false);
			});
		return () => {
			ac.abort();
			loadMoreCtrlRef.current?.abort();
		};
	}, [scaleMode, filters.nation, filters.programId, recordTypeFilter, debouncedQ, activeNation, activeYear, activeProgramId, reloadSeq]);

	const loadMoreStories = async () => {
		if (!scaleMode || !hasMore || !nextCursor || loadingMore) return;
		const gen = filterGenRef.current;
		loadMoreCtrlRef.current?.abort();
		const ac = new AbortController();
		loadMoreCtrlRef.current = ac;
		setLoadingMore(true);
		const effectiveNation =
			filters.nation !== 'ALL'
				? filters.nation
				: activeNation && activeNation !== 'ALL_REGION'
					? activeNation
					: undefined;
		const effectiveProgram =
			filters.programId > 0
				? filters.programId
				: Number(activeProgramId) > 0
					? Number(activeProgramId)
					: undefined;
		try {
			const res = await fetchPagedStories(
				{
					limit: PAGE_SIZE,
					cursor: nextCursor,
					nation: effectiveNation,
					year: activeYear && activeYear !== 'ALL' ? activeYear : undefined,
					programId: effectiveProgram,
					q: debouncedQ.trim() || undefined,
					recordType: recordTypeFilter,
				},
				{ signal: ac.signal },
			);
			if (ac.signal.aborted || gen !== filterGenRef.current) return;
			setPagedStories((prev) => {
				const seen = new Set(prev.map((s) => String(s.id)));
				return [...prev, ...res.items.filter((s) => !seen.has(String(s.id)))];
			});
			setNextCursor(res.nextCursor);
			setHasMore(res.hasMore);
		} catch (err) {
			if (ac.signal.aborted || gen !== filterGenRef.current || (err instanceof Error && err.name === 'AbortError')) return;
			toastError(err, 'Could not load more stories.');
		} finally {
			if (loadMoreCtrlRef.current === ac) loadMoreCtrlRef.current = null;
			if (gen === filterGenRef.current) setLoadingMore(false);
		}
	};

	// Like loadScope(): a new scope shows all stories again. A nation or program picked in the old
	// scope may not exist in the new one (it showed 0 stories and a wrong title), so those reset too.
	const scopeId = scope ? `${scope.scopeType}:${scope.scopeKey}` : '';
	const lastScope = useRef(scopeId);
	useEffect(() => {
		if (lastScope.current === scopeId) return;
		lastScope.current = scopeId;
		setFilters((f) => ({ ...f, kind: 'all', nation: 'ALL', programId: 0 }));
		setLimit(PAGE_SIZE);
	}, [scopeId]);

	// A jump from another tab (openStoriesView) picks the story kind. Runs after the scope reset above.
	const seq = request?.seq ?? 0;
	const lastSeq = useRef(seq);
	useEffect(() => {
		if (!request || lastSeq.current === seq) return;
		lastSeq.current = seq;
		setFilters((f) => ({ ...f, kind: request.filter }));
		setLimit(PAGE_SIZE);
	}, [seq, request]);

	if (!scaleMode && !scope) {
		if (load.error) {
			return (
				<div className="eemts-rx-stories">
					<div className="eemts-card tw-p-6 tw-mb-6 tw-text-center" role="alert">
						<div className="tw-font-semibold eemts-rx-danger-text tw-mb-2">{load.error}</div>
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={() => void hub?.reload()}>
							<Icon name="refresh" className="eemts-icon-xs tw-me-1" /> {tr('Retry')}
						</button>
					</div>
				</div>
			);
		}
		return (
			<div className="eemts-rx-stories">
				<div className="eemts-card eemts-mag tw-mb-6" aria-busy="true">
					<div className="eemts-skel eemts-skel-lg tw-mb-2" style={{ width: '32%' }} />
					<div className="eemts-skel tw-mb-4" style={{ width: '22%' }} />
					<div className="eemts-skel tw-mb-6" style={{ height: 220, width: '100%' }} />
					<div className="eemts-mag-grid">
						{[0, 1, 2].map((k) => (
							<div key={k}>
								<div className="eemts-skel tw-mb-2" style={{ aspectRatio: '3 / 2', width: '100%', height: 'auto' }} />
								<div className="eemts-skel tw-mb-2" style={{ width: '72%' }} />
								<div className="eemts-skel" style={{ width: '48%' }} />
							</div>
						))}
					</div>
				</div>
			</div>
		);
	}

	const effectiveScope: GovernanceScope = scope ?? {
		scopeType: activeNation && activeNation !== 'ALL_REGION' ? 'nation' : 'global',
		scopeKey: activeNation && activeNation !== 'ALL_REGION' ? activeNation : 'Global',
		displayName: activeNation && activeNation !== 'ALL_REGION' ? activeNation : 'Global',
		canEdit: Boolean(ctx?.isAdmin || ctx?.canEnterRecords),
		stories: [],
	};
	const rawStories = scaleMode ? pagedStories : (effectiveScope.stories ?? []);
	const all = rawStories.map((s) => (String(s.id) in pendingStars ? { ...s, isFeatured: pendingStars[String(s.id)] } : s));
	const filtered = scaleMode
		? filterStories(all, { ...filters, search: '', nation: 'ALL', programId: 0, kind: filters.kind === 'featured' ? 'featured' : 'all' })
		: filterStories(all, deferredSearch === filters.search ? filters : { ...filters, search: deferredSearch });
	const facets = storyFacets(all);
	const title = wallTitle(effectiveScope, filters.nation);
	const firstView = !hasActiveFilters(filters) && filters.sort === 'newest';
	const covers = firstView ? pickCovers(all, effectiveScope.storyCovers, effectiveScope.storyCover) : [];
	const coverIds = new Set(covers.map((c) => String(c.story.id)));
	const featuredRow = firstView ? all.filter((s) => s.isFeatured && !coverIds.has(String(s.id))).slice(0, 3) : [];
	const lead = new Set([...coverIds, ...featuredRow.map((s) => String(s.id))]);
	const latest = filtered.filter((s) => !lead.has(String(s.id)));
	const visible = scaleMode ? latest : latest.slice(0, limit);
	const hasScaleMore = Boolean(scaleMode && hasMore && nextCursor);
	const hasClientMore = !scaleMode && latest.length > visible.length;
	const paginationControl = hasScaleMore ? (
		<div className="tw-text-center tw-mt-6">
			<button
				type="button"
				className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-px-6"
				disabled={loadingMore}
				onClick={() => void loadMoreStories()}
			>
				{loadingMore ? tr('Loading...') : tr('Load more')}
			</button>
		</div>
	) : hasClientMore ? (
		<div className="tw-text-center tw-mt-6">
			<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-px-6" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
				{`${tr('Show More Stories')} (${visible.length.toLocaleString()} ${tr('of')} ${latest.length.toLocaleString()})`}
			</button>
		</div>
	) : null;
	const filterCount = activeFilterCount(filters);
	const showFlag = effectiveScope.scopeType === 'nation' || filters.nation !== 'ALL';

	const update = (patch: Partial<StoryFilters>, resetPage = true): void => {
		setFilters((f) => ({ ...f, ...patch }));
		if (resetPage) setLimit(PAGE_SIZE);
	};
	const resetAll = (): void => {
		setFilters(DEFAULT_FILTERS);
		setLimit(PAGE_SIZE);
	};

	async function toggleStar(story: GovernanceStory): Promise<void> {
		const id = String(story.id);
		const next = !story.isFeatured;
		setPendingStars((p) => ({ ...p, [id]: next }));
		const h = getGovernanceHub();
		try {
			const res = await apiPost<{ featured?: boolean }>('/governance/feature-story', { scopeType: effectiveScope.scopeType, scopeKey: effectiveScope.scopeKey, storyId: Number(story.id) });
			const confirmed = typeof res?.featured === 'boolean' ? res.featured : next;
			h?.setStoryFeatured(story.id, confirmed);
			if (scaleMode) {
				setPagedStories((prev) => prev.map((s) => (String(s.id) === id ? { ...s, isFeatured: confirmed } : s)));
			}
			toast(confirmed ? 'Story pinned as Featured.' : 'Story removed from Featured.');
		} catch (err) {
			toastError(err, 'Could not update featured story.');
		} finally {
			setPendingStars((p) => {
				const rest = { ...p };
				delete rest[id];
				return rest;
			});
		}
	}

	async function syncDrive(): Promise<void> {
		setSyncLabel('Checking Drive...');
		try {
			let offset = 0;
			let totalMedia = 0;
			let totalTexts = 0;
			let totalChecked = 0;
			for (let batch = 0; batch < 25; batch++) {
				if (!mounted.current) return;
				const res = (await apiPost<SyncResult>('/stories/sync-all-drive', { batchSize: 5, offset })) ?? {};
				totalChecked += Number(res.checked || 0);
				totalMedia += Number(res.importedMedia || 0);
				totalTexts += Number(res.updatedTexts || 0);
				const total = Number(res.totalPending || 0);
				if (Number(res.remaining || 0) <= 0 || Number(res.checked || 0) === 0) break;
				offset = Number(res.nextOffset || offset + 5);
				if (mounted.current) setSyncLabel(`Syncing (${Math.min(offset, total)}/${total})...`);
			}
			if (!mounted.current) return;
			toast(
				totalChecked > 0
					? `Synced ${totalChecked} Drive folder(s): imported ${totalTexts} story text(s) and ${totalMedia} media file(s).`
					: 'All linked Google Drive stories already have their text and media synced.',
			);
			await getGovernanceHub()?.reload();
		} catch (err) {
			if (mounted.current) toastError(err, 'Unable to sync Drive stories.');
		} finally {
			if (mounted.current) setSyncLabel(null);
		}
	}

	const chips: Array<{ key: string; label: string; clear: () => void }> = [];
	if (filters.nation !== 'ALL') chips.push({ key: 'nation', label: filters.nation, clear: () => update({ nation: 'ALL' }) });
	if (filters.programId > 0) chips.push({ key: 'program', label: facets.programs.find((p) => p.id === filters.programId)?.name ?? tr('Program'), clear: () => update({ programId: 0 }) });
	if (filters.media !== 'all') chips.push({ key: 'media', label: tr(MEDIA_LABEL[filters.media]), clear: () => update({ media: 'all' }) });
	if (filters.consent !== 'all') chips.push({ key: 'consent', label: tr(CONSENT_LABEL[filters.consent]), clear: () => update({ consent: 'all' }) });

	const grid = (list: GovernanceStory[], offset = 0) =>
		list.map((st, i) => <StoryCard key={String(st.id)} story={st} index={i + offset} scope={effectiveScope} onStar={() => void toggleStar(st)} starBusy={String(st.id) in pendingStars} />);

	return (
		<div className="eemts-rx-stories">
			<section className="eemts-card eemts-mag tw-mb-6 eemts-scope-entering" key={scopeId}>
				<header className="eemts-mag-masthead">
					<h2 className="eemts-mag-title">
						{showFlag && <FlagImg nation={title} iso2={filters.nation === 'ALL' ? effectiveScope.iso2 : undefined} className="eemts-real-flag-xs" decorative />}
						<span>{`${title} ${tr('Stories')}`}</span>
					</h2>
					<p className="eemts-mag-sub">{mastheadLine(all, filtered.length)}</p>
				</header>

				<div className="eemts-mag-controls">
					<Segmented size="sm" label={tr('Story type')} value={filters.kind} onChange={(kind) => update({ kind })} options={KIND_TABS.map((t) => ({ value: t.id, label: tr(t.label) }))} />
					<SearchField className="eemts-mag-search" placeholder={tr('Search stories, churches, quotes...')} label={tr('Search stories')} value={filters.search} onChange={(search) => update({ search })} />
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold eemts-mag-filters-btn" aria-haspopup="dialog" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>
						<Icon name="slidersHorizontal" className="eemts-icon-xs" />
						<span>{filterCount > 0 ? `${tr('Filters')} · ${filterCount}` : tr('Filters')}</span>
					</button>
				</div>

				{(chips.length > 0 || hasActiveFilters(filters)) && (
					<div className="eemts-mag-chips">
						{chips.map((c) => (
							<button key={c.key} type="button" className="eemts-mag-chip" aria-label={`${tr('Remove filter')} ${c.label}`} onClick={c.clear}>
								<span translate={c.key === 'nation' ? 'no' : undefined}>{c.label}</span>
								<Icon name="x" className="eemts-icon-xs" />
							</button>
						))}
						<button type="button" className="eemts-link-btn" onClick={resetAll}>
							{tr('Reset')}
						</button>
					</div>
				)}

				{scaleMode && pagedError && !pagedStories.length ? (
					<LoadErrorAlert message={pagedError} />
				) : scaleMode && pagedLoading && !pagedStories.length ? (
					<div className="eemts-mag-grid" aria-busy="true" aria-label={tr('Loading stories')}>
						{[0, 1, 2].map((k) => (
							<div key={k}>
								<div className="eemts-skel tw-mb-2" style={{ aspectRatio: '3 / 2', width: '100%', height: 'auto' }} />
								<div className="eemts-skel tw-mb-2" style={{ width: '72%' }} />
								<div className="eemts-skel" style={{ width: '48%' }} />
							</div>
						))}
					</div>
				) : (
					<>
						{covers.length > 0 && (
							<section aria-label={tr('Cover stories')}>
								<div className={`eemts-mag-covers${covers.length === 2 ? ' is-dual' : ''}`}>
									{covers.map((c) => (
										<CoverStory
											key={String(c.story.id)}
											story={c.story}
											photo={c.photo}
											scope={effectiveScope}
											onStar={() => void toggleStar(c.story)}
											starBusy={String(c.story.id) in pendingStars}
										/>
									))}
								</div>
							</section>
						)}

						{featuredRow.length > 0 && (
							<section className="eemts-mag-section" aria-label={tr('Featured stories')}>
								<h3 className="eemts-mag-section-head">{tr('Featured')}</h3>
								<div className="eemts-mag-grid">{grid(featuredRow)}</div>
							</section>
						)}

						{visible.length ? (
							<section className="eemts-mag-section" aria-label={tr('Latest stories')}>
								{(covers.length > 0 || featuredRow.length > 0) && <h3 className="eemts-mag-section-head">{tr('Latest stories')}</h3>}
								<div className="eemts-mag-grid">{grid(visible, featuredRow.length)}</div>
								{paginationControl}
							</section>
						) : (
							<>
								{covers.length > 0 ? null : (
									<div className="eemts-gov-empty">
										{hasActiveFilters(filters) ? (
											<>
												<div>{tr('No stories match the selected search or filters.')}</div>
												<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-mt-2" onClick={resetAll}>
													{tr('Clear Search & Filters')}
												</button>
											</>
										) : (
											<>
												<div>
													{tr('No stories from')} <span translate="no">{title}</span> {tr('yet. Stories appear here when a workshop or class adds one.')}
												</div>
												{effectiveScope.canEdit && <div className="tw-mt-1">{tr("Add one from a record's Stories button in the Workshops or Implementations tab.")}</div>}
											</>
										)}
									</div>
								)}
								{paginationControl}
							</>
						)}
					</>
				)}
			</section>

			<Drawer
				open={filtersOpen}
				onClose={() => setFiltersOpen(false)}
				title={tr('Filters')}
				side={isPhone ? 'bottom' : 'end'}
				footer={
					<div className="eemts-mag-filters-foot">
						{canSyncAll && (
							<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-inline-flex tw-items-center tw-gap-1" title={tr('Retrieve written story text and media from linked Google Drive folders')} disabled={syncLabel !== null} onClick={() => void syncDrive()}>
								<Icon name="refresh" className="eemts-icon-xs" />
								<span>{syncLabel ?? tr('Sync Drive Stories')}</span>
							</button>
						)}
						<span className="tw-flex-1" />
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" onClick={resetAll}>
							{tr('Reset')}
						</button>
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary" onClick={() => setFiltersOpen(false)}>
							{`${tr('Show')} ${filtered.length.toLocaleString()} ${filtered.length === 1 ? tr('story') : tr('stories')}`}
						</button>
					</div>
				}
			>
				<div className="eemts-mag-filters">
					{facets.nations.length > 1 && (
						<label className="eemts-mag-filter">
							<span>{tr('Nation')}</span>
							<select className="eemts-ui-control eemts-ui-select eemts-ui-control-sm" aria-label={tr('Filter Stories by Nation')} value={filters.nation} onChange={(e) => update({ nation: e.target.value || 'ALL' })}>
								<option value="ALL">{`${tr('All Nations')} (${facets.nations.length})`}</option>
								{facets.nations.map((n) => (
									<option key={n} value={n}>
										{n}
									</option>
								))}
							</select>
						</label>
					)}
					<label className="eemts-mag-filter">
						<span>{tr('Program')}</span>
						<select className="eemts-ui-control eemts-ui-select eemts-ui-control-sm" aria-label={tr('Filter Stories by Program')} value={filters.programId} onChange={(e) => update({ programId: Number(e.target.value || 0) })}>
							<option value={0}>{tr('All Programs')}</option>
							{facets.programs.map((p) => (
								<option key={p.id} value={p.id}>
									{p.name}
								</option>
							))}
						</select>
					</label>
					<label className="eemts-mag-filter">
						<span>{tr('Media')}</span>
						<select className="eemts-ui-control eemts-ui-select eemts-ui-control-sm" aria-label={tr('Filter Stories by Media')} value={filters.media} onChange={(e) => update({ media: e.target.value as MediaFilter })}>
							{(Object.keys(MEDIA_LABEL) as MediaFilter[]).map((k) => (
								<option key={k} value={k}>
									{tr(MEDIA_LABEL[k])}
								</option>
							))}
						</select>
					</label>
					<label className="eemts-mag-filter">
						<span>{tr('Permission')}</span>
						<select className="eemts-ui-control eemts-ui-select eemts-ui-control-sm" aria-label={tr('Filter Stories by Consent')} value={filters.consent} onChange={(e) => update({ consent: e.target.value as ConsentFilter })}>
							{(Object.keys(CONSENT_LABEL) as ConsentFilter[]).map((k) => (
								<option key={k} value={k}>
									{tr(CONSENT_LABEL[k])}
								</option>
							))}
						</select>
					</label>
					<label className="eemts-mag-filter">
						<span>{tr('Sort')}</span>
						<select className="eemts-ui-control eemts-ui-select eemts-ui-control-sm" aria-label={tr('Sort Stories')} value={filters.sort} onChange={(e) => update({ sort: e.target.value as StorySort })}>
							<option value="newest">{tr('Newest first')}</option>
							<option value="featured">{tr('Featured first')}</option>
							<option value="nation">{tr('By nation')}</option>
							<option value="program">{tr('By program')}</option>
						</select>
					</label>
				</div>
			</Drawer>
		</div>
	);
}
