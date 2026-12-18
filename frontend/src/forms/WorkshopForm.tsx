/**
 * Add / Edit Workshop, React version of #eemtsWorkshopModal and its modals.js logic. Opened from any
 * part of the portal through EEMTS_Modals.openWorkshopModal(), which hands the request to
 * window.EEMTS_ReactForms (see FormsHost.tsx).
 *
 * Differences from the legacy form: field-level errors instead of toasts, every field labelled, and the
 * multiplication chain drawn as text. Saving, offline queueing and the after-save step are the same.
 */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { CustomFieldsSection } from './customFields/CustomFieldsSection';
import { fieldsForEntity, initialCustomFieldValues, readBootstrapCustomFields, validateCustomFields, type CustomFieldErrors, type CustomFieldValues } from './customFields/model';
import { DateField, FieldError, Modal } from '../ui';
import { tr, useLocaleVersion } from '../i18n';
import { getLegacy } from '../legacy';
import { LanguageOptions, afterSave, confirmAsk as confirm, WHOLE_NUMBER, editableNations, focusFirstInvalid, statusHint } from './common';
import { defaultStoryPicks, storyArchetype, StoryFields } from './story/StoryFields';
import { emptyStory, encodeStoryMedia, storyBundle, storyDirty, validateStory, type StoryDraft, type StoryErrors } from './story/model';
import {
	MIN_RECORD_DATE,
	WORKSHOP_STATUSES,
	findProgram,
	initialWorkshopValues,
	maxRecordDate,
	materialLabels,
	nationZones,
	saveConfirmations,
	validateWorkshop,
	workshopPayload,
	type FormProgram,
	type WorkshopErrors,
	type WorkshopField,
	type WorkshopValues,
} from './workshop/model';

export interface WorkshopRequest {
	row: Record<string, unknown> | null;
	programId: unknown;
	nation: string;
	startDate?: string;
}

