/**
 * Full-screen animated welcome screen before sign-in (WELCOME_SCREEN_SPEC.md).
 * Video 2 drop -> spring-rise -> fan-open 3-bar choreography ('Training Events', 'Analytics',
 * 'EE Story Coaching'), animated Column-3 vector icons, strictly ONE official EE logo in the
 * top bar, smooth 2-row single-line typography, no underline on "EE stories", and official
 * EEMTS primary button styling.
 * Also exports AuthLanguagePicker so WelcomeScreen and AuthGate share one locale picker.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Icon } from '../components/Icon';
import { tr } from '../i18n';
import { LEGACY_EVENTS } from '../legacy';
import { prefersReducedMotion, readLoginLocales } from './welcome';

const BODY_COPY = 'Manage your ministry activities, track progress, and get coaching to gather, build and share EE stories.';
/** The full welcome sequence (6.11.1): the button has risen by 3.36 s; tap anywhere to skip to the end. */
const CTA_APPEAR_MS = 3360;

export function AuthLanguagePicker({
	locale,
	onLocaleChange,
	variant = 'default',
}: {
	locale: string;
	onLocaleChange: (code: string) => void;
	variant?: 'default' | 'welcome';
}) {
	const [open, setOpen] = useState(false);
	const wrapRef = useRef<HTMLDivElement>(null);
	const locales = useMemo(() => readLoginLocales(), [open, locale]);
	const shortLang = locale.split('-')[0]?.toUpperCase() || 'EN';

	useEffect(() => {
		if (!open) return;
		const onDown = (ev: MouseEvent) => {
			if (wrapRef.current && !wrapRef.current.contains(ev.target as Node)) setOpen(false);
		};
		const onKey = (ev: KeyboardEvent) => {
			if (ev.key === 'Escape') setOpen(false);
		};
		document.addEventListener('mousedown', onDown);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('mousedown', onDown);
			document.removeEventListener('keydown', onKey);
		};
	}, [open]);

	const triggerClass =
		variant === 'welcome'
			? 'eemts-icon-circle-btn eemts-lang-icon-btn eemts-welcome-lang-btn'
			: 'eemts-icon-circle-btn eemts-lang-icon-btn';

	return (
		<div className="eemts-ui-menu-anchor" ref={wrapRef}>
			<button
				type="button"
				className={triggerClass}
				aria-expanded={open}
				title="Select Language"
				aria-label="Select Language"
				onClick={() => setOpen((o) => !o)}
			>
				<Icon name="globe" className="eemts-icon-sm" />
			</button>
			{open && (
				<div className="eemts-ui-menu is-end is-open eemts-dropdown-menu eemts-lang-menu eemts-login-lang-menu tw-p-0 tw-mt-2">
					<div className="tw-flex tw-justify-between tw-items-center tw-px-3 tw-py-2 tw-border-b tw-border-eemts-border">
						<span className="tw-font-bold eemts-ui-small tw-text-eemts-text">Language</span>
						<span className="eemts-ui-badge tw-bg-eemts-primary-soft tw-text-eemts-primary">{shortLang}</span>
					</div>
					<div style={{ maxHeight: 290, overflowY: 'auto' }}>
						{locales.map((l) => {
							const isAct = l.code === locale;
							return (
								<button
									key={l.code}
									type="button"
									className={`eemts-notif-item tw-justify-between tw-items-center${isAct ? ' is-active-lang' : ''}`}
									onClick={() => {
										const i18n = window.EEMTS_I18N as { setLocale?: (c: string) => void } | undefined;
										i18n?.setLocale?.(l.code);
										onLocaleChange(l.code);
										setOpen(false);
									}}
								>
									<span className={`eemts-ui-small ${isAct ? 'tw-font-bold eemts-text-blue' : 'tw-font-semibold tw-text-eemts-text'}`}>
										{l.label}
									</span>
									<span className={`tw-text-fs-xs tw-inline-flex tw-items-center tw-gap-1 ${isAct ? 'tw-font-semibold eemts-text-blue' : 'tw-text-eemts-muted-text'}`}>
										{isAct ? (
											<>
												<Icon name="check" className="eemts-icon-xs" /> Active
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
	);
}

/** Animated Calendar + drawing Checkmark icon for Bar 1 ('Training Events'). */
function AnimatedEventsIcon() {
	return (
		<svg viewBox="0 0 24 24" className="eemts-welcome-anim-svg is-events" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
			<rect x="3" y="4.5" width="18" height="16.5" rx="3" />
			<path d="M8 2.5v3.5M16 2.5v3.5M3 9.5h18" />
			<path d="M8.5 15l2.4 2.4 4.8-4.8" className="eemts-welcome-svg-check" pathLength={1} />
		</svg>
	);
}

/** Animated rising Bar Chart + Trend icon for Bar 2 ('Analytics'). */
function AnimatedAnalyticsIcon() {
	return (
		<svg viewBox="0 0 24 24" className="eemts-welcome-anim-svg is-analytics" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
			<line x1="4" y1="20" x2="20" y2="20" />
			<line x1="7" y1="20" x2="7" y2="13" className="eemts-welcome-chart-bar is-b1" />
			<line x1="12" y1="20" x2="12" y2="9" className="eemts-welcome-chart-bar is-b2" />
			<line x1="17" y1="20" x2="17" y2="5" className="eemts-welcome-chart-bar is-b3" />
		</svg>
	);
}

/** Animated Story Book + Spark icon for Bar 3 ('EE Story Coaching'). */
function AnimatedCoachingIcon() {
	return (
		<svg viewBox="0 0 24 24" className="eemts-welcome-anim-svg is-coaching" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
			<path d="M12 6.5v13" />
			<path d="M3.5 17.5V6.5a1.5 1.5 0 0 1 1.5-1.5h4a3 3 0 0 1 3 3 3 3 0 0 1 3-3h4a1.5 1.5 0 0 1 1.5 1.5v11a1.5 1.5 0 0 1-1.5 1.5h-4a3 3 0 0 0-3 2 3 3 0 0 0-3-2h-4a1.5 1.5 0 0 1-1.5-1.5z" />
			<path d="M18.5 2.2l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5z" className="eemts-welcome-svg-spark" fill="currentColor" stroke="none" />
		</svg>
	);
}

export interface WelcomeScreenProps {
	returning: boolean;
	logoUrl: string;
	onContinue: () => void;
	exiting?: boolean;
}

export function WelcomeScreen({ returning, logoUrl, onContinue, exiting = false }: WelcomeScreenProps) {
	const [reducedMotion, setReducedMotion] = useState<boolean>(() => prefersReducedMotion());
	const [skipped, setSkipped] = useState(false);
	const [paused, setPaused] = useState<boolean>(() => typeof document !== 'undefined' && document.visibilityState === 'hidden');
	const [kbNav, setKbNav] = useState(false);
	const [locale, setLocale] = useState<string>(() => window.EEMTS_I18N?.getLocale?.() || 'en-US');

	const ctaRef = useRef<HTMLButtonElement>(null);
	const langRef = useRef<HTMLDivElement>(null);

	// Track prefers-reduced-motion changes
	useEffect(() => {
		if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
		const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
		const onChange = () => setReducedMotion(Boolean(mq.matches));
		onChange();
		if (typeof mq.addEventListener === 'function') {
			mq.addEventListener('change', onChange);
			return () => mq.removeEventListener('change', onChange);
		}
		return undefined;
	}, []);

	// Pause ambient glow drift when tab is hidden
	useEffect(() => {
		const onVis = () => setPaused(document.visibilityState === 'hidden');
		document.addEventListener('visibilitychange', onVis);
		return () => document.removeEventListener('visibilitychange', onVis);
	}, []);

	// Re-render when translations update
	useEffect(() => {
		const onTrans = () => setLocale(window.EEMTS_I18N?.getLocale?.() || 'en-US');
		window.addEventListener(LEGACY_EVENTS.translationsUpdated, onTrans);
		return () => window.removeEventListener(LEGACY_EVENTS.translationsUpdated, onTrans);
	}, []);

	// Track keyboard navigation (so initial programmatic focus never draws an unwanted border box)
	// and skip entrance animations on any keypress
	useEffect(() => {
		const onKeyDown = (ev: KeyboardEvent) => {
			if (ev.key === 'Tab' || ev.key.startsWith('Arrow')) setKbNav(true);
			if (!skipped && !reducedMotion) {
				if (langRef.current && ev.target instanceof Node && langRef.current.contains(ev.target)) return;
				// Enter/Space on the button exits directly; snapping the entrance first would flash for a frame.
				if (ev.target === ctaRef.current) return;
				setSkipped(true);
			}
		};
		window.addEventListener('keydown', onKeyDown);
		return () => window.removeEventListener('keydown', onKeyDown);
	}, [skipped, reducedMotion]);

	// Focus CTA when it appears (3360 ms, or immediately under reduced motion), unless user focused something else
	useEffect(() => {
		if (exiting) return;
		const delay = reducedMotion ? 0 : CTA_APPEAR_MS;
		const id = window.setTimeout(() => {
			const active = document.activeElement;
			if (!active || active === document.body || active === document.documentElement) {
				ctaRef.current?.focus({ preventScroll: true });
			}
		}, delay);
		return () => window.clearTimeout(id);
	}, [reducedMotion, exiting]);

	const handlePointerDown = (ev: PointerEvent<HTMLElement>) => {
		if (kbNav) setKbNav(false);
		if (skipped || reducedMotion) return;
		if (langRef.current && ev.target instanceof Node && langRef.current.contains(ev.target)) return;
		// A press on the button exits straight from the current frame (no one-frame snap to the end state).
		if (ctaRef.current && ev.target instanceof Node && ctaRef.current.contains(ev.target)) return;
		setSkipped(true);
	};

	const handleCtaClick = () => {
		onContinue();
	};

	const orgName = window.EEMTS_CONFIG?.orgName || 'Evangelism Explosion International';
	const headline1 = tr('Evangelism Explosion');
	const headline2 = tr('Ministry Tracking System');
	const body = tr(BODY_COPY);
	const ctaLabel = returning ? tr('Sign In') : tr('Get Started');

	const classes = [
		'eemts-welcome',
		skipped ? 'is-skipped' : '',
		reducedMotion ? 'is-reduced-motion' : '',
		paused ? 'is-paused' : '',
		kbNav ? 'is-kb-nav' : '',
		exiting ? 'is-exiting' : '',
	]
		.filter(Boolean)
		.join(' ');

	return (
		<section className={classes} aria-labelledby="eemts-welcome-heading" onPointerDown={handlePointerDown}>
			{/* Video 2 soft central pastel glow */}
			<div className="eemts-welcome-bg" aria-hidden="true">
				<span className="eemts-welcome-aura eemts-welcome-aura-1" />
				<span className="eemts-welcome-aura eemts-welcome-aura-2" />
			</div>

			{/* Top bar: strictly ONE official EE logo at inline-start, language picker at inline-end */}
			<div className="eemts-welcome-topbar">
				<div className="eemts-welcome-logo">
					{logoUrl ? (
						<img src={logoUrl} alt={orgName} className="eemts-welcome-logo-img" />
					) : (
						<svg viewBox="0 0 100 100" className="eemts-welcome-logo-img" role="img" aria-label={orgName}>
							<circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" strokeWidth="5.5" />
							<ellipse cx="50" cy="50" rx="22" ry="44" fill="none" stroke="currentColor" strokeWidth="4" />
							<line x1="6" y1="50" x2="94" y2="50" stroke="currentColor" strokeWidth="4" />
							<path d="M14 28 Q50 38 86 28" fill="none" stroke="currentColor" strokeWidth="4" />
							<path d="M14 72 Q50 62 86 72" fill="none" stroke="currentColor" strokeWidth="4" />
							<path d="M22 68 C35 45, 58 30, 82 26 C72 48, 52 63, 22 68 Z" fill="var(--ee-surface, #ffffff)" stroke="currentColor" strokeWidth="5.5" />
							<path d="M16 62 L27 66 L20 77" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
						</svg>
					)}
				</div>
				<div className="eemts-welcome-lang" ref={langRef}>
					<AuthLanguagePicker locale={locale} onLocaleChange={setLocale} variant="welcome" />
				</div>
			</div>

			{/* Centered Video 2 composition: drop->rise->fan-open 3-bar deck above start-aligned editorial copy */}
			<div className="eemts-welcome-frame">
				{/* Upper Video 2 bar deck (no people photos; animated vector icons in Column 3) */}
				<div className="eemts-welcome-deck-stage" aria-hidden="true" translate="no">
					<div className="eemts-welcome-deck">
						<div className="eemts-welcome-peek" />

						<div className="eemts-welcome-bar is-bar-1">
							<div className="eemts-welcome-col-status is-blue">
								<span className="eemts-welcome-status-main">Active</span>
								<span className="eemts-welcome-status-sub">Events</span>
							</div>
							<div className="eemts-welcome-col-body">
								<span className="eemts-welcome-bar-title">Training Events</span>
								<span className="eemts-welcome-bar-sub">Workshops &amp; implementations</span>
							</div>
							<span className="eemts-welcome-col-icon is-blue">
								<AnimatedEventsIcon />
							</span>
						</div>

						<div className="eemts-welcome-bar is-bar-2">
							<div className="eemts-welcome-col-status is-green">
								<span className="eemts-welcome-status-main">Live</span>
								<span className="eemts-welcome-status-sub">4 Tiers</span>
							</div>
							<div className="eemts-welcome-col-body">
								<span className="eemts-welcome-bar-title">Analytics</span>
								<span className="eemts-welcome-bar-sub">National to global impact</span>
							</div>
							<span className="eemts-welcome-col-icon is-green">
								<AnimatedAnalyticsIcon />
							</span>
						</div>

						<div className="eemts-welcome-accent-bar">
							<span className="eemts-welcome-accent-icon">
								<AnimatedCoachingIcon />
							</span>
							<span className="eemts-welcome-accent-title">EE Story Coaching</span>
						</div>
					</div>
				</div>

				{/* Lower start-aligned smooth editorial copy + official EEMTS primary CTA (fonts, sizes & button preserved) */}
				<div className="eemts-welcome-editorial">
					<h1 id="eemts-welcome-heading" className="eemts-welcome-heading">
						<span className="eemts-welcome-line-mask">
							<span className="eemts-welcome-line eemts-welcome-line-1">{headline1}</span>
						</span>{' '}
						<br />
						<span className="eemts-welcome-line-mask">
							<span className="eemts-welcome-line eemts-welcome-line-2">{headline2}</span>
						</span>
					</h1>

					<p className="eemts-welcome-body">{body}</p>

					<div className="eemts-welcome-cta-wrap">
						<button
							ref={ctaRef}
							type="button"
							className="eemts-btn-primary eemts-welcome-cta"
							disabled={exiting}
							onClick={handleCtaClick}
						>
							<span className="eemts-welcome-cta-label">{ctaLabel}</span>
							<Icon name="arrowRight" className="eemts-welcome-cta-arrow" />
						</button>
					</div>
				</div>
			</div>
		</section>
	);
}
