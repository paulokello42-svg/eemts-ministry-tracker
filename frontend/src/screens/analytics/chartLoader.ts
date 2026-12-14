/**
 * On-demand Chart.js loader.
 *
 * Keeps the ~200 KB Chart.js CDN script off the Sign-In screen and non-Dashboard deep links while
 * letting all four AnalyticsScreen canvases share a single in-flight Promise and draw immediately
 * once loaded (or synchronously when window.Chart is already present, e.g. from cache or tests).
 */

let inFlight: Promise<EemtsChartConstructor | null> | null = null;

export function loadChartJs(): Promise<EemtsChartConstructor | null> {
	if (typeof window === 'undefined') return Promise.resolve(null);
	if (window.Chart) return Promise.resolve(window.Chart);
	if (inFlight) return inFlight;

	const cfg = window.EEMTS_CONFIG?.chartJs;
	const url = cfg?.url ? String(cfg.url) : '';
	if (!url) return Promise.resolve(null);

	inFlight = new Promise<EemtsChartConstructor | null>((resolve) => {
		const existing = document.querySelector<HTMLScriptElement>('script[data-eemts-chartjs="1"]');
		if (existing) {
			if (window.Chart) {
				resolve(window.Chart);
				return;
			}
			existing.addEventListener('load', () => resolve(window.Chart ?? null), { once: true });
			existing.addEventListener(
				'error',
				() => {
					inFlight = null;
					resolve(null);
				},
				{ once: true },
			);
			return;
		}

		const script = document.createElement('script');
		script.src = url;
		script.async = true;
		script.crossOrigin = 'anonymous';
		if (cfg?.integrity) script.integrity = String(cfg.integrity);
		script.setAttribute('data-eemts-chartjs', '1');
		script.addEventListener('load', () => resolve(window.Chart ?? null), { once: true });
		script.addEventListener(
			'error',
			() => {
				script.remove();
				inFlight = null;
				resolve(null);
			},
			{ once: true },
		);
		document.head.appendChild(script);
	});

	return inFlight;
}

/** Test helper: resets the cached loader promise between unit tests. */
export function __resetChartLoaderForTests(): void {
	inFlight = null;
}
