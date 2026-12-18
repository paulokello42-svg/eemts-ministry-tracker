/**
 * 30-Minute Inactivity Session Continuation Prompt (mandatory alertdialog).
 * Replaces legacy Bootstrap #eemtsSessionModal + showInactivityPrompt() in state.js.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { tr, useLocaleVersion } from '../i18n';
import { Button, Modal } from '../ui';

export function SessionTimeoutModal({
	spec,
	onClose,
}: {
	spec: EemtsSessionTimeoutSpec | null;
	onClose: () => void;
}) {
	useLocaleVersion();
	const total = Math.max(1, spec?.totalSeconds ?? 60);
	const [remaining, setRemaining] = useState(total);
	const [continuing, setContinuing] = useState(false);
	const pausedRef = useRef(false);
	const specRef = useRef(spec);
	specRef.current = spec;

	useEffect(() => {
		if (!spec) return undefined;
		pausedRef.current = false;
		setContinuing(false);
		setRemaining(total);

		const id = window.setInterval(() => {
			if (pausedRef.current) return;
			setRemaining((prev) => {
				const next = prev - 1;
				if (next <= 0) {
					window.clearInterval(id);
					pausedRef.current = true;
					const cur = specRef.current;
					onClose();
					cur?.onSignOut('You were signed out automatically after 30 minutes of inactivity.');
					return 0;
				}
				return next;
			});
		}, 1000);

		return () => window.clearInterval(id);
	}, [spec, total, onClose]);

	const handleContinue = async () => {
		if (!spec || continuing) return;
		pausedRef.current = true;
		setContinuing(true);
		try {
			await spec.onContinue();
			onClose();
		} finally {
			setContinuing(false);
		}
	};

	const handleSignOut = () => {
		if (!spec || continuing) return;
		pausedRef.current = true;
		onClose();
		spec.onSignOut('');
	};

	const pct = Math.max(0, Math.min(100, (remaining / total) * 100));

	return (
		<Modal
			open={Boolean(spec)}
			onClose={() => {}}
			title={tr('Still working in EEMTS?')}
			eyebrow={tr('30 Minutes Inactive')}
			layer="top"
			role="alertdialog"
			dismissible={false}
			actions={
				<div className="tw-flex tw-justify-end tw-gap-2 tw-w-full">
					<Button variant="outline" size="sm" disabled={continuing} onClick={handleSignOut}>
						{tr('Sign Out')}
					</Button>
					<Button variant="primary" size="sm" disabled={continuing} onClick={() => void handleContinue()}>
						{continuing ? tr('Continuing...') : tr('Continue Session')}
					</Button>
				</div>
			}
		>
			<div className="tw-text-center tw-py-2">
				<div className="eemts-session-icon-wrap tw-mx-auto tw-mb-4" aria-hidden="true">
					<Icon name="clock" className="eemts-icon-md" />
				</div>
				<p className="eemts-session-desc tw-mb-4">
					For ministry data security, you will be signed out in{' '}
					<strong className="eemts-text-blue eemts-tabular">{remaining}</strong> seconds unless you continue.
				</p>
				<div className="eemts-session-progress" aria-hidden="true">
					<div className="eemts-session-progress-fill" style={{ width: `${pct}%` }} />
				</div>
			</div>
		</Modal>
	);
}
