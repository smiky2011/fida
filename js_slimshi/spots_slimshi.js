/* Fishing spots. Each builder returns the same shape so the game never needs to know
   which spot it is in:
   { root, water, heightFn, angler, look, cast, fishZone, defaults, modes, update, dispose } */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  SHARED, fbm, bladeClump, terrainMaterial, buildTerrain, foliageMaterial, cardGeometry, scatterInstances,
  samplePoints, willowTemplate, broadleafTemplate, pineTemplate, forest, rockGeometry, rockMaterial, forestMask,
  lilyPads, lotusFlower, bindRiverbedMap
} from './nature_slimshi.js';
import { terrainFn, gradedTerrain, groundMaterial, farRidges, mixedForest, islandMesh, rockMass, cliffMaterial, bakeImpostor, impostorForest } from './terrain_slimshi.js';
import { scanRocks, scanProp, wetRock } from './scan_slimshi.js';
import { createPond, createOcean, bakeBed } from './water_slimshi.js';
import { createVistaHorizon } from './sky_slimshi.js';
import { populateSpotStructures } from './structure_slimshi.js';
import { applyCustomMap, applyOptionalCustomStem, customCutoutAlphaTex, customNormalTex } from './customtex_slimshi.js';
import { tex, clamp, smooth, seeded, lerp, damp, makeFog, bus, FOG_GLSL } from './core_slimshi.js';
import * as P from './props_slimshi.js';
import * as PL from './places_slimshi.js';
import { sportBoat, boatRide, getSeaMotionMode, HULL } from './boat_slimshi.js';
import { buildFish } from './fish_slimshi.js';
import { finishSpot, setWorldQuality } from './optimize_slimshi.js';
import { SPECIES as SPECIES_REF } from './content_slimshi.js';
import { buildPet, disposePetInstance } from './critters_slimshi.js';
import { getActivePetId, isShorePetOn } from './profile_slimshi.js';

/* Find where the ground crosses the water line walking along +z at a given x. */
function findShore(h, x, z0 = -40, z1 = 40) {
  let prev = h(x, z0);
  for (let z = z0 + 0.25; z <= z1; z += 0.25) {
    const cur = h(x, z);
    if (prev < 0 && cur >= 0) return z;
    prev = cur;
  }
  return 0;
}

const CLAMP_DIRS8 = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [0.70710678, 0.70710678], [-0.70710678, 0.70710678],
  [0.70710678, -0.70710678], [-0.70710678, -0.70710678]
];

/* Universal 8-direction heightfield water boundary clamp:
   Whenever heightFn(p.x, p.z) > waterLevel - 0.08 (or within `margin` of dry shore),
   samples 8 directions across multi-scale radii along the deepest-water gradient to push `p`
   smoothly back into water of depth >= 0.18 m. */
export function clampInHeightfieldWater(spot, p, margin = 0.25, opts = {}) {
  const h = spot && spot.heightFn;
  if (!h || !p) return p;
  const m = clamp(Number.isFinite(margin) ? margin : 0.25, 0.06, 2.2);
  const wyAt = (x, z) => (opts.waterY != null ? opts.waterY : (spot.water && spot.water.heightAt ? spot.water.heightAt(x, z, 0) : 0));
  const minDepth = opts.minDepth != null ? opts.minDepth : Math.max(0.18, 0.12 + m * 0.24);
  const rimCheck = m * 0.85;

  const isDryOrBank = (x, z) => {
    const wy = wyAt(x, z);
    if (h(x, z) > wy - minDepth) return true;
    // Trigger immediately when heightFn > waterLevel - 0.08 anywhere on the margin ring
    for (let i = 0; i < CLAMP_DIRS8.length; i++) {
      const d = CLAMP_DIRS8[i];
      if (h(x + d[0] * rimCheck, z + d[1] * rimCheck) > wy - 0.08) return true;
    }
    return false;
  };

  if (!isDryOrBank(p.x, p.z)) return p;

  const radii = [Math.max(0.42, m), 1.35, 3.4, 7.5, 16.0];
  for (let iter = 0; iter < 16 && isDryOrBank(p.x, p.z); iter++) {
    const wy0 = wyAt(p.x, p.z);
    const curY = h(p.x, p.z);
    let bestDx = 0, bestDz = 0, bestScore = Infinity;
    for (let rIdx = 0; rIdx < radii.length; rIdx++) {
      const rad = radii[rIdx];
      let foundDeep = false;
      for (let i = 0; i < CLAMP_DIRS8.length; i++) {
        const dx = CLAMP_DIRS8[i][0], dz = CLAMP_DIRS8[i][1];
        const sx = p.x + dx * rad, sz = p.z + dz * rad;
        const sy = h(sx, sz) - wyAt(sx, sz);
        if (sy < bestScore) {
          bestScore = sy;
          bestDx = dx;
          bestDz = dz;
        }
        if (sy <= -minDepth - 0.06) foundDeep = true;
      }
      if (foundDeep && bestScore < curY - wy0 - 0.03) break;
    }
    if (bestDx === 0 && bestDz === 0) break;
    const over = curY - (wy0 - minDepth);
    const step = over > 1.2 ? 1.35 : over > 0.35 ? 0.62 : (0.24 + m * 0.32);
    p.x += bestDx * step;
    p.z += bestDz * step;
  }

  // Fallback pull toward guaranteed deep-water anchor if cast landed far up on dry land
  if (isDryOrBank(p.x, p.z) && opts.waterAnchor) {
    const ax = opts.waterAnchor[0], az = opts.waterAnchor[1];
    const startX = p.x, startZ = p.z;
    for (let k = 1; k <= 24; k++) {
      const u = k / 24;
      const tx = lerp(startX, ax, u), tz = lerp(startZ, az, u);
      if (!isDryOrBank(tx, tz)) {
        p.x = tx;
        p.z = tz;
        break;
      }
    }
  }
  return p;
}

function pushOutBoxXZ(p, cx, cz, halfX, halfZ, pushSignZ = -1) {
  const dx = p.x - cx, dz = p.z - cz;
  if (Math.abs(dx) >= halfX || Math.abs(dz) >= halfZ) return false;
  const penX = halfX - Math.abs(dx);
  const penZ = halfZ - Math.abs(dz);
  if (penZ <= penX * 1.25) {
    p.z = cz + (pushSignZ !== 0 ? Math.sign(pushSignZ) : (dz >= 0 ? 1 : -1)) * halfZ;
  } else {
    p.x = cx + (dx >= 0 ? 1 : -1) * halfX;
  }
  return true;
}

function pushOutCircleXZ(p, cx, cz, rad, fallbackDirX = 0, fallbackDirZ = -1) {
  const dx = p.x - cx, dz = p.z - cz;
  const d = Math.hypot(dx, dz);
  if (d >= rad) return false;
  if (d > 1e-4) {
    p.x = cx + (dx / d) * rad;
    p.z = cz + (dz / d) * rad;
  } else {
    const fl = Math.hypot(fallbackDirX, fallbackDirZ) || 1;
    p.x = cx + (fallbackDirX / fl) * rad;
    p.z = cz + (fallbackDirZ / fl) * rad;
  }
  return true;
}

function quality(ctx) { return ctx.quality || { grass: 0.7 }; }

/* ---------- Vol.6 3D Cutout Foliage & Barnacle-Timber Piling Helpers ---------- */

function cutoutFoliagePair(stem, opts = {}) {
  const map = customCutoutAlphaTex(stem, {
    size: 512,
    low: 8,
    high: 36,
    chromaWeight: 0.55,
    clampEdge: true
  });
  const pair = foliageMaterial(map, opts);
  if (pair && pair.mat) {
    pair.mat.side = THREE.DoubleSide;
    pair.mat.alphaTest = 0.30;
    pair.mat.needsUpdate = true;
  }
  if (pair && pair.depth) {
    pair.depth.side = THREE.DoubleSide;
    pair.depth.alphaTest = 0.30;
    pair.depth.needsUpdate = true;
  }
  return { map, pair };
}

/* Mount `foliage_lotus_pad_veined_slimshi` cutout onto 3D lily/lotus pad disc meshes with
   planar top-down UVs, decontaminated rim alphaTest: 0.32, DoubleSide, and natural daylight balance. */
function mountLotusPadCutout(padObj) {
  if (!padObj) return padObj;
  const lotusMap = customCutoutAlphaTex('foliage_lotus_pad_veined', {
    size: 512,
    low: 8,
    high: 34,
    chromaWeight: 0.60,
    clampEdge: true,
    fallbackKind: 'lotus'
  });
  padObj.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    let g = o.geometry;
    if (!g.userData || !g.userData._lotusUvReady) {
      g = g.clone();
      const pos = g.attributes.position;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      const span = Math.max(1e-4, maxX - minX, maxZ - minZ);
      const cx0 = (minX + maxX) * 0.5, cz0 = (minZ + maxZ) * 0.5;
      const uvArr = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        // Map pad disc inside the 8% margin of foliage_lotus_pad_veined so veined rim & notch align cleanly
        uvArr[i * 2] = clamp(0.5 + ((pos.getX(i) - cx0) / span) * 0.90, 0.01, 0.99);
        uvArr[i * 2 + 1] = clamp(0.5 + ((pos.getZ(i) - cz0) / span) * 0.90, 0.01, 0.99);
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      if (g.attributes.color) {
        const col = g.attributes.color;
        for (let i = 0; i < col.count; i++) col.setXYZ(i, 0.96, 0.98, 0.95);
        col.needsUpdate = true;
      }
      g.userData = { ...g.userData, _lotusUvReady: true };
      o.geometry = g;
    }
    const baseMat = o.material ? o.material.clone() : new THREE.MeshStandardMaterial();
    baseMat.map = lotusMap;
    baseMat.color.setHex(0xdce8d4);
    baseMat.roughness = 0.46;
    baseMat.metalness = 0.0;
    baseMat.alphaTest = 0.32;
    baseMat.side = THREE.DoubleSide;
    baseMat.needsUpdate = true;
    o.material = baseMat;
  });
  return padObj;
}

function scatterCutoutCards(stem, points, {
  width = 1.4,
  height = 1.8,
  sway = 0.24,
  translucency = 0.42,
  color = 0xdce8d0,
  tint = 0.24
} = {}) {
  if (!points || !points.length) return new THREE.Group();
  const { pair } = cutoutFoliagePair(stem, { sway, translucency, color });
  return scatterInstances(cardGeometry(width, height, 3), pair.mat, pair.depth, points, { castShadow: false, tint });
}

let SHORE_MUD_PATCH_MAT = null;
function shoreMudPatchMaterial() {
  if (SHORE_MUD_PATCH_MAT) return SHORE_MUD_PATCH_MAT;
  const m = new THREE.MeshStandardMaterial({ color: 0xb9a88c, roughness: 0.9 });
  applyOptionalCustomStem(m, 'map', 'terrain_wet_mud_pebble_shoreline', {
    repeat: [1.2, 1.2], srgb: true,
    onApply: (mt) => { mt.color.setHex(0xe0d1b5); }
  });
  applyOptionalCustomStem(m, 'bumpMap', 'terrain_wet_mud_pebble_shoreline', {
    repeat: [1.2, 1.2], srgb: false,
    onApply: (mt) => { mt.bumpScale = 0.016; }
  });
  SHORE_MUD_PATCH_MAT = m;
  return m;
}

function addShoreMudPatches(root, h, patches) {
  const mat = shoreMudPatchMaterial();
  for (const p of patches) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(p.w || 3.0, p.d || 1.6), mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = p.ry || 0;
    m.position.set(p.x, h(p.x, p.z) + 0.035, p.z);
    m.receiveShadow = true;
    root.add(m);
  }
}

/* Enrich a 3D `PL.bamboo` grove with layered `foliage_bamboo_leaves_cutout` branchlet cards
   (DoubleSide + alphaTest: 0.32 + natural wind sway) without altering its segmented bamboo culms. */
let sharedBambooCardGeo = null;
function upgradeBambooGroveCutout(bambooGroup, seed = 1) {
  if (!bambooGroup) return bambooGroup;
  const { map: bambooMap, pair: bambooLeaf } = cutoutFoliagePair('foliage_bamboo_leaves_cutout', {
    sway: 0.24,
    translucency: 0.46,
    color: 0xd4e4c8
  });
  bambooGroup.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.material) return;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    const hSpan = bb ? (bb.max.y - bb.min.y) : 99;
    // Upgrade existing leaf-card meshes while keeping tall cylindrical culms intact
    if (hSpan < 1.85 && o.material.side === THREE.DoubleSide && o.geometry.attributes.uv) {
      const m = o.material.clone();
      m.map = bambooMap;
      m.color.setHex(0xd4e4c8);
      m.alphaTest = 0.32;
      m.side = THREE.DoubleSide;
      m.needsUpdate = true;
      o.material = m;
    }
  });
  if (!sharedBambooCardGeo) {
    sharedBambooCardGeo = cardGeometry(1.15, 1.25, 3);
    sharedBambooCardGeo.userData = { ...sharedBambooCardGeo.userData, shared: true };
  }
  const r = seeded(900 + seed * 17);
  const leafPts = [];
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + r() * 0.4;
    const rad = 0.35 + r() * 1.05;
    leafPts.push({
      x: Math.cos(ang) * rad,
      y: 2.0 + r() * 2.6,
      z: Math.sin(ang) * rad,
      ry: r() * Math.PI * 2,
      s: 0.78 + r() * 0.48
    });
  }
  bambooGroup.add(scatterInstances(sharedBambooCardGeo, bambooLeaf.mat, bambooLeaf.depth, leafPts, { castShadow: false, tint: 0.22 }));
  return bambooGroup;
}

function patchStemmedSurface(mat, stem, opts = {}) {
  const out = mat ? mat.clone() : new THREE.MeshStandardMaterial();
  applyOptionalCustomStem(out, stem, opts);
  return out;
}

function applyLinearNormal(mat, stem, repeat = [1, 1], scale = 1.0) {
  const nm = customNormalTex(stem, { repeat });
  if (!nm || !mat) return mat;
  mat.normalMap = nm;
  if (mat.normalScale) mat.normalScale.set(scale, scale);
  else mat.normalScale = new THREE.Vector2(scale, scale);
  mat.needsUpdate = true;
  return mat;
}

let SHARED_BLUESTONE_CURB_MAT = null;
let SHARED_BLUESTONE_CURB_WET_MAT = null;
let SHARED_BLUESTONE_CURB_GEO = null;

function bluestoneWaterEdgeCurbMaterial({ wet = false } = {}) {
  if (wet && SHARED_BLUESTONE_CURB_WET_MAT) return SHARED_BLUESTONE_CURB_WET_MAT;
  if (!wet && SHARED_BLUESTONE_CURB_MAT) return SHARED_BLUESTONE_CURB_MAT;
  const base = new THREE.MeshStandardMaterial({
    map: tex('concrete_albedo_slimshi.jpg', { repeat: 1 }),
    normalMap: tex('concrete_normal_slimshi.jpg', { repeat: 1, srgb: false }),
    color: 0xbcc4c6,
    roughness: 0.84,
    metalness: 0.03
  });
  applyCustomMap(base, 'map', 'shore_wet_mossy_bluestone_curb_albedo_slimshi.jpg', {
    repeat: [1, 1],
    srgb: true,
    onApply: (mt) => { mt.color.setHex(0xe2e7e8); }
  });
  applyLinearNormal(base, 'arch_courtyard_stone_normal_map', [1, 1], 0.88);
  if (wet) {
    SHARED_BLUESTONE_CURB_WET_MAT = wetRock(base, { waterY: 0, wet: 0.20, moss: 0.14 });
    return SHARED_BLUESTONE_CURB_WET_MAT;
  }
  SHARED_BLUESTONE_CURB_MAT = base;
  return base;
}

function buildBluestoneCurbBlocks(blocks) {
  if (!blocks || !blocks.length) return new THREE.Group();
  if (!SHARED_BLUESTONE_CURB_GEO) {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const uv = g.attributes.uv;
    // Map top (+Y: 8..11) & front/back faces cleanly onto the 2-slab mossy bluestone curb map
    for (let k = 8; k < 12; k++) {
      uv.setXY(k, uv.getX(k) * 0.96 + 0.02, uv.getY(k) * 0.46 + 0.02);
    }
    for (let k = 16; k < 24; k++) {
      uv.setXY(k, uv.getX(k) * 0.96 + 0.02, uv.getY(k) * 0.44 + 0.52);
    }
    g.userData = { ...g.userData, shared: true };
    SHARED_BLUESTONE_CURB_GEO = g;
  }
  const mat = bluestoneWaterEdgeCurbMaterial({ wet: true });
  const im = new THREE.InstancedMesh(SHARED_BLUESTONE_CURB_GEO, mat, blocks.length);
  const dummy = new THREE.Object3D();
  blocks.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(b.rx || 0, b.ry || 0, b.rz || 0);
    dummy.scale.set(b.len || 0.72, b.h || 0.34, b.d || 0.34);
    dummy.updateMatrix();
    im.setMatrixAt(idx, dummy.matrix);
  });
  im.castShadow = true;
  im.receiveShadow = true;
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  return im;
}

function courtyardStonePathMaterial(length, width = 1.35) {
  const m = new THREE.MeshStandardMaterial({
    color: 0xd8d3c6,
    roughness: 0.92,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const rep = [Math.max(1.1, width * 0.95), Math.max(1.5, length / 1.35)];
  applyCustomMap(m, 'map', 'arch_courtyard_curving_stone_path', {
    repeat: rep, srgb: true,
    onApply: (mt) => { mt.color.setHex(0xe8e1d2); }
  });
  applyLinearNormal(m, 'arch_courtyard_stone_normal_map', rep, 0.92);
  return m;
}

function addCourtyardStonePath(root, h, points, { width = 1.35, lift = 0.035 } = {}) {
  if (!root || !points || points.length < 2) return;
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
    const ang = Math.atan2(dx, dz);
    const cs = Math.cos(ang), sn = Math.sin(ang);
    const geo = new THREE.PlaneGeometry(width, len, 1, Math.max(8, Math.round(len * 3)));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const lx = pos.getX(k), lz = pos.getZ(k);
      const wx = mx + lx * cs + lz * sn;
      const wz = mz - lx * sn + lz * cs;
      pos.setXYZ(k, wx, h(wx, wz) + lift, wz);
    }
    geo.computeVertexNormals();
    const strip = new THREE.Mesh(geo, courtyardStonePathMaterial(len, width));
    strip.receiveShadow = true;
    strip.renderOrder = 1.15;
    root.add(strip);
  }
}

function patchJiangnanArchitecture(group) {
  if (!group) return group;
  group.traverse((o) => {
    if (!o.isMesh || !o.material || Array.isArray(o.material) || !o.geometry) return;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    if (!bb) return;
    const xSpan = bb.max.x - bb.min.x;
    const ySpan = bb.max.y - bb.min.y;
    const zSpan = bb.max.z - bb.min.z;
    const lum = o.material.color ? (o.material.color.r + o.material.color.g + o.material.color.b) / 3 : 1;
    if (ySpan < 0.28 && Math.max(xSpan, zSpan) > 0.55) {
      const rep = [Math.max(1.5, xSpan * 0.7), Math.max(1.5, zSpan * 0.7)];
      o.material = patchStemmedSurface(o.material, 'arch_jiangnan_grey_clay_roof_tiles', {
        repeat: rep,
        srgb: true
      });
      applyLinearNormal(o.material, 'arch_clay_roof_tiles_normal_map', rep, 0.95);
      return;
    }
    if (lum > 0.58 && ySpan > 0.5) {
      o.material = patchStemmedSurface(o.material, 'arch_whitewashed_stucco_damp_base', {
        repeat: [Math.max(1, xSpan * 0.45), Math.max(1.4, ySpan * 0.42)],
        srgb: true
      });
    }
  });
  return group;
}

function patchBoatTeak(group) {
  if (!group) return group;
  group.traverse((o) => {
    if (!o.isMesh || !o.material || Array.isArray(o.material) || !o.geometry) return;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    if (!bb) return;
    const xSpan = bb.max.x - bb.min.x;
    const ySpan = bb.max.y - bb.min.y;
    const zSpan = bb.max.z - bb.min.z;
    if (ySpan < 0.12 && Math.max(xSpan, zSpan) > 0.45 && Math.min(xSpan, zSpan) > 0.08) {
      o.material = patchStemmedSurface(o.material, 'arch_cabin_marine_teak_slats', {
        repeat: [Math.max(1.4, xSpan * 1.5), Math.max(1.2, zSpan * 1.2)],
        srgb: true
      });
    }
  });
  return group;
}

function addVallisneriaBed(root, h, area, count, rng) {
  const vMap = customCutoutAlphaTex('foliage_underwater_vallisneria_cutout', {
    size: 512, low: 8, high: 38, chromaWeight: 0.58, clampEdge: true
  });
  const pair = foliageMaterial(vMap, { sway: 0.56, translucency: 0.32, color: 0xc2ddb6 });
  pair.mat.side = THREE.DoubleSide;
  pair.mat.alphaTest = 0.28;
  if (pair.depth) { pair.depth.side = THREE.DoubleSide; pair.depth.alphaTest = 0.28; }
  const pts = samplePoints(count, area, (x, z, r) => {
    const y = h(x, z);
    if (y > -0.38 || y < -1.35) return null;
    return { y: y + 0.03, ry: r() * 6.28, s: 0.7 + r() * 0.55 };
  }, rng);
  if (pts.length) root.add(scatterInstances(cardGeometry(0.55, 0.92, 3), pair.mat, pair.depth, pts, { castShadow: false, tint: 0.22 }));
}

function barnacleTimberPilingMaterial(repeatX = 1.4) {
  const m = new THREE.MeshStandardMaterial({
    map: tex('wood_albedo_slimshi.jpg'),
    normalMap: tex('wood_normal_slimshi.jpg', { srgb: false }),
    color: 0xbca992,
    roughness: 0.88
  });
  // `pier_pilings_barnacle_timber` has dry split cedar above (v -> 1) & wet barnacles/algae below (v -> 0)
  applyCustomMap(m, 'map', 'pier_pilings_barnacle_timber_slimshi.jpg', {
    repeat: [repeatX, 1], srgb: true, clampS: false, clampT: true,
    onApply: (mt) => { mt.color.setHex(0xe8e2d8); }
  });
  applyCustomMap(m, 'bumpMap', 'pier_pilings_barnacle_timber_slimshi.jpg', {
    repeat: [repeatX, 1], srgb: false, clampS: false, clampT: true,
    onApply: (mt) => { mt.bumpScale = 0.016; }
  });
  return m;
}

function buildBarnaclePilingCluster(posts, { lashing = false } = {}) {
  const grp = new THREE.Group();
  const pileMat = barnacleTimberPilingMaterial(1.5);
  const capMat = new THREE.MeshStandardMaterial({ color: 0x8e7c66, roughness: 0.92 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x6e5d46, roughness: 0.94 });
  applyCustomMap(ropeMat, 'map', 'harpoon_shaft_grip_cord_wrap_slimshi.jpg', {
    repeat: [3, 2], srgb: true, onApply: (mt) => { mt.color.setHex(0xc8bca8); }
  });
  for (const p of posts) {
    const r = p.r || 0.13;
    const h = Math.max(0.6, p.topY - p.botY);
    const cyl = P.shadowed(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r * 1.05, h, 18), pileMat));
    cyl.position.set(p.x, (p.topY + p.botY) * 0.5, p.z);
    if (p.leanX) cyl.rotation.x = p.leanX;
    if (p.leanZ) cyl.rotation.z = p.leanZ;
    grp.add(cyl);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r * 0.94, 0.035, 16), capMat);
    cap.position.set(p.x, p.topY + 0.016, p.z);
    grp.add(cap);
    if (lashing) {
      for (let k = 0; k < 3; k++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.99, 0.014, 7, 18), ropeMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(p.x, p.topY - 0.18 - k * 0.032, p.z);
        grp.add(ring);
      }
    }
  }
  return P.bakeStatic(grp);
}

/* ---------- reservoir (水库) ---------- */

/* Lake shape in the middle of a drowned valley: the near bank is a low grassy shelf where
   the village road came down; the far bank climbs steeply into forested ridges with two
   spurs reaching into the water; the mountains behind carry bare rock on their crowns. */
const R_CX = 0, R_CZ = -96, R_RX = 200, R_RZ = 97;
function reservoirBase(x, z) {
  const dx = (x - R_CX) / R_RX, dz = (z - R_CZ) / R_RZ;
  const ang = Math.atan2(dz, dx);
  // the shore line is the one the swim was balanced on; only the land beyond it is new
  const wob = 1 + fbm(Math.cos(ang) * 2.0 + 3.1, Math.sin(ang) * 2.0 + 1.7, 3) * 0.16;
  const r = Math.hypot(dx, dz) / wob;
  if (r < 1) {
    const t = 1 - r;
    const shelf = 0.28 + 1.10 * smooth(0.02, 0.12, t);
    const midBasin = 2.20 * smooth(0.10, 0.42, t);
    const farPocket = 3.20 * smooth(0.28, 0.92, t);
    const trench = 0.90 * Math.exp(-Math.pow((x + 18) / 82, 2)) * Math.exp(-Math.pow((z + 104) / 36, 2));
    const floorBreak = Math.abs(fbm(x * 0.025, z * 0.025, 3)) * 1.60 * smooth(0.04, 0.28, t);
    return { y: -(shelf + midBasin + farPocket + trench + floorBreak), relief: 0, rough: 0 };
  }
  const t = r - 1;
  const near = dz > 0.35;                       // the angler's side of the lake
  const bank = 0.7 * smooth(0, 0.012, t);
  const ripple = fbm(x * 0.07, z * 0.07, 3) * 0.35 * smooth(0, 0.04, t);
  // two broad spurs reaching into the water on the far side
  const spur = Math.exp(-Math.pow((x + 70) / 55, 2)) * Math.exp(-Math.pow((z + 215) / 40, 2)) * 22
    + Math.exp(-Math.pow((x - 120) / 45, 2)) * Math.exp(-Math.pow((z + 190) / 40, 2)) * 16;
  // valley walls: gentle field behind the angler, steep forested slopes elsewhere, and
  // mountains with bare crowns far behind the lake
  const wall = (near ? 6 : 20) * smooth(0.02, 0.9, t) + (near ? 8 : 14) * t;
  const mount = (near ? 30 : 120) * smooth(0.6, 5, t);
  const relief = (near ? 6 : 30) * smooth(0.06, 1.0, t) + (near ? 30 : 70) * smooth(1, 5, t) + spur * 0.5;
  return { y: bank + ripple + wall + mount + spur * smooth(0.0, 0.2, t), relief, rough: 0.35 * smooth(0.02, 0.3, t) };
}
const reservoirH = terrainFn(reservoirBase, { seed: 4.2, relief: 1, gully: 1.1 });

