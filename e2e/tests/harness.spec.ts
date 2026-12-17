import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

test.skip(Boolean(process.env.EEMTS_E2E_URL), 'Zero-Docker harness suite skipped when EEMTS_E2E_URL targets live WordPress');

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-results/qa-screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

interface GuardHandles {
	assertClean: () => void;
}

async function attachErrorGuards(page: Page): Promise<GuardHandles> {
	const consoleErrors: string[] = [];
	const pageErrors: string[] = [];
	const failedResponses: string[] = [];

	page.on('console', (msg) => {
		if (msg.type() === 'error') {
			consoleErrors.push(msg.text());
		}
	});
	page.on('pageerror', (err) => {
		pageErrors.push(err instanceof Error ? err.message : String(err));
	});
	page.on('response', (resp) => {
		if (resp.status() >= 400) {
			failedResponses.push(`${resp.status()} ${resp.url()}`);
		}
	});

	// Keep tests deterministic and offline-capable without failing external flag CDN lookups.
	await page.route(/^https:\/\/(flagcdn\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//, async (route) => {
		const url = route.request().url();
		if (url.endsWith('.svg')) {
			await route.fulfill({
				status: 200,
				contentType: 'image/svg+xml',
				body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="#003595"/></svg>',
			});
			return;
		}
		await route.fulfill({ status: 200, contentType: 'text/plain', body: '' });
	});

	return {
		assertClean: () => {
			expect(consoleErrors, `Unexpected console.error: ${consoleErrors.join(' | ')}`).toEqual([]);
			expect(pageErrors, `Unexpected pageerror: ${pageErrors.join(' | ')}`).toEqual([]);
			expect(failedResponses, `Unexpected >=400 HTTP responses: ${failedResponses.join(' | ')}`).toEqual([]);
		},
	};
}

async function waitForPortalReady(page: Page): Promise<void> {
	await expect(page.locator('#eemts-top-navbar')).toBeVisible();
	await expect(page.locator('#eemts-workspace')).toBeVisible();
	await expect(page.locator('.eemts-greeting-title')).toBeVisible();
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
	const dims = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		innerWidth: window.innerWidth,
	}));
	expect(dims.scrollWidth).toBeLessThanOrEqual(dims.innerWidth);
}

async function rectsOverlap(a: Locator, b: Locator): Promise<boolean> {
	const boxA = await a.boundingBox();
	const boxB = await b.boundingBox();
	if (!boxA || !boxB) return false;
	return !(
		boxA.x + boxA.width <= boxB.x + 1 ||
		boxB.x + boxB.width <= boxA.x + 1 ||
		boxA.y + boxA.height <= boxB.y + 1 ||
		boxB.y + boxB.height <= boxA.y + 1
	);
}

