/* The kitchens' rooms. Each restaurant is a real place around the work: a counter that runs
   past the edges of the frame with its front down to the floor, a back wall with a splashback,
   an extractor hood with its light strip, shelves with what that kitchen keeps on them, and
   the practical lamps you can see. The room is lit as a room is: a soft key from above (with
   the shadow), the practicals, a fill, and an image of a real interior for what glossy plates,
   sauces and steel reflect.

   Scanned CC0 surfaces and props from Poly Haven live in assets_slimshi/cook_slimshi (fetched by
   tools_slimshi/fetch_cook_slimshi.mjs). Everything loads in the background when the cook module
   starts; a room built before its maps arrive gets them when they do.

   Coordinates match the kitchens: counter top at y = 0, its front edge at z = +0.70, the back
   wall at z = -0.62, the work between x = -0.9 and x = 0.9. */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { applyCustomMap, customTexRecord } from './customtex_slimshi.js';
import { clamp } from './core_slimshi.js';

const DIR = './assets_slimshi/cook_slimshi/';
const BACK = -0.62, FRONT = 0.70, FLOOR = -0.9;

/* ------------------------------------------------------------------ loading */

const texLoader = new THREE.TextureLoader();
const gltfLoader = new GLTFLoader();
const TEX = new Map();       // file → texture (shared; a material clones only the transform)
const GLB = new Map();       // name → { scene, promise }
const HDR = new Map();       // name → { tex (equirect), pmrem }
let pending = [];

/* A clone of a texture made before its image arrives uploads nothing and never looks again
   (its own version is what three checks), so every clone is remembered and bumped on load. */
function texFile(file, srgb) {
  const key = file + (srgb ? ':s' : ':l');
  if (TEX.has(key)) return TEX.get(key);
  const rec = { tex: null, clones: [], loaded: false };
  rec.tex = texLoader.load(DIR + file, () => {
    rec.loaded = true;
    for (const c of rec.clones) c.needsUpdate = true;
    rec.clones.length = 0;
  }, undefined, () => { /* a missing map leaves the colour */ });
  rec.tex.wrapS = rec.tex.wrapT = THREE.RepeatWrapping;
  rec.tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  rec.tex.anisotropy = 8;
  TEX.set(key, rec);
  return rec;
}
function texCopy(rec, rx, ry) {
  const c = rec.tex.clone();
  c.repeat.set(rx, ry);
  if (rec.loaded) c.needsUpdate = true; else rec.clones.push(c);
  return c;
}

/* A scanned surface: diffuse, GL normal and ARM (AO, roughness, metalness), repeated so a texel
   stays the size it was scanned at. Each call gets its own map transforms. */
function scanned(id, repX, repY, { color = 0xffffff, rough = 1, metal = 0, normal = 1, clearcoat = 0, ccr = 0.2, env = 1 } = {}) {
  const maps = {
    map: texFile(`${id}_diff_slimshi.jpg`, true),
    normalMap: texFile(`${id}_nor_slimshi.jpg`, false),
    arm: texFile(`${id}_arm_slimshi.jpg`, false)
  };
  const map = texCopy(maps.map, repX, repY), nor = texCopy(maps.normalMap, repX, repY), arm = texCopy(maps.arm, repX, repY);
  const m = new THREE.MeshPhysicalMaterial({
    color, map, normalMap: nor, roughnessMap: arm, metalnessMap: arm, aoMap: arm, aoMapIntensity: 0.9,
    roughness: rough, metalness: metal, clearcoat, clearcoatRoughness: ccr, envMapIntensity: env
  });
  m.normalScale.set(normal, normal);
  return m;
}

/* Radiance .hdr (RGBE, run-length encoded scanlines) to half floats. */
function parseHDR(buf) {
  const b = new Uint8Array(buf);
  let p = 0;
  const line = () => { let s = ''; while (p < b.length && b[p] !== 10) s += String.fromCharCode(b[p++]); p++; return s; };
  let w = 0, h = 0;
  for (let i = 0; i < 40; i++) {
    const l = line();
    const m = l.match(/-Y\s+(\d+)\s+\+X\s+(\d+)/);
    if (m) { h = +m[1]; w = +m[2]; break; }
  }
  if (!w || !h) throw new Error('hdr: no size');
  const rgbe = new Uint8Array(w * h * 4);
  const scan = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) {
    if (b[p] === 2 && b[p + 1] === 2 && ((b[p + 2] << 8) | b[p + 3]) === w) {
      p += 4;
      for (let c = 0; c < 4; c++) {
        let x = 0;
        while (x < w) {
          let n = b[p++];
          if (n > 128) { n -= 128; const v = b[p++]; for (let k = 0; k < n; k++) scan[(x++) * 4 + c] = v; }
          else { for (let k = 0; k < n; k++) scan[(x++) * 4 + c] = b[p++]; }
        }
      }
      rgbe.set(scan, y * w * 4);
    } else {
      rgbe.set(b.subarray(p, p + w * 4), y * w * 4); p += w * 4;
    }
  }
  const out = new Uint16Array(w * h * 4);
  const toH = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < w * h; i++) {
    const e = rgbe[i * 4 + 3];
    const f = e ? Math.pow(2, e - 136) : 0;
    out[i * 4] = toH(Math.min(65000, rgbe[i * 4] * f));
    out[i * 4 + 1] = toH(Math.min(65000, rgbe[i * 4 + 1] * f));
    out[i * 4 + 2] = toH(Math.min(65000, rgbe[i * 4 + 2] * f));
    out[i * 4 + 3] = toH(1);
  }
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
  t.flipY = true;
  t.needsUpdate = true;
  return t;
}

function loadHDR(name) {
  if (HDR.has(name)) return HDR.get(name).promise;
  const rec = { tex: null, pmrem: null, promise: null };
  rec.promise = fetch(`${DIR}${name}_1k_slimshi.hdr`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
    .then((buf) => { rec.tex = parseHDR(buf); return rec; })
    .catch(() => rec);
  HDR.set(name, rec);
  return rec.promise;
}

function loadGLB(name) {
  if (GLB.has(name)) return GLB.get(name).promise;
  const rec = { scene: null, promise: null };
  rec.promise = new Promise((res) => {
    gltfLoader.load(`${DIR}${name}_slimshi.glb`, (g) => {
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true; o.receiveShadow = true;
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) { m.userData.shared = true; if (m.map) m.map.anisotropy = 8; }
        o.geometry.userData.shared = true;
      });
      rec.scene = g.scene; res(rec);
    }, undefined, () => res(rec));
  });
  GLB.set(name, rec);
  return rec.promise;
}

const PROPS = ['chinese_screen_panels', 'antique_ceramic_vase_01', 'tea_set_01', 'food_ginger_01', 'small_lpg_tank', 'plastic_crate_01',
  'plastic_monobloc_chair_01', 'caged_hanging_light', 'rollershutter_door', 'metal_stool_01', 'ceramic_pot', 'wicker_basket_01',
  'wooden_stool_01', 'wooden_lantern_01', 'wooden_spoon', 'steel_frame_shelves_01', 'modern_ceiling_lamp_01', 'lemon', 'food_lime_01', 'wooden_cutting_board'];
const SURFACES = ['rosewood_veneer1', 'long_white_tiles', 'dirty_tiles', 'red_bricks_04', 'wood_table_worn', 'worn_plaster_wall', 'terrazzo_tiles', 'marble_01', 'kitchen_wood', 'granite_tile_04'];
const PROBES = { siji: 'warm_restaurant', jiahua: 'fireplace', niuti: 'fireplace', taomilao: 'newman_cafeteria', prep: 'warm_restaurant' };

const CUSTOM_COOK_MAPS = [
  ['cast_iron_wok_patina_slimshi.jpg', false],
  ['plate_qinghua_slimshi.jpg', true],
  ['cook_blue_white_floral_border_slimshi.jpg', false],
  ['cook_clay_casserole_glaze_slimshi.jpg', false],
  ['blade_damascus_forged_steel_slimshi.jpg', false],
  ['broth_braised_amber_gloss_slimshi.jpg', false],
  ['ceramic_soup_bowl_glaze_slimshi.jpg', false],
  ['slate_platter_slimshi.jpg', false],
  ['bamboo_mat_slimshi.jpg', false],
  ['kitchen_wood_counter_slimshi.jpg', false]
];

