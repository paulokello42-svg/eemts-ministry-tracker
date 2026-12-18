/**
 * Inline approval card for the stock forms: Current → +Requested → Projected for one material in
 * one nation, so a decision shows its effect on the national stock before it is made.
 */
import { useEffect, useState } from 'react';
import { fmt as fmtLocale, tr } from '../../i18n';
import { getLegacy } from '../../legacy';
import type { InventoryRow, StockDelta } from './model';

export type NationStock = { status: 'loading' } | { status: 'ready'; row: InventoryRow | null } | { status: 'unavailable' };

/**
 * One nation's balance for one program. `exact=1` makes the server answer only for that nation
 * (without it, a nation outside the user's scope would silently return every allowed nation).
 */
export function useNationStock(nation: string, programId: number): NationStock {
	const [stock, setStock] = useState<NationStock>({ status: 'loading' });
	useEffect(() => {
		if (!nation || !programId) {
			setStock({ status: 'unavailable' });
			return;
		}
		let live = true;
		setStock({ status: 'loading' });
		const q = new URLSearchParams();
		q.append('nations[]', nation);
		q.set('program_id', String(programId));
		q.set('exact', '1');
		getLegacy()
			.apiFetch<{ byProgram?: InventoryRow[] } | null>(`/inventory?${q.toString()}`)
			.then((res) => {
				if (!live) return;
				const rows = Array.isArray(res?.byProgram) ? res.byProgram : null;
				if (!rows) setStock({ status: 'unavailable' });
				else setStock({ status: 'ready', row: rows.find((r) => Number(r.programId) === programId) ?? null });
			})
			.catch(() => {
				if (live) setStock({ status: 'unavailable' });
			});
		return () => {
			live = false;
		};
	}, [nation, programId]);
	return stock;
}

const fmt = (n: number) => fmtLocale(n);

export function StockDeltaCard({
	stock,
	delta,
	nation,
	requestedLabel = tr('Requested'),
	projectedLabel = tr('After delivery'),
	note,
}: {
	stock: NationStock;
	delta: StockDelta | null;
	nation: string;
	requestedLabel?: string;
	projectedLabel?: string;
	note?: string;
}) {
	if (stock.status === 'loading') {
		return (
			<div className="eemts-rx-delta-card tw-mb-4 eemts-ui-small tw-text-eemts-muted-text" role="status">
				{tr('Loading')} {nation} {tr('stock…')}
			</div>
		);
	}
	if (stock.status === 'unavailable' || !delta) {
		return (
			<div className="eemts-rx-delta-card tw-mb-4 eemts-ui-small tw-text-eemts-muted-text">
				{stock.status === 'unavailable' ? `${nation} ${tr('stock balance is not available here.')}` : `${tr('No')} ${nation} ${tr('stock is recorded for this program yet.')}`}
			</div>
		);
	}
	const sign = delta.declined ? '' : '+';
	return (
		<section className="eemts-rx-delta-card tw-mb-4" aria-label={`${delta.materialName} ${tr('stock in')} ${nation}`}>
			<div className="eemts-rx-delta-title tw-mb-2 eemts-ui-small tw-font-semibold">
				{delta.materialName} · {nation}
			</div>
			<dl className="eemts-rx-delta-row tw-mb-0">
				<div>
					<dt>{tr('Current')}</dt>
					<dd className="eemts-tabular">{fmt(delta.current)}</dd>
				</div>
				<div aria-hidden="true" className="eemts-rx-delta-arrow">
					→
				</div>
				<div>
					<dt>{requestedLabel}</dt>
					<dd className={`eemts-tabular${delta.declined ? ' is-declined' : ' eemts-text-blue'}`}>
						{sign}
						{fmt(delta.requested)}
					</dd>
				</div>
				<div aria-hidden="true" className="eemts-rx-delta-arrow">
					→
				</div>
				<div>
					<dt>{delta.declined ? tr('Stays at') : projectedLabel}</dt>
					<dd className="eemts-tabular is-total">{fmt(delta.projected)}</dd>
				</div>
			</dl>
			{note ? <div className="tw-mt-2 eemts-ui-small tw-text-eemts-muted-text">{note}</div> : null}
		</section>
	);
}
