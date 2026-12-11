/* Clothing for the first-person angler: technical outdoor ripstop angling jacket & sun-hoodie
   sleeves with Velcro cinch cuffs, fold-normal maps, progressive forearm twist distribution,
   and trouser cloth tubes.

   Units: every cloth uv is in metres / 0.12 (u round the tube, v along it), so the micro-ripstop
   grid, the wrinkles and the stitches are one real size on every garment, short forearm or long leg. */

import * as THREE from 'three';
import { clamp, lerp } from './core_slimshi.js';
import { applyOptionalCustomStem } from './customtex_slimshi.js';

const customTexFallbackCache = new Map();
function ensureCustomFileMap(mat, stem, url, { repeat = [1, 1], srgb = true, onApply = null } = {}) {
  applyOptionalCustomStem(mat, 'map', stem, { repeat, srgb, onApply });
  if (typeof document === 'undefined' || typeof Image === 'undefined') return;
  let entry = customTexFallbackCache.get(url);
  if (!entry) {
    entry = { tex: null, cbs: [] };
    customTexFallbackCache.set(url, entry);
    new THREE.TextureLoader().load(url, (tex) => {
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeat[0], repeat[1]);
      tex.anisotropy = 8;
      tex.userData.shared = true;
      entry.tex = tex;
      for (const cb of entry.cbs) cb(tex);
      entry.cbs.length = 0;
    }, undefined, () => {});
  }
  const applyTex = (tex) => {
    if (!mat.map || mat.map.isCanvasTexture) {
      mat.map = tex;
      mat.needsUpdate = true;
      if (onApply) onApply(mat, tex);
    }
  };
  if (entry.tex) applyTex(entry.tex);
  else entry.cbs.push(applyTex);
}

