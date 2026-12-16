import { act } from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEGACY_EVENTS, apiFetch, apiPost, getLegacy, type LegacyBridge, type LegacyState } from '../src/legacy';
import { __resetLegacyStoreForTests, PaneActiveContext, useLegacyState } from '../src/useLegacyState';
import { makeLegacy } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let legacyState: LegacyState;
let bridge: LegacyBridge;

beforeEach(() => {
	({ state: legacyState, bridge } = makeLegacy());
	window.EEMTS_Legacy = bridge;
});

afterEach(() => {
	delete window.EEMTS_Legacy;
	__resetLegacyStoreForTests();
});

describe('legacy bridge', () => {
	it('explains a missing bridge (bundle loaded before state.min.js)', () => {
		delete window.EEMTS_Legacy;
		expect(() => getLegacy()).toThrow(/state\.min\.js must load before eemts-react\.min\.js/);
	});

	it('routes API calls through the legacy client so auth, CSRF and retries are shared', async () => {
		await apiFetch('/data?x=1');
		await apiPost('/calendar/pin-toggle', { code: 'KEN-WS-001' });

		expect(bridge.apiFetch).toHaveBeenNthCalledWith(1, '/data?x=1', undefined);
		expect(bridge.apiFetch).toHaveBeenNthCalledWith(2, '/calendar/pin-toggle', { method: 'POST', body: '{"code":"KEN-WS-001"}' });
	});
});

describe('useLegacyState', () => {
	function WorkshopCount() {
		const n = useLegacyState((s) => s.workshops.length);
		const nation = useLegacyState((s) => s.activeNation);
		return <p>{`${n} workshops in ${nation}`}</p>;
	}

	it('re-renders when the legacy app reports new data', () => {
		render(<WorkshopCount />);
		expect(screen.getByText('0 workshops in ALL_REGION')).toBeTruthy();

		legacyState.workshops = [{ code: 'A' }, { code: 'B' }];
		legacyState.activeNation = 'Kenya';
		act(() => {
			window.dispatchEvent(new CustomEvent(LEGACY_EVENTS.dataUpdated, { detail: {} }));
		});

		expect(screen.getByText('2 workshops in Kenya')).toBeTruthy();
	});

	it('re-renders on context-ready and scope-changed too', () => {
		render(<WorkshopCount />);
		legacyState.activeNation = 'Ghana';
		act(() => {
			window.dispatchEvent(new CustomEvent(LEGACY_EVENTS.scopeChanged, { detail: {} }));
		});
		expect(screen.getByText('0 workshops in Ghana')).toBeTruthy();

		legacyState.activeNation = 'Uganda';
		act(() => {
			window.dispatchEvent(new CustomEvent(LEGACY_EVENTS.contextReady, { detail: { context: {} } }));
		});
		expect(screen.getByText('0 workshops in Uganda')).toBeTruthy();
	});

	it('pauses legacy re-renders while a tab pane is inactive and catches up when reactivated', () => {
		const renders = vi.fn();
		function CountingPane() {
			const n = useLegacyState((s) => s.workshops.length);
			renders(n);
			return <p>{`Count: ${n}`}</p>;
		}

		const { rerender } = render(
			<PaneActiveContext.Provider value={false}>
				<CountingPane />
			</PaneActiveContext.Provider>,
		);
		expect(renders).toHaveBeenCalledTimes(1);

		legacyState.workshops = [{ code: 'A' }, { code: 'B' }];
		act(() => {
			window.dispatchEvent(new CustomEvent(LEGACY_EVENTS.dataUpdated, { detail: {} }));
		});
		expect(renders).toHaveBeenCalledTimes(1);

		rerender(
			<PaneActiveContext.Provider value={true}>
				<CountingPane />
			</PaneActiveContext.Provider>,
		);
		expect(screen.getByText('Count: 2')).toBeTruthy();
	});
});
