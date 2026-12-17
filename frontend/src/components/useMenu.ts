/**
 * Shared behaviour for every dropdown in the portal (6.10.0, audit M1). Replaces the separate
 * close-on-outside-click code in TopNavbar, GreetingFilterBar and useDismiss callers.
 *
 * - The trigger gets aria-expanded and aria-controls (and aria-haspopup="menu" for a real menu).
 *   ArrowDown / ArrowUp on it open the menu on the first / last item.
 * - When the menu opens, focus moves to its first item (unless autoFocus is false).
 * - Up / Down move between items (wrapping), Home / End jump, a letter jumps to the next item
 *   starting with it, and Tab closes the menu.
 * - Escape closes it and returns focus to the trigger, as does choosing an item through select().
 *   A mousedown outside the anchor closes it without moving focus.
 *
 * kind "menu": items are role="menuitem" (use itemProps()). kind "disclosure": a popup of ordinary
 * controls (checkboxes, links), reached with the same keys.
 * The open state can be controlled (open + onOpenChange), e.g. when only one of several menus may be open.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';

const MENU_ITEMS = '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]';
const DISCLOSURE_ITEMS = 'button,input:not([type="hidden"]),select,textarea,a[href]';

/**
 * Clamps a positioned floating popover/menu inside the current viewport horizontally and vertically
 * so menus like Columns or TopNavbar popovers never open clipped outside mobile/tablet screens.
 */
export function clampFloatingElement(el: HTMLElement, margin = 12): void {
	el.style.translate = '';
	el.style.maxWidth = `calc(100vw - ${margin * 2}px)`;
	el.style.maxHeight = '';
	el.style.top = '';
	el.style.bottom = '';
	el.style.marginTop = '';
	el.style.marginBottom = '';
	el.style.overflowY = '';

	const rect = el.getBoundingClientRect?.();
	if (!rect || (rect.width === 0 && rect.height === 0)) return;

	const vw = document.documentElement.clientWidth || window.innerWidth || 0;
	const vh = document.documentElement.clientHeight || window.innerHeight || 0;

	if (vw > margin * 2) {
		let dx = 0;
		if (rect.left < margin) {
			dx = margin - rect.left;
		} else if (rect.right > vw - margin) {
			dx = vw - margin - rect.right;
		}
		if (dx !== 0) {
			el.style.translate = `${Math.round(dx)}px 0px`;
		}
	}

	if (vh > margin * 2) {
		const overflowBottom = rect.bottom > vh - margin;
		const isFixed = typeof window.getComputedStyle === 'function' && window.getComputedStyle(el).position === 'fixed';
		const anchorRect = el.parentElement?.getBoundingClientRect?.();
		const spaceBelow = isFixed
			? vh - rect.top - margin
			: anchorRect
				? vh - anchorRect.bottom - margin
				: vh - rect.top - margin;
		const spaceAbove = anchorRect ? anchorRect.top - margin : rect.top - margin;
		const canFlipAbove = isFixed ? Boolean(anchorRect) : true;
		if (overflowBottom && canFlipAbove && spaceAbove > spaceBelow && spaceAbove > 120) {
			if (isFixed && anchorRect) {
				el.style.top = `${Math.max(margin, Math.floor(anchorRect.top - Math.min(rect.height, spaceAbove) - 4))}px`;
			} else {
				el.style.top = 'auto';
				el.style.bottom = '100%';
				el.style.marginTop = '0';
				el.style.marginBottom = '4px';
			}
			el.style.maxHeight = `${Math.max(160, Math.floor(spaceAbove))}px`;
			el.style.overflowY = 'auto';
		} else if (overflowBottom) {
			el.style.maxHeight = `${Math.max(160, Math.floor(spaceBelow))}px`;
			el.style.overflowY = 'auto';
		}
	}
}

export function bindViewportClamp(el: HTMLElement, margin = 12): () => void {
	const sync = () => clampFloatingElement(el, margin);
	sync();
	window.addEventListener('resize', sync);
	window.addEventListener('scroll', sync, true);
	let observer: MutationObserver | null = null;
	if (typeof MutationObserver !== 'undefined') {
		observer = new MutationObserver(() => sync());
		observer.observe(el, { childList: true, subtree: true, characterData: true });
	}
	return () => {
		window.removeEventListener('resize', sync);
		window.removeEventListener('scroll', sync, true);
		observer?.disconnect();
	};
}

export interface UseMenuOptions {
	kind?: 'menu' | 'disclosure';
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	/** Move focus into the popup when it opens (default true). */
	autoFocus?: boolean;
}

