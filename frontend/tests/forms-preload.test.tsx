// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { preloadRecordForms } from '../src/forms/FormsHost';

/**
 * Offline after sign-in (E2E "queues a workshop offline"): the record forms' code is loaded while the
 * portal is idle, so New Record opens without a network request even before the service worker has
 * cached the chunks.
 */
describe('record form preload', () => {
	it('loads the workshop and implementation form modules', async () => {
		const results = (await preloadRecordForms()) as Array<PromiseSettledResult<Record<string, unknown>>>;
		expect(results).toHaveLength(2);
		expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
		const [ws, im] = results as Array<PromiseFulfilledResult<Record<string, unknown>>>;
		expect(typeof ws!.value.WorkshopForm).toBe('function');
		expect(typeof im!.value.ImplementationForm).toBe('function');
	});
});
