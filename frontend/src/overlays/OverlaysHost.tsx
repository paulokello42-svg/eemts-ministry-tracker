/**
 * Portal-wide React overlays host.
 * Mounted once in main.tsx alongside ConfirmHost; registers window.EEMTS_ReactOverlays so both
 * React screens and legacy scripts open native React modals & drawers (0 Bootstrap JS).
 */
import { Component, lazy, StrictMode, Suspense, useCallback, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { maybeAutoRecover, RecoveryPanel } from '../ui/Recovery';
import { canManageStrategicTools } from '../chrome/chromeHelpers';
import type { GovernanceScope, TeamMemberRecord, UpcomingEvent } from '../governance';
import type { DrilldownSpec, RecordType } from '../legacy';
import type { TeamFormRequest } from './GovTeamModals';
import type { DrawerView } from './RecordDetailDrawer';
import { parseStoryHash, storyHash, type StoryRecordType } from '../stories/model';
import { activatePortalTab, bindPortalChrome, showPortalTabByPaneId } from './chromeController';

const BugReportModal = lazy(() => import('./BugReportModal').then((m) => ({ default: m.BugReportModal })));
const ChurchProfileModal = lazy(() => import('./ChurchProfileModal').then((m) => ({ default: m.ChurchProfileModal })));
const CommandSearchModal = lazy(() => import('./CommandSearchModal').then((m) => ({ default: m.CommandSearchModal })));
const GovEventDetailModal = lazy(() => import('./GovDetailModals').then((m) => ({ default: m.GovEventDetailModal })));
const GovNdModal = lazy(() => import('./GovDetailModals').then((m) => ({ default: m.GovNdModal })));
const GovPinEventModal = lazy(() => import('./GovPinEventModal').then((m) => ({ default: m.GovPinEventModal })));
const GovProfileModal = lazy(() => import('./GovProfileModal').then((m) => ({ default: m.GovProfileModal })));
const GovMemberDetailModal = lazy(() => import('./GovTeamModals').then((m) => ({ default: m.GovMemberDetailModal })));
const GovTeamFormModal = lazy(() => import('./GovTeamModals').then((m) => ({ default: m.GovTeamFormModal })));
const HealthGlossaryModal = lazy(() => import('./HealthGlossaryModal').then((m) => ({ default: m.HealthGlossaryModal })));
const InstallAppModal = lazy(() => import('./InstallAppModal').then((m) => ({ default: m.InstallAppModal })));
const ManageProgramsModal = lazy(() => import('./ManageProgramsModal').then((m) => ({ default: m.ManageProgramsModal })));
const MobileMoreSheet = lazy(() => import('./MobileSheets').then((m) => ({ default: m.MobileMoreSheet })));
const MobileQuickSheet = lazy(() => import('./MobileSheets').then((m) => ({ default: m.MobileQuickSheet })));
const OfflineReviewModal = lazy(() => import('./OfflineReviewModal').then((m) => ({ default: m.OfflineReviewModal })));
const PolicyModal = lazy(() => import('./PolicyModal').then((m) => ({ default: m.PolicyModal })));
const ProfileModal = lazy(() => import('./ProfileModal').then((m) => ({ default: m.ProfileModal })));
const RecordDetailDrawer = lazy(() => import('./RecordDetailDrawer').then((m) => ({ default: m.RecordDetailDrawer })));
const SessionTimeoutModal = lazy(() => import('./SessionTimeoutModal').then((m) => ({ default: m.SessionTimeoutModal })));
const StoryManagerModal = lazy(() => import('./StoryManagerModal').then((m) => ({ default: m.StoryManagerModal })));
const StoryReaderModal = lazy(() => import('./StoryReaderModal').then((m) => ({ default: m.StoryReaderModal })));
const StrategicPlanModal = lazy(() => import('./StrategicPlanModal').then((m) => ({ default: m.StrategicPlanModal })));

const urlWithoutHash = (): string => `${window.location.pathname}${window.location.search}`;

function canEditStrategicPlan(): boolean {
	const ctx = window.EEMTS_Legacy?.getState()?.context as Record<string, unknown> | null;
	if (!canManageStrategicTools(ctx)) return false;
	if (ctx?.isAdmin) return Array.isArray(ctx.editableNations) && ctx.editableNations.length > 0;
	const nd = Array.isArray(ctx?.ndNations) ? ctx.ndNations : [];
	const comms = Array.isArray(ctx?.nationalCommsNations) ? ctx.nationalCommsNations : [];
	return nd.length > 0 || comms.length > 0;
}

export function OverlaysHost() {
	const [glossaryOpen, setGlossaryOpen] = useState(false);
	const [cmdOpen, setCmdOpen] = useState(false);
	const [offlineOpen, setOfflineOpen] = useState(false);
	const [spOpen, setSpOpen] = useState(false);
	const [mpOpen, setMpOpen] = useState(false);
	const [bugOpen, setBugOpen] = useState(false);
	const [profileOpen, setProfileOpen] = useState(false);
	const [policyOpen, setPolicyOpen] = useState(false);
	const [installSpec, setInstallSpec] = useState<EemtsInstallGuideSpec | null>(null);
	const [storySpec, setStorySpec] = useState<EemtsStoryManagerSpec | null>(null);
	const [sessionSpec, setSessionSpec] = useState<EemtsSessionTimeoutSpec | null>(null);
	const [govPinScope, setGovPinScope] = useState<GovernanceScope | null>(null);
	const [churchProfileId, setChurchProfileId] = useState<number | null>(null);
	const [govProfileScope, setGovProfileScope] = useState<GovernanceScope | null>(null);
	const [govNdScope, setGovNdScope] = useState<GovernanceScope | null>(null);
	const [govEvent, setGovEvent] = useState<UpcomingEvent | null>(null);
	const [govMemberDetail, setGovMemberDetail] = useState<{ scope: GovernanceScope; member: TeamMemberRecord } | null>(null);
	const [govTeamForm, setGovTeamForm] = useState<TeamFormRequest | null>(null);
	const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
	const [mobileQuickOpen, setMobileQuickOpen] = useState(false);
	const [drawerStack, setDrawerStack] = useState<DrawerView[]>([]);
	const [readerSpec, setReaderSpec] = useState<EemtsStoryReaderSpec | null>(null);
	/** The reader added a history entry for its #story link, so closing it goes Back. */
	const pushedRef = useRef(false);

	// 6.11: the reader's address is #story/{type}/{code}/{id}. Back closes it, reload reopens it.
	const showStory = useCallback((type: StoryRecordType, code: string, id: number) => {
		const hash = storyHash(type, code, id);
		if (window.location.hash === hash) return;
		if (pushedRef.current || parseStoryHash(window.location.hash)) {
			window.history.replaceState(window.history.state, '', `${urlWithoutHash()}${hash}`);
		} else {
			window.history.pushState({ eemtsStory: true }, '', `${urlWithoutHash()}${hash}`);
			pushedRef.current = true;
		}
	}, []);
	const closeReader = useCallback(() => {
		setReaderSpec(null);
		if (pushedRef.current) {
			pushedRef.current = false;
			window.history.back();
		} else if (parseStoryHash(window.location.hash)) {
			window.history.replaceState(window.history.state, '', urlWithoutHash());
		}
	}, []);

	useEffect(() => {
		const fromAddress = () => {
			const link = parseStoryHash(window.location.hash);
			if (link) {
				setReaderSpec((prev) => (prev && prev.code === link.code && Number(prev.storyId) === link.id ? prev : { type: link.type, code: link.code, storyId: link.id }));
			} else {
				pushedRef.current = false;
				setReaderSpec(null);
			}
		};
		const signedIn = () => Boolean(window.EEMTS_Legacy?.getState?.()?.context);
		const openOnLoad = () => {
			if (parseStoryHash(window.location.hash)) fromAddress();
		};
		// Read the session only when the address holds a story link: a plain boot touches no state.
		if (parseStoryHash(window.location.hash) && signedIn()) openOnLoad();
		else window.addEventListener('eemts:context-ready', openOnLoad, { once: true });
		window.addEventListener('popstate', fromAddress);
		window.addEventListener('hashchange', fromAddress);
		return () => {
			window.removeEventListener('eemts:context-ready', openOnLoad);
			window.removeEventListener('popstate', fromAddress);
			window.removeEventListener('hashchange', fromAddress);
		};
	}, []);

	useEffect(() => {
		const api: EemtsReactOverlays = {
			openHealthGlossary: () => {
				setGlossaryOpen(true);
				return true;
			},
			openCommandSearch: () => {
				setCmdOpen(true);
				return true;
			},
			openOfflineReview: () => {
				setOfflineOpen(true);
				return true;
			},
			openRecord: (type: RecordType, code: string, opts?: { pushSpec?: DrilldownSpec }) => {
				if (opts?.pushSpec) {
					setDrawerStack((prev) => [...prev, { view: 'cohort', spec: opts.pushSpec! }, { view: 'record', type, code }]);
				} else {
					setDrawerStack([{ view: 'record', type, code }]);
				}
				return true;
			},
			openDrilldown: (spec: DrilldownSpec) => {
				setDrawerStack([{ view: 'cohort', spec }]);
				return true;
			},
			openStrategicPlan: () => {
				if (!canEditStrategicPlan()) {
					window.EEMTS_UI?.toast('Only National Directors, National Communications Coordinators, or System Administrators can set annual Strategic Plans.', 'warning');
					return true;
				}
				setSpOpen(true);
				return true;
			},
			openManagePrograms: () => {
				setMpOpen(true);
				return true;
			},
			openBugReport: () => {
				setBugOpen(true);
				return true;
			},
			openChurchProfile: (churchId: number) => {
				if (!churchId || churchId <= 0) return false;
				setChurchProfileId(Number(churchId));
				return true;
			},
			openGovProfile: (scope: GovernanceScope) => {
				if (!scope || !scope.canEdit || scope.scopeType !== 'nation') return false;
				setGovProfileScope(scope);
				return true;
			},
			openGovNd: (scope: GovernanceScope) => {
				if (!scope || !scope.nationalDirector) return false;
				setGovNdScope(scope);
				return true;
			},
			openGovTeamForm: (scope: GovernanceScope, member: TeamMemberRecord | null, defaultGroup: 'board' | 'staff') => {
				if (!scope) return false;
				setGovTeamForm({ scope, member, defaultGroup });
				return true;
			},
			openGovTeamDetail: (scope: GovernanceScope, member: TeamMemberRecord) => {
				if (!scope || !member) return false;
				setGovMemberDetail({ scope, member });
				return true;
			},
			openGovEventDetail: (event: UpcomingEvent) => {
				if (!event) return false;
				setGovEvent(event);
				return true;
			},
			openProfile: () => {
				setProfileOpen(true);
				return true;
			},
			openPolicy: () => {
				setPolicyOpen(true);
				return true;
			},
			openInstallGuide: (spec: EemtsInstallGuideSpec) => {
				if (!spec) return false;
				setInstallSpec(spec);
				return true;
			},
			openStoryManager: (spec: EemtsStoryManagerSpec) => {
				if (!spec || !spec.code) return false;
				// 6.11: reading goes to the story reader; the Studio is only for editing.
				if (spec.canEdit === false) {
					setReaderSpec({ type: spec.type, code: spec.code, fetchFn: spec.fetchFn as EemtsStoryReaderSpec['fetchFn'] });
					return true;
				}
				setStorySpec(spec);
				return true;
			},
			openStoryReader: (spec: EemtsStoryReaderSpec) => {
				if (!spec || !spec.code) return false;
				setReaderSpec({ ...spec });
				return true;
			},
			openSessionTimeout: (spec: EemtsSessionTimeoutSpec) => {
				if (!spec) return false;
				setSessionSpec(spec);
				return true;
			},
			openGovPinEvent: (scope: GovernanceScope) => {
				if (!scope || !scope.canEdit) return false;
				setGovPinScope(scope);
				return true;
			},
			openMobileMore: () => {
				setMobileMoreOpen(true);
				return true;
			},
			openMobileQuick: () => {
				setMobileQuickOpen(true);
				return true;
			},
			showTab: (paneId: string) => showPortalTabByPaneId(paneId),
			activateTab: (tabEl: HTMLElement) => activatePortalTab(tabEl),
		};
		window.EEMTS_ReactOverlays = api;
		const unbindChrome = bindPortalChrome({
			openPolicy: () => setPolicyOpen(true),
			openMobileMore: () => setMobileMoreOpen(true),
			openMobileQuick: () => setMobileQuickOpen(true),
		});
		return () => {
			unbindChrome();
			if (window.EEMTS_ReactOverlays === api) delete window.EEMTS_ReactOverlays;
		};
	}, []);

	const currentDrawer = drawerStack.length > 0 ? drawerStack[drawerStack.length - 1]! : null;

	return (
		<Suspense fallback={null}>
			{glossaryOpen && <HealthGlossaryModal open onClose={() => setGlossaryOpen(false)} />}
			{cmdOpen && <CommandSearchModal open onClose={() => setCmdOpen(false)} />}
			{offlineOpen && <OfflineReviewModal open onClose={() => setOfflineOpen(false)} />}
			{spOpen && <StrategicPlanModal open onClose={() => setSpOpen(false)} />}
			{mpOpen && <ManageProgramsModal open onClose={() => setMpOpen(false)} />}
			{bugOpen && <BugReportModal open onClose={() => setBugOpen(false)} />}
			{profileOpen && <ProfileModal open onClose={() => setProfileOpen(false)} onOpenBugReport={() => setBugOpen(true)} />}
			{policyOpen && <PolicyModal open onClose={() => setPolicyOpen(false)} />}
			{installSpec && <InstallAppModal spec={installSpec} onClose={() => setInstallSpec(null)} />}
			{storySpec && <StoryManagerModal spec={storySpec} onClose={() => setStorySpec(null)} />}
			{readerSpec && <StoryReaderModal spec={readerSpec} onClose={closeReader} onShowStory={showStory} onOpenOther={(next) => setReaderSpec(next)} />}
			{sessionSpec && <SessionTimeoutModal spec={sessionSpec} onClose={() => setSessionSpec(null)} />}
			{govPinScope && <GovPinEventModal scope={govPinScope} onClose={() => setGovPinScope(null)} />}
			{mobileMoreOpen && <MobileMoreSheet open onClose={() => setMobileMoreOpen(false)} />}
			{mobileQuickOpen && <MobileQuickSheet open onClose={() => setMobileQuickOpen(false)} />}
			{churchProfileId !== null && <ChurchProfileModal churchId={churchProfileId} onClose={() => setChurchProfileId(null)} />}
			{govProfileScope && <GovProfileModal scope={govProfileScope} onClose={() => setGovProfileScope(null)} />}
			{govNdScope && <GovNdModal scope={govNdScope} onClose={() => setGovNdScope(null)} />}
			{govEvent && <GovEventDetailModal event={govEvent} onClose={() => setGovEvent(null)} />}
			{govMemberDetail && (
				<GovMemberDetailModal
					scope={govMemberDetail.scope}
					member={govMemberDetail.member}
					onClose={() => setGovMemberDetail(null)}
					onEdit={(scope, member) => setGovTeamForm({ scope, member, defaultGroup: member.groupType })}
				/>
			)}
			{govTeamForm && <GovTeamFormModal request={govTeamForm} onClose={() => setGovTeamForm(null)} />}
			{currentDrawer && (
				<RecordDetailDrawer
					current={currentDrawer}
					canGoBack={drawerStack.length > 1}
					onBack={() => setDrawerStack((prev) => prev.slice(0, -1))}
					onInspectRecord={(type, code) => setDrawerStack((prev) => [...prev, { view: 'record', type, code }])}
					onClose={() => setDrawerStack([])}
				/>
			)}
		</Suspense>
	);
}

class OverlaysBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };
	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}
	override componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error('[EEMTS React] OverlaysHost failed.', error, info.componentStack);
		maybeAutoRecover(error);
	}
	override render(): ReactNode {
		return this.state.failed ? (
			<div className="eemts-container tw-my-4">
				<RecoveryPanel title="Dialog host could not load" />
			</div>
		) : (
			this.props.children
		);
	}
}

/** Mounts the portal overlays host once on document.body (called by main.tsx). */
export function mountOverlays(doc: Document = document): Root {
	const host = doc.createElement('div');
	host.setAttribute('data-eemts-react-overlays', '');
	doc.body.appendChild(host);
	const root = createRoot(host);
	root.render(
		<StrictMode>
			<OverlaysBoundary>
				<OverlaysHost />
			</OverlaysBoundary>
		</StrictMode>,
	);
	return root;
}
