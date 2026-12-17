/**
 * Slide-over Record Detail & Cohort Breakdown Drawer.
 * Replaces legacy Bootstrap Offcanvas #eemtsRecordDetailDrawer + openRecordDetailDrawer +
 * window.EEMTS_Drilldown in state.js + portal-shell.php.
 */
import type { ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { NationBadge } from '../components/NationBadge';
import { tr } from '../i18n';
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
	const dtLabel = isW ? String(row.startDate || '—') : `Sem ${String(row.semester || '1')} · ${String(row.startDate || '—')}`;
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
					<span className="eemts-ui-small tw-font-semibold tw-text-eemts-text tw-truncate">{primaryTitle}</span>
				</div>
				<div className="tw-text-eemts-muted-text tw-truncate tw-text-fs-xs">
					{`${String(row.nation || '')} · ${String(row.programName || '')} · ${dtLabel}${extraSub ? ` · ${extraSub}` : ''}`}
				</div>
			</div>
			<div className="tw-flex tw-items-center tw-gap-2 tw-shrink-0">
				{actionBadge ?? <span className="eemts-soft-badge">{status}</span>}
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
	let title = 'Record Details';
	let body: ReactNode = null;
	let footer: ReactNode = null;

	if (current.view === 'record') {
		const isWs = current.type === 'workshop';
		const row = (isWs ? workshops : implementations).find((r) => String(r.code || '') === current.code);
		if (!row) {
			eyebrow = isWs ? 'TRAINING WORKSHOP DETAILS' : 'CHURCH IMPLEMENTATION DETAILS';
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

			eyebrow = isWs ? 'TRAINING WORKSHOP DETAILS' : 'CHURCH IMPLEMENTATION DETAILS';
			title = `${String(row.code || '')} — ${hostName || String(row.location || '')}`;

			const matSummaryText = isWs
				? hfkRow
					? `TB Used: ${Number(row.tbUsed || 0)} · AB Used: ${Number(row.abUsed || 0)} · AB Impl: ${Number(row.abImpl || 0)}`
					: `National Books Given: ${Number(row.tbUsed || 0) + Number(row.abUsed || 0)} · Paid by Trainee: ${Number(row.traineePaidBooks || 0)}`
				: hfkRow
					? `ABs Issued: ${Number(row.abIssued || 0)} · ABs Used: ${Number(row.abUsed || 0)}`
					: row.materialsIssuedByNational === 'Yes' || Number(row.abIssued || 0) > 0
						? `Yes — ${Number(row.abIssued || 0)} book(s) issued by National Ministry`
						: 'No (Local Church / Self-Funded)';

			const reasonText = String(isWs ? row.cancelReason || '' : row.haltReason || '');
			const hasContact = !isWs && Boolean(row.coordName || row.coordPhone || row.coordEmail);

			body = (
				<>
					<div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-4">
						<NationBadge nation={nation} />
						<span className="eemts-soft-badge">{tr(String(row.programName || ''))}</span>
						<span className="eemts-badge-blue">{tr(String(row.status || ''))}</span>
						<span className="eemts-soft-badge">{`Verification: ${tr(String(row.approvalStatus || 'Pending Review'))}`}</span>
					</div>

					<div className="tw-grid tw-grid-cols-12 tw-gap-2 tw-mb-4">
						{isWs ? (
							<>
								<div className="tw-col-span-6">
									<div className="eemts-mini-kpi">
										<div className="eemts-mini-kpi-val eemts-tabular">{Number(row.churches || 0).toLocaleString()}</div>
										<div className="eemts-mini-kpi-lbl">Churches Trained</div>
									</div>
								</div>
								<div className="tw-col-span-6">
									<div className="eemts-mini-kpi">
										<div className="eemts-mini-kpi-val eemts-tabular">{Number(row.participants || 0).toLocaleString()}</div>
										<div className="eemts-mini-kpi-lbl">Trainees Equipped</div>
									</div>
								</div>
							</>
						) : (
							<>
								<div className="tw-col-span-4">
									<div className="eemts-mini-kpi">
										<div className="eemts-mini-kpi-val eemts-tabular">{Number(row.targetChildren || 0).toLocaleString()}</div>
										<div className="eemts-mini-kpi-lbl">Target</div>
									</div>
								</div>
								<div className="tw-col-span-4">
									<div className="eemts-mini-kpi">
										<div className="eemts-mini-kpi-val eemts-tabular">{Number(row.actualEnrolled || 0).toLocaleString()}</div>
										<div className="eemts-mini-kpi-lbl">Enrolled</div>
									</div>
								</div>
								<div className="tw-col-span-4">
									<div className="eemts-mini-kpi">
										<div className="eemts-mini-kpi-val eemts-tabular">
											{(row.status === 'Graduated' ? Number(row.gradChildren || 0) : 0).toLocaleString()}
										</div>
										<div className="eemts-mini-kpi-lbl">Graduations</div>
									</div>
								</div>
							</>
						)}
					</div>

					<div className="tw-p-4 tw-rounded-eemts-pill tw-mb-4 eemts-drawer-card">
						<div className="tw-flex tw-justify-between tw-items-center tw-py-1 tw-border-0 tw-border-b tw-border-solid tw-border-eemts-border tw-gap-2">
							<span className="tw-text-eemts-muted-text eemts-ui-small">Host Church / Org</span>
							<div className="tw-text-end">
								<strong className="eemts-ui-small tw-block">{hostName || '—'}</strong>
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
										View 360° Church Profile &rarr;
									</button>
								)}
							</div>
						</div>
						<DetailRow label="Location" value={String(row.location || '—')} />
						<DetailRow label="Start Date" value={String(row.startDate || '—')} valueClass="eemts-tabular" />
						<DetailRow
							label={isWs ? 'End Date' : 'Graduation Date'}
							value={String((isWs ? row.endDate : row.distDate) || '—')}
							valueClass="eemts-tabular"
						/>
						{!isWs && (
							<DetailRow
								label="Current Semester"
								value={`Semester ${String(row.semester || '1')}${row.curriculumLevelName ? ` (${String(row.curriculumLevelName)})` : ''}`}
							/>
						)}
						{!isWs && Boolean(row.sourceWorkshopCode) && (
							<DetailRow label="Originating Workshop" value={String(row.sourceWorkshopCode)} valueClass="eemts-text-blue" />
						)}
						<DetailRow label="Material Language" value={String(row.language || 'English (US)')} />
						<DetailRow
							label="Materials"
							value={matSummaryText}
							valueClass="eemts-tabular"
							border={!isWs || Boolean(reasonText)}
						/>
						{!isWs && (
							<DetailRow
								label="Continuing Next Semester"
								value={String(row.continuing || '—')}
								border={Boolean(reasonText)}
							/>
						)}
						{reasonText && (
							<div className="tw-pt-2">
								<div className="tw-text-eemts-muted-text eemts-ui-small tw-mb-1">
									{isWs ? 'Notes / Reason' : 'Halt / No-Continue Reason'}
								</div>
								<div className="eemts-ui-small tw-text-eemts-text">{reasonText}</div>
							</div>
						)}
					</div>

					{hasContact && (
						<div className="tw-p-4 tw-rounded-eemts-pill tw-mb-4 eemts-drawer-subcard">
							<div className="eemts-section-eyebrow tw-mb-1">TEACHER / LOCAL COORDINATOR</div>
							<div className="tw-font-semibold tw-text-eemts-text">{String(row.coordName || 'Coordinator')}</div>
							<div className="eemts-ui-small tw-text-eemts-muted-text">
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
							<Icon name="camera" className="eemts-icon-xs tw-me-1" /> {`Stories (${Number(row.storyCount || 0)})`}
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
				ws: 'Active & Completed Workshops',
				ldr: `${labels.participant_term} Equipped`,
				chr: 'Local Churches Mobilized',
				rch: labels.reached_label,
			};
			eyebrow = 'KPI BREAKDOWN';
			title = titles[k] || 'KPI Breakdown';
			const progEntries = Object.entries(byProg).sort((a, b) => b[1].metric - a[1].metric);
			const recentList =
				k === 'ws' || k === 'ldr' || k === 'chr'
					? activeWs.slice(0, 8).map((w) => (
							<RecordRowCard
								key={String(w.code)}
								recType="workshop"
								row={w}
								extraSub={`${Number(w.participants || 0)} trainees`}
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
					<div className="eemts-section-eyebrow tw-mb-2">BREAKDOWN BY TRAINING PROGRAM</div>
					<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-6">
						{progEntries.length ? (
							progEntries.map(([pn, stObj]) => (
								<div key={pn} className="tw-p-4 tw-rounded-eemts-pill eemts-drawer-subcard tw-flex tw-justify-between tw-items-center">
									<div>
										<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{pn}</div>
										<div className="tw-text-eemts-muted-text tw-text-fs-xs">
											{`${stObj.count.toLocaleString()} ${stObj.count === 1 ? 'record' : 'records'} in active window`}
										</div>
									</div>
									<span className="tw-font-bold eemts-text-blue eemts-tabular">{stObj.metric.toLocaleString()}</span>
								</div>
							))
						) : (
							<div className="eemts-ui-small tw-text-eemts-muted-text">No records in selected filter window.</div>
						)}
					</div>
					<div className="eemts-section-eyebrow tw-mb-2">RECENT RECORDS (SELECT TO VIEW DETAILS)</div>
					<div className="tw-flex tw-flex-col tw-gap-2">
						{recentList.length ? recentList : <div className="eemts-ui-small tw-text-eemts-muted-text">No matching records.</div>}
					</div>
				</>
			);
			const targetPane = k === 'ws' || k === 'ldr' ? 'workshops' : 'implementations';
			footer = (
				<>
					<span className="eemts-ui-small tw-text-eemts-muted-text">Select any record to inspect</span>
					<Button
						variant="primary"
						size="sm"
						onClick={() => {
							onClose();
							legacy.actions.showTab(targetPane);
						}}
					>
						Open Full Table &rarr;
					</Button>
				</>
			);
		} else if (spec.kind === 'health') {
			const m = spec.metric;
			if (m === 'activation') {
				eyebrow = 'CHURCH ACTIVATION';
				title = 'Church Activation Funnel';
				const awaiting = Array.isArray(window.EEMTS_DEEP_HIERARCHY?.awaitingLaunchChurches)
					? window.EEMTS_DEEP_HIERARCHY.awaitingLaunchChurches
					: [];
				const activeImpls = implTimed.filter((i) => i.status !== 'Halted');
				body = (
					<>
						<div className="tw-p-4 tw-rounded-eemts-pill tw-mb-4 eemts-drawer-subcard">
							<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text tw-mb-1">
								{`Trained Churches Awaiting Class Launch (${awaiting.length})`}
							</div>
							<div className="eemts-ui-small tw-text-eemts-muted-text">
								Churches represented at a completed workshop that have not yet started an implementation semester.
							</div>
						</div>
						<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-6">
							{awaiting.length ? (
								awaiting.slice(0, 12).map((ch, idx) => (
									<div key={`${ch.name || ''}-${idx}`} className="tw-p-4 tw-rounded-eemts-pill eemts-drawer-subcard tw-flex tw-justify-between tw-items-center tw-gap-2">
										<div>
											<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{ch.name || ''}</div>
											<div className="tw-text-eemts-muted-text tw-text-fs-xs">
												{[
													ch.nation_name || '',
													ch.city_town || '',
													ch.source_workshop_code ? `Trained via ${ch.source_workshop_code}` : '',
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
												+ Launch
											</Button>
										)}
									</div>
								))
							) : (
								<div className="eemts-ui-small tw-text-eemts-muted-text">All tracked churches have launched implementations!</div>
							)}
						</div>
						<div className="eemts-section-eyebrow tw-mb-2">{`ACTIVE CHURCH IMPLEMENTATIONS (${activeImpls.length})`}</div>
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
								<div className="eemts-ui-small tw-text-eemts-muted-text">No active implementations yet.</div>
							)}
						</div>
					</>
				);
			} else if (m === 'discipleship') {
				eyebrow = 'DISCIPLESHIP & GRADUATION';
				title = `${labels.participant_term} Discipleship Cohorts`;
				const today = localIsoDate(new Date());
				const overdueOngoing = implTimed.filter((i) => i.status === 'Currently Ongoing' && Boolean(i.distDate) && String(i.distDate) < today);
				const gradClasses = implTimed.filter((i) => i.status === 'Graduated');
				body = (
					<>
						{overdueOngoing.length > 0 && (
							<>
								<div className="eemts-section-eyebrow tw-mb-2 tw-text-eemts-danger">
									{`OVERDUE FOR GRADUATION (${overdueOngoing.length})`}
								</div>
								<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-6">
									{overdueOngoing.slice(0, 10).map((im) => (
										<RecordRowCard
											key={String(im.code)}
											recType="implementation"
											row={im}
											extraSub={`Due ${String(im.distDate || '')}`}
											actionBadge={<span className="eemts-badge-red">Due Graduation</span>}
											onClick={() => onInspectRecord('implementation', String(im.code || ''))}
										/>
									))}
								</div>
							</>
						)}
						<div className="eemts-section-eyebrow tw-mb-2">{`GRADUATED SEMESTERS (${gradClasses.length})`}</div>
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
											actionBadge={<span className="eemts-badge-green-soft">{`${rate}% Grad.`}</span>}
											onClick={() => onInspectRecord('implementation', String(im.code || ''))}
										/>
									);
								})
							) : (
								<div className="eemts-ui-small tw-text-eemts-muted-text">No graduated classes in selected period.</div>
							)}
						</div>
					</>
				);
			} else if (m === 'retention') {
				eyebrow = 'CHURCH RETENTION';
				title = 'Semester-to-Semester Retention';
				const contYes = implTimed.filter((i) => i.status === 'Graduated' && i.continuing === 'Yes');
				const stopped = implTimed.filter((i) => i.status === 'Halted' || i.continuing === 'No');
				body = (
					<>
						<div className="eemts-section-eyebrow tw-mb-2">{`HALTED OR NON-CONTINUING CLASSES (${stopped.length})`}</div>
						<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-6">
							{stopped.length ? (
								stopped.slice(0, 12).map((im) => (
									<RecordRowCard
										key={String(im.code)}
										recType="implementation"
										row={im}
										extraSub={String(im.haltReason || 'No reason logged')}
										actionBadge={<span className="eemts-badge-red">{String(im.status || '')}</span>}
										onClick={() => onInspectRecord('implementation', String(im.code || ''))}
									/>
								))
							) : (
								<div className="eemts-ui-small tw-text-eemts-muted-text">No halted or non-continuing classes!</div>
							)}
						</div>
						<div className="eemts-section-eyebrow tw-mb-2">{`CONTINUING TO NEXT SEMESTER (${contYes.length})`}</div>
						<div className="tw-flex tw-flex-col tw-gap-2">
							{contYes.length ? (
								contYes.slice(0, 10).map((im) => (
									<RecordRowCard
										key={String(im.code)}
										recType="implementation"
										row={im}
										extraSub="Continuing: Yes"
										actionBadge={<span className="eemts-badge-green-soft">Continuing</span>}
										onClick={() => onInspectRecord('implementation', String(im.code || ''))}
									/>
								))
							) : (
								<div className="eemts-ui-small tw-text-eemts-muted-text">No continuing classes logged yet.</div>
							)}
						</div>
					</>
				);
			} else {
				eyebrow = 'SPIRITUAL MULTIPLICATION';
				title = 'Leader Multiplier & 2 Tim 2:2 Chains';
				const topGrad = [...implTimed.filter((i) => i.status === 'Graduated')]
					.sort((a, b) => (Number(b.gradChildren) || 0) - (Number(a.gradChildren) || 0))
					.slice(0, 12);
				body = (
					<>
						<div className="eemts-section-eyebrow tw-mb-2">TOP MULTIPLYING CLASSES</div>
						<div className="tw-flex tw-flex-col tw-gap-2">
							{topGrad.length ? (
								topGrad.map((im) => (
									<RecordRowCard
										key={String(im.code)}
										recType="implementation"
										row={im}
										extraSub={`${Number(im.gradChildren || 0).toLocaleString()} graduated`}
										onClick={() => onInspectRecord('implementation', String(im.code || ''))}
									/>
								))
							) : (
								<div className="eemts-ui-small tw-text-eemts-muted-text">No graduated classes in this filter window.</div>
							)}
						</div>
					</>
				);
			}
			footer = (
				<>
					<span className="eemts-ui-small tw-text-eemts-muted-text">Select any item to view details</span>
					<Button variant="outline" size="sm" onClick={onClose}>
						{tr('Close')}
					</Button>
				</>
			);
		} else if (spec.kind === 'chart-status') {
			const targetStatus = spec.status || 'Currently Ongoing';
			const matching = implTimed.filter((i) => i.status === targetStatus);
			eyebrow = 'IMPLEMENTATION LIFECYCLE';
			title = `${targetStatus} Implementations (${matching.length})`;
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
						<div className="eemts-ui-small tw-text-eemts-muted-text">No classes with this status.</div>
					)}
				</div>
			);
			footer = (
				<>
					<span className="eemts-ui-small tw-text-eemts-muted-text">Filtered from Lifecycle Chart</span>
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
						Open Implementations Tab &rarr;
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
			const mLbl = spec.monthLabel || 'Month';
			const mWs = completedWs.filter((w) => inBar(w.startDate));
			const mImpl = implTimed.filter((i) => inBar(i.distDate || i.startDate) && i.status !== 'Halted');
			eyebrow = 'MONTHLY MOBILIZATION';
			title = `${mLbl} Activity (${mWs.length} WS · ${mImpl.length} Classes)`;
			body = (
				<>
					<div className="eemts-section-eyebrow tw-mb-2">{`COMPLETED WORKSHOPS IN ${mLbl.toUpperCase()} (${mWs.length})`}</div>
					<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-6">
						{mWs.length ? (
							mWs.slice(0, 12).map((w) => (
								<RecordRowCard
									key={String(w.code)}
									recType="workshop"
									row={w}
									extraSub={`${Number(w.churches || 0)} churches`}
									onClick={() => onInspectRecord('workshop', String(w.code || ''))}
								/>
							))
						) : (
							<div className="eemts-ui-small tw-text-eemts-muted-text">No completed workshops in this month.</div>
						)}
					</div>
					<div className="eemts-section-eyebrow tw-mb-2">{`IMPLEMENTATIONS IN ${mLbl.toUpperCase()} (${mImpl.length})`}</div>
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
							<div className="eemts-ui-small tw-text-eemts-muted-text">No implementations in this month.</div>
						)}
					</div>
				</>
			);
			footer = (
				<>
					<span className="eemts-ui-small tw-text-eemts-muted-text">Select any item to view details</span>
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
			eyebrow = byProg ? 'PROGRAM SNAPSHOT' : 'NATION SNAPSHOT';
			title = `${lbl} (${Number(spec.trained || 0).toLocaleString()} ${tr('trained')} · ${Number(spec.reached || 0).toLocaleString()} ${tr('reached')})`;
			body = (
				<>
					<div className="tw-grid tw-grid-cols-12 tw-gap-2 tw-mb-4">
						<div className="tw-col-span-6">
							<div className="eemts-mini-kpi">
								<div className="eemts-mini-kpi-val eemts-tabular">{matchWs.length}</div>
								<div className="eemts-mini-kpi-lbl">Completed WS</div>
							</div>
						</div>
						<div className="tw-col-span-6">
							<div className="eemts-mini-kpi">
								<div className="eemts-mini-kpi-val eemts-tabular">{matchImpl.length}</div>
								<div className="eemts-mini-kpi-lbl">Active Classes</div>
							</div>
						</div>
					</div>
					<div className="eemts-section-eyebrow tw-mb-2">RECENT ACTIVITY</div>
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
					<span className="eemts-ui-small tw-text-eemts-muted-text">Select any record to inspect</span>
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
						{byProg ? 'Filter to Program' : 'Open Nation Dashboard'} &rarr;
					</Button>
				</>
			);
		} else if (spec.kind === 'strategic-plan-prog') {
			const pid = Number(spec.programId || 0);
			const spProg = strategicPlan?.byProgram?.find((p) => Number(p.programId) === pid) ?? null;
			const pObj = programs.find((p) => Number(p.id) === pid);
			const pName = spProg ? spProg.programName : String(pObj?.name || 'Training Program');
			const progWs = wsTimed.filter((w) => Number(w.programId) === pid && w.status !== 'Cancelled');
			const invRow = inventory?.byProgram?.find((iv) => Number(iv.programId) === pid) ?? null;
			const primaryLabel = String(invRow?.primaryMaterialName || 'Primary Stock');
			const secondaryLabel = String(invRow?.secondaryMaterialName || 'Secondary Stock');
			eyebrow = 'STRATEGIC PLAN & SUPPLY';
			title = pName;
			body = (
				<>
					<div className="tw-grid tw-grid-cols-12 tw-gap-2 tw-mb-4">
						<div className="tw-col-span-4">
							<div className="eemts-mini-kpi">
								<div className="eemts-mini-kpi-val eemts-tabular">
									{`${spProg ? spProg.completed : 0} / ${spProg ? spProg.target : 0}`}
								</div>
								<div className="eemts-mini-kpi-lbl">Annual Events</div>
							</div>
						</div>
						<div className="tw-col-span-4">
							<div className="eemts-mini-kpi">
								<div className="eemts-mini-kpi-val eemts-tabular">
									{invRow ? Number(invRow.currPrimary ?? invRow.currentPrimary ?? 0).toLocaleString() : '—'}
								</div>
								<div className="eemts-mini-kpi-lbl">{primaryLabel}</div>
							</div>
						</div>
						<div className="tw-col-span-4">
							<div className="eemts-mini-kpi">
								<div className="eemts-mini-kpi-val eemts-tabular">
									{invRow ? Number(invRow.currSecondary ?? invRow.currentSecondary ?? 0).toLocaleString() : '—'}
								</div>
								<div className="eemts-mini-kpi-lbl">{secondaryLabel}</div>
							</div>
						</div>
					</div>
					<div className="eemts-section-eyebrow tw-mb-2">{`SCHEDULED & COMPLETED WORKSHOPS (${progWs.length})`}</div>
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
							<div className="eemts-ui-small tw-text-eemts-muted-text">No workshops scheduled for this program yet.</div>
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
						Filter Dashboard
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
							+ Schedule Workshop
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
			eyebrow = 'FIELD STORY COVERAGE';
			title =
				recKind === 'all'
					? 'All Completed Events & Story Coverage'
					: recKind === 'implementation'
						? 'Implementation Stories & Missing Queue'
						: 'Workshop Stories & Missing Queue';
			body = (
				<>
					<div className="eemts-section-eyebrow tw-mb-2 tw-text-eemts-danger">
						{`AWAITING STORY SUBMISSION (${missing.length})`}
					</div>
					<div className="tw-flex tw-flex-col tw-gap-2 tw-mb-6">
						{missing.length ? (
							missing.slice(0, 10).map((e) => (
								<RecordRowCard
									key={`${e.recType}-${String(e.row.code)}`}
									recType={e.recType}
									row={e.row}
									extraSub="Missing Story"
									actionBadge={<span className="eemts-badge-red">+ Add Story</span>}
									onClick={() => onInspectRecord(e.recType, String(e.row.code || ''))}
								/>
							))
						) : (
							<div className="eemts-ui-small tw-text-eemts-muted-text">100% of completed events have stories!</div>
						)}
					</div>
					<div className="eemts-section-eyebrow tw-mb-2">{`SUBMITTED STORIES (${covered.length})`}</div>
					<div className="tw-flex tw-flex-col tw-gap-2">
						{covered.length ? (
							covered.slice(0, 10).map((e) => {
								const cnt = Number(e.row.storyCount || 0);
								return (
									<RecordRowCard
										key={`${e.recType}-${String(e.row.code)}`}
										recType={e.recType}
										row={e.row}
										extraSub={`${cnt} ${cnt === 1 ? 'story' : 'stories'}`}
										actionBadge={<span className="eemts-badge-green-soft">{`Stories (${cnt})`}</span>}
										onClick={() => onInspectRecord(e.recType, String(e.row.code || ''))}
									/>
								);
							})
						) : (
							<div className="eemts-ui-small tw-text-eemts-muted-text">No stories submitted yet.</div>
						)}
					</div>
				</>
			);
			footer = (
				<>
					<span className="eemts-ui-small tw-text-eemts-muted-text">Select any event to view or add stories</span>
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
