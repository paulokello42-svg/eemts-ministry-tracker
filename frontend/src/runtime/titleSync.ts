/**
 * Professional, concise browser tab titles across the EEMTS portal lifecycle.
 * Avoids badge counts leaking from DOM tab buttons and shortens long titles for browser tabs.
 */
import { tr } from '../i18n';

export type ScopeLevel = 'global' | 'continent' | 'region' | 'nation';

export interface WorkspaceTitleInput {
	tabKey: string;
	scopeLevel: ScopeLevel;
	scopeName?: string;
	brandShort?: string;
}

const HUB_TITLE_BY_SCOPE: Record<ScopeLevel, string> = {
	nation: 'National Hub',
	region: 'Regional Hub',
	continent: 'Continental Hub',
	global: 'Global Hub',
};

const SCREEN_TITLES: Record<string, string> = {
	analytics: 'Dashboard',
	workshops: 'Workshops',
	implementations: 'Implementations',
	calendar: 'Calendar',
	stories: 'Stories',
	admin: 'Admin Console',
};

const STORY_TITLE_MAX_LEN = 44;

export function resolveScreenTitle(tabKey: string, scopeLevel: ScopeLevel): string {
	const key = String(tabKey || 'analytics').trim();
	if (key === 'restocks') {
		return HUB_TITLE_BY_SCOPE[scopeLevel] ?? 'National Hub';
	}
	return SCREEN_TITLES[key] ?? 'Dashboard';
}

export function formatWorkspaceTitle({
	tabKey,
	scopeLevel,
	scopeName,
	brandShort = 'EEMTS',
}: WorkspaceTitleInput): string {
	const brand = String(brandShort || 'EEMTS').trim() || 'EEMTS';
	const key = String(tabKey || 'analytics').trim();
	const screenLabel = tr(resolveScreenTitle(key, scopeLevel));

	if (key === 'admin') {
		return `${screenLabel} | ${brand}`;
	}

	const trimmedScope = String(scopeName || '').trim();
	const scopeLabel = scopeLevel === 'global' || !trimmedScope ? tr('Global') : trimmedScope;
	return `${screenLabel} — ${scopeLabel} | ${brand}`;
}

export function formatAuthTitle(step: string, brandShort = 'EEMTS'): string {
	const brand = String(brandShort || 'EEMTS').trim() || 'EEMTS';
	switch (step) {
		case 'welcome':
			return `${brand} — Evangelism Explosion International`;
		case 'pin':
		case 'setup-pin':
			return `${tr('PIN Verification')} — ${brand}`;
		case 'totp':
		case 'setup-2fa':
			return `${tr('Two-Factor Verification')} — ${brand}`;
		case 'nd-wizard':
			return `${tr('National Setup')} — ${brand}`;
		case 'ifw-pending':
			return `${tr('Access Pending')} — ${brand}`;
		case 'email':
		case 'welcome-sent':
		case 'loading':
		default:
			return `${tr('Sign In')} — ${brand}`;
	}
}

export function formatStoryReaderTitle(storyTitle: string, brandShort = 'EEMTS'): string {
	const brand = String(brandShort || 'EEMTS').trim() || 'EEMTS';
	const compact = String(storyTitle || '').replace(/\s+/g, ' ').trim();
	const clipped =
		compact.length > STORY_TITLE_MAX_LEN
			? `${compact.slice(0, STORY_TITLE_MAX_LEN - 1).trimEnd()}…`
			: compact;
	const storiesLabel = tr('Stories');
	return clipped ? `${clipped} — ${storiesLabel} | ${brand}` : `${storiesLabel} | ${brand}`;
}

export function setDocumentTitle(title: string): void {
	if (typeof document === 'undefined' || !title) return;
	if (document.title !== title) {
		document.title = title;
	}
}

export interface ScopeTitleState {
	activeNation?: string;
	activeRegion?: string;
	activeContinent?: string;
}

export function syncPortalUrlAndTitle(state: ScopeTitleState): void {
	if (typeof window === 'undefined' || typeof document === 'undefined') return;
	try {
		const url = new URL(window.location.href);
		const activeTabBtn = document.querySelector('#eemtsMainTabs .eemts-tab-link.active');
		const tabKey = activeTabBtn ? activeTabBtn.id.replace('tab-btn-', '') : 'analytics';
		url.searchParams.set('tab', tabKey);

		let scopeLevel: ScopeLevel = 'global';
		let scopeName = 'Global';
		if (state.activeNation && state.activeNation !== 'ALL_REGION') {
			url.searchParams.set('scope', 'nation');
			url.searchParams.set('key', state.activeNation);
			scopeLevel = 'nation';
			scopeName = state.activeNation;
		} else if (state.activeRegion && state.activeRegion !== 'ALL_CONTINENT') {
			url.searchParams.set('scope', 'region');
			url.searchParams.set('key', state.activeRegion);
			scopeLevel = 'region';
			scopeName = state.activeRegion;
		} else if (state.activeContinent && state.activeContinent !== 'ALL_GLOBAL') {
			url.searchParams.set('scope', 'continent');
			url.searchParams.set('key', state.activeContinent);
			scopeLevel = 'continent';
			scopeName = state.activeContinent;
		} else {
			url.searchParams.delete('scope');
			url.searchParams.delete('key');
		}

		setDocumentTitle(formatWorkspaceTitle({ tabKey, scopeLevel, scopeName }));
		window.history.replaceState({}, '', url.toString());
	} catch {
		// ignore invalid URL/history states
	}
}
