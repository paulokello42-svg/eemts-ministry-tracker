/** Helpers shared by the React record forms. */
import { getLegacy } from '../legacy';

/** The legacy confirm modal (resolves true when there is none, like ui.js without Bootstrap). */
export async function confirmAsk(title: string, message: string, label: string, danger = false): Promise<boolean> {
	const fn = window.EEMTS_UI?.confirmDialog;
	return fn ? fn(title, message, label, danger) : true;
}

/** Nations the signed-in user may write to (context.editableNations). */
export function editableNations(): string[] {
	const ctx = getLegacy().getState().context as { editableNations?: unknown[] } | null;
	return (ctx?.editableNations ?? []).map(String);
}

/** Material-language groups for a <select>, with the current value kept when it is not listed. */
export function languageGroups(selected: string): Array<{ group: string; items: string[] }> {
	const catalog = window.EEMTS_UI?.getLanguageCatalog?.() ?? { Languages: ['English (US)'] };
	const seen = new Set<string>();
	const groups = Object.entries(catalog).map(([group, items]) => ({
		group,
		items: (items ?? []).map((l) => String(l).trim()).filter((l) => l && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase())),
	}));
	if (selected && !seen.has(selected.toLowerCase())) groups.unshift({ group: 'Current', items: [selected] });
	return groups.filter((g) => g.items.length);
}

export function LanguageOptions({ selected }: { selected: string }) {
	return (
		<>
			{languageGroups(selected).map((g) => (
				<optgroup key={g.group} label={g.group}>
					{g.items.map((l) => (
						<option key={l} value={l}>
							{l}
						</option>
					))}
				</optgroup>
			))}
		</>
	);
}

/** Shows the after-save result the way modals.js does, then runs the portal's after-save step. */
export async function afterSave(meta: EemtsSavedMeta): Promise<void> {
	if (window.EEMTS_Modals?.notifySaved) await window.EEMTS_Modals.notifySaved(meta);
	else await getLegacy().refreshWorkspace();
}

/**
 * After a failed validation, moves focus to the first invalid control in the open form, in page
 * order (fields, radio groups and story fields alike), or to the form's error alert.
 */
export function focusFirstInvalid(): void {
	window.setTimeout(() => {
		const modal = document.querySelector('.eemts-ui-modal');
		const el =
			modal?.querySelector<HTMLElement>('[aria-invalid="true"], input.is-invalid, select.is-invalid, textarea.is-invalid') ??
			modal?.querySelector<HTMLElement>('[role="alert"]');
		el?.focus?.();
		if (typeof el?.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'center' });
	}, 0);
}
