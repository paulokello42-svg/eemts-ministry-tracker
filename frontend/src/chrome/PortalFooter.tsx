/**
 * React Workspace Footer (#eemts-portal-footer).
 * 6.11.3: Zero dots between segments, 100% uniform typography (--ee-fs-xs), clean vertical dividers.
 */
import { Component, StrictMode, useMemo, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { tr, useLocaleVersion } from '../i18n';
import { OWNED_CLASS, ROOT_ATTR } from '../mount';
import { maybeAutoRecover, RecoveryPanel } from '../ui/Recovery';
import { readFooterAuthorFallback } from './chromeHelpers';

export function PortalFooter({ author }: { author?: string }) {
	useLocaleVersion();
	const orgName = window.EEMTS_CONFIG?.orgName || 'Evangelism Explosion International';
	const portalTitle = window.EEMTS_CONFIG?.portalTitle || 'EE Ministry Tracking System';
	const version = window.EEMTS_CONFIG?.version || '';
	const developedBy = useMemo(() => author || readFooterAuthorFallback(), [author]);
	const year = new Date().getUTCFullYear();

	return (
		<div className="eemts-container eemts-footer-inner eemts-rx-footer">
			<div className="eemts-footer-brand">
				<span className="eemts-footer-org">
					&copy; {year} {orgName}
				</span>
				<span className="eemts-footer-sep" aria-hidden="true" />
				<span className="eemts-footer-app">{tr(portalTitle)}</span>
			</div>
			<div className="eemts-footer-meta">
				<button
					type="button"
					className="eemts-footer-link"
					onClick={() => window.EEMTS_ReactOverlays?.openPolicy?.()}
				>
					{tr('Terms, Privacy & Safeguarding')}
				</button>
				{version ? (
					<>
						<span className="eemts-footer-sep" aria-hidden="true" />
						<span className="eemts-footer-item">
							{tr('Version')} {version}
						</span>
					</>
				) : null}
				<span className="eemts-footer-sep" aria-hidden="true" />
				<span className="eemts-footer-item">
					{tr('Developed by')} {developedBy}
				</span>
			</div>
		</div>
	);
}

class FooterBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };
	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}
	override componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error('[EEMTS React] PortalFooter failed.', error, info.componentStack);
		maybeAutoRecover(error);
	}
	override render(): ReactNode {
		if (this.state.failed) {
			return (
				<div className="eemts-container">
					<RecoveryPanel title={tr('Footer could not load')} />
				</div>
			);
		}
		return this.props.children;
	}
}

export function mountPortalFooter(doc: Document = document): Root | null {
	const footer = doc.getElementById('eemts-portal-footer');
	if (!footer) return null;
	const author = readFooterAuthorFallback();
	let host = footer.querySelector<HTMLElement>(`:scope > [${ROOT_ATTR}="portal-footer"]`);
	if (!host) {
		host = doc.createElement('div');
		host.setAttribute(ROOT_ATTR, 'portal-footer');
		footer.prepend(host);
	}
	footer.classList.add(OWNED_CLASS);
	const root = createRoot(host);
	root.render(
		<StrictMode>
			<FooterBoundary>
				<PortalFooter author={author} />
			</FooterBoundary>
		</StrictMode>,
	);
	return root;
}
