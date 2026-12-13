import { useState } from 'react';
import { getLegacy } from '../legacy';

/**
 * Shown by a data screen when the workspace data never loaded (no cached copy either),
 * instead of an empty state that would wrongly say there are no records.
 */
export function LoadErrorAlert({ message }: { message: string }) {
	const [retrying, setRetrying] = useState(false);
	const retry = async () => {
		setRetrying(true);
		try {
			await getLegacy().refreshWorkspace();
		} catch {
			// The failure is reported again through loadError.
		} finally {
			setRetrying(false);
		}
	};
	return (
		<div className="alert alert-danger d-flex flex-wrap align-items-center justify-content-between gap-2 my-3" role="alert">
			<span>
				<strong>Ministry data could not be loaded.</strong> {message}
			</span>
			<button type="button" className="btn btn-sm eemts-btn-primary fw-semibold" onClick={() => void retry()} disabled={retrying}>
				{retrying ? 'Retrying...' : 'Retry'}
			</button>
		</div>
	);
}
