import { useMemo } from 'react';
import { Icon } from '../components/Icon';
import { useMenu } from '../components/useMenu';
import { cx } from './cx';

export interface SelectOption {
	value: string;
	label: string;
	translate?: 'no';
}

export interface SelectFieldProps {
	id?: string;
	value: string;
	onChange: (value: string) => void;
	options: readonly SelectOption[];
	size?: 'sm' | 'md';
	align?: 'start' | 'end';
	disabled?: boolean;
	className?: string;
	minMenuWidth?: number;
	'aria-label': string;
}

/**
 * Branded dropdown select primitive replacing native browser `<select>` popups for filter toolbars.
 * Uses `useMenu()` for accessible keyboard navigation, outside-click dismissal, and automatic viewport clamping.
 */
export function SelectField({
	id,
	value,
	onChange,
	options,
	size = 'md',
	align = 'start',
	disabled = false,
	className,
	minMenuWidth,
	'aria-label': ariaLabel,
}: SelectFieldProps) {
	const menu = useMenu({ kind: 'menu' });

	const selected = useMemo(
		() => options.find((o) => o.value === value) ?? options[0],
		[options, value],
	);

	return (
		<div
			className={cx('eemts-ui-menu-anchor eemts-ui-select-wrap tw-block tw-w-full', className)}
			ref={menu.anchorRef}
		>
			<button
				id={id}
				type="button"
				disabled={disabled}
				{...menu.triggerProps}
				aria-label={ariaLabel}
				className={cx(
					'eemts-ui-select-trigger tw-w-full',
					size === 'sm' && 'eemts-ui-select-trigger-sm',
					menu.open && 'is-open',
				)}
			>
				<span className="eemts-ui-select-label" translate={selected?.translate}>
					{selected?.label ?? value}
				</span>
				<Icon name="chevronDown" className="eemts-icon-xs eemts-ui-select-caret" />
			</button>

			{menu.open && (
				<div
					{...menu.menuProps}
					role="menu"
					aria-label={ariaLabel}
					className={cx(
						'eemts-ui-menu eemts-ui-select-menu is-open',
						align === 'end' && 'is-end',
					)}
					style={minMenuWidth ? { minWidth: minMenuWidth } : undefined}
				>
					{options.map((opt) => {
						const active = opt.value === value;
						return (
							<button
								key={opt.value}
								type="button"
								{...menu.itemProps('menuitemradio')}
								aria-checked={active}
								className={cx('eemts-ui-menu-item eemts-ui-select-opt', active && 'is-selected')}
								translate={opt.translate}
								onClick={menu.select(() => {
									if (opt.value !== value) onChange(opt.value);
								})}
							>
								<span className="eemts-ui-select-opt-text">{opt.label}</span>
								{active && <Icon name="check" className="eemts-icon-xs eemts-text-blue tw-shrink-0" />}
							</button>
						);
					})}
				</div>
			)}
		</div>
	);
}