/* start every download now; the kitchen is built long before the player gets there */
export function preloadCookAssets() {
  for (const s of SURFACES) { texFile(`${s}_diff_slimshi.jpg`, true); texFile(`${s}_nor_slimshi.jpg`, false); texFile(`${s}_arm_slimshi.jpg`, false); }
  for (const [f, clampEdge] of CUSTOM_COOK_MAPS) customTexRecord(f, { srgb: true, clampEdge });
  pending = [...PROPS.map(loadGLB), ...Object.values(PROBES).filter((v, i, a) => a.indexOf(v) === i).map(loadHDR)];
  return Promise.all(pending);
}
export function cookAssetsReady() {
  return PROPS.every((n) => GLB.has(n) && GLB.get(n).scene) && Object.values(PROBES).every((n) => HDR.has(n) && HDR.get(n).tex);
}

/* The light probe for a kitchen: PMREM of the interior, scaled to the room (three r160 has no
   scene-wide environment intensity, so the scale is baked into the probe), made once. */
const PROBE_CACHE = new Map();
export function probeFor(style, renderer, scale = 1) {
  const name = PROBES[style] || PROBES.prep;
  const rec = HDR.get(name);
  if (!rec || !rec.tex) return null;
  const key = `${name}:${scale.toFixed(3)}`;
  if (PROBE_CACHE.has(key)) return PROBE_CACHE.get(key);
  const src = rec.tex, d = src.image.data, out = new Uint16Array(d.length);
  const fromH = THREE.DataUtils.fromHalfFloat, toH = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < d.length; i++) out[i] = (i & 3) === 3 ? d[i] : toH(Math.min(65000, fromH(d[i]) * scale));
  const t = new THREE.DataTexture(out, src.image.width, src.image.height, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.flipY = true; t.needsUpdate = true;
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromEquirectangular(t).texture;
  pm.dispose(); t.dispose();
  PROBE_CACHE.set(key, env);
  return env;
}

/* a placed copy of a loaded prop (shared geometry and materials); a prop that has not arrived
   is put in when it does */
function getCachedRecBox(rec) {
  if (!rec._unitBox && rec.scene) {
    rec._unitBox = new THREE.Box3().setFromObject(rec.scene);
  }
  return rec._unitBox;
}

function prop(parent, name, x, y, z, { ry = 0, s = 1, rx = 0, rz = 0, shadow = true, fit = null } = {}) {
  const holder = new THREE.Group();
  holder.position.set(x, y, z); holder.rotation.set(rx, ry, rz); holder.scale.setScalar(s);
  parent.add(holder);
  const put = (rec) => {
    if (!rec.scene || holder.userData.gone) return;
    const c = rec.scene.clone(true);
    c.traverse((o) => { if (o.isMesh) { o.castShadow = shadow; o.receiveShadow = true; } });
    if (fit) {
      // scale to a wanted height (m), standing on y = 0
      const b = getCachedRecBox(rec) || new THREE.Box3().setFromObject(c);
      const k = fit / Math.max(1e-4, b.max.y - b.min.y);
      c.scale.setScalar(k); c.position.y = -b.min.y * k;
    }
    holder.add(c);
  };
  const rec = GLB.get(name);
  if (rec && rec.scene) put(rec); else loadGLB(name).then(put);
  return holder;
}

/* A scanned prop stretched into a box w × h × d (metres), standing on y = 0 and centred, or null
   while it has not loaded. The clip check keeps measuring the box it replaces (noClip). */
export function scanInBox(name, w, h, d) {
  /* With the kitchen's files not fetched yet, ask for this one prop now rather than leaving
     it out for good: anything the station needs appears when the scan lands. */
  const rec = GLB.get(name);
  if (!rec || !rec.scene) { if (!rec) loadGLB(name); return null; }
  const c = rec.scene.clone(true);
  const b = getCachedRecBox(rec) || new THREE.Box3().setFromObject(c);
  const sz = b.getSize(new THREE.Vector3()), ct = b.getCenter(new THREE.Vector3());
  // lay the longest horizontal side along x
  const g = new THREE.Group();
  if (sz.z > sz.x) { c.rotation.y = Math.PI / 2; const t = sz.x; sz.x = sz.z; sz.z = t; const tc = ct.x; ct.x = -ct.z; ct.z = tc; }
  c.position.set(-ct.x, -b.min.y, -ct.z);
  g.add(c);
  g.scale.set(w / sz.x, h / sz.y, d / sz.z);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.userData.noClip = true; } });
  g.userData.noClip = true;
  return g;
}

/* Attach a scanned prop into `holder` as soon as it is ready. This lets a safe procedural
   placeholder exist for frame 0, while the real scan silently takes over once the GLB lands. */
export function attachScanInBox(holder, name, w, h, d, { onAttach = null } = {}) {
  if (!holder) return null;
  const tryAttach = () => {
    if (holder.userData.scanAttached) return true;
    const scan = scanInBox(name, w, h, d);
    if (!scan) return false;
    holder.userData.scanAttached = true;
    holder.add(scan);
    if (onAttach) onAttach(scan);
    return true;
  };
  if (!tryAttach()) loadGLB(name).then(() => { tryAttach(); });
  return holder;
}

/* ------------------------------------------------------------------ materials of the room */

