/**
 * Browser Web Push subscription lifecycle & API client (v6.12.0 Wave D, Item #1).
 */
import { apiFetch, apiPost } from '../legacy';

export interface VapidStatusResponse {
	success?: boolean;
	available: boolean;
	publicKey: string;
	subscriptionCount: number;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
	const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
	const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
	const raw = atob(base64);
	const output = new Uint8Array(raw.length);
	for (let i = 0; i < raw.length; i += 1) {
		output[i] = raw.charCodeAt(i);
	}
	return output;
}

export function isPushSupported(): boolean {
	return (
		typeof window !== 'undefined' &&
		'serviceWorker' in navigator &&
		'PushManager' in window &&
		'Notification' in window
	);
}

export async function getCurrentSubscription(): Promise<PushSubscription | null> {
	if (!isPushSupported()) return null;
	try {
		const reg = await navigator.serviceWorker.ready;
		return await reg.pushManager.getSubscription();
	} catch {
		return null;
	}
}

export async function fetchVapidStatus(): Promise<VapidStatusResponse> {
	return await apiFetch<VapidStatusResponse>('/push/vapid-public-key');
}

export async function subscribeDevicePush(deviceLabel = 'Web Browser'): Promise<{ success?: boolean; subscriptionCount?: number; error?: string }> {
	if (!isPushSupported()) {
		throw new Error('This browser does not support Web Push notifications.');
	}
	const perm = await Notification.requestPermission();
	if (perm !== 'granted') {
		throw new Error('Notification permission was declined in your browser settings.');
	}
	const status = await fetchVapidStatus();
	if (!status.available || !status.publicKey) {
		throw new Error('Server push keys are unavailable in this PHP environment.');
	}
	const reg = await navigator.serviceWorker.ready;
	const existing = await reg.pushManager.getSubscription();
	const sub =
		existing ??
		(await reg.pushManager.subscribe({
			userVisibleOnly: true,
			applicationServerKey: urlBase64ToUint8Array(status.publicKey) as unknown as BufferSource,
		}));
	const raw = sub.toJSON();
	return await apiPost<{ success?: boolean; subscriptionCount?: number; error?: string }>('/push/subscribe', {
		subscription: raw,
		deviceLabel,
	});
}

export async function unsubscribeDevicePush(): Promise<{ success?: boolean; subscriptionCount?: number }> {
	const sub = await getCurrentSubscription();
	if (!sub) {
		return { success: true, subscriptionCount: 0 };
	}
	const endpoint = sub.endpoint;
	try {
		await sub.unsubscribe();
	} catch {
		// Continue deactivating server-side even if browser sub was already dropped.
	}
	return await apiPost<{ success?: boolean; subscriptionCount?: number }>('/push/unsubscribe', { endpoint });
}

export async function sendTestPush(): Promise<{ sent?: number; failed?: number }> {
	return await apiPost<{ sent?: number; failed?: number }>('/push/test', {});
}
