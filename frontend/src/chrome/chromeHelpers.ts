import { allTimeLabel } from '../runtime/dataWindow';
/**
 * Shared helpers for the React Outer Workspace Chrome components
 * (TopNavbar, GreetingFilterBar, MobileBottomNav, PortalFooter).
 */
import { useEffect, useState } from 'react';
import type { LegacyState } from '../legacy';
import { TAB_SHOWN_EVENT } from '../overlays/chromeController';

export type PortalTabId = 'analytics' | 'workshops' | 'implementations' | 'calendar' | 'restocks' | 'stories' | 'admin';

export function readActiveTabId(): PortalTabId {
	const activeBtn = document.querySelector<HTMLElement>('#eemtsMainTabs .eemts-tab-link.active');
	const raw = activeBtn?.id?.replace('tab-btn-', '') || 'analytics';
	return raw as PortalTabId;
}

export function useActivePortalTab(): PortalTabId {
	const [tab, setTab] = useState<PortalTabId>(() => readActiveTabId());

	useEffect(() => {
		const onShown = (ev: Event) => {
			const el = ev.target as HTMLElement | null;
			if (el?.id?.startsWith('tab-btn-')) {
				setTab(el.id.replace('tab-btn-', '') as PortalTabId);
			} else {
				setTab(readActiveTabId());
			}
		};
		document.addEventListener(TAB_SHOWN_EVENT, onShown);
		return () => document.removeEventListener(TAB_SHOWN_EVENT, onShown);
	}, []);

	return tab;
}

export function deriveScopeInfo(state: LegacyState): {
	scopeLabel: string;
	governanceTabLabel: string;
	programLabel: string;
	periodLabel: string;
	activeFilterCount: number;
} {
	const cont = String(state.activeContinent || 'ALL_GLOBAL');
	const reg = String(state.activeRegion || 'ALL_CONTINENT');
	const nat = String(state.activeNation || 'ALL_REGION');

	let scopeLabel = 'Global';
	let governanceTabLabel = 'Global';
	if (nat && nat !== 'ALL_REGION') {
		scopeLabel = nat;
		governanceTabLabel = 'Nation';
	} else if (reg && reg !== 'ALL_CONTINENT') {
		scopeLabel = reg;
		governanceTabLabel = 'Region';
	} else if (cont && cont !== 'ALL_GLOBAL') {
		scopeLabel = cont;
		governanceTabLabel = 'Continent';
	}

	const progId = Number(state.activeProgramId || 0);
	const programs = Array.isArray(state.programs) ? state.programs : [];
	const progObj = progId > 0 ? programs.find((p) => Number(p.id) === progId) : null;
	const programLabel = progObj ? String(progObj.name || 'Program') : 'All Programs';

	const year = String(state.activeYear || 'ALL');
	const dateFrom = String(state.dateFrom || '');
	const dateTo = String(state.dateTo || '');
	let periodLabel = windowedAllTimeLabel(state);
	if (dateFrom || dateTo) {
		periodLabel = `${dateFrom || 'Start'} to ${dateTo || 'Now'}`;
	} else if (year && year !== 'ALL') {
		periodLabel = `Year ${year}`;
	}

	let activeFilterCount = 0;
	if (cont && cont !== 'ALL_GLOBAL') activeFilterCount++;
	if (reg && reg !== 'ALL_CONTINENT') activeFilterCount++;
	if (nat && nat !== 'ALL_REGION') activeFilterCount++;
	if (progId > 0) activeFilterCount++;
	if (year && year !== 'ALL') activeFilterCount++;
	if (dateFrom || dateTo) activeFilterCount++;

	return { scopeLabel, governanceTabLabel, programLabel, periodLabel, activeFilterCount };
}

/** 6.9.6 (audit P2-7): "All Time", or "Since YYYY" while older years are not loaded. */
export function windowedAllTimeLabel(state: LegacyState): string {
	return allTimeLabel(state);
}

