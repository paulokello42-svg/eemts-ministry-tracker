/**
 * Renders active Admin-configured custom fields inside Workshop, Implementation, and Story forms.
 * Uses only EEMTS branded controls and BRAND_TOKENS.md classes.
 */
import { useId } from 'react';
import { tr, useLocaleVersion } from '../../i18n';
import { DateField, FieldError, Label, SelectField, controlClass } from '../../ui';
import type { CustomFieldDef, CustomFieldErrors, CustomFieldValues } from './model';

export function CustomFieldsSection({
	fields,
	values,
	errors,
	onChange,
}: {
	fields: CustomFieldDef[];
	values: CustomFieldValues;
	errors: CustomFieldErrors;
	onChange: (key: string, value: unknown) => void;
}) {
	useLocaleVersion();
	const uid = useId();
	if (!fields.length) return null;

	return (
		<section className="eemts-card tw-p-4 tw-mt-4 eemts-cf-section" aria-label={tr('Additional Fields')}>
			<h6 className="eemts-card-title tw-mb-3">{tr('Additional Ministry Fields')}</h6>
			<div className="tw-grid tw-grid-cols-12 tw-gap-3">
				{fields.map((f) => {
					const id = `${uid}-${f.fieldKey}`;
					const errId = `${id}-err`;
					const err = errors[f.fieldKey];
					const val = values[f.fieldKey];
					const req = Boolean(f.validation?.required);
					const fullSpan = f.fieldType === 'textarea' || f.fieldType === 'multiselect';
					const colCls = fullSpan ? 'tw-col-span-12' : 'tw-col-span-12 md:tw-col-span-6';

					if (f.fieldType === 'checkbox') {
						return (
							<div key={f.fieldKey} className="tw-col-span-12">
								<label className="eemts-profile-toggle-row" htmlFor={id}>
									<input
										id={id}
										type="checkbox"
										checked={val === true || val === '1' || val === 1}
										aria-invalid={err ? true : undefined}
										aria-describedby={err ? errId : undefined}
										onChange={(e) => onChange(f.fieldKey, e.target.checked)}
									/>
									<span>
										{f.label}
										{req ? ' *' : ''}
									</span>
								</label>
								{f.helpText && <p className="eemts-ui-small tw-text-eemts-muted-text tw-mt-1 tw-mb-0">{f.helpText}</p>}
								<FieldError id={errId}>{err}</FieldError>
							</div>
						);
					}

					if (f.fieldType === 'multiselect') {
						const picked = Array.isArray(val) ? val.map(String) : [];
						const toggleOpt = (opt: string) => {
							const next = picked.includes(opt) ? picked.filter((item) => item !== opt) : [...picked, opt];
							onChange(f.fieldKey, next);
						};
						return (
							<div key={f.fieldKey} className={colCls}>
								<Label>
									{f.label}
									{req ? <span className="eemts-rx-danger-text"> *</span> : null}
								</Label>
								<div className="tw-flex tw-flex-wrap tw-gap-2 tw-mt-1" role="group" aria-label={f.label}>
									{f.options.map((opt) => {
										const active = picked.includes(opt);
										return (
											<button
												key={opt}
												type="button"
												aria-pressed={active}
												className={`eemts-ui-btn eemts-ui-btn-sm ${active ? 'eemts-btn-primary' : 'eemts-btn-outline'}`}
												onClick={() => toggleOpt(opt)}
											>
												{opt}
											</button>
										);
									})}
								</div>
								{f.helpText && <p className="eemts-ui-small tw-text-eemts-muted-text tw-mt-1 tw-mb-0">{f.helpText}</p>}
								<FieldError id={errId}>{err}</FieldError>
							</div>
						);
					}

					return (
						<div key={f.fieldKey} className={colCls}>
							<Label htmlFor={id}>
								{f.label}
								{req ? <span className="eemts-rx-danger-text"> *</span> : null}
							</Label>
							{f.fieldType === 'textarea' ? (
								<textarea
									id={id}
									rows={2}
									className={controlClass('textarea')}
									value={val == null ? '' : String(val)}
									aria-invalid={err ? true : undefined}
									aria-describedby={err ? errId : undefined}
									onChange={(e) => onChange(f.fieldKey, e.target.value)}
								/>
							) : f.fieldType === 'select' ? (
								<SelectField
									id={id}
									aria-label={f.label}
									value={val == null ? '' : String(val)}
									options={[{ value: '', label: tr('Choose...') }, ...f.options.map((o) => ({ value: o, label: o }))]}
									onChange={(v) => onChange(f.fieldKey, v)}
								/>
							) : f.fieldType === 'date' ? (
								<DateField
									id={id}
									value={val == null ? '' : String(val)}
									aria-invalid={err ? true : undefined}
									aria-describedby={err ? errId : undefined}
									onChange={(v) => onChange(f.fieldKey, v)}
								/>
							) : (
								<input
									id={id}
									type={f.fieldType === 'number' ? 'number' : f.fieldType === 'url' ? 'url' : f.fieldType === 'phone' ? 'tel' : 'text'}
									className={controlClass('input')}
									value={val == null ? '' : String(val)}
									min={typeof f.validation?.min === 'number' ? f.validation.min : undefined}
									max={typeof f.validation?.max === 'number' ? f.validation.max : undefined}
									aria-invalid={err ? true : undefined}
									aria-describedby={err ? errId : undefined}
									onChange={(e) => onChange(f.fieldKey, e.target.value)}
								/>
							)}
							{f.helpText && <p className="eemts-ui-small tw-text-eemts-muted-text tw-mt-1 tw-mb-0">{f.helpText}</p>}
							<FieldError id={errId}>{err}</FieldError>
						</div>
					);
				})}
			</div>
		</section>
	);
}
