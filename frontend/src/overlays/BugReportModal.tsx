/**
 * Report a Bug modal (launched from My Profile).
 * Replaces legacy Bootstrap #eemtsBugReportModal + wireBugReportModal() in state.js.
 */
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { tr, useLocaleVersion } from '../i18n';
import { apiPost } from '../legacy';
import { Alert, Button, FieldError, Label, Modal, controlClass } from '../ui';

const BUG_AREAS = [
	'Dashboard & Analytics',
	'Workshops',
	'Implementations',
	'Nation / Region / Continent Page',
	'National Stock & Restock',
	'EE Story Studio',
	'Translation / Language',
	'My Profile / Login',
	'Other',
] as const;

const BUG_SEVERITIES = [
	{ value: 'Low', label: 'Low — Minor UI issue' },
	{ value: 'Medium', label: 'Medium — Feature impaired' },
	{ value: 'High', label: 'High — Blocking workflow' },
] as const;

function detectEnvLabel(): string {
	const ver = window.EEMTS_CONFIG?.version || '';
	const ua = navigator.userAgent || '';
	const device = /Mobi|Android|iPhone|iPad/i.test(ua) ? 'Mobile' : 'Desktop';
	const os = /Windows/i.test(ua)
		? 'Windows'
		: /Mac OS X|Macintosh/i.test(ua)
			? 'macOS'
			: /Android/i.test(ua)
				? 'Android'
				: /iPhone|iPad/i.test(ua)
					? 'iOS'
					: /Linux/i.test(ua)
						? 'Linux'
						: 'Unknown OS';
	const browser = /Edg\//i.test(ua)
		? 'Edge'
		: /Chrome\//i.test(ua)
			? 'Chrome'
			: /Firefox\//i.test(ua)
				? 'Firefox'
				: /Safari\//i.test(ua)
					? 'Safari'
					: 'Browser';
	return `EEMTS v${ver} · ${device} (${os}) · ${browser}`;
}

export function BugReportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
	useLocaleVersion();
	const [area, setArea] = useState<string>(BUG_AREAS[0]);
	const [severity, setSeverity] = useState<string>('Medium');
	const [description, setDescription] = useState('');
	const [descError, setDescError] = useState('');
	const [submitError, setSubmitError] = useState('');
	const [submitting, setSubmitting] = useState(false);

	const areaId = useId();
	const sevId = useId();
	const descId = useId();
	const descErrId = useId();
	const envLabel = useMemo(() => detectEnvLabel(), []);

	useEffect(() => {
		if (!open) return;
		setArea(BUG_AREAS[0]);
		setSeverity('Medium');
		setDescription('');
		setDescError('');
		setSubmitError('');
	}, [open]);

	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
		const trimmed = description.trim();
		if (!trimmed) {
			setDescError('Please describe what happened before submitting.');
			return;
		}
		setDescError('');
		setSubmitError('');
		setSubmitting(true);
		try {
			const res = await apiPost<{ message?: string }>('/support/bug-report', {
				area,
				severity,
				description: trimmed,
				pageUrl: window.location.href,
				userAgent: navigator.userAgent || '',
			});
			onClose();
			window.EEMTS_UI?.toast(res?.message || 'Bug report submitted. Thank you!', 'success');
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Could not submit bug report.';
			setSubmitError(msg);
			window.EEMTS_UI?.toast(msg, 'danger');
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={tr('Report a Bug')}
			actions={
				<>
					<Button variant="outline" size="sm" disabled={submitting} onClick={onClose}>
						{tr('Cancel')}
					</Button>
					<Button variant="primary" size="sm" type="submit" form="eemts-rx-bug-form" disabled={submitting}>
						{submitting ? tr('Submitting...') : tr('Submit Bug Report')}
					</Button>
				</>
			}
		>
			<form id="eemts-rx-bug-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
				{submitError && (
					<Alert tone="danger" className="tw-mb-4 eemts-ui-small">
						{submitError}
					</Alert>
				)}

				<div className="tw-grid tw-grid-cols-12 tw-gap-4">
					<div className="tw-col-span-12 md:tw-col-span-7">
						<Label htmlFor={areaId}>{tr('Affected Area *')}</Label>
						<select
							id={areaId}
							className={controlClass('select')}
							value={area}
							onChange={(e) => setArea(e.target.value)}
							disabled={submitting}
						>
							{BUG_AREAS.map((opt) => (
								<option key={opt} value={opt}>
									{opt}
								</option>
							))}
						</select>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-5">
						<Label htmlFor={sevId}>{tr('Severity *')}</Label>
						<select
							id={sevId}
							className={controlClass('select')}
							value={severity}
							onChange={(e) => setSeverity(e.target.value)}
							disabled={submitting}
						>
							{BUG_SEVERITIES.map((s) => (
								<option key={s.value} value={s.value}>
									{s.label}
								</option>
							))}
						</select>
					</div>

					<div className="tw-col-span-12">
						<Label htmlFor={descId}>{tr('Describe what happened *')}</Label>
						<textarea
							id={descId}
							className={controlClass('textarea')}
							rows={4}
							placeholder={tr('Explain what you were doing, what happened, and what you expected...')}
							value={description}
							onChange={(e) => {
								setDescription(e.target.value);
								if (descError) setDescError('');
							}}
							aria-invalid={Boolean(descError)}
							aria-describedby={descError ? descErrId : undefined}
							disabled={submitting}
							required
						/>
						<FieldError id={descErrId}>{descError}</FieldError>
					</div>

					<div className="tw-col-span-12">
						<div className="eemts-soft-badge eemts-tabular">{envLabel}</div>
					</div>
				</div>
			</form>
		</Modal>
	);
}
