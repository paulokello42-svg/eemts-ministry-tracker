/**
 * Reference-counted page scroll lock shared by React modals and drawers (`ui/Modal.tsx`,
 * `ui/Drawer.tsx`). Bootstrap locks its own overlays with inline styles, so the two never undo
 * each other.
 */
let lockCount = 0;

export function lockScroll(): void {
	if (lockCount++ > 0) return;
	const body = document.body;
	const gap = window.innerWidth - document.documentElement.clientWidth;
	body.style.setProperty('--eemts-ui-scrollbar', `${Math.max(0, gap)}px`);
	body.classList.add('eemts-ui-scroll-lock');
}

export function unlockScroll(): void {
	if (lockCount === 0 || --lockCount > 0) return;
	document.body.classList.remove('eemts-ui-scroll-lock');
	document.body.style.removeProperty('--eemts-ui-scrollbar');
}

/** Test helper: is page scroll locked by a React overlay? */
export function isScrollLocked(): boolean {
	return document.body.classList.contains('eemts-ui-scroll-lock');
}
