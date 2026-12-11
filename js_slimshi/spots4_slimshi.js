/* 礁石海岸: a rocky coast at the end of the afternoon. The angler stands on a rock shelf;
   swell runs in, steepens over the reef and bursts white on the boulders and sea stacks;
   tide pools with anemones and starfish lie behind; a lighthouse on the headland, kelp at
   the waterline, gulls overhead, a ship on the horizon. Shore casting with lures. */

import * as THREE from 'three';
import {
  SHARED, fbm, bladeClump, terrainMaterial, buildTerrain, foliageMaterial, cardGeometry, scatterInstances, samplePoints,
  pineTemplate, forest, rockGeometry, rockMaterial, bindRiverbedMap
} from './nature_slimshi.js';
import { createOcean, bakeBed } from './water_slimshi.js';
import { createVistaHorizon } from './sky_slimshi.js';
import { populateSpotStructures } from './structure_slimshi.js';
import { applyCustomMap, applyOptionalCustomStem, customCutoutAlphaTex, customNormalTex } from './customtex_slimshi.js';
import { rockMass, cliffMaterial, groundMaterial, farRidges, terrainFn } from './terrain_slimshi.js';
import { tex, clamp, smooth, seeded, lerp, makeFog, rand } from './core_slimshi.js';
import * as P from './props_slimshi.js';
import * as PL from './places_slimshi.js';
import { riverRockMaterial } from './spots2_slimshi.js';
import { scanRocks, scanProp } from './scan_slimshi.js';

const zc = (x) => 6 + 7 * Math.sin(x * 0.021) + 3.5 * Math.sin(x * 0.067 + 1.2);

function applyCoastBarnacleNormal(mat, repeat = [1.8, 1.8], scale = 0.92) {
  const nm = customNormalTex('rock_coastal_barnacle_normal_map', { repeat });
  if (!nm || !mat) return mat;
  mat.normalMap = nm;
  if (mat.normalScale) mat.normalScale.set(scale, scale);
  else mat.normalScale = new THREE.Vector2(scale, scale);
  mat.needsUpdate = true;
  return mat;
}

/* a five-armed starfish */
function starfish(color = 0xd8642a) {
  const sh = new THREE.Shape();
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 === 0 ? 0.09 : 0.035;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 4 });
  g.rotateX(-Math.PI / 2);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.75 }));
}

/* a sea anemone: a squat column with a crown of tentacles */
function anemone(color = 0x2a9a6a) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.5, emissive: color, emissiveIntensity: 0.08 });
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.05, 12), m); col.position.y = 0.025; g.add(col);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2, r = 0.025 + (i % 2) * 0.01;
    const t = new THREE.Mesh(new THREE.CapsuleGeometry(0.004, 0.035, 2, 5), m);
    t.position.set(Math.cos(a) * r, 0.065, Math.sin(a) * r); t.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
    g.add(t);
  }
  return P.bakeStatic(g);
}

/* a container ship far out: hull, stacked boxes, a bridge; it creeps along the horizon */
function cargoShip() {
  const g = new THREE.Group();
  const hullM = new THREE.MeshStandardMaterial({ color: 0x3a2a2a, roughness: 0.8 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(160, 12, 24), hullM); hull.position.y = 4; g.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(12, 30, 4, 1), hullM); bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.scale.set(1, 1, 0.6); bow.position.set(94, 4, 0); g.add(bow);
  const cols = [0xb83a2a, 0x2a5a9a, 0xd8a83a, 0x3a7a4a, 0x8a8a8a, 0xe0e0d8];
  for (let i = 0; i < 18; i++) for (let k = 0; k < 3; k++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(7.5, 6, 20), new THREE.MeshStandardMaterial({ color: cols[(i * 7 + k * 3) % cols.length], roughness: 0.7 }));
    c.position.set(-60 + i * 7.8, 13 + k * 6, 0); g.add(c);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(12, 22, 22), new THREE.MeshStandardMaterial({ color: 0xe8e8e0, roughness: 0.6 })); bridge.position.set(-72, 21, 0); g.add(bridge);
  // one mesh: every box's colour goes into the vertices (it was 57 draw calls for a speck)
  return P.bakeColored(g);
}