/* Cloth right against the lens dissolves with an ordered dither instead of filling the screen. */
export function nearFade(m, extra = null, near = 0.1, far = 0.17, key = '') {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFadeW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvFadeW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vFadeW;
      float bayer4(vec2 p) { ivec2 q = ivec2(mod(p, 4.0)); int i = q.x + q.y * 4;
        int b[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(b[i]) + 0.5) / 16.0; }`)
      .replace('void main() {', `void main() {
      { float fd = distance(vFadeW, cameraPosition);
        float keep = smoothstep(${near.toFixed(3)}, ${far.toFixed(3)}, fd);
        if (keep < bayer4(gl_FragCoord.xy)) discard; }`);
    if (extra) extra(sh);
  };
  m.customProgramCacheKey = () => 'nearfade' + near + far + (extra ? 'x' + key : '');
  return m;
}

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function headlessDataTex(r = 220, g = 224, b = 222, srgb = true) {
  const data = new Uint8Array([r, g, b, 255, r, g, b, 255, r, g, b, 255, r, g, b, 255]);
  const t = new THREE.DataTexture(data, 2, 2);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/* ---------- procedural micro-ripstop technical shell texture ----------
   Neutral high-value albedo (~0.88) with crisp 2.4 mm ripstop reinforcing grid threads and fine
   nylon plain-weave yarns; tinted by material.color until an optional custom shell fabric streams in. */
const ripstopCache = {};
export function ripstopFabricTexture(kind = 'jacket') {
  if (ripstopCache[kind]) return ripstopCache[kind];
  if (typeof document === 'undefined') return (ripstopCache[kind] = headlessDataTex(226, 229, 227, true));
  const N = 512, R = rng(kind === 'trouser' ? 41 : 23);
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  g.fillStyle = '#e2e5e3';
  g.fillRect(0, 0, N, N);
  // Subtle organic DWR yarn variation
  const img = g.getImageData(0, 0, N, N), d = img.data;
  const step = kind === 'trouser' ? 16 : 12; // ~2.8 mm micro-ripstop grid over 0.12 m UV tile
  for (let y = 0; y < N; y++) {
    const ry = y % step;
    const ribY = ry === 0 ? 1.075 : ry === 1 ? 0.935 : 1.0;
    for (let x = 0; x < N; x++) {
      const rx = x % step;
      const ribX = rx === 0 ? 1.075 : rx === 1 ? 0.935 : 1.0;
      // Fine 0.5 mm micro-denier plain weave inside each ripstop cell
      const yarn = 1.0 + 0.024 * (((x >> 1) + (y >> 1)) % 2 === 0 ? 1 : -1);
      const grain = 0.985 + 0.03 * R();
      const v = clamp(226 * ribX * ribY * yarn * grain, 0, 255) | 0;
      const i = (y * N + x) * 4;
      d[i] = v; d[i + 1] = Math.min(255, (v * 1.01) | 0); d[i + 2] = v; d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.userData.shared = true;
  ripstopCache[kind] = t;
  return t;
}

/* ---------- a fold & micro-ripstop normal map ----------
   A tileable height field of soft articulated wrinkles (mostly running round the limb, plus subtle
   diagonal tension lines) over a crisp micro-ripstop weave; 512 px covers 0.24 m of cloth. */
const foldCache = {};
export function foldNormalTexture(kind = 'jacket') {
  if (foldCache[kind]) return foldCache[kind];
  if (typeof document === 'undefined') return (foldCache[kind] = headlessDataTex(128, 128, 255, false));
  const N = 512, h = new Float32Array(N * N), R = rng(kind === 'jacket' ? 7 : 19);
  const heavy = kind === 'trouser';
  const count = heavy ? 120 : 155;
  for (let k = 0; k < count; k++) {
    const cx = R() * N, cy = R() * N;
    const th = (R() - 0.5) * (R() < 0.25 ? 1.7 : 0.65);          // mostly round the limb
    const L = 30 + R() * (heavy ? 150 : 105), W = 2.5 + R() * (heavy ? 9 : 5.5);
    const A = (R() < 0.5 ? -1 : 1) * (0.36 + R() * 0.55);
    const c = Math.cos(th), s = Math.sin(th);
    const ex = Math.abs(c) * L / 2 + 3 * W, ey = Math.abs(s) * L / 2 + 3 * W;
    for (let y = Math.floor(cy - ey); y <= cy + ey; y++) for (let x = Math.floor(cx - ex); x <= cx + ex; x++) {
      const dx = x - cx, dy = y - cy;
      const a = dx * c + dy * s, b = -dx * s + dy * c;
      if (Math.abs(a) > L / 2) continue;
      const taper = Math.cos((a / L) * Math.PI);
      const v = A * taper * taper * Math.exp(-(b * b) / (W * W));
      h[(((y % N) + N) % N) * N + (((x % N) + N) % N)] += v;
    }
  }
  // Micro-ripstop grid & plain weave relief
  const rStep = heavy ? 18 : 14;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const wv = Math.sin((x / 2.5) * Math.PI) * Math.sin((y / 2.5) * Math.PI);
    const rx = (x % rStep) === 0 ? 1 : 0, ry = (y % rStep) === 0 ? 1 : 0;
    const rip = !heavy ? (rx + ry) * 0.042 : 0;
    h[y * N + x] += wv * (heavy ? 0.05 : 0.028) + rip;
  }
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N);
  const k = heavy ? 2.2 : 2.35;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const hx = h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)];
    const hy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
    let nx = -hx * k, ny = -hy * k, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * N + x) * 4;
    img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.5, 0.5); t.anisotropy = 8;
  t.userData.shared = true;
  foldCache[kind] = t;
  return t;
}

/* ---------- cloth materials ----------
   Technical outdoor DWR ripstop shell for jacket/sleeves (supporting optional customtex_slimshi.js
   shell map with procedural micro-ripstop fallback) and heavy canvas
   for waders/trousers, with double-stitched felled seams and articulated elbow/knee panels. */
const GLSL_NOISE = `
  float clh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float cln(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(clh(i), clh(i + vec2(1, 0)), f.x), mix(clh(i + vec2(0, 1)), clh(i + vec2(1, 1)), f.x), f.y); }`;
/* Shared lens near-fade band for the jacket sleeve, Velcro collar, strap & gasket (one pair -> one
   program each). Was 0.10..0.17 m, which ordered-dithered holes into the wrist edge whenever a hand
   was raised toward the face; the game camera's near plane is 0.03 m, so 0.06..0.11 m still dissolves
   cloth before it can fill the screen. */
export const SLEEVE_FADE_NEAR = 0.06, SLEEVE_FADE_FAR = 0.11;
export function clothMaterial({ color = 0x3b4844, sheenColor = 0x8ea09a, roughness = 0.74, sheen = 0.38, kind = 'jacket', marks = true,
  near = SLEEVE_FADE_NEAR, far = SLEEVE_FADE_FAR, thread = 0x7c867e, patch = 0x26302d, patchRough = 0.64, side = THREE.DoubleSide, normalScale = 0.68 } = {}) {
  const isTech = kind !== 'trouser';
  const baseColor = new THREE.Color(color);
  const customTint = baseColor.clone().lerp(new THREE.Color(0xffffff), 0.80);
  const m = new THREE.MeshPhysicalMaterial({
    color: baseColor,
    map: isTech ? ripstopFabricTexture(kind) : null,
    roughness,
    sheen,
    sheenRoughness: 0.58,
    sheenColor: new THREE.Color(sheenColor),
    clearcoat: isTech ? 0.06 : 0.0,
    clearcoatRoughness: 0.72,
    side,
    normalMap: foldNormalTexture(kind === 'trouser' ? 'trouser' : 'jacket'),
    vertexColors: marks
  });
  m.normalScale.set(normalScale, normalScale);
  if (isTech) {
    ensureCustomFileMap(m, 'outdoor_sleeve_fabric', './assets_slimshi/custom_slimshi/outdoor_sleeve_fabric_slimshi.jpg', {
      repeat: [1, 1],
      srgb: true,
      onApply: (mat) => { mat.color.copy(customTint); }
    });
  }
  const uThread = new THREE.Color(thread), uPatch = new THREE.Color(patch);
  nearFade(m, (sh) => {
    sh.uniforms.uThread = { value: uThread }; sh.uniforms.uPatch = { value: uPatch };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      varying vec2 vClothUv;${marks ? '\nattribute vec2 aMark; varying vec2 vMark;' : ''}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
      vClothUv = uv;${marks ? ' vMark = aMark;' : ''}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vClothUv; uniform vec3 uThread, uPatch; float cPatch = 0.0;${marks ? ' varying vec2 vMark;' : ''}
      ${GLSL_NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      // Inner lining: shaded but not a pitch-black void (0.16 read as a black cut-out at the cuff mouth)
      if (!gl_FrontFacing) { diffuseColor.rgb *= 0.42; }
      else {
        vec2 mm = vClothUv * 0.12;
        float mot = cln(mm * 14.0) * 0.6 + cln(mm * 46.0 + 7.0) * 0.4;
        diffuseColor.rgb *= 0.92 + 0.12 * mot;
        ${marks ? `
        float pd = vMark.x, sd = vMark.y;
        cPatch = smoothstep(-0.0005, 0.0005, pd);
        diffuseColor.rgb = mix(diffuseColor.rgb, uPatch * (0.92 + 0.12 * mot), cPatch);
        float dash = step(0.38, fract((mm.x + mm.y) / 0.0032));
        // Welded / twin-needle felled outdoor seam
        float groove = 1.0 - smoothstep(0.0, 0.0010, sd);
        float st = (1.0 - smoothstep(0.00028, 0.0007, abs(sd - 0.0038))) * dash;
        float pst = (1.0 - smoothstep(0.00028, 0.0007, abs(pd - 0.0042))) * dash;
        diffuseColor.rgb *= (1.0 - 0.38 * groove) * (1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.0012, abs(pd))));
        diffuseColor.rgb = mix(diffuseColor.rgb, uThread, max(st, pst) * 0.48);` : ''}
      }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(${roughness.toFixed(3)}, ${patchRough.toFixed(3)}, cPatch);`);
  }, near, far, kind + (marks ? 'm' : '') + roughness + patchRough + (isTech ? 'rip' : ''));
  return m;
}

