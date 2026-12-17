import { describe, expect, it, vi } from 'vitest';
import { buildCsvContent, csvSafeCell } from '../src/runtime/store/csvExport';
import { createTelemetryDispatcher } from '../src/runtime/store/telemetry';

describe('runtime/store csvExport', () => {
	it('neutralizes formula-triggering leading characters while preserving normal cells', () => {
		expect(csvSafeCell('=SUM(A1:A2)')).toBe('"\'=SUM(A1:A2)"');
		expect(csvSafeCell('+1-555-0100')).toBe('"\'+1-555-0100"');
		expect(csvSafeCell('-42')).toBe('"\'-42"');
		expect(csvSafeCell('@cmd')).toBe('"\'@cmd"');
		expect(csvSafeCell('\tTabbed')).toBe('"\'\tTabbed"');
		expect(csvSafeCell('Grace "Chapel"')).toBe('"Grace ""Chapel"""');
		expect(csvSafeCell(null)).toBe('""');
	});

	it('serializes CSV headers and rows with formula neutralization', () => {
		const csv = buildCsvContent(
			[
				{ code: 'KEN-WS-1', church: '=HYPERLINK("http://bad")' },
				{ code: 'KEN-WS-2', church: 'Nairobi Central' },
			],
			['code', 'church'],
		);
		expect(csv).toBe('code,church\n"KEN-WS-1","\'=HYPERLINK(""http://bad"")"\n"KEN-WS-2","Nairobi Central"');
	});
});

describe('runtime/store telemetry', () => {
	it('queues events and auto-flushes via fetch once batch threshold (6) is reached', async () => {
		const fetchMock = vi.fn().mockResolvedValue({ ok: true });
		vi.stubGlobal('fetch', fetchMock);
		const dispatcher = createTelemetryDispatcher(
			() => ({ restUrl: '/wp-json/eemts/v1', nonce: 'abc123' }),
			() => ({
				isIOS: false,
				isAndroid: false,
				isMobile: false,
				isTablet: false,
				isStandalone: false,
				browserLabel: 'Chrome',
			}),
		);

		for (let i = 0; i < 5; i++) {
			dispatcher.enqueue('tab_view', `Tab ${i}`);
		}
		expect(dispatcher.pendingCount()).toBe(5);
		expect(fetchMock).not.toHaveBeenCalled();

		dispatcher.enqueue('tab_view', 'Tab 5');
		expect(dispatcher.pendingCount()).toBe(0);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0]?.[0]).toBe('/wp-json/eemts/v1/telemetry/batch');

		vi.unstubAllGlobals();
	});

	it('uses navigator.sendBeacon when flush(true) is called', () => {
		const beaconMock = vi.fn().mockReturnValue(true);
		Object.defineProperty(navigator, 'sendBeacon', { value: beaconMock, configurable: true });
		const dispatcher = createTelemetryDispatcher(
			() => ({ restUrl: '/wp-json/eemts/v1', nonce: 'xyz' }),
			() => ({
				isIOS: false,
				isAndroid: true,
				isMobile: true,
				isTablet: false,
				isStandalone: true,
				browserLabel: 'Chrome',
			}),
		);

		dispatcher.enqueue('session_start', 'Dashboard');
		expect(dispatcher.pendingCount()).toBe(1);
		dispatcher.flush(true);
		expect(dispatcher.pendingCount()).toBe(0);
		expect(beaconMock).toHaveBeenCalledTimes(1);
	});
});
