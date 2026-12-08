/* map3d_slimshi.js — Song-scroll ink & blue-green landscape × antique pelagic nautical chart
   low-relief 3D diorama with low-angle panoramic vista & first-person walk-in transition.
   Renders the 16 x 9 Qingxi basin inside a matte dark-ebony & muted-gold gallery plinth
   using a dedicated lightweight WebGLRenderer, 5-tap smoothed low-relief elevation,
   shader-regraded Xuan-paper / malachite-azurite / pale-ink inland scroll + ultramarine
   gilt-contour & compass-rhumb nautical chart, valley mist ribbons, offshore cruiser,
   9 Xuan-paper landmark plaques, and a 0.82s eye-level walk-into-mist depart(id).

   createMap3D({ SPOTS, spotOpen, lang, initialId, onPick })
     -> { el, svg: el, select(id), refresh(), depart(id), dispose() }
*/

import * as THREE from 'three';
import { createFrameGate, QUALITY } from './core_slimshi.js';

const ASSET_DIR = './assets_slimshi/custom_slimshi/';
const TEX_ALBEDO = `${ASSET_DIR}map_3d_relief_albedo_slimshi.jpg`;
const TEX_HEIGHT = `${ASSET_DIR}map_3d_height_bump_slimshi.jpg`;
const TEX_WOOD_BURL = `${ASSET_DIR}wood_burl_reelseat_slimshi.jpg`;
const TEX_WOOD_BASE = `${ASSET_DIR}kitchen_wood_counter_slimshi.jpg`;
const TEX_BRASS = `${ASSET_DIR}brass_vintage_engraved_slimshi.jpg`;

const BOARD_W = 16.0;
const BOARD_D = 9.0;
const SEG_X = 192;
const SEG_Z = 108;

/* Pixel-verified geographic coordinates (u: West->East 0..1, v: North->South 0..1)
   with low-angle panoramic scroll camera presets (camPitch ~ 0.43..0.49 rad). */
const SPOT_GEO = {
  ice:       { u: 0.102, v: 0.089, elevHint: 0.47, tagZh: '雪峰冰口', tagEn: 'Caldera Ice',   camYaw: -0.06, camPitch: 0.44, camDist: 14.4 },
  stream:    { u: 0.223, v: 0.289, elevHint: 0.36, tagZh: '林涧飞湍', tagEn: 'Alpine Creek',  camYaw: -0.08, camPitch: 0.45, camDist: 14.5 },
  surge:     { u: 0.336, v: 0.328, elevHint: 0.27, tagZh: '幽峡深潭', tagEn: 'Canyon Pool',   camYaw: -0.10, camPitch: 0.44, camDist: 14.2 },
  reservoir: { u: 0.375, v: 0.502, elevHint: 0.28, tagZh: '翠坝平湖', tagEn: 'Emerald Dam',   camYaw: -0.12, camPitch: 0.46, camDist: 14.8 },
  ditch:     { u: 0.482, v: 0.602, elevHint: 0.37, tagZh: '田畴水渠', tagEn: 'Paddy Canal',   camYaw: -0.11, camPitch: 0.47, camDist: 14.8 },
  villa:     { u: 0.624, v: 0.580, elevHint: 0.36, tagZh: '圆苑锦池', tagEn: 'Courtyard Koi', camYaw: -0.13, camPitch: 0.46, camDist: 14.4 },
  neighbor:  { u: 0.592, v: 0.748, elevHint: 0.34, tagZh: '竹院私塘', tagEn: 'Bamboo Pond',   camYaw: -0.10, camPitch: 0.49, camDist: 14.6 },
  coast:     { u: 0.784, v: 0.415, elevHint: 0.44, tagZh: '玄武惊涛', tagEn: 'Basalt Surf',   camYaw: -0.15, camPitch: 0.45, camDist: 14.6 },
  harbor:    { u: 0.908, v: 0.545, elevHint: 0.05, tagZh: '群青远洋', tagEn: 'Pelagic Blue',  camYaw: -0.18, camPitch: 0.43, camDist: 14.8 }
};

/* ---------- pure math helpers ---------- */

const mClamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const mLerp = (a, b, t) => a + (b - a) * t;
const mSmooth = (e0, e1, x) => {
  const t = mClamp((x - e0) / (e1 - e0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};
const mDamp = (cur, dst, lambda, dt) => cur + (dst - cur) * (1 - Math.exp(-lambda * dt));

/* Analytic fallback heightfield (0..1) used during the initial ~0.08s before the heightmap
   finishes decoding, and smoothly cross-faded into the 5-tap filtered heightmap. */
function procHeightJS(u, v) {
  const g1 = 0.54 * Math.exp(-(((u - 0.10) * (u - 0.10)) / 0.032 + ((v - 0.14) * (v - 0.14)) / 0.058));
  const g2 = 0.30 * Math.exp(-(((u - 0.08) * (u - 0.08)) / 0.024 + ((v - 0.46) * (v - 0.46)) / 0.085));
  const plain = 0.37 * (1 - mSmooth(0.68, 0.85, u));
  const caldera = -0.15 * Math.exp(-(((u - 0.102) * (u - 0.102)) + ((v - 0.089) * (v - 0.089))) / 0.0018);
  const basin = -0.11 * Math.exp(-(((u - 0.375) * (u - 0.375)) / 0.0055 + ((v - 0.502) * (v - 0.502)) / 0.013));
  return mClamp(0.03 + plain + g1 + g2 + caldera + basin, 0, 1);
}

/* Shared low-relief transfer curve (~60% gentler vertical amplitude, kept 1:1 with vertex shader):
   - Deep ocean (h < 0.24): gently recessed -0.16 .. -0.02
   - Inland Xuan plains & courtyards (0.24..0.42): subtle poised micro-relief
   - Song-scroll peaks & ridges (h > 0.42): supple rolling relief up to ~ +0.76 units (zero spiky cones) */
function worldYFromHJS(h, u) {
  const seaSink = -0.09 * (1 - mSmooth(0.03, 0.24, h));
  const baseTable = (h - 0.24) * 0.24;
  const mountain = Math.pow(Math.max(0, h - 0.42) / 0.58, 1.18) * 0.58;
  const coastShelf = -0.025 * mSmooth(0.72, 0.88, u);
  return seaSink + baseTable + mountain + coastShelf;
}

/* ---------- optional idle warm-up ---------- */

let warmed = false;
export function warmMap3D() {
  if (warmed || typeof Image === 'undefined') return;
  warmed = true;
  const run = () => {
    for (const src of [TEX_ALBEDO, TEX_HEIGHT, TEX_WOOD_BURL, TEX_WOOD_BASE, TEX_BRASS]) {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
    }
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1200 });
  else setTimeout(run, 120);
}

/* ---------- scoped styles (injected once) ---------- */

function ensureMap3DStyles() {
  if (document.getElementById('m3d-style-slimshi')) return;
  const st = document.createElement('style');
  st.id = 'm3d-style-slimshi';
  st.textContent = `
  .m3d-root {
    position: relative;
    flex: 1 1 auto;
    width: 100%;
    height: 100%;
    min-height: 300px;
    min-width: 0;
    border-radius: 3px;
    overflow: hidden;
    background: radial-gradient(ellipse at 50% 42%, #141b1e 0%, #0b1013 70%, #070a0c 100%);
    box-shadow:
      0 0 0 1px rgba(158, 126, 68, .26) inset,
      0 14px 40px rgba(0, 0, 0, .48);
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
  }
  .m3d-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    cursor: grab;
    will-change: filter, transform, opacity;
    transition: opacity .18s ease;
  }
  .m3d-root.is-dragging .m3d-canvas { cursor: grabbing; }
  .m3d-root.is-hover-spot .m3d-canvas { cursor: pointer; }

  /* Subtle ebony gallery vignette & muted dark-gold inner hairline */
  .m3d-vignette {
    position: absolute;
    inset: 0;
    pointer-events: none;
    box-shadow:
      0 0 0 1px rgba(186, 152, 92, .16) inset,
      0 0 72px rgba(4, 7, 9, .62) inset;
  }
  .m3d-vignette::before {
    content: '';
    position: absolute;
    inset: 8px;
    border: 1px solid rgba(176, 142, 82, .13);
    border-radius: 2px;
    pointer-events: none;
  }

  /* Top-left cartographic title plate */
  .m3d-head {
    position: absolute;
    top: 14px;
    left: 16px;
    z-index: 3;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 7px 13px 7px 9px;
    background: linear-gradient(165deg, rgba(20, 29, 31, .80), rgba(12, 19, 21, .68));
    border: 1px solid rgba(205, 168, 98, .32);
    border-radius: 3px;
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    box-shadow: 0 6px 20px rgba(0, 0, 0, .34);
    pointer-events: none;
  }
  .m3d-seal {
    width: 28px;
    height: 28px;
    border-radius: 3px;
    background: #b3352a;
    box-shadow: 0 0 0 1px rgba(252, 238, 214, .32) inset, 0 2px 8px rgba(179, 53, 42, .45);
    color: #fbf2e1;
    font-family: var(--brush, 'Ma Shan Zheng', 'STKaiti', serif);
    font-size: 16px;
    line-height: 28px;
    text-align: center;
    letter-spacing: .02em;
    flex: none;
  }
  .m3d-head-txt { display: flex; flex-direction: column; gap: 1px; }
  .m3d-head-title {
    font-family: var(--serif, 'Noto Serif SC', Georgia, serif);
    font-size: 13.5px;
    font-weight: 600;
    letter-spacing: .12em;
    color: #f4ebd8;
    text-shadow: 0 1px 3px rgba(0,0,0,.65);
  }
  .m3d-head-sub {
    font-family: var(--serif, 'Noto Serif SC', Georgia, serif);
    font-size: 10.5px;
    letter-spacing: .16em;
    color: rgba(226, 204, 158, .74);
  }

  /* Top-right live brass compass */
  .m3d-compass {
    position: absolute;
    top: 14px;
    right: 16px;
    z-index: 3;
    width: 46px;
    height: 46px;
    border-radius: 50%;
    background: radial-gradient(circle at 38% 34%, rgba(36, 46, 48, .88), rgba(14, 20, 22, .84));
    border: 1px solid rgba(208, 169, 95, .42);
    box-shadow: 0 4px 16px rgba(0, 0, 0, .4), 0 0 0 2px rgba(208, 169, 95, .10) inset;
    display: grid;
    place-items: center;
    pointer-events: none;
  }
  .m3d-compass svg { width: 38px; height: 38px; display: block; overflow: visible; }
  .m3d-compass-needle { transform-origin: 24px 24px; will-change: transform; }

  /* Bottom-left controls hint & view reset */
  .m3d-foot {
    position: absolute;
    left: 16px;
    bottom: 14px;
    z-index: 3;
    display: flex;
    align-items: center;
    gap: 8px;
    pointer-events: none;
  }
  .m3d-hint {
    padding: 5px 11px;
    border-radius: 20px;
    background: rgba(12, 19, 21, .66);
    border: 1px solid rgba(206, 174, 112, .22);
    backdrop-filter: blur(5px);
    -webkit-backdrop-filter: blur(5px);
    color: rgba(240, 232, 214, .78);
    font-family: var(--serif, 'Noto Serif SC', Georgia, serif);
    font-size: 11.5px;
    letter-spacing: .06em;
  }
  .m3d-reset {
    pointer-events: auto;
    padding: 5px 11px;
    border-radius: 20px;
    border: 1px solid rgba(212, 172, 98, .44);
    background: rgba(24, 34, 36, .82);
    color: #f3e4c3;
    font-family: var(--serif, 'Noto Serif SC', Georgia, serif);
    font-size: 11.5px;
    letter-spacing: .06em;
    opacity: 0;
    transform: translateY(4px);
    transition: opacity .22s ease, transform .22s ease, background .16s ease;
  }
  .m3d-reset.is-vis { opacity: 1; transform: translateY(0); }
  .m3d-reset:hover { background: rgba(46, 62, 64, .92); }

  /* Projected Xuan-paper & gilt landmark plaques */
  .m3d-pins {
    position: absolute;
    inset: 0;
    z-index: 2;
    pointer-events: none;
    overflow: hidden;
  }
  @keyframes m3dHaloPulse {
    0%, 100% { transform: scale(1); opacity: .68; }
    50% { transform: scale(1.42); opacity: .16; }
  }
  @keyframes m3dSelFloat {
    0%, 100% { transform: translateY(0px); }
    50% { transform: translateY(-3px); }
  }
  .m3d-pin {
    position: absolute;
    left: 0;
    top: 0;
    pointer-events: auto;
    padding: 0;
    border: 0;
    background: none;
    will-change: transform, opacity;
    transition: opacity .22s ease;
  }
  .m3d-pin-card {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px 5px 7px;
    border-radius: 10px;
    background: linear-gradient(175deg, rgba(255, 253, 248, .96), rgba(244, 238, 225, .94));
    border: 1px solid rgba(165, 126, 58, .52);
    box-shadow:
      0 1px 0 rgba(255, 255, 255, .85) inset,
      0 6px 18px rgba(14, 28, 42, .34);
    color: #162636;
    white-space: nowrap;
    transition: transform .2s cubic-bezier(.34, 1.56, .64, 1), box-shadow .2s ease, border-color .2s ease, background .2s ease;
  }
  /* Gilt corner hairline inside Xuan plaque */
  .m3d-pin-card::before {
    display: none;
  }
  /* Pointer stem down to 3D beacon */
  .m3d-pin-stem {
    position: absolute;
    left: 50%;
    bottom: -11px;
    width: 1.5px;
    height: 11px;
    transform: translateX(-50%);
    background: linear-gradient(180deg, rgba(214, 172, 92, .92), rgba(214, 172, 92, .15));
    pointer-events: none;
  }
  .m3d-pin-dot {
    position: absolute;
    left: 50%;
    bottom: -14px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    transform: translateX(-50%);
    background: #d8ad56;
    box-shadow: 0 0 8px rgba(230, 188, 98, .85);
    pointer-events: none;
  }

  .m3d-pin:hover .m3d-pin-card,
  .m3d-pin.is-hover .m3d-pin-card {
    transform: translateY(-2px) scale(1.04);
    border-color: #d4a24c;
    box-shadow:
      0 1px 0 rgba(255, 255, 255, .8) inset,
      0 0 16px rgba(218, 172, 86, .36),
      0 9px 22px rgba(0, 0, 0, .5);
  }

  /* Badge inside plaque: jade/gold breathing orb (open), vermilion seal (selected), or brass lock (locked) */
  .m3d-badge {
    position: relative;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    flex: none;
  }
  .m3d-pin.is-open .m3d-badge {
    background: radial-gradient(circle at 36% 35%, #6ad4b4, #1e6a56);
    box-shadow: 0 0 0 1px rgba(232, 196, 118, .88), 0 0 12px rgba(90, 210, 168, .62), 0 0 22px rgba(232, 180, 92, .28);
  }
  .m3d-pin.is-open .m3d-pin-dot {
    background: #f0c46a;
    box-shadow: 0 0 10px rgba(240, 196, 106, .95), 0 0 18px rgba(62, 180, 150, .45);
  }
  .m3d-pin.is-open .m3d-badge::after {
    content: '';
    position: absolute;
    inset: -3px;
    border-radius: 50%;
    border: 1.2px solid rgba(102, 206, 176, .75);
    animation: m3dHaloPulse 2.6s ease-in-out infinite;
    pointer-events: none;
  }
  .m3d-badge-core {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #f8e7bc;
  }

  /* Locked state: antique burnished brass padlock */
  .m3d-pin.is-locked .m3d-pin-card {
    background: linear-gradient(175deg, rgba(228, 220, 204, .86), rgba(208, 198, 178, .84));
    border-color: rgba(138, 112, 68, .52);
    color: #575246;
  }
  .m3d-pin.is-locked .m3d-badge {
    border-radius: 3px;
    background: linear-gradient(160deg, #c99d4e, #7f5c22);
    box-shadow: 0 0 0 1px rgba(255, 232, 182, .45) inset, 0 1px 4px rgba(0, 0, 0, .35);
    color: #fff3d4;
  }
  .m3d-pin.is-locked .m3d-pin-dot {
    background: #9e824c;
    box-shadow: none;
  }
  .m3d-lock-svg { width: 11px; height: 11px; display: block; }

  /* Selected state: vermilion cinnabar & gilt sovereign plaque */
  .m3d-pin.is-sel .m3d-pin-card {
    animation: m3dSelFloat 2.8s ease-in-out infinite;
    padding: 6px 12px 6px 8px;
    background: linear-gradient(175deg, #fcf6e8, #f1e1be);
    border-color: #c83d2e;
    box-shadow:
      0 1px 0 rgba(255, 255, 255, .9) inset,
      0 0 0 1.5px rgba(226, 178, 84, .62),
      0 0 22px rgba(208, 78, 52, .42),
      0 10px 26px rgba(0, 0, 0, .52);
    color: #191712;
  }
  .m3d-pin.is-sel .m3d-badge {
    border-radius: 3px;
    width: 20px;
    height: 20px;
    background: linear-gradient(155deg, #cc3f31, #98241a);
    box-shadow: 0 0 0 1px rgba(255, 236, 206, .5) inset, 0 0 10px rgba(204, 63, 49, .55);
    color: #fdf3e1;
    font-family: var(--brush, 'Ma Shan Zheng', serif);
    font-size: 13px;
  }
  .m3d-pin.is-sel .m3d-badge::after {
    inset: -4px;
    border-radius: 5px;
    border: 1.4px solid rgba(234, 178, 78, .88);
    animation: m3dHaloPulse 1.9s ease-in-out infinite;
  }
  .m3d-pin.is-sel .m3d-pin-stem {
    height: 14px;
    bottom: -14px;
    width: 2px;
    background: linear-gradient(180deg, #e8b85c, #c83d2e);
  }
  .m3d-pin.is-sel .m3d-pin-dot {
    bottom: -17px;
    width: 8px;
    height: 8px;
    background: #f4c668;
    box-shadow: 0 0 0 2px #b3352a, 0 0 12px rgba(244, 198, 104, .95);
  }

  .m3d-pin-txt { display: flex; flex-direction: column; align-items: flex-start; line-height: 1.12; }
  .m3d-pin-name {
    font-family: var(--serif, 'Noto Serif SC', Georgia, serif);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: .04em;
  }
  .m3d-pin.is-sel .m3d-pin-name { font-size: 14px; color: #16140f; }
  .m3d-pin-tag {
    display: none;
    font-family: var(--serif, 'Noto Serif SC', Georgia, serif);
    font-size: 10px;
    letter-spacing: .08em;
    color: #8c5a20;
    margin-top: 2px;
  }
  .m3d-pin.is-sel .m3d-pin-tag { display: block; }

  /* Flowing valley / sea-dawn mist veil during 0.82s first-person depart() walk-in */
  .m3d-veil {
    position: absolute;
    inset: 0;
    z-index: 5;
    pointer-events: none;
    opacity: 0;
    background:
      radial-gradient(circle at var(--m3d-fx, 50%) var(--m3d-fy, 50%),
        var(--m3d-v0, rgba(246, 239, 224, .94)) 0%,
        var(--m3d-v1, rgba(235, 228, 211, .96)) 45%,
        var(--m3d-v2, rgba(214, 214, 204, .99)) 100%);
    will-change: opacity;
  }

  @media (max-width: 760px) {
    .m3d-head { top: 8px; left: 8px; padding: 5px 9px 5px 7px; gap: 7px; }
    .m3d-head-title { font-size: 12px; }
    .m3d-head-sub { display: none; }
    .m3d-compass { top: 8px; right: 8px; width: 38px; height: 38px; }
    .m3d-compass svg { width: 31px; height: 31px; }
    .m3d-foot { left: 8px; bottom: 8px; }
    .m3d-hint { font-size: 10.5px; padding: 4px 8px; }
    .m3d-pin-card { padding: 4px 8px 4px 6px; gap: 5px; }
    .m3d-pin-name { font-size: 11.5px; }
    .m3d-pin.is-sel .m3d-pin-name { font-size: 12.5px; }
  }
  @media (pointer: coarse) {
    .m3d-pin { min-height: 40px; min-width: 44px; display: inline-flex; align-items: center; }
    .m3d-pin-card { min-height: 36px; }
    .m3d-reset { min-height: 40px; min-width: 44px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .m3d-pin.is-open .m3d-badge::after,
    .m3d-pin.is-sel .m3d-pin-card { animation: none !important; }
  }`;
  document.head.append(st);
}

/* ---------- procedural soft mountain mist texture ---------- */

function buildMistTexture() {
  const w = 256, h = 128;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const puffs = [
    [0.50, 0.54, 0.44, 0.36, 0.42],
    [0.31, 0.56, 0.30, 0.28, 0.34],
    [0.69, 0.52, 0.32, 0.30, 0.34],
    [0.20, 0.60, 0.20, 0.20, 0.22],
    [0.81, 0.58, 0.21, 0.20, 0.22],
    [0.46, 0.42, 0.26, 0.24, 0.28],
    [0.58, 0.62, 0.28, 0.22, 0.26]
  ];
  for (const [cx, cy, rx, ry, alpha] of puffs) {
    ctx.save();
    ctx.translate(cx * w, cy * h);
    ctx.scale(rx * w, ry * h);
    const g = ctx.createRadialGradient(0, -0.08, 0.04, 0, 0, 1.0);
    g.addColorStop(0.0, `rgba(255, 252, 244, ${alpha})`);
    g.addColorStop(0.45, `rgba(248, 245, 238, ${(alpha * 0.62).toFixed(3)})`);
    g.addColorStop(0.78, `rgba(236, 238, 236, ${(alpha * 0.20).toFixed(3)})`);
    g.addColorStop(1.0, 'rgba(236, 238, 236, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/* ---------- GLSL shaders: 5-tap low-relief + Song ink scroll × antique nautical chart ---------- */

const GLSL_HEIGHT_COMMON = /* glsl */`
float procHeightGL(float u, float vTop) {
  float g1 = 0.54 * exp(-(((u - 0.10) * (u - 0.10)) / 0.032 + ((vTop - 0.14) * (vTop - 0.14)) / 0.058));
  float g2 = 0.30 * exp(-(((u - 0.08) * (u - 0.08)) / 0.024 + ((vTop - 0.46) * (vTop - 0.46)) / 0.085));
  float plain = 0.37 * (1.0 - smoothstep(0.68, 0.85, u));
  float caldera = -0.15 * exp(-(((u - 0.102) * (u - 0.102)) + ((vTop - 0.089) * (vTop - 0.089))) / 0.0018);
  float basin = -0.11 * exp(-(((u - 0.375) * (u - 0.375)) / 0.0055 + ((vTop - 0.502) * (vTop - 0.502)) / 0.013));
  return clamp(0.03 + plain + g1 + g2 + caldera + basin, 0.0, 1.0);
}

/* 5-point isotropic neighborhood low-pass filter to eliminate spiky AI bump artifacts */
float sampleSmoothH(sampler2D hMap, vec2 uv, float ready) {
  float u = clamp(uv.x, 0.0, 1.0);
  float vTop = clamp(1.0 - uv.y, 0.0, 1.0);
  float ph = procHeightGL(u, vTop);
  if (ready <= 0.001) return ph;
  vec2 tx = vec2(0.0058, 0.0103);
  float c = texture2D(hMap, uv).r;
  float n = texture2D(hMap, clamp(uv + vec2(0.0, tx.y), 0.001, 0.999)).r;
  float s = texture2D(hMap, clamp(uv - vec2(0.0, tx.y), 0.001, 0.999)).r;
  float e = texture2D(hMap, clamp(uv + vec2(tx.x, 0.0), 0.001, 0.999)).r;
  float w = texture2D(hMap, clamp(uv - vec2(tx.x, 0.0), 0.001, 0.999)).r;
  float mh = c * 0.36 + (n + s + e + w) * 0.16;
  return mix(ph, mh, ready);
}

/* ~60% gentler low-relief elevation matching worldYFromHJS 1:1 */
float worldYFromH(float h, float u) {
  float seaSink = -0.09 * (1.0 - smoothstep(0.03, 0.24, h));
  float baseTable = (h - 0.24) * 0.24;
  float mountain = pow(max(0.0, h - 0.42) / 0.58, 1.18) * 0.58;
  float coastShelf = -0.025 * smoothstep(0.72, 0.88, u);
  return seaSink + baseTable + mountain + coastShelf;
}
`;

const TERRAIN_VERT = /* glsl */`
uniform sampler2D tHeight;
uniform float uHeightReady;
varying vec2 vUv;
varying vec3 vWorldPos;
varying float vRawH;

${GLSL_HEIGHT_COMMON}

void main() {
  vUv = uv;
  float h = sampleSmoothH(tHeight, uv, uHeightReady);
  vRawH = h;
  vec3 pos = position;
  pos.y += worldYFromH(h, uv.x);
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const TERRAIN_FRAG = /* glsl */`
uniform sampler2D tAlbedo;
uniform sampler2D tHeight;
uniform float uAlbedoReady;
uniform float uHeightReady;
uniform float uTime;
uniform vec3 uSunDir;
uniform vec2 uFocusXZ;
uniform float uFocusBoost;

varying vec2 vUv;
varying vec3 vWorldPos;
varying float vRawH;

${GLSL_HEIGHT_COMMON}

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  float u = vUv.x;
  float vTop = 1.0 - vUv.y;
  float h = vRawH;

  /* Analytic fallback structure before 2K albedo finishes decoding */
  vec3 fallbackAlb = mix(vec3(0.05, 0.14, 0.30), vec3(0.46, 0.48, 0.42), smoothstep(0.12, 0.30, h));
  fallbackAlb = mix(fallbackAlb, vec3(0.56, 0.56, 0.52), smoothstep(0.48, 0.78, h));
  vec3 rawAlb = uAlbedoReady > 0.001
    ? mix(fallbackAlb, texture2D(tAlbedo, vUv).rgb, uAlbedoReady)
    : fallbackAlb;

  /* Smooth low-relief normal from 5-tap filtered heightfield */
  vec2 eps = vec2(0.0032, 0.0057);
  float hL = worldYFromH(sampleSmoothH(tHeight, clamp(vUv - vec2(eps.x, 0.0), 0.001, 0.999), uHeightReady), max(0.0, u - eps.x));
  float hR = worldYFromH(sampleSmoothH(tHeight, clamp(vUv + vec2(eps.x, 0.0), 0.001, 0.999), uHeightReady), min(1.0, u + eps.x));
  float hD = worldYFromH(sampleSmoothH(tHeight, clamp(vUv - vec2(0.0, eps.y), 0.001, 0.999), uHeightReady), u);
  float hU = worldYFromH(sampleSmoothH(tHeight, clamp(vUv + vec2(0.0, eps.y), 0.001, 0.999), uHeightReady), u);
  float dx = (hR - hL) / (2.0 * eps.x * 16.0);
  float dz = (hD - hU) / (2.0 * eps.y * 9.0);
  vec3 N = normalize(vec3(-dx * 1.35, 1.0, -dz * 1.35));

  /* Extract de-noised water/land silhouette & architectural line structure from tAlbedo */
  float rawLum = dot(rawAlb, vec3(0.299, 0.587, 0.114));
  float structTone = smoothstep(0.10, 0.84, rawLum);
  float snow = smoothstep(0.64, 0.86, rawLum) * smoothstep(0.54, 0.72, h);
  float iceCaldera = exp(-(((u - 0.102) * (u - 0.102)) / 0.0022 + ((vTop - 0.089) * (vTop - 0.089)) / 0.0022))
                     * smoothstep(0.03, 0.13, rawAlb.b - rawAlb.r);

  float blueGreenDom = max(rawAlb.b - rawAlb.r, (rawAlb.g - rawAlb.r) * 0.68 + (rawAlb.b - rawAlb.r) * 0.58);
  float eastChart = smoothstep(0.685, 0.755, u);
  float seaWater = smoothstep(0.705, 0.765, u)
                   * (1.0 - smoothstep(0.22, 0.41, h) * (1.0 - smoothstep(0.04, 0.16, rawAlb.b - rawAlb.r)));
  float inlandWater = smoothstep(0.028, 0.108, blueGreenDom)
                      * (1.0 - smoothstep(0.38, 0.49, h))
                      * (1.0 - snow)
                      * (1.0 - eastChart * 0.92);
  float waterMask = clamp(max(seaWater, max(inlandWater, iceCaldera * 0.65)), 0.0, 1.0);

  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 sunDir = normalize(uSunDir);

  /* Channel-aligned silk flow: inland streams streak along the local slope (Poiseuille
     channel), eastern sea keeps a slower pelagic swell. Specular then reads as moving water. */
  if (waterMask > 0.01) {
    vec2 wp = vWorldPos.xz;
    vec2 slope2 = vec2(-dx, -dz);
    float slopeLen = length(slope2);
    vec2 flowDir = slopeLen > 0.002 ? slope2 / slopeLen : vec2(0.92, 0.18);
    flowDir = mix(flowDir, vec2(0.16, 0.98), eastChart);
    float flowSpd = mix(1.18, 0.26, eastChart);
    vec2 flowUv = wp * mix(5.6, 2.15, eastChart) - flowDir * uTime * flowSpd;
    float w1 = vnoise2(flowUv);
    float w2 = vnoise2(flowUv * 2.15 + vec2(1.7, -0.45));
    float w3 = vnoise2(wp * 3.05 + vec2(uTime * 0.22, -uTime * 0.16));
    float amp = mix(0.11, 0.09, eastChart);
    float streak = (w1 - 0.5) * 0.72 + (w2 - 0.5) * 0.28;
    vec3 wN = normalize(vec3(
      flowDir.x * streak * amp + (w3 - 0.5) * 0.045,
      1.0,
      flowDir.y * streak * amp - (w3 - 0.5) * 0.045
    ));
    N = normalize(mix(N, wN, waterMask * mix(0.90, 0.62, eastChart)));
  }

  float ndl = max(dot(N, sunDir), 0.0);
  float slope = clamp(length(vec2(dx, dz)) * 2.35, 0.0, 1.0);
  float paperGrain = vnoise2(vWorldPos.xz * 16.0) - 0.5;

  /* ============================================================================
     1. WESTERN & CENTRAL INLAND (u < 0.72): Song Dynasty Ink & Blue-Green Scroll
        - Warm Xuan rice paper (#efe6d2)
        - Pale-to-medium ink ridge cun-shading (#2a3538)
        - Restrained mineral malachite (#5c7b68) & azurite (#3c6862)
        - Flowing Xuan-white valley mist + silver-celadon ink streams & lakes
     ============================================================================ */
  vec3 cXuan     = vec3(0.465, 0.398, 0.285); /* aged Song silk scroll warm ivory-ochre */
  vec3 cXuanSilk = vec3(0.335, 0.282, 0.198); /* warm antique silk undertone */
  vec3 cShiLv    = vec3(0.072, 0.225, 0.148); /* rich Song mineral malachite (石绿) */
  vec3 cShiQing  = vec3(0.028, 0.148, 0.168); /* rich Song mineral azurite (石青) */
  vec3 cDanMo    = vec3(0.018, 0.030, 0.036); /* Song sumi-ink ridge cun-shade (淡墨) */

  /* Warm antique silk lowland & architectural courtyard relief */
  vec3 inlandCol = mix(cXuanSilk, cXuan, clamp(0.54 + (structTone - 0.48) * 0.56 + paperGrain * 0.07, 0.0, 1.0));

  /* Layered Song mineral blue-green washes on rolling hills & alpine peaks */
  float malachiteW = smoothstep(0.21, 0.44, h) * (0.58 + 0.34 * structTone);
  float azuriteW   = smoothstep(0.36, 0.64, h) * (0.62 + 0.30 * (1.0 - structTone));
  inlandCol = mix(inlandCol, cShiLv, clamp(malachiteW * 0.82, 0.0, 0.78));
  inlandCol = mix(inlandCol, cShiQing, clamp(azuriteW * 0.76, 0.0, 0.72));

  /* Unpainted silk snow-white留白 on high NW peaks */
  float summitSilk = smoothstep(0.66, 0.86, h) * (0.45 + 0.55 * structTone);
  inlandCol = mix(inlandCol, vec3(0.68, 0.65, 0.58), clamp(summitSilk * 0.72, 0.0, 0.74));

  /* Song Dynasty cun-ran (淡墨皴染) ridge & gorge brushwork instead of muddy black shadows */
  float cunTex = vnoise2(vWorldPos.xz * 9.2 + vec2(h * 7.5, 0.0));
  float shadeSide = clamp(1.0 - ndl * 0.86, 0.0, 1.0);
  float inkWash = smoothstep(0.06, 0.55, slope) * (0.32 + 0.56 * shadeSide) * (0.76 + 0.34 * cunTex);
  inlandCol = mix(inlandCol, cDanMo, clamp(inkWash * 0.74, 0.0, 0.68));
  inlandCol *= (0.88 + 0.22 * ndl);

  /* Clear silver-celadon ink sheen on inland streams, canyon pools, reservoir & ponds */
  float wDepthInland = smoothstep(0.024, 0.130, blueGreenDom) * (1.0 - structTone * 0.30);
  vec3 cCeladonShallow = vec3(0.16, 0.28, 0.27);
  vec3 cCeladonDeep    = vec3(0.038, 0.115, 0.135);
  vec3 inlandWaterCol  = mix(cCeladonShallow, cCeladonDeep, clamp(wDepthInland, 0.0, 1.0));
  inlandWaterCol *= (0.86 + 0.20 * ndl);
  inlandCol = mix(inlandCol, inlandWaterCol, clamp(inlandWater * 1.15, 0.0, 1.0));

  /* Crystalline pale-jade ice in the NW caldera tarn */
  if (iceCaldera > 0.01) {
    vec3 cCalderaIce = mix(vec3(0.46, 0.62, 0.64), vec3(0.84, 0.88, 0.86), structTone * 0.65);
    inlandCol = mix(inlandCol, cCalderaIce, clamp(iceCaldera * 0.88, 0.0, 0.88));
  }

  /* Soft Xuan-white cloud mist pooling & drifting in mountain valleys (宣纸留白云雾) */
  float mistDrift = vnoise2(vWorldPos.xz * 0.58 + vec2(-uTime * 0.026, uTime * 0.014)) * 0.62
                  + vnoise2(vWorldPos.xz * 1.28 - vec2(uTime * 0.038, 0.0)) * 0.38;
  float valleyBasin = (1.0 - smoothstep(0.58, 0.72, u))
                    * smoothstep(0.47, 0.22, h)
                    * (0.34 + 0.66 * smoothstep(0.56, 0.10, u))
                    * (1.0 - slope * 0.55)
                    * smoothstep(0.28, 0.76, mistDrift)
                    * (1.0 - inlandWater * 0.52);
  inlandCol = mix(inlandCol, vec3(0.895, 0.835, 0.705), clamp(valleyBasin * 0.60, 0.0, 0.55));

  /* Subtle mist wisps hugging mountain ridges (not just basins) */
  float ridgeCrest = smoothstep(0.36, 0.64, h) * smoothstep(0.07, 0.30, slope) * (1.0 - eastChart * 0.88);
  float ridgeWisp = vnoise2(vWorldPos.xz * 0.82 + vec2(-uTime * 0.045, uTime * 0.02));
  float ridgeMist = ridgeCrest * smoothstep(0.40, 0.78, ridgeWisp) * (0.30 + 0.42 * (1.0 - ndl));
  inlandCol = mix(inlandCol, vec3(0.91, 0.87, 0.77), clamp(ridgeMist * 0.46, 0.0, 0.36));

  /* ============================================================================
     2. EASTERN COAST & PELAGIC SEA (u >= 0.72): Antique Deep-Sea Nautical Chart
        - Ultramarine to deep-indigo sea (#0d263a -> #071624)
        - Hair-thin shimmering gilt bathymetric contours (鎏金等深线)
        - Compass rose & 16-wind rhumb lines (罗盘方位辐射细线)
        - Soft delicate reef surf foam (礁岸柔和细浪)
     ============================================================================ */
  /* Coastal basalt cliffs & headlands bridging Song ink-slate to chart parchment */
  vec3 cCliffDark = vec3(0.028, 0.042, 0.052);
  vec3 cCliffTop  = vec3(0.320, 0.295, 0.240);
  vec3 coastLand  = mix(cCliffDark, cCliffTop, clamp(smoothstep(0.20, 0.52, h) * 0.65 + structTone * 0.35, 0.0, 1.0));
  coastLand = mix(coastLand, cShiQing, smoothstep(0.32, 0.54, h) * 0.32);
  coastLand *= (0.80 + 0.30 * ndl);

  /* Deep nautical chart ultramarine (#0d263a) -> abyssal pelagic indigo (#071624) */
  vec3 cSeaReef  = vec3(0.0085, 0.0420, 0.0720);
  vec3 cSeaShelf = vec3(0.0022, 0.0195, 0.0465); /* #0d263a post-ACES/sRGB */
  vec3 cSeaAbyss = vec3(0.0007, 0.0062, 0.0175); /* #071624 post-ACES/sRGB */
  float pelagDepth = clamp(smoothstep(0.73, 0.95, u) * 0.72 + (1.0 - smoothstep(0.02, 0.22, h)) * 0.28, 0.0, 1.0);
  vec3 seaCol = mix(cSeaShelf, cSeaAbyss, pelagDepth);
  seaCol = mix(cSeaReef, seaCol, smoothstep(0.705, 0.795, u));
  /* Subtle antique chart depth mottling */
  float chartGrain = vnoise2(vWorldPos.xz * 2.4);
  seaCol *= (0.92 + 0.16 * chartGrain);

  /* Whisper-subtle antique bathymetric contours (克制淡金等深暗纹，绝不喧宾夺主) */
  float bathy = (1.0 - smoothstep(0.0, 0.25, h)) * 0.52
              + smoothstep(0.71, 0.99, u) * 0.68
              + vnoise2(vWorldPos.xz * 0.82) * 0.075;
  float bMin = bathy * 5.0;
  float fwMin = max(fwidth(bMin), 0.0025);
  float contourMin = 1.0 - smoothstep(0.0, 1.25, abs(fract(bMin - 0.5) - 0.5) / fwMin);

  float bMaj = bathy * 2.2;
  float fwMaj = max(fwidth(bMaj), 0.0012);
  float contourMaj = 1.0 - smoothstep(0.0, 1.40, abs(fract(bMaj - 0.5) - 0.5) / fwMaj);

  /* Subtle compass rose & 8-wind rhumb lines */
  vec2 chartOrigin = vec2((0.888 - 0.5) * 16.0, (0.485 - 0.5) * 9.0);
  vec2 relC = vWorldPos.xz - chartOrigin;
  float rChart = length(relC);
  float angC = atan(relC.y, relC.x);
  float fwR = max(fwidth(rChart), 0.004);

  float dRhumb8  = rChart * abs(sin(angC * 4.0)) * 0.250;
  float rhumb8  = 1.0 - smoothstep(0.0, fwR * 1.35, dRhumb8);

  float ring1 = 1.0 - smoothstep(0.0, fwR * 1.35, abs(rChart - 0.85));
  float compassMask = smoothstep(0.18, 0.38, rChart) * (1.0 - smoothstep(2.6, 4.8, rChart));
  float rhumbLine = (rhumb8 * 0.12 + ring1 * 0.16) * compassMask;

  float openSeaMask = smoothstep(0.35, 0.88, seaWater) * smoothstep(0.725, 0.785, u);
  float giltInk = clamp((contourMin * 0.06 + contourMaj * 0.13 + rhumbLine * 0.55) * openSeaMask, 0.0, 0.18);
  vec3 cGiltLine = vec3(0.34, 0.27, 0.16);
  seaCol = mix(seaCol, cGiltLine, giltInk);

  /* Soft delicate reef surf foam along the eastern rocky shore (礁岸柔和细浪) */
  float surfZone = smoothstep(0.705, 0.755, u) * (1.0 - smoothstep(0.84, 0.90, u))
                 * smoothstep(0.05, 0.15, h) * (1.0 - smoothstep(0.25, 0.38, h));
  if (surfZone > 0.004) {
    float nFoam = vnoise2(vWorldPos.xz * 4.4 + vec2(0.0, uTime * 0.18));
    float wavePhase = sin(h * 46.0 + uTime * 1.85 + nFoam * 3.0);
    float pulse = 0.58 + 0.42 * sin(uTime * 1.25 + vWorldPos.z * 0.85);
    float foam = surfZone * smoothstep(0.40, 0.94, wavePhase) * pulse * seaWater;
    seaCol = mix(seaCol, vec3(0.72, 0.76, 0.77), clamp(foam * 0.38, 0.0, 0.42));
  }

  vec3 eastCol = mix(coastLand, seaCol, seaWater);

  /* Seamless West-to-East scroll -> nautical chart fusion around u = 0.72 */
  vec3 col = mix(inlandCol, eastCol, eastChart);

  /* Crisp channel specular: tight anisotropic glints on inland streams, softer gilt on the sea */
  vec3 H = normalize(sunDir + V);
  if (waterMask > 0.01) {
    float fres = pow(1.0 - max(dot(N, V), 0.0), 4.2);
    float specTight = pow(max(dot(N, H), 0.0), mix(72.0, 130.0, eastChart));
    float specSoft  = pow(max(dot(N, H), 0.0), mix(16.0, 28.0, eastChart));
    vec3 glintTint = mix(vec3(0.94, 0.90, 0.78), vec3(0.68, 0.54, 0.28), eastChart);
    vec3 fresTint  = mix(vec3(0.70, 0.76, 0.72), vec3(0.04, 0.11, 0.20), eastChart);
    col += glintTint * (specTight * mix(0.62, 0.38, eastChart) + specSoft * 0.10) * waterMask;
    col = mix(col, fresTint, fres * mix(0.28, 0.20, eastChart) * waterMask);
  }

  /* Subtle warm lantern illumination around the currently selected fishing spot */
  float dFocus = length(vWorldPos.xz - uFocusXZ);
  float focusHalo = exp(-(dFocus * dFocus) / 1.35) * uFocusBoost;
  col += mix(vec3(0.11, 0.08, 0.03), vec3(0.09, 0.065, 0.025), eastChart) * focusHalo;

  /* Horizon atmospheric perspective: Xuan mist inland, deep indigo mist at sea */
  float distCam = length(cameraPosition - vWorldPos);
  float farMist = smoothstep(15.5, 30.0, distCam) * 0.24;
  vec3 horizonTint = mix(vec3(0.84, 0.79, 0.68), vec3(0.006, 0.020, 0.044), eastChart);
  col = mix(col, horizonTint, farMist);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* Geological cross-section skirt shader so low-relief scroll & eastern ocean meet the
   matte dark-ebony plinth cleanly with zero gaps from any low-angle vista. */
const SKIRT_VERT = /* glsl */`
uniform sampler2D tHeight;
uniform float uHeightReady;
attribute float aTop;
varying vec2 vUv;
varying float vTop;
varying float vRawH;
varying vec3 vNormalW;

${GLSL_HEIGHT_COMMON}

void main() {
  vUv = uv;
  vTop = aTop;
  float h = sampleSmoothH(tHeight, uv, uHeightReady);
  vRawH = h;
  vec3 pos = position;
  if (aTop > 0.5) {
    pos.y = worldYFromH(h, uv.x) + 0.003;
  } else {
    pos.y = -0.36;
  }
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const SKIRT_FRAG = /* glsl */`
varying vec2 vUv;
varying float vTop;
varying float vRawH;
varying vec3 vNormalW;

void main() {
  float shade = 0.68 + 0.32 * abs(dot(vNormalW, normalize(vec3(-0.55, 0.5, 0.65))));
  float strata = 0.93 + 0.07 * sin(vTop * 18.0 + vUv.x * 8.0);
  /* Duan-inkstone matte slate cross-section on West/Central scroll edges */
  vec3 inkStone = mix(vec3(0.018, 0.020, 0.022), vec3(0.048, 0.052, 0.050), vTop) * strata;
  /* Deep pelagic indigo water-table slice on the East nautical chart edge */
  float isSeaEdge = smoothstep(0.72, 0.84, vUv.x) * (1.0 - smoothstep(0.10, 0.28, vRawH));
  vec3 seaSlice = mix(vec3(0.0008, 0.006, 0.016), vec3(0.003, 0.022, 0.050), vTop);
  vec3 col = mix(inkStone, seaSlice, isSeaEdge) * shade;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/* Additive vertical light beacon shader for the 9 fishing spots */
const BEACON_VERT = /* glsl */`
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const BEACON_FRAG = /* glsl */`
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uAlpha;
uniform float uTime;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  float edgeSoft = pow(abs(dot(normalize(vN), normalize(vV))), 0.85);
  float vFade = smoothstep(0.0, 0.10, vUv.y) * pow(1.0 - vUv.y, 1.55);
  float shimmer = 0.82 + 0.18 * sin(vUv.y * 18.0 - uTime * 3.4);
  float pulse = 0.88 + 0.12 * sin(uTime * 2.55);
  float hearth = exp(-pow(vUv.y - 0.06, 2.0) * 22.0);
  vec3 warm = mix(uColorA, vec3(1.0, 0.78, 0.42), 0.28 + 0.22 * sin(uTime * 1.85));
  vec3 col = mix(warm, uColorB, vUv.y) * shimmer * pulse;
  col += vec3(1.0, 0.82, 0.48) * hearth * 0.55;
  gl_FragColor = vec4(col, vFade * edgeSoft * uAlpha * pulse);
}
`;

/* ---------- geometry builders ---------- */

function buildSkirtGeometry() {
  const cols = (SEG_X + SEG_Z) * 2;
  const vCount = (cols + 4) * 2;
  const positions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const aTop = new Float32Array(vCount);
  const indices = [];

  let vi = 0;
  const addEdge = (steps, sampleFn, nx, nz) => {
    const startVi = vi;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const [x, z, u, v] = sampleFn(t);
      for (let row = 0; row < 2; row++) {
        positions[vi * 3] = x;
        positions[vi * 3 + 1] = row === 0 ? 0 : -0.36;
        positions[vi * 3 + 2] = z;
        normals[vi * 3] = nx;
        normals[vi * 3 + 1] = 0;
        normals[vi * 3 + 2] = nz;
        uvs[vi * 2] = u;
        uvs[vi * 2 + 1] = v;
        aTop[vi] = row === 0 ? 1 : 0;
        vi++;
      }
    }
    for (let i = 0; i < steps; i++) {
      const a = startVi + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, c, b, d);
    }
  };

  const hw = BOARD_W * 0.5, hd = BOARD_D * 0.5;
  // South front (+Z, vTop = 1 -> uv.y = 0)
  addEdge(SEG_X, (t) => [-hw + t * BOARD_W, hd, t, 0], 0, 1);
  // East right (+X, u = 1)
  addEdge(SEG_Z, (t) => [hw, hd - t * BOARD_D, 1, t], 1, 0);
  // North back (-Z, vTop = 0 -> uv.y = 1)
  addEdge(SEG_X, (t) => [hw - t * BOARD_W, -hd, 1 - t, 1], 0, -1);
  // West left (-X, u = 0)
  addEdge(SEG_Z, (t) => [-hw, -hd + t * BOARD_D, 0, 1 - t], -1, 0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aTop', new THREE.BufferAttribute(aTop, 1));
  geo.setIndex(indices);
  return geo;
}

/* Build the understated matte dark-ebony & muted dark-gold scroll plinth
   (recessed cleanly below the low-relief horizon so all focus stays on the scroll) */
function buildSandboxFrame(woodBurlTex, woodBaseTex, brassTex) {
  const group = new THREE.Group();

  const ebonyMat = new THREE.MeshStandardMaterial({
    color: 0x171a1c,
    map: woodBurlTex,
    roughness: 0.78,
    metalness: 0.04
  });
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x0f1214,
    map: woodBaseTex,
    roughness: 0.86,
    metalness: 0.03
  });
  const darkGoldMat = new THREE.MeshStandardMaterial({
    color: 0x9c7b42,
    map: brassTex,
    roughness: 0.44,
    metalness: 0.74
  });

  const rimW = 0.40;
  const rimH = 0.24;
  const rimY = -0.25; // top sits at -0.13, flush beneath the scroll & ocean skirt
  const hw = BOARD_W * 0.5;
  const hd = BOARD_D * 0.5;

  // 4 matte dark-ebony perimeter rails
  const nsGeo = new THREE.BoxGeometry(BOARD_W + rimW * 2, rimH, rimW);
  const ewGeo = new THREE.BoxGeometry(rimW, rimH, BOARD_D);

  const northRail = new THREE.Mesh(nsGeo, ebonyMat);
  northRail.position.set(0, rimY, -(hd + rimW * 0.5));
  const southRail = new THREE.Mesh(nsGeo, ebonyMat);
  southRail.position.set(0, rimY, hd + rimW * 0.5);
  const westRail = new THREE.Mesh(ewGeo, ebonyMat);
  westRail.position.set(-(hw + rimW * 0.5), rimY, 0);
  const eastRail = new THREE.Mesh(ewGeo, ebonyMat);
  eastRail.position.set(hw + rimW * 0.5, rimY, 0);
  group.add(northRail, southRail, westRail, eastRail);

  // Stepped deep ink-ebony base plinth
  const baseSlab = new THREE.Mesh(
    new THREE.BoxGeometry(BOARD_W + rimW * 2 + 0.30, 0.18, BOARD_D + rimW * 2 + 0.30),
    plinthMat
  );
  baseSlab.position.set(0, -0.44, 0);
  group.add(baseSlab);

  // Delicate muted dark-gold hairline inlay framing the 16 x 9 scroll plinth
  const trimT = 0.028, trimH = 0.022, trimY = -0.126;
  const trimNS = new THREE.BoxGeometry(BOARD_W + trimT * 2, trimH, trimT);
  const trimEW = new THREE.BoxGeometry(trimT, trimH, BOARD_D);
  const tN = new THREE.Mesh(trimNS, darkGoldMat); tN.position.set(0, trimY, -(hd + trimT * 0.5));
  const tS = new THREE.Mesh(trimNS, darkGoldMat); tS.position.set(0, trimY, hd + trimT * 0.5);
  const tW = new THREE.Mesh(trimEW, darkGoldMat); tW.position.set(-(hw + trimT * 0.5), trimY, 0);
  const tE = new THREE.Mesh(trimEW, darkGoldMat); tE.position.set(hw + trimT * 0.5, trimY, 0);
  group.add(tN, tS, tW, tE);

  // Low-profile dark-gold corner inlays
  const armLen = 0.88, armThick = 0.32, armCapH = 0.024;
  const armXGeo = new THREE.BoxGeometry(armLen, armCapH, armThick);
  const armZGeo = new THREE.BoxGeometry(armThick, armCapH, armLen);
  const cornerPostGeo = new THREE.BoxGeometry(0.08, rimH + 0.02, 0.08);

  const corners = [
    [-1, -1], [1, -1], [-1, 1], [1, 1]
  ];
  for (const [sx, sz] of corners) {
    const cx = sx * (hw + rimW);
    const cz = sz * (hd + rimW);

    const ax = new THREE.Mesh(armXGeo, darkGoldMat);
    ax.position.set(cx - sx * (armLen * 0.5 - 0.02), -0.125, cz - sz * (armThick * 0.5 - 0.02));

    const az = new THREE.Mesh(armZGeo, darkGoldMat);
    az.position.set(cx - sx * (armThick * 0.5 - 0.02), -0.125, cz - sz * (armLen * 0.5 - 0.02));

    const post = new THREE.Mesh(cornerPostGeo, darkGoldMat);
    post.position.set(cx, rimY, cz);

    group.add(ax, az, post);
  }

  // Subtle dark-gold seal bar centered on the South ebony rail
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.11, 0.035), darkGoldMat);
  plate.position.set(0, -0.25, hd + rimW + 0.012);
  group.add(plate);

  return group;
}

/* Build the miniature white offshore sportfishing boat at Harbor */
function buildHarborBoat() {
  const root = new THREE.Group();
  const hullWhite = new THREE.MeshStandardMaterial({ color: 0xf6f5ef, roughness: 0.28, metalness: 0.08 });
  const stripeRed = new THREE.MeshStandardMaterial({ color: 0xb3352a, roughness: 0.42, metalness: 0.08 });
  const deckTeak = new THREE.MeshStandardMaterial({ color: 0xa67244, roughness: 0.62, metalness: 0.04 });
  const glassDark = new THREE.MeshStandardMaterial({ color: 0x182b38, roughness: 0.12, metalness: 0.65 });
  const mastBrass = new THREE.MeshStandardMaterial({ color: 0xd8b164, roughness: 0.3, metalness: 0.8 });

  // Tapered cruiser hull
  const hullGeo = new THREE.CylinderGeometry(0.11, 0.075, 0.52, 10);
  hullGeo.rotateZ(Math.PI * 0.5);
  hullGeo.scale(1.0, 0.52, 0.68);
  const hull = new THREE.Mesh(hullGeo, hullWhite);
  hull.position.y = 0.035;

  // Bow flare cone
  const bowGeo = new THREE.ConeGeometry(0.082, 0.22, 8);
  bowGeo.rotateZ(-Math.PI * 0.5);
  bowGeo.scale(1.0, 0.58, 0.85);
  const bow = new THREE.Mesh(bowGeo, hullWhite);
  bow.position.set(0.30, 0.048, 0);

  // Waterline vermilion stripe
  const wl = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.022, 0.145), stripeRed);
  wl.position.set(0.02, 0.014, 0);

  // Teak aft cockpit deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.018, 0.125), deckTeak);
  deck.position.set(-0.02, 0.068, 0);

  // Cabin + bridge windshield
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.095, 0.105), hullWhite);
  cabin.position.set(0.05, 0.115, 0);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.11), glassDark);
  glass.position.set(0.125, 0.126, 0);

  // Tuna tower mast & twin outrigger rods
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.22, 6), mastBrass);
  mast.position.set(0.04, 0.22, 0);

  const rodGeo = new THREE.CylinderGeometry(0.004, 0.006, 0.24, 5);
  const rodL = new THREE.Mesh(rodGeo, mastBrass);
  rodL.position.set(-0.06, 0.17, 0.07);
  rodL.rotation.set(0.48, 0, 0.55);
  const rodR = new THREE.Mesh(rodGeo, mastBrass);
  rodR.position.set(-0.06, 0.17, -0.07);
  rodR.rotation.set(-0.48, 0, 0.55);

  // Subtle white sea-wake ring beneath hull
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xdff4ff,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const wake = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.25, 24), wakeMat);
  wake.rotation.x = -Math.PI * 0.5;
  wake.scale.set(1.55, 0.72, 1);
  wake.position.set(-0.03, 0.008, 0);

  const ship = new THREE.Group();
  ship.add(hull, bow, wl, deck, cabin, glass, mast, rodL, rodR);
  root.add(ship, wake);
  root.rotation.y = -0.42; // angled gracefully toward the open horizon
  root.scale.setScalar(1.22);
  return { root, ship, wake, wakeMat };
}

/* ---------- main factory ---------- */

export function createMap3D({
  SPOTS = [],
  spotOpen = () => true,
  lang = 'zh',
  initialId = 'reservoir',
  getFpsCap = () => QUALITY.medium.fpsCap,
  onPick = () => {}
} = {}) {
  ensureMap3DStyles();

  const isZh = lang !== 'en';
  const reduceMotion = typeof window !== 'undefined'
    && window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- DOM tree ---------- */
  const el = document.createElement('div');
  el.className = 'm3d-root';
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', isZh ? '青溪山海 3D 沙盘地图' : 'Qingxi 3D Sand-Table Map');

  const canvas = document.createElement('canvas');
  canvas.className = 'm3d-canvas';

  const vignette = document.createElement('div');
  vignette.className = 'm3d-vignette';

  const head = document.createElement('div');
  head.className = 'm3d-head';
  head.innerHTML = `
    <div class="m3d-seal" aria-hidden="true">山</div>
    <div class="m3d-head-txt">
      <div class="m3d-head-title">${isZh ? '青溪山海 · 千里长卷' : 'QINGXI SCROLL & NAUTICAL CHART'}</div>
      <div class="m3d-head-sub">${isZh ? '水墨青绿 · 远洋海图' : 'SONG INK RELIEF · PELAGIC SOUNDINGS'}</div>
    </div>`;

  const compass = document.createElement('div');
  compass.className = 'm3d-compass';
  compass.setAttribute('aria-hidden', 'true');
  compass.innerHTML = `
    <svg viewBox="0 0 48 48">
      <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(218,178,102,.38)" stroke-width="1"/>
      <path d="M24 5v4M24 39v4M5 24h4M39 24h4" stroke="rgba(218,178,102,.55)" stroke-width="1.1"/>
      <g class="m3d-compass-needle">
        <polygon points="24,8 27.2,24 24,21.5 20.8,24" fill="#d34737"/>
        <polygon points="24,40 27.2,24 24,26.5 20.8,24" fill="#e5c888"/>
        <circle cx="24" cy="24" r="2.3" fill="#f9ecd0" stroke="#785620" stroke-width="1"/>
        <text x="24" y="6.8" text-anchor="middle" font-size="5.5" font-weight="700" fill="#f5dfb2" font-family="Georgia, serif">${isZh ? '北' : 'N'}</text>
      </g>
    </svg>`;
  const compassNeedle = compass.querySelector('.m3d-compass-needle');

  const pinsLayer = document.createElement('div');
  pinsLayer.className = 'm3d-pins';

  const foot = document.createElement('div');
  foot.className = 'm3d-foot';
  const hintEl = document.createElement('div');
  hintEl.className = 'm3d-hint';
  hintEl.textContent = isZh
    ? '拖拽环视 · 滚轮缩放 · 点击地标选钓位'
    : 'Drag to orbit · Scroll to zoom · Click landmark';
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'm3d-reset';
  resetBtn.textContent = isZh ? '复位视角' : 'Reset View';
  foot.append(hintEl, resetBtn);

  const veil = document.createElement('div');
  veil.className = 'm3d-veil';

  el.append(canvas, vignette, pinsLayer, head, compass, foot, veil);

  /* ---------- Dedicated WebGLRenderer & resource registry ---------- */
  const ownedTextures = new Set();
  let disposed = false;
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: false,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setClearColor(0x0b1013, 1);
  } catch (_) {
    renderer = null;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 16 / 10, 0.12, 80);

  // Poised museum gallery lighting for the matte ebony plinth, muted-gold inlay, markers & boat
  const hemiLight = new THREE.HemisphereLight(0xf6ecda, 0x1e282c, 1.28);
  scene.add(hemiLight);
  const sunLight = new THREE.DirectionalLight(0xffe7bd, 2.05);
  sunLight.position.set(-7.8, 10.2, 7.6);
  scene.add(sunLight);
  const rimLight = new THREE.DirectionalLight(0x8ec4d8, 0.62);
  rimLight.position.set(8.5, 5.5, -7.0);
  scene.add(rimLight);

  /* ---------- Isolated texture loader (100% disposed with sand table) ---------- */
  const texLoader = new THREE.TextureLoader();
  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4) : 4;

  const trackTex = (t) => {
    if (t) ownedTextures.add(t);
    return t;
  };

  function loadDedicatedTex(url, { srgb = true, repeat = null, onDone = null } = {}) {
    const tex = trackTex(texLoader.load(url, (loaded) => {
      if (disposed) {
        try { loaded.dispose(); } catch (_) { /* already gone */ }
        ownedTextures.delete(loaded);
        return;
      }
      loaded.needsUpdate = true;
      if (onDone) onDone(loaded);
    }));
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = maxAniso;
    if (repeat) {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeat[0], repeat[1]);
    } else {
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    }
    return tex;
  }

  /* CPU heightmap sampler (256 x 128 Float32Array extracted & pre-smoothed when heightmap arrives)
     so 3D spot anchors, ripples, beacons, boat & first-person eye-level track true terrain height. */
  const H_GW = 256, H_GH = 128;
  let cpuHeightGrid = null;
  let albedoFadeTarget = 0;
  let heightFadeTarget = 0;
  let albedoFade = 0;
  let heightFade = 0;

  const albedoTex = loadDedicatedTex(TEX_ALBEDO, {
    srgb: true,
    onDone: () => { albedoFadeTarget = 1; }
  });
  const heightTex = loadDedicatedTex(TEX_HEIGHT, {
    srgb: false,
    onDone: (tex) => {
      heightFadeTarget = 1;
      try {
        const img = tex.image;
        if (img && img.width) {
          const cv = document.createElement('canvas');
          cv.width = H_GW; cv.height = H_GH;
          const g = cv.getContext('2d', { willReadFrequently: true });
          g.imageSmoothingEnabled = true;
          g.drawImage(img, 0, 0, H_GW, H_GH);
          const data = g.getImageData(0, 0, H_GW, H_GH).data;
          const raw = new Float32Array(H_GW * H_GH);
          for (let i = 0; i < H_GW * H_GH; i++) raw[i] = data[i * 4] / 255;
          // 5-point neighborhood low-pass filter on decoded height grid to suppress sharp noise
          const grid = new Float32Array(H_GW * H_GH);
          for (let y = 0; y < H_GH; y++) {
            const yn = Math.max(0, y - 1) * H_GW;
            const yc = y * H_GW;
            const ys = Math.min(H_GH - 1, y + 1) * H_GW;
            for (let x = 0; x < H_GW; x++) {
              const xw = Math.max(0, x - 1);
              const xe = Math.min(H_GW - 1, x + 1);
              grid[yc + x] = raw[yc + x] * 0.44 + (raw[yn + x] + raw[ys + x] + raw[yc + xw] + raw[yc + xe]) * 0.14;
            }
          }
          cpuHeightGrid = grid;
          cv.width = cv.height = 1;
        }
      } catch (_) { /* fallback stays active */ }
    }
  });
  const woodBurlTex = loadDedicatedTex(TEX_WOOD_BURL, { srgb: true, repeat: [3, 1] });
  const woodBaseTex = loadDedicatedTex(TEX_WOOD_BASE, { srgb: true, repeat: [2, 2] });
  const brassTex = loadDedicatedTex(TEX_BRASS, { srgb: true, repeat: [2, 2] });
  const mistTex = trackTex(buildMistTexture());

  function sampleHeightCPU(u, vTop) {
    const cu = mClamp(u, 0, 1);
    const cv = mClamp(vTop, 0, 1);
    const ph = procHeightJS(cu, cv);
    if (!cpuHeightGrid || heightFade <= 0.001) return ph;

    const fx = cu * (H_GW - 1);
    const fy = cv * (H_GH - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const x1 = Math.min(H_GW - 1, x0 + 1), y1 = Math.min(H_GH - 1, y0 + 1);
    const tx = fx - x0, ty = fy - y0;
    const h00 = cpuHeightGrid[y0 * H_GW + x0];
    const h10 = cpuHeightGrid[y0 * H_GW + x1];
    const h01 = cpuHeightGrid[y1 * H_GW + x0];
    const h11 = cpuHeightGrid[y1 * H_GW + x1];
    const mh = mLerp(mLerp(h00, h10, tx), mLerp(h01, h11, tx), ty);
    return mLerp(ph, mh, heightFade);
  }

  function sampleWorldYCPU(u, vTop) {
    // 5-tap isotropic neighborhood filter matching vertex shader sampleSmoothH 1:1
    const du = 0.0058, dv = 0.0103;
    const c = sampleHeightCPU(u, vTop);
    const n = sampleHeightCPU(u, vTop - dv);
    const s = sampleHeightCPU(u, vTop + dv);
    const e = sampleHeightCPU(u + du, vTop);
    const w = sampleHeightCPU(u - du, vTop);
    return worldYFromHJS(c * 0.36 + (n + s + e + w) * 0.16, u);
  }

  /* ---------- 16 x 9 Low-Relief Mesh (192 x 108 subdivisions) + Skirt + Ebony Plinth ---------- */
  const dioramaGroup = new THREE.Group();
  scene.add(dioramaGroup);

  const terrainUniforms = {
    tAlbedo: { value: albedoTex },
    tHeight: { value: heightTex },
    uAlbedoReady: { value: 0 },
    uHeightReady: { value: 0 },
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.52, 0.68, 0.51).normalize() },
    uFocusXZ: { value: new THREE.Vector2(-2.0, 0.02) },
    uFocusBoost: { value: 1.0 }
  };

  const terrainGeo = new THREE.PlaneGeometry(BOARD_W, BOARD_D, SEG_X, SEG_Z);
  terrainGeo.rotateX(-Math.PI * 0.5);
  const terrainMat = new THREE.ShaderMaterial({
    uniforms: terrainUniforms,
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG,
    extensions: { derivatives: true }
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  dioramaGroup.add(terrainMesh);

  const skirtGeo = buildSkirtGeometry();
  const skirtMat = new THREE.ShaderMaterial({
    uniforms: {
      tHeight: terrainUniforms.tHeight,
      uHeightReady: terrainUniforms.uHeightReady
    },
    vertexShader: SKIRT_VERT,
    fragmentShader: SKIRT_FRAG,
    side: THREE.DoubleSide
  });
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  dioramaGroup.add(skirtMesh);

  const frameGroup = buildSandboxFrame(woodBurlTex, woodBaseTex, brassTex);
  dioramaGroup.add(frameGroup);

  /* Matte ink-black gallery floor beneath the ebony plinth */
  const tableFloorMat = new THREE.MeshStandardMaterial({
    color: 0x080c0e,
    roughness: 0.94,
    metalness: 0.03
  });
  const tableFloor = new THREE.Mesh(new THREE.PlaneGeometry(42, 30), tableFloorMat);
  tableFloor.rotation.x = -Math.PI * 0.5;
  tableFloor.position.y = -0.54;
  scene.add(tableFloor);

  /* ---------- Drifting Valley Mist Ribbons (hugging low-relief gorges & basins) ---------- */
  const mistClouds = [];
  const mistConfigs = [
    { x: -6.0, y: 0.52, z: -3.1, sx: 3.8, sy: 0.78, spd: 0.12, op: 0.36, ph: 0.2 },
    { x: -4.1, y: 0.42, z: -1.5, sx: 3.5, sy: 0.72, spd: 0.15, op: 0.32, ph: 1.5 },
    { x: -2.3, y: 0.32, z: -0.2, sx: 4.0, sy: 0.80, spd: 0.13, op: 0.29, ph: 2.8 },
    { x: -5.3, y: 0.46, z:  0.9, sx: 3.2, sy: 0.68, spd: 0.10, op: 0.26, ph: 4.1 },
    { x:  0.6, y: 0.28, z: -2.1, sx: 3.5, sy: 0.66, spd: 0.16, op: 0.22, ph: 5.0 },
    { x:  2.6, y: 0.26, z: -0.9, sx: 3.1, sy: 0.62, spd: 0.14, op: 0.20, ph: 3.4 },
    { x: -1.3, y: 0.36, z: -2.8, sx: 3.6, sy: 0.74, spd: 0.11, op: 0.28, ph: 0.9 },
    { x: -3.2, y: 0.28, z:  1.6, sx: 3.3, sy: 0.64, spd: 0.14, op: 0.22, ph: 2.1 },
    { x: -6.8, y: 0.78, z: -3.6, sx: 2.8, sy: 0.42, spd: 0.07, op: 0.22, ph: 1.1 },
    { x: -5.6, y: 0.70, z: -2.2, sx: 2.4, sy: 0.38, spd: 0.08, op: 0.18, ph: 3.3 },
    { x: -7.2, y: 0.62, z: -0.4, sx: 2.6, sy: 0.36, spd: 0.06, op: 0.16, ph: 4.8 },
    { x: -4.8, y: 0.58, z: -3.8, sx: 2.2, sy: 0.34, spd: 0.09, op: 0.15, ph: 2.4 }
  ];
  const mistPlaneGeo = new THREE.PlaneGeometry(1, 1);
  for (const cfg of mistConfigs) {
    const mat = new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: cfg.op,
      depthWrite: false,
      blending: THREE.NormalBlending
    });
    const mesh = new THREE.Mesh(mistPlaneGeo, mat);
    mesh.position.set(cfg.x, cfg.y, cfg.z);
    mesh.scale.set(cfg.sx, cfg.sy, 1);
    mesh.renderOrder = 4;
    dioramaGroup.add(mesh);
    mistClouds.push({ mesh, mat, ...cfg });
  }

  /* Dedicated foreground mist curtain traversed during first-person depart(id) walk-in */
  const departMistMat = new THREE.MeshBasicMaterial({
    map: mistTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.NormalBlending
  });
  const departMistMesh = new THREE.Mesh(mistPlaneGeo, departMistMat);
  departMistMesh.scale.set(2.8, 1.15, 1);
  departMistMesh.renderOrder = 5;
  departMistMesh.visible = false;
  dioramaGroup.add(departMistMesh);

  /* ---------- Miniature Bobbing Boat at Harbor ---------- */
  const harborGeo = SPOT_GEO.harbor;
  const harborBoat = buildHarborBoat();
  const boatU = harborGeo.u - 0.022;
  const boatV = harborGeo.v - 0.045;
  const boatWX = (boatU - 0.5) * BOARD_W;
  const boatWZ = (boatV - 0.5) * BOARD_D;
  harborBoat.root.position.set(boatWX, -0.14, boatWZ);
  dioramaGroup.add(harborBoat.root);

  /* ---------- 9 Fishing Spot 3D Beacons & Projected DOM Plaques ---------- */
  const lockSvgMarkup = `
    <svg class="m3d-lock-svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3.5" y="7.2" width="9" height="6.8" rx="1.4" fill="rgba(40,26,8,.28)"/>
      <path d="M5.4 7.2V5.1a2.6 2.6 0 0 1 5.2 0v2.1"/>
      <circle cx="8" cy="10.6" r=".9" fill="currentColor" stroke="none"/>
    </svg>`;

  const baseDiscGeo = new THREE.CylinderGeometry(0.16, 0.20, 0.038, 24);
  const coreOrbGeo = new THREE.OctahedronGeometry(0.075, 0);
  const rippleGeo = new THREE.RingGeometry(0.18, 0.245, 32);
  rippleGeo.rotateX(-Math.PI * 0.5);
  const pillarGeo = new THREE.CylinderGeometry(0.045, 0.125, 1.05, 20, 1, true);
  pillarGeo.translate(0, 0.525, 0);
  const glowDiscGeo = new THREE.CircleGeometry(0.46, 20);
  glowDiscGeo.rotateX(-Math.PI * 0.5);
  const hitGeo = new THREE.CylinderGeometry(0.46, 0.52, 1.35, 12);
  hitGeo.translate(0, 0.50, 0);
  const hitInvisibleMat = new THREE.MeshBasicMaterial({ visible: false });

  const hitMeshes = [];
  const spotRecords = new Map();

  // Also allow clicking the boat to select harbor
  const boatHit = new THREE.Mesh(hitGeo, hitInvisibleMat);
  boatHit.position.set(boatWX, -0.14, boatWZ);
  boatHit.userData.spotId = 'harbor';
  dioramaGroup.add(boatHit);
  hitMeshes.push(boatHit);

  for (const sp of SPOTS) {
    const geoInfo = SPOT_GEO[sp.id] || {
      u: mClamp((sp.map ? sp.map[0] : 50) / 100, 0.06, 0.94),
      v: mClamp((sp.map ? sp.map[1] : 50) / 100, 0.08, 0.92),
      elevHint: 0.34,
      tagZh: '垂钓水域',
      tagEn: 'Angling Swim',
      camYaw: -0.10,
      camPitch: 0.46,
      camDist: 14.6
    };
    const wx = (geoInfo.u - 0.5) * BOARD_W;
    const wz = (geoInfo.v - 0.5) * BOARD_D;
    const wy = sampleWorldYCPU(geoInfo.u, geoInfo.v);

    const anchor = new THREE.Group();
    anchor.position.set(wx, wy, wz);
    dioramaGroup.add(anchor);

    const discMat = new THREE.MeshStandardMaterial({
      color: 0xd4a44c,
      roughness: 0.3,
      metalness: 0.78,
      emissive: new THREE.Color(0x281808),
      emissiveIntensity: 0.35
    });
    const disc = new THREE.Mesh(baseDiscGeo, discMat);
    disc.position.y = 0.025;
    anchor.add(disc);

    const finialMat = new THREE.MeshStandardMaterial({
      color: 0xfbe2a2,
      roughness: 0.2,
      metalness: 0.4,
      emissive: new THREE.Color(0xc84532),
      emissiveIntensity: 0.6
    });
    const finial = new THREE.Mesh(coreOrbGeo, finialMat);
    finial.position.y = 0.24;
    anchor.add(finial);

    const ripMat1 = new THREE.MeshBasicMaterial({
      color: 0x62d6b4,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const ripMat2 = new THREE.MeshBasicMaterial({
      color: 0xf4c466,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const rip1 = new THREE.Mesh(rippleGeo, ripMat1);
    const rip2 = new THREE.Mesh(rippleGeo, ripMat2);
    rip1.position.y = 0.032;
    rip2.position.y = 0.036;
    rip1.renderOrder = 2;
    rip2.renderOrder = 2;
    anchor.add(rip1, rip2);

    const beaconMat = new THREE.ShaderMaterial({
      uniforms: {
        uColorA: { value: new THREE.Color(0xd8432e) },
        uColorB: { value: new THREE.Color(0xf8cf78) },
        uAlpha: { value: 0.18 },
        uTime: { value: 0 }
      },
      vertexShader: BEACON_VERT,
      fragmentShader: BEACON_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    });
    const pillar = new THREE.Mesh(pillarGeo, beaconMat);
    pillar.position.y = 0.02;
    pillar.renderOrder = 3;
    anchor.add(pillar);

    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xf2c46a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const glow = new THREE.Mesh(glowDiscGeo, glowMat);
    glow.position.y = 0.016;
    glow.renderOrder = 1;
    glow.frustumCulled = false;
    anchor.add(glow);

    const hit = new THREE.Mesh(hitGeo, hitInvisibleMat);
    hit.userData.spotId = sp.id;
    anchor.add(hit);
    hitMeshes.push(hit);

    // Build projected Xuan-paper DOM plaque
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'm3d-pin';
    btn.dataset.spot = sp.id;

    const card = document.createElement('div');
    card.className = 'm3d-pin-card';

    const badge = document.createElement('span');
    badge.className = 'm3d-badge';

    const txtWrap = document.createElement('span');
    txtWrap.className = 'm3d-pin-txt';
    const nameEl = document.createElement('span');
    nameEl.className = 'm3d-pin-name';
    nameEl.textContent = isZh ? sp.zh : sp.en;
    const tagEl = document.createElement('span');
    tagEl.className = 'm3d-pin-tag';
    tagEl.textContent = isZh ? geoInfo.tagZh : geoInfo.tagEn;
    txtWrap.append(nameEl, tagEl);

    const stem = document.createElement('i');
    stem.className = 'm3d-pin-stem';
    const dot = document.createElement('i');
    dot.className = 'm3d-pin-dot';

    card.append(badge, txtWrap, stem, dot);
    btn.append(card);
    pinsLayer.append(btn);

    const rec = {
      id: sp.id,
      sp,
      geoInfo,
      wx,
      wy,
      wz,
      open: false,
      anchor,
      disc,
      discMat,
      finial,
      finialMat,
      rip1,
      rip2,
      ripMat1,
      ripMat2,
      pillar,
      beaconMat,
      glow,
      glowMat,
      pillarScale: 0.25,
      departPing: 0,
      btn,
      badge,
      sx: 0,
      sy: 0,
      ndcZ: 0
    };

    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (departing || disposed) return;
      triggerPick(sp.id);
    });
    btn.addEventListener('pointerenter', () => {
      hoveredId = sp.id;
      btn.classList.add('is-hover');
    });
    btn.addEventListener('pointerleave', () => {
      if (hoveredId === sp.id) hoveredId = null;
      btn.classList.remove('is-hover');
    });

    spotRecords.set(sp.id, rec);
  }

  /* ---------- Camera state & spring-damped controls ---------- */
  let selectedId = spotRecords.has(initialId)
    ? initialId
    : (SPOTS[0] ? SPOTS[0].id : 'reservoir');
  let hoveredId = null;
  let departing = false;
  let everMounted = false;

  let viewW = 960;
  let viewH = 620;
  let aspectScale = 1.0;

  const camCtrl = {
    // Current smoothed low-angle scroll vista state
    fx: 0, fy: 0.08, fz: 0.10,
    yaw: -0.10,
    pitch: 0.48,
    dist: 15.2,
    // Target from selected spot (camPitch ~ 0.43..0.49 rad)
    tfx: 0, tfy: 0.08, tfz: 0.10,
    tyaw: -0.10,
    tpitch: 0.46,
    tdist: 14.6,
    // User interactive offsets (drag orbit + wheel zoom + hover parallax)
    userYaw: 0,
    userPitch: 0,
    userZoom: 1.0,
    parX: 0,
    parY: 0,
    parTX: 0,
    parTY: 0
  };

  function syncResetVisibility() {
    const moved = Math.abs(camCtrl.userYaw) > 0.04
      || Math.abs(camCtrl.userPitch) > 0.04
      || Math.abs(camCtrl.userZoom - 1.0) > 0.04;
    resetBtn.classList.toggle('is-vis', moved && !departing);
  }

  resetBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    camCtrl.userYaw = 0;
    camCtrl.userPitch = 0;
    camCtrl.userZoom = 1.0;
    syncResetVisibility();
  });

  function updateSpotAppearance(rec) {
    const isSel = rec.id === selectedId;
    rec.btn.classList.toggle('is-sel', isSel);
    rec.btn.classList.toggle('is-open', rec.open && !isSel);
    rec.btn.classList.toggle('is-locked', !rec.open && !isSel);
    rec.btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');

    if (isSel) {
      rec.badge.textContent = isZh ? '钓' : '✦';
      rec.discMat.color.setHex(0xf2be5c);
      rec.discMat.emissive.setHex(0xb3352a);
      rec.discMat.emissiveIntensity = 1.15;
      rec.finial.visible = true;
      rec.finialMat.color.setHex(0xffdf9a);
      rec.finialMat.emissive.setHex(0xd43f2f);
      rec.finialMat.emissiveIntensity = 1.05;
      rec.beaconMat.uniforms.uColorA.value.setHex(0xd43b2c);
      rec.beaconMat.uniforms.uColorB.value.setHex(0xfbe094);
    } else if (rec.open) {
      rec.badge.innerHTML = '<i class="m3d-badge-core"></i>';
      rec.discMat.color.setHex(0xe0b45c);
      rec.discMat.emissive.setHex(0xc48a32);
      rec.discMat.emissiveIntensity = 0.85;
      rec.finial.visible = true;
      rec.finialMat.color.setHex(0xffe4a8);
      rec.finialMat.emissive.setHex(0xe8a84a);
      rec.finialMat.emissiveIntensity = 0.92;
      rec.beaconMat.uniforms.uColorA.value.setHex(0xe8a24a);
      rec.beaconMat.uniforms.uColorB.value.setHex(0xffe6a8);
    } else {
      rec.badge.innerHTML = lockSvgMarkup;
      rec.discMat.color.setHex(0x8a7248);
      rec.discMat.emissive.setHex(0x18130a);
      rec.discMat.emissiveIntensity = 0.2;
      rec.finial.visible = false;
      rec.beaconMat.uniforms.uColorA.value.setHex(0x7c6844);
      rec.beaconMat.uniforms.uColorB.value.setHex(0xa88c5a);
    }
  }

  function refresh() {
    for (const rec of spotRecords.values()) {
      rec.open = !!spotOpen(rec.sp);
      updateSpotAppearance(rec);
    }
  }

  function select(id) {
    if (!spotRecords.has(id)) return;
    selectedId = id;
    const rec = spotRecords.get(id);
    // Low-angle panoramic scroll focus gazing across valleys & mist toward the sea
    camCtrl.tfx = rec.wx * 0.34;
    camCtrl.tfy = rec.wy * 0.55 + 0.06;
    camCtrl.tfz = rec.wz * 0.32 + 0.12;
    camCtrl.tyaw = rec.geoInfo.camYaw;
    camCtrl.tpitch = rec.geoInfo.camPitch;
    camCtrl.tdist = rec.geoInfo.camDist;
    terrainUniforms.uFocusXZ.value.set(rec.wx, rec.wz);
    for (const r of spotRecords.values()) updateSpotAppearance(r);
  }

  function triggerPick(id) {
    select(id);
    onPick(id);
  }

  /* ---------- Pointer orbit, parallax, wheel zoom & 3D base raycast ---------- */
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05);
  const hitPoint3D = new THREE.Vector3();

  let dragging = false;
  let dragStartX = 0, dragStartY = 0;
  let lastPtrX = 0, lastPtrY = 0;
  let dragMoved = 0;
  let activePointerId = null;

  function pickSpotFromClient(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -(((clientY - rect.top) / rect.height) * 2 - 1);
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(hitMeshes, false);
    if (hits.length > 0 && hits[0].object.userData.spotId) {
      return hits[0].object.userData.spotId;
    }
    if (raycaster.ray.intersectPlane(groundPlane, hitPoint3D)) {
      let bestId = null, bestD = 0.76;
      for (const rec of spotRecords.values()) {
        const d = Math.hypot(hitPoint3D.x - rec.wx, hitPoint3D.z - rec.wz);
        if (d < bestD) { bestD = d; bestId = rec.id; }
      }
      return bestId;
    }
    return null;
  }

  const onPointerDown = (ev) => {
    if (departing || disposed || ev.button === 2) return;
    dragging = true;
    activePointerId = ev.pointerId;
    dragStartX = lastPtrX = ev.clientX;
    dragStartY = lastPtrY = ev.clientY;
    dragMoved = 0;
    try { canvas.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
  };

  const onPointerMove = (ev) => {
    if (departing || disposed) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      camCtrl.parTX = mClamp(((ev.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      camCtrl.parTY = mClamp(((ev.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    }

    if (dragging && ev.pointerId === activePointerId) {
      const dx = ev.clientX - lastPtrX;
      const dy = ev.clientY - lastPtrY;
      lastPtrX = ev.clientX;
      lastPtrY = ev.clientY;
      dragMoved += Math.hypot(dx, dy);
      if (dragMoved > 4) el.classList.add('is-dragging');

      camCtrl.userYaw = mClamp(camCtrl.userYaw - dx * 0.0042, -0.58, 0.58);
      camCtrl.userPitch = mClamp(camCtrl.userPitch + dy * 0.0032, -0.20, 0.42);
      syncResetVisibility();
      return;
    }

    const over = pickSpotFromClient(ev.clientX, ev.clientY);
    if (over !== hoveredId) {
      if (hoveredId && spotRecords.has(hoveredId)) {
        spotRecords.get(hoveredId).btn.classList.remove('is-hover');
      }
      hoveredId = over;
      if (hoveredId && spotRecords.has(hoveredId)) {
        spotRecords.get(hoveredId).btn.classList.add('is-hover');
      }
      el.classList.toggle('is-hover-spot', !!hoveredId);
    }
  };

  const endDrag = (ev) => {
    if (!dragging) return;
    const wasClick = dragMoved < 6;
    dragging = false;
    activePointerId = null;
    el.classList.remove('is-dragging');
    if (wasClick && !departing && !disposed && ev && ev.type === 'pointerup') {
      const hitId = pickSpotFromClient(ev.clientX, ev.clientY);
      if (hitId) triggerPick(hitId);
    }
  };

  const onPointerLeave = () => {
    camCtrl.parTX = 0;
    camCtrl.parTY = 0;
    if (!dragging && hoveredId && spotRecords.has(hoveredId)) {
      spotRecords.get(hoveredId).btn.classList.remove('is-hover');
      hoveredId = null;
      el.classList.remove('is-hover-spot');
    }
  };

  const onWheel = (ev) => {
    if (departing || disposed) return;
    ev.preventDefault();
    const step = Math.sign(ev.deltaY) * 0.065;
    camCtrl.userZoom = mClamp(camCtrl.userZoom + step, 0.72, 1.28);
    syncResetVisibility();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  el.addEventListener('pointerleave', onPointerLeave);
  el.addEventListener('wheel', onWheel, { passive: false });

  /* ---------- Responsive sizing ---------- */
  function handleResize() {
    if (disposed || !renderer) return;
    const rect = el.getBoundingClientRect();
    const w = Math.max(2, Math.floor(rect.width || el.clientWidth || 960));
    const h = Math.max(2, Math.floor(rect.height || el.clientHeight || 620));
    viewW = w;
    viewH = h;
    const aspect = w / h;
    aspectScale = Math.max(1.0, 1.44 / Math.max(0.62, aspect));
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
  }

  let resizeObs = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObs = new ResizeObserver(() => handleResize());
    resizeObs.observe(el);
  }
  window.addEventListener('resize', handleResize);

  /* ---------- Projection & anti-overlap placement of the 9 Xuan plaques ---------- */
  const projVec = new THREE.Vector3();
  const orderedRecs = Array.from(spotRecords.values());

  function projectPlaques() {
    for (const rec of orderedRecs) {
      const lift = rec.id === selectedId ? 0.34 : 0.26;
      projVec.set(rec.wx, rec.wy + lift, rec.wz);
      projVec.project(camera);
      rec.sx = (projVec.x * 0.5 + 0.5) * viewW;
      rec.sy = (-projVec.y * 0.5 + 0.5) * viewH;
      rec.ndcZ = projVec.z;
      rec.bw = Math.max(58, rec.btn.offsetWidth || (viewW < 640 ? 84 : 98));
      rec.bh = Math.max(30, rec.btn.offsetHeight || 36);
    }

    const clampRec = (rec) => {
      const halfW = rec.bw * 0.5;
      const minX = Math.min(viewW * 0.5, halfW + 8);
      const maxX = Math.max(minX, viewW - halfW - 8);
      const minY = Math.min(viewH * 0.5, rec.bh + 8);
      const maxY = Math.max(minY, viewH - 12);
      rec.sx = mClamp(rec.sx, minX, maxX);
      rec.sy = mClamp(rec.sy, minY, maxY);
      // Keep top-left clear of the 3D/2D map style toggle pill
      if (rec.sx - halfW < 188 && rec.sy - rec.bh < 56) {
        if (rec.sy - rec.bh < 56 && viewH > rec.bh + 76) rec.sy = Math.min(maxY, 58 + rec.bh);
        else rec.sx = Math.min(maxX, 190 + halfW);
      }
    };

    for (const rec of orderedRecs) clampRec(rec);

    // Multi-pass exact bounding-box separation so plaques never overlap or clip
    for (let pass = 0; pass < 8; pass++) {
      for (let i = 0; i < orderedRecs.length; i++) {
        for (let j = i + 1; j < orderedRecs.length; j++) {
          const a = orderedRecs[i], b = orderedRecs[j];
          const minDx = (a.bw + b.bw) * 0.5 + 6;
          const minDy = (a.bh + b.bh) * 0.5 + 4;
          const dx = b.sx - a.sx;
          const dy = b.sy - a.sy;
          if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
            const ovX = minDx - Math.abs(dx);
            const ovY = minDy - Math.abs(dy);
            const sgnX = dx >= 0 ? 1 : -1;
            const sgnY = dy >= 0 ? 1 : -1;
            const pushX = ovX < ovY * 1.6 ? ovX * 0.55 * sgnX : ovX * 0.22 * sgnX;
            const pushY = ovY <= ovX ? ovY * 0.58 * sgnY : ovY * 0.35 * sgnY;
            if (a.id === selectedId) { b.sy += pushY * 1.7; b.sx += pushX * 1.7; }
            else if (b.id === selectedId) { a.sy -= pushY * 1.7; a.sx -= pushX * 1.7; }
            else {
              a.sy -= pushY; b.sy += pushY;
              a.sx -= pushX; b.sx += pushX;
            }
            clampRec(a);
            clampRec(b);
          }
        }
      }
    }

    for (const rec of orderedRecs) {
      clampRec(rec);
      rec.btn.style.transform = `translate3d(${rec.sx.toFixed(1)}px, ${rec.sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      const zOrder = rec.id === selectedId
        ? 400
        : (rec.id === hoveredId ? 380 : Math.round((1 - mClamp(rec.ndcZ, 0, 1)) * 200) + 10);
      rec.btn.style.zIndex = String(zOrder);
    }
  }

  /* ---------- First-person 0.82s depart(id) walk-into-painting transition ---------- */
  const diveState = {
    active: false,
    t0: 0,
    dur: 820,
    targetId: null,
    fwdX: 0,
    fwdZ: -1,
    startFov: 34,
    startPos: new THREE.Vector3(),
    entryPos: new THREE.Vector3(),
    endPos: new THREE.Vector3(),
    startLook: new THREE.Vector3(),
    endLook: new THREE.Vector3(),
    resolve: null
  };
  const curLookAt = new THREE.Vector3(0, 0.08, 0.10);

  function depart(id) {
    const targetId = spotRecords.has(id) ? id : selectedId;
    if (disposed) return Promise.resolve();
    if (diveState.active) {
      return new Promise((res) => {
        const prev = diveState.resolve;
        diveState.resolve = () => { if (prev) prev(); res(); };
      });
    }

    select(targetId);
    departing = true;
    syncResetVisibility();
    head.style.transition = 'opacity .26s ease';
    foot.style.transition = 'opacity .26s ease';
    compass.style.transition = 'opacity .26s ease';
    head.style.opacity = '0';
    foot.style.opacity = '0';
    compass.style.opacity = '0';

    const rec = spotRecords.get(targetId);
    const isMarine = !!(rec && rec.geoInfo.u >= 0.72);
    if (isMarine) {
      veil.style.setProperty('--m3d-v0', 'rgba(228, 236, 242, .94)');
      veil.style.setProperty('--m3d-v1', 'rgba(204, 218, 228, .96)');
      veil.style.setProperty('--m3d-v2', 'rgba(176, 196, 210, .99)');
    } else {
      veil.style.setProperty('--m3d-v0', 'rgba(247, 240, 225, .94)');
      veil.style.setProperty('--m3d-v1', 'rgba(236, 229, 212, .96)');
      veil.style.setProperty('--m3d-v2', 'rgba(216, 215, 204, .99)');
    }

    if (rec) {
      rec.departPing = 0.001;
      const fxPct = viewW > 0 ? mClamp((rec.sx / viewW) * 100, 20, 80) : 50;
      const fyPct = viewH > 0 ? mClamp((rec.sy / viewH) * 100, 22, 78) : 50;
      veil.style.setProperty('--m3d-fx', `${fxPct.toFixed(1)}%`);
      veil.style.setProperty('--m3d-fy', `${fyPct.toFixed(1)}%`);
    }

    if (reduceMotion || !el.isConnected || !renderer) {
      veil.style.transition = 'opacity .2s ease';
      veil.style.opacity = '1';
      return new Promise((resolve) => {
        setTimeout(() => {
          dispose();
          resolve();
        }, 180);
      });
    }

    diveState.active = true;
    diveState.t0 = performance.now();
    diveState.dur = 820;
    diveState.targetId = targetId;
    diveState.startFov = camera.fov;
    diveState.startPos.copy(camera.position);
    diveState.startLook.copy(curLookAt);

    if (rec) {
      // Align walk-in vector smoothly with current gaze: into misty valleys inland, or toward open horizon at sea
      let dx = rec.wx - camera.position.x;
      let dz = rec.wz - camera.position.z;
      if (isMarine) {
        dx = dx * 0.52 + 3.4;
        dz = dz * 0.62 - 1.5;
      } else {
        dx = dx * 0.74 + 0.65;
        dz = dz * 0.84 - 1.75;
      }
      const dLen = Math.hypot(dx, dz) || 1;
      const fwdX = dx / dLen;
      const fwdZ = dz / dLen;
      diveState.fwdX = fwdX;
      diveState.fwdZ = fwdZ;

      // Swoop down to first-person eye-level just behind the spot, then stride forward across the shore into mist
      const entryX = mClamp(rec.wx - fwdX * 1.48, -7.6, 7.6);
      const entryZ = mClamp(rec.wz - fwdZ * 1.48, -4.2, 4.2);
      const entrySurfY = sampleWorldYCPU(entryX / BOARD_W + 0.5, entryZ / BOARD_D + 0.5);

      const endX = mClamp(rec.wx + fwdX * 0.52, -7.8, 7.8);
      const endZ = mClamp(rec.wz + fwdZ * 0.52, -4.3, 4.3);
      const endSurfY = sampleWorldYCPU(endX / BOARD_W + 0.5, endZ / BOARD_D + 0.5);

      const eyeEntryY = entrySurfY + 0.16;
      const eyeEndY = endSurfY + 0.14;

      diveState.entryPos.set(entryX, eyeEntryY, entryZ);
      diveState.endPos.set(endX, eyeEndY, endZ);
      // Level first-person horizon gaze straight into the distant peaks / open sea
      diveState.endLook.set(endX + fwdX * 4.4, eyeEndY + 0.04, endZ + fwdZ * 4.4);

      // Position billowing foreground mist curtain right ahead of the walk-in path
      departMistMesh.position.set(rec.wx + fwdX * 0.92, eyeEndY + 0.16, rec.wz + fwdZ * 0.92);
      departMistMesh.scale.set(2.9, 1.15, 1);
      departMistMat.opacity = 0.02;
      departMistMesh.visible = true;
    } else {
      diveState.fwdX = 0;
      diveState.fwdZ = -1;
      diveState.entryPos.set(0, 0.24, 1.8);
      diveState.endPos.set(0, 0.18, 0.2);
      diveState.endLook.set(0, 0.22, -4.0);
    }

    return new Promise((resolve) => {
      diveState.resolve = resolve;
    });
  }

  /* ---------- Animation loop ---------- */
  let rafId = 0;
  let lastT = performance.now();
  let elapsed = 0;
  const canProcessFrame = createFrameGate();

  function tick(now) {
    if (disposed) return;

    if (el.isConnected) {
      everMounted = true;
      if (viewW <= 4 || (canvas.width <= 4 && el.clientWidth > 10)) handleResize();
    } else if (everMounted) {
      // Automatically release GPU memory if parent screen unmounted without calling depart()
      dispose();
      return;
    }

    if (document.hidden || !canProcessFrame(now, getFpsCap())) {
      rafId = requestAnimationFrame(tick);
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) * 0.001));
    lastT = now;
    if (!reduceMotion) elapsed += dt;

    // Smooth cross-fade as 2K albedo & 1K heightmap finish streaming in
    albedoFade = mDamp(albedoFade, albedoFadeTarget, 9.0, dt);
    heightFade = mDamp(heightFade, heightFadeTarget, 7.5, dt);
    terrainUniforms.uAlbedoReady.value = albedoFade;
    terrainUniforms.uHeightReady.value = heightFade;
    terrainUniforms.uTime.value = elapsed;

    // Sync 3D spot anchors & Harbor boat with displaced terrain elevation
    const boatSurfY = sampleWorldYCPU(boatU, boatV);
    harborBoat.root.position.y = boatSurfY + 0.012 + Math.sin(elapsed * 2.0) * 0.010;
    harborBoat.ship.rotation.z = Math.sin(elapsed * 1.85 + 0.6) * 0.055;
    harborBoat.ship.rotation.x = Math.cos(elapsed * 1.45) * 0.036;
    const wakePulse = 0.92 + 0.14 * Math.sin(elapsed * 2.4);
    harborBoat.wake.scale.set(1.55 * wakePulse, 0.72 * wakePulse, 1);
    harborBoat.wakeMat.opacity = 0.24 + 0.09 * Math.cos(elapsed * 2.4);
    boatHit.position.y = harborBoat.root.position.y;

    for (const rec of orderedRecs) {
      rec.wy = sampleWorldYCPU(rec.geoInfo.u, rec.geoInfo.v);
      rec.anchor.position.y = rec.wy;

      const isSel = rec.id === selectedId;
      const isHov = rec.id === hoveredId;
      const targetPillar = isSel ? 0.95 : (rec.open ? (isHov ? 0.52 : 0.28) : 0.08);
      rec.pillarScale = mDamp(rec.pillarScale, targetPillar, 9.5, dt);
      rec.pillar.scale.set(isSel ? 1.04 : 0.70, Math.max(0.02, rec.pillarScale), isSel ? 1.04 : 0.70);
      rec.beaconMat.uniforms.uTime.value = elapsed;
      rec.beaconMat.uniforms.uAlpha.value = isSel ? 0.82 : (rec.open ? (isHov ? 0.52 : 0.34) : 0.05);
      if (rec.glowMat) {
        if (rec.open) {
          rec.glowMat.color.setHex(isSel ? 0xf6c464 : 0xe8b45a);
          rec.glowMat.opacity = (isSel ? 0.46 : 0.24) * (0.78 + 0.22 * Math.sin(elapsed * 2.15 + rec.wx));
          rec.glow.scale.setScalar(isSel ? 1.18 : 0.94);
        } else {
          rec.glowMat.opacity = 0;
        }
      }

      if (rec.finial.visible) {
        rec.finial.rotation.y = elapsed * (isSel ? 1.7 : 0.85);
        rec.finial.position.y = (isSel ? 0.23 : 0.17) + Math.sin(elapsed * 2.5 + rec.wx) * 0.020;
      }

      // Expanding water surface ripple rings
      if (isSel || rec.departPing > 0) {
        const cyc1 = (elapsed * 0.68) % 1;
        const cyc2 = (elapsed * 0.68 + 0.5) % 1;
        const boost = rec.departPing > 0 ? 1.65 : 1.0;
        rec.rip1.scale.setScalar((0.85 + cyc1 * 1.85) * boost);
        rec.rip2.scale.setScalar((0.85 + cyc2 * 1.85) * boost);
        rec.ripMat1.color.setHex(0xf6c464);
        rec.ripMat2.color.setHex(0xd84632);
        rec.ripMat1.opacity = (1 - cyc1) * 0.68;
        rec.ripMat2.opacity = (1 - cyc2) * 0.54;
        if (rec.departPing > 0) rec.departPing += dt;
      } else if (rec.open) {
        const cyc = (elapsed * 0.42 + (rec.wx + 8) * 0.13) % 1;
        rec.rip1.scale.setScalar(0.8 + cyc * 1.20);
        rec.ripMat1.color.setHex(0x5ed2b0);
        rec.ripMat1.opacity = (1 - cyc) * 0.34;
        rec.ripMat2.opacity = 0;
      } else {
        rec.ripMat1.opacity = 0;
        rec.ripMat2.opacity = 0;
      }
    }

    // Update camera pose: low-angle panoramic scroll vista OR 0.82s first-person walk-in
    if (diveState.active) {
      const rawT = mClamp((now - diveState.t0) / diveState.dur, 0, 1);
      // Rapid swoop down to first-person ground/sea height + continuous forward stride momentum
      const kDrop = 1 - Math.pow(1 - rawT, 3.1);
      const kMove = rawT * rawT * (2.2 - 1.2 * rawT);
      const u1 = 1 - kMove;

      const bx = u1 * u1 * diveState.startPos.x
               + 2 * u1 * kMove * diveState.entryPos.x
               + kMove * kMove * diveState.endPos.x;
      const bz = u1 * u1 * diveState.startPos.z
               + 2 * u1 * kMove * diveState.entryPos.z
               + kMove * kMove * diveState.endPos.z;

      const eyeTargetY = mLerp(diveState.entryPos.y, diveState.endPos.y, mSmooth(0.24, 1.0, rawT));
      const strideBob = Math.sin(rawT * Math.PI * 3.2) * 0.011 * mSmooth(0.32, 0.88, rawT);
      const rawY = mLerp(diveState.startPos.y, eyeTargetY, kDrop) + strideBob;
      const surfHere = sampleWorldYCPU(bx / BOARD_W + 0.5, bz / BOARD_D + 0.5);
      const camY = Math.max(rawY, surfHere + 0.12);

      camera.position.set(bx, camY, bz);

      // Lift gaze smoothly to level first-person horizon across peaks / sea
      const kLook = 1 - Math.pow(1 - rawT, 2.6);
      curLookAt.lerpVectors(diveState.startLook, diveState.endLook, kLook);
      curLookAt.y = mLerp(curLookAt.y, camY + 0.03, mSmooth(0.40, 0.95, rawT));

      // Gently open FOV (34 -> 41 deg) for immersive first-person walk-in presence
      camera.fov = mLerp(diveState.startFov, 41.0, mSmooth(0.10, 0.96, rawT));
      camera.updateProjectionMatrix();
      camera.lookAt(curLookAt);

      terrainUniforms.uFocusBoost.value = 1.0 + mSmooth(0.0, 0.85, rawT) * 0.65;

      // Walk straight through billowing 3D foreground mist + progressive DoF blur & veil fade
      if (departMistMesh.visible) {
        departMistMesh.quaternion.copy(camera.quaternion);
        departMistMat.opacity = Math.sin(mSmooth(0.16, 0.98, rawT) * Math.PI * 0.78) * 0.72;
      }

      const blurPx = mSmooth(0.30, 0.98, rawT) * 11.5;
      const bright = 1.0 + mSmooth(0.35, 1.0, rawT) * 0.06;
      canvas.style.filter = `blur(${blurPx.toFixed(2)}px) brightness(${bright.toFixed(3)})`;
      veil.style.opacity = mSmooth(0.40, 0.98, rawT).toFixed(3);

      for (const rec of orderedRecs) {
        const fade = rec.id === diveState.targetId
          ? Math.max(0, 1 - rawT * 2.4)
          : Math.max(0, 1 - rawT * 3.8);
        rec.btn.style.opacity = fade.toFixed(3);
      }

      updateMist(dt);
      if (renderer) renderer.render(scene, camera);

      if (rawT >= 1) {
        diveState.active = false;
        veil.style.opacity = '1';
        canvas.style.opacity = '0';
        const done = diveState.resolve;
        diveState.resolve = null;
        dispose();
        if (done) done();
        return;
      }
    } else {
      camCtrl.parX = mDamp(camCtrl.parX, camCtrl.parTX, 5.5, dt);
      camCtrl.parY = mDamp(camCtrl.parY, camCtrl.parTY, 5.5, dt);

      const goalYaw = mClamp(camCtrl.tyaw + camCtrl.userYaw + camCtrl.parX * 0.045, -0.72, 0.72);
      const goalPitch = mClamp(camCtrl.tpitch + camCtrl.userPitch + camCtrl.parY * 0.028, 0.26, 0.92);
      const goalDist = camCtrl.tdist * camCtrl.userZoom * aspectScale;

      camCtrl.fx = mDamp(camCtrl.fx, camCtrl.tfx, 6.2, dt);
      camCtrl.fy = mDamp(camCtrl.fy, camCtrl.tfy, 6.2, dt);
      camCtrl.fz = mDamp(camCtrl.fz, camCtrl.tfz, 6.2, dt);
      camCtrl.yaw = mDamp(camCtrl.yaw, goalYaw, 7.2, dt);
      camCtrl.pitch = mDamp(camCtrl.pitch, goalPitch, 7.2, dt);
      camCtrl.dist = mDamp(camCtrl.dist, goalDist, 6.8, dt);

      const horiz = Math.cos(camCtrl.pitch) * camCtrl.dist;
      camera.position.set(
        camCtrl.fx + Math.sin(camCtrl.yaw) * horiz,
        camCtrl.fy + Math.sin(camCtrl.pitch) * camCtrl.dist,
        camCtrl.fz + Math.cos(camCtrl.yaw) * horiz
      );
      curLookAt.set(camCtrl.fx, camCtrl.fy, camCtrl.fz);
      camera.lookAt(curLookAt);

      if (compassNeedle) {
        compassNeedle.style.transform = `rotate(${(camCtrl.yaw * 180 / Math.PI).toFixed(1)}deg)`;
      }

      updateMist(dt);
      if (renderer) renderer.render(scene, camera);
      projectPlaques();
    }

    rafId = requestAnimationFrame(tick);
  }

  function updateMist(dt) {
    for (const c of mistClouds) {
      if (!reduceMotion) {
        c.x += c.spd * dt;
        if (c.x > 8.2) c.x = -8.2;
      }
      const edgeFade = mSmooth(-8.2, -6.4, c.x) * (1 - mSmooth(6.4, 8.2, c.x));
      c.mesh.position.x = c.x;
      c.mesh.position.y = c.y + Math.sin(elapsed * 0.55 + c.ph) * 0.03;
      c.mat.opacity = c.op * edgeFade;
      c.mesh.quaternion.copy(camera.quaternion);
    }
  }

  /* ---------- Complete zero-VRAM teardown ---------- */
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (resizeObs) {
      resizeObs.disconnect();
      resizeObs = null;
    }
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('pagehide', dispose);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', endDrag);
    canvas.removeEventListener('pointercancel', endDrag);
    el.removeEventListener('pointerleave', onPointerLeave);
    el.removeEventListener('wheel', onWheel);

    const geometries = new Set();
    const materials = new Set();
    const TEX_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'displacementMap', 'envMap'];
    scene.traverse((obj) => {
      if (obj.geometry) geometries.add(obj.geometry);
      const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
      for (const m of mats) {
        if (!m) continue;
        materials.add(m);
        for (const k of TEX_KEYS) {
          const t = m[k];
          if (t && t.isTexture) ownedTextures.add(t);
        }
      }
    });
    for (const g of geometries) { try { g.dispose(); } catch (_) { /* already released */ } }
    for (const m of materials) { try { m.dispose(); } catch (_) { /* already released */ } }
    for (const t of ownedTextures) { try { t.dispose(); } catch (_) { /* already released */ } }
    ownedTextures.clear();
    cpuHeightGrid = null;
    try { scene.clear(); } catch (_) { /* three r152+ */ }

    if (renderer) {
      try {
        renderer.setAnimationLoop(null);
        if (renderer.renderLists) renderer.renderLists.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
      } catch (_) { /* context already released */ }
      renderer = null;
    }
    canvas.width = 1;
    canvas.height = 1;
    canvas.style.filter = '';
    while (pinsLayer.firstChild) pinsLayer.removeChild(pinsLayer.firstChild);
    spotRecords.clear();
    hitMeshes.length = 0;
    mistClouds.length = 0;
  }

  window.addEventListener('pagehide', dispose);

  // Initialize pin unlock states, initial selection, sizing, and start loop
  refresh();
  select(selectedId);
  // Seed initial camera focus close to target so opening frame feels poised & intentional
  camCtrl.fx = camCtrl.tfx * 0.5;
  camCtrl.fz = camCtrl.tfz * 0.5;
  handleResize();
  rafId = requestAnimationFrame(tick);

  return {
    el,
    svg: el,
    select,
    refresh,
    depart,
    dispose
  };
}
