/**
 * National Director Governance Hub (#pane-restocks): hero & KPIs, Strategic Planning (annual
 * targets), Material Inventory (national book stock & restocks), Offered Training Programs,
 * scope directory, and National Team management. Restricted exclusively to National Directors.
 */
import { Fragment, useDeferredValue, useEffect, useId, useState, type ReactNode } from 'react';
import { canAccessNationHub } from '../chrome/chromeHelpers';
import { FlagImg } from '../components/FlagImg';
import { Icon } from '../components/Icon';
import { getGovernanceHub, type GovernanceScope, type TeamMemberRecord, type TrainingProgram } from '../governance';
import { fmt as fmtNum, tr, useLocaleVersion } from '../i18n';
import { showPortalTabByPaneId } from '../overlays/chromeController';
import { SearchField, Segmented } from '../ui';
import { useLegacyState } from '../useLegacyState';
import { usePaneOpened } from '../usePaneOpened';
import { StockSection } from './restocks/StockSection';
import { SaturationMapCard } from './analytics/SaturationMapCard';
import { FONT_STACK } from '../ui/font';
import {
	continentPath,
	defaultDirectoryTab,
	directoryHeading,
	directoryList,
	filterContinents,
	filterNations,
	filterRegions,
	heroKpis,
	metaPills,
	safeColor,
	scopeEyebrow,
	targetBar,
	targetsSummary,
	type DirectoryTab,
} from './restocks/model';

const fmt = (v: unknown): string => fmtNum(Number(v || 0));
const initials = (name: string): string =>
	name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w.charAt(0).toUpperCase())
		.join('');
/** An id usable inside url(#...). */
const svgId = (raw: string, suffix: string): string => `ee${raw.replace(/[^a-zA-Z0-9]/g, '')}${suffix}`;

/* ------------------------------------------------------------------ emblems and logos */

function ScopeEmblem({ scope }: { scope: GovernanceScope }) {
	const uid = useId();
	const name = String(scope.displayName || '');
	if (scope.scopeType === 'nation') {
		return <FlagImg nation={name} iso2={scope.iso2} className="eemts-real-flag-hero" />;
	}
	if (scope.scopeType === 'continent') {
		const grad = svgId(uid, 'cont');
		return (
			<div className="eemts-gov-globe-badge is-continent" title={`${tr('Continent')}: ${tr(name)}`} aria-hidden="true">
				<svg viewBox="0 0 48 48" width="34" height="34" fill="none">
					<defs>
						<linearGradient id={grad} x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
							<stop offset="0%" stopColor="#003595" />
							<stop offset="100%" stopColor="#34635c" />
						</linearGradient>
					</defs>
					<rect x="5" y="5" width="38" height="38" rx="11" fill="#ebf0f9" stroke="#cfe0f5" strokeWidth="1.4" />
					<line x1="5" y1="18" x2="43" y2="18" stroke="#d6e2f5" strokeWidth="1" />
					<line x1="5" y1="30" x2="43" y2="30" stroke="#d6e2f5" strokeWidth="1" />
					<line x1="18" y1="5" x2="18" y2="43" stroke="#d6e2f5" strokeWidth="1" />
					<line x1="30" y1="5" x2="30" y2="43" stroke="#d6e2f5" strokeWidth="1" />
					<path d={continentPath(name)} fill={`url(#${grad})`} stroke="#ffffff" strokeWidth="1.2" strokeLinejoin="round" />
				</svg>
			</div>
		);
	}
	if (scope.scopeType === 'region') {
		return (
			<div className="eemts-gov-globe-badge is-region" title={`${tr('Region')}: ${tr(name)}`} aria-hidden="true">
				<svg viewBox="0 0 48 48" width="34" height="34" fill="none">
					<rect x="5" y="5" width="38" height="38" rx="11" fill="#eef5f4" stroke="#cde3df" strokeWidth="1.4" />
					<path d="M10 31 Q18 22 25 26 T38 17" stroke="#81a7a1" strokeWidth="2" strokeDasharray="3 2" fill="none" />
					<line x1="16" y1="20" x2="25" y2="27" stroke="#003595" strokeWidth="1.6" />
					<line x1="25" y1="27" x2="33" y2="18" stroke="#003595" strokeWidth="1.6" />
					<circle cx="16" cy="20" r="4" fill="#003595" stroke="#ffffff" strokeWidth="1.5" />
					<circle cx="25" cy="27" r="4.5" fill="#34635c" stroke="#ffffff" strokeWidth="1.5" />
					<circle cx="33" cy="18" r="4" fill="#d3b337" stroke="#ffffff" strokeWidth="1.5" />
				</svg>
			</div>
		);
	}
	const ocean = svgId(uid, 'ocean');
	return (
		<div className="eemts-gov-globe-badge is-global" title={tr('Global Ministry')} aria-hidden="true">
			<svg viewBox="0 0 48 48" width="34" height="34" fill="none">
				<defs>
					<radialGradient id={ocean} cx="35%" cy="30%" r="70%">
						<stop offset="0%" stopColor="#3b82f6" />
						<stop offset="55%" stopColor="#003595" />
						<stop offset="100%" stopColor="#001f5c" />
					</radialGradient>
				</defs>
				<circle cx="24" cy="24" r="19" fill={`url(#${ocean})`} />
				<path d="M11 14 C14 11, 18 12, 19 16 C18 19, 15 21, 16 24 C19 26, 20 31, 17 35 C15 33, 14 28, 12 24 C10 20, 9 17, 11 14 Z" fill="#52b788" opacity="0.92" />
				<path d="M23 11 C28 10, 34 12, 37 16 C35 20, 32 21, 30 23 C33 26, 32 33, 28 36 C25 34, 24 29, 25 25 C22 22, 21 15, 23 11 Z" fill="#74c69d" opacity="0.92" />
				<path d="M33 29 C36 28, 39 30, 38 33 C36 35, 33 34, 33 29 Z" fill="#74c69d" opacity="0.92" />
				<ellipse cx="24" cy="24" rx="10" ry="19" stroke="#ffffff" strokeOpacity="0.24" strokeWidth="1" />
				<path d="M6 24 H42" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1" />
				<circle cx="24" cy="24" r="19" stroke="#93c5fd" strokeOpacity="0.45" strokeWidth="1.2" />
			</svg>
		</div>
	);
}

