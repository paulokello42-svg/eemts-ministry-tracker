/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import { fileURLToPath } from 'node:url';

/**
 * Builds the React layer of the EEMTS portal into fixed, unhashed ES module files inside the plugin:
 *
 *   eemts-ministry-tracker/assets/react/eemts-react.min.js        (ES module entry)
 *   eemts-ministry-tracker/assets/react/eemts-react.min.css       (single scoped stylesheet)
 *   eemts-ministry-tracker/assets/react/chunks/<name>-<hash>.min.js (on-demand lazy chunks)
 *
 * The entry and stylesheet keep fixed names (PHP prints them with ?ver=<version>.<mtime>). Chunk names
 * carry a content hash, so a browser or service-worker cache can never pair a new entry with an old
 * chunk after an update; the chunk count stays fixed, so the release ZIP's file count stays
 * deterministic (CLAUDE.md §2.5). ReactScreens::chunk_files() globs the folder for the precache list.
 *
 * base './' makes Vite's preload helper resolve chunk URLs against the importing file (the plugin's
 * assets/react/ folder) instead of the site root.
 *
 * Tailwind (tailwind.config.js) runs through PostCSS on frontend/src/styles.css: EEMTS brand tokens
 * only, no preflight, `tw-` prefix, scoped to .eemts-portal-body (see BRAND_TOKENS.md).
 */
export default defineConfig(({ mode }) => {
	const production = mode !== 'development';
	return {
		base: './',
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
			rolldownOptions: {
				input: fileURLToPath(new URL('./frontend/src/main.tsx', import.meta.url)),
				output: {
					format: 'es',
					entryFileNames: 'eemts-react.min.js',
					chunkFileNames: 'chunks/[name]-[hash].min.js',
					assetFileNames: (assetInfo) => {
						const name = assetInfo.names?.[0] ?? assetInfo.name ?? '';
						return name.endsWith('.css') ? 'eemts-react.min.css' : 'chunks/[name][extname]';
					},
					codeSplitting: {
						groups: [
							{ name: 'vendor-react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 40 },
							{
								name: 'shared-core',
								test: /[\\/]frontend[\\/]src[\\/](runtime[\\/]|i18n(?:\.tsx?$|[\\/])|ui[\\/]|components[\\/]|chrome[\\/]|stories[\\/]model\.ts$|forms[\\/](common|stock[\\/]model)\.tsx?$|(legacy|governance|useLegacyState|usePaneOpened|mount|features)\.tsx?$)/,
								priority: 30,
							},
							{ name: 'shared-records', test: /[\\/]frontend[\\/]src[\\/]records[\\/]/, priority: 25 },
							{ name: 'screen-analytics', test: /[\\/]frontend[\\/]src[\\/]screens[\\/](AnalyticsScreen|analytics[\\/])/, priority: 20 },
							{ name: 'screen-workshops', test: /[\\/]frontend[\\/]src[\\/]screens[\\/](WorkshopsScreen|workshops[\\/])/, priority: 20 },
							{ name: 'screen-implementations', test: /[\\/]frontend[\\/]src[\\/]screens[\\/](ImplementationsScreen|implementations[\\/])/, priority: 20 },
							{ name: 'screen-calendar', test: /[\\/]frontend[\\/]src[\\/]screens[\\/](CalendarScreen|calendar[\\/])/, priority: 20 },
							{ name: 'screen-restocks', test: /[\\/]frontend[\\/]src[\\/]screens[\\/](RestocksScreen|restocks[\\/])/, priority: 20 },
							{ name: 'screen-stories', test: /[\\/]frontend[\\/]src[\\/]screens[\\/](StoriesScreen|stories[\\/])/, priority: 20 },
							{ name: 'screen-admin', test: /[\\/]frontend[\\/]src[\\/]screens[\\/](AdminScreen|admin[\\/])/, priority: 20 },
							{ name: 'forms', test: /[\\/]frontend[\\/]src[\\/]forms[\\/](WorkshopForm|ImplementationForm|StandaloneStoryForm|StockForm|HfkGuidanceForm|workshop[\\/]|implementation[\\/]|customFields[\\/]|story[\\/]standaloneModel|stock[\\/]StockDeltaCard)/, priority: 20 },
							{ name: 'overlay-story-manager', test: /[\\/]frontend[\\/]src[\\/]overlays[\\/]StoryManagerModal/, priority: 22 },
							{ name: 'overlay-story-reader', test: /[\\/]frontend[\\/]src[\\/](overlays[\\/]StoryReaderModal|stories[\\/](?!model\.ts$))/, priority: 22 },
							{ name: 'overlay-drawer', test: /[\\/]frontend[\\/]src[\\/]overlays[\\/]RecordDetailDrawer/, priority: 22 },
							{ name: 'overlay-profile', test: /[\\/]frontend[\\/]src[\\/]overlays[\\/]ProfileModal/, priority: 22 },
							{ name: 'overlays-misc', test: /[\\/]frontend[\\/]src[\\/]overlays[\\/](?!OverlaysHost\.tsx|chromeController\.ts)/, priority: 19 },
							{ name: 'auth-gate', test: /[\\/]frontend[\\/]src[\\/]auth[\\/](AuthGate|NdSetupWizard)/, priority: 20 },
						],
					},
				},
			},
		},
		test: {
			environment: 'jsdom',
			include: ['frontend/tests/**/*.test.{ts,tsx}'],
			restoreMocks: true,
			testTimeout: 15000,
			maxWorkers: 4,
		},
	};
});
