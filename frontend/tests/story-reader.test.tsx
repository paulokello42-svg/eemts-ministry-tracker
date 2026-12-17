import { act } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoryReaderModal } from '../src/overlays/StoryReaderModal';
import { Lightbox } from '../src/stories/Lightbox';
import {
	coverReadiness,
	isDetached,
	locateAnchor,
	occurrenceAt,
	parseStoryHash,
	segmentText,
	storyHash,
	type ReaderParent,
	type ReaderStory,
	type StoryComment,
} from '../src/stories/model';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const STORY = (over: Partial<ReaderStory> = {}): ReaderStory => ({
	story_id: 5,
	story_number: 1,
	story_title: 'Revival in Nakuru',
	direct_quote: 'He changed my life',
	caption: 'The first evening forty people came.\n\nBy Sunday the church was full.',
	story_date: '2026-03-04',
	submitted_by: 'Mary Wanjiru',
	consent_status: 'yes',
	drive_folder_url: 'https://drive.google.com/drive/folders/abc',
	media_files: [{ id: 11, url: '/m/11', mime_type: 'image/jpeg', photo_caption: 'Evening service', is_cover: 1, width: 1600, height: 900 }],
	can_comment: false,
	open_comments: 0,
	...over,
});

const PARENT: ReaderParent = { type: 'workshop', code: 'KEN-WS-001', nation: 'Kenya', host: 'Grace Church', program_name: 'EE Classic', can_edit: false };

const COMMENT = (over: Partial<StoryComment> = {}): StoryComment => ({
	id: 70,
	parentId: 0,
	fieldKey: 'caption',
	quote: 'forty people',
	quoteOccurrence: 1,
	body: 'Can we confirm the number?',
	authorName: 'National Director',
	isMine: false,
	createdAt: '2026-03-05T10:00:00Z',
	editedAt: '',
	resolvedAt: '',
	canEdit: false,
	canDelete: false,
	replies: [],
	...over,
});

describe('story model (deep links, anchors, cover readiness)', () => {
	it('builds and parses #story deep links, refusing odd record codes', () => {
		expect(storyHash('implementation', 'UGA-IM-002', 7)).toBe('#story/implementation/UGA-IM-002/7');
		expect(storyHash('other', 'KEN-WS-001', 3)).toBe('#story/workshop/KEN-WS-001/3');
		expect(parseStoryHash('#story/implementation/UGA-IM-002/7')).toEqual({ type: 'implementation', code: 'UGA-IM-002', id: 7 });
		expect(parseStoryHash('#story/workshop/KEN%3Cscript%3E/1')).toBeNull();
		expect(parseStoryHash('#story/admin/KEN-WS-001/1')).toBeNull();
		expect(parseStoryHash('#pane-stories')).toBeNull();
	});

	it('finds anchors by occurrence across paragraphs and falls back to the first match', () => {
		const paras = ['the cat and the dog', 'the end'];
		expect(occurrenceAt(paras[0]!, 'the', 12)).toBe(2);
		expect(locateAnchor(paras, 'the', 3)).toEqual({ para: 1, start: 0, end: 3 });
		expect(locateAnchor(paras, 'the', 9)).toEqual({ para: 0, start: 0, end: 3 });
		expect(locateAnchor(paras, 'bird', 1)).toBeNull();
		expect(segmentText('the cat and the dog', [{ start: 4, end: 7, commentId: 1 }])).toEqual([{ text: 'the ' }, { text: 'cat', commentId: 1 }, { text: ' and the dog' }]);
	});

	it('marks a thread "on earlier text" only when its words are gone', () => {
		const st = STORY();
		expect(isDetached(st, COMMENT())).toBe(false);
		expect(isDetached(st, COMMENT({ quote: 'sixty people' }))).toBe(true);
		expect(isDetached(st, COMMENT({ fieldKey: 'story', quote: '' }))).toBe(false);
		expect(isDetached(st, COMMENT({ fieldKey: 'photo:11', quote: 'Evening' }))).toBe(false);
	});

	it('cover readiness needs a headline, a quote, a wide landscape photo and permission', () => {
		const ready = (over: Partial<Parameters<typeof coverReadiness>[0]>) =>
			coverReadiness({ title: 'T', quote: 'Q', photoWidth: 1600, photoHeight: 900, consent: 'yes', ...over }).filter((c) => !c.done).map((c) => c.key);
		expect(ready({})).toEqual([]);
		expect(ready({ photoWidth: 880, photoHeight: 495 })).toEqual(['photo']);
		expect(ready({ photoWidth: 1200, photoHeight: 1600 })).toEqual(['photo']);
		expect(ready({ consent: 'no', title: ' ' })).toEqual(['title', 'consent']);
		expect(ready({ consent: 'context' })).toEqual([]);
	});
});

