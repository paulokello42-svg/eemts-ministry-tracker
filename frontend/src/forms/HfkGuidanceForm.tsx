/**
 * Continental Hope for Kids Project Manager: approval decision and next-steps guidance for a restock
 * request. React version of #eemtsHfkGuidanceModal, opened through
 * EEMTS_Modals.openHfkGuidanceModal(row) (see FormsHost.tsx).
 *
 * Differences from the legacy form: an approval card shows the nation's stock now, the requested
 * quantity and the balance after delivery for the chosen decision; field-level errors; and a
 * confirmation before Confirm Delivered (which credits stock) or Decline. Endpoint is the same.
 */
import { useCallback, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Modal } from '../components/Modal';
import { getLegacy } from '../legacy';
import { afterSave, confirmAsk as confirm, focusFirstInvalid } from './common';
import { StockDeltaCard, useNationStock } from './stock/StockDeltaCard';
import {
	GUIDANCE_ACTIONS,
	GUIDANCE_PATHWAYS,
	GUIDANCE_PATHWAY_NAMES,
	guidancePayload,
	initialGuidanceValues,
	stockDelta,
	validateGuidance,
	type GuidanceAction,
	type GuidanceErrors,
	type GuidanceField,
	type GuidanceValues,
} from './stock/model';

export interface GuidanceRequest {
	row: Record<string, unknown>;
}

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

