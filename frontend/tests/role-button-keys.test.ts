import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Runs the real legacy assets/js/ui.js: legacy cards and rows rendered as
 * <div role="button" tabindex="0"> must open with Enter and Space like real buttons,
 * without double-firing nested buttons or React-owned markup.
 */
const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../eemts-ministry-tracker');

for (const file of ['assets/js/ui.js', 'assets/js/ui.min.js']) {
	describe(`role="button" keyboard activation (${file})`, () => {
		beforeAll(() => {
			delete (window as unknown as { __eemtsRoleButtonKeysBound?: boolean }).__eemtsRoleButtonKeysBound;
			new Function(readFileSync(resolve(pluginDir, file), 'utf8'))();
		});

		let clicks: string[];
		const record = (e: Event) => clicks.push((e.target as HTMLElement).id);
		afterEach(() => document.removeEventListener('click', record));
		beforeEach(() => {
			clicks = [];
			document.body.innerHTML = `
				<div id="card" role="button" tabindex="0"><button id="inner" type="button">Pin</button></div>
				<div data-eemts-react-root="calendar">
					<div id="react" role="button" tabindex="0"></div>
					<div data-eemts-legacy-island="#x"><div id="island" role="button" tabindex="0"></div></div>
				</div>`;
			document.addEventListener('click', record);
		});

		const press = (id: string, key: string) => {
			const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
			document.getElementById(id)!.dispatchEvent(ev);
			return ev;
		};

		it('Enter and Space click the focused card, and Space does not scroll', () => {
			press('card', 'Enter');
			const space = press('card', ' ');
			expect(clicks.filter((c) => c === 'card')).toHaveLength(2);
			expect(space.defaultPrevented).toBe(true);
		});

		it('ignores other keys, nested real buttons and React-owned markup, but serves legacy islands', () => {
			press('card', 'a');
			press('inner', 'Enter');
			press('react', 'Enter');
			press('island', 'Enter');
			expect(clicks.filter((c) => c === 'card' || c === 'react')).toHaveLength(0);
			expect(clicks).toContain('island');
		});

		it('binds once even when the script runs again', () => {
			const spy = vi.spyOn(document, 'addEventListener');
			new Function(readFileSync(resolve(pluginDir, file), 'utf8'))();
			expect(spy.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(0);
			spy.mockRestore();
		});
	});
}
