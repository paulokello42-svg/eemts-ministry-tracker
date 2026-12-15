/**
 * Loads and changes one story's review comments (6.11). Shared by the reader and the Studio so both
 * follow the same rules: nothing is fetched or written offline (comments are never queued), and every
 * write returns the story's fresh threads from the server.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch, apiPost } from '../legacy';
import type { CommentActions } from './CommentsPanel';
import { openThreadCount, type StoryComment } from './model';

const toast = (msg: string, tone: 'success' | 'danger' | 'warning' = 'success'): void => window.EEMTS_UI?.toast(msg, tone);
const errText = (err: unknown, fallback: string): string => (err instanceof Error && err.message ? err.message : fallback);

export function useOnline(): boolean {
	const [online, setOnline] = useState(() => navigator.onLine !== false);
	useEffect(() => {
		const on = () => setOnline(navigator.onLine !== false);
		window.addEventListener('online', on);
		window.addEventListener('offline', on);
		return () => {
			window.removeEventListener('online', on);
			window.removeEventListener('offline', on);
		};
	}, []);
	return online;
}

export interface StoryCommentsState {
	threads: StoryComment[];
	loading: boolean;
	error: string;
	loaded: boolean;
	busy: boolean;
	online: boolean;
	actions: CommentActions;
	reload: () => void;
}

/**
 * @param storyId  0 while there is no story.
 * @param enabled  false for people who may not comment: nothing is requested.
 * @param onCount  told the open-thread count after every load or change.
 */
export function useStoryComments(storyId: number, enabled: boolean, onCount?: (storyId: number, open: number) => void): StoryCommentsState {
	const online = useOnline();
	const cache = useRef<Record<number, StoryComment[]>>({});
	const [threads, setThreadsState] = useState<StoryComment[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState('');
	const [loaded, setLoaded] = useState(false);
	const [busy, setBusy] = useState(false);
	const countRef = useRef(onCount);
	countRef.current = onCount;

	const setThreads = useCallback((id: number, list: StoryComment[]) => {
		cache.current[id] = list;
		setThreadsState(list);
		setLoaded(true);
		countRef.current?.(id, openThreadCount(list));
	}, []);

	const load = useCallback(async () => {
		if (!enabled || storyId <= 0 || !navigator.onLine) return;
		setLoading(true);
		setError('');
		try {
			const res = await apiFetch<{ comments?: StoryComment[] }>(`/stories/${storyId}/comments`);
			setThreads(storyId, Array.isArray(res?.comments) ? res!.comments! : []);
		} catch (err) {
			setError(errText(err, 'Comments could not be loaded.'));
		} finally {
			setLoading(false);
		}
	}, [enabled, storyId, setThreads]);

	useEffect(() => {
		// Offline, the last loaded comments stay readable.
		const cached = cache.current[storyId];
		setThreadsState(cached ?? []);
		setLoaded(Boolean(cached));
		setError('');
		if (!cached) void load();
	}, [storyId, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

	useEffect(() => {
		if (online && enabled && storyId > 0 && !cache.current[storyId]) void load();
	}, [online]); // eslint-disable-line react-hooks/exhaustive-deps

	const mutate = async (path: string, body: Record<string, unknown>, okMsg: string): Promise<boolean> => {
		if (!navigator.onLine) {
			toast("You're offline. Comments can be written when you're back online.", 'warning');
			return false;
		}
		const id = storyId;
		setBusy(true);
		try {
			const res = await apiPost<{ comments?: StoryComment[] }>(path, body);
			if (Array.isArray(res?.comments)) setThreads(id, res!.comments!);
			if (okMsg) toast(okMsg);
			return true;
		} catch (err) {
			toast(errText(err, 'The comment could not be saved.'), 'danger');
			return false;
		} finally {
			setBusy(false);
		}
	};

	const actions: CommentActions = {
		create: (text, anchor, parentId) =>
			mutate(
				`/stories/${storyId}/comments`,
				parentId > 0 ? { body: text, parentId } : anchor ? { body: text, fieldKey: anchor.fieldKey, quote: anchor.quote, quoteOccurrence: anchor.occurrence } : { body: text, fieldKey: 'story' },
				'',
			),
		resolve: (id, resolved) => mutate(`/stories/comments/${id}/resolve`, { resolved }, resolved ? 'Comment resolved.' : 'Comment reopened.'),
		edit: (id, text) => mutate(`/stories/comments/${id}/edit`, { body: text }, ''),
		remove: async (id) => {
			const ask = window.EEMTS_UI?.confirmDialog;
			const ok = ask ? await ask('Delete comment', 'Delete this comment?', 'Delete', true) : true;
			return ok ? mutate(`/stories/comments/${id}/delete`, {}, 'Comment deleted.') : false;
		},
	};

	return { threads, loading, error, loaded, busy, online, actions, reload: () => void load() };
}
