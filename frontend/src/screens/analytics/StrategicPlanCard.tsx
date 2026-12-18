/**
 * Annual Strategic Plan live progress tracker (Dashboard full-width card).
 * Migrated from renderStrategicPlanCard() in state.js + portal-shell.php (#eemts-strategic-plan-card).
 */
import { useState } from 'react';
import { canManageStrategicTools } from '../../chrome/chromeHelpers';
import { Icon } from '../../components/Icon';
import { currentLocale, fmt, tr } from '../../i18n';
import { getLegacy } from '../../legacy';
import { Alert } from '../../ui';
import { useLegacyState } from '../../useLegacyState';

export const STRATEGIC_PLAN_COLLAPSE_KEY = 'eemts_dash_collapse_sp';

function readCollapsed(): boolean {
	try {
		return window.localStorage.getItem(STRATEGIC_PLAN_COLLAPSE_KEY) === '1';
	} catch {
		return false;
	}
}

export function StrategicPlanCard() {
	const sp = useLegacyState((s) => s.strategicPlan ?? null);
	const ctx = useLegacyState((s) => s.context ?? null);
	const [collapsed, setCollapsed] = useState<boolean>(() => readCollapsed());

	if (!sp) return null;

	const canManageTools = canManageStrategicTools(ctx);

	const totalCompleted = Number(sp.totalCompleted) || 0;
	const totalTarget = Number(sp.totalTarget) || 0;
	const overallPct = Number(sp.overallPct) || 0;
	const reachedGoal = totalTarget > 0 && overallPct >= 100;
	const missingPrograms = Array.isArray(sp.missingPrograms) ? sp.missingPrograms : [];

	const allProgs = Array.isArray(sp.byProgram) ? sp.byProgram : [];
	const activeProgs = allProgs.filter((p) => Number(p.target) > 0 || Number(p.completed) > 0);
	const showList = activeProgs.length ? activeProgs : allProgs.slice(0, 6);

	const toggleCollapse = () => {
		setCollapsed((c) => {
			const next = !c;
			try {
				window.localStorage.setItem(STRATEGIC_PLAN_COLLAPSE_KEY, next ? '1' : '0');
			} catch {
				/* storage unavailable */
			}
			return next;
		});
	};

	const openStrategicPlanModal = () => {
		if (window.EEMTS_ReactOverlays?.openStrategicPlan()) return;
		document.getElementById('btn-open-strategic-plan')?.click();
	};

	const openManageProgramsModal = () => {
		if (window.EEMTS_ReactOverlays?.openManagePrograms()) return;
		document.getElementById('btn-manage-nation-programs')?.click();
	};

	const openAddBooks = () => {
		if (window.EEMTS_Modals?.openAddBooksModal) {
			const st = window.EEMTS_Legacy?.getState();
			window.EEMTS_Modals.openAddBooksModal(st?.activeProgramId ?? undefined, st?.activeNation);
			return;
		}
		document.getElementById('btn-sp-add-books')?.click();
	};

	return (
		<section className="eemts-card tw-p-6 tw-mb-6 xl:tw-mb-12 tw-flex tw-flex-col tw-justify-between" aria-label={tr('Annual Strategic Plan')}>
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-start tw-gap-2 tw-mb-4">
				<div>
					<h5 className="eemts-card-title tw-mb-0">
						{currentLocale().startsWith('en') ? `${sp.year} ${tr('Strategic Plan')}` : `${tr('Strategic Plan')} ${sp.year}`}
					</h5>
				</div>
				<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap">
					<span className={`eemts-period-chip${reachedGoal ? ' eemts-gold-pill' : ''}`}>
						{`${fmt(totalCompleted)} / ${fmt(totalTarget)} ${tr('Events')} (${overallPct}%)`}
					</span>
					<button
						type="button"
						className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-whitespace-nowrap"
						onClick={openManageProgramsModal}
					>
						<Icon name="layers" className="eemts-icon-xs tw-me-1" /> {tr('Offered Programs')}
					</button>
					{canManageTools && (
						<button
							type="button"
							className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-whitespace-nowrap"
							onClick={openAddBooks}
						>
							<Icon name="bookPlus" className="eemts-icon-xs tw-me-1" /> {tr('Add Books')}
						</button>
					)}
					{canManageTools && (
						<button
							type="button"
							className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary tw-font-semibold tw-whitespace-nowrap"
							onClick={openStrategicPlanModal}
						>
							<Icon name="target" className="eemts-icon-xs tw-me-1" /> {tr('Set / Update Plan')}
						</button>
					)}
					<button
						type="button"
						className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-py-1 tw-px-2"
						aria-expanded={!collapsed}
						aria-label={tr('Collapse or expand Strategic Plan')}
						title={tr('Collapse or expand Strategic Plan')}
						onClick={toggleCollapse}
					>
						<Icon name={collapsed ? 'chevronDown' : 'chevronUp'} className="eemts-icon-xs" />
					</button>
				</div>
			</div>

			{!collapsed && (
				<div data-section="strategic-plan">
					{canManageTools && missingPrograms.length > 0 && (
						<Alert tone="warning" className="tw-mb-4 eemts-ui-small">
							<span className="tw-inline-flex tw-items-center tw-gap-1 tw-align-middle">
								<Icon name="alertTriangle" className="eemts-icon-xs tw-shrink-0" />
								<span>
									<strong>{tr('Action Required (National Director):')}</strong> {tr('Please enter your')} {sp.year} {tr('planned training event targets for')} {missingPrograms.length} {tr('offered program(s):')}{' '}
									<span className="tw-font-medium">
										{missingPrograms.slice(0, 5).join(', ')}
										{missingPrograms.length > 5 ? '…' : ''}
									</span>
									.
								</span>
							</span>
						</Alert>
					)}

					<div
						className="eemts-runway-track tw-mb-6"
						style={{ height: 14 }}
						role="progressbar"
						aria-label={tr('Strategic plan progress')}
						aria-valuenow={Math.min(100, Math.max(0, overallPct))}
						aria-valuemin={0}
						aria-valuemax={100}
					>
						<div className="eemts-runway-fill" style={{ width: `${Math.min(100, Math.max(0, overallPct))}%` }} />
					</div>

					<div className="tw-grid tw-grid-cols-12 tw-gap-4">
						{showList.length > 0 ? (
							showList.map((p) => {
								const pct = Number(p.pct) || 0;
								return (
									<div className="tw-col-span-6 md:tw-col-span-4" key={p.programId || p.programName}>
										<button
											type="button"
											className="eemts-sp-prog tw-w-full tw-text-start"
											title={`${tr('Filter dashboard by')} ${p.programName}`}
											onClick={() => {
												const pid = Number(p.programId) || 0;
												if (pid > 0) {
													getLegacy().actions.drilldown({ kind: 'strategic-plan-prog', programId: pid });
												}
											}}
										>
											<div className="tw-flex tw-justify-between tw-items-center eemts-ui-small">
												<span className="tw-font-semibold tw-text-eemts-text tw-truncate tw-pe-1">{p.programName}</span>
												<span className="tw-font-semibold eemts-text-blue tw-shrink-0">{`${pct}%`}</span>
											</div>
											<div className="eemts-card-sub tw-text-fs-xs">
												{`${fmt(Number(p.completed) || 0)} / ${fmt(Number(p.target) || 0)} ${tr('events')}`}
											</div>
											<div className="eemts-sp-bar-track">
												<div className="eemts-sp-bar-fill" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
											</div>
										</button>
									</div>
								);
							})
						) : (
							<div className="tw-col-span-12">
								<div className="eemts-gov-empty">
									{tr('No annual training event targets configured for this selection yet.')}
								</div>
							</div>
						)}
					</div>
				</div>
			)}
		</section>
	);
}
