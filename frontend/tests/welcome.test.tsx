// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthGate } from '../src/auth/AuthGate';
import { bindSignedInMarker } from '../src/auth/mountAuthGate';
import { AuthLanguagePicker, WelcomeScreen } from '../src/auth/WelcomeScreen';
import { DEFAULT_LOGIN_LOCALES, isReturningDevice, readLoginLocales, shouldShowWelcome, SIGNED_IN_BEFORE_KEY } from '../src/auth/welcome';
import { LEGACY_EVENTS } from '../src/legacy';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function stubMatchMedia(reduced: boolean): void {
	Object.defineProperty(window, 'matchMedia', {
		configurable: true,
		writable: true,
		value: vi.fn((query: string) => ({
			matches: query === '(prefers-reduced-motion: reduce)' ? reduced : false,
			media: query,
			onchange: null,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			addListener: vi.fn(),
			removeListener: vi.fn(),
			dispatchEvent: vi.fn(),
		})),
	});
}

describe('Animated Welcome Screen (WELCOME_SCREEN_SPEC.md, EEMTS 6.9.3)', () => {
	const origMatchMedia = window.matchMedia;

	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		document.documentElement.classList.remove('eemts-session-active');
		window.history.replaceState({}, '', '/eemts-portal/');
		stubMatchMedia(false);
		window.EEMTS_UI = makeUi();
		window.EEMTS_CONFIG = {
			version: '6.9.3',
			restUrl: '/wp-json/eemts/v1',
			nonce: 'n',
			orgName: 'Evangelism Explosion International',
			portalTitle: 'EE Ministry Tracking System',
		};
		const { bridge } = makeLegacy();
		bridge.auth = {
			completeSession: vi.fn().mockResolvedValue(undefined),
			routeContext: vi.fn(),
			completeNationSetup: vi.fn(),
			signOut: vi.fn(),
			passkeyRegistrationPayload: vi.fn(),
		};
		window.EEMTS_Legacy = bridge;
		document.body.innerHTML = `
			<div id="eemts-auth-screen">
				<div id="eemts-auth-loader" style="display:none;"></div>
				<div id="eemts-otp-box" style="display:block;"></div>
				<select id="eemts-login-locale-select"><option value="en-US">English (US)</option><option value="ar">Arabic</option></select>
			</div>
		`;
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		vi.restoreAllMocks();
		__resetLegacyStoreForTests();
		document.documentElement.classList.remove('eemts-session-active');
		window.history.replaceState({}, '', '/eemts-portal/');
		Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: origMatchMedia });
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		delete window.EEMTS_CONFIG;
		delete window.EEMTS_I18N;
		document.body.innerHTML = '';
	});

	it('1. shows the welcome screen with Get Started on a signed-out first visit', () => {
		expect(isReturningDevice()).toBe(false);
		expect(shouldShowWelcome('email', new URLSearchParams(''))).toBe(true);

		render(<AuthGate />);
		expect(screen.getByRole('button', { name: /Get Started/ })).toBeTruthy();
		expect(screen.queryByLabelText('Your Email Address')).toBeNull();
	});

	it('2. shows Sign In when eemts_signed_in_before = 1', () => {
		localStorage.setItem(SIGNED_IN_BEFORE_KEY, '1');
		expect(isReturningDevice()).toBe(true);

		render(<AuthGate />);
		expect(screen.getByRole('button', { name: /Sign In/ })).toBeTruthy();
		expect(screen.queryByRole('button', { name: /Get Started/ })).toBeNull();
	});

	it('3. shows Sign In when eemts_account_configured holds an email', () => {
		localStorage.setItem('eemts_account_configured', JSON.stringify({ email: 'leader@eeworks.org' }));
		expect(isReturningDevice()).toBe(true);

		render(<AuthGate />);
		expect(screen.getByRole('button', { name: /Sign In/ })).toBeTruthy();
	});

	it('4. does not show the welcome when html.eemts-session-active is set', () => {
		document.documentElement.classList.add('eemts-session-active');
		expect(shouldShowWelcome('email', new URLSearchParams(''))).toBe(false);

		render(<AuthGate />);
		expect(screen.queryByText(/^Manage your ministry activities/)).toBeNull();
		expect(screen.getByLabelText('Your Email Address')).toBeTruthy();
	});

	it('5. does not show the welcome for ?eemts_first_setup= or ?eemts_pin_reset=', () => {
		expect(shouldShowWelcome('email', new URLSearchParams('eemts_first_setup=tok1'))).toBe(false);
		expect(shouldShowWelcome('setup-pin', new URLSearchParams('eemts_pin_reset=tok2'))).toBe(false);

		window.history.replaceState({}, '', '/eemts-portal/?eemts_pin_reset=reset-tok');
		render(<AuthGate />);
		expect(screen.queryByText(/^Manage your ministry activities/)).toBeNull();
		expect(screen.getByLabelText('Choose 4-Digit PIN *')).toBeTruthy();

		cleanup();
		window.history.replaceState({}, '', '/eemts-portal/?eemts_first_setup=first-tok');
		render(<AuthGate />);
		expect(screen.queryByText(/^Manage your ministry activities/)).toBeNull();
	});

	it('6. replaces the welcome when /bootstrap dispatches nd-wizard or ifw-pending', () => {
		render(<AuthGate />);
		expect(screen.getByText(/^Manage your ministry activities/)).toBeTruthy();

		act(() => {
			window.dispatchEvent(
				new CustomEvent(LEGACY_EVENTS.authState, {
					detail: { mode: 'nd-wizard', context: { name: 'Samuel', ndSetupNation: 'Uganda', ndNations: ['Uganda'] } },
				}),
			);
		});
		expect(screen.queryByText(/^Manage your ministry activities/)).toBeNull();
		expect(screen.getByText('Step 1 of 3')).toBeTruthy();

		cleanup();
		render(<AuthGate />);
		expect(screen.getByText(/^Manage your ministry activities/)).toBeTruthy();

		act(() => {
			window.dispatchEvent(
				new CustomEvent(LEGACY_EVENTS.authState, {
					detail: {
						mode: 'ifw-pending',
						context: { name: 'Ruth', pendingNdInfo: { nation: 'Kenya', ndName: 'Pastor John', ndEmail: 'john@eeworks.org' } },
					},
				}),
			);
		});
		expect(screen.queryByText(/^Manage your ministry activities/)).toBeNull();
		expect(screen.getByText('National Dashboard Setup Pending')).toBeTruthy();
	});

	it('7. pressing Get Started on a first-time device leads to the email step with email focused', async () => {
		render(<AuthGate />);
		fireEvent.click(screen.getByRole('button', { name: /Get Started/ }));

		await waitFor(() => expect(screen.getByLabelText('Your Email Address')).toBeTruthy());
		await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Your Email Address')));
	});

	it('8. pressing Sign In on a remembered-PIN device leads to the pin step with PIN focused', async () => {
		localStorage.setItem(
			'eemts_account_configured',
			JSON.stringify({ email: 'grace@eeworks.org', firstName: 'Grace', hasPin: true }),
		);

		render(<AuthGate />);
		fireEvent.click(screen.getByRole('button', { name: /Sign In/ }));

		await waitFor(() => expect(screen.getByLabelText('4-Digit Login PIN')).toBeTruthy());
		await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('4-Digit Login PIN')));
	});

	it('9. shows the welcome again after sign-out (remount with no session) and after a session timeout', () => {
		localStorage.setItem(SIGNED_IN_BEFORE_KEY, '1');
		const { unmount } = render(<AuthGate />);
		expect(screen.getByRole('button', { name: /Sign In/ })).toBeTruthy();
		unmount();

		// Remount after sign-out (no active session)
		document.documentElement.classList.remove('eemts-session-active');
		const second = render(<AuthGate />);
		expect(screen.getByText(/^Manage your ministry activities/)).toBeTruthy();
		expect(screen.getByRole('button', { name: /Sign In/ })).toBeTruthy();
		second.unmount();

		// Remount after session timeout (notice stored in sessionStorage, no active session)
		sessionStorage.setItem('eemts_signout_notice', 'You were signed out automatically after 30 minutes of inactivity.');
		render(<AuthGate />);
		expect(screen.getByText(/^Manage your ministry activities/)).toBeTruthy();
		expect(screen.getByRole('button', { name: /Sign In/ })).toBeTruthy();
	});

	it('10. going from PIN back to email ("Switch account") does not show the welcome', async () => {
		localStorage.setItem(
			'eemts_account_configured',
			JSON.stringify({ email: 'grace@eeworks.org', firstName: 'Grace', hasPin: true }),
		);

		render(<AuthGate />);
		fireEvent.click(screen.getByRole('button', { name: /Sign In/ }));
		await waitFor(() => expect(screen.getByLabelText('4-Digit Login PIN')).toBeTruthy());

		fireEvent.click(screen.getByRole('button', { name: /Switch account/ }));
		expect(screen.queryByText(/^Manage your ministry activities/)).toBeNull();
		expect(screen.getByLabelText('Your Email Address')).toBeTruthy();
	});

	it('11. eemts:context-ready sets eemts_signed_in_before, and sign-out leaves it in place', () => {
		bindSignedInMarker();
		expect(localStorage.getItem(SIGNED_IN_BEFORE_KEY)).toBeNull();

		act(() => {
			window.dispatchEvent(new CustomEvent(LEGACY_EVENTS.contextReady, { detail: { context: { email: 'leader@eeworks.org' } } }));
		});
		expect(localStorage.getItem(SIGNED_IN_BEFORE_KEY)).toBe('1');
		expect(isReturningDevice()).toBe(true);

		// Simulate sign-out clearing session keys (must never clear eemts_signed_in_before)
		localStorage.removeItem('eemts_last_user_name');
		localStorage.removeItem('eemts_session_expires_at');
		expect(localStorage.getItem(SIGNED_IN_BEFORE_KEY)).toBe('1');
		expect(isReturningDevice()).toBe(true);
	});

	it('12. shows the sign-out notice on the sign-in step after pressing the button, not on the welcome screen', async () => {
		sessionStorage.setItem('eemts_signout_notice', 'Your session expired. Please sign in again.');

		render(<AuthGate />);
		expect(screen.getByText(/^Manage your ministry activities/)).toBeTruthy();
		expect(screen.queryByText('Your session expired. Please sign in again.')).toBeNull();

		fireEvent.click(screen.getByRole('button', { name: /Get Started/ }));
		await waitFor(() => expect(screen.getByLabelText('Your Email Address')).toBeTruthy());
		expect(screen.getByRole('alert').textContent).toContain('Your session expired. Please sign in again.');
	});

	it('13. adds the reduced-motion class under prefers-reduced-motion: reduce', () => {
		stubMatchMedia(true);

		const { container } = render(<AuthGate />);
		const section = container.querySelector('section.eemts-welcome');
		expect(section).not.toBeNull();
		expect(section?.classList.contains('is-reduced-motion')).toBe(true);
	});

	it('14. Enter on the focused button continues, and a key press during entrance skips to the end state', () => {
		const onContinue = vi.fn();
		const { container } = render(<WelcomeScreen returning={false} logoUrl="" onContinue={onContinue} />);

		const section = container.querySelector('section.eemts-welcome')!;
		expect(section.classList.contains('is-skipped')).toBe(false);

		// Key press during entrance jumps to end state immediately
		fireEvent.keyDown(window, { key: 'a' });
		expect(section.classList.contains('is-skipped')).toBe(true);

		// Focused CTA button activates on Enter (native button click on Enter in real browser, verified via focus + keyboard/click)
		const btn = screen.getByRole('button', { name: /Get Started/ });
		btn.focus();
		expect(document.activeElement).toBe(btn);
		fireEvent.keyDown(btn, { key: 'Enter', code: 'Enter' });
		fireEvent.click(btn);
		expect(onContinue).toHaveBeenCalledTimes(1);
	});

	it('15. matches section 4 copy verbatim, puts both headline lines in one <h1> on separate rows, has no underline on EE stories, uses one EE logo with zero AI defaults, and uses the EEMTS primary button', () => {
		const { container } = render(
			<WelcomeScreen returning={false} logoUrl="/assets/icons/ee-logo-light.png" onContinue={vi.fn()} />,
		);

		const section = container.querySelector('section.eemts-welcome')!;
		const h1 = container.querySelector('h1')!;
		expect(section.getAttribute('aria-labelledby')).toBe(h1.id);
		expect(section.getAttribute('role')).toBeNull();
		expect(section.getAttribute('aria-live')).toBeNull();

		// Exact copy checks (two rows inside one h1, no underline on EE stories)
		expect(container.querySelector('.eemts-welcome-eyebrow')).toBeNull();
		expect(screen.queryByText('Welcome to')).toBeNull();
		expect(h1.textContent?.replace(/\s+/g, ' ').trim()).toBe('Evangelism Explosion Ministry Tracking System');
		expect(h1.querySelector('br')).not.toBeNull();
		expect(h1.querySelectorAll('.eemts-welcome-line')).toHaveLength(2);
		expect(container.querySelector('.eemts-welcome-body')?.textContent).toBe(
			'Manage your ministry activities, track progress, and receive coaching on how to gather, build, and share EE stories.',
		);
		expect(container.querySelector('.eemts-welcome-underline')).toBeNull();

		// No About link or replay link
		expect(container.querySelectorAll('a')).toHaveLength(0);
		expect(screen.queryByText(/About/i)).toBeNull();

		// Strictly ONE official EE logo, NO galaxy rings/spheres, and Video 2 3-bar deck ('Training Events', 'Analytics', 'EE Story Coaching')
		expect(container.querySelectorAll('.eemts-welcome-logo')).toHaveLength(1);
		expect(container.querySelectorAll('img')).toHaveLength(1);
		expect(container.querySelector('img')?.getAttribute('src')).toBe('/assets/icons/ee-logo-light.png');
		expect(container.querySelectorAll('.eemts-welcome-orbit')).toHaveLength(0);
		expect(container.querySelectorAll('.eemts-welcome-sphere')).toHaveLength(0);

		const deckStage = container.querySelector('.eemts-welcome-deck-stage');
		expect(deckStage?.getAttribute('aria-hidden')).toBe('true');
		expect(deckStage?.getAttribute('translate')).toBeNull();
		expect(container.querySelectorAll('.eemts-welcome-bar')).toHaveLength(2);
		expect(container.querySelector('.eemts-welcome-accent-bar')).not.toBeNull();
		expect(deckStage?.textContent).toContain('Active');
		expect(deckStage?.textContent).toContain('Training Events');
		expect(deckStage?.textContent).toContain('Live');
		expect(deckStage?.textContent).toContain('Analytics');
		expect(deckStage?.textContent).not.toContain('Guided');
		expect(deckStage?.textContent).toContain('National to global impact');
		expect(deckStage?.textContent).toContain('EE Story Coaching');
		expect(container.querySelectorAll('.eemts-welcome-anim-svg')).toHaveLength(3);
		expect(screen.getByRole('button', { name: /Get Started/ }).classList.contains('eemts-btn-primary')).toBe(true);
	});
	it('16. a press on the button exits straight away without snapping the entrance, while a press elsewhere still skips', () => {
		const onContinue = vi.fn();
		const { container } = render(<WelcomeScreen returning={false} logoUrl="" onContinue={onContinue} />);
		const section = container.querySelector('section.eemts-welcome')!;
		const btn = screen.getByRole('button', { name: /Get Started/ });

		fireEvent.pointerDown(btn);
		fireEvent.keyDown(btn, { key: 'Enter', code: 'Enter' });
		expect(section.classList.contains('is-skipped')).toBe(false);
		fireEvent.click(btn);
		expect(onContinue).toHaveBeenCalledTimes(1);
		expect(section.classList.contains('is-skipped')).toBe(false);

		fireEvent.pointerDown(container.querySelector('.eemts-welcome-body')!);
		expect(section.classList.contains('is-skipped')).toBe(true);
	});

	it('17. without View Transitions the sign-in card gets the CSS entrance', async () => {
		render(<AuthGate />);
		fireEvent.click(screen.getByRole('button', { name: /Get Started/ }));
		await waitFor(() => expect(screen.getByLabelText('Your Email Address')).toBeTruthy());
		const auth = document.querySelector('.eemts-rx-auth')!;
		expect(auth.classList.contains('is-from-welcome')).toBe(true);
		expect(auth.classList.contains('is-css-entrance')).toBe(true);
	});

	it('18. with View Transitions the card is animated once, by the transition only', async () => {
		const vt = vi.fn((cb: () => void) => {
			cb();
			return { finished: Promise.resolve() };
		});
		Object.defineProperty(document, 'startViewTransition', { configurable: true, writable: true, value: vt });
		try {
			render(<AuthGate />);
			fireEvent.click(screen.getByRole('button', { name: /Get Started/ }));
			await waitFor(() => expect(screen.getByLabelText('Your Email Address')).toBeTruthy());
			expect(vt).toHaveBeenCalledTimes(1);
			const auth = document.querySelector('.eemts-rx-auth')!;
			expect(auth.classList.contains('is-from-welcome')).toBe(true);
			expect(auth.classList.contains('is-css-entrance')).toBe(false);
		} finally {
			Reflect.deleteProperty(document, 'startViewTransition');
		}
	});

	it('19. motion CSS: per-leg deck easing, responsive drop, fill-box SVG origins, logo morphs image to image', () => {
		const css = readFileSync(resolve(__dirname, '..', 'src', 'styles.css'), 'utf8').replace(/\r\n/g, '\n');
		const deck = css.slice(css.indexOf('@keyframes eemtsWelcomeDeckDropRise'), css.indexOf('@keyframes eemtsWelcomePeekFan'));
		expect(deck.match(/animation-timing-function/g)).toHaveLength(3);
		expect(deck).toContain('var(--eemts-welcome-drop');
		expect(css).toContain('--eemts-welcome-drop: clamp(72px, 12vh, 124px);');
		expect(css).toMatch(/\.eemts-welcome-chart-bar \{\n\ttransform-box: fill-box;\n\ttransform-origin: 50% 100%;/);
		expect(css).toMatch(/\.eemts-welcome-svg-spark \{\n\ttransform-box: fill-box;\n\ttransform-origin: 50% 50%;/);
		// The peek card is softly visible behind the dropping deck and settles to a whisper-soft resting stack edge (0.42).
		expect(css).toMatch(/@keyframes eemtsWelcomePeekFan\s*\{[\s\S]*?from\s*\{\s*opacity:\s*0\.72;/);
		expect(css).toMatch(/@keyframes eemtsWelcomePeekFan\s*\{[\s\S]*?to\s*\{\s*opacity:\s*0\.42;/);
		// view-transition-name sits on the logo / globe mark itself, never on the full-width brand row or lockup.
		expect(css).not.toMatch(/\.eemts-auth-brand \{\n\tview-transition-name/);
		expect(css).not.toMatch(/\.eemts-auth-logo-lockup \{[^}]*view-transition-name:\s*eemts-auth-logo;/s);
		expect(css).toMatch(/\.eemts-welcome-logo-img \{\n\tview-transition-name: eemts-auth-logo;/);
		expect(css).toMatch(/\.eemts-ee-svg-globe \{[^}]*view-transition-name:\s*eemts-auth-logo;/s);
		// The card's CSS entrance applies only in the fallback path.
		const vtCard = css.slice(css.indexOf('.eemts-rx-auth.is-from-welcome .eemts-auth-card {'));
		expect(vtCard.slice(0, vtCard.indexOf('}'))).not.toContain('animation');
		expect(css).toContain('.eemts-rx-auth.is-from-welcome.is-css-entrance .eemts-auth-card {\n\tanimation: eemtsWelcomeCardIn');
		// Zero idle GPU wakeups once settled, no delayed hide on bar status columns, single-screen fit, calm pacing, container-query headline sizing, unified centered stack, and responsive CTA.
		expect(css).not.toContain('eemtsWelcomeFloat');
		expect(css).not.toContain('eemtsWelcomeStatusIn');
		expect(css).not.toContain('eemtsWelcomeAuraDrift');
		expect(css).toMatch(/\.eemts-welcome \{[^}]*height:\s*100dvh;[^}]*max-height:\s*100dvh;/s);
		expect(css).toMatch(/\.eemts-welcome-deck \{[^}]*animation:\s*eemtsWelcomeDeckDropRise 1800ms/s);
		expect(css).toMatch(/\.eemts-welcome-frame \{[^}]*justify-content:\s*center;/s);
		expect(css).toMatch(/\.eemts-welcome-editorial \{[^}]*container-type:\s*inline-size;/s);
		expect(css).not.toMatch(/\.eemts-welcome-editorial \{[^}]*margin-block-start:\s*auto;/s);
		expect(css).toMatch(/\.eemts-welcome-line-1 \{[^}]*font-size:\s*clamp\([^;]*cqw[^;]*\);/s);
		expect(css).toMatch(/\.eemts-welcome-line-2 \{[^}]*font-size:\s*clamp\([^;]*cqw[^;]*\);/s);
		expect(css).toMatch(/\.eemts-welcome-cta\s*\{[^}]*width:\s*100%;/s);
		expect(css).toMatch(/\.eemts-welcome-cta\s*\{[^}]*border:\s*1px solid #00246b;/s);
		expect(css).toMatch(/@media \(min-width:\s*768px\)[\s\S]*?\.eemts-welcome-cta\s*\{[^}]*width:\s*auto;/s);
	});
});

function fireTouchPointer(
	el: Element,
	type: 'pointerdown' | 'pointerup' | 'pointercancel',
	coords: { pointerId?: number; clientX: number; clientY: number },
): void {
	const ev = new Event(type, { bubbles: true, cancelable: true });
	Object.defineProperties(ev, {
		pointerType: { value: 'touch' },
		pointerId: { value: coords.pointerId ?? 1 },
		clientX: { value: coords.clientX },
		clientY: { value: coords.clientY },
		button: { value: 0 },
	});
	act(() => {
		el.dispatchEvent(ev);
	});
}

describe('Welcome Screen R1–R3 Acceptance & Regression Suite', () => {
	const origMatchMedia = window.matchMedia;
	const BODY_COPY =
		'Manage your ministry activities, track progress, and receive coaching on how to gather, build, and share EE stories.';

	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		document.documentElement.classList.remove('eemts-session-active');
		document.documentElement.removeAttribute('data-eemts-theme');
		document.documentElement.setAttribute('dir', 'ltr');
		document.documentElement.setAttribute('lang', 'en-US');
		window.history.replaceState({}, '', '/eemts-portal/');
		stubMatchMedia(false);
		window.EEMTS_UI = makeUi();
		window.EEMTS_CONFIG = {
			version: '6.9.4',
			restUrl: '/wp-json/eemts/v1',
			nonce: 'n',
			orgName: 'Evangelism Explosion International',
			portalTitle: 'EE Ministry Tracking System',
		};
		const { bridge } = makeLegacy();
		bridge.auth = {
			completeSession: vi.fn().mockResolvedValue(undefined),
			routeContext: vi.fn(),
			completeNationSetup: vi.fn(),
			signOut: vi.fn(),
			passkeyRegistrationPayload: vi.fn(),
		};
		window.EEMTS_Legacy = bridge;
		document.body.innerHTML = '<div id="eemts-auth-screen"></div>';
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		vi.restoreAllMocks();
		__resetLegacyStoreForTests();
		document.documentElement.classList.remove('eemts-session-active');
		document.documentElement.removeAttribute('data-eemts-theme');
		document.documentElement.setAttribute('dir', 'ltr');
		document.documentElement.setAttribute('lang', 'en-US');
		window.history.replaceState({}, '', '/eemts-portal/');
		Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: origMatchMedia });
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		delete window.EEMTS_CONFIG;
		delete window.EEMTS_I18N;
		document.body.innerHTML = '';
	});

	it('R1.2 & R3.1: pre-bootstrap readLoginLocales() returns all 9 locales and AuthLanguagePicker shows 2-letter badge without eemts-icon-circle-btn', () => {
		expect(DEFAULT_LOGIN_LOCALES.map((l) => l.code)).toEqual(['en-GB', 'en-US', 'fr-AF', 'sw', 'fr', 'es', 'pt', 'zh', 'ar']);
		expect(readLoginLocales()).toEqual(DEFAULT_LOGIN_LOCALES);

		const { rerender } = render(<AuthLanguagePicker locale="en-US" onLocaleChange={vi.fn()} variant="welcome" />);
		const trigger = screen.getByRole('button', { name: /Select Language/ });
		expect(trigger.classList.contains('eemts-welcome-lang-btn')).toBe(true);
		expect(trigger.classList.contains('eemts-icon-circle-btn')).toBe(false);
		expect(trigger.querySelector('.eemts-welcome-lang-code')?.textContent).toBe('EN');

		fireEvent.click(trigger);
		const radios = screen.getAllByRole('menuitemradio');
		expect(radios).toHaveLength(9);

		rerender(<AuthLanguagePicker locale="ar" onLocaleChange={vi.fn()} variant="welcome" />);
		expect(trigger.querySelector('.eemts-welcome-lang-code')?.textContent).toBe('AR');

		rerender(<AuthLanguagePicker locale="fr-AF" onLocaleChange={vi.fn()} variant="welcome" />);
		expect(trigger.querySelector('.eemts-welcome-lang-code')?.textContent).toBe('FR');
	});

	it('R1.1: WelcomeScreen invokes requestTranslations (translateDynamic) and renders translated BODY_COPY and Select Language', async () => {
		const cache: Record<string, string> = {};
		const translateDynamic = vi.fn(async (texts: string[]) => {
			for (const t of texts) {
				if (t === BODY_COPY) cache[t] = 'Gérez vos activités ministérielles.';
				if (t === 'Select Language') cache[t] = 'Choisir la langue';
			}
		});
		window.EEMTS_I18N = {
			getLocale: () => 'fr',
			d: (s: string) => cache[s] || s,
			translateDynamic,
		} as unknown as EemtsI18n;

		const { container } = render(<WelcomeScreen returning={false} logoUrl="" onContinue={vi.fn()} />);

		expect(translateDynamic).toHaveBeenCalled();
		const requested = translateDynamic.mock.calls.flatMap((c) => c[0] as string[]);
		expect(requested).toContain(BODY_COPY);
		expect(requested).toContain('Select Language');
		expect(requested).toContain('Get Started');
		expect(requested).toContain('Evangelism Explosion');
		expect(requested).toContain('Ministry Tracking System');

		await waitFor(() => {
			expect(container.querySelector('.eemts-welcome-body')?.textContent).toBe('Gérez vos activités ministérielles.');
			expect(screen.getByRole('button', { name: 'Choisir la langue' })).toBeTruthy();
		});
	});

	it('R1.5: AuthLanguagePicker menu items use menu.itemProps("menuitemradio") roving tabIndex={-1} and arrow navigation', () => {
		render(<AuthLanguagePicker locale="en-US" onLocaleChange={vi.fn()} variant="welcome" />);
		fireEvent.click(screen.getByRole('button', { name: /Select Language/ }));

		const menu = screen.getByRole('menu');
		const radios = screen.getAllByRole('menuitemradio');
		expect(radios).toHaveLength(9);
		for (const item of radios) {
			expect(item.getAttribute('tabindex')).toBe('-1');
		}
		expect(document.activeElement).toBe(radios[0]);

		fireEvent.keyDown(menu, { key: 'ArrowDown' });
		expect(document.activeElement).toBe(radios[1]);
	});

	it('R1.5: removes .is-kb-nav suppression and keeps CTA tabIndex={-1} until 2860ms reveal or immediate skip', () => {
		vi.useFakeTimers();
		const { container } = render(<WelcomeScreen returning={false} logoUrl="" onContinue={vi.fn()} />);
		const section = container.querySelector('section.eemts-welcome')!;
		const cta = screen.getByRole('button', { name: /Get Started/ });

		expect(cta.getAttribute('tabindex')).toBe('-1');

		act(() => {
			vi.advanceTimersByTime(2859);
		});
		expect(cta.getAttribute('tabindex')).toBe('-1');

		act(() => {
			vi.advanceTimersByTime(1);
		});
		expect(cta.hasAttribute('tabindex')).toBe(false);

		// Separate mount: pressing Tab skips immediately, never sets .is-kb-nav, and makes CTA tabbable immediately.
		cleanup();
		const second = render(<WelcomeScreen returning={false} logoUrl="" onContinue={vi.fn()} />);
		const section2 = second.container.querySelector('section.eemts-welcome')!;
		const cta2 = screen.getByRole('button', { name: /Get Started/ });
		expect(cta2.getAttribute('tabindex')).toBe('-1');

		fireEvent.keyDown(window, { key: 'Tab' });
		fireEvent.keyDown(window, { key: 'ArrowDown' });
		expect(section2.classList.contains('is-kb-nav')).toBe(false);
		expect(section2.classList.contains('is-skipped')).toBe(true);
		expect(cta2.hasAttribute('tabindex')).toBe(false);
	});

	it('R2.6: tap-to-skip ignores modifier/shortcut keys and touch drags (>= 10px), while allowing touch taps (< 10px)', () => {
		const { container } = render(<WelcomeScreen returning={false} logoUrl="" onContinue={vi.fn()} />);
		const section = container.querySelector('section.eemts-welcome')!;
		const bodyEl = container.querySelector('.eemts-welcome-body')!;

		for (const modKey of ['Shift', 'Control', 'Alt', 'Meta', 'Escape']) {
			fireEvent.keyDown(window, { key: modKey });
			expect(section.classList.contains('is-skipped'), `Modifier ${modKey} must not skip`).toBe(false);
		}
		fireEvent.keyDown(window, { key: 'c', ctrlKey: true });
		fireEvent.keyDown(window, { key: 'r', metaKey: true });
		fireEvent.keyDown(window, { key: 'f', altKey: true });
		expect(section.classList.contains('is-skipped')).toBe(false);

		// Touch drag >= 10px must NOT skip
		fireTouchPointer(bodyEl, 'pointerdown', { pointerId: 1, clientX: 100, clientY: 100 });
		expect(section.classList.contains('is-skipped')).toBe(false);
		fireTouchPointer(bodyEl, 'pointerup', { pointerId: 1, clientX: 100, clientY: 120 });
		expect(section.classList.contains('is-skipped')).toBe(false);

		// Cancelled touch must reset state
		fireTouchPointer(bodyEl, 'pointerdown', { pointerId: 2, clientX: 100, clientY: 100 });
		fireTouchPointer(bodyEl, 'pointercancel', { pointerId: 2, clientX: 100, clientY: 100 });
		fireTouchPointer(bodyEl, 'pointerup', { pointerId: 2, clientX: 101, clientY: 101 });
		expect(section.classList.contains('is-skipped')).toBe(false);

		// Touch tap < 10px DOES skip
		fireTouchPointer(bodyEl, 'pointerdown', { pointerId: 3, clientX: 100, clientY: 100 });
		fireTouchPointer(bodyEl, 'pointerup', { pointerId: 3, clientX: 104, clientY: 105 });
		expect(section.classList.contains('is-skipped')).toBe(true);
	});

	it('R2.6: guarded CTA auto-focus uses preventScroll: true at 2860ms and aborts when skipped, hidden, or user-focused', () => {
		vi.useFakeTimers();
		const focusSpy = vi.spyOn(HTMLButtonElement.prototype, 'focus');

		// 1. Happy path at 2860ms
		render(<WelcomeScreen returning={false} logoUrl="" onContinue={vi.fn()} />);
		act(() => {
			vi.advanceTimersByTime(2860);
		});
		expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });

		// 2. Skipped cancels auto-focus timer
		focusSpy.mockClear();
		cleanup();
		render(<WelcomeScreen returning={false} logoUrl="" onContinue={vi.fn()} />);
		fireEvent.keyDown(window, { key: 'a' });
		act(() => {
			vi.advanceTimersByTime(2860);
		});
		expect(focusSpy).not.toHaveBeenCalled();

		// 3. document.visibilityState === 'hidden' aborts auto-focus
		focusSpy.mockClear();
		cleanup();
		const origVis = Object.getOwnPropertyDescriptor(document, 'visibilityState');
		Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
		try {
			render(<WelcomeScreen returning={false} logoUrl="" onContinue={vi.fn()} />);
			act(() => {
				vi.advanceTimersByTime(2860);
			});
			expect(focusSpy).not.toHaveBeenCalled();
		} finally {
			if (origVis) Object.defineProperty(document, 'visibilityState', origVis);
			else delete (document as { visibilityState?: DocumentVisibilityState }).visibilityState;
		}

		// 4. Existing user focus on language picker aborts auto-focus
		focusSpy.mockClear();
		cleanup();
		render(<WelcomeScreen returning={false} logoUrl="" onContinue={vi.fn()} />);
		const langBtn = screen.getByRole('button', { name: /Select Language/ });
		langBtn.focus();
		focusSpy.mockClear();
		act(() => {
			vi.advanceTimersByTime(2860);
		});
		expect(focusSpy).not.toHaveBeenCalled();
		expect(document.activeElement).toBe(langBtn);
	});

	it('R2.4: AuthGate aligns exit timer to 400ms, cancels on contextReady, falls back on brokenLogo, and resets enteredFromWelcome', async () => {
		vi.useFakeTimers();

		// 1. 400ms exit timing
		const { container } = render(<AuthGate />);
		fireEvent.click(screen.getByRole('button', { name: /Get Started/ }));
		expect(container.querySelector('section.eemts-welcome.is-exiting')).not.toBeNull();

		act(() => {
			vi.advanceTimersByTime(399);
		});
		expect(screen.queryByLabelText('Your Email Address')).toBeNull();

		act(() => {
			vi.advanceTimersByTime(1);
		});
		expect(screen.getByLabelText('Your Email Address')).toBeTruthy();
		expect(container.querySelector('.eemts-rx-auth.is-from-welcome.is-css-entrance')).not.toBeNull();

		// 2. contextReady cancels pending welcome exit timer
		cleanup();
		const second = render(<AuthGate />);
		fireEvent.click(screen.getByRole('button', { name: /Get Started/ }));
		expect(second.container.querySelector('section.eemts-welcome.is-exiting')).not.toBeNull();
		act(() => {
			window.dispatchEvent(new CustomEvent(LEGACY_EVENTS.contextReady, { detail: { context: { email: 'a@eeworks.org' } } }));
		});
		expect(second.container.querySelector('section.eemts-welcome.is-exiting')).toBeNull();
		act(() => {
			vi.advanceTimersByTime(500);
		});
		expect(screen.queryByLabelText('Your Email Address')).toBeNull();

		// 3. brokenLogo onError fallback + no #79b8ff + CSS var fills/strokes
		cleanup();
		localStorage.clear();
		render(<AuthGate customLogoUrl="/broken-logo.png" />);
		fireEvent.click(screen.getByRole('button', { name: /Get Started/ }));
		act(() => {
			vi.advanceTimersByTime(400);
		});
		const customImg = document.querySelector<HTMLImageElement>('.eemts-auth-custom-logo');
		expect(customImg).not.toBeNull();
		fireEvent.error(customImg!);
		expect(document.querySelector('.eemts-auth-custom-logo')).toBeNull();
		const globe = document.querySelector('svg.eemts-ee-svg-globe');
		expect(globe).not.toBeNull();
		expect(globe?.outerHTML).toContain('var(--ee-blue');
		expect(globe?.outerHTML).toContain('var(--ee-surface');
		expect(globe?.outerHTML.toLowerCase()).not.toContain('#79b8ff');

		// 4. enteredFromWelcome resets on subsequent step switch (PIN -> Switch account -> Email)
		cleanup();
		localStorage.setItem(
			'eemts_account_configured',
			JSON.stringify({ email: 'grace@eeworks.org', firstName: 'Grace', hasPin: true }),
		);
		const fourth = render(<AuthGate />);
		fireEvent.click(screen.getByRole('button', { name: /Sign In/ }));
		act(() => {
			vi.advanceTimersByTime(400);
		});
		expect(screen.getByLabelText('4-Digit Login PIN')).toBeTruthy();
		expect(fourth.container.querySelector('.eemts-rx-auth.is-from-welcome')).not.toBeNull();

		fireEvent.click(screen.getByRole('button', { name: /Switch account/ }));
		expect(screen.getByLabelText('Your Email Address')).toBeTruthy();
		expect(fourth.container.querySelector('.eemts-rx-auth.is-from-welcome')).toBeNull();
	});

	it('R1.3–R3.2: verifies RTL mobile menu, logical transform-origin, container-query long locales, landscape 2-col, dark mode, RTL glint, resting peek, and focus-visible CSS', () => {
		const stylesCss = readFileSync(resolve(__dirname, '..', 'src', 'styles.css'), 'utf8').replace(/\r\n/g, '\n');
		const portalCss = readFileSync(resolve(__dirname, '..', '..', 'eemts-ministry-tracker', 'assets', 'css', 'eemts-portal.css'), 'utf8').replace(/\r\n/g, '\n');

		// R1.3: portal CSS RTL split, safe-area-inset-top, admin-bar separation, flex scroll, no !important on mobile/login top
		expect(portalCss).toContain('html[dir="rtl"] .eemts-lang-menu');
		expect(portalCss).not.toMatch(/html\[dir="rtl"\]\s+\.eemts-clock-menu,\s*html\[dir="rtl"\]\s+\.eemts-notif-menu,\s*html\[dir="rtl"\]\s+\.eemts-user-menu,\s*html\[dir="rtl"\]\s+\.eemts-lang-menu/s);
		expect(portalCss).not.toMatch(/html\[dir="rtl"\]\s+\.eemts-lang-menu\s*\{[^}]*left:\s*0\s*!important/s);
		expect(portalCss).toMatch(/\.eemts-lang-menu\.is-open\s*\{[^}]*display:\s*flex;/s);
		expect(portalCss).toMatch(/\.eemts-lang-menu\.is-open\s*\{[^}]*flex-direction:\s*column;/s);
		expect(portalCss).toMatch(/\.eemts-login-lang-menu[^{]*\{[^}]*top:\s*calc\(70px\s*\+\s*env\(safe-area-inset-top\)\)/s);
		expect(portalCss).not.toMatch(/\.eemts-login-lang-menu[^{]*\{[^}]*top:\s*[^;]*!important/s);
		expect(portalCss).toContain('body.admin-bar.eemts-portal-body .eemts-lang-menu:not(.eemts-login-lang-menu)');
		expect(portalCss).toContain('body.admin-bar.eemts-portal-body .eemts-login-lang-menu');

		// R1.3: logical transform-origin
		expect(stylesCss).toMatch(/\.eemts-portal-body \.eemts-ui-menu\.is-open\s*\{[^}]*transform-origin:\s*top left;/s);
		expect(stylesCss).toMatch(/\.eemts-portal-body \.eemts-ui-menu\.is-end\.is-open\s*\{[^}]*transform-origin:\s*top right;/s);
		expect(stylesCss).toMatch(/html\[dir="rtl"\] \.eemts-portal-body \.eemts-ui-menu\.is-open\s*\{[^}]*transform-origin:\s*top right;/s);
		expect(stylesCss).toMatch(/html\[dir="rtl"\] \.eemts-portal-body \.eemts-ui-menu\.is-end\.is-open\s*\{[^}]*transform-origin:\s*top left;/s);
		expect(stylesCss).toMatch(/\.eemts-portal-body \.eemts-lang-menu\.is-open\s*\{[^}]*transform-origin:\s*top center;/s);

		// R1.4: longer-locale container-query scaling
		for (const loc of ['es', 'pt', 'sw', 'fr', 'fr-AF']) {
			expect(stylesCss).toContain(`html[lang="${loc}"]`);
		}
		expect(stylesCss).toMatch(/@container\s*\(min-width:\s*440px\)/);

		// R1.5: no .is-kb-nav, no outline: none !important on welcome CTA :focus-visible
		expect(stylesCss).not.toContain('.is-kb-nav');
		expect(stylesCss).not.toMatch(/\.eemts-welcome-cta:focus-visible\s*\{[^}]*outline:\s*none/s);
		expect(stylesCss).toMatch(/\.eemts-welcome-cta:focus-visible[^{]*\{[^}]*outline:\s*2px solid/s);

		// R2.1 & R2.2: tall-desktop centered stack, admin-bar offset, landscape 2-column layout
		expect(stylesCss).toContain('body.admin-bar.eemts-portal-body .eemts-welcome');
		expect(stylesCss).toMatch(/@media \(max-height:\s*500px\) and \(min-width:\s*520px\)[\s\S]*?\.eemts-welcome-frame\s*\{[^}]*display:\s*grid;/s);
		expect(stylesCss).toMatch(/@media \(max-height:\s*500px\) and \(min-width:\s*520px\)[\s\S]*?\.eemts-welcome-frame\s*\{[^}]*grid-template-columns:/s);

		// R2.3: resting body opacity 1 + text-wrap: pretty
		expect(stylesCss).toMatch(/\.eemts-welcome-body\s*\{[^}]*opacity:\s*1;/s);
		expect(stylesCss).toMatch(/\.eemts-welcome-body\s*\{[^}]*text-wrap:\s*pretty;/s);
		expect(stylesCss).not.toMatch(/\.is-skipped \.eemts-welcome-body[^}]*opacity:\s*0\.78/s);

		// R2.5: dark mode borderless CTA, dark active/hover lang item, pre-mount dark background, zero #79b8ff
		expect(stylesCss).toMatch(/html\[data-eemts-theme="dark"\][^{]*\.eemts-welcome-cta[^{]*\{[^}]*border-color:\s*transparent/s);
		expect(portalCss).not.toMatch(/html\[data-eemts-theme="dark"\]\s*\.eemts-auth-viewport\s*\{[^}]*background:[^;]*!important/s);
		expect(portalCss).toContain('html[data-eemts-theme="dark"] .eemts-notif-item.is-active-lang');
		expect(portalCss).toContain('html[data-eemts-theme="dark"] .eemts-notif-item:hover');
		expect(portalCss.toLowerCase()).not.toContain('#79b8ff');

		// R2.7: RTL glint sweep
		expect(stylesCss).toContain('@keyframes eemtsWelcomeGlintRtl');
		expect(stylesCss).toMatch(/html\[dir="rtl"\] \.eemts-portal-body \.eemts-welcome \.eemts-welcome-accent-bar::after\s*\{[^}]*animation-name:\s*eemtsWelcomeGlintRtl;/s);

		// R3.1 & R3.2: 680px topbar alignment, 38-40px logo, and resting peek opacity 0.42 in skipped/reduced-motion too
		expect(stylesCss).toMatch(/\.eemts-welcome-topbar\s*\{[^}]*max-width:\s*680px;/s);
		expect(stylesCss).toMatch(/\.eemts-welcome-logo-img\s*\{[^}]*height:\s*40px;/s);
		expect(stylesCss).toMatch(/\.is-skipped \.eemts-welcome-peek[\s\S]*?opacity:\s*0\.42/s);
		expect(stylesCss).toMatch(/html\[data-eemts-theme="dark"\]\s+\.eemts-portal-body\s+\.eemts-welcome\s+\.eemts-welcome-logo\s*\{[^}]*color:\s*var\(--ee-text,\s*#f1f5f9\)/s);
		expect(stylesCss).toMatch(/\.eemts-portal-body\s+\.eemts-welcome\s+\.eemts-welcome-bar\.is-bar-1\s*\{[^}]*z-index:\s*3;/s);
		expect(stylesCss).toMatch(/@keyframes eemtsWelcomeBar2Fan[\s\S]*?clip-path:\s*inset\(0 0 100% 0\)/s);
		expect(stylesCss).toMatch(/\.eemts-welcome-bar\.is-bar-2\s*\{[^}]*1050ms both;/s);
	});

	it('R1.5 regression: pressing Tab from the language picker during entrance still skips and makes CTA tabbable', () => {
		vi.useFakeTimers();
		const { container } = render(<WelcomeScreen returning={false} logoUrl="" onContinue={vi.fn()} />);
		const section = container.querySelector('section.eemts-welcome')!;
		const langBtn = screen.getByRole('button', { name: /Select Language/ });
		const cta = screen.getByRole('button', { name: /Get Started/ });

		// Open and close language picker with Escape so focus rests on the trigger inside langRef before 2860ms
		fireEvent.click(langBtn);
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(document.activeElement).toBe(langBtn);
		expect(section.classList.contains('is-skipped')).toBe(false);
		expect(cta.getAttribute('tabindex')).toBe('-1');

		// Pressing Tab from the language picker must still skip the entrance so Tab can land on the CTA
		fireEvent.keyDown(langBtn, { key: 'Tab' });
		expect(section.classList.contains('is-skipped')).toBe(true);
		expect(cta.hasAttribute('tabindex')).toBe(false);
	});

	it('R2: verifies EEI brand blue wash tokens in eemts-portal.css & BRAND_TOKENS.md, var(--ee-welcome-bg) in styles.css, and aura-free WelcomeScreen DOM', () => {
		const portalCss = readFileSync(
			resolve(__dirname, '..', '..', 'eemts-ministry-tracker', 'assets', 'css', 'eemts-portal.css'),
			'utf8',
		).replace(/\r\n/g, '\n');
		const brandTokensMd = readFileSync(resolve(__dirname, '..', '..', 'BRAND_TOKENS.md'), 'utf8').replace(/\r\n/g, '\n');
		const stylesCss = readFileSync(resolve(__dirname, '..', 'src', 'styles.css'), 'utf8').replace(/\r\n/g, '\n');

		const rootBlock = portalCss.match(/:root\s*\{[^}]*\}/)?.[0] ?? '';
		const darkBlock = portalCss.match(/html\[data-eemts-theme="dark"\]\s*\{[^}]*\}/)?.[0] ?? '';
		expect(rootBlock).not.toBe('');
		expect(darkBlock).not.toBe('');

		const washStops = [
			['--ee-welcome-wash-top', '#ffffff', '#0b1120'],
			['--ee-welcome-wash-mid', '#f3f7fd', '#0f1a33'],
			['--ee-welcome-wash-low', '#ebf0f9', '#142447'],
			['--ee-welcome-wash-bottom', '#d6e2f5', '#1a2f5c'],
			['--ee-welcome-wash-glow', '#b7cbed', '#254482'],
		] as const;

		for (const [token, lightHex, darkHex] of washStops) {
			expect(rootBlock).toMatch(new RegExp(`${token}:\\s*${lightHex};`));
			expect(darkBlock).toMatch(new RegExp(`${token}:\\s*${darkHex};`));
			expect(brandTokensMd).toMatch(new RegExp(`\`${token}\`[^\\n]*\`${lightHex}\`[^\\n]*\`${darkHex}\``));
		}
		expect(brandTokensMd).toContain('`--ee-welcome-bg`');

		expect(rootBlock).toContain(
			'--ee-welcome-bg: radial-gradient(ellipse 95% 30% at 50% 100%, rgba(183, 203, 237, 0.58) 0%, rgba(183, 203, 237, 0) 66%), linear-gradient(180deg, var(--ee-welcome-wash-top) 0%, var(--ee-welcome-wash-top) 54%, var(--ee-welcome-wash-mid) 72%, var(--ee-welcome-wash-low) 86%, var(--ee-welcome-wash-bottom) 100%);',
		);
		expect(darkBlock).toContain(
			'--ee-welcome-bg: radial-gradient(ellipse 95% 30% at 50% 100%, rgba(88, 150, 255, 0.24) 0%, rgba(88, 150, 255, 0) 68%), linear-gradient(180deg, var(--ee-welcome-wash-top) 0%, var(--ee-welcome-wash-top) 54%, var(--ee-welcome-wash-mid) 72%, var(--ee-welcome-wash-low) 86%, var(--ee-welcome-wash-bottom) 100%);',
		);

		// Pre-mount #eemts-auth-screen and mounted .eemts-welcome (light & dark) both paint via var(--ee-welcome-bg, ...)
		const expectedBgSelectors = [
			/html:not\(\.eemts-session-active\)\s+\.eemts-portal-body\s+#eemts-auth-screen:not\(:has\(\.eemts-rx-auth\)\):not\(:has\(\.eemts-auth-recovery\)\)\s*\{[^}]*background:\s*var\(--ee-welcome-bg,/s,
			/html\[data-eemts-theme="dark"\]:not\(\.eemts-session-active\)\s+\.eemts-portal-body\s+#eemts-auth-screen:not\(:has\(\.eemts-rx-auth\)\):not\(:has\(\.eemts-auth-recovery\)\)\s*\{[^}]*background:\s*var\(--ee-welcome-bg,/s,
			/(?:^|\n)\.eemts-portal-body\s+\.eemts-welcome\s*\{[^}]*background:\s*var\(--ee-welcome-bg,/s,
			/html\[data-eemts-theme="dark"\]\s+\.eemts-portal-body\s+\.eemts-welcome\s*\{[^}]*background:\s*var\(--ee-welcome-bg,/s,
		];
		for (const pattern of expectedBgSelectors) {
			expect(stylesCss).toMatch(pattern);
		}

		// Obsolete upper aura & deck-stage radial rules removed; dark .eemts-auth-viewport stays free of !important override
		expect(stylesCss).not.toContain('.eemts-welcome-aura');
		expect(stylesCss).not.toContain('.eemts-welcome-bg');
		expect(stylesCss).not.toContain('@keyframes eemtsWelcomeAuraIn');
		expect(stylesCss).not.toContain('.eemts-welcome-deck-stage::before');
		expect(stylesCss).not.toMatch(/html\[data-eemts-theme="dark"\]\s+\.eemts-auth-viewport\s*\{[^}]*!important/s);

		// WelcomeScreen DOM no longer renders .eemts-welcome-bg / .eemts-welcome-aura wrappers
		const { container } = render(<WelcomeScreen returning={false} logoUrl="" onContinue={vi.fn()} />);
		expect(container.querySelector('section.eemts-welcome')).not.toBeNull();
		expect(container.querySelectorAll('.eemts-welcome-bg')).toHaveLength(0);
		expect(container.querySelectorAll('.eemts-welcome-aura')).toHaveLength(0);
	});

	it('skips programmatic CTA focus on coarse-pointer touch screens unless keyboard navigation occurred', () => {
		vi.useFakeTimers();
		window.matchMedia = vi.fn().mockImplementation((query: string) => ({
			matches: query === '(pointer: coarse)',
			media: query,
			onchange: null,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			addListener: vi.fn(),
			removeListener: vi.fn(),
			dispatchEvent: vi.fn(),
		}));

		render(<WelcomeScreen returning={false} logoUrl="" onContinue={vi.fn()} />);
		const cta = screen.getByRole('button', { name: /Get Started/ });
		expect(document.activeElement).not.toBe(cta);

		act(() => {
			vi.advanceTimersByTime(2880);
		});
		expect(cta.hasAttribute('tabindex')).toBe(false);
		expect(document.activeElement).not.toBe(cta);
	});
});
