/**
 * Access scope picker (6.11.1). The scope used to be free text ("East Africa or Uganda, Kenya"),
 * so a typo silently granted the wrong place or none. Places now come from the signed-in user's
 * own geography (Global → Continent → Region → Nation) and show as chips. A zone or church can
 * still be typed and added with Enter: those are matched on the server (RbacGuard), which keeps
 * reading the same comma-separated `jurisdiction_scope` text.
 */
import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { Icon } from '../../components/Icon';
import { tr, useLocaleVersion } from '../../i18n';
import { addScopeToken, removeScopeToken, scopeTokens, type ScopeOption } from './model';

const MAX_SUGGESTIONS = 8;

export function ScopePicker({
	id,
	value,
	onChange,
	draft,
	onDraftChange,
	options,
	invalid,
	errorId,
}: {
	id: string;
	/** Committed scope, comma-separated (the form value). */
	value: string;
	onChange: (scope: string) => void;
	/** Text typed but not yet added; the form adds it on save. */
	draft: string;
	onDraftChange: (text: string) => void;
	options: ReadonlyArray<ScopeOption>;
	invalid?: boolean;
	errorId?: string;
}) {
	useLocaleVersion();
	const uid = useId();
	const listId = `${uid}-list`;
	const hintId = `${uid}-hint`;
	const [open, setOpen] = useState(false);
	const [active, setActive] = useState(0);
	const tokens = scopeTokens(value);
	const known = useMemo(() => new Map(options.map((o) => [o.value.toLowerCase(), o])), [options]);

	const suggestions = useMemo(() => {
		const q = draft.trim().toLowerCase();
		const picked = new Set(tokens.map((t) => t.toLowerCase()));
		return options
			.filter((o) => !picked.has(o.value.toLowerCase()) && (!q || o.value.toLowerCase().includes(q) || o.sub.toLowerCase().includes(q)))
			.slice(0, MAX_SUGGESTIONS);
	}, [draft, options, tokens]);

	const commit = (text: string) => {
		const t = text.trim();
		if (!t) return;
		const canonical = known.get(t.toLowerCase())?.value ?? t;
		onChange(addScopeToken(tokens, canonical).join(', '));
		onDraftChange('');
		setActive(0);
	};

	const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			setOpen(true);
			setActive((i) => (suggestions.length ? (i + 1) % suggestions.length : 0));
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			setOpen(true);
			setActive((i) => (suggestions.length ? (i - 1 + suggestions.length) % suggestions.length : 0));
		} else if (e.key === 'Enter' || e.key === ',') {
			if (!draft.trim() && e.key === 'Enter' && !(open && suggestions[active])) return;
			e.preventDefault();
			// An exact typed name wins over the highlighted suggestion.
			const exact = known.get(draft.trim().toLowerCase());
			commit(exact ? exact.value : open && suggestions[active] ? suggestions[active]!.value : draft);
		} else if (e.key === 'Escape') {
			if (open) {
				e.stopPropagation();
				setOpen(false);
			}
		} else if (e.key === 'Backspace' && !draft && tokens.length) {
			onChange(removeScopeToken(tokens, tokens[tokens.length - 1]!).join(', '));
		}
	};

	const showList = open && suggestions.length > 0;
	const activeOption = showList ? suggestions[Math.min(active, suggestions.length - 1)] : undefined;

	return (
		<div className={`eemts-rx-scope${invalid ? ' has-error' : ''}`}>
			{tokens.length > 0 && (
				<ul className="eemts-rx-scope-chips" aria-label={tr('Chosen places')}>
					{tokens.map((t) => {
						const opt = known.get(t.toLowerCase());
						return (
							<li key={t.toLowerCase()} className={`eemts-rx-scope-chip${opt ? '' : ' is-custom'}`}>
								<span translate="no">{opt?.value ?? t}</span>
								<span className="eemts-rx-scope-chip-kind">{opt ? tr(opt.kind) : tr('Zone or church')}</span>
								<button
									type="button"
									className="eemts-rx-scope-chip-x"
									aria-label={`${tr('Remove')} ${opt?.value ?? t}`}
									onClick={() => onChange(removeScopeToken(tokens, t).join(', '))}
								>
									<Icon name="x" className="eemts-icon-xs" />
								</button>
							</li>
						);
					})}
				</ul>
			)}
			<div className="eemts-rx-scope-field">
				<input
					id={id}
					type="text"
					role="combobox"
					autoComplete="off"
					className="eemts-ui-control eemts-ui-control-sm eemts-pill-input"
					placeholder={tokens.length ? tr('Add another place') : tr('Search a continent, region or nation')}
					aria-expanded={showList}
					aria-controls={listId}
					aria-autocomplete="list"
					aria-activedescendant={activeOption ? `${uid}-opt-${suggestions.indexOf(activeOption)}` : undefined}
					aria-invalid={invalid || undefined}
					aria-describedby={[errorId, hintId].filter(Boolean).join(' ') || undefined}
					value={draft}
					onChange={(e) => {
						onDraftChange(e.target.value);
						setOpen(true);
						setActive(0);
					}}
					onFocus={() => setOpen(true)}
					onBlur={() => setOpen(false)}
					onKeyDown={onKeyDown}
				/>
				<ul id={listId} role="listbox" aria-label={tr('Places')} className="eemts-rx-scope-list" hidden={!showList}>
					{showList &&
						suggestions.map((o, i) => (
							<li
								key={`${o.kind}:${o.value}`}
								id={`${uid}-opt-${i}`}
								role="option"
								aria-selected={i === active}
								className={`eemts-rx-scope-opt${i === active ? ' is-active' : ''}`}
								onMouseDown={(e) => e.preventDefault()}
								onMouseEnter={() => setActive(i)}
								onClick={() => commit(o.value)}
							>
								<span className="eemts-rx-scope-opt-name" translate="no">
									{o.value}
								</span>
								<span className="eemts-rx-scope-opt-sub">{o.sub ? `${tr(o.kind)} · ${o.sub}` : tr(o.kind)}</span>
							</li>
						))}
				</ul>
			</div>
			<div id={hintId} className="eemts-rx-scope-hint">
				{tr('Pick places from the list. For a zone or church, type its name and press Enter.')}
			</div>
		</div>
	);
}
