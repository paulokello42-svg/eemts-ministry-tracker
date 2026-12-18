/**
 * National Stock card (Stock Balances + Restocks & Book Intake Ledger + HFK Approvals modal),
 * migrated from #eemts-nation-stock-anchor (portal-shell.php), renderInventory()/renderRestocks()
 * (state.js) and populateHfkApprovalsModal() (governance-hub.js).
 *
 * Uses zero Bootstrap classes (src/ui/ primitives + tw-* brand utilities).
 */
import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { NationBadge } from '../../components/NationBadge';
import { getGovernanceHub, type GovernanceScope } from '../../governance';
import { fmt as fmtNum, tr, useLocaleVersion } from '../../i18n';
import { apiPost, getLegacy } from '../../legacy';
import { toastError } from '../../records/RecordTable';
import { Button, Modal } from '../../ui';
import { useLegacyState } from '../../useLegacyState';
import { safeColor } from './model';

interface StockBalanceView {
	programId: number;
	programName: string;
	brandColor: string;
	isSingleBook: boolean;
	isHfk: boolean;
	primaryName: string;
	secondaryName: string;
	initPrimary: number;
	currPrimary: number;
	initSecondary: number;
	currSecondary: number;
	lowPrimary: boolean;
	lowSecondary: boolean;
	isLow: boolean;
	dispPct: number;
	runwayDays: number;
	runwayPct: number;
}

const fmt = (v: unknown): string => fmtNum(Number(v || 0));
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

function buildBalances(
	rawRows: Array<Record<string, unknown>>,
	programs: Array<Record<string, unknown>>,
	allPrograms: Array<Record<string, unknown>>,
	effProgId: number,
): StockBalanceView[] {
	const targetRows = effProgId
		? rawRows.filter((r) => Number(r.programId) === effProgId)
		: rawRows.filter((r) => Number(r.initPrimary || 0) > 0 || Number(r.initSecondary || 0) > 0 || Number(r.currPrimary || 0) !== 0 || Number(r.currSecondary || 0) !== 0);

	return targetRows.map((item) => {
		const pid = Number(item.programId || 0);
		const progObj = programs.find((p) => Number(p.id) === pid) ?? allPrograms.find((p) => Number(p.id) === pid) ?? {};
		const pCfg = (progObj.data_collection_config && typeof progObj.data_collection_config === 'object' ? progObj.data_collection_config : {}) as Record<string, unknown>;
		const brandColor = safeColor(str(pCfg.brand_primary), '#003595');
		const secondaryName = str(item.secondaryMaterialName);
		const isSingleBook = Boolean(pCfg.single_book_only || Number(pCfg.secondary_per_trainee ?? 1) <= 0 || !secondaryName);
		const initPrimary = Number(item.initPrimary || 0);
		const currPrimary = Number(item.currPrimary || 0);
		const initSecondary = Number(item.initSecondary || 0);
		const currSecondary = Number(item.currSecondary || 0);
		const lowPrimary = initPrimary > 0 && currPrimary < initPrimary * 0.15;
		const lowSecondary = !isSingleBook && initSecondary > 0 && currSecondary < initSecondary * 0.15;
		const isLow = lowPrimary || lowSecondary;
		const totalInit = initPrimary + (isSingleBook ? 0 : initSecondary);
		const totalCurr = Math.max(0, currPrimary) + (isSingleBook ? 0 : Math.max(0, currSecondary));
		const dispPct = totalInit > 0 ? Math.min(100, Math.max(0, Math.round(((totalInit - totalCurr) / totalInit) * 100))) : 0;
		const runwayDays = totalInit > 0 ? Math.min(90, Math.round((totalCurr / Math.max(1, totalInit)) * 90)) : totalCurr > 0 ? 60 : 0;
		const runwayPct = Math.min(100, Math.max(6, Math.round((runwayDays / 60) * 100)));
		const programName = str(item.programName);
		const isHfk = str(progObj.code_prefix).toUpperCase() === 'HFK' || programName.toLowerCase().includes('hope for kids');

		return {
			programId: pid,
			programName,
			brandColor,
			isSingleBook,
			isHfk,
			primaryName: str(item.primaryMaterialName) || 'Primary Book',
			secondaryName: secondaryName || 'Secondary Book',
			initPrimary,
			currPrimary,
			initSecondary,
			currSecondary,
			lowPrimary,
			lowSecondary,
			isLow,
			dispPct,
			runwayDays,
			runwayPct,
		};
	});
}

