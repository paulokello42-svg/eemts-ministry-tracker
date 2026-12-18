/**
 * Mobile bottom-bar sheets rendered with React ui/Drawer (side="bottom").
 * The phone More and + (create) bottom sheets.
 */
import { canAccessNationHub, canUserAdmin, countPendingRestocks, deriveScopeInfo } from '../chrome/chromeHelpers';
import { Icon, type IconName } from '../components/Icon';
import { tr, useLocaleVersion } from '../i18n';
import { Drawer } from '../ui';
import { useLegacyState } from '../useLegacyState';
import { activatePortalTab } from './chromeController';

function isSelectorVisible(selector: string): boolean {
	const el = document.querySelector<HTMLElement>(selector);
	if (!el) return false;
	if (el.style.display === 'none' || window.getComputedStyle(el).display === 'none') return false;
	const parent = el.parentElement;
	if (parent && (parent.style.display === 'none' || window.getComputedStyle(parent).display === 'none')) return false;
	return true;
}

export function MobileMoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
	useLocaleVersion();
	const state = useLegacyState((s) => s);
	const activeTabId = document.querySelector('#eemtsMainTabs .eemts-tab-link.active')?.id || 'tab-btn-analytics';

	const legacyGovLabel = document.getElementById('eemts-tab-governance-label')?.textContent?.trim();
	const govLabel = state.context ? deriveScopeInfo(state).governanceTabLabel : legacyGovLabel || 'Nation';

	const restockBadgeEl = document.getElementById('tab-badge-restocks');
	const legacyRestockCount =
		restockBadgeEl && restockBadgeEl.style.display !== 'none'
			? parseInt(restockBadgeEl.textContent || '0', 10) || 0
			: 0;
	const showNationHub = state.context ? canAccessNationHub(state.context) : isSelectorVisible('#tab-btn-restocks');
	const restockCount = state.context ? (showNationHub ? countPendingRestocks(state) : 0) : legacyRestockCount;
	const showAdmin = state.context
		? canUserAdmin(state.context)
		: isSelectorVisible('#nav-item-admin') && isSelectorVisible('#tab-btn-admin');

	const allTabs: Array<{ tabId: string; paneId: string; icon: IconName; label: string; badge?: number; visible: boolean }> = [
		{ tabId: 'tab-btn-calendar', paneId: 'calendar', icon: 'calendar', label: tr('Calendar'), visible: state.context ? true : isSelectorVisible('#tab-btn-calendar') },
		{
			tabId: 'tab-btn-restocks',
			paneId: 'restocks',
			icon: 'compass',
			label: tr(govLabel),
			badge: restockCount > 0 ? restockCount : undefined,
			visible: showNationHub,
		},
		{ tabId: 'tab-btn-stories', paneId: 'stories', icon: 'bookOpen', label: tr('Stories'), visible: state.context ? true : isSelectorVisible('#tab-btn-stories') },
		{ tabId: 'tab-btn-admin', paneId: 'admin', icon: 'shieldCheck', label: tr('Admin'), visible: showAdmin },
	];
	const tabs = allTabs.filter((item) => item.visible);

	const selectTab = (tabId: string, paneId: string) => {
		onClose();
		const btn = document.getElementById(tabId);
		if (btn) activatePortalTab(btn);
		else window.EEMTS_Legacy?.actions.showTab(paneId);
		window.setTimeout(() => {
			const trigger =
				document.querySelector<HTMLElement>('[data-eemts-react-mobile-more="1"]') ||
				document.getElementById('mbn-btn-more');
			trigger?.focus();
		}, 0);
	};

	return (
		<Drawer open={open} onClose={onClose} side="bottom" title={tr('More')}>
			<div className="eemts-mbn-sheet-list">
				{tabs.map((item) => {
					const active = activeTabId === item.tabId;
					return (
						<button
							key={item.tabId}
							type="button"
							className={`eemts-mbn-sheet-item${active ? ' active' : ''}`}
							aria-current={active ? 'page' : undefined}
							onClick={() => selectTab(item.tabId, item.paneId)}
						>
							<Icon name={item.icon} className="eemts-icon-sm" />
							<span>{item.label}</span>
							{item.badge !== undefined && (
								<span className="eemts-mbn-badge eemts-tabular tw-ms-auto">{item.badge}</span>
							)}
						</button>
					);
				})}
			</div>
		</Drawer>
	);
}

