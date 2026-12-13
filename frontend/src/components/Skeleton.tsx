/**
 * Reusable content-shaped shimmer skeletons built on .eemts-skel (CLAUDE.md §8B, GEMINI.md Rule 3).
 */
export function KpiSkeletonStrip({ count = 4 }: { count?: number }) {
	return (
		<div className="tw-mb-4 tw-grid tw-grid-cols-2 tw-gap-2 md:tw-grid-cols-4 md:tw-gap-4" aria-busy="true" aria-label="Loading summary metrics">
			{Array.from({ length: count }, (_, i) => (
				<div key={i}>
					<div className="eemts-mini-kpi">
						<div className="eemts-skel eemts-skel-lg tw-mb-2" style={{ width: '48%' }} />
						<div className="eemts-skel" style={{ width: '74%' }} />
					</div>
				</div>
			))}
		</div>
	);
}

export function TableSkeleton({ rows = 5, cols = 5, label = 'Loading records' }: { rows?: number; cols?: number; label?: string }) {
	return (
		<div className="eemts-ui-table-wrap" aria-busy="true" aria-label={label}>
			<table className="eemts-ui-table eemts-airy-table tw-align-middle tw-mb-0">
				<tbody>
					{Array.from({ length: rows }, (_, r) => (
						<tr key={r}>
							{Array.from({ length: cols }, (_, c) => (
								<td key={c}>
									<div className="eemts-skel" style={{ width: c === 0 ? '68%' : c === cols - 1 ? '45%' : '82%', height: 14 }} />
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

export function TableBodySkeleton({ rows = 4, colSpan }: { rows?: number; colSpan: number }) {
	return (
		<>
			{Array.from({ length: rows }, (_, r) => (
				<tr key={`skel-${r}`} aria-hidden="true">
					<td colSpan={colSpan} className="tw-py-2">
						<div className="eemts-skel" style={{ width: `${72 + ((r * 13) % 24)}%`, height: 14 }} />
					</td>
				</tr>
			))}
		</>
	);
}
