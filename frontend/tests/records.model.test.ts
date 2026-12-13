import { describe, expect, it } from 'vitest';
import { matchesQuery, paginate, readHiddenColumns, rowPermissions, writeHiddenColumns, type RecordRow } from '../src/records/model';

const KEY = 'eemts_ws_hidden_cols';
const ws = (over: Partial<RecordRow>): RecordRow => ({ code: 'KEN-WS-001', programId: 1, programName: 'EE Classic', nation: 'Kenya', status: 'Scheduled', ...over });

describe('matchesQuery', () => {
	it('matches case-insensitively across the joined fields', () => {
		expect(matchesQuery(['KEN-WS-001', 'Grace Church', undefined], '  grace ')).toBe(true);
		expect(matchesQuery(['KEN-WS-001'], 'hope')).toBe(false);
		expect(matchesQuery([], '   ')).toBe(true);
	});
});

describe('paginate', () => {
	const rows = Array.from({ length: 30 }, (_, i) => i);

	it('slices pages and reports the visible range', () => {
		expect(paginate(rows, 2, 25)).toMatchObject({ page: 2, totalPages: 2, start: 26, end: 30, rows: [25, 26, 27, 28, 29] });
	});

	it('falls back to page 1 when the page is out of range (e.g. after filtering)', () => {
		expect(paginate(rows.slice(0, 5), 3, 25)).toMatchObject({ page: 1, totalPages: 1, start: 1, end: 5 });
	});
});

describe('rowPermissions (mirrors the legacy action buttons)', () => {
	const row = ws({ nation: 'Kenya', createdByEmail: 'Owner@Example.org' });

	it('gives nobody anything without a context', () => {
		expect(rowPermissions(row, null)).toEqual({ canEdit: false, canApprove: false, canArchive: false, deleteMode: 'none' });
	});

	it('lets an owner in an editable nation edit and request deletion', () => {
		const p = rowPermissions(row, { email: 'owner@example.org', editableNations: ['Kenya'], canEnterRecords: true });
		expect(p).toMatchObject({ canEdit: true, deleteMode: 'request' });
	});

	it('does not let a non-owner data clerk edit or request deletion', () => {
		const p = rowPermissions(row, { email: 'clerk@example.org', editableNations: ['Kenya'], canEnterRecords: true });
		expect(p).toMatchObject({ canEdit: false, deleteMode: 'none' });
	});

	it('lets a national director edit any row of their nation', () => {
		expect(rowPermissions(row, { email: 'nd@example.org', editableNations: ['Kenya'], ndNations: ['Kenya'], canEnterRecords: true }).canEdit).toBe(true);
	});

	it('lets deleters delete directly, or review a pending request made by someone else', () => {
		const ctx = { email: 'nd@example.org', editableNations: ['Kenya'], canDeleteRecords: true };
		expect(rowPermissions(row, ctx).deleteMode).toBe('delete');
		expect(rowPermissions(ws({ deletionRequested: true, deletionRequestedBy: 'clerk@example.org' }), ctx).deleteMode).toBe('review');
		// Nobody approves their own deletion request (admins excepted).
		expect(rowPermissions(ws({ deletionRequested: true, deletionRequestedBy: 'ND@example.org' }), ctx).deleteMode).toBe('none');
		expect(rowPermissions(ws({ deletionRequested: true, deletionRequestedBy: 'admin@example.org' }), { email: 'admin@example.org', isAdmin: true }).deleteMode).toBe('review');
	});

	it('gives nothing outside the editable nations', () => {
		const p = rowPermissions(ws({ nation: 'Uganda' }), { email: 'nd@example.org', editableNations: ['Kenya'], canDeleteRecords: true, canEnterRecords: true, ndNations: ['Kenya'] });
		expect(p).toMatchObject({ canEdit: false, deleteMode: 'none' });
	});

	it('exposes verification to leaders and the Comms checkbox to Comms', () => {
		expect(rowPermissions(row, { isLeaderOrAbove: true, isComms: true })).toMatchObject({ canApprove: true, canArchive: true });
	});
});

describe('hidden column storage (shared with the legacy Columns menu)', () => {
	it('reads the legacy key and ignores garbage', () => {
		const store = new Map<string, string>([[KEY, '["col-dates",5,"col-stories"]']]);
		expect(readHiddenColumns({ getItem: (k) => store.get(k) ?? null }, KEY)).toEqual(['col-dates', 'col-stories']);
		expect(readHiddenColumns({ getItem: () => '{not json' }, KEY)).toEqual([]);
		expect(readHiddenColumns(undefined, KEY)).toEqual([]);
	});

	it('writes JSON and survives a throwing storage', () => {
		const store = new Map<string, string>();
		writeHiddenColumns({ setItem: (k, v) => void store.set(k, v) }, KEY, ['col-program']);
		expect(store.get(KEY)).toBe('["col-program"]');
		expect(() =>
			writeHiddenColumns(
				{
					setItem: () => {
						throw new Error('quota');
					},
				},
				KEY,
				['x'],
			),
		).not.toThrow();
	});
});
