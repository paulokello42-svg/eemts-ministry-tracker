/**
 * Nation Offered Training Programs manager modal (National Directors & Admins).
 * Replaces legacy Bootstrap #eemtsManageProgramsModal + openManageProgramsModal() in state.js.
 */
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { tr } from '../i18n';
import { apiPost, getLegacy } from '../legacy';
import { Alert, Button, Label, Modal, controlClass } from '../ui';
import { useLegacyState } from '../useLegacyState';

export function ManageProgramsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
	const context = useLegacyState((s) => s.context);
	const programs = useLegacyState((s) => s.programs);
	const allPrograms = useLegacyState((s) => s.allPrograms);
	const workshops = useLegacyState((s) => s.workshops);
	const implementations = useLegacyState((s) => s.implementations);
	const activeNation = useLegacyState((s) => s.activeNation);

	const targetNations = useMemo(() => {
		const isAdmin = Boolean(context?.isAdmin);
		if (isAdmin) {
			return Array.isArray(context?.editableNations) ? (context.editableNations as string[]) : [];
		}
		return Array.isArray(context?.ndNations) ? (context.ndNations as string[]) : [];
	}, [context]);

	const defaultNation = useMemo(() => {
		if (activeNation && activeNation !== 'ALL_REGION' && targetNations.includes(activeNation)) return activeNation;
		return targetNations[0] ?? '';
	}, [activeNation, targetNations]);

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

	const buildCheckedSet = useCallback((targetNation: string, locked: Set<number>): Set<number> => {
		const map = (context?.nationProgramsMap as Record<string, number[]> | undefined) ?? {};
		const currentOffered = Array.isArray(map[targetNation]) ? map[targetNation] : [];
		const next = new Set<number>();
		catalog.forEach((p) => {
			const pid = Number(p.id);
			const isLocked = locked.has(pid);
			const isChecked = currentOffered.length ? currentOffered.includes(pid) || isLocked : true;
			if (isChecked) next.add(pid);
		});
		return next;
	}, [context, catalog]);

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
		if (usedProgramIds.has(pid)) return;
		setCheckedIds((prev) => {
			const next = new Set(prev);
			if (next.has(pid)) next.delete(pid);
			else next.add(pid);
			return next;
		});
	};

	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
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
				<>
					<Button variant="outline" size="sm" disabled={saving} onClick={onClose}>
						{tr('Cancel')}
					</Button>
					<Button variant="primary" size="sm" type="submit" form="eemts-rx-mp-form" disabled={saving || !targetNations.length}>
						{saving ? tr('Saving...') : tr('Save Offered Programs')}
					</Button>
				</>
			}
		>
			<form id="eemts-rx-mp-form" onSubmit={(e) => void handleSubmit(e)}>
				{error && (
					<Alert tone="danger" className="tw-mb-4 eemts-ui-small">
						{error}
					</Alert>
				)}

				<div className="tw-mb-4">
					<Label htmlFor={natId}>{tr('Nation')}</Label>
					<select
						id={natId}
						className={controlClass('select')}
						value={nation}
						onChange={(e) => setNation(e.target.value)}
						disabled={saving}
					>
						{targetNations.map((n) => (
							<option key={n} value={n}>
								{flagFn ? flagFn(n) : n}
							</option>
						))}
					</select>
				</div>

				<div className="eemts-section-eyebrow tw-mb-2">{tr('SELECT ACTIVE EE TRAINING PROGRAMS')}</div>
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
									className="tw-flex tw-items-center tw-justify-between tw-bg-eemts-surface tw-border tw-border-solid tw-border-eemts-border tw-rounded-eemts-pill tw-px-4 tw-py-2 tw-mb-0 tw-cursor-pointer tw-gap-3"
								>
									<div className="tw-flex tw-items-center tw-gap-3 tw-min-w-0">
										<input
											type="checkbox"
											className="eemts-ui-choice"
											checked={isChecked}
											disabled={isLocked || saving}
											onChange={() => toggleProgram(pid)}
										/>
										<div className="tw-min-w-0">
											<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text tw-truncate">{String(p.name || '')}</div>
											<div className="tw-text-eemts-muted-text tw-text-fs-xs">
												{String(p.category || '').toUpperCase()}
											</div>
										</div>
									</div>
									{isLocked && <span className="eemts-soft-badge tw-shrink-0">{tr('Has Records (Protected)')}</span>}
								</label>
							);
						})}
					</div>
				)}
			</form>
		</Modal>
	);
}
