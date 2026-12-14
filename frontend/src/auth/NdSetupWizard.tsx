/**
 * National Director 3-Step First-Time Setup Wizard (React, 0 Bootstrap classes).
 * Step 1: Select Offered Training Programs
 * Step 2: Set Current-Year Training Event Targets
 * Step 3: Set Initial Book / Material Inventory -> POST /nation-setup
 */
import { useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { NationBadge } from '../components/NationBadge';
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
	const ui = window.EEMTS_UI as { WORLD_LANGUAGES?: string[]; getLanguages?: () => string[] } | undefined;
	if (typeof ui?.getLanguages === 'function') {
		const list = ui.getLanguages();
		if (Array.isArray(list) && list.length) return list;
	}
	if (Array.isArray(ui?.WORLD_LANGUAGES) && ui.WORLD_LANGUAGES.length) return ui.WORLD_LANGUAGES;
	return DEFAULT_LANGUAGES;
}

export interface NdSetupWizardProps {
	context: Record<string, unknown>;
	programs: Array<Record<string, unknown>>;
	onError: (msg: string) => void;
	onSignOut: () => void;
}

export function NdSetupWizard({ context, programs, onError, onSignOut }: NdSetupWizardProps) {
	const curYear = new Date().getFullYear();
	const ndNations = Array.isArray(context.ndNations) ? (context.ndNations as string[]) : [];
	const nationName = String(context.ndSetupNation || ndNations[0] || '');

	const [step, setStep] = useState<1 | 2 | 3>(1);
	const [selectedIds, setSelectedIds] = useState<number[]>(() => programs.map((p) => Number(p.id)));
	const [targets, setTargets] = useState<Record<number, number>>({});
	const [inventory, setInventory] = useState<Record<number, { language: string; tbQty: number; abQty: number }>>({});
	const [saving, setSaving] = useState(false);

	const languages = useMemo(() => getAvailableLanguages(), []);
	const selectedPrograms = useMemo(
		() => programs.filter((p) => selectedIds.includes(Number(p.id))),
		[programs, selectedIds],
	);

	const allSelected = programs.length > 0 && selectedIds.length === programs.length;

	const toggleProgram = (pid: number) => {
		setSelectedIds((prev) => (prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]));
	};

	const toggleAll = () => {
		if (allSelected) setSelectedIds([]);
		else setSelectedIds(programs.map((p) => Number(p.id)));
	};

	const handleNext1 = () => {
		onError('');
		if (!selectedIds.length) {
			onError('Please select at least one training program offered in your nation.');
			return;
		}
		setStep(2);
	};

	const handleNext2 = () => {
		onError('');
		setStep(3);
	};

	const handleFinish = async () => {
		onError('');
		setSaving(true);
		const targetPayload: Record<string, number> = {};
		const invPayload: Record<string, { language: string; tbQty: number; abQty: number }> = {};
		for (const p of selectedPrograms) {
			const pid = Number(p.id);
			targetPayload[String(pid)] = Math.max(0, Number(targets[pid] ?? 0));
			const inv = inventory[pid];
			invPayload[String(pid)] = {
				language: inv?.language || 'English (US)',
				tbQty: Math.max(0, Number(inv?.tbQty ?? 0)),
				abQty: Math.max(0, Number(inv?.abQty ?? 0)),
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
			getLegacy().auth?.completeNationSetup(res);
		} catch (err) {
			onError(err instanceof Error ? err.message : 'Failed to save national setup.');
		} finally {
			setSaving(false);
		}
	};

	return (
		<div>
			<div className="tw-flex tw-justify-between tw-items-center tw-mb-2">
				<span className="eemts-soft-badge">
					{nationName ? <NationBadge nation={nationName} /> : 'Nation Setup'}
				</span>
				<span className="eemts-ui-small tw-font-semibold tw-text-eemts-muted">Step {step} of 3</span>
			</div>

			<div className="tw-flex tw-gap-1 tw-mb-3" aria-hidden="true">
				{[1, 2, 3].map((n) => (
					<div key={n} className={`eemts-wiz-seg${n <= step ? ' is-active' : ''}`} />
				))}
			</div>

			{step === 1 && (
				<div>
					<div className="tw-flex tw-justify-between tw-items-center tw-gap-2 tw-mb-1">
						<h6 className="tw-font-bold tw-text-eemts-text tw-m-0">1. Select Training Programs Offered</h6>
						<Button size="sm" variant="link" className="tw-p-0 tw-no-underline eemts-ui-small" onClick={toggleAll}>
							{allSelected ? 'Deselect All' : 'Select All'}
						</Button>
					</div>
					<p className="eemts-ui-small tw-text-eemts-muted tw-mb-2">
						Choose all Evangelism Explosion programs actively offered in your nation (
						<span className="tw-font-semibold tw-text-eemts-text">
							{selectedIds.length} of {programs.length} selected
						</span>
						).
					</p>
					<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-3" style={{ maxHeight: 280, overflowY: 'auto' }}>
						{programs.map((p) => {
							const pid = Number(p.id);
							const checked = selectedIds.includes(pid);
							return (
								<label
									key={pid}
									className="tw-flex tw-items-center tw-justify-between tw-bg-eemts-surface tw-border tw-border-eemts-border tw-rounded-eemts-pill tw-px-3 tw-py-2 tw-m-0 tw-cursor-pointer"
								>
									<div className="tw-flex tw-items-center tw-gap-2">
										<input
											type="checkbox"
											className="eemts-ui-check tw-mt-0"
											checked={checked}
											onChange={() => toggleProgram(pid)}
										/>
										<div>
											<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{String(p.name || '')}</div>
											<div className="tw-text-eemts-muted tw-text-[0.72rem]">{String(p.category || '').toUpperCase()}</div>
										</div>
									</div>
									{Boolean(p.code_prefix) && (
										<span className="eemts-soft-badge">{String(p.code_prefix)}</span>
									)}
								</label>
							);
						})}
					</div>
					<button type="button" className="eemts-auth-submit" onClick={handleNext1}>
						Confirm Programs &amp; Set Targets <Icon name="chevronRight" className="eemts-icon-xs tw-ms-1" />
					</button>
				</div>
			)}

			{step === 2 && (
				<div>
					<h6 className="tw-font-bold tw-text-eemts-text tw-mb-1">2. Set {curYear} Training Event Targets</h6>
					<p className="eemts-ui-small tw-text-eemts-muted tw-mb-3">
						Enter the planned number of training workshops/events for each selected program this year.
					</p>
					<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-3" style={{ maxHeight: 280, overflowY: 'auto' }}>
						{selectedPrograms.map((p) => {
							const pid = Number(p.id);
							return (
								<div
									key={pid}
									className="tw-flex tw-justify-between tw-items-center tw-bg-eemts-surface tw-border tw-border-eemts-border tw-rounded-eemts-pill tw-px-3 tw-py-2 tw-gap-2"
								>
									<div>
										<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{String(p.name || '')}</div>
										<div className="tw-text-eemts-muted tw-text-[0.72rem]">{String(p.category || '').toUpperCase()}</div>
									</div>
									<input
										type="number"
										className={controlClass('input', true)}
										style={{ width: 92 }}
										min={0}
										aria-label={`${String(p.name || 'Program')} annual target`}
										value={targets[pid] ?? 0}
										onChange={(e) => setTargets((prev) => ({ ...prev, [pid]: Math.max(0, Number(e.target.value || 0)) }))}
									/>
								</div>
							);
						})}
					</div>
					<div className="tw-flex tw-gap-2">
						<Button variant="outline" className="tw-shrink-0" onClick={() => { onError(''); setStep(1); }}>
							<Icon name="chevronLeft" /> Back
						</Button>
						<button type="button" className="eemts-auth-submit" onClick={handleNext2}>
							Confirm Targets &amp; Set Inventory <Icon name="chevronRight" className="eemts-icon-xs tw-ms-1" />
						</button>
					</div>
				</div>
			)}

			{step === 3 && (
				<div>
					<h6 className="tw-font-bold tw-text-eemts-text tw-mb-1">3. Set Initial Book / Material Inventory</h6>
					<p className="eemts-ui-small tw-text-eemts-muted tw-mb-3">
						Enter your current opening stock of Primary and Secondary books for each selected program.
					</p>
					<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-3" style={{ maxHeight: 300, overflowY: 'auto' }}>
						{selectedPrograms.map((p) => {
							const pid = Number(p.id);
							const cfg = (p.data_collection_config ?? {}) as Record<string, unknown>;
							const pName = String(cfg.primary_material_name || "Teacher's Book (TB)");
							const sName = String(cfg.secondary_material_name || '');
							const isSingle = Boolean(cfg.single_book_only || Number(cfg.secondary_per_trainee ?? 1) <= 0 || !sName);
							const cur = inventory[pid] ?? { language: 'English (US)', tbQty: 0, abQty: 0 };

							return (
								<div key={pid} className="tw-bg-eemts-surface tw-border tw-border-eemts-border tw-rounded-eemts-pill tw-p-3">
									<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text tw-mb-2">{String(p.name || '')}</div>
									<div className={`tw-grid tw-grid-cols-1 ${isSingle ? 'sm:tw-grid-cols-2' : 'sm:tw-grid-cols-3'} tw-gap-2`}>
										<div>
											<label className="tw-block tw-text-[0.72rem] tw-text-eemts-muted tw-mb-1">Material Language</label>
											<select
												className={controlClass('select', true)}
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
											<label className="tw-block tw-text-[0.72rem] tw-text-eemts-muted tw-mb-1 tw-truncate" title={pName}>
												{pName}
											</label>
											<input
												type="number"
												className={controlClass('input', true)}
												min={0}
												value={cur.tbQty}
												onChange={(e) =>
													setInventory((prev) => ({
														...prev,
														[pid]: { ...cur, tbQty: Math.max(0, Number(e.target.value || 0)) },
													}))
												}
											/>
										</div>
										{!isSingle && (
											<div>
												<label className="tw-block tw-text-[0.72rem] tw-text-eemts-muted tw-mb-1 tw-truncate" title={sName}>
													{sName}
												</label>
												<input
													type="number"
													className={controlClass('input', true)}
													min={0}
													value={cur.abQty}
													onChange={(e) =>
														setInventory((prev) => ({
															...prev,
															[pid]: { ...cur, abQty: Math.max(0, Number(e.target.value || 0)) },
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
						<Button variant="outline" className="tw-shrink-0" onClick={() => { onError(''); setStep(2); }}>
							<Icon name="chevronLeft" /> Back
						</Button>
						<button type="button" className="eemts-auth-submit" disabled={saving} onClick={handleFinish}>
							{saving ? 'Saving Setup...' : 'Confirm & Enter Dashboard'}{' '}
							{!saving && <Icon name="chevronRight" className="eemts-icon-xs tw-ms-1" />}
						</button>
					</div>
				</div>
			)}

			<button type="button" className="eemts-auth-backlink tw-mt-3" onClick={onSignOut}>
				<Icon name="chevronLeft" className="eemts-icon-xs tw-me-1" /> Sign out
			</button>
		</div>
	);
}
