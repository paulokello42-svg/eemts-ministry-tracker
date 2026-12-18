/**
 * Building blocks shared by the Workshops and Implementations screens: list state, the Columns menu,
 * KPI strip, alert pills, pagination and the per-row verification / stories / action cells.
 * Every write goes through the shared legacy actions (window.EEMTS_Legacy.actions).
 */
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { useMenu } from '../components/useMenu';
import { fmt, tr, useLocaleVersion } from '../i18n';
import { SearchField, SelectField } from '../ui';
import { getLegacy, type RecordType } from '../legacy';
import {
	cancelBackgroundJob,
	downloadBackgroundJob,
	enqueueExportJob,
	isActiveJobStatus,
	isTerminalJobStatus,
	pollJobUntilDone,
	type BackgroundExportEntity,
	type BackgroundJob,
} from '../runtime/jobsClient';
import {
	APPROVAL_OPTIONS,
	formatCustomFieldValue,
	readHiddenColumns,
	writeHiddenColumns,
	type RecordRow,
	type RowPermissions,
	type ToggleColumn,
} from './model';
import type { CustomFieldDef } from '../forms/customFields/model';

const storage = (): Storage | undefined => {
	try {
		return window.localStorage;
	} catch {
		return undefined;
	}
};

export function toastError(err: unknown, fallback: string): void {
	const msg = err instanceof Error && err.message ? err.message : fallback;
	window.EEMTS_UI?.toast(msg, 'danger');
}

/* ------------------------------------------------------------------ list state */

export interface RecordListState<A extends string> {
	query: string;
	setQuery: (q: string) => void;
	status: string;
	setStatus: (s: string) => void;
	alert: A | 'ALL';
	toggleAlert: (a: A | 'ALL') => void;
	page: number;
	setPage: (p: number) => void;
	hidden: string[];
	toggleColumn: (col: string, visible: boolean) => void;
	show: (col: string) => boolean;
	clearFilters: () => void;
}

/**
 * Local view state of a record table. `legacySearchId` is the hidden legacy search box: the command
 * palette's "jump to record" writes into it, so the screen adopts whatever is typed there.
 */
export function useRecordList<A extends string>(legacySearchId: string, hiddenColsKey: string): RecordListState<A> {
	const [query, setQueryState] = useState('');
	const [status, setStatusState] = useState('ALL');
	const [alert, setAlert] = useState<A | 'ALL'>('ALL');
	const [page, setPage] = useState(1);
	const [hidden, setHidden] = useState<string[]>(() => readHiddenColumns(storage(), hiddenColsKey));

	useEffect(() => {
		const el = document.getElementById(legacySearchId) as HTMLInputElement | null;
		const statusId = legacySearchId.replace(/-search$/, '-status-filter');
		const statusEl = document.getElementById(statusId) as HTMLSelectElement | null;
		const syncSearch = () => {
			if (!el) return;
			setQueryState(el.value);
			setPage(1);
		};
		const syncStatus = () => {
			if (!statusEl) return;
			setStatusState(statusEl.value || 'ALL');
			setPage(1);
		};
		el?.addEventListener('input', syncSearch);
		statusEl?.addEventListener('change', syncStatus);
		return () => {
			el?.removeEventListener('input', syncSearch);
			statusEl?.removeEventListener('change', syncStatus);
		};
	}, [legacySearchId]);

	return {
		query,
		setQuery: (q) => {
			setQueryState(q);
			setPage(1);
		},
		status,
		setStatus: (s) => {
			setStatusState(s);
			setPage(1);
		},
		alert,
		toggleAlert: (a) => {
			setAlert((cur) => (cur === a ? 'ALL' : a));
			setPage(1);
		},
		page,
		setPage,
		hidden,
		toggleColumn: (col, visible) =>
			setHidden((cur) => {
				const next = visible ? cur.filter((c) => c !== col) : [...new Set([...cur, col])];
				writeHiddenColumns(storage(), hiddenColsKey, next);
				return next;
			}),
		show: (col) => !hidden.includes(col),
		clearFilters: () => {
			setQueryState('');
			setStatusState('ALL');
			setAlert('ALL');
			setPage(1);
		},
	};
}

/* ------------------------------------------------------------------ toolbar */

