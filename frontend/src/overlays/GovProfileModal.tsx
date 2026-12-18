/**
 * Nation Status & Government Registration editor modal.
 * Replaces legacy Bootstrap #eemtsGovProfileModal + openProfileModal() in governance-hub.js.
 */
import { useEffect, useId, useState, type FormEvent } from 'react';
import { getGovernanceHub, type GovernanceScope } from '../governance';
import { tr, useLocaleVersion } from '../i18n';
import { apiPost } from '../legacy';
import { Alert, Button, Label, Modal, controlClass } from '../ui';

const MULTIPLYING_STATUSES = [
	'Associate Nation',
	'Guardian Nation',
	'Emerging Nation',
	'Growing Nation',
	'Multiplying Nation',
] as const;

const REG_STATUSES = [
	'Registered NGO / FBO',
	'Registered Trust / Society',
	'In Progress',
	'Church-Hosted',
] as const;

export function GovProfileModal({ scope, onClose }: { scope: GovernanceScope | null; onClose: () => void }) {
	useLocaleVersion();
	const [eeStartedYear, setEeStartedYear] = useState('');
	const [multiplyingStatus, setMultiplyingStatus] = useState('Emerging Nation');
	const [multiplyingYear, setMultiplyingYear] = useState('');
	const [govRegStatus, setGovRegStatus] = useState('Registered NGO / FBO');
	const [govRegYear, setGovRegYear] = useState('');
	const [govRegNumber, setGovRegNumber] = useState('');
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState('');

	const startId = useId();
	const multStId = useId();
	const multYrId = useId();
	const regStId = useId();
	const regYrId = useId();
	const regNumId = useId();

	useEffect(() => {
		if (!scope) return;
		const p = scope.profile ?? {};
		setEeStartedYear(String(p.eeStartedYear ?? ''));
		setMultiplyingStatus(String(p.multiplyingStatus || 'Emerging Nation'));
		setMultiplyingYear(String(p.multiplyingYear ?? ''));
		setGovRegStatus(String(p.govRegStatus || 'Registered NGO / FBO'));
		setGovRegYear(String(p.govRegYear ?? ''));
		setGovRegNumber(String(p.govRegNumber ?? ''));
		setError('');
	}, [scope]);

	const open = Boolean(scope);
	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
		if (!scope) return;
		setError('');
		setSaving(true);
		try {
			await apiPost('/governance/profile', {
				scopeType: scope.scopeType,
				scopeKey: scope.scopeKey,
				eeStartedYear,
				multiplyingStatus,
				multiplyingYear,
				govRegStatus,
				govRegYear,
				govRegNumber,
			});
			onClose();
			window.EEMTS_UI?.toast('Status & registration updated.', 'success');
			await getGovernanceHub()?.reload();
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Failed to save.';
			setError(msg);
			window.EEMTS_UI?.toast(msg, 'danger');
		} finally {
			setSaving(false);
		}
	};

	const title = scope ? `Edit ${scope.displayName || scope.scopeKey} Status & Registration` : tr('Edit Nation Status & Registration');

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={title}
			size="lg"
			actions={
				<>
					<Button variant="outline" size="sm" disabled={saving} onClick={onClose}>
						{tr('Cancel')}
					</Button>
					<Button variant="primary" size="sm" type="submit" form="eemts-rx-gov-profile-form" disabled={saving}>
						{saving ? tr('Saving...') : tr('Save Changes')}
					</Button>
				</>
			}
		>
			<form id="eemts-rx-gov-profile-form" onSubmit={(e) => void handleSubmit(e)}>
				{error && (
					<Alert tone="danger" className="tw-mb-4 eemts-ui-small">
						{error}
					</Alert>
				)}

				<div className="tw-grid tw-grid-cols-12 tw-gap-4">
					<div className="tw-col-span-12 md:tw-col-span-4">
						<Label htmlFor={startId}>{tr('Year EE Started')}</Label>
						<input
							id={startId}
							type="number"
							className={controlClass('input')}
							min={1962}
							max={2035}
							placeholder="e.g., 1988"
							value={eeStartedYear}
							onChange={(e) => setEeStartedYear(e.target.value)}
							disabled={saving}
						/>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-4">
						<Label htmlFor={multStId}>{tr('Multiplying Status')}</Label>
						<select
							id={multStId}
							className={controlClass('select')}
							value={multiplyingStatus}
							onChange={(e) => setMultiplyingStatus(e.target.value)}
							disabled={saving}
						>
							{MULTIPLYING_STATUSES.map((st) => (
								<option key={st} value={st}>
									{st}
								</option>
							))}
						</select>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-4">
						<Label htmlFor={multYrId}>{tr('Year Status Achieved')}</Label>
						<input
							id={multYrId}
							type="number"
							className={controlClass('input')}
							min={1962}
							max={2035}
							placeholder="e.g., 2018"
							value={multiplyingYear}
							onChange={(e) => setMultiplyingYear(e.target.value)}
							disabled={saving}
						/>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-4">
						<Label htmlFor={regStId}>{tr('Government Registration')}</Label>
						<select
							id={regStId}
							className={controlClass('select')}
							value={govRegStatus}
							onChange={(e) => setGovRegStatus(e.target.value)}
							disabled={saving}
						>
							{REG_STATUSES.map((st) => (
								<option key={st} value={st}>
									{st}
								</option>
							))}
						</select>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-4">
						<Label htmlFor={regYrId}>{tr('Registration Year')}</Label>
						<input
							id={regYrId}
							type="number"
							className={controlClass('input')}
							min={1962}
							max={2035}
							placeholder="e.g., 2004"
							value={govRegYear}
							onChange={(e) => setGovRegYear(e.target.value)}
							disabled={saving}
						/>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-4">
						<Label htmlFor={regNumId}>{tr('Registration Ref.')}</Label>
						<input
							id={regNumId}
							type="text"
							className={controlClass('input')}
							placeholder="e.g., NGO-2004-812"
							value={govRegNumber}
							onChange={(e) => setGovRegNumber(e.target.value)}
							disabled={saving}
						/>
					</div>
				</div>
			</form>
		</Modal>
	);
}
