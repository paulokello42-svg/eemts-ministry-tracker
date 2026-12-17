#!/usr/bin/env node
/**
 * Reproducible Natural Earth (CC0) TopoJSON pack builder for EEMTS Ministry Tracker.
 *
 * Generates (outside repo cache -> inside eemts-ministry-tracker/assets/geo/):
 *   - eemts-ministry-tracker/assets/geo/world-countries-110m.topo.json
 *   - eemts-ministry-tracker/assets/geo/admin1/<ISO2>.topo.json (all 161 unique ISO-2 codes)
 *
 * Usage:
 *   node bin/build-geo-packs.mjs [--cache-dir=<tmpdir>] [--out-dir=<dir>] [--force-download]
 *
 * Zero external npm dependencies (pure Node built-ins).
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const NE_SOURCES = [
  {
    file: 'ne_110m_admin_0_countries.geojson',
    url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson',
  },
  {
    file: 'ne_50m_admin_0_countries.geojson',
    url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson',
  },
  {
    file: 'ne_10m_admin_0_countries.geojson',
    url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson',
  },
  {
    file: 'ne_10m_admin_1_states_provinces.geojson',
    url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson',
  },
];

const TOTAL_SIZE_CEILING_BYTES = 4 * 1024 * 1024; // 4.0 MiB strict ceiling

function parseArgs(argv) {
  let cacheDir = path.join(os.tmpdir(), 'eemts_ne_cache');
  let outDir = path.join(REPO_ROOT, 'eemts-ministry-tracker', 'assets', 'geo');
  let forceDownload = false;

  for (const arg of argv.slice(2)) {
    if (arg.startsWith('--cache-dir=')) {
      cacheDir = path.resolve(arg.slice('--cache-dir='.length));
    } else if (arg.startsWith('--out-dir=')) {
      outDir = path.resolve(arg.slice('--out-dir='.length));
    } else if (arg === '--force-download') {
      forceDownload = true;
    }
  }

  // Guard: never allow cacheDir inside the git repository
  const normCache = path.resolve(cacheDir).toLowerCase();
  const normRepo = path.resolve(REPO_ROOT).toLowerCase();
  if (normCache === normRepo || normCache.startsWith(normRepo + path.sep)) {
    throw new Error(`--cache-dir must be outside the git repository (${cacheDir})`);
  }

  return { cacheDir, outDir, forceDownload };
}

/**
 * Extract the exact 161 unique uppercase 2-letter ISO-2 codes from WorldNations::all().
 */
