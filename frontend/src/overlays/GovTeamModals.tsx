/**
 * National Board & Staff Team Modals:
 * - GovMemberDetailModal: Member record inspector with Edit & Remove actions (replaces #eemtsGovMemberDetailModal)
 * - GovTeamFormModal: Add / Edit member form (replaces #eemtsGovTeamModal)
 */
import { useEffect, useId, useState, type FormEvent } from 'react';
import { getGovernanceHub, type GovernanceScope, type TeamMemberRecord } from '../governance';
import { tr, useLocaleVersion } from '../i18n';
import { apiPost } from '../legacy';
import { Alert, Button, FieldError, Label, Modal, PhoneField, controlClass } from '../ui';

export function GovMemberDetailModal({
	scope,
	member,
	onClose,
	onEdit,
}: {
	scope: GovernanceScope | null;
	member: TeamMemberRecord | null;
	onClose: () => void;
	onEdit: (scope: GovernanceScope, member: TeamMemberRecord) => void;
}) {
	useLocaleVersion();
	const [removing, setRemoving] = useState(false);
	const open = Boolean(scope && member);
	const canManage = Boolean(scope?.canManageTeam && member && !member.isPortal);

	const handleRemove = async () => {
		if (!scope || !member) return;
		const ask = window.EEMTS_UI?.confirmDialog;
		const ok = ask
			? await ask('Remove Member Record', `Remove ${member.fullName} from this nation's team directory?`, 'Remove', true)
			: true;
		if (!ok) return;
		setRemoving(true);
		try {
			await apiPost('/governance/team/delete', {
				scopeType: scope.scopeType,
				scopeKey: scope.scopeKey,
				id: Number(member.id),
			});
			onClose();
			window.EEMTS_UI?.toast('Record removed.', 'success');
			await getGovernanceHub()?.reload();
		} catch (err) {
			window.EEMTS_UI?.toast(err instanceof Error ? err.message : 'Could not remove record.', 'danger');
		} finally {
			setRemoving(false);
		}
	};

	const eyebrow = member?.groupType === 'board' ? 'NATIONAL BOARD' : 'NATIONAL STAFF';
	const statusText =
		member
			? `${member.memberStatus || 'Current'}${member.memberStatus === 'Left' && member.yearLeft ? ` (${member.yearLeft})` : ''}`
			: '';

	return (
		<Modal
			open={open}
			onClose={onClose}
			eyebrow={eyebrow}
			title={member?.fullName || tr('Member Record')}
			actions={
				canManage && scope && member ? (
					<div className="tw-flex tw-justify-between tw-items-center tw-w-full tw-gap-2">
						<Button variant="danger" size="sm" disabled={removing} onClick={() => void handleRemove()}>
							{removing ? tr('Removing...') : tr('Remove')}
						</Button>
						<div className="tw-flex tw-gap-2">
							<Button variant="outline" size="sm" disabled={removing} onClick={onClose}>
								{tr('Close')}
							</Button>
							<Button
								variant="primary"
								size="sm"
								disabled={removing}
								onClick={() => {
									onClose();
									onEdit(scope, member);
								}}
							>
								{tr('Edit')}
							</Button>
						</div>
					</div>
				) : undefined
			}
		>
			{member && (
				<div className="eemts-gov-record-grid">
					<div className="eemts-gov-record-row">
						<span className="eemts-gov-record-lbl">{tr('Name')}</span>
						<span className="eemts-gov-record-val">{member.fullName}</span>
					</div>
					<div className="eemts-gov-record-row">
						<span className="eemts-gov-record-lbl">{tr('Role')}</span>
						<span className="eemts-gov-record-val">{member.roleTitle}</span>
					</div>
					<div className="eemts-gov-record-row">
						<span className="eemts-gov-record-lbl">{tr('Phone Number')}</span>
						<span className="eemts-gov-record-val eemts-tabular">{member.phoneNumber || '—'}</span>
					</div>
					<div className="eemts-gov-record-row">
						<span className="eemts-gov-record-lbl">{tr('Year Joined')}</span>
						<span className="eemts-gov-record-val eemts-tabular">{member.yearJoined || '—'}</span>
					</div>
					<div className="eemts-gov-record-row">
						<span className="eemts-gov-record-lbl">{tr('Area of Expertise')}</span>
						<span className="eemts-gov-record-val">{member.expertiseArea || '—'}</span>
					</div>
					<div className="eemts-gov-record-row">
						<span className="eemts-gov-record-lbl">{tr('Status')}</span>
						<span className="eemts-gov-record-val">{statusText}</span>
					</div>
				</div>
			)}
		</Modal>
	);
}

