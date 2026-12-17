// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TopNavbar } from '../src/chrome/TopNavbar';
import { ProfileModal } from '../src/overlays/ProfileModal';
import { initStateRuntime } from '../src/runtime/state';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../eemts-ministry-tracker');
const shellPhp = readFileSync(resolve(pluginDir, 'templates/portal-shell.php'), 'utf8');

function extractThemePrePaintScript(): string {
	const match = shellPhp.match(/var saved = localStorage\.getItem\('eemts_theme'\);[\s\S]*?if \(m\) m\.setAttribute\('content', '#0b1120'\);\s*\}/);
	if (!match) throw new Error('Theme pre-paint block not found in portal-shell.php');
	return match[0];
}

function createMatchMediaStub(initialDark: boolean) {
	let matches = initialDark;
	const listeners = new Set<(ev: MediaQueryListEvent) => void>();
	const mq = {
		get matches() {
			return matches;
		},
		media: '(prefers-color-scheme: dark)',
		onchange: null,
		addEventListener: vi.fn((type: string, cb: (ev: MediaQueryListEvent) => void) => {
			if (type === 'change') listeners.add(cb);
		}),
		removeEventListener: vi.fn((type: string, cb: (ev: MediaQueryListEvent) => void) => {
			if (type === 'change') listeners.delete(cb);
		}),
		addListener: vi.fn(),
		removeListener: vi.fn(),
		dispatchEvent: vi.fn(),
	};
	const stub = vi.fn(() => mq as unknown as MediaQueryList);
	Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: stub });
	return {
		emitChange(nextDark: boolean) {
			matches = nextDark;
			const ev = { matches: nextDark, media: '(prefers-color-scheme: dark)' } as MediaQueryListEvent;
			listeners.forEach((cb) => cb(ev));
		},
	};
}

