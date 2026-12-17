/**
 * Globals provided by the PHP shell (templates/portal-shell.php) and the legacy IIFE modules
 * (assets/js/*.min.js), which load before the React bundle.
 */
import type { GovernanceHub, GovernanceScope, TeamMemberRecord, UpcomingEvent } from './governance';
import type { DrilldownSpec, LegacyBridge, RecordType } from './legacy';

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
		toast(
			message: string,
			tone?: 'primary' | 'success' | 'danger' | 'warning' | 'info',
			durationMs?: number,
			opts?: { dedupeKey?: string; actionLabel?: string; busyLabel?: string; onAction?: () => void; title?: string; autohide?: boolean } | null,
		): void;
		renderNationBadge(nation: string, extraClass?: string): string;
		/** ISO 3166-1 alpha-2 code for a nation name, or '' when unknown. */
		getNationIso2(nation: string): string;
		nationWithFlag?(nation: string): string;
		shareContent?(payload: { title: string; text: string; url: string }): void;
		/** The legacy Bootstrap confirm modal; resolves true when confirmed. */
		confirmDialog(title: string, message: string, confirmLabel?: string, isDanger?: boolean): Promise<boolean>;
		/** Data-saver mode: defer story photos and videos until tapped. */
		isLowDataMode?(): boolean;
		/** Resizes an image (other files pass through) and base64-encodes it for the story upload payload. */
		compressImageFile?(file: File, maxDim?: number, quality?: number): Promise<EemtsEncodedFile>;
		/** The material-language groups ({ group: [languages] }). */
		getLanguageCatalog?(): Record<string, string[]>;
		getWorldNations?(): Array<{ name: string; dial: string; iso2: string; flag?: string }>;
		flagEmojiPrefix?(flag?: string): string;
		renderQrCodeSvg?(uri: string, size?: number): string;
		[key: string]: unknown;
	}

	/** One file as compressImageFile() encodes it (sent in a story bundle's `files`). */
	interface EemtsEncodedFile {
		size?: number;
		is_cover?: boolean;
		[key: string]: unknown;
	}

	interface EemtsStoryArchetype {
		key: string;
		title: string;
		short?: string;
		icon?: string;
		photoTip?: string;
		isMultiplication?: boolean;
		dryExample?: string;
		vividExample?: string;
		beats: Array<{ key: string; label: string; placeholder: string }>;
	}

	/** window.EEMTS_Stories (assets/js/stories.js): Story Studio archetypes and helpers. */
	interface EemtsStories {
		getArchetypes(recordType: string): EemtsStoryArchetype[];
		findArchetype(recordType: string, key: string): EemtsStoryArchetype;
		getSubjectRoles(category: string, recordType: string): Array<{ key: string; label: string }>;
		evaluateVitality(input: { caption: string; quote: string; beats: Record<string, unknown>; isMult: boolean; minWords: number }): {
			hasHuman: boolean;
			hasArc: boolean;
			hasDetail: boolean;
			hasVoice: boolean;
		};
		/** Appends speech to target.value, then dispatches an input event on it. */
		startVoiceDictation(target: { value: string; dispatchEvent(event: Event): boolean }, button?: HTMLElement | null): void;
		[key: string]: unknown;
	}

	/** What a record form reports after a save (modals.js onSaved). */
	interface EemtsSavedMeta {
		type: 'workshop' | 'implementation' | string;
		status: string;
		code: string;
		programId: number;
	}

	/** window.EEMTS_Modals (assets/js/modals.js). */
	interface EemtsModals {
		/** Runs the portal's after-save step: refresh, then the story builder prompt when due. */
		notifySaved?(meta: EemtsSavedMeta): Promise<void>;
		openWorkshopModal?(row: Record<string, unknown> | null, defaultProgramId?: number | string | null, defaultNation?: string, opts?: Record<string, unknown>): void;
		openImplementationModal?(row: Record<string, unknown> | null, defaultProgramId?: number | string | null, defaultNation?: string, opts?: Record<string, unknown>): void;
		openRestockModal?(defaultProgramId?: number | string, defaultNation?: string): void;
		openAddBooksModal?(defaultProgramId?: number | string, defaultNation?: string): void;
		openHfkGuidanceModal?(row: Record<string, unknown>): void;
		[key: string]: unknown;
	}

	/** Record forms the React bundle serves; each returns true when it handled the request. */
	interface EemtsReactForms {
		/** opts.startDate: prefilled YYYY-MM-DD from the Calendar day modal. */
		openWorkshop(row: Record<string, unknown> | null, defaultProgramId?: number | string, defaultNation?: string, opts?: { startDate?: string }): boolean;
		/** opts.forceStatus: 'Graduated' from the table's Graduate button; opts.startDate from Calendar. */
		openImplementation(row: Record<string, unknown> | null, defaultProgramId?: number | string, defaultNation?: string, opts?: { forceStatus?: string; startDate?: string }): boolean;
		/** Request Hope for Kids Material Restock (openRestockModal). */
		openRestock(defaultProgramId?: number | string, defaultNation?: string): boolean;
		/** Add Books to Nation Inventory (openAddBooksModal). */
		openAddBooks(defaultProgramId?: number | string, defaultNation?: string): boolean;
		/** Continental HFK decision & next-steps guidance for one restock request row (openHfkGuidanceModal). */
		openHfkGuidance(row: Record<string, unknown>): boolean;
		/** New or edited standalone field story not tied to a training event (Item #3). */
		openStandaloneStory?(req?: { nation?: string; programId?: number | string; editCode?: string; initial?: Record<string, unknown> }): boolean;
	}

	interface EemtsI18n {
		/** Translates dynamic text for the active locale (returns the input in en-US). */
		d(text: string): string;
		getLocale?(): string;
		[key: string]: unknown;
	}

	/** The subset of Chart.js 4 (loaded from the CDN by portal-shell.php) the Analytics screen uses. */
	interface EemtsChartInstance {
		data: { labels?: unknown[]; datasets: Array<Record<string, unknown>> };
		options: Record<string, unknown>;
		/** 'none' skips the animation (reduced motion). */
		update(mode?: string): void;
		destroy(): void;
	}
	interface EemtsChartConstructor {
		new (canvas: HTMLCanvasElement, config: Record<string, unknown>): EemtsChartInstance;
		defaults: { font: { family: string }; color: string };
	}

	interface EemtsOfflineItem {
		id: number;
		endpoint: string;
		payload?: Record<string, unknown>;
		queuedAt?: number;
		refused?: boolean;
		refusedAt?: number;
		refusedStatus?: number;
		refusedMessage?: string;
	}

	interface EemtsOffline {
		getRefused(): Promise<EemtsOfflineItem[]>;
		retryRefused(id: number): Promise<{ synced?: number; refused?: number; failed?: number; offline?: boolean } | null>;
		discardRefused(id: number): Promise<void>;
		describeItem(item: EemtsOfflineItem): { label: string; details: string };
		saveStoryDraft?(draftKey: string, payload: unknown): Promise<void>;
		loadStoryDraft?(draftKey: string): Promise<Record<string, unknown> | null>;
		clearStoryDraft?(draftKey: string): Promise<void>;
		flushQueue?(
			postFn?: (endpoint: string, payload: unknown) => Promise<unknown>,
			onSynced?: () => void,
		): Promise<{ synced?: number; refused?: number; failed?: number; pausedForAuth?: boolean; offline?: boolean }>;
		openReview?(): Promise<void>;
		renderStatus?(): Promise<void>;
		[key: string]: unknown;
	}

	interface EemtsInstallGuideSpec {
		deviceLabel: string;
		browserLabel: string;
		stepsHtml: string;
		hasNativePrompt: boolean;
		needsCopy: boolean;
		onTriggerNative?: () => void;
	}

	/** 6.11: one story in the reader (#story/{type}/{code}/{storyId}). */
	interface EemtsStoryReaderSpec {
		type: RecordType | 'standalone';
		code: string;
		/** The story to show; the record's first story when missing. */
		storyId?: number;
		fetchFn?: (type: RecordType | 'standalone', code: string) => Promise<{ stories?: Array<Record<string, unknown>>; parent?: Record<string, unknown> }>;
	}

	interface EemtsStoryManagerSpec {
		type: RecordType;
		code: string;
		fetchFn?: (type: RecordType, code: string) => Promise<{ stories?: Array<Record<string, unknown>>; parent?: Record<string, unknown> }>;
		deleteMediaFn?: (mediaId: number) => Promise<unknown>;
		saveStoryFn?: (type: RecordType, code: string, bundles: Array<Record<string, unknown>>) => Promise<unknown>;
		onSaved?: () => void;
		storyConfig?: { min_words?: number; max_mb?: number; [key: string]: unknown };
		canEdit?: boolean;
	}

	interface EemtsSessionTimeoutSpec {
		totalSeconds: number;
		onContinue: () => Promise<void>;
		onSignOut: (reason: string) => void;
	}

	interface EemtsReactOverlays {
		openHealthGlossary(): boolean;
		openCommandSearch(): boolean;
		openOfflineReview(): boolean;
		openRecord(type: RecordType, code: string, opts?: { pushSpec?: DrilldownSpec }): boolean;
		openDrilldown(spec: DrilldownSpec): boolean;
		openStrategicPlan(): boolean;
		openManagePrograms(): boolean;
		openBugReport(): boolean;
		openChurchProfile(churchId: number): boolean;
		openGovProfile(scope: GovernanceScope): boolean;
		openGovNd(scope: GovernanceScope): boolean;
		openGovTeamForm(scope: GovernanceScope, member: TeamMemberRecord | null, defaultGroup: 'board' | 'staff'): boolean;
		openGovTeamDetail(scope: GovernanceScope, member: TeamMemberRecord): boolean;
		openGovEventDetail(event: UpcomingEvent): boolean;
		openProfile(): boolean;
		openPolicy(): boolean;
		openInstallGuide(spec: EemtsInstallGuideSpec): boolean;
		openStoryManager(spec: EemtsStoryManagerSpec): boolean;
		openStoryReader(spec: EemtsStoryReaderSpec): boolean;
		openSessionTimeout(spec: EemtsSessionTimeoutSpec): boolean;
		openGovPinEvent(scope: GovernanceScope): boolean;
		openMobileMore(): boolean;
		openMobileQuick(): boolean;
		showTab(paneId: string): boolean;
		activateTab(tabEl: HTMLElement): boolean;
	}

	interface Window {
		Chart?: EemtsChartConstructor;
		EEMTS_CONFIG?: {
			version: string;
			restUrl: string;
			nonce: string;
			portalTitle?: string;
			orgName?: string;
			googleWorkspaceClientId?: string;
			/** wp_max_upload_size(): the largest multipart upload the server accepts (6.9.6). */
			maxUploadBytes?: number;
			/** Base URL for TopoJSON geo assets (assets/geo/). */
			geoBaseUrl?: string;
			chartJs?: { url: string; integrity?: string };
			react?: { screens: string[]; available: boolean };
		};
		EEMTS_Auth?: EemtsAuth;
		EEMTS_UI?: EemtsUi;
		EEMTS_I18N?: EemtsI18n;
		EEMTS_Legacy?: LegacyBridge;
		EEMTS_GovernanceHub?: GovernanceHub;
		EEMTS_Stories?: EemtsStories;
		EEMTS_Modals?: EemtsModals;
		EEMTS_ReactForms?: EemtsReactForms;
		EEMTS_ReactConfirm?: {
			ask(title: string, message: string, confirmLabel?: string, isDanger?: boolean): Promise<boolean>;
		};
		EEMTS_ReactOverlays?: EemtsReactOverlays;
		EEMTS_Offline?: EemtsOffline;
		/** Zones, program levels, churches and workshops for the record forms and drawers. */
		EEMTS_DEEP_HIERARCHY?: {
			zones?: Array<{ id: number | string; name: string; nation_name?: string }>;
			programLevels?: Array<{ id: number | string; program_id: number | string; level_name: string }>;
			workshops?: Array<Record<string, unknown>>;
			churches?: Array<{ id: number | string; name?: string; nation_name?: string; city_town?: string }>;
			awaitingLaunchChurches?: Array<{ name?: string; nation_name?: string; city_town?: string; source_workshop_code?: string }>;
			[key: string]: unknown;
		};
		EEMTS_React?: {
			build: string;
			version: string;
			mounted: () => string[];
		};
		/** Inline in portal-shell.php: drops stale cached app files (when online) and reloads. */
		EEMTS_recoverReload?: () => void;
	}
}

export {};
