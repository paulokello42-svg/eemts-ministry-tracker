import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEGACY_EVENTS } from '../src/legacy';
import { initI18nRuntime } from '../src/runtime/i18n';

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
