/**
 * Shared phone and email inputs (6.11.1). Every phone number in EEMTS is one string such as
 * "+256 700 123 456"; PhoneField shows it as a country code plus the number, with the phone
 * keypad and autofill hints, and joins it back, so stored values and the REST API are unchanged.
 * EmailInput gives every email box the same keyboard, autofill and no-autocorrect settings.
 */
import { useId, useMemo, useState, type InputHTMLAttributes } from 'react';
import { tr, useLocaleVersion } from '../i18n';
import { cx } from './cx';
import { controlClass } from './Field';

export interface DialNation {
	name: string;
	dial: string;
	iso2: string;
}

function dialDigits(dial: string): string {
	return dial.replace(/\D/g, '');
}

/** Finds the country code at the start of a stored number; prefers the given nation when codes are shared (+1). */
export function splitPhone(value: string, nations: ReadonlyArray<DialNation>, preferIso2 = ''): { iso2: string; number: string } {
	const v = value.trim();
	if (!v.startsWith('+')) return { iso2: '', number: v };
	const digits = v.slice(1).replace(/[\s().-]/g, '');
	let best: DialNation | null = null;
	for (const n of nations) {
		const d = dialDigits(n.dial);
		if (!d || !digits.startsWith(d)) continue;
		const longer = !best || d.length > dialDigits(best.dial).length;
		const sameButPreferred = best && d.length === dialDigits(best.dial).length && n.iso2 === preferIso2;
		if (longer || sameButPreferred) best = n;
	}
	if (!best) return { iso2: '', number: v };
	// Drop the code (and the separators around it) from the front of the number.
	const want = dialDigits(best.dial);
	let i = 1;
	let seen = 0;
	while (i < v.length && seen < want.length) {
		if (/\d/.test(v[i]!)) seen++;
		i++;
	}
	return { iso2: best.iso2, number: v.slice(i).replace(/^[\s.-]+/, '') };
}

/** "+256" + "700 123 456" → "+256 700 123 456"; an empty number stays empty. */
export function joinPhone(dial: string, number: string): string {
	const n = number.trim();
	if (!n) return '';
	return dial ? `${dial} ${n}` : n;
}

function worldNations(): DialNation[] {
	const list = window.EEMTS_UI?.getWorldNations?.() ?? [];
	return list.filter((n) => n.dial && n.iso2).map((n) => ({ name: n.name, dial: n.dial, iso2: n.iso2 }));
}

export function PhoneField({
	id,
	value,
	onChange,
	nation = '',
	disabled,
	invalid,
	describedBy,
	small,
	placeholder = '700 123 456',
}: {
	/** Id of the number input, so the field's <label htmlFor> points at it. */
	id: string;
	value: string;
	onChange: (value: string) => void;
	/** The record's nation: picks the default country code. */
	nation?: string;
	disabled?: boolean;
	invalid?: boolean;
	describedBy?: string;
	small?: boolean;
	placeholder?: string;
}) {
	useLocaleVersion();
	const codeId = useId();
	const nations = useMemo(worldNations, []);
	const nationIso = useMemo(() => nations.find((n) => n.name.toLowerCase() === nation.trim().toLowerCase())?.iso2 ?? '', [nations, nation]);
	const parsed = splitPhone(value, nations, nationIso);
	// The chosen code is kept even while the number is empty (an empty number stores "").
	const [pickedIso, setPickedIso] = useState('');
	const iso = parsed.iso2 || pickedIso || nationIso;
	const dial = nations.find((n) => n.iso2 === iso)?.dial ?? '';

	if (!nations.length) {
		return (
			<input
				id={id}
				type="tel"
				inputMode="tel"
				autoComplete="tel"
				className={controlClass('input', small)}
				placeholder="+256 700 123 456"
				value={value}
				onChange={(e) => onChange(e.target.value)}
				disabled={disabled}
				aria-invalid={invalid || undefined}
				aria-describedby={describedBy}
			/>
		);
	}

	return (
		<div className="eemts-ui-phone">
			<label className="tw-sr-only" htmlFor={codeId}>
				{tr('Country code')}
			</label>
			<select
				id={codeId}
				className={cx(controlClass('select', small), 'eemts-ui-phone-code')}
				value={iso}
				autoComplete="tel-country-code"
				disabled={disabled}
				onChange={(e) => {
					setPickedIso(e.target.value);
					const nextDial = nations.find((n) => n.iso2 === e.target.value)?.dial ?? '';
					if (parsed.number) onChange(joinPhone(nextDial, parsed.number));
				}}
			>
				{!iso ? <option value="">{tr('Code')}</option> : null}
				{nations.map((n) => (
					<option key={n.iso2} value={n.iso2} title={n.name}>
						{`${n.iso2} ${n.dial}`}
					</option>
				))}
			</select>
			<input
				id={id}
				type="tel"
				inputMode="tel"
				autoComplete="tel-national"
				className={cx(controlClass('input', small), 'eemts-ui-phone-number')}
				placeholder={placeholder}
				value={parsed.number}
				onChange={(e) => onChange(joinPhone(dial, e.target.value))}
				disabled={disabled}
				aria-invalid={invalid || undefined}
				aria-describedby={describedBy}
			/>
		</div>
	);
}

/** An email box with the email keyboard, autofill and no autocorrect. Pass autoComplete="off" for someone else's address. */
export function EmailInput({ className, small, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { small?: boolean }) {
	return (
		<input
			type="email"
			inputMode="email"
			autoComplete="email"
			autoCapitalize="none"
			spellCheck={false}
			className={className ?? controlClass('input', small)}
			{...rest}
		/>
	);
}