function loadWorldNations() {
  const phpPath = path.join(REPO_ROOT, 'eemts-ministry-tracker', 'includes', 'Geography', 'WorldNations.php');
  const php = fs.readFileSync(phpPath, 'utf8');
  const re = /'name'\s*=>\s*'((?:\\'|[^'])*)'\s*,\s*'iso2'\s*=>\s*'([A-Z]{2})'\s*,\s*'iso3'\s*=>\s*'([A-Z]{3})'/g;
  const nations = new Map();
  for (const m of php.matchAll(re)) {
    const rawName = m[1].replace(/\\'/g, "'");
    const iso2 = m[2].toUpperCase();
    const iso3 = m[3].toUpperCase();
    if (!nations.has(iso2)) {
      const displayName = iso2 === 'CD' ? 'DR Congo' : rawName;
      nations.set(iso2, { iso2, iso3, name: displayName });
    }
  }
  if (nations.size !== 161) {
    throw new Error(`Expected 161 unique ISO-2 codes in WorldNations.php, found ${nations.size}`);
  }
  return nations;
}

async function ensureSources(cacheDir, forceDownload) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const paths = {};
  for (const src of NE_SOURCES) {
    const dest = path.join(cacheDir, src.file);
    if (!forceDownload && fs.existsSync(dest) && fs.statSync(dest).size > 1000) {
      paths[src.file] = dest;
      continue;
    }
    console.log(`[geo] Downloading ${src.file} -> ${dest}`);
    const res = await fetch(src.url);
    if (!res.ok) {
      throw new Error(`Failed to download ${src.url}: HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(dest, buf);
    paths[src.file] = dest;
  }
  return paths;
}

/**
 * Normalize Natural Earth Admin-0 ISO-2 codes, handling -99 quirks without colliding
 * overseas territories (e.g. Ashmore/Cartier, Indian Ocean Ter., N. Cyprus, Somaliland).
 */
function resolveAdmin0Iso2(props) {
  const adm0 = String(props.ADM0_A3 || '').toUpperCase();
  const overrides = {
    FRA: 'FR',
    NOR: 'NO',
    KOS: 'XK',
    XKX: 'XK',
    TWN: 'TW',
    PSX: 'PS',
    PSE: 'PS',
    HKG: 'HK',
    PRI: 'PR',
    CYP: 'CY',
    COD: 'CD',
    COG: 'CG',
    AUS: 'AU',
    IOA: null, // Indian Ocean Ter.
    ATC: null, // Ashmore and Cartier Is.
    CYN: null, // N. Cyprus (avoid duplicate CY)
    SOL: null, // Somaliland
    ESB: null, // Dhekelia
    WSB: null, // Akrotiri
    KAS: null, // Siachen Glacier
    ATA: 'AQ',
  };
  if (adm0 in overrides) {
    return overrides[adm0];
  }
  for (const cand of [props.ISO_A2, props.ISO_A2_EH, props.WB_A2]) {
    const s = String(cand || '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(s)) {
      return s;
    }
  }
  return null;
}

/**
 * Normalize Natural Earth Admin-1 ISO-2 code for grouping into admin1/<ISO2>.topo.json.
 */
function resolveAdmin1Iso2(props) {
  const adm0 = String(props.adm0_a3 || '').toUpperCase();
  if (adm0 === 'FRA') return 'FR';
  if (adm0 === 'NOR') return 'NO';
  if (adm0 === 'KOS' || adm0 === 'XKX') return 'XK';
  if (adm0 === 'TWN') return 'TW';
  if (adm0 === 'PSX' || adm0 === 'PSE') return 'PS';
  if (adm0 === 'HKG') return 'HK';
  if (adm0 === 'PRI') return 'PR';
  if (adm0 === 'CYP') return 'CY';
  if (adm0 === 'COD') return 'CD';
  const raw = String(props.iso_a2 || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(raw)) return raw;
  return null;
}

function perpDistance(pt, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(pt[0] - a[0], pt[1] - a[1]);
  }
  const t = ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / lenSq;
  const px = a[0] + t * dx;
  const py = a[1] + t * dy;
  return Math.hypot(pt[0] - px, pt[1] - py);
}

function douglasPeucker(pts, tol) {
  if (pts.length <= 2 || tol <= 0) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop();
    if (end - start <= 1) continue;
    let maxDist = 0;
    let maxIdx = -1;
    const a = pts[start];
    const b = pts[end];
    for (let i = start + 1; i < end; i++) {
      const d = perpDistance(pts[i], a, b);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > tol && maxIdx !== -1) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

/**
 * Simplify a closed GeoJSON linear ring while preserving closure and >= 4 points.
 */
function simplifyRing(ring, tol) {
  if (!Array.isArray(ring) || ring.length < 4) return ring;
  // Clamp latitudes to [-85.0511, 85.0511] / [-89.99, 89.99] and longitudes to [-180, 180]
  const clean = ring.map(([x, y]) => [
    Math.max(-180, Math.min(180, x)),
    Math.max(-85, Math.min(85, y)),
  ]);
  // Ensure closure
  const first = clean[0];
  const last = clean[clean.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    clean.push([first[0], first[1]]);
  }
  if (clean.length <= 5 || tol <= 0) return clean;

  // Split closed ring at farthest vertex from index 0 so Douglas-Peucker doesn't collapse closed loops
  let splitIdx = Math.floor(clean.length / 2);
  let maxD = -1;
  for (let i = 1; i < clean.length - 1; i++) {
    const d = (clean[i][0] - first[0]) ** 2 + (clean[i][1] - first[1]) ** 2;
    if (d > maxD) {
      maxD = d;
      splitIdx = i;
    }
  }
  const part1 = douglasPeucker(clean.slice(0, splitIdx + 1), tol);
  const part2 = douglasPeucker(clean.slice(splitIdx), tol);
  const merged = part1.slice(0, -1).concat(part2);
  if (merged.length < 4) {
    // Fallback: keep 4 evenly spaced points + closure
    const step = Math.max(1, Math.floor((clean.length - 1) / 3));
    const fallback = [clean[0], clean[step], clean[Math.min(clean.length - 2, step * 2)], clean[0]];
    return fallback;
  }
  return merged;
}

function ringBboxSpan(ring) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return Math.max(maxX - minX, maxY - minY);
}

function ringArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) * 0.5;
}

/**
 * Split any ring crossing the antimeridian (|dlon| > 180) at +-180 deg,
 * returning an array of antimeridian-safe closed rings.
 */
function ensureAntimeridianSafeRing(ring) {
  if (ring.length < 4) return [];
  let hasJump = false;
  for (let i = 1; i < ring.length; i++) {
    if (Math.abs(ring[i][0] - ring[i - 1][0]) > 180) {
      hasJump = true;
      break;
    }
  }
  if (!hasJump) return [ring];

  // Unwrap longitudes continuously, then clamp or split into [-180, 180] halves
  const unwrapped = [[ring[0][0], ring[0][1]]];
  for (let i = 1; i < ring.length; i++) {
    let lon = ring[i][0];
    const prev = unwrapped[i - 1][0];
    while (lon - prev > 180) lon -= 360;
    while (lon - prev < -180) lon += 360;
    unwrapped.push([lon, ring[i][1]]);
  }
  // If entire unwrapped ring fits within [0, 360] or [-360, 0] crossing +180 or -180,
  // split into <= +180 (shifted) and >= -180 (shifted) sub-rings.
  const east = [];
  const west = [];
  for (let i = 0; i < unwrapped.length - 1; i++) {
    const a = unwrapped[i];
    const b = unwrapped[i + 1];
    const clipSide = (p, side) => {
      if (side === 'east') {
        return [p[0] > 180 ? 180 : p[0] < -180 ? -180 : p[0], p[1]];
      }
      let x = p[0];
      if (x > 180) x -= 360;
      if (x < -180) x += 360;
      return [x, p[1]];
    };
    east.push(clipSide(a, 'east'));
    west.push(clipSide(b, 'west'));
  }
  const out = [];
  for (const cand of [east, west]) {
    if (cand.length >= 3) {
      cand.push([cand[0][0], cand[0][1]]);
      let safe = true;
      for (let i = 1; i < cand.length; i++) {
        if (Math.abs(cand[i][0] - cand[i - 1][0]) > 180) safe = false;
      }
      if (safe && ringArea(cand) > 0) out.push(cand);
    }
  }
  return out.length > 0 ? out : [];
}

/**
 * Simplify a GeoJSON Geometry (Polygon or MultiPolygon) and prune tiny sliver islands
 * while always preserving at least the largest polygon.
 */
function simplifyGeometry(geom, tol, minIslandSpan = 0) {
  if (!geom || (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon')) {
    return null;
  }
  const rawPolys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  if (!rawPolys || rawPolys.length === 0) return null;

  // Compute area of each polygon's outer ring so we never drop the main polygon
  const scored = rawPolys
    .filter((poly) => poly && poly[0] && poly[0].length >= 4)
    .map((poly) => ({
      poly,
      area: ringArea(poly[0]),
      span: ringBboxSpan(poly[0]),
    }))
    .sort((a, b) => b.area - a.area);

  if (scored.length === 0) return null;

  const keptPolys = [];
  for (let idx = 0; idx < scored.length; idx++) {
    const item = scored[idx];
    if (idx > 0 && minIslandSpan > 0 && item.span < minIslandSpan) {
      continue;
    }
    const outerSimple = simplifyRing(item.poly[0], idx === 0 ? Math.min(tol, item.span * 0.15) : tol);
    const outerRings = ensureAntimeridianSafeRing(outerSimple);
    if (outerRings.length === 0) continue;

    // Keep holes only if large enough
    const holes = [];
    for (let h = 1; h < item.poly.length; h++) {
      const hSpan = ringBboxSpan(item.poly[h]);
      if (hSpan < Math.max(tol * 2.5, minIslandSpan)) continue;
      const hSimple = simplifyRing(item.poly[h], tol);
      if (hSimple.length >= 4 && ringArea(hSimple) > 0) {
        holes.push(hSimple);
      }
    }
    for (let r = 0; r < outerRings.length; r++) {
      keptPolys.push(r === 0 ? [outerRings[r], ...holes] : [outerRings[r]]);
    }
  }

  if (keptPolys.length === 0) {
    // Fallback to largest polygon with minimal simplification
    const fallbackRing = simplifyRing(scored[0].poly[0], 0);
    keptPolys.push([fallbackRing]);
  }

  if (keptPolys.length === 1) {
    return { type: 'Polygon', coordinates: keptPolys[0] };
  }
  return { type: 'MultiPolygon', coordinates: keptPolys };
}

/**
 * Convert an array of { id, properties, geometry } GeoJSON-like features into a
 * quantized delta-encoded TopoJSON v1 Topology.
 */
function buildTopology(objectName, features, quantizeSteps, fixedBbox = null) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  if (fixedBbox) {
    [minX, minY, maxX, maxY] = fixedBbox;
  } else {
    for (const f of features) {
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const poly of polys) {
        for (const ring of poly) {
          for (const [x, y] of ring) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
  }

  if (!Number.isFinite(minX)) {
    minX = -180; minY = -85; maxX = 180; maxY = 85;
  }
  if (maxX - minX < 1e-4) {
    minX -= 0.005;
    maxX += 0.005;
  }
  if (maxY - minY < 1e-4) {
    minY -= 0.005;
    maxY += 0.005;
  }

  const sx = Number(((maxX - minX) / quantizeSteps).toPrecision(10));
  const sy = Number(((maxY - minY) / quantizeSteps).toPrecision(10));
  const tx = Number(minX.toFixed(6));
  const ty = Number(minY.toFixed(6));

  const arcs = [];
  const geometries = [];

  function encodeRing(ring) {
    const qPts = [];
    for (const [x, y] of ring) {
      const qx = Math.round((x - tx) / sx);
      const qy = Math.round((y - ty) / sy);
      if (qPts.length === 0 || qx !== qPts[qPts.length - 1][0] || qy !== qPts[qPts.length - 1][1]) {
        qPts.push([qx, qy]);
      }
    }
    // Ensure closure in quantized integer space
    if (qPts.length >= 2) {
      const first = qPts[0];
      const last = qPts[qPts.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) {
        qPts.push([first[0], first[1]]);
      }
    }
    if (qPts.length < 4) {
      return null;
    }

    const deltaArc = [[qPts[0][0], qPts[0][1]]];
    for (let i = 1; i < qPts.length; i++) {
      deltaArc.push([qPts[i][0] - qPts[i - 1][0], qPts[i][1] - qPts[i - 1][1]]);
    }
    const arcIdx = arcs.length;
    arcs.push(deltaArc);
    return arcIdx;
  }

  function fallbackTriangleArc(ring) {
    let rMinX = Infinity, rMinY = Infinity, rMaxX = -Infinity, rMaxY = -Infinity;
    for (const [x, y] of ring) {
      if (x < rMinX) rMinX = x;
      if (x > rMaxX) rMaxX = x;
      if (y < rMinY) rMinY = y;
      if (y > rMaxY) rMaxY = y;
    }
    const cx = Math.round(((rMinX + rMaxX) / 2 - tx) / sx);
    const cy = Math.round(((rMinY + rMaxY) / 2 - ty) / sy);
    let qMinX = Math.round((rMinX - tx) / sx);
    let qMaxX = Math.round((rMaxX - tx) / sx);
    let qMinY = Math.round((rMinY - ty) / sy);
    let qMaxY = Math.round((rMaxY - ty) / sy);
    if (qMaxX <= qMinX) { qMinX = cx - 1; qMaxX = cx + 1; }
    if (qMaxY <= qMinY) { qMinY = cy - 1; qMaxY = cy + 1; }
    const box = [
      [qMinX, qMinY],
      [qMaxX - qMinX, 0],
      [0, qMaxY - qMinY],
      [qMinX - qMaxX, 0],
      [0, qMinY - qMaxY],
    ];
    const arcIdx = arcs.length;
    arcs.push(box);
    return arcIdx;
  }

  for (const f of features) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const encodedPolys = [];
    for (const poly of polys) {
      const encodedRings = [];
      const outerIdx = encodeRing(poly[0]);
      if (outerIdx === null) {
        if (encodedPolys.length === 0 && poly === polys[0]) {
          // Guarantee the feature's primary polygon never collapses to 0 rings
          encodedRings.push([fallbackTriangleArc(poly[0])]);
        } else {
          continue;
        }
      } else {
        encodedRings.push([outerIdx]);
        for (let h = 1; h < poly.length; h++) {
          const hIdx = encodeRing(poly[h]);
          if (hIdx !== null) encodedRings.push([hIdx]);
        }
      }
      encodedPolys.push(encodedRings);
    }

    if (encodedPolys.length === 0) {
      const firstRing = polys[0][0];
      encodedPolys.push([[fallbackTriangleArc(firstRing)]]);
    }

    const geomObj = {
      type: encodedPolys.length === 1 ? 'Polygon' : 'MultiPolygon',
      ...(f.id ? { id: f.id } : {}),
      properties: f.properties,
      arcs: encodedPolys.length === 1 ? encodedPolys[0] : encodedPolys,
    };
    geometries.push(geomObj);
  }

  return {
    type: 'Topology',
    transform: {
      scale: [sx, sy],
      translate: [tx, ty],
    },
    arcs,
    objects: {
      [objectName]: {
        type: 'GeometryCollection',
        geometries,
      },
    },
  };
}

/**
 * Decode a Topology back and validate invariants:
 * - valid JSON / Topology / transform / arcs / objects
 * - every geometry has >= 1 ring, each ring has >= 4 points and is closed
 * - no segment jumps > 180.5 degrees longitude (antimeridian safe)
 */
function validateTopology(topo, expectedObjectName, label) {
  if (!topo || topo.type !== 'Topology') throw new Error(`${label}: not a Topology`);
  if (!topo.transform || !Array.isArray(topo.transform.scale) || !Array.isArray(topo.transform.translate)) {
    throw new Error(`${label}: missing transform`);
  }
  const [sx, sy] = topo.transform.scale;
  const [tx, ty] = topo.transform.translate;
  if (!(sx > 0) || !(sy > 0)) throw new Error(`${label}: invalid scale`);
  if (!Array.isArray(topo.arcs) || topo.arcs.length === 0) throw new Error(`${label}: empty arcs`);
  const col = topo.objects?.[expectedObjectName];
  if (!col || col.type !== 'GeometryCollection' || !Array.isArray(col.geometries) || col.geometries.length === 0) {
    throw new Error(`${label}: missing/empty objects.${expectedObjectName}`);
  }

  const decodedArcs = topo.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [tx + x * sx, ty + y * sy];
    });
  });

  function checkRingArcs(ringArcs) {
    const pts = [];
    for (const rawIdx of ringArcs) {
      const idx = rawIdx < 0 ? ~rawIdx : rawIdx;
      const arc = decodedArcs[idx];
      if (!arc || arc.length < 2) throw new Error(`${label}: invalid arc index ${rawIdx}`);
      const seq = rawIdx < 0 ? [...arc].reverse() : arc;
      for (let i = pts.length === 0 ? 0 : 1; i < seq.length; i++) {
        pts.push(seq[i]);
      }
    }
    if (pts.length < 4) throw new Error(`${label}: ring has < 4 points (${pts.length})`);
    for (let i = 1; i < pts.length; i++) {
      if (Math.abs(pts[i][0] - pts[i - 1][0]) > 180.5) {
        throw new Error(`${label}: antimeridian jump ${pts[i - 1][0]} -> ${pts[i][0]}`);
      }
    }
  }

  for (const g of col.geometries) {
    if (g.type === 'Polygon') {
      if (!Array.isArray(g.arcs) || g.arcs.length === 0) throw new Error(`${label}: Polygon has no rings`);
      for (const r of g.arcs) checkRingArcs(r);
    } else if (g.type === 'MultiPolygon') {
      if (!Array.isArray(g.arcs) || g.arcs.length === 0) throw new Error(`${label}: MultiPolygon has no polys`);
      for (const p of g.arcs) {
        for (const r of p) checkRingArcs(r);
      }
    } else {
      throw new Error(`${label}: unexpected geometry type ${g.type}`);
    }
  }
}

function buildWorldCountries(nations, fc110, fc50, fc10) {
  const byIso110 = new Map();
  const extraWorld = [];
  for (const f of fc110.features) {
    const iso = resolveAdmin0Iso2(f.properties);
    if (iso === 'AQ') continue; // Exclude Antarctica for clean world choropleth
    if (iso && nations.has(iso)) {
      if (!byIso110.has(iso)) byIso110.set(iso, f);
    } else {
      extraWorld.push({ iso, feature: f });
    }
  }

  const byIso50 = new Map();
  for (const f of fc50.features) {
    const iso = resolveAdmin0Iso2(f.properties);
    if (iso && !byIso50.has(iso)) byIso50.set(iso, f);
  }
  const byIso10 = new Map();
  for (const f of fc10.features) {
    const iso = resolveAdmin0Iso2(f.properties);
    if (iso && !byIso10.has(iso)) byIso10.set(iso, f);
  }

  const features = [];
  for (const [iso2, info] of nations) {
    const src110 = byIso110.get(iso2);
    const src = src110 || byIso50.get(iso2) || byIso10.get(iso2);
    if (!src || !src.geometry) {
      throw new Error(`No Admin-0 geometry found for WorldNations ISO-2: ${iso2} (${info.name})`);
    }
    const tol = src110 ? 0.025 : 0.005;
    const minIsland = src110 ? 0.12 : 0.005;
    const geometry = simplifyGeometry(src.geometry, tol, minIsland);
    features.push({
      id: iso2,
      properties: {
        iso_a2: iso2,
        name: info.name,
      },
      geometry,
    });
  }

  // Include remaining non-EE sovereign countries from 110m for complete world context
  const seenExtra = new Set();
  for (const { iso, feature } of extraWorld) {
    const key = iso || String(feature.properties.ADM0_A3 || feature.properties.NAME || '');
    if (!key || seenExtra.has(key) || nations.has(key)) continue;
    seenExtra.add(key);
    const geometry = simplifyGeometry(feature.geometry, 0.035, 0.18);
    if (!geometry) continue;
    features.push({
      id: iso || String(feature.properties.ADM0_A3 || ''),
      properties: {
        iso_a2: iso || '',
        name: String(feature.properties.NAME || ''),
      },
      geometry,
    });
  }

  // Use Q=100000 so microstates (0.05-0.2 deg) stay crisp without collapsing
  const topo = buildTopology('countries', features, 100000, [-180, -85, 180, 85]);
  validateTopology(topo, 'countries', 'world-countries-110m');

  const ids = new Set(topo.objects.countries.geometries.map((g) => g.id));
  for (const iso2 of nations.keys()) {
    if (!ids.has(iso2)) {
      throw new Error(`world-countries-110m missing required ISO-2: ${iso2}`);
    }
  }
  return topo;
}

function buildAdmin1ForNation(iso2, info, a1Features, fallbackAdmin0) {
  let rawList = a1Features;
  let isFallback = false;
  if (!rawList || rawList.length === 0) {
    isFallback = true;
    rawList = fallbackAdmin0 ? [fallbackAdmin0] : [];
  }
  if (rawList.length === 0) {
    throw new Error(`No Admin-1 or Admin-0 fallback geometry found for ${iso2}`);
  }

  // Compute overall nation bbox span (using min of raw vs [0,360) wrapped span for antimeridian countries like FJ, NZ, US, RU)
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let minWX = Infinity, maxWX = -Infinity;
  for (const f of rawList) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys) {
      for (const [x, y] of poly[0]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        const wx = x < 0 ? x + 360 : x;
        if (wx < minWX) minWX = wx;
        if (wx > maxWX) maxWX = wx;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const lonSpan = Math.min(maxX - minX, maxWX - minWX);
  const span = Math.max(0.05, Math.max(lonSpan, maxY - minY));

  const targetMaxBytes = 55 * 1024; // Soft target per country so total stays ~2.0-3.2 MB (well <= 4.0 MB)
  let tol = span * (rawList.length > 80 ? 0.0018 : 0.0010);
  let minIsland = span * (rawList.length > 60 ? 0.008 : 0.004);

  let jsonStr = '';
  let topo = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const features = [];
    for (const f of rawList) {
      const p = f.properties;
      const geometry = simplifyGeometry(f.geometry, tol, minIsland);
      if (!geometry) continue;
      if (isFallback) {
        features.push({
          id: iso2,
          properties: {
            name: info.name,
            iso_3166_2: iso2,
            code: iso2,
          },
          geometry,
        });
      } else {
        const regName = String(p.name_en || p.name || p.woe_name || info.name);
        const iso3166 = String(p.iso_3166_2 || p.adm1_code || iso2);
        const code = String(p.postal || iso3166 || p.adm1_code || iso2);
        features.push({
          id: iso3166,
          properties: {
            name: regName,
            iso_3166_2: iso3166,
            code,
          },
          geometry,
        });
      }
    }
    const q = span > 60 ? 20000 : 10000;
    topo = buildTopology('regions', features, q);
    jsonStr = JSON.stringify(topo);
    if (Buffer.byteLength(jsonStr, 'utf8') <= targetMaxBytes) {
      break;
    }
    tol *= 1.45;
    minIsland *= 1.45;
  }

  validateTopology(topo, 'regions', `admin1/${iso2}`);
  return { topo, jsonStr };
}

async function main() {
  const { cacheDir, outDir, forceDownload } = parseArgs(process.argv);
  const nations = loadWorldNations();
  const srcPaths = await ensureSources(cacheDir, forceDownload);

  console.log('[geo] Loading Natural Earth GeoJSON sources...');
  const fc110 = JSON.parse(fs.readFileSync(srcPaths['ne_110m_admin_0_countries.geojson'], 'utf8'));
  const fc50 = JSON.parse(fs.readFileSync(srcPaths['ne_50m_admin_0_countries.geojson'], 'utf8'));
  const fc10 = JSON.parse(fs.readFileSync(srcPaths['ne_10m_admin_0_countries.geojson'], 'utf8'));
  const fcA1 = JSON.parse(fs.readFileSync(srcPaths['ne_10m_admin_1_states_provinces.geojson'], 'utf8'));

  const admin1Dir = path.join(outDir, 'admin1');
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(admin1Dir, { recursive: true });

  // Write index.php guards if missing
  for (const idxPath of [path.join(outDir, 'index.php'), path.join(admin1Dir, 'index.php')]) {
    fs.writeFileSync(idxPath, "<?php // Silence is golden.\n", 'utf8');
  }

  // 1. World countries 110m (+ 50m/10m microstates)
  const worldTopo = buildWorldCountries(nations, fc110, fc50, fc10);
  const worldJson = JSON.stringify(worldTopo);
  const worldPath = path.join(outDir, 'world-countries-110m.topo.json');
  fs.writeFileSync(worldPath, worldJson, 'utf8');
  const worldBytes = Buffer.byteLength(worldJson, 'utf8');
  const worldGzBytes = zlib.gzipSync(worldJson, { level: 9 }).length;
  console.log(
    `[geo] Wrote world-countries-110m.topo.json: ${(worldBytes / 1024).toFixed(1)} KB raw, ${(worldGzBytes / 1024).toFixed(1)} KB gzipped (${worldTopo.objects.countries.geometries.length} countries)`
  );

  // Group Admin-1 features by normalized ISO-2
  const a1ByIso = new Map();
  for (const f of fcA1.features) {
    if (!f.geometry) continue;
    const iso = resolveAdmin1Iso2(f.properties);
    if (!iso || !nations.has(iso)) continue;
    if (!a1ByIso.has(iso)) a1ByIso.set(iso, []);
    a1ByIso.get(iso).push(f);
  }

  // Fallback Admin-0 lookup
  const a0Fallback = new Map();
  for (const fc of [fc10, fc50]) {
    for (const f of fc.features) {
      const iso = resolveAdmin0Iso2(f.properties);
      if (iso && nations.has(iso) && !a0Fallback.has(iso)) {
        a0Fallback.set(iso, f);
      }
    }
  }

  // 2. Build all 161 admin1/<ISO2>.topo.json files
  let totalTopoBytes = worldBytes;
  let maxAdmin1 = { iso2: '', bytes: 0 };
  for (const [iso2, info] of nations) {
    const { jsonStr } = buildAdmin1ForNation(iso2, info, a1ByIso.get(iso2), a0Fallback.get(iso2));
    const dest = path.join(admin1Dir, `${iso2}.topo.json`);
    fs.writeFileSync(dest, jsonStr, 'utf8');
    const bytes = Buffer.byteLength(jsonStr, 'utf8');
    totalTopoBytes += bytes;
    if (bytes > maxAdmin1.bytes) {
      maxAdmin1 = { iso2, bytes };
    }
  }

  console.log(
    `[geo] Wrote ${nations.size} Admin-1 files. Largest: ${maxAdmin1.iso2} (${(maxAdmin1.bytes / 1024).toFixed(1)} KB). Total across 162 .topo.json files: ${(totalTopoBytes / (1024 * 1024)).toFixed(2)} MB (${totalTopoBytes} bytes)`
  );

  if (totalTopoBytes > TOTAL_SIZE_CEILING_BYTES) {
    throw new Error(`Total .topo.json size ${totalTopoBytes} exceeds ceiling ${TOTAL_SIZE_CEILING_BYTES}`);
  }
}

main().catch((err) => {
  console.error('[geo] ERROR:', err);
  process.exit(1);
});
