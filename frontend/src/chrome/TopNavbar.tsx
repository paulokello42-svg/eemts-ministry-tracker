/**
 * React Unified Floating Pill Top Navigation Bar (#eemts-top-navbar).
 * Replaces the legacy Bootstrap navbar markup with native React tabs, live world clock,
 * theme/low-data toggles, language popover, notifications popover, and user profile menu.
 * 0 Bootstrap classes; 0 Bootstrap JS; strict BRAND_TOKENS.md compliance.
 */
import { Component, memo, StrictMode, useCallback, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Icon } from '../components/Icon';
import { bindViewportClamp, useMenu } from '../components/useMenu';
import { tr, useLocaleVersion } from '../i18n';
import { getLegacy } from '../legacy';
import { OWNED_CLASS, ROOT_ATTR } from '../mount';
import { showPortalTabByPaneId } from '../overlays/chromeController';
import { Button } from '../ui';
import { maybeAutoRecover, RecoveryPanel } from '../ui/Recovery';
import { useLegacyState } from '../useLegacyState';
import {
	canAccessNationHub,
	canUserAdmin,
	countImplementationAlerts,
	countPendingRestocks,
	countWorkshopAlerts,
	deriveScopeInfo,
	useActivePortalTab,
	type PortalTabId,
} from './chromeHelpers';

type OpenMenu = 'clock' | 'lang' | 'notif' | 'user' | null;

const WORLD_HUBS = [
	{ label: 'UTC (Global)', tz: 'UTC' },
	{ label: 'East Africa (Kampala)', tz: 'Africa/Kampala' },
	{ label: 'West Africa (Lagos)', tz: 'Africa/Lagos' },
	{ label: 'USA HQ (Arden, NC)', tz: 'America/New_York' },
	{ label: 'Europe (London)', tz: 'Europe/London' },
	{ label: 'Asia (Singapore)', tz: 'Asia/Singapore' },
	{ label: 'Oceania (Sydney)', tz: 'Australia/Sydney' },
] as const;

interface NotifItem {
	id: string;
	title: string;
	body: string;
	target: string;
	severity: string;
}

function readCustomLogoUrls(doc: Document): { light: string; dark: string } {
	const img = doc.querySelector<HTMLImageElement>('#eemts-top-navbar .eemts-topbar-custom-logo');
	return {
		light: img?.getAttribute('src') || '',
		dark: img?.getAttribute('data-dark-src') || '',
	};
}

function readLocalesFromSelect(): Array<{ code: string; label: string }> {
	const sel = document.getElementById('eemts-locale-select') as HTMLSelectElement | null;
	if (!sel || !sel.options.length) return [{ code: 'en-US', label: 'English (US)' }];
	return Array.from(sel.options).map((o) => ({ code: o.value, label: o.textContent || o.value }));
}

function readDismissedNotifs(): string[] {
	try {
		const parsed = JSON.parse(localStorage.getItem('eemts_dismissed_notifs') || '[]');
		return Array.isArray(parsed) ? parsed.map(String) : [];
	} catch {
		return [];
	}
}

