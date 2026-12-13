import { FlagImg } from './FlagImg';

/** React version of EEMTS_UI.renderNationBadge(): a real flag followed by the nation name. */
export function NationBadge({ nation, className = '' }: { nation: string; className?: string }) {
	const name = String(nation || '').trim();
	if (!name) return <span className="tw-text-eemts-sm tw-text-eemts-muted">—</span>;
	return (
		<span className={className ? `eemts-nation-badge ${className}` : 'eemts-nation-badge'}>
			<FlagImg nation={name} decorative />
			<span>{name}</span>
		</span>
	);
}
