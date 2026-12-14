/**
 * Portal chrome controller: the hidden backing tab buttons (#eemtsMainTabs), the mobile bottom-nav
 * triggers and the footer policy link. Runs in the capture phase.
 *
 * Tab buttons name their pane with aria-controls="pane-<id>"; switching dispatches TAB_SHOWN_EVENT on the
 * tab button (bubbling) with the previously active tab as detail.relatedTarget.
 */

const PANE_OPEN_ATTR = 'data-eemts-pane-open';

/** Fired on a #eemtsMainTabs button after its pane is shown. */
export const TAB_SHOWN_EVENT = 'eemts:tab-shown';

/** Switches the active portal tab (#eemtsMainTabs) and its #pane-* panel. */
export function activatePortalTab(tabEl: HTMLElement): boolean {
	const paneId = tabEl.getAttribute('aria-controls');
	if (!paneId) return false;
	const targetPane = document.getElementById(paneId);
	if (!targetPane) return false;

	const tabList = tabEl.closest('#eemtsMainTabs, [role="tablist"]');
	const prevTab = tabList?.querySelector<HTMLElement>('.eemts-tab-link.active') ?? null;

	if (tabList) {
		tabList.querySelectorAll<HTMLElement>('.eemts-tab-link').forEach((btn) => {
			const on = btn === tabEl;
			btn.classList.toggle('active', on);
			btn.setAttribute('aria-selected', on ? 'true' : 'false');
		});
	}

	const paneParent = targetPane.parentElement;
	if (paneParent) {
		Array.from(paneParent.children).forEach((child) => {
			if (child instanceof HTMLElement && child.classList.contains('eemts-tab-pane')) {
				const on = child === targetPane;
				child.classList.toggle('active', on);
				if (on) child.setAttribute(PANE_OPEN_ATTR, '1');
				else child.removeAttribute(PANE_OPEN_ATTR);
			}
		});
	}

	tabEl.dispatchEvent(new CustomEvent(TAB_SHOWN_EVENT, { bubbles: true, detail: { relatedTarget: prevTab } }));
	return true;
}

export function showPortalTabByPaneId(paneId: string): boolean {
	const tabBtn = document.getElementById(`tab-btn-${paneId}`);
	if (!tabBtn) return false;
	return activatePortalTab(tabBtn);
}

/**
 * Attaches capture-phase listeners for the portal tabs, the mobile bottom-nav triggers and the policy
 * link. Returns a cleanup function.
 */
export function bindPortalChrome(handlers: {
	openPolicy: () => void;
	openMobileMore: () => void;
	openMobileQuick: () => void;
}): () => void {
	const onClickCapture = (ev: MouseEvent) => {
		const target = ev.target as HTMLElement | null;
		if (!target) return;

		// 1. Policy link (static footer markup, shown if the React footer fails)
		if (target.closest('[data-eemts-open="policy"]')) {
			ev.preventDefault();
			ev.stopPropagation();
			handlers.openPolicy();
			return;
		}

		// 2. Mobile bottom nav "More" and "+" sheet triggers
		if (target.closest('#mbn-btn-more')) {
			ev.preventDefault();
			ev.stopPropagation();
			handlers.openMobileMore();
			return;
		}
		if (target.closest('#mbn-btn-quick')) {
			ev.preventDefault();
			ev.stopPropagation();
			handlers.openMobileQuick();
			return;
		}

		// 3. Mobile bottom nav direct tab buttons (#eemts-mobile-bottom-nav [data-tab-target])
		const mbnTabBtn = target.closest<HTMLElement>('#eemts-mobile-bottom-nav [data-tab-target]');
		if (mbnTabBtn) {
			const tabId = mbnTabBtn.getAttribute('data-tab-target');
			const topTab = tabId ? document.getElementById(tabId) : null;
			if (topTab) {
				ev.preventDefault();
				ev.stopPropagation();
				activatePortalTab(topTab);
			}
			return;
		}

		// 4. Main tabs (#eemtsMainTabs [role="tab"])
		const tabBtn = target.closest<HTMLElement>('#eemtsMainTabs [role="tab"]');
		if (tabBtn) {
			ev.preventDefault();
			ev.stopPropagation();
			activatePortalTab(tabBtn);
		}
	};

	document.addEventListener('click', onClickCapture, true);
	return () => {
		document.removeEventListener('click', onClickCapture, true);
	};
}
