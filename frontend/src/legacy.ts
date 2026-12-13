/**
 * Typed access to the legacy portal (assets/js/state.js exposes window.EEMTS_Legacy).
 *
 * The legacy app stays the single owner of session, filters and fetched data until the last screen
 * is migrated. React screens READ legacy state and call the legacy apiFetch (which already handles
 * the session header, CSRF token, offline queue and 401 retry); they never write to legacy state
 * directly. To change data, call the API, then legacy.refreshWorkspace().
 */

/** Lifecycle events dispatched on window by state.js. */
export const LEGACY_EVENTS = {
	/** The signed-in workspace opened (detail: { context }). */
	contextReady: 'eemts:context-ready',
	/** Filters or fetched data changed and legacy views re-rendered. */
	dataUpdated: 'eemts:data-updated',
	/** Jurisdiction scope changed (existing legacy event; detail: { scopeType, scopeKey, source }). */
	scopeChanged: 'eemts:scope-changed',
} as const;

/** The subset of the legacy state object that React screens may read. Extend as screens migrate. */
export interface LegacyState {
	context: Record<string, unknown> | null;
	workshops: Array<Record<string, unknown>>;
	implementations: Array<Record<string, unknown>>;
	restocks: Array<Record<string, unknown>>;
	programs: Array<Record<string, unknown>>;
	activeContinent: string;
	activeRegion: string;
	activeNation: string;
	activeYear: string;
	activeProgramId: number | string | null;
	[key: string]: unknown;
}

export interface ApiFetchOptions {
	method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	body?: string;
	headers?: Record<string, string>;
	cache?: RequestCache;
	signal?: AbortSignal;
}

export interface LegacyBridge {
	getState(): LegacyState;
	apiFetch<T = unknown>(path: string, options?: ApiFetchOptions): Promise<T>;
	refreshWorkspace(): Promise<void>;
	renderCurrentViews(): void;
}

export function getLegacy(): LegacyBridge {
	const bridge = window.EEMTS_Legacy;
	if (!bridge) {
		throw new Error('EEMTS legacy bridge is missing: state.min.js must load before eemts-react.min.js.');
	}
	return bridge;
}

/** Authenticated JSON request through the legacy client (same headers, CSRF and retries). */
export function apiFetch<T = unknown>(path: string, options?: ApiFetchOptions): Promise<T> {
	return getLegacy().apiFetch<T>(path, options);
}

/** POST helper: JSON-encodes the body. */
export function apiPost<T = unknown>(path: string, body: unknown): Promise<T> {
	return apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) });
}
