/* The fishing line, one model for every method.

   A line is a rope of a known length between the rod's tip-top and the terminal end (a float, a
   lure's tie, a fish's jaw). Its shape is worked out, not eased toward a guess:
   - length: line.length is the line that is out — the mode's one number for it (spool count,
     cast distance, fish distance). The drawn rope has exactly that length (points are spaced
     by arc length); only a line pulled tighter than its length can be is drawn straight, and
     then it reports the stretch.
   - hanging: between two points a rope of given length hangs as a catenary. The load is its
     weight plus the wind on it, so a slack line bows downwind as well as down; under load
     (length close to the span) the same maths draws it straight.
   - tension: line.loadKg — when a mode knows the pull (a fight), the length follows from it: a
     line of weight w per metre held at T sags w·s²/8T at mid-span, so what the player sees
     sags exactly as much as the fight's tension number says.
   - water: from the tip to where the line goes in, then under the water to the end with a
     belly of its own; slack that reaches the surface lies on the film, and the length it would
     have hung with curls into the S-bends a floating line makes on water.
   - contact: the bed and banks (groundAt), solid tops it cannot pass through (solidTop: decks,
     platform edges, rocks), and colliders (spheres, capsules, or a function — the hull, the
     ice bore). Points pushed by a contact are then re-spaced so the length holds.
   - motion: the shape is kept as offsets from the straight chord, and only the offsets are
     eased (fast when a line comes tight, slower when it falls slack). The ends follow the rod
     tip and the lure exactly every frame; a change of state changes the target shape, never
     the drawn points in one jump. Frame-rate independent (exponential easing in dt).

   step(dt, a, b, { time }): a — the tip-top's ring, b — the terminal end. Returns the line's
   direction at the tip. */

import * as THREE from 'three';
import { customNormalTex, customTexRecord } from './customtex_slimshi.js';

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const UPV = new THREE.Vector3(0, 1, 0);
const T0 = new THREE.Vector3(), T1 = new THREE.Vector3(), T2 = new THREE.Vector3(), T3 = new THREE.Vector3(), T4 = new THREE.Vector3();
const T5 = new THREE.Vector3(), T6 = new THREE.Vector3(), T7 = new THREE.Vector3();

/* sinh(z) = k·z for z > 0 (k ≥ 1): Newton from the right of the root on a convex function */
function solveZ(k) {
  if (k < 1 + 1e-9) return 1e-4;
  k = Math.min(k, 1e8);
  let z = k < 3 ? Math.sqrt(6 * (k - 1)) : Math.log(2 * k) + Math.log(Math.log(2 * k));
  z = Math.max(z, Math.acosh(k) + 1e-3);
  for (let i = 0; i < 40; i++) {
    const f = Math.sinh(z) - k * z, d = Math.cosh(z) - k;
    const nz = z - f / Math.max(1e-9, d);
    if (!(nz > 0)) { z *= 0.5; continue; }
    if (Math.abs(nz - z) < 1e-9 * z) { z = nz; break; }
    z = nz;
  }
  return z;
}

/* A rope of length len hanging from a to b under a uniform load along `down` (unit): returns
   { at(S, out) — the point S metres along it from a; sag — how far it falls below the chord }.
   A rope no longer than the chord is straight (at() runs along the chord, clamped to b). */
function evalCatenaryStore(o, S, out) {
  if (o.straight) {
    return out.lerpVectors(o.a, o.b, o.chord > 1e-9 ? clamp(S / o.chord) : 0);
  }
  const A = o._A;
  const x = o._x0 + A * Math.asinh(clamp(S, 0, o.len) / A + o._s0);
  const y = A * (Math.cosh((x - o._x0) / A) - o._c0);
  return out.copy(o.a).addScaledVector(o.e1, x).addScaledVector(o.d, -y);
}
function makeCatenaryStore() {
  const s = {
    a: new THREE.Vector3(), b: new THREE.Vector3(), d: new THREE.Vector3(), e1: new THREE.Vector3(),
    len: 0, chord: 0, straight: true, sag: 0, _A: 1, _x0: 0, _s0: 0, _c0: 1, at: null
  };
  s.at = (S, out) => evalCatenaryStore(s, S, out);
  return s;
}
const CAT = makeCatenaryStore();
export function catenary(a, b, len, down, store) {
  const o = store || makeCatenaryStore();
  if (!o.a) o.a = new THREE.Vector3();
  if (!o.b) o.b = new THREE.Vector3();
  if (!o.d) o.d = new THREE.Vector3();
  if (!o.e1) o.e1 = new THREE.Vector3();
  if (!o.at) o.at = (S, out) => evalCatenaryStore(o, S, out);
  o.a.copy(a); o.b.copy(b); o.d.copy(down);
  o.len = len;
  const C = T0.subVectors(b, a);
  const chord = C.length();
  o.chord = chord;
  o.straight = !(len > chord * 1.00002) || chord < 1e-6;
  o.sag = 0;
  if (o.straight) {
    return o;
  }
  const vd = C.dot(down);
  const Hh = T1.copy(C).addScaledVector(down, -vd);
  let h = Hh.length();
  if (h < 1e-4) {
    o.e1.set(1, 0, 0).addScaledVector(down, -down.x);
    if (o.e1.lengthSq() < 1e-6) o.e1.set(0, 0, 1).addScaledVector(down, -down.z);
    o.e1.normalize(); h = 1e-4;
  } else o.e1.copy(Hh).multiplyScalar(1 / h);
  const v = -vd;                                   // b's height over a, against the load
  const r = Math.sqrt(Math.max(1e-12, len * len - v * v));
  const z = solveZ(r / h);
  const A = h / (2 * z);
  const x0 = h / 2 - A * Math.asinh(v / (2 * A * Math.sinh(z)));
  const s0 = Math.sinh(-x0 / A), c0 = Math.cosh(-x0 / A);
  o._A = A; o._x0 = x0; o._s0 = s0; o._c0 = c0;
  // the sag: the furthest the curve falls below the chord (sampled)
  let sag = 0;
  for (let j = 1; j < 24; j++) {
    const x = x0 + A * Math.asinh(len * j / 24 / A + s0);
    const y = A * (Math.cosh((x - x0) / A) - c0);
    sag = Math.max(sag, v * (x / h) - y);
  }
  o.sag = sag;
  return o;
}

/* Points i0..i1 of out[] along a rope (see catenary), spaced by equal arc length. Returns the sag. */
export function hangRope(a, b, len, down, out, i0, i1) {
  const n = i1 - i0;
  if (n <= 0) { out[i0].copy(a); return 0; }
  const c = catenary(a, b, len, down, CAT);
  const L = c.straight ? c.chord : len;
  for (let j = 0; j <= n; j++) c.at(L * j / n, out[i0 + j]);
  out[i0].copy(a); out[i1].copy(b);
  return c.sag;
}

/* how long a line of weight w (kgf/m) must be to hang at tension T (kgf) over a span s:
   mid-span sag d = w·s²/8T, and a shallow catenary is s + 8d²/3s long */
export function lengthAtLoad(span, T, w) {
  const d = Math.min(span * 0.35, w * span * span / (8 * Math.max(0.004, T)));
  return span + 8 * d * d / (3 * Math.max(1e-3, span));
}

/* 10-metre 5-colour PE braid with 5 m midpoint bands and 1 m fine tick marks.
   Arc-length origin `s = 0` is pinned at the terminal tackle end (lure / sinker / swivel):
     0..10 m   Pearl White      10..20 m  Vivid Yellow     20..30 m  Coral Vermilion
     30..40 m  Emerald Green    40..50 m  Cobalt Blue      (cycles every 50 m)
   As line pays out (`L` increases), `s = 0` stays fixed on the lure while new colour bands
   emerge from the reel spool (`s = L + rodGuideLen`), travel up every guide (`L + rodGuideLen .. L`),
   exit the tip-top ring (`s = L`), and push out across the water. */
export const PE_BANDS = [
  [0.96, 0.95, 0.90],
  [1.00, 0.80, 0.16],
  [1.00, 0.34, 0.20],
  [0.22, 0.84, 0.48],
  [0.26, 0.62, 1.00]
];
const BAND_M = 10;
const WHITE_C = new THREE.Color(0xffffff);
const DEFAULT_PE_OPTS = { withMarks: true, smoothEdge: 0.14 };
const BAND_OPTS = { withMarks: true, smoothEdge: 0.12 };

export function peBraidColor(sFromEnd, outRGB, offset = 0, opts = DEFAULT_PE_OPTS) {
  const withMarks = opts ? opts.withMarks !== false : true;
  const smoothEdge = opts && opts.smoothEdge != null ? opts.smoothEdge : 0.14;
  const s = Math.max(0, Number.isFinite(sFromEnd) ? sFromEnd : 0);
  const nB = PE_BANDS.length;
  const bandF = s / BAND_M;
  const idx = ((Math.floor(bandF) % nB) + nB) % nB;
  const frac = bandF - Math.floor(bandF);              // 0..1 inside this 10 m band
  const inBandM = frac * BAND_M;                       // 0..10 m
  const c0 = PE_BANDS[idx];
  let r = c0[0], g = c0[1], b = c0[2];
  // Smooth blend across 10 m colour boundaries (wider on spool surface, crisp on line)
  if (smoothEdge > 0 && BAND_M - inBandM < smoothEdge) {
    const c1 = PE_BANDS[(idx + 1) % nB];
    const t = clamp(1 - (BAND_M - inBandM) / smoothEdge, 0, 1);
    const u = t * t * (3 - 2 * t);
    r += (c1[0] - r) * u; g += (c1[1] - g) * u; b += (c1[2] - b) * u;
  }
  if (withMarks && s > 0.28) {
    // 5-metre midpoint double-contrast mark (black-white-black signature on Japanese PE line)
    const d5 = Math.abs(inBandM - 5.0);
    if (d5 < 0.13) {
      if (d5 < 0.042) {
        r = r * 0.18 + 0.82; g = g * 0.18 + 0.82; b = b * 0.18 + 0.82;
      } else {
        r *= 0.16; g *= 0.16; b *= 0.18;
      }
    } else {
      // 1-metre fine graduation tick marks (at 1, 2, 3, 4, 6, 7, 8, 9 m)
      const nearestM = Math.round(inBandM);
      if (nearestM >= 1 && nearestM <= 9 && nearestM !== 5) {
        const d1 = Math.abs(inBandM - nearestM);
        if (d1 < 0.055) {
          const k = 0.22 + 0.78 * (d1 / 0.055);
          r *= k; g *= k; b *= k;
        }
      }
    }
  }
  if (outRGB && outRGB.isColor) {
    outRGB.setRGB(r, g, b);
    return outRGB;
  }
  outRGB[offset] = r; outRGB[offset + 1] = g; outRGB[offset + 2] = b;
  return outRGB;
}