const M = {};
function brushedSteel(tint = 0xc9ccd0, rough = 0.34) {
  // brushed stainless: the highlight stretches across the grain, as it does on a real pass
  const [c, g] = canvas(512, 64);
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 900; i++) {
    const y = Math.random() * 64, v = 120 + Math.random() * 120 | 0;
    g.fillStyle = `rgba(${v},${v},${v},${0.05 + Math.random() * 0.12})`;
    g.fillRect(0, y, 512, 0.6 + Math.random() * 1.2);
  }
  // broad wipe marks, the cloth's last pass
  for (let i = 0; i < 18; i++) {
    const x = Math.random() * 512, w = 30 + Math.random() * 120;
    const gd = g.createLinearGradient(x, 0, x + w, 0);
    gd.addColorStop(0, 'rgba(0,0,0,0)'); gd.addColorStop(0.5, `rgba(${Math.random() > 0.5 ? 210 : 70},${Math.random() > 0.5 ? 210 : 70},${Math.random() > 0.5 ? 210 : 70},0.08)`); gd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gd; g.fillRect(x, 0, w, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8;
  return new THREE.MeshPhysicalMaterial({ color: tint, metalness: 1, roughness: rough, roughnessMap: t, anisotropy: 0.75, anisotropyRotation: 0, clearcoat: 0.15, clearcoatRoughness: 0.3 });
}
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function mat(name) {
  if (M[name]) return M[name];
  let m;
  switch (name) {
    case 'steel': m = brushedSteel(0xc9ccd0, 0.3); break;
    case 'steelDark': m = brushedSteel(0x8e9399, 0.4); break;
    // an old street-stall steel, scoured dull: it reflects the room as a smear, not a mirror
    case 'steelWorn': m = brushedSteel(0x857f78, 0.58); m.anisotropy = 0.4; m.clearcoat = 0; m.metalness = 0.85; break;
    case 'blackSteel': m = new THREE.MeshPhysicalMaterial({ color: 0x18191b, roughness: 0.38, metalness: 0.85, clearcoat: 0.3, clearcoatRoughness: 0.3 }); break;
    case 'rubber': m = new THREE.MeshStandardMaterial({ color: 0x1b1c1d, roughness: 0.85 }); break;
    case 'grout': m = new THREE.MeshStandardMaterial({ color: 0x2a2826, roughness: 0.95 }); break;
    case 'brass': m = new THREE.MeshStandardMaterial({ color: 0xb99a5a, roughness: 0.28, metalness: 1 }); break;
    case 'lacquer': m = new THREE.MeshPhysicalMaterial({ color: 0x3a120c, roughness: 0.35, clearcoat: 0.9, clearcoatRoughness: 0.12 }); break;
    case 'porcelain':
      m = new THREE.MeshPhysicalMaterial({ color: 0xe8e6e0, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04 });
      applyCustomMap(m, 'map', 'cook_blue_white_floral_border_slimshi.jpg', { repeat: [1, 1], srgb: true, onApply: (mt) => { mt.color.setHex(0xf8f7f2); } });
      applyCustomMap(m, 'bumpMap', 'cook_blue_white_floral_border_slimshi.jpg', { repeat: [1, 1], srgb: false, onApply: (mt) => { mt.bumpScale = 0.00024; } });
      break;
    case 'qinghuaFloral':
      m = new THREE.MeshPhysicalMaterial({ color: 0xeeece6, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.035 });
      applyCustomMap(m, 'map', 'cook_blue_white_floral_border_slimshi.jpg', { repeat: [2, 1], srgb: true, onApply: (mt) => { mt.color.setHex(0xfaf9f5); } });
      applyCustomMap(m, 'bumpMap', 'cook_blue_white_floral_border_slimshi.jpg', { repeat: [2, 1], srgb: false, onApply: (mt) => { mt.bumpScale = 0.00028; } });
      break;
    case 'damascusBlade':
      m = new THREE.MeshPhysicalMaterial({
        color: 0xcfd4da, metalness: 0.94, roughness: 0.16,
        anisotropy: 0.78, anisotropyRotation: 0,
        clearcoat: 0.38, clearcoatRoughness: 0.10, envMapIntensity: 1.25
      });
      applyCustomMap(m, 'map', 'blade_damascus_forged_steel_slimshi.jpg', {
        repeat: [1, 1], srgb: true, clampEdge: true,
        onApply: (mt) => { mt.color.setHex(0xf2f5f8); }
      });
      applyCustomMap(m, 'bumpMap', 'blade_damascus_forged_steel_slimshi.jpg', {
        repeat: [1, 1], srgb: false, clampEdge: true,
        onApply: (mt) => { mt.bumpScale = 0.00065; }
      });
      break;
    case 'braisedBroth':
      m = new THREE.MeshPhysicalMaterial({
        color: 0x6a2810, roughness: 0.065, metalness: 0.04,
        clearcoat: 1.0, clearcoatRoughness: 0.025, envMapIntensity: 1.35
      });
      applyCustomMap(m, 'map', 'broth_braised_amber_gloss_slimshi.jpg', {
        repeat: [1.15, 1.15], srgb: true,
        onApply: (mt) => { mt.color.setHex(0xfff6ee); }
      });
      applyCustomMap(m, 'bumpMap', 'broth_braised_amber_gloss_slimshi.jpg', {
        repeat: [1.15, 1.15], srgb: false,
        onApply: (mt) => { mt.bumpScale = 0.00085; }
      });
      break;
    case 'casseroleGlaze':
      m = new THREE.MeshPhysicalMaterial({ color: 0x462818, roughness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.08 });
      applyCustomMap(m, 'map', 'cook_clay_casserole_glaze_slimshi.jpg', { repeat: [2, 1], srgb: true, onApply: (mt) => { mt.color.setHex(0xe8dcd2); } });
      break;
    case 'castWok':
      m = new THREE.MeshPhysicalMaterial({ color: 0x26282c, metalness: 0.80, roughness: 0.40, clearcoat: 0.28, clearcoatRoughness: 0.25 });
      applyCustomMap(m, 'map', 'cook_seasoned_carbon_wok_hammered_slimshi.jpg', { repeat: [1.5, 1.5], srgb: true, onApply: (mt) => { mt.color.setHex(0xe7edf2); } });
      applyCustomMap(m, 'bumpMap', 'cook_seasoned_carbon_wok_hammered_slimshi.jpg', { repeat: [1.5, 1.5], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0012; } });
      break;
    case 'butcherBlockWet':
      m = new THREE.MeshPhysicalMaterial({ color: 0x7c5538, roughness: 0.52, clearcoat: 0.26, clearcoatRoughness: 0.22 });
      applyCustomMap(m, 'map', 'cook_endgrain_butcher_block_wet_slimshi.jpg', { repeat: [1, 1], srgb: true, clampEdge: true, onApply: (mt) => { mt.color.setHex(0xf3eadc); } });
      applyCustomMap(m, 'bumpMap', 'cook_endgrain_butcher_block_wet_slimshi.jpg', { repeat: [1, 1], srgb: false, clampEdge: true, onApply: (mt) => { mt.bumpScale = 0.0014; } });
      break;
    case 'knifeWood':
      m = new THREE.MeshPhysicalMaterial({ color: 0x422416, roughness: 0.42, clearcoat: 0.52, clearcoatRoughness: 0.22 });
      break;
    case 'lampPorcelain': m = new THREE.MeshPhysicalMaterial({ color: 0xe8e6e0, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 }); break;
    case 'celadon':
      m = new THREE.MeshPhysicalMaterial({ color: 0xd4e2d6, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.04, sheen: 0.15, sheenColor: new THREE.Color(0xdcf0e4) });
      applyCustomMap(m, 'map', 'ceramic_soup_bowl_glaze_slimshi.jpg', { repeat: [2, 1], srgb: true, onApply: (mt) => { mt.color.setHex(0xf2f6f0); } });
      applyCustomMap(m, 'bumpMap', 'ceramic_soup_bowl_glaze_slimshi.jpg', { repeat: [2, 1], srgb: false, onApply: (mt) => { mt.bumpScale = 0.00035; } });
      break;
    case 'slateBoard':
      m = new THREE.MeshPhysicalMaterial({ color: 0x26292d, roughness: 0.72, clearcoat: 0.14, clearcoatRoughness: 0.5 });
      applyCustomMap(m, 'map', 'slate_platter_slimshi.jpg', { repeat: [1.4, 1.0], srgb: true, onApply: (mt) => { mt.color.setHex(0xd8dce0); } });
      applyCustomMap(m, 'bumpMap', 'slate_platter_slimshi.jpg', { repeat: [1.4, 1.0], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0016; } });
      break;
    case 'bambooMat':
      m = new THREE.MeshPhysicalMaterial({ color: 0x9ab878, roughness: 0.74, clearcoat: 0.12, clearcoatRoughness: 0.45, sheen: 0.25, sheenColor: new THREE.Color(0xeef6d8) });
      applyCustomMap(m, 'map', 'bamboo_mat_slimshi.jpg', { repeat: [1.3, 1.0], srgb: true, onApply: (mt) => { mt.color.setHex(0xf2f6ec); } });
      applyCustomMap(m, 'bumpMap', 'bamboo_mat_slimshi.jpg', { repeat: [1.3, 1.0], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0014; } });
      break;
    case 'steamerBamboo':
      m = new THREE.MeshPhysicalMaterial({ color: 0xb9995e, roughness: 0.58, clearcoat: 0.18, clearcoatRoughness: 0.32, sheen: 0.18, sheenColor: new THREE.Color(0xf8f0d6) });
      applyCustomMap(m, 'map', 'cook_bamboo_steamer_weave_rim_slimshi.jpg', { repeat: [1.4, 1.1], srgb: true, onApply: (mt) => { mt.color.setHex(0xf9f1e0); } });
      applyCustomMap(m, 'bumpMap', 'cook_bamboo_steamer_weave_rim_slimshi.jpg', { repeat: [1.4, 1.1], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0012; } });
      break;
    case 'hinokiCounter':
      m = new THREE.MeshPhysicalMaterial({ color: 0xc8a47c, roughness: 0.46, clearcoat: 0.34, clearcoatRoughness: 0.24 });
      applyCustomMap(m, 'map', 'kitchen_wood_counter_slimshi.jpg', { repeat: [3.2, 1.1], srgb: true, onApply: (mt) => { mt.color.setHex(0xfaf4ec); } });
      applyCustomMap(m, 'bumpMap', 'kitchen_wood_counter_slimshi.jpg', { repeat: [3.2, 1.1], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0009; } });
      break;
    case 'hinokiWarm':
      m = new THREE.MeshPhysicalMaterial({ color: 0xa08068, roughness: 0.58, clearcoat: 0.22, clearcoatRoughness: 0.35 });
      applyCustomMap(m, 'map', 'kitchen_wood_counter_slimshi.jpg', { repeat: [3.0, 1.0], srgb: true, onApply: (mt) => { mt.color.setHex(0xdcc4aa); } });
      applyCustomMap(m, 'bumpMap', 'kitchen_wood_counter_slimshi.jpg', { repeat: [3.0, 1.0], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0011; } });
      break;
    case 'hinokiFront':
      m = new THREE.MeshPhysicalMaterial({ color: 0xba9670, roughness: 0.56, clearcoat: 0.2, clearcoatRoughness: 0.3 });
      applyCustomMap(m, 'map', 'kitchen_wood_counter_slimshi.jpg', { repeat: [3.6, 1.0], srgb: true, onApply: (mt) => { mt.color.setHex(0xede2d4); } });
      break;
    case 'hinokiShelf':
      m = new THREE.MeshPhysicalMaterial({ color: 0xc4a078, roughness: 0.5, clearcoat: 0.28, clearcoatRoughness: 0.26 });
      applyCustomMap(m, 'map', 'kitchen_wood_counter_slimshi.jpg', { repeat: [2.2, 0.4], srgb: true, onApply: (mt) => { mt.color.setHex(0xf4ece0); } });
      break;
    case 'glassJar': m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.06, transmission: 0.9, thickness: 0.004, ior: 1.5, transparent: true }); break;
    case 'chilliDry': m = new THREE.MeshPhysicalMaterial({ color: 0x8a1a10, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.35 }); break;
    case 'garlicSkin': m = new THREE.MeshPhysicalMaterial({ color: 0xe8dcc8, roughness: 0.6, sheen: 0.6, sheenColor: new THREE.Color(0xfff4e0) }); break;
    case 'twine': m = new THREE.MeshStandardMaterial({ color: 0x9a7a4a, roughness: 0.9 }); break;
    case 'cloth': m = new THREE.MeshPhysicalMaterial({ color: 0xd8d2c4, roughness: 0.9, sheen: 0.6, sheenColor: new THREE.Color(0xfff4e6) }); break;
    case 'charcoalEmber':
      m = new THREE.MeshStandardMaterial({ color: 0xffb06a, roughness: 0.88, emissive: 0xff5a18, emissiveIntensity: 0.42 });
      applyCustomMap(m, 'map', 'cook_charcoal_ember_glow_bed_slimshi.jpg', { repeat: [1, 1], srgb: true, clampEdge: true, onApply: (mt) => { mt.color.setHex(0xffffff); } });
      applyCustomMap(m, 'emissiveMap', 'cook_charcoal_ember_glow_bed_slimshi.jpg', { repeat: [1, 1], srgb: true, clampEdge: true });
      break;
    default: m = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.7 });
  }
  m.userData.shared = true;
  M[name] = m;
  return m;
}
const own = (m) => { m.userData.shared = false; return m; };

