/**
 * Native ES-module runtime for EEMTS portal session, API fetch, filters, workspace state, CSV export, and PWA boot.
 * Absorbed from assets/js/state.js into the Vite ES-module bundle so portal-shell.php ships zero legacy <script> tags.
 */
import { storyBodyToFormData } from './multipart';
import { allTimeLabel, needsOlderYears, normalizeDataWindow } from './dataWindow';
import { syncPortalUrlAndTitle } from './titleSync';
import type { GovernanceHub, ScopeType, StoryKind } from '../governance';
import type { LegacyBridge, LegacyState, DrilldownSpec, RecordType, StrategicPlanData } from '../legacy';
import type * as Store from './store/types';
import { downloadCsv } from './store/csvExport';
import { createTelemetryDispatcher } from './store/telemetry';

type GovernanceHubRuntime = GovernanceHub & { init?: () => void; setProgramFilter?: (programId: number) => void };
const getErrorMessage = (err: unknown, fallback = 'Request failed.'): string =>
	err instanceof Error && err.message ? err.message
		: (err && typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string'
			? (err as { message: string }).message || fallback : fallback);
const getErrorStatus = (err: unknown): number =>
	(err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number')
		? (err as { status: number }).status : 0;
const setElDisplay = (id: string, display: string, priority = ''): void => {
	const el = document.getElementById(id);
	if (!el) return;
	if (priority) el.style.setProperty('display', display, priority);
	else el.style.display = display;
};

// Keeps the static shell bottom bar (#eemts-mobile-bottom-nav, shown only if the React bar fails) in step
// with the active tab and the restock badge. The React MobileBottomNav renders its own state, so its
// buttons ([data-eemts-react-root]) are left alone: toggling their classes here fought React's render.
export function syncMobileNav(tabId?: string): void {
	const activeId = tabId || document.querySelector('#eemtsMainTabs .eemts-tab-link.active')?.id || 'tab-btn-analytics';
	const moreBtn = document.getElementById('mbn-btn-more');
	// Tabs that do not fit the 5-slot bar live in the More sheet.
	const inMore = ['tab-btn-calendar', 'tab-btn-restocks', 'tab-btn-stories', 'tab-btn-admin'].includes(activeId);
	document.querySelectorAll('#eemts-mobile-bottom-nav .eemts-mbn-item').forEach((b) => {
		if (b.closest('[data-eemts-react-root]')) return;
		const on = b === moreBtn ? inMore : b.getAttribute('data-tab-target') === activeId;
		b.classList.toggle('active', on);
		if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
	});
	const srcBadge = document.getElementById('tab-badge-restocks');
	const count = srcBadge && srcBadge.style.display !== 'none' ? (parseInt(srcBadge.textContent || '0', 10) || 0) : 0;
	const label = count > 0 ? String(count) : '';
	const moreBadge = document.getElementById('mbn-more-badge');
	if (moreBadge) {
		moreBadge.textContent = label;
		moreBadge.style.display = label ? '' : 'none';
	}
	if (moreBtn) moreBtn.setAttribute('aria-label', count > 0 ? `More: ${count} pending restock request(s)` : 'More');
}

export function bindMobileNavSheets(): void {
	if (window.__eemtsMobileSheetsBound) return;
	window.__eemtsMobileSheetsBound = true;
	const badge = document.getElementById('tab-badge-restocks');
	if (badge) new MutationObserver(() => syncMobileNav()).observe(badge, { attributes: true, childList: true, characterData: true, subtree: true });
	syncMobileNav();
}

let activeBootFn: (() => Promise<void>) | null = null;
let activeOsThemeMq: MediaQueryList | null = null;
let activeOsThemeListener: ((ev: MediaQueryListEvent) => void) | null = null;

export function initStateRuntime(force = false): { boot: () => Promise<void> } {
	const runtime = (() => {
	const bySelectId = (id: string): HTMLSelectElement | null => document.getElementById(id) as HTMLSelectElement | null;
	const byInputId = (id: string): HTMLInputElement | null => document.getElementById(id) as HTMLInputElement | null;
	const byImgId = (id: string): HTMLImageElement | null => document.getElementById(id) as HTMLImageElement | null;
	const byButtonId = (id: string): HTMLButtonElement | null => document.getElementById(id) as HTMLButtonElement | null;
	const cfg: Store.PortalConfigRef = window.EEMTS_CONFIG || {};
	if (window.EEMTS_registerModuleVersion) window.EEMTS_registerModuleVersion('state', '6.14.1');
	let deferredPwaPrompt: Store.BeforeInstallPromptEventLike | null = null;
	if (!window.__eemtsBeforeInstallBound) {
		window.__eemtsBeforeInstallBound = true;
		window.addEventListener('beforeinstallprompt', (e) => {
			e.preventDefault();
			deferredPwaPrompt = e as Store.BeforeInstallPromptEventLike;
			try { localStorage.removeItem('eemts_pwa_installed'); } catch { /* ignore */ }
			const hb = document.getElementById('btn-hero-install-app');
			if (hb) hb.style.removeProperty('display');
			setElDisplay('eemts-pwa-native-box', 'block');
		});
	}

	const CATEGORY_FALLBACK: Record<string, Store.CategoryCopy> = {
		children: { participant_term: 'Children', reached_label: 'Children Reached', ongoing_label: 'Children Being Taught', graduated_label: 'Children Graduated', target_label: 'Target Children', enrolled_label: 'Actual Children Enrolled' },
		youth: { participant_term: 'Teens & Youth', reached_label: 'Teens & Youth Reached', ongoing_label: 'Teens & Youth Being Mentored', graduated_label: 'Teens & Youth Graduated', target_label: 'Target Teens & Youth', enrolled_label: 'Actual Teens & Youth Enrolled' },
		adult: { participant_term: 'Adults / Trainees', reached_label: 'Adults Reached', ongoing_label: 'Adults Being Equipped', graduated_label: 'Adults Graduated', target_label: 'Target Adults', enrolled_label: 'Actual Adults Enrolled' },
		mixed: { participant_term: 'Participants', reached_label: 'Participants Reached', ongoing_label: 'Participants Being Equipped', graduated_label: 'Participants Graduated', target_label: 'Target Participants', enrolled_label: 'Actual Participants Enrolled' },
	};

	const state: Store.LegacyStateShape = {
		hierarchy: { continents: [] },
		programs: [],
		allPrograms: [],
		pinnedRecordCodes: [],
		context: null,
		activeContinent: 'ALL_GLOBAL',
		activeRegion: 'ALL_CONTINENT',
		activeNation: 'ALL_REGION',
		activeProgramId: 0,
		activeYear: 'ALL',
		dateFrom: '',
		dateTo: '',
		// 6.9.6 (audit P2-7): /data sends recent years unless the user asks for older ones.
		dataWindow: { from: '', olderYears: [] },
		loadAllYears: false,
		scaleMode: false,
		bootstrapMode: 'full',
		scopedRowCount: 0,
		workshops: [],
		implementations: [],
		inventory: { byProgram: [], totals: {} },
		restocks: [],
		strategicPlan: null,
		profile: null,
		wsPage: 1,
		implPage: 1,
		pageSize: 25,
		wsAlertFilter: 'ALL',
		implAlertFilter: 'ALL',
	};

	const dataEtagCache = new Map<string, Store.CachedDataEntry>();

	function normalizeDataQueryKey(params: URLSearchParams): string {
		const entries = Array.from(params.entries()).sort(([a, av], [b, bv]) =>
			a === b ? av.localeCompare(bv) : a.localeCompare(b)
		);
		return new URLSearchParams(entries).toString();
	}

	function invalidateDataCache(): void {
		dataEtagCache.clear();
	}

	function escHtml(val: unknown): string {
		return window.EEMTS_UI?.escapeHtml ? window.EEMTS_UI.escapeHtml(val) : String(val ?? '');
	}

	function nationLabel(nation: string): string {
		return window.EEMTS_UI?.nationWithFlag ? window.EEMTS_UI.nationWithFlag(nation) : nation;
	}

	function startClock() {
		const topNav = document.getElementById('eemts-top-navbar');
		if (topNav && topNav.classList.contains('eemts-react-owned')) return;
		const el = document.getElementById('eemts-clock');
		const tzEl = document.getElementById('eemts-tz-chip');
		const worldEl = document.getElementById('eemts-world-clocks');
		if (tzEl) {
			const offMin = -new Date().getTimezoneOffset();
			const sign = offMin >= 0 ? '+' : '-';
			const hrs = Math.floor(Math.abs(offMin) / 60);
			tzEl.textContent = `GMT${sign}${hrs}`;
		}
		const hubs = [
			{ label: 'UTC (Global)', tz: 'UTC' },
			{ label: 'East Africa (Kampala)', tz: 'Africa/Kampala' },
			{ label: 'West Africa (Lagos)', tz: 'Africa/Lagos' },
			{ label: 'USA HQ (Arden, NC)', tz: 'America/New_York' },
			{ label: 'Europe (London)', tz: 'Europe/London' },
			{ label: 'Asia (Singapore)', tz: 'Asia/Singapore' },
			{ label: 'Oceania (Sydney)', tz: 'Australia/Sydney' },
		];
		let timerId: ReturnType<typeof setInterval> | null = null;
		const tick = () => {
			const nav = document.getElementById('eemts-top-navbar');
			if (nav && nav.classList.contains('eemts-react-owned')) {
				if (timerId !== null) {
					clearInterval(timerId);
					timerId = null;
				}
				return;
			}
			if (document.hidden) return;
			const now = new Date();
			if (el) el.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
			if (worldEl) {
				worldEl.innerHTML = hubs.map((h) => {
					let tStr = '--:--';
					try { tStr = now.toLocaleTimeString([], { timeZone: h.tz, hour: '2-digit', minute: '2-digit', hour12: true }); } catch { /* ignore */ }
					return `<div class="tw-flex tw-justify-between tw-py-1 tw-border-b tw-border-eemts-border"><span class="tw-text-eemts-muted-text">${h.label}</span><strong class="tw-text-eemts-text">${tStr}</strong></div>`;
				}).join('');
			}
		};
		tick();
		timerId = setInterval(tick, 1000);
	}

	function applyPortalTheme(theme: string, options: { persist?: boolean; mode?: 'system' | 'light' | 'dark' } = {}) {
		const isDark = theme === 'dark';
		const resolvedTheme = isDark ? 'dark' : 'light';
		const mode = options.mode ?? (options.persist ? resolvedTheme : 'system');
		const root = document.documentElement;
		root.classList.add('eemts-theme-switching');
		if (isDark) root.setAttribute('data-eemts-theme', 'dark');
		else root.removeAttribute('data-eemts-theme');
		document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#0b1120' : '#003595');
		if (options.mode === 'system') {
			try { localStorage.removeItem('eemts_theme'); } catch { /* ignore */ }
		} else if (options.persist === true) {
			try { localStorage.setItem('eemts_theme', resolvedTheme); } catch { /* ignore */ }
		}
		void root.offsetHeight;
		const finish = () => root.classList.remove('eemts-theme-switching');
		if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(finish);
		else finish();
		try { window.dispatchEvent(new CustomEvent('eemts:theme-changed', { detail: { theme: resolvedTheme, mode } })); } catch { /* ignore */ }
	}

	function syncTopbarHeightVar() {
		const navEl = document.getElementById('eemts-top-navbar');
		if (navEl && navEl.offsetHeight > 0) document.documentElement.style.setProperty('--eemts-topbar-h', `${navEl.offsetHeight}px`);
	}

	function initThemeToggle() {
		syncTopbarHeightVar();
		if (!window.__eemtsTopbarResizeBound) {
			window.__eemtsTopbarResizeBound = true;
			window.addEventListener('resize', syncTopbarHeightVar, { passive: true });
		}
		const mqDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
		let explicitTheme: string | null = null;
		try { explicitTheme = localStorage.getItem('eemts_theme'); } catch { /* ignore */ }
		if (explicitTheme === 'light' || explicitTheme === 'dark') {
			applyPortalTheme(explicitTheme, { persist: false, mode: explicitTheme });
		} else {
			applyPortalTheme(mqDark && mqDark.matches ? 'dark' : 'light', { persist: false, mode: 'system' });
		}
		if (mqDark && (!window.__eemtsOsThemeBound || force)) {
			if (activeOsThemeMq && activeOsThemeListener) activeOsThemeMq.removeEventListener?.('change', activeOsThemeListener);
			window.__eemtsOsThemeBound = true;
			activeOsThemeMq = mqDark;
			activeOsThemeListener = (ev: MediaQueryListEvent) => {
				let userChoice: string | null = null;
				try { userChoice = localStorage.getItem('eemts_theme'); } catch { /* ignore */ }
				if (userChoice !== 'light' && userChoice !== 'dark') applyPortalTheme(ev.matches ? 'dark' : 'light', { persist: false, mode: 'system' });
			};
			mqDark.addEventListener('change', activeOsThemeListener);
		}
		const btn = document.getElementById('eemts-theme-toggle-btn');
		if (btn && !btn.dataset.themeBound) {
			btn.dataset.themeBound = '1';
			btn.addEventListener('click', () => {
				const next = document.documentElement.getAttribute('data-eemts-theme') === 'dark' ? 'light' : 'dark';
				applyPortalTheme(next, { persist: true, mode: next });
			});
		}
	}

	const SESSION_SAFE_WINDOW_MS = 45 * 60 * 1000; // Matches server 45m session window

	function bumpClientSessionExpiry() {
		try {
			localStorage.setItem('eemts_session_expires_at', String(Date.now() + SESSION_SAFE_WINDOW_MS));
			document.documentElement.classList.add('eemts-session-active');
		} catch { /* ignore */ }
	}

	const AUTH: EemtsAuth = window.EEMTS_Auth || {
		absorb() {},
		getToken() { return ''; },
		getCsrf() { return ''; },
		getCacheScope() { return ''; },
		clear() {},
		headers() { return {}; },
	};

	function getStoredSessionToken(): string {
		return AUTH.getToken();
	}

	/* Session credentials live in memory only (EEMTS_Auth); localStorage keeps just the
	   non-secret expiry hint used by the pre-paint guard. */
	function setStoredSessionToken(tok: string, res?: Record<string, unknown>) {
		try {
			if (tok) {
				AUTH.absorb?.(Object.assign({}, res || {}, { sessionToken: tok }));
				bumpClientSessionExpiry();
			} else {
				AUTH.clear?.();
				localStorage.removeItem('eemts_session_token');
				localStorage.removeItem('eemts_session_expires_at');
				document.documentElement.classList.remove('eemts-session-active');
			}
		} catch { /* ignore */ }
	}

	/* WebAuthn registration payload: the server verifies the challenge, origin, RP ID hash, flags and
	   attested credential ID, and stores the SPKI public key used to verify every later sign-in. */
	function passkeyRegistrationPayload(cred: unknown, label: string): Record<string, unknown> {
		const c = cred as Store.PasskeyCredentialLike | null | undefined;
		const toB64Url = (buf: ArrayBuffer | Uint8Array) =>
			btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
		const resp = c?.response;
		if (!c || !resp || typeof resp.getPublicKey !== 'function' || typeof resp.getAuthenticatorData !== 'function') {
			throw new Error('This browser cannot export a passkey public key. Please update your browser to enable Fingerprint / Face ID.');
		}
		const spki = resp.getPublicKey();
		if (!spki) throw new Error('This authenticator uses an unsupported key type.');
		return {
			credentialId: btoa(String.fromCharCode(...new Uint8Array(c.rawId))),
			deviceLabel: label,
			clientDataJSON: toB64Url(resp.clientDataJSON),
			authenticatorData: toB64Url(resp.getAuthenticatorData()),
			publicKey: toB64Url(spki),
			publicKeyAlgorithm: typeof resp.getPublicKeyAlgorithm === 'function' ? resp.getPublicKeyAlgorithm() : -7,
		};
	}

	async function refreshRestNonce(): Promise<boolean> {
		try {
			const bResp = await fetch(`${cfg.restUrl || ''}/bootstrap`, { credentials: 'same-origin', cache: 'no-store', headers: AUTH.headers('GET') });
			const bData = (await bResp.json()) as Store.BootstrapResponse;
			if (bData && bData.restNonce) {
				cfg.nonce = bData.restNonce;
				AUTH.absorb?.(bData);
				return true;
			}
		} catch { /* ignore */ }
		return false;
	}

	async function parseApiJsonResponse<T extends Store.ApiResponseBase>(resp: Response): Promise<T> {
		const rawText = await resp.text();
		let data: Store.ApiResponseBase = {};
		try {
			data = rawText ? (JSON.parse(rawText) as Store.ApiResponseBase) : {};
		} catch {
			throw new Error(`Unexpected server response (HTTP ${resp.status}). Please refresh and try again.`);
		}
		if (data && typeof data === 'object' && (data.csrfToken || data.cacheScope)) {
			AUTH.absorb?.({ csrfToken: data.csrfToken, cacheScope: data.cacheScope });
		}
		if (!resp.ok) {
			const err = new Error(data.error || data.message || `Request failed (${resp.status})`);
			err.status = resp.status;
			err.code = typeof data.code === 'string' ? data.code : '';
			err.securityAlert = Boolean(data.securityAlert);
			throw err;
		}
		return data as T;
	}

	async function apiFetch<T = Store.ApiResponseBase>(path: string, options: Store.ApiFetchOptionsLike = {}, _retried = false): Promise<T> {
		const url = `${cfg.restUrl || ''}${path}`;
		const method = String(options.method || 'GET').toUpperCase();
		const isPreAuthRoute = path.indexOf('/auth/') === 0 && path !== '/auth/logout';
		const headers: Record<string, string> = {
			...(!isPreAuthRoute && cfg.nonce ? { 'X-WP-Nonce': cfg.nonce } : {}),
			...AUTH.headers(method),
			...(options.headers || {}),
		};
		if (options.body && typeof options.body === 'string') {
			headers['Content-Type'] = 'application/json';
		}

		// Sign-in, PIN, passkey and 2FA requests (and 6.11 story comments, 6.11.1 admin support actions) are never queued: they need a live answer,
		// and queuing would store PINs and codes on the device.
		if (!navigator.onLine && options.method === 'POST' && (path.indexOf('/auth/') === 0 || /^\/(stories\/(\d+\/comments|comments\/)|admin\/users\/\d+\/support)/.test(path))) {
			throw new Error('You are offline. Connect to the internet and try again.');
		}
		if (!navigator.onLine && options.method === 'POST' && path !== '/translate') {
			const payload = typeof options.body === 'string' && options.body ? (JSON.parse(options.body) as Record<string, unknown>) : {};
			await window.EEMTS_Offline?.enqueue?.(path, payload);
			return { queued: true } as unknown as T;
		}

		// 6.9.6 (audit P2-8): story media goes as multipart/form-data while online (no base64 on the server).
		let sendOptions: RequestInit = options;
		if (method === 'POST' && typeof options.body === 'string' && options.body.indexOf('"base64"') !== -1) {
			const form = storyBodyToFormData(options.body, Number(cfg.maxUploadBytes || 0));
			if (form) {
				sendOptions = { ...options, body: form };
				delete headers['Content-Type'];
			}
		}

		const resp = await fetch(url, { ...sendOptions, headers, credentials: 'same-origin' });
		if ((resp.status === 403 || resp.status === 401) && !_retried && path !== '/bootstrap' && (await refreshRestNonce())) {
			return apiFetch<T>(path, options, true);
		}
		const data = await parseApiJsonResponse<Store.ApiResponseBase>(resp);
		if (method !== 'GET' && method !== 'HEAD' && path !== '/translate' && path !== '/auth/heartbeat') {
			invalidateDataCache();
		}
		return data as T;
	}

	async function apiFetchWithEtag(path: string, queryKey: string, _retried = false): Promise<Store.DataResponse> {
		const url = `${cfg.restUrl || ''}${path}`;
		const cached = dataEtagCache.get(queryKey);
		const headers: Record<string, string> = {
			...(cfg.nonce ? { 'X-WP-Nonce': cfg.nonce } : {}),
			...AUTH.headers('GET'),
			...(cached?.etag ? { 'If-None-Match': cached.etag } : {}),
		};

		const resp = await fetch(url, { method: 'GET', headers, credentials: 'same-origin' });
		if ((resp.status === 403 || resp.status === 401) && !_retried && (await refreshRestNonce())) {
			return apiFetchWithEtag(path, queryKey, true);
		}
		if (resp.status === 304) {
			if (cached) {
				const nextEtag = resp.headers?.get?.('ETag') || cached.etag;
				if (nextEtag !== cached.etag) dataEtagCache.set(queryKey, { etag: nextEtag, data: cached.data });
				return cached.data;
			}
			if (!_retried) {
				dataEtagCache.delete(queryKey);
				return apiFetchWithEtag(path, queryKey, true);
			}
		}
		const data = await parseApiJsonResponse<Store.DataResponse>(resp);
		const etag = resp.headers?.get?.('ETag') || '';
		if (etag) dataEtagCache.set(queryKey, { etag, data });
		else dataEtagCache.delete(queryKey);
		return data;
	}

	function showAuthError(msg: string, isSecurityAlert = false) {
		const errBox = document.getElementById('eemts-auth-error');
		const secBox = document.getElementById('eemts-security-alert');
		const secMsg = document.getElementById('eemts-security-alert-msg');
		if (errBox) { errBox.style.display = 'none'; errBox.textContent = ''; errBox.classList.remove('eemts-shake'); }
		if (secBox) { secBox.style.display = 'none'; secBox.classList.remove('eemts-shake'); }
		if (!msg) return;
		window.EEMTS_UI?.haptic?.('danger');
		const targetBox = isSecurityAlert ? secBox : errBox;
		if (targetBox) {
			targetBox.classList.remove('eemts-shake');
			void targetBox.offsetWidth;
			targetBox.classList.add('eemts-shake');
		}

		if (isSecurityAlert && secBox && secMsg) {
			secMsg.textContent = msg;
			secBox.style.display = 'block';
			window.lucide?.createIcons?.();
		} else if (errBox) {
			errBox.style.display = 'block';
			errBox.textContent = msg;
		}
	}

	function resetOtpLoginFields({ clearEmail = true, clearCode: _clearCode = false, showEmailStep = false }: { clearEmail?: boolean; clearCode?: boolean; showEmailStep?: boolean } = {}) {
		const emailEl = byInputId('eemts-otp-email');
		if (clearEmail && emailEl) emailEl.value = '';
		if (showEmailStep) {
			const stepE = document.getElementById('eemts-otp-step-email');
			if (stepE) stepE.style.display = 'block';
		}
	}

	function updateLoginGreeting({ mode = 'initial', firstName = '' } = {}) {
		const h = document.getElementById('eemts-auth-heading');
		const s = document.getElementById('eemts-auth-sub');
		if (!h || !s) return;
		if (mode === 'first') {
			h.textContent = firstName ? `Welcome, ${firstName}` : 'Welcome to EEMTS';
			s.textContent = 'Create your personal 4-digit Login PIN to complete setup.';
		} else if (mode === 'returning') {
			h.textContent = firstName ? `Welcome back, ${firstName}` : 'Welcome back';
			s.textContent = 'Enter your 4-digit Login PIN to access your ministry workspace.';
		} else {
			h.textContent = 'Welcome to EEMTS';
			s.textContent = 'Sign in with your registered ministry email';
		}
	}

	function getActiveProgram(): Store.ProgramItem | null {
		const pid = Number(state.activeProgramId || 0);
		if (pid <= 0) return null;
		return state.programs.find((p) => Number(p.id) === pid)
			|| state.allPrograms.find((p) => Number(p.id) === pid)
			|| null;
	}

	function isHfkRecord(row: Record<string, unknown> | null | undefined): boolean {
		if (!row) return false;
		const pref = String(row.programPrefix || row.code_prefix || '').toUpperCase().trim();
		const nm = String(row.programName || row.name || '').toLowerCase().trim();
		return pref === 'HFK' || nm.indexOf('hope for kids') !== -1;
	}

	function inferRecordCategory(row: Store.RecordItem | Store.ProgramItem | null | undefined): string {
		if (!row) return '';
		const pref = String(('programPrefix' in row ? row.programPrefix : undefined) || row.code_prefix || '').toUpperCase().trim();
		const nm = String(('programName' in row ? row.programName : undefined) || row.name || '').toLowerCase().trim();
		if (pref === 'HFK' || pref === 'DSC' || nm.indexOf('hope for kids') !== -1 || nm.indexOf('discover club') !== -1) {
			return 'children';
		}
		if (pref === 'XEE' || pref === 'FTK' || pref === 'EE4G' || nm.indexOf('xee') !== -1 || nm.indexOf('faithtalks') !== -1 || nm.indexOf('ee4g') !== -1) {
			return 'youth';
		}
		const c = String(('programCategory' in row ? row.programCategory : undefined) || ('category' in row ? row.category : undefined) || '').toLowerCase().trim();
		const rowProgId = 'programId' in row ? row.programId : undefined;
		if (!c && rowProgId) {
			const pr = state.programs.find((p) => Number(p.id) === Number(rowProgId))
				|| state.allPrograms.find((p) => Number(p.id) === Number(rowProgId));
			if (pr) return inferRecordCategory(pr);
		}
		return c;
	}

	const DEFAULT_CATEGORY_COPY: Store.CategoryCopy = CATEGORY_FALLBACK.mixed ?? {
		participant_term: 'Participants',
		reached_label: 'Participants Reached',
		ongoing_label: 'Participants Being Equipped',
		graduated_label: 'Participants Graduated',
		target_label: 'Target Participants',
		enrolled_label: 'Actual Participants Enrolled',
	};

	function getCategoryLabels(categoryOverride: string | null = null): Store.CategoryCopy {
		if (categoryOverride) {
			return CATEGORY_FALLBACK[categoryOverride] || DEFAULT_CATEGORY_COPY;
		}
		const activeProg = getActiveProgram();
		if (activeProg) {
			const progCat = inferRecordCategory(activeProg) || activeProg.category;
			if (progCat) return CATEGORY_FALLBACK[progCat] || DEFAULT_CATEGORY_COPY;
		}

		// Auto-detect category from active filtered records when "All Programs" is selected
		const cats = new Set<string>();
		const inspectList = [...state.workshops, ...state.implementations];
		inspectList.forEach((r) => {
			const c = inferRecordCategory(r);
			if (c) cats.add(c);
		});

		if (cats.size === 1) {
			const onlyCat = Array.from(cats)[0] || 'mixed';
			return CATEGORY_FALLBACK[onlyCat] || DEFAULT_CATEGORY_COPY;
		}
		if (cats.size > 1) {
			return DEFAULT_CATEGORY_COPY;
		}

		// If no records loaded yet, check visible programs list
		const progCats = new Set<string>(state.programs.map((p) => String(p.category || '').toLowerCase().trim()).filter(Boolean));
		if (progCats.size === 1) {
			const soleProgCat = Array.from(progCats)[0] || 'mixed';
			return CATEGORY_FALLBACK[soleProgCat] || DEFAULT_CATEGORY_COPY;
		}
		return DEFAULT_CATEGORY_COPY;
	}

	function getSelectedNations(): string[] {
		const cmap = state.context?.continentMap || {};
		const out: string[] = [];
		Object.keys(cmap).forEach((cName) => {
			if (state.activeContinent !== 'ALL_GLOBAL' && state.activeContinent !== cName) return;
			const regs = cmap[cName] || {};
			Object.keys(regs).forEach((rName) => {
				if (state.activeRegion !== 'ALL_CONTINENT' && state.activeRegion !== rName) return;
				(regs[rName] || []).forEach((nName) => {
					if (state.activeNation !== 'ALL_REGION' && state.activeNation !== nName) return;
					if (!out.includes(nName)) out.push(nName);
				});
			});
		});
		return out;
	}

	function filterByTimeframe<T extends Record<string, unknown>>(rows: T[], dateFieldPrimary: string, dateFieldFallback: string): T[] {
		return (rows || []).filter((r) => {
			const raw = r[dateFieldPrimary] || r[dateFieldFallback] || '';
			if (!raw) return state.activeYear === 'ALL' && !state.dateFrom && !state.dateTo;
			const iso = String(raw).slice(0, 10);
			if (state.activeYear !== 'ALL' && !iso.startsWith(state.activeYear)) return false;
			if (state.dateFrom && iso < state.dateFrom) return false;
			if (state.dateTo && iso > state.dateTo) return false;
			return true;
		});
	}

	function populateYearDropdown() {
		const ySel = bySelectId('filter-year');
		if (!ySel) return;
		const years = new Set<string>([String(new Date().getFullYear())]);
		if (state.scaleMode) {
			const curY = new Date().getFullYear();
			for (let y = curY - 5; y <= curY + 1; y++) years.add(String(y));
			if (/^\d{4}$/.test(state.activeYear)) years.add(state.activeYear);
		}
		state.workshops.forEach((w) => {
			if (w.startDate && w.startDate.length >= 4) years.add(w.startDate.slice(0, 4));
		});
		state.implementations.forEach((i) => {
			const d = i.startDate || i.distDate;
			if (d && d.length >= 4) years.add(d.slice(0, 4));
		});
		// Older years the /data window left out are listed too; picking one loads every year.
		const olderYears = (!state.loadAllYears && Array.isArray(state.dataWindow?.olderYears)) ? state.dataWindow.olderYears : [];
		olderYears.forEach((y) => years.add(String(y)));
		const windowed = olderYears.length > 0 && Boolean(state.dataWindow?.from);
		const t = (key: string) => window.EEMTS_I18N?.t ? window.EEMTS_I18N.t(key) : key;
		const prev = state.activeYear;
		const sorted = Array.from(years).sort().reverse();
		ySel.innerHTML = (windowed
			? `<option value="ALL">${escHtml(t('Since'))} ${escHtml(state.dataWindow.from.slice(0, 4))}</option>`
			: `<option value="ALL">${t('All Years')}</option>`)
			+ sorted.map((y) => `<option value="${escHtml(y)}">${escHtml(y)}</option>`).join('')
			+ (windowed ? `<option value="ALL_HISTORY">${escHtml(t('All Years'))}</option>` : '');
		ySel.value = sorted.includes(prev) ? prev : 'ALL';
	}

	function syncRegionAndNationSelects(contVal: string, regSel: HTMLSelectElement | null, natSel: HTMLSelectElement | null, desiredReg?: string, desiredNat?: string, regValOverride?: string) {
		const trRuntime = (s: string) => (window.EEMTS_I18N?.d ? window.EEMTS_I18N.d(s) : s);
		const cmap = state.context?.continentMap || {};
		const contNames = Object.keys(cmap).sort();
		if (regSel) {
			const regNames: string[] = [];
			contNames.forEach((c) => {
				if (contVal === 'ALL_GLOBAL' || contVal === c) {
					Object.keys(cmap[c] || {}).forEach((r) => { if (!regNames.includes(r)) regNames.push(r); });
				}
			});
			const multiRegion = regNames.length > 1 || contVal === 'ALL_GLOBAL';
			regSel.innerHTML = (multiRegion ? `<option value="ALL_CONTINENT">${escHtml(trRuntime('All Regions'))}</option>` : '')
				+ regNames.sort().map((r) => `<option value="${escHtml(r)}">${escHtml(trRuntime(r))}</option>`).join('');
			if (desiredReg && Array.from(regSel.options).some((o) => o.value === desiredReg)) regSel.value = desiredReg;
		}
		if (natSel) {
			const regVal = regValOverride ?? (regSel ? regSel.value : 'ALL_CONTINENT');
			const natNames: string[] = [];
			contNames.forEach((c) => {
				if (contVal !== 'ALL_GLOBAL' && contVal !== c) return;
				Object.keys(cmap[c] || {}).forEach((r) => {
					if (regVal !== 'ALL_CONTINENT' && regVal !== r) return;
					(cmap[c]?.[r] || []).forEach((n) => { if (!natNames.includes(n)) natNames.push(n); });
				});
			});
			const multiNat = natNames.length > 1;
			natSel.innerHTML = (multiNat ? `<option value="ALL_REGION">${escHtml(trRuntime('All Nations in Scope'))}</option>` : '')
				+ natNames.sort().map((n) => `<option value="${escHtml(n)}">${escHtml(nationLabel(n))}</option>`).join('');
			if (desiredNat && Array.from(natSel.options).some((o) => o.value === desiredNat)) natSel.value = desiredNat;
		}
	}

	function populateSelectors() {
		const cmap = state.context?.continentMap || {};
		const dbContinents = Array.isArray(state.hierarchy?.continents) ? state.hierarchy.continents : [];
		const orderedNames = dbContinents
			.map((c) => String(c?.name || '').trim())
			.filter((name) => Boolean(name) && Object.prototype.hasOwnProperty.call(cmap, name));
		const remainingNames = Object.keys(cmap).filter((name) => !orderedNames.includes(name)).sort();
		const contNames = [...orderedNames, ...remainingNames];
		const isGlobal = Boolean(state.context && (state.context.isGlobal || state.context.isAdmin));
		const trRuntime = (s: string) => (window.EEMTS_I18N?.d ? window.EEMTS_I18N.d(s) : s);

		const filterCont = bySelectId('filter-continent');
		const contHtml = (isGlobal ? `<option value="ALL_GLOBAL">${escHtml(trRuntime('Global (All Continents)'))}</option>` : '')
			+ contNames.map((c) => `<option value="${escHtml(c)}">${escHtml(trRuntime(c))}</option>`).join('');

		if (filterCont) filterCont.innerHTML = contHtml;

		const syncRegions = (contVal: string, regSel: HTMLSelectElement | null, natSel: HTMLSelectElement | null) => {
			syncRegionAndNationSelects(contVal, regSel, natSel);
		};
		const syncNations = (contVal: string, regVal: string, natSel: HTMLSelectElement | null) => {
			syncRegionAndNationSelects(contVal, null, natSel, undefined, undefined, regVal);
		};

		const syncGovHubToActiveScope = () => {
			const hub = window.EEMTS_GovernanceHub as GovernanceHubRuntime | undefined;
			if (!hub || typeof hub.open !== 'function') return;
			if (state.activeNation && state.activeNation !== 'ALL_REGION') {
				void hub.open('nation', state.activeNation);
			} else if (state.activeRegion && state.activeRegion !== 'ALL_CONTINENT') {
				void hub.open('region', state.activeRegion);
			} else if (state.activeContinent && state.activeContinent !== 'ALL_GLOBAL') {
				void hub.open('continent', state.activeContinent);
			} else if (state.activeContinent === 'ALL_GLOBAL') {
				void hub.open('global', 'Global');
			} else if (typeof hub.init === 'function') {
				hub.init();
			}
		};

		if (filterCont) {
			filterCont.onchange = async () => {
				state.activeContinent = filterCont.value;
				syncRegions(state.activeContinent, bySelectId('filter-region'), bySelectId('filter-nation'));
				state.activeRegion = bySelectId('filter-region')?.value || 'ALL_CONTINENT';
				state.activeNation = bySelectId('filter-nation')?.value || 'ALL_REGION';
				saveActiveScopePreference();
				await refreshWorkspace();
				syncGovHubToActiveScope();
			};
			const fr = bySelectId('filter-region');
			if (fr) {
				fr.onchange = async () => {
					state.activeRegion = fr.value;
					syncNations(state.activeContinent, state.activeRegion, bySelectId('filter-nation'));
					state.activeNation = bySelectId('filter-nation')?.value || 'ALL_REGION';
					saveActiveScopePreference();
					await refreshWorkspace();
					syncGovHubToActiveScope();
				};
			}
			const fn = bySelectId('filter-nation');
			if (fn) {
				fn.onchange = async () => {
					state.activeNation = fn.value;
					saveActiveScopePreference();
					await refreshWorkspace();
					syncGovHubToActiveScope();
				};
			}
		}

		const filterProg = bySelectId('filter-program');
		const progOpts = `<option value="0">${escHtml(trRuntime('All EE Training Programs'))}</option>`
			+ state.programs.map((p) => `<option value="${Number(p.id)}">${escHtml(p.name)} (${escHtml(p.category)})</option>`).join('');

		if (filterProg) {
			filterProg.innerHTML = progOpts;
			filterProg.onchange = async () => {
				state.activeProgramId = Number(filterProg.value) || 0;
				saveActiveScopePreference();
				await refreshWorkspace();
			};
		}

		syncRegions(filterCont ? filterCont.value : 'ALL_GLOBAL', bySelectId('filter-region'), bySelectId('filter-nation'));
	}

	async function applyJurisdictionScope(scopeType: string, scopeKey: string, { syncGov = false }: { syncGov?: boolean } = {}) {
		const cmap = state.context?.continentMap || {};
		const stype = String(scopeType || '').toLowerCase();
		const skey = String(scopeKey || '').trim();
		let targetCont = state.activeContinent;
		let targetReg = state.activeRegion;
		let targetNat = state.activeNation;

		if (stype === 'global') {
			targetCont = 'ALL_GLOBAL';
			targetReg = 'ALL_CONTINENT';
			targetNat = 'ALL_REGION';
		} else if (stype === 'continent' && skey && cmap[skey]) {
			targetCont = skey;
			targetReg = 'ALL_CONTINENT';
			targetNat = 'ALL_REGION';
		} else if (stype === 'region' && skey) {
			for (const cName of Object.keys(cmap)) {
				if (cmap[cName]?.[skey]) {
					targetCont = cName;
					targetReg = skey;
					targetNat = 'ALL_REGION';
					break;
				}
			}
		} else if (stype === 'nation' && skey) {
			for (const cName of Object.keys(cmap)) {
				for (const rName of Object.keys(cmap[cName] || {})) {
					if ((cmap[cName]?.[rName] || []).includes(skey)) {
						targetCont = cName;
						targetReg = rName;
						targetNat = skey;
						break;
					}
				}
			}
		} else {
			return;
		}

		if (state.activeContinent === targetCont && state.activeRegion === targetReg && state.activeNation === targetNat) {
			return;
		}

		applySavedScopeToFilters({
			continent: targetCont,
			region: targetReg,
			nation: targetNat,
			programId: state.activeProgramId,
		});

		state.activeContinent = bySelectId('filter-continent')?.value || targetCont;
		state.activeRegion = bySelectId('filter-region')?.value || targetReg;
		state.activeNation = bySelectId('filter-nation')?.value || targetNat;
		saveActiveScopePreference();
		await refreshWorkspace();

		const hub = window.EEMTS_GovernanceHub;
		if (syncGov && hub && typeof hub.open === 'function') {
			if (state.activeNation && state.activeNation !== 'ALL_REGION') {
				void hub.open('nation', state.activeNation);
			} else if (state.activeRegion && state.activeRegion !== 'ALL_CONTINENT') {
				void hub.open('region', state.activeRegion);
			} else if (state.activeContinent && state.activeContinent !== 'ALL_GLOBAL') {
				void hub.open('continent', state.activeContinent);
			} else {
				void hub.open('global', 'Global');
			}
		}
	}

	function drilldownToNation(nationName: string): Promise<void> {
		if (!nationName) return Promise.resolve();
		return applyJurisdictionScope('nation', nationName, { syncGov: true });
	}

	function applyProgramBranding() {
		const prog = state.activeProgramId ? getActiveProgram() : null;
		const accent = prog?.data_collection_config?.brand_primary || '#003595';
		document.documentElement.style.setProperty('--ee-active-accent', accent);

		const progChipLogo = byImgId('eemts-active-prog-chip-logo');
		if (progChipLogo) {
			if (prog && prog.logo_url) {
				progChipLogo.src = prog.logo_url;
				progChipLogo.alt = prog.name || '';
				progChipLogo.style.display = 'inline-block';
			} else {
				progChipLogo.style.display = 'none';
			}
		}
		const btnSum = document.getElementById('eemts-filter-btn-summary');
		if (btnSum) {
			const sLbl = state.activeNation !== 'ALL_REGION'
				? state.activeNation
				: (state.activeRegion !== 'ALL_CONTINENT' ? state.activeRegion : (state.activeContinent !== 'ALL_GLOBAL' ? state.activeContinent : 'Global'));
			btnSum.textContent = `${sLbl} · ${prog ? (prog.name || 'All Programs') : 'All Programs'}`;
		}
	}

	function renderInventory() {}

	const telemetryDispatcher = createTelemetryDispatcher(
		() => cfg,
		() => detectDeviceAndBrowser(),
	);

	function flushTelemetryBatch(useBeacon = false) {
		telemetryDispatcher.flush(useBeacon);
	}

	function sendTelemetryBeacon(eventType: string, eventTarget: string) {
		telemetryDispatcher.enqueue(eventType, eventTarget);
	}

	if (!window.__eemtsTelemetryLifecycleBound) {
		window.__eemtsTelemetryLifecycleBound = true;
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'hidden') {
				flushTelemetryBatch(true);
			}
		});
		window.addEventListener('pagehide', () => flushTelemetryBatch(true));
	}

	function renderDashboardUpcomingEvents() {}

	function wireBugReportModal() {
		const openBtn = document.getElementById('prof-report-bug-btn');
		if (!openBtn || openBtn.dataset.wired === '1') return;
		openBtn.dataset.wired = '1';
		openBtn.addEventListener('click', () => {
			window.EEMTS_ReactOverlays?.openBugReport?.();
		});
	}

	function syncGlobalFilterIndicators() {
		let activeCount = 0;
		const fc = bySelectId('filter-continent');
		const fr = bySelectId('filter-region');
		const fn = bySelectId('filter-nation');
		if (fc && !fc.disabled && fc.value && fc.value !== 'ALL_GLOBAL') activeCount++;
		if (fr && !fr.disabled && fr.value && fr.value !== 'ALL_CONTINENT') activeCount++;
		if (fn && !fn.disabled && fn.value && fn.value !== 'ALL_REGION') activeCount++;
		if (Number(state.activeProgramId || 0) > 0) activeCount++;
		if (state.activeYear && state.activeYear !== 'ALL') activeCount++;
		if (state.dateFrom || state.dateTo) activeCount++;

		const resetAllBtn = document.getElementById('btn-reset-all-filters');
		if (resetAllBtn) resetAllBtn.style.display = activeCount > 0 ? 'inline-flex' : 'none';

		const mobBadge = document.getElementById('mobile-filter-count-badge');
		if (mobBadge) {
			mobBadge.textContent = String(activeCount);
			mobBadge.style.display = activeCount > 0 ? 'inline-flex' : 'none';
		}

		const scopeLabel = state.activeNation !== 'ALL_REGION'
			? state.activeNation
			: (state.activeRegion !== 'ALL_CONTINENT'
				? state.activeRegion
				: (state.activeContinent !== 'ALL_GLOBAL' ? state.activeContinent : 'Global'));
		const progObj = state.programs.find((p) => Number(p.id) === Number(state.activeProgramId || 0));
		const progLabel = progObj?.name || 'All Programs';
		let periodLabel = state.activeYear === 'ALL' ? allTimeLabel(state) : `Year ${state.activeYear}`;
		if (state.dateFrom || state.dateTo) {
			periodLabel = `${state.dateFrom || '...'} to ${state.dateTo || '...'}`;
		}
		const sScope = document.getElementById('sticky-scope-label');
		const sProg = document.getElementById('sticky-program-label');
		const sPer = document.getElementById('sticky-period-label');
		if (sScope) sScope.textContent = scopeLabel;
		if (sProg) sProg.textContent = progLabel;
		if (sPer) sPer.textContent = periodLabel;
	}

	function buildAnalyticsInput(wsTimed: Store.RecordItem[], implTimed: Store.RecordItem[]) {
		const scopeLabel = state.activeNation !== 'ALL_REGION'
			? state.activeNation
			: (state.activeRegion !== 'ALL_CONTINENT'
				? state.activeRegion
				: (state.activeContinent !== 'ALL_GLOBAL' ? state.activeContinent : 'Global'));

		let periodLabel = state.activeYear === 'ALL' ? allTimeLabel(state) : `Year ${state.activeYear}`;
		if (state.dateFrom || state.dateTo) {
			periodLabel = `${state.dateFrom || '...'} to ${state.dateTo || '...'}`;
		}

		return {
			workshops: wsTimed,
			implementations: implTimed,
			inventory: state.inventory,
			categoryLabels: getCategoryLabels(),
			scopeLabel,
			periodLabel,
			activeProgramId: state.activeProgramId,
		};
	}

	function currentScopePair(): [ScopeType, string] {
		if (state.activeNation && state.activeNation !== 'ALL_REGION') return ['nation', state.activeNation];
		if (state.activeRegion && state.activeRegion !== 'ALL_CONTINENT') return ['region', state.activeRegion];
		if (state.activeContinent && state.activeContinent !== 'ALL_GLOBAL') return ['continent', state.activeContinent];
		return ['global', 'Global'];
	}

	function activateTabEl(tabEl: HTMLElement | null) {
		if (!tabEl) return;
		window.EEMTS_ReactOverlays?.activateTab?.(tabEl);
	}

	function showTabAction(paneId: string) {
		if (window.EEMTS_ReactOverlays?.showTab?.(paneId)) return;
		activateTabEl(document.getElementById(`tab-btn-${paneId}`));
	}

	function openStoriesViewAction(filterKind: StoryKind = 'all') {
		showTabAction('stories');
		const [stType, stKey] = currentScopePair();
		void window.EEMTS_GovernanceHub?.openStoriesView?.(filterKind, stType, stKey);
	}

	function isReactOwnedPane(paneId: string): boolean {
		return Boolean(document.getElementById(`pane-${paneId}`)?.classList.contains('eemts-react-owned'));
	}

	function renderCurrentViews() {
		const wsTimed = filterByTimeframe(state.workshops, 'startDate', 'endDate');
		const implTimed = filterByTimeframe(state.implementations, 'startDate', 'distDate');

		renderDashboardUpcomingEvents();
		if (!isReactOwnedPane('calendar')) {
			window.EEMTS_CalendarHub?.refresh?.();
		}
		syncGlobalFilterIndicators();
		renderStrategicPlanCard();
		renderInventory();
		renderTables(wsTimed, implTimed);
		renderRestocks();
		emitLegacyEvent('eemts:data-updated', {});

		if (!isReactOwnedPane('analytics')) {
			window.EEMTS_Analytics?.render?.(buildAnalyticsInput(wsTimed, implTimed));
		}
		window.EEMTS_I18N?.translateDomTree?.(document.body);
		syncPortalUrlAndTitle(state);
	}

	function renderTables(..._args: unknown[]) {}
	function renderRestocks() {}
	function loadAdminConsole() {}
	function loadSystemLogs() {}

	function installFrontendErrorCapture() {
		if (window.__eemtsErrHooked) return;
		window.__eemtsErrHooked = true;
		const report = (message: string, source = '', line = 0) => {
			if (!state.context || !navigator.onLine) return;
			fetch(`${cfg.restUrl || ''}/logs/client`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': cfg.nonce || '' },
				credentials: 'same-origin',
				body: JSON.stringify({ level: 'ERROR', message: String(message || 'Uncaught JS Error').slice(0, 400), source: String(source || '').slice(0, 180), line: Number(line) || 0 }),
			}).catch(() => {});
		};
		window.addEventListener('error', (ev) => report(ev.message, ev.filename, ev.lineno));
		window.addEventListener('unhandledrejection', (ev) => report(getErrorMessage(ev.reason, String(ev.reason || 'Unhandled Promise Rejection')), 'promise', 0));
	}

	function detectDeviceAndBrowser(): Store.DeviceBrowserInfo {
		const ua = navigator.userAgent || '';
		const platform = navigator.platform || '';
		const maxTouch = navigator.maxTouchPoints || 0;

		const isIPad = /iPad/i.test(ua) || (platform === 'MacIntel' && maxTouch > 1);
		const isIPhone = /iPhone|iPod/i.test(ua);
		const isIOS = isIPhone || isIPad;
		const isAndroid = /Android/i.test(ua);
		const isAndroidTablet = isAndroid && !/Mobile/i.test(ua);
		const isAndroidPhone = isAndroid && /Mobile/i.test(ua);
		const isTablet = isIPad || isAndroidTablet || /Tablet/i.test(ua);
		const isMobile = isIPhone || isAndroidPhone;
		const isDesktop = !isMobile && !isTablet;
		const isMac = /Mac/i.test(platform) && !isIOS;
		const isWindows = /Win/i.test(platform);

		let deviceLabel = 'Desktop';
		if (isIPhone) deviceLabel = 'iPhone (iOS)';
		else if (isIPad) deviceLabel = 'iPad (iPadOS Tablet)';
		else if (isAndroidPhone) deviceLabel = 'Android Phone';
		else if (isAndroidTablet) deviceLabel = 'Android Tablet';
		else if (isWindows) deviceLabel = 'Windows Desktop';
		else if (isMac) deviceLabel = 'Mac Desktop';

		let browserLabel = 'Browser';
		const isSamsung = /SamsungBrowser/i.test(ua);
		const isEdge = /Edg/i.test(ua);
		const isFirefox = /Firefox|FxiOS/i.test(ua);
		const isChrome = /Chrome|CriOS/i.test(ua) && !isEdge && !isSamsung;
		const isSafari = /Safari/i.test(ua) && !isChrome && !isEdge && !isFirefox && !isSamsung;

		if (isEdge) browserLabel = 'Microsoft Edge';
		else if (isSamsung) browserLabel = 'Samsung Internet';
		else if (isChrome) browserLabel = 'Google Chrome';
		else if (isSafari) browserLabel = 'Safari';
		else if (isFirefox) browserLabel = 'Firefox';

		const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
		return { isIOS, isIPhone, isIPad, isAndroid, isTablet, isMobile, isDesktop, isSafari, isChrome, isEdge, isSamsung, isFirefox, isStandalone, deviceLabel, browserLabel };
	}

	function buildInstallInstructionsHtml(info: Store.DeviceBrowserInfo): { needsCopy: boolean; html: string } {
		const renderSteps = (noteHtml: string, stepsArr: string[]) => `
			${noteHtml ? `<div class="eemts-install-note">${noteHtml}</div>` : ''}
			<ol class="eemts-install-steps">
				${stepsArr.map((s, idx) => `<li><span class="eemts-install-step-num">${idx + 1}</span><div>${s}</div></li>`).join('')}
			</ol>
		`;

		if (info.isIOS && info.isSafari) {
			return {
				needsCopy: false,
				html: renderSteps(
					`Follow these 3 steps in <strong>Safari</strong> on your ${info.isIPad ? 'iPad' : 'iPhone'}:`,
					[
						'Tap the <strong>Share</strong> icon (square with an upward arrow) in Safari’s toolbar.',
						'Scroll down the menu and tap <strong>Add to Home Screen</strong>.',
						'Tap <strong>Add</strong> in the top-right corner to place the EEMTS app on your Home Screen.',
					]
				),
			};
		}

		if (info.isIOS && !info.isSafari) {
			return {
				needsCopy: true,
				html: renderSteps(
					`Apple iOS only supports app installation through <strong>Safari</strong> (you are currently using ${info.browserLabel}).`,
					[
						'Tap <strong>Copy EEMTS Portal Link</strong> below.',
						'Open <strong>Safari</strong>, paste the link in the address bar, and load EEMTS.',
						'Tap the <strong>Share</strong> icon &rarr; <strong>Add to Home Screen</strong> &rarr; <strong>Add</strong>.',
					]
				),
			};
		}

		if (info.isAndroid && info.isFirefox) {
			return {
				needsCopy: false,
				html: renderSteps(
					`Follow these 3 steps in <strong>Firefox</strong> on your ${info.isTablet ? 'Android Tablet' : 'Android Phone'}:`,
					[
						'Tap the <strong>three-dot menu (&vellip;)</strong> in the Firefox address bar.',
						'Tap <strong>Install</strong> (or <strong>Add to Home screen</strong>).',
						'Tap <strong>Add</strong> to confirm and place the EEMTS icon on your Home Screen.',
					]
				),
			};
		}

		if (info.isAndroid) {
			return {
				needsCopy: false,
				html: renderSteps(
					`Follow these 3 steps in <strong>${info.browserLabel}</strong> on your ${info.isTablet ? 'Android Tablet' : 'Android Phone'}:`,
					[
						'Tap the browser menu button (<strong>&vellip;</strong> or <strong>&equiv;</strong>) in the corner.',
						'Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>).',
						'Tap <strong>Install</strong> to place the EEMTS app icon on your Home Screen.',
					]
				),
			};
		}

		if (info.isDesktop && (info.isChrome || info.isEdge)) {
			return {
				needsCopy: false,
				html: renderSteps(
					`Install EEMTS as a standalone desktop app in <strong>${info.browserLabel}</strong>:`,
					[
						'Select the <strong>Install icon</strong> (monitor with a down-arrow) on the right side of the browser address bar.',
						`Or open the <strong>${info.browserLabel} menu (&vellip;)</strong> &rarr; <strong>${info.isEdge ? 'Apps' : 'Cast, save, and share'}</strong> &rarr; <strong>Install EEMTS</strong>.`,
						'Select <strong>Install</strong> to open EEMTS in its own desktop window and taskbar icon.',
					]
				),
			};
		}

		if (info.isDesktop && info.isSafari) {
			return {
				needsCopy: false,
				html: renderSteps(
					'Install EEMTS directly to your Mac Dock using <strong>Safari</strong>:',
					[
						'Select <strong>File</strong> in the top macOS menu bar.',
						'Select <strong>Add to Dock…</strong>.',
						'Select <strong>Add</strong> to place the EEMTS app icon on your Dock.',
					]
				),
			};
		}

		// Desktop Firefox or other browsers without native Web App install prompts
		return {
			needsCopy: true,
			html: renderSteps(
				`<strong>${info.browserLabel}</strong> on ${info.deviceLabel} does not support direct web app installation. Use <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong> to install EEMTS:`,
				[
					'Select <strong>Copy EEMTS Portal Link</strong> below.',
					'Open <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong> and paste the link into the address bar.',
					'Select the <strong>Install icon</strong> on the right side of the address bar (or select <strong>Install App</strong> on your dashboard).',
				]
			),
		};
	}

	let pwaSwRegistered = false;

	function logPwaDiagnostic(level: string, message: string) {
		if (!state.context || !navigator.onLine) return;
		fetch(`${cfg.restUrl || ''}/logs/client`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': cfg.nonce || '' },
			credentials: 'same-origin',
			body: JSON.stringify({
				level,
				message: `[PWA] ${String(message)}`.slice(0, 400),
				source: 'pwa-installer',
				line: 0,
			}),
		}).catch(() => {});
	}

	async function initPwa() {
		const info = detectDeviceAndBrowser();
		const swUrl = typeof cfg.pwaSwUrl === 'string' ? cfg.pwaSwUrl : '';
		if (!pwaSwRegistered && 'serviceWorker' in navigator && swUrl) {
			pwaSwRegistered = true;
			navigator.serviceWorker.addEventListener('controllerchange', () => {
				logPwaDiagnostic('INFO', 'Service Worker updated to v' + (cfg.version || 'latest'));
			});
			navigator.serviceWorker.register(swUrl, { scope: '/' })
				.then((r) => {
					logPwaDiagnostic('INFO', `Service Worker active (scope: ${r.scope})`);
					let swUpdatePrompted = false;
					const promptSwUpdate = (worker: ServiceWorker | null) => {
						if (!worker || swUpdatePrompted) return;
						swUpdatePrompted = true;
						window.EEMTS_UI?.toast('A newer version of EEMTS is ready.', 'primary', 20000, {
							title: 'System Update',
							dedupeKey: 'eemts-sw-update',
							actionLabel: 'Refresh Now',
							busyLabel: 'Updating...',
							onAction: async () => {
								try {
									if (worker && worker.state !== 'redundant') {
										worker.postMessage({ type: 'SKIP_WAITING' });
									}
									if (r && r.waiting) {
										r.waiting.postMessage({ type: 'SKIP_WAITING' });
									}
								} catch { /* ignore */ }
								try {
									if ('caches' in window) {
										const keys = await caches.keys();
										await Promise.all(keys.filter((k) => k.startsWith('eemts-')).map((k) => caches.delete(k)));
									}
								} catch { /* ignore */ }
								try {
									const u = new URL(window.location.href);
									u.searchParams.set('_v', String(Date.now()));
									window.location.replace(u.toString());
								} catch {
									window.location.reload();
								}
							},
						});
					};
					if (r.waiting && navigator.serviceWorker.controller) {
						promptSwUpdate(r.waiting);
					}
					r.addEventListener('updatefound', () => {
						const nw = r.installing;
						if (!nw) return;
						nw.addEventListener('statechange', () => {
							if (nw.state === 'installed' && navigator.serviceWorker.controller) {
								promptSwUpdate(nw);
							}
						});
					});
				})
				.catch((err: unknown) => {
					logPwaDiagnostic('CAUTION', `SW root-scope register failed (${getErrorMessage(err, String(err))}); retrying default scope`);
					navigator.serviceWorker.register(swUrl)
						.then((r2) => logPwaDiagnostic('INFO', `Service Worker active (fallback scope: ${r2.scope})`))
						.catch((err2: unknown) => logPwaDiagnostic('ERROR', `Service Worker registration failed: ${getErrorMessage(err2, String(err2))}`));
				});
		}

		const detectInstalledOnThisDevice = async (): Promise<boolean> => {
			if (
				info.isStandalone
				|| window.matchMedia('(display-mode: window-controls-overlay)').matches
				|| window.matchMedia('(display-mode: minimal-ui)').matches
			) {
				return true;
			}
			if (typeof navigator.getInstalledRelatedApps === 'function') {
				try {
					const apps = await navigator.getInstalledRelatedApps();
					if (Array.isArray(apps) && apps.length > 0) {
						return true;
					}
				} catch { /* ignore */ }
			}
			return false;
		};

		if ('serviceWorker' in navigator && !window.__eemtsSwMsgBound) {
			window.__eemtsSwMsgBound = true;
			navigator.serviceWorker.addEventListener('message', (ev: MessageEvent<{ type?: string }>) => {
				if (ev.data && ev.data.type === 'EEMTS_TRIGGER_SYNC' && window.EEMTS_Offline?.flushQueue) {
					void window.EEMTS_Offline.flushQueue(
						(endpoint: string, payload: unknown) => apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) }),
						() => { void refreshWorkspace(); }
					);
				}
			});
		}

		const heroBtn = document.getElementById('btn-hero-install-app');
		const isAlreadyInstalled = await detectInstalledOnThisDevice();
		if (isAlreadyInstalled && heroBtn) {
			heroBtn.style.setProperty('display', 'none', 'important');
			return;
		}
		if (heroBtn) {
			heroBtn.style.removeProperty('display');
		}

		const iconEl = document.getElementById('btn-hero-install-icon');
		if (iconEl) {
			const iconName = info.isMobile ? 'smartphone' : (info.isTablet ? 'tablet' : 'monitor-down');
			iconEl.setAttribute('data-lucide', iconName);
			window.lucide?.createIcons?.();
		}

		if (!window.__eemtsAppInstalledBound) {
			window.__eemtsAppInstalledBound = true;
			window.addEventListener('appinstalled', () => {
				deferredPwaPrompt = null;
				try { localStorage.setItem('eemts_pwa_installed', '1'); } catch { /* ignore */ }
				const hb = document.getElementById('btn-hero-install-app');
				if (hb) hb.style.setProperty('display', 'none', 'important');
				logPwaDiagnostic('INFO', `App installed successfully on ${info.deviceLabel} (${info.browserLabel})`);
				window.EEMTS_UI?.toast('EEMTS App installed successfully!', 'success');
			});
		}

		const triggerNativeOrGuide = async () => {
			const isHttps = window.location.protocol === 'https:' || window.location.hostname === 'localhost';
			const swReady = ('serviceWorker' in navigator && navigator.serviceWorker.controller) ? 'controlled' : (('serviceWorker' in navigator) ? 'registered' : 'unsupported');

			if (deferredPwaPrompt) {
				try {
					logPwaDiagnostic('INFO', `Install App selected -> invoking native prompt on ${info.deviceLabel} (${info.browserLabel}) | HTTPS:${isHttps} | SW:${swReady}`);
					await deferredPwaPrompt.prompt();
					const choice = deferredPwaPrompt.userChoice ? await deferredPwaPrompt.userChoice : undefined;
					logPwaDiagnostic('INFO', `Native install prompt outcome: ${choice?.outcome || 'dismissed'}`);
					if (choice && choice.outcome === 'accepted') {
						deferredPwaPrompt = null;
						return;
					}
				} catch (err: unknown) {
					logPwaDiagnostic('ERROR', `Native install prompt error: ${getErrorMessage(err, String(err))}`);
				}
			} else {
				logPwaDiagnostic('CAUTION', `Install App selected -> native prompt unavailable on ${info.deviceLabel} (${info.browserLabel}) | HTTPS:${isHttps} | SW:${swReady} — showing device install guide`);
			}

			const guide = buildInstallInstructionsHtml(info);
			if (window.EEMTS_ReactOverlays?.openInstallGuide?.({
				deviceLabel: info.deviceLabel,
				browserLabel: info.browserLabel,
				stepsHtml: guide.html,
				hasNativePrompt: Boolean(deferredPwaPrompt),
				needsCopy: Boolean(guide.needsCopy),
				onTriggerNative: triggerNativeOrGuide,
			})) return;
			const badgeEl = document.getElementById('eemts-pwa-device-badge');
			const stepsEl = document.getElementById('eemts-pwa-device-steps');
			const nativeBox = document.getElementById('eemts-pwa-native-box');
			const copyWrap = document.getElementById('eemts-pwa-copy-wrap');
			if (badgeEl) badgeEl.textContent = `${info.deviceLabel} • ${info.browserLabel}`;
			if (stepsEl) stepsEl.innerHTML = guide.html;
			if (nativeBox) nativeBox.style.display = deferredPwaPrompt ? 'block' : 'none';
			if (copyWrap) copyWrap.style.display = guide.needsCopy ? 'block' : 'none';
			window.lucide?.createIcons?.();

			logPwaDiagnostic('ERROR', 'Install dialog unavailable.');
		};

		if (heroBtn && !heroBtn.dataset.pwaBound) {
			heroBtn.dataset.pwaBound = '1';
			heroBtn.addEventListener('click', triggerNativeOrGuide);
		}
		const trigBtn = document.getElementById('eemts-pwa-trigger-btn');
		if (trigBtn && !trigBtn.dataset.pwaBound) {
			trigBtn.dataset.pwaBound = '1';
			trigBtn.addEventListener('click', triggerNativeOrGuide);
		}
		const copyBtn = document.getElementById('eemts-pwa-copy-link-btn');
		if (copyBtn && !copyBtn.dataset.pwaBound) {
			copyBtn.dataset.pwaBound = '1';
			copyBtn.addEventListener('click', async () => {
				try {
					await navigator.clipboard.writeText(window.location.href);
					window.EEMTS_UI?.toast('EEMTS portal link copied! Paste it into Chrome, Edge, or Safari.', 'success');
				} catch {
					window.EEMTS_UI?.toast('Copy the address from your browser bar to open EEMTS in Chrome, Edge, or Safari.', 'primary');
				}
			});
		}
	}

	async function loadNotifications() {}

	function applyAvatarToNavbar(profile: Store.UserProfile | null | undefined) {
		const imgEl = byImgId('eemts-avatar-img');
		const initEl = document.getElementById('eemts-avatar-initials');
		const badge = document.getElementById('eemts-user-badge');
		const mn = document.getElementById('eemts-user-menu-name');
		if (!profile) return;
		if (profile.avatarUrl && imgEl) {
			imgEl.src = profile.avatarUrl;
			imgEl.style.display = 'inline-block';
			if (initEl) initEl.style.display = 'none';
		} else {
			if (imgEl) imgEl.style.display = 'none';
			if (initEl) initEl.style.display = 'inline-flex';
		}
		if (profile.fullName) {
			const first = profile.firstName || profile.fullName.split(/\s+/)[0] || '';
			if (badge) badge.textContent = first;
			if (mn) mn.textContent = profile.fullName;
		}
	}

	async function openProfileModal() {
		window.EEMTS_ReactOverlays?.openProfile?.();
	}

	function renderStrategicPlanCard() {}

	function openStrategicPlanModal() {
		window.EEMTS_ReactOverlays?.openStrategicPlan?.();
	}

	function openManageProgramsModal() {
		window.EEMTS_ReactOverlays?.openManagePrograms?.();
	}

	const drawerLayerStack: Store.DrawerLayerEntry[] = [];

	function animateDrawerBodyTransition(bodyEl: HTMLElement | null, direction = 'forward') {
		if (!bodyEl) return;
		bodyEl.scrollTop = 0;
		bodyEl.classList.remove('eemts-drawer-anim-fwd', 'eemts-drawer-anim-back');
		void bodyEl.offsetWidth;
		bodyEl.classList.add(direction === 'back' ? 'eemts-drawer-anim-back' : 'eemts-drawer-anim-fwd');
	}

	function syncDrawerBackButton() {
		const backBtn = document.getElementById('eemtsRecordDrawerBackBtn');
		if (!backBtn) return;
		backBtn.style.display = drawerLayerStack.length > 0 ? 'inline-flex' : 'none';
		if (!backBtn.dataset.backBound) {
			backBtn.dataset.backBound = '1';
			backBtn.addEventListener('click', () => {
				const prev = drawerLayerStack.pop();
				syncDrawerBackButton();
				if (!prev) return;
				if (prev.view === 'record') {
					openRecordDetailDrawer(prev.type, prev.code, { fromBack: true });
				} else if (prev.view === 'cohort' && window.EEMTS_Drilldown?.open) {
					window.EEMTS_Drilldown.open(prev.spec, { fromBack: true });
				}
			});
		}
	}

	function openRecordDetailDrawer(type: string, code: string, opts: { fromBack?: boolean; pushSpec?: DrilldownSpec } = {}) {
		if (!opts.fromBack && window.EEMTS_ReactOverlays?.openRecord) {
			window.EEMTS_ReactOverlays.openRecord(type as RecordType, code, opts.pushSpec ? { pushSpec: opts.pushSpec } : undefined);
		}
	}

	window.EEMTS_Drilldown = {
		open(spec: DrilldownSpec, opts: Record<string, unknown> = {}) {
			if (!opts.fromBack && window.EEMTS_ReactOverlays?.openDrilldown) {
				window.EEMTS_ReactOverlays.openDrilldown(spec);
			}
		},
	};
	window.EEMTS_OpenRecordDrawer = openRecordDetailDrawer;

	function openRecordStoryManager(type: string, code: string, progCfg: Record<string, unknown>, canEdit?: boolean): Promise<void> {
		return window.EEMTS_Stories?.openStoryManager?.(
			type,
			code,
			(t: string, c: string) => apiFetch(`/stories/${t}/${encodeURIComponent(c)}`),
			(mediaId: number | string) => apiFetch(`/stories/media/${mediaId}`, { method: 'DELETE' }),
			async (t: string, c: string, bundles: unknown[]) => {
				await apiFetch(`/stories/${t}/${encodeURIComponent(c)}`, { method: 'POST', body: JSON.stringify({ stories: bundles }) });
			},
			() => { void refreshWorkspace(); },
			progCfg,
			canEdit
		) || Promise.resolve();
	}

	async function quickStatusAction(type: string, code: string, nextStatus: string) {
		if (type === 'implementation' && nextStatus === 'Graduated') {
			const implRow = state.implementations.find((i) => i.code === code);
			if (implRow) {
				window.EEMTS_Modals?.openImplementationModal?.(implRow, implRow.programId, implRow.nation, { forceStatus: 'Graduated' });
				return;
			}
		}
		try {
			const res = await apiFetch<Store.ApiResponseBase>(`/records/${type}/status`, {
				method: 'POST',
				body: JSON.stringify({ code, status: nextStatus }),
			});
			if (res && res.requiresStory) {
				window.EEMTS_UI?.toast(res.message || 'Please add a field story & photo first.', 'warning');
				const row = (type === 'workshop' ? state.workshops : state.implementations).find((r) => r.code === code);
				const progCfg = state.programs.find((p) => Number(p.id) === Number(row?.programId))?.story_collection_config || {};
				await openRecordStoryManager(type, code, progCfg, true);
			} else {
				window.EEMTS_UI?.toast(`${code} marked ${nextStatus}.`, 'success');
				await refreshWorkspace();
			}
		} catch (err: unknown) {
			window.EEMTS_UI?.toast(getErrorMessage(err, 'Status update failed.'), 'danger');
		}
	}

	function editWorkshopAction(code: string) {
		const row = state.workshops.find((w) => w.code === code);
		if (row) window.EEMTS_Modals?.openWorkshopModal?.(row, row.programId, row.nation);
	}

	function editImplementationAction(code: string) {
		const row = state.implementations.find((i) => i.code === code);
		if (row) window.EEMTS_Modals?.openImplementationModal?.(row, row.programId, row.nation);
	}

	function openStoriesAction(rType: string, rCode: string, progId: number | string) {
		const row = (rType === 'workshop' ? state.workshops : state.implementations).find((r) => r.code === rCode);
		const ctx = state.context || {};
		const myEmail = String(ctx.email || '').toLowerCase().trim();
		const editableNations = Array.isArray(ctx.editableNations) ? ctx.editableNations : [];
		const ndNations = Array.isArray(ctx.ndNations) ? ctx.ndNations : [];
		const inEditableNation = Boolean(ctx.isAdmin) || (row?.nation ? editableNations.includes(row.nation) : false);
		const isOwner = myEmail !== '' && String(row?.createdByEmail || '').toLowerCase() === myEmail;
		const isNdOrContOrAdmin = Boolean(ctx.isAdmin || ctx.isContinentalCommsOrAdmin || (row?.nation ? ndNations.includes(row.nation) : false));
		const canEditStory = inEditableNation && Boolean(ctx.canEnterRecords || ctx.isAdmin) && (isNdOrContOrAdmin || isOwner);
		const progCfg = state.programs.find((p) => Number(p.id) === Number(progId))?.story_collection_config || {};
		void openRecordStoryManager(rType, rCode, progCfg, canEditStory);
	}

	async function deleteRowAction(type: string, code: string, hasStory: boolean) {
		const warnTxt = hasStory
			? `Warning: ${code} has submitted field stories attached. Permanently remove ${type} record ${code}? This action is logged.`
			: `Remove ${type} record ${code}? This action is logged.`;
		if (!(await window.EEMTS_UI?.confirmDialog('Confirm Record Deletion', warnTxt, 'Delete Row', true))) return;
		try {
			await apiFetch(`/records/${type}/${encodeURIComponent(code)}`, { method: 'DELETE' });
			window.EEMTS_UI?.toast(`Deleted ${code}.`, 'success');
			await refreshWorkspace();
		} catch (err: unknown) {
			window.EEMTS_UI?.toast(getErrorMessage(err, 'Deletion denied.'), 'danger');
		}
	}

	async function requestDeleteAction(type: string, code: string) {
		if (!(await window.EEMTS_UI?.confirmDialog('Request Deletion Approval', `Submit a deletion request for ${code}? Your National Director or National Communications Coordinator must approve it.`, 'Request Deletion'))) return;
		try {
			const res = await apiFetch<Store.ApiResponseBase>(`/records/${type}/${encodeURIComponent(code)}/delete-request`, { method: 'POST' });
			window.EEMTS_UI?.toast(res?.message || `Deletion requested for ${code}.`, 'primary');
			await refreshWorkspace();
		} catch (err: unknown) {
			window.EEMTS_UI?.toast(getErrorMessage(err, 'Unable to request deletion.'), 'danger');
		}
	}

	async function rejectDeleteAction(type: string, code: string) {
		try {
			await apiFetch(`/records/${type}/${encodeURIComponent(code)}/reject-delete`, { method: 'POST' });
			window.EEMTS_UI?.toast(`Declined deletion request for ${code}.`, 'success');
			await refreshWorkspace();
		} catch (err: unknown) {
			window.EEMTS_UI?.toast(getErrorMessage(err, 'Unable to decline request.'), 'danger');
		}
	}

	async function setApprovalAction(type: string, code: string, decision: string) {
		await apiFetch(`/records/${type}/approval`, {
			method: 'POST',
			body: JSON.stringify({ code, decision }),
		});
		window.EEMTS_UI?.toast(`${code} marked as ${decision}.`, 'primary');
	}

	async function setArchivedAction(kind: string, code: string, isArchived: boolean) {
		await apiFetch('/stories/archive', {
			method: 'POST',
			body: JSON.stringify({ type: kind, code, isArchived }),
		});
	}

	function exportImplementationsCsv() {
		exportCsv('eemts-implementations.csv', filterByTimeframe(state.implementations, 'startDate', 'distDate'), ['code', 'programName', 'nation', 'semester', 'startDate', 'distDate', 'church', 'location', 'coordName', 'coordPhone', 'coordEmail', 'language', 'targetChildren', 'actualEnrolled', 'gradChildren', 'abIssued', 'abUsed', 'materialsIssuedByNational', 'status', 'approvalStatus', 'continuing', 'haltReason']);
	}

	function exportWorkshopsCsv() {
		exportCsv('eemts-workshops.csv', filterByTimeframe(state.workshops, 'startDate', 'endDate'), ['code', 'programName', 'nation', 'startDate', 'endDate', 'host', 'location', 'language', 'churches', 'participants', 'tbUsed', 'abUsed', 'abImpl', 'traineePaidBooks', 'status', 'approvalStatus']);
	}

	function exportCsv(filename: string, rows: ReadonlyArray<Store.CsvRow>, headers: ReadonlyArray<string>) {
		downloadCsv(filename, rows, headers);
	}

	async function translateActiveRecords() {
		const bag: unknown[] = [];
		if (window.EEMTS_IdentityWall?.getAllTexts) {
			bag.push(...window.EEMTS_IdentityWall.getAllTexts());
		}
		// PRIVACY (6.9.5): only fixed vocabulary goes to machine translation (statuses, programme and
		// material names). Hosts, churches, places and halt reasons are people's data and stay as entered.
		state.workshops.forEach((w) => bag.push(w.status, w.approvalStatus, w.programName));
		state.implementations.forEach((i) => bag.push(i.status, i.approvalStatus, i.programName));
		(state.inventory.byProgram || []).forEach((p) => bag.push(p.programName, p.primaryMaterialName, p.secondaryMaterialName));

		await window.EEMTS_I18N?.translateDynamic?.(bag);
	}

	async function refreshWorkspace() {
		state.isLoading = true;
		emitLegacyEvent('eemts:data-updated', { loading: true });
		applyProgramBranding();
		const nations = getSelectedNations();
		const q = new URLSearchParams();
		nations.forEach((n) => q.append('nations[]', n));
		if (state.activeProgramId) q.set('program_id', String(state.activeProgramId));
		const dataQ = new URLSearchParams(q);
		if (state.loadAllYears) dataQ.set('window', 'all');
		const dataKey = normalizeDataQueryKey(dataQ);
		const rawDataQs = dataQ.toString();
		const dataPath = rawDataQs ? `/data?${rawDataQs}` : '/data';

		const spYear = state.activeYear !== 'ALL' ? state.activeYear : String(new Date().getFullYear());
		const spQ = new URLSearchParams(q);
		spQ.set('year', spYear);
		const cacheKey = `${state.activeContinent}_${state.activeRegion}_${state.activeNation}_${state.activeProgramId}_${spYear}${state.loadAllYears ? '_all' : ''}`;

		try {
			const dataPromise: Promise<Store.DataResponse> = state.scaleMode
				? Promise.resolve({ workshops: [], implementations: [], window: { from: '', olderYears: [] } })
				: apiFetchWithEtag(dataPath, dataKey);
			const [dataRes, invRes, rsRes, spRes, dhRes] = await Promise.all([
				dataPromise,
				apiFetch<Store.InventoryState>(`/inventory?${q.toString()}`),
				apiFetch<Store.ApiResponseBase>('/inventory/restock'),
				apiFetch<StrategicPlanData | null>(`/strategic-plan?${spQ.toString()}`),
				apiFetch<Record<string, unknown>>('/deep-hierarchy').catch(() => ({ zones: [], churches: [], programLevels: [], custody: [] })),
			]);
			state.workshops = dataRes.workshops || [];
			state.implementations = dataRes.implementations || [];
			state.dataWindow = normalizeDataWindow(dataRes.window as { from?: unknown; olderYears?: unknown } | undefined);
			window.EEMTS_DEEP_HIERARCHY = Object.assign({}, dhRes || {}, { workshops: state.workshops });
			state.inventory = invRes || { byProgram: [], totals: {} };
			state.restocks = rsRes.requests || [];
			state.strategicPlan = spRes || null;
			state.hasLoadedData = true;
			state.loadError = '';

			void window.EEMTS_Offline?.saveReadCache?.(cacheKey, {
				workshops: state.workshops,
				implementations: state.implementations,
				dataWindow: state.dataWindow,
				inventory: state.inventory,
				restocks: state.restocks,
				strategicPlan: state.strategicPlan,
			});
		} catch (netErr: unknown) {
			const cached = await window.EEMTS_Offline?.loadReadCache?.(cacheKey);
			if (cached) {
				state.workshops = cached.workshops || [];
				state.implementations = cached.implementations || [];
				state.dataWindow = normalizeDataWindow(cached.dataWindow);
				state.inventory = cached.inventory || { byProgram: [], totals: {} };
				state.restocks = cached.restocks || [];
				state.strategicPlan = cached.strategicPlan || null;
				state.hasLoadedData = true;
				state.loadError = '';
				window.EEMTS_UI?.toast('Loaded cached ministry data for offline viewing.', 'warning');
			} else {
				state.isLoading = false;
				// React screens show this with a Retry button instead of an empty "no records" state.
				state.loadError = getErrorMessage(netErr, 'Please check your connection and try again.');
				emitLegacyEvent('eemts:data-updated', { loading: false });
				throw netErr;
			}
		}

		state.isLoading = false;
		populateYearDropdown();
		await translateActiveRecords();
		renderCurrentViews();
		void loadNotifications();
		if (window.EEMTS_I18N?.getLocale?.() && window.EEMTS_I18N.getLocale() !== 'en-US') {
			void window.EEMTS_I18N.translateDomTree?.(document.getElementById('eemts-workspace'));
		}
	}

	function scopeStorageKey(email: string): string {
		return 'eemts_saved_scope_' + String(email || '').trim().toLowerCase();
	}

	function saveActiveScopePreference() {
		const email = state.context?.email || '';
		if (!email) return;
		try {
			localStorage.setItem(scopeStorageKey(email), JSON.stringify({
				continent: state.activeContinent,
				region: state.activeRegion,
				nation: state.activeNation,
				programId: state.activeProgramId,
			}));
		} catch { /* ignore */ }
	}

	function loadSavedScopePreference(email: string): Store.SavedScopePreference | null {
		if (!email) return null;
		try {
			const raw = localStorage.getItem(scopeStorageKey(email));
			return raw ? (JSON.parse(raw) as Store.SavedScopePreference) : null;
		} catch {
			return null;
		}
	}

	function applySavedScopeToFilters(saved: Store.SavedScopePreference | null) {
		if (!saved) return;
		const filterCont = bySelectId('filter-continent');
		const filterReg = bySelectId('filter-region');
		const filterNat = bySelectId('filter-nation');
		const filterProg = bySelectId('filter-program');

		if (filterCont && saved.continent && Array.from(filterCont.options).some((o) => o.value === saved.continent)) {
			filterCont.value = saved.continent;
			syncRegionAndNationSelects(saved.continent, filterReg, filterNat, saved.region, saved.nation);
		}
		if (filterProg && saved.programId !== undefined && Array.from(filterProg.options).some((o) => Number(o.value) === Number(saved.programId))) {
			filterProg.value = String(saved.programId);
		}
	}

	const IDLE_LIMIT_MS = 30 * 60 * 1000; // 30 minutes of inactivity
	const IDLE_COUNTDOWN_SEC = 60;        // 60 seconds to respond before auto sign-out
	const HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000; // Silent keep-alive every 5 min while active

	let lastActivityAt = Date.now();
	let lastHeartbeatAt = Date.now();
	let idleCheckTimer: ReturnType<typeof setInterval> | null = null;
	let idleCountdownTimer: ReturnType<typeof setInterval> | null = null;
	let idlePromptOpen = false;
	let idleMonitorBound = false;

	async function performSignOut(reasonMsg = '') {
		invalidateDataCache();
		if (idleCheckTimer) { clearInterval(idleCheckTimer); idleCheckTimer = null; }
		if (idleCountdownTimer) { clearInterval(idleCountdownTimer); idleCountdownTimer = null; }
		idlePromptOpen = false;
		const em = state.context?.email;
		if (em) localStorage.removeItem(scopeStorageKey(em));
		sessionStorage.removeItem('eemts_wall_advanced');
		sessionStorage.removeItem('eemts_story_coach_advanced');
		localStorage.removeItem('eemts_last_user_name');
		// Revoke server-side first (while credentials are still attached), then wipe local state.
		try {
			await apiFetch('/auth/logout', { method: 'POST' });
		} catch { /* ignore */ }
		setStoredSessionToken('');
		resetOtpLoginFields({ clearEmail: true, clearCode: true, showEmailStep: true });
		// Purge cached API responses, portal HTML shell, queued ops & drafts so shared devices never leak data.
		try {
			if (window.caches && caches.keys) {
				const cKeys = await caches.keys();
				await Promise.all(cKeys.filter((k) => k.indexOf('eemts-api') === 0 || k.indexOf('eemts-portal') === 0).map((k) => caches.delete(k)));
			}
		} catch { /* ignore */ }
		// The worker also holds the signed-in portal page in its shell cache: ask it to drop that too.
		try {
			if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
				navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_API_CACHE' });
			}
		} catch { /* ignore */ }
		try {
			if (window.EEMTS_Offline && typeof window.EEMTS_Offline.clearAllUserData === 'function') {
				await window.EEMTS_Offline.clearAllUserData();
			} else if (window.EEMTS_Offline && typeof window.EEMTS_Offline.clearReadCache === 'function') {
				await window.EEMTS_Offline.clearReadCache();
			}
		} catch { /* ignore */ }
		if (reasonMsg) {
			try { sessionStorage.setItem('eemts_signout_notice', reasonMsg); } catch { /* ignore */ }
		}
		window.location.reload();
	}

	function sendSilentHeartbeat() {
		if (!state.context || !navigator.onLine) return;
		lastHeartbeatAt = Date.now();
		apiFetch<Store.ApiResponseBase>('/auth/heartbeat', { method: 'POST' })
			.then((r) => { if (r && r.restNonce) cfg.nonce = r.restNonce; })
			.catch(() => {});
	}

	async function extendSessionHeartbeat(): Promise<void> {
		try {
			const hbRes = await apiFetch<Store.ApiResponseBase>('/auth/heartbeat', { method: 'POST' });
			if (hbRes && hbRes.restNonce) cfg.nonce = hbRes.restNonce;
			idlePromptOpen = false;
			lastActivityAt = Date.now();
			lastHeartbeatAt = Date.now();
			window.EEMTS_UI?.toast('Session extended for another 30 minutes.', 'success');
		} catch (err: unknown) {
			const status = getErrorStatus(err);
			if (status === 401 || status === 403) {
				void performSignOut('Your session expired. Please sign in again.');
			} else {
				idlePromptOpen = false;
				lastActivityAt = Date.now();
				window.EEMTS_UI?.toast('Connection slow — continuing session locally and will re-sync shortly.', 'warning');
			}
		}
	}

	function showInactivityPrompt() {
		if (idlePromptOpen) return;
		idlePromptOpen = true;
		if (window.EEMTS_ReactOverlays?.openSessionTimeout) {
			const handled = window.EEMTS_ReactOverlays.openSessionTimeout({
				totalSeconds: IDLE_COUNTDOWN_SEC,
				onContinue: () => extendSessionHeartbeat(),
				onSignOut: (reason: string) => {
					idlePromptOpen = false;
					void performSignOut(reason || '');
				},
			});
			if (handled) return;
		}
		let remaining = IDLE_COUNTDOWN_SEC;
		const cdEl = document.getElementById('eemts-idle-countdown');
		const fillEl = document.getElementById('eemts-idle-progress-fill');
		if (cdEl) cdEl.textContent = String(remaining);
		if (fillEl) fillEl.style.width = '100%';

		if (idleCountdownTimer !== null) clearInterval(idleCountdownTimer);
		idleCountdownTimer = setInterval(() => {
			if (!idlePromptOpen) {
				if (idleCountdownTimer !== null) clearInterval(idleCountdownTimer);
				idleCountdownTimer = null;
				return;
			}
			remaining -= 1;
			if (cdEl) cdEl.textContent = String(Math.max(0, remaining));
			if (fillEl) fillEl.style.width = `${Math.max(0, (remaining / IDLE_COUNTDOWN_SEC) * 100)}%`;
			if (remaining <= 0) {
				if (idleCountdownTimer !== null) clearInterval(idleCountdownTimer);
				idleCountdownTimer = null;
				void performSignOut('You were signed out automatically after 30 minutes of inactivity.');
			}
		}, 1000);
	}

	function initInactivityMonitor() {
		lastActivityAt = Date.now();
		lastHeartbeatAt = Date.now();

		const markActive = () => {
			if (idlePromptOpen) return; // Require explicit Continue/Sign Out once modal is open
			const now = Date.now();
			if (now - lastActivityAt < 10000) return; // Throttle to 10s
			lastActivityAt = now;

			if (now - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS && navigator.onLine) {
				sendSilentHeartbeat();
			}
		};

		if (!idleMonitorBound) {
			idleMonitorBound = true;
			['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'].forEach((evt) => {
				window.addEventListener(evt, markActive, { passive: true });
			});

			document.addEventListener('visibilitychange', () => {
				if (document.visibilityState !== 'visible' || !state.context || idlePromptOpen) return;
				const now = Date.now();
				const idleFor = now - lastActivityAt;
				if (idleFor >= IDLE_LIMIT_MS) {
					showInactivityPrompt();
				} else if (now - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
					sendSilentHeartbeat();
				}
			});

			document.getElementById('eemts-idle-continue-btn')?.addEventListener('click', async () => {
				// Immediately halt countdown so it can never expire while the heartbeat request is in flight
				if (idleCountdownTimer !== null) { clearInterval(idleCountdownTimer); idleCountdownTimer = null; }
				const btn = byButtonId('eemts-idle-continue-btn');
				if (btn) { btn.disabled = true; btn.textContent = 'Continuing...'; }
				try {
					await extendSessionHeartbeat();
				} finally {
					if (btn) { btn.disabled = false; btn.textContent = 'Continue Session'; }
				}
			});

			document.getElementById('eemts-idle-signout-btn')?.addEventListener('click', () => {
				void performSignOut('');
			});
		}

		if (idleCheckTimer) clearInterval(idleCheckTimer);
		idleCheckTimer = setInterval(() => {
			if (!state.context || idlePromptOpen) return;
			const now = Date.now();
			const idleFor = now - lastActivityAt;
			if (idleFor >= IDLE_LIMIT_MS) {
				showInactivityPrompt();
			} else if (now - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS && navigator.onLine) {
				// Keep server session synchronized with client idle window while user hasn't hit 30 min
				sendSilentHeartbeat();
			}
		}, 15000);
	}

	function enterPortal(ctx: Store.UserContext, { advanceWallSlide = false }: { advanceWallSlide?: boolean } = {}) {
		state.context = ctx;
		emitLegacyEvent('eemts:context-ready', { context: ctx });
		bumpClientSessionExpiry();
		state.profile = ctx.profile || null;
		applyAvatarToNavbar(state.profile);
		setElDisplay('eemts-auth-screen', 'none');
		const topNavEl = document.getElementById('eemts-top-navbar');
		if (topNavEl) {
			topNavEl.style.display = 'block';
			syncTopbarHeightVar();
			if (window.ResizeObserver && !window.__eemtsTopbarRo) {
				window.__eemtsTopbarRo = new ResizeObserver(() => syncTopbarHeightVar());
				window.__eemtsTopbarRo.observe(topNavEl);
			}
		}
		setElDisplay('eemts-workspace', 'block');
		setElDisplay('eemts-portal-footer', 'block');
		setElDisplay('eemts-mobile-bottom-nav', '');

		window.EEMTS_IdentityWall?.init?.(8500, { advanceSlide: Boolean(advanceWallSlide) });
		window.EEMTS_StoryCoach?.init?.({ advanceSlide: Boolean(advanceWallSlide) });
		const govHub = window.EEMTS_GovernanceHub as GovernanceHubRuntime | undefined;
		govHub?.init?.();
		if (!window.__eemtsScopeBridgeBound) {
			window.__eemtsScopeBridgeBound = true;
			window.addEventListener('eemts:scope-changed', (ev: Event) => {
				const d = (ev as CustomEvent<{ source?: string; scopeType?: string; scopeKey?: string }>).detail || {};
				if (d.source === 'governance' && d.scopeType) {
					void applyJurisdictionScope(d.scopeType, d.scopeKey || '', { syncGov: false });
				}
			});
		}
		window.EEMTS_CalendarHub?.init?.({
			getWorkshops: () => state.workshops,
			getImplementations: () => state.implementations,
			getPrograms: () => state.programs,
			getActiveProgramId: () => state.activeProgramId,
			getContext: () => state.context || {},
		});
		document.querySelectorAll('#eemtsMainTabs button[role="tab"]').forEach((tabEl) => {
			tabEl.addEventListener('eemts:tab-shown', (ev: Event) => {
				const target = ev.target as HTMLElement | null;
				const tabId = target?.id || '';
				const isDashboardTab = (tabId === 'tab-btn-analytics');
				const isGovTab = (tabId === 'tab-btn-restocks');
				const isStoriesTab = (tabId === 'tab-btn-stories');
				const isCalTab = (tabId === 'tab-btn-calendar');
				const greetTitleEl = document.getElementById('eemts-greeting-title');
				if (greetTitleEl) greetTitleEl.style.display = isDashboardTab ? '' : 'none';
				const topUpEl = document.getElementById('eemts-dashboard-upcoming-events-section');
				if (topUpEl) topUpEl.style.display = isDashboardTab ? '' : 'none';
				const filtEl = document.getElementById('eemts-main-filter-bar-wrap');
				if (filtEl) filtEl.style.display = (isGovTab || isStoriesTab || isCalTab) ? 'none' : '';
				if ((isGovTab || isStoriesTab) && govHub?.setProgramFilter) {
					govHub.setProgramFilter(state.activeProgramId);
				}
				syncMobileNav(tabId);
				window.EEMTS_UI?.haptic?.('tap');
				const targetName = (target?.textContent || '').trim() || 'Dashboard';
				sendTelemetryBeacon('tab_view', targetName);
			});
		});

		// URL Deep-Linking (Tab & Geographic Scope Persistence + Browser Back/Forward)
		const syncPortalUrl = () => syncPortalUrlAndTitle(state);

		document.querySelectorAll('#eemtsMainTabs button[role="tab"]').forEach((tabEl) => {
			tabEl.addEventListener('eemts:tab-shown', syncPortalUrl);
		});

		try {
			const initUrl = new URL(window.location.href);
			if (advanceWallSlide && initUrl.searchParams.get('deeplink') !== '1') {
				// Every interactive sign-in lands on the Dashboard by default
				activateTabEl(document.getElementById('tab-btn-analytics'));
				initUrl.searchParams.set('tab', 'analytics');
				initUrl.searchParams.delete('action');
				window.history.replaceState({}, '', initUrl.toString());
				window.scrollTo({ top: 0, behavior: 'instant' });
			} else {
				const urlTab = initUrl.searchParams.get('tab');
				const urlScope = initUrl.searchParams.get('scope');
				const urlKey = initUrl.searchParams.get('key');
				const urlAction = initUrl.searchParams.get('action');
				if (urlScope && urlKey && govHub?.open) {
					void govHub.open(urlScope as ScopeType, urlKey);
				}
				if (urlTab) {
					activateTabEl(document.getElementById(`tab-btn-${urlTab}`));
				}
				if (urlAction === 'new-ws' && window.EEMTS_Modals) {
					setTimeout(() => window.EEMTS_Modals?.openWorkshopModal?.(null, state.activeProgramId, state.activeNation), 300);
				} else if (urlAction === 'new-impl' && window.EEMTS_Modals) {
					setTimeout(() => window.EEMTS_Modals?.openImplementationModal?.(null, state.activeProgramId, state.activeNation), 300);
				}
			}
		} catch { /* ignore */ }

		// Command Search (Ctrl/Cmd + K)
		const openCommandSearch = () => {
			window.EEMTS_ReactOverlays?.openCommandSearch?.();
		};
		document.getElementById('eemts-cmd-search-btn')?.addEventListener('click', openCommandSearch);
		document.addEventListener('keydown', (e) => {
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
				e.preventDefault();
				openCommandSearch();
			}
		});

		wireBugReportModal();
		sendTelemetryBeacon('session_start', 'Dashboard');
		initInactivityMonitor();
		void initPwa();
		window.EEMTS_Analytics?.wireStaticControls?.({
			onNationDrilldown: (nationName: string) => drilldownToNation(nationName),
		});

		const badge = document.getElementById('eemts-user-badge');
		const logoutBtn = document.getElementById('eemts-logout-btn');
		const firstName = (ctx.name || 'Leader').trim().split(/\s+/)[0] || 'Leader';
		const hr = new Date().getHours();
		const salutation = hr < 12 ? 'Good morning' : (hr < 18 ? 'Good afternoon' : 'Good evening');
		const greetEl = document.getElementById('eemts-greeting-title');
		if (greetEl) greetEl.textContent = `${salutation}, ${firstName}!`;

		const initialsEl = document.getElementById('eemts-avatar-initials');
		if (initialsEl) {
			const parts = (ctx.name || 'EE').trim().split(/\s+/);
			initialsEl.textContent = ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase() || 'EE';
		}

		if (badge) {
			badge.textContent = firstName;
			const mn = document.getElementById('eemts-user-menu-name');
			const mr = document.getElementById('eemts-user-menu-role');
			if (mn) mn.textContent = ctx.name || '';
			if (mr) mr.textContent = ctx.role || '';
		}
		if (logoutBtn) {
			logoutBtn.style.display = 'inline-block';
			logoutBtn.onclick = () => { void performSignOut(''); };
		}

		const canAdmin = Boolean(ctx.isAdmin || ctx.canManageUsers || ctx.capabilities?.can_manage_users);
		const adminTab = document.getElementById('nav-item-admin');
		if (adminTab) adminTab.style.display = canAdmin ? 'block' : 'none';
		const brandHome = document.getElementById('eemts-brand-home');
		if (brandHome && !brandHome.dataset.boundHome) {
			brandHome.dataset.boundHome = '1';
			brandHome.addEventListener('click', (ev) => {
				ev.preventDefault();
				showTabAction('analytics');
				window.scrollTo({ top: 0, behavior: 'smooth' });
			});
		}

		// Enforce strict role visibility for entry & book/restock buttons
		const canEnter = Boolean(ctx.canEnterRecords || ctx.isAdmin);
		const canBooks = Boolean(ctx.canRequestBooks || ctx.isAdmin);
		const canHfk = Boolean(ctx.canRequestHfkRestock || ctx.isAdmin);
		const setElVis = (el: HTMLElement | null, visible: boolean) => {
			if (el) el.style.setProperty('display', visible ? '' : 'none', visible ? '' : 'important');
		};
		setElVis(document.getElementById('btn-hero-new-record-wrap'), canEnter);
		setElVis(document.getElementById('btn-hero-add-ws'), canEnter);
		setElVis(document.getElementById('btn-hero-add-impl'), canEnter);
		setElVis(document.getElementById('btn-tab-add-books'), canBooks);
		setElVis(document.getElementById('btn-open-restock-tab'), canHfk);
		const mbnQuick = document.getElementById('mbn-btn-quick');
		if (mbnQuick) mbnQuick.style.display = (canEnter || canBooks || canHfk) ? '' : 'none';

		state.activeContinent = bySelectId('filter-continent')?.value || 'ALL_GLOBAL';
		state.activeRegion = bySelectId('filter-region')?.value || 'ALL_CONTINENT';
		state.activeNation = bySelectId('filter-nation')?.value || 'ALL_REGION';
		state.activeProgramId = Number(bySelectId('filter-program')?.value || 0);

		// Global Year & Custom Date Range Filter bindings
		document.getElementById('filter-year')?.addEventListener('change', (e: Event) => {
			const picked = (e.target as HTMLSelectElement).value;
			const loadOlder = needsOlderYears(state, picked, '');
			state.activeYear = picked === 'ALL_HISTORY' ? 'ALL' : picked;
			window.EEMTS_CalendarHub?.jumpToDate?.(state.activeYear);
			emitLegacyEvent('eemts:calendar-jump', { target: state.activeYear });
			if (loadOlder) {
				state.loadAllYears = true;
				refreshWorkspace().catch(() => {});
				return;
			}
			renderCurrentViews();
		});
		document.getElementById('filter-date-from')?.addEventListener('change', (e: Event) => {
			state.dateFrom = (e.target as HTMLInputElement).value;
			const dtEl = byInputId('filter-date-to');
			if (state.dateFrom && state.dateTo && state.dateFrom > state.dateTo) {
				state.dateTo = state.dateFrom;
				if (dtEl) dtEl.value = state.dateTo;
				window.EEMTS_UI?.toast('Adjusted end date to match start date.', 'info');
			}
			window.EEMTS_CalendarHub?.jumpToDate?.(state.dateFrom);
			emitLegacyEvent('eemts:calendar-jump', { target: state.dateFrom });
			if (needsOlderYears(state, '', state.dateFrom)) {
				state.loadAllYears = true;
				refreshWorkspace().catch(() => {});
				return;
			}
			renderCurrentViews();
		});
		document.getElementById('filter-date-to')?.addEventListener('change', (e: Event) => {
			state.dateTo = (e.target as HTMLInputElement).value;
			const dfEl = byInputId('filter-date-from');
			if (state.dateFrom && state.dateTo && state.dateTo < state.dateFrom) {
				state.dateFrom = state.dateTo;
				if (dfEl) dfEl.value = state.dateFrom;
				window.EEMTS_UI?.toast('Adjusted start date to match end date.', 'info');
			}
			renderCurrentViews();
		});
		document.getElementById('btn-reset-all-filters')?.addEventListener('click', () => {
			state.activeYear = 'ALL';
			state.dateFrom = '';
			state.dateTo = '';
			state.activeProgramId = 0;
			const fy = bySelectId('filter-year');
			const df = byInputId('filter-date-from');
			const dt = byInputId('filter-date-to');
			const fp = bySelectId('filter-program');
			if (fy) fy.value = 'ALL';
			if (df) df.value = '';
			if (dt) dt.value = '';
			if (fp) fp.value = '0';

			const fc = bySelectId('filter-continent');
			const fr = bySelectId('filter-region');
			const fn = bySelectId('filter-nation');
			if (fc && !fc.disabled && Array.from(fc.options).some((o) => o.value === 'ALL_GLOBAL')) {
				fc.value = 'ALL_GLOBAL';
				fc.dispatchEvent(new Event('change'));
			} else if (fr && !fr.disabled && Array.from(fr.options).some((o) => o.value === 'ALL_CONTINENT')) {
				fr.value = 'ALL_CONTINENT';
				fr.dispatchEvent(new Event('change'));
			} else if (fn && !fn.disabled && Array.from(fn.options).some((o) => o.value === 'ALL_REGION')) {
				fn.value = 'ALL_REGION';
				fn.dispatchEvent(new Event('change'));
			} else {
				void refreshWorkspace();
			}
		});

		document.getElementById('btn-reset-dates')?.addEventListener('click', (ev: Event) => {
			const rBtn = ev.currentTarget as HTMLElement | null;
			if (rBtn) { rBtn.classList.remove('is-spinning'); void rBtn.offsetWidth; rBtn.classList.add('is-spinning'); }
			state.activeYear = 'ALL';
			state.dateFrom = '';
			state.dateTo = '';
			const fy = bySelectId('filter-year');
			const df = byInputId('filter-date-from');
			const dt = byInputId('filter-date-to');
			if (fy) fy.value = 'ALL';
			if (df) df.value = '';
			if (dt) dt.value = '';
			renderCurrentViews();
		});

		document.getElementById('tab-btn-analytics')?.addEventListener('eemts:tab-shown', () => { if (!isReactOwnedPane('analytics')) renderCurrentViews(); });

		const modalsInit = (window.EEMTS_Modals as { init?: (opts: Record<string, unknown>) => void } | undefined)?.init;
		modalsInit?.({
			getPrograms: () => state.programs,
			getEditableNations: () => state.context?.editableNations || [],
			getContext: () => state.context || {},
			getCategoryLabels: (cat: string | null) => getCategoryLabels(cat),
			getInventory: () => state.inventory,
			apiFetch,
			onSaved: async (meta?: Store.StorySavedMeta) => {
				await refreshWorkspace();
				// Automatically launch the 3-Step Guided Story Builder when a Workshop is marked Completed without a story
				if (meta && meta.type === 'workshop' && meta.status === 'Completed' && meta.code) {
					const wsRow = state.workshops.find((w) => w.code === meta.code);
					if (wsRow && Number(wsRow.storyCount) === 0) {
						const pCfg = state.programs.find((p) => Number(p.id) === Number(meta.programId))?.story_collection_config || {};
						window.EEMTS_UI?.toast('Workshop completed! Please share a story with photos using the Guided Story Builder.', 'primary');
						await openRecordStoryManager('workshop', meta.code, pCfg);
					}
				}
			},
		});

		document.getElementById('eemts-open-profile-btn')?.addEventListener('click', openProfileModal);
		document.getElementById('btn-open-strategic-plan')?.addEventListener('click', openStrategicPlanModal);
		document.getElementById('btn-manage-nation-programs')?.addEventListener('click', openManageProgramsModal);
		document.getElementById('btn-sp-add-books')?.addEventListener('click', () => window.EEMTS_Modals?.openAddBooksModal?.(state.activeProgramId, state.activeNation));
		// Sync Mobile Bottom Navigation Bar with Tabs
		document.querySelectorAll('.eemts-mbn-item[data-tab-target]').forEach((btn) => {
			btn.addEventListener('click', () => {
				const targetId = btn.getAttribute('data-tab-target') || '';
				activateTabEl(document.getElementById(targetId));
				syncMobileNav(targetId);
				window.scrollTo({ top: 0, behavior: 'smooth' });
			});
		});
		bindMobileNavSheets();

		// Manual Sync Now click delegation for Low-Connectivity Banner
		document.addEventListener('click', (ev: Event) => {
			const target = ev.target as Element | null;
			if (target?.closest?.('#btn-manual-sync-now')) {
				void window.EEMTS_Offline?.flushQueue?.(
					(endpoint: string, payload: unknown) => apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) }),
					() => { void refreshWorkspace(); }
				);
			}
		});

		document.getElementById('btn-tab-add-books')?.addEventListener('click', () => window.EEMTS_Modals?.openAddBooksModal?.(state.activeProgramId, state.activeNation));
		document.getElementById('btn-open-restock-tab')?.addEventListener('click', () =>
			window.EEMTS_Modals?.openRestockModal?.(state.activeProgramId, state.activeNation)
		);
		document.getElementById('btn-jump-workshops')?.addEventListener('click', () => showTabAction('workshops'));
		document.getElementById('eemts-story-ws-box')?.addEventListener('click', () => openStoriesViewAction('workshop'));
		document.getElementById('eemts-story-impl-box')?.addEventListener('click', () => openStoriesViewAction('implementation'));
		document.getElementById('btn-hero-add-ws')?.addEventListener('click', () =>
			window.EEMTS_Modals?.openWorkshopModal?.(null, state.activeProgramId, state.activeNation)
		);
		document.getElementById('btn-hero-add-impl')?.addEventListener('click', () =>
			window.EEMTS_Modals?.openImplementationModal?.(null, state.activeProgramId, state.activeNation)
		);

		document.getElementById('ws-search')?.addEventListener('input', () => { state.wsPage = 1; renderCurrentViews(); });
		document.getElementById('ws-status-filter')?.addEventListener('change', () => { state.wsPage = 1; renderCurrentViews(); });
		document.getElementById('impl-search')?.addEventListener('input', () => { state.implPage = 1; renderCurrentViews(); });
		document.getElementById('impl-status-filter')?.addEventListener('change', () => { state.implPage = 1; renderCurrentViews(); });

		void refreshWorkspace();
		installFrontendErrorCapture();
		document.getElementById('adm-syslog-level')?.addEventListener('change', loadSystemLogs);
		document.getElementById('btn-refresh-syslogs')?.addEventListener('click', loadSystemLogs);
		if (canAdmin) { loadAdminConsole(); loadSystemLogs(); }
	}

	function startNdSetupWizard(ctx: Store.UserContext) {
		emitLegacyEvent('eemts:auth-state', { mode: 'nd-wizard', context: ctx });
		if (document.getElementById('eemts-auth-screen')?.classList.contains('eemts-react-owned')) return;
	}

	function showIfwPendingGate(ctx: Store.UserContext) {
		emitLegacyEvent('eemts:auth-state', { mode: 'ifw-pending', context: ctx });
		if (document.getElementById('eemts-auth-screen')?.classList.contains('eemts-react-owned')) return;
	}

	/* Reference data (nation hierarchy, world nations used for flags, programs, pinned events) is only
	   returned by /bootstrap to signed-in visitors. After an in-page sign-in it is reloaded before the
	   workspace opens, so flags, filters and program lists work without a page refresh. */
	function applyBootReferenceData(boot: Store.BootstrapResponse | null | undefined) {
		if (!boot || typeof boot !== 'object') return;
		state.hierarchy = boot.hierarchy || { continents: [] };
		window.EEMTS_UI?.setWorldNations?.(boot.worldNations || []);
		state.programs = boot.programs || [];
		state.allPrograms = boot.allPrograms || boot.programs || [];
		state.customFields = boot.customFields || [];
		state.pinnedRecordCodes = Array.isArray(boot.pinnedRecordCodes) ? boot.pinnedRecordCodes : [];
		state.scaleMode = Boolean(boot.scaleMode);
		state.bootstrapMode = boot.bootstrapMode === 'thin' || boot.bootstrapMode === 'full' ? boot.bootstrapMode : (state.scaleMode ? 'thin' : 'full');
		if (boot.scopedRowCount !== undefined) state.scopedRowCount = Number(boot.scopedRowCount) || 0;
	}

	async function reloadBootReferenceData() {
		try {
			const fresh = await apiFetch<Store.BootstrapResponse>('/bootstrap', { cache: 'no-store' });
			if (fresh && fresh.authenticated) {
				if (fresh.restNonce) cfg.nonce = fresh.restNonce;
				applyBootReferenceData(fresh);
			}
		} catch { /* ignore */ }
	}

	function routeContextEntry(ctx: Store.UserContext, { advanceWallSlide = false }: { advanceWallSlide?: boolean } = {}) {
		state.context = ctx;
		if (ctx.requiresNdSetup) {
			startNdSetupWizard(ctx);
			return;
		}
		if (ctx.blockedByPendingNdSetup) {
			showIfwPendingGate(ctx);
			return;
		}
		populateSelectors();
		const landingMode = ctx.preferences?.landingScopeMode || 'remember';
		if (landingMode !== 'highest') {
			const savedScope = loadSavedScopePreference(ctx.email || '');
			if (savedScope) {
				applySavedScopeToFilters(savedScope);
			}
		}
		enterPortal(ctx, { advanceWallSlide });
	}

	/* React migration bridge. React screens (frontend/, built to assets/react/) read legacy state and
	   use the legacy apiFetch; lifecycle events tell them when to re-render. Legacy stays the owner of
	   session, filters and data until the last screen is migrated. See frontend/README.md. */
	function emitLegacyEvent(name: string, detail?: Record<string, unknown>) {
		try { window.dispatchEvent(new CustomEvent(name, { detail })); } catch { /* ignore */ }
	}

	const legacyBridge: LegacyBridge = {
		getState: (): LegacyState => state,
		apiFetch: <T = unknown>(path: string, options?: Store.ApiFetchOptionsLike) => apiFetch<T>(path, options || {}),
		refreshWorkspace: () => refreshWorkspace(),
		renderCurrentViews: () => renderCurrentViews(),
		filterByTimeframe: (rows, primaryField, fallbackField) => filterByTimeframe(rows, primaryField, fallbackField),
		isHfkRecord: (row) => isHfkRecord(row),
		getCategoryLabels: (category) => getCategoryLabels(category || null),
		getAnalyticsInput: () => buildAnalyticsInput(
			filterByTimeframe(state.workshops, 'startDate', 'endDate'),
			filterByTimeframe(state.implementations, 'startDate', 'distDate')
		),
		actions: {
			inspectRecord: (type, code) => openRecordDetailDrawer(type, code),
			addWorkshop: (startDate) => {
				window.EEMTS_Modals?.openWorkshopModal?.(null, state.activeProgramId, state.activeNation, startDate ? { startDate } : {});
			},
			addImplementation: (startDate) => {
				window.EEMTS_Modals?.openImplementationModal?.(null, state.activeProgramId, state.activeNation, startDate ? { startDate } : {});
			},
			togglePin: (code) => window.EEMTS_togglePinnedRecord ? window.EEMTS_togglePinnedRecord(code) : Promise.resolve(false),
			openRecordInTab: (type, code) => {
				activateTabEl(document.getElementById(type === 'workshop' ? 'tab-btn-workshops' : 'tab-btn-implementations'));
				const searchEl = byInputId(type === 'workshop' ? 'ws-search' : 'impl-search');
				if (searchEl) { searchEl.value = code; searchEl.dispatchEvent(new Event('input')); }
			},
			editImplementation: (code) => editImplementationAction(code),
			editWorkshop: (code) => editWorkshopAction(code),
			quickStatus: (type, code, nextStatus) => quickStatusAction(type, code, nextStatus),
			openStories: (type, code, programId) => openStoriesAction(type, code, programId),
			deleteRecord: (type, code, hasStory) => deleteRowAction(type, code, hasStory),
			requestDelete: (type, code) => requestDeleteAction(type, code),
			rejectDelete: (type, code) => rejectDeleteAction(type, code),
			setApproval: (type, code, decision) => setApprovalAction(type, code, decision),
			setArchived: (kind, code, isArchived) => setArchivedAction(kind, code, isArchived),
			exportWorkshopsCsv: () => exportWorkshopsCsv(),
			exportImplementationsCsv: () => exportImplementationsCsv(),
			drilldown: (spec) => {
				window.EEMTS_Drilldown?.open?.(spec);
			},
			drillNation: (nationName) => drilldownToNation(nationName),
			showTab: (paneId) => showTabAction(paneId),
			openStoriesView: (filterKind) => openStoriesViewAction(filterKind || 'all'),
		},
		auth: {
			completeSession: async (res: Record<string, unknown>, opts = {}) => {
				const bootRes = res as Store.BootstrapResponse;
				if (bootRes && bootRes.sessionToken) {
					setStoredSessionToken(String(bootRes.sessionToken), res);
					await reloadBootReferenceData();
				}
				if (bootRes && bootRes.context) {
					state.context = bootRes.context;
					sessionStorage.setItem('eemts_wall_advanced', '1');
					if (!opts.skipRoute) {
						routeContextEntry(bootRes.context, { advanceWallSlide: true });
					}
				}
			},
			routeContext: (ctx: Record<string, unknown>) => {
				if (!ctx) return;
				const userCtx = ctx as Store.UserContext;
				state.context = userCtx;
				sessionStorage.setItem('eemts_wall_advanced', '1');
				routeContextEntry(userCtx, { advanceWallSlide: true });
			},
			completeNationSetup: (res: Record<string, unknown>) => {
				const bootRes = res as Store.BootstrapResponse;
				if (bootRes && bootRes.context) state.context = bootRes.context;
				if (bootRes && Array.isArray(bootRes.programs)) state.programs = bootRes.programs;
				if (bootRes && Array.isArray(bootRes.allPrograms)) state.allPrograms = bootRes.allPrograms;
				if (state.context?.requiresNdSetup) {
					startNdSetupWizard(state.context);
					return;
				}
				populateSelectors();
				sessionStorage.setItem('eemts_wall_advanced', '1');
				if (state.context) enterPortal(state.context, { advanceWallSlide: true });
			},
			signOut: (reason = '') => { void performSignOut(reason); },
			passkeyRegistrationPayload: (cred, label) => passkeyRegistrationPayload(cred, label),
		},
	};
	if (force || !window.EEMTS_Legacy) window.EEMTS_Legacy = legacyBridge;

	async function init() {
		if (navigator.onLine && window.EEMTS_Offline?.clearReadCache) {
			void window.EEMTS_Offline.clearReadCache();
		}
		startClock();
		initThemeToggle();
		if (window.EEMTS_UI?.setLowDataMode && window.EEMTS_UI.isLowDataMode) {
			window.EEMTS_UI.setLowDataMode(window.EEMTS_UI.isLowDataMode());
			document.getElementById('eemts-low-data-toggle-btn')?.addEventListener('click', () => {
				window.EEMTS_UI?.toggleLowDataMode?.();
				// Re-render the loaded governance scope so its media follows the new mode (never a first load).
				const hub = window.EEMTS_GovernanceHub;
				if (hub && typeof hub.reload === 'function' && typeof hub.getCurrent === 'function' && hub.getCurrent()) void hub.reload();
			});
		}
		void initPwa();
		if (window.EEMTS_Offline && typeof window.EEMTS_Offline.setPoster === 'function') {
			window.EEMTS_Offline.setPoster(
				(endpoint: string, payload: Record<string, unknown>) => apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) }),
				() => { void refreshWorkspace(); }
			);
		}
		window.addEventListener('online', () => {
			void window.EEMTS_Offline?.flushQueue?.(
				(endpoint: string, payload: unknown) => apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) }),
				() => { void refreshWorkspace(); }
			);
		});
		window.addEventListener('offline', () => { void window.EEMTS_Offline?.renderStatus?.(); });
		window.EEMTS_Offline?.renderStatus?.().catch(() => {});

		// Instant 0ms session awareness: if already logged in within safe window, stay in workspace without flashing login screen
		let expTs = 0;
		try { expTs = Number(localStorage.getItem('eemts_session_expires_at') || '0'); } catch { /* ignore */ }
		// The session token itself is no longer persisted; the expiry hint alone drives the pre-paint state.
		const hasValidClientToken = Boolean(getStoredSessionToken()) || (expTs > 0 && Date.now() < expTs);
		const hasActiveSessionHint = document.documentElement.classList.contains('eemts-session-active') || hasValidClientToken;
		try {
			const preParams = new URLSearchParams(window.location.search);
			const hasSetupLink = Boolean(preParams.get('eemts_first_setup') || preParams.get('eemts_pin_reset'));
			if (hasActiveSessionHint && !hasSetupLink) {
				setElDisplay('eemts-auth-screen', 'none');
				setElDisplay('eemts-top-navbar', 'block');
				setElDisplay('eemts-workspace', 'block');
				setElDisplay('eemts-portal-footer', 'block');
			} else if (!hasSetupLink) {
				const preAcct = JSON.parse(localStorage.getItem('eemts_account_configured') || 'null') as Store.RememberedAccountInfo | null;
				if (preAcct && preAcct.email && preAcct.hasPin) {
					const emIn = byInputId('eemts-otp-email');
					const chipEl = document.getElementById('eemts-pin-active-email-chip');
					if (emIn) emIn.value = preAcct.email;
					if (chipEl) chipEl.textContent = preAcct.email;
					setElDisplay('eemts-pin-active-email-wrap', 'flex');
					updateLoginGreeting({ mode: 'returning', firstName: preAcct.firstName || '' });
					setElDisplay('eemts-auth-loader', 'none');
					setElDisplay('eemts-otp-box', 'block');
					setElDisplay('eemts-otp-step-email', 'none');
					setElDisplay('eemts-login-step-pin', 'block');
				}
			}
		} catch { /* ignore */ }

		const bootAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
		const bootTimer = bootAbort ? setTimeout(() => bootAbort.abort(), 8000) : null;
		let boot: Store.BootstrapResponse = {};
		try {
			boot = await apiFetch<Store.BootstrapResponse>('/bootstrap', { cache: 'no-store', ...(bootAbort ? { signal: bootAbort.signal } : {}) });
		} catch (bootErr: unknown) {
			const status = getErrorStatus(bootErr);
			const isAuthRejected = status === 401 || status === 403;
			boot = { authenticated: false, _transientError: !isAuthRejected };
		} finally {
			if (bootTimer) clearTimeout(bootTimer);
			window.__eemtsBootFinished = true;
			if (window.__eemtsBootWatchdog) {
				clearTimeout(window.__eemtsBootWatchdog);
				window.__eemtsBootWatchdog = null;
			}
		}
		if (boot && boot.restNonce) cfg.nonce = boot.restNonce;
		applyBootReferenceData(boot);

		window.EEMTS_isRecordPinned = function (code: string) {
			const up = String(code || '').trim().toUpperCase();
			return Boolean(up) && Array.isArray(state.pinnedRecordCodes) && state.pinnedRecordCodes.indexOf(up) !== -1;
		};

		window.EEMTS_togglePinnedRecord = async function (code: string) {
			const up = String(code || '').trim().toUpperCase();
			if (!up) return false;
			try {
				const res = await apiFetch<Store.ApiResponseBase>('/calendar/pin-toggle', {
					method: 'POST',
					body: JSON.stringify({ code: up }),
				});
				if (res && Array.isArray(res.pinnedRecordCodes)) {
					state.pinnedRecordCodes = res.pinnedRecordCodes;
				} else if (window.EEMTS_isRecordPinned?.(up)) {
					state.pinnedRecordCodes = state.pinnedRecordCodes.filter((c) => c !== up);
				} else {
					state.pinnedRecordCodes = state.pinnedRecordCodes.concat([up]);
				}
				window.EEMTS_UI?.haptic?.('tap');
				window.EEMTS_CalendarHub?.refresh?.();
				const nowPinned = Boolean(window.EEMTS_isRecordPinned?.(up));
				emitLegacyEvent('eemts:pins-changed', { code: up, pinned: nowPinned });
				return nowPinned;
			} catch (err: unknown) {
				window.EEMTS_UI?.toast(getErrorMessage(err, 'Could not update pinned status.'), 'danger');
				return Boolean(window.EEMTS_isRecordPinned?.(up));
			}
		};

		window.EEMTS_I18N?.init?.(boot.locales || {}, boot.translations || {}, {
			dynamicTranslateReady: Boolean(boot.dynamicTranslateReady),
			translateEndpoint: (locale: string, texts: string[]) =>
				apiFetch('/translate', { method: 'POST', body: JSON.stringify({ locale, texts }) }),
			onLocaleChanged: async () => {
				if (state.context) {
					await translateActiveRecords();
					renderCurrentViews();
				}
			},
		});

		setElDisplay('eemts-auth-loader', 'none');

		if (boot.authenticated && boot.context) {
			const isNewTabSession = !sessionStorage.getItem('eemts_wall_advanced');
			sessionStorage.setItem('eemts_wall_advanced', '1');
			routeContextEntry(boot.context, { advanceWallSlide: isNewTabSession });
		} else {
			if (!boot._transientError) {
				setStoredSessionToken('');
			} else {
				document.documentElement.classList.remove('eemts-session-active');
			}
			setElDisplay('eemts-auth-screen', '');
			setElDisplay('eemts-top-navbar', 'none');
			setElDisplay('eemts-workspace', 'none');
			setElDisplay('eemts-portal-footer', 'none');
			setElDisplay('eemts-mobile-bottom-nav', 'none');
			localStorage.removeItem('eemts_last_user_name');
			const initParams = new URLSearchParams(window.location.search);
			const hasUrlToken = Boolean(initParams.get('eemts_first_setup') || initParams.get('eemts_pin_reset'));
			let initialSavedAcct: Store.RememberedAccountInfo | null = null;
			try { initialSavedAcct = JSON.parse(localStorage.getItem('eemts_account_configured') || 'null') as Store.RememberedAccountInfo | null; } catch { /* ignore */ }
			const hasRememberedAcct = !hasUrlToken && Boolean(initialSavedAcct && initialSavedAcct.email && initialSavedAcct.hasPin);

			if (!hasUrlToken && !hasRememberedAcct) {
				resetOtpLoginFields({ clearEmail: true, clearCode: true, showEmailStep: true });
			}
			setElDisplay('eemts-otp-box', 'block');
			emitLegacyEvent('eemts:auth-state', { mode: 'ready' });

			window.addEventListener('pageshow', () => {
				if (!state.context && !hasUrlToken) {
					let acctNow: Store.RememberedAccountInfo | null = null;
					try { acctNow = JSON.parse(localStorage.getItem('eemts_account_configured') || 'null') as Store.RememberedAccountInfo | null; } catch { /* ignore */ }
					if (acctNow && acctNow.email && acctNow.hasPin) {
						const eEl = byInputId('eemts-otp-email');
						if (eEl) eEl.value = acctNow.email;
						updateLoginGreeting({ mode: 'returning', firstName: acctNow.firstName || '' });
						if (authShowLoginStep) authShowLoginStep('pin');
					} else {
						resetOtpLoginFields({ clearEmail: true, clearCode: true, showEmailStep: true });
						updateLoginGreeting({ mode: 'initial' });
					}
				}
			});

			if (hasRememberedAcct && initialSavedAcct) {
				updateLoginGreeting({ mode: 'returning', firstName: initialSavedAcct.firstName || '' });
			} else {
				updateLoginGreeting({ mode: 'initial' });
			}
		}
	}

	let __eemtsAuthControlsWired = false;
	/* wireAuthControls() publishes its step switcher here for the boot code's pageshow handler. */
	let authShowLoginStep: ((step: string) => void) | null = null;
	function wireAuthControls() {
		if (__eemtsAuthControlsWired) return;
		if (document.getElementById('eemts-auth-screen')?.classList.contains('eemts-react-owned')) return;
		__eemtsAuthControlsWired = true;
	}

	function boot() {
		wireAuthControls();
		return init().catch((err: unknown) => {
			const loader = document.getElementById('eemts-auth-loader');
			if (loader) loader.style.display = 'none';
			const msg = getErrorMessage(err, 'Failed to initialize EEMTS.');
			showAuthError(msg);
			emitLegacyEvent('eemts:auth-state', { mode: 'error', message: msg });
		});
	}
	return { boot };
	})();
	activeBootFn = runtime.boot;
	return runtime;
}

export function bootPortal(): Promise<void> {
	if (!activeBootFn) initStateRuntime();
	return activeBootFn ? activeBootFn() : Promise.resolve();
}
