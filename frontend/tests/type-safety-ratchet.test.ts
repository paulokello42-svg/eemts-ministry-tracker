import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Audit P2-10: @ts-nocheck is completely removed from runtime/state.ts (6.12.0).
 * No file under frontend/src may opt out of type checking, state.ts may only shrink,
 * and runtime/state.ts + runtime/store/types.ts must remain free of `any` escapes.
 */
const STATE_MAX_LINES = 2590;

const src = resolve(dirname(fileURLToPath(import.meta.url)), '../src');
const files = (d: string): string[] =>
	readdirSync(d).flatMap((n) => {
		const p = join(d, n);
		return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
	});

describe('type-safety ratchet', () => {
	it('no source files opt out of type checking', () => {
		const optedOut = files(src)
			.filter((f) => /^\s*\/\/\s*@ts-nocheck/m.test(readFileSync(f, 'utf8')))
			.map((f) => relative(src, f).replace(/\\/g, '/'));
		expect(optedOut).toEqual([]);
	});

	it('runtime/state.ts does not grow', () => {
		const lines = readFileSync(join(src, 'runtime/state.ts'), 'utf8').split('\n').length - 1;
		expect(lines).toBeLessThanOrEqual(STATE_MAX_LINES);
	});

	it('runtime/state.ts and runtime/store/types.ts contain zero any annotations or casts', () => {
		const anyPattern = /:\s*any\b|\bas\s+any\b|<any>/g;
		for (const rel of ['runtime/state.ts', 'runtime/store/types.ts']) {
			const content = readFileSync(join(src, rel), 'utf8');
			const matches = content.match(anyPattern) ?? [];
			expect(matches, `${rel} still contains explicit any usages`).toEqual([]);
		}
	});
});
