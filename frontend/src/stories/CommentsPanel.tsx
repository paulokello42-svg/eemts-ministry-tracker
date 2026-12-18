/**
 * Review comments on a story (6.11, STORIES_MAGAZINE_SPEC §5): threads, replies, resolve and reopen,
 * edit or delete your own comment for 15 minutes, and "Show resolved". Shown as a rail beside the
 * article on wide screens and in a bottom sheet on phones; the reader owns loading and the API calls.
 *
 * Comments are plain text (React escapes them), never machine-translated, and never written offline.
 */
import { useId, useState } from 'react';
import { Icon } from '../components/Icon';
import { tr, useLocaleVersion } from '../i18n';
import { fmtCommentTime, type CommentAnchor, type StoryComment } from './model';

export const COMMENT_MAX = 2000;

export interface CommentActions {
	create: (body: string, anchor: CommentAnchor | null, parentId: number) => Promise<boolean>;
	resolve: (id: number, resolved: boolean) => Promise<boolean>;
	edit: (id: number, body: string) => Promise<boolean>;
	remove: (id: number) => Promise<boolean>;
}

const FIELD_LABEL: Record<string, string> = { title: 'Headline', direct_quote: 'Quote', caption: 'Story' };
const fieldLabel = (key: string): string => FIELD_LABEL[key] ?? (key.startsWith('photo:') ? 'Photo caption' : '');

function Composer({
	label,
	placeholder,
	online,
	busy,
	initial = '',
	submitLabel,
	onSubmit,
	onCancel,
	autoFocus = false,
}: {
	label: string;
	placeholder: string;
	online: boolean;
	busy: boolean;
	initial?: string;
	submitLabel: string;
	onSubmit: (body: string) => Promise<boolean>;
	onCancel?: () => void;
	autoFocus?: boolean;
}) {
	const [body, setBody] = useState(initial);
	const [error, setError] = useState('');
	const id = useId();
	const tooLong = body.length > COMMENT_MAX;
	const submit = async () => {
		const text = body.trim();
		if (!text) {
			setError(tr('Write a comment first.'));
			return;
		}
		if (tooLong) {
			setError(`${tr('Comments can be at most')} ${COMMENT_MAX} ${tr('characters.')}`);
			return;
		}
		setError('');
		if (await onSubmit(text)) setBody('');
	};
	return (
		<div className="eemts-comment-composer">
			<label htmlFor={id} className="tw-sr-only">
				{label}
			</label>
			<textarea
				id={id}
				className="eemts-ui-control"
				rows={3}
				translate="no"
				placeholder={online ? placeholder : ''}
				value={body}
				disabled={!online || busy}
				autoFocus={autoFocus}
				aria-invalid={Boolean(error) || tooLong}
				aria-describedby={`${id}-hint`}
				onChange={(e) => {
					setBody(e.target.value);
					if (error) setError('');
				}}
				onKeyDown={(e) => {
					if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
						e.preventDefault();
						void submit();
					}
				}}
			/>
			<div id={`${id}-hint`} className={`eemts-comment-hint${error || tooLong ? ' is-error' : ''}`} role={error ? 'alert' : undefined}>
				{!online ? tr("You're offline. Comments can be written when you're back online.") : error || (body.length > COMMENT_MAX - 200 ? `${body.length} / ${COMMENT_MAX}` : '')}
			</div>
			<div className="tw-flex tw-justify-end tw-gap-2">
				{onCancel && (
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" disabled={busy} onClick={onCancel}>
						{tr('Cancel')}
					</button>
				)}
				<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary" disabled={!online || busy} onClick={() => void submit()}>
					{busy ? tr('Saving...') : tr(submitLabel)}
				</button>
			</div>
		</div>
	);
}

function CommentItem({
	c,
	online,
	busy,
	actions,
	isReply,
}: {
	c: StoryComment;
	online: boolean;
	busy: boolean;
	actions: CommentActions;
	isReply: boolean;
}) {
	const [editing, setEditing] = useState(false);
	return (
		<div className={`eemts-comment${isReply ? ' is-reply' : ''}`}>
			<div className="eemts-comment-meta">
				<span className="tw-font-semibold tw-text-eemts-text" translate="no">
					{c.isMine ? tr('You') : c.authorName}
				</span>
				<time dateTime={c.createdAt}>{fmtCommentTime(c.createdAt)}</time>
				{c.editedAt && <span>{tr('edited')}</span>}
			</div>
			{editing ? (
				<Composer
					label={tr('Edit comment')}
					placeholder=""
					online={online}
					busy={busy}
					initial={c.body}
					submitLabel="Save"
					autoFocus
					onCancel={() => setEditing(false)}
					onSubmit={async (body) => {
						const ok = await actions.edit(c.id, body);
						if (ok) setEditing(false);
						return ok;
					}}
				/>
			) : (
				<p className="eemts-comment-body" translate="no">
					{c.body}
				</p>
			)}
			{!editing && online && (c.canEdit || c.canDelete) && (
				<div className="eemts-comment-actions">
					{c.canEdit && (
						<button type="button" className="eemts-link-btn" disabled={busy} onClick={() => setEditing(true)}>
							{tr('Edit')}
						</button>
					)}
					{c.canDelete && (
						<button type="button" className="eemts-link-btn" disabled={busy} onClick={() => void actions.remove(c.id)}>
							{tr('Delete')}
						</button>
					)}
				</div>
			)}
		</div>
	);
}

