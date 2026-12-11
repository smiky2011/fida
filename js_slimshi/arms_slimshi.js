/* First-person hands and standalone arms: sculpted WebXR anatomical hands with subsurface
   human skin shader, 5-digit glossy fingernails, metacarpal palm arch, tendon-coupled phalanges
   (θ_DIP ≈ 0.68 θ_PIP), and technical outdoor ripstop sleeves with Velcro cinch cuffs. */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { clamp, lerp, V } from './core_slimshi.js';
import { ribbedCuff, knitMaterial, clothMaterial, clothTube, makeVelcroCuff } from './cloth_slimshi.js';
import { sdMin, moveShapes } from './contact_slimshi.js';
import { createFitter, metaArch, mat4ToDualQuat } from './gripfit_slimshi.js';
import { applyOptionalCustomStem, customNormalTex } from './customtex_slimshi.js';
import { profile } from './profile_slimshi.js';

function headlessTex(r, g, b, srgb = true) {
  const data = new Uint8Array([r, g, b, 255, r, g, b, 255, r, g, b, 255, r, g, b, 255]);
  const t = new THREE.DataTexture(data, 2, 2);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

const armCustomTexCache = new Map();
function bindCustomTexture(mat, stem, url, { repeat = [1, 1], srgb = true, onApply = null } = {}) {
  applyOptionalCustomStem(mat, 'map', stem, { repeat, srgb, onApply });
  if (typeof document === 'undefined' || typeof Image === 'undefined') return;
  let entry = armCustomTexCache.get(url);
  if (!entry) {
    entry = { tex: null, cbs: [] };
    armCustomTexCache.set(url, entry);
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

const handFiles = { 1: './assets_slimshi/hands/hand_right_slimshi.glb', '-1': './assets_slimshi/hands/hand_left_slimshi.glb' };
const handLoads = {};
function loadHand(side) {
  if (!handLoads[side]) handLoads[side] = new Promise((res, rej) => new GLTFLoader().load(handFiles[side], (g) => res(g.scene), undefined, rej));
  return handLoads[side];
}
const FINGERS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
export const FIT_STATS = { n: 0, ms: 0, cold: 0, max: 0 };
const PHAL = ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal'];

/* ---------- Procedural Subsurface Skin Micro-Relief Fallback Texture ----------
   Seamless 256x256 macro skin albedo in warm healthy outdoor complexion with isotropic
   triangular Langer's micro-furrows and fine pores; streams in optional custom skin map
   via customtex_slimshi.js when available. */
let procSkinTex = null;
function skinMicroTexture() {
  if (procSkinTex) return procSkinTex;
  if (typeof document === 'undefined') return (procSkinTex = headlessTex(217, 172, 138, true));
  const N = 256;
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  g.fillStyle = '#d9a989';
  g.fillRect(0, 0, N, N);
  let seed = 9137;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  // Subtle dermal melanin & capillary blotches
  for (let i = 0; i < 180; i++) {
    const x = rnd() * N, y = rnd() * N, r = 10 + rnd() * 26;
    const warm = rnd() < 0.5;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, warm ? 'rgba(226,146,118,0.10)' : 'rgba(205,156,124,0.08)');
    gr.addColorStop(1, 'rgba(217,169,137,0)');
    g.fillStyle = gr;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      g.beginPath(); g.arc(x + ox, y + oy, r, 0, Math.PI * 2); g.fill();
    }
  }
  // Isotropic triangular skin micro-relief crinkles (3 intersecting orientations)
  g.lineWidth = 0.7;
  for (const ang of [0.22, 1.27, 2.31]) {
    const dx = Math.cos(ang), dy = Math.sin(ang);
    for (let k = 0; k < 56; k++) {
      const p0x = rnd() * N, p0y = rnd() * N, len = 14 + rnd() * 24;
      g.strokeStyle = `rgba(148,100,78,${(0.05 + rnd() * 0.05).toFixed(3)})`;
      for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
        g.beginPath();
        g.moveTo(p0x + ox - dx * len * 0.5, p0y + oy - dy * len * 0.5);
        g.lineTo(p0x + ox + dx * len * 0.5, p0y + oy + dy * len * 0.5);
        g.stroke();
      }
    }
  }
  // Fine pores
  for (let i = 0; i < 900; i++) {
    const x = rnd() * N, y = rnd() * N;
    g.fillStyle = `rgba(135,88,68,${(0.05 + rnd() * 0.06).toFixed(3)})`;
    g.fillRect(x, y, 1.1, 1.1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3.2, 3.2);
  t.anisotropy = 8;
  t.userData.shared = true;
  procSkinTex = t;
  return t;
}

/* ---------- Procedural Microfiber Suede Fallback + Custom Suede Carrier ---------- */
let procSuedeTex = null, suedeCarrierMat = null;
function gloveSuedeTexture() {
  if (procSuedeTex) return procSuedeTex;
  if (typeof document === 'undefined') return (procSuedeTex = headlessTex(150, 118, 88, true));
  const N = 256;
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  const img = g.createImageData(N, N), d = img.data;
  let seed = 4813;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const nap = Math.sin(x * 0.09 + Math.sin(y * 0.05) * 1.6) * 0.05 + (rnd() - 0.5) * 0.14;
      const base = clamp((146 + nap * 46) | 0, 96, 190);
      const i = (y * N + x) * 4;
      d[i] = base;
      d[i + 1] = clamp((base * 0.82 + 14) | 0, 72, 178);
      d[i + 2] = clamp((base * 0.58 + 8) | 0, 44, 134);
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.userData.shared = true;
  procSuedeTex = t;
  return t;
}

const suedeUniformListeners = new Set();
function getSuedeCarrier() {
  if (suedeCarrierMat) return suedeCarrierMat;
  suedeCarrierMat = new THREE.MeshBasicMaterial({ map: gloveSuedeTexture() });
  bindCustomTexture(suedeCarrierMat, 'angler_glove_palm_suede', './assets_slimshi/custom_slimshi/angler_glove_palm_suede_slimshi.jpg', {
    repeat: [1, 1],
    srgb: true,
    onApply: (mat) => {
      for (const u of suedeUniformListeners) u.value = mat.map;
    }
  });
  return suedeCarrierMat;
}

let procBackGloveTex = null, backGloveCarrierMat = null;
function gloveBackTexture() {
  if (procBackGloveTex) return procBackGloveTex;
  if (typeof document === 'undefined') return (procBackGloveTex = headlessTex(92, 106, 110, true));
  const N = 256;
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  const img = g.createImageData(N, N), d = img.data;
  let seed = 7301;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const wave = Math.sin(x * 0.22) * Math.sin(y * 0.18) * 0.07 + (rnd() - 0.5) * 0.08;
      const base = clamp((104 + wave * 44) | 0, 72, 156);
      const i = (y * N + x) * 4;
      d[i] = clamp((base * 0.82) | 0, 58, 144);
      d[i + 1] = clamp((base * 0.94 + 8) | 0, 74, 170);
      d[i + 2] = clamp((base * 0.98 + 14) | 0, 88, 184);
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.userData.shared = true;
  procBackGloveTex = t;
  return t;
}

const backGloveUniformListeners = new Set();
function getBackGloveCarrier() {
  if (backGloveCarrierMat) return backGloveCarrierMat;
  backGloveCarrierMat = new THREE.MeshBasicMaterial({ map: gloveBackTexture() });
  bindCustomTexture(backGloveCarrierMat, 'glove_back_breathable_hex_knit', './assets_slimshi/custom_slimshi/glove_back_breathable_hex_knit_slimshi.jpg', {
    repeat: [1, 1],
    srgb: true,
    onApply: (mat) => {
      for (const u of backGloveUniformListeners) u.value = mat.map;
    }
  });
  return backGloveCarrierMat;
}

let backGloveNormalTex = null;
function getBackGloveNormalTex() {
  if (backGloveNormalTex) return backGloveNormalTex;
  if (typeof document === 'undefined') return (backGloveNormalTex = headlessTex(128, 128, 255, false));
  backGloveNormalTex = customNormalTex('glove_hex_knit_normal_map', { repeat: [1, 1], clampEdge: false });
  return backGloveNormalTex;
}

let procNailTex = null, nailCarrierMat = null;
function fingernailTexture() {
  if (procNailTex) return procNailTex;
  if (typeof document === 'undefined') return (procNailTex = headlessTex(239, 221, 213, true));
  const N = 256;
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  const base = g.createLinearGradient(0, 0, 0, N);
  base.addColorStop(0.0, '#f3d8d0');
  base.addColorStop(0.18, '#edc4bf');
  base.addColorStop(0.42, '#f4ddd7');
  base.addColorStop(0.84, '#fbefe7');
  base.addColorStop(1.0, '#fff7ef');
  g.fillStyle = base;
  g.fillRect(0, 0, N, N);
  const lunula = g.createRadialGradient(N * 0.5, N * 0.18, N * 0.02, N * 0.5, N * 0.18, N * 0.26);
  lunula.addColorStop(0.0, 'rgba(255,247,242,0.92)');
  lunula.addColorStop(0.54, 'rgba(247,228,223,0.36)');
  lunula.addColorStop(1.0, 'rgba(247,228,223,0.00)');
  g.fillStyle = lunula;
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 18; i++) {
    const x = (i + 0.5) * (N / 18);
    g.strokeStyle = `rgba(255,255,255,${(0.026 + (i % 3) * 0.007).toFixed(3)})`;
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(x, N * 0.08);
    g.bezierCurveTo(x + 6, N * 0.32, x - 4, N * 0.68, x + 3, N * 0.94);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  t.userData.shared = true;
  procNailTex = t;
  return t;
}

const nailUniformListeners = new Set();
function getNailCarrier() {
  if (nailCarrierMat) return nailCarrierMat;
  nailCarrierMat = new THREE.MeshBasicMaterial({ map: fingernailTexture() });
  bindCustomTexture(nailCarrierMat, 'hand_fingernail_keratin_lunula', './assets_slimshi/custom_slimshi/hand_fingernail_keratin_lunula_slimshi.jpg', {
    repeat: [1, 1],
    srgb: true,
    onApply: (mat) => {
      for (const u of nailUniformListeners) u.value = mat.map;
    }
  });
  return nailCarrierMat;
}

const HAND_SUBDIV_PASSES = 2;

/* ---------- AAA Subsurface Human Hand + UPF50+ Half-Finger Angler Glove Shader ----------
   1. Volume-Preserving Dual Quaternion Skinning (DQS) + palmar crease compliance in vertex shader
   2. Analytical C2 bind-space central-difference normals projected along smooth interpolated frame
      (100% smooth continuous highlights with zero screen-derivative polygon faceting!)
   3. Flexion-driven dorsal knuckle stretch blanching & capillary erythema (zero 360° dark joint rings!)
   4. Pre-Integrated Skin SSS RGB wrap diffuse + warm terminator scatter + dual-lobe sebum specular
   5. Real-time uGlove toggle: UPF50+ slate-teal breathable stretch weave + microfiber suede palm
      reinforcement pad (`angler_glove_palm_suede_slimshi.jpg`) + twin-needle Lycra hems */
function humanSkinMaterial(spec) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: skinMicroTexture(),
    // Shader below overrides roughness/clearcoat/sheen per fragment; these JS values only keep the
    // USE_CLEARCOAT / USE_SHEEN paths compiled (must stay > 0 so the program variant is unchanged).
    roughness: 0.58,
    metalness: 0.0,
    ior: 1.40,
    sheen: 0.30,
    sheenColor: new THREE.Color(0xf29a7f),
    sheenRoughness: 0.55,
    clearcoat: 0.04,
    clearcoatRoughness: 0.42,
    envMapIntensity: 0.80
  });
  bindCustomTexture(m, 'hand_skin_subsurface', './assets_slimshi/custom_slimshi/hand_skin_subsurface_slimshi.jpg', {
    repeat: [3.2, 3.2],
    srgb: true
  });

  const suedeCarrier = getSuedeCarrier();
  const backGloveCarrier = getBackGloveCarrier();
  const backGloveNormal = getBackGloveNormalTex();
  const nailCarrier = getNailCarrier();
  const uSuedeMap = { value: suedeCarrier.map };
  const uBackGloveMap = { value: backGloveCarrier.map };
  const uBackGloveNormal = { value: backGloveNormal };
  const uNailMap = { value: nailCarrier.map };
  suedeUniformListeners.add(uSuedeMap);
  backGloveUniformListeners.add(uBackGloveMap);
  nailUniformListeners.add(uNailMap);
  m.userData.uGlove = spec.uGlove;
  m.userData.uJointFlex = spec.uJointFlex;
  m.userData.uSuedeMap = uSuedeMap;
  m.userData.uBackGloveMap = uBackGloveMap;
  m.userData.uBackGloveNormal = uBackGloveNormal;
  m.userData.uNailMap = uNailMap;

  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPalmP = { value: spec.palmP };
    sh.uniforms.uPalmN = { value: spec.palmN };
    sh.uniforms.uAcross = { value: spec.across };
    sh.uniforms.uDistal = { value: spec.distal };
    sh.uniforms.uKnuckles = { value: spec.knuckles };   // 14 joints: 4x[MCP,PIP,DIP] + thumb[MCP,IP]
    sh.uniforms.uJointFlex = spec.uJointFlex;           // live normalized flexion [0..1] per joint
    sh.uniforms.uProxA = { value: spec.proxA };         // 5 proximal phalanx origins (MCPs)
    sh.uniforms.uProxB = { value: spec.proxB };         // 5 proximal phalanx ends (PIPs / thumb IP)
    sh.uniforms.uNailA = { value: spec.nailA };         // 5 DIP/IP origins
    sh.uniforms.uNailB = { value: spec.nailB };         // 5 tips
    sh.uniforms.uNailN = { value: spec.nailN };         // 5 dorsal nail normals
    sh.uniforms.uGlove = spec.uGlove;                   // 1.0 = half-finger angler glove, 0.0 = bare hand
    sh.uniforms.uSuedeMap = uSuedeMap;
    sh.uniforms.uBackGloveMap = uBackGloveMap;
    sh.uniforms.uBackGloveNormal = uBackGloveNormal;
    sh.uniforms.uNailMap = uNailMap;

    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
      varying vec3 vBind;
      varying vec3 vB2VX;
      varying vec3 vB2VY;
      varying vec3 vB2VZ;
      varying float vJointStretch;
      uniform float uGlove;
      uniform vec3 uPalmP, uPalmN, uAcross, uDistal;
      uniform vec3 uKnuckles[14];
      uniform float uJointFlex[14];
      uniform vec3 uProxA[5], uProxB[5], uNailB[5];

      vec4 mat3ToQuat(mat3 m) {
        float tr = m[0][0] + m[1][1] + m[2][2];
        vec4 q;
        if (tr > 0.0) {
          float s = 0.5 / sqrt(tr + 1.0);
          q = vec4((m[1][2] - m[2][1]) * s, (m[2][0] - m[0][2]) * s, (m[0][1] - m[1][0]) * s, 0.25 / s);
        } else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) {
          float s = 2.0 * sqrt(max(1e-8, 1.0 + m[0][0] - m[1][1] - m[2][2]));
          q = vec4(0.25 * s, (m[1][0] + m[0][1]) / s, (m[2][0] + m[0][2]) / s, (m[1][2] - m[2][1]) / s);
        } else if (m[1][1] > m[2][2]) {
          float s = 2.0 * sqrt(max(1e-8, 1.0 + m[1][1] - m[0][0] - m[2][2]));
          q = vec4((m[1][0] + m[0][1]) / s, 0.25 * s, (m[2][1] + m[1][2]) / s, (m[2][0] - m[0][2]) / s);
        } else {
          float s = 2.0 * sqrt(max(1e-8, 1.0 + m[2][2] - m[0][0] - m[1][1]));
          q = vec4((m[2][0] + m[0][2]) / s, (m[2][1] + m[1][2]) / s, 0.25 * s, (m[0][1] - m[1][0]) / s);
        }
        return normalize(q);
      }
      void mat4ToDQ(mat4 M, out vec4 qr, out vec4 qd, out float sc) {
        float sx = max(1e-6, length(M[0].xyz));
        float sy = max(1e-6, length(M[1].xyz));
        float sz = max(1e-6, length(M[2].xyz));
        mat3 R = mat3(M[0].xyz / sx, M[1].xyz / sy, M[2].xyz / sz);
        qr = mat3ToQuat(R);
        vec3 t = M[3].xyz;
        qd = 0.5 * vec4(qr.w * t + cross(t, qr.xyz), -dot(t, qr.xyz));
        sc = (sx + sy + sz) * 0.3333333;
      }
      vec3 dqRotate(vec4 q, vec3 v) {
        return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
      }
      float segDistSqV(vec3 p, vec3 a, vec3 b, out float tOut) {
        vec3 ab = b - a;
        tOut = clamp(dot(p - a, ab) / max(1e-8, dot(ab, ab)), 0.0, 1.0);
        vec3 d = p - (a + ab * tOut);
        return dot(d, d);
      }
      float gloveLoftMask(vec3 p) {
        float palmSide = smoothstep(-0.004, 0.005, dot(p - uPalmP, uPalmN));
        float bestD2 = 1e9, bestS = -1.0;
        int bestK = 0;
        for (int k = 0; k < 5; k++) {
          float t1, t2;
          float d1 = segDistSqV(p, uProxA[k], uProxB[k], t1);
          float d2 = segDistSqV(p, uProxB[k], uNailB[k], t2);
          float dk = min(d1, d2);
          if (dk < bestD2) {
            bestD2 = dk;
            bestK = k;
            vec3 ab = uProxB[k] - uProxA[k];
            float L1 = max(1e-4, length(ab));
            float L2 = max(1e-4, length(uNailB[k] - uProxB[k]));
            bestS = (d1 <= d2) ? (dot(p - uProxA[k], ab / L1) / L1) : (1.0 + t2 * (L2 / L1));
          }
        }
        if (bestD2 > 0.00032 && dot(p - uPalmP, uDistal) < 0.015) bestS = -1.0;
        float sCut = (bestK == 4) ? (0.50 + 0.04 * (1.0 - palmSide)) : (0.60 + 0.05 * (1.0 - palmSide));
        return smoothstep(sCut + 0.030, sCut - 0.025, bestS);
      }
      vec3 hingeSoftTissue(vec3 p) {
        vec3 dorsalDir = normalize(-uPalmN);
        vec3 d = vec3(0.0);
        for (int j = 0; j < 14; j++) {
          float flexJ = clamp(uJointFlex[j], 0.0, 1.0);
          if (flexJ < 0.08) continue;
          bool isMcp = (j == 0 || j == 3 || j == 6 || j == 9 || j == 12);
          vec3 dv = p - uKnuckles[j];
          float along = dot(dv, uDistal);
          float lat = dot(dv, uAcross);
          float dor = dot(dv, dorsalDir);
          float alongMask = exp(-pow(along / (isMcp ? 0.0062 : 0.0049), 2.0));
          float latMask = exp(-pow(lat / (isMcp ? 0.0095 : 0.0068), 2.0));
          float outer = alongMask * latMask * smoothstep(-0.0010, 0.0048, dor) * flexJ;
          float inner = alongMask * latMask * smoothstep(-0.0006, 0.0038, -dor) * flexJ;
          d += dorsalDir * (outer * (isMcp ? 0.00026 : 0.00042) - inner * (isMcp ? 0.00006 : 0.00018));
        }
        return d;
      }`)
      .replace('#include <skinnormal_vertex>', `#ifdef USE_SKINNING
        vec4 dqR0, dqD0, dqR1, dqD1, dqR2, dqD2, dqR3, dqD3;
        float dqS0, dqS1, dqS2, dqS3;
        mat4ToDQ(boneMatX, dqR0, dqD0, dqS0);
        mat4ToDQ(boneMatY, dqR1, dqD1, dqS1);
        mat4ToDQ(boneMatZ, dqR2, dqD2, dqS2);
        mat4ToDQ(boneMatW, dqR3, dqD3, dqS3);
        if (dot(dqR0, dqR1) < 0.0) { dqR1 = -dqR1; dqD1 = -dqD1; }
        if (dot(dqR0, dqR2) < 0.0) { dqR2 = -dqR2; dqD2 = -dqD2; }
        if (dot(dqR0, dqR3) < 0.0) { dqR3 = -dqR3; dqD3 = -dqD3; }
        vec4 dqRB = dqR0 * skinWeight.x + dqR1 * skinWeight.y + dqR2 * skinWeight.z + dqR3 * skinWeight.w;
        vec4 dqDB = dqD0 * skinWeight.x + dqD1 * skinWeight.y + dqD2 * skinWeight.z + dqD3 * skinWeight.w;
        float dqSB = dqS0 * skinWeight.x + dqS1 * skinWeight.y + dqS2 * skinWeight.z + dqS3 * skinWeight.w;
        float dqLen = max(1e-6, length(dqRB));
        vJointStretch = clamp((1.0 - dqLen) * 5.2, 0.0, 1.0);
        vec4 qR = dqRB / dqLen;
        vec4 qD = dqDB / dqLen;
        qD -= qR * dot(qR, qD);
        mat3 bM3 = mat3(bindMatrix);
        mat3 biM3 = mat3(bindMatrixInverse);
        objectNormal = normalize(biM3 * dqRotate(qR, bM3 * objectNormal));
        #ifdef USE_TANGENT
          objectTangent = normalize(biM3 * dqRotate(qR, bM3 * objectTangent));
        #endif
        vB2VX = normalMatrix * (biM3 * dqRotate(qR, bM3 * vec3(1.0, 0.0, 0.0)));
        vB2VY = normalMatrix * (biM3 * dqRotate(qR, bM3 * vec3(0.0, 1.0, 0.0)));
        vB2VZ = normalMatrix * (biM3 * dqRotate(qR, bM3 * vec3(0.0, 0.0, 1.0)));
      #else
        vJointStretch = 0.0;
        vB2VX = normalMatrix * vec3(1.0, 0.0, 0.0);
        vB2VY = normalMatrix * vec3(0.0, 1.0, 0.0);
        vB2VZ = normalMatrix * vec3(0.0, 0.0, 1.0);
      #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vBind = position;
      transformed += hingeSoftTissue(position);
      if (uGlove > 0.001) {
        transformed += normal * (0.00032 * gloveLoftMask(position) * uGlove);
      }`)
      .replace('#include <skinning_vertex>', `#ifdef USE_SKINNING
        vec4 skinVertex = bindMatrix * vec4(transformed, 1.0);
        vec3 dqsTrans = 2.0 * (qR.w * qD.xyz - qD.w * qR.xyz + cross(qR.xyz, qD.xyz));
        vec3 skinnedDQS = dqRotate(qR, skinVertex.xyz * dqSB) + dqsTrans;
        vec4 skinnedLBS = vec4(0.0);
        skinnedLBS += boneMatX * skinVertex * skinWeight.x;
        skinnedLBS += boneMatY * skinVertex * skinWeight.y;
        skinnedLBS += boneMatZ * skinVertex * skinWeight.z;
        skinnedLBS += boneMatW * skinVertex * skinWeight.w;
        float pSideV = smoothstep(-0.004, 0.005, dot(vBind - uPalmP, uPalmN));
        vec3 skinnedBlend = mix(skinnedDQS, skinnedLBS.xyz, 0.18 * pSideV);
        transformed = (bindMatrixInverse * vec4(skinnedBlend, 1.0)).xyz;
        transformed += objectNormal * (0.00042 * vJointStretch * (1.0 - pSideV));
      #endif`);

    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
      varying vec3 vBind;
      varying vec3 vB2VX;
      varying vec3 vB2VY;
      varying vec3 vB2VZ;
      varying float vJointStretch;
      uniform float uGlove;
      uniform sampler2D uBackGloveMap;
      uniform sampler2D uBackGloveNormal;
      uniform sampler2D uNailMap;
      uniform sampler2D uSuedeMap;
      uniform vec3 uPalmP, uPalmN, uAcross, uDistal;
      uniform vec3 uKnuckles[14];
      uniform float uJointFlex[14];
      uniform vec3 uProxA[5], uProxB[5];
      uniform vec3 uNailA[5], uNailB[5], uNailN[5];

      // Sin-less hash + C2 quintic interpolation: 100% smooth analytical derivatives with zero grid seams
      float gh(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float gn(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        return mix(
          mix(mix(gh(i), gh(i + vec3(1.0,0.0,0.0)), f.x), mix(gh(i + vec3(0.0,1.0,0.0)), gh(i + vec3(1.0,1.0,0.0)), f.x), f.y),
          mix(mix(gh(i + vec3(0.0,0.0,1.0)), gh(i + vec3(1.0,0.0,1.0)), f.x), mix(gh(i + vec3(0.0,1.0,1.0)), gh(i + vec3(1.0,1.0,1.0)), f.x), f.y),
          f.z
        );
      }
      float segDistSqF(vec3 p, vec3 a, vec3 b, out float tOut) {
        vec3 ab = b - a;
        tOut = clamp(dot(p - a, ab) / max(1e-8, dot(ab, ab)), 0.0, 1.0);
        vec3 d = p - (a + ab * tOut);
        return dot(d, d);
      }
      void evalGloveZones(vec3 p, float palmSide, float uX, float uZ, out float gMask, out float gHem, out float gSuede, out float gStitch, out float gVent, out float gRail, out float gPiping) {
        float bestD2 = 1e9, bestS = -1.0;
        int bestK = 0;
        for (int k = 0; k < 5; k++) {
          float t1, t2;
          float d1 = segDistSqF(p, uProxA[k], uProxB[k], t1);
          float d2 = segDistSqF(p, uProxB[k], uNailB[k], t2);
          float dk = min(d1, d2);
          if (dk < bestD2) {
            bestD2 = dk;
            bestK = k;
            vec3 ab = uProxB[k] - uProxA[k];
            float L1 = max(1e-4, length(ab));
            float L2 = max(1e-4, length(uNailB[k] - uProxB[k]));
            bestS = (d1 <= d2) ? (dot(p - uProxA[k], ab / L1) / L1) : (1.0 + t2 * (L2 / L1));
          }
        }
        if (bestD2 > 0.00032 && uZ < 0.015) bestS = -1.0;
        float sCut = (bestK == 4) ? (0.50 + 0.04 * (1.0 - palmSide)) : (0.60 + 0.05 * (1.0 - palmSide));
        gMask = smoothstep(sCut + 0.026, sCut - 0.020, bestS);
        // Rolled Lycra binding cuffs at all 5 half-finger openings + wrist opening
        float fingerHem = smoothstep(sCut + 0.022, sCut - 0.006, bestS) * smoothstep(sCut - 0.135, sCut - 0.095, bestS);
        float wristHem = smoothstep(-0.052, -0.058, uZ);
        gHem = clamp(fingerHem + wristHem, 0.0, 1.0) * gMask;

        // Ergonomic microfiber suede palm reinforcement pad + thumb-index web (虎口) saddle
        float palmPad = smoothstep(0.32, 0.62, palmSide) * smoothstep(-0.048, -0.036, uZ) * smoothstep(0.46, 0.34, bestS);
        vec3 webCenter = mix(uProxA[0], uProxA[4], 0.46);
        float dWeb = length(p - webCenter);
        float webSaddle = smoothstep(0.026, 0.015, dWeb) * smoothstep(-0.15, 0.35, dot(p - uPalmP, uPalmN) / 0.016 + 0.25);
        gSuede = clamp(max(palmPad, webSaddle), 0.0, 1.0) * gMask * (1.0 - gHem * 0.85);

        // Twin-needle stitching along suede reinforcement border, Lycra finger hems & articulated dorsal panel
        float dash = smoothstep(0.30, 0.45, fract((uX * 1.15 + uZ * 1.35) / 0.0028)) * smoothstep(0.92, 0.78, fract((uX * 1.15 + uZ * 1.35) / 0.0028));
        float suedeEdge = gSuede * (1.0 - gSuede) * 4.0;
        float suedeStitch = smoothstep(0.35, 0.85, suedeEdge) * dash;
        float hemStitch = smoothstep(sCut - 0.165, sCut - 0.145, bestS) * smoothstep(sCut - 0.115, sCut - 0.135, bestS) * dash * gMask;
        float dorsalArch = abs(uZ - (-0.010 + 0.18 * abs(uX)));
        float dorsalSeam = (1.0 - palmSide) * (1.0 - smoothstep(0.0005, 0.0014, dorsalArch)) * smoothstep(0.040, 0.012, abs(uX)) * gMask;
        float dorsalStitch = (1.0 - palmSide) * (1.0 - smoothstep(0.0003, 0.0009, abs(dorsalArch - 0.0028))) * dash * smoothstep(0.040, 0.012, abs(uX)) * gMask;
        gStitch = clamp(suedeStitch + hemStitch + dorsalStitch + dorsalSeam * 0.55, 0.0, 1.0);

        float dorsalCore = (1.0 - palmSide) * (1.0 - smoothstep(0.000020, 0.000085, bestD2))
          * smoothstep(0.18, 0.36, bestS) * smoothstep(sCut - 0.006, sCut - 0.16, bestS) * gMask;
        float dorsalBoost = (bestK == 0 || bestK == 1) ? 1.0 : 0.82;
        gRail = dorsalCore * dorsalBoost;

        float fingerPipe = (1.0 - palmSide) * smoothstep(0.00014, 0.00005, bestD2)
          * smoothstep(0.12, 0.28, bestS) * smoothstep(sCut - 0.012, sCut - 0.15, bestS) * gMask;
        gPiping = clamp(gHem * 0.92 + fingerPipe * 0.72 + dorsalSeam * 0.42 + suedeStitch * 0.36, 0.0, 1.0);

        // Micro-perforated palmar breathability pores in central hollow
        vec2 ventCell = fract(vec2(uX, uZ) / 0.0042) - 0.5;
        float inHollow = smoothstep(0.022, 0.009, length(vec2(uX + 0.002, uZ + 0.004))) * palmSide;
        gVent = (1.0 - smoothstep(0.11, 0.17, length(ventCell))) * inHollow * gSuede;
      }

      // Continuous C2 bind-space micro/meso surface relief for analytical central-difference normals.
      // gReliefFp = bind-space pixel footprint (set once per fragment) so octaves shorter than ~2-4 px fade out.
      float gReliefFp = 0.0;
      float reliefLod(float freq) { return 1.0 - smoothstep(0.25, 0.5, gReliefFp * freq); }
      float evalSurfaceRelief(vec3 p) {
        float palmSigned = dot(p - uPalmP, uPalmN);
        float palmSide = smoothstep(-0.004, 0.005, palmSigned);
        float dorsalSide = 1.0 - palmSide;
        vec3 relP = p - uPalmP;
        float uX = dot(relP, uAcross);
        float uZ = dot(relP, uDistal);

        // Bare skin Langer micro-furrows, pores, dorsal extensor tendons & gentle palmar creases
        // Octaves sit at ~0.95 mm / ~2.4 mm periods so the 0.11 mm central difference below
        // resolves them (old 1550 Hz octave was shorter than the 0.72 mm FD span and aliased away).
        float hSkin = (gn(p * 1050.0) - 0.5) * 0.000030 * reliefLod(1050.0) + (gn(p * 420.0) - 0.5) * 0.000048 * reliefLod(420.0);
        if (dorsalSide > 0.25 && uZ > -0.052 && uZ < 0.025) {
          vec3 wristBack = uPalmP - uDistal * 0.055 - uPalmN * 0.012;
          float tend = 0.0;
          for (int t = 0; t < 4; t++) {
            float tt;
            float d2 = segDistSqF(p, wristBack + uAcross * (float(1 - t) * 0.0045), uProxA[t], tt);
            tend += exp(-d2 / 0.000014) * smoothstep(0.0, 0.25, tt) * smoothstep(1.0, 0.72, tt);
          }
          hSkin += tend * dorsalSide * 0.00022;
        }
        if (palmSide > 0.2 && uZ > -0.042 && uZ < 0.036 && abs(uX) < 0.042) {
          float cDistal = exp(-pow((uZ - 0.018 + uX * 0.18) / 0.0016, 2.0)) * smoothstep(0.036, -0.005, uX);
          float cProx = exp(-pow((uZ - 0.003 - uX * 0.24) / 0.0016, 2.0)) * smoothstep(-0.034, 0.012, uX);
          float rThenar = length(vec2(uX - 0.028, uZ + 0.022)) - 0.030;
          float cThenar = exp(-pow(rThenar / 0.0017, 2.0)) * smoothstep(0.026, -0.028, uZ);
          hSkin -= clamp(cDistal + cProx + cThenar, 0.0, 1.0) * palmSide * 0.00016;
        }
        // Subtle dorsal-cap-only elliptical joint micro-wrinkles (stretching smooth when flexed!)
        for (int j = 0; j < 14; j++) {
          vec3 dv = p - uKnuckles[j];
          float d2 = dot(dv, dv);
          if (d2 < 0.00011) {
            float topD = clamp(dot(dv, -uPalmN) / 0.0065, 0.0, 1.0);
            if (topD > 0.25) {
              float along = dot(dv, uDistal);
              float latD = dot(dv, uAcross);
              float ell = exp(-(latD * latD) / 0.000028) * topD * (1.0 - 0.78 * clamp(uJointFlex[j], 0.0, 1.0));
              float ripples = exp(-pow((along - 0.0014) / 0.00075, 2.0)) + exp(-pow((along + 0.0014) / 0.00075, 2.0));
              hSkin -= ripples * ell * 0.000055;
            }
          }
        }

        if (uGlove <= 0.001) return hSkin;

        float gMask, gHem, gSuede, gStitch, gVent, gRail, gPiping;
        evalGloveZones(p, palmSide, uX, uZ, gMask, gHem, gSuede, gStitch, gVent, gRail, gPiping);
        float gAmt = gMask * uGlove;
        if (gAmt <= 0.001) return hSkin;

        // UPF50+ stretch honeycomb weave on backhand + microfiber suede grain on palm
        float knitW = sin(uX * 2400.0 + sin(uZ * 1200.0) * 0.6) * sin(uZ * 2400.0) * 0.000042;
        float suedeW = (gn(p * 1850.0) - 0.5) * 0.000060 * reliefLod(1850.0);
        float hGlove = mix(knitW, suedeW + 0.00020, gSuede)
          + gHem * 0.00018 + gRail * 0.00024 + gPiping * 0.00012
          - gStitch * 0.00009 - gVent * 0.00024;
        return mix(hSkin, hGlove, gAmt);
      }

      float vNail = 0.0, vPalm = 0.0, vKnuck = 0.0, vNailEdge = 0.0, vGloveMask = 0.0, vSuedeMask = 0.0, vHemMask = 0.0, vRailMask = 0.0, vPipeMask = 0.0, vFingerZone = 0.0, vTipZone = 0.0;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        float palmSigned = dot(vBind - uPalmP, uPalmN);
        float palmSide = smoothstep(-0.004, 0.005, palmSigned);
        float dorsalSide = 1.0 - palmSide;
        vec3 relP = vBind - uPalmP;
        float uX = dot(relP, uAcross);
        float uZ = dot(relP, uDistal);
        vFingerZone = smoothstep(0.010, 0.048, uZ);
        vTipZone = smoothstep(0.055, 0.105, uZ);

        // 1. Multi-scale natural human skin complexion over hand_skin_subsurface_slimshi.jpg
        float micro = gn(vBind * 380.0) * 0.55 + gn(vBind * 105.0) * 0.45;
        vec3 skinC = diffuseColor.rgb * (0.97 + 0.10 * micro);
        vec3 dorsalTint = pow(vec3(0.86, 0.67, 0.52), vec3(2.2));
        vec3 palmarTint = pow(vec3(0.96, 0.74, 0.64), vec3(2.2));
        skinC = mix(mix(skinC, dorsalTint, 0.32), mix(skinC, palmarTint, 0.52), palmSide);

        // Subsurface capillary warmth at rosy fingertips & palmar digital pads
        float padWarm = smoothstep(0.018, 0.068, uZ) * palmSide * smoothstep(0.044, 0.012, abs(uX));
        float rimWarm = palmSide * smoothstep(0.050, 0.024, abs(uX)) * smoothstep(-0.040, 0.014, uZ);
        skinC = mix(skinC, pow(vec3(0.90, 0.54, 0.46), vec3(2.2)), clamp(vTipZone * (0.28 + 0.14 * palmSide) + padWarm * 0.22 + rimWarm * 0.10, 0.0, 0.46));

        // Subtle dorsal subcutaneous veins & extensor tendon highlight in bare mode
        if (dorsalSide > 0.3 && uZ > -0.048 && uZ < 0.018) {
          float veinWave = exp(-pow((uX - 0.008 * sin(uZ * 55.0) - 0.006) / 0.0032, 2.0))
                         + exp(-pow((uX + 0.013 + 0.006 * cos(uZ * 48.0)) / 0.0028, 2.0));
          skinC = mix(skinC, pow(vec3(0.47, 0.54, 0.58), vec3(2.2)), clamp(veinWave, 0.0, 1.0) * dorsalSide * 0.055);
        }

        // 2. Flexion-coupled dorsal knuckle blanching & capillary blush (NO 360° dark puppet rings!)
        float knuckErythema = 0.0, knuckBlanch = 0.0, dorsalEllFold = 0.0;
        for (int j = 0; j < 14; j++) {
          vec3 dv = vBind - uKnuckles[j];
          float dist2 = dot(dv, dv);
          bool isMcp = (j == 0 || j == 3 || j == 6 || j == 9 || j == 12);
          float rB = isMcp ? 0.0120 : 0.0082;
          if (dist2 < rB * rB * 3.2) {
            float flexJ = clamp(uJointFlex[j], 0.0, 1.0);
            float topMask = smoothstep(-0.001, 0.005, dot(dv, -uPalmN));
            float gOuter = exp(-dist2 / (rB * rB));
            float gCore = exp(-dist2 / (rB * rB * 0.30));
            knuckErythema += gOuter * topMask * (0.42 + 0.58 * flexJ) * (isMcp ? 0.72 : 0.92);
            knuckBlanch += gCore * topMask * smoothstep(0.32, 0.88, flexJ) * (isMcp ? 0.85 : 0.65);
            // Delicate dorsal-cap-only elliptical crease lines when relaxed
            float along = dot(dv, uDistal);
            float latD = dot(dv, uAcross);
            float ell = exp(-(latD * latD) / 0.000030) * topMask * (1.0 - 0.78 * flexJ);
            float ripples = exp(-pow((along - 0.0014) / 0.00075, 2.0)) + exp(-pow((along + 0.0014) / 0.00075, 2.0));
            dorsalEllFold += ripples * ell;
          }
        }
        skinC = mix(skinC, pow(vec3(0.86, 0.50, 0.43), vec3(2.2)), clamp(knuckErythema * 0.30, 0.0, 0.36));
        skinC = mix(skinC, pow(vec3(0.95, 0.80, 0.71), vec3(2.2)), clamp(knuckBlanch * 0.34, 0.0, 0.36));
        skinC = mix(skinC, skinC * pow(vec3(0.89, 0.79, 0.76), vec3(2.2)), clamp(dorsalEllFold, 0.0, 1.0) * 0.16);

        // 3. Soft warm-rose anatomical palmar creases (heart line, head line, thenar life-line)
        if (palmSide > 0.15 && uZ > -0.042 && uZ < 0.036 && abs(uX) < 0.042) {
          float cDistal = exp(-pow((uZ - 0.018 + uX * 0.18) / 0.0015, 2.0)) * smoothstep(0.036, -0.005, uX);
          float cProx = exp(-pow((uZ - 0.003 - uX * 0.24) / 0.0015, 2.0)) * smoothstep(-0.034, 0.012, uX);
          float rThenar = length(vec2(uX - 0.028, uZ + 0.022)) - 0.030;
          float cThenar = exp(-pow(rThenar / 0.0016, 2.0)) * smoothstep(0.026, -0.028, uZ);
          float pLines = clamp(cDistal + cProx + cThenar, 0.0, 1.0) * palmSide;
          skinC = mix(skinC, skinC * pow(vec3(0.84, 0.68, 0.64), vec3(2.2)), pLines * 0.38);
        }

        // 4. 5-Digit Clearcoat Fingernails: rosy keratin bed, pale basal lunula, cuticle & ivory free tip
        float nailMask = 0.0, nailEdge = 0.0;
        vec3 nailCol = skinC;
        for (int k = 0; k < 5; k++) {
          vec3 ab = uNailB[k] - uNailA[k];
          float segL = max(1e-4, length(ab));
          vec3 ax = ab / segL;
          vec3 rv = vBind - uNailA[k];
          float u = dot(rv, ax) / segL;
          if (u > 0.16 && u < 1.06) {
            vec3 rad = rv - ax * (u * segL);
            float upD = dot(rad, uNailN[k]);
            if (upD > 0.0008) {
              vec3 sideAx = normalize(cross(uNailN[k], ax));
              float halfW = (k == 4) ? 0.0064 : ((k == 3) ? 0.0043 : 0.0051);
              float latSigned = dot(rad, sideAx) / halfW;
              float lat = abs(latSigned);
              float uNorm = clamp((u - 0.22) / 0.76, 0.0, 1.15);
              float arch = abs(uNorm - 0.47) * 2.0;
              float sq = pow(clamp(arch, 0.0, 1.35), 2.45) + pow(lat, 2.15);
              float mNail = (1.0 - smoothstep(0.70, 0.98, sq)) * smoothstep(0.0007, 0.0024, upD);
              mNail *= 1.0 - 0.12 * smoothstep(0.54, 0.96, lat) * smoothstep(0.68, 0.96, uNorm);
              if (mNail > nailMask) {
                nailMask = mNail;
                float edgeRoll = (1.0 - smoothstep(0.34, 0.88, lat)) * smoothstep(0.14, 0.96, uNorm);
                nailEdge = mNail * (1.0 - mNail) * (3.0 + 0.7 * edgeRoll);
                vec3 bed = pow(vec3(0.93, 0.71, 0.68), vec3(2.2));
                float lunula = (1.0 - smoothstep(0.10, 0.31, uNorm)) * (1.0 - lat * lat * 0.58);
                float tipRim = smoothstep(0.74, 0.91, uNorm) * (1.0 - smoothstep(0.62, 1.02, lat));
                vec2 nailUv = vec2(clamp(latSigned * 0.42 + 0.5, 0.04, 0.96), clamp(uNorm * 0.84 + 0.10, 0.05, 0.98));
                vec3 nailTex = pow(texture2D(uNailMap, nailUv).rgb, vec3(2.2));
                vec3 nc = mix(bed, nailTex, 0.52);
                nc = mix(nc, pow(vec3(0.97, 0.89, 0.86), vec3(2.2)), clamp(lunula * 0.48, 0.0, 1.0));
                nc = mix(nc, pow(vec3(0.98, 0.94, 0.90), vec3(2.2)), tipRim * 0.62);
                nailCol = nc;
              }
            }
          }
        }
        skinC = mix(skinC, pow(vec3(0.80, 0.54, 0.49), vec3(2.2)), nailEdge * 0.30);
        skinC = mix(skinC, nailCol, nailMask * 0.92);

        // 5. AAA Pro Outdoor Half-Finger Lure Sun Glove ('glove' mode via uGlove)
        float gMask = 0.0, gHem = 0.0, gSuede = 0.0, gStitch = 0.0, gVent = 0.0, gRail = 0.0, gPiping = 0.0;
        if (uGlove > 0.001) {
          evalGloveZones(vBind, palmSide, uX, uZ, gMask, gHem, gSuede, gStitch, gVent, gRail, gPiping);
        }
        float gFinal = gMask * uGlove * (1.0 - nailMask);
        if (gFinal > 0.001) {
          // UPF50+ titanium grey-teal breathable stretch weave on backhand
          float meshPat = 0.95 + 0.08 * sin(uX * 2400.0 + sin(uZ * 1200.0) * 0.6) * sin(uZ * 2400.0);
          float fabricMot = 0.94 + 0.10 * gn(vBind * 260.0);
          float dorsalLift = 0.88 + 0.18 * smoothstep(-0.018, 0.024, uZ);
          vec2 backUv = vec2(uX * 12.0 + 0.5, uZ * 12.0 + 0.5);
          vec3 backTex = texture2D(uBackGloveMap, backUv).rgb;
          vec3 backBase = pow(vec3(0.305, 0.352, 0.358), vec3(2.2)) * meshPat * fabricMot * dorsalLift;
          vec3 backGloveC = mix(backBase, backTex * pow(vec3(0.86, 0.92, 0.94), vec3(2.2)), 0.60);
          backGloveC = mix(pow(vec3(0.185, 0.214, 0.222), vec3(2.2)), backGloveC, 0.78 + 0.12 * (1.0 - palmSide));

          // Palmar anti-slip microfiber suede pad (angler_glove_palm_suede_slimshi.jpg)
          vec2 suedeUv = vec2(uX * 13.5 + 0.5, uZ * 13.5 + 0.5);
          vec3 suedeTex = texture2D(uSuedeMap, suedeUv).rgb;
          vec3 suedeBase = pow(vec3(0.47, 0.38, 0.29), vec3(2.2));
          vec3 suedeC = mix(suedeBase, suedeTex * pow(vec3(0.84, 0.77, 0.66), vec3(2.2)), 0.52) * (0.90 + 0.10 * gn(vBind * 520.0));
          suedeC *= (1.0 - gVent * 0.58);
          suedeC = mix(suedeC, backBase, 0.14);

          // Muted charcoal Lycra binding, subdued seam piping and deep graphite dorsal rails
          vec3 hemC = pow(vec3(0.30, 0.32, 0.34), vec3(2.2)) * (0.92 + 0.04 * fabricMot);
          vec3 pipeC = pow(vec3(0.25, 0.27, 0.29), vec3(2.2));
          vec3 railC = pow(vec3(0.18, 0.20, 0.22), vec3(2.2));
          vec3 threadC = pow(vec3(0.34, 0.35, 0.37), vec3(2.2));

          vec3 gloveC = mix(backGloveC, suedeC, gSuede);
          gloveC = mix(gloveC, railC, gRail * 0.90);
          gloveC = mix(gloveC, mix(hemC, pipeC, 0.42 + 0.24 * gSuede), gPiping * 0.96);
          gloveC = mix(gloveC, threadC, gStitch * 0.62);

          // Subtle physical contact ambient shadow on bare finger skin right outside the glove hem
          float edgeShadow = gMask * (1.0 - gMask) * 4.0 * uGlove;
          skinC *= (1.0 - 0.18 * edgeShadow);
          skinC = mix(skinC, gloveC, gFinal);
        }

        vNail = nailMask;
        vPalm = palmSide;
        vKnuck = clamp(knuckErythema, 0.0, 1.0) * dorsalSide;
        vNailEdge = nailEdge;
        vGloveMask = gFinal;
        vSuedeMask = gSuede * gFinal;
        vHemMask = gHem * gFinal;
        vRailMask = gRail * gFinal;
        vPipeMask = gPiping * gFinal;
        diffuseColor.rgb = skinC;
      }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      {
        // Natural matte dermis: dorsum/knuckles slightly rougher than palm, finger pads a touch smoother,
        // plus a low-frequency patchiness so the highlight breaks up instead of reading as wax.
        float skinRough = mix(0.61, 0.55, vPalm) + vKnuck * 0.05 - vTipZone * vPalm * 0.03
          + (gn(vBind * 140.0) - 0.5) * 0.05;
        float gloveRough = mix(0.54, 0.80, vSuedeMask) - vHemMask * 0.08 - vRailMask * 0.10 - vPipeMask * 0.06;
        roughnessFactor = mix(mix(skinRough, gloveRough, vGloveMask), 0.11, vNail);
      }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        // Analytical central differences in bind space projected onto smooth Phong-interpolated normal
        // eps (0.11 mm) <= 1/8 of the shortest skin octave (0.95 mm) so relief resolves instead of aliasing
        gReliefFp = max(length(dFdx(vBind)), length(dFdy(vBind)));
        const float eps = 0.00011;
        vec3 gradB = vec3(
          evalSurfaceRelief(vBind + vec3(eps, 0.0, 0.0)) - evalSurfaceRelief(vBind - vec3(eps, 0.0, 0.0)),
          evalSurfaceRelief(vBind + vec3(0.0, eps, 0.0)) - evalSurfaceRelief(vBind - vec3(0.0, eps, 0.0)),
          evalSurfaceRelief(vBind + vec3(0.0, 0.0, eps)) - evalSurfaceRelief(vBind - vec3(0.0, 0.0, eps))
        ) / (2.0 * eps);
        vec3 gradV = vB2VX * gradB.x + vB2VY * gradB.y + vB2VZ * gradB.z;
        gradV -= normal * dot(gradV, normal);
        normal = normalize(normal - gradV * (1.0 - vNail * 0.88));
        if (vGloveMask > 0.001 && vSuedeMask < 0.999) {
          float palmSigned2 = dot(vBind - uPalmP, uPalmN);
          float palmSide2 = smoothstep(-0.004, 0.005, palmSigned2);
          float dorsal2 = 1.0 - palmSide2;
          vec3 relP2 = vBind - uPalmP;
          vec2 backUv2 = vec2(dot(relP2, uAcross) * 12.0 + 0.5, dot(relP2, uDistal) * 12.0 + 0.5);
          vec3 knitN = texture2D(uBackGloveNormal, backUv2).xyz * 2.0 - 1.0;
          float knitAmt = dorsal2 * (1.0 - vSuedeMask) * vGloveMask;
          vec3 knitV = vB2VX * (knitN.x * 0.24 * knitAmt) + vB2VZ * (knitN.y * 0.24 * knitAmt);
          knitV -= normal * dot(knitV, normal);
          normal = normalize(normal - knitV);
        }
      }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
      {
        // Dual-lobe sebum micro-specular on bare skin, thick keratin clearcoat on nails, matte technical sheen on glove
        // Bare skin: only a faint sebum film (a hair wetter on palm & pads), never a plastic lacquer
        float sebumCoat = mix(0.025 + 0.02 * vPalm, 0.05 + vPipeMask * 0.14 + vRailMask * 0.05, vGloveMask);
        float sebumRough = mix(0.40, 0.54 + vSuedeMask * 0.20 - vPipeMask * 0.12, vGloveMask);
        material.clearcoat = mix(sebumCoat, 0.82, vNail);
        material.clearcoatRoughness = mix(sebumRough, 0.07, vNail);
        vec3 skinSheen = vec3(0.13, 0.060, 0.045);
        vec3 gloveSheen = mix(vec3(0.18, 0.21, 0.22), vec3(0.24, 0.22, 0.18), clamp(vPipeMask + vSuedeMask * 0.35, 0.0, 1.0));
        material.sheenColor = mix(mix(skinSheen, gloveSheen, vGloveMask), vec3(0.03), vNail);
        material.sheenRoughness = mix(mix(0.56, mix(0.46, 0.70, vSuedeMask), vGloveMask), 0.22, vNail);
      }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        // Pre-Integrated Skin Subsurface Scattering (Penner RGB Wrap Diffuse + Terminator Erythema + Finger Translucency)
        float sssMask = (1.0 - vGloveMask) * (1.0 - vNail * 0.88);
        if (sssMask > 0.01) {
          vec3 viewDirV = normalize(vViewPosition);
          float curv = mix(0.40, 0.78, vFingerZone);
          vec3 wRGB = curv * vec3(0.44, 0.17, 0.07);
          #if ( NUM_DIR_LIGHTS > 0 )
            vec3 lambertSum = vec3(0.0);
            vec3 sssDelta = vec3(0.0);
            for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
              vec3 Ld = directionalLights[i].direction;
              vec3 Lc = directionalLights[i].color;
              float nl = dot(normal, Ld);
              float lam = max(nl, 0.0);
              lambertSum += Lc * lam;
              vec3 wrapD = max(vec3(0.0), vec3(nl) + wRGB) / ((1.0 + wRGB) * (1.0 + wRGB));
              vec3 termScatter = exp(-((nl + 0.06) * (nl + 0.06)) / 0.11) * curv * vec3(0.15, 0.034, 0.014);
              float backLit = pow(clamp(dot(-viewDirV, Ld), 0.0, 1.0), 3.0) * clamp(-nl + 0.35, 0.0, 1.0);
              vec3 trans = backLit * (0.12 * vFingerZone + 0.10 * vTipZone) * vec3(0.88, 0.20, 0.09);
              sssDelta += Lc * (max(wrapD - vec3(lam), vec3(-0.08)) + termScatter + trans);
            }
            float shadowVis = clamp(length(reflectedLight.directDiffuse) / max(1e-4, length(lambertSum * diffuseColor.rgb * RECIPROCAL_PI)), 0.22, 1.0);
            reflectedLight.directDiffuse += (diffuseColor.rgb * RECIPROCAL_PI) * sssDelta * shadowVis * sssMask;
          #endif
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.035, 0.010, 0.006) * sssMask;
        }
      }`);
  };
  m.customProgramCacheKey = () => 'humanSkinGloveSSS_V6';
  return m;
}

/* ---------- Adjacency-Based Normalized Laplacian Skin-Weight Diffusion ----------
   Welds UV-seam vertices in 3D space, builds 1-ring mesh adjacency, and runs 3 passes of
   sparse top-4 normalized Laplacian diffusion on `skinWeight` so inter-phalanx & wrist joint
   transitions deform like continuous elastic dermis without sharp bone-boundary creases. */
export function smoothSkinWeights(geo, passes = 3, lambda = 0.44) {
  const pos = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  if (!pos || !si || !sw || !geo.index) return geo;
  const idx = geo.index.array, nV = pos.count;
  const vKey = (i) => `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
  const canonOf = new Int32Array(nV);
  const keyToGroup = new Map();
  const groups = [];
  for (let i = 0; i < nV; i++) {
    const k = vKey(i);
    let gid = keyToGroup.get(k);
    if (gid === undefined) {
      gid = groups.length;
      keyToGroup.set(k, gid);
      groups.push([]);
    }
    canonOf[i] = gid;
    groups[gid].push(i);
  }
  const nG = groups.length;
  const adj = Array.from({ length: nG }, () => new Set());
  for (let f = 0; f < idx.length; f += 3) {
    const a = canonOf[idx[f]], b = canonOf[idx[f + 1]], c = canonOf[idx[f + 2]];
    if (a !== b) { adj[a].add(b); adj[b].add(a); }
    if (b !== c) { adj[b].add(c); adj[c].add(b); }
    if (c !== a) { adj[c].add(a); adj[a].add(c); }
  }
  let cur = groups.map((members) => {
    const m = new Map(), i0 = members[0];
    for (let c = 0; c < 4; c++) {
      const w = sw.getComponent(i0, c);
      if (w > 1e-6) {
        const b = si.getComponent(i0, c);
        m.set(b, (m.get(b) || 0) + w);
      }
    }
    return m;
  });
  for (let p = 0; p < passes; p++) {
    const next = new Array(nG);
    for (let g = 0; g < nG; g++) {
      const nbrs = adj[g];
      if (!nbrs.size) { next[g] = cur[g]; continue; }
      const out = new Map();
      const keep = 1 - lambda, share = lambda / nbrs.size;
      for (const [b, w] of cur[g]) out.set(b, w * keep);
      for (const u of nbrs) {
        for (const [b, w] of cur[u]) out.set(b, (out.get(b) || 0) + w * share);
      }
      next[g] = out;
    }
    cur = next;
  }
  for (let g = 0; g < nG; g++) {
    const top = [...cur[g].entries()].filter((x) => x[1] > 1e-5).sort((a, b) => b[1] - a[1]).slice(0, 4);
    while (top.length < 4) top.push([0, 0]);
    const tot = top.reduce((s, x) => s + x[1], 0) || 1;
    const b0 = top[0][0], b1 = top[1][0], b2 = top[2][0], b3 = top[3][0];
    const w0 = top[0][1] / tot, w1 = top[1][1] / tot, w2 = top[2][1] / tot, w3 = top[3][1] / tot;
    for (const vi of groups[g]) {
      si.setXYZW(vi, b0, b1, b2, b3);
      sw.setXYZW(vi, w0, w1, w2, w3);
    }
  }
  si.needsUpdate = true;
  sw.needsUpdate = true;
  return geo;
}

