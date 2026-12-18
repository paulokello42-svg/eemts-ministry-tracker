/**
 * EEMTS brand tokens for Tailwind (values and sources: BRAND_TOKENS.md).
 *
 * Tailwind 3.4 runs through PostCSS in vite.config.ts on frontend/src/styles.css, and its output lands
 * in assets/react/eemts-react.min.css (only the utilities the React sources use are generated).
 *   - preflight stays OFF: its reset would restyle the whole legacy Bootstrap portal;
 *   - utilities carry the `tw-` prefix so they never collide with Bootstrap classes
 *     (`.border`, `.flex`, `.hidden`, `.container`, ...);
 *   - utilities are scoped under `.eemts-portal-body` (the portal's <body> class, CLAUDE.md §8A),
 *     so they never reach WordPress admin or theme markup;
 *   - write them as `tw-bg-eemts-primary`, `tw-rounded-eemts-card`, `dark:tw-bg-eemts-dark-input`.
 *
 * `colors` REPLACES Tailwind's palette instead of extending it: generic blues, grays, slates etc. do
 * not exist, so only `eemts-*` colours can be used. Colours with a CSS variable resolve through it,
 * so they follow the dark theme (html[data-eemts-theme="dark"]); the hex fallback is the light value.
 */

/** @type {(name: string, hex: string) => string} */
const v = (name, hex) => `var(${name}, ${hex})`;

