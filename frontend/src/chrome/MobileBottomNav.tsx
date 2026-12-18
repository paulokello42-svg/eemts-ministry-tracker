/**
 * React Sticky Mobile Bottom Navigation Bar (#eemts-mobile-bottom-nav, <= 768px).
 * Five thumb-zone slots: Dashboard, Workshops, + New (role-gated), Impl., and More (with
 * live pending restocks badge). Opens native React MobileQuickSheet and MobileMoreSheet.
 * 0 Bootstrap classes; strict BRAND_TOKENS.md compliance.
 */
import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Icon } from '../components/Icon';
import { tr, useLocaleVersion } from '../i18n';
import { OWNED_CLASS, ROOT_ATTR } from '../mount';
import { showPortalTabByPaneId } from '../overlays/chromeController';
import { maybeAutoRecover, RecoveryPanel } from '../ui/Recovery';
import { useLegacyState } from '../useLegacyState';
import { canAccessNationHub, countPendingRestocks, useActivePortalTab, type PortalTabId } from './chromeHelpers';

const MORE_TABS = new Set<PortalTabId>(['calendar', 'restocks', 'stories', 'admin']);

export function MobileBottomNav() {
	useLocaleVersion();
	const state = useLegacyState((s) => s);
	const activeTab = useActivePortalTab();

	const ctx = (state.context ?? {}) as Record<string, unknown>;
	const commsNations = Array.isArray(ctx.nationalCommsNations) ? ctx.nationalCommsNations : [];
	const canQuick = Boolean(
		ctx.canEnterRecords ||
			ctx.canRequestBooks ||
			ctx.canRequestHfkRestock ||
			ctx.isAdmin ||
			ctx.isNationalComms ||
			commsNations.length > 0,
	);
	const pendingRestocks = canAccessNationHub(state.context) ? countPendingRestocks(state) : 0;
	const moreActive = MORE_TABS.has(activeTab);

	const goTab = (paneId: PortalTabId) => {
		showPortalTabByPaneId(paneId);
		window.scrollTo({ top: 0, behavior: 'auto' });
	};

	return (
		<>
			<button
				type="button"
				className={`eemts-mbn-item${activeTab === 'analytics' ? ' active' : ''}`}
				aria-current={activeTab === 'analytics' ? 'page' : undefined}
				onClick={() => goTab('analytics')}
			>
				<Icon name="layoutDashboard" className="eemts-mbn-icon" />
				<span>{tr('MobileNav:Dashboard')}</span>
			</button>

			<button
				type="button"
				className={`eemts-mbn-item${activeTab === 'workshops' ? ' active' : ''}`}
				aria-current={activeTab === 'workshops' ? 'page' : undefined}
				onClick={() => goTab('workshops')}
			>
				<Icon name="presentation" className="eemts-mbn-icon" />
				<span>{tr('MobileNav:Workshops')}</span>
			</button>

			{canQuick && (
				<button
					type="button"
					className="eemts-mbn-item eemts-mbn-quick"
					aria-haspopup="dialog"
					aria-label={tr('New record or request')}
					onClick={() => window.EEMTS_ReactOverlays?.openMobileQuick?.()}
				>
					<span className="eemts-mbn-quick-disc" aria-hidden="true">
						<Icon name="plus" className="eemts-mbn-quick-icon" />
					</span>
					<span>{tr('New')}</span>
				</button>
			)}

			<button
				type="button"
				className={`eemts-mbn-item${activeTab === 'implementations' ? ' active' : ''}`}
				aria-current={activeTab === 'implementations' ? 'page' : undefined}
				onClick={() => goTab('implementations')}
			>
				<Icon name="building" className="eemts-mbn-icon" />
				<span>{tr('Impl.')}</span>
			</button>

			<button
				type="button"
				data-eemts-react-mobile-more="1"
				className={`eemts-mbn-item eemts-mbn-more${moreActive ? ' active' : ''}`}
				aria-haspopup="dialog"
				aria-current={moreActive ? 'page' : undefined}
				aria-label={pendingRestocks > 0 ? `${tr('More')}: ${pendingRestocks} ${tr('pending restock request(s)')}` : tr('More')}
				onClick={() => window.EEMTS_ReactOverlays?.openMobileMore?.()}
			>
				<Icon name="moreHorizontal" className="eemts-mbn-icon" />
				<span>{tr('More')}</span>
				{pendingRestocks > 0 && (
					<span className="eemts-mbn-badge eemts-tabular">{pendingRestocks}</span>
				)}
			</button>
		</>
	);
}

class MobileNavBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };
	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}
	override componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error('[EEMTS React] MobileBottomNav failed.', error, info.componentStack);
		maybeAutoRecover(error);
	}
	override render(): ReactNode {
		return this.state.failed ? <RecoveryPanel title="Mobile menu bar could not load" /> : this.props.children;
	}
}

export function mountMobileBottomNav(doc: Document = document): Root | null {
	const nav = doc.getElementById('eemts-mobile-bottom-nav');
	if (!nav) return null;
	let host = nav.querySelector<HTMLElement>(`:scope > [${ROOT_ATTR}="mobile-nav"]`);
	if (!host) {
		host = doc.createElement('div');
		host.setAttribute(ROOT_ATTR, 'mobile-nav');
		host.className = 'tw-contents';
		nav.prepend(host);
	}
	nav.classList.add(OWNED_CLASS);
	const root = createRoot(host);
	root.render(
		<StrictMode>
			<MobileNavBoundary>
				<MobileBottomNav />
			</MobileNavBoundary>
		</StrictMode>,
	);
	return root;
}
