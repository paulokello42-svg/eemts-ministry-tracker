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
import { readBootstrapCustomFields, type CustomFieldDef } from '../forms/customFields/model';
import { customFieldColId, num, paginate, rowPermissions, tableCustomFields, todayIso, type RecordContext } from '../records/model';
import { SortableTh, sortRows, useSort } from '../ui';
import {
	ActionsCell,
	AlertPills,
	CustomFieldCell,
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
	workshopToggleColumns,
	type Workshop,
	type WorkshopAlert,
} from './workshops/model';

const statusBadgeClass = (s: string) => (s === 'Completed' ? 'eemts-badge-green-soft' : s === 'Cancelled' ? 'eemts-badge-red' : 'eemts-badge-blue');

function WorkshopRow({
	w,
	ctx,
	show,
	isHfk,
	today,
	customFields,
}: {
	w: Workshop;
	ctx: RecordContext | null;
	show: (col: string) => boolean;
	isHfk: boolean;
	today: string;
	customFields: readonly CustomFieldDef[];
}) {
	const perms = rowPermissions(w, ctx);
	const rowClass = isOverdue(w, today) ? 'eemts-row-overdue-red' : isMissingStory(w) ? 'eemts-row-missing-story' : '';

	return (
		<tr {...inspectableRow('workshop', w.code, rowClass)}>
			<td className="tw-font-semibold eemts-text-blue tw-whitespace-nowrap">
				<button
					type="button"
					className="eemts-rx-row-trigger tw-font-semibold eemts-text-blue"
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
					<span className="tw-text-eemts-muted-text">{w.endDate || ''}</span>
				</td>
			)}
			<td>
				<div className="tw-font-semibold tw-text-eemts-text">{tr(w.host || '—')}</div>
				<div className="eemts-ui-small tw-text-eemts-muted-text">{tr(w.location || '—')}</div>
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
							<div className="tw-text-eemts-muted-text eemts-tabular tw-text-fs-xs">{`AB Impl: ${Number(w.abImpl) || 0}`}</div>
						</>
					) : (
						<>
							<div className="eemts-ui-small eemts-tabular">
								<strong>Nat:</strong> {(Number(w.tbUsed) || 0) + (Number(w.abUsed) || 0)}
							</div>
							<div className="tw-text-eemts-muted-text eemts-tabular tw-text-fs-xs">{`Trainee Paid: ${Number(w.traineePaidBooks) || 0}`}</div>
						</>
					)}
				</td>
			)}
			<StatusCell status={w.status} badgeClass={statusBadgeClass(w.status)} row={w} />
			{show('col-verification') && <VerificationCell type="workshop" row={w} canApprove={perms.canApprove} />}
			{show('col-stories') && <StoriesCell type="workshop" row={w} canArchive={perms.canArchive} />}
			{customFields.map((cf) => (show(customFieldColId(cf.fieldKey)) ? <CustomFieldCell key={cf.fieldKey} field={cf} row={w} /> : null))}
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

/** Sortable columns (6.10.0, audit T1): the sort covers every loaded row, before paging. */
const SORT_KEYS = ['code', 'program', 'nation', 'dates', 'host', 'language', 'churches', 'trainees', 'status'] as const;
type SortKey = (typeof SORT_KEYS)[number];
const SORT_VALUE: Record<SortKey, (w: Workshop) => string | number> = {
	code: (w) => String(w.code ?? ''),
	program: (w) => String(w.programName ?? ''),
	nation: (w) => String(w.nation ?? ''),
	dates: (w) => String(w.startDate ?? ''),
	host: (w) => String(w.host ?? ''),
	language: (w) => String(w.language ?? ''),
	churches: (w) => num(w.churches),
	trainees: (w) => num(w.participants),
	status: (w) => String(w.status ?? ''),
};
const firstDir = (k: SortKey) => (k === 'dates' || k === 'churches' || k === 'trainees' ? 'desc' : 'asc');

