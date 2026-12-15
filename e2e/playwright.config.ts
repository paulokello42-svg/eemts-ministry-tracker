import { defineConfig, devices } from '@playwright/test';

/**
 * Browser end-to-end tests (6.9.6, audit P2-11) against a real WordPress from wp-env:
 *   npx wp-env start
 *   npx wp-env run cli wp rewrite structure '/%postname%/' --hard
 *   npx wp-env run cli wp eval-file wp-content/e2e/setup/setup.php
 *   npm run e2e
 * EEMTS_E2E_URL overrides the site (default http://localhost:8888).
 */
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
		baseURL: process.env.EEMTS_E2E_URL || 'http://localhost:8888',
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure',
		serviceWorkers: 'block',
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
