/**
 * Admin Console Background Jobs Panel (Wave G3).
 * Displays queued, running, and recent async jobs (CSV exports & multi-year rollup rebuilds),
 * triggers rollup rebuilds, supports cancellation and authenticated CSV downloads, and polls every 2s
 * while any job is active.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { fmt, tr, useLocaleVersion } from '../../i18n';
import {
	cancelBackgroundJob,
	downloadBackgroundJob,
	enqueueRebuildRollupsJob,
	isActiveJobStatus,
	listBackgroundJobs,
	type BackgroundJob,
	type BackgroundJobStatus,
} from '../../runtime/jobsClient';
import { Alert, Button } from '../../ui';

function errorMessage(err: unknown, fallback: string): string {
	return err instanceof Error && err.message ? err.message : fallback;
}

function statusBadgeClass(status: BackgroundJobStatus): string {
	if (status === 'done') return 'eemts-badge-green-soft';
	if (status === 'failed') return 'eemts-badge-red';
	if (status === 'cancelled') return 'eemts-soft-badge';
	return 'eemts-badge-blue';
}

function statusLabel(status: BackgroundJobStatus): string {
	if (status === 'queued') return 'Queued';
	if (status === 'running') return 'Running';
	if (status === 'done') return 'Done';
	if (status === 'failed') return 'Failed';
	return 'Cancelled';
}

function jobTypeLabel(job: BackgroundJob): string {
	return job.jobType === 'rebuild_rollups' ? 'Rebuild Rollups' : 'Export CSV';
}

function progressSummary(job: BackgroundJob): string {
	if (job.totalRows > 0) {
		return `${job.progressPct}% · ${fmt(job.processedRows)} / ${fmt(job.totalRows)}`;
	}
	return `${job.progressPct}%`;
}

export interface BackgroundJobsPanelProps {
	canRebuildRollups?: boolean;
	active?: boolean;
}

export function BackgroundJobsPanel({ canRebuildRollups = true, active = true }: BackgroundJobsPanelProps) {
	useLocaleVersion();
	const [jobs, setJobs] = useState<BackgroundJob[]>([]);
	const [loading, setLoading] = useState(true);
	const [hasLoaded, setHasLoaded] = useState(false);
	const [loadError, setLoadError] = useState('');
	const [rebuilding, setRebuilding] = useState(false);
	const [cancellingId, setCancellingId] = useState<string | null>(null);
	const [downloadingId, setDownloadingId] = useState<string | null>(null);
	const mountedRef = useRef(true);
	const seqRef = useRef(0);

	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
		};
	}, []);

	const fetchJobs = useCallback(async (showSpinner: boolean) => {
		const mine = ++seqRef.current;
		if (showSpinner) setLoading(true);
		try {
			const list = await listBackgroundJobs();
			if (!mountedRef.current || mine !== seqRef.current) return;
			setJobs(list);
			setHasLoaded(true);
			setLoadError('');
		} catch (err) {
			if (!mountedRef.current || mine !== seqRef.current) return;
			setLoadError(errorMessage(err, 'Unable to load background jobs.'));
		} finally {
			if (mountedRef.current && mine === seqRef.current) {
				setLoading(false);
			}
		}
	}, []);

	useEffect(() => {
		if (!active) return;
		void fetchJobs(true);
	}, [active, fetchJobs]);

	const hasActiveJobs = jobs.some((j) => isActiveJobStatus(j.status));

	useEffect(() => {
		if (!active || !hasActiveJobs) return;
		const timer = window.setTimeout(() => {
			void fetchJobs(false);
		}, 2000);
		return () => window.clearTimeout(timer);
	}, [active, hasActiveJobs, jobs, fetchJobs]);

	const handleRebuildRollups = async () => {
		setRebuilding(true);
		try {
			const job = await enqueueRebuildRollupsJob();
			if (!mountedRef.current) return;
			setJobs((cur) => [job, ...cur.filter((j) => j.id !== job.id)]);
			setHasLoaded(true);
			setLoadError('');
			window.EEMTS_UI?.toast('Rollup rebuild queued.', 'success');
		} catch (err) {
			window.EEMTS_UI?.toast(errorMessage(err, 'Could not queue rollup rebuild.'), 'danger');
		} finally {
			if (mountedRef.current) setRebuilding(false);
		}
	};

	const handleCancel = async (job: BackgroundJob) => {
		setCancellingId(job.id);
		try {
			const updated = await cancelBackgroundJob(job.id);
			if (!mountedRef.current) return;
			setJobs((cur) => cur.map((j) => (j.id === job.id ? updated : j)));
			window.EEMTS_UI?.toast('Background job cancelled.', 'info');
		} catch (err) {
			window.EEMTS_UI?.toast(errorMessage(err, 'Could not cancel background job.'), 'danger');
		} finally {
			if (mountedRef.current) setCancellingId(null);
		}
	};

	const handleDownload = async (job: BackgroundJob) => {
		setDownloadingId(job.id);
		try {
			await downloadBackgroundJob(job.id, job.downloadFilename || `eemts-export-${job.id.slice(0, 8)}.csv`);
		} catch (err) {
			window.EEMTS_UI?.toast(errorMessage(err, 'Could not download export file.'), 'danger');
		} finally {
			if (mountedRef.current) setDownloadingId(null);
		}
	};

	return (
		<div className="eemts-card tw-p-4 md:tw-p-6">
			<div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3 tw-mb-4">
				<div>
					<h6 className="eemts-card-title tw-mb-1">{tr('Background Jobs')}</h6>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-0">
						{tr('Monitor async CSV exports and multi-year rollup rebuilds.')}
					</p>
				</div>
				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
					<Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => void fetchJobs(true)}>
						<Icon name="refresh" className="eemts-icon-xs tw-me-1" /> {tr('Refresh')}
					</Button>
					{canRebuildRollups && (
						<Button type="button" variant="primary" size="sm" disabled={rebuilding} onClick={() => void handleRebuildRollups()}>
							<Icon name="layers" className="eemts-icon-xs tw-me-1" /> {rebuilding ? tr('Queuing...') : tr('Rebuild Rollups')}
						</Button>
					)}
				</div>
			</div>

			{loadError && (
				<Alert tone="danger" className="tw-mb-3">
					<div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2">
						<span>{loadError}</span>
						<Button type="button" variant="outline" size="sm" onClick={() => void fetchJobs(true)}>
							{tr('Retry')}
						</Button>
					</div>
				</Alert>
			)}

			{loading && !hasLoaded ? (
				<div className="tw-py-2" aria-busy="true" aria-label="Loading background jobs">
					<div className="eemts-skel tw-mb-2" style={{ width: '40%' }} />
					<div className="eemts-skel tw-mb-2" style={{ width: '100%', height: 42 }} />
					<div className="eemts-skel" style={{ width: '100%', height: 42 }} />
				</div>
			) : jobs.length === 0 ? (
				!loadError ? (
					<p className="tw-text-eemts-muted-text eemts-ui-small tw-mb-0">{tr('No background jobs have been queued yet.')}</p>
				) : null
			) : (
				<div className="eemts-ui-table-wrap">
					<table className="eemts-ui-table eemts-airy-table tw-align-middle tw-mb-0 eemts-ui-small">
						<thead>
							<tr>
								<th>{tr('Job')}</th>
								<th>{tr('Scope')}</th>
								<th>{tr('Status')}</th>
								<th>{tr('Progress')}</th>
								<th className="tw-text-end">{tr('Actions')}</th>
							</tr>
						</thead>
						<tbody>
							{jobs.map((job) => {
								const typeText = tr(jobTypeLabel(job));
								const barMod = job.status === 'done' ? ' is-done' : job.status === 'failed' ? ' is-failed' : '';
								return (
									<tr key={job.id}>
										<td>
											<div className="tw-font-semibold tw-text-eemts-text">{typeText}</div>
											<div className="tw-text-fs-xs tw-text-eemts-muted-text">
												<code>{job.id.slice(0, 8)}</code>
												{job.createdByEmail ? (
													<>
														{' · '}
														<span translate="no">{job.createdByEmail}</span>
													</>
												) : null}
											</div>
											{job.status === 'failed' && job.errorMessage ? (
												<div className="eemts-rx-danger-text tw-text-fs-xs tw-mt-1">{job.errorMessage}</div>
											) : null}
										</td>
										<td translate="no">{job.nationScope || tr('Global')}</td>
										<td className="tw-whitespace-nowrap">
											<span className={statusBadgeClass(job.status)}>{tr(statusLabel(job.status))}</span>
										</td>
										<td>
											<div className="eemts-job-progress-wrap">
												<div
													className="eemts-job-progress"
													role="progressbar"
													aria-valuenow={job.progressPct}
													aria-valuemin={0}
													aria-valuemax={100}
													aria-label={`${typeText} progress`}
												>
													<div className={`eemts-job-progress-bar${barMod}`} style={{ width: `${job.progressPct}%` }} />
												</div>
												<div className="tw-text-fs-xs tw-text-eemts-muted-text eemts-tabular tw-mt-1">{progressSummary(job)}</div>
											</div>
										</td>
										<td className="tw-text-end tw-whitespace-nowrap">
											{job.status === 'done' && job.hasDownload ? (
												<Button
													type="button"
													variant="outline"
													size="sm"
													disabled={downloadingId === job.id}
													onClick={() => void handleDownload(job)}
												>
													<Icon name="download" className="eemts-icon-xs tw-me-1" />
													{downloadingId === job.id ? tr('Downloading...') : tr('Download CSV')}
												</Button>
											) : isActiveJobStatus(job.status) ? (
												<button
													type="button"
													className="eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-danger-outline"
													disabled={cancellingId === job.id}
													onClick={() => void handleCancel(job)}
												>
													{cancellingId === job.id ? tr('Cancelling...') : tr('Cancel')}
												</button>
											) : (
												<span className="tw-text-eemts-muted-text">—</span>
											)}
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}
