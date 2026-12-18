/**
 * Admin Console Custom Fields Builder Card (Item #4).
 * Lets System Administrators create, edit, reorder, and soft-archive custom fields without schema edits.
 */
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Icon } from '../../components/Icon';
import {
	ENTITY_LABELS,
	FIELD_TYPE_LABELS,
	setBootstrapCustomFields,
	slugifyFieldKey,
	type CustomFieldDef,
	type CustomFieldEntity,
	type CustomFieldType,
} from '../../forms/customFields/model';
import { tr, useLocaleVersion } from '../../i18n';
import { apiFetch, apiPost } from '../../legacy';
import { Alert, Button, FieldError, Label, Segmented, SelectField, controlClass } from '../../ui';

interface CustomFieldsResponse {
	fields?: CustomFieldDef[];
}

interface DraftField {
	id: number;
	label: string;
	fieldKey: string;
	entityType: CustomFieldEntity;
	fieldType: CustomFieldType;
	helpText: string;
	optionsText: string;
	required: boolean;
	showInExport: boolean;
	showInTable: boolean;
	sortOrder: number;
}

const EMPTY_DRAFT: DraftField = {
	id: 0,
	label: '',
	fieldKey: '',
	entityType: 'workshop',
	fieldType: 'text',
	helpText: '',
	optionsText: '',
	required: false,
	showInExport: true,
	showInTable: false,
	sortOrder: 10,
};

