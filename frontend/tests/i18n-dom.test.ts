import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEGACY_EVENTS } from '../src/legacy';
import { createI18nRuntime, DEFAULT_LOCALES, initI18nRuntime } from '../src/runtime/i18n';
import { TIER1_ENTRIES } from '../src/i18n/tier1-chrome';
import {
	getStaticDictionary,
	SUPPORTED_LOCALE_CODES,
	TIER1_CHROME,
	TIER2_DOMAIN,
	TIER3_ADMIN,
	TIERED_DICTIONARIES,
} from '../src/i18n/dictionaries';

/**
 * Runs the native TypeScript i18n runtime (frontend/src/runtime/i18n.ts): its page-wide
 * translation pass must not rewrite text React owns, while still translating legacy islands.
 */
type I18n = ReturnType<typeof initI18nRuntime>;

let i18n: I18n;
const endpoint = vi.fn(async (_locale: string, texts: string[]) => ({ translations: Object.fromEntries(texts.map((t) => [t, `ES:${t}`])) }));

beforeEach(() => {
	localStorage.setItem('eemts_locale', 'es-ES');
	endpoint.mockClear();
	i18n = initI18nRuntime(true);
	i18n.init({ 'en-US': { label: 'English', dir: 'ltr' }, 'es-ES': { label: 'Español', dir: 'ltr' } }, { 'es-ES': {} }, { translateEndpoint: endpoint, dynamicTranslateReady: true });
	document.body.innerHTML = `
		<h2 id="legacy">Calendar</h2>
		<div data-eemts-react-root="workshops">
			<h2 id="react">Workshops</h2>
			<div data-eemts-legacy-island="#coach"><h3 id="island">Story Coach</h3></div>
		</div>
		<div data-eemts-react-forms><h5 id="form" class="modal-title">Add Workshop</h5></div>
		<div data-eemts-react-modal><h5 id="modal" class="eemts-ui-modal-title">Restock Request</h5></div>`;
});

afterEach(() => {
	localStorage.clear();
	document.body.innerHTML = '';
	delete (window as unknown as { EEMTS_I18N?: unknown }).EEMTS_I18N;
});

describe('i18n.js page translation next to React screens', () => {
	it('translates legacy text and islands but leaves React-owned text to React', async () => {
		const updated = vi.fn();
		window.addEventListener(LEGACY_EVENTS.translationsUpdated, updated);
		await i18n.translateDomTree(document.body);
		window.removeEventListener(LEGACY_EVENTS.translationsUpdated, updated);

		expect(document.getElementById('legacy')!.textContent).toBe('ES:Calendar');
		expect(document.getElementById('island')!.textContent).toBe('ES:Story Coach');
		expect(document.getElementById('react')!.textContent).toBe('Workshops');
		expect(document.getElementById('form')!.textContent).toBe('Add Workshop');
		expect(document.getElementById('modal')!.textContent).toBe('Restock Request');
		expect(document.getElementById('react')!.hasAttribute('data-eemts-orig')).toBe(false);
		// React's strings were still fetched, so tr() returns them once React re-renders.
		expect(i18n.d('Workshops')).toBe('ES:Workshops');
		expect(updated).toHaveBeenCalledTimes(1);
	});

	it('only asks React to re-render when new translations arrived', async () => {
		await i18n.translateDomTree(document.body);
		const updated = vi.fn();
		window.addEventListener(LEGACY_EVENTS.translationsUpdated, updated);
		await i18n.translateDomTree(document.body);
		window.removeEventListener(LEGACY_EVENTS.translationsUpdated, updated);
		expect(updated).not.toHaveBeenCalled();
	});

	it('6.9.5: never sends names, notes or stories for machine translation', async () => {
		document.body.innerHTML = `
			<h2 id="heading">Calendar</h2>
			<div class="eemts-card-sub" id="requester">Requested by Grace Mwangi</div>
			<div class="eemts-card-sub" id="notes">Pastor John needs books before the Kisumu crusade</div>
			<h6 class="eemts-card-title" translate="no" id="story">How Mama Wanjiru came to faith</h6>
			<div translate="no"><h3 id="nested">Grace Fellowship, Nakuru</h3></div>`;

		await i18n.translateDomTree(document.body);

		const sent = endpoint.mock.calls.flatMap((c) => c[1]);
		expect(sent).toEqual(['Calendar']);
		expect(document.getElementById('heading')!.textContent).toBe('ES:Calendar');
		expect(document.getElementById('story')!.textContent).toBe('How Mama Wanjiru came to faith');
		expect(document.getElementById('requester')!.textContent).toBe('Requested by Grace Mwangi');
	});
});

