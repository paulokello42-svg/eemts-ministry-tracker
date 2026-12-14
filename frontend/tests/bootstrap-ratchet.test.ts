import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import config from '../../tailwind.config.js';
import { BOOTSTRAP_CLASS, countBootstrap } from './bootstrapClasses';

/**
 * Bootstrap is gone (frontend/README.md, "Bootstrap is gone"); bootstrap-free.test.ts is the strict guard.
 * This ratchet counts the Bootstrap class names left in each React source file: a count may only
 * fall, a new file starts at zero, and when a count falls the baseline must be lowered with it, so
 * the progress is recorded. Lower it with:
 *   UPDATE_BOOTSTRAP_BASELINE=1 npx vitest run frontend/tests/bootstrap-ratchet.test.ts
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const srcDir = join(root, 'frontend/src');
const baselinePath = join(root, 'frontend/tests/bootstrap-baseline.json');

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const p = join(dir, name);
		return statSync(p).isDirectory() ? sourceFiles(p) : /\.tsx?$/.test(name) && !name.endsWith('.d.ts') ? [p] : [];
	});
}

function currentCounts(): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const f of sourceFiles(srcDir).sort()) {
		const n = countBootstrap(f);
		if (n > 0) counts[relative(srcDir, f).replace(/\\/g, '/')] = n;
	}
	return counts;
}

describe('Bootstrap ratchet (React moving off Bootstrap)', () => {
	const counts = currentCounts();
	if (process.env.UPDATE_BOOTSTRAP_BASELINE === '1') {
		writeFileSync(baselinePath, JSON.stringify(counts, null, '\t') + '\n');
	}
	const baseline: Record<string, number> = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : {};

	it('never adds Bootstrap classes to a file (new files start at zero)', () => {
		const over = Object.entries(counts)
			.filter(([f, n]) => n > (baseline[f] ?? 0))
			.map(([f, n]) => `${f}: ${n} (baseline ${baseline[f] ?? 0})`);
		expect(over).toEqual([]);
	});

	it('records every reduction in the baseline', () => {
		const lower = Object.entries(baseline)
			.filter(([f, n]) => (counts[f] ?? 0) < n)
			.map(([f, n]) => `${f}: ${counts[f] ?? 0} (baseline ${n})`);
		expect(lower, 'lower frontend/tests/bootstrap-baseline.json (see the comment at the top of this test)').toEqual([]);
	});

	it('keeps the UI primitives and the converted components free of Bootstrap classes', () => {
		for (const f of ['ui/Button.tsx', 'ui/Alert.tsx', 'ui/cx.ts', 'ui/index.ts', 'ui/Modal.tsx', 'ui/Field.tsx', 'components/LoadErrorAlert.tsx', 'components/NationBadge.tsx', 'forms/stock/StockDeltaCard.tsx']) {
			expect(counts[f] ?? 0, f).toBe(0);
		}
	});

	it('counts class names, not identifiers or column ids', () => {
		for (const t of ['btn', 'btn-sm', 'd-flex', 'mb-3', 'p-md-4', 'col-md-6', 'col', 'row', 'small', 'text-muted', 'fw-semibold', 'modal-open', 'form-control']) {
			expect(BOOTSTRAP_CLASS.test(t), t).toBe(true);
		}
		for (const t of ['col-program', 'col-verification', 'tw-flex', 'eemts-btn-primary', 'eemts-ui-btn', 'is-declined', 'md:tw-gap-4']) {
			expect(BOOTSTRAP_CLASS.test(t), t).toBe(false);
		}
	});

	it('uses Bootstrap breakpoints for Tailwind, so md:tw-* switches where -md- did', () => {
		const screens = (config as unknown as { theme: { screens: Record<string, string> } }).theme.screens;
		expect(screens).toEqual({ sm: '576px', md: '768px', lg: '992px', xl: '1200px', xxl: '1400px' });
	});
});
