/**
 * Stories tab (#pane-stories), migrated from renderStoriesWall() in assets/js/governance-hub.js.
 *
 * Reads the governance hub's current scope (its `stories`), filters and pages them locally, and asks
 * the hub for everything that changes data: featured flags (after POST /governance/feature-story),
 * reloads after a Drive sync, and the Story Studio manager. Jumps from other tabs
 * (EEMTS_GovernanceHub.openStoriesView) arrive as a stories-view request with a filter.
 */
import { memo, useDeferredValue, useEffect, useRef, useState, type CSSProperties } from 'react';
import { FlagImg } from '../components/FlagImg';
import { Icon } from '../components/Icon';
import { getGovernanceHub, type GovernanceScope, type GovernanceStory, type StoryKind } from '../governance';
import { tr } from '../i18n';
import { apiPost } from '../legacy';
import { toastError } from '../records/RecordTable';
import { useLegacyState } from '../useLegacyState';
import { usePaneOpened } from '../usePaneOpened';
import {
	DEFAULT_FILTERS,
	PAGE_SIZE,
	consentBadge,
	excerpt,
	filterStories,
	fmtStoryDate,
	hasActiveFilters,
	isVideoCover,
	storyFacets,
	typeBadge,
	wallTitle,
	type ConsentFilter,
	type MediaFilter,
	type StoryFilters,
	type StorySort,
} from './stories/model';

const KIND_TABS: Array<{ id: StoryKind; label: string }> = [
	{ id: 'all', label: 'All Stories' },
	{ id: 'workshop', label: 'Workshop Stories' },
	{ id: 'implementation', label: 'Implementation Stories' },
	{ id: 'featured', label: 'Featured' },
];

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
const isTranslatedLocale = (): boolean => {
	const locale = window.EEMTS_I18N?.getLocale?.();
	return Boolean(locale) && locale !== 'en-US';
};

function StoryCover({ story, index, loaded, onLoad }: { story: GovernanceStory; index: number; loaded: boolean; onLoad: () => void }) {
	if (!story.coverUrl) return null;
	const url = String(story.coverUrl);
	const video = isVideoCover(story);
	const alt = String(story.storyTitle || story.recordCode);
	if (isLowData() && !loaded) {
		return (
			<button type="button" className="eemts-gov-story-img eemts-deferred-media-box tw-border-0 tw-w-full" onClick={onLoad}>
				<Icon name={video ? 'play' : 'image'} className="eemts-icon-md eemts-text-blue tw-mb-1" />
				<span className="eemts-ui-small tw-font-semibold tw-text-eemts-text">{video ? 'Tap to load video' : 'Tap to load photo'}</span>
				<span className="tw-text-eemts-muted" style={{ fontSize: '0.7rem' }}>Low-Data Mode active</span>
			</button>
		);
	}
	return (
		<div className="eemts-gov-story-img">
			{video ? (
				<video src={url} controls preload="none" playsInline autoPlay={loaded} className="eemts-rx-video-cover" />
			) : (
				<img src={url} alt={alt} decoding="async" {...(index < 3 && !loaded ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })} />
			)}
		</div>
	);
}