describe('6.9.5: record fields sent for machine translation', () => {
	it('sends statuses and programme names only, never hosts, churches, places or halt reasons', () => {
		const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/runtime/state.ts'), 'utf8');
		const fn = src.slice(src.indexOf('async function translateActiveRecords'), src.indexOf('async function refreshWorkspace'));
		expect(fn).toContain('bag.push(w.status, w.approvalStatus, w.programName)');
		expect(fn).toContain('bag.push(i.status, i.approvalStatus, i.programName)');
		for (const field of ['host', 'location', 'church', 'haltReason']) {
			expect(fn).not.toMatch(new RegExp(`\\b[wi]\\.${field}\\b`));
		}
	});
});

describe('R1.6 & R2-4: 3-tier static dictionaries and zero duplicate /translate calls', () => {
	it('provides full Tier 1-3 parity across all 9 canonical locales without fuzzy prefix aliasing', () => {
		expect([...SUPPORTED_LOCALE_CODES]).toEqual(['en-GB', 'en-US', 'fr-AF', 'sw', 'fr', 'es', 'pt', 'zh', 'ar']);
		const baseKeys = Object.keys(TIERED_DICTIONARIES['en-US']).sort();
		expect(baseKeys.length).toBeGreaterThanOrEqual(600);

		for (const loc of SUPPORTED_LOCALE_CODES) {
			expect(Object.keys(TIERED_DICTIONARIES[loc]).sort()).toEqual(baseKeys);
			expect(Object.keys(TIER1_CHROME[loc]).length).toBeGreaterThan(100);
			expect(Object.keys(TIER2_DOMAIN[loc]).length).toBeGreaterThan(150);
			expect(Object.keys(TIER3_ADMIN[loc]).length).toBeGreaterThan(50);
			expect(getStaticDictionary(loc)['Dashboard']).toBeTruthy();
		}

		// Non-canonical variants must never alias canonical dictionaries.
		expect(getStaticDictionary('es-ES')).toEqual({});
		expect(getStaticDictionary('fr-CA')).toEqual({});
		expect(getStaticDictionary('en-AU')).toEqual({});
	});

	it('seeds Tier 1-3 static translations pre-auth when /bootstrap sends translations: []', () => {
		localStorage.setItem('eemts_locale', 'fr');
		const preAuth = initI18nRuntime(true);
		preAuth.init({ fr: { label: 'French', dir: 'ltr' } }, []);

		// Tier 1 (chrome/auth)
		expect(preAuth.d('Dashboard')).toBe('Tableau de bord');
		expect(preAuth.d('Enter Portal')).toBe('Entrer dans le portail');
		// Tier 2 (domain)
		expect(preAuth.d('EE Story Studio')).toBe('Studio de Témoignages EE');
		// Tier 3 (admin)
		expect(preAuth.d('Background Jobs')).toBe('Tâches en arrière-plan');
		expect(preAuth.d('Custom Ministry Fields')).toBe('Champs personnalisés ministériels');
	});

	it('R2-4: skips POST /translate for keys already present in the bundled static dictionary', async () => {
		localStorage.setItem('eemts_locale', 'sw');
		const mockTranslate = vi.fn(async (_loc: string, texts: string[]) => ({
			translations: Object.fromEntries(texts.map((t) => [t, `SW:${t}`])),
		}));
		const runtime = initI18nRuntime(true);
		runtime.init({ sw: { label: 'Swahili', dir: 'ltr' } }, [], {
			translateEndpoint: mockTranslate,
			dynamicTranslateReady: true,
		});

		await runtime.translateDynamic(['Dashboard', 'EE Story Studio', 'Background Jobs', 'Custom Unbundled Program XYZ']);

		expect(mockTranslate).toHaveBeenCalledTimes(1);
		expect(mockTranslate).toHaveBeenCalledWith('sw', ['Custom Unbundled Program XYZ']);
		expect(runtime.d('Dashboard')).toBe('Dashibodi');
		expect(runtime.d('EE Story Studio')).toBe('Studio ya Shuhuda za EE');
		expect(runtime.d('Background Jobs')).toBe('Kazi za Chinichini');
		expect(runtime.d('Custom Unbundled Program XYZ')).toBe('SW:Custom Unbundled Program XYZ');
	});

	it('R2-4: translateDomTree resolves static dictionary strings synchronously with zero network calls', async () => {
		localStorage.setItem('eemts_locale', 'es');
		const mockTranslate = vi.fn(async () => ({ translations: {} }));
		const runtime = initI18nRuntime(true);
		runtime.init({ es: { label: 'Spanish', dir: 'ltr' } }, [], {
			translateEndpoint: mockTranslate,
			dynamicTranslateReady: true,
		});

		document.body.innerHTML = `
			<h2 id="t1">Dashboard</h2>
			<h3 id="t2">EE Story Studio</h3>
			<h4 id="t3">Background Jobs</h4>`;

		await runtime.translateDomTree(document.body);

		expect(mockTranslate).not.toHaveBeenCalled();
		expect(document.getElementById('t1')!.textContent).toBe('Panel principal');
		expect(document.getElementById('t2')!.textContent).toBe('Estudio de Testimonios EE');
		expect(document.getElementById('t3')!.textContent).toBe('Tareas en segundo plano');
	});

	it('R6: init() merges static dictionaries underneath boot.translations and dispatches eemts:translations-updated', () => {
		localStorage.setItem('eemts_locale', 'fr');
		const updated = vi.fn();
		window.addEventListener(LEGACY_EVENTS.translationsUpdated, updated);
		const runtime = initI18nRuntime(true);
		runtime.init(
			{ 'en-US': { label: 'English (US)', dir: 'ltr' }, fr: { label: 'French', dir: 'ltr' } },
			{ fr: { Dashboard: 'Tableau Custom', CustomKey: 'Valeur Custom' } },
		);
		window.removeEventListener(LEGACY_EVENTS.translationsUpdated, updated);

		expect(updated).toHaveBeenCalledTimes(1);
		expect(runtime.d('Dashboard')).toBe('Tableau Custom');
		expect(runtime.d('Workshops')).toBe('Ateliers');
		expect(runtime.d('EE Story Studio')).toBe('Studio de Témoignages EE');
		expect(runtime.d('CustomKey')).toBe('Valeur Custom');
	});

	it('R6: setLocale() and toggleShowOriginal() dispatch eemts:translations-updated synchronously and resolve ar-SA', () => {
		const events: Array<{ locale?: string; showOriginal?: boolean }> = [];
		const onUpdate = (ev: Event) => {
			events.push((ev as CustomEvent<{ locale?: string; showOriginal?: boolean }>).detail || {});
		};
		const runtime = initI18nRuntime(true);
		runtime.init(
			{
				'en-US': { label: 'English (US)', dir: 'ltr' },
				fr: { label: 'French', dir: 'ltr' },
				ar: { label: 'Arabic', dir: 'rtl' },
			},
			{ fr: {}, ar: {} },
		);

		window.addEventListener(LEGACY_EVENTS.translationsUpdated, onUpdate);
		runtime.setLocale('fr');
		expect(events).toHaveLength(1);
		expect(events[0]?.locale).toBe('fr');
		expect(runtime.d('Dashboard')).toBe('Tableau de bord');
		expect(runtime.isShowingOriginal()).toBe(false);

		expect(runtime.toggleShowOriginal()).toBe(true);
		expect(events).toHaveLength(2);
		expect(events[1]?.showOriginal).toBe(true);
		expect(runtime.d('Dashboard')).toBe('Dashboard');

		runtime.setLocale('ar-SA');
		window.removeEventListener(LEGACY_EVENTS.translationsUpdated, onUpdate);
		expect(runtime.getLocale()).toBe('ar');
		expect(document.documentElement.getAttribute('dir')).toBe('rtl');
		expect(runtime.isShowingOriginal()).toBe(false);
		expect(runtime.d('Dashboard')).toBe('لوحة القيادة');
		expect(events).toHaveLength(3);
		expect(events[2]?.locale).toBe('ar');
	});
});

