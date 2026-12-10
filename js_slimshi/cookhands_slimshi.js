/* The cook's hands and forearms. Bare skin, nails, sleeves of a white jacket rolled to just
   under the elbow. The hands are the rigged WebXR generic hand (MIT, the same file the angler
   uses) posed here by forward kinematics with a pose set of their own; the forearm and the
   sleeve are swept every frame from the wrist to an elbow found by two-bone IK.

   Contacts are solved, not guessed: a grip closes each finger until the first point of it
   touches the handle (so a finger can never sink into a tool), and a hand laid flat on a
   surface drapes each finger down until it meets that surface.

   Hand frame (the group the caller places): origin on the palm, +Y out of the back of the
   hand, +Z toward the fingertips, +X = Y × Z (the thumb side on the right hand, the little
   finger side on the left). */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
const smooth01 = (u) => u * u * (3 - 2 * u);

const FILES = { 1: './assets_slimshi/hands/hand_right_slimshi.glb', '-1': './assets_slimshi/hands/hand_left_slimshi.glb' };
const LOADS = {};
export function loadChefHand(side) {
  if (!LOADS[side]) LOADS[side] = new Promise((res, rej) => new GLTFLoader().load(FILES[side], (g) => res(g.scene), undefined, rej));
  return LOADS[side];
}
export function preloadChefHands() { return Promise.all([loadChefHand(1), loadChefHand(-1)]).catch(() => null); }
const DETAIL_ROOTS = ['./assets_slimshi/custom_slimshi/'];
function solidCanvas(fill) {
  const c = document.createElement('canvas');
  c.width = c.height = 2;
  const g = c.getContext('2d');
  g.fillStyle = fill;
  g.fillRect(0, 0, 2, 2);
  return c;
}
function loadDetailTexture(name, { fill = '#ffffff', repeat = [1, 1], color = true } = {}) {
  const tex = new THREE.Texture(solidCanvas(fill));
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.userData.shared = true;
  tex.needsUpdate = true;
  const urls = DETAIL_ROOTS.map((root) => root + name);
  let i = 0;
  const tryNext = () => {
    if (i >= urls.length) return;
    const img = new Image();
    const url = urls[i++];
    img.onload = () => {
      tex.dispose();
      if (typeof THREE.Source === 'function') tex.source = new THREE.Source(img);
      else {
        tex.image = img;
        if (tex.source && typeof tex.source === 'object') {
          tex.source.data = img;
          tex.source.needsUpdate = true;
        }
      }
      tex.userData.isPlaceholder = false;
      tex.needsUpdate = true;
    };
    img.onerror = tryNext;
    img.src = url;
  };
  tryNext();
  return tex;
}
let chefHandSssTex = null;
let chefHandNailTex = null;
function getChefHandSssTex() {
  if (!chefHandSssTex) chefHandSssTex = loadDetailTexture('hand_skin_subsurface_slimshi.jpg', { fill: '#edd0c0', repeat: [1.35, 1.35] });
  return chefHandSssTex;
}
function getChefHandNailTex() {
  if (!chefHandNailTex) chefHandNailTex = loadDetailTexture('hand_fingernail_keratin_lunula_slimshi.jpg', { fill: '#f5dfd7', repeat: [4.2, 4.2] });
  return chefHandNailTex;
}

const FINGERS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
const PHAL = ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal'];

