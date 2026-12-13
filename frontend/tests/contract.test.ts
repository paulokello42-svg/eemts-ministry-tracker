import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SCREEN_IDS } from '../src/screens';

const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../eemts-ministry-tracker');
const plugin = (rel: string): string => readFileSync(resolve(pluginDir, rel), 'utf8');

/**
 * Cross-language contract between the React layer, the PHP switchboard and the legacy shell/JS.
 * Breaking any of these silently disables React screens (or the legacy fallback) in production.
 */
describe('React ↔ PHP ↔ legacy contract', () => {
	it('screen ids match EEMTS\\Frontend\\ReactScreens::SCREENS', () => {
		const php = plugin('includes/Frontend/ReactScreens.php');
		const m = php.match(/public const SCREENS = \[([^\]]*)\]/);
		expect(m).not.toBeNull();
		const phpIds = [...m![1]!.matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
		expect(phpIds).toEqual([...SCREEN_IDS]);
	});

	it('every screen id has a #pane-<id> in the portal shell', () => {
		const shell = plugin('templates/portal-shell.php');
		for (const id of SCREEN_IDS) {
			expect(shell, `missing id="pane-${id}"`).toContain(`id="pane-${id}"`);
		}
	});

	it('the shell loads the React bundle after state.min.js and passes the screen config', () => {
		const shell = plugin('templates/portal-shell.php');
		const stateAt = shell.indexOf("assets/js/state.min.js");
		const reactAt = shell.indexOf('ReactScreens::script_tag()');
		expect(stateAt).toBeGreaterThan(-1);
		expect(reactAt).toBeGreaterThan(stateAt);
		expect(shell).toContain('react: <?php echo wp_json_encode( \\EEMTS\\Frontend\\ReactScreens::client_config() ); ?>');
	});

	it('state.js exposes the bridge and emits the lifecycle events React listens to', () => {
		for (const file of ['assets/js/state.js', 'assets/js/state.min.js']) {
			const js = plugin(file);
			expect(js, file).toContain('window.EEMTS_Legacy');
			expect(js, file).toContain('eemts:context-ready');
			expect(js, file).toContain('eemts:data-updated');
		}
	});
});