function box(parent, w, h, d, m, x, y, z, r = 0.004) {
  const o = new THREE.Mesh(r > 0 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true;
  parent.add(o);
  return o;
}
function plane(parent, w, h, m, x, y, z, ry = 0, rx = 0) {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  o.position.set(x, y, z); o.rotation.set(rx, ry, 0); o.receiveShadow = true;
  parent.add(o);
  return o;
}
/* a self-lit lamp face: bright enough to bloom, not a light source itself */
function glow(color, k) { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }); return m; }

/* ------------------------------------------------------------------ shared room parts */

/* The counter: a slab with a real front edge, the cabinet front down to the floor with a kick
   plate, and the floor. It runs four metres so no frame finds its end. */
function counterRun(root, top, { front = null, kick = 'blackSteel', floor = null, slabH = 0.04, width = 4.2 } = {}) {
  box(root, width, slabH, FRONT - BACK + 0.04, top, 0, -slabH / 2, (FRONT + BACK) / 2 + 0.02, 0.006);
  // the cabinets under it, set back from the edge as real ones are
  const fm = front || mat('steelDark');
  box(root, width, -FLOOR - slabH - 0.1, 0.02, fm, 0, (FLOOR - slabH + 0.1) / 2 - slabH * 0, FRONT - 0.04, 0.002);
  // door seams: dark lines every 60 cm
  for (let x = -2.1; x <= 2.1; x += 0.6) box(root, 0.004, -FLOOR - slabH - 0.14, 0.004, mat('grout'), x, (FLOOR + 0.1) / 2 - slabH / 2, FRONT - 0.028, 0);
  box(root, width, 0.1, 0.02, mat(kick), 0, FLOOR + 0.05, FRONT - 0.08, 0.002);
  plane(root, 8, 6, floor || own(new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.8 })), 0, FLOOR, 1.5, 0, -Math.PI / 2);
}
/* the back wall: a splashback band in one surface, the wall above in another, a ceiling */
function backWall(root, splash, wall, { splashH = 0.62, height = 2.6, width = 6 } = {}) {
  plane(root, width, splashH, splash, 0, splashH / 2, BACK);
  plane(root, width, height - splashH, wall, 0, splashH + (height - splashH) / 2, BACK);
  // side returns, so a wide frame sees a corner and not the void
  plane(root, 3, height - FLOOR, wall, -2.1, (height + FLOOR) / 2, BACK + 1.5, Math.PI / 2);
  plane(root, 3, height - FLOOR, wall, 2.1, (height + FLOOR) / 2, BACK + 1.5, -Math.PI / 2);
  plane(root, width, 3.5, own(new THREE.MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.9 })), 0, height, BACK + 1.6, 0, Math.PI / 2);
}
/* An extractor canopy over the hobs with a lit strip under its front lip. Returns the strip's
   light, a long soft source on the counter below. */