export function buildReservoir(ctx) {
  const root = new THREE.Group();
  const h = reservoirH;
  const rng = seeded(42);
  const q = quality(ctx);
  const fx = ctx.fx;
  const shoreZ = findShore(h, 0, -40, 40);

  // woods: denser in the hollows and on the north-facing slopes, none on rock or in the water
  const woods = forestMask(h, [-1400, -1400, 2800, 2800], { res: 320, water: 0.4, seed: 3.7 });
  // one graded ground mesh: hairline detail at the angler's feet, kilometres at the horizon
  const resGroundMat = bindRiverbedMap(groundMaterial({
    rockSlope: 0.6, wetBand: 0.85, repeat: 0.2, rockTop: 235, forest: woods,
    warm: [1.0, 0.98, 0.8], cool: [0.7, 0.84, 0.68], rockTint: [0.92, 0.9, 0.86]
  }));
  const ground = gradedTerrain(h, {
    cx: 0, cz: shoreZ, half: 1400, growth: 0.032, centreRes: 0.4,
    material: resGroundMat
  });
  root.add(ground);

  const bed = bakeBed(h, { x: -260, z: -230, w: 520, h: 260 }, 256, 0, 9.5);
  const water = createPond({ size: 900, deep: 0x071c20, shallow: 0x426b56, clarity: 0.74, murk: 0.24, bed });
  water.mesh.position.z = -100;
  root.add(water.mesh);

  // a far ridge line beyond the ground, backed by a 2-layer cinematic misty-mountain vista cylinder
  root.add(farRidges({ radius: 2200, height: 280, color: 0x3e5349, fogColor: 0xc4ccd0, seed: 5, center: [0, shoreZ], layers: 2, jag: 0.95 }));
  root.add(createVistaHorizon('reservoir', { center: [0, shoreZ], innerRadius: 1160, outerRadius: 1385, innerHeight: 410, outerHeight: 540, yOffset: -22 }));

  /* ---- forest --------------------------------------------------------------
     Willows on the soft bank, then woodland over the whole valley in three belts: trees
     with shadows beside the swim, instanced trees out to eighty metres, and impostors of
     those same trees beyond. Species, size, lean and hue vary per tree. */
  const leafMap = tex('leaves_card_slimshi.png'); leafMap.wrapS = leafMap.wrapT = THREE.ClampToEdgeWrapping;
  const pineMap = tex('pine_card_slimshi.png'); pineMap.wrapS = pineMap.wrapT = THREE.ClampToEdgeWrapping;
  const broadLeaf = foliageMaterial(leafMap, { sway: 0.18, translucency: 0.4 });
  const leafMid = foliageMaterial(leafMap, { sway: 0.15, translucency: 0.38, color: 0xa8b898 });
  const pineLeaf = foliageMaterial(pineMap, { sway: 0.1, translucency: 0.2, color: 0xb8c8b4 , leaf: 'evergreen' });
  const pineDeep = foliageMaterial(pineMap, { sway: 0.09, translucency: 0.18, color: 0x9aac9c , leaf: 'evergreen' });
  const { map: willowMap, pair: willowLeaf } = cutoutFoliagePair('foliage_willow_branch_cutout', {
    sway: 0.55, translucency: 0.5, hang: true, color: 0xdce8c8
  });

  // willows on the low bank just above the water, where the ground is soft
  const willowSpots = [{ x: -7.5, z: shoreZ + 3.5, y: h(-7.5, shoreZ + 3.5), ry: 0.6, s: 1.15 }];
  willowSpots.push(...samplePoints(26, { x: -210, z: -220, w: 420, h: 260 }, (x, z, r) => {
    const y = h(x, z);
    if (y < 0.3 || y > 2.2) return null;
    if (Math.abs(x) < 14 && z > -20) return null;
    if (fbm(x * 0.05 + 8, z * 0.05, 2) < 0.1) return null;
    return { y: y - 0.1, ry: r() * 6, s: 0.9 + r() * 0.5 };
  }, rng));
  const wt = willowTemplate(3), wt2 = willowTemplate(9);
  const nearW = willowSpots.filter((p) => Math.hypot(p.x, p.z - shoreZ) < 34);
  const farW = willowSpots.filter((p) => Math.hypot(p.x, p.z - shoreZ) >= 34);
  root.add(forest(wt, willowLeaf, nearW));
  if (farW.length) root.add(forest(wt2, willowLeaf, farW, null, { shadow: false }));

  // woodland over the whole valley: broadleaf low by the water, pines up the slopes, mixed
  // in between; real trees within a hundred metres, impostors of the same trees beyond
  const leafWarm = foliageMaterial(leafMap, { sway: 0.17, translucency: 0.42, color: 0xd0d8b8 });
  const SP = [
    { key: 'res-b5', tpl: broadleafTemplate(5), mat: broadLeaf, leafMap, leafColor: 0xffffff, s: [0.7, 1.35], weight: (x, z, y) => 1.2 - smooth(10, 40, y) },
    { key: 'res-b15', tpl: broadleafTemplate(15, { height: 12, crown: 4.2, cards: 60 }), mat: leafMid, leafMap, leafColor: 0xa8b898, s: [0.75, 1.3], weight: (x, z, y) => 1 - smooth(14, 50, y) },
    { key: 'res-b27', tpl: broadleafTemplate(27, { height: 9, crown: 3.4, cards: 90 }), mat: leafWarm, leafMap, leafColor: 0xd0d8b8, s: [0.7, 1.2], weight: (x, z, y) => 0.6 * (1 - smooth(8, 30, y)) },
    { key: 'res-p2', tpl: pineTemplate(2), mat: pineLeaf, leafMap: pineMap, leafColor: 0xb8c8b4, s: [0.75, 1.35], weight: (x, z, y) => smooth(6, 30, y) * 1.3 },
    { key: 'res-p23', tpl: pineTemplate(23, { height: 14 }), mat: pineDeep, leafMap: pineMap, leafColor: 0x9aac9c, s: [0.85, 1.5], weight: (x, z, y) => smooth(15, 50, y) * 1.4 + smooth(120, 200, y) }
  ];
  const eye = { x: 0, z: shoreZ };
  root.add(mixedForest({
    heightFn: h, rng, eye, nearR: 46, shadowR: 20, area: { x: -1300, z: -1300, w: 2600, h: 1900 }, count: Math.round(95000 * Math.max(0.4, q.grass)),
    density: (x, z) => {
      if (z > shoreZ - 4 && Math.abs(x) < 14) return 0;     // the field behind the angler stays open
      const y = h(x, z);
      if (y < 1.0 || y > 240) return 0;
      const d = Math.hypot(x - eye.x, z - eye.z);
      // the tree line: thinning above 170 m into bare crowns
      return woods.at(x, z) * (0.3 + 0.7 * smooth(30, 160, d)) * (1 - smooth(170, 235, y)) * 1.5;
    },
    species: SP
  }));

  /* The bank band all round the lake, from the waterline to where the woods begin: the mask
     keeps the woods off the first few metres, so without this the far shore reads as a bare
     sandy strip. Shrubs and small trees in clumps, willows leaning over the water, real
     trees near the swim and their impostors across the lake. */
  {
    const lakeR = (x, z) => Math.hypot((x - R_CX) / R_RX, (z - R_CZ) / R_RZ);
    const shrubLeaf = foliageMaterial(leafMap, { sway: 0.2, translucency: 0.45, color: 0xb4c49a });
    root.add(mixedForest({
      heightFn: h, rng, eye: { x: 0, z: shoreZ }, nearR: 34, shadowR: 0,
      area: { x: -320, z: -260, w: 640, h: 300 }, count: Math.round(5200 * Math.max(0.45, q.grass)),
      density: (x, z) => {
        const y = h(x, z);
        if (y < 0.25 || y > 13) return 0;
        if (z > shoreZ - 6 && Math.abs(x) < 16) return 0;          // the swim and its path stay open
        if (Math.hypot(x, z - shoreZ) < 22) return 0;
        // clumps along the shore, thicker on the far side
        const clump = smooth(-0.15, 0.3, fbm(x * 0.03 + 3, z * 0.03 - 1, 3));
        return clump * (z < shoreZ - 30 ? 1 : 0.4) * (1 - 0.75 * smooth(5, 13, y));
      },
      species: [
        { key: 'res-shrub', tpl: broadleafTemplate(41, { height: 3.4, crown: 2.0, cards: 46, branches: 4 }), mat: shrubLeaf, leafMap, leafColor: 0xb4c49a, s: [0.7, 1.4], weight: () => 1.4 },
        { key: 'res-shrub2', tpl: broadleafTemplate(43, { height: 4.6, crown: 2.4, cards: 50, branches: 5 }), mat: leafMid, leafMap, leafColor: 0xa8b898, s: [0.7, 1.3], weight: () => 1 },
        { key: 'res-wil9', tpl: willowTemplate(9), mat: willowLeaf, leafMap: willowMap, leafColor: 0xffffff, s: [0.75, 1.15], weight: (x, z, y) => (y < 2.2 ? 0.8 : 0.05) },
        { key: 'res-b27', tpl: broadleafTemplate(27, { height: 9, crown: 3.4, cards: 90 }), mat: broadLeaf, leafMap, leafColor: 0xffffff, s: [0.6, 1.0], weight: (x, z, y) => 0.35 + smooth(2, 7, y) * 0.6 }
      ]
    }));
    // bank grass: dense tufts on the shore band all round, as cards (far) — the ground shader
    // carries the colour, these carry the texture of long grass at the water's edge
    const bankGrassMap = tex('grass_card_slimshi.png'); bankGrassMap.wrapS = bankGrassMap.wrapT = THREE.ClampToEdgeWrapping;
    const bankGrass = foliageMaterial(bankGrassMap, { sway: 0.14, translucency: 0.35, color: 0xbcca9e });
    const bankP = samplePoints(Math.round(14000 * Math.max(0.4, q.grass)), { x: -300, z: -240, w: 600, h: 260 }, (x, z, r) => {
      const y = h(x, z);
      if (y < 0.05 || y > 6) return null;
      if (Math.hypot(x, z - shoreZ) < 40) return null;
      if (lakeR(x, z) > 1.5) return null;
      return { y: y - 0.05, ry: r() * 6, s: 1.4 + r() * 1.6, sy: 0.8 + r() * 0.8 };
    }, rng, 6);
    root.add(scatterInstances(cardGeometry(1.3, 0.7, 3), bankGrass.mat, bankGrass.depth, bankP, { castShadow: false, tint: 0.3 }));
  }

  // grass, thick near the angler, thinning to the bank
  const grassMap = tex('grass_card_slimshi.png'); grassMap.wrapS = grassMap.wrapT = THREE.ClampToEdgeWrapping;
  const grassMat = foliageMaterial(grassMap, { sway: 0.12, translucency: 0.35, color: 0xc8d4b0 });
  const grassGeo = cardGeometry(1.2, 0.55, 3);
  const grassP = samplePoints(Math.round(6000 * q.grass), { x: -45, z: shoreZ - 4, w: 90, h: 40 }, (x, z, r) => {
    const y = h(x, z);
    if (y < 0.08 || y > 6) return null;
    if (Math.abs(x) < 1.6 && z < shoreZ + 3) return null;
    const d = Math.hypot(x, z - shoreZ);
    if (r() > 1.4 - d / 30) return null;
    return { y: y - 0.03, ry: r() * 6, s: 0.6 + r() * 0.8 };
  }, rng);
  // beyond the swim the ground shader carries the grass; cards only on the near bank
  const grassFar = samplePoints(Math.round(2600 * q.grass), { x: -70, z: shoreZ - 30, w: 140, h: 70 }, (x, z, r) => {
    const y = h(x, z);
    if (y < 0.1 || y > 12) return null;
    if (Math.hypot(x, z - shoreZ) > 60) return null;
    return { y: y - 0.05, ry: r() * 6, s: 0.9 + r() * 0.8 };
  }, rng);
  root.add(scatterInstances(grassGeo, grassMat.mat, grassMat.depth, grassP.filter((p) => Math.hypot(p.x, p.z - shoreZ) >= 14).concat(grassFar), { castShadow: false }));

  // reeds along the shore, with a gap in front of the platform (Vol.6 `foliage_reed_plume_cutout`)
  const { pair: reedMat } = cutoutFoliagePair('foliage_reed_plume_cutout', {
    sway: 0.35, translucency: 0.45, color: 0xe6e4d2
  });
  const reedGeo = cardGeometry(1.4, 2.4, 3);
  const reedP = samplePoints(Math.round(3200 * Math.max(0.5, q.grass)), { x: -260, z: -230, w: 520, h: 245 }, (x, z, r) => {
    const y = h(x, z);
    if (y > 0.35 || y < -0.75) return null;
    const mask = fbm(x * 0.04 + 20, z * 0.04, 3);
    if (mask < -0.05) return null;
    if (Math.abs(x) < 3.2 && z > shoreZ - 8) return null;
    return { y: y - 0.05, ry: r() * 6, s: 0.7 + r() * 0.7, sy: 0.9 + r() * 0.6 };
  }, rng);
  for (let i = 0; i < 60; i++) {          // two clumps framing the swim
    const side = i < 30 ? -1 : 1;
    const x = side * (3.6 + rng() * 5), z = shoreZ - 1 - rng() * 4.5;
    reedP.push({ x, z, y: Math.min(h(x, z), 0) - 0.05, ry: rng() * 6, s: 0.7 + rng() * 0.5, sy: 0.9 + rng() * 0.5 });
  }
  // up close, reeds combine 3D blades + feathered `foliage_reed_plume_cutout` seed-plume cards
  const reedBlade = foliageMaterial(null, { sway: 0.3, translucency: 0.25, vertexColors: true, roughness: 0.7 });
  const reedClumps = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => bladeClump({ seed: k * 7, blades: 20 + k * 3, radius: 0.3 + k * 0.03, hMin: 1.0 + (k % 3) * 0.3, hMax: 2.1 + (k % 4) * 0.35, wBase: 0.016 + (k % 3) * 0.004, plumes: k % 3, lean: 0.18 + (k % 3) * 0.12, dryShare: 0.18 + (k % 4) * 0.06 }));
  const nearReeds = reedP.filter((p) => Math.hypot(p.x, p.z - shoreZ) < 28);
  const farReeds = reedP.filter((p) => Math.hypot(p.x, p.z - shoreZ) >= 28);
  root.add(scatterInstances(reedGeo, reedMat.mat, reedMat.depth, farReeds.concat(nearReeds.filter((_, i) => i % 2 === 0)), { tint: 0.26 }));
  reedClumps.forEach((g, k) => {
    const pts = nearReeds.filter((_, i) => i % reedClumps.length === k).map((p) => ({ ...p, s: p.s * 1.1 }));
    if (pts.length) root.add(scatterInstances(g, reedBlade.mat, reedBlade.depth, pts, { tint: 0.28 }));
  });
  const grassBlade = foliageMaterial(null, { sway: 0.18, translucency: 0.2, vertexColors: true, roughness: 0.85 });
  const grassClumps = [1, 2, 3].map((k) => bladeClump({ seed: k * 11 + 3, blades: 24, radius: 0.22, hMin: 0.18, hMax: 0.55, wBase: 0.008, lean: 0.5, segs: 3,
    green: [0.2, 0.32, 0.12], tip: [0.42, 0.5, 0.22], dry: [0.55, 0.5, 0.3], dryShare: 0.25 }));
  const nearGrass = grassP.filter((p) => Math.hypot(p.x, p.z - shoreZ) < 14);
  grassClumps.forEach((g, k) => {
    const pts = nearGrass.filter((_, i) => i % 3 === k);
    if (pts.length) root.add(scatterInstances(g, grassBlade.mat, grassBlade.depth, pts, { castShadow: false, tint: 0.3 }));
  });

  // rocks along the waterline: wet, mossy, sunk so no edge hangs in the air
  const rocks = samplePoints(64, { x: -70, z: shoreZ - 7, w: 140, h: 18 }, (x, z, r) => {
    const y = h(x, z);
    if (y < -0.5 || y > 1.0) return null;
    if (Math.abs(x) < 2.6) return null;
    return { y: y - 0.08, ry: r() * 6, s: 0.2 + r() * 0.5 };
  }, rng);
  root.add(scanRocks(rocks.map((p) => ({ ...p, s: p.s * 2.2 })), { kit: 'slabs', waterY: 0, wet: 0.28, moss: 0.18, sink: 0.18, shadow: false }));
  root.add(scatterCutoutCards('foliage_pine_bough_snow_dusted_cutout', samplePoints(26, { x: -150, z: shoreZ - 180, w: 300, h: 140 }, (x, z, r) => {
    const y = h(x, z);
    if (y < 14 || y > 62) return null;
    if (fbm(x * 0.03 + 12, z * 0.03, 2) < 0.12) return null;
    return { x, y: y + 2.8 + r() * 0.8, z, ry: r() * 6, s: 1.0 + r() * 0.7, sy: 0.9 + r() * 0.35 };
  }, rng), { width: 4.4, height: 3.8, sway: 0.06, translucency: 0.28, color: 0xe6efe8, tint: 0.16 }));
  // boulders and outcrops breaking out of the far bank and the slopes
  const outcrops = samplePoints(Math.round(150 * q.grass), { x: -420, z: -420, w: 840, h: 560 }, (x, z, r) => {
    const y = h(x, z);
    if (y < 1.2) return null;
    const sl = Math.abs(h(x + 3, z) - h(x - 3, z)) / 6 + Math.abs(h(x, z + 3) - h(x, z - 3)) / 6;
    if (sl < 0.32) return null;
    return { y: y - 0.6, ry: r() * 6, s: 0.8 + r() * 2.4 };
  }, rng, 30);
  root.add(scanRocks(outcrops.map((p) => ({ ...p, s: p.s * 2.2, sy: 0.7 + rng() * 0.5 })), { kit: 'boulders', waterY: 0, moss: 0.55, tint: 0xa29e94, sink: 0.35, shadow: false, wet: 1.2 }));

  // drowned stumps: the trees the dam took, poking through the water on the near shelf
  const stumps = samplePoints(26, { x: -120, z: shoreZ - 55, w: 240, h: 46 }, (x, z, r) => {
    if (h(x, z) > -0.6 || h(x, z) < -3.2) return null;
    return { y: h(x, z) - 0.2, ry: r() * 6, s: 0.6 + r() * 0.7 };
  }, rng);
  for (const p of stumps) { const st = scanProp('tree_stump_01', { scale: p.s, ry: p.ry }); st.position.set(p.x, p.y, p.z); root.add(st); }

  // lily pads and a few lotus flowers to the right of the swim
  const pads = samplePoints(110, { x: 6, z: shoreZ - 22, w: 22, h: 16 }, (x, z, r) => {
    if (h(x, z) > -0.3) return null;
    if (fbm(x * 0.2, z * 0.2, 2) < -0.05) return null;
    return { y: 0.012 + r() * 0.01, ry: r() * 6, s: 0.6 + r() * 0.8 };
  }, rng);
  root.add(mountLotusPadCutout(lilyPads(pads)));
  for (let i = 0; i < 7; i++) {
    const p = pads[(i * 13) % pads.length];
    const f = P.bakeStatic(lotusFlower(i % 3 ? 0xf3b4c4 : 0xf7e8ec));
    f.position.set(p.x + 0.2, 0.04, p.z);
    f.scale.setScalar(0.9 + rng() * 0.4);
    root.add(f);
  }
  root.add(scatterCutoutCards('foliage_lotus_blossom_petals_cutout', pads.filter((_, i) => i % 12 === 0).map((p, i) => ({
    x: p.x + (i % 2 ? 0.18 : -0.12), y: 0.08, z: p.z + (i % 3 ? 0.10 : -0.08), ry: i * 0.73, s: 0.75 + (i % 3) * 0.12
  })), { width: 1.15, height: 1.10, sway: 0.18, translucency: 0.48, color: 0xf7e6ee, tint: 0.12 }));
  addShoreMudPatches(root, h, [
    { x: -1.8, z: shoreZ + 0.9, w: 3.8, d: 1.4, ry: 0.06 },
    { x: 2.3, z: shoreZ - 0.4, w: 3.1, d: 1.2, ry: -0.10 },
    { x: -12.8, z: shoreZ - 1.8, w: 4.8, d: 1.7, ry: 0.18 }
  ]);
  root.add(scatterCutoutCards('foliage_shore_wildflower_sedge_cutout', samplePoints(34, { x: -30, z: shoreZ - 6, w: 60, h: 22 }, (x, z, r) => {
    const y = h(x, z);
    if (y < 0.18 || y > 2.4) return null;
    if (Math.abs(x) < 3 && z > shoreZ - 2) return null;
    return { x, y: y - 0.02, z, ry: r() * 6, s: 0.65 + r() * 0.45, sy: 0.9 + r() * 0.3 };
  }, rng), { width: 1.5, height: 1.6, sway: 0.2, translucency: 0.45, color: 0xe6dcc4, tint: 0.22 }));

  weedBeds(root, h, { x: -70, z: shoreZ - 60, w: 140, h: 58 }, { count: Math.round(700 * Math.max(0.5, q.grass)), exclude: (x, z) => Math.abs(x) < 3.2 && z > shoreZ - 7.5 });
  // the angler's swim: platform, seat box, rod rest, keepnet, umbrella, bait boxes
  const swim = PL.fishingPlatform({ shoreZ, height: Math.max(0.3, h(0, shoreZ + 1.0) + 0.06) });
  root.add(swim.group);
  // the umbrella stands on the bank behind and to the left, clear of the angler at any yaw
  // (its pole used to stand a metre and a half off the shoulder and read as going through it)
  { const ux = -2.3, uz = shoreZ + 2.6; const umb = PL.umbrella(); umb.position.set(ux, h(ux, uz) - 0.15, uz); umb.rotation.z = -0.08; umb.rotation.x = -0.1; root.add(umb); }
  // the bait boxes and the bucket stand on the flank boards behind the angler (the deck is 1.9 m wide)
  const deckTop = swim.seatY - 0.44 + 0.024;
  const boxes = PL.baitBoxes(); boxes.position.set(-0.82, deckTop, swim.front + 0.92); root.add(boxes);
  const thermosSteamLocal = (boxes.userData && boxes.userData.steamLocal) ? boxes.userData.steamLocal.clone() : new THREE.Vector3(0.62, 0.35, 0.02);
  const thermosSteamWorld = new THREE.Vector3();
  let thermosSteamAcc = 0;
  const bucket = P.aeratedBucket(); bucket.position.set(0.60, deckTop, swim.front + 0.90); bucket.rotation.y = 1.1; root.add(bucket);
  const creel = P.bambooCreel(); creel.position.set(-0.48, deckTop, swim.front + 1.48); creel.rotation.y = -0.45; creel.scale.setScalar(0.9); root.add(creel);
  // an old wooden jetty down the bank: its deck a little above the water, the piles in the mud
  const pierShoreZ = findShore(h, -24, -45, 45);
  {
    const k = 0.95;
    const j = scanProp('modular_wooden_pier', { scale: k, ry: 0.35, ground: false, keep: ['modular_wooden_pier_section_01', 'modular_wooden_pier_section_02', 'modular_wooden_pier_section_03'] });
    j.position.set(-24, 0.48 - 2.67 * k, pierShoreZ - 0.8);
    root.add(j);
    root.add(buildBarnaclePilingCluster([
      { x: -23.1, z: pierShoreZ - 2.4, botY: h(-23.1, pierShoreZ - 2.4) - 0.25, topY: 0.82, r: 0.11, leanX: 0.02 },
      { x: -24.9, z: pierShoreZ - 1.9, botY: h(-24.9, pierShoreZ - 1.9) - 0.25, topY: 0.78, r: 0.11, leanZ: -0.02 }
    ], { lashing: true }));
    // Weathered timber shore boardwalk leading onto the angler's platform
    const walkMat = new THREE.MeshStandardMaterial({ map: tex('wood_albedo_slimshi.jpg'), normalMap: tex('wood_normal_slimshi.jpg', { srgb: false }), color: 0xc8baa0, roughness: 0.88 });
    applyOptionalCustomStem(walkMat, 'arch_weathered_boardwalk_planks', { repeat: [1.4, 3.4], srgb: true });
    applyCustomMap(walkMat, 'map', 'weathered_dock_wood_slimshi.jpg', { repeat: [1, 2] });
    applyLinearNormal(walkMat, 'arch_weathered_planks_normal_map', [1.4, 3.4], 0.88);
    for (let i = 0; i < 4; i++) {
      const bz = shoreZ + 1.15 + i * 0.34;
      const plank = P.shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.045, 0.28), walkMat));
      plank.position.set(0, Math.max(swim.seatY - 0.44 - i * 0.03, h(0, bz) + 0.03), bz);
      plank.rotation.y = (rng() - 0.5) * 0.03;
      root.add(plank);
    }
  }
  // other anglers along the far bank
  for (const [x, z] of [[-70, -170], [48, -178], [118, -140], [-128, -120]]) {
    const y = h(x, z);
    if (y < 0 || y > 6) continue;
    const a = PL.distantAngler(); a.position.set(x, y, z); a.lookAt(0, y, -96); root.add(a);
  }

  const angler = new THREE.Vector3(0, swim.seatY + 0.95, swim.front + 0.25);
  const spot = {
    id: 'reservoir', root, water, heightFn: h, life2: { heron: true, ducks: 3, leaves: 30 },
    angler, look: new THREE.Vector3(0, -0.12, -1).normalize(),
    swim, shoreZ,
    cast: { minDist: 4, maxDist: 32, poleReach: 6.2 },
    fishZone: (x, z) => h(x, z) < -0.6,
    depthAt: (x, z) => Math.max(0, -h(x, z)),
    solidTopAt(x, z) {
      if (Math.abs(x) < 1.02 && z >= swim.front - 0.05 && z <= swim.front + 2.42) return deckTop + 0.015;
      return -Infinity;
    },
    clampInWater(p, margin = 0.25) {
      const m = clamp(margin, 0.08, 1.8);
      if (Math.abs(p.x) < 1.02 + m && p.z > swim.front - m) {
        pushOutBoxXZ(p, 0, swim.front + 1.1, 1.02 + m, 1.1 + m, -1);
      }
      pushOutCircleXZ(p, -24, pierShoreZ - 2.2, 2.3 + m, 0.4, -1);
      return clampInHeightfieldWater(spot, p, m, { waterAnchor: [0, shoreZ - 14], minDepth: 0.18 });
    },
    defaults: { time: 'dawn', weather: 'mist' },
    fog: makeFog(0xb9c3c6, 0.02, 0.1),
    update(dt, t) {
      swim.update && swim.update(dt, t);
      if (fx && fx.steam) {
        thermosSteamAcc += dt * 2.4;
        while (thermosSteamAcc > 1) {
          thermosSteamAcc -= 1;
          thermosSteamWorld.copy(thermosSteamLocal);
          boxes.localToWorld(thermosSteamWorld);
          fx.steam(thermosSteamWorld.x, thermosSteamWorld.y, thermosSteamWorld.z, 1, {
            life: 1.5 + Math.random() * 0.9,
            size: 0.14 + Math.random() * 0.04,
            alpha: 0.18,
            color: [0.96, 0.97, 0.98],
            wobble: 0.05
          });
        }
      }
    },
    dispose() { root.traverse((o) => { if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose(); }); }
  };
  populateSpotStructures(spot, {
    water,
    seed: 23,
    landmarks: [
      { type: 'weeds', kind: 'weeds', x: 15, z: shoreZ - 14, r: 6.8, zh: '右侧荷叶梗区', en: 'Lotus pad bed' },
      { type: 'piling', kind: 'piling', x: -24, z: pierShoreZ - 2.2, r: 4.2, long: 6.5, yaw: 0.35, zh: '旧木栈桥桩', en: 'Old pier pilings' },
      { type: 'snag', kind: 'stumps', x: -12, z: shoreZ - 16, r: 3.4, zh: '淹没老树桩', en: 'Drowned stumps' }
    ]
  });
  return spot;
}

/* Submerged weed beds: tall soft blades in patches on the bed, swaying slowly. */
function weedBeds(root, h, area, { count = 420, minDepth = 0.5, maxDepth = 2.8, seed = 91, exclude = null } = {}) {
  const rng = seeded(seed);
  const mat = foliageMaterial(null, { sway: 0.5, translucency: 0.2, vertexColors: true, roughness: 0.6 });
  const geo = bladeClump({ seed, blades: 14, radius: 0.25, hMin: 0.5, hMax: 1.6, wBase: 0.02, lean: 0.4, segs: 5,
    green: [0.16, 0.26, 0.12], tip: [0.32, 0.42, 0.18], dry: [0.3, 0.3, 0.14], dryShare: 0.15 });
  const pts = samplePoints(count, area, (x, z, r) => {
    if (exclude && exclude(x, z)) return null;
    const d = -h(x, z);
    if (d < minDepth || d > maxDepth) return null;
    if (fbm(x * 0.06 + 40, z * 0.06, 2) < 0.08) return null;
    return { y: h(x, z), ry: r() * 6, s: 0.7 + r() * 0.6, sy: Math.min(1.3, d / 1.6) };
  }, rng);
  root.add(scatterInstances(geo, mat.mat, mat.depth, pts, { castShadow: false, detail: true }));
}

/* ---------- shared bits for the smaller ponds ---------- */

function swimmers(root, looks, count, path, { depth = 0.4, scale = [0.45, 0.7], speed = 0.5 } = {}) {
  const list = [];
  for (let i = 0; i < count; i++) {
    const f = buildFish(looks[i % looks.length], { detail: 0.4 });
    const sc = scale[0] + Math.random() * (scale[1] - scale[0]);
    f.group.scale.setScalar(sc);
    root.add(f.group);
    list.push({ f, phase: Math.random() * Math.PI * 2, r: 0.4 + Math.random() * 0.6, speed: speed * (0.6 + Math.random() * 0.8), depth: depth * (0.6 + Math.random() * 0.8), wob: Math.random() * 10 });
  }
  return (dt, t) => {
    for (const s of list) {
      s.phase += dt * s.speed * 0.12;
      const [x, z] = path(s.phase, s.r, s.wob);
      const [nx, nz] = path(s.phase + 0.01, s.r, s.wob);
      s.f.group.position.set(x, -s.depth + Math.sin(t * 0.5 + s.wob) * 0.08, z);
      s.f.group.lookAt(nx, s.f.group.position.y, nz);
      s.f.animate(t + s.wob, { speed: s.speed * 0.8, bend: 0.15 });
    }
  };
}

