/**
 * Full-screen animated welcome screen before sign-in (WELCOME_SCREEN_SPEC.md).
 * Zero AI defaults/placeholder cards; strictly ONE official EE logo at the heart of
 * Video-2-inspired orbital motion graphics, smooth 2-row single-line typography,
 * no underline on "EE stories", and official EEMTS primary button styling.
 * Also exports AuthLanguagePicker so WelcomeScreen and AuthGate share one locale picker.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Icon } from '../components/Icon';
import { tr } from '../i18n';
import { LEGACY_EVENTS } from '../legacy';
import { prefersReducedMotion, readLoginLocales } from './welcome';

const BODY_COPY =
	'This platform helps you manage and track your ministry activities, and coaches you to gather, build and share EE stories.';
const CTA_APPEAR_MS = 1360;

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
									<span className={`tw-text-[0.7rem] ${isAct ? 'tw-font-bold eemts-text-blue' : 'tw-text-eemts-muted'}`}>
										{isAct ? '✓ Active' : l.code.split('-')[0]?.toUpperCase()}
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

	// Pause ambient motion when tab is hidden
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

	// Track keyboard navigation (so programmatic initial focus never draws an unwanted border box)
	// and jump entrance animations to end state on any keypress
	useEffect(() => {
		const onKeyDown = (ev: KeyboardEvent) => {
			if (ev.key === 'Tab' || ev.key.startsWith('Arrow')) setKbNav(true);
			if (!skipped && !reducedMotion) {
				if (langRef.current && ev.target instanceof Node && langRef.current.contains(ev.target)) return;
				setSkipped(true);
			}
		};
		window.addEventListener('keydown', onKeyDown);
		return () => window.removeEventListener('keydown', onKeyDown);
	}, [skipped, reducedMotion]);

	// Focus CTA when it appears (1360 ms, or immediately under reduced motion), unless user focused something else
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
		setSkipped(true);
	};

	const handleCtaClick = () => {
		if (!skipped && !reducedMotion) setSkipped(true);
		onContinue();
	};

	const orgName = window.EEMTS_CONFIG?.orgName || 'Evangelism Explosion International';
	const eyebrow = tr('Welcome to');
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
			{/* Soft multi-tone luminous atmosphere behind the upper motion stage */}
			<div className="eemts-welcome-bg" aria-hidden="true">
				<span className="eemts-welcome-aura eemts-welcome-aura-1" />
				<span className="eemts-welcome-aura eemts-welcome-aura-2" />
				<span className="eemts-welcome-aura eemts-welcome-aura-3" />
			</div>

			{/* Top bar: language switcher at inline-end (single EE logo lives in the motion stage below) */}
			<div className="eemts-welcome-topbar">
				<div className="eemts-welcome-lang" ref={langRef}>
					<AuthLanguagePicker locale={locale} onLocaleChange={setLocale} variant="welcome" />
				</div>
			</div>

			{/* Centered Video-2-inspired vertical composition: pure geometric motion stage + clean editorial copy */}
			<div className="eemts-welcome-frame">
				{/* Upper motion graphics stage: radial splash wave + orbital paths + 5 brand spheres converging around ONE EE logo */}
				<div className="eemts-welcome-motion-stage">
					<div className="eemts-welcome-motion-fx" aria-hidden="true">
						<span className="eemts-welcome-splash-wave" />
						<span className="eemts-welcome-glass eemts-welcome-glass-1" />
						<span className="eemts-welcome-glass eemts-welcome-glass-2" />
						<span className="eemts-welcome-orbit eemts-welcome-orbit-1">
							<span className="eemts-welcome-dot is-blue" />
						</span>
						<span className="eemts-welcome-orbit eemts-welcome-orbit-2">
							<span className="eemts-welcome-dot is-gold" />
							<span className="eemts-welcome-dot is-green" />
						</span>
						<span className="eemts-welcome-orbit eemts-welcome-orbit-3">
							<span className="eemts-welcome-dot is-sky" />
							<span className="eemts-welcome-dot is-tan" />
						</span>
						<span className="eemts-welcome-sphere is-s1" />
						<span className="eemts-welcome-sphere is-s2" />
						<span className="eemts-welcome-sphere is-s3" />
						<span className="eemts-welcome-sphere is-s4" />
						<span className="eemts-welcome-sphere is-s5" />
						<span className="eemts-welcome-halo" />
					</div>

					{/* Strictly ONE official EE logo */}
					<div className="eemts-welcome-logo">
						{logoUrl ? (
							<img src={logoUrl} alt={orgName} className="eemts-welcome-logo-img" />
						) : (
							<svg
								viewBox="0 0 100 100"
								className="eemts-welcome-logo-img"
								role="img"
								aria-label={orgName}
							>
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
				</div>

				{/* Lower start-aligned smooth editorial copy + official EEMTS primary CTA */}
				<div className="eemts-welcome-editorial">
					<p className="eemts-welcome-eyebrow">{eyebrow}</p>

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
