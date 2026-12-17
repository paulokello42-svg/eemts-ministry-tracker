import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FONT_STACK } from '../src/ui/font';

/**
 * Typography audit F1 / F8 (6.10.x): Open Sans always has a system-font fallback, so text never
 * renders in the browser default (Times) while the web font loads, and both smoothing rules apply.
 */
const ROOT = resolve(__dirname, '..', '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');

function sourceFiles(dir: string, out: string[] = []): string[] {
	for (const e of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
		const p = `${dir}/${e.name}`;
		if (e.isDirectory()) sourceFiles(p, out);
		else if (/\.(tsx?|css)$/.test(e.name)) out.push(p);
	}
	return out;
}

describe('font stack', () => {
	it('--ee-font-sans and the admin font match FONT_STACK, which ends in a generic family', () => {
		expect(FONT_STACK.startsWith("'Open Sans', system-ui")).toBe(true);
		expect(FONT_STACK.endsWith('sans-serif')).toBe(true);
		expect(read('eemts-ministry-tracker/assets/css/eemts-portal.css')).toContain(`--ee-font-sans: ${FONT_STACK};`);
		expect(read('eemts-ministry-tracker/assets/css/eemts-admin.css')).toContain(`font-family: ${FONT_STACK};`);
	});

	it('no stylesheet or component names Open Sans without a fallback', () => {
		const files = [...sourceFiles('frontend/src'), 'eemts-ministry-tracker/assets/css/eemts-portal.css', 'eemts-ministry-tracker/assets/css/eemts-admin.css'];
		// A quoted Open Sans must be followed by the system fallbacks (', system-ui ...').
		const bare = /['"]Open Sans['"](?!\s*,\s*system-ui)/;
		const offenders = files.filter((f) => bare.test(read(f)));
		expect(offenders).toEqual([]);
	});

	it('sets no text smaller than 12px in the stylesheets or inline styles (audit F2)', () => {
		const sheets = ['eemts-ministry-tracker/assets/css/eemts-portal.css', 'eemts-ministry-tracker/assets/css/eemts-admin.css', 'frontend/src/styles.css'];
		const small: string[] = [];
		for (const f of sheets) {
			for (const m of read(f).matchAll(/font-size\s*:\s*([0-9.]+)(rem|px)\b/g)) {
				const px = m[2] === 'px' ? Number(m[1]) : Number(m[1]) * 16;
				if (px < 12) small.push(`${f}: ${m[0]}`);
			}
		}
		for (const f of sourceFiles('frontend/src').filter((p) => p.endsWith('.tsx'))) {
			for (const m of read(f).matchAll(/fontSize:\s*'([0-9.]+)rem'/g)) if (Number(m[1]) < 0.75) small.push(`${f}: ${m[0]}`);
		}
		expect(small).toEqual([]);
	});

	it('draws secondary text in --ee-muted-text, never the 3.77:1 icon grey (audit F3)', () => {
		const sheets = ['eemts-ministry-tracker/assets/css/eemts-portal.css', 'eemts-ministry-tracker/assets/css/eemts-admin.css', 'frontend/src/styles.css'];
		const grey = /(^|[^-\w])color:\s*(var\(--ee-muted(,[^)]*)?\)|#7b858b\b)/gim;
		const offenders = sheets.flatMap((f) => [...read(f).matchAll(grey)].map((m) => `${f}: ${m[0].trim()}`));
		// The welcome screen is restyled separately (WELCOME_SCREEN_SPEC.md).
		const classes = sourceFiles('frontend/src').filter((f) => !f.endsWith('WelcomeScreen.tsx') && /tw-text-eemts-muted(?![-\w])/.test(read(f)));
		expect(offenders).toEqual([]);
		expect(classes).toEqual([]);
	});

	it('takes every fixed font size from the --ee-fs-* scale (audit F4)', () => {
		const sheets = ['eemts-ministry-tracker/assets/css/eemts-portal.css', 'eemts-ministry-tracker/assets/css/eemts-admin.css', 'frontend/src/styles.css'];
		for (const f of sheets.slice(0, 2)) {
			for (const step of ['xs', 'sm', 'md', 'base', 'lg', 'xl', '2xl', 'display']) expect(read(f)).toContain(`--ee-fs-${step}:`);
		}
		// Allowed: a scale variable, or a fluid / relative size (clamp, max, em, inherit).
		const raw = sheets.flatMap((f) => [...read(f).matchAll(/font-size\s*:\s*([^;}!]+)/g)]
			.map((m) => m[1]!.trim())
			.filter((v) => !/^var\(--ee-fs-[a-z0-9]+\)$|^clamp\(|^max\(|em$|^inherit$/.test(v))
			.map((v) => `${f}: ${v}`));
		expect(raw).toEqual([]);
		// The welcome screen is restyled separately (WELCOME_SCREEN_SPEC.md).
		const tsx = sourceFiles('frontend/src').filter((p) => /\.tsx?$/.test(p) && !p.endsWith('WelcomeScreen.tsx'));
		expect(tsx.filter((f) => /fontSize:\s*'|font-size:\s*[0-9]|tw-text-\[[0-9.]+(rem|px)\]/.test(read(f)))).toEqual([]);
	});

	it('keeps weight 700+ for headline numbers, sign-in headings and wordmarks (audit F6)', () => {
		const allowed = new Set([
			'.eemts-auth-heading', '.eemts-otp-input', '.eemts-mini-kpi-val', '.eemts-headline-num', '.eemts-health-badge',
			'.eemts-team-cat-count', '.eemts-wall-quote-mark', '.eemts-greeting-title, .eemts-headline-num, .eemts-mini-kpi-val, .eemts-auth-heading',
			'.eemts-auth-brand-text', '.eemts-brand-name', '.eemts-portal-body .eemts-rx-delta-row dd.is-total',
			'.eemts-adm-kpi-val', '.eemts-adm-donut-val', '.eemts-adm-brand-title',
		]);
		const heavy: string[] = [];
		for (const f of ['eemts-ministry-tracker/assets/css/eemts-portal.css', 'eemts-ministry-tracker/assets/css/eemts-admin.css', 'frontend/src/styles.css']) {
			for (const m of read(f).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
				const w = m[2]!.match(/font-weight\s*:\s*(\d+)/);
				if (!w || Number(w[1]) < 700) continue;
				const sel = m[1]!.replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/\s+/g, ' ');
				if (!allowed.has(sel) || Number(w[1]) > 700) heavy.push(`${f}: ${sel} ${w[1]}`);
			}
		}
		expect(heavy).toEqual([]);
		const bold = sourceFiles('frontend/src')
			.filter((p) => /\.tsx?$/.test(p) && !p.endsWith('WelcomeScreen.tsx'))
			.reduce((n, f) => n + (read(f).match(/tw-font-bold\b/g) || []).length, 0);
		expect(bold).toBeLessThanOrEqual(7);
	});

	it('uses only the tracking tokens for letter-spacing, and no faux italics (audit F5, F7)', () => {
		const sheets = ['eemts-ministry-tracker/assets/css/eemts-portal.css', 'eemts-ministry-tracker/assets/css/eemts-admin.css', 'frontend/src/styles.css'];
		const loose: string[] = [];
		for (const f of sheets) {
			for (const m of read(f).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
				const sel = m[1]!.replace(/\/\*[\s\S]*?\*\//g, '').trim();
				// PIN digits keep their functional spacing; the welcome screen is restyled separately.
				if (sel === '.eemts-otp-input' || sel.includes('.eemts-welcome')) continue;
				for (const ls of m[2]!.matchAll(/letter-spacing\s*:\s*([^;]+)/g)) {
					if (!/^(var\(--ee-tracking-(tight|snug|caps)\)|inherit)(\s*!important)?$/.test(ls[1]!.trim())) loose.push(`${f}: ${sel} ${ls[1]}`);
				}
			}
			expect(read(f)).not.toMatch(/font-style\s*:\s*italic/);
		}
		expect(loose).toEqual([]);
		expect(sourceFiles('frontend/src').filter((f) => /\btw-italic\b/.test(read(f)))).toEqual([]);
		expect(sourceFiles('frontend/src').filter((f) => f.endsWith('.tsx') && /<em\b/.test(read(f)))).toEqual([]);
	});

	it('the portal body smooths text in WebKit and Firefox on macOS', () => {
		const css = read('eemts-ministry-tracker/assets/css/eemts-portal.css');
		const body = css.slice(css.indexOf('body.eemts-portal-body {'), css.indexOf('}', css.indexOf('body.eemts-portal-body {')));
		expect(body).toContain('-webkit-font-smoothing: antialiased;');
		expect(body).toContain('-moz-osx-font-smoothing: grayscale;');
	});
});
