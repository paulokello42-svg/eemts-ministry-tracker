/**
 * Standalone Field Story model, validation (draft vs publish), and local autosave helpers.
 */
import { MIN_STORY_WORDS, countWords, type StoryDraft, type StoryErrors } from './model';

export type StandaloneStoryCategory =
	| 'gospel_encounter'
	| 'church_transformation'
	| 'leader_testimony'
	| 'youth_impact'
	| 'community_outreach'
	| 'multiplication_ripple'
	| 'general';

export const STORY_CATEGORIES: ReadonlyArray<{ value: StandaloneStoryCategory; label: string }> = [
	{ value: 'gospel_encounter', label: 'Gospel Encounter' },
	{ value: 'church_transformation', label: 'Church Transformation' },
	{ value: 'leader_testimony', label: 'Leader Testimony' },
	{ value: 'youth_impact', label: 'Youth & Kids Impact' },
	{ value: 'community_outreach', label: 'Community Outreach' },
	{ value: 'multiplication_ripple', label: 'Multiplication Ripple' },
	{ value: 'general', label: 'General Ministry' },
];

export interface StandaloneStoryMeta {
	code?: string;
	storyId?: number;
	nation: string;
	zoneId: string;
	programId: string;
	storyCategory: StandaloneStoryCategory;
	storyDate: string;
	location: string;
	status: 'draft' | 'published';
}

export type StandaloneMetaErrors = Partial<Record<'nation' | 'storyDate' | 'caption', string>>;

export const STANDALONE_AUTOSAVE_KEY = 'eemts_standalone_story_draft_v1';

export function todayIsoDate(now: Date = new Date()): string {
	return now.toISOString().slice(0, 10);
}

export function validateStandaloneStory(
	meta: StandaloneStoryMeta,
	draft: StoryDraft,
	publishMode: 'draft' | 'published',
	existingImageCount = 0,
): { metaErrors: StandaloneMetaErrors; storyErrors: StoryErrors } {
	const metaErrors: StandaloneMetaErrors = {};
	const storyErrors: StoryErrors = {};

	if (!meta.nation.trim()) {
		metaErrors.nation = 'Choose a nation for this story.';
	}

	if (publishMode === 'draft') {
		const hasAnyContent = Boolean(
			draft.title.trim() ||
			draft.caption.trim() ||
			draft.quote.trim() ||
			draft.photos.length > 0 ||
			draft.videos.length > 0 ||
			existingImageCount > 0,
		);
		if (!hasAnyContent) {
			storyErrors.caption = 'Enter a title, narrative text, or attach media before saving a draft.';
		}
		return { metaErrors, storyErrors };
	}

	if (!meta.storyDate || !/^\d{4}-\d{2}-\d{2}$/.test(meta.storyDate)) {
		metaErrors.storyDate = 'Enter a valid story date.';
	}
	if (countWords(draft.caption) < MIN_STORY_WORDS) {
		storyErrors.caption = `Published stories require at least ${MIN_STORY_WORDS} words in your own voice.`;
	}
	if (draft.photos.length + existingImageCount < 1) {
		storyErrors.photos = 'Please upload at least one photo to publish this story.';
	}
	if (!draft.consent) {
		storyErrors.consent = 'Please select Yes, No, or Conditional for photo/video and name sharing.';
	} else if (draft.consent === 'context' && !draft.consentNotes.trim()) {
		storyErrors.consentNotes = 'Please describe the permission context.';
	}

	return { metaErrors, storyErrors };
}

export interface StandaloneAutosavePayload {
	savedAt: number;
	meta: StandaloneStoryMeta;
	story: {
		type: string;
		role: string;
		title: string;
		quote: string;
		beats: Record<string, string>;
		caption: string;
		consent: string;
		consentNotes: string;
	};
	customValues: Record<string, unknown>;
}

export function saveStandaloneAutosave(payload: StandaloneAutosavePayload): void {
	try {
		localStorage.setItem(STANDALONE_AUTOSAVE_KEY, JSON.stringify(payload));
	} catch {
		// ignore storage quota errors
	}
}

export function loadStandaloneAutosave(): StandaloneAutosavePayload | null {
	try {
		const raw = localStorage.getItem(STANDALONE_AUTOSAVE_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as StandaloneAutosavePayload | null;
		return parsed && parsed.meta && parsed.story ? parsed : null;
	} catch {
		return null;
	}
}

export function clearStandaloneAutosave(): void {
	try {
		localStorage.removeItem(STANDALONE_AUTOSAVE_KEY);
	} catch {
		// ignore storage errors
	}
}
