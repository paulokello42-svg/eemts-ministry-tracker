/**
 * Request Hope for Kids Restock and Add Books to Nation Inventory: React versions of
 * #eemtsRestockModal / #eemtsAddBooksModal and their modals.js logic, opened through
 * EEMTS_Modals.openRestockModal() / openAddBooksModal() (see FormsHost.tsx).
 *
 * Differences from the legacy forms: field-level errors, an approval card showing the nation's
 * stock before and after, a role notice that follows the chosen nation, and an idempotency key
 * so a double submit or a retry never files the request twice. Endpoints are the same.
 */
import { useCallback, useId, useRef, useState, type KeyboardEvent } from 'react';
import { FieldError, Modal } from '../ui';
import { tr, useLocaleVersion } from '../i18n';
import { getLegacy } from '../legacy';
import { LanguageOptions, afterSave, confirmAsk as confirm, focusFirstInvalid } from './common';
import { StockDeltaCard, useNationStock } from './stock/StockDeltaCard';
import {
	MAX_STOCK_QUANTITY,
	hfkPrograms,
	initialStockValues,
	isDirectNd,
	materialOptions,
	newIdempotencyKey,
	stockDelta,
	stockNations,
	stockPayload,
	validateStock,
	withProgram,
	type StockContext,
	type StockErrors,
	type StockField,
	type StockKind,
	type StockValues,
} from './stock/model';
import { findProgram, type FormProgram } from './workshop/model';

export interface StockRequest {
	kind: StockKind;
	programId: unknown;
	nation: string;
}

const TEXT = {
	restock: {
		title: 'Request Hope for Kids Material Restock',
		submit: 'Submit HFK Restock Request',
		busy: 'Submitting...',
		programLabel: 'Training Program (Hope for Kids Only) *',
		materialLabel: 'Material Type *',
		quantityLabel: 'Quantity *',
		notesLabel: 'Justification / Distribution Plan *',
		notesPlaceholder: 'Specify upcoming Hope for Kids workshops or church implementations...',
		done: 'Hope for Kids restock request submitted.',
		failed: 'Failed to submit Hope for Kids restock request.',
	},
	addBooks: {
		title: 'Add Books to Nation Inventory',
		submit: 'Add Books to Inventory',
		busy: 'Saving...',
		programLabel: 'Training Program *',
		materialLabel: 'Book / Material Type *',
		quantityLabel: 'Quantity of Books *',
		notesLabel: 'Source / Justification Note *',
		notesPlaceholder: 'e.g., Local print run batch #2, National office stock intake...',
		done: 'Books processed.',
		failed: 'Failed to add books.',
	},
} as const;

