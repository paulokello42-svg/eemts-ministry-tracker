/**
 * One search box for the whole portal (6.10.0, audit B4): a leading search icon, a clear button once
 * there is text, the neutral focus ring on the wrapper, and the placeholder and name always passed
 * through tr(). Heights: sm 32px (toolbars), md 38px (the control height), lg 44px (command search).
 *
 * The field is controlled. A screen that filters a long list should filter on
 * useDeferredValue(value) so typing stays responsive.
 */
import { useRef, type CSSProperties, type InputHTMLAttributes, type Ref } from 'react';
import { Icon } from '../components/Icon';
import { tr, useLocaleVersion } from '../i18n';
import { cx } from './cx';

type NativeInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'placeholder' | 'size' | 'type' | 'className'>;

export function SearchField({
	value,
	onChange,
	placeholder,
	label,
	size = 'md',
	className,
	style,
	inputRef,
	inputProps,
	onClear,
}: {
	value: string;
	onChange: (value: string) => void;
	/** English text; translated here. */
	placeholder: string;
	/** Accessible name, English; translated here. */
	label: string;
	size?: 'sm' | 'md' | 'lg';
	className?: string;
	style?: CSSProperties;
	inputRef?: Ref<HTMLInputElement>;
	/** Extra input attributes, e.g. the combobox ARIA of the command search. */
	inputProps?: NativeInputProps;
	/** Called after the clear button empties the field. */
	onClear?: () => void;
}) {
	useLocaleVersion();
	const ownRef = useRef<HTMLInputElement | null>(null);
	const setRef = (el: HTMLInputElement | null): void => {
		ownRef.current = el;
		if (typeof inputRef === 'function') inputRef(el);
		else if (inputRef) (inputRef as { current: HTMLInputElement | null }).current = el;
	};
	return (
		<div className={cx('eemts-ui-search', `eemts-ui-search-${size}`, className)} style={style}>
			<Icon name="search" className={cx(size === 'lg' ? 'eemts-icon-sm' : 'eemts-icon-xs', 'eemts-ui-search-icon')} />
			<input
				autoComplete="off"
				{...inputProps}
				ref={setRef}
				type="search"
				className="eemts-ui-search-input"
				placeholder={tr(placeholder)}
				aria-label={tr(label)}
				value={value}
				onChange={(e) => onChange(e.target.value)}
			/>
			{value.length > 0 && (
				<button
					type="button"
					className="eemts-ui-search-clear"
					title={tr('Clear search')}
					aria-label={tr('Clear search')}
					onClick={() => {
						onChange('');
						onClear?.();
						ownRef.current?.focus();
					}}
				>
					<Icon name="x" className="eemts-icon-xs" />
				</button>
			)}
		</div>
	);
}
