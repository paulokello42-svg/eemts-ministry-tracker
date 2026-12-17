/**
 * Zero-dependency TopoJSON v1 decoder & SVG cartographic projections.
 * Supports quantized arcs (transform.scale / transform.translate), GeometryCollection,
 * Polygon, MultiPolygon, antimeridian ring splitting (FJ, RU, US, NZ, KI),
 * world Equirectangular (0..1000 x 0..500), and dynamic nation Admin-1 bounding-box projection.
 */

export type LonLat = [number, number];

export interface TopoTransform {
	scale: [number, number];
	translate: [number, number];
}

export interface TopoGeometry {
	type: string;
	id?: string | number;
	properties?: Record<string, unknown>;
	arcs?: unknown;
	geometries?: TopoGeometry[];
}

export interface TopoTopology {
	type: 'Topology';
	transform?: TopoTransform;
	arcs: Array<Array<[number, number]>>;
	objects: Record<string, TopoGeometry>;
	bbox?: [number, number, number, number];
}

export interface DecodedFeature {
	id: string | number | undefined;
	iso2: string;
	name: string;
	code: string;
	iso3166_2: string;
	properties: Record<string, unknown>;
	/** Array of polygons; each polygon is [outerRing, ...holeRings] in [lon, lat]. */
	polygons: LonLat[][][];
}

export interface ProjectedWorldFeature {
	id: string | number | undefined;
	iso2: string;
	name: string;
	properties: Record<string, unknown>;
	path: string;
	centroid: [number, number];
	bbox: [number, number, number, number];
}

export interface ProjectedRegionFeature {
	id: string | number | undefined;
	name: string;
	code: string;
	iso3166_2: string;
	properties: Record<string, unknown>;
	path: string;
	centroid: [number, number];
	bbox: [number, number, number, number];
}

export interface RegionProjectionResult {
	viewBox: string;
	width: number;
	height: number;
	features: ProjectedRegionFeature[];
	projectLatLng: (lat: number, lon: number) => { x: number; y: number };
	bboxLonLat: [number, number, number, number];
}

export function isTopoTopology(value: unknown): value is TopoTopology {
	if (!value || typeof value !== 'object') return false;
	const obj = value as Partial<TopoTopology>;
	return (
		obj.type === 'Topology' &&
		Array.isArray(obj.arcs) &&
		Boolean(obj.objects) &&
		typeof obj.objects === 'object'
	);
}

/**
 * Decodes all delta-encoded (or unquantized) arcs in a TopoJSON topology into [lon, lat] arrays.
 */
export function decodeArcs(topology: TopoTopology): LonLat[][] {
	const t = topology.transform;
	const sx = t?.scale?.[0] ?? 1;
	const sy = t?.scale?.[1] ?? 1;
	const tx = t?.translate?.[0] ?? 0;
	const ty = t?.translate?.[1] ?? 0;

	return topology.arcs.map((rawArc) => {
		const pts: LonLat[] = [];
		let x = 0;
		let y = 0;
		for (let i = 0; i < rawArc.length; i++) {
			const pt = rawArc[i];
			if (!pt) continue;
			if (t) {
				x += pt[0];
				y += pt[1];
				pts.push([x * sx + tx, y * sy + ty]);
			} else {
				pts.push([pt[0], pt[1]]);
			}
		}
		return pts;
	});
}

function stitchRing(arcIndexes: number[], decodedArcs: LonLat[][]): LonLat[] {
	const out: LonLat[] = [];
	for (let i = 0; i < arcIndexes.length; i++) {
		const rawIdx = arcIndexes[i];
		if (typeof rawIdx !== 'number') continue;
		const reversed = rawIdx < 0;
		const arcIdx = reversed ? ~rawIdx : rawIdx;
		const arc = decodedArcs[arcIdx];
		if (!arc || arc.length === 0) continue;

		if (!reversed) {
			for (let j = 0; j < arc.length; j++) {
				const p = arc[j]!;
				if (out.length > 0 && j === 0) {
					const prev = out[out.length - 1]!;
					if (Math.abs(prev[0] - p[0]) < 1e-9 && Math.abs(prev[1] - p[1]) < 1e-9) continue;
				}
				out.push([p[0], p[1]]);
			}
		} else {
			for (let j = arc.length - 1; j >= 0; j--) {
				const p = arc[j]!;
				if (out.length > 0 && j === arc.length - 1) {
					const prev = out[out.length - 1]!;
					if (Math.abs(prev[0] - p[0]) < 1e-9 && Math.abs(prev[1] - p[1]) < 1e-9) continue;
				}
				out.push([p[0], p[1]]);
			}
		}
	}
	// Drop explicit closing duplicate vertex if present so ring processing stays uniform.
	if (out.length > 1) {
		const first = out[0]!;
		const last = out[out.length - 1]!;
		if (Math.abs(first[0] - last[0]) < 1e-9 && Math.abs(first[1] - last[1]) < 1e-9) {
			out.pop();
		}
	}
	return out;
}

