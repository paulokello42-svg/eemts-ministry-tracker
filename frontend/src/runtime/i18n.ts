/**
 * Native TypeScript runtime for window.EEMTS_I18N.
 * Manages portal locale, RTL direction mirroring, static dictionary lookups, and batched dynamic translation.
 */

import { getStaticDictionary, SUPPORTED_LOCALE_CODES } from '../i18n/dictionaries';

export interface LocaleMeta {
	label?: string;
	dir?: 'ltr' | 'rtl' | string;
	api_code?: string;
}

export interface I18nInitOptions {
	translateEndpoint?: (locale: string, texts: string[]) => Promise<{ translations?: Record<string, string> }>;
	onLocaleChanged?: (locale: string) => void;
	dynamicTranslateReady?: boolean;
}

export interface I18nRuntime {
	init: (metaLocales?: Record<string, LocaleMeta>, dict?: Record<string, Record<string, string>> | unknown[], opts?: I18nInitOptions) => void;
	t: (text: string) => string;
	d: (rawText: unknown) => string;
	translateDynamic: (texts?: unknown[]) => Promise<void>;
	translateDomTree: (rootEl?: Element | null) => Promise<void>;
	applyDomTranslations: (rootEl?: Element | null) => void;
	setLocale: (locale: string) => void;
	applyLocale: (locale: string) => void;
	getLocale: () => string;
	toggleShowOriginal: () => boolean;
	isShowingOriginal: () => boolean;
}

export const DEFAULT_LOCALES: Record<string, LocaleMeta> = {
	'en-GB': { label: 'English (UK)', dir: 'ltr', api_code: 'en' },
	'en-US': { label: 'English (US)', dir: 'ltr', api_code: 'en' },
	'fr-AF': { label: 'African French', dir: 'ltr', api_code: 'fr' },
	'sw': { label: 'Swahili', dir: 'ltr', api_code: 'sw' },
	'fr': { label: 'French', dir: 'ltr', api_code: 'fr' },
	'es': { label: 'Spanish', dir: 'ltr', api_code: 'es' },
	'pt': { label: 'Portuguese', dir: 'ltr', api_code: 'pt' },
	'zh': { label: 'Mandarin', dir: 'ltr', api_code: 'zh-CN' },
	'ar': { label: 'Arabic', dir: 'rtl', api_code: 'ar' },
};

