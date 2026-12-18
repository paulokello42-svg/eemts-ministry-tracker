import { useState } from 'react';
import { tr, useLocaleVersion } from '../i18n';
import { getLegacy } from '../legacy';
import { Alert, Button } from '../ui';

/**
 * Shown by a data screen when the workspace data never loaded (no cached copy either),
 * instead of an empty state that would wrongly say there are no records.
 */
export function LoadErrorAlert({ message }: { message: string }) {
	useLocaleVersion();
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
		<Alert tone="danger" className="tw-my-4 tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2">
			<span>
				<strong>{tr('Ministry data could not be loaded.')}</strong> {message}
			</span>
			<Button variant="primary" size="sm" onClick={() => void retry()} disabled={retrying}>
				{retrying ? tr('Retrying...') : tr('Retry')}
			</Button>
		</Alert>
	);
}