function scumTexture() {
  return PL.canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(${70 + Math.random() * 40},${90 + Math.random() * 40},${30 + Math.random() * 20},${0.5 + Math.random() * 0.5})`;
      g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 3 + Math.random() * 14, 2 + Math.random() * 10, Math.random() * 3, 0, Math.PI * 2); g.fill();
    }
  });
}

/* ---------- roadside ditch (路边臭水沟) ---------- */

export function buildDitch(ctx) {
  const root = new THREE.Group();
  const rng = seeded(11);
  const W = 3.6, TOP = 1.5, BED = -1.55, LEN = 260;
  const Z_CENTER = -LEN / 2 + 10;
  const h = (x, z) => (Math.abs(x) < W && z <= 10 && z >= -LEN + 10 ? BED : TOP);
  const wallMat = new THREE.MeshStandardMaterial({
    map: tex('concrete_albedo_slimshi.jpg', { repeat: 1 }), normalMap: tex('concrete_normal_slimshi.jpg', { repeat: 1, srgb: false }),
    roughness: 0.90, color: 0xbab6ac
  });
  applyCustomMap(wallMat, 'map', 'concrete_canal_moss_waterline_slimshi.jpg', {
    repeat: [1, 1], srgb: true, clampS: false, clampT: true,
    onApply: (mt) => { mt.color.setHex(0xdad8d0); }
  });
  applyCustomMap(wallMat, 'bumpMap', 'concrete_canal_moss_waterline_slimshi.jpg', {
    repeat: [1, 1], srgb: false, clampS: false, clampT: true,
    onApply: (mt) => { mt.bumpScale = 0.018; }
  });
  wallMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWy;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWy = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWy;').replace('#include <map_fragment>', `#include <map_fragment>
      float algae = 1.0 - smoothstep(-0.05, 0.42, vWy);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.76, 0.82, 0.68), algae);
      float stain = smoothstep(1.4, 0.6, vWy) * 0.14;
      diffuseColor.rgb *= 1.0 - stain;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.36, 1.0 - smoothstep(-0.05, 0.32, vWy));`);
  };
  const mk = (geo, mat, x, y, z) => { const m = P.shadowed(new THREE.Mesh(geo, mat)); m.position.set(x, y, z); root.add(m); return m; };
  const uvScale = (g, sx, sy) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy); return g; };
  // ground both sides: concrete walkway, asphalt road on the right, rough verge on the left
  const asphalt = new THREE.MeshStandardMaterial({ map: tex('concrete_albedo_slimshi.jpg', { repeat: 6 }), color: 0x4a4c4e, roughness: 0.85 });
  const walkway = new THREE.MeshStandardMaterial({ map: tex('concrete_albedo_slimshi.jpg', { repeat: 4 }), normalMap: tex('concrete_normal_slimshi.jpg', { repeat: 4, srgb: false }), color: 0xa8a49a, roughness: 0.9 });
  const canalCurbLipMat = new THREE.MeshStandardMaterial({
    map: tex('concrete_albedo_slimshi.jpg', { repeat: 1 }),
    normalMap: tex('concrete_normal_slimshi.jpg', { repeat: 1, srgb: false }),
    color: 0xbcc4c6,
    roughness: 0.84,
    metalness: 0.03
  });
  applyCustomMap(canalCurbLipMat, 'map', 'shore_wet_mossy_bluestone_curb_albedo_slimshi.jpg', {
    repeat: [1, 1],
    srgb: true,
    onApply: (mt) => { mt.color.setHex(0xdfe5e6); }
  });
  applyLinearNormal(canalCurbLipMat, 'arch_courtyard_stone_normal_map', [1, 1], 0.88);
  const wallBoxMats = [wallMat, wallMat, canalCurbLipMat, walkway, wallMat, wallMat];
  const canalSideWallUv = (g, lengthM) => {
    uvScale(g, lengthM / 3, 1);
    const uv = g.attributes.uv;
    // +Y top canal lip (vertices 8..11): tile chiseled mossy bluestone coping along Z every 1.15m
    const lipTiles = lengthM / 1.15;
    uv.setXY(8, 0, 0.48);
    uv.setXY(9, 0, 0.02);
    uv.setXY(10, lipTiles, 0.48);
    uv.setXY(11, lipTiles, 0.02);
    return g;
  };
  for (const sgn of [-1, 1]) {
    mk(canalSideWallUv(new THREE.BoxGeometry(0.3, TOP - BED + 0.5, LEN), LEN), wallBoxMats, sgn * (W + 0.15), (TOP + BED) / 2 - 0.25, Z_CENTER);
  }
  // Upstream culvert headwall behind the angler so the channel ends cleanly at z = 10
  {
    const hwW = W * 2 + 0.6;
    const hwGeo = uvScale(new THREE.BoxGeometry(hwW, TOP - BED + 0.5, 0.32), hwW / 3, 1);
    const huv = hwGeo.attributes.uv;
    const hwTiles = hwW / 1.15;
    huv.setXY(8, 0, 0.48);
    huv.setXY(9, hwTiles, 0.48);
    huv.setXY(10, 0, 0.02);
    huv.setXY(11, hwTiles, 0.02);
    mk(hwGeo, wallBoxMats, 0, (TOP + BED) / 2 - 0.25, 10.16);
  }
  const bed = mk(new THREE.PlaneGeometry(W * 2, LEN), new THREE.MeshStandardMaterial({ map: tex('mud_albedo_slimshi.jpg', { repeat: 1 }), roughness: 1, color: 0x7a7a60 }), 0, BED, Z_CENTER);
  bed.rotation.x = -Math.PI / 2;
  mk(uvScale(new THREE.BoxGeometry(2.4, 0.3, LEN), 1, LEN / 2.4), walkway, W + 0.3 + 1.2, TOP - 0.15, Z_CENTER);
  mk(uvScale(new THREE.BoxGeometry(12, 0.3, LEN), 1, LEN / 12), asphalt, W + 2.7 + 6, TOP - 0.2, Z_CENTER);
  // the far bank is a leftover lot between the channel and the blocks: beaten earth, weedy
  // patches, rubble and a few heaps, rising to a boundary wall rather than a green field
  const vergeH = (x, z) => {
    const away = smooth(0, 2.5, Math.max(0, -x - W - 0.3));
    return TOP - 0.08
      + (Math.max(0, fbm(x * 0.05, z * 0.05, 3)) * 0.9 + Math.max(0, fbm(x * 0.015 + 3, z * 0.015, 3)) * 2.2) * away
      + Math.max(0, -x - 30) * 0.05;
  };
  const verge = groundMaterial({ grassTint: 0xd8cdb0, rockSlope: 0.85, wetBand: 0.5, repeat: 0.3, dry: 1.0, macro: 0.8,
    warm: [1.05, 0.98, 0.78], cool: [0.92, 0.86, 0.7] });
  root.add(buildTerrain(vergeH, { x0: -150, z0: -LEN - 30, w: 150 - W - 0.3, h: LEN + 70, res: 2.2, material: verge }));
  // rubble and broken slabs dumped on the lot
  root.add(scanRocks(samplePoints(140, { x: -70, z: -LEN, w: 64, h: LEN + 40 }, (x, z, r) => {
    if (x > -W - 3) return null;
    if (fbm(x * 0.05 + 11, z * 0.05, 2) < 0.0) return null;
    return { y: vergeH(x, z) - 0.05, ry: r() * 6, s: (0.12 + r() * 0.3) * 2.2, sy: 0.4 + r() * 0.4 };
  }, rng), { kit: 'slabs', waterY: -10, moss: 0.1, grey: 0.25, tint: 0xd6d2c8, sink: 0.4, shadow: false }));
  // road markings
  const dash = new THREE.MeshBasicMaterial({ color: 0xd8d4c8 });
  for (let z = 8; z > -LEN + 10; z -= 9) { const d = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 3.5), dash); d.rotation.x = -Math.PI / 2; d.position.set(W + 8.7, TOP - 0.04, z); root.add(d); }
  // the kerb between walkway and carriageway, and a painted edge line
  mk(uvScale(new THREE.BoxGeometry(0.18, 0.42, LEN), 1, LEN / 2), walkway, W + 2.6, TOP - 0.12, Z_CENTER);
  { const ln = new THREE.Mesh(new THREE.PlaneGeometry(0.12, LEN), new THREE.MeshBasicMaterial({ color: 0xe8e4d8 }));
    ln.rotation.x = -Math.PI / 2; ln.position.set(W + 3.0, TOP - 0.045, Z_CENTER); root.add(ln); }
  const rail = PL.guardrail(LEN); rail.rotation.y = Math.PI / 2; rail.position.set(W + 2.6, TOP, Z_CENTER); root.add(rail);
  // utility poles down the near kerb, with the wires strung between them and a drop to each
  // block: the clutter overhead is half of what makes a street read as a street
  {
    const tops = [];
    const poles = new THREE.Group();
    for (let z = 10; z > -150; z -= 26) {
      const pole = PL.utilityPole({ height: 9.5, arms: 2 });
      pole.position.set(W + 2.35, TOP - 0.1, z);
      pole.rotation.y = Math.PI / 2 + (rng() - 0.5) * 0.06;
      poles.add(pole);
      tops.push(pole.userData.tops.map((v) => v.clone().applyEuler(pole.rotation).add(pole.position)));
    }
    root.add(P.bakeStatic(poles));         // the whole line of poles in a few draws
    const runs = [];
    for (let i = 0; i + 1 < tops.length; i++) for (let k = 0; k < tops[i].length; k++) runs.push([tops[i][k], tops[i + 1][k]]);
    // a service drop from every second pole across the channel to the lot
    for (let i = 0; i < tops.length; i += 2) runs.push([tops[i][1], new THREE.Vector3(-W - 6, TOP + 3.2, tops[i][1].z - 3)]);
    root.add(PL.wires(runs, { sag: 0.75 }));
  }
  // street lamps along the road, leaning over the water
  const lamps = [];
  for (let z = 4; z > -150; z -= 24) {
    const l = P.bakeStatic(P.streetLamp({ height: 6.5, intensity: 60 }));
    l.position.set(W + 2.9, TOP, z); l.rotation.y = Math.PI;
    root.add(l); lamps.push(l);
  }
  // the blocks across the canal, and a nearer row on the lot, built as one city so the
  // whole skyline is a handful of draws
  // the ground the blocks stand on: the lot on the left, a paved estate beyond the road
  const estateY = TOP - 0.12;
  {
    const pav = new THREE.MeshStandardMaterial({ map: tex('concrete_albedo_slimshi.jpg', { repeat: 40 }), normalMap: tex('concrete_normal_slimshi.jpg', { repeat: 40, srgb: false }), color: 0x9c988e, roughness: 0.9 });
    const est = buildTerrain(() => estateY, { x0: W + 14.6, z0: -LEN - 60, w: 300, h: LEN + 140, res: 20, material: pav });
    root.add(est);
  }
  root.add(PL.cityBackdrop({ n: 38, radius: 150, seed: 4, near: W + 2.8, ground: (x, z) => (x < -W ? vergeH(x, z) : estateY) }));
  root.add(createVistaHorizon('ditch', { center: [0, -60], innerRadius: 940, outerRadius: 1260, innerHeight: 330, outerHeight: 450, yOffset: -18, opacity: 1.0 }));
  // street trees along the left bank
  const stLeaf = tex('leaves_card_slimshi.png'); stLeaf.wrapS = stLeaf.wrapT = THREE.ClampToEdgeWrapping;
  const stPts = [];
  for (let z = 2; z > -150; z -= 11) {
    const tx = -W - 3.4 + (rng() - 0.5);
    const tz = z + (rng() - 0.5) * 3;
    stPts.push({ x: tx, y: vergeH(tx, tz) - 0.08, z: tz, ry: rng() * 6, s: 0.8 + rng() * 0.3 });
  }
  root.add(forest(broadleafTemplate(13, { height: 7, crown: 2.6, cards: 70 }), foliageMaterial(stLeaf, { sway: 0.18, translucency: 0.4 }), stPts));
  // weeds on both lips of the channel and on the verge
  const weedMat = foliageMaterial(null, { sway: 0.25, translucency: 0.3, vertexColors: true, roughness: 0.8 });
  const weed = bladeClump({ seed: 5, blades: 28, radius: 0.3, hMin: 0.3, hMax: 0.9, wBase: 0.01, lean: 0.6, segs: 4, green: [0.26, 0.32, 0.12], tip: [0.48, 0.5, 0.24], dryShare: 0.35 });
  const weeds = [];
  // weeds strictly on the earthen left verge (never sprouting through the right-side solid concrete walkway!)
  for (let i = 0; i < 200; i++) {
    const x = -(W + 0.95 + rng() * 6), z = 6 - rng() * 120;
    const wy0 = vergeH(x, z) - 0.04;
    weeds.push({ x, y: wy0, z, ry: rng() * 6, s: 0.6 + rng() * 0.8 });
  }
  // sparse aquatic sedges rooted in the silt well clear of both concrete canal walls
  for (let i = 0; i < 55; i++) weeds.push({ x: (rng() - 0.5) * (W - 1.25) * 2, y: BED, z: -12 - rng() * 98, ry: rng() * 6, s: 0.72 + rng() * 0.42, sy: 1.35 });
  root.add(scatterInstances(weed, weedMat.mat, weedMat.depth, weeds, { tint: 0.3 }));
  // Wild wetland reeds (`foliage_reed_plume_cutout`) along the earthen left verge & silt pockets
  {
    const { pair: ditchReed } = cutoutFoliagePair('foliage_reed_plume_cutout', {
      sway: 0.32, translucency: 0.42, color: 0xdcd8c0
    });
    const ditchReedPts = [];
    for (let i = 0; i < 42; i++) {
      const rx = -(W + 1.15 + rng() * 3.8), rz = 4 - rng() * 112;
      ditchReedPts.push({ x: rx, y: vergeH(rx, rz) - 0.06, z: rz, ry: rng() * 6, s: 0.68 + rng() * 0.45, sy: 0.85 + rng() * 0.4 });
    }
    root.add(scatterInstances(cardGeometry(1.25, 2.0, 3), ditchReed.mat, ditchReed.depth, ditchReedPts, { castShadow: false, tint: 0.25 }));
  }
  root.add(scatterCutoutCards('foliage_shore_wildflower_sedge_cutout', samplePoints(34, { x: -26, z: -124, w: 18, h: 118 }, (x, z, r) => {
    const y = vergeH(x, z);
    if (y < TOP - 0.16 || y > TOP + 1.8) return null;
    return { x, y: y - 0.03, z, ry: r() * 6, s: 0.62 + r() * 0.34, sy: 0.86 + r() * 0.24 };
  }, rng), { width: 1.20, height: 1.45, sway: 0.16, translucency: 0.44, color: 0xe3d9c2, tint: 0.18 }));
  // drains protruding cleanly from the inner face of the left concrete wall (x = -W + 0.04, zero Z-fighting)
  const trickles = [];
  for (const z of [-14, -46, -88]) {
    const pipe = PL.drainPipe();
    pipe.position.set(-W + 0.04, 0.55, z);
    pipe.rotation.y = Math.PI / 2;
    root.add(pipe);
    trickles.push(new THREE.Vector3(-W + 0.31, 0.45, z));
  }
  // dumped shopping cart grounded naturally on the silt bed (wheels/frame resting on BED, clear of walls)
  const cart = PL.shoppingCart();
  cart.rotation.set(0.06, 0.38, -0.11);
  cart.position.set(0.85, 0, -22);
  cart.updateMatrixWorld(true);
  {
    const cartBox = new THREE.Box3().setFromObject(cart);
    cart.position.y += (BED - 0.015) - cartBox.min.y;
    if (cartBox.max.x > W - 0.45) cart.position.x -= (cartBox.max.x - (W - 0.45));
    if (cartBox.min.x < -W + 0.45) cart.position.x += ((-W + 0.45) - cartBox.min.x);
  }
  root.add(cart);
  // the sign everyone ignores (set further right on the walkway so canal sightlines stay clean)
  const warn = P.sign('禁止钓鱼\nNO FISHING', { w: 0.7, h: 0.46, post: 0.9 });
  warn.position.set(W + 1.15, TOP, -5.8); warn.rotation.y = -0.48;
  root.add(warn);
  // water: exact channel width (W * 2 + 0.12) and length (LEN), aligned to Z_CENTER so zero overflow past walls
  const bedMap = bakeBed(h, { x: -10, z: -LEN + 10, w: 20, h: LEN + 20 }, 128, 0, 4.2);
  const water = createPond({ w: W * 2 + 0.12, h: LEN, seg: 128, deep: 0x142114, shallow: 0x344126, scum: 0x4a5a20, clarity: 0.28, murk: 0.92, wave: 0.5, bed: bedMap });
  water.mesh.position.z = Z_CENTER;
  root.add(water.mesh);
  // Floating scum patches strictly clamped inside [-(W - rPlane - 0.08), +(W - rPlane - 0.08)]
  const scum = new THREE.MeshStandardMaterial({ map: scumTexture(), transparent: true, depthWrite: false, roughness: 0.7 });
  const scumGroup = new THREE.Group();
  for (let i = 0; i < 26; i++) {
    const sw = 1.4 + rng() * 2.0, sh = 1.4 + rng() * 2.0;
    const rPlane = Math.max(sw, sh) * 0.5;
    const maxX = Math.max(0.05, W - rPlane - 0.08);
    const sx = clamp((rng() * 2 - 1) * maxX, -(W - rPlane - 0.08), W - rPlane - 0.08);
    const sz = clamp(-2.5 - rng() * 118, -LEN + 16 + rPlane, 7.5 - rPlane);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), scum);
    m.rotation.x = -Math.PI / 2;
    m.position.set(sx, 0.012, sz);
    scumGroup.add(m);
  }
  P.bakeStatic(scumGroup);
  scumGroup.children.forEach((m) => { m.renderOrder = 7; });
  root.add(scumGroup);
  /* Floating litter: strictly clamped within [-(W - 0.45), +(W - 0.45)] */
  const litter = [];
  {
    const kinds = ['bottle', 'can', 'bag', 'box'];
    const per = 7;
    const litMaxX = W - 0.45;
    for (const kind of kinds) {
      const src = P.litter(kind, rng);
      const im = new THREE.InstancedMesh(src.geometry, src.material, per);
      im.castShadow = false; im.receiveShadow = true;
      im.frustumCulled = false;
      root.add(im);
      for (let i = 0; i < per; i++) {
        const lx = clamp((rng() * 2 - 1) * litMaxX, -litMaxX, litMaxX);
        const lz = clamp(-3 - rng() * 100, -LEN + 16, 7.2);
        litter.push({ im, i, base: src.rotation.clone(), x: lx, z: lz, phase: rng() * 10, spin: rng() * 6.283 });
      }
    }
  }
  const litterObj = new THREE.Object3D();
  // Weathered wooden planks laid along the ditch lip under the angler's stool + bucket,
  // and an old jutting board stage supported by wall steel brackets, diagonal struts & silt pilings
  const BOARD_TOP = TOP + 0.036;
  const STAGE_Z = -11.5, STAGE_W = 1.16, STAGE_D = 0.92, STAGE_Y = 0.28;
  {
    const ditchBoardMat = new THREE.MeshStandardMaterial({ map: tex('wood_albedo_slimshi.jpg'), normalMap: tex('wood_normal_slimshi.jpg', { srgb: false }), color: 0xbca98e, roughness: 0.88 });
    applyOptionalCustomStem(ditchBoardMat, 'arch_weathered_boardwalk_planks', { repeat: [1.4, 3.4], srgb: true });
    applyCustomMap(ditchBoardMat, 'map', 'weathered_dock_wood_slimshi.jpg', { repeat: [1, 2] });
    applyLinearNormal(ditchBoardMat, 'arch_weathered_planks_normal_map', [1.4, 3.4], 0.88);
    // 4 planks right up to the canal lip [W + 0.06, W + 1.49] so stool & bucket sit 100% on the boards
    for (let i = 0; i < 4; i++) {
      const bd = P.shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.036, 1.85), ditchBoardMat));
      bd.position.set(W + 0.235 + i * 0.36, TOP + 0.018, 0.55);
      bd.rotation.y = (rng() - 0.5) * 0.018;
      root.add(bd);
    }
    const stageGrp = new THREE.Group();
    const oldStage = P.shadowed(new THREE.Mesh(new THREE.BoxGeometry(STAGE_W, 0.05, STAGE_D), ditchBoardMat));
    oldStage.position.set(W - STAGE_W * 0.5, STAGE_Y, STAGE_Z);
    oldStage.rotation.set(0.012, 0, -0.02);
    stageGrp.add(oldStage);

    const rustMat = new THREE.MeshStandardMaterial({ color: 0x56463c, roughness: 0.82, metalness: 0.55 });
    const braceUp = new THREE.Vector3(0, 1, 0);
    for (const sz of [-0.34, 0.34]) {
      const bz = STAGE_Z + sz;
      // Rusted vertical steel wall cleat bolted flush against inner face of right wall (x = W)
      const cleat = P.shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.54, 0.075), rustMat));
      cleat.position.set(W - 0.013, STAGE_Y - 0.22, bz);
      stageGrp.add(cleat);
      // Horizontal timber bearer under the deck board
      const bearer = P.shadowed(new THREE.Mesh(new THREE.BoxGeometry(STAGE_W - 0.04, 0.048, 0.065), ditchBoardMat));
      bearer.position.set(W - STAGE_W * 0.5, STAGE_Y - 0.046, bz);
      bearer.rotation.z = -0.02;
      stageGrp.add(bearer);
      // 45° diagonal timber/steel strut from wall cleat up to outer bearer
      const pA = new THREE.Vector3(W - 0.02, STAGE_Y - 0.44, bz);
      const pB = new THREE.Vector3(W - 0.88, STAGE_Y - 0.055, bz);
      const bDir = new THREE.Vector3().subVectors(pB, pA);
      const bLen = bDir.length();
      const strut = P.shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.045, bLen, 0.055), rustMat));
      strut.position.copy(pA).addScaledVector(bDir, 0.5);
      strut.quaternion.setFromUnitVectors(braceUp, bDir.normalize());
      stageGrp.add(strut);
      // Weathered timber piling (`pier_pilings_barnacle_timber`) driven into the silt bed supporting the outer end
      const pileTop = STAGE_Y - 0.045;
      const pileBot = BED - 0.08;
      const pile = P.shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, pileTop - pileBot, 14), barnacleTimberPilingMaterial(1.2)));
      pile.position.set(W - STAGE_W + 0.14, (pileTop + pileBot) * 0.5, bz);
      stageGrp.add(pile);
    }
    root.add(P.bakeStatic(stageGrp));
  }
  // Folding X-stool on the wooden boards: exact geometry so rubber foot bars sit flush at y = 0 (BOARD_TOP)
  const stool = new THREE.Group();
  {
    const frameMat = P.metal(0x888c90);
    const capMat = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.88 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x2b3a5a, roughness: 0.8 });
    const footR = 0.013, topY = 0.402, zSpan = 0.135;
    const seat = P.shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.028, 0.32), seatMat));
    seat.position.y = topY + 0.014;
    stool.add(seat);
    // Bottom rubber-capped foot bars (center at y = footR so bottom touches y = 0.000 exactly) & top rails
    for (const sz of [-zSpan, zSpan]) {
      const footBar = P.shadowed(new THREE.Mesh(new THREE.CylinderGeometry(footR, footR, 0.37, 10), capMat));
      footBar.rotation.z = Math.PI / 2;
      footBar.position.set(0, footR, sz);
      stool.add(footBar);
      const topBar = P.shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.38, 10), frameMat));
      topBar.rotation.z = Math.PI / 2;
      topBar.position.set(0, topY, sz);
      stool.add(topBar);
    }
    // Crossed diagonal steel legs connecting y = footR to y = topY
    const dyLeg = topY - footR, dzLeg = zSpan * 2;
    const legLen = Math.hypot(dyLeg, dzLeg);
    const legTilt = Math.atan2(dzLeg, dyLeg);
    const legMidY = (footR + topY) * 0.5;
    for (const sx of [-0.168, 0.168]) {
      for (const dirSgn of [-1, 1]) {
        const leg = P.shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0105, legLen, 8), frameMat));
        leg.position.set(sx + dirSgn * 0.008, legMidY, 0);
        leg.rotation.x = dirSgn * legTilt;
        stool.add(leg);
      }
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.036, 8), frameMat);
      pin.rotation.z = Math.PI / 2;
      pin.position.set(sx, legMidY, 0);
      stool.add(pin);
    }
  }
  stool.position.set(W + 0.32, BOARD_TOP, 0.64);
  root.add(stool);

  // Plastic bucket with solid bottom resting flush on BOARD_TOP beside/behind the angler
  const bucket = new THREE.Group();
  {
    const bMat = P.plastic(0xd8643a, 0.6);
    bMat.side = THREE.DoubleSide;
    const bWall = P.shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.30, 20, 1, true), bMat));
    bWall.position.y = 0.15;
    const bBase = P.shadowed(new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), bMat));
    bBase.rotation.x = -Math.PI / 2;
    bBase.position.y = 0.002;
    const bRim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.008, 8, 24), bMat);
    bRim.rotation.x = Math.PI / 2;
    bRim.position.y = 0.30;
    bucket.add(bWall, bBase, bRim);
  }
  bucket.position.set(W + 0.88, BOARD_TOP, 0.84);
  root.add(bucket);

  // Invisible analytical + 3D collider group for both concrete canal lips so fishing line drapes smoothly over wall tops
  const wallLipCollider = new THREE.Group();
  for (const sgn of [-1, 1]) {
    const cm = new THREE.Mesh(new THREE.BoxGeometry(0.32, TOP - BED + 0.5, LEN));
    cm.position.set(sgn * (W + 0.16), (TOP + BED) / 2 - 0.25, Z_CENTER);
    wallLipCollider.add(cm);
  }
  wallLipCollider.updateMatrixWorld(true);

  const angler = new THREE.Vector3(W + 0.16, BOARD_TOP + 0.96, 0.5);
  const spot = {
    id: 'ditch', root, water, heightFn: h, angler, look: new THREE.Vector3(-0.68, -0.22, -1).normalize(), shoreZ: 0,
    channelHalfW: W,
    wallLipCollider,
    wallLip: { halfW: W, topY: TOP, zMin: -LEN + 10, zMax: 10 },
    cast: { minDist: 2.5, maxDist: 26 },
    fishZone: (x, z) => Math.abs(x) < W - 0.32 && z < -0.2 && z > -LEN + 14,
    depthAt: (x, z) => (Math.abs(x) < W && z <= 10 && z >= -LEN + 10 ? -BED : 0),
    solidTopAt(x, z) {
      // Wooden boards under angler's stool & bucket
      if (x >= W + 0.05 && x <= W + 1.50 && z >= -0.38 && z <= 1.48) return BOARD_TOP + 0.012;
      // Right concrete wall lip, walkway & road
      if (x >= W - 0.08) {
        if (x < W) {
          const u = (x - (W - 0.08)) / 0.08;
          return TOP - 0.06 * (1 - u) * (1 - u) + 0.018;
        }
        return TOP + 0.018;
      }
      // Left concrete wall lip & verge
      if (x <= -W + 0.08) {
        if (x > -W) {
          const u = ((-W + 0.08) - x) / 0.08;
          return TOP - 0.06 * (1 - u) * (1 - u) + 0.018;
        }
        return x >= -W - 0.32 ? TOP + 0.018 : vergeH(x, z) + 0.015;
      }
      // Old jutting board stage on right wall
      if (x >= W - STAGE_W - 0.02 && x <= W && Math.abs(z - STAGE_Z) <= STAGE_D * 0.5 + 0.02) {
        return STAGE_Y + 0.032;
      }
      return -Infinity;
    },
    clampInWater(p, margin = 0.25) {
      const mx = clamp(margin, 0.08, W - 0.25);
      const mz = Math.max(0.08, margin);
      p.x = clamp(p.x, -W + mx, W - mx);
      p.z = clamp(p.z, -LEN + 14 + mz, 8 - mz);
      // Prevent surface floats/lures from clipping into the jutting wooden stage plank
      if ((p.y == null || p.y > -0.15) && p.x > W - STAGE_W - mx * 0.6 && Math.abs(p.z - STAGE_Z) < STAGE_D * 0.5 + mx * 0.6) {
        pushOutBoxXZ(p, W - STAGE_W * 0.5, STAGE_Z, STAGE_W * 0.5 + mx * 0.6, STAGE_D * 0.5 + mx * 0.6, 0);
        p.x = clamp(p.x, -W + mx, W - mx);
      }
      return p;
    },
    defaults: { time: 'dusk', weather: 'cloudy' }, fog: makeFog(0x6e6a7a, 0.004, 0.06),
    setNight(n) {
      const on = clamp((n - 0.15) * 2, 0, 1);
      for (const l of lamps) { l.userData.light.intensity = 60 * on; l.userData.bulb.material.color.setRGB(6 * on + 0.3, 4 * on + 0.3, 1.5 * on + 0.3); }
      root.traverse((o) => { if (o.userData.windows) o.material.emissiveIntensity = 0.9 * on; });
    },
    update(dt, t) {
      if (Math.random() < dt * 25) { const tr = trickles[(Math.random() * trickles.length) | 0]; ctx.fx && ctx.fx.drip(tr.x, tr.y, tr.z, 1); }
      if (Math.random() < dt * 4) { const tr = trickles[(Math.random() * trickles.length) | 0]; water.addRipple(tr.x + 0.3, tr.z, 0.25); }
      const litMaxX = W - 0.45;
      for (const l of litter) {
        l.z = clamp(l.z + Math.sin(t * 0.1 + l.phase) * 0.002, -LEN + 16, 7.5);
        l.x = clamp(l.x, -litMaxX, litMaxX);
        l.spin += dt * 0.02;
        litterObj.position.set(l.x, Math.sin(t * 0.8 + l.phase) * 0.01, l.z);
        litterObj.rotation.set(l.base.x, l.base.y + l.spin, l.base.z);
        litterObj.updateMatrix();
        l.im.setMatrixAt(l.i, litterObj.matrix);
      }
      for (const l of litter) l.im.instanceMatrix.needsUpdate = true;
    },
    dispose() {}
  };
  populateSpotStructures(spot, {
    water,
    seed: 31,
    spawnCount: 2,
    landmarks: [
      { type: 'snag', kind: 'snag', x: 0.85, z: -22, r: 1.7, zh: '沉沟超市推车', en: 'Dumped shopping cart' },
      { type: 'piling', kind: 'piling', x: W - 0.58, z: STAGE_Z, r: 1.5, zh: '旧木挑板桩', en: 'Old ditch plank pilings' },
      { type: 'reef', kind: 'rocks', x: -W + 0.55, z: -14, r: 1.4, zh: '排污口碎石坎', en: 'Drain outfall rubble' }
    ]
  });
  return spot;
}

/* ---------- Juyuan Villa (聚源山庄) ---------- */

export function buildVilla(ctx) {
  const root = new THREE.Group();
  const rng = seeded(23);
  const q = quality(ctx);
  const cx = 0, cz = -18, rx = 24, rz = 15;
  const h = (x, z) => {
    const dx = (x - cx) / rx, dz = (z - cz) / rz;
    const a = Math.atan2(dz, dx);
    const r = Math.hypot(dx, dz) / (1 + Math.sin(a * 3 + 1) * 0.08 + Math.sin(a * 5) * 0.04);
    if (r < 1) {
      const t = 1 - r;
      const shelf = 0.24 + 0.90 * smooth(0.03, 0.14, t);
      const bowl = 1.35 * smooth(0.10, 0.40, t);
      const pit = 0.82 * smooth(0.32, 0.90, t);
      return -(shelf + bowl + pit);
    }
    return 0.35 + smooth(0, 0.05, r - 1) * 0.15 + Math.max(0, fbm(x * 0.03, z * 0.03, 3)) * 2 * smooth(0.6, 1.6, r - 1);
  };
  const VX = 96, VZ0 = -124, VZ1 = 46;         // the detailed garden patch
  root.add(buildTerrain(h, { x0: -VX, z0: VZ0, w: VX * 2, h: VZ1 - VZ0, res: 0.9, material: bindRiverbedMap(groundMaterial({
    rockSlope: 0.5, wetBand: 0.14, repeat: 0.5, macro: 0.8,
    warm: [1.04, 1.02, 0.84], cool: [0.8, 0.9, 0.74]
  })) }));
  // the hills the villa was built under: forested, with a layered ridge line behind them
  {
    // the land beyond the garden: it must agree with the garden's own ground where they meet,
    // then climb away, or the pond ends up buried under a hill
    const far = terrainFn((x, z) => {
      const d = Math.hypot(x, z + 55);
      const out = Math.max(0, d - 95);
      const inner = h(x, z);
      const t = smooth(80, 100, d);
      return { y: inner * (1 - t) + (1.0 + Math.pow(out, 1.08) * 0.45) * t, relief: (10 + out * 0.7) * t, rough: 0.5 * t };
    }, { seed: 21.1, relief: 1, gully: 0.8 });
    // under the garden patch the outer mesh drops out of sight, so the two never z-fight
    const farOut = (x, z) => ((x > -VX + 3 && x < VX - 3 && z > VZ0 + 3 && z < VZ1 - 3) ? -60 : far(x, z));
    root.add(gradedTerrain(farOut, { cx: 0, cz: -55, half: 1100, growth: 0.05, centreRes: 6,
      material: groundMaterial({ rockSlope: 0.62, wetBand: 0.5, repeat: 0.18, rockTop: 210, macro: 0.9, grassTint: 0xe6ecd4,
        warm: [1.0, 0.98, 0.8], cool: [0.72, 0.84, 0.7] }) }));
    const pineMap2 = tex('pine_card_slimshi.png'); pineMap2.wrapS = pineMap2.wrapT = THREE.ClampToEdgeWrapping;
    const leafMap2 = tex('leaves_card_slimshi.png'); leafMap2.wrapS = leafMap2.wrapT = THREE.ClampToEdgeWrapping;
    root.add(mixedForest({
      heightFn: far, rng, eye: { x: 0, z: -2 }, nearR: 60, shadowR: 0,
      area: { x: -900, z: -1000, w: 1800, h: 1200 }, count: Math.round(42000 * Math.max(0.4, q.grass)),
      density: (x, z) => {
        const d = Math.hypot(x, z + 55);
        if (d < 105) return 0;                       // the garden and its wall own the inside
        const y = far(x, z);
        if (y < 3 || y > 200) return 0;
        return smooth(0.1, 0.5, fbm(x * 0.006 + 2, z * 0.006, 4) + 0.35) * (1 - smooth(150, 200, y));
      },
      species: [
        { key: 'vl-p', tpl: pineTemplate(19, { height: 13 }), mat: foliageMaterial(pineMap2, { sway: 0.1, translucency: 0.2, color: 0xa8bcae , leaf: 'evergreen' }), leafMap: pineMap2, leafColor: 0xa8bcae, s: [0.8, 1.5], weight: (x, z, y) => 0.6 + smooth(10, 80, y) },
        { key: 'vl-b', tpl: broadleafTemplate(33, { height: 9, crown: 3.6, cards: 60 }), mat: foliageMaterial(leafMap2, { sway: 0.16, translucency: 0.4, color: 0xbcc8a4 }), leafMap: leafMap2, leafColor: 0xbcc8a4, s: [0.8, 1.4], weight: (x, z, y) => 1.1 - smooth(20, 120, y) }
      ]
    }));
  }
  root.add(farRidges({ radius: 1700, height: 235, color: 0x47594f, fogColor: 0xd0cdc0, seed: 9, center: [0, -60], layers: 3, jag: 0.85 }));
  root.add(createVistaHorizon('villa', { center: [0, -55], innerRadius: 1060, outerRadius: 1350, innerHeight: 370, outerHeight: 490, yOffset: -22 }));
  const bed = bakeBed(h, { x: -40, z: -50, w: 80, h: 64 }, 192, 0, 3.8);
  const water = createPond({ size: 300, deep: 0x0a241f, shallow: 0x3d6753, clarity: 0.70, murk: 0.22, wave: 0.45, bed });
  root.add(water.mesh);
  // stone edging & chiseled mossy bluestone water-edge curb collar around the Jiangnan pond
  const edge = [];
  const villaCurbs = [];
  for (let i = 0; i < 140; i++) {
    const a = (i / 140) * Math.PI * 2;
    const R = 1 + Math.sin(a * 3 + 1) * 0.08 + Math.sin(a * 5) * 0.04;
    const x = cx + Math.cos(a) * rx * R * 1.01, z = cz + Math.sin(a) * rz * R * 1.01;
    if (z > -4 && Math.abs(x) < 2.5) continue;      // the deck goes here
    edge.push({ x, y: 0.05, z, ry: rng() * 6, s: 0.35 + rng() * 0.3 });
    if (i % 2 === 0) {
      const aNext = ((i + 1) / 140) * Math.PI * 2;
      const RNext = 1 + Math.sin(aNext * 3 + 1) * 0.08 + Math.sin(aNext * 5) * 0.04;
      const tx = Math.cos(aNext) * rx * RNext - Math.cos(a) * rx * R;
      const tz = Math.sin(aNext) * rz * RNext - Math.sin(a) * rz * R;
      villaCurbs.push({
        x: cx + Math.cos(a) * rx * R * 1.005,
        y: 0.09,
        z: cz + Math.sin(a) * rz * R * 1.005,
        ry: Math.atan2(-tz, tx),
        len: 1.06,
        h: 0.34,
        d: 0.36
      });
    }
  }
  // Framing bluestone abutment curbs right beside the angler's timber deck shoreZ = -2.3
  for (const sx of [-1.52, 1.52]) {
    villaCurbs.push({ x: sx, y: 0.14, z: -2.32, ry: sx * 0.08, len: 0.88, h: 0.36, d: 0.38 });
  }
  root.add(scanRocks(edge.map((p) => ({ ...p, s: p.s * 2.4 })), { kit: 'slabs', waterY: 0, wet: 0.15, moss: 0.25 }));
  root.add(buildBluestoneCurbBlocks(villaCurbs));
  // the deck where you sit
  const swim = PL.fishingPlatform({ shoreZ: -2.3, height: 0.42, width: 2.2, depth: 2.8 });
  root.add(swim.group);
  // the deck where you sit: angler stands right at the front water edge (swim.front + 0.25),
  // with the seat box tucked neatly on his right-rear flank
  swim.box.position.set(0.76, swim.box.position.y, swim.front + 0.62); swim.box.rotation.y = -0.3;
  const pav = PL.pavilion(); pav.position.set(9, 0.3, -38); pav.rotation.y = 0.2; root.add(pav);
  const br = PL.archBridge({ span: 7, width: 2.2, rise: 1.8 }); br.position.set(-23.5, -0.2, -18); br.rotation.y = Math.PI / 2; root.add(br);
  for (const [x, z, r, L] of [[0, -58, 0, 120], [-56, -20, Math.PI / 2, 90], [56, -20, Math.PI / 2, 90]]) {
    // the wall follows the ground: sample along its length and sink it to the lowest point
    let lo = 1e9;
    for (let t = -0.5; t <= 0.5; t += 0.05) {
      const wx = x + (r ? 0 : L * t), wz = z + (r ? L * t : 0);
      lo = Math.min(lo, h(wx, wz));
    }
    const w = patchJiangnanArchitecture(PL.gardenWall(L, 2.8)); w.position.set(x, lo - 0.25, z); w.rotation.y = r; root.add(w);
  }
  addCourtyardStonePath(root, h, [[-0.4, -1.4], [-2.4, -6.0], [-6.8, -11.8], [-11.4, -16.2], [-18.4, -18.0]], { width: 1.45, lift: 0.040 });
  addCourtyardStonePath(root, h, [[1.6, -2.2], [4.8, -7.6], [7.6, -15.0], [8.8, -24.0], [9.2, -34.2]], { width: 1.25, lift: 0.040 });
  for (const [x, z, sd] of [[-14, -40, 1], [24, -36, 2], [30, -6, 3], [-30, -6, 4], [-8, -44, 5]]) {
    const b = upgradeBambooGroveCutout(PL.bamboo(sd, 11), sd);
    b.position.set(x, h(x, z), z);
    root.add(b);
  }
  for (const [x, z, sd, s] of [[18, -2, 1, 1.4], [-6, -36, 2, 1.1], [-20, -33, 3, 1.3]]) { const g = PL.gardenRock(sd, s); g.position.set(x, h(x, z), z); root.add(g); }
  // Weathered timber bridge & pavilion pond pilings (`pier_pilings_barnacle_timber`)
  root.add(buildBarnaclePilingCluster([
    { x: -21.2, z: -16.4, botY: h(-21.2, -16.4) - 0.25, topY: 0.48, r: 0.10 },
    { x: -21.2, z: -19.6, botY: h(-21.2, -19.6) - 0.25, topY: 0.48, r: 0.10 },
    { x: 6.4, z: -35.8, botY: h(6.4, -35.8) - 0.25, topY: 0.44, r: 0.10 },
    { x: 11.6, z: -35.8, botY: h(11.6, -35.8) - 0.25, topY: 0.44, r: 0.10 }
  ], { lashing: true }));
  // maples in autumn colour and willows over the water
  const autumnMap = tex('leaves_autumn_card_slimshi.png'); autumnMap.wrapS = autumnMap.wrapT = THREE.ClampToEdgeWrapping;
  const maple = foliageMaterial(autumnMap, { sway: 0.15, translucency: 0.6 });
  root.add(forest(broadleafTemplate(7, { height: 6, crown: 2.6 }), maple, [
    { x: 20, y: h(20, -30), z: -30, ry: 1, s: 1 }, { x: -26, y: h(-26, -36), z: -36, ry: 2, s: 1.1 }, { x: 34, y: h(34, -20), z: -20, ry: 3, s: 0.9 }, { x: -40, y: h(-40, -12), z: -12, ry: 4, s: 1.2 }
  ]));
  const { pair: villaWillowLeaf } = cutoutFoliagePair('foliage_willow_branch_cutout', {
    sway: 0.5, translucency: 0.5, hang: true, color: 0xdce8ca
  });
  root.add(forest(willowTemplate(5), villaWillowLeaf, [
    { x: -9, y: h(-9, -2.4), z: -2.4, ry: 0.5, s: 1.1 }, { x: 27, y: h(27, -14), z: -14, ry: 2, s: 1.0 }
  ]));
  weedBeds(root, h, { x: -24, z: -34, w: 48, h: 32 }, { count: 260, minDepth: 0.55, maxDepth: 2, seed: 95, exclude: (x, z) => Math.abs(x) < 3.4 && z > -9.2 });
  // lily pads and lotus on the east side
  const pads = samplePoints(90, { x: 8, z: -30, w: 14, h: 18 }, (x, z, r) => (h(x, z) < -0.5 ? { y: 0.012, ry: r() * 6, s: 0.6 + r() * 0.7 } : null), rng);
  root.add(mountLotusPadCutout(lilyPads(pads)));
  for (let i = 0; i < 9; i++) { const p = pads[(i * 7) % pads.length]; const f = P.bakeStatic(lotusFlower(i % 2 ? 0xf3b4c4 : 0xf8eef0)); f.position.set(p.x, 0.04, p.z); root.add(f); }
  root.add(scatterCutoutCards('foliage_lotus_blossom_petals_cutout', pads.filter((_, i) => i % 10 === 0).map((p, i) => ({
    x: p.x + (i % 2 ? 0.10 : -0.10), y: 0.078, z: p.z + (i % 3 ? 0.08 : -0.08), ry: i * 0.82, s: 0.72 + (i % 4) * 0.08
  })), { width: 1.10, height: 1.05, sway: 0.16, translucency: 0.50, color: 0xf9e7ef, tint: 0.10 }));
  root.add(scatterCutoutCards('foliage_shore_wildflower_sedge_cutout', samplePoints(26, { x: -26, z: -18, w: 52, h: 28 }, (x, z, r) => {
    const y = h(x, z);
    if (y < 0.22 || y > 1.4) return null;
    if (Math.hypot(x, z + 18) < 4.5) return null;
    return { x, y: y - 0.02, z, ry: r() * 6, s: 0.62 + r() * 0.38, sy: 0.85 + r() * 0.28 };
  }, rng), { width: 1.35, height: 1.48, sway: 0.18, translucency: 0.45, color: 0xe4dcc6, tint: 0.20 }));
  // stone lanterns-on-posts along the path, lit at dusk
  const lamps = [];
  {
    // the posts are one mesh: six identical cylinders is six draw calls for nothing
    const posts = new THREE.Group();
    const postM = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.6 });
    for (const [x, z] of [[-4, 0.5], [4, 0.5], [-12, -2], [12, -3], [16, -32], [2, -34]]) {
      const post = P.shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.6, 8), postM));
      post.position.set(x, h(x, z) + 0.8, z); posts.add(post);
      const l = P.lantern(); l.position.set(x, h(x, z) + 1.85, z); tagHangWind(l); root.add(l); lamps.push(l);
    }
    root.add(P.bakeStatic(posts));
  }
  lamps.push(...pav.userData.lamps);
  for (const l of lamps) tagHangWind(l);
  // the stone lanterns: merged per lantern (the lit panel keeps itself out of the merge)
  for (const [x, z, r] of [[-6.5, -0.5, 0.3], [7, -0.8, -0.4], [14, -36, 2.5]]) { const sl = P.bakeStatic(PL.stoneLantern()); sl.position.set(x, h(x, z), z); sl.rotation.y = r; root.add(sl); }
  const steps = [];
  for (let i = 0; i < 7; i++) steps.push({ x: -16 - i * 0.9, y: 0.06, z: -5 - Math.sin(i) * 0.6, ry: i, s: 0.38 });
  root.add(scanRocks(steps.map((p) => ({ ...p, s: p.s * 2.2, sy: 0.6 })), { kit: 'slabs', waterY: -1, moss: 0.1, sink: 0.3 }));
  // grass on the lawns
  const grassBlade = foliageMaterial(null, { sway: 0.15, translucency: 0.3, vertexColors: true, roughness: 0.8 });
  const gc = bladeClump({ seed: 41, blades: 30, radius: 0.22, hMin: 0.1, hMax: 0.28, wBase: 0.006, lean: 0.4, segs: 3, green: [0.24, 0.36, 0.14], tip: [0.4, 0.5, 0.2] });
  const gp = samplePoints(Math.round(3500 * q.grass), { x: -45, z: -55, w: 90, h: 60 }, (x, z, r) => { const y = h(x, z); return y > 0.3 ? { y: y - 0.02, ry: r() * 6, s: 0.8 + r() * 0.6 } : null; }, rng);
  root.add(scatterInstances(gc, grassBlade.mat, grassBlade.depth, gp, { castShadow: false, tint: 0.28 }));
  // koi you can see from the deck
  const koi = swimmers(root, ['koi', 'koi', 'goldenkoi', 'koi', 'carp'], 7, (ph, r, w) => [cx + Math.cos(ph + w) * rx * (0.35 + r * 0.45), cz + Math.sin(ph * 1.3 + w) * rz * (0.35 + r * 0.4)], { depth: 0.35, scale: [0.45, 0.75], speed: 0.8 });
  const angler = new THREE.Vector3(0, swim.seatY + 0.95, swim.front + 0.25);
  const villaDeckTop = swim.seatY - 0.44 + 0.024;
  const villaRimRadius = (ang) => {
    const wob = 1 + Math.sin(ang * 3 + 1) * 0.08 + Math.sin(ang * 5) * 0.04;
    const ux = Math.cos(ang), uz = Math.sin(ang);
    // Exact shoreline distance minus the inward protrusion (~0.66 m) of the stone edging slabs
    return wob / Math.hypot(ux / rx, uz / rz) - 0.66;
  };
  const spot = {
    id: 'villa', root, water, heightFn: h, life2: { ducks: 2, duckKind: 'mandarin', leaves: 24 }, angler, look: new THREE.Vector3(0.05, -0.12, -1).normalize(), swim, shoreZ: -2.3,
    cast: { minDist: 4, maxDist: 22 }, fishZone: (x, z) => h(x, z) < -0.5, depthAt: (x, z) => Math.max(0, -h(x, z)),
    solidTopAt(x, z) {
      if (Math.abs(x) < 1.18 && z >= swim.front - 0.05 && z <= swim.front + 2.88) return villaDeckTop + 0.015;
      if (h(x, z) >= -0.05) return Math.max(h(x, z), 0.22);
      return -Infinity;
    },
    clampInWater(p, margin = 0.25) {
      const m = clamp(margin, 0.08, 1.8);
      // 1) Clamp strictly inside the scalloped stone pond wall
      const dx = p.x - cx, dz = p.z - cz;
      const d = Math.hypot(dx, dz);
      const ang = Math.atan2(dz, dx);
      const maxD = Math.max(2.5, villaRimRadius(ang) - m);
      if (d > maxD && d > 1e-4) {
        p.x = cx + (dx / d) * maxD;
        p.z = cz + (dz / d) * maxD;
      }
      // 2) Keep clear of the angler's timber deck, west stone arch bridge piers & north pavilion base
      if (Math.abs(p.x) < 1.2 + m && p.z > swim.front - m) {
        pushOutBoxXZ(p, 0, swim.front + 1.4, 1.2 + m, 1.4 + m, -1);
      }
      if (p.x < -20.8 + m && Math.abs(p.z - (-18)) < 4.1 + m) {
        p.x = -20.8 + m;
      }
      pushOutCircleXZ(p, 9, -38, 4.1 + m, -0.2, 1);
      pushOutCircleXZ(p, -6, -36, 1.85 + m, 0.2, 1);
      // Re-verify scalloped stone wall after obstacle push
      const dx2 = p.x - cx, dz2 = p.z - cz, d2 = Math.hypot(dx2, dz2);
      const maxD2 = Math.max(2.5, villaRimRadius(Math.atan2(dz2, dx2)) - m);
      if (d2 > maxD2 && d2 > 1e-4) {
        p.x = cx + (dx2 / d2) * maxD2;
        p.z = cz + (dz2 / d2) * maxD2;
      }
      return p;
    },
    defaults: { time: 'golden', weather: 'clear' }, fog: makeFog(0xd6c0a0, 0.002, 0.07),
    setNight(n) { const on = 0.4 + clamp(n * 2, 0, 1) * 1.6; for (const l of lamps) { l.userData.light.intensity = 2.2 * on; l.children[0].material.emissiveIntensity = 0.6 + on; } },
    update(dt, t) { koi(dt, t); },
    dispose() {}
  };
  populateSpotStructures(spot, {
    water,
    seed: 41,
    spawnCount: 2,
    landmarks: [
      { type: 'piling', kind: 'piling', x: -21.5, z: -18, r: 3.4, zh: '石拱桥桩', en: 'Arch bridge abutment' },
      { type: 'weeds', kind: 'weeds', x: 14, z: -21, r: 6.2, zh: '东侧睡莲梗区', en: 'East lotus stem bed' },
      { type: 'reef', kind: 'rocks', x: -6, z: -34, r: 2.6, zh: '叠石暗礁', en: 'Garden rockery reef' }
    ]
  });
  return spot;
}

/* ---------- Surge pond (Surge 鱼塘) ---------- */

export function buildSurge(ctx) {
  const root = new THREE.Group();
  const rng = seeded(37);
  const q = quality(ctx);
  const cx = 0, cz = -60, rx = 90, rz = 58;
  // the pond sits in a shallow bowl of farmland with wooded hills behind it; the far side
  // climbs into a low ridge, and a lane runs along the bank behind the fence
  const base = (x, z) => {
    const dx = (x - cx) / rx, dz = (z - cz) / rz;
    const r = Math.hypot(dx, dz) / (1 + fbm(Math.atan2(dz, dx) * 1.5, 2, 2) * 0.1);
    if (r < 1) {
      const t = 1 - r;
      return { y: -0.5 - 8.1 * smooth(0.0, 0.28, t) - 1.25 * smooth(0.22, 0.90, t), relief: 0, rough: 0 };
    }
    const t = r - 1;
    const near = dz > 0.25;
    const lip = 1.4 * smooth(0, 0.03, t);
    const field = (near ? 3 : 7) * smooth(0.03, 0.8, t) + (near ? 2 : 5) * t;
    const hill = (near ? 16 : 52) * smooth(0.35, 3.2, t);
    const relief = (near ? 5 : 18) * smooth(0.06, 0.9, t) + (near ? 10 : 34) * smooth(0.8, 3.4, t);
    return { y: lip + field + hill, relief, rough: 0.3 * smooth(0.03, 0.4, t) };
  };
  const h = terrainFn(base, { seed: 9.3, relief: 1, gully: 0.8 });
  const shoreZ0 = findShore(h, 0, -30, 20);
  const woods = forestMask(h, [-900, -900, 1800, 1800], { res: 256, water: 0.3, seed: 6.1 });
  root.add(gradedTerrain(h, {
    cx: 0, cz: shoreZ0, half: 1200, growth: 0.03, centreRes: 0.45,
    material: groundMaterial({
      rockSlope: 0.66, wetBand: 0.45, repeat: 0.22, rockTop: 150, forest: woods, dry: 0.1,
      warm: [1.04, 1.0, 0.8], cool: [0.76, 0.86, 0.7]
    })
  }));
  root.add(farRidges({ radius: 1700, height: 220, color: 0x45544e, fogColor: 0xbfc8cc, seed: 13, center: [0, shoreZ0], layers: 2, jag: 0.92 }));
  root.add(createVistaHorizon('surge', { center: [0, shoreZ0], innerRadius: 1120, outerRadius: 1370, innerHeight: 370, outerHeight: 490, yOffset: -22 }));
  const bed = bakeBed(h, { x: -100, z: -125, w: 200, h: 135 }, 256, 0, 10.0);
  const water = createPond({ size: 700, deep: 0x08181d, shallow: 0x35524a, clarity: 0.72, murk: 0.30, wave: 1.0, bed });
  root.add(water.mesh);
  const shoreZ = findShore(h, 0, -30, 20);
  weedBeds(root, h, { x: -60, z: shoreZ - 50, w: 120, h: 48 }, { count: 500, seed: 93, exclude: (x, z) => Math.abs(x) < 3.2 && z > shoreZ - 7.5 });
  const swim = PL.fishingPlatform({ shoreZ, height: Math.max(0.3, h(0, shoreZ + 1) + 0.06) });
  root.add(swim.group);
  const fence = PL.chainFence(60, 2.2); fence.position.set(0, h(0, shoreZ + 5) - 0.12, shoreZ + 5); root.add(fence);
  const s1 = P.sign('Surge 鱼塘\n私人水域', { w: 1.6, h: 0.9, post: 1.2, bg: '#1f2a2e', fg: '#e8e2d0', border: '#c9a050', font: '700 64px "PingFang SC","Microsoft YaHei",sans-serif' });
  s1.position.set(-3.2, h(-3.2, shoreZ + 4.6), shoreZ + 4.6); s1.rotation.y = Math.PI + 0.3; root.add(s1);
  const s2 = P.sign('百斤巨物出没\n小心断线', { w: 1.3, h: 0.7, post: 1.0 });
  s2.position.set(4.5, h(4.5, shoreZ + 1.5), shoreZ + 1.5); s2.rotation.y = -0.4; root.add(s2);
  for (const [x, z, sd] of [[-30, shoreZ + 2, 1], [42, -20, 2], [-70, -40, 3], [60, -105, 4], [-20, -118, 5]]) { const t = PL.deadTree(sd); t.position.set(x, h(x, z) - 0.1, z); t.scale.setScalar(1.2 + rng()); root.add(t); }
  const reedMat = foliageMaterial(null, { sway: 0.3, translucency: 0.25, vertexColors: true, roughness: 0.7 });
  const reedGeo = bladeClump({ seed: 61, blades: 22, radius: 0.35, hMin: 1.3, hMax: 2.4, wBase: 0.018, plumes: 3, lean: 0.25, dryShare: 0.4 });
  const reeds = samplePoints(Math.round(900 * Math.max(0.5, q.grass)), { x: -120, z: -140, w: 240, h: 150 }, (x, z, r) => {
    const y = h(x, z);
    if (y > 0.3 || y < -0.7 || fbm(x * 0.05, z * 0.05, 2) < 0.1) return null;
    if (Math.abs(x) < 4 && z > shoreZ - 8) return null;
    return { y: y - 0.05, ry: r() * 6, s: 0.8 + r() * 0.5 };
  }, rng);
  root.add(scatterInstances(reedGeo, reedMat.mat, reedMat.depth, reeds, { tint: 0.3 }));
  {
    const { pair: surgeReedCard } = cutoutFoliagePair('foliage_reed_plume_cutout', {
      sway: 0.34, translucency: 0.44, color: 0xe2dec8
    });
    root.add(scatterInstances(cardGeometry(1.4, 2.4, 3), surgeReedCard.mat, surgeReedCard.depth, reeds.filter((_, i) => i % 2 === 0), { tint: 0.26 }));
  }
  root.add(scatterCutoutCards('foliage_shore_wildflower_sedge_cutout', samplePoints(42, { x: -70, z: shoreZ - 10, w: 140, h: 28 }, (x, z, r) => {
    const y = h(x, z);
    if (y < 0.16 || y > 2.8) return null;
    if (Math.abs(x) < 5 && z > shoreZ - 3) return null;
    return { x, y: y - 0.03, z, ry: r() * 6, s: 0.72 + r() * 0.48, sy: 0.88 + r() * 0.32 };
  }, rng), { width: 1.45, height: 1.60, sway: 0.18, translucency: 0.44, color: 0xe6ddc8, tint: 0.20 }));
  /* Trees: a ring of them round the bank in clumps (a private pond is screened), then
     woodland over the hills behind — the same trees as impostors once they are far off. */
  const pineMap = tex('pine_card_slimshi.png'); pineMap.wrapS = pineMap.wrapT = THREE.ClampToEdgeWrapping;
  const leafMap = tex('leaves_card_slimshi.png'); leafMap.wrapS = leafMap.wrapT = THREE.ClampToEdgeWrapping;
  const shoreLeaf = foliageMaterial(leafMap, { sway: 0.16, translucency: 0.42, color: 0xc0ccb0 });
  const leafDark = foliageMaterial(leafMap, { sway: 0.15, translucency: 0.38, color: 0x9fb092 });
  const pineMat = foliageMaterial(pineMap, { sway: 0.1, translucency: 0.2, color: 0xaebfae , leaf: 'evergreen' });
  const { map: willowMap, pair: willowMat } = cutoutFoliagePair('foliage_willow_branch_cutout', {
    sway: 0.5, translucency: 0.45, hang: true, color: 0xdce8c8
  });
  const eye = { x: 0, z: shoreZ };
  // the bank ring: clumped, with gaps at the platform and the path
  const ringD = (x, z) => {
    const rr = Math.hypot((x - cx) / rx, (z - cz) / rz);
    if (rr < 0.97 || rr > 1.45) return 0;
    if (Math.abs(x) < 6 && z > shoreZ - 12) return 0;
    if (h(x, z) < 0.15) return 0;
    return smooth(-0.1, 0.25, fbm(x * 0.035 + 7, z * 0.035, 3)) * 0.9;
  };
  root.add(mixedForest({
    heightFn: h, rng, eye, nearR: 95, shadowR: 28, area: { x: cx - rx * 1.6, z: cz - rz * 1.6, w: rx * 3.2, h: rz * 3.2 },
    count: Math.round(620 * Math.max(0.5, q.grass)), density: ringD,
    species: [
      { key: 'sg-b21', tpl: broadleafTemplate(21, { height: 8, crown: 3.4, cards: 50 }), mat: shoreLeaf, leafMap, leafColor: 0xc0ccb0, s: [0.7, 1.5], weight: () => 1 },
      { key: 'sg-b22', tpl: broadleafTemplate(22, { height: 11, crown: 4.4, cards: 44 }), mat: leafDark, leafMap, leafColor: 0x9fb092, s: [0.85, 1.3], weight: () => 0.7 },
      { key: 'sg-w9', tpl: willowTemplate(9), mat: willowMat, leafMap: willowMap, s: [0.8, 1.15], weight: (x, z, y) => (y < 1.2 ? 0.8 : 0.05) }
    ]
  }));
  // woodland on the hills behind
  root.add(mixedForest({
    heightFn: h, rng, eye, nearR: 110, shadowR: 0, area: { x: -900, z: -900, w: 1800, h: 1500 },
    count: Math.round(60000 * Math.max(0.4, q.grass)),
    density: (x, z) => {
      const y = h(x, z);
      if (y < 2 || y > 160) return 0;
      const rr = Math.hypot((x - cx) / rx, (z - cz) / rz);
      if (rr < 1.4) return 0;                      // the bank ring owns that band
      return woods.at(x, z) * 1.3 * (1 - smooth(120, 158, y));
    },
    species: [
      { key: 'sg-p4', tpl: pineTemplate(4), mat: pineMat, leafMap: pineMap, leafColor: 0xaebfae, s: [0.8, 1.5], weight: (x, z, y) => 0.5 + smooth(10, 60, y) },
      { key: 'sg-b21', tpl: broadleafTemplate(21, { height: 8, crown: 3.4, cards: 50 }), mat: shoreLeaf, leafMap, leafColor: 0xc0ccb0, s: [0.8, 1.4], weight: (x, z, y) => 1.2 - smooth(10, 70, y) },
      { key: 'sg-b22', tpl: broadleafTemplate(22, { height: 11, crown: 4.4, cards: 44 }), mat: leafDark, leafMap, leafColor: 0x9fb092, s: [0.85, 1.4], weight: (x, z, y) => 0.9 - smooth(20, 90, y) * 0.7 }
    ]
  }));
  // the monster: a long dark shape that circles, sometimes close enough to see
  const giant = buildFish('giant', { detail: 0.6 });
  giant.group.scale.setScalar(1.7);
  root.add(giant.group);
  let gPhase = 0;
  const surgeDeckTop = swim.seatY - 0.44 + 0.024;
  const angler = new THREE.Vector3(0, swim.seatY + 0.95, swim.front + 0.25);
  const spot = {
    id: 'surge', root, water, heightFn: h, life2: { heron: true }, angler, look: new THREE.Vector3(0, -0.1, -1).normalize(), swim, shoreZ,
    cast: { minDist: 4, maxDist: 34 }, fishZone: (x, z) => h(x, z) < -0.8, depthAt: (x, z) => Math.max(0, -h(x, z)),
    solidTopAt(x, z) {
      if (Math.abs(x) < 1.02 && z >= swim.front - 0.05 && z <= swim.front + 2.42) return surgeDeckTop + 0.015;
      return -Infinity;
    },
    clampInWater(p, margin = 0.25) {
      const m = clamp(margin, 0.08, 1.8);
      if (Math.abs(p.x) < 1.02 + m && p.z > swim.front - m) {
        pushOutBoxXZ(p, 0, swim.front + 1.1, 1.02 + m, 1.1 + m, -1);
      }
      return clampInHeightfieldWater(spot, p, m, { waterAnchor: [0, shoreZ - 16], minDepth: 0.18 });
    },
    defaults: { time: 'morning', weather: 'cloudy' }, fog: makeFog(0x8c949a, 0.004, 0.07),
    update(dt, t) {
      gPhase += dt * 0.025;
      const x = Math.cos(gPhase) * 22, z = -40 + Math.sin(gPhase * 1.7) * 14;
      const near = Math.max(0, Math.sin(gPhase * 0.6));
      giant.group.position.set(x, -0.9 - (1 - near) * 2.5, z);
      giant.group.lookAt(Math.cos(gPhase + 0.02) * 22, giant.group.position.y, -40 + Math.sin((gPhase + 0.02) * 1.7) * 14);
      giant.animate(t, { speed: 0.35 });
      if (near > 0.97 && Math.random() < dt * 0.6) water.addRipple(x, z, 1.4);
    },
    dispose() {}
  };
  populateSpotStructures(spot, {
    water,
    seed: 53,
    spawnCount: 4,
    landmarks: [
      { type: 'snag', kind: 'timber', x: 24, z: shoreZ - 22, r: 3.2, zh: '深水倒树桩', en: 'Drowned dead tree' }
    ]
  });
  return spot;
}

/* ---------- open sea (远海 Harbor) ---------- */

let SHARED_ABYSS_DISC_GEO = null;
function getAbyssDiscGeo() {
  if (SHARED_ABYSS_DISC_GEO) return SHARED_ABYSS_DISC_GEO;
  const g = new THREE.CircleGeometry(85, 48);
  g.rotateX(-Math.PI / 2);
  g.userData.shared = true;
  SHARED_ABYSS_DISC_GEO = g;
  return g;
}

const islandRockMat = () => {
  const m = cliffMaterial({ strata: 1.1, wet: 2.6, tint: [0.6, 0.6, 0.58] });
  if (m.userData && m.userData.u && m.userData.u.tGRock) {
    applyCustomMap(m.userData.u.tGRock, 'value', 'wet_moss_rock_slimshi.jpg', { repeat: [1, 1] });
  }
  return m;
};

let SHARED_SEA_SURF_FOAM_TEX = null;
function getSeaSurfFoamTex() {
  if (SHARED_SEA_SURF_FOAM_TEX) return SHARED_SEA_SURF_FOAM_TEX;
  SHARED_SEA_SURF_FOAM_TEX = PL.canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const img = g.createImageData(w, h);
    const rng = seeded(314);
    const N = 24;
    const grid = Array.from({ length: N * N }, () => rng());
    const at = (ix, iy) => grid[((iy % N + N) % N) * N + ((ix % N + N) % N)];
    const vn = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y);
      const xf = x - xi, yf = y - yi;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v)
        + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (x - w * 0.5) / (w * 0.5);
        const dy = (y - h * 0.5) / (h * 0.5);
        const r = Math.hypot(dx, dy);
        const n = vn(x / 11, y / 11) * 0.58 + vn(x / 4.5 + 3.7, y / 4.5 + 1.9) * 0.42;
        const ringBand = Math.exp(-Math.pow((r - 0.62) / 0.24, 2)) * 0.95 + clamp(1 - r * 1.12, 0, 1) * 0.35;
        const lace = clamp((n - 0.26) * 2.6, 0, 1);
        const a = clamp(ringBand * (0.42 + 0.78 * lace) * clamp((1.0 - r) * 3.4, 0, 1), 0, 1);
        const k = (y * w + x) * 4;
        img.data[k] = 240;
        img.data[k + 1] = 248;
        img.data[k + 2] = 252;
        img.data[k + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(img, 0, 0);
  });
  SHARED_SEA_SURF_FOAM_TEX.userData.shared = true;
  return SHARED_SEA_SURF_FOAM_TEX;
}

let SHARED_KUROSHIO_SEAM_TEX = null;
function getKuroshioSeamTex() {
  if (SHARED_KUROSHIO_SEAM_TEX) return SHARED_KUROSHIO_SEAM_TEX;
  SHARED_KUROSHIO_SEAM_TEX = PL.canvasTex(128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const img = g.createImageData(w, h);
    const rng = seeded(709);
    const N = 32;
    const grid = Array.from({ length: N * N }, () => rng());
    const at = (ix, iy) => grid[((iy % N + N) % N) * N + ((ix % N + N) % N)];
    const vn = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y);
      const xf = x - xi, yf = y - yi;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v)
        + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
    };
    for (let y = 0; y < h; y++) {
      const v = y / h;
      const endFade = Math.sin(v * Math.PI);
      for (let x = 0; x < w; x++) {
        const u = (x / w) * 2 - 1; // -1..1 across seam width
        const meander = (vn(2.3, v * 9.5) - 0.5) * 0.28;
        const d = Math.abs(u - meander);
        const n = vn(x / 7.5, y / 14) * 0.6 + vn(x / 3.2 + 5.1, y / 6.2) * 0.4;
        const sheen = Math.exp(-Math.pow(d / 0.58, 2));
        const foam = Math.exp(-Math.pow(d / 0.16, 2)) * clamp((n - 0.30) * 2.9, 0, 1);
        const streak = Math.exp(-Math.pow((d - 0.28) / 0.10, 2)) * clamp((n - 0.42) * 2.5, 0, 1);
        const fMix = clamp(foam + streak * 0.65, 0, 1);
        const a = clamp((sheen * 0.46 + fMix * 0.72) * Math.pow(endFade, 0.55), 0, 1);
        const k = (y * w + x) * 4;
        img.data[k] = Math.round(lerp(36, 244, fMix));
        img.data[k + 1] = Math.round(lerp(196, 250, fMix));
        img.data[k + 2] = Math.round(lerp(208, 255, fMix));
        img.data[k + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(img, 0, 0);
  });
  SHARED_KUROSHIO_SEAM_TEX.userData.shared = true;
  return SHARED_KUROSHIO_SEAM_TEX;
}

let SHARED_SEA_GULL_GEO = null;
function getSeaGullGeo() {
  if (SHARED_SEA_GULL_GEO) return SHARED_SEA_GULL_GEO;
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array([
    // sleek body + tail
    0.00, 0.00, 0.34,  -0.07, 0.01, 0.03,   0.07, 0.01, 0.03,
   -0.07, 0.01, 0.03,   0.00, -0.01, -0.34, 0.07, 0.01, 0.03,
    // swept cambered wings
   -0.06, 0.01, 0.05,  -0.68, 0.08, -0.14, -0.03, 0.00, -0.12,
    0.06, 0.01, 0.05,   0.03, 0.00, -0.12,  0.68, 0.08, -0.14,
   -0.68, 0.08, -0.14, -0.96, -0.02, -0.30,-0.34, 0.04, -0.18,
    0.68, 0.08, -0.14,  0.34, 0.04, -0.18,  0.96, -0.02, -0.30
  ]);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.userData.shared = true;
  SHARED_SEA_GULL_GEO = g;
  return g;
}

function buildShipwreckProp() {
  const g = new THREE.Group();
  const rustHullMat = new THREE.MeshStandardMaterial({ color: 0x6b3522, roughness: 0.90, metalness: 0.38, side: THREE.DoubleSide });
  const darkRustMat = new THREE.MeshStandardMaterial({ color: 0x3f2219, roughness: 0.94, metalness: 0.32 });
  const deckWoodMat = new THREE.MeshStandardMaterial({ color: 0x564739, roughness: 0.92, metalness: 0.05 });
  const mastSteelMat = new THREE.MeshStandardMaterial({ color: 0x5c473c, roughness: 0.80, metalness: 0.52 });

  // Flared V-bow hull shell rising out of reef shoal (length ~16m, beam ~5.2m)
  const hullGeo = new THREE.ConeGeometry(3.2, 15.5, 6, 4, true);
  hullGeo.rotateX(Math.PI * 0.5);
  hullGeo.scale(0.86, 0.72, 1.0);
  const hp = hullGeo.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
    const flare = y > 0 ? 1 + y * 0.16 : 0.82;
    const sheer = Math.max(0, (z + 4.0) / 11.5) * 1.45;
    hp.setXYZ(i, x * flare, y + sheer, z);
  }
  hullGeo.computeVertexNormals();
  const bowShell = new THREE.Mesh(hullGeo, rustHullMat);
  bowShell.position.set(0, 0.8, 1.2);
  g.add(bowShell);

  // Foredeck planking & torn steel ribs at broken midships bulkhead
  const foreDeck = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.22, 10.6), deckWoodMat);
  foreDeck.position.set(0, 1.85, -0.6);
  foreDeck.rotation.x = -0.10;
  g.add(foreDeck);
  for (let i = 0; i < 5; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.4, 0.22), darkRustMat);
    rib.position.set((i - 2) * 0.95, 1.6 + (i % 2) * 0.25, -5.6 - (i % 2) * 0.4);
    rib.rotation.z = (i - 2) * 0.12;
    g.add(rib);
  }
  // Corroded port/starboard bulwark rails + hawsepipe + anchor chain
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.88, 9.8), rustHullMat);
    rail.position.set(sx * 2.15 * 0.92, 2.42, -0.2);
    rail.rotation.y = -sx * 0.16;
    g.add(rail);
  }
  const winch = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 1.5, 10), darkRustMat);
  winch.rotation.z = Math.PI * 0.5;
  winch.position.set(0, 2.45, 3.2);
  g.add(winch);
  for (let c = 0; c < 7; c++) {
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 6, 10), darkRustMat);
    link.position.set(-1.35, 2.35 - c * 0.52, 4.9 + c * 0.12);
    link.rotation.y = (c % 2) * 1.4;
    g.add(link);
  }
  // Canted wheelhouse remnant
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.3, 2.8), rustHullMat);
  cabin.position.set(0, 3.1, -3.4);
  g.add(cabin);
  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 3.1), darkRustMat);
  cabinRoof.position.set(0, 4.3, -3.4);
  g.add(cabinRoof);

  // Tall broken steel foremast + crosstree yardarm + stays sticking high above the surf
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.22, 11.4, 10), mastSteelMat);
  mast.position.set(0, 7.2, 0.6);
  mast.rotation.z = 0.06;
  g.add(mast);
  const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 4.6, 8), mastSteelMat);
  yard.rotation.z = Math.PI * 0.5 + 0.08;
  yard.position.set(0, 9.8, 0.6);
  g.add(yard);
  const crowNest = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.36, 0.65, 10, 1, true), darkRustMat);
  crowNest.position.set(0, 8.5, 0.6);
  g.add(crowNest);
  for (const sx of [-1, 1]) {
    const stay = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 9.6, 5), darkRustMat);
    stay.position.set(sx * 1.05, 6.4, 0.5);
    stay.rotation.z = sx * 0.22;
    g.add(stay);
  }

  return P.bakeStatic(g);
}

function buildNoaaWeatherBuoy() {
  const root = new THREE.Group();
  const staticGrp = new THREE.Group();
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf2b91e, roughness: 0.42, metalness: 0.18 });
  const redBandMat = new THREE.MeshStandardMaterial({ color: 0xc93b24, roughness: 0.48, metalness: 0.14 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xb7c2ca, roughness: 0.36, metalness: 0.84 });
  const solarMat = new THREE.MeshStandardMaterial({ color: 0x102c54, roughness: 0.20, metalness: 0.65 });

  // Heavy 4.6m-diameter marine discus hull + fender rim + guard rail
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 1.95, 1.15, 24), yellowMat);
  hull.position.y = 0.28;
  staticGrp.add(hull);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.28, 2.28, 0.24, 24), redBandMat);
  stripe.position.y = 0.52;
  staticGrp.add(stripe);
  const deckRing = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.055, 8, 24), steelMat);
  deckRing.rotation.x = Math.PI * 0.5;
  deckRing.position.y = 1.28;
  staticGrp.add(deckRing);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.46, 6), steelMat);
    post.position.set(Math.cos(a) * 2.05, 1.05, Math.sin(a) * 2.05);
    staticGrp.add(post);
  }

  // Tripod steel lattice tower rising 6.8m above waterline
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.095, 5.9, 8), yellowMat);
    leg.position.set(Math.cos(a) * 0.72, 3.65, Math.sin(a) * 0.72);
    leg.rotation.z = Math.cos(a) * 0.11;
    leg.rotation.x = -Math.sin(a) * 0.11;
    staticGrp.add(leg);
  }
  for (const hY of [2.3, 3.8, 5.2, 6.45]) {
    const rRing = lerp(0.95, 0.42, (hY - 2.0) / 4.8);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(rRing, 0.04, 6, 16), yellowMat);
    hoop.rotation.x = Math.PI * 0.5;
    hoop.position.y = hY;
    staticGrp.add(hoop);
  }

  // Twin angled photovoltaic solar panels mid-tower
  for (const sx of [-1, 1]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.78), steelMat);
    frame.position.set(sx * 0.88, 3.85, 0.12);
    frame.rotation.z = -sx * 0.48;
    frame.rotation.x = 0.24;
    staticGrp.add(frame);
    const cell = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.07, 0.70), solarMat);
    cell.position.copy(frame.position);
    cell.rotation.copy(frame.rotation);
    staticGrp.add(cell);
  }

  // Octagonal corner-cube radar reflector + marine anemometer crossarm
  const r1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), steelMat);
  r1.position.set(0, 5.55, 0);
  staticGrp.add(r1);
  const rDisc = new THREE.Mesh(new THREE.CircleGeometry(0.46, 8), steelMat);
  rDisc.position.set(0, 5.55, 0);
  staticGrp.add(rDisc);
  const crossArm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.75, 6), steelMat);
  crossArm.rotation.z = Math.PI * 0.5;
  crossArm.position.set(0, 6.55, 0);
  staticGrp.add(crossArm);
  const mastTop = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.42, 12), yellowMat);
  mastTop.position.set(0, 6.72, 0);
  staticGrp.add(mastTop);

  root.add(P.bakeStatic(staticGrp));

  // Flashing amber LED beacon dome + soft additive glow halo (zero PointLight -> NewProg = 0!)
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xffc44d,
    emissive: 0xff9d14,
    emissiveIntensity: 3.2,
    roughness: 0.2
  });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 10), beaconMat);
  beacon.position.set(0, 7.05, 0);
  beacon.userData.keep = true;
  // Soft radial amber glow texture (zero PointLight -> NewProg = 0!)
  const haloTex = PL.canvasTex(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(w * 0.5, h * 0.5, 2, w * 0.5, h * 0.5, w * 0.5);
    gr.addColorStop(0.0, 'rgba(255, 236, 170, 0.95)');
    gr.addColorStop(0.32, 'rgba(255, 184, 58, 0.52)');
    gr.addColorStop(1.0, 'rgba(255, 140, 20, 0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
  haloTex.userData.shared = true;
  const haloMat = new THREE.MeshBasicMaterial({
    map: haloTex,
    color: 0xffb838,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  const haloA = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), haloMat);
  haloA.position.set(0, 7.05, 0);
  haloA.userData.keep = true;
  const haloB = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), haloMat);
  haloB.position.set(0, 7.05, 0);
  haloB.rotation.y = Math.PI * 0.5;
  haloB.userData.keep = true;
  root.add(beacon, haloA, haloB);
  root.userData.beaconMat = beaconMat;
  root.userData.haloMat = haloMat;
  return root;
}

function buildDistantContainerShip() {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x1b2838, roughness: 0.78, metalness: 0.25 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x6e2924, roughness: 0.82, metalness: 0.15 });
  const bridgeMat = new THREE.MeshStandardMaterial({ color: 0xdbe2e8, roughness: 0.65, metalness: 0.12 });
  const stackCols = [0x8b3a2b, 0x2b5478, 0xb87b28, 0x2c6b5e];
  const stackMats = stackCols.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.80, metalness: 0.22 }));

  // 92m ocean freighter hull + bow flare + red antifouling waterline
  const hull = new THREE.Mesh(new THREE.BoxGeometry(14.5, 7.2, 76), hullMat);
  hull.position.set(0, 3.2, -4);
  g.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(10.3, 22, 4), hullMat);
  bow.rotation.x = Math.PI * 0.5;
  bow.rotation.z = Math.PI * 0.25;
  bow.scale.set(0.98, 0.52, 1.0);
  bow.position.set(0, 3.8, 44);
  g.add(bow);
  const boot = new THREE.Mesh(new THREE.BoxGeometry(14.8, 1.8, 78), bootMat);
  boot.position.set(0, 0.5, -3);
  g.add(boot);

  // Stacked intermodal container bays along deck
  for (let bz = -24; bz <= 28; bz += 10.5) {
    for (let bx = -4.4; bx <= 4.5; bx += 4.4) {
      const hTier = 3.2 + ((Math.abs(bz * 3 + bx * 7) | 0) % 3) * 1.6;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(3.9, hTier, 9.2),
        stackMats[Math.abs(Math.round(bz + bx)) % stackMats.length]
      );
      box.position.set(bx, 6.8 + hTier * 0.5, bz);
      g.add(box);
    }
  }

  // White aft bridge superstructure + funnel + radar mast
  const superA = new THREE.Mesh(new THREE.BoxGeometry(13.2, 8.5, 9.5), bridgeMat);
  superA.position.set(0, 10.8, -32);
  g.add(superA);
  const bridgeWing = new THREE.Mesh(new THREE.BoxGeometry(16.2, 2.2, 3.6), bridgeMat);
  bridgeWing.position.set(0, 15.6, -29.5);
  g.add(bridgeWing);
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.1, 6.2, 10), stackMats[0]);
  funnel.position.set(0, 16.5, -35.2);
  g.add(funnel);
  const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.45, 7.5, 6), bridgeMat);
  radarMast.position.set(0, 19.8, -29.5);
  g.add(radarMast);

  return P.bakeStatic(g);
}

export function buildHarbor(ctx) {
  const root = new THREE.Group();
  const islandRock = islandRockMat();
  const seaMode0 = getSeaMotionMode();
  const water = createOcean({ deep: 0x05305a, shallow: 0x1f7a84, amp: seaMode0.waveInit });
  // Modulate ocean wave amplitude smoothly according to seaMotion ('comfort' caps at ~0.62
  // while preserving dawn/morning/afternoon/night breeze modulation; 'realistic' & 'steady'
  // can be switched live without reloading the spot).
  const origWaterUpdate = water.update.bind(water);
  water.update = (dt, time, uCtx) => {
    const prevAmp = water.uniforms.uAmp.value;
    origWaterUpdate(dt, time, uCtx);
    if (uCtx && uCtx.sky) {
      const m = getSeaMotionMode();
      const hour = uCtx.sky.clock ? uCtx.sky.clock.hour : 12;
      const breeze = 0.45 + 0.55 * clamp(Math.sin(((hour - 6) / 14) * Math.PI), 0, 1);
      const want = Math.min(m.waveCap, m.waveBase * breeze * clamp(uCtx.sky.weather.wave || 1, 0.6, 1.8));
      water.uniforms.uAmp.value = prevAmp + (want - prevAmp) * Math.min(1, dt * 0.25);
    }
  };
  root.add(water.mesh);

  // Bathypelagic volume receiver disc under the hull so near-boat water transparency (0..24 m)
  // lets pelagic fish, gaff/net bags & sunken PE braid show beneath the waves without sky bleed!
  const abyssDiscMat = new THREE.ShaderMaterial({
    uniforms: {
      uDeep: water.uniforms.uDeep,
      uShallow: water.uniforms.uShallow,
      uSunDir: water.uniforms.uSunDir,
      uNight: water.uniforms.uNight,
      fogColor: water.uniforms.fogColor,
      fogNear: water.uniforms.fogNear,
      fogFar: water.uniforms.fogFar
    },
    vertexShader: 'varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: `
      uniform vec3 uDeep, uShallow, uSunDir, fogColor;
      uniform float uNight, fogNear, fogFar;
      varying vec3 vWorld;
      ${FOG_GLSL}
      void main() {
        float sunUp = clamp(uSunDir.y * 3.0, 0.0, 1.0);
        vec3 col = uDeep * (0.35 + 0.65 * sunUp + uNight * 0.15) * 0.88;
        float fogAmt = heightFogAmount(cameraPosition, vWorld, fogNear, fogFar);
        vec3 seaHaze = mix(uDeep * 1.5 + uShallow * 0.18, fogColor, 0.5);
        col = mix(col, seaHaze, (1.0 - exp(-fogAmt * 1.25)) * 0.62);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthTest: true,
    depthWrite: false
  });
  const abyssDisc = new THREE.Mesh(getAbyssDiscGeo(), abyssDiscMat);
  abyssDisc.position.set(0, -18, 0);
  abyssDisc.renderOrder = -0.5;
  abyssDisc.frustumCulled = false;
  abyssDisc.userData.noReflect = true;
  abyssDisc.userData.noAO = true;
  abyssDisc.userData.ridge = true;
  abyssDisc.userData.keep = true;
  root.add(abyssDisc);

  // Panoramic coastal cliff & sea-mist horizon backdrop cylinder (1180..1400 m; hidden in 'trench' for 360° open sea)
  const vistaHorizon = createVistaHorizon('harbor', { center: [0, -180], innerRadius: 1180, outerRadius: 1395, innerHeight: 280, outerHeight: 380, yOffset: -36, opacity: 1.0, botFeather: 0.32, topFeather: 0.64 });
  vistaHorizon.userData.keep = true;
  root.add(vistaHorizon);

  const b = patchBoatTeak(sportBoat());
  root.add(b);

  // Twin-propeller aerated whitewater wake trailing astern behind the yacht's twin outboards (visible from 'stern'!)
  const sternWakeGroup = new THREE.Group();
  sternWakeGroup.userData.keep = true;
  const surfFoamTex = getSeaSurfFoamTex();
  const wakePlumes = [];
  const propBoils = [];
  {
    const plumeMat = new THREE.MeshBasicMaterial({
      map: surfFoamTex,
      color: 0xeef8fc,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true
    });
    for (const sx of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(1.65, 16.5, 4, 16);
      geo.rotateX(-Math.PI * 0.5);
      const gp = geo.attributes.position;
      const baseXZ = new Float32Array(gp.count * 2);
      for (let i = 0; i < gp.count; i++) {
        const lx = gp.getX(i), lz = gp.getZ(i); // lz in [-8.25, +8.25] -> aft is negative z
        const aftU = clamp((8.25 - lz) / 16.5, 0, 1); // 0 at transom (-6.1m), 1 far astern (-22.6m)
        const wx = sx * (0.44 + aftU * 1.35) + lx * (0.38 + aftU * 1.45);
        const wz = -6.05 - aftU * 16.5;
        gp.setXYZ(i, wx, 0.035, wz);
        baseXZ[i * 2] = wx;
        baseXZ[i * 2 + 1] = wz;
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, plumeMat);
      mesh.renderOrder = 6.62;
      mesh.frustumCulled = false;
      mesh.userData.noAO = true;
      mesh.userData.noReflect = true;
      mesh.userData.keep = true;
      sternWakeGroup.add(mesh);
      wakePlumes.push({ mesh, geo, baseXZ, sx });

      const boilMat = new THREE.MeshBasicMaterial({
        map: surfFoamTex,
        color: 0xf6fcff,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        fog: true
      });
      const boil = new THREE.Mesh(new THREE.CircleGeometry(0.92, 18), boilMat);
      boil.rotation.x = -Math.PI * 0.5;
      boil.position.set(sx * 0.46, 0.04, -6.38);
      boil.renderOrder = 6.64;
      boil.userData.noAO = true;
      boil.userData.noReflect = true;
      boil.userData.keep = true;
      sternWakeGroup.add(boil);
      propBoils.push({ mesh: boil, mat: boilMat, sx });
    }
  }
  root.add(sternWakeGroup);

  /* Shared coastal archipelago group: prominent nearshore in 'reef', pushed into distant misty
     silhouette in 'kuroshio', and completely hidden in 'trench' (360° boundless pelagic ocean). */
  const coastLandGroup = new THREE.Group();
  coastLandGroup.userData.keep = true;
  const irng = seeded(88);
  for (const [x, z, sd, r, hh] of [[-420, -900, 1, 170, 80], [600, -1300, 2, 280, 130], [-1100, -600, 3, 130, 46], [260, -520, 4, 60, 26], [1250, -1000, 5, 150, 60]]) {
    const isl = islandMesh(sd, { r, h: hh, n: Math.min(72, Math.round(r / 3)) });
    isl.position.set(x, 0, z);
    coastLandGroup.add(isl);
    const ih = isl.userData.heightFn;
    if (r < 200) {
      const pts = [];
      const nIsl = Math.round(2600 * Math.max(0.4, (ctx.quality || { grass: 0.7 }).grass));
      for (let i = 0; i < nIsl; i++) {
        const a = irng() * 6.283, rr = Math.sqrt(irng()) * r * 1.05;
        const lx = Math.cos(a) * rr, lz = Math.sin(a) * rr;
        const y = ih(lx, lz);
        if (y < 3 || y > hh * 0.8) continue;
        pts.push({ x: x + lx, y: y - 0.6, z: z + lz, ry: irng() * 6.283, s: 1.6 + irng() * 1.4, sy: 0.9 + irng() * 0.3 });
      }
      if (pts.length) {
        const pineMap = tex('pine_card_slimshi.png'); pineMap.wrapS = pineMap.wrapT = THREE.ClampToEdgeWrapping;
        const imp = bakeImpostor(pineTemplate(31, { height: 13 }), { leafMap: pineMap, leafColor: 0x8fa894, barkMap: tex('bark_albedo_slimshi.jpg'), key: 'isl-pine' });
        coastLandGroup.add(impostorForest(imp, pts, { tint: 0.3, leaf: 'evergreen' }));
      }
    }
    for (let k = 0; k < 3; k++) {
      const a = irng() * 6.283, rr = r * (1.1 + irng() * 0.4);
      const g = rockMass(400 + sd * 11 + k, { R: 4 + irng() * 9, H: 3 + irng() * 10, cols: 20, rows: 10, taper: 0.5, base: -10 });
      const m = new THREE.Mesh(g, islandRock);
      m.position.set(x + Math.cos(a) * rr, 0, z + Math.sin(a) * rr);
      m.rotation.y = irng() * 6.283;
      coastLandGroup.add(m);
    }
  }
  root.add(coastLandGroup);

  const gullGeo = getSeaGullGeo();
  const gullSharedMat = new THREE.MeshStandardMaterial({
    color: 0xf3f4ef,
    roughness: 0.82,
    metalness: 0.02,
    side: THREE.DoubleSide
  });

  /* ---------- Zone 1 ('reef'): Nearshore Shipwreck, Emergent Basalt Sea-Stacks & Headland Lighthouse ---------- */
  const reefGroup = new THREE.Group();
  reefGroup.userData.keep = true;
  const reefBuoys = [];
  const reefSurfRings = [];
  const reefPerchedGulls = [];
  const basaltMat = cliffMaterial({ strata: 1.35, wet: 3.1, tint: [0.30, 0.32, 0.35] });
  if (basaltMat.userData && basaltMat.userData.u && basaltMat.userData.u.tGRock) {
    applyCustomMap(basaltMat.userData.u.tGRock, 'value', 'wet_moss_rock_slimshi.jpg', { repeat: [1, 1] });
  }
  const reefStacksSpec = [
    [-33, -11, 5.2, 8.8, 501],
    [-47, 23, 6.6, 12.6, 502],
    [-63, -36, 5.9, 9.6, 503],
    [-29, 15, 4.1, 3.4, 504],
    [-76, 48, 7.6, 14.2, 505],
    [-42, -55, 4.9, 6.9, 506],
    [-56, -3, 4.5, 5.4, 507]
  ];
  for (const [rx, rz, rRad, rH, sd] of reefStacksSpec) {
    const rg = rockMass(sd, { R: rRad, H: rH, cols: 24, rows: 12, taper: 0.56, base: -9 });
    const rm = new THREE.Mesh(rg, basaltMat);
    rm.position.set(rx, 0, rz);
    rm.rotation.y = (sd * 1.7) % 6.283;
    rm.castShadow = Math.hypot(rx, rz) < 42;
    rm.receiveShadow = true;
    reefGroup.add(rm);

    const surfMat = new THREE.MeshBasicMaterial({
      map: surfFoamTex,
      color: 0xf2faff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true
    });
    const surf = new THREE.Mesh(new THREE.RingGeometry(rRad * 0.68, rRad * 1.52, 24), surfMat);
    surf.rotation.x = -Math.PI * 0.5;
    surf.position.set(rx, 0.05, rz);
    surf.renderOrder = 6.64;
    surf.userData.noAO = true;
    surf.userData.noReflect = true;
    surf.userData.keep = true;
    reefGroup.add(surf);
    reefSurfRings.push({ mesh: surf, mat: surfMat, x: rx, z: rz, baseScale: 1.0, phase: sd * 0.7 });
  }

  // Dramatic tilted rusted shipwreck bow & broken mast sticking above the waves (~38.5m off port)
  const wreckPivot = new THREE.Group();
  wreckPivot.position.set(-38.0, -0.35, 6.5);
  wreckPivot.rotation.set(-0.44, 0.62, -0.36);
  wreckPivot.userData.keep = true;
  wreckPivot.add(buildShipwreckProp());
  for (const [gx, gy, gz, gry] of [
    [0.0, 12.95, 0.6, 0.4],
    [-1.85, 9.95, 0.6, 1.2],
    [1.72, 9.75, 0.6, -0.8],
    [0.0, 3.85, 6.4, 0.9],
    [-1.4, 4.48, -3.2, -1.5]
  ]) {
    const pg = new THREE.Mesh(gullGeo, gullSharedMat);
    pg.position.set(gx, gy, gz);
    pg.rotation.set(0.08, gry, 0);
    pg.scale.setScalar(0.72);
    pg.userData.noAO = true;
    pg.userData.keep = true;
    wreckPivot.add(pg);
    reefPerchedGulls.push({ mesh: pg, baseY: gy, baseRy: gry, phase: gx * 2.1 + gz });
  }
  reefGroup.add(wreckPivot);
  {
    const wSurfMat = new THREE.MeshBasicMaterial({
      map: surfFoamTex,
      color: 0xf4fbff,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true
    });
    const wSurf = new THREE.Mesh(new THREE.RingGeometry(3.8, 9.2, 28), wSurfMat);
    wSurf.rotation.x = -Math.PI * 0.5;
    wSurf.position.set(-38.0, 0.055, 6.5);
    wSurf.scale.set(1.0, 1.35, 1.0);
    wSurf.renderOrder = 6.65;
    wSurf.userData.noAO = true;
    wSurf.userData.noReflect = true;
    wSurf.userData.keep = true;
    reefGroup.add(wSurf);
    reefSurfRings.push({ mesh: wSurf, mat: wSurfMat, x: -38.0, z: 6.5, baseScale: 1.0, stretchZ: 1.35, phase: 1.9 });
  }

  // Prominent coastal headland cliff & lighthouse off port bow (-146, 0, 68) + harbor channel lighthouse & pilings
  const headland = islandMesh(9, { r: 58, h: 24, n: 28 });
  headland.position.set(-148, 0, 72);
  reefGroup.add(headland);
  const lhHeadland = PL.lighthouse();
  lhHeadland.position.set(-138, 10.5, 66);
  lhHeadland.scale.setScalar(1.18);
  reefGroup.add(lhHeadland);

  const lh = PL.lighthouse();
  lh.position.set(262, 8, -512);
  reefGroup.add(lh);
  {
    const pierJetty = scanProp('modular_wooden_pier', { scale: 1.15, ry: -0.75, ground: false, keep: ['modular_wooden_pier_section_01', 'modular_wooden_pier_section_02', 'modular_wooden_pier_section_03'] });
    pierJetty.position.set(232, -2.4, -468);
    reefGroup.add(pierJetty);
    for (const [x, y, z, ry, s] of [[229.6, 0.24, -467.6, 0.28, 0.95], [233.8, 0.24, -470.8, -0.62, 0.92]]) {
      const bollard = PL.mooringBollard();
      bollard.position.set(x, y, z);
      bollard.rotation.y = ry;
      bollard.scale.setScalar(s);
      reefGroup.add(bollard);
    }
    reefGroup.add(buildBarnaclePilingCluster([
      { x: -35.8, z: -57.8, botY: -3.2, topY: 2.35, r: 0.16, leanX: 0.04, leanZ: 0.03 },
      { x: -36.5, z: -58.3, botY: -3.2, topY: 2.28, r: 0.15, leanX: -0.03, leanZ: 0.04 },
      { x: -36.1, z: -58.9, botY: -3.2, topY: 2.22, r: 0.15, leanX: 0.03, leanZ: -0.04 },
      { x: 27.8, z: -92.4, botY: -3.4, topY: 2.40, r: 0.17, leanX: 0.04 },
      { x: 28.5, z: -92.9, botY: -3.4, topY: 2.30, r: 0.16, leanZ: -0.04 },
      { x: 28.1, z: -93.5, botY: -3.4, topY: 2.24, r: 0.15, leanX: -0.03, leanZ: 0.03 }
    ], { lashing: true }));
  }
  for (const [x, z, c] of [[-38, -60, 0xe05a2a], [-80, -30, 0xf0d040], [30, -95, 0xe05a2a]]) {
    const b0 = PL.buoy(c);
    b0.position.set(x, 0, z);
    reefGroup.add(b0);
    reefBuoys.push(b0);
  }
  root.add(reefGroup);

  /* ---------- Zone 2 ('kuroshio'): Shimmering Rip-Line Seam, 16-Gull Baitball Boil & Distant Sister Yacht ---------- */
  const kuroshioGroup = new THREE.Group();
  kuroshioGroup.userData.keep = true;

  // 260m sinuous turquoise-cobalt current rip-line / foam convergence seam across the sea
  const seamGeo = new THREE.PlaneGeometry(10.5, 260, 6, 52);
  seamGeo.rotateX(-Math.PI * 0.5);
  const seamPos = seamGeo.attributes.position;
  const seamBaseXZ = new Float32Array(seamPos.count * 2);
  for (let i = 0; i < seamPos.count; i++) {
    const lx = seamPos.getX(i), lz = seamPos.getZ(i);
    const curveX = -38.0 + Math.sin(lz * 0.024) * 11.5 + Math.cos(lz * 0.011 + 0.8) * 6.0;
    const wx = curveX + lx;
    const wz = lz;
    seamPos.setXYZ(i, wx, 0.045, wz);
    seamBaseXZ[i * 2] = wx;
    seamBaseXZ[i * 2 + 1] = wz;
  }
  seamGeo.computeVertexNormals();
  const seamMat = new THREE.MeshBasicMaterial({
    map: getKuroshioSeamTex(),
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true
  });
  const seamMesh = new THREE.Mesh(seamGeo, seamMat);
  seamMesh.renderOrder = 6.61;
  seamMesh.frustumCulled = false;
  seamMesh.userData.noAO = true;
  seamMesh.userData.noReflect = true;
  seamMesh.userData.keep = true;
  kuroshioGroup.add(seamMesh);

  // Boiling silver baitball ripple patch + 16 wheeling/diving seabirds (1 InstancedMesh draw call!)
  const KURO_GULL_COUNT = 16;
  const kuroBirds = new THREE.InstancedMesh(gullGeo, gullSharedMat, KURO_GULL_COUNT);
  kuroBirds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  kuroBirds.frustumCulled = false;
  kuroBirds.userData.noAO = true;
  kuroBirds.userData.keep = true;
  kuroshioGroup.add(kuroBirds);

  const kuroBoilCoreMat = new THREE.MeshBasicMaterial({
    map: surfFoamTex,
    color: 0xdff8ff,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    fog: true
  });
  const kuroBoilCore = new THREE.Mesh(new THREE.CircleGeometry(6.8, 28), kuroBoilCoreMat);
  kuroBoilCore.rotation.x = -Math.PI * 0.5;
  kuroBoilCore.position.set(-35.5, 0.05, 8.0);
  kuroBoilCore.renderOrder = 6.63;
  kuroBoilCore.userData.noAO = true;
  kuroBoilCore.userData.noReflect = true;
  kuroBoilCore.userData.keep = true;
  kuroshioGroup.add(kuroBoilCore);

  const kuroBoilRings = [];
  for (let i = 0; i < 5; i++) {
    const rm = new THREE.MeshBasicMaterial({
      color: 0xecf9ff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.84, 1.0, 24), rm);
    ring.rotation.x = -Math.PI * 0.5;
    ring.renderOrder = 6.64;
    ring.frustumCulled = false;
    ring.userData.noAO = true;
    ring.userData.noReflect = true;
    ring.userData.keep = true;
    kuroshioGroup.add(ring);
    kuroBoilRings.push({ mesh: ring, mat: rm, phase: i / 5, offX: Math.cos(i * 2.3) * 2.2, offZ: Math.sin(i * 2.3) * 2.2 });
  }
  const kuroGullDummy = new THREE.Object3D();
  const kuroGullSeeds = Array.from({ length: KURO_GULL_COUNT }, (_, i) => ({
    ang0: (i / KURO_GULL_COUNT) * Math.PI * 2,
    rad: 3.2 + (i % 5) * 1.45,
    alt: 4.6 + (i % 4) * 2.1,
    spd: (0.52 + (i % 3) * 0.16) * (i % 2 === 0 ? 1 : -1),
    divePeriod: 5.5 + (i % 5) * 1.35,
    diveOffset: i * 0.83,
    scale: 0.68 + (i % 4) * 0.08
  }));
  // Initialize kuroBirds matrices immediately so warmup bounding/compile sees valid matrices
  for (let i = 0; i < KURO_GULL_COUNT; i++) {
    const gs = kuroGullSeeds[i];
    kuroGullDummy.position.set(-35.5 + Math.cos(gs.ang0) * gs.rad, gs.alt, 8.0 + Math.sin(gs.ang0) * gs.rad);
    kuroGullDummy.rotation.set(0, gs.ang0, 0);
    kuroGullDummy.scale.setScalar(gs.scale);
    kuroGullDummy.updateMatrix();
    kuroBirds.setMatrixAt(i, kuroGullDummy.matrix);
  }
  kuroBirds.instanceMatrix.needsUpdate = true;

  // Distant sportfishing sister yacht on the Kuroshio horizon
  const sisterYacht = patchBoatTeak(sportBoat());
  sisterYacht.scale.setScalar(0.94);
  sisterYacht.position.set(-148, 0, 108);
  sisterYacht.rotation.y = -0.72;
  sisterYacht.userData.keep = true;
  kuroshioGroup.add(sisterYacht);
  root.add(kuroshioGroup);

  /* ---------- Zone 3 ('trench'): 360° Boundless Pelagic Sea, NOAA Weather-Buoy Tower & Container Ship ---------- */
  const trenchGroup = new THREE.Group();
  trenchGroup.userData.keep = true;

  // Tall yellow-and-steel offshore NOAA oceanographic weather-buoy tower (~44.7m off port bow)
  const noaaBuoy = buildNoaaWeatherBuoy();
  noaaBuoy.position.set(-34.0, 0, 29.0);
  noaaBuoy.userData.keep = true;
  trenchGroup.add(noaaBuoy);
  {
    const bSurfMat = new THREE.MeshBasicMaterial({
      map: surfFoamTex,
      color: 0xeaf6ff,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true
    });
    const bSurf = new THREE.Mesh(new THREE.RingGeometry(2.1, 4.3, 24), bSurfMat);
    bSurf.rotation.x = -Math.PI * 0.5;
    bSurf.position.set(-34.0, 0.05, 29.0);
    bSurf.renderOrder = 6.63;
    bSurf.userData.noAO = true;
    bSurf.userData.noReflect = true;
    bSurf.userData.keep = true;
    trenchGroup.add(bSurf);
    noaaBuoy.userData.surfRing = bSurf;
  }

  // Distant container ship silhouette on the deep-indigo pelagic horizon
  const containerShip = buildDistantContainerShip();
  containerShip.position.set(-410, -0.4, -175);
  containerShip.rotation.y = 0.42;
  containerShip.userData.keep = true;
  trenchGroup.add(containerShip);
  root.add(trenchGroup);

  /* ---------- Multi-Station Deck Positions ('port' | 'stern' | 'bow') ---------- */
  const stationDefs = [
    {
      id: 'port',
      zh: '左舷铁板位',
      en: 'Port Jigging Rail',
      // Facing abeam port (-X open sea side), crisp view of rod over port gunwale
      pos: new THREE.Vector3(-1.18, 2.05, -0.45),
      look: new THREE.Vector3(-0.982, -0.165, -0.09).normalize()
    },
    {
      id: 'stern',
      zh: '船尾主搏鱼甲板',
      en: 'Stern Fighting Cockpit',
      // Facing aft (-Z / stern wake) overlooking the cockpit, transom, and twin-propeller whitewater wake
      pos: new THREE.Vector3(-0.72, 2.08, -3.15),
      look: new THREE.Vector3(-0.18, -0.17, -0.968).normalize()
    },
    {
      id: 'bow',
      zh: '船头抛投高台',
      en: 'Bow Casting Platform',
      // Elevated on the foredeck looking forward-port over the bow pulpit & open horizon
      pos: new THREE.Vector3(-0.56, 2.46, 2.68),
      look: new THREE.Vector3(-0.52, -0.11, 0.847).normalize()
    }
  ];
  for (const st of stationDefs) Object.defineProperty(stationDefs, st.id, { value: st, enumerable: false });

  /* ---------- Multi-Zone Sea Grounds ('reef' | 'kuroshio' | 'trench') ---------- */
  const seaZoneDefs = [
    {
      id: 'reef',
      zh: '近海沉船暗礁区',
      en: 'Nearshore Wreck & Reef',
      depthRange: [28, 48],
      deep: 0x083b4c,
      shallow: 0x2ba098,
      underFog: 0x165e68,
      underTint: 0x23757c,
      underFogDensity: 0.065,
      fogDensity: 0.00135,
      depthFn: (x, z) => {
        const wreckMound = Math.exp(-((x + 38) * (x + 38) + (z - 6.5) * (z - 6.5)) / 220) * 9.5;
        return clamp(38 + fbm(x * 0.026 + 3.1, z * 0.026 - 1.7, 3) * 14 - wreckMound, 28, 48);
      }
    },
    {
      id: 'kuroshio',
      zh: '黑潮暖流饵球锋面',
      en: 'Kuroshio Baitball Front',
      depthRange: [55, 85],
      deep: 0x05305a,
      shallow: 0x1f7a84,
      underFog: 0x0b3a52,
      underTint: 0x1f6070,
      underFogDensity: 0.070,
      fogDensity: 0.00120,
      depthFn: (x, z) => clamp(70 + fbm(x * 0.015 + 9.4, z * 0.015 + 2.2, 3) * 21, 55, 85)
    },
    {
      id: 'trench',
      zh: '深海断崖海沟',
      en: 'Abyssal Drop-off Trench',
      depthRange: [95, 160],
      deep: 0x02132b,
      shallow: 0x0e4668,
      underFog: 0x061e36,
      underTint: 0x0c2e4a,
      underFogDensity: 0.088,
      fogDensity: 0.00085,
      depthFn: (x, z) => clamp(126 + fbm(x * 0.012 - 4.5, z * 0.012 + 6.8, 3) * 44, 95, 160)
    }
  ];
  for (const zn of seaZoneDefs) Object.defineProperty(seaZoneDefs, zn.id, { value: zn, enumerable: false });

  // the angler starts at the port rail looking out to sea, stabilized by boatRide knee-damping
  const angler = stationDefs[0].pos.clone();
  const lookVec = stationDefs[0].look.clone();
  const stationGoalPos = angler.clone();
  const stationGoalLook = lookVec.clone();

  let activeZone = seaZoneDefs[1]; // 'kuroshio' default
  const zoneGoalDeep = new THREE.Color(activeZone.deep);
  const zoneGoalShallow = new THREE.Color(activeZone.shallow);
  const zoneGoalUnderFog = new THREE.Color(activeZone.underFog);

  const ride = boatRide(b, water, { angler });

  function syncSeaZoneScene(zid) {
    const isReef = zid === 'reef';
    const isKuro = zid === 'kuroshio';
    const isTrench = zid === 'trench';

    reefGroup.visible = isReef;
    reefGroup.userData.keepHidden = !isReef;
    kuroshioGroup.visible = isKuro;
    kuroshioGroup.userData.keepHidden = !isKuro;
    trenchGroup.visible = isTrench;
    trenchGroup.userData.keepHidden = !isTrench;

    if (isTrench) {
      // 360° boundless pelagic ocean: hide all land, islands & coastal cliff horizon!
      coastLandGroup.visible = false;
      coastLandGroup.userData.keepHidden = true;
      vistaHorizon.visible = false;
      vistaHorizon.userData.keepHidden = true;
    } else if (isKuro) {
      // Coast pushed into distant misty silhouette on the far horizon
      coastLandGroup.visible = true;
      coastLandGroup.userData.keepHidden = false;
      coastLandGroup.position.set(-240, -8, -740);
      coastLandGroup.scale.set(1.16, 0.56, 1.16);
      vistaHorizon.visible = true;
      vistaHorizon.userData.keepHidden = false;
    } else {
      // 'reef': prominent coastal islands, skerries & headland cliffs
      coastLandGroup.visible = true;
      coastLandGroup.userData.keepHidden = false;
      coastLandGroup.position.set(0, 0, 0);
      coastLandGroup.scale.set(1, 1, 1);
      vistaHorizon.visible = true;
      vistaHorizon.userData.keepHidden = false;
    }
  }

  function rebuildSeaCover() {
    const landmarks = [];
    if (activeZone.id === 'reef') {
      landmarks.push(
        { type: 'snag', kind: 'snag', x: -38, z: 6.5, r: 8.2, depth: 29, zh: '近海倾斜沉船残骸', en: 'Tilted sunken wreck' },
        { type: 'reef', kind: 'rocks', x: -33, z: -11, r: 6.8, depth: 28, zh: '出水玄武岩暗礁', en: 'Emergent basalt stack' },
        { type: 'reef', kind: 'rocks', x: -29, z: 15, r: 5.5, depth: 28, zh: '白浪暗礁盘', en: 'Awash reef ledge' },
        { type: 'piling', kind: 'piling', x: -38, z: -60, r: 2.2, zh: '航标锚链', en: 'Buoy mooring chain' },
        { type: 'piling', kind: 'piling', x: 30, z: -95, r: 2.2, zh: '外海航标链', en: 'Offshore buoy chain' }
      );
    } else if (activeZone.id === 'trench') {
      landmarks.push(
        { type: 'piling', kind: 'piling', x: -34, z: 29, r: 4.4, depth: 98, zh: '深海气象浮标锚链', en: 'NOAA weather-buoy mooring' },
        { type: 'reef', kind: 'rocks', x: -18, z: -26, r: 9.0, depth: 105, zh: '海沟断崖岩壁', en: 'Trench drop-off ledge' }
      );
    } else {
      landmarks.push(
        { type: 'weeds', kind: 'weeds', x: -36, z: 8, r: 6.8, depth: 58, zh: '黑潮锋面流藻饵球带', en: 'Kuroshio current rip seam' }
      );
    }
    populateSpotStructures(spot, { water, seed: 88, spawnCount: 0, landmarks });
  }

  const spot = {
    id: 'harbor',
    root,
    water,
    angler,
    look: lookVec,
    shoreZ: 0,
    cast: { minDist: 0, maxDist: 0 },
    fishZone: () => true,
    heightFn: (x, z) => -activeZone.depthFn(x || 0, z || 0),
    depthAt: (x, z) => activeZone.depthFn(x || 0, z || 0),
    solidTopAt(x, z) {
      const lx = x - b.position.x, lz = z - b.position.z;
      const u = HULL.uAt(lz);
      if (u < 0 || u > 0.99) return -Infinity;
      const bm = HULL.beamAt(u);
      const ax = Math.abs(lx);
      if (ax > bm + 0.03) return -Infinity;
      const hy = b.position.y;
      if (ax >= bm - 0.12) return hy + HULL.sheerAt(u) + 0.012;
      return hy + HULL.TOE + 0.008;
    },
    clampInWater(p, margin = 0.25) {
      // Keep surface lures / near-surface fish outside the yacht's hull waterline & zone obstacles
      if (p.y == null || p.y > -1.15) {
        const m = clamp(margin, 0.08, 1.5);
        const rxH = 1.85 + m, rzH = 4.75 + m;
        const dx = p.x, dz = p.z + 0.2;
        const n = Math.hypot(dx / rxH, dz / rzH);
        if (n < 1) {
          if (n > 1e-4) {
            p.x = (dx / n);
            p.z = -0.2 + (dz / n);
          } else {
            p.x = -rxH;
          }
        }
        if (activeZone.id === 'reef') {
          pushOutCircleXZ(p, -38.0, 6.5, 6.2 + m, 1, 0);
          for (const [rx, rz, rRad] of reefStacksSpec) {
            pushOutCircleXZ(p, rx, rz, rRad * 0.95 + m, 1, 0);
          }
          pushOutCircleXZ(p, -36.1, -58.3, 0.85 + m, 1, 0);
          pushOutCircleXZ(p, 28.1, -92.9, 0.85 + m, -1, 0);
        } else if (activeZone.id === 'trench') {
          pushOutCircleXZ(p, -34.0, 29.0, 2.8 + m, 1, -1);
        }
      }
      return p;
    },
    defaults: { time: 'morning', weather: 'clear' },
    fog: makeFog(0xc8d6e0, 0.0012, 0.02),
    underTint: activeZone.underTint,
    underFogDensity: activeZone.underFogDensity,
    deckStations: stationDefs,
    stationId: 'port',
    seaZones: seaZoneDefs,
    seaZoneId: 'kuroshio',
    zoneGroups: {
      reef: reefGroup,
      kuroshio: kuroshioGroup,
      trench: trenchGroup,
      coast: coastLandGroup,
      vista: vistaHorizon,
      sternWake: sternWakeGroup
    },
    setStation(id, { instant = false, silent = false } = {}) {
      const st = stationDefs.find((s) => s.id === id) || stationDefs[0];
      spot.stationId = st.id;
      stationGoalPos.copy(st.pos);
      stationGoalLook.copy(st.look);
      if (instant) {
        spot.angler.copy(stationGoalPos);
        spot.look.copy(stationGoalLook);
      }
      const info = {
        id: st.id,
        station: st,
        angler: spot.angler,
        look: spot.look,
        goalPos: stationGoalPos,
        goalLook: stationGoalLook,
        instant: !!instant,
        yaw: Math.atan2(-stationGoalLook.x, -stationGoalLook.z),
        pitch: Math.asin(clamp(stationGoalLook.y, -1, 1))
      };
      if (!silent) bus.emit('sea-station', info);
      return info;
    },
    setSeaZone(id, { instant = false, silent = false } = {}) {
      const zn = seaZoneDefs.find((z) => z.id === id) || seaZoneDefs[1];
      activeZone = zn;
      spot.seaZoneId = zn.id;
      spot.depthAt = (x, z) => zn.depthFn(x || 0, z || 0);
      spot.heightFn = (x, z) => -zn.depthFn(x || 0, z || 0);
      spot.underTint = zn.underTint;
      spot.underFogDensity = zn.underFogDensity;
      if (spot.fog && zn.fogDensity != null) spot.fog.density = zn.fogDensity;
      zoneGoalDeep.set(zn.deep);
      zoneGoalShallow.set(zn.shallow);
      zoneGoalUnderFog.set(zn.underFog);
      if (instant) {
        water.uniforms.uDeep.value.copy(zoneGoalDeep);
        water.uniforms.uShallow.value.copy(zoneGoalShallow);
        water.uniforms.uUnderFog.value.copy(zoneGoalUnderFog);
      }
      syncSeaZoneScene(zn.id);
      rebuildSeaCover();
      const info = { id: zn.id, zone: zn, depthRange: zn.depthRange, depthAt: spot.depthAt };
      if (!silent) bus.emit('sea-zone', info);
      return info;
    },
    boat: {
      hull: b,
      ride,
      update(dt, t) {
        return ride.update(dt, t);
      }
    },
    update(dt, t) {
      // Smoothly transition angler deck station & gaze vector when setStation() is invoked
      const ks = 1 - Math.exp(-6.5 * Math.max(0, dt));
      if (spot.angler.distanceToSquared(stationGoalPos) > 1e-6) {
        spot.angler.lerp(stationGoalPos, ks);
      } else {
        spot.angler.copy(stationGoalPos);
      }
      if (spot.look.distanceToSquared(stationGoalLook) > 1e-6) {
        spot.look.lerp(stationGoalLook, ks).normalize();
      } else {
        spot.look.copy(stationGoalLook);
      }

      // Smoothly transition ocean deep/shallow absorption colors when setSeaZone() changes ground
      const kz = 1 - Math.exp(-2.8 * Math.max(0, dt));
      water.uniforms.uDeep.value.lerp(zoneGoalDeep, kz);
      water.uniforms.uShallow.value.lerp(zoneGoalShallow, kz);
      water.uniforms.uUnderFog.value.lerp(zoneGoalUnderFog, kz);

      // Always-on twin-propeller stern whitewater wake riding ocean swells behind transom
      for (const pl of wakePlumes) {
        const gp = pl.geo.attributes.position;
        const bxz = pl.baseXZ;
        for (let i = 0; i < gp.count; i++) {
          const wx = b.position.x + bxz[i * 2] + Math.sin(t * 2.6 + i * 0.25) * 0.08 * pl.sx;
          const wz = b.position.z + bxz[i * 2 + 1];
          gp.setXYZ(i, wx, water.heightAt(wx, wz, t) + 0.036, wz);
        }
        gp.needsUpdate = true;
      }
      for (const pb of propBoils) {
        const bx = b.position.x + pb.sx * 0.46;
        const bz = b.position.z - 6.38;
        pb.mesh.position.set(bx, water.heightAt(bx, bz, t) + 0.045, bz);
        pb.mesh.rotation.z = t * 2.4 * pb.sx;
        const pulse = 0.88 + 0.16 * Math.sin(t * 9.5 + pb.sx);
        pb.mesh.scale.setScalar(pulse);
        pb.mat.opacity = 0.68 + 0.16 * Math.cos(t * 8.2 - pb.sx);
      }

      // Zone-specific live 3D animations (only tick active zone to save CPU!)
      if (activeZone.id === 'reef') {
        const lampI = 2.2 + Math.sin(t * 1.65) * 1.6;
        if (lhHeadland.userData.lamp) lhHeadland.userData.lamp.material.emissiveIntensity = lampI;
        if (lh.userData.lamp) lh.userData.lamp.material.emissiveIntensity = 2.0 + Math.cos(t * 1.4) * 1.4;
        for (const bb of reefBuoys) {
          bb.position.y = water.heightAt(bb.position.x, bb.position.z, t) - 0.1;
          bb.rotation.z = Math.sin(t * 0.9 + bb.position.x) * 0.15;
        }
        for (const sr of reefSurfRings) {
          const wy = water.heightAt(sr.x, sr.z, t);
          sr.mesh.position.y = wy + 0.05;
          const surge = 0.92 + 0.15 * Math.sin(t * 1.85 + sr.phase);
          sr.mesh.scale.set(sr.baseScale * surge, (sr.stretchZ || 1) * sr.baseScale * surge, 1);
          sr.mat.opacity = 0.56 + 0.26 * (0.5 + 0.5 * Math.sin(t * 1.85 + sr.phase));
        }
        for (const pg of reefPerchedGulls) {
          pg.mesh.rotation.y = pg.baseRy + Math.sin(t * 1.3 + pg.phase) * 0.28;
          pg.mesh.position.y = pg.baseY + Math.sin(t * 2.1 + pg.phase) * 0.015;
        }
      } else if (activeZone.id === 'kuroshio') {
        // Conform Kuroshio convergence seam ribbon to live swells
        for (let i = 0; i < seamPos.count; i++) {
          const wx = seamBaseXZ[i * 2] + Math.sin(t * 0.55 + seamBaseXZ[i * 2 + 1] * 0.04) * 0.45;
          const wz = seamBaseXZ[i * 2 + 1];
          seamPos.setXYZ(i, wx, water.heightAt(wx, wz, t) + 0.045, wz);
        }
        seamPos.needsUpdate = true;

        // Boiling silver baitball patch + 16 wheeling & plunge-diving seabirds
        const boilCx = -35.5 + Math.sin(t * 0.14) * 5.5;
        const boilCz = 8.0 + Math.cos(t * 0.11) * 9.5;
        const boilWy = water.heightAt(boilCx, boilCz, t);
        kuroBoilCore.position.set(boilCx, boilWy + 0.05, boilCz);
        kuroBoilCore.rotation.z = t * 0.22;
        kuroBoilCore.scale.setScalar(0.92 + 0.12 * Math.sin(t * 3.1));
        for (const br of kuroBoilRings) {
          const u = (t * 0.62 + br.phase) % 1;
          const rx = boilCx + br.offX;
          const rz = boilCz + br.offZ;
          br.mesh.position.set(rx, water.heightAt(rx, rz, t) + 0.055, rz);
          br.mesh.scale.setScalar(1.2 + u * 5.4);
          br.mat.opacity = (1 - u) * 0.46;
        }
        for (let i = 0; i < KURO_GULL_COUNT; i++) {
          const gs = kuroGullSeeds[i];
          const ang = gs.ang0 + t * gs.spd;
          const diveCyc = ((t + gs.diveOffset) % gs.divePeriod) / gs.divePeriod;
          const diving = diveCyc < 0.22 ? Math.sin((diveCyc / 0.22) * Math.PI) : 0;
          const rNow = gs.rad * lerp(1.0, 0.32, diving);
          const gx = boilCx + Math.cos(ang) * rNow;
          const gz = boilCz + Math.sin(ang) * rNow;
          const gy = lerp(boilWy + gs.alt + Math.sin(t * 2.2 + i) * 0.38, boilWy + 0.28, diving);
          const dirSign = gs.spd >= 0 ? 1 : -1;
          const yaw = Math.atan2(-Math.sin(ang) * dirSign, Math.cos(ang) * dirSign);
          const pitch = diving > 0.02 ? (diveCyc < 0.11 ? 0.65 * diving : -0.55 * diving) : Math.sin(t * 3.4 + i) * 0.06;
          const bank = dirSign * (0.26 + diving * 0.24);
          kuroGullDummy.position.set(gx, gy, gz);
          kuroGullDummy.rotation.set(pitch, yaw, bank, 'YXZ');
          const flapY = 1 + Math.sin(t * 9.2 + i * 1.3) * 0.18 * (1 - diving * 0.6);
          kuroGullDummy.scale.set(gs.scale, gs.scale * flapY, gs.scale);
          kuroGullDummy.updateMatrix();
          kuroBirds.setMatrixAt(i, kuroGullDummy.matrix);
        }
        kuroBirds.instanceMatrix.needsUpdate = true;

        sisterYacht.position.y = water.heightAt(sisterYacht.position.x, sisterYacht.position.z, t) - 0.10;
        sisterYacht.rotation.z = Math.sin(t * 0.72) * 0.055;
        sisterYacht.rotation.x = Math.cos(t * 0.58) * 0.035;
      } else if (activeZone.id === 'trench') {
        // NOAA oceanographic weather buoy bobbing & flashing amber double-pulse beacon
        const bx = noaaBuoy.position.x, bz = noaaBuoy.position.z;
        const wyC = water.heightAt(bx, bz, t);
        const wyX = water.heightAt(bx + 1.6, bz, t) - water.heightAt(bx - 1.6, bz, t);
        const wyZ = water.heightAt(bx, bz + 1.6, t) - water.heightAt(bx, bz - 1.6, t);
        noaaBuoy.position.y = wyC - 0.08;
        noaaBuoy.rotation.z = clamp(wyX * 0.22, -0.18, 0.18);
        noaaBuoy.rotation.x = clamp(-wyZ * 0.22, -0.18, 0.18);
        if (noaaBuoy.userData.surfRing) {
          noaaBuoy.userData.surfRing.position.y = wyC + 0.045;
          noaaBuoy.userData.surfRing.scale.setScalar(0.94 + 0.10 * Math.sin(t * 1.9));
        }
        const cyc = t % 3.2;
        const flash = (cyc < 0.18 || (cyc > 0.42 && cyc < 0.60)) ? 1.0 : 0.08;
        if (noaaBuoy.userData.beaconMat) noaaBuoy.userData.beaconMat.emissiveIntensity = 0.45 + flash * 4.2;
        if (noaaBuoy.userData.haloMat) noaaBuoy.userData.haloMat.opacity = 0.06 + flash * 0.86;

        containerShip.position.y = water.heightAt(containerShip.position.x, containerShip.position.z, t) * 0.35 - 0.4;
        containerShip.rotation.z = Math.sin(t * 0.32) * 0.018;
      }
    },
    dispose() {}
  };
  spot.setSeaZone('kuroshio', { instant: true, silent: true });
  return spot;
}

