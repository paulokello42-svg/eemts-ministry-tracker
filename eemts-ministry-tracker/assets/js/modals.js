window.EEMTS_Modals = (() => {
	let onSavedFn = async () => {};

	function init({ onSaved } = {}) {
		if (typeof onSaved === 'function') onSavedFn = onSaved;
	}

	/* The React record and stock forms own all modal data entry; this bridge preserves window.EEMTS_Modals. */
	function openInReact(method, args) {
		const forms = window.EEMTS_ReactForms;
		if (!forms || typeof forms[method] !== 'function') return false;
		try {
			return forms[method](...args) === true;
		} catch (err) {
			console.error('[EEMTS React] form failed:', err);
			return false;
		}
	}

	/* Runs the portal's after-save step (refresh, story builder prompt) for forms saved outside this module. */
	async function notifySaved(meta) {
		await onSavedFn(meta);
	}

	function openWorkshopModal(existingRow = null, defaultProgId = 0, defaultNation = '', opts = {}) {
		if (openInReact('openWorkshop', [existingRow, defaultProgId, defaultNation, opts])) return;
		window.EEMTS_UI?.toast('Workshop form is loading — please try again.', 'info');
	}

	function openImplementationModal(existingRow = null, defaultProgId = 0, defaultNation = '', opts = {}) {
		if (openInReact('openImplementation', [existingRow, defaultProgId, defaultNation, opts])) return;
		window.EEMTS_UI?.toast('Implementation form is loading — please try again.', 'info');
	}

	function openRestockModal(defaultProgId = 0, defaultNation = '') {
		if (openInReact('openRestock', [defaultProgId, defaultNation])) return;
		window.EEMTS_UI?.toast('Restock form is loading — please try again.', 'info');
	}

	function openAddBooksModal(defaultProgId = 0, defaultNation = '') {
		if (openInReact('openAddBooks', [defaultProgId, defaultNation])) return;
		window.EEMTS_UI?.toast('Add Books form is loading — please try again.', 'info');
	}

	function openHfkGuidanceModal(reqRow) {
		if (!reqRow) return;
		if (openInReact('openHfkGuidance', [reqRow])) return;
		window.EEMTS_UI?.toast('HFK Guidance tool is loading — please try again.', 'info');
	}

	return { init, openWorkshopModal, openImplementationModal, openRestockModal, openAddBooksModal, openHfkGuidanceModal, notifySaved };
})();