/** renderProminentProgramLogo(): the program's own logo, else a brand-coloured badge + wordmark. */
function ProgramLogo({ program }: { program: TrainingProgram }) {
	const uid = useId();
	const name = String(program.programName || 'EE Program');
	if (program.logoUrl) {
		return <img src={String(program.logoUrl)} alt={name} className="eemts-prog-logo-prominent" loading="lazy" decoding="async" />;
	}
	const prefix = String(program.codePrefix || 'EE').toUpperCase();
	const primary = safeColor(program.brandPrimary, '#003595');
	const accent = safeColor(program.brandAccent, '#4f87a9');
	const grad = svgId(uid, 'pg');
	const word = name.length > 18 ? prefix : name;
	const width = Math.max(138, Math.min(220, 62 + word.length * 8.4));
	let glyph = <path d="M12 26 C17 17, 25 13, 32 12 C28 19, 21 25, 12 26 Z" fill="#ffffff" />;
	if (prefix === 'HFK' || prefix === 'DSC') {
		glyph = (
			<>
				<circle cx="17" cy="15" r="3" fill="#ffffff" />
				<circle cx="26" cy="16" r="2.6" fill="#ffffff" />
				<path d="M11 28 C12 22, 22 22, 23 28 M21 28 C22 23, 30 23, 31 28" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" fill="none" />
			</>
		);
	} else if (prefix === 'XEE' || prefix === 'EE4G' || prefix === 'FTK') {
		glyph = (
			<>
				<path d="M14 13 L28 27 M28 13 L14 27" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" />
				<circle cx="21" cy="20" r="3.5" fill={accent} />
			</>
		);
	} else if (prefix === 'WVR') {
		glyph = <path d="M11 16 Q16 11, 21 16 T31 16 M11 23 Q16 18, 21 23 T31 23" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" fill="none" />;
	} else if (prefix === 'FLP' || prefix === 'SYF') {
		glyph = (
			<>
				<rect x="13" y="12" width="16" height="18" rx="3" fill="none" stroke="#ffffff" strokeWidth="2.4" />
				<line x1="17" y1="17" x2="25" y2="17" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
				<line x1="17" y1="22" x2="23" y2="22" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
			</>
		);
	} else if (prefix === 'PEE') {
		glyph = <path d="M21 11 L21 31 M14 18 L28 18" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" />;
	}
	return (
		<svg className="eemts-prog-svg-prominent" viewBox={`0 0 ${width} 48`} width={width} height="48" role="img" aria-label={name}>
			<defs>
				<linearGradient id={grad} x1="0" y1="0" x2="1" y2="1">
					<stop offset="0%" stopColor={primary} />
					<stop offset="100%" stopColor={accent} />
				</linearGradient>
			</defs>
			<rect x="2" y="3" width="42" height="42" rx="12" fill={`url(#${grad})`} />
			{glyph}
			<text x="54" y="29" fontFamily={FONT_STACK} fontSize="16" fontWeight="700" letterSpacing="-0.2" className="eemts-rx-prog-word">
				{word}
			</text>
		</svg>
	);
}

/* ------------------------------------------------------------------ sections */

