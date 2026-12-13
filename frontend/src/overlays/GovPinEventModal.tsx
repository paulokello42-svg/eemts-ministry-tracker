/**
 * Pin Upcoming Event Modal (Governance Hub).
 * Replaces legacy Bootstrap #eemtsGovPinEventModal in governance-hub.js + portal-shell.php.
 */
import { useEffect, useId, useState, type FormEvent } from 'react';
import { getGovernanceHub, type GovernanceScope } from '../governance';
import { tr } from '../i18n';
import { apiPost } from '../legacy';
import { Alert, Button, FieldError, Label, Modal, controlClass } from '../ui';

export function GovPinEventModal({ scope, onClose }: { scope: GovernanceScope | null; onClose: () => void }) {
	const [title, setTitle] = useState('');
	const [startDate, setStartDate] = useState('');
	const [endDate, setEndDate] = useState('');
	const [location, setLocation] = useState('');
	const [programName, setProgramName] = useState('Hope for Kids');
	const [titleErr, setTitleErr] = useState('');
	const [startErr, setStartErr] = useState('');
	const [submitErr, setSubmitErr] = useState('');
	const [saving, setSaving] = useState(false);

	const uid = useId();

	useEffect(() => {
		if (!scope) return;
		setTitle('');
		setStartDate('');
		setEndDate('');
		setLocation('');
		setProgramName('Hope for Kids');
		setTitleErr('');
		setStartErr('');
		setSubmitErr('');
	}, [scope]);

	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
		if (!scope) return;
		let bad = false;
		if (!title.trim()) {
			setTitleErr('Event title is required.');
			bad = true;
		} else setTitleErr('');
		if (!startDate) {
			setStartErr('Start date is required.');
			bad = true;
		} else setStartErr('');
		if (bad) return;

		setSubmitErr('');
		setSaving(true);
		try {
			const p = scope.profile ?? {};
			const existingPinned = Array.isArray(p.pinnedEvents) ? p.pinnedEvents : [];
			const updated = [
				...existingPinned,
				{
					title: title.trim(),
					startDate,
					endDate,
					location: location.trim(),
					programName: programName.trim(),
					nationName: scope.scopeType === 'nation' ? scope.scopeKey : '',
				},
			];
			await apiPost('/governance/profile', {
				scopeType: scope.scopeType,
				scopeKey: scope.scopeKey,
				eeStartedYear: p.eeStartedYear,
				multiplyingStatus: p.multiplyingStatus,
				multiplyingYear: p.multiplyingYear,
				govRegStatus: p.govRegStatus,
				govRegYear: p.govRegYear,
				govRegNumber: p.govRegNumber,
				pinnedEvents: updated,
			});
			onClose();
			window.EEMTS_UI?.toast('Upcoming event pinned.', 'success');
			await getGovernanceHub()?.reload();
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Failed to pin event.';
			setSubmitErr(msg);
			window.EEMTS_UI?.toast(msg, 'danger');
		} finally {
			setSaving(false);
		}
	};

	return (
		<Modal
			open={Boolean(scope)}
			onClose={onClose}
			title={tr('Pin Upcoming Event')}
			actions={
				<>
					<Button variant="outline" size="sm" disabled={saving} onClick={onClose}>
						{tr('Cancel')}
					</Button>
					<Button variant="primary" size="sm" type="submit" form="eemts-rx-gov-pin-form" disabled={saving}>
						{saving ? tr('Pinning...') : tr('Pin to Schedule')}
					</Button>
				</>
			}
		>
			<form id="eemts-rx-gov-pin-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
				{submitErr && (
					<Alert tone="danger" className="tw-mb-4 eemts-ui-small">
						{submitErr}
					</Alert>
				)}

				<div className="tw-grid tw-grid-cols-12 tw-gap-4">
					<div className="tw-col-span-12">
						<Label htmlFor={`${uid}-title`}>{tr('Event Title *')}</Label>
						<input
							id={`${uid}-title`}
							type="text"
							className={controlClass('input')}
							value={title}
							onChange={(e) => {
								setTitle(e.target.value);
								if (titleErr) setTitleErr('');
							}}
							aria-invalid={Boolean(titleErr)}
							aria-describedby={titleErr ? `${uid}-title-err` : undefined}
							disabled={saving}
							required
						/>
						<FieldError id={`${uid}-title-err`}>{titleErr}</FieldError>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-6">
						<Label htmlFor={`${uid}-start`}>{tr('Start Date *')}</Label>
						<input
							id={`${uid}-start`}
							type="date"
							className={controlClass('input')}
							value={startDate}
							onChange={(e) => {
								setStartDate(e.target.value);
								if (startErr) setStartErr('');
							}}
							aria-invalid={Boolean(startErr)}
							aria-describedby={startErr ? `${uid}-start-err` : undefined}
							disabled={saving}
							required
						/>
						<FieldError id={`${uid}-start-err`}>{startErr}</FieldError>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-6">
						<Label htmlFor={`${uid}-end`}>{tr('End Date')}</Label>
						<input
							id={`${uid}-end`}
							type="date"
							className={controlClass('input')}
							value={endDate}
							onChange={(e) => setEndDate(e.target.value)}
							disabled={saving}
						/>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-6">
						<Label htmlFor={`${uid}-loc`}>{tr('Venue / City')}</Label>
						<input
							id={`${uid}-loc`}
							type="text"
							className={controlClass('input')}
							value={location}
							onChange={(e) => setLocation(e.target.value)}
							disabled={saving}
						/>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-6">
						<Label htmlFor={`${uid}-prog`}>{tr('Training Program')}</Label>
						<input
							id={`${uid}-prog`}
							type="text"
							className={controlClass('input')}
							value={programName}
							onChange={(e) => setProgramName(e.target.value)}
							disabled={saving}
						/>
					</div>
				</div>
			</form>
		</Modal>
	);
}