/* ---------- a cloth tube: an articulated jacket sleeve or trouser leg ----------
   One continuous tube from the root (shoulder, hip) round the joint (elbow, knee) to the end
   (wrist above the carpal styloid, or ankle).
   Biomechanical forearm twist: when `tube.forearmUp` (distal dorsal normal) and `tube.foreTwist`
   (pronation/supination angle in radians) are set on a sleeve, the cross-section and seam twist
   progressively from 0% at the elbow to 100% at the distal wrist cuff, hiding the radioulnar
   crossover inside natural diagonal sleeve drape folds without ever kinking at the wrist. */
const UP = new THREE.Vector3(0, 1, 0);
const tq = new THREE.Quaternion(), tqTwist = new THREE.Quaternion();
export function clothTube(mat, o = {}) {
  const {
    r0 = 0.062, r1 = 0.053, r2 = 0.041, rings = 60, seg = 28,
    corner = 0.095, joint = 0.010, jointLen = 0.03, jointSpan = 0.075,
    stack = 0.0045, stackLen = 0.022, stackSpan = 0.09, bag = 0.008, twist = 0.0025,
    hem = [1.07, 1.0], lip = 0.033, endBack = 0.045, endLeg = 0.05,
    seamJ = 3, patch = null, stretch = 0.004, up0 = null,
    // Distal end fan. Wrist sleeves (the only callers passing `flat`) stay OPEN: the old cone closed the
    // cuff mouth right where the wrist passes through, slicing a jagged black disk into the skin.
    endCap = o.flat == null
  } = o;
  const RINGS = rings, SEG = seg, NR = RINGS + 1, ROLL = 3, rows = NR + ROLL;
  const capC = rows * (SEG + 1), topC = capC + 1, count = capC + 2;
  const pos = new Float32Array(count * 3), uv = new Float32Array(count * 2), col = new Float32Array(count * 3).fill(1);
  const mark = new Float32Array(count * 2).fill(1); for (let i = 0; i < count; i++) mark[i * 2] = -1;
  const idx = [];
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < SEG; j++) {
    const a = i * (SEG + 1) + j, b = a + SEG + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  if (endCap) for (let j = 0; j < SEG; j++) idx.push((rows - 1) * (SEG + 1) + j, capC, (rows - 1) * (SEG + 1) + j + 1);
  for (let j = 0; j < SEG; j++) idx.push(j, j + 1, topC);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aMark', new THREE.BufferAttribute(mark, 2).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.frustumCulled = false;

  const PATH = 96;
  const poly = Array.from({ length: PATH }, () => new THREE.Vector3());
  const P = Array.from({ length: NR }, () => new THREE.Vector3());
  const T = Array.from({ length: NR }, () => new THREE.Vector3());
  const RR = new Float32Array(rows), S = new Float32Array(NR);
  const N0 = new THREE.Vector3(), B0 = new THREE.Vector3(), Ntw = new THREE.Vector3(), Btw = new THREE.Vector3();
  const A1 = new THREE.Vector3(), A2 = new THREE.Vector3(), A3 = new THREE.Vector3(), END = new THREE.Vector3(), INS = new THREE.Vector3(), MID = new THREE.Vector3();
  const seed = Math.random() * 10;
  const T2 = Math.PI * 2;
  const tube = {
    mesh, end: new THREE.Vector3(), endDir: new THREE.Vector3(), endR: r2,
    handX: null, forearmUp: null, foreTwist: 0,
    /* s root, e joint, w end (wrist), up the body's up, hdir optional distal cuff tangent */
    set(s, e, w, up, hdir) {
      let np = 0;
      const push = (p) => { if (np < PATH) poly[np++].copy(p); };
      END.copy(w);
      if (hdir && endBack !== 0) END.addScaledVector(hdir, -endBack);
      const useMid = hdir && endLeg > 0.005;
      if (useMid) MID.copy(END).addScaledVector(hdir, -endLeg);
      const V4 = useMid ? [s, e, MID, END] : [s, e, END];
      const last = V4.length - 1;
      push(V4[0]);
      for (let i = 1; i <= last; i++) {
        if (i === last) { push(V4[i]); break; }
        const Ap = V4[i - 1], Q = V4[i], Bp = V4[i + 1];
        const la = Ap.distanceTo(Q), lb = Q.distanceTo(Bp);
        const d = Math.min(i === 1 ? Math.max(corner, r1 * 1.25) : 0.036, la * 0.45, lb * 0.45);
        if (d < 1e-3) { push(Q); continue; }
        A1.copy(Ap).sub(Q).normalize().multiplyScalar(d).add(Q);
        A2.copy(Bp).sub(Q).normalize().multiplyScalar(d).add(Q);
        push(A1);
        for (let k = 1; k < 6; k++) {
          const t = k / 6, mt = 1 - t;
          A3.copy(A1).multiplyScalar(mt * mt).addScaledVector(Q, 2 * t * mt).addScaledVector(A2, t * t);
          push(A3);
        }
        push(A2);
      }
      if (np < 2) return;
      let total = 0;
      const segL = new Float32Array(np);
      for (let i = 1; i < np; i++) { segL[i] = poly[i].distanceTo(poly[i - 1]); total += segL[i]; }
      if (!(total > 1e-5)) return;
      let si = 1, acc = 0;
      for (let i = 0; i < NR; i++) {
        const target = total * i / (NR - 1);
        while (si < np - 1 && acc + segL[si] < target) { acc += segL[si]; si++; }
        const f = segL[si] > 1e-9 ? (target - acc) / segL[si] : 0;
        P[i].lerpVectors(poly[si - 1], poly[si], clamp(f, 0, 1));
        S[i] = target;
      }
      for (let i = 0; i < NR; i++) T[i].subVectors(P[Math.min(NR - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
      let ie = 0, bd = 1e9;
      for (let i = 0; i < NR; i++) { const d = P[i].distanceToSquared(e); if (d < bd) { bd = d; ie = i; } }
      const sE = clamp(S[ie], total * 0.12, total * 0.88);
      const rAt = (sArc) => (sArc < sE ? lerp(r0, r1, sArc / sE) : lerp(r1, r2, Math.pow((sArc - sE) / Math.max(1e-5, total - sE), 0.88)));
      INS.subVectors(s, e).normalize().add(A3.subVectors(w, e).normalize());
      const bendK = clamp(INS.length() * 0.9, 0, 1);
      if (INS.lengthSq() > 1e-8) INS.normalize(); else INS.copy(o.front || UP).negate();
      const PD = A1.copy(INS).negate();
      if (o.front && bendK < 0.5) PD.lerp(o.front, 1 - bendK * 2).normalize();

      // Parallel-transport initial pass to measure exact twist needed to align distal frame with forearmUp
      N0.copy(up0 || up).addScaledVector(T[0], -(up0 || up).dot(T[0]));
      if (N0.lengthSq() < 1e-8) N0.set(1, 0, 0).addScaledVector(T[0], -T[0].x);
      N0.normalize();
      let endTwist = clamp(tube.foreTwist || 0, -1.48, 1.48);
      if (tube.forearmUp) {
        Ntw.copy(N0);
        for (let i = 1; i < NR; i++) { tq.setFromUnitVectors(T[i - 1], T[i]); Ntw.applyQuaternion(tq); }
        Btw.crossVectors(T[NR - 1], Ntw).normalize();
        const fUp = A2.copy(tube.forearmUp).addScaledVector(T[NR - 1], -tube.forearmUp.dot(T[NR - 1]));
        if (fUp.lengthSq() > 1e-6) {
          fUp.normalize();
          endTwist = clamp(Math.atan2(fUp.dot(Btw), fUp.dot(Ntw)), -1.52, 1.52);
        }
      }

      const hx = tube.handX || null;
      let lastN = Ntw, lastB = Btw;
      for (let i = 0; i < NR; i++) {
        if (i > 0) { tq.setFromUnitVectors(T[i - 1], T[i]); N0.applyQuaternion(tq); }
        const sArc = S[i];
        // Uniformly distribute forearm pronation/supination twist from elbow (sE) to wrist (total)
        const uFore = sArc > sE ? clamp((sArc - sE) / Math.max(1e-5, total - sE), 0, 1) : 0;
        const twSmooth = uFore * uFore * (3 - 2 * uFore) * 0.35 + uFore * 0.65;
        const phi = endTwist * twSmooth;
        if (Math.abs(phi) > 1e-5) {
          tqTwist.setFromAxisAngle(T[i], phi);
          Ntw.copy(N0).applyQuaternion(tqTwist);
        } else Ntw.copy(N0);
        Btw.crossVectors(T[i], Ntw).normalize();

        RR[i] = rAt(sArc);
        const dE = sArc - sE;
        const envE = Math.abs(dE) < jointSpan ? Math.pow(Math.cos((dE / jointSpan) * Math.PI * 0.5), 2) : 0;
        const fromEnd = total - sArc;
        const envC = fromEnd < stackSpan ? Math.sin((fromEnd / stackSpan) * Math.PI) * Math.min(1, fromEnd / 0.014) : 0;
        const envB = sArc < sE ? Math.sin((sArc / sE) * Math.PI) : 0;
        const pa = Math.atan2(PD.dot(Btw), PD.dot(Ntw));
        let ex = 0, exA = 0;
        if (hx && fromEnd < 0.085) {
          const uFlat = 1 - fromEnd / 0.085;
          ex = uFlat * uFlat * (o.flat || 0.17);
          exA = Math.atan2(hx.dot(Btw), hx.dot(Ntw));
        }
        const twistTension = Math.abs(endTwist) * 0.45;
        for (let j = 0; j <= SEG; j++) {
          const ang = (j / SEG) * T2, cx = Math.cos(ang), cy = Math.sin(ang);
          const dx = Ntw.x * cx + Btw.x * cy, dy = Ntw.y * cx + Btw.y * cy, dz = Ntw.z * cx + Btw.z * cy;
          const wIn = Math.max(0, dx * INS.x + dy * INS.y + dz * INS.z);
          const wOut = Math.max(0, -(dx * INS.x + dy * INS.y + dz * INS.z));
          const ridge = Math.sin(((dE + (ang - pa) * 0.012) / jointLen) * T2 + seed);
          let f = joint * envE * bendK * Math.pow(wIn, 1.2) * (0.35 + 0.65 * Math.abs(ridge)) * Math.sign(ridge);
          f -= stretch * envE * bendK * wOut;
          f += stack * (0.55 + 0.75 * bendK) * envC * Math.sin((fromEnd / stackLen) * T2 + Math.sin(ang * 2 + seed) * 0.8 + seed * 1.7) * (0.65 + 0.35 * Math.sin(ang * 3 + seed));
          f += bag * envB * Math.max(0, -dy) * (0.7 + 0.3 * Math.sin(ang * 3 + sArc * 30 + seed));
          // Diagonal forearm torsion folds respond naturally to pronation/supination
          f += twist * (1 + twistTension) * Math.sin(ang * 2 + sArc * 22 - endTwist * uFore * 1.6 + seed) * (sArc > sE ? 1 : 0.4);
          let pdist = -1;
          if (patch) {
            const da = Math.abs(((ang - pa + Math.PI * 3) % T2) - Math.PI) * RR[i];
            const qx = Math.abs(dE - patch.at) - patch.len + patch.round, qy = da - patch.wide + patch.round;
            pdist = patch.round - (Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0));
            if (pdist > 0) f += Math.min(pdist * 0.6, 0.0016);
          }
          let rr = RR[i] + f;
          if (ex) { const c2 = Math.cos(2 * (ang - exA)); rr *= 1 + ex * c2; }
          const k = (i * (SEG + 1) + j) * 3;
          pos[k] = P[i].x + dx * rr; pos[k + 1] = P[i].y + dy * rr; pos[k + 2] = P[i].z + dz * rr;
          const ao = 1 - Math.min(0.38, Math.max(0, -f) * 34) + Math.min(0.08, Math.max(0, f) * 9) - 0.11 * Math.max(0, -dy) - 0.18 * envE * bendK * wIn;
          col[k] = col[k + 1] = col[k + 2] = clamp(ao, 0.42, 1.06);
          const km = (i * (SEG + 1) + j) * 2;
          mark[km] = pdist;
          let dj = Math.abs(j - seamJ) % SEG; dj = Math.min(dj, SEG - dj);
          mark[km + 1] = dj * (T2 * RR[i] / SEG);
        }
      }
      for (let i = 0; i < NR; i++) for (let j = 0; j <= SEG; j++) {
        const k2 = (i * (SEG + 1) + j) * 2;
        uv[k2] = (j / SEG) * (T2 * RR[i]) / 0.12; uv[k2 + 1] = S[i] / 0.12;
      }
      const dEnd = T[NR - 1], rEnd = RR[NR - 1];
      const rollR = [rEnd * hem[0], rEnd * hem[1], lip], rollO = [0.004, 0.009, 0.012];
      const exEnd = hx ? (o.flat || 0.17) : 0, exA = hx ? Math.atan2(hx.dot(lastB), hx.dot(lastN)) : 0;
      for (let k = 0; k < ROLL; k++) {
        const i = NR + k;
        A2.copy(P[NR - 1]).addScaledVector(dEnd, rollO[k]);
        for (let j = 0; j <= SEG; j++) {
          const ang = (j / SEG) * T2, cx = Math.cos(ang), cy = Math.sin(ang);
          const rr = rollR[k] * (1 + exEnd * Math.cos(2 * (ang - exA)));
          const kk = (i * (SEG + 1) + j) * 3;
          pos[kk] = A2.x + (lastN.x * cx + lastB.x * cy) * rr;
          pos[kk + 1] = A2.y + (lastN.y * cx + lastB.y * cy) * rr;
          pos[kk + 2] = A2.z + (lastN.z * cx + lastB.z * cy) * rr;
          col[kk] = col[kk + 1] = col[kk + 2] = k === 0 ? 1.03 : 0.62;
          const ku = (i * (SEG + 1) + j) * 2;
          uv[ku] = (j / SEG) * (T2 * rr) / 0.12; uv[ku + 1] = (total + rollO[k]) / 0.12;
          mark[ku] = -1; mark[ku + 1] = 1;
        }
      }
      A1.copy(P[NR - 1]).addScaledVector(dEnd, -0.022);
      pos[capC * 3] = A1.x; pos[capC * 3 + 1] = A1.y; pos[capC * 3 + 2] = A1.z;
      A1.copy(P[0]).addScaledVector(T[0], -0.012);
      pos[topC * 3] = A1.x; pos[topC * 3 + 1] = A1.y; pos[topC * 3 + 2] = A1.z;
      for (const n of ['position', 'color', 'uv', 'aMark']) geo.attributes[n].needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      tube.end.copy(P[NR - 1]); tube.endDir.copy(dEnd); tube.endR = rEnd; tube.length = total; tube.bend = bendK;
    }
  };
  return tube;
}

/* ---------- Outdoor Technical Jacket Velcro Cuff (魔术贴收口袖箍) ----------
   Oriented in distal forearm frame (+Z toward hand, +Y dorsal, +X radial/ulnar):
   1. Tailored ripstop cuff band wrapping the wrist above the carpal styloid
   2. Molded matte TPU / Hypalon Velcro cinch strap tab wrapping from ulnar to radial-dorsal side
   3. Recessed dark neoprene inner storm seal so wrist flexion never exposes a gap. */
let cuffTpuMat = null, cuffGasketMat = null;
export function makeVelcroCuff(side = 1, shellMat = null) {
  if (!cuffTpuMat) {
    cuffTpuMat = nearFade(new THREE.MeshPhysicalMaterial({
      color: 0x202625, roughness: 0.62, metalness: 0.04, clearcoat: 0.15, clearcoatRoughness: 0.55
    }), null, SLEEVE_FADE_NEAR, SLEEVE_FADE_FAR, 'cufftpu');
    cuffGasketMat = nearFade(new THREE.MeshPhysicalMaterial({
      color: 0x181c1d, roughness: 0.85, sheen: 0.35, sheenColor: new THREE.Color(0x3a4244)
    }), null, SLEEVE_FADE_NEAR, SLEEVE_FADE_FAR, 'cuffgasket');
  }
  const grp = new THREE.Group();
  const bandMat = shellMat || cuffTpuMat;
  // Elliptical tailored cuff collar (wider across wrist than deep: sx = 35.5 mm, sy = 27.5 mm)
  const SEG = 36, ROWS = 6;
  const bPos = [], bUv = [], bCol = [], bMark = [], bIdx = [];
  for (let i = 0; i <= ROWS; i++) {
    const u = i / ROWS;
    const z = lerp(-0.030, 0.010, u);
    const crown = Math.sin(u * Math.PI) * 0.0014;
    const sx = lerp(0.0380, 0.0336, u) + crown;
    const sy = lerp(0.0304, 0.0260, u) + crown;
    for (let j = 0; j <= SEG; j++) {
      const a = (j / SEG) * Math.PI * 2;
      bPos.push(Math.cos(a) * sx, Math.sin(a) * sy + 0.002, z);
      bUv.push((j / SEG) * 2.0, (z + 0.03) / 0.12);
      const sh = i === 0 || i === ROWS ? 0.84 : 1.0;
      bCol.push(sh, sh, sh);
      // Topstitch lines 3 mm from front & rear edges of cuff collar
      const edgeD = Math.min(Math.abs(z - (-0.026)), Math.abs(z - 0.006));
      bMark.push(-1, edgeD + 0.0038);
    }
  }
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < SEG; j++) {
    const a = i * (SEG + 1) + j, b = a + SEG + 1;
    bIdx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
  bGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
  bGeo.setAttribute('color', new THREE.Float32BufferAttribute(bCol, 3));
  bGeo.setAttribute('aMark', new THREE.Float32BufferAttribute(bMark, 2));
  bGeo.setIndex(bIdx);
  bGeo.computeVertexNormals();
  const collar = new THREE.Mesh(bGeo, bandMat);
  collar.castShadow = true;
  grp.add(collar);

  // Molded Velcro cinch tab wrapping across the dorsal-outer aspect of the cuff
  const tabPts = [];
  const a0 = side > 0 ? Math.PI * 0.88 : Math.PI * 0.12;
  const a1 = side > 0 ? Math.PI * 0.18 : Math.PI * 0.82;
  const N = 16;
  const tPos = [], tIdx = [];
  const halfW = 0.0085, thick = 0.0020;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const a = lerp(a0, a1, u);
    // Taper slightly toward the rounded pull-tab tip
    const w = halfW * (u > 0.78 ? lerp(1, 0.68, (u - 0.78) / 0.22) : 1);
    const rLift = 0.0015 + (u > 0.85 ? 0.0008 : 0);
    const sx = 0.0362 + rLift, sy = 0.0286 + rLift;
    const cx = Math.cos(a) * sx, cy = Math.sin(a) * sy + 0.002;
    const nx = Math.cos(a), ny = Math.sin(a);
    const zMid = -0.0095;
    // Outer & inner ribbon vertices for solid 3D strap
    tPos.push(cx + nx * thick, cy + ny * thick, zMid - w);
    tPos.push(cx + nx * thick, cy + ny * thick, zMid + w);
    tPos.push(cx - nx * 0.0005, cy - ny * 0.0005, zMid - w);
    tPos.push(cx - nx * 0.0005, cy - ny * 0.0005, zMid + w);
    tabPts.push([cx, cy]);
  }
  for (let i = 0; i < N; i++) {
    const k = i * 4;
    // Top face, front edge, back edge
    tIdx.push(k, k + 1, k + 4, k + 4, k + 1, k + 5);
    tIdx.push(k + 1, k + 3, k + 5, k + 5, k + 3, k + 7);
    tIdx.push(k + 2, k, k + 6, k + 6, k, k + 4);
  }
  // End caps of Velcro strap
  tIdx.push(0, 2, 1, 1, 2, 3);
  const L = N * 4;
  tIdx.push(L, L + 1, L + 2, L + 2, L + 1, L + 3);
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
  tGeo.setIndex(tIdx);
  tGeo.computeVertexNormals();
  const strap = new THREE.Mesh(tGeo, cuffTpuMat);
  strap.castShadow = true;
  grp.add(strap);

  // Inner dark neoprene storm seal recessed inside the cuff mouth, tapering seamlessly onto glove/wrist.
  // Open at the hand end (the wrist passes through it); only the proximal end, deep inside the sleeve,
  // is closed - this is the single light-tight closure of the sleeve.
  const gGeo = ribbedCuff([
    [-0.030, 0.0332, 0.0258, 0.002],
    [-0.012, 0.0312, 0.0242, 0.0022],
    [0.005, 0.0282, 0.0212, 0.0032],
    [0.015, 0.0250, 0.0184, 0.0042],
    [0.021, 0.0238, 0.0174, 0.0046]
  ], { wales: 28, depth: 0.00022, sub: 2, capStart: true, capEnd: false });
  const seal = new THREE.Mesh(gGeo, cuffGasketMat);
  grp.add(seal);

  return grp;
}

/* ---------- knit rib ---------- */
let knitTex = null;
export function knitTexture() {
  if (knitTex) return knitTex;
  if (typeof document === 'undefined') return (knitTex = headlessDataTex(96, 96, 96, true));
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#2a2a2a'; g.fillRect(0, 0, 64, 64);
  const lobe = (x, y, rot, rx, ry, hi) => {
    g.save(); g.translate(x, y); g.rotate(rot);
    const gr = g.createRadialGradient(0, -ry * 0.3, 0, 0, 0, rx);
    gr.addColorStop(0, hi); gr.addColorStop(0.7, '#8a8a8a'); gr.addColorStop(1, 'rgba(40,40,40,0)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); g.fill(); g.restore();
  };
  for (let r = 0; r < 4; r++) {
    const y0 = r * 16;
    lobe(10.5, y0 + 9, 1.0, 8, 4.2, '#e6e6e6');
    lobe(21.5, y0 + 9, -1.0, 8, 4.2, '#e6e6e6');
    lobe(48, y0 + 12, 0, 11, 3.6, '#9c9c9c');
    lobe(48, y0 + 4, 0, 7, 2.2, '#707070');
  }
  for (const x of [0, 32]) { const gr = g.createLinearGradient(x - 3, 0, x + 3, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - 3, 0, 6, 64); }
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(62, 0, 2, 64);
  knitTex = new THREE.CanvasTexture(c);
  knitTex.colorSpace = THREE.SRGBColorSpace; knitTex.wrapS = knitTex.wrapT = THREE.RepeatWrapping; knitTex.anisotropy = 8;
  return knitTex;
}
let knitCol = null;
function knitColorTexture() {
  if (knitCol) return knitCol;
  if (typeof document === 'undefined') return (knitCol = headlessDataTex(110, 110, 110, true));
  const src = knitTexture().image;
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalAlpha = 0.68; g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, c.width, c.height);
  knitCol = new THREE.CanvasTexture(c);
  knitCol.colorSpace = THREE.SRGBColorSpace; knitCol.wrapS = knitCol.wrapT = THREE.RepeatWrapping; knitCol.anisotropy = 8;
  return knitCol;
}
export function knitMaterial(color = 0x232829, { near = 0, far = 0 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color, map: knitColorTexture(), bumpMap: knitTexture(), bumpScale: 0.65, roughness: 0.88, sheen: 0.4, sheenRoughness: 0.75, sheenColor: new THREE.Color(0x485254) });
  if (far > 0) nearFade(m, null, near, far);
  return m;
}
/* A ribbed tube on an elliptical section: profile [[z, sx, sy, cy], ...]
   capStart / capEnd: close the first / last ring with a centre fan (pass false where a limb passes through). */
