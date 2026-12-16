import { createContext, useContext, useRef, useSyncExternalStore } from 'react';
import { LEGACY_EVENTS, getLegacy, type LegacyState } from './legacy';

/**
 * Lets mounted screens inside hidden `.eemts-tab-pane` tabs pause global legacy-state re-renders
 * until the user switches back to that tab. Defaults to `true` for chrome, modals, and unit tests.
 */
export const PaneActiveContext = createContext<boolean>(true);

/*
 * Legacy state is a mutable object owned by state.js, so React cannot detect changes by identity.
 * Instead every legacy lifecycle event bumps a version number; components re-render on a new version
 * and re-read what they need through their selector.
 */
let version = 0;
const listeners = new Set<() => void>();
let bound = false;

function bump(): void {
	version += 1;
	listeners.forEach((l) => l());
}

function bindLegacyEvents(): void {
	if (bound) return;
	bound = true;
	Object.values(LEGACY_EVENTS).forEach((name) => window.addEventListener(name, bump));
}

function subscribe(listener: () => void): () => void {
	bindLegacyEvents();
	listeners.add(listener);
	return () => listeners.delete(listener);
}

const noopSubscribe = (): (() => void) => () => {};
const getVersion = (): number => version;

/**
 * Reads legacy state and re-renders when the legacy app reports a change.
 *
 *   const workshops = useLegacyState((s) => s.workshops);
 *
 * Selectors run on every render: keep them cheap and do not mutate what they return.
 * Components mounted inside an inactive tab pane freeze at their last visible version and
 * catch up automatically the moment their tab becomes active again.
 */
export function useLegacyState<T>(selector: (state: LegacyState) => T): T {
	const isPaneActive = useContext(PaneActiveContext);
	const frozenVersionRef = useRef<number>(version);
	if (isPaneActive) frozenVersionRef.current = version;
	useSyncExternalStore(
		isPaneActive ? subscribe : noopSubscribe,
		isPaneActive ? getVersion : () => frozenVersionRef.current,
		getVersion,
	);
	return selector(getLegacy().getState());
}

/** Test helper: resets the module's subscription bookkeeping. */
export function __resetLegacyStoreForTests(): void {
	version = 0;
	listeners.clear();
	if (bound) {
		Object.values(LEGACY_EVENTS).forEach((name) => window.removeEventListener(name, bump));
	}
	bound = false;
}
