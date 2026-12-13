import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * A Bootstrap-styled modal fully controlled by React (no bootstrap.Modal JS, which would mutate
 * React-owned DOM). Rendered into document.body; closes on Escape, backdrop click or the close button.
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
			if (e.key === 'Escape') closeRef.current();
		};
		document.addEventListener('keydown', onKey);
		document.body.classList.add('modal-open');
		dialogRef.current?.focus();
		return () => {
			document.removeEventListener('keydown', onKey);
			document.body.classList.remove('modal-open');
			prevFocus?.focus?.();
		};
	}, [open]);

	if (!open) return null;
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
				<div className={`modal-dialog modal-dialog-centered${size ? ` modal-${size}` : ''}`}>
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
