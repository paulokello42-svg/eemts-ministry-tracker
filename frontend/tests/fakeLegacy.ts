import { vi } from 'vitest';
import type { GovernanceScope, ScopeCrumb, ScopeType, StoryKind } from '../src/governance';
import { LEGACY_EVENTS, type LegacyActions, type LegacyBridge, type LegacyState } from '../src/legacy';

/** A stand-in for window.EEMTS_Legacy with spy actions and the real timeframe rule from state.js. */
export function makeLegacy(overrides: Partial<LegacyState> = {}): { state: LegacyState; bridge: LegacyBridge; actions: { [K in keyof LegacyActions]: ReturnType<typeof vi.fn> } } {
	const state: LegacyState = {
		context: null,
		workshops: [],
		implementations: [],
		restocks: [],
		programs: [],
		activeContinent: 'ALL_GLOBAL',
		activeRegion: 'ALL_CONTINENT',
		activeNation: 'ALL_REGION',
		activeYear: 'ALL',
		activeProgramId: null,
		dateFrom: '',
		dateTo: '',
		pageSize: 25,
		...overrides,
	};
	const actions = {
		inspectRecord: vi.fn(),
		addWorkshop: vi.fn(),
		editWorkshop: vi.fn(),
		addImplementation: vi.fn(),
		editImplementation: vi.fn(),
		quickStatus: vi.fn(async () => {}),
		openStories: vi.fn(),
		deleteRecord: vi.fn(async () => {}),
		requestDelete: vi.fn(async () => {}),
		rejectDelete: vi.fn(async () => {}),
		setApproval: vi.fn(async () => {}),
		setArchived: vi.fn(async () => {}),
		exportWorkshopsCsv: vi.fn(),
		exportImplementationsCsv: vi.fn(),
		// Like window.EEMTS_togglePinnedRecord: updates state.pinnedRecordCodes, then emits eemts:pins-changed.
		togglePin: vi.fn(async (code: string) => {
			const up = code.toUpperCase();
			const cur = state.pinnedRecordCodes ?? [];
			const pinned = !cur.includes(up);
			state.pinnedRecordCodes = pinned ? [...cur, up] : cur.filter((c) => c !== up);
			window.dispatchEvent(new CustomEvent(LEGACY_EVENTS.pinsChanged, { detail: { code: up, pinned } }));
			return pinned;
		}),
		openRecordInTab: vi.fn(),
		drilldown: vi.fn(),
		drillNation: vi.fn(async () => {}),
		showTab: vi.fn(),
		openStoriesView: vi.fn(),
	};
	const bridge: LegacyBridge = {
		getState: () => state,
		apiFetch: vi.fn(async () => ({ ok: true })) as LegacyBridge['apiFetch'],
		refreshWorkspace: vi.fn(async () => {}),
		renderCurrentViews: vi.fn(),
		// Same rule as filterByTimeframe() in state.js.
		filterByTimeframe: (rows, primary, fallback) =>
			rows.filter((r) => {
				const raw = String(r[primary] || r[fallback] || '');
				const from = String(state.dateFrom || '');
				const to = String(state.dateTo || '');
				if (!raw) return state.activeYear === 'ALL' && !from && !to;
				const iso = raw.slice(0, 10);
				if (state.activeYear !== 'ALL' && !iso.startsWith(state.activeYear)) return false;
				if (from && iso < from) return false;
				if (to && iso > to) return false;
				return true;
			}),
		isHfkRecord: (row) => String(row.programPrefix || '').toUpperCase() === 'HFK' || String(row.programName || '').toLowerCase().includes('hope for kids'),
		getCategoryLabels: () => ({
			participant_term: 'Children',
			reached_label: 'Children Reached',
			ongoing_label: 'Children Being Taught',
			graduated_label: 'Children Graduated',
			target_label: 'Target Children',
			enrolled_label: 'Actual Children Enrolled',
		}),
		// Same shape as buildAnalyticsInput() in state.js.
		getAnalyticsInput: () => ({
			workshops: bridge.filterByTimeframe(state.workshops, 'startDate', 'endDate'),
			implementations: bridge.filterByTimeframe(state.implementations, 'startDate', 'distDate'),
			categoryLabels: bridge.getCategoryLabels(),
			scopeLabel: state.activeNation !== 'ALL_REGION' ? state.activeNation : state.activeRegion !== 'ALL_CONTINENT' ? state.activeRegion : state.activeContinent !== 'ALL_GLOBAL' ? state.activeContinent : 'Global',
			periodLabel: state.dateFrom || state.dateTo ? `${String(state.dateFrom || '...')} to ${String(state.dateTo || '...')}` : state.activeYear === 'ALL' ? 'All Time' : `Year ${state.activeYear}`,
			activeProgramId: state.activeProgramId,
		}),
		actions,
	};
	return { state, bridge, actions };
}

