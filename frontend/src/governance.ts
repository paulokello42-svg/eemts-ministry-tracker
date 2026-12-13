/**
 * Typed access to the governance hub (assets/js/governance-hub.js, window.EEMTS_GovernanceHub).
 *
 * The hub owns its own scope (Global / Continent / Region / Nation) and the `/governance` payload
 * behind the Nation and Stories tabs. React screens read that payload and ask the hub to change it;
 * they never mutate it. The hub dispatches `eemts:governance-updated` after it loads a scope, records
 * a stories-view request or changes a story's featured flag (see LEGACY_EVENTS.governanceUpdated).
 */

export type ScopeType = 'global' | 'continent' | 'region' | 'nation';
export type StoryKind = 'all' | 'workshop' | 'implementation' | 'featured';

/** One entry of `stories` in the GET /governance payload (RestRoutes::governance_payload). */
export interface GovernanceStory {
	id: number | string;
	recordType: 'workshop' | 'implementation' | string;
	recordCode: string;
	storyTitle?: string;
	storyDate?: string;
	createdAt?: string;
	submittedBy?: string;
	nationName?: string;
	iso2?: string;
	flagEmoji?: string;
	programId?: number | string;
	programName?: string;
	hostChurch?: string;
	directQuote?: string;
	captionText?: string;
	coverUrl?: string;
	coverMime?: string;
	consentStatus?: 'yes' | 'conditional' | 'no' | string;
	isFeatured?: boolean | number;
	[key: string]: unknown;
}

/** A flag in a directory card's ribbon. */
export interface FlagRef {
	iso2?: string;
	flagEmoji?: string;
	name?: string;
}

/** One entry of `upcoming`: a workshop, an implementation or a pinned event. */
export interface UpcomingEvent {
	code?: string;
	title?: string;
	eventKind?: 'workshop' | 'implementation' | 'pinned' | string;
	status?: string;
	startDate?: string;
	endDate?: string;
	programName?: string;
	nationName?: string;
	iso2?: string;
	flagEmoji?: string;
	location?: string;
	detailMetric?: string;
	[key: string]: unknown;
}

export interface TrainingProgram {
	programId: number | string;
	programName?: string;
	codePrefix?: string;
	brandPrimary?: string;
	brandAccent?: string;
	logoUrl?: string;
}

export interface ProgramTarget {
	programId: number | string;
	programName?: string;
	target?: number | string;
	completed?: number | string;
	pct?: number | string;
	brandPrimary?: string;
}

export interface DirectoryContinent {
	continentName: string;
	nationsCount?: number;
	workshops?: number;
	churches?: number;
	participants?: number;
	flags?: FlagRef[];
}

export interface DirectoryRegion {
	regionName: string;
	director?: string;
	nationsCount?: number;
	workshops?: number;
	churches?: number;
	stories?: number;
	flags?: FlagRef[];
}

export interface DirectoryNation {
	nationName: string;
	iso2?: string;
	flagEmoji?: string;
	region?: string;
	continent?: string;
	multiplyingStatus?: string;
	multiplyingYear?: string | number;
	leadersList?: Array<{ name: string }>;
	workshops?: number;
	churches?: number;
	participants?: number;
	stories?: number;
}

export interface ScopeStats {
	workshopsTotal?: number;
	workshopsCompleted?: number;
	leadersEquipped?: number;
	churchesMobilized?: number;
	implTotal?: number;
	implOngoing?: number;
	implGraduated?: number;
	participantsReached?: number;
	storiesCount?: number;
}

export interface NationProfile {
	multiplyingStatus?: string;
	multiplyingYear?: string | number;
	eeStartedYear?: string | number;
	govRegStatus?: string;
	govRegYear?: string | number;
	govRegNumber?: string;
	pinnedEvents?: unknown[];
}

/** The GET /governance payload for one scope (RestRoutes governance handler). */
export interface GovernanceScope {
	scopeType: ScopeType;
	scopeKey: string;
	displayName?: string;
	iso2?: string;
	flagEmoji?: string;
	canEdit?: boolean;
	canManagePrograms?: boolean;
	showStock?: boolean;
	stories?: GovernanceStory[];
	profile?: NationProfile;
	nationalDirector?: { fullName: string; avatarUrl?: string } | null;
	scopeLeaders?: Array<{ role: string; name: string }>;
	stats?: ScopeStats;
	upcoming?: UpcomingEvent[];
	trainingPrograms?: TrainingProgram[];
	targets?: ProgramTarget[];
	continents?: DirectoryContinent[];
	regions?: DirectoryRegion[];
	nations?: DirectoryNation[];
	[key: string]: unknown;
}

export interface ScopeCrumb {
	scopeType: ScopeType;
	scopeKey: string;
	displayName: string;
}

export interface GovernanceHub {
	getCurrent(): GovernanceScope | null;
	/** The last completed openStoriesView() request; apply `filter` when `seq` changes. */
	getStoryRequest(): { filter: StoryKind; seq: number };
	/** Reloads the current scope (keeps the hub's program filter). */
	reload(): Promise<void>;
	/** Records a featured flag on the loaded scope data and re-renders. */
	setStoryFeatured(storyId: number | string, featured: boolean): void;
	/** Opens the legacy Story Studio manager (read-only) for a record. */
	openStoryManager(kind: string, code: string): void;
	openStoriesView(filterKind: StoryKind, scopeType?: ScopeType, scopeKey?: string): Promise<void>;
	ensureLoaded(): Promise<GovernanceScope | null>;
	/** Parent scopes visited before the current one (breadcrumbs). */
	getHistory(): ScopeCrumb[];
	getLoadState(): { loading: boolean; error: string };
	/** Drills into a child scope, keeping the current one in the breadcrumbs. */
	openScope(scopeType: ScopeType, scopeKey: string): Promise<void>;
	goToCrumb(idx: number): void;
	getSelectedProgramId(): number;
	/** Toggles the program filter (selecting the active program clears it). */
	selectProgram(programId: number): void;
	/** Opens an upcoming event by its index in `upcoming` (record drawer, else the event modal). */
	openUpcomingEvent(idx: number): void;
	openProfileEditor(): void;
	openNationalDirector(): void;
	openManagePrograms(): void;
	openStrategicPlan(): void;
	[key: string]: unknown;
}

export function getGovernanceHub(): GovernanceHub | null {
	const hub = window.EEMTS_GovernanceHub;
	return hub && typeof hub.getCurrent === 'function' ? hub : null;
}
