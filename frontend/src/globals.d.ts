/**
 * Globals provided by the PHP shell (templates/portal-shell.php) and the legacy IIFE modules
 * (assets/js/*.min.js), which load before the React bundle.
 */
import type { LegacyBridge } from './legacy';

declare global {
	const __EEMTS_REACT_BUILD__: 'production' | 'development';

	interface EemtsAuth {
		headers(method?: string): Record<string, string>;
		getToken(): string;
		getCsrf(): string;
		getCacheScope(): string;
	}

	interface EemtsUi {
		escapeHtml(value: unknown): string;
		toast(message: string, tone?: 'success' | 'danger' | 'warning' | 'info'): void;
		renderNationBadge(nation: string, extraClass?: string): string;
		[key: string]: unknown;
	}

	interface Window {
		EEMTS_CONFIG?: {
			version: string;
			restUrl: string;
			nonce: string;
			portalTitle?: string;
			orgName?: string;
			react?: { screens: string[]; available: boolean };
		};
		EEMTS_Auth?: EemtsAuth;
		EEMTS_UI?: EemtsUi;
		EEMTS_Legacy?: LegacyBridge;
		EEMTS_React?: {
			build: string;
			version: string;
			mounted: () => string[];
		};
	}
}

export {};
