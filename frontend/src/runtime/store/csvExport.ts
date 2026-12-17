/**
 * Formula-safe CSV serializer and browser download helper.
 */
import type { CsvRow } from './types';

const FORMULA_LEAD_RE = /^[\t\r ]*[=+\-@\t\r]/;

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

export function buildCsvContent(rows: ReadonlyArray<CsvRow>, headers: ReadonlyArray<string>): string {
	const lines: string[] = [headers.join(',')];
	for (const row of rows) {
		lines.push(headers.map((header) => csvSafeCell(row[header])).join(','));
	}
	return lines.join('\n');
}

export function downloadCsv(filename: string, rows: ReadonlyArray<CsvRow>, headers: ReadonlyArray<string>): void {
	const csv = buildCsvContent(rows, headers);
	const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
	const anchor = document.createElement('a');
	anchor.href = URL.createObjectURL(blob);
	anchor.download = filename;
	anchor.click();
}
