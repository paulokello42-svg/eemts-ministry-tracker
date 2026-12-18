/**
 * In-app photo viewer for the story article (6.11, STORIES_MAGAZINE_SPEC §4.2 item 9): arrows, swipe,
 * Esc, the caption, and focus back on the photo that opened it. It marks itself as the top modal layer,
 * so the reader's Modal leaves Escape and Tab to it while it is open.
 */
import { useEffect, useId, useRef, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/Icon';
import { tr, useLocaleVersion } from '../i18n';
import { REACT_MODAL_ATTR } from '../ui';
import type { StoryMediaFile } from './model';

export function Lightbox({ items, index, onIndex, onClose }: { items: StoryMediaFile[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
	useLocaleVersion();
	const ref = useRef<HTMLDivElement>(null);
	const startX = useRef<number | null>(null);
	const labelId = useId();
	const count = items.length;
	const item = items[Math.min(Math.max(index, 0), count - 1)];
	const go = (delta: number) => count > 1 && onIndex((index + delta + count) % count);
	const closeRef = useRef(onClose);
	closeRef.current = onClose;
	const goRef = useRef(go);
	goRef.current = go;

	useEffect(() => {
		const opener = document.activeElement as HTMLElement | null;
		ref.current?.focus();
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.stopPropagation();
				closeRef.current();
			} else if (e.key === 'ArrowRight') {
				goRef.current(1);
			} else if (e.key === 'ArrowLeft') {
				goRef.current(-1);
			} else if (e.key === 'Tab' && ref.current) {
				const nodes = Array.from(ref.current.querySelectorAll<HTMLElement>('button:not([disabled])'));
				if (!nodes.length) return;
				const first = nodes[0]!;
				const last = nodes[nodes.length - 1]!;
				const active = document.activeElement;
				if (e.shiftKey && (active === first || active === ref.current)) {
					e.preventDefault();
					last.focus();
				} else if (!e.shiftKey && active === last) {
					e.preventDefault();
					first.focus();
				}
			}
		};
		document.addEventListener('keydown', onKey, true);
		return () => {
			document.removeEventListener('keydown', onKey, true);
			opener?.focus?.();
		};
	}, []);

	if (!item) return null;
	const cap = String(item.photo_caption || '');
	const onPointerDown = (e: PointerEvent) => {
		startX.current = e.clientX;
	};
	const onPointerUp = (e: PointerEvent) => {
		if (startX.current === null) return;
		const dx = e.clientX - startX.current;
		startX.current = null;
		if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
	};

	return createPortal(
		<div
			ref={ref}
			className="eemts-lightbox"
			role="dialog"
			aria-modal="true"
			aria-roledescription="carousel"
			aria-labelledby={labelId}
			tabIndex={-1}
			{...{ [REACT_MODAL_ATTR]: 'top' }}
			onMouseDown={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
		>
			<div className="eemts-lightbox-bar">
				<span id={labelId} className="eemts-lightbox-count">{count > 1 ? `${tr('Photo')} ${index + 1} ${tr('of')} ${count}` : tr('Photo')}</span>
				<button type="button" className="eemts-lightbox-btn" aria-label={tr('Close photo')} onClick={onClose}>
					<Icon name="x" className="eemts-icon-sm" />
				</button>
			</div>
			<figure className="eemts-lightbox-stage" aria-roledescription="slide" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
				<img src={String(item.url || '')} alt={cap || tr('Story photo')} draggable={false} />
				{cap && (
					<figcaption className="eemts-lightbox-caption" translate="no">
						{cap}
					</figcaption>
				)}
			</figure>
			{count > 1 && (
				<>
					<button type="button" className="eemts-lightbox-btn eemts-lightbox-prev" aria-label={tr('Previous photo')} onClick={() => go(-1)}>
						<Icon name="chevronLeft" className="eemts-icon-sm" />
					</button>
					<button type="button" className="eemts-lightbox-btn eemts-lightbox-next" aria-label={tr('Next photo')} onClick={() => go(1)}>
						<Icon name="chevronRight" className="eemts-icon-sm" />
					</button>
				</>
			)}
		</div>,
		document.body,
	);
}
