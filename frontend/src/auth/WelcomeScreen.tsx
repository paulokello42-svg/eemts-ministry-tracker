/**
 * Full-screen animated welcome screen before sign-in (WELCOME_SCREEN_SPEC.md).
 * Video 2 drop -> spring-rise -> fan-open 3-bar choreography ('Training Events', 'Analytics',
 * 'EE Story Coaching'), animated Column-3 vector icons, strictly ONE official EE logo in the
 * top bar, smooth 2-row single-line typography, no underline on "EE stories", and official
 * EEMTS primary button styling.
 * Also exports AuthLanguagePicker so WelcomeScreen and AuthGate share one locale picker.
 */
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Icon } from '../components/Icon';
import { useMenu } from '../components/useMenu';
import { requestTranslations, tr, useLocaleVersion } from '../i18n';
import { LEGACY_EVENTS } from '../legacy';
import { prefersReducedMotion, readLoginLocales } from './welcome';

const HEADLINE_1 = 'Evangelism Explosion';
const HEADLINE_2 = 'Ministry Tracking System';
const BODY_COPY = 'Manage your ministry activities, track progress, and receive coaching on how to gather, build, and share EE stories.';
const WELCOME_STRINGS = [
	HEADLINE_1,
	HEADLINE_2,
	BODY_COPY,
	'Get Started',
	'Sign In',
	'Select Language',
	'Language',
	'Active',
	'Events',
	'Training Events',
	'Workshops & implementations',
	'Live',
	'4 Tiers',
	'Welcome:Analytics',
	'National to global impact',
	'EE Story Coaching',
];
/** Calm, unhurried welcome sequence: the button has settled by 2.86 s; tap anywhere to skip to the end. */
const CTA_APPEAR_MS = 2860;
const MODIFIER_ONLY_KEYS = new Set([
	'Shift',
	'Control',
	'Alt',
	'Meta',
	'CapsLock',
	'NumLock',
	'ScrollLock',
	'Fn',
	'Symbol',
	'Escape',
]);