function unwrapRing(ring: LonLat[]): { unwrapped: LonLat[]; isPolarWrap: boolean; hasCrossing: boolean } {
	if (ring.length === 0) return { unwrapped: [], isPolarWrap: false, hasCrossing: false };
	const first = ring[0]!;
	const unwrapped: LonLat[] = [[first[0], first[1]]];
	let hasCrossing = false;
	let prevLon = first[0];

	for (let i = 1; i < ring.length; i++) {
		const pt = ring[i]!;
		let d = pt[0] - prevLon;
		if (Math.abs(d) > 180) hasCrossing = true;
		while (d > 180) d -= 360;
		while (d < -180) d += 360;
		prevLon += d;
		unwrapped.push([prevLon, pt[1]]);
	}

	let closingDiff = first[0] - prevLon;
	if (Math.abs(closingDiff) > 180) hasCrossing = true;
	while (closingDiff > 180) closingDiff -= 360;
	while (closingDiff < -180) closingDiff += 360;
	const closingEndLon = prevLon + closingDiff;
	const isPolarWrap = Math.abs(closingEndLon - first[0]) > 180;

	return { unwrapped, isPolarWrap, hasCrossing };
}

function clipHalfPlaneLon(ring: LonLat[], boundary: number, keepGreater: boolean): LonLat[] {
	if (ring.length < 3) return [];
	const inside = (p: LonLat) => (keepGreater ? p[0] >= boundary - 1e-9 : p[0] <= boundary + 1e-9);
	const intersect = (a: LonLat, b: LonLat): LonLat => {
		const dx = b[0] - a[0];
		if (Math.abs(dx) < 1e-12) return [boundary, a[1]];
		const t = (boundary - a[0]) / dx;
		return [boundary, a[1] + t * (b[1] - a[1])];
	};

	const output: LonLat[] = [];
	let prev = ring[ring.length - 1]!;
	let prevIn = inside(prev);

	for (let i = 0; i < ring.length; i++) {
		const curr = ring[i]!;
		const currIn = inside(curr);
		if (currIn) {
			if (!prevIn) output.push(intersect(prev, curr));
			output.push(curr);
		} else if (prevIn) {
			output.push(intersect(prev, curr));
		}
		prev = curr;
		prevIn = currIn;
	}

	const deduped: LonLat[] = [];
	for (let i = 0; i < output.length; i++) {
		const p = output[i]!;
		const prevOut = deduped[deduped.length - 1];
		if (!prevOut || Math.abs(prevOut[0] - p[0]) > 1e-7 || Math.abs(prevOut[1] - p[1]) > 1e-7) {
			deduped.push(p);
		}
	}
	if (deduped.length > 1) {
		const f = deduped[0]!;
		const l = deduped[deduped.length - 1]!;
		if (Math.abs(f[0] - l[0]) < 1e-7 && Math.abs(f[1] - l[1]) < 1e-7) deduped.pop();
	}
	return deduped.length >= 3 ? deduped : [];
}

/**
 * Clips a continuous ring against [minLon, maxLon] using Sutherland-Hodgman half-plane clipping.
 */
export function clipRingToLonRange(ring: LonLat[], minLon: number, maxLon: number): LonLat[] {
	const clippedMin = clipHalfPlaneLon(ring, minLon, true);
	if (clippedMin.length < 3) return [];
	return clipHalfPlaneLon(clippedMin, maxLon, false);
}

