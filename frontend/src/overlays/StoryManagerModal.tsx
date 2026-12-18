/**
 * EE Story Studio: adding and editing a record's stories. Reading happens in StoryReaderModal (6.11).
 * Replaces legacy Bootstrap #eemtsStoryModal + openStoryManager() in stories.js.
 * Reuses archetypes, subject roles, vitality evaluator and voice dictation from window.EEMTS_Stories.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Icon } from '../components/Icon';
import { focusFirstInvalid } from '../forms/common';
import { countWords, weaveBeats, type ConsentChoice } from '../forms/story/model';
import { fmt, tr, useLocaleVersion } from '../i18n';
import { apiFetch } from '../legacy';
import { CommentsPanel } from '../stories/CommentsPanel';
import { StoryArticle } from '../stories/StoryArticle';
import { coverReadiness, isDetached, type ReaderStory } from '../stories/model';
import { useStoryComments } from '../stories/useStoryComments';
import { Alert, Button, FieldError, Label, Modal, controlClass } from '../ui';

interface StoryMedia {
	id?: number;
	url?: string;
	name?: string;
	mime_type?: string;
	photo_caption?: string;
	is_cover?: number | boolean;
}

interface LoadedStory {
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
	media_files?: StoryMedia[];
	can_comment?: boolean;
	open_comments?: number;
}

interface ParentMeta {
	program_category?: string;
	program_name?: string;
	nation?: string;
	host?: string;
}

interface EditableStoryState {
	story_title: string;
	direct_quote: string;
	caption: string;
	consent_status: string;
	consent_notes: string;
}

interface SelectedPhoto {
	file: File;
	url: string;
	caption: string;
	isCover: boolean;
}

type WizardErrors = Partial<Record<'caption' | 'photos' | 'videos' | 'consent' | 'consentNotes', string>>;
type EditStoryErrors = Partial<Record<'caption' | 'consentNotes', string>>;

const FALLBACK_ARCH: EemtsStoryArchetype = { key: 'general', title: 'Field Story', beats: [] };

function formatMb(bytes: number): string {
	return (bytes / (1024 * 1024)).toFixed(2);
}

function ConsentBadge({ status }: { status?: string }) {
	if (status === 'no') return <span className="eemts-badge-red">{tr('Private / Internal Only')}</span>;
	if (status === 'context') return <span className="eemts-badge-gold">{tr('Conditional Permission')}</span>;
	return <span className="eemts-badge-green-soft">{tr('Permission Granted')}</span>;
}

/** 6.11 (STORIES_MAGAZINE_SPEC §5.3): authors answer review comments where they fix the story. */
function StudioComments({ story, id }: { story: LoadedStory; id: string }) {
	const c = useStoryComments(story.story_id, true);
	const detached = useMemo(() => new Set(c.threads.filter((t) => isDetached(story as ReaderStory, t)).map((t) => t.id)), [c.threads, story]);
	return (
		<div id={id} className="eemts-card tw-p-4 tw-mb-2 eemts-studio-comments">
			<CommentsPanel
				threads={c.threads}
				loading={c.loading}
				error={c.error}
				online={c.online}
				busy={c.busy}
				anchor={null}
				activeId={null}
				detached={detached}
				actions={c.actions}
				onClearAnchor={() => {}}
				onFocusThread={() => {}}
				onRetry={c.reload}
				selectable={false}
			/>
		</div>
	);
}

