/**
 * Add / Edit Implementation, React version of #eemtsImplModal and its modals.js logic. Opened from any
 * part of the portal through EEMTS_Modals.openImplementationModal() (FormsHost.tsx), including the
 * table's Graduate button (forceStatus: 'Graduated').
 */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { CustomFieldsSection } from './customFields/CustomFieldsSection';
import { fieldsForEntity, initialCustomFieldValues, readBootstrapCustomFields, validateCustomFields, type CustomFieldErrors, type CustomFieldValues } from './customFields/model';
import { DateField, EmailInput, FieldError, Modal, PhoneField } from '../ui';
import { fmt, tr, useLocaleVersion } from '../i18n';
import { getLegacy } from '../legacy';
import { LanguageOptions, afterSave, confirmAsk as confirm, WHOLE_NUMBER, editableNations, focusFirstInvalid, statusHint } from './common';
import {
	IMPLEMENTATION_STATUSES,
	graduationConfirmations,
	graduationState,
	implementationLabels,
	implementationPayload,
	initialImplementationValues,
	programLevels,
	sourceWorkshops,
	stockHint,
	validateImplementation,
	type ImplementationContext,
	type ImplementationErrors,
	type ImplementationField,
	type ImplementationValues,
	type StockRow,
} from './implementation/model';
import { defaultStoryPicks, storyArchetype, StoryFields } from './story/StoryFields';
import { emptyStory, encodeStoryMedia, storyBundle, storyDirty, validateStory, type StoryDraft, type StoryErrors } from './story/model';
import { MIN_RECORD_DATE, findProgram, maxRecordDate, nationZones, type FormProgram } from './workshop/model';

export interface ImplementationRequest {
	row: Record<string, unknown> | null;
	programId: unknown;
	nation: string;
	forceStatus?: string;
	startDate?: string;
}

