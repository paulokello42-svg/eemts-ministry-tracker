import { useSyncExternalStore } from 'react';

let localeVersion = 0;
const localeListeners = new Set<() => void>();
let localeBound = false;

function bumpLocaleVersion(): void {
	localeVersion += 1;
	localeListeners.forEach((l) => l());
}

function subscribeLocale(listener: () => void): () => void {
	if (!localeBound && typeof window !== 'undefined') {
		localeBound = true;
		window.addEventListener('eemts:translations-updated', bumpLocaleVersion);
	}
	localeListeners.add(listener);
	return () => {
		localeListeners.delete(listener);
	};
}

const getLocaleVersion = (): number => localeVersion;

/** Subscribes a React component to `eemts:translations-updated` so `tr(...)` updates immediately on locale changes. */
export function useLocaleVersion(): number {
	return useSyncExternalStore(subscribeLocale, getLocaleVersion, getLocaleVersion);
}

const CONTEXT_KEY_PREFIX_RE = /^(?:MobileNav|Welcome):/;

/** Dynamic-text translation through the legacy i18n engine (window.EEMTS_I18N.d); strips internal context prefix when absent. */
export function tr(text: string): string {
	const d = window.EEMTS_I18N?.d;
	if (typeof d === 'function') return d(text);
	return CONTEXT_KEY_PREFIX_RE.test(text) ? text.replace(CONTEXT_KEY_PREFIX_RE, '') : text;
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

/** Locale-aware integer formatting, honoring the active portal locale. */
export function fmt(n: number): string {
	const loc = currentLocale();
	try {
		return Number(n).toLocaleString(loc);
	} catch {
		return Number(n).toLocaleString('en-US');
	}
}

/** Locale-aware date formatting, honoring the active portal locale with safe fallback. */
export function fmtDate(input: Date | number | string, options?: Intl.DateTimeFormatOptions): string {
	const d = input instanceof Date ? input : new Date(input);
	if (Number.isNaN(d.getTime())) return '';
	const loc = currentLocale();
	try {
		return d.toLocaleDateString(loc, options);
	} catch {
		return d.toLocaleDateString('en-US', options);
	}
}
