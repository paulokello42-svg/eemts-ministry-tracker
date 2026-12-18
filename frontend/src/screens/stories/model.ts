/**
 * Stories wall rules, ported 1:1 from renderStoriesWall() in assets/js/governance-hub.js
 * (filters, search, sort, facets, badges, paging).
 */
import { fmtDate } from '../../i18n';
import type { GovernanceScope, GovernanceStory, StoryKind } from '../../governance';

export type MediaFilter = 'all' | 'photo' | 'video' | 'quote';
export type ConsentFilter = 'all' | 'yes' | 'conditional' | 'no';
export type StorySort = 'newest' | 'featured' | 'nation' | 'program';

export interface StoryFilters {
	kind: StoryKind;
	/** Nation name or 'ALL'. */
	nation: string;
	/** Program id or 0 for all. */
	programId: number;
	media: MediaFilter;
	consent: ConsentFilter;
	sort: StorySort;
	search: string;
}

export const DEFAULT_FILTERS: StoryFilters = { kind: 'all', nation: 'ALL', programId: 0, media: 'all', consent: 'all', sort: 'newest', search: '' };

/** Stories shown per page; "Show More" adds another page. */
export const PAGE_SIZE = 24;

const str = (v: unknown): string => (v == null ? '' : String(v));

export function isVideoCover(st: GovernanceStory): boolean {
	return str(st.coverMime).indexOf('video/') === 0 || /\.(mp4|mov|webm)(\?|$)/i.test(str(st.coverUrl));
}

export function filterStories(stories: GovernanceStory[], f: StoryFilters): GovernanceStory[] {
	const sq = f.search.trim().toLowerCase();
	const progFilter = Number(f.programId || 0);
	let out = stories
		.filter((s) => {
			if (f.kind === 'workshop') return s.recordType === 'workshop';
			if (f.kind === 'implementation') return s.recordType === 'implementation';
			if (f.kind === 'standalone') return s.recordType === 'standalone';
			if (f.kind === 'featured') return Boolean(s.isFeatured);
			return true;
		})
		.filter((s) => {
			if (f.nation !== 'ALL' && str(s.nationName) !== f.nation) return false;
			if (progFilter > 0 && Number(s.programId || 0) !== progFilter) return false;
			if (f.consent === 'conditional' ? !isConditionalConsent(s.consentStatus) : f.consent !== 'all' && s.consentStatus !== f.consent) return false;
			const isVid = isVideoCover(s);
			if (f.media === 'photo') return Boolean(s.coverUrl) && !isVid;
			if (f.media === 'video') return Boolean(s.coverUrl) && isVid;
			if (f.media === 'quote') return Boolean(str(s.directQuote).trim());
			return true;
		})
		.filter((s) => {
			if (!sq) return true;
			const hay = [s.storyTitle, s.nationName, s.programName, s.hostChurch, s.recordCode, s.directQuote, s.captionText].map(str).join(' ').toLowerCase();
			return hay.includes(sq);
		});

	if (f.sort === 'nation') {
		out = [...out].sort((a, b) => str(a.nationName).localeCompare(str(b.nationName)));
	} else if (f.sort === 'program') {
		out = [...out].sort((a, b) => str(a.programName).localeCompare(str(b.programName)));
	} else if (f.sort === 'featured') {
		out = [...out].sort((a, b) => {
			if (Boolean(a.isFeatured) !== Boolean(b.isFeatured)) return a.isFeatured ? -1 : 1;
			return str(b.createdAt).localeCompare(str(a.createdAt));
		});
	}
	return out;
}

/** Nation and program choices, from all stories of the scope (not just the filtered ones). */
export function storyFacets(stories: GovernanceStory[]): { nations: string[]; programs: Array<{ id: number; name: string }> } {
	const nations = new Set<string>();
	const programs: Record<number, string> = {};
	stories.forEach((s) => {
		if (s.nationName) nations.add(str(s.nationName));
		const pid = Number(s.programId || 0);
		if (pid > 0 && s.programName) programs[pid] = str(s.programName);
	});
	return {
		nations: [...nations].sort(),
		// Integer keys enumerate in ascending order, as in the legacy Object.keys() loop.
		programs: Object.keys(programs).map((id) => ({ id: Number(id), name: programs[Number(id)]! })),
	};
}