const WorldClockControl = memo(function WorldClockControl({ isOpen, onToggle }: { isOpen: boolean; onToggle: () => void }) {
	useLocaleVersion();
	const [now, setNow] = useState<Date>(() => new Date());
	const clockMenuRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!isOpen || !clockMenuRef.current) return undefined;
		return bindViewportClamp(clockMenuRef.current);
	}, [isOpen]);

	useEffect(() => {
		let id: number | null = null;
		const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 768px)') : null;
		const shouldTick = () => !document.hidden && (isOpen || !mq || mq.matches);
		const stop = () => {
			if (id !== null) {
				window.clearInterval(id);
				id = null;
			}
		};
		const syncTimer = () => {
			if (shouldTick()) {
				if (id === null) {
					setNow(new Date());
					id = window.setInterval(() => {
						if (shouldTick()) setNow(new Date());
					}, 1000);
				}
			} else {
				stop();
			}
		};
		syncTimer();
		document.addEventListener('visibilitychange', syncTimer);
		mq?.addEventListener?.('change', syncTimer);
		return () => {
			stop();
			document.removeEventListener('visibilitychange', syncTimer);
			mq?.removeEventListener?.('change', syncTimer);
		};
	}, [isOpen]);

	const offMin = -now.getTimezoneOffset();
	const sign = offMin >= 0 ? '+' : '-';
	const tzChip = `GMT${sign}${Math.floor(Math.abs(offMin) / 60)}`;
	const localClockStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });

	return (
		<div className="eemts-ui-menu-anchor eemts-world-clock-wrap">
			<button
				type="button"
				className="eemts-chip-pill eemts-clock-btn tw-border tw-border-eemts-border"
				aria-expanded={isOpen}
				title={tr('Live Local & World Time')}
				aria-label={tr('Live Local and World Time')}
				onClick={onToggle}
			>
				<Icon name="clock" className="eemts-icon-sm" />
				<span className="tw-hidden md:tw-inline eemts-tabular">{localClockStr}</span>
				<span className="eemts-tz-tag tw-hidden md:tw-inline">{tzChip}</span>
			</button>
			{isOpen && (
				<div ref={clockMenuRef} className="eemts-ui-menu is-end is-open eemts-dropdown-menu eemts-clock-menu tw-p-3 tw-mt-2" style={{ minWidth: 255 }}>
					<div className="eemts-ui-small tw-font-semibold eemts-text-blue tw-mb-2 tw-flex tw-items-center tw-gap-1">
						<Icon name="globe" />
						<span>{tr('Global EE World Clock')}</span>
					</div>
					<div className="eemts-ui-small tw-flex tw-flex-col tw-gap-1">
						{WORLD_HUBS.map((h) => {
							let tStr = '--:--';
							try {
								tStr = now.toLocaleTimeString([], { timeZone: h.tz, hour: '2-digit', minute: '2-digit', hour12: true });
							} catch {
								// ignore unsupported tz
							}
							return (
								<div key={h.tz} className="tw-flex tw-justify-between tw-py-1 tw-border-b tw-border-eemts-border">
									<span className="tw-text-eemts-muted-text">{h.label}</span>
									<strong className="tw-text-eemts-text eemts-tabular">{tStr}</strong>
								</div>
							);
						})}
					</div>
				</div>
			)}
		</div>
	);
});

