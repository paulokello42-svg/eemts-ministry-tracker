import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WelcomeScreen } from '../src/auth/WelcomeScreen';
import { GreetingFilterBar, mountGreetingFilterBar } from '../src/chrome/GreetingFilterBar';
import { MobileBottomNav, mountMobileBottomNav } from '../src/chrome/MobileBottomNav';
import { PortalFooter, mountPortalFooter } from '../src/chrome/PortalFooter';
import { TopNavbar, mountTopNavbar } from '../src/chrome/TopNavbar';
import { OWNED_CLASS, ROOT_ATTR } from '../src/mount';
import { initI18nRuntime } from '../src/runtime/i18n';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setupShellDom() {
	document.body.innerHTML = `
		<header id="eemts-top-navbar">
			<ul id="eemtsMainTabs" role="tablist" aria-hidden="true">
				<li><button id="tab-btn-analytics" class="eemts-tab-link active" role="tab" aria-controls="pane-analytics" type="button">Dashboard</button></li>
				<li><button id="tab-btn-workshops" class="eemts-tab-link" role="tab" aria-controls="pane-workshops" type="button">Workshops</button></li>
				<li><button id="tab-btn-implementations" class="eemts-tab-link" role="tab" aria-controls="pane-implementations" type="button">Implementations</button></li>
				<li><button id="tab-btn-calendar" class="eemts-tab-link" role="tab" aria-controls="pane-calendar" type="button">Calendar</button></li>
				<li><button id="tab-btn-restocks" class="eemts-tab-link" role="tab" aria-controls="pane-restocks" type="button">Nation</button></li>
				<li><button id="tab-btn-stories" class="eemts-tab-link" role="tab" aria-controls="pane-stories" type="button">Stories</button></li>
				<li id="nav-item-admin"><button id="tab-btn-admin" class="eemts-tab-link" role="tab" aria-controls="pane-admin" type="button">Admin</button></li>
			</ul>
			<select id="eemts-locale-select">
				<option value="en-US">English (US)</option>
				<option value="fr">French</option>
				<option value="ar">Arabic</option>
			</select>
			<button id="eemts-theme-toggle-btn" type="button"></button>
			<button id="eemts-low-data-toggle-btn" type="button"></button>
			<button id="eemts-logout-btn" type="button"></button>
		</header>
		<div class="eemts-greeting-bar">
			<button id="btn-reset-all-filters" type="button"></button>
			<button id="btn-reset-dates" type="button"></button>
			<button id="btn-hero-install-app" type="button"></button>
			<select id="filter-continent"><option value="ALL_GLOBAL">All Continents</option><option value="Africa">Africa</option></select>
			<select id="filter-region"><option value="ALL_CONTINENT">All Regions</option></select>
			<select id="filter-nation"><option value="ALL_REGION">All Nations</option><option value="Kenya">Kenya</option></select>
			<select id="filter-program"><option value="0">All Programs</option><option value="1">Hope for Kids</option></select>
			<select id="filter-year"><option value="ALL">All Years</option><option value="2026">2026</option></select>
			<input id="filter-date-from" type="date" value="" />
			<input id="filter-date-to" type="date" value="" />
		</div>
		<div class="eemts-tab-content">
			<div id="pane-analytics" class="eemts-tab-pane active"></div>
			<div id="pane-workshops" class="eemts-tab-pane"></div>
			<div id="pane-implementations" class="eemts-tab-pane"></div>
			<div id="pane-calendar" class="eemts-tab-pane"></div>
			<div id="pane-restocks" class="eemts-tab-pane"></div>
			<div id="pane-stories" class="eemts-tab-pane"></div>
			<div id="pane-admin" class="eemts-tab-pane"></div>
		</div>
		<nav id="eemts-mobile-bottom-nav"></nav>
		<footer id="eemts-portal-footer"><span class="eemts-footer-meta">Developed by EEI Tech</span></footer>
	`;
}