function Breadcrumbs({ scope }: { scope: GovernanceScope }) {
	const history = useLegacyState(() => getGovernanceHub()?.getHistory() ?? []);
	if (!history.length) return null;
	return (
		<nav className="eemts-gov-breadcrumb tw-mb-4" aria-label={tr('Scope')}>
			{history.map((h, idx) => (
				<Fragment key={`${h.scopeType}:${h.scopeKey}:${idx}`}>
					<button type="button" className="eemts-gov-crumb-btn" onClick={() => getGovernanceHub()?.goToCrumb(idx)}>
						{h.displayName}
					</button>
					<span className="eemts-gov-crumb-sep">/</span>
				</Fragment>
			))}
			<span className="eemts-gov-crumb-current">{scope.displayName}</span>
		</nav>
	);
}

function Hero({ scope }: { scope: GovernanceScope }) {
	const isNation = scope.scopeType === 'nation';
	const nd = isNation ? scope.nationalDirector : null;
	return (
		<>
			<section className="eemts-card tw-p-6 tw-mb-6">
				<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-4">
					<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-4">
						<ScopeEmblem scope={scope} />
						<div>
							<div className="eemts-section-eyebrow tw-mb-1">{tr(scopeEyebrow(scope.scopeType))}</div>
							<h2 className="eemts-gov-title tw-mb-2">{tr(scope.displayName ?? '')}</h2>
							<div className="tw-flex tw-flex-wrap tw-gap-2">
								{metaPills(scope).map((p, i) => (
									<span key={i} className={p.cls}>
										{tr(p.text)}
									</span>
								))}
							</div>
						</div>
					</div>
					<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
						{nd ? (
							<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-light-blue tw-font-semibold tw-inline-flex tw-items-center tw-gap-2" onClick={() => getGovernanceHub()?.openNationalDirector()}>
								{nd.avatarUrl ? <img src={String(nd.avatarUrl)} alt={nd.fullName} className="eemts-nd-btn-avatar" loading="lazy" decoding="async" /> : <span className="eemts-nd-btn-initials">{initials(String(nd.fullName || ''))}</span>}
								<span>{tr('National Director')}: {nd.fullName}</span>
							</button>
						) : null}
						{scope.canEdit && isNation ? (
							<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={() => getGovernanceHub()?.openProfileEditor()}>
								<Icon name="pencil" className="eemts-icon-xs tw-me-1" />
								{tr('Edit Status & Registration')}
							</button>
						) : null}
					</div>
				</div>
			</section>
			<div className="tw-grid tw-grid-cols-12 tw-gap-4 md:tw-gap-6 tw-mb-6">
				{heroKpis(scope).map((k) => (
					<div key={k.icon} className="tw-col-span-6 md:tw-col-span-3">
						<div className="eemts-mini-kpi">
							<div className="eemts-mini-kpi-icon">
								<Icon name={k.icon} className="eemts-icon-md" />
							</div>
							<div className="eemts-mini-kpi-val">{fmt(k.value)}</div>
							<div className="eemts-mini-kpi-lbl">{tr(k.label)}</div>
						</div>
					</div>
				))}
			</div>
		</>
	);
}

function TrainingPrograms({ scope }: { scope: GovernanceScope }) {
	const selectedId = useLegacyState(() => Number(getGovernanceHub()?.getSelectedProgramId() || 0));
	const progs = scope.trainingPrograms ?? [];
	const active = selectedId > 0 ? progs.find((p) => Number(p.programId) === selectedId) : undefined;
	if (!progs.length && scope.scopeType !== 'nation') return null;
	const actions = (
		<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap">
			{active ? (
				<>
					<span className="eemts-badge-blue">{active.programName}</span>
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={() => getGovernanceHub()?.selectProgram(selectedId)}>
						{tr('All Programs')}
					</button>
				</>
			) : null}
			{scope.canManagePrograms ? (
				<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={() => getGovernanceHub()?.openManagePrograms()}>
					<Icon name="layers" className="eemts-icon-xs tw-me-1" />
					{tr('Offered Programs')}
				</button>
			) : null}
		</div>
	);
	return (
		<section className="eemts-card tw-p-6 md:tw-p-12 tw-mb-6">
			<div className={`tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 ${progs.length ? 'tw-mb-6' : 'tw-mb-4'}`}>
				<h5 className="eemts-card-title tw-mb-0">{tr('Offered Training Programs')}</h5>
				{actions}
			</div>
			{progs.length ? (
				<div className="eemts-prog-logo-showcase">
					{progs.map((p) => {
						const isSelected = Number(p.programId) === selectedId;
						return (
							<button
								key={String(p.programId)}
								type="button"
								className={`eemts-prog-logo-prominent-btn${isSelected ? ' is-selected' : ''}`}
								title={String(p.programName || '')}
								aria-label={String(p.programName || '')}
								aria-pressed={isSelected}
								onClick={() => getGovernanceHub()?.selectProgram(Number(p.programId))}
							>
								<ProgramLogo program={p} />
							</button>
						);
					})}
				</div>
			) : (
				<div className="eemts-gov-empty">{tr('No offered training programs selected yet.')}</div>
			)}
		</section>
	);
}

