(function () {
	'use strict';

	const gState = {
		current: null,
		history: [],
		selectedProgramId: 0,
		storyFilter: 'all',
		pendingStoryFilter: null,
		storyRequest: { filter: 'all', seq: 0 },
		loadState: { loading: false, error: '' },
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

	// Story forms and the database store conditional consent as 'context'; older payloads used 'conditional'.
	function isConditionalConsent(status) {
		return status === 'context' || status === 'conditional';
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

	async function loadScope(scopeType, scopeKey, pushHistory, keepProgramFilter) {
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
			gState.storyFilter = 'all';

			const activeTitle = data.displayName || (data.scopeType ? (data.scopeType.charAt(0).toUpperCase() + data.scopeType.slice(1)) : 'Nation');
			if (!gState.history.length) {
				const tabLabel = document.getElementById('eemts-tab-governance-label');
				if (tabLabel) tabLabel.textContent = activeTitle;
				const mbnLabel = document.getElementById('eemts-mbn-governance-label');
				if (mbnLabel) mbnLabel.textContent = activeTitle;
			}

			syncNationStockAndHfkButton(data);
			emitGovernanceUpdated();
			try {
				const u = new URL(window.location.href);
				u.searchParams.set('scope', data.scopeType);
				u.searchParams.set('key', data.scopeKey);
				window.history.replaceState({}, '', u.toString());
			} catch (e) {}
		} catch (err) {
			gState.loadState = { loading: false, error: String(err && err.message ? err.message : 'Request failed') };
			emitGovernanceUpdated();
		}
	}

	function openProfileModal() {
		const d = gState.current;
		if (!d || !d.canEdit || d.scopeType !== 'nation') return;
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openGovProfile === 'function') {
			window.EEMTS_ReactOverlays.openGovProfile(d);
		}
	}

	function openNationalDirectorModal() {
		const d = gState.current;
		if (!d || !d.nationalDirector) return;
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openGovNd === 'function') {
			window.EEMTS_ReactOverlays.openGovNd(d);
		}
	}

	function openEventDetailModal(idx) {
		const d = gState.current;
		if (!d || !Array.isArray(d.upcoming)) return;
		const ev = d.upcoming[idx];
		if (!ev) return;
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openGovEventDetail === 'function') {
			window.EEMTS_ReactOverlays.openGovEventDetail(ev);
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

	function showMemberDetailModal(m) {
		const d = gState.current;
		if (!d || d.scopeType !== 'nation' || !m) return;
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openGovTeamDetail === 'function') {
			window.EEMTS_ReactOverlays.openGovTeamDetail(d, m);
		}
	}

	function openTeamFormModal(member, defaultGroup) {
		const grp = member ? member.groupType : (defaultGroup || 'board');
		if (gState.current && window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openGovTeamForm === 'function') {
			window.EEMTS_ReactOverlays.openGovTeamForm(gState.current, member || null, grp === 'board' ? 'board' : 'staff');
		}
	}

	async function openChurchProfileModal(churchId) {
		if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openChurchProfile === 'function') {
			window.EEMTS_ReactOverlays.openChurchProfile(Number(churchId));
		}
	}

	function hfkLegacyState() {
		return window.EEMTS_Legacy && typeof window.EEMTS_Legacy.getState === 'function' ? window.EEMTS_Legacy.getState() : null;
	}

	/* Same rules as the Restocks tab and RestRoutes::handle_process_restock: the server decides. */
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
	}

	function bindEvents() {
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
			});
		}
		const storiesTabTrigger = document.getElementById('tab-btn-stories');
		if (storiesTabTrigger) {
			storiesTabTrigger.addEventListener('shown.bs.tab', function () {
				gState.storyFilter = gState.pendingStoryFilter || gState.storyFilter || 'all';
				gState.pendingStoryFilter = null;
				if (!gState.current) loadScope('', '', false, false);
			});
		}
	}

	if (window.EEMTS_registerModuleVersion) window.EEMTS_registerModuleVersion('governance-hub', '6.9.2');
	window.EEMTS_GovernanceHub = {
		isConditionalConsent: isConditionalConsent,
		openStoriesView: async function (filterType, scopeType, scopeKey) {
			gState.pendingStoryFilter = filterType || 'all';
			gState.storyFilter = filterType || 'all';
			const tabBtn = document.getElementById('tab-btn-stories');
			if (tabBtn && !(window.EEMTS_ReactOverlays && window.EEMTS_ReactOverlays.activateTab && window.EEMTS_ReactOverlays.activateTab(tabBtn)) && window.bootstrap) {
				window.bootstrap?.Tab.getOrCreateInstance(tabBtn)?.show();
			}
			if (scopeType && scopeKey) {
				gState.history = [];
				await loadScope(scopeType, scopeKey, false, false);
			} else if (!gState.current) {
				await loadScope('', '', false, false);
			}
			gState.storyFilter = filterType || 'all';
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
			if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openManagePrograms === 'function') {
				if (window.EEMTS_ReactOverlays.openManagePrograms()) return;
			}
			document.getElementById('btn-manage-nation-programs')?.click();
		},
		openStrategicPlan: function () {
			if (window.EEMTS_ReactOverlays && typeof window.EEMTS_ReactOverlays.openStrategicPlan === 'function') {
				if (window.EEMTS_ReactOverlays.openStrategicPlan()) return;
			}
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
				window.EEMTS_ReactOverlays.openGovPinEvent(cur);
			}
		},
	};
})();
