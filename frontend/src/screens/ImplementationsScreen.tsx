/**
 * Implementations tab (#pane-implementations), migrated from renderTables() / bindRowEvents() in state.js.
 * Same structure as WorkshopsScreen; shared pieces live in ../records/.
 */
import { useDeferredValue } from 'react';
import { NationBadge } from '../components/NationBadge';
import { KpiSkeletonStrip, TableSkeleton } from '../components/Skeleton';
import { fmt, tr } from '../i18n';
import { getLegacy } from '../legacy';
import { num, paginate, rowPermissions, todayIso, type RecordContext } from '../records/model';
import {
	ActionsCell,
	AlertPills,
	EmptyRow,
	KpiStrip,
	Pagination,
	RecordToolbar,
	StatusCell,
	StoriesCell,
	VerificationCell,
	inspectableRow,
	useRecordList,
	type RecordListState,
} from '../records/RecordTable';
import { LoadErrorAlert } from '../components/LoadErrorAlert';
import { useLegacyState } from '../useLegacyState';
import {
	HIDDEN_COLS_KEY,
	STATUS_OPTIONS,
	TOGGLE_COLUMNS,
	TOTAL_COLUMNS,
	activeCount,
	filterImplementations,
	materialsIssued,
	rowClass,
	summarize,
	type Implementation,
	type ImplementationAlert,
} from './implementations/model';

const statusBadgeClass = (s: string) =>
	s === 'Graduated' ? 'eemts-badge-green-soft' : s === 'Halted' ? 'eemts-badge-red' : s === 'Currently Ongoing' ? 'eemts-badge-blue' : 'eemts-soft-badge';

function ImplementationRow({ i, ctx, show, isHfk, today }: { i: Implementation; ctx: RecordContext | null; show: (col: string) => boolean; isHfk: boolean; today: string }) {
	const perms = rowPermissions(i, ctx);
	const count = activeCount(i);
	const coordSub = [i.coordPhone, i.coordEmail].filter(Boolean).join(' · ');

	return (
		<tr {...inspectableRow('implementation', i.code, rowClass(i, today))}>
			<td className="tw-font-bold eemts-text-blue tw-whitespace-nowrap">
				<button
					type="button"
					className="eemts-rx-row-trigger tw-font-bold eemts-text-blue"
					aria-label={`Inspect implementation ${i.code}`}
					onClick={() => getLegacy().actions.inspectRecord('implementation', i.code)}
				>
					{i.code}
				</button>
			</td>
			{show('col-program') && <td className="col-program">{tr(i.programName)}</td>}
			<td className="col-nation tw-whitespace-nowrap">
				<NationBadge nation={i.nation} />
			</td>
			{show('col-semester') && <td className="col-semester eemts-tabular eemts-ui-small">{`Sem ${i.semester || '1'}`}</td>}
			{show('col-dates') && (
				<td className="eemts-ui-small col-dates eemts-tabular tw-whitespace-nowrap">
					{i.startDate || '—'}
					<br />
					<span className="tw-text-eemts-muted">{i.distDate || ''}</span>
				</td>
			)}
			<td>
				<div className="tw-font-semibold tw-text-eemts-text">{tr(i.church || '—')}</div>
				<div className="eemts-ui-small tw-text-eemts-muted">{tr(i.location || '—')}</div>
			</td>
			{show('col-coordinator') && (
				<td className="col-coordinator">
					{i.coordName || coordSub ? (
						<>
							<div className="eemts-ui-small tw-font-semibold tw-text-eemts-text">{i.coordName || 'Coordinator'}</div>
							{coordSub && (
								<div className="tw-text-eemts-muted" style={{ fontSize: '0.72rem' }}>
									{coordSub}
								</div>
							)}
						</>
					) : (
						<span className="tw-text-eemts-muted eemts-ui-small">—</span>
					)}
				</td>
			)}
			{show('col-language') && <td className="col-language eemts-ui-small">{i.language || 'English (US)'}</td>}
			<td className="eemts-tabular">
				<div className="eemts-ui-small tw-font-semibold tw-text-eemts-text">{fmt(count.value)}</div>
				<div className="tw-text-eemts-muted" style={{ fontSize: '0.71rem' }}>
					{count.stage}
				</div>
			</td>
			{show('col-materials') && (
				<td className="col-materials">
					{isHfk ? (
						<>
							<div className="eemts-ui-small eemts-tabular">
								<strong>Issued:</strong> {num(i.abIssued)}
							</div>
							<div className="tw-text-eemts-muted eemts-tabular" style={{ fontSize: '0.72rem' }}>{`Used: ${num(i.abUsed)}`}</div>
						</>
					) : materialsIssued(i) ? (
						<span className="eemts-badge-green-soft">{`Yes (${num(i.abIssued)})`}</span>
					) : (
						<span className="eemts-soft-badge">No</span>
					)}
				</td>
			)}
			<StatusCell status={i.status} badgeClass={statusBadgeClass(i.status)} row={i} />
			{show('col-verification') && <VerificationCell type="implementation" row={i} canApprove={perms.canApprove} />}
			{show('col-stories') && <StoriesCell type="implementation" row={i} canArchive={perms.canArchive} />}
			<ActionsCell
				type="implementation"
				row={i}
				perms={perms}
				quick={perms.canEdit && i.status === 'Currently Ongoing' ? { label: 'Graduate', nextStatus: 'Graduated', title: 'Mark Graduated' } : undefined}
				onEdit={() => getLegacy().actions.editImplementation(i.code)}
			/>
		</tr>
	);
}

