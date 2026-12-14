/**
 * Workshops tab (#pane-workshops), migrated from renderTables() / bindRowEvents() in state.js.
 *
 * Data and the global filters (scope, program, year, date range) still come from the legacy app;
 * this screen owns only its local view state: search, status, alert filter, page and columns.
 * Every write goes through the shared legacy actions (window.EEMTS_Legacy.actions), which open the
 * same modals, drawer and Story Studio and refresh the workspace afterwards.
 */
import { useDeferredValue } from 'react';
import { NationBadge } from '../components/NationBadge';
import { KpiSkeletonStrip, TableSkeleton } from '../components/Skeleton';
import { fmt, tr } from '../i18n';
import { getLegacy } from '../legacy';
import { paginate, rowPermissions, todayIso, type RecordContext } from '../records/model';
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
	filterWorkshops,
	isMissingStory,
	isOverdue,
	summarize,
	type Workshop,
	type WorkshopAlert,
} from './workshops/model';

const statusBadgeClass = (s: string) => (s === 'Completed' ? 'eemts-badge-green-soft' : s === 'Cancelled' ? 'eemts-badge-red' : 'eemts-badge-blue');

function WorkshopRow({ w, ctx, show, isHfk, today }: { w: Workshop; ctx: RecordContext | null; show: (col: string) => boolean; isHfk: boolean; today: string }) {
	const perms = rowPermissions(w, ctx);
	const rowClass = isOverdue(w, today) ? 'eemts-row-overdue-red' : isMissingStory(w) ? 'eemts-row-missing-story' : '';

	return (
		<tr {...inspectableRow('workshop', w.code, rowClass)}>
			<td className="tw-font-bold eemts-text-blue tw-whitespace-nowrap">
				<button
					type="button"
					className="eemts-rx-row-trigger tw-font-bold eemts-text-blue"
					aria-label={`Inspect workshop ${w.code}`}
					onClick={() => getLegacy().actions.inspectRecord('workshop', w.code)}
				>
					{w.code}
				</button>
			</td>
			{show('col-program') && <td className="col-program">{tr(w.programName)}</td>}
			<td className="col-nation tw-whitespace-nowrap">
				<NationBadge nation={w.nation} />
			</td>
			{show('col-dates') && (
				<td className="eemts-ui-small col-dates eemts-tabular tw-whitespace-nowrap">
					{w.startDate || '—'}
					<br />
					<span className="tw-text-eemts-muted">{w.endDate || ''}</span>
				</td>
			)}
			<td>
				<div className="tw-font-semibold tw-text-eemts-text">{tr(w.host || '—')}</div>
				<div className="eemts-ui-small tw-text-eemts-muted">{tr(w.location || '—')}</div>
			</td>
			{show('col-language') && <td className="col-language eemts-ui-small">{w.language || 'English (US)'}</td>}
			<td className="eemts-tabular">{fmt(Number(w.churches) || 0)}</td>
			<td className="eemts-tabular tw-font-semibold">{fmt(Number(w.participants) || 0)}</td>
			{show('col-materials') && (
				<td className="col-materials">
					{isHfk ? (
						<>
							<div className="eemts-ui-small eemts-tabular">
								<strong>TB:</strong> {Number(w.tbUsed) || 0} · <strong>AB:</strong> {Number(w.abUsed) || 0}
							</div>
							<div className="tw-text-eemts-muted eemts-tabular" style={{ fontSize: '0.72rem' }}>{`AB Impl: ${Number(w.abImpl) || 0}`}</div>
						</>
					) : (
						<>
							<div className="eemts-ui-small eemts-tabular">
								<strong>Nat:</strong> {(Number(w.tbUsed) || 0) + (Number(w.abUsed) || 0)}
							</div>
							<div className="tw-text-eemts-muted eemts-tabular" style={{ fontSize: '0.72rem' }}>{`Trainee Paid: ${Number(w.traineePaidBooks) || 0}`}</div>
						</>
					)}
				</td>
			)}
			<StatusCell status={w.status} badgeClass={statusBadgeClass(w.status)} row={w} />
			{show('col-verification') && <VerificationCell type="workshop" row={w} canApprove={perms.canApprove} />}
			{show('col-stories') && <StoriesCell type="workshop" row={w} canArchive={perms.canArchive} />}
			<ActionsCell
				type="workshop"
				row={w}
				perms={perms}
				quick={perms.canEdit && w.status === 'Scheduled' ? { label: 'Complete', nextStatus: 'Completed', title: 'Mark Completed' } : undefined}
				onEdit={() => getLegacy().actions.editWorkshop(w.code)}
			/>
		</tr>
	);
}

