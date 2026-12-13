import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function hasStackedLegacyModal(selfEl: HTMLElement | null): boolean {
	return Array.from(document.querySelectorAll('.modal.show')).some((el) => el !== selfEl && !el.classList.contains('eemts-rx-modal'));
}

/**
 * A Bootstrap-styled modal fully controlled by React (no bootstrap.Modal JS, which would mutate
 * React-owned DOM). Rendered into document.body; traps Tab focus, keeps tall forms scrollable,
 * and closes on Escape (unless a legacy confirm dialog sits above it), backdrop click or Close.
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
			if (hasStackedLegacyModal(dialogRef.current)) return;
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
		document.body.classList.add('modal-open');
		dialogRef.current?.focus();
		return () => {
			document.removeEventListener('keydown', onKey);
			// Keep scroll-lock if another Bootstrap or React modal is still visible.
			if (!document.querySelector('.modal.show')) {
				document.body.classList.remove('modal-open');
			}
			prevFocus?.focus?.();
		};
	}, [open]);

	if (!open) return null;
	const useScroll = scrollable ?? (size === 'lg' || size === 'xl');
	return createPortal(
		<>
			<div
				className="modal fade show d-block eemts-rx-modal"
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
				<div className={`modal-dialog modal-dialog-centered${useScroll ? ' modal-dialog-scrollable' : ''}${size ? ` modal-${size}` : ''}`}>
					<div className="modal-content eemts-modal-content">
						<div className="modal-header">
							<div>
								{eyebrow ? <div className="eemts-section-eyebrow mb-1">{eyebrow}</div> : null}
								<h5 className="modal-title fw-semibold mb-0" id={titleId}>
									{title}
								</h5>
							</div>
							<button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
						</div>
						<div className="modal-body">{children}</div>
						{actions ? (
							<div className="modal-footer">{actions}</div>
						) : (
							<div className="modal-footer justify-content-between">
								{footer ?? <span />}
								<button type="button" className="btn btn-sm eemts-btn-outline" onClick={onClose}>
									Close
								</button>
							</div>
						)}
					</div>
				</div>
			</div>
			<div className="modal-backdrop fade show" />
		</>,
		document.body,
	);
}