export function ColumnsMenu({ columns, hidden, onToggle }: { columns: readonly ToggleColumn[]; hidden: string[]; onToggle: (col: string, visible: boolean) => void }) {
	// A popup of checkboxes, not a menu: a disclosure with the shared keys and focus return (M1).
	const menu = useMenu({ kind: 'disclosure' });

	return (
		<div className="eemts-ui-menu-anchor" ref={menu.anchorRef}>
			<button {...menu.triggerProps} className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline eemts-ui-caret" type="button">
				<Icon name="columns" className="eemts-icon-xs tw-me-1" /> {tr('Columns')}
			</button>
			<div
				{...menu.menuProps}
				role="group"
				aria-label={tr('Columns')}
				className={`eemts-ui-menu is-end tw-p-2 eemts-ui-small eemts-dropdown-menu${menu.open ? ' is-open' : ''}`}
				style={{ minWidth: 195, maxWidth: 'calc(100vw - 24px)' }}
			>
				{columns.map((c) => (
					<label className="eemts-ui-menu-item" key={c.id}>
						<input type="checkbox" className="eemts-ui-check tw-me-2" checked={!hidden.includes(c.id)} onChange={(e) => onToggle(c.id, e.target.checked)} /> {c.label}
					</label>
				))}
			</div>
		</div>
	);
}

export interface ToolbarProps {
	title: string;
	searchPlaceholder: string;
	searchLabel: string;
	statusOptions: readonly string[];
	list: RecordListState<string>;
	columns: readonly ToggleColumn[];
	onExport: () => void;
	exportEntity?: BackgroundExportEntity;
	onBackgroundExport?: () => void;
	add?: { label: string; className: string; onClick: () => void };
}

export interface BackgroundExportBannerProps {
	job: BackgroundJob | null;
	error: string;
	downloading: boolean;
	cancelling: boolean;
	onDownload: () => void;
	onCancel: () => void;
	onDismiss: () => void;
}

export function BackgroundExportBanner({
	job,
	error,
	downloading,
	cancelling,
	onDownload,
	onCancel,
	onDismiss,
}: BackgroundExportBannerProps) {
	useLocaleVersion();
	if (!job && !error) return null;

	const status = job?.status ?? 'failed';
	const badgeClass =
		status === 'done'
			? 'eemts-badge-green-soft'
			: status === 'failed' || error
				? 'eemts-badge-red'
				: status === 'cancelled'
					? 'eemts-soft-badge'
					: 'eemts-badge-blue';
	const badgeText =
		status === 'done'
			? tr('Export ready')
			: status === 'failed' || error
				? tr('Export failed')
				: status === 'cancelled'
					? tr('Cancelled')
					: status === 'running'
						? tr('Exporting')
						: tr('Queued');
	const barMod = status === 'done' ? ' is-done' : status === 'failed' || error ? ' is-failed' : '';
	const pct = job?.progressPct ?? 0;

	return (
		<div className="eemts-job-banner" role={error || status === 'failed' ? 'alert' : 'status'} aria-live="polite">
			<div className="eemts-job-banner-body">
				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2 tw-mb-1">
					<span className={badgeClass}>{badgeText}</span>
					{job ? (
						<span className="eemts-ui-small tw-font-semibold tw-text-eemts-text eemts-tabular">
							{job.totalRows > 0 ? `${pct}% · ${fmt(job.processedRows)} / ${fmt(job.totalRows)}` : `${pct}%`}
						</span>
					) : null}
				</div>
				{job && !error ? (
					<div
						className="eemts-job-progress"
						role="progressbar"
						aria-valuenow={pct}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-label={tr('Background export progress')}
					>
						<div className={`eemts-job-progress-bar${barMod}`} style={{ width: `${pct}%` }} />
					</div>
				) : null}
				{(error || job?.errorMessage) ? (
					<div className="eemts-rx-danger-text tw-text-fs-xs tw-mt-1">{error || job?.errorMessage}</div>
				) : null}
			</div>
			<div className="eemts-job-banner-actions">
				{job?.status === 'done' && job.hasDownload ? (
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary" disabled={downloading} onClick={onDownload}>
						<Icon name="download" className="eemts-icon-xs tw-me-1" /> {downloading ? tr('Downloading...') : tr('Download CSV')}
					</button>
				) : null}
				{job && isActiveJobStatus(job.status) ? (
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-danger-outline" disabled={cancelling} onClick={onCancel}>
						{cancelling ? tr('Cancelling...') : tr('Cancel')}
					</button>
				) : null}
				<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" aria-label={tr('Dismiss export status')} onClick={onDismiss}>
					<Icon name="x" className="eemts-icon-xs" />
				</button>
			</div>
		</div>
	);
}

