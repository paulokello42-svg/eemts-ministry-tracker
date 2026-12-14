/**
 * Entry point of the EEMTS React layer (built to assets/react/eemts-react.min.js).
 *
 * portal-shell.php loads this bundle right after state.min.js, and only when at least one screen is
 * enabled for the page, so with no screens enabled the portal is byte-for-byte the legacy app.
 */
import './styles.css';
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