function hood(root, x, w, { y = 0.78, depth = 0.5, color = 0xfff2e0, power = 2.2 } = {}) {
  const g = new THREE.Group(); g.position.set(x, y, BACK); root.add(g);
  const st = mat('steel');
  // a sloped canopy: a box front, a tapered top running back to the wall, a chimney
  box(g, w, 0.12, depth, st, 0, 0.06, depth / 2, 0.006);
  const top = box(g, w * 0.92, 0.02, depth * 0.95, st, 0, 0.2, depth * 0.42, 0.004); top.rotation.x = -0.32;
  box(g, w * 0.34, 1.6, 0.3, st, 0, 1.0, 0.15, 0.004);
  // the baffle filters underneath
  for (let i = 0; i < 4; i++) box(g, w * 0.22, 0.004, depth * 0.62, mat('steelDark'), -w * 0.36 + i * w * 0.24, 0.001, depth * 0.42, 0.001);
  // the strip under the front lip
  box(g, w * 0.94, 0.006, 0.02, glow(color, 3.2), 0, -0.002, depth - 0.04, 0);
  const L = new THREE.SpotLight(color, power, 2.0, 1.2, 0.95, 1.6);
  L.position.set(x, y - 0.01, BACK + depth - 0.04);
  L.target.position.set(x, 0, BACK + depth * 0.6);
  root.add(L, L.target);
  return L;
}
/* a wall shelf with brackets */
function shelf(root, x, y, w, m, { d = 0.2, z = BACK } = {}) {
  box(root, w, 0.025, d, m, x, y, z + d / 2, 0.004);
  for (const s of [-1, 1]) box(root, 0.02, 0.12, 0.02, mat('blackSteel'), x + s * (w / 2 - 0.08), y - 0.07, z + 0.02, 0.002);
}
/* a pendant lamp: shade, glowing bulb, its own point light */
function pendantLamp(root, x, y, z, { color = 0xffd2a0, r = 0.09, power = 1.6, shade = 'blackSteel', dist = 2.2 } = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z); root.add(g);
  const pts = [[0.006, 0.12], [r * 0.3, 0.1], [r * 0.82, 0.03], [r, 0.0], [r * 0.98, -0.006], [r * 0.8, 0.026], [r * 0.3, 0.09], [0.006, 0.11]].map(([a, b]) => new THREE.Vector2(a, b));
  const s = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), mat(shade)); s.material.side = THREE.DoubleSide; g.add(s);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(r * 0.3, 16, 10), glow(color, 6)); bulb.position.y = 0.02; g.add(bulb);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 2, 6), mat('rubber')); cord.position.y = 1.1; g.add(cord);
  const L = new THREE.PointLight(color, power, dist, 1.8); L.position.set(x, y - 0.02, z); root.add(L);
  return L;
}
/* a string of dried chillies hanging from a nail */
function chilliString(root, x, y, z, n = 14) {
  const g = new THREE.Group(); g.position.set(x, y, z); root.add(g);
  const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, n * 0.028, 5), mat('twine')); tw.position.y = -n * 0.014; g.add(tw);
  const geo = new THREE.CapsuleGeometry(0.008, 0.055, 4, 8);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const c = new THREE.Mesh(geo, mat('chilliDry'));
      const a = (k / 3) * Math.PI * 2 + i * 0.7;
      c.position.set(Math.cos(a) * 0.014, -i * 0.028 - 0.02, Math.sin(a) * 0.014 + 0.01);
      c.rotation.set(Math.sin(a) * 0.6, a, 0.25 + Math.cos(a) * 0.6);
      c.scale.set(1, 1, 0.75);
      c.castShadow = true;
      g.add(c);
    }
  }
}
/* a braid of garlic heads */
function garlicBraid(root, x, y, z, n = 6) {
  const geo = new THREE.SphereGeometry(0.024, 14, 10);
  for (let i = 0; i < n; i++) {
    const b = new THREE.Mesh(geo, mat('garlicSkin'));
    b.position.set(x + (i % 2 ? 0.018 : -0.018), y - i * 0.04, z + 0.03); b.scale.set(1, 0.85, 1); b.castShadow = true;
    root.add(b);
  }
}
/* stacked porcelain: Jingdezhen blue-and-white plates on a shelf, Longquan celadon bowls upside down */
function plateStack(root, x, y, z, n, r = 0.11) {
  const pts = [[0, 0.002], [r * 0.5, 0.003], [r * 0.75, 0.008], [r * 0.95, 0.016], [r, 0.02], [r * 0.97, 0.022], [r * 0.7, 0.012], [0, 0.01]].map(([a, b]) => new THREE.Vector2(a, b));
  const geo = new THREE.LatheGeometry(pts, 40);
  const pos = geo.attributes.position, uv = geo.attributes.uv, invR = 1 / Math.max(1e-4, r);
  for (let i = 0; i < pos.count; i++) uv.setXY(i, 0.5 + 0.495 * pos.getX(i) * invR, 0.5 + 0.495 * pos.getZ(i) * invR);
  uv.needsUpdate = true;
  geo.userData.shared = true;
  for (let i = 0; i < n; i++) { const p = new THREE.Mesh(geo, mat('porcelain')); p.position.set(x, y + i * 0.014, z); p.castShadow = true; p.receiveShadow = true; root.add(p); }
}
function bowlStack(root, x, y, z, n, r = 0.07, useQinghua = false) {
  const pts = [[0, 0.0], [r * 0.4, 0.002], [r * 0.8, 0.02], [r, 0.055], [r * 0.96, 0.058], [r * 0.76, 0.024], [r * 0.38, 0.006], [0, 0.005]].map(([a, b]) => new THREE.Vector2(a, b));
  const geo = new THREE.LatheGeometry(pts, 36);
  geo.userData.shared = true;
  for (let i = 0; i < n; i++) {
    const bowlMat = (useQinghua || (i % 2 === 1)) ? mat('qinghuaFloral') : mat('celadon');
    const p = new THREE.Mesh(geo, bowlMat);
    p.rotation.x = Math.PI;
    p.position.set(x, y + 0.058 + i * 0.022, z);
    p.castShadow = true;
    root.add(p);
  }
}

export function damascusBladeMaterial() { return mat('damascusBlade'); }
export function braisedBrothMaterial() { return mat('braisedBroth'); }
export function qinghuaPorcelainMaterial() { return mat('qinghuaFloral'); }

/* 3D forged Damascus Chinese chef cleaver (中式桑刀) + Yanagiba sashimi slicing knife (柳刃片鱼刀) */
function makeCleaverMesh() {
  const g = new THREE.Group();
  // Rectangular slightly rockered cleaver blade (20.5 cm x 9.0 cm x 3.2 mm), planar UV so spine=kurouchi & edge=Damascus bevel
  const sh = new THREE.Shape();
  sh.moveTo(0, 0.004);
  sh.quadraticCurveTo(0.10, -0.003, 0.202, 0.005);
  sh.lineTo(0.208, 0.088);
  sh.lineTo(0.0, 0.090);
  sh.closePath();
  const bGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.0024, bevelEnabled: true, bevelThickness: 0.0007, bevelSize: 0.0008, bevelSegments: 2 });
  bGeo.translate(0, -0.045, -0.0012);
  const bp = bGeo.attributes.position, buv = bGeo.attributes.uv;
  for (let i = 0; i < bp.count; i++) {
    const ux = clamp(bp.getX(i) / 0.21, 0, 1);
    const vy = clamp((bp.getY(i) + 0.048) / 0.096, 0, 1);
    // In blade_damascus_forged_steel: top (v=1) is dark kurouchi hammered spine, bottom (v=0) is wavy Damascus razor bevel
    buv.setXY(i, ux, vy);
  }
  buv.needsUpdate = true;
  bGeo.computeVertexNormals();
  bGeo.userData.shared = true;
  const blade = new THREE.Mesh(bGeo, mat('damascusBlade'));
  blade.castShadow = true; blade.receiveShadow = true;
  // Hanging hole near front spine corner + brass bolster + contoured rosewood handle
  const bolster = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.013, 0.022, 16), mat('brass'));
  bolster.rotation.z = Math.PI / 2; bolster.position.set(-0.011, 0.022, 0);
  const hdl = new THREE.Mesh(new THREE.CylinderGeometry(0.0132, 0.0152, 0.118, 16), mat('knifeWood'));
  hdl.scale.set(1, 1, 0.76); hdl.rotation.z = Math.PI / 2; hdl.position.set(-0.078, 0.022, 0);
  hdl.castShadow = true;
  g.add(blade, bolster, hdl);
  for (const rx of [-0.048, -0.078, -0.108]) {
    const riv = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.024, 10), mat('brass'));
    riv.rotation.x = Math.PI / 2; riv.position.set(rx, 0.022, 0);
    g.add(riv);
  }
  return g;
}

function makeYanagibaMesh() {
  const g = new THREE.Group();
  // Long slender willow-leaf sashimi blade (27.5 cm x 3.2 cm) tapering to a razor kissaki point
  const sh = new THREE.Shape();
  sh.moveTo(0, 0.0);
  sh.quadraticCurveTo(0.16, -0.001, 0.272, 0.018);
  sh.lineTo(0.245, 0.029);
  sh.lineTo(0, 0.031);
  sh.closePath();
  const bGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.0020, bevelEnabled: true, bevelThickness: 0.0006, bevelSize: 0.0006, bevelSegments: 2 });
  bGeo.translate(0, -0.015, -0.0010);
  const bp = bGeo.attributes.position, buv = bGeo.attributes.uv;
  for (let i = 0; i < bp.count; i++) {
    buv.setXY(i, clamp(bp.getX(i) / 0.275, 0, 1), clamp((bp.getY(i) + 0.016) / 0.033, 0, 1));
  }
  buv.needsUpdate = true;
  bGeo.computeVertexNormals();
  bGeo.userData.shared = true;
  const blade = new THREE.Mesh(bGeo, mat('damascusBlade'));
  blade.castShadow = true; blade.receiveShadow = true;
  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0102, 0.0110, 0.028, 8), mat('blackSteel'));
  ferrule.scale.set(1, 1, 0.78); ferrule.rotation.z = Math.PI / 2; ferrule.position.set(-0.014, 0.002, 0);
  const waHdl = new THREE.Mesh(new THREE.CylinderGeometry(0.0110, 0.0122, 0.112, 8), mat('hinokiCounter'));
  waHdl.scale.set(1, 1, 0.78); waHdl.rotation.z = Math.PI / 2; waHdl.position.set(-0.084, 0.002, 0);
  waHdl.castShadow = true;
  g.add(blade, ferrule, waHdl);
  return g;
}