export function createI18nRuntime(): I18nRuntime {
	const storedLocale = localStorage.getItem('eemts_locale') || 'en-US';
	let currentLocale = storedLocale === 'ar-SA' ? 'ar' : storedLocale;
	let locales: Record<string, LocaleMeta> = { ...DEFAULT_LOCALES };
	let dictionary: Record<string, Record<string, string>> = Object.fromEntries(
		SUPPORTED_LOCALE_CODES.map((loc) => [loc, { ...getStaticDictionary(loc) }]),
	);
	const dynamicCache: Record<string, Record<string, string>> = {};
	const reactOrigMap = new WeakMap<Element, string>();
	let showOriginal = false;
	let hasTranslatedLegacyDom = false;
	let serverReady = false;
	let translateEndpointFn: I18nInitOptions['translateEndpoint'] | null = null;
	let onLocaleChangedFn: I18nInitOptions['onLocaleChanged'] | null = null;

	function init(
		metaLocales?: Record<string, LocaleMeta>,
		dict?: Record<string, Record<string, string>> | unknown[],
		{ translateEndpoint, onLocaleChanged, dynamicTranslateReady }: I18nInitOptions = {}
	): void {
		locales = metaLocales && Object.keys(metaLocales).length > 0 ? { ...metaLocales } : { ...DEFAULT_LOCALES };
		const callerDict: Record<string, Record<string, string>> =
			dict && typeof dict === 'object' && !Array.isArray(dict) ? dict : {};
		const merged: Record<string, Record<string, string>> = {};
		for (const [loc, entries] of Object.entries(callerDict)) {
			if (entries && typeof entries === 'object') {
				merged[loc] = { ...entries };
			}
		}
		for (const loc of SUPPORTED_LOCALE_CODES) {
			const callerEntries = callerDict[loc] && typeof callerDict[loc] === 'object' ? callerDict[loc] : {};
			merged[loc] = { ...getStaticDictionary(loc), ...callerEntries };
		}
		dictionary = merged;
		if (!dictionary[currentLocale] && currentLocale === 'ar-SA' && dictionary['ar']) {
			currentLocale = 'ar';
		}
		translateEndpointFn = translateEndpoint || null;
		onLocaleChangedFn = onLocaleChanged || null;
		serverReady = Boolean(dynamicTranslateReady);

		const escHtml = (v: string): string =>
			v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

		const renderLanguageDropdownMenus = (): void => {
			const codes = Object.keys(locales);
			['eemts-lang-menu-list', 'eemts-login-lang-menu-list'].forEach((listId) => {
				const host = document.getElementById(listId);
				if (!host) return;
				host.innerHTML = codes.map((code) => {
					const isAct = code === currentLocale;
					const lbl = escHtml(String(locales[code]?.label || code));
					const safeCode = escHtml(code);
					const shortCode = escHtml((code.split('-')[0] || code).toUpperCase());
					return `<button type="button" class="eemts-notif-item tw-justify-between tw-items-center${isAct ? ' is-active-lang' : ''}" data-select-locale="${safeCode}">
						<span class="tw-text-xs ${isAct ? 'tw-font-semibold eemts-text-blue' : 'tw-font-semibold tw-text-eemts-text'}">${lbl}</span>
						<span class="tw-text-xs ${isAct ? 'tw-font-semibold eemts-text-blue' : 'tw-text-eemts-muted-text'}">${isAct ? escHtml(t('Active')) : shortCode}</span>
					</button>`;
				}).join('');
				if (!host.dataset.langMenuBound) {
					host.dataset.langMenuBound = '1';
					host.addEventListener('click', (ev) => {
						const target = ev.target as Element | null;
						const btn = target?.closest('[data-select-locale]');
						if (!btn) return;
						const nextLoc = btn.getAttribute('data-select-locale') || 'en-US';
						setLocale(nextLoc);
						renderLanguageDropdownMenus();
					});
				}
			});
			const shortTag = (currentLocale.split('-')[0] || currentLocale).toUpperCase();
			['eemts-lang-active-tag', 'eemts-login-lang-active-tag'].forEach((tid) => {
				const tEl = document.getElementById(tid);
				if (tEl) tEl.textContent = shortTag;
			});
		};

		['eemts-locale-select', 'eemts-login-locale-select'].forEach((selId) => {
			const select = document.getElementById(selId) as HTMLSelectElement | null;
			if (select) {
				select.innerHTML = Object.keys(locales).map((code) => {
					const selected = code === currentLocale ? 'selected' : '';
					return `<option value="${escHtml(code)}" ${selected}>${escHtml(String(locales[code]?.label || code))}</option>`;
				}).join('');
				select.addEventListener('change', (e) => {
					setLocale((e.target as HTMLSelectElement).value);
					renderLanguageDropdownMenus();
				});
			}
		});
		renderLanguageDropdownMenus();

		const toggleBtn = document.getElementById('eemts-toggle-original-btn');
		if (toggleBtn) {
			toggleBtn.addEventListener('click', () => {
				toggleShowOriginal();
			});
		}

		applyLocale(currentLocale);
		window.dispatchEvent(new CustomEvent('eemts:translations-updated', { detail: { locale: currentLocale } }));
	}

	const CONTEXT_KEY_PREFIX_RE = /^(?:MobileNav|Welcome):/;

	function fallbackText(text: string): string {
		return CONTEXT_KEY_PREFIX_RE.test(text) ? text.replace(CONTEXT_KEY_PREFIX_RE, '') : text;
	}

	function t(text: string): string {
		if (showOriginal || currentLocale === 'en-US') return fallbackText(text);
		const table = dictionary[currentLocale] || {};
		return table[text] || fallbackText(text);
	}

	function d(rawText: unknown): string {
		const src = String(rawText ?? '');
		if (!src.trim() || showOriginal || currentLocale === 'en-US') {
			return fallbackText(src);
		}
		const locMap = dynamicCache[currentLocale] || {};
		return locMap[src] || t(src);
	}

	async function tryBrowserTranslatorFallback(missingStrings: string[], targetLocale: string): Promise<Record<string, string>> {
		const w = window as unknown as {
			Translator?: { create?: (opts: { sourceLanguage: string; targetLanguage: string }) => Promise<{ translate: (s: string) => Promise<string> }> };
		};
		if (typeof w.Translator === 'undefined' || !w.Translator?.create) {
			return {};
		}
		const apiCode = locales[targetLocale]?.api_code || targetLocale.split('-')[0] || '';
		if (!apiCode || apiCode === 'en') return {};

		try {
			const translator = await w.Translator.create({
				sourceLanguage: 'en',
				targetLanguage: apiCode,
			});
			const out: Record<string, string> = {};
			for (const str of missingStrings.slice(0, 60)) {
				try {
					out[str] = await translator.translate(str);
				} catch {
					out[str] = str;
				}
			}
			return out;
		} catch {
			return {};
		}
	}

	async function translateDynamic(texts: unknown[] = []): Promise<void> {
		if (showOriginal || currentLocale === 'en-US') {
			return;
		}
		const staticMap = dictionary[currentLocale] || {};
		const locMap = dynamicCache[currentLocale] || (dynamicCache[currentLocale] = {});

		const missing = Array.from(new Set(
			(texts || [])
				.map((s) => String(s ?? '').trim())
				.filter((s) => s.length >= 2 && !/^[\d\s.,:%+\-–—/()]+$/.test(s) && !locMap[s] && !staticMap[s])
		));

		if (!missing.length) return;

		if (serverReady && translateEndpointFn) {
			for (let i = 0; i < missing.length; i += 60) {
				const slice = missing.slice(i, i + 60);
				try {
					const res = await translateEndpointFn(currentLocale, slice);
					const map = res?.translations || {};
					Object.keys(map).forEach((k) => {
						const val = map[k];
						if (val) locMap[k] = val;
					});
				} catch {
					const fallbackMap = await tryBrowserTranslatorFallback(slice, currentLocale);
					Object.keys(fallbackMap).forEach((k) => {
						const val = fallbackMap[k];
						if (val) locMap[k] = val;
					});
				}
			}
		} else {
			const browserMap = await tryBrowserTranslatorFallback(missing, currentLocale);
			Object.keys(browserMap).forEach((k) => {
				const val = browserMap[k];
				if (val) locMap[k] = val;
			});
		}
	}

	// React renders its own text (translated with EEMTS_I18N.d); changing it here would detach
	// React's text nodes, so its updates were lost and it could crash. Legacy islands inside
	// React screens are still legacy markup and are translated as before.
	function isReactText(el: Element): boolean {
		return Boolean(el.closest('[data-eemts-react-root], [data-eemts-react-forms], [data-eemts-react-modal]')) && !el.closest('[data-eemts-legacy-island]');
	}

	async function translateDomTree(rootEl: Element | null = document.body): Promise<void> {
		if (!rootEl) return;
		if ((currentLocale === 'en-US' || showOriginal) && !hasTranslatedLegacyDom) return;
		const selector = [
			'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'label', 'th',
			'.eemts-card-title',
			'.eemts-mini-kpi-lbl', '.eemts-section-eyebrow',
			'.eemts-headline-lbl', '.eemts-fp-lbl',
			'.eemts-greeting-title', '.eemts-pill-action-btn',
			'.eemts-ui-seg-btn', '.eemts-ui-sort-btn > span',
			'.eemts-wall-eyebrow', '.eemts-wall-text', '.eemts-wall-label-pill',
			'.eemts-auth-heading', '.eemts-auth-sub', '.eemts-field-label',
			'#eemts-analytics-subtitle', '#chart-compare-sub', '#sp-card-sub',
		].join(', ');

		const nodes = Array.from(rootEl.querySelectorAll<HTMLElement>(selector)).filter((el) => {
			if (el.closest('script, style, svg, select, textarea, input')) return false;
			// PRIVACY (6.9.5): people's names, notes and stories carry translate="no" and are never sent.
			if (el.closest('[translate="no"]')) return false;
			if (el.querySelector('input, select, textarea, button, table, svg')) return false;
			return true;
		});

		const bag: string[] = [];
		const reactBag: string[] = [];
		nodes.forEach((el) => {
			if (el.children.length === 0) {
				const txt = (el.textContent || '').trim();
				if (txt.length >= 2 && isReactText(el)) {
					// Track the original English source per React node so switching FR -> ES never
					// sends already-translated French text to the server as an English key.
					const knownOrig = reactOrigMap.get(el);
					if (knownOrig) {
						reactBag.push(knownOrig);
					} else if (currentLocale === 'en-US' || dictionary['en-US']?.[txt] !== undefined) {
						reactOrigMap.set(el, txt);
						reactBag.push(txt);
					} else {
						// Only enqueue if it does not look like a known translation from another locale
						const isKnownTranslation = Object.values(dictionary).some((m) => Object.values(m).includes(txt));
						if (!isKnownTranslation) {
							reactOrigMap.set(el, txt);
							reactBag.push(txt);
						}
					}
				} else if (txt.length >= 2) {
					if (!el.dataset.eemtsOrig || currentLocale === 'en-US') {
						el.dataset.eemtsOrig = txt;
					}
					bag.push(el.dataset.eemtsOrig);
				}
			}
		});

		const known = Object.keys(dynamicCache[currentLocale] || {}).length;
		await translateDynamic(bag.concat(reactBag));
		if (bag.length > 0 && currentLocale !== 'en-US' && !showOriginal) hasTranslatedLegacyDom = true;
		applyDomTranslations(rootEl);
		if (currentLocale === 'en-US' || showOriginal) hasTranslatedLegacyDom = false;
		if (reactBag.length && Object.keys(dynamicCache[currentLocale] || {}).length > known) {
			window.dispatchEvent(new CustomEvent('eemts:translations-updated'));
		}
	}

	function applyDomTranslations(rootEl: Element | null = document.body): void {
		if (!rootEl) return;
		rootEl.querySelectorAll<HTMLElement>('[data-eemts-orig]').forEach((el) => {
			const orig = el.dataset.eemtsOrig;
			if (!orig || isReactText(el)) return;
			el.textContent = (showOriginal || currentLocale === 'en-US') ? orig : d(orig);
		});
	}

	function updateOriginalToggleUi(): void {
		const btn = document.getElementById('eemts-toggle-original-btn');
		const lbl = document.getElementById('eemts-toggle-original-lbl');
		if (!btn || !lbl) return;
		const isNonDefault = currentLocale !== 'en-US';
		btn.style.display = isNonDefault ? 'inline-flex' : 'none';
		lbl.textContent = showOriginal ? t('Translated') : t('Show Original');
	}

	function setLocale(locale: string): void {
		const resolved = dictionary[locale]
			? locale
			: locale === 'ar-SA' && dictionary['ar']
				? 'ar'
				: 'en-US';
		currentLocale = resolved;
		localStorage.setItem('eemts_locale', currentLocale);
		['eemts-locale-select', 'eemts-login-locale-select'].forEach((id) => {
			const s = document.getElementById(id) as HTMLSelectElement | null;
			if (s && s.value !== currentLocale) s.value = currentLocale;
		});
		showOriginal = false;
		applyLocale(currentLocale);
		window.dispatchEvent(new CustomEvent('eemts:translations-updated', { detail: { locale: currentLocale } }));
		if (typeof onLocaleChangedFn === 'function') {
			onLocaleChangedFn(currentLocale);
		}
	}

	function toggleShowOriginal(): boolean {
		showOriginal = !showOriginal;
		updateOriginalToggleUi();
		applyDomTranslations();
		if (typeof onLocaleChangedFn === 'function') onLocaleChangedFn(currentLocale);
		window.dispatchEvent(new CustomEvent('eemts:translations-updated', { detail: { locale: currentLocale, showOriginal } }));
		return showOriginal;
	}

	function isShowingOriginal(): boolean {
		return showOriginal;
	}

	function applyLocale(locale: string): void {
		const info = locales[locale] || { dir: 'ltr' };
		const activeLbl = info.label || locale;
		['eemts-locale-select', 'eemts-login-locale-select'].forEach((id) => {
			const wrap = document.getElementById(id)?.closest('.eemts-lang-icon-btn');
			if (wrap) wrap.setAttribute('title', `${t('Language')}: ${activeLbl}`);
		});
		const dir = info.dir === 'rtl' ? 'rtl' : 'ltr';
		document.documentElement.setAttribute('dir', dir);
		document.documentElement.setAttribute('lang', locale);
		document.querySelectorAll('[data-i18n]').forEach((el) => {
			const key = el.getAttribute('data-i18n');
			if (key) el.textContent = t(key);
		});
		applyDomTranslations();
		updateOriginalToggleUi();
		const authEl = document.getElementById('eemts-auth-screen');
		if (authEl && authEl.style.display !== 'none' && locale !== 'en-US') {
			translateDomTree(authEl).catch(() => {});
		}
	}

	function getLocale(): string {
		return currentLocale;
	}

	return { init, t, d, translateDynamic, translateDomTree, applyDomTranslations, setLocale, applyLocale, getLocale, toggleShowOriginal, isShowingOriginal };
}

export function initI18nRuntime(force = false): I18nRuntime {
	const w = window as unknown as { EEMTS_I18N?: I18nRuntime };
	if (force || !w.EEMTS_I18N) {
		w.EEMTS_I18N = createI18nRuntime();
	}
	return w.EEMTS_I18N;
}
