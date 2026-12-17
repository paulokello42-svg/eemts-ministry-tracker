/**
 * Automated Data Quality, Anomaly Detection & Completeness Scorecard card (v6.12.0 Wave D, Items #2 & #6).
 */
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { tr } from '../../i18n';
import { apiFetch, apiPost } from '../../legacy';
import { useLegacyState } from '../../useLegacyState';
import { Button } from '../../ui';

export interface DqPillars {
	storyCompleteness: number;
	fieldCompleteness: number;
	reportingTimeliness: number;
	dataIntegrity: number;
}

export interface DqNationScore {
	nationId: number;
	nationName: string;
	overallScore: number;
	grade: string;
	recordCount: number;
	openAnomalies: number;
	pillars: DqPillars;
}

export interface DqAnomaly {
	id?: number;
	nationId: number;
	entityType: string;
	entityRef: string;
	ruleCode: string;
	severity: 'high' | 'medium' | 'low' | string;
	title: string;
	status?: string;
}

export interface DqDuplicatePair {
	nationId: number;
	churchA: { id: number; name: string; city: string };
	churchB: { id: number; name: string; city: string };
	similarity: number;
	reason: string;
}

export interface DqScorecardPayload {
	success?: boolean;
	scorecard: {
		overall: {
			overallScore: number;
			grade: string;
			recordCount: number;
			openAnomalies: number;
			pillars: DqPillars;
		};
		byNation: DqNationScore[];
	};
	anomalies: DqAnomaly[];
	duplicates: DqDuplicatePair[];
}