export function RecordToolbar({
	title,
	searchPlaceholder,
	searchLabel,
	statusOptions,
	list,
	columns,
	onExport,
	exportEntity,
	onBackgroundExport,
	add,
}: ToolbarProps) {
	useLocaleVersion();
	const resolvedEntity: BackgroundExportEntity | undefined =
		exportEntity ?? (title === 'Workshops' ? 'workshops' : title === 'Implementations' ? 'implementations' : undefined);
	const canBackgroundExport = Boolean(onBackgroundExport || resolvedEntity);

	const [bgJob, setBgJob] = useState<BackgroundJob | null>(null);
	const [bgError, setBgError] = useState('');
	const [enqueuing, setEnqueuing] = useState(false);
	const [downloading, setDownloading] = useState(false);
	const [cancelling, setCancelling] = useState(false);
	const abortRef = useRef<AbortController | null>(null);
	const mountedRef = useRef(true);

	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
			abortRef.current?.abort();
		};
	}, []);

	const startBackgroundExport = async () => {
		if (onBackgroundExport) {
			onBackgroundExport();
			return;
		}
		if (!resolvedEntity) return;

		abortRef.current?.abort();
		setEnqueuing(true);
		setBgError('');

		try {
			const state = window.EEMTS_Legacy?.getState();
			const rawNation = String(state?.activeNation ?? '');
			const nation = rawNation && rawNation !== 'ALL_REGION' && rawNation !== 'ALL' ? rawNation : undefined;
			const rawYear = String(state?.activeYear ?? '');
			const year = rawYear && rawYear !== 'ALL' ? rawYear : undefined;
			const status = list.status && list.status !== 'ALL' ? list.status : undefined;
			const q = list.query.trim() || undefined;

			const job = await enqueueExportJob({ entity: resolvedEntity, nation, year, status, q });
			if (!mountedRef.current) return;
			setBgJob(job);
			setEnqueuing(false);

			if (!isTerminalJobStatus(job.status)) {
				const ctrl = new AbortController();
				abortRef.current = ctrl;
				void pollJobUntilDone(job.id, {
					signal: ctrl.signal,
					intervalMs: 2000,
					onUpdate: (updated) => {
						if (mountedRef.current) setBgJob(updated);
					},
				})
					.then((finalJob) => {
						if (mountedRef.current) setBgJob(finalJob);
					})
					.catch((err) => {
						if (!mountedRef.current || (err instanceof Error && err.name === 'AbortError')) return;
						setBgError(err instanceof Error && err.message ? err.message : 'Unable to check background export status.');
					});
			}
		} catch (err) {
			if (!mountedRef.current) return;
			const msg = err instanceof Error && err.message ? err.message : 'Unable to start background export.';
			setBgError(msg);
			setEnqueuing(false);
			window.EEMTS_UI?.toast(msg, 'danger');
		}
	};

	const handleDownload = async () => {
		if (!bgJob) return;
		setDownloading(true);
		try {
			await downloadBackgroundJob(bgJob.id, bgJob.downloadFilename || `eemts-${resolvedEntity ?? 'records'}-${bgJob.id.slice(0, 8)}.csv`);
		} catch (err) {
			const msg = err instanceof Error && err.message ? err.message : 'Could not download export file.';
			if (mountedRef.current) setBgError(msg);
			window.EEMTS_UI?.toast(msg, 'danger');
		} finally {
			if (mountedRef.current) setDownloading(false);
		}
	};

	const handleCancel = async () => {
		if (!bgJob) return;
		setCancelling(true);
		try {
			abortRef.current?.abort();
			const updated = await cancelBackgroundJob(bgJob.id);
			if (mountedRef.current) setBgJob(updated);
		} catch (err) {
			const msg = err instanceof Error && err.message ? err.message : 'Could not cancel export job.';
			if (mountedRef.current) setBgError(msg);
			window.EEMTS_UI?.toast(msg, 'danger');
		} finally {
			if (mountedRef.current) setCancelling(false);
		}
	};

	const handleDismiss = () => {
		abortRef.current?.abort();
		setBgJob(null);
		setBgError('');
	};

	return (
		<>
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-4 tw-mb-4">
				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
					<h5 className="eemts-card-title tw-mb-0 tw-me-2">{tr(title)}</h5>
					<SearchField size="sm" className="eemts-rx-search-input" placeholder={searchPlaceholder} label={searchLabel} value={list.query} onChange={list.setQuery} />
					<SelectField
						size="sm"
						aria-label={tr('Filter by status')}
						value={list.status}
						onChange={list.setStatus}
						options={statusOptions.map((s) => ({ value: s, label: s === 'ALL' ? tr('All Statuses') : tr(s) }))}
					/>
				</div>
				<div className="tw-flex tw-flex-wrap tw-gap-2">
					<ColumnsMenu columns={columns} hidden={list.hidden} onToggle={list.toggleColumn} />
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" onClick={onExport}>
						<Icon name="download" className="eemts-icon-xs tw-me-1" /> {tr('Export CSV')}
					</button>
					{canBackgroundExport && (
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" disabled={enqueuing} onClick={() => void startBackgroundExport()}>
							<Icon name="download" className="eemts-icon-xs tw-me-1" /> {enqueuing ? tr('Queuing...') : tr('Export All (Background)')}
						</button>
					)}
					{add && (
						<button type="button" className={`eemts-ui-btn eemts-ui-btn-sm ${add.className}`} onClick={add.onClick}>
							<Icon name="plus" className="eemts-icon-xs tw-me-1" /> {tr(add.label)}
						</button>
					)}
				</div>
			</div>
			<BackgroundExportBanner
				job={bgJob}
				error={bgError}
				downloading={downloading}
				cancelling={cancelling}
				onDownload={() => void handleDownload()}
				onCancel={() => void handleCancel()}
				onDismiss={handleDismiss}
			/>
		</>
	);
}

