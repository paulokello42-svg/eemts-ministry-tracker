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

	async function notifySaved(meta?: Record<string, unknown>): Promise<void> {
		await onSavedFn(meta);
	}

	function openWorkshopModal(existingRow: unknown = null, defaultProgId = 0, defaultNation = '', opts: Record<string, unknown> = {}): void {
		if (openInReact('openWorkshop', [existingRow, defaultProgId, defaultNation, opts])) return;
		window.EEMTS_UI?.toast('Workshop form is loading — please try again.', 'info');
	}

	function openImplementationModal(existingRow: unknown = null, defaultProgId = 0, defaultNation = '', opts: Record<string, unknown> = {}): void {
		if (openInReact('openImplementation', [existingRow, defaultProgId, defaultNation, opts])) return;
		window.EEMTS_UI?.toast('Implementation form is loading — please try again.', 'info');
	}

	function openRestockModal(defaultProgId = 0, defaultNation = ''): void {
		if (openInReact('openRestock', [defaultProgId, defaultNation])) return;
		window.EEMTS_UI?.toast('Restock form is loading — please try again.', 'info');
	}

	function openAddBooksModal(defaultProgId = 0, defaultNation = ''): void {
		if (openInReact('openAddBooks', [defaultProgId, defaultNation])) return;
		window.EEMTS_UI?.toast('Add Books form is loading — please try again.', 'info');
	}

	function openHfkGuidanceModal(reqRow?: unknown): void {
		if (!reqRow) return;
		if (openInReact('openHfkGuidance', [reqRow])) return;
		window.EEMTS_UI?.toast('HFK Guidance tool is loading — please try again.', 'info');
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
