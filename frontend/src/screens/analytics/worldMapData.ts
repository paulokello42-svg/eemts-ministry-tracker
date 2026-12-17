/**
 * Offline-safe cartographic vector world landmasses (smooth cubic Beziers on 1000x500 Equirectangular projection),
 * jurisdiction auto-framing, ISO-2 nation centroids, zone ring layout, and spatial pin clustering.
 */

export interface ViewBoxRect {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface MapContinentPreset {
	id: string;
	label: string;
	viewBox: string;
	fallbackLatLng: [number, number];
	matchContinents: ReadonlyArray<string>;
}

export interface VectorLandmass {
	id: string;
	name: string;
	continentGroup: 'Americas' | 'Europe' | 'Africa' | 'Asia' | 'Oceania';
	d: string;
}

export interface RawMapPin {
	ref: string;
	kind: string;
	nation: string;
	zoneId?: number;
	label: string;
	status: string;
	participants?: number;
	city?: string;
	date?: string;
	latitude: number;
	longitude: number;
}

export interface ClusteredPin {
	id: string;
	x: number;
	y: number;
	count: number;
	primaryKind: 'workshop' | 'church' | 'mixed';
	pins: RawMapPin[];
}

export const GLOBAL_VIEWBOX = '0 0 1000 500';

export const CONTINENT_PRESETS: ReadonlyArray<MapContinentPreset> = [
	{ id: 'ALL', label: 'Global', viewBox: GLOBAL_VIEWBOX, fallbackLatLng: [10, 15], matchContinents: [] },
	{ id: 'Africa', label: 'Africa', viewBox: '420 135 245 230', fallbackLatLng: [2, 21], matchContinents: ['Africa'] },
	{
		id: 'Americas',
		label: 'Americas',
		viewBox: '85 35 340 400',
		fallbackLatLng: [12, -75],
		matchContinents: ['North America', 'Latin America', 'South America', 'Americas'],
	},
	{ id: 'Asia', label: 'Asia', viewBox: '555 55 405 255', fallbackLatLng: [26, 95], matchContinents: ['Asia', 'Eurasia'] },
	{ id: 'Europe', label: 'Europe', viewBox: '450 45 185 115', fallbackLatLng: [50, 14], matchContinents: ['Europe', 'Eurasia'] },
	{ id: 'Oceania', label: 'Oceania', viewBox: '780 250 220 160', fallbackLatLng: [-25, 138], matchContinents: ['Oceania'] },
];

export const WORLD_LANDMASSES: ReadonlyArray<VectorLandmass> = [
	{
		id: 'NorthAmerica',
		name: 'North America',
		continentGroup: 'Americas',
		d: 'M42,82 C75,58 145,52 215,56 C272,60 328,74 345,98 C355,114 316,132 292,150 C276,162 276,184 268,184 C258,184 256,166 240,168 C228,170 222,190 206,192 C194,194 184,174 172,158 C152,132 108,118 68,108 C48,103 28,94 42,82 Z',
	},
	{
		id: 'CentralAmerica',
		name: 'Central America & Caribbean',
		continentGroup: 'Americas',
		d: 'M206,192 C220,196 242,204 262,216 C276,224 282,228 278,233 C271,236 254,226 238,214 C222,204 202,199 206,192 Z M268,196 C284,193 302,198 308,205 C295,208 278,204 268,196 Z',
	},
	{
		id: 'Greenland',
		name: 'Greenland',
		continentGroup: 'Americas',
		d: 'M345,26 C375,18 422,20 434,38 C438,54 412,78 390,86 C374,90 356,72 346,52 C340,40 338,28 345,26 Z',
	},
	{
		id: 'SouthAmerica',
		name: 'South America',
		continentGroup: 'Americas',
		d: 'M280,226 C308,214 345,224 378,248 C406,268 412,282 396,312 C382,340 356,374 328,402 C314,414 304,404 306,386 C308,358 302,324 288,296 C276,272 268,240 280,226 Z',
	},
	{
		id: 'Europe',
		name: 'Europe',
		continentGroup: 'Europe',
		d: 'M474,142 C472,126 482,114 498,108 C508,96 520,76 544,64 C568,54 596,62 608,78 C616,94 606,116 588,128 C576,136 566,146 558,144 C550,142 544,128 536,134 C526,142 508,144 488,146 C479,147 475,146 474,142 Z',
	},
	{
		id: 'UK',
		name: 'UK & Ireland',
		continentGroup: 'Europe',
		d: 'M482,92 C490,84 499,88 501,99 C502,107 492,112 484,110 C478,106 477,97 482,92 Z',
	},
	{
		id: 'Africa',
		name: 'Africa',
		continentGroup: 'Africa',
		d: 'M476,154 C506,148 548,154 584,168 C596,174 604,196 626,208 C646,218 646,232 626,248 C610,264 606,294 588,322 C572,346 554,354 542,338 C530,318 524,284 516,258 C508,240 482,238 462,224 C446,212 448,184 462,166 C468,158 470,155 476,154 Z',
	},
	{
		id: 'Madagascar',
		name: 'Madagascar',
		continentGroup: 'Africa',
		d: 'M626,286 C634,282 641,292 637,308 C634,318 624,322 620,314 C618,302 621,290 626,286 Z',
	},
	{
		id: 'Asia',
		name: 'Asia',
		continentGroup: 'Asia',
		d: 'M590,140 C606,112 612,74 646,62 C718,48 824,52 912,72 C956,82 958,104 926,120 C898,134 868,154 842,182 C824,202 802,222 784,238 C774,242 758,218 742,208 C726,200 718,232 708,232 C698,232 688,200 668,194 C652,190 644,218 620,214 C600,210 584,186 588,166 C588,154 584,148 590,140 Z',
	},
	{
		id: 'Japan',
		name: 'Japan',
		continentGroup: 'Asia',
		d: 'M892,126 C902,128 906,142 892,156 C880,168 866,170 864,162 C874,148 884,132 892,126 Z',
	},
	{
		id: 'SoutheastAsia',
		name: 'Southeast Asia Maritime',
		continentGroup: 'Asia',
		d: 'M774,248 C786,252 802,262 812,268 C798,272 782,262 774,248 Z M814,238 C828,234 838,242 834,254 C824,258 812,248 814,238 Z M836,208 C846,208 852,222 846,232 C836,228 832,216 836,208 Z M858,248 C876,246 892,254 894,264 C878,266 862,258 858,248 Z',
	},
	{
		id: 'Oceania',
		name: 'Australia & New Zealand',
		continentGroup: 'Oceania',
		d: 'M818,296 C846,280 894,282 918,304 C934,320 926,348 898,354 C874,358 844,344 820,336 C808,328 806,306 818,296 Z M962,348 C974,342 986,350 978,366 C968,378 952,374 956,360 C958,354 958,350 962,348 Z',
	},
];

// Export compatibility alias.
export const WORLD_CONTINENT_PATHS = WORLD_LANDMASSES;

export const NATION_CENTROIDS: Record<string, [number, number]> = {
	AF: [33.9, 67.7], AL: [41.2, 20.2], DZ: [28.0, 1.7], AO: [-11.2, 17.9], AR: [-38.4, -63.6],
	AU: [-25.3, 133.8], AT: [47.5, 14.6], BD: [23.7, 90.4], BE: [50.5, 4.5], BJ: [9.3, 2.3],
	BO: [-16.3, -63.6], BW: [-22.3, 24.7], BR: [-14.2, -51.9], BG: [42.7, 25.5], BF: [12.2, -1.6],
	BI: [-3.4, 29.9], KH: [12.6, 105.0], CM: [7.4, 12.4], CA: [56.1, -106.3], CF: [6.6, 20.9],
	TD: [15.5, 18.7], CL: [-35.7, -71.5], CN: [35.9, 104.2], CO: [4.6, -74.3], CD: [-4.0, 21.8],
	CG: [-0.2, 15.8], CR: [9.7, -83.8], CI: [7.5, -5.5], HR: [45.1, 15.2], CU: [21.5, -77.8],
	CZ: [49.8, 15.5], DK: [56.3, 9.5], DO: [18.7, -70.2], EC: [-1.8, -78.2], EG: [26.8, 30.8],
	SV: [13.8, -88.9], ET: [9.1, 40.5], FJ: [-17.7, 178.1], FI: [61.9, 25.7], FR: [46.2, 2.2],
	GA: [-0.8, 11.6], DE: [51.2, 10.5], GH: [7.9, -1.0], GR: [39.1, 21.8], GT: [15.8, -90.2],
	GN: [9.9, -9.7], HT: [19.0, -72.3], HN: [15.2, -86.2], HU: [47.2, 19.5], IN: [20.6, 79.0],
	ID: [-0.8, 113.9], IE: [53.1, -7.7], IL: [31.0, 34.9], IT: [41.9, 12.6], JM: [18.1, -77.3],
	JP: [36.2, 138.3], JO: [30.6, 36.2], KE: [-0.02, 37.9], KR: [35.9, 127.8], LA: [19.9, 102.5],
	LR: [6.4, -9.4], MG: [-18.8, 46.9], MW: [-13.3, 34.3], MY: [4.2, 101.9], ML: [17.6, -4.0],
	MX: [23.6, -102.6], MN: [46.9, 103.8], MA: [31.8, -7.1], MZ: [-18.7, 35.5], MM: [21.9, 95.9],
	NA: [-22.9, 18.5], NP: [28.4, 84.1], NL: [52.1, 5.3], NZ: [-40.9, 174.9], NI: [12.9, -85.2],
	NE: [17.6, 8.1], NG: [9.1, 8.7], NO: [60.5, 8.5], PK: [30.4, 69.3], PA: [8.5, -80.8],
	PG: [-6.3, 143.9], PY: [-23.4, -58.4], PE: [-9.2, -75.0], PH: [12.9, 121.8], PL: [51.9, 19.1],
	PT: [39.4, -8.2], RO: [45.9, 24.9], RU: [61.5, 105.3], RW: [-1.9, 29.9], SN: [14.5, -14.5],
	SL: [8.5, -11.8], SG: [1.35, 103.8], ZA: [-30.6, 22.9], SS: [6.9, 31.3], ES: [40.5, -3.7],
	LK: [7.9, 80.8], SD: [12.9, 30.2], SE: [60.1, 18.6], CH: [46.8, 8.2], TW: [23.7, 121.0],
	TZ: [-6.4, 34.9], TH: [15.9, 100.9], TG: [8.6, 0.8], UG: [1.37, 32.29], UA: [48.4, 31.2],
	GB: [55.4, -3.4], US: [37.1, -95.7], UY: [-32.5, -55.8], VE: [6.4, -66.6], VN: [14.1, 108.3],
	ZM: [-13.1, 27.8], ZW: [-19.0, 29.2],
};

export function parseViewBox(vb: string): ViewBoxRect {
	const parts = vb.trim().split(/\s+/).map(Number);
	if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
		return { x: 0, y: 0, w: 1000, h: 500 };
	}
	return { x: parts[0]!, y: parts[1]!, w: Math.max(20, parts[2]!), h: Math.max(10, parts[3]!) };
}

