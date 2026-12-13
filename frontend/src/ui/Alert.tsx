/** EEMTS alert without Bootstrap's `.alert`: box and tones in styles.css (`eemts-ui-alert-*`), with dark-mode values. */
import type { HTMLAttributes } from 'react';
import { cx } from './cx';

export type AlertTone = 'danger' | 'success' | 'warning';

/** role defaults to "alert"; pass role="status" for a non-urgent message. */
export function Alert({ tone, className, ...rest }: HTMLAttributes<HTMLDivElement> & { tone: AlertTone }) {
	return <div role="alert" {...rest} className={cx('eemts-ui-alert', `eemts-ui-alert-${tone}`, className)} />;
}
