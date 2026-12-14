import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * Arabic right-to-left (P1-10): EEMTS no longer loads Bootstrap CDN CSS/JS; RTL mirroring is handled
 * natively via logical properties and [dir="rtl"] rules in eemts-portal.css and eemts-react.min.css.
 * The pre-paint script (portal-shell.php) and i18n.js keep documentElement dir/lang synced.
 */
const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../eemts-ministry-tracker');
const read = (rel: string) => readFileSync(resolve(pluginDir, rel), 'utf8');
const SHELL = read('templates/portal-shell.php');
const PWA = read('includes/Pwa/PwaHandler.php');

const LOCALES = { 'en-US': { label: 'English (US)', dir: 'ltr' }, ar: { label: 'Arabic', dir: 'rtl' }, fr: { label: 'French', dir: 'ltr' } };

describe('portal shell: Bootstrap CDN removed and pre-paint RTL direction preserved', () => {
	it('loads zero Bootstrap 5 or Lucide UMD CDN assets in portal-shell.php and PwaHandler.php and preconnects Google Fonts', () => {
		expect(SHELL).not.toMatch(/bootstrap(?:\.rtl)?\.min\.css/);
		expect(SHELL).not.toMatch(/bootstrap\.bundle\.min\.js/);
		expect(SHELL).not.toContain('id="eemts-bootstrap-css"');
		expect(SHELL).not.toMatch(/lucide\.min\.js/);
		expect(SHELL).not.toMatch(/<script\s+src="https:\/\/cdn\.jsdelivr\.net\/npm\/chart\.js/);
		expect(SHELL).toContain('chartJs:');
		expect(SHELL).toContain('<link rel="preconnect" href="https://fonts.googleapis.com">');
		expect(SHELL).toContain('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>');
		expect(PWA).not.toMatch(/bootstrap@|bootstrap\.min\.css|bootstrap\.bundle\.min\.js|lucide\.min\.js/);
		expect(PWA).toContain('chart.umd.min.js');
		expect(SHELL).toMatch(/\\EEMTS\\I18n\\Translator::SUPPORTED_LOCALES/);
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

	it('sets dir="rtl" and lang="ar" before paint for Arabic', () => {
		localStorage.setItem('eemts_locale', 'ar');
		runPrePaint();
		expect(document.documentElement.getAttribute('dir')).toBe('rtl');
		expect(document.documentElement.getAttribute('lang')).toBe('ar');
	});

	it('switches back to dir="ltr" for another language on an RTL site', () => {
		document.documentElement.setAttribute('dir', 'rtl');
		localStorage.setItem('eemts_locale', 'fr');
		runPrePaint();
		expect(document.documentElement.getAttribute('dir')).toBe('ltr');
		expect(document.documentElement.getAttribute('lang')).toBe('fr');
	});

	it('leaves the server’s choice alone when no language was chosen yet', () => {
		runPrePaint();
		expect(document.documentElement.getAttribute('dir')).toBe('ltr');
		expect(document.documentElement.getAttribute('lang')).toBe('en-US');
	});
});

for (const file of ['assets/js/i18n.js', 'assets/js/i18n.min.js']) {
	describe(`language change updates dir/lang cleanly without Bootstrap CDN (${file})`, () => {
		type I18n = { init: (l: unknown, d: unknown, o?: unknown) => void; setLocale: (l: string) => void };
		let i18n: I18n;

		beforeEach(() => {
			document.head.innerHTML = '';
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

		it('switches document direction between rtl and ltr cleanly with no Bootstrap stylesheet', () => {
			i18n.setLocale('ar');
			expect(document.documentElement.getAttribute('dir')).toBe('rtl');
			expect(document.documentElement.getAttribute('lang')).toBe('ar');
			expect(document.head.querySelectorAll('link[rel="stylesheet"]')).toHaveLength(0);

			i18n.setLocale('fr');
			expect(document.documentElement.getAttribute('dir')).toBe('ltr');
			expect(document.documentElement.getAttribute('lang')).toBe('fr');
			expect(document.head.querySelectorAll('link[rel="stylesheet"]')).toHaveLength(0);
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

	it('React bundle CSS uses logical properties and mirrors directional icons in RTL', () => {
		const css = read('assets/react/eemts-react.min.css');
		expect(css).toContain('margin-inline-start');
		expect(css).toContain('padding-inline-end');
		expect(css).toMatch(/html\[dir="?rtl"?\]\s+\.eemts-portal-body\s+\.lucide-chevron-left/);
	});
});
