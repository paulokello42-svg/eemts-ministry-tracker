/**
 * Form fields without Bootstrap's .form-* classes. Controls show their invalid state from
 * aria-invalid="true" (which every form sets for screen readers anyway), so no is-invalid class is
 * needed. Styles: `eemts-ui-label`, `eemts-ui-control`, `eemts-ui-select`, `eemts-ui-field-error` in
 * styles.css (Bootstrap 5.3's control box plus the portal's modal-field look and dark mode).
 */
import type { HTMLAttributes, LabelHTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

export type ControlKind = 'input' | 'select' | 'textarea';

/** Class for a native <input>, <select> or <textarea> (for forms that spread their own props). */
export function controlClass(kind: ControlKind = 'input', small = false, extra?: string): string {
	return cx('eemts-ui-control', kind === 'select' && 'eemts-ui-select', small && 'eemts-ui-control-sm', extra);
}

export function Label({ className, ...rest }: LabelHTMLAttributes<HTMLLabelElement>) {
	return <label className={cx('eemts-ui-label', className)} {...rest} />;
}

/** The message under an invalid field; give the control aria-describedby={id}. Renders nothing without children. */
export function FieldError({ id, children, className, ...rest }: HTMLAttributes<HTMLDivElement> & { id: string; children?: ReactNode }) {
	if (children === null || children === undefined || children === false || children === '') return null;
	return (
		<div id={id} className={cx('eemts-ui-field-error', className)} {...rest}>
			{children}
		</div>
	);
}
