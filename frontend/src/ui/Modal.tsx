import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';
import { cx } from './cx';
import { isScrollLocked, lockScroll, unlockScroll } from './scrollLock';

export { isScrollLocked };

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Marks an open React modal. The runtime looks for it: runtime/ui.ts stacks its confirm dialog above
 * it, ui/Drawer.tsx leaves Escape to it, and runtime/i18n.ts leaves its text to React. Keep the
 * attribute name in step with those files.
 */
export const REACT_MODAL_ATTR = 'data-eemts-react-modal';

/** A top-layer React confirm modal sits above this one. */
function hasStackedModalAbove(layer: 'base' | 'top'): boolean {
	if (layer === 'base' && document.querySelector(`[${REACT_MODAL_ATTR}="top"]`) !== null) return true;
	return false;
}

/**
 * A modal fully controlled by React, without Bootstrap's CSS or JS (bootstrap.Modal would mutate
 * React-owned DOM). Rendered into document.body; traps Tab focus, keeps tall forms scrollable,
 * locks page scroll, and closes on Escape (unless a confirm dialog sits above it), backdrop
 * click or Close. Styles: `eemts-ui-modal-*` in styles.css, matching the portal's legacy modals.
 */
export function Modal({
	open,
	onClose,
	title,
	eyebrow,
	children,
	footer,
	actions,
	size,
	scrollable,
	layer = 'base',
	role = 'dialog',
	dismissible = true,
	onKeyDown,
	dialogClassName,
	labelledBy,
}: {
	open: boolean;
	onClose: () => void;
	title: string;
	eyebrow?: string;
	children: ReactNode;
	/** Left side of the footer (the Close button sits on the right). */
	footer?: ReactNode;
	/** Replaces the whole footer (e.g. Cancel + Save). */
	actions?: ReactNode;
	size?: 'lg' | 'xl';
	/** Keeps header and footer pinned on tall dialogs (defaults true for lg/xl modals). */
	scrollable?: boolean;
	/** `top` stacks above other React modals (used by ConfirmHost). */
	layer?: 'base' | 'top';
	role?: 'dialog' | 'alertdialog';
	/** Set false for mandatory dialogs (e.g. inactivity timeout) that require an explicit button choice. */
	dismissible?: boolean;
	onKeyDown?: (e: ReactKeyboardEvent<HTMLDivElement>) => void;
	/** Extra class on the dialog box (the story reader goes full-screen on phones). */
	dialogClassName?: string;
	/** Id of an element in the body that names the dialog instead of the header title (a story headline). */
	labelledBy?: string;
}) {
	const titleId = useId();
	const dialogRef = useRef<HTMLDivElement>(null);
	// Callers may pass a new onClose each render; only opening and closing should move focus.
	const closeRef = useRef(onClose);
	closeRef.current = onClose;

	useEffect(() => {
		if (!open) return;
		const prevFocus = document.activeElement as HTMLElement | null;
		const onKey = (e: KeyboardEvent) => {
			if (hasStackedModalAbove(layer)) return;
			if (e.key === 'Escape') {
				if (dismissible) closeRef.current();
				return;
			}
			if (e.key === 'Tab' && dialogRef.current) {
				const nodes = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
				if (!nodes.length) {
					e.preventDefault();
					dialogRef.current.focus();
					return;
				}
				const first = nodes[0]!;
				const last = nodes[nodes.length - 1]!;
				const active = document.activeElement as HTMLElement | null;
				if (e.shiftKey) {
					if (!active || active === first || !dialogRef.current.contains(active)) {
						e.preventDefault();
						last.focus();
					}
				} else if (!active || active === last || !dialogRef.current.contains(active)) {
					e.preventDefault();
					first.focus();
				}
			}
		};
		document.addEventListener('keydown', onKey);
		lockScroll();
		dialogRef.current?.focus();
		return () => {
			document.removeEventListener('keydown', onKey);
			unlockScroll();
			prevFocus?.focus?.();
		};
	}, [open, layer, dismissible]);

	if (!open) return null;
	const useScroll = scrollable ?? (size === 'lg' || size === 'xl');
	const isTop = layer === 'top';
	return createPortal(
		<>
			<div
				className={cx('eemts-ui-modal', isTop && 'is-top')}
				{...{ [REACT_MODAL_ATTR]: isTop ? 'top' : '' }}
				role={role}
				aria-modal="true"
				aria-labelledby={labelledBy || titleId}
				tabIndex={-1}
				ref={dialogRef}
				onKeyDown={onKeyDown}
				onMouseDown={(e) => {
					if (dismissible && e.target === e.currentTarget) onClose();
				}}
			>
				<div className={cx('eemts-ui-modal-dialog', useScroll && 'is-scrollable', size && `is-${size}`, dialogClassName)}>
					<div className="eemts-ui-modal-content eemts-modal-content">
						<div className="eemts-ui-modal-header">
							<div>
								{eyebrow ? <div className="eemts-section-eyebrow tw-mb-1">{eyebrow}</div> : null}
								<h5 className="eemts-ui-modal-title" id={titleId}>
									{title}
								</h5>
							</div>
							{dismissible && (
								<button type="button" className="eemts-ui-modal-close" aria-label="Close" onClick={onClose}>
									<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
										<path d="M18 6 6 18M6 6l12 12" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" />
									</svg>
								</button>
							)}
						</div>
						<div className="eemts-ui-modal-body">{children}</div>
						{actions ? (
							<div className="eemts-ui-modal-footer">{actions}</div>
						) : (
							<div className="eemts-ui-modal-footer is-split">
								{footer ?? <span />}
								<Button size="sm" onClick={onClose}>
									Close
								</Button>
							</div>
						)}
					</div>
				</div>
			</div>
			<div className={cx('eemts-ui-modal-backdrop', isTop && 'is-top')} />
		</>,
		document.body,
	);
}