function DirCard({ scopeType, scopeKey, children }: { scopeType: 'continent' | 'region' | 'nation'; scopeKey: string; children: ReactNode }) {
	const go = () => void getGovernanceHub()?.openScope(scopeType, scopeKey);
	return (
		<div className="tw-col-span-12 md:tw-col-span-6 xl:tw-col-span-4">
			<article
				className="eemts-gov-dir-card tw-h-full"
				role="button"
				tabIndex={0}
				aria-label={tr('Open {name}').replace('{name}', scopeKey)}
				onClick={go}
				onKeyDown={(e) => {
					if (e.key === 'Enter' || e.key === ' ') {
						e.preventDefault();
						go();
					}
				}}
			>
				{children}
			</article>
		</div>
	);
}

function FlagRibbon({ flags }: { flags?: Array<{ iso2?: string; name?: string }> }) {
	return (
		<div className="eemts-gov-flag-ribbon is-sm">
			{(flags ?? []).map((f, i) => (
				<FlagImg key={`${String(f.iso2 || f.name || '')}:${i}`} nation={String(f.name || '')} iso2={f.iso2} className="eemts-real-flag-ribbon-sm" />
			))}
		</div>
	);
}

function Directory({ scope, tab, onTab }: { scope: GovernanceScope; tab: DirectoryTab; onTab: (t: DirectoryTab) => void }) {
	const [query, setQuery] = useState('');
	const deferredQuery = useDeferredValue(query);
	if (scope.scopeType === 'nation') return null;
	const list = directoryList(scope.scopeType, tab);
	const continents = scope.continents ?? [];
	const regions = scope.regions ?? [];
	const nations = scope.nations ?? [];
	const segTabs: Array<{ id: DirectoryTab; label: string }> =
		scope.scopeType === 'global'
			? [
					{ id: 'continents', label: `${tr('Continents')} (${fmt(continents.length)})` },
					{ id: 'nations', label: `${tr('Nations')} (${fmt(nations.length)})` },
				]
			: scope.scopeType === 'continent'
				? [
						{ id: 'regions', label: `${tr('Regions')} (${fmt(regions.length)})` },
						{ id: 'nations', label: `${tr('Nations')} (${fmt(nations.length)})` },
					]
				: [];

	let grid: ReactNode;
	if (list === 'continents') {
		const rows = filterContinents(continents, deferredQuery);
		grid = rows.length ? (
			<div className="tw-grid tw-grid-cols-12 tw-gap-4">
				{rows.map((ct) => (
					<DirCard key={ct.continentName} scopeType="continent" scopeKey={ct.continentName}>
						<div className="tw-flex tw-justify-between tw-items-center tw-mb-2">
							<FlagRibbon flags={ct.flags} />
							<span className="eemts-badge-blue">{fmt(ct.nationsCount)} {tr('Nations')}</span>
						</div>
						<h6 className="eemts-card-title tw-mb-2">{tr(ct.continentName)}</h6>
						<div className="eemts-gov-dir-metrics">
							<span><strong>{fmt(ct.workshops)}</strong> {tr('Workshops')}</span>
							<span><strong>{fmt(ct.churches)}</strong> {tr('Churches')}</span>
							<span><strong>{fmt(ct.participants)}</strong> {tr('Reached')}</span>
						</div>
					</DirCard>
				))}
			</div>
		) : (
			<div className="eemts-gov-empty">
				<div>{tr('No continents match your search.')}</div>
				{query && (
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-mt-2" onClick={() => setQuery('')}>
						{tr('Clear search')}
					</button>
				)}
			</div>
		);
	} else if (list === 'regions') {
		const rows = filterRegions(regions, deferredQuery);
		grid = rows.length ? (
			<div className="tw-grid tw-grid-cols-12 tw-gap-4">
				{rows.map((rg) => (
					<DirCard key={rg.regionName} scopeType="region" scopeKey={rg.regionName}>
						<div className="tw-flex tw-justify-between tw-items-center tw-mb-2">
							<FlagRibbon flags={rg.flags} />
							<span className="eemts-badge-blue">{fmt(rg.nationsCount)} {tr('Nations')}</span>
						</div>
						<h6 className="eemts-card-title tw-mb-1">{rg.regionName}</h6>
						<div className="eemts-card-sub tw-mb-4">{rg.director ? `${tr('Regional Director')}: ${rg.director}` : tr('Regional Scope')}</div>
						<div className="eemts-gov-dir-metrics">
							<span><strong>{fmt(rg.workshops)}</strong> {tr('Workshops')}</span>
							<span><strong>{fmt(rg.churches)}</strong> {tr('Churches')}</span>
							<span><strong>{fmt(rg.stories)}</strong> {tr('Stories')}</span>
						</div>
					</DirCard>
				))}
			</div>
		) : (
			<div className="eemts-gov-empty">
				<div>{tr('No regions match your search.')}</div>
				{query && (
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-mt-2" onClick={() => setQuery('')}>
						{tr('Clear search')}
					</button>
				)}
			</div>
		);
	} else {
		const rows = filterNations(nations, deferredQuery);
		grid = rows.length ? (
			<div className="tw-grid tw-grid-cols-12 tw-gap-4">
				{rows.map((nat) => (
					<DirCard key={nat.nationName} scopeType="nation" scopeKey={nat.nationName}>
						<div className="tw-flex tw-items-center tw-gap-2 tw-mb-2">
							<FlagImg nation={nat.nationName} iso2={nat.iso2} className="eemts-real-flag-sm" decorative />
							<div>
								<h6 className="eemts-card-title tw-mb-0">{nat.nationName}</h6>
								<div className="eemts-card-sub">{`${tr(nat.multiplyingStatus || 'Emerging Nation')}${nat.multiplyingYear ? ` · ${String(nat.multiplyingYear)}` : ''}`}</div>
							</div>
						</div>
						<div className="eemts-card-sub tw-mb-4">{(nat.leadersList ?? []).length ? (nat.leadersList ?? []).map((l) => l.name).join(' · ') : tr('National Ministry')}</div>
						<div className="eemts-gov-dir-metrics">
							<span><strong>{fmt(nat.workshops)}</strong> {tr('WS')}</span>
							<span><strong>{fmt(nat.churches)}</strong> {tr('Churches')}</span>
							<span><strong>{fmt(nat.participants)}</strong> {tr('Reached')}</span>
							<span><strong>{fmt(nat.stories)}</strong> {tr('Stories')}</span>
						</div>
					</DirCard>
				))}
			</div>
		) : (
			<div className="eemts-gov-empty">
				<div>{tr('No nations match your search.')}</div>
				{query && (
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-mt-2" onClick={() => setQuery('')}>
						{tr('Clear search')}
					</button>
				)}
			</div>
		);
	}

	return (
		<section className="eemts-card tw-p-6 tw-mb-6">
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
				<h5 className="eemts-card-title tw-mb-0">{tr(directoryHeading(scope.scopeType))}</h5>
				<div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
					<SearchField size="sm" className="eemts-rx-search-input" placeholder={tr('Filter directory...')} label={tr('Filter directory')} value={query} onChange={setQuery} />
					{segTabs.length ? (
						<Segmented size="sm" label={tr('Directory')} value={list} onChange={onTab} options={segTabs.map((t) => ({ value: t.id, label: t.label }))} />
					) : null}
				</div>
			</div>
			{grid}
		</section>
	);
}

