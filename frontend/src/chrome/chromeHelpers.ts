/**
 * Shared helpers for the React Outer Workspace Chrome components
 * (TopNavbar, GreetingFilterBar, StickyScopeBar, MobileBottomNav, PortalFooter).
 */
import { useEffect, useState } from 'react';
import type { LegacyState } from '../legacy';

export type PortalTabId = 'analytics' | 'workshops' | 'implementations' | 'calendar' | 'restocks' | 'stories' | 'admin';

export const OPEN_FILTERS_EVENT = 'eemts:open-filters';

export function readActiveTabId(): PortalTabId {
	const activeBtn = document.querySelector<HTMLElement>('#eemtsMainTabs .nav-link.active');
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
		document.addEventListener('shown.bs.tab', onShown);
		return () => document.removeEventListener('shown.bs.tab', onShown);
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
	let periodLabel = 'All Time';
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

export function countPendingRestocks(state: LegacyState): number {
	const restocks = Array.isArray(state.restocks) ? state.restocks : [];
	return restocks.filter((r) => {
		const st = String(r.status || '').toLowerCase();
		return st === 'pending' || st === 'requested' || st === 'pending review' || st === 'pending continental review' || st === 'under review';
	}).length;
}

export function canUserAdmin(ctx: Record<string, unknown> | null): boolean {
	if (!ctx) return false;
	const caps = (ctx.capabilities ?? {}) as Record<string, unknown>;
	return Boolean(ctx.isAdmin || ctx.canManageUsers || caps.can_manage_users);
}

export function readFooterAuthorFallback(): string {
	const meta = document.querySelector('#eemts-portal-footer .eemts-footer-meta');
	const text = meta?.textContent || '';
	const m = text.match(/Developed by\s+(.+)$/);
	return m?.[1]?.trim() || 'EEI Global Operations';
}
