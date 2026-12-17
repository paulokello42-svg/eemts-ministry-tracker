/**
 * Pure welcome-screen helpers (WELCOME_SCREEN_SPEC.md, EEMTS 6.9.3).
 *
 * Tracks whether this browser has ever signed in before (for Get Started vs Sign In),
 * decides whether a sign-in starts on the welcome screen, and shares auth DOM readers
 * between WelcomeScreen, AuthGate, and mountAuthGate.
 */
export const SIGNED_IN_BEFORE_KEY = 'eemts_signed_in_before';

export function isReturningDevice(): boolean {
	try {
		if (localStorage.getItem(SIGNED_IN_BEFORE_KEY) === '1') return true;
		const saved = JSON.parse(localStorage.getItem('eemts_account_configured') || 'null');
		return Boolean(saved && saved.email);
	} catch {
		return false;
	}
}

export function markDeviceSignedIn(): void {
	try {
		localStorage.setItem(SIGNED_IN_BEFORE_KEY, '1');
	} catch {
		// ignore storage quota / private mode errors
	}
}

export function shouldShowWelcome(
	initialStep: string,
	params: URLSearchParams,
	sessionActive?: boolean,
): boolean {
	const hasSession =
		sessionActive ??
		(typeof document !== 'undefined' && document.documentElement.classList.contains('eemts-session-active'));
	if (hasSession) return false;
	if (params.get('eemts_first_setup') || params.get('eemts_pin_reset')) return false;
	return initialStep === 'email' || initialStep === 'pin';
}

export function prefersReducedMotion(): boolean {
	try {
		return Boolean(
			typeof window !== 'undefined' &&
				typeof window.matchMedia === 'function' &&
				window.matchMedia('(prefers-reduced-motion: reduce)').matches,
		);
	} catch {
		return false;
	}
}

export function readCustomAuthLogos(doc: Document): { light: string; dark: string } {
	const img = doc.querySelector<HTMLImageElement>('#eemts-auth-screen .eemts-auth-custom-logo');
	return {
		light: img?.getAttribute('src') || '',
		dark: img?.getAttribute('data-dark-src') || '',
	};
}

export const DEFAULT_LOGIN_LOCALES: Array<{ code: string; label: string }> = [
	{ code: 'en-GB', label: 'English (UK)' },
	{ code: 'en-US', label: 'English (US)' },
	{ code: 'fr-AF', label: 'African French' },
	{ code: 'sw', label: 'Swahili' },
	{ code: 'fr', label: 'French' },
	{ code: 'es', label: 'Spanish' },
	{ code: 'pt', label: 'Portuguese' },
	{ code: 'zh', label: 'Mandarin' },
	{ code: 'ar', label: 'Arabic' },
];

export function readLoginLocales(): Array<{ code: string; label: string }> {
	const sel = (document.getElementById('eemts-login-locale-select') ||
		document.getElementById('eemts-locale-select')) as HTMLSelectElement | null;
	if (!sel || !sel.options.length) return DEFAULT_LOGIN_LOCALES.map((l) => ({ ...l }));
	return Array.from(sel.options).map((o) => ({ code: o.value, label: o.textContent || o.value }));
}