export function useMenu({ kind = 'menu', open: controlledOpen, onOpenChange, autoFocus = true }: UseMenuOptions = {}) {
	const [ownOpen, setOwnOpen] = useState(false);
	const open = controlledOpen ?? ownOpen;
	const anchorRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const menuRef = useRef<HTMLElement | null>(null);
	const focusOnOpen = useRef<'first' | 'last'>('first');
	const menuId = useId();

	const onChangeRef = useRef(onOpenChange);
	onChangeRef.current = onOpenChange;
	const setOpen = useCallback(
		(next: boolean) => {
			if (controlledOpen === undefined) setOwnOpen(next);
			onChangeRef.current?.(next);
		},
		[controlledOpen],
	);

	const items = useCallback((): HTMLElement[] => {
		const root = menuRef.current;
		if (!root) return [];
		return Array.from(root.querySelectorAll<HTMLElement>(kind === 'menu' ? MENU_ITEMS : DISCLOSURE_ITEMS)).filter(
			(el) => !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true',
		);
	}, [kind]);

	const close = useCallback(
		(returnFocus = true) => {
			setOpen(false);
			if (returnFocus) triggerRef.current?.focus();
		},
		[setOpen],
	);

	const toggle = useCallback(() => {
		focusOnOpen.current = 'first';
		setOpen(!open);
	}, [open, setOpen]);

	// Outside mousedown and Escape while open.
	useEffect(() => {
		if (!open) return undefined;
		const onDown = (e: Event): void => {
			if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) setOpen(false);
		};
		const onKey = (e: globalThis.KeyboardEvent): void => {
			if (e.key === 'Escape') close(true);
		};
		document.addEventListener('mousedown', onDown);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('mousedown', onDown);
			document.removeEventListener('keydown', onKey);
		};
	}, [open, setOpen, close]);

	// Keep open floating menus/disclosures clamped within the viewport on every screen size.
	useLayoutEffect(() => {
		if (!open || !menuRef.current) return undefined;
		return bindViewportClamp(menuRef.current);
	}, [open]);

	// Focus moves into the popup once it is open.
	useEffect(() => {
		if (!open || !autoFocus) return;
		const list = items();
		const target = focusOnOpen.current === 'last' ? list[list.length - 1] : list[0];
		target?.focus({ preventScroll: true });
	}, [open, autoFocus, items]);

	const onTriggerKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
		if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
		e.preventDefault();
		focusOnOpen.current = e.key === 'ArrowUp' ? 'last' : 'first';
		if (open) {
			const list = items();
			(focusOnOpen.current === 'last' ? list[list.length - 1] : list[0])?.focus();
		} else {
			setOpen(true);
		}
	};

	const onMenuKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
		const list = items();
		if (!list.length) return;
		const current = list.indexOf(document.activeElement as HTMLElement);
		let next = -1;
		switch (e.key) {
			case 'ArrowDown':
				next = current < 0 ? 0 : (current + 1) % list.length;
				break;
			case 'ArrowUp':
				next = current < 0 ? list.length - 1 : (current - 1 + list.length) % list.length;
				break;
			case 'Home':
				next = 0;
				break;
			case 'End':
				next = list.length - 1;
				break;
			case 'Tab':
				setOpen(false);
				return;
			default:
				if (kind === 'menu' && e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
					const letter = e.key.toLocaleLowerCase();
					for (let step = 1; step <= list.length; step++) {
						const idx = (Math.max(current, 0) + step) % list.length;
						if ((list[idx]!.textContent || '').trim().toLocaleLowerCase().startsWith(letter)) {
							next = idx;
							break;
						}
					}
				}
				if (next < 0) return;
		}
		e.preventDefault();
		list[next]?.focus();
	};

	/** Runs an item's action after closing the menu and returning focus to the trigger. */
	const select = (action: () => void) => (): void => {
		close(true);
		action();
	};

	return {
		open,
		setOpen,
		close,
		toggle,
		select,
		anchorRef,
		triggerProps: {
			ref: triggerRef,
			'aria-haspopup': kind === 'menu' ? ('menu' as const) : undefined,
			'aria-expanded': open,
			'aria-controls': open ? menuId : undefined,
			onClick: toggle,
			onKeyDown: onTriggerKeyDown,
		},
		menuProps: {
			ref: (el: HTMLElement | null) => {
				menuRef.current = el;
			},
			id: menuId,
			role: kind === 'menu' ? ('menu' as const) : undefined,
			onKeyDown: onMenuKeyDown,
		},
		itemProps: (role: 'menuitem' | 'menuitemradio' | 'menuitemcheckbox' = 'menuitem') => ({ role, tabIndex: -1 }),
	};
}