export function WorkshopsScreen() {
	const legacy = getLegacy();
	const all = useLegacyState((s) => s.workshops) as Workshop[];
	const isLoading = useLegacyState((s) => Boolean(s.isLoading && !s.hasLoadedData));
	const ctx = useLegacyState((s) => s.context) as RecordContext | null;
	const pageSize = useLegacyState((s) => Number(s.pageSize) || 25);
	const rawCustomFields = useLegacyState((s) => s.customFields);
	const list = useRecordList<WorkshopAlert>('ws-search', HIDDEN_COLS_KEY);
	const deferredQuery = useDeferredValue(list.query);

	const today = todayIso();
	// Re-derived on every render: legacy rows are mutable, so memoising on identity could show stale data.
	const timed = legacy.filterByTimeframe(all, 'startDate', 'endDate');
	const summary = summarize(timed, today);
	const filtered = filterWorkshops(timed, { query: deferredQuery, status: list.status, alert: list.alert }, today);
	const [sort, setSort] = useSort<SortKey>('workshops', SORT_KEYS, { key: null, dir: 'asc' }, firstDir);
	const onSort = (k: SortKey) => {
		setSort(k);
		list.setPage(1);
	};
	const sortKey = sort.key;
	const ordered = sortKey ? sortRows(filtered, SORT_VALUE[sortKey], sort.dir) : filtered;
	const pg = paginate(ordered, list.page, pageSize);
	const customFields = tableCustomFields(rawCustomFields ?? readBootstrapCustomFields(), 'workshop');
	const toggleColumns = workshopToggleColumns(customFields);
	const visibleCols = TOTAL_COLUMNS + customFields.length - toggleColumns.filter((c) => list.hidden.includes(c.id)).length;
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
				columns={toggleColumns}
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
									<SortableTh sortKey="code" sort={sort} onSort={onSort}>{tr('Code')}</SortableTh>
									{list.show('col-program') && <SortableTh sortKey="program" sort={sort} onSort={onSort} className="col-program">{tr('Program')}</SortableTh>}
									<SortableTh sortKey="nation" sort={sort} onSort={onSort} className="col-nation">{tr('Nation')}</SortableTh>
									{list.show('col-dates') && <SortableTh sortKey="dates" sort={sort} onSort={onSort} className="col-dates">{tr('Dates')}</SortableTh>}
									<SortableTh sortKey="host" sort={sort} onSort={onSort}>{tr('Host Church & Location')}</SortableTh>
									{list.show('col-language') && <SortableTh sortKey="language" sort={sort} onSort={onSort} className="col-language">{tr('Language')}</SortableTh>}
									<SortableTh sortKey="churches" sort={sort} onSort={onSort}>{tr('Churches')}</SortableTh>
									<SortableTh sortKey="trainees" sort={sort} onSort={onSort}>{tr('Trainees')}</SortableTh>
									{list.show('col-materials') && <th className="col-materials">{tr('Materials')}</th>}
									<SortableTh sortKey="status" sort={sort} onSort={onSort}>{tr('Status')}</SortableTh>
									{list.show('col-verification') && <th className="col-verification">{tr('Verification')}</th>}
									{list.show('col-stories') && <th className="col-stories">{tr('Stories')}</th>}
									{customFields.map((cf) =>
										list.show(customFieldColId(cf.fieldKey)) ? (
											<th key={cf.fieldKey} className={`col-cf col-cf-${cf.fieldKey}`}>
												{cf.label}
											</th>
										) : null,
									)}
									<th>{tr('Actions')}</th>
								</tr>
							</thead>
							<tbody>
								{pg.rows.length ? (
									pg.rows.map((w) => (
										<WorkshopRow
											key={w.code}
											w={w}
											ctx={ctx}
											show={list.show}
											isHfk={legacy.isHfkRecord(w)}
											today={today}
											customFields={customFields}
										/>
									))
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
