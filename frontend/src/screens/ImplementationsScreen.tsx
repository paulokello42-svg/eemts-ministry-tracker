/**
 * Implementations tab (#pane-implementations), migrated from renderTables() / bindRowEvents() in state.js.
 * Same structure as WorkshopsScreen; shared pieces live in ../records/.
 */
import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { NationBadge } from '../components/NationBadge';
import { KpiSkeletonStrip, TableSkeleton } from '../components/Skeleton';
import { fmt, tr, useLocaleVersion } from '../i18n';
import { getLegacy, LEGACY_EVENTS } from '../legacy';
import { fetchPagedImplementations } from '../runtime/scaleClient';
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
	toastError,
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
	implementationToggleColumns,
	materialsIssued,
	rowClass,
	summarize,
	type Implementation,
	type ImplementationAlert,
} from './implementations/model';

const statusBadgeClass = (s: string) =>
	s === 'Graduated' ? 'eemts-badge-green-soft' : s === 'Halted' ? 'eemts-badge-red' : s === 'Currently Ongoing' ? 'eemts-badge-blue' : 'eemts-soft-badge';

function ImplementationRow({
	i,
	ctx,
	show,
	isHfk,
	today,
	customFields,
}: {
	i: Implementation;
	ctx: RecordContext | null;
	show: (col: string) => boolean;
	isHfk: boolean;
	today: string;
	customFields: readonly CustomFieldDef[];
}) {
	const perms = rowPermissions(i, ctx);
	const count = activeCount(i);
	const coordSub = [i.coordPhone, i.coordEmail].filter(Boolean).join(' · ');

	return (
		<tr {...inspectableRow('implementation', i.code, rowClass(i, today))}>
			<td className="tw-font-semibold eemts-text-blue tw-whitespace-nowrap">
				<button
					type="button"
					className="eemts-rx-row-trigger tw-font-semibold eemts-text-blue"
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
					<span className="tw-text-eemts-muted-text">{i.distDate || ''}</span>
				</td>
			)}
			<td>
				<div className="tw-font-semibold tw-text-eemts-text">{tr(i.church || '—')}</div>
				<div className="eemts-ui-small tw-text-eemts-muted-text">{tr(i.location || '—')}</div>
			</td>
			{show('col-coordinator') && (
				<td className="col-coordinator">
					{i.coordName || coordSub ? (
						<>
							<div className="eemts-ui-small tw-font-semibold tw-text-eemts-text">{i.coordName || 'Coordinator'}</div>
							{coordSub && (
								<div className="tw-text-eemts-muted-text tw-text-fs-xs">
									{coordSub}
								</div>
							)}
						</>
					) : (
						<span className="tw-text-eemts-muted-text eemts-ui-small">—</span>
					)}
				</td>
			)}
			{show('col-language') && <td className="col-language eemts-ui-small">{i.language || 'English (US)'}</td>}
			<td className="eemts-tabular">
				<div className="eemts-ui-small tw-font-semibold tw-text-eemts-text">{fmt(count.value)}</div>
				<div className="tw-text-eemts-muted-text tw-text-fs-xs">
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
							<div className="tw-text-eemts-muted-text eemts-tabular tw-text-fs-xs">{`Used: ${num(i.abUsed)}`}</div>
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
			{customFields.map((cf) => (show(customFieldColId(cf.fieldKey)) ? <CustomFieldCell key={cf.fieldKey} field={cf} row={i} /> : null))}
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

