/**
 * Add / Edit Workshop, React version of #eemtsWorkshopModal and its modals.js logic. Opened from any
 * part of the portal through EEMTS_Modals.openWorkshopModal(), which hands the request to
 * window.EEMTS_ReactForms (see FormsHost.tsx).
 *
 * Differences from the legacy form: field-level errors instead of toasts, every field labelled, and the
 * multiplication chain drawn as text. Saving, offline queueing and the after-save step are the same.
 */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Modal } from '../components/Modal';
import { getLegacy } from '../legacy';
import { defaultStoryPicks, storyArchetype, StoryFields } from './story/StoryFields';
import { emptyStory, encodeStoryMedia, storyBundle, storyDirty, validateStory, type StoryDraft, type StoryErrors } from './story/model';
import {
	WORKSHOP_STATUSES,
	findProgram,
	initialWorkshopValues,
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
}

const confirm = async (title: string, message: string, label: string, danger = false): Promise<boolean> => {
	const fn = window.EEMTS_UI?.confirmDialog;
	return fn ? fn(title, message, label, danger) : true;
};

function languageGroups(selected: string): Array<{ group: string; items: string[] }> {
	const catalog = window.EEMTS_UI?.getLanguageCatalog?.() ?? { Languages: ['English (US)'] };
	const seen = new Set<string>();
	const groups = Object.entries(catalog).map(([group, items]) => ({
		group,
		items: (items ?? []).map((l) => String(l).trim()).filter((l) => l && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase())),
	}));
	if (selected && !seen.has(selected.toLowerCase())) groups.unshift({ group: 'Current', items: [selected] });
	return groups.filter((g) => g.items.length);
}

