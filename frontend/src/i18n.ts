/** Dynamic-text translation through the legacy i18n engine (window.EEMTS_I18N.d); identity when absent. */
export function tr(text: string): string {
	const d = window.EEMTS_I18N?.d;
	return typeof d === 'function' ? d(text) : text;
}

/** Locale-aware integer formatting, matching the legacy Number#toLocaleString() output. */
export function fmt(n: number): string {
	return n.toLocaleString();
}
