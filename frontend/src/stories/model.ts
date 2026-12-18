/**
 * Story article helpers (6.11, STORIES_MAGAZINE_SPEC §4–5): the shapes GET /stories/{type}/{code} and the
 * comment routes return, reading time, paragraphs, the #story deep link, comment anchors and the
 * cover-ready checklist. Pure functions, so the reader, the Studio preview and the tests share them.
 */

import { fmtDate } from '../i18n';

export interface StoryMediaFile {
	id?: number;
	url?: string;
	name?: string;
	mime_type?: string;
	photo_caption?: string;
	is_cover?: number | boolean;
	width?: number;
	height?: number;
}

export interface ReaderStory {
	story_id: number;
	story_number: number;
	story_type?: string;
	subject_role?: string;
	story_title?: string;
	direct_quote?: string;
	caption?: string;
	story_date?: string;
	submitted_by?: string;
	consent_status?: string;
	consent_notes?: string;
	drive_folder_url?: string;
	structured_beats?: { chain?: string[]; [key: string]: unknown };
	media_files?: StoryMediaFile[];
	/** 6.11: the server says whether this viewer is on the story's national team (§5.1). */
	can_comment?: boolean;
	open_comments?: number;
	/** "Internal only" media the viewer may not see. */
	media_hidden?: boolean;
}

export interface ReaderParent {
	type?: string;
	code?: string;
	nation?: string;
	host?: string;
	location?: string;
	program_id?: number;
	program_name?: string;
	program_category?: string;
	story_category?: string;
	story_date?: string;
	story_status?: string;
	custom_fields?: Record<string, unknown>;
	/** 6.11: editors of the nation see Drive and Sync. */
	can_edit?: boolean;
}

export interface StoryComment {
	id: number;
	parentId: number;
	fieldKey: string;
	quote: string;
	quoteOccurrence: number;
	body: string;
	authorName: string;
	isMine: boolean;
	createdAt: string;
	editedAt: string;
	resolvedAt: string;
	canEdit: boolean;
	canDelete: boolean;
	replies?: StoryComment[];
}

/** Where a new comment points: the whole story, or quoted words of one field. */
export interface CommentAnchor {
	fieldKey: string;
	quote: string;
	occurrence: number;
}

export type StoryRecordType = 'workshop' | 'implementation' | 'standalone';

const str = (v: unknown): string => (v == null ? '' : String(v));

export function countWordsIn(text: string): number {
	const t = text.trim();
	return t ? t.split(/\s+/).length : 0;
}

/** "3 min read" at 200 words a minute, never less than 1. */
export function readingMinutes(text: unknown): number {
	return Math.max(1, Math.round(countWordsIn(str(text)) / 200));
}

/** Paragraphs from line breaks; blank lines never make empty paragraphs. */
export function paragraphs(text: unknown): string[] {
	return str(text)
		.replace(/\r\n?/g, '\n')
		.split(/\n+/)
		.map((p) => p.trim())
		.filter(Boolean);
}

