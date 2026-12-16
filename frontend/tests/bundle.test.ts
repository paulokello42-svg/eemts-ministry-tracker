import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { GovernanceHub } from '../src/governance';
import { makeGovernanceHub, makeLegacy } from './fakeLegacy';

const bundlePath = resolve(dirname(fileURLToPath(import.meta.url)), '../../eemts-ministry-tracker/assets/react/eemts-react.min.js');
let importSeq = 0;

/**
 * Runs the shipped ES module bundle the way the browser does (<script type="module"> after state.min.js),
 * resolving real on-demand lazy chunks from assets/react/chunks/*.min.js.
 */
describe.skipIf(!existsSync(bundlePath))('built bundle (assets/react/eemts-react.min.js)', () => {
	beforeEach(() => {
		document.body.innerHTML = '<div id="pane-restocks"><div class="legacy">Legacy</div></div><div id="pane-workshops"><div class="legacy">Legacy</div></div>';
		delete window.EEMTS_React;
	});

	async function runBundle(): Promise<void> {
		importSeq += 1;
		await import(/* @vite-ignore */ `${pathToFileURL(bundlePath).href}?run=${importSeq}`);
	}

	it('is a production ES module build that only statically imports vendor-react and shared-core', async () => {
		const entrySrc = readFileSync(bundlePath, 'utf8');
		const staticImports = entrySrc.match(/import[^;]+from"[^"]+"/g) ?? [];
		expect(staticImports.every((line) => /\.\/chunks\/(vendor-react|shared-core)-[\w-]{8}\.min\.js/.test(line))).toBe(true);

		window.EEMTS_CONFIG = { version: '6.9.1', restUrl: '/wp-json/eemts/v1', nonce: 'n', react: { screens: [], available: true } };
		await runBundle();
		expect(window.EEMTS_React?.build).toBe('production');
		expect(window.EEMTS_React?.version).toBe('6.9.1');
	});

	it('leaves legacy panes untouched when no known screen is enabled', async () => {
		window.EEMTS_CONFIG = { version: '6.9.1', restUrl: '/wp-json/eemts/v1', nonce: 'n', react: { screens: ['galaxy'], available: true } };
		await runBundle();
		expect(window.EEMTS_React?.mounted()).toEqual([]);
		const pane = document.getElementById('pane-restocks')!;
		expect(pane.className).toBe('');
		expect(pane.innerHTML).toBe('<div class="legacy">Legacy</div>');
	});

	it('mounts every migrated screen over its hidden legacy pane', async () => {
		document.body.insertAdjacentHTML('beforeend', '<div id="pane-implementations"><div class="legacy">Legacy</div></div><div id="pane-calendar"><div class="legacy">Legacy</div></div><div id="pane-admin"><div class="legacy">Legacy</div></div><div id="pane-analytics"><div class="legacy"><div id="eemts-strategic-plan-card">Plan</div></div></div><div id="pane-stories"><div class="legacy">Legacy</div></div>');
		document.getElementById('pane-restocks')!.insertAdjacentHTML('beforeend', '<section id="eemts-nation-stock-anchor">Stock</section>');
		window.EEMTS_Legacy = makeLegacy({
			workshops: [{ code: 'KEN-WS-001', programId: 1, programName: 'EE', nation: 'Kenya', status: 'Completed', storyCount: 1 }],
			implementations: [{ code: 'KEN-IM-001', programId: 2, programName: 'Hope for Kids', nation: 'Kenya', status: 'Graduated', storyCount: 1 }],
			strategicPlan: { year: 2026, totalCompleted: 1, totalTarget: 5, overallPct: 20, byProgram: [{ programId: 1, programName: 'EE', completed: 1, target: 5, pct: 20 }] },
		}).bridge;
		delete window.Chart;
		window.EEMTS_GovernanceHub = makeGovernanceHub({ scopeType: 'nation', scopeKey: 'Kenya', displayName: 'Kenya', showStock: true, stories: [{ id: 1, recordType: 'workshop', recordCode: 'KEN-WS-001', storyTitle: 'Revival' }], stats: { workshopsTotal: 1, workshopsCompleted: 1 } }) as unknown as GovernanceHub;
		window.EEMTS_CONFIG = { version: '6.9.1', restUrl: '/wp-json/eemts/v1', nonce: 'n', react: { screens: ['workshops', 'implementations', 'calendar', 'admin', 'analytics', 'stories', 'restocks', 'forms'], available: true } };
		try {
			await runBundle();
			expect(window.EEMTS_React?.mounted()).toEqual(['workshops', 'implementations', 'calendar', 'admin', 'analytics', 'stories', 'restocks', 'forms']);
			// The record forms and overlays hosts register themselves for legacy scripts.
			await waitFor(() => expect(typeof window.EEMTS_ReactForms?.openWorkshop).toBe('function'), { timeout: 4000 });
			expect(typeof window.EEMTS_ReactForms?.openImplementation).toBe('function');
			await waitFor(() => expect(typeof window.EEMTS_ReactOverlays?.openCommandSearch).toBe('function'), { timeout: 4000 });
			expect(typeof window.EEMTS_ReactOverlays?.openRecord).toBe('function');
			expect(document.querySelector('[data-eemts-react-forms]')).not.toBeNull();
			expect(document.querySelector('[data-eemts-react-overlays]')).not.toBeNull();
			// The bundle has its own React copy, so this file's act() cannot flush it: wait for the DOM instead.
			for (const [id, code] of [
				['workshops', 'KEN-WS-001'],
				['implementations', 'KEN-IM-001'],
			] as const) {
				const pane = document.getElementById(`pane-${id}`)!;
				await waitFor(() => expect(pane.querySelector('[data-eemts-react-root] tbody')?.textContent ?? '').toContain(code));
				expect(pane.classList.contains('eemts-react-owned')).toBe(true);
				expect(pane.querySelector(':scope > .legacy')).not.toBeNull();
			}
			const cal = document.getElementById('pane-calendar')!;
			await waitFor(() => expect(cal.querySelectorAll('[data-eemts-react-root] [data-cal-cell-iso]').length).toBeGreaterThanOrEqual(35));
			expect(cal.classList.contains('eemts-react-owned')).toBe(true);
			// No context yet: the admin screen renders its access notice without calling admin endpoints.
			const adm = document.getElementById('pane-admin')!;
			await waitFor(() => expect(adm.querySelector('[data-eemts-react-root]')?.textContent ?? '').toContain('available to administrators'));
			// Analytics ranks Kenya and renders Strategic Plan, Story Coach and Identity Wall natively in React.
			const ana = document.getElementById('pane-analytics')!;
			await waitFor(() => expect(ana.querySelector('[data-eemts-react-root] table.eemts-airy-table tbody')?.textContent ?? '').toContain('Kenya'));
			expect(ana.querySelector('[data-eemts-react-root] section[aria-label="Annual Strategic Plan"]')).not.toBeNull();
			expect(ana.querySelector('[data-eemts-react-root] aside[aria-label="EE Story Coaching"]')).not.toBeNull();
			expect(ana.querySelector('[data-eemts-react-root] section[aria-label="Evangelism Explosion Identity Wall"]')).not.toBeNull();
			const sto = document.getElementById('pane-stories')!;
			await waitFor(() => expect(sto.querySelector('[data-eemts-react-root] article')?.textContent ?? '').toContain('Revival'));
			// The governance hub: Kenya's hero, Strategic Planning, and Material Inventory sections.
			const gov = document.getElementById('pane-restocks')!;
			await waitFor(() => expect(gov.querySelector('[data-eemts-react-root] h2')?.textContent ?? '').toBe('Kenya'));
			expect(gov.querySelector('[data-eemts-react-root] section[aria-label="Strategic Planning"]')).not.toBeNull();
			expect(gov.querySelector('[data-eemts-react-root] section[aria-label="Material Inventory"]')).not.toBeNull();
			expect(gov.classList.contains('eemts-react-owned')).toBe(true);
		} finally {
			delete window.EEMTS_Legacy;
			delete window.EEMTS_GovernanceHub;
			delete window.EEMTS_ReactForms;
			delete window.EEMTS_ReactOverlays;
			delete window.EEMTS_ReactConfirm;
		}
	});
});