export function ribbedCuff(profile, { wales = 22, depth = 0.0005, row = 0.0026, sub = 3, capStart = true, capEnd = true } = {}) {
  const pr = [];
  for (let i = 0; i < profile.length - 1; i++) for (let k = 0; k < sub; k++) {
    const a = profile[i], b = profile[i + 1], t = k / sub;
    pr.push(a.map((v, q) => lerp(v, b[q], t)));
  }
  pr.push(profile[profile.length - 1]);
  const M = wales * 4, NRg = pr.length;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < NRg; i++) {
    const [z, sx, sy, cy] = pr[i];
    const env = Math.min(1, Math.min(i, NRg - 1 - i) / 2);
    for (let j = 0; j <= M; j++) {
      const a = (j / M) * Math.PI * 2;
      const d = depth * Math.cos(a * wales) * env;
      pos.push(Math.cos(a) * (sx + d), cy + Math.sin(a) * (sy + d), z);
      uv.push((j / M) * wales, z / (row * 4));
    }
  }
  for (let i = 0; i < NRg - 1; i++) for (let j = 0; j < M; j++) {
    const a = i * (M + 1) + j, b = a + M + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  if (capStart) {
    const c0 = pos.length / 3; pos.push(0, pr[0][3], pr[0][0] - 0.004); uv.push(0, 0);
    for (let j = 0; j < M; j++) idx.push(j, c0, j + 1);
  }
  if (capEnd) {
    const c1 = pos.length / 3; pos.push(0, pr[NRg - 1][3], pr[NRg - 1][0] + 0.003); uv.push(0, 0);
    const r = (NRg - 1) * (M + 1);
    for (let j = 0; j < M; j++) idx.push(r + j, r + j + 1, c1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