/** "church_member" → "Church member". */
export function roleLabel(role: unknown): string {
	const t = str(role).replace(/_/g, ' ').trim();
	return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

export function isImage(m: StoryMediaFile): boolean {
	return str(m.mime_type).startsWith('image/');
}

export function isVideo(m: StoryMediaFile): boolean {
	return str(m.mime_type).startsWith('video/') || /\.(mp4|mov|webm)(\?|$)/i.test(str(m.url));
}

/** One entry per file: Drive imports can list the same file twice. */
export function uniqueMedia(list: StoryMediaFile[] | undefined): StoryMediaFile[] {
	const seen = new Set<string>();
	return (list || []).filter((m) => {
		const key = str(m.url || m.name).trim();
		if (!key || seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/** The cover first (is_cover), then the others in order. */
export function coverFirst(list: StoryMediaFile[]): StoryMediaFile[] {
	const cover = list.find((m) => Boolean(m.is_cover) && (isImage(m) || isVideo(m))) ?? list.find((m) => isImage(m) || isVideo(m));
	return cover ? [cover, ...list.filter((m) => m !== cover)] : list;
}

// ---- Deep link --------------------------------------------------------------------------------

export interface StoryLink {
	type: StoryRecordType;
	code: string;
	id: number;
}

export function storyHash(type: string, code: string, id: number): string {
	const safeType = type === 'implementation' ? 'implementation' : type === 'standalone' ? 'standalone' : 'workshop';
	return `#story/${safeType}/${encodeURIComponent(code)}/${Number(id) || 0}`;
}

export function parseStoryHash(hash: unknown): StoryLink | null {
	const m = /^#story\/(workshop|implementation|standalone)\/([^/]+)\/(\d+)$/.exec(str(hash));
	if (!m) return null;
	let code = '';
	try {
		code = decodeURIComponent(m[2]!);
	} catch {
		return null;
	}
	if (!/^[A-Za-z0-9\-_]+$/.test(code)) return null;
	return { type: m[1] as StoryRecordType, code, id: Number(m[3]) };
}

// ---- Comment anchors --------------------------------------------------------------------------

/** Start of the n-th (1-based) occurrence of `quote` in `text`, or -1. */
export function nthIndexOf(text: string, quote: string, n: number): number {
	if (!quote) return -1;
	let from = 0;
	for (let i = 1; ; i++) {
		const at = text.indexOf(quote, from);
		if (at < 0) return -1;
		if (i >= n) return at;
		from = at + 1;
	}
}

/** How many times `quote` starts before `offset` in `text`, plus one: the occurrence a selection is. */
export function occurrenceAt(text: string, quote: string, offset: number): number {
	if (!quote) return 1;
	let n = 1;
	let at = text.indexOf(quote);
	while (at >= 0 && at < offset) {
		n += 1;
		at = text.indexOf(quote, at + 1);
	}
	return n;
}

export interface LocatedAnchor {
	para: number;
	start: number;
	end: number;
}

/**
 * Finds an anchor in a field shown as paragraphs. The occurrence counts across paragraphs in order.
 * When that occurrence is gone (the text was edited) the first remaining match is used, so small
 * edits elsewhere in the field keep the anchor; when the words are gone entirely it returns null and
 * the thread shows as "On earlier text".
 */
export function locateAnchor(paras: string[], quote: string, occurrence: number): LocatedAnchor | null {
	if (!quote) return null;
	const find = (n: number): LocatedAnchor | null => {
		let left = n;
		for (let p = 0; p < paras.length; p++) {
			const text = paras[p]!;
			let from = 0;
			for (;;) {
				const at = text.indexOf(quote, from);
				if (at < 0) break;
				left -= 1;
				if (left <= 0) return { para: p, start: at, end: at + quote.length };
				from = at + 1;
			}
		}
		return null;
	};
	return find(Math.max(1, occurrence)) ?? find(1);
}

export interface TextSegment {
	text: string;
	commentId?: number;
}

/** Splits one paragraph into plain and highlighted runs. Overlapping anchors keep the earlier one. */
export function segmentText(text: string, marks: Array<{ start: number; end: number; commentId: number }>): TextSegment[] {
	const sorted = [...marks].filter((m) => m.end > m.start).sort((a, b) => a.start - b.start || a.end - b.end);
	const out: TextSegment[] = [];
	let pos = 0;
	for (const m of sorted) {
		if (m.start < pos) continue;
		if (m.start > pos) out.push({ text: text.slice(pos, m.start) });
		out.push({ text: text.slice(m.start, m.end), commentId: m.commentId });
		pos = m.end;
	}
	if (pos < text.length) out.push({ text: text.slice(pos) });
	return out.length ? out : [{ text }];
}

/** Open threads with a quote, located in the field's paragraphs, grouped by paragraph. */
export function marksFor(fieldKey: string, paras: string[], threads: StoryComment[]): Array<Array<{ start: number; end: number; commentId: number }>> {
	const byPara: Array<Array<{ start: number; end: number; commentId: number }>> = paras.map(() => []);
	for (const t of threads) {
		if (t.fieldKey !== fieldKey || t.resolvedAt || !t.quote) continue;
		const at = locateAnchor(paras, t.quote, t.quoteOccurrence);
		if (at) byPara[at.para]!.push({ start: at.start, end: at.end, commentId: t.id });
	}
	return byPara;
}

/** Text of an anchorable field, split the way StoryArticle renders it. */
export function fieldParagraphs(story: ReaderStory, fieldKey: string): string[] {
	if (fieldKey === 'title') return [str(story.story_title)];
	if (fieldKey === 'direct_quote') return [str(story.direct_quote)];
	if (fieldKey === 'caption') return paragraphs(story.caption);
	const photo = /^photo:(\d+)$/.exec(fieldKey);
	if (photo) {
		const m = (story.media_files || []).find((f) => Number(f.id) === Number(photo[1]));
		return [str(m?.photo_caption)];
	}
	return [];
}

/** Threads whose quoted words are no longer in the story ("On earlier text"). */
export function isDetached(story: ReaderStory, thread: StoryComment): boolean {
	if (!thread.quote || thread.fieldKey === 'story') return false;
	return locateAnchor(fieldParagraphs(story, thread.fieldKey), thread.quote, thread.quoteOccurrence) === null;
}

export function openThreadCount(threads: StoryComment[]): number {
	return threads.filter((t) => !t.resolvedAt).length;
}

// ---- Cover-ready hint (STORIES_MAGAZINE_SPEC Q8) ----------------------------------------------

/** Mirrors RestRoutes::COVER_MIN_WIDTH. */
export const COVER_MIN_WIDTH = 1200;

export interface CoverReadyItem {
	key: 'title' | 'quote' | 'photo' | 'consent';
	label: string;
	done: boolean;
}

export function coverReadiness(input: { title: string; quote: string; photoWidth: number; photoHeight: number; consent: string }): CoverReadyItem[] {
	return [
		{ key: 'title', label: 'Headline', done: input.title.trim() !== '' },
		{ key: 'quote', label: 'Quote', done: input.quote.trim() !== '' },
		{ key: 'photo', label: `Wide photo (landscape, ${COVER_MIN_WIDTH}px+)`, done: input.photoWidth >= COVER_MIN_WIDTH && input.photoWidth > input.photoHeight },
		{ key: 'consent', label: 'Photo permission', done: input.consent === 'yes' || input.consent === 'context' },
	];
}

/** "Mar 4, 2026, 2:05 PM" for an ISO time, '' when missing. */
export function fmtCommentTime(iso: unknown): string {
	const raw = str(iso);
	if (!raw) return '';
	const d = new Date(raw);
	return Number.isNaN(d.getTime()) ? '' : fmtDate(d, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
