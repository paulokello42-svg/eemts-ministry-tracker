import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPushSupported, subscribeDevicePush, unsubscribeDevicePush, urlBase64ToUint8Array } from '../src/runtime/push';
import { makeLegacy } from './fakeLegacy';

afterEach(() => {
	vi.restoreAllMocks();
	delete (window as { EEMTS_Legacy?: unknown }).EEMTS_Legacy;
});

describe('Web Push Runtime (Item #1)', () => {
	it('decodes base64url VAPID public keys to Uint8Array cleanly', () => {
		const raw = urlBase64ToUint8Array('SGVsbG8td29ybGRf');
		expect(raw).toBeInstanceOf(Uint8Array);
		expect(Array.from(raw)).toEqual([72, 101, 108, 108, 111, 45, 119, 111, 114, 108, 100, 95]);
	});

	it('subscribes and unsubscribes via PushManager and legacy apiFetch', async () => {
		const apiFetchMock = vi.fn(async (path: string) => {
			if (path === '/push/vapid-public-key') {
				return { success: true, available: true, publicKey: 'BAES_fake_key_1234', subscriptionCount: 0 };
			}
			if (path === '/push/subscribe') {
				return { success: true, subscriptionCount: 1 };
			}
			if (path === '/push/unsubscribe') {
				return { success: true, subscriptionCount: 0 };
			}
			return {};
		});

		const legacy = makeLegacy();
		legacy.bridge.apiFetch = apiFetchMock as unknown as typeof legacy.bridge.apiFetch;
		window.EEMTS_Legacy = legacy.bridge;

		const unsubscribeMock = vi.fn(async () => true);
		const mockSub = {
			endpoint: 'https://fcm.googleapis.com/fcm/send/sub-abc',
			toJSON: () => ({
				endpoint: 'https://fcm.googleapis.com/fcm/send/sub-abc',
				keys: { p256dh: 'p256-key', auth: 'auth-key' },
			}),
			unsubscribe: unsubscribeMock,
		};

		const pushManager = {
			getSubscription: vi
				.fn()
				.mockResolvedValueOnce(null)
				.mockResolvedValueOnce(mockSub),
			subscribe: vi.fn(async () => mockSub),
		};

		Object.defineProperty(window, 'PushManager', { value: function PushManager() {}, configurable: true });
		Object.defineProperty(window, 'Notification', {
			value: { requestPermission: vi.fn(async () => 'granted') },
			configurable: true,
		});
		Object.defineProperty(navigator, 'serviceWorker', {
			value: { ready: Promise.resolve({ pushManager }) },
			configurable: true,
		});

		expect(isPushSupported()).toBe(true);

		const subRes = await subscribeDevicePush('Pixel Test');
		expect(subRes.success).toBe(true);
		expect(subRes.subscriptionCount).toBe(1);
		expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
		expect(apiFetchMock).toHaveBeenCalledWith('/push/subscribe', expect.objectContaining({ method: 'POST' }));

		const unsubRes = await unsubscribeDevicePush();
		expect(unsubRes.success).toBe(true);
		expect(unsubscribeMock).toHaveBeenCalledTimes(1);
		expect(apiFetchMock).toHaveBeenCalledWith('/push/unsubscribe', expect.objectContaining({ method: 'POST' }));
	});
});
