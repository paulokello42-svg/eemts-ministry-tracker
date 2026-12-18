// @vitest-environment jsdom
/**
 * The portal has no legacy UI left to fall back to, so every failure path must end in something the
 * user can act on: a recovery card or toast with a Reload button, an automatic one-time reload after a
 * failed chunk download, and an inline shell fallback when the bundle never starts.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isChunkLoadError, maybeAutoRecover, recoverAndReload, RecoveryPanel } from '../src/ui/Recovery';
import { mountAuthGate } from '../src/auth/AuthGate';

const root = resolve(__dirname, '../..');
const plugin = resolve(root, 'eemts-ministry-tracker');
const read = (rel: string) => readFileSync(resolve(root, rel), 'utf8');

describe('ui/Recovery', () => {
	let reload: ReturnType<typeof vi.fn<() => void>>;

	beforeEach(() => {
		sessionStorage.clear();
		reload = vi.fn<() => void>();
		window.EEMTS_recoverReload = reload;
	});
	afterEach(() => {
		cleanup();
		delete window.EEMTS_recoverReload;
		vi.restoreAllMocks();
	});

	it('recognises failed and mismatched chunk downloads, and nothing else', () => {
		expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/chunks/a-1.min.js'))).toBe(true);
		expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
		expect(isChunkLoadError(new SyntaxError("The requested module './shared-core-x.min.js' does not provide an export named 'Q'"))).toBe(true);
		expect(isChunkLoadError(Object.assign(new Error('x'), { name: 'ChunkLoadError' }))).toBe(true);
		expect(isChunkLoadError(new Error('boom'))).toBe(false);
		expect(isChunkLoadError(null)).toBe(false);
	});

	it('reloads by itself once after a failed download, but never loops within a minute', () => {
		const err = new TypeError('Failed to fetch dynamically imported module');
		expect(maybeAutoRecover(err)).toBe(true);
		expect(reload).toHaveBeenCalledTimes(1);
		expect(maybeAutoRecover(err)).toBe(false);
		expect(reload).toHaveBeenCalledTimes(1);
	});

	it('never reloads by itself for an ordinary bug or while offline', () => {
		expect(maybeAutoRecover(new Error('boom'))).toBe(false);
		vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		expect(maybeAutoRecover(new TypeError('Failed to fetch dynamically imported module'))).toBe(false);
		expect(reload).not.toHaveBeenCalled();
	});

	it('falls back to a plain reload when the shell helper is missing', () => {
		delete window.EEMTS_recoverReload;
		const spy = vi.fn();
		const orig = window.location;
		Object.defineProperty(window, 'location', { configurable: true, value: { ...orig, reload: spy } });
		recoverAndReload();
		Object.defineProperty(window, 'location', { configurable: true, value: orig });
		expect(spy).toHaveBeenCalled();
	});

	it('the recovery card is an alert with a Reload button', () => {
		render(<RecoveryPanel title="This view could not load" />);
		const alert = screen.getByRole('alert');
		expect(alert.textContent).toContain('This view could not load');
		act(() => {
			screen.getByRole('button', { name: 'Reload portal' }).click();
		});
		expect(reload).toHaveBeenCalled();
	});

	it('a crashing sign-in screen shows the recovery card instead of an empty page', () => {
		document.body.innerHTML = '<div id="eemts-auth-screen"></div>';
		const err = vi.spyOn(console, 'error').mockImplementation(() => {});
		window.EEMTS_Legacy = undefined as never; // AuthGate reads the bridge while rendering: this makes it throw
		let r: ReturnType<typeof mountAuthGate> = null;
		act(() => {
			r = mountAuthGate();
		});
		expect(screen.getByRole('alert').textContent).toContain('Sign-in could not load');
		expect(screen.getByRole('button', { name: 'Reload portal' })).toBeTruthy();
		expect(err).toHaveBeenCalled();
		act(() => r?.unmount());
		document.body.innerHTML = '';
	});
});

describe('shell, service worker and build never strand a user on a blank page', () => {
	it('the shell defines EEMTS_recoverReload and shows a fallback when the bundle never starts', () => {
		const shell = readFileSync(resolve(plugin, 'templates/portal-shell.php'), 'utf8');
		expect(shell).toContain('window.EEMTS_recoverReload = function');
		expect(shell).toContain("k.indexOf('eemts-shell-') === 0");
		expect(shell).toContain('navigator.onLine !== false');
		expect(shell).toMatch(/addEventListener\('load'[^\n]*if \(!window\.EEMTS_React\) showBootRecovery\(\)/);
		expect(shell).toMatch(/t\.tagName === 'SCRIPT' && String\(t\.src \|\| ''\)\.indexOf\('\/assets\/react\/'\)/);
		expect(shell).toContain("ReactScreens::asset_url( 'assets/css/eemts-portal.min.css' )");
	});

	it('the service worker precaches same-origin files past the HTTP cache', () => {
		const sw = readFileSync(resolve(plugin, 'includes/Pwa/PwaHandler.php'), 'utf8');
		expect(sw).toContain("new Request(u, { cache: 'reload' })");
		expect(sw).toContain("ReactScreens::asset_url( 'assets/css/eemts-portal.min.css' )");
	});

	it('chunk names carry a content hash and preloads resolve against the plugin folder, not the site root', () => {
		const vite = read('vite.config.ts');
		expect(vite).toContain("base: './'");
		expect(vite).toContain("chunkFileNames: 'chunks/[name]-[hash].min.js'");
		const chunks = readdirSync(resolve(plugin, 'assets/react/chunks'));
		expect(chunks.length).toBeGreaterThan(0);
		for (const c of chunks) expect(c).toMatch(/^[a-z0-9-]+-[\w-]{8}\.min\.js$/);
		const entry = readFileSync(resolve(plugin, 'assets/react/eemts-react.min.js'), 'utf8');
		expect(entry).not.toMatch(/"chunks\//);
		const core = readFileSync(resolve(plugin, 'assets/react/chunks', chunks.find((c) => c.startsWith('shared-core-'))!), 'utf8');
		expect(core).toMatch(/=`modulepreload`,\w+=function\(\w+,\w+\)\{return new URL\(\w+,\w+\)\.href\}/);
	});

	it('runtime openers say a form failed and offer a reload, never "is loading" forever', () => {
		const modals = read('frontend/src/runtime/modals.ts');
		const stories = read('frontend/src/runtime/stories.ts');
		expect(modals).not.toContain('is loading');
		expect(stories).not.toContain('is loading — please try again');
		expect(modals).toContain("actionLabel: 'Reload'");
		expect(stories).toContain("actionLabel: 'Reload'");
	});

	it('no error boundary claims to hand back to a legacy screen that no longer exists', () => {
		for (const rel of [
			'frontend/src/mount.tsx',
			'frontend/src/auth/AuthGate.tsx',
			'frontend/src/auth/mountAuthGate.tsx',
			'frontend/src/forms/FormsHost.tsx',
			'frontend/src/chrome/TopNavbar.tsx',
			'frontend/src/chrome/GreetingFilterBar.tsx',
			'frontend/src/chrome/MobileBottomNav.tsx',
			'frontend/src/chrome/UpcomingEventsStrip.tsx',
			'frontend/src/overlays/OverlaysHost.tsx',
		]) {
			const src = read(rel);
			expect(src, rel).not.toMatch(/showing (the )?legacy|using the legacy form|fallBackToLegacy/);
			expect(src, rel).toMatch(/RecoveryPanel|reportFormFailure/);
		}
	});
});