/** @type {import('tailwindcss').Config} */
export default {
	// The portal shell's static markup uses a few tw- utilities too.
	content: { relative: true, files: ['./frontend/src/**/*.{ts,tsx}', './eemts-ministry-tracker/templates/portal-shell.php'] },
	prefix: 'tw-',
	important: '.eemts-portal-body',
	corePlugins: { preflight: false },
	darkMode: ['selector', 'html[data-eemts-theme="dark"]'],
	theme: {
		// Bootstrap 5.3's breakpoints, so md:tw-* switches at the same width as the legacy -md- classes
		// (and the portal CSS's 767.98px media queries) while React moves off Bootstrap.
		screens: { sm: '576px', md: '768px', lg: '992px', xl: '1200px', xxl: '1400px' },
		colors: {
			transparent: 'transparent',
			current: 'currentColor',
			inherit: 'inherit',

			'eemts-primary': v('--ee-blue', '#003595'),
			'eemts-primary-hover': v('--ee-blue-hover', '#002770'),
			'eemts-primary-pressed': '#00246b',
			'eemts-primary-tint': v('--ee-blue-tint', '#d6e2f5'),
			'eemts-primary-soft': v('--ee-blue-soft', '#ebf0f9'),

			'eemts-secondary': v('--ee-light-blue', '#4f87a9'),

			'eemts-accent': v('--ee-gold', '#d3b337'),
			'eemts-accent-soft': v('--ee-gold-soft', '#fbf6e2'),
			'eemts-comment-highlight': v('--ee-comment-highlight', '#fbf6e2'),
			'eemts-accent-border': '#ebd98e',

			'eemts-green': v('--ee-muted-green-deep', '#34635c'),
			'eemts-green-muted': v('--ee-muted-green', '#81a7a1'),
			'eemts-green-soft': v('--ee-muted-green-soft', '#eef5f4'),
			'eemts-green-border': '#b7d2ce',

			'eemts-tan': v('--ee-tan', '#d2cba4'),
			'eemts-tan-soft': v('--ee-tan-soft', '#f8f6ee'),

			'eemts-gray': v('--ee-gray', '#7b858b'),

			'eemts-danger': v('--ee-danger', '#c22026'),
			'eemts-danger-soft': '#fdf0f0',
			'eemts-danger-border': '#f2c2c4',

			'eemts-bg': v('--ee-bg', '#f3f5f7'),
			'eemts-surface': v('--ee-surface', '#ffffff'),
			'eemts-surface-hover': '#f3f5f7',
			'eemts-input': '#ffffff',
			'eemts-border': v('--ee-border', '#e4e8ec'),
			'eemts-border-strong': '#c7c8ca',
			'eemts-text': v('--ee-text', '#231f20'),
			'eemts-muted': v('--ee-muted', '#7b858b'),
			// Text on light surfaces (WCAG AA 4.5:1); eemts-muted stays for icons and borders.
			'eemts-muted-text': v('--ee-muted-text', '#5f686d'),

			// Dark-theme literals for tokens without a CSS variable (use with the `dark:` variant).
			'eemts-dark-surface-hover': '#18233c',
			'eemts-dark-input': '#0f172a',
			'eemts-dark-placeholder': '#94a3b8',

			// 7-Continent Map Hue & Activity Shade Tokens (R1).
			'eemts-map-neutral': v('--ee-map-neutral', '#eef2f6'),
			'eemts-map-africa-mid': v('--ee-map-africa-mid', '#84b8af'),
			'eemts-map-africa-full': v('--ee-map-africa-full', '#2c6e63'),
			'eemts-map-asia-mid': v('--ee-map-asia-mid', '#7ea2dc'),
			'eemts-map-asia-full': v('--ee-map-asia-full', '#003595'),
			'eemts-map-eurasia-mid': v('--ee-map-eurasia-mid', '#9c96d4'),
			'eemts-map-eurasia-full': v('--ee-map-eurasia-full', '#544aa6'),
			'eemts-map-europe-mid': v('--ee-map-europe-mid', '#8db9d1'),
			'eemts-map-europe-full': v('--ee-map-europe-full', '#356f91'),
			'eemts-map-latin-america-mid': v('--ee-map-latin-america-mid', '#e2ca76'),
			'eemts-map-latin-america-full': v('--ee-map-latin-america-full', '#b58918'),
			'eemts-map-north-america-mid': v('--ee-map-north-america-mid', '#de8b8e'),
			'eemts-map-north-america-full': v('--ee-map-north-america-full', '#a82429'),
			'eemts-map-oceania-mid': v('--ee-map-oceania-mid', '#7dc4cc'),
			'eemts-map-oceania-full': v('--ee-map-oceania-full', '#1e7b85'),
			'eemts-gis-data-bg': v('--ee-gis-data-bg', '#ebf0f9'),
			'eemts-gis-chip-all-bg': v('--ee-gis-chip-all-bg', '#eef2f6'),
			'eemts-gis-chip-all-fg': v('--ee-gis-chip-all-fg', '#231f20'),
			'eemts-gis-chip-africa-bg': v('--ee-gis-chip-africa-bg', '#eef5f4'),
			'eemts-gis-chip-africa-fg': v('--ee-gis-chip-africa-fg', '#2c6e63'),
			'eemts-gis-chip-asia-bg': v('--ee-gis-chip-asia-bg', '#ebf0f9'),
			'eemts-gis-chip-asia-fg': v('--ee-gis-chip-asia-fg', '#003595'),
			'eemts-gis-chip-eurasia-bg': v('--ee-gis-chip-eurasia-bg', '#f3effd'),
			'eemts-gis-chip-eurasia-fg': v('--ee-gis-chip-eurasia-fg', '#544aa6'),
			'eemts-gis-chip-europe-bg': v('--ee-gis-chip-europe-bg', '#eef4f7'),
			'eemts-gis-chip-europe-fg': v('--ee-gis-chip-europe-fg', '#356f91'),
			'eemts-gis-chip-latin-america-bg': v('--ee-gis-chip-latin-america-bg', '#fbf6e2'),
			'eemts-gis-chip-latin-america-fg': v('--ee-gis-chip-latin-america-fg', '#7a5a08'),
			'eemts-gis-chip-latin-america-active': v('--ee-gis-chip-latin-america-active-bg', '#8f6a0b'),
			'eemts-gis-chip-north-america-bg': v('--ee-gis-chip-north-america-bg', '#fdf0f0'),
			'eemts-gis-chip-north-america-fg': v('--ee-gis-chip-north-america-fg', '#a82429'),
			'eemts-gis-chip-oceania-bg': v('--ee-gis-chip-oceania-bg', '#edf6f8'),
			'eemts-gis-chip-oceania-fg': v('--ee-gis-chip-oceania-fg', '#1e7b85'),

			// Welcome screen bottom-up EEI brand blue wash tokens (R2 / WELCOME_SCREEN_SPEC.md).
			'eemts-welcome-wash-top': v('--ee-welcome-wash-top', '#ffffff'),
			'eemts-welcome-wash-mid': v('--ee-welcome-wash-mid', '#f3f7fd'),
			'eemts-welcome-wash-low': v('--ee-welcome-wash-low', '#ebf0f9'),
			'eemts-welcome-wash-bottom': v('--ee-welcome-wash-bottom', '#d6e2f5'),
			'eemts-welcome-wash-glow': v('--ee-welcome-wash-glow', '#b7cbed'),
		},
		fontFamily: {
			sans: ['"Open Sans"', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'Arial', 'sans-serif'],
			eemts: ['"Open Sans"', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'Arial', 'sans-serif'],
		},
		fontWeight: {
			normal: '400',
			medium: '500',
			semibold: '600',
			bold: '700',
			extrabold: '800',
		},
		borderRadius: {
			none: '0',
			'eemts-seg': '8px',
			'eemts-pill': 'var(--ee-pill-radius, 12px)',
			'eemts-group': '14px',
			'eemts-card': 'var(--ee-card-radius, 16px)',
			'eemts-modal': '20px',
			'eemts-circle': '50%',
		},
		extend: {
			backgroundImage: {
				'eemts-welcome-wash': 'var(--ee-welcome-bg, radial-gradient(ellipse 95% 30% at 50% 100%, rgba(183, 203, 237, 0.58) 0%, rgba(183, 203, 237, 0) 66%), linear-gradient(180deg, #ffffff 0%, #ffffff 54%, #f3f7fd 72%, #ebf0f9 86%, #d6e2f5 100%))',
			},
			// Type scale (BRAND_TOKENS.md): tw-text-fs-xs ... tw-text-fs-2xl set the size only, never the line height.
			fontSize: {
				'fs-xs': 'var(--ee-fs-xs)',
				'fs-sm': 'var(--ee-fs-sm)',
				'fs-md': 'var(--ee-fs-md)',
				'fs-base': 'var(--ee-fs-base)',
				'fs-lg': 'var(--ee-fs-lg)',
				'fs-xl': 'var(--ee-fs-xl)',
				'fs-2xl': 'var(--ee-fs-2xl)',
				'fs-display': 'var(--ee-fs-display)',
				xl: ['1.375rem', { lineHeight: '1.75rem' }],
				'2xl': ['1.75rem', { lineHeight: '2.25rem' }],
			},
			height: { 'eemts-control': '38px' },
			minHeight: { 'eemts-control': '38px', 'eemts-touch': '44px' },
			boxShadow: {
				'eemts-card': '0 6px 20px rgba(16, 24, 40, 0.035)',
				'eemts-card-hover': '0 10px 26px rgba(0, 53, 149, 0.06)',
				'eemts-soft': '0 2px 12px rgba(16, 24, 40, 0.045)',
				'eemts-focus': '0 2px 8px rgba(16, 24, 40, 0.06)',
			},
			transitionTimingFunction: {
				'eemts-spring': 'cubic-bezier(0.22, 1, 0.36, 1)',
				'eemts-standard': 'cubic-bezier(0.2, 0, 0, 1)',
			},
			scale: { 'eemts-press': '0.975' },
		},
	},
	plugins: [],
};