export function hasActiveFilters(f: StoryFilters): boolean {
	return Boolean(f.search.trim()) || f.nation !== 'ALL' || f.programId > 0 || f.media !== 'all' || f.consent !== 'all' || f.kind !== 'all';
}

export function typeBadge(st: GovernanceStory): { cls: string; label: string } {
	if (st.recordType === 'standalone') return { cls: 'eemts-badge-gold', label: 'Field Story' };
	return st.recordType === 'workshop' ? { cls: 'eemts-badge-blue', label: 'Workshop Story' } : { cls: 'eemts-badge-green-soft', label: 'Implementation Story' };
}

/** Story forms and the database store conditional consent as 'context'; older payloads used 'conditional'. */
export function isConditionalConsent(status: unknown): boolean {
	return status === 'context' || status === 'conditional';
}

export function consentBadge(st: GovernanceStory): { cls: string; label: string } {
	if (st.consentStatus === 'no') return { cls: 'eemts-badge-red', label: 'Internal Only' };
	if (isConditionalConsent(st.consentStatus)) return { cls: 'eemts-badge-gold', label: 'Conditional' };
	return { cls: 'eemts-badge-green-soft', label: 'Consent Granted' };
}

/** "Mar 4, 2026" for a YYYY-MM-DD story date (local calendar date), else the raw value. */
export function fmtStoryDate(dateStr: unknown): string {
	const raw = str(dateStr);
	if (!raw) return '';
	const parts = raw.slice(0, 10).split('-');
	if (parts.length !== 3) return raw;
	const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
	return Number.isNaN(dt.getTime()) ? raw : fmtDate(dt, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function excerpt(text: unknown, max = 210): string {
	const t = str(text);
	return t.length > max ? `${t.slice(0, max)}...` : t;
}

/** The wall title: the nation filter, else the scope name, else 'Global'. */
export function wallTitle(scope: Pick<GovernanceScope, 'displayName'>, nationFilter: string): string {
	if (nationFilter !== 'ALL' && nationFilter) return nationFilter;
	const name = str(scope.displayName).trim();
	return name || 'Global';
}

// ---- 6.11 magazine index (STORIES_MAGAZINE_SPEC §3) -------------------------------------------

/** Filters behind the Filters button (kind and search have their own controls). */
export function activeFilterCount(f: StoryFilters): number {
	return [f.nation !== 'ALL', f.programId > 0, f.media !== 'all', f.consent !== 'all'].filter(Boolean).length;
}

export function hasStoryMedia(st: GovernanceStory): boolean {
	if (Boolean(st.coverUrl) || Boolean(st.posterUrl)) return true;
	const media = (st as { media?: unknown }).media;
	return Array.isArray(media) && media.length > 0;
}

/**
 * Up to `limit` distinct cover stories: excludes `consentStatus === 'no'` whenever at least one
 * non-'no' story exists in scope (only falling back to 'no' if zero non-'no' stories exist).
 * Prioritizes server-picked covers and media-bearing stories, then fills remaining slots with
 * highest-priority eligible stories. Falls back cleanly to 1 cover if only 1 eligible story exists.
 */
export function pickCovers(
	stories: GovernanceStory[],
	covers?: Array<{ id: number; photo: boolean }>,
	fallbackCover?: { id: number; photo: boolean },
	limit = 2,
): Array<{ story: GovernanceStory; photo: boolean }> {
	if (!stories.length || limit <= 0) return [];
	const byPriority = (a: GovernanceStory, b: GovernanceStory): number => {
		const featDiff = Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
		if (featDiff !== 0) return featDiff;
		return str(b.createdAt || b.storyDate).localeCompare(str(a.createdAt || a.storyDate));
	};
	const nonPrivate = stories.filter((s) => s.consentStatus !== 'no');
	const pool = nonPrivate.length > 0 ? nonPrivate : stories;
	const targetCount = Math.min(limit, pool.length);
	const seeds = covers && covers.length > 0 ? covers : fallbackCover ? [fallbackCover] : [];

	const chosenIds = new Set<string>();
	const result: Array<{ story: GovernanceStory; photo: boolean }> = [];
	const withMedia = pool.filter(hasStoryMedia);

	if (withMedia.length > 0) {
		for (const c of seeds) {
			if (result.length >= targetCount) break;
			if (!c || Number(c.id) <= 0) continue;
			const st = pool.find((s) => Number(s.id) === Number(c.id));
			if (st && hasStoryMedia(st) && !chosenIds.has(String(st.id))) {
				chosenIds.add(String(st.id));
				result.push({ story: st, photo: true });
			}
		}
		for (const st of [...withMedia].sort(byPriority)) {
			if (result.length >= targetCount) break;
			if (!chosenIds.has(String(st.id))) {
				chosenIds.add(String(st.id));
				result.push({ story: st, photo: true });
			}
		}
		for (const c of seeds) {
			if (result.length >= targetCount) break;
			if (!c || Number(c.id) <= 0) continue;
			const st = pool.find((s) => Number(s.id) === Number(c.id));
			if (st && !chosenIds.has(String(st.id))) {
				chosenIds.add(String(st.id));
				result.push({ story: st, photo: false });
			}
		}
		for (const st of [...pool].sort(byPriority)) {
			if (result.length >= targetCount) break;
			if (!chosenIds.has(String(st.id))) {
				chosenIds.add(String(st.id));
				result.push({ story: st, photo: false });
			}
		}
		return result;
	}

	for (const c of seeds) {
		if (result.length >= targetCount) break;
		if (!c || Number(c.id) <= 0) continue;
		const st = pool.find((s) => Number(s.id) === Number(c.id));
		if (st && !chosenIds.has(String(st.id))) {
			chosenIds.add(String(st.id));
			result.push({ story: st, photo: false });
		}
	}
	for (const st of [...pool].sort(byPriority)) {
		if (result.length >= targetCount) break;
		if (!chosenIds.has(String(st.id))) {
			chosenIds.add(String(st.id));
			result.push({ story: st, photo: false });
		}
	}
	return result;
}

/**
 * The cover story: prefers photo/media-bearing stories (highest-priority featured/recent story
 * with media, respecting the server's pick when it has media), and falls back cleanly when no
 * story has media.
 */
export function pickCover(stories: GovernanceStory[], cover: { id: number; photo: boolean } | undefined): { story: GovernanceStory; photo: boolean } | null {
	if (!stories.length) return null;
	const byPriority = (a: GovernanceStory, b: GovernanceStory): number => {
		const featDiff = Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
		if (featDiff !== 0) return featDiff;
		return str(b.createdAt || b.storyDate).localeCompare(str(a.createdAt || a.storyDate));
	};
	const picked = cover && cover.id > 0 ? stories.find((s) => Number(s.id) === Number(cover.id)) : undefined;
	const withMedia = stories.filter(hasStoryMedia);
	if (withMedia.length > 0) {
		if (picked && hasStoryMedia(picked)) return { story: picked, photo: true };
		const bestMedia = [...withMedia].sort(byPriority)[0]!;
		return { story: bestMedia, photo: true };
	}
	if (picked) return { story: picked, photo: false };
	const fallback = [...stories].sort(byPriority)[0]!;
	return { story: fallback, photo: false };
}

/** One line under a title: the quote if there is one, else the excerpt, never both. */
export function standfirst(st: GovernanceStory, max = 160): string {
	const quote = str(st.directQuote).trim();
	if (quote) return `“${quote}”`;
	return excerpt(str(st.captionText).trim(), max);
}

/** Only labels that change what people may do with a story ("Consent granted" is the norm). */
export function permissionLabel(st: GovernanceStory): string {
	if (st.consentStatus === 'no') return 'Internal only';
	if (isConditionalConsent(st.consentStatus)) return 'Conditional';
	return '';
}

/** "128 stories · latest Mar 4, 2026" */
export function mastheadLine(stories: GovernanceStory[], shown: number): string {
	const total = stories.length;
	const latest = stories.reduce((m, s) => (str(s.storyDate) > m ? str(s.storyDate) : m), '');
	const count = shown === total ? `${total.toLocaleString()} ${total === 1 ? 'story' : 'stories'}` : `${shown.toLocaleString()} of ${total.toLocaleString()} stories`;
	return latest ? `${count} · latest ${fmtStoryDate(latest)}` : count;
}
