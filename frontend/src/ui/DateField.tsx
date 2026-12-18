import { useEffect, useId, useMemo, useRef, useState, type FocusEventHandler } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/Icon';
import { currentLocale, tr, useLocaleVersion } from '../i18n';
import { cx } from './cx';
import { controlClass } from './Field';

export interface DateFieldProps {
	id?: string;
	value: string;
	onChange: (value: string) => void;
	onBlur?: FocusEventHandler<HTMLInputElement>;
	min?: string;
	max?: string;
	disabled?: boolean;
	required?: boolean;
	placeholder?: string;
	className?: string;
	compact?: boolean;
	variant?: 'control' | 'pill';
	'aria-label'?: string;
	'aria-invalid'?: boolean | 'true' | 'false';
	'aria-describedby'?: string;
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIso(iso: string | undefined): { y: number; m: number; d: number } | null {
	if (!iso) return null;
	const match = ISO_RE.exec(iso.trim());
	if (!match) return null;
	const y = Number(match[1]);
	const m = Number(match[2]) - 1;
	const d = Number(match[3]);
	const dt = new Date(y, m, d);
	if (dt.getFullYear() !== y || dt.getMonth() !== m || dt.getDate() !== d) return null;
	return { y, m, d };
}

function toIso(y: number, m: number, d: number): string {
	return `${String(y).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function clampTodayIso(): string {
	const now = new Date();
	return toIso(now.getFullYear(), now.getMonth(), now.getDate());
}

function isOutOfRange(iso: string, min?: string, max?: string): boolean {
	if (min && ISO_RE.test(min) && iso < min) return true;
	if (max && ISO_RE.test(max) && iso > max) return true;
	return false;
}

/**
 * Branded date field and floating calendar picker popover replacing native browser date popups.
 * Preserves direct YYYY-MM-DD keyboard entry while offering accessible month/year navigation
 * and touch-friendly day cells styled exclusively with EEMTS brand tokens.
 */
export function DateField({
	id,
	value,
	onChange,
	onBlur,
	min,
	max,
	disabled = false,
	required = false,
	placeholder = 'YYYY-MM-DD',
	className,
	compact = false,
	variant = 'control',
	'aria-label': ariaLabel,
	'aria-invalid': ariaInvalid,
	'aria-describedby': ariaDescribedBy,
}: DateFieldProps) {
	useLocaleVersion();
	const [open, setOpen] = useState(false);
	const anchorRef = useRef<HTMLDivElement>(null);
	const popRef = useRef<HTMLDivElement>(null);
	const uid = useId();
	const todayIso = clampTodayIso();

	const initialCursor = useMemo(() => {
		const parsed = parseIso(value) ?? parseIso(todayIso)!;
		return { y: parsed.y, m: parsed.m };
	}, [value, todayIso]);

	const [cursor, setCursor] = useState<{ y: number; m: number }>(initialCursor);
	const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

	useEffect(() => {
		if (!open) return;
		const parsed = parseIso(value);
		if (parsed) {
			setCursor({ y: parsed.y, m: parsed.m });
		} else {
			const t = parseIso(todayIso)!;
			setCursor({ y: t.y, m: t.m });
		}
	}, [open, value, todayIso]);

	useEffect(() => {
		if (!open) return;
		const updatePos = () => {
			const anchor = anchorRef.current;
			if (!anchor || typeof anchor.getBoundingClientRect !== 'function') return;
			const rect = anchor.getBoundingClientRect();
			const vw = document.documentElement.clientWidth || window.innerWidth || 360;
			const vh = document.documentElement.clientHeight || window.innerHeight || 640;
			const popW = popRef.current?.offsetWidth || Math.min(288, Math.max(200, vw - 20));
			const popH = popRef.current?.offsetHeight || 340;
			const left = Math.max(10, Math.min(vw - popW - 10, rect.left));
			const fitsBelow = rect.bottom + 8 + popH <= vh - 10;
			const rawTop = fitsBelow ? rect.bottom + 8 : rect.top - popH - 8;
			const top = Math.max(10, Math.min(Math.max(10, vh - popH - 10), rawTop));
			setPos({ top, left });
		};
		updatePos();

		const onDown = (ev: MouseEvent) => {
			const target = ev.target as Node | null;
			if (!target) return;
			if (anchorRef.current?.contains(target) || popRef.current?.contains(target)) return;
			setOpen(false);
		};
		const onKey = (ev: KeyboardEvent) => {
			if (ev.key === 'Escape') {
				ev.stopPropagation();
				setOpen(false);
			}
		};
		const onResize = () => updatePos();
		document.addEventListener('mousedown', onDown);
		document.addEventListener('keydown', onKey);
		window.addEventListener('resize', onResize);
		window.addEventListener('scroll', onResize, true);
		return () => {
			document.removeEventListener('mousedown', onDown);
			document.removeEventListener('keydown', onKey);
			window.removeEventListener('resize', onResize);
			window.removeEventListener('scroll', onResize, true);
		};
	}, [open]);

	const locale = currentLocale();
	const monthNames = useMemo(() => {
		const fmt = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' });
		return Array.from({ length: 12 }, (_, m) => fmt.format(new Date(Date.UTC(2026, m, 15))));
	}, [locale]);

	const weekdayNames = useMemo(() => {
		const fmt = new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' });
		// 2026-03-01 is a Sunday
		return Array.from({ length: 7 }, (_, d) => fmt.format(new Date(Date.UTC(2026, 2, 1 + d))));
	}, [locale]);

	const minYear = useMemo(() => {
		const p = parseIso(min);
		return p ? Math.max(1960, p.y) : 1960;
	}, [min]);
	const maxYear = useMemo(() => {
		const p = parseIso(max);
		return p ? p.y : new Date().getFullYear() + 5;
	}, [max]);
	const yearOptions = useMemo(() => {
		const lo = Math.min(minYear, cursor.y);
		const hi = Math.max(maxYear, cursor.y);
		const arr: number[] = [];
		for (let y = hi; y >= lo; y -= 1) arr.push(y);
		return arr;
	}, [minYear, maxYear, cursor.y]);

	const days = useMemo(() => {
		const firstDow = new Date(cursor.y, cursor.m, 1).getDay();
		const gridStart = new Date(cursor.y, cursor.m, 1 - firstDow);
		return Array.from({ length: 42 }, (_, idx) => {
			const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + idx);
			const iso = toIso(dt.getFullYear(), dt.getMonth(), dt.getDate());
			return {
				iso,
				day: dt.getDate(),
				inMonth: dt.getMonth() === cursor.m,
				disabled: isOutOfRange(iso, min, max),
			};
		});
	}, [cursor.y, cursor.m, min, max]);

	const stepMonth = (delta: number) => {
		setCursor((cur) => {
			const dt = new Date(cur.y, cur.m + delta, 1);
			return { y: dt.getFullYear(), m: dt.getMonth() };
		});
	};

	const pickDay = (iso: string) => {
		if (isOutOfRange(iso, min, max)) return;
		onChange(iso);
		setOpen(false);
	};

	const inputCls =
		variant === 'pill'
			? cx('eemts-fp-date', className)
			: controlClass('input', compact, cx('eemts-ui-date-input', className));

	const pop = open && !disabled ? (
		<div
			ref={popRef}
			id={`${uid}-pop`}
			role="dialog"
			aria-label={tr('Choose date')}
			className="eemts-ui-date-pop"
			style={{ top: pos.top, left: pos.left }}
			onMouseDown={(e) => e.stopPropagation()}
		>
			<div className="eemts-ui-date-head">
				<button
					type="button"
					className="eemts-ui-date-nav"
					aria-label={tr('Previous month')}
					onClick={() => stepMonth(-1)}
				>
					<Icon name="chevronLeft" className="eemts-icon-xs" />
				</button>
				<div className="eemts-ui-date-selects">
					<select
						className="eemts-ui-date-sel"
						aria-label={tr('Month')}
						value={cursor.m}
						onChange={(e) => setCursor((c) => ({ ...c, m: Number(e.target.value) }))}
					>
						{monthNames.map((label, idx) => (
							<option key={label} value={idx}>
								{label}
							</option>
						))}
					</select>
					<select
						className="eemts-ui-date-sel eemts-tabular"
						aria-label={tr('Year')}
						value={cursor.y}
						onChange={(e) => setCursor((c) => ({ ...c, y: Number(e.target.value) }))}
					>
						{yearOptions.map((y) => (
							<option key={y} value={y}>
								{y}
							</option>
						))}
					</select>
				</div>
				<button
					type="button"
					className="eemts-ui-date-nav"
					aria-label={tr('Next month')}
					onClick={() => stepMonth(1)}
				>
					<Icon name="chevronRight" className="eemts-icon-xs" />
				</button>
			</div>

			<div className="eemts-ui-date-weekdays" aria-hidden="true">
				{weekdayNames.map((wd, idx) => (
					<span key={idx} className="eemts-ui-date-wd">
						{wd}
					</span>
				))}
			</div>

			<div className="eemts-ui-date-grid">
				{days.map((d) => {
					const isSelected = d.iso === value;
					const isToday = d.iso === todayIso;
					return (
						<button
							key={d.iso}
							type="button"
							disabled={d.disabled}
							aria-pressed={isSelected}
							aria-label={d.iso}
							className={cx(
								'eemts-ui-date-day eemts-tabular',
								!d.inMonth && 'is-outside',
								isToday && 'is-today',
								isSelected && 'is-selected',
							)}
							onClick={() => pickDay(d.iso)}
						>
							{d.day}
						</button>
					);
				})}
			</div>

			<div className="eemts-ui-date-foot">
				<button
					type="button"
					className="eemts-ui-date-foot-btn"
					disabled={isOutOfRange(todayIso, min, max)}
					onClick={() => pickDay(todayIso)}
				>
					{tr('Today')}
				</button>
				{!required || value ? (
					<button
						type="button"
						className="eemts-ui-date-foot-btn is-muted"
						onClick={() => {
							onChange('');
							setOpen(false);
						}}
					>
						{tr('Clear')}
					</button>
				) : null}
			</div>
		</div>
	) : null;

	return (
		<>
			<div ref={anchorRef} className={cx('eemts-ui-date', variant === 'pill' && 'is-pill')}>
				<input
					id={id}
					type="text"
					inputMode="numeric"
					autoComplete="off"
					maxLength={10}
					placeholder={placeholder}
					className={inputCls}
					value={value}
					disabled={disabled}
					required={required}
					aria-label={ariaLabel}
					aria-invalid={ariaInvalid}
					aria-describedby={ariaDescribedBy}
					onBlur={onBlur}
					onClick={() => {
						if (!disabled) setOpen(true);
					}}
					onChange={(e) => onChange(e.target.value)}
				/>
				<button
					type="button"
					className="eemts-ui-date-btn"
					aria-label={tr('Choose date')}
					aria-haspopup="dialog"
					aria-expanded={open}
					aria-controls={open ? `${uid}-pop` : undefined}
					disabled={disabled}
					onClick={() => {
						if (!disabled) setOpen((o) => !o);
					}}
				>
					<Icon name="calendar" className="eemts-icon-xs" />
				</button>
			</div>
			{pop && typeof document !== 'undefined' ? createPortal(pop, document.body) : null}
		</>
	);
}
