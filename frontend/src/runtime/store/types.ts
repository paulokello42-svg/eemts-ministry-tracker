/**
 * Shared TypeScript definitions for the EEMTS portal runtime store (`runtime/state.ts` and `runtime/store/*`).
 */
import type { CustomFieldDef } from '../../forms/customFields/model';
import type { DrilldownSpec, HierarchyContinent, LegacyState, StrategicPlanData } from '../../legacy';
import type { LocaleMeta } from '../i18n';

export interface PortalConfigRef {
	restUrl?: string;
	nonce?: string;
	version?: string;
	pwaSwUrl?: string;
	maxUploadBytes?: number;
	geoBaseUrl?: string;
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

export interface DeviceBrowserInfo {
	isIOS: boolean;
	isIPhone: boolean;
	isIPad: boolean;
	isAndroid: boolean;
	isTablet: boolean;
	isMobile: boolean;
	isDesktop: boolean;
	isSafari: boolean;
	isChrome: boolean;
	isEdge: boolean;
	isSamsung: boolean;
	isFirefox: boolean;
	isStandalone: boolean;
	deviceLabel: string;
	browserLabel: string;
}

export interface UserProfile {
	avatarUrl?: string;
	fullName?: string;
	firstName?: string;
	[key: string]: unknown;
}

export type ContinentHierarchyMap = Record<string, Record<string, string[]>>;

export interface UserContext {
	email?: string;
	name?: string;
	firstName?: string;
	role?: string;
	isAdmin?: boolean;
	isGlobal?: boolean;
	canManageUsers?: boolean;
	canEnterRecords?: boolean;
	canRequestBooks?: boolean;
	canRequestHfkRestock?: boolean;
	isContinentalCommsOrAdmin?: boolean;
	editableNations?: string[];
	ndNations?: string[];
	continentMap?: ContinentHierarchyMap;
	capabilities?: Record<string, unknown>;
	preferences?: {
		landingScopeMode?: string;
		[key: string]: unknown;
	};
	profile?: UserProfile | null;
	requiresNdSetup?: boolean;
	blockedByPendingNdSetup?: boolean;
	[key: string]: unknown;
}

export interface ProgramItem {
	id: number | string;
	name?: string;
	category?: string;
	code_prefix?: string;
	logo_url?: string;
	data_collection_config?: {
		brand_primary?: string;
		[key: string]: unknown;
	};
	story_collection_config?: Record<string, unknown>;
	[key: string]: unknown;
}

export interface RecordItem {
	code?: string;
	programId?: number | string;
	programName?: string;
	programPrefix?: string;
	programCategory?: string;
	code_prefix?: string;
	name?: string;
	category?: string;
	nation?: string;
	startDate?: string;
	endDate?: string;
	distDate?: string;
	status?: string;
	approvalStatus?: string;
	storyCount?: number | string;
	createdByEmail?: string;
	[key: string]: unknown;
}

export interface InventoryProgramItem {
	programName?: string;
	primaryMaterialName?: string;
	secondaryMaterialName?: string;
	[key: string]: unknown;
}

export interface InventoryState {
	byProgram: InventoryProgramItem[];
	totals: Record<string, unknown>;
	[key: string]: unknown;
}

export interface DataWindowState {
	from: string;
	olderYears: string[];
}

export interface DataResponse {
	workshops?: RecordItem[];
	implementations?: RecordItem[];
	window?: DataWindowState | Record<string, unknown>;
	pagination?: Record<string, unknown>;
	serverAggregates?: Record<string, unknown>;
	dataVersion?: string;
	csrfToken?: string;
	cacheScope?: string;
	error?: string;
	message?: string;
	code?: string;
	securityAlert?: boolean;
	[key: string]: unknown;
}

export interface CachedDataEntry {
	etag: string;
	data: DataResponse;
}

export interface BootstrapResponse {
	authenticated?: boolean;
	restNonce?: string;
	csrfToken?: string;
	cacheScope?: string;
	sessionToken?: string;
	context?: UserContext;
	hierarchy?: { continents: HierarchyContinent[]; [key: string]: unknown };
	worldNations?: Array<Record<string, unknown>>;
	programs?: ProgramItem[];
	allPrograms?: ProgramItem[];
	customFields?: CustomFieldDef[];
	pinnedRecordCodes?: string[];
	scaleMode?: boolean;
	bootstrapMode?: 'thin' | 'full' | string;
	scopedRowCount?: number;
	locales?: Record<string, LocaleMeta>;
	translations?: Record<string, Record<string, string>> | unknown[];
	dynamicTranslateReady?: boolean;
	_transientError?: boolean;
	[key: string]: unknown;
}

export interface SavedScopePreference {
	continent?: string;
	region?: string;
	nation?: string;
	programId?: number | string;
}

export interface OfflineReadCacheEntry {
	workshops?: RecordItem[];
	implementations?: RecordItem[];
	dataWindow?: DataWindowState;
	inventory?: InventoryState;
	restocks?: Array<Record<string, unknown>>;
	strategicPlan?: StrategicPlanData | null;
}

export interface LegacyStateShape extends LegacyState {
	hierarchy: { continents: HierarchyContinent[]; [key: string]: unknown };
	programs: ProgramItem[];
	allPrograms: ProgramItem[];
	pinnedRecordCodes: string[];
	context: UserContext | null;
	activeContinent: string;
	activeRegion: string;
	activeNation: string;
	activeProgramId: number;
	activeYear: string;
	dateFrom: string;
	dateTo: string;
	dataWindow: DataWindowState;
	loadAllYears: boolean;
	scaleMode: boolean;
	bootstrapMode: 'thin' | 'full';
	scopedRowCount: number;
	workshops: RecordItem[];
	implementations: RecordItem[];
	inventory: InventoryState;
	restocks: Array<Record<string, unknown>>;
	strategicPlan: StrategicPlanData | null;
	profile: UserProfile | null;
	customFields?: CustomFieldDef[];
	wsPage: number;
	implPage: number;
	pageSize: number;
	wsAlertFilter: string;
	implAlertFilter: string;
}

export interface PasskeyCredentialLike {
	rawId: ArrayBuffer;
	response?: {
		clientDataJSON: ArrayBuffer;
		getPublicKey?: () => ArrayBuffer | null;
		getAuthenticatorData?: () => ArrayBuffer;
		getPublicKeyAlgorithm?: () => number;
	};
}

export type DrawerLayerEntry =
	| { view: 'record'; type: string; code: string }
	| { view: 'cohort'; spec: DrilldownSpec };

export interface StorySavedMeta {
	type?: string;
	status?: string;
	code?: string;
	programId?: number | string;
}

export interface ApiFetchOptionsLike {
	method?: string;
	body?: string | FormData;
	headers?: Record<string, string>;
	cache?: RequestCache;
	signal?: AbortSignal;
}

export interface ApiResponseBase {
	csrfToken?: string;
	cacheScope?: string;
	error?: string;
	message?: string;
	code?: string;
	securityAlert?: boolean;
	restNonce?: string;
	requiresStory?: boolean;
	pinnedRecordCodes?: string[];
	requests?: Array<Record<string, unknown>>;
	[key: string]: unknown;
}

export interface RememberedAccountInfo {
	email?: string;
	hasPin?: boolean;
	firstName?: string;
}

declare global {
	interface Navigator {
		connection?: NavigatorConnectionLike;
		mozConnection?: NavigatorConnectionLike;
		webkitConnection?: NavigatorConnectionLike;
		standalone?: boolean;
		getInstalledRelatedApps?: () => Promise<unknown[]>;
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
		setWorldNations?(list: Array<Record<string, unknown>>): void;
		setLowDataMode?(enabled: boolean): boolean;
		toggleLowDataMode?(): boolean;
	}

	interface EemtsI18n {
		translateDomTree?(root: HTMLElement | null): Promise<void> | void;
		init?(locales?: Record<string, LocaleMeta>, translations?: unknown, opts?: Record<string, unknown>): void;
		t?(text: string): string;
		translateDynamic?(texts?: unknown[]): Promise<void>;
	}

	interface EemtsOffline {
		enqueue?(endpoint: string, payload?: Record<string, unknown>): Promise<unknown>;
		clearReadCache?(): Promise<void> | void;
		clearAllUserData?(): Promise<void> | void;
		saveReadCache?(key: string, data: unknown): Promise<void> | void;
		loadReadCache?(key: string): Promise<OfflineReadCacheEntry | null | undefined>;
		setPoster?(postFn: ((endpoint: string, payload: Record<string, unknown>) => Promise<unknown>) | null, onSynced?: () => void): void;
	}

	interface EemtsStories {
		openStoryManager?(
			type: string,
			code: string,
			fetchFn?: ((t: string, c: string) => Promise<unknown>) | null,
			deleteMediaFn?: ((mediaId: number | string) => Promise<unknown>) | null,
			saveStoryFn?: ((t: string, c: string, bundles: unknown[]) => Promise<unknown>) | null,
			onSaved?: (() => void) | null,
			storyConfig?: Record<string, unknown>,
			canEdit?: boolean,
		): Promise<void>;
	}

	interface EemtsModals {
		init?(opts?: Record<string, unknown>): void;
	}

	interface Window {
		__eemtsMobileSheetsBound?: boolean;
		__eemtsBeforeInstallBound?: boolean;
		__eemtsTopbarResizeBound?: boolean;
		__eemtsOsThemeBound?: boolean;
		__eemtsTelemetryLifecycleBound?: boolean;
		__eemtsSwMsgBound?: boolean;
		__eemtsAppInstalledBound?: boolean;
		__eemtsErrHooked?: boolean;
		__eemtsScopeBridgeBound?: boolean;
		__eemtsBootFinished?: boolean;
		__eemtsBootWatchdog?: ReturnType<typeof setTimeout> | null;
		__eemtsTopbarRo?: ResizeObserver;
		EEMTS_registerModuleVersion?: (name: string, version: string) => void;
		EEMTS_IdentityWall?: {
			init?: (intervalMs?: number, opts?: { advanceSlide?: boolean }) => void;
			getAllTexts?: () => string[];
			renderSlide?: () => void;
		};
		lucide?: {
			createIcons?: () => void;
		};
		EEMTS_Analytics?: {
			render?: (input: Record<string, unknown>) => void;
			wireStaticControls?: (opts: { onNationDrilldown?: (nationName: string) => Promise<void> }) => void;
		};
		EEMTS_CalendarHub?: {
			init?: (opts: Record<string, unknown>) => void;
			refresh?: () => void;
			jumpToDate?: (target: string) => void;
		};
		EEMTS_Drilldown?: {
			open?: (spec: DrilldownSpec, opts?: Record<string, unknown>) => void;
		};
		EEMTS_StoryCoach?: {
			init?: (opts?: { advanceSlide?: boolean }) => void;
			renderCard?: () => void;
		};
		EEMTS_isRecordPinned?: (code: string) => boolean;
		EEMTS_togglePinnedRecord?: (code: string) => Promise<boolean>;
		EEMTS_OpenRecordDrawer?: (type: string, code: string, opts?: Record<string, unknown>) => void;
	}
}
