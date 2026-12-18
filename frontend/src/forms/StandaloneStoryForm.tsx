/**
 * Standalone Field Story composer / editor (Item #3).
 * Creates or updates testimonies not tied to a workshop or implementation (record_type = 'standalone'),
 * with draft/publish status, EE Story Coach guidance, safeguarding consent, custom fields, and local autosave.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { getGovernanceHub } from '../governance';
import { tr, useLocaleVersion } from '../i18n';
import { getLegacy } from '../legacy';
import { Alert, Button, DateField, FieldError, Label, Modal, SelectField, controlClass } from '../ui';
import { confirmAsk as confirm, editableNations, focusFirstInvalid } from './common';
import { CustomFieldsSection } from './customFields/CustomFieldsSection';
import {
	fieldsForEntity,
	initialCustomFieldValues,
	readBootstrapCustomFields,
	validateCustomFields,
	type CustomFieldErrors,
	type CustomFieldValues,
} from './customFields/model';
import { emptyStory, encodeStoryMedia, storyBundle, storyDirty, type StoryDraft, type StoryErrors } from './story/model';
import { defaultStoryPicks, storyArchetype, StoryFields } from './story/StoryFields';
import {
	STORY_CATEGORIES,
	clearStandaloneAutosave,
	loadStandaloneAutosave,
	saveStandaloneAutosave,
	todayIsoDate,
	validateStandaloneStory,
	type StandaloneAutosavePayload,
	type StandaloneMetaErrors,
	type StandaloneStoryCategory,
	type StandaloneStoryMeta,
} from './story/standaloneModel';
import { findProgram, nationZones, type FormProgram } from './workshop/model';

export interface StandaloneStoryRequest {
	nation?: string;
	programId?: number | string;
	editCode?: string;
	initial?: Record<string, unknown>;
}

export function StandaloneStoryForm({ request, onClose }: { request: StandaloneStoryRequest; onClose: () => void }) {
	useLocaleVersion();
	const uid = useId();
	const legacy = getLegacy();
	const legacyState = legacy.getState();
	const ctx = (legacyState.context ?? {}) as Record<string, unknown>;
	const activeNation = String(legacyState.activeNation || '');
	const programs = (legacyState.programs ?? []) as FormProgram[];
	const nations = editableNations();
	const isEdit = Boolean(request.editCode);
	const existingImageCount = useMemo(() => {
		const media = request.initial?.mediaFiles;
		if (!Array.isArray(media)) return 0;
		return media.filter((item) => {
			if (!item || typeof item !== 'object') return false;
			const entry = item as { mediaKind?: unknown; mime_type?: unknown };
			if (entry.mediaKind === 'video') return false;
			const mime = String(entry.mime_type || '').toLowerCase();
			if (mime.startsWith('video/')) return false;
			return true;
		}).length;
	}, [request.initial]);

	const initialMeta = useMemo<StandaloneStoryMeta>(() => {
		const init = request.initial ?? {};
		const defNation = String(
			init.nation ||
				request.nation ||
				(activeNation && activeNation !== 'ALL_REGION' && activeNation !== 'ALL' ? activeNation : '') ||
				String(ctx.userNation || ctx.nation || '') ||
				nations[0] ||
				'',
		);
		const defProg = String(init.programId ?? request.programId ?? '0');
		return {
			code: request.editCode,
			storyId: init.storyId ? Number(init.storyId) : undefined,
			nation: defNation,
			zoneId: String(init.zoneId ?? '0'),
			programId: defProg,
			storyCategory: (String(init.storyCategory || 'general') as StandaloneStoryCategory) || 'general',
			storyDate: String(init.storyDate || todayIsoDate()),
			location: String(init.location || ''),
			status: init.status === 'draft' ? 'draft' : 'published',
		};
	}, [request, nations, activeNation, ctx.userNation, ctx.nation]);

	const [meta, setMeta] = useState<StandaloneStoryMeta>(initialMeta);
	const selectedProg = findProgram(programs, meta.programId);
	const category = String(selectedProg?.category || 'adult');

	const [story, setStory] = useState<StoryDraft>(() => {
		const init = request.initial ?? {};
		const picks = defaultStoryPicks('workshop', category);
		return {
			...emptyStory(String(init.storyType || picks.type), String(init.subjectRole || picks.role)),
			title: String(init.storyTitle || ''),
			quote: String(init.directQuote || ''),
			caption: String(init.caption || ''),
			beats: (init.structuredBeats && typeof init.structuredBeats === 'object' ? init.structuredBeats : {}) as Record<string, string>,
			consent: (String(init.consentStatus || '') as StoryDraft['consent']) || '',
			consentNotes: String(init.consentNotes || ''),
		};
	});

	const [customValues, setCustomValues] = useState<CustomFieldValues>(() => initialCustomFieldValues(request.initial?.customFields));
	const [customErrors, setCustomErrors] = useState<CustomFieldErrors>({});
	const [metaErrors, setMetaErrors] = useState<StandaloneMetaErrors>({});
	const [storyErrors, setStoryErrors] = useState<StoryErrors>({});
	const [formError, setFormError] = useState('');
	const [busy, setBusy] = useState<string | null>(null);
	const [savedDraftPrompt, setSavedDraftPrompt] = useState<StandaloneAutosavePayload | null>(() =>
		isEdit ? null : loadStandaloneAutosave(),
	);
	const dirty = useRef(false);
	const asking = useRef(false);

	const activeCustomFields = fieldsForEntity(readBootstrapCustomFields(), 'story', {
		programId: meta.programId === '0' ? 0 : meta.programId,
		nation: meta.nation,
	});
	const zones = nationZones(window.EEMTS_DEEP_HIERARCHY?.zones ?? [], meta.nation);

	useEffect(() => {
		if (isEdit) return;
		if (!dirty.current && !storyDirty(story)) return;
		saveStandaloneAutosave({
			savedAt: Date.now(),
			meta,
			story: {
				type: story.type,
				role: story.role,
				title: story.title,
				quote: story.quote,
				beats: story.beats,
				caption: story.caption,
				consent: story.consent,
				consentNotes: story.consentNotes,
			},
			customValues,
		});
	}, [isEdit, meta, story, customValues]);

	const restoreAutosave = () => {
		if (!savedDraftPrompt) return;
		setMeta((prev) => ({ ...prev, ...savedDraftPrompt.meta }));
		setStory((prev) => ({
			...prev,
			type: savedDraftPrompt.story.type || prev.type,
			role: savedDraftPrompt.story.role || prev.role,
			title: savedDraftPrompt.story.title || '',
			quote: savedDraftPrompt.story.quote || '',
			beats: savedDraftPrompt.story.beats || {},
			caption: savedDraftPrompt.story.caption || '',
			consent: (savedDraftPrompt.story.consent as StoryDraft['consent']) || '',
			consentNotes: savedDraftPrompt.story.consentNotes || '',
		}));
		setCustomValues(savedDraftPrompt.customValues || {});
		setSavedDraftPrompt(null);
		dirty.current = true;
	};

	const dismissAutosave = () => {
		clearStandaloneAutosave();
		setSavedDraftPrompt(null);
	};

	const requestClose = useCallback(async () => {
		if (busy || asking.current) return;
		if (dirty.current || storyDirty(story)) {
			asking.current = true;
			const ok = await confirm(tr('Discard Unsaved Changes?'), tr('You have unsaved story edits in progress. Close anyway?'), tr('Discard'), true);
			asking.current = false;
			if (!ok) return;
		}
		onClose();
	}, [busy, story, onClose]);

	const submit = async (publishMode: 'draft' | 'published') => {
		if (busy || asking.current) return;
		setFormError('');
		const { metaErrors: mErrs, storyErrors: sErrs } = validateStandaloneStory(meta, story, publishMode, existingImageCount);
		const cfErrs = publishMode === 'published' ? validateCustomFields(activeCustomFields, customValues) : {};
		setMetaErrors(mErrs);
		setStoryErrors(sErrs);
		setCustomErrors(cfErrs);

		if (Object.keys(mErrs).length || Object.keys(sErrs).length || Object.keys(cfErrs).length) {
			setFormError(tr('Please fix the highlighted fields.'));
			focusFirstInvalid();
			return;
		}

		setBusy(publishMode === 'draft' ? tr('Saving Draft...') : tr('Publishing Story...'));
		try {
			let files: EemtsEncodedFile[] = [];
			if (story.photos.length > 0 || story.videos.length > 0) {
				const compress = window.EEMTS_UI?.compressImageFile;
				if (!compress) throw new Error(tr('Photo compression is unavailable. Reload and try again.'));
				const encoded = await encodeStoryMedia(story, compress, setBusy);
				if ('error' in encoded) {
					setStoryErrors({ media: encoded.error });
					setFormError(encoded.error);
					return;
				}
				files = encoded.files;
			}

			const bundle = storyBundle(story, storyArchetype('workshop', story.type), files);
			const payload = {
				nation: meta.nation,
				zoneId: Number(meta.zoneId || 0),
				programId: Number(meta.programId || 0),
				storyCategory: meta.storyCategory,
				storyDate: meta.storyDate,
				location: meta.location.trim(),
				status: publishMode,
				stories: [bundle],
				...(activeCustomFields.length ? { custom_fields: customValues } : {}),
			};

			const endpoint = isEdit ? `/stories/standalone/${encodeURIComponent(String(request.editCode))}` : '/stories/standalone';
			const res = await legacy.apiFetch<{ queued?: boolean; code?: string } | null>(endpoint, {
				method: 'POST',
				body: JSON.stringify(payload),
			});

			clearStandaloneAutosave();
			dirty.current = false;
			onClose();
			if (res?.queued) {
				window.EEMTS_UI?.toast(tr('Saved offline — story will upload automatically when connection returns.'), 'warning');
			} else {
				window.EEMTS_UI?.toast(
					publishMode === 'draft' ? tr('Story draft saved.') : tr('Field story published!'),
					'success',
				);
			}
			await getGovernanceHub()?.reload?.();
		} catch (err) {
			const msg = err instanceof Error && err.message ? err.message : tr('Unable to save field story.');
			setFormError(msg);
			window.EEMTS_UI?.toast(msg, 'danger');
		} finally {
			setBusy(null);
		}
	};

	return (
		<Modal
			open
			size="lg"
			onClose={() => void requestClose()}
			title={isEdit ? `${tr('Edit Field Story')} — ${request.editCode}` : tr('New Field Story')}
			actions={
				<>
					<Button variant="outline" size="sm" onClick={() => void requestClose()} disabled={Boolean(busy)}>
						{tr('Cancel')}
					</Button>
					<Button variant="outline" size="sm" onClick={() => void submit('draft')} disabled={Boolean(busy)}>
						{tr('Save Draft')}
					</Button>
					<Button variant="primary" size="sm" onClick={() => void submit('published')} disabled={Boolean(busy)} aria-busy={Boolean(busy)}>
						{busy ?? tr('Publish Story')}
					</Button>
				</>
			}
		>
			<div className="eemts-rx-form">
				{savedDraftPrompt && (
					<Alert tone="warning" className="tw-mb-3">
						<div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2">
							<span>{tr('You have an unsaved field story draft from an earlier session.')}</span>
							<span className="tw-flex tw-gap-2">
								<Button variant="primary" size="sm" onClick={restoreAutosave}>
									{tr('Restore Draft')}
								</Button>
								<Button variant="outline" size="sm" onClick={dismissAutosave}>
									{tr('Discard')}
								</Button>
							</span>
						</div>
					</Alert>
				)}

				{formError && (
					<Alert tone="danger" className="tw-mb-3">
						{formError}
					</Alert>
				)}

				<fieldset disabled={Boolean(busy)}>
					<div className="tw-grid tw-grid-cols-12 tw-gap-2 sm:tw-gap-3 tw-mb-3 sm:tw-mb-4">
						<h3 className="tw-col-span-12 eemts-rx-form-section">{tr('Story Context')}</h3>
						<div className="tw-col-span-12 md:tw-col-span-6">
							<Label htmlFor={`${uid}-nation`}>
								{tr('Nation')} <span className="eemts-rx-danger-text">*</span>
							</Label>
							<SelectField
								id={`${uid}-nation`}
								aria-label={tr('Nation')}
								value={meta.nation}
								disabled={isEdit || nations.length <= 1}
								options={nations.map((n) => ({ value: n, label: n }))}
								onChange={(nation) => {
									dirty.current = true;
									setMeta((m) => ({ ...m, nation, zoneId: '0' }));
									setMetaErrors((e) => ({ ...e, nation: undefined }));
								}}
							/>
							<FieldError id={`${uid}-nation-err`}>{metaErrors.nation}</FieldError>
						</div>

						<div className="tw-col-span-12 md:tw-col-span-6">
							<Label htmlFor={`${uid}-cat`}>{tr('Story Category')}</Label>
							<SelectField
								id={`${uid}-cat`}
								aria-label={tr('Story Category')}
								value={meta.storyCategory}
								options={STORY_CATEGORIES.map((c) => ({ value: c.value, label: tr(c.label) }))}
								onChange={(v) => {
									dirty.current = true;
									setMeta((m) => ({ ...m, storyCategory: v as StandaloneStoryCategory }));
								}}
							/>
						</div>

						<div className="tw-col-span-12 md:tw-col-span-6">
							<Label htmlFor={`${uid}-program`}>{tr('EE Training Program (Optional)')}</Label>
							<SelectField
								id={`${uid}-program`}
								aria-label={tr('EE Training Program')}
								value={meta.programId}
								options={[
									{ value: '0', label: tr('General Field Ministry') },
									...programs.map((p) => ({ value: String(p.id), label: `${p.name} (${p.category})` })),
								]}
								onChange={(v) => {
									dirty.current = true;
									setMeta((m) => ({ ...m, programId: v }));
								}}
							/>
						</div>

						<div className="tw-col-span-12 md:tw-col-span-6">
							<Label htmlFor={`${uid}-date`}>
								{tr('Story Date')} <span className="eemts-rx-danger-text">*</span>
							</Label>
							<DateField
								id={`${uid}-date`}
								value={meta.storyDate}
								aria-invalid={Boolean(metaErrors.storyDate)}
								aria-describedby={metaErrors.storyDate ? `${uid}-date-err` : undefined}
								onChange={(v) => {
									dirty.current = true;
									setMeta((m) => ({ ...m, storyDate: v }));
									setMetaErrors((e) => ({ ...e, storyDate: undefined }));
								}}
							/>
							<FieldError id={`${uid}-date-err`}>{metaErrors.storyDate}</FieldError>
						</div>

						{zones.length > 0 && (
							<div className="tw-col-span-12 md:tw-col-span-6">
								<Label htmlFor={`${uid}-zone`}>{tr('Ministry Zone (Optional)')}</Label>
								<SelectField
									id={`${uid}-zone`}
									aria-label={tr('Ministry Zone')}
									value={meta.zoneId}
									options={[{ value: '0', label: tr('All Zones / National') }, ...zones.map((z) => ({ value: z.id, label: z.name }))]}
									onChange={(v) => {
										dirty.current = true;
										setMeta((m) => ({ ...m, zoneId: v }));
									}}
								/>
							</div>
						)}

						<div className={zones.length > 0 ? 'tw-col-span-12 md:tw-col-span-6' : 'tw-col-span-12'}>
							<Label htmlFor={`${uid}-loc`}>{tr('Church, City, or Community')}</Label>
							<input
								id={`${uid}-loc`}
								type="text"
								className={controlClass('input')}
								value={meta.location}
								placeholder="e.g. Grace Chapel — Kisumu"
								onChange={(e) => {
									dirty.current = true;
									setMeta((m) => ({ ...m, location: e.target.value }));
								}}
							/>
						</div>
					</div>

					<CustomFieldsSection
						fields={activeCustomFields}
						values={customValues}
						errors={customErrors}
						onChange={(k, v) => {
							dirty.current = true;
							setCustomValues((prev) => ({ ...prev, [k]: v }));
							if (customErrors[k]) setCustomErrors((prev) => ({ ...prev, [k]: '' }));
						}}
					/>

					<section className="eemts-card tw-p-3 sm:tw-p-4 tw-mt-3 sm:tw-mt-4" aria-label={tr('Story Studio')}>
						<StoryFields
							recordType="standalone"
							category={meta.storyCategory === 'youth_impact' ? 'kids' : category}
							existingCount={0}
							existingImageCount={existingImageCount}
							draft={story}
							onChange={(next) => {
								dirty.current = true;
								setStory(next);
								setStoryErrors({});
							}}
							errors={storyErrors}
						/>
					</section>
				</fieldset>
			</div>
		</Modal>
	);
}