function normalizeLon180(lon: number): number {
	let v = lon;
	while (v > 180) v -= 360;
	while (v < -180) v += 360;
	return v;
}

function routePolarRing(ring: LonLat[]): LonLat[] {
	let latSum = 0;
	for (let i = 0; i < ring.length; i++) latSum += ring[i]![1];
	const poleLat = latSum / Math.max(1, ring.length) < 0 ? -90 : 90;
	const out: LonLat[] = [];
	for (let i = 0; i < ring.length; i++) {
		const curr: LonLat = [normalizeLon180(ring[i]![0]), ring[i]![1]];
		if (out.length > 0) {
			const prev = out[out.length - 1]!;
			if (Math.abs(curr[0] - prev[0]) > 180) {
				out.push([prev[0] >= 0 ? 180 : -180, poleLat]);
				out.push([curr[0] >= 0 ? 180 : -180, poleLat]);
			}
		}
		out.push(curr);
	}
	if (out.length >= 2) {
		const last = out[out.length - 1]!;
		const first = out[0]!;
		if (Math.abs(first[0] - last[0]) > 180) {
			out.push([last[0] >= 0 ? 180 : -180, poleLat]);
			out.push([first[0] >= 0 ? 180 : -180, poleLat]);
		}
	}
	return out;
}

/**
 * Splits rings whose consecutive longitudes cross the antimeridian (|dlon| > 180)
 * into clean closed sub-rings inside [-180, 180] so world SVG paths never streak horizontally.
 */
export function splitAntimeridianRing(ring: LonLat[]): LonLat[][] {
	if (ring.length < 3) return [];
	const { unwrapped, isPolarWrap, hasCrossing } = unwrapRing(ring);

	if (!hasCrossing) {
		let minLon = Infinity;
		let maxLon = -Infinity;
		for (let i = 0; i < ring.length; i++) {
			const lon = ring[i]![0];
			if (lon < minLon) minLon = lon;
			if (lon > maxLon) maxLon = lon;
		}
		if (minLon >= -180 - 1e-6 && maxLon <= 180 + 1e-6) {
			return [ring.map(([lon, lat]) => [Math.max(-180, Math.min(180, lon)), lat])];
		}
	}

	if (isPolarWrap) {
		return [routePolarRing(ring)];
	}

	let minU = Infinity;
	let maxU = -Infinity;
	for (let i = 0; i < unwrapped.length; i++) {
		const lon = unwrapped[i]![0];
		if (lon < minU) minU = lon;
		if (lon > maxU) maxU = lon;
	}

	const startShift = Math.floor((-180 - maxU) / 360) * 360;
	const endShift = Math.ceil((180 - minU) / 360) * 360;
	const results: LonLat[][] = [];

	for (let shift = startShift - 360; shift <= endShift + 360; shift += 360) {
		if (maxU + shift < -180 || minU + shift > 180) continue;
		const shifted: LonLat[] = unwrapped.map(([lon, lat]) => [lon + shift, lat]);
		const clipped = clipRingToLonRange(shifted, -180, 180);
		if (clipped.length >= 3) {
			results.push(clipped);
		}
	}

	return results.length > 0 ? results : [ring.map(([lon, lat]) => [normalizeLon180(lon), lat])];
}

function readIso2(id: string | number | undefined, props: Record<string, unknown>): string {
	const candidates = [props.iso2, props.ISO2, props.iso_a2, props.ISO_A2, props.iso_a2_eh, props.ISO_A2_EH];
	for (const c of candidates) {
		if (typeof c === 'string') {
			const trimmed = c.trim().toUpperCase();
			if (/^[A-Z]{2}$/.test(trimmed)) return trimmed;
		}
	}
	if (typeof id === 'string') {
		const trimmed = id.trim().toUpperCase();
		if (/^[A-Z]{2}$/.test(trimmed)) return trimmed;
	}
	return '';
}

function readPropString(props: Record<string, unknown>, keys: string[]): string {
	for (const k of keys) {
		const v = props[k];
		if (typeof v === 'string' && v.trim() !== '' && v.trim() !== '-99') return v.trim();
	}
	return '';
}