export function buildCoast(ctx) {
  const root = new THREE.Group();
  const rng = seeded(701);
  const fx = ctx.fx, sky = ctx.sky;
  const q = ctx.quality || { grass: 0.7 };
  // sea stacks offshore and big boulders along the waterline
  const stacks = [[-38, -34, 9, 14], [52, -46, 7, 18], [18, -78, 12, 9], [-90, -60, 16, 22], [95, -22, 6, 8]];
  const boulders = [];
  for (let i = 0; i < 70; i++) {
    const x = -90 + rng() * 180;
    const z = zc(x) + rand(-7, 1.5);
    if (Math.hypot(x - 0, z - zc(0)) < 3.5) continue;
    if (Math.abs(x) < 8 && z < zc(x) + 0.5) continue;      // keep the casting lane clear
    boulders.push({ x, z, r: 0.6 + rng() * 2.2 });
  }
  const ledge = { x: 0, z: zc(0) - 0.35, y: 1.85 };
  const h = (x, z) => {
    const d = z - zc(x);
    let y;
    if (d > 0) {
      // rock shelf, then the cliff and the grassy top
      const shelf = 0.9 + d * 0.22 + fbm(x * 0.15, z * 0.15, 3) * 0.6;
      const cliff = smooth(6, 14, d) * (16 + fbm(x * 0.03, z * 0.03, 4) * 10);
      y = shelf + cliff + Math.max(0, d - 14) * 0.15;
    } else {
      y = 0.82 + d * 0.72
        - Math.pow(Math.max(0, -d - 2.4), 1.18) * 0.66
        - Math.pow(Math.max(0, -d - 8.0), 1.10) * 0.20
        + fbm(x * 0.08, z * 0.08, 3) * 1.0;
      // deep-water surge channel right off the angler's basalt promontory brow
      if (d < -1.55 && Math.abs(x - ledge.x) < 5.5) {
        const wProm = 1 - Math.abs(x - ledge.x) / 5.5;
        y = Math.min(y, -0.75 - (-d - 1.55) * 0.85 * wProm);
      }
      y = Math.max(y, -42);
    }
    for (const [sx, sz, r, hh] of stacks) {
      const dd = Math.hypot(x - sx, z - sz);
      if (dd < r * 1.4) y = Math.max(y, hh * 0.25 * smooth(r * 1.4, r * 0.5, dd) + fbm(x * 0.2, z * 0.2, 3) * 1.5 - 1);
    }
    for (const b of boulders) {
      const dd = Math.hypot(x - b.x, z - b.z);
      if (dd < b.r * 1.2) y = Math.max(y, 0.2 + (1 - dd / (b.r * 1.2)) * b.r * 0.8);
    }
    // the angler's ledge: a flat-topped basalt promontory projecting over deep surf
    const dl = Math.hypot((x - ledge.x) * 0.85, (z - ledge.z) * 1.35);
    if (dl < 2.05) y = Math.max(y, lerp(y, ledge.y, smooth(2.05, 1.62, dl)));
    return y;
  };
  const coastTerrainMat = bindRiverbedMap(groundMaterial({
    // the splash zone, not the whole shelf: the ledge 2 m up is dry rock
    rockSlope: 0.26, wetBand: 0.8, repeat: 0.26, grassTint: 0xd8e0bc, rockBand: 6.0, rockTop: 1e4, strata: 0.9,
    rockTint: [0.92, 0.9, 0.88], warm: [1.0, 0.98, 0.84], cool: [0.78, 0.86, 0.76]
  }));
  if (coastTerrainMat.userData && coastTerrainMat.userData.u && coastTerrainMat.userData.u.tGRock) {
    applyCustomMap(coastTerrainMat.userData.u.tGRock, 'value', 'wet_moss_rock_slimshi.jpg', { repeat: [1, 1] });
  }
  applyCoastBarnacleNormal(coastTerrainMat, [2.6, 2.6], 0.78);
  const terrain = buildTerrain(h, { x0: -200, z0: -140, w: 400, h: 260, res: 1.1, material: coastTerrainMat });
  root.add(terrain);
  // The positive-Z half backs the cliffs and leaves the shipping lane open.
  root.add(farRidges({ radius: 1500, height: 190, color: 0x53655a, seed: 71, center: [0, 520], layers: 3, jag: 0.8, arc: Math.PI }));
  root.add(createVistaHorizon('coast', { center: [0, 60], innerRadius: 1080, outerRadius: 1360, innerHeight: 340, outerHeight: 470, yOffset: -28 }));
  const bed = bakeBed(h, { x: -160, z: -120, w: 320, h: 200 }, 384, 0, 18);
  // shoalJS: heightAt shoals from the same baked bed the shader reads, so the JS surface and the
  // drawn one are one function (no crest stands over dry rock, nothing floats off the surface)
  const water = createOcean({ deep: 0x041c34, shallow: 0x1e6f78, amp: 0.68, bed, shoreDir: [0, 1], shoalJS: true });
  root.add(water.mesh);
  // Nearshore wet-moss tidal reef rocks right along the surge belt (preserving waterY wet gloss + WET_GLSL)
  {
    const tidalMossMat = riverRockMaterial(0x9e9a8e, 0.32, { moss: 0.55, wet: 1.05, stem: 'rock_coastal_wet_basalt_barnacles' });
    applyCoastBarnacleNormal(tidalMossMat, [2.2, 2.2], 0.96);
    const nearReefPts = boulders.slice(0, 14).map((b, idx) => ({
      x: b.x, y: h(b.x, b.z) - b.r * 0.35, z: b.z,
      ry: idx * 1.61, s: b.r * 0.92, sy: 0.72
    }));
    root.add(scatterInstances(rockGeometry(709, 3), tidalMossMat, null, nearReefPts));
  }
  // rocks: dark, wet low down, barnacled; the stacks get a cap of rock texture
  // the ground rises in a mound under each boulder; the scanned rock's base sits at the mound's foot
  root.add(scanRocks(boulders.map((b) => ({ x: b.x, y: h(b.x, b.z) - b.r * 0.8 - 0.1, z: b.z, ry: rng() * 6, s: b.r * 2.3, sy: 1.3 + rng() * 0.4 })), { kit: 'boulders', waterY: 0.3, wet: 0.9, moss: 0.05, tint: 0xa89a86, grey: 0.3, sink: 0 }));
  /* Sea stacks: each one a sculpted mass of rock — buttressed, notched, bedded in strata,
     dark and wet to a splash line, with a skirt of scanned boulders at its foot where the
     swell has broken pieces off it. */
  const cliffMat = cliffMaterial({ strata: 1.5, wet: 2.4, tint: [0.68, 0.68, 0.66] });
  applyOptionalCustomStem(cliffMat, 'rock_coastal_wet_basalt_barnacles', { repeat: [2.1, 2.1], srgb: true });
  if (cliffMat.userData && cliffMat.userData.u && cliffMat.userData.u.tGRock) {
    applyCustomMap(cliffMat.userData.u.tGRock, 'value', 'wet_moss_rock_slimshi.jpg', { repeat: [1, 1] });
  }
  applyCoastBarnacleNormal(cliffMat, [2.4, 2.4], 1.05);
  const footPts = [];
  stacks.forEach(([sx, sz, r, hh], i) => {
    const g = rockMass(701 + i * 7, { R: r, H: hh, cols: 34, rows: 16, taper: 0.45 + rng() * 0.25, batter: (rng() - 0.5) * 0.22, base: -8 });
    const m = new THREE.Mesh(g, cliffMat);
    m.position.set(sx, 0, sz);
    m.rotation.y = rng() * 6.283;
    m.castShadow = true; m.receiveShadow = true;
    root.add(m);
    // a second, smaller mass leaning against the first: stacks come in families
    if (r > 7) {
      const g2 = rockMass(900 + i * 13, { R: r * 0.45, H: hh * (0.35 + rng() * 0.3), cols: 24, rows: 12, taper: 0.5, base: -7 });
      const a = rng() * 6.283;
      const m2 = new THREE.Mesh(g2, cliffMat);
      m2.position.set(sx + Math.cos(a) * r * 1.0, 0, sz + Math.sin(a) * r * 1.0);
      m2.rotation.y = rng() * 6.283;
      m2.castShadow = true; m2.receiveShadow = true;
      root.add(m2);
    }
    for (let k = 0; k < 10; k++) {
      const a = rng() * 6.283, rr = r * (1.0 + rng() * 0.6);
      footPts.push({ x: sx + Math.cos(a) * rr, y: -0.6 - rng() * 0.8, z: sz + Math.sin(a) * rr, ry: rng() * 6, s: (0.4 + rng() * 0.9) * 2.2, sy: 0.8 + rng() * 0.5 });
    }
  });
  root.add(scanRocks(footPts, { kit: 'boulders', waterY: 0.3, wet: 1.6, moss: 0, tint: 0x8a8070, grey: 0.4, sink: 0 }));
  // loose rocks on the shelf: only where the shelf is fairly level (on the steep face they
  // hung half off the edge), and set in by the slope under them
  const slopeAt = (x, z) => Math.hypot(h(x + 0.6, z) - h(x - 0.6, z), h(x, z + 0.6) - h(x, z - 0.6)) / 1.2;
  const shelfRocks = samplePoints(160, { x: -80, z: -10, w: 160, h: 30 }, (x, z, r) => {
    const d = z - zc(x);
    if (d < -1 || d > 9) return null;
    if (Math.hypot(x - ledge.x, z - ledge.z) < 2.8) return null;
    const sl = slopeAt(x, z);
    if (sl > 0.55) return null;
    const s0 = 0.2 + r() * 0.7;
    return { y: h(x, z) - 0.1 - sl * s0 * 1.4, ry: r() * 6, s: s0 };
  }, rng);
  // the same warm sandstone as the cliff they broke from, not grey-black lumps
  root.add(scanRocks(shelfRocks.map((p) => ({ ...p, s: p.s * 2.2 })), { kit: 'slabs', waterY: 0.3, wet: 1.0, moss: 0.05, tint: 0xc4b294, grey: 0.15, shadow: false }));
  // reef platforms either side of the swim: photo-scanned rock shelves, half awash
  for (const [x, dz, ry, k, name] of [[-40, -5, 0.5, 0.55, 'coast_rocks_01'], [44, -6, 2.4, 0.5, 'coast_rocks_02']]) {
    const sh = scanProp(name, { scale: k, ry, wet: { waterY: 0.3, wet: 1.4, moss: 0.05, grey: 0.6, tint: 0x9a968e } });
    sh.position.set(x, -1.45, zc(x) + dz); root.add(sh);
  }
  // Weathered coastal mooring timber dolphins (`pier_pilings_barnacle_timber_slimshi.jpg`) in the tidal coves
  {
    const pileMat = new THREE.MeshStandardMaterial({
      map: tex('wood_albedo_slimshi.jpg'),
      normalMap: tex('wood_normal_slimshi.jpg', { srgb: false }),
      color: 0xbca992,
      roughness: 0.88
    });
    applyCustomMap(pileMat, 'map', 'pier_pilings_barnacle_timber_slimshi.jpg', {
      repeat: [1.5, 1], srgb: true, clampS: false, clampT: true,
      onApply: (mt) => { mt.color.setHex(0xe8e2d8); }
    });
    applyCustomMap(pileMat, 'bumpMap', 'pier_pilings_barnacle_timber_slimshi.jpg', {
      repeat: [1.5, 1], srgb: false, clampS: false, clampT: true,
      onApply: (mt) => { mt.bumpScale = 0.018; }
    });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0x6e5d46, roughness: 0.94 });
    applyCustomMap(ropeMat, 'map', 'harpoon_shaft_grip_cord_wrap_slimshi.jpg', {
      repeat: [3, 2], srgb: true, onApply: (mt) => { mt.color.setHex(0xc8bca8); }
    });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x8e7c66, roughness: 0.92 });
    const pilingsGrp = new THREE.Group();
    const coastPosts = [
      // West cove 3-pile lashed mooring dolphin (barnacles right in the tidal splash zone)
      [-15.2, zc(-15.2) - 2.6, 2.45, 0.16, 0.04, 0.03],
      [-14.6, zc(-15.2) - 3.0, 2.34, 0.15, -0.03, 0.04],
      [-15.0, zc(-15.2) - 3.4, 2.26, 0.15, 0.03, -0.04],
      // East cove weathered pier-remnant pilings
      [18.6, zc(18.6) - 2.8, 2.30, 0.15, -0.03, 0.02],
      [20.4, zc(20.4) - 3.6, 2.05, 0.14, 0.04, -0.02]
    ];
    for (const [px, pz, topY, r, lx, lz] of coastPosts) {
      const botY = Math.min(h(px, pz) - 0.55, -2.0);
      const ph = Math.max(1.2, topY - botY);
      const cyl = P.shadowed(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r * 1.06, ph, 18), pileMat));
      cyl.position.set(px, (topY + botY) * 0.5, pz);
      cyl.rotation.set(lx, 0, lz);
      pilingsGrp.add(cyl);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r * 0.94, 0.035, 16), capMat);
      cap.position.set(px, topY + 0.016, pz);
      pilingsGrp.add(cap);
      for (let k = 0; k < 3; k++) {
        const wr = new THREE.Mesh(new THREE.TorusGeometry(r * 0.99, 0.014, 7, 18), ropeMat);
        wr.rotation.x = Math.PI / 2;
        wr.position.set(px, topY - 0.20 - k * 0.034, pz);
        pilingsGrp.add(wr);
      }
    }
    root.add(P.bakeStatic(pilingsGrp));
  }
  // kelp and wrack along the waterline
  const kelpMat = foliageMaterial(null, { sway: 0.5, translucency: 0.5, vertexColors: true, roughness: 0.4 });
  const kelp = bladeClump({ seed: 731, blades: 10, radius: 0.12, hMin: 0.25, hMax: 0.6, wBase: 0.05, lean: 1.6, segs: 4, green: [0.2, 0.16, 0.06], tip: [0.34, 0.28, 0.1], dryShare: 0.0 });
  root.add(scatterInstances(kelp, kelpMat.mat, kelpMat.depth, samplePoints(Math.round(500 * q.grass), { x: -90, z: -20, w: 180, h: 34 }, (x, z, r) => {
    const y = h(x, z);
    if (y < -0.6 || y > 0.35) return null;
    if (slopeAt(x, z) > 0.7) return null;
    if (boulders.some((b) => Math.hypot(x - b.x, z - b.z) < b.r * 1.35)) return null;
    return { y: y - 0.04, ry: r() * 6, s: 0.8 + r() * 0.8 };
  }, rng), { castShadow: false }));
  // coastal grass on the cliff top, bent by the wind
  const grassMat = foliageMaterial(null, { sway: 0.35, translucency: 0.5, vertexColors: true, roughness: 0.8 });
  const tuft = bladeClump({ seed: 741, blades: 22, radius: 0.16, hMin: 0.25, hMax: 0.55, wBase: 0.012, lean: 0.9, segs: 4, green: [0.3, 0.34, 0.14], tip: [0.5, 0.46, 0.24], dryShare: 0.35 });
  root.add(scatterInstances(tuft, grassMat.mat, grassMat.depth, samplePoints(Math.round(900 * q.grass), { x: -110, z: 0, w: 220, h: 60 }, (x, z, r) => {
    const d = z - zc(x);
    if (d < 13 || d > 45) return null;
    // only on the turf: not on the cliff face or its lip, where a tuft stands out in the air
    if (slopeAt(x, z) > 0.45 || slopeAt(x, z - 1.2) > 0.6) return null;
    return { y: h(x, z) - 0.04, ry: r() * 6, s: 0.8 + r() * 0.9 };
  }, rng), { castShadow: false }));
  {
    const flowerMap = customCutoutAlphaTex('foliage_shore_wildflower_sedge_cutout', {
      size: 512, low: 8, high: 38, chromaWeight: 0.56, clampEdge: true
    });
    const flowerMat = foliageMaterial(flowerMap, { sway: 0.22, translucency: 0.44, color: 0xe8dec4 });
    flowerMat.mat.side = THREE.DoubleSide; flowerMat.mat.alphaTest = 0.30;
    if (flowerMat.depth) { flowerMat.depth.side = THREE.DoubleSide; flowerMat.depth.alphaTest = 0.30; }
    const flowerPts = samplePoints(34, { x: -110, z: 6, w: 220, h: 58 }, (x, z, r) => {
      const d = z - zc(x);
      if (d < 12 || d > 32) return null;
      const y = h(x, z);
      if (slopeAt(x, z) > 0.52 || y < 2.4 || y > 18) return null;
      return { x, y: y - 0.03, z, ry: r() * 6, s: 0.66 + r() * 0.34, sy: 0.9 + r() * 0.26 };
    }, rng);
    if (flowerPts.length) root.add(scatterInstances(cardGeometry(1.3, 1.45), flowerMat.mat, flowerMat.depth, flowerPts, { castShadow: false, tint: 0.20 }));
  }
  // wind-bent pines on the headland
  const pineMap = tex('pine_card_slimshi.png'); pineMap.wrapS = pineMap.wrapT = THREE.ClampToEdgeWrapping;
  const pines = forest(pineTemplate(17, { height: 9 }), foliageMaterial(pineMap, { sway: 0.15, translucency: 0.25, color: 0xb0c0a0 , leaf: 'evergreen' }), samplePoints(30, { x: -120, z: 16, w: 240, h: 50 }, (x, z, r) => {
    const d = z - zc(x);
    if (d < 16 || d > 50) return null;
    return { y: h(x, z) - 0.12, ry: r() * 6, s: 0.7 + r() * 0.5, rz: 0.12 };
  }, rng), null, { shadow: false });
  root.add(pines);
  // the lighthouse on the headland to the right
  const lh = PL.lighthouse();
  const lhx = 78, lhz = zc(78) + 18;
  lh.position.set(lhx, h(lhx, lhz) - 0.5, lhz); lh.scale.setScalar(0.65);
  root.add(lh);
  // a turning beam at night
  const beamGeo = new THREE.ConeGeometry(6, 120, 24, 1, true); beamGeo.translate(0, -60, 0); beamGeo.rotateZ(Math.PI / 2);
  const beam = new THREE.Mesh(beamGeo, new THREE.ShaderMaterial({
    uniforms: { uAmt: { value: 0 } },
    vertexShader: 'varying float vX; void main(){ vX = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform float uAmt; varying float vX; void main(){ float a = exp(-vX * 0.025) * 0.35 * uAmt; gl_FragColor = vec4(vec3(1.0, 0.92, 0.7) * a, 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  }));
  lh.updateMatrixWorld(true);
  const lamp = lh.userData.lamp;
  const beamHolder = new THREE.Group();
  if (lamp) { lamp.getWorldPosition(beamHolder.position); }
  beamHolder.add(beam);
  root.add(beamHolder);
  /* tide pools on the shelf: each sits in the flattest hollow near where it was meant to go,
     and its still surface is a level plane a little below the lowest point of its rim, so
     the rock rises round it on every side (a disc laid on a slope cut into the rock like a
     sticker). A dark, wet ring of rock frames it. */
  const poolMat = new THREE.MeshPhysicalMaterial({ color: 0x14302e, roughness: 0.04, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.86 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x23251f, roughness: 0.3, transparent: true, opacity: 0.55, depthWrite: false });
  const pools = [[-6.5, 2.0, 0.9], [-9, 3.6, 1.3], [-4.2, 3.3, 0.6], [5.5, 2.6, 0.8]];
  const rimMax = (x, z, r) => { let lo = 1e9, hi = -1e9; for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; const y = h(x + Math.cos(a) * r, z + Math.sin(a) * r); lo = Math.min(lo, y); hi = Math.max(hi, y); } return { lo, hi }; };
  for (const [px0, dz0, r0] of pools) {
    // search round the intended spot for the place where the rim is most level
    let best = null;
    for (let i = 0; i < 40; i++) {
      const px = px0 + (i ? rand(-1.6, 1.6) : 0), pz = zc(px0) + dz0 + (i ? rand(-1.2, 1.2) : 0);
      if (Math.hypot(px - ledge.x, pz - ledge.z) < 2.6) continue;
      const { lo, hi } = rimMax(px, pz, r0);
      const centre = h(px, pz);
      if (centre > lo) continue;                       // must be a hollow, not a hump
      const score = hi - lo;
      if (!best || score < best.score) best = { px, pz, lo, score };
    }
    if (!best || best.score > 0.25) continue;
    const { px, pz, lo } = best;
    const r = r0 * (best.score > 0.12 ? 0.75 : 1);
    const py = lo - 0.03;
    const shape = new THREE.Shape();
    for (let k = 0; k <= 24; k++) { const a = k / 24 * Math.PI * 2, rr = r * (1 + 0.12 * Math.sin(a * 3 + px) + 0.06 * Math.sin(a * 7)); if (k) shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.8); else shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.8); }
    const pool = new THREE.Mesh(new THREE.ShapeGeometry(shape, 6), poolMat);
    pool.rotation.x = -Math.PI / 2; pool.position.set(px, py, pz);
    pool.renderOrder = 2;
    root.add(pool);
    const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.95, r * 1.35, 28, 1), rimMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(px, py + 0.01, pz); ring.scale.set(1, 0.8, 1);
    // drape the ring over the rock so it never floats or cuts in
    { const p = ring.geometry.attributes.position; for (let k = 0; k < p.count; k++) { const lx = p.getX(k), ly = p.getY(k) * 0.8; p.setZ(k, Math.max(0, h(px + lx, pz - ly) - py) + 0.012); } p.needsUpdate = true; ring.scale.set(1, 1, 1); }
    root.add(ring);
    for (let k = 0; k < 3; k++) {
      const a = anemone([0x2a9a6a, 0xc84a6a, 0x9a6ac8][k % 3]);
      a.position.set(px + rand(-r * 0.5, r * 0.5), py - 0.08, pz + rand(-r * 0.35, r * 0.35)); a.scale.setScalar(1 + rng());
      root.add(a);
    }
    const st = starfish(rng() < 0.5 ? 0xd8642a : 0x8a3a6a);
    st.position.set(px + rand(-r * 0.4, r * 0.4), py - 0.06, pz + rand(-r * 0.3, r * 0.3)); st.rotation.y = rng() * 6;
    root.add(st);
  }
  // a ship on the horizon
  const ship = cargoShip();
  ship.position.set(-500, 0, -1400); ship.rotation.y = 0.05;
  root.add(ship);
  // where the surf breaks: offshore stacks and the outer boulders
  const surfPts = [...stacks.map(([x, z, r]) => ({ x: x, z: z + r * 0.9, r })), ...boulders.filter((b) => h(b.x, b.z) > -0.2 && b.z < zc(b.x) - 1).slice(0, 18).map((b) => ({ x: b.x, z: b.z - b.r * 0.6, r: b.r }))];
  for (const sp of surfPts) { sp.prev = 0; sp.cool = 0; }

  // Stand near the forward seaward brow (~0.32 m behind the basalt drop-off into deep surf)
  const angler = new THREE.Vector3(ledge.x, ledge.y + 1.68, ledge.z - 0.88);
  const spot = {
    id: 'coast', root, water, heightFn: h, angler, look: new THREE.Vector3(0.05, -0.16, -1).normalize(), shoreZ: zc(0) - 1.55,
    cast: { minDist: 6, maxDist: 70 },
    fishZone: (x, z) => z < zc(x) - 2.2 && h(x, z) < -0.6,
    depthAt: (x, z) => Math.max(0, -h(x, z)),
    solidTopAt(x, z) {
      const gy = h(x, z);
      return gy >= -0.04 ? gy : -Infinity;
    },
    defaults: { time: 'golden', weather: 'clear' }, fog: makeFog(0xc8d4dc, 0.0016, 0.02),
    underTint: 0x1f6070, underFogDensity: 0.07,
    ambience: 'coast',
    life: { jumpLooks: ['mackerel', 'seabass'], insects: false },
    update(dt, t) {
      const night = sky ? sky.current.night : 0;
      if (lamp) lamp.material.emissiveIntensity = 1 + night * 5;
      beam.material.uniforms.uAmt.value = clamp((night - 0.2) / 0.6, 0, 1);
      beamHolder.rotation.y = t * 0.6;
      ship.position.x += dt * 1.2;
      if (ship.position.x > 900) ship.position.x = -900;
      // surf: when a crest arrives at a rock, it bursts into spray
      for (const sp of surfPts) {
        const y = water.heightAt(sp.x, sp.z, t);
        sp.cool -= dt;
        if (y > 0.18 && y > sp.prev && sp.cool <= 0 && Math.random() < 0.6) {
          sp.cool = rand(2.5, 5);
          const n = Math.round(30 + sp.r * 25);
          for (let i = 0; i < n; i++) {
            const a = rand(-1.2, 1.2) + Math.PI / 2;
            const up = rand(1.5, 4.5) * (0.6 + Math.min(1.5, sp.r * 0.3));
            fx.normal.spawn(sp.x + rand(-sp.r, sp.r) * 0.6, y + 0.2, sp.z + rand(-0.3, 0.3), {
              life: 0.9 + Math.random() * 0.9, vx: Math.cos(a) * rand(0.2, 1.2), vy: up, vz: Math.sin(a) * rand(0.6, 1.8), grav: 9.8, drag: 0.5,
              size: 0.05 + Math.random() * 0.12, grow: 1.2, alpha: 0.75, color: [0.93, 0.96, 0.98]
            });
          }
          for (let i = 0; i < 24; i++) fx.normal.spawn(sp.x + rand(-sp.r, sp.r), y + rand(0.3, 2.2), sp.z + rand(-0.5, 0.5), { life: 1.8 + Math.random() * 1.8, vx: rand(-0.3, 0.3), vy: rand(0.3, 0.9), vz: rand(0.2, 0.8), grav: 0.05, drag: 0.4, size: 0.25 + sp.r * 0.08, grow: 3, alpha: 0.1, color: [0.92, 0.95, 0.97] });
          water.addRipple(sp.x, sp.z, 1.2);
        }
        sp.prev = y;
      }
    },
    dispose() {}
  };
  const coastLandmarks = [
    ...stacks.slice(0, 3).map(([sx, sz, r]) => ({ type: 'reef', kind: 'rocks', x: sx, z: sz, r: r * 1.15, zh: '近海蚀柱暗礁', en: 'Offshore sea stack reef' })),
    { type: 'reef', kind: 'rocks', x: -40, z: zc(-40) - 5, r: 5.5, zh: '西侧海蚀礁盘', en: 'West submerged reef shelf' },
    { type: 'piling', kind: 'piling', x: -15.0, z: zc(-15.2) - 3.0, r: 2.2, zh: '藤壶老系船木桩', en: 'Barnacled mooring pilings' },
    { type: 'reef', kind: 'rocks', x: 44, z: zc(44) - 6, r: 5.0, zh: '东侧海蚀礁盘', en: 'East submerged reef shelf' },
    { type: 'weeds', kind: 'weeds', x: -16, z: zc(-16) - 4, r: 4.0, zh: '海带丛礁缘', en: 'Kelp reef fringe' }
  ];
  populateSpotStructures(spot, { water, seed: 701, spawnCount: 3, landmarks: coastLandmarks });
  return spot;
}