function StrategicPlanning({ scope }: { scope: GovernanceScope }) {
	const targets = scope.targets ?? [];
	const sum = targetsSummary(targets);
	return (
		<section className="eemts-card tw-p-4 md:tw-p-6 tw-mb-6" aria-label={tr('Strategic Planning')}>
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-start tw-gap-3 tw-mb-4">
				<div>
					<h5 className="eemts-card-title tw-mb-1">{tr('Strategic Planning')}</h5>
					<div className="eemts-card-sub">{tr('Annual training event targets and progress across offered programs.')}</div>
				</div>
				<div className="tw-flex tw-items-center tw-gap-2 tw-flex-wrap">
					<span className="eemts-period-chip eemts-tabular">
						{fmt(sum.completed)} / {fmt(sum.total)} {tr('Events')} ({sum.pct}%)
					</span>
					{scope.canEdit ? (
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary tw-font-semibold" onClick={() => getGovernanceHub()?.openStrategicPlan()}>
							<Icon name="target" className="eemts-icon-xs tw-me-1" />
							{tr('Set / Update Plan')}
						</button>
					) : null}
				</div>
			</div>
			<div className="eemts-runway-track tw-mb-6" style={{ height: 12 }} role="progressbar" aria-label={tr('Strategic planning progress')} aria-valuenow={sum.pct} aria-valuemin={0} aria-valuemax={100}>
				<div className="eemts-runway-fill" style={{ width: `${sum.pct}%` }} />
			</div>
			{targets.length ? (
				<div className="tw-grid tw-grid-cols-12 tw-gap-4">
					{targets.map((t) => {
						const bar = targetBar(t);
						return (
							<div key={String(t.programId)} className="tw-col-span-12 md:tw-col-span-6 xl:tw-col-span-4">
								<button type="button" className="eemts-sp-prog tw-w-full tw-text-start" onClick={() => getGovernanceHub()?.selectProgram(Number(t.programId))}>
									<div className="tw-flex tw-justify-between tw-items-center eemts-ui-small tw-mb-1">
										<span className="tw-font-semibold tw-text-eemts-text tw-truncate tw-pe-2">{t.programName}</span>
										{bar.hasTarget ? <span className={`tw-font-semibold eemts-tabular ${bar.done ? 'eemts-text-green' : 'eemts-text-blue'}`}>{`${bar.pct}%`}</span> : <span className="eemts-soft-badge">{tr('No Target Set')}</span>}
									</div>
									<div className="eemts-card-sub eemts-tabular tw-mb-2 tw-text-fs-xs">
										{`${fmt(t.completed)} / ${fmt(t.target)} ${tr('events completed')}`}
									</div>
									<div className="eemts-sp-bar-track">
										<div className="eemts-sp-bar-fill" style={{ width: `${bar.width}%`, background: safeColor(bar.color, '#003595') }} />
									</div>
								</button>
							</div>
						);
					})}
				</div>
			) : (
				<div className="eemts-gov-empty">
					{tr('No annual strategic targets set yet.')}{scope.canEdit ? ` ${tr('Select Set / Update Plan to define annual goals.')}` : ''}
				</div>
			)}
		</section>
	);
}

