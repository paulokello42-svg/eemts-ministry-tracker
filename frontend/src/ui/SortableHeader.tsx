/**
 * Sortable table headers (6.10.0, audit T1). A header cell holds a button that sorts by its column;
 * the sorted column carries aria-sort. useSort keeps the choice per table for the browser session.
 */
import { useCallback, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { cx } from './cx';

export type SortDir = 'asc' | 'desc';
export interface SortState<K extends string> {
	/** null: no column chosen, rows keep their loaded order. */
	key: K | null;
	dir: SortDir;
}

const STORAGE_PREFIX = 'eemts_sort_';

function readSort<K extends string>(id: string, allowed: readonly K[], fallback: SortState<K>): SortState<K> {
	try {
		const saved = JSON.parse(window.sessionStorage.getItem(STORAGE_PREFIX + id) || 'null') as Partial<SortState<K>> | null;
		if (saved && (saved.dir === 'asc' || saved.dir === 'desc') && (saved.key === null || allowed.includes(saved.key as K))) return { key: (saved.key ?? null) as K | null, dir: saved.dir };
	} catch {
		/* storage unavailable or corrupt: use the default */
	}
	return fallback;
}

/**
 * The sort of one table. Choosing the sorted column again flips its direction; choosing another
 * column starts at that column's first direction (`firstDir`, default ascending).
 */
export function useSort<K extends string>(
	id: string,
	keys: readonly K[],
	initial: SortState<K>,
	firstDir: (key: K) => SortDir = () => 'asc',
): [SortState<K>, (key: K) => void] {
	const [sort, setSort] = useState<SortState<K>>(() => readSort(id, keys, initial));
	const choose = useCallback(
		(key: K) => {
			setSort((cur) => {
				const next: SortState<K> = cur.key === key ? { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: firstDir(key) };
				try {
					window.sessionStorage.setItem(STORAGE_PREFIX + id, JSON.stringify(next));
				} catch {
					/* storage unavailable: keep the in-memory sort */
				}
				return next;
			});
		},
		[id, firstDir],
	);
	return [sort, choose];
}

type SortValue = string | number | null | undefined;

/** A sorted copy: numbers numerically, text by the user's locale, empty values last in both directions. */
export function sortRows<T>(rows: readonly T[], value: (row: T) => SortValue, dir: SortDir): T[] {
	const factor = dir === 'asc' ? 1 : -1;
	const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
	return rows
		.map((row, index) => ({ row, index, v: value(row) }))
		.sort((a, b) => {
			const aEmpty = a.v === null || a.v === undefined || a.v === '';
			const bEmpty = b.v === null || b.v === undefined || b.v === '';
			if (aEmpty || bEmpty) return aEmpty === bEmpty ? a.index - b.index : aEmpty ? 1 : -1;
			const cmp = typeof a.v === 'number' && typeof b.v === 'number' ? a.v - b.v : collator.compare(String(a.v), String(b.v));
			return cmp === 0 ? a.index - b.index : cmp * factor;
		})
		.map((e) => e.row);
}

export function SortableTh<K extends string>({
	sortKey,
	sort,
	onSort,
	children,
	className,
	style,
	align = 'start',
}: {
	sortKey: K;
	sort: SortState<K>;
	onSort: (key: K) => void;
	children: ReactNode;
	className?: string;
	style?: CSSProperties;
	align?: 'start' | 'center' | 'end';
}) {
	const active = sort.key === sortKey;
	return (
		<th className={className} style={style} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
			<button type="button" className={cx('eemts-ui-sort-btn', `is-${align}`, active && 'is-active')} onClick={() => onSort(sortKey)}>
				<span>{children}</span>
				<Icon name={active && sort.dir === 'asc' ? 'chevronUp' : 'chevronDown'} className="eemts-icon-xs eemts-ui-sort-icon" />
			</button>
		</th>
	);
}
