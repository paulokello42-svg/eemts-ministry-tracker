import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindMobileNavSheets, syncMobileNav } from '../src/runtime/state';

/**
 * The phone bottom bar (P1-11): 5 slots that fit a 320px screen, a More sheet for the other tabs
 * and a + sheet for the create actions (React: chrome/MobileBottomNav.tsx, overlays/MobileSheets.tsx).
 * Runs syncMobileNav / bindMobileNavSheets from frontend/src/runtime/state.ts against the real
 * portal-shell.php markup, which is the static bar shown only if the React bar fails.
 */
const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../eemts-ministry-tracker');
const read = (rel: string) => readFileSync(resolve(pluginDir, rel), 'utf8');
const runtimeState = () => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/runtime/state.ts'), 'utf8');
const SHELL = read('templates/portal-shell.php');
const noPhp = (html: string) => html.replace(/<\?php[\s\S]*?\?>/g, '');

function slice(src: string, from: string, to: string): string {
	const a = src.indexOf(from);
	const b = src.indexOf(to, a);
	if (a < 0 || b < 0) throw new Error(`markers not found: ${from} … ${to}`);
	return src.slice(a, b);
}

const TABS_HTML = noPhp(slice(SHELL, '<ul class="eemts-pill-nav" id="eemtsMainTabs"', '</ul>') + '</ul>');
const NAV_HTML = noPhp(slice(SHELL, '<nav id="eemts-mobile-bottom-nav"', '<footer id="eemts-portal-footer"'));

function loadHelpers() {
	return { syncMobileNav, bindMobileNavSheets };
}

