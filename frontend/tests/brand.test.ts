import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import config from '../../tailwind.config.js';

/**
 * Enforces the brand-token rule (CLAUDE.md §9 rule 6, GEMINI.md rule 5): React code may only use the
 * EEMTS tokens from BRAND_TOKENS.md, and Tailwind must stay scoped so it never touches the legacy
 * Bootstrap portal or WordPress.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const p = join(dir, name);
		return statSync(p).isDirectory() ? sourceFiles(p) : /\.(tsx?|css)$/.test(name) ? [p] : [];
	});
}

const GENERIC_PALETTE = 'slate|gray|grey|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white';
const COLOR_UTILITY = 'bg|text|border(?:-[trblxy])?|ring|ring-offset|outline|divide|fill|stroke|from|via|to|placeholder|decoration|accent|caret|shadow';

describe('EEMTS brand tokens (BRAND_TOKENS.md + tailwind.config.js)', () => {
	type Cfg = { prefix: string; important: string; corePlugins: { preflight: boolean }; theme: { colors: Record<string, string>; borderRadius: Record<string, string> } };
	const cfg = config as unknown as Cfg;

	it('keeps Tailwind prefixed, scoped to the portal and without preflight', () => {
		expect(cfg.prefix).toBe('tw-');
		expect(cfg.important).toBe('.eemts-portal-body');
		expect(cfg.corePlugins.preflight).toBe(false);
	});

	it('replaces the default palette with eemts-* colours only', () => {
		const names = Object.keys(cfg.theme.colors);
		expect(names.filter((n) => !n.startsWith('eemts-') && !['transparent', 'current', 'inherit'].includes(n))).toEqual([]);
		expect(cfg.theme.colors['eemts-primary']).toBe('var(--ee-blue, #003595)');
		expect(cfg.theme.colors['eemts-secondary']).toBe('var(--ee-light-blue, #4f87a9)');
		expect(cfg.theme.colors['eemts-accent']).toBe('var(--ee-gold, #d3b337)');
		expect(Object.values(cfg.theme.borderRadius)).not.toContain('999px');
	});

	it('documents every configured hex in BRAND_TOKENS.md', () => {
		const doc = read('BRAND_TOKENS.md').toLowerCase();
		const hexes = new Set(Object.values(cfg.theme.colors).flatMap((v) => v.toLowerCase().match(/#[0-9a-f]{6}\b/g) ?? []));
		expect([...hexes].filter((h) => !doc.includes(h))).toEqual([]);
	});

	it('uses no raw hex colour in the React sources that BRAND_TOKENS.md does not document', () => {
		const doc = read('BRAND_TOKENS.md').toLowerCase();
		const offenders = sourceFiles(join(root, 'frontend/src')).flatMap((f) =>
			(readFileSync(f, 'utf8').toLowerCase().match(/#[0-9a-f]{6}\b/g) ?? []).filter((h) => !doc.includes(h)).map((h) => `${f}: ${h}`),
		);
		expect(offenders).toEqual([]);
	});

	it('uses no generic Tailwind colour utilities in the React sources', () => {
		const re = new RegExp(`\\btw-(?:${COLOR_UTILITY})-(?:${GENERIC_PALETTE})(?:-\\d{2,3})?\\b`, 'g');
		const offenders = sourceFiles(join(root, 'frontend/src')).flatMap((f) => (readFileSync(f, 'utf8').match(re) ?? []).map((m) => `${f}: ${m}`));
		expect(offenders).toEqual([]);
	});

	const cssPath = join(root, 'eemts-ministry-tracker/assets/react/eemts-react.min.css');
	it.skipIf(!existsSync(cssPath))('ships only portal-scoped Tailwind utilities and no preflight reset', () => {
		const css = readFileSync(cssPath, 'utf8');
		// Every generated utility selector sits under .eemts-portal-body.
		expect(css.replace(/\.eemts-portal-body\s+\.(?:dark\\:)?tw-/g, '')).not.toMatch(/\.(?:dark\\:)?tw-/);
		// Preflight would reset margins, borders and buttons across the whole page.
		expect(css).not.toMatch(/\bbutton\s*,\s*input\s*,\s*optgroup/);
		expect(css).not.toMatch(/border-width:\s*0;\s*border-style:\s*solid/);
	});

	it.skipIf(!existsSync(cssPath))('resolves every tw-* utility used in React sources to an emitted rule in eemts-react.min.css', () => {
		const css = readFileSync(cssPath, 'utf8');
		const emitted = new Set<string>();
		for (const m of css.matchAll(/\.eemts-portal-body\s+\.((?:\\.|[a-zA-Z0-9_\-])+)/g)) {
			emitted.add(m[1]!.replace(/\\(.)/g, '$1'));
		}
		const unresolved = new Set<string>();
		for (const f of sourceFiles(join(root, 'frontend/src')).filter((p) => /\.tsx?$/.test(p))) {
			const src = readFileSync(f, 'utf8');
			for (const m of src.matchAll(/(?:^|[\s"'`])((?:(?:sm|md|lg|xl|xxl|dark|hover|focus|focus-visible|active|disabled):)*tw-[a-zA-Z0-9_\[\]\/\.\-%#:]+)/g)) {
				const cls = m[1]!;
				if (!emitted.has(cls)) unresolved.add(cls);
			}
		}
		expect([...unresolved].sort()).toEqual([]);
	});
});
