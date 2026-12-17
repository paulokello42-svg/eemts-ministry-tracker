// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthGate } from '../src/auth/AuthGate';
import { bindSignedInMarker } from '../src/auth/mountAuthGate';
import { WelcomeScreen } from '../src/auth/WelcomeScreen';
import { isReturningDevice, shouldShowWelcome, SIGNED_IN_BEFORE_KEY } from '../src/auth/welcome';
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
		expect(deckStage?.getAttribute('translate')).toBe('no');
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
		// The peek card is softly visible behind the dropping deck, then folds away.
		expect(css).toMatch(/@keyframes eemtsWelcomePeekFan \{\n\t\/\*[^\n]*\*\/\n\tfrom \{ opacity: 0\.72;/);
		// view-transition-name sits on the logo itself, never on the full-width brand row.
		expect(css).not.toMatch(/\.eemts-auth-brand \{\n\tview-transition-name/);
		expect(css).toMatch(/\.eemts-welcome-logo-img \{\n\tview-transition-name: eemts-auth-logo;/);
		// The card's CSS entrance applies only in the fallback path.
		const vtCard = css.slice(css.indexOf('.eemts-rx-auth.is-from-welcome .eemts-auth-card {'));
		expect(vtCard.slice(0, vtCard.indexOf('}'))).not.toContain('animation');
		expect(css).toContain('.eemts-rx-auth.is-from-welcome.is-css-entrance .eemts-auth-card {\n\tanimation: eemtsWelcomeCardIn');
		// Zero idle GPU wakeups once settled, no delayed hide on bar status columns, single-screen fit, calm pacing, balanced +3-4px single-line line-1, serene lower editorial anchoring, and non-full-width CTA.
		expect(css).not.toContain('eemtsWelcomeFloat');
		expect(css).not.toContain('eemtsWelcomeStatusIn');
		expect(css).not.toContain('eemtsWelcomeAuraDrift');
		expect(css).toMatch(/\.eemts-welcome \{[^}]*height:\s*100dvh;[^}]*max-height:\s*100dvh;/s);
		expect(css).toMatch(/\.eemts-welcome-deck \{[^}]*animation:\s*eemtsWelcomeDeckDropRise 1800ms/s);
		expect(css).toMatch(/\.eemts-welcome-editorial \{[^}]*margin-block-start:\s*auto;/s);
		expect(css).toMatch(/\.eemts-welcome-line-1 \{[^}]*font-size:\s*clamp\(21px,\s*5\.2vw,\s*35px\);/s);
		expect(css).toMatch(/\.eemts-welcome-line-2 \{[^}]*font-size:\s*clamp\(18px,\s*4\.5vw,\s*31px\);/s);
		expect(css).toMatch(/\.eemts-welcome-cta \{[^}]*width:\s*auto;[^}]*border:\s*1px solid #00246b;/s);
	});
});