test.describe('desktop-chrome (1440x900)', () => {
	test.beforeEach(({}, testInfo) => {
		test.skip(testInfo.project.name !== 'desktop-chrome', 'Desktop Chrome project only');
	});

	test('GIS map renders Natural Earth polygons, selects highest-impact nation, drills to Kenya Admin-1, and captures Light/Dark screenshots', async ({ page }) => {
		const guard = await attachErrorGuards(page);
		await page.goto('/');
		await waitForPortalReady(page);
		await expectNoHorizontalOverflow(page);

		const mapCard = page.locator('.eemts-gis-card').first();
		await mapCard.scrollIntoViewIfNeeded();

		const countryPolygons = mapCard.locator('path.eemts-gis-country');
		await expect(countryPolygons.first()).toBeVisible();
		expect(await countryPolygons.count()).toBeGreaterThan(50);

		// Highest-impact nation (Kenya, 1,250 XP) is selected by default, never Afghanistan — 0 XP.
		const inspector = mapCard.locator('.eemts-profile-card').first();
		await expect(inspector).toContainText('Kenya');
		await expect(inspector).toContainText('1,250');
		await expect(inspector).not.toContainText('Afghanistan');

		// No Unreached grey fallback clutter dots or colliding ISO-2 <text> labels on world map.
		const mapSvg = mapCard.locator('svg.eemts-gis-svg').first();
		expect(await mapSvg.locator('text').filter({ hasText: /^[A-Z]{2}$/ }).count()).toBe(0);
		expect(await mapSvg.locator('circle[fill="var(--ee-gray)"]').count()).toBe(0);

		await mapCard.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-map-light.png') });

		// Toggle Dark Mode and capture dark screenshot before drilling down.
		await page.getByRole('button', { name: 'Toggle Dark Mode' }).click();
		await expect(page.locator('html')).toHaveAttribute('data-eemts-theme', 'dark');
		await mapCard.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-map-dark.png') });

		// Switch back to Light Mode and drill down into Kenya -> real Admin-1 KE.topo.json polygons.
		await page.getByRole('button', { name: 'Toggle Dark Mode' }).click();
		await expect(page.locator('html')).not.toHaveAttribute('data-eemts-theme', 'dark');

		const kenyaPoly = mapSvg.locator('path.eemts-gis-country[aria-label^="Kenya:"]');
		const kBox = await kenyaPoly.boundingBox();
		expect(kBox).not.toBeNull();
		await kenyaPoly.click({ position: { x: (kBox?.width ?? 20) * 0.78, y: (kBox?.height ?? 20) * 0.25 } });
		await expect(inspector).toContainText('Kenya');
		await mapCard.getByRole('button', { name: /Focus Nation Scope/i }).click();

		const admin1Polygons = mapSvg.locator('path.eemts-gis-region');
		await expect.poll(async () => admin1Polygons.count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(8);
		await expect(admin1Polygons.first()).toBeVisible();
		await expectNoHorizontalOverflow(page);

		guard.assertClean();
	});

	test('Workshops custom field column, CSV export, Background Export, and Admin Background Jobs', async ({ page }) => {
		const guard = await attachErrorGuards(page);
		await page.goto('/');
		await waitForPortalReady(page);

		await page.getByRole('tab', { name: /Workshops/i }).click();
		const wsPane = page.locator('#pane-workshops');
		await expect(wsPane).toBeVisible();

		// Custom fields configured with showInTable: true appear as table headers & cell values.
		await expect(wsPane.locator('th', { hasText: 'Partner Church' })).toBeVisible();
		await expect(wsPane.locator('th', { hasText: 'District Lead' })).toBeVisible();
		await expect(wsPane.getByText('East Africa Baptist Network')).toBeVisible();
		await expect(wsPane.getByText('Rev. Samuel Kariuki')).toBeVisible();

		// Synchronous Export CSV triggers download cleanly.
		const syncDownload = page.waitForEvent('download');
		await wsPane.getByRole('button', { name: 'Export CSV', exact: true }).click();
		const syncFile = await syncDownload;
		expect(syncFile.suggestedFilename()).toContain('.csv');

		// Background Export enqueues -> completes -> shows Download CSV button.
		await wsPane.getByRole('button', { name: /Export All \(Background\)/i }).click();
		const downloadCsvBtn = wsPane.getByRole('button', { name: 'Download CSV', exact: true });
		await expect(downloadCsvBtn).toBeVisible({ timeout: 15_000 });

		const bgDownload = page.waitForEvent('download');
		await downloadCsvBtn.click();
		const bgFile = await bgDownload;
		expect(bgFile.suggestedFilename()).toContain('.csv');

		// AdminScreen Background Jobs panel renders jobs + Rebuild Rollups.
		await page.getByRole('tab', { name: 'Admin', exact: true }).click();
		const adminPane = page.locator('#pane-admin');
		const jobsCard = adminPane.locator('.eemts-card', { has: page.getByRole('heading', { name: 'Background Jobs' }) });
		await expect(jobsCard).toBeVisible();
		const rebuildBtn = jobsCard.getByRole('button', { name: /Rebuild Rollups/i });
		await expect(rebuildBtn).toBeVisible();
		await rebuildBtn.click();
		await expect(page.getByText('Rollup rebuild queued.')).toBeVisible();
		await expect(jobsCard.locator('tbody tr').first()).toContainText('Rebuild Rollups');

		guard.assertClean();
	});

	test('National Comms author gets New Field Story in GreetingFilterBar, StoriesScreen has no standalone + New Story button, and CoverStory renders photo', async ({ page }) => {
		const guard = await attachErrorGuards(page);
		await page.goto('/?persona=comms');
		await waitForPortalReady(page);

		// National Comms (isNationalComms: true, canEnterRecords: false) still gets + New Record -> New Field Story.
		const newRecordBtn = page.getByRole('button', { name: /New Record/i });
		await expect(newRecordBtn).toBeVisible();
		await newRecordBtn.click();
		await expect(page.getByRole('menuitem', { name: /New Field Story/i })).toBeVisible();
		await expect(page.getByRole('menuitem', { name: /Add Workshop/i })).toHaveCount(0);
		await page.keyboard.press('Escape');

		// StoriesScreen has NO standalone "+ New Story" button in header; CoverStory renders real <img>.
		await page.getByRole('tab', { name: 'Stories', exact: true }).click();
		const storiesPane = page.locator('#pane-stories');
		await expect(storiesPane.locator('.eemts-mag-masthead')).toBeVisible();
		await expect(storiesPane.getByRole('button', { name: /\+?\s*New Story/i })).toHaveCount(0);

		const cover = storiesPane.locator('.eemts-mag-cover');
		await expect(cover).toBeVisible();
		const coverImg = cover.locator('img').first();
		await expect(coverImg).toBeVisible();
		await expect.poll(async () => coverImg.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0)).toBe(true);

		await storiesPane.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-stories-light.png') });

		guard.assertClean();
	});
});

