import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The phone bottom bar (P1-11): 5 slots that fit a 320px screen, a More sheet for the other tabs
 * and a + sheet for the create actions. Runs the shipped syncMobileNav / bindMobileNavSheets from
 * state.js and state.min.js against the real portal-shell.php markup, with a small Bootstrap stand-in.
 */
const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../eemts-ministry-tracker');
const read = (rel: string) => readFileSync(resolve(pluginDir, rel), 'utf8');
const SHELL = read('templates/portal-shell.php');
const noPhp = (html: string) => html.replace(/<\?php[\s\S]*?\?>/g, '');

function slice(src: string, from: string, to: string): string {
	const a = src.indexOf(from);
	const b = src.indexOf(to, a);
	if (a < 0 || b < 0) throw new Error(`markers not found: ${from} … ${to}`);
	return src.slice(a, b);
}

const TABS_HTML = noPhp(slice(SHELL, '<ul class="nav eemts-pill-nav" id="eemtsMainTabs"', '</ul>') + '</ul>');
const NAV_HTML = noPhp(slice(SHELL, '<nav id="eemts-mobile-bottom-nav"', '<!-- Subtle Executive Workspace Footer -->'));

type Helpers = { syncMobileNav: (tabId?: string) => void; bindMobileNavSheets: () => void };
function loadHelpers(file: string): Helpers {
	const src = read(file);
	const body = slice(src, 'function syncMobileNav(', 'function drawerReturnSelector(');
	return new Function(`${body}; return { syncMobileNav, bindMobileNavSheets };`)() as Helpers;
}

/** Bootstrap 5.3 stand-in: Tab.show marks the tab active and fires shown.bs.tab; Offcanvas fires show/hidden. */
function fakeBootstrap() {
	const tabShown: string[] = [];
	const sheets = new Map<HTMLElement, { show: () => void; hide: () => void }>();
	return {
		tabShown,
		Tab: {
			getOrCreateInstance: (el: HTMLElement) => ({
				show() {
					document.querySelectorAll('#eemtsMainTabs .nav-link').forEach((t) => t.classList.toggle('active', t === el));
					tabShown.push(el.id);
					el.dispatchEvent(new Event('shown.bs.tab', { bubbles: true }));
				},
			}),
		},
		Offcanvas: {
			getOrCreateInstance(el: HTMLElement) {
				if (!sheets.has(el)) {
					sheets.set(el, {
						show() {
							el.dispatchEvent(new Event('show.bs.offcanvas'));
							el.classList.add('show');
						},
						hide() {
							el.classList.remove('show');
							el.dispatchEvent(new Event('hidden.bs.offcanvas'));
						},
					});
				}
				return sheets.get(el)!;
			},
		},
	};
}

