import { describe, expect, it } from 'vitest';
import { windowedAllTimeLabel } from '../src/chrome/chromeHelpers';
import type { LegacyState } from '../src/legacy';

/** 6.9.6 (audit P2-7): /data loads recent years first, and labels must not claim "All Time" then. */
describe('windowedAllTimeLabel', () => {
	const base = { programs: [], activeContinent: '', activeRegion: '', activeNation: '', activeYear: 'ALL', activeProgramId: 0 } as unknown as LegacyState;

	it('says which years the figures cover while older years are not loaded', () => {
		expect(windowedAllTimeLabel({ ...base, dataWindow: { from: '2022-01-01', olderYears: ['2019'] } })).toBe('Since 2022');
	});

	it('says All Time when nothing is left out', () => {
		expect(windowedAllTimeLabel(base)).toBe('All Time');
		expect(windowedAllTimeLabel({ ...base, dataWindow: { from: '2022-01-01', olderYears: [] } })).toBe('All Time');
		expect(windowedAllTimeLabel({ ...base, loadAllYears: true, dataWindow: { from: '', olderYears: [] } })).toBe('All Time');
	});
});
