import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';

const bundlePath = resolve(dirname(fileURLToPath(import.meta.url)), '../../eemts-ministry-tracker/assets/react/eemts-react.min.js');

/**
 * Runs the shipped IIFE bundle the way the browser does (a classic <script> after state.min.js).
 * Catches build-config mistakes that unit tests on the sources cannot, e.g. a leftover
 * `process.env` reference, a dev build, or a bundle that touches panes it does not own.
 */
describe.skipIf(!existsSync(bundlePath))('built bundle (assets/react/eemts-react.min.js)', () => {
	beforeEach(() => {
		document.body.innerHTML = '<div id="pane-workshops"><div class="legacy">Legacy</div></div>';
		delete window.EEMTS_React;
	});

	function runBundle(): void {
		// eslint-disable-next-line no-new-func
		new Function(readFileSync(bundlePath, 'utf8'))();
	}

	it('is a production build that boots without errors', () => {
		window.EEMTS_CONFIG = { version: '6.9.1', restUrl: '/wp-json/eemts/v1', nonce: 'n', react: { screens: [], available: true } };
		runBundle();
		expect(window.EEMTS_React?.build).toBe('production');
		expect(window.EEMTS_React?.version).toBe('6.9.1');
	});

	it('leaves legacy panes untouched when enabled screens are not implemented yet', () => {
		window.EEMTS_CONFIG = { version: '6.9.1', restUrl: '/wp-json/eemts/v1', nonce: 'n', react: { screens: ['workshops', 'galaxy'], available: true } };
		runBundle();
		expect(window.EEMTS_React?.mounted()).toEqual([]);
		const pane = document.getElementById('pane-workshops')!;
		expect(pane.className).toBe('');
		expect(pane.innerHTML).toBe('<div class="legacy">Legacy</div>');
	});
});
