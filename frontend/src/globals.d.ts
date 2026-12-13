/**
 * Globals provided by the PHP shell (templates/portal-shell.php) and the legacy IIFE modules
 * (assets/js/*.min.js), which load before the React bundle.
 */
import type { GovernanceHub } from './governance';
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
		/** ISO 3166-1 alpha-2 code for a nation name, or '' when unknown. */
		getNationIso2(nation: string): string;
		/** The legacy Bootstrap confirm modal; resolves true when confirmed. */
		confirmDialog(title: string, message: string, confirmLabel?: string, isDanger?: boolean): Promise<boolean>;
		/** Data-saver mode: defer story photos and videos until tapped. */
		isLowDataMode?(): boolean;
		[key: string]: unknown;
	}

	interface EemtsI18n {
		/** Translates dynamic text for the active locale (returns the input in en-US). */
		d(text: string): string;
		getLocale?(): string;
		[key: string]: unknown;
	}

	/** The subset of Chart.js 4 (loaded from the CDN by portal-shell.php) the Analytics screen uses. */
	interface EemtsChartInstance {
		destroy(): void;
	}
	interface EemtsChartConstructor {
		new (canvas: HTMLCanvasElement, config: Record<string, unknown>): EemtsChartInstance;
		defaults: { font: { family: string }; color: string };
	}

	interface Window {
		Chart?: EemtsChartConstructor;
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
		EEMTS_I18N?: EemtsI18n;
		EEMTS_Legacy?: LegacyBridge;
		EEMTS_GovernanceHub?: GovernanceHub;
		EEMTS_React?: {
			build: string;
			version: string;
			mounted: () => string[];
		};
	}
}

export {};
