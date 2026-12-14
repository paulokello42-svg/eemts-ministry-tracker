import { cleanup, configure, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OverlaysHost } from '../src/overlays/OverlaysHost';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
configure({ asyncUtilTimeout: 8000 });

describe('Portal chrome (tabs, mobile bottom sheets, policy link)', () => {
	beforeEach(() => {
		delete (window as unknown as Record<string, unknown>).bootstrap;
		window.EEMTS_Legacy = makeLegacy().bridge;
		window.EEMTS_UI = makeUi();
		document.body.innerHTML = `
			<ul id="eemtsMainTabs" role="tablist">
				<li><button id="tab-btn-analytics" class="eemts-tab-link active" role="tab" aria-controls="pane-analytics" type="button">Dashboard</button></li>
				<li><button id="tab-btn-workshops" class="eemts-tab-link" role="tab" aria-controls="pane-workshops" type="button">Workshops</button></li>
				<li><button id="tab-btn-calendar" class="eemts-tab-link" role="tab" aria-controls="pane-calendar" type="button">Calendar</button></li>
				<li><button id="tab-btn-restocks" class="eemts-tab-link" role="tab" aria-controls="pane-restocks" type="button"><span id="eemts-tab-governance-label">Kenya</span> <span id="tab-badge-restocks">4</span></button></li>
				<li><button id="tab-btn-stories" class="eemts-tab-link" role="tab" aria-controls="pane-stories" type="button">Stories</button></li>
				<li id="nav-item-admin" style="display:none;"><button id="tab-btn-admin" class="eemts-tab-link" role="tab" aria-controls="pane-admin" type="button">Admin</button></li>
			</ul>
			<div class="eemts-tab-content">
				<div id="pane-analytics" class="eemts-tab-pane active"></div>
				<div id="pane-workshops" class="eemts-tab-pane"></div>
				<div id="pane-calendar" class="eemts-tab-pane"></div>
				<div id="pane-restocks" class="eemts-tab-pane"></div>
				<div id="pane-stories" class="eemts-tab-pane"></div>
				<div id="pane-admin" class="eemts-tab-pane"></div>
			</div>
			<button id="btn-hero-add-ws" type="button"></button>
			<button id="btn-hero-add-impl" type="button" style="display:none;"></button>
			<nav id="eemts-mobile-bottom-nav">
				<button id="mbn-btn-quick" type="button">New</button>
				<button id="mbn-btn-more" type="button">More</button>
			</nav>
			<button id="footer-policy" type="button" data-eemts-open="policy">Policy</button>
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

	it('switches tabs by aria-controls and dispatches eemts:tab-shown', () => {
		render(<OverlaysHost />);
		const shown = vi.fn();
		document.getElementById('tab-btn-workshops')!.addEventListener('eemts:tab-shown', shown);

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