describe('Welcome Screen i18n pre-seeding and Tier 1 welcome keys (R1.1 & R1.2)', () => {
	const BODY_COPY =
		'Manage your ministry activities, track progress, and receive coaching on how to gather, build, and share EE stories.';

	it('TIER1_ENTRIES includes BODY_COPY and Select Language across all 9 canonical locales', () => {
		for (const key of [BODY_COPY, 'Select Language']) {
			const entry = TIER1_ENTRIES[key];
			expect(entry, `Missing TIER1_ENTRIES key: ${key}`).toBeDefined();
			for (const loc of SUPPORTED_LOCALE_CODES) {
				const val = entry![loc];
				expect(val, `Missing ${loc} translation for ${key}`).toBeTruthy();
				expect(val.trim().length).toBeGreaterThan(0);
				if (loc !== 'en-GB' && loc !== 'en-US') {
					expect(val, `Non-English ${loc} must not fall back to English for ${key}`).not.toBe(key);
				}
			}
		}
	});

	it('createI18nRuntime() pre-seeds all 9 DEFAULT_LOCALES and static dictionaries synchronously before init()', () => {
		expect(Object.keys(DEFAULT_LOCALES)).toEqual([...SUPPORTED_LOCALE_CODES]);
		expect(DEFAULT_LOCALES['ar']?.dir).toBe('rtl');

		localStorage.setItem('eemts_locale', 'fr');
		const rt = createI18nRuntime();

		expect(rt.getLocale()).toBe('fr');
		expect(rt.d(BODY_COPY)).toBe(TIER1_ENTRIES[BODY_COPY]!['fr']);
		expect(rt.d('Select Language')).toBe(TIER1_ENTRIES['Select Language']!['fr']);

		// Pre-seeded DEFAULT_LOCALES lets applyLocale() resolve RTL dir even before /bootstrap init() runs.
		rt.applyLocale('ar');
		expect(document.documentElement.getAttribute('dir')).toBe('rtl');
		expect(document.documentElement.getAttribute('lang')).toBe('ar');
	});

	it('createI18nRuntime() normalizes ar-SA to ar immediately before init()', () => {
		localStorage.setItem('eemts_locale', 'ar-SA');
		const rt = createI18nRuntime();

		expect(rt.getLocale()).toBe('ar');
		expect(rt.d(BODY_COPY)).toBe(TIER1_ENTRIES[BODY_COPY]!['ar']);
		expect(rt.d('Select Language')).toBe(TIER1_ENTRIES['Select Language']!['ar']);
		rt.applyLocale(rt.getLocale());
		expect(document.documentElement.getAttribute('dir')).toBe('rtl');
	});

	it('retains all 9 DEFAULT_LOCALES if init() is called with undefined or empty locales', () => {
		document.body.innerHTML = '<select id="eemts-login-locale-select"></select>';
		localStorage.setItem('eemts_locale', 'ar');

		const rt = createI18nRuntime();
		rt.init(undefined, []);
		const selectEl = document.getElementById('eemts-login-locale-select') as HTMLSelectElement;
		expect(Array.from(selectEl.options).map((o) => o.value)).toEqual([...SUPPORTED_LOCALE_CODES]);
		expect(document.documentElement.getAttribute('dir')).toBe('rtl');
		expect(rt.d(BODY_COPY)).toBe(TIER1_ENTRIES[BODY_COPY]!['ar']);

		const rtEmpty = createI18nRuntime();
		rtEmpty.init({}, []);
		expect(Array.from(selectEl.options).map((o) => o.value)).toEqual([...SUPPORTED_LOCALE_CODES]);
		rtEmpty.setLocale('ar');
		expect(document.documentElement.getAttribute('dir')).toBe('rtl');
	});

	it('provides compact MobileNav:Dashboard and Welcome:Analytics keys while keeping full Dashboard key in fr', () => {
		expect(TIER1_ENTRIES['Dashboard']!['fr']).toBe('Tableau de bord');
		expect(TIER1_ENTRIES['MobileNav:Dashboard']!['en-US']).toBe('Dashboard');
		expect(TIER1_ENTRIES['MobileNav:Dashboard']!['fr']).toBe('Accueil');
		expect(TIER1_ENTRIES['MobileNav:Dashboard']!['es']).toBe('Inicio');
		expect(TIER1_ENTRIES['Welcome:Analytics']!['fr']).toBe('Analytique');
		for (const loc of SUPPORTED_LOCALE_CODES) {
			expect(TIER1_ENTRIES['MobileNav:Dashboard']![loc]).toBeTruthy();
			expect(TIER1_ENTRIES['MobileNav:Workshops']![loc]).toBeTruthy();
			expect(TIER1_ENTRIES['Welcome:Analytics']![loc]).toBeTruthy();
			expect(TIER1_ENTRIES['Low-Data Mode']![loc]).toBeTruthy();
		}
	});

	it('strips MobileNav:/Welcome: context prefixes in en-US, showOriginal, or absent runtime, while translating fr and ar', () => {
		localStorage.setItem('eemts_locale', 'en-US');
		const rt = initI18nRuntime(true);
		rt.init({ 'en-US': { label: 'English (US)', dir: 'ltr' }, fr: { label: 'Français', dir: 'ltr' }, ar: { label: 'العربية', dir: 'rtl' } }, []);

		expect(rt.d('MobileNav:Dashboard')).toBe('Dashboard');
		expect(rt.d('MobileNav:Workshops')).toBe('Workshops');
		expect(rt.d('Welcome:Analytics')).toBe('Analytics');

		rt.setLocale('fr');
		expect(rt.d('MobileNav:Dashboard')).toBe('Accueil');
		expect(rt.d('MobileNav:Workshops')).toBe('Ateliers');
		expect(rt.d('Welcome:Analytics')).toBe('Analytique');

		expect(rt.toggleShowOriginal()).toBe(true);
		expect(rt.d('MobileNav:Dashboard')).toBe('Dashboard');
		expect(rt.d('MobileNav:Workshops')).toBe('Workshops');
		expect(rt.d('Welcome:Analytics')).toBe('Analytics');
		expect(rt.toggleShowOriginal()).toBe(false);

		rt.setLocale('ar');
		expect(rt.d('MobileNav:Dashboard')).toBe('الرئيسية');
		expect(rt.d('MobileNav:Workshops')).toBe('الورش');
	});
});
