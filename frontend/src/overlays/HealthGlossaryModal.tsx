/**
 * Ministry Health & Leaderboard Glossary modal.
 * Replaces legacy Bootstrap #eemtsHealthGlossaryModal in portal-shell.php.
 */
import { tr, useLocaleVersion } from '../i18n';
import { Button, Modal } from '../ui';

export function HealthGlossaryModal({ open, onClose }: { open: boolean; onClose: () => void }) {
	useLocaleVersion();
	return (
		<Modal
			open={open}
			onClose={onClose}
			title={tr('Ministry Health & Leaderboard Glossary')}
			size="lg"
			actions={
				<Button variant="primary" size="sm" onClick={onClose}>
					{tr('Close Guide')}
				</Button>
			}
		>
			<div className="tw-flex tw-flex-col tw-gap-4">
				<div className="eemts-glossary-card">
					<div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
						<span className="eemts-glossary-num">1</span>
						<strong className="tw-text-eemts-text">{tr('Church Activation Rate & Launch Velocity')}</strong>
					</div>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-0">
						{tr('Measures how many trained churches launch an implementation')} (
						<span className="eemts-formula-pill">{tr('Unique Implementing Churches ÷ Total Churches Trained')}</span>
						). <strong>{tr('Avg. Days to Launch')}</strong> {tr('tracks turnaround speed from a completed workshop to class launch.')}
					</p>
				</div>

				<div className="eemts-glossary-card">
					<div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
						<span className="eemts-glossary-num">2</span>
						<strong className="tw-text-eemts-text">{tr('Audience Discipleship Rate')}</strong>
					</div>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-0">
						{tr("Measures completion and retention across the active program's audience category")} (
						<span className="eemts-formula-pill">{tr('Total Graduated ÷ Total Enrolled / Target')}</span> {tr('across graduated classes')}).
					</p>
				</div>

				<div className="eemts-glossary-card">
					<div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
						<span className="eemts-glossary-num">3</span>
						<strong className="tw-text-eemts-text">{tr('Church Retention Rate & Primary Obstacle Classifier')}</strong>
					</div>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-0">
						{tr('Tracks systemic adoption—the percentage of graduated churches continuing into a subsequent semester, classifying halt reasons into Materials, Leadership Availability, Funding, or School Calendar.')}
					</p>
				</div>

				<div className="eemts-glossary-card">
					<div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
						<span className="eemts-glossary-num">4</span>
						<strong className="tw-text-eemts-text">{tr('Leader Multiplier (ROI) & Material Efficiency Ratio')}</strong>
					</div>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-0">
						<strong>{tr('Leader Multiplier')}</strong> {tr('tracks graduates produced per trained leader')} (
						<span className="eemts-formula-pill">{tr('Graduated ÷ Leaders Trained')}</span>).{' '}
						<strong>{tr('Material Efficiency')}</strong> {tr('compares implementation materials issued against participants reached (benchmark')}{' '}
						<span className="eemts-formula-pill">1.0 : 1</span>).
					</p>
				</div>

				<div className="eemts-glossary-card">
					<div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
						<span className="eemts-glossary-num">5</span>
						<strong className="tw-text-eemts-text">{tr('Top 10 Composite Performance Index')}</strong>
					</div>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-0">
						{tr('Nations with at least')} <strong>{tr('1 completed workshop')}</strong> {tr('qualify.')}{' '}
						<span className="eemts-formula-pill">
							{tr('(Implementing × 100) + (Ongoing × 10) + (Graduated × 5) + (Workshops × 1) − (Overdue × 50)')}
						</span>
					</p>
				</div>
			</div>
		</Modal>
	);
}