/* ---------- someone else's pond (D0 raids) ---------- */

let SHARED_GUARD_HALO_TEX = null;
function getGuardHaloTex() {
  if (SHARED_GUARD_HALO_TEX) return SHARED_GUARD_HALO_TEX;
  SHARED_GUARD_HALO_TEX = PL.canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.5;
    const gr = g.createRadialGradient(cx, cy, 14, cx, cy, 62);
    gr.addColorStop(0.0, 'rgba(255, 224, 120, 0.04)');
    gr.addColorStop(0.48, 'rgba(255, 210, 92, 0.20)');
    gr.addColorStop(0.72, 'rgba(255, 232, 148, 0.78)');
    gr.addColorStop(0.84, 'rgba(255, 196, 72, 0.42)');
    gr.addColorStop(1.0, 'rgba(255, 176, 48, 0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255, 244, 186, 0.85)';
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(cx, cy, 46, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(255, 214, 102, 0.45)';
    g.lineWidth = 1.4;
    g.setLineDash([7, 5]);
    g.beginPath();
    g.arc(cx, cy, 54, 0, Math.PI * 2);
    g.stroke();
  });
  return SHARED_GUARD_HALO_TEX;
}

function makeGuardHalo(lenM) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    map: getGuardHaloTex(),
    color: 0xffdf88,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  disc.rotation.x = -Math.PI / 2;
  disc.scale.set(Math.max(0.58, lenM * 1.18), Math.max(0.76, lenM * 1.52), 1);
  disc.renderOrder = 6.5;
  disc.userData.keep = true;
  grp.add(disc);
  grp.userData.keep = true;
  grp.userData.disc = disc;
  return grp;
}

