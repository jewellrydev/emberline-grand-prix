// Track definitions + geometry helpers for Emberline Grand Prix.
// Each track is a closed centerline loop (Catmull-Rom through control points),
// a width, a palette, deterministic scenery and 3 boost pads (9 pads total).

import { mulberry32, range } from './rng.js';

export const WORLD_W = 2600;
export const WORLD_H = 1600;

// Closed Catmull-Rom spline through control points.
function spline(pts, perSeg) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i];
    const p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let j = 0; j < perSeg; j++) {
      const t = j / perSeg, t2 = t * t, t3 = t2 * t;
      out.push([
        0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  return out;
}

function buildTrack(def) {
  const pts = spline(def.control, 24);
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1], b = pts[i % pts.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[pts.length];
  const track = { ...def, pts, cum, length };

  // Boost pads: 3 per track, at fixed fractions of the lap.
  track.boosts = def.boostFracs.map((f) => {
    const d = f * length;
    return { at: d, idx: indexAt(track, d) };
  });

  // Deterministic scenery: keep items clear of the asphalt.
  const rng = mulberry32(def.seed);
  track.scenery = [];
  const kinds = def.sceneryKinds;
  let tries = 0;
  while (track.scenery.length < def.sceneryCount && tries < 4000) {
    tries++;
    const x = range(rng, 60, WORLD_W - 60);
    const y = range(rng, 60, WORLD_H - 60);
    const near = closestPoint(track, x, y, 4);
    if (near.dist < def.width / 2 + 46) continue;
    track.scenery.push({
      x, y,
      kind: kinds[Math.floor(rng() * kinds.length)],
      size: range(rng, 14, 42),
      rot: rng() * Math.PI * 2,
    });
  }

  // Corner numbers: label the sharpest bends.
  track.corners = [];
  const step = 12;
  for (let i = 0; i < pts.length; i += step) {
    const a = pts[(i - step + pts.length) % pts.length];
    const b = pts[i];
    const c = pts[(i + step) % pts.length];
    const v1 = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const v2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
    let turn = v2 - v1;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    if (Math.abs(turn) > 0.42 && track.corners.every((k) => Math.abs(k.idx - i) > 30)) {
      track.corners.push({ idx: i, x: b[0], y: b[1], n: track.corners.length + 1 });
    }
  }
  return track;
}

// Index of the sample whose cumulative distance is nearest to d (wraps).
export function indexAt(track, d) {
  const n = track.pts.length;
  let dd = ((d % track.length) + track.length) % track.length;
  let lo = 0, hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid] < dd) lo = mid + 1; else hi = mid;
  }
  return lo % n;
}

// Distance along the centerline at sample index i.
export function distAt(track, i) { return track.cum[((i % track.pts.length) + track.pts.length) % track.pts.length]; }

// Closest centerline sample to (x, y); stride trades speed for precision.
export function closestPoint(track, x, y, stride = 2) {
  let best = -1, bestD = Infinity;
  const pts = track.pts;
  for (let i = 0; i < pts.length; i += stride) {
    const dx = pts[i][0] - x, dy = pts[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return { idx: best, dist: Math.sqrt(bestD) };
}

// Heading of the centerline at sample i (radians).
export function headingAt(track, i) {
  const n = track.pts.length;
  const a = track.pts[((i - 2) % n + n) % n];
  const b = track.pts[(i + 2) % n];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

// Point on the centerline at distance d, plus heading.
export function pointAt(track, d) {
  const i = indexAt(track, d);
  return { x: track.pts[i][0], y: track.pts[i][1], heading: headingAt(track, i), idx: i };
}

// Curvature ahead: how sharply the track turns over the next `ahead` px.
export function turnAhead(track, idx, ahead) {
  const n = track.pts.length;
  const h0 = headingAt(track, idx);
  const i2 = (idx + Math.round(ahead / (track.length / n))) % n;
  const h1 = headingAt(track, i2);
  let d = h1 - h0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export const TRACKS = [
  buildTrack({
    id: 'ember-ring', name: 'Ember Ring', tagline: 'Fast oval, one nasty chicane',
    seed: 101, width: 96, sceneryCount: 90,
    sceneryKinds: ['rock', 'cactus', 'ember'],
    palette: {
      ground: '#b3541e', ground2: '#c96a2a', asphalt: '#33363d', edge: '#f5f0e6',
      kerbA: '#e63b2e', kerbB: '#f5f0e6', line: '#e8c33a', water: null,
    },
    control: [[1300, 260], [1750, 270], [2100, 420], [2220, 700], [2150, 950], [2260, 1150],
      [1950, 1330], [1400, 1340], [850, 1300], [520, 1080], [470, 760], [560, 480], [900, 300]],
    boostFracs: [0.10, 0.42, 0.75],
  }),
  buildTrack({
    id: 'serpent-coast', name: 'Serpent Coast', tagline: 'Flowing S-curves by the sea',
    seed: 202, width: 92, sceneryCount: 110,
    sceneryKinds: ['palm', 'rock', 'wave'],
    palette: {
      ground: '#3f7d5a', ground2: '#4c8f68', asphalt: '#33363d', edge: '#f5f0e6',
      kerbA: '#2e7fd6', kerbB: '#f5f0e6', line: '#e8c33a', water: '#2e6fb0',
    },
    control: [[400, 400], [900, 350], [1300, 500], [1600, 800], [1900, 600], [2200, 450],
      [2300, 800], [2000, 1100], [1500, 1150], [1200, 950], [800, 1150], [500, 900]],
    boostFracs: [0.12, 0.45, 0.78],
  }),
  buildTrack({
    id: 'switchback-ridge', name: 'Switchback Ridge', tagline: 'Tight hairpins in the pines',
    seed: 303, width: 88, sceneryCount: 130,
    sceneryKinds: ['pine', 'rock', 'pine'],
    palette: {
      ground: '#2f5d3a', ground2: '#3a6b44', asphalt: '#33363d', edge: '#f5f0e6',
      kerbA: '#e63b2e', kerbB: '#f5f0e6', line: '#e8c33a', water: null,
    },
    control: [[500, 350], [2100, 350], [2250, 600], [1900, 650], [2250, 800], [1900, 900],
      [2250, 1050], [1950, 1250], [600, 1250], [400, 800]],
    boostFracs: [0.08, 0.40, 0.72],
  }),
];