export interface TeamFormRequest {
	scope: GovernanceScope;
	member: TeamMemberRecord | null;
	defaultGroup: 'board' | 'staff';
}

export function GovTeamFormModal({ request, onClose }: { request: TeamFormRequest | null; onClose: () => void }) {
	const [groupType, setGroupType] = useState<'board' | 'staff'>('board');
	const [memberStatus, setMemberStatus] = useState('Current');
	const [fullName, setFullName] = useState('');
	const [roleTitle, setRoleTitle] = useState('');
	const [phoneNumber, setPhoneNumber] = useState('');
	const [yearJoined, setYearJoined] = useState('');
	const [yearLeft, setYearLeft] = useState('');
	const [expertiseArea, setExpertiseArea] = useState('');
	const [nameError, setNameError] = useState('');
	const [roleError, setRoleError] = useState('');
	const [submitError, setSubmitError] = useState('');
	const [saving, setSaving] = useState(false);

	const grpId = useId();
	const stId = useId();
	const nameId = useId();
	const nameErrId = useId();
	const roleId = useId();
	const roleErrId = useId();
	const phoneId = useId();
	const yrId = useId();
	const yrLeftId = useId();
	const expId = useId();

	useEffect(() => {
		if (!request) return;
		const m = request.member;
		setGroupType(m ? m.groupType : request.defaultGroup);
		setMemberStatus(m ? m.memberStatus || 'Current' : 'Current');
		setFullName(m ? m.fullName || '' : '');
		setRoleTitle(m ? m.roleTitle || '' : '');
		setPhoneNumber(m ? m.phoneNumber || '' : '');
		setYearJoined(m ? m.yearJoined || '' : '');
		setYearLeft(m ? m.yearLeft || '' : '');
		setExpertiseArea(m ? m.expertiseArea || '' : '');
		setNameError('');
		setRoleError('');
		setSubmitError('');
	}, [request]);

	const open = Boolean(request);
	useLocaleVersion();
	const title = request?.member
		? tr('Edit Member Record')
		: groupType === 'board'
			? tr('Add Board Member')
			: tr('Add Staff Member');

	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
		if (!request) return;
		let bad = false;
		if (!fullName.trim()) {
			setNameError('Enter the member’s full name.');
			bad = true;
		} else {
			setNameError('');
		}
		if (!roleTitle.trim()) {
			setRoleError('Enter the member’s role.');
			bad = true;
		} else {
			setRoleError('');
		}
		if (bad) return;

		setSubmitError('');
		setSaving(true);
		try {
			await apiPost('/governance/team', {
				scopeType: request.scope.scopeType,
				scopeKey: request.scope.scopeKey,
				id: request.member ? String(request.member.id ?? '') : '',
				groupType,
				memberStatus,
				fullName: fullName.trim(),
				roleTitle: roleTitle.trim(),
				phoneNumber: phoneNumber.trim(),
				yearJoined,
				yearLeft: memberStatus === 'Left' ? yearLeft : '',
				expertiseArea: expertiseArea.trim(),
			});
			onClose();
			window.EEMTS_UI?.toast('Team record saved.', 'success');
			await getGovernanceHub()?.reload();
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Failed to save record.';
			setSubmitError(msg);
			window.EEMTS_UI?.toast(msg, 'danger');
		} finally {
			setSaving(false);
		}
	};

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={title}
			actions={
				<>
					<Button variant="outline" size="sm" disabled={saving} onClick={onClose}>
						{tr('Cancel')}
					</Button>
					<Button variant="primary" size="sm" type="submit" form="eemts-rx-gov-team-form" disabled={saving}>
						{saving ? tr('Saving...') : tr('Save Record')}
					</Button>
				</>
			}
		>
			<form id="eemts-rx-gov-team-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
				{submitError && (
					<Alert tone="danger" className="tw-mb-4 eemts-ui-small">
						{submitError}
					</Alert>
				)}

				<div className="tw-grid tw-grid-cols-12 tw-gap-4">
					<div className="tw-col-span-12 md:tw-col-span-6">
						<Label htmlFor={grpId}>{tr('Team Group *')}</Label>
						<select
							id={grpId}
							className={controlClass('select')}
							value={groupType}
							onChange={(e) => setGroupType(e.target.value === 'board' ? 'board' : 'staff')}
							disabled={saving}
						>
							<option value="board">National Board</option>
							<option value="staff">National Staff</option>
						</select>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-6">
						<Label htmlFor={stId}>{tr('Status *')}</Label>
						<select
							id={stId}
							className={controlClass('select')}
							value={memberStatus}
							onChange={(e) => setMemberStatus(e.target.value)}
							disabled={saving}
						>
							<option value="Current">Current</option>
							<option value="Left">Left</option>
						</select>
					</div>

					<div className="tw-col-span-12">
						<Label htmlFor={nameId}>{tr('Name *')}</Label>
						<input
							id={nameId}
							type="text"
							className={controlClass('input')}
							placeholder="Full name"
							value={fullName}
							onChange={(e) => {
								setFullName(e.target.value);
								if (nameError) setNameError('');
							}}
							aria-invalid={Boolean(nameError)}
							aria-describedby={nameError ? nameErrId : undefined}
							disabled={saving}
							required
						/>
						<FieldError id={nameErrId}>{nameError}</FieldError>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-6">
						<Label htmlFor={roleId}>{tr('Role *')}</Label>
						<input
							id={roleId}
							type="text"
							className={controlClass('input')}
							placeholder="e.g., Board Chair, National Trainer"
							value={roleTitle}
							onChange={(e) => {
								setRoleTitle(e.target.value);
								if (roleError) setRoleError('');
							}}
							aria-invalid={Boolean(roleError)}
							aria-describedby={roleError ? roleErrId : undefined}
							disabled={saving}
							required
						/>
						<FieldError id={roleErrId}>{roleError}</FieldError>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-6">
						<Label htmlFor={phoneId}>{tr('Phone Number')}</Label>
						<PhoneField
							id={phoneId}
							value={phoneNumber}
							onChange={setPhoneNumber}
							nation={request?.scope.scopeType === 'nation' ? request.scope.scopeKey : ''}
							disabled={saving}
						/>
					</div>

					<div className="tw-col-span-12 md:tw-col-span-6">
						<Label htmlFor={yrId}>{tr('Year Joined')}</Label>
						<input
							id={yrId}
							type="number"
							className={controlClass('input')}
							min={1962}
							max={2035}
							placeholder="e.g., 2019"
							value={yearJoined}
							onChange={(e) => setYearJoined(e.target.value)}
							disabled={saving}
						/>
					</div>

					{memberStatus === 'Left' && (
						<div className="tw-col-span-12 md:tw-col-span-6">
							<Label htmlFor={yrLeftId}>{tr('Year Left')}</Label>
							<input
								id={yrLeftId}
								type="number"
								className={controlClass('input')}
								min={1962}
								max={2035}
								placeholder="e.g., 2025"
								value={yearLeft}
								onChange={(e) => setYearLeft(e.target.value)}
								disabled={saving}
							/>
						</div>
					)}

					<div className="tw-col-span-12">
						<Label htmlFor={expId}>{tr('Area of Expertise')}</Label>
						<input
							id={expId}
							type="text"
							className={controlClass('input')}
							placeholder="e.g., Evangelism Training, Youth Ministry, Finance"
							value={expertiseArea}
							onChange={(e) => setExpertiseArea(e.target.value)}
							disabled={saving}
						/>
					</div>
				</div>
			</form>
		</Modal>
	);
}