function extractPolygons(
	geom: TopoGeometry,
	decodedArcs: LonLat[][],
	inheritedId: string | number | undefined,
	inheritedProps: Record<string, unknown>,
	out: DecodedFeature[],
): void {
	const id = geom.id ?? inheritedId;
	const props = geom.properties ? { ...inheritedProps, ...geom.properties } : inheritedProps;

	if (geom.type === 'GeometryCollection' && Array.isArray(geom.geometries)) {
		for (const child of geom.geometries) {
			extractPolygons(child, decodedArcs, id, props, out);
		}
		return;
	}

	const polygons: LonLat[][][] = [];
	if (geom.type === 'Polygon' && Array.isArray(geom.arcs)) {
		const rings: LonLat[][] = [];
		for (const rawRing of geom.arcs as number[][]) {
			if (!Array.isArray(rawRing)) continue;
			const stitched = stitchRing(rawRing, decodedArcs);
			if (stitched.length >= 3) rings.push(stitched);
		}
		if (rings.length > 0) polygons.push(rings);
	} else if (geom.type === 'MultiPolygon' && Array.isArray(geom.arcs)) {
		for (const rawPoly of geom.arcs as number[][][]) {
			if (!Array.isArray(rawPoly)) continue;
			const rings: LonLat[][] = [];
			for (const rawRing of rawPoly) {
				if (!Array.isArray(rawRing)) continue;
				const stitched = stitchRing(rawRing, decodedArcs);
				if (stitched.length >= 3) rings.push(stitched);
			}
			if (rings.length > 0) polygons.push(rings);
		}
	}

	if (polygons.length === 0) return;

	const iso2 = readIso2(id, props);
	const iso3166_2 = readPropString(props, ['iso_3166_2', 'ISO_3166_2', 'iso3166_2']).toUpperCase();
	const code = readPropString(props, ['code', 'CODE', 'hasc_1', 'HASC_1', 'postal']).toUpperCase();
	const name =
		readPropString(props, ['name', 'NAME', 'name_en', 'NAME_EN', 'admin', 'ADMIN', 'gn_name', 'geounit']) ||
		(id !== undefined ? String(id) : '');

	out.push({
		id,
		iso2,
		name,
		code,
		iso3166_2,
		properties: props,
		polygons,
	});
}

/**
 * Decodes a TopoJSON object (e.g. `objects.countries` or `objects.regions`) into polygon features.
 */
export function decodeTopoObject(topology: TopoTopology, objectName?: string): DecodedFeature[] {
	const decodedArcs = decodeArcs(topology);
	const keys = Object.keys(topology.objects);
	const targetKey = objectName && topology.objects[objectName] ? objectName : keys[0];
	if (!targetKey) return [];
	const root = topology.objects[targetKey];
	if (!root) return [];

	const features: DecodedFeature[] = [];
	extractPolygons(root, decodedArcs, root.id, root.properties ?? {}, features);
	return features;
}

