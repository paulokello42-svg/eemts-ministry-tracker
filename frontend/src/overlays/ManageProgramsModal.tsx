/**
 * Nation Offered Training Programs viewer / manager modal.
 * National Directors, National Communications Coordinators, and System Administrators can modify
 * offered programs; other jurisdictions can open and view offered programs (read-only).
 */
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { canManageStrategicTools } from '../chrome/chromeHelpers';
import { tr, useLocaleVersion } from '../i18n';
import { apiPost, getLegacy } from '../legacy';
import { Alert, Button, Label, Modal, controlClass } from '../ui';
import { useLegacyState } from '../useLegacyState';

export function ManageProgramsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
	useLocaleVersion();
	const context = useLegacyState((s) => s.context);
	const programs = useLegacyState((s) => s.programs);
	const allPrograms = useLegacyState((s) => s.allPrograms);
	const workshops = useLegacyState((s) => s.workshops);
	const implementations = useLegacyState((s) => s.implementations);
	const activeNation = useLegacyState((s) => s.activeNation);

	const editableNations = useMemo(() => {
		const isAdmin = Boolean(context?.isAdmin);
		if (isAdmin) {
			return Array.isArray(context?.editableNations) ? (context.editableNations as string[]) : [];
		}
		const nd = Array.isArray(context?.ndNations) ? (context.ndNations as string[]) : [];
		const comms = Array.isArray(context?.nationalCommsNations) ? (context.nationalCommsNations as string[]) : [];
		return Array.from(new Set([...nd, ...comms]));
	}, [context]);

	const canModify = canManageStrategicTools(context) && editableNations.length > 0;

	const viewNations = useMemo(() => {
		if (canModify) return editableNations;
		const set = new Set<string>();
		const cmap = (context?.continentMap as Record<string, Record<string, string[]>> | undefined) ?? {};
		Object.values(cmap).forEach((regs) => {
			Object.values(regs || {}).forEach((nList) => {
				(nList || []).forEach((n) => {
					if (n) set.add(n);
				});
			});
		});
		const npMap = (context?.nationProgramsMap as Record<string, number[]> | undefined) ?? {};
		Object.keys(npMap).forEach((n) => {
			if (n) set.add(n);
		});
		if (activeNation && activeNation !== 'ALL_REGION') set.add(activeNation);
		return Array.from(set);
	}, [canModify, editableNations, context, activeNation]);

	const defaultNation = useMemo(() => {
		if (activeNation && activeNation !== 'ALL_REGION' && viewNations.includes(activeNation)) return activeNation;
		return viewNations[0] ?? '';
	}, [activeNation, viewNations]);

	const catalog = useMemo(() => (allPrograms && allPrograms.length ? allPrograms : programs), [allPrograms, programs]);

	const [nation, setNation] = useState(defaultNation);
	const usedProgramIds = useMemo(() => {
		const s = new Set<number>();
		workshops.forEach((w) => {
			if (String(w.nation || '') === nation) s.add(Number(w.programId));
		});
		implementations.forEach((i) => {
			if (String(i.nation || '') === nation) s.add(Number(i.programId));
		});
		return s;
	}, [workshops, implementations, nation]);

	const buildCheckedSet = useCallback(
		(targetNation: string, locked: Set<number>): Set<number> => {
			const map = (context?.nationProgramsMap as Record<string, number[]> | undefined) ?? {};
			const currentOffered = targetNation && Array.isArray(map[targetNation]) ? map[targetNation] : [];
			const next = new Set<number>();
			catalog.forEach((p) => {
				const pid = Number(p.id);
				const isLocked = locked.has(pid);
				const isChecked = currentOffered.length ? currentOffered.includes(pid) || isLocked : true;
				if (isChecked) next.add(pid);
			});
			return next;
		},
		[context, catalog],
	);

	const [checkedIds, setCheckedIds] = useState<Set<number>>(() => buildCheckedSet(defaultNation, usedProgramIds));
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState('');
	const natId = useId();

	useEffect(() => {
		if (!open) return;
		setNation(defaultNation);
		setError('');
	}, [open, defaultNation]);

	useEffect(() => {
		if (!open) return;
		setCheckedIds(buildCheckedSet(nation, usedProgramIds));
	}, [open, nation, buildCheckedSet, usedProgramIds]);

	const toggleProgram = (pid: number) => {
		if (!canModify || usedProgramIds.has(pid)) return;
		setCheckedIds((prev) => {
			const next = new Set(prev);
			if (next.has(pid)) next.delete(pid);
			else next.add(pid);
			return next;
		});
	};

	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
		if (!canModify) return;
		const selectedIds = Array.from(checkedIds);
		if (!selectedIds.length) {
			setError('Select at least one training program.');
			window.EEMTS_UI?.toast('Select at least one training program.', 'warning');
			return;
		}
		setError('');
		setSaving(true);
		try {
			await apiPost('/nation-programs', {
				nation,
				programIds: selectedIds,
			});
			onClose();
			window.EEMTS_UI?.toast('Nation offered programs updated.', 'success');
			await getLegacy().refreshWorkspace();
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Failed to update programs.';
			setError(msg);
			window.EEMTS_UI?.toast(msg, 'danger');
		} finally {
			setSaving(false);
		}
	};

	const flagFn = window.EEMTS_UI?.nationWithFlag;

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={tr('Offered Training Programs')}
			size="lg"
			actions={
				canModify ? (
					<>
						<Button variant="outline" size="sm" disabled={saving} onClick={onClose}>
							{tr('Cancel')}
						</Button>
						<Button variant="primary" size="sm" type="submit" form="eemts-rx-mp-form" disabled={saving || !editableNations.length}>
							{saving ? tr('Saving...') : tr('Save Offered Programs')}
						</Button>
					</>
				) : (
					<Button variant="outline" size="sm" onClick={onClose}>
						{tr('Close')}
					</Button>
				)
			}
		>
			<form id="eemts-rx-mp-form" onSubmit={(e) => void handleSubmit(e)}>
				{error && (
					<Alert tone="danger" className="tw-mb-4 eemts-ui-small">
						{error}
					</Alert>
				)}

				{!canModify && (
					<div className="eemts-install-note tw-mb-4" role="status">
						{tr('View Only — You can inspect offered training programs across jurisdictions. Only National Directors, National Communications Coordinators, or System Administrators can make changes.')}
					</div>
				)}

				{viewNations.length > 0 && (
					<div className="tw-mb-4">
						<Label htmlFor={natId}>{tr('Nation')}</Label>
						<select
							id={natId}
							className={controlClass('select')}
							value={nation}
							onChange={(e) => setNation(e.target.value)}
							disabled={saving || viewNations.length === 1}
						>
							{viewNations.map((n) => (
								<option key={n} value={n}>
									{flagFn ? flagFn(n) : n}
								</option>
							))}
						</select>
					</div>
				)}

				<div className="eemts-section-eyebrow tw-mb-2">
					{tr(canModify ? 'SELECT ACTIVE EE TRAINING PROGRAMS' : 'ACTIVE EE TRAINING PROGRAMS')}
				</div>
				{catalog.length === 0 ? (
					<div className="eemts-gov-empty">{tr('No training programs configured.')}</div>
				) : (
					<div className="tw-flex tw-flex-col tw-gap-2">
						{catalog.map((p) => {
							const pid = Number(p.id);
							const isLocked = usedProgramIds.has(pid);
							const isChecked = checkedIds.has(pid);
							return (
								<label
									key={pid}
									className={`tw-flex tw-items-center tw-justify-between tw-bg-eemts-surface tw-border tw-border-solid tw-border-eemts-border tw-rounded-eemts-pill tw-px-4 tw-py-2 tw-mb-0 tw-gap-3${canModify && !isLocked ? ' tw-cursor-pointer' : ''}`}
								>
									<div className="tw-flex tw-items-center tw-gap-3 tw-min-w-0">
										<input
											type="checkbox"
											className="eemts-ui-check"
											checked={isChecked}
											disabled={!canModify || isLocked || saving}
											onChange={() => toggleProgram(pid)}
										/>
										<div className="tw-min-w-0">
											<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text tw-truncate">{String(p.name || '')}</div>
											<div className="tw-text-eemts-muted-text tw-text-fs-xs">
												{String(p.category || '').toUpperCase()}
											</div>
										</div>
									</div>
									{canModify ? (
										isLocked ? <span className="eemts-soft-badge tw-shrink-0">{tr('Has Records (Protected)')}</span> : null
									) : (
										<span className={isChecked ? 'eemts-badge-green-soft tw-shrink-0' : 'eemts-soft-badge tw-shrink-0'}>
											{tr(isChecked ? 'Offered' : 'Not Offered')}
										</span>
									)}
								</label>
							);
						})}
					</div>
				)}
			</form>
		</Modal>
	);
}
