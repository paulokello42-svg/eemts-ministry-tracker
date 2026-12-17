/**
 * Lightweight, 100% offline-safe vector world continents + ISO-2 centroids for the GIS Saturation Map.
 * Coordinates use Equirectangular projection mapped onto a 1000x500 SVG canvas.
 */

export interface MapContinentPreset {
	id: string;
	label: string;
	viewBox: string;
	fallbackLatLng: [number, number];
	matchContinents: ReadonlyArray<string>;
}

export const CONTINENT_PRESETS: ReadonlyArray<MapContinentPreset> = [
	{ id: 'ALL', label: 'Global', viewBox: '0 0 1000 500', fallbackLatLng: [10, 15], matchContinents: [] },
	{ id: 'Africa', label: 'Africa', viewBox: '410 135 230 220', fallbackLatLng: [2, 21], matchContinents: ['Africa'] },
	{ id: 'Americas', label: 'Americas', viewBox: '110 45 290 390', fallbackLatLng: [12, -75], matchContinents: ['North America', 'Latin America', 'South America', 'Americas'] },
	{ id: 'Asia', label: 'Asia', viewBox: '555 60 365 260', fallbackLatLng: [26, 95], matchContinents: ['Asia', 'Eurasia'] },
	{ id: 'Europe', label: 'Europe', viewBox: '440 50 175 115', fallbackLatLng: [50, 14], matchContinents: ['Europe', 'Eurasia'] },
	{ id: 'Oceania', label: 'Oceania', viewBox: '760 250 215 170', fallbackLatLng: [-25, 138], matchContinents: ['Oceania'] },
];

export const WORLD_CONTINENT_PATHS: ReadonlyArray<{ id: string; name: string; d: string }> = [
	{
		id: 'Americas',
		name: 'North & South America',
		d: 'M115,70 L185,55 L265,65 L315,105 L295,145 L255,175 L235,210 L268,240 L315,245 L350,275 L345,320 L312,355 L292,415 L270,410 L265,345 L250,290 L225,240 L195,195 L165,160 L130,120 Z',
	},
	{
		id: 'Europe',
		name: 'Europe',
		d: 'M460,138 L470,105 L505,72 L555,62 L592,80 L590,118 L555,135 L525,140 L488,144 Z',
	},
	{
		id: 'Africa',
		name: 'Africa',
		d: 'M455,165 L515,152 L565,168 L595,215 L605,245 L580,295 L555,345 L522,350 L505,295 L488,245 L452,225 L445,190 Z',
	},
	{
		id: 'Asia',
		name: 'Asia',
		d: 'M592,70 L685,62 L815,68 L900,98 L875,150 L842,190 L795,220 L740,235 L695,225 L665,245 L625,218 L595,175 L575,145 Z',
	},
	{
		id: 'Oceania',
		name: 'Oceania',
		d: 'M785,295 L845,288 L888,318 L882,360 L830,368 L788,342 Z M912,358 L935,348 L940,378 L918,386 Z',
	},
];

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