const StoryCard = memo(function StoryCard({ story, index, scope, onKind, onStar, starBusy }: { story: GovernanceStory; index: number; scope: GovernanceScope; onKind: (k: StoryKind) => void; onStar: () => void; starBusy: boolean }) {
	const [mediaLoaded, setMediaLoaded] = useState(false);
	const type = typeBadge(story);
	const consent = consentBadge(story);
	const date = fmtStoryDate(story.storyDate);
	const featured = Boolean(story.isFeatured);
	const showNation = scope.scopeType !== 'nation' && Boolean(story.iso2 || story.flagEmoji);
	return (
		<div className="tw-col-span-12 md:tw-col-span-6 xl:tw-col-span-4 eemts-stagger-card" style={{ '--stagger-idx': Math.min(index, 8) } as CSSProperties}>
			<article className="eemts-gov-story-card tw-h-full">
				<StoryCover story={story} index={index} loaded={mediaLoaded} onLoad={() => setMediaLoaded(true)} />
				<div className="eemts-gov-story-body">
					<div className="tw-flex tw-justify-between tw-items-center tw-gap-1 tw-mb-2">
						<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-1">
							<button type="button" className={`${type.cls} tw-border-0`} onClick={() => onKind(story.recordType === 'workshop' ? 'workshop' : 'implementation')}>
								{type.label}
							</button>
							{date && <span className="eemts-ui-small tw-text-eemts-muted eemts-tabular tw-ms-1">{date}</span>}
						</div>
						{scope.canEdit ? (
							<button
								type="button"
								className={`eemts-gov-star-btn${featured ? ' is-featured' : ''}`}
								title={featured ? 'Featured Story (Click to unpin)' : 'Pin as Featured Story'}
								aria-label={featured ? 'Unpin featured story' : 'Pin as featured story'}
								aria-pressed={featured}
								disabled={starBusy}
								onClick={onStar}
							>
								★
							</button>
						) : (
							// 6.9.6: only the scope's managers can feature stories; others just see the mark.
							featured && (
								<span className="eemts-gov-star-btn is-featured" role="img" aria-label="Featured story" title="Featured Story">
									★
								</span>
							)
						)}
					</div>
					<h6 className="eemts-card-title tw-mb-1" translate="no">{String(story.storyTitle || story.hostChurch || story.recordCode)}</h6>
					<div className="eemts-card-sub tw-mb-1">
						{showNation && (
							<>
								<FlagImg nation={String(story.nationName || '')} iso2={story.iso2} className="eemts-real-flag-xs" decorative />
								<span>{story.nationName}</span> ·{' '}
							</>
						)}
						<span>{story.programName}</span> · <span className="eemts-tabular">{story.recordCode}</span>
					</div>
					{story.submittedBy && (
						<div className="eemts-ui-small tw-text-eemts-muted tw-mb-2 tw-flex tw-items-center tw-gap-1">
							<Icon name="user" className="eemts-icon-xs" />
							<span>{`By ${story.submittedBy}`}</span>
						</div>
					)}
					{story.directQuote && <blockquote className="eemts-gov-quote">{`“${story.directQuote}”`}</blockquote>}
					{story.captionText && (
						<>
							{isTranslatedLocale() && (
								<div className="tw-mb-1">
									<span className="eemts-provenance-pill">
										<Icon name="sparkles" className="eemts-icon-xs" /> Translated · EEI Glossary Verified
									</span>
								</div>
							)}
							<p className="eemts-gov-story-excerpt">{excerpt(story.captionText)}</p>
						</>
					)}
					<div className="tw-flex tw-justify-between tw-items-center tw-mt-auto tw-pt-2">
						<span className={consent.cls}>{consent.label}</span>
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={() => getGovernanceHub()?.openStoryManager(String(story.recordType), String(story.recordCode))}>
							Read Story
						</button>
					</div>
				</div>
			</article>
		</div>
	);
});

