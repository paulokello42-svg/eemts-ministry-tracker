import { describe, expect, it } from 'vitest';
import { createUiRuntime } from '../src/runtime/ui';

/**
 * The slimmed portal-shell.php has no #eemts-toast-container, so toast() used to return early and every
 * success and error message was dropped. It now creates the host on first use and reuses it.
 */
describe('toast host', () => {
	const ui = createUiRuntime();

	it('creates the host once and shows the message', () => {
		document.body.innerHTML = '';
		ui.toast('Workshop saved successfully.', 'success');
		ui.toast('Second message');

		const hosts = document.querySelectorAll('#eemts-toast-container');
		expect(hosts).toHaveLength(1);
		expect(hosts[0]!.classList.contains('eemts-toast-host')).toBe(true);
		expect(hosts[0]!.querySelectorAll('.eemts-exec-toast')).toHaveLength(2);
		expect(hosts[0]!.textContent).toContain('Workshop saved successfully.');
	});

	it('uses a host that is already on the page', () => {
		document.body.innerHTML = '<div id="eemts-toast-container"></div>';
		ui.toast('Saved', 'success');
		expect(document.querySelectorAll('#eemts-toast-container')).toHaveLength(1);
		expect(document.querySelector('#eemts-toast-container .eemts-exec-toast-msg')!.textContent).toBe('Saved');
	});
});
