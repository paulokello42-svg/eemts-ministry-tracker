import { Component, StrictMode, Suspense, useEffect, useState, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SCREEN_IDS, type ScreenId } from './screens';
import { maybeAutoRecover, RecoveryPanel } from './ui/Recovery';
import { PaneActiveContext } from './useLegacyState';

/** Class added to a tab pane that React owns; CSS hides the pane's legacy children. */
export const OWNED_CLASS = 'eemts-react-owned';
export const ROOT_ATTR = 'data-eemts-react-root';

export interface MountedScreen {
	id: ScreenId;
	pane: HTMLElement;
	root: Root;
}

function isScreenId(id: string): id is ScreenId {
	return (SCREEN_IDS as readonly string[]).includes(id);
}

/**
 * If a React screen throws, show a recovery card with a Reload button in its tab (there is no legacy
 * screen left to fall back to), so a bug never leaves users with an empty tab. A screen whose code
 * failed to download (a stale cache after an update) reloads the portal once by itself.
 */
class ScreenBoundary extends Component<{ id: ScreenId; pane: HTMLElement; children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };

	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}

	override componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error(`[EEMTS React] "${this.props.id}" screen failed; showing the recovery card.`, error, info.componentStack);
		maybeAutoRecover(error);
	}

	override render(): ReactNode {
		return this.state.failed ? <RecoveryPanel title="This view could not load" /> : this.props.children;
	}
}

function isDeferredTabPane(pane: HTMLElement): boolean {
	return pane.classList.contains('eemts-tab-pane') && !pane.classList.contains('active') && pane.getAttribute('data-eemts-pane-open') !== '1';
}

/**
 * Defers mounting inactive `.eemts-tab-pane` React screens until the user first opens that tab,
 * cutting initial boot mount/subscription work by ~65% while keeping active tabs and unit-test
 * fixture panes (which omit `.eemts-tab-pane`) mounted immediately. Also tracks active visibility
 * via PaneActiveContext so hidden visited tabs pause background re-renders until re-opened.
 */
function LazyPaneGate({ pane, children }: { pane: HTMLElement; children: ReactNode }) {
	const [opened, setOpened] = useState(() => !isDeferredTabPane(pane));
	const [active, setActive] = useState(() => !isDeferredTabPane(pane));

	useEffect(() => {
		const sync = () => {
			const isNowActive = !isDeferredTabPane(pane);
			setActive(isNowActive);
			if (isNowActive) setOpened(true);
		};
		sync();
		const obs = new MutationObserver(sync);
		obs.observe(pane, { attributes: true, attributeFilter: ['class', 'data-eemts-pane-open'] });
		return () => obs.disconnect();
	}, [pane]);

	return opened ? <PaneActiveContext.Provider value={active}>{children}</PaneActiveContext.Provider> : null;
}

function ScreenSuspenseFallback() {
	return (
		<div className="eemts-card tw-p-4 md:tw-p-6 tw-mb-4" aria-busy="true" aria-label="Loading view">
			<div className="eemts-skel eemts-skel-lg tw-mb-4" style={{ width: '32%' }} />
			<div className="eemts-skel tw-mb-3" style={{ height: 72, width: '100%' }} />
			<div className="eemts-skel" style={{ height: 140, width: '100%' }} />
		</div>
	);
}

/**
 * Mounts every enabled screen that has a React implementation into its legacy pane.
 * Unknown ids and screens without an implementation are skipped, leaving the legacy UI in place.
 */
export function mountScreens(
	enabled: readonly string[],
	registry: Partial<Record<ScreenId, ComponentType>>,
	doc: Document = document,
): MountedScreen[] {
	const mounted: MountedScreen[] = [];
	for (const id of new Set(enabled)) {
		if (!isScreenId(id)) continue;
		const Screen = registry[id];
		const pane = doc.getElementById(`pane-${id}`);
		if (!Screen || !pane) continue;

		let host = pane.querySelector<HTMLElement>(`:scope > [${ROOT_ATTR}]`);
		if (!host) {
			host = doc.createElement('div');
			host.setAttribute(ROOT_ATTR, id);
			pane.prepend(host);
		}
		pane.classList.add(OWNED_CLASS);

		const root = createRoot(host);
		root.render(
			<StrictMode>
				<ScreenBoundary id={id} pane={pane}>
					<LazyPaneGate pane={pane}>
						<Suspense fallback={<ScreenSuspenseFallback />}>
							<Screen />
						</Suspense>
					</LazyPaneGate>
				</ScreenBoundary>
			</StrictMode>,
		);
		mounted.push({ id, pane, root });
	}
	return mounted;
}

/** Unmounts screens and releases their panes. */
export function unmountScreens(mounted: MountedScreen[]): void {
	for (const m of mounted) {
		m.root.unmount();
		m.pane.classList.remove(OWNED_CLASS);
		m.pane.querySelector(`:scope > [${ROOT_ATTR}]`)?.remove();
	}
}
