/**
 * One field story laid out as a magazine article (6.11, STORIES_MAGAZINE_SPEC §4.2). Used by the story
 * reader and by the Studio's live preview, so both look the same.
 *
 * Every element that shows story content carries translate="no": stories are never machine-translated
 * (§2 S1), while the interface words around them are. Comment highlights and the selection anchor are
 * only wired when the viewer may comment (the reader passes threads and onAnchor).
 */
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { FlagImg } from '../components/FlagImg';
import { Icon } from '../components/Icon';
import { tr, useLocaleVersion } from '../i18n';
import { fmtStoryDate, isConditionalConsent } from '../screens/stories/model';
import {
	coverFirst,
	isImage,
	isVideo,
	marksFor,
	occurrenceAt,
	paragraphs,
	readingMinutes,
	roleLabel,
	segmentText,
	uniqueMedia,
	type CommentAnchor,
	type ReaderParent,
	type ReaderStory,
	type StoryComment,
	type StoryMediaFile,
	type StoryRecordType,
} from './model';

export interface StoryArticleProps {
	story: ReaderStory;
	parent: ReaderParent;
	recordType: StoryRecordType;
	/** Archetype title ("Changed life"), when known. */
	archetypeTitle?: string;
	/** Id for the headline, so a dialog can be labelled by it. */
	headingId?: string;
	/** Comment threads (only for people who may comment); open ones with a quote are highlighted. */
	threads?: StoryComment[];
	activeCommentId?: number | null;
	onHighlight?: (commentId: number) => void;
	/** Called when the reader selects words in the headline, quote, body or a photo caption. */
	onAnchor?: (anchor: CommentAnchor, rect: DOMRect) => void;
	/** Opens the lightbox at this index of the article's photos. */
	onOpenPhoto?: (index: number) => void;
	lowData?: boolean;
	/** Extra controls at the end of the byline row (the Comments button). */
	bylineExtra?: ReactNode;
	/** Studio preview: placeholder copy for empty fields. */
	preview?: boolean;
}

const MarkRun = ({ text, commentId, active, onHighlight }: { text: string; commentId: number; active: boolean; onHighlight?: (id: number) => void }) => (
	<mark
		className={`eemts-comment-mark${active ? ' is-active' : ''}`}
		data-comment={commentId}
		role="button"
		tabIndex={0}
		aria-label={`Comment on “${text}”`}
		onClick={(e) => {
			e.stopPropagation();
			onHighlight?.(commentId);
		}}
		onKeyDown={(e: KeyboardEvent) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				onHighlight?.(commentId);
			}
		}}
	>
		{text}
	</mark>
);

function closestField(node: Node | null): HTMLElement | null {
	let el: Node | null = node;
	while (el && !(el instanceof HTMLElement && el.dataset.field)) el = el.parentNode;
	return el instanceof HTMLElement ? el : null;
}

function DeferredMedia({ media, onLoad }: { media: StoryMediaFile; onLoad: () => void }) {
	return (
		<button type="button" className="eemts-article-deferred eemts-deferred-media-box" onClick={onLoad}>
			<Icon name={isVideo(media) ? 'play' : 'image'} className="eemts-icon-md eemts-text-blue tw-mb-1" />
			<span className="eemts-ui-small tw-font-semibold tw-text-eemts-text">{tr(isVideo(media) ? 'Tap to load video' : 'Tap to load photo')}</span>
			<span className="tw-text-eemts-muted-text tw-text-fs-xs">{tr('Low-Data Mode active')}</span>
		</button>
	);
}

