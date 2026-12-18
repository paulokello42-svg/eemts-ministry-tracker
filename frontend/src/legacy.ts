/**
 * Typed access to the legacy portal (assets/js/state.js exposes window.EEMTS_Legacy).
 *
 * The legacy app stays the single owner of session, filters and fetched data until the last screen
 * is migrated. React screens READ legacy state and call the legacy apiFetch (which already handles
 * the session header, CSRF token, offline queue and 401 retry); they never write to legacy state
 * directly. To change data, call the API, then legacy.refreshWorkspace().
 */

import type { CustomFieldDef } from './forms/customFields/model';

/** Lifecycle events dispatched on window by state.js. */
export const LEGACY_EVENTS = {
	/** The signed-in workspace opened (detail: { context }). */
	contextReady: 'eemts:context-ready',
	/** Filters or fetched data changed and legacy views re-rendered. */
	dataUpdated: 'eemts:data-updated',
	/** Jurisdiction scope changed (existing legacy event; detail: { scopeType, scopeKey, source }). */
	scopeChanged: 'eemts:scope-changed',
	/** A record was pinned or unpinned (detail: { code, pinned }). */
	pinsChanged: 'eemts:pins-changed',
	/** governance-hub.js loaded a scope, recorded a stories-view request or changed a featured story. */
	governanceUpdated: 'eemts:governance-updated',
	/** i18n.js fetched translations for text on React screens; re-render so tr() picks them up. */
	translationsUpdated: 'eemts:translations-updated',
	/** Auth gate lifecycle transitions from state.js (ready, nd-wizard, ifw-pending, error). */
	authState: 'eemts:auth-state',
} as const;

/** Not a data change: the global Year / From filter asks the calendar to show a date (detail: { target }). */
export const CALENDAR_JUMP_EVENT = 'eemts:calendar-jump';

export interface StrategicPlanProgram {
	programId: number;
	programName: string;
	target: number;
	completed: number;
	pct: number;
}

export interface StrategicPlanData {
	year: number | string;
	totalCompleted: number;
	totalTarget: number;
	overallPct: number;
	missingPrograms?: string[];
	byProgram?: StrategicPlanProgram[];
	byNation?: Array<Record<string, unknown>>;
}

export interface HierarchyContinent {
	id?: number;
	name?: string;
	slug?: string;
	sortOrder?: number;
	regions?: Array<Record<string, unknown>>;
}

/** The subset of the legacy state object that React screens may read. Extend as screens migrate. */
export interface LegacyState {
	context: Record<string, unknown> | null;
	/** The signed-in user's profile (context.profile at sign-in, replaced after a profile save). */
	profile?: { avatarUrl?: string; fullName?: string } | null;
	workshops: Array<Record<string, unknown>>;
	implementations: Array<Record<string, unknown>>;
	restocks: Array<Record<string, unknown>>;
	programs: Array<Record<string, unknown>>;
	allPrograms?: Array<Record<string, unknown>>;
	inventory?: { byProgram?: Array<Record<string, unknown>>; [key: string]: unknown };
	strategicPlan?: StrategicPlanData | null;
	activeContinent: string;
	activeRegion: string;
	activeNation: string;
	activeYear: string;
	activeProgramId: number | string | null;
	dateFrom?: string;
	dateTo?: string;
	/** Upper-case record codes pinned on the calendar. */
	pinnedRecordCodes?: string[];
	/** True while refreshWorkspace() is fetching /data. */
	isLoading?: boolean;
	/** True once /data has resolved at least once. */
	hasLoadedData?: boolean;
	/** Why the last workspace load failed with no cached copy to show ('' once data loads). */
	loadError?: string;
	/** 6.9.6: the /data year window ('' from = every year) and the older years left out of it. */
	dataWindow?: { from: string; olderYears: string[] };
	/** 6.9.6: true once the user asked for every year (window=all). */
	loadAllYears?: boolean;
	/** True when workspace is running in thin-bootstrap / server-paged scale mode. */
	scaleMode?: boolean;
	/** Server bootstrap mode ('thin' omits bulk arrays; 'full' includes them). */
	bootstrapMode?: 'thin' | 'full';
	/** Approximate scoped record count reported by /bootstrap. */
	scopedRowCount?: number;
	/** Admin-configured custom field definitions from /bootstrap. */
	customFields?: CustomFieldDef[];
	/** 4-tier geography hierarchy from /bootstrap (preserves DB continent sort_order). */
	hierarchy?: { continents?: HierarchyContinent[]; [key: string]: unknown };
	[key: string]: unknown;
}

export interface ApiFetchOptions {
	method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	body?: string;
	headers?: Record<string, string>;
	cache?: RequestCache;
	signal?: AbortSignal;
}

export type RecordType = 'workshop' | 'implementation';

/** CATEGORY_FALLBACK entries in state.js. */
export interface CategoryLabels {
	participant_term: string;
	reached_label: string;
	ongoing_label: string;
	graduated_label: string;
	target_label: string;
	enrolled_label: string;
}