export function ImplementationForm({ request, onClose }: { request: ImplementationRequest; onClose: () => void }) {
	useLocaleVersion();
	const uid = useId();
	const legacy = getLegacy();
	const state = legacy.getState() as unknown as { programs: FormProgram[]; inventory?: { byProgram?: StockRow[] } };
	const programs = state.programs;
	const nations = editableNations();
	const dh = window.EEMTS_DEEP_HIERARCHY ?? {};
	const existingStories = request.row ? Number(request.row.storyCount) || 0 : 0;
	const ctx: ImplementationContext = {
		previousStatus: request.row ? String(request.row.status || 'Scheduled') : '',
		nextSemesterCode: request.row ? String(request.row.nextSemesterCode || '') : '',
	};

	const [values, setValues] = useState<ImplementationValues>(() => {
		const v = initialImplementationValues(request.row, request.programId, request.nation, programs, nations, request.forceStatus, request.startDate ?? '');
		// Like populateDeepHierarchyModalSelects(): a saved link that is no longer offered falls back to the default.
		if (!nationZones(dh.zones ?? [], v.nation).some((z) => z.id === v.zoneId)) v.zoneId = '0';
		if (v.sourceWorkshopCode && !sourceWorkshops(dh.workshops ?? [], v.nation).some((w) => w.code === v.sourceWorkshopCode)) v.sourceWorkshopCode = '';
		if (!programLevels(dh.programLevels ?? [], v.programId).some((l) => l.id === v.curriculumLevelId)) v.curriculumLevelId = '0';
		return v;
	});
	const prog = findProgram(programs, values.programId);
	const category = String(prog?.category || 'adult');
	const catLabels = legacy.getCategoryLabels(category);
	const labels = implementationLabels(prog, catLabels, values.materialsIssuedByNational);
	const grad = graduationState(values, ctx);
	const hint = stockHint(prog, state.inventory?.byProgram ?? [], Number(values.abIssued || 0));

	const [story, setStory] = useState<StoryDraft>(() => {
		const picks = defaultStoryPicks('implementation', category);
		return emptyStory(picks.type, picks.role);
	});
	const [errors, setErrors] = useState<ImplementationErrors>({});
	const [customValues, setCustomValues] = useState<CustomFieldValues>(() => initialCustomFieldValues(request.row?.customFields));
	const [customErrors, setCustomErrors] = useState<CustomFieldErrors>({});
	const activeCustomFields = fieldsForEntity(readBootstrapCustomFields(), 'implementation', { programId: values.programId, nation: values.nation });
	const [storyErrors, setStoryErrors] = useState<StoryErrors>({});
	const [formError, setFormError] = useState('');
	const [busy, setBusy] = useState<string | null>(null);
	const dirty = useRef(false);
	const asking = useRef(false);
	const gradInput = useRef<HTMLInputElement>(null);

	// The Graduate button lands on the graduated count, selected for a quick correction.
	useEffect(() => {
		if (request.forceStatus !== 'Graduated') return undefined;
		const t = window.setTimeout(() => {
			gradInput.current?.focus();
			gradInput.current?.select();
		}, 50);
		return () => window.clearTimeout(t);
	}, [request.forceStatus]);

	const lastCategory = useRef(category);
	useEffect(() => {
		if (lastCategory.current === category) return;
		lastCategory.current = category;
		const picks = defaultStoryPicks('implementation', category);
		setStory((s) => ({ ...s, role: picks.role }));
	}, [category]);

	const set = <K extends ImplementationField>(field: K, value: ImplementationValues[K]) => {
		dirty.current = true;
		setValues((v) => {
			const next = { ...v, [field]: value };
			// Same cascades as the legacy selects: a new nation resets its zone and workshop link,
			// a new program resets its curriculum level.
			if (field === 'nation') {
				next.zoneId = '0';
				next.sourceWorkshopCode = '';
			}
			if (field === 'programId') next.curriculumLevelId = '0';
			return next;
		});
		if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
	};

	const changeStory = (next: StoryDraft) => {
		dirty.current = true;
		setStory(next);
		setStoryErrors({});
	};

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
		setFormError('');
		const fieldErrors = validateImplementation(values, ctx);
		const cfErrors = validateCustomFields(activeCustomFields, customValues);
		const needsStory = grad.graduated && existingStories === 0;
		const sErrors = needsStory ? validateStory(story, 'Graduation') : {};
		setErrors(fieldErrors);
		setCustomErrors(cfErrors);
		setStoryErrors(sErrors);
		if (Object.keys(fieldErrors).length || Object.keys(cfErrors).length || Object.keys(sErrors).length) {
			setFormError(tr('Please fix the highlighted fields.'));
			focusFirstInvalid();
			return;
		}
		for (const c of graduationConfirmations(values, ctx, catLabels.participant_term)) {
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
				stories = [storyBundle(story, storyArchetype('implementation', story.type), media.files)];
			}
			const res = await legacy.apiFetch<{ queued?: boolean; code?: string; nextSemesterCode?: string } | null>('/implementations', {
				method: 'POST',
				body: JSON.stringify(implementationPayload(values, stories, activeCustomFields.length ? customValues : undefined)),
			});
			dirty.current = false;
			onClose();
			if (res?.queued) window.EEMTS_UI?.toast('Saved offline — queued for automatic sync when connection returns.', 'warning');
			else if (res?.nextSemesterCode && grad.showNextSemester) window.EEMTS_UI?.toast(`Implementation saved & next semester auto-scheduled (${res.nextSemesterCode})!`, 'success');
			else window.EEMTS_UI?.toast(grad.graduated ? 'Implementation & story saved successfully!' : 'Implementation saved successfully.', 'success');
			await afterSave({ type: 'implementation', status: values.status, code: res?.code || values.code, programId: Number(values.programId) });
		} catch (err) {
			const msg = err instanceof Error && err.message ? err.message : 'Error saving implementation.';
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
	const err = (f: ImplementationField) =>
		<FieldError id={id(`${f}-err`)}>{errors[f]}</FieldError>;
	const ctl = (f: ImplementationField, base = 'eemts-ui-control') => ({
		id: id(f),
		className: base,
		'aria-invalid': Boolean(errors[f]),
		'aria-describedby': errors[f] ? id(`${f}-err`) : undefined,
		value: String(values[f]),
		onChange: (e: { target: { value: string } }) => set(f, e.target.value as never),
	});
	const field = (f: ImplementationField, label: string, cls: string, input: ReactElement) => (
		<div className={cls}>
			<label className="eemts-ui-label" htmlFor={id(f)}>
				{label}
			</label>
			{input}
			{err(f)}
		</div>
	);
	const numberField = (f: ImplementationField, label: string, cls = 'tw-col-span-12 md:tw-col-span-4', extra: Record<string, unknown> = {}) => field(f, label, cls, <input type="number" min={0} {...WHOLE_NUMBER} {...ctl(f)} {...extra} />);

	const zonesNation = values.nation;
	const zones = nationZones(dh.zones ?? [], values.nation);
	const workshops = sourceWorkshops(dh.workshops ?? [], zonesNation);
	const levels = programLevels(dh.programLevels ?? [], values.programId);

	return (
		<Modal
			open
			size="lg"
			onClose={() => void requestClose()}
			onKeyDown={onKeyDown}
			title={request.row ? `${tr('Edit Implementation')} — ${values.code}` : tr('Add Implementation')}
			actions={
				<>
					<button type="button" className="eemts-ui-btn eemts-btn-outline" onClick={() => void requestClose()} disabled={Boolean(busy)}>
						{tr('Cancel')}
					</button>
					<button type="button" className="eemts-ui-btn eemts-btn-primary tw-px-6" onClick={() => void submit()} disabled={Boolean(busy)} aria-busy={Boolean(busy)}>
						{busy ?? tr('Save Implementation')}
					</button>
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
					<div className="tw-grid tw-grid-cols-12 tw-gap-4">
						<div className="tw-col-span-12 eemts-rx-status-first">
							<label className="eemts-ui-label" htmlFor={id('status')}>
								{tr('Status')} *
							</label>
							<select {...ctl('status', 'eemts-ui-control eemts-ui-select tw-font-semibold')} aria-describedby={id('status-hint')}>
								{IMPLEMENTATION_STATUSES.map((s) => (
									<option key={s} value={s}>
										{tr(s)}
									</option>
								))}
							</select>
							<div id={id('status-hint')} className="eemts-rx-status-hint">
								{tr(statusHint('implementation', values.status))}
							</div>
						</div>
						<h3 className="tw-col-span-12 eemts-rx-form-section">{tr('Program')}</h3>
						{field(
							'programId',
							`${tr('Training Program')} *`,
							'tw-col-span-12 md:tw-col-span-6',
							<select {...ctl('programId', 'eemts-ui-control eemts-ui-select')}>
								{programs.map((p) => (
									<option key={String(p.id)} value={String(p.id)}>
										{p.name} ({p.category})
									</option>
								))}
							</select>,
						)}
						{field(
							'nation',
							`${tr('Nation')} *`,
							'tw-col-span-12 md:tw-col-span-6',
							<select {...ctl('nation', 'eemts-ui-control eemts-ui-select')}>
								{nations.map((n) => (
									<option key={n} value={n}>
										{n}
									</option>
								))}
							</select>,
						)}
						{field(
							'sourceWorkshopCode',
							tr('Source Training Workshop (Funnel Link)'),
							'tw-col-span-12 md:tw-col-span-6',
							<select {...ctl('sourceWorkshopCode', 'eemts-ui-control eemts-ui-select')}>
								<option value="">{tr('— Optional: Link Originating Workshop —')}</option>
								{workshops.map((w) => (
									<option key={w.code} value={w.code}>
										{w.label}
									</option>
								))}
							</select>,
						)}
						{field(
							'curriculumLevelId',
							tr('Curriculum Level / Track'),
							'tw-col-span-12 md:tw-col-span-6',
							<select {...ctl('curriculumLevelId', 'eemts-ui-control eemts-ui-select')}>
								<option value="0">{tr('Standard Program Level')}</option>
								{levels.map((l) => (
									<option key={l.id} value={l.id}>
										{l.name}
									</option>
								))}
							</select>,
						)}
						<h3 className="tw-col-span-12 eemts-rx-form-section">{tr('Place')}</h3>
						{field('church', `${tr('Local Church')} *`, 'tw-col-span-12 md:tw-col-span-6', <input type="text" {...ctl('church')} />)}
						{field('location', `${tr('Location')} *`, 'tw-col-span-12 md:tw-col-span-6', <input type="text" {...ctl('location')} />)}
						{zones.length > 0
							? field(
									'zoneId',
									tr('Zone (optional)'),
									'tw-col-span-12 md:tw-col-span-6',
									<select {...ctl('zoneId', 'eemts-ui-control eemts-ui-select')}>
										<option value="0">{tr('No zone')}</option>
										{zones.map((z) => (
											<option key={z.id} value={z.id}>
												{z.name}
											</option>
										))}
									</select>,
								)
							: null}
						<h3 className="tw-col-span-12 eemts-rx-form-section">{tr('Coordinator')}</h3>
						{field('coordName', tr('Local Coordinator'), 'tw-col-span-12 md:tw-col-span-4', <input type="text" autoComplete="off" {...ctl('coordName')} />)}
						{field(
							'coordPhone',
							tr('Coordinator Phone'),
							'tw-col-span-12 md:tw-col-span-4',
							<PhoneField
								id={id('coordPhone')}
								value={values.coordPhone}
								onChange={(v) => set('coordPhone', v)}
								nation={values.nation}
								invalid={Boolean(errors.coordPhone)}
								describedBy={errors.coordPhone ? id('coordPhone-err') : undefined}
							/>,
						)}
						{field('coordEmail', tr('Coordinator Email'), 'tw-col-span-12 md:tw-col-span-4', <EmailInput autoComplete="off" {...ctl('coordEmail')} />)}
						<h3 className="tw-col-span-12 eemts-rx-form-section">{tr('Schedule')}</h3>
						{field('semester', `${tr('Semester')} *`, 'tw-col-span-12 md:tw-col-span-3', <input type="text" {...ctl('semester')} />)}
						{field(
							'language',
							`${tr('Language')} *`,
							'tw-col-span-12 md:tw-col-span-3',
							<select {...ctl('language', 'eemts-ui-control eemts-ui-select')}>
								<LanguageOptions selected={values.language} />
							</select>,
						)}
						{field(
							'startDate',
							`${tr('Start Date')} *`,
							'tw-col-span-12 md:tw-col-span-3',
							<DateField
								id={id('startDate')}
								value={values.startDate}
								min={MIN_RECORD_DATE}
								max={maxRecordDate()}
								aria-invalid={Boolean(errors.startDate)}
								aria-describedby={errors.startDate ? id('startDate-err') : undefined}
								onChange={(val) => set('startDate', val)}
								required
							/>,
						)}
						{field(
							'distDate',
							`${tr('Graduation Date')} *`,
							'tw-col-span-12 md:tw-col-span-3',
							<DateField
								id={id('distDate')}
								value={values.distDate}
								min={MIN_RECORD_DATE}
								max={maxRecordDate()}
								aria-invalid={Boolean(errors.distDate)}
								aria-describedby={errors.distDate ? id('distDate-err') : undefined}
								onChange={(val) => set('distDate', val)}
								required
							/>,
						)}
						<h3 className="tw-col-span-12 eemts-rx-form-section">{tr('Numbers')}</h3>
						{numberField('targetChildren', `${tr(labels.target)} *`)}
						{numberField('actualEnrolled', tr(labels.enrolled))}
						{numberField('gradChildren', tr(labels.graduated), 'tw-col-span-12 md:tw-col-span-4', { ref: gradInput })}
						{labels.showNationalFlag
							? field(
									'materialsIssuedByNational',
									tr('Issued by National Ministry?'),
									'tw-col-span-12 md:tw-col-span-4',
									<select {...ctl('materialsIssuedByNational', 'eemts-ui-control eemts-ui-select')}>
										<option value="No">{tr('No (Self-Funded / Church Supplied)')}</option>
										<option value="Yes">{tr('Yes (National Ministry Supplied)')}</option>
									</select>,
								)
							: null}
						{labels.showIssued ? numberField('abIssued', tr(labels.issued)) : null}
						{labels.showUsed ? numberField('abUsed', tr(labels.used)) : null}
						{hint ? (
							<div className="tw-col-span-12" aria-live="polite">
								{hint.over ? (
									<div className="eemts-ui-small tw-font-semibold eemts-rx-danger-text">
										{`${tr('Warning: Manually entered issued quantity')} (${fmt(Number(values.abIssued || 0))}) ${tr('exceeds available national stock')} (${fmt(hint.available)} ${hint.material}).`}
									</div>
								) : (
									<div className="eemts-ui-small tw-text-eemts-muted-text">
										{tr('Available national stock:')} <strong className="eemts-tabular">{fmt(hint.available)}</strong> {hint.material}
									</div>
								)}
							</div>
						) : null}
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

					{grad.graduated ? (
						<div className="eemts-card tw-p-4 tw-mt-4">
							<div role="radiogroup" aria-labelledby={id('cont-h')} aria-describedby={errors.continuing ? id('continuing-err') : undefined}>
								<div id={id('cont-h')} className="eemts-ui-label eemts-text-blue">
									{tr('Continuing to Next Semester?')}
								</div>
								<div className="tw-flex tw-flex-wrap tw-gap-4 tw-mb-2">
									{(
										[
											['Yes', 'Yes — Auto-schedule Next Semester'],
											['No', 'No — Halting / Concluded'],
										] as const
									).map(([val, text]) => (
										<div key={val} className="eemts-ui-choice">
											<input className="eemts-ui-radio" type="radio" id={id(`cont-${val}`)} name={id('continuing')} checked={values.continuing === val} aria-invalid={Boolean(errors.continuing)} onChange={() => set('continuing', val)} />
											<label className="eemts-ui-small tw-font-semibold" htmlFor={id(`cont-${val}`)}>
												{tr(text)}
											</label>
										</div>
									))}
								</div>
								{err('continuing')}
							</div>
							{grad.alreadyScheduled ? (
								<div className="eemts-ui-alert eemts-ui-alert-success tw-py-2 tw-px-4 eemts-ui-small tw-mb-0 tw-mt-1">
									{tr('Next semester already auto-scheduled')} (<span translate="no">{ctx.nextSemesterCode}</span>). {tr('Re-saving will not create a duplicate.')}
								</div>
							) : null}
							{grad.showNextSemester ? (
								<div className="tw-grid tw-grid-cols-12 tw-gap-2 tw-mt-1">
									{field('nextSemester', `${tr('Next Sem #')} *`, 'tw-col-span-6 md:tw-col-span-2', <input type="text" {...ctl('nextSemester', 'eemts-ui-control eemts-ui-control-sm')} />)}
									{field(
										'nextStartDate',
										`${tr('Next Start')} *`,
										'tw-col-span-6 md:tw-col-span-3',
										<DateField
											id={id('nextStartDate')}
											compact
											value={values.nextStartDate}
											min={MIN_RECORD_DATE}
											max={maxRecordDate()}
											aria-invalid={Boolean(errors.nextStartDate)}
											aria-describedby={errors.nextStartDate ? id('nextStartDate-err') : undefined}
											onChange={(val) => set('nextStartDate', val)}
											required
										/>,
									)}
									{field(
										'nextDistDate',
										tr('Next Grad Date'),
										'tw-col-span-6 md:tw-col-span-3',
										<DateField
											id={id('nextDistDate')}
											compact
											value={values.nextDistDate}
											min={MIN_RECORD_DATE}
											max={maxRecordDate()}
											aria-invalid={Boolean(errors.nextDistDate)}
											aria-describedby={errors.nextDistDate ? id('nextDistDate-err') : undefined}
											onChange={(val) => set('nextDistDate', val)}
										/>,
									)}
									{field('nextTargetChildren', tr('Next Target'), 'tw-col-span-6 md:tw-col-span-2', <input type="number" min={0} {...WHOLE_NUMBER} {...ctl('nextTargetChildren', 'eemts-ui-control eemts-ui-control-sm')} />)}
									{field('nextAbIssued', tr('Next Books'), 'tw-col-span-6 md:tw-col-span-2', <input type="number" min={0} {...WHOLE_NUMBER} {...ctl('nextAbIssued', 'eemts-ui-control eemts-ui-control-sm')} />)}
								</div>
							) : null}
						</div>
					) : null}

					{grad.graduated ? (
						<section className="eemts-card tw-p-4 tw-mt-4" aria-labelledby={id('story-h')}>
							<h6 id={id('story-h')} className="tw-font-semibold eemts-text-blue tw-mb-2">
								{tr('EE Story Studio — Required Story Before Graduation')} <span className="eemts-rx-danger-text">*</span>
							</h6>
							<StoryFields recordType="implementation" category={category} existingCount={existingStories} draft={story} onChange={changeStory} errors={storyErrors} />
						</section>
					) : null}

					{grad.showReason ? (
						<div className="tw-mt-4">
							<label className="eemts-ui-label eemts-rx-danger-text" htmlFor={id('reason')}>
								{tr('Obstacle / Halt Reason')} *
							</label>
							<textarea rows={2} {...ctl('reason')} />
							{err('reason')}
						</div>
					) : null}
				</fieldset>
			</form>
		</Modal>
	);
}