/* ------------------------------------------------------------------ summary */

/** Labels are single strings so the legacy i18n pass and React never fight over text nodes. */
export function KpiStrip({ items }: { items: Array<{ key: string; value: number; label: string }> }) {
	return (
		<div className="tw-grid tw-grid-cols-12 tw-gap-2 tw-mb-4">
			{items.map((k) => (
				<div className="tw-col-span-6 md:tw-col-span-3" key={k.key}>
					<div className="eemts-mini-kpi">
						<div className="eemts-mini-kpi-val eemts-tabular">{fmt(k.value)}</div>
						<div className="eemts-mini-kpi-lbl">{tr(k.label)}</div>
					</div>
				</div>
			))}
		</div>
	);
}

export interface AlertPill<A extends string> {
	id: A;
	count: number;
	label: string;
	icon: IconName;
	tone: 'red' | 'orange' | 'green' | 'purple';
}

export function AlertPills<A extends string>({ pills, active, onToggle, groupLabel }: { pills: AlertPill<A>[]; active: A | 'ALL'; onToggle: (a: A | 'ALL') => void; groupLabel: string }) {
	return (
		<div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-4" role="group" aria-label={tr(groupLabel)}>
			{pills
				.filter((p) => p.count > 0)
				.map((p) => (
					<button
						key={p.id}
						type="button"
						className={`eemts-alert-pill eemts-alert-${p.tone}${active === p.id ? ' is-active' : ''}`}
						aria-pressed={active === p.id}
						onClick={() => onToggle(p.id)}
					>
						<Icon name={p.icon} className="eemts-icon-xs tw-me-1" /> {`${fmt(p.count)} ${tr(p.label)}`}
					</button>
				))}
			{active !== 'ALL' && (
				<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-link tw-no-underline tw-p-0 tw-ms-1" onClick={() => onToggle('ALL')}>
					{tr('Clear alert filter')}
				</button>
			)}
		</div>
	);
}

