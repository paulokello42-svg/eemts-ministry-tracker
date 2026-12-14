import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Audit P2-10: @ts-nocheck leaves runtime/state.ts in stages. Until it is gone, no other file may
 * opt out of type checking, and state.ts may only shrink: move code out into typed modules (as
 * 6.9.6 did with runtime/multipart.ts and runtime/dataWindow.ts) and lower STATE_MAX_LINES.
 */
const STATE_MAX_LINES = 2838;

const src = resolve(dirname(fileURLToPath(import.meta.url)), '../src');
const files = (d: string): string[] =>
	readdirSync(d).flatMap((n) => {
		const p = join(d, n);
		return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
	});

describe('type-safety ratchet', () => {
	it('only runtime/state.ts still opts out of type checking', () => {
		const optedOut = files(src)
			.filter((f) => /^\s*\/\/\s*@ts-nocheck/m.test(readFileSync(f, 'utf8')))
			.map((f) => relative(src, f).replace(/\\/g, '/'));
		expect(optedOut).toEqual(['runtime/state.ts']);
	});

	it('runtime/state.ts does not grow', () => {
		const lines = readFileSync(join(src, 'runtime/state.ts'), 'utf8').split('\n').length - 1;
		expect(lines).toBeLessThanOrEqual(STATE_MAX_LINES);
	});
});
