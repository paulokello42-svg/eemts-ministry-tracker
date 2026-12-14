import { describe, expect, it } from 'vitest';
import { createUiRuntime } from '../src/runtime/ui';

/**
 * 6.9.6 (CSP, audit P2-3): legacy flag markup has no inline onerror handler (a nonce-based
 * script-src blocks those); one capture-phase listener walks failed flags through the fallbacks.
 */
describe('renderFlagImg fallback without inline handlers', () => {
	const ui = createUiRuntime();

	it('emits no inline event handler and walks SVG → PNG → flag-icons → hidden', () => {
		const html = ui.renderFlagImg('ke', 'Kenya');
		expect(html).not.toMatch(/\son[a-z]+=/i);
		expect(html).toContain('data-eemts-flag="ke"');

		document.body.innerHTML = html;
		const img = document.querySelector('img')!;
		expect(img.getAttribute('src')).toBe('https://flagcdn.com/ke.svg');

		img.dispatchEvent(new Event('error'));
		expect(img.getAttribute('src')).toBe('https://flagcdn.com/w80/ke.png');
		img.dispatchEvent(new Event('error'));
		expect(img.getAttribute('src')).toBe('https://cdn.jsdelivr.net/gh/lipis/flag-icons@7.2.3/flags/4x3/ke.svg');
		img.dispatchEvent(new Event('error'));
		expect(img.style.display).toBe('none');
	});

	it('leaves other broken images alone', () => {
		ui.renderFlagImg('ug');
		document.body.innerHTML = '<img src="/x.png" alt="">';
		const img = document.querySelector('img')!;
		img.dispatchEvent(new Event('error'));
		expect(img.getAttribute('src')).toBe('/x.png');
		expect(img.style.display).toBe('');
	});
});
