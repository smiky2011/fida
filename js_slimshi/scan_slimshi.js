/* Photo-scanned models (CC0, Poly Haven): rocks, stumps, logs, ferns, a pier and small props.
   Everything loads once at boot and is shared; builders ask for parts synchronously and get
   a group that fills in when the file arrives (normally before the first frame is drawn).
   Rocks: the moss sets are split into single rocks, each recentred with its base at y = 0
   and scaled to unit size, so a scatter can pick sizes freely. A shader patch adds the wet,
   dark, glossy band at the waterline and a little moss on top, like the procedural rocks. */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const ROOT = './assets_slimshi/scan/';
const FILES = ['rock_moss_set_01', 'rock_moss_set_02', 'rock_07', 'rock_09', 'stone_01', 'coast_rocks_01', 'coast_rocks_02',
  'coastal_cliff_02', 'dead_tree_trunk', 'tree_stump_01', 'fern_02', 'wooden_bucket_01', 'folding_wooden_stool',
  'modular_wooden_pier', 'rubber_boots', 'fishermans_hat', 'wooden_crate_01'];
export const SPOT_SCANS = {
  ditch: ['rock_moss_set_01', 'rock_moss_set_02', 'tree_stump_01', 'wooden_bucket_01', 'dead_tree_trunk'],
  reservoir: ['rock_moss_set_01', 'rock_moss_set_02', 'dead_tree_trunk', 'tree_stump_01', 'wooden_bucket_01', 'folding_wooden_stool'],
  villa: ['rock_moss_set_01', 'rock_moss_set_02', 'tree_stump_01', 'folding_wooden_stool', 'wooden_crate_01'],
  surge: ['coast_rocks_01', 'coast_rocks_02', 'coastal_cliff_02', 'dead_tree_trunk'],
  harbor: ['coast_rocks_01', 'coast_rocks_02', 'coastal_cliff_02', 'modular_wooden_pier', 'wooden_crate_01', 'rubber_boots', 'fishermans_hat'],
  stream: ['rock_07', 'rock_09', 'stone_01', 'fern_02', 'dead_tree_trunk'],
  coast: ['coast_rocks_01', 'coast_rocks_02', 'coastal_cliff_02', 'modular_wooden_pier', 'dead_tree_trunk'],
  ice: ['rock_07', 'rock_09', 'stone_01', 'wooden_bucket_01', 'rubber_boots'],
  neighbor: ['rock_moss_set_01', 'rock_moss_set_02', 'tree_stump_01', 'wooden_crate_01', 'folding_wooden_stool']
};
const SPOT_NEIGHBORS = {
  ditch: ['reservoir', 'stream'],
  reservoir: ['ditch', 'villa', 'neighbor'],
  villa: ['reservoir', 'neighbor'],
  surge: ['coast', 'harbor'],
  harbor: ['coast', 'surge'],
  stream: ['ditch', 'ice'],
  coast: ['harbor', 'surge'],
  ice: ['stream', 'reservoir'],
  neighbor: ['villa', 'reservoir']
};
const loader = new GLTFLoader();
const cache = new Map();          // name -> Promise<gltf scene>
const ready = new Map();          // name -> scene once loaded
const failed = new Set();         // name -> settled with error so warmup never deadlocks
const inFlightFrac = new Map();   // name -> 0..0.95 byte download progress

export function preloadScans() { return Promise.all(FILES.map((f) => load(f).catch(() => null))); }
function scansForSpot(spotId) {
  const wanted = SPOT_SCANS[spotId] || SPOT_SCANS.reservoir;
  return [...new Set(wanted.filter((name) => FILES.includes(name)))];
}
function idleScanOrderForSpot(spotId) {
  const around = SPOT_NEIGHBORS[spotId] || [];
  const order = [];
  const pushSpot = (id) => {
    for (const name of scansForSpot(id)) if (!order.includes(name)) order.push(name);
  };
  pushSpot(spotId);
  around.forEach(pushSpot);
  for (const name of FILES) if (!order.includes(name)) order.push(name);
  return order;
}
export function preloadScansForSpot(spotId) {
  return Promise.all(scansForSpot(spotId).map((f) => load(f).catch(() => null)));
}
export function queueIdleScanWarmup(spotId) {
  const order = idleScanOrderForSpot(spotId).filter((name) => !ready.has(name));
  if (!order.length) return false;
  const idle = (typeof requestIdleCallback === 'function')
    ? requestIdleCallback.bind(globalThis)
    : (cb) => setTimeout(() => cb({ timeRemaining: () => 12, didTimeout: false }), 240);
  const pump = () => {
    if (document.hidden) {
      document.addEventListener('visibilitychange', () => idle(pump), { once: true });
      return;
    }
    const name = order.shift();
    if (name) load(name).catch(() => null);
    if (order.length > 0) idle(pump);
  };
  idle(pump);
  return true;
}
function load(name) {
  if (!cache.has(name)) {
    cache.set(name, new Promise((res, rej) => loader.load(
      ROOT + name + '_slimshi.glb',
      (g) => {
        inFlightFrac.delete(name);
        failed.delete(name);
        g.scene.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = true; o.receiveShadow = true;
          if (o.geometry) o.geometry.userData.shared = true;
          // the scan's maps are loaded once and shared by every swim: never freed on unload
          for (const m of [].concat(o.material)) for (const k in m) if (m[k] && m[k].isTexture) m[k].userData.shared = true;
        });
        ready.set(name, g.scene);
        res(g.scene);
      },
      (ev) => {
        if (ev && ev.lengthComputable && ev.total > 0) {
          inFlightFrac.set(name, Math.min(0.95, Math.max(0, ev.loaded / ev.total)));
        }
      },
      (err) => {
        inFlightFrac.delete(name);
        failed.add(name);
        cache.delete(name);
        rej(err);
      }
    )));
  }
  return cache.get(name);
}
/* run fn(scene) now if loaded, else when it arrives */
function withScene(name, fn) {
  if (ready.has(name)) fn(ready.get(name));
  else load(name).then(fn).catch(() => {});
}

