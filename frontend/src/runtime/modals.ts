/**
 * Native TypeScript runtime bridge for window.EEMTS_Modals.
 * Delegates all record and stock modal entry to the React FormsHost (`window.EEMTS_ReactForms`).
 */

type OnSavedCallback = (meta?: Record<string, unknown>) => Promise<void> | void;

export interface ModalsRuntime {
	init: (opts?: { onSaved?: OnSavedCallback }) => void;
	openWorkshopModal: (existingRow?: unknown, defaultProgId?: number, defaultNation?: string, opts?: Record<string, unknown>) => void;
	openImplementationModal: (existingRow?: unknown, defaultProgId?: number, defaultNation?: string, opts?: Record<string, unknown>) => void;
	openRestockModal: (defaultProgId?: number, defaultNation?: string) => void;
	openAddBooksModal: (defaultProgId?: number, defaultNation?: string) => void;
	openHfkGuidanceModal: (reqRow?: unknown) => void;
	notifySaved: (meta?: Record<string, unknown>) => Promise<void>;
}

export function createModalsRuntime(): ModalsRuntime {
	let onSavedFn: OnSavedCallback = async () => {};

	function init({ onSaved }: { onSaved?: OnSavedCallback } = {}): void {
		if (typeof onSaved === 'function') onSavedFn = onSaved;
	}

	function openInReact(method: string, args: unknown[]): boolean {
		const forms = (window as unknown as { EEMTS_ReactForms?: Record<string, unknown> }).EEMTS_ReactForms;
		const fn = forms?.[method];
		if (typeof fn !== 'function') return false;
		try {
			return (fn as (...a: unknown[]) => unknown)(...args) === true;
		} catch (err) {
			console.error('[EEMTS React] form failed:', err);
			return false;
		}
	}

	/** No React form answered (its host failed): say so and offer a reload instead of a dead end. */
	function formUnavailable(label: string): void {
		const reload = (): void => {
			if (typeof window.EEMTS_recoverReload === 'function') window.EEMTS_recoverReload();
			else window.location.reload();
		};
		window.EEMTS_UI?.toast(`${label} could not open. Reload the portal and try again; your saved and queued work is kept.`, 'danger', 9000, { actionLabel: 'Reload', onAction: reload, dedupeKey: 'eemts-form-failed' });
	}

	async function notifySaved(meta?: Record<string, unknown>): Promise<void> {
		await onSavedFn(meta);
	}

	function openWorkshopModal(existingRow: unknown = null, defaultProgId = 0, defaultNation = '', opts: Record<string, unknown> = {}): void {
		if (openInReact('openWorkshop', [existingRow, defaultProgId, defaultNation, opts])) return;
		formUnavailable('The Workshop form');
	}

	function openImplementationModal(existingRow: unknown = null, defaultProgId = 0, defaultNation = '', opts: Record<string, unknown> = {}): void {
		if (openInReact('openImplementation', [existingRow, defaultProgId, defaultNation, opts])) return;
		formUnavailable('The Implementation form');
	}

	function openRestockModal(defaultProgId = 0, defaultNation = ''): void {
		if (openInReact('openRestock', [defaultProgId, defaultNation])) return;
		formUnavailable('The Restock form');
	}

	function openAddBooksModal(defaultProgId = 0, defaultNation = ''): void {
		if (openInReact('openAddBooks', [defaultProgId, defaultNation])) return;
		formUnavailable('The Add Books form');
	}

	function openHfkGuidanceModal(reqRow?: unknown): void {
		if (!reqRow) return;
		if (openInReact('openHfkGuidance', [reqRow])) return;
		formUnavailable('The HFK Guidance tool');
	}

	return { init, openWorkshopModal, openImplementationModal, openRestockModal, openAddBooksModal, openHfkGuidanceModal, notifySaved };
}

export function initModalsRuntime(force = false): ModalsRuntime {
	const w = window as unknown as { EEMTS_Modals?: ModalsRuntime };
	if (force || !w.EEMTS_Modals) {
		w.EEMTS_Modals = createModalsRuntime();
	}
	return w.EEMTS_Modals;
}
