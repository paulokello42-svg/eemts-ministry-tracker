/**
 * Lightweight lazy mount shell for AuthGate (#eemts-auth-screen).
 *
 * Returning authenticated leaders (`html.eemts-session-active`) never download the ~50 KB
 * `auth-gate.min.js` chunk unless they sign out or the server routes them into ND setup / IFW pending.
 * Logged-out visitors fetch and mount `AuthGate` immediately.
 */
import { Component, lazy, StrictMode, Suspense, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LEGACY_EVENTS } from '../legacy';
import { OWNED_CLASS, ROOT_ATTR } from '../mount';
import { maybeAutoRecover, RecoveryPanel } from '../ui/Recovery';

const LazyAuthGate = lazy(() => import('./AuthGate').then((m) => ({ default: m.AuthGate })));

const SIGNED_IN_BEFORE_KEY = 'eemts_signed_in_before';
let signedInListenerBound = false;

/**
 * Registers the single eemts:context-ready listener that marks this device as having
 * signed in before (WELCOME_SCREEN_SPEC.md §5). Safe to call more than once.
 */
export function bindSignedInMarker(): void {
	if (signedInListenerBound || typeof window === 'undefined') return;
	signedInListenerBound = true;
	window.addEventListener(LEGACY_EVENTS.contextReady, () => {
		try {
			localStorage.setItem(SIGNED_IN_BEFORE_KEY, '1');
		} catch {
			// ignore storage quota / private mode errors
		}
	});
}

function readCustomAuthLogos(doc: Document): { light: string; dark: string } {
	const img = doc.querySelector<HTMLImageElement>('#eemts-auth-screen .eemts-auth-custom-logo');
	return {
		light: img?.getAttribute('src') || '',
		dark: img?.getAttribute('data-dark-src') || '',
	};
}

function isAuthScreenActive(screenEl: HTMLElement): boolean {
	if (!document.documentElement.classList.contains('eemts-session-active')) return true;
	return screenEl.style.display !== 'none';
}

function AuthGateDeferredHost({
	screenEl,
	customLogoUrl,
	customDarkLogoUrl,
}: {
	screenEl: HTMLElement;
	customLogoUrl: string;
	customDarkLogoUrl: string;
}) {
	const [shouldLoad, setShouldLoad] = useState<boolean>(() => isAuthScreenActive(screenEl));

	useEffect(() => {
		if (shouldLoad) return;
		const activate = () => {
			if (isAuthScreenActive(screenEl)) setShouldLoad(true);
		};
		const onAuthEvent = () => setShouldLoad(true);
		const htmlObs = new MutationObserver(activate);
		const elObs = new MutationObserver(activate);
		htmlObs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
		elObs.observe(screenEl, { attributes: true, attributeFilter: ['style', 'class'] });
		window.addEventListener(LEGACY_EVENTS.authState, onAuthEvent);
		return () => {
			htmlObs.disconnect();
			elObs.disconnect();
			window.removeEventListener(LEGACY_EVENTS.authState, onAuthEvent);
		};
	}, [screenEl, shouldLoad]);

	if (!shouldLoad) return null;
	return (
		<Suspense fallback={null}>
			<LazyAuthGate customLogoUrl={customLogoUrl} customDarkLogoUrl={customDarkLogoUrl} />
		</Suspense>
	);
}

class AuthShellBoundary extends Component<{ hostEl: HTMLElement; children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };
	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}
	override componentDidCatch(error: Error, info: ErrorInfo): void {
		// No legacy sign-in exists any more: show a recovery card, never an empty screen.
		console.error('[EEMTS React] AuthGate failed; showing the recovery card.', error, info.componentStack);
		maybeAutoRecover(error);
	}
	override render(): ReactNode {
		return this.state.failed ? (
			<div className="eemts-auth-recovery tw-mx-auto tw-my-8 tw-max-w-md tw-px-4">
				<RecoveryPanel title="Sign-in could not load" />
			</div>
		) : (
			this.props.children
		);
	}
}

export function mountAuthGateLazy(doc: Document = document): Root | null {
	bindSignedInMarker();
	const screenEl = doc.getElementById('eemts-auth-screen');
	if (!screenEl) return null;
	const logos = readCustomAuthLogos(doc);
	let host = screenEl.querySelector<HTMLElement>(`:scope > [${ROOT_ATTR}="auth-gate"]`);
	if (!host) {
		host = doc.createElement('div');
		host.setAttribute(ROOT_ATTR, 'auth-gate');
		host.className = 'tw-contents';
		screenEl.prepend(host);
	}
	screenEl.classList.add(OWNED_CLASS);
	const root = createRoot(host);
	root.render(
		<StrictMode>
			<AuthShellBoundary hostEl={screenEl}>
				<AuthGateDeferredHost screenEl={screenEl} customLogoUrl={logos.light} customDarkLogoUrl={logos.dark} />
			</AuthShellBoundary>
		</StrictMode>,
	);
	return root;
}