/** Sortable columns (6.10.0, audit T1): the sort covers every loaded row, before paging. */
const SORT_KEYS = ['code', 'program', 'nation', 'semester', 'dates', 'host', 'coordinator', 'language', 'trainees', 'status'] as const;
type SortKey = (typeof SORT_KEYS)[number];
const SORT_VALUE: Record<SortKey, (i: Implementation) => string | number> = {
	code: (i) => String(i.code ?? ''),
	program: (i) => String(i.programName ?? ''),
	nation: (i) => String(i.nation ?? ''),
	semester: (i) => String(i.semester ?? ''),
	dates: (i) => String(i.startDate ?? ''),
	host: (i) => String(i.church ?? ''),
	coordinator: (i) => String(i.coordName ?? ''),
	language: (i) => String(i.language ?? ''),
	trainees: (i) => activeCount(i).value,
	status: (i) => String(i.status ?? ''),
};
const firstDir = (k: SortKey) => (k === 'dates' || k === 'trainees' ? 'desc' : 'asc');

export function ImplementationsScreen() {
	useLocaleVersion();
	const legacy = getLegacy();
	const all = useLegacyState((s) => s.implementations) as Implementation[];
	const isLoading = useLegacyState((s) => Boolean(s.isLoading && !s.hasLoadedData));
	const ctx = useLegacyState((s) => s.context) as RecordContext | null;
	const pageSize = useLegacyState((s) => Number(s.pageSize) || 25);
	const rawCustomFields = useLegacyState((s) => s.customFields);
	const labels = useLegacyState(() => legacy.getCategoryLabels());
	const scaleMode = useLegacyState((s) => Boolean(s.scaleMode));
	const activeNation = useLegacyState((s) => s.activeNation);
	const activeYear = useLegacyState((s) => s.activeYear);
	const activeProgramId = useLegacyState((s) => s.activeProgramId);
	const list = useRecordList<ImplementationAlert>('impl-search', HIDDEN_COLS_KEY);
	const deferredQuery = useDeferredValue(list.query);

	const [debouncedQ, setDebouncedQ] = useState(list.query);
	useEffect(() => {
		if (!scaleMode) return undefined;
		if (!list.query.trim()) {
			setDebouncedQ('');
			return undefined;
		}
		const t = window.setTimeout(() => setDebouncedQ(list.query), 250);
		return () => window.clearTimeout(t);
	}, [scaleMode, list.query]);

	const [pagedRows, setPagedRows] = useState<Implementation[]>([]);
	const [nextCursor, setNextCursor] = useState<string | null>(null);
	const [hasMore, setHasMore] = useState(false);
	const [pagedLoading, setPagedLoading] = useState(false);
	const [loadingMore, setLoadingMore] = useState(false);
	const [pagedError, setPagedError] = useState('');
	const [reloadSeq, setReloadSeq] = useState(0);
	const filterGenRef = useRef(0);
	const loadMoreCtrlRef = useRef<AbortController | null>(null);

	useEffect(() => {
		if (!scaleMode) return undefined;
		const onDataUpdated = (ev: Event) => {
			const detail = (ev as CustomEvent<{ loading?: boolean }>).detail;
			if (detail?.loading) return;
			setReloadSeq((n) => n + 1);
		};
		window.addEventListener(LEGACY_EVENTS.dataUpdated, onDataUpdated);
		return () => window.removeEventListener(LEGACY_EVENTS.dataUpdated, onDataUpdated);
	}, [scaleMode]);

	useEffect(() => {
		if (!scaleMode) return undefined;
		filterGenRef.current += 1;
		const gen = filterGenRef.current;
		loadMoreCtrlRef.current?.abort();
		loadMoreCtrlRef.current = null;
		setLoadingMore(false);

		const ac = new AbortController();
		setPagedLoading(true);
		setPagedError('');
		setPagedRows([]);
		setNextCursor(null);
		setHasMore(false);
		const pid = Number(activeProgramId);
		void fetchPagedImplementations(
			{
				limit: Math.max(1, Math.min(200, pageSize || 50)),
				nation: activeNation && activeNation !== 'ALL_REGION' ? activeNation : undefined,
				year: activeYear && activeYear !== 'ALL' ? activeYear : undefined,
				status: list.status !== 'ALL' ? list.status : undefined,
				q: debouncedQ.trim() || undefined,
				programId: Number.isFinite(pid) && pid > 0 ? pid : undefined,
			},
			{ signal: ac.signal },
		)
			.then((res) => {
				if (ac.signal.aborted || gen !== filterGenRef.current) return;
				setPagedRows(res.items);
				setNextCursor(res.nextCursor);
				setHasMore(res.hasMore);
				setPagedLoading(false);
			})
			.catch((err: unknown) => {
				if (ac.signal.aborted || gen !== filterGenRef.current || (err instanceof Error && err.name === 'AbortError')) return;
				setPagedError(err instanceof Error && err.message ? err.message : 'Unable to load implementations.');
				setPagedLoading(false);
			});
		return () => {
			ac.abort();
			loadMoreCtrlRef.current?.abort();
		};
	}, [scaleMode, activeNation, activeYear, activeProgramId, list.status, debouncedQ, pageSize, reloadSeq]);

	const loadMore = async () => {
		if (!scaleMode || !hasMore || !nextCursor || loadingMore) return;
		const gen = filterGenRef.current;
		loadMoreCtrlRef.current?.abort();
		const ac = new AbortController();
		loadMoreCtrlRef.current = ac;
		setLoadingMore(true);
		const pid = Number(activeProgramId);
		try {
			const res = await fetchPagedImplementations(
				{
					limit: Math.max(1, Math.min(200, pageSize || 50)),
					cursor: nextCursor,
					nation: activeNation && activeNation !== 'ALL_REGION' ? activeNation : undefined,
					year: activeYear && activeYear !== 'ALL' ? activeYear : undefined,
					status: list.status !== 'ALL' ? list.status : undefined,
					q: debouncedQ.trim() || undefined,
					programId: Number.isFinite(pid) && pid > 0 ? pid : undefined,
				},
				{ signal: ac.signal },
			);
			if (ac.signal.aborted || gen !== filterGenRef.current) return;
			setPagedRows((prev) => {
				const seen = new Set(prev.map((r) => r.code));
				return [...prev, ...res.items.filter((r) => !seen.has(r.code))];
			});
			setNextCursor(res.nextCursor);
			setHasMore(res.hasMore);
		} catch (err) {
			if (ac.signal.aborted || gen !== filterGenRef.current || (err instanceof Error && err.name === 'AbortError')) return;
			toastError(err, 'Could not load more implementations.');
		} finally {
			if (loadMoreCtrlRef.current === ac) loadMoreCtrlRef.current = null;
			if (gen === filterGenRef.current) setLoadingMore(false);
		}
	};

	const today = todayIso();
	// Re-derived on every render: legacy rows are mutable, so memoising on identity could show stale data.
	const timed = scaleMode ? pagedRows : legacy.filterByTimeframe(all, 'startDate', 'distDate');
	const summary = summarize(timed, today);
	const filtered = scaleMode
		? filterImplementations(timed, { query: '', status: 'ALL', alert: list.alert }, today)
		: filterImplementations(timed, { query: deferredQuery, status: list.status, alert: list.alert }, today);
	const [sort, setSort] = useSort<SortKey>('implementations', SORT_KEYS, { key: null, dir: 'asc' }, firstDir);
	const onSort = (k: SortKey) => {
		setSort(k);
		list.setPage(1);
	};
	const sortKey = sort.key;
	const ordered = sortKey ? sortRows(filtered, SORT_VALUE[sortKey], sort.dir) : filtered;
	const pg = paginate(ordered, list.page, pageSize);
	const visibleRows = scaleMode ? ordered : pg.rows;
	const customFields = tableCustomFields(rawCustomFields ?? readBootstrapCustomFields(), 'implementation');
	const toggleColumns = implementationToggleColumns(customFields);
	const visibleCols = TOTAL_COLUMNS + customFields.length - toggleColumns.filter((c) => list.hidden.includes(c.id)).length;
	const canEnter = Boolean(ctx?.canEnterRecords || ctx?.isAdmin);
	const hasLocalFilters = Boolean(list.query.trim() || list.status !== 'ALL' || list.alert !== 'ALL');

	const loadError = useLegacyState((s) => (s.hasLoadedData ? '' : s.loadError || ''));
	const effectiveError = scaleMode ? (pagedRows.length ? '' : pagedError) : loadError;
	if (effectiveError) return <LoadErrorAlert message={effectiveError} />;
	const showSkeleton = scaleMode ? pagedLoading && !pagedRows.length : isLoading && !all.length;
	return (
		<div className="eemts-card tw-p-4 md:tw-p-6 eemts-rx-records eemts-rx-implementations">
			<RecordToolbar
				title="Implementations"
				searchPlaceholder="Search code, church, coordinator..."
				searchLabel="Search implementations"
				statusOptions={STATUS_OPTIONS}
				list={list as RecordListState<string>}
				columns={toggleColumns}
				onExport={() => legacy.actions.exportImplementationsCsv()}
				add={canEnter ? { label: 'Implementation', className: 'eemts-btn-green', onClick: () => legacy.actions.addImplementation() } : undefined}
			/>

			{showSkeleton ? (
				<>
					<KpiSkeletonStrip />
					<TableSkeleton rows={5} cols={6} label="Loading implementations" />
				</>
			) : (
				<>
					<KpiStrip
						items={[
							{ key: 'total', value: summary.total, label: `${tr('Classes')} (${fmt(summary.ongoing)} ${tr('Ongoing')} · ${fmt(summary.graduated)} ${tr('Grad.')})` },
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
									<SortableTh sortKey="code" sort={sort} onSort={onSort}>{tr('Code')}</SortableTh>
									{list.show('col-program') && <SortableTh sortKey="program" sort={sort} onSort={onSort} className="col-program">{tr('Program')}</SortableTh>}
									<SortableTh sortKey="nation" sort={sort} onSort={onSort} className="col-nation">{tr('Nation')}</SortableTh>
									{list.show('col-semester') && <SortableTh sortKey="semester" sort={sort} onSort={onSort} className="col-semester">{tr('Sem.')}</SortableTh>}
									{list.show('col-dates') && <SortableTh sortKey="dates" sort={sort} onSort={onSort} className="col-dates">{tr('Dates')}</SortableTh>}
									<SortableTh sortKey="host" sort={sort} onSort={onSort}>{tr('Host Church & Location')}</SortableTh>
									{list.show('col-coordinator') && <SortableTh sortKey="coordinator" sort={sort} onSort={onSort} className="col-coordinator">{tr('Coordinator')}</SortableTh>}
									{list.show('col-language') && <SortableTh sortKey="language" sort={sort} onSort={onSort} className="col-language">{tr('Language')}</SortableTh>}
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
								{visibleRows.length ? (
									visibleRows.map((i) => (
										<ImplementationRow
											key={i.code}
											i={i}
											ctx={ctx}
											show={list.show}
											isHfk={legacy.isHfkRecord(i)}
											today={today}
											customFields={customFields}
										/>
									))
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

					{scaleMode ? (
						<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mt-4 eemts-ui-small">
							<span className="tw-text-eemts-muted-text">
								{`Showing ${visibleRows.length.toLocaleString()} ${visibleRows.length === 1 ? 'record' : 'records'}`}
							</span>
							{hasMore && nextCursor && (
								<button
									type="button"
									className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-px-6"
									disabled={loadingMore}
									onClick={() => void loadMore()}
								>
									{loadingMore ? tr('Loading...') : tr('Load more')}
								</button>
							)}
						</div>
					) : (
						<Pagination total={filtered.length} page={pg.page} pageSize={pageSize} onPage={list.setPage} />
					)}
				</>
			)}
		</div>
	);
}