function isSaltwaterSpecies(id) {
  const sp = SPECIES_REF[id];
  if (!sp || !sp.where) return false;
  const hasSea = !!(sp.where.harbor || sp.where.coast);
  const hasFresh = !!(sp.where.reservoir || sp.where.villa || sp.where.stream || sp.where.surge || sp.where.ditch);
  return hasSea && !hasFresh;
}

function pickNeighborPool(preferredIds, zhHints, wantSalt) {
  const out = [];
  const add = (id) => {
    if (!id || !SPECIES_REF[id] || out.includes(id)) return;
    if (isSaltwaterSpecies(id) !== wantSalt) return;
    out.push(id);
  };
  for (const id of preferredIds) add(id);
  for (const hint of zhHints) {
    for (const [id, sp] of Object.entries(SPECIES_REF)) {
      if (sp && sp.zh && sp.zh.includes(hint)) add(id);
    }
  }
  if (out.length < 4) {
    for (const [id] of Object.entries(SPECIES_REF)) {
      add(id);
      if (out.length >= 6) break;
    }
  }
  return out;
}

export function buildNeighbor(ctx) {
  const root = new THREE.Group();
  const rng = seeded((Date.now() / 1000) | 0);
  const cx = 0, cz = -6.5, R = 6.5;
  const RZ = R / 1.25; // 5.2 m
  const h = (x, z) => {
    const r = Math.hypot(x - cx, (z - cz) * 1.25) / R;
    if (r < 1) {
      const t = 1 - r;
      const shoreLip = 0.10 + 0.28 * smooth(0.00, 0.05, t);
      const plunge = 1.55 * smooth(0.04, 0.24, t);
      const basin = 1.15 * smooth(0.18, 0.74, t);
      const centerPocket = 0.36 * Math.exp(-Math.pow((x - cx) / 1.9, 2) - Math.pow((z - (cz + 0.8)) / 1.25, 2));
      return -(shoreLip + plunge + basin + centerPocket);
    }
    return 0.3 + Math.max(0, fbm(x * 0.05, z * 0.05, 2)) * 0.4;
  };
  root.add(buildTerrain(h, { x0: -40, z0: -40, w: 80, h: 60, res: 0.5, material: bindRiverbedMap(groundMaterial({
    rockSlope: 0.6, wetBand: 0.12, repeat: 0.7, macro: 0.7,
    warm: [1.04, 1.02, 0.84], cool: [0.8, 0.9, 0.74]
  })) }));
  // beyond the garden: fields rising into wooded hills, then a ridge line in the haze
  {
    const outH = terrainFn((x, z) => {
      const d = Math.hypot(x, z + 6);
      const out = Math.max(0, d - 34);
      const t = smooth(26, 36, d);
      return { y: h(x, z) * (1 - t) + (0.45 + Math.pow(out, 1.05) * 0.32) * t, relief: (4 + out * 0.55) * t, rough: 0.35 * t };
    }, { seed: 26.4, relief: 1, gully: 0.8 });
    const outOut = (x, z) => ((x > -37 && x < 37 && z > -37 && z < 17) ? -60 : outH(x, z));
    root.add(gradedTerrain(outOut, { cx: 0, cz: -6, half: 1000, growth: 0.06, centreRes: 5,
      material: groundMaterial({ rockSlope: 0.64, wetBand: 0.5, repeat: 0.2, rockTop: 190, macro: 0.9, grassTint: 0xe8eed6,
        warm: [1.02, 1.0, 0.8], cool: [0.74, 0.86, 0.72] }) }));
    const pineMapN = tex('pine_card_slimshi.png'); pineMapN.wrapS = pineMapN.wrapT = THREE.ClampToEdgeWrapping;
    const leafMapN = tex('leaves_card_slimshi.png'); leafMapN.wrapS = leafMapN.wrapT = THREE.ClampToEdgeWrapping;
    root.add(mixedForest({
      heightFn: outH, rng, eye: { x: 0, z: 1 }, nearR: 55, shadowR: 0,
      area: { x: -800, z: -900, w: 1600, h: 1100 }, count: Math.round(34000 * Math.max(0.4, (ctx.quality || { grass: 0.7 }).grass)),
      density: (x, z) => {
        const d = Math.hypot(x, z + 6);
        if (d < 46) return 0;
        const y = outH(x, z);
        if (y < 2 || y > 180) return 0;
        return smooth(0.1, 0.55, fbm(x * 0.007 + 5, z * 0.007, 4) + 0.3) * (1 - smooth(140, 180, y));
      },
      species: [
        { key: 'nb-p', tpl: pineTemplate(29, { height: 12 }), mat: foliageMaterial(pineMapN, { sway: 0.1, translucency: 0.2, color: 0xaebfae , leaf: 'evergreen' }), leafMap: pineMapN, leafColor: 0xaebfae, s: [0.8, 1.4], weight: (x, z, y) => 0.5 + smooth(10, 70, y) },
        { key: 'nb-b', tpl: broadleafTemplate(37, { height: 8, crown: 3.4, cards: 56 }), mat: foliageMaterial(leafMapN, { sway: 0.16, translucency: 0.4, color: 0xc0ccaa }), leafMap: leafMapN, leafColor: 0xc0ccaa, s: [0.8, 1.35], weight: (x, z, y) => 1.2 - smooth(20, 110, y) }
      ]
    }));
  }
  root.add(farRidges({ radius: 1500, height: 195, color: 0x51645a, fogColor: 0xc9d9e6, seed: 21, center: [0, -6], layers: 3, jag: 0.85 }));
  root.add(createVistaHorizon('neighbor', { center: [0, -6], innerRadius: 1020, outerRadius: 1340, innerHeight: 340, outerHeight: 450, yOffset: -20 }));
  const bed = bakeBed(h, { x: -10, z: -16, w: 20, h: 20 }, 128, 0, 4.4);
  const water = createPond({ size: 200, deep: 0x0b3028, shallow: 0x3f745e, clarity: 0.68, murk: 0.30, wave: 0.33, bed });
  root.add(water.mesh);
  const stones = [];
  const neighborCurbs = [];
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * Math.PI * 2;
    const ry0 = rng() * 6, sRand = rng();
    const frontGap = Math.sin(a) > 0.82 && Math.abs(Math.cos(a) * R) < 1.85;
    const radMul = frontGap ? 1.04 : 1.02;
    stones.push({
      x: cx + Math.cos(a) * R * radMul,
      y: frontGap ? 0.06 : 0.12,
      z: cz + Math.sin(a) * RZ * radMul,
      ry: ry0,
      s: frontGap ? (0.18 + sRand * 0.05) : (0.25 + sRand * 0.15),
      sy: frontGap ? 0.42 : 1.0
    });
    const tx = -Math.sin(a) * R;
    const tz = Math.cos(a) * RZ;
    const segLen = (Math.hypot(tx, tz) * Math.PI * 2) / 70 * 1.06;
    neighborCurbs.push({
      x: cx + Math.cos(a) * R * 1.018,
      y: frontGap ? 0.08 : 0.10,
      z: cz + Math.sin(a) * RZ * 1.018,
      ry: Math.atan2(-tz, tx),
      len: segLen,
      h: frontGap ? 0.34 : 0.36,
      d: frontGap ? 0.38 : 0.32
    });
  }
  root.add(scanRocks(stones.map((p) => ({ ...p, s: p.s * 2.4 })), { kit: 'slabs', waterY: 0, wet: 0.15, moss: 0.2 }));
  root.add(buildBluestoneCurbBlocks(neighborCurbs));
  // the owner's house, its back door onto the pond; set on the lowest ground under it
  const house = patchJiangnanArchitecture(PL.farmhouse({ w: 13, d: 8 }));
  { let lo = 1e9; for (let x = -6.5; x <= 6.5; x += 1) for (let z = -21; z <= -13; z += 1) lo = Math.min(lo, h(x, z)); house.position.set(0, lo - 0.05, -19); }
  root.add(house);
  // a low yard wall either side of the house, tying it to the garden, framed by Jiangnan Moso bamboo
  for (const sx of [-1, 1]) { const yw = patchJiangnanArchitecture(PL.gardenWall(9, 1.4)); yw.position.set(sx * 11, 0.25, -16); root.add(yw); }
  addCourtyardStonePath(root, h, [[-0.3, -13.4], [-0.1, -11.2], [0.0, -8.8], [0.1, -6.2], [0.2, -3.8], [0.4, -1.6]], { width: 1.38, lift: 0.038 });
  addCourtyardStonePath(root, h, [[1.8, -11.0], [4.4, -8.8], [7.1, -5.5], [9.6, -2.2]], { width: 1.08, lift: 0.038 });
  for (const [bx, bz, sd] of [[-9.6, -13.2, 6], [9.6, -12.8, 7], [-11.2, -4.8, 8]]) {
    const bg = upgradeBambooGroveCutout(PL.bamboo(sd, 9), sd);
    bg.position.set(bx, h(bx, bz), bz);
    root.add(bg);
  }
  const fence = [];
  for (let x = -18; x <= 18; x += 0.5) fence.push({ x, y: 0.3, z: 4, s: 1 });
  const picket = new THREE.BoxGeometry(0.09, 1.1, 0.03); picket.translate(0, 0.55, 0);
  root.add(scatterInstances(picket, new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.8 }), null, fence));
  // an online raid (social_slimshi.js) brings a real player's name and fish in ctx.social
  const soc = ctx && ctx.social;
  const owners = ['T3 的鱼塘', 'E2 的鱼塘', '隔壁老王的鱼塘'];
  const owner = soc ? soc.name : owners[(rng() * owners.length) | 0];
  const board = P.sign(owner, { w: 1.4, h: 0.55, post: 0.9, bg: '#f2ead8', fg: '#2a2a24', border: '#6a5a40' });
  board.position.set(-5.5, 0.3, -1); board.rotation.y = 0.5; root.add(board);
  const chair = new THREE.Group();
  const chairFrame = P.plastic(0xd9ddd6, 0.42);
  const chairFabric = new THREE.MeshStandardMaterial({ color: 0x7a8568, roughness: 0.88 });
  applyOptionalCustomStem(chairFabric, 'map', 'camp_chair_ripstop_canvas_olive', {
    repeat: [1.1, 1.1], srgb: true,
    onApply: (mt) => { mt.color.setHex(0xcdd7ba); }
  });
  applyOptionalCustomStem(chairFabric, 'bumpMap', 'camp_chair_ripstop_canvas_olive', {
    repeat: [1.1, 1.1], srgb: false,
    onApply: (mt) => { mt.bumpScale = 0.012; }
  });
  const seat = P.shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.5), chairFabric)); seat.position.y = 0.45; chair.add(seat);
  const backr = P.shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.05), chairFabric)); backr.position.set(0, 0.72, -0.23); backr.rotation.x = -0.15; chair.add(backr);
  for (const x of [-0.22, 0.22]) for (const z of [-0.22, 0.22]) { const l = P.shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 6), chairFrame)); l.position.set(x, 0.22, z); chair.add(l); }
  chair.position.set(5, 0.3, -1.2); chair.rotation.y = -0.6; root.add(chair);
  const grassBlade = foliageMaterial(null, { sway: 0.15, translucency: 0.3, vertexColors: true, roughness: 0.8 });
  const gc = bladeClump({ seed: 71, blades: 30, radius: 0.22, hMin: 0.1, hMax: 0.3, wBase: 0.006, lean: 0.4, segs: 3 });
  root.add(scatterInstances(gc, grassBlade.mat, grassBlade.depth, samplePoints(1600, { x: -20, z: -16, w: 40, h: 22 }, (x, z, r) => { const y = h(x, z); return y > 0.28 ? { y: y - 0.02, ry: r() * 6, s: 0.8 + r() * 0.5 } : null; }, rng), { castShadow: false }));

  /* ---------- Zone 1: Freshwater Koi Pond ('fresh') Decor ---------- */
  const freshDecor = new THREE.Group();
  {
    // Lush lily pads & lotus blossoms nestled along the back-left & right shelves, leaving center open for netting
    const padPts = [];
    for (let i = 0; i < 38; i++) {
      const cluster = i < 24 ? -1 : 1;
      const ang = cluster < 0 ? (-2.35 + rng() * 1.15) : (-0.75 + rng() * 0.95);
      const rad = 0.56 + rng() * 0.26;
      const px = cx + Math.cos(ang) * R * rad;
      const pz = cz + Math.sin(ang) * RZ * rad;
      if (h(px, pz) < -0.28) {
        padPts.push({ x: px, z: pz, y: 0.012 + rng() * 0.006, ry: rng() * 6.28, s: 0.52 + rng() * 0.52 });
      }
    }
    if (padPts.length) {
      freshDecor.add(mountLotusPadCutout(lilyPads(padPts)));
      for (let i = 0; i < Math.min(6, padPts.length); i++) {
        const p = padPts[(i * 5) % padPts.length];
        const fl = P.bakeStatic(lotusFlower(i % 2 ? 0xf3b4c4 : 0xf8eef0));
        fl.position.set(p.x + 0.08, 0.038, p.z - 0.05);
        fl.scale.setScalar(0.82 + rng() * 0.32);
        freshDecor.add(fl);
      }
      freshDecor.add(scatterCutoutCards('foliage_lotus_blossom_petals_cutout', padPts.filter((_, i) => i % 7 === 0).map((p, i) => ({
        x: p.x + (i % 2 ? 0.07 : -0.07), y: 0.078, z: p.z + (i % 3 ? 0.08 : -0.05), ry: i * 0.94, s: 0.68 + (i % 4) * 0.08
      })), { width: 1.00, height: 0.98, sway: 0.16, translucency: 0.50, color: 0xf8e7ee, tint: 0.10 }));
    }
    // Submerged soft pondweed tufts on the freshwater silt bed
    const fwMat = foliageMaterial(null, { sway: 0.42, translucency: 0.25, vertexColors: true, roughness: 0.65 });
    const fwGeo = bladeClump({
      seed: 73, blades: 14, radius: 0.22, hMin: 0.32, hMax: 0.72, wBase: 0.016, lean: 0.38, segs: 4,
      green: [0.16, 0.34, 0.16], tip: [0.34, 0.52, 0.22], dry: [0.28, 0.32, 0.15], dryShare: 0.12
    });
    const fwPts = samplePoints(64, { x: cx - R, z: cz - RZ, w: R * 2, h: RZ * 2 }, (x, z, r) => {
      const y = h(x, z);
      if (y > -0.45 || y < -1.25) return null;
      return { y, ry: r() * 6.28, s: 0.65 + r() * 0.45 };
    }, rng);
    if (fwPts.length) freshDecor.add(scatterInstances(fwGeo, fwMat.mat, fwMat.depth, fwPts, { castShadow: false }));
    addVallisneriaBed(freshDecor, h, { x: cx - R * 0.9, z: cz - RZ * 0.9, w: R * 1.8, h: RZ * 1.8 }, 34, rng);
    const fSign = P.sign('淡水锦鲤塘\nFRESHWATER KOI', { w: 1.05, h: 0.42, post: 0.72, bg: '#e8f2e6', fg: '#1d3b2c', border: '#4e7a5e' });
    fSign.position.set(-4.4, 0.3, -2.4); fSign.rotation.y = 0.52;
    freshDecor.add(fSign);
  }
  freshDecor.traverse((o) => { o.userData.keep = true; });
  root.add(freshDecor);
  root.add(scatterCutoutCards('foliage_shore_wildflower_sedge_cutout', samplePoints(28, { x: -18, z: -15.5, w: 36, h: 18 }, (x, z, r) => {
    const y = h(x, z);
    if (y < 0.26 || y > 0.85) return null;
    if (Math.hypot(x, z + 1.5) < 5.0) return null;
    return { x, y: y - 0.02, z, ry: r() * 6, s: 0.60 + r() * 0.32, sy: 0.84 + r() * 0.22 };
  }, rng), { width: 1.15, height: 1.35, sway: 0.16, translucency: 0.44, color: 0xe5dcc8, tint: 0.18 }));

  /* ---------- Zone 2: Saltwater Seafood Pool ('salt') Decor & Coral-Sand Bed ---------- */
  const saltDecor = new THREE.Group();
  {
    // Contoured coral-sand & shell-gravel pool liner switching the pond bed to marine reef style
    const sandTex = PL.canvasTex(256, 256, (g, w, h2) => {
      g.fillStyle = '#d7d1be';
      g.fillRect(0, 0, w, h2);
      for (let i = 0; i < 900; i++) {
        const shade = 185 + ((Math.random() * 60) | 0);
        g.fillStyle = `rgba(${shade},${shade - 4},${shade - 16},${0.22 + Math.random() * 0.35})`;
        g.beginPath();
        g.arc(Math.random() * w, Math.random() * h2, 0.8 + Math.random() * 2.8, 0, Math.PI * 2);
        g.fill();
      }
      for (let i = 0; i < 45; i++) {
        g.fillStyle = `rgba(92, 128, 132, ${0.12 + Math.random() * 0.16})`;
        g.beginPath();
        g.ellipse(Math.random() * w, Math.random() * h2, 6 + Math.random() * 14, 4 + Math.random() * 10, Math.random() * 3, 0, Math.PI * 2);
        g.fill();
      }
    });
    sandTex.wrapS = sandTex.wrapT = THREE.RepeatWrapping;
    sandTex.repeat.set(5, 5);
    const bedGeo = new THREE.PlaneGeometry(R * 2.06, RZ * 2.06, 44, 36);
    bedGeo.rotateX(-Math.PI / 2);
    const bPos = bedGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const vx = bPos.getX(i) + cx, vz = bPos.getZ(i) + cz;
      const rr = Math.hypot((vx - cx) / R, (vz - cz) / RZ);
      const sinkEdge = smooth(0.88, 1.04, rr) * 0.32;
      bPos.setXYZ(i, vx, h(vx, vz) + 0.03 - sinkEdge, vz);
    }
    bedGeo.computeVertexNormals();
    const sandMat = new THREE.MeshStandardMaterial({
      map: sandTex,
      normalMap: tex('concrete_normal_slimshi.jpg', { repeat: 5, srgb: false }),
      color: 0xdce4de,
      roughness: 0.88
    });
    const saltBedMesh = new THREE.Mesh(bedGeo, sandMat);
    saltBedMesh.receiveShadow = true;
    saltDecor.add(saltBedMesh);

    // Submerged reef outcrops & coastal tide-rocks inside the marine pool
    const reefPts = [];
    for (const [ang, rad, sc] of [[-2.4, 0.66, 0.55], [-0.65, 0.68, 0.50], [2.25, 0.62, 0.44], [-1.55, 0.72, 0.48]]) {
      const rx = cx + Math.cos(ang) * R * rad, rz = cz + Math.sin(ang) * RZ * rad;
      reefPts.push({ x: rx, y: h(rx, rz) + 0.08, z: rz, ry: rng() * 6.28, s: sc * 2.2, sy: 0.75 });
    }
    saltDecor.add(scanRocks(reefPts, { kit: 'boulders', waterY: 0, wet: 1.4, moss: 0.32, tint: 0x7c8a8e, sink: 0.25, shadow: false }));

    // Swaying marine kelp & wakame ribbons rooted around the reef rocks
    const kelpMat = foliageMaterial(null, { sway: 0.65, translucency: 0.36, vertexColors: true, roughness: 0.48 });
    const kelpGeo = bladeClump({
      seed: 83, blades: 16, radius: 0.26, hMin: 0.42, hMax: 0.96, wBase: 0.032, lean: 0.45, segs: 6,
      green: [0.12, 0.29, 0.24], tip: [0.34, 0.46, 0.20], dry: [0.40, 0.26, 0.16], dryShare: 0.28
    });
    const kelpPts = samplePoints(78, { x: cx - R, z: cz - RZ, w: R * 2, h: RZ * 2 }, (x, z, r) => {
      const y = h(x, z);
      if (y > -0.42 || y < -1.28) return null;
      const rr = Math.hypot((x - cx) / R, (z - cz) / RZ);
      if (rr < 0.36 && r() < 0.75) return null;
      return { y: y + 0.02, ry: r() * 6.28, s: 0.72 + r() * 0.52 };
    }, rng);
    if (kelpPts.length) saltDecor.add(scatterInstances(kelpGeo, kelpMat.mat, kelpMat.depth, kelpPts, { castShadow: false }));

    const sSign = P.sign('海水海鲜池\nSALTWATER POOL', { w: 1.05, h: 0.42, post: 0.72, bg: '#e2f1f6', fg: '#12364a', border: '#3c7c96' });
    sSign.position.set(-4.4, 0.3, -2.4); sSign.rotation.y = 0.52;
    saltDecor.add(sSign);
  }
  saltDecor.traverse((o) => { o.userData.keep = true; });
  saltDecor.visible = false;
  root.add(saltDecor);

  /* ---------- Dual Pond Fish Populations ('fresh' vs 'salt') ---------- */
  const freshPoolIds = pickNeighborPool(
    ['koi', 'goldenkoi', 'blackcarp', 'mandarin', 'bream', 'goldencrucian', 'culter', 'topmouth', 'crucian'],
    ['锦鲤', '黄金锦鲤', '青鱼', '鳜', '团头鲂', '黄金鲫', '翘嘴'],
    false
  );
  const saltPoolIds = pickNeighborPool(
    ['seabream', 'grouper', 'yellowtail', 'seabass', 'flounder', 'oliveflounder', 'halibut', 'mahimahi', 'dorado'],
    ['真鲷', '龙趸', '石斑', '黄条鰤', '海鲈', '牙鲆', '鬼头刀', '鲯鳅'],
    true
  );

  function buildZoneFishList(zoneId, rawEntries) {
    const list = rawEntries.map((f0, idx) => {
      const id = SPECIES_REF[f0.id] ? f0.id : (zoneId === 'salt' ? saltPoolIds[0] : freshPoolIds[0]);
      const sp = SPECIES_REF[id];
      const q = clamp(Math.round(f0.q != null ? f0.q : 48 + rng() * 48), 25, 100);
      const L = f0.cm || (sp.len[0] + (sp.len[1] - sp.len[0]) * Math.pow(q / 100, 0.9));
      const sc = clamp(L / 100, 0.28, 0.74);
      const f = buildFish(sp.look, { detail: 0.5 });
      f.group.scale.setScalar(sc);
      f.group.userData.keep = true;
      root.add(f.group);
      return {
        id,
        q,
        cm: L,
        len: sc,
        zoneId,
        f,
        pondId: f0.pondId || null,
        guarded: !!f0.guarded,
        guardHalo: null,
        guardPulse: 0,
        phase: rng() * Math.PI * 2 + idx * 0.55,
        r: 0.26 + rng() * 0.54,
        speed: 0.58 + rng() * 0.46,
        depth: 0.22 + rng() * 0.28,
        wob: rng() * 9,
        dart: 0,
        offX: 0,
        offZ: 0,
        fleeVx: 0,
        fleeVz: 0,
        alive: true
      };
    });
    // Protected fish live indoors in the owner's Ecological Giant Tank; outdoor pond holds only unguarded fish!
    for (const s of list) {
      if (s.guarded) {
        s.guardHalo = makeGuardHalo(s.len);
        root.add(s.guardHalo);
      }
    }
    return list;
  }

  const socFish = soc && Array.isArray(soc.fish) ? soc.fish.filter((x) => x && SPECIES_REF[x.id] && !x.guarded) : [];
  const socFresh = socFish.filter((x) => !isSaltwaterSpecies(x.id)).slice(0, 12);
  const socSalt = socFish.filter((x) => isSaltwaterSpecies(x.id)).slice(0, 12);

  const defaultFreshEntries = Array.from({ length: 10 }, (_, i) => {
    const id = freshPoolIds[i % freshPoolIds.length];
    const q0 = i < 2 ? Math.round(85 + rng() * 14) : Math.round(45 + rng() * 46);
    const sp0 = SPECIES_REF[id];
    return { id, q: q0, guarded: false, cm: sp0.len[0] + (sp0.len[1] - sp0.len[0]) * Math.pow(q0 / 100, 0.9) };
  });
  const defaultSaltEntries = Array.from({ length: 10 }, (_, i) => {
    const id = saltPoolIds[i % saltPoolIds.length];
    const q0 = i < 2 ? Math.round(85 + rng() * 14) : Math.round(46 + rng() * 46);
    const sp0 = SPECIES_REF[id];
    return { id, q: q0, guarded: false, cm: sp0.len[0] + (sp0.len[1] - sp0.len[0]) * Math.pow(q0 / 100, 0.9) };
  });

  const zoneFishes = {
    fresh: buildZoneFishList('fresh', socFresh.length ? socFresh : defaultFreshEntries),
    salt: buildZoneFishList('salt', socSalt.length ? socSalt : defaultSaltEntries)
  };
  const fishes = [];

  const pondZones = [
    {
      id: 'fresh',
      zh: '淡水锦鲤塘',
      en: 'Freshwater Koi Pond',
      deep: 0x0b3028,
      shallow: 0x3f745e,
      clarity: 0.68,
      murk: 0.30,
      anglerPos: new THREE.Vector3(-0.26, h(-0.26, -1.06) + 1.68, -1.06),
      look: new THREE.Vector3(0.03, -0.30, -1).normalize()
    },
    {
      id: 'salt',
      zh: '海水海鲜池',
      en: 'Saltwater Seafood Pool',
      deep: 0x052f48,
      shallow: 0x1d7d90,
      clarity: 0.56,
      murk: 0.38,
      anglerPos: new THREE.Vector3(0.30, h(0.30, -1.06) + 1.68, -1.06),
      look: new THREE.Vector3(-0.04, -0.30, -1).normalize()
    }
  ];
  for (const pz of pondZones) Object.defineProperty(pondZones, pz.id, { value: pz, enumerable: false });

  const goalDeep = new THREE.Color(pondZones[0].deep);
  const goalShallow = new THREE.Color(pondZones[0].shallow);
  let goalMurk = pondZones[0].murk;
  let goalClarity = pondZones[0].clarity;
  let walkAnim = null;

  const angler = pondZones[0].anglerPos.clone();
  const lookVec = pondZones[0].look.clone();

  function syncZoneVisibility(activeId) {
    const isFresh = activeId === 'fresh';
    freshDecor.visible = isFresh;
    freshDecor.userData.keepHidden = !isFresh;
    saltDecor.visible = !isFresh;
    saltDecor.userData.keepHidden = isFresh;
    for (const zid of ['fresh', 'salt']) {
      const on = zid === activeId;
      for (const s of zoneFishes[zid]) {
        const vis = on && s.alive;
        s.f.group.visible = vis;
        s.f.group.userData.keepHidden = !vis;
        if (s.guardHalo) {
          s.guardHalo.visible = vis && !!s.guarded;
          s.guardHalo.userData.keepHidden = !(vis && !!s.guarded);
        }
      }
    }
    fishes.length = 0;
    fishes.push(...zoneFishes[activeId]);
  }

  // Clamp fish center & nose/tail (accounting for half-length s.len * 0.55) strictly inside stone wall
  const STONE_WALL_INSET = 0.62;
  function constrainInPond(s, x, z, dirX, dirZ) {
    const halfLen = (s.len || 0.45) * 0.55;
    const limRx = Math.max(1.2, R - STONE_WALL_INSET - halfLen);
    const limRz = Math.max(1.0, RZ - STONE_WALL_INSET - halfLen);
    const dx = x - cx, dz = z - cz;
    const norm = Math.hypot(dx / limRx, dz / limRz);
    if (norm > 1) {
      x = cx + dx / norm;
      z = cz + dz / norm;
    }
    // Also verify nose & tail tips along swimming heading cannot poke into sloped stone bank
    const wallRx = R - STONE_WALL_INSET + 0.04;
    const wallRz = RZ - STONE_WALL_INSET + 0.04;
    for (const sgn of [1, -1]) {
      const tx = x + dirX * halfLen * sgn;
      const tz = z + dirZ * halfLen * sgn;
      const tn = Math.hypot((tx - cx) / wallRx, (tz - cz) / wallRz);
      if (tn > 1) {
        const pullBack = (tn - 1) * Math.min(wallRx, wallRz) + 0.03;
        x -= (tx - cx) / Math.max(1e-3, Math.hypot(tx - cx, tz - cz)) * pullBack;
        z -= (tz - cz) / Math.max(1e-3, Math.hypot(tx - cx, tz - cz)) * pullBack;
      }
    }
    return [x, z];
  }

  const spot = {
    id: 'neighbor', root, water, heightFn: h, angler, look: lookVec, shoreZ: 0, owner,
    cast: { minDist: 0, maxDist: 0 }, fishZone: (x, z) => h(x, z) < -0.4, depthAt: (x, z) => Math.max(0, -h(x, z)),
    solidTopAt(x, z) {
      if (h(x, z) >= -0.04) return Math.max(h(x, z), 0.26);
      return -Infinity;
    },
    clampInWater(p, margin = 0.25) {
      const m = clamp(margin, 0.08, 1.6);
      const limRx = Math.max(1.2, R - STONE_WALL_INSET - m);
      const limRz = Math.max(1.0, RZ - STONE_WALL_INSET - m);
      const dx = p.x - cx, dz = p.z - cz;
      const norm = Math.hypot(dx / limRx, dz / limRz);
      if (norm > 1) {
        p.x = cx + dx / norm;
        p.z = cz + dz / norm;
      }
      return p;
    },
    defaults: { time: 'noon', weather: 'clear' }, fog: makeFog(0xc9d9e6, 0.0015, 0.05),
    pondZones,
    pondZoneId: 'fresh',
    fishes,
    zoneFishes,
    setPondZone(zid, opts = {}) {
      const zn = pondZones.find((z) => z.id === zid) || pondZones[0];
      const changed = spot.pondZoneId !== zn.id;
      spot.pondZoneId = zn.id;
      syncZoneVisibility(zn.id);
      spot.fishes = fishes;
      goalDeep.set(zn.deep);
      goalShallow.set(zn.shallow);
      goalMurk = zn.murk;
      goalClarity = zn.clarity;
      const gm = (opts && opts.game) || spot.game || (ctx && ctx.game);
      if (opts.instant) {
        spot.angler.copy(zn.anglerPos);
        spot.look.copy(zn.look);
        water.uniforms.uDeep.value.copy(goalDeep);
        water.uniforms.uShallow.value.copy(goalShallow);
        water.uniforms.uMurk.value = goalMurk;
        if (water.uniforms.uClarity) water.uniforms.uClarity.value = goalClarity;
        walkAnim = null;
      } else {
        if (gm && typeof gm.startWalkIn === 'function') gm.startWalkIn(0.85);
        walkAnim = {
          t: 0,
          dur: 0.85,
          fromPos: spot.angler.clone(),
          toPos: zn.anglerPos.clone(),
          fromLook: spot.look.clone(),
          toLook: zn.look.clone()
        };
      }
      if (!opts.silent && (changed || !spot._zoneEmitted)) {
        spot._zoneEmitted = true;
        bus.emit('neighbor-zone', zn.id);
      }
      return zn;
    },
    update(dt, t) {
      // Smooth first-person walk-over step & water optical transition when switching pond zones
      if (walkAnim) {
        walkAnim.t += dt;
        const u = clamp(walkAnim.t / walkAnim.dur, 0, 1);
        const e = u * u * (3 - 2 * u);
        spot.angler.lerpVectors(walkAnim.fromPos, walkAnim.toPos, e);
        spot.angler.y = walkAnim.toPos.y + Math.sin(u * Math.PI * 2) * 0.032 * (1 - u);
        spot.look.lerpVectors(walkAnim.fromLook, walkAnim.toLook, e).normalize();
        if (u >= 1) {
          spot.angler.copy(walkAnim.toPos);
          spot.look.copy(walkAnim.toLook);
          walkAnim = null;
        }
      }
      const kw = 1 - Math.exp(-6.0 * Math.max(0, dt));
      water.uniforms.uDeep.value.lerp(goalDeep, kw);
      water.uniforms.uShallow.value.lerp(goalShallow, kw);
      water.uniforms.uMurk.value = lerp(water.uniforms.uMurk.value, goalMurk, kw);
      if (water.uniforms.uClarity) water.uniforms.uClarity.value = lerp(water.uniforms.uClarity.value, goalClarity, kw);

      // Gently bubble the marine pool's submerged reef rocks
      if (spot.pondZoneId === 'salt' && ctx && ctx.fx && ctx.fx.bubbles && Math.random() < dt * 2.5) {
        ctx.fx.bubbles(cx - 2.6, -0.75, cz - 1.8, 2);
      }

      for (const s of fishes) {
        if (!s.alive) {
          if (s.guardHalo) s.guardHalo.visible = false;
          continue;
        }
        s.dart = Math.max(0, s.dart - dt);
        s.guardPulse = Math.max(0, (s.guardPulse || 0) - dt * 2.2);
        // Flee offset decay when startled by an empty net splash
        s.offX += (s.fleeVx || 0) * dt;
        s.offZ += (s.fleeVz || 0) * dt;
        const dampV = Math.exp(-3.4 * dt);
        s.fleeVx = (s.fleeVx || 0) * dampV;
        s.fleeVz = (s.fleeVz || 0) * dampV;
        const dampOff = Math.exp(-1.2 * dt);
        s.offX *= dampOff;
        s.offZ *= dampOff;

        s.phase += dt * s.speed * 0.15 * (1 + s.dart * 2.6);
        const halfLen = (s.len || 0.45) * 0.55;
        const orbitRx = Math.max(1.1, R - STONE_WALL_INSET - halfLen - 0.12) * s.r;
        const orbitRz = Math.max(0.95, RZ - STONE_WALL_INSET - halfLen - 0.12) * s.r;
        const rawX = cx + Math.cos(s.phase + s.wob) * orbitRx + s.offX;
        const rawZ = cz + Math.sin(s.phase * 1.2 + s.wob) * orbitRz + s.offZ;
        const rawNx = cx + Math.cos(s.phase + 0.02 + s.wob) * orbitRx + s.offX + (s.fleeVx || 0) * 0.08;
        const rawNz = cz + Math.sin((s.phase + 0.02) * 1.2 + s.wob) * orbitRz + s.offZ + (s.fleeVz || 0) * 0.08;
        let dirX = rawNx - rawX, dirZ = rawNz - rawZ;
        const dl = Math.hypot(dirX, dirZ) || 1;
        dirX /= dl; dirZ /= dl;

        const [x, z] = constrainInPond(s, rawX, rawZ, dirX, dirZ);
        s.offX = clamp(s.offX - (rawX - x), -2.2, 2.2);
        s.offZ = clamp(s.offZ - (rawZ - z), -2.2, 2.2);
        const bedY = h(x, z);
        const safeY = clamp(-s.depth, bedY + 0.12 + (s.len || 0.4) * 0.14, -0.14 - (s.len || 0.4) * 0.07);

        s.f.group.position.set(x, safeY, z);
        s.f.group.lookAt(x + dirX, safeY, z + dirZ);
        s.f.animate(t + s.wob, { speed: s.speed + s.dart * 2, bend: 0.2 });

        if (s.guardHalo && s.guarded) {
          s.guardHalo.visible = true;
          s.guardHalo.position.set(x, Math.min(-0.03, safeY + (s.len || 0.4) * 0.12), z);
          s.guardHalo.rotation.y = Math.atan2(dirX, dirZ);
          const pulse = 1 + Math.sin(t * 3.2 + s.wob) * 0.05 + (s.guardPulse || 0) * 0.18;
          s.guardHalo.scale.setScalar(pulse);
          s.guardHalo.userData.disc.material.opacity = clamp(0.76 + Math.sin(t * 4.1 + s.wob) * 0.12 + (s.guardPulse || 0) * 0.22, 0.5, 1.0);
        }
      }
    },
    /* dynamite here kills the fish you can see in the active pond */
    blastFish() {
      const out = [];
      for (const s of fishes) {
        if (s.alive) {
          s.alive = false;
          if (s.guardHalo) s.guardHalo.visible = false;
          out.push(s);
        }
      }
      goalDeep.set(0x3a2c1c); goalShallow.set(0x6a5434); goalMurk = 0.9;
      water.uniforms.uDeep.value.set(0x3a2c1c);
      water.uniforms.uShallow.value.set(0x6a5434);
      water.uniforms.uMurk.value = 0.9;
      return out;
    },
    dispose() {}
  };
  spot.setPondZone('fresh', { instant: true, silent: true });
  populateSpotStructures(spot, {
    water,
    seed: 61,
    spawnCount: 0,
    landmarks: [
      { type: 'reef', kind: 'rocks', x: 5.5, z: -6.5, r: 1.5, zh: '池岸叠石', en: 'Pond stone rim' }
    ]
  });
  return spot;
}

