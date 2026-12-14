/**
 * React Workspace Greeting, Hero Action Row & Expandable Filter Tray (.eemts-greeting-bar).
 * Drives the backing #filter-* controls in state.js so RBAC cascades, URL deep-linking,
 * calendar jumps, and workspace fetches remain 100% consistent.
 * Includes mobile-only directional sticky filter bar (CLAUDE.md §3C).
 * 0 Bootstrap classes; 0 Bootstrap JS; strict BRAND_TOKENS.md compliance.
 */
import { Component, StrictMode, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Icon } from '../components/Icon';
import { tr } from '../i18n';
import { OWNED_CLASS, ROOT_ATTR } from '../mount';
import { Button } from '../ui';
import { useLegacyState } from '../useLegacyState';
import { deriveScopeInfo, OPEN_FILTERS_EVENT, useActivePortalTab } from './chromeHelpers';

interface SelectSnapshot {
	value: string;
	disabled: boolean;
	options: Array<{ value: string; label: string }>;
}

const EMPTY_SELECT: SelectSnapshot = { value: '', disabled: false, options: [] };

function readSelect(id: string): SelectSnapshot {
	const el = document.getElementById(id) as HTMLSelectElement | null;
	if (!el) return EMPTY_SELECT;
	return {
		value: el.value,
		disabled: el.disabled,
		options: Array.from(el.options).map((o) => ({ value: o.value, label: o.textContent || o.value })),
	};
}

function readInputVal(id: string): string {
	const el = document.getElementById(id) as HTMLInputElement | null;
	return el?.value || '';
}

function setBackingValue(id: string, value: string): void {
	const el = document.getElementById(id) as HTMLSelectElement | HTMLInputElement | null;
	if (!el) return;
	el.value = value;
	el.dispatchEvent(new Event('change', { bubbles: true }));
}