export function WorkshopsScreen() {
	const legacy = getLegacy();
	const all = useLegacyState((s) => s.workshops) as Workshop[];
	const isLoading = useLegacyState((s) => Boolean(s.isLoading && !s.hasLoadedData));
	const ctx = useLegacyState((s) => s.context) as RecordContext | null;
	const pageSize = useLegacyState((s) => Number(s.pageSize) || 25);
	const list = useRecordList<WorkshopAlert>('ws-search', HIDDEN_COLS_KEY);
	const deferredQuery = useDeferredValue(list.query);

	const today = todayIso();
	// Re-derived on every render: legacy rows are mutable, so memoising on identity could show stale data.
	const timed = legacy.filterByTimeframe(all, 'startDate', 'endDate');
	const summary = summarize(timed, today);
	const filtered = filterWorkshops(timed, { query: deferredQuery, status: list.status, alert: list.alert }, today);
	const pg = paginate(filtered, list.page, pageSize);
	const visibleCols = TOTAL_COLUMNS - TOGGLE_COLUMNS.filter((c) => list.hidden.includes(c.id)).length;
	const canEnter = Boolean(ctx?.canEnterRecords || ctx?.isAdmin);
	const hasLocalFilters = Boolean(list.query.trim() || list.status !== 'ALL' || list.alert !== 'ALL');

	const loadError = useLegacyState((s) => (s.hasLoadedData ? '' : s.loadError || ''));
	if (loadError) return <LoadErrorAlert message={loadError} />;
	return (
		<div className="eemts-card tw-p-4 md:tw-p-6 eemts-rx-records eemts-rx-workshops">
			<RecordToolbar
				title="Workshops"
				searchPlaceholder="Search code, host, location, language..."
				searchLabel="Search workshops"
				statusOptions={STATUS_OPTIONS}
				list={list as RecordListState<string>}
				columns={TOGGLE_COLUMNS}
				onExport={() => legacy.actions.exportWorkshopsCsv()}
				add={canEnter ? { label: 'Workshop', className: 'eemts-btn-primary', onClick: () => legacy.actions.addWorkshop() } : undefined}
			/>

			{isLoading && !all.length ? (
				<>
					<KpiSkeletonStrip />
					<TableSkeleton rows={5} cols={6} label="Loading workshops" />
				</>
			) : (
				<>
					<KpiStrip
						items={[
							{ key: 'total', value: summary.total, label: `Workshops (${summary.completed} Completed)` },
							{ key: 'churches', value: summary.churches, label: 'Churches Trained' },
							{ key: 'trainees', value: summary.trainees, label: 'Trainees Equipped' },
							{ key: 'books', value: summary.books, label: 'National Books Given' },
						]}
					/>

					<AlertPills<WorkshopAlert>
						groupLabel="Workshop alerts"
						active={list.alert}
						onToggle={list.toggleAlert}
						pills={[
							{ id: 'OVERDUE', count: summary.overdue, label: 'Overdue Workshop(s)', icon: 'clock', tone: 'red' },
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
									{list.show('col-dates') && <th className="col-dates">{tr('Dates')}</th>}
									<th>{tr('Host Church & Location')}</th>
									{list.show('col-language') && <th className="col-language">{tr('Language')}</th>}
									<th>{tr('Churches')}</th>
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
									pg.rows.map((w) => <WorkshopRow key={w.code} w={w} ctx={ctx} show={list.show} isHfk={legacy.isHfkRecord(w)} today={today} />)
								) : (
									<EmptyRow
										colSpan={visibleCols}
										label="No workshops match the current filter."
										emptyLabel="No workshops recorded in this scope and period yet."
										hasFilters={hasLocalFilters || timed.length > 0}
										onClear={list.clearFilters}
										onAdd={canEnter ? () => legacy.actions.addWorkshop() : undefined}
										addLabel="Schedule Workshop"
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
