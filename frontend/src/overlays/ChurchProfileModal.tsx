/**
 * 360° Local Church Ministry Profile modal.
 * Replaces legacy Bootstrap #eemtsChurchProfileModal + openChurchProfileModal() in governance-hub.js.
 */
import { useEffect, useState } from 'react';
import { NationBadge } from '../components/NationBadge';
import { tr, useLocaleVersion } from '../i18n';
import { apiFetch } from '../legacy';
import { Alert, Modal } from '../ui';

interface ChurchProfilePayload {
	church?: {
		name?: string;
		nation_name?: string;
		zone_name?: string;
		city_town?: string;
		coord_name?: string;
	};
	workshops?: Array<{
		code?: string;
		program_name?: string;
		status?: string;
		start_date?: string;
		participants_count?: number;
	}>;
	implementations?: Array<{
		code?: string;
		program_name?: string;
		status?: string;
		semester?: string | number;
		start_date?: string;
		grad_participants?: number;
	}>;
}

export function ChurchProfileModal({ churchId, onClose }: { churchId: number | null; onClose: () => void }) {
	useLocaleVersion();
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState('');
	const [data, setData] = useState<ChurchProfilePayload | null>(null);

	useEffect(() => {
		if (!churchId || churchId <= 0) {
			setData(null);
			setError('');
			setLoading(false);
			return undefined;
		}
		const controller = new AbortController();
		setLoading(true);
		setError('');
		setData(null);

		apiFetch<ChurchProfilePayload>(`/church-profile/${encodeURIComponent(String(churchId))}`, { signal: controller.signal })
			.then((res) => {
				if (!controller.signal.aborted) setData(res ?? {});
			})
			.catch((err) => {
				if (controller.signal.aborted) return;
				setError(err instanceof Error && err.message ? err.message : 'Unable to load church profile.');
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});

		return () => controller.abort();
	}, [churchId]);

	const open = Boolean(churchId && churchId > 0);
	const ch = data?.church ?? {};
	const wsList = Array.isArray(data?.workshops) ? data.workshops : [];
	const implList = Array.isArray(data?.implementations) ? data.implementations : [];
	const totalGrad = implList.reduce((acc, i) => acc + (Number(i.grad_participants) || 0), 0);
	const title = data ? String(ch.name || 'Local Church Profile') : tr('360° Local Church Profile');

	return (
		<Modal open={open} onClose={onClose} title={title} size="lg">
			{loading ? (
				<div className="tw-p-2" aria-busy="true">
					<div className="eemts-skel eemts-skel-lg tw-mb-2" style={{ width: '45%' }} />
					<div className="eemts-skel tw-mb-2" style={{ width: '75%' }} />
					<div className="eemts-skel" style={{ height: 84, width: '100%' }} />
				</div>
			) : error ? (
				<Alert tone="danger" className="eemts-ui-small tw-mb-0">
					{error}
				</Alert>
			) : (
				<>
					{(ch.nation_name || ch.zone_name || ch.city_town) && (
						<div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-4">
							{ch.nation_name && <NationBadge nation={ch.nation_name} />}
							{ch.zone_name && <span className="eemts-soft-badge">{ch.zone_name}</span>}
							{ch.city_town && <span className="eemts-soft-badge">{ch.city_town}</span>}
						</div>
					)}

					<div className="tw-grid tw-grid-cols-12 tw-gap-2 tw-mb-4">
						<div className="tw-col-span-4">
							<div className="eemts-mini-kpi">
								<div className="eemts-mini-kpi-val eemts-tabular">{wsList.length.toLocaleString()}</div>
								<div className="eemts-mini-kpi-lbl">{tr('Workshops')}</div>
							</div>
						</div>
						<div className="tw-col-span-4">
							<div className="eemts-mini-kpi">
								<div className="eemts-mini-kpi-val eemts-tabular">{implList.length.toLocaleString()}</div>
								<div className="eemts-mini-kpi-lbl">{tr('Implementations')}</div>
							</div>
						</div>
						<div className="tw-col-span-4">
							<div className="eemts-mini-kpi">
								<div className="eemts-mini-kpi-val eemts-tabular">{totalGrad.toLocaleString()}</div>
								<div className="eemts-mini-kpi-lbl">{tr('Graduated')}</div>
							</div>
						</div>
					</div>

					{ch.coord_name && (
						<div className="eemts-ui-small tw-text-eemts-muted-text tw-mb-4">
							{tr('Local Coordinator:')}{' '}
							<strong className="tw-text-eemts-text">{ch.coord_name}</strong>
						</div>
					)}

					<h6 className="eemts-card-title tw-mb-2">{tr('Ministry History')}</h6>
					{implList.length > 0 || wsList.length > 0 ? (
						<div className="tw-flex tw-flex-col tw-gap-2">
							{implList.map((im, idx) => (
								<div key={`im-${im.code || idx}`} className="eemts-sp-prog">
									<div className="tw-flex tw-justify-between tw-items-center tw-gap-2">
										<strong className="eemts-ui-small tw-text-eemts-text">
											{`${im.code || ''} · ${im.program_name || ''}`}
										</strong>
										<span className="eemts-soft-badge">{im.status || ''}</span>
									</div>
									<div className="eemts-card-sub">
										{`Sem ${im.semester || '1'} · ${im.start_date || '—'} · Graduated: ${Number(im.grad_participants || 0).toLocaleString()}`}
									</div>
								</div>
							))}
							{wsList.map((ws, idx) => (
								<div key={`ws-${ws.code || idx}`} className="eemts-sp-prog">
									<div className="tw-flex tw-justify-between tw-items-center tw-gap-2">
										<strong className="eemts-ui-small tw-text-eemts-text">
											{`${ws.code || ''} · ${ws.program_name || ''}`}
										</strong>
										<span className="eemts-soft-badge">{ws.status || ''}</span>
									</div>
									<div className="eemts-card-sub">
										{`${ws.start_date || '—'} · Trained: ${Number(ws.participants_count || 0).toLocaleString()}`}
									</div>
								</div>
							))}
						</div>
					) : (
						<div className="eemts-gov-empty">
							{tr('No workshops or implementations linked to this church yet.')}
						</div>
					)}
				</>
			)}
		</Modal>
	);
}
