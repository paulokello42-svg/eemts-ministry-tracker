import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const configDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(configDir, '..');

/**
 * Browser end-to-end tests:
 *   - Default zero-Docker Vite E2E harness (`npm run e2e`) across 3 projects:
 *     desktop-chrome (1440x900), mobile-touch (Pixel 7 + 360x800 / 390x844), pwa-capabilities.
 *   - Live WordPress (`EEMTS_E2E_URL=http://localhost:8888 npm run e2e`) runs portal.spec.ts.
 */
const liveWpUrl = process.env.EEMTS_E2E_URL;

if (!liveWpUrl) {
	const bypass = [process.env.NO_PROXY, process.env.no_proxy, '127.0.0.1', 'localhost'].filter(Boolean).join(',');
	process.env.NO_PROXY = bypass;
	process.env.no_proxy = bypass;
}

export default defineConfig({
	testDir: './tests',
	timeout: 60_000,
	expect: { timeout: 15_000 },
	fullyParallel: false,
	workers: 1,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never', outputFolder: '../playwright-report' }]] : 'list',
	outputDir: '../test-results',
	use: {
		baseURL: liveWpUrl || 'http://127.0.0.1:4173',
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure',
		serviceWorkers: 'block',
	},
	webServer: liveWpUrl
		? undefined
		: {
				command: 'node node_modules/vite/bin/vite.js --config e2e/harness/vite.e2e.config.ts --host 127.0.0.1 --port 4173 --strictPort',
				cwd: repoRoot,
				url: 'http://127.0.0.1:4173/',
				reuseExistingServer: !process.env.CI,
				timeout: 60_000,
			},
	projects: [
		{
			name: 'desktop-chrome',
			testMatch: /.*\.spec\.ts/,
			use: {
				...devices['Desktop Chrome'],
				viewport: { width: 1440, height: 900 },
			},
		},
		{
			name: 'mobile-touch',
			testMatch: /.*\.spec\.ts/,
			use: {
				...devices['Pixel 7'],
				hasTouch: true,
			},
		},
		{
			name: 'pwa-capabilities',
			testMatch: /.*\.spec\.ts/,
			use: {
				...devices['Desktop Chrome'],
				channel: 'chromium',
				serviceWorkers: 'allow',
				permissions: ['geolocation', 'notifications'],
				geolocation: { latitude: -1.292066, longitude: 36.821946 },
			},
		},
	],
});
