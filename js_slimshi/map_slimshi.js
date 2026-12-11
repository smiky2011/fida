/* map_slimshi.js — the chart of the swims.
   One SVG drawn as if it were a 1940s mineral-pigment survey print: a real heightfield
   traced into hypsometric bands, hand-wobbled contours, hachured slopes, depth-tinted
   water, stippled cover, and cartographic furniture — title block, legend, rose, scale.

   createMapArt({ SPOTS, spotOpen, lang, onPick }) -> { svg, select(id), refresh() }
*/

import { getGlobalForecast, renderForecastBanner } from './liveevents_slimshi.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 1000, H = 680;
const FRAME = { x0: 30, y0: 30, x1: 970, y1: 650 };

const INK = '#2b2a22';
const INK2 = '#4d4a3c';
const INK3 = '#7c7562';
const PAPER = '#f3ead6';
const SEAL = '#b3352a';
const BRASS = '#ad8743';
const WATER_STROKE = '#3f5454';

/* ---------- deterministic randomness ---------- */

function hash2(i, j) {
  let h = (i | 0) * 374761393 + (j | 0) * 668265263;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, oct = 3) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) { s += amp * vnoise(x * f, y * f); norm += amp; amp *= 0.5; f *= 2.03; }
  return s / norm;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f1 = (n) => Math.round(n * 10) / 10;

/* ---------- element builder ---------- */

function el(tag, attrs, ...kids) {
  const e = document.createElementNS(NS, tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v === null || v === undefined || v === false || v === '') continue;
    e.setAttribute(k, v);
  }
  for (const k of kids) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}
const T = (text) => document.createTextNode(text);

/* ---------- terrain ---------- */

/* A heightfield in map units (0..100 x, 0..100 y). The shore of the sea sits in the
   north-east, a high range in the north-west and west, a low spur down the middle. */
function gauss(x, y, cx, cy, sx, sy, rot, amp) {
  const dx = x - cx, dy = y - cy;
  const c = Math.cos(rot), s = Math.sin(rot);
  const u = (dx * c + dy * s) / sx;
  const v = (-dx * s + dy * c) / sy;
  return amp * Math.exp(-(u * u + v * v) * 0.5);
}

/* coastline: sea occupies everything north-east of this curve */
/* coastline: control points in map units, west → east. The shore enters the sheet at the
   top around x=56, runs south-east past the rocky coast, and leaves the east edge near y=28. */
const COAST_PTS = [[55.2, -2], [58.4, 6.2], [61.6, 11.4], [65.5, 13.6], [70.0, 14.6], [75.0, 15.6], [80.0, 18.4], [86.0, 21.0], [93.0, 24.4], [100.4, 27.4]];

function catmull(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  let i = 0;
  while (i < pts.length - 2 && pts[i + 1][0] < x) i++;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
  const t = (x - p1[0]) / (p2[0] - p1[0]);
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
}

/* a touch of bay-and-headland so the shore is not a surveyor's curve */
const coastY = (x) => {
  if (x < 55) return -30;
  let y = catmull(COAST_PTS, x);
  y += 0.85 * Math.sin(x * 0.83 + 0.4) + 0.45 * Math.sin(x * 1.9 + 1.1);
  y += 2.4 * Math.exp(-((x - 76.0) ** 2) / 22);   // a bay runs in east of the headland
  y -= 1.5 * Math.exp(-((x - 67.5) ** 2) / 9);    // the headland the coast swim stands on
  return y;
};

/* distance to a polyline, and how far along it (0..1) */
function distToSpine(x, y, pts) {
  let best = 1e9, tbest = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const vx = bx - ax, vy = by - ay;
    const L2 = vx * vx + vy * vy || 1e-6;
    let t = ((x - ax) * vx + (y - ay) * vy) / L2;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(x - (ax + vx * t), y - (ay + vy * t));
    if (d < best) { best = d; tbest = (i + t) / (pts.length - 1); }
  }
  return [best, tbest];
}
function gaussPt(x, y, cx, cy, sx, sy, rot, amp) {
  const dx = x - cx, dy = y - cy;
  const c = Math.cos(rot), s = Math.sin(rot);
  const u = (dx * c + dy * s) / sx, v = (-dx * s + dy * c) / sy;
  return amp * Math.exp(-(u * u + v * v) * 0.5);
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/* the drainage: every valley line is a low corridor, and the ground rises away from it.
   Contours built this way follow the valleys, the way they do on a surveyed sheet. */
const VALLEYS = [
  // the mountain stream, from the top edge to the reservoir
  { pts: [[25.2, -2], [24.4, 6], [25.8, 14], [26.6, 22], [28.6, 31], [32.6, 39], [37.4, 43.4], [40.0, 45.0]], w: 2.2, depth: 1.0 },
  // its outlet, running south-east from the reservoir across the plain
  { pts: [[42.0, 47.0], [47.0, 53.0], [52.0, 61.0], [55.4, 71.0], [57.0, 84.0], [58.0, 102]], w: 2.6, depth: 0.55 },
  // a dry valley off the eastern hills, down to the sea
  { pts: [[70.4, 15.2], [67.4, 24], [64.4, 33], [62.0, 41], [60.6, 48]], w: 1.9, depth: 0.62 },
  // the valley holding Surge pond, running south-east to the corner
  { pts: [[92.0, 22], [86.6, 32], [82.2, 42], [79.6, 55.2], [76.4, 66], [72.4, 76], [67.6, 88], [64.0, 102]], w: 2.4, depth: 0.7 },
  // the neighbour's hollow, a shallow side valley
  { pts: [[13.0, 21], [17.6, 25.6], [21.6, 30.6], [25.0, 36.0], [28.4, 41.0]], w: 1.6, depth: 0.28 },
  // the coastal bench, a valley between the hills and the shore
  { pts: [[57.0, 20.4], [64.0, 22.6], [71.0, 25.4], [79.0, 29.0], [87.0, 33.0], [96.0, 37.0]], w: 2.0, depth: 0.5 },
  // the ditch and the south road corridor
  { pts: [[-2, 78.6], [12, 78.8], [26, 76.4], [40, 75.0], [52, 73.0], [64, 74.6], [76, 78.0], [88, 80.0], [102, 80.6]], w: 2.0, depth: 0.34 },
  // a short tributary feeding the stream from the west
  { pts: [[8, 30], [15, 27], [21, 22], [24.4, 15]], w: 1.2, depth: 0.3 },
  // and one from the north-west shoulder
  { pts: [[4, 12], [10, 14], [17, 16], [22.6, 20]], w: 1.1, depth: 0.26 },
];

/* regional mass: where the land is capable of being high at all */
function regional(x, y) {
  let m = 0.22;
  m += gaussPt(x, y, 9, 12, 21, 15, -0.35, 1.20);    // the north-west range
  m += gaussPt(x, y, 24, 26, 13, 10, -0.6, 0.72);     // its south-east shoulder
  m += gaussPt(x, y, 6, 38, 12, 11, 0.2, 0.66);       // the west bluff
  m += gaussPt(x, y, 30, 12, 10, 8, 0.3, 0.60);       // the high col above the stream
  m += gaussPt(x, y, 68, 40, 12, 12, 0.1, 0.34);      // low saddle mid-sheet
  m += gaussPt(x, y, 84, 62, 12, 14, 0.25, 1.02);     // the eastern hill behind the pond
  m += gaussPt(x, y, 92, 46, 8, 10, 0, 0.62);
  m += gaussPt(x, y, 70, 76, 9, 8, 0, 0.44);          // its southern spur
  m += gaussPt(x, y, 46, 84, 14, 7, 0, 0.16);         // a soft rise in the plain
  // the ground falls away at the coast
  const cy = coastY(x);
  if (cy > -20) m *= clamp01((y - cy) / 7) * 0.85 + 0.15;
  // and flattens to the south
  m *= 1 - clamp01((y - 70) / 40) * 0.45;
  return m;
}

function height(x, y) {
  // valley distance field
  let carve = 0;   // how far the nearest drainage cuts down, 0..1
  // warp the lookup so valley floors meander instead of running ruler-straight
  const qx = x + (fbm(x * 0.085 + 11, y * 0.085 - 3, 3) - 0.5) * 8.5;
  const qy = y + (fbm(x * 0.085 - 6, y * 0.085 + 17, 3) - 0.5) * 8.5;
  for (const v of VALLEYS) {
    const [d, t] = distToSpine(qx, qy, v.pts);
    // valleys shallow out at their heads, stay open at their feet
    const dd = d / (v.w * (0.55 + 0.45 * Math.sin(Math.PI * clamp01(t * 0.9 + 0.05))));
    // each valley cuts in proportion to its size: the main stream to base level,
    // side valleys only part-way, so tributaries hang above the trunk
    const c = v.depth * 0.94 * Math.exp(-Math.pow(dd / 4.6, 1.25));
    if (c > carve) carve = c;
  }
  let h = regional(x, y) * (1 - carve);

  // ridge-and-gully detail, strongest high up, so spurs break up the contours
  const hi = clamp01((h - 0.26) * 2.6);
  const rd = 1 - Math.abs(fbm(x * 0.16 + 2, y * 0.16, 3) * 2 - 1);
  h += (rd - 0.45) * 0.30 * hi;
  const rd2 = 1 - Math.abs(fbm(x * 0.07 + 9, y * 0.07 - 4, 2) * 2 - 1);
  h += (rd2 - 0.46) * 0.20 * hi;
  // fine broken ground everywhere
  h += (fbm(x * 0.34, y * 0.34, 2) - 0.5) * 0.022;

  // the lake hollows
  h -= gaussPt(x, y, 40.0, 45.0, 10.4, 5.8, 0.22, 0.30);
  h -= gaussPt(x, y, 44.0, 9.3, 5.4, 2.6, -0.08, 0.22);
  h -= gaussPt(x, y, 79.6, 55.2, 6.6, 4.2, 0.3, 0.20);
  h -= gaussPt(x, y, 19.4, 27.6, 3.2, 2.4, -0.15, 0.14);
  return h;
}

/* land/water ground profile: height, but under water it becomes a basin */
function groundFrom(h, x, y) {
  const seaLine = coastY(x);
  if (y < seaLine) {
    const d = clamp01((seaLine - y) / 4);
    return h * (1 - d) + (-0.30 - 0.34 * clamp01((seaLine - y) / 34)) * d;
  }
  return h;
}
function ground(x, y) { return groundFrom(height(x, y), x, y); }

/* contour interval, fitted to the heightfield above; index lines every fifth */
const LEVELS = [0.03, 0.07, 0.11, 0.16, 0.21, 0.27, 0.34, 0.42, 0.51, 0.61, 0.72, 0.84, 0.97, 1.11, 1.26, 1.42, 1.58];

/* hypsometric tints: paper valley → straw → olive → the grey-green of high ground */
const TINT_STOPS = [
  '#f8f2e2', '#f6efdb', '#f3ead4', '#efe6cc', '#ebe1c3', '#e6dbb9', '#e0d4ae',
  '#d9cca4', '#d1c49a', '#c9bb90', '#bfb286', '#b5a97d', '#aa9f75', '#9f966e',
  '#a89d74', '#a19670', '#988e6b', '#8f8665',
];
const TINTS = LEVELS.map((_, i) => TINT_STOPS[i]);

/* ---------- iso-line tracing ---------- */

function sampleGrid(fn, x0, y0, x1, y1, nx, ny) {
  const g = new Float32Array((nx + 1) * (ny + 1));
  const dx = (x1 - x0) / nx, dy = (y1 - y0) / ny;
  for (let j = 0; j <= ny; j++) {
    const y = y0 + j * dy;
    for (let i = 0; i <= nx; i++) g[j * (nx + 1) + i] = fn(x0 + i * dx, y);
  }
  return { g, x0, y0, dx, dy, nx, ny };
}

/* marching squares → list of polylines (arrays of [x,y]) */
function traceLevel(grid, level) {
  const { g, x0, y0, dx, dy, nx, ny } = grid;
  const segs = [];
  const at = (i, j) => g[j * (nx + 1) + i];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const v0 = at(i, j), v1 = at(i + 1, j), v2 = at(i + 1, j + 1), v3 = at(i, j + 1);
      const b0 = v0 >= level, b1 = v1 >= level, b2 = v2 >= level, b3 = v3 >= level;
      const c = (b0 ? 1 : 0) | (b1 ? 2 : 0) | (b2 ? 4 : 0) | (b3 ? 8 : 0);
      if (c === 0 || c === 15) continue;
      const X = x0 + i * dx, Y = y0 + j * dy;
      const pt = [];
      const cross = (va, vb, xa, ya, xb, yb) => {
        const t = (level - va) / (vb - va);
        pt.push([xa + (xb - xa) * t, ya + (yb - ya) * t]);
      };
      if (b0 !== b1) cross(v0, v1, X, Y, X + dx, Y);                        // top
      if (b1 !== b2) cross(v1, v2, X + dx, Y, X + dx, Y + dy);              // right
      if (b2 !== b3) cross(v2, v3, X + dx, Y + dy, X, Y + dy);              // bottom
      if (b3 !== b0) cross(v3, v0, X, Y + dy, X, Y);                        // left
      if (pt.length === 2) segs.push(pt);
      else if (pt.length === 4) {
        const inside = (v0 + v1 + v2 + v3) / 4 >= level;
        // pts are in top,right,bottom,left order
        if (inside) { segs.push([pt[0], pt[1]]); segs.push([pt[2], pt[3]]); }
        else { segs.push([pt[0], pt[3]]); segs.push([pt[1], pt[2]]); }
      }
    }
  }
  // join segments end to end
  const key = (p) => `${Math.round(p[0] * 40)},${Math.round(p[1] * 40)}`;
  const ends = new Map();
  segs.forEach((s, k) => {
    for (const p of s) {
      const kk = key(p);
      if (!ends.has(kk)) ends.set(kk, []);
      ends.get(kk).push(k);
    }
  });
  const used = new Uint8Array(segs.length);
  const lines = [];
  const walk = (start, first) => {
    const line = [first.slice()];
    let cur = first, k = start;
    for (;;) {
      used[k] = 1;
      const s = segs[k];
      const nxt = (key(s[0]) === key(cur)) ? s[1] : s[0];
      line.push(nxt.slice());
      if (key(nxt) === key(line[0])) break;
      const cand = ends.get(key(nxt)) || [];
      let found = -1;
      for (const m of cand) if (!used[m]) { found = m; break; }
      if (found < 0) break;
      cur = nxt; k = found;
    }
    return line;
  };
  for (let k = 0; k < segs.length; k++) {
    if (used[k]) continue;
    const s = segs[k];
    used[k] = 1;
    // extend backwards from s[0], forwards from s[1]
    let line = [s[0].slice(), s[1].slice()];
    for (const end of [0, 1]) {
      let cur = line[end === 0 ? 0 : line.length - 1];
      for (;;) {
        const cand = ends.get(key(cur)) || [];
        let found = -1;
        for (const m of cand) if (!used[m]) { found = m; break; }
        if (found < 0) break;
        used[found] = 1;
        const sg = segs[found];
        const nxt = key(sg[0]) === key(cur) ? sg[1] : sg[0];
        if (end === 0) line.unshift(nxt.slice()); else line.push(nxt.slice());
        cur = nxt;
      }
    }
    lines.push(line);
  }
  return lines;
}