describe('React Outer Workspace Chrome (TopNavbar, GreetingFilterBar, MobileBottomNav, PortalFooter)', () => {
	beforeEach(() => {
		delete (window as unknown as Record<string, unknown>).bootstrap;
		window.EEMTS_UI = makeUi();
		window.EEMTS_CONFIG = {
			version: '6.9.1',
			restUrl: '/wp-json/eemts/v1',
			nonce: 'n',
			orgName: 'Evangelism Explosion International',
			portalTitle: 'EE Ministry Tracking System',
		};
		setupShellDom();
	});

	afterEach(() => {
		cleanup();
		__resetLegacyStoreForTests();
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		delete window.EEMTS_ReactOverlays;
		delete window.EEMTS_Modals;
		delete window.EEMTS_I18N;
		delete window.EEMTS_CONFIG;
		document.body.innerHTML = '';
	});

	it('TopNavbar switches tabs, opens World Clock / Language / User menus, and triggers Profile & Logout', () => {
		const openProfile = vi.fn().mockReturnValue(true);
		const openCommandSearch = vi.fn().mockReturnValue(true);
		const logoutSpy = vi.fn();
		const setLocale = vi.fn();
		document.getElementById('eemts-logout-btn')!.addEventListener('click', logoutSpy);
		window.EEMTS_ReactOverlays = { openProfile, openCommandSearch } as unknown as EemtsReactOverlays;
		window.EEMTS_I18N = { d: (s: string) => s, getLocale: () => 'en-US', setLocale } as unknown as EemtsI18n;
		window.EEMTS_Legacy = makeLegacy({
			context: { name: 'Grace Mwangi', role: 'National Director', isAdmin: true },
			workshops: [{ status: 'Scheduled' }, { status: 'Completed' }],
			implementations: [{ status: 'Currently Ongoing' }],
			restocks: [{ status: 'Pending' }],
			activeNation: 'Kenya',
		}).bridge;

		const { container } = render(<TopNavbar />);

		// Tab counts & Admin visibility
		expect(container.textContent).toContain('Nation');
		expect(container.textContent).toContain('Admin');
		fireEvent.click(screen.getByRole('tab', { name: /Workshops/ }));
		expect(document.getElementById('tab-btn-workshops')!.classList.contains('active')).toBe(true);
		expect(document.getElementById('pane-workshops')!.getAttribute('data-eemts-pane-open')).toBe('1');

		// World Clock popover
		fireEvent.click(screen.getByRole('button', { name: 'Live Local and World Time' }));
		expect(screen.getByText('Global EE World Clock')).toBeTruthy();

		// Language popover
		fireEvent.click(screen.getByRole('button', { name: 'System Language' }));
		fireEvent.click(screen.getByRole('menuitemradio', { name: /French/ }));
		expect(setLocale).toHaveBeenCalledWith('fr');

		// Command search button
		fireEvent.click(screen.getByRole('button', { name: 'Quick Search' }));
		expect(openCommandSearch).toHaveBeenCalledTimes(1);

		// User menu -> Profile & Logout
		fireEvent.click(screen.getByRole('button', { name: /Grace/ }));
		expect(screen.getByText('Grace Mwangi')).toBeTruthy();
		fireEvent.click(screen.getByRole('menuitem', { name: /My Profile/ }));
		expect(openProfile).toHaveBeenCalledTimes(1);

		fireEvent.click(screen.getByRole('button', { name: /Grace/ }));
		fireEvent.click(screen.getByRole('menuitem', { name: /Logout/ }));
		expect(logoutSpy).toHaveBeenCalledTimes(1);
	});

	it('shows the profile photo from the signed-in profile, and initials if it fails to load (6.11.1)', () => {
		window.EEMTS_I18N = { d: (s: string) => s, getLocale: () => 'en-US', setLocale: vi.fn() } as unknown as EemtsI18n;
		window.EEMTS_Legacy = makeLegacy({
			context: { name: 'Paul Okello', role: 'System Administrator', profile: { avatarUrl: '/wp-content/uploads/eemts-avatars/p.jpg' } },
		}).bridge;
		const { container } = render(<TopNavbar />);
		const img = container.querySelector('.eemts-avatar-pill img') as HTMLImageElement;
		expect(img.getAttribute('src')).toBe('/wp-content/uploads/eemts-avatars/p.jpg');
		fireEvent.error(img);
		expect(container.querySelector('.eemts-avatar-pill img')).toBeNull();
		expect(container.querySelector('.eemts-avatar-pill .eemts-avatar-initials')?.textContent).toBe('PO');
	});

	it('GreetingFilterBar syncs backing filter controls, opens New Record menu, and supports Reset', () => {
		const openWorkshopModal = vi.fn();
		const resetSpy = vi.fn();
		const contChangeSpy = vi.fn();
		document.getElementById('btn-reset-all-filters')!.addEventListener('click', resetSpy);
		document.getElementById('filter-continent')!.addEventListener('change', contChangeSpy);
		window.EEMTS_Modals = { openWorkshopModal };
		window.EEMTS_Legacy = makeLegacy({
			context: { name: 'David Okafor', canEnterRecords: true },
			activeContinent: 'Africa',
			activeRegion: 'ALL_CONTINENT',
			activeNation: 'ALL_REGION',
			activeProgramId: 1,
			programs: [{ id: 1, name: 'Hope for Kids' }],
		}).bridge;

		render(<GreetingFilterBar />);

		expect(screen.getByRole('heading', { name: /David!/ })).toBeTruthy();
		expect(screen.getByText(/Africa · Hope for Kids/)).toBeTruthy();

		// Open Filters drawer and change Continent
		fireEvent.click(screen.getByRole('button', { name: /Filters/ }));
		fireEvent.change(screen.getByLabelText('Continent'), { target: { value: 'Africa' } });
		expect(contChangeSpy).toHaveBeenCalledTimes(1);

		// Reset button calls backing #btn-reset-all-filters
		fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
		expect(resetSpy).toHaveBeenCalledTimes(1);

		// New Record dropdown -> Add Workshop & New Field Story
		const openStandaloneStory = vi.fn().mockReturnValue(true);
		window.EEMTS_ReactForms = { openStandaloneStory } as unknown as EemtsReactForms;
		fireEvent.click(screen.getByRole('button', { name: /New Record/ }));
		expect(screen.getByRole('menuitem', { name: /New Field Story/ })).toBeTruthy();
		fireEvent.click(screen.getByRole('menuitem', { name: /Add Workshop/ }));
		expect(openWorkshopModal).toHaveBeenCalledWith(null, 1, 'ALL_REGION');

		fireEvent.click(screen.getByRole('button', { name: /New Record/ }));
		fireEvent.click(screen.getByRole('menuitem', { name: /New Field Story/ }));
		expect(openStandaloneStory).toHaveBeenCalledWith({ nation: undefined, programId: 1 });
	});

	it('GreetingFilterBar shows New Field Story inside + New Record for National Comms authors without canEnterRecords', () => {
		const openStandaloneStory = vi.fn().mockReturnValue(true);
		window.EEMTS_ReactForms = { openStandaloneStory } as unknown as EemtsReactForms;
		window.EEMTS_Legacy = makeLegacy({
			context: { name: 'Comms Lead', isNationalComms: true, canEnterRecords: false, isAdmin: false },
			activeNation: 'Kenya',
			activeProgramId: 0,
		}).bridge;

		render(<GreetingFilterBar />);
		fireEvent.click(screen.getByRole('button', { name: /New Record/ }));
		expect(screen.queryByRole('menuitem', { name: /Add Workshop/ })).toBeNull();
		expect(screen.queryByRole('menuitem', { name: /Add Implementation/ })).toBeNull();
		fireEvent.click(screen.getByRole('menuitem', { name: /New Field Story/ }));
		expect(openStandaloneStory).toHaveBeenCalledWith({ nation: 'Kenya', programId: 0 });
		delete window.EEMTS_ReactForms;
	});

	it('MobileBottomNav and PortalFooter work natively and mount cleanly', () => {
		const openMobileMore = vi.fn().mockReturnValue(true);
		const openMobileQuick = vi.fn().mockReturnValue(true);
		const openPolicy = vi.fn().mockReturnValue(true);
		window.EEMTS_ReactOverlays = { openMobileMore, openMobileQuick, openPolicy } as unknown as EemtsReactOverlays;
		window.EEMTS_Legacy = makeLegacy({
			context: { name: 'Leader', isNationalDirector: true, ndNations: ['Uganda'], canEnterRecords: true },
			activeNation: 'Uganda',
			activeProgramId: 1,
			activeYear: '2026',
			programs: [{ id: 1, name: 'EE Adult' }],
			restocks: [{ status: 'Pending' }, { status: 'Pending ND Approval' }],
		}).bridge;

		render(
			<>
				<MobileBottomNav />
				<PortalFooter author="EEI Tech" />
			</>,
		);

		// MobileBottomNav actions
		fireEvent.click(screen.getByRole('button', { name: 'New record or request' }));
		expect(openMobileQuick).toHaveBeenCalledTimes(1);
		fireEvent.click(screen.getByRole('button', { name: /More: 2 pending/ }));
		expect(openMobileMore).toHaveBeenCalledTimes(1);

		// PortalFooter renders uniform dot-free layout and triggers Policy modal
		const footerContainer = document.querySelector('.eemts-rx-footer') as HTMLElement | null;
		expect(footerContainer).not.toBeNull();
		expect(footerContainer!.textContent).not.toContain('·');
		expect(footerContainer!.textContent).toContain('Evangelism Explosion International');
		expect(footerContainer!.textContent).toContain('EE Ministry Tracking System');
		expect(footerContainer!.textContent).toContain('Developed by EEI Tech');

		const policyBtn = screen.getByRole('button', { name: /Terms, Privacy & Safeguarding/ });
		expect(policyBtn.classList.contains('eemts-footer-link')).toBe(true);
		expect(policyBtn.classList.contains('eemts-ui-btn-sm')).toBe(false);
		fireEvent.click(policyBtn);
		expect(openPolicy).toHaveBeenCalledTimes(1);

		// Verify all 4 mount helpers attach OWNED_CLASS + ROOT_ATTR cleanly
		cleanup();
		const roots: Array<ReturnType<typeof mountTopNavbar>> = [];
		act(() => {
			roots.push(
				mountTopNavbar(document),
				mountGreetingFilterBar(document),
				mountMobileBottomNav(document),
				mountPortalFooter(document),
			);
		});
		expect(document.getElementById('eemts-top-navbar')!.classList.contains(OWNED_CLASS)).toBe(true);
		expect(document.querySelector('.eemts-greeting-bar')!.classList.contains(OWNED_CLASS)).toBe(true);
		expect(document.getElementById('eemts-mobile-bottom-nav')!.classList.contains(OWNED_CLASS)).toBe(true);
		expect(document.getElementById('eemts-portal-footer')!.classList.contains(OWNED_CLASS)).toBe(true);
		expect(document.querySelector(`[${ROOT_ATTR}="top-navbar"]`)).not.toBeNull();
		act(() => {
			roots.forEach((r) => r?.unmount());
		});
	});

	it('updates live scope, pending ND restocks, Show Original, low-data, and PWA install state on mutable singleton updates', async () => {
		const { bridge, state } = makeLegacy({
			context: { name: 'Leader', isNationalDirector: true, ndNations: ['Uganda'], canEnterRecords: true },
			activeContinent: 'ALL_GLOBAL',
			activeRegion: 'ALL_CONTINENT',
			activeNation: 'ALL_REGION',
			restocks: [],
		});
		window.EEMTS_Legacy = bridge;
		window.EEMTS_I18N = { d: (s: string) => s, getLocale: () => 'en-US', setLocale: vi.fn() } as unknown as EemtsI18n;

		render(
			<>
				<TopNavbar />
				<GreetingFilterBar />
				<MobileBottomNav />
			</>,
		);

		expect(screen.getAllByText('Global').length).toBeGreaterThan(0);
		expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
		expect(screen.getByRole('button', { name: /Install App/ })).toBeTruthy();

		// Mutate the SAME legacy state singleton in place (just like state.js does) and emit eemts:data-updated
		act(() => {
			state.activeNation = 'Uganda';
			state.restocks = [{ status: 'Pending ND Approval' }];
			window.dispatchEvent(new CustomEvent('eemts:data-updated'));
		});

		expect(screen.getByText(/Uganda · All Programs/)).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Reset' })).toBeTruthy();
		expect(screen.getByRole('button', { name: /More: 1 pending/ })).toBeTruthy();

		// Switching locale reveals Show Original button
		fireEvent.click(screen.getByRole('button', { name: 'System Language' }));
		fireEvent.click(screen.getByRole('menuitemradio', { name: /French/ }));
		expect(screen.getByRole('button', { name: /Show Original/ })).toBeTruthy();

		// Firing appinstalled hides Install App button
		act(() => {
			window.dispatchEvent(new Event('appinstalled'));
		});
		expect(screen.queryByRole('button', { name: /Install App/ })).toBeNull();
	});

	it('hides the Nation/Governance tab from non-National Directors in TopNavbar', () => {
		window.EEMTS_I18N = { d: (s: string) => s, getLocale: () => 'en-US', setLocale: vi.fn() } as unknown as EemtsI18n;
		window.EEMTS_Legacy = makeLegacy({
			context: { name: 'Ruth Njoroge', role: 'International Field Worker', isNationalDirector: false, ndNations: [] },
			activeNation: 'Kenya',
		}).bridge;
		render(<TopNavbar />);
		expect(screen.queryByRole('tab', { name: /Nation/ })).toBeNull();
		expect(screen.getByRole('tab', { name: /Dashboard/ })).toBeTruthy();
	});

	it('isolates the 1s WorldClockControl timer so TopNavbar never re-renders every second', () => {
		vi.useFakeTimers();
		try {
			const legacy = makeLegacy({
				context: { name: 'Grace Mwangi', role: 'National Director', isAdmin: true },
				workshops: [{ status: 'Scheduled' }],
			});
			const getStateSpy = vi.spyOn(legacy.bridge, 'getState');
			window.EEMTS_Legacy = legacy.bridge;

			render(<TopNavbar />);
			const callsAfterMount = getStateSpy.mock.calls.length;

			// Advance 5 seconds — WorldClockControl ticks 5 times internally without re-rendering TopNavbar
			act(() => {
				vi.advanceTimersByTime(5000);
			});
			expect(getStateSpy.mock.calls.length).toBe(callsAfterMount);
		} finally {
			vi.useRealTimers();
		}
	});

	it('R6: updates TopNavbar, GreetingFilterBar, MobileBottomNav, PortalFooter, and WelcomeScreen immediately on locale switch and Show Original', () => {
		const i18n = initI18nRuntime(true);
		i18n.init(
			{
				'en-US': { label: 'English (US)', dir: 'ltr' },
				fr: { label: 'French', dir: 'ltr' },
				ar: { label: 'Arabic', dir: 'rtl' },
			},
			{ fr: {}, ar: {} },
		);
		window.EEMTS_Legacy = makeLegacy({
			context: { name: 'Grace Mwangi', role: 'National Director', isAdmin: true, canEnterRecords: true },
			activeNation: 'ALL_REGION',
			activeProgramId: 0,
		}).bridge;

		render(
			<>
				<TopNavbar />
				<GreetingFilterBar />
				<MobileBottomNav />
				<PortalFooter author="EEI Tech" />
				<WelcomeScreen returning={false} logoUrl="" onContinue={vi.fn()} />
			</>,
		);

		expect(screen.getByRole('tab', { name: /Workshops/ })).toBeTruthy();
		expect(screen.getByRole('button', { name: /Terms, Privacy & Safeguarding/ })).toBeTruthy();
		expect(screen.getByRole('button', { name: /Get Started/ })).toBeTruthy();

		// Switch to French via TopNavbar language popover
		fireEvent.click(screen.getByRole('button', { name: 'System Language' }));
		fireEvent.click(screen.getByRole('menuitemradio', { name: /French/ }));

		expect(screen.getByRole('tab', { name: /Ateliers/ })).toBeTruthy();
		expect(screen.getByRole('button', { name: /Conditions, confidentialité et protection/ })).toBeTruthy();
		expect(screen.getByRole('button', { name: /Commencer/ })).toBeTruthy();

		// Toggle Show Original (rendered in French as "Voir l’original") -> reverts labels to English
		fireEvent.click(screen.getByRole('button', { name: 'Voir l’original' }));
		expect(screen.getByRole('tab', { name: /Workshops/ })).toBeTruthy();
		expect(screen.getByRole('button', { name: /Terms, Privacy & Safeguarding/ })).toBeTruthy();

		// Switch to Arabic (ar-SA normalized to ar) -> RTL + Arabic labels + Show Original reset
		act(() => {
			i18n.setLocale('ar-SA');
		});
		expect(document.documentElement.getAttribute('dir')).toBe('rtl');
		expect(screen.getByRole('tab', { name: /الورش التدريبية/ })).toBeTruthy();
		expect(screen.getByRole('button', { name: /ابدأ الآن/ })).toBeTruthy();
	});
});
