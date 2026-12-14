(() => {
	const cfg = window.EEMTS_CONFIG || {};
	if (window.EEMTS_registerModuleVersion) window.EEMTS_registerModuleVersion('state', '6.9.2');
	let deferredPwaPrompt = null;
	window.addEventListener('beforeinstallprompt', (e) => {
		e.preventDefault();
		deferredPwaPrompt = e;
		try { localStorage.removeItem('eemts_pwa_installed'); } catch (err) {}
		const hb = document.getElementById('btn-hero-install-app');
		if (hb) hb.style.removeProperty('display');
		const nativeBox = document.getElementById('eemts-pwa-native-box');
		if (nativeBox) nativeBox.style.display = 'block';
	});
	const CATEGORY_FALLBACK = {
		children: {
			participant_term: 'Children',
			reached_label: 'Children Reached',
			ongoing_label: 'Children Being Taught',
			graduated_label: 'Children Graduated',
			target_label: 'Target Children',
			enrolled_label: 'Actual Children Enrolled',
		},
		youth: {
			participant_term: 'Teens & Youth',
			reached_label: 'Teens & Youth Reached',
			ongoing_label: 'Teens & Youth Being Mentored',
			graduated_label: 'Teens & Youth Graduated',
			target_label: 'Target Teens & Youth',
			enrolled_label: 'Actual Teens & Youth Enrolled',
		},
		adult: {
			participant_term: 'Adults / Trainees',
			reached_label: 'Adults Reached',
			ongoing_label: 'Adults Being Equipped',
			graduated_label: 'Adults Graduated',
			target_label: 'Target Adults',
			enrolled_label: 'Actual Adults Enrolled',
		},
		mixed: {
			participant_term: 'Participants',
			reached_label: 'Participants Reached',
			ongoing_label: 'Participants Being Equipped',
			graduated_label: 'Participants Graduated',
			target_label: 'Target Participants',
			enrolled_label: 'Actual Participants Enrolled',
		},
	};

	const state = {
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
		let timerId = null;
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
					try { tStr = now.toLocaleTimeString([], { timeZone: h.tz, hour: '2-digit', minute: '2-digit', hour12: true }); } catch (e) {}
					return `<div class="d-flex justify-content-between py-1 border-bottom"><span class="text-muted">${h.label}</span><strong class="text-dark">${tStr}</strong></div>`;
				}).join('');
			}
		};
		tick();
		timerId = setInterval(tick, 1000);
	}

	function applyPortalTheme(theme) {
		const isDark = theme === 'dark';
		if (isDark) {
			document.documentElement.setAttribute('data-bs-theme', 'dark');
			document.documentElement.setAttribute('data-eemts-theme', 'dark');
		} else {
			document.documentElement.removeAttribute('data-bs-theme');
			document.documentElement.removeAttribute('data-eemts-theme');
		}
		try { localStorage.setItem('eemts_theme', isDark ? 'dark' : 'light'); } catch (e) {}
		const ico = document.getElementById('eemts-theme-toggle-icon');
		if (ico) {
			ico.setAttribute('data-lucide', isDark ? 'sun' : 'moon');
			if (window.lucide && window.lucide.createIcons) {
				window.lucide.createIcons({ root: document.getElementById('eemts-theme-toggle-btn') || document.body });
			}
		}
		try {
			window.dispatchEvent(new CustomEvent('eemts:theme-changed', { detail: { theme: isDark ? 'dark' : 'light' } }));
		} catch (e) {}
	}

	function syncTopbarHeightVar() {
		const navEl = document.getElementById('eemts-top-navbar');
		if (navEl && navEl.offsetHeight > 0) {
			document.documentElement.style.setProperty('--eemts-topbar-h', `${navEl.offsetHeight}px`);
		}
	}

	function initThemeToggle() {
		syncTopbarHeightVar();
		if (!window.__eemtsTopbarResizeBound) {
			window.__eemtsTopbarResizeBound = true;
			window.addEventListener('resize', syncTopbarHeightVar, { passive: true });
		}
		const mqDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
		let explicitTheme = null;
		try { explicitTheme = localStorage.getItem('eemts_theme'); } catch (e) {}
		const initialTheme = explicitTheme || (mqDark && mqDark.matches ? 'dark' : 'light');
		applyPortalTheme(initialTheme);
		if (!explicitTheme) {
			try { localStorage.removeItem('eemts_theme'); } catch (e) {}
		}

		if (mqDark && !window.__eemtsOsThemeBound) {
			window.__eemtsOsThemeBound = true;
			mqDark.addEventListener('change', (ev) => {
				let userChoice = null;
				try { userChoice = localStorage.getItem('eemts_theme'); } catch (e) {}
				if (!userChoice) {
					applyPortalTheme(ev.matches ? 'dark' : 'light');
					try { localStorage.removeItem('eemts_theme'); } catch (e) {}
					renderCurrentViews();
				}
			});
		}

		const btn = document.getElementById('eemts-theme-toggle-btn');
		if (btn && !btn.dataset.themeBound) {
			btn.dataset.themeBound = '1';
			btn.addEventListener('click', () => {
				const curDark = document.documentElement.getAttribute('data-eemts-theme') === 'dark';
				const next = curDark ? 'light' : 'dark';
				applyPortalTheme(next);
				try { localStorage.setItem('eemts_theme', next); } catch (e) {}
				renderCurrentViews();
			});
		}
	}

	const SESSION_SAFE_WINDOW_MS = 45 * 60 * 1000; // Matches server 45m session window

	function bumpClientSessionExpiry() {
		try {
			localStorage.setItem('eemts_session_expires_at', String(Date.now() + SESSION_SAFE_WINDOW_MS));
			document.documentElement.classList.add('eemts-session-active');
		} catch (e) {}
	}

	const AUTH = window.EEMTS_Auth || { absorb() {}, getToken() { return ''; }, clear() {}, headers() { return {}; } };

	function getStoredSessionToken() {
		return AUTH.getToken();
	}

	/* Session credentials live in memory only (EEMTS_Auth); localStorage keeps just the
	   non-secret expiry hint used by the pre-paint guard. */
	function setStoredSessionToken(tok, res) {
		try {
			if (tok) {
				AUTH.absorb(Object.assign({}, res || {}, { sessionToken: tok }));
				bumpClientSessionExpiry();
			} else {
				AUTH.clear();
				localStorage.removeItem('eemts_session_token');
				localStorage.removeItem('eemts_session_expires_at');
				document.documentElement.classList.remove('eemts-session-active');
			}
		} catch (e) {}
	}

	/* WebAuthn registration payload: the server verifies the challenge, origin, RP ID hash, flags and
	   attested credential ID, and stores the SPKI public key used to verify every later sign-in. */
	function passkeyRegistrationPayload(cred, label) {
		const toB64Url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
		const resp = cred && cred.response;
		if (!resp || typeof resp.getPublicKey !== 'function' || typeof resp.getAuthenticatorData !== 'function') {
			throw new Error('This browser cannot export a passkey public key. Please update your browser to enable Fingerprint / Face ID.');
		}
		const spki = resp.getPublicKey();
		if (!spki) throw new Error('This authenticator uses an unsupported key type.');
		return {
			credentialId: btoa(String.fromCharCode(...new Uint8Array(cred.rawId))),
			deviceLabel: label,
			clientDataJSON: toB64Url(resp.clientDataJSON),
			authenticatorData: toB64Url(resp.getAuthenticatorData()),
			publicKey: toB64Url(spki),
			publicKeyAlgorithm: typeof resp.getPublicKeyAlgorithm === 'function' ? resp.getPublicKeyAlgorithm() : -7,
		};
	}

	async function apiFetch(path, options = {}, _retried = false) {
		const url = `${cfg.restUrl}${path}`;
		const isPreAuthRoute = path.indexOf('/auth/') === 0 && path !== '/auth/logout';
		const headers = {
			...(!isPreAuthRoute && cfg.nonce ? { 'X-WP-Nonce': cfg.nonce } : {}),
			...AUTH.headers(options.method || 'GET'),
			...(options.headers || {}),
		};
		if (options.body && typeof options.body === 'string') {
			headers['Content-Type'] = 'application/json';
		}

		// Sign-in, PIN, passkey and 2FA requests are never queued: they need a live answer,
		// and queuing would store PINs and codes on the device.
		if (!navigator.onLine && options.method === 'POST' && path.indexOf('/auth/') === 0) {
			throw new Error('You are offline. Connect to the internet and try again.');
		}
		if (!navigator.onLine && options.method === 'POST' && path !== '/translate') {
			await window.EEMTS_Offline.enqueue(path, options.body ? JSON.parse(options.body) : {});
			return { queued: true };
		}

		const resp = await fetch(url, { ...options, headers, credentials: 'same-origin' });
		if ((resp.status === 403 || resp.status === 401) && !_retried && path !== '/bootstrap') {
			try {
				const bResp = await fetch(`${cfg.restUrl}/bootstrap`, { credentials: 'same-origin', cache: 'no-store', headers: AUTH.headers('GET') });
				const bData = await bResp.json();
				if (bData && bData.restNonce) {
					cfg.nonce = bData.restNonce;
					AUTH.absorb(bData);
					return apiFetch(path, options, true);
				}
			} catch (e) {}
		}

		const rawText = await resp.text();
		let data = {};
		try {
			data = rawText ? JSON.parse(rawText) : {};
		} catch (parseErr) {
			throw new Error(`Unexpected server response (HTTP ${resp.status}). Please refresh and try again.`);
		}
		if (data && typeof data === 'object' && (data.csrfToken || data.cacheScope)) {
			AUTH.absorb({ csrfToken: data.csrfToken, cacheScope: data.cacheScope });
		}
		if (!resp.ok) {
			const err = new Error(data.error || data.message || `Request failed (${resp.status})`);
			err.status = resp.status;
			err.code = typeof data.code === 'string' ? data.code : '';
			err.securityAlert = Boolean(data.securityAlert);
			throw err;
		}
		return data;
	}

	function showAuthError(msg, isSecurityAlert = false) {
		const errBox = document.getElementById('eemts-auth-error');
		const secBox = document.getElementById('eemts-security-alert');
		const secMsg = document.getElementById('eemts-security-alert-msg');
		if (errBox) { errBox.style.display = 'none'; errBox.textContent = ''; errBox.classList.remove('eemts-shake'); }
		if (secBox) { secBox.style.display = 'none'; secBox.classList.remove('eemts-shake'); }
		if (!msg) return;
		if (window.EEMTS_UI && typeof window.EEMTS_UI.haptic === 'function') {
			window.EEMTS_UI.haptic('danger');
		}
		const targetBox = isSecurityAlert ? secBox : errBox;
		if (targetBox) {
			targetBox.classList.remove('eemts-shake');
			void targetBox.offsetWidth;
			targetBox.classList.add('eemts-shake');
		}

		if (isSecurityAlert && secBox && secMsg) {
			secMsg.textContent = msg;
			secBox.style.display = 'block';
			if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
		} else if (errBox) {
			errBox.style.display = 'block';
			errBox.textContent = msg;
		}
	}

	function resetOtpLoginFields({ clearEmail = true, showEmailStep = false } = {}) {
		const emailEl = document.getElementById('eemts-otp-email');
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

	function getActiveProgram() {
		const pid = Number(state.activeProgramId || 0);
		if (pid <= 0) return null;
		return (state.programs || []).find((p) => Number(p.id) === pid)
			|| (state.allPrograms || []).find((p) => Number(p.id) === pid)
			|| null;
	}

	function isHfkRecord(row) {
		if (!row) return false;
		const pref = String(row.programPrefix || row.code_prefix || '').toUpperCase().trim();
		const nm = String(row.programName || row.name || '').toLowerCase().trim();
		return pref === 'HFK' || nm.indexOf('hope for kids') !== -1;
	}

	function inferRecordCategory(row) {
		if (!row) return '';
		const pref = String(row.programPrefix || row.code_prefix || '').toUpperCase().trim();
		const nm = String(row.programName || row.name || '').toLowerCase().trim();
		if (pref === 'HFK' || pref === 'DSC' || nm.indexOf('hope for kids') !== -1 || nm.indexOf('discover club') !== -1) {
			return 'children';
		}
		if (pref === 'XEE' || pref === 'FTK' || pref === 'EE4G' || nm.indexOf('xee') !== -1 || nm.indexOf('faithtalks') !== -1 || nm.indexOf('ee4g') !== -1) {
			return 'youth';
		}
		let c = String(row.programCategory || row.category || '').toLowerCase().trim();
		if (!c && row.programId) {
			const pr = (state.programs || []).find((p) => Number(p.id) === Number(row.programId))
				|| (state.allPrograms || []).find((p) => Number(p.id) === Number(row.programId));
			if (pr) return inferRecordCategory(pr);
		}
		return c;
	}

	function getCategoryLabels(categoryOverride = null) {
		if (categoryOverride) {
			return CATEGORY_FALLBACK[categoryOverride] || CATEGORY_FALLBACK.mixed;
		}
		const activeProg = getActiveProgram();
		if (activeProg) {
			const progCat = inferRecordCategory(activeProg) || activeProg.category;
			if (progCat) return CATEGORY_FALLBACK[progCat] || CATEGORY_FALLBACK.mixed;
		}

		// Auto-detect category from active filtered records when "All Programs" is selected
		const cats = new Set();
		const inspectList = [...(state.workshops || []), ...(state.implementations || [])];
		inspectList.forEach((r) => {
			const c = inferRecordCategory(r);
			if (c) cats.add(c);
		});

		if (cats.size === 1) {
			const onlyCat = Array.from(cats)[0];
			return CATEGORY_FALLBACK[onlyCat] || CATEGORY_FALLBACK.mixed;
		}
		if (cats.size > 1) {
			return CATEGORY_FALLBACK.mixed;
		}

		// If no records loaded yet, check visible programs list
		const progCats = new Set((state.programs || []).map((p) => String(p.category || '').toLowerCase().trim()).filter(Boolean));
		if (progCats.size === 1) {
			const soleProgCat = Array.from(progCats)[0];
			return CATEGORY_FALLBACK[soleProgCat] || CATEGORY_FALLBACK.mixed;
		}
		return CATEGORY_FALLBACK.mixed;
	}

	function getSelectedNations() {
		const cmap = (state.context && state.context.continentMap) || {};
		const out = [];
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

	function filterByTimeframe(rows, dateFieldPrimary, dateFieldFallback) {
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
		const ySel = document.getElementById('filter-year');
		if (!ySel) return;
		const years = new Set([String(new Date().getFullYear())]);
		state.workshops.forEach((w) => {
			if (w.startDate && w.startDate.length >= 4) years.add(w.startDate.slice(0, 4));
		});
		state.implementations.forEach((i) => {
			const d = i.startDate || i.distDate;
			if (d && d.length >= 4) years.add(d.slice(0, 4));
		});
		const prev = state.activeYear;
		const sorted = Array.from(years).sort().reverse();
		ySel.innerHTML = `<option value="ALL">${window.EEMTS_I18N.t('All Years')}</option>`
			+ sorted.map((y) => `<option value="${window.EEMTS_UI.escapeHtml(y)}">${window.EEMTS_UI.escapeHtml(y)}</option>`).join('');
		ySel.value = sorted.includes(prev) ? prev : 'ALL';
	}

	function populateSelectors() {
		const cmap = (state.context && state.context.continentMap) || {};
		const contNames = Object.keys(cmap).sort();
		const isGlobal = !!(state.context && (state.context.isGlobal || state.context.isAdmin));

		const filterCont = document.getElementById('filter-continent');
		const contHtml = (isGlobal ? '<option value="ALL_GLOBAL">Global (All Continents)</option>' : '')
			+ contNames.map((c) => `<option value="${window.EEMTS_UI.escapeHtml(c)}">${window.EEMTS_UI.escapeHtml(c)}</option>`).join('');

		if (filterCont) filterCont.innerHTML = contHtml;

		const syncRegions = (contVal, regSel, natSel) => {
			if (!regSel) return;
			const regNames = [];
			contNames.forEach((c) => {
				if (contVal === 'ALL_GLOBAL' || contVal === c) {
					Object.keys(cmap[c] || {}).forEach((r) => {
						if (!regNames.includes(r)) regNames.push(r);
					});
				}
			});
			const multiRegion = regNames.length > 1 || contVal === 'ALL_GLOBAL';
			regSel.innerHTML = (multiRegion ? '<option value="ALL_CONTINENT">All Regions</option>' : '')
				+ regNames.sort().map((r) => `<option value="${window.EEMTS_UI.escapeHtml(r)}">${window.EEMTS_UI.escapeHtml(r)}</option>`).join('');
			syncNations(contVal, regSel.value, natSel);
		};

		const syncNations = (contVal, regVal, natSel) => {
			if (!natSel) return;
			const natNames = [];
			contNames.forEach((c) => {
				if (contVal !== 'ALL_GLOBAL' && contVal !== c) return;
				Object.keys(cmap[c] || {}).forEach((r) => {
					if (regVal !== 'ALL_CONTINENT' && regVal !== r) return;
					(cmap[c][r] || []).forEach((n) => {
						if (!natNames.includes(n)) natNames.push(n);
					});
				});
			});
			const multiNat = natNames.length > 1;
			natSel.innerHTML = (multiNat ? '<option value="ALL_REGION">All Nations in Scope</option>' : '')
				+ natNames.sort().map((n) => `<option value="${window.EEMTS_UI.escapeHtml(n)}">${window.EEMTS_UI.escapeHtml(window.EEMTS_UI.nationWithFlag(n))}</option>`).join('');
		};

		const syncGovHubToActiveScope = () => {
			if (!window.EEMTS_GovernanceHub || typeof window.EEMTS_GovernanceHub.open !== 'function') return;
			if (state.activeNation && state.activeNation !== 'ALL_REGION') {
				window.EEMTS_GovernanceHub.open('nation', state.activeNation);
			} else if (state.activeRegion && state.activeRegion !== 'ALL_CONTINENT') {
				window.EEMTS_GovernanceHub.open('region', state.activeRegion);
			} else if (state.activeContinent && state.activeContinent !== 'ALL_GLOBAL') {
				window.EEMTS_GovernanceHub.open('continent', state.activeContinent);
			} else if (state.activeContinent === 'ALL_GLOBAL') {
				window.EEMTS_GovernanceHub.open('global', 'Global');
			} else if (typeof window.EEMTS_GovernanceHub.init === 'function') {
				window.EEMTS_GovernanceHub.init();
			}
		};

		if (filterCont) {
			filterCont.onchange = async () => {
				state.activeContinent = filterCont.value;
				syncRegions(state.activeContinent, document.getElementById('filter-region'), document.getElementById('filter-nation'));
				state.activeRegion = document.getElementById('filter-region')?.value || 'ALL_CONTINENT';
				state.activeNation = document.getElementById('filter-nation')?.value || 'ALL_REGION';
				saveActiveScopePreference();
				await refreshWorkspace();
				syncGovHubToActiveScope();
			};
			const fr = document.getElementById('filter-region');
			if (fr) {
				fr.onchange = async () => {
					state.activeRegion = fr.value;
					syncNations(state.activeContinent, state.activeRegion, document.getElementById('filter-nation'));
					state.activeNation = document.getElementById('filter-nation')?.value || 'ALL_REGION';
					saveActiveScopePreference();
					await refreshWorkspace();
					syncGovHubToActiveScope();
				};
			}
			const fn = document.getElementById('filter-nation');
			if (fn) {
				fn.onchange = async () => {
					state.activeNation = fn.value;
					saveActiveScopePreference();
					await refreshWorkspace();
					syncGovHubToActiveScope();
				};
			}
		}

		const filterProg = document.getElementById('filter-program');
		const progOpts = '<option value="0">All EE Training Programs</option>'
			+ state.programs.map((p) => `<option value="${Number(p.id)}">${window.EEMTS_UI.escapeHtml(p.name)} (${window.EEMTS_UI.escapeHtml(p.category)})</option>`).join('');

		if (filterProg) {
			filterProg.innerHTML = progOpts;
			filterProg.onchange = async () => {
				state.activeProgramId = Number(filterProg.value) || 0;
				saveActiveScopePreference();
				await refreshWorkspace();
			};
		}

		syncRegions(filterCont ? filterCont.value : 'ALL_GLOBAL', document.getElementById('filter-region'), document.getElementById('filter-nation'));
	}

	async function applyJurisdictionScope(scopeType, scopeKey, { syncGov = false } = {}) {
		const cmap = (state.context && state.context.continentMap) || {};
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
				if (cmap[cName] && cmap[cName][skey]) {
					targetCont = cName;
					targetReg = skey;
					targetNat = 'ALL_REGION';
					break;
				}
			}
		} else if (stype === 'nation' && skey) {
			for (const cName of Object.keys(cmap)) {
				for (const rName of Object.keys(cmap[cName] || {})) {
					if ((cmap[cName][rName] || []).includes(skey)) {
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

		state.activeContinent = document.getElementById('filter-continent')?.value || targetCont;
		state.activeRegion = document.getElementById('filter-region')?.value || targetReg;
		state.activeNation = document.getElementById('filter-nation')?.value || targetNat;
		saveActiveScopePreference();
		await refreshWorkspace();

		if (syncGov && window.EEMTS_GovernanceHub && typeof window.EEMTS_GovernanceHub.open === 'function') {
			if (state.activeNation && state.activeNation !== 'ALL_REGION') {
				window.EEMTS_GovernanceHub.open('nation', state.activeNation);
			} else if (state.activeRegion && state.activeRegion !== 'ALL_CONTINENT') {
				window.EEMTS_GovernanceHub.open('region', state.activeRegion);
			} else if (state.activeContinent && state.activeContinent !== 'ALL_GLOBAL') {
				window.EEMTS_GovernanceHub.open('continent', state.activeContinent);
			} else {
				window.EEMTS_GovernanceHub.open('global', 'Global');
			}
		}
	}

	function drilldownToNation(nationName) {
		if (!nationName) return;
		applyJurisdictionScope('nation', nationName, { syncGov: true });
	}

	function applyProgramBranding() {
		const prog = state.activeProgramId ? getActiveProgram() : null;
		const accent = (prog && prog.data_collection_config && prog.data_collection_config.brand_primary) || '#003595';
		document.documentElement.style.setProperty('--ee-active-accent', accent);

		const progChipLogo = document.getElementById('eemts-active-prog-chip-logo');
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
			btnSum.textContent = `${sLbl} · ${prog ? prog.name : 'All Programs'}`;
		}
	}

	function renderInventory() {}

	function getClientTelemetryMeta() {
		const info = detectDeviceAndBrowser();
		const ua = navigator.userAgent || '';
		let osName = 'Other';
		if (info.isIOS) osName = 'iOS / iPadOS';
		else if (info.isAndroid) osName = 'Android';
		else if (/Windows/i.test(ua)) osName = 'Windows';
		else if (/Mac/i.test(ua)) osName = 'macOS';
		else if (/Linux/i.test(ua)) osName = 'Linux';

		const deviceType = info.isMobile ? 'Mobile' : (info.isTablet ? 'Tablet' : 'Desktop');
		const accessMode = (info.isStandalone || window.matchMedia('(display-mode: standalone)').matches) ? 'Installed PWA' : 'Web Browser';
		const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
		const netType = !navigator.onLine ? 'Offline' : (conn && conn.effectiveType ? String(conn.effectiveType).toUpperCase() : 'Online');
		let tz = '';
		try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}

		let sid = '';
		try {
			sid = sessionStorage.getItem('eemts_tel_sid') || '';
			if (!sid) {
				sid = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
				sessionStorage.setItem('eemts_tel_sid', sid);
			}
		} catch (e) {}

		return {
			sessionId: sid,
			deviceType,
			osName,
			browserName: info.browserLabel || 'Browser',
			accessMode,
			networkType: netType,
			timezone: tz,
			locale: (window.EEMTS_I18N && window.EEMTS_I18N.getLocale) ? window.EEMTS_I18N.getLocale() : 'en-GB',
		};
	}

	const telemetryQueue = [];
	let telemetryFlushTimer = null;

	function flushTelemetryBatch(useBeacon = false) {
		if (!telemetryQueue.length) return;
		const batch = telemetryQueue.splice(0, 25);
		const url = `${cfg.restUrl}/telemetry/batch`;
		const bodyStr = JSON.stringify({ events: batch });

		if (useBeacon && typeof navigator.sendBeacon === 'function') {
			try {
				const blob = new Blob([bodyStr], { type: 'application/json' });
				if (navigator.sendBeacon(url, blob)) {
					return;
				}
			} catch (e) {}
		}

		fetch(url, {
			method: 'POST',
			credentials: 'same-origin',
			keepalive: true,
			headers: {
				'Content-Type': 'application/json',
				'X-WP-Nonce': cfg.nonce || '',
			},
			body: bodyStr,
		}).catch(() => {});
	}

	function sendTelemetryBeacon(eventType, eventTarget) {
		try {
			const meta = getClientTelemetryMeta();
			telemetryQueue.push({
				...meta,
				eventType: eventType || 'tab_view',
				eventTarget: eventTarget || 'Dashboard',
			});
			if (telemetryQueue.length >= 6) {
				flushTelemetryBatch(false);
				return;
			}
			if (!telemetryFlushTimer) {
				telemetryFlushTimer = setTimeout(() => {
					telemetryFlushTimer = null;
					flushTelemetryBatch(false);
				}, 20000);
			}
		} catch (e) {}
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

	const dashEvState = {
		stripStart: null,
		selectedDate: null,
		monthFilter: 'ALL',
		viewMode: 'carousel',
		wired: false,
	};

	function renderDashboardUpcomingEvents() {}

	function wireBugReportModal() {
		const openBtn = document.getElementById('prof-report-bug-btn');
		if (!openBtn || openBtn.dataset.wired === '1') return;
		openBtn.dataset.wired = '1';
		openBtn.addEventListener('click', () => {
			if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openBugReport === 'function') {
				window.EEMTS_ReactOverlays.openBugReport();
			}
		});
	}

	function syncGlobalFilterIndicators() {
		let activeCount = 0;
		const fc = document.getElementById('filter-continent');
		const fr = document.getElementById('filter-region');
		const fn = document.getElementById('filter-nation');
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
		const progObj = (state.programs || []).find((p) => Number(p.id) === Number(state.activeProgramId || 0));
		const progLabel = progObj ? progObj.name : 'All Programs';
		let periodLabel = state.activeYear === 'ALL' ? 'All Time' : `Year ${state.activeYear}`;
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


	function buildAnalyticsInput(wsTimed, implTimed) {
		const scopeLabel = state.activeNation !== 'ALL_REGION'
			? state.activeNation
			: (state.activeRegion !== 'ALL_CONTINENT'
				? state.activeRegion
				: (state.activeContinent !== 'ALL_GLOBAL' ? state.activeContinent : 'Global'));

		let periodLabel = state.activeYear === 'ALL' ? 'All Time' : `Year ${state.activeYear}`;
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

	function currentScopePair() {
		if (state.activeNation && state.activeNation !== 'ALL_REGION') return ['nation', state.activeNation];
		if (state.activeRegion && state.activeRegion !== 'ALL_CONTINENT') return ['region', state.activeRegion];
		if (state.activeContinent && state.activeContinent !== 'ALL_GLOBAL') return ['continent', state.activeContinent];
		return ['global', 'Global'];
	}

	function activateTabEl(tabEl) {
		if (!tabEl) return;
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.activateTab === 'function') {
			if (window.EEMTS_ReactOverlays.activateTab(tabEl)) return;
		}
		if (window.bootstrap) window.bootstrap?.Tab.getOrCreateInstance(tabEl)?.show();
	}

	function showTabAction(paneId) {
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.showTab === 'function') {
			if (window.EEMTS_ReactOverlays.showTab(paneId)) return;
		}
		activateTabEl(document.getElementById(`tab-btn-${paneId}`));
	}

	function openStoriesViewAction(filterKind = 'all') {
		showTabAction('stories');
		const [stType, stKey] = currentScopePair();
		if (window.EEMTS_GovernanceHub && typeof window.EEMTS_GovernanceHub.openStoriesView === 'function') {
			window.EEMTS_GovernanceHub.openStoriesView(filterKind, stType, stKey);
		}
	}

	function isReactOwnedPane(paneId) {
		return Boolean(document.getElementById(`pane-${paneId}`)?.classList.contains('eemts-react-owned'));
	}

	function renderCurrentViews() {
		const wsTimed = filterByTimeframe(state.workshops, 'startDate', 'endDate');
		const implTimed = filterByTimeframe(state.implementations, 'startDate', 'distDate');

		renderDashboardUpcomingEvents();
		if (!isReactOwnedPane('calendar') && window.EEMTS_CalendarHub && typeof window.EEMTS_CalendarHub.refresh === 'function') {
			window.EEMTS_CalendarHub.refresh();
		}
		syncGlobalFilterIndicators();
		renderStrategicPlanCard();
		renderInventory();
		renderTables(wsTimed, implTimed);
		renderRestocks();
		emitLegacyEvent('eemts:data-updated', {});

		if (!isReactOwnedPane('analytics') && window.EEMTS_Analytics && typeof window.EEMTS_Analytics.render === 'function') {
			window.EEMTS_Analytics.render(buildAnalyticsInput(wsTimed, implTimed));
		}
		if (window.EEMTS_I18N && window.EEMTS_I18N.translateDomTree) {
			window.EEMTS_I18N.translateDomTree(document.body);
		}
	}

	function renderTables() {}
	function renderRestocks() {}
	function loadAdminConsole() {}
	function loadSystemLogs() {}

	function installFrontendErrorCapture() {
		if (window.__eemtsErrHooked) return;
		window.__eemtsErrHooked = true;
		const report = (message, source = '', line = 0) => {
			if (!state.context || !navigator.onLine) return;
			fetch(`${cfg.restUrl}/logs/client`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': cfg.nonce || '' },
				credentials: 'same-origin',
				body: JSON.stringify({ level: 'ERROR', message: String(message || 'Uncaught JS Error').slice(0, 400), source: String(source || '').slice(0, 180), line: Number(line) || 0 }),
			}).catch(() => {});
		};
		window.addEventListener('error', (ev) => report(ev.message, ev.filename, ev.lineno));
		window.addEventListener('unhandledrejection', (ev) => report(ev.reason?.message || String(ev.reason || 'Unhandled Promise Rejection'), 'promise', 0));
	}

	function detectDeviceAndBrowser() {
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

	function buildInstallInstructionsHtml(info) {
		const renderSteps = (noteHtml, stepsArr) => `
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
						'Click the <strong>Install icon</strong> (monitor with a down-arrow) on the right side of the browser address bar.',
						`Or open the <strong>${info.browserLabel} menu (&vellip;)</strong> &rarr; <strong>${info.isEdge ? 'Apps' : 'Cast, save, and share'}</strong> &rarr; <strong>Install EEMTS</strong>.`,
						'Click <strong>Install</strong> to open EEMTS in its own desktop window and taskbar icon.',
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
						'Click <strong>File</strong> in the top macOS menu bar.',
						'Select <strong>Add to Dock…</strong>.',
						'Click <strong>Add</strong> to place the EEMTS app icon on your Dock.',
					]
				),
			};
		}

		// Desktop Firefox or other browsers without native Web App install prompts
		return {
			needsCopy: true,
			html: renderSteps(
				`<strong>${info.browserLabel}</strong> on ${info.deviceLabel} does not support 1-click web app installation. Use <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong> to install EEMTS:`,
				[
					'Click <strong>Copy EEMTS Portal Link</strong> below.',
					'Open <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong> and paste the link into the address bar.',
					'Click the <strong>Install icon</strong> on the right side of the address bar (or click <strong>Install App</strong> on your dashboard).',
				]
			),
		};
	}

	let pwaSwRegistered = false;

	function logPwaDiagnostic(level, message) {
		if (!state.context || !navigator.onLine) return;
		fetch(`${cfg.restUrl}/logs/client`, {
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
		if (!pwaSwRegistered && 'serviceWorker' in navigator && cfg.pwaSwUrl) {
			pwaSwRegistered = true;
			let swRefreshing = false;
			navigator.serviceWorker.addEventListener('controllerchange', () => {
				logPwaDiagnostic('INFO', 'Service Worker updated to v' + (cfg.version || 'latest'));
			});
			navigator.serviceWorker.register(cfg.pwaSwUrl, { scope: '/' })
				.then((r) => {
					logPwaDiagnostic('INFO', `Service Worker active (scope: ${r.scope})`);
					let swUpdatePrompted = false;
					const promptSwUpdate = (worker) => {
						if (!worker || swUpdatePrompted) return;
						swUpdatePrompted = true;
						window.EEMTS_UI.toast('A newer version of EEMTS is ready.', 'primary', 20000, {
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
								} catch (e) {}
								try {
									if ('caches' in window) {
										const keys = await caches.keys();
										await Promise.all(keys.filter((k) => k.startsWith('eemts-')).map((k) => caches.delete(k)));
									}
								} catch (e) {}
								try {
									const u = new URL(window.location.href);
									u.searchParams.set('_v', String(Date.now()));
									window.location.replace(u.toString());
								} catch (e) {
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
				.catch((err) => {
					logPwaDiagnostic('CAUTION', `SW root-scope register failed (${err?.message || err}); retrying default scope`);
					navigator.serviceWorker.register(cfg.pwaSwUrl)
						.then((r2) => logPwaDiagnostic('INFO', `Service Worker active (fallback scope: ${r2.scope})`))
						.catch((err2) => logPwaDiagnostic('ERROR', `Service Worker registration failed: ${err2?.message || err2}`));
				});
		}

		const detectInstalledOnThisDevice = async () => {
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
				} catch (e) {}
			}
			return false;
		};

		if ('serviceWorker' in navigator && !window.__eemtsSwMsgBound) {
			window.__eemtsSwMsgBound = true;
			navigator.serviceWorker.addEventListener('message', (ev) => {
				if (ev.data && ev.data.type === 'EEMTS_TRIGGER_SYNC' && window.EEMTS_Offline) {
					window.EEMTS_Offline.flushQueue(
						(endpoint, payload) => apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) }),
						() => refreshWorkspace()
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
			if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
		}

		if (!window.__eemtsAppInstalledBound) {
			window.__eemtsAppInstalledBound = true;
			window.addEventListener('appinstalled', () => {
				deferredPwaPrompt = null;
				try { localStorage.setItem('eemts_pwa_installed', '1'); } catch (e) {}
				const hb = document.getElementById('btn-hero-install-app');
				if (hb) hb.style.setProperty('display', 'none', 'important');
				logPwaDiagnostic('INFO', `App installed successfully on ${info.deviceLabel} (${info.browserLabel})`);
				window.EEMTS_UI.toast('EEMTS App installed successfully!', 'success');
			});
		}

		const triggerNativeOrGuide = async () => {
			const isHttps = window.location.protocol === 'https:' || window.location.hostname === 'localhost';
			const swReady = ('serviceWorker' in navigator && navigator.serviceWorker.controller) ? 'controlled' : (('serviceWorker' in navigator) ? 'registered' : 'unsupported');

			if (deferredPwaPrompt) {
				try {
					logPwaDiagnostic('INFO', `Install App clicked -> invoking native prompt on ${info.deviceLabel} (${info.browserLabel}) | HTTPS:${isHttps} | SW:${swReady}`);
					deferredPwaPrompt.prompt();
					const choice = await deferredPwaPrompt.userChoice;
					logPwaDiagnostic('INFO', `Native install prompt outcome: ${choice?.outcome || 'dismissed'}`);
					if (choice && choice.outcome === 'accepted') {
						deferredPwaPrompt = null;
						return;
					}
				} catch (err) {
					logPwaDiagnostic('ERROR', `Native install prompt error: ${err?.message || err}`);
				}
			} else {
				logPwaDiagnostic('CAUTION', `Install App clicked -> native prompt unavailable on ${info.deviceLabel} (${info.browserLabel}) | HTTPS:${isHttps} | SW:${swReady} — showing device install guide`);
			}

			const guide = buildInstallInstructionsHtml(info);
			if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openInstallGuide === 'function') {
				if (window.EEMTS_ReactOverlays.openInstallGuide({
					deviceLabel: info.deviceLabel,
					browserLabel: info.browserLabel,
					stepsHtml: guide.html,
					hasNativePrompt: Boolean(deferredPwaPrompt),
					needsCopy: Boolean(guide.needsCopy),
					onTriggerNative: triggerNativeOrGuide,
				})) return;
			}
			const badgeEl = document.getElementById('eemts-pwa-device-badge');
			const stepsEl = document.getElementById('eemts-pwa-device-steps');
			const nativeBox = document.getElementById('eemts-pwa-native-box');
			const copyWrap = document.getElementById('eemts-pwa-copy-wrap');
			if (badgeEl) badgeEl.textContent = `${info.deviceLabel} • ${info.browserLabel}`;
			if (stepsEl) stepsEl.innerHTML = guide.html;
			if (nativeBox) nativeBox.style.display = deferredPwaPrompt ? 'block' : 'none';
			if (copyWrap) copyWrap.style.display = guide.needsCopy ? 'block' : 'none';
			if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();

			const modalEl = document.getElementById('eemtsInstallModal');
			if (modalEl && window.bootstrap) {
				window.bootstrap?.Modal.getOrCreateInstance(modalEl)?.show();
			} else {
				logPwaDiagnostic('ERROR', 'Install modal (#eemtsInstallModal) or Bootstrap JS unavailable');
			}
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
					window.EEMTS_UI.toast('EEMTS portal link copied! Paste it into Chrome, Edge, or Safari.', 'success');
				} catch (e) {
					window.EEMTS_UI.toast('Copy the address from your browser bar to open EEMTS in Chrome, Edge, or Safari.', 'primary');
				}
			});
		}
	}

	async function loadNotifications() {}

	function applyAvatarToNavbar(profile) {
		const imgEl = document.getElementById('eemts-avatar-img');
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
			const first = profile.firstName || profile.fullName.split(/\s+/)[0];
			if (badge) badge.textContent = first;
			if (mn) mn.textContent = profile.fullName;
		}
	}

	async function openProfileModal() {
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openProfile === 'function') {
			window.EEMTS_ReactOverlays.openProfile();
		}
	}

	function renderStrategicPlanCard() {}

	function openStrategicPlanModal() {
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openStrategicPlan === 'function') {
			window.EEMTS_ReactOverlays.openStrategicPlan();
		}
	}

	function openManageProgramsModal() {
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openManagePrograms === 'function') {
			window.EEMTS_ReactOverlays.openManagePrograms();
		}
	}

	const drawerLayerStack = [];

	function animateDrawerBodyTransition(bodyEl, direction = 'forward') {
		if (!bodyEl) return;
		bodyEl.scrollTop = 0;
		bodyEl.classList.remove('eemts-drawer-anim-fwd', 'eemts-drawer-anim-back');
		void bodyEl.offsetWidth;
		bodyEl.classList.add(direction === 'back' ? 'eemts-drawer-anim-back' : 'eemts-drawer-anim-fwd');
	}

	function bindDrawerTouchDismiss(drawerEl) {
		if (!drawerEl || drawerEl.dataset.swipeDismissBound) return;
		drawerEl.dataset.swipeDismissBound = '1';
		let startX = 0;
		let startY = 0;
		drawerEl.addEventListener('touchstart', (e) => {
			if (!e.touches || !e.touches.length) return;
			startX = e.touches[0].clientX;
			startY = e.touches[0].clientY;
		}, { passive: true });
		drawerEl.addEventListener('touchend', (e) => {
			if (!e.changedTouches || !e.changedTouches.length) return;
			const dx = e.changedTouches[0].clientX - startX;
			const dy = e.changedTouches[0].clientY - startY;
			if (dx > 68 && Math.abs(dx) > Math.abs(dy) * 1.4 && window.bootstrap) {
				window.bootstrap?.Offcanvas.getInstance(drawerEl)?.hide();
			}
		}, { passive: true });
	}

	// The drawer is opened from script (rows, cards, drilldowns), so Bootstrap does not return focus
	// on close. Remember what had focus when it opened and go back there, or to its re-rendered
	// twin (tables re-render rows), unless focus has already moved on, e.g. into an edit modal.
	// Mobile bottom bar: 5 slots (Dashboard, Workshops, +, Impl., More). The tabs that do not fit live in
	// the More sheet; More is shown as current while one of them is open and carries their badge.
	function syncMobileNav(tabId) {
		const activeId = tabId || document.querySelector('#eemtsMainTabs .nav-link.active')?.id || 'tab-btn-analytics';
		const moreBtn = document.getElementById('mbn-btn-more');
		let inMore = false;
		document.querySelectorAll('.eemts-mbn-sheet-item[data-tab-target]').forEach((b) => {
			const on = b.getAttribute('data-tab-target') === activeId;
			b.classList.toggle('active', on);
			if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
			if (on) inMore = true;
		});
		document.querySelectorAll('.eemts-mbn-item').forEach((b) => {
			const on = b === moreBtn ? inMore : b.getAttribute('data-tab-target') === activeId;
			b.classList.toggle('active', on);
			if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
		});
		const srcBadge = document.getElementById('tab-badge-restocks');
		const count = srcBadge && srcBadge.style.display !== 'none' ? (parseInt(srcBadge.textContent || '0', 10) || 0) : 0;
		const label = count > 0 ? String(count) : '';
		['mbn-badge-restocks', 'mbn-more-badge'].forEach((id) => {
			const el = document.getElementById(id);
			if (!el) return;
			el.textContent = label;
			el.style.display = label ? '' : 'none';
		});
		if (moreBtn) moreBtn.setAttribute('aria-label', count > 0 ? `More: ${count} pending restock request(s)` : 'More');
	}

	function bindMobileNavSheets() {
		if (window.__eemtsMobileSheetsBound) return;
		window.__eemtsMobileSheetsBound = true;
		const sheetOf = (el) => (el && window.bootstrap ? bootstrap.Offcanvas.getOrCreateInstance(el) : null);
		// A source button hidden for this role (or missing) hides its proxy in the + sheet.
		const isAvailable = (id) => {
			const el = document.getElementById(id);
			return Boolean(el) && el.style.display !== 'none' && !el.classList.contains('d-none') && !el.disabled;
		};
		['eemtsMobileMoreSheet', 'eemtsMobileQuickSheet'].forEach((sheetId) => {
			const sheet = document.getElementById(sheetId);
			if (!sheet) return;
			const trigger = document.getElementById(sheetId === 'eemtsMobileMoreSheet' ? 'mbn-btn-more' : 'mbn-btn-quick');
			let after = null;
			sheet.addEventListener('show.bs.offcanvas', () => {
				if (sheetId === 'eemtsMobileMoreSheet') syncMobileNav();
				sheet.querySelectorAll('[data-proxy-click]').forEach((b) => {
					b.style.display = isAvailable(b.getAttribute('data-proxy-click')) ? '' : 'none';
				});
				sheet.querySelectorAll('[data-tab-target]').forEach((b) => {
					if (b.id === 'mbn-btn-admin') return; // role-gated in the context block
					const tab = document.getElementById(b.getAttribute('data-tab-target'));
					const item = tab ? tab.closest('.nav-item') : null;
					b.style.display = tab && !(item && item.style.display === 'none') ? '' : 'none';
				});
			});
			sheet.addEventListener('click', (ev) => {
				const btn = ev.target && ev.target.closest ? ev.target.closest('.eemts-mbn-sheet-item') : null;
				if (!btn) return;
				const tabTarget = btn.getAttribute('data-tab-target');
				const proxy = btn.getAttribute('data-proxy-click');
				// Act once the sheet has closed, so a form opening next gets focus and the sheet's focus trap is gone.
				after = () => {
					if (tabTarget) {
						const tabEl = document.getElementById(tabTarget);
						if (tabEl && !(window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.activateTab === 'function' && window.EEMTS_ReactOverlays.activateTab(tabEl)) && window.bootstrap) {
							window.bootstrap?.Tab.getOrCreateInstance(tabEl)?.show();
						}
						syncMobileNav(tabTarget);
						window.scrollTo({ top: 0, behavior: 'smooth' });
						if (trigger) trigger.focus();
					} else if (proxy) {
						document.getElementById(proxy)?.click();
					}
				};
				const inst = sheetOf(sheet);
				if (inst) inst.hide(); else { const run = after; after = null; run(); }
			});
			sheet.addEventListener('hidden.bs.offcanvas', () => {
				const run = after;
				after = null;
				if (run) {
					run();
					return;
				}
				// Closed with Escape, the X or the backdrop: give focus back to the bar button that opened it.
				const active = document.activeElement;
				if (trigger && (!active || active === document.body || sheet.contains(active))) trigger.focus();
			});
		});
		new MutationObserver(() => syncMobileNav()).observe(document.getElementById('tab-badge-restocks') || document.body, { attributes: true, childList: true, characterData: true, subtree: true });
		syncMobileNav();
	}

	function drawerReturnSelector(el) {
		if (!el || el.nodeType !== 1 || el === document.body) return '';
		const cssEsc = (v) => (window.CSS && CSS.escape ? CSS.escape(v) : String(v).replace(/["\\]/g, '\\$&'));
		if (el.id) return '#' + cssEsc(el.id);
		const dataAttrs = Array.from(el.attributes).filter((a) => a.name.indexOf('data-') === 0 && a.value !== '');
		if (!dataAttrs.length) return '';
		return el.tagName.toLowerCase() + dataAttrs.map((a) => '[' + a.name + '="' + cssEsc(a.value) + '"]').join('');
	}

	function bindDrawerFocusReturn(drawerEl) {
		if (!drawerEl || drawerEl.dataset.focusReturnBound) return;
		drawerEl.dataset.focusReturnBound = '1';
		let opener = null;
		let openerSel = '';
		drawerEl.addEventListener('show.bs.offcanvas', () => {
			const active = document.activeElement;
			opener = active && active !== document.body && !drawerEl.contains(active) ? active : null;
			openerSel = drawerReturnSelector(opener);
		});
		drawerEl.addEventListener('hidden.bs.offcanvas', () => {
			const active = document.activeElement;
			const focusLost = !active || active === document.body || drawerEl.contains(active);
			if (!focusLost || document.querySelector('.modal.show, [data-eemts-react-modal]')) { opener = null; return; }
			let target = opener && opener.isConnected ? opener : null;
			if (!target && openerSel) {
				try { target = document.querySelector(openerSel); } catch (e) { target = null; }
			}
			opener = null;
			if (target && target.getClientRects().length && typeof target.focus === 'function') {
				target.focus({ preventScroll: false });
			}
		});
	}

	function syncDrawerBackButton() {
		bindDrawerFocusReturn(document.getElementById('eemtsRecordDetailDrawer'));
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
				} else if (prev.view === 'cohort' && window.EEMTS_Drilldown) {
					window.EEMTS_Drilldown.open(prev.spec, { fromBack: true });
				}
			});
		}
	}

	function openRecordDetailDrawer(type, code, opts = {}) {
		if (!opts.fromBack && window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openRecord === 'function') {
			window.EEMTS_ReactOverlays.openRecord(type, code, opts);
		}
	}

	window.EEMTS_Drilldown = {
		open(spec, opts = {}) {
			if (!opts.fromBack && window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openDrilldown === 'function') {
				window.EEMTS_ReactOverlays.openDrilldown(spec);
			}
		},
	};
	window.EEMTS_OpenRecordDrawer = openRecordDetailDrawer;

	async function quickStatusAction(type, code, nextStatus) {
		if (type === 'implementation' && nextStatus === 'Graduated') {
			const implRow = state.implementations.find((i) => i.code === code);
			if (implRow) {
				window.EEMTS_Modals.openImplementationModal(implRow, implRow.programId, implRow.nation, { forceStatus: 'Graduated' });
				return;
			}
		}
		try {
			const res = await apiFetch(`/records/${type}/status`, {
				method: 'POST',
				body: JSON.stringify({ code, status: nextStatus }),
			});
			if (res && res.requiresStory) {
				window.EEMTS_UI.toast(res.message || 'Please add a field story & photo first.', 'warning');
				const row = (type === 'workshop' ? state.workshops : state.implementations).find((r) => r.code === code) || {};
				const progCfg = (state.programs.find((p) => Number(p.id) === Number(row.programId)) || {}).story_collection_config || {};
				window.EEMTS_Stories.openStoryManager(
					type,
					code,
					(t, c) => apiFetch(`/stories/${t}/${encodeURIComponent(c)}`),
					(mediaId) => apiFetch(`/stories/media/${mediaId}`, { method: 'DELETE' }),
					async (t, c, bundles) => {
						await apiFetch(`/stories/${t}/${encodeURIComponent(c)}`, { method: 'POST', body: JSON.stringify({ stories: bundles }) });
					},
					() => refreshWorkspace(),
					progCfg,
					true
				);
			} else {
				window.EEMTS_UI.toast(`${code} marked ${nextStatus}.`, 'success');
				await refreshWorkspace();
			}
		} catch (err) {
			window.EEMTS_UI.toast(err.message || 'Status update failed.', 'danger');
		}
	}

	function editWorkshopAction(code) {
		const row = state.workshops.find((w) => w.code === code);
		if (row) window.EEMTS_Modals.openWorkshopModal(row, row.programId, row.nation);
	}

	function editImplementationAction(code) {
		const row = state.implementations.find((i) => i.code === code);
		if (row) window.EEMTS_Modals.openImplementationModal(row, row.programId, row.nation);
	}

	function openStoriesAction(rType, rCode, progId) {
		const row = (rType === 'workshop' ? state.workshops : state.implementations).find((r) => r.code === rCode) || {};
		const ctx = state.context || {};
		const myEmail = String(ctx.email || '').toLowerCase().trim();
		const editableNations = Array.isArray(ctx.editableNations) ? ctx.editableNations : [];
		const ndNations = Array.isArray(ctx.ndNations) ? ctx.ndNations : [];
		const inEditableNation = Boolean(ctx.isAdmin) || editableNations.includes(row.nation);
		const isOwner = myEmail !== '' && String(row.createdByEmail || '').toLowerCase() === myEmail;
		const isNdOrContOrAdmin = Boolean(ctx.isAdmin || ctx.isContinentalCommsOrAdmin || ndNations.includes(row.nation));
		const canEditStory = inEditableNation && Boolean(ctx.canEnterRecords || ctx.isAdmin) && (isNdOrContOrAdmin || isOwner);

		window.EEMTS_Stories.openStoryManager(
			rType,
			rCode,
			(type, code) => apiFetch(`/stories/${type}/${encodeURIComponent(code)}`),
			(mediaId) => apiFetch(`/stories/media/${mediaId}`, { method: 'DELETE' }),
			async (type, code, bundles) => {
				await apiFetch(`/stories/${type}/${encodeURIComponent(code)}`, {
					method: 'POST',
					body: JSON.stringify({ stories: bundles }),
				});
			},
			() => refreshWorkspace(),
			(state.programs.find((p) => Number(p.id) === Number(progId)) || {}).story_collection_config || {},
			canEditStory
		);
	}

	async function deleteRowAction(type, code, hasStory) {
		const warnTxt = hasStory
			? `Warning: ${code} has submitted field stories attached. Permanently remove ${type} row ${code}? This action is logged.`
			: `Remove ${type} row ${code}? This action is logged.`;
		if (!(await window.EEMTS_UI.confirmDialog('Confirm Record Deletion', warnTxt, 'Delete Row', true))) return;
		try {
			await apiFetch(`/records/${type}/${encodeURIComponent(code)}`, { method: 'DELETE' });
			window.EEMTS_UI.toast(`Deleted ${code}.`, 'success');
			await refreshWorkspace();
		} catch (err) {
			window.EEMTS_UI.toast(err.message || 'Deletion denied.', 'danger');
		}
	}

	async function requestDeleteAction(type, code) {
		if (!(await window.EEMTS_UI.confirmDialog('Request Deletion Approval', `Submit a deletion request for ${code}? Your National Director or National Communications Coordinator must approve it.`, 'Request Deletion'))) return;
		try {
			const res = await apiFetch(`/records/${type}/${encodeURIComponent(code)}/delete-request`, { method: 'POST' });
			window.EEMTS_UI.toast(res?.message || `Deletion requested for ${code}.`, 'primary');
			await refreshWorkspace();
		} catch (err) {
			window.EEMTS_UI.toast(err.message || 'Unable to request deletion.', 'danger');
		}
	}

	async function rejectDeleteAction(type, code) {
		try {
			await apiFetch(`/records/${type}/${encodeURIComponent(code)}/reject-delete`, { method: 'POST' });
			window.EEMTS_UI.toast(`Declined deletion request for ${code}.`, 'success');
			await refreshWorkspace();
		} catch (err) {
			window.EEMTS_UI.toast(err.message || 'Unable to decline request.', 'danger');
		}
	}

	async function setApprovalAction(type, code, decision) {
		await apiFetch(`/records/${type}/approval`, {
			method: 'POST',
			body: JSON.stringify({ code, decision }),
		});
		window.EEMTS_UI.toast(`${code} marked as ${decision}.`, 'primary');
	}

	async function setArchivedAction(kind, code, isArchived) {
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

	function exportCsv(filename, rows, headers) {
		const lines = [headers.join(',')];
		rows.forEach((r) => {
			lines.push(headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(','));
		});
		const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = filename;
		a.click();
	}

	async function translateActiveRecords() {
		const bag = [];
		if (window.EEMTS_IdentityWall && window.EEMTS_IdentityWall.getAllTexts) {
			bag.push(...window.EEMTS_IdentityWall.getAllTexts());
		}
		state.workshops.forEach((w) => bag.push(w.host, w.location, w.status, w.approvalStatus, w.programName));
		state.implementations.forEach((i) => bag.push(i.church, i.location, i.status, i.approvalStatus, i.programName, i.haltReason));
		(state.inventory.byProgram || []).forEach((p) => bag.push(p.programName, p.primaryMaterialName, p.secondaryMaterialName));

		await window.EEMTS_I18N.translateDynamic(bag);
		if (window.EEMTS_IdentityWall && window.EEMTS_IdentityWall.renderSlide) {
			window.EEMTS_IdentityWall.renderSlide();
		}
	}

	async function refreshWorkspace() {
		state.isLoading = true;
		emitLegacyEvent('eemts:data-updated', { loading: true });
		applyProgramBranding();
		const nations = getSelectedNations();
		const q = new URLSearchParams();
		nations.forEach((n) => q.append('nations[]', n));
		if (state.activeProgramId) q.set('program_id', String(state.activeProgramId));

		const spYear = state.activeYear !== 'ALL' ? state.activeYear : String(new Date().getFullYear());
		const spQ = new URLSearchParams(q);
		spQ.set('year', spYear);
		const cacheKey = `${state.activeContinent}_${state.activeRegion}_${state.activeNation}_${state.activeProgramId}_${spYear}`;

		try {
			const [dataRes, invRes, rsRes, spRes, dhRes] = await Promise.all([
				apiFetch(`/data?${q.toString()}`),
				apiFetch(`/inventory?${q.toString()}`),
				apiFetch('/inventory/restock'),
				apiFetch(`/strategic-plan?${spQ.toString()}`),
				apiFetch('/deep-hierarchy').catch(() => ({ zones: [], churches: [], programLevels: [], custody: [] })),
			]);
			state.workshops = dataRes.workshops || [];
			state.implementations = dataRes.implementations || [];
			window.EEMTS_DEEP_HIERARCHY = Object.assign({}, dhRes || {}, { workshops: state.workshops });
			state.inventory = invRes || { byProgram: [], totals: {} };
			state.restocks = rsRes.requests || [];
			state.strategicPlan = spRes || null;
			state.hasLoadedData = true;
			state.loadError = '';

			window.EEMTS_Offline.saveReadCache(cacheKey, {
				workshops: state.workshops,
				implementations: state.implementations,
				inventory: state.inventory,
				restocks: state.restocks,
				strategicPlan: state.strategicPlan,
			});
		} catch (netErr) {
			const cached = await window.EEMTS_Offline.loadReadCache(cacheKey);
			if (cached) {
				state.workshops = cached.workshops || [];
				state.implementations = cached.implementations || [];
				state.inventory = cached.inventory || { byProgram: [], totals: {} };
				state.restocks = cached.restocks || [];
				state.strategicPlan = cached.strategicPlan || null;
				state.hasLoadedData = true;
				state.loadError = '';
				window.EEMTS_UI.toast('Loaded cached ministry data for offline viewing.', 'warning');
			} else {
				state.isLoading = false;
				// React screens show this with a Retry button instead of an empty "no records" state.
				state.loadError = String((netErr && netErr.message) || 'Please check your connection and try again.');
				emitLegacyEvent('eemts:data-updated', { loading: false });
				throw netErr;
			}
		}

		state.isLoading = false;
		populateYearDropdown();
		await translateActiveRecords();
		renderCurrentViews();
		loadNotifications();
		if (window.EEMTS_I18N.getLocale() !== 'en-US') {
			window.EEMTS_I18N.translateDomTree(document.getElementById('eemts-workspace'));
		}
	}


	function scopeStorageKey(email) {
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
		} catch (e) {}
	}

	function loadSavedScopePreference(email) {
		if (!email) return null;
		try {
			const raw = localStorage.getItem(scopeStorageKey(email));
			return raw ? JSON.parse(raw) : null;
		} catch (e) {
			return null;
		}
	}

	function applySavedScopeToFilters(saved) {
		if (!saved) return;
		const filterCont = document.getElementById('filter-continent');
		const filterReg = document.getElementById('filter-region');
		const filterNat = document.getElementById('filter-nation');
		const filterProg = document.getElementById('filter-program');

		if (filterCont && saved.continent && Array.from(filterCont.options).some((o) => o.value === saved.continent)) {
			filterCont.value = saved.continent;
			// Sync dependent region/nation options without triggering network fetch yet

			const cmap = (state.context && state.context.continentMap) || {};
			const contNames = Object.keys(cmap).sort();
			const regNames = [];
			contNames.forEach((c) => {
				if (saved.continent === 'ALL_GLOBAL' || saved.continent === c) {
					Object.keys(cmap[c] || {}).forEach((r) => { if (!regNames.includes(r)) regNames.push(r); });
				}
			});
			if (filterReg) {
				const multiR = regNames.length > 1 || saved.continent === 'ALL_GLOBAL';
				filterReg.innerHTML = (multiR ? '<option value="ALL_CONTINENT">All Regions</option>' : '')
					+ regNames.sort().map((r) => `<option value="${window.EEMTS_UI.escapeHtml(r)}">${window.EEMTS_UI.escapeHtml(r)}</option>`).join('');
				if (saved.region && Array.from(filterReg.options).some((o) => o.value === saved.region)) {
					filterReg.value = saved.region;
				}
			}
			const activeRegVal = filterReg ? filterReg.value : 'ALL_CONTINENT';
			if (filterNat) {
				const natNames = [];
				contNames.forEach((c) => {
					if (saved.continent !== 'ALL_GLOBAL' && saved.continent !== c) return;
					Object.keys(cmap[c] || {}).forEach((r) => {
						if (activeRegVal !== 'ALL_CONTINENT' && activeRegVal !== r) return;
						(cmap[c][r] || []).forEach((n) => { if (!natNames.includes(n)) natNames.push(n); });
					});
				});
				const multiN = natNames.length > 1;
				filterNat.innerHTML = (multiN ? '<option value="ALL_REGION">All Nations in Scope</option>' : '')
					+ natNames.sort().map((n) => `<option value="${window.EEMTS_UI.escapeHtml(n)}">${window.EEMTS_UI.escapeHtml(window.EEMTS_UI.nationWithFlag(n))}</option>`).join('');
				if (saved.nation && Array.from(filterNat.options).some((o) => o.value === saved.nation)) {
					filterNat.value = saved.nation;
				}
			}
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
	let idleCheckTimer = null;
	let idleCountdownTimer = null;
	let idlePromptOpen = false;
	let idleMonitorBound = false;

	async function performSignOut(reasonMsg = '') {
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
		} catch (e) {}
		setStoredSessionToken('');
		resetOtpLoginFields({ clearEmail: true, clearCode: true, showEmailStep: true });
		// Purge cached API responses, portal HTML shell, queued ops & drafts so shared devices never leak data.
		try {
			if (window.caches && caches.keys) {
				const cKeys = await caches.keys();
				await Promise.all(cKeys.filter((k) => k.indexOf('eemts-api') === 0 || k.indexOf('eemts-portal') === 0).map((k) => caches.delete(k)));
			}
		} catch (e) {}
		// The worker also holds the signed-in portal page in its shell cache: ask it to drop that too.
		try {
			if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
				navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_API_CACHE' });
			}
		} catch (e) {}
		try {
			if (window.EEMTS_Offline && typeof window.EEMTS_Offline.clearAllUserData === 'function') {
				await window.EEMTS_Offline.clearAllUserData();
			} else if (window.EEMTS_Offline && typeof window.EEMTS_Offline.clearReadCache === 'function') {
				await window.EEMTS_Offline.clearReadCache();
			}
		} catch (e) {}
		if (reasonMsg) {
			try { sessionStorage.setItem('eemts_signout_notice', reasonMsg); } catch (e) {}
		}
		window.location.reload();
	}

	function sendSilentHeartbeat() {
		if (!state.context || !navigator.onLine) return;
		lastHeartbeatAt = Date.now();
		apiFetch('/auth/heartbeat', { method: 'POST' }).then((r) => { if (r && r.restNonce) cfg.nonce = r.restNonce; }).catch(() => {});
	}

	function showInactivityPrompt() {
		if (idlePromptOpen) return;
		idlePromptOpen = true;
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openSessionTimeout === 'function') {
			const handled = window.EEMTS_ReactOverlays.openSessionTimeout({
				totalSeconds: IDLE_COUNTDOWN_SEC,
				onContinue: async () => {
					try {
						const hbRes = await apiFetch('/auth/heartbeat', { method: 'POST' });
						if (hbRes && hbRes.restNonce) cfg.nonce = hbRes.restNonce;
						idlePromptOpen = false;
						lastActivityAt = Date.now();
						lastHeartbeatAt = Date.now();
						window.EEMTS_UI.toast('Session extended for another 30 minutes.', 'success');
					} catch (err) {
						if (err && (err.status === 401 || err.status === 403)) {
							performSignOut('Your session expired. Please sign in again.');
						} else {
							idlePromptOpen = false;
							lastActivityAt = Date.now();
							window.EEMTS_UI.toast('Connection slow — continuing session locally and will re-sync shortly.', 'warning');
						}
					}
				},
				onSignOut: (reason) => {
					idlePromptOpen = false;
					performSignOut(reason || '');
				},
			});
			if (handled) return;
		}
		let remaining = IDLE_COUNTDOWN_SEC;
		const cdEl = document.getElementById('eemts-idle-countdown');
		const fillEl = document.getElementById('eemts-idle-progress-fill');
		if (cdEl) cdEl.textContent = String(remaining);
		if (fillEl) fillEl.style.width = '100%';

		const modalEl = document.getElementById('eemtsSessionModal');
		if (modalEl && window.bootstrap) {
			window.bootstrap?.Modal.getOrCreateInstance(modalEl)?.show();
			if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
		}

		if (idleCountdownTimer) clearInterval(idleCountdownTimer);
		idleCountdownTimer = setInterval(() => {
			if (!idlePromptOpen) {
				clearInterval(idleCountdownTimer);
				idleCountdownTimer = null;
				return;
			}
			remaining -= 1;
			if (cdEl) cdEl.textContent = String(Math.max(0, remaining));
			if (fillEl) fillEl.style.width = `${Math.max(0, (remaining / IDLE_COUNTDOWN_SEC) * 100)}%`;
			if (remaining <= 0) {
				clearInterval(idleCountdownTimer);
				idleCountdownTimer = null;
				performSignOut('You were signed out automatically after 30 minutes of inactivity.');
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
				if (idleCountdownTimer) { clearInterval(idleCountdownTimer); idleCountdownTimer = null; }
				const btn = document.getElementById('eemts-idle-continue-btn');
				if (btn) { btn.disabled = true; btn.textContent = 'Continuing...'; }
				try {
					const hbRes = await apiFetch('/auth/heartbeat', { method: 'POST' });
					if (hbRes && hbRes.restNonce) cfg.nonce = hbRes.restNonce;
					idlePromptOpen = false;
					lastActivityAt = Date.now();
					lastHeartbeatAt = Date.now();
					const modalEl = document.getElementById('eemtsSessionModal');
					if (modalEl && window.bootstrap) window.bootstrap?.Modal.getOrCreateInstance(modalEl)?.hide();
					window.EEMTS_UI.toast('Session extended for another 30 minutes.', 'success');
				} catch (err) {
					if (err && (err.status === 401 || err.status === 403)) {
						performSignOut('Your session expired. Please sign in again.');
					} else {
						// Transient network/offline error: keep user in portal and retry heartbeat automatically
						idlePromptOpen = false;
						lastActivityAt = Date.now();
						const modalEl = document.getElementById('eemtsSessionModal');
						if (modalEl && window.bootstrap) window.bootstrap?.Modal.getOrCreateInstance(modalEl)?.hide();
						window.EEMTS_UI.toast('Connection slow — continuing session locally and will re-sync shortly.', 'warning');
					}
				} finally {
					if (btn) { btn.disabled = false; btn.textContent = 'Continue Session'; }
				}
			});

			document.getElementById('eemts-idle-signout-btn')?.addEventListener('click', () => {
				performSignOut('');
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

	function enterPortal(ctx, { advanceWallSlide = false } = {}) {
		state.context = ctx;
		emitLegacyEvent('eemts:context-ready', { context: ctx });
		bumpClientSessionExpiry();
		state.profile = ctx.profile || null;
		applyAvatarToNavbar(state.profile);
		document.getElementById('eemts-auth-screen').style.display = 'none';
		const topNavEl = document.getElementById('eemts-top-navbar');
		if (topNavEl) {
			topNavEl.style.display = 'block';
			syncTopbarHeightVar();
			if (window.ResizeObserver && !window.__eemtsTopbarRo) {
				window.__eemtsTopbarRo = new ResizeObserver(() => syncTopbarHeightVar());
				window.__eemtsTopbarRo.observe(topNavEl);
			}
		}
		document.getElementById('eemts-workspace').style.display = 'block';
		document.getElementById('eemts-portal-footer').style.display = 'block';
		const mbn = document.getElementById('eemts-mobile-bottom-nav');
		if (mbn) mbn.style.display = '';

		if (window.EEMTS_IdentityWall && typeof window.EEMTS_IdentityWall.init === 'function') {
			window.EEMTS_IdentityWall.init(8500, { advanceSlide: Boolean(advanceWallSlide) });
		}
		if (window.EEMTS_StoryCoach && window.EEMTS_StoryCoach.init) {
			window.EEMTS_StoryCoach.init({ advanceSlide: Boolean(advanceWallSlide) });
		}
		if (window.EEMTS_GovernanceHub && window.EEMTS_GovernanceHub.init) {
			window.EEMTS_GovernanceHub.init();
		}
		if (!window.__eemtsScopeBridgeBound) {
			window.__eemtsScopeBridgeBound = true;
			window.addEventListener('eemts:scope-changed', (ev) => {
				const d = (ev && ev.detail) || {};
				if (d.source === 'governance' && d.scopeType) {
					applyJurisdictionScope(d.scopeType, d.scopeKey || '', { syncGov: false });
				}
			});
		}
		if (window.EEMTS_CalendarHub && window.EEMTS_CalendarHub.init) {
			window.EEMTS_CalendarHub.init({
				getWorkshops: () => state.workshops,
				getImplementations: () => state.implementations,
				getPrograms: () => state.programs,
				getActiveProgramId: () => state.activeProgramId,
				getContext: () => state.context || {},
			});
		}
		document.querySelectorAll('#eemtsMainTabs button[data-bs-toggle="tab"]').forEach((tabEl) => {
			tabEl.addEventListener('shown.bs.tab', (ev) => {
				const tabId = ev.target ? ev.target.id : '';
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
				if ((isGovTab || isStoriesTab) && window.EEMTS_GovernanceHub && typeof window.EEMTS_GovernanceHub.setProgramFilter === 'function') {
					window.EEMTS_GovernanceHub.setProgramFilter(state.activeProgramId);
				}
				syncMobileNav(tabId);
				if (window.EEMTS_UI && typeof window.EEMTS_UI.haptic === 'function') window.EEMTS_UI.haptic('tap');
				const targetName = ev.target ? (ev.target.textContent || '').trim() : 'Dashboard';
				sendTelemetryBeacon('tab_view', targetName);
			});
		});


		// URL Deep-Linking (Tab & Geographic Scope Persistence + Browser Back/Forward)
		const syncPortalUrl = () => {
			try {
				const url = new URL(window.location.href);
				const activeTabBtn = document.querySelector('#eemtsMainTabs .nav-link.active');
				const tabKey = activeTabBtn ? activeTabBtn.id.replace('tab-btn-', '') : 'analytics';
				url.searchParams.set('tab', tabKey);
				if (state.activeNation && state.activeNation !== 'ALL_REGION') {
					url.searchParams.set('scope', 'nation');
					url.searchParams.set('key', state.activeNation);
				} else if (state.activeRegion && state.activeRegion !== 'ALL_CONTINENT') {
					url.searchParams.set('scope', 'region');
					url.searchParams.set('key', state.activeRegion);
				} else if (state.activeContinent && state.activeContinent !== 'ALL_GLOBAL') {
					url.searchParams.set('scope', 'continent');
					url.searchParams.set('key', state.activeContinent);
				} else {
					url.searchParams.delete('scope');
					url.searchParams.delete('key');
				}
				const tabTitle = activeTabBtn ? (activeTabBtn.textContent || '').trim() : 'Dashboard';
				const scopeTitle = (state.activeNation && state.activeNation !== 'ALL_REGION')
					? state.activeNation
					: ((state.activeRegion && state.activeRegion !== 'ALL_CONTINENT') ? state.activeRegion : ((state.activeContinent && state.activeContinent !== 'ALL_GLOBAL') ? state.activeContinent : 'Global'));
				document.title = `${scopeTitle} — ${tabTitle} | ${cfg.portalTitle || 'EEMTS'}`;
				window.history.replaceState({}, '', url.toString());
			} catch (e) {}
		};

		document.querySelectorAll('#eemtsMainTabs button[data-bs-toggle="tab"]').forEach((tabEl) => {
			tabEl.addEventListener('shown.bs.tab', syncPortalUrl);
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
				if (urlScope && urlKey && window.EEMTS_GovernanceHub && typeof window.EEMTS_GovernanceHub.open === 'function') {
					window.EEMTS_GovernanceHub.open(urlScope, urlKey);
				}
				if (urlTab) {
					activateTabEl(document.getElementById(`tab-btn-${urlTab}`));
				}
				if (urlAction === 'new-ws' && window.EEMTS_Modals) {
					setTimeout(() => window.EEMTS_Modals.openWorkshopModal(null, state.activeProgramId, state.activeNation), 300);
				} else if (urlAction === 'new-impl' && window.EEMTS_Modals) {
					setTimeout(() => window.EEMTS_Modals.openImplementationModal(null, state.activeProgramId, state.activeNation), 300);
				}
			}
		} catch (e) {}

		// Command Search (Ctrl/Cmd + K)
		const openCommandSearch = () => {
			if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openCommandSearch === 'function') {
				window.EEMTS_ReactOverlays.openCommandSearch();
			}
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
		initPwa();
		if (window.EEMTS_Analytics && typeof window.EEMTS_Analytics.wireStaticControls === 'function') {
			window.EEMTS_Analytics.wireStaticControls({
				onNationDrilldown: (nationName) => drilldownToNation(nationName),
			});
		}

		const badge = document.getElementById('eemts-user-badge');
		const logoutBtn = document.getElementById('eemts-logout-btn');
		const firstName = (ctx.name || 'Leader').trim().split(/\s+/)[0];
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
			if (mn) mn.textContent = ctx.name;
			if (mr) mr.textContent = ctx.role;
		}
		if (logoutBtn) {
			logoutBtn.style.display = 'inline-block';
			logoutBtn.onclick = () => performSignOut('');
		}

		const canAdmin = !!(ctx.isAdmin || ctx.canManageUsers || (ctx.capabilities && ctx.capabilities.can_manage_users));
		const adminTab = document.getElementById('nav-item-admin');
		if (adminTab) adminTab.style.display = canAdmin ? 'block' : 'none';
		const mobileAdminBtn = document.getElementById('mbn-btn-admin');
		if (mobileAdminBtn) mobileAdminBtn.style.display = canAdmin ? '' : 'none';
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
		['btn-hero-new-record-wrap', 'btn-hero-add-ws', 'btn-hero-add-impl', 'btn-add-workshop', 'btn-add-implementation'].forEach((id) => {
			const el = document.getElementById(id);
			if (el) el.style.setProperty('display', canEnter ? '' : 'none', canEnter ? '' : 'important');
		});
		['btn-tab-add-books'].forEach((id) => {
			const el = document.getElementById(id);
			if (el) el.style.setProperty('display', canBooks ? '' : 'none', canBooks ? '' : 'important');
		});
		['btn-open-restock-tab'].forEach((id) => {
			const el = document.getElementById(id);
			if (el) el.style.setProperty('display', canHfk ? '' : 'none', canHfk ? '' : 'important');
		});
		const mbnQuick = document.getElementById('mbn-btn-quick');
		if (mbnQuick) mbnQuick.style.display = (canEnter || canBooks || canHfk) ? '' : 'none';

		state.activeContinent = document.getElementById('filter-continent')?.value || 'ALL_GLOBAL';
		state.activeRegion = document.getElementById('filter-region')?.value || 'ALL_CONTINENT';
		state.activeNation = document.getElementById('filter-nation')?.value || 'ALL_REGION';
		state.activeProgramId = Number(document.getElementById('filter-program')?.value || 0);

		// Global Year & Custom Date Range Filter bindings
		document.getElementById('filter-year')?.addEventListener('change', (e) => {
			state.activeYear = e.target.value;
			if (window.EEMTS_CalendarHub && typeof window.EEMTS_CalendarHub.jumpToDate === 'function') window.EEMTS_CalendarHub.jumpToDate(state.activeYear);
			emitLegacyEvent('eemts:calendar-jump', { target: state.activeYear });
			renderCurrentViews();
		});
		document.getElementById('filter-date-from')?.addEventListener('change', (e) => {
			state.dateFrom = e.target.value;
			const dtEl = document.getElementById('filter-date-to');
			if (state.dateFrom && state.dateTo && state.dateFrom > state.dateTo) {
				state.dateTo = state.dateFrom;
				if (dtEl) dtEl.value = state.dateTo;
				window.EEMTS_UI?.toast('Adjusted end date to match start date.', 'info');
			}
			if (window.EEMTS_CalendarHub && typeof window.EEMTS_CalendarHub.jumpToDate === 'function') window.EEMTS_CalendarHub.jumpToDate(state.dateFrom);
			emitLegacyEvent('eemts:calendar-jump', { target: state.dateFrom });
			renderCurrentViews();
		});
		document.getElementById('filter-date-to')?.addEventListener('change', (e) => {
			state.dateTo = e.target.value;
			const dfEl = document.getElementById('filter-date-from');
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
			const fy = document.getElementById('filter-year');
			const df = document.getElementById('filter-date-from');
			const dt = document.getElementById('filter-date-to');
			const fp = document.getElementById('filter-program');
			if (fy) fy.value = 'ALL';
			if (df) df.value = '';
			if (dt) dt.value = '';
			if (fp) fp.value = '0';

			const fc = document.getElementById('filter-continent');
			const fr = document.getElementById('filter-region');
			const fn = document.getElementById('filter-nation');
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
				refreshWorkspace();
			}
		});

		document.getElementById('btn-reset-dates')?.addEventListener('click', (ev) => {
			const rBtn = ev.currentTarget;
			if (rBtn) { rBtn.classList.remove('is-spinning'); void rBtn.offsetWidth; rBtn.classList.add('is-spinning'); }
			state.activeYear = 'ALL';
			state.dateFrom = '';
			state.dateTo = '';
			const fy = document.getElementById('filter-year');
			const df = document.getElementById('filter-date-from');
			const dt = document.getElementById('filter-date-to');
			if (fy) fy.value = 'ALL';
			if (df) df.value = '';
			if (dt) dt.value = '';
			renderCurrentViews();
		});

		document.getElementById('tab-btn-analytics')?.addEventListener('shown.bs.tab', () => {
			renderCurrentViews();
		});

		window.EEMTS_Modals.init({
			getPrograms: () => state.programs,
			getEditableNations: () => (state.context && state.context.editableNations) || [],
			getContext: () => state.context || {},
			getCategoryLabels: (cat) => getCategoryLabels(cat),
			getInventory: () => state.inventory,
			apiFetch,
			onSaved: async (meta) => {
				await refreshWorkspace();
				// Automatically launch the 3-Step Guided Story Builder when a Workshop is marked Completed without a story
				if (meta && meta.type === 'workshop' && meta.status === 'Completed' && meta.code) {
					const wsRow = state.workshops.find((w) => w.code === meta.code);
					if (wsRow && Number(wsRow.storyCount) === 0) {
						const pCfg = (state.programs.find((p) => Number(p.id) === Number(meta.programId)) || {}).story_collection_config || {};
						window.EEMTS_UI.toast('Workshop completed! Please share a story with photos using the Guided Story Builder.', 'primary');
						window.EEMTS_Stories.openStoryManager(
							'workshop',
							meta.code,
							(type, code) => apiFetch(`/stories/${type}/${encodeURIComponent(code)}`),
							(mediaId) => apiFetch(`/stories/media/${mediaId}`, { method: 'DELETE' }),
							async (type, code, bundles) => {
								await apiFetch(`/stories/${type}/${encodeURIComponent(code)}`, {
									method: 'POST',
									body: JSON.stringify({ stories: bundles }),
								});
							},
							() => refreshWorkspace(),
							pCfg
						);
					}
				}
			},
		});

		document.getElementById('eemts-open-profile-btn')?.addEventListener('click', openProfileModal);
		document.getElementById('btn-open-strategic-plan')?.addEventListener('click', openStrategicPlanModal);
		document.getElementById('btn-manage-nation-programs')?.addEventListener('click', openManageProgramsModal);
		document.getElementById('btn-sp-add-books')?.addEventListener('click', () => window.EEMTS_Modals.openAddBooksModal(state.activeProgramId, state.activeNation));
		const stickyBar = document.getElementById('eemts-sticky-scope-bar');
		const mainFilterWrap = document.getElementById('eemts-main-filter-bar-wrap');
		let syncStickyScopeBar = () => {};
		if (stickyBar && mainFilterWrap && !window.__eemtsStickyScrollBound) {
			window.__eemtsStickyScrollBound = true;
			const syncStickyVisibility = () => {
				if (stickyBar.classList.contains('eemts-react-owned')) return;
				const hideStickyTabs = ['tab-btn-restocks', 'tab-btn-calendar', 'tab-btn-stories', 'tab-btn-admin'];
				const isHiddenTab = hideStickyTabs.some((id) => document.getElementById(id)?.classList.contains('active'));
				// On phones the directional filter bar takes this place when it sticks (same top): never show both.
				const filterStuck = mainFilterWrap.classList.contains('is-mobile-stuck');
				if (isHiddenTab || filterStuck || mainFilterWrap.offsetParent === null) {
					stickyBar.style.display = 'none';
					return;
				}
				const topbarH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--eemts-topbar-h')) || 66;
				const rect = mainFilterWrap.getBoundingClientRect();
				stickyBar.style.display = rect.bottom < topbarH ? 'block' : 'none';
			};
			syncStickyScopeBar = syncStickyVisibility;
			window.addEventListener('scroll', syncStickyVisibility, { passive: true });
			window.addEventListener('resize', syncStickyVisibility, { passive: true });
			document.getElementById('btn-sticky-jump-filters')?.addEventListener('click', () => {
				mainFilterWrap.scrollIntoView({ behavior: 'smooth', block: 'center' }); setGeneralFilterOpen(true);
			});
		}

		const genFilterBtn = document.getElementById('btn-toggle-general-filters');
		const genFilterDrawer = document.getElementById('eemts-filter-drawer');
		const genFilterWrap = document.getElementById('eemts-main-filter-bar-wrap');
		const greetingBar = document.querySelector('.eemts-greeting-bar');
		const setGeneralFilterOpen = (openState) => {
			if (!genFilterBtn || !genFilterDrawer) return;
			const nextOpen = Boolean(openState);
			genFilterBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
			genFilterBtn.classList.toggle('is-open', nextOpen);
			genFilterDrawer.classList.toggle('is-open', nextOpen);
			genFilterDrawer.setAttribute('aria-hidden', nextOpen ? 'false' : 'true');
			if (genFilterWrap) genFilterWrap.classList.toggle('is-drawer-open', nextOpen);
			if (nextOpen && genFilterWrap && genFilterWrap.classList.contains('is-mobile-stuck')) {
				const wRect = genFilterWrap.getBoundingClientRect();
				genFilterDrawer.style.position = 'fixed';
				genFilterDrawer.style.top = `${Math.round(wRect.bottom)}px`;
				genFilterDrawer.style.left = '0';
				genFilterDrawer.style.right = '0';
				genFilterDrawer.style.zIndex = '1024';
			} else {
				genFilterDrawer.style.position = '';
				genFilterDrawer.style.top = '';
				genFilterDrawer.style.left = '';
				genFilterDrawer.style.right = '';
				genFilterDrawer.style.zIndex = '';
			}
		};
		genFilterBtn?.addEventListener('click', (ev) => {
			ev.stopPropagation();
			const isCurOpen = genFilterDrawer?.classList.contains('is-open');
			setGeneralFilterOpen(!isCurOpen);
			if (window.EEMTS_UI && window.EEMTS_UI.haptic) window.EEMTS_UI.haptic('tap');
		});
		document.addEventListener('click', (ev) => {
			if (genFilterDrawer?.classList.contains('is-open') && greetingBar && !greetingBar.contains(ev.target)) {
				setGeneralFilterOpen(false);
			}
		});
		document.addEventListener('keydown', (ev) => {
			if (ev.key === 'Escape' && genFilterDrawer?.classList.contains('is-open')) {
				setGeneralFilterOpen(false);
			}
		});

		// Mobile-Only Directional Sticky Filter Bar (Region/Continent/Global jurisdictions on Dashboard, Workshops, Implementations, Scope tabs)
		const stickySentinel = document.getElementById('eemts-filter-sticky-sentinel');
		if (stickySentinel && genFilterWrap && !window.__eemtsFilterStickyBound) {
			window.__eemtsFilterStickyBound = true;
			let lastScrollY = window.scrollY || 0;
			const isEligibleMobileStickyContext = () => {
				if (window.innerWidth >= 768) return false;
				// Must be a multi-nation jurisdiction (Region, Continent, or Global — not single-nation locked)
				const isMultiNationScope = (state.activeNation === 'ALL_REGION');
				if (!isMultiNationScope) return false;
				// Must be on Dashboard, Workshops, Implementations, or Region/Continent/Global tab
				const activeTabId = document.querySelector('#eemtsMainTabs .nav-link.active')?.id || 'tab-btn-analytics';
				return ['tab-btn-analytics', 'tab-btn-workshops', 'tab-btn-implementations', 'tab-btn-restocks'].includes(activeTabId);
			};

			const syncMobileDirectionalSticky = () => {
				if (document.querySelector('.eemts-greeting-bar')?.classList.contains('eemts-react-owned')) return;
				const curY = Math.max(0, window.scrollY || window.pageYOffset || 0);
				if (!isEligibleMobileStickyContext()) {
					genFilterWrap.classList.remove('is-mobile-stuck', 'is-sticky-visible', 'is-sticky-hidden');
					lastScrollY = curY;
					return;
				}
				const topbarH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--eemts-topbar-h')) || 66;
				const sRect = stickySentinel.getBoundingClientRect();
				const pastRestingSpot = sRect.top < (topbarH - 6);

				if (!pastRestingSpot) {
					// At rest near top: transparent background, inline placement
					genFilterWrap.classList.remove('is-mobile-stuck', 'is-sticky-visible', 'is-sticky-hidden');
					if (genFilterDrawer?.classList.contains('is-open')) {
						genFilterDrawer.style.position = '';
						genFilterDrawer.style.top = '';
					}
				} else {
					genFilterWrap.classList.add('is-mobile-stuck');
					const drawerOpen = Boolean(genFilterDrawer?.classList.contains('is-open'));
					if (drawerOpen || curY > lastScrollY + 4) {
						// Scrolling DOWN (or drawer open): show white sticky filter bar
						genFilterWrap.classList.add('is-sticky-visible');
						genFilterWrap.classList.remove('is-sticky-hidden');
					} else if (curY < lastScrollY - 4) {
						// Scrolling UP: hide sticky filter bar cleanly
						genFilterWrap.classList.add('is-sticky-hidden');
						genFilterWrap.classList.remove('is-sticky-visible');
					}
				}
				lastScrollY = curY;
				// Runs after the class change above, so the scope bar never shows for a frame under the stuck filter bar.
				syncStickyScopeBar();
			};

			window.addEventListener('scroll', syncMobileDirectionalSticky, { passive: true });
			window.addEventListener('resize', syncMobileDirectionalSticky, { passive: true });
			document.querySelectorAll('#eemtsMainTabs button[data-bs-toggle="tab"]').forEach((tBtn) => {
				tBtn.addEventListener('shown.bs.tab', syncMobileDirectionalSticky);
			});
			syncMobileDirectionalSticky();
		}

		// Sync Mobile Bottom Navigation Bar with Bootstrap Tabs
		document.querySelectorAll('.eemts-mbn-item[data-tab-target]').forEach((btn) => {
			btn.addEventListener('click', () => {
				const targetId = btn.getAttribute('data-tab-target');
				activateTabEl(document.getElementById(targetId));
				syncMobileNav(targetId);
				window.scrollTo({ top: 0, behavior: 'smooth' });
			});
		});
		bindMobileNavSheets();

		// Manual Sync Now click delegation for Low-Connectivity Banner
		document.addEventListener('click', (ev) => {
			if (ev.target && ev.target.id === 'btn-manual-sync-now') {
				window.EEMTS_Offline.flushQueue(
					(endpoint, payload) => apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) }),
					() => refreshWorkspace()
				);
			}
		});

		const bindClick = (id, fn) => {
			const el = document.getElementById(id);
			if (el) el.onclick = fn;
		};
		bindClick('btn-add-workshop', () =>
			window.EEMTS_Modals.openWorkshopModal(null, state.activeProgramId, state.activeNation));
		bindClick('btn-add-implementation', () =>
			window.EEMTS_Modals.openImplementationModal(null, state.activeProgramId, state.activeNation));
		document.getElementById('btn-tab-add-books')?.addEventListener('click', () => window.EEMTS_Modals.openAddBooksModal(state.activeProgramId, state.activeNation));
		bindClick('btn-refresh-restocks', () => refreshWorkspace());
		document.getElementById('btn-open-restock-tab')?.addEventListener('click', () =>
			window.EEMTS_Modals.openRestockModal(state.activeProgramId, state.activeNation)
		);
		document.getElementById('btn-jump-workshops')?.addEventListener('click', () => showTabAction('workshops'));
		['btn-jump-stories', 'btn-jump-stories-arrow'].forEach((id) => {
			document.getElementById(id)?.addEventListener('click', () => openStoriesViewAction('all'));
		});
		document.getElementById('eemts-story-ws-box')?.addEventListener('click', () => openStoriesViewAction('workshop'));
		document.getElementById('eemts-story-impl-box')?.addEventListener('click', () => openStoriesViewAction('implementation'));
		document.getElementById('btn-hero-add-ws')?.addEventListener('click', () =>
			window.EEMTS_Modals.openWorkshopModal(null, state.activeProgramId, state.activeNation)
		);
		document.getElementById('btn-hero-add-impl')?.addEventListener('click', () =>
			window.EEMTS_Modals.openImplementationModal(null, state.activeProgramId, state.activeNation)
		);

		document.getElementById('ws-search')?.addEventListener('input', () => { state.wsPage = 1; renderCurrentViews(); });
		document.getElementById('ws-status-filter')?.addEventListener('change', () => { state.wsPage = 1; renderCurrentViews(); });
		document.getElementById('impl-search')?.addEventListener('input', () => { state.implPage = 1; renderCurrentViews(); });
		document.getElementById('impl-status-filter')?.addEventListener('change', () => { state.implPage = 1; renderCurrentViews(); });

		bindClick('btn-export-ws', () => exportWorkshopsCsv());
		bindClick('btn-export-impl', () => exportImplementationsCsv());

		refreshWorkspace();
		installFrontendErrorCapture();
		document.getElementById('adm-syslog-level')?.addEventListener('change', loadSystemLogs);
		document.getElementById('btn-refresh-syslogs')?.addEventListener('click', loadSystemLogs);
		if (canAdmin) { loadAdminConsole(); loadSystemLogs(); }
	}


	function startNdSetupWizard(ctx) {
		emitLegacyEvent('eemts:auth-state', { mode: 'nd-wizard', context: ctx });
		if (document.getElementById('eemts-auth-screen')?.classList.contains('eemts-react-owned')) return;
	}

	function showIfwPendingGate(ctx) {
		emitLegacyEvent('eemts:auth-state', { mode: 'ifw-pending', context: ctx });
		if (document.getElementById('eemts-auth-screen')?.classList.contains('eemts-react-owned')) return;
	}

	/* Reference data (nation hierarchy, world nations used for flags, programs, pinned events) is only
	   returned by /bootstrap to signed-in visitors. After an in-page sign-in it is reloaded before the
	   workspace opens, so flags, filters and program lists work without a page refresh. */
	function applyBootReferenceData(boot) {
		if (!boot || typeof boot !== 'object') return;
		state.hierarchy = boot.hierarchy || { continents: [] };
		window.EEMTS_UI.setWorldNations(boot.worldNations || []);
		state.programs = boot.programs || [];
		state.allPrograms = boot.allPrograms || boot.programs || [];
		state.pinnedRecordCodes = Array.isArray(boot.pinnedRecordCodes) ? boot.pinnedRecordCodes : [];
	}

	async function reloadBootReferenceData() {
		try {
			const fresh = await apiFetch('/bootstrap', { cache: 'no-store' });
			if (fresh && fresh.authenticated) {
				if (fresh.restNonce) cfg.nonce = fresh.restNonce;
				applyBootReferenceData(fresh);
			}
		} catch (e) {}
	}

	function routeContextEntry(ctx, { advanceWallSlide = false } = {}) {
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
		const landingMode = (ctx.preferences && ctx.preferences.landingScopeMode) || 'remember';
		if (landingMode !== 'highest') {
			const savedScope = loadSavedScopePreference(ctx.email);
			if (savedScope) {
				applySavedScopeToFilters(savedScope);
			}
		}
		enterPortal(ctx, { advanceWallSlide });
	}

	/* React migration bridge. React screens (frontend/, built to assets/react/) read legacy state and
	   use the legacy apiFetch; lifecycle events tell them when to re-render. Legacy stays the owner of
	   session, filters and data until the last screen is migrated. See frontend/README.md. */
	function emitLegacyEvent(name, detail) {
		try { window.dispatchEvent(new CustomEvent(name, { detail })); } catch (e) {}
	}

	window.EEMTS_Legacy = {
		getState: () => state,
		apiFetch: (path, options) => apiFetch(path, options || {}),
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
				window.EEMTS_Modals.openWorkshopModal(null, state.activeProgramId, state.activeNation, startDate ? { startDate } : {});
			},
			addImplementation: (startDate) => {
				window.EEMTS_Modals.openImplementationModal(null, state.activeProgramId, state.activeNation, startDate ? { startDate } : {});
			},
			togglePin: (code) => window.EEMTS_togglePinnedRecord(code),
			openRecordInTab: (type, code) => {
				activateTabEl(document.getElementById(type === 'workshop' ? 'tab-btn-workshops' : 'tab-btn-implementations'));
				const searchEl = document.getElementById(type === 'workshop' ? 'ws-search' : 'impl-search');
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
				if (window.EEMTS_Drilldown && typeof window.EEMTS_Drilldown.open === 'function') window.EEMTS_Drilldown.open(spec);
			},
			drillNation: (nationName) => drilldownToNation(nationName),
			showTab: (paneId) => showTabAction(paneId),
			openStoriesView: (filterKind) => openStoriesViewAction(filterKind || 'all'),
		},
		auth: {
			completeSession: async (res, opts = {}) => {
				if (res && res.sessionToken) {
					setStoredSessionToken(res.sessionToken, res);
					await reloadBootReferenceData();
				}
				if (res && res.context) {
					state.context = res.context;
					sessionStorage.setItem('eemts_wall_advanced', '1');
					if (!opts.skipRoute) {
						routeContextEntry(res.context, { advanceWallSlide: true });
					}
				}
			},
			routeContext: (ctx) => {
				if (!ctx) return;
				state.context = ctx;
				sessionStorage.setItem('eemts_wall_advanced', '1');
				routeContextEntry(ctx, { advanceWallSlide: true });
			},
			completeNationSetup: (res) => {
				if (res && res.context) state.context = res.context;
				if (res && Array.isArray(res.programs)) state.programs = res.programs;
				if (res && Array.isArray(res.allPrograms)) state.allPrograms = res.allPrograms;
				populateSelectors();
				sessionStorage.setItem('eemts_wall_advanced', '1');
				enterPortal(state.context, { advanceWallSlide: true });
			},
			signOut: (reason = '') => performSignOut(reason),
			passkeyRegistrationPayload: (cred, label) => passkeyRegistrationPayload(cred, label),
		},
	};

	async function init() {
		if (navigator.onLine && window.EEMTS_Offline && typeof window.EEMTS_Offline.clearReadCache === 'function') {
			window.EEMTS_Offline.clearReadCache();
		}
		startClock();
		initThemeToggle();
		if (window.EEMTS_UI && window.EEMTS_UI.setLowDataMode) {
			window.EEMTS_UI.setLowDataMode(window.EEMTS_UI.isLowDataMode());
			document.getElementById('eemts-low-data-toggle-btn')?.addEventListener('click', () => {
				window.EEMTS_UI.toggleLowDataMode();
				// Re-render the loaded governance scope so its media follows the new mode (never a first load).
				const hub = window.EEMTS_GovernanceHub;
				if (hub && typeof hub.reload === 'function' && typeof hub.getCurrent === 'function' && hub.getCurrent()) hub.reload();
			});
		}
		initPwa();
		if (window.EEMTS_Offline && typeof window.EEMTS_Offline.setPoster === 'function') {
			window.EEMTS_Offline.setPoster(
				(endpoint, payload) => apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) }),
				() => refreshWorkspace()
			);
		}
		window.addEventListener('online', () => {
			window.EEMTS_Offline.flushQueue(
				(endpoint, payload) => apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) }),
				() => refreshWorkspace()
			);
		});
		window.addEventListener('offline', () => window.EEMTS_Offline.renderStatus());
		if (window.EEMTS_Offline && typeof window.EEMTS_Offline.renderStatus === 'function') {
			window.EEMTS_Offline.renderStatus().catch(() => {});
		}

		// Instant 0ms session awareness: if already logged in within safe window, stay in workspace without flashing login screen
		let expTs = 0;
		try { expTs = Number(localStorage.getItem('eemts_session_expires_at') || '0'); } catch (e) {}
		// The session token itself is no longer persisted; the expiry hint alone drives the pre-paint state.
		const hasValidClientToken = Boolean(getStoredSessionToken()) || (expTs > 0 && Date.now() < expTs);
		const hasActiveSessionHint = document.documentElement.classList.contains('eemts-session-active') || hasValidClientToken;
		try {
			const preParams = new URLSearchParams(window.location.search);
			const hasSetupLink = Boolean(preParams.get('eemts_first_setup') || preParams.get('eemts_pin_reset'));
			if (hasActiveSessionHint && !hasSetupLink) {
				const authEl = document.getElementById('eemts-auth-screen');
				const topEl = document.getElementById('eemts-top-navbar');
				const wsEl = document.getElementById('eemts-workspace');
				const ftEl = document.getElementById('eemts-portal-footer');
				if (authEl) authEl.style.display = 'none';
				if (topEl) topEl.style.display = 'block';
				if (wsEl) wsEl.style.display = 'block';
				if (ftEl) ftEl.style.display = 'block';
			} else if (!hasSetupLink) {
				const preAcct = JSON.parse(localStorage.getItem('eemts_account_configured') || 'null');
				if (preAcct && preAcct.email && preAcct.hasPin) {
					const ld = document.getElementById('eemts-auth-loader');
					const ob = document.getElementById('eemts-otp-box');
					const emIn = document.getElementById('eemts-otp-email');
					const pStep = document.getElementById('eemts-login-step-pin');
					const eStep = document.getElementById('eemts-otp-step-email');
					const chipW = document.getElementById('eemts-pin-active-email-wrap');
					const chipEl = document.getElementById('eemts-pin-active-email-chip');
					if (emIn) emIn.value = preAcct.email;
					if (chipEl) chipEl.textContent = preAcct.email;
					if (chipW) chipW.style.display = 'flex';
					updateLoginGreeting({ mode: 'returning', firstName: preAcct.firstName || '' });
					if (ld) ld.style.display = 'none';
					if (ob) ob.style.display = 'block';
					if (eStep) eStep.style.display = 'none';
					if (pStep) pStep.style.display = 'block';
				}
			}
		} catch (e) {}

		const bootAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
		const bootTimer = bootAbort ? setTimeout(() => bootAbort.abort(), 8000) : null;
		let boot = {};
		try {
			boot = await apiFetch('/bootstrap', { cache: 'no-store', ...(bootAbort ? { signal: bootAbort.signal } : {}) });
		} catch (bootErr) {
			const isAuthRejected = Boolean(bootErr && (bootErr.status === 401 || bootErr.status === 403));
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

	window.EEMTS_isRecordPinned = function (code) {
		const up = String(code || '').trim().toUpperCase();
		return Boolean(up) && Array.isArray(state.pinnedRecordCodes) && state.pinnedRecordCodes.indexOf(up) !== -1;
	};

	window.EEMTS_togglePinnedRecord = async function (code) {
		const up = String(code || '').trim().toUpperCase();
		if (!up) return false;
		try {
			const res = await apiFetch('/calendar/pin-toggle', {
				method: 'POST',
				body: JSON.stringify({ code: up }),
			});
			if (res && Array.isArray(res.pinnedRecordCodes)) {
				state.pinnedRecordCodes = res.pinnedRecordCodes;
			} else if (window.EEMTS_isRecordPinned(up)) {
				state.pinnedRecordCodes = state.pinnedRecordCodes.filter((c) => c !== up);
			} else {
				state.pinnedRecordCodes = state.pinnedRecordCodes.concat([up]);
			}
			if (window.EEMTS_UI && window.EEMTS_UI.haptic) window.EEMTS_UI.haptic('tap');
			if (window.EEMTS_CalendarHub && typeof window.EEMTS_CalendarHub.refresh === 'function') {
				window.EEMTS_CalendarHub.refresh();
			}
			emitLegacyEvent('eemts:pins-changed', { code: up, pinned: window.EEMTS_isRecordPinned(up) });
			return window.EEMTS_isRecordPinned(up);
		} catch (err) {
			if (window.EEMTS_UI && window.EEMTS_UI.toast) {
				window.EEMTS_UI.toast(err.message || 'Could not update pinned status.', 'danger');
			}
			return window.EEMTS_isRecordPinned(up);
		}
	};


		window.EEMTS_I18N.init(boot.locales || {}, boot.translations || {}, {
			dynamicTranslateReady: !!boot.dynamicTranslateReady,
			translateEndpoint: (locale, texts) =>
				apiFetch('/translate', { method: 'POST', body: JSON.stringify({ locale, texts }) }),
			onLocaleChanged: async () => {
				if (state.context) {
					await translateActiveRecords();
					renderCurrentViews();
					if (window.EEMTS_StoryCoach && window.EEMTS_StoryCoach.renderCard) window.EEMTS_StoryCoach.renderCard();
				}
			},
		});

		const authLoaderEl = document.getElementById('eemts-auth-loader'); if (authLoaderEl) authLoaderEl.style.display = 'none';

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
			const authEl = document.getElementById('eemts-auth-screen');
			const topEl = document.getElementById('eemts-top-navbar');
			const wsEl = document.getElementById('eemts-workspace');
			const ftEl = document.getElementById('eemts-portal-footer');
			const mbnEl = document.getElementById('eemts-mobile-bottom-nav');
			if (authEl) authEl.style.display = '';
			if (topEl) topEl.style.display = 'none';
			if (wsEl) wsEl.style.display = 'none';
			if (ftEl) ftEl.style.display = 'none';
			if (mbnEl) mbnEl.style.display = 'none';
			localStorage.removeItem('eemts_last_user_name');
			const initParams = new URLSearchParams(window.location.search);
			const hasUrlToken = Boolean(initParams.get('eemts_first_setup') || initParams.get('eemts_pin_reset'));
			let initialSavedAcct = null;
			try { initialSavedAcct = JSON.parse(localStorage.getItem('eemts_account_configured') || 'null'); } catch (e) {}
			const hasRememberedAcct = !hasUrlToken && Boolean(initialSavedAcct && initialSavedAcct.email && initialSavedAcct.hasPin);

			if (!hasUrlToken && !hasRememberedAcct) {
				resetOtpLoginFields({ clearEmail: true, clearCode: true, showEmailStep: true });
			}
			const otpBoxEl = document.getElementById('eemts-otp-box'); if (otpBoxEl) otpBoxEl.style.display = 'block';
			emitLegacyEvent('eemts:auth-state', { mode: 'ready' });

			window.addEventListener('pageshow', () => {
				if (!state.context && !hasUrlToken) {
					let acctNow = null;
					try { acctNow = JSON.parse(localStorage.getItem('eemts_account_configured') || 'null'); } catch (e) {}
					if (acctNow && acctNow.email && acctNow.hasPin) {
						const eEl = document.getElementById('eemts-otp-email');
						if (eEl) eEl.value = acctNow.email;
						updateLoginGreeting({ mode: 'returning', firstName: acctNow.firstName || '' });
						if (authShowLoginStep) authShowLoginStep('pin');
					} else {
						resetOtpLoginFields({ clearEmail: true, clearCode: true, showEmailStep: true });
						updateLoginGreeting({ mode: 'initial' });
					}
				}
			});

			if (hasRememberedAcct) {
				updateLoginGreeting({ mode: 'returning', firstName: initialSavedAcct.firstName || '' });
			} else {
				updateLoginGreeting({ mode: 'initial' });
			}
		}
	}

	let __eemtsAuthControlsWired = false;
	/* wireAuthControls() publishes its step switcher here for the boot code's pageshow handler. */
	let authShowLoginStep = null;
	function wireAuthControls() {
		if (__eemtsAuthControlsWired) return;
		if (document.getElementById('eemts-auth-screen')?.classList.contains('eemts-react-owned')) return;
		__eemtsAuthControlsWired = true;
	}

	document.addEventListener('DOMContentLoaded', () => {
		if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
		wireAuthControls();
		init().catch((err) => {
			const loader = document.getElementById('eemts-auth-loader');
			if (loader) loader.style.display = 'none';
			showAuthError(err.message || 'Failed to initialize EEMTS.');
			emitLegacyEvent('eemts:auth-state', { mode: 'error', message: err.message || 'Failed to initialize EEMTS.' });
		});
	});
})();
