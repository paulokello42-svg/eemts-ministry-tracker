/**
 * React Workspace Greeting, Hero Action Row & Expandable Filter Tray (.eemts-greeting-bar).
 * Drives the backing #filter-* controls in state.js so RBAC cascades, URL deep-linking,
 * calendar jumps, and workspace fetches remain 100% consistent.
 * The filter row scrolls with the page on every device: it never sticks under the header (6.11.1).
 * 0 Bootstrap classes; 0 Bootstrap JS; strict BRAND_TOKENS.md compliance.
 */
import { Component, StrictMode, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Icon } from '../components/Icon';
import { useMenu } from '../components/useMenu';
import { tr, useLocaleVersion } from '../i18n';
import { OWNED_CLASS, ROOT_ATTR } from '../mount';
import { Button, DateField } from '../ui';
import { maybeAutoRecover, RecoveryPanel } from '../ui/Recovery';
import { useLegacyState } from '../useLegacyState';
import { deriveScopeInfo, useActivePortalTab } from './chromeHelpers';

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
	useLocaleVersion();
	const state = useLegacyState((s) => s);
	const activeTab = useActivePortalTab();
	const [drawerOpen, setDrawerOpen] = useState(false);
	const newMenu = useMenu();
	const [resetSpinning, setResetSpinning] = useState(false);
	const [domTick, setDomTick] = useState(0);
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
	const filterWrapRef = useRef<HTMLDivElement>(null);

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

	// Close the filter drawer on outside click / Escape (the New Record menu handles its own: useMenu).
	useEffect(() => {
		if (!drawerOpen) return;
		const onDown = (ev: MouseEvent) => {
			if (rootRef.current && !rootRef.current.contains(ev.target as Node)) setDrawerOpen(false);
		};
		const onKey = (ev: KeyboardEvent) => {
			if (ev.key === 'Escape') setDrawerOpen(false);
		};
		document.addEventListener('mousedown', onDown);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('mousedown', onDown);
			document.removeEventListener('keydown', onKey);
		};
	}, [drawerOpen]);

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
	const commsNations = Array.isArray(ctx.nationalCommsNations) ? ctx.nationalCommsNations : [];
	const canStory = Boolean(canEnter || ctx.isNationalComms || commsNations.length > 0);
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
		if (window.EEMTS_Modals?.openWorkshopModal) {
			window.EEMTS_Modals.openWorkshopModal(null, state.activeProgramId, state.activeNation);
		} else {
			document.querySelector<HTMLElement>('#btn-hero-add-ws')?.click();
		}
	};

	const handleAddImplementation = () => {
		if (window.EEMTS_Modals?.openImplementationModal) {
			window.EEMTS_Modals.openImplementationModal(null, state.activeProgramId, state.activeNation);
		} else {
			document.querySelector<HTMLElement>('#btn-hero-add-impl')?.click();
		}
	};

	const handleNewStory = () => {
		const activeNation = String(state.activeNation || '');
		window.EEMTS_ReactForms?.openStandaloneStory?.({
			nation: activeNation && activeNation !== 'ALL_REGION' && activeNation !== 'ALL' ? activeNation : undefined,
			programId: state.activeProgramId || 0,
		});
	};

	return (
		<div ref={rootRef} className="eemts-rx-greeting">
			{isDashboardTab && (
				<h1 className="eemts-greeting-title tw-mb-3">
					{tr(salutation)}, <span translate="no">{firstName}</span>!
				</h1>
			)}

			<div className="eemts-hero-action-row">
				{/* Left: General Filter Button + Reset */}
				{!hideFilterBar ? (
					<div
						ref={filterWrapRef}
						data-eemts-react-filter-bar="1"
						className={`eemts-filter-bar-wrap${drawerOpen ? ' is-drawer-open' : ''}`}
					>
						<div className="eemts-filter-bar-inner tw-flex tw-items-center tw-gap-2 tw-flex-nowrap">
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
								<span className="eemts-filter-toggle-label">{tr('Filters')}</span>
								<span className="eemts-filter-scope-tag">
									{scope.scopeLabel === 'Global' ? tr('Global') : scope.scopeLabel} ·{' '}
									{scope.programLabel === 'All Programs' ? tr('All Programs') : scope.programLabel}
								</span>
								{scope.activeFilterCount > 0 && (
									<span className="eemts-soft-badge eemts-tabular">{scope.activeFilterCount}</span>
								)}
								<Icon name="chevronDown" className="eemts-icon-xs eemts-filter-chevron" />
							</button>

							{scope.activeFilterCount > 0 && (
								<Button size="sm" variant="outline" className="eemts-filter-reset-btn tw-shrink-0" title={tr('Reset all filters')} onClick={handleResetAll}>
									<Icon name="x" />
									<span className="eemts-hero-cta-label">{tr('Reset')}</span>
								</Button>
							)}
						</div>
					</div>
				) : (
					<div />
				)}

				{/* Right: Stationary Hero Action Buttons */}
				<div className="eemts-hero-actions tw-flex tw-items-center tw-gap-2 tw-flex-nowrap">
					{!pwaInstalled && (
						<Button variant="light-blue" className="eemts-hero-cta-btn eemts-hero-install-btn" title={tr('Install App')} onClick={handleInstallApp}>
							<Icon name="download" className="eemts-icon-sm" />
							<span className="eemts-hero-cta-label">{tr('Install App')}</span>
						</Button>
					)}

					{canStory && (
						<div className="eemts-ui-menu-anchor" ref={newMenu.anchorRef}>
							<Button {...newMenu.triggerProps} variant="primary" className="eemts-hero-cta-btn eemts-hero-new-btn eemts-ui-caret">
								<Icon name="plus" className="eemts-icon-sm" />
								<span className="eemts-hero-cta-label is-long">{tr('New Record')}</span>
								<span className="eemts-hero-cta-label is-short" aria-hidden="true">{tr('New')}</span>
							</Button>
							{newMenu.open && (
								<ul {...newMenu.menuProps} aria-label={tr('New Record')} className="eemts-ui-menu is-end is-open eemts-dropdown-menu">
									{canEnter && (
										<>
											<li role="none">
												<button
													type="button"
													{...newMenu.itemProps()}
													className="eemts-ui-menu-item tw-flex tw-items-center tw-gap-2 tw-py-2 tw-font-semibold"
													onClick={newMenu.select(handleAddWorkshop)}
												>
													<Icon name="calendarPlus" className="eemts-icon-xs eemts-text-blue" />
													<span>{tr('Add Workshop')}</span>
												</button>
											</li>
											<li role="none">
												<button
													type="button"
													{...newMenu.itemProps()}
													className="eemts-ui-menu-item tw-flex tw-items-center tw-gap-2 tw-py-2 tw-font-semibold"
													onClick={newMenu.select(handleAddImplementation)}
												>
													<Icon name="church" className="eemts-icon-xs tw-text-eemts-green" />
													<span>{tr('Add Implementation')}</span>
												</button>
											</li>
										</>
									)}
									<li role="none">
										<button
											type="button"
											{...newMenu.itemProps()}
											className="eemts-ui-menu-item tw-flex tw-items-center tw-gap-2 tw-py-2 tw-font-semibold"
											onClick={newMenu.select(handleNewStory)}
										>
											<Icon name="bookPlus" className="eemts-icon-xs tw-text-eemts-accent" />
											<span>{tr('New Field Story')}</span>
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
			>
				<div className="eemts-filter-drawer-inner">
					<div className="eemts-filter-card">
						<div className="eemts-filter-strip">
						<div className="eemts-filter-pill">
							<Icon name="globe" className="eemts-icon-xs eemts-text-blue tw-shrink-0" />
							<span className="eemts-fp-lbl">{tr('Continent')}</span>
							<select
								className="eemts-fp-select"
								aria-label={tr('Continent')}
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
											{o.value === 'ALL_GLOBAL' ? tr(o.label) : o.label}
										</option>
									))
								) : (
									<option value="ALL_GLOBAL">{tr('All Continents')}</option>
								)}
							</select>
						</div>

						<div className="eemts-filter-pill">
							<span className="eemts-fp-lbl">{tr('Region')}</span>
							<select
								className="eemts-fp-select"
								aria-label={tr('Region')}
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
											{o.value === 'ALL_CONTINENT' ? tr(o.label) : o.label}
										</option>
									))
								) : (
									<option value="ALL_CONTINENT">{tr('All Regions')}</option>
								)}
							</select>
						</div>

						<div className="eemts-filter-pill">
							<span className="eemts-fp-lbl">{tr('Nation')}</span>
							<select
								className="eemts-fp-select"
								aria-label={tr('Nation')}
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
											{o.value === 'ALL_REGION' ? tr(o.label) : o.label}
										</option>
									))
								) : (
									<option value="ALL_REGION">{tr('All Nations')}</option>
								)}
							</select>
						</div>

						<div className="eemts-filter-pill eemts-filter-pill-accent">
							{activeProgLogo && (
								<img src={activeProgLogo} alt="" loading="lazy" decoding="async" style={{ height: 16, width: 'auto', borderRadius: 4 }} />
							)}
							<span className="eemts-fp-lbl">{tr('Program')}</span>
							<select
								className="eemts-fp-select tw-font-semibold"
								aria-label={tr('Training Program')}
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
											{o.value === '0' ? tr(o.label) : o.label}
										</option>
									))
								) : (
									<option value="0">{tr('All Programs')}</option>
								)}
							</select>
						</div>

						<div className="eemts-filter-pill">
							<span className="eemts-fp-lbl">{tr('Year')}</span>
							<select
								className="eemts-fp-select"
								aria-label={tr('Year')}
								value={yearSel.value || state.activeYear || 'ALL'}
								onChange={(e) => {
									setBackingValue('filter-year', e.target.value);
									setDomTick((t) => t + 1);
								}}
							>
								{yearSel.options.length > 0 ? (
									yearSel.options.map((o) => (
										<option key={o.value} value={o.value}>
											{o.value === 'ALL' ? tr(o.label) : o.label}
										</option>
									))
								) : (
									<option value="ALL">{tr('All Years')}</option>
								)}
							</select>
						</div>

						<div className="eemts-filter-pill eemts-filter-pill-range">
							<span className="eemts-fp-lbl">{tr('Range')}</span>
							<DateField
								variant="pill"
								aria-label={tr('From Date')}
								value={dateFrom}
								max={dateTo || undefined}
								onChange={(iso) => {
									setBackingValue('filter-date-from', iso);
									setDomTick((t) => t + 1);
								}}
							/>
							<span className="tw-text-eemts-muted-text eemts-ui-small">–</span>
							<DateField
								variant="pill"
								aria-label={tr('To Date')}
								value={dateTo}
								min={dateFrom || undefined}
								onChange={(iso) => {
									setBackingValue('filter-date-to', iso);
									setDomTick((t) => t + 1);
								}}
							/>
							<button
								type="button"
								className={`eemts-fp-reset${resetSpinning ? ' is-spinning' : ''}`}
								title={tr('Reset dates')}
								aria-label={tr('Reset dates')}
								onClick={handleResetDates}
							>
								<Icon name="rotateCcw" />
							</button>
						</div>
					</div>
					</div>
				</div>
			</div>
		</div>
	);
}

class GreetingBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };
	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}
	override componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error('[EEMTS React] GreetingFilterBar failed.', error, info.componentStack);
		maybeAutoRecover(error);
	}
	override render(): ReactNode {
		return this.state.failed ? (
			<div className="eemts-container tw-py-2">
				<RecoveryPanel title="Filter bar could not load" />
			</div>
		) : (
			this.props.children
		);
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
			<GreetingBoundary>
				<GreetingFilterBar />
			</GreetingBoundary>
		</StrictMode>,
	);
	return root;
}
