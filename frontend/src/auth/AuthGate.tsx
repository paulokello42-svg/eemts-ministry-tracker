/**
 * React Sign-In, Onboarding, 2FA, Passkey & National Director Setup Gate (#eemts-auth-screen).
 * 0 Bootstrap classes; 0 Bootstrap JS; strict BRAND_TOKENS.md & CLAUDE.md §4 security compliance.
 * Delegates session-token absorption, HttpOnly cookie bootstrap, and workspace entry to state.js
 * via window.EEMTS_Legacy.auth so zero security/session logic is duplicated.
 */
import {
	Component,
	StrictMode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ErrorInfo,
	type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { Icon } from '../components/Icon';
import { tr, useLocaleVersion } from '../i18n';
import { apiFetch, apiPost, getLegacy, LEGACY_EVENTS } from '../legacy';
import { OWNED_CLASS, ROOT_ATTR } from '../mount';
import { formatAuthTitle, setDocumentTitle } from '../runtime/titleSync';
import { maybeAutoRecover, RecoveryPanel } from '../ui/Recovery';
import { Button } from '../ui';
import { NdSetupWizard } from './NdSetupWizard';
import { AuthLanguagePicker, WelcomeScreen } from './WelcomeScreen';
import { isReturningDevice, prefersReducedMotion, readCustomAuthLogos, shouldShowWelcome } from './welcome';

type AuthStep =
	| 'welcome'
	| 'loading'
	| 'email'
	| 'welcome-sent'
	| 'pin'
	| 'setup-pin'
	| 'setup-2fa'
	| 'totp'
	| 'nd-wizard'
	| 'ifw-pending';

interface SavedAccount {
	email?: string;
	firstName?: string;
	hasPin?: boolean;
	hasPasskey?: boolean;
}

/**
 * Shows the sign-in viewport and hides the portal chrome. Storing a session token adds
 * html.eemts-session-active, which hides #eemts-auth-screen, so steps that run after a token
 * exists (2FA set-up, ND wizard, IFW notice) call this to stay visible.
 */
function showAuthViewport(): void {
	document.documentElement.classList.remove('eemts-session-active');
	const authEl = document.getElementById('eemts-auth-screen');
	if (authEl) authEl.style.display = '';
	['eemts-top-navbar', 'eemts-workspace', 'eemts-portal-footer', 'eemts-mobile-bottom-nav'].forEach((id) => {
		const el = document.getElementById(id);
		if (el) el.style.display = 'none';
	});
}

interface AuthErrorLike extends Error {
	securityAlert?: boolean;
	pinSetupToken?: string;
}

function readSavedAccount(): SavedAccount | null {
	try {
		return JSON.parse(localStorage.getItem('eemts_account_configured') || 'null') as SavedAccount | null;
	} catch {
		return null;
	}
}

function rememberAccount(ctxObj: Record<string, unknown>, extra: { hasPasskey?: boolean } = {}): void {
	try {
		const email = String(ctxObj.email || '').toLowerCase().trim();
		if (!email) return;
		const parts = String(ctxObj.name || '').trim().split(/\s+/);
		localStorage.setItem(
			'eemts_account_configured',
			JSON.stringify({
				email,
				firstName: parts[0] || '',
				hasPin: true,
				hasPasskey: Boolean(extra.hasPasskey || localStorage.getItem('eemts_passkey_cred_id')),
			}),
		);
	} catch {
		// ignore storage quota errors
	}
}

function b64UrlToBytes(b64u: string): Uint8Array {
	const pad = '='.repeat((4 - (b64u.length % 4)) % 4);
	const b64 = (b64u + pad).replace(/-/g, '+').replace(/_/g, '/');
	return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function bytesToB64Url(buf: ArrayBuffer): string {
	return btoa(String.fromCharCode(...new Uint8Array(buf)))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');
}

function triggerHaptic(kind: string): void {
	const h = window.EEMTS_UI?.haptic as ((k: string) => void) | undefined;
	if (typeof h === 'function') h(kind);
}

export function AuthGate({ customLogoUrl = '', customDarkLogoUrl = '' }: { customLogoUrl?: string; customDarkLogoUrl?: string }) {
	useLocaleVersion();
	const [isDarkTheme, setIsDarkTheme] = useState(() => document.documentElement.getAttribute('data-eemts-theme') === 'dark');
	useEffect(() => {
		const obs = new MutationObserver(() => {
			setIsDarkTheme(document.documentElement.getAttribute('data-eemts-theme') === 'dark');
		});
		obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-eemts-theme'] });
		return () => obs.disconnect();
	}, []);
	const activeAuthLogoUrl = isDarkTheme && customDarkLogoUrl ? customDarkLogoUrl : customLogoUrl;
	const [brokenLogo, setBrokenLogo] = useState('');
	const initialParams = useMemo(() => new URLSearchParams(window.location.search), []);
	const urlFirstSetupTok = initialParams.get('eemts_first_setup') || '';
	const urlResetTok = initialParams.get('eemts_pin_reset') || '';
	const urlParamEmail = initialParams.get('email') || '';

	const savedAcct = useMemo(() => readSavedAccount(), []);
	const hasRememberedPin = Boolean(!urlFirstSetupTok && !urlResetTok && savedAcct?.email && savedAcct?.hasPin);
	const returningDevice = useMemo(() => isReturningDevice(), []);

	const initialAuthStep = useMemo<Exclude<AuthStep, 'welcome'>>(() => {
		if (urlResetTok) return 'setup-pin';
		if (hasRememberedPin) return 'pin';
		// 0ms decoupled: if already ready or no server session hint, show email immediately; loader if first-setup token verifying
		if (urlFirstSetupTok) return 'loading';
		if (!document.documentElement.classList.contains('eemts-session-active')) return 'email';
		const legacyLoader = document.getElementById('eemts-auth-loader');
		const legacyOtp = document.getElementById('eemts-otp-box');
		if (legacyOtp && legacyOtp.style.display === 'block') return 'email';
		if (legacyLoader && legacyLoader.style.display === 'none') return 'email';
		return 'loading';
	}, [urlResetTok, hasRememberedPin, urlFirstSetupTok]);

	const welcomeTargetRef = useRef<Exclude<AuthStep, 'welcome'>>(initialAuthStep);
	const [step, setStep] = useState<AuthStep>(() =>
		shouldShowWelcome(initialAuthStep, initialParams) ? 'welcome' : initialAuthStep,
	);
	const [welcomeExiting, setWelcomeExiting] = useState(false);
	// 'vt': the View Transition animates the card; 'css': fallback CSS entrance (no View Transitions).
	const [enteredFromWelcome, setEnteredFromWelcome] = useState<'' | 'vt' | 'css'>('');
	const welcomeExitTimerRef = useRef<number | null>(null);

	const [email, setEmail] = useState<string>(() => {
		if (urlParamEmail) return decodeURIComponent(urlParamEmail);
		if (hasRememberedPin && savedAcct?.email) return savedAcct.email;
		return '';
	});
	const [emailFieldErr, setEmailFieldErr] = useState('');
	const [greetingMode, setGreetingMode] = useState<'initial' | 'returning' | 'first'>(() =>
		hasRememberedPin ? 'returning' : 'initial',
	);
	const [greetingFirstName, setGreetingFirstName] = useState<string>(() =>
		hasRememberedPin ? String(savedAcct?.firstName || '') : '',
	);

	// Step inputs & tokens
	const [pin, setPin] = useState('');
	const [showPin, setShowPin] = useState(false);
	const [newPin, setNewPin] = useState('');
	const [confirmPin, setConfirmPin] = useState('');
	const [showNewPin, setShowNewPin] = useState(false);
	const [wantBio, setWantBio] = useState(false);
	const [want2fa, setWant2fa] = useState(false);
	const [pinSetupBanner, setPinSetupBanner] = useState(() =>
		urlResetTok
			? 'Enter and confirm your new 4-digit Login PIN below.'
			: 'Create a 4-digit Login PIN for fast, secure sign-in on future visits.',
	);
	const [pinSetupToken, setPinSetupToken] = useState('');
	const [pinResetToken, setPinResetToken] = useState(urlResetTok);

	// TOTP login
	const [totpToken, setTotpToken] = useState('');
	const [totpCode, setTotpCode] = useState('');
	const [totpBackupMode, setTotpBackupMode] = useState(false);
	const [totpSeconds, setTotpSeconds] = useState(900);

	// Inline 2FA setup
	const [onboard2faSecret, setOnboard2faSecret] = useState('');
	const [onboard2faQrSvg, setOnboard2faQrSvg] = useState('');
	const [onboard2faCode, setOnboard2faCode] = useState('');
	const [onboard2faBackups, setOnboard2faBackups] = useState<string[]>([]);
	const [pendingCtx, setPendingCtx] = useState<Record<string, unknown> | null>(null);
	// 6.9.5: set when the account's role requires 2FA and it has none yet. The session can then only
	// enrol the Authenticator App; pendingRes is replayed through completeSession once enrolment is done.
	const [mfaRequired, setMfaRequired] = useState(false);
	const [pendingRes, setPendingRes] = useState<Record<string, unknown> | null>(null);
	const [pendingPasskey, setPendingPasskey] = useState(false);

	// ND Wizard / IFW pending context
	const [gateContext, setGateContext] = useState<Record<string, unknown> | null>(null);
	const [recheckingIfw, setRecheckingIfw] = useState(false);

	// Capabilities & UI state
	const [biometricSupported, setBiometricSupported] = useState(false);
	const [serverPasskeyIds, setServerPasskeyIds] = useState<string[]>([]);
	const [busy, setBusy] = useState(false);
	const [resendCooldown, setResendCooldown] = useState(0);
	const [errorMsg, setErrorMsg] = useState('');
	const [securityAlertMsg, setSecurityAlertMsg] = useState('');
	const [locale, setLocale] = useState<string>(() => window.EEMTS_I18N?.getLocale?.() || 'en-US');

	useEffect(() => {
		if (!document.documentElement.classList.contains('eemts-session-active') || step === 'setup-2fa' || step === 'nd-wizard' || step === 'ifw-pending') {
			setDocumentTitle(formatAuthTitle(step));
		}
	}, [step]);

	const pinInputRef = useRef<HTMLInputElement>(null);
	const newPinRef = useRef<HTMLInputElement>(null);
	const confirmPinRef = useRef<HTMLInputElement>(null);
	const totpInputRef = useRef<HTMLInputElement>(null);
	const emailInputRef = useRef<HTMLInputElement>(null);
	const totpAutoRef = useRef<number | null>(null);
	const googleBtnRef = useRef<HTMLDivElement>(null);
	const [googleBtnReady, setGoogleBtnReady] = useState(false);
	const [refTick, setRefTick] = useState(0);
	void refTick;

	const clearAlerts = useCallback(() => {
		setErrorMsg('');
		setSecurityAlertMsg('');
		setEmailFieldErr('');
	}, []);

	const reportError = useCallback((msg: string, isSecurity = false) => {
		if (!msg) {
			setErrorMsg('');
			setSecurityAlertMsg('');
			return;
		}
		triggerHaptic('danger');
		if (isSecurity) {
			setErrorMsg('');
			setSecurityAlertMsg(msg);
		} else {
			setSecurityAlertMsg('');
			setErrorMsg(msg);
		}
	}, []);

	const consumeSignoutNotice = useCallback(() => {
		try {
			const notice = sessionStorage.getItem('eemts_signout_notice');
			if (notice) {
				sessionStorage.removeItem('eemts_signout_notice');
				setErrorMsg(notice);
			}
		} catch {
			// ignore
		}
	}, []);

	// Sign-out notice: never display on the welcome screen, never lose it before the sign-in step
	useEffect(() => {
		if (step === 'welcome') return;
		consumeSignoutNotice();
	}, [step, consumeSignoutNotice]);

	const cancelWelcomeExit = useCallback(() => {
		if (welcomeExitTimerRef.current !== null) {
			window.clearTimeout(welcomeExitTimerRef.current);
			welcomeExitTimerRef.current = null;
		}
		setWelcomeExiting(false);
	}, []);

	// Clean up any pending welcome exit timer on unmount
	useEffect(() => {
		return () => {
			if (welcomeExitTimerRef.current !== null) {
				window.clearTimeout(welcomeExitTimerRef.current);
				welcomeExitTimerRef.current = null;
			}
		};
	}, []);

	// Detect platform authenticator (Fingerprint / Face ID)
	useEffect(() => {
		if (window.PublicKeyCredential && typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
			PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
				.then((avail) => setBiometricSupported(Boolean(avail)))
				.catch(() => {});
		}
	}, []);

	// Verify First-Time Setup link if present in URL
	useEffect(() => {
		if (!urlFirstSetupTok) return;
		apiPost<Record<string, unknown>>('/auth/first-setup/verify', { token: urlFirstSetupTok })
			.then((fsRes) => {
				setPinSetupToken(String(fsRes.pinSetupToken || ''));
				if (fsRes.email || urlParamEmail) {
					setEmail(String(fsRes.email || decodeURIComponent(urlParamEmail)));
				}
				setGreetingMode('first');
				setGreetingFirstName(String(fsRes.firstName || ''));
				setPinSetupBanner('Email verified! Create your 4-digit Login PIN below (plus optional Fingerprint/Face ID or 2FA).');
				window.history.replaceState({}, document.title, window.location.pathname);
				setEnteredFromWelcome('');
				setStep('setup-pin');
				window.setTimeout(() => newPinRef.current?.focus(), 40);
			})
			.catch((err) => {
				window.history.replaceState({}, document.title, window.location.pathname);
				reportError(err instanceof Error ? err.message : 'First-Time Setup link expired. Enter your email below to receive a fresh link.');
				setEnteredFromWelcome('');
				setStep('email');
			});
	}, [urlFirstSetupTok, urlParamEmail, reportError]);

	// Listen to state.js auth lifecycle events (bootstrap ready, ND wizard, IFW pending, boot error)
	useEffect(() => {
		const onAuthState = (ev: Event) => {
			const detail = (ev as CustomEvent<{ mode?: string; context?: Record<string, unknown>; message?: string }>).detail || {};
			if (detail.mode === 'nd-wizard' && detail.context) {
				cancelWelcomeExit();
				setEnteredFromWelcome('');
				showAuthViewport();
				setGateContext(detail.context);
				setStep('nd-wizard');
			} else if (detail.mode === 'ifw-pending' && detail.context) {
				cancelWelcomeExit();
				setEnteredFromWelcome('');
				showAuthViewport();
				setGateContext(detail.context);
				setStep('ifw-pending');
			} else if (detail.mode === 'error') {
				cancelWelcomeExit();
				setEnteredFromWelcome('');
				setStep('email');
				if (detail.message) reportError(detail.message);
			} else if (detail.mode === 'ready') {
				setStep((cur) => (cur === 'loading' ? (hasRememberedPin ? 'pin' : 'email') : cur));
			}
		};
		const onTrans = () => setLocale(window.EEMTS_I18N?.getLocale?.() || 'en-US');
		const onContextReady = () => {
			cancelWelcomeExit();
			setEnteredFromWelcome('');
			setRefTick((t) => t + 1);
		};
		const onRef = () => setRefTick((t) => t + 1);
		window.addEventListener(LEGACY_EVENTS.authState, onAuthState);
		window.addEventListener(LEGACY_EVENTS.translationsUpdated, onTrans);
		window.addEventListener(LEGACY_EVENTS.contextReady, onContextReady);
		window.addEventListener(LEGACY_EVENTS.dataUpdated, onRef);
		return () => {
			window.removeEventListener(LEGACY_EVENTS.authState, onAuthState);
			window.removeEventListener(LEGACY_EVENTS.translationsUpdated, onTrans);
			window.removeEventListener(LEGACY_EVENTS.contextReady, onContextReady);
			window.removeEventListener(LEGACY_EVENTS.dataUpdated, onRef);
		};
	}, [cancelWelcomeExit, hasRememberedPin, reportError]);

	// 6s boot watchdog parity with portal-shell.php: never stay stuck on loading skeleton
	useEffect(() => {
		if (step !== 'loading') return;
		const id = window.setTimeout(() => {
			setStep((cur) => (cur === 'loading' ? (hasRememberedPin ? 'pin' : 'email') : cur));
		}, 6000);
		return () => window.clearTimeout(id);
	}, [step, hasRememberedPin]);

	// TOTP 15-minute countdown timer
	useEffect(() => {
		if (step !== 'totp') return;
		setTotpSeconds(900);
		const id = window.setInterval(() => {
			setTotpSeconds((s) => (s > 0 ? s - 1 : 0));
		}, 1000);
		return () => window.clearInterval(id);
	}, [step]);

	// Resend welcome link cooldown timer
	useEffect(() => {
		if (resendCooldown <= 0) return;
		const id = window.setInterval(() => {
			setResendCooldown((s) => (s > 0 ? s - 1 : 0));
		}, 1000);
		return () => window.clearInterval(id);
	}, [resendCooldown]);

	const handleWelcomeContinue = useCallback(() => {
		if (welcomeExiting) return;
		const target = welcomeTargetRef.current;
		const focusTarget = () => {
			window.setTimeout(() => {
				if (target === 'pin') pinInputRef.current?.focus({ preventScroll: true });
				else if (target === 'email') emailInputRef.current?.focus({ preventScroll: true });
			}, 0);
		};
		const reduced = prefersReducedMotion();
		const docWithVT = document as Document & {
			startViewTransition?: (cb: () => void) => { finished?: Promise<void> };
		};
		if (!reduced && typeof docWithVT.startViewTransition === 'function') {
			const vt = docWithVT.startViewTransition(() => {
				flushSync(() => {
					consumeSignoutNotice();
					setEnteredFromWelcome('vt');
					setStep(target);
				});
			});
			if (vt?.finished && typeof vt.finished.finally === 'function') {
				void vt.finished.catch(() => {}).finally(focusTarget);
			} else {
				focusTarget();
			}
			return;
		}
		setWelcomeExiting(true);
		const exitMs = reduced ? 150 : 400;
		welcomeExitTimerRef.current = window.setTimeout(() => {
			welcomeExitTimerRef.current = null;
			setWelcomeExiting(false);
			consumeSignoutNotice();
			setEnteredFromWelcome('css');
			setStep(target);
			focusTarget();
		}, exitMs);
	}, [welcomeExiting, consumeSignoutNotice]);

	const hasLocalPasskey = (() => {
		try {
			return Boolean(localStorage.getItem('eemts_passkey_cred_id'));
		} catch {
			return false;
		}
	})();
	const showBiometricBtn = biometricSupported && (hasLocalPasskey || serverPasskeyIds.length > 0);

	// Handlers
	const handleEmailContinue = async () => {
		clearAlerts();
		const clean = email.trim();
		if (!clean || !clean.includes('@')) {
			setEmailFieldErr('Please enter a valid registered ministry email address.');
			emailInputRef.current?.focus();
			return;
		}
		setBusy(true);
		try {
			const res = await apiPost<Record<string, unknown>>('/auth/login/initiate', { email: clean });
			setGreetingMode(res.isFirstAccess ? 'first' : 'returning');
			setGreetingFirstName(String(res.firstName || ''));
			setEnteredFromWelcome('');
			if (res.authStep === 'pin') {
				setPin('');
				setStep('pin');
				window.setTimeout(() => pinInputRef.current?.focus(), 40);
			} else {
				setStep('welcome-sent');
			}
		} catch (err) {
			const e = err as AuthErrorLike;
			reportError(e.message || 'Unable to verify email.', Boolean(e.securityAlert));
		} finally {
			setBusy(false);
		}
	};

	const handleResendWelcome = async () => {
		clearAlerts();
		const clean = email.trim();
		if (!clean || resendCooldown > 0) return;
		setBusy(true);
		try {
			await apiPost('/auth/login/initiate', { email: clean });
			window.EEMTS_UI?.toast('A fresh First-Time Setup Link is on its way to your registered email.', 'success');
			setResendCooldown(30);
		} catch (err) {
			reportError(err instanceof Error ? err.message : 'Unable to resend link.');
		} finally {
			setBusy(false);
		}
	};

	const startTotpChallenge = useCallback((res: Record<string, unknown>) => {
		setEnteredFromWelcome('');
		setTotpToken(String(res.totpToken || ''));
		setTotpCode('');
		setTotpBackupMode(false);
		setStep('totp');
		window.setTimeout(() => totpInputRef.current?.focus(), 40);
	}, []);

	/** Opens the inline Authenticator App enrolment step. Returns false if set-up could not start. */
	const startOnboard2fa = useCallback(async (ctxObj: Record<string, unknown> | null): Promise<boolean> => {
		try {
			const setupRes = await apiPost<{ secret?: string; otpauthUri?: string }>('/auth/totp/setup', {});
			setOnboard2faSecret(String(setupRes.secret || ''));
			const renderQr = window.EEMTS_UI?.renderQrCodeSvg as ((uri: string, size: number) => string) | undefined;
			setOnboard2faQrSvg(setupRes.otpauthUri && typeof renderQr === 'function' ? renderQr(setupRes.otpauthUri, 164) : '');
			setOnboard2faCode('');
			setOnboard2faBackups([]);
			setPendingCtx(ctxObj);
			setEnteredFromWelcome('');
			setStep('setup-2fa');
			showAuthViewport();
			return true;
		} catch {
			return false;
		}
	}, []);

	/**
	 * Handles a session-issuing response that says the role requires 2FA but none is set up yet.
	 * Returns true when it took over the flow.
	 */
	const beginRequiredEnrolment = useCallback(
		async (res: Record<string, unknown>): Promise<boolean> => {
			if (!res.mfaEnrolmentRequired) return false;
			const ctxObj = (res.context as Record<string, unknown> | undefined) || null;
			setMfaRequired(true);
			setPendingRes(res);
			// Keep the session token, but do not route into the portal: it stays closed until enrolment.
			await getLegacy().auth?.completeSession(res, { skipRoute: true });
			showAuthViewport();
			if (!(await startOnboard2fa(ctxObj))) {
				reportError('Your role requires two-step verification, but set-up could not start. Please sign in again.');
				setEnteredFromWelcome('');
				setStep('pin');
			}
			return true;
		},
		[reportError, startOnboard2fa],
	);

	const handleVerifyPin = useCallback(
		async (pinOverride?: string) => {
			clearAlerts();
			const cleanEmail = email.trim();
			const cleanPin = (pinOverride ?? pin).trim();
			if (cleanPin.length !== 4) {
				reportError('Please enter your 4-digit Login PIN.');
				return;
			}
			setBusy(true);
			try {
				const res = await apiPost<Record<string, unknown>>('/auth/pin/verify', { email: cleanEmail, pin: cleanPin });
				if (res.requiresTotp) {
					startTotpChallenge(res);
					return;
				}
				triggerHaptic('success');
				if (res.context && typeof res.context === 'object') {
					rememberAccount(res.context as Record<string, unknown>);
				}
				if (await beginRequiredEnrolment(res)) return;
				await getLegacy().auth?.completeSession(res);
			} catch (err) {
				reportError(err instanceof Error ? err.message : 'Invalid PIN.');
			} finally {
				setBusy(false);
			}
		},
		[beginRequiredEnrolment, clearAlerts, email, pin, reportError, startTotpChallenge],
	);

	const handleForgotPin = async () => {
		clearAlerts();
		const clean = email.trim();
		if (!clean) return;
		try {
			const res = await apiPost<Record<string, unknown>>('/auth/pin/forgot', { email: clean });
			window.EEMTS_UI?.toast(
				String(res.message || 'If this email is registered in EEMTS, a PIN reset link is on its way.'),
				'success',
			);
		} catch (err) {
			reportError(err instanceof Error ? err.message : 'Unable to send reset link.');
		}
	};

	const handleVerifyTotp = useCallback(
		async (codeOverride?: string) => {
			clearAlerts();
			const code = (codeOverride ?? totpCode).trim();
			if (!code) {
				reportError('Please enter your 6-digit Authenticator code or backup code.');
				return;
			}
			setBusy(true);
			try {
				const res = await apiPost<Record<string, unknown>>('/auth/totp/verify', { totpToken, code });
				setTotpToken('');
				triggerHaptic('success');
				if (res.context && typeof res.context === 'object') {
					rememberAccount(res.context as Record<string, unknown>);
				}
				await getLegacy().auth?.completeSession(res);
			} catch (err) {
				reportError(err instanceof Error ? err.message : 'Invalid authenticator code.');
			} finally {
				setBusy(false);
			}
		},
		[clearAlerts, totpCode, totpToken, reportError],
	);

	const handleBiometricLogin = async () => {
		clearAlerts();
		const localCred = localStorage.getItem('eemts_passkey_cred_id') || '';
		const cleanEmail = email.trim();
		if (!navigator.credentials) {
			reportError('Fingerprint / Face ID is not available on this browser. Sign in with your 4-digit PIN.');
			return;
		}
		setBusy(true);
		try {
			const chRes = await apiPost<{ challenge: string; allowCredentialIds?: string[] }>('/auth/passkey/challenge', {
				email: cleanEmail,
			});
			const srvIds = Array.isArray(chRes.allowCredentialIds) ? chRes.allowCredentialIds : [];
			setServerPasskeyIds(srvIds);
			const candidates = Array.from(new Set([localCred, ...srvIds].filter(Boolean)));
			if (!candidates.length) {
				reportError('No Fingerprint / Face ID passkey is registered on this device yet. Sign in with your 4-digit PIN first.');
				return;
			}
			const allowCredentials = candidates.map((cid) => ({
				id: Uint8Array.from(atob(cid), (c) => c.charCodeAt(0)),
				type: 'public-key' as const,
			}));
			const assertion = (await navigator.credentials.get({
				publicKey: {
					challenge: b64UrlToBytes(chRes.challenge) as unknown as BufferSource,
					allowCredentials,
					userVerification: 'required',
					timeout: 45000,
				},
			})) as PublicKeyCredential | null;
			if (!assertion) throw new Error('Biometric prompt was cancelled.');
			const resp = assertion.response as AuthenticatorAssertionResponse;
			const matchedCredB64 = btoa(String.fromCharCode(...new Uint8Array(assertion.rawId)));
			localStorage.setItem('eemts_passkey_cred_id', matchedCredB64);
			const res = await apiPost<Record<string, unknown>>('/auth/passkey/verify', {
				credentialId: matchedCredB64,
				clientDataJSON: bytesToB64Url(resp.clientDataJSON),
				authenticatorData: bytesToB64Url(resp.authenticatorData),
				signature: bytesToB64Url(resp.signature),
				email: cleanEmail,
			});
			if (res.requiresTotp) {
				setEnteredFromWelcome('');
				setTotpToken(String(res.totpToken || ''));
				if (res.discrepancyNote) reportError(String(res.discrepancyNote));
				setTotpCode('');
				setTotpBackupMode(false);
				setStep('totp');
				window.setTimeout(() => totpInputRef.current?.focus(), 40);
				return;
			}
			triggerHaptic('success');
			if (res.context && typeof res.context === 'object') {
				rememberAccount(res.context as Record<string, unknown>, { hasPasskey: true });
			}
			await getLegacy().auth?.completeSession(res);
		} catch (err) {
			reportError(err instanceof Error ? err.message : 'Fingerprint / Face ID verification cancelled or failed.');
		} finally {
			setBusy(false);
		}
	};

	const handleGoogleCredential = useCallback(
		async (response: { credential?: string }) => {
			if (!response?.credential) {
				reportError('No Google Workspace credential was returned.');
				return;
			}
			clearAlerts();
			setBusy(true);
			try {
				const res = await apiPost<Record<string, unknown>>('/auth/google', { idToken: response.credential });
				if (res.email) setEmail(String(res.email));
				setGreetingMode(res.requiresPinSetup ? 'first' : 'returning');
				setGreetingFirstName(String(res.firstName || ''));
				setEnteredFromWelcome('');
				if (res.requiresPinSetup) {
					setPinSetupToken(String(res.pinSetupToken || ''));
					setStep('setup-pin');
					window.setTimeout(() => newPinRef.current?.focus(), 40);
				} else {
					setPin('');
					setStep('pin');
					window.setTimeout(() => pinInputRef.current?.focus(), 40);
				}
			} catch (err) {
				reportError(err instanceof Error ? err.message : 'Google Workspace sign-in failed.');
			} finally {
				setBusy(false);
			}
		},
		[clearAlerts, reportError],
	);

	const ensureGsiLoaded = useCallback((onReady: () => void, onFail: (msg: string) => void) => {
		type GoogleGsi = {
			accounts?: {
				id?: {
					initialize: (o: Record<string, unknown>) => void;
					prompt: (cb?: (n: { isNotDisplayed?: () => boolean; isSkippedMoment?: () => boolean }) => void) => void;
					renderButton?: (el: HTMLElement, opts: Record<string, unknown>) => void;
				};
			};
		};
		const getGsi = () => (window as unknown as { google?: GoogleGsi }).google?.accounts?.id;
		if (getGsi()) {
			onReady();
			return () => {};
		}
		let script = document.querySelector<HTMLScriptElement>(
			'script[data-eemts-gsi="1"], script[src="https://accounts.google.com/gsi/client"]',
		);
		let created = false;
		if (!script) {
			script = document.createElement('script');
			script.src = 'https://accounts.google.com/gsi/client';
			script.async = true;
			script.setAttribute('data-eemts-gsi', '1');
			created = true;
		}
		const handleLoad = () => {
			if (getGsi()) onReady();
			else onFail('Google Sign-In did not initialize. Please enter your @eeworks.org email above.');
		};
		const handleError = () => {
			onFail('Unable to reach Google Sign-In. Check your connection or sign in with your email and PIN.');
		};
		script.addEventListener('load', handleLoad, { once: true });
		script.addEventListener('error', handleError, { once: true });
		if (created) document.head.appendChild(script);
		return () => {
			script?.removeEventListener('load', handleLoad);
			script?.removeEventListener('error', handleError);
		};
	}, []);

	const googleClientId = String(window.EEMTS_CONFIG?.googleWorkspaceClientId || '').trim();

	useEffect(() => {
		if (step !== 'email' || !googleClientId) {
			setGoogleBtnReady(false);
			return undefined;
		}
		let active = true;
		const cleanupGsi = ensureGsiLoaded(
			() => {
				if (!active) return;
				const gsi = (
					window as unknown as {
						google?: {
							accounts?: {
								id?: {
									initialize: (o: Record<string, unknown>) => void;
									renderButton?: (el: HTMLElement, opts: Record<string, unknown>) => void;
								};
							};
						};
					}
				).google?.accounts?.id;
				if (!gsi) return;
				gsi.initialize({
					client_id: googleClientId,
					hd: 'eeworks.org',
					ux_mode: 'popup',
					use_fedcm_for_prompt: true,
					callback: (r: { credential?: string }) => void handleGoogleCredential(r),
				});
				if (googleBtnRef.current && typeof gsi.renderButton === 'function') {
					googleBtnRef.current.innerHTML = '';
					gsi.renderButton(googleBtnRef.current, {
						type: 'standard',
						theme: isDarkTheme ? 'filled_black' : 'outline',
						size: 'large',
						text: 'continue_with',
						shape: 'rectangular',
						width: Math.min(340, Math.max(240, googleBtnRef.current.clientWidth || 320)),
					});
					setGoogleBtnReady(true);
				}
			},
			() => {
				if (active) setGoogleBtnReady(false);
			},
		);
		return () => {
			active = false;
			cleanupGsi();
		};
	}, [step, googleClientId, isDarkTheme, ensureGsiLoaded, handleGoogleCredential]);

	const handleGoogleSso = () => {
		clearAlerts();
		if (!googleClientId) return;
		ensureGsiLoaded(
			() => {
				const gsi = (
					window as unknown as {
						google?: {
							accounts?: {
								id?: {
									initialize: (o: Record<string, unknown>) => void;
									prompt: (cb?: (n: { isNotDisplayed?: () => boolean; isSkippedMoment?: () => boolean }) => void) => void;
								};
							};
						};
					}
				).google?.accounts?.id;
				if (!gsi) return;
				gsi.initialize({
					client_id: googleClientId,
					hd: 'eeworks.org',
					ux_mode: 'popup',
					use_fedcm_for_prompt: true,
					callback: (r: { credential?: string }) => void handleGoogleCredential(r),
				});
				gsi.prompt((notification) => {
					if (notification?.isNotDisplayed?.() || notification?.isSkippedMoment?.()) {
						reportError('Google Sign-In prompt could not be shown here. Enter your @eeworks.org email above to sign in with PIN.');
					}
				});
			},
			(msg) => {
				reportError(msg);
			},
		);
	};

	const handleSavePin = async () => {
		clearAlerts();
		const p1 = newPin.replace(/\D/g, '');
		const p2 = confirmPin.replace(/\D/g, '');
		if (p1.length !== 4 || p1 !== p2) {
			reportError('Please enter and confirm the exact same 4-digit Login PIN.');
			return;
		}
		setBusy(true);
		try {
			let res: Record<string, unknown>;
			if (pinResetToken) {
				res = await apiPost<Record<string, unknown>>('/auth/pin/reset-complete', { token: pinResetToken, pin: p1 });
				setPinResetToken('');
				window.history.replaceState({}, document.title, window.location.pathname);
			} else {
				res = await apiPost<Record<string, unknown>>('/auth/pin/setup', { pin: p1, pinSetupToken: pinSetupToken });
				setPinSetupToken('');
			}
			// An emailed PIN reset never skips an Authenticator App that is already turned on.
			if (res.requiresTotp) {
				startTotpChallenge(res);
				return;
			}
			const ctxObj = (res.context as Record<string, unknown> | undefined) || getLegacy().getState().context;
			if (ctxObj) {
				rememberAccount(ctxObj);
			}
			if (res.mfaEnrolmentRequired) {
				// Passkey registration stays closed until the required 2FA is enrolled; it runs right after.
				setPendingPasskey(Boolean(wantBio && biometricSupported && ctxObj?.email));
				await beginRequiredEnrolment(res);
				return;
			}
			// Absorb token & reference data first; defer routeContext if enrolling 2FA
			await getLegacy().auth?.completeSession(res, { skipRoute: want2fa });

			if (wantBio && biometricSupported && ctxObj?.email) {
				await registerDevicePasskey(String(ctxObj.email));
			}

			if (want2fa && ctxObj) {
				if (await startOnboard2fa(ctxObj)) return;
				getLegacy().auth?.routeContext(ctxObj);
			}
		} catch (err) {
			const e = err as AuthErrorLike;
			if (e.pinSetupToken) setPinSetupToken(e.pinSetupToken);
			reportError(e.message || 'Unable to save PIN.');
		} finally {
			setBusy(false);
		}
	};

	/** Optional Fingerprint / Face ID registration on this device; a failure never blocks sign-in. */
	const registerDevicePasskey = async (emailAddr: string) => {
		if (!navigator.credentials) return;
		try {
			const cleanEm = emailAddr.trim();
			const chRes = await apiPost<{ challenge: string }>('/auth/passkey/challenge', { email: cleanEm });
			const cred = (await navigator.credentials.create({
				publicKey: {
					challenge: b64UrlToBytes(chRes.challenge) as unknown as BufferSource,
					rp: { name: window.EEMTS_CONFIG?.portalTitle || 'EEMTS' },
					user: { id: new TextEncoder().encode(cleanEm), name: cleanEm, displayName: cleanEm },
					pubKeyCredParams: [
						{ alg: -7, type: 'public-key' },
						{ alg: -257, type: 'public-key' },
					],
					authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
					timeout: 45000,
				},
			})) as PublicKeyCredential | null;
			const regPayload = cred ? getLegacy().auth?.passkeyRegistrationPayload(cred, navigator.platform || 'Fingerprint / Face ID') : null;
			if (regPayload) {
				await apiPost('/auth/passkey/register', regPayload);
				if (regPayload.credentialId) localStorage.setItem('eemts_passkey_cred_id', String(regPayload.credentialId));
			}
		} catch {
			// optional biometric failure should not block sign-in
		}
	};

	/** Leaves the inline 2FA step for the portal. After a required enrolment the session is now full. */
	const handleFinishOnboard2fa = async () => {
		if (mfaRequired && pendingRes) {
			setBusy(true);
			try {
				const ctxEmail = String((pendingRes.context as Record<string, unknown> | undefined)?.email || '');
				if (pendingPasskey && ctxEmail) await registerDevicePasskey(ctxEmail);
				setMfaRequired(false);
				setPendingPasskey(false);
				const res = pendingRes;
				setPendingRes(null);
				// Replaying the sign-in response reloads the portal data (now allowed) and routes in.
				await getLegacy().auth?.completeSession(res);
			} finally {
				setBusy(false);
			}
			return;
		}
		if (pendingCtx) getLegacy().auth?.routeContext(pendingCtx);
	};

	const handleVerifyOnboard2fa = async (codeOverride?: string) => {
		clearAlerts();
		const code = (codeOverride ?? onboard2faCode).trim();
		if (code.length < 6) {
			reportError('Please enter the 6-digit verification code from your Authenticator App.');
			return;
		}
		setBusy(true);
		try {
			const enRes = await apiPost<{ backupCodes?: string[] }>('/auth/totp/enable', { code });
			setOnboard2faBackups(Array.isArray(enRes.backupCodes) ? enRes.backupCodes : []);
		} catch (err) {
			reportError(err instanceof Error ? err.message : 'Invalid 6-digit code from your Authenticator App.');
		} finally {
			setBusy(false);
		}
	};

	const handleRecheckIfw = async () => {
		setRecheckingIfw(true);
		try {
			const fresh = (await apiFetch('/bootstrap', { cache: 'no-store' })) as {
				authenticated?: boolean;
				context?: Record<string, unknown>;
			};
			if (fresh?.authenticated && fresh.context) {
				if (!fresh.context.blockedByPendingNdSetup) {
					getLegacy().auth?.routeContext(fresh.context);
					return;
				}
				window.EEMTS_UI?.toast('National setup is still pending. Please check again shortly.', 'warning');
			}
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : 'Unable to check status.', 'danger');
		} finally {
			setRecheckingIfw(false);
		}
	};

	// Dynamic header copy
	const { headingText, subText } = (() => {
		if (step === 'nd-wizard' && gateContext) {
			const fName = String(gateContext.name || '').trim().split(/\s+/)[0] || '';
			const ndNats = Array.isArray(gateContext.ndNations) ? (gateContext.ndNations as string[]) : [];
			const nat = String(gateContext.ndSetupNation || ndNats[0] || 'your nation');
			return {
				headingText: fName ? `${tr('Welcome')}, ${fName}!` : tr('National Director Setup'),
				subText: `${tr('Configure')} ${nat} ${tr('in 3 quick steps before opening your national dashboard.')}`,
			};
		}
		if (step === 'ifw-pending' && gateContext) {
			const fName = String(gateContext.name || '').trim().split(/\s+/)[0] || '';
			return {
				headingText: fName ? `${tr('Hello')}, ${fName}` : tr('Dashboard Setup Pending'),
				subText: tr('Access to the national dashboard will open once initial national setup is completed.'),
			};
		}
		if (step === 'totp') {
			return {
				headingText: tr('Two-Factor Verification'),
				subText: tr('Enter the 6-digit code from your Authenticator App or a backup recovery code.'),
			};
		}
		if (step === 'setup-2fa') {
			return {
				headingText: tr('Set Up Two-Factor Security'),
				subText: tr('Scan the QR code with your Authenticator App to secure your account.'),
			};
		}
		if (step === 'setup-pin') {
			return {
				headingText: greetingFirstName ? `${tr('Welcome')}, ${greetingFirstName}!` : tr('Set Your Login PIN'),
				subText: tr('Choose a 4-digit Login PIN to secure your account.'),
			};
		}
		if (step === 'welcome-sent') {
			return {
				headingText: greetingFirstName ? `${tr('Welcome')}, ${greetingFirstName}!` : tr('Check Your Email'),
				subText: tr('Open your Welcome Email setup link to continue.'),
			};
		}
		if (greetingMode === 'returning' && greetingFirstName) {
			return {
				headingText: `${tr('Welcome back')}, ${greetingFirstName}!`,
				subText: tr('Enter your 4-digit Login PIN to continue'),
			};
		}
		if (greetingMode === 'first' && greetingFirstName) {
			return {
				headingText: `${tr('Welcome')}, ${greetingFirstName}!`,
				subText: tr('Complete your quick first-time account setup'),
			};
		}
		return {
			headingText: tr('Welcome to EEMTS'),
			subText: tr('Authorized Access Only') || tr('Sign in with your registered ministry email'),
		};
	})();

	const orgName = window.EEMTS_CONFIG?.orgName || 'Evangelism Explosion International';
	const portalTitle = window.EEMTS_CONFIG?.portalTitle || 'EE Ministry Tracking System';
	const version = window.EEMTS_CONFIG?.version || '';
	const hasGoogleSso = Boolean(window.EEMTS_CONFIG?.googleWorkspaceClientId);
	const totpLabel =
		totpSeconds > 0
			? `${String(Math.floor(totpSeconds / 60)).padStart(2, '0')}:${String(totpSeconds % 60).padStart(2, '0')}`
			: tr('Expired');

	const legacyState = getLegacy().getState();
	const allPrograms =
		Array.isArray(legacyState.allPrograms) && legacyState.allPrograms.length
			? legacyState.allPrograms
			: legacyState.programs || [];

	if (step === 'welcome') {
		return (
			<WelcomeScreen
				returning={returningDevice}
				logoUrl={activeAuthLogoUrl}
				onContinue={handleWelcomeContinue}
				exiting={welcomeExiting}
			/>
		);
	}

	const pendingInfo = (gateContext?.pendingNdInfo ?? {}) as Record<string, unknown>;
	const pendingNation = String(pendingInfo.nation || 'your nation');
	const pendingNdName = String(pendingInfo.ndName || 'your National Director');
	const pendingNdEmail = String(pendingInfo.ndEmail || '');

	return (
		<div className={`eemts-rx-auth tw-flex tw-flex-col tw-flex-1 tw-w-full${enteredFromWelcome ? ' is-from-welcome' : ''}${enteredFromWelcome === 'css' ? ' is-css-entrance' : ''}`}>
			{/* Top-Right Language Switcher */}
			<div className="eemts-auth-topbar">
				<AuthLanguagePicker locale={locale} onLocaleChange={setLocale} />
			</div>

			{/* Centered Auth Card */}
			<div className="eemts-auth-center">
				<div className={`eemts-auth-card${step === 'nd-wizard' ? ' is-wizard-wide' : ''}`}>
					<div className="eemts-auth-glow">
						<div className="eemts-auth-brand">
							{activeAuthLogoUrl && brokenLogo !== activeAuthLogoUrl ? (
								<img
									src={activeAuthLogoUrl}
									alt={orgName}
									className="eemts-auth-custom-logo"
									onError={() => setBrokenLogo(activeAuthLogoUrl)}
								/>
							) : (
								<div className="eemts-auth-logo-lockup">
									<svg viewBox="0 0 100 100" width="42" height="42" className="eemts-ee-svg-globe" role="img" aria-label="EEI World Fish">
										<circle cx="50" cy="50" r="44" fill="none" stroke="var(--ee-blue, #003595)" strokeWidth="5.5" />
										<ellipse cx="50" cy="50" rx="22" ry="44" fill="none" stroke="var(--ee-blue, #003595)" strokeWidth="4" />
										<line x1="6" y1="50" x2="94" y2="50" stroke="var(--ee-blue, #003595)" strokeWidth="4" />
										<path d="M14 28 Q50 38 86 28" fill="none" stroke="var(--ee-blue, #003595)" strokeWidth="4" />
										<path d="M14 72 Q50 62 86 72" fill="none" stroke="var(--ee-blue, #003595)" strokeWidth="4" />
										<path d="M22 68 C35 45, 58 30, 82 26 C72 48, 52 63, 22 68 Z" fill="var(--ee-surface, #ffffff)" stroke="var(--ee-blue, #003595)" strokeWidth="5.5" />
										<path d="M16 62 L27 66 L20 77" fill="none" stroke="var(--ee-blue, #003595)" strokeWidth="4.5" strokeLinecap="round" />
									</svg>
									<span className="eemts-auth-brand-text">EEMTS</span>
								</div>
							)}
						</div>
						<h1 className="eemts-auth-heading" translate="no">{headingText}</h1>
						<p className="eemts-auth-sub">{subText}</p>
					</div>

					<div className="eemts-auth-body">
						{/* Loading Skeleton */}
						{step === 'loading' && (
							<div className="tw-py-2" aria-live="polite" aria-busy="true">
								<div className="eemts-skel tw-mb-2" style={{ width: '45%', height: 12 }} />
								<div className="eemts-skel tw-mb-3 tw-rounded-eemts-pill" style={{ width: '100%', height: 44 }} />
								<div className="eemts-skel tw-rounded-eemts-pill" style={{ width: '100%', height: 44 }} />
								<p className="tw-mt-3 tw-mb-0 tw-text-center eemts-ui-small tw-text-eemts-muted-text tw-font-medium">
									{tr('Verifying Identity...') || tr('Preparing App Shell...')}
								</p>
							</div>
						)}

						{/* Step 1: Email Entry */}
						{step === 'email' && (
							<form
								noValidate
								onSubmit={(e) => {
									e.preventDefault();
									void handleEmailContinue();
								}}
							>
								<label htmlFor="rx-auth-email" className="eemts-field-label">
									{tr('Your Email Address')}
								</label>
								<input
									ref={emailInputRef}
									id="rx-auth-email"
									type="email"
									name="eemts_login_email"
									className={`eemts-input ${emailFieldErr ? 'tw-mb-1' : 'tw-mb-3'}`}
									placeholder="leader@eeworks.org"
									autoComplete="email"
									autoCapitalize="none"
									spellCheck={false}
									aria-invalid={Boolean(emailFieldErr) || undefined}
									value={email}
									onChange={(e) => {
										setEmail(e.target.value);
										if (emailFieldErr) setEmailFieldErr('');
									}}
								/>
								{emailFieldErr && (
									<div className="eemts-rx-danger-text eemts-ui-small tw-mb-3" role="alert">
										{tr(emailFieldErr)}
									</div>
								)}
								<button type="submit" className="eemts-auth-submit" disabled={busy}>
									{busy ? tr('Checking...') : tr('Continue')}
								</button>

								{showBiometricBtn && (
									<Button variant="outline" className="tw-w-full tw-mt-2" disabled={busy} onClick={handleBiometricLogin}>
										<Icon name="fingerprint" className="eemts-icon-sm eemts-text-blue" />
										<span>{tr('Sign in with Fingerprint / Face ID')}</span>
									</Button>
								)}

								{hasGoogleSso && (
									<div className="tw-mt-2">
										<div ref={googleBtnRef} className={googleBtnReady ? 'tw-flex tw-justify-center' : 'eemts-hidden'} />
										{!googleBtnReady && (
											<Button variant="outline" className="tw-w-full" disabled={busy} onClick={handleGoogleSso}>
												<Icon name="globe" className="eemts-icon-sm eemts-text-blue" />
												<span>{tr('Continue with Google Workspace (@eeworks.org)')}</span>
											</Button>
										)}
									</div>
								)}

								<p className="eemts-auth-hint tw-mb-0 tw-mt-3">
									<Icon name="shieldCheck" className="eemts-icon-xs tw-me-1" />{' '}
									{tr('First-time leaders onboard via their Welcome Email setup link')}
								</p>
							</form>
						)}

						{/* Step 1B: First-Time Setup Link Sent */}
						{step === 'welcome-sent' && (
							<div>
								<div className="eemts-otp-banner tw-mb-3">
									{tr('We sent your First-Time Setup Link to your registered email. Open the link in your inbox to create your 4-digit Login PIN.')}
								</div>
								<Button variant="outline" className="tw-w-full tw-mb-2" disabled={busy || resendCooldown > 0} onClick={handleResendWelcome}>
									<Icon name="refresh" />
									<span>{resendCooldown > 0 ? `${tr('Resend available in')} ${resendCooldown}s` : tr('Resend Setup Link')}</span>
								</Button>
								<button
									type="button"
									className="eemts-auth-backlink tw-mt-2"
									onClick={() => {
										clearAlerts();
										setEnteredFromWelcome('');
										setGreetingMode('initial');
										setStep('email');
										window.setTimeout(() => emailInputRef.current?.focus(), 40);
									}}
								>
									<Icon name="chevronLeft" className="eemts-icon-xs tw-me-1" /> {tr('Use a different email')}
								</button>
							</div>
						)}

						{/* Step 2: Returning User 4-Digit Login PIN */}
						{step === 'pin' && (
							<form
								noValidate
								onSubmit={(e) => {
									e.preventDefault();
									void handleVerifyPin();
								}}
							>
								<label htmlFor="rx-auth-pin" className="eemts-field-label">
									{tr('4-Digit Login PIN')}
								</label>
								<div className="tw-relative tw-mb-3">
									<input
										ref={pinInputRef}
										id="rx-auth-pin"
										type={showPin ? 'text' : 'password'}
										className="eemts-input eemts-otp-input tw-ps-12 tw-pe-12"
										maxLength={4}
										inputMode="numeric"
										pattern="[0-9]*"
										placeholder="••••"
										autoComplete="one-time-code"
										value={pin}
										onChange={(e) => {
											const clean = e.target.value.replace(/\D/g, '').slice(0, 4);
											setPin(clean);
											triggerHaptic('tap');
											if (clean.length === 4 && !busy) {
												window.setTimeout(() => void handleVerifyPin(clean), 120);
											}
										}}
									/>
									<button
										type="button"
										className="eemts-pin-eye-btn"
										aria-label={tr('Show or hide PIN')}
										title={tr('Show / Hide PIN')}
										onClick={() => {
											triggerHaptic('tap');
											setShowPin((v) => !v);
										}}
									>
										<Icon name={showPin ? 'eyeOff' : 'eye'} />
									</button>
								</div>
								<button type="submit" className="eemts-auth-submit" disabled={busy}>
									{busy ? tr('Signing in...') : tr('Sign In with PIN')}
								</button>

								{showBiometricBtn && (
									<Button variant="outline" className="tw-w-full tw-mt-2" disabled={busy} onClick={handleBiometricLogin}>
										<Icon name="fingerprint" className="eemts-icon-sm eemts-text-blue" />
										<span>{tr('Sign in with Fingerprint / Face ID')}</span>
									</Button>
								)}

								<div className="tw-flex tw-justify-between tw-items-center tw-mt-3 tw-gap-2">
									<button
										type="button"
										className="eemts-auth-backlink tw-text-start tw-w-auto"
										onClick={() => {
											clearAlerts();
											setEnteredFromWelcome('');
											setGreetingMode('initial');
											setStep('email');
											window.setTimeout(() => emailInputRef.current?.focus(), 40);
										}}
									>
										<Icon name="chevronLeft" className="eemts-icon-xs tw-me-1" /> {tr('Switch account')}
									</button>
									<button
										type="button"
										className="eemts-auth-backlink tw-text-end tw-w-auto eemts-text-blue"
										onClick={() => void handleForgotPin()}
									>
										{tr('Forgot PIN?')}
									</button>
								</div>
							</form>
						)}

						{/* Step 3: First-Time Onboarding / Reset 4-Digit PIN */}
						{step === 'setup-pin' && (
							<form
								noValidate
								onSubmit={(e) => {
									e.preventDefault();
									void handleSavePin();
								}}
							>
								<div className="eemts-otp-banner tw-mb-3">{tr(pinSetupBanner)}</div>

								<label htmlFor="rx-auth-new-pin" className="eemts-field-label">
									{tr('Choose 4-Digit PIN *')}
								</label>
								<div className="tw-relative tw-mb-2">
									<input
										ref={newPinRef}
										id="rx-auth-new-pin"
										type={showNewPin ? 'text' : 'password'}
										className="eemts-input eemts-otp-input tw-ps-12 tw-pe-12"
										maxLength={4}
										inputMode="numeric"
										pattern="[0-9]*"
										placeholder="••••"
										autoComplete="new-password"
										value={newPin}
										onChange={(e) => {
											const clean = e.target.value.replace(/\D/g, '').slice(0, 4);
											setNewPin(clean);
											triggerHaptic('tap');
											if (clean.length === 4) confirmPinRef.current?.focus();
										}}
									/>
									<button
										type="button"
										className="eemts-pin-eye-btn"
										aria-label={tr('Show or hide new PIN')}
										title={tr('Show / Hide PIN')}
										onClick={() => {
											triggerHaptic('tap');
											setShowNewPin((v) => !v);
										}}
									>
										<Icon name={showNewPin ? 'eyeOff' : 'eye'} />
									</button>
								</div>

								<label htmlFor="rx-auth-confirm-pin" className="eemts-field-label">
									{tr('Confirm 4-Digit PIN *')}
								</label>
								<input
									ref={confirmPinRef}
									id="rx-auth-confirm-pin"
									type={showNewPin ? 'text' : 'password'}
									className="eemts-input eemts-otp-input tw-ps-12 tw-pe-12 tw-mb-3"
									maxLength={4}
									inputMode="numeric"
									pattern="[0-9]*"
									placeholder="••••"
									autoComplete="new-password"
									value={confirmPin}
									onChange={(e) => {
										setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4));
										triggerHaptic('tap');
									}}
								/>

								<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-3">
									{biometricSupported && (
										<label className="tw-flex tw-items-center tw-justify-between tw-gap-2 eemts-ui-small tw-font-semibold tw-text-eemts-text tw-p-2 tw-px-3 eemts-onboard-opt-card tw-cursor-pointer">
											<span className="tw-flex tw-items-center tw-gap-2">
												<input
													type="checkbox"
													className="eemts-ui-check tw-mt-0"
													checked={wantBio}
													onChange={(e) => setWantBio(e.target.checked)}
												/>
												<Icon name="fingerprint" className="eemts-icon-sm eemts-text-blue tw-shrink-0" />
												<span>{tr('Enable Fingerprint / Face ID on this device')}</span>
											</span>
											<span className="eemts-soft-badge tw-text-fs-xs">{tr('Fast')}</span>
										</label>
									)}
									<label className="tw-flex tw-items-center tw-justify-between tw-gap-2 eemts-ui-small tw-font-semibold tw-text-eemts-text tw-p-2 tw-px-3 eemts-onboard-opt-card tw-cursor-pointer">
										<span className="tw-flex tw-items-center tw-gap-2">
											<input
												type="checkbox"
												className="eemts-ui-check tw-mt-0"
												checked={want2fa}
												onChange={(e) => setWant2fa(e.target.checked)}
											/>
											<Icon name="shieldCheck" className="eemts-icon-sm eemts-text-blue tw-shrink-0" />
											<span>{tr('Configure Authenticator App 2FA now')}</span>
										</span>
										<span className="eemts-soft-badge tw-text-fs-xs">{tr('Optional')}</span>
									</label>
								</div>

								<button type="submit" className="eemts-auth-submit" disabled={busy}>
									{busy ? tr('Saving PIN...') : tr('Save 4-Digit PIN & Continue')}
								</button>
							</form>
						)}

						{/* Step 3B: Inline 2FA Setup */}
						{step === 'setup-2fa' && (
							<div>
								{mfaRequired && (
									<div className="eemts-otp-banner tw-mb-3" role="status">
										<strong>{tr('Two-step verification is required for your role.')}</strong> {tr('Set it up now to open the portal.')}
									</div>
								)}
								<div className="eemts-otp-banner tw-mb-3">
									Scan this QR code in <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong>, or{' '}
									<strong>1Password</strong>, then enter the 6-digit code below.
								</div>
								<div className="tw-text-center tw-mb-3">
									{onboard2faQrSvg && (
										<div
											className="tw-inline-flex tw-p-2 tw-rounded-eemts-pill tw-bg-eemts-surface tw-border tw-border-eemts-border"
											dangerouslySetInnerHTML={{ __html: onboard2faQrSvg }}
										/>
									)}
									{onboard2faSecret && (
										<div className="tw-flex tw-items-center tw-justify-center tw-gap-2 tw-mt-2">
											<code className="tw-font-semibold eemts-tabular tw-text-eemts-text tw-px-2 tw-py-1 tw-rounded-eemts-seg tw-bg-eemts-bg tw-border tw-border-eemts-border tw-text-fs-xs">
												{onboard2faSecret}
											</code>
											<Button
												size="sm"
												variant="outline"
												className="tw-py-1 tw-px-2"
												onClick={async () => {
													try {
														await navigator.clipboard.writeText(onboard2faSecret);
														window.EEMTS_UI?.toast('Setup key copied to clipboard.', 'success');
													} catch {
														// ignore
													}
												}}
											>
												{tr('Copy')}
											</Button>
										</div>
									)}
								</div>

								{onboard2faBackups.length === 0 ? (
									<form
										noValidate
										onSubmit={(e) => {
											e.preventDefault();
											void handleVerifyOnboard2fa();
										}}
									>
										<label htmlFor="rx-onboard-2fa-code" className="eemts-field-label">
											{tr('6-Digit Verification Code *')}
										</label>
										<input
											id="rx-onboard-2fa-code"
											type="text"
											className="eemts-input eemts-otp-input tw-mb-3"
											maxLength={6}
											inputMode="numeric"
											placeholder="000000"
											autoComplete="one-time-code"
											value={onboard2faCode}
											onChange={(e) => {
												const clean = e.target.value.replace(/\D/g, '').slice(0, 6);
												setOnboard2faCode(clean);
												triggerHaptic('tap');
												if (clean.length === 6 && !busy) {
													window.setTimeout(() => void handleVerifyOnboard2fa(clean), 120);
												}
											}}
										/>
										<button type="submit" className="eemts-auth-submit tw-mb-2" disabled={busy}>
											{busy ? tr('Verifying...') : tr('Verify & Activate 2FA')}
										</button>
										{!mfaRequired && (
											<button
												type="button"
												className="eemts-auth-backlink tw-mt-2"
												onClick={() => {
													if (pendingCtx) getLegacy().auth?.routeContext(pendingCtx);
												}}
											>
												{tr('Skip 2FA setup for now →')}
											</button>
										)}
										{mfaRequired && (
											<button
												type="button"
												className="eemts-auth-backlink tw-mt-2"
												onClick={() => {
													setMfaRequired(false);
													setPendingRes(null);
													setPendingPasskey(false);
													void getLegacy().auth?.signOut();
												}}
											>
												{tr('← Sign out')}
											</button>
										)}
									</form>
								) : (
									<div className="tw-p-3 tw-rounded-eemts-pill tw-bg-eemts-bg tw-border tw-border-eemts-border tw-mt-2">
										<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text tw-mb-1">
											{tr('Save Your 8 Backup Recovery Codes')}
										</div>
										<div className="tw-text-eemts-muted-text eemts-ui-small tw-mb-2">
											{tr('Store these single-use codes safely in case you ever lose access to your phone.')}
										</div>
										<div className="tw-grid tw-grid-cols-2 tw-gap-1 eemts-tabular eemts-ui-small tw-font-semibold tw-mb-3">
											{onboard2faBackups.map((code) => (
												<div
													key={code}
													className="tw-px-2 tw-py-1 tw-rounded-eemts-seg tw-bg-eemts-surface tw-border tw-border-eemts-border tw-text-center"
												>
													{code}
												</div>
											))}
										</div>
										<button
											type="button"
											className="eemts-auth-submit"
											disabled={busy}
											onClick={() => void handleFinishOnboard2fa()}
										>
											{tr('Continue to Portal →')}
										</button>
									</div>
								)}
							</div>
						)}

						{/* Step 4: Authenticator App 2FA */}
						{step === 'totp' && (
							<form
								noValidate
								onSubmit={(e) => {
									e.preventDefault();
									void handleVerifyTotp();
								}}
							>
								<div className="eemts-otp-banner tw-mb-3">
									{totpBackupMode
										? tr('Enter one of your 8-character single-use backup recovery codes (e.g. XXXX-XXXX).')
										: tr('Enter the 6-digit code from your Authenticator App.')}
								</div>
								<div className="tw-flex tw-justify-between tw-items-center tw-mb-1">
									<label htmlFor="rx-auth-totp" className="eemts-field-label tw-mb-0">
										{totpBackupMode ? tr('Backup Recovery Code') : tr('6-Digit Authenticator Code')}
									</label>
									<span className="eemts-soft-badge eemts-tabular tw-text-fs-xs">{totpLabel}</span>
								</div>
								<input
									ref={totpInputRef}
									id="rx-auth-totp"
									type="text"
									className="eemts-input eemts-otp-input tw-mb-2"
									maxLength={totpBackupMode ? 9 : 6}
									inputMode={totpBackupMode ? 'text' : 'numeric'}
									pattern={totpBackupMode ? undefined : '[0-9]*'}
									autoCapitalize={totpBackupMode ? 'characters' : 'off'}
									spellCheck={false}
									placeholder={totpBackupMode ? 'XXXX-XXXX' : '000000'}
									autoComplete="one-time-code"
									value={totpCode}
									onChange={(e) => {
										const raw = e.target.value;
										const clean = totpBackupMode
											? raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 9)
											: raw.replace(/\D/g, '').slice(0, 6);
										setTotpCode(clean);
										triggerHaptic('tap');
										if (totpAutoRef.current) window.clearTimeout(totpAutoRef.current);
										if (!totpBackupMode && /^\d{6}$/.test(clean) && !busy) {
											totpAutoRef.current = window.setTimeout(() => {
												totpAutoRef.current = null;
												void handleVerifyTotp(clean);
											}, 700);
										}
									}}
								/>
								<div className="tw-flex tw-justify-end tw-mb-3">
									<button
										type="button"
										className="eemts-auth-backlink tw-w-auto tw-mt-0 eemts-text-blue"
										onClick={() => {
											if (totpAutoRef.current) {
												window.clearTimeout(totpAutoRef.current);
												totpAutoRef.current = null;
											}
											setTotpCode('');
											setTotpBackupMode((v) => !v);
											window.setTimeout(() => totpInputRef.current?.focus(), 20);
										}}
									>
										{totpBackupMode ? tr('Use 6-digit Authenticator code') : tr('Use a backup recovery code')}
									</button>
								</div>
								<button type="submit" className="eemts-auth-submit" disabled={busy}>
									{busy ? tr('Verifying...') : tr('Verify Authenticator Code')}
								</button>
								<button
									type="button"
									className="eemts-auth-backlink tw-mt-3"
									onClick={() => {
										clearAlerts();
										setEnteredFromWelcome('');
										setTotpBackupMode(false);
										setTotpToken('');
										setStep('email');
										window.setTimeout(() => emailInputRef.current?.focus(), 40);
									}}
								>
									<Icon name="chevronLeft" className="eemts-icon-xs tw-me-1" /> {tr('Back to sign in')}
								</button>
							</form>
						)}

						{/* National Director 3-Step First-Time Setup Wizard */}
						{step === 'nd-wizard' && gateContext && (
							<NdSetupWizard
								key={String(gateContext.ndSetupNation || 'nd')}
								context={gateContext}
								programs={allPrograms}
								onError={(m) => reportError(m)}
								onSignOut={() => getLegacy().auth?.signOut('')}
							/>
						)}

						{/* IFW / Coordinator Pending Setup Notice */}
						{step === 'ifw-pending' && gateContext && (
							<div>
								<div className="eemts-tan-callout tw-p-3 tw-mb-3 tw-text-start">
									<div className="tw-flex tw-items-start tw-gap-2">
										<Icon name="hourglass" className="eemts-icon-sm tw-shrink-0 tw-mt-1 tw-text-eemts-text" />
										<div>
											<div className="tw-font-semibold tw-text-eemts-text tw-mb-1">{tr('National Dashboard Setup Pending')}</div>
											<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-2">
												{tr('Your National Director for')} {pendingNation}{' '}
												{tr('has not yet completed the initial dashboard setup (selecting offered training programs, annual targets, and opening book inventory).')}
											</p>
											<div className="eemts-ui-small tw-font-semibold tw-text-eemts-text">
												{pendingNdEmail ? (
													<a href={`mailto:${pendingNdEmail}`} className="eemts-text-blue tw-no-underline" translate="no">
														{`${tr('National Director')}: ${pendingNdName} (${pendingNdEmail})`}
													</a>
												) : (
													`${tr('National Director')}: ${pendingNdName}`
												)}
											</div>
										</div>
									</div>
								</div>
								<button
									type="button"
									className="eemts-auth-submit tw-mb-2"
									disabled={recheckingIfw}
									onClick={() => void handleRecheckIfw()}
								>
									<Icon name="refresh" className="eemts-icon-xs tw-me-1" />
									{recheckingIfw ? tr('Checking Setup Status...') : tr('Check Setup Status')}
								</button>
								<Button variant="outline" className="tw-w-full" onClick={() => getLegacy().auth?.signOut('')}>
									{tr('Sign Out')}
								</Button>
							</div>
						)}

						{/* Security Alert & Standard Auth Error */}
						{securityAlertMsg && (
							<div className="eemts-security-alert eemts-shake tw-mt-3" role="alert">
								<div className="tw-flex tw-items-start tw-gap-2">
									<Icon name="shieldAlert" className="eemts-icon-sm tw-shrink-0 tw-mt-1" />
									<div>
										<div className="tw-font-semibold tw-mb-1">{tr('Security Notification — Unauthorized Email')}</div>
										<div>{securityAlertMsg}</div>
									</div>
								</div>
							</div>
						)}
						{errorMsg && (
							<div className="eemts-auth-error eemts-shake tw-mt-3" role="alert">
								{errorMsg}
							</div>
						)}
					</div>
				</div>
			</div>

			{/* Auth Footnote */}
			<div className="eemts-auth-footnote">
				<div>
					{orgName} • {portalTitle}
					{version ? ` v${version}` : ''}
				</div>
			</div>
		</div>
	);
}

class AuthBoundary extends Component<{ hostEl: HTMLElement; children: ReactNode }, { failed: boolean }> {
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
				<RecoveryPanel title={tr('Sign-in could not load')} />
			</div>
		) : (
			this.props.children
		);
	}
}

export function mountAuthGate(doc: Document = document): Root | null {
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
			<AuthBoundary hostEl={screenEl}>
				<AuthGate customLogoUrl={logos.light} customDarkLogoUrl={logos.dark} />
			</AuthBoundary>
		</StrictMode>,
	);
	return root;
}
