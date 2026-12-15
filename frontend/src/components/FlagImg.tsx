import { useEffect, useState } from 'react';
import { Icon } from './Icon';

/**
 * React version of EEMTS_UI.renderFlagImg(): flagcdn SVG, then the w80 PNG, then the flag-icons SVG,
 * then hidden; a globe when the ISO code is unknown.
 */
const FLAG_SOURCES = [
	(c: string) => `https://flagcdn.com/${c}.svg`,
	(c: string) => `https://flagcdn.com/w80/${c}.png`,
	(c: string) => `https://cdn.jsdelivr.net/gh/lipis/flag-icons@7.2.3/flags/4x3/${c}.svg`,
];

/** ISO 3166-1 alpha-2 code for a nation name via the legacy helper ('' when unknown or malformed). */
export function nationIso2(nation: string): string {
	const iso = String(window.EEMTS_UI?.getNationIso2?.(String(nation || '').trim()) || '').trim().toLowerCase();
	return /^[a-z]{2}(-[a-z0-9]{1,3})?$/.test(iso) ? iso : '';
}

/** `iso2` overrides the lookup by name (the governance payload carries the code). */
export function FlagImg({ nation, iso2: givenIso2, className = 'eemts-nation-flag-img', decorative = false }: { nation: string; iso2?: string; className?: string; decorative?: boolean }) {
	const given = String(givenIso2 || '').trim().toLowerCase();
	const iso2 = /^[a-z]{2}(-[a-z0-9]{1,3})?$/.test(given) ? given : nationIso2(nation);
	const [step, setStep] = useState(0);
	useEffect(() => {
		setStep(0);
	}, [iso2]);
	if (!iso2) {
		return (
			<span className="eemts-nation-flag-globe" aria-hidden="true">
				<Icon name="globe" className="eemts-icon-xs" />
			</span>
		);
	}
	if (step >= FLAG_SOURCES.length) return null;
	return (
		<img
			key={`${iso2}-${step}`}
			src={FLAG_SOURCES[step]!(iso2)}
			alt={decorative ? '' : nation}
			aria-hidden={decorative ? true : undefined}
			className={className}
			loading="lazy"
			decoding="async"
			onError={() => setStep((s) => s + 1)}
		/>
	);
}