function bandOf(sFromEnd, arr, o) {
  peBraidColor(sFromEnd, arr, o, BAND_OPTS);
}

let braidWeaveAlbedoTex = null, braidWeaveNormTex = null, wetBeadRoughTex = null, wetBeadNormTex = null;
function getLineMicroTexSet() {
  if (!braidWeaveAlbedoTex) {
    braidWeaveAlbedoTex = customTexRecord('line_pe12_braided_helical_weave_albedo', { srgb: true, clampEdge: false }).tex;
  }
  if (!braidWeaveNormTex) {
    braidWeaveNormTex = customNormalTex('line_pe12_braided_helical_normal_map', { repeat: [1, 1] });
  }
  if (!wetBeadRoughTex) {
    wetBeadRoughTex = customTexRecord('line_fluorocarbon_wet_waterbead_roughness', { srgb: false, clampEdge: false }).tex;
  }
  if (!wetBeadNormTex) {
    wetBeadNormTex = customNormalTex('line_fluorocarbon_waterbead_meniscus_normal_map', { repeat: [1, 1] });
  }
  return { braidWeaveAlbedoTex, braidWeaveNormTex, wetBeadRoughTex, wetBeadNormTex };
}

function enhanceWetBraidLineMaterial(mat, cacheTag = 'water') {
  const { braidWeaveAlbedoTex: albTex, braidWeaveNormTex: normTex, wetBeadRoughTex: roughTex, wetBeadNormTex: beadNormTex } = getLineMicroTexSet();
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uBraidAlbedo = { value: albTex };
    sh.uniforms.uBraidNorm = { value: normTex };
    sh.uniforms.uWetBeadRough = { value: roughTex };
    sh.uniforms.uWetBeadNorm = { value: beadNormTex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aArc;
varying float vLineArc;
varying float vLineDist;
varying float vWetGlint;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vLineArc = aArc;
vLineDist = length( mvPosition.xyz );
{
  vec3 vDir = normalize( -mvPosition.xyz + vec3( 0.0, 0.0, 1e-5 ) );
  vec3 skyDir = normalize( ( viewMatrix * vec4( 0.24, 0.92, 0.30, 0.0 ) ).xyz );
  vec3 hDir = normalize( vDir + skyDir );
  vWetGlint = pow( max( 0.0, hDir.y * 0.65 + 0.35 ), 14.0 ) * 0.14 + ( 1.0 - abs( vDir.y ) ) * 0.05;
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uBraidAlbedo;
uniform sampler2D uBraidNorm;
uniform sampler2D uWetBeadRough;
uniform sampler2D uWetBeadNorm;
varying float vLineArc;
varying float vLineDist;
varying float vWetGlint;`)
      .replace('#include <opaque_fragment>', `{
  // Close-up (< 2.4 m) 12-carrier UHMWPE helical weave + wet micro-waterbead meniscus glint; fades cleanly at distance
  float closeFade = 1.0 - smoothstep( 0.26, 2.40, vLineDist );
  if ( closeFade > 0.005 ) {
    vec2 uvBraid = vec2( fract( vLineArc * 135.0 ), 0.5 );
    vec3 ba = texture2D( uBraidAlbedo, uvBraid ).rgb;
    vec3 bn = texture2D( uBraidNorm, uvBraid ).xyz * 2.0 - 1.0;
    float weaveLum = mix( 1.0, clamp( ( ba.r + ba.g + ba.b ) * 0.48, 0.78, 1.18 ), 0.55 * closeFade );
    float carrierShade = weaveLum * ( 1.0 + bn.x * 0.12 * closeFade );
    float carrierSpec = max( 0.0, bn.y ) * 0.10 * closeFade;
    vec2 uvBead = vec2( fract( vLineArc * 42.0 ), 0.5 );
    float beadGloss = 1.0 - texture2D( uWetBeadRough, uvBead ).r;
    vec3 wn = texture2D( uWetBeadNorm, uvBead ).xyz * 2.0 - 1.0;
    float beadSpec = smoothstep( 0.86, 0.985, beadGloss ) * max( 0.0, wn.y * 0.6 + 0.4 ) * 0.14 * closeFade;
    outgoingLight = outgoingLight * carrierShade + vec3( 0.94, 0.98, 1.0 ) * ( carrierSpec + beadSpec );
  }
  outgoingLight += vec3( 0.92, 0.97, 1.0 ) * vWetGlint * ( 0.45 + 0.55 * closeFade );
}
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `fida-pe12-wet-line-${cacheTag}-v2`;
  return mat;
}

export function enhanceWetMonoLineMaterial(mat, cacheTag = 'leader') {
  const { wetBeadRoughTex: roughTex, wetBeadNormTex: beadNormTex } = getLineMicroTexSet();
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWetBeadRough = { value: roughTex };
    sh.uniforms.uWetBeadNorm = { value: beadNormTex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aArc;
varying float vLineArc;
varying float vLineDist;
varying float vWetGlint;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vLineArc = aArc;
vLineDist = length( mvPosition.xyz );
{
  vec3 vDir = normalize( -mvPosition.xyz + vec3( 0.0, 0.0, 1e-5 ) );
  vec3 skyDir = normalize( ( viewMatrix * vec4( 0.24, 0.92, 0.30, 0.0 ) ).xyz );
  vec3 hDir = normalize( vDir + skyDir );
  vWetGlint = pow( max( 0.0, hDir.y * 0.68 + 0.32 ), 16.0 ) * 0.16 + ( 1.0 - abs( vDir.y ) ) * 0.06;
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uWetBeadRough;
uniform sampler2D uWetBeadNorm;
varying float vLineArc;
varying float vLineDist;
varying float vWetGlint;`)
      .replace('#include <opaque_fragment>', `{
  float closeFade = 1.0 - smoothstep( 0.22, 2.20, vLineDist );
  if ( closeFade > 0.005 ) {
    vec2 uvBead = vec2( fract( vLineArc * 46.0 ), 0.5 );
    float beadGloss = 1.0 - texture2D( uWetBeadRough, uvBead ).r;
    vec3 wn = texture2D( uWetBeadNorm, uvBead ).xyz * 2.0 - 1.0;
    float meniscus = smoothstep( 0.84, 0.985, beadGloss ) * ( 0.45 + 0.55 * max( 0.0, wn.y ) ) * 0.22 * closeFade;
    outgoingLight = outgoingLight * ( 1.0 + wn.x * 0.06 * closeFade ) + vec3( 0.95, 0.99, 1.0 ) * meniscus;
  }
  outgoingLight += vec3( 0.93, 0.98, 1.0 ) * vWetGlint * ( 0.50 + 0.50 * closeFade );
}
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `fida-fc-wet-mono-${cacheTag}-v1`;
  return mat;
}

export function createLine({ points = 64, color = 0xe8efe8, opacity = 0.85, weight = 0.00012 } = {}) {
  const N = points;
  const p = Array.from({ length: N }, () => new THREE.Vector3());
  const goal = Array.from({ length: N }, () => new THREE.Vector3());
  const goalTmp = Array.from({ length: N }, () => new THREE.Vector3());
  const off = Array.from({ length: N }, () => new THREE.Vector3());
  const geo = new THREE.BufferGeometry();
  const arr = new Float32Array(N * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3).setUsage(THREE.DynamicDrawUsage));
  // the line is drawn as a braid in coloured bands (see bandOf), so the material takes vertex
  // colours; the base colour tints the whole thing (a dark line at dusk)
  const rgb = new Float32Array(N * 3);
  const colAttr = new THREE.BufferAttribute(rgb, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('color', colAttr);
  const arcArr = new Float32Array(N);
  const arcAttr = new THREE.BufferAttribute(arcArr, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aArc', arcAttr);
  const baseTint = new THREE.Color(color).lerp(WHITE_C, 0.86);
  const mat = enhanceWetBraidLineMaterial(
    new THREE.LineBasicMaterial({ color: baseTint, vertexColors: true, transparent: true, opacity, fog: true }),
    'water'
  );
  const mesh = new THREE.Line(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  const cumArc = new Float32Array(N);
  const E = new THREE.Vector3(), Hd = new THREE.Vector3(), Es = new THREE.Vector3(), down = new THREE.Vector3(), downW = new THREE.Vector3();
  const lastA = new THREE.Vector3(), lastB = new THREE.Vector3();
  const vibChord = new THREE.Vector3(), vibE1 = new THREE.Vector3(), vibE2 = new THREE.Vector3(), vibDir = new THREE.Vector3();
  const relPrev = new THREE.Vector3(), relNext = new THREE.Vector3(), relMid = new THREE.Vector3(), relSpan = new THREE.Vector3();
  const relBefore = new THREE.Vector3(), relDelta = new THREE.Vector3(), chordDir = new THREE.Vector3(), outDir = new THREE.Vector3();
  let primed = false, wasWet = false, filmEase = 0, stepTime = 0;
  const CA = makeCatenaryStore(), CW = makeCatenaryStore();
  const wyAt = (x, z) => (line.heightAt ? line.heightAt(x, z, stepTime) : line.waterY);
  const line = {
    mesh, p, N, length: 6, waterY: 0, tension: 0, pinEnd: true, pinStart: true, sink: false,
    heightAt: null, wind: new THREE.Vector3(0.6, 0, 0.2), current: null,
    weight,                      // kgf per metre in air (line weight plus a share of the wind's drag)
    loadKg: null,                // when set: the pull on the line (kgf); length follows from it
    groundAt: null,              // (x, z) => bed / bank height, or null
    solidTop: null,              // (x, z, y) => the top of a solid the point is inside, or null
    colliders: [],               // { c, r } spheres, { a, b, r } capsules, { fn(p) } custom
    floatOnFilm: true,           // slack that reaches the water lies on it (floating mono, braid)
    sunkDepth: 0.06,             // a sunk line (floatOnFilm false) lies this far under the film
    sag: 0, slack: 0, drawn: 0, stretch: 0, onFilm: 0,
    reset(a, b) { for (let i = 0; i < N; i++) { p[i].lerpVectors(a, b, i / (N - 1)); off[i].set(0, 0, 0); } primed = false; wasWet = false; filmEase = 0; },
    // a change of tackle (another rod, another rig): the next frame takes its shape at once
    snap() { primed = false; wasWet = false; filmEase = 0; },
    step(dt, a, b, stepOpts) {
      if (a && a._rodLine && a === a._rodLine.ring && a._rodLine.syncRingFromRod) a._rodLine.syncRingFromRod();
      if (!Number.isFinite(a.x + a.y + a.z + b.x + b.y + b.z)) return T4.set(0, -1, 0);
      stepTime = stepOpts ? (stepOpts.time || 0) : 0;
      const dts = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.1);
      const span = a.distanceTo(b);
      // the one length: from the tension when a fight knows it, from the mode otherwise
      if (line.loadKg != null) line.length = lengthAtLoad(span, line.loadKg, line.weight * 1.6);
      const L = Math.max(0.02, line.length);
      const slack = Math.max(0, L - span);
      line.slack = slack;
      line.tension = clamp(1 - slack / 0.25, 0, 1);
      line.stretch = Math.max(0, span - L);
      const wyB = wyAt(b.x, b.z), wyA = wyAt(a.x, a.z);
      const depthB = wyB - b.y;
      const wet = depthB > 0.005 && a.y > wyA;
      // ---- where the line goes in ----
      let airEnd = b, la = span, lw = 0;
      if (wet) {
        const tStraight = clamp((a.y - wyA) / Math.max(1e-4, a.y - b.y), 0, 1);
        E.lerpVectors(a, b, tStraight);
        // slack lets the line drop in nearer the end, on the side facing the rod
        Hd.subVectors(a, b); Hd.y = 0;
        const hl = Hd.length() || 1; Hd.multiplyScalar(1 / hl);
        const nearEnd = T3.copy(b).addScaledVector(Hd, Math.min(hl * 0.9, depthB * 0.7 + 0.1));
        E.lerp(nearEnd, clamp(slack / Math.max(0.5, span * 0.08), 0, 1));
        E.y = wyAt(E.x, E.z);
        // the entry slides along the surface instead of jumping (a line cuts through water)
        if (!primed || !wasWet) Es.copy(E); else Es.lerp(E, 1 - Math.exp(-6 * dts));
        Es.y = wyAt(Es.x, Es.z);
        E.copy(Es);
        airEnd = E;
        la = a.distanceTo(E); lw = E.distanceTo(b);
      }
      wasWet = wet;
      // ---- the slack shared between the legs: a sinking line takes more of it under water ----
      let La = la, Lw = lw;
      if (wet) {
        const extra = Math.max(0, L - la - lw);
        const wShare = clamp(lw / Math.max(1e-3, la + lw), 0, 1) * (line.sink ? 0.85 : 0.45);
        Lw = lw + extra * wShare; La = la + extra * (1 - wShare);
      } else La = Math.max(L, la);
      // ---- the shape: a catenary in the air under weight and wind, another under the water
      // with the line's sinking and the current; the whole rope sampled at equal arc length ----
      const wv = line.wind;
      const chX = b.x - a.x, chZ = b.z - a.z, chH = Math.hypot(chX, chZ);
      const windK = clamp((wv ? Math.hypot(wv.x, wv.z) : 0) * 0.55, 0, 1.4);
      down.set(0, -1, 0);
      if (wv && windK > 0) {
        T3.set(wv.x, 0, wv.z).normalize().multiplyScalar(windK);
        // Cap parallel-to-chord wind tilt when slack so a 3D catenary never overshoots past b
        // and projects into a 180-degree hairpin fold on the water film
        if (chH > 1e-4 && slack > 0.05) {
          const ux = chX / chH, uz = chZ / chH;
          const par = T3.x * ux + T3.z * uz;
          const maxPar = 0.28;
          if (Math.abs(par) > maxPar) {
            const trim = par - Math.sign(par) * maxPar;
            T3.x -= ux * trim; T3.z -= uz * trim;
          }
        }
        down.add(T3).normalize();
      }
      const ca = catenary(a, airEnd, La, down, CA);
      const Lair = ca.straight ? ca.chord : La;
      let cw = null, Lwat = 0;
      if (wet) {
        downW.set(0, -1, 0);
        const cur = line.current;
        if (cur) { downW.x += cur.x * 0.8; downW.z += cur.z * 0.8; downW.normalize(); }
        cw = catenary(E, b, Math.max(Lw, lw), downW, CW);
        Lwat = cw.straight ? cw.chord : Math.max(Lw, lw);
      }
      const Ltot = Math.max(1e-5, Lair + Lwat);
      const iEntryFloat = wet ? clamp(Lair / Ltot, 0, 1) * (N - 1) : N - 1;
      let iAir = N - 1;
      for (let i = 0; i < N; i++) {
        const S = Ltot * i / (N - 1);
        if (!cw || S <= Lair) ca.at(S, goal[i]);
        else { cw.at(S - Lair, goal[i]); if (iAir === N - 1) iAir = i - 1; }
      }
      line.sag = ca.sag;

      // Enforce horizontal chordwise monotonicity on goal[0..N-1] so wind/current catenaries
      // never loop past endpoints and fold back when resting on water
      if (chH > 0.12) {
        const ux = chX / chH, uz = chZ / chH;
        const minStep = (chH / (N - 1)) * 0.15;
        let prevS = 0;
        for (let i = 1; i < N - 1; i++) {
          const s = (goal[i].x - a.x) * ux + (goal[i].z - a.z) * uz;
          const maxS = chH - minStep * (N - 1 - i);
          const sClamped = clamp(s, prevS + minStep, Math.max(prevS + minStep, maxS));
          if (Math.abs(sClamped - s) > 1e-6) {
            goal[i].x += ux * (sClamped - s);
            goal[i].z += uz * (sClamped - s);
          }
          prevS = sClamped;
        }
      }

      // ---- smooth water-film contact (softMax) & continuous single-peak downwind/current drift ----
      // Replaces discrete r0..r1 multi-bend S-curls so vertex indices never hop or twist into Z-folds.
      line.onFilm = 0;
      {
        const layBase = line.floatOnFilm ? 0.002 : -line.sunkDepth;
        let filmSum = 0;
        for (let i = 1; i <= iAir && i < N - 1; i++) {
          const g = goal[i];
          const layI = wet && line.floatOnFilm ? layBase * clamp((iEntryFloat - i) / 2.5, 0, 1) : layBase;
          const fy = wyAt(g.x, g.z) + layI;
          const rawDiff = g.y - fy;
          if (rawDiff < 0.012) line.onFilm++;
          filmSum += clamp(1 - rawDiff / 0.08, 0, 1);
        }
        const filmFrac = filmSum / Math.max(1, N - 2);
        if (!primed) filmEase = filmFrac;
        else filmEase += (filmFrac - filmEase) * (1 - Math.exp(-8 * dts));

        // Continuous unidirectional horizontal drift vector (no sign-flip discontinuity across wind)
        const cur = line.current;
        const flowX = (wv ? wv.x * 0.45 : 0) + (cur ? cur.x * 0.85 : 0);
        const flowZ = (wv ? wv.z * 0.45 : 0) + (cur ? cur.z * 0.85 : 0);
        let dx = flowX, dz = flowZ;
        if (chH > 1e-4) {
          const ux = chX / chH, uz = chZ / chH;
          const along = flowX * ux + flowZ * uz;
          dx -= ux * along * 0.85;
          dz -= uz * along * 0.85;
        }
        const flowMag = Math.hypot(dx, dz);
        const bellyAmp = (filmEase > 0.004 && slack > 0.008 && flowMag > 1e-4)
          ? Math.min(span * 0.15, Math.sqrt(slack * Math.max(0.2, span)) * 0.24) * filmEase * clamp(flowMag, 0, 1.25) / flowMag
          : 0;

        for (let i = 1; i < N - 1; i++) {
          const sNorm = i / (N - 1);
          if (bellyAmp > 0) {
            // Strictly C-infinity single-peak arch of sNorm: zero inflection S-bends, zero index jumps
            const arch = Math.sin(Math.PI * sNorm) * (0.84 + 0.16 * Math.sin(Math.PI * 0.5 * sNorm));
            goal[i].x += dx * bellyAmp * arch;
            goal[i].z += dz * bellyAmp * arch;
          }
          if (i <= iAir) {
            const endTaper = Math.min(1, Math.sin(Math.PI * sNorm) * 4.5);
            const layI = wet && line.floatOnFilm ? layBase * clamp((iEntryFloat - i) / 2.5, 0, 1) : layBase;
            const fy = wyAt(goal[i].x, goal[i].z) + layI;
            const eps = 0.028 * endTaper;
            const diff = goal[i].y - fy;
            goal[i].y = fy + 0.5 * (diff + Math.sqrt(diff * diff + eps * eps));
          }
        }
      }

      // ---- endpoint-preserving Laplacian / curvature fairing across ca-cw entry (±5 pts) ----
      goal[0].copy(a); goal[N - 1].copy(b);
      {
        const smoothPasses = wet ? 14 : 6;
        for (let pass = 0; pass < smoothPasses; pass++) {
          goalTmp[0].copy(a);
          goalTmp[N - 1].copy(b);
          for (let i = 1; i < N - 1; i++) {
            const dEntry = wet ? (i - iEntryFloat) / 5.5 : 10;
            const wEntry = wet ? Math.exp(-0.5 * dEntry * dEntry) : 0;
            const alpha = clamp(0.16 * (1 - 0.65 * line.tension) + 0.34 * wEntry, 0, 0.48);
            const mx = 0.5 * (goal[i - 1].x + goal[i + 1].x);
            const my = 0.5 * (goal[i - 1].y + goal[i + 1].y);
            const mz = 0.5 * (goal[i - 1].z + goal[i + 1].z);
            goalTmp[i].set(
              goal[i].x + (mx - goal[i].x) * alpha,
              goal[i].y + (my - goal[i].y) * alpha,
              goal[i].z + (mz - goal[i].z) * alpha
            );
          }
          for (let i = 1; i < N - 1; i++) goal[i].copy(goalTmp[i]);
        }
        // Smooth underwater ceiling (softMin <= wy): never pokes above water, zero entry step kink
        const layAir = line.floatOnFilm ? 0.002 : -line.sunkDepth;
        for (let i = 1; i < N - 1; i++) {
          const g = goal[i];
          if (i > iAir) {
            const wy = wyAt(g.x, g.z) - 0.0015;
            const subFrac = clamp((i - iEntryFloat) / 3.5, 0.08, 1);
            const epsSub = 0.016 * subFrac;
            const diff = wy - g.y;
            g.y = wy - 0.5 * (diff + Math.sqrt(diff * diff + epsSub * epsSub));
          } else if (!wet || i < iEntryFloat - 2.5) {
            const sNorm = i / (N - 1);
            const endTaper = Math.min(1, Math.sin(Math.PI * sNorm) * 4.5);
            const fy = wyAt(g.x, g.z) + layAir * endTaper;
            if (g.y < fy) {
              const diff = g.y - fy;
              g.y = fy + 0.5 * (diff + Math.hypot(diff, 0.012 * endTaper));
            }
          }
        }
      }
      goal[0].copy(a); goal[N - 1].copy(b);

      // ---- motion: ease the shape (offsets from the chord), with continuous rate blending ----
      const tight = line.tension > 0.9 || line.stretch > 0;
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1);
        T3.lerpVectors(a, b, t);
        const o = T4.subVectors(goal[i], T3);
        if (!primed) off[i].copy(o);
        else {
          const lenO = o.length(), lenOff = off[i].length();
          const fallBlend = clamp((lenO - lenOff) / 0.05, -1, 1) * 0.5 + 0.5;
          const k = tight ? 42 : 22 - 15 * fallBlend;
          const d = T2.subVectors(o, off[i]).multiplyScalar(1 - Math.exp(-k * dts));
          const vmax = (tight ? 16 : 7.0 - 3.0 * fallBlend) * dts, dl = d.length();
          if (dl > vmax && dl > 1e-9) d.multiplyScalar(vmax / dl);
          off[i].add(d);
        }
      }
      if (primed && !tight) {
        for (let i = 1; i < N - 1; i++) {
          goalTmp[i].copy(off[i - 1]).add(off[i + 1]).multiplyScalar(0.5).sub(off[i]);
        }
        for (let i = 1; i < N - 1; i++) off[i].addScaledVector(goalTmp[i], 0.08);
      }
      for (let i = 0; i < N; i++) {
        T3.lerpVectors(a, b, i / (N - 1));
        p[i].copy(T3).add(off[i]);
      }
      const wasPrimed = primed;
      primed = true;
      p[0].copy(a); if (line.pinEnd) p[N - 1].copy(b);

      // ---- contact + bending-stiffness relaxation & chordwise monotonicity ----
      const hadContact = contact(wyAt, iAir);
      relaxBending(wyAt, iAir, a, b, hadContact, !wasPrimed);

      // the length actually drawn
      let dl = 0;
      cumArc[0] = 0;
      for (let i = 1; i < N; i++) {
        dl += p[i].distanceTo(p[i - 1]);
        cumArc[i] = dl;
      }
      line.drawn = dl;
      // Keep base tint bright-neutral even if a mode resets material.color (e.g. sea rig switch)
      // so all five 10 m PE colours render vividly without green/dark channel crushing.
      if (mat.color.r < 0.78 || mat.color.g < 0.78 || mat.color.b < 0.78) mat.color.lerp(WHITE_C, 0.86);

      // ---- the buffer, with smooth 1st & 2nd harmonic standing-wave string vibration ----
      line.t = (line.t || 0) + dts;
      const vib = line.vib || 0;
      const Lout = Math.max(0.02, line.length || 0);
      const invDl = dl > 1e-5 ? 1 / dl : 0;
      if (vib) {
        vibChord.subVectors(b, a);
        if (vibChord.lengthSq() < 1e-8) vibChord.set(0, -1, 0);
        else vibChord.normalize();
        vibE1.crossVectors(vibChord, UPV);
        if (vibE1.lengthSq() < 1e-6) vibE1.set(1, 0, 0).addScaledVector(vibChord, -vibChord.x);
        vibE1.normalize();
        vibE2.crossVectors(vibE1, vibChord).normalize();
        // Strictly orthogonal to chord a -> b (dot(vibDir, vibChord) === 0)
        vibDir.copy(vibE1).multiplyScalar(0.76).addScaledVector(vibE2, 0.65).normalize();
      }
      for (let i = 0; i < N; i++) {
        let vx = 0, vy = 0, vz = 0;
        if (vib && i > 0 && i < N - 1) {
          const u = i / (N - 1);
          const env = Math.sin(Math.PI * u);
          const wave = 0.75 * Math.sin(Math.PI * u) * Math.sin(line.t * 68)
                     + 0.25 * Math.sin(2 * Math.PI * u) * Math.cos(line.t * 105);
          const amp = env * vib * wave;
          vx = vibDir.x * amp; vy = vibDir.y * amp; vz = vibDir.z * amp;
        }
        arr[i * 3] = p[i].x + vx; arr[i * 3 + 1] = p[i].y + vy; arr[i * 3 + 2] = p[i].z + vz;
        // Exact arc-length conservation: s = 0 is pinned at terminal end p[N-1] (lure/sinker),
        // s = Lout at p[0] (rod tip-top ring).
        const sFromEnd = invDl > 0 ? (dl - cumArc[i]) * invDl * Lout : Lout * (1 - i / Math.max(1, N - 1));
        arcArr[i] = sFromEnd;
        bandOf(sFromEnd, rgb, i * 3);
      }
      geo.attributes.position.needsUpdate = true;
      colAttr.needsUpdate = true;
      arcAttr.needsUpdate = true;
      outDir.subVectors(p[1], p[0]);
      if (outDir.lengthSq() < 1e-10) outDir.subVectors(b, a);
      if (outDir.lengthSq() < 1e-10) outDir.set(0, -1, 0);
      else outDir.normalize();
      // Synchronise shared arc-length origin & outgoing tip tangent with rodLine and reel spool
      if (a && a._rodLine && a._rodLine.syncFromLine) a._rodLine.syncFromLine(Lout, line.tension, outDir);
      // the surface crossing: the first point under the film, and how fast it slides along it
      line.entryPrev.copy(line.entry);
      line.entryOnFilm = wet && iAir < N - 1;
      if (line.entryOnFilm) line.entry.copy(E);
      line.entrySpeed = line.entryOnFilm ? line.entry.distanceTo(line.entryPrev) / Math.max(1e-3, dts) : 0;
      lastA.copy(a); lastB.copy(b);
      return T4.copy(outDir);
    },
    entry: new THREE.Vector3(), entryPrev: new THREE.Vector3(), entrySpeed: 0, entryOnFilm: false,
    setVisible(v) { mesh.visible = v; }
  };

  /* push points out of what they cannot pass through, re-space so the length holds, and relax
     sharp folds so contacts drape smoothly over banks, canal walls, hulls and boulders */
  function contact(wyAt, nAir) {
    const seg = Math.max(line.length, p[0].distanceTo(p[N - 1])) / (N - 1);
    let anySolid = false;
    for (let round = 0; round < 3; round++) {
      let moved = false;
      for (let i = 1; i < N - 1; i++) if (pushOut(p[i], i, wyAt, nAir)) { moved = true; anySolid = true; }
      if (!moved) break;
      if (round === 2) break;
      // re-space: no segment longer than its share of the length, the ends pinned
      for (let it = 0; it < 3; it++) {
        for (let i = 0; i < N - 1; i++) {
          const d = T0.subVectors(p[i + 1], p[i]); const l = d.length();
          if (l <= seg || l < 1e-9) continue;
          const wa = i === 0 ? 0 : 0.5, wb = i + 1 === N - 1 ? 0 : 0.5, s2 = wa + wb;
          if (!s2) continue;
          const k = (l - seg) / l;
          p[i].addScaledVector(d, k * wa / s2); p[i + 1].addScaledVector(d, -k * wb / s2);
        }
      }
    }
    return anySolid;
  }

  /* Bending Stiffness Relaxation & Chordwise Monotonicity Protection:
     eliminates sharp kinks (dot(dPrev, dNext) < 0.85) and backward Z-folds while respecting
     groundAt, solidTop, water film and colliders so the line forms a smooth convex envelope. */
  function relaxBending(wyAt, nAir, aEnd, bEnd, hadContact, firstFrame = false) {
    chordDir.subVectors(p[N - 1], p[0]);
    const chordLen = chordDir.length();
    if (chordLen > 1e-5) chordDir.multiplyScalar(1 / chordLen);
    else chordDir.set(0, -1, 0);
    const seg = Math.max(line.length, chordLen) / (N - 1);
    const maxLift = seg * 0.48;
    const passes = firstFrame && hadContact ? 16 : hadContact ? 10 : 6;

    for (let pass = 0; pass < passes; pass++) {
      for (let i = 1; i < N - 1; i++) {
        // 1. Local & chordwise anti-Z-fold monotonicity protection
        relSpan.subVectors(p[i + 1], p[i - 1]);
        const spanSq = relSpan.lengthSq();
        if (spanSq > 1e-10) {
          const tProj = relPrev.subVectors(p[i], p[i - 1]).dot(relSpan) / spanSq;
          if (tProj < 0.22 || tProj > 0.78) {
            const tClamped = clamp(tProj, 0.28, 0.72);
            p[i].addScaledVector(relSpan, (tClamped - tProj) * 0.8);
          }
          if (chordLen > 0.06 && relSpan.dot(chordDir) > 0) {
            const sPrev = relPrev.subVectors(p[i], p[i - 1]).dot(chordDir);
            const sNext = relNext.subVectors(p[i + 1], p[i]).dot(chordDir);
            if (sPrev < 0 || sNext < 0) {
              relMid.copy(p[i - 1]).add(p[i + 1]).multiplyScalar(0.5);
              p[i].lerp(relMid, 0.7);
            }
          }
        }

        // 2. Bending stiffness relaxation when adjacent segments form an angle (cos < 0.85)
        relPrev.subVectors(p[i], p[i - 1]);
        relNext.subVectors(p[i + 1], p[i]);
        const l0 = relPrev.length(), l1 = relNext.length();
        relMid.copy(p[i - 1]).add(p[i + 1]).multiplyScalar(0.5);
        let relaxed = false;
        if (l0 < 1e-6 || l1 < 1e-6) {
          p[i].lerp(relMid, 0.5);
          relaxed = true;
        } else {
          const cosAng = relPrev.dot(relNext) / (l0 * l1);
          if (cosAng < 0.85) {
            const kBend = clamp(0.38 + 0.42 * ((0.85 - cosAng) / 0.85), 0.38, 0.78);
            p[i].lerp(relMid, kBend);
            relaxed = true;
          } else if (cosAng < 0.965) {
            p[i].lerp(relMid, 0.14 * ((0.965 - cosAng) / 0.115));
            relaxed = true;
          }
        }

        // 3. Enforce obstacle clearance; if an edge blocks inward straightening, gently lift
        //    neighbors outward so the line drapes over rock/bank edges in a smooth convex arc
        if (relaxed) {
          relBefore.copy(p[i]);
          const blocked = pushOut(p[i], i, wyAt, nAir, true);
          if (blocked) {
            relDelta.subVectors(p[i], relBefore);
            const dLen = relDelta.length();
            if (dLen > 1e-5) {
              if (dLen > maxLift) relDelta.multiplyScalar(maxLift / dLen);
              if (i > 1) p[i - 1].addScaledVector(relDelta, 0.23);
              if (i + 1 < N - 1) p[i + 1].addScaledVector(relDelta, 0.23);
            }
          }
        }
      }
    }
    // Final clearance & underwater surface guarantee
    for (let i = 1; i < N - 1; i++) {
      pushOut(p[i], i, wyAt, nAir, false);
      if (i > nAir) {
        const wy = wyAt(p[i].x, p[i].z);
        if (p[i].y > wy) p[i].y = wy;
      }
    }
    // Persist obstacle-draped envelope into off[] so off-ledge spans bridge smoothly from the
    // ledge lip instead of re-shearing through solid ledges every frame
    if (hadContact) {
      for (let i = 1; i < N - 1; i++) {
        T3.lerpVectors(aEnd, bEnd, i / (N - 1));
        T4.subVectors(p[i], T3);
        off[i].lerp(T4, 0.65);
      }
    }
  }

  function pushOut(q, i, wyAt, nAir, countWater = false) {
    let moved = false;
    if (i <= nAir) {
      const sNorm = i / (N - 1);
      const endTaper = Math.min(1, Math.sin(Math.PI * sNorm) * 4.5);
      const lay = line.floatOnFilm
        ? (nAir < N - 1 ? 0.0015 * clamp((nAir - i) / 2.0, 0, 1) : 0.0015 * endTaper)
        : -line.sunkDepth - 0.01;
      const fy = wyAt(q.x, q.z) + lay;
      // Only enforce water floor if endpoint itself isn't pinned below a local wave crest near b
      const pinFloor = i > N - 5 ? Math.min(fy, p[N - 1].y + (fy - p[N - 1].y) * ((N - 1 - i) / 4)) : fy;
      if (q.y < pinFloor) { q.y = pinFloor; if (countWater) moved = true; }
    }
    if (line.groundAt) { const gy = line.groundAt(q.x, q.z); if (gy != null && q.y < gy + 0.006) { q.y = gy + 0.006; moved = true; } }
    if (line.solidTop) { const top = line.solidTop(q.x, q.z, q.y); if (top != null && q.y < top + 0.004) { q.y = top + 0.004; moved = true; } }
    for (let ci = 0; ci < line.colliders.length; ci++) {
      const c = line.colliders[ci];
      if (c.fn) { if (c.fn(q, i)) moved = true; continue; }
      let cx, cy, cz;
      if (c.b) {
        const ab = T5.subVectors(c.b, c.a), t = clamp(T6.subVectors(q, c.a).dot(ab) / Math.max(1e-9, ab.lengthSq()));
        T7.copy(c.a).addScaledVector(ab, t); cx = T7.x; cy = T7.y; cz = T7.z;
      } else { cx = c.c.x; cy = c.c.y; cz = c.c.z; }
      const dx = q.x - cx, dy = q.y - cy, dz = q.z - cz, d = Math.hypot(dx, dy, dz);
      if (d < c.r) {
        // out the shortest way; straight up if the point is at the centre
        if (d < 1e-6) q.y = cy + c.r; else { const k = c.r / d; q.set(cx + dx * k, cy + dy * k, cz + dz * k); }
        moved = true;
      }
    }
    return moved;
  }
  return line;
}

/* the hull of a boat as a line collider: any point inside its skin (in the hull's own frame) is
   pushed out the shortest way — over the gunwale top if just below the rim, or clear of the side */
export function hullCollider(hull, halfWidthAt, { Z0, L, top = 2.2 }) {
  const inv = new THREE.Matrix4(), q = new THREE.Vector3();
  return {
    // call before a line's step: the hull's frame this frame
    sync() { inv.copy(hull.matrixWorld).invert(); },
    fn(pt) {
      q.copy(pt).applyMatrix4(inv);
      const u = (q.z - Z0) / L;
      if (u < 0 || u > 1 || q.y > top + 0.01) return false;
      const hw = halfWidthAt(u, Math.min(q.y, top));
      if (!(Math.abs(q.x) < hw + 0.01)) return false;
      const dxOut = (hw + 0.012) - Math.abs(q.x);
      const dyTop = (top + 0.01) - q.y;
      if (dyTop < dxOut) q.y = top + 0.01;
      else q.x = (q.x >= 0 ? 1 : -1) * (hw + 0.012);
      pt.copy(q.applyMatrix4(hull.matrixWorld));
      return true;
    }
  };
}

/* ---------- the line along the rod ----------
   reel → (the line hand, on a fly rod) → every guide → the tip-top's ring, drawn as the line
   really runs, replacing the rod's own straight guide line (which stays, hidden, as the
   reference the hand checks read):
   - it leaves the reel where the line really leaves it: a spinning reel's line roller (which
     goes round with the rotor) or, bail open, the point of the spool lip facing the butt guide;
     the others from their level-wind / drum face;
   - it runs round what it meets on the way to the first guide: the knuckles and fingers of
     both hands (every finger bone a capsule), so it never passes through a hand;
   - between guides on a loaded rod the straight chord can cut through a bent blank (always on
     the outside of the bend, where a casting rod's guides sit): there it lies on the blank;
   - it is rebuilt just before it is drawn, after the hands have been posed this frame.
   rodLine.ring is the tip-top ring's centre: the fishing line starts there. */
const FINGERS = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
const JOINTS = ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'];
const JR = [0.0105, 0.0088, 0.0076, 0.0068, 0.006];
export function createRodLine(rod, game, { color = 0xe8efe8, opacity = 0.8 } = {}) {
  const MAXP = 640;
  const pos = new Float32Array(MAXP * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setDrawRange(0, 0);
  // the rod line wears the same coloured bands as the water line: one colour every ten metres
  const rgb = new Float32Array(MAXP * 3);
  const colAttr = new THREE.BufferAttribute(rgb, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('color', colAttr);
  const rodArcArr = new Float32Array(MAXP);
  const rodArcAttr = new THREE.BufferAttribute(rodArcArr, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aArc', rodArcAttr);
  const isFly = rod.kind === 'fly';
  const rodTint = isFly ? new THREE.Color(0xa6b642) : new THREE.Color(color).lerp(WHITE_C, 0.86);
  if (isFly && rod.group.parent) {
    // The fly mode adds its tube meshes before the rod line. Each tube's main
    // hairline and clear leader share a position buffer.
    const baseTint = new THREE.Color(color);
    for (const tube of rod.group.parent.children) {
      if (!tube.isMesh || !tube.material.color?.equals(baseTint) || !tube.material.emissive?.equals(baseTint)) continue;
      const [hair, leader] = tube.children;
      if (!hair?.isLine || !leader?.isLine || hair.geometry.attributes.position !== leader.geometry.attributes.position) continue;
      tube.material.color.copy(rodTint);
      tube.material.emissive.copy(rodTint);
      hair.material.color.copy(rodTint);
      hair.material.opacity = 0.88;
    }
  }
  const rodLineMat = new THREE.LineBasicMaterial({ color: rodTint, vertexColors: true, transparent: true, opacity });
  if (!isFly) enhanceWetBraidLineMaterial(rodLineMat, 'rod');
  else enhanceWetMonoLineMaterial(rodLineMat, 'flyrod');
  const mesh = new THREE.Line(geo, rodLineMat);
  mesh.frustumCulled = false;
  mesh.layers.set(1);                 // like the hardware: not in the water's mirror
  rod.group.add(mesh);
  rod.guideLine.visible = false;
  rod.guideLine.userData.keepHidden = true;
  const ring = new THREE.Vector3(), ringCenter = new THREE.Vector3(), exit = new THREE.Vector3(), GS = new THREE.Vector3();
  const coneAxis = new THREE.Vector3(), coneE1 = new THREE.Vector3(), coneE2 = new THREE.Vector3(), coneSpool = new THREE.Vector3(), coneRel = new THREE.Vector3();
  const coneNextDir = new THREE.Vector3(), coneTangDelta = new THREE.Vector3(), rlExitDir = new THREE.Vector3(0, -1, 0);
  const rodCumArc = new Float32Array(MAXP);
  const pts = [];
  const tmp = Array.from({ length: 12 }, () => new THREE.Vector3());
  // Pre-allocated Zero-GC pools for per-frame guide, hand-capsule, conical-helix & SiC fillet solving
  const HAND_SIDES = ['right', 'left'];
  const coarsePool = Array.from({ length: 40 }, () => new THREE.Vector3());
  let coarseUsed = 0;
  const takeCoarse = () => (coarseUsed < coarsePool.length ? coarsePool[coarseUsed++] : (coarsePool[coarseUsed++] = new THREE.Vector3()));
  const handJointPool = Array.from({ length: 64 }, () => new THREE.Vector3());
  const capPool = Array.from({ length: 56 }, () => ({ a: null, b: null, r: 0 }));
  let capCount = 0;
  const fistPool = [{ c: new THREE.Vector3(), r: 0 }, { c: new THREE.Vector3(), r: 0 }];
  let fistCount = 0;
  const spinConeState = { active: false, z0: 0, z1: 0, r0: 0, r1: 0, phi0: 0, twist: 0, balloon: 0 };
  const spanVecPool = Array.from({ length: MAXP }, () => new THREE.Vector3());
  let spanVecUsed = 0;
  const takeSpanVec = () => (spanVecUsed < spanVecPool.length ? spanVecPool[spanVecUsed++] : (spanVecPool[spanVecUsed++] = new THREE.Vector3()));
  const outVecPool = Array.from({ length: MAXP + 32 }, () => new THREE.Vector3());
  let outVecUsed = 0;
  const takeOutVec = () => (outVecUsed < outVecPool.length ? outVecPool[outVecUsed++] : (outVecPool[outVecUsed++] = new THREE.Vector3()));
  const rawOut = [];
  const coneSpan = [];
  const spanPts = [];
  const spanHeld = new Uint8Array(128);
  const pathOut = [];

  // the blank's radius per station, read from its own mesh (ring i, first vertex vs the axis)
  const bpos = rod.mesh && rod.mesh.geometry ? rod.mesh.geometry.attributes.position : null;
  const segs = rod.P.length - 1, radial = bpos ? Math.round(bpos.count / (segs + 1)) : 0;
  const blankR = new Float32Array(Math.max(2, segs + 2));
  const blankRValid = new Uint8Array(Math.max(2, segs + 2));
  let cachedBend = NaN;
  // where the line leaves the reel is the reel's own business (the line roller as it rides round
  // with the rotor, the spool lip with the bail open, the level-wind, the drum's face): the rod
  // puts that point at the head of its guide line, and this follows it.
  const reel = rod.reel;
  const handBones = (side) => {
    const a = game.arms && game.arms[side];
    if (!a || !a.group.visible) return null;
    if (!a._lineBones) { const b = {}; a.hand.group.traverse((o) => { if (o.isBone) b[o.name] = o; }); if (Object.keys(b).length) a._lineBones = b; else return null; }
    return a;
  };
  let lineSideNow = null;
  function gatherHands() {
    capCount = 0;
    let hjUsed = 0;
    // the hand that holds the line (a fly caster's line hand) is not an obstacle: the line runs
    // through its fingers by design. Everything else the line must go round.
    let lineSide = null;
    if (rod.lineVia) {
      let bd = 1e9;
      for (let si = 0; si < 2; si++) {
        const side = HAND_SIDES[si];
        const a = handBones(side); if (!a) continue;
        const d = a.hand.group.getWorldPosition(T0).distanceTo(rod.lineVia);
        if (d < bd) { bd = d; lineSide = side; }
      }
    }
    lineSideNow = lineSide;
    for (let si = 0; si < 2; si++) {
      const side = HAND_SIDES[si];
      if (side === lineSide) continue;
      const a = handBones(side);
      if (!a) continue;
      a.hand.group.updateMatrixWorld(true);
      const sc = a.hand.group.scale.x || 1;
      for (let fi = 0; fi < FINGERS.length; fi++) {
        const f = FINGERS[fi];
        let prev = null, pr = 0;
        for (let k = 0; k < JOINTS.length; k++) {
          const b = a._lineBones[f + '-' + JOINTS[k]];
          if (!b) continue;
          const p = b.getWorldPosition(handJointPool[hjUsed++]);
          const r = JR[k] * sc;
          if (prev && capCount < capPool.length) {
            const cp = capPool[capCount++];
            cp.a = prev; cp.b = p; cp.r = Math.max(r, pr) * 0.95;
          }
          prev = p; pr = r;
        }
      }
    }
  }
  /* the fist as one convex ball per hand: a point squeezed between two fingers has nowhere to
     go, and the straight run between two pushed points can still cut a knuckle. The line runs
     past a gripping hand on the guide side of the blank, so a point inside the ball is lifted
     straight out along that side — a convex push, which the chords between points also clear. */
  function gatherFists() {
    fistCount = 0;
    for (let si = 0; si < 2; si++) {
      const side = HAND_SIDES[si];
      const a = handBones(side);
      if (!a || side === lineSideNow) continue;
      const B = a._lineBones;
      const fist = fistPool[fistCount];
      const c = fist.c.set(0, 0, 0);
      let n = 0;
      for (let fi = 0; fi < FINGERS.length; fi++) {
        const b = B[FINGERS[fi] + '-phalanx-proximal'];
        if (b) { c.add(b.getWorldPosition(T0)); n++; }
      }
      if (!n) continue;
      c.multiplyScalar(1 / n);
      if (B.wrist) c.lerp(B.wrist.getWorldPosition(T0), 0.25);
      let r = 0;
      for (let fi = 0; fi < FINGERS.length; fi++) {
        const f = FINGERS[fi];
        for (let ji = 0; ji < JOINTS.length; ji++) {
          const b = B[f + '-' + JOINTS[ji]];
          if (b) r = Math.max(r, c.distanceTo(b.getWorldPosition(T0)));
        }
      }
      fist.r = r * 0.92 + 0.004;
      fistCount++;
    }
  }
  const FD = new THREE.Vector3();
  function pushOutOfFists(q, side) {
    let hit = false;
    for (let fi = 0; fi < fistCount; fi++) {
      const f = fistPool[fi];
      const d = FD.subVectors(q, f.c);
      if (d.lengthSq() >= f.r * f.r) continue;
      // along the guide side: solve |d + t·side| = r for t > 0
      const b = d.dot(side), cc = d.lengthSq() - f.r * f.r;
      const t = -b + Math.sqrt(Math.max(0, b * b - cc));
      q.addScaledVector(side, t + 0.001);
      hit = true;
    }
    return hit;
  }
  function pushOutOfHands(q) {
    let hit = false;
    for (let it = 0; it < 3; it++) {
      for (let ci = 0; ci < capCount; ci++) {
        const c = capPool[ci];
        const ab = tmp[0].subVectors(c.b, c.a), t = clamp(tmp[1].subVectors(q, c.a).dot(ab) / Math.max(1e-12, ab.lengthSq()));
        const cp = tmp[2].copy(c.a).addScaledVector(ab, t);
        const d = q.distanceTo(cp), need = c.r + 0.0012;
        if (d < need) {
          if (d < 1e-6) q.y += need; else q.sub(cp).multiplyScalar(need / d).add(cp);
          hit = true;
        }
      }
    }
    return hit;
  }
  function blankRadiusAtIdx(k) {
    if (!blankRValid[k]) {
      const vx = bpos.getX(k * radial) - rod.P[k].x;
      const vy = bpos.getY(k * radial) - rod.P[k].y;
      const vz = bpos.getZ(k * radial) - rod.P[k].z;
      blankR[k] = Math.hypot(vx, vy, vz);
      blankRValid[k] = 1;
    }
    return blankR[k];
  }
  function radiusAt(st) {
    if (!bpos) return 0.004;
    const i = Math.min(segs, Math.max(0, Math.floor(st))), j = Math.min(segs, i + 1), f = st - i;
    return blankRadiusAtIdx(i) * (1 - f) + blankRadiusAtIdx(j) * f;
  }
  /* nearest blank station to q (index along rod.P, fraction) and the push-out */
  function pushOutOfBlank(q) {
    const P = rod.P;
    let bi = 0, bd = 1e9;
    for (let i = 0; i < P.length; i += 2) { const d = P[i].distanceToSquared(q); if (d < bd) { bd = d; bi = i; } }
    const i0 = Math.max(0, bi - 2), i1 = Math.min(P.length - 1, bi + 2);
    let best = null, bt = 0, bseg = 0; bd = 1e9;
    for (let i = i0; i < i1; i++) {
      const ab = tmp[3].subVectors(P[i + 1], P[i]);
      const t = clamp(tmp[4].subVectors(q, P[i]).dot(ab) / Math.max(1e-12, ab.lengthSq()));
      const cp = tmp[5].copy(P[i]).addScaledVector(ab, t);
      const d = cp.distanceToSquared(q);
      if (d < bd) { bd = d; best = tmp[6].copy(cp); bt = t; bseg = i; }
    }
    if (!best) return false;
    const st = bseg + bt;
    if (st <= 0.01 * segs) return false;               // the butt end: the reel seat area, not blank
    const r = radiusAt(st) + 0.0009;
    const d = Math.sqrt(bd);
    if (d >= r) return false;
    if (d < 1e-7) return false;
    q.sub(best).multiplyScalar(r / d).add(best);
    return true;
  }
  let drawnCount = 0;
  function paintRodColors(Lout) {
    const m = drawnCount;
    if (m <= 0) return;
    const gLen = rl.guideLen || 0;
    if (isFly) {
      for (let i = 0; i < m; i++) {
        rodArcArr[i] = Lout + (gLen - rodCumArc[i]);
        rgb[i * 3] = 0.96; rgb[i * 3 + 1] = 0.97; rgb[i * 3 + 2] = 0.92;
      }
    } else {
      for (let i = 0; i < m; i++) {
        // Exact continuity with water line: at tip-top (i = m-1), rodCumArc = gLen -> s = Lout;
        // moving back down the blank toward the reel (i -> 0), s grows to Lout + gLen.
        const sFromEnd = Lout + (gLen - rodCumArc[i]);
        rodArcArr[i] = sFromEnd;
        bandOf(sFromEnd, rgb, i * 3);
      }
    }
    colAttr.needsUpdate = true;
    rodArcAttr.needsUpdate = true;
    if (reel && reel.syncLineColor) reel.syncLineColor(Lout + gLen, Lout);
  }

  const rl = {
    mesh, ring, exit, rod, reel, points: pts, handHits: 0, blankHits: 0, guideLen: 0,
    _syncedL: null, _tension: 0, _exitDir: rlExitDir, _hasExitDir: false,
    syncRingFromRod() {
      const gp = rod.guideLine && rod.guideLine.geometry && rod.guideLine.geometry.attributes.position;
      const n = gp ? gp.count : 0;
      if (!reel || !n) { if (rod.tipPos) ring.copy(rod.tipPos); return; }
      ringCenter.fromBufferAttribute(gp, n - 1);
      const tipHole = rod.tipRingHole || 0.0011;
      if (rl._hasExitDir) ring.copy(ringCenter).addScaledVector(rlExitDir, tipHole * 0.72);
      else ring.copy(ringCenter);
    },
    syncFromLine(L, tension = 0, exitDir = null) {
      rl._syncedL = L;
      rl._tension = tension;
      if (exitDir && Number.isFinite(exitDir.x + exitDir.y + exitDir.z) && exitDir.lengthSq() > 1e-8) {
        rlExitDir.copy(exitDir).normalize();
        rl._hasExitDir = true;
      }
      paintRodColors(L);
    },
    update() {
      const gp = rod.guideLine.geometry.attributes.position;
      const n = gp.count;
      // a pole has no guides: the line is tied to the connector at the tip
      if (!reel || !n) { ring.copy(rod.tipPos); drawnCount = 0; geo.setDrawRange(0, 0); return; }
      ringCenter.fromBufferAttribute(gp, n - 1);
      const tipHole = rod.tipRingHole || 0.0011;
      if (rl._hasExitDir) ring.copy(ringCenter).addScaledVector(rlExitDir, tipHole * 0.72);
      else ring.copy(ringCenter);
      if (rod.bend !== cachedBend) {
        blankRValid.fill(0);
        cachedBend = rod.bend;
      }
      exit.fromBufferAttribute(gp, 0);
      // the coarse path: exit -> [lineVia] -> G_0 (stripper guide) -> G_1 .. G_{k-1} -> tip-top ringCenter
      pts.length = 0;
      coarseUsed = 0;
      spanVecUsed = 0;
      outVecUsed = 0;
      pts.push(takeCoarse().copy(exit));
      if (rod.lineVia) pts.push(takeCoarse().copy(rod.lineVia));
      // a fly line is trapped against the cork under the rod hand's index finger before it reaches
      // the line hand: the second via point makes it run there instead of straight to the guides
      const via2 = rod.lineVia2 ? takeCoarse().copy(rod.lineVia2) : null;
      if (via2) pts.push(via2);
      for (let i = 2; i < n; i++) pts.push(takeCoarse().fromBufferAttribute(gp, i));
      pts[pts.length - 1].copy(ringCenter);

      gatherHands();
      gatherFists();
      // the guide side of the blank: where the line must pass a hand (down on spinning, up on casting)
      const gside = GS.set(0, 1, 0).addScaledVector(rod.axis, -rod.axis.y);
      if (gside.lengthSq() < 1e-8) gside.set(0, 0, 1);
      gside.normalize(); if (!rod.guidesUp) gside.negate();

      // G_0 on a spinning rod takes the choked end of the rotating reel-to-stripper spiral cone.
      const firstGuide = (rod.lineVia ? 1 : 0) + (rod.lineVia2 ? 1 : 0) + 1;
      const isSpinCone = reel.kind === 'spin' && !rod.lineVia && pts.length > firstGuide + 1;
      const gHoles = rod.guideHoles || null;
      spinConeState.active = false;

      if (isSpinCone) {
        const g0Center = pts[firstGuide];
        if (reel.spoolFrontWorld) reel.spoolFrontWorld(coneSpool);
        else reel.group.getWorldPosition(coneSpool);
        coneAxis.subVectors(g0Center, coneSpool);
        const axLen = coneAxis.length();
        if (axLen > 0.03) {
          coneAxis.multiplyScalar(1 / axLen);
          coneE1.copy(gside).addScaledVector(coneAxis, -gside.dot(coneAxis));
          if (coneE1.lengthSq() < 1e-6) coneE1.set(1, 0, 0).addScaledVector(coneAxis, -coneAxis.x);
          coneE1.normalize();
          coneE2.crossVectors(coneAxis, coneE1).normalize();
          coneRel.subVectors(exit, coneSpool);
          const z0 = coneRel.dot(coneAxis);
          const rx0 = coneRel.dot(coneE1), ry0 = coneRel.dot(coneE2);
          const r0 = Math.hypot(rx0, ry0);
          const phi0 = r0 > 1e-5 ? Math.atan2(ry0, rx0) : (reel.conePhase ? reel.conePhase() : 0);
          const hole0 = (gHoles && gHoles[0]) || 0.0092;
          const act = reel.coneActivity ? reel.coneActivity() : 0;
          const open = !!reel.bailOpen;
          const tens = clamp(rl._tension || 0, 0, 1);
          // Choke radius inside the 1st Stripper Guide's SiC ring (never exceeds inner hole!)
          const r1 = hole0 * (open ? (0.26 + 0.34 * act) : (0.18 + 0.28 * act) * (1 - 0.6 * tens));
          // Conical helix twist ONLY between reel and 1st Stripper Guide; choked C1-smoothly to zero at G_0
          const twist = open ? (0.35 + 2.15 * act) * Math.PI : (0.12 + 1.08 * act * (1 - 0.5 * tens)) * Math.PI;
          const balloon = open ? (0.0025 + 0.0080 * act) : (0.0030 * act * (1 - 0.6 * tens));
          const phi1 = phi0 - twist;
          pts[firstGuide].copy(g0Center)
            .addScaledVector(coneE1, Math.cos(phi1) * r1)
            .addScaledVector(coneE2, Math.sin(phi1) * r1);
          spinConeState.active = true;
          spinConeState.z0 = z0; spinConeState.z1 = axLen;
          spinConeState.r0 = r0; spinConeState.r1 = r1;
          spinConeState.phi0 = phi0; spinConeState.twist = twist; spinConeState.balloon = balloon;
        }
      }

      // Load seats the line against the blank-side SiC rim on top-mounted guides
      // and the lower rim on under-slung guides. The spiral ends at the stripper.
      if (gHoles) {
        const seat = (rod.guidesUp ? -1 : 1) * 0.32 * clamp(rl._tension || 0, 0.2, 1);
        for (let gi = (isSpinCone ? 1 : 0); gi < gHoles.length; gi++) {
          const pIdx = firstGuide + gi;
          if (pIdx >= pts.length - 1) break;
          pts[pIdx].addScaledVector(gside, gHoles[gi] * seat);
        }
      }
      if (spinConeState.active && firstGuide + 1 < pts.length) {
        coneNextDir.subVectors(pts[firstGuide + 1], pts[firstGuide]);
        if (coneNextDir.lengthSq() > 1e-8) coneNextDir.normalize();
        else coneNextDir.copy(coneAxis);
      }

      // refine: subdivide each span, push out of hands (reel → first guide) and the blank
      rawOut.length = 0;
      rawOut.push(pts[0]);
      rl.handHits = 0; rl.blankHits = 0;
      for (let s = 0; s + 1 < pts.length; s++) {
        const a = pts[s], b = pts[s + 1];
        const len = a.distanceTo(b);
        const nearHands = s < firstGuide;
        if (s === 0 && spinConeState.active) {
          // Spinning reel -> 1st Stripper Guide: C1-choked conical helix aligned into G_0 -> G_1
          const k = 44;
          const z0 = spinConeState.z0, dz = spinConeState.z1 - z0;
          const r0 = spinConeState.r0, r1 = spinConeState.r1;
          const phi0 = spinConeState.phi0, twist = spinConeState.twist, balloon = spinConeState.balloon;
          coneTangDelta.subVectors(coneNextDir, coneAxis).multiplyScalar(dz * 0.65);
          coneSpan.length = 0;
          coneSpan.push(a);
          let coneHit = false;
          for (let j = 1; j < k; j++) {
            const u = j / k;
            const z = z0 + dz * u;
            // Smooth decay with zero radial & angular derivative at u = 1 (eliminates kink at G_0)
            const decay = Math.pow(1 - u, 1.65);
            const bulge = Math.pow(Math.sin(Math.PI * u), 1.6) * balloon;
            const rEnv = r0 * decay + r1 * (1 - decay) + bulge;
            const phi = phi0 - twist * (1 - Math.pow(1 - u, 1.75));
            const h11 = u * u * (u - 1);
            const q = takeSpanVec().copy(coneSpool)
              .addScaledVector(coneAxis, z)
              .addScaledVector(coneE1, Math.cos(phi) * rEnv)
              .addScaledVector(coneE2, Math.sin(phi) * rEnv)
              .addScaledVector(coneTangDelta, h11);
            if (pushOutOfFists(q, gside)) { rl.handHits++; coneHit = true; }
            if (capCount && pushOutOfHands(q)) { rl.handHits++; coneHit = true; }
            if (pushOutOfBlank(q)) { rl.blankHits++; coneHit = true; }
            coneSpan.push(q);
          }
          coneSpan.push(b);
          if (coneHit) {
            for (let pass = 0; pass < 2; pass++) {
              for (let j = 1; j < k; j++) {
                tmp[7].copy(coneSpan[j - 1]).add(coneSpan[j + 1]).multiplyScalar(0.5);
                coneSpan[j].lerp(tmp[7], 0.35);
                pushOutOfFists(coneSpan[j], gside);
                if (capCount) pushOutOfHands(coneSpan[j]);
                pushOutOfBlank(coneSpan[j]);
              }
            }
          }
          for (let j = 1; j <= k; j++) rawOut.push(coneSpan[j]);
          continue;
        }

        // fine steps past the hands (a finger is 16 mm across), moderate along curved blank spans
        const k = nearHands
          ? Math.min(84, Math.max(1, Math.ceil(len / 0.006)))
          : Math.min(22, Math.max(1, Math.ceil(len / 0.018)));
        if (k <= 1) { rawOut.push(b); continue; }

        spanPts.length = 0;
        spanPts.push(a);
        spanHeld[0] = 1;
        let spanMoved = false;
        for (let j = 1; j < k; j++) {
          const q = takeSpanVec().lerpVectors(a, b, j / k);
          const held = (rod.lineVia && q.distanceTo(rod.lineVia) < 0.035) || (via2 && q.distanceTo(via2) < 0.03);
          if (nearHands && !held && pushOutOfFists(q, gside)) { rl.handHits++; spanMoved = true; }
          if (nearHands && capCount && !held && pushOutOfHands(q)) { rl.handHits++; spanMoved = true; }
          if (pushOutOfBlank(q)) { rl.blankHits++; spanMoved = true; }
          spanPts.push(q);
          spanHeld[j] = held ? 1 : 0;
        }
        spanPts.push(b);
        spanHeld[k] = 1;

        if (spanMoved) {
          // Relax sharp knuckle/blank push-out corners while maintaining obstacle clearance
          const passes = nearHands ? 3 : 2;
          for (let pass = 0; pass < passes; pass++) {
            for (let j = 1; j < k; j++) {
              if (spanHeld[j]) continue;
              tmp[7].subVectors(spanPts[j], spanPts[j - 1]);
              tmp[8].subVectors(spanPts[j + 1], spanPts[j]);
              const l0 = tmp[7].length(), l1 = tmp[8].length();
              if (l0 > 1e-6 && l1 > 1e-6 && tmp[7].dot(tmp[8]) / (l0 * l1) < 0.94) {
                tmp[9].copy(spanPts[j - 1]).add(spanPts[j + 1]).multiplyScalar(0.5);
                spanPts[j].lerp(tmp[9], 0.42);
                if (nearHands) {
                  pushOutOfFists(spanPts[j], gside);
                  if (capCount) pushOutOfHands(spanPts[j]);
                }
                pushOutOfBlank(spanPts[j]);
              }
            }
          }
          for (let j = 1; j <= k; j++) rawOut.push(spanPts[j]);
        } else {
          // Straight taut segment between guides: keep clean endpoints for SiC ring filleting
          rawOut.push(b);
        }
      }

      // Smooth 3-point quadratic Bezier micro-fillet across loaded running guide rings so bent
      // rods show natural ceramic-insert rounding instead of polygonal guide corners
      pathOut.length = 0;
      pathOut.push(rawOut[0]);
      for (let i = 1; i < rawOut.length - 1; i++) {
        const prev = rawOut[i - 1], curr = rawOut[i], next = rawOut[i + 1];
        const held = (rod.lineVia && curr.distanceTo(rod.lineVia) < 0.02) || (via2 && curr.distanceTo(via2) < 0.02);
        tmp[7].subVectors(curr, prev);
        tmp[8].subVectors(next, curr);
        const l0 = tmp[7].length(), l1 = tmp[8].length();
        if (!held && l0 > 0.012 && l1 > 0.012) {
          const cosAng = tmp[7].dot(tmp[8]) / (l0 * l1);
          if (cosAng < 0.994) {
            const rBev = Math.min(0.0038, l0 * 0.22, l1 * 0.22);
            const pA = takeOutVec().copy(curr).addScaledVector(tmp[7], -rBev / l0);
            const pB = takeOutVec().copy(curr).addScaledVector(tmp[8], rBev / l1);
            const pM = takeOutVec().copy(pA).add(pB).multiplyScalar(0.25).addScaledVector(curr, 0.5);
            pathOut.push(pA, pM, pB);
            continue;
          }
        }
        pathOut.push(curr);
      }
      if (rawOut.length > 1) pathOut.push(rawOut[rawOut.length - 1]);

      // Tip-Top SiC ceramic lip exit transition: convex quadratic Bezier (pStart -> ringCenter -> ring)
      // seated against the inner SiC torus rim in the pull direction, giving inflection-free G1 continuity
      if (rl._hasExitDir && pathOut.length >= 2) {
        pathOut.pop(); // remove ringCenter placeholder
        const rFillet = tipHole * 0.72;
        while (pathOut.length > 1 && pathOut[pathOut.length - 1].distanceTo(ringCenter) < rFillet * 1.5) pathOut.pop();
        const pPrev = pathOut[pathOut.length - 1];
        tmp[7].subVectors(ringCenter, pPrev);
        const segL = tmp[7].length();
        if (segL > rFillet * 1.5) {
          const dIn = tmp[7].multiplyScalar(1 / segL);
          const cosTip = dIn.dot(rlExitDir);
          if (cosTip < 0.998) {
            const pStart = takeOutVec().copy(ringCenter).addScaledVector(dIn, -rFillet);
            const ctrl = tmp[10].copy(ringCenter);
            if (cosTip < -0.5) ctrl.addScaledVector(gside, rFillet * 0.65 * clamp(-0.5 - cosTip, 0, 1));
            pathOut.push(pStart);
            const steps = 8;
            for (let j = 1; j < steps; j++) {
              const u = j / steps, om = 1 - u;
              const q = takeOutVec().set(0, 0, 0)
                .addScaledVector(pStart, om * om)
                .addScaledVector(ctrl, 2 * om * u)
                .addScaledVector(ring, u * u);
              pathOut.push(q);
            }
          }
        }
        pathOut.push(takeOutVec().copy(ring));
      } else if (pathOut.length >= 1) {
        pathOut[pathOut.length - 1] = takeOutVec().copy(ring);
      }

      const m = Math.min(MAXP, pathOut.length);
      if (m > 0 && pathOut.length > MAXP) pathOut[m - 1] = takeOutVec().copy(ring);
      drawnCount = m;
      let arc = 0;
      rodCumArc[0] = 0;
      for (let i = 0; i < m; i++) {
        pos[i * 3] = pathOut[i].x; pos[i * 3 + 1] = pathOut[i].y; pos[i * 3 + 2] = pathOut[i].z;
        if (i) {
          arc += pathOut[i].distanceTo(pathOut[i - 1]);
          rodCumArc[i] = arc;
        }
      }
      rl.guideLen = arc;
      if (reel) reel._guideLen = arc;
      const Lout = rl._syncedL != null ? rl._syncedL : ((reel && reel.log && reel.log.out) || 0);
      paintRodColors(Lout);
      geo.setDrawRange(0, m);
      geo.attributes.position.needsUpdate = true;
      rl.path = pathOut;
    }
  };
  ring._rodLine = rl;
  rod._rodLine = rl;
  if (reel) reel._rodLine = rl;
  mesh.onBeforeRender = () => rl.update();
  return rl;
}

/* Solid tops near the angler (platforms, jetties, rock ledges, decks that do not move), for
   line contact: game.surfacesBelow() raycasts, cached on a 5 cm grid (the world does not move).
   (x, z, y) → the top surface a point at height y is inside of (within `depth` under it), or null. */
export function solidTopSampler(game, { cell = 0.1, depth = 0.35, from = 3, near = 9, budget = 8 } = {}) {
  const cache = new Map();
  const spot = game.spot;
  let frame = -1, spent = 0;
  return (x, z, y) => {
    if (!game.surfacesBelow || game.spot !== spot) return null;
    // only near the angler: the bank, the platform and the rocks at your feet are what a line
    // lies on; out in the swim it is over open water
    const c = game.camera && game.camera.position;
    if (c && (x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) > near * near) return null;
    const ix = Math.round(x / cell), iz = Math.round(z / cell);
    const key = ix * 100003 + iz;
    let tops = cache.get(key);
    if (!tops) {
      // a few fresh rays per frame: the rest of the line uses what is already known (the world
      // does not move, so a cell's answer keeps)
      if (game.time !== frame) { frame = game.time; spent = 0; }
      if (spent++ > budget) return null;
      const eyeY = c ? c.y : 2;
      tops = game.surfacesBelow(ix * cell, iz * cell, eyeY + from, from + 6);
      if (tops.length > 4) tops.length = 4;
      if (cache.size > 40000) cache.clear();
      cache.set(key, tops);
    }
    for (let ti = 0; ti < tops.length; ti++) {
      const t = tops[ti];
      if (y < t && y > t - depth) return t;
    }
    return null;
  };
}

/* Colliders from a group of props in the water (structure: stumps, rocks, timber): instanced
   rocks become spheres, long meshes capsules along their long axis, compact ones spheres.
   Foliage (alpha-tested or transparent) is soft: the line goes through weed. */
/* (maxR: a clump of blades, a pad field or a wide scatter is something the line passes by, not
   a rock it wraps round; anything bigger than a boulder's half-width is left out) */
export function collidersFrom(group, { shrink = 0.8, maxR = 0.45 } = {}) {
  const out = [];
  if (!group) return out;
  group.updateMatrixWorld(true);
  const m = new THREE.Matrix4(), bb = new THREE.Box3(), sz = new THREE.Vector3(), c = new THREE.Vector3();
  const ax = new THREE.Vector3(), ls = new THREE.Vector3(), lc = new THREE.Vector3();
  group.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const mt = Array.isArray(o.material) ? o.material[0] : o.material;
    if (mt && (mt.transparent || mt.alphaTest > 0 || mt.alphaMap)) return;
    const g = o.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    if (o.isInstancedMesh) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      if (g.boundingSphere.radius < 0.05) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m); m.premultiply(o.matrixWorld);
        bb.copy(g.boundingBox).applyMatrix4(m);
        bb.getCenter(c); bb.getSize(sz);
        const r = Math.min(sz.x, sz.z) * 0.5 * shrink;
        if (r < 0.04 || r > maxR) continue;
        out.push({ c: c.clone(), r });
      }
      return;
    }
    bb.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
    bb.getCenter(c); bb.getSize(sz);
    const big = Math.max(sz.x, sz.y, sz.z);
    if (big < 0.05) return;
    const sMin = Math.min(sz.x, sz.y, sz.z);
    const sMid = (sz.x + sz.y + sz.z) - big - sMin;
    if (big > sMid * 2.2) {
      // a long thing: a capsule from end to end along its long local axis
      const lb = g.boundingBox;
      lb.getSize(ls);
      lb.getCenter(lc);
      if (ls.x >= ls.y && ls.x >= ls.z) ax.set(ls.x / 2, 0, 0); else if (ls.y >= ls.z) ax.set(0, ls.y / 2, 0); else ax.set(0, 0, ls.z / 2);
      const a = lc.clone().sub(ax).applyMatrix4(o.matrixWorld), b = lc.clone().add(ax).applyMatrix4(o.matrixWorld);
      const rad = (sMin + sMid) * 0.25 * shrink;
      if (rad <= maxR) out.push({ a, b, r: Math.max(0.02, rad) });
    } else { const r = (sMin + sMid) * 0.25 * shrink; if (r <= maxR) out.push({ c: c.clone(), r }); }
  });
  return out;
}

/* When a state change moves the line's end (a fish handed to the net and gone, a rig coming back
   to the tip, another rod taken up), the drawn end slides to the new place over a third of a
   second instead of jumping there. Only on the frame the state changes: ordinary motion — a lure
   in flight, a fish swung in — is followed exactly. */
export function endEaser(dur = 0.35) {
  const from = new THREE.Vector3(), out = new THREE.Vector3(), last = new THREE.Vector3();
  let t = 1, primed = false;
  return {
    get active() { return t < 1; },
    step(target, dt, changed) {
      if (primed && changed && target.distanceTo(last) > 0.15) { from.copy(last); t = 0; }
      if (t < 1) {
        t = Math.min(1, t + dt / dur);
        const k = t * t * (3 - 2 * t);
        out.lerpVectors(from, target, k);
      } else out.copy(target);
      last.copy(out); primed = true;
      return out;
    },
    reset() { primed = false; t = 1; }
  };
}
