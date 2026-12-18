/**
 * What the portal shows when part of it fails. The legacy UI that error boundaries used to hand back
 * to is gone, so a failure must never end in an empty tab or an empty sign-in screen: boundaries
 * render <RecoveryPanel>, and a part that failed to download (usually an old cached file after an
 * update) reloads the portal once by itself.
 *
 * recoverAndReload() prefers window.EEMTS_recoverReload, defined inline in portal-shell.php so it also
 * works when this bundle never started: it drops the service worker's cached app files (only when
 * online), asks the worker to update, and reloads.
 */
import { tr, useLocaleVersion } from '../i18n';
import { Button } from './Button';

const AUTO_KEY = 'eemts_recover_at';
const AUTO_WINDOW_MS = 60_000;

const CHUNK_ERROR_PATTERNS = [
	/failed to fetch dynamically imported module/i,
	/error loading dynamically imported module/i,
	/importing a module script failed/i,
	/unable to preload css/i,
	/does not provide an export named/i,
	/loading chunk .* failed/i,
];

/** Whether an error means a part of the bundle could not be downloaded or did not match this build. */
export function isChunkLoadError(err: unknown): boolean {
	if (!err) return false;
	const name = (err as { name?: unknown }).name;
	if (name === 'ChunkLoadError') return true;
	const message = String((err as { message?: unknown }).message ?? err);
	return CHUNK_ERROR_PATTERNS.some((re) => re.test(message));
}

/** Clears stale cached app files (when online) and reloads the portal. */
export function recoverAndReload(): void {
	try {
		sessionStorage.setItem(AUTO_KEY, String(Date.now()));
	} catch {
		// private mode: reload anyway
	}
	if (typeof window.EEMTS_recoverReload === 'function') {
		window.EEMTS_recoverReload();
		return;
	}
	window.location.reload();
}

/**
 * Reloads by itself after a failed download, at most once a minute, so a stale cache heals without
 * the user doing anything but a real bug cannot loop. Returns whether it reloaded.
 */
export function maybeAutoRecover(err: unknown): boolean {
	if (!isChunkLoadError(err)) return false;
	if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
	try {
		const last = Number(sessionStorage.getItem(AUTO_KEY) || '0');
		if (last > 0 && Date.now() - last < AUTO_WINDOW_MS) return false;
	} catch {
		return false;
	}
	recoverAndReload();
	return true;
}

export interface RecoveryPanelProps {
	title: string;
	message?: string;
}

/** A calm, accessible failure card with a Reload button. */
export function RecoveryPanel({ title, message }: RecoveryPanelProps) {
	useLocaleVersion();
	const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
	return (
		<div className="eemts-card eemts-recovery-panel tw-p-4 md:tw-p-6 tw-mb-4" role="alert" data-eemts-recovery="">
			<h2 className="tw-text-base tw-font-semibold tw-text-eemts-text tw-mb-2">{tr(title)}</h2>
			<p className="tw-text-sm tw-text-eemts-muted-text tw-mb-3">
				{message
					? tr(message)
					: tr(
							offline
								? 'You are offline and part of the portal is not saved on this device. Reconnect, then reload.'
								: 'Part of the portal did not load, often right after an update. Reload to get the latest version. Your saved and queued work is kept.',
						)}
			</p>
			<Button variant="primary" onClick={recoverAndReload}>
				{tr('Reload portal')}
			</Button>
		</div>
	);
}
