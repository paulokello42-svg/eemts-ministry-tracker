/**
 * The story reader (6.11, STORIES_MAGAZINE_SPEC §4–5): one story as an article, deep-linked as
 * #story/{type}/{code}/{id} (the host keeps the address in step), with an in-app lightbox, "More from…"
 * and, for the story's national team, review comments in a rail (wide screens) or a bottom sheet.
 *
 * Data: GET /stories/{type}/{code} (the server says per story whether this viewer may comment and hides
 * "Internal only" media from non-editors) and the comment routes. Comments are read-only offline.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { getGovernanceHub, type GovernanceStory } from '../governance';
import { tr, useLocaleVersion } from '../i18n';
import { apiFetch } from '../legacy';
import { fmtStoryDate } from '../screens/stories/model';
import { CommentsPanel } from '../stories/CommentsPanel';
import { Lightbox } from '../stories/Lightbox';
import { StoryArticle } from '../stories/StoryArticle';
import {
	isDetached,
	isImage,
	coverFirst,
	storyHash,
	uniqueMedia,
	type CommentAnchor,
	type ReaderParent,
	type ReaderStory,
	type StoryRecordType,
} from '../stories/model';
import { useStoryComments } from '../stories/useStoryComments';
import { Alert, Button, Modal } from '../ui';
import { formatStoryReaderTitle, setDocumentTitle } from '../runtime/titleSync';

const WIDE_QUERY = '(min-width: 1024px)';

/** GET /stories/{type}/{code} (named so the hooks lint does not read its keys as state). */
type StoriesPayload = { stories?: ReaderStory[]; parent?: ReaderParent };

const toast = (msg: string, tone: 'success' | 'danger' | 'warning' = 'success'): void => window.EEMTS_UI?.toast(msg, tone);
const errText = (err: unknown, fallback: string): string => (err instanceof Error && err.message ? err.message : fallback);

function useMatchMedia(query: string): boolean {
	const get = () => (typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : true);
	const [match, setMatch] = useState(get);
	useEffect(() => {
		if (typeof window.matchMedia !== 'function') return;
		const mq = window.matchMedia(query);
		const on = () => setMatch(mq.matches);
		mq.addEventListener?.('change', on);
		return () => mq.removeEventListener?.('change', on);
	}, [query]);
	return match;
}

function MiniCard({ title, meta, onOpen }: { title: string; meta: string; onOpen: () => void }) {
	return (
		<button type="button" className="eemts-article-more-card" onClick={onOpen}>
			<span className="eemts-article-more-title" translate="no">
				{title}
			</span>
			{meta && <span className="eemts-article-more-meta">{meta}</span>}
		</button>
	);
}

