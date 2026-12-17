/**
 * Shared client model for Admin-configured Custom Fields (Item #4).
 */

export type CustomFieldEntity = 'workshop' | 'implementation' | 'church' | 'story' | 'restock';

export type CustomFieldType =
	| 'text'
	| 'textarea'
	| 'number'
	| 'date'
	| 'select'
	| 'multiselect'
	| 'checkbox'
	| 'url'
	| 'phone';

export interface CustomFieldValidation {
	required?: boolean;
	min?: number;
	max?: number;
}

export interface CustomFieldScopeFilter {
	programIds?: number[];
	nations?: string[];
}

export interface CustomFieldDef {
	id: number;
	fieldKey: string;
	entityType: CustomFieldEntity;
	label: string;
	helpText: string;
	fieldType: CustomFieldType;
	options: string[];
	validation: CustomFieldValidation;
	scopeFilter: CustomFieldScopeFilter;
	showInTable: boolean;
	showInExport: boolean;
	sortOrder: number;
	isActive: boolean;
}

export type CustomFieldValues = Record<string, unknown>;
export type CustomFieldErrors = Record<string, string>;

export const ENTITY_LABELS: Record<CustomFieldEntity, string> = {
	workshop: 'Workshops',
	implementation: 'Implementations',
	church: 'Churches',
	story: 'Stories',
	restock: 'Restock Requests',
};

export const FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
	text: 'Short Text',
	textarea: 'Long Text',
	number: 'Number',
	date: 'Date',
	select: 'Single Select',
	multiselect: 'Multi-Select',
	checkbox: 'Checkbox (Yes/No)',
	url: 'Website URL',
	phone: 'Phone Number',
};

export function readBootstrapCustomFields(): CustomFieldDef[] {
	const raw = (window.EEMTS_Legacy?.getState?.() as { customFields?: unknown } | undefined)?.customFields;
	return Array.isArray(raw) ? (raw as CustomFieldDef[]) : [];
}

export function setBootstrapCustomFields(fields: CustomFieldDef[]): void {
	const st = window.EEMTS_Legacy?.getState?.() as { customFields?: CustomFieldDef[] } | undefined;
	if (st) {
		st.customFields = fields.filter((f) => f.isActive);
	}
}

export function fieldsForEntity(
	allFields: CustomFieldDef[],
	entity: CustomFieldEntity,
	ctx: { programId?: number | string; nation?: string } = {},
): CustomFieldDef[] {
	const pid = Number(ctx.programId || 0);
	const nation = String(ctx.nation || '').trim().toLowerCase();

	return allFields
		.filter((f) => f.isActive && f.entityType === entity)
		.filter((f) => {
			const pFilter = Array.isArray(f.scopeFilter?.programIds) ? f.scopeFilter.programIds.map(Number).filter((n) => n > 0) : [];
			if (pFilter.length > 0 && (!pid || !pFilter.includes(pid))) return false;
			const nFilter = Array.isArray(f.scopeFilter?.nations) ? f.scopeFilter.nations.map((n) => String(n).trim().toLowerCase()).filter(Boolean) : [];
			if (nFilter.length > 0 && (!nation || !nFilter.includes(nation))) return false;
			return true;
		})
		.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
}

export function initialCustomFieldValues(raw: unknown): CustomFieldValues {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
	return { ...(raw as CustomFieldValues) };
}

export function validateCustomFields(fields: CustomFieldDef[], values: CustomFieldValues): CustomFieldErrors {
	const errors: CustomFieldErrors = {};
	for (const f of fields) {
		const val = values[f.fieldKey];
		const req = Boolean(f.validation?.required);
		if (f.fieldType === 'checkbox') {
			if (req && val !== true) {
				errors[f.fieldKey] = `${f.label} is required.`;
			}
			continue;
		}
		if (f.fieldType === 'multiselect') {
			const list = Array.isArray(val) ? val.filter(Boolean) : [];
			if (req && list.length === 0) {
				errors[f.fieldKey] = `Please choose at least one option for ${f.label}.`;
			}
			continue;
		}
		const strVal = val == null ? '' : String(val).trim();
		if (!strVal) {
			if (req) errors[f.fieldKey] = `${f.label} is required.`;
			continue;
		}
		if (f.fieldType === 'number') {
			const num = Number(strVal);
			if (!Number.isFinite(num)) {
				errors[f.fieldKey] = `${f.label} must be a valid number.`;
				continue;
			}
			if (typeof f.validation?.min === 'number' && num < f.validation.min) {
				errors[f.fieldKey] = `${f.label} must be at least ${f.validation.min}.`;
				continue;
			}
			if (typeof f.validation?.max === 'number' && num > f.validation.max) {
				errors[f.fieldKey] = `${f.label} must be at most ${f.validation.max}.`;
				continue;
			}
		} else if (f.fieldType === 'url') {
			if (!/^https?:\/\/\S+/i.test(strVal)) {
				errors[f.fieldKey] = `${f.label} must start with http:// or https://.`;
			}
		} else if (f.fieldType === 'date') {
			if (!/^\d{4}-\d{2}-\d{2}$/.test(strVal)) {
				errors[f.fieldKey] = `${f.label} must use a valid date.`;
			}
		}
	}
	return errors;
}

export function slugifyFieldKey(label: string): string {
	const cleaned = label
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9_]+/g, '_')
		.replace(/^_+|_+$/g, '');
	if (!cleaned) return '';
	return (/^[a-z]/.test(cleaned) ? cleaned : `cf_${cleaned}`).slice(0, 60);
}
