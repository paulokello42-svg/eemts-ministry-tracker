/**
 * Full-screen animated welcome screen before sign-in (WELCOME_SCREEN_SPEC.md).
 * Choreographed EE Blue radial logo reveal -> light/dark-aware EEMTS surface ->
 * decorative ministry preview stage + start-aligned editorial copy + EEMTS primary CTA.
 * Also exports AuthLanguagePicker so WelcomeScreen and AuthGate share one locale picker.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { tr } from '../i18n';
import { LEGACY_EVENTS } from '../legacy';
import { prefersReducedMotion, readLoginLocales } from './welcome';

const BODY_COPY =
	'This platform helps you manage and track your ministry activities, and coaches you to gather, build and share EE stories.';
const UNDERLINE_PHRASE = 'EE stories';
const CTA_APPEAR_MS = 1320;

function EeGlobeMark({ className, size }: { className?: string; size?: number }) {
	return (
		<svg
			viewBox="0 0 100 100"
			width={size}
			height={size}
			className={className}
			role="img"
			aria-label="EEI World Fish"
		>
			<circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" strokeWidth="5.5" />
			<ellipse cx="50" cy="50" rx="22" ry="44" fill="none" stroke="currentColor" strokeWidth="4" />
			<line x1="6" y1="50" x2="94" y2="50" stroke="currentColor" strokeWidth="4" />
			<path d="M14 28 Q50 38 86 28" fill="none" stroke="currentColor" strokeWidth="4" />
			<path d="M14 72 Q50 62 86 72" fill="none" stroke="currentColor" strokeWidth="4" />
			<path d="M22 68 C35 45, 58 30, 82 26 C72 48, 52 63, 22 68 Z" fill="var(--ee-surface, #ffffff)" stroke="currentColor" strokeWidth="5.5" />
			<path d="M16 62 L27 66 L20 77" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
		</svg>
	);
}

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

function renderBodyCopy(translated: string): ReactNode {
	const idx = translated.indexOf(UNDERLINE_PHRASE);
	if (idx === -1) return translated;
	return (
		<>
			{translated.slice(0, idx)}
			<span className="eemts-welcome-underline">{UNDERLINE_PHRASE}</span>
			{translated.slice(idx + UNDERLINE_PHRASE.length)}
		</>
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

	// Pause ambient drift when tab is hidden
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

	// Any key during the entrance immediately dismisses the splash and jumps every element to its end state
	useEffect(() => {
		if (skipped || reducedMotion) return;
		const onKeyDown = (ev: KeyboardEvent) => {
			if (langRef.current && ev.target instanceof Node && langRef.current.contains(ev.target)) return;
			setSkipped(true);
		};
		window.addEventListener('keydown', onKeyDown);
		return () => window.removeEventListener('keydown', onKeyDown);
	}, [skipped, reducedMotion]);

	// Focus CTA when it appears (1320 ms, or immediately under reduced motion), unless user focused something else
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
		exiting ? 'is-exiting' : '',
	]
		.filter(Boolean)
		.join(' ');

	return (
		<section className={classes} aria-labelledby="eemts-welcome-heading" onPointerDown={handlePointerDown}>
			{/* Opening radial EE Blue logo reveal (dismissed immediately on skip or reduced motion) */}
			<div className="eemts-welcome-splash" aria-hidden="true">
				<span className="eemts-welcome-splash-ring" />
				<span className="eemts-welcome-splash-disc">
					<EeGlobeMark className="eemts-welcome-splash-globe" size={44} />
				</span>
			</div>

			{/* Subtle ambient brand glow behind the hero preview stage */}
			<div className="eemts-welcome-bg" aria-hidden="true">
				<span className="eemts-welcome-orb eemts-welcome-orb-1" />
				<span className="eemts-welcome-orb eemts-welcome-orb-2" />
			</div>

			{/* Top bar: brand mark at inline-start, shared language picker at inline-end */}
			<div className="eemts-welcome-topbar">
				<div className="eemts-welcome-logo">
					{logoUrl ? (
						<img src={logoUrl} alt={orgName} className="eemts-welcome-logo-img" />
					) : (
						<div className="eemts-welcome-logo-lockup">
							<EeGlobeMark className="eemts-welcome-brand-globe" size={34} />
							<span className="eemts-welcome-brand-name" translate="no">EEMTS</span>
						</div>
					)}
				</div>
				<div className="eemts-welcome-lang" ref={langRef}>
					<AuthLanguagePicker locale={locale} onLocaleChange={setLocale} variant="welcome" />
				</div>
			</div>

			{/* 2-zone split: upper choreographed preview stage + lower start-aligned editorial copy & CTA */}
			<div className="eemts-welcome-stage">
				{/* Decorative product preview collage (aria-hidden + translate="no" so only Section 4 copy is announced/translated) */}
				<div className="eemts-welcome-hero" aria-hidden="true" translate="no">
					<div className="eemts-welcome-card is-card-1">
						<span className="eemts-welcome-card-icon is-blue">
							<Icon name="calendar" className="eemts-icon-sm" />
						</span>
						<div className="eemts-welcome-card-lines">
							<span className="eemts-welcome-card-title">Training Workshop</span>
							<span className="eemts-welcome-card-sub">Regional Leaders • Active</span>
						</div>
						<span className="eemts-welcome-card-chip is-blue">Live</span>
					</div>

					<div className="eemts-welcome-card is-card-2">
						<span className="eemts-welcome-card-icon is-green">
							<Icon name="church" className="eemts-icon-sm" />
						</span>
						<div className="eemts-welcome-card-lines">
							<span className="eemts-welcome-card-title">Church Implementation</span>
							<span className="eemts-welcome-card-sub">Equipping Teams • On Track</span>
						</div>
						<span className="eemts-welcome-card-chip is-green">Active</span>
					</div>

					<div className="eemts-welcome-pill">
						<Icon name="sparkles" className="eemts-icon-xs" />
						<span>Gather, Build &amp; Share EE Stories</span>
					</div>

					<div className="eemts-welcome-arc">
						<span className="eemts-welcome-medallion is-m1 is-blue">
							<Icon name="globe" className="eemts-icon-sm" />
						</span>
						<span className="eemts-welcome-medallion is-m2 is-tan">
							<Icon name="presentation" className="eemts-icon-sm" />
						</span>
						<span className="eemts-welcome-medallion is-m3 is-center">
							<EeGlobeMark className="eemts-welcome-arc-globe" size={38} />
						</span>
						<span className="eemts-welcome-medallion is-m4 is-green">
							<Icon name="bookOpenCheck" className="eemts-icon-sm" />
						</span>
						<span className="eemts-welcome-medallion is-m5 is-gold">
							<Icon name="sparkles" className="eemts-icon-sm" />
						</span>
					</div>
				</div>

				{/* Lower start-aligned editorial text block + official EEMTS primary button */}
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

					<p className="eemts-welcome-body">{renderBodyCopy(body)}</p>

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
