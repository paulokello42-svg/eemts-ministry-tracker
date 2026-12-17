import { afterEach, describe, expect, it } from 'vitest';
import { formatAuthTitle, formatStoryReaderTitle, formatWorkspaceTitle, setDocumentTitle } from '../src/runtime/titleSync';

describe('titleSync (6.11.3)', () => {
	const origTitle = document.title;

	afterEach(() => {
		document.title = origTitle;
	});

	it('formats clean, scoped workspace titles without badge digits', () => {
		expect(formatWorkspaceTitle({ tabKey: 'analytics', scopeLevel: 'global' })).toBe('Dashboard — Global | EEMTS');
		expect(formatWorkspaceTitle({ tabKey: 'workshops', scopeLevel: 'nation', scopeName: 'Kenya' })).toBe('Workshops — Kenya | EEMTS');
		expect(formatWorkspaceTitle({ tabKey: 'implementations', scopeLevel: 'region', scopeName: 'East Africa' })).toBe('Implementations — East Africa | EEMTS');
		expect(formatWorkspaceTitle({ tabKey: 'restocks', scopeLevel: 'nation', scopeName: 'Uganda' })).toBe('National Hub — Uganda | EEMTS');
		expect(formatWorkspaceTitle({ tabKey: 'restocks', scopeLevel: 'continent', scopeName: 'Africa' })).toBe('Continental Hub — Africa | EEMTS');
		expect(formatWorkspaceTitle({ tabKey: 'admin', scopeLevel: 'global' })).toBe('Admin Console | EEMTS');
	});

	it('formats contextual auth screen titles', () => {
		expect(formatAuthTitle('welcome')).toBe('EEMTS — Evangelism Explosion International');
		expect(formatAuthTitle('email')).toBe('Sign In — EEMTS');
		expect(formatAuthTitle('pin')).toBe('PIN Verification — EEMTS');
		expect(formatAuthTitle('totp')).toBe('Two-Factor Verification — EEMTS');
		expect(formatAuthTitle('nd-wizard')).toBe('National Setup — EEMTS');
	});

	it('truncates long story titles cleanly with an ellipsis', () => {
		const shortTitle = formatStoryReaderTitle('Pastor Grace Equips 12 Churches');
		expect(shortTitle).toBe('Pastor Grace Equips 12 Churches — Stories | EEMTS');

		const longTitle = formatStoryReaderTitle('How One Small Rural Church Transformed an Entire Province Through EE Training');
		expect(longTitle).toMatch(/… — Stories \| EEMTS$/);
		expect(longTitle.split(' — ')[0]!.length).toBeLessThanOrEqual(44);
	});

	it('sets document.title via setDocumentTitle', () => {
		setDocumentTitle('Dashboard — Global | EEMTS');
		expect(document.title).toBe('Dashboard — Global | EEMTS');
	});
});