export function StockForm({ request, onClose }: { request: StockRequest; onClose: () => void }) {
	useLocaleVersion();
	const uid = useId();
	const legacy = getLegacy();
	const kind = request.kind;
	const t = TEXT[kind];
	const ctx = legacy.getState().context as StockContext | null;
	const allPrograms = legacy.getState().programs as FormProgram[];
	const programs = kind === 'restock' ? hfkPrograms(allPrograms) : allPrograms;
	const nations = stockNations(ctx);

	const [values, setValues] = useState<StockValues>(() => initialStockValues(kind, request.programId, request.nation, allPrograms, nations));
	const [errors, setErrors] = useState<StockErrors>({});
	const [formError, setFormError] = useState('');
	const [busy, setBusy] = useState(false);
	const dirty = useRef(false);
	const asking = useRef(false);
	// One key per opened form: a double click, a retry or an offline replay files the request once.
	const idemKey = useRef(newIdempotencyKey(kind === 'restock' ? 'rs' : 'ab'));

	const prog = findProgram(programs, values.programId);
	const materials = materialOptions(prog);
	const direct = kind === 'addBooks' && isDirectNd(ctx, values.nation);
	const stock = useNationStock(values.nation, Number(values.programId) || 0);
	const qty = /^\d+$/.test(values.quantity.trim()) ? Number(values.quantity.trim()) : 0;
	const delta = stock.status === 'ready' ? stockDelta(stock.row, values.materialType, qty, kind === 'addBooks' && direct ? 'Completed' : 'Pending') : null;

	const set = (field: StockField, value: string) => {
		dirty.current = true;
		setValues((v) => (field === 'programId' ? withProgram(v, value, programs) : { ...v, [field]: value }));
		if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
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
		const fieldErrors = validateStock(values, kind);
		setErrors(fieldErrors);
		if (Object.keys(fieldErrors).length) {
			setFormError(tr('Please fix the highlighted fields.'));
			focusFirstInvalid();
			return;
		}
		setBusy(true);
		try {
			const path = kind === 'restock' ? '/inventory/restock' : '/inventory/add-books';
			const res = await legacy.apiFetch<{ queued?: boolean; message?: string; reqCode?: string } | null>(path, { method: 'POST', body: JSON.stringify(stockPayload(values, idemKey.current)) });
			dirty.current = false;
			onClose();
			if (res?.queued) window.EEMTS_UI?.toast('Saved offline — queued for automatic sync when connection returns.', 'warning');
			else window.EEMTS_UI?.toast(res?.message || t.done, 'success');
			await afterSave({ type: kind === 'restock' ? 'restock' : 'add_books', status: '', code: res?.reqCode || '', programId: Number(values.programId) });
		} catch (err) {
			const msg = err instanceof Error && err.message ? err.message : t.failed;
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
	const err = (f: StockField) =>
		<FieldError id={id(`${f}-err`)}>{errors[f]}</FieldError>;
	const ctl = (f: StockField, base = 'eemts-ui-control') => ({
		id: id(f),
		className: base,
		'aria-invalid': Boolean(errors[f]),
		'aria-describedby': errors[f] ? id(`${f}-err`) : undefined,
		value: values[f],
		onChange: (e: { target: { value: string } }) => set(f, e.target.value),
	});

	const submitLabel = kind === 'addBooks' && !direct ? tr('Submit for ND Approval') : tr(t.submit);
	const cardNote =
		kind === 'restock'
			? tr('Stock is credited when the Continental Hope for Kids Project Manager confirms delivery. Counts cover all languages.')
			: direct
				? tr('Added to the nation’s stock as soon as you save. Counts cover all languages.')
				: tr('Added once your National Director approves. Counts cover all languages.');

	return (
		<Modal
			open
			onClose={() => void requestClose()}
			onKeyDown={onKeyDown}
			title={tr(t.title)}
			actions={
				<>
					<button type="button" className="eemts-ui-btn eemts-btn-outline" onClick={() => void requestClose()} disabled={busy}>
						{tr('Cancel')}
					</button>
					<button type="button" className="eemts-ui-btn eemts-btn-primary" onClick={() => void submit()} disabled={busy} aria-busy={busy}>
						{busy ? tr(t.busy) : submitLabel}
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
				<div className="eemts-tan-callout tw-p-2 tw-px-4 eemts-ui-small tw-mb-4">
					{kind === 'restock' ? (
						<>
							<strong>{tr('Policy')}:</strong> {tr('Only Hope for Kids is restocked outside the national level. If requested by an IFW, your National Director must approve it first before it reaches the Continental Hope for Kids Project Manager.')}
						</>
					) : direct ? (
						<>
							<strong>{tr('National Director Direct Stock Entry:')}</strong> {tr('Books added here are credited immediately to')} <span translate="no">{values.nation || tr('your nation')}</span>.
						</>
					) : (
						<>
							<strong>{tr('Fieldworker Approval Workflow:')}</strong> {tr('Your book addition request will be sent to the National Director of')} <span translate="no">{values.nation || tr('your nation')}</span> {tr('for approval before inventory increases.')}
						</>
					)}
				</div>
				{formError ? (
					<div className="eemts-ui-alert eemts-ui-alert-danger tw-py-2 tw-px-4 eemts-ui-small" role="alert" tabIndex={-1}>
						{formError}
					</div>
				) : null}
				<fieldset disabled={busy}>
					<div className="tw-mb-2">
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
					<div className="tw-mb-2">
						<label className="eemts-ui-label" htmlFor={id('programId')}>
							{tr(t.programLabel)}
						</label>
						<select {...ctl('programId', 'eemts-ui-control eemts-ui-select')}>
							{programs.map((p) => (
								<option key={String(p.id)} value={String(p.id)}>
									{p.name}
								</option>
							))}
						</select>
						{err('programId')}
					</div>
					<div className="tw-mb-2">
						<label className="eemts-ui-label" htmlFor={id('materialType')}>
							{tr(t.materialLabel)}
						</label>
						<select {...ctl('materialType', 'eemts-ui-control eemts-ui-select')}>
							{materials.map((m) => (
								<option key={m.value} value={m.value}>
									{m.label}
								</option>
							))}
						</select>
						{err('materialType')}
					</div>
					<div className="tw-grid tw-grid-cols-12 tw-gap-2 tw-mb-2">
						<div className="tw-col-span-6">
							<label className="eemts-ui-label" htmlFor={id('language')}>
								{tr('Language')} *
							</label>
							<select {...ctl('language', 'eemts-ui-control eemts-ui-select')}>
								<LanguageOptions selected={values.language} />
							</select>
							{err('language')}
						</div>
						<div className="tw-col-span-6">
							<label className="eemts-ui-label" htmlFor={id('quantity')}>
								{tr(t.quantityLabel)}
							</label>
							<input type="number" inputMode="numeric" min={1} max={MAX_STOCK_QUANTITY} step={1} {...ctl('quantity')} />
							{err('quantity')}
						</div>
					</div>
					<StockDeltaCard
						stock={stock}
						delta={delta}
						nation={values.nation}
						requestedLabel={tr(kind === 'restock' ? 'Requested' : direct ? 'Adding' : 'Requested')}
						projectedLabel={tr(kind === 'addBooks' && direct ? 'After saving' : 'After approval')}
						note={cardNote}
					/>
					<div className="tw-mb-2">
						<label className="eemts-ui-label" htmlFor={id('notes')}>
							{tr(t.notesLabel)}
						</label>
						<textarea rows={2} placeholder={tr(t.notesPlaceholder)} {...ctl('notes')} />
						{err('notes')}
					</div>
				</fieldset>
			</form>
		</Modal>
	);
}
