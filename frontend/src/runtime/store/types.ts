/**
 * Shared TypeScript definitions for the EEMTS portal runtime store (`runtime/state.ts` and `runtime/store/*`).
 */

export interface PortalConfigRef {
	restUrl?: string;
	nonce?: string;
	version?: string;
	[key: string]: unknown;
}

export interface ClientTelemetryMeta {
	sessionId: string;
	deviceType: string;
	osName: string;
	browserName: string;
	accessMode: string;
	networkType: string;
	timezone: string;
	locale: string;
}

export interface TelemetryEventPayload extends ClientTelemetryMeta {
	eventType: string;
	eventTarget: string;
}

export type CsvRow = Record<string, unknown>;

export interface CategoryCopy {
	participant_term: string;
	reached_label: string;
	ongoing_label: string;
	graduated_label: string;
	target_label: string;
	enrolled_label: string;
}

export interface BeforeInstallPromptEventLike extends Event {
	prompt: () => Promise<void>;
	userChoice?: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface NavigatorConnectionLike {
	effectiveType?: string;
}

declare global {
	interface Navigator {
		connection?: NavigatorConnectionLike;
		mozConnection?: NavigatorConnectionLike;
		webkitConnection?: NavigatorConnectionLike;
		standalone?: boolean;
	}

	interface Error {
		status?: number;
		code?: string;
		securityAlert?: boolean;
	}

	interface EemtsAuth {
		absorb?(data: Record<string, unknown>): void;
		clear?(): void;
	}

	interface EemtsUi {
		haptic?(kind?: string): void;
	}

	interface EemtsI18n {
		translateDomTree?(root: HTMLElement): void;
		init?(locales?: unknown, translations?: unknown, opts?: Record<string, unknown>): void;
	}

	interface EemtsOffline {
		enqueue?(endpoint: string, payload?: any): Promise<any>;
		flushQueue?(sender: (endpoint: string, payload: unknown) => Promise<void>): Promise<void>;
		clearReadCache?(): void;
	}

	interface Window {
		__eemtsMobileSheetsBound?: boolean;
		__eemtsBeforeInstallBound?: boolean;
		__eemtsTopbarResizeBound?: boolean;
		__eemtsOsThemeBound?: boolean;
		__eemtsTelemetryLifecycleBound?: boolean;
		EEMTS_registerModuleVersion?: (name: string, version: string) => void;
		EEMTS_IdentityWall?: {
			init?: (intervalMs?: number, opts?: { advanceSlide?: boolean }) => void;
			getAllTexts?: () => string[];
			renderSlide?: () => void;
		};
		lucide?: {
			createIcons?: () => void;
		};
		EEMTS_Analytics?: Record<string, any>;
		EEMTS_CalendarHub?: Record<string, any>;
		EEMTS_Drilldown?: Record<string, any>;
		EEMTS_StoryCoach?: Record<string, any>;
		EEMTS_isRecordPinned?: (code: string) => boolean;
		EEMTS_togglePinnedRecord?: (code: string) => Promise<boolean>;
		EEMTS_OpenRecordDrawer?: (type: string, code: string, opts?: Record<string, any>) => void;
		[key: `__eemts${string}`]: any;
	}
}