function TeamSection({ scope }: { scope: GovernanceScope }) {
	const [teamTab, setTeamTab] = useState<'board' | 'staff'>('board');
	const [statusFilter, setStatusFilter] = useState<'Current' | 'Left' | 'All'>('Current');

	if (scope.scopeType !== 'nation') return null;

	if (!scope.team) return null;
	const custom = scope.team.custom ?? [];
	const portalStaff = scope.team.portalStaff ?? [];
	const boardList: TeamMemberRecord[] = custom
		.filter((m) => m.group_type === 'board')
		.map((m) => ({
			id: m.id,
			groupType: 'board',
			fullName: String(m.full_name || ''),
			roleTitle: String(m.role_title || ''),
			phoneNumber: String(m.phone_number || ''),
			yearJoined: String(m.year_joined || ''),
			expertiseArea: String(m.expertise_area || ''),
			memberStatus: String(m.member_status || 'Current'),
			yearLeft: String(m.year_left || ''),
			isPortal: false,
		}));
	const staffList: TeamMemberRecord[] = [
		...portalStaff.map((u) => ({
			id: u.id,
			groupType: 'staff' as const,
			fullName: String(u.fullName || ''),
			roleTitle: String(u.roleTitle || ''),
			phoneNumber: String(u.phoneNumber || ''),
			yearJoined: String(u.yearJoined || ''),
			expertiseArea: String(u.expertiseArea || 'Portal Ministry Staff'),
			memberStatus: 'Current',
			yearLeft: '',
			isPortal: true,
		})),
		...custom
			.filter((m) => m.group_type === 'staff')
			.map((m) => ({
				id: m.id,
				groupType: 'staff' as const,
				fullName: String(m.full_name || ''),
				roleTitle: String(m.role_title || ''),
				phoneNumber: String(m.phone_number || ''),
				yearJoined: String(m.year_joined || ''),
				expertiseArea: String(m.expertise_area || ''),
				memberStatus: String(m.member_status || 'Current'),
				yearLeft: String(m.year_left || ''),
				isPortal: false,
			})),
	];

	const activeList = teamTab === 'board' ? boardList : staffList;
	const filtered = activeList.filter((m) => {
		if (statusFilter === 'Current') return (m.memberStatus || 'Current') === 'Current';
		if (statusFilter === 'Left') return m.memberStatus === 'Left';
		return true;
	});

	return (
		<section className="eemts-card tw-p-6 tw-mb-6">
			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
				<h5 className="eemts-card-title tw-mb-0">{tr('National Team')}</h5>
				{scope.canManageTeam ? (
					<div className="tw-flex tw-flex-wrap tw-gap-2">
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold" onClick={() => getGovernanceHub()?.openAddTeamMember?.('board')}>
							<Icon name="plus" className="eemts-icon-xs tw-me-1" />
							{tr('Add Board')}
						</button>
						<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary tw-font-semibold" onClick={() => getGovernanceHub()?.openAddTeamMember?.('staff')}>
							<Icon name="plus" className="eemts-icon-xs tw-me-1" />
							{tr('Add Staff')}
						</button>
					</div>
				) : null}
			</div>

			<div className="tw-grid tw-grid-cols-12 tw-gap-4 tw-mb-6">
				<div className="tw-col-span-12 md:tw-col-span-6">
					<button type="button" className={`eemts-team-cat-card tw-w-full tw-text-start${teamTab === 'board' ? ' is-selected' : ''}`} aria-pressed={teamTab === 'board'} onClick={() => setTeamTab('board')}>
						<div className="tw-flex tw-justify-between tw-items-center">
							<div>
								<h6 className="eemts-card-title tw-mb-1">{tr('National Board')}</h6>
								<div className="eemts-team-cat-count eemts-tabular">
									{fmt(boardList.length)} <span className="eemts-card-sub tw-font-normal">{tr('Members')}</span>
								</div>
							</div>
							<span className="eemts-team-cat-cta">
								{tr('View Board')} <Icon name="arrowUpRight" className="eemts-icon-xs" />
							</span>
						</div>
					</button>
				</div>
				<div className="tw-col-span-12 md:tw-col-span-6">
					<button type="button" className={`eemts-team-cat-card tw-w-full tw-text-start${teamTab === 'staff' ? ' is-selected' : ''}`} aria-pressed={teamTab === 'staff'} onClick={() => setTeamTab('staff')}>
						<div className="tw-flex tw-justify-between tw-items-center">
							<div>
								<h6 className="eemts-card-title tw-mb-1">{tr('National Staff')}</h6>
								<div className="eemts-team-cat-count eemts-tabular">
									{fmt(staffList.length)} <span className="eemts-card-sub tw-font-normal">{tr('Members')}</span>
								</div>
							</div>
							<span className="eemts-team-cat-cta">
								{tr('View Staff')} <Icon name="arrowUpRight" className="eemts-icon-xs" />
							</span>
						</div>
					</button>
				</div>
			</div>

			<div className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-2 tw-mb-4">
				<div className="tw-font-semibold eemts-ui-small tw-text-eemts-text">{teamTab === 'board' ? tr('National Board Roster') : tr('National Staff Roster')}</div>
				<Segmented
					size="sm"
					label={tr('Filter team status')}
					value={statusFilter}
					onChange={setStatusFilter}
					options={(['Current', 'Left', 'All'] as const).map((st) => ({ value: st, label: tr(st) }))}
				/>
			</div>

			<div className="eemts-ui-table-wrap">
				<table className="eemts-ui-table eemts-airy-table tw-align-middle tw-mb-0">
					<thead>
						<tr>
							<th>{tr('Name')}</th>
							<th>{tr('Role')}</th>
							<th>{tr('Phone Number')}</th>
							<th>{tr('Year Joined')}</th>
							<th>{tr('Area of Expertise')}</th>
							<th>{tr('Status')}</th>
							<th className="tw-text-end">{tr('Action')}</th>
						</tr>
					</thead>
					<tbody>
						{filtered.length ? (
							filtered.map((m, idx) => {
								const isLeft = m.memberStatus === 'Left';
								return (
									<tr key={`${m.isPortal ? 'p' : 'c'}-${m.id ?? idx}`}>
										<td>
											<button type="button" className="eemts-rx-row-trigger tw-inline-flex tw-items-center tw-gap-2" onClick={() => getGovernanceHub()?.openTeamMember?.(m)}>
												<span className="eemts-gov-avatar-sm">{initials(m.fullName)}</span>
												<span className="tw-font-semibold tw-text-eemts-text">{m.fullName}</span>
											</button>
										</td>
										<td>{m.roleTitle}</td>
										<td className="eemts-tabular">{m.phoneNumber || '—'}</td>
										<td className="eemts-tabular">{m.yearJoined || '—'}</td>
										<td>{m.expertiseArea || '—'}</td>
										<td>
											{isLeft ? (
												<span className="eemts-soft-badge">{m.yearLeft ? `${tr('Left')} (${m.yearLeft})` : tr('Left')}</span>
											) : (
												<span className="eemts-badge-green-soft">{tr('Current')}</span>
											)}
										</td>
										<td className="tw-text-end tw-whitespace-nowrap">
											{scope.canManageTeam && !m.isPortal ? (
												<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" onClick={() => getGovernanceHub()?.openEditTeamMember?.(m)}>
													{tr('Edit')}
												</button>
											) : (
												<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline" onClick={() => getGovernanceHub()?.openTeamMember?.(m)}>
													{tr('Details')}
												</button>
											)}
										</td>
									</tr>
								);
							})
						) : (
							<tr>
								<td colSpan={7} className="tw-text-center tw-text-eemts-muted-text tw-py-6">
									{statusFilter === 'Current' ? tr('No current members in this list.') : statusFilter === 'Left' ? tr('No left members in this list.') : tr('No members in this list.')}
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>
		</section>
	);
}

function Skeleton() {
	return (
		<div aria-busy="true" aria-label={tr('Loading ministry workspace')}>
			<div className="eemts-card tw-p-6 tw-mb-6">
				<div className="eemts-skel eemts-skel-lg tw-mb-2" style={{ width: '38%' }} />
				<div className="eemts-skel" style={{ width: '55%' }} />
			</div>
			<div className="tw-grid tw-grid-cols-12 tw-gap-4 md:tw-gap-6 tw-mb-6">
				{[0, 1, 2, 3].map((i) => (
					<div key={i} className="tw-col-span-6 md:tw-col-span-3">
						<div className="eemts-mini-kpi">
							<div className="eemts-skel tw-mb-2" style={{ width: 36, height: 36, borderRadius: 10 }} />
							<div className="eemts-skel eemts-skel-lg tw-mb-2" style={{ width: '50%' }} />
							<div className="eemts-skel" style={{ width: '75%' }} />
						</div>
					</div>
				))}
			</div>
			<div className="eemts-card tw-p-6 tw-mb-6">
				<div className="eemts-skel eemts-skel-lg tw-mb-4" style={{ width: '28%' }} />
				<div className="eemts-skel" style={{ height: 84, borderRadius: 14 }} />
			</div>
		</div>
	);
}

/* ------------------------------------------------------------------ screen */

export function RestocksScreen() {
	useLocaleVersion();
	const scope = useLegacyState(() => getGovernanceHub()?.getCurrent() ?? null);
	const load = useLegacyState(() => getGovernanceHub()?.getLoadState() ?? { loading: false, error: '' });
	/** The directory tab picked for one scope; a new scope opens on its default, like loadScope(). */
	const [dirPick, setDirPick] = useState<{ scopeId: string; tab: DirectoryTab } | null>(null);

	// The hub loads its first scope when its tab is first opened by an authorized National Director.
	const signedIn = useLegacyState((s) => Boolean(s.context));
	const isNationalDirector = useLegacyState((s) => canAccessNationHub(s.context));
	const opened = usePaneOpened('restocks');
	useEffect(() => {
		if (!signedIn || !isNationalDirector || !opened) return;
		const hub = getGovernanceHub();
		if (hub && !hub.getCurrent() && !hub.getLoadState().loading) void hub.ensureLoaded();
	}, [signedIn, isNationalDirector, opened]);

	if (signedIn && !isNationalDirector) {
		return (
			<div className="eemts-rx-governance">
				<section className="eemts-card tw-p-6 tw-text-center" aria-label={tr('National Director Access Only')}>
					<div className="eemts-mini-kpi-icon tw-mx-auto tw-mb-3">
						<Icon name="shieldCheck" className="eemts-icon-md" />
					</div>
					<h4 className="eemts-card-title tw-mb-2">{tr('National Director Access Only')}</h4>
					<p className="eemts-card-sub tw-mb-4" style={{ maxWidth: 440, marginInline: 'auto' }}>
						{tr('Strategic planning, material inventory, and national ministry governance are restricted exclusively to National Directors.')}
					</p>
					<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-primary tw-font-semibold" onClick={() => showPortalTabByPaneId('analytics')}>
						{tr('Return to Dashboard')}
					</button>
				</section>
			</div>
		);
	}

	const scopeId = scope ? `${scope.scopeType}:${scope.scopeKey}` : '';
	const dirTab = dirPick && dirPick.scopeId === scopeId ? dirPick.tab : defaultDirectoryTab(scope?.scopeType ?? 'global');

	let body: ReactNode;
	if (load.error) {
		body = (
			<div className="eemts-card tw-p-6 tw-mb-6 eemts-rx-danger-text eemts-ui-small" role="alert">
				{tr('Unable to load ministry workspace')}: {load.error}{' '}
				<button type="button" className="eemts-ui-btn eemts-ui-btn-sm eemts-btn-outline tw-font-semibold tw-ms-2" onClick={() => void getGovernanceHub()?.reload()}>
					<Icon name="refresh" className="eemts-icon-xs tw-me-1" />
					{tr('Retry')}
				</button>
			</div>
		);
	} else if (load.loading || !scope) {
		body = <Skeleton />;
	} else {
		body = (
			<div className="eemts-scope-entering" key={scopeId}>
				<Hero scope={scope} />
				<StrategicPlanning scope={scope} />
				<StockSection scope={scope} />
				{scope.scopeType === 'nation' ? <SaturationMapCard forcedNation={scope.displayName} compact /> : null}
				<TrainingPrograms scope={scope} />
				<Directory scope={scope} tab={dirTab} onTab={(tab) => setDirPick({ scopeId, tab })} />
				<TeamSection scope={scope} />
			</div>
		);
	}

	return (
		<div className="eemts-rx-governance">
			{scope && !load.loading ? <Breadcrumbs scope={scope} /> : null}
			{body}
		</div>
	);
}