import { buildStream } from './spots2_slimshi.js';
import { buildIce } from './spots3_slimshi.js';
import { buildCoast } from './spots4_slimshi.js';

/* Ensure every spot (including ice & coast) provides a tailored clampInWater(p, margin). */
function ensureSpotWaterBounds(spot) {
  if (spot && spot.root) spot.root.userData.spot = spot;
  if (!spot || typeof spot.clampInWater === 'function') return spot;
  if (spot.id === 'ice') {
    const resolveHole = () => {
      if (spot.hole && Number.isFinite(spot.hole.x) && Number.isFinite(spot.hole.z)) return [spot.hole.x, spot.hole.z];
      const lx = spot.look ? spot.look.x : 0, lz = spot.look ? spot.look.z : -1;
      const ll = Math.hypot(lx, lz) || 1;
      const baseX = (spot.angler ? spot.angler.x : 0) + (lx / ll) * 1.45;
      const baseZ = (spot.angler ? spot.angler.z : 0) + (lz / ll) * 1.45;
      if (typeof spot.fishZone === 'function') {
        for (let r = 0; r <= 2.4; r += 0.2) {
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            const tx = baseX + Math.cos(a) * r, tz = baseZ + Math.sin(a) * r;
            if (spot.fishZone(tx, tz)) return [tx, tz];
          }
        }
      }
      return [baseX, baseZ];
    };
    let holeXZ = null;
    spot.clampInWater = (p, margin = 0.25) => {
      if (!holeXZ) holeXZ = resolveHole();
      const hx = holeXZ[0], hz = holeXZ[1];
      const boreR = Math.max(0.06, (spot.holeR || 0.16) - 0.02);
      const underY = p.y != null ? p.y : 0;
      // Above or inside the ice bore: keep within the hole; below the ice sheet: expand into an underwater cone
      const maxR = underY > -0.24 ? boreR : Math.min(8.5, boreR + Math.max(0, -0.24 - underY) * 2.45);
      const dx = p.x - hx, dz = p.z - hz, d = Math.hypot(dx, dz);
      if (d > maxR && d > 1e-5) {
        p.x = hx + (dx / d) * maxR;
        p.z = hz + (dz / d) * maxR;
      }
      if (spot.heightFn && underY <= -0.24) {
        clampInHeightfieldWater(spot, p, Math.min(0.45, margin), { waterY: 0, minDepth: 0.35, waterAnchor: [hx, hz] });
      }
      return p;
    };
    return spot;
  }

  // Coast & any general heightfield shore spot: 8-direction deepest-water push + seaward anchor
  spot.clampInWater = (p, margin = 0.25) => {
    const m = clamp(margin, 0.08, 1.8);
    const lx = spot.look ? spot.look.x : 0, lz = spot.look ? spot.look.z : -1;
    const ll = Math.hypot(lx, lz) || 1;
    const ax = (spot.angler ? spot.angler.x : 0) + (lx / ll) * 24;
    const az = (spot.angler ? spot.angler.z : 0) + (lz / ll) * 24;
    if (spot.swim && Math.abs(p.x) < 1.1 + m && p.z > spot.swim.front - m) {
      pushOutBoxXZ(p, 0, spot.swim.front + 1.1, 1.1 + m, 1.1 + m, -1);
    }
    return clampInHeightfieldWater(spot, p, m, { waterAnchor: [ax, az], minDepth: spot.id === 'coast' ? 0.26 : 0.18 });
  };
  return spot;
}

