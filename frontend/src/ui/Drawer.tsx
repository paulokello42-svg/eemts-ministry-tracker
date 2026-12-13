import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/Icon';
import { cx } from './cx';
import { REACT_MODAL_ATTR } from './Modal';
import { lockScroll, unlockScroll } from './scrollLock';

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const REACT_DRAWER_ATTR = 'data-eemts-react-drawer';

/** A modal (Bootstrap or React) sits above this drawer, so Escape belongs to that modal first. */
function hasModalAbove(): boolean {
	return document.querySelector(`.modal.show, [${REACT_MODAL_ATTR}]`) !== null;
}

/**
 * Controlled slide-over drawer or bottom sheet replacing Bootstrap's `.offcanvas`.
 * Uses logical inline positioning (`inset-inline-end: 0`), so it mirrors cleanly in RTL locales.
 * Traps Tab focus, locks page scroll via `scrollLock`, and restores focus on close (unless a modal
 * opened above it took focus).
 */
export function Drawer({
	open,
	onClose,
	title,
	eyebrow,
	side = 'end',
	onBack,
	backLabel = 'Back',
	footer,
	children,
	className,
}: {
	open: boolean;
	onClose: () => void;
	title: string;
	eyebrow?: string;
	/** `end` slides from the inline-end edge (right in LTR, left in RTL); `bottom` opens as a mobile sheet. */
	side?: 'end' | 'bottom';
	onBack?: () => void;
	backLabel?: string;
	footer?: ReactNode;
	children: ReactNode;
	className?: string;
}) {
	const titleId = useId();
	const panelRef = useRef<HTMLDivElement>(null);
	const closeRef = useRef(onClose);
	closeRef.current = onClose;

	useEffect(() => {
		if (!open) return;
		const prevFocus = document.activeElement as HTMLElement | null;
		const onKey = (e: KeyboardEvent) => {
			if (hasModalAbove()) return;
			if (e.key === 'Escape') {
				closeRef.current();
				return;
			}
			if (e.key === 'Tab' && panelRef.current) {
				const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
				if (!nodes.length) {
					e.preventDefault();
					panelRef.current.focus();
					return;
				}
				const first = nodes[0]!;
				const last = nodes[nodes.length - 1]!;
				const active = document.activeElement as HTMLElement | null;
				if (e.shiftKey) {
					if (!active || active === first || !panelRef.current.contains(active)) {
						e.preventDefault();
						last.focus();
					}
				} else if (!active || active === last || !panelRef.current.contains(active)) {
					e.preventDefault();
					first.focus();
				}
			}
		};
		document.addEventListener('keydown', onKey);
		lockScroll();
		panelRef.current?.focus();
		return () => {
			document.removeEventListener('keydown', onKey);
			unlockScroll();
			if (!hasModalAbove()) prevFocus?.focus?.();
		};
	}, [open]);

	if (!open) return null;
	return createPortal(
		<>
			<div className="eemts-ui-drawer-backdrop" onMouseDown={onClose} />
			<div
				className={cx('eemts-ui-drawer', side === 'bottom' ? 'is-bottom' : 'is-end', className)}
				{...{ [REACT_DRAWER_ATTR]: '' }}
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				tabIndex={-1}
				ref={panelRef}
			>
				<div className="eemts-ui-drawer-header">
					<div className="tw-flex tw-items-center tw-gap-2 tw-min-w-0">
						{onBack ? (
							<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-px-2" aria-label={backLabel} onClick={onBack}>
								<Icon name="arrowLeft" className="eemts-icon-xs" />
							</button>
						) : null}
						<div className="tw-min-w-0">
							{eyebrow ? <div className="eemts-section-eyebrow tw-mb-1">{eyebrow}</div> : null}
							<h5 className="eemts-ui-modal-title tw-truncate" id={titleId}>
								{title}
							</h5>
						</div>
					</div>
					<button type="button" className="eemts-ui-modal-close" aria-label="Close" onClick={onClose}>
						<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
							<path d="M18 6 6 18M6 6l12 12" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" />
						</svg>
					</button>
				</div>
				<div className="eemts-ui-drawer-body">{children}</div>
				{footer ? <div className="eemts-ui-drawer-footer">{footer}</div> : null}
			</div>
		</>,
		document.body,
	);
}
