(function () {
	'use strict';

	const gState = {
		current: null,
		history: [],
		selectedProgramId: 0,
		eventMonthFilter: 'ALL',
		eventStripStart: null,
		selectedEventDate: null,
		eventViewMode: 'carousel',
		eventStripMode: 'week',
		teamTab: 'board',
		teamStatusFilter: 'Current',
		directoryTab: 'continents',
		directorySearch: '',
		storySearch: '',
		storyFilter: 'all',
		pendingStoryFilter: null,
		storyMediaFilter: 'all',
		storyConsentFilter: 'all',
		storyProgramFilter: 0,
		storyNationFilter: 'ALL',
		storySort: 'newest',
		storyPageLimit: 24,
		storyRequest: { filter: 'all', seq: 0 },
		loadState: { loading: false, error: '' },
		selectedMember: null,
		initialized: false,
	};

	function esc(str) {
		return window.EEMTS_UI && window.EEMTS_UI.escapeHtml
			? window.EEMTS_UI.escapeHtml(str)
			: String(str == null ? '' : str)
				.replace(/&/g, '&amp;')
				.replace(/</g, '&lt;')
				.replace(/>/g, '&gt;')
				.replace(/"/g, '&quot;');
	}

	function fmtNum(n) {
		return Number(n || 0).toLocaleString();
	}

	function initials(name) {
		return String(name || 'EE')
			.trim()
			.split(/\s+/)
			.slice(0, 2)
			.map(function (p) { return p.charAt(0).toUpperCase(); })
			.join('');
	}

	function parseIsoDate(dateStr) {
		if (!dateStr) return null;
		const parts = String(dateStr).slice(0, 10).split('-');
		if (parts.length !== 3) return null;
		return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
	}

	function toIsoDate(dt) {
		const y = dt.getFullYear();
		const m = String(dt.getMonth() + 1).padStart(2, '0');
		const d = String(dt.getDate()).padStart(2, '0');
		return y + '-' + m + '-' + d;
	}

	function addDays(dt, n) {
		const copy = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
		copy.setDate(copy.getDate() + n);
		return copy;
	}

	function daysUntil(dateStr) {
		const target = parseIsoDate(dateStr);
		if (!target) return '';
		const now = new Date();
		now.setHours(0, 0, 0, 0);
		const diff = Math.round((target - now) / 86400000);
		if (diff < 0) return 'Ongoing';
		if (diff === 0) return 'Today';
		if (diff === 1) return 'Tomorrow';
		return 'In ' + diff + ' days';
	}

	function fmtDateRange(s, e) {
		if (!s) return 'Date TBA';
		const fmtOne = function (d) {
			const dt = parseIsoDate(d);
			if (!dt) return d;
			return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
		};
		if (!e || e === s) return fmtOne(s);
		return fmtOne(s) + ' – ' + fmtOne(e);
	}

	function fmtMonthLabel(ym) {
		if (!ym || ym === 'ALL') return 'All Upcoming';
		const parts = ym.split('-');
		if (parts.length !== 2) return ym;
		const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
		return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
	}

	function renderRealFlag(iso2, flagEmoji, nationName, sizeCls) {
		const cls = sizeCls || 'eemts-real-flag-sm';
		if (window.EEMTS_UI && typeof window.EEMTS_UI.renderFlagImg === 'function') {
			return window.EEMTS_UI.renderFlagImg(iso2, nationName, cls);
		}
		return '<span class="eemts-nation-flag-globe" aria-hidden="true">🌐</span>';
	}

	/**
	 * Prominent, Clean Training Program Logo Lockup (Logos Only — generous proportions,
	 * custom brand icon mark + distinctive wordmark in each program's official EEI Style Guide palette).
	 */
	function renderProminentProgramLogo(prog) {
		const name = String(prog.programName || 'EE Program');
		const prefix = String(prog.codePrefix || 'EE').toUpperCase();
		const primary = esc(prog.brandPrimary || '#003595');
		const accent = esc(prog.brandAccent || '#4f87a9');

		if (prog.logoUrl) {
			return '<img src="' + esc(prog.logoUrl) + '" alt="' + esc(name) + '" class="eemts-prog-logo-prominent" loading="lazy">';
		}

		// Program-specific icon glyph inside a 42x42 rounded brand badge + crisp wordmark
		let glyph = '<path d="M12 26 C17 17, 25 13, 32 12 C28 19, 21 25, 12 26 Z" fill="#ffffff"/>';
		if (prefix === 'HFK' || prefix === 'DSC') {
			glyph = '<circle cx="17" cy="15" r="3" fill="#ffffff"/><circle cx="26" cy="16" r="2.6" fill="#ffffff"/><path d="M11 28 C12 22, 22 22, 23 28 M21 28 C22 23, 30 23, 31 28" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" fill="none"/>';
		} else if (prefix === 'XEE' || prefix === 'EE4G' || prefix === 'FTK') {
			glyph = '<path d="M14 13 L28 27 M28 13 L14 27" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round"/><circle cx="21" cy="20" r="3.5" fill="' + accent + '"/>';
		} else if (prefix === 'WVR') {
			glyph = '<path d="M11 16 Q16 11, 21 16 T31 16 M11 23 Q16 18, 21 23 T31 23" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" fill="none"/>';
		} else if (prefix === 'FLP' || prefix === 'SYF') {
			glyph = '<rect x="13" y="12" width="16" height="18" rx="3" fill="none" stroke="#ffffff" stroke-width="2.4"/><line x1="17" y1="17" x2="25" y2="17" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/><line x1="17" y1="22" x2="23" y2="22" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>';
		} else if (prefix === 'PEE') {
			glyph = '<path d="M21 11 L21 31 M14 18 L28 18" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round"/>';
		}

		// Clean single-line or compact lockup name
		const shortWord = name.length > 18 ? prefix : name;
		const svgWidth = Math.max(138, Math.min(220, 62 + shortWord.length * 8.4));

		return '<svg class="eemts-prog-svg-prominent" viewBox="0 0 ' + svgWidth + ' 48" width="' + svgWidth + '" height="48" role="img" aria-label="' + esc(name) + '">'
			+ '<defs><linearGradient id="pg-' + esc(prefix) + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="' + primary + '"/><stop offset="100%" stop-color="' + accent + '"/></linearGradient></defs>'
			+ '<rect x="2" y="3" width="42" height="42" rx="12" fill="url(#pg-' + esc(prefix) + ')"/>'
			+ glyph
			+ '<text x="54" y="29" font-family="Open Sans" font-size="15.5" font-weight="700" letter-spacing="-0.2" fill="#231f20">' + esc(shortWord) + '</text>'
			+ '</svg>';
	}

	async function parseApiResponse(res) {
		let data = null;
		try {
			data = await res.json();
		} catch (e) {
			data = null;
		}
		if (!res.ok) {
			const msg = (data && (data.error || data.message)) || ('Request failed (' + res.status + ')');
			throw new Error(msg);
		}
		return data || {};
	}

	function getGovHeaders(nonce, method) {
		const auth = (window.EEMTS_Auth && typeof window.EEMTS_Auth.headers === 'function') ? window.EEMTS_Auth.headers(method || 'GET') : {};
		return Object.assign({ 'X-WP-Nonce': nonce || '' }, auth);
	}

	async function refreshRestNonceIfNeeded() {
		const cfg = window.EEMTS_CONFIG || {};
		try {
			const bRes = await fetch((cfg.restUrl || '/wp-json/eemts/v1') + '/bootstrap', {
				credentials: 'same-origin',
				cache: 'no-store',
				headers: getGovHeaders(cfg.nonce || cfg.restNonce || '')
			});
			const bData = await bRes.json();
			if (bData && bData.restNonce) {
				cfg.nonce = bData.restNonce;
				if (window.EEMTS_Auth) window.EEMTS_Auth.absorb(bData);
				return bData.restNonce;
			}
		} catch (e) {}
		return cfg.nonce || cfg.restNonce || '';
	}

	// Story forms and the database store conditional consent as 'context'; older payloads used 'conditional'.
	function isConditionalConsent(status) {
		return status === 'context' || status === 'conditional';
	}

	async function apiGet(path) {
		const cfg = window.EEMTS_CONFIG || {};
		const base = cfg.restUrl || '/wp-json/eemts/v1';
		let nonce = cfg.nonce || cfg.restNonce || '';
		let res = await fetch(base + path, {
			credentials: 'same-origin',
			cache: 'no-store',
			headers: getGovHeaders(nonce),
		});
		if (res.status === 403 || res.status === 401) {
			nonce = await refreshRestNonceIfNeeded();
			res = await fetch(base + path, {
				credentials: 'same-origin',
				cache: 'no-store',
				headers: getGovHeaders(nonce),
			});
		}
		return parseApiResponse(res);
	}

	async function apiPost(path, payload) {
		const cfg = window.EEMTS_CONFIG || {};
		const base = cfg.restUrl || '/wp-json/eemts/v1';
		let nonce = cfg.nonce || cfg.restNonce || '';
		let res = await fetch(base + path, {
			method: 'POST',
			credentials: 'same-origin',
			cache: 'no-store',
			headers: Object.assign({ 'Content-Type': 'application/json' }, getGovHeaders(nonce, 'POST')),
			body: JSON.stringify(payload || {}),
		});
		if (res.status === 403 || res.status === 401) {
			nonce = await refreshRestNonceIfNeeded();
			res = await fetch(base + path, {
				method: 'POST',
				credentials: 'same-origin',
				cache: 'no-store',
				headers: Object.assign({ 'Content-Type': 'application/json' }, getGovHeaders(nonce, 'POST')),
				body: JSON.stringify(payload || {}),
			});
		}
		return parseApiResponse(res);
	}

	/* React bridge: tells React screens (frontend/) that the hub's scope data or a stories-view request changed. */
	function emitGovernanceUpdated() {
		try {
			window.dispatchEvent(new CustomEvent('eemts:governance-updated', {
				detail: { scopeType: gState.current ? gState.current.scopeType : '', scopeKey: gState.current ? gState.current.scopeKey : '' }
			}));
		} catch (e) {}
	}

	function openStoryManagerFor(kind, code) {
		if (!window.EEMTS_Stories || typeof window.EEMTS_Stories.openStoryManager !== 'function') return;
		window.EEMTS_Stories.openStoryManager(
			kind,
			code,
			(t, c) => apiGet(`/stories/${t}/${encodeURIComponent(c)}`),
			null,
			null,
			() => { if (gState.current) loadScope(gState.current.scopeType, gState.current.scopeKey, false, true); },
			{},
			false
		);
	}

	function toast(msg, type) {
		if (window.EEMTS_UI && typeof window.EEMTS_UI.toast === 'function') {
			window.EEMTS_UI.toast(msg, type || 'success');
		}
	}

	function syncNationStockAndHfkButton(d) {
		const stockCard = document.getElementById('eemts-nation-stock-anchor');
		if (stockCard) {
			stockCard.classList.toggle('d-none', !d.showStock);
		}
		const hfkBtn = document.getElementById('eemts-hfk-approvals-btn');
		if (hfkBtn) {
			hfkBtn.classList.toggle('d-none', !(d.showStock && d.canApproveHfk));
		}
	}

	function initializeEventStrip(events) {
		const now = new Date();
		now.setHours(0, 0, 0, 0);
		let anchor = now;
		if (Array.isArray(events) && events.length > 0 && events[0].startDate) {
			const firstDt = parseIsoDate(events[0].startDate);
			if (firstDt && firstDt >= now) {
				anchor = firstDt;
			}
		}
		gState.eventStripStart = addDays(anchor, -3);
		gState.selectedEventDate = null; // null = show all upcoming by default; clicking a day filters to that day
		gState.eventMonthFilter = 'ALL';
	}

	async function loadScope(scopeType, scopeKey, pushHistory, keepProgramFilter) {
		const root = document.getElementById('eemts-governance-root');
		if (!root) return;

		if (pushHistory && gState.current) {
			gState.history.push({
				scopeType: gState.current.scopeType,
				scopeKey: gState.current.scopeKey,
				displayName: gState.current.displayName,
			});
		}
		if (!keepProgramFilter) {
			gState.selectedProgramId = 0;
		}
		gState.loadState = { loading: true, error: '' };
		emitGovernanceUpdated();

		root.innerHTML = ''
			+ '<div class="eemts-card p-4 mb-4"><div class="eemts-skel eemts-skel-lg mb-2" style="width:38%;"></div><div class="eemts-skel" style="width:55%;"></div></div>'
			+ '<div class="row g-3 g-md-4 mb-4">'
			+ '<div class="col-6 col-md-3"><div class="eemts-mini-kpi"><div class="eemts-skel mb-2" style="width:36px;height:36px;border-radius:10px;"></div><div class="eemts-skel eemts-skel-lg mb-2" style="width:50%;"></div><div class="eemts-skel" style="width:75%;"></div></div></div>'.repeat(4)
			+ '</div>'
			+ '<div class="eemts-card p-4 mb-4"><div class="eemts-skel eemts-skel-lg mb-3" style="width:28%;"></div><div class="eemts-skel" style="height:84px;border-radius:14px;"></div></div>';

		try {
			const params = [];
			if (scopeType && scopeKey) {
				params.push('scope_type=' + encodeURIComponent(scopeType));
				params.push('scope_key=' + encodeURIComponent(scopeKey));
			}
			if (gState.selectedProgramId > 0) {
				params.push('program_id=' + encodeURIComponent(gState.selectedProgramId));
			}
			const qs = params.length ? ('?' + params.join('&')) : '';
			const data = await apiGet('/governance' + qs);
			gState.current = data;
			gState.loadState = { loading: false, error: '' };
			try {
				window.dispatchEvent(new CustomEvent('eemts:scope-changed', {
					detail: { scopeType: data.scopeType, scopeKey: data.scopeKey, source: 'governance' }
				}));
			} catch (evErr) {}
			initializeEventStrip(data.upcoming || []);
			gState.storyFilter = 'all';
			if (data.scopeType === 'global') {
				gState.directoryTab = 'continents';
			} else if (data.scopeType === 'continent') {
				gState.directoryTab = 'regions';
			}

			const activeTitle = data.displayName || (data.scopeType.charAt(0).toUpperCase() + data.scopeType.slice(1));
			if (!gState.history.length) {
				const tabLabel = document.getElementById('eemts-tab-governance-label');
				if (tabLabel) tabLabel.textContent = activeTitle;
				const mbnLabel = document.getElementById('eemts-mbn-governance-label');
				if (mbnLabel) mbnLabel.textContent = activeTitle;
			}

			syncNationStockAndHfkButton(data);
			renderBreadcrumbs();
			renderGovernanceView();
			emitGovernanceUpdated();
			if (window.EEMTS_CalendarHub && typeof window.EEMTS_CalendarHub.refresh === 'function') {
				window.EEMTS_CalendarHub.refresh();
			}
			try {
				const u = new URL(window.location.href);
				u.searchParams.set('scope', data.scopeType);
				u.searchParams.set('key', data.scopeKey);
				window.history.replaceState({}, '', u.toString());
			} catch (e) {}
			if (window.lucide && typeof window.lucide.createIcons === 'function') {
				window.lucide.createIcons({ root: root });
			}
		} catch (err) {
			root.innerHTML = '<div class="eemts-card p-4 text-danger small">Unable to load ministry workspace: ' + esc(err.message) + '</div>';
			gState.loadState = { loading: false, error: String(err && err.message ? err.message : 'Request failed') };
			emitGovernanceUpdated();
		}
	}

	function renderBreadcrumbs() {
		const el = document.getElementById('eemts-gov-breadcrumb');
		if (!el) return;
		if (!gState.history.length) {
			el.classList.add('d-none');
			el.innerHTML = '';
			return;
		}
		el.classList.remove('d-none');
		const items = gState.history.map(function (h, idx) {
			return '<button type="button" class="eemts-gov-crumb-btn" data-crumb-idx="' + idx + '">' + esc(h.displayName) + '</button>';
		});
		items.push('<span class="eemts-gov-crumb-current">' + esc(gState.current.displayName) + '</span>');
		el.innerHTML = items.join('<span class="eemts-gov-crumb-sep">/</span>');
	}

	function getScopeEyebrow(scopeType) {
		if (scopeType === 'nation') return 'NATIONAL MINISTRY';
		if (scopeType === 'region') return 'REGIONAL MINISTRY';
		if (scopeType === 'continent') return 'CONTINENTAL MINISTRY';
		return 'GLOBAL MINISTRY';
	}

	function renderHeroAndKpis(d) {
		const p = d.profile || {};
		const isNation = d.scopeType === 'nation';
		const scopeEyebrow = getScopeEyebrow(d.scopeType);

		const scopeNameLow = String(d.displayName || '').trim().toLowerCase();
		let globeSvg = '';
		if (d.scopeType === 'continent') {
			let contPath = 'M21 12 L28 13 L32 20 L29 31 L24 37 L20 32 L18 22 L15 18 Z'; // Africa default
			if (scopeNameLow.indexOf('asia') !== -1) {
				contPath = 'M13 16 L24 12 L36 15 L38 25 L31 32 L23 30 L17 24 Z';
			} else if (scopeNameLow.indexOf('europe') !== -1) {
				contPath = 'M15 24 L19 15 L29 12 L34 18 L28 25 L20 27 Z';
			} else if (scopeNameLow.indexOf('north america') !== -1) {
				contPath = 'M11 13 L25 11 L30 19 L23 27 L19 34 L14 23 Z';
			} else if (scopeNameLow.indexOf('latin') !== -1 || scopeNameLow.indexOf('south america') !== -1) {
				contPath = 'M18 11 L27 14 L32 22 L26 36 L21 38 L19 25 Z';
			} else if (scopeNameLow.indexOf('oceania') !== -1 || scopeNameLow.indexOf('pacific') !== -1) {
				contPath = 'M13 21 L24 18 L28 27 L18 31 Z M32 29 L37 31 L34 35 Z';
			}
			globeSvg = ''
				+ '<div class="eemts-gov-globe-badge is-continent" title="Continent: ' + esc(d.displayName) + '" aria-hidden="true">'
				+ '<svg viewBox="0 0 48 48" width="34" height="34" fill="none">'
				+ '  <defs><linearGradient id="eeContGrad" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#003595"/><stop offset="100%" stop-color="#34635c"/></linearGradient></defs>'
				+ '  <rect x="5" y="5" width="38" height="38" rx="11" fill="#ebf0f9" stroke="#cfe0f5" stroke-width="1.4"/>'
				+ '  <line x1="5" y1="18" x2="43" y2="18" stroke="#d6e2f5" stroke-width="1"/>'
				+ '  <line x1="5" y1="30" x2="43" y2="30" stroke="#d6e2f5" stroke-width="1"/>'
				+ '  <line x1="18" y1="5" x2="18" y2="43" stroke="#d6e2f5" stroke-width="1"/>'
				+ '  <line x1="30" y1="5" x2="30" y2="43" stroke="#d6e2f5" stroke-width="1"/>'
				+ '  <path d="' + contPath + '" fill="url(#eeContGrad)" stroke="#ffffff" stroke-width="1.2" stroke-linejoin="round"/>'
				+ '</svg>'
				+ '</div>';
		} else if (d.scopeType === 'region') {
			globeSvg = ''
				+ '<div class="eemts-gov-globe-badge is-region" title="Region: ' + esc(d.displayName) + '" aria-hidden="true">'
				+ '<svg viewBox="0 0 48 48" width="34" height="34" fill="none">'
				+ '  <rect x="5" y="5" width="38" height="38" rx="11" fill="#eef5f4" stroke="#cde3df" stroke-width="1.4"/>'
				+ '  <path d="M10 31 Q18 22 25 26 T38 17" stroke="#81a7a1" stroke-width="2" stroke-dasharray="3 2" fill="none"/>'
				+ '  <line x1="16" y1="20" x2="25" y2="27" stroke="#003595" stroke-width="1.6"/>'
				+ '  <line x1="25" y1="27" x2="33" y2="18" stroke="#003595" stroke-width="1.6"/>'
				+ '  <circle cx="16" cy="20" r="4" fill="#003595" stroke="#ffffff" stroke-width="1.5"/>'
				+ '  <circle cx="25" cy="27" r="4.5" fill="#34635c" stroke="#ffffff" stroke-width="1.5"/>'
				+ '  <circle cx="33" cy="18" r="4" fill="#d3b337" stroke="#ffffff" stroke-width="1.5"/>'
				+ '</svg>'
				+ '</div>';
		} else {
			globeSvg = ''
				+ '<div class="eemts-gov-globe-badge is-global" title="Global Ministry" aria-hidden="true">'
				+ '<svg viewBox="0 0 48 48" width="34" height="34" fill="none">'
				+ '  <defs>'
				+ '    <radialGradient id="eeEarthOcean" cx="35%" cy="30%" r="70%">'
				+ '      <stop offset="0%" stop-color="#3b82f6"/>'
				+ '      <stop offset="55%" stop-color="#003595"/>'
				+ '      <stop offset="100%" stop-color="#001f5c"/>'
				+ '    </radialGradient>'
				+ '  </defs>'
				+ '  <circle cx="24" cy="24" r="19" fill="url(#eeEarthOcean)"/>'
				+ '  <!-- Realistic Continents -->'
				+ '  <path d="M11 14 C14 11, 18 12, 19 16 C18 19, 15 21, 16 24 C19 26, 20 31, 17 35 C15 33, 14 28, 12 24 C10 20, 9 17, 11 14 Z" fill="#52b788" opacity="0.92"/>'
				+ '  <path d="M23 11 C28 10, 34 12, 37 16 C35 20, 32 21, 30 23 C33 26, 32 33, 28 36 C25 34, 24 29, 25 25 C22 22, 21 15, 23 11 Z" fill="#74c69d" opacity="0.92"/>'
				+ '  <path d="M33 29 C36 28, 39 30, 38 33 C36 35, 33 34, 33 29 Z" fill="#74c69d" opacity="0.92"/>'
				+ '  <!-- Meridian & Latitude Gloss -->'
				+ '  <ellipse cx="24" cy="24" rx="10" ry="19" stroke="#ffffff" stroke-opacity="0.24" stroke-width="1"/>'
				+ '  <path d="M6 24 H42" stroke="#ffffff" stroke-opacity="0.22" stroke-width="1"/>'
				+ '  <circle cx="24" cy="24" r="19" stroke="#93c5fd" stroke-opacity="0.45" stroke-width="1.2"/>'
				+ '</svg>'
				+ '</div>';
		}

		const visualBadge = isNation
			? renderRealFlag(d.iso2, d.flagEmoji, d.displayName, 'eemts-real-flag-hero')
			: globeSvg;

		const metaPills = [];
		if (isNation) {
			metaPills.push('<span class="eemts-badge-blue">' + esc(p.multiplyingStatus || 'Emerging Nation') + (p.multiplyingYear ? ' &middot; ' + esc(p.multiplyingYear) : '') + '</span>');
			if (p.eeStartedYear) metaPills.push('<span class="eemts-soft-badge">EE Since ' + esc(p.eeStartedYear) + '</span>');
			metaPills.push('<span class="eemts-badge-green-soft">' + esc(p.govRegStatus || 'Registered NGO / FBO') + (p.govRegYear ? ' &middot; ' + esc(p.govRegYear) : '') + '</span>');
			if (p.govRegNumber) metaPills.push('<span class="eemts-soft-badge">Ref: ' + esc(p.govRegNumber) + '</span>');
		} else {
			metaPills.push('<span class="eemts-badge-blue">' + fmtNum((d.nations || []).length) + ' Nations</span>');
			if (d.scopeType === 'global') {
				metaPills.push('<span class="eemts-badge-green-soft">' + fmtNum((d.continents || []).length) + ' Continents</span>');
			} else if (d.scopeType === 'continent') {
				metaPills.push('<span class="eemts-badge-green-soft">' + fmtNum((d.regions || []).length) + ' Regions</span>');
			}
			(d.scopeLeaders || []).forEach(function (ldr) {
				metaPills.push('<span class="eemts-soft-badge">' + esc(ldr.role) + ': ' + esc(ldr.name) + '</span>');
			});
		}

		const actionBtns = [];
		if (isNation && d.nationalDirector) {
			const nd = d.nationalDirector;
			const avThumb = nd.avatarUrl
				? '<img src="' + esc(nd.avatarUrl) + '" alt="' + esc(nd.fullName) + '" class="eemts-nd-btn-avatar">'
				: '<span class="eemts-nd-btn-initials">' + esc(initials(nd.fullName)) + '</span>';
			actionBtns.push(
				'<button type="button" class="btn btn-sm eemts-btn-light-blue fw-semibold d-inline-flex align-items-center gap-2" id="eemts-gov-nd-profile-btn">'
				+ avThumb
				+ '<span>National Director: ' + esc(nd.fullName) + '</span>'
				+ '</button>'
			);
		}
		if (d.canEdit && isNation) {
			actionBtns.push(
				'<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="eemts-gov-edit-profile-btn">'
				+ '<i data-lucide="pencil" class="eemts-icon-xs me-1"></i> Edit Status &amp; Registration'
				+ '</button>'
			);
		}

		const s = d.stats || {};
		const kpiItems = [
			{ icon: 'presentation', value: fmtNum(s.workshopsTotal), label: fmtNum(s.workshopsCompleted) + ' completed workshops' },
			{ icon: 'users', value: fmtNum(s.leadersEquipped), label: fmtNum(s.churchesMobilized) + ' local churches mobilized' },
			{ icon: 'church', value: fmtNum(s.implTotal), label: fmtNum(s.implOngoing) + ' ongoing · ' + fmtNum(s.implGraduated) + ' graduated' },
			{ icon: 'book-open-check', value: fmtNum(s.participantsReached), label: fmtNum(s.storiesCount) + ' stories captured' },
		];

		return ''
			+ '<section class="eemts-card p-4 mb-4">'
			+ '  <div class="d-flex flex-wrap justify-content-between align-items-center gap-3">'
			+ '    <div class="d-flex flex-wrap align-items-center gap-3">'
			+        visualBadge
			+ '      <div>'
			+ '        <div class="eemts-section-eyebrow mb-1">' + scopeEyebrow + '</div>'
			+ '        <h2 class="eemts-gov-title mb-2">' + esc(d.displayName) + '</h2>'
			+ '        <div class="d-flex flex-wrap gap-2">' + metaPills.join('') + '</div>'
			+ '      </div>'
			+ '    </div>'
			+ '    <div class="d-flex flex-wrap align-items-center gap-2">' + actionBtns.join('') + '</div>'
			+ '  </div>'
			+ '</section>'
			+ '<div class="row g-3 g-md-4 mb-4">'
			+ kpiItems.map(function (k) {
				return '<div class="col-6 col-md-3">'
					+ '<div class="eemts-mini-kpi">'
					+ '  <div class="eemts-mini-kpi-icon"><i data-lucide="' + k.icon + '" class="eemts-icon-md"></i></div>'
					+ '  <div class="eemts-mini-kpi-val">' + k.value + '</div>'
					+ '  <div class="eemts-mini-kpi-lbl">' + esc(k.label) + '</div>'
					+ '</div>'
					+ '</div>';
			}).join('')
			+ '</div>';
	}

	/**
	 * Upcoming Events Card (Benchmark Calendar-Strip + Soft Tinted Event Cards Design)
	 */
	function renderUpcomingEventsCard(d) {
		const allEvents = Array.isArray(d.upcoming) ? d.upcoming : [];
		const todayDt = new Date();
		todayDt.setHours(0, 0, 0, 0);
		const todayIso = toIsoDate(todayDt);
		const currentActualYm = todayDt.getFullYear() + '-' + String(todayDt.getMonth() + 1).padStart(2, '0');

		if (!gState.eventStripStart) {
			gState.eventStripStart = addDays(todayDt, -3);
		}

		const focusDt = gState.selectedEventDate ? (parseIsoDate(gState.selectedEventDate) || gState.eventStripStart) : gState.eventStripStart;

		// Top Horizontal 12-Month Bar (No 'All' option; current calendar month is color-coded)
		const curYear = focusDt.getFullYear();
		const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
		const monthTabsHtml = monthNames.map(function (mName, mIdx) {
			const ym = curYear + '-' + String(mIdx + 1).padStart(2, '0');
			const isAct = gState.eventMonthFilter === ym;
			const isActualCur = ym === currentActualYm;
			return '<button type="button" class="eemts-cal-month-tab' + (isAct ? ' is-active' : '') + (isActualCur ? ' is-current-month' : '') + '" data-gov-month="' + ym + '">' + mName + '</button>';
		}).join('');

		// Map events by ISO date for dot indicators & date-strip selection
		const eventsByDate = {};
		allEvents.forEach(function (ev) {
			const k = String(ev.startDate || '').slice(0, 10);
			if (k) {
				eventsByDate[k] = (eventsByDate[k] || 0) + 1;
			}
		});

		const stripStart = gState.eventStripStart;
		const dayCols = [];
		for (let i = 0; i < 7; i++) {
			const dt = addDays(stripStart, i);
			const iso = toIsoDate(dt);
			const wd = dt.toLocaleDateString('en-US', { weekday: 'short' });
			const isWknd = (dt.getDay() === 0 || dt.getDay() === 6);
			const dd = String(dt.getDate()).padStart(2, '0');
			const hasEvents = Boolean(eventsByDate[iso]);
			const isActiveDate = gState.selectedEventDate ? (gState.selectedEventDate === iso) : (iso === todayIso);
			const isToday = iso === todayIso;

			dayCols.push(
				'<button type="button" class="eemts-cal-day-pill' + (isActiveDate ? ' is-selected' : '') + (isToday ? ' is-today' : '') + (isWknd ? ' is-weekend' : '') + (hasEvents ? ' has-events' : '') + '" data-cal-day="' + iso + '" title="' + (isToday ? 'Today (' + iso + ')' : iso) + '">'
				+ '  <span class="eemts-cal-day-wd">' + (isToday ? 'Today' : esc(wd)) + '</span>'
				+ '  <span class="eemts-cal-day-num eemts-tabular">' + esc(dd) + '</span>'
				+ '  <span class="eemts-cal-day-dot" aria-hidden="true"></span>'
				+ '</button>'
			);
		}
		const stripHtml = '<div class="eemts-cal-strip-shell mb-4">'
			+ '<div class="eemts-cal-strip-row">'
			+ '  <button type="button" class="eemts-cal-nav-arrow" id="eemts-gov-ev-prev" aria-label="Previous week"><i data-lucide="chevron-left" class="eemts-icon-sm"></i></button>'
			+ '  <div class="eemts-cal-days-grid" id="eemts-gov-cal-days">' + dayCols.join('') + '</div>'
			+ '  <button type="button" class="eemts-cal-nav-arrow" id="eemts-gov-ev-next" aria-label="Next week"><i data-lucide="chevron-right" class="eemts-icon-sm"></i></button>'
			+ '</div>'
			+ '</div>';

		const weekStartIso = toIsoDate(gState.eventStripStart);
		const weekEndIso = toIsoDate(addDays(gState.eventStripStart, 6));
		const maxOngoingAgeIso = toIsoDate(addDays(todayDt, -120));

		let filtered = allEvents;
		if (gState.selectedEventDate) {
			filtered = allEvents.filter(function (e) {
				const s = String(e.startDate || '').slice(0, 10);
				const en = String(e.endDate || s).slice(0, 10);
				return s <= gState.selectedEventDate && en >= gState.selectedEventDate && (s >= maxOngoingAgeIso || s === gState.selectedEventDate);
			});
		} else if (gState.eventMonthFilter !== 'ALL') {
			filtered = allEvents.filter(function (e) {
				return String(e.startDate || '').startsWith(gState.eventMonthFilter) || String(e.endDate || '').startsWith(gState.eventMonthFilter);
			});
		} else {
			const activeAndFuture = allEvents.filter(function (e) {
				const s = String(e.startDate || '').slice(0, 10);
				const en = String(e.endDate || s).slice(0, 10);
				const st = String(e.status || '');
				return en >= todayIso && st !== 'Completed' && st !== 'Graduated' && s >= maxOngoingAgeIso;
			});
			const liveTodayList = [];
			const thisWeekList = [];
			const futureList = [];
			activeAndFuture.forEach(function (ev) {
				const s = String(ev.startDate || '').slice(0, 10);
				const en = String(ev.endDate || s).slice(0, 10);
				if (s <= todayIso && en >= todayIso) {
					liveTodayList.push(ev);
				} else if (s >= weekStartIso && s <= weekEndIso) {
					thisWeekList.push(ev);
				} else {
					futureList.push(ev);
				}
			});
			const prioritized = [].concat(liveTodayList, thisWeekList, futureList);
			filtered = prioritized.length > 0 ? prioritized : allEvents.slice(-16);
		}

		const displaySlice = filtered.slice(0, 28);
		const isCarousel = gState.eventViewMode !== 'list';

		const getToneClass = function (ev) {
			const st = String(ev.status || '');
			const isDone = st === 'Completed' || st === 'Graduated';
			if (ev.eventKind === 'pinned') return 'is-tone-pinned';
			if (isDone) return 'is-tone-milestone';
			if (ev.eventKind === 'implementation') return 'is-tone-implementation';
			return 'is-tone-workshop';
		};

		let bodyHtml = '';
		if (!displaySlice.length) {
			bodyHtml = '<div class="eemts-gov-empty">No workshops or implementations scheduled for this selection. Click <strong>Today</strong> or <strong>All Dates</strong> to view active events.</div>';
		} else if (!isCarousel) {
			const listRows = displaySlice.slice(0, 8).map(function (ev) {
				const absIdx = allEvents.indexOf(ev);
				const sIso = String(ev.startDate || '').slice(0, 10);
				const eIso = String(ev.endDate || sIso).slice(0, 10);
				const sDt = parseIsoDate(sIso);
				const eDt = parseIsoDate(eIso);
				const toneCls = getToneClass(ev);
				const diffDays = (sDt && eDt) ? Math.max(1, Math.round((eDt - sDt) / 86400000) + 1) : 1;
				const durLabel = diffDays === 1 ? '1 day' : (diffDays + ' days');
				const startShort = sDt ? sDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : sIso;
				const endShort = (eDt && eIso !== sIso)
					? eDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
					: (sDt ? String(sDt.getFullYear()) : '');
				const nationBadge = ev.nationName ? renderRealFlag(ev.iso2, ev.flagEmoji, ev.nationName, 'eemts-real-flag-xs') + '<span class="small fw-semibold text-dark">' + esc(ev.nationName) + '</span>' : '';
				const metricTxt = ev.detailMetric || (ev.eventKind === 'workshop' ? 'Training Workshop' : 'Church Implementation');

				return '<div class="eemts-cal-list-row ' + toneCls + '" data-open-ev-idx="' + absIdx + '" role="button" tabindex="0">'
					+ '  <div class="eemts-cal-list-date eemts-tabular">'
					+ '    <div class="fw-bold eemts-text-blue">' + esc(startShort) + '</div>'
					+ '    <div class="text-muted" style="font-size:0.7rem;">to</div>'
					+ '    <div class="fw-semibold text-dark">' + esc(endShort) + '</div>'
					+ '  </div>'
					+ '  <div class="eemts-cal-list-meta">'
					+ '    <div class="d-flex align-items-center gap-1 text-muted small mb-1">'
					+ '      <i data-lucide="users" class="eemts-icon-xs flex-shrink-0"></i>'
					+ '      <span class="text-truncate">' + esc(metricTxt) + '</span>'
					+ '    </div>'
					+ '    <div class="d-flex align-items-center gap-1 text-muted small text-truncate">'
					+ '      <i data-lucide="map-pin" class="eemts-icon-xs flex-shrink-0"></i>'
					+ '      <span class="text-truncate">' + esc(ev.location || ev.nationName || 'National Venue') + ' &middot; ' + esc(durLabel) + '</span>'
					+ '    </div>'
					+ '  </div>'
					+ '  <div class="eemts-cal-list-main">'
					+ '    <div class="d-flex align-items-center gap-2 mb-1">'
					+ '      <span class="eemts-cal-list-title text-truncate" title="' + esc(ev.title) + '">' + esc(ev.title) + '</span>'
					+ '    </div>'
					+ '    <div class="d-flex flex-wrap align-items-center gap-2">'
					+        nationBadge
					+ '      <span class="eemts-cal-prog-pill">'
					+ '        <span>' + esc(ev.programName) + '</span>'
					+ '      </span>'
					+ '    </div>'
					+ '  </div>'
					+ '  <div class="eemts-cal-list-action">'
					+ '    <span class="eemts-cal-more-btn" aria-label="Inspect"><i data-lucide="arrow-up-right" class="eemts-icon-sm"></i></span>'
					+ '  </div>'
					+ '</div>';
			}).join('');
			bodyHtml = '<div class="d-flex flex-column gap-2">' + listRows + '</div>';
		} else {
			const cards = displaySlice.map(function (ev) {
				const absIdx = allEvents.indexOf(ev);
				const sIso = String(ev.startDate || '').slice(0, 10);
				const eIso = String(ev.endDate || sIso).slice(0, 10);
				const sDt = parseIsoDate(sIso);
				const eDt = parseIsoDate(eIso);
				const toneCls = getToneClass(ev);
				const startShort = sDt ? sDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : sIso;
				const endShort = (eDt && eIso !== sIso)
					? ' – ' + eDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
					: '';
				const nationBadge = ev.nationName ? '<span class="eemts-nation-badge">' + renderRealFlag(ev.iso2, ev.flagEmoji, ev.nationName, 'eemts-real-flag-xs') + '<span>' + esc(ev.nationName) + '</span></span>' : '';
				const metricTxt = ev.detailMetric || (ev.eventKind === 'workshop' ? 'Training Workshop' : 'Church Implementation');

				return '<article class="eemts-cal-event-card ' + toneCls + '" data-open-ev-idx="' + absIdx + '" role="button" tabindex="0">'
					+ '  <div>'
					+ '    <div class="d-flex justify-content-between align-items-center gap-2 mb-3">'
					+ '      <span class="eemts-cal-white-date-pill eemts-tabular">'
					+ '        <i data-lucide="calendar" class="eemts-icon-xs"></i>'
					+ '        <span>' + esc(startShort) + esc(endShort) + '</span>'
					+ '      </span>'
					+ '    </div>'
					+ '    <h6 class="eemts-cal-event-title mb-2" title="' + esc(ev.title) + '">' + esc(ev.title) + '</h6>'
					+ '    <div class="eemts-cal-event-sub mb-3">'
					+        (ev.location ? '<span>' + esc(ev.location) + '</span> &middot; ' : '') + '<span>' + esc(metricTxt) + '</span>'
					+ '    </div>'
					+ '  </div>'
					+ '  <div class="d-flex justify-content-between align-items-center gap-2 pt-2 border-top border-light-subtle">'
					+ '    <span class="eemts-cal-prog-pill text-truncate">'
					+ '      <span class="text-truncate">' + esc(ev.programName) + '</span>'
					+ '    </span>'
					+      nationBadge
					+ '  </div>'
					+ '</article>';
			}).join('');
			bodyHtml = '<div class="eemts-cal-events-scroller" id="eemts-gov-events-scroller">' + cards + '</div>';
		}

		const carouselArrowsHtml = isCarousel
			? '<div class="btn-group btn-group-sm flex-shrink-0" id="eemts-gov-ev-carousel-arrows" role="group" aria-label="Scroll Events">'
				+ '<button type="button" class="btn eemts-btn-outline px-2" id="eemts-gov-ev-scroll-left" title="Scroll Backward"><i data-lucide="arrow-left" class="eemts-icon-xs"></i></button>'
				+ '<button type="button" class="btn eemts-btn-outline px-2" id="eemts-gov-ev-scroll-right" title="Scroll Forward"><i data-lucide="arrow-right" class="eemts-icon-xs"></i></button>'
				+ '</div>'
			: '';

		return '<section class="eemts-card p-4 mb-4" aria-label="Upcoming Events">'
			+ '  <div class="eemts-cal-months-bar mb-3" role="tablist" aria-label="Select Month">' + monthTabsHtml + '</div>'
			+    stripHtml
			+ '  <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">'
			+ '    <div class="d-flex align-items-center gap-2 flex-wrap">'
			+ '      <span class="eemts-cal-header-icon"><i data-lucide="calendar" class="eemts-icon-sm"></i></span>'
			+ '      <h5 class="eemts-card-title mb-0">Schedule Overview</h5>'
			+ '      <span class="eemts-soft-badge">' + fmtNum(filtered.length) + ' Event' + (filtered.length === 1 ? '' : 's') + '</span>'
			+ '    </div>'
			+ '    <div class="d-flex align-items-center gap-2 flex-wrap eemts-ev-toolbar-wrap">'
			+ '      <div class="d-flex align-items-center gap-2 eemts-ev-primary-controls">'
			+ '        <button type="button" class="btn btn-sm eemts-btn-light-blue fw-semibold" id="eemts-gov-ev-today-btn" title="Jump to Today / Current Events">Today</button>'
			+ '        <div class="eemts-view-switcher" role="group" aria-label="Events Layout Mode">'
			+ '          <button type="button" class="eemts-view-btn' + (!isCarousel ? ' is-active' : '') + '" data-gov-ev-view="list"><i data-lucide="list" class="eemts-icon-xs"></i> <span>List</span></button>'
			+ '          <button type="button" class="eemts-view-btn' + (isCarousel ? ' is-active' : '') + '" data-gov-ev-view="carousel"><i data-lucide="columns-3" class="eemts-icon-xs"></i> <span>Carousel</span></button>'
			+ '        </div>'
			+ '      </div>'
			+ '      <div class="d-flex align-items-center gap-2 eemts-ev-secondary-controls">'
			+          carouselArrowsHtml
			+ '        <button type="button" class="btn btn-sm eemts-btn-outline fw-semibold d-inline-flex align-items-center gap-1" id="eemts-gov-open-calendar-btn">'
			+ '          <span>Calendar</span><i data-lucide="arrow-up-right" class="eemts-icon-xs"></i>'
			+ '        </button>'
			+ '      </div>'
			+ '    </div>'
			+ '  </div>'
			+    bodyHtml
			+ '</section>';
	}

	function renderTrainingProgramsLogoStrip(d) {
		const progs = d.trainingPrograms || [];
		const selectedId = Number(gState.selectedProgramId || 0);
		const activeProg = selectedId > 0 ? progs.find(function (p) { return Number(p.programId) === selectedId; }) : null;

		const headerActions = [];
		if (activeProg) {
			headerActions.push('<span class="eemts-badge-blue">' + esc(activeProg.programName) + '</span>');
			headerActions.push('<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="eemts-gov-prog-clear">All Programs</button>');
		}
		if (d.canManagePrograms) {
			headerActions.push('<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="eemts-gov-manage-progs-btn"><i data-lucide="layers" class="eemts-icon-xs me-1"></i> Offered Programs</button>');
		}

		if (!progs.length) {
			if (d.scopeType !== 'nation') return '';
			return ''
				+ '<section class="eemts-card p-4 p-md-5 mb-4">'
				+ '  <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">'
				+ '    <div><h5 class="eemts-card-title mb-0">Offered Training Programs</h5></div>'
				+ '    <div class="d-flex gap-2">' + headerActions.join('') + '</div>'
				+ '  </div>'
				+ '  <div class="eemts-gov-empty">No offered training programs selected yet.</div>'
				+ '</section>';
		}

		const logoButtons = progs.map(function (p) {
			const isSelected = Number(p.programId) === selectedId;
			return '<button type="button" class="eemts-prog-logo-prominent-btn' + (isSelected ? ' is-selected' : '') + '" data-filter-prog-id="' + Number(p.programId) + '" title="' + esc(p.programName) + '" aria-label="' + esc(p.programName) + '">'
				+ renderProminentProgramLogo(p)
				+ '</button>';
		}).join('');

		return ''
			+ '<section class="eemts-card p-4 p-md-5 mb-4">'
			+ '  <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">'
			+ '    <div>'
			+ '      <h5 class="eemts-card-title mb-0">Offered Training Programs</h5>'
			+ '    </div>'
			+ '    <div class="d-flex align-items-center gap-2 flex-wrap">' + headerActions.join('') + '</div>'
			+ '  </div>'
			+ '  <div class="eemts-prog-logo-showcase">' + logoButtons + '</div>'
			+ '</section>';
	}

	function renderDirectorySection(d) {
		if (d.scopeType === 'nation') return '';
		const isGlobal = d.scopeType === 'global';
		const isContinent = d.scopeType === 'continent';
		const q = String(gState.directorySearch || '').trim().toLowerCase();

		let switcher = '';
		if (isGlobal) {
			switcher = '<div class="eemts-seg-pills">'
				+ '<button type="button" class="eemts-seg-pill' + (gState.directoryTab === 'continents' ? ' is-active' : '') + '" data-dir-tab="continents">Continents (' + (d.continents || []).length + ')</button>'
				+ '<button type="button" class="eemts-seg-pill' + (gState.directoryTab === 'nations' ? ' is-active' : '') + '" data-dir-tab="nations">Nations (' + (d.nations || []).length + ')</button>'
				+ '</div>';
		} else if (isContinent) {
			switcher = '<div class="eemts-seg-pills">'
				+ '<button type="button" class="eemts-seg-pill' + (gState.directoryTab === 'regions' ? ' is-active' : '') + '" data-dir-tab="regions">Regions (' + (d.regions || []).length + ')</button>'
				+ '<button type="button" class="eemts-seg-pill' + (gState.directoryTab === 'nations' ? ' is-active' : '') + '" data-dir-tab="nations">Nations (' + (d.nations || []).length + ')</button>'
				+ '</div>';
		}

		const searchBox = '<input type="search" id="eemts-gov-dir-search" class="form-control form-control-sm eemts-pill-input" style="width:210px;" placeholder="Filter directory..." value="' + esc(gState.directorySearch || '') + '">';

		let grid = '';
		if (isGlobal && gState.directoryTab === 'continents') {
			const filteredCts = (d.continents || []).filter(function (ct) {
				return !q || String(ct.continentName || '').toLowerCase().indexOf(q) !== -1;
			});
			grid = filteredCts.length
				? '<div class="row g-3">' + filteredCts.map(function (ct) {
					return '<div class="col-12 col-md-6 col-xl-4">'
						+ '<article class="eemts-gov-dir-card h-100" data-open-scope="continent" data-scope-key="' + esc(ct.continentName) + '">'
						+ '  <div class="d-flex justify-content-between align-items-center mb-2">'
						+ '    <div class="eemts-gov-flag-ribbon is-sm">' + (ct.flags || []).map(function (f) { return renderRealFlag(f.iso2, f.flagEmoji, f.name, 'eemts-real-flag-ribbon-sm'); }).join('') + '</div>'
						+ '    <span class="eemts-badge-blue">' + fmtNum(ct.nationsCount) + ' Nations</span>'
						+ '  </div>'
						+ '  <h6 class="eemts-card-title mb-2">' + esc(ct.continentName) + '</h6>'
						+ '  <div class="eemts-gov-dir-metrics">'
						+ '    <span><strong>' + fmtNum(ct.workshops) + '</strong> Workshops</span>'
						+ '    <span><strong>' + fmtNum(ct.churches) + '</strong> Churches</span>'
						+ '    <span><strong>' + fmtNum(ct.participants) + '</strong> Reached</span>'
						+ '  </div>'
						+ '</article></div>';
				}).join('') + '</div>'
				: '<div class="eemts-gov-empty">No continents match your search.</div>';
		} else if (isContinent && gState.directoryTab === 'regions') {
			const filteredRgs = (d.regions || []).filter(function (rg) {
				return !q || (String(rg.regionName || '') + ' ' + String(rg.director || '')).toLowerCase().indexOf(q) !== -1;
			});
			grid = filteredRgs.length
				? '<div class="row g-3">' + filteredRgs.map(function (rg) {
					return '<div class="col-12 col-md-6 col-xl-4">'
						+ '<article class="eemts-gov-dir-card h-100" data-open-scope="region" data-scope-key="' + esc(rg.regionName) + '">'
						+ '  <div class="d-flex justify-content-between align-items-center mb-2">'
						+ '    <div class="eemts-gov-flag-ribbon is-sm">' + (rg.flags || []).map(function (f) { return renderRealFlag(f.iso2, f.flagEmoji, f.name, 'eemts-real-flag-ribbon-sm'); }).join('') + '</div>'
						+ '    <span class="eemts-badge-blue">' + fmtNum(rg.nationsCount) + ' Nations</span>'
						+ '  </div>'
						+ '  <h6 class="eemts-card-title mb-1">' + esc(rg.regionName) + '</h6>'
						+ '  <div class="eemts-card-sub mb-3">' + (rg.director ? 'Regional Director: ' + esc(rg.director) : 'Regional Scope') + '</div>'
						+ '  <div class="eemts-gov-dir-metrics">'
						+ '    <span><strong>' + fmtNum(rg.workshops) + '</strong> Workshops</span>'
						+ '    <span><strong>' + fmtNum(rg.churches) + '</strong> Churches</span>'
						+ '    <span><strong>' + fmtNum(rg.stories) + '</strong> Stories</span>'
						+ '  </div>'
						+ '</article></div>';
				}).join('') + '</div>'
				: '<div class="eemts-gov-empty">No regions match your search.</div>';
		} else {
			const filteredNats = (d.nations || []).filter(function (n) {
				if (!q) return true;
				const ldrs = (n.leadersList || []).map(function (l) { return l.name; }).join(' ');
				return (String(n.nationName || '') + ' ' + String(n.region || '') + ' ' + String(n.continent || '') + ' ' + ldrs).toLowerCase().indexOf(q) !== -1;
			});
			grid = filteredNats.length
				? '<div class="row g-3">' + filteredNats.map(function (n) {
					const ldrText = (n.leadersList || []).length
						? n.leadersList.map(function (l) { return esc(l.name); }).join(' · ')
						: 'National Ministry';
					return '<div class="col-12 col-md-6 col-xl-4">'
						+ '<article class="eemts-gov-dir-card h-100" data-open-scope="nation" data-scope-key="' + esc(n.nationName) + '">'
						+ '  <div class="d-flex align-items-center gap-2 mb-2">'
						+      renderRealFlag(n.iso2, n.flagEmoji, n.nationName, 'eemts-real-flag-sm')
						+ '    <div><h6 class="eemts-card-title mb-0">' + esc(n.nationName) + '</h6><div class="eemts-card-sub">' + esc(n.multiplyingStatus || 'Emerging Nation') + (n.multiplyingYear ? ' · ' + n.multiplyingYear : '') + '</div></div>'
						+ '  </div>'
						+ '  <div class="eemts-card-sub mb-3">' + ldrText + '</div>'
						+ '  <div class="eemts-gov-dir-metrics">'
						+ '    <span><strong>' + fmtNum(n.workshops) + '</strong> WS</span>'
						+ '    <span><strong>' + fmtNum(n.churches) + '</strong> Churches</span>'
						+ '    <span><strong>' + fmtNum(n.participants) + '</strong> Reached</span>'
						+ '    <span><strong>' + fmtNum(n.stories) + '</strong> Stories</span>'
						+ '  </div>'
						+ '</article></div>';
				}).join('') + '</div>'
				: '<div class="eemts-gov-empty">No nations match your search.</div>';
		}

		const heading = isGlobal ? 'Continents & Nations' : (isContinent ? 'Regions & Nations' : 'Nations & Leadership');
		return '<section class="eemts-card p-4 mb-4">'
			+ '<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">'
			+ '  <div><h5 class="eemts-card-title mb-0">' + heading + '</h5></div>'
			+ '  <div class="d-flex flex-wrap align-items-center gap-2">' + searchBox + switcher + '</div>'
			+ '</div>'
			+ grid
			+ '</section>';
	}

	function getNationalTeamLists(d) {
		const custom = (d.team && d.team.custom) || [];
		const portalStaff = (d.team && d.team.portalStaff) || [];

		const boardList = custom
			.filter(function (m) { return m.group_type === 'board'; })
			.map(function (m) {
				return {
					id: m.id,
					groupType: 'board',
					fullName: m.full_name,
					roleTitle: m.role_title,
					phoneNumber: m.phone_number || '',
					yearJoined: m.year_joined || '',
					expertiseArea: m.expertise_area || '',
					memberStatus: m.member_status || 'Current',
					yearLeft: m.year_left || '',
					isPortal: false,
				};
			});

		const customStaff = custom
			.filter(function (m) { return m.group_type === 'staff'; })
			.map(function (m) {
				return {
					id: m.id,
					groupType: 'staff',
					fullName: m.full_name,
					roleTitle: m.role_title,
					phoneNumber: m.phone_number || '',
					yearJoined: m.year_joined || '',
					expertiseArea: m.expertise_area || '',
					memberStatus: m.member_status || 'Current',
					yearLeft: m.year_left || '',
					isPortal: false,
				};
			});

		const mappedPortal = portalStaff.map(function (u) {
			return {
				id: u.id,
				groupType: 'staff',
				fullName: u.fullName,
				roleTitle: u.roleTitle,
				phoneNumber: u.phoneNumber || '',
				yearJoined: u.yearJoined || '',
				expertiseArea: u.expertiseArea || 'Portal Ministry Staff',
				memberStatus: 'Current',
				yearLeft: '',
				isPortal: true,
			};
		});

		return {
			boardList: boardList,
			staffList: mappedPortal.concat(customStaff),
		};
	}

	function renderTeamSection(d) {
		if (d.scopeType !== 'nation') {
			const ts = d.teamSummary || { totalBoard: 0, totalStaff: 0, combinedTotal: 0, byNation: [] };
			const nationRows = (ts.byNation || []).map(function (nr) {
				const tot = Number(nr.boardCount || 0) + Number(nr.staffCount || 0);
				return '<div class="col-12 col-md-6 col-xl-4">'
					+ '<article class="eemts-gov-dir-card h-100" data-open-scope="nation" data-scope-key="' + esc(nr.nationName) + '">'
					+ '  <div class="d-flex align-items-center justify-content-between gap-2 mb-2">'
					+ '    <div class="d-flex align-items-center gap-2">' + renderRealFlag(nr.iso2, nr.flagEmoji, nr.nationName, 'eemts-real-flag-sm') + '<strong class="eemts-card-title mb-0">' + esc(nr.nationName) + '</strong></div>'
					+ '    <span class="eemts-soft-badge eemts-tabular">' + fmtNum(tot) + ' Total</span>'
					+ '  </div>'
					+ '  <div class="eemts-gov-dir-metrics">'
					+ '    <span><strong>' + fmtNum(nr.boardCount) + '</strong> Board</span>'
					+ '    <span><strong>' + fmtNum(nr.staffCount) + '</strong> Staff</span>'
					+ '  </div>'
					+ '</article></div>';
			}).join('');

			return '<section class="eemts-card p-4 mb-4">'
				+ '<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">'
				+ '  <div><h5 class="eemts-card-title mb-0">Board &amp; Staff Overview</h5></div>'
				+ '  <span class="eemts-soft-badge">View Only</span>'
				+ '</div>'
				+ '<div class="row g-3 mb-3">'
				+ '  <div class="col-6 col-md-4"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val">' + fmtNum(ts.totalBoard) + '</div><div class="eemts-mini-kpi-lbl">Total Board Members</div></div></div>'
				+ '  <div class="col-6 col-md-4"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val">' + fmtNum(ts.totalStaff) + '</div><div class="eemts-mini-kpi-lbl">Total Staff Members</div></div></div>'
				+ '  <div class="col-12 col-md-4"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val">' + fmtNum(ts.combinedTotal) + '</div><div class="eemts-mini-kpi-lbl">Combined Active Team</div></div></div>'
				+ '</div>'
				+ '<div class="row g-3">' + (nationRows || '<div class="col-12"><div class="eemts-gov-empty">No nation team records available in this scope yet.</div></div>') + '</div>'
				+ '</section>';
		}

		const lists = getNationalTeamLists(d);
		const boardList = lists.boardList;
		const staffList = lists.staffList;
		const rawActive = gState.teamTab === 'board' ? boardList : staffList;

		const filteredList = rawActive.filter(function (m) {
			if (gState.teamStatusFilter === 'Current') return (m.memberStatus || 'Current') === 'Current';
			if (gState.teamStatusFilter === 'Left') return m.memberStatus === 'Left';
			return true;
		});

		const headerBtns = d.canManageTeam
			? '<div class="d-flex flex-wrap gap-2">'
				+ '<button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="eemts-gov-add-board-btn"><i data-lucide="plus" class="eemts-icon-xs me-1"></i> Add Board</button>'
				+ '<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="eemts-gov-add-staff-btn"><i data-lucide="plus" class="eemts-icon-xs me-1"></i> Add Staff</button>'
				+ '</div>'
			: '';

		const categoryCards = ''
			+ '<div class="row g-3 mb-4">'
			+ '  <div class="col-12 col-md-6">'
			+ '    <button type="button" class="eemts-team-cat-card w-100 text-start' + (gState.teamTab === 'board' ? ' is-selected' : '') + '" data-team-tab="board">'
			+ '      <div class="d-flex justify-content-between align-items-center">'
			+ '        <div>'
			+ '          <h6 class="eemts-card-title mb-1">National Board</h6>'
			+ '          <div class="eemts-team-cat-count eemts-tabular">' + fmtNum(boardList.length) + ' <span class="eemts-card-sub fw-normal">Members</span></div>'
			+ '        </div>'
			+ '        <span class="eemts-team-cat-cta">View Board <i data-lucide="arrow-up-right" class="eemts-icon-xs"></i></span>'
			+ '      </div>'
			+ '    </button>'
			+ '  </div>'
			+ '  <div class="col-12 col-md-6">'
			+ '    <button type="button" class="eemts-team-cat-card w-100 text-start' + (gState.teamTab === 'staff' ? ' is-selected' : '') + '" data-team-tab="staff">'
			+ '      <div class="d-flex justify-content-between align-items-center">'
			+ '        <div>'
			+ '          <h6 class="eemts-card-title mb-1">National Staff</h6>'
			+ '          <div class="eemts-team-cat-count eemts-tabular">' + fmtNum(staffList.length) + ' <span class="eemts-card-sub fw-normal">Members</span></div>'
			+ '        </div>'
			+ '        <span class="eemts-team-cat-cta">View Staff <i data-lucide="arrow-up-right" class="eemts-icon-xs"></i></span>'
			+ '      </div>'
			+ '    </button>'
			+ '  </div>'
			+ '</div>';

		const statusFilterBar = ''
			+ '<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">'
			+ '  <div class="fw-semibold small text-dark">' + (gState.teamTab === 'board' ? 'National Board Roster' : 'National Staff Roster') + '</div>'
			+ '  <div class="eemts-seg-pills">'
			+ '    <button type="button" class="eemts-seg-pill' + (gState.teamStatusFilter === 'Current' ? ' is-active' : '') + '" data-team-status-filter="Current">Current</button>'
			+ '    <button type="button" class="eemts-seg-pill' + (gState.teamStatusFilter === 'Left' ? ' is-active' : '') + '" data-team-status-filter="Left">Left</button>'
			+ '    <button type="button" class="eemts-seg-pill' + (gState.teamStatusFilter === 'All' ? ' is-active' : '') + '" data-team-status-filter="All">All</button>'
			+ '  </div>'
			+ '</div>';

		const tableRows = filteredList.length
			? filteredList.map(function (m, idx) {
				const isLeft = m.memberStatus === 'Left';
				const statusBadge = isLeft
					? '<span class="eemts-soft-badge">Left' + (m.yearLeft ? ' (' + esc(m.yearLeft) + ')' : '') + '</span>'
					: '<span class="eemts-badge-green-soft">Current</span>';
				const rowActions = (d.canManageTeam && !m.isPortal)
					? '<button type="button" class="btn btn-sm eemts-btn-outline me-1" data-edit-member-idx="' + idx + '">Edit</button>'
					: '<button type="button" class="btn btn-sm eemts-btn-outline" data-open-member-idx="' + idx + '">Details</button>';
				return '<tr class="eemts-team-row" data-open-member-idx="' + idx + '">'
					+ '<td><div class="d-flex align-items-center gap-2"><span class="eemts-gov-avatar-sm">' + esc(initials(m.fullName)) + '</span><span class="fw-semibold text-dark">' + esc(m.fullName) + '</span></div></td>'
					+ '<td>' + esc(m.roleTitle) + '</td>'
					+ '<td class="eemts-tabular">' + esc(m.phoneNumber || '—') + '</td>'
					+ '<td class="eemts-tabular">' + esc(m.yearJoined || '—') + '</td>'
					+ '<td>' + esc(m.expertiseArea || '—') + '</td>'
					+ '<td>' + statusBadge + '</td>'
					+ '<td class="text-end text-nowrap">' + rowActions + '</td>'
					+ '</tr>';
			}).join('')
			: '<tr><td colspan="7" class="text-center text-muted py-4">No ' + esc(gState.teamStatusFilter.toLowerCase()) + ' members in this list.</td></tr>';

		const tableHtml = ''
			+ statusFilterBar
			+ '<div class="table-responsive">'
			+ '  <table class="table eemts-airy-table align-middle mb-0">'
			+ '    <thead><tr><th>Name</th><th>Role</th><th>Phone Number</th><th>Year Joined</th><th>Area of Expertise</th><th>Status</th><th class="text-end">Action</th></tr></thead>'
			+ '    <tbody>' + tableRows + '</tbody>'
			+ '  </table>'
			+ '</div>';

		return '<section class="eemts-card p-4 mb-4">'
			+ '<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">'
			+ '  <div><h5 class="eemts-card-title mb-0">National Team</h5></div>'
			+    headerBtns
			+ '</div>'
			+ categoryCards
			+ tableHtml
			+ '</section>';
	}

	function renderAnnualTargetsCard(d) {
		if (d.scopeType !== 'nation') return '';
		const targets = d.targets || [];
		const totalTarget = targets.reduce(function (s, t) { return s + Number(t.target || 0); }, 0);
		const totalCompleted = targets.reduce(function (s, t) { return s + Number(t.completed || 0); }, 0);
		const overallPct = totalTarget > 0 ? Math.min(100, Math.round((totalCompleted / totalTarget) * 100)) : 0;

		const editBtn = d.canEdit
			? '<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="eemts-gov-open-plan-btn"><i data-lucide="target" class="eemts-icon-xs me-1"></i> Set / Update Plan</button>'
			: '';

		const barsHtml = targets.length
			? '<div class="row g-3">' + targets.map(function (t) {
				const tgtNum = Number(t.target || 0);
				const pct = Number(t.pct || 0);
				const isDone = tgtNum > 0 && pct >= 100;
				const fillStyle = 'width:' + (tgtNum > 0 ? Math.min(100, pct) : 0) + '%;' + (isDone ? 'background:#34635c;' : 'background:' + esc(t.brandPrimary || '#003595') + ';');
				const badgeHtml = tgtNum <= 0
					? '<span class="eemts-soft-badge">No Target Set</span>'
					: '<span class="fw-bold eemts-tabular ' + (isDone ? 'text-success' : 'eemts-text-blue') + '">' + pct + '%</span>';
				return '<div class="col-12 col-md-6 col-xl-4">'
					+ '<button type="button" class="eemts-sp-prog w-100 text-start" data-filter-prog-id="' + Number(t.programId) + '">'
					+ '  <div class="d-flex justify-content-between align-items-center small mb-1">'
					+ '    <span class="fw-semibold text-dark text-truncate pe-2">' + esc(t.programName) + '</span>'
					+      badgeHtml
					+ '  </div>'
					+ '  <div class="eemts-card-sub eemts-tabular mb-2" style="font-size:0.74rem;">' + fmtNum(t.completed) + ' / ' + fmtNum(t.target) + ' events completed</div>'
					+ '  <div class="eemts-sp-bar-track"><div class="eemts-sp-bar-fill" style="' + fillStyle + '"></div></div>'
					+ '</button>'
					+ '</div>';
			}).join('') + '</div>'
			: '<div class="eemts-gov-empty">No annual training event targets set yet.</div>';

		return ''
			+ '<section class="eemts-card p-4 mb-4">'
			+ '  <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">'
			+ '    <div>'
			+ '      <h5 class="eemts-card-title mb-0">Annual Training Targets &amp; Progress</h5>'
			+ '    </div>'
			+ '    <div class="d-flex align-items-center gap-2 flex-wrap">'
			+ '      <span class="eemts-period-chip eemts-tabular">' + fmtNum(totalCompleted) + ' / ' + fmtNum(totalTarget) + ' Events (' + overallPct + '%)</span>'
			+        editBtn
			+ '    </div>'
			+ '  </div>'
			+ '  <div class="eemts-runway-track mb-4" style="height:12px;"><div class="eemts-runway-fill" style="width:' + overallPct + '%;"></div></div>'
			+    barsHtml
			+ '</section>';
	}

	function renderStoriesWall(d) {
		const allStories = d.stories || [];
		const sq = String(gState.storySearch || '').trim().toLowerCase();
		const progFilter = Number(gState.storyProgramFilter || 0);

		const natFilter = String(gState.storyNationFilter || 'ALL');
		let filtered = allStories.filter(function (s) {
			if (gState.storyFilter === 'workshop') return s.recordType === 'workshop';
			if (gState.storyFilter === 'implementation') return s.recordType === 'implementation';
			if (gState.storyFilter === 'featured') return Boolean(s.isFeatured);
			return true;
		}).filter(function (s) {
			if (natFilter !== 'ALL' && String(s.nationName || '') !== natFilter) return false;
			if (progFilter > 0 && Number(s.programId || 0) !== progFilter) return false;
			if (gState.storyConsentFilter === 'yes' && s.consentStatus !== 'yes') return false;
			if (gState.storyConsentFilter === 'conditional' && !isConditionalConsent(s.consentStatus)) return false;
			if (gState.storyConsentFilter === 'no' && s.consentStatus !== 'no') return false;
			const isVid = String(s.coverMime || '').indexOf('video/') === 0 || /\.(mp4|mov|webm)(\?|$)/i.test(String(s.coverUrl || ''));
			if (gState.storyMediaFilter === 'photo') return Boolean(s.coverUrl) && !isVid;
			if (gState.storyMediaFilter === 'video') return Boolean(s.coverUrl) && isVid;
			if (gState.storyMediaFilter === 'quote') return Boolean(String(s.directQuote || '').trim());
			return true;
		}).filter(function (s) {
			if (!sq) return true;
			const hay = (
				String(s.storyTitle || '') + ' '
				+ String(s.nationName || '') + ' '
				+ String(s.programName || '') + ' '
				+ String(s.hostChurch || '') + ' '
				+ String(s.recordCode || '') + ' '
				+ String(s.directQuote || '') + ' '
				+ String(s.captionText || '')
			).toLowerCase();
			return hay.indexOf(sq) !== -1;
		});

		if (gState.storySort === 'nation') {
			filtered = filtered.slice().sort(function (a, b) {
				return String(a.nationName || '').localeCompare(String(b.nationName || ''));
			});
		} else if (gState.storySort === 'program') {
			filtered = filtered.slice().sort(function (a, b) {
				return String(a.programName || '').localeCompare(String(b.programName || ''));
			});
		} else if (gState.storySort === 'featured') {
			filtered = filtered.slice().sort(function (a, b) {
				if (Boolean(a.isFeatured) !== Boolean(b.isFeatured)) return a.isFeatured ? -1 : 1;
				return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
			});
		}

		const nationSet = {};
		const progOptionsMap = {};
		allStories.forEach(function (s) {
			if (s.nationName) nationSet[String(s.nationName)] = true;
			if (Number(s.programId || 0) > 0 && s.programName) {
				progOptionsMap[Number(s.programId)] = s.programName;
			}
		});
		const nationKeys = Object.keys(nationSet).sort();
		const nationOptsHtml = '<option value="ALL">All Nations (' + nationKeys.length + ')</option>' + nationKeys.map(function (nn) {
			return '<option value="' + esc(nn) + '"' + (natFilter === nn ? ' selected' : '') + '>' + esc(nn) + '</option>';
		}).join('');
		const progOptsHtml = '<option value="0">All Programs</option>' + Object.keys(progOptionsMap).map(function (pid) {
			return '<option value="' + Number(pid) + '"' + (progFilter === Number(pid) ? ' selected' : '') + '>' + esc(progOptionsMap[pid]) + '</option>';
		}).join('');

		const visibleSlice = filtered.slice(0, gState.storyPageLimit || 24);
		const hasMoreStories = filtered.length > visibleSlice.length;
		const loadMoreHtml = hasMoreStories
			? '<div class="text-center mt-4"><button type="button" class="btn btn-sm eemts-btn-outline fw-semibold px-4" id="eemts-gov-story-load-more">Show More Stories (' + fmtNum(visibleSlice.length) + ' of ' + fmtNum(filtered.length) + ')</button></div>'
			: '';

		const cards = visibleSlice.length
			? '<div class="row g-3">' + visibleSlice.map(function (st, cIdx) {
				const typeCls = st.recordType === 'workshop' ? 'eemts-badge-blue' : 'eemts-badge-green-soft';
				const typeLbl = st.recordType === 'workshop' ? 'Workshop Story' : 'Implementation Story';
				const consentCls = st.consentStatus === 'no' ? 'eemts-badge-red' : (isConditionalConsent(st.consentStatus) ? 'eemts-badge-gold' : 'eemts-badge-green-soft');
				const consentLbl = st.consentStatus === 'no' ? 'Internal Only' : (isConditionalConsent(st.consentStatus) ? 'Conditional' : 'Consent Granted');
				const isVidCover = String(st.coverMime || '').indexOf('video/') === 0 || /\.(mp4|mov|webm)(\?|$)/i.test(String(st.coverUrl || ''));
				const lowDataOn = Boolean(window.EEMTS_UI && typeof window.EEMTS_UI.isLowDataMode === 'function' && window.EEMTS_UI.isLowDataMode());
				const cover = st.coverUrl
					? (lowDataOn
						? '<div class="eemts-gov-story-img eemts-deferred-media-box" data-load-deferred-media="' + esc(st.coverUrl) + '" data-deferred-is-video="' + (isVidCover ? '1' : '0') + '" data-deferred-alt="' + esc(st.storyTitle || st.recordCode) + '" role="button" tabindex="0"><i data-lucide="' + (isVidCover ? 'play-circle' : 'image') + '" class="eemts-icon-md eemts-text-blue mb-1"></i><span class="small fw-semibold text-dark">Tap to load ' + (isVidCover ? 'video' : 'photo') + '</span><span class="text-muted" style="font-size:0.7rem;">Low-Data Mode active</span></div>'
						: (isVidCover
							? '<div class="eemts-gov-story-img"><video src="' + esc(st.coverUrl) + '" controls preload="none" playsinline style="width:100%;height:100%;object-fit:cover;background:#0f172a;"></video></div>'
							: '<div class="eemts-gov-story-img"><img src="' + esc(st.coverUrl) + '" alt="' + esc(st.storyTitle || st.recordCode) + '" decoding="async" ' + (cIdx < 3 ? 'fetchpriority="high"' : 'loading="lazy"') + '></div>'))
					: '';
				const starBtn = '<button type="button" class="eemts-gov-star-btn' + (st.isFeatured ? ' is-featured' : '') + '" data-feature-story="' + st.id + '" title="' + (st.isFeatured ? 'Featured Story (Click to unpin)' : 'Pin as Featured Story') + '" aria-pressed="' + (st.isFeatured ? 'true' : 'false') + '">&#9733;</button>';
				const parsedStDt = st.storyDate ? parseIsoDate(st.storyDate) : null;
				const fmtStDate = parsedStDt ? parsedStDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : (st.storyDate || '');
				const byLine = st.submittedBy ? ('By ' + st.submittedBy) : '';

				return '<div class="col-12 col-md-6 col-xl-4 eemts-stagger-card" style="--stagger-idx:' + Math.min(cIdx, 8) + ';"><article class="eemts-gov-story-card h-100">'
					+ cover
					+ '<div class="eemts-gov-story-body">'
					+ '  <div class="d-flex justify-content-between align-items-center gap-1 mb-2">'
					+ '    <div class="d-flex flex-wrap align-items-center gap-1"><button type="button" class="' + typeCls + ' border-0" data-story-filter="' + esc(st.recordType) + '">' + typeLbl + '</button>'
					+ (fmtStDate ? '<span class="small text-muted eemts-tabular ms-1">' + esc(fmtStDate) + '</span>' : '')
					+ '    </div>'
					+      starBtn
					+ '  </div>'
					+ '  <h6 class="eemts-card-title mb-1">' + esc(st.storyTitle || st.hostChurch || st.recordCode) + '</h6>'
					+ '  <div class="eemts-card-sub mb-1">'
					+ (d.scopeType !== 'nation' && (st.iso2 || st.flagEmoji) ? renderRealFlag(st.iso2, st.flagEmoji, st.nationName, 'eemts-real-flag-xs') + '<span>' + esc(st.nationName) + '</span> &middot; ' : '')
					+ '<span>' + esc(st.programName) + '</span> &middot; <span class="eemts-tabular">' + esc(st.recordCode) + '</span></div>'
					+ (byLine ? '<div class="small text-muted mb-2 d-flex align-items-center gap-1"><i data-lucide="user" class="eemts-icon-xs"></i><span>' + esc(byLine) + '</span></div>' : '')
					+ (st.directQuote ? '<blockquote class="eemts-gov-quote">&ldquo;' + esc(st.directQuote) + '&rdquo;</blockquote>' : '')
					+ (st.captionText ? ((window.EEMTS_I18N && window.EEMTS_I18N.getLocale && window.EEMTS_I18N.getLocale() !== 'en-US') ? '<div class="mb-1"><span class="eemts-provenance-pill"><i data-lucide="sparkles" class="eemts-icon-xs"></i> Translated &middot; EEI Glossary Verified</span></div>' : '') + '  <p class="eemts-gov-story-excerpt">' + esc(st.captionText.slice(0, 210)) + (st.captionText.length > 210 ? '...' : '') + '</p>' : '')
					+ '  <div class="d-flex justify-content-between align-items-center mt-auto pt-2">'
					+ '    <span class="' + consentCls + '">' + consentLbl + '</span>'
					+ '    <button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" data-open-story-event="' + esc(st.recordType) + '" data-open-story-code="' + esc(st.recordCode) + '">Read Story</button>'
					+ '  </div>'
					+ '</div></article></div>';
			}).join('') + '</div>' + loadMoreHtml
			: '<div class="eemts-gov-empty">No stories match the selected search or filters.</div>';

		const scopeTitleName = (natFilter !== 'ALL' && natFilter)
			? natFilter
			: ((d.displayName && String(d.displayName).trim()) ? String(d.displayName).trim() : 'Global');
		const scopeBadgeHtml = (d.scopeType === 'nation' || (natFilter !== 'ALL' && natFilter))
			? '<span class="eemts-nation-badge">' + renderRealFlag(d.iso2, d.flagEmoji, scopeTitleName, 'eemts-real-flag-xs') + '<span>' + esc(scopeTitleName) + '</span></span>'
			: '';
		return '<section class="eemts-card p-4 mb-4" id="eemts-gov-stories-section">'
			+ '<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">'
			+ '  <h5 class="eemts-card-title mb-0 d-flex align-items-center gap-2 flex-wrap"><span>' + esc(scopeTitleName) + ' Stories</span><span class="eemts-soft-badge eemts-tabular">' + fmtNum(filtered.length) + '</span>' + scopeBadgeHtml + '</h5>'
			+ '  <div class="d-flex align-items-center gap-2 flex-wrap ms-auto">'
			+ '    <button type="button" class="btn btn-sm eemts-btn-outline fw-semibold d-inline-flex align-items-center gap-1" id="eemts-gov-sync-drive-stories-btn" title="Retrieve written story text and media from linked Google Drive folders"><i data-lucide="refresh-cw" class="eemts-icon-xs"></i><span>Sync Drive Stories</span></button>'
			+ '    <div class="eemts-seg-pills">'
			+ '      <button type="button" class="eemts-seg-pill' + (gState.storyFilter === 'all' ? ' is-active' : '') + '" data-story-filter="all">All Stories</button>'
			+ '      <button type="button" class="eemts-seg-pill' + (gState.storyFilter === 'workshop' ? ' is-active' : '') + '" data-story-filter="workshop">Workshop Stories</button>'
			+ '      <button type="button" class="eemts-seg-pill' + (gState.storyFilter === 'implementation' ? ' is-active' : '') + '" data-story-filter="implementation">Implementation Stories</button>'
			+ '      <button type="button" class="eemts-seg-pill' + (gState.storyFilter === 'featured' ? ' is-active' : '') + '" data-story-filter="featured">Featured</button>'
			+ '    </div>'
			+ '  </div>'
			+ '</div>'
			+ '<div class="d-flex flex-wrap align-items-center gap-2 mb-3">'
			+ '  <div class="eemts-story-search-wrap" style="min-width:220px;flex:1 1 220px;"><i data-lucide="search" class="eemts-icon-xs text-muted flex-shrink-0"></i><input type="search" id="eemts-gov-story-search" class="eemts-story-search-input" placeholder="Search title, church, host, quote, or story text..." value="' + esc(gState.storySearch || '') + '"></div>'
			+ (nationKeys.length > 1 ? '  <select id="eemts-gov-story-nation" class="form-select form-select-sm eemts-pill-input" style="width:auto;" aria-label="Filter Stories by Nation">' + nationOptsHtml + '</select>' : '')
			+ '  <select id="eemts-gov-story-program" class="form-select form-select-sm eemts-pill-input" style="width:auto;" aria-label="Filter Stories by Program">' + progOptsHtml + '</select>'
			+ '  <select id="eemts-gov-story-media" class="form-select form-select-sm eemts-pill-input" style="width:auto;" aria-label="Filter Stories by Media">'
			+ '    <option value="all"' + (gState.storyMediaFilter === 'all' ? ' selected' : '') + '>All Media</option>'
			+ '    <option value="photo"' + (gState.storyMediaFilter === 'photo' ? ' selected' : '') + '>With Photo</option>'
			+ '    <option value="video"' + (gState.storyMediaFilter === 'video' ? ' selected' : '') + '>With Video</option>'
			+ '    <option value="quote"' + (gState.storyMediaFilter === 'quote' ? ' selected' : '') + '>With Quote</option>'
			+ '  </select>'
			+ '  <select id="eemts-gov-story-consent" class="form-select form-select-sm eemts-pill-input" style="width:auto;" aria-label="Filter Stories by Consent">'
			+ '    <option value="all"' + (gState.storyConsentFilter === 'all' ? ' selected' : '') + '>All Consent</option>'
			+ '    <option value="yes"' + (gState.storyConsentFilter === 'yes' ? ' selected' : '') + '>Consent Granted</option>'
			+ '    <option value="conditional"' + (gState.storyConsentFilter === 'conditional' ? ' selected' : '') + '>Conditional</option>'
			+ '    <option value="no"' + (gState.storyConsentFilter === 'no' ? ' selected' : '') + '>Internal Only</option>'
			+ '  </select>'
			+ '  <select id="eemts-gov-story-sort" class="form-select form-select-sm eemts-pill-input" style="width:auto;" aria-label="Sort Stories">'
			+ '    <option value="newest"' + (gState.storySort === 'newest' ? ' selected' : '') + '>Newest First</option>'
			+ '    <option value="featured"' + (gState.storySort === 'featured' ? ' selected' : '') + '>Featured First</option>'
			+ '    <option value="nation"' + (gState.storySort === 'nation' ? ' selected' : '') + '>By Nation</option>'
			+ '    <option value="program"' + (gState.storySort === 'program' ? ' selected' : '') + '>By Program</option>'
			+ '  </select>'
			+ ((sq || natFilter !== 'ALL' || progFilter > 0 || gState.storyMediaFilter !== 'all' || gState.storyConsentFilter !== 'all' || gState.storyFilter !== 'all')
				? '  <button type="button" class="btn btn-sm eemts-btn-outline fw-semibold" id="eemts-gov-story-reset-filters"><i data-lucide="x" class="eemts-icon-xs me-1"></i> Reset</button>'
				: '')
			+ '</div>'
			+ cards
			+ '</section>';
	}

	function renderStoriesHubView() {
		const storiesRoot = document.getElementById('eemts-stories-hub-root');
		if (!storiesRoot) return;
		if (!gState.current) {
			storiesRoot.innerHTML = '<div class="eemts-card p-4 mb-4"><div class="eemts-skel eemts-skel-lg mb-2" style="width:35%;"></div><div class="eemts-skel" style="width:65%;"></div></div>';
			return;
		}
		storiesRoot.innerHTML = renderStoriesWall(gState.current);
		storiesRoot.classList.remove('eemts-scope-entering');
		void storiesRoot.offsetWidth;
		storiesRoot.classList.add('eemts-scope-entering');
	}

	function renderGovernanceView() {
		const isReactRestocks = Boolean(document.getElementById('pane-restocks')?.classList.contains('eemts-react-owned'));
		const isReactStories = Boolean(document.getElementById('pane-stories')?.classList.contains('eemts-react-owned'));
		const root = document.getElementById('eemts-governance-root');
		if (!isReactRestocks && root && gState.current) {
			const d = gState.current;
			root.innerHTML = ''
				+ renderHeroAndKpis(d)
				+ renderUpcomingEventsCard(d)
				+ renderTrainingProgramsLogoStrip(d)
				+ renderDirectorySection(d)
				+ renderTeamSection(d)
				+ renderAnnualTargetsCard(d);
			root.classList.remove('eemts-scope-entering');
			void root.offsetWidth;
			root.classList.add('eemts-scope-entering');
		}
		if (!isReactStories) {
			renderStoriesHubView();
		}
	}

	function openProfileModal() {
		const d = gState.current;
		if (!d || !d.canEdit || d.scopeType !== 'nation') return;
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openGovProfile === 'function') {
			if (window.EEMTS_ReactOverlays.openGovProfile(d)) return;
		}
		const p = d.profile || {};
		const titleEl = document.getElementById('gov-modal-title');
		if (titleEl) titleEl.textContent = 'Edit ' + d.displayName + ' Status & Registration';
		document.getElementById('gov-ee-started').value = p.eeStartedYear || '';
		document.getElementById('gov-mult-status').value = p.multiplyingStatus || 'Emerging Nation';
		document.getElementById('gov-mult-year').value = p.multiplyingYear || '';
		document.getElementById('gov-reg-status').value = p.govRegStatus || 'Registered NGO / FBO';
		document.getElementById('gov-reg-year').value = p.govRegYear || '';
		document.getElementById('gov-reg-number').value = p.govRegNumber || '';
		if (window.bootstrap) {
			window.bootstrap?.Modal.getOrCreateInstance(document.getElementById('eemtsGovProfileModal'))?.show();
		}
	}

	function openNationalDirectorModal() {
		const d = gState.current;
		if (!d || !d.nationalDirector) return;
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openGovNd === 'function') {
			if (window.EEMTS_ReactOverlays.openGovNd(d)) return;
		}
		const nd = d.nationalDirector;
		const body = document.getElementById('eemts-nd-profile-body');
		if (!body) return;

		const avatarHtml = nd.avatarUrl
			? '<img src="' + esc(nd.avatarUrl) + '" alt="' + esc(nd.fullName) + '" class="eemts-nd-modal-photo">'
			: '<div class="eemts-nd-modal-initials">' + esc(initials(nd.fullName)) + '</div>';

		body.innerHTML = ''
			+ '<div class="d-flex align-items-center gap-3 mb-3">'
			+    avatarHtml
			+ '  <div>'
			+ '    <h5 class="fw-semibold text-dark mb-1">' + esc(nd.fullName) + '</h5>'
			+ '    <span class="eemts-badge-blue">' + esc(nd.role || 'National Director') + '</span>'
			+ '  </div>'
			+ '</div>'
			+ '<div class="eemts-gov-record-grid">'
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Nation</span><span class="eemts-gov-record-val">' + esc(nd.nation || d.displayName) + '</span></div>'
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Email</span><span class="eemts-gov-record-val">' + esc(nd.email || '—') + '</span></div>'
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Phone Number</span><span class="eemts-gov-record-val eemts-tabular">' + esc(nd.phone || '—') + '</span></div>'
			+ '</div>';

		if (window.bootstrap) {
			window.bootstrap?.Modal.getOrCreateInstance(document.getElementById('eemtsNatDirectorModal'))?.show();
		}
	}

	function openEventDetailModal(idx) {
		const d = gState.current;
		if (!d || !Array.isArray(d.upcoming)) return;
		const ev = d.upcoming[idx];
		if (!ev) return;
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openGovEventDetail === 'function') {
			if (window.EEMTS_ReactOverlays.openGovEventDetail(ev)) return;
		}

		document.getElementById('gov-ev-detail-eyebrow').textContent = (ev.eventKind === 'workshop' ? 'UPCOMING WORKSHOP' : (ev.eventKind === 'implementation' ? 'UPCOMING IMPLEMENTATION' : 'UPCOMING EVENT'));
		document.getElementById('gov-ev-detail-title').textContent = ev.title || ev.code;
		document.getElementById('gov-ev-detail-body').innerHTML = ''
			+ '<div class="eemts-gov-record-grid">'
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Event Code</span><span class="eemts-gov-record-val eemts-tabular">' + esc(ev.code) + '</span></div>'
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Training Program</span><span class="eemts-gov-record-val">' + esc(ev.programName) + '</span></div>'
			+ (ev.nationName ? '<div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Nation</span><span class="eemts-gov-record-val">' + esc(ev.nationName) + '</span></div>' : '')
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Location</span><span class="eemts-gov-record-val">' + esc(ev.location || 'Venue Confirmed') + '</span></div>'
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Dates</span><span class="eemts-gov-record-val eemts-tabular">' + esc(fmtDateRange(ev.startDate, ev.endDate)) + '</span></div>'
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Countdown</span><span class="eemts-gov-record-val">' + esc(daysUntil(ev.startDate)) + '</span></div>'
			+ '</div>';

		if (window.bootstrap) {
			window.bootstrap?.Modal.getOrCreateInstance(document.getElementById('eemtsGovEventDetailModal'))?.show();
		}
	}

	function openUpcomingEvent(idx) {
		const evObj = (gState.current && Array.isArray(gState.current.upcoming)) ? gState.current.upcoming[idx] : null;
		if (evObj && (evObj.eventKind === 'workshop' || evObj.eventKind === 'implementation') && typeof window.EEMTS_OpenRecordDrawer === 'function') {
			window.EEMTS_OpenRecordDrawer(evObj.eventKind, evObj.code);
			return;
		}
		openEventDetailModal(idx);
	}

	function goToCrumb(idx) {
		const target = gState.history[idx];
		if (!target) return;
		gState.history = gState.history.slice(0, idx);
		loadScope(target.scopeType, target.scopeKey, false, false);
	}

	function getFilteredNationalTeam(d) {
		const lists = getNationalTeamLists(d);
		const rawActive = gState.teamTab === 'board' ? lists.boardList : lists.staffList;
		return rawActive.filter(function (m) {
			if (gState.teamStatusFilter === 'Current') return (m.memberStatus || 'Current') === 'Current';
			if (gState.teamStatusFilter === 'Left') return m.memberStatus === 'Left';
			return true;
		});
	}

	function showMemberDetailModal(m) {
		const d = gState.current;
		if (!d || d.scopeType !== 'nation' || !m) return;
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openGovTeamDetail === 'function') {
			if (window.EEMTS_ReactOverlays.openGovTeamDetail(d, m)) return;
		}

		gState.selectedMember = m;
		document.getElementById('gov-detail-category').textContent = (m.groupType === 'board' ? 'NATIONAL BOARD' : 'NATIONAL STAFF');
		document.getElementById('gov-detail-name').textContent = m.fullName;

		document.getElementById('gov-detail-body').innerHTML = ''
			+ '<div class="eemts-gov-record-grid">'
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Name</span><span class="eemts-gov-record-val">' + esc(m.fullName) + '</span></div>'
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Role</span><span class="eemts-gov-record-val">' + esc(m.roleTitle) + '</span></div>'
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Phone Number</span><span class="eemts-gov-record-val eemts-tabular">' + esc(m.phoneNumber || '—') + '</span></div>'
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Year Joined</span><span class="eemts-gov-record-val eemts-tabular">' + esc(m.yearJoined || '—') + '</span></div>'
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Area of Expertise</span><span class="eemts-gov-record-val">' + esc(m.expertiseArea || '—') + '</span></div>'
			+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Status</span><span class="eemts-gov-record-val">' + esc(m.memberStatus || 'Current') + (m.memberStatus === 'Left' && m.yearLeft ? ' (' + esc(m.yearLeft) + ')' : '') + '</span></div>'
			+ '</div>';

		const footerEl = document.getElementById('gov-detail-footer');
		if (d.canManageTeam && !m.isPortal) {
			footerEl.innerHTML = ''
				+ '<button type="button" class="btn btn-sm btn-outline-danger" id="gov-detail-delete-btn">Remove</button>'
				+ '<div class="d-flex gap-2">'
				+ '  <button type="button" class="btn btn-sm eemts-btn-outline" data-bs-dismiss="modal">Close</button>'
				+ '  <button type="button" class="btn btn-sm eemts-btn-primary" id="gov-detail-edit-btn">Edit</button>'
				+ '</div>';
		} else {
			footerEl.innerHTML = '<span></span><button type="button" class="btn btn-sm eemts-btn-outline" data-bs-dismiss="modal">Close</button>';
		}

		if (window.bootstrap) {
			window.bootstrap?.Modal.getOrCreateInstance(document.getElementById('eemtsGovMemberDetailModal'))?.show();
		}
	}

	function openMemberDetailModal(idx) {
		const d = gState.current;
		if (!d || d.scopeType !== 'nation') return;
		const filtered = getFilteredNationalTeam(d);
		const m = filtered[idx];
		if (!m) return;
		showMemberDetailModal(m);
	}

	function openTeamFormModal(member, defaultGroup) {
		const grp = member ? member.groupType : (defaultGroup || gState.teamTab);
		if (gState.current && window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openGovTeamForm === 'function') {
			if (window.EEMTS_ReactOverlays.openGovTeamForm(gState.current, member || null, grp === 'board' ? 'board' : 'staff')) return;
		}
		const form = document.getElementById('eemts-gov-team-form');
		if (!form) return;
		form.reset();
		document.getElementById('gov-team-id').value = member ? String(member.id || '') : '';
		document.getElementById('gov-team-modal-title').textContent = member
			? 'Edit Member Record'
			: (grp === 'board' ? 'Add Board Member' : 'Add Staff Member');
		document.getElementById('gov-team-group').value = grp;
		document.getElementById('gov-team-status').value = member ? (member.memberStatus || 'Current') : 'Current';
		document.getElementById('gov-team-name').value = member ? (member.fullName || '') : '';
		document.getElementById('gov-team-role').value = member ? (member.roleTitle || '') : '';
		document.getElementById('gov-team-phone').value = member ? (member.phoneNumber || '') : '';
		document.getElementById('gov-team-year').value = member ? (member.yearJoined || '') : '';
		document.getElementById('gov-team-year-left').value = member ? (member.yearLeft || '') : '';
		document.getElementById('gov-team-expertise').value = member ? (member.expertiseArea || '') : '';

		const ylWrap = document.getElementById('gov-team-year-left-wrap');
		if (ylWrap) ylWrap.style.display = (document.getElementById('gov-team-status').value === 'Left') ? '' : 'none';

		if (window.bootstrap) {
			window.bootstrap?.Modal.getOrCreateInstance(document.getElementById('eemtsGovTeamModal'))?.show();
		}
	}

	async function openChurchProfileModal(churchId) {
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openChurchProfile === 'function') {
			if (window.EEMTS_ReactOverlays.openChurchProfile(Number(churchId))) return;
		}
		const modalEl = document.getElementById('eemtsChurchProfileModal');
		const titleEl = document.getElementById('eemts-cp-title');
		const bodyEl = document.getElementById('eemts-cp-body');
		if (!modalEl || !bodyEl) return;
		if (titleEl) titleEl.textContent = '360° Local Church Profile';
		bodyEl.innerHTML = '<div class="p-3" aria-busy="true"><div class="eemts-skel eemts-skel-lg mb-2" style="width:45%;"></div><div class="eemts-skel mb-2" style="width:75%;"></div><div class="eemts-skel" style="height:84px;width:100%;"></div></div>';
		if (window.bootstrap) {
			window.bootstrap?.Modal.getOrCreateInstance(modalEl)?.show();
		}
		try {
			const data = await apiGet('/church-profile/' + encodeURIComponent(String(churchId)));
			const ch = (data && data.church) || {};
			const wsList = (data && Array.isArray(data.workshops)) ? data.workshops : [];
			const implList = (data && Array.isArray(data.implementations)) ? data.implementations : [];
			const totalGrad = implList.reduce(function (acc, i) { return acc + Number(i.grad_participants || 0); }, 0);
			if (titleEl) titleEl.textContent = String(ch.name || 'Local Church Profile');
			bodyEl.innerHTML = ''
				+ '<div class="d-flex flex-wrap gap-2 mb-3">'
				+ (ch.nation_name ? window.EEMTS_UI.renderNationBadge(ch.nation_name) : '')
				+ (ch.zone_name ? '<span class="eemts-soft-badge">' + esc(ch.zone_name) + '</span>' : '')
				+ (ch.city_town ? '<span class="eemts-soft-badge">' + esc(ch.city_town) + '</span>' : '')
				+ '</div>'
				+ '<div class="row g-2 mb-3">'
				+ '  <div class="col-4"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">' + fmtNum(wsList.length) + '</div><div class="eemts-mini-kpi-lbl">Workshops</div></div></div>'
				+ '  <div class="col-4"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">' + fmtNum(implList.length) + '</div><div class="eemts-mini-kpi-lbl">Implementations</div></div></div>'
				+ '  <div class="col-4"><div class="eemts-mini-kpi"><div class="eemts-mini-kpi-val eemts-tabular">' + fmtNum(totalGrad) + '</div><div class="eemts-mini-kpi-lbl">Graduated</div></div></div>'
				+ '</div>'
				+ (ch.coord_name ? '<div class="small text-muted mb-3">Local Coordinator: <strong class="text-dark">' + esc(ch.coord_name) + '</strong></div>' : '')
				+ '<h6 class="eemts-card-title mb-2">Ministry History</h6>'
				+ (implList.length || wsList.length
					? '<div class="d-flex flex-column gap-2">'
						+ implList.map(function (im) {
							return '<div class="eemts-sp-prog"><div class="d-flex justify-content-between align-items-center gap-2"><strong class="small">' + esc(im.code) + ' &middot; ' + esc(im.program_name || '') + '</strong><span class="eemts-soft-badge">' + esc(im.status || '') + '</span></div><div class="eemts-card-sub">Sem ' + esc(im.semester || '1') + ' &middot; ' + esc(im.start_date || '—') + ' &middot; Graduated: ' + fmtNum(im.grad_participants || 0) + '</div></div>';
						}).join('')
						+ wsList.map(function (ws) {
							return '<div class="eemts-sp-prog"><div class="d-flex justify-content-between align-items-center gap-2"><strong class="small">' + esc(ws.code) + ' &middot; ' + esc(ws.program_name || '') + '</strong><span class="eemts-soft-badge">' + esc(ws.status || '') + '</span></div><div class="eemts-card-sub">' + esc(ws.start_date || '—') + ' &middot; Trained: ' + fmtNum(ws.participants_count || 0) + '</div></div>';
						}).join('')
					+ '</div>'
					: '<div class="eemts-gov-empty">No workshops or implementations linked to this church yet.</div>');
		} catch (err) {
			bodyEl.innerHTML = '<div class="eemts-gov-empty text-danger" role="alert">' + esc(err && err.message ? err.message : 'Unable to load church profile.') + '</div>';
		}
	}

	function hfkLegacyState() {
		return window.EEMTS_Legacy && typeof window.EEMTS_Legacy.getState === 'function' ? window.EEMTS_Legacy.getState() : null;
	}

	/* Same rules as the Restocks tab (state.js renderRestocks) and RestRoutes::handle_process_restock: the server decides. */
	function hfkRequestActionsHtml(r, ctx) {
		const code = String(r.req_code || '');
		const nation = String(r.nation_name || '');
		const status = String(r.status || '');
		const isAdmin = Boolean(ctx.isAdmin);
		const isNd = isAdmin || (Array.isArray(ctx.ndNations) && ctx.ndNations.indexOf(nation) !== -1);
		const isMgr = isAdmin || Boolean(ctx.isContinentalHfkManager);
		if (status === 'Pending ND Approval') {
			if (!isNd) return '<div class="eemts-card-sub mt-2">Awaiting the National Director of ' + esc(nation) + '.</div>';
			return '<div class="eemts-hfk-actions d-flex flex-wrap gap-2 mt-2">'
				+ '<button type="button" class="btn btn-sm eemts-btn-primary" data-hfk-act="ND Approve" data-code="' + esc(code) + '" aria-label="Approve and forward ' + esc(code) + ' to the Continental Hope for Kids Project Manager">Approve &amp; Forward to HFK Manager</button>'
				+ '<button type="button" class="btn btn-sm btn-outline-danger" data-hfk-act="Denied" data-code="' + esc(code) + '" aria-label="Deny ' + esc(code) + '">Deny</button>'
				+ '</div>';
		}
		if (status === 'Completed' || status === 'Denied') return '';
		if (isMgr) {
			const label = status === 'Pending Continental HFK Manager' ? 'Approve &amp; Issue Guidance' : 'Update Status &amp; Guidance';
			return '<div class="eemts-hfk-actions d-flex flex-wrap gap-2 mt-2">'
				+ '<button type="button" class="btn btn-sm eemts-btn-primary" data-hfk-guidance="1" data-code="' + esc(code) + '" aria-label="' + label.replace('&amp;', 'and') + ' for ' + esc(code) + '">' + label + '</button>'
				+ '</div>';
		}
		return status === 'Pending Continental HFK Manager'
			? '<div class="eemts-card-sub mt-2">Awaiting the Continental Hope for Kids Project Manager.</div>'
			: '';
	}

	function populateHfkApprovalsModal() {
		const host = document.getElementById('eemts-hfk-modal-list');
		if (!host || !gState.current) return;
		const nationName = (gState.current.displayName || '').toLowerCase();
		const legacyState = hfkLegacyState();
		const ctx = legacyState && legacyState.context ? legacyState.context : {};
		const allReqs = legacyState && Array.isArray(legacyState.restocks) ? legacyState.restocks : [];
		const structured = allReqs.filter(function (r) {
			const code = String(r.req_code || '').toLowerCase();
			const nat = String(r.nation_name || '').toLowerCase();
			return code.indexOf('book-') !== 0 && (!nationName || nat === nationName);
		});
		// Requests waiting on someone come first; finished ones keep their order below.
		const isOpen = function (r) { const st = String(r.status || ''); return st !== 'Completed' && st !== 'Denied'; };
		structured.sort(function (a, b) { return Number(isOpen(b)) - Number(isOpen(a)); });
		const stockRow = (gState.current.stock && Array.isArray(gState.current.stock.byProgram))
			? gState.current.stock.byProgram.find(function (p) { return String(p.programName || '').toLowerCase().indexOf('hope for kids') !== -1; })
			: null;
		const availAb = stockRow ? Number(stockRow.currSecondary || 0) : null;
		const availTb = stockRow ? Number(stockRow.currPrimary || 0) : null;

		if (!structured.length) {
			host.innerHTML = '<div class="eemts-gov-empty">No Hope for Kids restock requests currently listed for ' + esc(gState.current.displayName || 'this nation') + '.</div>';
			return;
		}

		host.innerHTML = '<div class="d-flex flex-column gap-2">' + structured.map(function (r) {
			const reqNum = Number(r.quantity || 0);
			const isTb = String(r.material_type || '').toUpperCase() === 'TB' || String(r.material_type || '').toLowerCase().indexOf('teacher') !== -1;
			const curBal = isTb ? availTb : availAb;
			const diffHtml = (curBal !== null && reqNum > 0 && isOpen(r))
				? '<div class="eemts-diff-strip mt-2"><span class="eemts-diff-add">Requested: <strong>+' + reqNum.toLocaleString() + '</strong></span><span class="eemts-diff-add">Current: <strong>' + curBal.toLocaleString() + '</strong> &rarr; Projected: <strong>' + (curBal + reqNum).toLocaleString() + '</strong></span></div>'
				: '';
			const who = r.requester_name ? '<div class="eemts-card-sub">Requested by ' + esc(r.requester_name) + '</div>' : '';
			const notes = r.notes ? '<div class="eemts-card-sub">' + esc(r.notes) + '</div>' : '';
			return '<div class="eemts-sp-prog" data-hfk-row="' + esc(r.req_code || '') + '">'
				+ '<div class="d-flex justify-content-between align-items-center mb-1">'
				+ '  <strong>' + esc(r.req_code || '') + (r.program_name ? ' &middot; ' + esc(r.program_name) : '') + '</strong>'
				+ '  <span class="eemts-soft-badge">' + esc(r.status || '') + '</span>'
				+ '</div>'
				+ '<div class="eemts-card-sub">' + esc(r.material_type || '') + ' (' + esc(r.language || '') + ') &middot; Qty: <strong>' + reqNum.toLocaleString() + '</strong></div>'
				+ who
				+ notes
				+ diffHtml
				+ hfkRequestActionsHtml(r, ctx)
				+ '</div>';
		}).join('') + '</div>';
	}

	async function onHfkApprovalAction(e) {
		const btn = e.target && e.target.closest ? e.target.closest('button[data-code]') : null;
		if (!btn || btn.disabled) return;
		const code = btn.getAttribute('data-code') || '';
		const legacyState = hfkLegacyState();
		const rows = legacyState && Array.isArray(legacyState.restocks) ? legacyState.restocks : [];
		const row = rows.find(function (x) { return String(x.req_code || '') === code; });
		if (!row) {
			toast('This request is no longer listed. Refresh and try again.', 'warning');
			return;
		}

		if (btn.hasAttribute('data-hfk-guidance')) {
			// One dialog at a time: close the list, then open the guidance tool (React form or legacy modal).
			const openGuidance = function () {
				if (window.EEMTS_Modals && typeof window.EEMTS_Modals.openHfkGuidanceModal === 'function') window.EEMTS_Modals.openHfkGuidanceModal(row);
			};
			const listModal = document.getElementById('eemtsHfkApprovalsModal');
			const inst = listModal && window.bootstrap ? bootstrap.Modal.getInstance(listModal) : null;
			if (inst && listModal.classList.contains('show')) {
				listModal.addEventListener('hidden.bs.modal', openGuidance, { once: true });
				inst.hide();
			} else {
				openGuidance();
			}
			return;
		}

		const action = btn.getAttribute('data-hfk-act');
		if (action !== 'ND Approve' && action !== 'Denied') return;
		const nation = String(row.nation_name || '');
		const what = Number(row.quantity || 0).toLocaleString() + ' ' + String(row.material_type || '') + ' (' + String(row.language || '') + ')';
		const ui = window.EEMTS_UI || {};
		const ask = typeof ui.confirmDialog === 'function' ? ui.confirmDialog : function () { return Promise.resolve(true); };
		const ok = action === 'ND Approve'
			? await ask('Approve & Forward', 'Approve ' + code + ' (' + what + ' for ' + nation + ') and forward it to the Continental Hope for Kids Project Manager?', 'Approve & Forward', false)
			: await ask('Deny Request', 'Deny ' + code + ' for ' + nation + '? The request is closed and no stock is added.', 'Deny', true);
		if (!ok) return;

		const card = btn.closest('[data-hfk-row]');
		const buttons = card ? Array.from(card.querySelectorAll('button')) : [btn];
		const label = btn.innerHTML;
		buttons.forEach(function (b) { b.disabled = true; });
		btn.textContent = 'Saving...';
		try {
			const res = await apiPost('/inventory/restock/process', { reqCode: code, action: action, trackingInfo: '' });
			toast((res && res.message) || (action === 'Denied' ? 'Denied ' + code + '.' : 'Approved ' + code + '.'), 'success');
			if (window.EEMTS_Legacy && typeof window.EEMTS_Legacy.refreshWorkspace === 'function') {
				try { await window.EEMTS_Legacy.refreshWorkspace(); } catch (refreshErr) {}
			}
			populateHfkApprovalsModal();
			const list = document.getElementById('eemts-hfk-modal-list');
			if (list) {
				list.setAttribute('tabindex', '-1');
				list.focus();
			}
		} catch (err) {
			btn.innerHTML = label;
			buttons.forEach(function (b) { b.disabled = false; });
			toast((err && err.message) || 'Action failed.', 'danger');
		}
	}

	function applyProgramSelection(pid) {
		const nextId = (Number(gState.selectedProgramId) === Number(pid)) ? 0 : Number(pid || 0);
		gState.selectedProgramId = nextId;
		if (gState.current) {
			loadScope(gState.current.scopeType, gState.current.scopeKey, false, true);
		}
		const invRefresh = document.getElementById('btn-refresh-restocks');
		if (invRefresh && gState.current && gState.current.showStock) {
			invRefresh.click();
		}
	}

	function bindEvents() {
		const root = document.getElementById('eemts-governance-root');
		const storiesHubRoot = document.getElementById('eemts-stories-hub-root');
		const eventContainers = [root, storiesHubRoot].filter(Boolean);
		const crumbEl = document.getElementById('eemts-gov-breadcrumb');

		if (crumbEl) {
			crumbEl.addEventListener('click', function (e) {
				const btn = e.target.closest('[data-crumb-idx]');
				if (!btn) return;
				goToCrumb(Number(btn.getAttribute('data-crumb-idx')));
			});
		}

		eventContainers.forEach(function (container) {
			container.addEventListener('change', function (e) {
				if (e.target && e.target.id === 'eemts-gov-story-nation') {
					gState.storyNationFilter = e.target.value || 'ALL';
					gState.storyPageLimit = 24;
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				if (e.target && e.target.id === 'eemts-gov-story-program') {
					gState.storyProgramFilter = Number(e.target.value || 0);
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				if (e.target && e.target.id === 'eemts-gov-story-media') {
					gState.storyMediaFilter = e.target.value || 'all';
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				if (e.target && e.target.id === 'eemts-gov-story-consent') {
					gState.storyConsentFilter = e.target.value || 'all';
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				if (e.target && e.target.id === 'eemts-gov-story-sort') {
					gState.storySort = e.target.value || 'newest';
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				if (e.target && e.target.id === 'eemts-gov-ev-month') {
					gState.eventMonthFilter = e.target.value || 'ALL';
					gState.selectedEventDate = null;
					if (gState.eventMonthFilter !== 'ALL') {
						const dt = parseIsoDate(gState.eventMonthFilter + '-01');
						if (dt) gState.eventStripStart = dt;
					}
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
				}
			});

			let govCalTouchX = 0;
			let govCalTouchY = 0;
			container.addEventListener('touchstart', function (e) {
				if (!e.target.closest('#eemts-gov-cal-days') || !e.touches || !e.touches.length) return;
				govCalTouchX = e.touches[0].clientX;
				govCalTouchY = e.touches[0].clientY;
			}, { passive: true });
			container.addEventListener('touchend', function (e) {
				if (!govCalTouchX || !e.changedTouches || !e.changedTouches.length) return;
				const dx = e.changedTouches[0].clientX - govCalTouchX;
				const dy = e.changedTouches[0].clientY - govCalTouchY;
				govCalTouchX = 0;
				if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
					gState.eventStripStart = addDays(gState.eventStripStart || new Date(), dx < 0 ? 7 : -7);
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
				}
			}, { passive: true });

			container.addEventListener('click', async function (e) {
				const mTab = e.target.closest('[data-gov-month]');
				if (mTab) {
					const ym = mTab.getAttribute('data-gov-month') || 'ALL';
					gState.eventMonthFilter = ym;
					gState.selectedEventDate = null;
					if (ym !== 'ALL') {
						const dt = parseIsoDate(ym + '-01');
						if (dt) gState.eventStripStart = dt;
					} else {
						const now = new Date();
						now.setHours(0, 0, 0, 0);
						gState.eventStripStart = addDays(now, -3);
					}
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				const smBtn = e.target.closest('[data-gov-strip-mode]');
				if (smBtn) {
					gState.eventStripMode = smBtn.getAttribute('data-gov-strip-mode') || 'week';
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				if (e.target.closest('#eemts-gov-mini-prev')) {
					const cur = gState.eventStripStart || new Date();
					gState.eventStripStart = new Date(cur.getFullYear(), cur.getMonth() - 1, 1);
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				if (e.target.closest('#eemts-gov-mini-next')) {
					const cur = gState.eventStripStart || new Date();
					gState.eventStripStart = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				const vBtn = e.target.closest('[data-gov-ev-view]');
				if (vBtn) {
					gState.eventViewMode = vBtn.getAttribute('data-gov-ev-view') || 'carousel';
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				if (e.target.closest('#eemts-gov-ev-today-btn')) {
					const now = new Date();
					now.setHours(0, 0, 0, 0);
					gState.eventStripStart = addDays(now, -3);
					gState.selectedEventDate = null;
					gState.eventMonthFilter = 'ALL';
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				if (e.target.closest('#eemts-gov-ev-scroll-left')) {
					const sc = document.getElementById('eemts-gov-events-scroller');
					if (sc) sc.scrollBy({ left: -Math.max(280, sc.clientWidth * 0.75), behavior: 'smooth' });
					return;
				}
				if (e.target.closest('#eemts-gov-ev-scroll-right')) {
					const sc = document.getElementById('eemts-gov-events-scroller');
					if (sc) sc.scrollBy({ left: Math.max(280, sc.clientWidth * 0.75), behavior: 'smooth' });
					return;
				}
				if (e.target.closest('#eemts-gov-open-calendar-btn')) {
					const calTab = document.getElementById('tab-btn-calendar');
					if (calTab && !(window.EEMTS_ReactOverlays && window.EEMTS_ReactOverlays.activateTab && window.EEMTS_ReactOverlays.activateTab(calTab)) && window.bootstrap) {
						window.bootstrap?.Tab.getOrCreateInstance(calTab)?.show();
					}
					return;
				}
				if (e.target.closest('#eemts-gov-ev-prev')) {
					gState.eventStripStart = addDays(gState.eventStripStart || new Date(), -7);
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				if (e.target.closest('#eemts-gov-ev-next')) {
					gState.eventStripStart = addDays(gState.eventStripStart || new Date(), 7);
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				const dayPill = e.target.closest('[data-cal-day]');
				if (dayPill) {
					const iso = dayPill.getAttribute('data-cal-day');
					gState.selectedEventDate = (gState.selectedEventDate === iso) ? null : iso;
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				if (e.target.closest('#eemts-gov-ev-clear-day')) {
					gState.selectedEventDate = null;
					gState.eventMonthFilter = 'ALL';
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				const evCard = e.target.closest('[data-open-ev-idx]');
				if (evCard) {
					openUpcomingEvent(Number(evCard.getAttribute('data-open-ev-idx')));
					return;
				}
				const progTile = e.target.closest('[data-filter-prog-id]');
				if (progTile) {
					applyProgramSelection(Number(progTile.getAttribute('data-filter-prog-id')));
					return;
				}
				if (e.target.closest('#eemts-gov-prog-clear')) {
					applyProgramSelection(0);
					return;
				}
				if (e.target.closest('#eemts-gov-manage-progs-btn')) {
					document.getElementById('btn-manage-nation-programs')?.click();
					return;
				}
				if (e.target.closest('#eemts-gov-nd-profile-btn')) {
					openNationalDirectorModal();
					return;
				}
				if (e.target.closest('#eemts-gov-edit-profile-btn')) {
					openProfileModal();
					return;
				}
				if (e.target.closest('#eemts-gov-add-board-btn')) {
					openTeamFormModal(null, 'board');
					return;
				}
				if (e.target.closest('#eemts-gov-add-staff-btn')) {
					openTeamFormModal(null, 'staff');
					return;
				}
				if (e.target.closest('#eemts-gov-open-plan-btn')) {
					document.getElementById('btn-open-strategic-plan')?.click();
					return;
				}
				if (e.target.closest('#eemts-gov-pin-btn')) {
					if (gState.current && window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openGovPinEvent === 'function') {
						if (window.EEMTS_ReactOverlays.openGovPinEvent(gState.current)) return;
					}
					document.getElementById('eemts-gov-pin-form').reset();
					if (window.bootstrap) window.bootstrap?.Modal.getOrCreateInstance(document.getElementById('eemtsGovPinEventModal'))?.show();
					return;
				}
				const dirTab = e.target.closest('[data-dir-tab]');
				if (dirTab) {
					gState.directoryTab = dirTab.getAttribute('data-dir-tab');
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				const teamTab = e.target.closest('[data-team-tab]');
				if (teamTab) {
					gState.teamTab = teamTab.getAttribute('data-team-tab');
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				const statusFilt = e.target.closest('[data-team-status-filter]');
				if (statusFilt) {
					gState.teamStatusFilter = statusFilt.getAttribute('data-team-status-filter');
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				const editMemBtn = e.target.closest('[data-edit-member-idx]');
				if (editMemBtn && gState.current) {
					e.stopPropagation();
					const filtered = getFilteredNationalTeam(gState.current);
					const m = filtered[Number(editMemBtn.getAttribute('data-edit-member-idx'))];
					if (m) openTeamFormModal(m, m.groupType);
					return;
				}
				const memberRow = e.target.closest('[data-open-member-idx]');
				if (memberRow) {
					openMemberDetailModal(Number(memberRow.getAttribute('data-open-member-idx')));
					return;
				}
				if (e.target.closest('#eemts-gov-story-reset-filters')) {
					gState.storySearch = '';
					gState.storyFilter = 'all';
					gState.storyNationFilter = 'ALL';
					gState.storyProgramFilter = 0;
					gState.storyMediaFilter = 'all';
					gState.storyConsentFilter = 'all';
					gState.storySort = 'newest';
					gState.storyPageLimit = 24;
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				if (e.target.closest('#eemts-gov-story-load-more')) {
					gState.storyPageLimit = (gState.storyPageLimit || 24) + 24;
					renderGovernanceView();
					if (window.lucide) window.lucide.createIcons();
					return;
				}
				const syncAllBtn = e.target.closest('#eemts-gov-sync-drive-stories-btn');
				if (syncAllBtn) {
					syncAllBtn.disabled = true;
					syncAllBtn.textContent = 'Checking Drive...';
					try {
						let offset = 0;
						let totalMedia = 0;
						let totalTexts = 0;
						let totalChecked = 0;
						for (let batch = 0; batch < 25; batch++) {
							const resSync = await apiPost('/stories/sync-all-drive', { batchSize: 5, offset: offset });
							totalChecked += Number(resSync.checked || 0);
							totalMedia += Number(resSync.importedMedia || 0);
							totalTexts += Number(resSync.updatedTexts || 0);
							const rem = Number(resSync.remaining || 0);
							const tot = Number(resSync.totalPending || 0);
							if (rem <= 0 || Number(resSync.checked || 0) === 0) {
								break;
							}
							offset = Number(resSync.nextOffset || (offset + 5));
							syncAllBtn.textContent = 'Syncing (' + Math.min(offset, tot) + '/' + tot + ')...';
						}
						toast(
							totalChecked > 0
								? ('Synced ' + totalChecked + ' Drive folder(s): imported ' + totalTexts + ' story text(s) and ' + totalMedia + ' media file(s).')
								: 'All linked Google Drive stories already have their text and media synced.',
							'success'
						);
						await loadScope(gState.current.scopeType, gState.current.scopeKey, false, true);
					} catch (errSync) {
						toast(errSync.message || 'Unable to sync Drive stories.', 'danger');
						syncAllBtn.disabled = false;
						syncAllBtn.textContent = 'Sync Drive Stories';
					}
					return;
				}
				const sf = e.target.closest('[data-story-filter]');
				if (sf) {
					gState.storyFilter = sf.getAttribute('data-story-filter');
					renderGovernanceView();
					return;
				}
				const openChurch = e.target.closest('[data-open-church-id]');
				if (openChurch) {
					openChurchProfileModal(Number(openChurch.getAttribute('data-open-church-id')));
					return;
				}
				const openScope = e.target.closest('[data-open-scope]');
				if (openScope) {
					loadScope(openScope.getAttribute('data-open-scope'), openScope.getAttribute('data-scope-key'), true, false);
					return;
				}
				const defMedia = e.target.closest('[data-load-deferred-media]');
				if (defMedia) {
					e.preventDefault();
					e.stopPropagation();
					const mUrl = defMedia.getAttribute('data-load-deferred-media') || '';
					const isV = defMedia.getAttribute('data-deferred-is-video') === '1';
					const altT = defMedia.getAttribute('data-deferred-alt') || '';
					defMedia.classList.remove('eemts-deferred-media-box');
					defMedia.innerHTML = isV
						? '<video src="' + esc(mUrl) + '" controls autoplay playsinline style="width:100%;height:100%;object-fit:cover;background:#0f172a;"></video>'
						: '<img src="' + esc(mUrl) + '" alt="' + esc(altT) + '">';
					return;
				}
				const star = e.target.closest('[data-feature-story]');
				if (star && gState.current) {
					e.preventDefault();
					e.stopPropagation();
					const targetSid = Number(star.getAttribute('data-feature-story') || 0);
					const storyObj = (gState.current.stories || []).find(function (item) { return Number(item.id) === targetSid; });
					const prevState = storyObj ? Boolean(storyObj.isFeatured) : star.classList.contains('is-featured');
					const nextState = !prevState;
					if (storyObj) storyObj.isFeatured = nextState;
					star.classList.toggle('is-featured', nextState);
					star.setAttribute('aria-pressed', nextState ? 'true' : 'false');
					try {
						const resFeat = await apiPost('/governance/feature-story', {
							scopeType: gState.current.scopeType,
							scopeKey: gState.current.scopeKey,
							storyId: targetSid,
						});
						const confirmed = typeof resFeat.featured === 'boolean' ? resFeat.featured : nextState;
						if (storyObj) storyObj.isFeatured = confirmed;
						renderStoriesHubView();
						if (window.lucide) window.lucide.createIcons();
						toast(confirmed ? 'Story pinned as Featured.' : 'Story removed from Featured.', 'success');
					} catch (err) {
						if (storyObj) storyObj.isFeatured = prevState;
						renderStoriesHubView();
						if (window.lucide) window.lucide.createIcons();
						toast(err.message || 'Could not update featured story.', 'danger');
					}
					return;
				}
				const readBtn = e.target.closest('[data-open-story-event]');
				if (readBtn) {
					openStoryManagerFor(readBtn.getAttribute('data-open-story-event'), readBtn.getAttribute('data-open-story-code'));
				}
			});
		});

		// Clickable rows in National Stock Balances Table (Low Stock -> direct Restock/Add Books triage)
		const stockBalTbody = document.getElementById('eemts-stock-balances-tbody');
		if (stockBalTbody) {
			stockBalTbody.addEventListener('click', function (e) {
				const tr = e.target.closest('.eemts-stock-bal-row');
				if (!tr) return;
				const isLow = tr.getAttribute('data-is-low') === '1';
				const isHfk = tr.getAttribute('data-is-hfk') === '1';
				const progId = Number(tr.getAttribute('data-prog-id') || 0);
				const curNation = (gState.current && gState.current.scopeType === 'nation') ? gState.current.scopeKey : '';
				if (isLow && window.EEMTS_Modals) {
					if (isHfk && typeof window.EEMTS_Modals.openRestockModal === 'function') {
						window.EEMTS_Modals.openRestockModal(progId, curNation);
						return;
					}
					if (typeof window.EEMTS_Modals.openAddBooksModal === 'function') {
						window.EEMTS_Modals.openAddBooksModal(progId, curNation);
						return;
					}
				}
				const progName = tr.getAttribute('data-prog-name') || '';
				const pName = tr.getAttribute('data-p-name') || 'Primary Material';
				const pInit = tr.getAttribute('data-p-init') || '0';
				const pCurr = tr.getAttribute('data-p-curr') || '0';
				const sName = tr.getAttribute('data-s-name') || '';
				const sInit = tr.getAttribute('data-s-init') || '0';
				const sCurr = tr.getAttribute('data-s-curr') || '0';
				const dispPct = tr.getAttribute('data-disp-pct') || '0%';

				document.getElementById('gov-ev-detail-eyebrow').textContent = 'NATIONAL STOCK BALANCE';
				document.getElementById('gov-ev-detail-title').textContent = progName;
				document.getElementById('gov-ev-detail-body').innerHTML = ''
					+ '<div class="eemts-gov-record-grid">'
					+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">' + esc(pName) + ' (Initial)</span><span class="eemts-gov-record-val eemts-tabular">' + esc(pInit) + '</span></div>'
					+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">' + esc(pName) + ' (Current)</span><span class="eemts-gov-record-val eemts-tabular">' + esc(pCurr) + '</span></div>'
					+ (sName ? '<div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">' + esc(sName) + ' (Initial)</span><span class="eemts-gov-record-val eemts-tabular">' + esc(sInit) + '</span></div>' : '')
					+ (sName ? '<div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">' + esc(sName) + ' (Current)</span><span class="eemts-gov-record-val eemts-tabular">' + esc(sCurr) + '</span></div>' : '')
					+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Utilization</span><span class="eemts-gov-record-val eemts-tabular">' + esc(dispPct) + ' dispensed</span></div>'
					+ '</div>';
				if (window.bootstrap) {
					window.bootstrap?.Modal.getOrCreateInstance(document.getElementById('eemtsGovEventDetailModal'))?.show();
				}
			});
		}

		// Clickable rows in National Stock & Restock Ledger
		const restocksTbody = document.getElementById('eemts-restocks-tbody');
		if (restocksTbody) {
			restocksTbody.addEventListener('click', function (e) {
				if (e.target.closest('button')) return;
				const tr = e.target.closest('tr');
				if (!tr) return;
				const tds = Array.from(tr.querySelectorAll('td'));
				if (tds.length < 6) return;
				document.getElementById('gov-ev-detail-eyebrow').textContent = 'NATIONAL STOCK & RESTOCK RECORD';
				document.getElementById('gov-ev-detail-title').textContent = tds[0].textContent.trim();
				document.getElementById('gov-ev-detail-body').innerHTML = ''
					+ '<div class="eemts-gov-record-grid">'
					+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Nation</span><span class="eemts-gov-record-val">' + esc(tds[1].textContent.trim()) + '</span></div>'
					+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Training Program</span><span class="eemts-gov-record-val">' + esc(tds[2].textContent.trim()) + '</span></div>'
					+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Material &amp; Language</span><span class="eemts-gov-record-val">' + esc(tds[3].textContent.trim()) + '</span></div>'
					+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Quantity</span><span class="eemts-gov-record-val eemts-tabular">' + esc(tds[4].textContent.trim()) + '</span></div>'
					+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Approval Stage</span><span class="eemts-gov-record-val">' + esc(tds[5].textContent.trim()) + '</span></div>'
					+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Guidance / Notes</span><span class="eemts-gov-record-val">' + esc(tds[6] ? tds[6].textContent.trim() : '—') + '</span></div>'
					+ '</div>';
				if (window.bootstrap) {
					window.bootstrap?.Modal.getOrCreateInstance(document.getElementById('eemtsGovEventDetailModal'))?.show();
				}
			});
		}

		// Member Record Detail Modal actions
		const detailFooter = document.getElementById('gov-detail-footer');
		if (detailFooter) {
			detailFooter.addEventListener('click', async function (e) {
				if (e.target.closest('#gov-detail-edit-btn') && gState.selectedMember) {
					if (window.bootstrap) window.bootstrap?.Modal.getInstance(document.getElementById('eemtsGovMemberDetailModal'))?.hide();
					openTeamFormModal(gState.selectedMember, gState.selectedMember.groupType);
					return;
				}
				if (e.target.closest('#gov-detail-delete-btn') && gState.selectedMember && gState.current) {
					try {
						await apiPost('/governance/team/delete', {
							scopeType: gState.current.scopeType,
							scopeKey: gState.current.scopeKey,
							id: Number(gState.selectedMember.id),
						});
						if (window.bootstrap) window.bootstrap?.Modal.getInstance(document.getElementById('eemtsGovMemberDetailModal'))?.hide();
						toast('Record removed.');
						loadScope(gState.current.scopeType, gState.current.scopeKey, false, true);
					} catch (err) { toast(err.message || 'Could not remove record.', 'danger'); }
				}
			});
		}

		const teamStatusSel = document.getElementById('gov-team-status');
		if (teamStatusSel) {
			teamStatusSel.addEventListener('change', function () {
				const ylWrap = document.getElementById('gov-team-year-left-wrap');
				if (ylWrap) ylWrap.style.display = (teamStatusSel.value === 'Left') ? '' : 'none';
			});
		}

		const profForm = document.getElementById('eemts-gov-profile-form');
		if (profForm) {
			profForm.addEventListener('submit', async function (e) {
				e.preventDefault();
				if (!gState.current) return;
				try {
					await apiPost('/governance/profile', {
						scopeType: gState.current.scopeType,
						scopeKey: gState.current.scopeKey,
						eeStartedYear: document.getElementById('gov-ee-started').value,
						multiplyingStatus: document.getElementById('gov-mult-status').value,
						multiplyingYear: document.getElementById('gov-mult-year').value,
						govRegStatus: document.getElementById('gov-reg-status').value,
						govRegYear: document.getElementById('gov-reg-year').value,
						govRegNumber: document.getElementById('gov-reg-number').value,
					});
					if (window.bootstrap) window.bootstrap?.Modal.getInstance(document.getElementById('eemtsGovProfileModal'))?.hide();
					toast('Status & registration updated.');
					loadScope(gState.current.scopeType, gState.current.scopeKey, false, true);
				} catch (err) { toast(err.message || 'Failed to save.', 'danger'); }
			});
		}

		const teamForm = document.getElementById('eemts-gov-team-form');
		if (teamForm) {
			teamForm.addEventListener('submit', async function (e) {
				e.preventDefault();
				if (!gState.current) return;
				const chosenGroup = document.getElementById('gov-team-group').value;
				const chosenStatus = document.getElementById('gov-team-status').value;
				try {
					await apiPost('/governance/team', {
						scopeType: gState.current.scopeType,
						scopeKey: gState.current.scopeKey,
						id: document.getElementById('gov-team-id').value,
						groupType: chosenGroup,
						memberStatus: chosenStatus,
						fullName: document.getElementById('gov-team-name').value,
						roleTitle: document.getElementById('gov-team-role').value,
						phoneNumber: document.getElementById('gov-team-phone').value,
						yearJoined: document.getElementById('gov-team-year').value,
						yearLeft: document.getElementById('gov-team-year-left').value,
						expertiseArea: document.getElementById('gov-team-expertise').value,
					});
					gState.teamTab = chosenGroup;
					gState.teamStatusFilter = chosenStatus;
					if (window.bootstrap) window.bootstrap?.Modal.getInstance(document.getElementById('eemtsGovTeamModal'))?.hide();
					toast('Team record saved.');
					loadScope(gState.current.scopeType, gState.current.scopeKey, false, true);
				} catch (err) { toast(err.message || 'Failed to save record.', 'danger'); }
			});
		}

		const pinForm = document.getElementById('eemts-gov-pin-form');
		if (pinForm) {
			pinForm.addEventListener('submit', async function (e) {
				e.preventDefault();
				if (!gState.current) return;
				const existingPinned = (gState.current.profile && gState.current.profile.pinnedEvents) || [];
				const updated = existingPinned.concat([{
					title: document.getElementById('gov-pin-title').value,
					startDate: document.getElementById('gov-pin-start').value,
					endDate: document.getElementById('gov-pin-end').value,
					location: document.getElementById('gov-pin-location').value,
					programName: document.getElementById('gov-pin-program').value,
					nationName: gState.current.scopeType === 'nation' ? gState.current.scopeKey : '',
				}]);
				const p = gState.current.profile || {};
				try {
					await apiPost('/governance/profile', {
						scopeType: gState.current.scopeType,
						scopeKey: gState.current.scopeKey,
						eeStartedYear: p.eeStartedYear,
						multiplyingStatus: p.multiplyingStatus,
						multiplyingYear: p.multiplyingYear,
						govRegStatus: p.govRegStatus,
						govRegYear: p.govRegYear,
						govRegNumber: p.govRegNumber,
						pinnedEvents: updated,
					});
					if (window.bootstrap) window.bootstrap?.Modal.getInstance(document.getElementById('eemtsGovPinEventModal'))?.hide();
					toast('Upcoming event pinned.');
					loadScope(gState.current.scopeType, gState.current.scopeKey, false, true);
				} catch (err) { toast(err.message || 'Failed to pin event.', 'danger'); }
			});
		}

		const hfkBtn = document.getElementById('eemts-hfk-approvals-btn');
		if (hfkBtn) {
			hfkBtn.addEventListener('click', populateHfkApprovalsModal);
		}
		const hfkList = document.getElementById('eemts-hfk-modal-list');
		if (hfkList) {
			hfkList.addEventListener('click', onHfkApprovalAction);
		}

		const tabTrigger = document.getElementById('tab-btn-restocks');
		if (tabTrigger) {
			tabTrigger.addEventListener('shown.bs.tab', function () {
				if (!gState.current) loadScope('', '', false, false);
				else { renderGovernanceView(); if (window.lucide) window.lucide.createIcons(); }
			});
		}
		const storiesTabTrigger = document.getElementById('tab-btn-stories');
		if (storiesTabTrigger) {
			storiesTabTrigger.addEventListener('shown.bs.tab', function () {
				gState.storyFilter = gState.pendingStoryFilter || gState.storyFilter || 'all';
				gState.pendingStoryFilter = null;
				if (!gState.current) loadScope('', '', false, false);
				else { renderStoriesHubView(); if (window.lucide) window.lucide.createIcons(); }
			});
		}
	}

	if (window.EEMTS_registerModuleVersion) window.EEMTS_registerModuleVersion('governance-hub', '6.9.1');
	window.EEMTS_GovernanceHub = {
		openStoriesView: async function (filterType, scopeType, scopeKey) {
			gState.pendingStoryFilter = filterType || 'all';
			gState.storyFilter = filterType || 'all';
			gState.storyPageLimit = 24;
			const tabBtn = document.getElementById('tab-btn-stories');
			if (tabBtn && !(window.EEMTS_ReactOverlays && window.EEMTS_ReactOverlays.activateTab && window.EEMTS_ReactOverlays.activateTab(tabBtn)) && window.bootstrap) {
				window.bootstrap?.Tab.getOrCreateInstance(tabBtn)?.show();
			}
			// The mobile bottom bar follows the tab change itself (state.js syncMobileNav on shown.bs.tab).
			if (scopeType && scopeKey) {
				gState.history = [];
				await loadScope(scopeType, scopeKey, false, false);
			} else if (!gState.current) {
				await loadScope('', '', false, false);
			}
			gState.storyFilter = filterType || 'all';
			renderStoriesHubView();
			if (window.lucide) window.lucide.createIcons();
			// Recorded after the scope has loaded, so a React screen sees the request with its final data.
			gState.storyRequest = { filter: filterType || 'all', seq: gState.storyRequest.seq + 1 };
			emitGovernanceUpdated();
			window.scrollTo({ top: 0, behavior: 'smooth' });
		},
		/* Read-only access for React screens. Do not mutate the returned object. */
		getCurrent: function () {
			return gState.current;
		},
		/* The last completed openStoriesView() request: React applies the filter when seq changes. */
		getStoryRequest: function () {
			return gState.storyRequest;
		},
		reload: function () {
			if (!gState.current) return loadScope('', '', false, false);
			return loadScope(gState.current.scopeType, gState.current.scopeKey, false, true);
		},
		/* Records a confirmed (or rolled back) featured flag on the loaded scope data. */
		setStoryFeatured: function (storyId, featured) {
			const story = gState.current ? (gState.current.stories || []).find(function (item) { return Number(item.id) === Number(storyId); }) : null;
			if (!story) return;
			story.isFeatured = Boolean(featured);
			renderStoriesHubView();
			emitGovernanceUpdated();
		},
		openStoryManager: function (kind, code) {
			openStoryManagerFor(kind, code);
		},
		/* Parent scopes visited before the current one (breadcrumbs). */
		getHistory: function () {
			return gState.history;
		},
		getLoadState: function () {
			return gState.loadState;
		},
		/* Drills into a child scope, keeping the current one in the breadcrumbs. */
		openScope: function (scopeType, scopeKey) {
			return loadScope(scopeType, scopeKey, true, false);
		},
		goToCrumb: function (idx) {
			goToCrumb(Number(idx));
		},
		/* Toggles the program filter (selecting the active program clears it), as a program logo does. */
		selectProgram: function (programId) {
			applyProgramSelection(Number(programId || 0));
		},
		openUpcomingEvent: function (idx) {
			openUpcomingEvent(Number(idx));
		},
		openProfileEditor: function () {
			openProfileModal();
		},
		openNationalDirector: function () {
			openNationalDirectorModal();
		},
		openManagePrograms: function () {
			document.getElementById('btn-manage-nation-programs')?.click();
		},
		openStrategicPlan: function () {
			document.getElementById('btn-open-strategic-plan')?.click();
		},
		openChurchProfile: function (churchId) {
			if (Number(churchId) > 0) {
				openChurchProfileModal(Number(churchId));
			}
		},
		openAddTeamMember: function (groupType) {
			openTeamFormModal(null, groupType === 'board' ? 'board' : 'staff');
		},
		openTeamMember: function (member) {
			if (member) {
				showMemberDetailModal(member);
			}
		},
		openEditTeamMember: function (member) {
			if (member) {
				openTeamFormModal(member, member.groupType || 'staff');
			}
		},
		init: function () {
			if (!gState.initialized) {
				bindEvents();
				gState.initialized = true;
			}
			gState.history = [];
			loadScope('', '', false, false);
		},
		open: function (scopeType, scopeKey) {
			gState.history = [];
			loadScope(scopeType, scopeKey, false, false);
		},
		getSelectedProgramId: function () {
			return Number(gState.selectedProgramId || 0);
		},
		setProgramFilter: function (progId) {
			const nextId = Number(progId || 0);
			if (gState.current && Number(gState.selectedProgramId || 0) !== nextId) {
				gState.selectedProgramId = nextId;
				loadScope(gState.current.scopeType, gState.current.scopeKey, false, true);
			}
		},
		getPinnedEvents: function () {
			return (gState.current && gState.current.profile && Array.isArray(gState.current.profile.pinnedEvents)) ? gState.current.profile.pinnedEvents : [];
		},
		canEditCurrentScope: function () {
			return Boolean(gState.current && gState.current.canEdit);
		},
		ensureLoaded: async function () {
			if (!gState.initialized) {
				bindEvents();
				gState.initialized = true;
			}
			if (!gState.current) {
				// The signed-in context comes from the state.js bridge; before sign-in there is nothing to load.
				const legacyState = window.EEMTS_Legacy && typeof window.EEMTS_Legacy.getState === 'function' ? window.EEMTS_Legacy.getState() : null;
				const ctx = legacyState && legacyState.context ? legacyState.context : null;
				if (!ctx) return null;
				let initType = '';
				let initKey = '';
				if (!ctx.isGlobal) {
					if (ctx.userNation && String(ctx.userNation).toLowerCase() !== 'all') {
						initType = 'nation';
						initKey = String(ctx.userNation);
					} else if (Array.isArray(ctx.ndNations) && ctx.ndNations.length) {
						initType = 'nation';
						initKey = String(ctx.ndNations[0]);
					} else if (Array.isArray(ctx.authRegions) && ctx.authRegions.length) {
						initType = 'region';
						initKey = String(ctx.authRegions[0]);
					} else if (Array.isArray(ctx.authContinents) && ctx.authContinents.length) {
						initType = 'continent';
						initKey = String(ctx.authContinents[0]);
					}
				}
				await loadScope(initType, initKey, false, false);
			}
			return gState.current;
		},
		openPinModal: async function () {
			const cur = await this.ensureLoaded();
			if (!cur || !cur.canEdit) {
				toast('You do not have permission to pin events for this scope.', 'warning');
				return;
			}
			if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openGovPinEvent === 'function') {
				if (window.EEMTS_ReactOverlays.openGovPinEvent(cur)) return;
			}
			const form = document.getElementById('eemts-gov-pin-form');
			if (form) form.reset();
			const modalEl = document.getElementById('eemtsGovPinEventModal');
			if (modalEl && window.bootstrap) {
				window.bootstrap?.Modal.getOrCreateInstance(modalEl)?.show();
			}
		},
	};
})();
