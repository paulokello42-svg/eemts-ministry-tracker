import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEGACY_EVENTS } from '../src/legacy';

/**
 * Runs the real legacy assets/js/i18n.js: its page-wide translation pass must not
 * rewrite text React owns (that detached React's text nodes), while still
 * translating legacy markup, including legacy islands hosted inside React screens.
 */
const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../eemts-ministry-tracker');
const SOURCE = readFileSync(resolve(pluginDir, 'assets/js/i18n.js'), 'utf8');

type I18n = {
	init: (locales: unknown, dict: unknown, opts: unknown) => void;
	translateDomTree: (root?: Element) => Promise<void>;
	d: (text: string) => string;
};

let i18n: I18n;
const endpoint = vi.fn(async (_locale: string, texts: string[]) => ({ translations: Object.fromEntries(texts.map((t) => [t, `ES:${t}`])) }));

beforeEach(() => {
	localStorage.setItem('eemts_locale', 'es-ES');
	endpoint.mockClear();
	new Function(SOURCE)();
	i18n = (window as unknown as { EEMTS_I18N: I18n }).EEMTS_I18N;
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
});
