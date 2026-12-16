import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UpcomingEventsStrip, mountUpcomingEventsStrip } from '../src/chrome/UpcomingEventsStrip';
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

		// Click event opens React RecordDetailDrawer
		fireEvent.click(screen.getByText('Nairobi Bible Church'));
		expect(openRecord).toHaveBeenCalledWith('workshop', 'WS-101');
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
