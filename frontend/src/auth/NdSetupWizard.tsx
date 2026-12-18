/**
 * National Director 3-Step First-Time Setup Wizard (React, 0 Bootstrap classes).
 * Step 1: Select Offered Training Programs
 * Step 2: Set Current-Year Training Event Targets
 * Step 3: Set Initial Book / Material Inventory -> POST /nation-setup
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { NationBadge } from '../components/NationBadge';
import { fmt, tr, useLocaleVersion } from '../i18n';
import { apiPost, getLegacy } from '../legacy';
import { Button, controlClass } from '../ui';

const DEFAULT_LANGUAGES = [
	'English (US)',
	'English (UK)',
	'French',
	'Spanish',
	'Portuguese',
	'Swahili',
	'Arabic',
	'Amharic',
	'Luganda',
	'Kinyarwanda',
	'Hausa',
	'Yoruba',
	'Zulu',
	'Chichewa',
	'Shona',
	'Malagasy',
	'Indonesian',
	'Tagalog',
	'Hindi',
	'Mandarin Chinese',
	'Korean',
	'Russian',
];

function getAvailableLanguages(): string[] {
	const ui = window.EEMTS_UI as { getLanguageCatalog?: () => string[] } | undefined;
	if (typeof ui?.getLanguageCatalog === 'function') {
		const list = ui.getLanguageCatalog();
		if (Array.isArray(list) && list.length) return list;
	}
	return DEFAULT_LANGUAGES;
}

function formatCategoryLabel(raw: unknown): string {
	const cat = String(raw || '').trim().toLowerCase();
	if (cat === 'adult' || cat === 'adults') return tr('Adults');
	if (cat === 'youth' || cat === 'teens') return tr('Youth');
	if (cat === 'kids' || cat === 'children' || cat === 'child') return tr('Children');
	return cat ? cat.charAt(0).toUpperCase() + cat.slice(1) : tr('Training Program');
}

function sanitizeWholeCount(raw: string): string {
	return raw.replace(/\D/g, '').replace(/^0+(\d)/, '$1');
}

function parseWholeCount(raw: string | undefined): number {
	const n = parseInt(String(raw || '0'), 10);
	return Number.isFinite(n) && n > 0 ? n : 0;
}

function isSingleBookProgram(p: Record<string, unknown>): {
	pName: string;
	sName: string;
	isSingle: boolean;
} {
	const cfg = (p.data_collection_config ?? {}) as Record<string, unknown>;
	const pName = String(cfg.primary_material_name || "Teacher's Book (TB)");
	const sName = String(cfg.secondary_material_name || '');
	const isSingle = Boolean(cfg.single_book_only || Number(cfg.secondary_per_trainee ?? 1) <= 0 || !sName);
	return { pName, sName, isSingle };
}

export interface NdSetupWizardProps {
	context: Record<string, unknown>;
	programs: Array<Record<string, unknown>>;
	onError: (msg: string) => void;
	onSignOut: () => void;
}

export function NdSetupWizard({ context, programs, onError, onSignOut }: NdSetupWizardProps) {
	useLocaleVersion();
	const uid = useId();
	const curYear = new Date().getFullYear();
	const ndNations = Array.isArray(context.ndNations) ? (context.ndNations as string[]) : [];
	const nationName = String(context.ndSetupNation || ndNations[0] || '');

	const [step, setStep] = useState<1 | 2 | 3>(1);
	const [highestStep, setHighestStep] = useState<1 | 2 | 3>(1);
	const seededProgramsRef = useRef(programs.length > 0);
	const [selectedIds, setSelectedIds] = useState<number[]>(() => programs.map((p) => Number(p.id)));
	const [targets, setTargets] = useState<Record<number, string>>({});
	const [inventory, setInventory] = useState<Record<number, { language: string; tbQty: string; abQty: string }>>({});
	const [saving, setSaving] = useState(false);

	// Sync initial selection if /bootstrap reference data arrives right after first render.
	useEffect(() => {
		if (!seededProgramsRef.current && programs.length > 0) {
			seededProgramsRef.current = true;
			setSelectedIds(programs.map((p) => Number(p.id)));
		}
	}, [programs]);

	const languages = useMemo(() => getAvailableLanguages(), []);
	const selectedPrograms = useMemo(
		() => programs.filter((p) => selectedIds.includes(Number(p.id))),
		[programs, selectedIds],
	);

	const allSelected = programs.length > 0 && selectedIds.length === programs.length;
	const totalPlannedTargets = useMemo(
		() => selectedPrograms.reduce((sum, p) => sum + parseWholeCount(targets[Number(p.id)]), 0),
		[selectedPrograms, targets],
	);
	const hasDualBookProgram = useMemo(
		() => selectedPrograms.some((p) => !isSingleBookProgram(p).isSingle),
		[selectedPrograms],
	);

	const goToStep = (next: 1 | 2 | 3) => {
		onError('');
		setStep(next);
		setHighestStep((prev) => (next > prev ? next : prev));
	};

	const toggleProgram = (pid: number) => {
		onError('');
		setSelectedIds((prev) => (prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]));
	};

	const toggleAll = () => {
		onError('');
		if (allSelected) setSelectedIds([]);
		else setSelectedIds(programs.map((p) => Number(p.id)));
	};

	const applyFirstLanguageToAll = () => {
		if (selectedPrograms.length < 2) return;
		const firstPid = Number(selectedPrograms[0]!.id);
		const firstLang = inventory[firstPid]?.language || 'English (US)';
		setInventory((prev) => {
			const next = { ...prev };
			for (const p of selectedPrograms) {
				const pid = Number(p.id);
				const cur = next[pid] ?? { language: 'English (US)', tbQty: '0', abQty: '0' };
				next[pid] = { ...cur, language: firstLang };
			}
			return next;
		});
		window.EEMTS_UI?.toast?.(tr('Applied {lang} to all selected programs.').replace('{lang}', firstLang), 'info');
	};

	const handleNext1 = () => {
		if (!selectedIds.length) {
			onError(tr('Please select at least one training program offered in your nation.'));
			return;
		}
		goToStep(2);
	};

	const handleNext2 = () => {
		if (!selectedIds.length) {
			onError(tr('Please select at least one training program offered in your nation.'));
			goToStep(1);
			return;
		}
		goToStep(3);
	};

	const handleFinish = async () => {
		onError('');
		if (!selectedPrograms.length) {
			onError(tr('Please select at least one training program offered in your nation.'));
			goToStep(1);
			return;
		}
		setSaving(true);
		const targetPayload: Record<string, number> = {};
		const invPayload: Record<string, { language: string; tbQty: number; abQty?: number }> = {};
		for (const p of selectedPrograms) {
			const pid = Number(p.id);
			targetPayload[String(pid)] = parseWholeCount(targets[pid]);
			const { isSingle } = isSingleBookProgram(p);
			const inv = inventory[pid];
			const tbQty = parseWholeCount(inv?.tbQty);
			invPayload[String(pid)] = isSingle
				? {
						language: inv?.language || 'English (US)',
						tbQty,
					}
				: {
						language: inv?.language || 'English (US)',
						tbQty,
						abQty: parseWholeCount(inv?.abQty),
					};
		}
		try {
			const res = (await apiPost('/nation-setup', {
				nation: nationName,
				year: curYear,
				programIds: selectedPrograms.map((p) => Number(p.id)),
				targets: targetPayload,
				inventory: invPayload,
			})) as Record<string, unknown>;
			const ui = window.EEMTS_UI as { haptic?: (kind: string) => void } | undefined;
			ui?.haptic?.('success');
			window.EEMTS_UI?.toast(
				nationName ? tr('{nation} setup complete!').replace('{nation}', nationName) : tr('Nation setup complete!'),
				'success',
			);
			getLegacy().auth?.completeNationSetup(res);
		} catch (err) {
			onError(err instanceof Error ? err.message : tr('Failed to save national setup.'));
		} finally {
			setSaving(false);
		}
	};

	const stepperItems: Array<{ num: 1 | 2 | 3; label: string }> = [
		{ num: 1, label: tr('Programs') },
		{ num: 2, label: tr('Targets') },
		{ num: 3, label: tr('Inventory') },
	];

	return (
		<div className="eemts-wiz-root">
			<div className="tw-flex tw-justify-between tw-items-center tw-gap-2 tw-mb-2">
				<span className="eemts-soft-badge">
					{nationName ? <NationBadge nation={nationName} /> : tr('Nation Setup')}
				</span>
				<span className="eemts-ui-small tw-font-semibold tw-text-eemts-muted-text" aria-live="polite">
					{tr('Step {step} of {total}').replace('{step}', String(step)).replace('{total}', '3')}
				</span>
			</div>

			<div className="eemts-wiz-stepper tw-mb-3" role="navigation" aria-label={tr('Setup progress')}>
				{stepperItems.map((it) => {
					const active = it.num === step;
					const done = it.num < step;
					const reachable = !saving && (it.num <= highestStep || (selectedIds.length > 0 && it.num <= 2));
					return (
						<button
							key={it.num}
							type="button"
							disabled={!reachable}
							aria-current={active ? 'step' : undefined}
							className={`eemts-wiz-step-pill${active ? ' is-active' : ''}${done ? ' is-done' : ''}`}
							onClick={() => reachable && goToStep(it.num)}
						>
							<span className="eemts-wiz-step-dot" aria-hidden="true">
								{done ? <Icon name="check" className="eemts-icon-xs" /> : it.num}
							</span>
							<span>{it.label}</span>
						</button>
					);
				})}
			</div>

			<div className="tw-flex tw-gap-1 tw-mb-3" aria-hidden="true">
				{[1, 2, 3].map((n) => (
					<div key={n} className={`eemts-wiz-seg${n <= step ? ' is-active' : ''}`} />
				))}
			</div>

			{step === 1 && (
				<div>
					<div className="tw-flex tw-justify-between tw-items-center tw-gap-2 tw-mb-1">
						<h6 className="tw-font-semibold tw-text-eemts-text tw-m-0">{tr('1. Select Training Programs Offered')}</h6>
						{programs.length > 0 && (
							<Button size="sm" variant="link" className="tw-p-0 tw-no-underline eemts-ui-small" onClick={toggleAll}>
								{allSelected ? tr('Deselect All') : tr('Select All')}
							</Button>
						)}
					</div>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-2">
						{tr('Choose all Evangelism Explosion programs actively offered in your nation')}{' '}
						(<span className="tw-font-semibold tw-text-eemts-text">
							{tr('{selected} of {total} selected').replace('{selected}', fmt(selectedIds.length)).replace('{total}', fmt(programs.length))}
						</span>).
					</p>
					{programs.length === 0 ? (
						<div className="eemts-wiz-empty tw-mb-3" role="status">
							<Icon name="compass" className="eemts-icon-sm eemts-text-blue tw-shrink-0" />
							<span className="eemts-ui-small tw-text-eemts-muted-text">
								{tr('Loading available training programs. Please refresh if this list remains empty.')}
							</span>
						</div>
					) : (
						<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-3" style={{ maxHeight: 280, overflowY: 'auto' }}>
							{programs.map((p) => {
								const pid = Number(p.id);
								const checked = selectedIds.includes(pid);
								const logoUrl = String(p.logo_url || '');
								return (
									<label
										key={pid}
										className={`eemts-wiz-card tw-flex tw-items-center tw-justify-between tw-bg-eemts-surface tw-border tw-border-eemts-border tw-rounded-eemts-pill tw-px-3 tw-py-2 tw-m-0 tw-cursor-pointer${checked ? ' is-selected' : ''}`}
									>
										<div className="tw-flex tw-items-center tw-gap-2 tw-min-w-0">
											<input
												type="checkbox"
												className="eemts-ui-check tw-mt-0"
												checked={checked}
												onChange={() => toggleProgram(pid)}
											/>
											{logoUrl && (
												<img
													src={logoUrl}
													alt=""
													loading="lazy"
													decoding="async"
													className="eemts-wiz-prog-logo tw-shrink-0"
												/>
											)}
											<div className="tw-min-w-0">
												<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text tw-truncate">
													{String(p.name || '')}
												</div>
												<div className="tw-text-eemts-muted-text tw-text-fs-xs">
													{formatCategoryLabel(p.category)}
												</div>
											</div>
										</div>
										{Boolean(p.code_prefix) && (
											<span className="eemts-soft-badge tw-shrink-0">{String(p.code_prefix)}</span>
										)}
									</label>
								);
							})}
						</div>
					)}
					<button
						type="button"
						className="eemts-auth-submit"
						disabled={programs.length === 0}
						onClick={handleNext1}
					>
						{tr('Confirm Programs & Set Targets')} <Icon name="chevronRight" className="eemts-icon-xs tw-ms-1" />
					</button>
				</div>
			)}

			{step === 2 && (
				<div>
					<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-1">
						<h6 className="tw-font-semibold tw-text-eemts-text tw-m-0">{tr('2. Set {year} Training Event Targets').replace('{year}', String(curYear))}</h6>
						<span className="eemts-soft-badge eemts-tabular">
							{`${fmt(totalPlannedTargets)} ${tr(totalPlannedTargets === 1 ? 'event' : 'events')}`}
						</span>
					</div>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-3">
						{tr('Enter the planned number of training workshops/events for each selected program this year.')}
					</p>
					<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-3" style={{ maxHeight: 280, overflowY: 'auto' }}>
						{selectedPrograms.map((p) => {
							const pid = Number(p.id);
							const inputId = `${uid}-target-${pid}`;
							return (
								<div
									key={pid}
									className="eemts-wiz-card tw-flex tw-justify-between tw-items-center tw-bg-eemts-surface tw-border tw-border-eemts-border tw-rounded-eemts-pill tw-px-3 tw-py-2 tw-gap-2"
								>
									<label htmlFor={inputId} className="tw-m-0 tw-min-w-0 tw-cursor-pointer">
										<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text tw-truncate">
											{String(p.name || '')}
										</div>
										<div className="tw-text-eemts-muted-text tw-text-fs-xs">
											{formatCategoryLabel(p.category)}
										</div>
									</label>
									<input
										id={inputId}
										type="text"
										inputMode="numeric"
										pattern="[0-9]*"
										className={`${controlClass('input', true)} eemts-tabular`}
										style={{ width: 92 }}
										aria-label={tr('{name} annual target').replace('{name}', String(p.name || tr('Program')))}
										placeholder="0"
										value={targets[pid] ?? '0'}
										onChange={(e) => {
											const cleaned = sanitizeWholeCount(e.target.value);
											setTargets((prev) => ({ ...prev, [pid]: cleaned }));
										}}
									/>
								</div>
							);
						})}
					</div>
					{totalPlannedTargets === 0 && (
						<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-2" role="status">
							{tr('Leaving targets at 0 lets you enter your dashboard now and set annual targets later in Strategic Plan.')}
						</p>
					)}
					<div className="tw-flex tw-gap-2">
						<Button variant="outline" className="tw-shrink-0" onClick={() => goToStep(1)}>
							<Icon name="chevronLeft" /> {tr('Back')}
						</Button>
						<button type="button" className="eemts-auth-submit" onClick={handleNext2}>
							{tr('Confirm Targets & Set Inventory')} <Icon name="chevronRight" className="eemts-icon-xs tw-ms-1" />
						</button>
					</div>
				</div>
			)}

			{step === 3 && (
				<div>
					<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-1">
						<h6 className="tw-font-semibold tw-text-eemts-text tw-m-0">{tr('3. Set Initial Book / Material Inventory')}</h6>
						{selectedPrograms.length > 1 && (
							<Button size="sm" variant="link" className="tw-p-0 tw-no-underline eemts-ui-small" disabled={saving} onClick={applyFirstLanguageToAll}>
								{tr('Apply first language to all')}
							</Button>
						)}
					</div>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-3">
						{hasDualBookProgram
							? tr('Enter your current opening stock of Primary and Secondary books for each selected program.')
							: tr('Enter your current opening book stock for each selected program.')}
					</p>
					<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-3" style={{ maxHeight: 300, overflowY: 'auto' }}>
						{selectedPrograms.map((p) => {
							const pid = Number(p.id);
							const { pName, sName, isSingle } = isSingleBookProgram(p);
							const cur = inventory[pid] ?? { language: 'English (US)', tbQty: '0', abQty: '0' };
							const langId = `${uid}-lang-${pid}`;
							const tbId = `${uid}-tb-${pid}`;
							const abId = `${uid}-ab-${pid}`;

							return (
								<div key={pid} className="eemts-wiz-card tw-bg-eemts-surface tw-border tw-border-eemts-border tw-rounded-eemts-pill tw-p-3">
									<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text tw-mb-2">{String(p.name || '')}</div>
									<div className={`tw-grid tw-grid-cols-1 ${isSingle ? 'sm:tw-grid-cols-2' : 'sm:tw-grid-cols-3'} tw-gap-2`}>
										<div>
											<label htmlFor={langId} className="tw-block tw-text-fs-xs tw-text-eemts-muted-text tw-mb-1">
												{tr('Material Language')}
											</label>
											<select
												id={langId}
												className={controlClass('select', true)}
												disabled={saving}
												value={cur.language}
												onChange={(e) =>
													setInventory((prev) => ({
														...prev,
														[pid]: { ...cur, language: e.target.value },
													}))
												}
											>
												{languages.map((l) => (
													<option key={l} value={l}>
														{l}
													</option>
												))}
											</select>
										</div>
										<div>
											<label htmlFor={tbId} className="tw-block tw-text-fs-xs tw-text-eemts-muted-text tw-mb-1 tw-truncate" title={pName}>
												{pName}
											</label>
											<input
												id={tbId}
												type="text"
												inputMode="numeric"
												pattern="[0-9]*"
												disabled={saving}
												className={`${controlClass('input', true)} eemts-tabular`}
												placeholder="0"
												value={cur.tbQty}
												onChange={(e) =>
													setInventory((prev) => ({
														...prev,
														[pid]: { ...cur, tbQty: sanitizeWholeCount(e.target.value) },
													}))
												}
											/>
										</div>
										{!isSingle && (
											<div>
												<label htmlFor={abId} className="tw-block tw-text-fs-xs tw-text-eemts-muted-text tw-mb-1 tw-truncate" title={sName}>
													{sName}
												</label>
												<input
													id={abId}
													type="text"
													inputMode="numeric"
													pattern="[0-9]*"
													disabled={saving}
													className={`${controlClass('input', true)} eemts-tabular`}
													placeholder="0"
													value={cur.abQty}
													onChange={(e) =>
														setInventory((prev) => ({
															...prev,
															[pid]: { ...cur, abQty: sanitizeWholeCount(e.target.value) },
														}))
													}
												/>
											</div>
										)}
									</div>
								</div>
							);
						})}
					</div>
					<div className="tw-flex tw-gap-2">
						<Button variant="outline" className="tw-shrink-0" disabled={saving} onClick={() => goToStep(2)}>
							<Icon name="chevronLeft" /> {tr('Back')}
						</Button>
						<button type="button" className="eemts-auth-submit" disabled={saving} onClick={() => void handleFinish()}>
							{saving ? tr('Saving Setup...') : tr('Confirm & Enter Dashboard')}{' '}
							{!saving && <Icon name="chevronRight" className="eemts-icon-xs tw-ms-1" />}
						</button>
					</div>
				</div>
			)}

			<button type="button" className="eemts-auth-backlink tw-mt-3" disabled={saving} onClick={onSignOut}>
				<Icon name="chevronLeft" className="eemts-icon-xs tw-me-1" /> {tr('Sign out')}
			</button>
		</div>
	);
}
