/**
 * Formula-safe CSV serializer and browser download helper.
 */
import type { CustomFieldDef, CustomFieldEntity, CustomFieldType } from '../../forms/customFields/model';
import type { CsvRow } from './types';

const FORMULA_LEAD_RE = /^[\t\r\n ]*[=+\-@\t\r]/;

export interface CsvExportOptions {
	entityType?: CustomFieldEntity;
	customFields?: ReadonlyArray<CustomFieldDef>;
}

function readGlobalCustomFields(): CustomFieldDef[] {
	try {
		const win =
			typeof window !== 'undefined'
				? (window as { EEMTS_Legacy?: { getState?: () => { customFields?: unknown } } })
				: undefined;
		const raw = win?.EEMTS_Legacy?.getState?.()?.customFields;
		return Array.isArray(raw) ? (raw as CustomFieldDef[]) : [];
	} catch {
		return [];
	}
}

function resolveEntityType(filename: string, explicit?: CustomFieldEntity): CustomFieldEntity | undefined {
	if (explicit) return explicit;
	const lower = filename.toLowerCase();
	if (lower.includes('workshop')) return 'workshop';
	if (lower.includes('implementation')) return 'implementation';
	return undefined;
}

function resolveExportCustomFields(options?: CsvExportOptions): CustomFieldDef[] {
	if (!options?.entityType && !options?.customFields) return [];
	const source = options.customFields ?? readGlobalCustomFields();
	return source
		.filter(
			(f) =>
				Boolean(f) &&
				f.isActive !== false &&
				Boolean(f.showInExport) &&
				Boolean(f.fieldKey) &&
				(!options.entityType || f.entityType === options.entityType),
		)
		.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.id ?? 0) - (b.id ?? 0));
}

function formatCsvCustomFieldValue(value: unknown, fieldType?: CustomFieldType): string {
	if (value === null || value === undefined) return '';
	if (fieldType === 'checkbox' || typeof value === 'boolean') {
		if (value === true || value === 'true' || value === 1 || value === '1' || value === 'yes' || value === 'Yes') return 'Yes';
		if (value === false || value === 'false' || value === 0 || value === '0' || value === 'no' || value === 'No') return 'No';
		if (value === '') return '';
		return value ? 'Yes' : 'No';
	}
	if (Array.isArray(value)) {
		return value
			.map((v) => (v === null || v === undefined ? '' : String(v).trim()))
			.filter(Boolean)
			.join(', ');
	}
	return String(value);
}

/**
 * Neutralize spreadsheet formula triggers (`=`, `+`, `-`, `@`, tab, CR) by prefixing an apostrophe,
 * then RFC-4180 quote every cell.
 */
export function csvSafeCell(value: unknown): string {
	let text = value === null || value === undefined ? '' : String(value);
	if (FORMULA_LEAD_RE.test(text)) {
		text = `'${text}`;
	}
	return `"${text.replace(/"/g, '""')}"`;
}

export function buildCsvContent(
	rows: ReadonlyArray<CsvRow>,
	headers: ReadonlyArray<string>,
	options?: CsvExportOptions,
): string {
	const customFields = resolveExportCustomFields(options);
	const headerLine = [
		...headers,
		...customFields.map((cf) => csvSafeCell(cf.label || cf.fieldKey)),
	].join(',');
	const lines: string[] = [headerLine];
	for (const row of rows) {
		const baseCells = headers.map((header) => csvSafeCell(row[header]));
		const cfMap =
			row.customFields && typeof row.customFields === 'object' && !Array.isArray(row.customFields)
				? (row.customFields as Record<string, unknown>)
				: undefined;
		const cfCells = customFields.map((cf) =>
			csvSafeCell(formatCsvCustomFieldValue(cfMap?.[cf.fieldKey], cf.fieldType)),
		);
		lines.push([...baseCells, ...cfCells].join(','));
	}
	return lines.join('\n');
}

export function downloadCsv(
	filename: string,
	rows: ReadonlyArray<CsvRow>,
	headers: ReadonlyArray<string>,
	options?: CsvExportOptions,
): void {
	const entityType = resolveEntityType(filename, options?.entityType);
	const csv = buildCsvContent(rows, headers, {
		entityType,
		customFields: options?.customFields ?? (entityType ? readGlobalCustomFields() : undefined),
	});
	const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
	const anchor = document.createElement('a');
	anchor.href = URL.createObjectURL(blob);
	anchor.download = filename;
	anchor.click();
}
