import { cleanup, configure, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OverlaysHost } from '../src/overlays/OverlaysHost';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
configure({ asyncUtilTimeout: 8000 });

describe('Bootstrap-free Portal Chrome (Tabs, Dropdowns, Mobile Bottom Sheets, Policy link)', () => {
	beforeEach(() => {
		delete (window as unknown as Record<string, unknown>).bootstrap;
		window.EEMTS_Legacy = makeLegacy().bridge;
		window.EEMTS_UI = makeUi();
		document.body.innerHTML = `
			<div class="dropdown">
				<button type="button" id="eemts-lang-btn" data-bs-toggle="dropdown" aria-expanded="false">Lang</button>
				<div class="dropdown-menu" id="lang-menu"><button type="button" class="dropdown-item">French</button></div>
			</div>
			<div class="dropdown">
				<button type="button" id="eemts-notif-btn" data-bs-toggle="dropdown" data-bs-auto-close="outside" aria-expanded="false">Notif</button>
				<div class="dropdown-menu" id="notif-menu"><button type="button" class="inside-btn">Keep Open</button></div>
			</div>
			<ul id="eemtsMainTabs" role="tablist">
				<li><button id="tab-btn-analytics" class="nav-link active" data-bs-toggle="tab" data-bs-target="#pane-analytics" type="button">Dashboard</button></li>
				<li><button id="tab-btn-workshops" class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-workshops" type="button">Workshops</button></li>
				<li><button id="tab-btn-calendar" class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-calendar" type="button">Calendar</button></li>
				<li><button id="tab-btn-restocks" class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-restocks" type="button">Nation <span id="tab-badge-restocks">4</span></button></li>
				<li><button id="tab-btn-stories" class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-stories" type="button">Stories</button></li>
				<li id="nav-item-admin" style="display:none;"><button id="tab-btn-admin" class="nav-link" data-bs-toggle="tab" data-bs-target="#pane-admin" type="button">Admin</button></li>
			</ul>
			<div class="tab-content">
				<div id="pane-analytics" class="tab-pane active"></div>
				<div id="pane-workshops" class="tab-pane"></div>
				<div id="pane-calendar" class="tab-pane"></div>
				<div id="pane-restocks" class="tab-pane"></div>
				<div id="pane-stories" class="tab-pane"></div>
				<div id="pane-admin" class="tab-pane"></div>
			</div>
			<button id="btn-hero-add-ws" type="button"></button>
			<button id="btn-hero-add-impl" type="button" style="display:none;"></button>
			<nav id="eemts-mobile-bottom-nav">
				<button id="mbn-btn-quick" type="button" data-bs-toggle="offcanvas" data-bs-target="#eemtsMobileQuickSheet">New</button>
				<button id="mbn-btn-more" type="button" data-bs-toggle="offcanvas" data-bs-target="#eemtsMobileMoreSheet">More</button>
				<span id="eemts-mbn-governance-label">Kenya</span>
			</nav>
			<button id="footer-policy" type="button" data-bs-toggle="modal" data-bs-target="#eemtsPolicyModal">Policy</button>
		`;
	});

	afterEach(() => {
		cleanup();
		__resetLegacyStoreForTests();
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		delete window.EEMTS_ReactOverlays;
		document.body.innerHTML = '';
	});

	it('switches desktop tabs and dispatches shown.bs.tab without Bootstrap JS', () => {
		render(<OverlaysHost />);
		const shown = vi.fn();
		document.getElementById('tab-btn-workshops')!.addEventListener('shown.bs.tab', shown);

		fireEvent.click(document.getElementById('tab-btn-workshops')!);

		expect(document.getElementById('tab-btn-workshops')!.classList.contains('active')).toBe(true);
		expect(document.getElementById('tab-btn-analytics')!.classList.contains('active')).toBe(false);
		expect(document.getElementById('pane-workshops')!.getAttribute('data-eemts-pane-open')).toBe('1');
		expect(document.getElementById('pane-analytics')!.hasAttribute('data-eemts-pane-open')).toBe(false);
		expect(shown).toHaveBeenCalledTimes(1);

		// Programmatic activateTab() works without Bootstrap JS (used by state.js & governance-hub.js)
		expect(window.EEMTS_ReactOverlays?.activateTab(document.getElementById('tab-btn-calendar')!)).toBe(true);
		expect(document.getElementById('tab-btn-calendar')!.classList.contains('active')).toBe(true);
		expect(document.getElementById('pane-calendar')!.getAttribute('data-eemts-pane-open')).toBe('1');
	});

	it('toggles dropdowns, respects auto-close="outside", and closes on Escape without Bootstrap JS', () => {
		render(<OverlaysHost />);
		const langBtn = document.getElementById('eemts-lang-btn')!;
		const langMenu = document.getElementById('lang-menu')!;
		const notifBtn = document.getElementById('eemts-notif-btn')!;
		const notifMenu = document.getElementById('notif-menu')!;

		fireEvent.click(langBtn);
		expect(langMenu.getAttribute('data-eemts-dd-menu-open')).toBe('1');
		expect(langBtn.getAttribute('aria-expanded')).toBe('true');

		// Opening second dropdown closes the first
		fireEvent.click(notifBtn);
		expect(langMenu.hasAttribute('data-eemts-dd-menu-open')).toBe(false);
		expect(notifMenu.getAttribute('data-eemts-dd-menu-open')).toBe('1');

		// Inside click on auto-close="outside" keeps it open
		fireEvent.click(notifMenu.querySelector('.inside-btn')!);
		expect(notifMenu.getAttribute('data-eemts-dd-menu-open')).toBe('1');

		// Escape closes and returns focus
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(notifMenu.hasAttribute('data-eemts-dd-menu-open')).toBe(false);
		expect(document.activeElement).toBe(notifBtn);
	});

	it('opens React Mobile More & Quick bottom sheets and Policy modal without Bootstrap JS', async () => {
		const addWsSpy = vi.fn();
		document.getElementById('btn-hero-add-ws')!.addEventListener('click', addWsSpy);
		render(<OverlaysHost />);

		// Mobile More sheet shows Kenya (4) and hides Admin when nav-item-admin is hidden
		fireEvent.click(document.getElementById('mbn-btn-more')!);
		let sheet = await screen.findByRole('dialog');
		expect(within(sheet).getByText('Kenya')).toBeTruthy();
		expect(within(sheet).getByText('4')).toBeTruthy();
		expect(within(sheet).queryByText('Admin')).toBeNull();
		fireEvent.click(within(sheet).getByRole('button', { name: /Stories/ }));
		expect(document.getElementById('tab-btn-stories')!.classList.contains('active')).toBe(true);
		expect(screen.queryByRole('dialog')).toBeNull();

		// Mobile Quick sheet shows only visible actions and proxies click
		fireEvent.click(document.getElementById('mbn-btn-quick')!);
		sheet = await screen.findByRole('dialog');
		expect(within(sheet).queryByRole('button', { name: 'Add Implementation' })).toBeNull();
		fireEvent.click(within(sheet).getByRole('button', { name: 'Add Workshop' }));
		expect(addWsSpy).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole('dialog')).toBeNull();

		// Policy footer button opens React PolicyModal
		fireEvent.click(document.getElementById('footer-policy')!);
		expect(await screen.findByRole('dialog')).toBeTruthy();
		expect(screen.getByText(/Strictly Internal Affiliated Use Only/)).toBeTruthy();
	});
});