export function WorkshopForm({ request, onClose }: { request: WorkshopRequest; onClose: () => void }) {
	const uid = useId();
	const legacy = getLegacy();
	const programs = legacy.getState().programs as FormProgram[];
	const nations = ((legacy.getState().context as { editableNations?: string[] } | null)?.editableNations ?? []).map(String);
	const existingStories = request.row ? Number(request.row.storyCount) || 0 : 0;

	const [values, setValues] = useState<WorkshopValues>(() => {
		const v = initialWorkshopValues(request.row, request.programId, request.nation, programs, nations);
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
	const [storyErrors, setStoryErrors] = useState<StoryErrors>({});
	const [formError, setFormError] = useState('');
	const [busy, setBusy] = useState<string | null>(null);
	const dirty = useRef(false);
	const asking = useRef(false);

	const labels = materialLabels(prog, legacy.getCategoryLabels(category));
	const completed = values.status === 'Completed';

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
		setFormError('');
		const fieldErrors = validateWorkshop(values);
		const needsStory = completed && existingStories === 0;
		const sErrors = needsStory ? validateStory(story, 'Completion') : {};
		setErrors(fieldErrors);
		setStoryErrors(sErrors);
		if (Object.keys(fieldErrors).length || Object.keys(sErrors).length) {
			setFormError('Please fix the highlighted fields.');
			return;
		}
		for (const c of saveConfirmations(values)) {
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
				stories = [storyBundle(story, storyArchetype('workshop', story.type), media.files)];
			}
			const res = await legacy.apiFetch<{ queued?: boolean; code?: string } | null>('/workshops', { method: 'POST', body: JSON.stringify(workshopPayload(values, stories)) });
			dirty.current = false;
			onClose();
			if (res?.queued) window.EEMTS_UI?.toast('Saved offline — queued for automatic sync when connection returns.', 'warning');
			else window.EEMTS_UI?.toast(completed ? 'Workshop & story saved successfully!' : 'Workshop saved successfully.', 'success');
			const meta = { type: 'workshop', status: values.status, code: res?.code || values.code, programId: Number(values.programId) };
			if (window.EEMTS_Modals?.notifySaved) await window.EEMTS_Modals.notifySaved(meta);
			else await legacy.refreshWorkspace();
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
		errors[f] ? (
			<div id={id(`${f}-err`)} className="invalid-feedback d-block">
				{errors[f]}
			</div>
		) : null;
	const ctl = (f: WorkshopField, base = 'form-control') => ({
		id: id(f),
		className: `${base}${errors[f] ? ' is-invalid' : ''}`,
		'aria-invalid': Boolean(errors[f]),
		'aria-describedby': errors[f] ? id(`${f}-err`) : undefined,
		value: values[f],
		onChange: (e: { target: { value: string } }) => set(f, e.target.value),
	});
	const numberCol = (f: WorkshopField, label: string, cls = 'col-md-4') => (
		<div className={cls}>
			<label className="form-label small fw-bold" htmlFor={id(f)}>
				{label}
			</label>
			<input type="number" min={0} {...ctl(f)} />
			{err(f)}
		</div>
	);

	return (
		<Modal
			open
			size="lg"
			onClose={() => void requestClose()}
			onKeyDown={onKeyDown}
			title={request.row ? `Edit Workshop — ${values.code}` : 'Add Workshop'}
			actions={
				<>
					<button type="button" className="btn eemts-btn-outline" onClick={() => void requestClose()} disabled={Boolean(busy)}>
						Cancel
					</button>
					<button type="button" className="btn eemts-btn-primary fw-semibold px-4" onClick={() => void submit()} disabled={Boolean(busy)} aria-busy={Boolean(busy)}>
						{busy ?? 'Save Workshop'}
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
						<div className="col-md-6">
							<label className="form-label small fw-bold" htmlFor={id('programId')}>
								Training Program *
							</label>
							<select {...ctl('programId', 'form-select')}>
								{programs.map((p) => (
									<option key={String(p.id)} value={String(p.id)}>
										{p.name} ({p.category})
									</option>
								))}
							</select>
							{err('programId')}
						</div>
						<div className="col-md-6">
							<label className="form-label small fw-bold" htmlFor={id('nation')}>
								Nation *
							</label>
							<select {...ctl('nation', 'form-select')}>
								{nations.map((n) => (
									<option key={n} value={n}>
										{n}
									</option>
								))}
							</select>
							{err('nation')}
						</div>
						<div className="col-md-6">
							<label className="form-label small fw-bold" htmlFor={id('startDate')}>
								Start Date *
							</label>
							<input type="date" {...ctl('startDate')} />
							{err('startDate')}
						</div>
						<div className="col-md-6">
							<label className="form-label small fw-bold" htmlFor={id('endDate')}>
								End Date *
							</label>
							<input type="date" {...ctl('endDate')} />
							{err('endDate')}
						</div>
						<div className="col-md-6">
							<label className="form-label small fw-bold" htmlFor={id('host')}>
								Host Church / Organization *
							</label>
							<input type="text" {...ctl('host')} />
							{err('host')}
						</div>
						<div className="col-md-6">
							<label className="form-label small fw-bold" htmlFor={id('location')}>
								Location / City *
							</label>
							<input type="text" {...ctl('location')} />
							{err('location')}
						</div>
						{numberCol('churches', 'Churches Represented *')}
						{numberCol('participants', `${labels.participants} *`)}
						<div className="col-md-4">
							<label className="form-label small fw-bold" htmlFor={id('language')}>
								Material Language *
							</label>
							<select {...ctl('language', 'form-select')}>
								{languageGroups(values.language).map((g) => (
									<optgroup key={g.group} label={g.group}>
										{g.items.map((l) => (
											<option key={l} value={l}>
												{l}
											</option>
										))}
									</optgroup>
								))}
							</select>
							{err('language')}
						</div>
						<div className="col-md-6">
							<label className="form-label small fw-bold" htmlFor={id('status')}>
								Workshop Status *
							</label>
							<select {...ctl('status', 'form-select fw-bold')}>
								{WORKSHOP_STATUSES.map((s) => (
									<option key={s} value={s}>
										{s}
									</option>
								))}
							</select>
						</div>
					</div>

					{completed ? (
						<div className="eemts-card p-3 mt-3">
							<h6 className="fw-bold eemts-text-blue mb-1">{labels.heading}</h6>
							<div className="small text-muted mb-2">{labels.sub}</div>
							<div className="row g-2">
								{numberCol('tbUsed', labels.primary)}
								{labels.showSecondary ? numberCol('abUsed', labels.secondary) : null}
								{labels.showAbImpl ? numberCol('abImpl', 'AB Implementation') : null}
								{labels.showTraineePaid ? numberCol('traineePaidBooks', 'Books Paid by Trainee') : null}
							</div>
						</div>
					) : null}

					{completed ? (
						<section className="eemts-card p-3 mt-3" aria-labelledby={id('story-h')}>
							<h6 id={id('story-h')} className="fw-bold eemts-text-blue mb-2">
								EE Story Studio — Required Story Before Completion <span className="text-danger">*</span>
							</h6>
							<StoryFields recordType="workshop" category={category} existingCount={existingStories} draft={story} onChange={changeStory} errors={storyErrors} />
						</section>
					) : null}

					{values.status === 'Cancelled' ? (
						<div className="mt-3">
							<label className="form-label small fw-bold text-danger" htmlFor={id('cancelReason')}>
								Cancellation Reason *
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
