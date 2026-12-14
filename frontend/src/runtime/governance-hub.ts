/**
 * Native TypeScript runtime for window.EEMTS_GovernanceHub.
 * Owns the active Global / Continent / Region / Nation governance scope, breadcrumbs,
 * program filter, /governance API fetching, HFK restock approval helper, and React bridge events.
 */
import type { GovernanceHub, GovernanceScope, ScopeCrumb, ScopeType, StoryKind, TeamMemberRecord } from '../governance';

interface RestockRow {
	req_code?: string;
	nation_name?: string;
	program_name?: string;
	material_type?: string;
	language?: string;
	quantity?: number | string;
	status?: string;
	requester_name?: string;
	notes?: string;
}

interface StockByProg {
	programName?: string;
	currPrimary?: number | string;
	currSecondary?: number | string;
}

export interface GovernanceRuntime extends GovernanceHub {
	init: () => void;
	open: (scopeType: ScopeType, scopeKey: string) => Promise<void>;
	setProgramFilter: (progId: number) => void;
	getPinnedEvents: () => unknown[];
	canEditCurrentScope: () => boolean;
	openPinModal: () => Promise<void>;
	isConditionalConsent: (status: string) => boolean;
}

export function createGovernanceRuntime(): GovernanceRuntime {
	const gState: {
		current: (GovernanceScope & { stock?: { byProgram?: StockByProg[] } }) | null;
		history: ScopeCrumb[];
		selectedProgramId: number;
		storyFilter: StoryKind;
		pendingStoryFilter: StoryKind | null;
		storyRequest: { filter: StoryKind; seq: number };
		loadState: { loading: boolean; error: string };
		initialized: boolean;
	} = {
		current: null,
		history: [],
		selectedProgramId: 0,
		storyFilter: 'all',
		pendingStoryFilter: null,
		storyRequest: { filter: 'all', seq: 0 },
		loadState: { loading: false, error: '' },
		initialized: false,
	};

	function esc(str: unknown): string {
		if (window.EEMTS_UI && typeof window.EEMTS_UI.escapeHtml === 'function') {
			return window.EEMTS_UI.escapeHtml(str);
		}
		return String(str == null ? '' : str)
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;');
	}

	// Story forms and the database store conditional consent as 'context'; older payloads used 'conditional'.
	function isConditionalConsent(status: string): boolean {
		return status === 'context' || status === 'conditional';
	}

	async function parseApiResponse(res: Response): Promise<Record<string, unknown>> {
		let data: Record<string, unknown> | null = null;
		try {
			data = (await res.json()) as Record<string, unknown>;
		} catch {
			data = null;
		}
		if (!res.ok) {
			const msg = String(data?.error || data?.message || `Request failed (${res.status})`);
			throw new Error(msg);
		}
		return data || {};
	}

	function getGovHeaders(nonce: string, method = 'GET'): Record<string, string> {
		const auth = (window as unknown as { EEMTS_Auth?: { headers?: (m: string) => Record<string, string> } }).EEMTS_Auth;
		return Object.assign({ 'X-WP-Nonce': nonce || '' }, auth?.headers ? auth.headers(method) : {});
	}

	async function refreshRestNonceIfNeeded(): Promise<string> {
		const cfg = (window.EEMTS_CONFIG || {}) as { restUrl?: string; nonce?: string; restNonce?: string };
		const auth = (window as unknown as { EEMTS_Auth?: { absorb?: (d: unknown) => void } }).EEMTS_Auth;
		try {
			const bRes = await fetch((cfg.restUrl || '/wp-json/eemts/v1') + '/bootstrap', {
				credentials: 'same-origin',
				cache: 'no-store',
				headers: getGovHeaders(cfg.nonce || cfg.restNonce || ''),
			});
			const bData = (await bRes.json()) as { restNonce?: string };
			if (bData && bData.restNonce) {
				cfg.nonce = bData.restNonce;
				auth?.absorb?.(bData);
				return bData.restNonce;
			}
		} catch { /* noop */ }
		return cfg.nonce || cfg.restNonce || '';
	}

	async function apiGet(path: string): Promise<Record<string, unknown>> {
		const cfg = (window.EEMTS_CONFIG || {}) as { restUrl?: string; nonce?: string; restNonce?: string };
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

	async function apiPost(path: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
		const cfg = (window.EEMTS_CONFIG || {}) as { restUrl?: string; nonce?: string; restNonce?: string };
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

	function emitGovernanceUpdated(): void {
		try {
			window.dispatchEvent(new CustomEvent('eemts:governance-updated', {
				detail: { scopeType: gState.current ? gState.current.scopeType : '', scopeKey: gState.current ? gState.current.scopeKey : '' },
			}));
		} catch { /* noop */ }
	}

	function openStoryManagerFor(kind: string, code: string): void {
		const stories = (window as unknown as { EEMTS_Stories?: { openStoryManager?: (...a: unknown[]) => void } }).EEMTS_Stories;
		if (!stories || typeof stories.openStoryManager !== 'function') return;
		stories.openStoryManager(
			kind,
			code,
			(t: string, c: string) => apiGet(`/stories/${t}/${encodeURIComponent(c)}`),
			null,
			null,
			() => { if (gState.current) void loadScope(gState.current.scopeType, gState.current.scopeKey, false, true); },
			{},
			false
		);
	}

	function toast(msg: string, type?: string): void {
		window.EEMTS_UI?.toast?.(msg, (type || 'success') as 'success' | 'danger' | 'warning' | 'info' | 'primary');
	}

	function syncNationStockAndHfkButton(d: GovernanceScope): void {
		const stockCard = document.getElementById('eemts-nation-stock-anchor');
		if (stockCard) stockCard.classList.toggle('tw-hidden', !d.showStock);
		const hfkBtn = document.getElementById('eemts-hfk-approvals-btn');
		if (hfkBtn) hfkBtn.classList.toggle('tw-hidden', !(d.showStock && d.canApproveHfk));
	}

	async function loadScope(scopeType: string, scopeKey: string, pushHistory: boolean, keepProgramFilter: boolean): Promise<void> {
		if (pushHistory && gState.current) {
			gState.history.push({
				scopeType: gState.current.scopeType,
				scopeKey: gState.current.scopeKey,
				displayName: gState.current.displayName || gState.current.scopeKey,
			});
		}
		if (!keepProgramFilter) {
			gState.selectedProgramId = 0;
		}
		gState.loadState = { loading: true, error: '' };
		emitGovernanceUpdated();

		try {
			const params: string[] = [];
			if (scopeType && scopeKey) {
				params.push('scope_type=' + encodeURIComponent(scopeType));
				params.push('scope_key=' + encodeURIComponent(scopeKey));
			}
			if (gState.selectedProgramId > 0) {
				params.push('program_id=' + encodeURIComponent(gState.selectedProgramId));
			}
			const qs = params.length ? ('?' + params.join('&')) : '';
			const data = (await apiGet('/governance' + qs)) as unknown as GovernanceScope & { stock?: { byProgram?: StockByProg[] } };
			gState.current = data;
			gState.loadState = { loading: false, error: '' };
			try {
				window.dispatchEvent(new CustomEvent('eemts:scope-changed', {
					detail: { scopeType: data.scopeType, scopeKey: data.scopeKey, source: 'governance' },
				}));
			} catch { /* noop */ }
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
			} catch { /* noop */ }
		} catch (err) {
			gState.loadState = { loading: false, error: String(err instanceof Error ? err.message : 'Request failed') };
			emitGovernanceUpdated();
		}
	}

	const getOverlays = () => (window as unknown as { EEMTS_ReactOverlays?: Record<string, (...a: unknown[]) => boolean> }).EEMTS_ReactOverlays;

	function openProfileModal(): void {
		const d = gState.current;
		if (!d || !d.canEdit || d.scopeType !== 'nation') return;
		getOverlays()?.openGovProfile?.(d);
	}

	function openNationalDirectorModal(): void {
		const d = gState.current;
		if (!d || !d.nationalDirector) return;
		getOverlays()?.openGovNd?.(d);
	}

	function openEventDetailModal(idx: number): void {
		const d = gState.current;
		if (!d || !Array.isArray(d.upcoming)) return;
		const ev = d.upcoming[idx];
		if (!ev) return;
		getOverlays()?.openGovEventDetail?.(ev);
	}

	function openUpcomingEvent(idx: number): void {
		const evObj = (gState.current && Array.isArray(gState.current.upcoming)) ? gState.current.upcoming[idx] : null;
		const openDrawer = (window as unknown as { EEMTS_OpenRecordDrawer?: (t: string, c: string) => void }).EEMTS_OpenRecordDrawer;
		if (evObj && (evObj.eventKind === 'workshop' || evObj.eventKind === 'implementation') && typeof openDrawer === 'function') {
			openDrawer(evObj.eventKind, String(evObj.code || ''));
			return;
		}
		openEventDetailModal(idx);
	}

	function goToCrumb(idx: number): void {
		const target = gState.history[idx];
		if (!target) return;
		gState.history = gState.history.slice(0, idx);
		void loadScope(target.scopeType, target.scopeKey, false, false);
	}

	function showMemberDetailModal(m: TeamMemberRecord): void {
		const d = gState.current;
		if (!d || d.scopeType !== 'nation' || !m) return;
		getOverlays()?.openGovTeamDetail?.(d, m);
	}

	function openTeamFormModal(member: TeamMemberRecord | null, defaultGroup?: 'board' | 'staff'): void {
		const grp = member ? member.groupType : (defaultGroup || 'board');
		if (gState.current) {
			getOverlays()?.openGovTeamForm?.(gState.current, member || null, grp === 'board' ? 'board' : 'staff');
		}
	}

	async function openChurchProfileModal(churchId: number): Promise<void> {
		getOverlays()?.openChurchProfile?.(Number(churchId));
	}

	function hfkLegacyState(): { context?: Record<string, unknown>; restocks?: RestockRow[] } | null {
		return window.EEMTS_Legacy && typeof window.EEMTS_Legacy.getState === 'function'
			? (window.EEMTS_Legacy.getState() as unknown as { context?: Record<string, unknown>; restocks?: RestockRow[] })
			: null;
	}

	/* Same rules as the Restocks tab and RestRoutes::handle_process_restock: the server decides. */
	function hfkRequestActionsHtml(r: RestockRow, ctx: Record<string, unknown>): string {
		const code = String(r.req_code || '');
		const nation = String(r.nation_name || '');
		const status = String(r.status || '');
		const isAdmin = Boolean(ctx.isAdmin);
		const ndNations = Array.isArray(ctx.ndNations) ? (ctx.ndNations as string[]) : [];
		const isNd = isAdmin || ndNations.indexOf(nation) !== -1;
		const isMgr = isAdmin || Boolean(ctx.isContinentalHfkManager);
		if (status === 'Pending ND Approval') {
			if (!isNd) return '<div class="eemts-card-sub tw-mt-2">Awaiting the National Director of ' + esc(nation) + '.</div>';
			return '<div class="eemts-hfk-actions tw-flex tw-flex-wrap tw-gap-2 tw-mt-2">'
				+ '<button type="button" class="eemts-ui-btn eemts-btn-primary" data-hfk-act="ND Approve" data-code="' + esc(code) + '" aria-label="Approve and forward ' + esc(code) + ' to the Continental Hope for Kids Project Manager">Approve &amp; Forward to HFK Manager</button>'
				+ '<button type="button" class="eemts-ui-btn eemts-ui-btn-danger" data-hfk-act="Denied" data-code="' + esc(code) + '" aria-label="Deny ' + esc(code) + '">Deny</button>'
				+ '</div>';
		}
		if (status === 'Completed' || status === 'Denied') return '';
		if (isMgr) {
			const label = status === 'Pending Continental HFK Manager' ? 'Approve &amp; Issue Guidance' : 'Update Status &amp; Guidance';
			return '<div class="eemts-hfk-actions tw-flex tw-flex-wrap tw-gap-2 tw-mt-2">'
				+ '<button type="button" class="eemts-ui-btn eemts-btn-primary" data-hfk-guidance="1" data-code="' + esc(code) + '" aria-label="' + label.replace('&amp;', 'and') + ' for ' + esc(code) + '">' + label + '</button>'
				+ '</div>';
		}
		return status === 'Pending Continental HFK Manager'
			? '<div class="eemts-card-sub tw-mt-2">Awaiting the Continental Hope for Kids Project Manager.</div>'
			: '';
	}

	function populateHfkApprovalsModal(): void {
		const host = document.getElementById('eemts-hfk-modal-list');
		if (!host || !gState.current) return;
		const nationName = (gState.current.displayName || '').toLowerCase();
		const legacyState = hfkLegacyState();
		const ctx = legacyState?.context || {};
		const allReqs = Array.isArray(legacyState?.restocks) ? legacyState!.restocks! : [];
		const structured = allReqs.filter((r) => {
			const code = String(r.req_code || '').toLowerCase();
			const nat = String(r.nation_name || '').toLowerCase();
			return code.indexOf('book-') !== 0 && (!nationName || nat === nationName);
		});
		const isOpen = (r: RestockRow) => {
			const st = String(r.status || '');
			return st !== 'Completed' && st !== 'Denied';
		};
		structured.sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)));
		const stockRow = Array.isArray(gState.current.stock?.byProgram)
			? gState.current.stock!.byProgram!.find((p) => String(p.programName || '').toLowerCase().indexOf('hope for kids') !== -1) || null
			: null;
		const availAb = stockRow ? Number(stockRow.currSecondary || 0) : null;
		const availTb = stockRow ? Number(stockRow.currPrimary || 0) : null;

		if (!structured.length) {
			host.innerHTML = '<div class="eemts-gov-empty">No Hope for Kids restock requests currently listed for ' + esc(gState.current.displayName || 'this nation') + '.</div>';
			return;
		}

		host.innerHTML = '<div class="tw-flex tw-flex-col tw-gap-2">' + structured.map((r) => {
			const reqNum = Number(r.quantity || 0);
			const isTb = String(r.material_type || '').toUpperCase() === 'TB' || String(r.material_type || '').toLowerCase().indexOf('teacher') !== -1;
			const curBal = isTb ? availTb : availAb;
			const diffHtml = (curBal !== null && reqNum > 0 && isOpen(r))
				? '<div class="eemts-diff-strip tw-mt-2"><span class="eemts-diff-add">Requested: <strong>+' + reqNum.toLocaleString() + '</strong></span><span class="eemts-diff-add">Current: <strong>' + curBal.toLocaleString() + '</strong> &rarr; Projected: <strong>' + (curBal + reqNum).toLocaleString() + '</strong></span></div>'
				: '';
			const who = r.requester_name ? '<div class="eemts-card-sub">Requested by ' + esc(r.requester_name) + '</div>' : '';
			const notes = r.notes ? '<div class="eemts-card-sub">' + esc(r.notes) + '</div>' : '';
			return '<div class="eemts-sp-prog" data-hfk-row="' + esc(r.req_code || '') + '">'
				+ '<div class="tw-flex tw-justify-between tw-items-center tw-mb-1">'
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

	async function onHfkApprovalAction(e: Event): Promise<void> {
		const target = e.target as Element | null;
		const btn = target?.closest?.('button[data-code]') as HTMLButtonElement | null;
		if (!btn || btn.disabled) return;
		const code = btn.getAttribute('data-code') || '';
		const legacyState = hfkLegacyState();
		const rows = Array.isArray(legacyState?.restocks) ? legacyState!.restocks! : [];
		const row = rows.find((x) => String(x.req_code || '') === code);
		if (!row) {
			toast('This request is no longer listed. Refresh and try again.', 'warning');
			return;
		}

		if (btn.hasAttribute('data-hfk-guidance')) {
			const openGuidance = (): void => {
				const modals = (window as unknown as { EEMTS_Modals?: { openHfkGuidanceModal?: (r: RestockRow) => void } }).EEMTS_Modals;
				modals?.openHfkGuidanceModal?.(row);
			};
			openGuidance();
			return;
		}

		const action = btn.getAttribute('data-hfk-act');
		if (action !== 'ND Approve' && action !== 'Denied') return;
		const nation = String(row.nation_name || '');
		const what = Number(row.quantity || 0).toLocaleString() + ' ' + String(row.material_type || '') + ' (' + String(row.language || '') + ')';
		const ui = window.EEMTS_UI;
		const ask = typeof ui?.confirmDialog === 'function' ? ui.confirmDialog : () => Promise.resolve(true);
		const ok = action === 'ND Approve'
			? await ask('Approve & Forward', 'Approve ' + code + ' (' + what + ' for ' + nation + ') and forward it to the Continental Hope for Kids Project Manager?', 'Approve & Forward', false)
			: await ask('Deny Request', 'Deny ' + code + ' for ' + nation + '? The request is closed and no stock is added.', 'Deny', true);
		if (!ok) return;

		const card = btn.closest('[data-hfk-row]');
		const buttons = card ? Array.from(card.querySelectorAll('button')) : [btn];
		const label = btn.innerHTML;
		buttons.forEach((b) => { b.disabled = true; });
		btn.textContent = 'Saving...';
		try {
			const res = await apiPost('/inventory/restock/process', { reqCode: code, action, trackingInfo: '' });
			toast(String(res?.message || (action === 'Denied' ? 'Denied ' + code + '.' : 'Approved ' + code + '.')), 'success');
			if (window.EEMTS_Legacy && typeof window.EEMTS_Legacy.refreshWorkspace === 'function') {
				try { await window.EEMTS_Legacy.refreshWorkspace(); } catch { /* noop */ }
			}
			populateHfkApprovalsModal();
			const list = document.getElementById('eemts-hfk-modal-list');
			if (list) {
				list.setAttribute('tabindex', '-1');
				list.focus();
			}
		} catch (err) {
			btn.innerHTML = label;
			buttons.forEach((b) => { b.disabled = false; });
			toast(err instanceof Error ? err.message : 'Action failed.', 'danger');
		}
	}

	function applyProgramSelection(pid: number): void {
		const nextId = (Number(gState.selectedProgramId) === Number(pid)) ? 0 : Number(pid || 0);
		gState.selectedProgramId = nextId;
		if (gState.current) {
			void loadScope(gState.current.scopeType, gState.current.scopeKey, false, true);
		}
	}

	function bindEvents(): void {
		const hfkBtn = document.getElementById('eemts-hfk-approvals-btn');
		if (hfkBtn) hfkBtn.addEventListener('click', populateHfkApprovalsModal);
		const hfkList = document.getElementById('eemts-hfk-modal-list');
		if (hfkList) hfkList.addEventListener('click', (e) => { void onHfkApprovalAction(e); });

		const tabTrigger = document.getElementById('tab-btn-restocks');
		if (tabTrigger) {
			tabTrigger.addEventListener('shown.bs.tab', () => {
				if (!gState.current) void loadScope('', '', false, false);
			});
		}
		const storiesTabTrigger = document.getElementById('tab-btn-stories');
		if (storiesTabTrigger) {
			storiesTabTrigger.addEventListener('shown.bs.tab', () => {
				gState.storyFilter = gState.pendingStoryFilter || gState.storyFilter || 'all';
				gState.pendingStoryFilter = null;
				if (!gState.current) void loadScope('', '', false, false);
			});
		}
	}

	return {
		isConditionalConsent,
		openStoriesView: async (filterType: StoryKind, scopeType?: ScopeType, scopeKey?: string) => {
			gState.pendingStoryFilter = filterType || 'all';
			gState.storyFilter = filterType || 'all';
			const tabBtn = document.getElementById('tab-btn-stories');
			if (tabBtn) getOverlays()?.activateTab?.(tabBtn);
			if (scopeType && scopeKey) {
				gState.history = [];
				await loadScope(scopeType, scopeKey, false, false);
			} else if (!gState.current) {
				await loadScope('', '', false, false);
			}
			gState.storyFilter = filterType || 'all';
			gState.storyRequest = { filter: filterType || 'all', seq: gState.storyRequest.seq + 1 };
			emitGovernanceUpdated();
			window.scrollTo({ top: 0, behavior: 'smooth' });
		},
		getCurrent: () => gState.current,
		getStoryRequest: () => gState.storyRequest,
		reload: () => {
			if (!gState.current) return loadScope('', '', false, false);
			return loadScope(gState.current.scopeType, gState.current.scopeKey, false, true);
		},
		setStoryFeatured: (storyId: number | string, featured: boolean) => {
			const story = gState.current?.stories?.find((item) => Number(item.id) === Number(storyId));
			if (!story) return;
			story.isFeatured = Boolean(featured);
			emitGovernanceUpdated();
		},
		openStoryManager: (kind: string, code: string) => {
			openStoryManagerFor(kind, code);
		},
		getHistory: () => gState.history,
		getLoadState: () => gState.loadState,
		openScope: (scopeType: ScopeType, scopeKey: string) => loadScope(scopeType, scopeKey, true, false),
		goToCrumb: (idx: number) => goToCrumb(Number(idx)),
		selectProgram: (programId: number) => applyProgramSelection(Number(programId || 0)),
		openUpcomingEvent: (idx: number) => openUpcomingEvent(Number(idx)),
		openProfileEditor: () => openProfileModal(),
		openNationalDirector: () => openNationalDirectorModal(),
		openManagePrograms: () => {
			if (getOverlays()?.openManagePrograms?.()) return;
			document.getElementById('btn-manage-nation-programs')?.click();
		},
		openStrategicPlan: () => {
			if (getOverlays()?.openStrategicPlan?.()) return;
			document.getElementById('btn-open-strategic-plan')?.click();
		},
		openChurchProfile: (churchId: number) => {
			if (Number(churchId) > 0) void openChurchProfileModal(Number(churchId));
		},
		openAddTeamMember: (groupType: 'board' | 'staff') => {
			openTeamFormModal(null, groupType === 'board' ? 'board' : 'staff');
		},
		openTeamMember: (member: TeamMemberRecord) => {
			if (member) showMemberDetailModal(member);
		},
		openEditTeamMember: (member: TeamMemberRecord) => {
			if (member) openTeamFormModal(member, member.groupType || 'staff');
		},
		init: () => {
			if (!gState.initialized) {
				bindEvents();
				gState.initialized = true;
			}
			gState.history = [];
			void loadScope('', '', false, false);
		},
		open: (scopeType: ScopeType, scopeKey: string) => {
			gState.history = [];
			return loadScope(scopeType, scopeKey, false, false);
		},
		getSelectedProgramId: () => Number(gState.selectedProgramId || 0),
		setProgramFilter: (progId: number) => {
			const nextId = Number(progId || 0);
			if (gState.current && Number(gState.selectedProgramId || 0) !== nextId) {
				gState.selectedProgramId = nextId;
				void loadScope(gState.current.scopeType, gState.current.scopeKey, false, true);
			}
		},
		getPinnedEvents: () => (Array.isArray(gState.current?.profile?.pinnedEvents) ? gState.current!.profile!.pinnedEvents! : []),
		canEditCurrentScope: () => Boolean(gState.current?.canEdit),
		ensureLoaded: async () => {
			if (!gState.initialized) {
				bindEvents();
				gState.initialized = true;
			}
			if (!gState.current) {
				const legacyState = window.EEMTS_Legacy && typeof window.EEMTS_Legacy.getState === 'function' ? window.EEMTS_Legacy.getState() : null;
				const ctx = legacyState?.context as Record<string, unknown> | null | undefined;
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
			getOverlays()?.openGovPinEvent?.(cur);
		},
	};
}

export function initGovernanceRuntime(force = false): GovernanceRuntime {
	const w = window as unknown as { EEMTS_GovernanceHub?: GovernanceRuntime };
	if (force || !w.EEMTS_GovernanceHub) {
		w.EEMTS_GovernanceHub = createGovernanceRuntime();
	}
	return w.EEMTS_GovernanceHub;
}