/* ------------------------------------------------------------------ Loop subdivision */
/* Welded-topology Loop subdivision that carries uv and skin weights (four strongest kept). */
function subdivide(geo) {
  const pos = geo.attributes.position, uvA = geo.attributes.uv, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  const idx = geo.index.array, nV = pos.count;
  const kOf = (i) => `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
  const canon = new Int32Array(nV), seen = new Map();
  for (let i = 0; i < nV; i++) { const k = kOf(i); if (!seen.has(k)) seen.set(k, i); canon[i] = seen.get(k); }
  const ek = (a, b) => (a < b ? a * nV + b : b * nV + a);
  const edges = new Map(), nb = new Map();
  const addN = (a, b) => { if (!nb.has(a)) nb.set(a, new Set()); nb.get(a).add(b); };
  for (let f = 0; f < idx.length; f += 3) {
    const v = [canon[idx[f]], canon[idx[f + 1]], canon[idx[f + 2]]];
    for (let e = 0; e < 3; e++) {
      const a = v[e], b = v[(e + 1) % 3], c = v[(e + 2) % 3], k = ek(a, b);
      if (!edges.has(k)) edges.set(k, { a, b, opp: [] });
      edges.get(k).opp.push(c);
      addN(a, b); addN(b, a);
    }
  }
  const P = (i, o) => o.set(pos.getX(i), pos.getY(i), pos.getZ(i));
  const ta = V3(), tb = V3(), tc = V3();
  const bnd = new Map();
  for (const e of edges.values()) if (e.opp.length === 1) for (const [x, y] of [[e.a, e.b], [e.b, e.a]]) { if (!bnd.has(x)) bnd.set(x, []); bnd.get(x).push(y); }
  const smoothOld = new Map();
  for (const [v, set] of nb) {
    const o = V3();
    if (bnd.has(v) && bnd.get(v).length >= 2) {
      const b = bnd.get(v);
      P(v, o).multiplyScalar(0.75).addScaledVector(P(b[0], ta), 0.125).addScaledVector(P(b[1], tb), 0.125);
    } else {
      const n = set.size, beta = n > 3 ? 3 / (8 * n) : 3 / 16;
      P(v, o).multiplyScalar(1 - n * beta);
      for (const u of set) o.addScaledVector(P(u, ta), beta);
    }
    smoothOld.set(v, o);
  }
  const edgeP = (a, b) => {
    const e = edges.get(ek(canon[a], canon[b])), o = V3();
    if (!e || e.opp.length !== 2) return o.addVectors(P(a, ta), P(b, tb)).multiplyScalar(0.5);
    return o.addVectors(P(e.a, ta), P(e.b, tb)).multiplyScalar(0.375).addScaledVector(P(e.opp[0], tc), 0.125).addScaledVector(P(e.opp[1], tc), 0.125);
  };
  const oP = [], oUV = [], oSI = [], oSW = [], oI = [];
  const old = new Int32Array(nV).fill(-1);
  const push = (p, uv, i4, w4) => { oP.push(p.x, p.y, p.z); oUV.push(uv[0], uv[1]); oSI.push(...i4); oSW.push(...w4); return oP.length / 3 - 1; };
  const get4 = (a, i) => [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)];
  const oldV = (i) => {
    if (old[i] >= 0) return old[i];
    old[i] = push(smoothOld.get(canon[i]) || P(i, V3()), [uvA.getX(i), uvA.getY(i)], get4(si, i), get4(sw, i));
    return old[i];
  };
  const mids = new Map();
  const midV = (a, b) => {
    const k = a < b ? a * nV + b : b * nV + a;
    if (mids.has(k)) return mids.get(k);
    const wm = new Map();
    for (const i of [a, b]) { const I = get4(si, i), W = get4(sw, i); for (let c = 0; c < 4; c++) if (W[c] > 0) wm.set(I[c], (wm.get(I[c]) || 0) + W[c] * 0.5); }
    const top = [...wm.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
    while (top.length < 4) top.push([0, 0]);
    const tot = top.reduce((s, x) => s + x[1], 0) || 1;
    const id = push(edgeP(a, b), [(uvA.getX(a) + uvA.getX(b)) / 2, (uvA.getY(a) + uvA.getY(b)) / 2], top.map((x) => x[0]), top.map((x) => x[1] / tot));
    mids.set(k, id);
    return id;
  };
  for (let f = 0; f < idx.length; f += 3) {
    const a = idx[f], b = idx[f + 1], c = idx[f + 2];
    const A = oldV(a), B = oldV(b), C = oldV(c), ab = midV(a, b), bc = midV(b, c), ca = midV(c, a);
    oI.push(A, ab, ca, ab, B, bc, ca, bc, C, ab, bc, ca);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(oP, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(oUV, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(oSI, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(oSW, 4));
  g.setIndex(oI);
  g.computeVertexNormals();
  // weld normals across uv seams
  const n = g.attributes.normal, p2 = g.attributes.position, acc = new Map();
  const k2 = (i) => `${Math.round(p2.getX(i) * 1e5)},${Math.round(p2.getY(i) * 1e5)},${Math.round(p2.getZ(i) * 1e5)}`;
  for (let i = 0; i < p2.count; i++) { const k = k2(i); const v = acc.get(k) || V3(); v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i); acc.set(k, v); }
  for (let i = 0; i < p2.count; i++) { const v = acc.get(k2(i)).clone().normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

/* ------------------------------------------------------------------ sculpt */

/* The generic hand is a soft, puffy average. An adult working hand is not: the fingers are
   slimmer than the stock mesh, the metacarpal heads stand up as knuckles on the back of the
   fist, the extensor tendons run from the wrist to each knuckle, the middle joints are knobbly,
   and each nail is a hard plate standing a fraction proud of its bed with a groove round it.
   All of it is displaced here in the bind pose, so it bends with the skin. */
function sculptHand(geo, skeleton, J, dors, nailN, side) {
  const pos = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  const n0 = geo.attributes.normal;
  const names = skeleton.bones.map((b) => b.name);
  const seg = {};
  for (const f of FINGERS) {
    seg[f + '-phalanx-proximal'] = [J(f + '-phalanx-proximal'), J(f + '-phalanx-intermediate'), 0.86, 0.22];
    seg[f + '-phalanx-intermediate'] = [J(f + '-phalanx-intermediate'), J(f + '-phalanx-distal'), 0.84, 0];
    seg[f + '-phalanx-distal'] = [J(f + '-phalanx-distal'), J(f + '-tip'), 0.85, 0];
  }
  seg['thumb-phalanx-proximal'] = [J('thumb-phalanx-proximal'), J('thumb-phalanx-distal'), 0.88, 0.25];
  seg['thumb-phalanx-distal'] = [J('thumb-phalanx-distal'), J('thumb-tip'), 0.88, 0];
  seg['thumb-metacarpal'] = [J('thumb-metacarpal'), J('thumb-phalanx-proximal'), 0.93, 0.4];
  const p = V3(), ab = V3(), cp = V3(), rv = V3(), disp = V3(), nn = V3();
  // 1. slim the fingers toward their bones, blending by skin weight so the webs stay smooth
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    disp.set(0, 0, 0);
    for (let c = 0; c < 4; c++) {
      const w = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)][c];
      if (w <= 0) continue;
      const S = seg[names[[si.getX(i), si.getY(i), si.getZ(i), si.getW(i)][c]]];
      if (!S) continue;
      const [a, b, k, ease0] = S;
      ab.subVectors(b, a);
      const t = clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1.25);
      cp.copy(a).addScaledVector(ab, t);
      rv.subVectors(p, cp);
      // ease the slimming in from the root of the finger, so the knuckle line is not pinched
      const kk = lerp(1, k, ease0 > 0 ? smoothstep01(clamp(t / ease0)) : 1);
      disp.addScaledVector(rv, w * (kk - 1));
    }
    out[i * 3] = p.x + disp.x; out[i * 3 + 1] = p.y + disp.y; out[i * 3 + 2] = p.z + disp.z;
  }
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, out[i * 3], out[i * 3 + 1], out[i * 3 + 2]);
  weldNormals(geo);
  // 2. knuckles, tendons, nails: displaced along the surface normal
  const wrist = J('wrist');
  const mcp = FINGERS.map((f) => J(f + '-phalanx-proximal'));
  const pip = FINGERS.map((f) => J(f + '-phalanx-intermediate'));
  const dip = FINGERS.map((f) => J(f + '-phalanx-distal'));
  const tips = FINGERS.map((f) => J(f + '-tip'));
  const meta = FINGERS.map((f) => J(f + '-metacarpal'));
  const nails = [...FINGERS.map((f, i) => [dip[i], tips[i], nailN[i]]), [J('thumb-phalanx-distal'), J('thumb-tip'), nailN[4]]];
  const n = geo.attributes.normal;
  const gauss = (d, w) => Math.exp(-(d / w) * (d / w));
  const segDist = (q, a, b) => { ab.subVectors(b, a); const t = clamp(q.clone().sub(a).dot(ab) / ab.lengthSq()); return [cp.copy(a).addScaledVector(ab, t).distanceTo(q), t]; };
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    nn.fromBufferAttribute(n, i);
    const back = clamp((nn.dot(dors) - 0.15) / 0.6);
    let d = 0;
    for (let f = 0; f < 4; f++) {
      const axis = pip[f].clone().sub(mcp[f]).normalize();
      // the metacarpal head: a hard round knob just behind the knuckle crease
      const kn = mcp[f].clone().addScaledVector(axis, -0.004);
      d += 0.0021 * gauss(p.distanceTo(kn) - 0.0085, 0.0055) * back * (f === 3 ? 0.7 : 1);
      // the middle joint is knobbly, the last one a little
      d += 0.0009 * gauss(p.distanceTo(pip[f]) - 0.0075, 0.0042) * back;
      d += 0.0004 * gauss(p.distanceTo(dip[f]) - 0.0062, 0.0035) * back;
      // the extensor tendon: a narrow ridge on the back of the hand from the wrist to the knuckle
      const st = wrist.clone().lerp(meta[f], 0.6);
      const [dt, tt] = segDist(p, st, kn);
      d += 0.0007 * gauss(dt - 0.006, 0.0025) * back * Math.sin(Math.PI * tt);
    }
    // nails: a plate, flatter than the finger, raised a fraction, a groove round its border
    for (const [a, b, nN] of nails) {
      const ax = b.clone().sub(a); const len = ax.length(); ax.normalize();
      const u = p.clone().sub(a).dot(ax) / len;
      rv.copy(p).sub(a).addScaledVector(ax, -p.clone().sub(a).dot(ax));
      const rl = rv.length();
      if (rl > 0.014) continue;
      const facing = rv.dot(nN) / Math.max(1e-6, rl);
      const m = smoothstep01(clamp((u - 0.3) / 0.12)) * (1 - smoothstep01(clamp((u - 1.62) / 0.1))) * smoothstep01(clamp((facing - 0.42) / 0.2));
      d += 0.00045 * m - 0.0011 * m * (1 - m);
    }
    p.addScaledVector(nn, d);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  pos.needsUpdate = true;
  weldNormals(geo);
  void side;
}
function weldNormals(g) {
  g.computeVertexNormals();
  const n = g.attributes.normal, p2 = g.attributes.position, acc = new Map();
  const k2 = (i) => `${Math.round(p2.getX(i) * 1e5)},${Math.round(p2.getY(i) * 1e5)},${Math.round(p2.getZ(i) * 1e5)}`;
  const keys = [];
  for (let i = 0; i < p2.count; i++) { const k = k2(i); keys.push(k); const v = acc.get(k) || V3(); v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i); acc.set(k, v); }
  for (let i = 0; i < p2.count; i++) { const v = acc.get(keys[i]).clone().normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  n.needsUpdate = true;
}

/* ------------------------------------------------------------------ skin */

/* Shared GLSL: skin colour, pores and the warm light that bleeds through thin skin. The colours
   are typed in sRGB and converted. */
const SKIN_COMMON = `
  float skH(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float skN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(skH(i), skH(i + vec3(1,0,0)), f.x), mix(skH(i + vec3(0,1,0)), skH(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(skH(i + vec3(0,0,1)), skH(i + vec3(1,0,1)), f.x), mix(skH(i + vec3(0,1,1)), skH(i + vec3(1,1,1)), f.x), f.y), f.z); }
  vec3 skinBase(vec3 p){
    vec3 c = pow(vec3(0.90, 0.72, 0.60), vec3(2.2));
    float m = skN(p * 60.0) * 0.6 + skN(p * 190.0) * 0.4;
    c *= 0.94 + 0.11 * m;
    c = mix(c, pow(vec3(0.96, 0.77, 0.62), vec3(2.2)), smoothstep(0.3, 0.78, skN(p * 16.0 + 1.4)) * 0.16);
    // ruddier in patches, as living skin is
    c = mix(c, pow(vec3(0.92, 0.60, 0.50), vec3(2.2)), smoothstep(0.55, 0.85, skN(p * 28.0 + 3.1)) * 0.32);
    return c;
  }
  vec3 skPerturb(vec3 surf_pos, vec3 surf_norm, float h){
    vec3 sx = dFdx(surf_pos), sy = dFdy(surf_pos);
    vec3 r1 = cross(sy, surf_norm), r2 = cross(surf_norm, sx);
    float det = dot(sx, r1);
    vec2 dh = vec2(dFdx(h), dFdy(h));
    vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
    return normalize(abs(det) * surf_norm - grad);
  }`;
/* The cook's arm runs from the work to a shoulder below the lens; close to the lens it would
   black out the frame. So everything behind the wrist dissolves as it nears the camera — an
   ordered dither, which needs no sorting and keeps the hand itself solid. */
const FADE_PARS = `
  uniform vec2 uFade;
  float fadeDither(vec2 p){
    // a 4x4 ordered matrix, by arithmetic
    vec2 q = floor(mod(p, 4.0));
    float i = q.x + q.y * 4.0;
    float b = 0.0, f = 0.25;
    float k = i;
    for (int n = 0; n < 2; n++) { float d = mod(k, 2.0); k = floor(k / 2.0); float e = mod(k, 2.0); k = floor(k / 2.0); b += f * (d * 2.0 + e); f *= 0.25; }
    return b;
  }`;
const FADE_FRAG = (weight = '1.0') => `
  {
    float dcam = length(vViewPosition);
    // a tight band: solid cloth, then gone — a half-faded sleeve reads as plastic
    float a = smoothstep(uFade.x, uFade.y, dcam);
    a = smoothstep(0.25, 0.75, a);
    a = mix(1.0, a, ${weight});
    if (a < 0.999 && a < fadeDither(gl_FragCoord.xy) + 0.03) discard;
  }`;
const SKIN_SSS = `
  #if NUM_DIR_LIGHTS > 0
  {
    vec3 Ls = directionalLights[0].direction;
    float ndl = dot(normal, Ls);
    // wrapped diffuse: light carried past the terminator by the skin, tinted by blood
    float wrapK = max(0.0, (ndl + 0.52) / 1.52) - max(0.0, ndl);
    float warmBand = exp(-pow((ndl + 0.08) / 0.34, 2.0));
    vec3 Vv = normalize(vViewPosition);
    float back = pow(clamp(dot(-Vv, Ls), 0.0, 1.0), 3.0) * (1.0 - abs(dot(normal, Vv)));
    vec3 bloodWarm = mix(vec3(1.0, 0.44, 0.32), vec3(1.0, 0.62, 0.46), skWarmBand);
    outgoingLight += diffuseColor.rgb * directionalLights[0].color * bloodWarm * (wrapK * 0.16 + warmBand * (0.03 + skWarmBand * 0.06) + back * skThin * 0.56);
  }
  #endif`;

function handSkin(info) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.5, metalness: 0, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xc89078),
    clearcoat: 0.12, clearcoatRoughness: 0.45, specularIntensity: 0.55
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFade = { value: new THREE.Vector2(0.001, 0.002) };
    sh.uniforms.uJ = { value: info.joints };      // per finger: proximal, intermediate, distal, tip (bind space)
    sh.uniforms.uDors = { value: info.dorsal };
    sh.uniforms.uNailN = { value: info.nailN };   // per digit, the side the nail faces
    sh.uniforms.uTh = { value: info.thumb };      // thumb: proximal, distal, tip
    sh.uniforms.uFR = { value: info.fingerR };
    sh.uniforms.uSkinSSS = { value: getChefHandSssTex() };
    sh.uniforms.uNailTex = { value: getChefHandNailTex() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;\nvarying vec2 vSkinUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;\nvSkinUv = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vBind; varying vec2 vSkinUv;
      uniform vec3 uJ[16]; uniform vec3 uDors; uniform vec3 uNailN[5]; uniform vec3 uTh[3]; uniform float uFR;
      uniform sampler2D uSkinSSS; uniform sampler2D uNailTex;
      float skThin = 0.0, skNail = 0.0, skH0 = 0.0, skWarmBand = 0.0, skLunula = 0.0;
      vec3 skNailTint = vec3(1.0);
      ${SKIN_COMMON}
      ${FADE_PARS}
      // distance of p from segment a-b, and where along it (0..1, unclamped)
      vec2 segD(vec3 p, vec3 a, vec3 b){ vec3 ab = b - a; float t = dot(p - a, ab) / max(1e-6, dot(ab, ab)); return vec2(length(p - a - ab * clamp(t, 0.0, 1.0)), t); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      ${FADE_FRAG()}
      {
        vec3 p = vBind;
        vec3 c = skinBase(p);
        vec3 skinTex = pow(texture2D(uSkinSSS, vSkinUv * vec2(1.35, 1.35) + vec2(0.03, -0.02)).rgb, vec3(2.2));
        float skinMask = dot(skinTex, vec3(0.299, 0.587, 0.114));
        c *= 0.9 + 0.22 * skinTex;
        c = mix(c, pow(vec3(0.96, 0.74, 0.60), vec3(2.2)), smoothstep(0.42, 0.82, skinMask) * 0.16);
        skWarmBand = smoothstep(0.34, 0.92, skinTex.r) * (0.55 + 0.45 * skinMask);
        float dors = 0.0;
        float h = 0.0;
        float nail = 0.0, edge = 0.0, lunula = 0.0;
        for (int f = 0; f < 5; f++) {
          vec3 a, b, d, tip;
          if (f < 4) { a = uJ[f * 4]; b = uJ[f * 4 + 1]; d = uJ[f * 4 + 2]; tip = uJ[f * 4 + 3]; }
          else { a = uTh[0]; b = uTh[0]; d = uTh[1]; tip = uTh[2]; }
          vec3 ax = normalize(tip - d);
          // how much of this point is finger (thin, lit through)
          vec2 s0 = segD(p, a, tip + ax * 0.012);
          skThin = max(skThin, (1.0 - smoothstep(uFR * 0.8, uFR * 1.6, s0.x)) * smoothstep(0.0, 0.25, s0.y));
          // the nail: on the back of the last segment, from just past the joint to beyond the tip joint
          float len = length(tip - d);
          float u = dot(p - d, ax) / max(1e-5, len);
          vec3 rad = p - d - ax * dot(p - d, ax);
          float rl = length(rad);
          float facing = dot(rad / max(1e-5, rl), uNailN[f]);
          float onTip = step(rl, uFR * 1.7);
          float nm = smoothstep(0.30, 0.42, u) * (1.0 - smoothstep(1.62, 1.72, u)) * smoothstep(0.42, 0.62, facing) * onTip;
          nail = max(nail, nm);
          // the free edge, pale where it leaves the bed
          edge = max(edge, nm * smoothstep(1.42, 1.52, u));
          lunula = max(lunula, smoothstep(0.28, 0.38, u) * (1.0 - smoothstep(0.5, 0.62, u)) * smoothstep(0.42, 0.7, facing) * onTip);
          // cuticle: a fine darker line round the base of the nail
          float cut = (1.0 - smoothstep(0.0, 0.05, abs(u - 0.36))) * smoothstep(0.35, 0.6, facing) * onTip;
          c = mix(c, c * vec3(0.82, 0.68, 0.64), cut * 0.52);
          // knuckle skin: wrinkled on the back of each joint, a crease on the palm side
          if (f < 4) {
            for (int j = 0; j < 3; j++) {
              vec3 J = uJ[f * 4 + j];
              vec3 dirJ = normalize(uJ[f * 4 + j + 1] - J);
              float along = dot(p - J, dirJ);
              vec3 r2 = p - J - dirJ * along;
              float near = 1.0 - smoothstep(uFR * 1.4, uFR * 2.2, length(r2));
              float back = dot(normalize(r2 + uDors * 1e-5), uDors);
              float band = exp(-pow(along / (j == 0 ? 0.008 : 0.0045), 2.0)) * near;
              float wr = 0.5 + 0.5 * sin(along * 5200.0 + skN(p * 400.0) * 4.0);
              h -= band * smoothstep(0.1, 0.6, back) * wr * 0.00008;
              c = mix(c, c * vec3(0.92, 0.84, 0.8), band * smoothstep(0.0, 0.6, back) * (0.16 + 0.14 * wr));
              float crease = exp(-pow(along / 0.0007, 2.0)) * near * smoothstep(0.1, 0.6, -back);
              h -= crease * 0.00016;
              c = mix(c, c * vec3(0.86, 0.74, 0.7), crease * 0.18);
              dors = max(dors, near * smoothstep(-0.2, 0.6, back));
            }
          }
        }
        // the palm and the pads are pinker; the back of the hand a little paler, with faint veins
        float palm = smoothstep(0.0, 0.8, -dot(normalize(p - (uJ[4] + uJ[0]) * 0.5 + uDors * 0.0001), uDors));
        c = mix(c, pow(vec3(0.89, 0.63, 0.55), vec3(2.2)), palm * 0.28);
        float vein = smoothstep(0.82, 0.98, 1.0 - abs(skN(p * vec3(34.0, 34.0, 34.0) + 7.3) * 2.0 - 1.0)) * (1.0 - palm) * (1.0 - skThin);
        c = mix(c, c * vec3(0.84, 0.88, 0.95), vein * 0.16);
        h += vein * 0.00022;
        vec3 nailTex = pow(texture2D(uNailTex, vSkinUv * vec2(4.2, 4.2)).rgb, vec3(2.2));
        float nailPorcelain = dot(nailTex, vec3(0.299, 0.587, 0.114));
        vec3 nailC = mix(pow(vec3(0.92, 0.74, 0.7), vec3(2.2)), pow(vec3(1.0, 0.93, 0.9), vec3(2.2)), edge);
        nailC *= 0.9 + 0.2 * nailTex;
        nailC = mix(nailC, pow(vec3(0.98, 0.86, 0.88), vec3(2.2)), lunula * (0.42 + 0.58 * nailPorcelain));
        c = mix(c, nailC, nail);
        skLunula = lunula;
        skNailTint = nailTex;
        // pores
        h += (skN(p * 2600.0) - 0.5) * 0.00008 * (1.0 - nail);
        skNail = nail; skH0 = h;
        diffuseColor.rgb = c;
      }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = skPerturb(-vViewPosition, normal, skH0 + (dot(skNailTint, vec3(0.299, 0.587, 0.114)) - 0.5) * skNail * 0.00014);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(0.44 + 0.1 * skN(vBind * 900.0), mix(0.16, 0.1, skLunula * 0.75 + dot(skNailTint, vec3(0.299, 0.587, 0.114)) * 0.25), skNail);`)
      .replace('#include <opaque_fragment>', `${SKIN_SSS}
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'chef-hand-skin';
  return m;
}

/* the forearm's skin: the same colour and light, pores and fine hair along the arm */
function armSkin() {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.52, metalness: 0, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xc89078),
    clearcoat: 0.1, clearcoatRoughness: 0.5, specularIntensity: 0.55
  });
  const fade = { value: new THREE.Vector2(0.001, 0.002) };
  m.userData.fade = fade;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFade = fade;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRest; varying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = aRest;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest; float skThin = 0.0, skH0 = 0.0, skWarmBand = 0.0;
      ${SKIN_COMMON}
      ${FADE_PARS}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      ${FADE_FRAG(`smoothstep(${CUFF0 * LF}, ${S1 * LF}, vRest.z)`)}
      {
        // vRest: x radial (+) / ulnar, y back (+) / inside, z metres up from the wrist
        vec3 p = vRest;
        vec3 c = skinBase(p);
        float dorsal = smoothstep(-0.004, 0.012, p.y);
        float inside = 1.0 - smoothstep(-0.014, 0.004, p.y);
        skWarmBand = mix(0.35, 0.7, inside);
        // the back of the forearm sees the sun, the inside does not: tanned above, paler and a
        // little cooler below, the way the hand's back and palm differ
        c *= mix(vec3(1.0), vec3(0.9, 0.85, 0.8), dorsal);
        c = mix(c, c * vec3(1.04, 1.0, 1.02), inside);
        // blue-grey veins under the thin skin of the inside of the wrist and forearm
        float vn = 1.0 - abs(skN(vec3(p.x * 160.0 + p.z * 20.0, p.z * 32.0, 3.0)) * 2.0 - 1.0);
        float vein = smoothstep(0.9, 0.985, vn) * inside * smoothstep(0.0, 0.03, p.z) * (1.0 - smoothstep(0.12, 0.2, p.z));
        c = mix(c, c * vec3(0.8, 0.84, 0.95), vein * 0.5);
        // fine dark hair lying toward the wrist on the back of the arm: a soft directional tone at
        // this distance, the odd hair resolved up close
        vec3 q = vec3(p.x * 2600.0, p.y * 2600.0, p.z * 300.0);
        float hair = smoothstep(0.82, 0.96, skN(q)) * dorsal * smoothstep(0.03, 0.12, p.z) * 0.35;
        float haze = (skN(vec3(p.x * 500.0, p.y * 500.0, p.z * 80.0)) - 0.5) * 0.06 * dorsal;
        c = mix(c, c * vec3(0.5, 0.42, 0.36), hair);
        c *= 1.0 + haze;
        // pores and fine skin lines (a lattice that runs round the arm)
        float lines = smoothstep(0.85, 1.0, abs(sin(p.z * 2200.0 + skN(p * 300.0) * 6.0))) * 0.5;
        float h = (skN(p * 3000.0) - 0.5) * 0.00006 - lines * 0.000025 - hair * 0.00002 + vein * 0.00012;
        skH0 = h;
        diffuseColor.rgb = c;
      }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = skPerturb(-vViewPosition, normal, skH0);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = 0.48 + 0.12 * skN(vRest * 700.0);`)
      .replace('#include <opaque_fragment>', `${SKIN_SSS}
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'chef-arm-skin';
  return m;
}