export function Pagination({ total, page, pageSize, onPage }: { total: number; page: number; pageSize: number; onPage: (p: number) => void }) {
	return (
		<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mt-4 eemts-ui-small">
			{total <= pageSize ? (
				<span className="tw-text-eemts-muted-text">{`${tr('Showing')} ${fmt(total)} ${tr(total === 1 ? 'record' : 'records')}`}</span>
			) : (
				<>
					<span className="tw-text-eemts-muted-text">
						{tr('Showing')} <strong>{`${fmt((page - 1) * pageSize + 1)}–${fmt(Math.min(total, page * pageSize))}`}</strong> {tr('of')} <strong>{fmt(total)}</strong>
					</span>
					<div className="eemts-ui-btn-group">
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" aria-label={tr('Previous page')} disabled={page <= 1} onClick={() => onPage(page - 1)}>
							{tr('« Prev')}
						</button>
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" disabled aria-current="page">{`${tr('Page')} ${fmt(page)} ${tr('of')} ${fmt(Math.max(1, Math.ceil(total / pageSize)))}`}</button>
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" aria-label={tr('Next page')} disabled={page * pageSize >= total} onClick={() => onPage(page + 1)}>
							{tr('Next »')}
						</button>
					</div>
				</>
			)}
		</div>
	);
}

export function EmptyRow({
	colSpan,
	label,
	onClear,
	hasFilters = true,
	emptyLabel,
	onAdd,
	addLabel,
}: {
	colSpan: number;
	label: string;
	onClear: () => void;
	hasFilters?: boolean;
	emptyLabel?: string;
	onAdd?: () => void;
	addLabel?: string;
}) {
	return (
		<tr>
			<td colSpan={colSpan} className="tw-text-center tw-text-eemts-muted-text tw-py-6">
				<div className="tw-mb-2">{hasFilters ? label : (emptyLabel ?? label)}</div>
				{hasFilters ? (
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" onClick={onClear}>
						{tr('Clear Search & Filters')}
					</button>
				) : onAdd && addLabel ? (
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary" onClick={onAdd}>
						<Icon name="plus" className="eemts-icon-xs tw-me-1" /> {addLabel}
					</button>
				) : null}
			</td>
		</tr>
	);
}

/* ------------------------------------------------------------------ rows */

/** Props for a <tr> that opens the record drawer, except when a control inside it is clicked. */
export function inspectableRow(type: RecordType, code: string, rowClass: string) {
	return {
		className: `${rowClass} eemts-inspectable-row`.trim(),
		'data-inspect-type': type,
		'data-inspect-code': code,
		onClick: (e: MouseEvent<HTMLTableRowElement>) => {
			if ((e.target as Element).closest('button, select, input, a, label')) return;
			getLegacy().actions.inspectRecord(type, code);
		},
	};
}

export function StatusCell({ status, badgeClass, row }: { status: string; badgeClass: string; row: RecordRow }) {
	return (
		<td className="tw-whitespace-nowrap">
			<span className={badgeClass}>{tr(status)}</span>
			{row.deletionRequested ? (
				<div className="tw-mt-1">
					<span className="eemts-ui-badge eemts-rx-delreq-badge">{tr('Deletion Requested')}</span>
				</div>
			) : null}
		</td>
	);
}

export function VerificationCell({ type, row, canApprove }: { type: RecordType; row: RecordRow; canApprove: boolean }) {
	const [value, setValue] = useState(row.approvalStatus || 'Pending Review');
	useEffect(() => setValue(row.approvalStatus || 'Pending Review'), [row.approvalStatus]);

	if (!canApprove) {
		return (
			<td className="col-verification">
				<span className="eemts-soft-badge">{tr(row.approvalStatus || 'Pending Review')}</span>
			</td>
		);
	}
	const change = async (next: string) => {
		const prev = value;
		setValue(next);
		try {
			await getLegacy().actions.setApproval(type, row.code, next);
		} catch (err) {
			setValue(prev);
			toastError(err, 'Unable to update verification.');
		}
	};
	return (
		<td className="col-verification">
			<select className="eemts-ui-control eemts-ui-select eemts-ui-control-sm" style={{ minWidth: 132 }} aria-label={`${tr('Verification for')} ${row.code}`} value={value} onChange={(e) => void change(e.target.value)}>
				{APPROVAL_OPTIONS.map((o) => (
					<option key={o} value={o}>
						{tr(o)}
					</option>
				))}
			</select>
		</td>
	);
}