export function ImplementationsScreen() {
	const legacy = getLegacy();
	const all = useLegacyState((s) => s.implementations) as Implementation[];
	const isLoading = useLegacyState((s) => Boolean(s.isLoading && !s.hasLoadedData));
	const ctx = useLegacyState((s) => s.context) as RecordContext | null;
	const pageSize = useLegacyState((s) => Number(s.pageSize) || 25);
	const labels = useLegacyState(() => legacy.getCategoryLabels());
	const list = useRecordList<ImplementationAlert>('impl-search', HIDDEN_COLS_KEY);
	const deferredQuery = useDeferredValue(list.query);

	const today = todayIso();
	// Re-derived on every render: legacy rows are mutable, so memoising on identity could show stale data.
	const timed = legacy.filterByTimeframe(all, 'startDate', 'distDate');
	const summary = summarize(timed, today);
	const filtered = filterImplementations(timed, { query: deferredQuery, status: list.status, alert: list.alert }, today);
	const pg = paginate(filtered, list.page, pageSize);
	const visibleCols = TOTAL_COLUMNS - TOGGLE_COLUMNS.filter((c) => list.hidden.includes(c.id)).length;
	const canEnter = Boolean(ctx?.canEnterRecords || ctx?.isAdmin);
	const hasLocalFilters = Boolean(list.query.trim() || list.status !== 'ALL' || list.alert !== 'ALL');

	const loadError = useLegacyState((s) => (s.hasLoadedData ? '' : s.loadError || ''));
	if (loadError) return <LoadErrorAlert message={loadError} />;
	return (
		<div className="eemts-card tw-p-4 md:tw-p-6 eemts-rx-records eemts-rx-implementations">
			<RecordToolbar
				title="Implementations"
				searchPlaceholder="Search code, church, coordinator..."
				searchLabel="Search implementations"
				statusOptions={STATUS_OPTIONS}
				list={list as RecordListState<string>}
				columns={TOGGLE_COLUMNS}
				onExport={() => legacy.actions.exportImplementationsCsv()}
				add={canEnter ? { label: 'Implementation', className: 'eemts-btn-green', onClick: () => legacy.actions.addImplementation() } : undefined}
			/>

			{isLoading && !all.length ? (
				<>
					<KpiSkeletonStrip />
					<TableSkeleton rows={5} cols={6} label="Loading implementations" />
				</>
			) : (
				<>
					<KpiStrip
						items={[
							{ key: 'total', value: summary.total, label: `Classes (${summary.ongoing} Ongoing · ${summary.graduated} Grad.)` },
							{ key: 'target', value: summary.target, label: labels.target_label },
							{ key: 'graduated', value: summary.graduatedPeople, label: labels.graduated_label },
							{ key: 'issued', value: summary.materialsIssued, label: 'National Materials Issued' },
						]}
					/>

					<AlertPills<ImplementationAlert>
						groupLabel="Implementation alerts"
						active={list.alert}
						onToggle={list.toggleAlert}
						pills={[
							{ id: 'NEEDS_ACTIVATION', count: summary.needsActivation, label: 'Needs Activation', icon: 'play', tone: 'orange' },
							{ id: 'PENDING_GRAD', count: summary.pendingGrad, label: 'Pending Graduation', icon: 'graduation', tone: 'green' },
							{ id: 'MISSING_STORY', count: summary.missingStory, label: 'Missing Stories', icon: 'camera', tone: 'purple' },
						]}
					/>

					<div className="eemts-ui-table-wrap">
						<table className="eemts-ui-table eemts-airy-table tw-align-middle">
							<thead>
								<tr>
									<th>{tr('Code')}</th>
									{list.show('col-program') && <th className="col-program">{tr('Program')}</th>}
									<th className="col-nation">{tr('Nation')}</th>
									{list.show('col-semester') && <th className="col-semester">{tr('Sem.')}</th>}
									{list.show('col-dates') && <th className="col-dates">{tr('Dates')}</th>}
									<th>{tr('Host Church & Location')}</th>
									{list.show('col-coordinator') && <th className="col-coordinator">{tr('Coordinator')}</th>}
									{list.show('col-language') && <th className="col-language">{tr('Language')}</th>}
									<th>{tr('Trainees')}</th>
									{list.show('col-materials') && <th className="col-materials">{tr('Materials')}</th>}
									<th>{tr('Status')}</th>
									{list.show('col-verification') && <th className="col-verification">{tr('Verification')}</th>}
									{list.show('col-stories') && <th className="col-stories">{tr('Stories')}</th>}
									<th>{tr('Actions')}</th>
								</tr>
							</thead>
							<tbody>
								{pg.rows.length ? (
									pg.rows.map((i) => <ImplementationRow key={i.code} i={i} ctx={ctx} show={list.show} isHfk={legacy.isHfkRecord(i)} today={today} />)
								) : (
									<EmptyRow
										colSpan={visibleCols}
										label="No implementations match the current filter."
										emptyLabel="No implementations recorded in this scope and period yet."
										hasFilters={hasLocalFilters || timed.length > 0}
										onClear={list.clearFilters}
										onAdd={canEnter ? () => legacy.actions.addImplementation() : undefined}
										addLabel="Schedule Implementation"
									/>
								)}
							</tbody>
						</table>
					</div>

					<Pagination total={filtered.length} page={pg.page} pageSize={pageSize} onPage={list.setPage} />
				</>
			)}
		</div>
	);
}
