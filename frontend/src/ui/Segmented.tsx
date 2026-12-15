/**
 * One segmented control for the whole portal (6.10.0, audit B3): replaces the seg-pill, gauge-tab,
 * lb-sort-btn and view-btn families. A white chip marks the chosen segment; every segment has a hover
 * state. Arrow keys (mirrored in right-to-left layouts), Home and End choose another segment and move
 * focus to it; only the chosen segment is in the Tab order.
 *
 * mode "pressed" (default): a group of toggle buttons with aria-pressed.
 * mode "tabs": a WAI-ARIA tablist whose tabs control the panel `controls` names.
 */
import type { KeyboardEvent, ReactNode } from 'react';
import { cx } from './cx';

export interface SegmentedOption<V extends string> {
	value: V;
	label: ReactNode;
	title?: string;
}

export function Segmented<V extends string>({
	options,
	value,
	onChange,
	label,
	size = 'md',
	mode = 'pressed',
	controls,
	className,
}: {
	options: ReadonlyArray<SegmentedOption<V>>;
	value: V;
	onChange: (value: V) => void;
	/** Accessible name of the group. */
	label: string;
	size?: 'sm' | 'md';
	mode?: 'pressed' | 'tabs';
	/** Tabs mode: id of the panel the tabs control. */
	controls?: string;
	className?: string;
}) {
	const activeIndex = options.findIndex((o) => o.value === value);
	const stop = activeIndex >= 0 ? activeIndex : 0;

	const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number): void => {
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
				next = options.length - 1;
				break;
			default:
				return;
		}
		e.preventDefault();
		next = (next + options.length) % options.length;
		const option = options[next];
		if (!option) return;
		onChange(option.value);
		const group = e.currentTarget.parentElement;
		group?.querySelectorAll<HTMLButtonElement>('.eemts-ui-seg-btn')[next]?.focus();
	};

	return (
		<div className={cx('eemts-ui-seg', size === 'sm' && 'eemts-ui-seg-sm', className)} role={mode === 'tabs' ? 'tablist' : 'group'} aria-label={label}>
			{options.map((o, i) => {
				const on = o.value === value;
				return (
					<button
						key={o.value}
						type="button"
						className={cx('eemts-ui-seg-btn', on && 'is-active')}
						title={o.title}
						tabIndex={i === stop ? 0 : -1}
						{...(mode === 'tabs' ? { role: 'tab', 'aria-selected': on, 'aria-controls': controls } : { 'aria-pressed': on })}
						onClick={() => onChange(o.value)}
						onKeyDown={(e) => onKeyDown(e, i)}
					>
						{o.label}
					</button>
				);
			})}
		</div>
	);
}
