/**
 * Annual Strategic Plan editor modal (National Directors & Admins).
 * Replaces legacy Bootstrap #eemtsStrategicPlanModal + openStrategicPlanModal() in state.js.
 */
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { tr, useLocaleVersion } from '../i18n';
import { apiPost, getLegacy } from '../legacy';
import { Alert, Button, Label, Modal, controlClass } from '../ui';
import { useLegacyState } from '../useLegacyState';

export function StrategicPlanModal({ open, onClose }: { open: boolean; onClose: () => void }) {
	useLocaleVersion();
	const context = useLegacyState((s) => s.context);
	const programs = useLegacyState((s) => s.programs);
	const allPrograms = useLegacyState((s) => s.allPrograms);
	const strategicPlan = useLegacyState((s) => s.strategicPlan ?? null);
	const activeNation = useLegacyState((s) => s.activeNation);
	const activeYear = useLegacyState((s) => s.activeYear);

	const targetNations = useMemo(() => {
		const isAdmin = Boolean(context?.isAdmin);
		if (isAdmin) {
			return Array.isArray(context?.editableNations) ? (context.editableNations as string[]) : [];
		}
		const nd = Array.isArray(context?.ndNations) ? (context.ndNations as string[]) : [];
		const comms = Array.isArray(context?.nationalCommsNations) ? (context.nationalCommsNations as string[]) : [];
		return Array.from(new Set([...nd, ...comms]));
	}, [context]);

	const defaultNation = useMemo(() => {
		if (activeNation && activeNation !== 'ALL_REGION' && targetNations.includes(activeNation)) return activeNation;
		return targetNations[0] ?? '';
	}, [activeNation, targetNations]);

	const defaultYear = useMemo(() => {
		if (activeYear && activeYear !== 'ALL') {
			const n = Number(activeYear);
			if (!Number.isNaN(n) && n >= 2020) return n;
		}
		return new Date().getFullYear();
	}, [activeYear]);

	const [nation, setNation] = useState(defaultNation);
	const [year, setYear] = useState(defaultYear);
	const [targets, setTargets] = useState<Record<number, number>>({});
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState('');

	const natId = useId();
	const yrId = useId();

	const progPool = useMemo(() => {
		const map = (context?.nationProgramsMap as Record<string, number[]> | undefined) ?? {};
		const offeredIds = Array.isArray(map[nation]) ? map[nation] : [];
		const catalog = allPrograms && allPrograms.length ? allPrograms : programs;
		return offeredIds.length ? catalog.filter((p) => offeredIds.includes(Number(p.id))) : programs;
	}, [context, nation, allPrograms, programs]);

	// Reset selection when opening.
	useEffect(() => {
		if (!open) return;
		setNation(defaultNation);
		setYear(defaultYear);
		setError('');
	}, [open, defaultNation, defaultYear]);

	// Seed per-program planned counts whenever the selected nation or plan changes.
	useEffect(() => {
		if (!open) return;
		const byNation = Array.isArray(strategicPlan?.byNation) ? strategicPlan.byNation : [];
		const natEntry = byNation.find((x) => String(x.nation || '') === nation);
		const existing: Record<number, number> = {};
		if (natEntry && Array.isArray(natEntry.programs)) {
			(natEntry.programs as Array<{ programId?: number; target?: number }>).forEach((p) => {
				if (p.programId !== undefined) existing[Number(p.programId)] = Number(p.target) || 0;
			});
		}
		const seeded: Record<number, number> = {};
		progPool.forEach((p) => {
			const pid = Number(p.id);
			seeded[pid] = existing[pid] ?? 0;
		});
		setTargets(seeded);
	}, [open, nation, strategicPlan, progPool]);

	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
		if (!nation) {
			setError('Select a nation to save the strategic plan.');
			return;
		}
		setError('');
		setSaving(true);
		try {
			const payloadTargets = progPool.map((p) => {
				const pid = Number(p.id);
				return { programId: pid, targetEvents: Math.max(0, Number(targets[pid] ?? 0) || 0) };
			});
			await apiPost('/strategic-plan', {
				nation,
				year: Number(year) || new Date().getFullYear(),
				targets: payloadTargets,
			});
			onClose();
			window.EEMTS_UI?.toast('Annual Strategic Plan saved successfully.', 'success');
			await getLegacy().refreshWorkspace();
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Failed to save Strategic Plan.';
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
			title={tr('Set / Update Annual Strategic Plan')}
			size="lg"
			actions={
				<>
					<Button variant="outline" size="sm" disabled={saving} onClick={onClose}>
						{tr('Cancel')}
					</Button>
					<Button variant="primary" size="sm" type="submit" form="eemts-rx-sp-form" disabled={saving || !targetNations.length}>
						{saving ? tr('Saving...') : tr('Save Annual Strategic Plan')}
					</Button>
				</>
			}
		>
			<form id="eemts-rx-sp-form" onSubmit={(e) => void handleSubmit(e)}>
				{error && (
					<Alert tone="danger" className="tw-mb-4 eemts-ui-small">
						{error}
					</Alert>
				)}

				<div className="tw-grid tw-grid-cols-12 tw-gap-4 tw-mb-4">
					<div className="tw-col-span-12 md:tw-col-span-8">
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
					<div className="tw-col-span-12 md:tw-col-span-4">
						<Label htmlFor={yrId}>{tr('Planning Year')}</Label>
						<input
							id={yrId}
							type="number"
							inputMode="numeric"
							className={controlClass('input')}
							min={2020}
							max={2040}
							value={year}
							onChange={(e) => setYear(Math.max(2020, Number(String(e.target.value).replace(/\D+/g, '')) || new Date().getFullYear()))}
							disabled={saving}
							required
						/>
					</div>
				</div>

				<div className="eemts-section-eyebrow tw-mb-2">{tr('PLANNED TRAINING EVENTS BY OFFERED PROGRAM')}</div>
				{progPool.length === 0 ? (
					<div className="eemts-gov-empty">{tr('No training programs available for this nation yet.')}</div>
				) : (
					<div className="tw-flex tw-flex-col tw-gap-2">
						{progPool.map((p) => {
							const pid = Number(p.id);
							const inputId = `${natId}-prog-${pid}`;
							return (
								<div
									key={pid}
									className="tw-flex tw-justify-between tw-items-center tw-bg-eemts-surface tw-border tw-border-solid tw-border-eemts-border tw-rounded-eemts-pill tw-px-4 tw-py-2 tw-gap-3"
								>
									<div className="tw-min-w-0">
										<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text tw-truncate">{String(p.name || '')}</div>
										<div className="tw-text-eemts-muted-text tw-text-fs-xs">
											{String(p.category || 'general').toUpperCase()}
										</div>
									</div>
									<div className="tw-flex tw-items-center tw-gap-2 tw-shrink-0">
										<label htmlFor={inputId} className="eemts-ui-small tw-text-eemts-muted-text tw-mb-0 tw-whitespace-nowrap">
											{tr('Planned Events:')}
										</label>
										<input
											id={inputId}
											type="number"
											inputMode="numeric"
											className={controlClass('input', true)}
											style={{ width: 90 }}
											min={0}
											value={targets[pid] ?? 0}
											onChange={(e) =>
												setTargets((prev) => ({
													...prev,
													[pid]: Math.max(0, Number(String(e.target.value).replace(/\D+/g, '')) || 0),
												}))
											}
											disabled={saving}
											required
										/>
									</div>
								</div>
							);
						})}
					</div>
				)}
			</form>
		</Modal>
	);
}
