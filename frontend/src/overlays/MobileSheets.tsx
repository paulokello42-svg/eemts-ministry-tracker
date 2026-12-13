/**
 * Mobile bottom-bar sheets rendered with React ui/Drawer (side="bottom").
 * Replaces legacy Bootstrap Offcanvas #eemtsMobileMoreSheet and #eemtsMobileQuickSheet.
 */
import { Icon, type IconName } from '../components/Icon';
import { tr } from '../i18n';
import { Drawer } from '../ui';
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
	const activeTabId = document.querySelector('#eemtsMainTabs .nav-link.active')?.id || 'tab-btn-analytics';
	const govLabel = document.getElementById('eemts-mbn-governance-label')?.textContent?.trim() || 'Nation';
	const restockBadgeEl = document.getElementById('tab-badge-restocks');
	const restockCount =
		restockBadgeEl && restockBadgeEl.style.display !== 'none'
			? parseInt(restockBadgeEl.textContent || '0', 10) || 0
			: 0;

	const allTabs: Array<{ tabId: string; paneId: string; icon: IconName; label: string; badge?: number; visible: boolean }> = [
		{ tabId: 'tab-btn-calendar', paneId: 'calendar', icon: 'calendar', label: tr('Calendar'), visible: isSelectorVisible('#tab-btn-calendar') },
		{
			tabId: 'tab-btn-restocks',
			paneId: 'restocks',
			icon: 'compass',
			label: tr(govLabel),
			badge: restockCount > 0 ? restockCount : undefined,
			visible: isSelectorVisible('#tab-btn-restocks'),
		},
		{ tabId: 'tab-btn-stories', paneId: 'stories', icon: 'bookOpen', label: tr('Stories'), visible: isSelectorVisible('#tab-btn-stories') },
		{ tabId: 'tab-btn-admin', paneId: 'admin', icon: 'shieldCheck', label: tr('Admin'), visible: isSelectorVisible('#nav-item-admin') && isSelectorVisible('#tab-btn-admin') },
	];
	const tabs = allTabs.filter((item) => item.visible);

	const selectTab = (tabId: string, paneId: string) => {
		onClose();
		const btn = document.getElementById(tabId);
		if (btn) activatePortalTab(btn);
		else window.EEMTS_Legacy?.actions.showTab(paneId);
		window.setTimeout(() => document.getElementById('mbn-btn-more')?.focus(), 0);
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
	const allActions: Array<{ targetSel: string; icon: IconName; label: string }> = [
		{ targetSel: '#btn-hero-add-ws', icon: 'calendarPlus', label: tr('Add Workshop') },
		{ targetSel: '#btn-hero-add-impl', icon: 'church', label: tr('Add Implementation') },
		{ targetSel: '#btn-open-restock-tab', icon: 'packagePlus', label: tr('Request HFK Restock') },
		{ targetSel: '#btn-tab-add-books', icon: 'bookPlus', label: tr('Add Books to Inventory') },
	];
	const actions = allActions.filter((act) => isSelectorVisible(act.targetSel));

	const trigger = (targetSel: string) => {
		onClose();
		document.querySelector<HTMLElement>(targetSel)?.click();
	};

	return (
		<Drawer open={open} onClose={onClose} side="bottom" title={tr('Create')}>
			<div className="eemts-mbn-sheet-list">
				{actions.length > 0 ? (
					actions.map((act) => (
						<button
							key={act.targetSel}
							type="button"
							className="eemts-mbn-sheet-item"
							onClick={() => trigger(act.targetSel)}
						>
							<Icon name={act.icon} className="eemts-icon-sm" />
							<span>{act.label}</span>
						</button>
					))
				) : (
					<div className="eemts-ui-small tw-text-eemts-muted tw-p-2">
						{tr('No create actions are enabled for your current role.')}
					</div>
				)}
			</div>
		</Drawer>
	);
}
