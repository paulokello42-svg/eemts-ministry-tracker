/**
 * Global Command Search palette (Ctrl/Cmd + K).
 * Replaces legacy Bootstrap #eemtsCommandSearchModal in state.js + portal-shell.php.
 */
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { canAccessNationHub } from '../chrome/chromeHelpers';
import { tr, useLocaleVersion } from '../i18n';
import { getLegacy } from '../legacy';
import { Modal, SearchField } from '../ui';
import { useLegacyState } from '../useLegacyState';
import { showPortalTabByPaneId } from './chromeController';

interface CommandItem {
	id: string;
	kind: string;
	title: string;
	sub: string;
	act: 'scope' | 'program' | 'workshop' | 'implementation' | 'toggle-low-data' | 'toggle-theme' | 'calendar';
	scopeType?: 'continent' | 'region' | 'nation';
	scopeKey?: string;
	progId?: number;
	code?: string;
}

export function CommandSearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
	useLocaleVersion();
	const context = useLegacyState((s) => s.context);
	const programs = useLegacyState((s) => s.programs);
	const workshops = useLegacyState((s) => s.workshops);
	const implementations = useLegacyState((s) => s.implementations);

	const [query, setQuery] = useState('');
	const deferredQuery = useDeferredValue(query);
	const [activeIdx, setActiveIdx] = useState(0);
	const inputRef = useRef<HTMLInputElement>(null);
	const wasOpenRef = useRef(open);
	const listboxId = useId();

	useEffect(() => {
		const transitionedOpen = open && !wasOpenRef.current;
		wasOpenRef.current = open;
		if (!open) return;
		if (transitionedOpen) {
			setQuery('');
			setActiveIdx(0);
		}
		const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
		return () => window.clearTimeout(timer);
	}, [open]);

	const items = useMemo<CommandItem[]>(() => {
		const q = deferredQuery.trim().toLowerCase();
		const out: CommandItem[] = [];
		const cmap = (context?.continentMap as Record<string, Record<string, string[]>> | undefined) ?? {};
		const flagFn = window.EEMTS_UI?.nationWithFlag;

		Object.keys(cmap).forEach((cName) => {
			if (!q || cName.toLowerCase().includes(q)) {
				out.push({ id: `c:${cName}`, kind: 'Continent', title: cName, sub: 'Continental Ministry', act: 'scope', scopeType: 'continent', scopeKey: cName });
			}
			const regions = cmap[cName] ?? {};
			Object.keys(regions).forEach((rName) => {
				if (!q || rName.toLowerCase().includes(q)) {
					out.push({ id: `r:${cName}:${rName}`, kind: 'Region', title: rName, sub: cName, act: 'scope', scopeType: 'region', scopeKey: rName });
				}
				(regions[rName] ?? []).forEach((nName) => {
					if (!q || nName.toLowerCase().includes(q)) {
						out.push({
							id: `n:${nName}`,
							kind: 'Nation',
							title: flagFn ? flagFn(nName) : nName,
							sub: `${rName} · ${cName}`,
							act: 'scope',
							scopeType: 'nation',
							scopeKey: nName,
						});
					}
				});
			});
		});

		programs.forEach((p) => {
			const pName = String(p.name || '');
			const pCode = String(p.code_prefix || '');
			const pCat = String(p.category || 'general').toUpperCase();
			if (!q || `${pName} ${pCode}`.toLowerCase().includes(q)) {
				out.push({ id: `p:${String(p.id)}`, kind: 'Program', title: pName, sub: `${pCat} Training Program`, act: 'program', progId: Number(p.id) || 0 });
			}
		});

		if (q.length >= 2) {
			workshops.slice(0, 60).forEach((w) => {
				const code = String(w.code || '');
				const host = String(w.host || '');
				const loc = String(w.location || '');
				const nation = String(w.nation || '');
				if (`${code} ${host} ${loc} ${nation}`.toLowerCase().includes(q)) {
					out.push({
						id: `w:${code}`,
						kind: 'Workshop',
						title: `${code} — ${host || loc}`,
						sub: `${nation} · ${String(w.programName || '')} (${String(w.status || '')})`,
						act: 'workshop',
						code,
					});
				}
			});
			implementations.slice(0, 60).forEach((im) => {
				const code = String(im.code || '');
				const church = String(im.church || '');
				const loc = String(im.location || '');
				const nation = String(im.nation || '');
				if (`${code} ${church} ${loc} ${nation}`.toLowerCase().includes(q)) {
					out.push({
						id: `i:${code}`,
						kind: 'Implementation',
						title: `${code} — ${church || loc}`,
						sub: `${nation} · ${String(im.programName || '')} (${String(im.status || '')})`,
						act: 'implementation',
						code,
					});
				}
			});
		}

		const quickActions: CommandItem[] = [
			{ id: 'qa:low-data', kind: 'Quick Action', title: 'Toggle Low-Data Mode (Save Bandwidth)', sub: 'Defer heavy photos & videos until tapped', act: 'toggle-low-data' },
			{ id: 'qa:theme', kind: 'Quick Action', title: 'Switch Dark / Light Theme', sub: 'Toggle portal surface appearance', act: 'toggle-theme' },
			{ id: 'qa:calendar', kind: 'Quick Action', title: 'Open Ministry Calendar', sub: 'View Month, Week & Agenda schedule', act: 'calendar' },
		];
		quickActions.forEach((qa) => {
			if (!q || `${qa.title} ${qa.sub}`.toLowerCase().includes(q)) out.push(qa);
		});

		return out.slice(0, 14);
	}, [context, programs, workshops, implementations, deferredQuery]);

	useEffect(() => {
		setActiveIdx(items.length ? 0 : -1);
	}, [query, items.length]);

	const execute = (item: CommandItem) => {
		onClose();
		const legacy = window.EEMTS_Legacy;
		if (item.act === 'toggle-low-data') {
			document.getElementById('eemts-low-data-toggle-btn')?.click();
		} else if (item.act === 'toggle-theme') {
			document.getElementById('eemts-theme-toggle-btn')?.click();
		} else if (item.act === 'calendar') {
			legacy?.actions.showTab('calendar');
		} else if (item.act === 'scope' && item.scopeType && item.scopeKey) {
			if (canAccessNationHub(context as Record<string, unknown> | null)) {
				legacy?.actions.showTab('restocks');
				window.EEMTS_GovernanceHub?.open?.(item.scopeType, item.scopeKey);
			} else if (item.scopeType === 'nation') {
				void legacy?.actions.drillNation?.(item.scopeKey);
				showPortalTabByPaneId('analytics');
			} else {
				const selId = item.scopeType === 'continent' ? 'filter-continent' : 'filter-region';
				const sel = document.getElementById(selId) as HTMLSelectElement | null;
				if (sel) {
					sel.value = item.scopeKey;
					sel.dispatchEvent(new Event('change', { bubbles: true }));
				}
				showPortalTabByPaneId('analytics');
			}
		} else if (item.act === 'program') {
			const fp = document.getElementById('filter-program') as HTMLSelectElement | null;
			if (fp) {
				fp.value = String(item.progId ?? 0);
				fp.dispatchEvent(new Event('change'));
			}
		} else if (item.act === 'workshop' && item.code) {
			getLegacy().actions.openRecordInTab('workshop', item.code);
		} else if (item.act === 'implementation' && item.code) {
			getLegacy().actions.openRecordInTab('implementation', item.code);
		}
	};

	const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
		if (!items.length) return;
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			setActiveIdx((i) => (i + 1) % items.length);
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			setActiveIdx((i) => (i - 1 + items.length) % items.length);
		} else if (e.key === 'Enter') {
			e.preventDefault();
			const pick = items[activeIdx >= 0 ? activeIdx : 0];
			if (pick) execute(pick);
		}
	};

	const activeOptionId = activeIdx >= 0 && items[activeIdx] ? `${listboxId}-opt-${activeIdx}` : undefined;
	const statusMessage =
		items.length === 0
			? 'No matching nations, regions, records, or programs.'
			: items.length === 1
				? '1 result. Use the arrow keys to choose, Enter to open.'
				: `${items.length} results. Use the arrow keys to choose, Enter to open.`;

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={tr('Search EEMTS')}
			footer={<span className="eemts-ui-small tw-text-eemts-muted-text">{tr('Use ↑/↓ to navigate, Enter to open')}</span>}
		>
			<SearchField
				size="lg"
				className="tw-mb-4 tw-w-full"
				inputRef={inputRef}
				label="Search nations, regions, workshops, implementations or programs"
				placeholder="Search nations, regions, workshops, implementations, or programs..."
				value={query}
				onChange={setQuery}
				inputProps={{
					role: 'combobox',
					'aria-autocomplete': 'list',
					'aria-controls': listboxId,
					'aria-expanded': items.length > 0,
					'aria-activedescendant': activeOptionId,
					spellCheck: false,
					onKeyDown: onInputKeyDown,
				}}
			/>

			<div id={listboxId} role="listbox" aria-label={tr('Search results')} style={{ maxHeight: 360, overflowY: 'auto' }}>
				{items.length === 0 ? (
					<div className="tw-p-6 tw-text-center tw-text-eemts-muted-text eemts-ui-small" role="presentation">
						{tr('No matching nations, regions, records, or programs.')}
					</div>
				) : (
					items.map((it, idx) => {
						const focused = idx === activeIdx;
						return (
							<button
								key={it.id}
								id={`${listboxId}-opt-${idx}`}
								type="button"
								role="option"
								tabIndex={-1}
								aria-selected={focused}
								className={`eemts-cmd-item${focused ? ' is-focused' : ''}`}
								onMouseEnter={() => setActiveIdx(idx)}
								onClick={() => execute(it)}
							>
								<div className="tw-text-start tw-min-w-0">
									<div className="tw-font-semibold tw-text-eemts-text eemts-ui-small tw-truncate">{it.title}</div>
									<div className="tw-text-eemts-muted-text tw-truncate tw-text-fs-xs">
										{it.sub}
									</div>
								</div>
								<span className="eemts-soft-badge tw-shrink-0">{tr(it.kind)}</span>
							</button>
						);
					})
				)}
			</div>

			<div className="tw-sr-only" role="status" aria-live="polite">
				{statusMessage}
			</div>
		</Modal>
	);
}
