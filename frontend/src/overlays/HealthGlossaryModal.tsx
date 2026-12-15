/**
 * Ministry Health & Leaderboard Glossary modal.
 * Replaces legacy Bootstrap #eemtsHealthGlossaryModal in portal-shell.php.
 */
import { tr } from '../i18n';
import { Button, Modal } from '../ui';

export function HealthGlossaryModal({ open, onClose }: { open: boolean; onClose: () => void }) {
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
						Measures how many trained churches launch an implementation (
						<span className="eemts-formula-pill">Unique Implementing Churches &divide; Total Churches Trained</span>
						). <strong>Avg. Days to Launch</strong> tracks turnaround speed from a completed workshop to class launch.
					</p>
				</div>

				<div className="eemts-glossary-card">
					<div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
						<span className="eemts-glossary-num">2</span>
						<strong className="tw-text-eemts-text">{tr('Audience Discipleship Rate')}</strong>
					</div>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-0">
						Measures completion and retention across the active program&apos;s audience category (
						<span className="eemts-formula-pill">Total Graduated &divide; Total Enrolled / Target</span> across graduated classes).
					</p>
				</div>

				<div className="eemts-glossary-card">
					<div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
						<span className="eemts-glossary-num">3</span>
						<strong className="tw-text-eemts-text">{tr('Church Retention Rate & Primary Obstacle Classifier')}</strong>
					</div>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-0">
						Tracks systemic adoption—the percentage of graduated churches continuing into a subsequent semester, classifying halt reasons into Materials, Leadership Availability, Funding, or School Calendar.
					</p>
				</div>

				<div className="eemts-glossary-card">
					<div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
						<span className="eemts-glossary-num">4</span>
						<strong className="tw-text-eemts-text">{tr('Leader Multiplier (ROI) & Material Efficiency Ratio')}</strong>
					</div>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-0">
						<strong>Leader Multiplier</strong> tracks graduates produced per trained leader (
						<span className="eemts-formula-pill">Graduated &divide; Leaders Trained</span>).{' '}
						<strong>Material Efficiency</strong> compares implementation materials issued against participants reached (benchmark{' '}
						<span className="eemts-formula-pill">1.0 : 1</span>).
					</p>
				</div>

				<div className="eemts-glossary-card">
					<div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
						<span className="eemts-glossary-num">5</span>
						<strong className="tw-text-eemts-text">{tr('Top 10 Composite Performance Index')}</strong>
					</div>
					<p className="eemts-ui-small tw-text-eemts-muted-text tw-mb-0">
						Nations with at least <strong>1 completed workshop</strong> qualify.{' '}
						<span className="eemts-formula-pill">
							(Implementing &times; 100) + (Ongoing &times; 10) + (Graduated &times; 5) + (Workshops &times; 1) &minus; (Overdue &times; 50)
						</span>
					</p>
				</div>
			</div>
		</Modal>
	);
}
