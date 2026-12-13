/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import { fileURLToPath } from 'node:url';

/**
 * Builds the React layer of the EEMTS portal into fixed, unhashed file names inside the plugin:
 *
 *   eemts-ministry-tracker/assets/react/eemts-react.min.js   (IIFE, React bundled in)
 *   eemts-ministry-tracker/assets/react/eemts-react.min.css
 *
 * Fixed names keep the release ZIP's file count stable (CLAUDE.md §2.5) and let portal-shell.php /
 * PwaHandler.php reference the bundle without a manifest. No code splitting: one script, one sheet.
 * The portal shell bypasses wp_enqueue_script, so React is bundled rather than taken from wp-element.
 *
 * Tailwind (tailwind.config.js) runs through PostCSS on frontend/src/styles.css: EEMTS brand tokens
 * only, no preflight, `tw-` prefix, scoped to .eemts-portal-body (see BRAND_TOKENS.md).
 */
export default defineConfig(({ mode }) => {
	const production = mode !== 'development';
	return {
		plugins: [react()],
		css: {
			postcss: {
				plugins: [tailwindcss({ config: fileURLToPath(new URL('./tailwind.config.js', import.meta.url)) })],
			},
		},
		define: {
			'process.env.NODE_ENV': JSON.stringify(production ? 'production' : 'development'),
			__EEMTS_REACT_BUILD__: JSON.stringify(production ? 'production' : 'development'),
		},
		build: {
			outDir: fileURLToPath(new URL('./eemts-ministry-tracker/assets/react', import.meta.url)),
			emptyOutDir: true,
			minify: production,
			sourcemap: false,
			cssCodeSplit: false,
			target: 'es2020',
			lib: {
				entry: fileURLToPath(new URL('./frontend/src/main.tsx', import.meta.url)),
				formats: ['iife'],
				name: 'EEMTSReactBundle',
				fileName: () => 'eemts-react.min.js',
				cssFileName: 'eemts-react.min',
			},
		},
		test: {
			environment: 'jsdom',
			include: ['frontend/tests/**/*.test.{ts,tsx}'],
			restoreMocks: true,
		},
	};
});
