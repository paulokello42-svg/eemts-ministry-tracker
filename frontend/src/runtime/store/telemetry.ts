/**
 * Client telemetry metadata builder and batched beacon dispatcher.
 */
import type { ClientTelemetryMeta, PortalConfigRef, TelemetryEventPayload } from './types';

export interface DeviceBrowserInfo {
	isIOS: boolean;
	isAndroid: boolean;
	isMobile: boolean;
	isTablet: boolean;
	isStandalone: boolean;
	browserLabel: string;
}

export function buildClientTelemetryMeta(info: DeviceBrowserInfo): ClientTelemetryMeta {
	const ua = navigator.userAgent || '';
	let osName = 'Other';
	if (info.isIOS) osName = 'iOS / iPadOS';
	else if (info.isAndroid) osName = 'Android';
	else if (/Windows/i.test(ua)) osName = 'Windows';
	else if (/Mac/i.test(ua)) osName = 'macOS';
	else if (/Linux/i.test(ua)) osName = 'Linux';

	const deviceType = info.isMobile ? 'Mobile' : info.isTablet ? 'Tablet' : 'Desktop';
	const accessMode =
		info.isStandalone || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches)
			? 'Installed PWA'
			: 'Web Browser';
	const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
	const netType = !navigator.onLine ? 'Offline' : conn?.effectiveType ? String(conn.effectiveType).toUpperCase() : 'Online';

	let tz = '';
	try {
		tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
	} catch {
		tz = '';
	}

	let sid = '';
	try {
		sid = sessionStorage.getItem('eemts_tel_sid') || '';
		if (!sid) {
			sid = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
			sessionStorage.setItem('eemts_tel_sid', sid);
		}
	} catch {
		sid = '';
	}

	return {
		sessionId: sid,
		deviceType,
		osName,
		browserName: info.browserLabel || 'Browser',
		accessMode,
		networkType: netType,
		timezone: tz,
		locale: window.EEMTS_I18N?.getLocale ? window.EEMTS_I18N.getLocale() : 'en-GB',
	};
}

export interface TelemetryDispatcher {
	enqueue: (eventType: string, eventTarget: string) => void;
	flush: (useBeacon?: boolean) => void;
	pendingCount: () => number;
}

export function createTelemetryDispatcher(
	getConfig: () => PortalConfigRef,
	getDeviceInfo: () => DeviceBrowserInfo,
): TelemetryDispatcher {
	const queue: TelemetryEventPayload[] = [];
	let flushTimer: ReturnType<typeof setTimeout> | null = null;

	function flush(useBeacon = false): void {
		if (!queue.length) return;
		const cfg = getConfig();
		const batch = queue.splice(0, 25);
		const restBase = cfg.restUrl || '';
		const url = `${restBase}/telemetry/batch`;
		const bodyStr = JSON.stringify({ events: batch });

		if (useBeacon && typeof navigator.sendBeacon === 'function') {
			try {
				const blob = new Blob([bodyStr], { type: 'application/json' });
				if (navigator.sendBeacon(url, blob)) {
					return;
				}
			} catch {
				// Fall back to keepalive fetch when beacon throws.
			}
		}

		fetch(url, {
			method: 'POST',
			credentials: 'same-origin',
			keepalive: true,
			headers: {
				'Content-Type': 'application/json',
				'X-WP-Nonce': cfg.nonce || '',
			},
			body: bodyStr,
		}).catch(() => {});
	}

	function enqueue(eventType: string, eventTarget: string): void {
		try {
			const meta = buildClientTelemetryMeta(getDeviceInfo());
			queue.push({
				...meta,
				eventType: eventType || 'tab_view',
				eventTarget: eventTarget || 'Dashboard',
			});
			if (queue.length >= 6) {
				flush(false);
				return;
			}
			if (!flushTimer) {
				flushTimer = setTimeout(() => {
					flushTimer = null;
					flush(false);
				}, 20000);
			}
		} catch {
			// Telemetry failures never affect user workflows.
		}
	}

	return {
		enqueue,
		flush,
		pendingCount: () => queue.length,
	};
}