/* white cotton drill for the jacket: a twill and soft folds */
let jacketTex = null;
function jacketMaterial() {
  if (!jacketTex) {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
    for (let i = -S; i < S * 2; i += 4) {
      g.strokeStyle = `rgba(${200 + Math.random() * 55 | 0},0,0,${0.35 + Math.random() * 0.15})`; g.lineWidth = 2;
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S * 0.5, S); g.stroke();
      g.strokeStyle = 'rgba(40,0,0,0.25)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(i + 2.5, 0); g.lineTo(i + 2.5 + S * 0.5, S); g.stroke();
    }
    // slubs: the odd thicker yarn across the weave
    for (let i = 0; i < 26; i++) { const y = Math.random() * S; g.fillStyle = `rgba(${Math.random() > 0.5 ? 220 : 50},0,0,0.12)`; g.fillRect(0, y, S, 1 + Math.random()); }
    // a normal map from it
    const src = g.getImageData(0, 0, S, S).data, out = g.createImageData(S, S);
    const at = (x, y) => src[(((y + S) % S) * S + ((x + S) % S)) * 4] / 255;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2, dy = (at(x, y + 1) - at(x, y - 1)) * 2.2, l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
      out.data[i] = (-dx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255;
    }
    g.putImageData(out, 0, 0);
    jacketTex = new THREE.CanvasTexture(c);
    jacketTex.wrapS = jacketTex.wrapT = THREE.RepeatWrapping;
    jacketTex.repeat.set(1, 1);
    jacketTex.userData.shared = true;
  }
  const m = new THREE.MeshPhysicalMaterial({ color: 0xdfdbd2, roughness: 0.9, metalness: 0, normalMap: jacketTex, normalScale: new THREE.Vector2(0.55, 0.55), sheen: 0.6, sheenColor: new THREE.Color(0xf4efe6), sheenRoughness: 0.7, vertexColors: true, side: THREE.DoubleSide });
  const fade = { value: new THREE.Vector2(0.001, 0.002) };
  m.userData.fade = fade;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFade = fade;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSleeveZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSleeveZ = position.z;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vSleeveZ;\n${FADE_PARS}
      float jkH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${FADE_FRAG(`smoothstep(${CUFF_H}, ${CUFF_H + 0.08}, vSleeveZ)`)}
      // a little unevenness in the white: washed cotton is never one value
      diffuseColor.rgb *= 0.96 + 0.05 * jkH(floor(vNormalMapUv * 90.0));`);
  };
  m.customProgramCacheKey = () => 'chef-jacket';
  return m;
}

/* ------------------------------------------------------------------ poses */

/* f: per finger [knuckle, middle joint, last joint]; s: spread per finger; t: thumb
   [base flex, base swing out of the palm, middle, last]. Radians. */
export const POSES = {
  rest: { f: [[0.22, 0.30, 0.16], [0.28, 0.40, 0.2], [0.36, 0.46, 0.22], [0.46, 0.52, 0.26]], s: [0.10, 0.02, -0.06, -0.16], t: [0.18, 0.25, 0.15, 0.12] },
  flat: { f: [[0.04, 0.05, 0.02], [0.04, 0.05, 0.02], [0.05, 0.06, 0.03], [0.06, 0.07, 0.03]], s: [0.06, 0.0, -0.04, -0.10], t: [-0.35, -0.4, 0.1, 0.05] },
  relaxed: { f: [[0.3, 0.5, 0.3], [0.36, 0.6, 0.34], [0.44, 0.66, 0.36], [0.52, 0.7, 0.38]], s: [0.10, 0.02, -0.06, -0.14], t: [0.25, 0.35, 0.2, 0.15] },
  // a precision pinch, thumb pad to index pad, the others tucked loosely
  pinch: { f: [[0.62, 0.78, 0.36], [0.9, 1.14, 0.55], [1.1, 1.3, 0.62], [1.25, 1.35, 0.62]], s: [0.16, 0.02, -0.06, -0.16], t: [0.55, 0.62, 0.32, 0.35] },
  // thumb on the rim, fingers flat under it: how a plate is held
  plate: { f: [[0.18, 0.12, 0.05], [0.2, 0.14, 0.06], [0.24, 0.16, 0.06], [0.28, 0.2, 0.08]], s: [0.08, 0.01, -0.05, -0.1], t: [0.65, 0.5, 0.35, 0.3] }
};
function mixPose(a, b, k) {
  return {
    f: a.f.map((r, i) => r.map((v, j) => lerp(v, b.f[i][j], k))),
    s: a.s.map((v, i) => lerp(v, b.s[i], k)),
    t: a.t.map((v, i) => lerp(v, b.t[i], k))
  };
}
const clonePose = (p) => mixPose(p, p, 0);

/* ------------------------------------------------------------------ the hand */

class ChefHand {
  constructor(side, { lazy = false } = {}) {
    this.side = side;
    this.group = new THREE.Group();
    this.loaded = false;
    this.B = {}; this.axes = {}; this.chains = []; this.relRest = {}; this.rest = {};
    this.ang = {};
    this.pose = clonePose(POSES.rest);
    this.wristLocal = V3(0, 0, -0.07);
    this.cap = { c: V3(0, 0.006, -0.085), rx: 0.03, ry: 0.02 };
    this.gripCache = new Map();
    this.ready = null;
    if (!lazy) this.ensureLoaded();
  }
  ensureLoaded() {
    if (!this.ready) {
      this.ready = loadChefHand(this.side).then((src) => this._init(src)).catch((e) => console.warn('chef hand', e && e.message));
    }
    return this.ready;
  }
  _init(src) {
    const side = this.side, B = this.B;
    const sc = cloneSkinned(src);
    sc.updateMatrixWorld(true);
    let sk = null;
    sc.traverse((o) => { if (o.isBone) B[o.name] = o; if (o.isSkinnedMesh) sk = o; });
    if (!sk || !B.wrist) return;
    const toMesh = sk.matrixWorld.clone().invert();
    const wp = (n) => B[n].getWorldPosition(V3());
    const distal = wp('middle-finger-phalanx-proximal').sub(wp('wrist')).normalize();
    const across = wp('index-finger-phalanx-proximal').sub(wp('pinky-finger-phalanx-proximal')).normalize();
    const palmar = side > 0 ? across.clone().cross(distal) : distal.clone().cross(across);
    palmar.addScaledVector(distal, -palmar.dot(distal)).normalize();
    const dorsal = palmar.clone().negate();
    const xAx = dorsal.clone().cross(distal).normalize();
    const inv = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAx, dorsal, distal)).invert();
    // the origin: on the palm skin, a little short of the knuckles
    const palm = wp('wrist').lerp(wp('middle-finger-phalanx-proximal'), 0.55).addScaledVector(palmar, 0.016).addScaledVector(distal, 0.01);
    // bind-space data for the skin shader
    const joints = [];
    for (const f of FINGERS) for (const p of ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']) joints.push(wp(`${f}-${p}`).applyMatrix4(toMesh));
    const dorsM = dorsal.clone().transformDirection(toMesh);
    const thumbAx = wp('thumb-tip').sub(wp('thumb-phalanx-distal')).normalize();
    // the thumb nail faces away from the palm and a little away from the fingers
    const radialOut = wp('thumb-phalanx-distal').sub(wp('index-finger-phalanx-proximal')).normalize();
    const tn = dorsal.clone().multiplyScalar(0.55).addScaledVector(radialOut, 0.75);
    tn.addScaledVector(thumbAx, -tn.dot(thumbAx)).normalize();
    const nailN = [dorsM.clone(), dorsM.clone(), dorsM.clone(), dorsM.clone(), tn.transformDirection(toMesh)];
    const thumb = [wp('thumb-phalanx-proximal').applyMatrix4(toMesh), wp('thumb-phalanx-distal').applyMatrix4(toMesh), wp('thumb-tip').applyMatrix4(toMesh)];
    sk.material = handSkin({ joints, dorsal: dorsM, nailN, thumb, fingerR: 0.0085 });
    sk.castShadow = true; sk.receiveShadow = true; sk.frustumCulled = false;
    try { sk.geometry = subdivide(sk.geometry); } catch (e) { /* keep the file's mesh */ }
    try {
      const J = (n) => wp(n).applyMatrix4(toMesh);
      sculptHand(sk.geometry, sk.skeleton, J, dorsM, nailN, side);
    } catch (e) { console.warn('chef hand sculpt', e && e.message); }
    this.mesh = sk;
    // flexion axis per joint (toward the palm), spread axis (the palm normal), and for the thumb a
    // swing out of the palm plane
    const nextOf = (n) => {
      if (n.startsWith('thumb')) return { 'thumb-metacarpal': 'thumb-phalanx-proximal', 'thumb-phalanx-proximal': 'thumb-phalanx-distal', 'thumb-phalanx-distal': 'thumb-tip' }[n];
      const k = { metacarpal: 'phalanx-proximal', 'phalanx-proximal': 'phalanx-intermediate', 'phalanx-intermediate': 'phalanx-distal', 'phalanx-distal': 'tip' }[n.replace(/^[a-z]+-finger-/, '')];
      return k ? n.replace(/(phalanx-[a-z]+|metacarpal)$/, k) : null;
    };
    for (const n of Object.keys(B)) {
      if (n === 'wrist' || n.endsWith('tip')) continue;
      const nx = nextOf(n);
      if (!nx || !B[nx]) continue;
      const dir = wp(nx).sub(wp(n)).normalize();
      const toward = n.startsWith('thumb') ? wp('index-finger-phalanx-intermediate').sub(wp(n)).normalize() : palmar;
      const flexW = dir.clone().cross(toward).normalize();
      const abdW = dir.clone().cross(palmar).normalize();
      const iq = B[n].getWorldQuaternion(new THREE.Quaternion()).invert();
      this.axes[n] = { flex: flexW.applyQuaternion(iq), spread: palmar.clone().applyQuaternion(iq), abd: abdW.applyQuaternion(iq) };
    }
    const holder = new THREE.Group();
    holder.quaternion.copy(inv);
    holder.position.copy(palm).applyQuaternion(inv).negate();
    holder.add(sc);
    holder.updateMatrix();
    // bones are siblings under one parent: their matrices are relative to that parent
    const par = B.wrist.parent;
    par.updateMatrixWorld(true);
    this.toHand = holder.matrix.clone().multiply(par.matrixWorld);
    for (const [n, b] of Object.entries(B)) { b.updateMatrix(); this.rest[n] = b.matrix.clone(); }
    for (const f of FINGERS) this.chains.push([f + '-metacarpal', ...PHAL.map((p) => f + '-' + p), f + '-tip'].filter((n) => B[n]));
    this.chains.push(['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'].filter((n) => B[n]));
    for (const c of this.chains) for (let i = 1; i < c.length; i++) this.relRest[c[i]] = this.rest[c[i - 1]].clone().invert().multiply(this.rest[c[i]]);
    this.group.add(holder);
    this.holder = holder;
    // measure, in the hand frame: the wrist joint, the cut end of the mesh, the palm surface
    const toH = this.toHand.clone().multiply(new THREE.Matrix4().copy(par.matrixWorld).invert()).multiply(sk.matrixWorld);
    const pa = sk.geometry.attributes.position, q = V3();
    let zMin = 1e9;
    const pts = [];
    for (let i = 0; i < pa.count; i++) { q.fromBufferAttribute(pa, i).applyMatrix4(toH); pts.push(q.clone()); if (q.z < zMin) zMin = q.z; }
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, palmY = 1e9;
    for (const p of pts) {
      if (p.z < zMin + 0.012) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
      if (Math.abs(p.x) < 0.02 && p.z > -0.01 && p.z < 0.03) palmY = Math.min(palmY, p.y);
    }
    this.cap = { c: V3((x0 + x1) / 2, (y0 + y1) / 2, zMin), rx: (x1 - x0) / 2, ry: (y1 - y0) / 2 };
    void palmY;
    const wl = V3(); this.jointLocal('wrist', wl); this.wristLocal.copy(wl);
    this.loaded = true;
    // the palm's skin, measured on the skinned hand laid flat: the height of the palm surface
    // under the middle of the hand, and the whole underside as a height field for contacts
    this.apply(POSES.flat);
    const S2 = this.samples(1, true);
    let py = 0, pn = 0;
    for (const p of S2) if (Math.abs(p.x) < 0.014 && p.z > -0.005 && p.z < 0.02 && p.y < 0) { py += p.y; pn++; }
    const below = S2.filter((p) => Math.abs(p.x) < 0.014 && p.z > -0.005 && p.z < 0.02);
    this.palmY = below.length ? Math.min(...below.map((p) => p.y)) : -0.012;
    void py; void pn;
    this.apply(this.pose);
  }
  /* write the joint angles of a pose and solve the chains */
  apply(P) {
    this.pose = P;
    if (!this.loaded) return;
    FINGERS.forEach((f, i) => {
      this.ang[f + '-phalanx-proximal'] = [P.f[i][0], P.s[i], 0];
      this.ang[f + '-phalanx-intermediate'] = [P.f[i][1], 0, 0];
      this.ang[f + '-phalanx-distal'] = [P.f[i][2], 0, 0];
    });
    this.ang['thumb-metacarpal'] = [P.t[0], 0, P.t[1]];
    this.ang['thumb-phalanx-proximal'] = [P.t[2], 0, 0];
    this.ang['thumb-phalanx-distal'] = [P.t[3], 0, 0];
    for (const c of this.chains) this._solveChain(c);
  }
  _local(name, out) {
    const A = this.axes[name], a = this.ang[name];
    if (!A || !a) return out.identity();
    const q = _qa.setFromAxisAngle(A.flex, a[0]);
    if (a[1]) q.multiply(_qb.setFromAxisAngle(A.spread, a[1] * this.side));
    if (a[2]) q.multiply(_qb.setFromAxisAngle(A.abd, a[2]));
    return out.makeRotationFromQuaternion(q);
  }
  _solveChain(c) {
    const B = this.B;
    _mP.copy(this.rest[c[0]]).multiply(this._local(c[0], _mR));
    _mP.decompose(B[c[0]].position, B[c[0]].quaternion, _s1);
    for (let i = 1; i < c.length; i++) {
      _mP.multiply(this.relRest[c[i]]).multiply(this._local(c[i], _mR));
      _mP.decompose(B[c[i]].position, B[c[i]].quaternion, _s1);
    }
  }
  /* a joint's origin in the hand frame, from what the solver just wrote */
  jointLocal(n, out) { const b = this.B[n]; b.updateMatrix(); return out.setFromMatrixPosition(b.matrix).applyMatrix4(this.toHand); }
  /* skinned surface points, in the hand frame (local = true) or the world */
  samples(step = 3, local = false) {
    const out = [];
    if (!this.mesh) return out;
    this.group.updateMatrixWorld(true);
    const m = this.mesh, n = m.geometry.attributes.position.count, v = V3();
    m.skeleton.update();
    const inv = local ? this.group.matrixWorld.clone().invert() : null;
    for (let i = 0; i < n; i += step) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (inv) v.applyMatrix4(inv); out.push(v.clone()); }
    return out;
  }
  /* test points along one finger (or the thumb), hand frame, with their skin radius */
  fingerPoints(i, out = []) {
    out.length = 0;
    const names = i < 4 ? [FINGERS[i] + '-phalanx-proximal', FINGERS[i] + '-phalanx-intermediate', FINGERS[i] + '-phalanx-distal', FINGERS[i] + '-tip']
      : ['thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'];
    const js = names.map((n) => this.jointLocal(n, V3()));
    for (let k = 0; k < js.length - 1; k++) {
      for (const u of [0, 0.5]) out.push([js[k].clone().lerp(js[k + 1], u), i < 4 ? 0.0088 - k * 0.0006 : 0.0098 - k * 0.0006]);
    }
    const tip = js[js.length - 1], dir = tip.clone().sub(js[js.length - 2]).normalize();
    out.push([tip.clone(), 0.0072]);
    // the pad of the fingertip lies past the tip joint
    out.push([tip.clone().addScaledVector(dir, 0.0055), 0.0058]);
    return out;
  }
  /* Close each finger round a cylinder (hand frame: point c, unit axis a, radius r) until it
     first touches. dist: how the curl is shared between the three joints. Cached per grip. */
  wrap(key, base, c, a, r, { dist = [1, 1.25, 0.72], thumb = null, maxC = 1.7 } = {}) {
    if (!this.loaded) return base;
    if (this.gripCache.has(key)) return this.gripCache.get(key);
    const P = clonePose(base);
    const off = (p) => { const d = p.clone().sub(c); d.addScaledVector(a, -d.dot(a)); return d.length(); };
    const touches = (i) => this.fingerPoints(i).some(([p, rad]) => off(p) < r + rad);
    for (let i = 0; i < 4; i++) {
      let cBest = 0;
      for (let k = 0; k <= 60; k++) {
        const cc = (k / 60) * maxC;
        P.f[i] = dist.map((d, j) => base.f[i][j] + d * cc);
        this.apply(P);
        if (touches(i)) break;
        cBest = cc;
      }
      P.f[i] = dist.map((d, j) => base.f[i][j] + d * cBest);
    }
    if (thumb && thumb.fixed) P.t = thumb.fixed.slice();
    else if (thumb) {
      // the thumb swings over until it touches the handle or rests on the index finger
      let tBest = 0;
      const idx = this.fingerPoints(0).map(([p, rr]) => [p.clone(), rr]);
      // only the last two segments of the thumb can land on the handle or the index finger
      const gap = (tp) => {
        let g = 1;
        for (const [p, rad] of tp.slice(2)) { g = Math.min(g, off(p) - r - rad); for (const [q, rq] of idx) g = Math.min(g, p.distanceTo(q) - rad - rq); }
        return g;
      };
      P.t = thumb[0].slice(); this.apply(P);
      const g0 = Math.min(0, gap(this.fingerPoints(4)));
      for (let k = 0; k <= 50; k++) {
        const cc = k / 50;
        P.t = thumb[0].map((v, j) => lerp(v, thumb[1][j], cc));
        this.apply(P);
        if (gap(this.fingerPoints(4)) < g0 - 1e-4) break;
        tBest = cc;
      }
      P.t = thumb[0].map((v, j) => lerp(v, thumb[1][j], tBest));
    }
    this.apply(P);
    this.gripCache.set(key, P);
    return P;
  }
}
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _mP = new THREE.Matrix4(), _mR = new THREE.Matrix4(), _s1 = V3();

/* ------------------------------------------------------------------ forearm and sleeve */

/* The forearm runs from the cut end of the hand to an elbow that sits just outside the bottom
   edge of the picture; there is no upper arm to draw. Its section is not an ellipse: a flat,
   narrow wrist with the two styloid knobs, the flexor and extensor masses swelling toward the
   elbow, the subcutaneous ridge of the ulna along the back, and the flexor tendons standing
   on the inside of the wrist when the hand grips. The jacket sleeve is rolled to just below
   the elbow: a folded band of cotton drill, two turns thick, and above it the loose sleeve,
   which follows the arm out of the frame. */
const NA = 34, NR = 36;                   // forearm rings along, points round
const LF = 0.265;                         // wrist to elbow
const S0 = -0.06, S1 = 0.84;              // forearm drawn from inside the hand to under the cuff
const CUFF0 = 0.56, CUFF_H = 0.052;       // the band: where it starts (s) and how tall (m)

/* half-widths across (rx, radial–ulnar) and through (ry, back–palm), s: 0 wrist → 1 elbow */
function foreR(s, cap) {
  const wrist = smooth01(clamp(s / 0.16));
  const rxAim = cap.rx * 1.0 + (0.04 - cap.rx) * ease(clamp((s - 0.06) / 0.66));
  const ryAim = cap.ry * 1.02 + (0.034 - cap.ry) * ease(clamp((s - 0.04) / 0.62));
  const rx = lerp(cap.rx * 1.03, rxAim, wrist);
  const ry = lerp(cap.ry * 1.08, ryAim, wrist);
  return [rx, ry];
}
/* the shape of the section at s, angle a (a = 0 along +X, a = π/2 the back of the arm).
   rs: +1 when +X is the thumb (radial) side. grip 0..1 raises the wrist tendons. */
function foreShape(s, a, rs, grip) {
  const u = Math.cos(a) * rs, v = Math.sin(a);           // u > 0 radial, v > 0 dorsal
  const lobe = (cu, cv, w) => { const d = Math.acos(clamp(u * cu + v * cv, -1, 1)); return Math.exp(-(d / w) * (d / w)); };
  const n = 1 / Math.hypot(1, 1);
  let k = 1;
  // extensors and brachioradialis: the radial-dorsal mass that makes the forearm's top line
  k += 0.16 * ease(clamp((s - 0.22) / 0.5)) * lobe(0.78, 0.62, 0.62);
  // the flexor mass on the inside, a little to the ulnar side
  k += 0.13 * ease(clamp((s - 0.18) / 0.5)) * lobe(-0.3, -0.95, 0.7);
  // the ulna: a hard ridge along the ulnar border of the back, a shallow groove beside it
  const ul = clamp(1 - Math.abs(s - 0.5) / 0.48);
  k += 0.035 * ul * lobe(-0.76, 0.65, 0.16) - 0.03 * ul * lobe(-0.25, 0.97, 0.22);
  // the two styloids at the wrist
  const wr = Math.exp(-Math.pow((s - 0.035) / 0.05, 2));
  k += 0.11 * wr * lobe(-n, n, 0.3) + 0.06 * wr * lobe(1, 0.05, 0.35);
  // flexor tendons on the inside of the wrist (radialis and palmaris), proud when gripping
  const td = (0.4 + 0.6 * grip) * clamp(1 - s / 0.34) * smoothstep01(clamp(s / 0.04));
  k += 0.05 * td * lobe(0.32, -0.95, 0.09) + 0.04 * td * lobe(-0.04, -1, 0.08);
  // a flatter, squarer wrist: a superellipse that rounds out up the arm
  const e = lerp(2.9, 2.0, ease(clamp(s / 0.45)));
  const ca = Math.cos(a), sa = Math.sin(a);
  const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / e), sy = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / e);
  return [sx * k, sy * k];
}
const smoothstep01 = (u) => u * u * (3 - 2 * u);

function sweepGeometry(nAlong, nRound, colors = false) {
  const g = new THREE.BufferGeometry();
  const n = nAlong * (nRound + 1);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('aRest', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  if (colors) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  const idx = [];
  for (let i = 0; i < nAlong - 1; i++) for (let j = 0; j < nRound; j++) {
    const a = i * (nRound + 1) + j, b = a + nRound + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  g.setIndex(idx);
  return g;
}
/* normals from the faces, the seam column welded so the ring closes without a crease */
function sweepNormals(g, nAlong, nRound) {
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i < nAlong; i++) {
    const a = i * (nRound + 1), b = a + nRound;
    const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
  }
  n.needsUpdate = true;
}

class ChefArm {
  constructor(side, mats, opts = {}) {
    this.side = side;
    this.hand = new ChefHand(side, opts);
    this.root = new THREE.Group();
    this.root.add(this.hand.group);
    this.fore = new THREE.Mesh(sweepGeometry(NA, NR), mats.arm);
    this.fore.frustumCulled = false; this.fore.castShadow = true; this.fore.receiveShadow = true;
    // the cuff band and the sleeve are built once in the frame of the cuff, then placed
    this.cloth = new THREE.Group();
    this.cloth.matrixAutoUpdate = false;
    this.root.add(this.fore, this.cloth);
    this.mats = mats;
    this.root.visible = false;
    this.want = { m: new THREE.Matrix4(), pose: POSES.rest, w: 0, drape: null };
    this.cur = { p: V3(0, -0.4, 0.8), q: new THREE.Quaternion(), w: 0, init: false };
    this.elbow = V3(); this.shoulder = V3(); this.wristW = V3();
    this.dirSm = null;
  }
  /* the band and the sleeve, in the cuff frame: X, Y as the forearm's section, Z up the arm
     from the bottom of the band */
  buildCloth() {
    const cap = this.hand.cap, rs = this.side;
    const armAt = (z, a) => {
      const s = CUFF0 + z / LF;
      const [rx, ry] = foreR(Math.min(1, s), cap);
      const [sx, sy] = foreShape(Math.min(1, s), a, rs, 0);
      return [sx * rx, sy * ry];
    };
    const seed = rs > 0 ? 1.7 : 4.1;
    /* ---- the band: a closed profile walked round the fold, swept round the arm ---- */
    {
      const H = CUFF_H, t = 0.0014;                         // band height, one layer of drill
      const prof = [];                                      // [out (m), z (m), layer-edge flag]
      const arc = (cd, cz, r, a0, a1, n) => { for (let k = 0; k <= n; k++) { const a = lerp(a0, a1, k / n); prof.push([cd + Math.cos(a) * r, cz + Math.sin(a) * r]); } };
      // under the band, against the skin, then round the bottom fold onto the face
      prof.push([-0.003, H * 0.42]);
      arc(0.0042, 0.0034, 0.003, Math.PI, Math.PI * 1.5, 4);          // inside of the bottom fold
      arc(0.0042, 0.0034, 0.003, -Math.PI * 0.5, 0, 4);                // outside of it
      // the face of the lower turn, up to the edge of the upper turn, which stands proud of it
      prof.push([0.0072, H * 0.28], [0.0073, H * 0.5]);
      arc(0.0073 + 0.0011, H * 0.55, 0.0011, -Math.PI * 0.6, 0, 3);
      // the face of the upper turn, to the top fold
      prof.push([0.0084 + t * 0.2, H * 0.72], [0.0083, H * 0.86]);
      arc(0.0053, H - 0.003, 0.003, 0, Math.PI * 0.5, 4);              // over the top fold
      arc(0.0053, H - 0.003, 0.003, Math.PI * 0.5, Math.PI, 4);
      prof.push([-0.003, H * 0.7], prof[0]);
      const NP = prof.length, NRb = 72;
      const pos = [], col = [], uv = [], idx = [];
      // where the band gathers: a few soft pinches round it, each running a little diagonal
      const pinches = [[0.4, 1.0], [1.55, 0.7], [2.5, 1.2], [3.6, 0.8], [4.7, 1.1], [5.6, 0.6]].map(([a, k]) => [a + seed * 0.3, k]);
      for (let j = 0; j <= NRb; j++) {
        const a = (j / NRb) * Math.PI * 2;
        for (let k = 0; k < NP; k++) {
          const [d0, z0] = prof[k];
          let d = d0, z = z0;
          let crease = 0;
          for (const [pa, pk] of pinches) {
            const da = Math.atan2(Math.sin(a - pa - (z0 / H - 0.5) * 0.35), Math.cos(a - pa - (z0 / H - 0.5) * 0.35));
            crease += pk * Math.exp(-(da / 0.11) * (da / 0.11));
          }
          // a crease pulls the face in and lifts the bottom edge a touch; the band also swells softly
          d -= 0.0013 * crease * smoothstep01(clamp(d0 / 0.007));
          d += 0.0006 * Math.sin(a * 4 + seed) * Math.sin(a * 2.3 + z0 * 90);
          z += 0.0016 * Math.sin(a * 3 + seed * 2) + 0.0009 * crease * (z0 < H * 0.3 ? 1 : -0.5);
          const [ax, ay] = armAt(clamp(z, 0, H), a);
          const L = Math.hypot(ax, ay) || 1;
          pos.push(ax + (ax / L) * d, ay + (ay / L) * d, z);
          // shade the hollows: inside the folds and in the creases the cloth sees less light
          const occ = 1 - 0.32 * crease * smoothstep01(clamp(d0 / 0.007)) - (d0 < 0.004 ? 0.35 : 0) - (k > 12 && k < 16 ? 0.12 : 0);
          col.push(occ, occ, occ * 0.99);
          uv.push(j / NRb * 7, z / 0.03);
        }
      }
      for (let j = 0; j < NRb; j++) for (let k = 0; k < NP - 1; k++) {
        const A = j * NP + k, B = A + NP;
        idx.push(A, A + 1, B, A + 1, B + 1, B);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, this.mats.jacket);
      m.castShadow = true; m.receiveShadow = true;
      this.cloth.add(m);
    }
    /* ---- the sleeve above it: loose drill, gathered just above the band, long folds up the
       arm, a crease where the elbow bends, out of the picture ---- */
    {
      const NZ = 120, NRs = 72, Ls = 0.9;
      const pos = [], col = [], uv = [], idx = [];
      for (let i = 0; i <= NZ; i++) {
        const tz = i / NZ;
        const z = CUFF_H * 0.62 + Math.pow(tz, 1.35) * Ls;         // finer rings near the band
        const above = z - CUFF_H;
        for (let j = 0; j <= NRs; j++) {
          const a = (j / NRs) * Math.PI * 2;
          const [ax, ay] = armAt(Math.min(LF * (1 - CUFF0), z), a);
          const L = Math.hypot(ax, ay) || 1;
          // the slack: tight where it goes into the band, loose above
          const slack = 0.004 + 0.012 * smoothstep01(clamp(above / 0.06));
          // gathered rings just above the band, where the roll pushed the cloth up
          const gather = 0.003 * Math.max(0, Math.sin(above * 260 + Math.sin(a * 2 + seed) * 1.5)) * Math.exp(-Math.max(0, above) / 0.035) * smoothstep01(clamp(above / 0.006));
          // long folds that run up the sleeve and twist a little
          let fold = 0;
          for (const [f, ph, amp] of [[3, seed, 1], [5, seed * 2.1, 0.55], [2, seed * 0.7, 0.7]]) fold += amp * Math.pow(0.5 + 0.5 * Math.sin(a * f + ph + above * 3), 2.2);
          fold *= 0.0042 * smoothstep01(clamp(above / 0.05));
          // the elbow crease: on the inside of the arm, where it bends, the cloth buckles
          const ez = LF * (1 - CUFF0) - 0.01;
          const inside = Math.pow(Math.max(0, -Math.sin(a)), 2);
          const buckle = 0.005 * inside * Math.exp(-Math.pow((z - ez) / 0.05, 2)) * Math.max(0, Math.sin(z * 150 + a * 3));
          const d = slack + gather + fold + buckle;
          pos.push(ax + (ax / L) * d, ay + (ay / L) * d, z);
          const occ = 1 - 0.28 * (fold / 0.0042) * 0.4 - 0.4 * (gather / 0.003) * 0.5 - (above < 0.004 ? 0.25 : 0) - 0.4 * (buckle / 0.005);
          col.push(occ, occ, occ * 0.99);
          uv.push(j / NRs * 7, z / 0.03);
        }
      }
      for (let i = 0; i < NZ; i++) for (let j = 0; j < NRs; j++) {
        const A = i * (NRs + 1) + j, B = A + NRs + 1;
        idx.push(A, B, A + 1, A + 1, B, B + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      sweepNormals(g, NZ + 1, NRs);
      const m = new THREE.Mesh(g, this.mats.jacket);
      m.castShadow = true; m.receiveShadow = true;
      this.cloth.add(m);
    }
    this.clothBuilt = true;
  }
}

/* ------------------------------------------------------------------ the pair */

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = V3(), _s = V3(1, 1, 1);
const _a = V3(), _b = V3(), _c = V3(), _d = V3(), _e = V3();

export function createChefArms(scene, opts = {}) {
  const mats = { arm: armSkin(), jacket: jacketMaterial() };
  const arms = { R: new ChefArm(1, mats, opts), L: new ChefArm(-1, mats, opts) };
  for (const k of ['R', 'L']) scene.add(arms[k].root);
  const ensureLoaded = () => Promise.all([arms.R.hand.ensureLoaded(), arms.L.hand.ensureLoaded()]);
  const api = {
    R: arms.R, L: arms.L, mats,
    get loaded() { return arms.R.hand.loaded && arms.L.hand.loaded; },
    get ready() { return ensureLoaded(); },
    ensureLoaded,
    /* the height of the surface the hands must come in over (the counter top), or null */
    /* the surface the hands must come in over: a height, or a function (x, z) → height for a
       station with boards and irons standing on the counter */
    setFloor(y) { arms.R.floor = y; arms.L.floor = y; },
    /* drop everything back to idle (a new station) */
    reset() { for (const a of [arms.R, arms.L]) { a.want.w = 0; a.cur.w = 0; a.cur.init = false; a.want.drape = null; a.dirSm = null; } },
    /* the hand frame placed directly (world matrix), with a pose and an engagement 0..1 */
    set(side, m, pose, w, drape = null) {
      const a = side === 'R' ? arms.R : arms.L;
      a.want.m.copy(m); a.want.pose = pose; a.want.w = w; a.want.drape = drape;
    },
    idle(side) { const a = side === 'R' ? arms.R : arms.L; a.want.w = 0; a.want.drape = null; },
    hand(side) { return (side === 'R' ? arms.R : arms.L).hand; },
    update(camera, dt) { for (const a of [arms.R, arms.L]) driveArm(a, camera, dt); },
    show(v) { for (const a of [arms.R, arms.L]) a.root.visible = v && a.hand.loaded; },
    /* how close to the lens the arm may come before it dissolves (metres): a last resort only */
    fade(skinNear, skinFar, clothNear, clothFar) {
      mats.arm.userData.fade.value.set(skinNear, skinFar);
      mats.jacket.userData.fade.value.set(clothNear, clothFar);
    },
    dispose() {
      for (const a of [arms.R, arms.L]) { scene.remove(a.root); a.fore.geometry.dispose(); a.cloth.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
      mats.arm.dispose(); mats.jacket.dispose();
    }
  };
  return api;
}

/* Where the elbow goes: on the far side of the bottom edge of the picture, out to the side of
   its hand, a little nearer the lens than the wrist — so the forearm always enters the frame
   from below, the way a cook's own arms do, and the sleeve leaves it the same way. */
const _ndc = V3();
function elbowDir(A, camera, wristW) {
  const C = V3().setFromMatrixPosition(camera.matrixWorld);
  const fwd = V3().setFromMatrixColumn(camera.matrixWorld, 2).negate();
  const depth = wristW.clone().sub(C).dot(fwd);
  const nearK = clamp((0.54 - depth) / 0.24, 0, 1);
  _ndc.set(A.side * lerp(0.62, 0.78, nearK), lerp(-1.45, -1.74, nearK), 0.5).unproject(camera);
  const ray = _ndc.sub(C).normalize();
  const target = C.clone().addScaledVector(ray, (depth * 0.78) / Math.max(0.2, ray.dot(fwd)));
  return target.sub(wristW).normalize();
}

function driveArm(A, camera, dt) {
  const H = A.hand;
  // a hand with nothing to do is not in the picture at all
  A.root.visible = H.loaded && A.want.w > 0.02;
  if (!A.root.visible) return;
  if (!A.clothBuilt) A.buildCloth();
  camera.updateMatrixWorld();
  const W = A.want;
  W.m.decompose(_p, _q, _s);
  const w = ease(W.w);
  // idle: the hand is below the frame, on the line its forearm will come in along
  const dIn = elbowDir(A, camera, _p);
  const idleP = _p.clone().addScaledVector(dIn, 0.42);
  const camUp = V3().setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  const iZ = dIn.clone().negate();
  const iY = camUp.clone().addScaledVector(iZ, -camUp.dot(iZ)).normalize();
  const iX = iY.clone().cross(iZ);
  const idleQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(iX, iY, iZ));
  // in from below the frame on an arc that clears the work
  const u = w, iu = 1 - u;
  /* the arc the hand comes in on: over the counter and over whatever is standing on it (a fish
     on a board, a pot), so it reaches its place from above instead of through the work */
  const ctrl = idleP.clone().lerp(_p, 0.55);
  const floorAt = (x, z) => (A.floor == null ? -1e9 : typeof A.floor === 'function' ? A.floor(x, z) : A.floor);
  ctrl.y = Math.max(ctrl.y, _p.y + 0.08, floorAt(ctrl.x, ctrl.z) + 0.14);
  const P = V3().addScaledVector(idleP, iu * iu).addScaledVector(ctrl, 2 * iu * u).addScaledVector(_p, u * u);
  /* The hand waits below the frame, which is below the counter: on its way in it slides up over
     the counter's edge and over any board on it, never through them. Only the travel is held
     up, not the place it goes to. */
  if (A.floor != null && u < 0.999) {
    const k = 1 - smooth01(clamp((u - 0.8) / 0.2));
    P.y = Math.max(P.y, floorAt(P.x, P.z) + 0.045 * k);
  }
  const Q = idleQ.clone().slerp(_q, ease(clamp((w - 0.1) / 0.8)));
  H.group.position.copy(P); H.group.quaternion.copy(Q); H.group.scale.set(1, 1, 1);
  H.group.updateMatrixWorld(true);
  const pk = clamp((w - 0.55) / 0.42);
  let pose = mixPose(POSES.relaxed, W.pose || POSES.rest, ease(pk));
  if (W.drape && w > 0.7) pose = drape(H, pose, W.drape);
  H.apply(pose);
  // how hard the hand is closed: the wrist tendons show with it
  const grip = clamp((pose.f.reduce((s, f) => s + f[0] + f[1], 0) / 8 - 0.3) / 0.7);
  const hm = H.group.matrixWorld;
  const wristW = H.wristLocal.clone().applyMatrix4(hm);
  const capC = H.cap.c.clone().applyMatrix4(hm);
  const hX = V3().setFromMatrixColumn(hm, 0).normalize();
  const hY = V3().setFromMatrixColumn(hm, 1).normalize();
  const hZ = V3().setFromMatrixColumn(hm, 2).normalize();
  // the elbow, eased so the arm sways rather than jumps; the wrist bends at most ~55° off it
  let dir = elbowDir(A, camera, wristW);
  {
    // the wrist bends at most ~57° off the line of the hand
    const back = hZ.clone().negate();
    const ang = dir.angleTo(back);
    if (ang > 1.0) dir = back.clone().lerp(dir, 1.0 / ang).normalize();
  }
  if (!A.dirSm || !(dt > 0)) A.dirSm = dir.clone(); else A.dirSm.lerp(dir, 1 - Math.exp(-dt * 8)).normalize();
  const E = wristW.clone().addScaledVector(A.dirSm, LF);
  A.elbow.copy(E); A.wristW.copy(wristW); A.shoulder.copy(E);
  buildForearm(A, capC, hX, hY, hZ, E, grip);
}

/* Drape the fingers of a flat hand onto a surface: each finger bends down (or lifts a little)
   until its first point meets the surface below it. surf(x, z) → world height or null. */
function drape(H, pose, surf) {
  const P = clonePose(pose);
  const m = H.group.matrixWorld;
  const wp = V3();
  const clear = (i) => {
    for (const [p, r] of H.fingerPoints(i)) {
      wp.copy(p).applyMatrix4(m);
      const y = surf(wp.x, wp.z);
      if (y != null && wp.y < y + r * 0.92) return false;
    }
    return true;
  };
  for (let i = 0; i < 4; i++) {
    const b = pose.f[i];
    let best = -0.2;
    for (let k = 0; k <= 15; k++) {
      const c = -0.2 + k * 0.05;
      P.f[i] = [b[0] + c * 0.75, b[1] + c * 0.55, b[2] + c * 0.35];
      H.apply(P);
      if (!clear(i)) break;
      best = c;
    }
    P.f[i] = [b[0] + best * 0.75, b[1] + best * 0.55, b[2] + best * 0.35];
  }
  /* the thumb of a flat hand hangs beside the palm and is not covered by the palm's lift: if it
     would go into the surface, it is drawn in toward the palm (its own flexion, step by step)
     until it lies on it */
  H.apply(P);
  if (!clear(4)) {
    /* the smallest swing of the thumb's root (out of the palm's plane, and toward or away from
       the index) that brings it up onto the surface; tried both ways, nearest first */
    const t0 = P.t.slice();
    let ok = false;
    for (const d of [0.15, -0.15, 0.3, -0.3, 0.45, -0.45, 0.6, -0.6, 0.8, -0.8, 1.0, -1.0]) {
      for (const f of [0, 0.5, -0.5]) {
        P.t = [t0[0] + d * f, t0[1] + d, t0[2] * 0.6, t0[3] * 0.6];
        H.apply(P);
        if (clear(4)) { ok = true; break; }
      }
      if (ok) break;
    }
    if (!ok) P.t = t0;
  }
  return P;
}

/* the forearm from the cut end of the hand to under the cuff, then the cloth placed on it */
function buildForearm(A, capC, hX, hY, hZ, E, grip) {
  const cap = A.hand.cap, rs = A.side;
  const P0 = capC, P3 = E;
  const span = P0.distanceTo(P3);
  const toE = P3.clone().sub(P0).normalize();
  const P1 = P0.clone().addScaledVector(hZ, -0.045);
  const P2 = P3.clone().addScaledVector(toE, -span * 0.8);
  const bez = (t, o) => {
    const u = 1 - t;
    return o.set(0, 0, 0).addScaledVector(P0, u * u * u).addScaledVector(P1, 3 * u * u * t).addScaledVector(P2, 3 * u * t * t).addScaledVector(P3, t * t * t);
  };
  const g = A.fore.geometry;
  const pos = g.attributes.position, rest = g.attributes.aRest;
  let X = hX.clone(), Y = hY.clone();
  const cur = V3(), T = V3();
  const frames = [];
  for (let i = 0; i < NA; i++) {
    const s = lerp(S0, S1, i / (NA - 1));
    const t = clamp(s);
    bez(t, cur);
    if (s < 0) cur.addScaledVector(hZ, -s * span);
    if (s <= 0) T.copy(hZ);
    else T.copy(bez(t + 0.01, _a)).sub(bez(Math.max(0, t - 0.01), _b)).normalize().negate();
    if (i > 0) {
      const ax = _c.copy(frames[i - 1].T).cross(T);
      const sn = ax.length();
      if (sn > 1e-6) { const an = Math.asin(Math.min(1, sn)); ax.normalize(); X.applyAxisAngle(ax, an); Y.applyAxisAngle(ax, an); }
    } else { X.addScaledVector(T, -X.dot(T)).normalize(); Y.copy(T).cross(X).normalize(); }
    frames.push({ s, c: cur.clone(), T: T.clone(), X: X.clone(), Y: Y.clone() });
  }
  frames.forEach((fr, i) => {
    const sC = Math.max(0, fr.s);
    const [rx, ry] = foreR(sC, cap);
    // The leading ring sits inside the hand, then opens to cover the wrist cap.
    const overlap = lerp(0.88, 1, smooth01(clamp((fr.s - S0) / -S0)));
    for (let j = 0; j <= NR; j++) {
      const a = (j / NR) * Math.PI * 2;
      const [sx, sy] = foreShape(sC, a, rs, grip);
      const x = sx * rx * overlap, y = sy * ry * overlap;
      const v = i * (NR + 1) + j;
      pos.setXYZ(
        v,
        fr.c.x + fr.X.x * x + fr.Y.x * y,
        fr.c.y + fr.X.y * x + fr.Y.y * y,
        fr.c.z + fr.X.z * x + fr.Y.z * y
      );
      rest.setXYZ(v, x * rs, y, fr.s * LF);
    }
  });
  pos.needsUpdate = true; rest.needsUpdate = true;
  sweepNormals(g, NA, NR);
  g.computeBoundingSphere();
  // the cloth, in the frame of the forearm at the bottom of the band
  const sb = CUFF0;
  const iB = Math.round((sb - S0) / (S1 - S0) * (NA - 1));
  const F = frames[Math.max(0, Math.min(NA - 1, iB))];
  // the frame's axis up the arm (toward the elbow)
  const Z = F.T.clone().negate();
  _m.makeBasis(F.X, F.Y, Z).setPosition(F.c);
  A.cloth.matrix.copy(_m);
  A.cloth.matrixWorldNeedsUpdate = true;
}

/* ------------------------------------------------------------------ grips */

/* A grip spec, in the hand frame: where the handle's axis runs (through c along a) and its
   radius, and the pose the fingers close from. Solved once per hand. */
export function gripPose(hand, kind, r) {
  const side = hand.side;
  const key = `${kind}:${r.toFixed(4)}`;
  const spec = gripSpec(hand, kind, r);
  if (!hand.loaded) return { pose: POSES.relaxed, ...spec };
  const P = hand.wrap(key, spec.base, spec.c, spec.a, r, spec.opts);
  void side;
  return { pose: P, ...spec };
}
function gripSpec(hand, kind, r) {
  const side = hand.side;
  const py = hand.palmY != null && isFinite(hand.palmY) ? hand.palmY : -0.02;
  // the handle beds into the crease at the base of the fingers, a little proud of the palm's lowest point
  const cy = py * 0.62 - r;
  const base = { f: [[0.25, 0.35, 0.2], [0.3, 0.4, 0.2], [0.3, 0.4, 0.2], [0.32, 0.4, 0.2]], s: [0.1, 0.01, -0.05, -0.13], t: [0.2, 0.5, 0.2, 0.1] };
  if (kind === 'knife') {
    // the handle diagonal across the palm, butt at the heel of the hand; the thumb along the
    // side of the handle toward the bolster, the index a little forward of the others
    // a knife lies across the palm on a diagonal, butt in the heel of the hand, so it runs on
    // from the forearm rather than across it
    const a = V3(Math.cos(0.72), 0, Math.sin(0.72) * side).normalize();
    return { c: V3(0, cy, 0.02), a, base, opts: { dist: [1, 1.2, 0.7], thumb: { fixed: [0.36, 0.6, 0.3, 0.22] } } };
  }
  if (kind === 'wide') {
    const a = V3(Math.cos(0.2), 0, Math.sin(0.2) * side).normalize();
    return { c: V3(0, cy, 0.03), a, base: { f: [[0.1, 0.2, 0.1], [0.1, 0.2, 0.1], [0.12, 0.2, 0.1], [0.14, 0.22, 0.1]], s: [0.14, 0.02, -0.07, -0.16], t: [0.3, 0.5, 0.1, 0.05] },
      opts: { dist: [0.9, 1.0, 0.6], thumb: { fixed: [0.42, 0.9, 0.3, 0.2] } } };
  }
  // a plain handle: spatula, skimmer, strainer, spoon, pan; the thumb laid along the top
  const a = V3(Math.cos(0.36), 0, Math.sin(0.36) * side).normalize();
  return { c: V3(0, cy, 0.026), a, base, opts: { dist: [1, 1.22, 0.72], thumb: { fixed: [0.32, 0.62, 0.3, 0.2] } } };
}

/* The hand frame (world) that puts a grip on a tool: the handle in tool space runs through
   `c` along `axis` (pointing toward the business end); `up` is where the back of the hand
   should face. For the right hand the thumb side is toward the business end. */
export function handOnHandle(hand, tool, spec, { c, axis, up, fingers = null }, out = new THREE.Matrix4()) {
  tool.updateMatrixWorld(true);
  const mw = tool.matrixWorld;
  const Cw = c.clone().applyMatrix4(mw);
  const Aw = axis.clone().transformDirection(mw);
  const Uw = up.clone().transformDirection(mw);
  if (fingers) {
    // the fingers run along a·sinθ + (a × up)·side·cosθ; turn the axis round if they would point away
    const Uo0 = Uw.clone().addScaledVector(Aw, -Uw.dot(Aw)).normalize();
    const Z0 = Aw.clone().cross(Uo0);
    const sa = spec.a.z * hand.side, ca = Math.abs(spec.a.x);
    const fd = Aw.clone().multiplyScalar(sa).addScaledVector(Z0, hand.side * ca);
    if (fd.dot(fingers) < 0) Aw.negate();
  }
  // in the hand: the handle axis, pointed so the thumb side leads
  const ah = spec.a.clone().multiplyScalar(hand.side);
  const yh = V3(0, 1, 0).addScaledVector(ah, -ah.y).normalize();
  const zh = ah.clone().cross(yh);
  const Uo = Uw.addScaledVector(Aw, -Uw.dot(Aw)).normalize();
  const Zw = Aw.clone().cross(Uo);
  const Mh = new THREE.Matrix4().makeBasis(ah, yh, zh);
  const Mw = new THREE.Matrix4().makeBasis(Aw, Uo, Zw);
  const R = Mw.multiply(Mh.transpose());
  const off = spec.c.clone().applyMatrix4(R);
  out.copy(R).setPosition(Cw.sub(off));
  return out;
}

/* A flat hand laid on a point with its palm down, fingers pointing along `fwd` (world). */
export function handFlatAt(hand, point, fwd, normal = V3(0, 1, 0), lift = 0.0, out = new THREE.Matrix4()) {
  const Y = normal.clone().normalize();
  const Z = fwd.clone().addScaledVector(Y, -fwd.dot(Y)).normalize();
  const X = Y.clone().cross(Z);
  out.makeBasis(X, Y, Z);
  const py = hand.palmY != null && isFinite(hand.palmY) ? hand.palmY : -0.012;
  // the palm surface sits on the point
  const off = V3(0, py - lift, 0.0).applyMatrix4(new THREE.Matrix4().extractRotation(out));
  out.setPosition(point.clone().sub(off));
  return out;
}

/* A flat hand rested on a curved surface surf(x, z) → height (or null): tilted to the surface
   at `point`, then raised until no part of the palm's underside is below it. */
export function handFlatOn(hand, surf, point, fwd, out = new THREE.Matrix4(), clearance = 0.0008) {
  const e = 0.012;
  const h0 = surf(point.x, point.z) ?? point.y;
  const hx = (surf(point.x + e, point.z) ?? h0) - (surf(point.x - e, point.z) ?? h0);
  const hz = (surf(point.x, point.z + e) ?? h0) - (surf(point.x, point.z - e) ?? h0);
  const n = V3(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
  if (n.y < 0.82) { const hz2 = Math.hypot(n.x, n.z) || 1; const k = Math.sqrt(1 - 0.82 * 0.82) / hz2; n.set(n.x * k, 0.82, n.z * k); }
  const p = V3(point.x, h0, point.z);
  handFlatAt(hand, p, fwd, n, 0, out);
  if (!hand.loaded) return out;
  if (!hand.under) {
    const prev = hand.pose; hand.apply(POSES.flat);
    // the underside of the palm (not the fingers, which drape on their own)
    // the underside of the palm only: the thumb (on +x for both hands in this frame) is left out
    hand.under = hand.samples(2, true).filter((q) => q.y < 0.0 && q.z < 0.03 && q.z > -0.06 && q.x * hand.side < 0.028);
    hand.apply(prev);
  }
  let lift = 0;
  const w = V3(), up = V3().setFromMatrixColumn(out, 1);
  for (const q of hand.under) {
    w.copy(q).applyMatrix4(out);
    const y = surf(w.x, w.z);
    if (y != null) lift = Math.max(lift, (y + clearance - w.y) / Math.max(0.3, up.y));
  }
  out.elements[12] += up.x * lift; out.elements[13] += up.y * lift; out.elements[14] += up.z * lift;
  return out;
}

/* A pinch: the pads of thumb and index meet at `point`; the back of the hand faces `up`, the
   fingers point along `fwd`. The pinch point in the hand frame is measured from the pose. */
export function pinchPoint(hand, pose) {
  if (!hand.loaded) return V3(0.02 * hand.side, -0.03, 0.07);
  const key = 'pinchpt';
  if (hand.gripCache.has(key)) return hand.gripCache.get(key).clone();
  const prev = hand.pose;
  hand.apply(pose);
  const a = hand.jointLocal('thumb-tip', V3()), b = hand.jointLocal('index-finger-tip', V3());
  const p = a.add(b).multiplyScalar(0.5);
  hand.apply(prev);
  hand.gripCache.set(key, p);
  return p.clone();
}
export function handPinchAt(hand, point, fwd, up, out = new THREE.Matrix4()) {
  const Y = up.clone().normalize();
  const Z = fwd.clone().addScaledVector(Y, -fwd.dot(Y)).normalize();
  const X = Y.clone().cross(Z);
  out.makeBasis(X, Y, Z);
  const off = pinchPoint(hand, POSES.pinch).applyMatrix4(new THREE.Matrix4().extractRotation(out));
  out.setPosition(point.clone().sub(off));
  return out;
}

/* CPU-skinned sample of the hand surface (world), for clipping checks in the probe */
export function handSamples(hand, step = 3) {
  const out = [];
  if (!hand.loaded || !hand.mesh) return out;
  hand.group.updateMatrixWorld(true);
  const m = hand.mesh, n = m.geometry.attributes.position.count, v = V3();
  m.skeleton.update();
  for (let i = 0; i < n; i += step) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); out.push(v.clone()); }
  return out;
}