describe('mobile bottom bar markup', () => {
	it('has five slots: Dashboard, Workshops, +, Impl. and More', () => {
		document.body.innerHTML = NAV_HTML;
		const slots = Array.from(document.querySelectorAll('#eemts-mobile-bottom-nav > button'));
		expect(slots.map((b) => b.getAttribute('data-tab-target') || b.id)).toEqual(['tab-btn-analytics', 'tab-btn-workshops', 'mbn-btn-quick', 'tab-btn-implementations', 'mbn-btn-more']);
		expect(document.getElementById('mbn-btn-quick')!.getAttribute('aria-label')).toBe('New record or request');
	});

	it('puts every other tab in the More sheet, and keeps the ids other scripts write to', () => {
		document.body.innerHTML = TABS_HTML + NAV_HTML;
		const barTargets = Array.from(document.querySelectorAll('#eemts-mobile-bottom-nav [data-tab-target]')).map((b) => b.getAttribute('data-tab-target'));
		const sheetTargets = Array.from(document.querySelectorAll('#eemtsMobileMoreSheet [data-tab-target]')).map((b) => b.getAttribute('data-tab-target'));
		const allTabs = Array.from(document.querySelectorAll('#eemtsMainTabs .nav-link')).map((t) => t.id);
		expect([...barTargets, ...sheetTargets].sort()).toEqual([...allTabs].sort());
		for (const id of ['eemts-mbn-governance-label', 'mbn-btn-admin', 'mbn-more-badge', 'mbn-badge-restocks']) {
			expect(SHELL.split(`id="${id}"`).length - 1, id).toBe(1);
		}
		// The + sheet only proxies buttons that exist in the shell (their role gating applies).
		for (const b of Array.from(document.querySelectorAll('#eemtsMobileQuickSheet [data-proxy-click]'))) {
			expect(SHELL, b.getAttribute('data-proxy-click')!).toContain(`id="${b.getAttribute('data-proxy-click')}"`);
		}
	});

	it('lets five slots share the width and pads for the home indicator', () => {
		for (const file of ['assets/css/eemts-portal.css', 'assets/css/eemts-portal.min.css']) {
			const css = read(file).replace(/\s+/g, ' ');
			expect(css, file).toMatch(/\.eemts-mobile-bottom-nav \.eemts-mbn-item ?\{[^}]*flex: ?1 1 0[^}]*min-width: ?0/);
			expect(css, file).toMatch(/\.eemts-workspace-main ?\{ ?padding-bottom: ?calc\(84px ?\+ ?env\(safe-area-inset-bottom\)\)/);
			expect(css, file).toMatch(/\.eemts-footer ?\{ ?margin-bottom: ?calc\(64px ?\+ ?env\(safe-area-inset-bottom\)\)/);
		}
	});
});

for (const file of ['assets/js/state.js', 'assets/js/state.min.js']) {
	describe(`mobile bottom bar behaviour (${file})`, () => {
		let h: Helpers;
		let bs: ReturnType<typeof fakeBootstrap>;
		const el = (id: string) => document.getElementById(id)!;
		const item = (sheet: string, attr: string, value: string) => document.querySelector<HTMLButtonElement>(`#${sheet} [${attr}="${value}"]`)!;

		beforeEach(() => {
			delete (window as unknown as Record<string, unknown>).__eemtsMobileSheetsBound;
			document.body.innerHTML = TABS_HTML + NAV_HTML + `
				<button id="btn-hero-add-ws" type="button"></button>
				<button id="btn-hero-add-impl" type="button"></button>
				<button id="btn-open-restock-tab" type="button" style="display: none !important;"></button>
				<button id="btn-tab-add-books" type="button"></button>`;
			bs = fakeBootstrap();
			(window as unknown as { bootstrap: unknown }).bootstrap = bs;
			(globalThis as unknown as { bootstrap: unknown }).bootstrap = bs;
			h = loadHelpers(file);
			document.querySelectorAll('#eemtsMainTabs .nav-link').forEach((t) => {
				t.addEventListener('shown.bs.tab', (ev) => h.syncMobileNav((ev.target as HTMLElement).id));
			});
			h.bindMobileNavSheets();
		});
		afterEach(() => {
			delete (window as unknown as Record<string, unknown>).bootstrap;
			delete (globalThis as unknown as Record<string, unknown>).bootstrap;
			document.body.innerHTML = '';
		});

		it('marks More as current while one of its tabs is open', () => {
			h.syncMobileNav('tab-btn-calendar');
			expect(el('mbn-btn-more').classList.contains('active')).toBe(true);
			expect(el('mbn-btn-more').getAttribute('aria-current')).toBe('page');
			expect(item('eemtsMobileMoreSheet', 'data-tab-target', 'tab-btn-calendar').getAttribute('aria-current')).toBe('page');
			h.syncMobileNav('tab-btn-workshops');
			expect(el('mbn-btn-more').classList.contains('active')).toBe(false);
			expect(el('mbn-btn-more').hasAttribute('aria-current')).toBe(false);
			expect(document.querySelector('#eemts-mobile-bottom-nav [data-tab-target="tab-btn-workshops"]')!.getAttribute('aria-current')).toBe('page');
		});

		it('carries the pending restock count onto More and the Nation item', async () => {
			const badge = el('tab-badge-restocks');
			badge.textContent = '3';
			badge.style.display = 'inline-flex';
			await vi.waitFor(() => expect(el('mbn-more-badge').textContent).toBe('3'));
			expect(el('mbn-more-badge').style.display).toBe('');
			expect(el('mbn-badge-restocks').textContent).toBe('3');
			expect(el('mbn-btn-more').getAttribute('aria-label')).toBe('More: 3 pending restock request(s)');
			badge.style.display = 'none';
			await vi.waitFor(() => expect(el('mbn-more-badge').style.display).toBe('none'));
			expect(el('mbn-btn-more').getAttribute('aria-label')).toBe('More');
		});

		it('opens a tab from the More sheet after the sheet closes, and returns focus to More', () => {
			const sheet = bs.Offcanvas.getOrCreateInstance(el('eemtsMobileMoreSheet'));
			sheet.show();
			item('eemtsMobileMoreSheet', 'data-tab-target', 'tab-btn-stories').click();
			expect(bs.tabShown).toEqual(['tab-btn-stories']);
			expect(el('tab-btn-stories').classList.contains('active')).toBe(true);
			expect(el('mbn-btn-more').classList.contains('active')).toBe(true);
			expect(document.activeElement).toBe(el('mbn-btn-more'));
		});

		it('hides the Admin entry unless the role allows it, and tabs whose top tab is hidden', () => {
			el('nav-item-admin').style.display = 'none';
			bs.Offcanvas.getOrCreateInstance(el('eemtsMobileMoreSheet')).show();
			expect(el('mbn-btn-admin').style.display).toBe('none');
			expect(item('eemtsMobileMoreSheet', 'data-tab-target', 'tab-btn-calendar').style.display).toBe('');
		});

		it('offers only the create actions this role has, and runs them once the sheet has closed', () => {
			const clicks: string[] = [];
			for (const id of ['btn-hero-add-ws', 'btn-hero-add-impl', 'btn-tab-add-books']) el(id).addEventListener('click', () => clicks.push(id));
			const sheet = bs.Offcanvas.getOrCreateInstance(el('eemtsMobileQuickSheet'));
			sheet.show();
			expect(item('eemtsMobileQuickSheet', 'data-proxy-click', 'btn-open-restock-tab').style.display).toBe('none');
			expect(item('eemtsMobileQuickSheet', 'data-proxy-click', 'btn-hero-add-ws').style.display).toBe('');
			item('eemtsMobileQuickSheet', 'data-proxy-click', 'btn-hero-add-ws').click();
			expect(clicks).toEqual(['btn-hero-add-ws']);
			expect(el('eemtsMobileQuickSheet').classList.contains('show')).toBe(false);
		});

		it('returns focus to the bar button when a sheet is dismissed without a choice', () => {
			el('mbn-btn-quick').style.display = ''; // state.js shows + for roles that can create something
			const sheet = bs.Offcanvas.getOrCreateInstance(el('eemtsMobileQuickSheet'));
			sheet.show();
			el('eemtsMobileQuickSheet').querySelector<HTMLButtonElement>('.btn-close')!.focus();
			sheet.hide();
			expect(document.activeElement).toBe(el('mbn-btn-quick'));
		});
	});
}

describe('sticky scope bar never doubles the stuck mobile filter bar', () => {
	for (const file of ['assets/js/state.js', 'assets/js/state.min.js']) {
		it(file, () => {
			const js = read(file);
			const scope = js.match(/const syncStickyVisibility[\s\S]*?syncStickyScopeBar\s*=\s*syncStickyVisibility/)![0];
			expect(scope).toMatch(/classList\.contains\(\s*["']is-mobile-stuck["']\s*\)/);
			expect(scope).toMatch(/--eemts-topbar-h/);
			const directional = js.match(/const syncMobileDirectionalSticky[\s\S]*?addEventListener\(\s*["']scroll["']\s*,\s*syncMobileDirectionalSticky/)![0];
			expect(directional).toMatch(/syncStickyScopeBar\(\)/);
		});
	}
});