export function StoriesScreen() {
	const hub = getGovernanceHub();
	const scope = useLegacyState(() => getGovernanceHub()?.getCurrent() ?? null);
	const load = useLegacyState(() => getGovernanceHub()?.getLoadState?.() ?? { loading: false, error: null });
	const request = useLegacyState(() => getGovernanceHub()?.getStoryRequest() ?? null);

	const [filters, setFilters] = useState<StoryFilters>(() => (request && request.seq > 0 ? { ...DEFAULT_FILTERS, kind: request.filter } : DEFAULT_FILTERS));
	const deferredSearch = useDeferredValue(filters.search);
	const [limit, setLimit] = useState(PAGE_SIZE);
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
	const opened = usePaneOpened('stories');
	useEffect(() => {
		if (signedIn && opened && !scope && !load.loading && !load.error) {
			void getGovernanceHub()?.ensureLoaded?.();
		}
	}, [signedIn, opened, scope, load.loading, load.error]);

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

	if (!scope) {
		if (load.error) {
			return (
				<div className="eemts-rx-stories">
					<div className="eemts-card tw-p-6 tw-mb-6 tw-text-center" role="alert">
						<div className="tw-font-semibold eemts-rx-danger-text tw-mb-2">{load.error}</div>
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={() => void hub?.reload()}>
							<Icon name="refresh" className="eemts-icon-xs tw-me-1" /> Retry
						</button>
					</div>
				</div>
			);
		}
		return (
			<div className="eemts-rx-stories">
				<div className="eemts-card tw-p-4 md:tw-p-6 tw-mb-6" aria-busy="true">
					<div className="eemts-skel eemts-skel-lg tw-mb-4" style={{ width: '35%' }} />
					<div className="tw-grid tw-grid-cols-12 tw-gap-4">
						{[0, 1, 2].map((k) => (
							<div className="tw-col-span-12 md:tw-col-span-6 xl:tw-col-span-4" key={k}>
								<div className="eemts-skel tw-mb-2" style={{ height: 140, width: '100%' }} />
								<div className="eemts-skel tw-mb-2" style={{ width: '72%' }} />
								<div className="eemts-skel" style={{ width: '48%' }} />
							</div>
						))}
					</div>
				</div>
			</div>
		);
	}

	const all = (scope.stories ?? []).map((s) => (String(s.id) in pendingStars ? { ...s, isFeatured: pendingStars[String(s.id)] } : s));
	const filtered = filterStories(all, deferredSearch === filters.search ? filters : { ...filters, search: deferredSearch });
	const facets = storyFacets(all);
	const visible = filtered.slice(0, limit);
	const title = wallTitle(scope, filters.nation);
	const showBadge = scope.scopeType === 'nation' || filters.nation !== 'ALL';

	const update = (patch: Partial<StoryFilters>, resetPage = false): void => {
		setFilters((f) => ({ ...f, ...patch }));
		if (resetPage) setLimit(PAGE_SIZE);
	};

	async function toggleStar(story: GovernanceStory): Promise<void> {
		const id = String(story.id);
		const next = !story.isFeatured;
		setPendingStars((p) => ({ ...p, [id]: next }));
		const hub = getGovernanceHub();
		try {
			const res = await apiPost<{ featured?: boolean }>('/governance/feature-story', { scopeType: scope!.scopeType, scopeKey: scope!.scopeKey, storyId: Number(story.id) });
			const confirmed = typeof res?.featured === 'boolean' ? res.featured : next;
			hub?.setStoryFeatured(story.id, confirmed);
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

	return (
		<div className="eemts-rx-stories">
			<section className="eemts-card tw-p-6 tw-mb-6 eemts-scope-entering" key={scopeId}>
				<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
					<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap">
						<h5 className="eemts-card-title tw-mb-0">{`${title} Stories`}</h5>
						<span className="eemts-soft-badge eemts-tabular">{filtered.length.toLocaleString()}</span>
						{showBadge && (
							<span className="eemts-nation-badge">
								<FlagImg nation={title} iso2={filters.nation === 'ALL' ? scope.iso2 : undefined} className="eemts-real-flag-xs" decorative />
								<span>{title}</span>
							</span>
						)}
					</div>
					<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap tw-ms-auto">
						<button
							type="button"
							className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-inline-flex tw-items-center tw-gap-1"
							title="Retrieve written story text and media from linked Google Drive folders"
							disabled={syncLabel !== null}
							onClick={() => void syncDrive()}
						>
							<Icon name="refresh" className="eemts-icon-xs" />
							<span>{syncLabel ?? 'Sync Drive Stories'}</span>
						</button>
						<div className="eemts-seg-pills" role="group" aria-label="Story type">
							{KIND_TABS.map((t) => (
								<button key={t.id} type="button" className={`eemts-seg-pill${filters.kind === t.id ? ' is-active' : ''}`} aria-pressed={filters.kind === t.id} onClick={() => update({ kind: t.id })}>
									{tr(t.label)}
								</button>
							))}
						</div>
					</div>
				</div>

				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2 tw-mb-4">
					<div className="eemts-story-search-wrap" style={{ minWidth: 220, flex: '1 1 220px' }}>
						<Icon name="search" className="eemts-icon-xs tw-text-eemts-muted tw-shrink-0" />
						<input
							type="search"
							className="eemts-story-search-input"
							placeholder="Search title, church, host, quote, or story text..."
							aria-label="Search stories"
							value={filters.search}
							onChange={(e) => update({ search: e.target.value }, true)}
						/>
					</div>
					{facets.nations.length > 1 && (
						<select className="eemts-ui-control eemts-ui-select eemts-ui-control-sm eemts-pill-input tw-w-auto" aria-label="Filter Stories by Nation" value={filters.nation} onChange={(e) => update({ nation: e.target.value || 'ALL' }, true)}>
							<option value="ALL">{`All Nations (${facets.nations.length})`}</option>
							{facets.nations.map((n) => (
								<option key={n} value={n}>
									{n}
								</option>
							))}
						</select>
					)}
					<select className="eemts-ui-control eemts-ui-select eemts-ui-control-sm eemts-pill-input tw-w-auto" aria-label="Filter Stories by Program" value={filters.programId} onChange={(e) => update({ programId: Number(e.target.value || 0) })}>
						<option value={0}>All Programs</option>
						{facets.programs.map((p) => (
							<option key={p.id} value={p.id}>
								{p.name}
							</option>
						))}
					</select>
					<select className="eemts-ui-control eemts-ui-select eemts-ui-control-sm eemts-pill-input tw-w-auto" aria-label="Filter Stories by Media" value={filters.media} onChange={(e) => update({ media: e.target.value as MediaFilter })}>
						<option value="all">All Media</option>
						<option value="photo">With Photo</option>
						<option value="video">With Video</option>
						<option value="quote">With Quote</option>
					</select>
					<select className="eemts-ui-control eemts-ui-select eemts-ui-control-sm eemts-pill-input tw-w-auto" aria-label="Filter Stories by Consent" value={filters.consent} onChange={(e) => update({ consent: e.target.value as ConsentFilter })}>
						<option value="all">All Consent</option>
						<option value="yes">Consent Granted</option>
						<option value="conditional">Conditional</option>
						<option value="no">Internal Only</option>
					</select>
					<select className="eemts-ui-control eemts-ui-select eemts-ui-control-sm eemts-pill-input tw-w-auto" aria-label="Sort Stories" value={filters.sort} onChange={(e) => update({ sort: e.target.value as StorySort })}>
						<option value="newest">Newest First</option>
						<option value="featured">Featured First</option>
						<option value="nation">By Nation</option>
						<option value="program">By Program</option>
					</select>
					{hasActiveFilters(filters) && (
						<button
							type="button"
							className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold"
							onClick={() => {
								setFilters(DEFAULT_FILTERS);
								setLimit(PAGE_SIZE);
							}}
						>
							<Icon name="x" className="eemts-icon-xs tw-me-1" /> Reset
						</button>
					)}
				</div>

				{visible.length ? (
					<>
						<div className="tw-grid tw-grid-cols-12 tw-gap-4">
							{visible.map((st, i) => (
								<StoryCard
									key={String(st.id)}
									story={st}
									index={i}
									scope={scope}
									onKind={(k) => update({ kind: k })}
									onStar={() => void toggleStar(st)}
									starBusy={String(st.id) in pendingStars}
								/>
							))}
						</div>
						{filtered.length > visible.length && (
							<div className="tw-text-center tw-mt-6">
								<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-px-6" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
									{`Show More Stories (${visible.length.toLocaleString()} of ${filtered.length.toLocaleString()})`}
								</button>
							</div>
						)}
					</>
				) : (
					<div className="eemts-gov-empty">
						<div>{hasActiveFilters(filters) ? 'No stories match the selected search or filters.' : `No stories recorded for ${title} yet.`}</div>
						{hasActiveFilters(filters) && (
							<button
								type="button"
								className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-mt-2"
								onClick={() => {
									setFilters(DEFAULT_FILTERS);
									setLimit(PAGE_SIZE);
								}}
							>
								Clear Search &amp; Filters
							</button>
						)}
					</div>
				)}
			</section>
		</div>
	);
}