/* thin a polyline: drop points that barely move the line */
function thin(pts, eps) {
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
    const abx = b[0] - a[0], aby = b[1] - a[1];
    const acx = c[0] - a[0], acy = c[1] - a[1];
    const cross = Math.abs(abx * acy - aby * acx);
    const len = Math.hypot(acx, acy) || 1;
    if (cross / len > eps || Math.hypot(abx, aby) > eps * 9) out.push(b);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/* a polyline → smooth path data (quadratic through midpoints) */
function pathOf(pts, closed = false) {
  const p = pts.map((q) => [f1(q[0]), f1(q[1])]);
  if (p.length < 2) return '';
  let d = `M${p[0][0]} ${p[0][1]}`;
  if (p.length === 2) { d += `L${p[1][0]} ${p[1][1]}`; return closed ? d + 'Z' : d; }
  for (let i = 1; i < p.length - 1; i++) {
    const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2;
    d += `Q${p[i][0]} ${p[i][1]} ${f1(mx)} ${f1(my)}`;
  }
  const last = p[p.length - 1];
  d += `L${last[0]} ${last[1]}`;
  return closed ? d + 'Z' : d;
}

/* closed contour ring → compact cubic path, gently de-wobbled along its own noise */
function ringPath(pts) {
  const p = thin(pts, 0.28);
  if (p.length < 4) return pathOf(pts, true);
  const closed = Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 1.2;
  if (closed) p.pop();
  const n = p.length;
  if (n < 3) return '';
  let d = `M${f1(p[0][0])} ${f1(p[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = p[(i - 1 + n) % n], p1 = p[i], p2 = p[(i + 1) % n], p3 = p[(i + 2) % n];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${f1(c1x)} ${f1(c1y)} ${f1(c2x)} ${f1(c2y)} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return d + 'Z';
}

/* smooth closed path through a ring of [x,y] */
function smoothClosed(pts) {
  const n = pts.length;
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ` +
      `${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return d + 'Z';
}

/* a lake outline: an ellipse with coherent shoreline noise */
function lakeRing(cx, cy, rx, ry, seed, rough = 0.14, rot = 0, n = 64) {
  const pts = [];
  const cr = Math.cos(rot), sr = Math.sin(rot);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    let k = 1 + rough * (vnoise(ca * 2.6 + seed, sa * 2.6 + seed * 1.7) - 0.5) * 2;
    k += rough * 0.55 * (vnoise(ca * 5.4 + seed * 2.3, sa * 5.4 + seed) - 0.5) * 2;
    // one or two coves
    k += 0.05 * Math.sin(a * 3 + seed);
    const x = ca * rx * k, y = sa * ry * k;
    pts.push([cx + x * cr - y * sr, cy + x * sr + y * cr]);
  }
  return pts;
}
function scaleRing(pts, cx, cy, f) {
  return pts.map((p) => [cx + (p[0] - cx) * f, cy + (p[1] - cy) * f]);
}

/* hachures down a slope: sample a jittered lattice, stroke along the gradient */
function hachures(fn, x0, y0, x1, y1, step, minSlope, maxSlope, seed) {
  const R = rng(seed);
  const out = [];
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const jx = x + (R() - 0.5) * step * 0.9;
      const jy = y + (R() - 0.5) * step * 0.9;
      const e = 0.55;
      const hx = (fn(jx + e, jy) - fn(jx - e, jy)) / (2 * e);
      const hy = (fn(jx, jy + e) - fn(jx, jy - e)) / (2 * e);
      const g = Math.hypot(hx, hy);
      if (g < minSlope || g > maxSlope) continue;
      const len = Math.min(9, 2.6 + g * 3.4) * (0.75 + R() * 0.5);
      const nx = -hx / g, ny = -hy / g;
      const a = [jx - nx * len * 0.5, jy - ny * len * 0.5];
      const b = [jx + nx * len * 0.5, jy + ny * len * 0.5];
      out.push([a, b]);
    }
  }
  return out;
}

/* ---------- the drawing ---------- */

/* The sheet: a print with a generous margin, so the title, key, rose and scale sit on
   bare paper instead of on the terrain. Terrain is clipped to the inner map panel. */
const PANEL = { x: 44, y: 76, w: 912, h: 532 };   // the mapped ground
const MARGIN = { x0: 16, y0: 14, x1: 984, y1: 666 };

/* map units (0..100) → sheet units */
const MX = (v) => PANEL.x + (v / 100) * PANEL.w;
const MY = (v) => PANEL.y + (v / 100) * PANEL.h;

/* Where each swim's stamp sits, in map units. The .map coordinates in the content module
   are grid references, not exact stamp positions; these keep each stamp on its own water. */
const STAMP_AT = {
  ditch:     [20.0, 74.5],
  neighbor:  [19.4, 27.6],
  stream:    [24.6, 15.2],
  ice:       [44.0, 9.2],
  coast:     [65.6, 13.4],
  harbor:    [88.0, 8.6],
  villa:     [64.0, 31.5],
  surge:     [79.6, 55.2],
  reservoir: [40.0, 45.0],
};

/* Approximate text width: CJK sits on a square em, Latin a little over half. */
function textWidth(str, size, spacing = 0) {
  let w = 0;
  for (const ch of str) w += (/[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 1.0 : 0.56) * size + spacing;
  return w;
}

/* Candidate label slots around a stamp, best first: right, left, above-right, above-left,
   below-right, below-left, above, below. */
function labelSlots(ax, ay, gap) {
  return [
    [ax + gap, ay + 1, 'start'],
    [ax - gap, ay + 1, 'end'],
    [ax + gap * 0.8, ay - gap * 0.6, 'start'],
    [ax - gap * 0.8, ay - gap * 0.6, 'end'],
    [ax + gap * 0.8, ay + gap * 0.75, 'start'],
    [ax - gap * 0.8, ay + gap * 0.75, 'end'],
    [ax + 4, ay - gap * 1.15, 'start'],
    [ax - 4, ay - gap * 1.15, 'end'],
  ];
}
const rectOverlap = (a, b) => {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return x * y;
};

function createDefs(root) {
  const defs = el('defs');
  defs.innerHTML = `
    <linearGradient id="mp-paper" x1="0" y1="0" x2="0.25" y2="1">
      <stop offset="0" stop-color="#f7f0df"/><stop offset="0.5" stop-color="#f2e8d2"/><stop offset="1" stop-color="#e9ddc1"/>
    </linearGradient>
    <radialGradient id="mp-vign" cx="0.5" cy="0.47" r="0.8">
      <stop offset="0.5" stop-color="#6b5836" stop-opacity="0"/>
      <stop offset="1" stop-color="#6b5836" stop-opacity="0.16"/>
    </radialGradient>
    <radialGradient id="mp-panel" cx="0.42" cy="0.36" r="0.85">
      <stop offset="0" stop-color="#f7efdb"/><stop offset="1" stop-color="#ece1c6"/>
    </radialGradient>
    <filter id="mp-fibre" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="4" stitchTiles="stitch" seed="7"/>
      <feColorMatrix values="0 0 0 0 0.32  0 0 0 0 0.27  0 0 0 0 0.16  0 0 0 0.085 0"/>
    </filter>
    <filter id="mp-grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.02 0.045" numOctaves="3" seed="13"/>
      <feColorMatrix values="0 0 0 0 0.52  0 0 0 0 0.44  0 0 0 0 0.28  0 0 0 0.05 0"/>
    </filter>
    <filter id="mp-rough" x="-8%" y="-8%" width="116%" height="116%">
      <feTurbulence type="fractalNoise" baseFrequency="0.028" numOctaves="2" seed="3" result="t"/>
      <feDisplacementMap in="SourceGraphic" in2="t" scale="2.4" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="mp-ink" x="-8%" y="-8%" width="116%" height="116%">
      <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="11" result="t"/>
      <feDisplacementMap in="SourceGraphic" in2="t" scale="1.7" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="mp-soft2" x="-80%" y="-80%" width="260%" height="260%">
      <feGaussianBlur stdDeviation="2.2"/>
    </filter>
    <filter id="mp-plate-red" x="0" y="0" width="100%" height="100%">
      <feColorMatrix values="0 0 0 0 0.70  0 0 0 0 0.21  0 0 0 0 0.16  0 0 0 1 0"/>
    </filter>
    <filter id="mp-plate-teal" x="0" y="0" width="100%" height="100%">
      <feColorMatrix values="0 0 0 0 0.18  0 0 0 0 0.42  0 0 0 0 0.48  0 0 0 1 0"/>
    </filter>
    <filter id="mp-soft6" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="6"/>
    </filter>
  `;
  return defs;
}

/* ---------- terrain, computed once per page and shared by every chart ----------
   One padded height grid feeds the contours, the hypsometric bands and the shaded relief,
   so the costly heightfield is evaluated ~120k times on the first chart and never again. */
const GX0 = -3, GX1 = 103, GNX = 424, GNY = 282;
const sheetX = (v) => PANEL.x + (v / 100) * PANEL.w;
const sheetY = (v) => PANEL.y + (v / 100) * PANEL.h;

/* The work is a resumable job: sample rows, then trace bands and contours one level at a
   time, then paint the relief. warmMapArt() advances it in idle slices at boot; terrain()
   finishes whatever is left, so the first chart never waits on more than the remainder. */
const TJ = { H: null, G: null, row: 0, bandK: 1, contK: 1, bands: [], dFine: '', dIndex: '', out: null };
const toSheet = (lines) => lines.map((ln) => ln.map(([x, y]) => [sheetX(x), sheetY(y)]));

function terrainStep(more) {
  const W1 = GNX + 1, H1 = GNY + 1;
  if (!TJ.H) {
    TJ.H = { g: new Float32Array(W1 * H1), x0: GX0, y0: GX0, dx: (GX1 - GX0) / GNX, dy: (GX1 - GX0) / GNY, nx: GNX, ny: GNY };
    TJ.G = { ...TJ.H, g: new Float32Array(W1 * H1) };
  }
  const H = TJ.H, G = TJ.G;
  // 1. sample the heightfield, a row at a time
  while (TJ.row < H1) {
    const j = TJ.row, y = GX0 + j * H.dy;
    for (let i = 0; i < W1; i++) {
      const x = GX0 + i * H.dx, h = height(x, y);
      H.g[j * W1 + i] = h;
      const rim = i === 0 || j === 0 || i === W1 - 1 || j === H1 - 1;
      G.g[j * W1 + i] = rim ? -9 : groundFrom(h, x, y);   // pinned low at the rim so every band ring closes
    }
    TJ.row++;
    if (!more()) return false;
  }
  // 2. hypsometric bands, one level at a time
  while (TJ.bandK < LEVELS.length) {
    const k = TJ.bandK++;
    let d = '';
    for (const r of toSheet(traceLevel(G, LEVELS[k]))) {
      if (r.length < 5) continue;
      if (Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) > 2.4) continue;
      d += pathOf(thin(r, 0.55), true);
    }
    if (d) TJ.bands.push([d, TINTS[k]]);
    if (!more()) return false;
  }
  // 3. contours, every fifth an index line
  while (TJ.contK < LEVELS.length) {
    const k = TJ.contK++;
    for (const l0 of toSheet(traceLevel(H, LEVELS[k]))) {
      const l = thin(l0, 0.5);
      if (l.length < 5) continue;
      const closed = Math.hypot(l[0][0] - l[l.length - 1][0], l[0][1] - l[l.length - 1][1]) < 2;
      if (k % 5 === 0) TJ.dIndex += pathOf(l, closed); else TJ.dFine += pathOf(l, closed);
    }
    if (!more()) return false;
  }
  // 4. shaded relief, one pixel per grid cell, lit from the north-west
  if (!TJ.out) {
    const RW = GNX - 1, RH = GNY - 1, E = 5.2;
    const cv = document.createElement('canvas');
    cv.width = RW; cv.height = RH;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(RW, RH);
    const Lx = -0.58, Ly = -0.62, Lz = 0.53, Ln = Math.hypot(Lx, Ly, Lz), flat = Lz / Ln;
    for (let j = 0; j < RH; j++) {
      for (let i = 0; i < RW; i++) {
        const c = (j + 1) * W1 + (i + 1);
        const x = GX0 + (i + 1) * H.dx, y = GX0 + (j + 1) * H.dy;
        const o = (j * RW + i) * 4;
        if (y < coastY(x) + 0.2) continue;
        const hx = (H.g[c + 1] - H.g[c - 1]) / (2 * H.dx) * E;
        const hy = (H.g[c + W1] - H.g[c - W1]) / (2 * H.dy) * E;
        const dl = (-hx * Lx - hy * Ly + Lz) / (Math.hypot(hx, hy, 1) * Ln) - flat;
        if (dl < 0) { img.data[o] = 52; img.data[o + 1] = 62; img.data[o + 2] = 56; img.data[o + 3] = Math.min(150, Math.round(-dl * 330)); }
        else { img.data[o] = 255; img.data[o + 1] = 249; img.data[o + 2] = 230; img.data[o + 3] = Math.min(70, Math.round(dl * 120)); }
      }
    }
    ctx.putImageData(img, 0, 0);
    let relief = cv.toDataURL('image/webp', 0.86);
    if (!relief.startsWith('data:image/webp')) relief = cv.toDataURL('image/png');
    const reliefBox = { x: sheetX(GX0 + H.dx), y: sheetY(GX0 + H.dy), w: sheetX(GX1 - H.dx) - sheetX(GX0 + H.dx), h: sheetY(GX1 - H.dy) - sheetY(GX0 + H.dy) };
    // a cheap bilinear lookup for later scans (summits)
    const hAt = (x, y) => {
      const fx = (x - GX0) / H.dx, fy = (y - GX0) / H.dy;
      const i = Math.max(0, Math.min(GNX - 1, Math.floor(fx))), j = Math.max(0, Math.min(GNY - 1, Math.floor(fy)));
      const u = fx - i, v = fy - j, a = H.g[j * W1 + i], b = H.g[j * W1 + i + 1], c = H.g[(j + 1) * W1 + i], d = H.g[(j + 1) * W1 + i + 1];
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    TJ.out = { bands: TJ.bands, dFine: TJ.dFine, dIndex: TJ.dIndex, relief, reliefBox, hAt };
  }
  return true;
}

function terrain() {
  if (!TJ.out) terrainStep(() => true);
  return TJ.out;
}

/* Call once at boot (e.g. after the title screen shows). It prepares the chart's terrain in
   idle time, a few milliseconds per slice, so the first visit to the map is instant.
   Safe to call more than once; resolves when the terrain is ready. */
let WARM = null;
export function warmMapArt(opts = { plate: true }) {
  if (TJ.out) return Promise.resolve();
  if (WARM) return WARM;
  WARM = new Promise((resolve) => {
    const ric = window.requestIdleCallback || ((cb) => setTimeout(() => cb({ timeRemaining: () => 6 }), 16));
    const slice = (dl) => {
      const t0 = performance.now();
      const budget = Math.max(3, Math.min(8, dl.timeRemaining ? dl.timeRemaining() : 6));
      if (!terrainStep(() => performance.now() - t0 < budget)) { ric(slice, { timeout: 500 }); return; }
      // terrain ready: also bake the plate at the size the map screen will likely use
      if (!opts.plate) { resolve(); return; }
      ric(() => {
        const guess = plateScale(Math.max(1, (window.innerWidth - 440) / 1000) * (window.devicePixelRatio || 1));
        const art = createMapArt({ SPOTS: [], spotOpen: () => true, lang: 'zh', intro: false });
        bakePlate(art.svg, art.svg.querySelector('.mp-cam'), guess).then(() => resolve());
      }, { timeout: 1000 });
    };
    ric(slice, { timeout: 500 });
  });
  return WARM;
}

/* ---------- baked bitmaps: paper and the terrain plate ----------
   Anything heavy and static is painted once into a bitmap and reused, so the animated
   layers above it repaint cheaply. Both are cached for the page. */
let PAPER_JOB = null;
function paperTexture() {
  if (PAPER_JOB) return PAPER_JOB;
  PAPER_JOB = new Promise((resolve) => {
    try {
      const W = 1500, H = 1020, cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      const img = ctx.createImageData(W, H);
      const R = rng(4242);
      for (let j = 0; j < H; j++) {
        for (let i = 0; i < W; i++) {
          const o = (j * W + i) * 4;
          // mottling (sizing pooled unevenly) + speckle
          const m = vnoise(i * 0.006, j * 0.006) * 0.6 + vnoise(i * 0.021 + 7, j * 0.021) * 0.4;
          const sp = R();
          const a = Math.max(0, (m - 0.45) * 30) + (sp > 0.985 ? 26 : sp * 7);
          img.data[o] = 92; img.data[o + 1] = 76; img.data[o + 2] = 48; img.data[o + 3] = Math.min(255, a);
        }
      }
      ctx.putImageData(img, 0, 0);
      // fibres: short curved hairs, a few darker, a few pale
      for (let k = 0; k < 1400; k++) {
        const x = R() * W, y = R() * H, L = 4 + R() * 14, a = R() * Math.PI * 2;
        ctx.strokeStyle = R() > 0.3 ? `rgba(110,90,58,${0.05 + R() * 0.08})` : `rgba(255,251,238,${0.18 + R() * 0.2})`;
        ctx.lineWidth = 0.5 + R() * 0.6;
        ctx.beginPath(); ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + Math.cos(a + 0.6) * L * 0.5, y + Math.sin(a + 0.6) * L * 0.5, x + Math.cos(a) * L, y + Math.sin(a) * L);
        ctx.stroke();
      }
      cv.toBlob((b) => resolve(b ? URL.createObjectURL(b) : null), 'image/webp', 0.9);
    } catch (e) { resolve(null); }
  });
  return PAPER_JOB;
}

const PLATES = new Map();
/* Rasterise the static terrain (the .mp-cam group, minus live layers) at `scale` device
   pixels per sheet unit. Resolves to an object URL, or null if the browser refuses. */
function bakePlate(svg, scene, scale) {
  const key = String(scale);
  if (PLATES.has(key)) return PLATES.get(key);
  const job = (async () => {
    try {
      const ser = new XMLSerializer();
      const W = Math.round(PANEL.w * scale), H = Math.round(PANEL.h * scale);
      const defs = [...svg.querySelectorAll('defs')].map((d) => ser.serializeToString(d)).join('');
      const copy = scene.cloneNode(true);
      copy.removeAttribute('transform');            // bake the ground, not the camera
      const src = `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="${PANEL.x} ${PANEL.y} ${PANEL.w} ${PANEL.h}">${defs}${ser.serializeToString(copy)}</svg>`;
      const url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml' }));
      const img = new Image();
      img.src = url;
      await img.decode();
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      cv.getContext('2d').drawImage(img, 0, 0, W, H);
      URL.revokeObjectURL(url);
      const blob = await new Promise((r) => cv.toBlob(r, 'image/webp', 0.93));
      return blob ? URL.createObjectURL(blob) : null;
    } catch (e) { return null; }
  })();
  PLATES.set(key, job);
  return job;
}
const plateScale = (px) => [1.5, 2, 2.5, 3].find((b) => b >= px) || 3;

/* Page-level styles for the screens around the chart: the side card slides in, its rows
   arrive in a short stagger, and the title screen's controls settle in after the hero. */
function injectGlobalStyle() {
  if (document.getElementById('mp-global-css')) return;
  const st = document.createElement('style');
  st.id = 'mp-global-css';
  st.textContent = `
  @keyframes mpSheetIn { from { opacity: 0; transform: translateY(14px) scale(.985); } to { opacity: 1; transform: none; } }
  @keyframes mpSideIn { from { opacity: 0; transform: translateX(26px); } to { opacity: 1; transform: none; } }
  @keyframes mpRowIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  #map .sheet { animation: mpSheetIn .8s cubic-bezier(.2,.8,.2,1) both; }
  #map .side { animation: mpSideIn .7s .35s cubic-bezier(.2,.8,.2,1) both; }
  #map .side > * { animation: mpRowIn .42s cubic-bezier(.2,.8,.2,1) both; }
  #map .side > *:nth-child(2) { animation-delay: .04s; } #map .side > *:nth-child(3) { animation-delay: .08s; }
  #map .side > *:nth-child(4) { animation-delay: .12s; } #map .side > *:nth-child(5) { animation-delay: .16s; }
  #map .side > *:nth-child(n+6) { animation-delay: .2s; }
  #title .row > *, #title .lang, #title .credits { animation: mpRowIn .7s cubic-bezier(.2,.8,.2,1) both; }
  #title .row > *:nth-child(1) { animation-delay: 1.55s; } #title .row > *:nth-child(2) { animation-delay: 1.68s; }
  #title .lang { animation-delay: 1.9s; } #title .credits { animation-delay: 2.1s; }
  @media (prefers-reduced-motion: reduce) {
    #map .sheet, #map .side, #map .side > *, #title .row > *, #title .lang, #title .credits { animation: none !important; }
  }`;
  document.head.append(st);
}

let MAP_UID = 0;

export function createMapArt({ SPOTS, spotOpen, lang, onPick, intro = true }) {
  const zh = lang === 'zh';
  const uid = ++MAP_UID;
  injectGlobalStyle();
  const svg = el('svg', {
    viewBox: `0 0 1000 680`, preserveAspectRatio: 'xMidYMid meet',
    class: 'mp-chart', role: 'img', 'aria-label': zh ? '钓点图' : 'Chart of the swims',
  });

  const root = el('g', { class: `mp ${zh ? 'mp-zh' : 'mp-en'}` });
  svg.append(root);
  root.append(createDefs(root));

  const style = el('style');
  style.textContent = `
  .mp text { font-family: 'Noto Serif SC', 'Songti SC', Georgia, serif; }
  .mp .brush { font-family: 'Ma Shan Zheng', 'Noto Serif SC', serif; }
  .mp .latin { font-family: 'ZCOOL XiaoWei', Georgia, serif; }
  .mp .pin { cursor: pointer; }
  .mp .mp-hit { fill: transparent; }
  .mp .mp-stamp { transition: transform .2s cubic-bezier(.2,.8,.3,1); }
  .mp .pin:hover .mp-stamp { transform: scale(1.14); }
  .mp .pin:focus { outline: none; }
  .mp .pin:focus-visible .mp-stamp { transform: scale(1.14); }
  .mp .mp-halo { opacity: 0; transition: opacity .3s ease; }
  .mp .pin:not(.locked) .mp-halo { opacity: .72; stroke: #e0b45c; }
  .mp .pin.on .mp-halo { opacity: 1; }
  .mp .pin.on .mp-ring2 { stroke: #ad8743; stroke-width: 1.5; }
  .mp .pin.on .mp-outer { opacity: 0.85; }
  .mp .mp-outer { opacity: 0; transition: opacity .25s ease; }
  .mp .pin:focus-visible .mp-outer { opacity: 0.85; }
  .mp .pin:not(.locked) .mp-dot { filter: drop-shadow(0 0 3.2px rgba(232, 164, 72, .85)); }
  /* label type lives here, scoped above the game's own '.pin text' rule */
  .mp .pin .mp-name { font-family: 'Noto Serif SC', 'Songti SC', Georgia, serif; font-size: 15px; fill: #25241c; }
  .mp .pin .mp-sub { font-family: 'ZCOOL XiaoWei', Georgia, serif; font-size: 8.2px; fill: #5b5443; }
  .mp.mp-zh .pin .mp-sub { font-size: 7.4px; }
  .mp .pin.locked .mp-name { fill: #5f5a4d; }
  .mp .pin.locked .mp-sub { fill: #77715f; }
  .mp .mp-lab { transition: opacity .25s ease; }
  .mp .pin:hover .mp-name { fill: #000; }
  .mp .mp-shine { opacity: 0; stroke-dasharray: 2.2 3.1; transition: opacity .35s ease; }
  .mp .pin:not(.locked) .mp-shine { opacity: .55; }
  .mp .pin.on .mp-shine { opacity: .95; animation: mpSpin 16s linear infinite; }
  .mp .pin:not(.locked) .mp-halo { animation: mpBreathe 3.2s ease-in-out infinite; }
  .mp .pin.on .mp-halo { animation: mpBreathe 2.8s ease-in-out infinite; }
  .mp .mp-ping { fill: none; stroke: #ad8743; animation: mpPing .9s cubic-bezier(.15,.7,.3,1) forwards; pointer-events: none; }
  .mp .mp-rip { animation: mpShimmer 6s ease-in-out infinite; }
  .mp .mp-flow { animation: mpFlow 2.4s linear infinite; }
  .mp .mp-flow-spec { animation: mpFlowSpec 1.6s linear infinite; }
  .mp .mp-ridge-mist { animation: mpMistDrift 14s ease-in-out infinite; }
  @keyframes mpSpin { to { transform: rotate(360deg); } }
  @keyframes mpBreathe { 0%, 100% { opacity: .55; } 50% { opacity: 1; } }
  @keyframes mpPing { from { r: 11px; stroke-width: 1.6px; opacity: .95; } to { r: 34px; stroke-width: .2px; opacity: 0; } }
  @keyframes mpShimmer { 0%, 100% { opacity: .12; transform: translateX(-1.2px); } 50% { opacity: .62; transform: translateX(1.2px); } }
  @keyframes mpFlow { to { stroke-dashoffset: -36; } }
  @keyframes mpFlowSpec { to { stroke-dashoffset: -22; } }
  @keyframes mpMistDrift { 0%, 100% { opacity: .16; transform: translateX(-6px); } 50% { opacity: .34; transform: translateX(8px); } }
  @keyframes mpRise { from { opacity: 0; transform: translateY(-16px); } 60% { opacity: 1; } to { opacity: 1; transform: none; } }
  @keyframes mpPop { from { transform: scale(.4); } 70% { transform: scale(1.12); } to { transform: scale(1); } }
  @keyframes mpFade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes mpWipe { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
  .mp.mp-intro .pin, .mp.mp-intro .mp-notes, .mp.mp-intro .mp-furn > *, .mp.mp-intro .mp-titlewipe { opacity: 0; }
  .mp.mp-intro.mp-s-furn .mp-furn > * { animation: mpFade .9s ease both; }
  .mp.mp-intro.mp-s-furn .mp-titlewipe { opacity: 1; animation: mpWipe 1.1s cubic-bezier(.6,0,.2,1) both; }
  .mp.mp-intro.mp-s-pins .pin { animation: mpRise .75s cubic-bezier(.2,.9,.25,1) both; animation-delay: var(--d); }
  .mp.mp-intro.mp-s-pins .pin .mp-stamp { animation: mpPop .7s cubic-bezier(.2,.9,.25,1.2) both; animation-delay: var(--d); }
  .mp.mp-intro.mp-s-notes .mp-notes { animation: mpFade 1.2s ease both; }
  @media (prefers-reduced-motion: reduce) {
    .mp .mp-rip, .mp .mp-flow, .mp .mp-flow-spec, .mp .mp-ridge-mist, .mp .pin.on .mp-shine, .mp .pin.on .mp-halo, .mp .pin:not(.locked) .mp-halo { animation: none; }
  }
  `;
  root.append(style);

  /* ---------- paper ---------- */
  root.append(el('rect', { x: 0, y: 0, width: 1000, height: 680, fill: 'url(#mp-paper)' }));
  root.append(el('rect', { x: PANEL.x, y: PANEL.y, width: PANEL.w, height: PANEL.h, fill: 'url(#mp-panel)' }));

  /* ---------- the mapped panel ---------- */
  const cp = el('clipPath', { id: 'mp-clip' });
  cp.append(el('rect', { x: PANEL.x, y: PANEL.y, width: PANEL.w, height: PANEL.h }));
  const defs2 = el('defs'); defs2.append(cp); root.append(defs2);
  /* the terrain sits inside a clip, and inside that a camera group the intro pushes in
     from and the pointer can nudge, so the sheet feels like a printed plate you are
     leaning over rather than a static image */
  const lpClip = el('g', { 'clip-path': 'url(#mp-clip)' });
  root.append(lpClip);
  const scene = el('g', { class: 'mp-cam' });
  lpClip.append(scene);

  const TR = terrain();
  const px = MX, py = MY;

  /* ground wash: the lowest tint under everything */
  scene.append(el('rect', { x: PANEL.x, y: PANEL.y, width: PANEL.w, height: PANEL.h, fill: TINTS[0] }));

  /* hypsometric bands, low → high */
  const bandsG = el('g', { class: 'mp-bands', 'data-l': '1' });
  scene.append(bandsG);
  for (const [d, fill] of TR.bands) bandsG.append(el('path', { d, fill, 'fill-rule': 'evenodd' }));

  /* the sea: depth bands stepped in from the shore */
  const coastPts = [];
  for (let x = 55; x <= 100; x += 0.5) coastPts.push([x, coastY(x)]);
  const coastLine = coastPts.map(([x, y]) => [px(x), py(y)]);
  const coastD = 'M' + coastLine.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L');
  const rightTop = [PANEL.x + PANEL.w + 10, PANEL.y - 10];
  const closedSea = (pts) => `${coastD}L${f1(rightTop[0])} ${f1(rightTop[1])}L${f1(PANEL.x - 10)} ${f1(PANEL.y - 10)}L${f1(pts[0][0])} ${f1(pts[0][1])}Z`;

  const seaG = el('g', { class: 'mp-sea', id: 'mp-seaplate', 'data-l': '2' });
  scene.append(seaG);
  const seamNorm = [];
  for (let i = 0; i < coastLine.length; i++) {
    const a = coastLine[Math.max(0, i - 1)], b = coastLine[Math.min(coastLine.length - 1, i + 1)];
    const tx = b[0] - a[0], ty = b[1] - a[1], len = Math.hypot(tx, ty) || 1;
    seamNorm.push([ty / len, -tx / len]);
  }
  const seaSteps = [
    [0, '#cbdad2'], [1.2, '#c2d4cb'], [2.6, '#b8ccc4'], [4.4, '#adc4bd'],
    [6.6, '#a1bbb6'], [9.4, '#94b1af'], [13.0, '#87a7a8'], [18.0, '#7b9da2'], [25.0, '#6f939b'],
  ];
  for (const [off, fill] of seaSteps) {
    const pts = off === 0
      ? coastLine
      : coastLine.map((p, i) => [p[0] + seamNorm[i][0] * off, p[1] + seamNorm[i][1] * off]);
    const d = `M${pts.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}` +
      `L${f1(rightTop[0])} ${f1(rightTop[1])}L${f1(PANEL.x - 10)} ${f1(PANEL.y - 10)}L${f1(pts[0][0])} ${f1(pts[0][1])}Z`;
    seaG.append(el('path', { d, fill, opacity: off === 0 ? 1 : 0.9 }));
  }
  /* the shoreline: ink over a pale casing, then a tide line inside */
  const shoreInk = el('path', { d: coastD, fill: 'none', stroke: WATER_STROKE, 'stroke-width': 1.3, 'stroke-linecap': 'round', filter: 'url(#mp-ink)' });
  seaG.append(el('path', { d: coastD, fill: 'none', stroke: '#f8f1de', 'stroke-width': 3.2, 'stroke-linecap': 'round' }));
  seaG.append(shoreInk);
  const tide = coastLine.map((p, i) => [p[0] - seamNorm[i][0] * 2.6, p[1] - seamNorm[i][1] * 2.6]);
  seaG.append(el('path', {
    d: 'M' + tide.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L'),
    fill: 'none', stroke: '#6d8b8b', 'stroke-width': 0.5, opacity: 0.5, 'stroke-dasharray': '5 3 1 3',
  }));

  /* ---------- lakes ---------- */
  const lakesG = el('g', { class: 'mp-lakes', 'data-l': '6' });
  scene.append(lakesG);

  const RINGS = {
    reservoir: { ring: lakeRing(40.0, 45.0, 11.6, 6.5, 11.3, 0.12, 0.20, 80), cx: 40.0, cy: 45.0 },
    ice:       { ring: lakeRing(44.0, 9.3, 6.3, 3.0, 4.7, 0.09, -0.10, 64), cx: 44.0, cy: 9.3 },
    surge:     { ring: lakeRing(79.6, 55.2, 7.2, 4.6, 8.1, 0.11, 0.30, 64), cx: 79.6, cy: 55.2 },
    pond:      { ring: lakeRing(19.4, 27.6, 3.5, 2.5, 2.5, 0.15, -0.20, 48), cx: 19.4, cy: 27.6 },
  };

  function drawLake(L, opts) {
    const g = el('g');
    const toS = (r) => r.map(([x, y]) => [px(x), py(y)]);
    const outer = smoothClosed(toS(L.ring));
    // damp bank
    const bank = smoothClosed(toS(scaleRing(L.ring, L.cx, L.cy, 1.06)));
    g.append(el('path', { d: bank, fill: opts.bank || '#e3d9bc', opacity: 0.75 }));
    g.append(el('path', { d: outer, fill: opts.fill }));
    // depth: three nested rings, offset slightly toward the deepest basin
    opts.depths.forEach(([f, fill, ox, oy], i) => {
      const r = scaleRing(L.ring, L.cx + ox, L.cy + oy, f).map(([x, y]) => [px(x), py(y)]);
      g.append(el('path', { d: smoothClosed(r), fill, opacity: 0.9 }));
    });
    // a lighter shallows rim, just inside the shore
    const sh = scaleRing(L.ring, L.cx, L.cy, 0.93).map(([x, y]) => [px(x), py(y)]);
    g.append(el('path', { d: smoothClosed(sh), fill: 'none', stroke: opts.rim || '#c6d8d2', 'stroke-width': 1.6, opacity: 0.55 }));
    // shore
    g.append(el('path', { d: outer, fill: 'none', stroke: '#f8f1de', 'stroke-width': 2.8 }));
    g.append(el('path', { d: outer, fill: 'none', stroke: WATER_STROKE, 'stroke-width': 0.9, filter: 'url(#mp-ink)' }));
    return g;
  }

  lakesG.append(drawLake(RINGS.reservoir, {
    fill: '#b3cac4',
    depths: [[0.86, '#a6c0bc', 0.2, 0.1], [0.62, '#97b5b3', 0.5, 0.3], [0.36, '#89a9ab', 0.8, 0.5]],
    rim: '#cfe0d9',
  }));
  lakesG.append(drawLake(RINGS.ice, {
    fill: '#dfe9e4', bank: '#e9e1c8',
    depths: [[0.82, '#d8e4e0', 0.1, 0], [0.52, '#cfdedc', 0.2, 0.1]],
    rim: '#eaf2ee',
  }));
  lakesG.append(drawLake(RINGS.surge, {
    fill: '#a3b9ab',
    depths: [[0.84, '#96b0a4', 0.15, 0.1], [0.58, '#89a69c', 0.35, 0.2], [0.3, '#7c9b95', 0.5, 0.3]],
    rim: '#bdd1c2',
  }));
  lakesG.append(drawLake(RINGS.pond, {
    fill: '#b7c4b0', bank: '#ded5b8',
    depths: [[0.7, '#a8b8a4', 0.1, 0.05]],
    rim: '#c9d4bf',
  }));

  /* ripples: arcs that follow the basin, thinning toward the middle */
  function ripples(L, count, seed, spread = 0.88, len = 5.4, fade = 0.36) {
    const R = rng(seed);
    const g = el('g', { fill: 'none', 'stroke-linecap': 'round' });
    for (let i = 0; i < count; i++) {
      const a = R() * Math.PI * 2;
      const k = 0.55 + R() * 0.45;
      const rx = (L.cx ? 11.6 : 1) * k, ry = 6.5 * k;
      const cx0 = px(L.cx + Math.cos(a) * rx * spread), cy0 = py(L.cy + Math.sin(a) * ry * spread);
      const L2 = len * (0.6 + R() * 0.8);
      const bow = (R() - 0.5) * 2.2;
      // an arc perpendicular to the radius
      const tx = -Math.sin(a), ty = Math.cos(a) * 0.62;
      const tl = Math.hypot(tx, ty) || 1;
      const ux = tx / tl, uy = ty / tl;
      g.append(el('path', {
        d: `M${f1(cx0 - ux * L2)} ${f1(cy0 - uy * L2)}Q${f1(cx0 - uy * bow)} ${f1(cy0 + ux * bow)} ${f1(cx0 + ux * L2)} ${f1(cy0 + uy * L2)}`,
        stroke: '#527372', 'stroke-width': 0.45, opacity: fade * (0.5 + R() * 0.6),
        class: 'mp-rip', style: `animation-delay:-${(R() * 6).toFixed(2)}s;animation-duration:${(4.5 + R() * 3).toFixed(2)}s`,
      }));
    }
    return g;
  }
  lakesG.append(ripples(RINGS.reservoir, 34, 21));
  lakesG.append(ripples(RINGS.surge, 14, 33));
  lakesG.append(ripples(RINGS.ice, 6, 41, 0.7, 3.6, 0.28));

  /* ---------- shaded relief: per-pixel, lit from the north-west, painted into a canvas
     once and laid over the tints as a soft wash (generated here, no image files) ---------- */
  {
    const rb = TR.reliefBox;
    const relief = el('image', {
      'data-l': '3', x: f1(rb.x), y: f1(rb.y), width: f1(rb.w), height: f1(rb.h),
      preserveAspectRatio: 'none', opacity: 0.62, 'pointer-events': 'none',
    });
    relief.setAttribute('href', TR.relief);
    scene.append(relief);
  }

  /* ---------- contours: hairlines, every fifth an index line ---------- */
  {
    const fine = el('g', { 'data-l': '4', fill: 'none', stroke: '#7a7052', 'stroke-linejoin': 'round', 'stroke-linecap': 'round', filter: 'url(#mp-rough)' });
    const index = el('g', { 'data-l': '4', fill: 'none', stroke: '#5f563f', 'stroke-linejoin': 'round', 'stroke-linecap': 'round', filter: 'url(#mp-rough)' });
    fine.append(el('path', { d: TR.dFine, 'stroke-width': 0.4, opacity: 0.34 }));
    index.append(el('path', { d: TR.dIndex, 'stroke-width': 0.8, opacity: 0.46 }));
    const cl = el('g', { id: 'mp-contourplate', 'data-l': '4' }); cl.append(fine, index);
    scene.append(cl);
  }

  /* ---------- water lines: stream, ditch, sea marks ---------- */
  {
    // the mountain stream: traced by steepest descent over the real heightfield, from a
    // spring at the top edge down to the reservoir, so it always lies in its valley
    const path = [];
    {
      let x = 25.2, y = 0.4, dx = 0, dy = 1;
      for (let k = 0; k < 700; k++) {
        path.push([x, y]);
        if (Math.hypot((x - 40.0) / 10.6, (y - 45.0) / 5.9) < 1) break;
        const e = 0.35;
        const gx = (height(x + e, y) - height(x - e, y)) / (2 * e);
        const gy = (height(x, y + e) - height(x, y - e)) / (2 * e);
        const gl = Math.hypot(gx, gy) || 1;
        const tx = 40 - x, ty = 45 - y, tl = Math.hypot(tx, ty) || 1;
        let nx = -gx / gl * 0.9 + dx * 0.75 + tx / tl * 0.32;
        let ny = -gy / gl * 0.9 + dy * 0.75 + ty / tl * 0.32;
        const nl = Math.hypot(nx, ny) || 1;
        dx = nx / nl; dy = ny / nl;
        x += dx * 0.3; y += dy * 0.3;
      }
    }
    // smooth, then build a ribbon that widens downstream
    const sm = path.map((p, i) => {
      let sx = 0, sy = 0, n = 0;
      for (let j = Math.max(0, i - 4); j <= Math.min(path.length - 1, i + 4); j++) { sx += path[j][0]; sy += path[j][1]; n++; }
      return [sx / n, sy / n];
    }).filter((_, i, a) => i % 2 === 0 || i === a.length - 1);
    const P = sm.map(([x, y]) => [px(x), py(y)]);
    const left = [], right = [];
    for (let i = 0; i < P.length; i++) {
      const a0 = P[Math.max(0, i - 1)], a1 = P[Math.min(P.length - 1, i + 1)];
      const tx = a1[0] - a0[0], ty = a1[1] - a0[1], tl = Math.hypot(tx, ty) || 1;
      const t = i / (P.length - 1);
      const w = 0.45 + 1.9 * Math.pow(t, 0.8);
      left.push([P[i][0] - ty / tl * w, P[i][1] + tx / tl * w]);
      right.push([P[i][0] + ty / tl * w, P[i][1] - tx / tl * w]);
    }
    const ribbon = pathOf(left) + 'L' + pathOf(right.reverse()).slice(1) + 'Z';
    const center = pathOf(P.slice(Math.floor(P.length * 0.35)));
    const g = el('g', { 'data-l': '8' });
    g.append(el('path', { d: ribbon, fill: 'none', stroke: '#f8f1de', 'stroke-width': 2.6, 'stroke-linejoin': 'round' }));
    g.append(el('path', { d: ribbon, fill: '#7eaaab', stroke: '#47676a', 'stroke-width': 0.4, 'stroke-linejoin': 'round' }));
    g.append(el('path', { d: center, class: 'mp-flow', fill: 'none', stroke: '#dcf0e8', 'stroke-width': 0.7, 'stroke-linecap': 'round', opacity: 0.9,
      'stroke-dasharray': '5 13' }));
    g.append(el('path', { d: center, class: 'mp-flow-spec', fill: 'none', stroke: '#fff8e4', 'stroke-width': 0.45, 'stroke-linecap': 'round', opacity: 0.72,
      'stroke-dasharray': '2.2 18' }));
    // a fall where the stream drops off the col: two ink ticks across the water
    const fi = Math.floor(P.length * 0.42), fa = P[fi], fb = P[fi + 1];
    if (fa && fb) {
      const tx = fb[0] - fa[0], ty = fb[1] - fa[1], tl = Math.hypot(tx, ty) || 1;
      const nx = -ty / tl * 4, ny = tx / tl * 4;
      let d2 = '';
      for (const o of [0, 2.4]) d2 += `M${f1(fa[0] + tx / tl * o - nx)} ${f1(fa[1] + ty / tl * o - ny)}l${f1(nx * 2)} ${f1(ny * 2)}`;
      g.append(el('path', { d: d2, stroke: '#2f3d3d', 'stroke-width': 0.7 }));
    }
    scene.append(g);
    // pin the stream swim onto the water, just below the fall
    {
      let best = sm[0], bd = 1e9;
      for (const q of sm) { const dd = Math.abs(q[1] - 16); if (dd < bd) { bd = dd; best = q; } }
      STAMP_AT.stream = [best[0], best[1]];
    }

    // the ditch: a broken drain with trampled verges
    const dpts = [];
    for (let x = 1; x <= 55; x += 1.0) dpts.push([px(x), py(77.6 + 1.5 * Math.sin(x * 0.20) + 0.5 * Math.sin(x * 0.63 + 1))]);
    const dd = pathOf(dpts);
    const dg = el('g', { 'data-l': '8' });
    dg.append(el('path', { d: dd, fill: 'none', stroke: '#a49a80', 'stroke-width': 6.4, opacity: 0.22, 'stroke-linecap': 'round', filter: 'url(#mp-soft2)' }));
    dg.append(el('path', { d: dd, fill: 'none', stroke: '#5f6a5a', 'stroke-width': 0.8, 'stroke-dasharray': '2 3.4', opacity: 0.8 }));
    scene.append(dg);
  }

  /* ---------- coastal furniture: cliff ticks, rocks, jetty, lighthouse ---------- */
  {
    const g = el('g', { 'data-l': '9' });
    const R = rng(77);
    let d = '';
    for (let x = 60; x < 99.4; x += 0.6) {
      const y = coastY(x), y2 = coastY(x + 0.3);
      const tl = Math.hypot(0.3, y2 - y) || 1;
      const nx = -(y2 - y) / tl, ny = 0.3 / tl;
      const len = 2.0 + R() * 2.0 + 0.5 * Math.sin(x * 0.9);
      d += `M${f1(px(x))} ${f1(py(y))}l${f1(nx * len)} ${f1(ny * len)}`;
    }
    g.append(el('path', { d, stroke: '#3f5454', 'stroke-width': 0.45, opacity: 0.5 }));
    // offshore rocks at the headland
    let rd = '';
    for (const [x, y, r] of [[63.2, 16.6, 2.2], [64.4, 17.6, 1.6], [61.8, 18.2, 1.5], [65.8, 19.0, 1.3]]) {
      const cx0 = px(x), cy0 = py(y);
      rd += `M${f1(cx0 - r * 2)} ${f1(cy0 + r * 0.7)}q${f1(r * 0.7)} ${f1(-r * 1.5)} ${f1(r * 1.5)} ${f1(-r * 0.8)}q${f1(r * 0.8)} ${f1(-r * 0.5)} ${f1(r * 1.1)} ${f1(r * 0.5)}`;
    }
    g.append(el('path', { d: rd, fill: 'none', stroke: '#2f3a37', 'stroke-width': 0.85, 'stroke-linecap': 'round' }));
    // jetty at the harbour
    const jx = px(89.5), jy = py(12.2);
    g.append(el('g', { transform: `translate(${f1(jx)},${f1(jy)})` },
      el('path', { d: 'M0 0l2 -13m0 0l-1.6 13', stroke: '#4a4436', 'stroke-width': 0.8 }),
      el('path', { d: 'M-2 -13l7 -2.4', stroke: '#4a4436', 'stroke-width': 1.1 }),
      el('path', { d: 'M-1 -3.6h4M0 -7.4h3', stroke: '#4a4436', 'stroke-width': 0.5 }),
    ));
    // the lighthouse on the headland
    const lx = px(70.7), ly = py(19.6);
    const lh = el('g', { transform: `translate(${f1(lx)},${f1(ly)})` });
    lh.append(el('path', { d: 'M-2.6 0L-1.8 -12.5L1.8 -12.5L2.6 0Z', fill: '#f8f1de', stroke: '#2b2a22', 'stroke-width': 0.8 }));
    lh.append(el('path', { d: 'M-2.0 -4.4L2.0 -4.4M-2.2 -8.2L2.2 -8.2', stroke: '#b3352a', 'stroke-width': 1.5, opacity: 0.92 }));
    lh.append(el('path', { d: 'M-2.6 -12.5L0 -15.6L2.6 -12.5Z', fill: '#2b2a22' }));
    lh.append(el('path', { d: 'M0 -15.8L-10 -18.6M0 -15.8L10 -18.6', stroke: '#b3352a', 'stroke-width': 0.4, opacity: 0.45 }));
    g.append(lh);
    scene.append(g);
  }

  /* a couple of wave marks offshore, drawn as fine gull-wing strokes */
  {
    const R = rng(303);
    const g = el('g', { 'data-l': '9', fill: 'none', stroke: '#4f6f72', 'stroke-linecap': 'round' });
    const spots = [[68, 6.5], [76, 8.5], [85, 9.5], [93, 11.5], [72, 4.5], [81, 5.2], [90, 4.2], [96, 16]];
    for (const [x, y] of spots) {
      const cx0 = px(x), cy0 = py(y), L = 4 + R() * 4;
      g.append(el('path', {
        d: `M${f1(cx0 - L)} ${f1(cy0)}q${f1(L * 0.5)} ${f1(-2.4)} ${f1(L)} 0q${f1(L * 0.5)} ${f1(2.0)} ${f1(L)} 0`,
        'stroke-width': 0.45, opacity: 0.4,
      }));
    }
    scene.append(g);
  }

  /* ---------- vegetation: stippled clumps, reeds, sedge ---------- */
  {
    const R = rng(1234);
    const tG = el('g', { 'data-l': '9' });
    const okGround = (x, y) => {
      const h = ground(x, y);
      if (h < LEVELS[0] - 0.02 || h > 1.2 || y < coastY(x) + 1.6) return false;
      for (const k in RINGS) {
        const L = RINGS[k];
        // stay off the open water of every lake (ring radius ~ 1.08 of its outline)
        const rx = k === 'reservoir' ? 12.6 : k === 'ice' ? 7.0 : k === 'surge' ? 8.0 : 4.0;
        const ry = k === 'reservoir' ? 7.2 : k === 'ice' ? 3.5 : k === 'surge' ? 5.2 : 3.0;
        if (Math.hypot((x - L.cx) / rx, (y - L.cy) / ry) < 1) return false;
      }
      for (const id in STAMP_AT) {
        const [sx, sy] = STAMP_AT[id];
        if (Math.hypot((x - sx) * PANEL.w / 100, (y - sy) * PANEL.h / 100) < 17) return false;
      }
      return true;
    };
    const wetness = (x, y) => {
      const dw = Math.min(
        Math.hypot((x - 40.0) / 11.6, (y - 45.0) / 6.5) - 1,
        Math.hypot((x - 79.6) / 7.2, (y - 55.2) / 4.6) - 1,
        Math.hypot((x - 19.4) / 3.5, (y - 27.6) / 2.5) - 1,
        Math.hypot((x - 44.0) / 6.3, (y - 9.3) / 3.0) - 1,
      );
      return clamp01(1 - dw * 1.6);
    };
    // copses: cluster centres drawn where woodland is likely (wet ground, mid slopes)
    const crowns = [];
    for (let k = 0, made = 0; k < 4000 && made < 86; k++) {
      const x = 2 + R() * 96, y = 2 + R() * 96;
      if (!okGround(x, y)) continue;
      const h = height(x, y);
      const like = 0.10 + 0.70 * wetness(x, y) + 0.45 * clamp01(1 - Math.abs(h - 0.45) * 2.2) + 0.5 * (fbm(x * 0.09 + 7, y * 0.09, 2) - 0.45);
      if (R() > like) continue;
      made++;
      const n = 4 + Math.floor(R() * 11);
      const rad = 0.9 + R() * 1.9;
      for (let i = 0; i < n; i++) {
        const a = R() * Math.PI * 2, rr = Math.sqrt(R()) * rad;
        const cx = x + Math.cos(a) * rr * 1.1, cy = y + Math.sin(a) * rr * 0.9;
        if (!okGround(cx, cy)) continue;
        crowns.push([px(cx), py(cy), 1.25 + R() * 0.75]);
      }
    }
    crowns.sort((p, q) => p[1] - q[1]);
    let dShadow = '', dCrown = '', dLine = '';
    for (const [cx, cy, r] of crowns) {
      dShadow += `M${f1(cx - r + 0.55)} ${f1(cy + 0.7)}a${f1(r)} ${f1(r * 0.9)} 0 1 0 ${f1(2 * r)} 0a${f1(r)} ${f1(r * 0.9)} 0 1 0 ${f1(-2 * r)} 0`;
      dCrown += `M${f1(cx - r)} ${f1(cy)}a${f1(r)} ${f1(r * 0.92)} 0 1 0 ${f1(2 * r)} 0a${f1(r)} ${f1(r * 0.92)} 0 1 0 ${f1(-2 * r)} 0`;
      // a lower-right ink crescent and a hair of trunk
      dLine += `M${f1(cx - r * 0.2)} ${f1(cy + r * 0.92)}a${f1(r)} ${f1(r * 0.92)} 0 0 0 ${f1(r * 1.2)} ${f1(-r * 1.0)}`;
      dLine += `M${f1(cx)} ${f1(cy + r * 0.9)}v${f1(0.9)}`;
    }
    tG.append(el('path', { d: dShadow, fill: '#55603f', opacity: 0.30 }));
    tG.append(el('path', { d: dCrown, fill: '#9aa47c', opacity: 0.92 }));
    tG.append(el('path', { d: dLine, fill: 'none', stroke: '#36402f', 'stroke-width': 0.45, 'stroke-linecap': 'round', opacity: 0.85 }));
    // scrub: a sparse stipple of single dots on the lower ground
    let dDots = '';
    for (let k = 0; k < 2600; k++) {
      const x = 1 + R() * 98, y = 1 + R() * 98;
      if (!okGround(x, y)) continue;
      if (R() > 0.20 + 0.4 * wetness(x, y)) continue;
      const cx = px(x), cy = py(y);
      dDots += `M${f1(cx)} ${f1(cy)}h0.01`;
    }
    tG.append(el('path', { d: dDots, stroke: '#4a5640', 'stroke-width': 0.9, 'stroke-linecap': 'round', opacity: 0.38 }));
    scene.append(tG);

    // reeds: fans of thin strokes at the wet margins
    const reeds = el('g', { 'data-l': '9', stroke: '#4a5c45', 'stroke-width': 0.44, 'stroke-linecap': 'round', fill: 'none', opacity: 0.75 });
    let rp = '';
    const fan = (x, y, n, seed, spread = 6) => {
      const RR = rng(seed);
      for (let i = 0; i < n; i++) {
        const bx = x + (RR() - 0.5) * spread, by = y + (RR() - 0.5) * 2.2;
        const hgt = 2.6 + RR() * 3.2;
        const lean = (RR() - 0.5) * 3.0;
        rp += `M${f1(bx)} ${f1(by)}q${f1(lean * 0.35)} ${f1(-hgt * 0.62)} ${f1(lean)} ${f1(-hgt)}`;
        if (RR() > 0.7) rp += `M${f1(bx + lean * 0.9)} ${f1(by - hgt)}v${f1(1.4)}`;
      }
    };
    // the reservoir's west and north banks
    fan(px(28.6), py(43.0), 14, 8, 7);
    fan(px(30.4), py(48.6), 11, 9, 6);
    fan(px(51.4), py(47.4), 12, 10, 7);
    fan(px(44.0), py(52.4), 9, 11, 8);
    fan(px(34.0), py(39.6), 8, 12, 6);
    // the pond and ditch verges
    fan(px(84.4), py(58.0), 10, 13, 6);
    fan(px(14.4), py(73.2), 8, 14, 6);
    fan(px(23.4), py(75.4), 7, 15, 6);
    fan(px(31.2), py(30.0), 7, 16, 5);
    reeds.append(el('path', { d: rp }));
    scene.append(reeds);
  }

  /* ---------- the road and a few field parcels in the south ---------- */
  const roadG = el('g', { 'data-l': '7' });
  scene.append(roadG);
  {
    // the county road: up from the south, past the roadside ditch, to the neighbour's pond
    const spline = (ctrl, step = 0.08) => {
      const out = [];
      for (let i = 0; i < ctrl.length - 1; i++) {
        const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
        for (let t = 0; t < 1; t += step) {
          const t2 = t * t, t3 = t2 * t;
          const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
          out.push([px(f(p0[0], p1[0], p2[0], p3[0])), py(f(p0[1], p1[1], p2[1], p3[1]))]);
        }
      }
      const e = ctrl[ctrl.length - 1]; out.push([px(e[0]), py(e[1])]);
      return out;
    };
    const rd = pathOf(spline([[9, 101], [11.5, 90], [15.2, 80.5], [16.4, 71], [14.2, 61], [12.8, 50], [13.6, 40], [15.4, 31.6], [16.2, 28.4]]));
    // a footpath from the road, round the reservoir's south shore, up to the villa
    const fp = pathOf(spline([[13.2, 55], [22, 57.5], [32, 55.6], [42, 54.4], [51, 51], [56.6, 44], [60.4, 37.4], [62.6, 34.0]]));
    roadG.append(el('path', { d: fp, fill: 'none', stroke: '#f8f1de', 'stroke-width': 2.2, 'stroke-linecap': 'round', opacity: 0.8 }));
    roadG.append(el('path', { d: fp, fill: 'none', stroke: '#6f5d40', 'stroke-width': 0.6, 'stroke-dasharray': '2.2 1.8', 'stroke-linecap': 'round', opacity: 0.85 }));
    // the villa: a walled compound of small roofs beside its swim
    {
      const vx = MX(STAMP_AT.villa[0]), vy = MY(STAMP_AT.villa[1]);
      const vg = el('g', { transform: `translate(${f1(vx - 26)},${f1(vy + 4)}) rotate(-8)` });
      vg.append(el('rect', { x: -3, y: -3, width: 22, height: 16, fill: 'none', stroke: '#5a4e38', 'stroke-width': 0.45, 'stroke-dasharray': '1.4 1' }));
      for (const [bx, by, bw, bh] of [[0, 0, 8, 4.4], [10, 0, 6, 4.4], [0, 6.4, 5, 3.6], [7, 6.6, 9, 3.4]]) {
        vg.append(el('rect', { x: bx, y: by, width: bw, height: bh, fill: '#3d372b', opacity: 0.85 }));
        vg.append(el('path', { d: `M${bx} ${by + bh * 0.5}h${bw}`, stroke: '#f8f1de', 'stroke-width': 0.3, opacity: 0.7 }));
      }
      roadG.append(vg);
    }
    // Surge pond is private: a fence of short posts round its bank
    {
      const L = RINGS.surge;
      const fence = scaleRing(L.ring, L.cx, L.cy, 1.22).map(([x, y]) => [px(x), py(y)]);
      roadG.append(el('path', { d: smoothClosed(fence), fill: 'none', stroke: '#5a4e38', 'stroke-width': 0.55, 'stroke-dasharray': '0.6 2.6', 'stroke-linecap': 'round', opacity: 0.9 }));
      roadG.append(el('path', { d: smoothClosed(fence), fill: 'none', stroke: '#5a4e38', 'stroke-width': 0.3, opacity: 0.6 }));
    }
    roadG.append(el('path', { d: rd, fill: 'none', stroke: '#f8f1de', 'stroke-width': 4.6, 'stroke-linecap': 'round' }));
    roadG.append(el('path', { d: rd, fill: 'none', stroke: '#8d7752', 'stroke-width': 1.5, 'stroke-linecap': 'round', opacity: 0.9 }));
    roadG.append(el('path', { d: rd, fill: 'none', stroke: '#f8f1de', 'stroke-width': 0.45, 'stroke-dasharray': '3.6 7', opacity: 0.85 }));

    /* field parcels: a patchwork of strips, each faintly tinted and furrowed at its own
       angle, the way a survey sheet shows worked ground on the plain */
    const fg = el('g', { opacity: 0.8 });
    const rnd = ((seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646)(9157);
    const TONES = ['#d9cf9e', '#cfc48c', '#e2d8ad', '#c9c590', '#ddd2a2'];
    let edge = '', furrow = '';
    const fills = new Map();
    for (const [x, y, w, hgt, n, tilt] of [[6.5, 87.5, 13, 7.5, 3, -2], [23.5, 90.5, 10, 6.5, 3, 1], [36, 86, 9, 6, 2, -1], [48.5, 89.5, 11.5, 6.5, 3, 2], [62.5, 87, 9, 5.5, 2, -3], [73.5, 89.5, 9.5, 5.5, 3, 1]]) {
      const X = px(x), Y = py(y), W = (w / 100) * PANEL.w, H = (hgt / 100) * PANEL.h;
      const sk = tilt * 0.5;                     // a slight skew, so no parcel is a true rectangle
      let x0 = 0;
      for (let k = 0; k < n; k++) {
        const ww = k === n - 1 ? W - x0 : W * (0.26 + rnd() * 0.22);
        const P = [[X + x0, Y + sk * x0 / W], [X + x0 + ww, Y + sk * (x0 + ww) / W], [X + x0 + ww + 1.2, Y + H + sk * (x0 + ww) / W], [X + x0 + 1.2, Y + H + sk * x0 / W]]
          .map(([u, v]) => [u + (rnd() - 0.5) * 0.7, v + (rnd() - 0.5) * 0.7]);
        const d = 'M' + P.map(([u, v]) => `${f1(u)} ${f1(v)}`).join('L') + 'Z';
        const tone = TONES[Math.floor(rnd() * TONES.length)];
        fills.set(tone, (fills.get(tone) || '') + d);
        edge += d;
        // furrows: parallel hairlines, alternately along and across the strip
        const along = (k + Math.round(x)) % 2 === 0, gap = 1.9 + rnd() * 0.9;
        if (along) for (let t = gap; t < ww - 0.6; t += gap) furrow += `M${f1(X + x0 + t)} ${f1(Y + 1 + sk * (x0 + t) / W)}l1 ${f1(H - 2)}`;
        else for (let t = gap; t < H - 0.6; t += gap) furrow += `M${f1(X + x0 + 0.8 + t / H)} ${f1(Y + t + sk * x0 / W)}l${f1(ww - 1.4)} ${f1(sk * ww / W)}`;
        x0 += ww;
      }
      // a hedge of tiny dots along the parcel's north side
      for (let t = 0; t < W; t += 2.3) furrow += `M${f1(X + t)} ${f1(Y - 1.3 + sk * t / W)}h0.01`;
    }
    for (const [tone, d] of fills) fg.append(el('path', { d, fill: tone, opacity: 0.5 }));
    fg.append(el('path', { d: furrow, fill: 'none', stroke: '#8f8660', 'stroke-width': 0.3, 'stroke-linecap': 'round', opacity: 0.55 }));
    fg.append(el('path', { d: edge, fill: 'none', stroke: '#7d7352', 'stroke-width': 0.45, 'stroke-linejoin': 'round', opacity: 0.75 }));
    roadG.append(fg);
  }

  /* depth order: bands under shade under contours under water under cover */
  {
    const kids = [...scene.children];
    kids.sort((a, b) => (+a.getAttribute('data-l') || 0) - (+b.getAttribute('data-l') || 0));
    kids.forEach((k) => scene.append(k));
    /* two drifting colour plates, as on an old two-pass print: a vermilion ghost of the
       contours and a teal ghost of the sea, each off register by a pixel or so */
    scene.append(el('use', { href: '#mp-contourplate', x: 1.3, y: -1.0, filter: 'url(#mp-plate-red)', opacity: 0.07, 'pointer-events': 'none' }));
    scene.append(el('use', { href: '#mp-seaplate', x: -1.5, y: 1.1, filter: 'url(#mp-plate-teal)', opacity: 0.06, 'pointer-events': 'none' }));
  }

  /* ---------- the surrounding print: neat line, cartouche, key, rose, scale ---------- */
  const furn = el('g', { class: 'mp-furn' });
  root.append(furn);

  /* neat line: double rule with corner ticks */
  furn.append(el('rect', { x: MARGIN.x0, y: MARGIN.y0, width: MARGIN.x1 - MARGIN.x0, height: MARGIN.y1 - MARGIN.y0, fill: 'none', stroke: INK, 'stroke-width': 1.0 }));
  furn.append(el('rect', { x: MARGIN.x0 + 3.5, y: MARGIN.y0 + 3.5, width: MARGIN.x1 - MARGIN.x0 - 7, height: MARGIN.y1 - MARGIN.y0 - 7, fill: 'none', stroke: INK, 'stroke-width': 0.35, opacity: 0.5 }));
  {
    let d = '';
    const c = 14, o = 3.5;
    for (const [x, y, sx, sy] of [[MARGIN.x0, MARGIN.y0, 1, 1], [MARGIN.x1, MARGIN.y0, -1, 1], [MARGIN.x0, MARGIN.y1, 1, -1], [MARGIN.x1, MARGIN.y1, -1, -1]]) {
      const X = x + sx * o, Y = y + sy * o;
      d += `M${f1(X + sx * 5)} ${f1(Y)}H${f1(X)}V${f1(Y + sy * 5)}`;
      d += `M${f1(X + sx * c)} ${f1(Y + sy * 4.5)}h${f1(-4.5)}v${f1(-4.5)}`;
    }
    furn.append(el('path', { d, fill: 'none', stroke: INK, 'stroke-width': 1.0 }));
  }

  /* the map panel's own hairline, so the terrain sits in a ruled window */
  furn.append(el('rect', { x: PANEL.x - 0.5, y: PANEL.y - 0.5, width: PANEL.w + 1, height: PANEL.h + 1, fill: 'none', stroke: INK, 'stroke-width': 0.7, opacity: 0.75 }));
  {
    let d = '';
    for (let i = 1; i < 10; i++) {
      const x = PANEL.x + (i / 10) * PANEL.w;
      d += `M${f1(x)} ${PANEL.y}v${i % 5 === 0 ? -7 : -4}`;
      d += `M${f1(x)} ${PANEL.y + PANEL.h}v${i % 5 === 0 ? 7 : 4}`;
    }
    for (let j = 1; j < 10; j++) {
      const y = PANEL.y + (j / 10) * PANEL.h;
      d += `M${PANEL.x} ${f1(y)}h${j % 5 === 0 ? -7 : -4}`;
      d += `M${PANEL.x + PANEL.w} ${f1(y)}h${j % 5 === 0 ? 7 : 4}`;
    }
    furn.append(el('path', { d, stroke: INK, 'stroke-width': 0.45, opacity: 0.45 }));
  }

  /* title cartouche, top margin left: brush title, letterspaced subtitle, a seal */
  {
    const g = el('g', { transform: `translate(${PANEL.x + 2},50)` });
    const tw = el('g', { class: 'mp-titlewipe' });
    g.append(tw);
    if (zh) {
      tw.append(el('text', { x: 0, y: 0, class: 'brush', 'font-size': 27, fill: INK, 'letter-spacing': 7 }, T('钓点图')));
      tw.append(el('text', { x: 1, y: 15, class: 'latin', 'font-size': 7.6, fill: INK2, 'letter-spacing': 3.2 }, T('CHART OF THE SWIMS · FIDA ANGLING · SHEET VII')));
    } else {
      tw.append(el('text', { x: 0, y: -1, 'font-size': 21, fill: INK, 'letter-spacing': 2.4, 'font-style': 'italic' }, T('Chart of the Swims')));
      tw.append(el('text', { x: 1, y: 15, class: 'latin', 'font-size': 7.6, fill: INK2, 'letter-spacing': 3.2 }, T('钓点图 · FIDA ANGLING · SHEET VII')));
    }
    furn.append(g);
    const sealX = PANEL.x + 2 + (zh ? 106 : 266), sealY = 27;
    const seal = el('g', { transform: `translate(${sealX},${sealY}) rotate(-3)` });
    seal.append(el('rect', { x: 0, y: 0, width: 21, height: 21, rx: 1.4, fill: SEAL, opacity: 0.88 }));
    seal.append(el('rect', { x: 1.6, y: 1.6, width: 17.8, height: 17.8, rx: 0.8, fill: 'none', stroke: '#f8efdd', 'stroke-width': 0.45, opacity: 0.8 }));
    seal.append(el('text', { x: 10.5, y: 14.2, 'text-anchor': 'middle', 'font-size': 9, fill: '#f8efdd', class: 'latin' }, T('Fida')));
    furn.append(seal);
    // the region, set wide on the right of the top margin, before the rose
    furn.append(el('text', { x: 860, y: 57, 'text-anchor': 'end', class: 'latin', 'font-size': 8, fill: INK3, 'letter-spacing': 4.2 },
      T(zh ? '青 溪 流 域  ·  QINGXI CATCHMENT' : 'QINGXI CATCHMENT  ·  青 溪 流 域')));
  }

  /* compass rose, top right margin: graduated ring, eight-point star, N */
  {
    const cx = 916, cy = 45, r = 19;
    const g = el('g', { transform: `translate(${cx},${cy})` });
    g.append(el('circle', { r, fill: 'none', stroke: INK, 'stroke-width': 0.55, opacity: 0.7 }));
    g.append(el('circle', { r: r - 4.4, fill: 'none', stroke: INK, 'stroke-width': 0.3, opacity: 0.45 }));
    let ticks = '';
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const r1 = i % 9 === 0 ? r - 4.4 : i % 3 === 0 ? r - 2.6 : r - 1.5;
      ticks += `M${f1(Math.sin(a) * r)} ${f1(-Math.cos(a) * r)}L${f1(Math.sin(a) * r1)} ${f1(-Math.cos(a) * r1)}`;
    }
    g.append(el('path', { d: ticks, stroke: INK, 'stroke-width': 0.35, opacity: 0.65 }));
    const pt = (a, rr) => [Math.sin(a) * rr, -Math.cos(a) * rr];
    let dark = '', light = '';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const L = i % 2 === 0 ? r - 3 : (r - 3) * 0.52;
      const w = i % 2 === 0 ? 3.0 : 2.2;
      const [x1, y1] = pt(a, L);
      const [x2, y2] = pt(a + Math.PI / 2, w);
      const [x3, y3] = pt(a - Math.PI / 2, w);
      // each point: a lit half and a shaded half, light from the north-west
      dark += `M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}L0 0Z`;
      light += `M${f1(x1)} ${f1(y1)}L${f1(x3)} ${f1(y3)}L0 0Z`;
    }
    g.append(el('path', { d: light, fill: '#f8f1de', stroke: INK, 'stroke-width': 0.35, 'stroke-linejoin': 'round' }));
    g.append(el('path', { d: dark, fill: INK, opacity: 0.82 }));
    // the north point in vermilion
    const [nx1, ny1] = pt(0, r - 3), [nx2, ny2] = pt(Math.PI / 2, 3.0);
    g.append(el('path', { d: `M${f1(nx1)} ${f1(ny1)}L${f1(nx2)} ${f1(ny2)}L0 0Z`, fill: SEAL, opacity: 0.9 }));
    g.append(el('circle', { r: 1.6, fill: '#f8f1de', stroke: INK, 'stroke-width': 0.5 }));
    furn.append(g);
    furn.append(el('text', { x: cx, y: cy - r - 3.5, 'text-anchor': 'middle', 'font-size': 8, fill: INK, class: 'latin', 'letter-spacing': 0.5 }, T(zh ? '北 N' : 'N')));
  }

  /* bottom margin, one row: key on the left, imprint in the middle, scale on the right */
  {
    const rowY = PANEL.y + PANEL.h + 28;
    const g = el('g', { transform: `translate(${PANEL.x + 2},${rowY})` });
    g.append(el('text', { x: 0, y: 0.5, 'font-size': 7.4, fill: INK2, 'letter-spacing': 2.6, class: 'latin' }, T(zh ? '图例' : 'KEY')));
    const items = [
      ['swim', zh ? '可钓钓点' : 'Open swim'],
      ['locked', zh ? '未解锁' : 'Locked'],
      ['road', zh ? '道路' : 'Road'],
      ['stream', zh ? '溪流' : 'Stream'],
      ['contour', zh ? '等高线 20 米' : 'Contour 20 m'],
    ];
    let x = zh ? 34 : 32;
    for (const [kind, label] of items) {
      const s2 = el('g', { transform: `translate(${x},0)` });
      if (kind === 'swim' || kind === 'locked') {
        const on = kind === 'swim';
        s2.append(el('circle', { cx: 5, cy: -2.6, r: 4.8, fill: '#f8f1de', stroke: on ? '#37342a' : '#8f8b7d', 'stroke-width': 0.55 }));
        s2.append(el('circle', { cx: 5, cy: -2.6, r: 3.7, fill: 'none', stroke: on ? BRASS : '#a9a494', 'stroke-width': 0.5, 'stroke-dasharray': on ? '0' : '0.9 1' }));
        s2.append(el('circle', { cx: 5, cy: -2.6, r: on ? 1.5 : 1.2, fill: on ? SEAL : '#8d897c' }));
      } else if (kind === 'road') {
        s2.append(el('path', { d: 'M0 -2.6H14', stroke: '#8d7752', 'stroke-width': 1.4 }));
        s2.append(el('path', { d: 'M0 -2.6H14', stroke: '#f8f1de', 'stroke-width': 0.4, 'stroke-dasharray': '2.6 3' }));
      } else if (kind === 'stream') {
        s2.append(el('path', { d: 'M0 -2.6q3.5 -2 7 0t7 0', fill: 'none', stroke: '#69989c', 'stroke-width': 1.6 }));
      } else {
        s2.append(el('path', { d: 'M0 -1.2q7 -4 14 -1.6', fill: 'none', stroke: '#7a7052', 'stroke-width': 0.5 }));
        s2.append(el('path', { d: 'M0 1.4q7 -4 14 -1.6', fill: 'none', stroke: '#5f563f', 'stroke-width': 0.85, opacity: 0.8 }));
      }
      s2.append(el('text', { x: 19, y: 0.4, 'font-size': 8.6, fill: INK2, 'letter-spacing': 0.4 }, T(label)));
      g.append(s2);
      x += 19 + textWidth(label, 8.6, 0.4) + 18;
    }
    furn.append(g);

    // imprint
    furn.append(el('text', { x: PANEL.x + PANEL.w - 186, y: rowY + 0.5, 'text-anchor': 'end', class: 'latin', 'font-size': 6.8, fill: INK3, 'letter-spacing': zh ? 2.2 : 1.6 },
      T(zh ? '比例 1:25 000 · 等高距 20 米 · 墨绘 · 一九四七年测' : 'SCALE 1:25 000 · CONTOURS AT 20 M · SURVEYED 1947')));

    // scale bar, alternating ink and paper, with metres
    const sg = el('g', { transform: `translate(${PANEL.x + PANEL.w - 150},${rowY - 5})` });
    const seg = 24;
    for (let i = 0; i < 5; i++) sg.append(el('rect', { x: i * seg / (i === 0 ? 1 : 1), y: 0, width: seg, height: 3.4, fill: i % 2 ? '#f8f1de' : INK, stroke: INK, 'stroke-width': 0.4 }));
    for (let i = 0; i < 4; i++) sg.append(el('rect', { x: -seg + i * seg / 4, y: 0, width: seg / 4, height: 3.4, fill: i % 2 ? '#f8f1de' : INK, stroke: INK, 'stroke-width': 0.35 }));
    [[-seg, '500'], [0, '0'], [seg, '500'], [seg * 2, '1000'], [seg * 3, '1500'], [seg * 4, '2000']].forEach(([xx, n]) =>
      sg.append(el('text', { x: xx, y: 11.5, 'text-anchor': 'middle', 'font-size': 6.2, fill: INK2, class: 'latin' }, T(n))));
    sg.append(el('text', { x: seg * 5 + 6, y: 4, 'font-size': 6.4, fill: INK2, class: 'latin', 'letter-spacing': 1 }, T(zh ? '米' : 'm')));
    furn.append(sg);
  }

  let notesG = null;

  /* ---------- pins ---------- */
  const pinsG = el('g', { class: 'mp-pins' });
  root.append(pinsG);
  const pinEls = new Map();

  /* Place every label before drawing: try the eight slots around each stamp, keep the
     one that collides least with the panel edge, other stamps and labels already set. */
  const placed = [];
  const dots = SPOTS.map((sp) => {
    const [mx, my] = STAMP_AT[sp.id] || sp.map;
    return { id: sp.id, sp, ax: MX(mx), ay: MY(my) };
  });
  for (const d of dots) placed.push({ x: d.ax - 12, y: d.ay - 12, w: 24, h: 24 });
  const labelBoxOf = new Map();
  for (const d of dots) {
    const main = zh ? d.sp.zh : d.sp.en;
    const sub = zh ? d.sp.en.toUpperCase() : d.sp.zh;
    const w = Math.max(textWidth(main, 15, 0.7), textWidth(sub, zh ? 7.4 : 8.2, zh ? 1.7 : 1.3));
    const h = 20;
    let best = null, bestCost = Infinity;
    for (const [lx, ly, anchor] of labelSlots(d.ax, d.ay, 24)) {
      const x = anchor === 'start' ? lx : lx - w;
      const box = { x, y: ly - 11, w, h };
      let cost = 0;
      // keep inside the panel, with a small margin
      const pad = 12;
      cost += Math.max(0, PANEL.x + pad - box.x) * 6;
      cost += Math.max(0, box.x + box.w - (PANEL.x + PANEL.w - pad)) * 6;
      cost += Math.max(0, PANEL.y + pad - box.y) * 6;
      cost += Math.max(0, box.y + box.h - (PANEL.y + PANEL.h - pad)) * 6;
      for (const p of placed) cost += rectOverlap(box, p) * 1.0;
      if (cost < bestCost) { bestCost = cost; best = { lx, ly, anchor, box }; }
    }
    placed.push(best.box);
    labelBoxOf.set(d.id, best);
  }

  /* ---------- names, heights and soundings, kept clear of the swims and their labels ---------- */
  {
    const notes = el('g', { class: 'mp-notes', 'clip-path': 'url(#mp-clip)' });
    notesG = notes;
    root.insertBefore(notes, pinsG);
    const free = (box) => !placed.some((p) => rectOverlap(box, p) > 0) &&
      box.x > PANEL.x + 4 && box.x + box.w < PANEL.x + PANEL.w - 4 && box.y > PANEL.y + 4 && box.y + box.h < PANEL.y + PANEL.h - 4;

    // spot heights: the true summits of the heightfield, as a dot and an italic figure
    const peaks = [];
    for (let y = 2; y < 98; y += 1.5) for (let x = 2; x < 98; x += 1.5) {
      const h = TR.hAt(x, y);
      if (h < 0.55 || y < coastY(x) + 2) continue;
      let top = true;
      for (let a = 0; a < 12 && top; a++) {
        const an = a / 12 * Math.PI * 2;
        for (const r of [1.5, 3, 5]) if (TR.hAt(x + Math.cos(an) * r, y + Math.sin(an) * r) > h) { top = false; break; }
      }
      if (top) peaks.push([x, y, h]);
    }
    peaks.sort((a, b) => b[2] - a[2]);
    const keep = [];
    for (const pk of peaks) if (keep.every((q) => Math.hypot(q[0] - pk[0], q[1] - pk[1]) > 13)) keep.push(pk);
    for (const [x, y, h] of keep.slice(0, 7)) {
      const X = px(x), Y = py(y);
      const metres = String(Math.round(h * 560 + 40));
      const box = { x: X - 3, y: Y - 9, w: 6 + textWidth(metres, 6.4) + 3, h: 12 };
      if (!free(box)) continue;
      placed.push(box);
      notes.append(el('path', { d: `M${f1(X)} ${f1(Y - 2.6)}l2.3 3.9h-4.6Z`, fill: INK, opacity: 0.8 }));
      notes.append(el('text', { x: f1(X + 3.6), y: f1(Y - 1.6), 'font-size': 6.4, 'font-style': 'italic', fill: INK2, 'letter-spacing': 0.2,
        stroke: '#f3ead4', 'stroke-width': 1.6, 'paint-order': 'stroke' }, T(metres)));
    }

    // isobaths: dashed depth lines that follow the shore
    const isoG = el('g', { fill: 'none', stroke: '#476a6e', 'stroke-width': 0.45, 'stroke-dasharray': '3.2 2', opacity: 0.45 });
    for (const off of [9, 22, 40]) {
      const pts = coastLine.map((p, i) => [p[0] + seamNorm[i][0] * off, p[1] + seamNorm[i][1] * off]);
      isoG.append(el('path', { d: pathOf(thin(pts, 0.3)) }));
    }
    notes.append(isoG);

    // soundings in fathoms, sparse, deepening offshore
    const R = rng(909);
    for (let k = 0, made = 0; k < 400 && made < 18; k++) {
      const x = 58 + R() * 41, y = 1 + R() * 26;
      const cy = coastY(x);
      if (y > cy - 2.5) continue;
      const depth = Math.round(2 + (cy - y) * 0.9 + R() * 2);
      const X = px(x), Y = py(y), t = String(depth);
      const box = { x: X - 4, y: Y - 7, w: textWidth(t, 6.2) + 8, h: 10 };
      if (!free(box) || placed.some((p) => Math.hypot(p.x - X, p.y - Y) < 4)) continue;
      placed.push(box);
      made++;
      notes.append(el('text', { x: f1(X), y: f1(Y), 'text-anchor': 'middle', 'font-size': 6.2, 'font-style': 'italic', fill: '#2e4c50', opacity: 0.72 }, T(t)));
    }

    // area names, set along the land like an engraver would
    const arc = (id, pts) => {
      const p = el('path', { id, d: pathOf(pts.map(([x, y]) => [px(x), py(y)])), fill: 'none' });
      defs2.append(p);
      return id;
    };
    const areaName = (id, pts, text, size, fill, spacing, italic = true) => {
      arc(id, pts);
      const t = el('text', { 'font-size': size, fill, 'letter-spacing': spacing, 'word-spacing': spacing * 1.5, 'font-style': italic ? 'italic' : 'normal',
        stroke: '#f3ead4', 'stroke-width': 1.8, 'paint-order': 'stroke', opacity: 0.8 });
      const tp = el('textPath', { href: `#${id}`, startOffset: '50%', 'text-anchor': 'middle' }, T(text));
      t.append(tp);
      notes.append(t);
    };
    // engraved names are spaced out, but by letter-spacing only: typed spaces on top of it
    // pulled the characters of one name so far apart they read as separate words
    areaName('mp-n-ridge', [[3, 13], [9, 9.4], [16, 7.6]], zh ? '老鹰岭' : 'LAOYING RIDGE', zh ? 10 : 8, '#4b4535', zh ? 4 : 1.8);
    areaName('mp-n-hills', [[84, 85], [90, 80], [97, 76]], zh ? '鹿角山' : 'LUJIAO HILLS', zh ? 10 : 8, '#4b4535', zh ? 4 : 1.8);
    areaName('mp-n-sea', [[68, 3.6], [78, 3.0], [88, 3.6]], zh ? '东海' : 'THE EAST SEA', zh ? 12 : 8.4, '#2f5257', zh ? 9 : 3);
    areaName('mp-n-plain', [[28, 88.5], [38, 87.6], [48, 88.2]], zh ? '青溪平原' : 'QINGXI PLAIN', zh ? 9 : 7.4, '#6a5f45', zh ? 4.5 : 2, false);
  }

  /* a stamp: rings, seal centre, and a hairline leader to a two-line label. */
  function buildPin(sp) {
    const [mx, my] = STAMP_AT[sp.id] || sp.map;
    const ax = MX(mx), ay = MY(my);
    const open = spotOpen(sp);
    const slot = labelBoxOf.get(sp.id) || { lx: ax + 28, ly: ay, anchor: 'start' };
    const lx = slot.lx, ly = slot.ly;
    const g = el('g', {
      class: 'pin' + (open ? '' : ' locked'), 'data-id': sp.id, tabindex: '0',
      role: 'button', 'aria-label': zh ? sp.zh : sp.en,
    });

    /* a 36 px hit disc, comfortably over the 30 px target */
    g.append(el('circle', { class: 'mp-hit', cx: ax, cy: ay, r: 18 }));

    /* leader line, stops short of both ends */
    const dx = lx - ax, dy = ly - ay, dl = Math.hypot(dx, dy) || 1;
    const ux = dx / dl, uy = dy / dl;
    const x1 = ax + ux * 12.5, y1 = ay + uy * 12.5;
    const x2 = lx - ux * 5, y2 = ly - uy * 5;
    const lead = el('path', {
      d: `M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}`,
      stroke: open ? '#6a6350' : '#a5a08f', 'stroke-width': 0.55, fill: 'none',
    });
    if (dl > 34) {
      g.append(lead);
      g.append(el('circle', { cx: f1(x2), cy: f1(y2), r: 0.95, fill: open ? '#6a6350' : '#a5a08f' }));
    }

    /* the stamp proper */
    const stamp = el('g', { transform: `translate(${f1(ax)},${f1(ay)})` });
    const inner = el('g', { class: 'mp-stamp' });
    stamp.append(inner);
    inner.append(el('circle', { class: 'mp-outer', r: 16.5, fill: 'none', stroke: '#3c382d', 'stroke-width': 0.5 }));
    inner.append(el('circle', { class: 'mp-halo', r: 15, fill: 'none', stroke: BRASS, 'stroke-width': 4.5, filter: 'url(#mp-soft2)' }));
    inner.append(el('circle', { class: 'mp-shine', r: 12, fill: 'none', stroke: BRASS, 'stroke-width': 0.8 }));
    inner.append(el('circle', { r: 11.4, fill: '#f8f1de', stroke: open ? '#37342a' : '#8f8b7d', 'stroke-width': 0.7 }));
    inner.append(el('circle', {
      class: 'mp-ring2', r: 9.2, fill: 'none',
      stroke: open ? BRASS : '#a9a494', 'stroke-width': open ? 0.8 : 0.55,
      'stroke-dasharray': open ? '0' : '1.3 1.4',
    }));
    inner.append(el('circle', { class: 'mp-dot', r: open ? 3.2 : 2.6, fill: open ? SEAL : '#8d897c' }));
    if (!open) {
      inner.append(el('path', {
        d: 'M-1.2 4.9h2.4v2h-2.4zM-0.4 4.9V3a1.4 1.4 0 0 1 2.8 0v1.9',
        fill: 'none', stroke: '#8a8577', 'stroke-width': 0.5, transform: 'translate(0,-0.4)',
      }));
    }
    g.append(stamp);

    /* label: name in serif with a paper casing, romanised line beneath */
    const lab = el('g', { class: 'mp-lab', transform: `translate(${f1(lx)},${f1(ly)})` });
    const main = zh ? sp.zh : sp.en;
    const sub = zh ? sp.en : sp.zh;
    lab.append(el('text', {
      x: 0, y: 0, class: 'mp-name', 'text-anchor': slot.anchor, 'font-size': 15, fill: open ? '#25241c' : '#5f5a4d',
      'letter-spacing': 0.7, stroke: '#f9f2e0', 'stroke-width': 3.6, 'paint-order': 'stroke', 'stroke-linejoin': 'round',
    }, T(main)));
    lab.append(el('text', {
      x: 0.4, y: 12.4, class: 'mp-sub latin', 'text-anchor': slot.anchor, 'font-size': zh ? 7.4 : 8.2, fill: open ? '#5b5443' : '#77715f',
      'letter-spacing': zh ? 1.7 : 1.3, stroke: 'rgba(249,242,224,0.82)', 'stroke-width': 1.7, 'paint-order': 'stroke', 'stroke-linejoin': 'round',
    }, T(zh ? sub.toUpperCase() : sub)));
    g.append(lab);

    g.addEventListener('click', (e) => { e.stopPropagation(); ping(stamp); if (onPick) onPick(sp.id); });
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (onPick) onPick(sp.id); }
    });
    return { g, sp, stamp, open: !!open, ax, ay };
  }

  for (const sp of SPOTS) {
    const p = buildPin(sp);
    pinsG.append(p.g);
    pinEls.set(sp.id, p);
  }

  /* ---------- paper overlays ---------- */
  /* paper: fibres and mottling baked once into a bitmap (live turbulence filters would
     repaint on every animated frame), then the vignette */
  const paperTex = el('image', { class: 'mp-papertex', x: 0, y: 0, width: 1000, height: 680, preserveAspectRatio: 'none', 'pointer-events': 'none', opacity: 0 });
  root.append(paperTex);
  paperTexture().then((url) => { if (url) { paperTex.setAttribute('href', url); paperTex.setAttribute('opacity', '1'); } });
  root.append(el('rect', { x: 0, y: 0, width: 1000, height: 680, fill: 'url(#mp-vign)', 'pointer-events': 'none' }));

  /* every id gets this instance's suffix, so two charts in one document never share
     a clip, filter or gradient */
  /* ---------- motion: live water, weather, the intro, parallax, departure ---------- */
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mdefs = el('defs');
  root.insertBefore(mdefs, root.firstChild);
  mdefs.innerHTML = `
    <radialGradient id="mp-cloud"><stop offset="0" stop-color="#26301f" stop-opacity=".06"/><stop offset=".6" stop-color="#26301f" stop-opacity=".025"/><stop offset="1" stop-color="#26301f" stop-opacity="0"/></radialGradient>
    <radialGradient id="mp-glint"><stop offset="0" stop-color="#fffbe9" stop-opacity=".34"/><stop offset=".5" stop-color="#fffbe9" stop-opacity=".1"/><stop offset="1" stop-color="#fffbe9" stop-opacity="0"/></radialGradient>
    <radialGradient id="mp-blob"><stop offset="0" stop-color="#fff"/><stop offset=".72" stop-color="#fff" stop-opacity=".96"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`;

  // live layer: shimmer and flow lifted out of the static plate
  const liveG = el('g', { class: 'mp-live', fill: 'none', 'pointer-events': 'none' });
  lpClip.append(liveG);
  for (const n of [...scene.querySelectorAll('.mp-rip, .mp-flow, .mp-flow-spec')]) liveG.append(n);

  // a slow glint of light on the sea, clipped to the water
  const seaClip = el('clipPath', { id: 'mp-seaclip' });
  seaClip.append(el('path', { d: seaG.firstElementChild.getAttribute('d') }));
  mdefs.append(seaClip);
  const glintG = el('g', { 'clip-path': 'url(#mp-seaclip)', 'pointer-events': 'none' });
  const glint = el('ellipse', { cx: 0, cy: 0, rx: 150, ry: 26, fill: 'url(#mp-glint)', transform: 'rotate(18)' });
  const glintMove = el('g');
  glintMove.append(glint);
  glintG.append(glintMove);
  lpClip.append(glintG);

  // ridge mist wisps hugging the NW peaks (宣纸留白), kept off the live water layer
  {
    const mistG = el('g', { class: 'mp-ridge-mists', 'pointer-events': 'none' });
    lpClip.append(mistG);
    const ridgePuffs = [[12, 11, 46, 16], [20, 16, 38, 13], [8, 22, 32, 12], [28, 10, 30, 11]];
    for (const [mx, my, rx, ry] of ridgePuffs) {
      mistG.append(el('ellipse', {
        class: 'mp-ridge-mist',
        cx: f1(MX(mx)), cy: f1(MY(my)), rx, ry,
        fill: 'url(#mp-glint)', opacity: 0.22
      }));
    }
  }

  // cloud shadows: soft gradient puffs, no filters, drifting east on the wind
  const cloudG = el('g', { class: 'mp-clouds', 'pointer-events': 'none' });
  lpClip.append(cloudG);
  const clouds = [];
  {
    const R = rng(515);
    for (let i = 0; i < 6; i++) {
      const g = el('g');
      const w = 150 + R() * 160;
      for (let k = 0; k < 4; k++) {
        g.append(el('ellipse', { cx: f1((R() - 0.5) * w * 0.9), cy: f1((R() - 0.5) * w * 0.22), rx: f1(w * (0.35 + R() * 0.3)), ry: f1(w * (0.16 + R() * 0.12)), fill: 'url(#mp-cloud)' }));
      }
      cloudG.append(g);
      clouds.push({ g, x: PANEL.x - 120 + R() * (PANEL.w + 240), y: PANEL.y + 40 + R() * (PANEL.h - 80), v: 4 + R() * 5 });
    }
  }

  // ink-bleed reveal: soft blobs blooming in a mask over the land
  const reveal = el('mask', { id: 'mp-reveal', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 1000, height: 680 });
  reveal.append(el('rect', { x: 0, y: 0, width: 1000, height: 680, fill: '#000' }));
  mdefs.append(reveal);
  const blobs = [];
  {
    const R = rng(77);
    const seeds = [[40, 45, 0.00, 0.95, 260], [26, 18, 0.18, 0.9, 220], [64, 32, 0.28, 0.9, 230], [80, 58, 0.36, 0.9, 260],
      [18, 72, 0.40, 0.85, 240], [86, 12, 0.46, 0.8, 230], [52, 82, 0.52, 0.8, 250], [8, 30, 0.58, 0.8, 200], [50, 50, 0.70, 0.75, 700]];
    for (const [mx, my, t0, dur, rmax] of seeds) {
      const c = el('circle', { cx: f1(MX(mx + (R() - 0.5) * 3)), cy: f1(MY(my + (R() - 0.5) * 3)), r: 0, fill: 'url(#mp-blob)' });
      reveal.append(c);
      blobs.push({ c, t0, dur, rmax });
    }
  }

  // stamp click: a ring spreading like a cast landing
  function ping(stampOuter) {
    if (reduce) return;
    const c = el('circle', { class: 'mp-ping', r: 11 });
    stampOuter.append(c);
    setTimeout(() => c.remove(), 950);
  }

  // stagger for the pins: nearest the reservoir first, rippling outward
  {
    const cx = MX(40), cy = MY(45);
    const order = [...pinEls.values()].sort((a, b) => Math.hypot(a.ax - cx, a.ay - cy) - Math.hypot(b.ax - cx, b.ay - cy));
    order.forEach((p, i) => p.g.style.setProperty('--d', `${(i * 0.085).toFixed(3)}s`));
  }

  // the departure veil
  const veil = el('rect', { x: PANEL.x, y: PANEL.y, width: PANEL.w, height: PANEL.h, fill: '#101716', opacity: 0, 'pointer-events': 'none' });
  root.append(veil);

  const suffixIds = (rootNode) => {
    for (const n of rootNode.querySelectorAll('*')) {
      for (const at of [...n.attributes]) {
        if (at.name === 'id' && at.value.startsWith('mp-') && !at.value.endsWith(`-${uid}`)) n.setAttribute('id', `${at.value}-${uid}`);
        else if (at.name === 'href' && at.value.startsWith('#mp-') && !at.value.endsWith(`-${uid}`)) n.setAttribute('href', `${at.value}-${uid}`);
        else if (at.value.includes('url(#mp-') && !at.value.includes(`-${uid})`)) n.setAttribute(at.name, at.value.replace(/url\(#(mp-[\w-]+)\)/g, `url(#$1-${uid})`));
      }
    }
  };
  suffixIds(svg);

  /* ---------- the timeline ---------- */
  const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
  const easeIO = (t) => { t = Math.min(1, Math.max(0, t)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const FX = MX(40), FY = MY(45);              // the camera's focus: the reservoir
  const cam = { s: 1, fx: FX, fy: FY };       // intro push / departure dive
  const par = { x: 0, y: 0, tx: 0, ty: 0 };   // pointer parallax
  let playing = intro && !reduce, tStart = 0, started = false, alive = true, lastT = 0, plateOn = false, waits = 0;
  const maskAttr = `url(#mp-reveal-${uid})`;
  if (playing) { root.classList.add('mp-intro'); lpClip.setAttribute('mask', maskAttr); cam.s = 1.13; }

  // swap the vector terrain for its baked plate when one is ready
  function usePlate(url) {
    if (!url || plateOn || !alive) return;
    plateOn = true;
    for (const n of [...scene.children]) n.style.display = 'none';
    scene.append(el('image', { href: url, x: PANEL.x, y: PANEL.y, width: PANEL.w, height: PANEL.h, preserveAspectRatio: 'none' }));
  }
  function requestPlate() {
    const r = svg.getBoundingClientRect();
    const scale = plateScale(Math.max(1, r.width / 1000) * (window.devicePixelRatio || 1));
    bakePlate(svg, scene, scale).then(usePlate);
  }

  const setT = (node, tx, ty, s, fx, fy) => node.setAttribute('transform',
    s === 1 ? `translate(${tx.toFixed(2)},${ty.toFixed(2)})` : `translate(${(tx + fx * (1 - s)).toFixed(2)},${(ty + fy * (1 - s)).toFixed(2)}) scale(${s.toFixed(4)})`);

  function frame(now) {
    if (!alive) return;
    if (!svg.isConnected) {
      // the screen was closed, or the chart was never shown: stop for good
      if (started || ++waits > 600) { alive = false; return; }
      requestAnimationFrame(frame); return;
    }
    if (!started) { started = true; tStart = now; lastT = now; requestPlate(); }
    // window.__mpClock (seconds) freezes the timeline for frame-by-frame capture in tests
    const t = typeof window.__mpClock === 'number' ? window.__mpClock : (now - tStart) / 1000;
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    if (playing) {
      for (const b of blobs) b.c.setAttribute('r', (b.rmax * easeIO((t - 0.15 - b.t0) / b.dur)).toFixed(1));
      cam.s = 1 + 0.13 * (1 - ease((t - 0.1) / 2.2));
      if (t > 1.2) root.classList.add('mp-s-furn');
      if (t > 1.45) root.classList.add('mp-s-pins');
      if (t > 2.0) root.classList.add('mp-s-notes');
      if (t > 1.75) lpClip.removeAttribute('mask');
      if (t > 3.6) { playing = false; cam.s = 1; root.classList.remove('mp-intro', 'mp-s-furn', 'mp-s-pins', 'mp-s-notes'); }
    }
    // pointer parallax, eased
    par.x += (par.tx - par.x) * Math.min(1, dt * 4);
    par.y += (par.ty - par.y) * Math.min(1, dt * 4);
    const lx = -par.x * 5, ly = -par.y * 3.5;
    for (const n of [scene, liveG, glintG]) setT(n, lx, ly, cam.s, cam.fx, cam.fy);
    for (const n of [notesG, pinsG]) setT(n, lx, ly, cam.s, cam.fx, cam.fy);
    // weather drifts, and floats a little more than the ground under the pointer
    if (!reduce) {
      for (const c of clouds) {
        c.x += c.v * dt;
        if (c.x > PANEL.x + PANEL.w + 160) c.x = PANEL.x - 160;
        c.g.setAttribute('transform', `translate(${(c.x - par.x * 11).toFixed(1)},${(c.y - par.y * 8).toFixed(1)})`);
      }
      const gx = MX(78) + Math.sin(t * 0.11) * 110, gy = MY(10) + Math.sin(t * 0.17 + 1) * 18;
      glintMove.setAttribute('transform', `translate(${gx.toFixed(1)},${gy.toFixed(1)})`);
    }
    requestAnimationFrame(frame);
  }
  if (!reduce) {
    svg.addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect();
      par.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      par.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    });
    svg.addEventListener('pointerleave', () => { par.tx = 0; par.ty = 0; });
  } else {
    for (const c of clouds) c.g.setAttribute('transform', `translate(${c.x.toFixed(1)},${c.y.toFixed(1)})`);
    glintMove.setAttribute('transform', `translate(${MX(78)},${MY(10)})`);
  }
  requestAnimationFrame(frame);

  /* the dive into a swim before the game's own curtain takes over */
  function depart(id) {
    const p = pinEls.get(id);
    if (!p || reduce || !svg.isConnected) return Promise.resolve();
    playing = false;
    lpClip.removeAttribute('mask');
    root.classList.remove('mp-intro');
    ping(p.stamp);
    const t0 = performance.now(), D = 680;
    return new Promise((resolve) => {
      const step = (now) => {
        const k = easeIO((now - t0) / D);
        cam.s = 1 + 1.4 * k; cam.fx = p.ax; cam.fy = p.ay;
        const fade = Math.max(0, 1 - k * 3.2).toFixed(3);   // marks leave first, the ground follows the camera
        pinsG.setAttribute('opacity', fade); if (notesG) notesG.setAttribute('opacity', fade);
        veil.setAttribute('opacity', (Math.max(0, (k - 0.35) / 0.65) * 0.9).toFixed(3));
        if (now - t0 < D && alive) requestAnimationFrame(step); else resolve();
      };
      requestAnimationFrame(step);
    });
  }

  /* ---------- behaviour ---------- */
  /* a pin whose lock state changed is redrawn whole (ring, dot, key glyph, label ink) */
  let current = null;
  function select(id) {
    current = id;
    for (const [pid, p] of pinEls) p.g.classList.toggle('on', pid === id);
    setTimeout(() => {
      const sideEl = document.querySelector('#map .side');
      if (sideEl) {
        const existing = sideEl.querySelector('.fida-forecast-banner');
        if (existing) existing.remove();
        const forecast = getGlobalForecast();
        if (forecast.spots.includes(id)) {
          sideEl.insertAdjacentHTML('afterbegin', renderForecastBanner(lang === 'zh'));
        }
      }
    }, 50);
  }
  function refresh() {
    for (const [id, p] of pinEls) {
      const open = !!spotOpen(p.sp);
      if (open === p.open) continue;
      const np = buildPin(p.sp);
      suffixIds(np.g);
      np.g.classList.toggle('on', id === current);
      p.g.replaceWith(np.g);
      pinEls.set(id, np);
    }
  }

  return { svg, select, refresh, depart };
}

/* ---------- the title screen's hero ----------
   createTitleArt({ lang }) -> { el, replay() }
   An HTML block that replaces the title screen's <h1> and tagline. The brush title bleeds
   in through an ink mask, a vermilion seal stamps down, a brush stroke sweeps under it,
   the tagline arrives phrase by phrase, and afterwards a slow light passes over the title.
   Pure CSS/SVG animation on a small area; prefers-reduced-motion shows the final state. */
let TITLE_UID = 0;
export function createTitleArt({ lang = 'zh' } = {}) {
  injectGlobalStyle();
  if (!document.getElementById('mp-title-css')) {
    const st = document.createElement('style');
    st.id = 'mp-title-css';
    st.textContent = `
    .mp-hero { position: relative; user-select: none; }
    .mp-hero .mp-kick { font-family: 'ZCOOL XiaoWei', 'Noto Serif SC', serif; font-size: clamp(11px, 1vw, 13px); letter-spacing: .42em; color: rgba(245,242,234,.72);
      display: flex; align-items: center; gap: 14px; margin: 0 0 6px 4px; animation: mpHeroFade 1s .15s ease backwards; }
    .mp-hero .mp-kick::after { content: ''; height: 1px; width: 120px; background: linear-gradient(90deg, rgba(245,242,234,.6), transparent);
      transform-origin: left; animation: mpHeroLine 1.2s .4s cubic-bezier(.6,0,.2,1) backwards; }
    .mp-hero svg { display: block; width: min(660px, 64vw); height: auto; overflow: visible; filter: drop-shadow(0 6px 26px rgba(0,0,0,.35)); }
    .mp-hero .mp-w { transform-box: fill-box; transform-origin: left bottom; animation: mpHeroInk 1.1s cubic-bezier(.2,.8,.2,1) backwards; }
    .mp-hero .mp-w2 { animation-delay: .35s; }
    .mp-hero .mp-stroke { transform-box: fill-box; transform-origin: left center; animation: mpHeroWipe 1s .85s cubic-bezier(.7,0,.2,1) backwards; }
    .mp-hero .mp-sealg { transform-box: fill-box; transform-origin: center; transform: rotate(-4deg); animation: mpHeroStamp .62s 1.05s cubic-bezier(.3,1.5,.5,1) backwards; }
    .mp-hero .mp-spread { transform-box: fill-box; transform-origin: center; animation: mpHeroSpread 1.1s 1.12s ease-out both; }
    .mp-hero .mp-sweep { animation: mpHeroSweep 7.5s 2.6s ease-in-out infinite; }
    .mp-hero .mp-tag { font-family: 'Noto Serif SC', serif; font-size: clamp(16px, 1.5vw, 21px); line-height: 1.65; color: rgba(245,242,234,.88);
      max-width: 30em; margin: 14px 0 34px 4px; text-shadow: 0 1px 2px rgba(0,0,0,.6), 0 0 12px rgba(0,0,0,.25); }
    .mp-hero .mp-tag span { display: inline-block; animation: mpHeroUp .8s cubic-bezier(.2,.8,.2,1) backwards; }
    @keyframes mpHeroFade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes mpHeroLine { from { transform: scaleX(0); } to { transform: scaleX(1); } }
    @keyframes mpHeroInk { from { opacity: 0; transform: translateY(14px) scale(.96); } 60% { opacity: 1; } to { opacity: 1; transform: none; } }
    @keyframes mpHeroWipe { from { transform: scaleX(0); opacity: .2; } to { transform: scaleX(1); opacity: 1; } }
    @keyframes mpHeroStamp { from { opacity: 0; transform: scale(1.9) rotate(-14deg); } 60% { opacity: 1; } to { opacity: 1; transform: scale(1) rotate(-4deg); } }
    @keyframes mpHeroSpread { 0% { opacity: 0; transform: scale(.7); } 8% { opacity: .55; } 100% { opacity: 0; transform: scale(1.9); } }
    @keyframes mpHeroSweep { 0% { transform: translateX(-260px); } 38%, 100% { transform: translateX(980px); } }
    @keyframes mpHeroUp { from { opacity: 0; transform: translateY(10px); filter: blur(2px); } to { opacity: 1; transform: none; filter: none; } }
    @media (prefers-reduced-motion: reduce) { .mp-hero * , .mp-hero *::after { animation: none !important; } }`;
    document.head.append(st);
  }
  const zh = lang === 'zh', id = `mpt${++TITLE_UID}`;
  const el2 = document.createElement('div');
  el2.className = 'mp-hero';
  const kick = document.createElement('div');
  kick.className = 'mp-kick';
  kick.textContent = zh ? 'FIDA ANGLER · 青溪流域' : '钓场 · QINGXI CATCHMENT';
  // two words, two <text>s, so each can arrive on its own
  const w1 = `<text class="mp-w mp-w1" x="6" y="168" fill="#f5f2ea" font-family="'Noto Serif SC', Georgia, serif" font-size="${zh ? 104 : 108}" letter-spacing="2">Fida</text>`;
  const w2 = zh
    ? `<text class="mp-w mp-w2" x="268" y="168" fill="#f5f2ea" font-family="'Ma Shan Zheng', 'Noto Serif SC', serif" font-size="150">钓场</text>`
    : `<text class="mp-w mp-w2" x="276" y="168" fill="#f5f2ea" font-family="'Noto Serif SC', Georgia, serif" font-style="italic" font-size="96">Angler</text>`;
  const big = w1 + w2;
  el2.innerHTML = `
    <svg viewBox="0 0 680 230" role="img" aria-label="${zh ? 'Fida 钓场' : 'Fida Angler'}">
      <defs>
        <mask id="${id}-t" maskUnits="userSpaceOnUse" x="-40" y="-40" width="900" height="320">${big.replace(/#f5f2ea/g, '#fff').replace(/class="[^"]*"/g, '')}</mask>
        <linearGradient id="${id}-s" x1="0" x2="1"><stop offset="0" stop-color="#fff8e6" stop-opacity="0"/><stop offset=".5" stop-color="#fff8e6" stop-opacity=".55"/><stop offset="1" stop-color="#fff8e6" stop-opacity="0"/></linearGradient>
      </defs>
      ${big}
      <g mask="url(#${id}-t)"><rect class="mp-sweep" x="0" y="0" width="180" height="230" fill="url(#${id}-s)" transform="skewX(-18)"/></g>
      <path class="mp-stroke" fill="rgba(245,242,234,.78)" d="M14 196 C 150 187, 300 190, 470 188 C 540 187, 590 190, 626 194 C 572 197, 505 199, 430 199 C 280 200, 140 204, 14 200 Z"/>
      <g transform="translate(${zh ? 566 : 612},${zh ? 108 : 118}) scale(.82)">
        <rect class="mp-spread" x="-6" y="-6" width="66" height="66" rx="6" fill="none" stroke="#c0392b" stroke-width="2"/>
        <g class="mp-sealg">
          <rect x="0" y="0" width="54" height="54" rx="4" fill="#b3352a"/>
          <rect x="3.5" y="3.5" width="47" height="47" rx="2.5" fill="none" stroke="#f8efdd" stroke-width="1.1" opacity=".85"/>
          <text x="27" y="40" text-anchor="middle" font-family="'Ma Shan Zheng', 'Noto Serif SC', serif" font-size="34" fill="#f8efdd">钓</text>
        </g>
      </g>
    </svg>`;
  el2.prepend(kick);
  const tag = document.createElement('p');
  tag.className = 'mp-tag';
  const line = zh ? '抛竿，盯漂，黑漂提竿，钓上来一条 data。重量和质量成正比。' : 'Cast, watch the float, strike on the sink, and land a piece of data. Its weight goes with its quality.';
  const parts = line.match(zh ? /[^，。]+[，。]?/g : /[^,.]+[,.]?\s*/g) || [line];
  parts.forEach((ph, i) => {
    const sp = document.createElement('span');
    sp.textContent = ph.trimEnd();                       // inline-blocks drop edge spaces,
    if (/\s$/.test(ph)) sp.style.marginRight = '0.28em'; // so the gap is put back as margin
    sp.style.animationDelay = `${(1.25 + i * 0.14).toFixed(2)}s`;
    tag.append(sp);
  });
  el2.append(tag);
  // the second word starts where the first one really ends, once the fonts are in
  const place = () => {
    const a = el2.querySelector('.mp-w1'), b = el2.querySelector('.mp-w2');
    if (!a || !b || !a.isConnected) return;
    let bb; try { bb = a.getBBox(); } catch (_) { return; }
    if (!bb.width) return;
    const x = (bb.x + bb.width + (zh ? 22 : 24)).toFixed(1);
    b.setAttribute('x', x);
    const m = el2.querySelectorAll('mask text');
    if (m[1]) m[1].setAttribute('x', x);
  };
  requestAnimationFrame(() => { place(); if (document.fonts) document.fonts.ready.then(place); });
  function replay() {
    for (const n of el2.querySelectorAll('*')) { const a = n.style.animationName; n.style.animationName = 'none'; void n.getBoundingClientRect; n.style.animationName = a; }
  }
  return { el: el2, replay };
}
