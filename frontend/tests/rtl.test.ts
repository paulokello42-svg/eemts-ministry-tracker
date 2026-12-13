import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * Arabic right-to-left (P1-10): the page direction and Bootstrap's mirrored build follow the chosen
 * language before first paint (portal-shell.php) and on every change (i18n.js), and the portal's
 * own CSS mirrors its one-sided spacing and positioned elements.
 */
const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../eemts-ministry-tracker');
const read = (rel: string) => readFileSync(resolve(pluginDir, rel), 'utf8');
const SHELL = read('templates/portal-shell.php');

const LTR = { href: 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css', sri: 'sha384-T3c6CoIi6uLrA9TneNEoa7RxnatzjcDSCmG1MXxSR1GAsXEV/Dwwykc2MPK8M2HN' };
const RTL = { href: 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.rtl.min.css', sri: 'sha384-nU14brUcp6StFntEOOEBvcJm4huWjB0OcIeQ3fltAfSmuZFrkAif0T+UtNGlKKQv' };
const LOCALES = { 'en-US': { label: 'English (US)', dir: 'ltr' }, ar: { label: 'Arabic', dir: 'rtl' }, fr: { label: 'French', dir: 'ltr' } };

/** The <link> as the shell prints it for a left-to-right site. */
function bootstrapLink(dir: 'ltr' | 'rtl' = 'ltr') {
	const cur = dir === 'rtl' ? RTL : LTR;
	document.head.innerHTML = `<link id="eemts-bootstrap-css" href="${cur.href}" rel="stylesheet" integrity="${cur.sri}" crossorigin="anonymous" data-dir="${dir}" data-href-ltr="${LTR.href}" data-sri-ltr="${LTR.sri}" data-href-rtl="${RTL.href}" data-sri-rtl="${RTL.sri}">`;
}
const sheets = () => Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'));

describe('portal shell: Bootstrap link and pre-paint direction', () => {
	it('prints both builds with their integrity hashes and the RTL locales from Translator', () => {
		expect(SHELL).toContain(`'href' => '${LTR.href}', 'sri' => '${LTR.sri}'`);
		expect(SHELL).toContain(`'href' => '${RTL.href}', 'sri' => '${RTL.sri}'`);
		const link = SHELL.slice(SHELL.indexOf('<link id="eemts-bootstrap-css"'), SHELL.indexOf('\n', SHELL.indexOf('<link id="eemts-bootstrap-css"')));
		for (const attr of ['data-dir=', 'data-href-ltr=', 'data-sri-ltr=', 'data-href-rtl=', 'data-sri-rtl=', 'crossorigin="anonymous"']) expect(link, attr).toContain(attr);
		expect(SHELL).toMatch(/\\EEMTS\\I18n\\Translator::SUPPORTED_LOCALES/);
		expect(SHELL.split('bootstrap.min.css').length - 1, 'only the LTR entry names the LTR file').toBe(1);
		expect(read('includes/I18n/Translator.php')).toMatch(/'ar'\s*=>\s*\[[^\]]*'dir'\s*=>\s*'rtl'/);
	});

	const script = (() => {
		const m = SHELL.match(/<script>\s*\/\/ Before first paint[\s\S]*?<\/script>/);
		if (!m) throw new Error('pre-paint script not found');
		return m[0].replace(/^<script>|<\/script>$/g, '').replace(/<\?php echo wp_json_encode\( \$eemts_rtl_locales \); \?>/, '["ar"]');
	})();
	const runPrePaint = () => new Function(script)();

	beforeEach(() => {
		document.documentElement.setAttribute('dir', 'ltr');
		document.documentElement.setAttribute('lang', 'en-US');
	});
	afterEach(() => {
		localStorage.clear();
		document.head.innerHTML = '';
	});

	it('switches to the RTL build and dir="rtl" before paint for Arabic', () => {
		bootstrapLink();
		localStorage.setItem('eemts_locale', 'ar');
		runPrePaint();
		const link = document.getElementById('eemts-bootstrap-css')!;
		expect(document.documentElement.getAttribute('dir')).toBe('rtl');
		expect(document.documentElement.getAttribute('lang')).toBe('ar');
		expect(link.getAttribute('href')).toBe(RTL.href);
		expect(link.getAttribute('integrity')).toBe(RTL.sri);
		expect(link.getAttribute('data-dir')).toBe('rtl');
	});

	it('switches back to the LTR build for another language on an RTL site', () => {
		bootstrapLink('rtl');
		document.documentElement.setAttribute('dir', 'rtl');
		localStorage.setItem('eemts_locale', 'fr');
		runPrePaint();
		expect(document.documentElement.getAttribute('dir')).toBe('ltr');
		expect(document.getElementById('eemts-bootstrap-css')!.getAttribute('href')).toBe(LTR.href);
	});

	it('leaves the server’s choice alone when no language was chosen yet', () => {
		bootstrapLink();
		runPrePaint();
		expect(document.documentElement.getAttribute('dir')).toBe('ltr');
		expect(document.getElementById('eemts-bootstrap-css')!.getAttribute('href')).toBe(LTR.href);
	});
});

for (const file of ['assets/js/i18n.js', 'assets/js/i18n.min.js']) {
	describe(`language change swaps Bootstrap without an unstyled moment (${file})`, () => {
		type I18n = { init: (l: unknown, d: unknown, o?: unknown) => void; setLocale: (l: string) => void };
		let i18n: I18n;
		const load = (el: Element) => el.dispatchEvent(new Event('load'));
		const fail = (el: Element) => el.dispatchEvent(new Event('error'));

		beforeEach(() => {
			bootstrapLink();
			document.documentElement.setAttribute('dir', 'ltr');
			new Function(read(file))();
			i18n = (window as unknown as { EEMTS_I18N: I18n }).EEMTS_I18N;
			i18n.init(LOCALES, { 'en-US': {}, ar: {}, fr: {} });
		});
		afterEach(() => {
			localStorage.clear();
			document.head.innerHTML = '';
			document.documentElement.setAttribute('dir', 'ltr');
		});

		it('loads the RTL build next to the current one and removes the old one once it has loaded', () => {
			i18n.setLocale('ar');
			expect(document.documentElement.getAttribute('dir')).toBe('rtl');
			expect(sheets().map((l) => l.getAttribute('href'))).toEqual([LTR.href, RTL.href]);
			const next = sheets()[1]!;
			expect(next.getAttribute('integrity')).toBe(RTL.sri);
			expect(next.getAttribute('crossorigin')).toBe('anonymous');
			load(next);
			expect(sheets()).toEqual([next]);
			expect(next.id).toBe('eemts-bootstrap-css');

			i18n.setLocale('fr');
			expect(document.documentElement.getAttribute('dir')).toBe('ltr');
			const back = sheets()[1]!;
			expect(back.getAttribute('href')).toBe(LTR.href);
			load(back);
			expect(sheets().map((l) => l.getAttribute('href'))).toEqual([LTR.href]);
		});

		it('does nothing when the direction does not change', () => {
			i18n.setLocale('fr');
			expect(sheets()).toHaveLength(1);
		});

		it('keeps the current sheet when the new one cannot load, and tries again next time', () => {
			i18n.setLocale('ar');
			fail(sheets()[1]!);
			expect(sheets().map((l) => [l.id, l.getAttribute('href')])).toEqual([['eemts-bootstrap-css', LTR.href]]);
			i18n.setLocale('fr');
			i18n.setLocale('ar');
			expect(sheets().map((l) => l.getAttribute('href'))).toEqual([LTR.href, RTL.href]);
		});

		it('drops a sheet still loading when the language changes again', () => {
			i18n.setLocale('ar');
			const pending = sheets()[1]!;
			i18n.setLocale('en-US');
			expect(sheets().map((l) => l.getAttribute('href'))).toEqual([LTR.href]);
			load(pending);
			expect(sheets().map((l) => [l.id, l.getAttribute('href')])).toEqual([['eemts-bootstrap-css', LTR.href]]);
		});
	});
}

describe('portal CSS mirrors in right-to-left', () => {
	for (const file of ['assets/css/eemts-portal.css', 'assets/css/eemts-portal.min.css']) {
		it(file, () => {
			// lightningcss writes [dir=rtl] without quotes in the min file.
			const css = read(file).replace(/\s+/g, ' ').replace(/\[dir=rtl\]/g, '[dir="rtl"]');
			// One-sided text alignment and calendar dividers follow the reading direction.
			expect(css).not.toMatch(/text-align: ?left/);
			expect(css).not.toMatch(/\.eemts-cal-cell ?\{[^}]*border-right/);
			expect(css).toMatch(/\.eemts-cal-cell ?\{[^}]*border-inline-end: ?1px solid/);
			expect(css).toMatch(/--ee-dir: ?-1/);
			// Positioned elements have an explicit mirror.
			for (const sel of ['.eemts-clock-menu', '.eemts-lang-menu', '.eemts-pin-eye-btn', '.eemts-skip-link', '.eemts-notif-badge', '.eemts-mbn-badge']) {
				expect(css, sel).toContain(`html[dir="rtl"] ${sel}`.replace('html[dir="rtl"] .eemts-mbn-badge', 'html[dir="rtl"] .eemts-mobile-bottom-nav .eemts-mbn-badge'));
			}
			expect(css).toMatch(/html\[dir="?rtl"?\] \.table-responsive \.eemts-airy-table td:first-child ?\{ ?left: ?auto; ?right: ?0/);
			expect(css).toMatch(/html\[dir="?rtl"?\] svg\.lucide-chevron-right/);
		});
	}
});
