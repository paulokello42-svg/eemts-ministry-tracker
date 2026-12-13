/**
 * Entry point of the EEMTS React layer (built to assets/react/eemts-react.min.js).
 *
 * portal-shell.php loads this bundle right after state.min.js, and only when at least one screen is
 * enabled for the page, so with no screens enabled the portal is byte-for-byte the legacy app.
 */
import './styles.css';
import { mountScreens } from './mount';
import { SCREENS } from './screens';

const enabled = window.EEMTS_CONFIG?.react?.screens ?? [];
const mounted = mountScreens(enabled, SCREENS);

window.EEMTS_React = {
	build: __EEMTS_REACT_BUILD__,
	version: window.EEMTS_CONFIG?.version ?? '',
	mounted: () => mounted.map((m) => m.id),
};
