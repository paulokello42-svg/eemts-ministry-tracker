import { describe, expect, it } from 'vitest';
import { filterWorkshops, isMissingStory, isOverdue, summarize, type Workshop } from '../src/screens/workshops/model';

const TODAY = '2026-06-15';
const ws = (over: Partial<Workshop>): Workshop => ({ code: 'KEN-WS-001', programId: 1, programName: 'EE Classic', nation: 'Kenya', status: 'Scheduled', ...over });

describe('workshop lifecycle rules (same as state.js renderTables)', () => {
	it('flags open workshops whose last day has passed as overdue', () => {
		expect(isOverdue(ws({ status: 'Scheduled', startDate: '2026-06-01', endDate: '2026-06-14' }), TODAY)).toBe(true);
		expect(isOverdue(ws({ status: 'Ongoing', startDate: '2026-06-01' }), TODAY)).toBe(true);
		expect(isOverdue(ws({ status: 'Scheduled', startDate: '2026-06-01', endDate: '2026-06-15' }), TODAY)).toBe(false);
		expect(isOverdue(ws({ status: 'Completed', endDate: '2026-01-01' }), TODAY)).toBe(false);
		expect(isOverdue(ws({ status: 'Scheduled' }), TODAY)).toBe(false);
	});

	it('flags completed workshops without stories', () => {
		expect(isMissingStory(ws({ status: 'Completed', storyCount: 0 }))).toBe(true);
		expect(isMissingStory(ws({ status: 'Completed', storyCount: '2' }))).toBe(false);
		expect(isMissingStory(ws({ status: 'Scheduled', storyCount: 0 }))).toBe(false);
	});

	it('sums KPIs over completed workshops only', () => {
		const s = summarize(
			[
				ws({ status: 'Completed', churches: 3, participants: '20', tbUsed: 5, abUsed: 2, abImpl: 1, storyCount: 1 }),
				ws({ status: 'Completed', churches: 2, participants: 10, storyCount: 0 }),
				ws({ status: 'Scheduled', churches: 99, participants: 99, endDate: '2026-01-01' }),
			],
			TODAY,
		);
		expect(s).toEqual({ total: 3, completed: 2, churches: 5, trainees: 30, books: 8, overdue: 1, missingStory: 1 });
	});
});

describe('filterWorkshops', () => {
	const rows = [
		ws({ code: 'KEN-WS-001', host: 'Grace Church', status: 'Completed', storyCount: 0 }),
		ws({ code: 'UGA-WS-002', nation: 'Uganda', host: 'Hope Chapel', language: 'Luganda', status: 'Scheduled', endDate: '2026-01-01' }),
		ws({ code: 'TZA-WS-003', nation: 'Tanzania', status: 'Cancelled' }),
	];
	const codes = (r: Workshop[]) => r.map((w) => w.code);

	it('matches search text across code, host, location, nation, program and language', () => {
		expect(codes(filterWorkshops(rows, { query: '  luganda ', status: 'ALL', alert: 'ALL' }, TODAY))).toEqual(['UGA-WS-002']);
		expect(codes(filterWorkshops(rows, { query: 'grace', status: 'ALL', alert: 'ALL' }, TODAY))).toEqual(['KEN-WS-001']);
	});

	it('combines status and alert filters', () => {
		expect(codes(filterWorkshops(rows, { query: '', status: 'Cancelled', alert: 'ALL' }, TODAY))).toEqual(['TZA-WS-003']);
		expect(codes(filterWorkshops(rows, { query: '', status: 'ALL', alert: 'OVERDUE' }, TODAY))).toEqual(['UGA-WS-002']);
		expect(codes(filterWorkshops(rows, { query: '', status: 'ALL', alert: 'MISSING_STORY' }, TODAY))).toEqual(['KEN-WS-001']);
	});
});