export function CustomFieldsCard() {
	useLocaleVersion();
	const uid = useId();
	const [fields, setFields] = useState<CustomFieldDef[]>([]);
	const [loading, setLoading] = useState(true);
	const [loadErr, setLoadErr] = useState('');
	const [entityFilter, setEntityFilter] = useState<'all' | CustomFieldEntity>('all');
	const [formOpen, setFormOpen] = useState(false);
	const [draft, setDraft] = useState<DraftField>(EMPTY_DRAFT);
	const [keyTouched, setKeyTouched] = useState(false);
	const [saving, setSaving] = useState(false);
	const [formErr, setFormErr] = useState('');

	useEffect(() => {
		let alive = true;
		setLoading(true);
		setLoadErr('');
		void apiFetch<CustomFieldsResponse>('/admin/custom-fields')
			.then((res) => {
				if (!alive) return;
				const list = res && Array.isArray(res.fields) ? res.fields : [];
				setFields(list);
				setBootstrapCustomFields(list);
			})
			.catch((err) => {
				if (!alive) return;
				setLoadErr(err instanceof Error && err.message ? err.message : 'Unable to load custom fields.');
			})
			.finally(() => {
				if (alive) setLoading(false);
			});
		return () => {
			alive = false;
		};
	}, []);

	const openNew = () => {
		setDraft({ ...EMPTY_DRAFT, entityType: entityFilter === 'all' ? 'workshop' : entityFilter });
		setKeyTouched(false);
		setFormErr('');
		setFormOpen(true);
	};

	const openEdit = (f: CustomFieldDef) => {
		setDraft({
			id: f.id,
			label: f.label,
			fieldKey: f.fieldKey,
			entityType: f.entityType,
			fieldType: f.fieldType,
			helpText: f.helpText,
			optionsText: f.options.join('\n'),
			required: Boolean(f.validation?.required),
			showInExport: f.showInExport,
			showInTable: f.showInTable,
			sortOrder: f.sortOrder,
		});
		setKeyTouched(true);
		setFormErr('');
		setFormOpen(true);
	};

	const submitField = async (e: FormEvent) => {
		e.preventDefault();
		setFormErr('');
		if (!draft.label.trim()) {
			setFormErr('Field label is required.');
			return;
		}
		const isChoice = draft.fieldType === 'select' || draft.fieldType === 'multiselect';
		const options = draft.optionsText
			.split(/\r?\n/)
			.map((s) => s.trim())
			.filter(Boolean);
		if (isChoice && options.length === 0) {
			setFormErr('Enter at least one choice option (one per line).');
			return;
		}
		setSaving(true);
		try {
			const res = await apiPost<{ fields?: CustomFieldDef[] }>('/admin/custom-fields', {
				id: draft.id,
				label: draft.label.trim(),
				fieldKey: draft.fieldKey.trim() || slugifyFieldKey(draft.label),
				entityType: draft.entityType,
				fieldType: draft.fieldType,
				helpText: draft.helpText.trim(),
				options,
				validation: { required: draft.required },
				showInExport: draft.showInExport,
				showInTable: draft.showInTable,
				sortOrder: Number(draft.sortOrder || 10),
			});
			const list = Array.isArray(res?.fields) ? res.fields : [];
			setFields(list);
			setBootstrapCustomFields(list);
			setFormOpen(false);
			window.EEMTS_UI?.toast(draft.id > 0 ? 'Custom field updated.' : 'Custom field added.', 'success');
		} catch (err) {
			setFormErr(err instanceof Error && err.message ? err.message : 'Could not save custom field.');
		} finally {
			setSaving(false);
		}
	};

	const toggleArchive = async (f: CustomFieldDef) => {
		try {
			const restore = !f.isActive;
			const res = await apiFetch<{ fields?: CustomFieldDef[] }>(`/admin/custom-fields/${f.id}${restore ? '?restore=1' : ''}`, {
				method: 'DELETE',
			});
			const list = Array.isArray(res?.fields) ? res.fields : [];
			setFields(list);
			setBootstrapCustomFields(list);
			window.EEMTS_UI?.toast(restore ? `Restored "${f.label}".` : `Archived "${f.label}".`, 'success');
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error && err.message ? err.message : 'Unable to update field status.', 'danger');
		}
	};

	const visible = entityFilter === 'all' ? fields : fields.filter((f) => f.entityType === entityFilter);
	const needsOptions = draft.fieldType === 'select' || draft.fieldType === 'multiselect';

	return (
		<div className="eemts-card tw-p-4 md:tw-p-6">
			<div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3 tw-mb-4">
				<div>
					<h6 className="eemts-card-title tw-mb-1">{tr('Custom Ministry Fields')}</h6>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-0">
						{tr('Add extra fields to Workshops, Implementations, Churches, or Stories without modifying the database schema.')}
					</p>
				</div>
				<Button variant="primary" size="sm" onClick={openNew}>
					<Icon name="plus" className="eemts-icon-xs tw-me-1" /> {tr('Add Custom Field')}
				</Button>
			</div>

			<div className="tw-mb-4 tw-overflow-x-auto">
				<Segmented
					label={tr('Filter custom fields by record type')}
					value={entityFilter}
					onChange={setEntityFilter}
					options={[
						{ value: 'all', label: tr('All') },
						{ value: 'workshop', label: tr('Workshops') },
						{ value: 'implementation', label: tr('Implementations') },
						{ value: 'story', label: tr('Stories') },
						{ value: 'church', label: tr('Churches') },
					]}
				/>
			</div>

			{formOpen && (
				<form className="eemts-profile-subpanel tw-mb-4" onSubmit={(e) => void submitField(e)} noValidate>
					<div className="tw-flex tw-items-center tw-justify-between tw-mb-3">
						<span className="tw-font-semibold tw-text-eemts-text">{draft.id > 0 ? tr('Edit Custom Field') : tr('New Custom Field')}</span>
						<Button type="button" variant="outline" size="sm" onClick={() => setFormOpen(false)}>
							{tr('Cancel')}
						</Button>
					</div>
					{formErr && (
						<Alert tone="danger" className="tw-mb-3">
							{formErr}
						</Alert>
					)}
					<div className="tw-grid tw-grid-cols-12 tw-gap-3">
						<div className="tw-col-span-12 md:tw-col-span-6">
							<Label htmlFor={`${uid}-label`}>
								{tr('Field Label')} <span className="eemts-rx-danger-text">*</span>
							</Label>
							<input
								id={`${uid}-label`}
								type="text"
								className={controlClass('input')}
								value={draft.label}
								placeholder="e.g. Sponsoring Network"
								onChange={(e) => {
									const label = e.target.value;
									setDraft((d) => ({
										...d,
										label,
										fieldKey: !keyTouched && d.id === 0 ? slugifyFieldKey(label) : d.fieldKey,
									}));
								}}
							/>
						</div>
						<div className="tw-col-span-12 md:tw-col-span-6">
							<Label htmlFor={`${uid}-key`}>{tr('Field Key')}</Label>
							<input
								id={`${uid}-key`}
								type="text"
								className={controlClass('input')}
								value={draft.fieldKey}
								disabled={draft.id > 0}
								placeholder="sponsoring_network"
								onChange={(e) => {
									setKeyTouched(true);
									setDraft((d) => ({ ...d, fieldKey: e.target.value }));
								}}
							/>
						</div>
						<div className="tw-col-span-12 md:tw-col-span-4">
							<Label htmlFor={`${uid}-entity`}>
								{tr('Target Form')} <span className="eemts-rx-danger-text">*</span>
							</Label>
							<SelectField
								id={`${uid}-entity`}
								aria-label={tr('Target Form')}
								value={draft.entityType}
								onChange={(v) => setDraft((d) => ({ ...d, entityType: v as CustomFieldEntity }))}
								options={(Object.keys(ENTITY_LABELS) as CustomFieldEntity[]).map((k) => ({ value: k, label: tr(ENTITY_LABELS[k]) }))}
							/>
						</div>
						<div className="tw-col-span-12 md:tw-col-span-4">
							<Label htmlFor={`${uid}-type`}>
								{tr('Input Type')} <span className="eemts-rx-danger-text">*</span>
							</Label>
							<SelectField
								id={`${uid}-type`}
								aria-label={tr('Input Type')}
								value={draft.fieldType}
								onChange={(v) => setDraft((d) => ({ ...d, fieldType: v as CustomFieldType }))}
								options={(Object.keys(FIELD_TYPE_LABELS) as CustomFieldType[]).map((k) => ({ value: k, label: tr(FIELD_TYPE_LABELS[k]) }))}
							/>
						</div>
						<div className="tw-col-span-12 md:tw-col-span-4">
							<Label htmlFor={`${uid}-order`}>{tr('Display Order')}</Label>
							<input
								id={`${uid}-order`}
								type="number"
								className={controlClass('input')}
								value={draft.sortOrder}
								min={0}
								max={9999}
								onChange={(e) => setDraft((d) => ({ ...d, sortOrder: Number(e.target.value || 10) }))}
							/>
						</div>
						<div className="tw-col-span-12">
							<Label htmlFor={`${uid}-help`}>{tr('Helper Hint (optional)')}</Label>
							<input
								id={`${uid}-help`}
								type="text"
								className={controlClass('input')}
								value={draft.helpText}
								placeholder="Short guidance shown beneath the field"
								onChange={(e) => setDraft((d) => ({ ...d, helpText: e.target.value }))}
							/>
						</div>
						{needsOptions && (
							<div className="tw-col-span-12">
								<Label htmlFor={`${uid}-opts`}>
									{tr('Options (one per line)')} <span className="eemts-rx-danger-text">*</span>
								</Label>
								<textarea
									id={`${uid}-opts`}
									rows={3}
									className={controlClass('input')}
									value={draft.optionsText}
									placeholder={'Option A\nOption B\nOption C'}
									onChange={(e) => setDraft((d) => ({ ...d, optionsText: e.target.value }))}
								/>
							</div>
						)}
						<div className="tw-col-span-12 tw-flex tw-flex-wrap tw-gap-4 tw-pt-1">
							<label className="eemts-ui-small tw-flex tw-items-center tw-gap-2">
								<input type="checkbox" checked={draft.required} onChange={(e) => setDraft((d) => ({ ...d, required: e.target.checked }))} />
								<span>{tr('Required')}</span>
							</label>
							<label className="eemts-ui-small tw-flex tw-items-center tw-gap-2">
								<input type="checkbox" checked={draft.showInExport} onChange={(e) => setDraft((d) => ({ ...d, showInExport: e.target.checked }))} />
								<span>{tr('Include in Exports')}</span>
							</label>
						</div>
					</div>
					<div className="tw-mt-4 tw-flex tw-justify-end tw-gap-2">
						<Button type="submit" variant="primary" size="sm" disabled={saving}>
							{saving ? tr('Saving...') : tr('Save Custom Field')}
						</Button>
					</div>
				</form>
			)}

			{loadErr && (
				<Alert tone="danger" className="tw-mb-3">
					{loadErr} <FieldError id={`${uid}-retry`}>{undefined}</FieldError>
				</Alert>
			)}

			{loading ? (
				<div className="eemts-skel" style={{ width: '100%', height: 84 }} />
			) : visible.length === 0 ? (
				<p className="tw-text-eemts-muted-text eemts-ui-small tw-mb-0">{tr('No custom fields configured for this view yet.')}</p>
			) : (
				<div className="eemts-ui-table-wrap">
					<table className="eemts-ui-table eemts-airy-table tw-align-middle tw-mb-0 eemts-ui-small">
						<thead>
							<tr>
								<th>{tr('Label')}</th>
								<th>{tr('Key')}</th>
								<th>{tr('Form')}</th>
								<th>{tr('Type')}</th>
								<th>{tr('Status')}</th>
								<th className="tw-text-end">{tr('Actions')}</th>
							</tr>
						</thead>
						<tbody>
							{visible.map((f) => (
								<tr key={f.id}>
									<td>
										<span className="tw-font-semibold">{f.label}</span>
										{f.validation?.required ? <span className="eemts-badge-blue tw-ms-2">{tr('Required')}</span> : null}
									</td>
									<td>
										<code>{f.fieldKey}</code>
									</td>
									<td>{tr(ENTITY_LABELS[f.entityType] ?? f.entityType)}</td>
									<td>{tr(FIELD_TYPE_LABELS[f.fieldType] ?? f.fieldType)}</td>
									<td>
										<span className={f.isActive ? 'eemts-badge-green-soft' : 'eemts-badge-gray'}>
											{f.isActive ? tr('Active') : tr('Archived')}
										</span>
									</td>
									<td className="tw-text-end tw-whitespace-nowrap">
										<Button type="button" variant="outline" size="sm" className="tw-me-1" onClick={() => openEdit(f)}>
											{tr('Edit')}
										</Button>
										<Button type="button" variant="outline" size="sm" onClick={() => void toggleArchive(f)}>
											{f.isActive ? tr('Archive') : tr('Restore')}
										</Button>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}