export function countPendingRestocks(state: LegacyState): number {
	const restocks = Array.isArray(state.restocks) ? state.restocks : [];
	return restocks.filter((r) => String(r.status || '').startsWith('Pending')).length;
}

export function countWorkshopAlerts(state: LegacyState): number {
	const raw = Array.isArray(state.workshops) ? state.workshops : [];
	const rows =
		typeof window.EEMTS_Legacy?.filterByTimeframe === 'function'
			? window.EEMTS_Legacy.filterByTimeframe(raw, 'startDate', 'endDate')
			: raw;
	const today = new Date().toISOString().slice(0, 10);
	let total = 0;
	for (const w of rows) {
		const st = String(w.status || '');
		const end = String(w.endDate || w.startDate || '').slice(0, 10);
		const overdue = (st === 'Scheduled' || st === 'Confirmed' || st === 'Ongoing' || st === 'Pending') && end !== '' && end < today;
		const missingStory = st === 'Completed' && Number(w.storyCount || 0) === 0;
		if (overdue) total++;
		if (missingStory) total++;
	}
	return total;
}

export function countImplementationAlerts(state: LegacyState): number {
	const raw = Array.isArray(state.implementations) ? state.implementations : [];
	const rows =
		typeof window.EEMTS_Legacy?.filterByTimeframe === 'function'
			? window.EEMTS_Legacy.filterByTimeframe(raw, 'startDate', 'distDate')
			: raw;
	const today = new Date().toISOString().slice(0, 10);
	let total = 0;
	for (const im of rows) {
		const st = String(im.status || '');
		const dist = String(im.distDate || '').slice(0, 10);
		const pendingGrad = st === 'Currently Ongoing' && dist !== '' && dist < today;
		const missingStory = st === 'Graduated' && Number(im.storyCount || 0) === 0;
		if (pendingGrad) total++;
		if (missingStory) total++;
	}
	return total;
}

export function canUserAdmin(ctx: Record<string, unknown> | null): boolean {
	if (!ctx) return false;
	const caps = (ctx.capabilities ?? {}) as Record<string, unknown>;
	return Boolean(ctx.isAdmin || ctx.canManageUsers || caps.can_manage_users);
}

/**
 * The Nation / Governance workspace (#pane-restocks) is restricted strictly to National Directors.
 */
export function canAccessNationHub(ctx: Record<string, unknown> | null): boolean {
	if (!ctx) return false;
	if (ctx.isNationalDirector === true) return true;
	if (Array.isArray(ctx.ndNations) && ctx.ndNations.length > 0) return true;
	const role = String(ctx.role || '').toLowerCase();
	if (role.includes('national director')) return true;
	const roles = Array.isArray(ctx.roles) ? ctx.roles : [];
	return roles.some((r) => String(r || '').toLowerCase().includes('national director'));
}

/**
 * Strategic Plan management tools ('Add Books', 'Set / Update Plan', and editing 'Offered Programs')
 * are restricted strictly to National Directors, National Communications Coordinators, and System Admins.
 * Other jurisdictions can still view Offered Programs (read-only) and interact with program progress bars.
 */
export function canManageStrategicTools(ctx: Record<string, unknown> | null): boolean {
	if (!ctx) return false;
	if (ctx.isAdmin === true) return true;
	if (canAccessNationHub(ctx)) return true;
	if (ctx.isNationalComms === true) return true;
	if (Array.isArray(ctx.nationalCommsNations) && ctx.nationalCommsNations.length > 0) return true;
	const role = String(ctx.role || '').toLowerCase();
	if (role.includes('national communications')) return true;
	const roles = Array.isArray(ctx.roles) ? ctx.roles : [];
	return roles.some((r) => String(r || '').toLowerCase().includes('national communications'));
}

export function readFooterAuthorFallback(): string {
	const meta = document.querySelector('#eemts-portal-footer .eemts-footer-meta');
	const text = meta?.textContent || '';
	const m = text.match(/Developed by\s+(.+)$/);
	return m?.[1]?.trim() || 'EEI Global Operations';
}