export function formatViewBox(rect: ViewBoxRect): string {
	return `${rect.x.toFixed(1)} ${rect.y.toFixed(1)} ${rect.w.toFixed(1)} ${rect.h.toFixed(1)}`;
}

export function clampViewBox(rect: ViewBoxRect): ViewBoxRect {
	const w = Math.max(48, Math.min(1000, rect.w));
	const h = Math.max(24, Math.min(500, rect.h));
	const x = Math.max(0, Math.min(1000 - w, rect.x));
	const y = Math.max(0, Math.min(500 - h, rect.y));
	return { x, y, w, h };
}

export function projectLatLng(lat: number, lng: number): { x: number; y: number } {
	const clampedLat = Math.max(-85, Math.min(85, lat));
	const clampedLng = Math.max(-180, Math.min(180, lng));
	const x = ((clampedLng + 180) / 360) * 1000;
	const y = ((90 - clampedLat) / 180) * 500;
	return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
}

export function getNationCoords(iso2: string, continent?: string): { x: number; y: number } {
	const hit = NATION_CENTROIDS[iso2.toUpperCase()];
	if (hit) return projectLatLng(hit[0], hit[1]);
	const target = String(continent || '').trim().toLowerCase();
	const preset = CONTINENT_PRESETS.find(
		(c) =>
			c.id.toLowerCase() === target ||
			c.matchContinents.some((m) => m.toLowerCase() === target),
	);
	const [lat, lng] = preset ? preset.fallbackLatLng : [10, 15];
	return projectLatLng(lat, lng);
}