function findCurrentBalanceForRestock(row: Record<string, unknown>, balances: StockBalanceView[]): number | null {
	const pid = Number(row.program_id || 0);
	const mat = str(row.material_type).toLowerCase();
	const match = balances.find((b) => (pid > 0 ? b.programId === pid : b.isHfk));
	if (!match) return null;
	const isPrimary = mat.includes('teacher') || mat.startsWith('tb') || match.isSingleBook;
	return isPrimary ? match.currPrimary : match.currSecondary;
}

export function StockSection({ scope }: { scope: GovernanceScope }) {
	useLocaleVersion();
	const ctx = useLegacyState((s) => (s.context ?? {}) as Record<string, unknown>);
	const inventoryByProg = useLegacyState((s) => (Array.isArray(s.inventory?.byProgram) ? s.inventory!.byProgram! : EMPTY_ROWS));
	const restocks = useLegacyState((s) => (Array.isArray(s.restocks) ? s.restocks : EMPTY_ROWS));
	const programs = useLegacyState((s) => (Array.isArray(s.programs) ? s.programs : EMPTY_ROWS));
	const allPrograms = useLegacyState((s) => (Array.isArray(s.allPrograms) ? s.allPrograms! : EMPTY_ROWS));
	const activeProgramId = useLegacyState((s) => Number(s.activeProgramId || 0));
	const govProgId = useLegacyState(() => Number(getGovernanceHub()?.getSelectedProgramId() || 0));

	const [refreshing, setRefreshing] = useState(false);
	const [busyCode, setBusyCode] = useState<string | null>(null);
	const [detailBalance, setDetailBalance] = useState<StockBalanceView | null>(null);
	const [approvalsOpen, setApprovalsOpen] = useState(false);

	if (!scope.showStock && scope.scopeType !== 'nation') return null;

	const isAdmin = Boolean(ctx.isAdmin);
	const canBooks = Boolean(ctx.canRequestBooks || isAdmin);
	const canHfk = Boolean(ctx.canRequestHfkRestock || isAdmin);
	const isContHfkMgr = Boolean(ctx.isContinentalHfkManager);
	const ndNations = Array.isArray(ctx.ndNations) ? (ctx.ndNations as string[]) : [];
	const nation = scope.scopeType === 'nation' ? scope.scopeKey : '';
	const effProgId = govProgId || activeProgramId;

	const balances = buildBalances(inventoryByProg, programs, allPrograms, effProgId);
	const pendingHfk = restocks.filter((r) => {
		const code = str(r.req_code);
		const st = str(r.status);
		return !code.startsWith('BOOK-') && st !== 'Completed' && st !== 'Denied';
	});

	const handleRefresh = async () => {
		setRefreshing(true);
		try {
			await getLegacy().refreshWorkspace();
		} finally {
			setRefreshing(false);
		}
	};

	const processRequest = async (reqCode: string, action: string) => {
		const label = action === 'ND Approve' ? tr('Approve & Forward to Continental Hope for Kids Project Manager') : tr(action);
		const confirm = window.EEMTS_UI?.confirmDialog;
		if (confirm && !(await confirm(tr('Confirm Logistics Action'), tr('Proceed with "{action}" for {code}?').replace('{action}', label).replace('{code}', reqCode), tr('Confirm'), action === 'Denied'))) return;
		setBusyCode(reqCode);
		try {
			const res = await apiPost<{ message?: string }>('/inventory/restock/process', { reqCode, action, trackingInfo: '' });
			window.EEMTS_UI?.toast(res?.message || tr('Updated {code}.').replace('{code}', reqCode), 'success');
			await getLegacy().refreshWorkspace();
		} catch (err) {
			toastError(err, tr('Action failed.'));
		} finally {
			setBusyCode(null);
		}
	};

	const openBalance = (b: StockBalanceView) => {
		if (b.isLow && window.EEMTS_Modals) {
			if (b.isHfk && typeof window.EEMTS_Modals.openRestockModal === 'function') {
				window.EEMTS_Modals.openRestockModal(b.programId, nation);
				return;
			}
			if (typeof window.EEMTS_Modals.openAddBooksModal === 'function') {
				window.EEMTS_Modals.openAddBooksModal(b.programId, nation);
				return;
			}
		}
		setDetailBalance(b);
	};

	const totalBooksOnHand = balances.reduce((acc, b) => acc + Math.max(0, b.currPrimary) + (b.isSingleBook ? 0 : Math.max(0, b.currSecondary)), 0);
	const lowStockCount = balances.filter((b) => b.isLow).length;
	const pendingReqCount = restocks.filter((r) => str(r.status).startsWith('Pending')).length;

	return (
		<section className="eemts-card tw-p-6 tw-mb-6" aria-label={tr('Material Inventory')}>
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-start tw-gap-3 tw-mb-4">
				<div>
					<h5 className="eemts-card-title tw-mb-1">{tr('Material Inventory')}</h5>
					<div className="eemts-card-sub">{tr('National stock balances, 60-day runway, and material restock requests')}</div>
				</div>
				<div className="tw-flex tw-gap-2 tw-flex-wrap">
					{scope.canApproveHfk ? (
						<Button size="sm" variant="outline" onClick={() => setApprovalsOpen(true)}>
							<Icon name="check" className="eemts-icon-xs tw-me-1" />
							{tr('Hope for Kids Restock')}{pendingHfk.length > 0 ? ` (${fmt(pendingHfk.length)})` : ''}
						</Button>
					) : null}
					<Button size="sm" variant="outline" disabled={refreshing} onClick={() => void handleRefresh()}>
						<Icon name="refresh" className="eemts-icon-xs tw-me-1" />
						{refreshing ? tr('Refreshing...') : tr('Refresh')}
					</Button>
					{canBooks ? (
						<Button size="sm" variant="outline" onClick={() => window.EEMTS_Modals?.openAddBooksModal?.(effProgId, nation)}>
							<Icon name="bookOpenCheck" className="eemts-icon-xs tw-me-1" />
							{tr('Add Books to Stock')}
						</Button>
					) : null}
					{canHfk ? (
						<Button size="sm" variant="primary" onClick={() => window.EEMTS_Modals?.openRestockModal?.(effProgId, nation)}>
							<Icon name="plus" className="eemts-icon-xs tw-me-1" />
							{tr('Request HFK Restock')}
						</Button>
					) : null}
				</div>
			</div>

			<div className="tw-grid tw-grid-cols-12 tw-gap-3 tw-mb-6">
				<div className="tw-col-span-6 md:tw-col-span-3">
					<div className="eemts-mini-kpi">
						<div className="eemts-mini-kpi-val eemts-tabular">{fmt(balances.length)}</div>
						<div className="eemts-mini-kpi-lbl">{tr('Programs Tracked')}</div>
					</div>
				</div>
				<div className="tw-col-span-6 md:tw-col-span-3">
					<div className="eemts-mini-kpi">
						<div className="eemts-mini-kpi-val eemts-tabular">{fmt(totalBooksOnHand)}</div>
						<div className="eemts-mini-kpi-lbl">{tr('Materials On Hand')}</div>
					</div>
				</div>
				<div className="tw-col-span-6 md:tw-col-span-3">
					<div className="eemts-mini-kpi">
						<div className={`eemts-mini-kpi-val eemts-tabular${lowStockCount > 0 ? ' eemts-rx-danger-text' : ''}`}>{fmt(lowStockCount)}</div>
						<div className="eemts-mini-kpi-lbl">{tr('Low Stock Alerts')}</div>
					</div>
				</div>
				<div className="tw-col-span-6 md:tw-col-span-3">
					<div className="eemts-mini-kpi">
						<div className="eemts-mini-kpi-val eemts-tabular">{fmt(pendingReqCount)}</div>
						<div className="eemts-mini-kpi-lbl">{tr('Pending Restocks')}</div>
					</div>
				</div>
			</div>

			<div className="eemts-ui-table-wrap tw-mb-6">
				<table className="eemts-ui-table eemts-airy-table tw-align-middle tw-mb-0">
					<thead>
						<tr>
							<th>{tr('Training Program')}</th>
							<th>{tr('Primary Material (Initial / Current)')}</th>
							<th>{tr('Secondary Material (Initial / Current)')}</th>
							<th>{tr('Dispensed')}</th>
							<th>{tr('Status')}</th>
						</tr>
					</thead>
					<tbody>
						{balances.length ? (
							balances.map((b) => (
								<tr key={b.programId} className="eemts-stock-bal-row" style={{ cursor: 'pointer' }} onClick={() => openBalance(b)}>
									<td>
										<button
											type="button"
											className="eemts-rx-row-trigger tw-inline-flex tw-items-center tw-gap-2"
											onClick={(e) => {
												e.stopPropagation();
												openBalance(b);
											}}
										>
											<span style={{ width: 8, height: 8, borderRadius: '50%', background: b.brandColor, display: 'inline-block', flex: '0 0 auto' }} />
											<span className="tw-font-semibold tw-text-eemts-text">{tr(b.programName)}</span>
										</button>
									</td>
									<td>
										<div className="tw-font-semibold tw-text-eemts-text eemts-ui-small">{tr(b.primaryName)}</div>
										<div className="eemts-card-sub eemts-tabular">
											{tr('Initial')}: <strong>{fmt(b.initPrimary)}</strong> · {tr('Current')}:{' '}
											<strong className={b.lowPrimary ? 'eemts-rx-danger-text' : 'eemts-text-blue'}>{fmt(b.currPrimary)}</strong>
										</div>
									</td>
									<td>
										{b.isSingleBook ? (
											<span className="eemts-soft-badge">{tr('Single-Book Program')}</span>
										) : (
											<>
												<div className="tw-font-semibold tw-text-eemts-text eemts-ui-small">{tr(b.secondaryName)}</div>
												<div className="eemts-card-sub eemts-tabular">
													{tr('Initial')}: <strong>{fmt(b.initSecondary)}</strong> · {tr('Current')}:{' '}
													<strong className={b.lowSecondary ? 'eemts-rx-danger-text' : 'eemts-text-blue'}>{fmt(b.currSecondary)}</strong>
												</div>
											</>
										)}
									</td>
									<td className="eemts-tabular">
										<div className="eemts-ui-small tw-font-semibold tw-text-eemts-text tw-mb-1">{`${b.dispPct}% ${tr('dispensed')}`}</div>
										<div className="eemts-sp-bar-track" style={{ maxWidth: 110 }}>
											<div className="eemts-sp-bar-fill" style={{ width: `${b.dispPct}%`, background: b.isLow ? '#c22026' : b.brandColor }} />
										</div>
									</td>
									<td>
										{b.isLow ? <span className="eemts-badge-red">{tr('Low Stock')}</span> : <span className="eemts-badge-green-soft">{tr('Healthy')}</span>}
										<div className="tw-mt-2">
											<div className="tw-flex tw-justify-between tw-text-eemts-muted-text tw-text-fs-xs">
												<span>{tr('60d Runway')}</span>
												<span className="eemts-tabular tw-font-semibold">{b.runwayDays >= 60 ? '60d+' : `${b.runwayDays}d`}</span>
											</div>
											<div className="eemts-runway-mini-track tw-mt-1">
												<div className={`eemts-runway-mini-fill${b.isLow ? ' is-warn' : ''}`} style={{ width: `${b.runwayPct}%` }} />
											</div>
										</div>
									</td>
								</tr>
							))
						) : (
							<tr>
								<td colSpan={5} className="tw-text-center tw-text-eemts-muted-text tw-py-6">
									{tr('No material stock balances recorded yet.')}
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			<div className="eemts-ui-table-wrap">
				<table className="eemts-ui-table eemts-airy-table tw-align-middle tw-mb-0">
					<thead>
						<tr>
							<th>{tr('Code & Type')}</th>
							<th>{tr('Nation')}</th>
							<th>{tr('Program')}</th>
							<th>{tr('Material & Language')}</th>
							<th>{tr('Qty')}</th>
							<th>{tr('Approval Stage')}</th>
							<th>{tr('Next-Steps Guidance')}</th>
							<th>{tr('Actions')}</th>
						</tr>
					</thead>
					<tbody>
						{restocks.length ? (
							restocks.map((r, i) => {
								const code = str(r.req_code);
								const rowNation = str(r.nation_name);
								const status = str(r.status);
								const isBookReq = code.startsWith('BOOK-');
								const isNdForThis = isAdmin || ndNations.includes(rowNation);
								const isBusy = busyCode === code;
								const guidanceText = str(r.tracking_info);
								const notesText = str(r.notes);

								return (
									<tr key={code || `rs-${i}`}>
										<td>
											<div className="tw-font-semibold eemts-tabular">{code}</div>
											{isBookReq ? (
												<span className="eemts-badge-green-soft">{tr('Local Book Intake')}</span>
											) : (
												<span className="eemts-delta-pill eemts-delta-blue">{tr('HFK External Restock')}</span>
											)}
										</td>
										<td>
											<NationBadge nation={rowNation} />
										</td>
										<td>{tr(str(r.program_name))}</td>
										<td>{`${tr(str(r.material_type))} (${str(r.language)})`}</td>
										<td className="tw-font-semibold eemts-tabular">{fmt(r.quantity)}</td>
										<td>
											<span className="eemts-soft-badge">{tr(status)}</span>
										</td>
										<td className="eemts-ui-small" style={{ maxWidth: 260 }}>
											{guidanceText || (notesText ? <span className="tw-text-eemts-muted-text">{notesText}</span> : '—')}
										</td>
										<td className="tw-whitespace-nowrap">
											{isBookReq && isNdForThis && status === 'Pending Review' ? (
												<div className="tw-inline-flex tw-gap-1">
													<Button size="sm" variant="green" disabled={isBusy} onClick={() => void processRequest(code, 'Completed')}>
														{tr('Approve & Add Books')}
													</Button>
													<Button size="sm" variant="danger-outline" disabled={isBusy} onClick={() => void processRequest(code, 'Denied')}>
														{tr('Deny')}
													</Button>
												</div>
											) : !isBookReq && status === 'Pending ND Approval' ? (
												isNdForThis ? (
													<div className="tw-inline-flex tw-gap-1">
														<Button size="sm" variant="primary" disabled={isBusy} onClick={() => void processRequest(code, 'ND Approve')}>
															{tr('Approve & Forward to HFK Mgr')}
														</Button>
														<Button size="sm" variant="danger-outline" disabled={isBusy} onClick={() => void processRequest(code, 'Denied')}>
															{tr('Deny')}
														</Button>
													</div>
												) : (
													<span className="eemts-ui-small tw-text-eemts-muted-text">{tr('Awaiting National Director')}</span>
												)
											) : !isBookReq && status !== 'Completed' && status !== 'Denied' && (isAdmin || isContHfkMgr) ? (
												<Button size="sm" variant="primary" disabled={isBusy} onClick={() => window.EEMTS_Modals?.openHfkGuidanceModal?.(r)}>
													{tr('Approve & Issue Guidance')}
												</Button>
											) : (
												<span className="tw-text-eemts-muted-text eemts-ui-small">—</span>
											)}
										</td>
									</tr>
								);
							})
						) : (
							<tr>
								<td colSpan={8} className="tw-text-center tw-text-eemts-muted-text tw-py-4">
									{tr('No book additions or Hope for Kids restock requests found.')}
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			<Modal open={detailBalance !== null} onClose={() => setDetailBalance(null)} eyebrow={tr('NATIONAL STOCK BALANCE')} title={detailBalance ? tr(detailBalance.programName) : ''}>
				{detailBalance ? (
					<div className="eemts-gov-record-grid">
						<div className="eemts-gov-record-row">
							<span className="eemts-gov-record-lbl">{`${tr(detailBalance.primaryName)} (${tr('Initial')})`}</span>
							<span className="eemts-gov-record-val eemts-tabular">{fmt(detailBalance.initPrimary)}</span>
						</div>
						<div className="eemts-gov-record-row">
							<span className="eemts-gov-record-lbl">{`${tr(detailBalance.primaryName)} (${tr('Current')})`}</span>
							<span className="eemts-gov-record-val eemts-tabular">{fmt(detailBalance.currPrimary)}</span>
						</div>
						{!detailBalance.isSingleBook ? (
							<>
								<div className="eemts-gov-record-row">
									<span className="eemts-gov-record-lbl">{`${tr(detailBalance.secondaryName)} (${tr('Initial')})`}</span>
									<span className="eemts-gov-record-val eemts-tabular">{fmt(detailBalance.initSecondary)}</span>
								</div>
								<div className="eemts-gov-record-row">
									<span className="eemts-gov-record-lbl">{`${tr(detailBalance.secondaryName)} (${tr('Current')})`}</span>
									<span className="eemts-gov-record-val eemts-tabular">{fmt(detailBalance.currSecondary)}</span>
								</div>
							</>
						) : null}
						<div className="eemts-gov-record-row">
							<span className="eemts-gov-record-lbl">{tr('Utilization')}</span>
							<span className="eemts-gov-record-val eemts-tabular">{`${detailBalance.dispPct}% ${tr('dispensed')}`}</span>
						</div>
					</div>
				) : null}
			</Modal>

			<Modal open={approvalsOpen} onClose={() => setApprovalsOpen(false)} size="lg" eyebrow={tr('HOPE FOR KIDS LOGISTICS')} title={tr('Hope for Kids Restock Approvals')}>
				{pendingHfk.length ? (
					<div className="tw-flex tw-flex-col tw-gap-3">
						{pendingHfk.map((r, i) => {
							const code = str(r.req_code);
							const rowNation = str(r.nation_name);
							const status = str(r.status);
							const qty = Number(r.quantity || 0);
							const curBal = findCurrentBalanceForRestock(r, balances);
							const isNdForThis = isAdmin || ndNations.includes(rowNation);
							const isBusy = busyCode === code;
							return (
								<div key={code || `hfk-${i}`} className="eemts-rx-delta-card">
									<div className="tw-flex tw-justify-between tw-items-center tw-gap-2 tw-mb-1">
										<strong className="eemts-tabular">{`${code}${r.program_name ? ` · ${str(r.program_name)}` : ''}`}</strong>
										<span className="eemts-soft-badge">{tr(status)}</span>
									</div>
									<div className="eemts-card-sub tw-mb-2">
										{`${tr(str(r.material_type))} (${str(r.language)}) · ${tr('Qty')}: ${fmt(qty)}`}
									</div>
									{curBal !== null && qty > 0 ? (
										<dl className="eemts-rx-delta-row tw-mb-3">
											<div>
												<dt>{tr('Current Balance')}</dt>
												<dd className="eemts-tabular">{fmt(curBal)}</dd>
											</div>
											<span className="eemts-rx-delta-arrow" aria-hidden="true">→</span>
											<div>
												<dt>{tr('Requested')}</dt>
												<dd className="eemts-tabular eemts-text-green">{`+${fmt(qty)}`}</dd>
											</div>
											<span className="eemts-rx-delta-arrow" aria-hidden="true">→</span>
											<div>
												<dt>{tr('Projected')}</dt>
												<dd className="eemts-tabular is-total">{fmt(curBal + qty)}</dd>
											</div>
										</dl>
									) : null}
									<div className="tw-flex tw-flex-wrap tw-gap-2">
										{status === 'Pending ND Approval' && isNdForThis ? (
											<>
												<Button size="sm" variant="primary" disabled={isBusy} onClick={() => void processRequest(code, 'ND Approve')}>
													{tr('Approve & Forward to HFK Mgr')}
												</Button>
												<Button size="sm" variant="danger-outline" disabled={isBusy} onClick={() => void processRequest(code, 'Denied')}>
													{tr('Deny')}
												</Button>
											</>
										) : isAdmin || isContHfkMgr ? (
											<Button
												size="sm"
												variant="primary"
												disabled={isBusy}
												onClick={() => {
													setApprovalsOpen(false);
													window.EEMTS_Modals?.openHfkGuidanceModal?.(r);
												}}
											>
												{tr('Approve & Issue Guidance')}
											</Button>
										) : null}
									</div>
								</div>
							);
						})}
					</div>
				) : (
					<div className="eemts-gov-empty">{tr('No pending Hope for Kids restock requests right now.')}</div>
				)}
			</Modal>
		</section>
	);
}

const EMPTY_ROWS: Array<Record<string, unknown>> = [];
