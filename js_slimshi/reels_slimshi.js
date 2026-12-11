/* Reels, modelled part by part the way they are machined and moulded.

   spinning     — foot and stem, a sculpted gearbox with side plates and a screw-cap, a rotor
                  cup with two swept arms, a wire bail with a line-roller housing that flips
                  open, a skirted spool with wound line, a chromed lip and a ridged drag knob,
                  a crank arm with an EVA T-knob, an anti-reverse lever and a rear cap
   baitcaster   — low-profile side plates (palming side larger), a frame with rails, a spool
                  with line between them, a level-wind with its worm shaft and travelling guide,
                  a thumb bar, a brake dial, a cast-control cap, a star drag and a double
                  paddle handle
   conventional — machined round side plates with grooves, three crossbars, a drum with braid
                  in coloured 10 m bands, a lever drag, a clicker, a rod clamp and a power knob
                  on a long crank

   Interface: { group, handle, knobLocal, lineExit, place(at, axis, onTop), turn(rate, dt),
   setBail(open), bailOpen, kind, handleSide }
   Local frame: +y away from the blank (down for a spinning reel that hangs, up for one on top),
   -z toward the rod tip, +x the handle side. The foot sits on the reel seat at y = SEAT. */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyCustomMap, applyOptionalCustomStem, customNormalTex } from './customtex_slimshi.js';
import { peBraidColor } from './line_slimshi.js';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

const SEAT = 0.0125;
const SPOOL_COL = new THREE.Color();

export const REEL_VISUAL_THEMES = Object.freeze({
  UL: Object.freeze({ spin: { body: 0xd6dee8, accent: 0xe7edf5, lineColor: 0x9fe5ff }, bait: { body: 0xc7d7e8, accent: 0xe8eef6, lineColor: 0x9fe5ff }, conv: { body: 0x3a4652, accent: 0xcbb88d, lineColor: 0x9fe5ff }, fly: { body: 0xcfd8e2, accent: 0xe8edf4, backing: 0xf3efe4, lineColor: 0xb9f0c6 }, inline: { body: 0xbfd9ec, lineColor: 0x9fe5ff } }),
  L: Object.freeze({ spin: { body: 0xbda179, accent: 0xd8bc90, lineColor: 0xe4d08e }, bait: { body: 0x9e8a73, accent: 0xd2c1a8, lineColor: 0xe4d08e }, conv: { body: 0x56493a, accent: 0xc6a06b, lineColor: 0xe4d08e }, fly: { body: 0x6a5846, accent: 0xd1ae76, backing: 0xf3e7d0, lineColor: 0xcfe071 }, inline: { body: 0xa39b8f, lineColor: 0xe4d08e } }),
  ML: Object.freeze({ spin: { body: 0x1f5a90, accent: 0xd8b45b, lineColor: 0x5ebdff }, bait: { body: 0x203d63, accent: 0xd2ad52, lineColor: 0x5ebdff }, conv: { body: 0x274362, accent: 0xd1aa52, lineColor: 0x5ebdff }, fly: { body: 0x385b79, accent: 0xc9a956, backing: 0xf4eee2, lineColor: 0xb9dc74 }, inline: { body: 0x2a5f9a, lineColor: 0x5ebdff } }),
  M: Object.freeze({ spin: { body: 0x1f2125, accent: 0xd4ac57, lineColor: 0x58d39f }, bait: { body: 0x2c333d, accent: 0xd2ab57, lineColor: 0x58d39f }, conv: { body: 0x2a2e34, accent: 0xc8962e, lineColor: 0x58d39f }, fly: { body: 0x2f3438, accent: 0xa8874b, backing: 0xf2efe6, lineColor: 0xd6e84a }, inline: { body: 0x33536c, lineColor: 0x58d39f } }),
  MH: Object.freeze({ spin: { body: 0x35161b, accent: 0xbf4f41, lineColor: 0xff8e72 }, bait: { body: 0x3a151b, accent: 0xbe5142, lineColor: 0xff8e72 }, conv: { body: 0x3a1c24, accent: 0xc45d45, lineColor: 0xff8e72 }, fly: { body: 0x452a2f, accent: 0xc36a4c, backing: 0xf2efe6, lineColor: 0xf0d45d }, inline: { body: 0x5b2b33, lineColor: 0xff8e72 } }),
  H: Object.freeze({ spin: { body: 0x121418, accent: 0xb89239, lineColor: 0xffd768 }, bait: { body: 0x1a1d21, accent: 0xc89c34, lineColor: 0xffd768 }, conv: { body: 0x20242a, accent: 0xc8962e, lineColor: 0xffd768 }, fly: { body: 0x262b30, accent: 0xb18a3d, backing: 0xf2efe6, lineColor: 0xcce26b }, inline: { body: 0x364856, lineColor: 0xffd768 } })
});

function normalizeThemeId(themeId = 'M') {
  const raw = String(themeId || 'M').toUpperCase();
  if (REEL_VISUAL_THEMES[raw]) return raw;
  if (raw.startsWith('TAI_')) return raw === 'TAI_LONG' ? 'H' : raw === 'TAI_MID' ? 'M' : 'L';
  return 'M';
}

export function buildReelSpecForTheme(baseSpec = {}, themeId = 'M', opts = {}) {
  const kind = baseSpec.kind || opts.kind || 'spin';
  const palette = REEL_VISUAL_THEMES[normalizeThemeId(themeId)];
  const theme = palette[kind] || palette.spin;
  const lineColor = opts.lineColor != null ? opts.lineColor : theme.lineColor;
  if (kind === 'fly') {
    return {
      ...baseSpec,
      kind,
      frameColor: opts.body != null ? opts.body : theme.body,
      accent: opts.accent != null ? opts.accent : theme.accent,
      backing: opts.backing != null ? opts.backing : theme.backing,
      lineColor
    };
  }
  if (kind === 'inline') {
    return {
      ...baseSpec,
      kind,
      color: opts.body != null ? opts.body : theme.body,
      lineColor
    };
  }
  return {
    ...baseSpec,
    kind,
    body: opts.body != null ? opts.body : theme.body,
    accent: opts.accent != null ? opts.accent : theme.accent,
    lineColor
  };
}

/* ---------- materials ---------- */
let flake = null;
function flakeMap() {
  if (flake) return flake;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1800; i++) { const v = 100 + Math.random() * 60; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * 128, Math.random() * 128, 1, 1); }
  flake = new THREE.CanvasTexture(c); flake.wrapS = flake.wrapT = THREE.RepeatWrapping; flake.repeat.set(4, 4);
  flake.userData.shared = true;
  return flake;
}
let peFallback = null;
function peFallbackTex() {
  if (peFallback) return peFallback;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#d4d8dc'; x.fillRect(0, 0, 256, 256);
  // Crisp 8-carrier diamond weave relief in neutral silver-grey (tinted by material.color)
  for (let y = 0; y < 256; y += 2) {
    const sh = 205 + ((y * 7) % 26);
    x.fillStyle = `rgb(${sh},${sh},${sh})`;
    x.fillRect(0, y, 256, 2);
  }
  x.lineWidth = 1.3;
  for (let i = -256; i < 512; i += 4) {
    x.strokeStyle = 'rgba(255,255,255,0.28)'; x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 72, 256); x.stroke();
    x.strokeStyle = 'rgba(40,46,52,0.22)'; x.beginPath(); x.moveTo(i + 2, 0); x.lineTo(i - 70, 256); x.stroke();
  }
  peFallback = new THREE.CanvasTexture(c);
  peFallback.colorSpace = THREE.SRGBColorSpace;
  peFallback.wrapS = peFallback.wrapT = THREE.RepeatWrapping;
  peFallback.anisotropy = 8;
  peFallback.userData.shared = true;
  return peFallback;
}
let corkFallback = null;
function corkKnobTex() {
  if (corkFallback) return corkFallback;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#c9a472'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 420; i++) {
    x.fillStyle = `rgba(78,48,22,${0.2 + Math.random() * 0.35})`;
    x.beginPath(); x.ellipse(Math.random() * 128, Math.random() * 128, 0.8 + Math.random() * 2, 0.5 + Math.random() * 1.1, 0, 0, 7); x.fill();
  }
  corkFallback = new THREE.CanvasTexture(c);
  corkFallback.colorSpace = THREE.SRGBColorSpace;
  corkFallback.wrapS = corkFallback.wrapT = THREE.RepeatWrapping;
  corkFallback.userData.shared = true;
  return corkFallback;
}
let walnutFallback = null;
function walnutTex() {
  if (walnutFallback) return walnutFallback;
  const c = document.createElement('canvas'); c.width = 192; c.height = 512;
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0.00, '#342016');
  gr.addColorStop(0.22, '#6b4428');
  gr.addColorStop(0.46, '#2f1d13');
  gr.addColorStop(0.72, '#7a5132');
  gr.addColorStop(1.00, '#26170f');
  x.fillStyle = gr; x.fillRect(0, 0, 192, 512);
  x.strokeStyle = 'rgba(255,210,150,0.12)';
  x.lineWidth = 1.3;
  for (let i = -32; i < 224; i += 12) {
    x.beginPath();
    x.moveTo(i, 0);
    x.bezierCurveTo(i + 18, 90, i - 10, 220, i + 24, 512);
    x.stroke();
  }
  for (let i = 0; i < 260; i++) {
    x.fillStyle = `rgba(24,12,6,${0.12 + Math.random() * 0.26})`;
    x.beginPath();
    x.ellipse(Math.random() * 192, Math.random() * 512, 0.7 + Math.random() * 3.4, 0.3 + Math.random() * 1.6, Math.random() * Math.PI, 0, 7);
    x.fill();
  }
  walnutFallback = new THREE.CanvasTexture(c);
  walnutFallback.colorSpace = THREE.SRGBColorSpace;
  walnutFallback.wrapS = walnutFallback.wrapT = THREE.RepeatWrapping;
  walnutFallback.userData.shared = true;
  return walnutFallback;
}

function applyCncBrushedFinish(mat, { repeat = [1.7, 1.1], tint = null, bumpScale = 0.00065 } = {}) {
  applyOptionalCustomStem(mat, 'map', 'reel_cnc_brushed_metal_aniso', {
    repeat,
    srgb: true,
    onApply: (m) => { if (tint != null) m.color.setHex(tint); }
  });
  applyOptionalCustomStem(mat, 'bumpMap', 'reel_cnc_brushed_metal_aniso', {
    repeat,
    srgb: false,
    onApply: (m) => { m.bumpScale = bumpScale; }
  });
  return mat;
}

function applyDiamondKnurlNormal(mat, { repeat = [1.4, 1.4], scale = 0.8 } = {}) {
  mat.normalMap = customNormalTex('reel_diamond_knurl_normal_map', { repeat });
  mat.normalScale.set(scale, scale);
  return mat;
}

const M = {
  // metallic paint with flake under a clear coat
  body: (c = 0x1c2024) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.55, roughness: 0.38, roughnessMap: flakeMap(), clearcoat: 1, clearcoatRoughness: 0.06 }),
  flagshipBody: (c = 0x3b424c) => {
    const m = new THREE.MeshPhysicalMaterial({
      color: c,
      metalness: 0.90,
      roughness: 0.13,
      roughnessMap: flakeMap(),
      clearcoat: 1.0,
      clearcoatRoughness: 0.06
    });
    return applyCncBrushedFinish(m, { repeat: [1.9, 1.2], tint: c, bumpScale: 0.0006 });
  },
  darkGunmetalChrome: (c = 0x2c333d) => {
    const m = new THREE.MeshPhysicalMaterial({
      color: c,
      metalness: 0.92,
      roughness: 0.11,
      roughnessMap: flakeMap(),
      clearcoat: 1.0,
      clearcoatRoughness: 0.045,
      envMapIntensity: 1.25
    });
    return applyCncBrushedFinish(m, { repeat: [1.8, 1.1], tint: c, bumpScale: 0.00055 });
  },
  anod: (c = 0xb8862e) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 1, roughness: 0.24, clearcoat: 0.45, clearcoatRoughness: 0.12 }),
  champagne: (c = 0xd1a654) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 1, roughness: 0.18, clearcoat: 0.55, clearcoatRoughness: 0.08 }),
  nitrideGold: (c = 0xe0b85a) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 1, roughness: 0.14, clearcoat: 0.72, clearcoatRoughness: 0.05 }),
  chrome: () => new THREE.MeshStandardMaterial({ color: 0xe4e8ec, metalness: 1, roughness: 0.08 }),
  steel: () => new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 1, roughness: 0.30 }),
  alu: (c = 0x8a9096) => new THREE.MeshStandardMaterial({ color: c, metalness: 1, roughness: 0.22 }),
  eva: () => new THREE.MeshStandardMaterial({ color: 0x161719, roughness: 0.88 }),
  softEva: () => {
    const m = new THREE.MeshPhysicalMaterial({ color: 0x22262b, roughness: 0.78, clearcoat: 0.14, clearcoatRoughness: 0.55 });
    applyCustomMap(m, 'map', 'reel_paddle_knob_eva_softtouch_slimshi.jpg', {
      repeat: [1.6, 2.2], srgb: true,
      onApply: (mat) => { mat.color.setHex(0xc8d0d6); }
    });
    applyCustomMap(m, 'bumpMap', 'reel_paddle_knob_eva_softtouch_slimshi.jpg', {
      repeat: [1.6, 2.2], srgb: false,
      onApply: (mat) => { mat.bumpScale = 0.00095; }
    });
    return m;
  },
  knurlCap: (c = 0xd2ab57) => {
    const m = M.champagne(c);
    applyCustomMap(m, 'map', 'reel_machined_knurl_tension_cap_slimshi.jpg', {
      repeat: [1.5, 1.5], srgb: true,
      onApply: (mat) => { mat.color.setHex(0xe8dfc8); }
    });
    applyCustomMap(m, 'bumpMap', 'reel_machined_knurl_tension_cap_slimshi.jpg', {
      repeat: [1.5, 1.5], srgb: false,
      onApply: (mat) => { mat.bumpScale = 0.00075; }
    });
    return applyDiamondKnurlNormal(m, { repeat: [1.8, 1.8], scale: 0.90 });
  },
  cork: () => {
    const m = new THREE.MeshStandardMaterial({ map: corkKnobTex(), roughness: 0.80 });
    applyCustomMap(m, 'map', 'rod_cork_grip_aaaa_pitted_slimshi.jpg', { repeat: [1, 1], srgb: true });
    m.normalMap = customNormalTex('rod_cork_pits_normal_map', { repeat: [1, 1] });
    m.normalScale = new THREE.Vector2(0.45, 0.45);
    return m;
  },
  carbonHandle: () => {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0x24282e, roughness: 0.26, metalness: 0.34,
      clearcoat: 0.92, clearcoatRoughness: 0.08
    });
    applyCustomMap(m, 'map', 'reel_baitcaster_carbon_handle_slimshi.jpg', {
      repeat: [2, 3], srgb: true,
      onApply: (mat) => { mat.color.setHex(0xdcdde2); }
    });
    applyCustomMap(m, 'bumpMap', 'reel_baitcaster_carbon_handle_slimshi.jpg', {
      repeat: [2, 3], srgb: false,
      onApply: (mat) => { mat.bumpScale = 0.00055; }
    });
    return m;
  },
  carbonDrag: () => {
    const m = M.microHardwareAtlas({ color: 0xd8dce0, metalness: 0.38, roughness: 0.34, clearcoat: 0.58 });
    return m;
  },
  handleRivetCap: () => M.microHardwareAtlas({ color: 0xf6eee2, metalness: 0.95, roughness: 0.16, clearcoat: 0.76 }),
  wormLevelWindAtlas: () => M.microHardwareAtlas({ color: 0xeef2f6, metalness: 0.94, roughness: 0.14, clearcoat: 0.72 }),
  clickerBearingAtlas: () => M.microHardwareAtlas({ color: 0xe8edf2, metalness: 0.95, roughness: 0.18, clearcoat: 0.62 }),
  microHardwareAtlas: ({ color = 0xffffff, metalness = 0.88, roughness = 0.22, clearcoat = 0.68 } = {}) => {
    const m = new THREE.MeshPhysicalMaterial({ color, metalness, roughness, clearcoat, clearcoatRoughness: 0.08 });
    applyOptionalCustomStem(m, 'map', 'reel_carbon_drag_washer_rivet_atlas', {
      clampEdge: true, srgb: true,
      onApply: (mat) => { mat.color.setHex(color); }
    });
    applyOptionalCustomStem(m, 'bumpMap', 'reel_carbon_drag_washer_rivet_atlas', {
      clampEdge: true, srgb: false,
      onApply: (mat) => { mat.bumpScale = 0.00045; }
    });
    return m;
  },
  precisionDragDial: (tintColor = 0xd8dde4) => {
    const m = new THREE.MeshPhysicalMaterial({
      color: tintColor,
      metalness: 0.92,
      roughness: 0.20,
      clearcoat: 0.66,
      clearcoatRoughness: 0.07,
      normalMap: customNormalTex('reel_drag_dial_knurl_ticks_normal_map', { clampEdge: true }),
      normalScale: new THREE.Vector2(0.68, 0.68)
    });
    applyOptionalCustomStem(m, 'map', 'reel_drag_dial_knurl_ticks_uv', {
      clampEdge: true, srgb: true,
      onApply: (mat) => { mat.color.setHex(tintColor); }
    });
    return m;
  },
  bailRollerTiN: () => {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0xf4dca0,
      metalness: 0.98,
      roughness: 0.11,
      clearcoat: 0.82,
      clearcoatRoughness: 0.04
    });
    applyOptionalCustomStem(m, 'map', 'reel_titanium_bail_roller_rotor_uv', {
      repeat: [1, 0.46], offset: [0, 0.01], clampT: true, srgb: true,
      onApply: (mat) => { mat.color.setHex(0xffffff); }
    });
    applyOptionalCustomStem(m, 'bumpMap', 'reel_titanium_bail_roller_rotor_uv', {
      repeat: [1, 0.46], offset: [0, 0.01], clampT: true, srgb: false,
      onApply: (mat) => { mat.bumpScale = 0.00038; }
    });
    return m;
  },
  rotorArmSculpted: (bodyColor = 0x343a42) => {
    const tint = new THREE.Color(bodyColor).lerp(new THREE.Color(0xffffff), 0.64);
    const m = new THREE.MeshPhysicalMaterial({
      color: bodyColor,
      metalness: 0.90,
      roughness: 0.15,
      clearcoat: 0.92,
      clearcoatRoughness: 0.06
    });
    applyOptionalCustomStem(m, 'map', 'reel_titanium_bail_roller_rotor_uv', {
      repeat: [1, 0.48], offset: [0, 0.50], clampT: true, srgb: true,
      onApply: (mat) => { mat.color.copy(tint); }
    });
    applyOptionalCustomStem(m, 'bumpMap', 'reel_titanium_bail_roller_rotor_uv', {
      repeat: [1, 0.48], offset: [0, 0.50], clampT: true, srgb: false,
      onApply: (mat) => { mat.bumpScale = 0.00046; }
    });
    return m;
  },
  spoolSteppedLip: (color = 0xe0bc62, metalness = 1.0, roughness = 0.13) => {
    const m = new THREE.MeshPhysicalMaterial({
      color,
      metalness,
      roughness,
      clearcoat: 0.76,
      clearcoatRoughness: 0.05,
      normalMap: customNormalTex('reel_spool_lip_stepped_grooves_normal_map', { repeat: [2, 0.35], offset: [0, 0.65], clampT: true }),
      normalScale: new THREE.Vector2(0.54, 0.54)
    });
    return m;
  },
  walnut: () => {
    const m = new THREE.MeshPhysicalMaterial({
      map: walnutTex(),
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04
    });
    applyCustomMap(m, 'map', 'rod_walnut_burl_reelseat_spacer_slimshi.jpg', {
      repeat: [1.2, 1.2], srgb: true,
      onApply: (mat) => { mat.color.setHex(0xf4e4d4); }
    });
    applyCustomMap(m, 'bumpMap', 'rod_walnut_burl_reelseat_spacer_slimshi.jpg', {
      repeat: [1.2, 1.2], srgb: false,
      onApply: (mat) => { mat.bumpScale = 0.00085; }
    });
    return m;
  },
  rubber: () => new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.7 })
};

