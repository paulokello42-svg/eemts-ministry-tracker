/**
 * Offline Sync Review Modal (refused offline queue items).
 * Replaces legacy Bootstrap #eemtsOfflineReviewModal in offline-queue.js + portal-shell.php.
 */
import { useCallback, useEffect, useState } from 'react';
import { tr, useLocaleVersion } from '../i18n';
import { Button, Modal } from '../ui';

function fmtWhen(ms?: number): string {
	if (!ms) return '';
	try {
		return new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
	} catch {
		return '';
	}
}

function downloadOfflineItem(item: EemtsOfflineItem, desc: { label: string; details: string }): void {
	const body = JSON.stringify(
		{
			what: desc.label,
			details: desc.details,
			endpoint: item.endpoint,
			savedOfflineAt: item.queuedAt ? new Date(item.queuedAt).toISOString() : null,
			refusedAt: item.refusedAt ? new Date(item.refusedAt).toISOString() : null,
			refusedStatus: item.refusedStatus ?? null,
			reason: item.refusedMessage ?? '',
			data: item.payload ?? null,
		},
		null,
		2,
	);
	const blob = new Blob([body], { type: 'application/json' });
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	const slug = `${desc.label}-${desc.details.split(' · ')[0] || item.id}`
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
	a.href = url;
	a.download = `eemts-offline-${slug || 'item'}.json`;
	document.body.appendChild(a);
	a.click();
	a.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function OfflineReviewModal({ open, onClose }: { open: boolean; onClose: () => void }) {
	useLocaleVersion();
	const [rows, setRows] = useState<EemtsOfflineItem[]>([]);
	const [loading, setLoading] = useState(false);
	const [busyId, setBusyId] = useState<number | null>(null);

	const loadRows = useCallback(async () => {
		const offline = window.EEMTS_Offline;
		if (!offline?.getRefused) {
			setRows([]);
			return;
		}
		setLoading(true);
		try {
			const list = await offline.getRefused();
			setRows(Array.isArray(list) ? list : []);
		} catch {
			setRows([]);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		if (open) void loadRows();
	}, [open, loadRows]);

	const handleRetry = async (item: EemtsOfflineItem, label: string) => {
		const offline = window.EEMTS_Offline;
		if (!offline?.retryRefused) return;
		setBusyId(item.id);
		try {
			const summary = await offline.retryRefused(item.id);
			if (summary?.offline && !summary.synced) {
				window.EEMTS_UI?.toast(`You are offline. The ${label} is queued again and will sync when the connection returns.`, 'warning');
			} else if (!summary) {
				window.EEMTS_UI?.toast(`The ${label} is queued again. Use Sync Now to send it.`, 'success');
			}
		} catch {
			/* handled inside retryRefused */
		} finally {
			setBusyId(null);
			await loadRows();
		}
	};

	const handleDiscard = async (item: EemtsOfflineItem, label: string) => {
		const offline = window.EEMTS_Offline;
		if (!offline?.discardRefused) return;
		const ask = window.EEMTS_UI?.confirmDialog;
		const ok = ask
			? await ask(
					'Discard Offline Item',
					`Delete this ${label} from this device? It was never saved on the server, so it cannot be recovered afterwards. Download a copy first if you may need it.`,
					'Discard',
					true,
				)
			: window.confirm('Discard this item?');
		if (!ok) return;
		setBusyId(item.id);
		try {
			await offline.discardRefused(item.id);
			window.EEMTS_UI?.toast(`${label} discarded from this device.`, 'success');
		} finally {
			setBusyId(null);
			await loadRows();
		}
	};

	const describe = (it: EemtsOfflineItem): { label: string; details: string } => {
		if (window.EEMTS_Offline?.describeItem) return window.EEMTS_Offline.describeItem(it);
		return { label: it.endpoint || 'Saved change', details: '' };
	};

	return (
		<Modal open={open} onClose={onClose} title={tr('Offline Items to Review')} size="lg">
			<p className="eemts-card-sub tw-mb-4">
				{tr(
					'You saved these while offline, but the server did not accept them, so they are not in the portal yet. They stay on this device until you act: download a copy to re-enter the details, try again once the problem is fixed, or discard them. Signing out clears them from this device.',
				)}
			</p>

			{loading ? (
				<div className="tw-flex tw-flex-col tw-gap-3" aria-busy="true">
					<div className="eemts-skel" style={{ height: 84, width: '100%' }} />
					<div className="eemts-skel" style={{ height: 84, width: '100%' }} />
				</div>
			) : rows.length === 0 ? (
				<div className="eemts-gov-empty">
					{tr('Nothing needs review. Every offline item was sent or is still waiting to sync.')}
				</div>
			) : (
				<div className="tw-flex tw-flex-col tw-gap-3">
					{rows.map((it) => {
						const desc = describe(it);
						const name = desc.label + (desc.details ? ` · ${desc.details}` : '');
						const when = [
							it.queuedAt ? `Saved offline ${fmtWhen(it.queuedAt)}` : '',
							it.refusedAt ? `Refused ${fmtWhen(it.refusedAt)}` : '',
						]
							.filter(Boolean)
							.join(' · ');
						const isBusy = busyId === it.id;

						return (
							<div key={it.id} className="eemts-sp-prog">
								<div className="tw-flex tw-justify-between tw-items-start tw-gap-2 tw-mb-1">
									<strong className="tw-text-eemts-text">{name}</strong>
									<span className="eemts-soft-badge tw-whitespace-nowrap">
										{`Refused${it.refusedStatus ? ` (${Number(it.refusedStatus)})` : ''}`}
									</span>
								</div>
								{when && <div className="eemts-card-sub">{when}</div>}
								<div className="eemts-ui-small tw-mt-1">
									{`Reason: ${it.refusedMessage || 'The server did not accept this item.'}`}
								</div>
								<div className="eemts-offline-review-actions tw-flex tw-flex-wrap tw-gap-2 tw-mt-3">
									<Button
										variant="outline"
										size="sm"
										disabled={isBusy}
										aria-label={`Download a copy of ${name}`}
										onClick={() => downloadOfflineItem(it, desc)}
									>
										{tr('Download a copy')}
									</Button>
									<Button
										variant="primary"
										size="sm"
										disabled={isBusy}
										aria-label={`Try sending ${name} again`}
										onClick={() => void handleRetry(it, desc.label)}
									>
										{isBusy ? tr('Sending...') : tr('Try again')}
									</Button>
									<Button
										variant="danger"
										size="sm"
										disabled={isBusy}
										aria-label={`Discard ${name}`}
										onClick={() => void handleDiscard(it, desc.label)}
									>
										{tr('Discard')}
									</Button>
								</div>
							</div>
						);
					})}
				</div>
			)}
		</Modal>
	);
}