export function CommentsPanel({
	threads,
	loading,
	error,
	online,
	busy,
	anchor,
	activeId,
	detached,
	actions,
	onClearAnchor,
	onFocusThread,
	onRetry,
	showTitle = true,
	selectable = true,
}: {
	threads: StoryComment[];
	loading: boolean;
	error: string;
	online: boolean;
	busy: boolean;
	/** Words picked in the article for a new comment. */
	anchor: CommentAnchor | null;
	activeId: number | null;
	/** Threads whose quoted words are no longer in the story. */
	detached: Set<number>;
	actions: CommentActions;
	onClearAnchor: () => void;
	onFocusThread: (id: number) => void;
	onRetry: () => void;
	/** False where the container already shows the title (the phone sheet). */
	showTitle?: boolean;
	/** False where words cannot be picked (the Studio), so the note does not promise it. */
	selectable?: boolean;
}) {
	useLocaleVersion();
	const [showResolved, setShowResolved] = useState(false);
	const [replyTo, setReplyTo] = useState<number | null>(null);
	const open = threads.filter((t) => !t.resolvedAt);
	const resolved = threads.filter((t) => t.resolvedAt);
	const list = showResolved ? [...open, ...resolved] : open;

	return (
		<div className="eemts-comments">
			<div className="eemts-comments-head">
				{showTitle && <span className="eemts-comments-title">{`${tr('Comments')} · ${open.length}`}</span>}
				{resolved.length > 0 && (
					<label className="eemts-comments-toggle">
						<input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />
						<span>{`${tr('Show resolved')} (${resolved.length})`}</span>
					</label>
				)}
			</div>
			<p className="eemts-comments-note">
				{tr(
					selectable
						? "Only this story's national team can see these comments. Select words in the story to comment on them."
						: "Only this story's national team can see these comments. Open the story to comment on particular words.",
				)}
			</p>

			{anchor && (
				<div className="eemts-comment-anchor">
					<span className="eemts-comment-quote" translate="no">{`“${anchor.quote}”`}</span>
					<button type="button" className="eemts-link-btn" onClick={onClearAnchor}>
						{tr('Comment on the whole story')}
					</button>
				</div>
			)}
			<div>
				<Composer
					key={anchor ? `${anchor.fieldKey}:${anchor.quote}:${anchor.occurrence}` : 'story'}
					label={tr(anchor ? 'Comment on the selected words' : 'Comment on this story')}
					placeholder={tr(anchor ? 'What should change here?' : 'Add a comment for the national team')}
					online={online}
					busy={busy}
					submitLabel="Comment"
					autoFocus={Boolean(anchor)}
					onSubmit={async (body) => {
						const ok = await actions.create(body, anchor, 0);
						if (ok) onClearAnchor();
						return ok;
					}}
				/>
			</div>

			{loading && !threads.length ? (
				<div className="eemts-skel tw-mt-3" style={{ height: 64, width: '100%' }} aria-busy="true" />
			) : error ? (
				<div className="eemts-comments-error" role="alert">
					<span>{error}</span>
					<button type="button" className="eemts-link-btn" onClick={onRetry}>
						{tr('Retry')}
					</button>
				</div>
			) : list.length === 0 ? (
				<p className="eemts-comments-empty">
					{tr(resolved.length ? 'No open comments.' : 'No comments yet.')}
				</p>
			) : (
				<ol className="eemts-comment-list">
					{list.map((t) => (
						<li key={t.id} data-thread={t.id} className={`eemts-comment-thread${t.id === activeId ? ' is-active' : ''}${t.resolvedAt ? ' is-resolved' : ''}`}>
							{t.quote && (
								<button type="button" className="eemts-comment-quote-btn" onClick={() => onFocusThread(t.id)}>
									<span className="eemts-comment-quote-label">
										{tr(detached.has(t.id) ? 'On earlier text' : fieldLabel(t.fieldKey))}
									</span>
									<span className="eemts-comment-quote" translate="no">{`“${t.quote}”`}</span>
								</button>
							)}
							<CommentItem c={t} online={online} busy={busy} actions={actions} isReply={false} />
							{(t.replies || []).map((r) => (
								<CommentItem key={r.id} c={r} online={online} busy={busy} actions={actions} isReply />
							))}
							<div className="eemts-comment-actions">
								{online && replyTo !== t.id && (
									<button type="button" className="eemts-link-btn" disabled={busy} onClick={() => setReplyTo(t.id)}>
										{tr('Reply')}
									</button>
								)}
								{online && (
									<button type="button" className="eemts-link-btn" disabled={busy} onClick={() => void actions.resolve(t.id, !t.resolvedAt)}>
										{tr(t.resolvedAt ? 'Reopen' : 'Resolve')}
									</button>
								)}
								{t.resolvedAt && <span className="eemts-comment-resolved">{tr('Resolved')}</span>}
							</div>
							{replyTo === t.id && (
								<div>
									<Composer
										label={tr('Reply')}
										placeholder={tr('Write a reply')}
										online={online}
										busy={busy}
										submitLabel="Reply"
										autoFocus
										onCancel={() => setReplyTo(null)}
										onSubmit={async (body) => {
											const ok = await actions.create(body, null, t.id);
											if (ok) setReplyTo(null);
											return ok;
										}}
									/>
								</div>
							)}
						</li>
					))}
				</ol>
			)}
		</div>
	);
}