describe('StoryReaderModal', () => {
	let legacy: ReturnType<typeof makeLegacy>;

	function mount(stories: ReaderStory[], parent: ReaderParent = PARENT, onClose = vi.fn()) {
		legacy = makeLegacy({ context: { email: 'nd@example.org' } });
		window.EEMTS_Legacy = legacy.bridge;
		window.EEMTS_UI = makeUi();
		const fetchFn = vi.fn(async () => ({ stories, parent }) as unknown as { stories?: Record<string, unknown>[]; parent?: Record<string, unknown> });
		render(<StoryReaderModal spec={{ type: 'workshop', code: 'KEN-WS-001', storyId: 5, fetchFn }} onClose={onClose} onShowStory={vi.fn()} onOpenOther={vi.fn()} />);
		return { onClose, fetchFn };
	}

	beforeEach(() => {
		__resetLegacyStoreForTests();
	});

	afterEach(() => {
		cleanup();
		__resetLegacyStoreForTests();
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
	});

	it('reads as an article: headline, pull quote, untranslated story text, no false glossary claim', async () => {
		const { onClose } = mount([STORY()]);
		const headline = await screen.findByRole('heading', { name: 'Revival in Nakuru' });
		expect(headline.getAttribute('translate')).toBe('no');
		expect(screen.getByRole('dialog').getAttribute('aria-labelledby')).toBe(headline.id);
		expect(screen.getByText('He changed my life').closest('blockquote')).not.toBeNull();
		expect(screen.getByText('By Sunday the church was full.').closest('[translate="no"]')).not.toBeNull();
		expect(screen.queryByText(/Glossary Verified/)).toBeNull();
		expect(screen.getByRole('button', { name: /Share story/ })).toBeTruthy();
		fireEvent.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Close' })[0]!);
		expect(onClose).toHaveBeenCalled();
	});

	it('shows the Drive folder and Sync only to editors of the nation', async () => {
		mount([STORY()]);
		await screen.findByRole('heading', { name: 'Revival in Nakuru' });
		expect(screen.queryByRole('link', { name: /Drive/ })).toBeNull();
		expect(screen.queryByRole('button', { name: /Sync from Drive/ })).toBeNull();
		cleanup();
		mount([STORY()], { ...PARENT, can_edit: true });
		await screen.findByRole('heading', { name: 'Revival in Nakuru' });
		expect(screen.getByRole('button', { name: /Sync from Drive/ })).toBeTruthy();
	});

	it('leaders above the nation read and share, but see no comments', async () => {
		mount([STORY({ can_comment: false, open_comments: 3 })]);
		await screen.findByRole('heading', { name: 'Revival in Nakuru' });
		expect(screen.queryByRole('button', { name: /Comments/ })).toBeNull();
		expect(legacy.bridge.apiFetch).not.toHaveBeenCalled();
	});

	it('the national team sees comments, highlighted in the text', async () => {
		mount([STORY({ can_comment: true, open_comments: 1 })]);
		vi.mocked(legacy.bridge.apiFetch).mockResolvedValue({ comments: [COMMENT()] });
		await screen.findByRole('heading', { name: 'Revival in Nakuru' });
		await waitFor(() => expect(vi.mocked(legacy.bridge.apiFetch).mock.calls.map((c) => c[0])).toContain('/stories/5/comments'));
		const mark = await waitFor(() => {
			const el = document.querySelector('mark.eemts-comment-mark');
			expect(el?.textContent).toBe('forty people');
			return el!;
		});
		expect(mark).toBeTruthy();
		const toggle = screen.getAllByRole('button', { name: /Comments · 1/ })[0]!;
		if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
		expect(await screen.findByText('Can we confirm the number?')).toBeTruthy();
	});

	it('offline, the composer says comments wait for a connection and cannot be sent', async () => {
		Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
		mount([STORY({ can_comment: true })]);
		await screen.findByRole('heading', { name: 'Revival in Nakuru' });
		const toggle = screen.getAllByRole('button', { name: /Comments · 0/ })[0]!;
		if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
		expect(await screen.findByText("You're offline. Comments can be written when you're back online.")).toBeTruthy();
		expect((screen.getByRole('button', { name: 'Comment' }) as HTMLButtonElement).disabled).toBe(true);
	});
});

describe('Lightbox', () => {
	afterEach(() => cleanup());

	it('moves with the arrow keys and closes on Escape without closing the reader beneath', () => {
		const onIndex = vi.fn();
		const onClose = vi.fn();
		const below = vi.fn();
		document.addEventListener('keydown', below);
		const items = [
			{ id: 1, url: '/m/1', mime_type: 'image/jpeg', photo_caption: 'One' },
			{ id: 2, url: '/m/2', mime_type: 'image/jpeg', photo_caption: 'Two' },
		];
		render(<Lightbox items={items} index={0} onIndex={onIndex} onClose={onClose} />);
		expect(screen.getByText('Photo 1 of 2')).toBeTruthy();
		act(() => {
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
		});
		expect(onIndex).toHaveBeenCalledWith(1);
		act(() => {
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		});
		expect(onClose).toHaveBeenCalled();
		expect(below.mock.calls.some(([e]) => (e as KeyboardEvent).key === 'Escape')).toBe(false);
		document.removeEventListener('keydown', below);
	});

	it('keeps the mobile/tablet story comments bar non-sticky in flow', () => {
		const { readFileSync } = require('node:fs') as typeof import('node:fs');
		const { resolve } = require('node:path') as typeof import('node:path');
		const css = readFileSync(resolve(__dirname, '..', 'src', 'styles.css'), 'utf8');
		expect(css).toMatch(/\.eemts-article-comments-bar \{[^}]*position:\s*static;/s);
	});
});