/* ---------- builders ---------- */
/* turned part: profile [[r, h], ...] round local +y */
function lathe(profile, mat, seg = 40) {
  const m = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), seg), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
/* the same, turned round local z (+h toward +z) */
function latheZ(profile, mat, seg = 40) { const m = lathe(profile, mat, seg); m.rotation.x = Math.PI / 2; return m; }
/* the same, turned round local x (+h toward +x) */
function latheX(profile, mat, seg = 40) { const m = lathe(profile, mat, seg); m.rotation.z = -Math.PI / 2; return m; }
/* polar-UV turned disc/dial/cap: maps (x, z) seamlessly around (cx, cy) within radius so radial tick marks & concentric rings have zero distortion */
function polarLathe(profile, mat, seg = 40, { cx = 0.5, cy = 0.5, radius = 0.48 } = {}) {
  const geo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), seg);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  let rMax = 1e-5;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    if (r > rMax) rMax = r;
  }
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, cx + radius * (pos.getX(i) / rMax), cy + radius * (pos.getZ(i) / rMax));
  }
  uv.needsUpdate = true;
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function polarLatheZ(profile, mat, seg = 40, opts) { const m = polarLathe(profile, mat, seg, opts); m.rotation.x = Math.PI / 2; return m; }
function polarLatheX(profile, mat, seg = 40, opts) { const m = polarLathe(profile, mat, seg, opts); m.rotation.z = -Math.PI / 2; return m; }
function remapGeoUV(geo, u0, u1, v0, v1, normalizeFromPos = false) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  if (normalizeFromPos) {
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), v = uv.getY(i);
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
    const spanU = Math.max(1e-6, maxU - minU), spanV = Math.max(1e-6, maxV - minV);
    for (let i = 0; i < uv.count; i++) {
      const nu = (uv.getX(i) - minU) / spanU, nv = (uv.getY(i) - minV) / spanV;
      uv.setXY(i, u0 + nu * (u1 - u0), v0 + nv * (v1 - v0));
    }
  } else {
    for (let i = 0; i < uv.count; i++) {
      const nu = clamp(uv.getX(i), 0, 1), nv = clamp(uv.getY(i), 0, 1);
      uv.setXY(i, u0 + nu * (u1 - u0), v0 + nv * (v1 - v0));
    }
  }
  uv.needsUpdate = true;
  return geo;
}
/* a flat outline with rounded edges: outline in the xy plane, centred on z */
function slab(points, depth, mat, bevel = 0.0012, curve = 12) {
  const sh = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
  return shapeSlab(sh, depth, mat, bevel, curve);
}
function shapeSlab(shape, depth, mat, bevel = 0.0012, curve = 24) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1e-4, depth - 2 * bevel), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: curve });
  g.translate(0, 0, -(depth - 2 * bevel) / 2);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = true;
  return m;
}
/* a slotted screw head; its axis is local y */
function screw(r, mat) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, r * 0.6, 14), mat));
  const slot = new THREE.Mesh(new THREE.BoxGeometry(r * 1.8, r * 0.3, r * 0.35), M.rubber()); slot.position.y = r * 0.3; g.add(slot);
  return g;
}
function chamferedHex(radius, depth, mat, capMat = mat) {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, depth, 6), mat);
  core.rotation.z = Math.PI / 2;
  g.add(core);
  const capGeo = new THREE.CylinderGeometry(radius * 0.84, radius, depth * 0.18, 6);
  for (const sd of [-1, 1]) {
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.rotation.z = Math.PI / 2;
    cap.position.x = sd * (depth * 0.5 + depth * 0.09);
    g.add(cap);
  }
  return g;
}
/* line wound on a spool: fine crossing turns; cached for non-PE lines (fly backing / mono) */
const lineTexCache = new Map();
function lineTexture(colors, braid) {
  const key = colors.join(',') + '|' + (braid ? 1 : 0);
  if (lineTexCache.has(key)) return lineTexCache.get(key);
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  const bandH = 256 / colors.length;
  colors.forEach((col, i) => { x.fillStyle = '#' + new THREE.Color(col).getHexString(); x.fillRect(0, i * bandH, 256, bandH + 1); });
  x.lineWidth = 1;
  for (let i = -256; i < 512; i += braid ? 3 : 4) {
    x.strokeStyle = `rgba(255,255,255,${braid ? 0.1 : 0.16})`; x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 60, 256); x.stroke();
    x.strokeStyle = 'rgba(0,0,0,0.12)'; x.beginPath(); x.moveTo(i + 2, 0); x.lineTo(i - 58, 256); x.stroke();
  }
  for (let y = 0; y < 256; y += 2) { x.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.04})`; x.fillRect(0, y, 256, 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.userData.shared = true;
  lineTexCache.set(key, t);
  return t;
}
function lineMat(colors, braid = false) {
  const m = new THREE.MeshPhysicalMaterial({ map: lineTexture(colors, braid), roughness: braid ? 0.75 : 0.22, clearcoat: braid ? 0 : 0.85, clearcoatRoughness: 0.06 });
  if (!braid) {
    m.normalMap = customNormalTex('line_fluorocarbon_waterbead_meniscus_normal_map', { repeat: [6, 3] });
    m.normalScale = new THREE.Vector2(0.24, 0.24);
    applyOptionalCustomStem(m, 'roughnessMap', 'line_fluorocarbon_wet_waterbead_roughness', { repeat: [6, 3], srgb: false });
  }
  return m;
}
/* 12-strand UHMWPE braid wound on a spool: pearl-silver `line_pe12_braided_helical_weave_albedo` +
   `line_pe12_braided_helical_normal_map`, multiplied in real time by the active 10 m 5-colour PE band! */
function peSpoolMat(repeat = [8, 4]) {
  const fb = peFallbackTex();
  const weaveRep = [repeat[0], Math.max(6, Math.round(repeat[1] * 2.5))];
  peBraidColor(1.85, SPOOL_COL, 0, { withMarks: false, smoothEdge: 0.35 });
  const m = new THREE.MeshPhysicalMaterial({
    color: SPOOL_COL.clone(),
    map: fb,
    normalMap: customNormalTex('line_pe12_braided_helical_normal_map', { repeat: weaveRep }),
    normalScale: new THREE.Vector2(0.52, 0.52),
    bumpMap: fb,
    bumpScale: 0.00075,
    roughness: 0.48,
    metalness: 0.06,
    sheen: 0.54,
    sheenRoughness: 0.32,
    clearcoat: 0.24,
    clearcoatRoughness: 0.22
  });
  applyOptionalCustomStem(m, 'map', 'line_pe12_braided_helical_weave_albedo', { repeat: weaveRep, srgb: true });
  applyOptionalCustomStem(m, 'bumpMap', 'line_pe12_braided_helical_weave_albedo', { repeat: weaveRep, srgb: false });
  return m;
}
function reelSpoolAccentMat(color, repeat = [1.5, 1], useSteppedLipNormal = false) {
  const m = M.anod(color);
  applyOptionalCustomStem(m, 'map', 'reel_spool_anodized_cnc_gold', {
    repeat, srgb: true,
    onApply: (mat) => { mat.color.setHex(color || 0xd8b256); }
  });
  applyOptionalCustomStem(m, 'bumpMap', 'reel_spool_anodized_cnc_gold', {
    repeat, srgb: false,
    onApply: (mat) => { mat.bumpScale = 0.00045; }
  });
  m.normalMap = useSteppedLipNormal
    ? customNormalTex('reel_spool_lip_stepped_grooves_normal_map', { repeat: [1, 1], clampT: true })
    : customNormalTex('reel_honeycomb_spool_normal_map', { repeat });
  m.normalScale = new THREE.Vector2(useSteppedLipNormal ? 0.50 : 0.42, useSteppedLipNormal ? 0.50 : 0.42);
  return m;
}
/* Sculpted 3D swept crank arm from a path of [x, y, z] points with rectangular rounded cross-section */
function sweptCrankArm(pts, r0, r1, mat) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const segs = 28, rad = 10;
  const geo = new THREE.TubeGeometry(curve, segs, 1, rad, false);
  const p = geo.attributes.position;
  const pt = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    curve.getPointAt(u, pt);
    const rx = r0[0] + (r1[0] - r0[0]) * u;
    const ryz = r0[1] + (r1[1] - r0[1]) * u;
    for (let j = 0; j <= rad; j++) {
      const k = i * (rad + 1) + j;
      if (k >= p.count) continue;
      nrm.set(p.getX(k) - pt.x, p.getY(k) - pt.y, p.getZ(k) - pt.z);
      p.setXYZ(k, pt.x + nrm.x * rx, pt.y + nrm.y * ryz, pt.z + nrm.z * ryz);
    }
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}
/* multi-section sculpted shell along local z; each section is { z, rx, ry, x, y, flat, crown, under } */
function loftSectionsZ(sections, mat, radial = 36) {
  const pos = [], uv = [], idx = [];
  const rings = sections.length;
  for (let i = 0; i < rings; i++) {
    const s = sections[i];
    for (let j = 0; j <= radial; j++) {
      const u = j / radial;
      const a = u * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const side = 1 - (s.flat || 0) * Math.pow(Math.abs(sa), 1.7);
      const crown = 1 + (s.crown || 0) * Math.max(0, sa);
      const under = 1 - (s.under || 0) * Math.max(0, -sa);
      pos.push(
        (s.x || 0) + ca * s.rx * side,
        (s.y || 0) + sa * s.ry * crown * under,
        s.z
      );
      uv.push(u, i / Math.max(1, rings - 1));
      if (i < rings - 1 && j < radial) {
        const a0 = i * (radial + 1) + j;
        const b0 = a0 + radial + 1;
        idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
      }
    }
  }
  const addCap = (si, flip) => {
    const base = si * (radial + 1);
    const c = sections[si];
    const ci = pos.length / 3;
    pos.push(c.x || 0, c.y || 0, c.z);
    uv.push(0.5, si / Math.max(1, rings - 1));
    for (let j = 0; j < radial; j++) {
      if (flip) idx.push(ci, base + j + 1, base + j);
      else idx.push(ci, base + j, base + j + 1);
    }
  };
  addCap(0, true);
  addCap(rings - 1, false);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/* merge the meshes that are direct children of each group (recursively), one per material;
   moving parts are their own groups, so they keep moving */
function bake(group) {
  for (const c of [...group.children]) if (!c.isMesh && c.children.length) bake(c);
  const by = new Map(), drop = [];
  for (const c of group.children) {
    if (!c.isMesh) continue;
    c.updateMatrix();
    const g = (c.geometry.index ? c.geometry : c.geometry).clone().applyMatrix4(c.matrix);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const k = c.material.uuid;
    if (!by.has(k)) by.set(k, { mat: c.material, list: [] });
    by.get(k).list.push(g.index ? g : g);
    drop.push(c);
  }
  for (const c of drop) group.remove(c);
  for (const { mat, list } of by.values()) {
    const allIdx = list.every((x) => x.index);
    const merged = mergeGeometries(allIdx ? list : list.map((x) => (x.index ? x.toNonIndexed() : x)));
    if (!merged) continue;
    const m = new THREE.Mesh(merged, mat); m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

/* the reel's frame on the rod */
function makePlace(g, onTopDefault) {
  const up = new THREE.Vector3(), right = new THREE.Vector3(), m = new THREE.Matrix4(), back = new THREE.Vector3();
  return function place(at, axis, onTop = onTopDefault) {
    g.position.copy(at);
    back.copy(axis).negate();
    up.set(0, 1, 0).addScaledVector(axis, -axis.y);
    if (up.lengthSq() < 1e-6) up.set(0, 0, 1);
    up.normalize();
    if (!onTop) up.negate();
    right.crossVectors(up, back).normalize();
    m.makeBasis(right, up, back);
    g.quaternion.setFromRotationMatrix(m);
  };
}

/* contact shapes given in a part's own frame (see contact_slimshi.js), moved into the world with
   that part's matrix; sc is the part's uniform scale, applied to radii and half sizes */
const SV = new THREE.Vector3();
function pushShapes(out, obj, list, sc = 1) {
  const m = obj.matrixWorld;
  for (const s of list) {
    const o = { t: s.t, n: s.n };
    if (s.t === 'cap' || s.t === 'cyl') { o.a = s.a.clone().applyMatrix4(m); o.b = s.b.clone().applyMatrix4(m); o.r = s.r * sc; }
    else if (s.t === 'box') {
      o.c = s.c.clone().applyMatrix4(m);
      o.x = SV.set(1, 0, 0).transformDirection(m).clone(); o.y = SV.set(0, 1, 0).transformDirection(m).clone(); o.z = SV.set(0, 0, 1).transformDirection(m).clone();
      o.h = s.h.map((v) => v * sc); o.rr = (s.rr || 0) * sc;
    } else if (s.t === 'sph') { o.c = s.c.clone().applyMatrix4(m); o.r = s.r * sc; }
    out.push(o);
  }
  return out;
}
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const box = (n, c, h, rr = 0) => ({ t: 'box', n, c, h, rr });
const cyl = (n, a, b, r) => ({ t: 'cyl', n, a, b, r });
const cap = (n, a, b, r) => ({ t: 'cap', n, a, b, r });
/* How much line is on a spool: the wound radius shrinks as line goes out, by area (each turn is
   one line thick): r = sqrt(rA^2 + (rF^2 - rA^2) * left). `cap` is the spool's capacity in metres. */
function fillRadius(rA, rF, out, cap) {
  const left = Math.min(1, Math.max(0, 1 - out / cap));
  return Math.sqrt(rA * rA + (rF * rF - rA * rA) * left);
}
/* What turned, and what turned it. Every reel keeps these, and nothing else writes them:
     crank   the angle the CRANK has been wound through by a hand (radians, signed) — only
             turn() advances it, so a spool spinning because line is going out never does;
     spool   the spool's own total angle, however it was turned;
     out     the line that is out (metres), and paid: the line that went out against the drag
             or in free spool.
   The coupling checks in tools_slimshi read them to say whether a hand moved what moved, and
   whether the spool turned by as much as the line that left it. */
/* The handle's turn as it is SEEN. The modes say how fast the hand winds, and that switches on
   and off from one frame to the next (a held button against a drag that slips and grips), so a
   crank set straight from it started and stopped in jerks. The handle has mass and so does the
   hand: its speed eases toward the wound rate in about a tenth of a second, and its angle is the
   integral of that speed. What the reel counts as wound (LOG) still uses the true rate. */
export const GEAR_RATIOS = Object.freeze([0.45, 0.70, 1.00, 1.35, 1.75]);
export function gearMulFor(gear = 3) {
  const idx = clamp(Math.round(Number(gear) || 3) - 1, 0, 4);
  return GEAR_RATIOS[idx];
}

/* Smooth rotational-inertia damper. For geared reels the signed step drives two paths:
   positive rotation winds through the handle, while negative rotation slips at the spool. */
function crankEase({ antiReverse = true, tau = 0.11 } = {}) {
  let omega = 0;
  const step = (rate, dt, opts = null) => {
    const dragOut = opts && Number.isFinite(opts.dragOut) ? opts.dragOut : 0;
    const gearScale = (opts && opts.applyGear && opts.gear != null) ? gearMulFor(opts.gear) : 1;
    let target = 0;
    const paying = dragOut > (antiReverse ? 0 : 0.35);
    if (antiReverse && dt === undefined) {
      if (paying || rate < 0) { omega = 0; return Math.min(rate, 0); }
      return rate;
    }
    if (paying) {
      const base = (opts && opts.baseRate) || 12;
      const dragK = clamp(0.65 + (dragOut - 0.35) * 0.75, 0.65, 1.25);
      target = -0.55 * base * dragK * (antiReverse ? Math.min(1, dragOut / 0.35) : 1);
    } else if (rate > 0) {
      target = Math.abs(rate) * gearScale;
    } else if (rate < (antiReverse ? 0 : -0.35)) {
      target = -0.55 * Math.abs(rate);
    }
    const safeDt = Math.max(0, Math.min(dt || 0.016, 0.1));
    const k = 1 - Math.exp(-safeDt / Math.max(0.03, tau));
    // The clutch switches drive paths immediately. Only the active shaft eases in.
    if (antiReverse && target * omega < 0) omega = 0;
    omega += (target - omega) * k;
    if (Math.abs(omega) < 1e-3 && target === 0) omega = 0;
    return omega * safeDt;
  };
  step.reset = () => { omega = 0; };
  step.omega = () => antiReverse ? Math.max(0, omega) : omega;
  return step;
}
/* CNC perforated large-arbor radial spoke disc in local YZ plane (extruded along +X) */
function perforatedSpokeDisc(rOuter, rInner, nSpokes, portR0, portR1, depth, mat, spokeHalfRad = 0.15) {
  const sh = new THREE.Shape();
  sh.absarc(0, 0, rOuter, 0, Math.PI * 2, false);
  if (rInner > 0.001) {
    const centerHole = new THREE.Path();
    centerHole.absarc(0, 0, rInner, 0, Math.PI * 2, true);
    sh.holes.push(centerHole);
  }
  const sector = (Math.PI * 2) / nSpokes;
  for (let i = 0; i < nSpokes; i++) {
    const a0 = i * sector + spokeHalfRad;
    const a1 = (i + 1) * sector - spokeHalfRad;
    if (a1 - a0 <= 0.08) continue;
    const hole = new THREE.Path();
    const N = 10;
    for (let k = 0; k <= N; k++) {
      const a = a0 + (a1 - a0) * (k / N);
      const x = Math.cos(a) * portR1, y = Math.sin(a) * portR1;
      if (k === 0) hole.moveTo(x, y); else hole.lineTo(x, y);
    }
    for (let k = N; k >= 0; k--) {
      const a = a0 + (a1 - a0) * (k / N);
      hole.lineTo(Math.cos(a) * portR0, Math.sin(a) * portR0);
    }
    hole.closePath();
    sh.holes.push(hole);
  }
  const m = shapeSlab(sh, depth, mat, Math.min(0.00055, depth * 0.24), 28);
  m.rotation.y = Math.PI / 2;
  return m;
}
function turnLog() { return { crank: 0, spool: 0, out: 0, paid: 0, wound: 0 }; }

/* Line out, told by the game every frame (setLineOut). Whatever left the reel without a payOut()
   call (a cast, a free-spool drop the method did not report) is returned as `free`, so the spool
   turns for it exactly once. */
function lineLedger() {
  const L = { out: 0, paid: 0, set: false };
  L.step = (m) => {
    if (!(m >= 0)) return 0;
    const d = m - L.out;
    L.out = m;
    if (!L.set || Math.abs(d) > 25) { L.set = true; L.paid = 0; return 0; }   // a new cast or a reset: no spin
    const free = Math.max(0, d - L.paid);
    L.paid = Math.max(0, L.paid - Math.max(0, d));
    return free;
  };
  return L;
}

/* ======================= spinning ======================= */
/* A spinning reel, part by part. Real proportions at size 1 (a 2500): foot 54 x 13 mm, stem
   26 mm, body 31 wide x 46 long x 44 tall, rotor 47 across, skirted spool dia 44 with 22 mm of
   line stroke, crank radius 30 mm, T-knob 26 mm; about 90 mm from the rear cap to the drag knob.
   Locals: +y away from the blank (down on a rod), -z toward the tip, +x the handle side;
   the foot's underside is at y = 0, and the whole part sits at y = SEAT in the reel's frame. */
export function spinningReel({ size = 1, lineColor = 0x8fc2a8, accent = 0xb8862e, body: bodyColor = 0x1c2024, spoolCap: specCap = 0, spool: specSpool = 0 } = {}) {
  const s = size;
  const g = new THREE.Group();
  const body = new THREE.Group(); body.scale.setScalar(s); body.position.y = SEAT; g.add(body);
  const bm = M.flagshipBody(bodyColor || 0x343a42), am = M.champagne(accent), spoolAm = reelSpoolAccentMat(accent, [1.8, 1.1], true), ch = M.chrome(), st = M.steel(), rb = M.rubber(), ck = M.cork(), tiGold = M.nitrideGold(0xe0bc62);
  const rotorMat = M.rotorArmSculpted(bodyColor || 0x343a42), rollerTiNMat = M.bailRollerTiN(), rivetCapMat = M.handleRivetCap();
  const AX = 0.058;                                      // spool axis, below the foot
  const FT = 0.027;                                      // half the foot's length (a 54 mm foot)
  // foot: a flat tongue 54 x 13 mm with a low crown, its underside seated in the reel seat
  const foot = slab([[-FT, 0.0012], [FT, 0.0012], [FT - 0.004, 0.0055], [-FT + 0.004, 0.0055]], 0.013, bm, 0.001);
  foot.rotation.y = Math.PI / 2; body.add(foot);
  // stem: a moulded leg from the foot down to the gearbox
  {
    const leg = new THREE.Shape();
    leg.moveTo(-0.002, 0.004);
    leg.lineTo(0.012, 0.004);
    leg.bezierCurveTo(0.0128, 0.016, 0.015, 0.026, 0.0172, AX - 0.022);
    leg.lineTo(-0.0042, AX - 0.022);
    leg.bezierCurveTo(-0.003, 0.026, -0.006, 0.014, -0.002, 0.004);
    const m = shapeSlab(leg, 0.011, bm, 0.002); m.rotation.y = Math.PI / 2; body.add(m);
    // a rib down the back of the stem
    const rib = new THREE.Mesh(new RoundedBoxGeometry(0.0045, AX - 0.034, 0.006, 2, 0.0018), bm);
    rib.position.set(0, (AX - 0.034) / 2 + 0.008, 0.0122); rib.rotation.x = 0.12; body.add(rib);
  }
  // gearbox: a squat housing, 31 wide x 44 tall x 46 long, a right screw-cap, the left drive plate
  {
    const gb = loftSectionsZ([
      { z: -0.020, rx: 0.014, ry: 0.016, y: AX + 0.001, flat: 0.16, crown: 0.08 },
      { z: -0.008, rx: 0.019, ry: 0.021, y: AX + 0.003, flat: 0.24, crown: 0.10, under: 0.08 },
      { z: 0.007, rx: 0.023, ry: 0.023, y: AX + 0.002, flat: 0.28, crown: 0.12, under: 0.10 },
      { z: 0.020, rx: 0.018, ry: 0.018, y: AX + 0.001, flat: 0.18, crown: 0.06 }
    ], bm, 44);
    body.add(gb);
    // right-side dust cap (-x in local = world right since spinning reel hangs with !onTop)
    const cov = latheZ([[0, 0], [0.0112, 0], [0.0126, 0.0018], [0.0122, 0.0038], [0, 0.0044]], bm, 32);
    cov.scale.set(1, 1.42, 1); cov.rotation.y = -Math.PI / 2; cov.position.set(-0.0146, AX, 0.008); body.add(cov);
    // machined drive-gear plate on +x (angler's LEFT side, facing first-person camera!)
    const pl = lathe([[0, 0], [0.0138, 0], [0.0148, 0.0014], [0.0142, 0.0030], [0, 0.0034]], am, 40);
    pl.rotation.z = -Math.PI / 2; pl.position.set(0.0142, AX, 0.006); body.add(pl);
    for (const [x, z, sd] of [[0.0144, -0.004, -1], [0.0144, 0.02, -1], [-0.0148, 0.022, 1]]) { const sc = screw(0.0011, st); sc.rotation.z = sd * Math.PI / 2; sc.position.set(x, AX + 0.011, z); body.add(sc); }
    // rear cap, the one-way anti-reverse lever and its stop pin
    const rc = latheZ([[0, 0], [0.0085, 0], [0.0098, 0.003], [0.0074, 0.006], [0, 0.0065]], bm, 28); rc.position.set(0, AX + 0.001, 0.027); body.add(rc);
    const ar = new THREE.Mesh(new RoundedBoxGeometry(0.0036, 0.0055, 0.012, 2, 0.0016), am); ar.position.set(0, AX - 0.0155, 0.019); ar.rotation.x = 0.5; body.add(ar);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.0045, 8), st); pin.rotation.x = Math.PI / 2; pin.position.set(0, AX - 0.0185, 0.0105); body.add(pin);
  }
  /* rotor: a cup round the spool's rear, two arms swept forward, the bail hinged at their tips */
  const rotor = new THREE.Group(); rotor.position.set(0, AX, -0.012); body.add(rotor);
  const bailPivot = new THREE.Group(); bailPivot.position.set(0, 0, -0.036); rotor.add(bailPivot);
  let ARC = 0, BR = 0;                                   // the bail wire's arc and radius
  {
    const cup = latheZ([[0.0125, 0.012], [0.0125, -0.004], [0.0202, -0.010], [0.0218, -0.008], [0.0222, -0.001], [0.0204, 0.007], [0.0172, 0.012]], rotorMat, 48);
    rotor.add(cup);
    const ARM = 0.030;                                   // arm length past the cup's rim
    for (const sd of [-1, 1]) {
      const arm = slab([[-0.0058, 0], [0.0058, 0], [0.0044, ARM - 0.004], [-0.003, ARM], [-0.0058, ARM - 0.006]], 0.0052, rotorMat, 0.0018);
      remapGeoUV(arm.geometry, 0, 1, 0, 1, true);
      arm.rotation.set(Math.PI / 2, sd * 0.05, 0);       // the outline's +y turns to -z: forward
      arm.position.set(sd * 0.0228, 0, -0.008);
      rotor.add(arm);
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 4;
      const w = new THREE.Mesh(new RoundedBoxGeometry(0.0028, 0.0105, 0.0068, 1, 0.0009), rb);
      w.position.set(Math.cos(a) * 0.0192, Math.sin(a) * 0.0192, -0.0045); w.rotation.z = a; rotor.add(w);
    }
    /* the bail: heavy-duty one-piece chrome wire from hinge arm round the FRONT of the spool to
       the line-roller guide housing — flips open ~92° for casting */
    ARC = Math.PI * 0.84;
    BR = 0.0238;                                         // just outside the spool lip (22 mm)
    const wire = new THREE.Mesh(new THREE.TorusGeometry(BR, 0.00082, 8, 44, ARC), ch);
    wire.rotation.z = Math.PI / 2 + ARC / 2 - 0.05;      // the gap sits at the back, a touch left
    bailPivot.add(wire);
    // the line roller: one-piece tapered bail-wire transition cone + teardrop cam housing on +x + V-grooved TiN gold line roller
    const housing = new THREE.Mesh(new RoundedBoxGeometry(0.0058, 0.0080, 0.0110, 2, 0.0020), rotorMat);
    housing.position.set(BR - 0.0016, -0.0012, 0.0022); housing.rotation.z = -0.28; bailPivot.add(housing);
    const wireCone = new THREE.Mesh(new THREE.CylinderGeometry(0.00084, 0.0020, 0.0054, 14), ch);
    wireCone.position.set(BR - 0.0002, 0.0036, 0.0012); wireCone.rotation.z = 0.22; bailPivot.add(wireCone);
    // V-grooved titanium-nitride anti-twist line roller flanked by twin stepped chrome dust shields
    const roller = lathe([[0.0014, -0.0034], [0.0027, -0.0032], [0.0023, -0.0012], [0.0019, 0.0], [0.0023, 0.0012], [0.0027, 0.0032], [0.0014, 0.0034]], rollerTiNMat, 24);
    roller.rotation.x = Math.PI / 2;
    roller.position.set(BR + 0.0012, -0.0016, 0.0022); bailPivot.add(roller);
    const rollerCollarGeo = new THREE.CylinderGeometry(0.00285, 0.00265, 0.0011, 18);
    for (const dz of [-0.0034, 0.0034]) {
      const collar = new THREE.Mesh(rollerCollarGeo, ch);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(BR + 0.0012, -0.0016, 0.0022 + dz);
      bailPivot.add(collar);
    }
    const rollerNut = chamferedHex(0.00155, 0.0082, am, tiGold);
    rollerNut.position.set(BR + 0.0012, -0.0016, 0.0022);
    rollerNut.rotation.x = Math.PI / 2;
    bailPivot.add(rollerNut);
    // the hinge: a boss on the -x arm and its pivot screw
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.010, 16), bm);
    boss.position.set(-BR + 0.0016, -0.0012, 0.0022); bailPivot.add(boss);
    const pv = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 0.012, 10), ch);
    pv.position.copy(boss.position); bailPivot.add(pv);
  }
  /* spool: deep machined arbor + rear skirt + bevelled AR-C front lip + carbon drag stack;
     8-strand PE braid cylinder scales radially with `fill = clamp(1 - lineOut / spoolCap, 0.25, 1.0)`
     to expose deep anodized cup walls when a monster strips line, and its outer colour tracks the
     live 10 m 5-colour PE band! */
  const spoolG = new THREE.Group(); spoolG.position.set(0, AX, -0.020); body.add(spoolG);
  const R_SPIN_FULL = 0.0196;
  let spoolLineMat = null;
  {
    // Rear skirt with anodized honeycomb/gold band + machined waist grooves + deep inner arbor barrel
    spoolG.add(latheZ([
      [0.0184, 0.0068], [0.0212, 0.0060], [0.0223, 0.0024], [0.0219, 0.0002],
      [0.0223, -0.0018], [0.0209, -0.0033], [0.0046, -0.0036], [0.0046, -0.0230], [0.0206, -0.0234]
    ], spoolAm, 48));
    for (const gz of [0.0038, -0.0014]) {
      const grRing = new THREE.Mesh(new THREE.TorusGeometry(0.0220, 0.00032, 6, 44), tiGold);
      grRing.position.z = gz;
      spoolG.add(grRing);
    }
    // Spring-loaded shield line-clip tab on the spool skirt
    const lineClip = new THREE.Mesh(new RoundedBoxGeometry(0.0036, 0.0009, 0.0042, 2, 0.0004), tiGold);
    lineClip.position.set(0.0222, 0, 0.0016);
    lineClip.rotation.y = Math.PI / 2;
    spoolG.add(lineClip);
    // Machined lightening flutes around the skirt
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 0.0021, 10), spoolAm);
      fl.position.set(Math.cos(a) * 0.0218, Math.sin(a) * 0.0218, 0.0015);
      fl.rotation.z = a + Math.PI / 2;
      spoolG.add(fl);
    }
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.0010, 0.0062, 0.0013), bm);
      slot.position.set(Math.cos(a) * 0.0205, Math.sin(a) * 0.0205, 0.0012);
      slot.rotation.z = a;
      spoolG.add(slot);
    }
    // 8-strand PE wound line cylinder (inner radius 0.0032 sits inside 0.0046 metal arbor)
    spoolLineMat = peSpoolMat([9, 4]);
    spoolG.add(latheZ([
      [0.0032, -0.0035], [R_SPIN_FULL * 0.96, -0.0035], [R_SPIN_FULL, -0.0050],
      [R_SPIN_FULL, -0.0215], [R_SPIN_FULL * 0.95, -0.0231], [0.0032, -0.0231]
    ], spoolLineMat, 48));
    // Dual-angle AR-C V-bevelled TiN gold stepped propulsion lip, carbon-fibre drag washer stack & laser-graduated drag bezel
    const lipBodyMat = M.spoolSteppedLip(bodyColor || 0x343a42, 0.90, 0.14);
    const lipGoldMat = M.spoolSteppedLip(0xe0bc62, 1.0, 0.12);
    spoolG.add(latheZ([[0.0155, -0.0233], [0.0206, -0.0237], [0.0221, -0.0252], [0.0210, -0.0274], [0.0156, -0.0277]], lipBodyMat, 48));
    spoolG.add(latheZ([[0.0204, -0.0239], [0.0227, -0.0254], [0.0225, -0.0264], [0.0212, -0.0272], [0.0202, -0.0266]], lipGoldMat, 48));
    spoolG.add(latheZ([[0.0215, -0.0247], [0.0225, -0.0256], [0.0217, -0.0266], [0.0206, -0.0264]], ch, 48));
    spoolG.add(polarLatheZ([[0.0062, -0.0275], [0.0156, -0.0278], [0.0166, -0.0289]], M.carbonDrag(), 36, { cx: 0.25, cy: 0.75, radius: 0.23 }));
    spoolG.add(polarLatheZ([[0.0042, -0.0286], [0.0098, -0.0287], [0.0102, -0.0292]], M.clickerBearingAtlas(), 32, { cx: 0.75, cy: 0.25, radius: 0.23 }));
    const knurlDragMat = M.precisionDragDial(0xe6dfd0);
    spoolG.add(polarLatheZ([[0.0086, -0.0288], [0.0124, -0.0295], [0.0124, -0.0322], [0.0112, -0.0330]], knurlDragMat, 36));
    spoolG.add(latheZ([[0, -0.0408], [0.0036, -0.0407], [0.0082, -0.0398], [0.0109, -0.0376], [0.0116, -0.0342], [0.0104, -0.0303], [0.0088, -0.0285]], rb, 42));
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.BoxGeometry(0.0015, 0.0014, 0.0076), spoolAm);
      petal.position.set(Math.cos(a) * 0.0116, Math.sin(a) * 0.0116, -0.0342);
      petal.rotation.set(0.24, 0, a);
      spoolG.add(petal);
    }
  }
  /* Left-side 3D swept handle (`handleSide = -1`):
     Because a spinning reel hangs under the rod (`!onTop`), `makePlace(g, false)` orients local `+x`
     directly to the angler's WORLD LEFT (`-X_world`), completely clear of the spool on the camera-facing
     left side! Swept machined 3D dog-leg arm + two-tone Cork/EVA ergonomic T-knob. */
  const handle = new THREE.Group(); handle.position.set(0.0152, AX, 0.006); body.add(handle);
  const KX = 0.044, KY = 0.033, knobG = new THREE.Group();
  {
    // Hex/fluted screw-in folding-nut collar on the left gear hub
    const nut = lathe([[0, 0], [0.0064, 0], [0.0070, 0.0045], [0.0052, 0.0095], [0, 0.010]], am, 24);
    nut.rotation.z = -Math.PI / 2; handle.add(nut);
    const foldHex = chamferedHex(0.0058, 0.0084, am, tiGold);
    foldHex.position.set(0.0018, 0, 0);
    handle.add(foldHex);
    // 3D outward-swept sculpted forged-carbon crank arm (sweeps well clear of the 23.8 mm rotor/bail!)
    const arm3d = sweptCrankArm([
      [0.0075, -0.004, 0.000],
      [0.0125, 0.004, -0.0015],
      [0.0225, 0.019, -0.0020],
      [0.0295, KY, 0.000]
    ], [0.0024, 0.0042], [0.0020, 0.0032], M.carbonHandle());
    handle.add(arm3d);
    const elbowBoss = polarLathe([[0, 0], [0.0038, 0], [0.0038, 0.0035], [0, 0.004]], rivetCapMat, 18, { cx: 0.75, cy: 0.75, radius: 0.23 });
    elbowBoss.rotation.z = -Math.PI / 2; elbowBoss.position.set(0.0285, KY, 0); handle.add(elbowBoss);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0020, 0.0020, KX - 0.030, 12), st);
    stem.rotation.z = Math.PI / 2; stem.position.set(0.030 + (KX - 0.030) / 2, KY, 0); handle.add(stem);
    knobG.position.set(KX, KY, 0); handle.add(knobG);
    // Contoured soft-touch EVA + natural AAAA cork T-knob with anodized gold stem collar & CNC pin-spanner rivet end-cap
    const tkStemCollar = lathe([[0.0020, 0], [0.0040, 0.0005], [0.0040, 0.0022], [0.0032, 0.0028]], am, 18);
    tkStemCollar.rotation.z = Math.PI / 2; tkStemCollar.position.set(-0.0061, 0, 0); knobG.add(tkStemCollar);
    const tkEva = new THREE.Mesh(new RoundedBoxGeometry(0.0122, 0.027, 0.0102, 4, 0.0046), M.softEva());
    knobG.add(tkEva);
    const tkCork = new THREE.Mesh(new RoundedBoxGeometry(0.0086, 0.0175, 0.0108, 3, 0.0036), ck);
    knobG.add(tkCork);
    const tc = polarLathe([[0, 0], [0.0038, 0], [0.0038, 0.0018], [0, 0.0025]], rivetCapMat, 20, { cx: 0.75, cy: 0.75, radius: 0.23 });
    tc.rotation.z = -Math.PI / 2; tc.position.set(0.0061, 0, 0); knobG.add(tc);
  }
  bake(body);
  const lineMesh = spoolG.children.find((c) => c.material === spoolLineMat);
  // the line from the spool over the bail roller: tinted dynamically with the active PE colour
  const wind = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: 0xf4f2e6, transparent: true, opacity: 0.9 }));
  wind.frustumCulled = false; g.add(wind);
  const ROLL = new THREE.Vector3(BR + 0.0012, -0.0016, 0.0022);    // the roller, in the bail's frame
  const ledger = lineLedger();
  const spoolCap = specCap || specSpool || Math.round(110 * s * s);
  const GEAR_SPIN = 5.6;                                           // authentic 5.6 : 1 bevel gear ratio
  let spin = 0, bailA = 0, bailT = 0, bailLift = 0, bailLiftT = 0, spiral = 0, rLine = R_SPIN_FULL * s, coneAct = 0;
  const crank = crankEase();
  // Bail stops: closed (0) to ~92° open (-92° = -1.6057 rad)
  const bailT0 = 0, bailT1 = -92 * Math.PI / 180;
  let bailK = 0, bailDriven = false;
  const LOG = turnLog();
  const P1 = new THREE.Vector3(), P2 = new THREE.Vector3();

  function applySpoolFill(outM) {
    const fill = clamp(1 - outM / spoolCap, 0.25, 1.0);
    rLine = R_SPIN_FULL * s * fill;
    if (lineMesh) lineMesh.scale.set(fill, fill, 1);
  }
  function updateSpoolColor(sTotal) {
    peBraidColor(sTotal, SPOOL_COL, 0, { withMarks: false, smoothEdge: 0.35 });
    if (spoolLineMat) spoolLineMat.color.copy(SPOOL_COL);
    wind.material.color.copy(SPOOL_COL);
  }

  const R = {
    group: g, handle, rotor, spool: spoolG, bailPivot, bailOpen: false, kind: 'spin', handleSide: -1,
    spoolCap, gearRatio: GEAR_SPIN,
    get omega() { return crank.omega(); },
    knobLocal: new THREE.Vector3(KX, KY, 0), knobG, knobKind: 'T',
    lineExit: new THREE.Vector3(0, AX * s, -0.046 * s),
    footHalf: 0.027 * s, footTop: 0.0043 * s + 0.0003,
    place: makePlace(g, false),
    setSeat(r) { body.position.y = r - 0.0012 * s + 0.0003; R.route(); },
    /* Three real spinning-reel operating states with ~0.11s flywheel rotational inertia:
       1. Winding (rate > 0): left handle turns strictly forward (+1) scaled by G1..G5 -> 5.6:1
          bevel gear spins rotor & bail roller while worm-shaft oscillates spool fore-and-aft.
       2. Active Drag Scream: the anti-reverse clutch locks the handle and rotor as the
          spool pays out line against the carbon drag stack.
       3. Bail Open: wire flips ~92°, rotor & handle stay 100% still, line spirals off front lip. */
    turn(rate, dt, opts = null) {
      if (dt === undefined) {
        const da = crank(rate || 0, dt, opts);
        if (da > 0) {
          spin += da;
          LOG.crank += da; LOG.wound += da * GEAR_SPIN * rLine;
          coneAct = clamp(coneAct + da * 2.5, 0, 1);
        } else if (da < 0 && !R.bailOpen) {
          const ds = -da * GEAR_SPIN * rLine;
          spoolG.rotation.z += ds / Math.max(1e-4, rLine);
          LOG.paid += ds;
        }
      } else if (R.bailOpen && !(rate > 0)) {
        crank.reset();
        if (rate < 0) {
          const ds = -rate * dt * GEAR_SPIN * rLine;
          spiral += ds / Math.max(1e-4, rLine);
        }
        coneAct += (0 - coneAct) * Math.min(1, dt * 6);
      } else {
        const dSpin = crank(rate || 0, dt, opts);
        if (dSpin >= 0) {
          spin += dSpin;
          if (rate > 0) {
            LOG.crank += dSpin;
            LOG.wound += dSpin * GEAR_SPIN * rLine;
          }
          const targetAct = dSpin > 0.001 ? clamp(crank.omega() / 12, 0.25, 1) : 0;
          coneAct += (targetAct - coneAct) * Math.min(1, dt * (targetAct > coneAct ? 14 : 7));
        } else {
          const ds = (-dSpin) * GEAR_SPIN * rLine;
          spoolG.rotation.z += (-dSpin) * GEAR_SPIN;
          LOG.paid += ds;
          coneAct = clamp(coneAct + Math.min(1, (-dSpin / Math.max(1e-4, dt)) * 0.08) * dt * 8, 0, 1);
        }
      }
      handle.rotation.x = spin;
      // Keep ergonomic T-knob level in the angler's fingers while crank orbits
      knobG.rotation.x = -spin - Math.PI / 2;
      // 5.6 : 1 bevel gear drives rotor & bail arm around longitudinal shaft
      rotor.rotation.z = -spin * GEAR_SPIN;
      // Locomotive / worm-shaft cross-wind oscillation strokes spool evenly fore-and-aft
      const osc = (2 / Math.PI) * Math.asin(0.92 * Math.sin(spin * 0.95));
      spoolG.position.z = -0.020 + 0.0022 * osc;
      if (bailDriven) { bailA = bailT0 + (bailT1 - bailT0) * bailK; bailDriven = false; }
      else bailA += (bailT - bailA) * Math.min(1, (dt || 0.016) * 18);
      bailLift += (bailLiftT - bailLift) * Math.min(1, (dt || 0.016) * 12);
      bailPivot.rotation.x = bailA + (R.bailOpen ? 0 : -0.18 * bailLift);
      R.route();
    },
    route() {
      body.updateMatrix(); rotor.updateMatrix(); bailPivot.updateMatrix(); spoolG.updateMatrix();
      const zc = spoolG.position.z - 0.009;
      const rLocal = rLine / s;
      if (!R.bailOpen && bailA > -0.4) {
        P1.copy(ROLL).applyMatrix4(bailPivot.matrix).applyMatrix4(rotor.matrix);   // body frame
        const a = Math.atan2(P1.y - AX, P1.x);
        P2.set(Math.cos(a) * rLocal, AX + Math.sin(a) * rLocal, zc + 0.006);
        P1.applyMatrix4(body.matrix); P2.applyMatrix4(body.matrix);
        R.lineExit.copy(P1);
        const w = wind.geometry.attributes.position;
        w.setXYZ(0, P2.x, P2.y, P2.z); w.setXYZ(1, P1.x, P1.y, P1.z); w.needsUpdate = true;
        wind.visible = true;
      } else {
        P1.set(Math.cos(spiral) * (rLocal + 0.0032), AX + Math.sin(spiral) * (rLocal + 0.0032), spoolG.position.z - 0.026).applyMatrix4(body.matrix);
        R.lineExit.copy(P1);
        wind.visible = false;
      }
    },
    setBail(open) {
      this.bailOpen = !!open;
      bailT = this.bailOpen ? bailT1 : bailT0;
      if (this.bailOpen) crank.reset();
      if (!bailDriven) {
        bailK = this.bailOpen ? 1 : 0;
        bailA = bailT;
        bailPivot.rotation.x = bailA + (this.bailOpen ? 0 : -0.18 * bailLift);
        R.route();
      }
    },
    bailDrive(k) {
      bailK = clamp(k, 0, 1);
      bailDriven = true;
      bailA = bailT0 + (bailT1 - bailT0) * bailK;
      bailPivot.rotation.x = bailA + (R.bailOpen ? 0 : -0.18 * bailLift);
      R.route();
    },
    bailLift(k) { bailLiftT = clamp(k, 0, 1); },
    bailPreview(k) { bailLiftT = clamp(k, 0, 1); },
    bailK: () => bailK,
    bailPoint(out) {
      rotor.updateWorldMatrix(true, true);
      const a = Math.PI / 2 + ARC / 2 - 0.05 - ARC * 0.5;
      return out.set(Math.cos(a) * BR, Math.sin(a) * BR, 0).applyMatrix4(bailPivot.matrixWorld);
    },
    spoolFrontWorld(out) {
      body.updateWorldMatrix(true, false);
      return out.set(0, AX, spoolG.position.z - 0.025).applyMatrix4(body.matrixWorld);
    },
    conePhase: () => (R.bailOpen ? spiral : -spin * GEAR_SPIN),
    coneActivity: () => coneAct,
    /* Drag payout / free-lip spiral: anti-reverse locks handle & rotor still while spool turns! */
    payOut(m) {
      if (!(m > 0)) return;
      LOG.paid += m;
      coneAct = clamp(coneAct + m * 2.2, 0, 1);
      if (!this.bailOpen) { spoolG.rotation.z += m / Math.max(1e-4, rLine); ledger.paid += m; }
      else { spiral += m / Math.max(1e-4, rLine); ledger.paid += m; }
      R.route();
    },
    peel(ds) { R.payOut(ds); },
    setLineOut(m) {
      const free = ledger.step(m);
      LOG.out = m;
      applySpoolFill(ledger.out);
      updateSpoolColor(m + (R._guideLen || 1.85));
      if (free > 0) {
        coneAct = clamp(coneAct + free * 2.5, 0, 1);
        if (R.bailOpen) spiral += free / Math.max(1e-4, rLine);
        else spoolG.rotation.z += free / Math.max(1e-4, rLine);
      }
      R.route();
    },
    syncLineColor(sTotal, lineOutOpt) {
      updateSpoolColor(sTotal);
      if (!ledger.set && lineOutOpt > 0) applySpoolFill(lineOutOpt);
    },
    lineOnSpool() { return rLine; },
    log: LOG,
    shapes(out = []) {
      body.updateWorldMatrix(true, true);
      pushShapes(out, body, SPIN_SHAPES, s);
      pushShapes(out, knobG, SPIN_KNOB, s);
      bailPivot.updateWorldMatrix(true, true);
      pushShapes(out, bailPivot, SPIN_BAIL, s);
      return pushShapes(out, handle, SPIN_HANDLE, s);
    }
  };
  const SPIN_SHAPES = [
    box('foot', v3(0, 0.0034, 0), [0.0065, 0.0022, 0.027], 0.001),
    box('stem', v3(0, 0.02, -0.006), [0.0055, 0.016, 0.0095], 0.002),
    box('body', v3(0, AX, 0.012), [0.0153, 0.0225, 0.023], 0.011),
    cyl('spool', v3(0, AX, 0.0), v3(0, AX, -0.050), 0.0238),
    cyl('drag', v3(0, AX, -0.048), v3(0, AX, -0.061), 0.0114)
  ];
  const SPIN_KNOB = [box('knob', v3(0, 0, 0), [0.0061, 0.0135, 0.0051], 0.0046)];
  const SPIN_BAIL = (() => {
    const a0 = Math.PI / 2 + ARC / 2 - 0.05 - ARC * 0.5;
    const p = (t) => v3(Math.cos(a0 + t) * BR, Math.sin(a0 + t) * BR, 0);
    return [cap('bail', p(-0.32), p(0.32), 0.0016)];
  })();
  const SPIN_HANDLE = [
    cap('crank', v3(0.008, -0.004, 0), v3(0.0295, KY, 0), 0.0028),
    cap('crank', v3(0.030, KY, 0), v3(KX - 0.006, KY, 0), 0.0020),
    cyl('crank', v3(0, 0, 0), v3(0.0095, 0, 0), 0.0068)
  ];
  knobG.rotation.x = -Math.PI / 2;
  R.route();
  return R;
}

/* ======================= baitcaster ======================= */
/* A low-profile baitcaster. Real proportions: a foot 54 x 13 mm on a 30 mm stem, side plates 40
   tall x 62 long, 50 across the cheeks, a spool 34 across, a crank 40 mm from shaft to paddle.
   It sits on TOP of the blank, so +y is up; -z is toward the tip (the level-wind end), +x the
   handle side; the foot's underside is at y = 0. */
export function baitcaster({ lineColor = 0x2a5a3a, accent = 0xa8282a, body: bodyColor = 0x1a1d21, spoolCap: specCap = 0, spool: specSpool = 0 } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Group(); body.position.y = SEAT; g.add(body);
  const bm = M.darkGunmetalChrome(bodyColor || 0x2c333d), am = M.champagne(0xd2ab57), spoolAm = reelSpoolAccentMat(0xc89c34, [1.6, 1.1]), ch = M.chrome(), al = M.alu(0x4e545a), st = M.steel(), ck = M.cork(), tiGold = M.nitrideGold(0xe0bc62);
  applyCustomMap(bm, 'map', 'reel_baitcaster_gunmetal_pearl_coat_slimshi.jpg', {
    repeat: [2.2, 1.6],
    srgb: true,
    onApply: (mat) => {
      mat.color.setHex(0x2c333d);
      mat.metalness = 0.92;
      mat.roughness = 0.11;
      mat.envMapIntensity = 1.25;
    }
  });
  applyCustomMap(bm, 'bumpMap', 'reel_baitcaster_gunmetal_pearl_coat_slimshi.jpg', {
    repeat: [2.2, 1.6],
    srgb: false,
    onApply: (mat) => { mat.bumpScale = 0.0010; }
  });
  const SY = 0.030;                                        // spool axis, above the foot
  const HALF = 0.0245;                                     // half the width across the cheeks
  // foot: a 54 x 13 mm tongue with a crown, a stem up to the frame
  const foot = slab([[-0.027, 0.001], [0.027, 0.001], [0.0235, 0.0055], [-0.0235, 0.0055]], 0.013, bm, 0.001);
  foot.rotation.y = Math.PI / 2; body.add(foot);
  const stem = loftSectionsZ([
    { z: -0.006, rx: 0.0095, ry: 0.0042, y: 0.010, flat: 0.12 },
    { z: 0.010, rx: 0.0118, ry: 0.0070, y: 0.018, flat: 0.20, crown: 0.06 },
    { z: 0.018, rx: 0.0125, ry: 0.0085, y: SY - 0.011, flat: 0.24, crown: 0.08 }
  ], bm, 30);
  body.add(stem);
  // one-piece sculpted droplet frame with open thumb window and rounded palming cup
  const shell = loftSectionsZ([
    { z: -0.033, rx: 0.0118, ry: 0.0106, y: SY + 0.002, flat: 0.14, crown: 0.08 },
    { z: -0.025, rx: 0.0178, ry: 0.0150, y: SY + 0.006, flat: 0.20, crown: 0.12 },
    { z: -0.012, rx: 0.0228, ry: 0.0192, y: SY + 0.008, flat: 0.28, crown: 0.18, under: 0.10 },
    { z: 0.005, rx: 0.0250, ry: 0.0208, y: SY + 0.007, flat: 0.30, crown: 0.16, under: 0.14 },
    { z: 0.020, rx: 0.0215, ry: 0.0176, y: SY + 0.001, flat: 0.24, crown: 0.08, under: 0.12 },
    { z: 0.031, rx: 0.0152, ry: 0.0125, y: SY - 0.006, flat: 0.18, crown: 0.04 }
  ], bm, 48);
  body.add(shell);
  for (const sd of [-1, 1]) {
    const cup = loftSectionsZ([
      { z: -0.012, rx: 0.0076, ry: 0.0100, x: sd * 0.0205, y: SY + 0.004, flat: 0.10, crown: 0.08 },
      { z: 0.002, rx: 0.0100, ry: 0.0132, x: sd * 0.0215, y: SY + 0.006, flat: 0.10, crown: 0.10 },
      { z: 0.018, rx: 0.0086, ry: 0.0110, x: sd * 0.0202, y: SY + 0.001, flat: 0.08, crown: 0.04 }
    ], bm, 28);
    body.add(cup);
  }
  // open thumb window rails and rear palm bridge
  for (const sd of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.CapsuleGeometry(0.0022, 0.040, 5, 12), bm);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(sd * 0.0115, SY + 0.0205, -0.002);
    body.add(rail);
  }
  const bridge = new THREE.Mesh(new RoundedBoxGeometry(0.020, 0.006, 0.008, 2, 0.0024), bm);
  bridge.position.set(0, SY + 0.0172, 0.0215);
  body.add(bridge);
  for (const x of [-0.0105, 0.0105]) {
    const innerFrame = new THREE.Mesh(new THREE.TorusGeometry(0.0178, 0.0008, 8, 34), ch);
    innerFrame.rotation.y = Math.PI / 2;
    innerFrame.position.set(x, SY + 0.0004, -0.001);
    body.add(innerFrame);
  }
  const rearHatch = new THREE.Mesh(new RoundedBoxGeometry(0.032, 0.008, 0.016, 3, 0.0032), M.rubber());
  rearHatch.position.set(0, SY - 0.0108, 0.0185);
  rearHatch.rotation.x = 0.34;
  body.add(rearHatch);
  // Left-side (-x = angler's left, camera-facing!) slim gear housing & CNC diamond-knurled cast-control tension cap
  {
    const gh = loftSectionsZ([
      { z: -0.007, rx: 0.0054, ry: 0.0098, x: -HALF - 0.0034, y: SY + 0.003, flat: 0.14 },
      { z: 0.007, rx: 0.0066, ry: 0.0138, x: -HALF - 0.0040, y: SY + 0.004, flat: 0.18, crown: 0.06 },
      { z: 0.021, rx: 0.0054, ry: 0.0102, x: -HALF - 0.0034, y: SY + 0.001, flat: 0.12 }
    ], bm, 24);
    body.add(gh);
    // Drive-shaft collar Sleeve exiting gear sideplate cleanly between frame (-0.0345) and star drag (-0.0385)
    const axleSleeve = latheX([[0, 0], [0.0048, 0], [0.0046, -0.0052], [0.0036, -0.0105]], ch, 20);
    axleSleeve.position.set(-HALF - 0.0082, SY - 0.001, 0.004);
    body.add(axleSleeve);
    // CNC machined diamond-knurled cast-control tension cap (机械微调旋钮) with O-ring groove & anodized crown
    const ccBaseMat = M.knurlCap(accent || 0xd2ab57);
    const ccFaceMat = M.precisionDragDial(0xeae0ce);
    const ccCollar = latheX([[0, 0], [0.0066, 0], [0.0068, -0.0016], [0.0060, -0.0024]], am, 28);
    ccCollar.position.set(-HALF - 0.0062, SY + 0.0015, -0.0115);
    body.add(ccCollar);
    const cc = polarLatheX([[0.0058, 0], [0.0065, -0.0008], [0.0065, -0.0048], [0.0056, -0.0060], [0, -0.0064]], ccBaseMat, 32);
    cc.position.set(-HALF - 0.0082, SY + 0.0015, -0.0115);
    body.add(cc);
    const ccDial = polarLatheX([[0, -0.0064], [0.0048, -0.0065], [0.0044, -0.0069], [0, -0.0070]], ccFaceMat, 28);
    ccDial.position.set(-HALF - 0.0082, SY + 0.0015, -0.0115);
    body.add(ccDial);
    for (const [dx, rr, mRing] of [[-0.0098, 0.0064, M.rubber()], [-0.0132, 0.0062, tiGold]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.00026, 6, 28), mRing);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(-HALF + dx, SY + 0.0015, -0.0115);
      body.add(ring);
    }
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const kn = new THREE.Mesh(new THREE.BoxGeometry(0.0034, 0.00085, 0.0011), tiGold);
      kn.position.set(-HALF - 0.0108, SY + 0.0015 + Math.cos(a) * 0.0064, -0.0115 + Math.sin(a) * 0.0064);
      kn.rotation.x = -a;
      body.add(kn);
    }
  }
  // Magnetic brake dial on the right (+x) palming plate, with precision laser-graduated ticks & diamond-knurl rim
  {
    const dialMat = M.precisionDragDial(0xdce2e8);
    const dial = polarLatheX([[0, 0], [0.0105, 0], [0.0115, 0.0018], [0.0108, 0.0032], [0.0085, 0.0041], [0, 0.0044]], dialMat, 40);
    dial.position.set(HALF + 0.0016, SY, 0.002); body.add(dial);
    const goldRing = new THREE.Mesh(new THREE.TorusGeometry(0.0080, 0.00055, 8, 32), am);
    goldRing.rotation.y = Math.PI / 2; goldRing.position.set(HALF + 0.0034, SY, 0.002); body.add(goldRing);
    const blackBrakeRing = new THREE.Mesh(new THREE.TorusGeometry(0.0060, 0.00040, 8, 28), M.rubber());
    blackBrakeRing.rotation.y = Math.PI / 2; blackBrakeRing.position.set(HALF + 0.0037, SY, 0.002); body.add(blackBrakeRing);
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.0042, 0.00035, 8, 28), ch);
    innerRing.rotation.y = Math.PI / 2; innerRing.position.set(HALF + 0.0031, SY, 0.002); body.add(innerRing);
    const centerCap = latheX([[0, 0], [0.0020, 0], [0.0026, 0.0008], [0.0024, 0.0016], [0, 0.0019]], tiGold, 24);
    centerCap.position.set(HALF + 0.0040, SY, 0.002); body.add(centerCap);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.0007, 0.0005, 0.0018), ch);
      t.position.set(HALF + 0.0046, SY + Math.cos(a) * 0.0082, 0.002 + Math.sin(a) * 0.0082); t.rotation.x = -a; body.add(t);
    }
  }
  /* spool: deep V-machined anodized flanges 34.8 mm across + solid deep arbor core;
     8-strand PE braid cylinder scales radially with `fill = clamp(1 - lineOut / spoolCap, 0.25, 1.0)`
     and tints dynamically to the active 10 m 5-colour PE band! */
  const spoolG = new THREE.Group(); spoolG.position.set(0, SY, 0); body.add(spoolG);
  const R_BAIT_FULL = 0.0156;
  let spoolLineMat = null;
  {
    // Deep V-spool flanges + stepped anti-friction rim bevels + solid anodized inner arbor core (r = 0.0036)
    spoolG.add(latheX([
      [0.0036, -0.0155], [0.0174, -0.0155], [0.0177, -0.0142],
      [0.0038, -0.0136], [0.0038, 0.0136],
      [0.0177, 0.0142], [0.0174, 0.0155], [0.0036, 0.0155]
    ], spoolAm, 44));
    const baitLipMat = M.spoolSteppedLip(0xe0bc62, 1.0, 0.12);
    for (const sx of [-1, 1]) {
      spoolG.add(latheX([
        [0.0160, sx * 0.0138], [0.0178, sx * 0.0144], [0.0175, sx * 0.0154]
      ], baitLipMat, 44));
    }
    spoolLineMat = peSpoolMat([7, 3]);
    spoolG.add(latheX([
      [0.0028, -0.0138], [R_BAIT_FULL * 0.95, -0.0138], [R_BAIT_FULL, -0.0110],
      [R_BAIT_FULL, 0.0110], [R_BAIT_FULL * 0.95, 0.0138], [0.0028, 0.0138]
    ], spoolLineMat, 44));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.0019, 0.0019, 0.0011, 10), M.rubber());
      h.rotation.z = Math.PI / 2; h.position.set(-0.0156, Math.cos(a) * 0.0108, Math.sin(a) * 0.0108); spoolG.add(h);
    }
    for (let row = -1; row <= 1; row++) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + row * 0.24;
        const port = new THREE.Mesh(new THREE.CylinderGeometry(0.00135, 0.00115, 0.0011, 6), am);
        port.rotation.z = Math.PI / 2;
        port.position.set(0.0146, Math.cos(a) * (0.0068 + Math.abs(row) * 0.0022), Math.sin(a) * (0.0068 + Math.abs(row) * 0.0022));
        spoolG.add(port);
      }
    }
    for (let row = -1; row <= 1; row++) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + row * 0.34 + Math.PI / 5;
        const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.00175, 0.00155, 0.00052, 6), tiGold);
        frame.rotation.z = Math.PI / 2;
        frame.position.set(0.01515, Math.cos(a) * (0.0060 + Math.abs(row) * 0.0020), Math.sin(a) * (0.0060 + Math.abs(row) * 0.0020));
        spoolG.add(frame);
      }
    }
  }
  // thumb bar (clutch): behind the spool, between the cheeks
  const thumb = new THREE.Group(); thumb.position.set(0, SY - 0.0175, 0.0155); body.add(thumb);
  {
    const bar = loftSectionsZ([
      { z: -0.010, rx: 0.014, ry: 0.0032, y: 0.0004, flat: 0.20, crown: 0.10 },
      { z: 0.000, rx: 0.016, ry: 0.0045, y: 0.0014, flat: 0.22, crown: 0.12 },
      { z: 0.010, rx: 0.0136, ry: 0.0034, y: -0.0002, flat: 0.18, crown: 0.08 }
    ], M.rubber(), 24);
    bar.rotation.x = Math.PI / 2 + 0.26;
    thumb.add(bar);
  }
  // Stationary nose hood + reciprocating T-wing level-wind line guide (往复 T 型排线规)
  // that glides left-right smoothly along twin chrome guide rails & diamond worm shaft!
  const lwAtlasMat = M.wormLevelWindAtlas(), baitRivetMat = M.handleRivetCap();
  const lw = new THREE.Group(); lw.position.set(0, SY - 0.0035, -0.0252); body.add(lw);
  const wormG = new THREE.Group(); wormG.position.y = 0.0038; lw.add(wormG);
  {
    const spanW = HALF * 2 - 0.003;
    const hoodBar = new THREE.Mesh(new RoundedBoxGeometry(spanW + 0.002, 0.0024, 0.0052, 2, 0.0009), bm);
    hoodBar.position.set(0, 0.0168, -0.0012);
    lw.add(hoodBar);
    const upperRail = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0011, spanW, 12), ch);
    upperRail.rotation.z = Math.PI / 2;
    upperRail.position.set(0, 0.0132, -0.0016);
    lw.add(upperRail);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.0030, 0.0030, spanW, 16), bm);
    tube.rotation.z = Math.PI / 2;
    lw.add(tube);
    const wormGeo = remapGeoUV(new THREE.CylinderGeometry(0.0018, 0.0018, spanW, 14), 0.02, 0.48, 0.20, 0.30);
    const worm = new THREE.Mesh(wormGeo, lwAtlasMat);
    worm.rotation.z = Math.PI / 2;
    wormG.add(worm);
    for (let i = -5; i <= 5; i++) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.00195, 0.00028, 5, 12), ch);
      collar.rotation.y = Math.PI / 2 + 0.35;
      collar.position.x = i * 0.0036;
      wormG.add(collar);
    }
    // Travelling reciprocating T-wing shuttle + TiN-gold T-slot aperture + SiC throat
    const lwGuide = new THREE.Group(); lw.add(lwGuide);
    const pawlCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0068, 14), am);
    pawlCap.rotation.z = Math.PI / 2; pawlCap.position.y = 0.0038; lwGuide.add(pawlCap);
    const topSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.0017, 0.0017, 0.0074, 12), ch);
    topSleeve.rotation.z = Math.PI / 2; topSleeve.position.set(0, 0.0132, -0.0016); lwGuide.add(topSleeve);
    const post = new THREE.Mesh(new RoundedBoxGeometry(0.0054, 0.0115, 0.0056, 2, 0.0014), bm);
    post.position.set(0, 0.0076, -0.0006); lwGuide.add(post);
    // T-wing TiN gold upper cross-slot + tapered side cheeks + lower precision V-groove throat
    const tCapBar = new THREE.Mesh(new RoundedBoxGeometry(0.0106, 0.0022, 0.0048, 2, 0.0008), tiGold);
    tCapBar.position.set(0, 0.0148, -0.0022); lwGuide.add(tCapBar);
    for (const sd of [-1, 1]) {
      const tWingShoulder = new THREE.Mesh(new RoundedBoxGeometry(0.0022, 0.0038, 0.0044, 2, 0.0007), tiGold);
      tWingShoulder.position.set(sd * 0.0041, 0.0128, -0.0022);
      tWingShoulder.rotation.z = sd * 0.24;
      lwGuide.add(tWingShoulder);
      const tCheek = new THREE.Mesh(new RoundedBoxGeometry(0.0018, 0.0048, 0.0040, 2, 0.0006), ch);
      tCheek.position.set(sd * 0.0022, 0.0098, -0.0022);
      tCheek.rotation.z = -sd * 0.16;
      lwGuide.add(tCheek);
    }
    const eyeFrame = new THREE.Mesh(new THREE.TorusGeometry(0.0024, 0.00062, 8, 20), tiGold);
    eyeFrame.position.set(0, 0.0108, -0.0024); lwGuide.add(eyeFrame);
    const eyeSicGeo = remapGeoUV(new THREE.TorusGeometry(0.0018, 0.00044, 8, 20), 0.02, 0.48, 0.31, 0.39);
    const eyeSic = new THREE.Mesh(eyeSicGeo, lwAtlasMat);
    eyeSic.position.set(0, 0.0108, -0.0024); lwGuide.add(eyeSic);
    lw.userData.guide = lwGuide;
  }
  // Multi-prong CNC star drag wheel (星形泄力轮) seated cleanly in daylight between frame (-0.0345) & handle (-0.0435)
  const star = new THREE.Group(); star.position.set(-(HALF + 0.0132), SY - 0.001, 0.004); body.add(star);
  {
    const dragWasher = polarLatheX([[0.0028, 0.0024], [0.0072, 0.0024], [0.0072, 0.0014]], M.carbonDrag(), 28, { cx: 0.25, cy: 0.75, radius: 0.23 });
    star.add(dragWasher);
    const hub = polarLatheX([[0, 0.0016], [0.0062, 0.0014], [0.0066, -0.0016], [0.0054, -0.0032], [0, -0.0035]], M.clickerBearingAtlas(), 28, { cx: 0.75, cy: 0.25, radius: 0.23 });
    star.add(hub);
    const hubRing = new THREE.Mesh(new THREE.TorusGeometry(0.0063, 0.00042, 6, 28), tiGold);
    hubRing.rotation.y = Math.PI / 2; hubRing.position.x = -0.0010; star.add(hubRing);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const prongArm = sweptCrankArm([
        [0.0002, Math.cos(a) * 0.0052, Math.sin(a) * 0.0052],
        [-0.0014, Math.cos(a + 0.10) * 0.0112, Math.sin(a + 0.10) * 0.0112],
        [-0.0032, Math.cos(a + 0.18) * 0.0168, Math.sin(a + 0.18) * 0.0168]
      ], [0.0014, 0.0026], [0.0010, 0.0017], am);
      star.add(prongArm);
      const facet = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0018, 0.0032, 6), tiGold);
      facet.position.set(-0.0034, Math.cos(a + 0.18) * 0.0172, Math.sin(a + 0.18) * 0.0172);
      facet.rotation.set(-(a + 0.18), 0, 0.18);
      star.add(facet);
    }
  }
  // Left-side (`-x` = World Left, `handleSide = -1`) swept carbon + anodized handle with dual EVA/cork paddles
  const handle = new THREE.Group(); handle.position.set(-(HALF + 0.0140), SY - 0.001, 0.004); handle.rotation.y = Math.PI; body.add(handle);
  const PX = 0.0265, PY = 0.0225, paddles = [];
  {
    handle.add(polarLatheX([[0, 0], [0.0054, 0], [0.0056, 0.0036], [0, 0.0042]], am, 22, { cx: 0.75, cy: 0.75, radius: 0.23 }));
    const nutRetainer = new THREE.Mesh(new RoundedBoxGeometry(0.0022, 0.0136, 0.0078, 2, 0.0012), tiGold);
    nutRetainer.position.set(0.0058, 0, 0);
    handle.add(nutRetainer);
    const centerCapScrew = polarLatheX([[0, 0], [0.0036, 0], [0.0034, 0.0018], [0, 0.0022]], baitRivetMat, 18, { cx: 0.75, cy: 0.75, radius: 0.23 });
    centerCapScrew.position.set(0.0066, 0, 0);
    handle.add(centerCapScrew);
    // Gull-wing 3D outward-swept forged-carbon crank arm clearing star drag prongs cleanly
    const gullArm = sweptCrankArm([
      [0.0148, -PY, 0],
      [0.0098, -PY * 0.52, -0.0013],
      [0.0050, 0, 0],
      [0.0098, PY * 0.52, 0.0013],
      [0.0148, PY, 0]
    ], [0.0020, 0.0046], [0.0020, 0.0046], M.carbonHandle());
    handle.add(gullArm);
    for (const sySign of [-1, 1]) {
      const slotTrim = new THREE.Mesh(new RoundedBoxGeometry(0.0018, 0.0068, 0.0020, 1, 0.0005), am);
      slotTrim.position.set(0.0102, sySign * PY * 0.54, sySign * 0.0012);
      slotTrim.rotation.z = -sySign * 0.38;
      handle.add(slotTrim);
    }
    const knobMat = M.eva();
    applyCustomMap(knobMat, 'map', 'reel_paddle_knob_eva_softtouch_slimshi.jpg', {
      repeat: [1.6, 2.2],
      srgb: true,
      onApply: (mat) => { mat.color.setHex(0xcfd7db); }
    });
    applyCustomMap(knobMat, 'bumpMap', 'reel_paddle_knob_eva_softtouch_slimshi.jpg', {
      repeat: [1.6, 2.2],
      srgb: false,
      onApply: (mat) => { mat.bumpScale = 0.0011; }
    });
    for (const sd of [-1, 1]) {
      const stemCollar = latheX([[0.0018, 0], [0.0038, 0.0006], [0.0038, 0.0024], [0.0026, 0.0030]], tiGold, 18);
      stemCollar.position.set(0.0150, sd * PY, 0);
      handle.add(stemCollar);
      const stemH = new THREE.Mesh(new THREE.CylinderGeometry(0.0017, 0.0017, PX - 0.0148, 10), st);
      stemH.rotation.z = Math.PI / 2; stemH.position.set(0.0148 + (PX - 0.0148) / 2, sd * PY, 0); handle.add(stemH);
      const pg = new THREE.Group(); pg.position.set(PX, sd * PY, 0); handle.add(pg); paddles.push(pg);
      const padEva = new THREE.Mesh(new RoundedBoxGeometry(0.0098, 0.0176, 0.0074, 4, 0.0028), knobMat);
      const padInset = new THREE.Mesh(new RoundedBoxGeometry(0.0066, 0.0118, 0.0058, 2, 0.0018), ck);
      padInset.position.z = -0.0002;
      const padRing = latheX([[0.0028, -0.0050], [0.0040, -0.0046], [0.0040, -0.0036], [0.0032, -0.0032]], am, 16);
      const capK = polarLatheX([[0, 0], [0.0037, 0], [0.0037, 0.0016], [0, 0.0022]], baitRivetMat, 18, { cx: 0.75, cy: 0.75, radius: 0.23 });
      capK.position.x = 0.0049;
      pg.add(padEva, padInset, padRing, capK);
    }
  }
  bake(body);
  /* the bird's nest: loose overrun loops */
  const nest = new THREE.Group(); nest.position.set(0, SY, 0); nest.visible = false; body.add(nest);
  const nestMat = new THREE.MeshStandardMaterial({ color: 0xf4f2e6, roughness: 0.45 });
  {
    let sd = 7;
    const r1 = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (let i = 0; i < 26; i++) {
      const pts = [];
      const a0 = r1() * Math.PI * 2, span = 1.6 + r1() * 3.4, x0 = (r1() - 0.5) * 0.026;
      const n = 7 + ((r1() * 5) | 0);
      for (let k = 0; k <= n; k++) {
        const u = k / n, a = a0 + span * u;
        const lift = Math.sin(Math.PI * u) * (0.004 + r1() * (i < 18 ? 0.011 : 0.022));
        const r = R_BAIT_FULL * 0.85 + lift + (r1() - 0.5) * 0.0012;
        const x = clamp(x0 + (r1() - 0.5) * 0.012 * Math.sin(Math.PI * u), -0.0175, 0.0175) * (lift > 0.012 ? 1.25 : 1);
        pts.push(new THREE.Vector3(x, Math.cos(a) * r, Math.sin(a) * r));
      }
      if (i >= 22) { const e = pts[pts.length - 1]; pts.push(new THREE.Vector3(e.x, e.y - 0.012 - r1() * 0.02, e.z - 0.006)); }
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.00032, 4, false);
      const m = new THREE.Mesh(geo, nestMat); m.userData.order = i; nest.add(m);
    }
  }
  const spoolCap = specCap || specSpool || 110;
  const GEAR_BAIT = 6.8;
  let spin = 0, out = 0, rLine = R_BAIT_FULL;
  const crank = crankEase();
  let clutchK = 0, clutchDriven = false;
  const applyClutch = () => { thumb.rotation.x = 0.42 * clutchK; thumb.position.y = SY - 0.0175 - 0.0042 * clutchK; };
  const LOG = turnLog();
  const lineMesh = spoolG.children.find((c) => c.material === spoolLineMat);
  const ledger = lineLedger();

  function applySpoolFill(outM) {
    const fill = clamp(1 - outM / spoolCap, 0.25, 1.0);
    rLine = R_BAIT_FULL * fill;
    if (lineMesh) lineMesh.scale.set(1, fill, fill);
  }
  function updateSpoolColor(sTotal) {
    peBraidColor(sTotal, SPOOL_COL, 0, { withMarks: false, smoothEdge: 0.35 });
    if (spoolLineMat) spoolLineMat.color.copy(SPOOL_COL);
    nestMat.color.copy(SPOOL_COL);
  }
  /* Synchronised worm-shaft level-wind: traverses smoothly on BOTH winding retrieve AND cast/drag payout! */
  function syncLevelWind() {
    const spoolTheta = spin * GEAR_BAIT + out;
    spoolG.rotation.x = spoolTheta;
    wormG.rotation.x = spoolTheta * 0.45;
    const lg = lw.userData.guide;
    if (lg) {
      const tri = (2 / Math.PI) * Math.asin(0.96 * Math.sin(spoolTheta * 0.085));
      lg.position.x = tri * 0.0136;
      R.lineExit.x = lg.position.x;
    }
  }

  const BAIT_SHAPES = [
    box('foot', v3(0, 0.0033, 0), [0.0065, 0.0023, 0.027], 0.001),
    box('stem', v3(0, 0.008, 0), [0.0075, 0.0035, 0.0155], 0.0015),
    box('body', v3(0, SY, 0.001), [HALF, 0.0205, 0.032], 0.012),
    cyl('body', v3(-HALF - 0.0105, SY - 0.001, 0.006), v3(-HALF, SY - 0.001, 0.006), 0.0162),
    cyl('levelwind', v3(-HALF, SY - 0.0035, -0.0245), v3(HALF, SY - 0.0035, -0.0245), 0.0045),
    box('thumbbar', v3(0, SY - 0.0175, 0.0155), [0.0155, 0.0026, 0.0047], 0.0015),
    cyl('star', v3(-HALF - 0.011, SY - 0.001, 0.004), v3(-HALF - 0.007, SY - 0.001, 0.004), 0.012)
  ];
  const BAIT_HANDLE = [
    cap('crank', v3(0.0145, -PY, 0), v3(0.0145, PY, 0), 0.0044),
    cap('crank', v3(0.0145, PY, 0), v3(PX - 0.0038, PY, 0), 0.0018),
    cap('crank', v3(0.0145, -PY, 0), v3(PX - 0.0038, -PY, 0), 0.0018),
    cyl('crank', v3(0, 0, 0), v3(0.0048, 0, 0), 0.0048)
  ];
  const PAD = [box('knob', v3(0, 0, 0), [0.0039, 0.0098, 0.0045], 0.0035)];
  for (const pg of paddles) pg.rotation.x = Math.PI / 2;
  const R = {
    setNest(k) {
      nest.visible = k > 0;
      const n = Math.round(clamp(k, 0, 1) * nest.children.length);
      nest.children.forEach((m) => { m.visible = m.userData.order < n; });
    },
    group: g, handle, spool: spoolG, thumb, star, levelWind: lw, bailOpen: false, kind: 'bait', handleSide: -1,
    spoolCap, gearRatio: GEAR_BAIT,
    get omega() { return crank.omega(); },
    knobLocal: new THREE.Vector3(PX, PY, 0), knobG: paddles[1], knobKind: 'T',
    lineExit: new THREE.Vector3(0, SEAT + SY + 0.0073, -0.0276),
    footHalf: 0.027, footTop: 0.0048,
    place: makePlace(g, true),
    setSeat(r) { body.position.y = r - 0.001 + 0.0003; R.lineExit.y = body.position.y + SY + 0.0073; },
    turn(rate, dt, opts = null) {
      const r = rate || 0;
      if (r > 0 && this.bailOpen) {
        this.bailOpen = false;
        clutchK = 0;
        clutchDriven = false;
        applyClutch();
      } else if (this.bailOpen) {
        crank.reset();
        clutchK = 1;
        applyClutch();
      } else {
        clutchDriven = false;
      }
      if (!this.bailOpen || r > 0) {
        const dSpin = crank(r, dt, opts);
        spin += Math.max(0, dSpin);
        if (dSpin >= 0 && r > 0) {
          LOG.crank += dSpin;
          LOG.wound += dSpin * GEAR_BAIT * rLine;
        } else if (dSpin < 0) {
          const dSpool = dSpin * GEAR_BAIT;
          out += dSpool;
          LOG.paid -= dSpool * rLine;
        }
      }
      // Euler 'XYZ' applies Ry(π) before Rx(θ): θ = -spin swings top of crank (+Y) forward (-Z, 从后往前绕);
      // Rx(-spin)·Ry(π)·Rx(-spin + π/2) = Rx(-π/2)·Ry(π) keeps both flat paddles level throughout 360°!
      handle.rotation.x = -spin;
      star.rotation.x = -spin;
      for (const pg of paddles) pg.rotation.x = -spin + Math.PI / 2;
      syncLevelWind();
    },
    setBail(open) {
      this.bailOpen = !!open;
      if (this.bailOpen) {
        crank.reset();
        clutchK = 1;
        clutchDriven = false;
        applyClutch();
      } else if (!clutchDriven) {
        clutchK = 0;
        applyClutch();
      }
    },
    clutchDrive(k) {
      clutchK = this.bailOpen ? 1 : clamp(k, 0, 1);
      clutchDriven = true;
      applyClutch();
    },
    clutchK: () => clutchK,
    clutchPoint(outV) { body.updateWorldMatrix(true, true); return outV.copy(thumb.position).add(v3(0, 0.004, 0)).applyMatrix4(body.matrixWorld); },
    // Cast / drag payout: spool spins forward (-x rotation), crank stays still, level-wind tracks!
    payOut(m) {
      if (!(m > 0)) return;
      LOG.paid += m;
      out -= m / Math.max(1e-4, rLine);
      ledger.paid += m;
      syncLevelWind();
    },
    peel(ds) { R.payOut(ds); },
    setLineOut(m) {
      const free = ledger.step(m);
      LOG.out = m;
      applySpoolFill(ledger.out);
      updateSpoolColor(m + (R._guideLen || 1.85));
      if (free > 0) out -= free / Math.max(1e-4, rLine);
      syncLevelWind();
    },
    syncLineColor(sTotal, lineOutOpt) {
      updateSpoolColor(sTotal);
      if (!ledger.set && lineOutOpt > 0) applySpoolFill(lineOutOpt);
    },
    lineOnSpool() { return rLine; },
    log: LOG,
    shapes(o = []) {
      body.updateWorldMatrix(true, true);
      pushShapes(o, body, BAIT_SHAPES, 1);
      pushShapes(o, paddles[1], PAD, 1);
      pushShapes(o, paddles[0], PAD.map((q) => ({ ...q, n: 'paddle' })), 1);
      return pushShapes(o, handle, BAIT_HANDLE, 1);
    }
  };
  syncLevelWind();
  return R;
}

/* ======================= conventional (jigging) ======================= */
export function conventionalReel({ body: bodyColor = 0x2a2e34, spoolCap: specCap = 0, spool: specSpool = 0 } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Group(); body.position.y = SEAT; g.add(body);
  // a 300-class CNC lever-drag jigging reel: plates 68 mm across, drum 60, left power handle
  const K = 0.76; body.scale.setScalar(K);
  const gold = M.champagne(0xc8962e), spoolGold = reelSpoolAccentMat(0xc8962e, [1.8, 1.2]), bm = M.flagshipBody(bodyColor), al = M.alu(0x3a4046), ch = M.chrome(), st = M.steel(), ck = M.walnut();
  const SY = 0.05;
  // the rod clamp: a saddle on the seat, two bolts
  const clampM = slab([[-0.035, 0], [0.035, 0], [0.03, 0.006], [-0.03, 0.006]], 0.02, bm, 0.0015); clampM.rotation.y = Math.PI / 2; body.add(clampM);
  for (const z of [-0.02, 0.02]) { const b = screw(0.002, st); b.position.set(0, 0.007, z); body.add(b); }
  // CNC machined side plates: anodized gold drive hub on left (-x = World Left!), gunmetal/gold trim on right
  for (const sd of [-1, 1]) {
    const plate = lathe([[0, 0], [0.04, 0], [0.044, 0.002], [0.045, 0.006], [0.044, 0.011], [0.041, 0.013], [0.03, 0.013], [0.029, 0.014], [0.018, 0.014], [0.016, 0.017], [0, 0.018]], sd < 0 ? gold : al, 56);
    plate.rotation.z = -sd * Math.PI / 2; plate.position.set(sd * 0.033, SY, 0); body.add(plate);
    const groove = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.0008, 6, 48), sd < 0 ? al : gold); groove.rotation.y = Math.PI / 2; groove.position.set(sd * 0.0462, SY, 0); body.add(groove);
    for (let i = 0; i < 4; i++) {
      const heat = new THREE.Mesh(new THREE.TorusGeometry(0.029 + i * 0.0024, 0.00034, 6, 42), sd < 0 ? gold : ch);
      heat.rotation.y = Math.PI / 2;
      heat.position.set(sd * 0.0452, SY, 0);
      body.add(heat);
    }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.3; const sc = screw(0.0014, st); sc.rotation.z = -sd * Math.PI / 2; sc.position.set(sd * 0.0465, SY + Math.cos(a) * 0.038, Math.sin(a) * 0.038); body.add(sc); }
  }
  for (const [y, z] of [[SY + 0.04, 0.012], [SY - 0.035, 0.026], [SY - 0.035, -0.026]]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.066, 18), bm); b.rotation.z = Math.PI / 2; b.position.set(0, y, z); body.add(b); }
  for (const z of [-0.022, 0.022]) { const p = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.012, 0.01, 2, 0.003), bm); p.position.set(0, 0.012, z); body.add(p); }
  const tiGoldConv = M.nitrideGold(0xe2bc5e);
  // Twin CNC machined offshore big-game harness lugs (重型背带挂耳) on upper-rear frame rims
  for (const sd of [-1, 1]) {
    const lugSh = new THREE.Shape();
    lugSh.moveTo(-0.0085, 0);
    lugSh.lineTo(0.0085, 0);
    lugSh.lineTo(0.0062, 0.0135);
    lugSh.absarc(0, 0.0135, 0.0062, 0, Math.PI, false);
    lugSh.closePath();
    const lugEye = new THREE.Path();
    lugEye.absarc(0, 0.0135, 0.0028, 0, Math.PI * 2, true);
    lugSh.holes.push(lugEye);
    const lug = shapeSlab(lugSh, 0.0034, ch, 0.0006, 20);
    lug.rotation.set(-0.42, Math.PI / 2, 0);
    lug.position.set(sd * 0.0315, SY + 0.0365, 0.0155);
    body.add(lug);
  }
  // Gold/titanium anodized lever-drag quadrant arc (推杆泄力弧轨) with FREE / STRIKE / FULL stop detents
  {
    const quadR = 0.0375;
    const quadArc = new THREE.Mesh(new THREE.TorusGeometry(quadR, 0.0021, 8, 36, 1.38), tiGoldConv);
    quadArc.rotation.set(0, Math.PI / 2, 0.88);
    quadArc.position.set(0.0468, SY + 0.012, -0.006);
    body.add(quadArc);
    const quadBacking = new THREE.Mesh(new THREE.TorusGeometry(quadR, 0.0032, 6, 36, 1.44), bm);
    quadBacking.rotation.set(0, Math.PI / 2, 0.85);
    quadBacking.position.set(0.0454, SY + 0.012, -0.006);
    body.add(quadBacking);
    // STRIKE push-button detent boss & FULL / FREE end-stops along quadrant arc
    for (const [angStop, rStop, matStop] of [[1.02, 0.0022, ch], [1.62, 0.0030, tiGoldConv], [2.18, 0.0024, M.anod(0xc23a2a)]]) {
      const stopPin = new THREE.Mesh(new THREE.CylinderGeometry(rStop, rStop * 1.12, 0.0042, 14), matStop);
      stopPin.rotation.z = Math.PI / 2;
      stopPin.position.set(0.0482, SY + 0.012 + Math.sin(angStop) * quadR, -0.006 - Math.cos(angStop) * quadR);
      body.add(stopPin);
    }
    // Matching top-left gold/titanium preset drag quadrant bridge & knurled Preset dial on -x side
    const leftQuad = new THREE.Mesh(new THREE.TorusGeometry(0.0392, 0.0016, 8, 32, 1.16), tiGoldConv);
    leftQuad.rotation.set(0, Math.PI / 2, 1.02);
    leftQuad.position.set(-0.0464, SY, 0);
    body.add(leftQuad);
    const presetDial = polarLatheX([[0.0074, 0], [0.0112, 0.0006], [0.0116, 0.0034], [0.0098, 0.0046], [0.0074, 0.0048]], M.knurlCap(0xc8962e), 28);
    presetDial.rotation.z = Math.PI / 2;
    presetDial.position.set(-0.0472, SY, 0);
    body.add(presetDial);
  }
  // the drum: deep CNC flanges + stepped lip bevels + solid core + 12-strand PE braid scaling radially with `fill`
  const convLwMat = M.wormLevelWindAtlas(), convRivetMat = M.handleRivetCap(), convLipMat = M.spoolSteppedLip(0xc8962e, 1.0, 0.14);
  const drumG = new THREE.Group(); drumG.position.y = SY; body.add(drumG);
  const R_CONV_FULL = 0.0372;
  drumG.add(latheX([
    [0.0085, -0.028], [0.0395, -0.028], [0.0405, -0.0258],
    [0.0088, -0.0242], [0.0088, 0.0242],
    [0.0405, 0.0258], [0.0395, 0.028], [0.0085, 0.028]
  ], spoolGold, 56));
  for (const sx of [-1, 1]) {
    drumG.add(latheX([
      [0.0376, sx * 0.0246], [0.0406, sx * 0.0260], [0.0396, sx * 0.0278]
    ], convLipMat, 56));
  }
  const drumLineMat = peSpoolMat([10, 5]);
  drumG.add(latheX([
    [0.0068, -0.0240], [R_CONV_FULL * 0.96, -0.0238], [R_CONV_FULL, -0.020],
    [R_CONV_FULL, 0.020], [R_CONV_FULL * 0.96, 0.0238], [0.0068, 0.0240]
  ], drumLineMat, 56));
  const lw = new THREE.Group(); lw.position.set(0, SY + 0.003, -0.031); body.add(lw);
  const wormG = new THREE.Group(); wormG.position.y = 0.0046; lw.add(wormG);
  {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0036, 0.071, 16), bm);
    tube.rotation.z = Math.PI / 2; lw.add(tube);
    const worm = new THREE.Mesh(remapGeoUV(new THREE.CylinderGeometry(0.0020, 0.0020, 0.071, 14), 0.02, 0.48, 0.20, 0.30), convLwMat);
    worm.rotation.z = Math.PI / 2; wormG.add(worm);
    for (let i = -6; i <= 6; i++) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.0021, 0.00026, 5, 12), ch);
      collar.rotation.y = Math.PI / 2 + 0.28; collar.position.x = i * 0.0052; wormG.add(collar);
    }
    const guide = new THREE.Group(); lw.add(guide);
    const pawlCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0031, 0.0031, 0.0064, 12), spoolGold);
    pawlCap.rotation.z = Math.PI / 2; pawlCap.position.y = 0.0046; guide.add(pawlCap);
    const post = new THREE.Mesh(new RoundedBoxGeometry(0.0050, 0.0130, 0.0062, 2, 0.0014), bm);
    post.position.y = 0.0078; guide.add(post);
    const eyeFrame = new THREE.Mesh(new THREE.TorusGeometry(0.0027, 0.00068, 8, 20), spoolGold);
    eyeFrame.position.y = 0.0142; guide.add(eyeFrame);
    const eyeSic = new THREE.Mesh(remapGeoUV(new THREE.TorusGeometry(0.0020, 0.00046, 8, 18), 0.02, 0.48, 0.31, 0.39), convLwMat);
    eyeSic.position.y = 0.0142; guide.add(eyeSic);
    lw.userData.guide = guide;
  }
  // lever drag (kept at +0.047 for sea_slimshi right-hand lever animation), clicker, left swept power handle
  const lever = new THREE.Group(); lever.position.set(0.047, SY + 0.012, -0.006); lever.rotation.x = -0.35; body.add(lever);
  {
    const l = slab([[-0.0042, 0], [0.0042, 0], [0.0032, 0.041], [-0.0032, 0.041]], 0.0058, tiGoldConv, 0.0016);
    l.rotation.y = Math.PI / 2; l.position.x = 0.0032; lever.add(l);
    const tipCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0034, 0.0045, 14), ch);
    tipCollar.position.set(0.0032, 0.0385, 0); lever.add(tipCollar);
    const tipK = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 16, 12), M.anod(0xc23a2a));
    tipK.position.set(0.0032, 0.042, 0); lever.add(tipK);
  }
  const click = new THREE.Mesh(new RoundedBoxGeometry(0.004, 0.006, 0.008, 2, 0.0015), ch); click.position.set(-0.047, SY - 0.02, 0.022); body.add(click);
  // Left-side (`-x` = World Left, `handleSide = -1`) 3D dog-leg CNC power arm + oversized T-bar jigging torpedo knob
  const handle = new THREE.Group(); handle.position.set(-0.051, SY, 0); handle.rotation.y = Math.PI; body.add(handle);
  const CY_KNOB = 0.072;
  {
    handle.add(polarLatheX([[0, 0], [0.0078, 0], [0.0084, 0.0056], [0, 0.0064]], convRivetMat, 22, { cx: 0.75, cy: 0.75, radius: 0.23 }));
    // Counterweight heel + 3D outward-swept CNC jigging power arm with lightening reliefs
    const pwrArm = sweptCrankArm([
      [0.0055, -0.016, 0],
      [0.0064, 0.002, 0],
      [0.0128, 0.036, -0.0015],
      [0.0198, CY_KNOB, 0]
    ], [0.0030, 0.0068], [0.0026, 0.0052], ch);
    handle.add(pwrArm);
    for (const yPort of [0.018, 0.036, 0.053]) {
      const port = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.0058, 12), gold);
      port.rotation.z = Math.PI / 2;
      port.position.set(0.0082 + (yPort / CY_KNOB) * 0.010, yPort, -0.0008);
      handle.add(port);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.011, 14), st);
    stem.rotation.z = Math.PI / 2; stem.position.set(0.023, CY_KNOB, 0); handle.add(stem);
    // Oversized asymmetric power T-bar / jigging torpedo knob (T 型海钓竞技握丸) centered on x = 0.024..0.056
    const tNeck = new THREE.Mesh(new RoundedBoxGeometry(0.0085, 0.0125, 0.0105, 2, 0.0022), tiGoldConv);
    tNeck.position.set(0.0275, CY_KNOB - 0.0018, 0);
    tNeck.rotation.z = 0.16;
    handle.add(tNeck);
    const knBase = latheX([[0, -0.003], [0.0088, -0.002], [0.0138, 0.0035], [0.0144, 0.0085], [0.010, 0.0092]], M.knurlCap(0xc8962e), 30);
    knBase.position.set(0.024, CY_KNOB, 0); handle.add(knBase);
    const knEva = latheX([[0.010, 0.0085], [0.0156, 0.0125], [0.0162, 0.0215], [0.0138, 0.0285], [0.0085, 0.0295]], M.softEva(), 32);
    knEva.position.set(0.024, CY_KNOB, 0); handle.add(knEva);
    const knBand = latheX([[0.0155, 0.0145], [0.0166, 0.0162], [0.0166, 0.0202], [0.0155, 0.0218]], ck, 30);
    knBand.position.set(0.024, CY_KNOB, 0); handle.add(knBand);
    const knGoldTrim = new THREE.Mesh(new THREE.TorusGeometry(0.0163, 0.00048, 6, 30), tiGoldConv);
    knGoldTrim.rotation.y = Math.PI / 2; knGoldTrim.position.set(0.0382, CY_KNOB, 0); handle.add(knGoldTrim);
    const knCap = polarLatheX([[0.0085, 0.0292], [0.0134, 0.0296], [0.0112, 0.0328], [0, 0.0335]], convRivetMat, 26, { cx: 0.75, cy: 0.75, radius: 0.23 });
    knCap.position.set(0.024, CY_KNOB, 0); handle.add(knCap);
  }
  bake(body);
  const spoolCap = specCap || specSpool || 220;
  const GEAR_CONV = 4.6;
  let spin = 0, out = 0, rLine = R_CONV_FULL * K;
  const crank = crankEase();
  const LOG = turnLog();
  const lineMesh = drumG.children.find((c) => c.material === drumLineMat);
  const ledger = lineLedger();
  function syncLevelWind() {
    const spoolTheta = spin * GEAR_CONV + out;
    drumG.rotation.x = spoolTheta;
    wormG.rotation.x = spoolTheta * 0.32;
    const guide = lw.userData.guide;
    if (guide) {
      const tri = (2 / Math.PI) * Math.asin(0.96 * Math.sin(spoolTheta * 0.058));
      guide.position.x = tri * 0.0245;
      R.lineExit.x = guide.position.x * K;
    }
  }

  function applySpoolFill(outM) {
    const fill = clamp(1 - outM / spoolCap, 0.25, 1.0);
    rLine = R_CONV_FULL * K * fill;
    if (lineMesh) lineMesh.scale.set(1, fill, fill);
    R.lineExit.y = body.position.y + (SY + R_CONV_FULL * fill * 0.92) * K;
  }
  function updateSpoolColor(sTotal) {
    peBraidColor(sTotal, SPOOL_COL, 0, { withMarks: false, smoothEdge: 0.35 });
    if (drumLineMat) drumLineMat.color.copy(SPOOL_COL);
  }

  const CONV_SHAPES = [
    box('foot', v3(0, 0.003, 0), [0.012, 0.003, 0.035], 0.0015),
    cyl('body', v3(-0.051, SY, 0), v3(0.051, SY, 0), 0.0455),
    box('body', v3(0, 0.012, 0), [0.03, 0.007, 0.027], 0.003),
    cyl('levelwind', v3(-0.0355, SY + 0.003, -0.031), v3(0.0355, SY + 0.003, -0.031), 0.0042)
  ];
  const CONV_HANDLE = [
    cap('crank', v3(0.006, -0.014, 0), v3(0.0195, CY_KNOB, 0), 0.0055),
    cyl('knob', v3(0.025, CY_KNOB, 0), v3(0.054, CY_KNOB, 0), 0.0146),
    cyl('crank', v3(0, 0, 0), v3(0.0065, 0, 0), 0.0074)
  ];
  const R = {
    group: g, handle, bailOpen: false, kind: 'conv', handleSide: -1, lever, drum: drumG, knobKind: 'barrel',
    spoolCap, gearRatio: GEAR_CONV,
    get omega() { return crank.omega(); },
    knobLocal: new THREE.Vector3(0.0395, CY_KNOB, 0),
    lineExit: new THREE.Vector3(0, SEAT + (SY + 0.034) * K, -0.028 * K),
    footHalf: 0.035 * K, footTop: 0.006 * K + 0.0003,
    place: makePlace(g, true),
    setSeat(r) { body.position.y = r + 0.0003; R.lineExit.y = body.position.y + (SY + R_CONV_FULL * (rLine / (R_CONV_FULL * K)) * 0.92) * K; },
    turn(rate, dt, opts = null) {
      const r = rate || 0;
      if (r > 0 && this.bailOpen) {
        this.bailOpen = false;
        lever.rotation.x = -0.35;
      }
      if (this.bailOpen && !(r > 0)) {
        crank.reset();
      } else {
        const dSpin = crank(r, dt, opts);
        spin += Math.max(0, dSpin);
        if (dSpin >= 0 && r > 0) {
          LOG.crank += dSpin;
          LOG.wound += dSpin * GEAR_CONV * rLine;
        } else if (dSpin < 0) {
          const dSpool = dSpin * GEAR_CONV;
          out += dSpool;
          LOG.paid -= dSpool * rLine;
        }
      }
      // Euler 'XYZ' applies Ry(π) before Rx(θ): θ = -spin swings top of power crank forward (-Z, 从后往前绕)
      handle.rotation.x = -spin;
      syncLevelWind();
    },
    setBail(open) {
      this.bailOpen = !!open;
      if (this.bailOpen) crank.reset();
      lever.rotation.x = this.bailOpen ? 0.6 : -0.35;
    },
    // Falling jig or surging pelagic strips line off the drum (-x forward spin); crank stays locked
    payOut(m) {
      if (!(m > 0)) return;
      LOG.paid += m;
      out -= m / Math.max(1e-4, rLine);
      syncLevelWind();
      ledger.paid += m;
    },
    peel(ds) { R.payOut(ds); },
    setLineOut(m) {
      const free = ledger.step(m);
      LOG.out = m;
      applySpoolFill(ledger.out);
      updateSpoolColor(m + (R._guideLen || 1.75));
      if (free > 0) {
        out -= free / Math.max(1e-4, rLine);
      }
      syncLevelWind();
    },
    syncLineColor(sTotal, lineOutOpt) {
      updateSpoolColor(sTotal);
      if (!ledger.set && lineOutOpt > 0) applySpoolFill(lineOutOpt);
    },
    lineOnSpool() { return rLine; },
    log: LOG,
    shapes(o = []) {
      body.updateWorldMatrix(true, true);
      pushShapes(o, body, CONV_SHAPES, K);
      return pushShapes(o, handle, CONV_HANDLE, K);
    }
  };
  syncLevelWind();
  return R;
}

export function reelFor(spec = { kind: 'spin', size: 1 }) {
  if (spec.kind === 'bait') return baitcaster(spec);
  if (spec.kind === 'conv') return conventionalReel(spec);
  return spinningReel(spec);
}

/* ======================= fly (large arbor) ======================= */
/* hangs under the rod at the butt; the spool turns about x and its handle is on the +x face
   (the angler's left: wound with the left hand, the rod in the right) */
export function flyReel({ lineColor = 0xd6e84a, backing = 0xf2efe6, frameColor = 0x2a3034, accent = 0x8a6a3a } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Group(); body.position.y = SEAT; g.add(body);
  const fm = M.flagshipBody(frameColor), am = M.champagne(accent), tiGold = M.nitrideGold(0xe0b85a), st = M.steel(), rivetMat = M.handleRivetCap();
  applyOptionalCustomStem(fm, 'bumpMap', 'fly_reel_perforated_face', {
    repeat: [1, 1], srgb: false,
    onApply: (mat) => { mat.bumpScale = 0.00055; }
  });
  const CY = 0.060, R = 0.0425, Wd = 0.030;
  const foot = slab([[-0.026, 0.001], [0.026, 0.001], [0.0225, 0.005], [-0.0225, 0.005]], 0.012, fm, 0.001); foot.rotation.y = Math.PI / 2; body.add(foot);
  const pillar = slab([[-0.008, 0.002], [0.008, 0.002], [0.012, CY - R + 0.004], [-0.012, CY - R + 0.004]], 0.008, fm, 0.0015); pillar.rotation.y = Math.PI / 2; body.add(pillar);
  // Frame (-x): true 3D CNC machined large-arbor 6-spoke perforated cage + outer cage rim + line guard pillars
  const backSpokes = perforatedSpokeDisc(R + 0.0025, 0.0125, 6, 0.0155, R - 0.0038, 0.0034, fm, 0.145);
  backSpokes.position.set(-Wd / 2 - 0.0020, CY, 0);
  body.add(backSpokes);
  const frameRimRear = new THREE.Mesh(new THREE.TorusGeometry(R + 0.0018, 0.0016, 10, 56), fm);
  frameRimRear.rotation.y = Math.PI / 2; frameRimRear.position.set(-Wd / 2 - 0.0004, CY, 0); body.add(frameRimRear);
  const frameRimFront = new THREE.Mesh(new THREE.TorusGeometry(R + 0.0022, 0.0014, 10, 56), am);
  frameRimFront.rotation.y = Math.PI / 2; frameRimFront.position.set(Wd / 2 - 0.0005, CY, 0); body.add(frameRimFront);
  for (const a of [Math.PI * 0.72, Math.PI * 1.28, Math.PI, -0.35]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.0020, 0.0020, Wd + 0.002, 12), a < 0 ? tiGold : fm);
    p.rotation.z = Math.PI / 2;
    p.position.set(-0.001, CY + Math.cos(a) * (R + 0.0012), Math.sin(a) * (R + 0.0012));
    body.add(p);
  }
  // Oversized CNC machined knurled & fluted center sealed-drag knob on the rear frame plate
  const dkKnurlMat = M.knurlCap(accent || 0xc89b48);
  const dkDialMat = M.precisionDragDial(0xe8dec8);
  const dkBase = polarLatheX([[0, 0], [0.0148, 0], [0.0152, 0.0022], [0.0136, 0.0056], [0.0114, 0.0086], [0, 0.0092]], dkKnurlMat, 36);
  dkBase.rotation.z = Math.PI / 2; dkBase.position.set(-Wd / 2 - 0.0036, CY, 0); body.add(dkBase);
  const dkFace = polarLatheX([[0, 0.0091], [0.0096, 0.0092], [0.0088, 0.0098], [0, 0.0100]], dkDialMat, 32);
  dkFace.rotation.z = Math.PI / 2; dkFace.position.set(-Wd / 2 - 0.0036, CY, 0); body.add(dkFace);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const flute = new THREE.Mesh(new RoundedBoxGeometry(0.0044, 0.0018, 0.0022, 1, 0.0006), am);
    flute.position.set(-Wd / 2 - 0.0072, CY + Math.cos(a) * 0.0138, Math.sin(a) * 0.0138);
    flute.rotation.x = -a;
    body.add(flute);
  }
  for (let i = 0; i < 2; i++) {
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.0156 + i * 0.0235, 0.00042, 6, 48), am);
    trim.rotation.y = Math.PI / 2;
    trim.position.set(-Wd / 2 - 0.0036, CY, 0);
    body.add(trim);
  }
  // Spool: CNC large-arbor radial spoke cutouts, two-tone Dacron backing + WF fly-line layers,
  // machined knurled center quick-release cap, French-walnut handle & opposite-side counterweight boss!
  const spool = new THREE.Group(); spool.position.y = CY; body.add(spool);
  const frontSpokes = perforatedSpokeDisc(R + 0.0008, 0.0108, 5, 0.0150, R - 0.0042, 0.0032, fm, 0.155);
  frontSpokes.position.set(Wd / 2 + 0.0014, 0, 0);
  spool.add(frontSpokes);
  const spoolLipRing = new THREE.Mesh(new THREE.TorusGeometry(R + 0.0006, 0.0013, 10, 56), tiGold);
  spoolLipRing.rotation.y = Math.PI / 2; spoolLipRing.position.set(Wd / 2 + 0.0024, 0, 0); spool.add(spoolLipRing);
  // Perforated anodized large-arbor inner V-spool core
  spool.add(latheX([[0.0206, -Wd / 2 + 0.0015], [0.0222, -Wd / 2 + 0.0022], [0.0216, 0], [0.0222, Wd / 2 - 0.0022], [0.0206, Wd / 2 - 0.0015]], am, 48));
  // Machined knurled center spool-release cap on front hub (+x)
  const frontCap = polarLatheX([[0, 0], [0.0106, 0], [0.0110, 0.0026], [0.0092, 0.0048], [0, 0.0052]], dkKnurlMat, 30);
  frontCap.position.set(Wd / 2 + 0.0022, 0, 0); spool.add(frontCap);
  const frontCenterRivet = polarLatheX([[0, 0.0051], [0.0044, 0.0052], [0.0038, 0.0059], [0, 0.0061]], rivetMat, 20, { cx: 0.75, cy: 0.75, radius: 0.23 });
  frontCenterRivet.position.set(Wd / 2 + 0.0022, 0, 0); spool.add(frontCenterRivet);
  // Two-tone braided Dacron backing layer + two-tone Weight-Forward (WF) running/head fly-line layer
  const backingStripe = accent || 0xd97834;
  spool.add(latheX([[0.0220, -Wd / 2 + 0.0022], [0.0302, -Wd / 2 + 0.0024], [0.0304, 0], [0.0302, Wd / 2 - 0.0024], [0.0220, Wd / 2 - 0.0022]], lineMat([backing, backingStripe, backing], true), 56));
  const runningTint = new THREE.Color(lineColor).lerp(new THREE.Color(0xf49d46), 0.52).getHex();
  const flyLineMat = lineMat([runningTint, lineColor, lineColor, lineColor], false);
  spool.add(latheX([[0.0300, -Wd / 2 + 0.0024], [0.0386, -Wd / 2 + 0.0032], [0.0392, 0], [0.0386, Wd / 2 - 0.0032], [0.0300, Wd / 2 - 0.0024]], flyLineMat, 56));
  // Opposite-side CNC machined crescent counterweight balance boss (180° opposite handle at y = -0.033)
  {
    const cwBoss = new THREE.Mesh(new RoundedBoxGeometry(0.0052, 0.0086, 0.0168, 3, 0.0022), am);
    cwBoss.position.set(Wd / 2 + 0.0046, -0.0325, 0);
    spool.add(cwBoss);
    const cwCap = polarLatheX([[0, 0], [0.0034, 0], [0.0032, 0.0014], [0, 0.0018]], rivetMat, 18, { cx: 0.75, cy: 0.75, radius: 0.23 });
    cwCap.position.set(Wd / 2 + 0.0070, -0.0325, 0);
    spool.add(cwCap);
  }
  // +x is World Left on a hanging (!onTop) fly reel
  const handle = new THREE.Group(); handle.position.x = Wd / 2 + 0.0032; spool.add(handle);
  const stemBase = latheX([[0.0018, 0], [0.0046, 0.0005], [0.0046, 0.0022], [0.0030, 0.0030]], am, 18);
  stemBase.position.set(0.0005, 0.033, 0); handle.add(stemBase);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.006, 10), st); stem.rotation.z = Math.PI / 2; stem.position.set(0.003, 0.033, 0); handle.add(stem);
  const kn = latheX([[0, 0], [0.0055, 0.0005], [0.0064, 0.006], [0.0059, 0.02], [0.0048, 0.023], [0, 0.0235]], M.walnut(), 24); kn.position.set(0.005, 0.033, 0); handle.add(kn);
  const knRivet = polarLatheX([[0, 0.0233], [0.0034, 0.0235], [0.0030, 0.0246], [0, 0.0249]], rivetMat, 18, { cx: 0.75, cy: 0.75, radius: 0.23 });
  knRivet.position.set(0.005, 0.033, 0); handle.add(knRivet);
  bake(body);
  let spin = 0, rLine = 0.0385;
  const crank = crankEase({ antiReverse: false });
  const LOG = turnLog();
  const lineMesh = spool.children.find((c) => c.material === flyLineMat);
  const ledger = lineLedger();
  const FLY_SHAPES = [
    box('foot', v3(0, 0.003, 0), [0.006, 0.002, 0.026], 0.001),
    box('stem', v3(0, (0.002 + CY - R + 0.004) / 2, 0), [0.004, (CY - R + 0.002) / 2, 0.011], 0.0015),
    cyl('body', v3(-Wd / 2 - 0.0085, CY, 0), v3(Wd / 2 + 0.004, CY, 0), R + 0.003)
  ];
  const FLY_HANDLE = [cyl('knob', v3(0.005, 0.033, 0), v3(0.0285, 0.033, 0), 0.0062), cap('crank', v3(0, 0.033, 0), v3(0.006, 0.033, 0), 0.002)];
  const F = {
    group: g, handle, spool, bailOpen: false, kind: 'fly', handleSide: -1, knobKind: 'barrel',
    gearRatio: 1.0,
    get omega() { return crank.omega(); },
    knobLocal: new THREE.Vector3(0.017, 0.033, 0),
    lineExit: new THREE.Vector3(0, SEAT + CY - 0.039, 0),
    footHalf: 0.026, footTop: 0.0043,
    place: makePlace(g, false),
    setSeat(r) { body.position.y = r - 0.001 + 0.0003; F.lineExit.y = body.position.y + CY - rLine; },
    // Hanging under the blank (!onTop => +y_local is World Down, -z_local is World Forward):
    // +spin turns forward (+1) during line strip/retrieve; active drag scream (dragOut > 0.35)
    // smoothly reverses (-0.55) via ~0.11s flywheel inertia without jerky step jumps!
    turn(rate, dt, opts = null) {
      const r = rate || 0;
      const dSpin = dt === undefined ? r : crank(r, dt, opts);
      spin += dSpin;
      if (dSpin >= 0) {
        if (r > 0 && !(opts && opts.stripRetrieve)) LOG.crank += dSpin;
        if (dSpin > 0) LOG.wound += dSpin * rLine;
      } else {
        LOG.paid += (-dSpin) * rLine;
      }
      spool.rotation.x = spin;
    },
    setBail(open) { this.bailOpen = !!open; },
    // Direct-drive fly reel: record paid line cleanly; avoid double-stepping if flywheel damper is already reversing
    payOut(m) {
      if (!(m > 0)) return;
      LOG.paid += m;
      ledger.paid += m;
      if (!(crank.omega() < -0.5)) {
        spin -= m / Math.max(1e-4, rLine);
        spool.rotation.x = spin;
      }
    },
    peel(ds) { F.payOut(ds); },
    // a weight-forward line is ~27 m: as it goes out the wound line drops toward the backing
    setLineOut(m) {
      const free = ledger.step(m);
      LOG.out = m;
      rLine = fillRadius(0.0300, 0.0385, ledger.out, 27);
      if (lineMesh) { const k = rLine / 0.0385; lineMesh.scale.set(1, k, k); }
      F.lineExit.y = body.position.y + CY - rLine;
      if (free > 0) { spin -= free / rLine; spool.rotation.x = spin; }
    },
    lineOnSpool() { return rLine; },
    log: LOG,
    shapes(o = []) {
      body.updateWorldMatrix(true, true);
      pushShapes(o, body, FLY_SHAPES, 1);
      return pushShapes(o, handle, FLY_HANDLE, 1);
    }
  };
  return F;
}

/* ======================= inline ice reel ======================= */
export function inlineReel({ lineColor = 0x9ad0e8, color = 0x1f5aa8 } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Group(); body.position.y = SEAT; g.add(body);
  const bm = M.body(color), am = M.anod(0xd0d4d8), st = M.steel();
  const CY = 0.03, R = 0.024, Wd = 0.026;
  const foot = slab([[-0.024, 0.001], [0.024, 0.001], [0.0205, 0.0045], [-0.0205, 0.0045]], 0.011, bm, 0.001); foot.rotation.y = Math.PI / 2; body.add(foot);
  const pillar = slab([[-0.006, 0.002], [0.006, 0.002], [0.008, CY - R + 0.003], [-0.008, CY - R + 0.003]], 0.007, bm, 0.0012); pillar.rotation.y = Math.PI / 2; body.add(pillar);
  // a closed round housing, open at the front for the line, a drag star on the back
  { const hs = latheX([[0, -Wd / 2], [R + 0.002, -Wd / 2], [R + 0.003, -Wd / 2 + 0.003], [R + 0.003, Wd / 2 - 0.004], [R + 0.002, Wd / 2 - 0.002], [R - 0.004, Wd / 2 - 0.002]], bm, 56); hs.position.y = CY; body.add(hs); }
  const spool = new THREE.Group(); spool.position.y = CY; body.add(spool);
  spool.add(latheX([[0.005, Wd / 2 - 0.004], [R - 0.001, Wd / 2 - 0.004], [R - 0.001, Wd / 2 - 0.001], [0.005, Wd / 2 - 0.001]], am, 48));
  const inLineMat = lineMat([lineColor]);
  spool.add(latheX([[0.012, -Wd / 2 + 0.003], [0.0185, -Wd / 2 + 0.003], [0.0185, Wd / 2 - 0.005], [0.012, Wd / 2 - 0.005]], inLineMat, 40));
  // +x is World Left on a hanging (!onTop) inline ice reel; handle is parented to body (NOT spool)
  // so free-spool dropping spins the spool forward while the crank handle stays 100% locked still!
  const handle = new THREE.Group(); handle.position.set(Wd / 2 - 0.001, CY, 0); body.add(handle);
  const arm = sweptCrankArm([[0.0015, -0.004, 0], [0.0055, 0.008, 0], [0.0095, 0.019, 0]], [0.0014, 0.0028], [0.0012, 0.0022], am);
  handle.add(arm);
  const kn = latheX([[0, 0], [0.0035, 0.0005], [0.0042, 0.004], [0.0038, 0.013], [0, 0.0135]], M.eva(), 18); kn.position.set(0.010, 0.019, 0); handle.add(kn);
  // Thumb free-spool trigger tab behind the stem: depresses when bailOpen === true (drop / letOut)
  const trigger = new THREE.Group(); trigger.position.set(0, CY - 0.0165, 0.0185); body.add(trigger);
  {
    const tab = new THREE.Mesh(new RoundedBoxGeometry(0.0068, 0.0032, 0.0115, 2, 0.0012), M.rubber());
    tab.position.set(0, -0.0008, 0.0045);
    tab.rotation.x = -0.26;
    trigger.add(tab);
    const tipStripe = new THREE.Mesh(new RoundedBoxGeometry(0.0052, 0.0012, 0.0032, 1, 0.0005), am);
    tipStripe.position.set(0, 0.0006, 0.0082);
    tipStripe.rotation.x = -0.26;
    trigger.add(tipStripe);
  }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; const p = new THREE.Mesh(new RoundedBoxGeometry(0.0025, 0.01, 0.0035, 1, 0.001), am); p.position.set(-Wd / 2 - 0.0015, CY + Math.cos(a) * 0.006, Math.sin(a) * 0.006); p.rotation.x = -a; body.add(p); }
  const guide = new THREE.Mesh(new THREE.TorusGeometry(0.0022, 0.0006, 6, 14), st); guide.position.set(0, CY - R - 0.002, -0.012); guide.rotation.y = Math.PI / 2; body.add(guide);
  bake(body);
  const GEAR_INLINE = 2.2;
  let crankSpin = 0, spoolSpin = 0, rLine = 0.0185, triggerK = 0;
  const applyTrigger = () => {
    trigger.rotation.x = 0.38 * triggerK;
    trigger.position.y = CY - 0.0165 + 0.0022 * triggerK;
  };
  const crank = crankEase();
  const LOG = turnLog();
  const lineMesh = spool.children.find((c) => c.material === inLineMat);
  const ledger = lineLedger();
  const IN_SHAPES = [
    box('foot', v3(0, 0.0028, 0), [0.0055, 0.0018, 0.024], 0.001),
    box('stem', v3(0, (0.002 + CY - R + 0.003) / 2, 0), [0.0035, (CY - R + 0.001) / 2, 0.008], 0.001),
    cyl('body', v3(-Wd / 2 - 0.003, CY, 0), v3(Wd / 2, CY, 0), R + 0.003)
  ];
  const IN_HANDLE = [cyl('knob', v3(0.010, 0.019, 0), v3(0.0235, 0.019, 0), 0.0042), cap('crank', v3(0.0015, -0.004, 0), v3(0.0095, 0.019, 0), 0.0028)];
  const I = {
    group: g, handle, spool, trigger, bailOpen: false, kind: 'inline', handleSide: -1, knobKind: 'barrel',
    gearRatio: GEAR_INLINE, clutchK: () => triggerK,
    get omega() { return crank.omega(); },
    knobLocal: new THREE.Vector3(0.0165, 0.019, 0),
    lineExit: new THREE.Vector3(0, SEAT + CY - R - 0.002, -0.012),
    footHalf: 0.024, footTop: 0.0038,
    place: makePlace(g, false),
    setSeat(r) { body.position.y = r - 0.001 + 0.0003; I.lineExit.y = body.position.y + CY - R - 0.002; },
    turn(rate, dt, opts = null) {
      const r = rate || 0;
      if (r > 0 && this.bailOpen) {
        this.bailOpen = false;
        triggerK = 0;
        applyTrigger();
      }
      if (this.bailOpen && !(r > 0)) {
        crank.reset();
      } else {
        const dSpin = crank(r, dt, opts);
        crankSpin += Math.max(0, dSpin);
        spoolSpin += dSpin * GEAR_INLINE;
        if (dSpin >= 0 && r > 0) {
          LOG.crank += dSpin;
          LOG.wound += dSpin * GEAR_INLINE * rLine;
        } else if (dSpin < 0) {
          LOG.paid += (-dSpin) * GEAR_INLINE * rLine;
        }
      }
      handle.rotation.x = crankSpin;
      spool.rotation.x = spoolSpin;
    },
    setBail(open) {
      this.bailOpen = !!open;
      if (this.bailOpen) crank.reset();
      triggerK = this.bailOpen ? 1 : 0;
      applyTrigger();
    },
    payOut(m) {
      if (!(m > 0)) return;
      LOG.paid += m;
      spoolSpin -= m / Math.max(1e-4, rLine);
      spool.rotation.x = spoolSpin;
      ledger.paid += m;
    },
    peel(ds) { I.payOut(ds); },
    setLineOut(m) {
      const free = ledger.step(m);
      LOG.out = m;
      rLine = fillRadius(0.0125, 0.0185, ledger.out, 60);
      if (lineMesh) { const k = rLine / 0.0185; lineMesh.scale.set(1, k, k); }
      if (free > 0) { spoolSpin -= free / Math.max(1e-4, rLine); spool.rotation.x = spoolSpin; }
    },
    lineOnSpool() { return rLine; },
    log: LOG,
    shapes(o = []) {
      body.updateWorldMatrix(true, true);
      pushShapes(o, body, IN_SHAPES, 1);
      return pushShapes(o, handle, IN_HANDLE, 1);
    }
  };
  return I;
}