describe('R7: System/Light Default Theme & TopNavbar <-> ProfileModal Sync', () => {
	const origMatchMedia = window.matchMedia;
	const origFetch = globalThis.fetch;

	beforeEach(() => {
		localStorage.clear();
		document.documentElement.removeAttribute('data-eemts-theme');
		document.head.innerHTML = '<meta name="theme-color" content="#003595">';
		document.body.innerHTML = `
			<div id="eemts-auth-screen"></div>
			<header id="eemts-top-navbar">
				<button id="eemts-theme-toggle-btn" type="button"></button>
				<button id="eemts-low-data-toggle-btn" type="button"></button>
				<button id="eemts-logout-btn" type="button"></button>
			</header>
		`;
		delete (window as unknown as { __eemtsOsThemeBound?: boolean }).__eemtsOsThemeBound;
		delete (window as unknown as { __eemtsTopbarResizeBound?: boolean }).__eemtsTopbarResizeBound;
		window.EEMTS_UI = makeUi();
		window.EEMTS_CONFIG = { version: '6.14.0', restUrl: '/wp-json/eemts/v1', nonce: 'n' };
		globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ authenticated: false }), { status: 200 })) as typeof fetch;
	});

	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
		__resetLegacyStoreForTests();
		localStorage.clear();
		document.documentElement.removeAttribute('data-eemts-theme');
		document.head.innerHTML = '';
		document.body.innerHTML = '';
		Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: origMatchMedia });
		globalThis.fetch = origFetch;
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		delete window.EEMTS_CONFIG;
		delete window.EEMTS_I18N;
	});

	it('portal-shell.php pre-paint resolves System default without writing localStorage', () => {
		const runPrePaint = new Function(extractThemePrePaintScript());

		// Fresh boot, OS light -> stays light and never writes localStorage
		createMatchMediaStub(false);
		runPrePaint();
		expect(document.documentElement.getAttribute('data-eemts-theme')).toBeNull();
		expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#003595');
		expect(localStorage.getItem('eemts_theme')).toBeNull();

		// Fresh boot, OS dark -> applies dark pre-paint and never writes localStorage
		createMatchMediaStub(true);
		runPrePaint();
		expect(document.documentElement.getAttribute('data-eemts-theme')).toBe('dark');
		expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#0b1120');
		expect(localStorage.getItem('eemts_theme')).toBeNull();

		// Explicit 'light' overrides OS dark
		document.documentElement.removeAttribute('data-eemts-theme');
		localStorage.setItem('eemts_theme', 'light');
		runPrePaint();
		expect(document.documentElement.getAttribute('data-eemts-theme')).toBeNull();
	});

	it('runtime boot defaults to System, follows live OS matchMedia changes, and avoids localStorage lock-in', async () => {
		const media = createMatchMediaStub(false);
		const themeEvents: Array<{ theme?: string; mode?: string }> = [];
		const onTheme = (ev: Event) => themeEvents.push((ev as CustomEvent<{ theme?: string; mode?: string }>).detail || {});
		window.addEventListener('eemts:theme-changed', onTheme);

		await initStateRuntime(true).boot();

		// Initial OS light -> light theme, localStorage untouched
		expect(document.documentElement.getAttribute('data-eemts-theme')).toBeNull();
		expect(localStorage.getItem('eemts_theme')).toBeNull();
		expect(themeEvents[0]).toEqual({ theme: 'light', mode: 'system' });

		// OS changes to dark -> dynamically updates without writing localStorage
		act(() => {
			media.emitChange(true);
		});
		expect(document.documentElement.getAttribute('data-eemts-theme')).toBe('dark');
		expect(localStorage.getItem('eemts_theme')).toBeNull();
		expect(themeEvents[1]).toEqual({ theme: 'dark', mode: 'system' });

		// OS changes back to light -> dynamically reverts
		act(() => {
			media.emitChange(false);
		});
		expect(document.documentElement.getAttribute('data-eemts-theme')).toBeNull();
		expect(localStorage.getItem('eemts_theme')).toBeNull();

		// Clicking #eemts-theme-toggle-btn explicitly persists 'dark' and ignores subsequent OS light events
		fireEvent.click(document.getElementById('eemts-theme-toggle-btn')!);
		expect(document.documentElement.getAttribute('data-eemts-theme')).toBe('dark');
		expect(localStorage.getItem('eemts_theme')).toBe('dark');
		expect(themeEvents[themeEvents.length - 1]).toEqual({ theme: 'dark', mode: 'dark' });

		act(() => {
			media.emitChange(false);
		});
		expect(document.documentElement.getAttribute('data-eemts-theme')).toBe('dark');
		window.removeEventListener('eemts:theme-changed', onTheme);
	});

	it('keeps TopNavbar toggle and ProfileModal theme Segmented bidirectionally synced', async () => {
		const media = createMatchMediaStub(false);
		await initStateRuntime(true).boot();

		const { bridge } = makeLegacy({
			context: { name: 'Grace Mwangi', role: 'National Director', email: 'grace@ee.org' },
		});
		(bridge.apiFetch as ReturnType<typeof vi.fn>).mockResolvedValue({});
		window.EEMTS_Legacy = bridge;
		window.EEMTS_I18N = { d: (s: string) => s, getLocale: () => 'en-US' } as unknown as EemtsI18n;

		const { rerender } = render(
			<>
				<TopNavbar />
				<ProfileModal open={true} onClose={vi.fn()} onOpenBugReport={vi.fn()} />
			</>,
		);

		fireEvent.click(screen.getByRole('tab', { name: /Settings/ }));
		expect(screen.getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe('true');

		// 1. Toggle in TopNavbar -> ProfileModal immediately reflects Dark Mode
		const navThemeBtn = screen.getByRole('button', { name: 'Toggle Dark Mode' });
		expect(navThemeBtn.getAttribute('aria-pressed')).toBe('false');
		fireEvent.click(navThemeBtn);
		expect(navThemeBtn.getAttribute('aria-pressed')).toBe('true');
		expect(document.documentElement.getAttribute('data-eemts-theme')).toBe('dark');
		expect(localStorage.getItem('eemts_theme')).toBe('dark');
		expect(screen.getByRole('button', { name: 'Dark Mode' }).getAttribute('aria-pressed')).toBe('true');

		// 2. Switch back to System in ProfileModal -> clears localStorage, TopNavbar resets, OS matchMedia works again
		fireEvent.click(screen.getByRole('button', { name: 'System' }));
		expect(localStorage.getItem('eemts_theme')).toBeNull();
		expect(document.documentElement.getAttribute('data-eemts-theme')).toBeNull();
		expect(navThemeBtn.getAttribute('aria-pressed')).toBe('false');

		act(() => {
			media.emitChange(true);
		});
		expect(document.documentElement.getAttribute('data-eemts-theme')).toBe('dark');
		expect(navThemeBtn.getAttribute('aria-pressed')).toBe('true');
		expect(screen.getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe('true');

		// 3. Close ProfileModal, switch to Light via TopNavbar, reopen ProfileModal -> re-syncs to Light Mode
		rerender(
			<>
				<TopNavbar />
				<ProfileModal open={false} onClose={vi.fn()} onOpenBugReport={vi.fn()} />
			</>,
		);
		fireEvent.click(navThemeBtn);
		expect(localStorage.getItem('eemts_theme')).toBe('light');

		rerender(
			<>
				<TopNavbar />
				<ProfileModal open={true} onClose={vi.fn()} onOpenBugReport={vi.fn()} />
			</>,
		);
		fireEvent.click(screen.getByRole('tab', { name: /Settings/ }));
		expect(screen.getByRole('button', { name: 'Light Mode' }).getAttribute('aria-pressed')).toBe('true');
	});
});