test.describe('mobile-touch (Pixel 7 & 360x800)', () => {
	test.beforeEach(({}, testInfo) => {
		test.skip(testInfo.project.name !== 'mobile-touch', 'Mobile Touch project only');
	});

	test('2-row GIS mobile HUD, zero horizontal overflow, Light & Dark screenshots at 390x844', async ({ page }) => {
		const guard = await attachErrorGuards(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/');
		await waitForPortalReady(page);
		await expectNoHorizontalOverflow(page);

		const mapCard = page.locator('.eemts-gis-card').first();
		await mapCard.scrollIntoViewIfNeeded();
		await expect(mapCard.locator('path.eemts-gis-country').first()).toBeVisible();

		const headerRow = mapCard.locator('.eemts-gis-header-row');
		const toolbarRow = mapCard.locator('.eemts-gis-toolbar-row');
		const filterStrip = mapCard.locator('.eemts-gis-filter-strip');
		const layersTrigger = mapCard.locator('.eemts-gis-layers-trigger');
		const zoomOverlay = mapCard.locator('.eemts-gis-zoom-overlay');

		await expect(headerRow).toBeVisible();
		await expect(toolbarRow).toBeVisible();
		await expect(filterStrip).toBeVisible();
		await expect(layersTrigger).toBeVisible();
		await expect(zoomOverlay).toBeVisible();

		// Ensure 2-row HUD rows and controls do not overlap each other.
		expect(await rectsOverlap(headerRow, toolbarRow)).toBe(false);
		expect(await rectsOverlap(filterStrip, layersTrigger)).toBe(false);
		expect(await rectsOverlap(toolbarRow, zoomOverlay)).toBe(false);

		await mapCard.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-map-light.png') });

		// Verify Layers popover opens cleanly without clipping.
		await layersTrigger.click();
		const layersMenu = mapCard.locator('.eemts-gis-layers-menu.is-open');
		await expect(layersMenu).toBeVisible();
		const menuBox = await layersMenu.boundingBox();
		expect(menuBox).not.toBeNull();
		if (menuBox) {
			expect(menuBox.x).toBeGreaterThanOrEqual(0);
			expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(390);
		}
		await layersTrigger.click();

		// Dark mode mobile capture.
		await page.getByRole('button', { name: 'Toggle Dark Mode' }).click();
		await expect(page.locator('html')).toHaveAttribute('data-eemts-theme', 'dark');
		await mapCard.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-map-dark.png') });
		await expectNoHorizontalOverflow(page);

		guard.assertClean();
	});

	test('New Field Story via mobile + New bottom sheet at 360x800 has zero clipping and pre-fills Kenya', async ({ browser }) => {
		const ctx360 = await browser.newContext({
			viewport: { width: 360, height: 800 },
			hasTouch: true,
		});
		const page = await ctx360.newPage();
		try {
			const guard = await attachErrorGuards(page);
			await page.goto('/?persona=comms');
			await waitForPortalReady(page);
			expect(await page.evaluate(() => window.innerWidth)).toBe(360);
			await expectNoHorizontalOverflow(page);

			// Open mobile "+" bottom sheet (MobileQuickSheet) and pick "New Field Story".
			const quickBtn = page.locator('#eemts-mobile-bottom-nav [data-eemts-react-root] .eemts-mbn-quick');
			await expect(quickBtn).toBeVisible();
			await quickBtn.click();

			const storyAction = page.getByRole('button', { name: /New Field Story/i });
			await expect(storyAction).toBeVisible();
			await storyAction.click();

			const dialog = page.getByRole('dialog');
			await expect(dialog).toBeVisible();

			// Verify Nation is pre-filled with Kenya.
			const nationSelect = dialog.getByLabel('Nation');
			await expect(nationSelect).toContainText('Kenya');

			// Verify every fieldset, SelectField, select, input, and textarea fits within 360px viewport width.
			const clipped = await page.evaluate(() => {
				const vw = window.innerWidth;
				const issues: string[] = [];
				const els = document.querySelectorAll('[role="dialog"] fieldset, [role="dialog"] .eemts-ui-select-trigger, [role="dialog"] select, [role="dialog"] input, [role="dialog"] textarea');
				els.forEach((el) => {
					const style = window.getComputedStyle(el);
					if (style.display === 'none' || style.visibility === 'hidden') return;
					const rect = el.getBoundingClientRect();
					if (rect.width === 0 || rect.height === 0) return;
					if (rect.right > vw + 0.5 || rect.left < -0.5) {
						issues.push(`${el.tagName}#${el.id || el.className}: left=${rect.left.toFixed(1)} right=${rect.right.toFixed(1)} vw=${vw}`);
					}
				});
				return issues;
			});
			expect(clipped, `Clipped form controls at 360x800: ${clipped.join('; ')}`).toEqual([]);
			await expectNoHorizontalOverflow(page);

			await dialog.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-story-form.png') });

			guard.assertClean();
		} finally {
			await ctx360.close();
		}
	});
});

test.describe('pwa-capabilities (SW, Geolocation, Permissions-Policy, Push)', () => {
	test.beforeEach(({}, testInfo) => {
		test.skip(testInfo.project.name !== 'pwa-capabilities', 'PWA Capabilities project only');
	});

	test('verifies Permissions-Policy header, WorkshopForm GPS capture, SW EEMTS_GEO_CACHE, and push notification', async ({ page, context }) => {
		const guard = await attachErrorGuards(page);

		const docRespPromise = page.waitForResponse((r) => r.url().startsWith('http://127.0.0.1:4173/') && r.request().resourceType() === 'document');
		await page.goto('/');
		const docResp = await docRespPromise;
		const permPolicy = docResp.headers()['permissions-policy'] || '';
		expect(permPolicy).toContain('geolocation=(self)');

		await waitForPortalReady(page);

		// Wait for Service Worker registration & activation.
		const swActivated = await page.evaluate(async () => {
			if (!('serviceWorker' in navigator)) return false;
			const reg = await navigator.serviceWorker.ready;
			return reg.active?.state === 'activated';
		});
		expect(swActivated).toBe(true);

		// Reload so the activated SW controls the page and caches world-countries-110m.topo.json into EEMTS_GEO_CACHE.
		await page.reload();
		await waitForPortalReady(page);
		await expect(page.locator('path.eemts-gis-country').first()).toBeVisible();

		await expect
			.poll(async () =>
				page.evaluate(async () => {
					const keys = await caches.keys();
					if (!keys.includes('EEMTS_GEO_CACHE')) return false;
					const cache = await caches.open('EEMTS_GEO_CACHE');
					const cachedReqs = await cache.keys();
					return cachedReqs.some((r) => r.url.includes('world-countries-110m.topo.json'));
				}),
			)
			.toBe(true);

		// Open WorkshopForm and capture geolocation (-1.292066, 36.821946).
		await page.getByRole('button', { name: /New Record/i }).click();
		await page.getByRole('menuitem', { name: /Add Workshop/i }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toBeVisible();

		await dialog.getByRole('button', { name: /Use Current GPS/i }).click();
		await expect(dialog.locator('input[id$="-latitude"]')).toHaveValue('-1.292066');
		await expect(dialog.locator('input[id$="-longitude"]')).toHaveValue('36.821946');
		await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();

		// Trigger /push/test endpoint and dispatch a real SW push event -> verify getNotifications().
		const testPushRes = await page.evaluate(async () => {
			const legacy = (window as unknown as { EEMTS_Legacy: { apiFetch: (p: string, o?: RequestInit) => Promise<{ sent?: number }> } }).EEMTS_Legacy;
			return legacy.apiFetch('/push/test', { method: 'POST', body: '{}' });
		});
		expect(testPushRes.sent).toBe(1);

		const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
		await sw.evaluate(async () => {
			const g = self as unknown as EventTarget & {
				PushEvent: new (type: string, init?: { data?: string }) => Event;
			};
			const evt = new g.PushEvent('push', {
				data: JSON.stringify({
					title: 'EEMTS Test Push',
					body: 'Kenya workshop report synced.',
					tag: 'eemts-e2e-push',
				}),
			});
			g.dispatchEvent(evt);
		});

		await expect
			.poll(async () =>
				page.evaluate(async () => {
					const reg = await navigator.serviceWorker.ready;
					const list = await reg.getNotifications({ tag: 'eemts-e2e-push' });
					return list.map((n) => ({ title: n.title, body: n.body }));
				}),
			)
			.toEqual([{ title: 'EEMTS Test Push', body: 'Kenya workshop report synced.' }]);

		guard.assertClean();
	});
});
