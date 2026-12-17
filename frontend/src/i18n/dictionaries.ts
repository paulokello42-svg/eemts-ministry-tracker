/**
 * Unified 3-tier static UI dictionaries across the 9 canonical Translator::SUPPORTED_LOCALES.
 * Strictly exact locale lookup only — NO fuzzy prefix aliasing (e.g. 'es-ES' never aliases 'es').
 */
import { TIER1_ENTRIES, type SupportedLocale, type TierEntryMap } from './tier1-chrome';
import { TIER2_ENTRIES } from './tier2-domain';
import { TIER3_ENTRIES } from './tier3-admin';

export type { SupportedLocale, TierEntryMap };

export const SUPPORTED_LOCALE_CODES: readonly SupportedLocale[] = [
	'en-GB',
	'en-US',
	'fr-AF',
	'sw',
	'fr',
	'es',
	'pt',
	'zh',
	'ar',
] as const;

function buildLocaleMap(entries: TierEntryMap): Record<SupportedLocale, Record<string, string>> {
	const out: Record<SupportedLocale, Record<string, string>> = {
		'en-GB': {},
		'en-US': {},
		'fr-AF': {},
		sw: {},
		fr: {},
		es: {},
		pt: {},
		zh: {},
		ar: {},
	};
	for (const [key, perLocale] of Object.entries(entries)) {
		for (const loc of SUPPORTED_LOCALE_CODES) {
			out[loc][key] = perLocale[loc];
		}
	}
	return out;
}

export const TIER1_CHROME: Record<SupportedLocale, Record<string, string>> = buildLocaleMap(TIER1_ENTRIES);
export const TIER2_DOMAIN: Record<SupportedLocale, Record<string, string>> = buildLocaleMap(TIER2_ENTRIES);
export const TIER3_ADMIN: Record<SupportedLocale, Record<string, string>> = buildLocaleMap(TIER3_ENTRIES);

export const TIERED_DICTIONARIES: Record<SupportedLocale, Record<string, string>> = (() => {
	const merged: Record<SupportedLocale, Record<string, string>> = {
		'en-GB': {},
		'en-US': {},
		'fr-AF': {},
		sw: {},
		fr: {},
		es: {},
		pt: {},
		zh: {},
		ar: {},
	};
	for (const loc of SUPPORTED_LOCALE_CODES) {
		Object.assign(merged[loc], TIER1_CHROME[loc], TIER2_DOMAIN[loc], TIER3_ADMIN[loc]);
	}
	return merged;
})();

const CANONICAL_SET = new Set<string>(SUPPORTED_LOCALE_CODES);

export function hasStaticLocale(locale: string): locale is SupportedLocale {
	return CANONICAL_SET.has(locale);
}

export function getStaticDictionary(locale: string): Record<string, string> {
	return hasStaticLocale(locale) ? TIERED_DICTIONARIES[locale] : {};
}
