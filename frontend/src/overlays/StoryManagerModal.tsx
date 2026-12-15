/**
 * EE Story Studio & Read-Only Story Reader Modal.
 * Replaces legacy Bootstrap #eemtsStoryModal + openStoryManager() in stories.js.
 * Reuses archetypes, subject roles, vitality evaluator and voice dictation from window.EEMTS_Stories.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Icon } from '../components/Icon';
import { NationBadge } from '../components/NationBadge';
import { countWords, weaveBeats, type ConsentChoice } from '../forms/story/model';
import { tr } from '../i18n';
import { apiFetch } from '../legacy';
import { Alert, Button, Label, Modal, controlClass } from '../ui';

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

const FALLBACK_ARCH: EemtsStoryArchetype = { key: 'general', title: 'Field Story', beats: [] };

function formatMb(bytes: number): string {
	return (bytes / (1024 * 1024)).toFixed(2);
}

function ConsentBadge({ status }: { status?: string }) {
	if (status === 'no') return <span className="eemts-badge-red">Private / Internal Only</span>;
	if (status === 'context') return <span className="eemts-badge-gold">Conditional Permission</span>;
	return <span className="eemts-badge-green-soft">Permission Granted</span>;
}

function MultiplicationChain({ chain }: { chain: string[] }) {
	const cleaned = chain.map((c) => String(c || '').trim()).filter(Boolean);
	if (!cleaned.length) return null;
	return (
		<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2 tw-p-3 tw-rounded-eemts-pill tw-bg-eemts-green-soft tw-border tw-border-solid tw-border-eemts-green-border dark:tw-border-eemts-border">
			{cleaned.map((step, i) => (
				<div key={i} className="tw-inline-flex tw-items-center tw-gap-2">
					<span className="eemts-badge-green">{`Gen ${i + 1}`}</span>
					<span className="eemts-ui-small tw-font-semibold tw-text-eemts-text">{step}</span>
					{i < cleaned.length - 1 && <span className="tw-text-eemts-muted-text">&rarr;</span>}
				</div>
			))}
		</div>
	);
}

function ReaderMediaCard({ media, lowData }: { media: StoryMedia; lowData: boolean }) {
	const [revealed, setRevealed] = useState(!lowData);
	const [playingVideo, setPlayingVideo] = useState(false);

	const url = String(media.url || '');
	const name = String(media.name || 'Attachment');
	const mime = String(media.mime_type || '');
	const isImg = mime.startsWith('image/');
	const isVid = mime.startsWith('video/') || /\.(mp4|mov|webm)(\?|$)/i.test(url);

	if (isImg) {
		if (!revealed) {
			return (
				<button
					type="button"
					className="eemts-reader-photo-card eemts-deferred-media-box tw-border-0 tw-text-center tw-p-4"
					onClick={() => setRevealed(true)}
				>
					<Icon name="image" className="eemts-icon-md eemts-text-blue tw-mb-1" />
					<span className="eemts-ui-small tw-font-semibold tw-text-eemts-text tw-block">Tap to load photo</span>
					<span className="tw-text-eemts-muted-text tw-text-fs-xs">
						Low-Data Mode active
					</span>
					{media.photo_caption && <div className="eemts-reader-photo-cap tw-mt-1">{media.photo_caption}</div>}
				</button>
			);
		}
		return (
			<a href={url} target="_blank" rel="noopener noreferrer" className="eemts-reader-photo-card tw-no-underline">
				<img src={url} alt={media.photo_caption || name} decoding="async" loading="lazy" />
				{Boolean(media.is_cover) && <span className="eemts-cover-tag">Cover</span>}
				{media.photo_caption && <div className="eemts-reader-photo-cap">{media.photo_caption}</div>}
			</a>
		);
	}

	if (isVid) {
		return (
			<div className="eemts-reader-photo-card">
				{playingVideo ? (
					<video
						src={url}
						controls
						autoPlay
						playsInline
						preload="metadata"
						style={{ width: '100%', height: 190, objectFit: 'cover', display: 'block' }}
					/>
				) : (
					<button
						type="button"
						className="eemts-video-facade-poster tw-w-full tw-border-0 tw-cursor-pointer"
						aria-label={`Play video ${media.photo_caption || name}`}
						onClick={() => setPlayingVideo(true)}
					>
						<span className="eemts-video-play-circle">
							<Icon name="play" className="eemts-icon-sm" />
						</span>
						<span className="eemts-ui-small tw-font-semibold">Tap to Play Video</span>
					</button>
				)}
				<div className="eemts-reader-photo-cap">{media.photo_caption || name}</div>
			</div>
		);
	}

	return (
		<a href={url} target="_blank" rel="noopener noreferrer" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline">
			{name}
		</a>
	);
}

export function StoryManagerModal({ spec, onClose }: { spec: EemtsStoryManagerSpec | null; onClose: () => void }) {
	const open = Boolean(spec);
	const recordType = spec?.type === 'implementation' ? 'implementation' : 'workshop';
	const code = spec?.code ?? '';
	const canEdit = spec?.canEdit !== false;
	const minWords = Number(spec?.storyConfig?.min_words ?? 30);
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
		() => storiesApi?.getSubjectRoles(parentMeta.program_category || 'adult', recordType) ?? [{ key: 'trainee', label: 'Trainee' }],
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
			setLoadError(err instanceof Error && err.message ? err.message : 'Unable to load stories.');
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
			if (woven) setCaptionInput(woven);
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
	};

	const handleSyncDrive = async () => {
		setSyncingDrive(true);
		try {
			const res = await apiFetch<{ message?: string; importedMedia?: number }>(
				`/stories/${recordType}/${encodeURIComponent(code)}/sync-drive`,
				{ method: 'POST' },
			);
			window.EEMTS_UI?.toast(
				res?.message || `Synced ${Number(res?.importedMedia || 0)} media file(s) from Google Drive.`,
				'success',
			);
			spec?.onSaved?.();
			await fetchStories();
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : 'Drive sync failed.', 'danger');
		} finally {
			setSyncingDrive(false);
		}
	};

	const handleDeleteMedia = async (storyId: number, mediaId: number) => {
		const ask = window.EEMTS_UI?.confirmDialog;
		const ok = ask ? await ask('Delete Media', 'Remove this photo/video from the story?', 'Delete', true) : true;
		if (!ok) return;
		try {
			if (spec?.deleteMediaFn) await spec.deleteMediaFn(mediaId);
			else await apiFetch(`/stories/media/${mediaId}`, { method: 'DELETE' });
			setLoadedStories((prev) =>
				prev.map((s) =>
					s.story_id === storyId ? { ...s, media_files: (s.media_files || []).filter((m) => Number(m.id) !== mediaId) } : s,
				),
			);
			window.EEMTS_UI?.toast('Media removed.', 'success');
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : 'Unable to delete media.', 'danger');
		}
	};

	const validateStep = (targetStep: number): boolean => {
		if (targetStep === 2) {
			const txt = captionInput.trim();
			if (!txt || countWords(txt) < minWords) {
				window.EEMTS_UI?.toast(`Please share at least ${minWords} words in your own authentic voice before moving on.`, 'warning');
				return false;
			}
		}
		if (targetStep === 3) {
			if (photos.length === 0) {
				window.EEMTS_UI?.toast('Please select at least 1 photo for this story.', 'warning');
				return false;
			}
			if (!consent) {
				window.EEMTS_UI?.toast('Please select a Photo/Video & Name Permission option (Yes, No, or Conditional Context).', 'warning');
				return false;
			}
			if (consent === 'context' && !consentNotes.trim()) {
				window.EEMTS_UI?.toast('Please enter the permission context / conditions before saving.', 'warning');
				return false;
			}
		}
		return true;
	};

	const handleSave = async () => {
		if (!spec) return;
		const bundles: Array<Record<string, unknown>> = [];

		// 1. Existing story updates
		for (const st of loadedStories) {
			const ed = edits[st.story_id] ?? {
				story_title: st.story_title || '',
				direct_quote: st.direct_quote || '',
				caption: st.caption || '',
				consent_status: st.consent_status || 'yes',
				consent_notes: st.consent_notes || '',
			};
			if (ed.consent_status === 'context' && !ed.consent_notes.trim()) {
				window.EEMTS_UI?.toast(
					`Story ${String(st.story_number).padStart(2, '0')}: Please enter permission context notes when Conditional is selected.`,
					'warning',
				);
				return;
			}
			if (!ed.caption.trim()) {
				window.EEMTS_UI?.toast(`Story ${String(st.story_number).padStart(2, '0')}: Story testimony cannot be empty.`, 'warning');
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
		}

		// 2. New story from wizard
		if (wizardOpen) {
			if (!validateStep(2) || !validateStep(3)) return;
			const chainArr = activeArch.isMultiplication
				? [beats.gen1 || '', beats.gen2 || '', beats.gen3 || '', beats.gen4 || ''].map((s) => s.trim())
				: [];

			setSaving(true);
			setSaveLabel('Compressing & Saving...');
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
					window.EEMTS_UI?.toast(`Selected photos exceed the ${maxMb} MB limit. Please upload fewer photos at once.`, 'danger');
					setSaving(false);
					setSaveLabel('Save Story');
					return;
				}
				const encodedVideos: EemtsEncodedFile[] = [];
				for (const vf of videos) {
					totalBytes += vf.size || 0;
					if (totalBytes > maxMb * 1024 * 1024) {
						window.EEMTS_UI?.toast(`Total upload size exceeds ${maxMb} MB limit.`, 'danger');
						setSaving(false);
						setSaveLabel('Save Story');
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
				window.EEMTS_UI?.toast('Failed to process selected media files.', 'danger');
				setSaving(false);
				setSaveLabel('Save Story');
				return;
			}
		}

		setSaving(true);
		setSaveLabel('Saving...');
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
			window.EEMTS_UI?.toast('EE Story saved successfully!', 'success');
			spec.onSaved?.();
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : 'Failed to save story.', 'danger');
		} finally {
			setSaving(false);
			setSaveLabel('Save Story');
		}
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
		vitalityScore === 4 ? 'Vivid EE Story' : vitalityScore >= 2 ? 'Coming alive' : vitalityScore === 1 ? 'Good start' : 'Getting started';

	const videoBytes = videos.reduce((s, f) => s + (f.size || 0), 0);
	const videoOver = videoBytes > maxMb * 1024 * 1024;
	const hasSpeech = Boolean((window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition);
	const isLowData = Boolean(window.EEMTS_UI?.isLowDataMode?.());
	const activeLocale = window.EEMTS_I18N?.getLocale?.() ?? 'en-US';

	const modalTitle = canEdit
		? `EE Story Studio — ${recordType === 'implementation' ? 'Implementation' : 'Workshop'} (${code})`
		: `EE Story Reader — ${code}`;

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={modalTitle}
			size="xl"
			actions={
				canEdit && !loading && !loadError ? (
					<div className="tw-flex tw-justify-end tw-gap-2 tw-w-full">
						<Button variant="outline" size="sm" disabled={saving} onClick={onClose}>
							{tr('Close')}
						</Button>
						<Button variant="primary" size="sm" disabled={saving} onClick={() => void handleSave()}>
							{saving ? saveLabel : tr('Save Story')}
						</Button>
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
			) : !canEdit ? (
				/* ===================================================================== */
				/* A. READ-ONLY STORY READER                                             */
				/* ===================================================================== */
				loadedStories.length === 0 ? (
					<div className="tw-text-center tw-text-eemts-muted-text tw-py-8 eemts-ui-small">
						No field stories have been submitted for <strong>{code}</strong> yet.
					</div>
				) : (
					<div>
						<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2 tw-mb-4 tw-pb-3 tw-border-0 tw-border-b tw-border-solid tw-border-eemts-border eemts-ui-small tw-text-eemts-muted-text">
							<span className={recordType === 'implementation' ? 'eemts-badge-green' : 'eemts-badge-blue'}>
								{recordType === 'implementation' ? 'Church Implementation' : 'Training Workshop'}
							</span>
							{parentMeta.program_name && <strong className="tw-text-eemts-text">{parentMeta.program_name}</strong>}
							{parentMeta.nation && <NationBadge nation={parentMeta.nation} />}
							{parentMeta.host && <span>{`· ${parentMeta.host}`}</span>}
						</div>

						<div className="tw-flex tw-flex-col tw-gap-6">
							{loadedStories.map((st) => {
								const arch = storiesApi?.findArchetype(recordType, st.story_type || '') ?? FALLBACK_ARCH;
								const chainArr = Array.isArray(st.structured_beats?.chain) ? st.structured_beats.chain : [];
								const seenUrls = new Set<string>();
								const uniqueMedia = (st.media_files || []).filter((m) => {
									const uKey = String(m.url || m.name || '').trim();
									if (!uKey || seenUrls.has(uKey)) return false;
									seenUrls.add(uKey);
									return true;
								});
								const driveIdMatch = st.drive_folder_url?.match(/\/folders\/([a-zA-Z0-9_-]+)/);

								return (
									<article key={st.story_id} className="eemts-reader-article">
										<div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2 tw-mb-2">
											<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
												<span className="eemts-badge-gray">{`Story ${String(st.story_number).padStart(2, '0')}`}</span>
												{st.story_type && <span className="eemts-soft-badge">{arch.title}</span>}
												{st.subject_role && <span className="eemts-soft-badge">{st.subject_role.replace(/_/g, ' ')}</span>}
												{st.story_date && <span className="eemts-ui-small tw-text-eemts-muted-text eemts-tabular">{`· ${st.story_date}`}</span>}
												{st.submitted_by && (
													<span className="eemts-ui-small tw-text-eemts-muted-text">
														· Submitted by <strong className="tw-text-eemts-text">{st.submitted_by}</strong>
													</span>
												)}
											</div>
											<ConsentBadge status={st.consent_status} />
										</div>

										{st.story_title && (
											<h4 className="tw-font-semibold tw-text-eemts-text tw-mb-2 tw-text-fs-lg" translate="no">
												{st.story_title}
											</h4>
										)}

										{st.consent_status === 'context' && st.consent_notes && (
											<div className="eemts-ui-small tw-p-2 tw-rounded-eemts-pill tw-mb-4 eemts-consent-context-note">
												<strong>Permission Context:</strong> {st.consent_notes}
											</div>
										)}

										{chainArr.length > 0 && (
											<div className="tw-mb-4">
												<MultiplicationChain chain={chainArr} />
											</div>
										)}

										{st.direct_quote && (
											<blockquote className="eemts-reader-quote tw-mb-4">{`“${st.direct_quote}”`}</blockquote>
										)}

										{activeLocale !== 'en-US' && st.caption && (
											<div className="tw-p-4 tw-rounded-eemts-pill tw-mb-4 eemts-ui-small eemts-translated-callout">
												<div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2 tw-mb-1">
													<strong className="eemts-text-blue">{`Translated (${activeLocale})`}</strong>
													<span className="eemts-provenance-pill">
														<Icon name="sparkles" className="eemts-icon-xs" /> Translated · EEI Glossary Verified
													</span>
												</div>
												<div className="tw-mt-1">{tr(st.caption)}</div>
											</div>
										)}

										<div className="eemts-reader-body tw-mb-4" style={{ whiteSpace: 'pre-line' }}>
											{st.caption || ''}
										</div>

										<div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-4">
											<Button
												variant="outline"
												size="sm"
												onClick={() =>
													window.EEMTS_UI?.shareContent?.({
														title: st.story_title || `${code} Field Story`,
														text: (st.direct_quote || st.caption || '').slice(0, 180),
														url: window.location.href,
													})
												}
											>
												<Icon name="share2" className="eemts-icon-xs" /> Share Story
											</Button>
											{st.drive_folder_url && (
												<>
													<a
														href={st.drive_folder_url}
														target="_blank"
														rel="noopener noreferrer"
														className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold"
													>
														<Icon name="folderOpen" className="eemts-icon-xs eemts-text-blue" /> Open Google Drive Story Folder
														<Icon name="externalLink" className="eemts-icon-xs" />
													</a>
													<Button variant="light-blue" size="sm" disabled={syncingDrive} onClick={() => void handleSyncDrive()}>
														<Icon name="refresh" className="eemts-icon-xs" />
														{syncingDrive ? 'Syncing Drive...' : 'Sync Media & Notes From Drive'}
													</Button>
												</>
											)}
										</div>

										{uniqueMedia.length > 0 ? (
											<div className="eemts-reader-gallery">
												{uniqueMedia.map((m, idx) => (
													<ReaderMediaCard key={`${m.id || idx}-${m.url || ''}`} media={m} lowData={isLowData} />
												))}
											</div>
										) : driveIdMatch?.[1] ? (
											<div className="tw-mt-2 tw-rounded-eemts-pill tw-overflow-hidden tw-border tw-border-solid tw-border-eemts-border">
												<iframe
													src={`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(driveIdMatch[1])}#grid`}
													style={{ width: '100%', height: 320, border: 0 }}
													loading="lazy"
													title="Google Drive Story Folder"
												/>
											</div>
										) : null}
									</article>
								);
							})}
						</div>
					</div>
				)
			) : (
				/* ===================================================================== */
				/* B. EDITABLE EE STORY STUDIO                                           */
				/* ===================================================================== */
				<div>
					{loadedStories.length > 0 && (
						<div className="tw-mb-6">
							<div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2 tw-mb-3">
								<span className="eemts-ui-small tw-font-semibold eemts-text-blue tw-uppercase" style={{ letterSpacing: 'var(--ee-tracking-caps)' }}>
									{`Submitted Stories (${loadedStories.length})`}
								</span>
								{!wizardOpen && (
									<Button variant="primary" size="sm" onClick={() => setWizardOpen(true)}>
										<Icon name="plus" className="eemts-icon-xs" /> {`Add Story ${String(nextStoryNum).padStart(2, '0')} (Any Archetype)`}
									</Button>
								)}
							</div>

							{loadedStories.map((st, idx) => {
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
														<span className="eemts-badge-green">{`Story ${String(st.story_number).padStart(2, '0')}`}</span>
														<span className="eemts-soft-badge">{arch.title}</span>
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
																	<Icon name="folderOpen" className="eemts-icon-xs" /> Drive
																</a>
																<Button variant="outline" size="sm" disabled={syncingDrive} onClick={() => void handleSyncDrive()}>
																	<Icon name="refresh" className="eemts-icon-xs" /> Sync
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
													</div>
												</div>
												<h6 className="eemts-card-title tw-mb-2" translate="no">{st.story_title || parentMeta.host || arch.title}</h6>
												{st.direct_quote && <blockquote className="eemts-gov-quote tw-mb-2">{`“${st.direct_quote}”`}</blockquote>}
												{st.caption && (
													<p className="eemts-gov-story-excerpt tw-mb-0" style={{ whiteSpace: 'pre-line' }}>
														{st.caption}
													</p>
												)}
											</div>
										</article>

										{isEditing && (
											<div className="eemts-card tw-p-4 tw-mb-2">
												<div className="tw-grid tw-grid-cols-12 tw-gap-3 tw-mb-3">
													<div className="tw-col-span-12 md:tw-col-span-6">
														<Label htmlFor={`${uid}-et-${st.story_id}`}>Story Headline</Label>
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
														<Label htmlFor={`${uid}-eq-${st.story_id}`}>Pull-Quote (Optional)</Label>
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
														<Label htmlFor={`${uid}-ec-${st.story_id}`}>Authentic Story Testimony</Label>
														<textarea
															id={`${uid}-ec-${st.story_id}`}
															className={controlClass('textarea', true)}
															rows={3}
															value={ed.caption}
															onChange={(e) =>
																setEdits((prev) => ({ ...prev, [st.story_id]: { ...ed, caption: e.target.value } }))
															}
														/>
													</div>
													<div className="tw-col-span-12 md:tw-col-span-5">
														<Label htmlFor={`${uid}-ecs-${st.story_id}`}>Photo/Video &amp; Name Permission</Label>
														<select
															id={`${uid}-ecs-${st.story_id}`}
															className={controlClass('select', true)}
															value={ed.consent_status}
															onChange={(e) =>
																setEdits((prev) => ({ ...prev, [st.story_id]: { ...ed, consent_status: e.target.value } }))
															}
														>
															<option value="yes">Yes — Permission Granted</option>
															<option value="no">No — Keep Private / Internal Only</option>
															<option value="context">Conditional — Specific Context</option>
														</select>
													</div>
													<div className="tw-col-span-12 md:tw-col-span-7">
														<Label htmlFor={`${uid}-ecn-${st.story_id}`}>Permission Context / Notes</Label>
														<input
															id={`${uid}-ecn-${st.story_id}`}
															type="text"
															className={controlClass('input', true)}
															placeholder="Optional details or conditions for sharing..."
															value={ed.consent_notes}
															onChange={(e) =>
																setEdits((prev) => ({ ...prev, [st.story_id]: { ...ed, consent_notes: e.target.value } }))
															}
														/>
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
						<div>
							<div className="eemts-studio-authentic-banner tw-mb-4">
								<Icon name="sparkles" className="eemts-icon-sm tw-shrink-0" />
								<div>
									<strong>Write in your own voice — no AI needed.</strong> Every encounter is unique; share honestly in your own words what God did in the field.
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
											setStep(num);
										}}
									>
										<span>{num}</span> {label}
									</button>
								))}
							</div>

							<div className="tw-grid tw-grid-cols-12 tw-gap-6">
								{/* LEFT PANE: GUIDED INTERACTIVE BEATS */}
								<div className="tw-col-span-12 lg:tw-col-span-7">
									{step === 1 && (
										<div className="eemts-studio-pane">
											<div className="tw-flex tw-items-center tw-justify-between tw-mb-2 tw-gap-2">
												<h6 className="tw-font-semibold eemts-text-blue tw-mb-0">
													{`What kind of ${recordType === 'implementation' ? 'Implementation' : 'Workshop'} story is Story ${String(nextStoryNum).padStart(2, '0')}?`}
												</h6>
												<span className="eemts-ui-small tw-text-eemts-muted-text">Pick freely — duplicates allowed</span>
											</div>
											<div className="eemts-arch-grid tw-mb-4">
												{archetypes.map((a) => (
													<button
														key={a.key}
														type="button"
														className={`eemts-arch-card${activeArch.key === a.key ? ' is-selected' : ''}`}
														onClick={() => {
															setArchKey(a.key);
															setBeats({});
															setCaptionEditedManually(false);
														}}
													>
														<div className="tw-text-start">
															<div className="eemts-arch-title">{a.title}</div>
															{a.short && <div className="eemts-arch-sub">{a.short}</div>}
														</div>
													</button>
												))}
											</div>

											<div className="eemts-ui-label tw-mb-2">Who is at the center of this story?</div>
											<div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-4">
												{subjectRoles.map((r) => (
													<button
														key={r.key}
														type="button"
														className={`eemts-role-chip${subjectRole === r.key ? ' is-selected' : ''}`}
														onClick={() => setSubjectRole(r.key)}
													>
														{r.label}
													</button>
												))}
											</div>

											<div>
												<Label htmlFor={`${uid}-title`}>
													Short Story Headline <span className="tw-text-eemts-muted-text tw-font-normal">(optional)</span>
												</Label>
												<input
													id={`${uid}-title`}
													type="text"
													className={controlClass('input')}
													placeholder="e.g. From Quiet Usher to Bold Witness on Day 2"
													value={titleInput}
													onChange={(e) => setTitleInput(e.target.value)}
												/>
											</div>
										</div>
									)}

									{step === 2 && (
										<div className="eemts-studio-pane">
											<div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2 tw-mb-3">
												<h6 className="tw-font-semibold eemts-text-blue tw-mb-0">Walk Through What Happened</h6>
												<div className="tw-flex tw-items-center tw-gap-2">
													<Button variant="outline" size="sm" onClick={() => setShowExample((v) => !v)}>
														<Icon name="eye" className="eemts-icon-xs" /> {showExample ? 'Hide Example' : 'See Vivid Example'}
													</Button>
													<Button variant="outline" size="sm" onClick={() => setFreeWrite((v) => !v)}>
														{freeWrite ? 'Guided Beats' : 'Free-Write Mode'}
													</Button>
												</div>
											</div>

											{showExample && (activeArch.dryExample || activeArch.vividExample) && (
												<div className="eemts-example-drawer tw-mb-4">
													{activeArch.dryExample && (
														<div className="eemts-ui-small tw-mb-2">
															<strong className="tw-text-eemts-danger">Instead of:</strong> {activeArch.dryExample}
														</div>
													)}
													{activeArch.vividExample && (
														<div className="eemts-ui-small">
															<strong className="eemts-text-blue">Try this:</strong> {activeArch.vividExample}
														</div>
													)}
												</div>
											)}

											{!freeWrite && activeArch.beats.length > 0 && (
												<div className="tw-flex tw-flex-col tw-gap-3 tw-mb-4">
													{activeArch.beats.map((b) => (
														<div key={b.key}>
															<Label htmlFor={`${uid}-beat-${b.key}`}>{b.label}</Label>
															<input
																id={`${uid}-beat-${b.key}`}
																type="text"
																className={controlClass('input', true)}
																placeholder={b.placeholder}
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
														Memorable Quote They Spoke{' '}
														<span className="tw-text-eemts-muted-text tw-font-normal">(Optional — makes stories shine)</span>
													</Label>
													{hasSpeech && (
														<button
															ref={quoteMicRef}
															type="button"
															className="eemts-mic-btn"
															title="Dictate quote"
															aria-label="Dictate quote"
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
													placeholder="Exact sentence someone shared in their own words..."
													value={quoteInput}
													onChange={(e) => setQuoteInput(e.target.value)}
												/>
											</div>

											<div>
												<div className="tw-flex tw-items-center tw-justify-between tw-mb-1">
													<Label htmlFor={`${uid}-caption`} className="tw-mb-0">
														Full Editable Story <span className="tw-text-eemts-danger">*</span>
													</Label>
													{hasSpeech && (
														<button
															ref={captionMicRef}
															type="button"
															className="eemts-mic-btn"
															title="Dictate full story"
															aria-label="Dictate full story"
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
													placeholder={`Share what happened in your own authentic words (min. ${minWords} words)...`}
													value={captionInput}
													onChange={(e) => {
														setCaptionEditedManually(true);
														setCaptionInput(e.target.value);
													}}
												/>
											</div>
										</div>
									)}

									{step === 3 && (
										<div className="eemts-studio-pane">
											{activeArch.photoTip && (
												<div className="eemts-shot-tip-box tw-mb-4 eemts-ui-small">{activeArch.photoTip}</div>
											)}

											<div className="tw-mb-4">
												<div className="tw-flex tw-justify-between tw-items-center tw-mb-1">
													<Label htmlFor={`${uid}-photos`} className="tw-mb-0">
														Photos / Pictures <span className="tw-text-eemts-danger">*</span>
													</Label>
													<span className="eemts-soft-badge">{`${photos.length} photo(s) selected`}</span>
												</div>
												<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-2">
													At least <strong>1 photo</strong> is required. Photos auto-compress for low-internet connections.
												</p>
												<input
													id={`${uid}-photos`}
													type="file"
													className={controlClass('input', true)}
													multiple
													accept="image/jpeg,image/png,image/webp,image/gif"
													onChange={handlePhotoSelect}
												/>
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
																		placeholder="Optional 1-line photo caption..."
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
																	{p.isCover ? 'Cover' : 'Set Cover'}
																</Button>
															</div>
														))}
													</div>
												)}
											</div>

											<div className="tw-mb-4">
												<div className="tw-flex tw-justify-between tw-items-center tw-mb-1">
													<Label htmlFor={`${uid}-videos`} className="tw-mb-0">
														Video Testimony <span className="eemts-badge-gray">Optional</span>
													</Label>
													<span className={videoOver ? 'eemts-badge-red' : 'eemts-soft-badge'}>
														{`${formatMb(videoBytes)} / ${maxMb} MB`}
													</span>
												</div>
												<input
													id={`${uid}-videos`}
													type="file"
													className={controlClass('input', true)}
													multiple
													accept="video/mp4,video/quicktime,video/webm"
													onChange={(e) => setVideos(Array.from(e.target.files || []))}
												/>
												<div className="eemts-ui-small tw-text-eemts-muted-text tw-mt-1">
													Keep clips short (30–60 sec) for smooth uploads on mobile data.
												</div>
											</div>

											<div className="eemts-consent-box tw-p-4">
												<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text tw-mb-1 tw-flex tw-items-center tw-gap-1">
													<Icon name="shieldCheck" className="eemts-icon-xs eemts-text-blue" />
													<span>
														Photo, Video &amp; Name Permission / Child Safeguarding <span className="tw-text-eemts-danger">*</span>
													</span>
												</div>
												<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-3">
													Confirm whether permission has been obtained to share the photo/video and/or name of the person(s) featured:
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
																onChange={() => setConsent(val)}
															/>
															<div>
																<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{heading}</div>
																<div className="tw-text-eemts-muted-text tw-text-fs-xs">
																	{desc}
																</div>
															</div>
														</label>
													))}
												</div>
												{consent === 'context' && (
													<div className="tw-mt-3">
														<Label htmlFor={`${uid}-cnotes`}>
															Permission Context / Details <span className="tw-text-eemts-danger">*</span>
														</Label>
														<textarea
															id={`${uid}-cnotes`}
															className={controlClass('textarea', true)}
															rows={2}
															placeholder="Explain clearly what permission covers..."
															value={consentNotes}
															onChange={(e) => setConsentNotes(e.target.value)}
														/>
													</div>
												)}
											</div>
										</div>
									)}

									<div className="tw-flex tw-justify-between tw-items-center tw-mt-4 tw-pt-3 tw-border-0 tw-border-t tw-border-solid tw-border-eemts-border">
										{step > 1 ? (
											<Button variant="outline" size="sm" onClick={() => setStep((s) => (s === 3 ? 2 : 1))}>
												<Icon name="chevronLeft" className="eemts-icon-xs" /> Previous Step
											</Button>
										) : (
											<span />
										)}
										{step < 3 && (
											<Button
												variant="primary"
												size="sm"
												onClick={() => {
													if (validateStep(step)) setStep((s) => (s === 1 ? 2 : 3));
												}}
											>
												Next Step <Icon name="chevronRight" className="eemts-icon-xs" />
											</Button>
										)}
									</div>
								</div>

								{/* RIGHT PANE: LIVE STORY PREVIEW & VITALITY METER */}
								<div className="tw-col-span-12 lg:tw-col-span-5">
									<div className="eemts-live-story-card">
										<div className="tw-flex tw-items-center tw-justify-between tw-mb-2">
											<span className="eemts-section-eyebrow">LIVE STORY PREVIEW</span>
											<span className={words >= minWords ? 'eemts-badge-green-soft' : 'eemts-soft-badge'}>
												{`${words} / ${minWords} words`}
											</span>
										</div>
										<div className="tw-flex tw-flex-wrap tw-gap-1 tw-mb-2">
											<span className="eemts-soft-badge">{activeArch.title}</span>
											{subjectRole && <span className="eemts-soft-badge">{subjectRole.replace(/_/g, ' ')}</span>}
										</div>
										<h6 className="tw-font-semibold tw-text-eemts-text tw-mb-2" translate="no">
											{titleInput.trim() || 'Your EE Story Preview'}
										</h6>
										{quoteInput.trim() && (
											<div className="eemts-reader-quote tw-mb-2">{`“${quoteInput.trim()}”`}</div>
										)}
										<div className="eemts-live-story-text tw-mb-4" style={{ whiteSpace: 'pre-line' }}>
											{captionInput.trim() ? (
												captionInput
											) : (
												<span className="tw-text-eemts-muted-text">
													As you answer the guided beats on the left, your authentic testimony comes to life here.
												</span>
											)}
										</div>

										<div className="eemts-vitality-box">
											<div className="tw-flex tw-items-center tw-justify-between tw-mb-2">
												<span className="eemts-ui-small tw-font-semibold tw-text-eemts-text">Story Vitality</span>
												<span className="eemts-ui-small tw-font-semibold eemts-text-blue">{vitalityLabel}</span>
											</div>
											<div className="eemts-vitality-grid">
												<span className={`eemts-vpill${vitality.hasHuman ? ' is-lit' : ''}`}>Human Focus</span>
												<span className={`eemts-vpill${vitality.hasArc ? ' is-lit' : ''}`}>Before &rarr; After</span>
												<span className={`eemts-vpill${vitality.hasDetail ? ' is-lit' : ''}`}>Field Depth</span>
												<span className={`eemts-vpill${vitality.hasVoice ? ' is-lit' : ''}`}>Authentic Voice</span>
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