/* ---------- Live bankside pet companion (萌宠坊「立即出战陪钓/守塘」) ----------
   Mounted after finishSpot so the GLB is never merged. Reuses one mood struct (0 GC). */
const BANK_PET_MOOD = { trot: 0, stepPhase: 0, excite: 0, perk: 0, tilt: 0, lookYaw: 0, lookPitch: 0, pant: 0 };
const BANK_PET_SIDE = 1.18;
const BANK_PET_FWD = 0.38;
let bankPet = null;
let bankPetId = null;
let bankPetSpot = null;
let bankPetBiteT = 0;
let bankPetFightT = 0;
let bankPetBusBound = false;
let bankLastAx = 1e9, bankLastAz = 1e9, bankLastAy = 1e9;
let bankPetSideSign = 1;

function bindBankPetMoodBus() {
  if (bankPetBusBound) return;
  bankPetBusBound = true;
  bus.on('signal', (type) => {
    if (type === 'bite' || type === 'dian' || type === 'flag') bankPetBiteT = 1.2;
  });
  bus.on('strike', () => { bankPetBiteT = 1.28; });
  bus.on('hooked', () => { bankPetFightT = 9.5; bankPetBiteT = 0.45; });
  bus.on('fish-run', () => { bankPetFightT = Math.max(bankPetFightT, 3.4); });
  bus.on('landing', () => { bankPetFightT = Math.max(bankPetFightT, 2.2); });
  bus.on('landed', () => { bankPetFightT = 0.55; bankPetBiteT = 0; });
  bus.on('result', () => { bankPetFightT = 0; bankPetBiteT = 0; });
  bus.on('pet-changed', () => { if (bankPetSpot) rebuildBanksidePet(bankPetSpot); });
}

function bankWaterY(spot, x, z) {
  if (spot && spot.water && typeof spot.water.heightAt === 'function') {
    const w = spot.water.heightAt(x, z, 0);
    if (Number.isFinite(w)) return w;
  }
  return 0;
}

function bankGroundY(spot, x, z, fallbackY) {
  let y = -Infinity;
  let hasSolid = false;
  if (spot && typeof spot.solidTopAt === 'function') {
    const st = spot.solidTopAt(x, z);
    if (Number.isFinite(st) && st > -1e4) { y = st; hasSolid = true; }
  }
  if (spot && typeof spot.heightFn === 'function') {
    const hy = spot.heightFn(x, z);
    if (Number.isFinite(hy) && hy > y) y = hy;
  }
  if (!Number.isFinite(y) || y === -Infinity) y = fallbackY;
  const wy = bankWaterY(spot, x, z);
  if (!hasSolid && y < wy + 0.02) y = fallbackY;
  return y;
}

function bankIsDry(spot, x, z, gy) {
  const wy = bankWaterY(spot, x, z);
  if (gy > wy + 0.04) return true;
  if (spot && typeof spot.solidTopAt === 'function') {
    const st = spot.solidTopAt(x, z);
    if (Number.isFinite(st) && st > wy + 0.02) return true;
  }
  return false;
}

const BANK_PET_CANDIDATES = [
  [1.18, 0.32], [-1.18, 0.32],
  [1.05, 0.22], [-1.05, 0.22],
  [0.88, 0.16], [-0.88, 0.16],
  [0.72, 0.08], [-0.72, 0.08],
  [0.88, -0.18], [-0.88, -0.18],
  [0.62, -0.28], [-0.62, -0.28]
];

function predictedPetPose(spot) {
  if (!spot || !spot.angler) return null;
  const ax = spot.angler.x, ay = spot.angler.y, az = spot.angler.z;
  const lx = (spot.look && Number.isFinite(spot.look.x)) ? spot.look.x : 0;
  const lz = (spot.look && Number.isFinite(spot.look.z)) ? spot.look.z : -1;
  const ll = Math.hypot(lx, lz) || 1;
  const fx = lx / ll, fz = lz / ll;
  const rx = fz, rz = -fx;
  const footY = ay - 1.68;
  let bestX = ax + rx * BANK_PET_SIDE, bestZ = az + rz * BANK_PET_SIDE, bestY = footY, bestScore = -1e9, bestSide = 1;
  for (let i = 0; i < BANK_PET_CANDIDATES.length; i++) {
    const side = BANK_PET_CANDIDATES[i][0], fwd = BANK_PET_CANDIDATES[i][1];
    const px = ax + rx * side + fx * fwd;
    const pz = az + rz * side + fz * fwd;
    const gy = bankGroundY(spot, px, pz, footY);
    const wy = bankWaterY(spot, px, pz);
    const dry = bankIsDry(spot, px, pz, gy);
    if (!dry && gy <= wy + 0.01) continue;
    const sideFit = 1 - Math.min(1, Math.abs(Math.abs(side) - 1.18) / 0.7);
    const score = (dry ? 8 : 0) + (gy - wy) * 3.5 + sideFit * 1.4 + fwd * 0.35;
    if (score > bestScore) {
      bestScore = score;
      bestX = px; bestZ = pz; bestY = gy; bestSide = side >= 0 ? 1 : -1;
    }
  }
  if (bestScore < -1e8) {
    bestX = ax + rx * 0.72; bestZ = az - fz * 0.2; bestY = footY; bestSide = 1;
  }
  const wyBest = bankWaterY(spot, bestX, bestZ);
  if (bestY < wyBest + 0.03) bestY = Math.max(footY, wyBest + 0.04);
  bestY += 0.01;
  return { x: bestX, y: bestY, z: bestZ, side: bestSide, fx, fz, ax, ay, az };
}