export function HfkGuidanceForm({ request, onClose }: { request: GuidanceRequest; onClose: () => void }) {
	const uid = useId();
	const legacy = getLegacy();
	const row = request.row;
	const reqCode = str(row.req_code);
	const nation = str(row.nation_name);
	const quantity = Number(row.quantity) || 0;

	const [values, setValues] = useState<GuidanceValues>(initialGuidanceValues);
	const [errors, setErrors] = useState<GuidanceErrors>({});
	const [formError, setFormError] = useState('');
	const [busy, setBusy] = useState(false);
	const dirty = useRef(false);
	const asking = useRef(false);
	// The steps still hold an unedited template, so a new pathway may replace them.
	const stepsFromTemplate = useRef(true);

	const stock = useNationStock(nation, Number(row.program_id) || 0);
	const delta = stock.status === 'ready' ? stockDelta(stock.row, str(row.material_type), quantity, values.action) : null;

	const set = (field: GuidanceField, value: string) => {
		dirty.current = true;
		if (field === 'nextSteps') stepsFromTemplate.current = false;
		setValues((v) => {
			const next = { ...v, [field]: value } as GuidanceValues;
			if (field === 'pathway' && stepsFromTemplate.current) next.nextSteps = GUIDANCE_PATHWAYS[value] ?? v.nextSteps;
			return next;
		});
		if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
	};

	const insertTemplate = () => {
		dirty.current = true;
		stepsFromTemplate.current = true;
		setValues((v) => ({ ...v, nextSteps: GUIDANCE_PATHWAYS[v.pathway] ?? v.nextSteps }));
		if (errors.nextSteps) setErrors((e) => ({ ...e, nextSteps: undefined }));
	};

	const requestClose = useCallback(async () => {
		if (busy || asking.current) return;
		if (dirty.current) {
			asking.current = true;
			const ok = await confirm('Discard Unsaved Changes?', 'You have unsaved changes. Are you sure you want to close without saving?', 'Discard', true);
			asking.current = false;
			if (!ok) return;
		}
		onClose();
	}, [busy, onClose]);

	const submit = async () => {
		if (busy || asking.current) return;
		setFormError('');
		const fieldErrors = validateGuidance(values);
		setErrors(fieldErrors);
		if (Object.keys(fieldErrors).length) {
			setFormError('Please fix the highlighted fields.');
			focusFirstInvalid();
			return;
		}
		if (values.action === 'Completed' || values.action === 'Denied') {
			asking.current = true;
			const ok =
				values.action === 'Completed'
					? await confirm('Confirm Delivery', `Confirm that ${quantity.toLocaleString()} ${str(row.material_type)} (${str(row.language)}) arrived in ${nation}? This adds them to the nation's stock and cannot be undone.`, 'Confirm Delivered')
					: await confirm('Decline Request', `Decline ${reqCode} for ${nation}? The request is closed and no stock is added.`, 'Decline', true);
			asking.current = false;
			if (!ok) return;
		}
		setBusy(true);
		try {
			const res = await legacy.apiFetch<{ queued?: boolean; message?: string } | null>('/inventory/restock/process', { method: 'POST', body: JSON.stringify(guidancePayload(reqCode, values)) });
			dirty.current = false;
			onClose();
			if (res?.queued) window.EEMTS_UI?.toast('Saved offline — queued for automatic sync when connection returns.', 'warning');
			else window.EEMTS_UI?.toast(res?.message || 'Decision & next-steps guidance sent.', 'success');
			await afterSave({ type: 'restock_guidance', status: values.action, code: reqCode, programId: Number(row.program_id) || 0 });
		} catch (err) {
			const msg = err instanceof Error && err.message ? err.message : 'Failed to save guidance.';
			setFormError(msg);
			window.EEMTS_UI?.toast(msg, 'danger');
		} finally {
			setBusy(false);
		}
	};

	const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
		if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
			e.preventDefault();
			void submit();
		}
	};

	const id = (f: string) => `${uid}-${f}`;
	const err = (f: GuidanceField) =>
		errors[f] ? (
			<div id={id(`${f}-err`)} className="invalid-feedback d-block">
				{errors[f]}
			</div>
		) : null;
	const ctl = (f: GuidanceField, base = 'form-control') => ({
		id: id(f),
		className: `${base}${errors[f] ? ' is-invalid' : ''}`,
		'aria-invalid': Boolean(errors[f]),
		'aria-describedby': errors[f] ? id(`${f}-err`) : undefined,
		value: values[f],
		onChange: (e: { target: { value: string } }) => set(f, e.target.value),
	});

	const projectedLabel = values.action === 'Completed' ? 'After crediting' : 'After delivery';
	const cardNote =
		values.action === 'Completed'
			? 'Saving this decision credits the nation’s stock now. Counts cover all languages.'
			: values.action === 'Denied'
				? 'Declining closes the request without changing the stock.'
				: 'Stock is credited later, when you confirm delivery. Counts cover all languages.';

	return (
		<Modal
			open
			size="lg"
			onClose={() => void requestClose()}
			onKeyDown={onKeyDown}
			title="Continental Hope for Kids — Approval & Next-Steps Guidance Tool"
			actions={
				<>
					<button type="button" className="btn eemts-btn-outline" onClick={() => void requestClose()} disabled={busy}>
						Cancel
					</button>
					<button type="button" className="btn eemts-btn-primary fw-semibold" onClick={() => void submit()} disabled={busy} aria-busy={busy}>
						{busy ? 'Sending Guidance...' : 'Save Decision & Send Next Steps'}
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
				<div className="eemts-rx-guidance-summary border rounded-3 p-3 mb-3 small">
					<div className="d-flex justify-content-between flex-wrap gap-2 mb-1">
						<strong>
							{reqCode} • {nation}
						</strong>
						<span className="badge bg-secondary">{str(row.status)}</span>
					</div>
					<div className="text-muted">
						Requested{' '}
						<strong>
							{quantity.toLocaleString()} {str(row.material_type)} ({str(row.language)})
						</strong>{' '}
						by {str(row.requester_name)}
					</div>
					{str(row.notes) ? (
						<div className="mt-1">
							<em>Note: {str(row.notes)}</em>
						</div>
					) : null}
				</div>
				<StockDeltaCard stock={stock} delta={delta} nation={nation} projectedLabel={projectedLabel} note={cardNote} />
				{formError ? (
					<div className="alert alert-danger py-2 px-3 small" role="alert" tabIndex={-1}>
						{formError}
					</div>
				) : null}
				<fieldset disabled={busy}>
					<div className="row g-3 mb-3">
						<div className="col-md-6">
							<label className="form-label small fw-bold" htmlFor={id('action')}>
								Approval Decision / Stage *
							</label>
							<select {...ctl('action', 'form-select')} onChange={(e) => set('action', e.target.value as GuidanceAction)}>
								{GUIDANCE_ACTIONS.map((a) => (
									<option key={a.value} value={a.value}>
										{a.label}
									</option>
								))}
							</select>
						</div>
						<div className="col-md-6">
							<label className="form-label small fw-bold" htmlFor={id('pathway')}>
								Fulfillment Pathway Template
							</label>
							<select {...ctl('pathway', 'form-select')}>
								{GUIDANCE_PATHWAY_NAMES.map((p, i) => (
									<option key={p} value={p}>
										{i + 1}. {p}
									</option>
								))}
							</select>
						</div>
					</div>
					<div className="row g-3 mb-3">
						<div className="col-md-6">
							<label className="form-label small fw-bold" htmlFor={id('deliveryWindow')}>
								Expected Delivery / Fulfillment Window
							</label>
							<input type="text" placeholder="e.g., 2–3 weeks (By 20 Dec 2026)" {...ctl('deliveryWindow')} />
						</div>
						<div className="col-md-6">
							<label className="form-label small fw-bold" htmlFor={id('trackingInfo')}>
								Waybill / Print Batch / Reference Code
							</label>
							<input type="text" placeholder="e.g., DHL-88412 or HFK-PRINT-UG04" {...ctl('trackingInfo')} />
						</div>
					</div>
					<div className="mb-2">
						<div className="d-flex justify-content-between align-items-center mb-1 gap-2">
							<label className="form-label small fw-bold mb-0" htmlFor={id('nextSteps')}>
								Next-Steps Guidance for the Nation *
							</label>
							<button type="button" className="btn btn-sm eemts-btn-outline py-0 px-2" onClick={insertTemplate}>
								Insert Pathway Template
							</button>
						</div>
						<textarea rows={4} placeholder="Provide clear action steps for the National Director and Fieldworker (customs clearance, local printer contact, pickup coordinator, accountability report)..." {...ctl('nextSteps')} />
						{err('nextSteps')}
					</div>
				</fieldset>
			</form>
		</Modal>
	);
}