/* ---------- Loop subdivision for skinned mesh ----------
   `smoothPasses` / `smoothLambda`: Laplacian skin-weight diffusion applied after this level
   (defaults keep the old standalone behaviour; the hand pipeline passes lighter values). */
export function loopSubdivide(geo, smoothPasses = 3, smoothLambda = 0.44) {
  const pos = geo.attributes.position, uvA = geo.attributes.uv, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  const index = geo.index.array;
  const nV = pos.count;
  const key = (i) => `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
  const canon = new Int32Array(nV), keyId = new Map();
  for (let i = 0; i < nV; i++) { const k = key(i); if (!keyId.has(k)) keyId.set(k, i); canon[i] = keyId.get(k); }
  const ek = (a, b) => (a < b ? a * nV + b : b * nV + a);
  const edges = new Map(), nbrs = new Map();
  const addN = (a, b) => { if (!nbrs.has(a)) nbrs.set(a, new Set()); nbrs.get(a).add(b); };
  for (let f = 0; f < index.length; f += 3) {
    const v = [canon[index[f]], canon[index[f + 1]], canon[index[f + 2]]];
    for (let e = 0; e < 3; e++) {
      const a = v[e], b = v[(e + 1) % 3], c = v[(e + 2) % 3];
      const k = ek(a, b);
      if (!edges.has(k)) edges.set(k, { a, b, opp: [] });
      edges.get(k).opp.push(c);
      addN(a, b); addN(b, a);
    }
  }
  const P = (i, o) => o.set(pos.getX(i), pos.getY(i), pos.getZ(i));
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
  const bnd = new Map();
  for (const e of edges.values()) if (e.opp.length === 1) { for (const [x, y] of [[e.a, e.b], [e.b, e.a]]) { if (!bnd.has(x)) bnd.set(x, []); bnd.get(x).push(y); } }
  const smoothOld = new Map();
  for (const [v, set] of nbrs) {
    const o = new THREE.Vector3();
    if (bnd.has(v) && bnd.get(v).length >= 2) {
      const b = bnd.get(v);
      P(v, o).multiplyScalar(0.75).addScaledVector(P(b[0], va), 0.125).addScaledVector(P(b[1], vb), 0.125);
    } else {
      const n = set.size, beta = n > 3 ? 3 / (8 * n) : 3 / 16;
      P(v, o).multiplyScalar(1 - n * beta);
      for (const u of set) o.addScaledVector(P(u, va), beta);
    }
    smoothOld.set(v, o);
  }
  const edgePos = (a, b) => {
    const e = edges.get(ek(canon[a], canon[b]));
    const o = new THREE.Vector3();
    if (!e || e.opp.length !== 2) return o.addVectors(P(a, va), P(b, vb)).multiplyScalar(0.5);
    return o.addVectors(P(e.a, va), P(e.b, vb)).multiplyScalar(0.375).addScaledVector(P(e.opp[0], vc), 0.125).addScaledVector(P(e.opp[1], vc), 0.125);
  };
  const outP = [], outUV = [], outSI = [], outSW = [], outIdx = [];
  const copyOld = new Int32Array(nV).fill(-1);
  const pushV = (p, uv, idx4, w4) => { outP.push(p.x, p.y, p.z); outUV.push(uv[0], uv[1]); outSI.push(...idx4); outSW.push(...w4); return outP.length / 3 - 1; };
  const oldV = (i) => {
    if (copyOld[i] >= 0) return copyOld[i];
    const p = smoothOld.get(canon[i]) || P(i, new THREE.Vector3());
    copyOld[i] = pushV(p, [uvA.getX(i), uvA.getY(i)], [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)], [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)]);
    return copyOld[i];
  };
  const midCache = new Map();
  const midV = (a, b) => {
    const k = a < b ? a * nV + b : b * nV + a;
    if (midCache.has(k)) return midCache.get(k);
    const wmap = new Map();
    for (const i of [a, b]) for (let c = 0; c < 4; c++) {
      const j = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)][c], w = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)][c] * 0.5;
      if (w > 0) wmap.set(j, (wmap.get(j) || 0) + w);
    }
    const top = [...wmap.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
    while (top.length < 4) top.push([0, 0]);
    const tot = top.reduce((s0, x) => s0 + x[1], 0) || 1;
    const id = pushV(edgePos(a, b), [(uvA.getX(a) + uvA.getX(b)) / 2, (uvA.getY(a) + uvA.getY(b)) / 2], top.map((x) => x[0]), top.map((x) => x[1] / tot));
    midCache.set(k, id);
    return id;
  };
  for (let f = 0; f < index.length; f += 3) {
    const a = index[f], b = index[f + 1], c = index[f + 2];
    const A = oldV(a), B = oldV(b), C = oldV(c);
    const ab = midV(a, b), bc = midV(b, c), ca = midV(c, a);
    outIdx.push(A, ab, ca, ab, B, bc, ca, bc, C, ab, bc, ca);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(outP, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(outUV, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outSI, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outSW, 4));
  g.setIndex(outIdx);
  g.computeVertexNormals();
  const n = g.attributes.normal, p2 = g.attributes.position;
  const acc = new Map(), k2 = (i) => `${Math.round(p2.getX(i) * 1e5)},${Math.round(p2.getY(i) * 1e5)},${Math.round(p2.getZ(i) * 1e5)}`;
  for (let i = 0; i < p2.count; i++) { const k = k2(i); const v = acc.get(k) || new THREE.Vector3(); v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i); acc.set(k, v); }
  for (let i = 0; i < p2.count; i++) { const v = acc.get(k2(i)).clone().normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return smoothPasses > 0 ? smoothSkinWeights(g, smoothPasses, smoothLambda) : g;
}

/* Weight diffusion used to run 3 passes x lambda 0.44 after EVERY level (6 passes, the coarse level
   reaching ~2x further in world space), smearing phalanx weights into rubbery sausage fingers.
   Now: one light pass on the coarse level + two moderate passes on the final level (~half the
   diffusion radius) so joints stay crisp, while Loop's linear weight interpolation plus the final
   passes still avoid hard pinch kinks. */
const HAND_WEIGHT_SMOOTH = { coarse: [1, 0.30], final: [2, 0.40] };
function subdivideHandGeometry(geo, passes = HAND_SUBDIV_PASSES) {
  let out = geo;
  for (let i = 0; i < passes; i++) {
    const [n, lam] = i === passes - 1 ? HAND_WEIGHT_SMOOTH.final : HAND_WEIGHT_SMOOTH.coarse;
    out = loopSubdivide(out, n, lam);
  }
  return out;
}

/* ---------- Bind-Pose Anatomical Hand Sculpt ----------
   Adds plump Thenar (大鱼际) & Hypothenar (小鱼际) muscular pads, central palmar hollow,
   natural phalanx taper, dorsal metacarpal knuckles and extensor tendons before Loop subdivision. */
export function sculptAnatomicalHand(geo, skinned, chains, palmarBind, dorsalBind) {
  const P0 = geo.attributes.position;
  const sIdx = geo.attributes.skinIndex, sWt = geo.attributes.skinWeight;
  const bl0 = skinned.skeleton.bones, binv0 = skinned.skeleton.boneInverses;
  const boneIndexOf = new Map(bl0.map((b, i) => [b.name, i]));
  const nextOf = {}, prevOf = {};
  for (const c of chains) for (let i = 0; i + 1 < c.length; i++) { nextOf[c[i]] = c[i + 1]; prevOf[c[i + 1]] = c[i]; }
  const bwpt = bl0.map((b, i) => new THREE.Vector3().setFromMatrixPosition(binv0[i].clone().invert()));
  const bMap = Object.fromEntries(bl0.map((b, i) => [b.name, bwpt[i]]));
  const BINV = skinned.bindMatrix.clone().invert();
  const sat = (x) => Math.max(0, Math.min(1, x));
  const sCurve = (a, b, x) => {
    const t = sat((x - a) / Math.max(1e-6, b - a));
    return t * t * (3 - 2 * t);
  };

  // Key anatomical landmarks in bind-matrix space
  const thenarC = bMap['thumb-metacarpal'] && bMap['thumb-phalanx-proximal']
    ? bMap['thumb-metacarpal'].clone().lerp(bMap['thumb-phalanx-proximal'], 0.60).addScaledVector(palmarBind, 0.009)
    : null;
  const hypoC = bMap['pinky-finger-metacarpal'] && bMap['pinky-finger-phalanx-proximal']
    ? bMap['pinky-finger-metacarpal'].clone().lerp(bMap['pinky-finger-phalanx-proximal'], 0.52).addScaledVector(palmarBind, 0.0074)
    : null;
  const hollowC = bMap['middle-finger-metacarpal'] && bMap['middle-finger-phalanx-proximal']
    ? bMap['middle-finger-metacarpal'].clone().lerp(bMap['middle-finger-phalanx-proximal'], 0.62).addScaledVector(palmarBind, 0.011)
    : null;
  const firstDorsalC = bMap['thumb-metacarpal'] && bMap['index-finger-metacarpal']
    ? bMap['thumb-metacarpal'].clone().lerp(bMap['index-finger-metacarpal'], 0.42).addScaledVector(dorsalBind, 0.0052)
    : null;
  const mcps = FINGERS.map((f) => bMap[f + '-phalanx-proximal']).filter(Boolean);
  const webs = [];
  for (let m = 0; m + 1 < FINGERS.length; m++) {
    const a = bMap[FINGERS[m] + '-phalanx-proximal'];
    const b = bMap[FINGERS[m + 1] + '-phalanx-proximal'];
    if (a && b) webs.push(a.clone().lerp(b, 0.5).addScaledVector(palmarBind, 0.0045).addScaledVector(dorsalBind, 0.0008));
  }

  const v = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
  const off = new THREE.Vector3(), pal = new THREE.Vector3(), lat = new THREE.Vector3(), spine = new THREE.Vector3(), dv = new THREE.Vector3();
  for (let i = 0; i < P0.count; i++) {
    let k = 0, best = -1;
    for (let c = 0; c < 4; c++) { const wt = sWt.getComponent(i, c); if (wt > best) { best = wt; k = sIdx.getComponent(i, c); } }
    v.fromBufferAttribute(P0, i).applyMatrix4(skinned.bindMatrix);

    // 1. Phalanx contour: flatten dorsal bone plate, plump palmar pulp, widen joints and taper shaft/tip.
    // Fingertip-cap vertices (dominated by the `*-tip` bone) are sculpted as the distal phalanx's
    // overshoot so the cap is shaped together with its ring instead of being left as a flat lid.
    let nm = bl0[k].name, nx = nextOf[nm];
    if (!nx && nm.endsWith('-tip') && prevOf[nm] && boneIndexOf.has(prevOf[nm])) {
      nx = nm; nm = prevOf[nm]; k = boneIndexOf.get(nm);
    }
    if (nx && nm.includes('phalanx')) {
      const j = boneIndexOf.get(nx);
      if (j >= 0) {
        u.subVectors(bwpt[j], bwpt[k]);
        const segLen = u.length() || 1e-6;
        u.multiplyScalar(1 / segLen);
        off.subVectors(v, bwpt[k]);
        const axialD = off.dot(u);
        const t = sat(axialD / segLen);
        // Pure radial offset from the (unclamped) axis projection: vertices past either segment end
        // keep their axial overshoot, so tips form rounded domes instead of being flattened onto a plane.
        spine.copy(bwpt[k]).addScaledVector(u, axialD);
        w.subVectors(v, spine);
        const r = w.length();
        if (r <= 0.045 && axialD > -0.012 && axialD < segLen + 0.012) {
          pal.copy(palmarBind).addScaledVector(u, -palmarBind.dot(u));
          if (pal.lengthSq() < 1e-8) pal.copy(dorsalBind).negate().addScaledVector(u, dorsalBind.dot(u));
          if (pal.lengthSq() < 1e-8) pal.set(0, 1, 0).addScaledVector(u, -u.y);
          pal.normalize();
          lat.crossVectors(u, pal);
          if (lat.lengthSq() < 1e-8) lat.crossVectors(u, dorsalBind);
          lat.normalize();
          pal.crossVectors(lat, u).normalize();
          if (pal.dot(palmarBind) < 0) { pal.negate(); lat.negate(); }

          const pPal = w.dot(pal);
          const pLat = w.dot(lat);
          const palmar = Math.max(0, pPal);
          const dorsal = Math.max(0, -pPal);
          // Floor keeps the zone ratios stable near the axis (fingertip apex): they fade smoothly to 0
          const maxR = Math.max(0.0035, r);
          const latAbs = Math.abs(pLat);

          // The distal phalanx ends in the fingertip, not a joint: no end-of-segment knuckle bulge there
          const endJoint = nm.includes('distal') ? 0.0 : 1.0;
          const hingeMM = 0.0092 / Math.max(segLen, 1e-6);
          const nearStart = Math.exp(-Math.pow((t - 0.10) / 0.15, 2));
          const nearEnd = Math.exp(-Math.pow((t - 0.90) / 0.15, 2)) * endJoint;
          const hingeStart = Math.exp(-Math.pow((t - 0.08) / Math.max(0.065, hingeMM), 2));
          const hingeEnd = Math.exp(-Math.pow((t - 0.92) / Math.max(0.065, hingeMM), 2)) * endJoint;
          const jointBulge = nearStart + nearEnd + 0.75 * (hingeStart + hingeEnd);
          const shaftWaist = Math.exp(-Math.pow((t - 0.50) / 0.26, 2));
          const tipBlend = nm.includes('distal') ? sCurve(0.54, 0.98, t) : 0.0;
          const centerDorsal = (1.0 - sCurve(0.30, 0.84, latAbs / maxR)) * sCurve(0.10, 0.76, dorsal / maxR);
          const sideCondyle = sCurve(0.26, 0.82, latAbs / maxR) * sCurve(0.06, 0.72, dorsal / maxR);
          const outerArc = (1.0 - sCurve(0.42, 0.96, latAbs / maxR)) * sCurve(0.10, 0.86, dorsal / maxR);
          const innerCrease = (1.0 - sCurve(0.18, 0.86, latAbs / maxR)) * sCurve(0.10, 0.82, palmar / maxR);

          let latScaled = pLat * (0.96 + jointBulge * 0.13 - shaftWaist * 0.10 - tipBlend * 0.11);
          latScaled *= 1.0 + jointBulge * sideCondyle * 0.12;
          let palScaled = palmar * (1.03 + shaftWaist * 0.15 - jointBulge * 0.04 + tipBlend * 0.11);
          let dorScaled = dorsal * (0.82 + jointBulge * 0.16 - shaftWaist * 0.03 - tipBlend * 0.12);
          dorScaled *= 1.0 - centerDorsal * (0.06 + 0.06 * shaftWaist);

          w.copy(lat).multiplyScalar(latScaled).addScaledVector(pal, palScaled - dorScaled);
          v.copy(spine).add(w);
          v.addScaledVector(dorsalBind, 0.00056 * jointBulge * centerDorsal);
          v.addScaledVector(dorsalBind, 0.00054 * jointBulge * outerArc);
          v.addScaledVector(palmarBind, -0.00012 * jointBulge * innerCrease);
          v.addScaledVector(lat, Math.sign(pLat) * 0.00012 * jointBulge * sideCondyle);

          if (nm.includes('distal')) {
            const nailZone = tipBlend * sCurve(0.10, 0.78, dorsal / maxR);
            const nailSpan = 1.0 - sCurve(0.12, 0.86, latAbs / maxR);
            const nailFold = sCurve(0.40, 0.92, latAbs / maxR);
            const tipRound = sCurve(0.62, 1.00, t) * (1.0 - sCurve(0.12, 0.90, latAbs / maxR));
            const rimSoft = sCurve(0.58, 0.94, latAbs / maxR);
            if (nailZone > 0.0) {
              v.addScaledVector(pal, 0.00072 * nailZone * nailSpan);
              v.addScaledVector(dorsalBind, 0.00034 * nailZone * nailSpan);
              v.addScaledVector(dorsalBind, 0.00026 * nailZone * nailFold);
              v.addScaledVector(lat, Math.sign(pLat) * 0.00010 * nailZone * nailFold);
              v.addScaledVector(dorsalBind, 0.00020 * nailZone * tipRound);
              v.addScaledVector(lat, -Math.sign(pLat) * 0.00008 * nailZone * rimSoft * tipRound);
              v.addScaledVector(palmarBind, 0.00010 * nailZone * tipRound);
            }
            const pulp = tipBlend * sCurve(0.0, 0.74, palmar / maxR) * (1.0 - sCurve(0.20, 0.92, latAbs / maxR));
            const pulpBulb = sCurve(0.58, 0.98, t) * sCurve(0.0, 0.74, palmar / maxR);
            if (pulp > 0.0) v.addScaledVector(palmarBind, 0.00064 * pulp);
            if (pulpBulb > 0.0) {
              v.addScaledVector(palmarBind, 0.00036 * pulpBulb);
              v.addScaledVector(lat, Math.sign(pLat) * 0.00005 * pulpBulb * (1.0 - sCurve(0.18, 0.80, latAbs / maxR)));
            }
          }
        }
      }
    }

    // 2. Thenar / hypothenar / first dorsal interosseous masses and palmar webbing
    if (thenarC) {
      const d2 = v.distanceToSquared(thenarC);
      if (d2 < 0.0014) v.addScaledVector(palmarBind, 0.0033 * Math.exp(-d2 / 0.00042));
    }
    if (hypoC) {
      const d2 = v.distanceToSquared(hypoC);
      if (d2 < 0.0011) v.addScaledVector(palmarBind, 0.0022 * Math.exp(-d2 / 0.00034));
    }
    if (hollowC) {
      const d2 = v.distanceToSquared(hollowC);
      if (d2 < 0.0008) v.addScaledVector(palmarBind, -0.0013 * Math.exp(-d2 / 0.00024));
    }
    if (firstDorsalC) {
      const d2 = v.distanceToSquared(firstDorsalC);
      if (d2 < 0.0008) v.addScaledVector(dorsalBind, 0.0017 * Math.exp(-d2 / 0.00020));
    }
    for (let wv = 0; wv < webs.length; wv++) {
      const d2 = v.distanceToSquared(webs[wv]);
      if (d2 < 0.00050) {
        const f = Math.exp(-d2 / 0.00012);
        v.addScaledVector(palmarBind, 0.00048 * f);
        v.addScaledVector(dorsalBind, -0.00010 * f);
        v.addScaledVector(dv.copy(mcps[Math.min(wv + 1, mcps.length - 1)]).sub(mcps[Math.max(0, wv)]).normalize(), 0.00010 * f);
      }
    }

    // 3. Dorsal knuckle heads & extensor digitorum tendons
    for (let m = 0; m < mcps.length; m++) {
      const d2 = v.distanceToSquared(mcps[m]);
      if (d2 < 0.00035) {
        const onBack = Math.max(0, dv.subVectors(v, mcps[m]).dot(dorsalBind) / 0.012);
        v.addScaledVector(dorsalBind, 0.0017 * onBack * Math.exp(-d2 / 0.00010));
      }
      const mBase = bMap[FINGERS[m] + '-metacarpal'];
      if (mBase) {
        u.subVectors(mcps[m], mBase);
        const L2 = u.lengthSq() || 1e-9;
        w.subVectors(v, mBase);
        const t = Math.max(0, Math.min(1, w.dot(u) / L2));
        if (t > 0.12 && t < 0.92) {
          w.addScaledVector(u, -t);
          const dorH = w.dot(dorsalBind);
          if (dorH > 0.003) {
            const lat2 = Math.max(0, w.lengthSq() - dorH * dorH);
            if (lat2 < 0.000045) v.addScaledVector(dorsalBind, 0.00092 * Math.sin(Math.PI * t) * Math.exp(-lat2 / 0.000016));
          }
        }
      }
    }

    v.applyMatrix4(BINV);
    P0.setXYZ(i, v.x, v.y, v.z);
  }
  P0.needsUpdate = true;
  geo.computeVertexNormals();
}

const standSkin = () => new THREE.MeshPhysicalMaterial({ color: 0xd8a47f, roughness: 0.46, sheen: 0.5, sheenColor: new THREE.Color(0xf29a7f), sheenRoughness: 0.46, clearcoat: 0.10, clearcoatRoughness: 0.52 });

function sleeveTexture(color = '#3b4844') {
  if (typeof document === 'undefined') return headlessTex(59, 72, 68, true);
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) { g.fillStyle = 'rgba(255,255,255,0.03)'; g.fillRect(0, y, 256, 1); }
  for (let x = 0; x < 256; x += 4) { g.fillStyle = 'rgba(0,0,0,0.04)'; g.fillRect(x, 0, 1, 256); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/* Stand-in jointed finger shown only during the few milliseconds before the GLB resolves */
function finger(len, r, mat) {
  const root = new THREE.Group();
  let parent = root;
  const joints = [];
  const lens = [len * 0.45, len * 0.32, len * 0.26];
  lens.forEach((l, i) => {
    const j = new THREE.Group();
    parent.add(j);
    const seg = new THREE.Mesh(new THREE.CapsuleGeometry(r * (1 - i * 0.08), l, 4, 8), mat);
    seg.rotation.x = Math.PI / 2;
    seg.position.z = l / 2;
    seg.castShadow = true;
    j.add(seg);
    joints.push(j);
    const next = new THREE.Group(); next.position.z = l; j.add(next);
    parent = next;
  });
  return { root, joints, curl(a, b = a, c = b * 0.68) { joints[0].rotation.x = a; joints[1].rotation.x = b; joints[2].rotation.x = c; } };
}

/* A right (side = 1) or left (side = -1) hand.
   Local frame: +Y out of the back of the hand (dorsal), -Y palmar, +Z toward the fingertips,
   +X = Y × Z (index/thumb side for right hand, pinky side for left hand; H.sigma = side). */
function hand(side, mats) {
  const g = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.080, 0.025, 0.088, 2, 1, 2), mats.skin);
  const p = palm.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) - (x * x * 3 + z * z * 2)); }
  palm.geometry.computeVertexNormals();
  palm.castShadow = true;
  g.add(palm);
  const fingers = [];
  const spec = [[-0.028, 0.072], [-0.009, 0.08], [0.01, 0.076], [0.028, 0.062]];
  spec.forEach(([x, l]) => {
    const f = finger(l, 0.0088, mats.skin);
    f.root.position.set(x * side, 0, 0.044);
    g.add(f.root);
    fingers.push(f);
  });
  const thumb = finger(0.06, 0.010, mats.skin);
  thumb.root.position.set(0.043 * side, -0.004, -0.008);
  thumb.root.rotation.set(0.25, 0.85 * side, 0.6 * side);
  g.add(thumb.root);

  /* Compact recessed wrist gasket deep inside the jacket sleeve's Velcro storm seal (z = -0.082 .. -0.058):
     never protrudes onto the bare wrist while sealing out any daylight gap under deep flexion! */
  const cuffG = new THREE.Group();
  {
    const prof = [
      [-0.082, 0.0254, 0.0192, 0.011],
      [-0.072, 0.0266, 0.0200, 0.011],
      [-0.064, 0.0256, 0.0190, 0.010],
      [-0.058, 0.0238, 0.0174, 0.009]
    ];
    // Open ribbed sleeve-liner (no end fans): its closed discs used to collide with the Velcro seal and
    // the wrist skin. It sits inside the jacket sleeve, so casting shadows only cost a draw call.
    const m = new THREE.Mesh(ribbedCuff(prof, { wales: 24, depth: 0.00022, capStart: false, capEnd: false }), mats.band);
    m.castShadow = false; m.receiveShadow = true;
    cuffG.add(m);
    g.add(cuffG);
  }
  const stand = [...g.children].filter((o) => o !== cuffG);
  const bones = {};
  let rest = null, skinned = null, palmPMesh = null, palmNMesh = null;
  const boneR = {};
  let boneOfVertex = null, boneNames = null;
  let handToHolder = new THREE.Matrix4();
  const axes = {}, chains = [], relRest = {}, angle = {};
  const readDefaultGlove = () => (((profile && profile.settings && profile.settings.handStyle) || 'glove') === 'bare' ? 0.0 : 1.0);
  let gloveOverride = null;
  const uGlove = { value: readDefaultGlove() };
  const uJointFlex = { value: new Float32Array(14) };

  loadHand(side).then((src) => {
    const sc = cloneSkinned(src);
    sc.updateMatrixWorld(true);
    sc.traverse((o) => { if (o.isBone) bones[o.name] = o; if (o.isSkinnedMesh) skinned = o; });
    if (!skinned || !bones.wrist) return;
    const wp = (n) => bones[n].getWorldPosition(new THREE.Vector3());
    const distal = wp('middle-finger-phalanx-proximal').sub(wp('wrist')).normalize();
    const across = wp('index-finger-phalanx-proximal').sub(wp('pinky-finger-phalanx-proximal')).normalize();
    const palmar = side > 0 ? across.clone().cross(distal) : distal.clone().cross(across);
    palmar.addScaledVector(distal, -palmar.dot(distal)).normalize();
    const dorsal = palmar.clone().negate();
    const xAx = dorsal.clone().cross(distal).normalize();
    const inv = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAx, dorsal, distal)).invert();
    const palmOrigin = wp('wrist').lerp(wp('middle-finger-phalanx-proximal'), 0.55).addScaledVector(palmar, 0.016).addScaledVector(distal, 0.01);

    // Build finger chains first so sculpt & shader have full joint access
    for (const f of FINGERS) chains.push([f + '-metacarpal', ...PHAL.map((ph) => f + '-' + ph), f + '-tip'].filter((n) => bones[n]));
    chains.push(['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'].filter((n) => bones[n]));

    // Gather bind-space anatomical landmarks for subsurface skin, 5-digit nails & half-finger angler glove
    const toMesh = new THREE.Matrix4().copy(skinned.matrixWorld).invert();
    const pTo = (v) => v.clone().applyMatrix4(toMesh);
    const nTo = (v) => v.clone().transformDirection(toMesh).normalize();
    const knuckles = [], proxA = [], proxB = [];
    for (const f of FINGERS) {
      const pMcp = pTo(wp(f + '-phalanx-proximal'));
      const pPip = pTo(wp(f + '-phalanx-intermediate'));
      const pDip = pTo(wp(f + '-phalanx-distal'));
      knuckles.push(pMcp, pPip, pDip);
      proxA.push(pMcp);
      proxB.push(pPip);
    }
    const tMcp = pTo(wp('thumb-phalanx-proximal'));
    const tIp = pTo(wp('thumb-phalanx-distal'));
    knuckles.push(tMcp, tIp);
    proxA.push(tMcp);
    proxB.push(tIp);

    const nailA = [], nailB = [], nailN = [];
    for (const f of FINGERS) {
      const a = wp(f + '-phalanx-distal'), b = wp(f + '-tip');
      const fDir = b.clone().sub(a).normalize();
      const fDor = dorsal.clone().addScaledVector(fDir, -dorsal.dot(fDir)).normalize();
      nailA.push(pTo(a)); nailB.push(pTo(b)); nailN.push(nTo(fDor));
    }
    {
      const ta = wp('thumb-phalanx-distal'), tb = wp('thumb-tip');
      const tDir = tb.clone().sub(ta).normalize();
      // Thumb's nail faces dorsally & slightly laterally away from the index finger
      const tOut = wp('thumb-phalanx-proximal').sub(wp('index-finger-phalanx-proximal')).normalize().addScaledVector(dorsal, 0.65);
      tOut.addScaledVector(tDir, -tOut.dot(tDir)).normalize();
      nailA.push(pTo(ta)); nailB.push(pTo(tb)); nailN.push(nTo(tOut));
    }

    palmPMesh = pTo(wp('wrist').lerp(wp('middle-finger-phalanx-proximal'), 0.52));
    palmNMesh = nTo(palmar);
    skinned.material = humanSkinMaterial({
      palmP: palmPMesh,
      palmN: palmNMesh,
      across: nTo(across),
      distal: nTo(distal),
      knuckles,
      proxA,
      proxB,
      nailA,
      nailB,
      nailN,
      uGlove,
      uJointFlex
    });
    skinned.castShadow = true;
    skinned.frustumCulled = false;

    // Cache sculpted + Loop-subdivided geometry per side so multiple hand instances share work cleanly
    if (!src.userData.subGeo) {
      const gClone = skinned.geometry.clone();
      const BINV = skinned.bindMatrix.clone();
      const pBind = palmar.clone().transformDirection(toMesh).transformDirection(BINV).normalize();
      const dBind = pBind.clone().negate();
      sculptAnatomicalHand(gClone, skinned, chains, pBind, dBind);
      try { src.userData.subGeo = subdivideHandGeometry(gClone); } catch (e) { src.userData.subGeo = gClone; }
    }
    skinned.geometry = src.userData.subGeo.clone();

    // Joint flexion & palmar spread axes (including 4th/5th metacarpal arch bones!)
    for (const n of Object.keys(bones)) {
      if (n === 'wrist' || n.endsWith('tip')) continue;
      let next = n.startsWith('thumb') ? { 'thumb-metacarpal': 'thumb-phalanx-proximal', 'thumb-phalanx-proximal': 'thumb-phalanx-distal', 'thumb-phalanx-distal': 'thumb-tip' }[n] : null;
      if (!next) next = { metacarpal: 'phalanx-proximal', 'phalanx-proximal': 'phalanx-intermediate', 'phalanx-intermediate': 'phalanx-distal', 'phalanx-distal': 'tip' }[n.replace(/^[a-z]+-finger-/, '')];
      if (!next) continue;
      const full = n.startsWith('thumb') ? next : n.replace(/(phalanx-[a-z]+|metacarpal)$/, next);
      if (!bones[full]) continue;
      const dir = wp(full).sub(wp(n)).normalize();
      const toward = n.startsWith('thumb') ? wp('index-finger-phalanx-intermediate').sub(wp(n)).normalize() : palmar;
      const flexW = dir.clone().cross(toward).normalize();
      const iq = bones[n].getWorldQuaternion(new THREE.Quaternion()).invert();
      axes[n] = { flex: flexW.applyQuaternion(iq), spread: palmar.clone().applyQuaternion(iq) };
    }

    const holder = new THREE.Group();
    holder.quaternion.copy(inv);
    holder.position.copy(palmOrigin).applyQuaternion(inv).negate();
    holder.add(sc);
    g.updateMatrixWorld(true);
    holder.updateMatrix();
    handToHolder = holder.matrix.clone();

    rest = {};
    for (const [n, b] of Object.entries(bones)) { b.updateMatrix(); rest[n] = b.matrix.clone(); }
    for (const c of chains) for (let i = 1; i < c.length; i++) relRest[c[i]] = rest[c[i - 1]].clone().invert().multiply(rest[c[i]]);
    stand.forEach((o) => { if (o !== null) o.visible = false; });
    g.add(holder);

    // Fingernails are drawn procedurally inside the DQS-skinned skin shader (uNailA/uNailB/uNailN),
    // so they bend exactly with the distal phalanx: no rigid shells, seams or extra shadow draws.

    // Measure exact anatomical radiocarpal wrist joint in hand group frame
    {
      const wLoc = jointLocal('wrist', new THREE.Vector3());
      H.wristLocal.set(wLoc.x * 0.4, wLoc.y, wLoc.z - 0.004);
    }

    // Measure outer skin radii per bone for contact fitting & diagnostics
    {
      const geo = skinned.geometry, pos = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
      const bl = skinned.skeleton.bones, binv = skinned.skeleton.boneInverses;
      const bw = bl.map((b, i) => new THREE.Vector3().setFromMatrixPosition(binv[i].clone().invert()));
      const nextOf = {};
      for (const c of chains) for (let i = 0; i + 1 < c.length; i++) nextOf[c[i]] = c[i + 1];
      const dists = {};
      const v = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
      boneOfVertex = new Int16Array(pos.count).fill(-1);
      for (let i = 0; i < pos.count; i++) {
        let k = 0, best = -1;
        for (let c = 0; c < 4; c++) { const wt = sw.getComponent(i, c); if (wt > best) { best = wt; k = si.getComponent(i, c); } }
        boneOfVertex[i] = k;
        const name = bl[k].name, nx = nextOf[name];
        if (!nx) continue;
        const j = bl.findIndex((b) => b.name === nx);
        if (j < 0) continue;
        v.fromBufferAttribute(pos, i).applyMatrix4(skinned.bindMatrix);
        u.subVectors(bw[j], bw[k]); w.subVectors(v, bw[k]);
        const t = Math.max(0, Math.min(1, w.dot(u) / Math.max(1e-12, u.lengthSq())));
        (dists[name] || (dists[name] = [])).push(w.addScaledVector(u, -t).length());
      }
      for (const [n, a] of Object.entries(dists)) { a.sort((x, y) => x - y); boneR[n] = a[Math.floor(a.length * 0.97)]; }
      boneNames = bl.map((b) => b.name);
    }
    {
      const ix = jointLocal('index-finger-phalanx-proximal', new THREE.Vector3()), px = jointLocal('pinky-finger-phalanx-proximal', new THREE.Vector3());
      H.sigma = Math.sign(ix.x - px.x) || 1;
    }
    fitter = createFitter({ skinned, bones, rest, relRest, chains, axes, handToHolder, side, fingers: FINGERS, palmP: palmPMesh, palmN: palmNMesh });
    H.fitter = fitter;
    H.loaded = true;
    contacts.clear();
    H.pose(H.kind || 'rest');
  }).catch((e) => console.warn('hand load', e && e.stack || e));

  const qx = new THREE.Quaternion(), qy = new THREE.Quaternion(), mR = new THREE.Matrix4(), mP = new THREE.Matrix4(), sc1 = new THREE.Vector3();
  function bend(name, flex, spread = 0, sp = 'palmar') { angle[name] = [flex, spread, sp]; }
  function local(name) {
    const A = axes[name], a = angle[name];
    if (!A || !a) return mR.identity();
    qx.setFromAxisAngle(A.flex, a[0]);
    if (!a[1]) return mR.makeRotationFromQuaternion(qx);
    qy.setFromAxisAngle(a[2] === 'palmar' ? A.spread : A.flex, a[1] * side * (a[2] === 'palmar' ? -1 : 1));
    return mR.makeRotationFromQuaternion(qy.multiply(qx));
  }
  function syncShaderState() {
    uGlove.value = gloveOverride != null ? gloveOverride : readDefaultGlove();
    if (suedeCarrierMat && skinned && skinned.material && skinned.material.userData.uSuedeMap) {
      skinned.material.userData.uSuedeMap.value = suedeCarrierMat.map;
    }
    if (backGloveCarrierMat && skinned && skinned.material && skinned.material.userData.uBackGloveMap) {
      skinned.material.userData.uBackGloveMap.value = backGloveCarrierMat.map;
    }
    if (nailCarrierMat && skinned && skinned.material && skinned.material.userData.uNailMap) {
      skinned.material.userData.uNailMap.value = nailCarrierMat.map;
    }
    const jf = uJointFlex.value;
    for (let fi = 0; fi < 4; fi++) {
      const f = FINGERS[fi];
      const a0 = angle[f + '-phalanx-proximal'], a1 = angle[f + '-phalanx-intermediate'], a2 = angle[f + '-phalanx-distal'];
      jf[fi * 3] = clamp((a0 ? a0[0] : 0) / 1.35, 0, 1);
      jf[fi * 3 + 1] = clamp((a1 ? a1[0] : 0) / 1.55, 0, 1);
      jf[fi * 3 + 2] = clamp((a2 ? a2[0] : 0) / 1.15, 0, 1);
    }
    const tm = angle['thumb-phalanx-proximal'], ti = angle['thumb-phalanx-distal'];
    jf[12] = clamp((tm ? tm[0] : 0) / 0.95, 0, 1);
    jf[13] = clamp((ti ? ti[0] : 0) / 0.95, 0, 1);
  }
  function solve() {
    for (const c of chains) {
      mP.copy(rest[c[0]]).multiply(local(c[0]));
      mP.decompose(bones[c[0]].position, bones[c[0]].quaternion, sc1);
      for (let i = 1; i < c.length; i++) {
        mP.multiply(relRest[c[i]]).multiply(local(c[i]));
        mP.decompose(bones[c[i]].position, bones[c[i]].quaternion, sc1);
      }
    }
    syncShaderState();
  }

  /* Anatomical poses with physiological tendon coupling (θ_DIP ≈ 0.68 θ_PIP) and natural cascade */
  const POSES = {
    grip: { f: [[0.96, 1.18, 0.81], [1.08, 1.31, 0.90], [1.18, 1.40, 0.96], [1.28, 1.43, 0.98]], s: [0.24, 0.08, -0.10, -0.26], t: [0.70, 0.30, 0.50, 0.36] },
    wrap: { f: [[0.90, 1.10, 0.76], [1.02, 1.24, 0.86], [1.14, 1.34, 0.92], [1.25, 1.38, 0.95]], s: [0.22, 0.07, -0.11, -0.28], t: [0.52, 0.22, 0.50, 0.32] },
    // Thumb-up sabre grip (pole / fly): thumb slightly extended forward on top, oblique spiral cascade on fingers
    sabre: { f: [[0.78, 0.98, 0.68], [0.94, 1.16, 0.80], [1.06, 1.26, 0.87], [1.18, 1.32, 0.90]], s: [0.20, 0.05, -0.08, -0.22], t: [0.30, 0.14, 0.20, 0.14] },
    // Left-hand pinch on flat crank knob: thumb pad + index/middle pads pinching, ring/pinky cascading inward
    pinch: { f: [[0.52, 0.70, 0.50], [0.72, 0.94, 0.66], [0.96, 1.16, 0.82], [1.10, 1.26, 0.89]], s: [0.28, 0.08, -0.12, -0.30], t: [0.80, 0.26, 0.54, 0.36] },
    line: { f: [[0.44, 0.56, 0.40], [0.92, 1.12, 0.78], [1.08, 1.24, 0.86], [1.18, 1.28, 0.89]], s: [0.20, 0.04, -0.09, -0.24], t: [0.70, 0.26, 0.50, 0.34] },
    rest: { f: [[0.24, 0.32, 0.22], [0.32, 0.42, 0.29], [0.40, 0.50, 0.34], [0.48, 0.58, 0.39]], s: [0.13, 0.02, -0.07, -0.18], t: [0.22, 0.16, 0.16, 0.12] },
    cup: { f: [[0.54, 0.72, 0.50], [0.62, 0.82, 0.57], [0.72, 0.94, 0.65], [0.82, 1.02, 0.71]], s: [0.28, 0.08, -0.12, -0.28], t: [0.54, 0.26, 0.34, 0.24] },
    open: { f: [[0.08, 0.10, 0.07], [0.10, 0.13, 0.09], [0.12, 0.16, 0.11], [0.15, 0.20, 0.14]], s: [0.15, 0.04, -0.08, -0.20], t: [0.10, 0.08, 0.06, 0.05] },
    flyline: { f: [[0.54, 0.78, 0.54], [0.94, 1.18, 0.82], [1.08, 1.28, 0.90], [1.18, 1.30, 0.91]], s: [0.18, 0.04, -0.10, -0.24], t: [0.48, 0.24, 0.44, 0.30] },
    crank: { f: [[0.96, 1.18, 0.82], [1.06, 1.26, 0.88], [1.16, 1.34, 0.94], [1.24, 1.38, 0.96]], s: [0.22, 0.06, -0.10, -0.24], t: [0.84, 0.38, 0.44, 0.30] }
  };

  const contacts = new Map();
  const jp = new THREE.Vector3();
  const jointLocal = (n, out) => { const b = bones[n]; b.updateMatrix(); out.setFromMatrixPosition(b.matrix).applyMatrix4(handToHolder); return out; };
  function measure(kind) {
    const c = new THREE.Vector3();
    if (kind === 'pinch' || kind === 'line') {
      const tPad = jointLocal('thumb-phalanx-distal', new THREE.Vector3()).lerp(jointLocal('thumb-tip', jp), 0.58);
      const iPad = jointLocal('index-finger-phalanx-distal', new THREE.Vector3()).lerp(jointLocal('index-finger-tip', new THREE.Vector3()), 0.58);
      c.addVectors(tPad, iPad).multiplyScalar(0.5);
    } else if (kind === 'flyline') {
      const a = jointLocal('index-finger-phalanx-intermediate', new THREE.Vector3()), b = jointLocal('index-finger-phalanx-distal', new THREE.Vector3());
      c.addVectors(a, b).multiplyScalar(0.5);
      c.x += H.sigma * (boneR['index-finger-phalanx-intermediate'] || 0.008);
    }
    return c;
  }

  const fitCache = new Map(), lastFit = new Map(), ease = new Map(), lastRefit = new Map();
  let poseE = null;
  const SHV = new THREE.Vector3();
  const IM = new THREE.Matrix4();
  let fitter = null;
  const PROBES = [[0, -0.02, 0.04], [0.03, -0.03, 0.06], [-0.03, -0.03, 0.06], [0, -0.05, 0.03], [0.02, -0.01, 0.09], [-0.03, -0.01, 0.0], [0.04, 0.0, 0.02], [0, -0.03, -0.02]].map((a) => new THREE.Vector3(...a));
  function shapeKey(list) { return list.map((s) => s.n || s.t).join(',') + ':' + PROBES.map((p0) => Math.round(sdMin(p0, list) * 5000)).join(','); }

  /* F: { f: [[a0, a1, a2, spread] x4], t: [tm, ts, t1, t2] } — synchronized with metaArch */
  function apply(F) {
    FINGERS.forEach((f, i) => {
      const a = F.f[i];
      const arch = metaArch(i, a[0], a[1]);
      bend(f + '-metacarpal', arch[0], arch[1], 'palmar');
      bend(f + '-phalanx-proximal', a[0], a[3], 'palmar');
      bend(f + '-phalanx-intermediate', a[1]);
      bend(f + '-phalanx-distal', a[2]);
    });
    bend('thumb-metacarpal', F.t[0], F.t[1], 'palmar');
    bend('thumb-phalanx-proximal', F.t[2]);
    bend('thumb-phalanx-distal', F.t[3]);
    solve();
    H.F = F;
    H.roles = F.roles || null;
  }

  function fistCentre(kind, r) {
    const m = jointLocal('middle-finger-phalanx-proximal', new THREE.Vector3());
    return new THREE.Vector3(m.x, m.y - 0.0095 - r - 0.0035, m.z - 0.005);
  }
  const ROLES = {
    wrap: ['wrap', 'wrap', 'wrap', 'wrap'],
    sabre: ['wrap', 'wrap', 'wrap', 'wrap'],
    grip: ['wrap', 'wrap', 'wrap', 'wrap'],
    crank: ['wrap', 'wrap', 'wrap', 'wrap'],
    pinch: ['pad', 'pad', 'curl', 'curl'],
    cup: ['pad', 'pad', 'pad', 'pad']
  };

  const H = {
    group: g, fingers, thumb, kind: null, loaded: false, sigma: side, boneR, uGlove, uJointFlex,
    wristLocal: new THREE.Vector3(0, 0.006, -0.064),
    shift: new THREE.Vector3(),
    setGlove(v) {
      if (v === 'glove') gloveOverride = 1.0;
      else if (v === 'bare') gloveOverride = 0.0;
      else if (v == null) gloveOverride = null;
      else gloveOverride = clamp(+v, 0, 1);
      uGlove.value = gloveOverride != null ? gloveOverride : readDefaultGlove();
    },
    contact(kind, r = 0) {
      if (!H.loaded) return kind === 'grip' || kind === 'wrap' || kind === 'sabre' ? new THREE.Vector3(0, -0.024, 0.03) : kind === 'pinch' || kind === 'line' ? new THREE.Vector3(0.02 * side, -0.02, 0.072) : new THREE.Vector3();
      if ((kind === 'grip' || kind === 'crank' || kind === 'wrap' || kind === 'sabre') && r > 0) return fistCentre(kind, r);
      if (!contacts.has(kind)) {
        const saved = H.kind;
        H.kind = null;
        H.pose(kind);
        contacts.set(kind, measure(kind));
        if (saved && saved !== kind) { H.kind = null; H.pose(saved); }
      }
      return contacts.get(kind).clone();
    },
    fit(kind, shapes, opts = {}) {
      H.kind = kind; H.posedLoaded = H.loaded;
      if (!rest || !fitter) return H.shift.set(0, 0, 0);
      g.updateMatrixWorld(true);
      IM.copy(g.matrixWorld).invert();
      const list = shapes && shapes.length ? moveShapes(shapes, IM) : [];
      const clear = opts.clear && opts.clear.length ? moveShapes(opts.clear, IM) : [];
      const B = POSES[kind] || POSES.wrap;
      const roles = (opts.roles && opts.roles.length === 4 ? opts.roles : null) || ROLES[kind] || ROLES.wrap;
      let tgt = null;
      if (opts.thumb) {
        tgt = { press: opts.thumb.press !== false };
        if (opts.thumb.line) tgt.line = opts.thumb.line.map((v) => v.clone().applyMatrix4(IM));
        if (opts.thumb.point) tgt.point = opts.thumb.point.clone().applyMatrix4(IM);
        if (opts.thumb.oppose) tgt.oppose = opts.thumb.oppose.clone().applyMatrix4(IM);
        if (tgt.point || tgt.oppose) {
          const at = tgt.point || tgt.oppose;
          tgt.on = clear.filter((q) => sdMin(at, [q]) < 0.014);
          tgt.clearT = clear.filter((q) => sdMin(at, [q]) >= 0.014);
        }
      }
      let dirs = [];
      if (opts.search === 'perp' && opts.axis) {
        const a = opts.axis.clone().transformDirection(IM).normalize();
        const u = new THREE.Vector3(0, 1, 0).addScaledVector(a, -a.y).normalize();
        dirs = [u, new THREE.Vector3().crossVectors(a, u).normalize()];
      } else if (opts.search === 'free') dirs = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
      const tk = tgt ? ['line', 'point', 'oppose'].map((k) => (tgt[k] ? (Array.isArray(tgt[k]) ? tgt[k][0] : tgt[k]).toArray().map((x) => Math.round(x * 2000)).join(',') : '')).join('/') : '';
      const key = kind + '|' + roles.join(',') + '|' + shapeKey(list) + '|' + tk + '|' + (clear.length ? shapeKey(clear) : '') + '|' + dirs.length;
      let F = fitCache.get(key);
      const rid = opts.id || kind;
      const rk = key.split('|').slice(0, 2).join('|');
      const prevR = lastRefit.get(rid);
      const nowR = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      if (!F && !opts.force && prevR && prevR.k === rk && nowR - prevR.t < 120) {
        const F0 = fitCache.get(prevR.key);
        if (F0) F = F0;
      }
      if (!F) {
        const warm = opts.id ? lastFit.get(opts.id) : null;
        const usable = warm && warm.key.split('|').slice(0, 2).join('|') === key.split('|').slice(0, 2).join('|');
        const o = {
          hold: list, clear, roles, thumb: tgt, sp: (opts.spreads && opts.spreads.length === 4 ? opts.spreads : B.s).map((x) => x || 0),
          palmWant: opts.palmWant != null ? opts.palmWant : roles.every((r) => r === 'wrap') ? 0.65 : 0,
          search: dirs, range: opts.range || 0.025, step: usable ? 0.0012 : 0.004, mayCurl: !!opts.mayCurl, fw: opts.fw || null,
          shift0: usable ? warm.F.shift.clone() : new THREE.Vector3(), warm: usable ? warm.F : null
        };
        const t0 = performance.now();
        let r = fitter.fit(o);
        if (usable && r.cost > warm.F.total * 1.5 + 40) {
          const r2 = fitter.fit({ ...o, warm: null, shift0: new THREE.Vector3(), step: 0.004 });
          if (r2.cost < r.cost) r = r2;
        }
        F = { f: r.f, t: r.t, roles: r.roles, shift: r.shift.clone(), cost: r.parts, total: r.cost };
        const st = FIT_STATS; st.n++; st.ms += performance.now() - t0; if (!usable) st.cold++; st.max = Math.max(st.max, performance.now() - t0);
        if (fitCache.size > 400) fitCache.clear();
        fitCache.set(key, F);
        lastRefit.set(rid, { k: rk, key, t: nowR });
        if (opts.id) lastFit.set(opts.id, { key, F });
      }
      const id = opts.id || kind;
      const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
      let E = ease.get(id);
      if (!E || now - E.t > 0.4) E = { f: F.f.map((a) => a.slice()), t: now - 1 / 60, shift: F.shift.clone() };
      const dt = Math.min(0.1, Math.max(1 / 240, now - E.t));
      E.t = now;
      const k = 1 - Math.exp(-dt / 0.06);
      const lim = 7 * dt, limS = 0.35 * dt;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const d = (F.f[i][j] - E.f[i][j]) * k;
        E.f[i][j] += Math.max(-lim, Math.min(lim, d));
      }
      if (!E.t4) E.t4 = F.t.slice();
      for (let j = 0; j < 4; j++) { const d = (F.t[j] - E.t4[j]) * k; E.t4[j] += Math.max(-lim, Math.min(lim, d)); }
      SHV.subVectors(F.shift, E.shift).multiplyScalar(k);
      if (SHV.length() > limS) SHV.setLength(limS);
      E.shift.add(SHV);
      ease.set(id, E);
      apply({ f: E.f, t: E.t4, roles: F.roles });
      H.last = { f: E.f, t: E.t4, roles: F.roles };
      return H.shift.copy(E.shift);
    },
    reapply() { if (H.last) apply(H.last); },
    pose(kind, t = 0, r = 0) {
      if (!rest) { H.kind = kind; return; }
      if ((kind === 'grip' || kind === 'crank') && r > 0) {
        const C = H.contact(kind, r);
        g.updateMatrixWorld(true);
        const W = [{ t: 'cyl', n: 'bar', a: new THREE.Vector3(C.x - 0.07, C.y, C.z).applyMatrix4(g.matrixWorld), b: new THREE.Vector3(C.x + 0.07, C.y, C.z).applyMatrix4(g.matrixWorld), r }];
        const ax = W[0].b.clone().sub(W[0].a).normalize();
        const top = new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld);
        const tl = [0.3, 0.6].map((u) => W[0].a.clone().lerp(W[0].b, u).addScaledVector(top, r + 0.009));
        const sh = H.fit(kind, W, { search: 'perp', axis: ax, thumb: { line: tl }, id: 'bar' + kind });
        H.barShift = sh.clone();
        H.kind = kind; H.posedR = r;
        return;
      }
      const P = POSES[kind] || POSES.rest;
      const breathe = kind === 'rest' || kind === 'open' ? Math.sin(t * 0.8) * 0.025 : 0;
      const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
      const tgt = [];
      FINGERS.forEach((_, i) => {
        const mcp = P.f[i][0] + breathe * (1 + i * 0.25);
        const pip = P.f[i][1] + breathe;
        const dip = P.f[i][2] + breathe * 0.68;
        tgt.push(mcp, pip, dip, P.s[i]);
      });
      // Thumb: [proxFlex, distFlex, metaFlex, metaSpread]
      const tP = P.t.length >= 4 ? [P.t[2], P.t[3], P.t[0], P.t[1]] : [P.t[0], P.t[1], P.t[2] * 0.6, 0.25];
      tgt.push(tP[0], tP[1], tP[2], tP[3]);
      if (!poseE || now - poseE.t > 0.4) poseE = { a: tgt.slice(), t: now - 1 / 60 };
      const pdt = Math.min(0.1, Math.max(1 / 240, now - poseE.t));
      poseE.t = now;
      const pk = 1 - Math.exp(-pdt / 0.06), plim = 7 * pdt;
      for (let i = 0; i < tgt.length; i++) {
        const d = (tgt[i] - poseE.a[i]) * pk;
        poseE.a[i] += Math.max(-plim, Math.min(plim, d));
      }
      const A2 = poseE.a;
      FINGERS.forEach((f, i) => {
        const arch = metaArch(i, A2[i * 4], A2[i * 4 + 1]);
        bend(f + '-metacarpal', arch[0], arch[1], 'palmar');
        bend(f + '-phalanx-proximal', A2[i * 4], A2[i * 4 + 3], 'palmar');
        bend(f + '-phalanx-intermediate', A2[i * 4 + 1]);
        bend(f + '-phalanx-distal', A2[i * 4 + 2]);
      });
      bend('thumb-phalanx-proximal', A2[16]);
      bend('thumb-phalanx-distal', A2[17]);
      bend('thumb-metacarpal', A2[18], A2[19], 'palmar');
      solve();
      H.kind = kind;
    },
    skinCheck(shapes) {
      if (!skinned) return null;
      g.updateMatrixWorld(true);
      const bl = skinned.skeleton.bones, binv = skinned.skeleton.boneInverses, nB = bl.length;
      const dqArr = new Float64Array(nB * 9), lbsArr = new Float64Array(nB * 12);
      const bm = new THREE.Matrix4();
      for (let b = 0; b < nB; b++) {
        bm.multiplyMatrices(bl[b].matrixWorld, binv[b]);
        mat4ToDualQuat(bm.elements, dqArr, b * 9, lbsArr, b * 12);
      }
      const pos = skinned.geometry.attributes.position, si = skinned.geometry.attributes.skinIndex, sw = skinned.geometry.attributes.skinWeight;
      const out = {}, v = new THREE.Vector3(), vRaw = new THREE.Vector3();
      for (let i = 0; i < boneOfVertex.length; i++) {
        const nm = boneNames[boneOfVertex[i]];
        vRaw.fromBufferAttribute(pos, i);
        v.copy(vRaw).applyMatrix4(skinned.bindMatrix);
        let pMix = 0;
        if (palmPMesh && palmNMesh) {
          const t = clamp(((vRaw.x - palmPMesh.x) * palmNMesh.x + (vRaw.y - palmPMesh.y) * palmNMesh.y + (vRaw.z - palmPMesh.z) * palmNMesh.z + 0.004) / 0.009, 0, 1);
          pMix = 0.18 * t * t * (3 - 2 * t);
        }
        const b0 = si.getComponent(i, 0), w0 = sw.getComponent(i, 0), d0 = b0 * 9;
        const r0x = dqArr[d0], r0y = dqArr[d0 + 1], r0z = dqArr[d0 + 2], r0w = dqArr[d0 + 3];
        let qrx = r0x * w0, qry = r0y * w0, qrz = r0z * w0, qrw = r0w * w0;
        let qdx = dqArr[d0 + 4] * w0, qdy = dqArr[d0 + 5] * w0, qdz = dqArr[d0 + 6] * w0, qdw = dqArr[d0 + 7] * w0;
        let sc = dqArr[d0 + 8] * w0;
        for (let c = 1; c < 4; c++) {
          let wc = sw.getComponent(i, c);
          if (wc <= 0) continue;
          const dc = si.getComponent(i, c) * 9;
          if (r0x * dqArr[dc] + r0y * dqArr[dc + 1] + r0z * dqArr[dc + 2] + r0w * dqArr[dc + 3] < 0) wc = -wc;
          qrx += dqArr[dc] * wc; qry += dqArr[dc + 1] * wc; qrz += dqArr[dc + 2] * wc; qrw += dqArr[dc + 3] * wc;
          qdx += dqArr[dc + 4] * wc; qdy += dqArr[dc + 5] * wc; qdz += dqArr[dc + 6] * wc; qdw += dqArr[dc + 7] * wc;
          sc += dqArr[dc + 8] * Math.abs(wc);
        }
        const invL = 1 / (Math.hypot(qrx, qry, qrz, qrw) || 1);
        qrx *= invL; qry *= invL; qrz *= invL; qrw *= invL;
        qdx *= invL; qdy *= invL; qdz *= invL; qdw *= invL;
        const rd = qrx * qdx + qry * qdy + qrz * qdz + qrw * qdw;
        qdx -= qrx * rd; qdy -= qry * rd; qdz -= qrz * rd; qdw -= qrw * rd;
        const svx = v.x * sc, svy = v.y * sc, svz = v.z * sc;
        const cx1 = qry * svz - qrz * svy + qrw * svx;
        const cy1 = qrz * svx - qrx * svz + qrw * svy;
        const cz1 = qrx * svy - qry * svx + qrw * svz;
        let wx = svx + 2 * (qry * cz1 - qrz * cy1) + 2 * (qrw * qdx - qdw * qrx + qry * qdz - qrz * qdy);
        let wy = svy + 2 * (qrz * cx1 - qrx * cz1) + 2 * (qrw * qdy - qdw * qry + qrz * qdx - qrx * qdz);
        let wz = svz + 2 * (qrx * cy1 - qry * cx1) + 2 * (qrw * qdz - qdw * qrz + qrx * qdy - qry * qdx);
        if (pMix > 1e-4 && sw.getComponent(i, 1) > 1e-4) {
          let lx = 0, ly = 0, lz = 0;
          for (let c = 0; c < 4; c++) {
            const wc = sw.getComponent(i, c);
            if (wc <= 0) continue;
            const lo = si.getComponent(i, c) * 12;
            lx += wc * (lbsArr[lo] * v.x + lbsArr[lo + 3] * v.y + lbsArr[lo + 6] * v.z + lbsArr[lo + 9]);
            ly += wc * (lbsArr[lo + 1] * v.x + lbsArr[lo + 4] * v.y + lbsArr[lo + 7] * v.z + lbsArr[lo + 10]);
            lz += wc * (lbsArr[lo + 2] * v.x + lbsArr[lo + 5] * v.y + lbsArr[lo + 8] * v.z + lbsArr[lo + 11]);
          }
          wx += (lx - wx) * pMix; wy += (ly - wy) * pMix; wz += (lz - wz) * pMix;
        }
        v.set(wx, wy, wz);
        const d = sdMin(v, shapes);
        const o = out[nm] || (out[nm] = { pen: 0, gap: 1e9 });
        if (-d > o.pen) o.pen = -d;
        if (d < o.gap) o.gap = d;
      }
      for (const o of Object.values(out)) { o.pen = +(o.pen * 1000).toFixed(1); o.gap = +(o.gap * 1000).toFixed(1); }
      return out;
    },
    gap(i, j) {
      if (!rest) return new THREE.Vector3(0, 0, 0.03);
      const a = jointLocal(FINGERS[i] + '-phalanx-proximal', new THREE.Vector3()), b = jointLocal(FINGERS[j] + '-phalanx-proximal', new THREE.Vector3());
      return a.add(b).multiplyScalar(0.5);
    },
    jointLocal: (n) => (bones[n] ? jointLocal(n, new THREE.Vector3()) : null)
  };
  return H;
}

/* ---------- Standalone Two-Bone Analytical IK & Zero-Roll Wrist Solver ---------- */
function solveStandaloneArm(side, sleeveColor) {
  const mats = { skin: standSkin(), band: knitMaterial(0x1f2425) };
  const jacketMat = clothMaterial({ color: sleeveColor || 0x3b4844, sheenColor: 0x8ea09a, roughness: 0.74, sheen: 0.38, kind: 'jacket' });
  const group = new THREE.Group();
  const h = hand(side, mats);
  const tube = clothTube(jacketMat, {
    r0: 0.056, r1: 0.049, r2: 0.0355, corner: 0.095,
    joint: 0.0082, jointLen: 0.032, jointSpan: 0.082,
    stack: 0.0034, stackLen: 0.018, stackSpan: 0.095, bag: 0.008, twist: 0.0024,
    hem: [1.04, 0.99], lip: 0.029, endBack: 0.002, endLeg: 0.038, flat: 0.17, seamJ: 7,
    patch: { at: 0.0, len: 0.068, wide: 0.048, round: 0.024 }
  });
  const velcroCuff = makeVelcroCuff(side, jacketMat);
  group.add(h.group, tube.mesh, velcroCuff);

  const T = Array.from({ length: 14 }, () => new THREE.Vector3());
  const m = new THREE.Matrix4(), mF = new THREE.Matrix4();
  const qWant = new THREE.Quaternion(), q0 = new THREE.Quaternion(), qRel = new THREE.Quaternion();
  const qFore = new THREE.Quaternion(), qZ = new THREE.Quaternion(), qSwing = new THREE.Quaternion();

  return {
    group, hand: h,
    place(gripPoint, axis, palmDir, shoulder, bodyRight, bodyUp, bodyFwd, lift = 0) {
      // Oblique power grip (~25° across palm width axis)
      const th = 0.44;
      const a = T[0].copy(axis).normalize();
      const back = T[1].copy(palmDir).negate().addScaledVector(a, -palmDir.clone().negate().dot(a));
      if (back.lengthSq() < 1e-6) back.copy(bodyUp);
      back.normalize();
      const e = T[2].crossVectors(a, back).normalize();
      const dh = T[3].set(side * Math.cos(th), 0, Math.sin(th));
      const yl = T[4].set(0, 1, 0), el = T[5].crossVectors(dh, yl);
      m.makeBasis(a, back, e).multiply(mF.makeBasis(dh, yl, el).transpose());
      qWant.setFromRotationMatrix(m);

      h.group.quaternion.copy(qWant);
      h.group.position.copy(gripPoint).addScaledVector(back, 0.022).addScaledVector(a, -0.018);
      h.group.updateMatrixWorld(true);
      const wristPos = T[6].copy(h.wristLocal).applyMatrix4(h.group.matrixWorld);

      // Analytical two-bone IK (Shoulder -> Elbow -> Wrist) with natural rib-side pole vector
      const uLen = 0.30, fLen = 0.27;
      const d = T[7].subVectors(wristPos, shoulder);
      let L = clamp(d.length(), 0.08, (uLen + fLen) * 0.992);
      const uDir = T[8].copy(d).normalize();
      const cosA = clamp((uLen * uLen + L * L - fLen * fLen) / (2 * uLen * L), -1, 1);
      const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
      // Pole vector: hangs down, out by the ribs, slightly back; lifts gently with rod without chicken-winging
      const pole = T[9].copy(bodyUp).multiplyScalar(-0.82 + 0.16 * clamp(lift, 0, 1))
        .addScaledVector(bodyRight, side * 0.46)
        .addScaledVector(bodyFwd, -0.28).normalize();
      const pPerp = T[10].copy(pole).addScaledVector(uDir, -pole.dot(uDir));
      if (pPerp.lengthSq() < 1e-6) pPerp.copy(bodyRight).multiplyScalar(side);
      pPerp.normalize();
      const elbow = T[11].copy(shoulder).addScaledVector(uDir, uLen * cosA).addScaledVector(pPerp, uLen * sinA);

      // Swing-Twist decomposition: forearm takes pronation/supination [-80°, +85°], wrist has ZERO roll
      const u1 = T[12].subVectors(elbow, shoulder).normalize();
      const u2 = T[13].subVectors(wristPos, elbow).normalize();
      const hHinge = T[3].crossVectors(u1, u2).addScaledVector(T[4].copy(bodyRight).addScaledVector(u2, -bodyRight.dot(u2)), 0.22).normalize();
      const y0 = T[4].copy(hHinge).multiplyScalar(side);
      const x0 = T[5].crossVectors(y0, u2).normalize();
      q0.setFromRotationMatrix(mF.makeBasis(x0, y0, u2));
      qRel.copy(q0).invert().multiply(qWant);
      if (qRel.w < 0) { qRel.x = -qRel.x; qRel.y = -qRel.y; qRel.z = -qRel.z; qRel.w = -qRel.w; }
      const tau = 2 * Math.atan2(qRel.z, qRel.w);
      const psi = clamp(-side * tau, -1.396, 1.484);
      const tauC = -side * psi;
      qZ.setFromAxisAngle(T[0].set(0, 0, 1), tauC);
      qFore.copy(q0).multiply(qZ);

      // Zero-roll wrist swing in physiological elliptical cone (Flex 45° / Ext 55°, Ulnar 30° / Radial 15°)
      qSwing.copy(qFore).invert().multiply(qWant);
      if (qSwing.w < 0) { qSwing.x = -qSwing.x; qSwing.y = -qSwing.y; qSwing.z = -qSwing.z; qSwing.w = -qSwing.w; }
      // Strip any residual axial twist from clamped forearm
      qSwing.z = 0; qSwing.normalize();
      const sMag = Math.hypot(qSwing.x, qSwing.y);
      const sAng = 2 * Math.atan2(sMag, qSwing.w);
      let tx = sMag > 1e-6 ? (qSwing.x / sMag) * sAng : 0;
      let ty = sMag > 1e-6 ? (qSwing.y / sMag) * sAng : 0;
      const dev = -side * ty;
      const aLim = tx >= 0 ? 0.785 : 0.960;
      const bLim = dev >= 0 ? 0.524 : 0.262;
      const rho = Math.hypot(tx / aLim, dev / bLim);
      if (rho > 1) { tx /= rho; ty /= rho; }
      const cAng = Math.hypot(tx, ty);
      if (cAng > 1e-6) qSwing.setFromAxisAngle(T[0].set(tx / cAng, ty / cAng, 0), cAng);
      else qSwing.identity();

      h.group.quaternion.copy(qFore).multiply(qSwing);
      h.group.position.copy(gripPoint).add(T[0].set(0, 0.022, -0.026).applyQuaternion(h.group.quaternion));
      h.group.updateMatrixWorld(true);
      wristPos.copy(h.wristLocal).applyMatrix4(h.group.matrixWorld);

      const foreUp = T[0].set(0, 1, 0).applyQuaternion(qFore);
      const handX = T[1].set(1, 0, 0).applyQuaternion(h.group.quaternion);
      tube.forearmUp = foreUp;
      tube.foreTwist = tauC;
      tube.handX = handX;
      tube.set(shoulder, elbow, wristPos, bodyUp, u2);
      velcroCuff.position.copy(wristPos);
      velcroCuff.quaternion.copy(qFore);
    }
  };
}

function levelFrame(right, up, fwd) {
  fwd.y = 0;
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
  fwd.normalize();
  up.set(0, 1, 0);
  right.crossVectors(fwd, up).normalize();
}

/* Standalone first-person arms API (with reliable runtime setVisible(on) toggle). */
export function createArms(scene, { sleeve = '#3b4844' } = {}) {
  const right = solveStandaloneArm(1, sleeve), left = solveStandaloneArm(-1, sleeve);
  scene.add(right.group, left.group);
  const A = {
    right, left, visible: true,
    setVisible(on) {
      A.visible = Boolean(on);
      right.group.visible = A.visible;
      left.group.visible = A.visible;
    },
    setHandStyle(style) {
      const v = style === 'bare' ? 0.0 : style === 'glove' ? 1.0 : null;
      right.hand.setGlove(v);
      left.hand.setGlove(v);
    },
    update(cam, rod, kind, { t = 0, lift = 0, handStyle = null } = {}) {
      if (!A.visible) { right.group.visible = false; left.group.visible = false; return; }
      const hs = handStyle || (profile && profile.settings && profile.settings.handStyle) || 'glove';
      const gv = hs === 'bare' ? 0.0 : 1.0;
      right.hand.setGlove(gv);
      left.hand.setGlove(gv);
      const camRight = V[5].set(1, 0, 0).applyQuaternion(cam.quaternion);
      const camUp = V[6].set(0, 1, 0).applyQuaternion(cam.quaternion);
      const camFwd = V[7].set(0, 0, -1).applyQuaternion(cam.quaternion);
      levelFrame(camRight, camUp, camFwd);
      const shoulderR = V[8].copy(cam.position).addScaledVector(camRight, 0.19).addScaledVector(camUp, -0.25).addScaledVector(camFwd, -0.03);
      const shoulderL = V[9].copy(cam.position).addScaledVector(camRight, -0.19).addScaledVector(camUp, -0.25).addScaledVector(camFwd, -0.03);
      const axis = rod.axis;
      const gripR = V[10].copy(rod.base).addScaledVector(axis, kind === 'pole' ? -0.12 : -0.02);
      const palmR = V[11].copy(camRight).multiplyScalar(-0.78).addScaledVector(camUp, -0.62).normalize();
      right.hand.pose(kind === 'pole' ? 'sabre' : 'grip');
      right.place(gripR, axis, palmR, shoulderR, camRight, camUp, camFwd, lift);
      if (kind === 'reel' && rod.reel && rod.reel.handle) {
        const knob = V[12];
        rod.reel.handle.updateWorldMatrix(true, true);
        knob.copy(rod.reel.knobLocal || V[15].set(0.012, 0.05, 0)).applyMatrix4(rod.reel.handle.matrixWorld);
        const palmL = V[13].copy(camRight).multiplyScalar(0.80).addScaledVector(camUp, -0.55).normalize();
        left.hand.pose('pinch');
        left.place(knob, axis, palmL, shoulderL, camRight, camUp, camFwd, lift);
        left.group.visible = A.visible;
      } else {
        const rest = V[12].copy(rod.base).addScaledVector(axis, -0.42).addScaledVector(camRight, -0.06).addScaledVector(camUp, -0.04);
        left.hand.pose('rest', t);
        left.place(rest, axis, V[13].copy(camRight).addScaledVector(camUp, 0.3).normalize(), shoulderL, camRight, camUp, camFwd, lift);
        left.group.visible = A.visible && lift < 0.5;
      }
      right.group.visible = A.visible;
    },
    free(cam, { right: r = null, left: l = null, handStyle = null } = {}) {
      if (!A.visible) { right.group.visible = false; left.group.visible = false; return; }
      const hs = handStyle || (profile && profile.settings && profile.settings.handStyle) || 'glove';
      const gv = hs === 'bare' ? 0.0 : 1.0;
      right.hand.setGlove(gv);
      left.hand.setGlove(gv);
      const camRight = V[5].set(1, 0, 0).applyQuaternion(cam.quaternion);
      const camUp = V[6].set(0, 1, 0).applyQuaternion(cam.quaternion);
      const camFwd = V[7].set(0, 0, -1).applyQuaternion(cam.quaternion);
      levelFrame(camRight, camUp, camFwd);
      const shoulderR = V[8].copy(cam.position).addScaledVector(camRight, 0.19).addScaledVector(camUp, -0.25).addScaledVector(camFwd, -0.03);
      const shoulderL = V[9].copy(cam.position).addScaledVector(camRight, -0.19).addScaledVector(camUp, -0.25).addScaledVector(camFwd, -0.03);
      if (r) { right.hand.pose(r.pose || 'grip'); right.place(r.at, r.axis, r.palm, shoulderR, camRight, camUp, camFwd, 0); }
      if (l) { left.hand.pose(l.pose || 'grip'); left.place(l.at, l.axis, l.palm, shoulderL, camRight, camUp, camFwd, 0); }
      right.group.visible = A.visible && !!r;
      left.group.visible = A.visible && !!l;
    },
    dispose() { scene.remove(right.group, left.group); }
  };
  return A;
}

/* Lower body fallback waders */
export function createLegs(scene) {
  const g = new THREE.Group();
  const wader = new THREE.MeshStandardMaterial({ map: sleeveTexture('#3a4234'), roughness: 0.85 });
  const boot = new THREE.MeshStandardMaterial({ color: 0x1e1c1a, roughness: 0.6 });
  const sole = new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 0.9 });
  const legs = [-1, 1].map((side) => {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.36, 4, 12), wader);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.34, 4, 12), wader);
    const foot = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.14, 4, 10), boot); b.rotation.x = Math.PI / 2; b.position.set(0, 0.05, 0.06); b.scale.set(1.15, 1, 1);
    const sl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.28), sole); sl.position.set(0, 0.0, 0.06);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 6, 14), boot); cuff.rotation.x = Math.PI / 2; cuff.position.y = 0.16;
    foot.add(b, sl, cuff);
    [thigh, shin, b, sl, cuff].forEach((m0) => { m0.castShadow = true; });
    g.add(thigh, shin, foot);
    return { side, thigh, shin, foot };
  });
  scene.add(g);
  const T2 = Array.from({ length: 8 }, () => new THREE.Vector3());
  const up = new THREE.Vector3(0, 1, 0);
  function bone(mesh, a, b, len) {
    const d = T2[7].subVectors(b, a);
    mesh.position.copy(a).addScaledVector(d, 0.5);
    mesh.quaternion.setFromUnitVectors(up, d.normalize());
    mesh.scale.y = Math.max(0.3, a.distanceTo(b) / len);
  }
  return {
    group: g,
    update(cam, pose, ground, yaw) {
      const fwd = T2[0].set(-Math.sin(yaw), 0, -Math.cos(yaw));
      const right = T2[1].set(Math.cos(yaw), 0, -Math.sin(yaw));
      for (const L of legs) {
        const hip = T2[2].copy(cam.position).addScaledVector(right, L.side * 0.11).addScaledVector(fwd, -0.06);
        hip.y = cam.position.y - (pose === 'sit' ? 0.62 : 0.8);
        hip.addScaledVector(fwd, 0.1);
        const footP = T2[3].copy(hip).addScaledVector(right, L.side * (pose === 'sit' ? 0.08 : 0.03));
        footP.y = ground;
        let knee;
        if (pose === 'sit') {
          footP.addScaledVector(fwd, 0.42);
          knee = T2[4].copy(hip).addScaledVector(fwd, 0.44).addScaledVector(right, L.side * 0.06);
          knee.y = hip.y + 0.04;
        } else {
          footP.addScaledVector(fwd, L.side < 0 ? 0.34 : -0.02);
          knee = T2[4].lerpVectors(hip, footP, 0.5).addScaledVector(fwd, 0.05);
        }
        bone(L.thigh, hip, knee, 0.36 + 0.17);
        bone(L.shin, knee, T2[5].copy(footP).add(T2[6].set(0, 0.16, 0)), 0.34 + 0.14);
        L.foot.position.copy(footP);
        L.foot.rotation.set(0, yaw + Math.PI + L.side * (pose === 'sit' ? 0.25 : 0.12), 0);
      }
    },
    setVisible(v) { g.visible = Boolean(v); },
    dispose() { scene.remove(g); }
  };
}

/* developer hand lab: one hand on its own, posed (handlab_slimshi.html) */
export function labHand(side, kind) {
  const h = hand(side, { skin: standSkin(), band: knitMaterial(0x1f2425) });
  h.pose(kind);
  return h;
}
export { loadHand };

/* a realistic human hand for the body rig */
export function makeHand(side) {
  return hand(side, { skin: standSkin(), band: knitMaterial(0x1f2425) });
}