function wallDamascusKnifeRack(root, x, y, z = BACK + 0.022) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.userData.noClip = true;
  // Magnetic rosewood & inlaid brass bar mounted on splashback
  box(g, 0.44, 0.038, 0.020, mat('lacquer'), 0, 0, 0, 0.003);
  box(g, 0.42, 0.005, 0.022, mat('brass'), 0, 0.006, 0.001, 0.001);
  box(g, 0.42, 0.005, 0.022, mat('brass'), 0, -0.006, 0.001, 0.001);
  // Hanging vertical forged Damascus Chinese cleaver & Yanagiba sashimi knife
  const cleaver = makeCleaverMesh();
  cleaver.rotation.z = -Math.PI / 2;
  cleaver.position.set(-0.095, 0.06, 0.015);
  const yana = makeYanagibaMesh();
  yana.rotation.z = -Math.PI / 2;
  yana.position.set(0.085, 0.08, 0.015);
  g.add(cleaver, yana);
  g.traverse((o) => { o.userData.noClip = true; });
  root.add(g);
  return g;
}

/* Simmering braised amber broth pot (`broth_braised_amber_gloss_slimshi.jpg`) + Jingdezhen Qinghua deep fish bowl */
function rearBraisedPotAndQinghua(root, x, z = BACK + 0.19, { ironWok = false, withBowl = true } = {}) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.userData.noClip = true;

  const R = ironWok ? 0.135 : 0.115;
  const H = ironWok ? 0.072 : 0.086;
  if (ironWok) {
    const ember = new THREE.Mesh(new THREE.CircleGeometry(R * 0.72, 28), mat('charcoalEmber'));
    ember.rotation.x = -Math.PI / 2;
    ember.position.y = 0.003;
    ember.receiveShadow = true;
    g.add(ember);
  }
  // Trivet ring on the rear counter
  const triv = new THREE.Mesh(new THREE.TorusGeometry(R * 0.68, 0.006, 8, 24), mat('blackSteel'));
  triv.rotation.x = Math.PI / 2; triv.position.y = 0.006;
  g.add(triv);

  // Pot body (glazed clay casserole or seasoned cast-iron braising pot)
  const potPts = [
    [0, 0.008], [R * 0.68, 0.010], [R * 0.94, H * 0.42], [R, H * 0.88],
    [R * 1.06, H], [R * 0.96, H + 0.006], [R * 0.88, H * 0.84], [R * 0.62, 0.018], [0, 0.016]
  ].map(([a, b]) => new THREE.Vector2(a, b));
  const potGeo = new THREE.LatheGeometry(potPts, 40);
  potGeo.userData.shared = true;
  const pot = new THREE.Mesh(potGeo, ironWok ? mat('castWok') : mat('casseroleGlaze'));
  pot.castShadow = true; pot.receiveShadow = true;
  g.add(pot);
  for (const sd of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.TorusGeometry(0.020, 0.0045, 8, 16, Math.PI), ironWok ? mat('blackSteel') : mat('casseroleGlaze'));
    ear.rotation.set(0.35, sd * Math.PI / 2, 0);
    ear.position.set(sd * (R * 0.98), H * 0.78, 0);
    g.add(ear);
  }

  // Glossy simmering caramelized soy-amber braised broth surface (`broth_braised_amber_gloss_slimshi.jpg`)
  const brothR = R * 0.89;
  const brothGeo = new THREE.CircleGeometry(brothR, 36);
  brothGeo.rotateX(-Math.PI / 2);
  const bPos = brothGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const dx = bPos.getX(i), dz = bPos.getZ(i);
    const rr = Math.hypot(dx, dz) / brothR;
    bPos.setY(i, (1 - rr * rr) * 0.0025);
  }
  brothGeo.computeVertexNormals();
  const broth = new THREE.Mesh(brothGeo, mat('braisedBroth'));
  broth.position.y = H * 0.76;
  broth.receiveShadow = true;
  g.add(broth);

  // Companion Jingdezhen Qinghua floral deep fish bowl/tureen (`cook_blue_white_floral_border_slimshi.jpg`)
  if (withBowl) {
    const br = 0.105, bh = 0.048;
    const qPts = [
      [0, 0.002], [br * 0.46, 0.003], [br * 0.52, 0.010], [br * 0.82, bh * 0.62],
      [br, bh], [br * 1.04, bh + 0.003], [br * 0.96, bh + 0.004], [br * 0.76, bh * 0.58], [br * 0.44, 0.012], [0, 0.010]
    ].map(([a, b]) => new THREE.Vector2(a, b));
    const qGeo = new THREE.LatheGeometry(qPts, 40);
    const qp = qGeo.attributes.position, quv = qGeo.attributes.uv;
    for (let i = 0; i < qp.count; i++) {
      const th = (Math.atan2(qp.getZ(i), qp.getX(i)) / (Math.PI * 2)) + 0.5;
      const radU = clamp(Math.hypot(qp.getX(i), qp.getZ(i)) / (br * 1.05), 0, 1);
      quv.setXY(i, th * 2, radU);
    }
    quv.needsUpdate = true;
    qGeo.userData.shared = true;
    const qBowl = new THREE.Mesh(qGeo, mat('qinghuaFloral'));
    qBowl.position.set(ironWok ? -0.27 : 0.25, 0, 0.02);
    qBowl.castShadow = true; qBowl.receiveShadow = true;
    g.add(qBowl);
  }

  g.traverse((o) => { o.userData.noClip = true; });
  root.add(g);
  return g;
}

function prepBlockAndSteamer(root, x, z = FRONT - 0.32, ry = -0.18) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  g.userData.noClip = true;

  const block = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.125, 0.10, 28), mat('butcherBlockWet'));
  block.position.set(-0.08, 0.05, 0.01);
  block.castShadow = true;
  block.receiveShadow = true;
  g.add(block);

  const blockRim = new THREE.Mesh(new THREE.TorusGeometry(0.117, 0.004, 8, 28), mat('blackSteel'));
  blockRim.rotation.x = Math.PI / 2;
  blockRim.position.set(-0.08, 0.101, 0.01);
  g.add(blockRim);

  const steamerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.018, 30), mat('steamerBamboo'));
  steamerBase.position.set(0.10, 0.010, -0.01);
  steamerBase.castShadow = true;
  steamerBase.receiveShadow = true;
  g.add(steamerBase);
  for (const y of [0.034, 0.062]) {
    const tier = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.092, 0.026, 30, 1, true), mat('steamerBamboo'));
    tier.position.set(0.10, y, -0.01);
    tier.castShadow = true;
    g.add(tier);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.004, 8, 28), mat('steamerBamboo'));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0.10, y + 0.013, -0.01);
    g.add(rim);
  }
  const lid = new THREE.Mesh(new THREE.SphereGeometry(0.087, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), mat('steamerBamboo'));
  lid.scale.y = 0.48;
  lid.position.set(0.10, 0.077, -0.01);
  lid.castShadow = true;
  g.add(lid);
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.022, 12), mat('steamerBamboo'));
  knob.position.set(0.10, lid.position.y + 0.087 * lid.scale.y + 0.010, -0.01);
  g.add(knob);

  g.traverse((o) => { o.userData.noClip = true; });
  root.add(g);
  return g;
}