export function DataQualityScorecardCard() {
	const activeNation = useLegacyState((s) => s.activeNation);
	const ctx = useLegacyState((s) => s.context);
	const canResolve = Boolean(ctx?.isAdmin || ctx?.canEnterRecords || ctx?.isContinentalCommsOrAdmin);

	const [data, setData] = useState<DqScorecardPayload | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');
	const [tab, setTab] = useState<'nations' | 'anomalies' | 'duplicates'>('nations');
	const [busyId, setBusyId] = useState<number | null>(null);

	const load = useCallback(async (rescan = false) => {
		setLoading(true);
		setError('');
		try {
			const params = new URLSearchParams();
			if (activeNation && activeNation !== 'ALL_REGION') params.set('nation', activeNation);
			params.set('rescan', rescan ? '1' : '0');
			const res = await apiFetch<DqScorecardPayload>(`/quality/scorecard?${params.toString()}`);
			setData(res);
		} catch (e) {
			setError(e instanceof Error ? e.message : 'Unable to load Data Quality Scorecard.');
		} finally {
			setLoading(false);
		}
	}, [activeNation]);

	useEffect(() => {
		void load(false);
	}, [load]);

	const handleAnomalyStatus = async (id: number, status: 'resolved' | 'dismissed') => {
		setBusyId(id);
		try {
			await apiPost(`/quality/anomalies/${id}/status`, { status });
			window.EEMTS_UI?.toast(`Flag #${id} marked as ${status}.`, 'success');
			await load(false);
		} catch (e) {
			window.EEMTS_UI?.toast(e instanceof Error ? e.message : 'Could not update flag.', 'danger');
		} finally {
			setBusyId(null);
		}
	};

	const overall = data?.scorecard?.overall;
	const pillars: Array<{ label: string; pct: number }> = overall
		? [
				{ label: tr('Story Completeness'), pct: overall.pillars.storyCompleteness },
				{ label: tr('Field Completeness'), pct: overall.pillars.fieldCompleteness },
				{ label: tr('Reporting Timeliness'), pct: overall.pillars.reportingTimeliness },
				{ label: tr('Data Integrity'), pct: overall.pillars.dataIntegrity },
			]
		: [];

	const anomalies = data?.anomalies ?? [];
	const duplicates = data?.duplicates ?? [];
	const byNation = data?.scorecard?.byNation ?? [];

	return (
		<div className="eemts-card tw-p-6 tw-mb-6">
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-start tw-gap-3 tw-mb-4">
				<div>
					<h6 className="eemts-card-title tw-mb-1 tw-inline-flex tw-items-center tw-gap-2">
						<Icon name="shieldCheck" className="eemts-icon-sm eemts-text-blue" />
						<span>{tr('Data Quality & Completeness Scorecard')}</span>
					</h6>
					<div className="eemts-card-sub">
						{tr('Automated detection for outlier ratios, date anomalies, overdue reports, missing stories, and duplicate churches.')}
					</div>
				</div>
				<div className="tw-flex tw-items-center tw-gap-2">
					{overall ? (
						<span className="eemts-soft-badge">
							{`${tr('Grade')} ${overall.grade} · ${overall.overallScore}/100`}
						</span>
					) : null}
					<Button variant="outline" size="sm" onClick={() => void load(canResolve)} disabled={loading}>
						<Icon name="refresh" className="eemts-icon-xs" />
						<span>{canResolve ? tr('Re-scan') : tr('Refresh')}</span>
					</Button>
				</div>
			</div>

			{loading && !data ? (
				<div className="eemts-ui-skeleton tw-h-40 tw-w-full" aria-busy="true" aria-label={tr('Loading scorecard')} />
			) : error ? (
				<div className="eemts-ui-alert eemts-ui-alert-danger tw-p-4" role="alert">
					{error}
				</div>
			) : !overall ? (
				<div className="tw-text-center tw-text-eemts-muted-text tw-py-6">
					{tr('No quality scorecard records found for the active scope.')}
				</div>
			) : (
				<>
					{/* 4 Completeness Pillars */}
					<div className="tw-grid tw-grid-cols-12 tw-gap-3 tw-mb-4">
						{pillars.map((p) => (
							<div key={p.label} className="tw-col-span-12 sm:tw-col-span-6 lg:tw-col-span-3 eemts-profile-card tw-p-3">
								<div className="tw-flex tw-justify-between tw-items-baseline tw-mb-1">
									<span className="eemts-ui-small tw-text-eemts-muted-text">{p.label}</span>
									<span className="tw-font-semibold tw-text-eemts-text">{`${p.pct}%`}</span>
								</div>
								<div className="eemts-runway-track" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100}>
									<div className={`eemts-runway-fill${p.pct < 70 ? ' is-low' : ''}`} style={{ width: `${p.pct}%` }} />
								</div>
							</div>
						))}
					</div>

					{/* View tabs */}
					<div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-4" role="tablist" aria-label={tr('Quality views')}>
						<button
							type="button"
							role="tab"
							aria-selected={tab === 'nations'}
							className={`eemts-ui-btn eemts-ui-btn-sm ${tab === 'nations' ? 'eemts-btn-primary' : 'eemts-btn-outline'}`}
							onClick={() => setTab('nations')}
						>
							{`${tr('Nation Scorecard')} (${byNation.length})`}
						</button>
						<button
							type="button"
							role="tab"
							aria-selected={tab === 'anomalies'}
							className={`eemts-ui-btn eemts-ui-btn-sm ${tab === 'anomalies' ? 'eemts-btn-primary' : 'eemts-btn-outline'}`}
							onClick={() => setTab('anomalies')}
						>
							{`${tr('Anomalies')} (${anomalies.filter((a) => !a.status || a.status === 'open').length})`}
						</button>
						<button
							type="button"
							role="tab"
							aria-selected={tab === 'duplicates'}
							className={`eemts-ui-btn eemts-ui-btn-sm ${tab === 'duplicates' ? 'eemts-btn-primary' : 'eemts-btn-outline'}`}
							onClick={() => setTab('duplicates')}
						>
							{`${tr('Duplicate Churches')} (${duplicates.length})`}
						</button>
					</div>

					{tab === 'nations' ? (
						<div className="eemts-ui-table-wrap">
							<table className="eemts-ui-table tw-mb-0">
								<thead>
									<tr>
										<th>{tr('Nation')}</th>
										<th className="tw-text-center">{tr('Grade')}</th>
										<th className="tw-text-center">{tr('Score')}</th>
										<th className="tw-text-center">{tr('Stories')}</th>
										<th className="tw-text-center">{tr('Fields')}</th>
										<th className="tw-text-center">{tr('Timely')}</th>
										<th className="tw-text-end">{tr('Open Flags')}</th>
									</tr>
								</thead>
								<tbody>
									{byNation.slice(0, 25).map((n) => (
										<tr key={n.nationId}>
											<td className="tw-font-semibold">{n.nationName}</td>
											<td className="tw-text-center">
												<span className="eemts-soft-badge">{n.grade}</span>
											</td>
											<td className="tw-text-center">{`${n.overallScore}%`}</td>
											<td className="tw-text-center">{`${n.pillars.storyCompleteness}%`}</td>
											<td className="tw-text-center">{`${n.pillars.fieldCompleteness}%`}</td>
											<td className="tw-text-center">{`${n.pillars.reportingTimeliness}%`}</td>
											<td className="tw-text-end">{n.openAnomalies}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					) : tab === 'anomalies' ? (
						anomalies.length === 0 ? (
							<div className="tw-text-center tw-text-eemts-muted-text tw-py-6">
								{tr('No active data quality anomalies detected.')}
							</div>
						) : (
							<div className="tw-flex tw-flex-col tw-gap-2">
								{anomalies.slice(0, 30).map((a, idx) => (
									<div key={a.id ?? `${a.entityRef}-${a.ruleCode}-${idx}`} className="eemts-profile-card tw-p-3 tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-3">
										<div>
											<div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
												<span className="eemts-soft-badge">{String(a.severity).toUpperCase()}</span>
												<span className="tw-font-semibold tw-text-eemts-text">{a.entityRef}</span>
												{a.status && a.status !== 'open' ? <span className="eemts-ui-small tw-text-eemts-muted-text">{`(${a.status})`}</span> : null}
											</div>
											<div className="eemts-ui-small tw-text-eemts-muted-text">{a.title}</div>
										</div>
										{canResolve && a.id && (!a.status || a.status === 'open') ? (
											<div className="tw-flex tw-gap-2">
												<Button variant="outline" size="sm" disabled={busyId === a.id} onClick={() => void handleAnomalyStatus(a.id!, 'resolved')}>
													{tr('Resolve')}
												</Button>
												<Button variant="outline" size="sm" disabled={busyId === a.id} onClick={() => void handleAnomalyStatus(a.id!, 'dismissed')}>
													{tr('Dismiss')}
												</Button>
											</div>
										) : null}
									</div>
								))}
							</div>
						)
					) : duplicates.length === 0 ? (
						<div className="tw-text-center tw-text-eemts-muted-text tw-py-6">
							{tr('No potential duplicate churches found.')}
						</div>
					) : (
						<div className="tw-flex tw-flex-col tw-gap-2">
							{duplicates.slice(0, 25).map((d, idx) => (
								<div key={`${d.churchA.id}-${d.churchB.id}-${idx}`} className="eemts-profile-card tw-p-3 tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2">
									<div>
										<div className="tw-font-semibold tw-text-eemts-text">
											{`${d.churchA.name}  ↔  ${d.churchB.name}`}
										</div>
										<div className="eemts-ui-small tw-text-eemts-muted-text">
											{`${d.reason} (${d.similarity}% similarity)`}
										</div>
									</div>
									<span className="eemts-soft-badge">{`${d.similarity}%`}</span>
								</div>
							))}
						</div>
					)}
				</>
			)}
		</div>
	);
}