export function TopNavbar({ customLogoUrl = '', customDarkLogoUrl = '' }: { customLogoUrl?: string; customDarkLogoUrl?: string }) {
	useLocaleVersion();
	const state = useLegacyState((s) => s);
	const activeTab = useActivePortalTab();
	const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
	// One menu open at a time; each gets the shared keyboard and focus behaviour (6.10.0, audit M1).
	const menuChange = (id: 'lang' | 'notif' | 'user') => (isOpen: boolean) => setOpenMenu((m) => (isOpen ? id : m === id ? null : m));
	const langMenu = useMenu({ open: openMenu === 'lang', onOpenChange: menuChange('lang') });
	const notifMenu = useMenu({ kind: 'disclosure', autoFocus: false, open: openMenu === 'notif', onOpenChange: menuChange('notif') });
	const userMenu = useMenu({ open: openMenu === 'user', onOpenChange: menuChange('user') });
	const [isDark, setIsDark] = useState<boolean>(() => document.documentElement.getAttribute('data-eemts-theme') === 'dark');
	const [lowData, setLowData] = useState<boolean>(() => {
		try {
			return document.body.classList.contains('eemts-low-data-mode') || localStorage.getItem('eemts_low_data_mode') === '1';
		} catch {
			return false;
		}
	});
	const [showOriginal, setShowOriginal] = useState<boolean>(() => {
		const i18n = window.EEMTS_I18N as { isShowingOriginal?: () => boolean } | undefined;
		return Boolean(i18n?.isShowingOriginal?.());
	});
	const [locale, setLocale] = useState<string>(() => window.EEMTS_I18N?.getLocale?.() || 'en-US');
	const [notifs, setNotifs] = useState<NotifItem[]>([]);
	const [notifLoading, setNotifLoading] = useState(false);
	const [dismissedIds, setDismissedIds] = useState<string[]>(() => readDismissedNotifs());
	const [quietHours, setQuietHours] = useState<boolean>(() => {
		try {
			return localStorage.getItem('eemts_notif_quiet_hours') === '1';
		} catch {
			return false;
		}
	});
	const [offlineCount, setOfflineCount] = useState(0);
	const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

	const actionsRef = useRef<HTMLDivElement>(null);

	const handleToggleClock = useCallback(() => {
		setOpenMenu((m) => (m === 'clock' ? null : 'clock'));
	}, []);

	// Sync theme, online status, low-data class, and locale events
	useEffect(() => {
		const onTheme = () => setIsDark(document.documentElement.getAttribute('data-eemts-theme') === 'dark');
		const onOnline = () => setIsOnline(true);
		const onOffline = () => setIsOnline(false);
		const onTrans = () => {
			const i18n = window.EEMTS_I18N as { getLocale?: () => string; isShowingOriginal?: () => boolean } | undefined;
			setLocale(i18n?.getLocale?.() || 'en-US');
			if (typeof i18n?.isShowingOriginal === 'function') {
				setShowOriginal(Boolean(i18n.isShowingOriginal()));
			}
		};
		const obs = new MutationObserver(() => {
			setLowData(document.body.classList.contains('eemts-low-data-mode'));
		});
		obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
		window.addEventListener('eemts:theme-changed', onTheme);
		window.addEventListener('online', onOnline);
		window.addEventListener('offline', onOffline);
		window.addEventListener('eemts:translations-updated', onTrans);
		return () => {
			obs.disconnect();
			window.removeEventListener('eemts:theme-changed', onTheme);
			window.removeEventListener('online', onOnline);
			window.removeEventListener('offline', onOffline);
			window.removeEventListener('eemts:translations-updated', onTrans);
		};
	}, []);

	// Close open popover on outside click or Escape
	useEffect(() => {
		if (!openMenu) return;
		const onDocClick = (ev: MouseEvent) => {
			if (actionsRef.current && !actionsRef.current.contains(ev.target as Node)) {
				setOpenMenu(null);
			}
		};
		const onKey = (ev: KeyboardEvent) => {
			if (ev.key === 'Escape') setOpenMenu(null);
		};
		document.addEventListener('mousedown', onDocClick);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('mousedown', onDocClick);
			document.removeEventListener('keydown', onKey);
		};
	}, [openMenu]);

	// Keep --eemts-topbar-h synced for sticky bars
	useEffect(() => {
		const nav = document.getElementById('eemts-top-navbar');
		if (nav && nav.offsetHeight > 0) {
			document.documentElement.style.setProperty('--eemts-topbar-h', `${nav.offsetHeight}px`);
		}
	}, [activeTab]);

	const notifFetchedCtxRef = useRef<unknown>(null);
	const fetchNotifs = useCallback(async () => {
		if (!state.context) return;
		setNotifLoading(true);
		try {
			const res = (await getLegacy().apiFetch('/notifications')) as { items?: NotifItem[] } | null;
			setNotifs(Array.isArray(res?.items) ? res.items : []);
		} catch {
			// Offline or unavailable; leave existing list
		} finally {
			setNotifLoading(false);
		}
	}, [state.context]);

	useEffect(() => {
		if (!state.context) {
			notifFetchedCtxRef.current = null;
			return;
		}
		if (notifFetchedCtxRef.current === state.context) return;
		notifFetchedCtxRef.current = state.context;
		void fetchNotifs();
	}, [state.context, fetchNotifs]);

	useEffect(() => {
		const getAll = window.EEMTS_Offline?.getAll as (() => Promise<unknown[]>) | undefined;
		if (openMenu === 'user' && typeof getAll === 'function') {
			getAll()
				.then((all) => setOfflineCount(Array.isArray(all) ? all.length : 0))
				.catch(() => setOfflineCount(0));
		}
	}, [openMenu]);

	const ctx = (state.context ?? {}) as Record<string, unknown>;
	const fullName = String(ctx.name || 'Leader');
	const firstName = fullName.trim().split(/\s+/)[0] || 'Leader';
	const roleLabel = String(ctx.role || 'Role');
	// 6.11.1: the photo lives on the profile (context.profile at sign-in, state.profile after a save);
	// the sign-in context itself has no avatarUrl, so reading only that showed initials after every reload.
	const ctxProfile = (ctx.profile ?? null) as { avatarUrl?: unknown } | null;
	const avatarUrl = String(state.profile?.avatarUrl || ctx.avatarUrl || ctxProfile?.avatarUrl || '');
	const [brokenAvatar, setBrokenAvatar] = useState('');
	const initials = useMemo(() => {
		const parts = fullName.trim().split(/\s+/);
		return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase() || 'EE';
	}, [fullName]);

	const canAdmin = canUserAdmin(state.context);
	const showNationHub = canAccessNationHub(state.context);
	const scope = deriveScopeInfo(state);
	const pendingRestocks = showNationHub ? countPendingRestocks(state) : 0;
	const activeWsCount = countWorkshopAlerts(state);
	const activeImplCount = countImplementationAlerts(state);

	const activeNotifs = useMemo(
		() => notifs.filter((n) => !n.id || !dismissedIds.includes(n.id)),
		[notifs, dismissedIds],
	);

	const locales = openMenu === 'lang' ? readLocalesFromSelect() : [];
	const shortLang = locale.split('-')[0]?.toUpperCase() || 'EN';
	const portalTitle = window.EEMTS_CONFIG?.portalTitle || 'EEMTS';

	const tabs: Array<{ id: PortalTabId; label: string; badge?: number; hidden?: boolean }> = [
		{ id: 'analytics', label: tr('Dashboard') },
		{ id: 'workshops', label: tr('Workshops'), badge: activeWsCount },
		{ id: 'implementations', label: tr('Implementations'), badge: activeImplCount },
		{ id: 'calendar', label: tr('Calendar') },
		{ id: 'restocks', label: tr(scope.governanceTabLabel), badge: pendingRestocks, hidden: !showNationHub },
		{ id: 'stories', label: tr('Stories') },
		{ id: 'admin', label: tr('Admin'), hidden: !canAdmin },
	];

	const handleToggleLowData = () => {
		const legacyBtn = document.querySelector<HTMLElement>('#eemts-low-data-toggle-btn');
		if (legacyBtn) {
			legacyBtn.click();
			try {
				setLowData(localStorage.getItem('eemts_low_data_mode') === '1');
			} catch {
				setLowData((v) => !v);
			}
		} else {
			setLowData((v) => {
				const next = !v;
				try {
					localStorage.setItem('eemts_low_data_mode', next ? '1' : '0');
				} catch {
					// ignore
				}
				return next;
			});
		}
	};

	const handleToggleTheme = () => {
		const legacyBtn = document.querySelector<HTMLElement>('#eemts-theme-toggle-btn');
		if (legacyBtn && legacyBtn.dataset.themeBound === '1') {
			legacyBtn.click();
		} else {
			const nextDark = !isDark;
			const nextTheme = nextDark ? 'dark' : 'light';
			const root = document.documentElement;
			root.classList.add('eemts-theme-switching');
			if (nextDark) root.setAttribute('data-eemts-theme', 'dark');
			else root.removeAttribute('data-eemts-theme');
			document.querySelector('meta[name="theme-color"]')?.setAttribute('content', nextDark ? '#0b1120' : '#003595');
			try {
				localStorage.setItem('eemts_theme', nextTheme);
			} catch {
				// ignore
			}
			void root.offsetHeight;
			const done = () => root.classList.remove('eemts-theme-switching');
			if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(done);
			else done();
			setIsDark(nextDark);
			window.dispatchEvent(new CustomEvent('eemts:theme-changed', { detail: { theme: nextTheme, mode: nextTheme } }));
		}
	};

	const handleSelectLocale = (code: string) => {
		const i18n = window.EEMTS_I18N as { setLocale?: (c: string) => void } | undefined;
		i18n?.setLocale?.(code);
		setLocale(code);
		setOpenMenu(null);
	};

	const handleClearNotifs = () => {
		const next = Array.from(new Set([...dismissedIds, ...activeNotifs.map((n) => n.id).filter(Boolean)])).slice(-100);
		setDismissedIds(next);
		try {
			localStorage.setItem('eemts_dismissed_notifs', JSON.stringify(next));
		} catch {
			// ignore
		}
	};

	const handleNotifClick = (item: NotifItem) => {
		setOpenMenu(null);
		if (item.target === 'strategic_plan') {
			window.EEMTS_ReactOverlays?.openStrategicPlan?.();
			return;
		}
		const tabMap: Record<string, PortalTabId> = {
			workshops: 'workshops',
			implementations: 'implementations',
			restocks: 'restocks',
			stories: 'stories',
		};
		const pane = tabMap[item.target];
		if (pane === 'restocks' && !showNationHub) return;
		if (pane) showPortalTabByPaneId(pane);
	};

	const handleToggleQuietHours = (checked: boolean) => {
		setQuietHours(checked);
		try {
			localStorage.setItem('eemts_notif_quiet_hours', checked ? '1' : '0');
		} catch {
			// ignore
		}
		window.EEMTS_UI?.toast(checked ? 'Quiet hours (21:00–07:00) enabled.' : 'Quiet hours disabled.', 'info');
	};

	return (
		<div className="eemts-container eemts-topbar-inner eemts-rx-topbar">
			{/* Left: EE Brand Logo */}
			<a
				className="eemts-brand-link tw-no-underline"
				href="#pane-analytics"
				onClick={(ev) => {
					ev.preventDefault();
					showPortalTabByPaneId('analytics');
					window.scrollTo({ top: 0, behavior: 'smooth' });
				}}
			>
				{(isDark && customDarkLogoUrl ? customDarkLogoUrl : customLogoUrl) ? (
					<img
						src={isDark && customDarkLogoUrl ? customDarkLogoUrl : customLogoUrl}
						alt={portalTitle}
						className="eemts-topbar-custom-logo"
						decoding="async"
					/>
				) : (
					<>
						<span className="eemts-brand-mark">
							<svg viewBox="0 0 100 100" width="32" height="32" className="eemts-ee-svg-globe" role="img" aria-label="EEI World Fish">
								<circle cx="50" cy="50" r="44" fill="none" stroke="#003595" strokeWidth="5.5" />
								<ellipse cx="50" cy="50" rx="22" ry="44" fill="none" stroke="#003595" strokeWidth="4" />
								<line x1="6" y1="50" x2="94" y2="50" stroke="#003595" strokeWidth="4" />
								<path d="M14 28 Q50 38 86 28" fill="none" stroke="#003595" strokeWidth="4" />
								<path d="M14 72 Q50 62 86 72" fill="none" stroke="#003595" strokeWidth="4" />
								<path d="M22 68 C35 45, 58 30, 82 26 C72 48, 52 63, 22 68 Z" fill="#ffffff" stroke="#003595" strokeWidth="5.5" />
								<path d="M16 62 L27 66 L20 77" fill="none" stroke="#003595" strokeWidth="4.5" strokeLinecap="round" />
							</svg>
						</span>
						<span className="eemts-brand-name tw-hidden xl:tw-inline">EEMTS</span>
					</>
				)}
			</a>

			{/* Center: Floating Pill Capsule Navigation */}
			<nav className="eemts-pill-nav-wrap" aria-label={tr('Primary Portal Navigation')}>
				<ul className="eemts-pill-nav tw-flex tw-flex-wrap tw-list-none tw-m-0 tw-p-0" role="tablist">
					{tabs
						.filter((t) => !t.hidden)
						.map((tab) => {
							const isActive = activeTab === tab.id;
							return (
								<li key={tab.id} role="presentation">
									<button
										type="button"
										role="tab"
										aria-selected={isActive}
										className={`eemts-rx-pill-tab${isActive ? ' active' : ''}`}
										onClick={() => showPortalTabByPaneId(tab.id)}
									>
										<span>{tab.label}</span>
										{typeof tab.badge === 'number' && tab.badge > 0 && (
											<span className="eemts-tab-live-pill eemts-tabular">{tab.badge}</span>
										)}
									</button>
								</li>
							);
						})}
				</ul>
			</nav>

			{/* Right: Action Controls + Avatar Menu */}
			<div className="eemts-topbar-actions" ref={actionsRef}>
				{/* World Clock (isolated leaf so 1s ticks never re-render TopNavbar) */}
				<WorldClockControl isOpen={openMenu === 'clock'} onToggle={handleToggleClock} />

				{/* Low-Data Mode Toggle */}
				<button
					type="button"
					className={`eemts-icon-circle-btn eemts-topbar-hide-xs${lowData ? ' is-active' : ''}`}
					title={lowData ? tr('Low-Data Mode Active (Select to turn off)') : tr('Enable Low-Data Mode (Save mobile data)')}
					aria-label={tr('Toggle Low-Data Mode')}
					aria-pressed={lowData}
					onClick={handleToggleLowData}
				>
					<Icon name="gauge" className="eemts-icon-sm" />
				</button>

				{/* Dark / Light Mode Toggle */}
				<button
					type="button"
					className="eemts-icon-circle-btn eemts-topbar-hide-xs"
					title={tr('Switch Dark / Light Mode')}
					aria-label={tr('Toggle Dark Mode')}
					aria-pressed={isDark}
					onClick={handleToggleTheme}
				>
					<Icon name={isDark ? 'sun' : 'moon'} className="eemts-icon-sm" />
				</button>

				{/* System Language Popover */}
				<div className="eemts-ui-menu-anchor">
					<button {...langMenu.triggerProps} type="button" className="eemts-icon-circle-btn eemts-lang-icon-btn" title={tr('System Language')} aria-label={tr('System Language')}>
						<Icon name="globe" className="eemts-icon-sm" />
					</button>
					{openMenu === 'lang' && (
						<div className="eemts-ui-menu is-end is-open eemts-dropdown-menu eemts-lang-menu tw-p-0 tw-mt-2">
							<div className="tw-flex tw-justify-between tw-items-center tw-px-3 tw-py-2 tw-border-b tw-border-eemts-border">
								<span className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{tr('System Language')}</span>
								<span className="eemts-ui-badge tw-bg-eemts-primary-soft tw-text-eemts-primary">{shortLang}</span>
							</div>
							<div {...langMenu.menuProps} aria-label={tr('System Language')} style={{ maxHeight: 310, overflowY: 'auto' }}>
							{locales.map((l) => {
							const isAct = l.code === locale;
							return (
							<button
							key={l.code}
							type="button"
							{...langMenu.itemProps('menuitemradio')}
							aria-checked={isAct}
							className={`eemts-notif-item tw-justify-between tw-items-center${isAct ? ' is-active-lang' : ''}`}
							onClick={langMenu.select(() => handleSelectLocale(l.code))}
							>
											<span className={`eemts-ui-small ${isAct ? 'tw-font-semibold eemts-text-blue' : 'tw-font-semibold tw-text-eemts-text'}`}>
												{l.label}
											</span>
											<span className={`tw-text-fs-xs tw-inline-flex tw-items-center tw-gap-1 ${isAct ? 'tw-font-semibold eemts-text-blue' : 'tw-text-eemts-muted-text'}`}>
												{isAct ? (
													<>
														<Icon name="check" className="eemts-icon-xs" /> {tr('Active')}
													</>
												) : (
													l.code.split('-')[0]?.toUpperCase()
												)}
											</span>
										</button>
									);
								})}
							</div>
						</div>
					)}
				</div>

				{/* Quick Command Search (Ctrl+K) */}
				<button
					type="button"
					className="eemts-icon-circle-btn"
					title={tr('Quick Search (Ctrl+K)')}
					aria-label={tr('Quick Search')}
					onClick={() => window.EEMTS_ReactOverlays?.openCommandSearch?.()}
				>
					<Icon name="search" className="eemts-icon-sm" />
				</button>

				{/* Show Original Toggle (when non-English active) */}
				{locale !== 'en-US' && (
					<button
						type="button"
						className={`eemts-icon-circle-btn${showOriginal ? ' is-active' : ''}`}
						title={showOriginal ? tr('Show Translated') : tr('Toggle Original / Translated')}
						aria-label={showOriginal ? tr('Show Translated') : tr('Show Original')}
						aria-pressed={showOriginal}
						onClick={() => {
							const i18n = window.EEMTS_I18N as { toggleShowOriginal?: () => boolean } | undefined;
							if (typeof i18n?.toggleShowOriginal === 'function') {
								setShowOriginal(Boolean(i18n.toggleShowOriginal()));
							} else {
								document.querySelector<HTMLElement>('#eemts-toggle-original-btn')?.click();
								setShowOriginal((v) => !v);
							}
						}}
					>
						<Icon name="languages" className="eemts-icon-sm" />
					</button>
				)}

				{/* Notifications Bell */}
				<div className="eemts-ui-menu-anchor">
					<button
					{...notifMenu.triggerProps}
					type="button"
					className="eemts-icon-circle-btn tw-relative"
					title={tr('Notifications & Required Actions')}
					aria-label={tr('Notifications')}
					onClick={() => {
					if (openMenu !== 'notif') void fetchNotifs();
					notifMenu.toggle();
					}}
					>
						<Icon name="bell" className="eemts-icon-sm" />
						{activeNotifs.length > 0 && (
							<span className="eemts-notif-badge eemts-tabular">
								{activeNotifs.length > 9 ? '9+' : activeNotifs.length}
							</span>
						)}
					</button>
					{openMenu === 'notif' && (
						<div {...notifMenu.menuProps} role="group" aria-label={tr('Notifications')} className="eemts-ui-menu is-end is-open eemts-dropdown-menu tw-p-0 tw-mt-2 eemts-notif-menu">
							<div className="tw-flex tw-justify-between tw-items-center tw-px-3 tw-py-2 tw-border-b tw-border-eemts-border tw-gap-2">
								<span className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{tr('Notifications')}</span>
								<div className="tw-flex tw-items-center tw-gap-2">
									<span className="eemts-delta-pill eemts-delta-blue eemts-tabular">
										{activeNotifs.length} {tr('pending')}
									</span>
									{activeNotifs.length > 0 && (
										<Button size="sm" variant="link" className="tw-p-0 tw-no-underline tw-text-fs-xs" onClick={handleClearNotifs}>
											{tr('Clear all')}
										</Button>
									)}
								</div>
							</div>
							<div className="tw-px-3 tw-py-2 tw-border-b tw-border-eemts-border tw-flex tw-justify-between tw-items-center tw-bg-eemts-bg">
								<span className="tw-text-eemts-muted-text tw-text-fs-xs">{tr('Quiet Hours (21:00–07:00)')}</span>
								<input
									type="checkbox"
									className="eemts-ui-check tw-m-0"
									checked={quietHours}
									aria-label={tr('Enable Quiet Hours')}
									onChange={(ev) => handleToggleQuietHours(ev.target.checked)}
								/>
							</div>
							<div style={{ maxHeight: 330, overflowY: 'auto' }}>
								{notifLoading && !activeNotifs.length ? (
									<div className="tw-p-3 tw-text-center eemts-ui-small tw-text-eemts-muted-text">{tr('Checking notifications...')}</div>
								) : !activeNotifs.length ? (
									<div className="tw-p-3 tw-text-center eemts-ui-small tw-text-eemts-muted-text">{tr('All caught up! No pending actions right now.')}</div>
								) : (
									activeNotifs.map((it) => (
										<button
											key={it.id || `${it.target}-${it.title}`}
											type="button"
											className="eemts-notif-item"
											onClick={() => handleNotifClick(it)}
										>
											<span className={`eemts-notif-dot is-${it.severity || 'info'}`} />
											<div className="tw-flex-1 tw-text-start">
												<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{it.title}</div>
												<div className="tw-text-eemts-muted-text tw-text-fs-xs tw-leading-snug">{it.body}</div>
											</div>
										</button>
									))
								)}
							</div>
						</div>
					)}
				</div>

				{/* User Avatar Dropdown Pill */}
				<div className="eemts-ui-menu-anchor">
					<button {...userMenu.triggerProps} type="button" className="eemts-avatar-pill eemts-ui-caret" aria-label={`${tr('Account menu')}: ${fullName}`}>
						{avatarUrl && brokenAvatar !== avatarUrl ? (
							<img src={avatarUrl} alt="" className="eemts-avatar-photo" decoding="async" onError={() => setBrokenAvatar(avatarUrl)} />
						) : (
							<span className="eemts-avatar-initials">{initials}</span>
						)}
						<span className="tw-hidden md:tw-inline">{firstName}</span>
					</button>
					{openMenu === 'user' && (
						<div className="eemts-ui-menu is-end is-open eemts-dropdown-menu eemts-user-menu tw-mt-2">
						<div className="tw-px-3 tw-py-2 tw-border-b tw-border-eemts-border">
						<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{fullName}</div>
						<div className="tw-text-eemts-muted-text tw-text-fs-xs">{roleLabel}</div>
						</div>
						<div className="tw-px-3 tw-py-2 tw-border-b tw-border-eemts-border">
								{offlineCount > 0 ? (
									<span className="eemts-badge-gold eemts-tabular">
										{offlineCount} {tr('queued offline')}
									</span>
								) : !isOnline ? (
									<span className="eemts-soft-badge">{tr('Offline Mode (Cache Active)')}</span>
								) : lowData ? (
									<span className="eemts-delta-pill eemts-delta-blue">{tr('Low-Bandwidth Mode')}</span>
								) : (
									<span className="eemts-badge-green-soft">{tr('Online & Synced')}</span>
									)}
									</div>
									<ul {...userMenu.menuProps} aria-label={tr('Account')} className="tw-list-none tw-m-0 tw-p-0">
									<li role="none">
									<button
									type="button"
									{...userMenu.itemProps()}
									className="eemts-ui-menu-item tw-font-semibold eemts-ui-small tw-py-2 tw-flex tw-items-center tw-gap-2"
									onClick={userMenu.select(() => window.EEMTS_ReactOverlays?.openProfile?.())}
									>
									<Icon name="userCircle" className="eemts-icon-sm" />
									<span>{tr('My Profile')}</span>
								</button>
							</li>
							<li role="none">
								<button
									type="button"
									{...userMenu.itemProps()}
									className="eemts-ui-menu-item eemts-mobile-menu-action tw-font-semibold eemts-ui-small tw-py-2 tw-items-center tw-justify-between tw-gap-2"
									onClick={userMenu.select(handleToggleLowData)}
								>
									<span className="tw-flex tw-items-center tw-gap-2">
										<Icon name="gauge" className="eemts-icon-sm" />
										<span>{tr('Low-Data Mode')}</span>
									</span>
									{lowData && <Icon name="check" className="eemts-icon-xs eemts-text-blue" />}
								</button>
							</li>
							<li role="none">
								<button
									type="button"
									{...userMenu.itemProps()}
									className="eemts-ui-menu-item eemts-mobile-menu-action tw-font-semibold eemts-ui-small tw-py-2 tw-items-center tw-gap-2"
									onClick={userMenu.select(handleToggleTheme)}
								>
									<Icon name={isDark ? 'sun' : 'moon'} className="eemts-icon-sm" />
									<span>{isDark ? tr('Light Mode') : tr('Dark Mode')}</span>
								</button>
							</li>
							<li role="none">
							<button
							type="button"
							{...userMenu.itemProps()}
							className="eemts-ui-menu-item tw-text-eemts-danger tw-font-semibold eemts-ui-small tw-py-2 tw-flex tw-items-center tw-gap-2"
							onClick={userMenu.select(() => document.querySelector<HTMLElement>('#eemts-logout-btn')?.click())}
							>
							<Icon name="logOut" className="eemts-icon-sm" />
							<span>{tr('Logout')}</span>
							</button>
							</li>
							</ul>
							</div>
					)}
				</div>
			</div>
		</div>
	);
}

class TopbarBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };
	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}
	override componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error('[EEMTS React] TopNavbar failed.', error, info.componentStack);
		maybeAutoRecover(error);
	}
	override render(): ReactNode {
		return this.state.failed ? (
			<div className="eemts-container tw-py-2">
				<RecoveryPanel title="Navigation bar could not load" />
			</div>
		) : (
			this.props.children
		);
	}
}

export function mountTopNavbar(doc: Document = document): Root | null {
	const header = doc.getElementById('eemts-top-navbar');
	if (!header) return null;
	const logos = readCustomLogoUrls(doc);
	let host = header.querySelector<HTMLElement>(`:scope > [${ROOT_ATTR}="top-navbar"]`);
	if (!host) {
		host = doc.createElement('div');
		host.setAttribute(ROOT_ATTR, 'top-navbar');
		header.prepend(host);
	}
	header.classList.add(OWNED_CLASS);
	const root = createRoot(host);
	root.render(
		<StrictMode>
			<TopbarBoundary>
				<TopNavbar customLogoUrl={logos.light} customDarkLogoUrl={logos.dark} />
			</TopbarBoundary>
		</StrictMode>,
	);
	return root;
}