/* sashimi bamboo makisu mat, cleaved slate platter & Yanagiba sashimi knife resting at the rear of the pass */
function passSlateAndBamboo(root, x, z, ry = 0.08) {
  const g = new THREE.Group();
  g.position.set(x, 0, z); g.rotation.y = ry; g.userData.noClip = true;
  const bm = box(g, 0.28, 0.0022, 0.20, mat('bambooMat'), 0, 0.0011, 0, 0.001);
  const sl = box(g, 0.24, 0.010, 0.16, mat('slateBoard'), 0.006, 0.0072, -0.004, 0.0025);
  const yana = makeYanagibaMesh();
  yana.rotation.set(-Math.PI / 2, 0, -0.06);
  yana.position.set(-0.08, 0.0145, 0.068);
  g.add(yana);
  g.traverse((o) => { o.userData.noClip = true; });
  bm.userData.noClip = true; sl.userData.noClip = true;
  root.add(g);
}
/* condiment bottles: soy, vinegar, oil, a jar of chilli */
function bottles(root, x, z, kinds) {
  kinds.forEach((k, i) => {
    const col = { soy: 0x1a0c06, vinegar: 0x2a1408, oil: 0xb88a2a, wine: 0x5a2a10 }[k] || 0x333333;
    const g = new THREE.Group(); g.position.set(x + i * 0.075, 0, z + (i % 2) * 0.03); root.add(g);
    const pts = [[0, 0], [0.028, 0], [0.03, 0.006], [0.03, 0.15], [0.022, 0.18], [0.012, 0.2], [0.012, 0.24], [0, 0.24]].map(([a, b]) => new THREE.Vector2(a, b));
    const glass = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, transmission: k === 'oil' ? 0.5 : 0.15, thickness: 0.02, ior: 1.5 });
    const b = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), glass); b.castShadow = true; g.add(b);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.0135, 0.02, 14), new THREE.MeshStandardMaterial({ color: k === 'oil' ? 0x1a5a2a : 0xb02018, roughness: 0.5 })); cap.position.y = 0.245; g.add(cap);
    const lbl = new THREE.Mesh(new THREE.CylinderGeometry(0.0305, 0.0305, 0.06, 24, 1, true), new THREE.MeshStandardMaterial({ color: k === 'soy' ? 0xd8c070 : k === 'vinegar' ? 0xe8e0d0 : 0xc83020, roughness: 0.7 })); lbl.position.y = 0.08; g.add(lbl);
  });
}

/* ------------------------------------------------------------------ the four rooms (and the pick) */

/* 凤凰四季: dark polished stone, rosewood panelling, a brass rail, a lacquered screen behind,
   porcelain on the shelf, two warm pendants and the hood over the wok line */
function roomSiji(root, top) {
  counterRun(root, top, { front: scanned('rosewood_veneer1', 4, 1, { rough: 0.6, clearcoat: 0.4 }) });
  backWall(root, scanned('long_white_tiles', 6, 0.9, { rough: 0.5, clearcoat: 0.5, ccr: 0.15 }), scanned('rosewood_veneer1', 5, 2.4, { rough: 0.55, clearcoat: 0.35, ccr: 0.25 }));
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 5.6, 10), mat('brass')); rail.rotation.z = Math.PI / 2; rail.position.set(0, 0.64, BACK + 0.012); root.add(rail);
  shelf(root, 0.0, 1.02, 2.4, scanned('rosewood_veneer1', 2, 0.2, { rough: 0.5, clearcoat: 0.5 }));
  plateStack(root, 0.62, 1.035, BACK + 0.11, 6); plateStack(root, 0.92, 1.035, BACK + 0.11, 4, 0.09);
  bowlStack(root, -0.2, 1.035, BACK + 0.1, 4); bowlStack(root, -0.04, 1.035, BACK + 0.1, 3);
  prop(root, 'antique_ceramic_vase_01', -0.72, 1.035, BACK + 0.11, { fit: 0.26, ry: 0.4 });
  prop(root, 'tea_set_01', 0.28, 1.035, BACK + 0.1, { fit: 0.15, ry: -0.3 });
  prop(root, 'chinese_screen_panels', -1.62, FLOOR, BACK + 0.35, { fit: 2.1, ry: 0.5 });
  bottles(root, 0.88, BACK + 0.08, ['soy', 'vinegar', 'oil', 'wine']);
  wallDamascusKnifeRack(root, 0.42, 0.46);
  rearBraisedPotAndQinghua(root, -0.82, BACK + 0.19, { ironWok: false, withBowl: true });
  const lights = [hood(root, -0.55, 1.1, { color: 0xffe2c0, power: 1.6 })];
  lights.push(pendantLamp(root, 0.4, 1.18, 0.05, { color: 0xffc890, power: 1.4 }), pendantLamp(root, -1.0, 1.2, 0.12, { color: 0xffc890, power: 0.9 }));
  return lights;
}
/* 嘉华小吃: a street stall's back corner: grimy tiles, brick above, a roller shutter next door,
   a gas bottle, crates, bare bulbs in cages, the alley's own light */
function roomJiahua(root, top) {
  counterRun(root, top, { front: mat('steelDark'), floor: scanned('granite_tile_04', 6, 4.5, { rough: 0.85, color: 0x8a8580 }) });
  backWall(root, scanned('dirty_tiles', 5, 0.62, { rough: 0.55, clearcoat: 0.25 }), scanned('red_bricks_04', 3.5, 1.4, { rough: 0.95 }), { splashH: 0.62 });
  prop(root, 'rollershutter_door', 1.55, 0.0, BACK + 0.02, { fit: 2.0 });
  prop(root, 'small_lpg_tank', 1.58, FLOOR, -0.3, { fit: 0.58, ry: 0.8 });
  prop(root, 'plastic_crate_01', -1.5, FLOOR, BACK + 0.25, { fit: 0.3, ry: 0.1 });
  prop(root, 'plastic_crate_01', -1.48, FLOOR + 0.3, BACK + 0.25, { fit: 0.3, ry: -0.08 });
  prop(root, 'metal_stool_01', 1.9, FLOOR, 0.9, { fit: 0.62 });
  prop(root, 'plastic_monobloc_chair_01', -1.9, FLOOR, 1.3, { fit: 0.8, ry: 2.4 });
  // a pipe along the wall and a socket strip: the street stall is wired by hand
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 5, 8), mat('steelDark')); pipe.rotation.z = Math.PI / 2; pipe.position.set(0, 1.45, BACK + 0.03); root.add(pipe);
  bottles(root, -0.95, BACK + 0.08, ['soy', 'oil', 'vinegar']);
  wallDamascusKnifeRack(root, -0.42, 0.44);
  rearBraisedPotAndQinghua(root, 0.88, BACK + 0.19, { ironWok: true, withBowl: true });
  const lights = [];
  for (const [x, y] of [[-0.35, 1.05], [0.55, 1.1]]) {
    prop(root, 'caged_hanging_light', x, y, 0.0, { fit: 0.22 });
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 10), glow(0xffb060, 7)); b.position.set(x, y + 0.05, 0.0); root.add(b);
    const L = new THREE.PointLight(0xffa850, 1.5, 2.4, 1.8); L.position.set(x, y + 0.04, 0.0); root.add(L); lights.push(L);
  }
  lights.push(hood(root, 0.14, 0.9, { color: 0xfff0dc, power: 1.0, y: 0.85 }));
  return lights;
}
/* 老兵牛蹄: an old braise house: smoke-darkened plaster, a worn oak counter, jars of the old
   liquor, baskets, chilli and garlic hung on nails, a lantern */
function roomNiuti(root, top) {
  counterRun(root, top, { front: scanned('wood_table_worn', 3, 0.8, { rough: 0.8, color: 0x8a6a50 }), kick: 'rubber', floor: scanned('granite_tile_04', 6, 4.5, { rough: 0.9, color: 0x6a5a4a }) });
  const wall = scanned('worn_plaster_wall', 3, 1.4, { rough: 0.95, color: 0xb8a690 });
  backWall(root, scanned('red_bricks_04', 4, 0.5, { rough: 0.95, color: 0xa08070 }), wall, { splashH: 0.5 });
  shelf(root, 0.2, 0.98, 2.2, scanned('wood_table_worn', 2, 0.2, { rough: 0.8 }), { d: 0.24 });
  prop(root, 'ceramic_pot', -0.55, 0.995, BACK + 0.13, { fit: 0.22, ry: 0.3 });
  prop(root, 'ceramic_pot', -0.25, 0.995, BACK + 0.13, { fit: 0.18, ry: 2.0 });
  prop(root, 'wicker_basket_01', 0.62, 0.995, BACK + 0.13, { fit: 0.18, ry: -0.2 });
  prop(root, 'wooden_spoon', 1.0, 1.2, BACK + 0.03, { fit: 0.3, rx: Math.PI / 2 });
  prop(root, 'wicker_basket_01', -1.45, 0, BACK + 0.3, { fit: 0.3, ry: 0.6 });
  prop(root, 'wooden_stool_01', 1.8, FLOOR, 0.9, { fit: 0.5, ry: 0.4 });
  prop(root, 'wooden_lantern_01', -1.1, 0, BACK + 0.22, { fit: 0.3, ry: 0.3 });
  chilliString(root, 0.95, 0.88, BACK + 0.04); chilliString(root, 1.12, 0.84, BACK + 0.04, 11);
  garlicBraid(root, -0.95, 0.86, BACK + 0.02);
  bottles(root, 0.3, BACK + 0.08, ['soy', 'wine', 'vinegar']);
  wallDamascusKnifeRack(root, -0.22, 0.42);
  rearBraisedPotAndQinghua(root, -0.74, BACK + 0.19, { ironWok: false, withBowl: true });
  const lights = [pendantLamp(root, 0.2, 1.15, 0.0, { color: 0xffa860, power: 1.6, r: 0.11 })];
  // the lantern's flame
  const fl = new THREE.PointLight(0xff9040, 0.35, 1.0, 2); fl.position.set(-1.1, 0.16, BACK + 0.22); root.add(fl); lights.push(fl);
  return lights;
}
/* 淘米捞: a five-star open pass: long white tiles, brushed steel everywhere, a marble slab for
   plating, steel shelves of white plates, a strip light and clean white pendants */
