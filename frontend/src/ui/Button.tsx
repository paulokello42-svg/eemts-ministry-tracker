/**
 * EEMTS button without Bootstrap's `.btn`: the `eemts-ui-btn` base (styles.css) carries the box model
 * Bootstrap and the portal gave `.btn`, and the variant reuses the portal's brand class
 * (`eemts-btn-primary`, ...) for colour, so legacy and React buttons look the same.
 */
import type { ButtonHTMLAttributes, Ref } from 'react';
import { cx } from './cx';

export type ButtonVariant = 'primary' | 'outline' | 'green' | 'light-blue' | 'danger' | 'danger-outline' | 'link';

const VARIANT_CLASS: Record<ButtonVariant, string> = {
	primary: 'eemts-btn-primary',
	outline: 'eemts-btn-outline',
	green: 'eemts-btn-green',
	'light-blue': 'eemts-btn-light-blue',
	danger: 'eemts-ui-btn-danger',
	'danger-outline': 'eemts-ui-btn-danger-outline',
	link: 'eemts-ui-btn-link',
};

export function buttonClass(variant: ButtonVariant = 'outline', size: 'md' | 'sm' = 'md', extra?: string): string {
	return cx('eemts-ui-btn', size === 'sm' && 'eemts-ui-btn-sm', VARIANT_CLASS[variant], extra);
}

export function Button({
	variant = 'outline',
	size = 'md',
	className,
	type = 'button',
	...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'md' | 'sm'; ref?: Ref<HTMLButtonElement> }) {
	return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
}
