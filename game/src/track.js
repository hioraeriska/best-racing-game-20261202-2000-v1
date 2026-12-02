// track.js — Ember Ridge Circuit: the closed-loop centerline, the asphalt
// ribbon around it, and the progress helpers every car (player and AI) uses
// to know where it is on the lap.

export const TRACK_WIDTH = 116;
export const TRACK_HALF = TRACK_WIDTH / 2;

// Control points of the circuit, clockwise, world units (y grows downward).
// A long main straight, a fast right-hander, a top sweeper, an S-curve and
// a tight hairpin back onto the straight.
const CONTROL = [
  [350, 1350], [1100, 1350], [1900, 1350], [2350, 1300],
  [2500, 1050], [2450, 700], [2150, 480], [1700, 420],
  [1350, 500], [1150, 750], [900, 650], [650, 850],
  [450, 1150],
];

const WORLD_W = 2800;
const WORLD_H = 1750;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sample the closed Catmull-Rom spline into evenly spaced ribbon points
// (~7px apart) by walking the raw polyline and interpolating.
function sampleCenterline() {
  const raw = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let s = 0; s < 24; s++) raw.push(catmullRom(p0, p1, p2, p3, s / 24));
  }
  const rawCum = [0];
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    rawCum.push(rawCum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = rawCum[raw.length];
  const STEP = 7;
  const count = Math.floor(total / STEP);
  const pts = [];
  let j = 0;
  for (let k = 0; k < count; k++) {
    const d = k * STEP;
    while (j + 1 < raw.length && rawCum[j + 1] < d) j++;
    const segLen = rawCum[j + 1] - rawCum[j] || 1;
    const t = Math.min(1, Math.max(0, (d - rawCum[j]) / segLen));
    const a = raw[j];
    const b = raw[(j + 1) % raw.length];
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return pts;
}

function buildTrack() {
  const pts = sampleCenterline();
  const n = pts.length;
  const cum = new Array(n + 1);
  cum[0] = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cum[n];
  // Per-sample tangent angle and curvature (for kerbs, AI braking, minimap).
  // Angles first, in their own pass: curvature reads neighbouring angles,
  // which must already exist (a single pass left them undefined -> NaN).
  const angle = new Array(n);
  const curve = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    angle[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  for (let i = 0; i < n; i++) {
    let da = angle[(i + 1) % n] - angle[(i - 1 + n) % n];
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    curve[i] = Math.abs(da);
  }
  return { pts, cum, length, angle, curve, count: n, worldW: WORLD_W, worldH: WORLD_H };
}

export const TRACK = buildTrack();

// The start/finish line sits 250px into the main straight (distance along
// the track from sample 0), so the grid behind it is on the straight too
// and every car crosses the line pointing down the straight.
export const START_DIST = 250;

// Distance along the track (0..length) for sample index i.
export function distanceAt(i) {
  const n = TRACK.count;
  return TRACK.cum[((i % n) + n) % n];
}

// Interpolated centerline point + tangent at a distance along the track.
export function pointAtDistance(d) {
  const n = TRACK.count;
  const len = TRACK.length;
  let dist = ((d % len) + len) % len;
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (TRACK.cum[mid] < dist) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.max(0, lo - 1);
  const j = (i + 1) % n;
  const segLen = TRACK.cum[i + 1] - TRACK.cum[i] || 1;
  const t = (dist - TRACK.cum[i]) / segLen;
  const a = TRACK.pts[i];
  const b = TRACK.pts[j];
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    angle: TRACK.angle[i],
    curve: TRACK.curve[i],
    index: i,
    distance: dist,
  };
}

// Nearest centerline sample to (x, y), searched in a window around a hint
// index so a car can never jump across the infield to the far side.
export function nearestSample(x, y, hint) {
  const n = TRACK.count;
  const WINDOW = 60;
  let best = hint;
  let bestD = Infinity;
  for (let k = -WINDOW; k <= WINDOW; k++) {
    const i = ((hint + k) % n + n) % n;
    const p = TRACK.pts[i];
    const dx = p[0] - x;
    const dy = p[1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const p = TRACK.pts[best];
  const nx = Math.cos(TRACK.angle[best] + Math.PI / 2);
  const ny = Math.sin(TRACK.angle[best] + Math.PI / 2);
  const lateral = (x - p[0]) * nx + (y - p[1]) * ny;
  return { index: best, dist: Math.sqrt(bestD), lateral, distance: TRACK.cum[best] };
}

// Grid slot pose for car `slot` (0 = pole) on the start straight.
export function gridPose(slot) {
  const col = slot % 2;
  const row = Math.floor(slot / 2);
  const base = pointAtDistance(START_DIST - 40 - row * 85);
  const nx = Math.cos(base.angle + Math.PI / 2);
  const ny = Math.sin(base.angle + Math.PI / 2);
  const off = (col === 0 ? -26 : 26);
  return {
    x: base.x + nx * off,
    y: base.y + ny * off,
    angle: base.angle,
    sample: base.index,
    distance: TRACK.cum[base.index],
  };
}
