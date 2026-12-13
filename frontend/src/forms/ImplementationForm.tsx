/**
 * Add / Edit Implementation, React version of #eemtsImplModal and its modals.js logic. Opened from any
 * part of the portal through EEMTS_Modals.openImplementationModal() (FormsHost.tsx), including the
 * table's Graduate button (forceStatus: 'Graduated').
 */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { Modal } from '../components/Modal';
import { getLegacy } from '../legacy';
import { LanguageOptions, afterSave, confirmAsk as confirm, editableNations } from './common';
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
import { findProgram, nationZones, type FormProgram } from './workshop/model';

export interface ImplementationRequest {
	row: Record<string, unknown> | null;
	programId: unknown;
	nation: string;
	forceStatus?: string;
	startDate?: string;
}

export function ImplementationForm({ request, onClose }: { request: ImplementationRequest; onClose: () => void }) {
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
		const needsStory = grad.graduated && existingStories === 0;
		const sErrors = needsStory ? validateStory(story, 'Graduation') : {};
		setErrors(fieldErrors);
		setStoryErrors(sErrors);
		if (Object.keys(fieldErrors).length || Object.keys(sErrors).length) {
			setFormError('Please fix the highlighted fields.');
			const firstField = Object.keys(fieldErrors)[0];
			const targetId = firstField ? `${uid}-${firstField}` : `${uid}-story-${Object.keys(sErrors)[0] || 'caption'}`;
			window.setTimeout(() => {
				const el = document.getElementById(targetId) ?? document.querySelector<HTMLElement>('.eemts-rx-modal .is-invalid, .eemts-rx-modal [role="alert"]');
				el?.focus?.();
				if (typeof el?.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'center' });
			}, 0);
			return;
		}
		for (const c of graduationConfirmations(values, ctx, catLabels.participant_term)) {
			asking.current = true;
			const ok = await confirm(c.title, c.message, c.label);
			asking.current = false;
			if (!ok) return;
		}

		setBusy('Validating & Saving...');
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
				body: JSON.stringify(implementationPayload(values, stories)),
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
		errors[f] ? (
			<div id={id(`${f}-err`)} className="invalid-feedback d-block">
				{errors[f]}
			</div>
		) : null;
	const ctl = (f: ImplementationField, base = 'form-control') => ({
		id: id(f),
		className: `${base}${errors[f] ? ' is-invalid' : ''}`,
		'aria-invalid': Boolean(errors[f]),
		'aria-describedby': errors[f] ? id(`${f}-err`) : undefined,
		value: String(values[f]),
		onChange: (e: { target: { value: string } }) => set(f, e.target.value as never),
	});
	const field = (f: ImplementationField, label: string, cls: string, input: ReactElement) => (
		<div className={cls}>
			<label className="form-label small fw-bold" htmlFor={id(f)}>
				{label}
			</label>
			{input}
			{err(f)}
		</div>
	);
	const numberField = (f: ImplementationField, label: string, cls = 'col-md-4', extra: Record<string, unknown> = {}) => field(f, label, cls, <input type="number" min={0} {...ctl(f)} {...extra} />);

	const zonesNation = values.nation;
	const workshops = sourceWorkshops(dh.workshops ?? [], zonesNation);
	const levels = programLevels(dh.programLevels ?? [], values.programId);

	return (
		<Modal
			open
			size="lg"
			onClose={() => void requestClose()}
			onKeyDown={onKeyDown}
			title={request.row ? `Edit Implementation — ${values.code}` : 'Add Implementation'}
			actions={
				<>
					<button type="button" className="btn eemts-btn-outline" onClick={() => void requestClose()} disabled={Boolean(busy)}>
						Cancel
					</button>
					<button type="button" className="btn eemts-btn-primary fw-semibold px-4" onClick={() => void submit()} disabled={Boolean(busy)} aria-busy={Boolean(busy)}>
						{busy ?? 'Save Implementation'}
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
					<div className="alert alert-danger py-2 px-3 small" role="alert">
						{formError}
					</div>
				) : null}
				<fieldset disabled={Boolean(busy)}>
					<div className="row g-3">
						{field(
							'programId',
							'Training Program *',
							'col-md-6',
							<select {...ctl('programId', 'form-select')}>
								{programs.map((p) => (
									<option key={String(p.id)} value={String(p.id)}>
										{p.name} ({p.category})
									</option>
								))}
							</select>,
						)}
						{field(
							'nation',
							'Nation *',
							'col-md-6',
							<select {...ctl('nation', 'form-select')}>
								{nations.map((n) => (
									<option key={n} value={n}>
										{n}
									</option>
								))}
							</select>,
						)}
						{field('church', 'Local Church *', 'col-md-6', <input type="text" {...ctl('church')} />)}
						{field('location', 'Location *', 'col-md-6', <input type="text" {...ctl('location')} />)}
						{field(
							'sourceWorkshopCode',
							'Source Training Workshop (Funnel Link)',
							'col-md-6',
							<select {...ctl('sourceWorkshopCode', 'form-select')}>
								<option value="">— Optional: Link Originating Workshop —</option>
								{workshops.map((w) => (
									<option key={w.code} value={w.code}>
										{w.label}
									</option>
								))}
							</select>,
						)}
						{field(
							'curriculumLevelId',
							'Curriculum Level / Track',
							'col-md-6',
							<select {...ctl('curriculumLevelId', 'form-select')}>
								<option value="0">Standard Program Level</option>
								{levels.map((l) => (
									<option key={l.id} value={l.id}>
										{l.name}
									</option>
								))}
							</select>,
						)}
						{field('coordName', 'Local Coordinator', 'col-md-4', <input type="text" {...ctl('coordName')} />)}
						{field('coordPhone', 'Coordinator Phone', 'col-md-4', <input type="tel" {...ctl('coordPhone')} />)}
						{field('coordEmail', 'Coordinator Email', 'col-md-4', <input type="email" {...ctl('coordEmail')} />)}
						{field('semester', 'Semester *', 'col-md-3', <input type="text" {...ctl('semester')} />)}
						{field(
							'language',
							'Language *',
							'col-md-3',
							<select {...ctl('language', 'form-select')}>
								<LanguageOptions selected={values.language} />
							</select>,
						)}
						{field('startDate', 'Start Date *', 'col-md-3', <input type="date" {...ctl('startDate')} />)}
						{field('distDate', 'Graduation Date *', 'col-md-3', <input type="date" {...ctl('distDate')} />)}
						{field(
							'status',
							'Status *',
							'col-md-4',
							<select {...ctl('status', 'form-select fw-bold')}>
								{IMPLEMENTATION_STATUSES.map((s) => (
									<option key={s} value={s}>
										{s}
									</option>
								))}
							</select>,
						)}
						{numberField('targetChildren', `${labels.target} *`)}
						{numberField('actualEnrolled', labels.enrolled)}
						{numberField('gradChildren', labels.graduated, 'col-md-4', { ref: gradInput })}
						{labels.showNationalFlag
							? field(
									'materialsIssuedByNational',
									'Issued by National Ministry?',
									'col-md-4',
									<select {...ctl('materialsIssuedByNational', 'form-select')}>
										<option value="No">No (Self-Funded / Church Supplied)</option>
										<option value="Yes">Yes (National Ministry Supplied)</option>
									</select>,
								)
							: null}
						{labels.showIssued ? numberField('abIssued', labels.issued) : null}
						{labels.showUsed ? numberField('abUsed', labels.used) : null}
						{hint ? (
							<div className="col-12" aria-live="polite">
								{hint.over ? (
									<div className="small fw-semibold text-danger">
										Warning: Manually entered issued quantity ({Number(values.abIssued || 0).toLocaleString()}) exceeds available national stock ({hint.available.toLocaleString()} {hint.material}).
									</div>
								) : (
									<div className="small text-muted">
										Available national stock: <strong className="eemts-tabular">{hint.available.toLocaleString()}</strong> {hint.material}
									</div>
								)}
							</div>
						) : null}
					</div>

					{grad.graduated ? (
						<div className="eemts-card p-3 mt-3">
							<div role="radiogroup" aria-labelledby={id('cont-h')} aria-describedby={errors.continuing ? id('continuing-err') : undefined}>
								<div id={id('cont-h')} className="form-label small fw-bold eemts-text-blue">
									Continuing to Next Semester?
								</div>
								<div className="d-flex flex-wrap gap-3 mb-2">
									{(
										[
											['Yes', 'Yes — Auto-schedule Next Semester'],
											['No', 'No — Halting / Concluded'],
										] as const
									).map(([val, text]) => (
										<div key={val} className="form-check">
											<input className={`form-check-input${errors.continuing ? ' is-invalid' : ''}`} type="radio" id={id(`cont-${val}`)} name={id('continuing')} checked={values.continuing === val} onChange={() => set('continuing', val)} />
											<label className="form-check-label small fw-bold" htmlFor={id(`cont-${val}`)}>
												{text}
											</label>
										</div>
									))}
								</div>
								{err('continuing')}
							</div>
							{grad.alreadyScheduled ? (
								<div className="alert alert-success py-2 px-3 small mb-0 mt-1">Next semester already auto-scheduled ({ctx.nextSemesterCode}). Re-saving will not create a duplicate.</div>
							) : null}
							{grad.showNextSemester ? (
								<div className="row g-2 mt-1">
									{field('nextSemester', 'Next Sem # *', 'col-6 col-md-2', <input type="text" {...ctl('nextSemester', 'form-control form-control-sm')} />)}
									{field('nextStartDate', 'Next Start *', 'col-6 col-md-3', <input type="date" {...ctl('nextStartDate', 'form-control form-control-sm')} />)}
									{field('nextDistDate', 'Next Grad Date', 'col-6 col-md-3', <input type="date" {...ctl('nextDistDate', 'form-control form-control-sm')} />)}
									{field('nextTargetChildren', 'Next Target', 'col-6 col-md-2', <input type="number" min={0} {...ctl('nextTargetChildren', 'form-control form-control-sm')} />)}
									{field('nextAbIssued', 'Next Books', 'col-6 col-md-2', <input type="number" min={0} {...ctl('nextAbIssued', 'form-control form-control-sm')} />)}
								</div>
							) : null}
						</div>
					) : null}

					{grad.graduated ? (
						<section className="eemts-card p-3 mt-3" aria-labelledby={id('story-h')}>
							<h6 id={id('story-h')} className="fw-bold eemts-text-blue mb-2">
								EE Story Studio — Required Story Before Graduation <span className="text-danger">*</span>
							</h6>
							<StoryFields recordType="implementation" category={category} existingCount={existingStories} draft={story} onChange={changeStory} errors={storyErrors} />
						</section>
					) : null}

					{grad.showReason ? (
						<div className="mt-3">
							<label className="form-label small fw-bold text-danger" htmlFor={id('reason')}>
								Obstacle / Halt Reason *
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