export function StoryArticle({
	story,
	parent,
	recordType,
	archetypeTitle,
	headingId,
	threads = [],
	activeCommentId = null,
	onHighlight,
	onAnchor,
	onOpenPhoto,
	lowData = false,
	bylineExtra,
	preview = false,
}: StoryArticleProps) {
	useLocaleVersion();
	const [revealed, setRevealed] = useState<Record<string, boolean>>({});
	const media = story.media_hidden ? [] : coverFirst(uniqueMedia(story.media_files));
	const cover = media.find((m) => isImage(m) || isVideo(m)) ?? null;
	const rest = media.filter((m) => m !== cover && (isImage(m) || isVideo(m)));
	const photos = media.filter(isImage);
	const body = paragraphs(story.caption);
	const quote = String(story.direct_quote || '').trim();
	const title = String(story.story_title || '').trim();
	const chain = (Array.isArray(story.structured_beats?.chain) ? story.structured_beats.chain : []).map((c) => String(c || '').trim()).filter(Boolean);
	const consent = String(story.consent_status || 'yes');
	const date = fmtStoryDate(story.story_date);
	const minutes = readingMinutes(story.caption);
	const kicker = recordType === 'implementation' ? 'Implementation story' : recordType === 'standalone' ? 'Field story' : 'Workshop story';
	const quoteFirst = body.length < 2;

	const render = (fieldKey: string, paras: string[], idx: number) => {
		const text = paras[idx] ?? '';
		const marks = threads.length ? marksFor(fieldKey, paras, threads)[idx] ?? [] : [];
		return segmentText(text, marks).map((seg, i) =>
			seg.commentId ? (
				<MarkRun key={i} text={seg.text} commentId={seg.commentId} active={seg.commentId === activeCommentId} onHighlight={onHighlight} />
			) : (
				<span key={i}>{seg.text}</span>
			),
		);
	};

	const handleSelection = () => {
		if (!onAnchor) return;
		const sel = window.getSelection?.();
		if (!sel || sel.isCollapsed || !sel.rangeCount) return;
		const range = sel.getRangeAt(0);
		const field = closestField(range.startContainer);
		if (!field || field !== closestField(range.endContainer)) return;
		const raw = sel.toString();
		const quoteText = raw.trim();
		if (!quoteText || quoteText.length > 500) return;
		const fieldKey = String(field.dataset.field);
		const paraIdx = Number(field.dataset.para || 0);
		const pre = document.createRange();
		pre.selectNodeContents(field);
		pre.setEnd(range.startContainer, range.startOffset);
		const offset = pre.toString().length + (raw.length - raw.trimStart().length);
		const paras = fieldKey === 'caption' ? body : [field.textContent || ''];
		let before = 0;
		for (let p = 0; p < paraIdx && p < paras.length; p++) before += occurrenceAt(paras[p]!, quoteText, paras[p]!.length + 1) - 1;
		const occurrence = before + occurrenceAt(paras[paraIdx] ?? '', quoteText, offset);
		onAnchor({ fieldKey, quote: quoteText, occurrence }, range.getBoundingClientRect());
	};

	const mediaFigure = (m: StoryMediaFile, key: string, className: string, captioned: boolean) => {
		const url = String(m.url || '');
		const cap = String(m.photo_caption || '');
		const id = String(m.id ?? key);
		const photoIdx = photos.indexOf(m);
		const capField = m.id ? `photo:${m.id}` : '';
		let inner: ReactNode;
		if (lowData && !revealed[id] && !preview) {
			inner = <DeferredMedia media={m} onLoad={() => setRevealed((r) => ({ ...r, [id]: true }))} />;
		} else if (isVideo(m)) {
			inner = <video src={url} controls preload="metadata" playsInline className="eemts-article-media" />;
		} else if (onOpenPhoto && photoIdx >= 0) {
			inner = (
				<button type="button" className="eemts-article-photo-btn" aria-label={cap ? `${tr('Open photo')}: ${cap}` : tr('Open photo')} onClick={() => onOpenPhoto(photoIdx)}>
					<img src={url} alt={cap || title || tr('Story photo')} decoding="async" loading="lazy" className="eemts-article-media" />
				</button>
			);
		} else {
			inner = <img src={url} alt={cap || title || tr('Story photo')} decoding="async" loading="lazy" className="eemts-article-media" />;
		}
		return (
			<figure key={key} className={className}>
				{inner}
				{captioned && cap && (
					<figcaption className="eemts-article-caption" translate="no" {...(capField ? { 'data-field': capField, 'data-para': 0 } : {})}>
						{capField ? render(capField, [cap], 0) : cap}
					</figcaption>
				)}
			</figure>
		);
	};

	const pullQuote = quote ? (
		<figure className="eemts-article-pullquote">
			<span className="eemts-article-quote-mark" aria-hidden="true">
				“
			</span>
			<blockquote translate="no" data-field="direct_quote" data-para={0}>
				{render('direct_quote', [quote], 0)}
			</blockquote>
		</figure>
	) : null;

	return (
		// The handlers only read the finished text selection; they never take focus or act on a key.
		<article className={`eemts-article${preview ? ' is-preview' : ''}`} onMouseUp={handleSelection} onKeyUp={handleSelection} onTouchEnd={handleSelection}>
			<p className="eemts-article-kicker">
				<span>{tr(kicker)}</span>
				{parent.program_name && (
					<>
						<span aria-hidden="true"> · </span>
						<span translate="no">{parent.program_name}</span>
					</>
				)}
				{archetypeTitle && (
					<>
						<span aria-hidden="true"> · </span>
						<span>{tr(archetypeTitle)}</span>
					</>
				)}
			</p>
			<h2 className="eemts-article-headline" id={headingId} translate="no" data-field="title" data-para={0}>
				{title ? render('title', [title], 0) : preview ? tr('Your story headline') : parent.host || tr('Field story')}
			</h2>
			<div className="eemts-article-byline">
				{story.submitted_by && (
					<span>
						{tr('By')} <span translate="no">{story.submitted_by}</span>
					</span>
				)}
				{date && story.story_date && <time dateTime={String(story.story_date).slice(0, 10)}>{date}</time>}
				{parent.nation && (
					<span className="tw-inline-flex tw-items-center tw-gap-1">
						<FlagImg nation={parent.nation} className="eemts-real-flag-xs" decorative />
						<span translate="no">{parent.nation}</span>
					</span>
				)}
				{parent.host && <span translate="no">{parent.host}</span>}
				{story.subject_role && <span>{tr(roleLabel(story.subject_role))}</span>}
				{body.length > 0 && <span>{`${minutes} ${tr('min read')}`}</span>}
				{consent === 'no' && <span className="eemts-article-label">{tr('Internal only')}</span>}
				{isConditionalConsent(consent) && <span className="eemts-article-label">{tr('Conditional')}</span>}
				{bylineExtra}
			</div>

			{cover && mediaFigure(cover, 'cover', 'eemts-article-cover', true)}

			{isConditionalConsent(consent) && story.consent_notes && (
				<p className="eemts-article-permission">
					<span className="tw-font-semibold">{tr('Permission')}: </span>
					<span translate="no">{story.consent_notes}</span>
				</p>
			)}

			{quoteFirst && pullQuote}
			<div className="eemts-article-body" translate="no">
				{body.length ? (
					body.map((p, i) => (
						<div key={i}>
							<p data-field="caption" data-para={i}>
								{render('caption', body, i)}
							</p>
							{i === 0 && !quoteFirst && pullQuote}
						</div>
					))
				) : preview ? (
					<p className="eemts-article-placeholder">{tr('As you answer the guided beats, your story comes to life here.')}</p>
				) : null}
			</div>

			{chain.length > 0 && (
				<div className="eemts-article-chain" translate="no" aria-label={tr('Multiplication chain')}>
					{chain.map((step, i) => (
						<span key={i} className="tw-inline-flex tw-items-center tw-gap-2">
							<span className="eemts-badge-green">{`Gen ${i + 1}`}</span>
							<span className="tw-font-semibold">{step}</span>
							{i < chain.length - 1 && <span aria-hidden="true">&rarr;</span>}
						</span>
					))}
				</div>
			)}

			{rest.length > 0 && (
				<div className={`eemts-article-gallery${rest.length >= 3 ? ' is-grid' : ''}`}>
					{rest.map((m, i) => mediaFigure(m, `g${m.id ?? i}`, 'eemts-article-figure', true))}
				</div>
			)}
		</article>
	);
}