function ringCentroidAndArea(ring: Array<[number, number]>): { area: number; cx: number; cy: number } {
	if (ring.length < 3) return { area: 0, cx: 0, cy: 0 };
	let twiceArea = 0;
	let cxAcc = 0;
	let cyAcc = 0;
	let minX = Infinity;
	let maxX = -Infinity;
	let minY = Infinity;
	let maxY = -Infinity;

	for (let i = 0; i < ring.length; i++) {
		const p0 = ring[i]!;
		const p1 = ring[(i + 1) % ring.length]!;
		const cross = p0[0] * p1[1] - p1[0] * p0[1];
		twiceArea += cross;
		cxAcc += (p0[0] + p1[0]) * cross;
		cyAcc += (p0[1] + p1[1]) * cross;
		if (p0[0] < minX) minX = p0[0];
		if (p0[0] > maxX) maxX = p0[0];
		if (p0[1] < minY) minY = p0[1];
		if (p0[1] > maxY) maxY = p0[1];
	}

	const area = Math.abs(twiceArea) / 2;
	if (area < 1e-6) {
		return { area: 0, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
	}
	return {
		area,
		cx: cxAcc / (3 * twiceArea),
		cy: cyAcc / (3 * twiceArea),
	};
}

function ringToSvgSubpath(pts: Array<[number, number]>): string {
	if (pts.length < 3) return '';
	const parts: string[] = [`M${pts[0]![0].toFixed(1)},${pts[0]![1].toFixed(1)}`];
	for (let i = 1; i < pts.length; i++) {
		parts.push(`L${pts[i]![0].toFixed(1)},${pts[i]![1].toFixed(1)}`);
	}
	parts.push('Z');
	return parts.join('');
}

export function projectWorldLonLat(lon: number, lat: number): [number, number] {
	const clampedLon = Math.max(-180, Math.min(180, lon));
	const clampedLat = Math.max(-85, Math.min(85, lat));
	const x = ((clampedLon + 180) / 360) * 1000;
	const y = ((90 - clampedLat) / 180) * 500;
	return [x, y];
}

/**
 * Projects a single decoded TopoJSON feature onto the 1000x500 world Equirectangular SVG space.
 */
export function projectWorldFeature(feature: DecodedFeature): ProjectedWorldFeature | null {
	const subpaths: string[] = [];
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	let bestArea = -1;
	let bestCentroid: [number, number] = [500, 250];

	for (const poly of feature.polygons) {
		for (let rIdx = 0; rIdx < poly.length; rIdx++) {
			const splitRings = splitAntimeridianRing(poly[rIdx]!);
			for (const ring of splitRings) {
				const projected = ring.map(([lon, lat]) => projectWorldLonLat(lon, lat));
				const d = ringToSvgSubpath(projected);
				if (!d) continue;
				subpaths.push(d);

				for (const [x, y] of projected) {
					if (x < minX) minX = x;
					if (x > maxX) maxX = x;
					if (y < minY) minY = y;
					if (y > maxY) maxY = y;
				}

				if (rIdx === 0) {
					const ca = ringCentroidAndArea(projected);
					if (ca.area > bestArea) {
						bestArea = ca.area;
						bestCentroid = [Number(ca.cx.toFixed(1)), Number(ca.cy.toFixed(1))];
					}
				}
			}
		}
	}

	if (subpaths.length === 0 || !Number.isFinite(minX)) return null;

	return {
		id: feature.id,
		iso2: feature.iso2,
		name: feature.name,
		properties: feature.properties,
		path: subpaths.join(' '),
		centroid: bestCentroid,
		bbox: [Number(minX.toFixed(1)), Number(minY.toFixed(1)), Number(maxX.toFixed(1)), Number(maxY.toFixed(1))],
	};
}

/**
 * Decodes and projects all world countries from a world TopoJSON onto 0..1000 x 0..500.
 */
export function projectWorldTopology(topology: TopoTopology, objectName = 'countries'): ProjectedWorldFeature[] {
	const decoded = decodeTopoObject(topology, objectName);
	const out: ProjectedWorldFeature[] = [];
	for (const f of decoded) {
		const proj = projectWorldFeature(f);
		if (proj) out.push(proj);
	}
	return out;
}

/**
 * Finds a cut meridian inside the largest empty longitudinal gap so countries crossing ±180°
 * (FJ, NZ, RU, US, KI) stay contiguous and tightly framed in national view.
 */
function findOptimalCutMeridian(unwrappedRings: LonLat[][]): number {
	const mids: number[] = [];
	for (const ring of unwrappedRings) {
		let sum = 0;
		for (const pt of ring) sum += pt[0];
		mids.push(normalizeLon180(sum / Math.max(1, ring.length)));
	}
	if (mids.length === 0) return -180;
	mids.sort((a, b) => a - b);

	let maxGap = -1;
	let cutLon = -180;
	for (let i = 0; i < mids.length; i++) {
		const curr = mids[i]!;
		const next = i + 1 < mids.length ? mids[i + 1]! : mids[0]! + 360;
		const gap = next - curr;
		if (gap > maxGap) {
			maxGap = gap;
			cutLon = normalizeLon180(curr + gap / 2);
		}
	}
	return cutLon;
}

/**
 * Dynamically projects Admin-1 (or national fallback) features to fit cleanly inside the SVG viewport
 * with padding, returning SVG paths, centroids, and a synchronized lat/lon-to-SVG projection function.
 */
export function projectRegionFeatures(
	features: DecodedFeature[],
	options?: {
		width?: number;
		height?: number;
		padding?: number;
		extraPoints?: Array<{ lat: number; lon: number }>;
	},
): RegionProjectionResult {
	const width = options?.width ?? 1000;
	const height = options?.height ?? 500;
	const padding = options?.padding ?? 28;
	const extraPoints = options?.extraPoints ?? [];

	// 1. Unwrap every ring continuously and detect optimal cut meridian across the region.
	const allUnwrapped: LonLat[][] = [];
	const featureUnwrapped: Array<{
		feature: DecodedFeature;
		polygons: Array<Array<{ ring: LonLat[]; isPolar: boolean }>>;
	}> = [];

	for (const feature of features) {
		const polys: Array<Array<{ ring: LonLat[]; isPolar: boolean }>> = [];
		for (const poly of feature.polygons) {
			const rings: Array<{ ring: LonLat[]; isPolar: boolean }> = [];
			for (const rawRing of poly) {
				const { unwrapped, isPolarWrap } = unwrapRing(rawRing);
				if (unwrapped.length >= 3) {
					rings.push({ ring: unwrapped, isPolar: isPolarWrap });
					allUnwrapped.push(unwrapped);
				}
			}
			if (rings.length > 0) polys.push(rings);
		}
		if (polys.length > 0) featureUnwrapped.push({ feature, polygons: polys });
	}

	const cutLon = findOptimalCutMeridian(allUnwrapped);
	const rangeMin = cutLon;
	const rangeMax = cutLon + 360;

	const alignRingToCut = (ring: LonLat[], isPolar: boolean): LonLat[][] => {
		if (isPolar) return [routePolarRing(ring)];
		let sum = 0;
		for (const pt of ring) sum += pt[0];
		const mid = sum / ring.length;
		let shift = 0;
		while (mid + shift < rangeMin) shift += 360;
		while (mid + shift > rangeMax) shift -= 360;
		const shifted = ring.map(([lon, lat]): LonLat => [lon + shift, lat]);

		let rMin = Infinity;
		let rMax = -Infinity;
		for (const [lon] of shifted) {
			if (lon < rMin) rMin = lon;
			if (lon > rMax) rMax = lon;
		}
		if (rMin >= rangeMin - 1e-6 && rMax <= rangeMax + 1e-6) {
			return [shifted];
		}
		const out: LonLat[][] = [];
		const c0 = clipRingToLonRange(shifted, rangeMin, rangeMax);
		if (c0.length >= 3) out.push(c0);
		if (rMin < rangeMin) {
			const cPlus = clipRingToLonRange(
				shifted.map(([lon, lat]): LonLat => [lon + 360, lat]),
				rangeMin,
				rangeMax,
			);
			if (cPlus.length >= 3) out.push(cPlus);
		}
		if (rMax > rangeMax) {
			const cMinus = clipRingToLonRange(
				shifted.map(([lon, lat]): LonLat => [lon - 360, lat]),
				rangeMin,
				rangeMax,
			);
			if (cMinus.length >= 3) out.push(cMinus);
		}
		return out.length > 0 ? out : [shifted];
	};

	const alignedFeatures: Array<{ feature: DecodedFeature; polygons: LonLat[][][] }> = [];
	let minLon = Infinity;
	let maxLon = -Infinity;
	let minLat = Infinity;
	let maxLat = -Infinity;

	for (const entry of featureUnwrapped) {
		const polys: LonLat[][][] = [];
		for (const poly of entry.polygons) {
			const rings: LonLat[][] = [];
			for (const r of poly) {
				const alignedList = alignRingToCut(r.ring, r.isPolar);
				for (const ar of alignedList) {
					rings.push(ar);
					for (const [lon, lat] of ar) {
						if (lon < minLon) minLon = lon;
						if (lon > maxLon) maxLon = lon;
						if (lat < minLat) minLat = lat;
						if (lat > maxLat) maxLat = lat;
					}
				}
			}
			if (rings.length > 0) polys.push(rings);
		}
		if (polys.length > 0) alignedFeatures.push({ feature: entry.feature, polygons: polys });
	}

	// Include extra points only when features are absent (fallback framing).
	if (!Number.isFinite(minLon) && extraPoints.length > 0) {
		for (const p of extraPoints) {
			if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
			if (p.lon < minLon) minLon = p.lon;
			if (p.lon > maxLon) maxLon = p.lon;
			if (p.lat < minLat) minLat = p.lat;
			if (p.lat > maxLat) maxLat = p.lat;
		}
	}

	if (!Number.isFinite(minLon)) {
		minLon = -180;
		maxLon = 180;
		minLat = -60;
		maxLat = 75;
	}

	// Guarantee non-zero span for tiny island states or single-point fallbacks.
	if (maxLon - minLon < 0.4) {
		const mid = (minLon + maxLon) / 2;
		minLon = mid - 0.5;
		maxLon = mid + 0.5;
	}
	if (maxLat - minLat < 0.4) {
		const mid = (minLat + maxLat) / 2;
		minLat = Math.max(-85, mid - 0.5);
		maxLat = Math.min(85, mid + 0.5);
	}

	const centerLon = (minLon + maxLon) / 2;
	const midLat = (minLat + maxLat) / 2;
	const cosLat = Math.max(0.25, Math.cos((midLat * Math.PI) / 180));
	const spanX = Math.max(0.1, (maxLon - minLon) * cosLat);
	const spanY = Math.max(0.1, maxLat - minLat);

	const availW = Math.max(40, width - padding * 2);
	const availH = Math.max(40, height - padding * 2);
	const scale = Math.min(availW / spanX, availH / spanY);
	const drawW = spanX * scale;
	const drawH = spanY * scale;
	const offsetX = (width - drawW) / 2;
	const offsetY = (height - drawH) / 2;

	const projectLatLng = (lat: number, lon: number): { x: number; y: number } => {
		let adjLon = lon;
		while (adjLon - centerLon > 180) adjLon -= 360;
		while (adjLon - centerLon < -180) adjLon += 360;
		const clampedLat = Math.max(-85, Math.min(85, lat));
		const x = offsetX + (adjLon - minLon) * cosLat * scale;
		const y = offsetY + (maxLat - clampedLat) * scale;
		return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
	};

	const projectedFeatures: ProjectedRegionFeature[] = [];
	for (const item of alignedFeatures) {
		const subpaths: string[] = [];
		let fMinX = Infinity;
		let fMinY = Infinity;
		let fMaxX = -Infinity;
		let fMaxY = -Infinity;
		let bestArea = -1;
		let bestCentroid: [number, number] = [width / 2, height / 2];

		for (const poly of item.polygons) {
			for (let rIdx = 0; rIdx < poly.length; rIdx++) {
				const projected: Array<[number, number]> = poly[rIdx]!.map(([lon, lat]) => {
					const x = offsetX + (lon - minLon) * cosLat * scale;
					const y = offsetY + (maxLat - Math.max(-85, Math.min(85, lat))) * scale;
					return [x, y];
				});
				const d = ringToSvgSubpath(projected);
				if (!d) continue;
				subpaths.push(d);

				for (const [x, y] of projected) {
					if (x < fMinX) fMinX = x;
					if (x > fMaxX) fMaxX = x;
					if (y < fMinY) fMinY = y;
					if (y > fMaxY) fMaxY = y;
				}

				if (rIdx === 0) {
					const ca = ringCentroidAndArea(projected);
					if (ca.area > bestArea) {
						bestArea = ca.area;
						bestCentroid = [Number(ca.cx.toFixed(1)), Number(ca.cy.toFixed(1))];
					}
				}
			}
		}

		if (subpaths.length === 0 || !Number.isFinite(fMinX)) continue;
		projectedFeatures.push({
			id: item.feature.id,
			name: item.feature.name,
			code: item.feature.code,
			iso3166_2: item.feature.iso3166_2,
			properties: item.feature.properties,
			path: subpaths.join(' '),
			centroid: bestCentroid,
			bbox: [Number(fMinX.toFixed(1)), Number(fMinY.toFixed(1)), Number(fMaxX.toFixed(1)), Number(fMaxY.toFixed(1))],
		});
	}

	return {
		viewBox: `0 0 ${width} ${height}`,
		width,
		height,
		features: projectedFeatures,
		projectLatLng,
		bboxLonLat: [minLon, minLat, maxLon, maxLat],
	};
}