function placeBanksidePet(spot) {
  if (!bankPet || !spot || !spot.angler || !spot.root) return;
  const pose = predictedPetPose(spot);
  if (!pose) return;
  bankPetSideSign = pose.side;
  const g = bankPet.group;
  g.position.set(pose.x, pose.y, pose.z);
  g.rotation.set(0, Math.atan2(pose.fx, pose.fz) - 0.65 * pose.side, 0);
  bankLastAx = pose.ax; bankLastAy = pose.ay; bankLastAz = pose.az;
}

function detachBanksidePet() {
  if (bankPet && bankPet.group) disposePetInstance(bankPet.group);
  bankPet = null;
  bankPetId = null;
}

function rebuildBanksidePet(spot) {
  if (!spot || !spot.root) return;
  if (typeof isShorePetOn === 'function' && !isShorePetOn()) {
    detachBanksidePet();
    return;
  }
  const wantId = getActivePetId() || 'shiba';
  if (bankPet && bankPetId === wantId && bankPet.group && bankPet.group.parent === spot.root) {
    placeBanksidePet(spot);
    return;
  }
  detachBanksidePet();
  bankPet = buildPet(wantId);
  bankPetId = wantId;
  const g = bankPet.group;
  g.name = 'banksidePetCompanion_slimshi';
  g.userData.keep = true;
  g.userData.noMerge = true;
  g.scale.setScalar(0.92);
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = true;
    }
  });
  spot.root.add(g);
  placeBanksidePet(spot);
}

function tickBanksidePet(spot, dt, t) {
  if (!bankPet || !spot || !spot.angler) return;
  const game = (typeof window !== 'undefined' && window.__fida) ? window.__fida.game : null;
  if (game && (game.warmingCurtain || game.liveBakeActive || game.paused)) return;
  if (game && game.view && game.view !== 'swim') {
    if (bankPet.group) bankPet.group.visible = false;
    return;
  }
  if (game && game.state === 'reveal') {
    if (bankPet.group) bankPet.group.visible = false;
    return;
  }
  if (bankPet.group && !bankPet.group.visible) bankPet.group.visible = true;
  const ax = spot.angler.x, ay = spot.angler.y, az = spot.angler.z;
  const moveEps = (game && game.mode && game.mode.state === 'fight') ? 0.08 : 0.012;
  if (Math.abs(ax - bankLastAx) > moveEps || Math.abs(az - bankLastAz) > moveEps || Math.abs(ay - bankLastAy) > moveEps) {
    placeBanksidePet(spot);
  }
  const d = Number.isFinite(dt) ? dt : 0.016;
  bankPetBiteT = Math.max(0, bankPetBiteT - d);
  bankPetFightT = Math.max(0, bankPetFightT - d);
  let biting = bankPetBiteT > 0;
  let fighting = bankPetFightT > 0;
  const st = game && game.mode && game.mode.state;
  if (st === 'fight' || st === 'landing' || st === 'netting' || st === 'hand' || st === 'tipland') fighting = true;
  else if (st === 'bite' || st === 'take' || st === 'strike' || st === 'striking') biting = true;
  const time = Number.isFinite(t) ? t : (game && game.time) || 0;
  let wantPerk = 0.24 + 0.08 * Math.max(0, Math.sin(time * 0.7));
  let wantExcite = 0.07;
  let wantPant = 0.13;
  let wantTrot = 0;
  let wantTilt = Math.sin(time * 1.12) * 0.42;
  let wantPitch = 0.10 + Math.sin(time * 0.85) * 0.04;
  let wantYaw = Math.sin(time * 0.55) * 0.10;
  if (biting && !fighting) {
    wantPerk = 1.0;
    wantExcite = 0.42;
    wantPant = 0.22;
    wantTilt = 0.18;
    wantPitch = 0.22;
  }
  if (fighting) {
    wantPerk = 0.92;
    wantExcite = 0.85;
    wantPant = 0.50;
    wantTrot = 0.28;
    wantTilt = Math.sin(time * 7.2) * 0.16;
    wantPitch = 0.14;
    BANK_PET_MOOD.stepPhase += d * 18.5;
  }
  const k = 1 - Math.exp(-d * 7.2);
  BANK_PET_MOOD.perk += (wantPerk - BANK_PET_MOOD.perk) * k;
  BANK_PET_MOOD.excite += (wantExcite - BANK_PET_MOOD.excite) * k;
  BANK_PET_MOOD.pant += (wantPant - BANK_PET_MOOD.pant) * k;
  BANK_PET_MOOD.trot += (wantTrot - BANK_PET_MOOD.trot) * k;
  BANK_PET_MOOD.tilt += (wantTilt - BANK_PET_MOOD.tilt) * k;
  BANK_PET_MOOD.lookPitch += (wantPitch - BANK_PET_MOOD.lookPitch) * k;
  BANK_PET_MOOD.lookYaw += (wantYaw - BANK_PET_MOOD.lookYaw) * k;
  bankPet.animate(time, BANK_PET_MOOD);
}

/* ---------- Milestone 6: unified wind-field coupling + merged Angler Station Kit ---------- */

const _KIT_MATS = { ready: false };
function kitMats() {
  if (_KIT_MATS.ready) return _KIT_MATS;
  const charcoal = new THREE.MeshPhysicalMaterial({
    color: 0x3e464e, roughness: 0.36, metalness: 0.10, clearcoat: 0.62, clearcoatRoughness: 0.16
  });
  applyOptionalCustomStem(charcoal, 'prop_tacklebox_molded_abs_carbon', {
    repeat: [1.35, 1.35], srgb: true, onApply: (mt) => { mt.color.setHex(0x3a4046); }
  });
  const metal = P.metal(0xb5a06a, 0.28);
  metal.color.setHex(0xc4b07a);
  metal.metalness = 0.92;
  const wood = P.woodMat(0.7, 0xc4a06a).clone();
  wood.roughness = 0.78;
  applyOptionalCustomStem(wood, 'prop_bamboo_woven_creel', { repeat: [2.2, 1.6], srgb: true });
  const paper = new THREE.MeshStandardMaterial({
    color: 0xff9a4a, roughness: 0.55, emissive: 0xff7a30, emissiveIntensity: 0.35
  });
  applyOptionalCustomStem(paper, 'pond_banquet_lantern_fabric', { repeat: [1, 1], srgb: true });
  const ice = new THREE.MeshPhysicalMaterial({
    color: 0xc45a32, roughness: 0.55, metalness: 0.04, clearcoat: 0.25, clearcoatRoughness: 0.4
  });
  for (const m of [charcoal, metal, wood, paper, ice]) {
    m.userData.shared = true;
  }
  _KIT_MATS.charcoal = charcoal;
  _KIT_MATS.metal = metal;
  _KIT_MATS.steel = metal;
  _KIT_MATS.wood = wood;
  _KIT_MATS.paper = paper;
  _KIT_MATS.net = metal;
  _KIT_MATS.ice = ice;
  _KIT_MATS.ready = true;
  return _KIT_MATS;
}

function tagHangWind(obj, opts = {}) {
  if (!obj) return obj;
  obj.userData.hangWind = true;
  obj.userData.keep = true;
  obj.userData.noMerge = true;
  obj.matrixAutoUpdate = true;
  obj.userData._windTheta = 0;
  obj.userData._windOmega = 0;
  obj.userData._windMass = opts.mass || 1.15;
  obj.userData._windLen = opts.len || 0.52;
  obj.userData._windCdA = opts.cda || 0.16;
  obj.userData._windPhase = opts.phase || 0;
  return obj;
}

function kitMesh(geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = P.shadowed(new THREE.Mesh(geo, mat));
  m.position.set(x, y, z);
  if (rx) m.rotation.x = rx;
  if (ry) m.rotation.y = ry;
  if (rz) m.rotation.z = rz;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function buildMeihoTackleCase(mats, g) {
  const body = kitMesh(new THREE.BoxGeometry(0.48, 0.16, 0.30), mats.charcoal, 0, 0.092, 0);
  const lid = kitMesh(new THREE.BoxGeometry(0.468, 0.028, 0.286), mats.charcoal, 0, 0.182, 0.01);
  const pane = kitMesh(new THREE.BoxGeometry(0.38, 0.008, 0.20), mats.metal, 0, 0.198, 0.01);
  const lip = kitMesh(new THREE.BoxGeometry(0.48, 0.012, 0.012), mats.metal, 0, 0.164, 0.154);
  const latch = kitMesh(new THREE.BoxGeometry(0.06, 0.024, 0.014), mats.metal, 0, 0.158, 0.158);
  const claspL = kitMesh(new THREE.BoxGeometry(0.02, 0.03, 0.012), mats.metal, -0.16, 0.152, 0.158);
  const claspR = kitMesh(new THREE.BoxGeometry(0.02, 0.03, 0.012), mats.metal, 0.16, 0.152, 0.158);
  const handle = kitMesh(new THREE.TorusGeometry(0.06, 0.008, 6, 14, Math.PI), mats.metal, 0, 0.214, 0, 0, 0, Math.PI);
  const tube = kitMesh(new THREE.CylinderGeometry(0.024, 0.026, 0.42, 10), mats.charcoal, 0.175, 0.24, -0.02, 0.42, 0, 0);
  const tubeRim = kitMesh(new THREE.TorusGeometry(0.026, 0.004, 6, 12), mats.metal, 0.175, 0.43, -0.10, 1.1, 0, 0);
  g.add(body, lid, pane, lip, latch, claspL, claspR, handle, tube, tubeRim);
  for (const [fx, fz] of [[-0.19, -0.10], [0.19, -0.10], [-0.19, 0.10], [0.19, 0.10]]) {
    g.add(kitMesh(new THREE.BoxGeometry(0.045, 0.016, 0.045), mats.charcoal, fx, 0.008, fz));
  }
}

function buildKeepnetCreel(mats, g) {
  g.add(kitMesh(new THREE.TorusGeometry(0.165, 0.012, 5, 16), mats.wood, 0, 0.04, 0, Math.PI / 2, 0, 0));
  for (const [y, r] of [[-0.22, 0.15], [-0.52, 0.14], [-0.82, 0.125]]) {
    g.add(kitMesh(new THREE.TorusGeometry(r, 0.006, 5, 14), mats.metal, 0, y, 0, Math.PI / 2, 0, 0));
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * 0.148, z = Math.sin(a) * 0.148;
    g.add(kitMesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.88, 5), mats.metal, x, -0.40, z));
  }
  const creel = kitMesh(new THREE.CylinderGeometry(0.09, 0.11, 0.22, 12, 1, true), mats.wood, 0.22, 0.12, 0.02);
  const creelBot = kitMesh(new THREE.CircleGeometry(0.11, 12), mats.wood, 0.22, 0.012, 0.02, -Math.PI / 2, 0, 0);
  const creelLid = kitMesh(new THREE.BoxGeometry(0.14, 0.02, 0.10), mats.wood, 0.22, 0.20, 0.10, -0.2, 0, 0);
  g.add(creel, creelBot, creelLid);
}

function buildPierLantern(mats, g) {
  const post = kitMesh(new THREE.CylinderGeometry(0.028, 0.034, 1.12, 8), mats.wood, 0, 0.56, 0);
  const arm = kitMesh(new THREE.CylinderGeometry(0.012, 0.012, 0.38, 6), mats.wood, 0.14, 1.10, 0, 0, 0, Math.PI / 2);
  const cap = kitMesh(new THREE.CylinderGeometry(0.055, 0.07, 0.04, 8), mats.metal, 0.32, 1.12, 0);
  g.add(post, arm, cap);
  const hang = new THREE.Group();
  hang.position.set(0.32, 1.08, 0);
  const paper = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), mats.paper);
  paper.scale.y = 1.18;
  const trim = kitMesh(new THREE.CylinderGeometry(0.028, 0.032, 0.03, 8), mats.paper, 0, 0.095, 0);
  const tassel = kitMesh(new THREE.CylinderGeometry(0.006, 0.014, 0.09, 6), mats.paper, 0, -0.12, 0);
  const light = new THREE.PointLight(0xff8a48, 0.8, 5.5, 1.8);
  light.position.set(0, 0, 0);
  hang.add(paper, trim, tassel, light);
  bakeKitByMaterial(hang);
  let bakedPaper = paper;
  hang.traverse((o) => { if (o.isMesh) bakedPaper = o; });
  hang.userData.light = light;
  hang.userData.paper = bakedPaper;
  tagHangWind(hang, { mass: 0.85, len: 0.42, cda: 0.12, phase: 0.7 });
  g.add(hang);
  return hang;
}

function buildHarborDeckKit(mats, g) {
  const cooler = kitMesh(new P.RoundedBoxGeometry(0.52, 0.34, 0.34, 3, 0.03), mats.charcoal, 0, 0.18, 0);
  const lid = kitMesh(new P.RoundedBoxGeometry(0.51, 0.04, 0.33, 2, 0.016), mats.charcoal, 0, 0.365, 0);
  const latch = kitMesh(new THREE.BoxGeometry(0.08, 0.03, 0.016), mats.steel, 0, 0.34, 0.17);
  const handle = kitMesh(new THREE.TorusGeometry(0.07, 0.008, 5, 12, Math.PI), mats.steel, 0, 0.40, 0, 0, 0, Math.PI);
  g.add(cooler, lid, latch, handle);
  for (const z of [-0.55, 0.42]) {
    const holder = new THREE.Group();
    holder.position.set(-0.72, 0.62, z);
    holder.rotation.set(-0.16, 0, 0.28);
    holder.add(kitMesh(new THREE.TorusGeometry(0.042, 0.007, 6, 14), mats.steel, 0, 0, 0, Math.PI / 2, 0, 0));
    holder.add(kitMesh(new THREE.CylinderGeometry(0.036, 0.032, 0.28, 12, 1, true), mats.steel, 0, -0.14, 0));
    g.add(holder);
  }
  for (const z of [-1.15, 0.95]) {
    const cleat = new THREE.Group();
    cleat.position.set(-0.78, 0.58, z);
    cleat.add(kitMesh(new THREE.BoxGeometry(0.16, 0.012, 0.05), mats.steel, 0, 0, 0));
    for (const s of [-1, 1]) {
      const horn = kitMesh(new THREE.CapsuleGeometry(0.012, 0.07, 3, 6), mats.steel, s * 0.042, 0.016, 0, 0, 0, Math.PI / 2);
      cleat.add(horn);
    }
    g.add(cleat);
  }
  const tread = kitMesh(new THREE.BoxGeometry(0.42, 0.006, 1.35), mats.charcoal, -0.22, 0.004, -0.15);
  g.add(tread);
}

function buildIceSledKit(mats, g) {
  const sled = kitMesh(new P.RoundedBoxGeometry(0.42, 0.06, 0.70, 2, 0.02), mats.ice, 0, 0.04, 0);
  for (const x of [-0.16, 0.16]) {
    g.add(kitMesh(new THREE.BoxGeometry(0.03, 0.04, 0.72), mats.steel, x, 0.012, 0));
  }
  const bucket = kitMesh(new THREE.CylinderGeometry(0.16, 0.14, 0.28, 14, 1, true), mats.ice, 0, 0.22, 0.04);
  const seat = kitMesh(new THREE.CircleGeometry(0.16, 14), mats.ice, 0, 0.36, 0.04, -Math.PI / 2, 0, 0);
  const bot = kitMesh(new THREE.CircleGeometry(0.14, 14), mats.ice, 0, 0.082, 0.04, -Math.PI / 2, 0, 0);
  g.add(sled, bucket, seat, bot);
  const ladle = new THREE.Group();
  ladle.position.set(0.28, 0.025, -0.22);
  ladle.rotation.y = 0.55;
  ladle.add(kitMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 6), mats.steel, 0, 0.02, 0, 0, 0, 1.15));
  ladle.add(kitMesh(new THREE.CircleGeometry(0.07, 12), mats.steel, 0.16, 0.012, 0, -Math.PI / 2, 0, 0));
  ladle.add(kitMesh(new THREE.TorusGeometry(0.07, 0.006, 5, 12), mats.steel, 0.16, 0.016, 0, Math.PI / 2, 0, 0));
  g.add(ladle);
}

function anglerBasis(spot) {
  const ax = spot.angler.x, ay = spot.angler.y, az = spot.angler.z;
  const lx = (spot.look && Number.isFinite(spot.look.x)) ? spot.look.x : 0;
  const lz = (spot.look && Number.isFinite(spot.look.z)) ? spot.look.z : -1;
  const ll = Math.hypot(lx, lz) || 1;
  return { ax, ay, az, fx: lx / ll, fz: lz / ll, rx: lz / ll, rz: -lx / ll, yaw: Math.atan2(lx / ll, lz / ll) };
}

function kitWorldAt(spot, side, fwd, extraY = 0) {
  const b = anglerBasis(spot);
  const px = b.ax + b.rx * side + b.fx * fwd;
  const pz = b.az + b.rz * side + b.fz * fwd;
  const wy = bankWaterY(spot, px, pz);
  const gy = bankGroundY(spot, px, pz, b.ay - 1.68);
  let st = -Infinity;
  if (typeof spot.solidTopAt === 'function') {
    const s = spot.solidTopAt(px, pz);
    if (Number.isFinite(s) && s > -1e4) st = s;
  }
  const onDeck = st > wy + 0.02;
  const y = (onDeck ? st : gy) + extraY;
  const dry = onDeck || bankIsDry(spot, px, pz, gy);
  return { x: px, y, z: pz, yaw: b.yaw, dry, onDeck, side, fwd, wy };
}

function kitClearsPet(spot, x, z) {
  if (bankPet && bankPet.group && bankPet.group.parent) {
    const e = bankPet.group.matrixWorld.elements;
    if (Math.hypot(x - e[12], z - e[14]) < 0.88) return false;
  }
  const pet = predictedPetPose(spot);
  if (!pet) return true;
  return Math.hypot(x - pet.x, z - pet.z) >= 0.88;
}

const KIT_CASE_TRIES = [
  [-0.52, 0.10], [-0.62, -0.12], [-0.48, -0.38], [-0.70, -0.62],
  [0.52, 0.10], [0.62, -0.12], [0.48, -0.38], [0.70, -0.62]
];
const KIT_NET_TRIES = [
  [-0.78, 0.32], [-0.90, 0.22], [-0.62, 0.40],
  [0.78, 0.32], [0.90, 0.22], [0.62, 0.40]
];
const KIT_LAMP_TRIES = [
  [-0.90, -0.16], [-0.86, -0.58], [-0.80, -0.98],
  [0.90, -0.16], [0.86, -0.58], [0.80, -0.98]
];

function pickKitPose(spot, tries, extraY = 0) {
  let fallback = null, deckClear = null, deckAny = null, dryClear = null;
  for (let i = 0; i < tries.length; i++) {
    const p = kitWorldAt(spot, tries[i][0], tries[i][1], extraY);
    if (!fallback) fallback = p;
    const clear = kitClearsPet(spot, p.x, p.z);
    if (p.onDeck && clear) { if (!deckClear) deckClear = p; }
    else if (p.onDeck) { if (!deckAny) deckAny = p; }
    else if (p.dry && clear) { if (!dryClear) dryClear = p; }
  }
  return deckClear || deckAny || dryClear || fallback || kitWorldAt(spot, -0.72, -0.45, extraY);
}

function kitEnsurePNU(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const n = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  }
  const keys = Object.keys(g.attributes);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  }
  return g;
}

function bakeKitByMaterial(group) {
  if (!group) return group;
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map();
  const remove = [];
  group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.keep || Array.isArray(o.material)) return;
    let p = o.parent, kept = false;
    while (p && p !== group) { if (p.userData.keep) kept = true; p = p.parent; }
    if (kept) return;
    const key = o.material.uuid;
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, cast: o.castShadow, recv: o.receiveShadow, geos: [] });
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const gg = kitEnsurePNU(o.geometry).applyMatrix4(m);
    buckets.get(key).geos.push(gg);
    remove.push(o);
  });
  for (let i = 0; i < remove.length; i++) {
    if (remove[i].parent) remove[i].parent.remove(remove[i]);
  }
  buckets.forEach((b) => {
    const merged = mergeGeometries(b.geos, false);
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.recv;
    group.add(mesh);
  });
  return group;
}

const FOLIAGE_LEAN_OLD = 'transformed.x += (gustCrest * 0.48 + sin(uTime * 1.62 + ph) * 0.68 + flutter) * s;\n        transformed.z += (gustCrest * 0.32 + cos(uTime * 1.31 + ph * 1.28) * 0.50 + flutter * 0.45) * s;';
const FOLIAGE_LEAN_NEW = `vec2 wdir = uWindDir;
        float wlen = length(wdir);
        wdir = wlen > 1e-4 ? wdir / wlen : vec2(0.83, 0.55);
        float lean = (gustCrest * 0.62 + sin(uTime * 1.62 + ph) * 0.68 + flutter) * s;
        vec3 wOff = vec3(wdir.x, 0.0, wdir.y) * lean;
        #ifdef USE_INSTANCING
          transformed += inverse(mat3(modelMatrix) * mat3(instanceMatrix)) * wOff;
        #else
          transformed += inverse(mat3(modelMatrix)) * wOff;
        #endif`;

function patchFoliageWindMaterial(mat) {
  if (!mat || mat.userData._windVecPatched_slimshi) return;
  if (!SHARED.uWindDir) SHARED.uWindDir = { value: new THREE.Vector2(0.83, 0.55) };
  if (!SHARED.uGustNow) SHARED.uGustNow = { value: 1 };
  const keyFn = mat.customProgramCacheKey;
  const key = typeof keyFn === 'function' ? keyFn.call(mat) : '';
  if (typeof key !== 'string' || key.indexOf('foliage-') !== 0) return;
  mat.userData._windVecPatched_slimshi = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = function windVecCompile(sh, renderer) {
    if (typeof prev === 'function') prev.call(this, sh, renderer);
    sh.uniforms.uWindDir = SHARED.uWindDir;
    if (sh.vertexShader && sh.vertexShader.indexOf('uniform float uTime, uWind, uSwayAmt;') >= 0) {
      sh.vertexShader = sh.vertexShader.replace(
        'uniform float uTime, uWind, uSwayAmt;',
        'uniform float uTime, uWind, uSwayAmt; uniform vec2 uWindDir;'
      );
    }
    if (sh.vertexShader && sh.vertexShader.indexOf(FOLIAGE_LEAN_OLD) >= 0) {
      sh.vertexShader = sh.vertexShader.split(FOLIAGE_LEAN_OLD).join(FOLIAGE_LEAN_NEW);
    }
  };
  mat.customProgramCacheKey = function () {
    const base = typeof keyFn === 'function' ? keyFn.call(this) : key;
    return base + '|wdir';
  };
  mat.needsUpdate = true;
}

function patchSpotFoliageWind(spot) {
  if (!spot || !spot.root) return;
  spot.root.traverse((o) => {
    const list = [].concat(o.material || [], o.customDepthMaterial || []);
    for (let i = 0; i < list.length; i++) patchFoliageWindMaterial(list[i]);
  });
}

function disposeKitOwned(root) {
  if (!root) return;
  root.traverse((o) => {
    if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
    if (o.isLight && o.dispose) { /* PointLight has no GPU geo */ }
  });
}

function attachAnglerStationKit(spot) {
  if (!spot || !spot.root || !spot.angler || spot._m6Kit_slimshi) return;
  const id = spot.id;
  if (id === 'neighbor') return;
  const mats = kitMats();
  const kitRoot = new THREE.Group();
  kitRoot.name = 'm6AnglerStationKit_slimshi';
  kitRoot.userData.keep = true;
  kitRoot.userData.noMerge = true;
  const staticG = new THREE.Group();
  const hangers = [];
  const kind = id === 'harbor' ? 'harbor' : id === 'ice' ? 'ice' : 'shore';

  if (kind === 'harbor' && spot.boat && spot.boat.hull) {
    buildHarborDeckKit(mats, staticG);
    const lanternG = new THREE.Group();
    lanternG.position.set(-0.28, 0.12, 0.48);
    const hang = buildPierLantern(mats, lanternG);
    hangers.push(hang);
    staticG.add(lanternG);
    bakeKitByMaterial(staticG);
    kitRoot.add(staticG);
    kitRoot.position.set(-0.52, HULL.TOE, -1.12);
    spot.boat.hull.add(kitRoot);
  } else if (kind === 'ice') {
    const placed = pickKitPose(spot, KIT_CASE_TRIES, 0);
    buildIceSledKit(mats, staticG);
    bakeKitByMaterial(staticG);
    kitRoot.add(staticG);
    kitRoot.position.set(placed.x, Math.max(0.0, placed.y), placed.z);
    kitRoot.rotation.y = placed.yaw + 0.35;
    spot.root.add(kitRoot);
  } else {
    const caseP = pickKitPose(spot, KIT_CASE_TRIES, 0);
    const caseG = new THREE.Group();
    buildMeihoTackleCase(mats, caseG);
    caseG.position.set(caseP.x, caseP.y, caseP.z);
    caseG.rotation.y = caseP.yaw + 0.18;
    staticG.add(caseG);

    let netP = null, netScore = -1e9;
    for (let i = 0; i < KIT_NET_TRIES.length; i++) {
      const p = kitWorldAt(spot, KIT_NET_TRIES[i][0], KIT_NET_TRIES[i][1], 0);
      if (!kitClearsPet(spot, p.x, p.z)) continue;
      const dip = p.onDeck ? -0.6 : 2.4;
      const score = dip - Math.abs(p.fwd) * 0.15 - (p.onDeck ? 0.8 : 0);
      if (score > netScore) { netScore = score; netP = p; }
    }
    if (!netP) netP = kitWorldAt(spot, -0.78, 0.32, 0);
    const netG = new THREE.Group();
    buildKeepnetCreel(mats, netG);
    const wy = bankWaterY(spot, netP.x, netP.z);
    netG.position.set(netP.x, (Number.isFinite(caseP.y) ? caseP.y : wy + 0.52), netP.z);
    netG.rotation.y = netP.yaw;
    staticG.add(netG);

    const lampP = pickKitPose(spot, KIT_LAMP_TRIES, 0);
    const lampG = new THREE.Group();
    const hang = buildPierLantern(mats, lampG);
    hangers.push(hang);
    lampG.position.set(lampP.x, lampP.y, lampP.z);
    const b = anglerBasis(spot);
    const sSign = lampP.side >= 0 ? 1 : -1;
    const ox = b.rx * sSign * 0.78 + b.fx * 0.28;
    const oz = b.rz * sSign * 0.78 + b.fz * 0.28;
    lampG.rotation.y = Math.atan2(-oz, ox);
    staticG.add(lampG);

    bakeKitByMaterial(staticG);
    kitRoot.add(staticG);
    spot.root.add(kitRoot);
  }

  kitRoot.matrixAutoUpdate = true;
  kitRoot.traverse((o) => {
    if (o.userData && o.userData.hangWind) o.matrixAutoUpdate = true;
  });
  spot._m6Kit_slimshi = kitRoot;
  spot._m6Hangers_slimshi = hangers;
}

function collectHangWind(spot) {
  const list = spot._m6Hangers_slimshi || (spot._m6Hangers_slimshi = []);
  if (spot._m6HangScanned_slimshi) return list;
  spot._m6HangScanned_slimshi = true;
  spot.root.traverse((o) => {
    if (!o.userData) return;
    if (o.userData.hangWind) {
      if (list.indexOf(o) < 0) list.push(o);
      return;
    }
    if (o.userData.keep && o.userData.light && !o.userData.bulb && o.isGroup) {
      tagHangWind(o, { mass: 1.05, len: 0.48, cda: 0.14, phase: list.length * 0.37 });
      list.push(o);
    }
  });
  return list;
}

function tickHangWind(spot, dt, t) {
  const game = (typeof window !== 'undefined' && window.__fida) ? window.__fida.game : null;
  const sky = game && game.sky;
  const w = (sky && sky.weather) || {};
  const wx = Number.isFinite(w.windX) ? w.windX : ((SHARED.uWindDir && SHARED.uWindDir.value) ? SHARED.uWindDir.value.x : 0.42);
  const wz = Number.isFinite(w.windZ) ? w.windZ : ((SHARED.uWindDir && SHARED.uWindDir.value) ? SHARED.uWindDir.value.y : 0.18);
  const gust = Number.isFinite(w.gustNow) ? w.gustNow : (SHARED.uGustNow ? SHARED.uGustNow.value : 1);
  const spd = Math.hypot(wx, wz);
  const nx = spd > 1e-4 ? wx / spd : 0.83;
  const nz = spd > 1e-4 ? wz / spd : 0.55;
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.08);
  const night = sky && sky.current ? sky.current.night : 0;
  const list = collectHangWind(spot);
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (!o || !o.parent) continue;
    const mass = o.userData._windMass || 1.15;
    const len = o.userData._windLen || 0.52;
    const cda = o.userData._windCdA || 0.16;
    const F = 0.5 * 1.225 * cda * spd * spd;
    const thetaEq = Math.atan2(F, mass * 9.81);
    const osc = Math.sin((t || 0) * (2.6 + gust * 0.9) + (o.userData._windPhase || 0)) * 0.10 * gust;
    const want = (thetaEq + osc) * (0.70 + 0.45 * gust);
    let omega = o.userData._windOmega || 0;
    let theta = o.userData._windTheta || 0;
    const k = 9.81 / Math.max(0.22, len);
    omega += (want - theta) * k * safeDt - omega * 2.4 * safeDt;
    theta += omega * safeDt;
    o.userData._windOmega = omega;
    o.userData._windTheta = theta;
    o.rotation.z = -theta * nx;
    o.rotation.x = -theta * nz;
    const light = o.userData.light;
    if (light && light.isLight) {
      const on = clamp((night - 0.12) * 2.2, 0, 1);
      light.intensity = 0.35 + 2.4 * on;
    }
    const paper = o.userData.paper;
    if (paper && paper.material) paper.material.emissiveIntensity = 0.22 + 1.35 * clamp((night - 0.12) * 2.2, 0, 1);
  }
}

function attachWindFieldDriver(spot) {
  if (!spot || spot._m6WindHooked_slimshi) return;
  spot._m6WindHooked_slimshi = true;
  const prevUp = spot.update;
  spot.update = function m6WindUpdate(dt, t) {
    if (prevUp) prevUp.call(spot, dt, t);
    try { tickHangWind(spot, dt, t); } catch (_e) { /* fail-open */ }
  };
  const prevDisp = spot.dispose;
  spot.dispose = function m6WindDispose() {
    if (spot._m6Kit_slimshi) {
      disposeKitOwned(spot._m6Kit_slimshi);
      if (spot._m6Kit_slimshi.parent) spot._m6Kit_slimshi.parent.remove(spot._m6Kit_slimshi);
      spot._m6Kit_slimshi = null;
    }
    spot._m6Hangers_slimshi = null;
    if (prevDisp) prevDisp.call(spot);
  };
}

function attachBanksidePet(spot) {
  if (!spot) return;
  bindBankPetMoodBus();
  bankPetSpot = spot;
  if (spot._bankPetHooked_slimshi) return;
  spot._bankPetHooked_slimshi = true;
  const prevUp = spot.update;
  spot.update = function banksidePetUpdate(dt, t) {
    if (prevUp) prevUp.call(spot, dt, t);
    const game = (typeof window !== 'undefined' && window.__fida) ? window.__fida.game : null;
    if (game && (game.warmingCurtain || game.liveBakeActive)) return;
    try {
      if (bankPetSpot === spot && (!bankPet || !bankPet.group || bankPet.group.parent !== spot.root)) {
        rebuildBanksidePet(spot);
      }
      tickBanksidePet(spot, dt, t);
    } catch (_e) { /* fail-open: never stall the fishing loop */ }
  };
  const prevDisp = spot.dispose;
  spot.dispose = function banksidePetDispose() {
    if (bankPetSpot === spot) {
      detachBanksidePet();
      bankPetSpot = null;
    }
    if (prevDisp) prevDisp.call(spot);
  };
}

/* every builder runs at the engine's quality, then through finishSpot (optimize_slimshi.js):
   merged statics, sector-split scatters with light far models, mirror layers, shadow caps */
const finished = (build) => (ctx = {}) => {
  setWorldQuality(ctx.quality);
  const spot = finishSpot(ensureSpotWaterBounds(build(ctx)));
  patchSpotFoliageWind(spot);
  attachAnglerStationKit(spot);
  attachWindFieldDriver(spot);
  attachBanksidePet(spot);
  return spot;
};
export const SPOT_BUILDERS = {
  stream: finished(buildStream),
  ice: finished(buildIce),
  coast: finished(buildCoast),
  neighbor: finished(buildNeighbor),
  reservoir: finished(buildReservoir),
  ditch: finished(buildDitch),
  villa: finished(buildVilla),
  surge: finished(buildSurge),
  harbor: finished(buildHarbor)
};