/** A stand-in for window.EEMTS_UI (ui.js): spy toast, confirmDialog resolving to `confirm`, Kenya → 'ke'. */
export function makeUi(confirm = true): EemtsUi & { toast: ReturnType<typeof vi.fn<EemtsUi['toast']>>; confirmDialog: ReturnType<typeof vi.fn<EemtsUi['confirmDialog']>> } {
	return {
		escapeHtml: String,
		toast: vi.fn<EemtsUi['toast']>(),
		renderNationBadge: () => '',
		getNationIso2: (n: string) => (n === 'Kenya' ? 'ke' : ''),
		confirmDialog: vi.fn<EemtsUi['confirmDialog']>(async () => confirm),
	};
}

/**
 * A stand-in for window.EEMTS_GovernanceHub (governance-hub.js): holds a scope payload, and like the
 * real hub dispatches eemts:governance-updated when it changes.
 */
export function makeGovernanceHub(initial: GovernanceScope | null) {
	const hub = {
		current: initial,
		request: { filter: 'all' as StoryKind, seq: 0 },
		history: [] as ScopeCrumb[],
		loadState: { loading: false, error: '' },
		programId: 0,
		emit(): void {
			window.dispatchEvent(new CustomEvent(LEGACY_EVENTS.governanceUpdated, { detail: {} }));
		},
		getCurrent: () => hub.current,
		getStoryRequest: () => hub.request,
		reload: vi.fn(async () => {}),
		setStoryFeatured: vi.fn((id: number | string, featured: boolean) => {
			if (!hub.current) return;
			hub.current = { ...hub.current, stories: (hub.current.stories ?? []).map((s) => (String(s.id) === String(id) ? { ...s, isFeatured: featured } : s)) };
			hub.emit();
		}),
		openStoryManager: vi.fn(),
		openStoriesView: vi.fn(async (filter: StoryKind, scopeType?: ScopeType, scopeKey?: string) => {
			if (scopeType && scopeKey && hub.current) hub.current = { ...hub.current, scopeType, scopeKey, displayName: scopeKey };
			hub.request = { filter, seq: hub.request.seq + 1 };
			hub.emit();
		}),
		ensureLoaded: vi.fn(async () => hub.current),
		getHistory: () => hub.history,
		getLoadState: () => hub.loadState,
		/** Drills like loadScope(…, true): the current scope becomes a breadcrumb. */
		openScope: vi.fn(async (scopeType: ScopeType, scopeKey: string) => {
			if (hub.current) hub.history = [...hub.history, { scopeType: hub.current.scopeType, scopeKey: hub.current.scopeKey, displayName: String(hub.current.displayName || hub.current.scopeKey) }];
			hub.current = { scopeType, scopeKey, displayName: scopeKey };
			hub.emit();
		}),
		goToCrumb: vi.fn((idx: number) => {
			const crumb = hub.history[idx];
			if (!crumb) return;
			hub.history = hub.history.slice(0, idx);
			hub.current = { scopeType: crumb.scopeType, scopeKey: crumb.scopeKey, displayName: crumb.displayName };
			hub.emit();
		}),
		getSelectedProgramId: () => hub.programId,
		selectProgram: vi.fn((programId: number) => {
			hub.programId = hub.programId === programId ? 0 : programId;
			hub.emit();
		}),
		openUpcomingEvent: vi.fn(),
		openProfileEditor: vi.fn(),
		openNationalDirector: vi.fn(),
		openManagePrograms: vi.fn(),
		openStrategicPlan: vi.fn(),
	};
	return hub;
}