export function StoryReaderModal({
	spec,
	onClose,
	onShowStory,
	onOpenOther,
}: {
	spec: EemtsStoryReaderSpec;
	onClose: () => void;
	/** The story on screen changed: the host updates #story/... */
	onShowStory: (type: StoryRecordType, code: string, id: number) => void;
	/** Opens another record's story ("More from {nation}"). */
	onOpenOther: (spec: EemtsStoryReaderSpec) => void;
}) {
	useLocaleVersion();
	const recordType: StoryRecordType = spec.type === 'implementation' ? 'implementation' : spec.type === 'standalone' ? 'standalone' : 'workshop';
	const code = spec.code;
	const headingId = useId();
	const wide = useMatchMedia(WIDE_QUERY);

	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState('');
	const [stories, setStories] = useState<ReaderStory[]>([]);
	const [parent, setParent] = useState<ReaderParent>({});
	const [currentId, setCurrentId] = useState<number>(Number(spec.storyId || 0));
	const [lightbox, setLightbox] = useState<number | null>(null);
	const [syncing, setSyncing] = useState(false);
	const [deleting, setDeleting] = useState(false);

	const [panelOpen, setPanelOpen] = useState(false);
	const [anchor, setAnchor] = useState<CommentAnchor | null>(null);
	const [floating, setFloating] = useState<{ anchor: CommentAnchor; top: number; left: number } | null>(null);
	const [activeId, setActiveId] = useState<number | null>(null);
	const showRef = useRef(onShowStory);
	showRef.current = onShowStory;

	const load = useCallback(async () => {
		setLoading(true);
		setLoadError('');
		try {
			const res = (spec.fetchFn
				? await spec.fetchFn(recordType, code)
				: await apiFetch<StoriesPayload>(`/stories/${recordType}/${encodeURIComponent(code)}`)) as StoriesPayload | null;
			const body = res ?? {};
			const list: ReaderStory[] = Array.isArray(body.stories) ? body.stories : [];
			setStories(list);
			setParent(body.parent ?? {});
			setCurrentId((prev) => (list.some((s) => s.story_id === prev) ? prev : (list[0]?.story_id ?? 0)));
		} catch (err) {
			setLoadError(errText(err, 'Unable to load this story.'));
		} finally {
			setLoading(false);
		}
	}, [spec, recordType, code]);

	useEffect(() => {
		setCurrentId(Number(spec.storyId || 0));
		setPanelOpen(false);
		setAnchor(null);
		setActiveId(null);
		void load();
	}, [spec]); // eslint-disable-line react-hooks/exhaustive-deps

	const story = stories.find((s) => s.story_id === currentId) ?? null;
	const storyId = story?.story_id ?? 0;
	const canComment = Boolean(story?.can_comment);
	const comments = useStoryComments(storyId, canComment, (id, open) => setStories((list) => list.map((s) => (s.story_id === id ? { ...s, open_comments: open } : s))));
	const online = comments.online;

	useEffect(() => {
		if (storyId > 0) showRef.current(recordType, code, storyId);
	}, [storyId, recordType, code]);

	useEffect(() => {
		if (!story) return;
		const prevTitle = document.title;
		const title = String(story.story_title || story.direct_quote || `${code} Story`);
		setDocumentTitle(formatStoryReaderTitle(title));
		return () => {
			setDocumentTitle(prevTitle);
		};
	}, [story, code]);

	// The floating "Comment" button goes away when the selection does.
	useEffect(() => {
		if (!floating) return;
		const onSel = () => {
			const sel = window.getSelection?.();
			if (!sel || sel.isCollapsed) setFloating(null);
		};
		document.addEventListener('selectionchange', onSel);
		return () => document.removeEventListener('selectionchange', onSel);
	}, [floating]);

	const detached = useMemo(() => new Set(story ? comments.threads.filter((t) => isDetached(story, t)).map((t) => t.id) : []), [story, comments.threads]);
	const openCount = Number(story?.open_comments || 0);
	const photos = useMemo(() => (story && !story.media_hidden ? coverFirst(uniqueMedia(story.media_files)).filter(isImage) : []), [story]);

	const focusMark = (id: number) => {
		setActiveId(id);
		document.querySelector(`mark[data-comment="${id}"]`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
	};
	const focusThread = (id: number) => {
		setActiveId(id);
		setPanelOpen(true);
		window.setTimeout(() => document.querySelector(`[data-thread="${id}"]`)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }), 0);
	};

	const share = () => {
		if (!story) return;
		const url = `${window.location.origin}${window.location.pathname}${window.location.search}${storyHash(recordType, code, story.story_id)}`;
		void window.EEMTS_UI?.shareContent?.({ title: story.story_title || `${code} field story`, text: String(story.direct_quote || '').slice(0, 180), url });
	};

	const syncDrive = async () => {
		setSyncing(true);
		try {
			const res = await apiFetch<{ message?: string; importedMedia?: number }>(`/stories/${recordType}/${encodeURIComponent(code)}/sync-drive`, { method: 'POST' });
			toast(res?.message || `Synced ${Number(res?.importedMedia || 0)} media file(s) from Google Drive.`);
			await load();
		} catch (err) {
			toast(errText(err, 'Drive sync failed.'), 'danger');
		} finally {
			setSyncing(false);
		}
	};

	const sameRecord = stories.filter((s) => s.story_id !== storyId);
	const nation = String(parent.nation || '');
	const moreFromNation: GovernanceStory[] = useMemo(() => {
		if (!nation) return [];
		const all = getGovernanceHub()?.getCurrent()?.stories ?? [];
		return all.filter((s) => String(s.nationName || '') === nation && String(s.recordCode) !== code).slice(0, 3);
	}, [nation, code]);

	const archetypeTitle = story?.story_type
		? window.EEMTS_Stories?.findArchetype?.(recordType === 'standalone' ? 'workshop' : recordType, story.story_type)?.title
		: undefined;
	const lowData = Boolean(window.EEMTS_UI?.isLowDataMode?.());
	const locale = window.EEMTS_I18N?.getLocale?.() ?? 'en-US';
	const total = stories.length;
	const position = story ? stories.indexOf(story) + 1 : 0;
	const modalTitle = total > 1 ? `${tr('Story')} ${position} ${tr('of')} ${total}` : tr('Field story');

	const commentsButton = canComment ? (
		<button type="button" className="eemts-article-comments-btn" aria-expanded={panelOpen} onClick={() => setPanelOpen((o) => !o)}>
			<Icon name="messageSquare" className="eemts-icon-xs" />
			<span>{`${tr('Comments')} · ${openCount}`}</span>
		</button>
	) : null;

	const panel = canComment ? (
		<CommentsPanel
			threads={comments.threads}
			loading={comments.loading}
			error={comments.error}
			online={online}
			busy={comments.busy}
			anchor={anchor}
			activeId={activeId}
			detached={detached}
			actions={comments.actions}
			onClearAnchor={() => setAnchor(null)}
			onFocusThread={focusMark}
			onRetry={comments.reload}
			showTitle={wide}
		/>
	) : null;

	const editStandalone = () => {
		if (!story || recordType !== 'standalone') return;
		onClose();
		window.EEMTS_ReactForms?.openStandaloneStory?.({
			editCode: code,
			nation: String(parent.nation || ''),
			programId: Number(parent.program_id || 0),
			initial: {
				storyId: story.story_id,
				storyCategory: parent.story_category || 'general',
				storyDate: parent.story_date || story.story_date || '',
				location: parent.location || parent.host || '',
				status: parent.story_status || 'published',
				storyType: story.story_type || '',
				subjectRole: story.subject_role || '',
				storyTitle: story.story_title || '',
				directQuote: story.direct_quote || '',
				caption: story.caption || '',
				structuredBeats: story.structured_beats || {},
				consentStatus: story.consent_status || '',
				consentNotes: story.consent_notes || '',
				customFields: parent.custom_fields || {},
				mediaFiles: Array.isArray(story.media_files) ? story.media_files : [],
			},
		});
	};

	const deleteStandalone = async () => {
		if (recordType !== 'standalone' || deleting) return;
		const ask = window.EEMTS_UI?.confirmDialog;
		if (ask && !(await ask('Delete Field Story?', 'This will remove this field story and its comments. Continue?', 'Delete', true))) return;
		setDeleting(true);
		try {
			await apiFetch(`/stories/standalone/${encodeURIComponent(code)}`, { method: 'DELETE' });
			toast('Field story deleted.');
			await getGovernanceHub()?.reload?.();
			onClose();
		} catch (err) {
			toast(errText(err, 'Could not delete field story.'), 'danger');
		} finally {
			setDeleting(false);
		}
	};

	return (
		<Modal
			open
			onClose={onClose}
			title={modalTitle}
			size="xl"
			labelledBy={story ? headingId : undefined}
			dialogClassName={`eemts-story-reader${panelOpen && wide && canComment ? ' has-rail' : ''}`}
			onKeyDown={(e) => {
				// Escape closes the comment button or the phone sheet first, then the reader.
				if (e.key !== 'Escape') return;
				if (floating) {
					e.stopPropagation();
					setFloating(null);
				} else if (panelOpen && !wide) {
					e.stopPropagation();
					setPanelOpen(false);
				}
			}}
			footer={
				story ? (
					<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
						<Button variant="outline" size="sm" onClick={share}>
							<Icon name="share2" className="eemts-icon-xs" /> {tr('Share story')}
						</Button>
						{recordType === 'standalone' && parent.can_edit && (
							<>
								<Button variant="outline" size="sm" onClick={editStandalone}>
									<Icon name="pencil" className="eemts-icon-xs" /> {tr('Edit Story')}
								</Button>
								<Button variant="danger-outline" size="sm" disabled={deleting} onClick={() => void deleteStandalone()}>
									<Icon name="trash" className="eemts-icon-xs" /> {deleting ? tr('Deleting...') : tr('Delete')}
								</Button>
							</>
						)}
					</div>
				) : undefined
			}
		>
			{loading && !story ? (
				<div className="eemts-article-skeleton" aria-busy="true">
					<div className="eemts-skel tw-mb-3" style={{ width: '30%' }} />
					<div className="eemts-skel eemts-skel-lg tw-mb-3" style={{ width: '80%' }} />
					<div className="eemts-skel tw-mb-4" style={{ height: 220, width: '100%' }} />
					<div className="eemts-skel tw-mb-2" style={{ width: '100%' }} />
					<div className="eemts-skel" style={{ width: '70%' }} />
				</div>
			) : loadError ? (
				<Alert tone="danger" className="eemts-ui-small tw-mb-0">
					{loadError}
				</Alert>
			) : !story ? (
				<p className="tw-text-center tw-text-eemts-muted-text tw-py-8 eemts-ui-small">{tr('No field stories have been added to this record yet.')}</p>
			) : (
				<div className="eemts-reader-layout">
					<div className="eemts-reader-main">
						<StoryArticle
							story={story}
							parent={parent}
							recordType={recordType}
							archetypeTitle={archetypeTitle}
							headingId={headingId}
							threads={canComment ? comments.threads : []}
							activeCommentId={activeId}
							onHighlight={focusThread}
							onAnchor={
								canComment && online
									? (a, rect) => setFloating({ anchor: a, top: Math.min(window.innerHeight - 48, rect.bottom + 8), left: Math.max(8, Math.min(window.innerWidth - 120, rect.left)) })
									: undefined
							}
							onOpenPhoto={(i) => setLightbox(i)}
							lowData={lowData}
							bylineExtra={commentsButton}
						/>

						{locale !== 'en-US' && <p className="eemts-article-language">{tr('Stories are shown in the language they were written in.')}</p>}

						{parent.can_edit && story.drive_folder_url && (
							<div className="eemts-article-drive">
								<a href={story.drive_folder_url} target="_blank" rel="noopener noreferrer" className="eemts-article-drive-link">
									<Icon name="folderOpen" className="eemts-icon-sm eemts-text-blue" />
									<span>{tr('Open the story folder in Google Drive')}</span>
									<Icon name="externalLink" className="eemts-icon-xs" />
								</a>
								<Button variant="outline" size="sm" disabled={syncing} onClick={() => void syncDrive()}>
									<Icon name="refresh" className="eemts-icon-xs" /> {syncing ? tr('Syncing Drive...') : tr('Sync from Drive')}
								</Button>
							</div>
						)}

						{(sameRecord.length > 0 || moreFromNation.length > 0) && (
							<footer className="eemts-article-more">
								{sameRecord.length > 0 && (
									<section>
										<h3 className="eemts-article-more-head">{tr(recordType === 'implementation' ? 'More from this class' : 'More from this workshop')}</h3>
										<div className="eemts-article-more-grid">
											{sameRecord.map((s) => (
												<MiniCard
													key={s.story_id}
													title={String(s.story_title || `Story ${s.story_number}`)}
													meta={[s.submitted_by, fmtStoryDate(s.story_date)].filter(Boolean).join(' · ')}
													onOpen={() => {
														setCurrentId(s.story_id);
														setAnchor(null);
														setActiveId(null);
													}}
												/>
											))}
										</div>
									</section>
								)}
								{moreFromNation.length > 0 && (
									<section>
										<h3 className="eemts-article-more-head">
											{tr('More from')} <span translate="no">{nation}</span>
										</h3>
										<div className="eemts-article-more-grid">
											{moreFromNation.map((s) => (
												<MiniCard
													key={String(s.id)}
													title={String(s.storyTitle || s.hostChurch || s.recordCode)}
													meta={[s.programName, fmtStoryDate(s.storyDate)].filter(Boolean).join(' · ')}
													onOpen={() =>
														onOpenOther({
															type: s.recordType === 'implementation' ? 'implementation' : s.recordType === 'standalone' ? 'standalone' : 'workshop',
															code: String(s.recordCode),
															storyId: Number(s.id),
														})
													}
												/>
											))}
										</div>
									</section>
								)}
							</footer>
						)}

						{canComment && !wide && (
							<div className="eemts-article-comments-bar">
								<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-w-full" onClick={() => setPanelOpen(true)}>
									<Icon name="messageSquare" className="eemts-icon-xs" /> {`${tr('Comments')} · ${openCount}`}
								</button>
							</div>
						)}
					</div>

					{panelOpen && wide && panel && <aside className="eemts-reader-rail" aria-label={tr('Comments')}>{panel}</aside>}
				</div>
			)}

			{panelOpen && !wide && panel && (
				// Inside the dialog (not a portal), so the reader's focus trap keeps the sheet usable.
				<section className="eemts-comments-sheet" aria-label={tr('Comments')}>
					<div className="eemts-comments-sheet-head">
						<span className="tw-font-semibold">{`${tr('Comments')} · ${openCount}`}</span>
						<button type="button" className="eemts-ui-modal-close" aria-label={tr('Close comments')} onClick={() => setPanelOpen(false)}>
							<Icon name="x" className="eemts-icon-xs" />
						</button>
					</div>
					<div className="eemts-comments-sheet-body">{panel}</div>
				</section>
			)}

			{floating && (
				<button
					type="button"
					className="eemts-comment-float"
					style={{ top: floating.top, left: floating.left }}
					onMouseDown={(e) => e.preventDefault()}
					onClick={() => {
						setAnchor(floating.anchor);
						setFloating(null);
						setPanelOpen(true);
						window.getSelection?.()?.removeAllRanges?.();
					}}
				>
					<Icon name="messageSquare" className="eemts-icon-xs" /> {tr('Comment')}
				</button>
			)}

			{lightbox !== null && photos.length > 0 && <Lightbox items={photos} index={lightbox} onIndex={setLightbox} onClose={() => setLightbox(null)} />}
		</Modal>
	);
}