export function MobileQuickSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
	useLocaleVersion();
	const state = useLegacyState((s) => s);
	const ctx = state.context as Record<string, unknown> | null;
	const canEnter = ctx ? Boolean(ctx.canEnterRecords || ctx.isAdmin) : isSelectorVisible('#btn-hero-add-ws');
	const canImpl = ctx ? Boolean(ctx.canEnterRecords || ctx.isAdmin) : isSelectorVisible('#btn-hero-add-impl');
	const canHfk = ctx ? Boolean(ctx.canRequestHfkRestock || ctx.isAdmin) : isSelectorVisible('#btn-open-restock-tab');
	const canBooks = ctx ? Boolean(ctx.canRequestBooks || ctx.isAdmin) : isSelectorVisible('#btn-tab-add-books');
	const canStory = ctx
		? Boolean(ctx.canEnterRecords || ctx.isAdmin || ctx.isNationalComms || (Array.isArray(ctx.nationalCommsNations) && ctx.nationalCommsNations.length > 0))
		: false;

	const allActions: Array<{
		key: string;
		visible: boolean;
		icon: IconName;
		label: string;
		run: () => void;
	}> = [
		{
			key: 'ws',
			visible: canEnter,
			icon: 'calendarPlus',
			label: tr('Add Workshop'),
			run: () => {
				if (window.EEMTS_Modals?.openWorkshopModal) {
					window.EEMTS_Modals.openWorkshopModal(null, state.activeProgramId, state.activeNation);
				} else {
					document.querySelector<HTMLElement>('#btn-hero-add-ws')?.click();
				}
			},
		},
		{
			key: 'impl',
			visible: canImpl,
			icon: 'church',
			label: tr('Add Implementation'),
			run: () => {
				if (window.EEMTS_Modals?.openImplementationModal) {
					window.EEMTS_Modals.openImplementationModal(null, state.activeProgramId, state.activeNation);
				} else {
					document.querySelector<HTMLElement>('#btn-hero-add-impl')?.click();
				}
			},
		},
		{
			key: 'story',
			visible: canStory,
			icon: 'bookPlus',
			label: tr('New Field Story'),
			run: () => {
				window.EEMTS_ReactForms?.openStandaloneStory?.({
					nation: state.activeNation && state.activeNation !== 'ALL_REGION' && state.activeNation !== 'ALL' ? state.activeNation : undefined,
					programId: state.activeProgramId || 0,
				});
			},
		},
		{
			key: 'restock',
			visible: canHfk,
			icon: 'packagePlus',
			label: tr('Request HFK Restock'),
			run: () => {
				if (window.EEMTS_Modals?.openRestockModal) {
					window.EEMTS_Modals.openRestockModal(state.activeProgramId ?? undefined, state.activeNation);
				} else {
					document.querySelector<HTMLElement>('#btn-open-restock-tab')?.click();
				}
			},
		},
		{
			key: 'books',
			visible: canBooks,
			icon: 'bookPlus',
			label: tr('Add Books to Inventory'),
			run: () => {
				if (window.EEMTS_Modals?.openAddBooksModal) {
					window.EEMTS_Modals.openAddBooksModal(state.activeProgramId ?? undefined, state.activeNation);
				} else {
					document.querySelector<HTMLElement>('#btn-tab-add-books')?.click();
				}
			},
		},
	];
	const actions = allActions.filter((act) => act.visible);

	return (
		<Drawer open={open} onClose={onClose} side="bottom" title={tr('Create')}>
			<div className="eemts-mbn-sheet-list">
				{actions.length > 0 ? (
					actions.map((act) => (
						<button
							key={act.key}
							type="button"
							className="eemts-mbn-sheet-item"
							onClick={() => {
								onClose();
								act.run();
							}}
						>
							<Icon name={act.icon} className="eemts-icon-sm" />
							<span>{act.label}</span>
						</button>
					))
				) : (
					<div className="eemts-ui-small tw-text-eemts-muted-text tw-p-2">
						{tr('No create actions are enabled for your current role.')}
					</div>
				)}
			</div>
		</Drawer>
	);
}