function roomTaomilao(root, top) {
  counterRun(root, top, { front: mat('steel'), floor: scanned('terrazzo_tiles', 5, 4, { rough: 0.5 }) });
  backWall(root, scanned('long_white_tiles', 6, 0.9, { rough: 0.35, clearcoat: 0.6, ccr: 0.1 }), scanned('long_white_tiles', 6, 2.6, { rough: 0.4, clearcoat: 0.4, ccr: 0.12 }));
  prop(root, 'steel_frame_shelves_01', 1.35, 0, BACK + 0.2, { fit: 1.4 });
  plateStack(root, 1.35, 0.52, BACK + 0.2, 8, 0.12);
  shelf(root, -0.2, 1.0, 2.6, mat('steel'), { d: 0.26 });
  plateStack(root, -0.6, 1.013, BACK + 0.13, 7); plateStack(root, -0.3, 1.013, BACK + 0.13, 5, 0.1);
  bowlStack(root, 0.2, 1.013, BACK + 0.12, 4, 0.06, true);
  prop(root, 'lemon', -1.05, 0, BACK + 0.2, { fit: 0.07 }); prop(root, 'lemon', -1.0, 0, BACK + 0.26, { fit: 0.065, ry: 2 });
  prop(root, 'food_lime_01', -0.95, 0, BACK + 0.18, { fit: 0.055 });
  passSlateAndBamboo(root, -0.74, BACK + 0.18, 0.12);
  wallDamascusKnifeRack(root, -0.45, 0.46);
  rearBraisedPotAndQinghua(root, 0.78, BACK + 0.19, { ironWok: false, withBowl: true });
  const lights = [hood(root, 0.16, 1.2, { color: 0xffffff, power: 1.4, y: 0.9 })];
  lights.push(pendantLamp(root, 0.25, 1.25, 0.25, { color: 0xfff6ea, power: 1.0, shade: 'lampPorcelain', r: 0.12 }));
  return lights;
}
function roomPrep(root, top) {
  counterRun(root, top, { front: mat('hinokiFront') });
  backWall(root, scanned('long_white_tiles', 6, 0.9, { rough: 0.45, clearcoat: 0.4 }), scanned('worn_plaster_wall', 3, 1.4, { rough: 0.95, color: 0xd0c4b0 }));
  shelf(root, 0.0, 1.0, 2.2, mat('hinokiShelf'));
  plateStack(root, 0.4, 1.013, BACK + 0.11, 5); bowlStack(root, -0.3, 1.013, BACK + 0.1, 3, 0.07, true);
  prop(root, 'ceramic_pot', -0.75, 1.013, BACK + 0.12, { fit: 0.18 });
  bottles(root, 0.75, BACK + 0.08, ['soy', 'vinegar', 'oil']);
  passSlateAndBamboo(root, -0.78, BACK + 0.18, 0.16);
  prepBlockAndSteamer(root, 0.18, FRONT - 0.30, -0.14);
  wallDamascusKnifeRack(root, 0.26, 0.46);
  rearBraisedPotAndQinghua(root, 1.04, BACK + 0.19, { ironWok: false, withBowl: false });
  return [pendantLamp(root, 0.0, 1.18, 0.0, { color: 0xffd2a0, power: 1.3 })];
}

const ROOMS = { siji: roomSiji, jiahua: roomJiahua, niuti: roomNiuti, taomilao: roomTaomilao, prep: roomPrep };

/* the counter surface for each room: what the kitchen's gear sits on */
function counterTop(style, mkStone) {
  switch (style) {
    case 'siji': return mkStone ? mkStone() : mat('hinokiCounter');
    case 'jiahua': return mat('steelWorn');
    case 'niuti': return mat('hinokiWarm');
    case 'taomilao': return mat('steel');
    default: return mat('hinokiCounter');
  }
}

/* How each room is lit. key: the soft overhead source with the shadow (colour, intensity,
   position); fill: a broad soft fill from the lens side; rim: from behind; hemi: sky and floor
   bounce; env: how strongly the probe lights and reflects; exposure: per-room film speed. */
export const ROOM_LOOK = {
  prep:     { keyAngle: 0.46, key: [0xffeedd, 3.0, [-0.45, 1.55, 0.85]], fill: [0xffe6cc, 0.3], rim: [0xbcd2ff, 0.6], hemi: [0xffe8cc, 0x2a2018, 0.12], env: 0.35, exposure: 0.85, steam: 0xece6dc, warm: 0.05 },
  siji:     { keyAngle: 0.48, key: [0xffe6c8, 3.0, [-0.4, 1.55, 0.8]], fill: [0xffd8b4, 0.25], rim: [0xa8c4ff, 0.8], hemi: [0xffe0c0, 0x1a120c, 0.1], env: 0.35, exposure: 0.85, steam: 0xeee8de, warm: 0.07 },
  jiahua:   { keyAngle: 0.48, key: [0xffc890, 3.2, [0.05, 1.55, 0.6]], fill: [0x9aaccc, 0.3], rim: [0x7ab4ff, 0.9], hemi: [0xffc490, 0x0c0e14, 0.1], env: 0.4, exposure: 0.85, steam: 0xdedad2, warm: 0.04 },
  niuti:    { keyAngle: 0.48, key: [0xffd2a0, 3.4, [-0.4, 1.5, 0.85]], fill: [0x8a96b4, 0.3], rim: [0xffb070, 0.9], hemi: [0xffd0b0, 0x140c06, 0.14], env: 0.45, exposure: 1.0, steam: 0xe6dccc, warm: 0.07 },
  taomilao: { keyAngle: 0.48, key: [0xffffff, 3.2, [-0.35, 1.6, 0.7]], fill: [0xeef4ff, 0.45], rim: [0xe0eaff, 0.9], hemi: [0xffffff, 0x8a8c90, 0.15], env: 0.35, exposure: 0.85, steam: 0xf4f4f2, warm: 0.0 }
};

/* Build the room for a kitchen. mkStone() makes the polished stone (the cook module owns that
   painted material). Returns the group, the counter material and the practical lights. */
export function buildRoom(style, mkStone) {
  const root = new THREE.Group();
  root.name = `room-${style}`;
  const top = counterTop(style, mkStone);
  const lights = (ROOMS[style] || roomPrep)(root, top);
  root.traverse((o) => { if (o.isMesh && o.material && o.material.userData && o.material.userData.shared !== true) o.material.userData.shared = false; });
  root.userData.lights = lights;
  root.userData.dispose = () => { root.traverse((o) => { o.userData.gone = true; }); };
  return { group: root, top, lights };
}

/* stats for the frame-time report: meshes, triangles, lights in a tree */
export function treeStats(root) {
  let meshes = 0, tris = 0, lights = 0;
  root.traverse((o) => {
    if (o.isLight) lights++;
    if (!o.isMesh || !o.visible) return;
    meshes++;
    const g = o.geometry, n = g.index ? g.index.count : g.attributes.position.count;
    tris += (n / 3) * (o.isInstancedMesh ? o.count : 1);
  });
  return { meshes, tris: Math.round(tris), lights };
}
