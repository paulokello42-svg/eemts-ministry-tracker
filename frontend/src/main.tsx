/**
 * Entry point of the EEMTS React portal (built to assets/react/eemts-react.min.js).
 *
 * Initializes the native TypeScript portal runtime (UI, I18n, Offline Queue, Stories, Governance Hub,
 * Modals, State), mounts all React screens, forms, overlays, chrome, and AuthGate, then boots the portal.
 */
import './styles.css';
import { bootPortal, initPortalRuntime } from './runtime';
import { mountAuthGateLazy } from './auth/mountAuthGate';
import { mountGreetingFilterBar } from './chrome/GreetingFilterBar';
import { mountMobileBottomNav } from './chrome/MobileBottomNav';
import { mountPortalFooter } from './chrome/PortalFooter';
import { mountStickyScopeBar } from './chrome/StickyScopeBar';
import { mountTopNavbar } from './chrome/TopNavbar';
import { mountUpcomingEventsStrip } from './chrome/UpcomingEventsStrip';
import { mountForms } from './forms/FormsHost';
import { mountScreens } from './mount';
import { mountOverlays } from './overlays/OverlaysHost';
import { SCREENS } from './screens';
import { mountConfirm } from './ui';

initPortalRuntime();

const enabled = window.EEMTS_CONFIG?.react?.screens ?? [];
const mounted = mountScreens(enabled, SCREENS);
// Record forms (Workshop, ...) for the whole portal, opened through EEMTS_Modals.
const formsOn = enabled.includes('forms');
if (formsOn) mountForms();
if (mounted.length > 0 || formsOn) {
	mountConfirm();
	mountOverlays();
	mountAuthGateLazy();
	mountTopNavbar();
	mountGreetingFilterBar();
	mountStickyScopeBar();
	mountMobileBottomNav();
	mountPortalFooter();
	if (mounted.some((m) => m.id === 'analytics')) mountUpcomingEventsStrip();
}

window.EEMTS_React = {
	build: __EEMTS_REACT_BUILD__,
	version: window.EEMTS_CONFIG?.version ?? '',
	mounted: () => [...mounted.map((m) => m.id), ...(formsOn ? ['forms'] : [])],
};

// Boot session/bootstrap fetch once React listeners (AuthGate, OverlaysHost, TopNavbar) are mounted.
if (document.getElementById('eemts-auth-screen') || document.getElementById('eemts-workspace')) {
	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', () => { void bootPortal(); }, { once: true });
	} else {
		void bootPortal();
	}
}
