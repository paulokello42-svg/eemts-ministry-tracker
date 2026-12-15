import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { Alert, Button, buttonClass, controlClass, EmailInput, FieldError, joinPhone, Label, PhoneField, splitPhone } from '../src/ui';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const styles = readFileSync(join(root, 'frontend/src/styles.css'), 'utf8');

describe('UI primitives (React moving off Bootstrap)', () => {
	afterEach(cleanup);

	it('renders a button with the base box and the portal brand class, never Bootstrap .btn', () => {
		const onClick = vi.fn();
		render(
			<Button variant="primary" size="sm" onClick={onClick}>
				Retry
			</Button>,
		);
		const btn = screen.getByRole('button', { name: 'Retry' });
		expect(btn.className).toBe('eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary');
		expect(btn.getAttribute('type')).toBe('button');
		fireEvent.click(btn);
		expect(onClick).toHaveBeenCalledTimes(1);
	});

	it('maps every variant to the existing portal class', () => {
		expect(buttonClass()).toBe('eemts-ui-btn eemts-btn-outline');
		expect(buttonClass('green')).toBe('eemts-ui-btn eemts-btn-green');
		expect(buttonClass('light-blue', 'md', 'tw-w-full')).toBe('eemts-ui-btn eemts-btn-light-blue tw-w-full');
		expect(buttonClass('danger', 'sm')).toBe('eemts-ui-btn eemts-ui-btn-sm eemts-ui-btn-danger');
		expect(buttonClass('danger-outline')).toBe('eemts-ui-btn eemts-ui-btn-danger-outline');
		expect(buttonClass('link')).toBe('eemts-ui-btn eemts-ui-btn-link');
		// The class-only primitives each have a rule (tables, menus, checkboxes, badges, joined buttons, small text).
		for (const cls of ['eemts-ui-table-wrap', 'eemts-ui-table', 'eemts-ui-menu', 'eemts-ui-menu-item', 'eemts-ui-caret', 'eemts-ui-check', 'eemts-ui-badge', 'eemts-ui-btn-group', 'eemts-ui-small']) {
			expect(styles, cls).toMatch(new RegExp(`\\.${cls}[\\s:{.>]`));
		}
		// Phones keep the first table column in view, mirrored in RTL.
		expect(styles).toMatch(/\.eemts-ui-table-wrap \.eemts-airy-table td:first-child \{\s*position: sticky;\s*inset-inline-start: 0;/);
	});

	it('keeps a disabled button disabled and a submit type when asked', () => {
		render(
			<Button type="submit" disabled>
				Save
			</Button>,
		);
		const btn = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
		expect(btn.disabled).toBe(true);
		expect(btn.type).toBe('submit');
	});

	it('renders an alert with role alert by default and lets the caller choose status', () => {
		const { rerender } = render(<Alert tone="danger">Could not load</Alert>);
		expect(screen.getByRole('alert').className).toBe('eemts-ui-alert eemts-ui-alert-danger');
		rerender(
			<Alert tone="danger" role="status" className="tw-my-4">
				Saved locally
			</Alert>,
		);
		expect(screen.getByRole('status').className).toBe('eemts-ui-alert eemts-ui-alert-danger tw-my-4');
	});

	it('builds field classes and renders an error only when there is one', () => {
		expect(controlClass()).toBe('eemts-ui-control');
		expect(controlClass('select')).toBe('eemts-ui-control eemts-ui-select');
		expect(controlClass('input', true, 'tw-mt-1')).toBe('eemts-ui-control eemts-ui-control-sm tw-mt-1');
		const { container, rerender } = render(
			<>
				<Label htmlFor="q">Quantity</Label>
				<input id="q" aria-invalid="true" aria-describedby="q-err" className={controlClass()} />
				<FieldError id="q-err">Enter a quantity.</FieldError>
			</>,
		);
		expect(screen.getByLabelText('Quantity').getAttribute('aria-describedby')).toBe('q-err');
		expect(container.querySelector('label')!.className).toBe('eemts-ui-label');
		expect(document.getElementById('q-err')!.className).toBe('eemts-ui-field-error');
		rerender(<FieldError id="q-err">{''}</FieldError>);
		expect(document.getElementById('q-err')).toBeNull();
	});

	it('shows the invalid state from aria-invalid, with dark mode and RTL', () => {
		expect(styles).toMatch(/\.eemts-portal-body \.eemts-ui-control\[aria-invalid="true"\] \{/);
		expect(styles).toMatch(/html\[data-eemts-theme="dark"\] \.eemts-portal-body \.eemts-ui-control \{/);
		expect(styles).toMatch(/html\[dir="rtl"\] \.eemts-portal-body \.eemts-ui-select \{/);
		// Focus keeps a neutral border with no ring (CLAUDE.md §3B.2).
		const focus = /\.eemts-portal-body \.eemts-ui-control:focus,\s*\.eemts-portal-body \.eemts-ui-control:focus-visible \{([^}]*)\}/.exec(styles)?.[1] ?? '';
		expect(focus).toMatch(/border-color: var\(--ee-border/);
		expect(focus).toMatch(/box-shadow: none/);
		expect(focus).toMatch(/outline: none/);
	});

	it('styles the primitives in styles.css with dark mode, and emits tw- utilities last', () => {
		expect(styles).toMatch(/\.eemts-portal-body \.eemts-ui-btn \{/);
		expect(styles).toMatch(/html\[data-eemts-theme="dark"\] \.eemts-portal-body \.eemts-ui-alert-danger \{/);
		// Utilities after component rules, so an equal-specificity utility wins.
		expect(styles.indexOf('@tailwind utilities')).toBeGreaterThan(styles.lastIndexOf('.eemts-ui-'));
		// The base button sets no colours, so it never competes with the brand variant class.
		const base = /\.eemts-portal-body \.eemts-ui-btn \{([^}]*)\}/.exec(styles)?.[1] ?? '';
		expect(base).not.toMatch(/(?:^|[\s;])(?:color|background|border-color|border):/);
		// Primitives live in the eemts-ui layer, so any unlayered portal class on the same element wins
		// (as it did over Bootstrap's base rules), and the layer holds no !important.
		const start = styles.indexOf('@layer eemts-ui {');
		expect(start).toBeGreaterThan(-1);
		let depth = 0;
		let end = styles.indexOf('{', start);
		for (; end < styles.length; end++) {
			if (styles[end] === '{') depth++;
			else if (styles[end] === '}' && --depth === 0) break;
		}
		const layer = styles.slice(start, end);
		for (const sel of ['.eemts-ui-btn {', '.eemts-ui-alert {', '.eemts-ui-control {', '.eemts-ui-label {', '.eemts-ui-modal {']) expect(layer, sel).toContain(sel);
		expect(layer).not.toContain('!important');
		// No physical left/right in the primitives (RTL).
		const ui = styles.slice(styles.indexOf('/* ---- UI primitives'));
		expect(ui).not.toMatch(/(?:padding|margin)-(?:left|right)\s*:/);
	});
});

describe('PhoneField and EmailInput (6.11.1)', () => {
	const nations = [
		{ name: 'United States', dial: '+1', iso2: 'US' },
		{ name: 'Canada', dial: '+1', iso2: 'CA' },
		{ name: 'Uganda', dial: '+256', iso2: 'UG' },
		{ name: 'Kenya', dial: '+254', iso2: 'KE' },
	];

	afterEach(() => {
		cleanup();
		delete (window as { EEMTS_UI?: unknown }).EEMTS_UI;
	});

	it('splits a stored number into its country code and the rest, and joins it back', () => {
		expect(splitPhone('+256 700 123 456', nations)).toEqual({ iso2: 'UG', number: '700 123 456' });
		expect(splitPhone('+256700123456', nations)).toEqual({ iso2: 'UG', number: '700123456' });
		expect(splitPhone('+1 (416) 555-0100', nations, 'CA')).toEqual({ iso2: 'CA', number: '(416) 555-0100' });
		expect(splitPhone('0700 123 456', nations)).toEqual({ iso2: '', number: '0700 123 456' });
		expect(joinPhone('+256', ' 700 123 456 ')).toBe('+256 700 123 456');
		expect(joinPhone('+256', '  ')).toBe('');
	});

	it('defaults the code to the record nation and stores one string', () => {
		(window as { EEMTS_UI?: unknown }).EEMTS_UI = { getWorldNations: () => nations.map((n) => ({ ...n, flag: '' })) };
		const seen: string[] = [];
		function Host() {
			const [v, setV] = useState('');
			return (
				<>
					<label htmlFor="ph">Phone</label>
					<PhoneField id="ph" value={v} nation="Kenya" onChange={(x) => { seen.push(x); setV(x); }} />
				</>
			);
		}
		render(<Host />);
		const num = screen.getByLabelText('Phone') as HTMLInputElement;
		expect(num.type).toBe('tel');
		expect(num.getAttribute('autocomplete')).toBe('tel-national');
		expect((screen.getByLabelText('Country code') as HTMLSelectElement).value).toBe('KE');
		fireEvent.change(num, { target: { value: '712 000 111' } });
		expect(seen.at(-1)).toBe('+254 712 000 111');
		fireEvent.change(screen.getByLabelText('Country code'), { target: { value: 'UG' } });
		expect(seen.at(-1)).toBe('+256 712 000 111');
		expect(num.value).toBe('712 000 111');
	});

	it('gives email boxes the email keyboard and no autocorrect', () => {
		render(<EmailInput aria-label="Email" autoComplete="off" />);
		const el = screen.getByLabelText('Email');
		expect(el.getAttribute('type')).toBe('email');
		expect(el.getAttribute('inputmode')).toBe('email');
		expect(el.getAttribute('autocomplete')).toBe('off');
		expect(el.getAttribute('spellcheck')).toBe('false');
	});
});
