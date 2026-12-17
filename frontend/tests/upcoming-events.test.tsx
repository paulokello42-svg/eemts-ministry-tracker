import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UpcomingEventsStrip, mountUpcomingEventsStrip, nationToneClass } from '../src/chrome/UpcomingEventsStrip';
import { OWNED_CLASS, ROOT_ATTR } from '../src/mount';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function isoOffset(days: number): string {
	const d = new Date();
	d.setHours(0, 0, 0, 0);
	d.setDate(d.getDate() + days);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

describe('UpcomingEventsStrip (React Dashboard Hero Calendar Strip)', () => {
	beforeEach(() => {
		delete (window as unknown as Record<string, unknown>).bootstrap;
		window.EEMTS_UI = makeUi();
	});

	afterEach(() => {
		cleanup();
		__resetLegacyStoreForTests();
		delete window.EEMTS_Legacy;
		delete window.EEMTS_UI;
		delete window.EEMTS_I18N;
		delete window.EEMTS_ReactOverlays;
		document.body.innerHTML = '';
	});

	it('renders loading skeletons while workspace data is initially loading', () => {
		window.EEMTS_Legacy = makeLegacy({ isLoading: true, hasLoadedData: false, workshops: [], implementations: [] }).bridge;
		render(<UpcomingEventsStrip />);
		expect(screen.getByLabelText('Loading upcoming events')).toBeTruthy();
	});

	it('renders upcoming workshops and implementations, supports list/carousel switching, and opens RecordDetailDrawer', () => {
		const openRecord = vi.fn().mockReturnValue(true);
		window.EEMTS_ReactOverlays = { openRecord } as unknown as EemtsReactOverlays;
		window.EEMTS_Legacy = makeLegacy({
			hasLoadedData: true,
			isLoading: false,
			workshops: [
				{ code: 'WS-101', host: 'Nairobi Bible Church', location: 'Nairobi', nation: 'Kenya', programName: 'Hope for Kids', status: 'Scheduled', churches: 4, participants: 32, startDate: isoOffset(1), endDate: isoOffset(3) },
				{ code: 'WS-CANC', host: 'Cancelled Workshop', status: 'Cancelled', startDate: isoOffset(2) },
			],
			implementations: [
				{ code: 'IM-202', church: 'Grace Chapel', location: 'Kampala', nation: 'Uganda', programName: 'Hope for Kids', programCategory: 'children', status: 'Currently Ongoing', semester: 1, targetChildren: 60, actualEnrolled: 48, startDate: isoOffset(0), distDate: isoOffset(14) },
				{ code: 'IM-HALT', church: 'Halted Chapel', status: 'Halted', startDate: isoOffset(2) },
			],
		}).bridge;

		render(<UpcomingEventsStrip />);

		expect(screen.getByText('2 Events')).toBeTruthy();
		expect(screen.getByText('Nairobi Bible Church')).toBeTruthy();
		expect(screen.getByText('Grace Chapel')).toBeTruthy();
		expect(screen.queryByText('Cancelled Workshop')).toBeNull();
		expect(screen.queryByText('Halted Chapel')).toBeNull();
		// Mobile-hidden calendar controls & single-row toolbar hooks stay wired cleanly
		expect(document.querySelector('.eemts-rx-upcoming .eemts-cal-months-bar')).not.toBeNull();
		expect(document.querySelector('.eemts-rx-upcoming .eemts-cal-strip-shell')).not.toBeNull();
		expect(document.querySelector('.eemts-rx-upcoming .eemts-ev-today-btn')).not.toBeNull();
		expect(document.querySelector('.eemts-rx-upcoming .eemts-ev-calendar-btn')).not.toBeNull();

		// Switch to List mode
		fireEvent.click(screen.getByRole('button', { name: /List/ }));
		expect(screen.getByText(/4 Churches · 32 Trainees/)).toBeTruthy();
		expect(screen.getByText(/Sem 1 · 48\/60 Children/)).toBeTruthy();
		const listRows = Array.from(document.querySelectorAll('.eemts-cal-list-row'));
		expect(listRows).toHaveLength(2);
		expect(listRows[0]!.classList.contains(nationToneClass('Uganda')) || listRows[1]!.classList.contains(nationToneClass('Uganda'))).toBe(true);
		expect(listRows[0]!.classList.contains(nationToneClass('Kenya')) || listRows[1]!.classList.contains(nationToneClass('Kenya'))).toBe(true);

		// Click event opens React RecordDetailDrawer
		fireEvent.click(screen.getByText('Nairobi Bible Church'));
		expect(openRecord).toHaveBeenCalledWith('workshop', 'WS-101');
	});

	it('assigns deterministic per-nation card background classes, enforces zero raw hexes, and translates UI chrome via tr()', () => {
		expect(nationToneClass('')).toBe('');
		expect(nationToneClass('   ')).toBe('');
		const keTone = nationToneClass('Kenya');
		expect(keTone).toMatch(/^eemts-nat-tone-(?:[0-9]|10|11)$/);
		expect(nationToneClass('  kenya  ')).toBe(keTone);

		const ugTone = nationToneClass('Uganda');
		expect(ugTone).toMatch(/^eemts-nat-tone-(?:[0-9]|10|11)$/);

		const src = readFileSync(resolve(__dirname, '../src/chrome/UpcomingEventsStrip.tsx'), 'utf8');
		expect(src).not.toMatch(/#[0-9a-f]{3,8}\b/i);

		const dict: Record<string, string> = {
			'Schedule Overview': 'Resumen de Agenda',
			Today: 'Hoy',
			'No workshops or implementations scheduled for this selection.': 'No hay eventos para esta seleccion.',
			'Show Active Events': 'Mostrar Eventos Activos',
		};
		window.EEMTS_I18N = {
			getLocale: () => 'es-ES',
			d: (t: string) => dict[t] ?? t,
		} as unknown as typeof window.EEMTS_I18N;
		window.EEMTS_Legacy = makeLegacy({
			hasLoadedData: true,
			isLoading: false,
			workshops: [
				{ code: 'WS-101', host: 'Nairobi Bible Church', location: 'Nairobi', nation: 'Kenya', programName: 'Hope for Kids', status: 'Scheduled', startDate: isoOffset(1), endDate: isoOffset(2) },
			],
			implementations: [],
		}).bridge;

		const { container } = render(<UpcomingEventsStrip />);
		expect(screen.getByText('Resumen de Agenda')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Hoy' })).toBeTruthy();

		const card = container.querySelector('.eemts-cal-event-card');
		expect(card).toBeTruthy();
		expect(card!.classList.contains(keTone)).toBe(true);
		expect(container.querySelector('[translate="no"]')?.textContent).toBe('Nairobi Bible Church');

		// Clicking a day without events reveals translated empty state + Show Active Events button
		const emptyDay = Array.from(container.querySelectorAll<HTMLButtonElement>('.eemts-cal-day-pill')).find((b) => !b.classList.contains('has-events'));
		if (emptyDay) {
			fireEvent.click(emptyDay);
			expect(screen.getByText('No hay eventos para esta seleccion.')).toBeTruthy();
			expect(screen.getByRole('button', { name: 'Mostrar Eventos Activos' })).toBeTruthy();
		}
	});

	it('switches to Calendar tab without Bootstrap JS and mounts cleanly over legacy section', () => {
		document.body.innerHTML = `
			<ul id="eemtsMainTabs" role="tablist">
				<li><button id="tab-btn-analytics" class="eemts-tab-link active" role="tab" aria-controls="pane-analytics" type="button">Dashboard</button></li>
				<li><button id="tab-btn-calendar" class="eemts-tab-link" role="tab" aria-controls="pane-calendar" type="button">Calendar</button></li>
			</ul>
			<div class="eemts-tab-content">
				<div id="pane-analytics" class="eemts-tab-pane active"></div>
				<div id="pane-calendar" class="eemts-tab-pane"></div>
			</div>
			<section id="eemts-dashboard-upcoming-events-section"><div id="legacy-child">Legacy</div></section>
		`;
		window.EEMTS_Legacy = makeLegacy({ hasLoadedData: true, workshops: [], implementations: [] }).bridge;

		let root: ReturnType<typeof mountUpcomingEventsStrip> = null;
		act(() => {
			root = mountUpcomingEventsStrip(document);
		});
		expect(root).not.toBeNull();
		const section = document.getElementById('eemts-dashboard-upcoming-events-section')!;
		expect(section.classList.contains(OWNED_CLASS)).toBe(true);
		expect(section.querySelector(`[${ROOT_ATTR}="upcoming-events"]`)).not.toBeNull();

		// Render directly to test Calendar button click
		act(() => {
			root?.unmount();
		});
		cleanup();
		const { container } = render(<UpcomingEventsStrip />);
		const calBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Calendar'));
		expect(calBtn).toBeTruthy();
		fireEvent.click(calBtn!);
		expect(document.getElementById('tab-btn-calendar')!.classList.contains('active')).toBe(true);
		expect(document.getElementById('pane-calendar')!.getAttribute('data-eemts-pane-open')).toBe('1');
	});
});