/**
 * Computes an aspect-balanced SVG viewBox for Global, Continent, Region, or Nation (ND) scope.
 */
export function computeJurisdictionViewBox(
	level: 'global' | 'continent' | 'region' | 'nation',
	nations: ReadonlyArray<{ iso2: string; continent: string }>,
	pins: ReadonlyArray<{ latitude: number; longitude: number }>,
	continentId: string,
): ViewBoxRect {
	if (level === 'continent' || (level === 'global' && continentId !== 'ALL')) {
		const target = continentId !== 'ALL' ? continentId : '';
		const preset = CONTINENT_PRESETS.find(
			(p) =>
				p.id.toLowerCase() === target.toLowerCase() ||
				p.matchContinents.some((m) => m.toLowerCase() === target.toLowerCase()),
		);
		return parseViewBox(preset?.viewBox ?? GLOBAL_VIEWBOX);
	}
	if (level === 'global' || nations.length === 0) {
		return parseViewBox(GLOBAL_VIEWBOX);
	}

	const pts: Array<{ x: number; y: number }> = nations.map((n) => getNationCoords(n.iso2, n.continent));
	for (const p of pins) {
		pts.push(projectLatLng(p.latitude, p.longitude));
	}

	let minX = pts[0]!.x;
	let maxX = pts[0]!.x;
	let minY = pts[0]!.y;
	let maxY = pts[0]!.y;
	for (const pt of pts) {
		if (pt.x < minX) minX = pt.x;
		if (pt.x > maxX) maxX = pt.x;
		if (pt.y < minY) minY = pt.y;
		if (pt.y > maxY) maxY = pt.y;
	}

	const minW = level === 'nation' ? 110 : 165;
	const minH = level === 'nation' ? 68 : 105;
	const spanW = Math.max(minW, (maxX - minX) * 1.45 + 32);
	const spanH = Math.max(minH, (maxY - minY) * 1.45 + 24);
	// Preserve roughly 2:1 container ratio without clipping points.
	const w = Math.min(1000, Math.max(spanW, spanH * 1.9));
	const h = Math.min(500, Math.max(spanH, w / 2));
	const cx = (minX + maxX) / 2;
	const cy = (minY + maxY) / 2;

	return clampViewBox({ x: cx - w / 2, y: cy - h / 2, w, h });
}