export function AuthLanguagePicker({
	locale,
	onLocaleChange,
	variant = 'default',
}: {
	locale: string;
	onLocaleChange: (code: string) => void;
	variant?: 'default' | 'welcome';
}) {
	useLocaleVersion();
	const [open, setOpen] = useState(false);
	const menu = useMenu({ open, onOpenChange: setOpen });
	const locales = open ? readLoginLocales() : [];
	const shortLang = locale.split('-')[0]?.toUpperCase() || 'EN';

	useEffect(() => {
		requestTranslations(['Select Language', 'Language', 'Active']);
	}, [locale]);

	const triggerClass =
		variant === 'welcome'
			? 'eemts-lang-icon-btn eemts-welcome-lang-btn'
			: 'eemts-icon-circle-btn eemts-lang-icon-btn';

	return (
		<div className="eemts-ui-menu-anchor" ref={menu.anchorRef}>
			<button
				{...menu.triggerProps}
				type="button"
				className={triggerClass}
				title={tr('Select Language')}
				aria-label={tr('Select Language')}
			>
				<Icon name="globe" className="eemts-icon-sm" />
				{variant === 'welcome' && <span className="eemts-welcome-lang-code">{shortLang}</span>}
			</button>
			{open && (
				<div
					{...menu.menuProps}
					aria-label={tr('Language')}
					className="eemts-ui-menu is-end is-open eemts-dropdown-menu eemts-lang-menu eemts-login-lang-menu tw-p-0 tw-mt-2"
				>
					<div className="tw-flex tw-justify-between tw-items-center tw-px-3 tw-py-2 tw-border-b tw-border-eemts-border">
						<span className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{tr('Language')}</span>
						<span className="eemts-ui-badge tw-bg-eemts-primary-soft tw-text-eemts-primary">{shortLang}</span>
					</div>
					<div style={{ maxHeight: 290, overflowY: 'auto', minHeight: 0, flex: '1 1 auto' }}>
						{locales.map((l) => {
							const isAct = l.code === locale;
							return (
								<button
									key={l.code}
									type="button"
									{...menu.itemProps('menuitemradio')}
									aria-checked={isAct}
									className={`eemts-notif-item tw-justify-between tw-items-center${isAct ? ' is-active-lang' : ''}`}
									onClick={menu.select(() => {
										const i18n = window.EEMTS_I18N as { setLocale?: (c: string) => void } | undefined;
										i18n?.setLocale?.(l.code);
										onLocaleChange(l.code);
									})}
								>
									<span className={`eemts-ui-small ${isAct ? 'tw-font-semibold eemts-text-blue' : 'tw-font-medium tw-text-eemts-text'}`}>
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
	useLocaleVersion();
	const [reducedMotion, setReducedMotion] = useState<boolean>(() => prefersReducedMotion());
	const [skipped, setSkipped] = useState(false);
	const [ctaRevealed, setCtaRevealed] = useState(false);
	const [paused, setPaused] = useState<boolean>(() => typeof document !== 'undefined' && document.visibilityState === 'hidden');
	const [brokenLogo, setBrokenLogo] = useState('');
	const [locale, setLocale] = useState<string>(() => window.EEMTS_I18N?.getLocale?.() || 'en-US');

	const ctaRef = useRef<HTMLButtonElement>(null);
	const langRef = useRef<HTMLDivElement>(null);
	const pointerDownRef = useRef<{ id: number; x: number; y: number } | null>(null);
	const sawKeyDownRef = useRef(false);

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

	// Request missing translations for welcome copy & chrome when locale changes
	useEffect(() => {
		requestTranslations(WELCOME_STRINGS);
	}, [locale]);

	// Skip entrance animations on non-modifier/non-chord keypresses
	useEffect(() => {
		const onKeyDown = (ev: KeyboardEvent) => {
			if (MODIFIER_ONLY_KEYS.has(ev.key) || ev.ctrlKey || ev.metaKey || ev.altKey) return;
			sawKeyDownRef.current = true;
			if (!skipped && !reducedMotion) {
				if (ev.key !== 'Tab' && langRef.current && ev.target instanceof Node && langRef.current.contains(ev.target)) return;
				// Enter/Space on the button exits directly; snapping the entrance first would flash for a frame.
				if (ctaRef.current && ev.target instanceof Node && ctaRef.current.contains(ev.target)) return;
				setSkipped(true);
			}
		};
		window.addEventListener('keydown', onKeyDown);
		return () => window.removeEventListener('keydown', onKeyDown);
	}, [skipped, reducedMotion]);

	// Focus CTA when it appears (2860 ms / CTA_APPEAR_MS, or immediately under reduced motion), unless skipped, hidden, or user focused something else
	useEffect(() => {
		if (exiting || skipped) return;
		const delay = reducedMotion ? 0 : CTA_APPEAR_MS;
		const id = window.setTimeout(() => {
			setCtaRevealed(true);
			if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
			const isCoarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
			if (isCoarsePointer && !sawKeyDownRef.current) return;
			const active = document.activeElement;
			if (!active || active === document.body || active === document.documentElement) {
				ctaRef.current?.focus({ preventScroll: true });
			}
		}, delay);
		return () => window.clearTimeout(id);
	}, [reducedMotion, exiting, skipped]);

	const isInteractiveTarget = (target: EventTarget | null): boolean => {
		if (!(target instanceof Node)) return false;
		if (langRef.current && langRef.current.contains(target)) return true;
		// A press on the button exits straight from the current frame (no one-frame snap to the end state).
		if (ctaRef.current && ctaRef.current.contains(target)) return true;
		return false;
	};

	const handlePointerDown = (ev: PointerEvent<HTMLElement>) => {
		if (skipped || reducedMotion) return;
		if (isInteractiveTarget(ev.target)) {
			pointerDownRef.current = null;
			return;
		}
		if (ev.pointerType === 'touch') {
			pointerDownRef.current = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
			return;
		}
		if (ev.button != null && ev.button !== 0 && ev.button !== -1) return;
		setSkipped(true);
	};

	const handlePointerUp = (ev: PointerEvent<HTMLElement>) => {
		const down = pointerDownRef.current;
		pointerDownRef.current = null;
		if (skipped || reducedMotion) return;
		if (ev.pointerType !== 'touch') return;
		if (!down || down.id !== ev.pointerId) return;
		if (isInteractiveTarget(ev.target)) return;
		if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 10) {
			setSkipped(true);
		}
	};

	const handlePointerCancel = () => {
		pointerDownRef.current = null;
	};

	const handleCtaClick = () => {
		onContinue();
	};

	const orgName = window.EEMTS_CONFIG?.orgName || 'Evangelism Explosion International';
	const headline1 = tr(HEADLINE_1);
	const headline2 = tr(HEADLINE_2);
	const body = tr(BODY_COPY);
	const ctaLabel = returning ? tr('Sign In') : tr('Get Started');
	const isCtaTabbable = ctaRevealed || skipped || reducedMotion;

	const classes = [
		'eemts-welcome',
		skipped ? 'is-skipped' : '',
		reducedMotion ? 'is-reduced-motion' : '',
		paused ? 'is-paused' : '',
		exiting ? 'is-exiting' : '',
	]
		.filter(Boolean)
		.join(' ');

	return (
		<section
			className={classes}
			aria-labelledby="eemts-welcome-heading"
			onPointerDown={handlePointerDown}
			onPointerUp={handlePointerUp}
			onPointerCancel={handlePointerCancel}
		>
			{/* Top bar: strictly ONE official EE logo at inline-start, language picker at inline-end */}
			<div className="eemts-welcome-topbar">
				<div className="eemts-welcome-logo">
					{logoUrl && brokenLogo !== logoUrl ? (
						<img src={logoUrl} alt={orgName} className="eemts-welcome-logo-img" decoding="async" fetchPriority="high" onError={() => setBrokenLogo(logoUrl)} />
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
				<div className="eemts-welcome-deck-stage" aria-hidden="true">
					<div className="eemts-welcome-deck">
						<div className="eemts-welcome-peek" />

						<div className="eemts-welcome-bar is-bar-1">
							<div className="eemts-welcome-col-status is-blue">
								<span className="eemts-welcome-status-main">{tr('Active')}</span>
								<span className="eemts-welcome-status-sub" dir="auto">{tr('Events')}</span>
							</div>
							<div className="eemts-welcome-col-body">
								<span className="eemts-welcome-bar-title">{tr('Training Events')}</span>
								<span className="eemts-welcome-bar-sub">{tr('Workshops & implementations')}</span>
							</div>
							<span className="eemts-welcome-col-icon is-blue">
								<AnimatedEventsIcon />
							</span>
						</div>

						<div className="eemts-welcome-bar is-bar-2">
							<div className="eemts-welcome-col-status is-green">
								<span className="eemts-welcome-status-main">{tr('Live')}</span>
								<span className="eemts-welcome-status-sub" dir="auto">{tr('4 Tiers')}</span>
							</div>
							<div className="eemts-welcome-col-body">
								<span className="eemts-welcome-bar-title">{tr('Welcome:Analytics')}</span>
								<span className="eemts-welcome-bar-sub">{tr('National to global impact')}</span>
							</div>
							<span className="eemts-welcome-col-icon is-green">
								<AnimatedAnalyticsIcon />
							</span>
						</div>

						<div className="eemts-welcome-accent-bar">
							<span className="eemts-welcome-accent-icon">
								<AnimatedCoachingIcon />
							</span>
							<span className="eemts-welcome-accent-title">{tr('EE Story Coaching')}</span>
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
							tabIndex={isCtaTabbable ? undefined : -1}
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
