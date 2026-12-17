/**
 * Typed access to the governance hub (assets/js/governance-hub.js, window.EEMTS_GovernanceHub).
 *
 * The hub owns its own scope (Global / Continent / Region / Nation) and the `/governance` payload
 * behind the Nation and Stories tabs. React screens read that payload and ask the hub to change it;
 * they never mutate it. The hub dispatches `eemts:governance-updated` after it loads a scope, records
 * a stories-view request or changes a story's featured flag (see LEGACY_EVENTS.governanceUpdated).
 */

export type ScopeType = 'global' | 'continent' | 'region' | 'nation';
export type StoryKind = 'all' | 'workshop' | 'implementation' | 'standalone' | 'featured';

/** One entry of `stories` in the GET /governance payload (RestRoutes::governance_payload). */
export interface GovernanceStory {
	id: number | string;
	recordType: 'workshop' | 'implementation' | 'standalone' | string;
	recordCode: string;
	storyCategory?: string;
	storyStatus?: 'draft' | 'published' | 'archived' | string;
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
	/** 6.11: a photo to show instead of loading a video cover. */
	posterUrl?: string;
	/** 6.11: only people on the story's national team may comment; others never get counts. */
	canComment?: boolean;
	openComments?: number;
	consentStatus?: 'yes' | 'context' | 'conditional' | 'no' | string;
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

export interface TeamSummaryNation {
	nationName: string;
	iso2?: string;
	flagEmoji?: string;
	boardCount?: number;
	staffCount?: number;
}

export interface TeamSummary {
	totalBoard?: number;
	totalStaff?: number;
	combinedTotal?: number;
	byNation?: TeamSummaryNation[];
}

export interface RawCustomTeamMember {
	id?: number | string;
	group_type?: 'board' | 'staff' | string;
	full_name?: string;
	role_title?: string;
	phone_number?: string;
	year_joined?: string | number;
	expertise_area?: string;
	member_status?: string;
	year_left?: string | number;
}

export interface RawPortalStaffMember {
	id?: number | string;
	fullName?: string;
	roleTitle?: string;
	phoneNumber?: string;
	yearJoined?: string | number;
	expertiseArea?: string;
}

export interface NationalTeamPayload {
	custom?: RawCustomTeamMember[];
	portalStaff?: RawPortalStaffMember[];
}

export interface TeamMemberRecord {
	id?: number | string;
	groupType: 'board' | 'staff';
	fullName: string;
	roleTitle: string;
	phoneNumber: string;
	yearJoined: string;
	expertiseArea: string;
	memberStatus: string;
	yearLeft: string;
	isPortal: boolean;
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
	canManageTeam?: boolean;
	canApproveHfk?: boolean;
	showStock?: boolean;
	stories?: GovernanceStory[];
	/** 6.11: the cover story the server picked (STORIES_MAGAZINE_SPEC §3.2); photo false = typographic cover. */
	storyCover?: { id: number; photo: boolean };
	/** 6.14: up to two cover stories picked by the server for the dual cover row. */
	storyCovers?: Array<{ id: number; photo: boolean }>;
	profile?: NationProfile;
	teamSummary?: TeamSummary;
	team?: NationalTeamPayload;
	nationalDirector?: { fullName: string; avatarUrl?: string; role?: string; nation?: string; email?: string; phone?: string } | null;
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
	openAddTeamMember?(groupType: 'board' | 'staff'): void;
	openTeamMember?(member: TeamMemberRecord): void;
	openEditTeamMember?(member: TeamMemberRecord): void;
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
	open?(scopeType: ScopeType, scopeKey: string): Promise<void>;
	openChurchProfile?(churchId: number): void;
	[key: string]: unknown;
}

export function getGovernanceHub(): GovernanceHub | null {
	const hub = window.EEMTS_GovernanceHub;
	return hub && typeof hub.getCurrent === 'function' ? hub : null;
}
