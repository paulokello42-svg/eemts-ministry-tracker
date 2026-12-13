/**
 * Bootstrap-free Portal Chrome controller (Tabs, Topbar/Hero Dropdowns, Mobile Bottom Sheets,
 * and Footer Policy link). Runs in capture phase so the portal chrome operates 100% natively
 * without requiring bootstrap.bundle.min.js.
 */

const DROPDOWN_OPEN_ATTR = 'data-eemts-dd-open';
const DROPDOWN_MENU_OPEN_ATTR = 'data-eemts-dd-menu-open';
const PANE_OPEN_ATTR = 'data-eemts-pane-open';

function findDropdownMenu(toggle: HTMLElement): HTMLElement | null {
	const parent = toggle.parentElement;
	if (!parent) return null;
	return parent.querySelector<HTMLElement>(':scope > .dropdown-menu');
}

function closeDropdown(toggle: HTMLElement): void {
	const menu = findDropdownMenu(toggle);
	toggle.setAttribute('aria-expanded', 'false');
	toggle.removeAttribute(DROPDOWN_OPEN_ATTR);
	if (menu) menu.removeAttribute(DROPDOWN_MENU_OPEN_ATTR);
}

export function closeAllDropdowns(except?: HTMLElement | null): void {
	document.querySelectorAll<HTMLElement>(`[${DROPDOWN_OPEN_ATTR}="1"]`).forEach((t) => {
		if (t !== except) closeDropdown(t);
	});
}

function toggleDropdown(toggle: HTMLElement): void {
	const menu = findDropdownMenu(toggle);
	if (!menu) return;
	const isOpen = toggle.getAttribute(DROPDOWN_OPEN_ATTR) === '1' || menu.getAttribute(DROPDOWN_MENU_OPEN_ATTR) === '1';
	closeAllDropdowns(toggle);
	if (isOpen) {
		closeDropdown(toggle);
	} else {
		toggle.setAttribute('aria-expanded', 'true');
		toggle.setAttribute(DROPDOWN_OPEN_ATTR, '1');
		menu.setAttribute(DROPDOWN_MENU_OPEN_ATTR, '1');
	}
}

/**
 * Switches the active portal tab (#eemtsMainTabs) and its #pane-* panel without Bootstrap JS,
 * while dispatching `shown.bs.tab` so legacy listeners (syncMobileNav, governance-hub, calendar) stay synced.
 */
export function activatePortalTab(tabEl: HTMLElement): boolean {
	const targetSel = tabEl.getAttribute('data-bs-target') || tabEl.getAttribute('href');
	if (!targetSel || !targetSel.startsWith('#')) return false;
	const targetPane = document.querySelector<HTMLElement>(targetSel);
	if (!targetPane) return false;

	const tabList = tabEl.closest('#eemtsMainTabs, [role="tablist"]');
	const prevTab = tabList?.querySelector<HTMLElement>('.nav-link.active') ?? null;

	if (tabList) {
		tabList.querySelectorAll<HTMLElement>('.nav-link').forEach((btn) => {
			const on = btn === tabEl;
			btn.classList.toggle('active', on);
			btn.setAttribute('aria-selected', on ? 'true' : 'false');
		});
	}

	const paneParent = targetPane.parentElement;
	if (paneParent) {
		Array.from(paneParent.children).forEach((child) => {
			if (child instanceof HTMLElement && child.classList.contains('tab-pane')) {
				const on = child === targetPane;
				child.classList.toggle('active', on);
				if (on) child.setAttribute(PANE_OPEN_ATTR, '1');
				else child.removeAttribute(PANE_OPEN_ATTR);
			}
		});
	}

	const ev = new CustomEvent('shown.bs.tab', { bubbles: true, detail: { relatedTarget: prevTab } });
	tabEl.dispatchEvent(ev);
	return true;
}

export function showPortalTabByPaneId(paneId: string): boolean {
	const tabBtn = document.getElementById(`tab-btn-${paneId}`);
	if (!tabBtn) return false;
	return activatePortalTab(tabBtn);
}

/**
 * Attaches capture-phase listeners for portal tabs, topbar/hero dropdowns, mobile bottom-nav
 * triggers, and the policy modal link. Returns a cleanup function.
 */
export function bindPortalChrome(handlers: {
	openPolicy: () => void;
	openMobileMore: () => void;
	openMobileQuick: () => void;
}): () => void {
	const onClickCapture = (ev: MouseEvent) => {
		const target = ev.target as HTMLElement | null;
		if (!target) return;

		// 1. Policy modal footer link
		if (target.closest('[data-bs-target="#eemtsPolicyModal"]')) {
			ev.preventDefault();
			ev.stopPropagation();
			handlers.openPolicy();
			return;
		}

		// 2. Mobile bottom nav "More" and "+" sheet triggers
		if (target.closest('#mbn-btn-more')) {
			ev.preventDefault();
			ev.stopPropagation();
			closeAllDropdowns();
			handlers.openMobileMore();
			return;
		}
		if (target.closest('#mbn-btn-quick')) {
			ev.preventDefault();
			ev.stopPropagation();
			closeAllDropdowns();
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
				closeAllDropdowns();
				activatePortalTab(topTab);
			}
			return;
		}

		// 4. Desktop main tabs (#eemtsMainTabs [data-bs-toggle="tab"])
		const tabBtn = target.closest<HTMLElement>('#eemtsMainTabs [data-bs-toggle="tab"]');
		if (tabBtn) {
			ev.preventDefault();
			ev.stopPropagation();
			closeAllDropdowns();
			activatePortalTab(tabBtn);
			return;
		}

		// 5. Topbar / Hero / Login dropdown triggers ([data-bs-toggle="dropdown"])
		const ddToggle = target.closest<HTMLElement>('[data-bs-toggle="dropdown"]');
		if (ddToggle && !ddToggle.closest('[data-eemts-react-root]')) {
			ev.preventDefault();
			ev.stopPropagation();
			toggleDropdown(ddToggle);
			return;
		}

		// 6. Clicks inside an open dropdown menu vs outside
		const insideMenu = target.closest<HTMLElement>(`[${DROPDOWN_MENU_OPEN_ATTR}="1"]`);
		if (insideMenu) {
			const ownerToggle = insideMenu.parentElement?.querySelector<HTMLElement>(`[${DROPDOWN_OPEN_ATTR}="1"]`) ?? null;
			const autoClose = ownerToggle?.getAttribute('data-bs-auto-close');
			// Keep open for auto-close="outside" (e.g. Notifications & Clock popovers); close for normal action menus
			if (ownerToggle && autoClose !== 'outside' && target.closest('.dropdown-item, button, a')) {
				window.setTimeout(() => closeDropdown(ownerToggle), 0);
			}
			return;
		}

		// Outside click closes any open dropdowns
		closeAllDropdowns();
	};

	const onKeyDown = (ev: KeyboardEvent) => {
		if (ev.key !== 'Escape') return;
		const openToggles = Array.from(document.querySelectorAll<HTMLElement>(`[${DROPDOWN_OPEN_ATTR}="1"]`));
		if (!openToggles.length) return;
		const last = openToggles[openToggles.length - 1]!;
		closeAllDropdowns();
		last.focus();
	};

	document.addEventListener('click', onClickCapture, true);
	document.addEventListener('keydown', onKeyDown);

	return () => {
		document.removeEventListener('click', onClickCapture, true);
		document.removeEventListener('keydown', onKeyDown);
		closeAllDropdowns();
	};
}