export function GreetingFilterBar() {
	const state = useLegacyState((s) => s);
	const activeTab = useActivePortalTab();
	const [drawerOpen, setDrawerOpen] = useState(false);
	const [newMenuOpen, setNewMenuOpen] = useState(false);
	const [resetSpinning, setResetSpinning] = useState(false);
	const [domTick, setDomTick] = useState(0);
	const [mobileSticky, setMobileSticky] = useState<'rest' | 'visible' | 'hidden'>('rest');
	const [stickyBottom, setStickyBottom] = useState<number>(0);
	const [pwaInstalled, setPwaInstalled] = useState<boolean>(() => {
		try {
			const legacyBtn = document.getElementById('btn-hero-install-app');
			if (legacyBtn && legacyBtn.style.display === 'none') return true;
			if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
			return localStorage.getItem('eemts_pwa_installed') === '1';
		} catch {
			return false;
		}
	});

	const rootRef = useRef<HTMLDivElement>(null);
	const sentinelRef = useRef<HTMLDivElement>(null);
	const filterWrapRef = useRef<HTMLDivElement>(null);
	const newMenuRef = useRef<HTMLDivElement>(null);

	// Re-snapshot hidden RBAC-populated selects and Install App visibility whenever legacy mutates them
	useEffect(() => {
		const ids = ['filter-continent', 'filter-region', 'filter-nation', 'filter-program', 'filter-year'];
		const obs = new MutationObserver(() => setDomTick((t) => t + 1));
		for (const id of ids) {
			const el = document.getElementById(id);
			if (el) obs.observe(el, { childList: true, attributes: true, attributeFilter: ['disabled'] });
		}
		const installBtn = document.getElementById('btn-hero-install-app');
		const installObs = installBtn
			? new MutationObserver(() => {
					setPwaInstalled(installBtn.style.display === 'none');
				})
			: null;
		if (installBtn && installObs) {
			installObs.observe(installBtn, { attributes: true, attributeFilter: ['style'] });
		}
		const onInstalled = () => setPwaInstalled(true);
		const onBeforeInstall = () => setPwaInstalled(false);
		window.addEventListener('appinstalled', onInstalled);
		window.addEventListener('beforeinstallprompt', onBeforeInstall);
		return () => {
			obs.disconnect();
			installObs?.disconnect();
			window.removeEventListener('appinstalled', onInstalled);
			window.removeEventListener('beforeinstallprompt', onBeforeInstall);
		};
	}, []);

	// Listen for StickyScopeBar "Filters ↑" open requests
	useEffect(() => {
		const onOpen = () => setDrawerOpen(true);
		window.addEventListener(OPEN_FILTERS_EVENT, onOpen);
		return () => window.removeEventListener(OPEN_FILTERS_EVENT, onOpen);
	}, []);

	// Close drawer or New Record menu on outside click / Escape
	useEffect(() => {
		if (!drawerOpen && !newMenuOpen) return;
		const onDown = (ev: MouseEvent) => {
			const target = ev.target as Node;
			if (newMenuOpen && newMenuRef.current && !newMenuRef.current.contains(target)) {
				setNewMenuOpen(false);
			}
			if (drawerOpen && rootRef.current && !rootRef.current.contains(target)) {
				setDrawerOpen(false);
			}
		};
		const onKey = (ev: KeyboardEvent) => {
			if (ev.key === 'Escape') {
				setDrawerOpen(false);
				setNewMenuOpen(false);
			}
		};
		document.addEventListener('mousedown', onDown);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('mousedown', onDown);
			document.removeEventListener('keydown', onKey);
		};
	}, [drawerOpen, newMenuOpen]);

	// Mobile-only directional sticky filter bar (CLAUDE.md §3C: <768px, multi-nation scope, eligible tabs)
	useEffect(() => {
		let lastY = window.scrollY || 0;
		let topbarH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--eemts-topbar-h')) || 66;
		let rafId = 0;
		const eligibleTabs = new Set(['analytics', 'workshops', 'implementations', 'restocks']);

		const sync = () => {
			const curY = Math.max(0, window.scrollY || 0);
			const isMultiNation = String(state.activeNation || 'ALL_REGION') === 'ALL_REGION';
			if (window.innerWidth >= 768 || !isMultiNation || !eligibleTabs.has(activeTab)) {
				setMobileSticky('rest');
				lastY = curY;
				return;
			}
			const sentinel = sentinelRef.current;
			if (!sentinel) return;
			const pastRest = sentinel.getBoundingClientRect().top < topbarH - 6;
			if (!pastRest) {
				setMobileSticky('rest');
			} else if (drawerOpen || curY > lastY + 4) {
				setMobileSticky('visible');
				const rect = filterWrapRef.current?.getBoundingClientRect();
				if (rect) setStickyBottom(Math.round(rect.bottom));
			} else if (curY < lastY - 4) {
				setMobileSticky('hidden');
			}
			lastY = curY;
		};

		const onScroll = () => {
			if (rafId) return;
			rafId = window.requestAnimationFrame(() => {
				rafId = 0;
				sync();
			});
		};

		const onResize = () => {
			topbarH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--eemts-topbar-h')) || 66;
			onScroll();
		};

		sync();
		window.addEventListener('scroll', onScroll, { passive: true });
		window.addEventListener('resize', onResize, { passive: true });
		return () => {
			if (rafId) window.cancelAnimationFrame(rafId);
			window.removeEventListener('scroll', onScroll);
			window.removeEventListener('resize', onResize);
		};
	}, [activeTab, state.activeNation, drawerOpen]);

	void domTick;
	const contSel = readSelect('filter-continent');
	const regSel = readSelect('filter-region');
	const natSel = readSelect('filter-nation');
	const progSel = readSelect('filter-program');
	const yearSel = readSelect('filter-year');
	const dateFrom = String(state.dateFrom ?? readInputVal('filter-date-from'));
	const dateTo = String(state.dateTo ?? readInputVal('filter-date-to'));

	const ctx = (state.context ?? {}) as Record<string, unknown>;
	const firstName = String(ctx.name || 'Leader').trim().split(/\s+/)[0] || 'Leader';
	const canEnter = Boolean(ctx.canEnterRecords || ctx.isAdmin);
	const hr = new Date().getHours();
	const salutation = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';

	const scope = deriveScopeInfo(state);
	const isDashboardTab = activeTab === 'analytics';
	const hideFilterBar = activeTab === 'restocks' || activeTab === 'stories' || activeTab === 'calendar';

	const activeProgLogo = (() => {
		const pid = Number(state.activeProgramId || 0);
		if (!pid) return '';
		const p = (state.programs || []).find((x) => Number(x.id) === pid);
		return String(p?.logo_url || '');
	})();

	const isStuck = mobileSticky !== 'rest';
	const wrapStickyCls =
		mobileSticky === 'visible'
			? ' is-mobile-stuck is-sticky-visible'
			: mobileSticky === 'hidden'
				? ' is-mobile-stuck is-sticky-hidden'
				: '';

	const handleResetAll = () => {
		const btn = document.querySelector<HTMLElement>('#btn-reset-all-filters');
		if (btn) btn.click();
		setDomTick((t) => t + 1);
	};

	const handleResetDates = () => {
		setResetSpinning(true);
		window.setTimeout(() => setResetSpinning(false), 450);
		const btn = document.querySelector<HTMLElement>('#btn-reset-dates');
		if (btn) btn.click();
		setDomTick((t) => t + 1);
	};

	const handleInstallApp = () => {
		document.querySelector<HTMLElement>('#btn-hero-install-app')?.click();
	};

	const handleAddWorkshop = () => {
		setNewMenuOpen(false);
		if (window.EEMTS_Modals?.openWorkshopModal) {
			window.EEMTS_Modals.openWorkshopModal(null, state.activeProgramId, state.activeNation);
		} else {
			document.querySelector<HTMLElement>('#btn-hero-add-ws')?.click();
		}
	};

	const handleAddImplementation = () => {
		setNewMenuOpen(false);
		if (window.EEMTS_Modals?.openImplementationModal) {
			window.EEMTS_Modals.openImplementationModal(null, state.activeProgramId, state.activeNation);
		} else {
			document.querySelector<HTMLElement>('#btn-hero-add-impl')?.click();
		}
	};

	return (
		<div ref={rootRef} className="eemts-rx-greeting">
			{isDashboardTab && (
				<h1 className="eemts-greeting-title tw-mb-3" translate="no">
					{salutation}, {firstName}!
				</h1>
			)}

			<div ref={sentinelRef} aria-hidden="true" style={{ height: 1, marginBottom: -1, pointerEvents: 'none' }} />

			<div className="eemts-hero-action-row">
				{/* Left: General Filter Button + Reset */}
				{!hideFilterBar ? (
					<div
						ref={filterWrapRef}
						data-eemts-react-filter-bar="1"
						className={`eemts-filter-bar-wrap${wrapStickyCls}${drawerOpen ? ' is-drawer-open' : ''}`}
					>
						<div className="tw-flex tw-items-center tw-gap-2 tw-flex-nowrap">
							<button
								type="button"
								className={`eemts-ui-btn eemts-filter-toggle-btn tw-font-semibold tw-inline-flex tw-items-center tw-gap-2${drawerOpen ? ' is-open' : ''}`}
								aria-expanded={drawerOpen}
								onClick={() => {
									setDrawerOpen((o) => !o);
									const haptic = window.EEMTS_UI?.haptic as ((k: string) => void) | undefined;
									if (typeof haptic === 'function') haptic('tap');
								}}
							>
								<Icon name="slidersHorizontal" />
								<span>Filters</span>
								<span className="eemts-filter-scope-tag">
									{scope.scopeLabel} · {scope.programLabel}
								</span>
								{scope.activeFilterCount > 0 && (
									<span className="eemts-soft-badge eemts-tabular">{scope.activeFilterCount}</span>
								)}
								<Icon name="chevronDown" className="eemts-icon-xs eemts-filter-chevron" />
							</button>

							{scope.activeFilterCount > 0 && (
								<Button size="sm" variant="outline" className="tw-shrink-0" title="Reset all filters" onClick={handleResetAll}>
									<Icon name="x" />
									<span>Reset</span>
								</Button>
							)}
						</div>
					</div>
				) : (
					<div />
				)}

				{/* Right: Stationary Hero Action Buttons */}
				<div className="tw-flex tw-items-center tw-gap-2 tw-flex-nowrap">
					{!pwaInstalled && (
						<Button variant="light-blue" className="eemts-hero-cta-btn" onClick={handleInstallApp}>
							<Icon name="download" className="eemts-icon-sm" />
							<span>Install App</span>
						</Button>
					)}

					{canEnter && (
						<div className="eemts-ui-menu-anchor" ref={newMenuRef}>
							<Button
								variant="primary"
								className="eemts-hero-cta-btn eemts-ui-caret"
								aria-expanded={newMenuOpen}
								onClick={() => setNewMenuOpen((o) => !o)}
							>
								<Icon name="plus" className="eemts-icon-sm" />
								<span>{tr('New Record')}</span>
							</Button>
							{newMenuOpen && (
								<ul className="eemts-ui-menu is-end is-open eemts-dropdown-menu">
									<li>
										<button
											type="button"
											className="eemts-ui-menu-item tw-flex tw-items-center tw-gap-2 tw-py-2 tw-font-semibold"
											onClick={handleAddWorkshop}
										>
											<Icon name="calendarPlus" className="eemts-icon-xs eemts-text-blue" />
											<span>{tr('Add Workshop')}</span>
										</button>
									</li>
									<li>
										<button
											type="button"
											className="eemts-ui-menu-item tw-flex tw-items-center tw-gap-2 tw-py-2 tw-font-semibold"
											onClick={handleAddImplementation}
										>
											<Icon name="church" className="eemts-icon-xs eemts-text-green" />
											<span>{tr('Add Implementation')}</span>
										</button>
									</li>
								</ul>
							)}
						</div>
					)}
				</div>
			</div>

			{/* Progressive Disclosure Expandable Filter Tray */}
			<div
				className={`eemts-filter-drawer${drawerOpen ? ' is-open' : ''}`}
				aria-hidden={!drawerOpen}
				style={
					drawerOpen && isStuck
						? { position: 'fixed', top: stickyBottom || 66, left: 0, right: 0, zIndex: 1024 }
						: undefined
				}
			>
				<div className="eemts-filter-drawer-inner">
					<div className="eemts-filter-strip tw-pt-3">
						<div className="eemts-filter-pill">
							<Icon name="globe" className="eemts-icon-xs eemts-text-blue tw-shrink-0" />
							<span className="eemts-fp-lbl">Continent</span>
							<select
								className="eemts-fp-select"
								aria-label="Continent"
								value={contSel.value || state.activeContinent || 'ALL_GLOBAL'}
								disabled={contSel.disabled}
								onChange={(e) => {
									setBackingValue('filter-continent', e.target.value);
									setDomTick((t) => t + 1);
								}}
							>
								{contSel.options.length > 0 ? (
									contSel.options.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))
								) : (
									<option value="ALL_GLOBAL">All Continents</option>
								)}
							</select>
						</div>

						<div className="eemts-filter-pill">
							<span className="eemts-fp-lbl">Region</span>
							<select
								className="eemts-fp-select"
								aria-label="Region"
								value={regSel.value || state.activeRegion || 'ALL_CONTINENT'}
								disabled={regSel.disabled}
								onChange={(e) => {
									setBackingValue('filter-region', e.target.value);
									setDomTick((t) => t + 1);
								}}
							>
								{regSel.options.length > 0 ? (
									regSel.options.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))
								) : (
									<option value="ALL_CONTINENT">All Regions</option>
								)}
							</select>
						</div>

						<div className="eemts-filter-pill">
							<span className="eemts-fp-lbl">Nation</span>
							<select
								className="eemts-fp-select"
								aria-label="Nation"
								value={natSel.value || state.activeNation || 'ALL_REGION'}
								disabled={natSel.disabled}
								onChange={(e) => {
									setBackingValue('filter-nation', e.target.value);
									setDomTick((t) => t + 1);
								}}
							>
								{natSel.options.length > 0 ? (
									natSel.options.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))
								) : (
									<option value="ALL_REGION">All Nations</option>
								)}
							</select>
						</div>

						<div className="eemts-filter-pill eemts-filter-pill-accent">
							{activeProgLogo && (
								<img src={activeProgLogo} alt="" loading="lazy" decoding="async" style={{ height: 16, width: 'auto', borderRadius: 4 }} />
							)}
							<span className="eemts-fp-lbl">Program</span>
							<select
								className="eemts-fp-select tw-font-semibold"
								aria-label="Training Program"
								value={progSel.value || String(state.activeProgramId || 0)}
								disabled={progSel.disabled}
								onChange={(e) => {
									setBackingValue('filter-program', e.target.value);
									setDomTick((t) => t + 1);
								}}
							>
								{progSel.options.length > 0 ? (
									progSel.options.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))
								) : (
									<option value="0">All Programs</option>
								)}
							</select>
						</div>

						<div className="eemts-filter-pill">
							<span className="eemts-fp-lbl">Year</span>
							<select
								className="eemts-fp-select"
								aria-label="Year"
								value={yearSel.value || state.activeYear || 'ALL'}
								onChange={(e) => {
									setBackingValue('filter-year', e.target.value);
									setDomTick((t) => t + 1);
								}}
							>
								{yearSel.options.length > 0 ? (
									yearSel.options.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))
								) : (
									<option value="ALL">{tr('All Years')}</option>
								)}
							</select>
						</div>

						<div className="eemts-filter-pill eemts-filter-pill-range">
							<span className="eemts-fp-lbl">Range</span>
							<input
								type="date"
								className="eemts-fp-date"
								aria-label="From Date"
								value={dateFrom}
								onChange={(e) => {
									setBackingValue('filter-date-from', e.target.value);
									setDomTick((t) => t + 1);
								}}
							/>
							<span className="tw-text-eemts-muted eemts-ui-small">–</span>
							<input
								type="date"
								className="eemts-fp-date"
								aria-label="To Date"
								value={dateTo}
								onChange={(e) => {
									setBackingValue('filter-date-to', e.target.value);
									setDomTick((t) => t + 1);
								}}
							/>
							<button
								type="button"
								className={`eemts-fp-reset${resetSpinning ? ' is-spinning' : ''}`}
								title="Reset dates"
								aria-label="Reset dates"
								onClick={handleResetDates}
							>
								<Icon name="rotateCcw" />
							</button>
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}

class GreetingBoundary extends Component<{ hostEl: HTMLElement; children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };
	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}
	override componentDidCatch(error: Error, info: ErrorInfo): void {
		this.props.hostEl.classList.remove(OWNED_CLASS);
		console.error('[EEMTS React] GreetingFilterBar failed; showing legacy filter bar instead.', error, info.componentStack);
	}
	override render(): ReactNode {
		return this.state.failed ? null : this.props.children;
	}
}

export function mountGreetingFilterBar(doc: Document = document): Root | null {
	const bar = doc.querySelector<HTMLElement>('.eemts-greeting-bar');
	if (!bar) return null;
	let host = bar.querySelector<HTMLElement>(`:scope > [${ROOT_ATTR}="greeting-filter-bar"]`);
	if (!host) {
		host = doc.createElement('div');
		host.setAttribute(ROOT_ATTR, 'greeting-filter-bar');
		bar.prepend(host);
	}
	bar.classList.add(OWNED_CLASS);
	const root = createRoot(host);
	root.render(
		<StrictMode>
			<GreetingBoundary hostEl={bar}>
				<GreetingFilterBar />
			</GreetingBoundary>
		</StrictMode>,
	);
	return root;
}
