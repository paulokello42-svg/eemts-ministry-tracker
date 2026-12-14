(() => {
	const cfg = window.EEMTS_CONFIG || {};
	if (window.EEMTS_registerModuleVersion) window.EEMTS_registerModuleVersion('state', '6.9.1');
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

	function renderInventory() {
		const tbody = document.getElementById('eemts-stock-balances-tbody');
		if (!tbody) return;
		const esc = window.EEMTS_UI.escapeHtml;
		const tr = (s) => (window.EEMTS_I18N && window.EEMTS_I18N.t ? window.EEMTS_I18N.t(s) : s);
		const rows = state.inventory.byProgram || [];
		const govProgId = (window.EEMTS_GovernanceHub && window.EEMTS_GovernanceHub.getSelectedProgramId) ? Number(window.EEMTS_GovernanceHub.getSelectedProgramId() || 0) : 0;
		const effProgId = govProgId || Number(state.activeProgramId || 0);
		const targetRows = effProgId
			? rows.filter((r) => Number(r.programId) === effProgId)
			: rows.filter((r) => r.initPrimary > 0 || r.initSecondary > 0 || r.currPrimary !== 0 || r.currSecondary !== 0);

		if (!targetRows.length) {
			tbody.innerHTML = `
				<tr>
					<td colspan="5" class="text-center text-muted py-4">
						${esc(tr('No material stock balances recorded yet.'))}
					</td>
				</tr>
			`;
			return;
		}

		tbody.innerHTML = targetRows.map((item) => {
			const progObj = state.programs.find((p) => Number(p.id) === Number(item.programId)) || state.allPrograms.find((p) => Number(p.id) === Number(item.programId)) || {};
			const pCfg = progObj.data_collection_config || {};
			const brandClr = esc(pCfg.brand_primary || '#003595');
			const isSingleBook = Boolean(pCfg.single_book_only || Number(pCfg.secondary_per_trainee ?? 1) <= 0 || !item.secondaryMaterialName);
			const initP = Number(item.initPrimary || 0);
			const currP = Number(item.currPrimary || 0);
			const initS = Number(item.initSecondary || 0);
			const currS = Number(item.currSecondary || 0);
			const lowP = initP > 0 && currP < initP * 0.15;
			const lowS = !isSingleBook && initS > 0 && currS < initS * 0.15;
			const isLow = lowP || lowS;

			const totalInit = initP + (isSingleBook ? 0 : initS);
			const totalCurr = Math.max(0, currP) + (isSingleBook ? 0 : Math.max(0, currS));
			const dispPct = totalInit > 0 ? Math.min(100, Math.max(0, Math.round(((totalInit - totalCurr) / totalInit) * 100))) : 0;

			const pCell = `
				<div class="fw-semibold text-dark small">${esc(window.EEMTS_I18N.d(item.primaryMaterialName || 'Primary Book'))}</div>
				<div class="eemts-card-sub eemts-tabular">Initial: <strong>${initP.toLocaleString()}</strong> &middot; Current: <strong class="${lowP ? 'text-danger' : 'eemts-text-blue'}">${currP.toLocaleString()}</strong></div>
			`;
			const sCell = isSingleBook
				? '<span class="eemts-soft-badge">Single-Book Program</span>'
				: `<div class="fw-semibold text-dark small">${esc(window.EEMTS_I18N.d(item.secondaryMaterialName || 'Secondary Book'))}</div>
				   <div class="eemts-card-sub eemts-tabular">Initial: <strong>${initS.toLocaleString()}</strong> &middot; Current: <strong class="${lowS ? 'text-danger' : 'eemts-text-blue'}">${currS.toLocaleString()}</strong></div>`;

			const runwayDays = totalInit > 0 ? Math.min(90, Math.round((totalCurr / Math.max(1, totalInit)) * 90)) : (totalCurr > 0 ? 60 : 0);
			const runwayPct = Math.min(100, Math.max(6, Math.round((runwayDays / 60) * 100)));
			const statusBadge = (isLow
				? '<span class="eemts-badge-red">Low Stock</span>'
				: '<span class="eemts-badge-green-soft">Healthy</span>')
				+ `<div class="mt-2"><div class="d-flex justify-content-between text-muted" style="font-size:0.68rem;"><span>60d Runway</span><span class="eemts-tabular fw-semibold">${runwayDays >= 60 ? '60d+' : runwayDays + 'd'}</span></div><div class="eemts-runway-mini-track mt-1"><div class="eemts-runway-mini-fill ${isLow ? 'is-warn' : ''}" style="width:${runwayPct}%;"></div></div></div>`;

			const isHfkProg = String(progObj.code_prefix || '').toUpperCase() === 'HFK' || String(item.programName || '').toLowerCase().indexOf('hope for kids') !== -1;
			return `
				<tr class="eemts-stock-bal-row" style="cursor:pointer;"
					data-prog-id="${Number(item.programId)}"
					data-is-low="${isLow ? '1' : '0'}"
					data-is-hfk="${isHfkProg ? '1' : '0'}"
					data-prog-name="${esc(window.EEMTS_I18N.d(item.programName || ''))}"
					data-p-name="${esc(window.EEMTS_I18N.d(item.primaryMaterialName || 'Primary Book'))}"
					data-p-init="${initP.toLocaleString()}"
					data-p-curr="${currP.toLocaleString()}"
					data-s-name="${isSingleBook ? '' : esc(window.EEMTS_I18N.d(item.secondaryMaterialName || 'Secondary Book'))}"
					data-s-init="${initS.toLocaleString()}"
					data-s-curr="${currS.toLocaleString()}"
					data-disp-pct="${dispPct}%">
					<td>
						<div class="d-flex align-items-center gap-2">
							<span style="width:8px;height:8px;border-radius:50%;background:${brandClr};display:inline-block;flex:0 0 auto;"></span>
							<span class="fw-semibold text-dark">${esc(window.EEMTS_I18N.d(item.programName || ''))}</span>
						</div>
					</td>
					<td>${pCell}</td>
					<td>${sCell}</td>
					<td class="eemts-tabular">
						<div class="small fw-semibold text-dark mb-1">${dispPct}% dispensed</div>
						<div class="eemts-sp-bar-track" style="max-width:110px;"><div class="eemts-sp-bar-fill" style="width:${dispPct}%;background:${isLow ? '#c22026' : brandClr};"></div></div>
					</td>
					<td>${statusBadge}</td>
				</tr>
			`;
		}).join('');
	}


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

	function getEventToneClass(ev, sIso, eIso, todayIso) {
		const isDone = ev.status === 'Completed' || ev.status === 'Graduated';
		if (ev.kind === 'Pinned' || ev.kind === 'pinned') return 'is-tone-pinned';
		if (isDone) return 'is-tone-milestone';
		if (ev.kind === 'Implementation' || ev.kind === 'implementation') return 'is-tone-implementation';
		return 'is-tone-workshop';
	}

	function renderDashboardUpcomingEvents() {
		if (document.getElementById('eemts-dashboard-upcoming-events-section')?.classList.contains('eemts-react-owned')) return;
		const monthsHost = document.getElementById('eemts-dash-cal-months');
		const daysHost = document.getElementById('eemts-dash-cal-days');
		const listHost = document.getElementById('eemts-dash-upcoming-list');
		const countPill = document.getElementById('eemts-dash-ev-count-pill');
		const listViewBtn = document.getElementById('eemts-dash-ev-view-list');
		const carViewBtn = document.getElementById('eemts-dash-ev-view-carousel');
		const carArrows = document.getElementById('eemts-dash-ev-carousel-arrows');
		if (!daysHost || !listHost) return;

		const esc = window.EEMTS_UI.escapeHtml;
		const todayDt = new Date();
		todayDt.setHours(0, 0, 0, 0);
		const pad2 = (n) => String(n).padStart(2, '0');
		const toIso = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
		const parseIso = (s) => {
			const p = String(s || '').slice(0, 10).split('-');
			return p.length === 3 ? new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])) : null;
		};
		const addD = (d, n) => { const c = new Date(d.getFullYear(), d.getMonth(), d.getDate()); c.setDate(c.getDate() + n); return c; };
		const todayIso = toIso(todayDt);
		const currentActualYm = `${todayDt.getFullYear()}-${pad2(todayDt.getMonth() + 1)}`;

		const events = [];
		(state.workshops || []).forEach((w) => {
			if (w.status !== 'Cancelled' && w.startDate) {
				const sIso = String(w.startDate).slice(0, 10);
				const rawEnd = String(w.endDate || sIso).slice(0, 10);
				const eIso = rawEnd >= sIso ? rawEnd : sIso;
				const ch = Number(w.churches || 0);
				const tr = Number(w.participants || 0);
				const detailMetric = (ch > 0 || tr > 0)
					? `${ch.toLocaleString()} Church${ch === 1 ? '' : 'es'} · ${tr.toLocaleString()} Trainees`
					: (w.language || 'Training Session');
				events.push({
					kind: 'Workshop',
					code: w.code,
					status: w.status || 'Scheduled',
					title: w.host || w.location || w.code,
					location: w.location || '',
					detailMetric,
					programName: w.programName || 'EE Training',
					nation: w.nation || '',
					startDate: sIso,
					endDate: eIso,
				});
			}
		});
		(state.implementations || []).forEach((im) => {
			const sDate = im.startDate ? String(im.startDate).slice(0, 10) : '';
			const gDate = im.distDate ? String(im.distDate).slice(0, 10) : sDate;
			if (im.status !== 'Halted' && (sDate || gDate)) {
				const startClean = sDate || gDate;
				const endClean = (gDate && gDate >= startClean) ? gDate : startClean;
				const semNum = String(im.semester || '1');
				const tgtNum = Number(im.targetChildren || 0);
				const enrNum = Number(im.actualEnrolled || 0);
				const catLbl = getCategoryLabels(im.programCategory || (isHfkRecord(im) ? 'children' : 'adult'));
				const detailMetric = tgtNum > 0
					? `Sem ${semNum} · ${enrNum > 0 ? enrNum.toLocaleString() + '/' : ''}${tgtNum.toLocaleString()} ${catLbl.participant_term}`
					: `Semester ${semNum}`;
				events.push({
					kind: 'Implementation',
					code: im.code,
					status: im.status || 'Scheduled',
					title: im.church || im.code,
					location: im.location || '',
					detailMetric,
					programName: im.programName || 'EE Training',
					nation: im.nation || '',
					startDate: startClean,
					endDate: endClean,
				});
			}
		});
		events.sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));

		if (!dashEvState.stripStart) {
			dashEvState.stripStart = addD(todayDt, -3);
		}

		const focusDt = dashEvState.selectedDate ? (parseIso(dashEvState.selectedDate) || dashEvState.stripStart) : dashEvState.stripStart;

		// Top Horizontal 12-Month Bar (No 'All' option; current calendar month is color-coded)
		if (monthsHost) {
			const curYear = focusDt.getFullYear();
			const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
			monthsHost.innerHTML = monthNames.map((mName, mIdx) => {
				const ym = `${curYear}-${pad2(mIdx + 1)}`;
				const isSelectedMonth = dashEvState.monthFilter === ym;
				const isActualCurrentMonth = ym === currentActualYm;
				return `<button type="button" class="eemts-cal-month-tab${isSelectedMonth ? ' is-active' : ''}${isActualCurrentMonth ? ' is-current-month' : ''}" data-dash-month="${ym}" title="${isActualCurrentMonth ? 'Current Month (' + mName + ')' : mName}">${mName}</button>`;
			}).join('');
		}

		const byDate = {};
		events.forEach((ev) => {
			const k = ev.startDate.slice(0, 10);
			byDate[k] = (byDate[k] || 0) + 1;
		});

		const cols = [];
		for (let i = 0; i < 7; i++) {
			const dt = addD(dashEvState.stripStart, i);
			const iso = toIso(dt);
			const wd = dt.toLocaleDateString('en-US', { weekday: 'short' });
			const isWknd = (dt.getDay() === 0 || dt.getDay() === 6);
			const num = pad2(dt.getDate());
			const isActiveDate = dashEvState.selectedDate ? (dashEvState.selectedDate === iso) : (iso === todayIso);
			const isToday = iso === todayIso;
			const hasEv = Boolean(byDate[iso]);
			cols.push(`
				<button type="button" class="eemts-cal-day-pill${isActiveDate ? ' is-selected' : ''}${isToday ? ' is-today' : ''}${isWknd ? ' is-weekend' : ''}${hasEv ? ' has-events' : ''}" data-dash-cal-day="${iso}" title="${isToday ? 'Today (' + iso + ')' : iso}">
					<span class="eemts-cal-day-wd">${isToday ? 'Today' : esc(wd)}</span>
					<span class="eemts-cal-day-num eemts-tabular">${esc(num)}</span>
					<span class="eemts-cal-day-dot" aria-hidden="true"></span>
				</button>
			`);
		}
		daysHost.innerHTML = cols.join('');


		if (listViewBtn && carViewBtn) {
			listViewBtn.classList.toggle('is-active', dashEvState.viewMode === 'list');
			carViewBtn.classList.toggle('is-active', dashEvState.viewMode === 'carousel');
		}
		if (carArrows) {
			carArrows.style.display = dashEvState.viewMode === 'carousel' ? '' : 'none';
		}

		const weekStartIso = toIso(dashEvState.stripStart);
		const weekEndIso = toIso(addD(dashEvState.stripStart, 6));
		const maxOngoingAgeIso = toIso(addD(todayDt, -120));

		let filtered = events;
		if (dashEvState.selectedDate) {
			filtered = events.filter((e) => e.startDate <= dashEvState.selectedDate && e.endDate >= dashEvState.selectedDate && (e.startDate >= maxOngoingAgeIso || e.startDate === dashEvState.selectedDate));
		} else if (dashEvState.monthFilter !== 'ALL') {
			filtered = events.filter((e) => e.startDate.startsWith(dashEvState.monthFilter) || e.endDate.startsWith(dashEvState.monthFilter));
		} else {
			const activeAndFuture = events.filter((e) => e.endDate >= todayIso && e.status !== 'Completed' && e.status !== 'Graduated' && e.startDate >= maxOngoingAgeIso);
			const liveTodayList = [];
			const thisWeekList = [];
			const futureList = [];
			activeAndFuture.forEach((ev) => {
				if (ev.startDate <= todayIso && ev.endDate >= todayIso) {
					liveTodayList.push(ev);
				} else if (ev.startDate >= weekStartIso && ev.startDate <= weekEndIso) {
					thisWeekList.push(ev);
				} else {
					futureList.push(ev);
				}
			});
			const prioritized = [...liveTodayList, ...thisWeekList, ...futureList];
			filtered = prioritized.length > 0 ? prioritized : events.slice(-16);
		}

		const displaySlice = filtered.slice(0, 28);
		if (countPill) {
			countPill.textContent = `${filtered.length} Event${filtered.length === 1 ? '' : 's'}`;
		}

		if (!displaySlice.length) {
			listHost.innerHTML = '<div class="eemts-gov-empty">No workshops or implementations scheduled for this selection. Click <strong>Today</strong> or <strong>All Dates</strong> to view active events.</div>';
		} else if (dashEvState.viewMode === 'list') {
			const listRows = displaySlice.slice(0, 8).map((ev) => {
				const sDt = parseIso(ev.startDate);
				const eDt = parseIso(ev.endDate || ev.startDate);
				const toneCls = getEventToneClass(ev, ev.startDate, ev.endDate, todayIso);
				const diffDays = (sDt && eDt) ? Math.max(1, Math.round((eDt - sDt) / 86400000) + 1) : 1;
				const durLabel = diffDays === 1 ? '1 day' : `${diffDays} days`;
				const startShort = sDt ? sDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ev.startDate;
				const endShort = (eDt && ev.endDate !== ev.startDate)
					? eDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
					: (sDt ? String(sDt.getFullYear()) : '');
				const nationBadge = ev.nation ? window.EEMTS_UI.renderNationBadge(ev.nation) : '';
				return `
					<div class="eemts-cal-list-row ${toneCls}" data-dash-ev-kind="${esc(ev.kind)}" data-dash-ev-code="${esc(ev.code)}" role="button" tabindex="0">
						<div class="eemts-cal-list-date eemts-tabular">
							<div class="fw-bold eemts-text-blue">${esc(startShort)}</div>
							<div class="text-muted" style="font-size:0.7rem;">to</div>
							<div class="fw-semibold text-dark">${esc(endShort)}</div>
						</div>
						<div class="eemts-cal-list-meta">
							<div class="d-flex align-items-center gap-1 text-muted small mb-1">
								<i data-lucide="users" class="eemts-icon-xs flex-shrink-0"></i>
								<span class="text-truncate">${esc(ev.detailMetric)}</span>
							</div>
							<div class="d-flex align-items-center gap-1 text-muted small text-truncate">
								<i data-lucide="map-pin" class="eemts-icon-xs flex-shrink-0"></i>
								<span class="text-truncate">${esc(ev.location || ev.nation || 'National Venue')} &middot; ${esc(durLabel)}</span>
							</div>
						</div>
						<div class="eemts-cal-list-main">
							<div class="d-flex align-items-center gap-2 mb-1">
								<span class="eemts-cal-list-title text-truncate" title="${esc(ev.title)}">${esc(ev.title)}</span>
							</div>
							<div class="d-flex flex-wrap align-items-center gap-2">
								${nationBadge}
								<span class="eemts-cal-prog-pill">
									<span>${esc(ev.programName)}</span>
								</span>
							</div>
						</div>
						<div class="eemts-cal-list-action">
							<span class="eemts-cal-more-btn" aria-label="Inspect"><i data-lucide="arrow-up-right" class="eemts-icon-sm"></i></span>
						</div>
					</div>
				`;
			}).join('');
			listHost.innerHTML = `<div class="d-flex flex-column gap-2">${listRows}</div>`;
		} else {
			listHost.innerHTML = `<div class="eemts-cal-events-scroller" id="eemts-dash-events-scroller">${displaySlice.map((ev) => {
				const sDt = parseIso(ev.startDate);
				const eDt = parseIso(ev.endDate || ev.startDate);
				const toneCls = getEventToneClass(ev, ev.startDate, ev.endDate, todayIso);
				const startShort = sDt ? sDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ev.startDate;
				const endShort = (eDt && ev.endDate !== ev.startDate)
					? ' – ' + eDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
					: '';
				const nationBadge = ev.nation ? window.EEMTS_UI.renderNationBadge(ev.nation) : '';
				return `
					<article class="eemts-cal-event-card ${toneCls}" data-dash-ev-kind="${esc(ev.kind)}" data-dash-ev-code="${esc(ev.code)}" role="button" tabindex="0">
						<div>
							<div class="d-flex justify-content-between align-items-center gap-2 mb-3">
								<span class="eemts-cal-white-date-pill eemts-tabular">
									<i data-lucide="calendar" class="eemts-icon-xs"></i>
									<span>${esc(startShort)}${esc(endShort)}</span>
								</span>
							</div>
							<h6 class="eemts-cal-event-title mb-2" title="${esc(ev.title)}">${esc(ev.title)}</h6>
							<div class="eemts-cal-event-sub mb-3">
								${ev.location ? '<span>' + esc(ev.location) + '</span> &middot; ' : ''}<span>${esc(ev.detailMetric)}</span>
							</div>
						</div>
						<div class="d-flex justify-content-between align-items-center gap-2 pt-2 border-top border-light-subtle">
							<span class="eemts-cal-prog-pill text-truncate">
								<span class="text-truncate">${esc(ev.programName)}</span>
							</span>
							${nationBadge}
						</div>
					</article>
				`;
			}).join('')}</div>`;
		}

		if (!dashEvState.wired) {
			dashEvState.wired = true;
			listViewBtn?.addEventListener('click', () => {
				dashEvState.viewMode = 'list';
				renderDashboardUpcomingEvents();
			});
			carViewBtn?.addEventListener('click', () => {
				dashEvState.viewMode = 'carousel';
				renderDashboardUpcomingEvents();
			});
			monthsHost?.addEventListener('click', (e) => {
				const mBtn = e.target.closest('[data-dash-month]');
				if (!mBtn) return;
				const ym = mBtn.getAttribute('data-dash-month') || 'ALL';
				dashEvState.monthFilter = (dashEvState.monthFilter === ym) ? 'ALL' : ym;
				dashEvState.selectedDate = null;
				if (dashEvState.monthFilter !== 'ALL') {
					const mDt = parseIso(`${dashEvState.monthFilter}-01`);
					if (mDt) dashEvState.stripStart = mDt;
				} else {
					dashEvState.stripStart = addD(todayDt, -3);
				}
				renderDashboardUpcomingEvents();
			});
			document.getElementById('eemts-dash-ev-today-btn')?.addEventListener('click', () => {
				const now = new Date();
				now.setHours(0, 0, 0, 0);
				dashEvState.stripStart = addD(now, -3);
				dashEvState.selectedDate = null;
				dashEvState.monthFilter = 'ALL';
				renderDashboardUpcomingEvents();
			});
			document.getElementById('eemts-dash-ev-scroll-left')?.addEventListener('click', () => {
				const sc = document.getElementById('eemts-dash-events-scroller');
				if (sc) sc.scrollBy({ left: -Math.max(280, sc.clientWidth * 0.75), behavior: 'smooth' });
			});
			document.getElementById('eemts-dash-ev-scroll-right')?.addEventListener('click', () => {
				const sc = document.getElementById('eemts-dash-events-scroller');
				if (sc) sc.scrollBy({ left: Math.max(280, sc.clientWidth * 0.75), behavior: 'smooth' });
			});
			document.getElementById('eemts-dash-ev-prev')?.addEventListener('click', () => {
				dashEvState.stripStart = addD(dashEvState.stripStart || todayDt, -7);
				renderDashboardUpcomingEvents();
			});
			document.getElementById('eemts-dash-ev-next')?.addEventListener('click', () => {
				dashEvState.stripStart = addD(dashEvState.stripStart || todayDt, 7);
				renderDashboardUpcomingEvents();
			});
			let calStripStartX = 0;
			let calStripStartY = 0;
			daysHost.addEventListener('touchstart', (e) => {
				if (!e.touches || !e.touches.length) return;
				calStripStartX = e.touches[0].clientX;
				calStripStartY = e.touches[0].clientY;
			}, { passive: true });
			daysHost.addEventListener('touchend', (e) => {
				if (!e.changedTouches || !e.changedTouches.length) return;
				const dx = e.changedTouches[0].clientX - calStripStartX;
				const dy = e.changedTouches[0].clientY - calStripStartY;
				if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
					dashEvState.stripStart = addD(dashEvState.stripStart || todayDt, dx < 0 ? 7 : -7);
					renderDashboardUpcomingEvents();
				}
			}, { passive: true });
			daysHost.addEventListener('click', (e) => {
				const btn = e.target.closest('[data-dash-cal-day]');
				if (!btn) return;
				const iso = btn.getAttribute('data-dash-cal-day');
				dashEvState.selectedDate = dashEvState.selectedDate === iso ? null : iso;
				renderDashboardUpcomingEvents();
			});
			listHost.addEventListener('click', (e) => {
				const card = e.target.closest('[data-dash-ev-code]');
				if (!card) return;
				const kind = card.getAttribute('data-dash-ev-kind');
				const code = card.getAttribute('data-dash-ev-code');
				openRecordDetailDrawer(kind === 'Implementation' ? 'implementation' : 'workshop', code);
			});
			document.getElementById('eemts-dash-open-calendar-btn')?.addEventListener('click', () => {
				const calTab = document.getElementById('tab-btn-calendar');
				if (calTab && window.bootstrap) window.bootstrap?.Tab.getOrCreateInstance(calTab)?.show();
			});
		}
		if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
	}
	function wireBugReportModal() {
		const openBtn = document.getElementById('prof-report-bug-btn');
		const modalEl = document.getElementById('eemtsBugReportModal');
		const formEl = document.getElementById('eemtsBugReportForm');
		if (!openBtn || !modalEl || !formEl || openBtn.dataset.wired === '1') return;
		openBtn.dataset.wired = '1';

		openBtn.addEventListener('click', () => {
			if (window.bootstrap) {
				window.bootstrap?.Modal.getInstance(document.getElementById('eemtsProfileModal'))?.hide();
			}
			if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openBugReport === 'function') {
				if (window.EEMTS_ReactOverlays.openBugReport()) return;
			}
			formEl.reset();
			const envBadge = document.getElementById('bug-env-badge');
			if (envBadge) {
				const ver = (window.EEMTS_CONFIG && window.EEMTS_CONFIG.version) ? window.EEMTS_CONFIG.version : '2.9.1';
				const meta = getClientTelemetryMeta();
				envBadge.textContent = `EEMTS v${ver} · ${meta.deviceType} (${meta.osName}) · ${meta.browserName}`;
			}
			if (window.bootstrap) {
				window.bootstrap?.Modal.getOrCreateInstance(modalEl)?.show();
			}
		});

		formEl.addEventListener('submit', async (e) => {
			e.preventDefault();
			const desc = (document.getElementById('bug-description')?.value || '').trim();
			if (!desc) return;
			const subBtn = document.getElementById('bug-submit-btn');
			if (subBtn) { subBtn.disabled = true; subBtn.textContent = 'Submitting...'; }
			try {
				const res = await apiFetch('/support/bug-report', {
					method: 'POST',
					body: JSON.stringify({
						area: document.getElementById('bug-area')?.value || 'General Portal',
						severity: document.getElementById('bug-severity')?.value || 'Medium',
						description: desc,
						pageUrl: window.location.href,
						userAgent: navigator.userAgent || '',
					}),
				});
				if (window.bootstrap) window.bootstrap?.Modal.getInstance(modalEl)?.hide();
				window.EEMTS_UI.toast(res?.message || 'Bug report submitted. Thank you!', 'success');
			} catch (err) {
				window.EEMTS_UI.toast(err.message || 'Could not submit bug report.', 'danger');
			} finally {
				if (subBtn) { subBtn.disabled = false; subBtn.textContent = 'Submit Bug Report'; }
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

	function applyColumnVisibility(tableId, storageKey) {
		const tbl = document.getElementById(tableId);
		if (!tbl) return;
		let hidden = [];
		try { hidden = JSON.parse(localStorage.getItem(storageKey) || '[]'); } catch (e) { hidden = []; }
		const toggleCols = ['col-program', 'col-semester', 'col-dates', 'col-coordinator', 'col-language', 'col-materials', 'col-verification', 'col-stories'];
		tbl.querySelectorAll(toggleCols.map((c) => '.' + c).join(', ')).forEach((cell) => {
			const matchCol = toggleCols.find((c) => cell.classList.contains(c));
			if (matchCol) cell.style.display = hidden.includes(matchCol) ? 'none' : '';
		});
	}

	function renderPaginationBar(containerId, currentPage, totalItems, pageSize, onPageChange) {
		const el = document.getElementById(containerId);
		if (!el) return;
		const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
		if (totalItems <= pageSize) {
			el.innerHTML = `<span class="text-muted">Showing ${totalItems} record(s)</span>`;
			return;
		}
		const start = (currentPage - 1) * pageSize + 1;
		const end = Math.min(totalItems, currentPage * pageSize);
		el.innerHTML = `
			<span class="text-muted">Showing <strong>${start}&ndash;${end}</strong> of <strong>${totalItems}</strong></span>
			<div class="btn-group btn-group-sm">
				<button type="button" class="btn btn-outline-secondary" ${currentPage <= 1 ? 'disabled' : ''} data-pg="${currentPage - 1}">&laquo; Prev</button>
				<button type="button" class="btn btn-light disabled">Page ${currentPage} of ${totalPages}</button>
				<button type="button" class="btn btn-outline-secondary" ${currentPage >= totalPages ? 'disabled' : ''} data-pg="${currentPage + 1}">Next &raquo;</button>
			</div>
		`;
		el.querySelectorAll('button[data-pg]').forEach((b) => {
			b.addEventListener('click', () => onPageChange(Number(b.getAttribute('data-pg'))));
		});
	}

	function renderTables(wsTimed, implTimed) {
		const tr = (s) => window.EEMTS_I18N.d(s);
		const esc = window.EEMTS_UI.escapeHtml;
		const today = new Date().toISOString().slice(0, 10);

		const labels = getCategoryLabels();
		const wsTh = document.getElementById('ws-th-participants');
		const implGradTh = document.getElementById('impl-th-grad');
		if (wsTh) wsTh.textContent = 'Trainees';
		if (implGradTh) implGradTh.textContent = 'Trainees';

		const editableNations = (state.context && state.context.editableNations) || [];
		const isAdmin = !!(state.context && state.context.isAdmin);
		const isComms = !!(state.context && state.context.isComms);
		const canApprove = !!(state.context && state.context.isLeaderOrAbove);

		// --- WORKSHOPS SUMMARY KPI STRIP ---
		const wsStrip = document.getElementById('ws-summary-strip');
		if (wsStrip) {
			const wsCompleted = wsTimed.filter((w) => w.status === 'Completed');
			const wsChurchesSum = wsCompleted.reduce((s, w) => s + (Number(w.churches) || 0), 0);
			const wsTraineesSum = wsCompleted.reduce((s, w) => s + (Number(w.participants) || 0), 0);
			const wsBooksSum = wsCompleted.reduce((s, w) => s + (Number(w.tbUsed) || 0) + (Number(w.abUsed) || 0) + (Number(w.abImpl) || 0), 0);
			wsStrip.innerHTML = `
				<div class="col-6 col-md-3"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${wsTimed.length.toLocaleString()}</div><div class="eemts-mini-kpi-lbl">Workshops (${wsCompleted.length} Completed)</div></div></div>
				<div class="col-6 col-md-3"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${wsChurchesSum.toLocaleString()}</div><div class="eemts-mini-kpi-lbl">Churches Trained</div></div></div>
				<div class="col-6 col-md-3"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${wsTraineesSum.toLocaleString()}</div><div class="eemts-mini-kpi-lbl">Trainees Equipped</div></div></div>
				<div class="col-6 col-md-3"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${wsBooksSum.toLocaleString()}</div><div class="eemts-mini-kpi-lbl">National Books Given</div></div></div>
			`;
		}

		// --- WORKSHOPS LIFECYCLE ALERTS ---
		const isWsOverdue = (w) => (w.status === 'Scheduled' || w.status === 'Confirmed' || w.status === 'Ongoing' || w.status === 'Pending') && (w.endDate || w.startDate) && (w.endDate || w.startDate) < today;
		const isWsMissingStory = (w) => w.status === 'Completed' && Number(w.storyCount) === 0;
		const wsOverdueCnt = wsTimed.filter(isWsOverdue).length;
		const wsMissingCnt = wsTimed.filter(isWsMissingStory).length;
		const wsTabBadge = document.getElementById('tab-badge-workshops');
		if (wsTabBadge) { const wsPinTotal = wsOverdueCnt + wsMissingCnt; wsTabBadge.textContent = String(wsPinTotal); wsTabBadge.style.display = wsPinTotal > 0 ? 'inline-flex' : 'none'; }

		const wsAlertBar = document.getElementById('ws-alerts-bar');
		if (wsAlertBar) {
			const pills = [];
			if (wsOverdueCnt > 0) {
				pills.push(`<button type="button" class="eemts-alert-pill eemts-alert-red ${state.wsAlertFilter === 'OVERDUE' ? 'is-active' : ''}" data-ws-alert="OVERDUE"><i data-lucide="clock" class="eemts-icon-xs me-1"></i> ${wsOverdueCnt} Overdue Workshop(s)</button>`);
			}
			if (wsMissingCnt > 0) {
				pills.push(`<button type="button" class="eemts-alert-pill eemts-alert-purple ${state.wsAlertFilter === 'MISSING_STORY' ? 'is-active' : ''}" data-ws-alert="MISSING_STORY"><i data-lucide="camera" class="eemts-icon-xs me-1"></i> ${wsMissingCnt} Missing Stories</button>`);
			}
			if (state.wsAlertFilter !== 'ALL') {
				pills.push(`<button type="button" class="btn btn-sm btn-link text-decoration-none p-0 ms-1" data-ws-alert="ALL">Clear alert filter</button>`);
			}
			wsAlertBar.innerHTML = pills.join('');
			wsAlertBar.querySelectorAll('[data-ws-alert]').forEach((b) => {
				b.addEventListener('click', () => {
					const val = b.getAttribute('data-ws-alert');
					state.wsAlertFilter = state.wsAlertFilter === val ? 'ALL' : val;
					state.wsPage = 1;
					renderTables(wsTimed, implTimed);
				});
			});
		}

		const wsQuery = (document.getElementById('ws-search')?.value || '').trim().toLowerCase();
		const wsStatus = document.getElementById('ws-status-filter')?.value || 'ALL';
		const filteredWs = wsTimed.filter((w) => {
			if (wsStatus !== 'ALL' && w.status !== wsStatus) return false;
			if (state.wsAlertFilter === 'OVERDUE' && !isWsOverdue(w)) return false;
			if (state.wsAlertFilter === 'MISSING_STORY' && !isWsMissingStory(w)) return false;
			if (wsQuery && !`${w.code} ${w.host} ${w.location} ${w.nation} ${w.programName} ${w.language || ''}`.toLowerCase().includes(wsQuery)) return false;
			return true;
		});

		const wsTotalPages = Math.max(1, Math.ceil(filteredWs.length / state.pageSize));
		if (state.wsPage > wsTotalPages) state.wsPage = 1;
		const pagedWs = filteredWs.slice((state.wsPage - 1) * state.pageSize, state.wsPage * state.pageSize);

		const myEmail = String(state.context?.email || '').toLowerCase().trim();
		const ndNations = Array.isArray(state.context?.ndNations) ? state.context.ndNations : [];
		const isContCommsOrAdmin = Boolean(state.context?.isContinentalCommsOrAdmin);
		const canDeleteRole = Boolean(state.context?.canDeleteRecords || isAdmin);

		const wsStatusBadge = (stVal) => {
			if (stVal === 'Completed') return `<span class="eemts-badge-green-soft">${esc(tr(stVal))}</span>`;
			if (stVal === 'Cancelled') return `<span class="eemts-badge-red">${esc(tr(stVal))}</span>`;
			return `<span class="eemts-badge-blue">${esc(tr(stVal))}</span>`;
		};

		const wsBody = document.getElementById('eemts-workshops-tbody');
		if (wsBody) {
			wsBody.innerHTML = pagedWs.map((w) => {
				const inEditableNation = isAdmin || editableNations.includes(w.nation);
				const isOwner = myEmail !== '' && String(w.createdByEmail || '').toLowerCase() === myEmail;
				const isNdOrContOrAdmin = isAdmin || isContCommsOrAdmin || ndNations.includes(w.nation);
				const canEditRow = inEditableNation && Boolean(state.context?.canEnterRecords) && (isNdOrContOrAdmin || isOwner);
				const canApproveDelHere = inEditableNation && canDeleteRole && (isAdmin || String(w.deletionRequestedBy || '').toLowerCase() !== myEmail);
				const canRequestDelHere = inEditableNation && !canDeleteRole && isOwner && !w.deletionRequested;

				const rowClass = isWsOverdue(w) ? 'eemts-row-overdue-red' : (isWsMissingStory(w) ? 'eemts-row-missing-story' : '');
				const archiveBox = isComms
					? `<input type="checkbox" class="form-check-input ms-2 ws-archive-cb" data-code="${esc(w.code)}" ${w.commsArchived ? 'checked' : ''} title="Mark story reviewed by Comms">`
					: '';
				const verifyCtrl = canApprove
					? `<select class="form-select form-select-sm row-approval-sel" style="min-width:132px;" data-type="workshop" data-code="${esc(w.code)}">
						<option value="Pending Review" ${w.approvalStatus === 'Pending Review' ? 'selected' : ''}>Pending Review</option>
						<option value="Approved" ${w.approvalStatus === 'Approved' ? 'selected' : ''}>Approved</option>
						<option value="Flagged" ${w.approvalStatus === 'Flagged' ? 'selected' : ''}>Flagged</option>
					   </select>`
					: `<span class="eemts-soft-badge">${esc(tr(w.approvalStatus || 'Pending Review'))}</span>`;

				const delReqBadge = w.deletionRequested
					? `<div class="mt-1"><span class="badge rounded-pill" style="background:#fdf0f0;color:#c22026;border:1px solid #f2c2c4;">Deletion Requested</span></div>`
					: '';

				const hfkRow = isHfkRecord(w);
				const matCellHtml = hfkRow
					? `<div class="small eemts-tabular"><strong>TB:</strong> ${Number(w.tbUsed || 0)} &middot; <strong>AB:</strong> ${Number(w.abUsed || 0)}</div><div class="text-muted eemts-tabular" style="font-size:0.72rem;">AB Impl: ${Number(w.abImpl || 0)}</div>`
					: `<div class="small eemts-tabular"><strong>Nat:</strong> ${Number(w.tbUsed || 0) + Number(w.abUsed || 0)}</div><div class="text-muted eemts-tabular" style="font-size:0.72rem;">Trainee Paid: ${Number(w.traineePaidBooks || 0)}</div>`;

				let delBtns = '';
				if (w.deletionRequested && canApproveDelHere) {
					delBtns = `
						<button type="button" class="btn btn-sm btn-danger btn-del-row me-1" data-type="workshop" data-code="${esc(w.code)}" data-has-story="${Number(w.storyCount) > 0 ? '1' : '0'}" title="Approve Deletion"><i data-lucide="check" class="eemts-icon-xs"></i></button>
						<button type="button" class="btn btn-sm btn-outline-secondary btn-rej-del-row" data-type="workshop" data-code="${esc(w.code)}" title="Decline Deletion"><i data-lucide="x" class="eemts-icon-xs"></i></button>
					`;
				} else if (canDeleteRole && inEditableNation && !w.deletionRequested) {
					delBtns = `<button type="button" class="btn btn-sm btn-outline-danger btn-del-row" data-type="workshop" data-code="${esc(w.code)}" data-has-story="${Number(w.storyCount) > 0 ? '1' : '0'}" title="Delete row"><i data-lucide="trash-2" class="eemts-icon-xs"></i></button>`;
				} else if (canRequestDelHere) {
					delBtns = `<button type="button" class="btn btn-sm btn-outline-danger btn-req-del-row" data-type="workshop" data-code="${esc(w.code)}" title="Request Deletion Approval"><i data-lucide="trash-2" class="eemts-icon-xs"></i></button>`;
				}

				return `
					<tr class="${rowClass} eemts-inspectable-row" data-inspect-type="workshop" data-inspect-code="${esc(w.code)}">
						<td class="fw-bold eemts-text-blue text-nowrap">${esc(w.code)}</td>
						<td class="col-program">${esc(tr(w.programName))}</td>
						<td class="col-nation text-nowrap">${window.EEMTS_UI.renderNationBadge(w.nation)}</td>
						<td class="small col-dates eemts-tabular text-nowrap">${esc(w.startDate || '—')}<br><span class="text-muted">${esc(w.endDate || '')}</span></td>
						<td>
							<div class="fw-semibold text-dark">${esc(tr(w.host || '—'))}</div>
							<div class="small text-muted">${esc(tr(w.location || '—'))}</div>
						</td>
						<td class="col-language small">${esc(w.language || 'English (US)')}</td>
						<td class="eemts-tabular">${Number(w.churches || 0).toLocaleString()}</td>
						<td class="eemts-tabular fw-semibold">${Number(w.participants || 0).toLocaleString()}</td>
						<td class="col-materials">${matCellHtml}</td>
						<td class="text-nowrap">${wsStatusBadge(w.status)}${delReqBadge}</td>
						<td class="col-verification">${verifyCtrl}</td>
						<td class="col-stories text-nowrap">
							<button type="button" class="btn btn-sm eemts-btn-outline btn-open-stories" data-type="workshop" data-code="${esc(w.code)}" data-prog-id="${Number(w.programId)}">
								Stories (${Number(w.storyCount)})
							</button>
							${archiveBox}
						</td>
						<td class="text-nowrap">
							${canEditRow && w.status === 'Scheduled' ? `<button type="button" class="btn btn-sm eemts-btn-green btn-quick-status me-1" data-type="workshop" data-code="${esc(w.code)}" data-next-status="Completed" title="Mark Completed">Complete</button>` : ''}
							${canEditRow ? `<button type="button" class="btn btn-sm btn-outline-secondary btn-edit-ws me-1" data-code="${esc(w.code)}" title="Edit"><i data-lucide="pencil" class="eemts-icon-xs"></i></button>` : ''}
							${delBtns}
						</td>
					</tr>
				`;
			}).join('') || '<tr><td colspan="13" class="text-center text-muted py-4"><div class="mb-2">No workshops match the current filter.</div><button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" data-clear-ws-filters="1">Clear Search &amp; Filters</button></td></tr>';

		}

		renderPaginationBar('ws-pagination', state.wsPage, filteredWs.length, state.pageSize, (pg) => {
			state.wsPage = pg;
			renderTables(wsTimed, implTimed);
		});
		applyColumnVisibility('eemts-workshops-table', 'eemts_ws_hidden_cols');

		// --- IMPLEMENTATIONS SUMMARY KPI STRIP ---
		const implStrip = document.getElementById('impl-summary-strip');
		if (implStrip) {
			const implOngoingCnt = implTimed.filter((i) => i.status === 'Currently Ongoing').length;
			const implGradCnt = implTimed.filter((i) => i.status === 'Graduated').length;
			const implTargetSum = implTimed.reduce((s, i) => s + (Number(i.targetChildren) || 0), 0);
			const implGradSum = implTimed.filter((i) => i.status === 'Graduated').reduce((s, i) => s + (Number(i.gradChildren) || 0), 0);
			const implIssuedSum = implTimed.filter((i) => i.status !== 'Halted').reduce((s, i) => s + (Number(i.abIssued) || 0), 0);
			implStrip.innerHTML = `
				<div class="col-6 col-md-3"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${implTimed.length.toLocaleString()}</div><div class="eemts-mini-kpi-lbl">Classes (${implOngoingCnt} Ongoing &middot; ${implGradCnt} Grad.)</div></div></div>
				<div class="col-6 col-md-3"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${implTargetSum.toLocaleString()}</div><div class="eemts-mini-kpi-lbl">${esc(labels.target_label)}</div></div></div>
				<div class="col-6 col-md-3"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${implGradSum.toLocaleString()}</div><div class="eemts-mini-kpi-lbl">${esc(labels.graduated_label)}</div></div></div>
				<div class="col-6 col-md-3"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${implIssuedSum.toLocaleString()}</div><div class="eemts-mini-kpi-lbl">National Materials Issued</div></div></div>
			`;
		}

		// --- IMPLEMENTATIONS LIFECYCLE ALERTS ---
		const isNeedsActivation = (i) => i.status === 'Scheduled' && i.startDate && i.startDate < today;
		const isPendingGrad = (i) => i.status === 'Currently Ongoing' && i.distDate && i.distDate < today;
		const isImplMissingStory = (i) => i.status === 'Graduated' && Number(i.storyCount) === 0;

		const actCnt = implTimed.filter(isNeedsActivation).length;
		const gradDueCnt = implTimed.filter(isPendingGrad).length;
		const implMissCnt = implTimed.filter(isImplMissingStory).length;
		const implTabBadge = document.getElementById('tab-badge-implementations');
		if (implTabBadge) { const implPinTotal = gradDueCnt + implMissCnt; implTabBadge.textContent = String(implPinTotal); implTabBadge.style.display = implPinTotal > 0 ? 'inline-flex' : 'none'; }

		const implAlertBar = document.getElementById('impl-alerts-bar');
		if (implAlertBar) {
			const pills = [];
			if (actCnt > 0) {
				pills.push(`<button type="button" class="eemts-alert-pill eemts-alert-orange ${state.implAlertFilter === 'NEEDS_ACTIVATION' ? 'is-active' : ''}" data-impl-alert="NEEDS_ACTIVATION"><i data-lucide="play-circle" class="eemts-icon-xs me-1"></i> ${actCnt} Needs Activation</button>`);
			}
			if (gradDueCnt > 0) {
				pills.push(`<button type="button" class="eemts-alert-pill eemts-alert-green ${state.implAlertFilter === 'PENDING_GRAD' ? 'is-active' : ''}" data-impl-alert="PENDING_GRAD"><i data-lucide="graduation-cap" class="eemts-icon-xs me-1"></i> ${gradDueCnt} Pending Graduation</button>`);
			}
			if (implMissCnt > 0) {
				pills.push(`<button type="button" class="eemts-alert-pill eemts-alert-purple ${state.implAlertFilter === 'MISSING_STORY' ? 'is-active' : ''}" data-impl-alert="MISSING_STORY"><i data-lucide="camera" class="eemts-icon-xs me-1"></i> ${implMissCnt} Missing Stories</button>`);
			}
			if (state.implAlertFilter !== 'ALL') {
				pills.push(`<button type="button" class="btn btn-sm btn-link text-decoration-none p-0 ms-1" data-impl-alert="ALL">Clear alert filter</button>`);
			}
			implAlertBar.innerHTML = pills.join('');
			implAlertBar.querySelectorAll('[data-impl-alert]').forEach((b) => {
				b.addEventListener('click', () => {
					const val = b.getAttribute('data-impl-alert');
					state.implAlertFilter = state.implAlertFilter === val ? 'ALL' : val;
					state.implPage = 1;
					renderTables(wsTimed, implTimed);
				});
			});
		}

		const implQuery = (document.getElementById('impl-search')?.value || '').trim().toLowerCase();
		const implStatus = document.getElementById('impl-status-filter')?.value || 'ALL';
		const filteredImpl = implTimed.filter((i) => {
			if (implStatus !== 'ALL' && i.status !== implStatus) return false;
			if (state.implAlertFilter === 'NEEDS_ACTIVATION' && !isNeedsActivation(i)) return false;
			if (state.implAlertFilter === 'PENDING_GRAD' && !isPendingGrad(i)) return false;
			if (state.implAlertFilter === 'MISSING_STORY' && !isImplMissingStory(i)) return false;
			if (implQuery && !`${i.code} ${i.church} ${i.location} ${i.nation} ${i.programName} ${i.coordName || ''} ${i.language || ''}`.toLowerCase().includes(implQuery)) return false;
			return true;
		});

		const implTotalPages = Math.max(1, Math.ceil(filteredImpl.length / state.pageSize));
		if (state.implPage > implTotalPages) state.implPage = 1;
		const pagedImpl = filteredImpl.slice((state.implPage - 1) * state.pageSize, state.implPage * state.pageSize);

		const implStatusBadge = (stVal) => {
			if (stVal === 'Graduated') return `<span class="eemts-badge-green-soft">${esc(tr(stVal))}</span>`;
			if (stVal === 'Halted') return `<span class="eemts-badge-red">${esc(tr(stVal))}</span>`;
			if (stVal === 'Currently Ongoing') return `<span class="eemts-badge-blue">${esc(tr(stVal))}</span>`;
			return `<span class="eemts-soft-badge">${esc(tr(stVal))}</span>`;
		};

		const implBody = document.getElementById('eemts-implementations-tbody');
		if (implBody) {
			implBody.innerHTML = pagedImpl.map((i) => {
				const inEditableNation = isAdmin || editableNations.includes(i.nation);
				const isOwner = myEmail !== '' && String(i.createdByEmail || '').toLowerCase() === myEmail;
				const isNdOrContOrAdmin = isAdmin || isContCommsOrAdmin || ndNations.includes(i.nation);
				const canEditRow = inEditableNation && Boolean(state.context?.canEnterRecords) && (isNdOrContOrAdmin || isOwner);
				const canApproveDelHere = inEditableNation && canDeleteRole && (isAdmin || String(i.deletionRequestedBy || '').toLowerCase() !== myEmail);
				const canRequestDelHere = inEditableNation && !canDeleteRole && isOwner && !i.deletionRequested;

				const rowClass = isPendingGrad(i) ? 'eemts-row-overdue-green' : (isNeedsActivation(i) ? 'eemts-row-overdue-orange' : (isImplMissingStory(i) ? 'eemts-row-missing-story' : ''));
				const archiveBox = isComms
					? `<input type="checkbox" class="form-check-input ms-2 impl-archive-cb" data-code="${esc(i.code)}" ${i.commsArchived ? 'checked' : ''} title="Mark story reviewed by Comms">`
					: '';
				const verifyCtrl = canApprove
					? `<select class="form-select form-select-sm row-approval-sel" style="min-width:132px;" data-type="implementation" data-code="${esc(i.code)}">
						<option value="Pending Review" ${i.approvalStatus === 'Pending Review' ? 'selected' : ''}>Pending Review</option>
						<option value="Approved" ${i.approvalStatus === 'Approved' ? 'selected' : ''}>Approved</option>
						<option value="Flagged" ${i.approvalStatus === 'Flagged' ? 'selected' : ''}>Flagged</option>
					   </select>`
					: `<span class="eemts-soft-badge">${esc(tr(i.approvalStatus || 'Pending Review'))}</span>`;

				const delReqBadge = i.deletionRequested
					? `<div class="mt-1"><span class="badge rounded-pill" style="background:#fdf0f0;color:#c22026;border:1px solid #f2c2c4;">Deletion Requested</span></div>`
					: '';

				const hfkRow = isHfkRecord(i);
				const matCellHtml = hfkRow
					? `<div class="small eemts-tabular"><strong>Issued:</strong> ${Number(i.abIssued || 0)}</div><div class="text-muted eemts-tabular" style="font-size:0.72rem;">Used: ${Number(i.abUsed || 0)}</div>`
					: (i.materialsIssuedByNational === 'Yes' || Number(i.abIssued || 0) > 0
						? `<span class="eemts-badge-green-soft">Yes (${Number(i.abIssued || 0)})</span>`
						: `<span class="eemts-soft-badge">No</span>`);

				const coordSub = [i.coordPhone, i.coordEmail].filter(Boolean).join(' · ');
				const coordHtml = i.coordName || coordSub
					? `<div class="small fw-semibold text-dark">${esc(i.coordName || 'Coordinator')}</div>${coordSub ? `<div class="text-muted" style="font-size:0.72rem;">${esc(coordSub)}</div>` : ''}`
					: '<span class="text-muted small">—</span>';

				let delBtns = '';
				if (i.deletionRequested && canApproveDelHere) {
					delBtns = `
						<button type="button" class="btn btn-sm btn-danger btn-del-row me-1" data-type="implementation" data-code="${esc(i.code)}" data-has-story="${Number(i.storyCount) > 0 ? '1' : '0'}" title="Approve Deletion"><i data-lucide="check" class="eemts-icon-xs"></i></button>
						<button type="button" class="btn btn-sm btn-outline-secondary btn-rej-del-row" data-type="implementation" data-code="${esc(i.code)}" title="Decline Deletion"><i data-lucide="x" class="eemts-icon-xs"></i></button>
					`;
				} else if (canDeleteRole && inEditableNation && !i.deletionRequested) {
					delBtns = `<button type="button" class="btn btn-sm btn-outline-danger btn-del-row" data-type="implementation" data-code="${esc(i.code)}" data-has-story="${Number(i.storyCount) > 0 ? '1' : '0'}" title="Delete row"><i data-lucide="trash-2" class="eemts-icon-xs"></i></button>`;
				} else if (canRequestDelHere) {
					delBtns = `<button type="button" class="btn btn-sm btn-outline-danger btn-req-del-row" data-type="implementation" data-code="${esc(i.code)}" title="Request Deletion Approval"><i data-lucide="trash-2" class="eemts-icon-xs"></i></button>`;
				}

				const tgtCnt = Number(i.targetChildren || 0);
				const enrCnt = Number(i.actualEnrolled || 0);
				const grdCnt = i.status === 'Graduated' ? Number(i.gradChildren || 0) : 0;
				const activeCountVal = i.status === 'Graduated'
					? grdCnt
					: (i.status === 'Currently Ongoing' ? (enrCnt || tgtCnt) : tgtCnt);
				const activeCountStage = i.status === 'Graduated'
					? 'Graduated'
					: (i.status === 'Currently Ongoing' ? (enrCnt > 0 ? 'Enrolled' : 'Target') : 'Target');
				return `
					<tr class="${rowClass} eemts-inspectable-row" data-inspect-type="implementation" data-inspect-code="${esc(i.code)}">
						<td class="fw-bold eemts-text-blue text-nowrap">${esc(i.code)}</td>
						<td class="col-program">${esc(tr(i.programName))}</td>
						<td class="col-nation text-nowrap">${window.EEMTS_UI.renderNationBadge(i.nation)}</td>
						<td class="col-semester eemts-tabular small">Sem ${esc(i.semester || '1')}</td>
						<td class="small col-dates eemts-tabular text-nowrap">${esc(i.startDate || '—')}<br><span class="text-muted">${esc(i.distDate || '')}</span></td>
						<td>
							<div class="fw-semibold text-dark">${esc(tr(i.church || '—'))}</div>
							<div class="small text-muted">${esc(tr(i.location || '—'))}</div>
						</td>
						<td class="col-coordinator">${coordHtml}</td>
						<td class="col-language small">${esc(i.language || 'English (US)')}</td>
						<td class="eemts-tabular">
							<div class="small fw-semibold text-dark">${activeCountVal.toLocaleString()}</div>
							<div class="text-muted" style="font-size:0.71rem;">${activeCountStage}</div>
						</td>
						<td class="col-materials">${matCellHtml}</td>
						<td class="text-nowrap">${implStatusBadge(i.status)}${delReqBadge}</td>
						<td class="col-verification">${verifyCtrl}</td>
						<td class="col-stories text-nowrap">
							<button type="button" class="btn btn-sm eemts-btn-outline btn-open-stories" data-type="implementation" data-code="${esc(i.code)}" data-prog-id="${Number(i.programId)}">
								Stories (${Number(i.storyCount)})
							</button>
							${archiveBox}
						</td>
						<td class="text-nowrap">
							${canEditRow && i.status === 'Currently Ongoing' ? `<button type="button" class="btn btn-sm eemts-btn-green btn-quick-status me-1" data-type="implementation" data-code="${esc(i.code)}" data-next-status="Graduated" title="Mark Graduated">Graduate</button>` : ''}
							${canEditRow ? `<button type="button" class="btn btn-sm btn-outline-secondary btn-edit-impl me-1" data-code="${esc(i.code)}" title="Edit"><i data-lucide="pencil" class="eemts-icon-xs"></i></button>` : ''}
							${delBtns}
						</td>
					</tr>
				`;
			}).join('') || '<tr><td colspan="14" class="text-center text-muted py-4"><div class="mb-2">No implementations match the current filter.</div><button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" data-clear-impl-filters="1">Clear Search &amp; Filters</button></td></tr>';

		}

		renderPaginationBar('impl-pagination', state.implPage, filteredImpl.length, state.pageSize, (pg) => {
			state.implPage = pg;
			renderTables(wsTimed, implTimed);
		});
		applyColumnVisibility('eemts-implementations-table', 'eemts_impl_hidden_cols');

		bindRowEvents();
		if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
	}

	function renderRestocks() {
		const rsTabBadge = document.getElementById('tab-badge-restocks');
		if (rsTabBadge) { const pendRs = (state.restocks || []).filter((x) => String(x.status || '').indexOf('Pending') === 0).length; rsTabBadge.textContent = String(pendRs); rsTabBadge.style.display = pendRs > 0 ? 'inline-flex' : 'none'; }
		const tbody = document.getElementById('eemts-restocks-tbody');
		if (!tbody) return;
		const esc = window.EEMTS_UI.escapeHtml;
		const ctx = state.context || {};
		const isAdmin = Boolean(ctx.isAdmin);
		const ndNations = Array.isArray(ctx.ndNations) ? ctx.ndNations : [];
		const isContHfkMgr = Boolean(ctx.isContinentalHfkManager);

		tbody.innerHTML = (state.restocks || []).map((r) => {
			const code = String(r.req_code || '');
			const nation = String(r.nation_name || '');
			const status = String(r.status || '');
			const isBookReq = code.startsWith('BOOK-');
			const isNdForThis = isAdmin || ndNations.includes(nation);

			let actions = '<span class="text-muted small">&mdash;</span>';

			if (isBookReq) {
				if (isNdForThis && status === 'Pending Review') {
					actions = `
						<button type="button" class="btn btn-sm eemts-btn-green btn-proc-rs me-1" data-code="${esc(code)}" data-act="Completed">Approve &amp; Add Books</button>
						<button type="button" class="btn btn-sm btn-outline-danger btn-proc-rs" data-code="${esc(code)}" data-act="Denied">Deny</button>
					`;
				}
			} else if (status === 'Pending ND Approval') {
				if (isNdForThis) {
					actions = `
						<button type="button" class="btn btn-sm eemts-btn-primary btn-proc-rs me-1" data-code="${esc(code)}" data-act="ND Approve">Approve &amp; Forward to HFK Mgr</button>
						<button type="button" class="btn btn-sm btn-outline-danger btn-proc-rs" data-code="${esc(code)}" data-act="Denied">Deny</button>
					`;
				} else {
					actions = '<span class="small text-muted">Awaiting National Director</span>';
				}
			} else if (status !== 'Completed' && status !== 'Denied' && (isAdmin || isContHfkMgr)) {
				actions = `
					<button type="button" class="btn btn-sm eemts-btn-primary btn-hfk-guidance" data-code="${esc(code)}">Approve &amp; Issue Guidance</button>
				`;
			}

			const typeTag = isBookReq
				? '<span class="eemts-badge-green-soft">Local Book Intake</span>'
				: '<span class="eemts-delta-pill eemts-delta-blue">HFK External Restock</span>';

			return `
				<tr>
					<td><div class="fw-bold">${esc(code)}</div>${typeTag}</td>
					<td>${window.EEMTS_UI.renderNationBadge(nation)}</td>
					<td>${esc(window.EEMTS_I18N.d(r.program_name || ''))}</td>
					<td>${esc(r.material_type)} (${esc(r.language)})</td>
					<td class="fw-bold">${Number(r.quantity).toLocaleString()}</td>
					<td><span class="badge bg-secondary">${esc(window.EEMTS_I18N.d(status))}</span></td>
					<td class="small" style="max-width:260px;">${r.tracking_info ? esc(r.tracking_info) : (r.notes ? `<span class="text-muted">${esc(r.notes)}</span>` : '&mdash;')}</td>
					<td class="text-nowrap">${actions}</td>
				</tr>
			`;
		}).join('') || '<tr><td colspan="8" class="text-center text-muted py-3">No book additions or Hope for Kids restock requests found.</td></tr>';

		tbody.querySelectorAll('.btn-proc-rs').forEach((btn) => {
			btn.addEventListener('click', async () => {
				const reqCode = btn.getAttribute('data-code');
				const action = btn.getAttribute('data-act');
				const label = action === 'ND Approve' ? 'Approve & Forward to Continental Hope for Kids Project Manager' : action;
				if (!(await window.EEMTS_UI.confirmDialog('Confirm Logistics Action', `Proceed with "${label}" for ${reqCode}?`, 'Confirm'))) return;
				try {
					const res = await apiFetch('/inventory/restock/process', {
						method: 'POST',
						body: JSON.stringify({ reqCode, action, trackingInfo: '' }),
					});
					window.EEMTS_UI.toast(res?.message || `Updated ${reqCode}.`, 'success');
					await refreshWorkspace();
				} catch (err) {
					window.EEMTS_UI.toast(err.message || 'Action failed.', 'danger');
				}
			});
		});

		tbody.querySelectorAll('.btn-hfk-guidance').forEach((btn) => {
			btn.addEventListener('click', () => {
				const code = btn.getAttribute('data-code');
				const row = (state.restocks || []).find((x) => x.req_code === code);
				if (row) window.EEMTS_Modals.openHfkGuidanceModal(row);
			});
		});
	}

	async function loadAdminConsole() {
		if (!state.context || (!state.context.isAdmin && !state.context.canManageUsers && !(state.context.capabilities && state.context.capabilities.can_manage_users))) {
			return;
		}
		const [uRes, rRes, lRes] = await Promise.all([
			apiFetch('/admin/users'),
			apiFetch('/admin/roles'),
			apiFetch('/admin/audit-logs'),
		]);

		const roleSel = document.getElementById('adm-u-role');
		if (roleSel) {
			roleSel.innerHTML = (rRes.roles || []).map((r) => `<option value="${window.EEMTS_UI.escapeHtml(r.name)}">${window.EEMTS_UI.escapeHtml(r.name)}</option>`).join('');
		}

		const uBody = document.getElementById('eemts-admin-users-tbody');
		if (uBody) {
			uBody.innerHTML = (uRes.users || []).map((u) => `
				<tr>
					<td><strong>${window.EEMTS_UI.escapeHtml(u.full_name)}</strong><div class="small text-muted">${window.EEMTS_UI.escapeHtml(u.email)}</div></td>
					<td>${window.EEMTS_UI.escapeHtml(u.role)}</td>
					<td class="small">${window.EEMTS_UI.escapeHtml(u.jurisdiction_scope)}</td>
					<td><button type="button" class="btn btn-sm btn-outline-danger btn-revoke-u" data-id="${u.id}"><i data-lucide="user-x" class="eemts-icon-xs"></i></button></td>
				</tr>
			`).join('') || '<tr><td colspan="4" class="text-center text-muted">No users added yet.</td></tr>';

			uBody.querySelectorAll('.btn-revoke-u').forEach((btn) => {
				btn.addEventListener('click', async () => {
					if (!(await window.EEMTS_UI.confirmDialog('Revoke User Access', 'Revoke portal access for this user?', 'Revoke', true))) return;
					await apiFetch(`/admin/users/${btn.getAttribute('data-id')}`, { method: 'DELETE' });
					await loadAdminConsole();
				});
			});
		}

		const lBody = document.getElementById('eemts-admin-audit-tbody');
		if (lBody) {
			lBody.innerHTML = (lRes.logs || []).map((l) => `
				<tr>
					<td class="text-nowrap">${l.logged_at}</td>
					<td>${window.EEMTS_UI.escapeHtml(l.user_name)}</td>
					<td><span class="badge bg-secondary">${window.EEMTS_UI.escapeHtml(l.action_type)}</span></td>
					<td>${window.EEMTS_UI.escapeHtml(l.details)}</td>
				</tr>
			`).join('') || '<tr><td colspan="4" class="text-center text-muted">No audit events recorded yet.</td></tr>';
		}
	}



	async function loadSystemLogs() {
		const tbody = document.getElementById('eemts-admin-syslogs-tbody');
		const sumEl = document.getElementById('eemts-syslog-summary');
		if (!tbody) return;
		const esc = window.EEMTS_UI.escapeHtml;
		const level = document.getElementById('adm-syslog-level')?.value || '';
		const q = level ? `?level=${encodeURIComponent(level)}` : '';
		try {
			const res = await apiFetch(`/admin/system-logs${q}`);
			const stats = res.stats || {};
			if (sumEl) {
				sumEl.textContent = `Last 24h: ${stats.errors24h || 0} Error(s) • ${stats.cautions24h || 0} Caution(s) • Avg API ${stats.avgMs24h || 0}ms (Peak ${stats.maxMs24h || 0}ms) • Peak Mem ${stats.peakMemMb || 0} MB`;
			}
			const rows = res.logs || [];
			const badgeMap = {
				ERROR: 'background:#fdf0f0;color:#c22026;',
				CAUTION: 'background:#fbf6e2;color:#231f20;',
				PERF: 'background:#ebf0f9;color:#003595;',
				INFO: 'background:#eef5f4;color:#34635c;',
			};
			tbody.innerHTML = rows.map((r) => `
				<tr>
					<td class="text-nowrap">${esc(r.logged_at)}</td>
					<td><span class="badge rounded-pill" style="${badgeMap[r.level] || badgeMap.INFO}">${esc(r.level)}</span></td>
					<td><code>${esc(r.category)}</code></td>
					<td>${esc(r.message)}</td>
					<td class="text-end text-nowrap">${Number(r.duration_ms) > 0 ? `${Number(r.duration_ms)} ms` : '—'}</td>
				</tr>
			`).join('') || '<tr><td colspan="5" class="text-center text-muted py-3">No EEMTS system log entries found.</td></tr>';
		} catch (e) {
			tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted py-3">Unable to load system logs.</td></tr>';
		}
	}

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

	async function loadNotifications() {
		const listEl = document.getElementById('eemts-notif-list');
		const badgeEl = document.getElementById('eemts-notif-badge');
		const countLbl = document.getElementById('eemts-notif-count-lbl');
		if (!listEl) return;
		const esc = window.EEMTS_UI.escapeHtml;

		try {
			const res = await apiFetch('/notifications');
			const items = (res && Array.isArray(res.items)) ? res.items : [];
			const cnt = Number(res?.count ?? items.length);
			let dismissedNotifIds = [];
			try { dismissedNotifIds = JSON.parse(localStorage.getItem('eemts_dismissed_notifs') || '[]'); } catch (e) {}
			const activeItems = items.filter((it) => !dismissedNotifIds.includes(String(it.id || '')));

			const liveCnt = activeItems.length;

			const notifBtnEl = document.getElementById('eemts-notif-btn');
			if (notifBtnEl) notifBtnEl.classList.toggle('has-unread', liveCnt > 0);
			if (badgeEl) {
				badgeEl.textContent = liveCnt > 99 ? '99+' : String(liveCnt);
				badgeEl.style.display = liveCnt > 0 ? 'inline-flex' : 'none';
			}
			if (countLbl) countLbl.textContent = `${liveCnt} pending`;
			const clearAllBtn = document.getElementById('eemts-notif-clear-all-btn');
			if (clearAllBtn) {
				clearAllBtn.style.display = liveCnt > 0 ? 'inline-block' : 'none';
				clearAllBtn.onclick = (ev) => {
					ev.preventDefault();
					ev.stopPropagation();
					try {
						const prev = JSON.parse(localStorage.getItem('eemts_dismissed_notifs') || '[]');
						const merged = Array.from(new Set(prev.concat(activeItems.map((x) => String(x.id || '')).filter(Boolean)))).slice(-150);
						localStorage.setItem('eemts_dismissed_notifs', JSON.stringify(merged));
					} catch (e) {}
					loadNotifications();
				};
			}

			if ('setAppBadge' in navigator && 'clearAppBadge' in navigator) {
				if (liveCnt > 0) navigator.setAppBadge(liveCnt).catch(() => {});
				else navigator.clearAppBadge().catch(() => {});
			}

			const buildContextualAlertPrompt = () => {
				const c = state.context || {};
				const scopeLabel = (c.ndNations && c.ndNations[0])
					|| (c.nationalCommsNations && c.nationalCommsNations[0])
					|| (c.authRegions && c.authRegions[0])
					|| (c.authContinents && c.authContinents[0])
					|| c.userNation
					|| 'Global Ministry';
				if (c.isAdmin) {
					return {
						title: 'Enable Global Admin & Governance Alerts?',
						body: 'Receive instant device alerts for multi-nation record reviews, Hope for Kids restock escalations, and leadership access requests.',
						confirmPush: 'Global System Admin alerts are now active on this device.',
					};
				}
				if (c.isGlobal || (Array.isArray(c.authContinents) && c.authContinents.length) || (Array.isArray(c.authRegions) && c.authRegions.length)) {
					return {
						title: `Enable ${scopeLabel} Leadership Alerts?`,
						body: `Stay informed when nations in ${scopeLabel} submit milestone stories, complete training workshops, or require leadership review.`,
						confirmPush: `${scopeLabel} leadership alerts are now active on this device.`,
					};
				}
				if (Array.isArray(c.ndNations) && c.ndNations.length) {
					return {
						title: `Enable ${scopeLabel} National Director Alerts?`,
						body: `Get immediate alerts when ${scopeLabel} fieldworkers submit workshops/implementations for review, request material restocks, or update strategic targets.`,
						confirmPush: `${scopeLabel} National Director alerts are now active on this device.`,
					};
				}
				if ((Array.isArray(c.nationalCommsNations) && c.nationalCommsNations.length) || c.isComms) {
					return {
						title: `Enable ${scopeLabel} Field Story Alerts?`,
						body: `Be notified as soon as new workshop or church implementation stories and media arrive from ${scopeLabel} for review and archiving.`,
						confirmPush: `${scopeLabel} Field Story alerts are now active on this device.`,
					};
				}
				if (c.canEnterRecords) {
					return {
						title: `Enable ${scopeLabel} Ministry Field Alerts?`,
						body: `Receive timely reminders for upcoming training workshops, class graduation dates, and story submissions in ${scopeLabel}.`,
						confirmPush: `${scopeLabel} Ministry Field alerts are now active on this device.`,
					};
				}
				return {
					title: `Enable ${scopeLabel} Ministry Updates?`,
					body: `Receive executive notifications when new verified field stories and ministry milestones are published in ${scopeLabel}.`,
					confirmPush: `${scopeLabel} Ministry updates are now active on this device.`,
				};
			};

			const contextualPrompt = buildContextualAlertPrompt();
			let optInHtml = '';
			const supportsNotif = 'Notification' in window;
			const quietEnabled = localStorage.getItem('eemts_notif_quiet_hours') === '1';
			const optDismissed = localStorage.getItem('eemts_notif_optin_dismissed') === '1';
			if (supportsNotif && Notification.permission === 'default' && !optDismissed) {
				optInHtml = `
					<div class="p-3 border-bottom" style="background:var(--ee-blue-soft);">
						<div class="fw-bold small eemts-text-blue mb-1">${esc(contextualPrompt.title)}</div>
						<div class="text-muted mb-2" style="font-size:0.73rem;line-height:1.35;">${esc(contextualPrompt.body)}</div>
						<div class="d-flex gap-2">
							<button type="button" class="btn btn-sm eemts-btn-primary py-1 px-2 fw-semibold" id="btn-enable-browser-notifs">Enable Alerts</button>
							<button type="button" class="btn btn-sm eemts-btn-outline py-1 px-2" id="btn-dismiss-browser-notifs">Not Now</button>
						</div>
					</div>
				`;
			} else if (supportsNotif && Notification.permission === 'granted') {
				optInHtml = `
					<div class="px-3 py-2 border-bottom d-flex justify-content-between align-items-center" style="background:var(--ee-bg);">
						<span class="text-muted" style="font-size:0.72rem;">Quiet Hours (21:00–07:00)</span>
						<input type="checkbox" class="form-check-input m-0" id="cb-notif-quiet-hours" ${quietEnabled ? 'checked' : ''} aria-label="Enable Quiet Hours">
					</div>
				`;
			}

			if (!items.length) {
				listEl.innerHTML = optInHtml + '<div class="p-3 text-center small text-muted">All caught up! No pending actions right now.</div>';
				document.getElementById('btn-enable-browser-notifs')?.addEventListener('click', async () => {
					const perm = await Notification.requestPermission();
					if (perm === 'granted') { window.EEMTS_UI.toast(contextualPrompt.confirmPush, 'success'); if ('serviceWorker' in navigator) { navigator.serviceWorker.ready.then((reg) => reg.showNotification('EEMTS Alerts Enabled', { body: contextualPrompt.confirmPush })).catch(() => {}); } }
					loadNotifications();
				});
				document.getElementById('btn-dismiss-browser-notifs')?.addEventListener('click', () => {
					localStorage.setItem('eemts_notif_optin_dismissed', '1');
					loadNotifications();
				});
				document.getElementById('cb-notif-quiet-hours')?.addEventListener('change', (ev) => {
					localStorage.setItem('eemts_notif_quiet_hours', ev.target.checked ? '1' : '0');
					window.EEMTS_UI.toast(ev.target.checked ? 'Quiet hours (21:00–07:00) enabled.' : 'Quiet hours disabled.', 'primary');
				});
				return;
			}

			if (!activeItems.length) {
				listEl.innerHTML = optInHtml + '<div class="p-3 text-center small text-muted">All caught up! Your ministry scope is up to date.</div>';
				return;
			}

			listEl.innerHTML = optInHtml + activeItems.map((it) => `
				<div class="eemts-notif-swipe-wrap" data-notif-id="${esc(it.id || '')}">
					<div class="eemts-notif-swipe-bg" aria-hidden="true">Swipe to dismiss</div>
					<button type="button" class="eemts-notif-item" data-notif-target="${esc(it.target)}">
						<span class="eemts-notif-dot is-${esc(it.severity || 'info')}"></span>
						<div class="flex-grow-1 text-start">
							<div class="fw-semibold small text-dark">${esc(it.title)}</div>
							<div class="text-muted" style="font-size:0.74rem;line-height:1.4;">${esc(it.body)}</div>
						</div>
					</button>
				</div>
			`).join('');

			// Touch swipe-to-dismiss on mobile devices
			listEl.querySelectorAll('.eemts-notif-swipe-wrap').forEach((wrap) => {
				const btn = wrap.querySelector('.eemts-notif-item');
				if (!btn) return;
				let startX = 0;
				let curDx = 0;
				btn.addEventListener('touchstart', (ev) => {
					if (!ev.touches || !ev.touches.length) return;
					startX = ev.touches[0].clientX;
					curDx = 0;
					btn.style.transition = 'none';
				}, { passive: true });
				btn.addEventListener('touchmove', (ev) => {
					if (!startX || !ev.touches || !ev.touches.length) return;
					curDx = ev.touches[0].clientX - startX;
					if (Math.abs(curDx) > 8) {
						btn.style.transform = `translateX(${curDx}px)`;
						btn.style.opacity = String(Math.max(0.25, 1 - Math.abs(curDx) / 180));
					}
				}, { passive: true });
				btn.addEventListener('touchend', () => {
					if (!startX) return;
					startX = 0;
					btn.style.transition = 'transform 0.2s ease, opacity 0.2s ease';
					if (Math.abs(curDx) >= 75) {
						const nid = wrap.getAttribute('data-notif-id') || '';
						btn.style.transform = `translateX(${curDx > 0 ? '110%' : '-110%'})`;
						btn.style.opacity = '0';
						setTimeout(() => {
							wrap.remove();
							if (nid) {
								try {
									const prev = JSON.parse(localStorage.getItem('eemts_dismissed_notifs') || '[]');
									if (!prev.includes(nid)) prev.push(nid);
									localStorage.setItem('eemts_dismissed_notifs', JSON.stringify(prev.slice(-100)));
								} catch (e) {}
							}
							const remCount = listEl.querySelectorAll('.eemts-notif-swipe-wrap').length;
							if (badgeEl) {
								badgeEl.textContent = remCount > 9 ? '9+' : String(remCount);
								badgeEl.style.display = remCount > 0 ? 'inline-flex' : 'none';
							}
							if (countLbl) countLbl.textContent = `${remCount} pending`;
						}, 190);
					} else {
						btn.style.transform = 'translateX(0)';
						btn.style.opacity = '1';
					}
					curDx = 0;
				}, { passive: true });
			});

			document.getElementById('btn-enable-browser-notifs')?.addEventListener('click', async () => {
				const perm = await Notification.requestPermission();
				if (perm === 'granted') { window.EEMTS_UI.toast(contextualPrompt.confirmPush, 'success'); if ('serviceWorker' in navigator) { navigator.serviceWorker.ready.then((reg) => reg.showNotification('EEMTS Alerts Enabled', { body: contextualPrompt.confirmPush })).catch(() => {}); } }
				loadNotifications();
			});
			document.getElementById('btn-dismiss-browser-notifs')?.addEventListener('click', () => {
				localStorage.setItem('eemts_notif_optin_dismissed', '1');
				loadNotifications();
			});
			document.getElementById('cb-notif-quiet-hours')?.addEventListener('change', (ev) => {
				localStorage.setItem('eemts_notif_quiet_hours', ev.target.checked ? '1' : '0');
				window.EEMTS_UI.toast(ev.target.checked ? 'Quiet hours (21:00–07:00) enabled.' : 'Quiet hours disabled.', 'primary');
			});

			listEl.querySelectorAll('.eemts-notif-item').forEach((btn) => {
				btn.addEventListener('click', () => {
					const target = btn.getAttribute('data-notif-target');
					if (target === 'strategic_plan') {
						openStrategicPlanModal();
						return;
					}
					const tabMap = {
						workshops: 'tab-btn-workshops',
						implementations: 'tab-btn-implementations',
						restocks: 'tab-btn-restocks',
			stories: 'tab-btn-stories',
					};
					const tabId = tabMap[target];
					if (tabId) {
						activateTabEl(document.getElementById(tabId));
					}
				});
			});
		} catch (e) {
			listEl.innerHTML = '<div class="p-3 text-center small text-muted">Unable to load notifications offline.</div>';
		}
	}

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
			if (window.EEMTS_ReactOverlays.openProfile()) return;
		}
		const esc = window.EEMTS_UI.escapeHtml;
		const modalEl = document.getElementById('eemtsProfileModal');
		if (!modalEl) return;

		let prof = state.profile || (state.context && state.context.profile) || {};
		try {
			const res = await apiFetch('/profile');
			if (res && res.profile) {
				prof = res.profile;
				state.profile = prof;
			}
		} catch (e) {}

		const nations = window.EEMTS_UI.getWorldNations();
		const natSel = document.getElementById('prof-nation');
		const dialSel = document.getElementById('prof-phone-code');
		if (natSel) {
			natSel.innerHTML = '<option value="">— Select Nation —</option>' + nations.map((n) => `<option value="${esc(n.name)}">${esc(window.EEMTS_UI.flagEmojiPrefix(n.flag) + n.name)}</option>`).join('');
			natSel.value = prof.nation || '';
		}
		if (dialSel) {
			dialSel.innerHTML = nations.map((n) => `<option value="${esc(n.dial)}">${esc(window.EEMTS_UI.flagEmojiPrefix(n.flag) + n.dial + ' (' + n.iso2 + ')')}</option>`).join('');
			dialSel.value = prof.phoneCountryCode || '+256';
		}

		document.getElementById('prof-first-name').value = prof.firstName || '';
		document.getElementById('prof-last-name').value = prof.lastName || '';
		document.getElementById('prof-role').value = prof.role || (state.context?.role || '');
		document.getElementById('prof-email').value = prof.email || (state.context?.email || '');
		document.getElementById('prof-phone-number').value = prof.phoneNumber || '';

		document.getElementById('eemts-tab-btn-profile')?.classList.add('is-active');
		document.getElementById('eemts-tab-btn-settings')?.classList.remove('is-active');
		const pProf = document.getElementById('eemts-prof-pane-profile');
		const pSett = document.getElementById('eemts-prof-pane-settings');
		if (pProf) pProf.style.display = 'block';
		if (pSett) pSett.style.display = 'none';
		const sBtn = document.getElementById('prof-save-btn');
		if (sBtn) sBtn.style.display = 'inline-flex';

		Promise.all([
			apiFetch('/auth/passkey/list').catch(() => null),
			apiFetch('/user/preferences').catch(() => null),
		]).then(([pkRes, prefRes]) => {
			if (pkRes) {
				const badge2fa = document.getElementById('eemts-set-2fa-badge');
				if (badge2fa) badge2fa.textContent = pkRes.totpEnabled ? 'Active' : 'Off';
				const disOpenBtn = document.getElementById('eemts-prof-totp-disable-open-btn');
				if (disOpenBtn) disOpenBtn.style.display = pkRes.totpEnabled ? 'inline-flex' : 'none';
				const listEl = document.getElementById('eemts-set-passkeys-list');
				if (listEl) {
					const items = Array.isArray(pkRes.passkeys) ? pkRes.passkeys : [];
					listEl.innerHTML = items.length
						? items.map((pk) => `<div class="d-flex justify-content-between align-items-center p-2 rounded-3 bg-white border mb-1"><span><strong>${esc(pk.deviceLabel)}</strong> &middot; Added ${esc(String(pk.createdAt || '').slice(0, 10))}</span><button type="button" class="btn btn-sm btn-outline-danger py-0 px-2 btn-revoke-passkey" data-pk-id="${Number(pk.id)}">Revoke</button></div>`).join('')
						: 'No biometric devices enrolled on this account yet.';
				}
			}
			if (prefRes && prefRes.preferences) {
				const pr = prefRes.preferences;
				const lSel = document.getElementById('eemts-set-landing-scope');
				if (lSel) lSel.value = pr.landingScopeMode || 'remember';
				const mChk = document.getElementById('eemts-set-notify-milestones');
				if (mChk) mChk.checked = Boolean(pr.notifyMilestones);
				const dChk = document.getElementById('eemts-set-notify-digest');
				if (dChk) dChk.checked = Boolean(pr.notifyDigest);
			}
		});

		const prevImg = document.getElementById('prof-avatar-preview');
		const prevFb = document.getElementById('prof-avatar-fallback');
		if (prof.avatarUrl && prevImg) {
			prevImg.src = prof.avatarUrl;
			prevImg.style.display = 'block';
			if (prevFb) prevFb.style.display = 'none';
		} else {
			if (prevImg) prevImg.style.display = 'none';
			if (prevFb) {
				prevFb.style.display = 'block';
				prevFb.textContent = document.getElementById('eemts-avatar-initials')?.textContent || 'EE';
			}
		}

		let pendingAvatar = null;
		const fileInp = document.getElementById('prof-avatar-file');
		if (fileInp) {
			fileInp.value = '';
			fileInp.onchange = async () => {
				const f = fileInp.files?.[0];
				if (!f) return;
				pendingAvatar = await window.EEMTS_UI.compressImageFile(f, 512, 0.82);
				if (prevImg) {
					prevImg.src = `data:${pendingAvatar.mimeType};base64,${pendingAvatar.base64}`;
					prevImg.style.display = 'block';
					if (prevFb) prevFb.style.display = 'none';
				}
			};
		}

		['eemts-tab-btn-profile', 'eemts-tab-btn-settings'].forEach((btnId) => {
			const b = document.getElementById(btnId);
			if (b) {
				b.onclick = () => {
					const pane = b.getAttribute('data-prof-pane') || 'profile';
					const btnP = document.getElementById('eemts-tab-btn-profile');
					const btnS = document.getElementById('eemts-tab-btn-settings');
					if (btnP) { btnP.className = pane === 'profile' ? 'btn btn-sm eemts-btn-primary fw-semibold d-inline-flex align-items-center gap-2 px-3' : 'btn btn-sm eemts-btn-outline fw-semibold d-inline-flex align-items-center gap-2 px-3'; }
					if (btnS) { btnS.className = pane === 'settings' ? 'btn btn-sm eemts-btn-primary fw-semibold d-inline-flex align-items-center gap-2 px-3' : 'btn btn-sm eemts-btn-outline fw-semibold d-inline-flex align-items-center gap-2 px-3'; }
					const hEl = document.getElementById('eemts-prof-modal-heading');
					if (hEl) hEl.textContent = pane === 'settings' ? 'Settings & Security' : 'My Profile';
					const p1 = document.getElementById('eemts-prof-pane-profile');
					const p2 = document.getElementById('eemts-prof-pane-settings');
					if (p1) p1.style.display = pane === 'profile' ? 'block' : 'none';
					if (p2) p2.style.display = pane === 'settings' ? 'block' : 'none';
					const sb = document.getElementById('prof-save-btn');
					if (sb) sb.style.display = pane === 'profile' ? 'inline-flex' : 'none';
					if (window.lucide) window.lucide.createIcons();
				};
			}
		});

		const setPinBtn = document.getElementById('eemts-set-save-pin-btn');
		if (setPinBtn) {
			setPinBtn.onclick = async () => {
				const curPin = (document.getElementById('eemts-set-cur-pin')?.value || '').trim();
				const newPin = (document.getElementById('eemts-set-new-pin')?.value || '').trim();
				setPinBtn.disabled = true;
				try {
					await apiFetch('/auth/pin/change', { method: 'POST', body: JSON.stringify({ currentPin: curPin, newPin }) });
					document.getElementById('eemts-set-cur-pin').value = '';
					document.getElementById('eemts-set-new-pin').value = '';
					window.EEMTS_UI.toast('4-digit Login PIN updated successfully.', 'success');
				} catch (err) {
					window.EEMTS_UI.toast(err.message || 'Unable to update PIN.', 'danger');
				} finally {
					setPinBtn.disabled = false;
				}
			};
		}

		const addPkBtn = document.getElementById('eemts-set-add-passkey-btn');
		if (addPkBtn) {
			addPkBtn.onclick = async () => {
				const em = (state.context && state.context.email) || '';
				if (!em || !navigator.credentials) {
					window.EEMTS_UI.toast('Biometric Fingerprint / Face ID is not available on this browser.', 'warning');
					return;
				}
				try {
					const chRes = await apiFetch('/auth/passkey/challenge', { method: 'POST', body: JSON.stringify({ email: em }) });
					const pad = '='.repeat((4 - (chRes.challenge.length % 4)) % 4);
					const b64 = (chRes.challenge + pad).replace(/-/g, '+').replace(/_/g, '/');
					const chBytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
					const cred = await navigator.credentials.create({
						publicKey: {
							challenge: chBytes,
							rp: { name: cfg.portalTitle || 'EEMTS' },
							user: { id: new TextEncoder().encode(em), name: em, displayName: em },
							pubKeyCredParams: [{ alg: -7, type: 'public-key' }, { alg: -257, type: 'public-key' }],
							authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
							timeout: 45000,
						},
					});
					if (cred && cred.rawId) {
						const regPayload = passkeyRegistrationPayload(cred, navigator.platform || 'Biometric Device');
						const b64Id = regPayload.credentialId;
						await apiFetch('/auth/passkey/register', { method: 'POST', body: JSON.stringify(regPayload) });
						localStorage.setItem('eemts_passkey_cred_id', b64Id);
						window.EEMTS_UI.toast('Fingerprint / Face ID enabled for this device!', 'success');
						openProfileModal();
					}
				} catch (err) {
					window.EEMTS_UI.toast(err.message || 'Unable to enroll biometric device.', 'danger');
				}
			};
		}

		const pkListEl = document.getElementById('eemts-set-passkeys-list');
		if (pkListEl) {
			pkListEl.onclick = async (e) => {
				const rBtn = e.target.closest('.btn-revoke-passkey');
				if (!rBtn) return;
				const pkId = Number(rBtn.getAttribute('data-pk-id') || 0);
				if (!pkId) return;
				try {
					await apiFetch('/auth/passkey/revoke', { method: 'POST', body: JSON.stringify({ passkeyId: pkId }) });
					localStorage.removeItem('eemts_passkey_cred_id');
					window.EEMTS_UI.toast('Biometric passkey revoked.', 'success');
					openProfileModal();
				} catch (err) {
					window.EEMTS_UI.toast(err.message || 'Unable to revoke passkey.', 'danger');
				}
			};
		}

		const themeLightBtn = document.getElementById('eemts-set-theme-light');
		if (themeLightBtn) {
			themeLightBtn.onclick = () => {
				if (document.documentElement.getAttribute('data-eemts-theme') === 'dark') {
					document.getElementById('eemts-theme-toggle-btn')?.click();
				}
			};
		}
		const themeDarkBtn = document.getElementById('eemts-set-theme-dark');
		if (themeDarkBtn) {
			themeDarkBtn.onclick = () => {
				if (document.documentElement.getAttribute('data-eemts-theme') !== 'dark') {
					document.getElementById('eemts-theme-toggle-btn')?.click();
				}
			};
		}

		const savePrefsBtn = document.getElementById('eemts-set-save-prefs-btn');
		if (savePrefsBtn) {
			savePrefsBtn.onclick = async () => {
				savePrefsBtn.disabled = true;
				try {
					await apiFetch('/user/preferences', {
						method: 'POST',
						body: JSON.stringify({
							landingScopeMode: document.getElementById('eemts-set-landing-scope')?.value || 'remember',
							notifyMilestones: Boolean(document.getElementById('eemts-set-notify-milestones')?.checked),
							notifyDigest: Boolean(document.getElementById('eemts-set-notify-digest')?.checked),
						}),
					});
					window.EEMTS_UI.toast('Workspace & notification preferences saved.', 'success');
				} catch (err) {
					window.EEMTS_UI.toast(err.message || 'Failed to save preferences.', 'danger');
				} finally {
					savePrefsBtn.disabled = false;
				}
			};
		}

		const syncNowBtn = document.getElementById('eemts-set-sync-now-btn');
		if (syncNowBtn) {
			syncNowBtn.onclick = async () => {
				let summary = null;
				if (window.EEMTS_Offline && typeof window.EEMTS_Offline.flushQueue === 'function') {
					summary = await window.EEMTS_Offline.flushQueue(
						(endpoint, payload) => apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) }),
						() => refreshWorkspace()
					);
				}
				// flushQueue reports what it sent, kept or had refused; only the two silent outcomes need a message here.
				if (summary && summary.offline && !summary.synced) {
					window.EEMTS_UI.toast('You are offline. Queued items stay on this device and sync when the connection returns.', 'warning');
				} else if (!summary || (!summary.synced && !summary.refused && !summary.failed && !summary.pausedForAuth)) {
					window.EEMTS_UI.toast('Nothing is waiting to sync.', 'success');
				}
			};
		}

		const saveBtn = document.getElementById('prof-save-btn');
		saveBtn.onclick = async () => {
			const form = document.getElementById('eemtsProfileForm');
			if (!form.checkValidity()) { form.reportValidity(); return; }
			saveBtn.disabled = true;
			saveBtn.textContent = 'Saving...';
			try {
				const payload = {
					firstName: document.getElementById('prof-first-name').value.trim(),
					lastName: document.getElementById('prof-last-name').value.trim(),
					nation: document.getElementById('prof-nation').value,
					phoneCountryCode: document.getElementById('prof-phone-code').value,
					phoneNumber: document.getElementById('prof-phone-number').value.trim(),
				};
				if (pendingAvatar) {
					payload.avatarBase64 = pendingAvatar.base64;
					payload.avatarFilename = pendingAvatar.filename;
				}
				const out = await apiFetch('/profile', { method: 'POST', body: JSON.stringify(payload) });
				if (out && out.profile) {
					state.profile = out.profile;
					applyAvatarToNavbar(out.profile);
				}
				window.bootstrap?.Modal.getInstance(modalEl)?.hide();
				window.EEMTS_UI.toast('Profile updated successfully.', 'success');
			} catch (err) {
				window.EEMTS_UI.toast(err.message || 'Failed to save profile.', 'danger');
			} finally {
				saveBtn.disabled = false;
				saveBtn.textContent = 'Save Profile';
			}
		};

		window.bootstrap?.Modal.getOrCreateInstance(modalEl)?.show();
	}

	function renderStrategicPlanCard() {
		const sp = state.strategicPlan;
		const card = document.getElementById('eemts-strategic-plan-card');
		if (!card || !sp) return;

		const ctx = state.context || {};
		const esc = window.EEMTS_UI.escapeHtml;
		const badge = document.getElementById('sp-overall-badge');
		const bar = document.getElementById('sp-overall-bar');
		const grid = document.getElementById('sp-programs-grid');
		const alertBox = document.getElementById('sp-missing-alert');
		const editBtn = document.getElementById('btn-open-strategic-plan');
		const progMgrBtn = document.getElementById('btn-manage-nation-programs');
		const addBooksBtn = document.getElementById('btn-sp-add-books');
		const titleEl = document.getElementById('sp-card-title');

		const canManagePlan = Boolean(ctx.isAdmin || (Array.isArray(ctx.ndNations) && ctx.ndNations.length));
		const canRequestBooks = Boolean(ctx.canRequestBooks || ctx.isAdmin);

		if (titleEl) titleEl.textContent = `${sp.year} Strategic Plan`;
		if (badge) {
			badge.textContent = `${Number(sp.totalCompleted).toLocaleString()} / ${Number(sp.totalTarget).toLocaleString()} Events (${sp.overallPct}%)`;
			badge.classList.toggle('eemts-gold-pill', Number(sp.totalTarget) > 0 && Number(sp.overallPct) >= 100);
		}
		if (bar) bar.style.width = `${Math.min(100, Number(sp.overallPct) || 0)}%`;
		if (editBtn) editBtn.style.display = canManagePlan ? 'inline-flex' : 'none';
		if (progMgrBtn) progMgrBtn.style.display = canManagePlan ? 'inline-flex' : 'none';
		if (addBooksBtn) addBooksBtn.style.display = canRequestBooks ? 'inline-flex' : 'none';

		if (alertBox) {
			if (canManagePlan && Array.isArray(sp.missingPrograms) && sp.missingPrograms.length > 0) {
				alertBox.style.display = 'block';
				alertBox.innerHTML = `<i data-lucide="alert-triangle" class="eemts-icon-xs me-1"></i> <strong>Action Required (National Director):</strong> Please enter your ${sp.year} planned training event targets for ${sp.missingPrograms.length} offered program(s): <em>${esc(sp.missingPrograms.slice(0, 5).join(', '))}${sp.missingPrograms.length > 5 ? '…' : ''}</em>.`;
			} else {
				alertBox.style.display = 'none';
			}
		}

		if (grid) {
			const progs = (sp.byProgram || []).filter((p) => p.target > 0 || p.completed > 0);
			const showList = progs.length ? progs : (sp.byProgram || []).slice(0, 6);
			grid.innerHTML = showList.length ? showList.map((p) => `
				<div class="col-6 col-md-4">
					<button type="button" class="eemts-sp-prog w-100 text-start" data-sp-prog-id="${Number(p.programId || 0)}" title="Filter dashboard by ${esc(p.programName)}">
						<div class="d-flex justify-content-between align-items-center small">
							<span class="fw-semibold text-dark text-truncate pe-1">${esc(p.programName)}</span>
							<span class="fw-semibold eemts-text-blue">${p.pct}%</span>
						</div>
						<div class="eemts-card-sub" style="font-size:0.72rem;">${p.completed} / ${p.target} events</div>
						<div class="eemts-sp-bar-track"><div class="eemts-sp-bar-fill" style="width:${Math.min(100, p.pct)}%;"></div></div>
					</button>
				</div>
			`).join('') : '<div class="col-12"><div class="eemts-gov-empty">No annual training event targets configured for this selection yet.</div></div>';
			grid.querySelectorAll('[data-sp-prog-id]').forEach((btn) => {
				btn.addEventListener('click', () => {
					const pid = Number(btn.getAttribute('data-sp-prog-id') || 0);
					if (pid > 0 && window.EEMTS_Drilldown) {
						window.EEMTS_Drilldown.open({ kind: 'strategic-plan-prog', programId: pid });
					}
				});
			});
			if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
		}
	}

	function openStrategicPlanModal() {
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openStrategicPlan === 'function') {
			if (window.EEMTS_ReactOverlays.openStrategicPlan()) return;
		}
		const ctx = state.context || {};
		const esc = window.EEMTS_UI.escapeHtml;
		const modalEl = document.getElementById('eemtsStrategicPlanModal');
		const natSel = document.getElementById('sp-modal-nation');
		const yrInp = document.getElementById('sp-modal-year');
		const rowsEl = document.getElementById('sp-modal-rows');
		if (!modalEl || !natSel || !rowsEl) return;

		const targetNations = ctx.isAdmin
			? ((ctx.editableNations && ctx.editableNations.length) ? ctx.editableNations : [])
			: ((ctx.ndNations && ctx.ndNations.length) ? ctx.ndNations : []);
		if (!targetNations.length) {
			window.EEMTS_UI.toast('Only National Directors or System Administrators can set annual Strategic Plans.', 'warning');
			return;
		}

		const curYear = state.activeYear !== 'ALL' ? Number(state.activeYear) : new Date().getFullYear();
		yrInp.value = String(curYear);
		natSel.innerHTML = targetNations.map((n) => `<option value="${esc(n)}">${esc(window.EEMTS_UI.nationWithFlag(n))}</option>`).join('');
		if (state.activeNation !== 'ALL_REGION' && targetNations.includes(state.activeNation)) {
			natSel.value = state.activeNation;
		}

		const renderInputs = () => {
			const selectedNat = natSel.value;
			const natEntry = (state.strategicPlan?.byNation || []).find((x) => x.nation === selectedNat);
			const existingMap = {};
			if (natEntry && Array.isArray(natEntry.programs)) {
				natEntry.programs.forEach((p) => { existingMap[p.programId] = p.target; });
			}
			const offeredIds = (ctx.nationProgramsMap && ctx.nationProgramsMap[selectedNat]) || [];
			const progPool = (offeredIds.length ? (state.allPrograms.length ? state.allPrograms : state.programs).filter((p) => offeredIds.includes(Number(p.id))) : state.programs);

			rowsEl.innerHTML = progPool.map((p) => {
				const val = existingMap[p.id] ?? 0;
				return `
					<div class="d-flex justify-content-between align-items-center bg-white border rounded-3 px-3 py-2">
						<div>
							<div class="fw-semibold small text-dark">${esc(p.name)}</div>
							<div class="text-muted" style="font-size:0.72rem;">${esc(p.category.toUpperCase())}</div>
						</div>
						<div class="d-flex align-items-center gap-2">
							<label class="small text-muted mb-0">Planned Events:</label>
							<input type="number" class="form-control form-control-sm sp-target-input" style="width:90px;" min="0" data-prog-id="${Number(p.id)}" value="${Number(val)}" required>
						</div>
					</div>
				`;
			}).join('');
		};

		natSel.onchange = renderInputs;
		renderInputs();

		const saveBtn = document.getElementById('sp-save-btn');
		saveBtn.onclick = async () => {
			const targets = Array.from(rowsEl.querySelectorAll('.sp-target-input')).map((inp) => ({
				programId: Number(inp.getAttribute('data-prog-id')),
				targetEvents: Math.max(0, Number(inp.value || 0)),
			}));
			saveBtn.disabled = true;
			saveBtn.textContent = 'Saving...';
			try {
				await apiFetch('/strategic-plan', {
					method: 'POST',
					body: JSON.stringify({
						nation: natSel.value,
						year: Number(yrInp.value) || new Date().getFullYear(),
						targets,
					}),
				});
				window.bootstrap?.Modal.getInstance(modalEl)?.hide();
				window.EEMTS_UI.toast('Annual Strategic Plan saved successfully.', 'success');
				await refreshWorkspace();
			} catch (err) {
				window.EEMTS_UI.toast(err.message || 'Failed to save Strategic Plan.', 'danger');
			} finally {
				saveBtn.disabled = false;
				saveBtn.textContent = 'Save Annual Strategic Plan';
			}
		};

		window.bootstrap?.Modal.getOrCreateInstance(modalEl)?.show();
	}

	function openManageProgramsModal() {
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openManagePrograms === 'function') {
			if (window.EEMTS_ReactOverlays.openManagePrograms()) return;
		}
		const ctx = state.context || {};
		const esc = window.EEMTS_UI.escapeHtml;
		const modalEl = document.getElementById('eemtsManageProgramsModal');
		const natSel = document.getElementById('mp-nation');
		const listEl = document.getElementById('mp-programs-list');
		if (!modalEl || !natSel || !listEl) return;

		const targetNations = ctx.isAdmin
			? ((ctx.editableNations && ctx.editableNations.length) ? ctx.editableNations : [])
			: ((ctx.ndNations && ctx.ndNations.length) ? ctx.ndNations : []);
		if (!targetNations.length) {
			window.EEMTS_UI.toast('Only National Directors can manage offered training programs.', 'warning');
			return;
		}

		natSel.innerHTML = targetNations.map((n) => `<option value="${esc(n)}">${esc(window.EEMTS_UI.nationWithFlag(n))}</option>`).join('');
		if (state.activeNation !== 'ALL_REGION' && targetNations.includes(state.activeNation)) {
			natSel.value = state.activeNation;
		}

		const renderProgCheckboxes = () => {
			const selectedNat = natSel.value;
			const currentOffered = (ctx.nationProgramsMap && ctx.nationProgramsMap[selectedNat]) || [];
			const usedPids = new Set([
				...state.workshops.filter((w) => w.nation === selectedNat).map((w) => Number(w.programId)),
				...state.implementations.filter((i) => i.nation === selectedNat).map((i) => Number(i.programId)),
			]);
			const allCatalog = state.allPrograms.length ? state.allPrograms : state.programs;

			listEl.innerHTML = allCatalog.map((p) => {
				const pid = Number(p.id);
				const isLocked = usedPids.has(pid);
				const isChecked = currentOffered.length ? (currentOffered.includes(pid) || isLocked) : true;
				return `
					<label class="d-flex align-items-center justify-content-between bg-white border rounded-3 px-3 py-2 mb-0" style="cursor:pointer;">
						<div class="d-flex align-items-center gap-2">
							<input type="checkbox" class="form-check-input mp-prog-cb mt-0" value="${pid}" ${isChecked ? 'checked' : ''} ${isLocked ? 'disabled' : ''}>
							<div>
								<div class="fw-semibold small text-dark">${esc(p.name)}</div>
								<div class="text-muted" style="font-size:0.72rem;">${esc(String(p.category || '').toUpperCase())}</div>
							</div>
						</div>
						${isLocked ? '<span class="eemts-soft-badge">Has Records (Protected)</span>' : ''}
					</label>
				`;
			}).join('');
		};

		natSel.onchange = renderProgCheckboxes;
		renderProgCheckboxes();

		const saveBtn = document.getElementById('mp-save-btn');
		saveBtn.onclick = async () => {
			const selectedIds = Array.from(listEl.querySelectorAll('.mp-prog-cb:checked')).map((cb) => Number(cb.value));
			if (!selectedIds.length) {
				window.EEMTS_UI.toast('Select at least one training program.', 'warning');
				return;
			}
			saveBtn.disabled = true;
			saveBtn.textContent = 'Saving...';
			try {
				const res = await apiFetch('/nation-programs', {
					method: 'POST',
					body: JSON.stringify({
						nation: natSel.value,
						programIds: selectedIds,
					}),
				});
				if (window.EEMTS_UI?.haptic) window.EEMTS_UI.haptic('success');
				if (res && res.context) state.context = res.context;
				if (res && Array.isArray(res.programs)) state.programs = res.programs;
				if (res && Array.isArray(res.allPrograms)) state.allPrograms = res.allPrograms;
				populateSelectors();
				window.bootstrap?.Modal.getInstance(modalEl)?.hide();
				window.EEMTS_UI.toast('Nation offered programs updated.', 'success');
				await refreshWorkspace();
			} catch (err) {
				window.EEMTS_UI.toast(err.message || 'Failed to update programs.', 'danger');
			} finally {
				saveBtn.disabled = false;
				saveBtn.textContent = 'Save Offered Programs';
			}
		};

		window.bootstrap?.Modal.getOrCreateInstance(modalEl)?.show();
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
			if (window.EEMTS_ReactOverlays.openRecord(type, code, opts)) return;
		}
		const drawerEl = document.getElementById('eemtsRecordDetailDrawer');
		const titleEl = document.getElementById('eemtsRecordDrawerTitle');
		const eyeEl = document.getElementById('eemtsRecordDrawerEyebrow');
		const bodyEl = document.getElementById('eemtsRecordDrawerBody');
		const footEl = document.getElementById('eemtsRecordDrawerFooter');
		if (!drawerEl || !bodyEl || !window.bootstrap) return;

		if (!opts.fromBack && opts.pushSpec) {
			drawerLayerStack.push({ view: 'cohort', spec: opts.pushSpec });
		} else if (!opts.fromBack && !opts.keepStack) {
			drawerLayerStack.length = 0;
		}
		syncDrawerBackButton();

		const esc = window.EEMTS_UI.escapeHtml;
		const tr = (s) => (window.EEMTS_I18N ? window.EEMTS_I18N.d(s) : s);
		const isWs = type === 'workshop';
		const row = (isWs ? state.workshops : state.implementations).find((r) => r.code === code);
		if (!row) return;

		const editableNations = (state.context && state.context.editableNations) || [];
		const isAdmin = Boolean(state.context && state.context.isAdmin);
		const myEmail = String(state.context?.email || '').toLowerCase().trim();
		const ndNations = Array.isArray(state.context?.ndNations) ? state.context.ndNations : [];
		const isContCommsOrAdmin = Boolean(state.context?.isContinentalCommsOrAdmin);
		const inEditableNation = isAdmin || editableNations.includes(row.nation);
		const isOwner = myEmail !== '' && String(row.createdByEmail || '').toLowerCase() === myEmail;
		const canEditRow = inEditableNation && Boolean(state.context?.canEnterRecords) && (isAdmin || isContCommsOrAdmin || ndNations.includes(row.nation) || isOwner);
		const hfkRow = isHfkRecord(row);
		const rowLabels = getCategoryLabels(row.programCategory || (hfkRow ? 'children' : 'adult'));

		// Resolve matching persistent Local Church ID for Tier 3 360° Church Profile linkage
		const hostName = isWs ? (row.host || '') : (row.church || '');
		const dhChurches = (window.EEMTS_DEEP_HIERARCHY && Array.isArray(window.EEMTS_DEEP_HIERARCHY.churches)) ? window.EEMTS_DEEP_HIERARCHY.churches : [];
		const matchedChurch = Number(row.churchId || 0) > 0
			? dhChurches.find((c) => Number(c.id) === Number(row.churchId)) || { id: Number(row.churchId) }
			: dhChurches.find((c) => String(c.nation_name || '').toLowerCase() === String(row.nation || '').toLowerCase() && String(c.name || '').toLowerCase() === String(hostName).toLowerCase());
		const churchProfileId = matchedChurch ? Number(matchedChurch.id) : 0;

		if (eyeEl) eyeEl.textContent = isWs ? 'TIER 3 · TRAINING WORKSHOP DETAILS' : 'TIER 3 · CHURCH IMPLEMENTATION DETAILS';
		if (titleEl) titleEl.textContent = `${row.code} — ${hostName || row.location}`;

		const metricsHtml = isWs
			? `
				<div class="col-6"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${Number(row.churches || 0).toLocaleString()}</div><div class="eemts-mini-kpi-lbl">Churches Trained</div></div></div>
				<div class="col-6"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${Number(row.participants || 0).toLocaleString()}</div><div class="eemts-mini-kpi-lbl">Trainees Equipped</div></div></div>
			`
			: `
				<div class="col-4"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${Number(row.targetChildren || 0).toLocaleString()}</div><div class="eemts-mini-kpi-lbl">Target</div></div></div>
				<div class="col-4"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${Number(row.actualEnrolled || 0).toLocaleString()}</div><div class="eemts-mini-kpi-lbl">Enrolled</div></div></div>
				<div class="col-4"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${(row.status === 'Graduated' ? Number(row.gradChildren || 0) : 0).toLocaleString()}</div><div class="eemts-mini-kpi-lbl">Graduations</div></div></div>
			`;

		const matSummaryText = isWs
			? (hfkRow
				? `TB Used: ${Number(row.tbUsed || 0)} · AB Used: ${Number(row.abUsed || 0)} · AB Impl: ${Number(row.abImpl || 0)}`
				: `National Books Given: ${Number(row.tbUsed || 0) + Number(row.abUsed || 0)} · Paid by Trainee: ${Number(row.traineePaidBooks || 0)}`)
			: (hfkRow
				? `ABs Issued: ${Number(row.abIssued || 0)} · ABs Used: ${Number(row.abUsed || 0)}`
				: (row.materialsIssuedByNational === 'Yes' || Number(row.abIssued || 0) > 0
					? `Yes — ${Number(row.abIssued || 0)} book(s) issued by National Ministry`
					: 'No (Local Church / Self-Funded)'));

		const reasonText = isWs ? (row.cancelReason || '') : (row.haltReason || '');
		const extraRowsHtml = isWs
			? `
				<div class="d-flex justify-content-between py-1 border-bottom"><span class="text-muted small">Material Language</span><strong class="small">${esc(row.language || 'English (US)')}</strong></div>
				<div class="d-flex justify-content-between py-1 ${reasonText ? 'border-bottom' : ''}"><span class="text-muted small">Materials</span><strong class="small eemts-tabular">${esc(matSummaryText)}</strong></div>
				${reasonText ? `<div class="pt-2"><div class="text-muted small mb-1">Notes / Reason</div><div class="small text-dark">${esc(reasonText)}</div></div>` : ''}
			`
			: `
				<div class="d-flex justify-content-between py-1 border-bottom"><span class="text-muted small">Current Semester</span><strong class="small">Semester ${esc(row.semester || '1')}${row.curriculumLevelName ? ' (' + esc(row.curriculumLevelName) + ')' : ''}</strong></div>
				${row.sourceWorkshopCode ? `<div class="d-flex justify-content-between py-1 border-bottom"><span class="text-muted small">Originating Workshop</span><strong class="small eemts-text-blue">${esc(row.sourceWorkshopCode)}</strong></div>` : ''}
				<div class="d-flex justify-content-between py-1 border-bottom"><span class="text-muted small">Material Language</span><strong class="small">${esc(row.language || 'English (US)')}</strong></div>
				<div class="d-flex justify-content-between py-1 border-bottom"><span class="text-muted small">Materials</span><strong class="small eemts-tabular">${esc(matSummaryText)}</strong></div>
				<div class="d-flex justify-content-between py-1 ${reasonText ? 'border-bottom' : ''}"><span class="text-muted small">Continuing Next Semester</span><strong class="small">${esc(row.continuing || '—')}</strong></div>
				${reasonText ? `<div class="pt-2"><div class="text-muted small mb-1">Halt / No-Continue Reason</div><div class="small text-dark">${esc(reasonText)}</div></div>` : ''}
			`;

		const contactHtml = !isWs && (row.coordName || row.coordPhone || row.coordEmail)
			? `
				<div class="p-3 rounded-3 mb-3 eemts-drawer-subcard">
					<div class="eemts-section-eyebrow mb-1">TEACHER / LOCAL COORDINATOR</div>
					<div class="fw-semibold text-dark">${esc(row.coordName || 'Coordinator')}</div>
					<div class="small text-muted">${esc([row.coordPhone, row.coordEmail].filter(Boolean).join(' · '))}</div>
				</div>
			`
			: '';

		bodyEl.innerHTML = `
			<div class="d-flex flex-wrap gap-2 mb-3">
				${window.EEMTS_UI.renderNationBadge(row.nation)}
				<span class="eemts-soft-badge">${esc(tr(row.programName))}</span>
				
				<span class="badge" style="background:#003595;">${esc(tr(row.status))}</span>
				<span class="eemts-soft-badge">Verification: ${esc(tr(row.approvalStatus || 'Pending Review'))}</span>
			</div>
			<div class="row g-2 mb-3">${metricsHtml}</div>
			<div class="p-3 rounded-3 mb-3 eemts-drawer-card">
				<div class="d-flex justify-content-between align-items-center py-1 border-bottom gap-2">
					<span class="text-muted small">Host Church / Org</span>
					<div class="text-end">
						<strong class="small d-block">${esc(hostName || '—')}</strong>
						${churchProfileId > 0 ? `<button type="button" class="btn btn-link btn-sm p-0 text-decoration-none fw-semibold" id="drawer-open-360-church-btn" data-church-id="${churchProfileId}" style="font-size:0.74rem;">View 360° Church Profile &rarr;</button>` : ''}
					</div>
				</div>
				<div class="d-flex justify-content-between py-1 border-bottom"><span class="text-muted small">Location</span><strong class="small">${esc(row.location || '—')}</strong></div>
				<div class="d-flex justify-content-between py-1 border-bottom"><span class="text-muted small">Start Date</span><strong class="small eemts-tabular">${esc(row.startDate || '—')}</strong></div>
				<div class="d-flex justify-content-between py-1 border-bottom"><span class="text-muted small">${isWs ? 'End Date' : 'Graduation Date'}</span><strong class="small eemts-tabular">${esc((isWs ? row.endDate : row.distDate) || '—')}</strong></div>
				${extraRowsHtml}
			</div>
			${contactHtml}
		`;

		document.getElementById('drawer-open-360-church-btn')?.addEventListener('click', () => {
			window.bootstrap?.Offcanvas.getInstance(drawerEl)?.hide();
			if (window.EEMTS_GovernanceHub && typeof window.EEMTS_GovernanceHub.openChurchProfile === 'function') {
				window.EEMTS_GovernanceHub.openChurchProfile(churchProfileId);
			}
		});

		if (footEl) {
			footEl.innerHTML = `
				<div class="d-flex align-items-center gap-2">
					<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="drawer-open-stories-btn">
						<i data-lucide="camera" class="eemts-icon-xs me-1"></i> Stories (${Number(row.storyCount || 0)})
					</button>
					<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="drawer-share-record-btn" title="Share Record">
						<i data-lucide="share-2" class="eemts-icon-xs"></i>
					</button>
				</div>
				${canEditRow ? `<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="drawer-edit-record-btn"><i data-lucide="pencil" class="eemts-icon-xs me-1"></i> Edit Record</button>` : ''}
			`;
			document.getElementById('drawer-share-record-btn')?.addEventListener('click', () => {
				window.EEMTS_UI.shareContent({
					title: `${row.code} — ${hostName || row.location}`,
					text: `${row.programName} (${row.nation}) · ${row.status}`,
					url: window.location.href,
				});
			});
			document.getElementById('drawer-open-stories-btn')?.addEventListener('click', () => {
				window.bootstrap?.Offcanvas.getInstance(drawerEl)?.hide();
				const progCfg = (state.programs.find((p) => Number(p.id) === Number(row.programId)) || {}).story_collection_config || {};
				window.EEMTS_Stories.openStoryManager(
					type,
					row.code,
					(t, c) => apiFetch(`/stories/${t}/${encodeURIComponent(c)}`),
					(mediaId) => apiFetch(`/stories/media/${mediaId}`, { method: 'DELETE' }),
					async (t, c, bundles) => {
						await apiFetch(`/stories/${t}/${encodeURIComponent(c)}`, { method: 'POST', body: JSON.stringify({ stories: bundles }) });
					},
					() => refreshWorkspace(),
					progCfg,
					canEditRow
				);
			});
			document.getElementById('drawer-edit-record-btn')?.addEventListener('click', () => {
				window.bootstrap?.Offcanvas.getInstance(drawerEl)?.hide();
				if (isWs) {
					window.EEMTS_Modals.openWorkshopModal(row, row.programId, row.nation);
				} else {
					window.EEMTS_Modals.openImplementationModal(row, row.programId, row.nation);
				}
			});
		}

		bindDrawerTouchDismiss(drawerEl);
		animateDrawerBodyTransition(bodyEl, opts.fromBack ? 'back' : 'forward');
		if (window.lucide && window.lucide.createIcons) window.lucide.createIcons({ root: drawerEl });
		window.bootstrap?.Offcanvas.getOrCreateInstance(drawerEl)?.show();
	}

	window.EEMTS_Drilldown = (() => {
		function open(spec, opts = {}) {
			if (!opts.fromBack && window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openDrilldown === 'function') {
				if (window.EEMTS_ReactOverlays.openDrilldown(spec)) return;
			}
			const drawerEl = document.getElementById('eemtsRecordDetailDrawer');
			const titleEl = document.getElementById('eemtsRecordDrawerTitle');
			const eyeEl = document.getElementById('eemtsRecordDrawerEyebrow');
			const bodyEl = document.getElementById('eemtsRecordDrawerBody');
			const footEl = document.getElementById('eemtsRecordDrawerFooter');
			if (!drawerEl || !bodyEl || !window.bootstrap || !spec) return;

			if (!opts.fromBack) {
				drawerLayerStack.length = 0;
			}
			syncDrawerBackButton();

			const esc = window.EEMTS_UI.escapeHtml;
			const wsTimed = filterByTimeframe(state.workshops, 'startDate', 'endDate');
			const implTimed = filterByTimeframe(state.implementations, 'startDate', 'distDate');
			const activeWs = wsTimed.filter((w) => w.status !== 'Cancelled');
			const completedWs = activeWs.filter((w) => w.status === 'Completed');
			const labels = getCategoryLabels();

			const renderRecordRowCard = (recType, r, extraSub = '', actionBadge = '') => {
				const isW = recType === 'workshop';
				const primaryTitle = isW ? (r.host || r.location || r.code) : (r.church || r.location || r.code);
				const dtLabel = isW ? (r.startDate || '—') : (`Sem ${r.semester || '1'} · ${r.startDate || '—'}`);
				return `
					<div class="p-3 rounded-3 eemts-drawer-subcard d-flex justify-content-between align-items-center gap-2 eemts-dd-rec-item" data-dd-rec-type="${recType}" data-dd-rec-code="${esc(r.code)}" role="button" tabindex="0">
						<div class="min-w-0">
							<div class="d-flex align-items-center gap-2 mb-1">
								<span class="fw-bold small eemts-text-blue eemts-tabular">${esc(r.code)}</span>
								<span class="small fw-semibold text-dark text-truncate">${esc(primaryTitle)}</span>
							</div>
							<div class="text-muted text-truncate" style="font-size:0.73rem;">${esc(r.nation)} &middot; ${esc(r.programName)} &middot; ${esc(dtLabel)}${extraSub ? ' &middot; ' + esc(extraSub) : ''}</div>
						</div>
						<div class="d-flex align-items-center gap-2 flex-shrink-0">
							${actionBadge || `<span class="eemts-soft-badge">${esc(r.status)}</span>`}
							<i data-lucide="chevron-right" class="eemts-icon-xs text-muted"></i>
						</div>
					</div>
				`;
			};

			const bindDrawerListClicks = () => {
				bodyEl.querySelectorAll('[data-dd-rec-code]').forEach((el) => {
					el.addEventListener('click', () => {
						openRecordDetailDrawer(
							el.getAttribute('data-dd-rec-type'),
							el.getAttribute('data-dd-rec-code'),
							{ pushSpec: spec }
						);
					});
				});
			};

			if (spec.kind === 'kpi') {
				const k = spec.kpiKey || 'ws';
				const byProg = {};
				if (k === 'ws' || k === 'ldr' || k === 'chr') {
					const srcList = k === 'ws' ? activeWs : completedWs;
					srcList.forEach((w) => {
						const pn = w.programName || 'EE Training';
						if (!byProg[pn]) byProg[pn] = { count: 0, metric: 0 };
						byProg[pn].count += 1;
						byProg[pn].metric += k === 'ws' ? 1 : (k === 'ldr' ? (Number(w.participants) || 0) : (Number(w.churches) || 0));
					});
				} else {
					implTimed.forEach((im) => {
						if (im.status === 'Halted') return;
						const pn = im.programName || 'EE Training';
						if (!byProg[pn]) byProg[pn] = { count: 0, metric: 0 };
						byProg[pn].count += 1;
						byProg[pn].metric += im.status === 'Graduated' ? (Number(im.gradChildren) || 0) : (im.status === 'Currently Ongoing' ? (Number(im.targetChildren) || 0) : 0);
					});
				}
				const titles = {
					ws: 'Active & Completed Workshops',
					ldr: `${labels.participant_term} Equipped`,
					chr: 'Local Churches Mobilized',
					rch: labels.reached_label,
				};
				if (eyeEl) eyeEl.textContent = 'TIER 2 · KPI BREAKDOWN';
				if (titleEl) titleEl.textContent = titles[k] || 'KPI Breakdown';

				const progEntries = Object.entries(byProg).sort((a, b) => b[1].metric - a[1].metric);
				const recentList = (k === 'ws' || k === 'ldr' || k === 'chr')
					? activeWs.slice(0, 8).map((w) => renderRecordRowCard('workshop', w, `${Number(w.participants || 0)} trainees`)).join('')
					: implTimed.filter((i) => i.status !== 'Halted').slice(0, 8).map((im) => renderRecordRowCard('implementation', im)).join('');

				bodyEl.innerHTML = `
					<div class="eemts-section-eyebrow mb-2">BREAKDOWN BY TRAINING PROGRAM</div>
					<div class="d-flex flex-column gap-2 mb-4">
						${progEntries.length ? progEntries.map(([pn, stObj]) => `
							<div class="p-3 rounded-3 eemts-drawer-subcard d-flex justify-content-between align-items-center">
								<div>
									<div class="fw-semibold small text-dark">${esc(pn)}</div>
									<div class="text-muted" style="font-size:0.72rem;">${stObj.count.toLocaleString()} record(s) in active window</div>
								</div>
								<span class="fw-bold eemts-text-blue eemts-tabular">${stObj.metric.toLocaleString()}</span>
							</div>
						`).join('') : '<div class="small text-muted">No records in selected filter window.</div>'}
					</div>
					<div class="eemts-section-eyebrow mb-2">RECENT RECORDS (CLICK TO INSPECT TIER 3)</div>
					<div class="d-flex flex-column gap-2">${recentList || '<div class="small text-muted">No matching records.</div>'}</div>
				`;
				bindDrawerListClicks();

				if (footEl) {
					const targetTabId = (k === 'ws' || k === 'ldr') ? 'tab-btn-workshops' : 'tab-btn-implementations';
					footEl.innerHTML = `
						<span class="small text-muted">4-Tier Drill-Down</span>
						<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="dd-jump-full-tab">Open Full Table &rarr;</button>
					`;
					document.getElementById('dd-jump-full-tab')?.addEventListener('click', () => {
						window.bootstrap?.Offcanvas.getInstance(drawerEl)?.hide();
						const tBtn = document.getElementById(targetTabId);
						if (tBtn) window.bootstrap?.Tab.getOrCreateInstance(tBtn)?.show();
					});
				}
			} else if (spec.kind === 'health') {
				const m = spec.metric || 'activation';
				if (m === 'activation') {
					if (eyeEl) eyeEl.textContent = 'TIER 2 · CHURCH ACTIVATION DIAGNOSTIC';
					if (titleEl) titleEl.textContent = 'Church Activation Funnel';
					const dh = window.EEMTS_DEEP_HIERARCHY || {};
					const awaiting = Array.isArray(dh.awaitingLaunchChurches) ? dh.awaitingLaunchChurches : [];
					const activeImpls = implTimed.filter((i) => i.status !== 'Halted');
					bodyEl.innerHTML = `
						<div class="p-3 rounded-3 mb-3 eemts-drawer-subcard">
							<div class="fw-bold small text-dark mb-1">Trained Churches Awaiting Class Launch (${awaiting.length})</div>
							<div class="small text-muted">Churches represented at a completed workshop that have not yet started an implementation semester.</div>
						</div>
						<div class="d-flex flex-column gap-2 mb-4">
							${awaiting.length ? awaiting.slice(0, 12).map((ch) => `
								<div class="p-3 rounded-3 eemts-drawer-subcard d-flex justify-content-between align-items-center gap-2">
									<div>
										<div class="fw-semibold small text-dark">${esc(ch.name)}</div>
										<div class="text-muted" style="font-size:0.72rem;">${esc(ch.nation_name || '')}${ch.city_town ? ' · ' + esc(ch.city_town) : ''}${ch.source_workshop_code ? ' · Trained via ' + esc(ch.source_workshop_code) : ''}</div>
									</div>
									<button type="button" class="btn btn-sm eemts-btn-green fw-semibold py-1 px-2 dd-launch-church-btn" data-launch-church="${esc(ch.name)}" data-launch-nation="${esc(ch.nation_name || '')}" data-launch-city="${esc(ch.city_town || '')}">+ Launch</button>
								</div>
							`).join('') : '<div class="small text-muted">All tracked churches have launched implementations!</div>'}
						</div>
						<div class="eemts-section-eyebrow mb-2">ACTIVE CHURCH IMPLEMENTATIONS (${activeImpls.length})</div>
						<div class="d-flex flex-column gap-2">
							${activeImpls.slice(0, 10).map((im) => renderRecordRowCard('implementation', im)).join('') || '<div class="small text-muted">No active implementations yet.</div>'}
						</div>
					`;
					bodyEl.querySelectorAll('.dd-launch-church-btn').forEach((lBtn) => {
						lBtn.addEventListener('click', () => {
							window.bootstrap?.Offcanvas.getInstance(drawerEl)?.hide();
							window.EEMTS_Modals.openImplementationModal(null, state.activeProgramId, lBtn.getAttribute('data-launch-nation') || state.activeNation);
							setTimeout(() => {
								const cInp = document.getElementById('impl-church');
								const lInp = document.getElementById('impl-location');
								if (cInp) cInp.value = lBtn.getAttribute('data-launch-church') || '';
								if (lInp && lBtn.getAttribute('data-launch-city')) lInp.value = lBtn.getAttribute('data-launch-city');
							}, 120);
						});
					});
					bindDrawerListClicks();
				} else if (m === 'discipleship') {
					if (eyeEl) eyeEl.textContent = 'TIER 2 · DISCIPLESHIP & GRADUATION DIAGNOSTIC';
					if (titleEl) titleEl.textContent = `${labels.participant_term} Discipleship Cohorts`;
					const today = new Date().toISOString().slice(0, 10);
					const overdueOngoing = implTimed.filter((i) => i.status === 'Currently Ongoing' && i.distDate && i.distDate < today);
					const gradClasses = implTimed.filter((i) => i.status === 'Graduated');
					bodyEl.innerHTML = `
						${overdueOngoing.length ? `
							<div class="eemts-section-eyebrow mb-2 text-danger">OVERDUE FOR GRADUATION (${overdueOngoing.length})</div>
							<div class="d-flex flex-column gap-2 mb-4">
								${overdueOngoing.slice(0, 10).map((im) => renderRecordRowCard('implementation', im, `Due ${im.distDate}`, '<span class="eemts-badge-red">Due Graduation</span>')).join('')}
							</div>
						` : ''}
						<div class="eemts-section-eyebrow mb-2">GRADUATED SEMESTERS (${gradClasses.length})</div>
						<div class="d-flex flex-column gap-2">
							${gradClasses.slice(0, 12).map((im) => {
								const base = Number(im.actualEnrolled || im.targetChildren || 0);
								const rate = base > 0 ? Math.round((Number(im.gradChildren || 0) / base) * 100) : 100;
								return renderRecordRowCard('implementation', im, `${im.gradChildren}/${base} (${rate}%)`, `<span class="eemts-badge-green-soft">${rate}% Grad.</span>`);
							}).join('') || '<div class="small text-muted">No graduated classes in selected period.</div>'}
						</div>
					`;
					bindDrawerListClicks();
				} else if (m === 'retention') {
					if (eyeEl) eyeEl.textContent = 'TIER 2 · CHURCH RETENTION DIAGNOSTIC';
					if (titleEl) titleEl.textContent = 'Semester-to-Semester Retention';
					const contYes = implTimed.filter((i) => i.status === 'Graduated' && i.continuing === 'Yes');
					const stopped = implTimed.filter((i) => i.status === 'Halted' || i.continuing === 'No');
					bodyEl.innerHTML = `
						<div class="eemts-section-eyebrow mb-2">HALTED OR NON-CONTINUING CLASSES (${stopped.length})</div>
						<div class="d-flex flex-column gap-2 mb-4">
							${stopped.slice(0, 12).map((im) => renderRecordRowCard('implementation', im, im.haltReason || 'No reason logged', `<span class="eemts-badge-red">${esc(im.status)}</span>`)).join('') || '<div class="small text-muted">No halted or non-continuing classes!</div>'}
						</div>
						<div class="eemts-section-eyebrow mb-2">CONTINUING TO NEXT SEMESTER (${contYes.length})</div>
						<div class="d-flex flex-column gap-2">
							${contYes.slice(0, 10).map((im) => renderRecordRowCard('implementation', im, 'Continuing: Yes', '<span class="eemts-badge-green-soft">Continuing</span>')).join('') || '<div class="small text-muted">No continuing classes logged yet.</div>'}
						</div>
					`;
					bindDrawerListClicks();
				} else {
					if (eyeEl) eyeEl.textContent = 'TIER 2 · SPIRITUAL MULTIPLICATION';
					if (titleEl) titleEl.textContent = 'Leader Multiplier & 2 Tim 2:2 Chains';
					const topGrad = [...implTimed.filter((i) => i.status === 'Graduated')].sort((a, b) => (Number(b.gradChildren) || 0) - (Number(a.gradChildren) || 0)).slice(0, 12);
					bodyEl.innerHTML = `
						<div class="eemts-section-eyebrow mb-2">TOP MULTIPLYING CLASSES</div>
						<div class="d-flex flex-column gap-2">
							${topGrad.map((im) => renderRecordRowCard('implementation', im, `${Number(im.gradChildren || 0).toLocaleString()} graduated`)).join('') || '<div class="small text-muted">No graduated classes in this filter window.</div>'}
						</div>
					`;
					bindDrawerListClicks();
				}
				if (footEl) {
					footEl.innerHTML = `
						<span class="small text-muted">Click any row for Tier 3 Inspection</span>
						<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" data-bs-dismiss="offcanvas">Close</button>
					`;
				}
			} else if (spec.kind === 'chart-status') {
				const targetStatus = spec.status || 'Currently Ongoing';
				const matching = implTimed.filter((i) => i.status === targetStatus);
				if (eyeEl) eyeEl.textContent = 'TIER 2 · LIFECYCLE COHORT';
				if (titleEl) titleEl.textContent = `${targetStatus} Implementations (${matching.length})`;
				bodyEl.innerHTML = `
					<div class="d-flex flex-column gap-2">
						${matching.slice(0, 20).map((im) => renderRecordRowCard('implementation', im)).join('') || '<div class="small text-muted">No classes with this status.</div>'}
					</div>
				`;
				bindDrawerListClicks();
				if (footEl) {
					footEl.innerHTML = `
						<span class="small text-muted">Filtered from Lifecycle Chart</span>
						<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="dd-chart-status-tab">Open Implementations Tab &rarr;</button>
					`;
					document.getElementById('dd-chart-status-tab')?.addEventListener('click', () => {
						window.bootstrap?.Offcanvas.getInstance(drawerEl)?.hide();
						const stSel = document.getElementById('impl-status-filter');
						if (stSel) stSel.value = targetStatus;
						const tBtn = document.getElementById('tab-btn-implementations');
						if (tBtn) window.bootstrap?.Tab.getOrCreateInstance(tBtn)?.show();
						renderCurrentViews();
					});
				}
			} else if (spec.kind === 'chart-month') {
				const mIdx = Number(spec.monthIdx ?? 0);
				const mLbl = spec.monthLabel || 'Month';
				const mWs = completedWs.filter((w) => w.startDate && new Date(w.startDate).getMonth() === mIdx);
				const mImpl = implTimed.filter((i) => (i.distDate || i.startDate) && new Date(i.distDate || i.startDate).getMonth() === mIdx && i.status !== 'Halted');
				if (eyeEl) eyeEl.textContent = 'TIER 2 · MONTHLY MOBILIZATION';
				if (titleEl) titleEl.textContent = `${mLbl} Activity (${mWs.length} WS · ${mImpl.length} Classes)`;
				bodyEl.innerHTML = `
					<div class="eemts-section-eyebrow mb-2">COMPLETED WORKSHOPS IN ${esc(mLbl.toUpperCase())} (${mWs.length})</div>
					<div class="d-flex flex-column gap-2 mb-4">
						${mWs.slice(0, 12).map((w) => renderRecordRowCard('workshop', w, `${w.churches} churches`)).join('') || '<div class="small text-muted">No completed workshops in this month.</div>'}
					</div>
					<div class="eemts-section-eyebrow mb-2">IMPLEMENTATIONS IN ${esc(mLbl.toUpperCase())} (${mImpl.length})</div>
					<div class="d-flex flex-column gap-2">
						${mImpl.slice(0, 12).map((im) => renderRecordRowCard('implementation', im)).join('') || '<div class="small text-muted">No implementations in this month.</div>'}
					</div>
				`;
				bindDrawerListClicks();
				if (footEl) {
					footEl.innerHTML = `<span class="small text-muted">Click any item to inspect</span><button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" data-bs-dismiss="offcanvas">Close</button>`;
				}
			} else if (spec.kind === 'chart-contributor') {
				const lbl = String(spec.label || '');
				const byProg = Boolean(spec.byProgram);
				const matchWs = completedWs.filter((w) => (byProg ? w.programName : w.nation) === lbl);
				const matchImpl = implTimed.filter((i) => (byProg ? i.programName : i.nation) === lbl && i.status !== 'Halted');
				if (eyeEl) eyeEl.textContent = byProg ? 'TIER 2 · PROGRAM SNAPSHOT' : 'TIER 2 · NATION SNAPSHOT';
				if (titleEl) titleEl.textContent = `${lbl} (${Number(spec.value || 0).toLocaleString()} Impact)`;
				bodyEl.innerHTML = `
					<div class="row g-2 mb-3">
						<div class="col-6"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${matchWs.length}</div><div class="eemts-mini-kpi-lbl">Completed WS</div></div></div>
						<div class="col-6"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${matchImpl.length}</div><div class="eemts-mini-kpi-lbl">Active Classes</div></div></div>
					</div>
					<div class="eemts-section-eyebrow mb-2">RECENT ACTIVITY</div>
					<div class="d-flex flex-column gap-2">
						${matchWs.slice(0, 6).map((w) => renderRecordRowCard('workshop', w)).join('')}
						${matchImpl.slice(0, 6).map((im) => renderRecordRowCard('implementation', im)).join('')}
					</div>
				`;
				bindDrawerListClicks();
				if (footEl) {
					footEl.innerHTML = `
						<span class="small text-muted">Contributor Drill-Down</span>
						<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="dd-apply-contributor-scope">${byProg ? 'Filter to Program' : 'Open Nation Dashboard'} &rarr;</button>
					`;
					document.getElementById('dd-apply-contributor-scope')?.addEventListener('click', () => {
						window.bootstrap?.Offcanvas.getInstance(drawerEl)?.hide();
						if (byProg) {
							const pObj = (state.programs || []).find((p) => p.name === lbl);
							const pSel = document.getElementById('filter-program');
							if (pObj && pSel) {
								pSel.value = String(pObj.id);
								pSel.dispatchEvent(new Event('change'));
							}
						} else {
							drilldownToNation(lbl);
						}
					});
				}
			} else if (spec.kind === 'strategic-plan-prog') {
				const pid = Number(spec.programId || 0);
				const spProg = (state.strategicPlan && Array.isArray(state.strategicPlan.byProgram))
					? state.strategicPlan.byProgram.find((p) => Number(p.programId) === pid)
					: null;
				const pObj = (state.programs || []).find((p) => Number(p.id) === pid) || {};
				const pName = spProg ? spProg.programName : (pObj.name || 'Training Program');
				const progWs = wsTimed.filter((w) => Number(w.programId) === pid && w.status !== 'Cancelled');
				const invRow = (state.inventory && Array.isArray(state.inventory.byProgram))
					? state.inventory.byProgram.find((iv) => Number(iv.programId) === pid)
					: null;

				if (eyeEl) eyeEl.textContent = 'TIER 2 · STRATEGIC PLAN & SUPPLY';
				if (titleEl) titleEl.textContent = pName;
				bodyEl.innerHTML = `
					<div class="row g-2 mb-3">
						<div class="col-4"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${spProg ? spProg.completed : 0} / ${spProg ? spProg.target : 0}</div><div class="eemts-mini-kpi-lbl">Annual Events</div></div></div>
						<div class="col-4"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${invRow ? Number(invRow.currPrimary ?? invRow.currentPrimary ?? 0).toLocaleString() : '—'}</div><div class="eemts-mini-kpi-lbl">TB In Stock</div></div></div>
						<div class="col-4"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">${invRow ? Number(invRow.currSecondary ?? invRow.currentSecondary ?? 0).toLocaleString() : '—'}</div><div class="eemts-mini-kpi-lbl">AB In Stock</div></div></div>
					</div>
					<div class="eemts-section-eyebrow mb-2">SCHEDULED &amp; COMPLETED WORKSHOPS (${progWs.length})</div>
					<div class="d-flex flex-column gap-2">
						${progWs.slice(0, 12).map((w) => renderRecordRowCard('workshop', w)).join('') || '<div class="small text-muted">No workshops scheduled for this program yet.</div>'}
					</div>
				`;
				bindDrawerListClicks();
				if (footEl) {
					footEl.innerHTML = `
						<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="dd-sp-filter-btn">Filter Dashboard</button>
						<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="dd-sp-add-ws-btn">+ Schedule Workshop</button>
					`;
					document.getElementById('dd-sp-filter-btn')?.addEventListener('click', () => {
						window.bootstrap?.Offcanvas.getInstance(drawerEl)?.hide();
						const pSel = document.getElementById('filter-program');
						if (pSel) { pSel.value = String(pid); pSel.dispatchEvent(new Event('change')); }
					});
					document.getElementById('dd-sp-add-ws-btn')?.addEventListener('click', () => {
						window.bootstrap?.Offcanvas.getInstance(drawerEl)?.hide();
						window.EEMTS_Modals.openWorkshopModal(null, pid, state.activeNation);
					});
				}
			} else if (spec.kind === 'story-tracker') {
				const isW = spec.recordType !== 'implementation';
				const doneList = isW ? completedWs : implTimed.filter((i) => i.status === 'Graduated');
				const missing = doneList.filter((r) => Number(r.storyCount || 0) === 0);
				const covered = doneList.filter((r) => Number(r.storyCount || 0) > 0);
				if (eyeEl) eyeEl.textContent = 'TIER 2 · FIELD STORY COVERAGE';
				if (titleEl) titleEl.textContent = isW ? 'Workshop Stories & Missing Queue' : 'Implementation Stories & Missing Queue';
				bodyEl.innerHTML = `
					<div class="eemts-section-eyebrow mb-2 text-danger">AWAITING STORY SUBMISSION (${missing.length})</div>
					<div class="d-flex flex-column gap-2 mb-4">
						${missing.slice(0, 10).map((r) => renderRecordRowCard(isW ? 'workshop' : 'implementation', r, 'Missing Story', '<span class="eemts-badge-red">+ Add Story</span>')).join('') || '<div class="small text-muted">100% of completed events have stories!</div>'}
					</div>
					<div class="eemts-section-eyebrow mb-2">SUBMITTED STORIES (${covered.length})</div>
					<div class="d-flex flex-column gap-2">
						${covered.slice(0, 10).map((r) => renderRecordRowCard(isW ? 'workshop' : 'implementation', r, `${r.storyCount} story(ies)`, `<span class="eemts-badge-green-soft">Stories (${r.storyCount})</span>`)).join('') || '<div class="small text-muted">No stories submitted yet.</div>'}
					</div>
				`;
				bindDrawerListClicks();
				if (footEl) {
					footEl.innerHTML = `<span class="small text-muted">Click any event to view or add stories</span><button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" data-bs-dismiss="offcanvas">Close</button>`;
				}
			}

			bindDrawerTouchDismiss(drawerEl);
			animateDrawerBodyTransition(bodyEl, opts.fromBack ? 'back' : 'forward');
			if (window.lucide && window.lucide.createIcons) window.lucide.createIcons({ root: drawerEl });
			window.bootstrap?.Offcanvas.getOrCreateInstance(drawerEl)?.show();
		}

		return { open };
	})();
	window.EEMTS_OpenRecordDrawer = openRecordDetailDrawer;

	function bindRowEvents() {
		document.querySelectorAll('.eemts-inspectable-row').forEach((trEl) => {
			// React rows open the drawer themselves, and a row that is not re-rendered must not
			// collect one more listener on every refresh (each one opened the drawer again).
			if (trEl.closest('[data-eemts-react-root]') || trEl.dataset.eemtsRowBound === '1') return;
			trEl.dataset.eemtsRowBound = '1';
			trEl.addEventListener('click', (ev) => {
				if (ev.target.closest('button, select, input, a, label')) return;
				openRecordDetailDrawer(trEl.getAttribute('data-inspect-type'), trEl.getAttribute('data-inspect-code'));
			});
		});

		document.querySelectorAll('[data-clear-ws-filters]').forEach((btn) => {
			btn.addEventListener('click', () => {
				const s = document.getElementById('ws-search');
				const stSel = document.getElementById('ws-status-filter');
				if (s) s.value = '';
				if (stSel) stSel.value = 'ALL';
				state.wsAlertFilter = 'ALL';
				state.wsPage = 1;
				renderCurrentViews();
			});
		});

		document.querySelectorAll('[data-clear-impl-filters]').forEach((btn) => {
			btn.addEventListener('click', () => {
				const s = document.getElementById('impl-search');
				const stSel = document.getElementById('impl-status-filter');
				if (s) s.value = '';
				if (stSel) stSel.value = 'ALL';
				state.implAlertFilter = 'ALL';
				state.implPage = 1;
				renderCurrentViews();
			});
		});

		document.querySelectorAll('.btn-quick-status').forEach((btn) => {
			btn.addEventListener('click', async () => {
				btn.disabled = true;
				try {
					await quickStatusAction(btn.getAttribute('data-type'), btn.getAttribute('data-code'), btn.getAttribute('data-next-status'));
				} finally {
					btn.disabled = false;
				}
			});
		});

		document.querySelectorAll('.btn-edit-ws').forEach((btn) => {
			btn.addEventListener('click', () => editWorkshopAction(btn.getAttribute('data-code')));
		});

		document.querySelectorAll('.btn-edit-impl').forEach((btn) => {
			btn.addEventListener('click', () => editImplementationAction(btn.getAttribute('data-code')));
		});

		document.querySelectorAll('.btn-open-stories').forEach((btn) => {
			btn.addEventListener('click', () => openStoriesAction(btn.getAttribute('data-type'), btn.getAttribute('data-code'), btn.getAttribute('data-prog-id')));
		});

		document.querySelectorAll('.btn-del-row').forEach((btn) => {
			btn.addEventListener('click', () => deleteRowAction(btn.getAttribute('data-type'), btn.getAttribute('data-code'), btn.getAttribute('data-has-story') === '1'));
		});

		document.querySelectorAll('.btn-req-del-row').forEach((btn) => {
			btn.addEventListener('click', () => requestDeleteAction(btn.getAttribute('data-type'), btn.getAttribute('data-code')));
		});

		document.querySelectorAll('.btn-rej-del-row').forEach((btn) => {
			btn.addEventListener('click', () => rejectDeleteAction(btn.getAttribute('data-type'), btn.getAttribute('data-code')));
		});

		document.querySelectorAll('.row-approval-sel').forEach((sel) => {
			sel.addEventListener('change', () => setApprovalAction(sel.getAttribute('data-type'), sel.getAttribute('data-code'), sel.value));
		});

		document.querySelectorAll('.ws-archive-cb, .impl-archive-cb').forEach((cb) => {
			cb.addEventListener('change', (e) => {
				e.stopPropagation();
				setArchivedAction(cb.classList.contains('ws-archive-cb') ? 'ws' : 'impl', cb.getAttribute('data-code'), cb.checked);
			});
		});
	}

	// Record row actions, shared by the legacy tables (bindRowEvents) and React screens (window.EEMTS_Legacy.actions).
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
		if (!window.__eemtsNotifLiveBound) {
			window.__eemtsNotifLiveBound = true;
			document.getElementById('eemts-notif-btn')?.addEventListener('click', () => {
				if (state.context) loadNotifications();
			});
			setInterval(() => {
				if (state.context && document.visibilityState === 'visible' && navigator.onLine) {
					loadNotifications();
				}
			}, 30000);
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
		const syncCmdClearBtn = (val) => {
			const clrBtn = document.getElementById('eemts-cmd-search-clear');
			if (clrBtn) clrBtn.style.display = String(val || '').length > 0 ? 'inline-flex' : 'none';
		};

		const openCommandSearch = () => {
			if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openCommandSearch === 'function') {
				if (window.EEMTS_ReactOverlays.openCommandSearch()) return;
			}
			const modalEl = document.getElementById('eemtsCommandSearchModal');
			const inp = document.getElementById('eemts-cmd-search-input');
			if (!modalEl || !window.bootstrap) return;
			window.bootstrap?.Modal.getOrCreateInstance(modalEl)?.show();
			setTimeout(() => { if (inp) { inp.value = ''; syncCmdClearBtn(''); inp.focus(); renderCommandResults(''); } }, 120);
		};

		const renderCommandResults = (qRaw) => {
			const host = document.getElementById('eemts-cmd-search-results');
			if (!host) return;
			const q = String(qRaw || '').trim().toLowerCase();
			const esc = window.EEMTS_UI.escapeHtml;
			const items = [];

			const cmap = (state.context && state.context.continentMap) || {};
			Object.keys(cmap).forEach((cName) => {
				if (!q || cName.toLowerCase().includes(q)) {
					items.push({ kind: 'Continent', title: cName, sub: 'Continental Ministry', act: 'scope', scopeType: 'continent', scopeKey: cName });
				}
				Object.keys(cmap[cName] || {}).forEach((rName) => {
					if (!q || rName.toLowerCase().includes(q)) {
						items.push({ kind: 'Region', title: rName, sub: cName, act: 'scope', scopeType: 'region', scopeKey: rName });
					}
					(cmap[cName][rName] || []).forEach((nName) => {
						if (!q || nName.toLowerCase().includes(q)) {
							items.push({ kind: 'Nation', title: window.EEMTS_UI.nationWithFlag(nName), sub: `${rName} · ${cName}`, act: 'scope', scopeType: 'nation', scopeKey: nName });
						}
					});
				});
			});

			(state.programs || []).forEach((p) => {
				if (!q || `${p.name} ${p.code_prefix || ''}`.toLowerCase().includes(q)) {
					items.push({ kind: 'Program', title: p.name, sub: `${p.category.toUpperCase()} Training Program`, act: 'program', progId: Number(p.id) });
				}
			});

			if (q.length >= 2) {
				(state.workshops || []).slice(0, 60).forEach((w) => {
					if (`${w.code} ${w.host} ${w.location} ${w.nation}`.toLowerCase().includes(q)) {
						items.push({ kind: 'Workshop', title: `${w.code} — ${w.host || w.location}`, sub: `${w.nation} · ${w.programName} (${w.status})`, act: 'workshop', code: w.code });
					}
				});
				(state.implementations || []).slice(0, 60).forEach((im) => {
					if (`${im.code} ${im.church} ${im.location} ${im.nation}`.toLowerCase().includes(q)) {
						items.push({ kind: 'Implementation', title: `${im.code} — ${im.church}`, sub: `${im.nation} · ${im.programName} (${im.status})`, act: 'implementation', code: im.code });
					}
				});
			}

			const quickActions = [
				{ kind: 'Quick Action', title: 'Toggle Low-Data Mode (Save Bandwidth)', sub: 'Defer heavy photos & videos until tapped', act: 'toggle-low-data' },
				{ kind: 'Quick Action', title: 'Switch Dark / Light Theme', sub: 'Toggle portal surface appearance', act: 'toggle-theme' },
				{ kind: 'Quick Action', title: 'Open Ministry Calendar', sub: 'View Month, Week & Agenda schedule', act: 'calendar' },
			];
			quickActions.forEach((qa) => {
				if (!q || `${qa.title} ${qa.sub}`.toLowerCase().includes(q)) {
					items.push(qa);
				}
			});

			const top = items.slice(0, 14);
			if (!top.length) {
				host.innerHTML = '<div class="p-4 text-center text-muted small" role="presentation">No matching nations, regions, records, or programs.</div>';
				setCmdActive([], -1, 'No matching nations, regions, records, or programs.');
				return;
			}
			host.innerHTML = top.map((it, i) => `
				<button type="button" class="eemts-cmd-item${i === 0 ? ' is-focused' : ''}"
					id="eemts-cmd-opt-${i}" role="option" tabindex="-1" aria-selected="${i === 0 ? 'true' : 'false'}"
					data-cmd-act="${esc(it.act)}"
					data-scope-type="${esc(it.scopeType || '')}"
					data-scope-key="${esc(it.scopeKey || '')}"
					data-prog-id="${Number(it.progId || 0)}"
					data-code="${esc(it.code || '')}">
					<div>
						<div class="fw-semibold text-dark small">${esc(it.title)}</div>
						<div class="text-muted" style="font-size:0.74rem;">${esc(it.sub)}</div>
					</div>
					<span class="eemts-soft-badge">${esc(it.kind)}</span>
				</button>
			`).join('');
			setCmdActive(Array.from(host.querySelectorAll('.eemts-cmd-item')), 0, top.length === 1 ? '1 result. Use the arrow keys to choose, Enter to open.' : top.length + ' results. Use the arrow keys to choose, Enter to open.');
		};

		// Screen readers follow the highlighted result through aria-activedescendant on the search field.
		function setCmdActive(rows, idx, announce) {
			const inp = document.getElementById('eemts-cmd-search-input');
			rows.forEach((r, i) => {
				const on = i === idx;
				r.classList.toggle('is-focused', on);
				r.setAttribute('aria-selected', on ? 'true' : 'false');
			});
			if (inp) {
				inp.setAttribute('aria-expanded', rows.length ? 'true' : 'false');
				if (idx >= 0 && rows[idx]) inp.setAttribute('aria-activedescendant', rows[idx].id);
				else inp.removeAttribute('aria-activedescendant');
			}
			if (idx >= 0 && rows[idx] && typeof rows[idx].scrollIntoView === 'function') rows[idx].scrollIntoView({ block: 'nearest' });
			if (announce !== undefined) {
				const status = document.getElementById('eemts-cmd-search-status');
				if (status) status.textContent = announce;
			}
		}

		document.getElementById('eemts-cmd-search-btn')?.addEventListener('click', openCommandSearch);
		document.addEventListener('keydown', (e) => {
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
				e.preventDefault();
				openCommandSearch();
			}
		});

		const cmdInp = document.getElementById('eemts-cmd-search-input');
		const cmdHost = document.getElementById('eemts-cmd-search-results');
		if (cmdInp && cmdHost) {
			cmdInp.addEventListener('input', () => { syncCmdClearBtn(cmdInp.value); renderCommandResults(cmdInp.value); });
			document.getElementById('eemts-cmd-search-clear')?.addEventListener('click', () => {
				cmdInp.value = '';
				syncCmdClearBtn('');
				renderCommandResults('');
				cmdInp.focus();
			});
			cmdInp.addEventListener('keydown', (e) => {
				const rows = Array.from(cmdHost.querySelectorAll('.eemts-cmd-item'));
				if (!rows.length) return;
				const curIdx = rows.findIndex((r) => r.classList.contains('is-focused'));
				if (e.key === 'ArrowDown') {
					e.preventDefault();
					setCmdActive(rows, (curIdx + 1) % rows.length);
				} else if (e.key === 'ArrowUp') {
					e.preventDefault();
					setCmdActive(rows, (curIdx - 1 + rows.length) % rows.length);
				} else if (e.key === 'Enter') {
					e.preventDefault();
					(rows[curIdx >= 0 ? curIdx : 0])?.click();
				}
			});
			cmdHost.addEventListener('click', (e) => {
				const btn = e.target.closest('.eemts-cmd-item');
				if (!btn) return;
				const act = btn.getAttribute('data-cmd-act');
				window.bootstrap?.Modal.getInstance(document.getElementById('eemtsCommandSearchModal'))?.hide();
				if (act === 'toggle-low-data') {
					// Same path as the topbar button (hidden on small phones, where this is the way in).
					document.getElementById('eemts-low-data-toggle-btn')?.click();
				} else if (act === 'toggle-theme') {
					document.getElementById('eemts-theme-toggle-btn')?.click();
				} else if (act === 'calendar') {
					const calTab = document.getElementById('tab-btn-calendar');
					if (calTab && window.bootstrap) window.bootstrap?.Tab.getOrCreateInstance(calTab)?.show();
				} else if (act === 'scope') {
					const stype = btn.getAttribute('data-scope-type');
					const skey = btn.getAttribute('data-scope-key');
					const govTab = document.getElementById('tab-btn-restocks');
					if (govTab && window.bootstrap) window.bootstrap?.Tab.getOrCreateInstance(govTab)?.show();
					if (window.EEMTS_GovernanceHub) window.EEMTS_GovernanceHub.open(stype, skey);
				} else if (act === 'program') {
					const fp = document.getElementById('filter-program');
					if (fp) { fp.value = btn.getAttribute('data-prog-id') || '0'; fp.dispatchEvent(new Event('change')); }
				} else if (act === 'workshop') {
					const wTab = document.getElementById('tab-btn-workshops');
					if (wTab && window.bootstrap) window.bootstrap?.Tab.getOrCreateInstance(wTab)?.show();
					const wsSearch = document.getElementById('ws-search');
					if (wsSearch) { wsSearch.value = btn.getAttribute('data-code') || ''; wsSearch.dispatchEvent(new Event('input')); }
				} else if (act === 'implementation') {
					const iTab = document.getElementById('tab-btn-implementations');
					if (iTab && window.bootstrap) window.bootstrap?.Tab.getOrCreateInstance(iTab)?.show();
					const imSearch = document.getElementById('impl-search');
					if (imSearch) { imSearch.value = btn.getAttribute('data-code') || ''; imSearch.dispatchEvent(new Event('input')); }
				}
			});
		}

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

		const bindCollapsibleSection = (btnId, bodyId, storageKey, showText = 'Show', hideText = 'Hide') => {
			const btn = document.getElementById(btnId);
			const body = document.getElementById(bodyId);
			if (!btn || !body) return;
			const applyCollapsed = (isCollapsed) => {
				body.style.display = isCollapsed ? 'none' : '';
				btn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
				const lbl = btn.querySelector('span');
				if (lbl) lbl.textContent = isCollapsed ? showText : hideText;
				const ico = btn.querySelector('i, svg');
				if (ico) {
					const freshI = document.createElement('i');
					freshI.setAttribute('data-lucide', isCollapsed ? 'chevron-down' : 'chevron-up');
					freshI.className = 'eemts-icon-xs me-1';
					ico.replaceWith(freshI);
				}
				if (window.lucide && window.lucide.createIcons) window.lucide.createIcons({ root: btn });
			};
			const saved = localStorage.getItem(storageKey) === '1';
			applyCollapsed(saved);
			btn.addEventListener('click', () => {
				const next = body.style.display !== 'none';
				localStorage.setItem(storageKey, next ? '1' : '0');
				applyCollapsed(next);
			});
		};
		bindCollapsibleSection('btn-toggle-hero-analytics', 'eemts-hero-analytics-body', 'eemts_dash_collapse_hero', 'Show Overview', 'Hide Overview');
		bindCollapsibleSection('btn-toggle-strategic-plan', 'eemts-sp-collapsible-body', 'eemts_dash_collapse_sp', 'Expand', 'Collapse');
		bindCollapsibleSection('btn-toggle-health-section', 'eemts-health-collapsible-body', 'eemts_dash_collapse_health', 'Show Health', 'Hide Health');
		bindCollapsibleSection('btn-toggle-secondary-charts', 'eemts-secondary-charts-row', 'eemts_dash_collapse_charts', 'Show Charts', 'Hide Charts');
		bindCollapsibleSection('btn-toggle-leaderboard', 'eemts-leaderboard-collapsible-body', 'eemts_dash_collapse_lb', 'Expand', 'Collapse');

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

		document.getElementById('eemts-portal-user-form')?.addEventListener('submit', async (e) => {
			e.preventDefault();
			const res = await apiFetch('/admin/users', {
				method: 'POST',
				body: JSON.stringify({
					full_name: document.getElementById('adm-u-name').value.trim(),
					email: document.getElementById('adm-u-email').value.trim(),
					roles: Array.from(document.getElementById('adm-u-role').selectedOptions).map((o) => o.value),
					jurisdiction_scope: document.getElementById('adm-u-scope').value.trim(),
				}),
			});
			e.target.reset();
			await loadAdminConsole();
		});

		const bindColToggles = (selector, tableId, storageKey) => {
			let hidden = [];
			try { hidden = JSON.parse(localStorage.getItem(storageKey) || '[]'); } catch (e) { hidden = []; }
			document.querySelectorAll(selector).forEach((cb) => {
				const col = cb.getAttribute('data-col');
				cb.checked = !hidden.includes(col);
				cb.addEventListener('change', () => {
					const nextHidden = Array.from(document.querySelectorAll(selector))
						.filter((x) => !x.checked)
						.map((x) => x.getAttribute('data-col'));
					localStorage.setItem(storageKey, JSON.stringify(nextHidden));
					applyColumnVisibility(tableId, storageKey);
				});
			});
		};
		bindColToggles('.ws-col-toggle', 'eemts-workshops-table', 'eemts_ws_hidden_cols');
		bindColToggles('.impl-col-toggle', 'eemts-implementations-table', 'eemts_impl_hidden_cols');

		refreshWorkspace();
		installFrontendErrorCapture();
		document.getElementById('adm-syslog-level')?.addEventListener('change', loadSystemLogs);
		document.getElementById('btn-refresh-syslogs')?.addEventListener('click', loadSystemLogs);
		if (canAdmin) { loadAdminConsole(); loadSystemLogs(); }
	}


	function startNdSetupWizard(ctx) {
		emitLegacyEvent('eemts:auth-state', { mode: 'nd-wizard', context: ctx });
		if (document.getElementById('eemts-auth-screen')?.classList.contains('eemts-react-owned')) return;
		const esc = window.EEMTS_UI.escapeHtml;
		const fName = (ctx.name || '').trim().split(/\s+/)[0] || '';
		const nationName = ctx.ndSetupNation || (ctx.ndNations && ctx.ndNations[0]) || '';
		const curYear = new Date().getFullYear();

		document.getElementById('eemts-otp-box').style.display = 'none';
		document.getElementById('eemts-ifw-pending-box').style.display = 'none';
		document.querySelector('.eemts-auth-card')?.classList.add('is-wizard-wide');
		const wizEl = document.getElementById('eemts-nd-setup-wizard');
		if (wizEl) wizEl.style.display = 'block';

		const h = document.getElementById('eemts-auth-heading');
		const s = document.getElementById('eemts-auth-sub');
		if (h) h.textContent = fName ? `Welcome, ${fName}!` : 'National Director Setup';
		if (s) s.textContent = `Configure ${nationName} in 3 quick steps before opening your national dashboard.`;
		const natBadge = document.getElementById('nd-wiz-nation-badge');
		if (natBadge) natBadge.textContent = window.EEMTS_UI.nationWithFlag(nationName);

		const allCatalog = state.allPrograms.length ? state.allPrograms : state.programs;
		const progListEl = document.getElementById('nd-wiz-prog-list');
		if (progListEl) {
			progListEl.innerHTML = allCatalog.map((p) => `
				<label class="d-flex align-items-center justify-content-between bg-white border rounded-3 px-3 py-2 mb-0" style="cursor:pointer;">
					<div class="d-flex align-items-center gap-2">
						<input type="checkbox" class="form-check-input nd-wiz-prog-cb mt-0" value="${Number(p.id)}" checked>
						<div>
							<div class="fw-semibold small text-dark">${esc(p.name)}</div>
							<div class="text-muted" style="font-size:0.72rem;">${esc(String(p.category || '').toUpperCase())}</div>
						</div>
					</div>
					<span class="badge bg-light text-dark border">${esc(p.code_prefix || '')}</span>
				</label>
			`).join('');
		}

		const updateSelectedProgCount = () => {
			const cbs = Array.from(document.querySelectorAll('.nd-wiz-prog-cb'));
			const cnt = cbs.filter((cb) => cb.checked).length;
			const cntEl = document.getElementById('nd-wiz-selected-count');
			if (cntEl) cntEl.textContent = `${cnt} of ${cbs.length} selected`;
			const selAllBtn = document.getElementById('nd-wiz-select-all-btn');
			if (selAllBtn) selAllBtn.textContent = cnt === cbs.length ? 'Deselect All' : 'Select All';
		};
		progListEl?.addEventListener('change', updateSelectedProgCount);
		updateSelectedProgCount();

		const selAllToggle = document.getElementById('nd-wiz-select-all-btn');
		if (selAllToggle) {
			selAllToggle.onclick = () => {
				const cbs = Array.from(document.querySelectorAll('.nd-wiz-prog-cb'));
				const allChecked = cbs.every((cb) => cb.checked);
				cbs.forEach((cb) => { cb.checked = !allChecked; });
				updateSelectedProgCount();
			};
		}

		const showWizardStep = (stepNum) => {
			[1, 2, 3].forEach((n) => {
				const pane = document.getElementById(`nd-wiz-step-${n}`);
				if (pane) pane.style.display = n === stepNum ? 'block' : 'none';
				const seg = document.getElementById(`nd-wiz-seg-${n}`);
				if (seg) seg.classList.toggle('is-active', n <= stepNum);
			});
			const ind = document.getElementById('nd-wiz-step-indicator');
			if (ind) ind.textContent = `Step ${stepNum} of 3`;
		};

		let selectedPrograms = [];

		document.getElementById('nd-wiz-next-1').onclick = () => {
			showAuthError('');
			const checkedIds = Array.from(document.querySelectorAll('.nd-wiz-prog-cb:checked')).map((cb) => Number(cb.value));
			if (!checkedIds.length) {
				showAuthError('Please select at least one training program offered in your nation.');
				return;
			}
			selectedPrograms = allCatalog.filter((p) => checkedIds.includes(Number(p.id)));
			const s2Title = document.getElementById('nd-wiz-step2-title');
			if (s2Title) s2Title.textContent = `2. Set ${curYear} Training Event Targets`;

			const tList = document.getElementById('nd-wiz-targets-list');
			if (tList) {
				tList.innerHTML = selectedPrograms.map((p) => `
					<div class="d-flex justify-content-between align-items-center bg-white border rounded-3 px-3 py-2">
						<div>
							<div class="fw-semibold small text-dark">${esc(p.name)}</div>
							<div class="text-muted" style="font-size:0.72rem;">${esc(String(p.category || '').toUpperCase())}</div>
						</div>
						<input type="number" class="form-control form-control-sm nd-wiz-target-inp" style="width:92px;" min="0" value="0" data-pid="${Number(p.id)}" required>
					</div>
				`).join('');
			}
			showWizardStep(2);
		};

		document.getElementById('nd-wiz-back-2').onclick = () => { showAuthError(''); showWizardStep(1); };

		document.getElementById('nd-wiz-next-2').onclick = () => {
			showAuthError('');
			const invList = document.getElementById('nd-wiz-inv-list');
			if (invList) {
				invList.innerHTML = selectedPrograms.map((p) => {
					const cfg = p.data_collection_config || {};
					const pName = cfg.primary_material_name || "Teacher's Book (TB)";
					const sName = cfg.secondary_material_name || '';
					const isSingle = Boolean(cfg.single_book_only || Number(cfg.secondary_per_trainee ?? 1) <= 0 || !sName);
					return `
						<div class="bg-white border rounded-3 p-3">
							<div class="fw-semibold small text-dark mb-2">${esc(p.name)}</div>
							<div class="row g-2">
								<div class="${isSingle ? 'col-12 col-sm-6' : 'col-12 col-sm-4'}">
									<label class="form-label mb-1" style="font-size:0.72rem;">Material Language</label>
									<select class="form-select form-select-sm eemts-language-select nd-wiz-inv-lang" data-pid="${Number(p.id)}"></select>
								</div>
								<div class="${isSingle ? 'col-12 col-sm-6' : 'col-6 col-sm-4'}">
									<label class="form-label mb-1 text-truncate d-block" style="font-size:0.72rem;" title="${esc(pName)}">${esc(pName)}</label>
									<input type="number" class="form-control form-control-sm nd-wiz-inv-tb" data-pid="${Number(p.id)}" min="0" value="0">
								</div>
								${isSingle ? '' : `<div class="col-6 col-sm-4">
									<label class="form-label mb-1 text-truncate d-block" style="font-size:0.72rem;" title="${esc(sName)}">${esc(sName)}</label>
									<input type="number" class="form-control form-control-sm nd-wiz-inv-ab" data-pid="${Number(p.id)}" min="0" value="0">
								</div>`}
							</div>
						</div>
					`;
				}).join('');
				if (window.EEMTS_UI && typeof window.EEMTS_UI.populateAllLanguageSelects === 'function') {
					window.EEMTS_UI.populateAllLanguageSelects(invList);
				}
			}
			showWizardStep(3);
		};

		document.getElementById('nd-wiz-back-3').onclick = () => { showAuthError(''); showWizardStep(2); };

		document.getElementById('nd-wiz-finish').onclick = async () => {
			showAuthError('');
			const finBtn = document.getElementById('nd-wiz-finish');
			finBtn.disabled = true;
			finBtn.textContent = 'Saving Setup...';

			const targets = {};
			document.querySelectorAll('.nd-wiz-target-inp').forEach((inp) => {
				targets[inp.getAttribute('data-pid')] = Math.max(0, Number(inp.value || 0));
			});

			const inventory = {};
			selectedPrograms.forEach((p) => {
				const pid = String(p.id);
				inventory[pid] = {
					language: document.querySelector(`.nd-wiz-inv-lang[data-pid="${pid}"]`)?.value.trim() || 'English (US)',
					tbQty: Math.max(0, Number(document.querySelector(`.nd-wiz-inv-tb[data-pid="${pid}"]`)?.value || 0)),
					abQty: Math.max(0, Number(document.querySelector(`.nd-wiz-inv-ab[data-pid="${pid}"]`)?.value || 0)),
				};
			});

			try {
				const res = await apiFetch('/nation-setup', {
					method: 'POST',
					body: JSON.stringify({
						nation: nationName,
						year: curYear,
						programIds: selectedPrograms.map((p) => Number(p.id)),
						targets,
						inventory,
					}),
				});
				if (res && res.context) state.context = res.context;
				if (res && Array.isArray(res.programs)) state.programs = res.programs;
				if (res && Array.isArray(res.allPrograms)) state.allPrograms = res.allPrograms;
				wizEl.style.display = 'none';
				document.querySelector('.eemts-auth-card')?.classList.remove('is-wizard-wide');
				populateSelectors();
				sessionStorage.setItem('eemts_wall_advanced', '1');
				enterPortal(state.context, { advanceWallSlide: true });
			} catch (err) {
				showAuthError(err.message || 'Failed to save national setup.');
			} finally {
				finBtn.disabled = false;
				finBtn.textContent = 'Confirm & Enter Dashboard →';
			}
		};

		document.getElementById('nd-wiz-signout-btn').onclick = () => performSignOut('');
		showWizardStep(1);
	}

	function showIfwPendingGate(ctx) {
		emitLegacyEvent('eemts:auth-state', { mode: 'ifw-pending', context: ctx });
		if (document.getElementById('eemts-auth-screen')?.classList.contains('eemts-react-owned')) return;
		const fName = (ctx.name || '').trim().split(/\s+/)[0] || '';
		const info = ctx.pendingNdInfo || {};
		const nat = info.nation || 'your nation';
		const ndName = info.ndName || 'your National Director';

		document.getElementById('eemts-otp-box').style.display = 'none';
		document.getElementById('eemts-nd-setup-wizard').style.display = 'none';
		const box = document.getElementById('eemts-ifw-pending-box');
		if (box) box.style.display = 'block';

		const h = document.getElementById('eemts-auth-heading');
		const s = document.getElementById('eemts-auth-sub');
		if (h) h.textContent = fName ? `Hello, ${fName}` : 'Dashboard Setup Pending';
		if (s) s.textContent = 'Access to the national dashboard will open once initial national setup is completed.';
		const msgEl = document.getElementById('eemts-ifw-pending-msg');
		const ndEl = document.getElementById('eemts-ifw-pending-nd');
		if (msgEl) {
			msgEl.textContent = `Your National Director for ${nat} has not yet completed the initial dashboard setup (selecting offered training programs, annual targets, and opening book inventory).`;
		}
		if (ndEl) {
			ndEl.textContent = info.ndEmail
				? `National Director: ${ndName} (${info.ndEmail})`
				: `National Director: ${ndName}`;
		}

		const recheckBtn = document.getElementById('eemts-ifw-recheck-btn');
		if (recheckBtn) {
			recheckBtn.onclick = async () => {
				recheckBtn.disabled = true;
				recheckBtn.textContent = 'Checking Setup Status...';
				try {
					const freshBoot = await apiFetch('/bootstrap', { cache: 'no-store' });
					if (freshBoot && freshBoot.authenticated && freshBoot.context) {
						if (!freshBoot.context.blockedByPendingNdSetup) {
							box.style.display = 'none';
							routeContextEntry(freshBoot.context, { advanceWallSlide: true });
							return;
						}
						window.EEMTS_UI.toast('National setup is still pending. Please check again shortly.', 'warning');
					}
				} catch (e) {
					window.EEMTS_UI.toast(e.message || 'Unable to check status.', 'danger');
				} finally {
					recheckBtn.disabled = false;
					recheckBtn.innerHTML = '<i data-lucide="refresh-cw" class="eemts-icon-xs me-1"></i>Check Setup Status';
					if (window.lucide && window.lucide.createIcons) window.lucide.createIcons({ root: recheckBtn });
				}
			};
		}
		document.getElementById('eemts-ifw-signout-btn').onclick = () => performSignOut('');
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

		document.getElementById('eemts-auth-loader').style.display = 'none';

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
			document.getElementById('eemts-otp-box').style.display = 'block';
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
		const soNotice = sessionStorage.getItem('eemts_signout_notice');
		if (soNotice) { sessionStorage.removeItem('eemts_signout_notice'); showAuthError(soNotice); }

		const sendBtn = document.getElementById('eemts-send-otp-btn');
		const emailInput = document.getElementById('eemts-otp-email');

		emailInput?.addEventListener('keydown', (ev) => {
			if (ev.key === 'Enter') { ev.preventDefault(); sendBtn?.click(); }
		});

		const pinStepEl = document.getElementById('eemts-login-step-pin');
		const setupPinStepEl = document.getElementById('eemts-login-step-setup-pin');
		const totpStepEl = document.getElementById('eemts-login-step-totp');
		const welcomeSentEl = document.getElementById('eemts-login-step-welcome-sent');
		const pinInput = document.getElementById('eemts-login-pin-input');
		const totpInput = document.getElementById('eemts-login-totp-input');
		const verifyPinBtn = document.getElementById('eemts-verify-pin-btn');
		const verifyTotpBtn = document.getElementById('eemts-verify-totp-btn');
		const savePinBtn = document.getElementById('eemts-save-pin-btn');
		const fpEmailStepBtn = document.getElementById('eemts-email-step-fingerprint-btn');
		const fpPinStepBtn = document.getElementById('eemts-pin-step-fingerprint-btn');
		const onboardBioRow = document.getElementById('eemts-onboard-biometric-row');
		const gwWrap = document.getElementById('eemts-google-sso-wrap');
		const gwBtn = document.getElementById('eemts-google-sso-btn');

		let pendingPinResetToken = '';
		let pendingPinSetupToken = '';
		let pendingTotpToken = '';
		let pendingAuthResult = null;
		let platformBiometricSupported = false;
		let serverPasskeyCredIds = [];

		const syncBiometricLoginButtons = () => {
			const localCred = localStorage.getItem('eemts_passkey_cred_id') || '';
			const hasUsableCred = Boolean(localCred) || serverPasskeyCredIds.length > 0;
			const showBio = platformBiometricSupported && hasUsableCred;
			if (fpPinStepBtn) fpPinStepBtn.style.display = showBio ? 'inline-flex' : 'none';
			if (fpEmailStepBtn) fpEmailStepBtn.style.display = showBio ? 'inline-flex' : 'none';
		};

		const setup2faStepEl = document.getElementById('eemts-login-step-setup-2fa');

		const syncActiveEmailChips = () => {
			const curEm = (emailInput?.value || '').trim();
			[
				['eemts-pin-active-email-wrap', 'eemts-pin-active-email-chip'],
				['eemts-setup-active-email-wrap', 'eemts-setup-active-email-chip'],
			].forEach(([wrapId, chipId]) => {
				const w = document.getElementById(wrapId);
				const c = document.getElementById(chipId);
				if (w && c) {
					c.textContent = curEm;
					w.style.display = curEm ? 'flex' : 'none';
				}
			});
		};

		const bindPinEyeToggle = (btnId, inputIds) => {
			const btn = document.getElementById(btnId);
			if (!btn) return;
			btn.addEventListener('click', () => {
				const firstInp = document.getElementById(inputIds[0]);
				if (!firstInp) return;
				if (window.EEMTS_UI?.haptic) window.EEMTS_UI.haptic('tap');
				const nextType = firstInp.type === 'password' ? 'text' : 'password';
				inputIds.forEach((id) => {
					const el = document.getElementById(id);
					if (el) el.type = nextType;
				});
				const ico = btn.querySelector('i, svg');
				if (ico) {
					const fresh = document.createElement('i');
					fresh.setAttribute('data-lucide', nextType === 'text' ? 'eye-off' : 'eye');
					fresh.className = 'eemts-icon-xs';
					ico.replaceWith(fresh);
					if (window.lucide && window.lucide.createIcons) window.lucide.createIcons({ root: btn });
				}
			});
		};
		bindPinEyeToggle('eemts-toggle-login-pin-vis', ['eemts-login-pin-input']);
		bindPinEyeToggle('eemts-toggle-new-pin-vis', ['eemts-new-pin-input', 'eemts-confirm-pin-input']);

		const newPinInp = document.getElementById('eemts-new-pin-input');
		const confPinInp = document.getElementById('eemts-confirm-pin-input');
		pinInput?.addEventListener('input', () => {
			pinInput.value = pinInput.value.replace(/\D/g, '').slice(0, 4);
			if (window.EEMTS_UI?.haptic) window.EEMTS_UI.haptic('tap');
			if (pinInput.value.length === 4 && verifyPinBtn && !verifyPinBtn.disabled) {
				setTimeout(() => verifyPinBtn.click(), 120);
			}
		});
		newPinInp?.addEventListener('input', () => {
			newPinInp.value = newPinInp.value.replace(/\D/g, '').slice(0, 4);
			if (window.EEMTS_UI?.haptic) window.EEMTS_UI.haptic('tap');
			if (newPinInp.value.length === 4 && confPinInp) confPinInp.focus();
		});
		newPinInp?.addEventListener('keydown', (ev) => {
			if (ev.key === 'Enter') { ev.preventDefault(); confPinInp?.focus(); }
		});
		confPinInp?.addEventListener('input', () => {
			confPinInp.value = confPinInp.value.replace(/\D/g, '').slice(0, 4);
			if (window.EEMTS_UI?.haptic) window.EEMTS_UI.haptic('tap');
		});
		confPinInp?.addEventListener('keydown', (ev) => {
			if (ev.key === 'Enter') { ev.preventDefault(); savePinBtn?.click(); }
		});
		let totpAutoTimer = null;
		totpInput?.addEventListener('input', () => {
			totpInput.value = totpInput.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 9);
			if (window.EEMTS_UI?.haptic) window.EEMTS_UI.haptic('tap');
			// Auto-submit a 6-digit app code after a short pause: a backup code typed without its
			// hyphen can start with six digits, and sending it early would count as a failed attempt.
			if (totpAutoTimer) clearTimeout(totpAutoTimer);
			if (/^\d{6}$/.test(totpInput.value)) {
				totpAutoTimer = setTimeout(() => {
					totpAutoTimer = null;
					if (/^\d{6}$/.test(totpInput.value) && verifyTotpBtn && !verifyTotpBtn.disabled) verifyTotpBtn.click();
				}, 700);
			}
		});
		totpInput?.addEventListener('keydown', (ev) => {
			if (ev.key === 'Enter') { ev.preventDefault(); verifyTotpBtn?.click(); }
		});
		const onb2faInp = document.getElementById('eemts-onboard-2fa-code');
		onb2faInp?.addEventListener('input', () => {
			onb2faInp.value = onb2faInp.value.replace(/\D/g, '').slice(0, 6);
			if (window.EEMTS_UI?.haptic) window.EEMTS_UI.haptic('tap');
			const vBtn = document.getElementById('eemts-onboard-2fa-verify-btn');
			if (onb2faInp.value.length === 6 && vBtn && !vBtn.disabled) {
				setTimeout(() => vBtn.click(), 120);
			}
		});

		let totpTimerHandle = null;
		const startTotpCountdown = (seconds = 900) => {
			if (totpTimerHandle) clearInterval(totpTimerHandle);
			const badgeEl = document.getElementById('eemts-totp-timer-badge');
			let rem = Math.max(60, Number(seconds) || 900);
			const renderTick = () => {
				if (!badgeEl) return;
				const m = Math.floor(rem / 60);
				const s = rem % 60;
				badgeEl.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
			};
			renderTick();
			totpTimerHandle = setInterval(() => {
				rem -= 1;
				if (rem <= 0) {
					clearInterval(totpTimerHandle);
					totpTimerHandle = null;
					if (badgeEl) badgeEl.textContent = 'Expired';
				} else {
					renderTick();
				}
			}, 1000);
		};

		const showLoginStep = authShowLoginStep = (stepName) => {
			document.getElementById('eemts-otp-step-email').style.display = stepName === 'email' ? 'block' : 'none';
			if (welcomeSentEl) welcomeSentEl.style.display = stepName === 'welcome-sent' ? 'block' : 'none';
			if (pinStepEl) pinStepEl.style.display = stepName === 'pin' ? 'block' : 'none';
			if (setupPinStepEl) setupPinStepEl.style.display = stepName === 'setup-pin' ? 'block' : 'none';
			if (setup2faStepEl) setup2faStepEl.style.display = stepName === 'setup-2fa' ? 'block' : 'none';
			if (totpStepEl) totpStepEl.style.display = stepName === 'totp' ? 'block' : 'none';
			if (stepName === 'totp') {
				startTotpCountdown(900);
			} else if (totpTimerHandle) {
				clearInterval(totpTimerHandle);
				totpTimerHandle = null;
			}
			syncActiveEmailChips();
			syncBiometricLoginButtons();
		};

		if (window.PublicKeyCredential && typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
			PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then((avail) => {
				platformBiometricSupported = Boolean(avail);
				if (platformBiometricSupported && onboardBioRow) {
					onboardBioRow.classList.remove('d-none');
					onboardBioRow.classList.add('d-flex');
				}
				syncBiometricLoginButtons();
			}).catch(() => {});
		}

		const rememberConfiguredAccount = (ctxObj, extra = {}) => {
			try {
				if (!ctxObj || !ctxObj.email) return;
				const parts = String(ctxObj.name || '').trim().split(/\s+/);
				localStorage.setItem('eemts_account_configured', JSON.stringify({
					email: String(ctxObj.email).toLowerCase().trim(),
					firstName: parts[0] || '',
					hasPin: true,
					hasPasskey: Boolean(extra.hasPasskey || localStorage.getItem('eemts_passkey_cred_id')),
				}));
			} catch (e) {}
		};

		const urlParams = new URLSearchParams(window.location.search);
		const urlFirstSetupTok = urlParams.get('eemts_first_setup') || '';
		const urlResetTok = urlParams.get('eemts_pin_reset') || '';
		const urlParamEmail = urlParams.get('email') || '';

		if (urlFirstSetupTok) {
			apiFetch('/auth/first-setup/verify', { method: 'POST', body: JSON.stringify({ token: urlFirstSetupTok }) })
				.then((fsRes) => {
					pendingPinSetupToken = fsRes.pinSetupToken || '';
					if (emailInput && (fsRes.email || urlParamEmail)) {
						emailInput.value = fsRes.email || decodeURIComponent(urlParamEmail);
					}
					updateLoginGreeting({ mode: 'first', firstName: fsRes.firstName || '' });
					const bEl = document.getElementById('eemts-pin-setup-banner');
					if (bEl) bEl.textContent = 'Email verified! Create your 4-digit Login PIN below (plus optional Fingerprint/Face ID or 2FA).';
					window.history.replaceState({}, document.title, window.location.pathname);
					showLoginStep('setup-pin');
					document.getElementById('eemts-new-pin-input')?.focus();
				})
				.catch((err) => {
					window.history.replaceState({}, document.title, window.location.pathname);
					showAuthError(err.message || 'First-Time Setup link expired. Enter your email below to receive a fresh link.');
					showLoginStep('email');
				});
		} else if (urlResetTok) {
			pendingPinResetToken = urlResetTok;
			if (emailInput && urlParamEmail) emailInput.value = decodeURIComponent(urlParamEmail);
			const bEl = document.getElementById('eemts-pin-setup-banner');
			if (bEl) bEl.textContent = 'Enter and confirm your new 4-digit Login PIN below.';
			showLoginStep('setup-pin');
		} else {
			try {
				const savedAcct = JSON.parse(localStorage.getItem('eemts_account_configured') || 'null');
				if (savedAcct && savedAcct.email && savedAcct.hasPin) {
					if (emailInput) emailInput.value = savedAcct.email;
					updateLoginGreeting({ mode: 'returning', firstName: savedAcct.firstName || '' });
					if (fpPinStepBtn) {
						const hasLocalPk = Boolean(localStorage.getItem('eemts_passkey_cred_id'));
						fpPinStepBtn.style.display = hasLocalPk ? 'inline-flex' : 'none';
					}
					showLoginStep('pin');
				}
			} catch (e) {}
		}

		if (cfg.googleWorkspaceClientId && gwWrap) {
			gwWrap.style.display = 'block';
		}

		const b64UrlToBytes = (b64u) => {
			const pad = '='.repeat((4 - (b64u.length % 4)) % 4);
			const b64 = (b64u + pad).replace(/-/g, '+').replace(/_/g, '/');
			return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
		};
		const bytesToB64Url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

		const runBiometricLogin = async () => {
			showAuthError('');
			const localCred = localStorage.getItem('eemts_passkey_cred_id') || '';
			const email = (emailInput?.value || '').trim();
			if (!navigator.credentials) {
				showAuthError('Fingerprint / Face ID is not available on this browser. Sign in with your 4-digit PIN.');
				return;
			}
			try {
				const chRes = await apiFetch('/auth/passkey/challenge', { method: 'POST', body: JSON.stringify({ email }) });
				serverPasskeyCredIds = Array.isArray(chRes.allowCredentialIds) ? chRes.allowCredentialIds : [];
				const candidateIds = Array.from(new Set([localCred, ...serverPasskeyCredIds].filter(Boolean)));
				if (!candidateIds.length) {
					showAuthError('No Fingerprint / Face ID passkey is registered on this device yet. Sign in with your 4-digit PIN first.');
					return;
				}
				const allowCreds = candidateIds.map((cid) => ({
					id: Uint8Array.from(atob(cid), (c) => c.charCodeAt(0)),
					type: 'public-key',
				}));
				const assertion = await navigator.credentials.get({
					publicKey: {
						challenge: b64UrlToBytes(chRes.challenge),
						allowCredentials: allowCreds,
						userVerification: 'required',
						timeout: 45000,
					},
				});
				const matchedCredB64 = btoa(String.fromCharCode(...new Uint8Array(assertion.rawId)));
				localStorage.setItem('eemts_passkey_cred_id', matchedCredB64);
				const clientDataB64 = bytesToB64Url(assertion.response.clientDataJSON);
				const res = await apiFetch('/auth/passkey/verify', {
					method: 'POST',
					body: JSON.stringify({
						credentialId: matchedCredB64,
						clientDataJSON: clientDataB64,
						authenticatorData: bytesToB64Url(assertion.response.authenticatorData),
						signature: bytesToB64Url(assertion.response.signature),
						email,
					}),
				});
				if (res && res.requiresTotp) {
					pendingTotpToken = res.totpToken || '';
					if (res.discrepancyNote) showAuthError(res.discrepancyNote);
					showLoginStep('totp');
					if (totpInput) { totpInput.value = ''; totpInput.focus(); }
					return;
				}
				if (res && res.sessionToken) {
					setStoredSessionToken(res.sessionToken, res);
					await reloadBootReferenceData();
				}
				if (window.EEMTS_UI?.haptic) window.EEMTS_UI.haptic('success');
				state.context = res.context;
				rememberConfiguredAccount(res.context, { hasPasskey: true });
				sessionStorage.setItem('eemts_wall_advanced', '1');
				routeContextEntry(res.context, { advanceWallSlide: true });
			} catch (err) {
				showAuthError(err.message || 'Fingerprint / Face ID verification cancelled or failed.');
			}
		};
		fpEmailStepBtn?.addEventListener('click', runBiometricLogin);
		fpPinStepBtn?.addEventListener('click', runBiometricLogin);

		const enrollDeviceBiometric = async (emailAddr) => {
			const cleanEm = String(emailAddr || (emailInput?.value || '')).trim();
			if (!cleanEm || !navigator.credentials) return false;
			const chRes = await apiFetch('/auth/passkey/challenge', { method: 'POST', body: JSON.stringify({ email: cleanEm }) });
			const userId = new TextEncoder().encode(cleanEm);
			const cred = await navigator.credentials.create({
				publicKey: {
					challenge: b64UrlToBytes(chRes.challenge),
					rp: { name: cfg.portalTitle || 'EEMTS' },
					user: { id: userId, name: cleanEm, displayName: cleanEm },
					pubKeyCredParams: [{ alg: -7, type: 'public-key' }, { alg: -257, type: 'public-key' }],
					authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
					timeout: 45000,
				},
			});
			if (cred && cred.rawId) {
				const regPayload = passkeyRegistrationPayload(cred, navigator.platform || 'Fingerprint / Face ID');
				const b64Id = regPayload.credentialId;
				await apiFetch('/auth/passkey/register', { method: 'POST', body: JSON.stringify(regPayload) });
				localStorage.setItem('eemts_passkey_cred_id', b64Id);
				return true;
			}
			return false;
		};

		gwBtn?.addEventListener('click', () => {
			showAuthError('');
			if (!cfg.googleWorkspaceClientId) return;
			const loadGsi = () => {
				window.google.accounts.id.initialize({
					client_id: cfg.googleWorkspaceClientId,
					hd: 'eeworks.org',
					callback: async (response) => {
						try {
							const res = await apiFetch('/auth/google', { method: 'POST', body: JSON.stringify({ idToken: response.credential }) });
							if (emailInput && res.email) emailInput.value = res.email;
							updateLoginGreeting({ mode: res.requiresPinSetup ? 'first' : 'returning', firstName: res.firstName || '' });
							if (res.requiresPinSetup) {
								pendingPinSetupToken = res.pinSetupToken || '';
								showLoginStep('setup-pin');
								document.getElementById('eemts-new-pin-input')?.focus();
							} else {
								showLoginStep('pin');
								if (pinInput) { pinInput.value = ''; pinInput.focus(); }
							}
						} catch (err) {
							showAuthError(err.message);
						}
					},
				});
				window.google.accounts.id.prompt();
			};
			if (window.google && window.google.accounts && window.google.accounts.id) {
				loadGsi();
			} else {
				const s = document.createElement('script');
				s.src = 'https://accounts.google.com/gsi/client';
				s.onload = loadGsi;
				document.head.appendChild(s);
			}
		});

		sendBtn.onclick = async () => {
			showAuthError('');
			if (window.EEMTS_UI && window.EEMTS_UI.clearFieldErrors) window.EEMTS_UI.clearFieldErrors(document.getElementById('eemts-auth-screen'));
			const email = (emailInput?.value || '').trim();
			if (!email || email.indexOf('@') === -1) {
				if (window.EEMTS_UI && window.EEMTS_UI.showFieldError) window.EEMTS_UI.showFieldError(emailInput, 'Please enter a valid registered ministry email address.');
				emailInput?.focus();
				return;
			}
			if (window.EEMTS_UI && window.EEMTS_UI.setSubmitLoading) window.EEMTS_UI.setSubmitLoading(sendBtn, true, 'Checking...');
			else sendBtn.disabled = true;
			try {
				const initRes = await apiFetch('/auth/login/initiate', { method: 'POST', body: JSON.stringify({ email }) });
				updateLoginGreeting({
					mode: initRes.isFirstAccess ? 'first' : 'returning',
					firstName: initRes.firstName || '',
				});
				if (initRes.authStep === 'pin') {
					showLoginStep('pin');
					if (pinInput) { pinInput.value = ''; pinInput.focus(); }
				} else {
					const wNotice = document.getElementById('eemts-welcome-sent-notice');
					if (wNotice) wNotice.textContent = `We sent your First-Time Setup Link to ${email}. Open the link in your inbox to create your 4-digit Login PIN.`;
					showLoginStep('welcome-sent');
				}
			} catch (err) {
				showAuthError(err.message, Boolean(err.securityAlert));
			} finally {
				if (window.EEMTS_UI && window.EEMTS_UI.setSubmitLoading) window.EEMTS_UI.setSubmitLoading(sendBtn, false);
				else sendBtn.disabled = false;
			}
		};
		const resendWelcomeBtn = document.getElementById('eemts-resend-welcome-btn');
		if (resendWelcomeBtn) {
			let resendCooldownTimer = null;
			resendWelcomeBtn.addEventListener('click', async () => {
				showAuthError('');
				const email = (emailInput?.value || '').trim();
				if (!email) return;
				resendWelcomeBtn.disabled = true;
				try {
					await apiFetch('/auth/login/initiate', { method: 'POST', body: JSON.stringify({ email }) });
					if (window.EEMTS_UI) window.EEMTS_UI.toast(`Fresh First-Time Setup Link sent to ${email}.`, 'success');
					let leftSec = 30;
					if (resendCooldownTimer) clearInterval(resendCooldownTimer);
					resendCooldownTimer = setInterval(() => {
						leftSec -= 1;
						if (leftSec <= 0) {
							clearInterval(resendCooldownTimer);
							resendCooldownTimer = null;
							resendWelcomeBtn.disabled = false;
							resendWelcomeBtn.innerHTML = '<i data-lucide="refresh-cw" class="eemts-icon-xs"></i><span>Resend Setup Link</span>';
							if (window.lucide && window.lucide.createIcons) window.lucide.createIcons({ root: resendWelcomeBtn });
						} else {
							resendWelcomeBtn.textContent = `Resend available in ${leftSec}s`;
						}
					}, 1000);
				} catch (err) {
					showAuthError(err.message);
					resendWelcomeBtn.disabled = false;
				}
			});
		}
		document.getElementById('eemts-welcome-back-email-btn')?.addEventListener('click', () => {
			showAuthError('');
			updateLoginGreeting({ mode: 'initial' });
			showLoginStep('email');
			emailInput?.focus();
		});
		document.getElementById('eemts-pin-back-email-btn')?.addEventListener('click', () => {
			showAuthError('');
			updateLoginGreeting({ mode: 'initial' });
			showLoginStep('email');
			emailInput?.focus();
		});

		document.getElementById('eemts-forgot-pin-btn')?.addEventListener('click', async () => {
			showAuthError('');
			const email = (emailInput?.value || '').trim();
			try {
				const rstRes = await apiFetch('/auth/pin/forgot', { method: 'POST', body: JSON.stringify({ email }) });
				if (window.EEMTS_UI) {
					window.EEMTS_UI.toast(
						(rstRes && rstRes.message) || `A 4-digit PIN reset link has been sent to ${email}.`,
						'success'
					);
				}
			} catch (err) {
				showAuthError(err.message);
			}
		});

		pinInput?.addEventListener('keydown', (ev) => {
			if (ev.key === 'Enter') { ev.preventDefault(); verifyPinBtn?.click(); }
		});

		verifyPinBtn?.addEventListener('click', async () => {
			showAuthError('');
			const email = (emailInput?.value || '').trim();
			const pin = (pinInput?.value || '').trim();
			verifyPinBtn.disabled = true;
			try {
				const res = await apiFetch('/auth/pin/verify', { method: 'POST', body: JSON.stringify({ email, pin }) });
				if (res && res.requiresTotp) {
					pendingTotpToken = res.totpToken || '';
					showLoginStep('totp');
					if (totpInput) { totpInput.value = ''; totpInput.focus(); }
					return;
				}
				if (res && res.sessionToken) {
					setStoredSessionToken(res.sessionToken, res);
					await reloadBootReferenceData();
				}
				if (window.EEMTS_UI?.haptic) window.EEMTS_UI.haptic('success');
				state.context = res.context;
				rememberConfiguredAccount(res.context);
				// The saved scope stays: routeContextEntry() applies it when the landing preference is "remember".
				sessionStorage.setItem('eemts_wall_advanced', '1');
				routeContextEntry(res.context, { advanceWallSlide: true });
			} catch (err) {
				showAuthError(err.message);
			} finally {
				verifyPinBtn.disabled = false;
			}
		});

		document.getElementById('eemts-totp-back-email-btn')?.addEventListener('click', () => {
			showAuthError('');
			pendingTotpToken = '';
			showLoginStep('email');
			emailInput?.focus();
		});

		verifyTotpBtn?.addEventListener('click', async () => {
			showAuthError('');
			const code = (totpInput?.value || '').trim();
			verifyTotpBtn.disabled = true;
			try {
				const res = await apiFetch('/auth/totp/verify', { method: 'POST', body: JSON.stringify({ totpToken: pendingTotpToken, code }) });
				pendingTotpToken = '';
				if (res && res.sessionToken) {
					setStoredSessionToken(res.sessionToken, res);
					await reloadBootReferenceData();
				}
				if (window.EEMTS_UI?.haptic) window.EEMTS_UI.haptic('success');
				state.context = res.context;
				rememberConfiguredAccount(res.context);
				sessionStorage.setItem('eemts_wall_advanced', '1');
				routeContextEntry(res.context, { advanceWallSlide: true });
			} catch (err) {
				showAuthError(err.message);
			} finally {
				verifyTotpBtn.disabled = false;
			}
		});

		savePinBtn?.addEventListener('click', async () => {
			showAuthError('');
			const p1 = (document.getElementById('eemts-new-pin-input')?.value || '').replace(/\D/g, '');
			const p2 = (document.getElementById('eemts-confirm-pin-input')?.value || '').replace(/\D/g, '');
			if (p1.length !== 4 || p1 !== p2) {
				showAuthError('Please enter and confirm the exact same 4-digit Login PIN.');
				return;
			}
			const wantBio = Boolean(document.getElementById('eemts-onboard-biometric-chk')?.checked);
			const want2fa = Boolean(document.getElementById('eemts-onboard-2fa-chk')?.checked);
			savePinBtn.disabled = true;
			try {
				let res;
				if (pendingPinResetToken) {
					res = await apiFetch('/auth/pin/reset-complete', { method: 'POST', body: JSON.stringify({ token: pendingPinResetToken, pin: p1 }) });
					pendingPinResetToken = '';
					window.history.replaceState({}, document.title, window.location.pathname);
				} else {
					res = await apiFetch('/auth/pin/setup', { method: 'POST', body: JSON.stringify({ pin: p1, pinSetupToken: pendingPinSetupToken }) });
					pendingPinSetupToken = '';
				}
				if (res && res.sessionToken) {
					setStoredSessionToken(res.sessionToken, res);
					await reloadBootReferenceData();
				}
				const ctxObj = (res && res.context) || (pendingAuthResult && pendingAuthResult.context) || state.context;
				if (ctxObj) {
					state.context = ctxObj;
					rememberConfiguredAccount(ctxObj);
					if (wantBio && platformBiometricSupported) {
						try { await enrollDeviceBiometric(ctxObj.email); } catch (e) {}
					}
					sessionStorage.setItem('eemts_wall_advanced', '1');
					if (want2fa) {
						try {
							const setupRes = await apiFetch('/auth/totp/setup', { method: 'POST', body: '{}' });
							const qrHost = document.getElementById('eemts-onboard-2fa-qr');
							const secHost = document.getElementById('eemts-onboard-2fa-secret');
							if (secHost) secHost.textContent = setupRes.secret || '';
							if (qrHost && setupRes.otpauthUri && window.EEMTS_UI && typeof window.EEMTS_UI.renderQrCodeSvg === 'function') {
								qrHost.innerHTML = window.EEMTS_UI.renderQrCodeSvg(setupRes.otpauthUri, 164);
							}
							document.getElementById('eemts-onboard-2fa-form-area').style.display = 'block';
							document.getElementById('eemts-onboard-2fa-backup-wrap').style.display = 'none';
							showLoginStep('setup-2fa');
							document.getElementById('eemts-onboard-2fa-code')?.focus();

							document.getElementById('eemts-onboard-2fa-copy-btn').onclick = async () => {
								const sVal = (secHost?.textContent || '').trim();
								if (!sVal) return;
								try {
									await navigator.clipboard.writeText(sVal);
									window.EEMTS_UI.toast('Setup key copied to clipboard.', 'success');
								} catch (e) {}
							};
							document.getElementById('eemts-onboard-2fa-skip-btn').onclick = () => {
								routeContextEntry(ctxObj, { advanceWallSlide: true });
							};
							document.getElementById('eemts-onboard-2fa-verify-btn').onclick = async () => {
								showAuthError('');
								const tCode = (document.getElementById('eemts-onboard-2fa-code')?.value || '').trim();
								const vBtn = document.getElementById('eemts-onboard-2fa-verify-btn');
								vBtn.disabled = true;
								try {
									const enRes = await apiFetch('/auth/totp/enable', { method: 'POST', body: JSON.stringify({ code: tCode }) });
									const bCodes = Array.isArray(enRes.backupCodes) ? enRes.backupCodes : [];
									const bList = document.getElementById('eemts-onboard-2fa-backup-list');
									if (bList && bCodes.length) {
										bList.innerHTML = bCodes.map((c) => `<div class="col-6"><div class="px-2 py-1 rounded bg-white border text-center">${window.EEMTS_UI.escapeHtml(c)}</div></div>`).join('');
									}
									document.getElementById('eemts-onboard-2fa-form-area').style.display = 'none';
									document.getElementById('eemts-onboard-2fa-backup-wrap').style.display = 'block';
									document.getElementById('eemts-onboard-2fa-done-btn').onclick = () => {
										routeContextEntry(ctxObj, { advanceWallSlide: true });
									};
								} catch (e2) {
									showAuthError(e2.message || 'Invalid 6-digit code from your Authenticator App.');
								} finally {
									vBtn.disabled = false;
								}
							};
							return;
						} catch (eSetup) {}
					}
					routeContextEntry(ctxObj, { advanceWallSlide: true });
				}
			} catch (err) {
				if (err && err.pinSetupToken) pendingPinSetupToken = err.pinSetupToken;
				showAuthError(err.message);
			} finally {
				savePinBtn.disabled = false;
			}
		});

		document.getElementById('eemts-prof-totp-start-btn')?.addEventListener('click', async () => {
			try {
				const setupRes = await apiFetch('/auth/totp/setup', { method: 'POST', body: '{}' });
				const box = document.getElementById('eemts-prof-totp-setup-box');
				const secEl = document.getElementById('eemts-prof-totp-secret');
				const qrEl = document.getElementById('eemts-prof-totp-qr');
				if (secEl) secEl.textContent = setupRes.secret || '';
				if (qrEl && setupRes.otpauthUri && window.EEMTS_UI && typeof window.EEMTS_UI.renderQrCodeSvg === 'function') {
					qrEl.innerHTML = window.EEMTS_UI.renderQrCodeSvg(setupRes.otpauthUri, 168);
				}
				if (box) box.style.display = 'block';
				document.getElementById('eemts-prof-totp-disable-box').style.display = 'none';
				document.getElementById('eemts-prof-totp-code')?.focus();
			} catch (err) {
				if (window.EEMTS_UI) window.EEMTS_UI.toast(err.message || 'Unable to initialize Authenticator 2FA.', 'danger');
			}
		});

		document.getElementById('eemts-prof-totp-copy-btn')?.addEventListener('click', async () => {
			const sec = (document.getElementById('eemts-prof-totp-secret')?.textContent || '').trim();
			if (!sec) return;
			try {
				await navigator.clipboard.writeText(sec);
				if (window.EEMTS_UI) window.EEMTS_UI.toast('Setup key copied to clipboard.', 'success');
			} catch (e) {}
		});

		document.getElementById('eemts-prof-totp-confirm-btn')?.addEventListener('click', async () => {
			const code = (document.getElementById('eemts-prof-totp-code')?.value || '').trim();
			try {
				const enRes = await apiFetch('/auth/totp/enable', { method: 'POST', body: JSON.stringify({ code }) });
				const box = document.getElementById('eemts-prof-totp-setup-box');
				if (box) box.style.display = 'none';
				const badge2fa = document.getElementById('eemts-set-2fa-badge');
				if (badge2fa) badge2fa.textContent = 'Active';
				const disOpenBtn = document.getElementById('eemts-prof-totp-disable-open-btn');
				if (disOpenBtn) disOpenBtn.style.display = 'inline-flex';
				const bCodes = Array.isArray(enRes.backupCodes) ? enRes.backupCodes : [];
				const bBox = document.getElementById('eemts-prof-totp-backup-box');
				const bList = document.getElementById('eemts-prof-totp-backup-list');
				if (bBox && bList && bCodes.length) {
					bList.innerHTML = bCodes.map((c) => `<div class="col-6 col-sm-3"><div class="px-2 py-1 rounded bg-white border text-center">${window.EEMTS_UI.escapeHtml(c)}</div></div>`).join('');
					bBox.style.display = 'block';
				}
				if (window.EEMTS_UI) window.EEMTS_UI.toast('Authenticator App 2FA is now active on your account!', 'success');
			} catch (err) {
				if (window.EEMTS_UI) window.EEMTS_UI.toast(err.message || 'Invalid 6-digit code.', 'danger');
			}
		});

		document.getElementById('eemts-prof-totp-disable-open-btn')?.addEventListener('click', () => {
			const dBox = document.getElementById('eemts-prof-totp-disable-box');
			if (dBox) dBox.style.display = dBox.style.display === 'none' ? 'block' : 'none';
		});

		document.getElementById('eemts-prof-totp-disable-confirm-btn')?.addEventListener('click', async () => {
			const pin = (document.getElementById('eemts-prof-totp-disable-pin')?.value || '').trim();
			try {
				await apiFetch('/auth/totp/disable', { method: 'POST', body: JSON.stringify({ pin }) });
				document.getElementById('eemts-prof-totp-disable-box').style.display = 'none';
				document.getElementById('eemts-prof-totp-disable-open-btn').style.display = 'none';
				document.getElementById('eemts-prof-totp-backup-box').style.display = 'none';
				const badge2fa = document.getElementById('eemts-set-2fa-badge');
				if (badge2fa) badge2fa.textContent = 'Off';
				if (window.EEMTS_UI) window.EEMTS_UI.toast('Two-Factor Authenticator App has been disabled.', 'success');
			} catch (err) {
				if (window.EEMTS_UI) window.EEMTS_UI.toast(err.message || 'Unable to disable 2FA.', 'danger');
			}
		});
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
