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
		if (!el) return;
		const isNativeFocusable =
			el.matches('input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled), a[href], summary, [contenteditable="true"]') ||
			(el.hasAttribute('tabindex') && el.getAttribute('tabindex') !== '-1');
		const target =
			el.getAttribute('role') === 'radiogroup' || !isNativeFocusable
				? el.querySelector<HTMLInputElement>('input[type="radio"]:checked:not(:disabled)') ??
				  el.querySelector<HTMLInputElement>('input[type="radio"]:not(:disabled)') ??
				  el.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])') ??
				  el
				: el;
		target?.focus?.();
		const scrollEl = el.getAttribute('role') === 'radiogroup' ? el : target ?? el;
		if (typeof scrollEl?.scrollIntoView === 'function') scrollEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
	}, 0);
}

/**
 * One line under a record's Status (6.11.1): what the chosen status will ask for, so nobody
 * finds the required fields only after scrolling to the end of the form.
 */
const STATUS_HINTS: Record<string, string> = {
	'workshop:Scheduled': 'Planned. Add the numbers and a story after the workshop has taken place.',
	'workshop:Confirmed': 'The dates and the host are confirmed.',
	'workshop:Ongoing': 'The workshop is taking place now.',
	'workshop:Completed': 'Completed asks for the books used and one story from the workshop.',
	'workshop:Cancelled': 'Cancelled asks for a short reason.',
	'implementation:Scheduled': 'Planned. Classes have not started yet.',
	'implementation:Currently Ongoing': 'Classes are meeting now. Update enrolment as it changes.',
	'implementation:Graduated': 'Graduated asks for the number of graduates, one story, and whether the class continues next semester.',
	'implementation:Halted': 'Halted asks for the reason the classes stopped.',
};

export function statusHint(kind: 'workshop' | 'implementation', status: string): string {
	return STATUS_HINTS[`${kind}:${status}`] ?? '';
}

/**
 * Whole-number fields (6.11.1): the numeric keypad on phones, and no "e", "+", "-" or decimals,
 * which type="number" accepts by default. Spread onto <input type="number">.
 */
export const WHOLE_NUMBER = {
	inputMode: 'numeric' as const,
	step: 1,
	onKeyDown: (e: { key: string; preventDefault: () => void }) => {
		if (e.key === 'e' || e.key === 'E' || e.key === '+' || e.key === '-' || e.key === '.' || e.key === ',') e.preventDefault();
	},
};
