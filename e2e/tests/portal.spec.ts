import { expect, test, type Page } from '@playwright/test';

/**
 * The portal's core path in a real browser against real WordPress (audit P2-11): sign in with a PIN,
 * create a workshop, save one while offline and watch the queue sync it, then sign out.
 * Fixture: e2e/setup/setup.php (a Kenya fieldworker, PIN 2468, no 2FA required).
 */
const PORTAL = '/portal/';
const EMAIL = 'e2e.fieldworker@example.org';
const PIN = '2468';

function isoDate(daysAhead: number): string {
	const d = new Date(Date.now() + daysAhead * 86_400_000);
	return d.toISOString().slice(0, 10);
}

async function signIn(page: Page): Promise<void> {
	await page.goto(PORTAL);
	// A signed-out visit starts on the welcome screen (Get Started / Sign In), then the email step.
	const welcomeCta = page.locator('.eemts-welcome-cta');
	const emailField = page.locator('#rx-auth-email');
	await expect(welcomeCta.or(emailField)).toBeVisible();
	if (await welcomeCta.isVisible()) await welcomeCta.click();
	await emailField.fill(EMAIL);
	await page.getByRole('button', { name: 'Continue', exact: true }).click();
	// The PIN field signs in by itself once 4 digits are in; clicking "Sign In with PIN" as well
	// would race that request.
	await page.locator('#rx-auth-pin').fill(PIN);
	await expect(page.locator('#eemts-auth-screen')).toBeHidden();
	await expect(page.getByRole('button', { name: /New Record/ })).toBeVisible();
}

async function fillWorkshop(page: Page, host: string): Promise<void> {
	await page.getByRole('button', { name: /New Record/ }).click();
	await page.getByRole('menuitem', { name: /Add Workshop/ }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();

	const program = dialog.locator('select[id$="-programId"]');
	const firstProgram = await program.locator('option:not([value=""])').first().getAttribute('value');
	await program.selectOption(firstProgram ?? '');
	await dialog.locator('select[id$="-nation"]').selectOption('Kenya');
	await dialog.locator('input[id$="-startDate"]').fill(isoDate(30));
	await dialog.locator('input[id$="-endDate"]').fill(isoDate(32));
	await dialog.locator('input[id$="-host"]').fill(host);
	await dialog.locator('input[id$="-location"]').fill('Nairobi');
	await dialog.locator('input[id$="-churches"]').fill('3');
	await dialog.locator('input[id$="-participants"]').fill('24');
	const language = dialog.locator('select[id$="-language"]');
	const firstLanguage = await language.locator('option:not([value=""])').first().getAttribute('value');
	await language.selectOption(firstLanguage ?? '');
	await dialog.locator('select[id$="-status"]').selectOption('Scheduled');
	await dialog.getByRole('button', { name: 'Save Workshop' }).click();
}

/** Workshops the server holds for this user, read through the portal's own API client. */
async function serverHosts(page: Page): Promise<string[]> {
	return page.evaluate(async () => {
		const legacy = (window as unknown as { EEMTS_Legacy: { apiFetch: (p: string) => Promise<{ workshops?: Array<{ host: string }> }> } }).EEMTS_Legacy;
		const res = await legacy.apiFetch('/data?window=all');
		return (res.workshops || []).map((w) => w.host);
	});
}

test.describe.configure({ mode: 'serial' });
test.skip(!process.env.EEMTS_E2E_URL, 'Requires live WP via EEMTS_E2E_URL');

test('signs in with a PIN and creates a workshop', async ({ page }) => {
	const host = `E2E Online Church ${Date.now()}`;
	await signIn(page);
	await fillWorkshop(page, host);
	await expect(page.getByText(/Workshop saved successfully/)).toBeVisible();
	await expect.poll(() => serverHosts(page)).toContain(host);
});

test('queues a workshop offline and syncs it when the connection returns', async ({ page, context }) => {
	const host = `E2E Offline Church ${Date.now()}`;
	await signIn(page);
	await context.setOffline(true);
	await fillWorkshop(page, host);
	await expect(page.getByText(/Saved offline/)).toBeVisible();
	await context.setOffline(false);
	await page.evaluate(() => window.dispatchEvent(new Event('online')));
	await expect.poll(() => serverHosts(page), { timeout: 30_000 }).toContain(host);
});

test('signs out and the portal asks for sign-in again', async ({ page }) => {
	await signIn(page);
	await page.locator('.eemts-avatar-pill').click();
	await page.getByRole('menuitem', { name: /Logout/ }).click();
	// Signing out revokes the session on the server, then reloads onto the sign-in screen.
	const newRecord = page.getByRole('button', { name: /New Record/ });
	await expect(page.locator('#eemts-auth-screen')).toBeVisible();
	await expect(newRecord).toBeHidden();
	const boot = await page.request.get('/wp-json/eemts/v1/bootstrap');
	expect((await boot.json()).authenticated).toBe(false);
	await page.reload();
	await expect(page.locator('#eemts-auth-screen')).toBeVisible();
	await expect(newRecord).toBeHidden();
});
