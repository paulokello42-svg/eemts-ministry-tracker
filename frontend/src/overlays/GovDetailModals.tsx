/**
 * Governance Hub read-only detail modals:
 * - GovNdModal: National Director profile viewer (replaces #eemtsNatDirectorModal)
 * - GovEventDetailModal: Upcoming event details viewer (replaces #eemtsGovEventDetailModal)
 */
import type { GovernanceScope, UpcomingEvent } from '../governance';
import { tr, useLocaleVersion } from '../i18n';
import { Modal } from '../ui';

function initials(name: string): string {
	return name
		.trim()
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((part) => part[0]!.toUpperCase())
		.join('');
}

function fmtDateRange(start?: string, end?: string): string {
	if (!start) return 'TBD';
	const fmt = (iso: string) => {
		const dt = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
		if (Number.isNaN(dt.getTime())) return iso;
		return dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
	};
	const s = fmt(start);
	if (!end || end === start) return s;
	return `${s} – ${fmt(end)}`;
}

function daysUntil(start?: string): string {
	if (!start) return 'TBD';
	const dt = new Date(start.length === 10 ? `${start}T00:00:00` : start);
	if (Number.isNaN(dt.getTime())) return '—';
	const now = new Date();
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
	const diff = Math.round((dt.getTime() - today) / 86_400_000);
	if (diff < 0) return `${Math.abs(diff)} day(s) ago`;
	if (diff === 0) return 'Today';
	if (diff === 1) return 'Tomorrow';
	return `In ${diff} days`;
}

export function GovNdModal({ scope, onClose }: { scope: GovernanceScope | null; onClose: () => void }) {
	useLocaleVersion();
	const nd = scope?.nationalDirector ?? null;
	const open = Boolean(scope && nd);

	return (
		<Modal open={open} onClose={onClose} title={tr('National Director Profile')}>
			{nd && (
				<>
					<div className="tw-flex tw-items-center tw-gap-4 tw-mb-4">
						{nd.avatarUrl ? (
							<img src={nd.avatarUrl} alt={nd.fullName} className="eemts-nd-modal-photo" loading="lazy" decoding="async" />
						) : (
							<div className="eemts-nd-modal-initials">{initials(nd.fullName || 'ND')}</div>
						)}
						<div>
							<h5 className="tw-font-semibold tw-text-eemts-text tw-mb-1" translate="no">{nd.fullName}</h5>
							<span className="eemts-badge-blue">{nd.role || 'National Director'}</span>
						</div>
					</div>
					<div className="eemts-gov-record-grid">
						<div className="eemts-gov-record-row">
							<span className="eemts-gov-record-lbl">{tr('Nation')}</span>
							<span className="eemts-gov-record-val">{nd.nation || scope?.displayName || scope?.scopeKey || '—'}</span>
						</div>
						<div className="eemts-gov-record-row">
							<span className="eemts-gov-record-lbl">{tr('Email')}</span>
							<span className="eemts-gov-record-val">{nd.email || '—'}</span>
						</div>
						<div className="eemts-gov-record-row">
							<span className="eemts-gov-record-lbl">{tr('Phone Number')}</span>
							<span className="eemts-gov-record-val eemts-tabular">{nd.phone || '—'}</span>
						</div>
					</div>
				</>
			)}
		</Modal>
	);
}

export function GovEventDetailModal({ event, onClose }: { event: UpcomingEvent | null; onClose: () => void }) {
	useLocaleVersion();
	const open = Boolean(event);
	const eyebrow =
		event?.eventKind === 'workshop'
			? 'UPCOMING WORKSHOP'
			: event?.eventKind === 'implementation'
				? 'UPCOMING IMPLEMENTATION'
				: 'UPCOMING EVENT';

	return (
		<Modal open={open} onClose={onClose} eyebrow={eyebrow} title={event?.title || event?.code || tr('Event Details')}>
			{event && (
				<div className="eemts-gov-record-grid">
					<div className="eemts-gov-record-row">
						<span className="eemts-gov-record-lbl">{tr('Event Code')}</span>
						<span className="eemts-gov-record-val eemts-tabular">{event.code || '—'}</span>
					</div>
					<div className="eemts-gov-record-row">
						<span className="eemts-gov-record-lbl">{tr('Training Program')}</span>
						<span className="eemts-gov-record-val">{event.programName || '—'}</span>
					</div>
					{event.nationName && (
						<div className="eemts-gov-record-row">
							<span className="eemts-gov-record-lbl">{tr('Nation')}</span>
							<span className="eemts-gov-record-val">{event.nationName}</span>
						</div>
					)}
					<div className="eemts-gov-record-row">
						<span className="eemts-gov-record-lbl">{tr('Location')}</span>
						<span className="eemts-gov-record-val">{event.location || 'Venue Confirmed'}</span>
					</div>
					<div className="eemts-gov-record-row">
						<span className="eemts-gov-record-lbl">{tr('Dates')}</span>
						<span className="eemts-gov-record-val eemts-tabular">{fmtDateRange(event.startDate, event.endDate)}</span>
					</div>
					<div className="eemts-gov-record-row">
						<span className="eemts-gov-record-lbl">{tr('Countdown')}</span>
						<span className="eemts-gov-record-val">{daysUntil(event.startDate)}</span>
					</div>
				</div>
			)}
		</Modal>
	);
}
