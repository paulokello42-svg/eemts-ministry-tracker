/**
 * Cartographic GIS helpers: TopoJSON asset loading & caching, world/Admin-1 feature matching,
 * jurisdiction auto-framing, ISO-2 nation centroids, zone coordinates, and spatial pin clustering.
 */
import {
	isTopoTopology,
	type ProjectedRegionFeature,
	type ProjectedWorldFeature,
	type TopoTopology,
} from './topoDecode';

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

export type GeoJsonFetcher = (url: string) => Promise<unknown>;

export const GLOBAL_VIEWBOX = '0 0 1000 500';
const DEFAULT_GEO_BASE_URL = '/wp-content/plugins/eemts-ministry-tracker/assets/geo/';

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

function ensureTrailingSlash(url: string): string {
	const trimmed = url.trim();
	return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

/**
 * Resolves the base URL for static TopoJSON assets (`assets/geo/`).
 */
export function resolveGeoBaseUrl(): string {
	if (typeof window !== 'undefined') {
		const configured = window.EEMTS_CONFIG?.geoBaseUrl;
		if (typeof configured === 'string' && configured.trim() !== '') {
			return ensureTrailingSlash(configured);
		}
	}
	if (typeof document !== 'undefined') {
		const script = document.querySelector<HTMLScriptElement>('script[src*="/assets/react/"]');
		const rawUrl = script?.getAttribute('src') || script?.src;
		if (rawUrl) {
			const clean = rawUrl.split(/[?#]/)[0]!;
			const idx = clean.indexOf('/assets/react/');
			if (idx >= 0) {
				return `${clean.slice(0, idx)}/assets/geo/`;
			}
		}
		const link = document.querySelector<HTMLLinkElement>('link[href*="/assets/react/"]');
		const rawHref = link?.getAttribute('href') || link?.href;
		if (rawHref) {
			const clean = rawHref.split(/[?#]/)[0]!;
			const idx = clean.indexOf('/assets/react/');
			if (idx >= 0) {
				return `${clean.slice(0, idx)}/assets/geo/`;
			}
		}
	}
	return DEFAULT_GEO_BASE_URL;
}

class GeoNotFoundError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'GeoNotFoundError';
	}
}

async function defaultFetchJson(url: string): Promise<unknown> {
	if (typeof fetch !== 'function') {
		throw new Error('Fetch API is unavailable in this environment.');
	}
	const res = await fetch(url, { credentials: 'same-origin' });
	if (res.status === 404) {
		throw new GeoNotFoundError(`Geo asset not found: ${url}`);
	}
	if (!res.ok) {
		throw new Error(`Failed to load geo asset (${res.status})`);
	}
	return res.json() as Promise<unknown>;
}

const worldTopoCache = new Map<string, Promise<TopoTopology>>();
const admin1TopoCache = new Map<string, Promise<TopoTopology | null>>();

export function __resetGeoCacheForTests(): void {
	worldTopoCache.clear();
	admin1TopoCache.clear();
}

export async function loadWorldCountriesTopo(fetcher?: GeoJsonFetcher): Promise<TopoTopology> {
	const url = `${resolveGeoBaseUrl()}world-countries-110m.topo.json`;
	const cacheKey = fetcher ? '' : url;
	if (cacheKey) {
		const hit = worldTopoCache.get(cacheKey);
		if (hit) return hit;
	}

	const run = async (): Promise<TopoTopology> => {
		const raw = await (fetcher ? fetcher(url) : defaultFetchJson(url));
		if (!isTopoTopology(raw)) {
			throw new Error('Invalid world TopoJSON payload.');
		}
		return raw;
	};

	const promise = run().catch((err) => {
		if (cacheKey) worldTopoCache.delete(cacheKey);
		throw err;
	});

	if (cacheKey) {
		worldTopoCache.set(cacheKey, promise);
	}
	return promise;
}

export async function loadAdmin1Topo(iso2: string, fetcher?: GeoJsonFetcher): Promise<TopoTopology | null> {
	const cleanIso = iso2.trim().toUpperCase();
	if (!/^[A-Z]{2}$/.test(cleanIso)) return null;
	const url = `${resolveGeoBaseUrl()}admin1/${cleanIso}.topo.json`;
	const cacheKey = fetcher ? '' : url;

	if (cacheKey) {
		const hit = admin1TopoCache.get(cacheKey);
		if (hit) return hit;
	}

	const run = async (): Promise<TopoTopology | null> => {
		try {
			const raw = await (fetcher ? fetcher(url) : defaultFetchJson(url));
			if (!raw) return null;
			return isTopoTopology(raw) ? raw : null;
		} catch (err) {
			if (err instanceof GeoNotFoundError) return null;
			throw err;
		}
	};

	const promise = run().catch((err) => {
		if (cacheKey) admin1TopoCache.delete(cacheKey);
		throw err;
	});

	if (cacheKey) {
		admin1TopoCache.set(cacheKey, promise);
	}
	return promise;
}

function normalizeGeoName(value: string): string {
	return value
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();
}

const COUNTRY_NAME_ALIASES: Record<string, string[]> = {
	'united states': ['united states of america', 'usa', 'us'],
	'united kingdom': ['uk', 'great britain'],
	'tanzania': ['united republic of tanzania'],
	'south korea': ['republic of korea', 'korea'],
	'north korea': ['democratic peoples republic of korea'],
	'dr congo': ['democratic republic of the congo', 'congo kinshasa', 'drc'],
	'republic of the congo': ['congo brazzaville', 'congo'],
	'cote divoire': ['ivory coast'],
	'czech republic': ['czechia'],
	'eswatini': ['swaziland'],
	'myanmar': ['burma'],
	'north macedonia': ['macedonia'],
	'russia': ['russian federation'],
	'vietnam': ['viet nam'],
	'laos': ['lao pdr', 'lao peoples democratic republic'],
	'syria': ['syrian arab republic'],
	'iran': ['iran islamic republic'],
	'bolivia': ['bolivia plurinational state'],
	'venezuela': ['venezuela bolivarian republic'],
};

export function matchWorldFeature(
	nation: { iso2: string; nation: string },
	features: ReadonlyArray<ProjectedWorldFeature>,
): ProjectedWorldFeature | undefined {
	const iso = nation.iso2.trim().toUpperCase();
	if (iso) {
		const byIso = features.find((f) => f.iso2.toUpperCase() === iso);
		if (byIso) return byIso;
	}
	const normNation = normalizeGeoName(nation.nation);
	if (!normNation) return undefined;
	const byExact = features.find((f) => normalizeGeoName(f.name) === normNation);
	if (byExact) return byExact;

	const candidates = new Set<string>([normNation]);
	for (const [k, aliases] of Object.entries(COUNTRY_NAME_ALIASES)) {
		if (k === normNation || aliases.includes(normNation)) {
			candidates.add(k);
			for (const a of aliases) candidates.add(a);
		}
	}
	return features.find((f) => candidates.has(normalizeGeoName(f.name)));
}

const ADMIN1_SUFFIX_RE = /\b(province|state|region|county|district|department|governorate|prefecture|oblast|territory|municipality|autonomous|republic)\b/g;

function stripAdminSuffix(name: string): string {
	return normalizeGeoName(name).replace(ADMIN1_SUFFIX_RE, '').replace(/\s+/g, ' ').trim();
}

export function matchZoneToRegionFeature(
	zone: { name: string; code?: string; geoCode?: string },
	regions: ReadonlyArray<ProjectedRegionFeature>,
): ProjectedRegionFeature | undefined {
	const geoCode = (zone.geoCode || '').trim().toUpperCase();
	const zoneCode = (zone.code || '').trim().toUpperCase();

	// 1. Exact geoCode match against ISO-3166-2 / feature id (plus ISO-3166-2 zone.code when formatted as CC-SUB).
	if (geoCode) {
		const byGeoCode = regions.find((r) => {
			const rid = r.id !== undefined ? String(r.id).trim().toUpperCase() : '';
			return (
				r.iso3166_2 === geoCode ||
				rid === geoCode ||
				(geoCode !== 'NA' && r.iso3166_2.endsWith(`-${geoCode}`))
			);
		});
		if (byGeoCode) return byGeoCode;
	}

	if (/^[A-Z]{2}-[A-Z0-9~]{1,6}$/.test(zoneCode)) {
		const byIsoCode = regions.find((r) => {
			const rid = r.id !== undefined ? String(r.id).trim().toUpperCase() : '';
			return r.iso3166_2 === zoneCode || rid === zoneCode;
		});
		if (byIsoCode) return byIsoCode;
	}

	// 2. Normalized name match (name, name_en, gn_name, name_local, name_alt) before any short-code fallback.
	const normZone = normalizeGeoName(zone.name);
	if (normZone) {
		const readNames = (r: ProjectedRegionFeature): string[] => {
			const out = [r.name];
			const props = r.properties;
			for (const key of ['name_en', 'NAME_EN', 'gn_name', 'name_local']) {
				const val = props[key];
				if (typeof val === 'string' && val.trim()) out.push(val);
			}
			const alt = props.name_alt;
			if (typeof alt === 'string' && alt.trim()) {
				for (const part of alt.split('|')) {
					if (part.trim()) out.push(part);
				}
			}
			return out;
		};

		const exactMatch = regions.find((r) => readNames(r).some((n) => normalizeGeoName(n) === normZone));
		if (exactMatch) return exactMatch;

		const strippedZone = stripAdminSuffix(zone.name);
		if (strippedZone) {
			const strippedMatch = regions.find((r) => readNames(r).some((n) => stripAdminSuffix(n) === strippedZone));
			if (strippedMatch) return strippedMatch;
		}
	}

	// 3. Fallback to zone.code === r.code ONLY when not 'NA' and r.code is unique across this nation's regions.
	if (zoneCode && zoneCode !== 'NA') {
		const codeMatches = regions.filter((r) => r.code === zoneCode);
		if (codeMatches.length === 1) {
			return codeMatches[0];
		}
	}

	return undefined;
}

export function pickDefaultNation<
	T extends { points: number; tier: number; completedWorkshops?: number; activeChurches?: number; nation: string },
>(nations: ReadonlyArray<T>): T | null {
	if (nations.length === 0) return null;
	const sorted = [...nations].sort((a, b) => {
		if (b.points !== a.points) return b.points - a.points;
		if (b.tier !== a.tier) return b.tier - a.tier;
		const actA = (a.completedWorkshops ?? 0) + (a.activeChurches ?? 0);
		const actB = (b.completedWorkshops ?? 0) + (b.activeChurches ?? 0);
		if (actB !== actA) return actB - actA;
		return a.nation.localeCompare(b.nation);
	});
	return sorted[0] ?? null;
}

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
	projectFn: (lat: number, lng: number) => { x: number; y: number } = projectLatLng,
): { x: number; y: number } {
	if (typeof zone.latitude === 'number' && typeof zone.longitude === 'number' && Number.isFinite(zone.latitude) && Number.isFinite(zone.longitude)) {
		return projectFn(zone.latitude, zone.longitude);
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
export function clusterMapPins(
	pins: ReadonlyArray<RawMapPin>,
	viewBoxWidth: number,
	projectFn: (lat: number, lng: number) => { x: number; y: number } = projectLatLng,
): ClusteredPin[] {
	const threshold = Math.max(1.2, viewBoxWidth * 0.022);
	const buckets: Array<{ xSum: number; ySum: number; x: number; y: number; pins: RawMapPin[] }> = [];

	for (const pin of pins) {
		const pt = projectFn(pin.latitude, pin.longitude);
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
