import type { KeyboardEvent } from 'react';

/**
 * Props for one tab in a WAI-ARIA tablist with "roving tabindex": only the selected tab is in
 * the Tab order, and Arrow keys (mirrored in right-to-left layouts), Home and End select another
 * tab and move focus to it. When no tab is selected the first one takes the Tab stop.
 */
export function rovingTabProps(index: number, activeIndex: number, count: number, select: (index: number) => void) {
	const stop = activeIndex >= 0 && activeIndex < count ? activeIndex : 0;
	return {
		role: 'tab' as const,
		tabIndex: index === stop ? 0 : -1,
		onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
			const rtl = typeof getComputedStyle === 'function' && getComputedStyle(e.currentTarget).direction === 'rtl';
			let next: number;
			switch (e.key) {
				case 'ArrowRight':
					next = index + (rtl ? -1 : 1);
					break;
				case 'ArrowLeft':
					next = index + (rtl ? 1 : -1);
					break;
				case 'Home':
					next = 0;
					break;
				case 'End':
					next = count - 1;
					break;
				default:
					return;
			}
			e.preventDefault();
			next = (next + count) % count;
			select(next);
			const list = e.currentTarget.closest('[role="tablist"]');
			const target = list?.querySelectorAll<HTMLElement>('[role="tab"]')[next];
			target?.focus();
		},
	};
}