/** What the Analytics screen draws from: buildAnalyticsInput() in state.js (timeframe-filtered lists). */
export interface AnalyticsInput {
	workshops: Array<Record<string, unknown>>;
	implementations: Array<Record<string, unknown>>;
	categoryLabels: CategoryLabels;
	/** Active nation, region or continent name, or 'Global'. */
	scopeLabel: string;
	/** 'All Time', 'Year 2026' or 'YYYY-MM-DD to YYYY-MM-DD'. */
	periodLabel: string;
	activeProgramId: number | string | null;
}

/** Specs understood by window.EEMTS_Drilldown.open() (the record inspector drawer in state.js). */
export type DrilldownSpec =
	| { kind: 'kpi'; kpiKey: 'ws' | 'ldr' | 'chr' | 'rch' }
	| { kind: 'health'; metric: 'activation' | 'discipleship' | 'retention' | 'multiplier' }
	| { kind: 'chart-status'; status: string }
	/** A bar of the monthly charts: `months` months from running month number `fromMonth` (year * 12 + month). */
	| { kind: 'chart-month'; monthLabel: string; fromMonth: number; months: number; calendarMonth?: number }
	| { kind: 'chart-contributor'; byProgram: boolean; label: string; trained: number; reached: number }
	| { kind: 'strategic-plan-prog'; programId: number }
	| { kind: 'story-tracker'; recordType?: 'all' | 'workshop' | 'implementation' };

/**
 * Record row actions implemented once in state.js and shared by the legacy tables and React screens
 * (they open the legacy modals, drawer and Story Studio, call the API, toast, and refresh the workspace).
 */
export interface LegacyActions {
	inspectRecord(type: RecordType, code: string): void;
	/** Opens the new-workshop modal, optionally with a start date (YYYY-MM-DD). */
	addWorkshop(startDate?: string): void;
	editWorkshop(code: string): void;
	addImplementation(startDate?: string): void;
	/** Pins or unpins a record on the calendar; resolves to the new pinned state. */
	togglePin(code: string): Promise<boolean>;
	/** Switches to the Workshops / Implementations tab and searches for the record. */
	openRecordInTab(type: RecordType, code: string): void;
	editImplementation(code: string): void;
	quickStatus(type: RecordType, code: string, nextStatus: string): Promise<void>;
	openStories(type: RecordType, code: string, programId: number | string): void;
	deleteRecord(type: RecordType, code: string, hasStory: boolean): Promise<void>;
	requestDelete(type: RecordType, code: string): Promise<void>;
	rejectDelete(type: RecordType, code: string): Promise<void>;
	/** Rejects if the API refuses; the caller reports the error. */
	setApproval(type: RecordType, code: string, decision: string): Promise<void>;
	/** Rejects if the API refuses; the caller reports the error. */
	setArchived(kind: 'ws' | 'impl', code: string, isArchived: boolean): Promise<void>;
	exportWorkshopsCsv(): void;
	exportImplementationsCsv(): void;
	/** Opens the cohort drilldown drawer. */
	drilldown(spec: DrilldownSpec): void;
	/** Narrows the global scope to a nation and opens its governance hub. */
	drillNation(nation: string): Promise<void>;
	/** Shows a portal tab by pane id (e.g. 'workshops' shows #tab-btn-workshops). */
	showTab(paneId: string): void;
	/** Shows the Stories tab for the current scope, filtered to all, workshop or implementation stories. */
	openStoriesView(filterKind: 'all' | 'workshop' | 'implementation'): void;
}

export interface LegacyAuthBridge {
	completeSession(res: Record<string, unknown>, opts?: { skipRoute?: boolean }): Promise<void>;
	routeContext(ctx: Record<string, unknown>): void;
	completeNationSetup(res: Record<string, unknown>): void;
	signOut(reason?: string): void;
	passkeyRegistrationPayload(cred: unknown, label: string): Record<string, unknown>;
}

export interface LegacyBridge {
	getState(): LegacyState;
	apiFetch<T = unknown>(path: string, options?: ApiFetchOptions): Promise<T>;
	refreshWorkspace(): Promise<void>;
	renderCurrentViews(): void;
	/** Applies the global Year / date-range filters exactly as the legacy tables do. */
	filterByTimeframe<T extends Record<string, unknown>>(rows: T[], primaryField: string, fallbackField: string): T[];
	/** True for Hope for Kids records (they track TB/AB books instead of national books). */
	isHfkRecord(row: Record<string, unknown>): boolean;
	/** Participant wording for a category (children, youth, adults, mixed), else the active program's. */
	getCategoryLabels(category?: string): CategoryLabels;
	/** The analytics input for the current scope, program and timeframe. */
	getAnalyticsInput(): AnalyticsInput;
	actions: LegacyActions;
	auth?: LegacyAuthBridge;
}

export function getLegacy(): LegacyBridge {
	const bridge = window.EEMTS_Legacy;
	if (!bridge) {
		throw new Error('EEMTS legacy bridge is missing: state.min.js must load before eemts-react.min.js.');
	}
	return bridge;
}

/** Authenticated JSON request through the legacy client (same headers, CSRF and retries). */
export function apiFetch<T = unknown>(path: string, options?: ApiFetchOptions): Promise<T> {
	return getLegacy().apiFetch<T>(path, options);
}

/** POST helper: JSON-encodes the body. */
export function apiPost<T = unknown>(path: string, body: unknown): Promise<T> {
	return apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) });
}