export function WorkshopForm({ request, onClose }: { request: WorkshopRequest; onClose: () => void }) {
	useLocaleVersion();
	const uid = useId();
	const legacy = getLegacy();
	const programs = legacy.getState().programs as FormProgram[];
	const nations = editableNations();
	const existingStories = request.row ? Number(request.row.storyCount) || 0 : 0;

	const [values, setValues] = useState<WorkshopValues>(() => {
		const v = initialWorkshopValues(request.row, request.programId, request.nation, programs, nations, request.startDate ?? '');
		const zones = nationZones(window.EEMTS_DEEP_HIERARCHY?.zones ?? [], v.nation);
		return zones.some((z) => z.id === v.zoneId) ? v : { ...v, zoneId: '0' };
	});
	const prog = findProgram(programs, values.programId);
	const category = String(prog?.category || 'adult');
	const [story, setStory] = useState<StoryDraft>(() => {
		const picks = defaultStoryPicks('workshop', category);
		return emptyStory(picks.type, picks.role);
	});
	const [errors, setErrors] = useState<WorkshopErrors>({});
	const [customValues, setCustomValues] = useState<CustomFieldValues>(() => initialCustomFieldValues(request.row?.customFields));
	const [customErrors, setCustomErrors] = useState<CustomFieldErrors>({});
	const activeCustomFields = fieldsForEntity(readBootstrapCustomFields(), 'workshop', { programId: values.programId, nation: values.nation });
	const [storyErrors, setStoryErrors] = useState<StoryErrors>({});
	const [formError, setFormError] = useState('');
	const [gpsNote, setGpsNote] = useState('');
	const [busy, setBusy] = useState<string | null>(null);
	const dirty = useRef(false);
	const asking = useRef(false);

	const labels = materialLabels(prog, legacy.getCategoryLabels(category));
	const completed = values.status === 'Completed';
	const zones = nationZones(window.EEMTS_DEEP_HIERARCHY?.zones ?? [], values.nation);
	// 6.11.1: completing a workshop that has no story yet is two steps: (1) numbers and
	// materials, (2) the story. Both are sent together on Save.
	const twoStep = completed && existingStories === 0;
	const [completeStep, setCompleteStep] = useState<1 | 2>(1);
	useEffect(() => {
		if (!twoStep) setCompleteStep(1);
	}, [twoStep]);

	const goToStory = () => {
		const fieldErrors = validateWorkshop(values);
		setErrors(fieldErrors);
		if (Object.keys(fieldErrors).length) {
			setFormError(tr('Please fix the highlighted fields.'));
			focusFirstInvalid();
			return;
		}
		setFormError('');
		setCompleteStep(2);
	};

	const set = (field: WorkshopField, value: string) => {
		dirty.current = true;
		setValues((v) => {
			const next = { ...v, [field]: value };
			if (field === 'nation') next.zoneId = '0';
			return next;
		});
		if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
	};

	const changeStory = (next: StoryDraft) => {
		dirty.current = true;
		setStory(next);
		setStoryErrors({});
	};

	// A new program category changes the subject roles: start the story picks again (legacy behaviour).
	const lastCategory = useRef(category);
	useEffect(() => {
		if (lastCategory.current === category) return;
		lastCategory.current = category;
		const picks = defaultStoryPicks('workshop', category);
		setStory((s) => ({ ...s, role: picks.role }));
	}, [category]);

	const requestClose = useCallback(async () => {
		if (busy || asking.current) return;
		if (dirty.current || storyDirty(story)) {
			asking.current = true;
			const ok = await confirm('Discard Unsaved Changes?', 'You have unsaved changes. Are you sure you want to close without saving?', 'Discard', true);
			asking.current = false;
			if (!ok) return;
		}
		onClose();
	}, [busy, story, onClose]);

	const submit = async () => {
		if (busy || asking.current) return;
		if (twoStep && completeStep === 1) {
			goToStory();
			return;
		}
		setFormError('');
		const fieldErrors = validateWorkshop(values);
		const cfErrors = validateCustomFields(activeCustomFields, customValues);
		const needsStory = completed && existingStories === 0;
		const sErrors = needsStory ? validateStory(story, 'Completion') : {};
		setErrors(fieldErrors);
		setCustomErrors(cfErrors);
		setStoryErrors(sErrors);
		if (Object.keys(fieldErrors).length || Object.keys(cfErrors).length || Object.keys(sErrors).length) {
			if (twoStep && (Object.keys(fieldErrors).length || Object.keys(cfErrors).length)) setCompleteStep(1);
			setFormError(tr('Please fix the highlighted fields.'));
			focusFirstInvalid();
			return;
		}
		for (const c of saveConfirmations(values)) {
			asking.current = true;
			const ok = await confirm(tr(c.title), c.message, tr(c.label));
			asking.current = false;
			if (!ok) return;
		}

		setBusy(tr('Validating & Saving...'));
		try {
			let stories: Array<Record<string, unknown>> = [];
			if (needsStory) {
				const compress = window.EEMTS_UI?.compressImageFile;
				if (!compress) throw new Error('Photo upload is not available. Reload the portal and try again.');
				const media = await encodeStoryMedia(story, compress, setBusy);
				if ('error' in media) {
					setStoryErrors({ media: media.error });
					setFormError(media.error);
					return;
				}
				stories = [storyBundle(story, storyArchetype('workshop', story.type), media.files)];
			}
			const res = await legacy.apiFetch<{ queued?: boolean; code?: string } | null>('/workshops', {
				method: 'POST',
				body: JSON.stringify(workshopPayload(values, stories, activeCustomFields.length ? customValues : undefined)),
			});
			dirty.current = false;
			onClose();
			if (res?.queued) window.EEMTS_UI?.toast('Saved offline — queued for automatic sync when connection returns.', 'warning');
			else window.EEMTS_UI?.toast(completed ? 'Workshop & story saved successfully!' : 'Workshop saved successfully.', 'success');
			await afterSave({ type: 'workshop', status: values.status, code: res?.code || values.code, programId: Number(values.programId) });
		} catch (err) {
			const msg = err instanceof Error && err.message ? err.message : 'Error saving workshop.';
			setFormError(msg);
			window.EEMTS_UI?.toast(msg, 'danger');
		} finally {
			setBusy(null);
		}
	};

	const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
		if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
			e.preventDefault();
			void submit();
		}
	};

	const id = (f: string) => `${uid}-${f}`;
	const err = (f: WorkshopField) =>
		<FieldError id={id(`${f}-err`)}>{errors[f]}</FieldError>;
	const ctl = (f: WorkshopField, base = 'eemts-ui-control') => ({
		id: id(f),
		className: base,
		'aria-invalid': Boolean(errors[f]),
		'aria-describedby': errors[f] ? id(`${f}-err`) : undefined,
		value: values[f],
		onChange: (e: { target: { value: string } }) => set(f, e.target.value),
	});
	const numberCol = (f: WorkshopField, label: string, cls = 'tw-col-span-12 md:tw-col-span-4') => (
		<div className={cls}>
			<label className="eemts-ui-label" htmlFor={id(f)}>
				{label}
			</label>
			<input type="number" min={0} {...WHOLE_NUMBER} {...ctl(f)} />
			{err(f)}
		</div>
	);

	return (
		<Modal
			open
			size="lg"
			onClose={() => void requestClose()}
			onKeyDown={onKeyDown}
			title={request.row ? `${tr('Edit Workshop')} — ${values.code}` : tr('Add Workshop')}
			actions={
				<>
					<button type="button" className="eemts-ui-btn eemts-btn-outline" onClick={() => void requestClose()} disabled={Boolean(busy)}>
						{tr('Cancel')}
					</button>
					{twoStep && completeStep === 2 ? (
						<button type="button" className="eemts-ui-btn eemts-btn-outline" onClick={() => setCompleteStep(1)} disabled={Boolean(busy)}>
							{tr('Back')}
						</button>
					) : null}
					{twoStep && completeStep === 1 ? (
						<button type="button" className="eemts-ui-btn eemts-btn-primary tw-px-6" onClick={goToStory}>
							{tr('Next: Story')}
						</button>
					) : (
						<button type="button" className="eemts-ui-btn eemts-btn-primary tw-px-6" onClick={() => void submit()} disabled={Boolean(busy)} aria-busy={Boolean(busy)}>
							{busy ?? tr('Save Workshop')}
						</button>
					)}
				</>
			}
		>
			<form
				className="eemts-rx-form"
				noValidate
				onSubmit={(e) => {
					e.preventDefault();
					void submit();
				}}
			>
				{formError ? (
					<div className="eemts-ui-alert eemts-ui-alert-danger tw-py-2 tw-px-4 eemts-ui-small" role="alert" tabIndex={-1}>
						{formError}
					</div>
				) : null}
				<fieldset disabled={Boolean(busy)}>
					{twoStep ? (
						<ol className="eemts-rx-steps" aria-label={tr('Complete workshop')}>
							<li className={completeStep === 1 ? 'is-current' : 'is-done'} aria-current={completeStep === 1 ? 'step' : undefined}>
								<span className="eemts-rx-step-num">1</span> {tr('Numbers & materials')}
							</li>
							<li className={completeStep === 2 ? 'is-current' : ''} aria-current={completeStep === 2 ? 'step' : undefined}>
								<span className="eemts-rx-step-num">2</span> {tr('Story')}
							</li>
						</ol>
					) : null}
					<div className="tw-grid tw-grid-cols-12 tw-gap-4" hidden={twoStep && completeStep === 2}>
						<div className="tw-col-span-12 eemts-rx-status-first">
							<label className="eemts-ui-label" htmlFor={id('status')}>
								{tr('Workshop Status')} *
							</label>
							<select {...ctl('status', 'eemts-ui-control eemts-ui-select tw-font-semibold')} aria-describedby={id('status-hint')}>
								{WORKSHOP_STATUSES.map((s) => (
									<option key={s} value={s}>
										{tr(s)}
									</option>
								))}
							</select>
							<div id={id('status-hint')} className="eemts-rx-status-hint">
								{tr(statusHint('workshop', values.status))}
							</div>
						</div>
						<h3 className="tw-col-span-12 eemts-rx-form-section">{tr('Event')}</h3>
						<div className="tw-col-span-12 md:tw-col-span-6">
							<label className="eemts-ui-label" htmlFor={id('programId')}>
								{tr('Training Program')} *
							</label>
							<select {...ctl('programId', 'eemts-ui-control eemts-ui-select')}>
								{programs.map((p) => (
									<option key={String(p.id)} value={String(p.id)}>
										{p.name} ({p.category})
									</option>
								))}
							</select>
							{err('programId')}
						</div>
						<div className="tw-col-span-12 md:tw-col-span-6">
							<label className="eemts-ui-label" htmlFor={id('nation')}>
								{tr('Nation')} *
							</label>
							<select {...ctl('nation', 'eemts-ui-control eemts-ui-select')}>
								{nations.map((n) => (
									<option key={n} value={n}>
										{n}
									</option>
								))}
							</select>
							{err('nation')}
						</div>
						<div className="tw-col-span-12 md:tw-col-span-6">
							<label className="eemts-ui-label" htmlFor={id('startDate')}>
								{tr('Start Date')} *
							</label>
							<DateField
								id={id('startDate')}
								value={values.startDate}
								min={MIN_RECORD_DATE}
								max={maxRecordDate()}
								aria-invalid={Boolean(errors.startDate)}
								aria-describedby={errors.startDate ? id('startDate-err') : undefined}
								onChange={(val) => set('startDate', val)}
								required
							/>
							{err('startDate')}
						</div>
						<div className="tw-col-span-12 md:tw-col-span-6">
							<label className="eemts-ui-label" htmlFor={id('endDate')}>
								{tr('End Date')} *
							</label>
							<DateField
								id={id('endDate')}
								value={values.endDate}
								min={MIN_RECORD_DATE}
								max={maxRecordDate()}
								aria-invalid={Boolean(errors.endDate)}
								aria-describedby={errors.endDate ? id('endDate-err') : undefined}
								onChange={(val) => set('endDate', val)}
								required
							/>
							{err('endDate')}
						</div>
						<h3 className="tw-col-span-12 eemts-rx-form-section">{tr('Place')}</h3>
						<div className="tw-col-span-12 md:tw-col-span-6">
							<label className="eemts-ui-label" htmlFor={id('host')}>
								{tr('Host Church / Organization')} *
							</label>
							<input type="text" {...ctl('host')} />
							{err('host')}
						</div>
						<div className="tw-col-span-12 md:tw-col-span-6">
							<label className="eemts-ui-label" htmlFor={id('location')}>
								{tr('Location / City')} *
							</label>
							<input type="text" {...ctl('location')} />
							{err('location')}
						</div>
						<div className="tw-col-span-6 md:tw-col-span-4">
							<label className="eemts-ui-label" htmlFor={id('latitude')}>
								{tr('Latitude (optional)')}
							</label>
							<input type="text" inputMode="decimal" placeholder="e.g. 0.3476" {...ctl('latitude')} />
							{err('latitude')}
						</div>
						<div className="tw-col-span-6 md:tw-col-span-4">
							<label className="eemts-ui-label" htmlFor={id('longitude')}>
								{tr('Longitude (optional)')}
							</label>
							<input type="text" inputMode="decimal" placeholder="e.g. 32.5825" {...ctl('longitude')} />
							{err('longitude')}
						</div>
						<div className="tw-col-span-12 md:tw-col-span-4 tw-flex tw-flex-col tw-justify-end">
							<button
								type="button"
								className="eemts-ui-btn eemts-btn-outline tw-w-full"
								onClick={() => {
									setGpsNote('');
									if (typeof navigator === 'undefined' || !navigator.geolocation) {
										setGpsNote(tr('Device GPS unavailable; coordinates remain optional.'));
										return;
									}
									setGpsNote(tr('Detecting location...'));
									navigator.geolocation.getCurrentPosition(
										(pos) => {
											dirty.current = true;
											setValues((p) => ({
												...p,
												latitude: pos.coords.latitude.toFixed(6),
												longitude: pos.coords.longitude.toFixed(6),
											}));
											setGpsNote(tr('GPS coordinates captured.'));
										},
										() => setGpsNote(tr('Unable to read device GPS; you can enter coordinates manually or leave blank.')),
										{ timeout: 6000 },
									);
								}}
							>
								{tr('Use Current GPS')}
							</button>
							{gpsNote ? <div className="eemts-ui-small tw-text-eemts-muted-text tw-mt-1">{gpsNote}</div> : null}
						</div>
						{zones.length > 0 ? (
							<div className="tw-col-span-12 md:tw-col-span-6">
								<label className="eemts-ui-label" htmlFor={id('zoneId')}>
									{tr('Zone (optional)')}
								</label>
								<select {...ctl('zoneId', 'eemts-ui-control eemts-ui-select')}>
									<option value="0">{tr('No zone')}</option>
									{zones.map((z) => (
										<option key={z.id} value={z.id}>
											{z.name}
										</option>
									))}
								</select>
							</div>
						) : null}
						<h3 className="tw-col-span-12 eemts-rx-form-section">{tr('People & materials')}</h3>
						{numberCol('churches', `${tr('Churches Represented')} *`)}
						{numberCol('participants', `${tr(labels.participants)} *`)}
						<div className="tw-col-span-12 md:tw-col-span-4">
							<label className="eemts-ui-label" htmlFor={id('language')}>
								{tr('Material Language')} *
							</label>
							<select {...ctl('language', 'eemts-ui-control eemts-ui-select')}>
								<LanguageOptions selected={values.language} />
							</select>
							{err('language')}
						</div>
					</div>

					{!(twoStep && completeStep === 2) ? (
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
					) : null}

					{completed && !(twoStep && completeStep === 2) ? (
						<div className="eemts-card tw-p-4 tw-mt-4">
							<h6 className="tw-font-semibold eemts-text-blue tw-mb-1">{tr(labels.heading)}</h6>
							<div className="eemts-ui-small tw-text-eemts-muted-text tw-mb-2">{tr(labels.sub)}</div>
							<div className="tw-grid tw-grid-cols-12 tw-gap-2">
								{numberCol('tbUsed', tr(labels.primary))}
								{labels.showSecondary ? numberCol('abUsed', tr(labels.secondary)) : null}
								{labels.showAbImpl ? numberCol('abImpl', tr('AB Implementation')) : null}
								{labels.showTraineePaid ? numberCol('traineePaidBooks', tr('Books Paid by Trainee')) : null}
							</div>
						</div>
					) : null}

					{completed && (!twoStep || completeStep === 2) ? (
						<section className="eemts-card tw-p-4 tw-mt-4" aria-labelledby={id('story-h')}>
							<h6 id={id('story-h')} className="tw-font-semibold eemts-text-blue tw-mb-2">
								{tr('EE Story Studio — Required Story Before Completion')} <span className="eemts-rx-danger-text">*</span>
							</h6>
							<StoryFields recordType="workshop" category={category} existingCount={existingStories} draft={story} onChange={changeStory} errors={storyErrors} />
						</section>
					) : null}

					{values.status === 'Cancelled' ? (
						<div className="tw-mt-4">
							<label className="eemts-ui-label eemts-rx-danger-text" htmlFor={id('cancelReason')}>
								{tr('Cancellation Reason')} *
							</label>
							<textarea rows={2} {...ctl('cancelReason')} />
							{err('cancelReason')}
						</div>
					) : null}
				</fieldset>
			</form>
		</Modal>
	);
}
