/** Dynamic-text translation through the legacy i18n engine (window.EEMTS_I18N.d); identity when absent. */
export function tr(text: string): string {
	const d = window.EEMTS_I18N?.d;
	return typeof d === 'function' ? d(text) : text;
}

/** The active interface locale (en-US when the i18n engine is absent). */
export function currentLocale(): string {
	return window.EEMTS_I18N?.getLocale?.() || 'en-US';
}

/**
 * Asks the i18n engine to translate text React draws outside the DOM (chart legends, axis and
 * doughnut labels), which its DOM pass never sees. When new translations arrive it fires
 * eemts:translations-updated, so the screen renders again with them.
 */
export function requestTranslations(texts: string[]): void {
	const i18n = window.EEMTS_I18N;
	const translate = i18n?.translateDynamic;
	if (currentLocale() === 'en-US' || typeof translate !== 'function') return;
	const missing = Array.from(new Set(texts.filter((t) => t && tr(t) === t)));
	if (!missing.length) return;
	void (translate as (t: string[]) => Promise<void>)(missing)
		.then(() => {
			if (missing.some((t) => tr(t) !== t)) window.dispatchEvent(new CustomEvent('eemts:translations-updated'));
		})
		.catch(() => {});
}

/** Locale-aware integer formatting, matching the legacy Number#toLocaleString() output. */
export function fmt(n: number): string {
	return n.toLocaleString();
}