export function StoriesCell({ type, row, canArchive }: { type: RecordType; row: RecordRow; canArchive: boolean }) {
	const [archived, setArchived] = useState(Boolean(row.commsArchived));
	useEffect(() => setArchived(Boolean(row.commsArchived)), [row.commsArchived]);
	const actions = getLegacy().actions;

	const change = async (next: boolean) => {
		setArchived(next);
		try {
			await actions.setArchived(type === 'workshop' ? 'ws' : 'impl', row.code, next);
		} catch (err) {
			setArchived(!next);
			toastError(err, 'Unable to update Comms review.');
		}
	};
	return (
		<td className="col-stories tw-whitespace-nowrap">
			<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" onClick={() => actions.openStories(type, row.code, row.programId)}>
				{`${tr('Stories')} (${fmt(Number(row.storyCount) || 0)})`}
			</button>
			{canArchive && (
				<input
					type="checkbox"
					className="eemts-ui-check eemts-rx-comms-check tw-ms-2"
					checked={archived}
					title={tr('Mark story reviewed by Comms')}
					aria-label={tr('Mark {code} story reviewed by Comms').replace('{code}', row.code)}
					onChange={(e) => void change(e.target.checked)}
				/>
			)}
		</td>
	);
}

export interface QuickStatus {
	label: string;
	nextStatus: string;
	title: string;
}

export function ActionsCell({ type, row, perms, quick, onEdit }: { type: RecordType; row: RecordRow; perms: RowPermissions; quick?: QuickStatus; onEdit: () => void }) {
	const actions = getLegacy().actions;
	const [busy, setBusy] = useState(false);
	const hasStory = (Number(row.storyCount) || 0) > 0;

	const runQuick = async (q: QuickStatus) => {
		setBusy(true);
		try {
			await actions.quickStatus(type, row.code, q.nextStatus);
		} finally {
			setBusy(false);
		}
	};

	let del: ReactNode = null;
	if (perms.deleteMode === 'review') {
		del = (
			<>
				<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-danger tw-me-1" title={tr('Approve Deletion')} aria-label={`${tr('Approve deletion of')} ${row.code}`} onClick={() => void actions.deleteRecord(type, row.code, hasStory)}>
					<Icon name="check" />
				</button>
				<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" title={tr('Decline Deletion')} aria-label={`${tr('Decline deletion of')} ${row.code}`} onClick={() => void actions.rejectDelete(type, row.code)}>
					<Icon name="x" />
				</button>
			</>
		);
	} else if (perms.deleteMode === 'delete') {
		del = (
			<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-danger-outline" title={tr('Delete row')} aria-label={`${tr('Delete')} ${row.code}`} onClick={() => void actions.deleteRecord(type, row.code, hasStory)}>
				<Icon name="trash" />
			</button>
		);
	} else if (perms.deleteMode === 'request') {
		del = (
			<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-danger-outline" title={tr('Request Deletion Approval')} aria-label={`${tr('Request deletion of')} ${row.code}`} onClick={() => void actions.requestDelete(type, row.code)}>
				<Icon name="trash" />
			</button>
		);
	}

	return (
		<td className="tw-whitespace-nowrap">
			{quick && (
				<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-green tw-me-1" title={tr(quick.title)} disabled={busy} onClick={() => void runQuick(quick)}>
					{busy ? tr('Saving...') : tr(quick.label)}
				</button>
			)}
			{perms.canEdit && (
				<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-me-1" title={tr('Edit')} aria-label={`${tr('Edit')} ${row.code}`} onClick={onEdit}>
					<Icon name="pencil" />
				</button>
			)}
			{del}
		</td>
	);
}

export function CustomFieldCell({ field, row }: { field: CustomFieldDef; row: RecordRow }) {
	const cfMap =
		row.customFields && typeof row.customFields === 'object' && !Array.isArray(row.customFields)
			? (row.customFields as Record<string, unknown>)
			: undefined;
	const text = formatCustomFieldValue(cfMap?.[field.fieldKey], field.fieldType);
	return (
		<td
			className={`col-cf col-cf-${field.fieldKey} eemts-ui-small`}
			translate={text === '—' || text === 'Yes' || text === 'No' ? undefined : 'no'}
		>
			{text === '—' ? <span className="tw-text-eemts-muted-text">—</span> : text}
		</td>
	);
}
