/**
 * React Persistent Sticky Scope & Period Bar (#eemts-sticky-scope-bar).
 * Appears smoothly when the user scrolls past the main filter strip (never doubling the
 * mobile directional sticky filter bar), and lets users jump straight back to Filters.
 * 0 Bootstrap classes; strict BRAND_TOKENS.md compliance.
 */
import { Component, StrictMode, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Icon } from '../components/Icon';
import { OWNED_CLASS, ROOT_ATTR } from '../mount';
import { Button } from '../ui';
import { useLegacyState } from '../useLegacyState';
import { deriveScopeInfo, OPEN_FILTERS_EVENT, useActivePortalTab } from './chromeHelpers';

const HIDDEN_TABS = new Set(['restocks', 'calendar', 'stories', 'admin']);

export function StickyScopeBar() {
	const state = useLegacyState((s) => s);
	const activeTab = useActivePortalTab();
	const scope = deriveScopeInfo(state);

	useEffect(() => {
		const bar = document.getElementById('eemts-sticky-scope-bar');
		if (!bar) return;

		let topbarH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--eemts-topbar-h')) || 66;
		let rafId = 0;

		const setDisplay = (next: 'block' | 'none') => {
			if (bar.style.display !== next) bar.style.display = next;
		};

		const syncVisibility = () => {
			const filterWrap =
				document.querySelector<HTMLElement>('[data-eemts-react-filter-bar]') ||
				document.getElementById('eemts-main-filter-bar-wrap');
			const filterStuck = Boolean(filterWrap?.classList.contains('is-mobile-stuck'));
			if (HIDDEN_TABS.has(activeTab) || filterStuck || !filterWrap || filterWrap.offsetParent === null) {
				setDisplay('none');
				return;
			}
			const rect = filterWrap.getBoundingClientRect();
			setDisplay(rect.bottom < topbarH ? 'block' : 'none');
		};

		const onScroll = () => {
			if (rafId) return;
			rafId = window.requestAnimationFrame(() => {
				rafId = 0;
				syncVisibility();
			});
		};

		const onResize = () => {
			topbarH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--eemts-topbar-h')) || 66;
			onScroll();
		};

		syncVisibility();
		window.addEventListener('scroll', onScroll, { passive: true });
		window.addEventListener('resize', onResize, { passive: true });
		return () => {
			if (rafId) window.cancelAnimationFrame(rafId);
			window.removeEventListener('scroll', onScroll);
			window.removeEventListener('resize', onResize);
		};
	}, [activeTab]);

	const handleJumpFilters = () => {
		const target =
			document.querySelector<HTMLElement>('[data-eemts-react-filter-bar]') ||
			document.getElementById('eemts-main-filter-bar-wrap');
		target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
		window.dispatchEvent(new CustomEvent(OPEN_FILTERS_EVENT));
	};

	return (
		<div className="tw-w-full tw-px-3 lg:tw-px-4 tw-flex tw-items-center tw-justify-between tw-gap-2 eemts-rx-sticky-scope">
			<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap">
				<span className="eemts-sticky-scope-pill">
					<Icon name="globe" className="eemts-icon-xs tw-me-1" />
					<strong>{scope.scopeLabel}</strong>
				</span>
				<span className="eemts-sticky-scope-pill is-accent">
					<Icon name="layers" className="eemts-icon-xs tw-me-1" />
					<span>{scope.programLabel}</span>
				</span>
				<span className="eemts-sticky-scope-pill">
					<Icon name="calendar" className="eemts-icon-xs tw-me-1" />
					<span>{scope.periodLabel}</span>
				</span>
			</div>
			<Button size="sm" variant="outline" className="tw-py-1 tw-px-3" onClick={handleJumpFilters}>
				<Icon name="slidersHorizontal" className="eemts-icon-xs tw-me-1" />
				<span>Filters ↑</span>
			</Button>
		</div>
	);
}

class StickyBoundary extends Component<{ hostEl: HTMLElement; children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };
	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}
	override componentDidCatch(error: Error, info: ErrorInfo): void {
		this.props.hostEl.classList.remove(OWNED_CLASS);
		console.error('[EEMTS React] StickyScopeBar failed; showing legacy sticky bar instead.', error, info.componentStack);
	}
	override render(): ReactNode {
		return this.state.failed ? null : this.props.children;
	}
}

export function mountStickyScopeBar(doc: Document = document): Root | null {
	const bar = doc.getElementById('eemts-sticky-scope-bar');
	if (!bar) return null;
	let host = bar.querySelector<HTMLElement>(`:scope > [${ROOT_ATTR}="sticky-scope-bar"]`);
	if (!host) {
		host = doc.createElement('div');
		host.setAttribute(ROOT_ATTR, 'sticky-scope-bar');
		bar.prepend(host);
	}
	bar.classList.add(OWNED_CLASS);
	const root = createRoot(host);
	root.render(
		<StrictMode>
			<StickyBoundary hostEl={bar}>
				<StickyScopeBar />
			</StickyBoundary>
		</StrictMode>,
	);
	return root;
}