export function StoryManagerModal({ spec, onClose }: { spec: EemtsStoryManagerSpec | null; onClose: () => void }) {
	useLocaleVersion();
	const open = Boolean(spec);
	const recordType = spec?.type === 'implementation' ? 'implementation' : 'workshop';
	const code = spec?.code ?? '';
	const canEdit = spec?.canEdit !== false;
	const minWords = Number(spec?.storyConfig?.min_words ?? 60);
	const maxMb = Number(spec?.storyConfig?.max_mb ?? 40);

	const [loading, setLoading] = useState(false);
	const [loadError, setLoadError] = useState('');
	const [loadedStories, setLoadedStories] = useState<LoadedStory[]>([]);
	const [parentMeta, setParentMeta] = useState<ParentMeta>({});
	const [syncingDrive, setSyncingDrive] = useState(false);

	// Existing story inline edits
	const [openEditorIdx, setOpenEditorIdx] = useState<number | null>(null);
	const [edits, setEdits] = useState<Record<number, EditableStoryState>>({});

	// New story wizard state
	const [wizardOpen, setWizardOpen] = useState(false);
	// 6.11.1: while a new story is being written, the submitted stories fold to one-line rows.
	const [showListWhileWriting, setShowListWhileWriting] = useState(false);
	const wizardRef = useRef<HTMLDivElement>(null);
	const wizardOpenedByUser = useRef(false);
	const [step, setStep] = useState<1 | 2 | 3>(1);
	const [archKey, setArchKey] = useState('');
	const [subjectRole, setSubjectRole] = useState('');
	const [titleInput, setTitleInput] = useState('');
	const [beats, setBeats] = useState<Record<string, string>>({});
	const [quoteInput, setQuoteInput] = useState('');
	const [captionInput, setCaptionInput] = useState('');
	const [captionEditedManually, setCaptionEditedManually] = useState(false);
	const [showExample, setShowExample] = useState(false);
	const [freeWrite, setFreeWrite] = useState(false);
	const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
	const [videos, setVideos] = useState<File[]>([]);
	const [consent, setConsent] = useState<ConsentChoice>('');
	const [consentNotes, setConsentNotes] = useState('');
	const [wizardErrors, setWizardErrors] = useState<WizardErrors>({});
	const [editErrors, setEditErrors] = useState<Record<number, EditStoryErrors>>({});
	const [saving, setSaving] = useState(false);
	const [saveLabel, setSaveLabel] = useState('Save Story');

	const quoteMicRef = useRef<HTMLButtonElement>(null);
	const captionMicRef = useRef<HTMLButtonElement>(null);
	const quoteValRef = useRef(quoteInput);
	quoteValRef.current = quoteInput;
	const captionValRef = useRef(captionInput);
	captionValRef.current = captionInput;
	const photosRef = useRef<SelectedPhoto[]>([]);
	photosRef.current = photos;
	const draftTimerRef = useRef<number | null>(null);

	const uid = useId();
	const storiesApi = window.EEMTS_Stories;
	const archetypes = useMemo(() => storiesApi?.getArchetypes(recordType) ?? [FALLBACK_ARCH], [storiesApi, recordType]);
	const subjectRoles = useMemo(
		() => storiesApi?.getSubjectRoles(parentMeta.program_category || 'adult', recordType) ?? [{ key: 'trainee', label: tr('Trainee') }],
		[storiesApi, parentMeta.program_category, recordType],
	);
	const activeArch = useMemo(
		() => archetypes.find((a) => a.key === archKey) ?? archetypes[0] ?? FALLBACK_ARCH,
		[archetypes, archKey],
	);
	const nextStoryNum = useMemo(
		() => loadedStories.reduce((acc, s) => Math.max(acc, Number(s.story_number) || 0), 0) + 1,
		[loadedStories],
	);

	const draftKey = `story_draft:${recordType}:${code}`;

	const revokePhotos = useCallback((list: SelectedPhoto[]) => {
		list.forEach((p) => {
			try {
				URL.revokeObjectURL(p.url);
			} catch {
				/* ignore */
			}
		});
	}, []);

	const fetchStories = useCallback(async () => {
		if (!spec) return;
		setLoading(true);
		setLoadError('');
		try {
			const res = spec.fetchFn
				? await spec.fetchFn(recordType, code)
				: await apiFetch<{ stories?: LoadedStory[]; parent?: ParentMeta }>(`/stories/${recordType}/${encodeURIComponent(code)}`);
			const list = Array.isArray(res?.stories) ? (res.stories as LoadedStory[]) : [];
			const meta = (res?.parent as ParentMeta | undefined) ?? { program_category: 'adult', program_name: '', nation: '', host: '' };
			setLoadedStories(list);
			setParentMeta(meta);

			const seededEdits: Record<number, EditableStoryState> = {};
			list.forEach((st) => {
				seededEdits[st.story_id] = {
					story_title: st.story_title || '',
					direct_quote: st.direct_quote || '',
					caption: st.caption || '',
					consent_status: ['yes', 'no', 'context'].includes(String(st.consent_status || '')) ? String(st.consent_status) : 'yes',
					consent_notes: st.consent_notes || '',
				};
			});
			setEdits(seededEdits);
			setWizardOpen(canEdit && list.length === 0);
			setOpenEditorIdx(null);

			// Restore offline draft if present
			if (canEdit && window.EEMTS_Offline?.loadStoryDraft) {
				const saved = await window.EEMTS_Offline.loadStoryDraft(draftKey).catch(() => null);
				if (saved && typeof saved === 'object') {
					if (typeof saved.archetype === 'string' && saved.archetype) setArchKey(saved.archetype);
					if (typeof saved.role === 'string' && saved.role) setSubjectRole(saved.role);
					if (typeof saved.title === 'string') setTitleInput(saved.title);
					if (typeof saved.quote === 'string') setQuoteInput(saved.quote);
					if (typeof saved.caption === 'string') setCaptionInput(saved.caption);
					if (saved.beats && typeof saved.beats === 'object') setBeats(saved.beats as Record<string, string>);
					if (saved.consent === 'yes' || saved.consent === 'no' || saved.consent === 'context') setConsent(saved.consent);
					if (typeof saved.consentNotes === 'string') setConsentNotes(saved.consentNotes);
				}
			}
		} catch (err) {
			setLoadError(err instanceof Error && err.message ? err.message : tr('Unable to load stories.'));
		} finally {
			setLoading(false);
		}
	}, [spec, recordType, code, canEdit, draftKey]);

	useEffect(() => {
		if (!spec) {
			revokePhotos(photosRef.current);
			setPhotos([]);
			setVideos([]);
			return;
		}
		setStep(1);
		setArchKey(archetypes[0]?.key ?? '');
		setSubjectRole(subjectRoles[0]?.key ?? '');
		setTitleInput('');
		setBeats({});
		setQuoteInput('');
		setCaptionInput('');
		setCaptionEditedManually(false);
		setShowExample(false);
		setFreeWrite(false);
		setConsent('');
		setConsentNotes('');
		setWizardErrors({});
		setEditErrors({});
		revokePhotos(photosRef.current);
		setPhotos([]);
		setVideos([]);
		void fetchStories();
	}, [spec]); // eslint-disable-line react-hooks/exhaustive-deps

	// Auto-save offline story draft (debounced 500ms) while editing wizard.
	useEffect(() => {
		if (!open || !canEdit || !wizardOpen || !window.EEMTS_Offline?.saveStoryDraft) return;
		if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
		draftTimerRef.current = window.setTimeout(() => {
			void window.EEMTS_Offline?.saveStoryDraft?.(draftKey, {
				archetype: archKey,
				role: subjectRole,
				title: titleInput,
				quote: quoteInput,
				caption: captionInput,
				beats,
				consent,
				consentNotes,
			});
		}, 500);
		return () => {
			if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
		};
	}, [open, canEdit, wizardOpen, draftKey, archKey, subjectRole, titleInput, quoteInput, captionInput, beats, consent, consentNotes]);

	const handleBeatChange = (key: string, val: string) => {
		const next = { ...beats, [key]: val };
		setBeats(next);
		if (!captionEditedManually) {
			const woven = weaveBeats(activeArch, next);
			if (woven) {
				setCaptionInput(woven);
				setWizardErrors((prev) => (prev.caption ? { ...prev, caption: undefined } : prev));
			}
		}
	};

	const handlePhotoSelect = (e: ChangeEvent<HTMLInputElement>) => {
		const picked = Array.from(e.target.files || []);
		revokePhotos(photos);
		const mapped: SelectedPhoto[] = picked.map((f, idx) => ({
			file: f,
			url: typeof URL.createObjectURL === 'function' ? URL.createObjectURL(f) : '',
			caption: '',
			isCover: idx === 0,
		}));
		setPhotos(mapped);
		setWizardErrors((prev) => (prev.photos ? { ...prev, photos: undefined } : prev));
	};

	const handleSyncDrive = async () => {
		setSyncingDrive(true);
		try {
			const res = await apiFetch<{ message?: string; importedMedia?: number }>(
				`/stories/${recordType}/${encodeURIComponent(code)}/sync-drive`,
				{ method: 'POST' },
			);
			window.EEMTS_UI?.toast(
				res?.message || tr('Synced {count} media file(s) from Google Drive.').replace('{count}', fmt(Number(res?.importedMedia || 0))),
				'success',
			);
			spec?.onSaved?.();
			await fetchStories();
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : tr('Drive sync failed.'), 'danger');
		} finally {
			setSyncingDrive(false);
		}
	};

	const handleDeleteMedia = async (storyId: number, mediaId: number) => {
		const ask = window.EEMTS_UI?.confirmDialog;
		const ok = ask ? await ask(tr('Delete Media'), tr('Remove this photo/video from the story?'), tr('Delete'), true) : true;
		if (!ok) return;
		try {
			if (spec?.deleteMediaFn) await spec.deleteMediaFn(mediaId);
			else await apiFetch(`/stories/media/${mediaId}`, { method: 'DELETE' });
			setLoadedStories((prev) =>
				prev.map((s) =>
					s.story_id === storyId ? { ...s, media_files: (s.media_files || []).filter((m) => Number(m.id) !== mediaId) } : s,
				),
			);
			window.EEMTS_UI?.toast(tr('Media removed.'), 'success');
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : tr('Unable to delete media.'), 'danger');
		}
	};

	useEffect(() => {
		if (!wizardOpen || !wizardOpenedByUser.current) return;
		const el = wizardRef.current;
		if (el && typeof el.scrollIntoView === 'function') {
			const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
			el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
		}
	}, [wizardOpen, step]);

	// Existing stories count as changed only when an edit differs from what was loaded.
	const editsChanged = loadedStories.some((st) => {
		const ed = edits[st.story_id];
		if (!ed) return false;
		return (
			ed.story_title !== (st.story_title || '') ||
			ed.direct_quote !== (st.direct_quote || '') ||
			ed.caption !== (st.caption || '') ||
			ed.consent_notes !== (st.consent_notes || '') ||
			ed.consent_status !== (['yes', 'no', 'context'].includes(String(st.consent_status || '')) ? String(st.consent_status) : 'yes')
		);
	});

	const openWizard = () => {
		wizardOpenedByUser.current = true;
		setShowListWhileWriting(false);
		setWizardOpen(true);
	};
	const goToStep = (next: 1 | 2 | 3) => {
		wizardOpenedByUser.current = true;
		setStep(next);
	};

	const validateStep = (targetStep: number): boolean => {
		if (targetStep === 2) {
			const txt = captionInput.trim();
			if (!txt || countWords(txt) < minWords) {
				setWizardErrors((prev) => ({
					...prev,
					caption: tr('Please share at least {minWords} words in your own voice before moving on.').replace('{minWords}', fmt(minWords)),
				}));
				if (step !== 2) setStep(2);
				focusFirstInvalid();
				return false;
			}
			setWizardErrors((prev) => (prev.caption ? { ...prev, caption: undefined } : prev));
		}
		if (targetStep === 3) {
			const nextErrs: WizardErrors = {};
			if (photos.length === 0) {
				nextErrs.photos = tr('Please upload at least 1 photo for this story.');
			}
			if (!consent) {
				nextErrs.consent = tr('Please select Yes, No, or Conditional for photo/video and name sharing.');
			} else if (consent === 'context' && !consentNotes.trim()) {
				nextErrs.consentNotes = tr('Please enter the permission context before saving.');
			}
			if (nextErrs.photos || nextErrs.consent || nextErrs.consentNotes) {
				setWizardErrors((prev) => ({ ...prev, ...nextErrs }));
				if (step !== 3) setStep(3);
				focusFirstInvalid();
				return false;
			}
			setWizardErrors((prev) => ({ ...prev, photos: undefined, consent: undefined, consentNotes: undefined }));
		}
		return true;
	};

	const handleSave = async () => {
		if (!spec) return;
		const bundles: Array<Record<string, unknown>> = [];
		const nextEditErrs: Record<number, EditStoryErrors> = {};
		let firstInvalidIdx: number | null = null;

		// 1. Existing story updates (saved stories already on file do not force photo re-upload)
		loadedStories.forEach((st, idx) => {
			const ed = edits[st.story_id] ?? {
				story_title: st.story_title || '',
				direct_quote: st.direct_quote || '',
				caption: st.caption || '',
				consent_status: st.consent_status || 'yes',
				consent_notes: st.consent_notes || '',
			};
			const stErr: EditStoryErrors = {};
			if (!ed.caption.trim()) {
				stErr.caption = tr('Story testimony cannot be empty.');
			}
			if (ed.consent_status === 'context' && !ed.consent_notes.trim()) {
				stErr.consentNotes = tr('Please enter permission context notes when Conditional is selected.');
			}
			if (stErr.caption || stErr.consentNotes) {
				nextEditErrs[st.story_id] = stErr;
				if (firstInvalidIdx === null) firstInvalidIdx = idx;
				return;
			}
			bundles.push({
				story_id: st.story_id,
				story_number: st.story_number,
				story_type: st.story_type || '',
				subject_role: st.subject_role || '',
				story_title: ed.story_title.trim(),
				direct_quote: ed.direct_quote.trim(),
				caption: ed.caption.trim(),
				consent_status: ed.consent_status,
				consent_notes: ed.consent_notes.trim(),
				safeguarding_confirmed: true,
				files: [],
			});
		});

		setEditErrors(nextEditErrs);
		if (firstInvalidIdx !== null) {
			setOpenEditorIdx(firstInvalidIdx);
			focusFirstInvalid();
			return;
		}

		// 2. New story from wizard
		if (wizardOpen) {
			if (!validateStep(2) || !validateStep(3)) return;
			const chainArr = activeArch.isMultiplication
				? [beats.gen1 || '', beats.gen2 || '', beats.gen3 || '', beats.gen4 || ''].map((s) => s.trim())
				: [];

			setSaving(true);
			setSaveLabel(tr('Compressing & Saving...'));
			try {
				const compressedPhotos: EemtsEncodedFile[] = [];
				for (const pObj of photos) {
					const comp = await window.EEMTS_UI?.compressImageFile?.(pObj.file, 1600, 0.78);
					if (comp) {
						comp.photo_caption = pObj.caption.trim();
						comp.is_cover = Boolean(pObj.isCover);
						compressedPhotos.push(comp);
					}
				}
				let totalBytes = compressedPhotos.reduce((s, f) => s + (Number(f.size) || 0), 0);
				if (totalBytes > maxMb * 1024 * 1024) {
					setWizardErrors((prev) => ({
						...prev,
						photos: tr('Selected photos exceed the {maxMb} MB limit. Please upload fewer photos at once.').replace('{maxMb}', fmt(maxMb)),
					}));
					setSaving(false);
					setSaveLabel(tr('Save Story'));
					focusFirstInvalid();
					return;
				}
				const encodedVideos: EemtsEncodedFile[] = [];
				for (const vf of videos) {
					totalBytes += vf.size || 0;
					if (totalBytes > maxMb * 1024 * 1024) {
						setWizardErrors((prev) => ({
							...prev,
							videos: tr('Total upload size exceeds {maxMb} MB limit.').replace('{maxMb}', fmt(maxMb)),
						}));
						setSaving(false);
						setSaveLabel(tr('Save Story'));
						focusFirstInvalid();
						return;
					}
					const enc = await window.EEMTS_UI?.compressImageFile?.(vf);
					if (enc) encodedVideos.push(enc);
				}
				bundles.push({
					story_number: nextStoryNum,
					story_type: activeArch.key,
					subject_role: subjectRole,
					story_title: titleInput.trim(),
					direct_quote: quoteInput.trim(),
					multiplication_depth: chainArr.filter(Boolean).length,
					structured_beats: activeArch.isMultiplication ? { ...beats, chain: chainArr } : { ...beats },
					caption: captionInput.trim(),
					checklist: activeArch.beats.map((b) => b.label),
					consent_status: consent,
					consent_notes: consentNotes.trim(),
					safeguarding_confirmed: true,
					files: [...compressedPhotos, ...encodedVideos],
				});
			} catch {
				window.EEMTS_UI?.toast(tr('Failed to process selected media files.'), 'danger');
				setSaving(false);
				setSaveLabel(tr('Save Story'));
				return;
			}
		}

		setSaving(true);
		setSaveLabel(tr('Saving...'));
		try {
			if (spec.saveStoryFn) {
				await spec.saveStoryFn(recordType, code, bundles);
			} else {
				await apiFetch(`/stories/${recordType}/${encodeURIComponent(code)}`, {
					method: 'POST',
					body: JSON.stringify({ stories: bundles }),
				});
			}
			await window.EEMTS_Offline?.clearStoryDraft?.(draftKey).catch(() => {});
			onClose();
			window.EEMTS_UI?.toast(tr('EE Story saved successfully!'), 'success');
			spec.onSaved?.();
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : tr('Failed to save story.'), 'danger');
		} finally {
			setSaving(false);
			setSaveLabel(tr('Save Story'));
		}
	};

	// 6.11: the live preview is the reader's own article layout; the hint lists what a cover story needs.
	const coverPhoto = photos.find((p) => p.isCover) ?? photos[0] ?? null;
	const [coverDims, setCoverDims] = useState<{ url: string; w: number; h: number }>({ url: '', w: 0, h: 0 });
	useEffect(() => {
		const url = coverPhoto?.url || '';
		if (!url || typeof Image === 'undefined') return;
		const img = new Image();
		img.onload = () => setCoverDims({ url, w: img.naturalWidth, h: img.naturalHeight });
		img.src = url;
	}, [coverPhoto?.url]);
	const coverChecks = coverReadiness({
		title: titleInput,
		quote: quoteInput,
		photoWidth: coverDims.url && coverDims.url === coverPhoto?.url ? coverDims.w : 0,
		photoHeight: coverDims.url && coverDims.url === coverPhoto?.url ? coverDims.h : 0,
		consent,
	});
	const previewStory: ReaderStory = {
		story_id: 0,
		story_number: nextStoryNum,
		story_type: activeArch.key,
		subject_role: subjectRole,
		story_title: titleInput,
		direct_quote: quoteInput,
		caption: captionInput,
		consent_status: consent || 'yes',
		consent_notes: consentNotes,
		structured_beats: activeArch.isMultiplication ? { chain: [beats.gen1 || '', beats.gen2 || '', beats.gen3 || '', beats.gen4 || ''] } : {},
		media_files: photos.map((p) => ({ url: p.url, name: p.file.name, mime_type: p.file.type || 'image/jpeg', photo_caption: p.caption, is_cover: p.isCover })),
	};

	const words = countWords(captionInput);
	const vitality = useMemo(() => {
		if (!storiesApi?.evaluateVitality) return { hasHuman: false, hasArc: false, hasDetail: false, hasVoice: false };
		const chain = activeArch.isMultiplication
			? [beats.gen1 || '', beats.gen2 || '', beats.gen3 || '', beats.gen4 || ''].map((s) => s.trim())
			: [];
		return storiesApi.evaluateVitality({
			caption: captionInput.trim(),
			quote: quoteInput.trim(),
			beats: activeArch.isMultiplication ? { chain } : beats,
			isMult: Boolean(activeArch.isMultiplication),
			minWords,
		});
	}, [storiesApi, activeArch, beats, captionInput, quoteInput, minWords]);

	const vitalityScore = [vitality.hasHuman, vitality.hasArc, vitality.hasDetail, vitality.hasVoice].filter(Boolean).length;
	const vitalityLabel =
		vitalityScore === 4 ? tr('Vivid EE Story') : vitalityScore >= 2 ? tr('Coming alive') : vitalityScore === 1 ? tr('Good start') : tr('Getting started');

	const videoBytes = videos.reduce((s, f) => s + (f.size || 0), 0);
	const videoOver = videoBytes > maxMb * 1024 * 1024;
	const hasSpeech = Boolean((window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition);

	// 6.11.1: a short title that fits one line on phones; the record goes underneath.
	const modalTitle = tr('Story Studio');
	const modalSubtitle = `${recordType === 'implementation' ? tr('Implementation') : tr('Workshop')} · ${code}`;

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={modalTitle}
			eyebrow={modalSubtitle}
			size="xl"
			actions={
				canEdit && !loading && !loadError ? (
					<div className="eemts-studio-footer">
						<Button variant="outline" size="sm" disabled={saving} onClick={onClose}>
							{tr('Close')}
						</Button>
						<div className="eemts-studio-footer-flow">
							{wizardOpen && step > 1 ? (
								<Button variant="outline" size="sm" disabled={saving} onClick={() => goToStep(step === 3 ? 2 : 1)}>
									<Icon name="chevronLeft" className="eemts-icon-xs" /> {tr('Back')}
								</Button>
							) : null}
							{wizardOpen && step < 3 ? (
								<Button
									variant="primary"
									size="sm"
									onClick={() => {
										if (validateStep(step)) goToStep(step === 1 ? 2 : 3);
									}}
								>
									{tr('Next')} <Icon name="chevronRight" className="eemts-icon-xs" />
								</Button>
							) : null}
							{(wizardOpen && step === 3) || (!wizardOpen && (openEditorIdx !== null || editsChanged)) ? (
								<Button variant="primary" size="sm" disabled={saving} aria-busy={saving} onClick={() => void handleSave()}>
									{saving ? saveLabel : tr('Save Story')}
								</Button>
							) : null}
						</div>
					</div>
				) : undefined
			}
		>
			{loading ? (
				<div className="tw-p-4" aria-busy="true">
					<div className="eemts-skel eemts-skel-lg tw-mb-3" style={{ width: '40%' }} />
					<div className="eemts-skel tw-mb-2" style={{ height: 110, width: '100%' }} />
					<div className="eemts-skel" style={{ height: 110, width: '100%' }} />
				</div>
			) : loadError ? (
				<Alert tone="danger" className="eemts-ui-small tw-mb-0">
					{loadError}
				</Alert>
			) : (
				/* ===================================================================== */
				/* B. EDITABLE EE STORY STUDIO                                           */
				/* ===================================================================== */
				<div>
					{loadedStories.length > 0 && (
						<div className="tw-mb-6">
							<div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2 tw-mb-3">
								<span className="eemts-ui-small tw-font-semibold eemts-text-blue tw-uppercase" style={{ letterSpacing: 'var(--ee-tracking-caps)' }}>
									{`${tr('Submitted Stories')} (${fmt(loadedStories.length)})`}
								</span>
								{!wizardOpen ? (
									<Button variant="primary" size="sm" onClick={openWizard}>
										<Icon name="plus" className="eemts-icon-xs" /> {tr('Add another story')}
									</Button>
								) : (
									<Button variant="link" size="sm" aria-expanded={showListWhileWriting} onClick={() => setShowListWhileWriting((v) => !v)}>
										{showListWhileWriting ? tr('Hide stories') : tr('Show stories')}
									</Button>
								)}
							</div>

							{wizardOpen && !showListWhileWriting ? (
								<ul className="eemts-studio-mini-list">
									{loadedStories.map((st) => {
										const arch = storiesApi?.findArchetype(recordType, st.story_type || '') ?? FALLBACK_ARCH;
										return (
											<li key={st.story_id} className="eemts-studio-mini-row">
												<span className="eemts-badge-green">{`${tr('Story')} ${String(st.story_number).padStart(2, '0')}`}</span>
												<span className="eemts-studio-mini-title" translate="no">
													{st.story_title || parentMeta.host || arch.title}
												</span>
												<span className="eemts-studio-mini-type">{tr(arch.title)}</span>
											</li>
										);
									})}
								</ul>
							) : loadedStories.map((st, idx) => {
								const arch = storiesApi?.findArchetype(recordType, st.story_type || '') ?? FALLBACK_ARCH;
								const ed = edits[st.story_id] ?? {
									story_title: st.story_title || '',
									direct_quote: st.direct_quote || '',
									caption: st.caption || '',
									consent_status: st.consent_status || 'yes',
									consent_notes: st.consent_notes || '',
								};
								const isEditing = openEditorIdx === idx;
								const mList = Array.isArray(st.media_files) ? st.media_files : [];
								const cover = mList.find((m) => Number(m.is_cover) === 1) ?? mList[0] ?? null;
								const coverIsVid =
									cover &&
									(String(cover.mime_type || '').startsWith('video/') || /\.(mp4|mov|webm)(\?|$)/i.test(String(cover.url || '')));

								return (
									<div key={st.story_id} className="tw-mb-4">
										<article className="eemts-gov-story-card tw-overflow-hidden tw-p-0 tw-mb-2">
											{cover && (
												<div className="eemts-gov-story-img">
													{coverIsVid ? (
														<video src={cover.url} controls preload="metadata" playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
													) : (
														<img src={cover.url} alt={st.story_title || arch.title} loading="lazy" />
													)}
												</div>
											)}
											<div className="eemts-gov-story-body">
												<div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2 tw-mb-2">
													<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
														<span className="eemts-badge-green">{`${tr('Story')} ${String(st.story_number).padStart(2, '0')}`}</span>
														<span className="eemts-soft-badge">{tr(arch.title)}</span>
														<ConsentBadge status={st.consent_status} />
													</div>
													<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-1">
														{st.drive_folder_url && (
															<>
																<a
																	href={st.drive_folder_url}
																	target="_blank"
																	rel="noopener noreferrer"
																	className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-light-blue tw-font-semibold"
																>
																	<Icon name="folderOpen" className="eemts-icon-xs" /> {tr('Drive')}
																</a>
																<Button variant="outline" size="sm" disabled={syncingDrive} onClick={() => void handleSyncDrive()}>
																	<Icon name="refresh" className="eemts-icon-xs" /> {tr('Sync')}
																</Button>
															</>
														)}
														<Button
															variant="outline"
															size="sm"
															onClick={() => setOpenEditorIdx((cur) => (cur === idx ? null : idx))}
														>
															{isEditing ? tr('Done') : tr('Edit')}
														</Button>
														{!isEditing && Number(st.open_comments || 0) > 0 && (
															st.can_comment ? (
																// 6.11.1: opens the story with its comments in view.
																<Button
																	variant="link"
																	size="sm"
																	onClick={() => {
																		setOpenEditorIdx(idx);
																		window.setTimeout(() => {
																			const el = document.getElementById(`${uid}-cm-${st.story_id}`);
																			if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
																		}, 60);
																	}}
																>
																	{`${fmt(Number(st.open_comments))} ${tr(Number(st.open_comments) === 1 ? 'open comment' : 'open comments')}`}
																</Button>
															) : (
																<span className="eemts-ui-small tw-text-eemts-muted-text">{`${fmt(Number(st.open_comments))} ${tr(Number(st.open_comments) === 1 ? 'open comment' : 'open comments')}`}</span>
															)
														)}
													</div>
												</div>
												<h6 className="eemts-card-title tw-mb-2" translate="no">{st.story_title || parentMeta.host || arch.title}</h6>
												{st.direct_quote && <blockquote className="eemts-gov-quote tw-mb-2" translate="no">{`“${st.direct_quote}”`}</blockquote>}
												{st.caption && (
													<p className="eemts-gov-story-excerpt tw-mb-0" style={{ whiteSpace: 'pre-line' }} translate="no">
														{st.caption}
													</p>
												)}
											</div>
										</article>

										{isEditing && st.can_comment && <StudioComments story={st} id={`${uid}-cm-${st.story_id}`} />}
										{isEditing && (
											<div className="eemts-card tw-p-4 tw-mb-2">
												<div className="tw-grid tw-grid-cols-12 tw-gap-3 tw-mb-3">
													<div className="tw-col-span-12 md:tw-col-span-6">
														<Label htmlFor={`${uid}-et-${st.story_id}`}>{tr('Story Headline')}</Label>
														<input
															id={`${uid}-et-${st.story_id}`}
															type="text"
															className={controlClass('input', true)}
															value={ed.story_title}
															onChange={(e) =>
																setEdits((prev) => ({ ...prev, [st.story_id]: { ...ed, story_title: e.target.value } }))
															}
														/>
													</div>
													<div className="tw-col-span-12 md:tw-col-span-6">
														<Label htmlFor={`${uid}-eq-${st.story_id}`}>{tr('Pull-Quote (Optional)')}</Label>
														<input
															id={`${uid}-eq-${st.story_id}`}
															type="text"
															className={controlClass('input', true)}
															value={ed.direct_quote}
															onChange={(e) =>
																setEdits((prev) => ({ ...prev, [st.story_id]: { ...ed, direct_quote: e.target.value } }))
															}
														/>
													</div>
													<div className="tw-col-span-12">
														<Label htmlFor={`${uid}-ec-${st.story_id}`}>{tr('Authentic Story Testimony')}</Label>
														<textarea
															id={`${uid}-ec-${st.story_id}`}
															className={controlClass('textarea', true)}
															rows={3}
															aria-invalid={Boolean(editErrors[st.story_id]?.caption)}
															aria-describedby={editErrors[st.story_id]?.caption ? `${uid}-ec-err-${st.story_id}` : undefined}
															value={ed.caption}
															onChange={(e) => {
																setEdits((prev) => ({ ...prev, [st.story_id]: { ...ed, caption: e.target.value } }));
																setEditErrors((prev) =>
																	prev[st.story_id]?.caption
																		? { ...prev, [st.story_id]: { ...prev[st.story_id], caption: undefined } }
																		: prev,
																);
															}}
														/>
														<FieldError id={`${uid}-ec-err-${st.story_id}`}>{editErrors[st.story_id]?.caption}</FieldError>
													</div>
													<div className="tw-col-span-12 md:tw-col-span-5">
														<Label htmlFor={`${uid}-ecs-${st.story_id}`}>{tr('Photo/Video & Name Permission')}</Label>
														<select
															id={`${uid}-ecs-${st.story_id}`}
															className={controlClass('select', true)}
															value={ed.consent_status}
															onChange={(e) => {
																const val = e.target.value;
																setEdits((prev) => ({ ...prev, [st.story_id]: { ...ed, consent_status: val } }));
																if (val !== 'context') {
																	setEditErrors((prev) =>
																		prev[st.story_id]?.consentNotes
																			? { ...prev, [st.story_id]: { ...prev[st.story_id], consentNotes: undefined } }
																			: prev,
																	);
																}
															}}
														>
															<option value="yes">{tr('Yes — Permission Granted')}</option>
															<option value="no">{tr('No — Keep Private / Internal Only')}</option>
															<option value="context">{tr('Conditional — Specific Context')}</option>
														</select>
													</div>
													<div className="tw-col-span-12 md:tw-col-span-7">
														<Label htmlFor={`${uid}-ecn-${st.story_id}`}>{tr('Permission Context / Notes')}</Label>
														<input
															id={`${uid}-ecn-${st.story_id}`}
															type="text"
															className={controlClass('input', true)}
															placeholder={tr('Optional details or conditions for sharing...')}
															aria-invalid={Boolean(editErrors[st.story_id]?.consentNotes)}
															aria-describedby={editErrors[st.story_id]?.consentNotes ? `${uid}-ecn-err-${st.story_id}` : undefined}
															value={ed.consent_notes}
															onChange={(e) => {
																setEdits((prev) => ({ ...prev, [st.story_id]: { ...ed, consent_notes: e.target.value } }));
																setEditErrors((prev) =>
																	prev[st.story_id]?.consentNotes
																		? { ...prev, [st.story_id]: { ...prev[st.story_id], consentNotes: undefined } }
																		: prev,
																);
															}}
														/>
														<FieldError id={`${uid}-ecn-err-${st.story_id}`}>{editErrors[st.story_id]?.consentNotes}</FieldError>
													</div>
												</div>

												{mList.length > 0 && (
													<div className="tw-flex tw-flex-col tw-gap-2">
														{mList.map((m) => (
															<div
																key={m.id}
																className="tw-flex tw-items-center tw-justify-between tw-border tw-border-solid tw-border-eemts-border tw-rounded-eemts-pill tw-p-2 tw-bg-eemts-surface tw-gap-2"
															>
																<div className="tw-flex tw-items-center tw-gap-2 tw-min-w-0">
																	{String(m.mime_type || '').startsWith('image/') && (
																		<img
																			src={m.url}
																			alt={m.name || 'Media'}
																			style={{ width: 36, height: 36, objectFit: 'cover', borderRadius: 6 }}
																		/>
																	)}
																	<div className="tw-min-w-0">
																		<a
																			href={m.url}
																			target="_blank"
																			rel="noopener noreferrer"
																			className="eemts-ui-small tw-font-semibold tw-truncate tw-block"
																		>
																			{m.name}
																		</a>
																		{m.photo_caption && (
																			<span className="tw-text-eemts-muted-text tw-text-fs-xs">
																				{m.photo_caption}
																			</span>
																		)}
																	</div>
																</div>
																{m.id && (
																	<Button
																		variant="danger"
																		size="sm"
																		aria-label={`Delete ${m.name || 'media'}`}
																		onClick={() => void handleDeleteMedia(st.story_id, Number(m.id))}
																	>
																		<Icon name="trash" className="eemts-icon-xs" />
																	</Button>
																)}
															</div>
														))}
													</div>
												)}
											</div>
										)}
									</div>
								);
							})}
						</div>
					)}

					{wizardOpen && (
						<div ref={wizardRef} className="eemts-studio-wizard">
							{loadedStories.length > 0 ? (
								<div className="eemts-studio-wizard-head">
									<h3 className="eemts-studio-wizard-title">{`${tr('New story')} ${String(nextStoryNum).padStart(2, '0')}`}</h3>
									<Button
										variant="link"
										size="sm"
										disabled={saving}
										onClick={() => {
											setWizardOpen(false);
											setStep(1);
										}}
									>
										{tr('Cancel new story')}
									</Button>
								</div>
							) : null}
							<div className="eemts-studio-authentic-banner tw-mb-4">
								<Icon name="sparkles" className="eemts-icon-sm tw-shrink-0" />
								<div>
									<strong>{tr('Write in your own voice — no AI needed.')}</strong> {tr('Every encounter is unique; share honestly in your own words what God did in the field.')}
								</div>
							</div>

							<div className="eemts-wizard-steps tw-mb-4">
								{(
									[
										[1, 'Story Type & Who'],
										[2, 'Tell the Story'],
										[3, 'Media & Permission'],
									] as const
								).map(([num, label]) => (
									<button
										key={num}
										type="button"
										className={`eemts-wstep${step === num ? ' is-active' : ''}`}
										onClick={() => {
											if (num > step && !validateStep(step)) return;
											goToStep(num);
										}}
									>
										<span>{num}</span> {tr(label)}
									</button>
								))}
							</div>

							<div className="tw-grid tw-grid-cols-12 tw-gap-6">
								{/* LEFT PANE: GUIDED INTERACTIVE BEATS */}
								<div className="tw-col-span-12 lg:tw-col-span-7">
									{step === 1 && (
										<div className="eemts-studio-pane">
											<div className="tw-flex tw-items-center tw-justify-between tw-mb-2 tw-gap-2">
												<h6 id={`${uid}-arch-h`} className="tw-font-semibold eemts-text-blue tw-mb-0">
													{(recordType === 'implementation'
														? tr('What kind of Implementation story is Story {num}?')
														: tr('What kind of Workshop story is Story {num}?')
													).replace('{num}', String(nextStoryNum).padStart(2, '0'))}
												</h6>
												<span className="eemts-ui-small tw-text-eemts-muted-text">{tr('You can pick the same type again')}</span>
											</div>
											{/* 6.11.1: a radio list; on phones only the chosen type shows its description. */}
											<div className="eemts-arch-grid tw-mb-4" role="radiogroup" aria-labelledby={`${uid}-arch-h`}>
												{archetypes.map((a) => (
													<label key={a.key} className={`eemts-arch-card${activeArch.key === a.key ? ' is-selected' : ''}`}>
														<input
															type="radio"
															name={`${uid}-arch`}
															value={a.key}
															checked={activeArch.key === a.key}
															onChange={() => {
																setArchKey(a.key);
																setBeats({});
																setCaptionEditedManually(false);
															}}
														/>
														<div className="tw-text-start">
															<div className="eemts-arch-title">{tr(a.title)}</div>
															{a.short && <div className="eemts-arch-sub">{tr(a.short)}</div>}
														</div>
													</label>
												))}
											</div>

											<div className="eemts-ui-label tw-mb-2">{tr('Who is at the center of this story?')}</div>
											<div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-4">
												{subjectRoles.map((r) => (
													<button
														key={r.key}
														type="button"
														className={`eemts-role-chip${subjectRole === r.key ? ' is-selected' : ''}`}
														onClick={() => setSubjectRole(r.key)}
													>
														{tr(r.label)}
													</button>
												))}
											</div>

											<div>
												<Label htmlFor={`${uid}-title`}>
													{tr('Short Story Headline')} <span className="tw-text-eemts-muted-text tw-font-normal">({tr('optional')})</span>
												</Label>
												<input
													id={`${uid}-title`}
													type="text"
													className={controlClass('input')}
													placeholder={tr('e.g. From Quiet Usher to Bold Witness on Day 2')}
													value={titleInput}
													onChange={(e) => setTitleInput(e.target.value)}
												/>
											</div>
										</div>
									)}

									{step === 2 && (
										<div className="eemts-studio-pane">
											<div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2 tw-mb-3">
												<h6 className="tw-font-semibold eemts-text-blue tw-mb-0">{tr('Walk Through What Happened')}</h6>
												<div className="tw-flex tw-items-center tw-gap-2">
													<Button variant="outline" size="sm" onClick={() => setShowExample((v) => !v)}>
														<Icon name="eye" className="eemts-icon-xs" /> {showExample ? tr('Hide Example') : tr('See Vivid Example')}
													</Button>
													<Button variant="outline" size="sm" onClick={() => setFreeWrite((v) => !v)}>
														{freeWrite ? tr('Guided Beats') : tr('Free-Write Mode')}
													</Button>
												</div>
											</div>

											{showExample && (activeArch.dryExample || activeArch.vividExample) && (
												<div className="eemts-example-drawer tw-mb-4">
													{activeArch.dryExample && (
														<div className="eemts-ui-small tw-mb-2">
															<strong className="tw-text-eemts-danger">{tr('Instead of:')}</strong> {tr(activeArch.dryExample)}
														</div>
													)}
													{activeArch.vividExample && (
														<div className="eemts-ui-small">
															<strong className="eemts-text-blue">{tr('Try this:')}</strong> {tr(activeArch.vividExample)}
														</div>
													)}
												</div>
											)}

											{!freeWrite && activeArch.beats.length > 0 && (
												<div className="tw-flex tw-flex-col tw-gap-3 tw-mb-4">
													{activeArch.beats.map((b) => (
														<div key={b.key}>
															<Label htmlFor={`${uid}-beat-${b.key}`}>{tr(b.label)}</Label>
															<input
																id={`${uid}-beat-${b.key}`}
																type="text"
																className={controlClass('input', true)}
																placeholder={tr(b.placeholder)}
																value={beats[b.key] || ''}
																onChange={(e) => handleBeatChange(b.key, e.target.value)}
															/>
														</div>
													))}
												</div>
											)}

											<div className="eemts-quote-field-box tw-mb-4">
												<div className="tw-flex tw-items-center tw-justify-between tw-mb-1">
													<Label htmlFor={`${uid}-quote`} className="tw-mb-0">
														{tr('Memorable Quote They Spoke')}{' '}
														<span className="tw-text-eemts-muted-text tw-font-normal">({tr('Optional — makes stories shine')})</span>
													</Label>
													{hasSpeech && (
														<button
															ref={quoteMicRef}
															type="button"
															className="eemts-mic-btn"
															title={tr('Dictate quote')}
															aria-label={tr('Dictate quote')}
															onClick={() =>
																storiesApi?.startVoiceDictation(
																	{
																		get value() {
																			return quoteValRef.current;
																		},
																		set value(v: string) {
																			quoteValRef.current = v;
																			setQuoteInput(v);
																		},
																		dispatchEvent: () => true,
																	},
																	quoteMicRef.current,
																)
															}
														>
															<Icon name="mic" className="eemts-icon-xs" />
														</button>
													)}
												</div>
												<input
													id={`${uid}-quote`}
													type="text"
													className={controlClass('input', true)}
													placeholder={tr('Exact sentence someone shared in their own words...')}
													value={quoteInput}
													onChange={(e) => setQuoteInput(e.target.value)}
												/>
											</div>

											<div>
												<div className="tw-flex tw-items-center tw-justify-between tw-mb-1">
													<Label htmlFor={`${uid}-caption`} className="tw-mb-0">
														{tr('Full Editable Story')} <span className="tw-text-eemts-danger">*</span>
													</Label>
													{hasSpeech && (
														<button
															ref={captionMicRef}
															type="button"
															className="eemts-mic-btn"
															title={tr('Dictate full story')}
															aria-label={tr('Dictate full story')}
															onClick={() =>
																storiesApi?.startVoiceDictation(
																	{
																		get value() {
																			return captionValRef.current;
																		},
																		set value(v: string) {
																			captionValRef.current = v;
																			setCaptionEditedManually(true);
																			setCaptionInput(v);
																			setWizardErrors((prev) => (prev.caption ? { ...prev, caption: undefined } : prev));
																		},
																		dispatchEvent: () => true,
																	},
																	captionMicRef.current,
																)
															}
														>
															<Icon name="mic" className="eemts-icon-xs" />
														</button>
													)}
												</div>
												<textarea
													id={`${uid}-caption`}
													className={controlClass('textarea')}
													rows={5}
													placeholder={tr('Share what happened in your own words (min. {minWords} words)...').replace('{minWords}', fmt(minWords))}
													aria-invalid={Boolean(wizardErrors.caption)}
													aria-describedby={wizardErrors.caption ? `${uid}-caption-err` : undefined}
													value={captionInput}
													onChange={(e) => {
														setCaptionEditedManually(true);
														setCaptionInput(e.target.value);
														setWizardErrors((prev) => (prev.caption ? { ...prev, caption: undefined } : prev));
													}}
												/>
												<FieldError id={`${uid}-caption-err`}>{wizardErrors.caption}</FieldError>
											</div>
										</div>
									)}

									{step === 3 && (
										<div className="eemts-studio-pane">
											{activeArch.photoTip && (
												<div className="eemts-shot-tip-box tw-mb-4 eemts-ui-small">{tr(activeArch.photoTip)}</div>
											)}

											<div className="tw-mb-4">
												<div className="tw-flex tw-justify-between tw-items-center tw-mb-1">
													<Label htmlFor={`${uid}-photos`} className="tw-mb-0">
														{tr('Photos / Pictures')} <span className="tw-text-eemts-danger">*</span>
													</Label>
													<span className="eemts-soft-badge">{`${fmt(photos.length)} ${tr('photo(s) selected')}`}</span>
												</div>
												<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-2">
													{tr('At least 1 photo is required. Photos auto-compress for low-internet connections.')}
												</p>
												<input
													id={`${uid}-photos`}
													type="file"
													className={controlClass('input', true)}
													multiple
													accept="image/jpeg,image/png,image/webp,image/gif"
													aria-invalid={Boolean(wizardErrors.photos)}
													aria-describedby={wizardErrors.photos ? `${uid}-photos-err` : undefined}
													onChange={handlePhotoSelect}
												/>
												<FieldError id={`${uid}-photos-err`}>{wizardErrors.photos}</FieldError>
												{photos.length > 0 && (
													<div className="tw-flex tw-flex-col tw-gap-2 tw-mt-3">
														{photos.map((p, idx) => (
															<div
																key={`${p.file.name}-${idx}`}
																className="tw-flex tw-items-center tw-gap-2 tw-p-2 tw-rounded-eemts-pill tw-bg-eemts-surface tw-border tw-border-solid tw-border-eemts-border"
															>
																{p.url && (
																	<img
																		src={p.url}
																		alt={p.file.name}
																		style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 6 }}
																	/>
																)}
																<div className="tw-grow tw-min-w-0">
																	<input
																		type="text"
																		className={controlClass('input', true)}
																		placeholder={tr('Optional 1-line photo caption...')}
																		value={p.caption}
																		onChange={(e) =>
																			setPhotos((prev) =>
																				prev.map((item, i) => (i === idx ? { ...item, caption: e.target.value } : item)),
																			)
																		}
																	/>
																</div>
																<Button
																	variant={p.isCover ? 'primary' : 'outline'}
																	size="sm"
																	onClick={() =>
																		setPhotos((prev) => prev.map((item, i) => ({ ...item, isCover: i === idx })))
																	}
																>
																	{p.isCover ? tr('Cover') : tr('Set Cover')}
																</Button>
															</div>
														))}
													</div>
												)}
											</div>

											<div className="tw-mb-4">
												<div className="tw-flex tw-justify-between tw-items-center tw-mb-1">
													<Label htmlFor={`${uid}-videos`} className="tw-mb-0">
														{tr('Video Testimony')} <span className="eemts-badge-gray">{tr('Optional')}</span>
													</Label>
													<span className={videoOver ? 'eemts-badge-red' : 'eemts-soft-badge'}>
														{`${formatMb(videoBytes)} / ${fmt(maxMb)} MB`}
													</span>
												</div>
												<input
													id={`${uid}-videos`}
													type="file"
													className={controlClass('input', true)}
													multiple
													accept="video/mp4,video/quicktime,video/webm"
													aria-invalid={Boolean(wizardErrors.videos)}
													aria-describedby={wizardErrors.videos ? `${uid}-videos-err` : undefined}
													onChange={(e) => {
														setVideos(Array.from(e.target.files || []));
														setWizardErrors((prev) => (prev.videos ? { ...prev, videos: undefined } : prev));
													}}
												/>
												<div className="eemts-ui-small tw-text-eemts-muted-text tw-mt-1">
													{tr('Keep clips short (30–60 sec) for smooth uploads on mobile data.')}
												</div>
												<FieldError id={`${uid}-videos-err`}>{wizardErrors.videos}</FieldError>
											</div>

											<div
												className="eemts-consent-box tw-p-4"
												role="radiogroup"
												aria-labelledby={`${uid}-consent-h`}
												aria-invalid={Boolean(wizardErrors.consent)}
												aria-describedby={wizardErrors.consent ? `${uid}-consent-err` : undefined}
											>
												<div id={`${uid}-consent-h`} className="tw-font-semibold eemts-ui-small tw-text-eemts-text tw-mb-1 tw-flex tw-items-center tw-gap-1">
													<Icon name="shieldCheck" className="eemts-icon-xs eemts-text-blue" />
													<span>
														{tr('Photo, Video & Name Permission / Child Safeguarding')} <span className="tw-text-eemts-danger">*</span>
													</span>
												</div>
												<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-3">
													{tr('Confirm whether permission has been obtained to share the photo/video and/or name of the person(s) featured:')}
												</p>
												<div className="eemts-consent-options">
													{(
														[
															['yes', 'Yes — Permission Granted', 'Consent was given to share the photo/video and/or name in ministry stories.'],
															['no', 'No — Keep Private / Internal Only', 'Do not publish identifiable photos, video, or names externally.'],
															['context', 'Conditional — Add Permission Context', 'Specify exact sharing conditions (e.g. group photo okay without child’s name).'],
														] as const
													).map(([val, heading, desc]) => (
														<label
															key={val}
															className={`eemts-consent-card${consent === val ? ' is-selected' : ''}`}
														>
															<input
																type="radio"
																name={`${uid}-consent`}
																value={val}
																className="eemts-ui-radio"
																checked={consent === val}
																aria-invalid={Boolean(wizardErrors.consent)}
																onChange={() => {
																	setConsent(val);
																	setWizardErrors((prev) => ({
																		...prev,
																		consent: undefined,
																		consentNotes: val === 'context' ? prev.consentNotes : undefined,
																	}));
																}}
															/>
															<div>
																<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{tr(heading)}</div>
																<div className="tw-text-eemts-muted-text tw-text-fs-xs">
																	{tr(desc)}
																</div>
															</div>
														</label>
													))}
												</div>
												<FieldError id={`${uid}-consent-err`}>{wizardErrors.consent}</FieldError>
												{consent === 'context' && (
													<div className="tw-mt-3">
														<Label htmlFor={`${uid}-cnotes`}>
															{tr('Permission Context / Details')} <span className="tw-text-eemts-danger">*</span>
														</Label>
														<textarea
															id={`${uid}-cnotes`}
															className={controlClass('textarea', true)}
															rows={2}
															placeholder={tr('Explain clearly what permission covers...')}
															aria-invalid={Boolean(wizardErrors.consentNotes)}
															aria-describedby={wizardErrors.consentNotes ? `${uid}-cnotes-err` : undefined}
															value={consentNotes}
															onChange={(e) => {
																setConsentNotes(e.target.value);
																setWizardErrors((prev) => (prev.consentNotes ? { ...prev, consentNotes: undefined } : prev));
															}}
														/>
														<FieldError id={`${uid}-cnotes-err`}>{wizardErrors.consentNotes}</FieldError>
													</div>
												)}
											</div>
										</div>
									)}
								</div>

								{/* RIGHT PANE: LIVE STORY PREVIEW & VITALITY METER */}
								<div className="tw-col-span-12 lg:tw-col-span-5">
									<div className="eemts-live-story-card">
										<div className="tw-flex tw-items-center tw-justify-between tw-mb-2">
											<span className="eemts-section-eyebrow">{tr('LIVE STORY PREVIEW')}</span>
											<span className={words >= minWords ? 'eemts-badge-green-soft' : 'eemts-soft-badge'}>
												{`${fmt(words)} / ${fmt(minWords)} ${tr('words')}`}
											</span>
										</div>
										<StoryArticle story={previewStory} parent={parentMeta} recordType={recordType} archetypeTitle={tr(activeArch.title)} preview />

										<div className="eemts-cover-ready" aria-label={tr('Cover-ready checklist')}>
											<span className="tw-font-semibold">{`${tr('Cover-ready')}: ${fmt(coverChecks.filter((c) => c.done).length)} / ${fmt(coverChecks.length)}`}</span>
											{coverChecks.map((c) => (
												<span key={c.key} className={`eemts-cover-ready-item${c.done ? ' is-done' : ''}`}>
													<Icon name={c.done ? 'check' : 'circle'} className="eemts-icon-xs" />
													<span>{tr(c.label)}</span>
													<span className="tw-sr-only">{c.done ? tr('done') : tr('missing')}</span>
												</span>
											))}
										</div>

										<div className="eemts-vitality-box">
											<div className="tw-flex tw-items-center tw-justify-between tw-mb-2">
												<span className="eemts-ui-small tw-font-semibold tw-text-eemts-text">{tr('Story strength')}</span>
												<span className="eemts-ui-small tw-font-semibold eemts-text-blue">{vitalityLabel}</span>
											</div>
											<div className="eemts-vitality-grid">
												<span className={`eemts-vpill${vitality.hasHuman ? ' is-lit' : ''}`}>{tr('Human Focus')}</span>
												<span className={`eemts-vpill${vitality.hasArc ? ' is-lit' : ''}`}>{tr('Before -> After')}</span>
												<span className={`eemts-vpill${vitality.hasDetail ? ' is-lit' : ''}`}>{tr('Field Depth')}</span>
												<span className={`eemts-vpill${vitality.hasVoice ? ' is-lit' : ''}`}>{tr('Authentic Voice')}</span>
											</div>
										</div>
									</div>
								</div>
							</div>
						</div>
					)}
				</div>
			)}
		</Modal>
	);
}