describe('mobile bottom bar markup', () => {
	it('has five slots: Dashboard, Workshops, +, Impl. and More', () => {
		document.body.innerHTML = NAV_HTML;
		const slots = Array.from(document.querySelectorAll('#eemts-mobile-bottom-nav > button'));
		expect(slots.map((b) => b.getAttribute('data-tab-target') || b.id)).toEqual(['tab-btn-analytics', 'tab-btn-workshops', 'mbn-btn-quick', 'tab-btn-implementations', 'mbn-btn-more']);
		expect(document.getElementById('mbn-btn-quick')!.getAttribute('aria-label')).toBe('New record or request');
	});

	it('puts every other tab in the React More sheet, and keeps the ids other scripts write to', () => {
		document.body.innerHTML = TABS_HTML + NAV_HTML;
		const barTargets = Array.from(document.querySelectorAll('#eemts-mobile-bottom-nav [data-tab-target]')).map((b) => b.getAttribute('data-tab-target'));
		const sheetSrc = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/overlays/MobileSheets.tsx'), 'utf8');
		const sheetTargets = [...sheetSrc.matchAll(/tabId: '(tab-btn-[a-z]+)'/g)].map((m) => m[1]);
		const allTabs = Array.from(document.querySelectorAll('#eemtsMainTabs .eemts-tab-link')).map((t) => t.id);
		expect([...barTargets, ...sheetTargets].sort()).toEqual([...allTabs].sort());
		for (const id of ['eemts-tab-governance-label', 'mbn-more-badge', 'tab-badge-restocks']) {
			expect(SHELL.split(`id="${id}"`).length - 1, id).toBe(1);
		}
		// The Bootstrap offcanvas sheets are gone; React renders both sheets.
		expect(SHELL).not.toMatch(/eemtsMobile(More|Quick)Sheet|offcanvas/);
	});

	it('lets five slots share the width and pads for the home indicator without post-footer whitespace', () => {
		for (const file of ['assets/css/eemts-portal.css', 'assets/css/eemts-portal.min.css']) {
			const css = read(file).replace(/\s+/g, ' ');
			expect(css, file).toMatch(/\.eemts-mobile-bottom-nav \.eemts-mbn-item ?\{[^}]*flex: ?1 1 0[^}]*min-width: ?0/);
			expect(css, file).toMatch(/\.eemts-workspace-main ?\{[^}]*padding-bottom: ?calc\(96px ?\+ ?env\(safe-area-inset-bottom\)\)/);
			expect(css, file).toMatch(/\.eemts-footer ?\{[^}]*padding-bottom: ?calc\(104px ?\+ ?env\(safe-area-inset-bottom\)\)/);
			expect(css, file).toMatch(/\.eemts-footer ?\{[^}]*margin-bottom: ?0/);
		}
	});

	it('uses the floating rounded brand-primary mobile dock, non-sticky mobile header, and button tap/corner guards', () => {
		const css = read('assets/css/eemts-portal.css');
		const reactCss = readFileSync(resolve(__dirname, '..', 'src', 'styles.css'), 'utf8');
		expect(css).toMatch(/\.eemts-mobile-bottom-nav \{[^}]*background:\s*#003595;[^}]*border-radius:\s*var\(--ee-card-radius,\s*16px\);/s);
		expect(css).toMatch(/\.eemts-mbn-item\.active \{[^}]*color:\s*#ffffff;[^}]*background:\s*transparent;/s);
		expect(css).not.toMatch(/\.eemts-mbn-item(?:\.active)?::after/);
		expect(css).toContain('-webkit-tap-highlight-color: transparent;');
		expect(css).toMatch(/\.eemts-filter-card \{[^}]*border-radius:\s*var\(--ee-card-radius/s);
		expect(css).not.toMatch(/\.eemts-filter-drawer\.is-open \{[^}]*border-bottom:/s);
		expect(reactCss).toMatch(/\.eemts-ui-search:focus-within \{[^}]*box-shadow:\s*none/s);
		expect(css).not.toMatch(/textarea:focus-visible,\s*button:focus/);
		expect(reactCss).toMatch(/@media \(max-width: 767\.98px\) \{\s*\.eemts-portal-body \.eemts-top-shell \{\s*position: relative;/s);
	});
});

describe('static mobile bottom bar behaviour (runtime/state.ts)', () => {
	let h: ReturnType<typeof loadHelpers>;
	const el = (id: string) => document.getElementById(id)!;

	beforeEach(() => {
		delete (window as unknown as Record<string, unknown>).__eemtsMobileSheetsBound;
		document.body.innerHTML = TABS_HTML + NAV_HTML;
		h = loadHelpers();
		h.bindMobileNavSheets();
	});
	afterEach(() => {
		document.body.innerHTML = '';
	});

	it('marks More as current while one of its tabs is open', () => {
		h.syncMobileNav('tab-btn-calendar');
		expect(el('mbn-btn-more').classList.contains('active')).toBe(true);
		expect(el('mbn-btn-more').getAttribute('aria-current')).toBe('page');
		h.syncMobileNav('tab-btn-workshops');
		expect(el('mbn-btn-more').classList.contains('active')).toBe(false);
		expect(el('mbn-btn-more').hasAttribute('aria-current')).toBe(false);
		expect(document.querySelector('#eemts-mobile-bottom-nav [data-tab-target="tab-btn-workshops"]')!.getAttribute('aria-current')).toBe('page');
	});

	it('carries the pending restock count onto More', async () => {
		const badge = el('tab-badge-restocks');
		badge.textContent = '3';
		badge.style.display = 'inline-flex';
		await vi.waitFor(() => expect(el('mbn-more-badge').textContent).toBe('3'));
		expect(el('mbn-more-badge').style.display).toBe('');
		expect(el('mbn-btn-more').getAttribute('aria-label')).toBe('More: 3 pending restock request(s)');
		badge.style.display = 'none';
		await vi.waitFor(() => expect(el('mbn-more-badge').style.display).toBe('none'));
		expect(el('mbn-btn-more').getAttribute('aria-label')).toBe('More');
	});

	it('never touches the React bar, which renders its own active state', async () => {
		const host = document.createElement('div');
		host.setAttribute('data-eemts-react-root', 'mobile-nav');
		host.innerHTML = '<button type="button" class="eemts-mbn-item active" aria-current="page">Dashboard</button>';
		el('eemts-mobile-bottom-nav').prepend(host);
		const reactBtn = host.querySelector('button')!;
		h.syncMobileNav('tab-btn-workshops');
		el('tab-badge-restocks').textContent = '2';
		el('tab-badge-restocks').style.display = 'inline-flex';
		await vi.waitFor(() => expect(el('mbn-more-badge').textContent).toBe('2'));
		expect(reactBtn.classList.contains('active')).toBe(true);
		expect(reactBtn.getAttribute('aria-current')).toBe('page');
	});
});

describe('the filter bar never sticks under the header (6.11.1)', () => {
	it('has no sticky filter or scope bar in the runtime, the React chrome, the shell or the stylesheet', () => {
		const js = runtimeState();
		expect(js).not.toMatch(/is-mobile-stuck|syncMobileDirectionalSticky|eemts-sticky-scope-bar/);
		const root = resolve(__dirname, '..', '..');
		const bar = readFileSync(resolve(root, 'frontend', 'src', 'chrome', 'GreetingFilterBar.tsx'), 'utf8');
		expect(bar).not.toMatch(/is-mobile-stuck|addEventListener\(\s*'scroll'/);
		const shell = readFileSync(resolve(root, 'eemts-ministry-tracker', 'templates', 'portal-shell.php'), 'utf8');
		expect(shell).not.toContain('eemts-sticky-scope-bar');
		const css = readFileSync(resolve(root, 'eemts-ministry-tracker', 'assets', 'css', 'eemts-portal.css'), 'utf8');
		expect(css).not.toMatch(/is-mobile-stuck|eemts-sticky-scope/);
	});
});
