/**
 * Slide-over Record Detail & Cohort Breakdown Drawer.
 * Replaces legacy Bootstrap Offcanvas #eemtsRecordDetailDrawer + openRecordDetailDrawer +
 * window.EEMTS_Drilldown in state.js + portal-shell.php.
 */
import type { ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { NationBadge } from '../components/NationBadge';
import { fmt, tr, useLocaleVersion } from '../i18n';
import { getLegacy, type DrilldownSpec, type RecordType } from '../legacy';
import { monthNumberOf } from '../screens/analytics/model';
import { Button, Drawer } from '../ui';
import { useLegacyState } from '../useLegacyState';

export type DrawerView =
	| { view: 'record'; type: RecordType; code: string }
	| { view: 'cohort'; spec: DrilldownSpec };

interface RecordDetailDrawerProps {
	current: DrawerView | null;
	canGoBack: boolean;
	onBack: () => void;
	onInspectRecord: (type: RecordType, code: string) => void;
	onClose: () => void;
}

function RecordRowCard({
	recType,
	row,
	extraSub,
	actionBadge,
	onClick,
}: {
	recType: RecordType;
	row: Record<string, unknown>;
	extraSub?: string;
	actionBadge?: ReactNode;
	onClick: () => void;
}) {
	const isW = recType === 'workshop';
	const code = String(row.code || '');
	const primaryTitle = String((isW ? row.host : row.church) || row.location || code);
	const dtLabel = isW ? String(row.startDate || '—') : `${tr('Sem')} ${String(row.semester || '1')} · ${String(row.startDate || '—')}`;
	const status = String(row.status || '');

	return (
		<button
			type="button"
			className="tw-p-4 tw-rounded-eemts-pill eemts-drawer-subcard tw-flex tw-justify-between tw-items-center tw-gap-2 eemts-dd-rec-item tw-w-full tw-text-start tw-border-0"
			onClick={onClick}
		>
			<div className="tw-min-w-0">
				<div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
					<span className="tw-font-semibold eemts-ui-small eemts-text-blue eemts-tabular tw-shrink-0">{code}</span>
					<span className="eemts-ui-small tw-font-semibold tw-text-eemts-text tw-truncate" translate="no">{primaryTitle}</span>
				</div>
				<div className="tw-text-eemts-muted-text tw-truncate tw-text-fs-xs">
					{`${String(row.nation || '')} · ${String(row.programName || '')} · ${dtLabel}${extraSub ? ` · ${extraSub}` : ''}`}
				</div>
			</div>
			<div className="tw-flex tw-items-center tw-gap-2 tw-shrink-0">
				{actionBadge ?? <span className="eemts-soft-badge">{tr(status)}</span>}
				<Icon name="chevronRight" className="eemts-icon-xs tw-text-eemts-muted-text" />
			</div>
		</button>
	);
}

function DetailRow({ label, value, border = true, valueClass }: { label: string; value: ReactNode; border?: boolean; valueClass?: string }) {
	return (
		<div
			className={`tw-flex tw-justify-between tw-items-center tw-py-1 tw-gap-2${
				border ? ' tw-border-0 tw-border-b tw-border-solid tw-border-eemts-border' : ''
			}`}
		>
			<span className="tw-text-eemts-muted-text eemts-ui-small">{label}</span>
			<strong className={`eemts-ui-small tw-text-end ${valueClass ?? ''}`}>{value}</strong>
		</div>
	);
}

function localIsoDate(d: Date): string {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function applyProgramFilter(programId: number | string): void {
	const pSel = document.getElementById('filter-program') as HTMLSelectElement | null;
	if (pSel) {
		pSel.value = String(programId);
		pSel.dispatchEvent(new Event('change'));
	}
}

export function RecordDetailDrawer({ current, canGoBack, onBack, onInspectRecord, onClose }: RecordDetailDrawerProps) {
	useLocaleVersion();
	const workshops = useLegacyState((s) => s.workshops);
	const implementations = useLegacyState((s) => s.implementations);
	const programs = useLegacyState((s) => s.programs);
	const context = useLegacyState((s) => s.context);
	const strategicPlan = useLegacyState((s) => s.strategicPlan ?? null);
	const inventory = useLegacyState((s) => s.inventory);
	const activeProgramId = useLegacyState((s) => s.activeProgramId);
	const activeNation = useLegacyState((s) => s.activeNation);

	if (!current) return null;

	const legacy = getLegacy();

	let eyebrow = '';
	let title = tr('Record Details');
	let body: ReactNode = null;
	let footer: ReactNode = null;

	if (current.view === 'record') {
		const isWs = current.type === 'workshop';
		const row = (isWs ? workshops : implementations).find((r) => String(r.code || '') === current.code);
		if (!row) {
			eyebrow = tr(isWs ? 'TRAINING WORKSHOP DETAILS' : 'CHURCH IMPLEMENTATION DETAILS');
			title = current.code;
			body = <div className="eemts-ui-small tw-text-eemts-muted-text">{tr('Record is not in the current view.')}</div>;
			footer = (
				<Button variant="outline" size="sm" onClick={onClose}>
					{tr('Close')}
				</Button>
			);
		} else {
			const editableNations = Array.isArray(context?.editableNations) ? (context.editableNations as string[]) : [];
			const isAdmin = Boolean(context?.isAdmin);
			const myEmail = String(context?.email || '').toLowerCase().trim();
			const ndNations = Array.isArray(context?.ndNations) ? (context.ndNations as string[]) : [];
			const isContCommsOrAdmin = Boolean(context?.isContinentalCommsOrAdmin);
			const nation = String(row.nation || '');
			const inEditableNation = isAdmin || editableNations.includes(nation);
			const isOwner = myEmail !== '' && String(row.createdByEmail || '').toLowerCase() === myEmail;
			const canEditRow =
				inEditableNation &&
				Boolean(context?.canEnterRecords) &&
				(isAdmin || isContCommsOrAdmin || ndNations.includes(nation) || isOwner);
			const hfkRow = legacy.isHfkRecord(row);
			const hostName = String(isWs ? row.host || '' : row.church || '');

			const dhChurches = Array.isArray(window.EEMTS_DEEP_HIERARCHY?.churches) ? window.EEMTS_DEEP_HIERARCHY.churches : [];
			const matchedChurch =
				Number(row.churchId || 0) > 0
					? dhChurches.find((c) => Number(c.id) === Number(row.churchId)) || { id: Number(row.churchId) }
					: dhChurches.find(
							(c) =>
								String(c.nation_name || '').toLowerCase() === nation.toLowerCase() &&
								String(c.name || '').toLowerCase() === hostName.toLowerCase(),
						);
			const churchProfileId = matchedChurch ? Number(matchedChurch.id) : 0;

			eyebrow = tr(isWs ? 'TRAINING WORKSHOP DETAILS' : 'CHURCH IMPLEMENTATION DETAILS');
			title = `${String(row.code || '')} — ${hostName || String(row.location || '')}`;

			const matSummaryText = isWs
				? hfkRow
					? `${tr('TB Used')}: ${fmt(Number(row.tbUsed || 0))} · ${tr('AB Used')}: ${fmt(Number(row.abUsed || 0))} · ${tr('AB Impl')}: ${fmt(Number(row.abImpl || 0))}`
					: `${tr('National Books Given')}: ${fmt(Number(row.tbUsed || 0) + Number(row.abUsed || 0))} · ${tr('Paid by Trainee')}: ${fmt(Number(row.traineePaidBooks || 0))}`
				: hfkRow
					? `${tr('ABs Issued')}: ${fmt(Number(row.abIssued || 0))} · ${tr('ABs Used')}: ${fmt(Number(row.abUsed || 0))}`
					: row.materialsIssuedByNational === 'Yes' || Number(row.abIssued || 0) > 0
						? `${tr('Yes')} — ${fmt(Number(row.abIssued || 0))} ${tr('book(s) issued by National Ministry')}`
						: tr('No (Local Church / Self-Funded)');

			const reasonText = String(isWs ? row.cancelReason || '' : row.haltReason || '');
			const hasContact = !isWs && Boolean(row.coordName || row.coordPhone || row.coordEmail);

			body = (
				<>
					<div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-4">
						<NationBadge nation={nation} />
						<span className="eemts-soft-badge">{tr(String(row.programName || ''))}</span>
						<span className="eemts-badge-blue">{tr(String(row.status || ''))}</span>
						<span className="eemts-soft-badge">{`${tr('Verification')}: ${tr(String(row.approvalStatus || 'Pending Review'))}`}</span>
					</div>

					<div className="tw-grid tw-grid-cols-12 tw-gap-2 tw-mb-4">
						{isWs ? (
							<>
								<div className="tw-col-span-6">
									<div className="eemts-mini-kpi">
										<div className="eemts-mini-kpi-val eemts-tabular">{fmt(Number(row.churches || 0))}</div>
										<div className="eemts-mini-kpi-lbl">{tr('Churches Trained')}</div>
									</div>
								</div>
								<div className="tw-col-span-6">
									<div className="eemts-mini-kpi">
										<div className="eemts-mini-kpi-val eemts-tabular">{fmt(Number(row.participants || 0))}</div>
										<div className="eemts-mini-kpi-lbl">{tr('Trainees Equipped')}</div>
									</div>
								</div>
							</>
						) : (
							<>
								<div className="tw-col-span-4">
									<div className="eemts-mini-kpi">
										<div className="eemts-mini-kpi-val eemts-tabular">{fmt(Number(row.targetChildren || 0))}</div>
										<div className="eemts-mini-kpi-lbl">{tr('Target')}</div>
									</div>
								</div>
								<div className="tw-col-span-4">
									<div className="eemts-mini-kpi">
										<div className="eemts-mini-kpi-val eemts-tabular">{fmt(Number(row.actualEnrolled || 0))}</div>
										<div className="eemts-mini-kpi-lbl">{tr('Enrolled')}</div>
									</div>
								</div>
								<div className="tw-col-span-4">
									<div className="eemts-mini-kpi">
										<div className="eemts-mini-kpi-val eemts-tabular">
											{fmt(row.status === 'Graduated' ? Number(row.gradChildren || 0) : 0)}
										</div>
										<div className="eemts-mini-kpi-lbl">{tr('Graduations')}</div>
									</div>
								</div>
							</>
						)}
					</div>

					<div className="tw-p-4 tw-rounded-eemts-pill tw-mb-4 eemts-drawer-card">
						<div className="tw-flex tw-justify-between tw-items-center tw-py-1 tw-border-0 tw-border-b tw-border-solid tw-border-eemts-border tw-gap-2">
							<span className="tw-text-eemts-muted-text eemts-ui-small">{tr('Host Church / Org')}</span>
							<div className="tw-text-end">
								<strong className="eemts-ui-small tw-block" translate="no">{hostName || '—'}</strong>
								{churchProfileId > 0 && (
									<button
										type="button"
										className="tw-bg-transparent tw-border-0 tw-p-0 tw-font-semibold eemts-text-blue tw-cursor-pointer tw-text-fs-xs"
										onClick={() => {
											onClose();
											if (window.EEMTS_ReactOverlays?.openChurchProfile(churchProfileId)) return;
											window.EEMTS_GovernanceHub?.openChurchProfile?.(churchProfileId);
										}}
									>
										{tr('View 360° Church Profile')} &rarr;
									</button>
								)}
							</div>
						</div>
						<DetailRow label={tr('Location')} value={String(row.location || '—')} />
						<DetailRow label={tr('Start Date')} value={String(row.startDate || '—')} valueClass="eemts-tabular" />
						<DetailRow
							label={tr(isWs ? 'End Date' : 'Graduation Date')}
							value={String((isWs ? row.endDate : row.distDate) || '—')}
							valueClass="eemts-tabular"
						/>
						{!isWs && (
							<DetailRow
								label={tr('Current Semester')}
								value={`${tr('Semester')} ${String(row.semester || '1')}${row.curriculumLevelName ? ` (${String(row.curriculumLevelName)})` : ''}`}
							/>
						)}
						{!isWs && Boolean(row.sourceWorkshopCode) && (
							<DetailRow label={tr('Originating Workshop')} value={String(row.sourceWorkshopCode)} valueClass="eemts-text-blue" />
						)}
						<DetailRow label={tr('Material Language')} value={String(row.language || 'English (US)')} />
						<DetailRow
							label={tr('Materials')}
							value={matSummaryText}
							valueClass="eemts-tabular"
							border={!isWs || Boolean(reasonText)}
						/>
						{!isWs && (
							<DetailRow
								label={tr('Continuing Next Semester')}
								value={row.continuing ? tr(String(row.continuing)) : '—'}
								border={Boolean(reasonText)}
							/>
						)}
						{reasonText && (
							<div className="tw-pt-2">
								<div className="tw-text-eemts-muted-text eemts-ui-small tw-mb-1">
									{tr(isWs ? 'Notes / Reason' : 'Halt / No-Continue Reason')}
								</div>
								<div className="eemts-ui-small tw-text-eemts-text" translate="no">{reasonText}</div>
							</div>
						)}
					</div>

					{hasContact && (
						<div className="tw-p-4 tw-rounded-eemts-pill tw-mb-4 eemts-drawer-subcard">
							<div className="eemts-section-eyebrow tw-mb-1">{tr('TEACHER / LOCAL COORDINATOR')}</div>
							<div className="tw-font-semibold tw-text-eemts-text" translate="no">{String(row.coordName || tr('Coordinator'))}</div>
							<div className="eemts-ui-small tw-text-eemts-muted-text" translate="no">
								{[row.coordPhone, row.coordEmail].filter(Boolean).map(String).join(' · ')}
							</div>
						</div>
					)}
				</>
			);

			footer = (
				<>
					<div className="tw-flex tw-items-center tw-gap-2">
						<Button
							variant="outline"
							size="sm"
							onClick={() => {
								onClose();
								legacy.actions.openStories(current.type, String(row.code || ''), Number(row.programId) || 0);
							}}
						>
							<Icon name="camera" className="eemts-icon-xs tw-me-1" /> {`${tr('Stories')} (${Number(row.storyCount || 0)})`}
						</Button>
						<Button
							variant="outline"
							size="sm"
							title={tr('Share Record')}
							aria-label={tr('Share Record')}
							onClick={() => {
								window.EEMTS_UI?.shareContent?.({
									title: `${String(row.code || '')} — ${hostName || String(row.location || '')}`,
									text: `${String(row.programName || '')} (${nation}) · ${String(row.status || '')}`,
									url: window.location.href,
								});
							}}
						>
							<Icon name="share2" className="eemts-icon-xs" />
						</Button>
					</div>
					{canEditRow && (
						<Button
							variant="primary"
							size="sm"
							onClick={() => {
								onClose();
								if (isWs) legacy.actions.editWorkshop(String(row.code || ''));
								else legacy.actions.editImplementation(String(row.code || ''));
							}}
						>
							<Icon name="pencil" className="eemts-icon-xs tw-me-1" /> {tr('Edit Record')}
						</Button>
					)}
				</>
			);
		}
	} else {
		const spec = current.spec;
		const wsTimed = legacy.filterByTimeframe(workshops, 'startDate', 'endDate');
		const implTimed = legacy.filterByTimeframe(implementations, 'startDate', 'distDate');
		const activeWs = wsTimed.filter((w) => w.status !== 'Cancelled');
		const completedWs = activeWs.filter((w) => w.status === 'Completed');
		const labels = legacy.getCategoryLabels();
		const canEnter = Boolean(context?.canEnterRecords || context?.isAdmin);

		if (spec.kind === 'kpi') {
			const k = spec.kpiKey;
			const byProg: Record<string, { count: number; metric: number }> = {};
			if (k === 'ws' || k === 'ldr' || k === 'chr') {
				const srcList = k === 'ws' ? activeWs : completedWs;
				srcList.forEach((w) => {
					const pn = String(w.programName || 'EE Training');
					if (!byProg[pn]) byProg[pn] = { count: 0, metric: 0 };
					byProg[pn]!.count += 1;
					byProg[pn]!.metric += k === 'ws' ? 1 : k === 'ldr' ? Number(w.participants) || 0 : Number(w.churches) || 0;
				});
			} else {
				implTimed.forEach((im) => {
					if (im.status === 'Halted') return;
					const pn = String(im.programName || 'EE Training');
					if (!byProg[pn]) byProg[pn] = { count: 0, metric: 0 };
					byProg[pn]!.count += 1;
					byProg[pn]!.metric +=
						im.status === 'Graduated'
							? Number(im.gradChildren) || 0
							: im.status === 'Currently Ongoing'
								? Number(im.targetChildren) || 0
								: 0;
				});
			}
			const titles: Record<'ws' | 'ldr' | 'chr' | 'rch', string> = {
				ws: tr('Active & Completed Workshops'),
				ldr: `${tr(labels.participant_term)} ${tr('Equipped')}`,
				chr: tr('Local Churches Mobilized'),
				rch: tr(labels.reached_label),
			};
			eyebrow = tr('KPI BREAKDOWN');
			title = titles[k] || tr('KPI Breakdown');
			const progEntries = Object.entries(byProg).sort((a, b) => b[1].metric - a[1].metric);
			const recentList =
				k === 'ws' || k === 'ldr' || k === 'chr'
					? activeWs.slice(0, 8).map((w) => (
							<RecordRowCard
								key={String(w.code)}
								recType="workshop"
								row={w}
								extraSub={`${fmt(Number(w.participants || 0))} ${tr('trainees')}`}
								onClick={() => onInspectRecord('workshop', String(w.code || ''))}
							/>
						))
					: implTimed
							.filter((i) => i.status !== 'Halted')
							.slice(0, 8)
							.map((im) => (
								<RecordRowCard
									key={String(im.code)}
									recType="implementation"
									row={im}
									onClick={() => onInspectRecord('implementation', String(im.code || ''))}
								/>
							));

			body = (
				<>
					<div className="eemts-section-eyebrow tw-mb-2">{tr('BREAKDOWN BY TRAINING PROGRAM')}</div>
					<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-6">
						{progEntries.length ? (
							progEntries.map(([pn, stObj]) => (
								<div key={pn} className="tw-p-4 tw-rounded-eemts-pill eemts-drawer-subcard tw-flex tw-justify-between tw-items-center">
									<div>
										<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{pn}</div>
										<div className="tw-text-eemts-muted-text tw-text-fs-xs">
											{`${fmt(stObj.count)} ${tr(stObj.count === 1 ? 'record' : 'records')} ${tr('in active window')}`}
										</div>
									</div>
									<span className="tw-font-bold eemts-text-blue eemts-tabular">{fmt(stObj.metric)}</span>
								</div>
							))
						) : (
							<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('No records in selected filter window.')}</div>
						)}
					</div>
					<div className="eemts-section-eyebrow tw-mb-2">{tr('RECENT RECORDS (SELECT TO VIEW DETAILS)')}</div>
					<div className="tw-flex tw-flex-col tw-gap-2">
						{recentList.length ? recentList : <div className="eemts-ui-small tw-text-eemts-muted-text">{tr('No matching records.')}</div>}
					</div>
				</>
			);
			const targetPane = k === 'ws' || k === 'ldr' ? 'workshops' : 'implementations';
			footer = (
				<>
					<span className="eemts-ui-small tw-text-eemts-muted-text">{tr('Select any record to inspect')}</span>
					<Button
						variant="primary"
						size="sm"
						onClick={() => {
							onClose();
							legacy.actions.showTab(targetPane);
						}}
					>
						{tr('Open Full Table')} &rarr;
					</Button>
				</>
			);
		} else if (spec.kind === 'health') {
			const m = spec.metric;
			if (m === 'activation') {
				eyebrow = tr('CHURCH ACTIVATION');
				title = tr('Church Activation Funnel');
				const awaiting = Array.isArray(window.EEMTS_DEEP_HIERARCHY?.awaitingLaunchChurches)
					? window.EEMTS_DEEP_HIERARCHY.awaitingLaunchChurches
					: [];
				const activeImpls = implTimed.filter((i) => i.status !== 'Halted');
				body = (
					<>
						<div className="tw-p-4 tw-rounded-eemts-pill tw-mb-4 eemts-drawer-subcard">
							<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text tw-mb-1">
								{`${tr('Trained Churches Awaiting Class Launch')} (${awaiting.length})`}
							</div>
							<div className="eemts-ui-small tw-text-eemts-muted-text">
								{tr('Churches represented at a completed workshop that have not yet started an implementation semester.')}
							</div>
						</div>
						<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-6">
							{awaiting.length ? (
								awaiting.slice(0, 12).map((ch, idx) => (
									<div key={`${ch.name || ''}-${idx}`} className="tw-p-4 tw-rounded-eemts-pill eemts-drawer-subcard tw-flex tw-justify-between tw-items-center tw-gap-2">
										<div>
											<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text" translate="no">{ch.name || ''}</div>
											<div className="tw-text-eemts-muted-text tw-text-fs-xs">
												{[
													ch.nation_name || '',
													ch.city_town || '',
													ch.source_workshop_code ? `${tr('Trained via')} ${ch.source_workshop_code}` : '',
												]
													.filter(Boolean)
													.join(' · ')}
											</div>
										</div>
										{canEnter && (
											<Button
												variant="green"
												size="sm"
												onClick={() => {
													onClose();
													window.EEMTS_Modals?.openImplementationModal?.(null, activeProgramId, ch.nation_name || activeNation);
												}}
											>
												+ {tr('Launch')}
											</Button>
										)}
									</div>
								))
							) : (
								<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('All tracked churches have launched implementations!')}</div>
							)}
						</div>
						<div className="eemts-section-eyebrow tw-mb-2">{`${tr('ACTIVE CHURCH IMPLEMENTATIONS')} (${activeImpls.length})`}</div>
						<div className="tw-flex tw-flex-col tw-gap-2">
							{activeImpls.length ? (
								activeImpls.slice(0, 10).map((im) => (
									<RecordRowCard
										key={String(im.code)}
										recType="implementation"
										row={im}
										onClick={() => onInspectRecord('implementation', String(im.code || ''))}
									/>
								))
							) : (
								<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('No active implementations yet.')}</div>
							)}
						</div>
					</>
				);
			} else if (m === 'discipleship') {
				eyebrow = tr('DISCIPLESHIP & GRADUATION');
				title = `${tr(labels.participant_term)} ${tr('Discipleship Cohorts')}`;
				const today = localIsoDate(new Date());
				const overdueOngoing = implTimed.filter((i) => i.status === 'Currently Ongoing' && Boolean(i.distDate) && String(i.distDate) < today);
				const gradClasses = implTimed.filter((i) => i.status === 'Graduated');
				body = (
					<>
						{overdueOngoing.length > 0 && (
							<>
								<div className="eemts-section-eyebrow tw-mb-2 tw-text-eemts-danger">
									{`${tr('OVERDUE FOR GRADUATION')} (${overdueOngoing.length})`}
								</div>
								<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-6">
									{overdueOngoing.slice(0, 10).map((im) => (
										<RecordRowCard
											key={String(im.code)}
											recType="implementation"
											row={im}
											extraSub={`${tr('Due')} ${String(im.distDate || '')}`}
											actionBadge={<span className="eemts-badge-red">{tr('Due Graduation')}</span>}
											onClick={() => onInspectRecord('implementation', String(im.code || ''))}
										/>
									))}
								</div>
							</>
						)}
						<div className="eemts-section-eyebrow tw-mb-2">{`${tr('GRADUATED SEMESTERS')} (${gradClasses.length})`}</div>
						<div className="tw-flex tw-flex-col tw-gap-2">
							{gradClasses.length ? (
								gradClasses.slice(0, 12).map((im) => {
									const base = Number(im.actualEnrolled || im.targetChildren || 0);
									const rate = base > 0 ? Math.round((Number(im.gradChildren || 0) / base) * 100) : 100;
									return (
										<RecordRowCard
											key={String(im.code)}
											recType="implementation"
											row={im}
											extraSub={`${Number(im.gradChildren || 0)}/${base} (${rate}%)`}
											actionBadge={<span className="eemts-badge-green-soft">{`${rate}% ${tr('Grad.')}`}</span>}
											onClick={() => onInspectRecord('implementation', String(im.code || ''))}
										/>
									);
								})
							) : (
								<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('No graduated classes in selected period.')}</div>
							)}
						</div>
					</>
				);
			} else if (m === 'retention') {
				eyebrow = tr('CHURCH RETENTION');
				title = tr('Semester-to-Semester Retention');
				const contYes = implTimed.filter((i) => i.status === 'Graduated' && i.continuing === 'Yes');
				const stopped = implTimed.filter((i) => i.status === 'Halted' || i.continuing === 'No');
				body = (
					<>
						<div className="eemts-section-eyebrow tw-mb-2">{`${tr('HALTED OR NON-CONTINUING CLASSES')} (${stopped.length})`}</div>
						<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-6">
							{stopped.length ? (
								stopped.slice(0, 12).map((im) => (
									<RecordRowCard
										key={String(im.code)}
										recType="implementation"
										row={im}
										extraSub={String(im.haltReason || tr('No reason logged'))}
										actionBadge={<span className="eemts-badge-red">{tr(String(im.status || ''))}</span>}
										onClick={() => onInspectRecord('implementation', String(im.code || ''))}
									/>
								))
							) : (
								<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('No halted or non-continuing classes!')}</div>
							)}
						</div>
						<div className="eemts-section-eyebrow tw-mb-2">{`${tr('CONTINUING TO NEXT SEMESTER')} (${contYes.length})`}</div>
						<div className="tw-flex tw-flex-col tw-gap-2">
							{contYes.length ? (
								contYes.slice(0, 10).map((im) => (
									<RecordRowCard
										key={String(im.code)}
										recType="implementation"
										row={im}
										extraSub={`${tr('Continuing')}: ${tr('Yes')}`}
										actionBadge={<span className="eemts-badge-green-soft">{tr('Continuing')}</span>}
										onClick={() => onInspectRecord('implementation', String(im.code || ''))}
									/>
								))
							) : (
								<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('No continuing classes logged yet.')}</div>
							)}
						</div>
					</>
				);
			} else {
				eyebrow = tr('SPIRITUAL MULTIPLICATION');
				title = tr('Leader Multiplier & 2 Tim 2:2 Chains');
				const topGrad = [...implTimed.filter((i) => i.status === 'Graduated')]
					.sort((a, b) => (Number(b.gradChildren) || 0) - (Number(a.gradChildren) || 0))
					.slice(0, 12);
				body = (
					<>
						<div className="eemts-section-eyebrow tw-mb-2">{tr('TOP MULTIPLYING CLASSES')}</div>
						<div className="tw-flex tw-flex-col tw-gap-2">
							{topGrad.length ? (
								topGrad.map((im) => (
									<RecordRowCard
										key={String(im.code)}
										recType="implementation"
										row={im}
										extraSub={`${fmt(Number(im.gradChildren || 0))} ${tr('graduated')}`}
										onClick={() => onInspectRecord('implementation', String(im.code || ''))}
									/>
								))
							) : (
								<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('No graduated classes in this filter window.')}</div>
							)}
						</div>
					</>
				);
			}
			footer = (
				<>
					<span className="eemts-ui-small tw-text-eemts-muted-text">{tr('Select any item to view details')}</span>
					<Button variant="outline" size="sm" onClick={onClose}>
						{tr('Close')}
					</Button>
				</>
			);
		} else if (spec.kind === 'chart-status') {
			const targetStatus = spec.status || 'Currently Ongoing';
			const matching = implTimed.filter((i) => i.status === targetStatus);
			eyebrow = tr('IMPLEMENTATION LIFECYCLE');
			title = `${tr(targetStatus)} ${tr('Implementations')} (${matching.length})`;
			body = (
				<div className="tw-flex tw-flex-col tw-gap-2">
					{matching.length ? (
						matching.slice(0, 20).map((im) => (
							<RecordRowCard
								key={String(im.code)}
								recType="implementation"
								row={im}
								onClick={() => onInspectRecord('implementation', String(im.code || ''))}
							/>
						))
					) : (
						<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('No classes with this status.')}</div>
					)}
				</div>
			);
			footer = (
				<>
					<span className="eemts-ui-small tw-text-eemts-muted-text">{tr('Filtered from Lifecycle Chart')}</span>
					<Button
						variant="primary"
						size="sm"
						onClick={() => {
							onClose();
							const stSel = document.getElementById('impl-status-filter') as HTMLSelectElement | null;
							if (stSel) {
								stSel.value = targetStatus;
								stSel.dispatchEvent(new Event('change', { bubbles: true }));
							}
							legacy.actions.showTab('implementations');
							legacy.renderCurrentViews();
						}}
					>
						{tr('Open Implementations Tab')} &rarr;
					</Button>
				</>
			);
		} else if (spec.kind === 'chart-month') {
			const from = Number(spec.fromMonth ?? -1);
			const span = Math.max(1, Number(spec.months ?? 1));
			const inBar = (date: unknown): boolean => {
				const n = monthNumberOf(date);
				if (n < 0) return false;
				if (typeof spec.calendarMonth === 'number') return n % 12 === spec.calendarMonth;
				return n >= from && n < from + span;
			};
			const mLbl = spec.monthLabel || tr('Month');
			const mWs = completedWs.filter((w) => inBar(w.startDate));
			const mImpl = implTimed.filter((i) => inBar(i.distDate || i.startDate) && i.status !== 'Halted');
			eyebrow = tr('MONTHLY MOBILIZATION');
			title = `${mLbl} ${tr('Activity')} (${mWs.length} ${tr('WS')} · ${mImpl.length} ${tr('Classes')})`;
			body = (
				<>
					<div className="eemts-section-eyebrow tw-mb-2">{`${tr('COMPLETED WORKSHOPS IN')} ${mLbl.toUpperCase()} (${mWs.length})`}</div>
					<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-6">
						{mWs.length ? (
							mWs.slice(0, 12).map((w) => (
								<RecordRowCard
									key={String(w.code)}
									recType="workshop"
									row={w}
									extraSub={`${Number(w.churches || 0)} ${tr('churches')}`}
									onClick={() => onInspectRecord('workshop', String(w.code || ''))}
								/>
							))
						) : (
							<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('No completed workshops in this month.')}</div>
						)}
					</div>
					<div className="eemts-section-eyebrow tw-mb-2">{`${tr('IMPLEMENTATIONS IN')} ${mLbl.toUpperCase()} (${mImpl.length})`}</div>
					<div className="tw-flex tw-flex-col tw-gap-2">
						{mImpl.length ? (
							mImpl.slice(0, 12).map((im) => (
								<RecordRowCard
									key={String(im.code)}
									recType="implementation"
									row={im}
									onClick={() => onInspectRecord('implementation', String(im.code || ''))}
								/>
							))
						) : (
							<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('No implementations in this month.')}</div>
						)}
					</div>
				</>
			);
			footer = (
				<>
					<span className="eemts-ui-small tw-text-eemts-muted-text">{tr('Select any item to view details')}</span>
					<Button variant="outline" size="sm" onClick={onClose}>
						{tr('Close')}
					</Button>
				</>
			);
		} else if (spec.kind === 'chart-contributor') {
			const lbl = String(spec.label || '');
			const byProg = Boolean(spec.byProgram);
			const matchWs = completedWs.filter((w) => String(byProg ? w.programName : w.nation) === lbl);
			const matchImpl = implTimed.filter((i) => String(byProg ? i.programName : i.nation) === lbl && i.status !== 'Halted');
			eyebrow = tr(byProg ? 'PROGRAM SNAPSHOT' : 'NATION SNAPSHOT');
			title = `${lbl} (${fmt(Number(spec.trained || 0))} ${tr('trained')} · ${fmt(Number(spec.reached || 0))} ${tr('reached')})`;
			body = (
				<>
					<div className="tw-grid tw-grid-cols-12 tw-gap-2 tw-mb-4">
						<div className="tw-col-span-6">
							<div className="eemts-mini-kpi">
								<div className="eemts-mini-kpi-val eemts-tabular">{matchWs.length}</div>
								<div className="eemts-mini-kpi-lbl">{tr('Completed WS')}</div>
							</div>
						</div>
						<div className="tw-col-span-6">
							<div className="eemts-mini-kpi">
								<div className="eemts-mini-kpi-val eemts-tabular">{matchImpl.length}</div>
								<div className="eemts-mini-kpi-lbl">{tr('Active Classes')}</div>
							</div>
						</div>
					</div>
					<div className="eemts-section-eyebrow tw-mb-2">{tr('RECENT ACTIVITY')}</div>
					<div className="tw-flex tw-flex-col tw-gap-2">
						{matchWs.slice(0, 6).map((w) => (
							<RecordRowCard
								key={String(w.code)}
								recType="workshop"
								row={w}
								onClick={() => onInspectRecord('workshop', String(w.code || ''))}
							/>
						))}
						{matchImpl.slice(0, 6).map((im) => (
							<RecordRowCard
								key={String(im.code)}
								recType="implementation"
								row={im}
								onClick={() => onInspectRecord('implementation', String(im.code || ''))}
							/>
						))}
					</div>
				</>
			);
			footer = (
				<>
					<span className="eemts-ui-small tw-text-eemts-muted-text">{tr('Select any record to inspect')}</span>
					<Button
						variant="primary"
						size="sm"
						onClick={() => {
							onClose();
							if (byProg) {
								const pObj = programs.find((p) => String(p.name) === lbl);
								if (pObj) applyProgramFilter(String(pObj.id));
							} else {
								void legacy.actions.drillNation(lbl);
							}
						}}
					>
						{tr(byProg ? 'Filter to Program' : 'Open Nation Dashboard')} &rarr;
					</Button>
				</>
			);
		} else if (spec.kind === 'strategic-plan-prog') {
			const pid = Number(spec.programId || 0);
			const spProg = strategicPlan?.byProgram?.find((p) => Number(p.programId) === pid) ?? null;
			const pObj = programs.find((p) => Number(p.id) === pid);
			const pName = spProg ? spProg.programName : String(pObj?.name || tr('Training Program'));
			const progWs = wsTimed.filter((w) => Number(w.programId) === pid && w.status !== 'Cancelled');
			const invRow = inventory?.byProgram?.find((iv) => Number(iv.programId) === pid) ?? null;
			const primaryLabel = String(invRow?.primaryMaterialName || tr('Primary Stock'));
			const secondaryLabel = String(invRow?.secondaryMaterialName || tr('Secondary Stock'));
			eyebrow = tr('STRATEGIC PLAN & SUPPLY');
			title = pName;
			body = (
				<>
					<div className="tw-grid tw-grid-cols-12 tw-gap-2 tw-mb-4">
						<div className="tw-col-span-4">
							<div className="eemts-mini-kpi">
								<div className="eemts-mini-kpi-val eemts-tabular">
									{`${spProg ? spProg.completed : 0} / ${spProg ? spProg.target : 0}`}
								</div>
								<div className="eemts-mini-kpi-lbl">{tr('Annual Events')}</div>
							</div>
						</div>
						<div className="tw-col-span-4">
							<div className="eemts-mini-kpi">
								<div className="eemts-mini-kpi-val eemts-tabular">
									{invRow ? fmt(Number(invRow.currPrimary ?? invRow.currentPrimary ?? 0)) : '—'}
								</div>
								<div className="eemts-mini-kpi-lbl">{primaryLabel}</div>
							</div>
						</div>
						<div className="tw-col-span-4">
							<div className="eemts-mini-kpi">
								<div className="eemts-mini-kpi-val eemts-tabular">
									{invRow ? fmt(Number(invRow.currSecondary ?? invRow.currentSecondary ?? 0)) : '—'}
								</div>
								<div className="eemts-mini-kpi-lbl">{secondaryLabel}</div>
							</div>
						</div>
					</div>
					<div className="eemts-section-eyebrow tw-mb-2">{`${tr('SCHEDULED & COMPLETED WORKSHOPS')} (${progWs.length})`}</div>
					<div className="tw-flex tw-flex-col tw-gap-2">
						{progWs.length ? (
							progWs.slice(0, 12).map((w) => (
								<RecordRowCard
									key={String(w.code)}
									recType="workshop"
									row={w}
									onClick={() => onInspectRecord('workshop', String(w.code || ''))}
								/>
							))
						) : (
							<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('No workshops scheduled for this program yet.')}</div>
						)}
					</div>
				</>
			);
			footer = (
				<>
					<Button
						variant="outline"
						size="sm"
						onClick={() => {
							onClose();
							applyProgramFilter(pid);
						}}
					>
						{tr('Filter Dashboard')}
					</Button>
					{canEnter && (
						<Button
							variant="primary"
							size="sm"
							onClick={() => {
								onClose();
								window.EEMTS_Modals?.openWorkshopModal?.(null, pid, activeNation);
							}}
						>
							+ {tr('Schedule Workshop')}
						</Button>
					)}
				</>
			);
		} else if (spec.kind === 'story-tracker') {
			const recKind = spec.recordType ?? 'workshop';
			const doneEntries: Array<{ recType: RecordType; row: Record<string, unknown> }> =
				recKind === 'all'
					? [
							...completedWs.map((row) => ({ recType: 'workshop' as const, row })),
							...implTimed.filter((i) => i.status === 'Graduated').map((row) => ({ recType: 'implementation' as const, row })),
						]
					: recKind === 'implementation'
						? implTimed.filter((i) => i.status === 'Graduated').map((row) => ({ recType: 'implementation' as const, row }))
						: completedWs.map((row) => ({ recType: 'workshop' as const, row }));
			const missing = doneEntries.filter((e) => Number(e.row.storyCount || 0) === 0);
			const covered = doneEntries.filter((e) => Number(e.row.storyCount || 0) > 0);
			eyebrow = tr('FIELD STORY COVERAGE');
			title = tr(
				recKind === 'all'
					? 'All Completed Events & Story Coverage'
					: recKind === 'implementation'
						? 'Implementation Stories & Missing Queue'
						: 'Workshop Stories & Missing Queue',
			);
			body = (
				<>
					<div className="eemts-section-eyebrow tw-mb-2 tw-text-eemts-danger">
						{`${tr('AWAITING STORY SUBMISSION')} (${missing.length})`}
					</div>
					<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-6">
						{missing.length ? (
							missing.slice(0, 10).map((e) => (
								<RecordRowCard
									key={`${e.recType}-${String(e.row.code)}`}
									recType={e.recType}
									row={e.row}
									extraSub={tr('Missing Story')}
									actionBadge={<span className="eemts-badge-red">+ {tr('Add Story')}</span>}
									onClick={() => onInspectRecord(e.recType, String(e.row.code || ''))}
								/>
							))
						) : (
							<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('100% of completed events have stories!')}</div>
						)}
					</div>
					<div className="eemts-section-eyebrow tw-mb-2">{`${tr('SUBMITTED STORIES')} (${covered.length})`}</div>
					<div className="tw-flex tw-flex-col tw-gap-2">
						{covered.length ? (
							covered.slice(0, 10).map((e) => {
								const cnt = Number(e.row.storyCount || 0);
								return (
									<RecordRowCard
										key={`${e.recType}-${String(e.row.code)}`}
										recType={e.recType}
										row={e.row}
										extraSub={`${cnt} ${tr(cnt === 1 ? 'story' : 'stories')}`}
										actionBadge={<span className="eemts-badge-green-soft">{`${tr('Stories')} (${cnt})`}</span>}
										onClick={() => onInspectRecord(e.recType, String(e.row.code || ''))}
									/>
								);
							})
						) : (
							<div className="eemts-ui-small tw-text-eemts-muted-text">{tr('No stories submitted yet.')}</div>
						)}
					</div>
				</>
			);
			footer = (
				<>
					<span className="eemts-ui-small tw-text-eemts-muted-text">{tr('Select any event to view or add stories')}</span>
					<Button variant="outline" size="sm" onClick={onClose}>
						{tr('Close')}
					</Button>
				</>
			);
		}
	}

	return (
		<Drawer
			open={Boolean(current)}
			onClose={onClose}
			eyebrow={eyebrow}
			title={title}
			onBack={canGoBack ? onBack : undefined}
			footer={footer}
		>
			{body}
		</Drawer>
	);
}
