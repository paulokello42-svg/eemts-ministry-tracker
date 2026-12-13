import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Alert, Button, buttonClass } from '../src/ui';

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

	it('styles the primitives in styles.css with dark mode, and emits tw- utilities last', () => {
		expect(styles).toMatch(/\.eemts-portal-body \.eemts-ui-btn \{/);
		expect(styles).toMatch(/html\[data-eemts-theme="dark"\] \.eemts-portal-body \.eemts-ui-alert-danger \{/);
		// Utilities after component rules, so an equal-specificity utility wins.
		expect(styles.indexOf('@tailwind utilities')).toBeGreaterThan(styles.lastIndexOf('.eemts-ui-'));
		// The base button sets no colours, so it never competes with the brand variant class.
		const base = /\.eemts-portal-body \.eemts-ui-btn \{([^}]*)\}/.exec(styles)?.[1] ?? '';
		expect(base).not.toMatch(/(?:^|[\s;])(?:color|background|border-color|border):/);
		// No physical left/right in the primitives (RTL).
		const ui = styles.slice(styles.indexOf('/* ---- UI primitives'));
		expect(ui).not.toMatch(/(?:padding|margin)-(?:left|right)\s*:/);
	});
});
