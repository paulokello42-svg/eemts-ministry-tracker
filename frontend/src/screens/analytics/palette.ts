/**
 * Chart colours for the Analytics screen (6.10.0, audit A6). One colour per measure, the same in
 * every chart, taken from the --ee-* brand tokens (BRAND_TOKENS.md). The page's computed tokens win
 * when the stylesheet is loaded; the fallbacks are the token values for each theme.
 */

export interface ChartPalette {
	/** People trained in completed workshops. */
	trained: string;
	/** Children reached by implementation classes. */
	reached: string;
	/** Hero stacked trajectory bars — non-peak month fills. */
	heroReachedRest: string;
	heroTrainedRest: string;
	churchesTrained: string;
	launchingClasses: string;
	/** Lifecycle doughnut, in LIFECYCLE_STATUSES order: Scheduled, Ongoing, Graduated, Halted. */
	status: [string, string, string, string];
	/** The empty doughnut ring. */
	emptyRing: string;
	/** Slice separators: the card surface. */
	surface: string;
	gaugeOn: string;
	gaugeOff: string;
}

const LIGHT: ChartPalette = {
	trained: '#003595',
	reached: '#4f87a9',
	heroReachedRest: '#ebf0f9',
	heroTrainedRest: '#b7cbed',
	churchesTrained: '#81a7a1',
	launchingClasses: '#34635c',
	status: ['#d2cba4', '#4f87a9', '#81a7a1', '#c22026'],
	emptyRing: '#f3f5f7',
	surface: '#ffffff',
	gaugeOn: '#003595',
	gaugeOff: '#e6edf5',
};

const DARK: ChartPalette = {
	trained: '#5896ff',
	reached: '#6bb0d9',
	heroReachedRest: '#253452',
	heroTrainedRest: '#3a5178',
	churchesTrained: '#88b8b1',
	launchingClasses: '#8ad8cc',
	status: ['#d2cba4', '#6bb0d9', '#88b8b1', '#c22026'],
	emptyRing: '#253452',
	surface: '#131c31',
	gaugeOn: '#5896ff',
	gaugeOff: '#253452',
};

function token(name: string, fallback: string): string {
	if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return fallback;
	const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	return value || fallback;
}

export function chartPalette(isDark: boolean): ChartPalette {
	const base = isDark ? DARK : LIGHT;
	return {
		...base,
		trained: token('--ee-blue', base.trained),
		reached: token('--ee-light-blue', base.reached),
		churchesTrained: token('--ee-muted-green', base.churchesTrained),
		launchingClasses: token('--ee-muted-green-deep', base.launchingClasses),
		gaugeOn: token('--ee-blue', base.gaugeOn),
	};
}
