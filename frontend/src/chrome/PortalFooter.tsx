/**
 * React Workspace Footer (#eemts-portal-footer).
 * 0 Bootstrap classes; opens React PolicyModal directly without Bootstrap JS.
 */
import { Component, StrictMode, useMemo, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OWNED_CLASS, ROOT_ATTR } from '../mount';
import { Button } from '../ui';
import { readFooterAuthorFallback } from './chromeHelpers';

export function PortalFooter({ author }: { author?: string }) {
	const orgName = window.EEMTS_CONFIG?.orgName || 'Evangelism Explosion International';
	const portalTitle = window.EEMTS_CONFIG?.portalTitle || 'EE Ministry Tracking System';
	const version = window.EEMTS_CONFIG?.version || '';
	const developedBy = useMemo(() => author || readFooterAuthorFallback(), [author]);

	return (
		<div className="eemts-container eemts-footer-inner eemts-rx-footer">
			<span>
				{orgName} — {portalTitle}
			</span>
			<span className="eemts-footer-meta">
				<Button
					size="sm"
					variant="link"
					className="tw-p-0 tw-me-2 tw-no-underline tw-font-semibold"
					onClick={() => window.EEMTS_ReactOverlays?.openPolicy?.()}
				>
					Terms, Privacy &amp; Safeguarding
				</Button>
				{version ? <> · Version {version}</> : null} · Developed by {developedBy}
			</span>
		</div>
	);
}

class FooterBoundary extends Component<{ hostEl: HTMLElement; children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };
	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}
	override componentDidCatch(error: Error, info: ErrorInfo): void {
		this.props.hostEl.classList.remove(OWNED_CLASS);
		console.error('[EEMTS React] PortalFooter failed; showing legacy footer instead.', error, info.componentStack);
	}
	override render(): ReactNode {
		return this.state.failed ? null : this.props.children;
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
			<FooterBoundary hostEl={footer}>
				<PortalFooter author={author} />
			</FooterBoundary>
		</StrictMode>,
	);
	return root;
}
