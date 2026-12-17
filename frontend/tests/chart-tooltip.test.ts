import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	CHART_TOOLTIP_ID,
	centerTextPlugin,
	chartTheme,
	churchConfig,
	compareConfig,
	externalTooltipHandler,
	hideChartTooltip,
	statusConfig,
	trajectoryConfig,
	type ChartTooltipContext,
} from '../src/screens/analytics/charts';
import { computeAnalytics } from '../src/screens/analytics/model';

const NOW = new Date('2026-12-13T12:00:00Z');
const LABELS = {
	participant_term: 'Leaders',
	reached_label: 'People Reached',
	ongoing_label: 'People Being Taught',
	graduated_label: 'People Graduated',
	target_label: 'Target',
	enrolled_label: 'Enrolled',
};

function makeModel(hasImpl = true) {
	return computeAnalytics(
		{
			workshops: [{ programId: 1, programName: 'EE Classic', status: 'Completed', startDate: '2026-03-10', participants: 20, churches: 3 }],
			implementations: hasImpl
				? [{ programId: 2, programName: 'Hope for Kids', status: 'Graduated', startDate: '2026-04-01', distDate: '2026-06-01', gradChildren: 25, actualEnrolled: 30 }]
				: [],
			categoryLabels: LABELS,
			activeProgramId: null,
		},
		NOW,
	);
}

describe('Portal Chart.js tooltips & centerTextPlugin (R1.1)', () => {
	afterEach(() => {
		document.body.innerHTML = '';
		vi.restoreAllMocks();
	});

	it('centerTextPlugin hooks beforeDatasetsDraw (not afterDraw) and draws center count + sublabel', () => {
		expect(typeof centerTextPlugin.beforeDatasetsDraw).toBe('function');
		expect('afterDraw' in centerTextPlugin).toBe(false);

		const fillText = vi.fn();
		const save = vi.fn();
		const restore = vi.fn();
		centerTextPlugin.beforeDatasetsDraw({
			config: { options: { plugins: { eemtsCenterText: { text: '12', sub: 'Classes', color: '#231f20', subColor: '#5f686d' } } } },
			ctx: { save, restore, fillText, textAlign: '', textBaseline: '', fillStyle: '', font: '' } as unknown as CanvasRenderingContext2D,
			chartArea: { left: 10, right: 110, top: 20, bottom: 120 },
		});

		expect(save).toHaveBeenCalledTimes(1);
		expect(restore).toHaveBeenCalledTimes(1);
		expect(fillText).toHaveBeenNthCalledWith(1, '12', 60, 63);
		expect(fillText).toHaveBeenNthCalledWith(2, 'Classes', 60, 83);
	});

	it('configures external HTML tooltip with enabled: false and preserves callbacks across all 4 chart configs', () => {
		const theme = chartTheme(false);
		const m = makeModel(true);
		const configs = [
			trajectoryConfig(m, 'Reached', 'Trained', theme),
			statusConfig(m, ['Planned', 'Ongoing', 'Graduated', 'Halted'], theme),
			churchConfig(m, theme),
			compareConfig(m, theme),
		] as Array<{
			options: {
				plugins: {
					tooltip: {
						enabled: boolean;
						external: unknown;
						eemtsEmpty?: boolean;
						callbacks?: { label?: unknown; footer?: unknown };
					};
				};
			};
		}>;

		for (const cfg of configs) {
			const tip = cfg.options.plugins.tooltip;
			expect(tip.enabled).toBe(false);
			expect(tip.external).toBe(externalTooltipHandler);
			expect(typeof tip.callbacks?.label).toBe('function');
		}
		expect(configs[1]!.options.plugins.tooltip.eemtsEmpty).toBe(false);

		const emptyCfg = statusConfig(makeModel(false), ['Planned', 'Ongoing', 'Graduated', 'Halted'], theme) as {
			options: { plugins: { tooltip: { enabled: boolean; external: unknown; eemtsEmpty?: boolean } } };
		};
		expect(emptyCfg.options.plugins.tooltip.enabled).toBe(false);
		expect(emptyCfg.options.plugins.tooltip.external).toBe(externalTooltipHandler);
		expect(emptyCfg.options.plugins.tooltip.eemtsEmpty).toBe(true);
	});

	it('mounts #eemts-chart-tooltip on document.body, escapes text safely, clamps inside viewport, and hides cleanly', () => {
		const canvas = document.createElement('canvas');
		document.body.appendChild(canvas);
		canvas.getBoundingClientRect = () => ({ left: 950, top: 720, right: 1010, bottom: 760, width: 60, height: 40, x: 950, y: 720, toJSON: () => ({}) });

		Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
		Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });

		const ctx: ChartTooltipContext = {
			chart: { canvas, options: { plugins: { tooltip: { eemtsEmpty: false } } } },
			tooltip: {
				opacity: 1,
				title: ['Mar <script>alert(1)</script>'],
				body: [{ lines: ['People Reached: 35 <b>bold</b>'] }],
				footer: ['Total: 35'],
				labelColors: [{ backgroundColor: '#003595', borderColor: '#003595' }],
				caretX: 50,
				caretY: 35,
			},
		};

		externalTooltipHandler(ctx);

		const el = document.getElementById(CHART_TOOLTIP_ID);
		expect(el).toBeTruthy();
		expect(el!.parentElement).toBe(document.body);
		expect(el!.getAttribute('role')).toBe('tooltip');
		expect(el!.style.position).toBe('fixed');
		expect(el!.style.pointerEvents).toBe('none');
		expect(el!.style.zIndex).toBe('1080');
		expect(el!.style.opacity).toBe('1');
		expect(el!.style.visibility).toBe('visible');

		// Safely rendered via textContent — never injected as DOM script/b elements.
		expect(el!.querySelector('script')).toBeNull();
		expect(el!.querySelector('b')).toBeNull();
		expect(el!.textContent).toContain('<script>alert(1)</script>');
		expect(el!.textContent).toContain('People Reached: 35 <b>bold</b>');

		// Clamped within viewport bounds (margin >= 8px and <= innerWidth/innerHeight - fallback width/height - 8px).
		const left = Number.parseInt(el!.style.left, 10);
		const top = Number.parseInt(el!.style.top, 10);
		expect(left).toBeGreaterThanOrEqual(8);
		expect(left).toBeLessThanOrEqual(1024 - 160 - 8);
		expect(top).toBeGreaterThanOrEqual(8);
		expect(top).toBeLessThanOrEqual(768 - 48 - 8);

		// Hides on opacity === 0.
		externalTooltipHandler({
			chart: { canvas, options: { plugins: { tooltip: { eemtsEmpty: false } } } },
			tooltip: { opacity: 0 },
		});
		expect(el!.style.opacity).toBe('0');
		expect(el!.style.visibility).toBe('hidden');
		expect(el!.getAttribute('aria-hidden')).toBe('true');

		// Re-show then hide via eemtsEmpty: true and hideChartTooltip().
		externalTooltipHandler(ctx);
		expect(el!.style.opacity).toBe('1');
		externalTooltipHandler({
			chart: { canvas, options: { plugins: { tooltip: { eemtsEmpty: true } } } },
			tooltip: { opacity: 1, title: ['Ignored'] },
		});
		expect(el!.style.opacity).toBe('0');

		externalTooltipHandler(ctx);
		expect(el!.style.opacity).toBe('1');
		hideChartTooltip();
		expect(el!.style.opacity).toBe('0');
		expect(el!.style.visibility).toBe('hidden');
	});
});
