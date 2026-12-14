import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BOOTSTRAP_CLASS } from './bootstrapClasses';

/**
 * Bootstrap is gone (CSS, JS and markup). bootstrap-ratchet.test.ts counts class tokens in React string
 * literals but skips "prose" strings and selectors, so this guard also reads every class="..." attribute
 * (in HTML strings too), every .class token in selectors and classList calls, and data-bs-* / *.bs.* events,
 * across frontend/src and the portal shell, plus the selectors and custom properties of both stylesheets.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const walk = (d: string): string[] =>
	readdirSync(d).flatMap((n) => {
		const p = join(d, n);
		return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) && !n.endsWith('.d.ts') ? [p] : [];
	});

function bootstrapLeftovers(src: string): string[] {
	const hits: string[] = [];
	const code = src.replace(/\/\*[\s\S]*?\*\/|(?<![:'"`\\])\/\/[^\n]*/g, '');
	for (const m of code.matchAll(/class(?:Name)?=\\?["'`]([^"'`]*)["'`]/g)) for (const t of m[1]!.split(/\s+/)) if (BOOTSTRAP_CLASS.test(t)) hits.push(t);
	for (const m of code.matchAll(/['"`][^'"`\n]*['"`]/g)) for (const s of m[0].matchAll(/(?<![\w-])\.([a-z][a-z0-9-]*)(?![\w-])/g)) if (BOOTSTRAP_CLASS.test(s[1]!) && !/^\.(?:show|small)$/.test(`.${s[1]}`)) hits.push(`.${s[1]}`);
	for (const m of code.matchAll(/classList\.(?:add|remove|toggle|contains)\(\s*['"]([a-z-]+)['"]/g)) if (BOOTSTRAP_CLASS.test(m[1]!)) hits.push(`classList:${m[1]}`);
	for (const m of code.matchAll(/data-bs-[a-z-]+|['"`][a-z]+\.bs\.[a-z]+['"`]|window\.bootstrap|bootstrap\.(?:Modal|Offcanvas|Tab|Dropdown)/g)) hits.push(m[0]);
	return hits;
}

describe('no Bootstrap left in the portal', () => {
	const files = [...walk(join(root, 'frontend/src')), join(root, 'eemts-ministry-tracker/templates/portal-shell.php')];
	for (const f of files) {
		it(relative(root, f).replace(/\\/g, '/'), () => {
			expect(bootstrapLeftovers(readFileSync(f, 'utf8'))).toEqual([]);
		});
	}

	it('the stylesheets target no Bootstrap class and define no --bs-* property', () => {
		for (const rel of ['eemts-ministry-tracker/assets/css/eemts-portal.css', 'eemts-ministry-tracker/assets/css/eemts-portal.min.css', 'frontend/src/styles.css']) {
			const css = readFileSync(join(root, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
			const selectors = css.replace(/\{[^{}]*\}/g, '{}');
			const classes = [...selectors.matchAll(/(?<![\w-])\.([a-z][a-z0-9-]*)(?![\w-])/g)].map((m) => m[1]!).filter((c) => BOOTSTRAP_CLASS.test(c) && !['show', 'small'].includes(c));
			expect(classes, rel).toEqual([]);
			expect(css, rel).not.toMatch(/--bs-[a-z]/);
		}
	});
});
