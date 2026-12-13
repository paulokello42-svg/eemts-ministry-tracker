import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';
import { cx } from './cx';

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Marks an open React modal. Legacy code looks for it next to Bootstrap's `.modal.show`:
 * ui.js stacks its confirm dialog above it, state.js leaves focus alone when a drawer closes under
 * it, and i18n.js leaves its text to React. Keep the attribute name in step with those files.
 */
export const REACT_MODAL_ATTR = 'data-eemts-react-modal';

/** A legacy Bootstrap modal (the confirm dialog, say) is open above this one. */
function hasStackedLegacyModal(): boolean {
	return document.querySelector('.modal.show') !== null;
}

// Page scroll lock shared by every open React modal (Bootstrap locks its own modals with inline
// styles, so the two never undo each other).
let lockCount = 0;
function lockScroll(): void {
	if (lockCount++ > 0) return;
	const body = document.body;
	const gap = window.innerWidth - document.documentElement.clientWidth;
	body.style.setProperty('--eemts-ui-scrollbar', `${Math.max(0, gap)}px`);
	body.classList.add('eemts-ui-scroll-lock');
}
function unlockScroll(): void {
	if (lockCount === 0 || --lockCount > 0) return;
	document.body.classList.remove('eemts-ui-scroll-lock');
	document.body.style.removeProperty('--eemts-ui-scrollbar');
}

/** Test helper: is page scroll locked by a React modal? */
export function isScrollLocked(): boolean {
	return document.body.classList.contains('eemts-ui-scroll-lock');
}

/**
 * A modal fully controlled by React, without Bootstrap's CSS or JS (bootstrap.Modal would mutate
 * React-owned DOM). Rendered into document.body; traps Tab focus, keeps tall forms scrollable,
 * locks page scroll, and closes on Escape (unless a legacy confirm dialog sits above it), backdrop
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
	onKeyDown,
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
	onKeyDown?: (e: ReactKeyboardEvent<HTMLDivElement>) => void;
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
			if (hasStackedLegacyModal()) return;
			if (e.key === 'Escape') {
				closeRef.current();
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
	}, [open]);

	if (!open) return null;
	const useScroll = scrollable ?? (size === 'lg' || size === 'xl');
	return createPortal(
		<>
			<div
				className="eemts-ui-modal"
				{...{ [REACT_MODAL_ATTR]: '' }}
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				tabIndex={-1}
				ref={dialogRef}
				onKeyDown={onKeyDown}
				onMouseDown={(e) => {
					if (e.target === e.currentTarget) onClose();
				}}
			>
				<div className={cx('eemts-ui-modal-dialog', useScroll && 'is-scrollable', size && `is-${size}`)}>
					<div className="eemts-ui-modal-content eemts-modal-content">
						<div className="eemts-ui-modal-header">
							<div>
								{eyebrow ? <div className="eemts-section-eyebrow tw-mb-1">{eyebrow}</div> : null}
								<h5 className="eemts-ui-modal-title" id={titleId}>
									{title}
								</h5>
							</div>
							<button type="button" className="eemts-ui-modal-close" aria-label="Close" onClick={onClose}>
								<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
									<path d="M18 6 6 18M6 6l12 12" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" />
								</svg>
							</button>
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
			<div className="eemts-ui-modal-backdrop" />
		</>,
		document.body,
	);
}