/* ---------- materials: wet band and moss on scanned rock ---------- */
const patched = new WeakMap();
export function wetRock(mat, { waterY = 0, wet = 0.35, moss = 0.3, tint = null, snow = 0, grey = 0 } = {}) {
  const key = `${waterY}|${wet}|${moss}|${tint}|${snow}|${grey}`;
  let byKey = patched.get(mat);
  if (!byKey) { byKey = new Map(); patched.set(mat, byKey); }
  if (byKey.has(key)) return byKey.get(key);
  const m = mat.clone();
  if (tint != null) m.color = new THREE.Color(tint);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWaterY = { value: waterY };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSW; varying vec3 vSN;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 sw4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          sw4 = instanceMatrix * sw4;
        #endif
        vSW = (modelMatrix * sw4).xyz;
        vSN = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vSW; varying vec3 vSN; uniform float uWaterY; float sWet; float sMoss; float sSnow;
        float sh1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float svn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(sh1(i), sh1(i+vec2(1,0)), f.x), mix(sh1(i+vec2(0,1)), sh1(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), ${grey.toFixed(2)});
        float hw = vSW.y - uWaterY;
        sWet = 1.0 - smoothstep(-0.05, ${wet.toFixed(3)}, hw + svn(vSW.xz * 3.0) * 0.06);
        sMoss = smoothstep(0.5, 0.9, vSN.y) * smoothstep(0.35, 0.65, svn(vSW.xz * 1.7 + vSW.y)) * smoothstep(0.05, 0.4, hw) * ${moss.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.28, 0.1) * (0.7 + 0.5 * svn(vSW.xz * 9.0)), sMoss);
        diffuseColor.rgb *= mix(1.0, 0.45, sWet);
        sSnow = smoothstep(0.4, 0.75, vSN.y + (svn(vSW.xz * 4.0) - 0.5) * 0.3) * ${snow.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.97), sSnow);
        // under water: a green-brown film
        if (hw < -0.05) diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.7, 0.55), clamp(-hw * 0.8, 0.0, 0.6));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.22, sWet * step(-0.05, hw));
        roughnessFactor = mix(roughnessFactor, 1.0, sMoss);
        roughnessFactor = mix(roughnessFactor, 0.75, sSnow);`);
  };
  m.customProgramCacheKey = () => `wetrock-${key}`;
  byKey.set(key, m);
  return m;
}

/* ---------- the rock kit ---------- */
// boulders: the sandstone set (rounded, lichen and moss); slabs: the flat grey river stones;
// pebbles: small single stones. rock_07 and stone_01 are red jasper, kept out of the kits.
const KITS = { boulders: ['rock_moss_set_01'], slabs: ['rock_moss_set_02', 'rock_09'], mixed: ['rock_moss_set_01', 'rock_moss_set_02'] };
const kitCache = new Map();
function buildKit(kind) {
  if (kitCache.has(kind)) return kitCache.get(kind);
  const kit = [];
  for (const name of KITS[kind]) {
    const sc = ready.get(name); if (!sc) continue;
    sc.updateMatrixWorld(true);
    sc.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      g.computeBoundingBox();
      const b = g.boundingBox, c = new THREE.Vector3(); b.getCenter(c);
      const size = Math.max(b.max.x - b.min.x, b.max.z - b.min.z);
      g.translate(-c.x, -b.min.y, -c.z);
      g.scale(1 / size, 1 / size, 1 / size);
      g.computeBoundingSphere();
      g.userData.lodKind = 'rock';
      g.userData.shared = true;
      kit.push({ geo: g, mat: o.material, h: (b.max.y - b.min.y) / size, src: name });
    });
  }
  const out = kit.length ? kit : null;
  if (out) kitCache.set(kind, out);
  return out;
}

/* Scatter scanned rocks. points: [{ x, y, z, s (footprint metres), ry, sy?, sink? }].
   Each point takes a rock from the kit (seeded by position), sunk a little into the ground. */
export function scanRocks(points, { kit = 'mixed', waterY = 0, wet = 0.35, moss = 0.3, tint = null, snow = 0, grey = 0, sink = 0.18, shadow = true } = {}) {
  const group = new THREE.Group();
  const fill = () => {
    const K = buildKit(kit); if (!K) return;
    const byRock = K.map(() => []);
    for (const p of points) {
      const i = Math.abs(Math.floor(Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453)) % K.length;
      byRock[i].push(p);
    }
    const o = new THREE.Object3D();
    byRock.forEach((pts, i) => {
      if (!pts.length) return;
      const k = K[i];
      const im = new THREE.InstancedMesh(k.geo, wetRock(k.mat, { waterY, wet, moss, tint, snow, grey }), pts.length);
      pts.forEach((p, j) => {
        const s = p.s || 1, sy = p.sy || 1;
        o.position.set(p.x, p.y - s * sy * k.h * (p.sink ?? sink), p.z);
        o.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
        o.scale.set(s, s * sy, s);
        o.updateMatrix(); im.setMatrixAt(j, o.matrix);
      });
      im.castShadow = shadow; im.receiveShadow = true;
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.userData.scatter = true;
      if (pts.reduce((a, p) => a + (p.s || 1), 0) / pts.length < 0.9) im.userData.smallScatter = true;
      group.add(im);
    });
  };
  const need = KITS[kit];
  if (need.every((f) => ready.has(f))) fill();
  else Promise.all(need.map(load)).then(fill).catch(() => {});
  return group;
}
/* the kit's rock heights, for callers that need to know how tall a rock of footprint s is */
export function rockHeight(kit = 'mixed') { const K = buildKit(kit); return K ? K.reduce((a, k) => a + k.h, 0) / K.length : 0.5; }

/* A single scanned model, cloned (geometry and materials shared).
   opts: { scale, ry, wet, ground, keep } — ground: recentre so the base sits at y = 0 over the
   origin; keep: names of the nodes to keep (a modular kit laid out side by side) */
const boxes = new Map();
export function scanProp(name, { scale = 1, ry = 0, wet = null, ground = true, keep = null } = {}) {
  const group = new THREE.Group();
  withScene(name, (sc) => {
    const c = sc.clone(true);
    if (keep) { const drop = []; c.traverse((o) => { if (o.isMesh && !keep.includes(o.name)) drop.push(o); }); drop.forEach((o) => o.removeFromParent()); }
    if (wet) c.traverse((o) => { if (o.isMesh) o.material = wetRock(o.material, wet); });
    if (ground) {
      if (!boxes.has(name)) boxes.set(name, new THREE.Box3().setFromObject(sc));
      const b = boxes.get(name);
      c.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    }
    const w = new THREE.Group(); w.add(c);
    w.scale.setScalar(scale);
    w.rotation.y = ry;
    group.add(w);
  });
  return group;
}
/* the size of a scanned model as loaded (before scale) */
export function scanSize(name) {
  const sc = ready.get(name); if (!sc) return new THREE.Vector3(1, 1, 1);
  if (!boxes.has(name)) boxes.set(name, new THREE.Box3().setFromObject(sc));
  return boxes.get(name).getSize(new THREE.Vector3());
}

/* Instanced copies of a scan (ferns, stumps), base at each point's y */
export function scanScatter(name, points, { shadow = false } = {}) {
  const group = new THREE.Group();
  withScene(name, (sc) => {
    sc.updateMatrixWorld(true);
    const meshes = []; sc.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const o = new THREE.Object3D();
    if (!boxes.has(name)) boxes.set(name, new THREE.Box3().setFromObject(sc));
    const b = boxes.get(name);
    const centre = new THREE.Matrix4().makeTranslation(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    for (const m of meshes) {
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld).applyMatrix4(centre);
      const im = new THREE.InstancedMesh(g, m.material, points.length);
      points.forEach((p, j) => { o.position.set(p.x, p.y, p.z); o.rotation.set(0, p.ry || 0, 0); o.scale.setScalar(p.s || 1); o.updateMatrix(); im.setMatrixAt(j, o.matrix); });
      im.castShadow = shadow; im.receiveShadow = true;
      im.computeBoundingSphere();
      group.add(im);
    }
  });
  return group;
}
export function scanWarmProgress(spotId = null) {
  const wanted = spotId ? scansForSpot(spotId) : FILES;
  const total = wanted.length;
  if (!total) return { done: 0, total: 0, ready: true, fraction: 1 };
  let done = 0;
  let partial = 0;
  for (const f of wanted) {
    if (ready.has(f) || failed.has(f)) done++;
    else partial += inFlightFrac.get(f) || 0;
  }
  return {
    done,
    total,
    ready: done >= total,
    fraction: Math.min(1, (done + partial) / total)
  };
}
export function scanReady(spotId = null) {
  return scanWarmProgress(spotId).ready;
}
