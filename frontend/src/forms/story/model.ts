/**
 * The inline "first story" a record form requires before completion, ported 1:1 from modals.js
 * (resetInlineStoryFields / validateAndCollectInlineStory). Shared by the Workshop and
 * Implementation forms.
 */

export const MIN_STORY_WORDS = 60;
/** Photos (after compression) plus videos, per story. */
export const MAX_MEDIA_BYTES = 40 * 1024 * 1024;

export type ConsentChoice = '' | 'yes' | 'no' | 'context';

export interface StoryDraft {
	type: string;
	role: string;
	title: string;
	quote: string;
	/** Guided beat answers by beat key. */
	beats: Record<string, string>;
	caption: string;
	photos: File[];
	videos: File[];
	consent: ConsentChoice;
	consentNotes: string;
}

export type StoryErrors = Partial<Record<'caption' | 'photos' | 'consent' | 'consentNotes' | 'media', string>>;

export const emptyStory = (type = '', role = ''): StoryDraft => ({
	type,
	role,
	title: '',
	quote: '',
	beats: {},
	caption: '',
	photos: [],
	videos: [],
	consent: '',
	consentNotes: '',
});

export function countWords(text: string): number {
	const cleaned = String(text || '').trim();
	return cleaned ? cleaned.split(/\s+/).length : 0;
}

/** Field-level versions of the legacy toasts, in the same order of checks. */
export function validateStory(d: StoryDraft, labelWord: string): StoryErrors {
	const errors: StoryErrors = {};
	if (countWords(d.caption) < MIN_STORY_WORDS) errors.caption = `Story required before ${labelWord}: please share at least ${MIN_STORY_WORDS} words in your own voice.`;
	if (!d.photos.length) errors.photos = `Photo required before ${labelWord}: please upload at least 1 photo.`;
	if (!d.consent) errors.consent = 'Please select Yes, No, or Conditional for photo/video and name sharing.';
	else if (d.consent === 'context' && !d.consentNotes.trim()) errors.consentNotes = 'Please describe the permission context.';
	return errors;
}

/** Beat answers in beat order; the multiplication chain is the gen* beats. */
export function beatAnswers(arch: EemtsStoryArchetype, beats: Record<string, string>): { beats: Record<string, unknown>; chain: string[] } {
	const out: Record<string, unknown> = {};
	const chain: string[] = [];
	for (const b of arch.beats) {
		const v = String(beats[b.key] ?? '').trim();
		out[b.key] = v;
		if (b.key.startsWith('gen')) chain.push(v);
	}
	return { beats: out, chain };
}

/** "Weave into Story": the non-empty beat answers as paragraphs, or '' when none. */
export function weaveBeats(arch: EemtsStoryArchetype, beats: Record<string, string>): string {
	return arch.beats
		.map((b) => String(beats[b.key] ?? '').trim())
		.filter(Boolean)
		.join('\n\n');
}

export type Compress = (file: File, maxDim?: number, quality?: number) => Promise<EemtsEncodedFile>;

/**
 * Compresses photos (first one is the cover) then encodes videos, enforcing the 40 MB total.
 * Returns the files, or an error message.
 */
export async function encodeStoryMedia(d: StoryDraft, compress: Compress, onProgress: (label: string) => void): Promise<{ files: EemtsEncodedFile[] } | { error: string }> {
	const files: EemtsEncodedFile[] = [];
	for (let i = 0; i < d.photos.length; i++) {
		onProgress(`Compressing photo ${i + 1} of ${d.photos.length}...`);
		const enc = await compress(d.photos[i]!, 1080, 0.8);
		files.push({ ...enc, is_cover: i === 0 });
	}
	onProgress('Saving Record...');
	let total = files.reduce((s, f) => s + Number(f.size || 0), 0);
	if (total > MAX_MEDIA_BYTES) return { error: 'Total uploaded media exceeds the 40 MB limit.' };
	for (const v of d.videos) {
		total += v.size || 0;
		if (total > MAX_MEDIA_BYTES) return { error: 'Total uploaded media exceeds the 40 MB limit.' };
		files.push(await compress(v));
	}
	return { files };
}

/** The story bundle POSTed with the record (same fields as the legacy form). */
export function storyBundle(d: StoryDraft, arch: EemtsStoryArchetype, files: EemtsEncodedFile[]): Record<string, unknown> {
	const { beats, chain } = beatAnswers(arch, d.beats);
	const isMult = d.type === 'spiritual_multiplication';
	if (isMult) beats.chain = chain;
	return {
		story_number: 1,
		story_type: d.type,
		subject_role: d.role,
		story_title: d.title.trim(),
		direct_quote: d.quote.trim(),
		multiplication_depth: isMult ? chain.filter(Boolean).length : 0,
		structured_beats: beats,
		caption: d.caption.trim(),
		checklist: arch.beats.map((b) => b.placeholder || ''),
		consent_status: d.consent,
		consent_notes: d.consentNotes.trim(),
		safeguarding_confirmed: true,
		files,
	};
}

export const storyDirty = (d: StoryDraft): boolean =>
	Boolean(d.title || d.quote || d.caption || d.photos.length || d.videos.length || d.consent || d.consentNotes || Object.values(d.beats).some(Boolean));