/**
 * Computes Zone beacon SVG coordinates using averaged zone GPS coords when available,
 * or a compact, collision-free orbital layout inside the active Nation frame.
 */
export function getZoneCoords(
	zone: { latitude?: number | null; longitude?: number | null },
	nationPt: { x: number; y: number },
	index: number,
	total: number,
	spreadRadius = 11,
): { x: number; y: number } {
	if (typeof zone.latitude === 'number' && typeof zone.longitude === 'number' && Number.isFinite(zone.latitude) && Number.isFinite(zone.longitude)) {
		return projectLatLng(zone.latitude, zone.longitude);
	}
	if (total <= 1) return nationPt;
	const angle = (index / total) * Math.PI * 2 - Math.PI / 2;
	return {
		x: Number((nationPt.x + Math.cos(angle) * spreadRadius).toFixed(1)),
		y: Number((nationPt.y + Math.sin(angle) * (spreadRadius * 0.72)).toFixed(1)),
	};
}

/**
 * Clusters nearby GPS pins within a viewBox-relative distance so overlapping city markers stay legible.
 */
export function clusterMapPins(pins: ReadonlyArray<RawMapPin>, viewBoxWidth: number): ClusteredPin[] {
	const threshold = Math.max(1.2, viewBoxWidth * 0.022);
	const buckets: Array<{ xSum: number; ySum: number; x: number; y: number; pins: RawMapPin[] }> = [];

	for (const pin of pins) {
		const pt = projectLatLng(pin.latitude, pin.longitude);
		let matched = false;
		for (const b of buckets) {
			const dx = pt.x - b.x;
			const dy = pt.y - b.y;
			if (Math.hypot(dx, dy) <= threshold) {
				b.pins.push(pin);
				b.xSum += pt.x;
				b.ySum += pt.y;
				b.x = b.xSum / b.pins.length;
				b.y = b.ySum / b.pins.length;
				matched = true;
				break;
			}
		}
		if (!matched) {
			buckets.push({ xSum: pt.x, ySum: pt.y, x: pt.x, y: pt.y, pins: [pin] });
		}
	}

	return buckets.map((b, idx) => {
		const kinds = new Set(b.pins.map((p) => (p.kind === 'church' ? 'church' : 'workshop')));
		const primaryKind: 'workshop' | 'church' | 'mixed' =
			kinds.size > 1 ? 'mixed' : kinds.has('church') ? 'church' : 'workshop';
		return {
			id: b.pins.length === 1 ? `${b.pins[0]!.kind}:${b.pins[0]!.ref}` : `cluster-${idx}-${b.pins[0]!.ref}`,
			x: Number(b.x.toFixed(1)),
			y: Number(b.y.toFixed(1)),
			count: b.pins.length,
			primaryKind,
			pins: b.pins,
		};
	});
}
