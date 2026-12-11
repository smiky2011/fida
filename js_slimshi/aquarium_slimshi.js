/* The home aquarium & private courtyard fishpond: dual-scene & dual-water showcase for kept fish.
   - 'tank' mode: Indoor gallery giant tank (Takashi Amano freshwater aquascape OR marine coral reef tank).
   - 'pond' mode: Backyard courtyard pond with strict ecological separation:
       * 'fresh' (淡水曲水锦鲤塘): Jiangnan bluestone rim, mossy rocks, lotus pads & blossoms,
         emerald bamboo fence, stone lantern, warm jade freshwater — freshwater species only.
       * 'salt'  (海水礁石潮汐池): Dark sea-eroded basalt rim, crystal-clear azure ocean water,
         coral sand, staghorn/table coral reef & swaying kelp — marine fish & seafood only.
   Supports interactive Stokes-settling pellet feeding (aq.feed() / click-to-feed), close-up fish
   tracking (aq.focusFish()), 1.0s first-person walk-in (aq.playWalkIn()), and strict snout/tail containment. */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { tex, clamp, lerp, rand, bus } from './core_slimshi.js';
import { applyCustomMap, customCutoutAlphaTex, customTexRecord } from './customtex_slimshi.js';
import { buildFish } from './fish_slimshi.js';
import { buildShiba, disposePetInstance } from './critters_slimshi.js';
import { getActivePetId } from './profile_slimshi.js';
import { bladeClump, foliageMaterial, scatterInstances, rockGeometry, rockMaterial, SHARED } from './nature_slimshi.js';
import { SPECIES } from './content_slimshi.js';
import { woodMat, disposeTree } from './props_slimshi.js';

const TANK = { w: 4.15, h: 1.32, d: 1.38, y: 0.82 };
const POND = { rx: 3.15, rz: 2.15, yTop: 0.76, depth: 2.55 };
const PET_PATIO_Y = POND.yTop;
const pondFishYLo = () => Math.max(POND.yTop - 1.05, POND.yTop - POND.depth + 0.28);
const pondFishYHi = () => POND.yTop - 0.18;
const pondFeedFloorY = () => Math.max(POND.yTop - 1.12, POND.yTop - POND.depth + 0.16);
const MAX_SHOWN = 28;
const V0 = new THREE.Vector3(), V1 = new THREE.Vector3();
const _imDummy = new THREE.Object3D();
const _feedPlane = new THREE.Plane();
const _feedHit = new THREE.Vector3();
const LAP_TANK = 0.28, LAP_POND = 0.22;
const PELLET_MAX = 24;
const RIPPLE_MAX = 8;
const GULP_RANGE = 0.12;

const BOTTOM_DWELLERS = new Set(['carp', 'blackcarp', 'catfish', 'burbot', 'loach', 'mandarin', 'grouper', 'seabream', 'prawn', 'crab', 'scallop']);
const SALT_SPOTS = new Set(['coast', 'harbor']);

/* Classify species into saltwater ('salt') vs freshwater ('fresh') from SPECIES[id].where:
   any fish/seafood primarily inhabiting coast / harbor belongs in the saltwater tidal pool. */
export function isSaltwaterFish(id) {
  const key = id && typeof id === 'object' ? (id.species || id.id) : id;
  const sp = SPECIES[key];
  if (!sp || !sp.where) return false;
  let saltW = 0, freshW = 0;
  for (const [spot, w] of Object.entries(sp.where)) {
    const val = Number(w) || 0;
    if (val <= 0) continue;
    if (SALT_SPOTS.has(spot)) saltW += val;
    else freshW += val;
  }
  return saltW > 0 && saltW >= freshW;
}

function planarDiscGeo(radius, segs = 40) {
  const g = new THREE.CircleGeometry(radius, segs);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, 0.5 + 0.495 * (pos.getX(i) / radius), 0.5 + 0.495 * (pos.getZ(i) / radius));
  }
  uv.needsUpdate = true;
  g.userData.shared = true;
  return g;
}

function assignTriplanarBoxUV(geo, scale = 1) {
  const pos = geo && geo.attributes ? geo.attributes.position : null;
  if (!pos) return geo;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  geo.computeBoundingBox();
  if (!geo.boundingBox) return geo;
  const scaleVec = Array.isArray(scale)
    ? { x: scale[0] ?? 1, y: scale[1] ?? scale[0] ?? 1, z: scale[2] ?? scale[0] ?? 1 }
    : (scale && typeof scale === 'object')
      ? { x: scale.x ?? 1, y: scale.y ?? 1, z: scale.z ?? 1 }
      : { x: scale || 1, y: scale || 1, z: scale || 1 };
  const bb = geo.boundingBox;
  const nor = geo.attributes.normal;
  const size = new THREE.Vector3(
    Math.max(1e-4, (bb.max.x - bb.min.x) * scaleVec.x),
    Math.max(1e-4, (bb.max.y - bb.min.y) * scaleVec.y),
    Math.max(1e-4, (bb.max.z - bb.min.z) * scaleVec.z)
  );
  const uv = new Float32Array(pos.count * 2);
  const repeat = 1.65;
  for (let i = 0; i < pos.count; i++) {
    const x = (pos.getX(i) - bb.min.x) * scaleVec.x;
    const y = (pos.getY(i) - bb.min.y) * scaleVec.y;
    const z = (pos.getZ(i) - bb.min.z) * scaleVec.z;
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    let u = 0;
    let v = 0;
    if (ny >= nx && ny >= nz) {
      u = x / size.x;
      v = z / size.z;
    } else if (nx >= nz) {
      u = z / size.z;
      v = y / size.y;
    } else {
      u = x / size.x;
      v = y / size.y;
    }
    uv[i * 2] = u * repeat;
    uv[i * 2 + 1] = v * repeat;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.attributes.uv.needsUpdate = true;
  return geo;
}

const AQ_ROCK_GEO_CACHE = new Map();
function buildRockMesh(seed, detail, material, scale) {
  const cacheKey = `${seed % 10}_${detail}`;
  let geo = AQ_ROCK_GEO_CACHE.get(cacheKey);
  if (!geo) {
    geo = rockGeometry(seed % 10 + 100, detail);
    assignTriplanarBoxUV(geo, [0.24, 0.20, 0.24]);
    geo.userData.shared = true;
    AQ_ROCK_GEO_CACHE.set(cacheKey, geo);
  }
  const m = new THREE.Mesh(geo, material);
  const sx = Array.isArray(scale) ? (scale[0] ?? 1) : (scale && scale.x) || scale || 1;
  const sy = Array.isArray(scale) ? (scale[1] ?? sx) : (scale && scale.y) || sx;
  const sz = Array.isArray(scale) ? (scale[2] ?? sx) : (scale && scale.z) || sx;
  m.scale.set(sx, sy, sz);
  return m;
}

function buildKelpRibbonCluster(seed, count, mat, swayAmp = 1) {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const h = 0.28 + ((seed + i * 7) % 5) * 0.07;
    const w = 0.07 + ((seed + i * 11) % 4) * 0.02;
    const geo = new THREE.PlaneGeometry(w, h, 1, 7);
    geo.translate(0, h * 0.5, 0);
    const pos = geo.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const y = pos.getY(j) / Math.max(1e-4, h);
      const bend = Math.sin(y * 2.9 + seed * 0.41 + i * 0.8) * 0.028 * swayAmp;
      const curl = Math.sin(y * 4.1 + seed * 0.27 + i * 1.1) * 0.038;
      pos.setXYZ(j, pos.getX(j) + bend * (0.25 + y), pos.getY(j), curl * y);
    }
    geo.computeVertexNormals();
    geo.userData.shared = true;
    const ribbon = new THREE.Mesh(geo, mat);
    const ang = (i / Math.max(1, count)) * Math.PI * 1.4 + seed * 0.17;
    const rad = 0.018 + i * 0.01;
    ribbon.position.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
    ribbon.rotation.y = ang + Math.PI * 0.5 + Math.sin(seed + i) * 0.2;
    ribbon.rotation.z = Math.sin(seed * 0.13 + i) * 0.12;
    ribbon.castShadow = true;
    ribbon.receiveShadow = true;
    g.add(ribbon);
  }
  return g;
}

function markNoAO(obj) {
  if (!obj) return;
  obj.userData.noAO = true;
  if (obj.children) obj.children.forEach((ch) => markNoAO(ch));
}

function buildDriftwoodGroup(bindCaustic = null) {
  const g = new THREE.Group();
  const barkMat = new THREE.MeshStandardMaterial({
    color: 0x4b3120,
    roughness: 0.86,
    map: tex('bark_albedo_slimshi.jpg', { repeat: 2 }),
    normalMap: tex('bark_normal_slimshi.jpg', { srgb: false, repeat: 2 })
  });
  applyCustomMap(barkMat, 'map', 'aqua_driftwood_sunken_bogwood_slimshi.jpg', {
    repeat: [2.4, 2.0],
    srgb: true,
    onApply: (mat) => { mat.color.setHex(0xf1e6dc); }
  });
  applyCustomMap(barkMat, 'bumpMap', 'aqua_driftwood_sunken_bogwood_slimshi.jpg', {
    repeat: [2.4, 2.0],
    srgb: false,
    onApply: (mat) => { mat.bumpScale = 0.014; }
  });
  if (bindCaustic) bindCaustic(barkMat, '0.58, 0.90, 0.78', 'aq-caustic-driftwood-r1', 0.36);
  const branches = [
    [[[-0.65, 0.04, -0.18], [-0.42, 0.19, -0.10], [-0.12, 0.36, -0.04], [0.16, 0.48, 0.05]], 0.042, 0.011],
    [[[-0.44, 0.17, -0.10], [-0.28, 0.30, -0.02 + 0.12], [-0.08, 0.41, 0.20]], 0.026, 0.008],
    [[[-0.35, 0.13, -0.12], [-0.52, 0.28, -0.26], [-0.68, 0.42, -0.30]], 0.024, 0.007],
    [[[0.52, 0.04, -0.22], [0.36, 0.16, -0.12], [0.22, 0.26, -0.02]], 0.032, 0.009]
  ];
  for (const [pts, r0, r1] of branches) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const geo = new THREE.TubeGeometry(curve, 20, 1, 8, false);
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const ring = Math.floor(i / 9) / 20;
      const rad = lerp(r0, r1, ring) * (1 + 0.12 * Math.sin(ring * 19 + i));
      const c = curve.getPointAt(clamp(ring, 0, 1));
      pos.setXYZ(i, c.x + nor.getX(i) * rad, c.y + nor.getY(i) * rad, c.z + nor.getZ(i) * rad);
    }
    geo.computeVertexNormals();
    geo.userData.shared = true;
    const m = new THREE.Mesh(geo, barkMat);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

function buildCoralCluster(seed, mainHex, tipHex, scale = 1, bindCaustic = null) {
  const g = new THREE.Group();
  const coralMat = new THREE.MeshStandardMaterial({ color: mainHex, roughness: 0.62, metalness: 0.04 });
  if (bindCaustic) bindCaustic(coralMat, '0.44, 0.88, 1.00', `aq-caustic-coral-${seed}`, 0.34);
  const polypMat = new THREE.MeshStandardMaterial({ color: tipHex, roughness: 0.48, emissive: tipHex, emissiveIntensity: 0.08 });
  applyCustomMap(coralMat, 'map', 'coral_staghorn_biolum_polyps_slimshi.jpg', {
    repeat: [1.3, 1.3],
    srgb: true,
    onApply: (mat) => { mat.color.setHex(0xffffff); }
  });
  applyCustomMap(coralMat, 'bumpMap', 'coral_staghorn_biolum_polyps_slimshi.jpg', {
    repeat: [1.3, 1.3],
    srgb: false,
    onApply: (mat) => { mat.bumpScale = 0.008; }
  });
  applyCustomMap(polypMat, 'map', 'coral_staghorn_biolum_polyps_slimshi.jpg', {
    repeat: [1.1, 1.1],
    srgb: true,
    onApply: (mat) => {
      mat.color.setHex(0xffffff);
      mat.emissive.setHex(tipHex);
      mat.emissiveIntensity = 0.18;
    }
  });
  applyCustomMap(polypMat, 'emissiveMap', 'coral_staghorn_biolum_polyps_slimshi.jpg', { repeat: [1.1, 1.1], srgb: true });
  const tipGeo = new THREE.SphereGeometry(0.016, 8, 6);
  tipGeo.userData.shared = true;
  const arms = 5 + (seed % 3);
  for (let i = 0; i < arms; i++) {
    const ang = (i / arms) * Math.PI * 2 + seed * 0.7;
    const spread = 0.06 + (i % 3) * 0.035;
    const h = 0.11 + ((seed + i * 3) % 4) * 0.028;
    const pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.cos(ang) * spread * 0.45, h * 0.45, Math.sin(ang) * spread * 0.45),
      new THREE.Vector3(Math.cos(ang + 0.22) * spread, h, Math.sin(ang + 0.22) * spread)
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 10, 0.013, 7, false);
    tube.userData.shared = true;
    const branch = new THREE.Mesh(tube, coralMat);
    branch.castShadow = branch.receiveShadow = true;
    g.add(branch);
    const tip = new THREE.Mesh(tipGeo, polypMat);
    tip.position.copy(pts[2]);
    g.add(tip);
  }
  g.scale.setScalar(scale);
  return g;
}

function buildLotusBlossom(colorHex = 0xf7b8cc) {
  const g = new THREE.Group();
  const petalMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45, side: THREE.DoubleSide });
  const coreMat = new THREE.MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.55 });
  const petalGeo = new THREE.ConeGeometry(0.022, 0.068, 5);
  petalGeo.userData.shared = true;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const p = new THREE.Mesh(petalGeo, petalMat);
    p.position.set(Math.cos(a) * 0.024, 0.024, Math.sin(a) * 0.024);
    p.rotation.z = -Math.cos(a) * 0.52;
    p.rotation.x = Math.sin(a) * 0.52;
    g.add(p);
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), coreMat);
  core.position.y = 0.02;
  g.add(core);
  return g;
}

export function createAquarium(engine) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x161412);
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 80);
  const root = new THREE.Group();
  scene.add(root);

  // Shared lights adjusted cleanly between indoor tank and outdoor courtyard pond (fresh vs salt)
  const sun = new THREE.DirectionalLight(0xffe8cc, 2.1);
  sun.position.set(-4, 4.5, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -2.5, near: 0.5, far: 16 });
  scene.add(sun);
  const hemi = new THREE.HemisphereLight(0xcfdce6, 0x382c22, 0.6);
  scene.add(hemi);
  const tankLight = new THREE.PointLight(0xbceaff, 6.5, 4.8, 1.45);
  tankLight.position.set(0, TANK.y + TANK.h + 0.18, 0);
  scene.add(tankLight);
  const lamp = new THREE.PointLight(0xffb46e, 5.2, 7.5, 1.55);
  lamp.position.set(2.4, 1.95, 1.25);
  scene.add(lamp);

  // Shared refractive caustic uniforms (high-res Voronoi tile with SHARED.uCaustic instant fallback)
  const uAqTime = { value: 0 };
  const uCausticMap = { value: SHARED.uCaustic.value };
  const uCausticTopY = { value: TANK.y + TANK.h - 0.065 };
  const uCausticCol = { value: new THREE.Color(0.58, 0.96, 0.84) };
  const uPixScale = { value: 720 };
  const pmrem = engine.renderer ? new THREE.PMREMGenerator(engine.renderer) : null;
  const aqStudioEnvScene = new THREE.Scene();
  aqStudioEnvScene.background = new THREE.Color(0x060708);
  const aqEnvRoom = new THREE.Mesh(
    new THREE.BoxGeometry(8.5, 4.8, 8.5),
    new THREE.MeshStandardMaterial({ color: 0x2d2722, roughness: 0.98, metalness: 0.02, side: THREE.BackSide })
  );
  aqEnvRoom.position.y = 1.9;
  aqStudioEnvScene.add(aqEnvRoom);
  const aqEnvFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 8.2),
    new THREE.MeshStandardMaterial({ color: 0x6a5849, roughness: 0.88, metalness: 0.04 })
  );
  aqEnvFloor.rotation.x = -Math.PI / 2;
  aqStudioEnvScene.add(aqEnvFloor);
  const aqEnvWarmWall = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 2.6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.78, 0.69, 0.58) })
  );
  aqEnvWarmWall.position.set(0, 1.85, -2.7);
  aqStudioEnvScene.add(aqEnvWarmWall);
  const aqEnvWindow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 1.3),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.78, 0.84, 0.88) })
  );
  aqEnvWindow.position.set(-2.2, 2.15, -1.6);
  aqEnvWindow.rotation.y = Math.PI / 4;
  aqStudioEnvScene.add(aqEnvWindow);
  const aqEnvCoolBar = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.12, 0.36),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.72, 0.86, 1.0) })
  );
  aqEnvCoolBar.position.set(0, 3.34, 0.2);
  aqStudioEnvScene.add(aqEnvCoolBar);
  const aqEnvWarmBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.10, 0.28),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.88, 0.72) })
  );
  aqEnvWarmBar.position.set(0.18, 3.16, -0.48);
  aqStudioEnvScene.add(aqEnvWarmBar);
  const aqEnvKey = new THREE.PointLight(0xdff1ff, 13, 9.5, 1.45);
  aqEnvKey.position.set(0, 3.15, 0.1);
  aqStudioEnvScene.add(aqEnvKey);
  const aqEnvWarmFill = new THREE.PointLight(0xffddb4, 6.5, 7.5, 1.65);
  aqEnvWarmFill.position.set(1.45, 2.35, 1.1);
  aqStudioEnvScene.add(aqEnvWarmFill);
  let aqStudioEnvRT = null;
  let aqStudioEnv = null;
  let externalSceneEnv = null;
  function ensureAqStudioEnv() {
    if (aqStudioEnv || !pmrem) return aqStudioEnv;
    aqStudioEnvRT = pmrem.fromScene(aqStudioEnvScene, 0.10);
    pmrem.dispose();
    aqStudioEnv = aqStudioEnvRT ? aqStudioEnvRT.texture : null;
    if (!externalSceneEnv) externalSceneEnv = aqStudioEnv;
    if (!scene.environment) scene.environment = aqStudioEnv;
    return aqStudioEnv;
  }
  const causticRec = customTexRecord('water_caustics_tile_slimshi.jpg', { srgb: false, clampEdge: false });
  if (causticRec.loaded) uCausticMap.value = causticRec.tex;
  else if (!causticRec.failed) causticRec.clones.push((t) => { uCausticMap.value = t; });

  // Substrates & submerged hardscape with normal-aware underwater refractive caustics
  const attachCaustics = (mat, rgbVec, key, strength = 0.44) => {
    const prevOnBeforeCompile = mat.onBeforeCompile;
    const prevCacheKey = mat.customProgramCacheKey;
    mat.onBeforeCompile = (sh, renderer) => {
      if (prevOnBeforeCompile) prevOnBeforeCompile(sh, renderer);
      sh.uniforms.uTime = uAqTime;
      sh.uniforms.uCaustic = uCausticMap;
      sh.uniforms.uCausticTopY = uCausticTopY;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWp;\nvarying vec3 vWn;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWn = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWp;\nvarying vec3 vWn;\nuniform float uTime;\nuniform float uCausticTopY;\nuniform sampler2D uCaustic;')
        .replace('#include <opaque_fragment>', `
          {
            float subMask = smoothstep(uCausticTopY + 0.008, uCausticTopY - 0.045, vWp.y);
            float upFace = smoothstep(-0.18, 0.82, normalize(vWn).y);
            vec2 cUvA = vWp.xz * 1.42 + vec2(uTime * 0.044, uTime * 0.031) + vWp.y * 0.18;
            vec2 cUvB = vWp.xz * 1.16 - vec2(uTime * 0.034, -uTime * 0.024) - vWp.y * 0.14;
            float c1 = texture2D(uCaustic, cUvA).r;
            float c2 = texture2D(uCaustic, cUvB).r;
            float web = smoothstep(0.10, 0.86, min(c1, c2)) + 0.36 * pow(max(0.0, c1 * c2), 1.6);
            outgoingLight += vec3(${rgbVec}) * web * (${strength.toFixed(2)}) * subMask * (0.28 + 0.72 * upFace);
          }
          #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => `${prevCacheKey ? prevCacheKey.call(mat) : ''}|${key}`;
  };

  const sandMat = new THREE.MeshStandardMaterial({ map: tex('sand_albedo_slimshi.jpg', { repeat: 0.6 }), roughness: 0.92 });
  applyCustomMap(sandMat, 'map', 'riverbed_pebbles_sand_slimshi.jpg', { repeat: [2.4, 1.1], srgb: true });
  attachCaustics(sandMat, '0.58, 0.94, 0.84', 'aq-caustic-fresh-r3', 0.50);

  const coralSandMat = new THREE.MeshStandardMaterial({
    color: 0xe8e0cf,
    map: tex('sand_albedo_slimshi.jpg', { repeat: 2.2 }),
    roughness: 0.86
  });
  attachCaustics(coralSandMat, '0.40, 0.86, 1.00', 'aq-caustic-salt-r3', 0.52);

  const mossRockMat = rockMaterial(0x8c9288);
  applyCustomMap(mossRockMat, 'map', 'wet_moss_rock_slimshi.jpg', { repeat: [1.5, 1.5], srgb: true });
  attachCaustics(mossRockMat, '0.56, 0.92, 0.82', 'aq-caustic-mossrock-r1', 0.40);
  const dragonStoneMat = rockMaterial(0x8d9087);
  applyCustomMap(dragonStoneMat, 'map', 'aqua_seiryu_dragon_stone_veins_slimshi.jpg', {
    repeat: [1.9, 1.9],
    srgb: true,
    onApply: (mat) => { mat.color.setHex(0xf0f4f6); }
  });
  applyCustomMap(dragonStoneMat, 'bumpMap', 'aqua_seiryu_dragon_stone_veins_slimshi.jpg', {
    repeat: [1.9, 1.9],
    srgb: false,
    onApply: (mat) => { mat.bumpScale = 0.012; }
  });
  attachCaustics(dragonStoneMat, '0.56, 0.92, 0.82', 'aq-caustic-seiryu-r1', 0.42);

  const basaltRockMat = new THREE.MeshStandardMaterial({
    color: 0x262f3a,
    roughness: 0.56,
    metalness: 0.08,
    map: tex('concrete_albedo_slimshi.jpg', { repeat: 2 }),
    normalMap: tex('bark_normal_slimshi.jpg', { srgb: false, repeat: 2 })
  });
  attachCaustics(basaltRockMat, '0.42, 0.86, 1.00', 'aq-caustic-basalt-r1', 0.36);

  const corallineRockMat = rockMaterial(0x564868);
  applyCustomMap(corallineRockMat, 'map', 'seabed_coral_reef_rock_slimshi.jpg', {
    repeat: [1.6, 1.6],
    srgb: true,
    onApply: (mat) => { mat.color.setHex(0xf3eef8); }
  });
  applyCustomMap(corallineRockMat, 'bumpMap', 'seabed_coral_reef_rock_slimshi.jpg', {
    repeat: [1.6, 1.6],
    srgb: false,
    onApply: (mat) => { mat.bumpScale = 0.010; }
  });
  attachCaustics(corallineRockMat, '0.44, 0.88, 1.00', 'aq-caustic-coralline-r1', 0.42);

  /* ======================================================================
     SCENE A: INDOOR GALLERY GIANT TANK ('tank' — fresh Amano vs salt Reef)
     ====================================================================== */
  const tankGroup = new THREE.Group();
  root.add(tankGroup);

  const floorMat = woodMat(1.4, 0xbfa482);
  applyCustomMap(floorMat, 'map', 'kitchen_wood_counter_slimshi.jpg', { repeat: [6, 5], srgb: true });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 14), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  tankGroup.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8d0c4, roughness: 0.92, map: tex('concrete_albedo_slimshi.jpg', { repeat: 3 }) });
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(18, 5.2), wallMat); backWall.position.set(0, 2.6, -2.15); backWall.receiveShadow = true;
  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(14, 5.2), wallMat); leftWall.position.set(-6.2, 2.6, 2.2); leftWall.rotation.y = Math.PI / 2;
  const win = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.85), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.18, 1.13, 1.04) }));
  win.position.set(-6.16, 2.35, 0.9); win.rotation.y = Math.PI / 2;
  tankGroup.add(backWall, leftWall, win);

  // Ambient East Asian gallery wall mural behind the tank stand (softly blended into room wall)
  const uGalleryMuralReady = { value: 0 };
  const galleryWallMuralMat = new THREE.MeshBasicMaterial({
    color: 0xd8cfc2,
    transparent: true,
    opacity: 0.44,
    depthWrite: false
  });
  applyCustomMap(galleryWallMuralMat, 'map', 'indoor_giant_tank_backwall_mural_slimshi.jpg', {
    repeat: [1, 1], srgb: true, clampEdge: true,
    onApply: () => { uGalleryMuralReady.value = 1; }
  });
  galleryWallMuralMat.onBeforeCompile = (sh) => {
    sh.uniforms.uReady = uGalleryMuralReady;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGwUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvGwUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uReady;\nvarying vec2 vGwUv;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float gwEdgeX = smoothstep(0.0, 0.16, vGwUv.x) * smoothstep(1.0, 0.84, vGwUv.x);
        float gwEdgeY = smoothstep(0.0, 0.14, vGwUv.y) * smoothstep(1.0, 0.86, vGwUv.y);
        diffuseColor.a *= uReady * gwEdgeX * gwEdgeY;`);
  };
  galleryWallMuralMat.customProgramCacheKey = () => 'aq-gallery-wall-mural-r1';
  const galleryWallMural = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 4.55), galleryWallMuralMat);
  galleryWallMural.position.set(0, 2.42, -2.13);
  markNoAO(galleryWallMural);
  tankGroup.add(galleryWallMural);

  const lightRigMat = new THREE.MeshStandardMaterial({ color: 0xc8cfd6, roughness: 0.24, metalness: 0.90 });
  const champBrassMat = new THREE.MeshStandardMaterial({ color: 0xcba668, roughness: 0.26, metalness: 0.88 });
  const lightGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.97, 0.92) });
  const lightCoolGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.80, 0.92, 1.0) });
  const lightRig = new THREE.Group();
  const railSpan = TANK.w - 0.55;
  const railGeo = new THREE.BoxGeometry(railSpan, 0.036, 0.062);
  railGeo.userData.shared = true;
  const crossGeo = new THREE.BoxGeometry(0.055, 0.035, 0.44);
  crossGeo.userData.shared = true;
  const cableGeo = new THREE.CylinderGeometry(0.003, 0.003, 0.46, 6);
  cableGeo.userData.shared = true;
  const bodyGeo = new THREE.BoxGeometry(railSpan - 0.16, 0.075, 0.36);
  bodyGeo.userData.shared = true;
  const diffuserGeo = new THREE.BoxGeometry(railSpan - 0.28, 0.018, 0.24);
  diffuserGeo.userData.shared = true;
  const kessilCanGeo = new THREE.CylinderGeometry(0.068, 0.074, 0.115, 16);
  kessilCanGeo.userData.shared = true;
  const kessilLensGeo = new THREE.CircleGeometry(0.056, 16);
  kessilLensGeo.rotateX(Math.PI / 2);
  kessilLensGeo.userData.shared = true;
  const rail = new THREE.Mesh(railGeo, lightRigMat);
  rail.position.y = TANK.y + TANK.h + 0.60;
  lightRig.add(rail);
  for (const x of [-railSpan * 0.42, 0, railSpan * 0.42]) {
    const cross = new THREE.Mesh(crossGeo, champBrassMat);
    cross.position.set(x, TANK.y + TANK.h + 0.60, 0);
    const cable = new THREE.Mesh(cableGeo, lightRigMat);
    cable.position.set(x, TANK.y + TANK.h + 0.37, 0);
    lightRig.add(cross, cable);
  }
  const fixture = new THREE.Mesh(bodyGeo, lightRigMat);
  fixture.position.set(0, TANK.y + TANK.h + 0.16, 0);
  const diffuserWarm = new THREE.Mesh(diffuserGeo, lightGlowMat);
  diffuserWarm.position.set(0, TANK.y + TANK.h + 0.118, -0.048);
  const diffuserCool = new THREE.Mesh(diffuserGeo, lightCoolGlowMat);
  diffuserCool.position.set(0, TANK.y + TANK.h + 0.114, 0.058);
  lightRig.add(fixture, diffuserWarm, diffuserCool);
  for (const kx of [-1.36, -0.68, 0, 0.68, 1.36]) {
    const can = new THREE.Mesh(kessilCanGeo, champBrassMat);
    can.position.set(kx, TANK.y + TANK.h + 0.105, 0.02);
    const lens = new THREE.Mesh(kessilLensGeo, lightCoolGlowMat);
    lens.position.set(kx, TANK.y + TANK.h + 0.046, 0.02);
    lightRig.add(can, lens);
  }
  tankGroup.add(lightRig);
  const tankCoolFill = new THREE.PointLight(0xd4edff, 6.2, 6.8, 1.45);
  tankCoolFill.position.set(-0.35, TANK.y + TANK.h + 0.15, 0.12);
  scene.add(tankCoolFill);
  const tankWarmFill = new THREE.PointLight(0xffd5a8, 3.8, 6.8, 1.55);
  tankWarmFill.position.set(0.45, TANK.y + TANK.h + 0.20, -0.14);
  scene.add(tankWarmFill);

  // Architectural Walnut & Brushed Champagne-Brass Pedestal Cabinetry + Warm LED Toe-Kick Underglow + Viewing Bench
  const standMat = woodMat(0.6, 0x563620);
  applyCustomMap(standMat, 'map', 'wood_burl_reelseat_slimshi.jpg', { repeat: [3, 1], srgb: true });
  const stand = new THREE.Mesh(new RoundedBoxGeometry(TANK.w + 0.16, TANK.y - 0.05, TANK.d + 0.16, 3, 0.022), standMat);
  stand.position.y = (TANK.y - 0.05) / 2 + 0.03; stand.castShadow = stand.receiveShadow = true;
  tankGroup.add(stand);
  // Brushed champagne-brass collar & vertical cabinet bay dividers
  const brassCollar = new THREE.Mesh(new THREE.BoxGeometry(TANK.w + 0.185, 0.032, TANK.d + 0.185), champBrassMat);
  brassCollar.position.y = TANK.y - 0.012;
  tankGroup.add(brassCollar);
  const pilasterGeo = new THREE.BoxGeometry(0.026, TANK.y - 0.10, 0.024);
  pilasterGeo.userData.shared = true;
  for (const px of [-TANK.w * 0.48, -TANK.w * 0.24, 0, TANK.w * 0.24, TANK.w * 0.48]) {
    const pil = new THREE.Mesh(pilasterGeo, champBrassMat);
    pil.position.set(px, (TANK.y - 0.04) * 0.5 + 0.02, (TANK.d + 0.16) * 0.5 + 0.006);
    tankGroup.add(pil);
  }
  // Warm recessed LED toe-kick underglow halo on the gallery parquet floor
  const underglowMat = new THREE.MeshBasicMaterial({
    color: 0xffc978, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false
  });
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(TANK.w + 0.55, TANK.d + 0.55), underglowMat);
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.006;
  markNoAO(underglow);
  tankGroup.add(underglow);

  // Museum Hinoki & Woven-Linen Viewing Bench in left-front gallery foreground
  const benchGroup = new THREE.Group();
  benchGroup.position.set(-1.32, 0, 2.08);
  benchGroup.rotation.y = 0.16;
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0xe8dfd0, roughness: 0.86 });
  const benchFrame = new THREE.Mesh(new RoundedBoxGeometry(1.42, 0.055, 0.48, 2, 0.012), standMat);
  benchFrame.position.y = 0.34;
  benchFrame.castShadow = benchFrame.receiveShadow = true;
  const benchCushion = new THREE.Mesh(new RoundedBoxGeometry(1.36, 0.075, 0.44, 3, 0.024), cushionMat);
  benchCushion.position.y = 0.40;
  benchCushion.castShadow = benchCushion.receiveShadow = true;
  benchGroup.add(benchFrame, benchCushion);
  for (const [bx, bz] of [[-0.58, -0.17], [0.58, -0.17], [-0.58, 0.17], [0.58, 0.17]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.018, 0.34, 10), champBrassMat);
    leg.position.set(bx, 0.17, bz);
    leg.castShadow = true;
    benchGroup.add(leg);
  }
  tankGroup.add(benchGroup);

  // Back-wall mural inside tank back glass (framed onto moonlit water depth & veiled so 3D fish silhouettes pop!)
  let muralLoaded = false;
  const uMuralVeilCol = { value: new THREE.Color(0x183c38) };
  const bgMuralMat = new THREE.MeshBasicMaterial({ color: 0x264844 });
  applyCustomMap(bgMuralMat, 'map', 'indoor_giant_tank_backwall_mural_slimshi.jpg', {
    repeat: [0.60, 0.52], center: [0.60, 0.78], srgb: true, clampEdge: true,
    onApply: (m) => { muralLoaded = true; m.color.setHex(aq.waterType === 'salt' ? 0x8cc2f2 : 0xd4eae6); }
  });
  bgMuralMat.onBeforeCompile = (sh) => {
    sh.uniforms.uVeilCol = uMuralVeilCol;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMuralUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMuralUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uVeilCol;\nvarying vec2 vMuralUv;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float sideV = smoothstep(0.02, 0.22, vMuralUv.x) * smoothstep(0.98, 0.78, vMuralUv.x);
        float topV = smoothstep(0.00, 0.14, vMuralUv.y) * smoothstep(1.00, 0.85, vMuralUv.y);
        float depthFade = 0.76 + 0.22 * smoothstep(0.10, 0.88, vMuralUv.y);
        float vignette = mix(0.62, 1.0, sideV * topV);
        float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        vec3 calmRgb = mix(vec3(lum), diffuseColor.rgb, 0.78) * 0.76;
        diffuseColor.rgb = mix(calmRgb, uVeilCol, 0.34) * depthFade * vignette;
        diffuseColor.rgb += vec3(0.03, 0.05, 0.06) * pow(vMuralUv.y, 2.0) * 0.16;`);
  };
  bgMuralMat.customProgramCacheKey = () => 'aq-bg-mural-r3';
  const bgMural = new THREE.Mesh(new THREE.PlaneGeometry(TANK.w - 0.02, TANK.h - 0.04), bgMuralMat);
  bgMural.position.set(0, TANK.y + TANK.h * 0.5, -TANK.d / 2 + 0.008);
  markNoAO(bgMural);
  tankGroup.add(bgMural);

  // Beveled low-iron ultra-clear glass + silicone corner seams
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xf5fffd, roughness: 0.016, metalness: 0, transparent: true, opacity: 0.038,
    clearcoat: 1, clearcoatRoughness: 0.02, side: THREE.DoubleSide, depthWrite: false
  });
  const panes = new THREE.Group();
  const cy = TANK.y + TANK.h / 2;
  const addPane = (w, h, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat);
    m.position.set(x, y, z); m.rotation.y = ry; m.renderOrder = 10; m.userData.noAO = true; panes.add(m);
  };
  addPane(TANK.w, TANK.h, 0, cy, TANK.d / 2);
  addPane(TANK.d, TANK.h, -TANK.w / 2, cy, 0, Math.PI / 2);
  addPane(TANK.d, TANK.h, TANK.w / 2, cy, 0, Math.PI / 2);
  markNoAO(panes);
  tankGroup.add(panes);

  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.30, metalness: 0.55 });
  for (const y of [TANK.y, TANK.y + TANK.h]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(TANK.w + 0.036, 0.026, TANK.d + 0.036), trimMat);
    t.position.y = y; tankGroup.add(t);
  }
  // Low-iron emerald-jade bevelled glass corner prisms
  const seamMat = new THREE.MeshBasicMaterial({ color: 0x76e4ca, transparent: true, opacity: 0.34, depthWrite: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const sm = new THREE.Mesh(new THREE.BoxGeometry(0.011, TANK.h, 0.011), seamMat);
    sm.position.set(sx * (TANK.w / 2 - 0.004), cy, sz * (TANK.d / 2 - 0.004));
    markNoAO(sm);
    tankGroup.add(sm);
  }

  const waterBox = new THREE.Mesh(
    new THREE.BoxGeometry(TANK.w - 0.012, TANK.h - 0.07, TANK.d - 0.012),
    new THREE.MeshPhysicalMaterial({ color: 0x6ec4bc, roughness: 0.05, transparent: true, opacity: 0.075, depthWrite: false, side: THREE.BackSide })
  );
  waterBox.position.y = TANK.y + (TANK.h - 0.07) / 2;
  waterBox.renderOrder = 9;
  markNoAO(waterBox);
  tankGroup.add(waterBox);

  const tankSurface = new THREE.Mesh(
    new THREE.PlaneGeometry(TANK.w - 0.012, TANK.d - 0.012, 32, 14),
    new THREE.MeshPhysicalMaterial({ color: 0xc2ece8, roughness: 0.035, transparent: true, opacity: 0.16, normalMap: tex('water_normal_slimshi.jpg', { srgb: false }), side: THREE.DoubleSide, depthWrite: false })
  );
  tankSurface.rotation.x = -Math.PI / 2;
  tankSurface.position.y = TANK.y + TANK.h - 0.07;
  markNoAO(tankSurface);
  tankGroup.add(tankSurface);

  // Wet-glass capillary meniscus film sitting exactly on the free-surface waterline
  const meniscusMat = new THREE.MeshBasicMaterial({
    color: 0xc8eef2, transparent: true, opacity: 0.30, depthWrite: false, side: THREE.DoubleSide
  });
  const tankMeniscusGeo = new THREE.BoxGeometry(1, 0.011, 0.016);
  tankMeniscusGeo.userData.shared = true;
  const tankMeniscus = new THREE.InstancedMesh(tankMeniscusGeo, meniscusMat, 4);
  tankMeniscus.frustumCulled = false;
  tankMeniscus.userData.noAO = true;
  tankMeniscus.renderOrder = 8.2;
  const meniscusYTank = TANK.y + TANK.h - 0.07;
  const meniscusStrips = [
    [0, meniscusYTank, TANK.d / 2 - 0.008, 0, TANK.w - 0.03],
    [0, meniscusYTank, -TANK.d / 2 + 0.008, 0, TANK.w - 0.03],
    [TANK.w / 2 - 0.008, meniscusYTank, 0, Math.PI / 2, TANK.d - 0.03],
    [-TANK.w / 2 + 0.008, meniscusYTank, 0, Math.PI / 2, TANK.d - 0.03]
  ];
  for (let mi = 0; mi < 4; mi++) {
    const [mx, my, mz, mry, mlen] = meniscusStrips[mi];
    _imDummy.position.set(mx, my, mz);
    _imDummy.rotation.set(0, mry, 0);
    _imDummy.scale.set(mlen, 1, 1);
    _imDummy.updateMatrix();
    tankMeniscus.setMatrixAt(mi, _imDummy.matrix);
  }
  tankMeniscus.instanceMatrix.needsUpdate = true;
  markNoAO(tankMeniscus);
  tankGroup.add(tankMeniscus);

  const sandGeo = new THREE.PlaneGeometry(TANK.w - 0.02, TANK.d - 0.02, 44, 18);
  const sp = sandGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    sp.setZ(i, Math.sin(sp.getX(i) * 2.8) * 0.022 + (sp.getY(i) + TANK.d / 2) * 0.10);
  }
  sandGeo.computeVertexNormals();
  const sand = new THREE.Mesh(sandGeo, sandMat);
  sand.rotation.x = -Math.PI / 2; sand.position.y = TANK.y + 0.04; sand.receiveShadow = true;
  tankGroup.add(sand);

  // Freshwater indoor aquascape decor (Grand Seiryu Dragon-Stone Canyon Arch + Twin Sunken Roots + Lush Flora)
  const freshTankDecor = new THREE.Group();
  tankGroup.add(freshTankDecor);
  let _freshTankBuilt = false;
  function ensureFreshTankDecor() {
    if (_freshTankBuilt) return;
    _freshTankBuilt = true;
    for (let i = 0; i < 14; i++) {
      const rk = buildRockMesh(80 + i, 2, dragonStoneMat, [0.11 + (i % 3) * 0.055, 0.09 + (i % 3) * 0.065, 0.09 + (i % 2) * 0.045]);
      rk.position.set(-1.76 + i * 0.27, TANK.y + 0.085, -0.46 + (i % 2) * 0.16);
      rk.rotation.y = i * 1.1;
      rk.castShadow = rk.receiveShadow = true;
      freshTankDecor.add(rk);
    }
    const archLeft = buildRockMesh(181, 2, dragonStoneMat, [0.24, 0.34, 0.18]);
    archLeft.position.set(-0.42, TANK.y + 0.24, -0.44); archLeft.rotation.set(0.08, 0.3, -0.28);
    const archRight = buildRockMesh(182, 2, dragonStoneMat, [0.25, 0.36, 0.18]);
    archRight.position.set(0.44, TANK.y + 0.25, -0.44); archRight.rotation.set(0.06, -0.35, 0.28);
    const archBridge = buildRockMesh(183, 2, dragonStoneMat, [0.46, 0.12, 0.16]);
    archBridge.position.set(0.01, TANK.y + 0.48, -0.45); archBridge.rotation.set(0.04, 0.08, 0.03);
    archLeft.castShadow = archRight.castShadow = archBridge.castShadow = true;
    freshTankDecor.add(archLeft, archRight, archBridge);

    const driftwood = buildDriftwoodGroup(attachCaustics);
    driftwood.position.set(-0.88, TANK.y + 0.04, -0.14);
    driftwood.scale.setScalar(1.26);
    const driftwoodB = buildDriftwoodGroup(attachCaustics);
    driftwoodB.position.set(0.96, TANK.y + 0.04, -0.18);
    driftwoodB.rotation.y = Math.PI * 0.86;
    driftwoodB.scale.setScalar(1.18);
    freshTankDecor.add(driftwood, driftwoodB);

    const plantMat = foliageMaterial(null, { sway: 0.38, translucency: 0.55, vertexColors: true, roughness: 0.45 });
    const tallPlant = bladeClump({ seed: 11, blades: 24, radius: 0.11, hMin: 0.36, hMax: 0.92, wBase: 0.015, lean: 0.28, segs: 6, green: [0.16, 0.48, 0.22], tip: [0.46, 0.76, 0.34], dryShare: 0 });
    freshTankDecor.add(scatterInstances(tallPlant, plantMat.mat, plantMat.depth, [
      { x: -1.84, y: TANK.y + 0.05, z: -0.46, s: 1.32 }, { x: -1.52, y: TANK.y + 0.05, z: -0.42, s: 1.08 },
      { x: -1.18, y: TANK.y + 0.05, z: -0.48, s: 1.22 }, { x: -0.74, y: TANK.y + 0.05, z: -0.50, s: 0.96 },
      { x: -0.16, y: TANK.y + 0.05, z: -0.52, s: 0.88 }, { x: 0.26, y: TANK.y + 0.05, z: -0.50, s: 0.94 },
      { x: 0.78, y: TANK.y + 0.05, z: -0.48, s: 1.18 }, { x: 1.22, y: TANK.y + 0.05, z: -0.44, s: 1.28 },
      { x: 1.58, y: TANK.y + 0.05, z: -0.42, s: 1.36 }, { x: 1.84, y: TANK.y + 0.05, z: -0.26, s: 1.02 }
    ]));
    const redPlant = bladeClump({ seed: 19, blades: 18, radius: 0.09, hMin: 0.22, hMax: 0.54, wBase: 0.014, lean: 0.24, segs: 5, green: [0.44, 0.16, 0.18], tip: [0.86, 0.34, 0.28], dryShare: 0 });
    freshTankDecor.add(scatterInstances(redPlant, plantMat.mat, plantMat.depth, [
      { x: -1.34, y: TANK.y + 0.05, z: -0.36, s: 1.05 }, { x: -0.52, y: TANK.y + 0.05, z: -0.38, s: 0.95 },
      { x: 0.58, y: TANK.y + 0.05, z: -0.38, s: 1.08 }, { x: 1.40, y: TANK.y + 0.05, z: -0.34, s: 1.0 }
    ]));
  }

  let _sharedKelpMats = null;
  function ensureSharedKelpMats() {
    if (_sharedKelpMats) return _sharedKelpMats;
    const kelpMat = foliageMaterial(null, { sway: 0.44, translucency: 0.50, vertexColors: true, roughness: 0.42 });
    const kelpFrondTex = customCutoutAlphaTex('foliage_kelp_seaweed_frond_cutout', {
      size: 256,
      low: 10,
      high: 44,
      chromaWeight: 0.58,
      clampEdge: true
    });
    kelpMat.mat.color.setHex(0xa9d6a5);
    kelpMat.mat.transparent = false;
    kelpMat.mat.alphaTest = 0;
    kelpMat.mat.depthWrite = true;
    if (kelpMat.depth) kelpMat.depth.alphaTest = 0;
    const kelpRibbonMat = new THREE.MeshStandardMaterial({
      color: 0xf0fce8,
      map: kelpFrondTex,
      side: THREE.DoubleSide,
      alphaTest: 0.25,
      transparent: false,
      depthWrite: true,
      roughness: 0.54,
      metalness: 0.0
    });
    _sharedKelpMats = { kelpMat, kelpRibbonMat };
    return _sharedKelpMats;
  }

  // Saltwater indoor marine reef decor (Terraced Indo-Pacific Coralline Reef Amphitheater + Staghorn/Plate Corals)
  const saltTankDecor = new THREE.Group();
  saltTankDecor.visible = false;
  tankGroup.add(saltTankDecor);
  let _saltTankBuilt = false;
  function ensureSaltTankDecor() {
    if (_saltTankBuilt) return;
    _saltTankBuilt = true;
    const { kelpMat, kelpRibbonMat } = ensureSharedKelpMats();
    
    // Actinic Blue Accent Lighting
    const actinicLight = new THREE.PointLight(0x0044ff, 4.5, 3.5);
    actinicLight.position.set(0, TANK.y + 1.2, -0.3);
    saltTankDecor.add(actinicLight);

    for (let i = 0; i < 13; i++) {
      const rk = buildRockMesh(160 + i, 2, i % 2 === 0 ? corallineRockMat : basaltRockMat, [0.15 + (i % 3) * 0.06, 0.11 + (i % 3) * 0.07, 0.12 + (i % 2) * 0.05]);
      rk.position.set(-1.72 + i * 0.285, TANK.y + 0.10, -0.42 + (i % 2) * 0.14);
      rk.rotation.y = i * 1.4;
      rk.castShadow = rk.receiveShadow = true;
      saltTankDecor.add(rk);
      
      // Add sea anemone and giant clam accents
      if (i % 3 === 0) {
        const ane = buildDecalPlane(anemoneMat, 0.25);
        ane.position.set(-1.72 + i * 0.285, TANK.y + 0.2, -0.42 + (i % 2) * 0.14);
        saltTankDecor.add(ane);
      }
      if (i % 5 === 2) {
        const clam = buildDecalPlane(clamMat, 0.15);
        clam.position.set(-1.72 + i * 0.285 + 0.08, TANK.y + 0.16, -0.42 + (i % 2) * 0.14 + 0.05);
        clam.rotation.z = Math.random() * Math.PI;
        saltTankDecor.add(clam);
      }
    }
    const tankCorals = [
      [-1.56, -0.38, 0xe86b7e, 0xffb3c1, 1.24],
      [-1.06, -0.42, 0x4cc4d6, 0xb6f6ff, 1.12],
      [-0.56, -0.40, 0xee8c46, 0xffd28a, 1.16],
      [-0.04, -0.44, 0x8e6ee2, 0xd4beff, 1.28],
      [0.50, -0.40, 0xe26488, 0xffc0d0, 1.15],
      [1.04, -0.42, 0xf2b444, 0xfff0a8, 1.18],
      [1.54, -0.36, 0x5cd6a8, 0xc8ffea, 1.20]
    ];
    tankCorals.forEach(([cx, cz, c1, c2, sc], idx) => {
      const cr = buildCoralCluster(20 + idx, c1, c2, sc, attachCaustics);
      cr.position.set(cx, TANK.y + 0.10, cz);
      saltTankDecor.add(cr);
      
      // Tiered table acropora effect: squash vertically and scale out
      if (idx % 2 === 1) {
        const tableCr = buildCoralCluster(30 + idx, c1, c2, sc * 1.5, attachCaustics);
        tableCr.scale.set(1.5, 0.3, 1.5);
        tableCr.position.set(cx, TANK.y + 0.25, cz);
        saltTankDecor.add(tableCr);
      }
    });

    [ -1.3, -0.3, 0.8, 1.3 ].forEach((x, i) => {
        const fan = buildFanPlane(0.5);
        fan.position.set(x, TANK.y + 0.05, -0.5);
        fan.rotation.y = Math.PI * 0.1 * (i % 2 === 0 ? 1 : -1);
        saltTankDecor.add(fan);
    });

    const kelpClump = bladeClump({ seed: 29, blades: 16, radius: 0.10, hMin: 0.28, hMax: 0.62, wBase: 0.022, lean: 0.32, segs: 6, green: [0.13, 0.38, 0.26], tip: [0.46, 0.58, 0.18], dryShare: 0 });
    saltTankDecor.add(scatterInstances(kelpClump, kelpMat.mat, kelpMat.depth, [
      { x: -1.82, y: TANK.y + 0.05, z: -0.46, s: 1.28 },
      { x: -0.82, y: TANK.y + 0.05, z: -0.48, s: 1.02 },
      { x: 0.84, y: TANK.y + 0.05, z: -0.46, s: 1.14 },
      { x: 1.82, y: TANK.y + 0.05, z: -0.40, s: 1.32 }
    ]));
  }

  // Animated Refractive Caustics Light Projection Overlay + Oceanarium Volumetric Light Curtain
  const causticOverlayGeo = new THREE.PlaneGeometry(TANK.w - 0.036, TANK.d - 0.036, 44, 18);
  const cop = causticOverlayGeo.attributes.position;
  for (let i = 0; i < cop.count; i++) {
    cop.setZ(i, Math.sin(cop.getX(i) * 2.8) * 0.022 + (cop.getY(i) + TANK.d / 2) * 0.10 + 0.008);
  }
  causticOverlayGeo.computeVertexNormals();
  causticOverlayGeo.userData.shared = true;

  const tankCausticMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: {
      uTime: uAqTime,
      uCaustic: uCausticMap,
      uCol: uCausticCol,
      uHalf: { value: new THREE.Vector2(TANK.w * 0.5 - 0.02, TANK.d * 0.5 - 0.02) }
    },
    vertexShader: /* glsl */`
      varying vec3 vWp;
      varying vec2 vLocalXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWp = wp.xyz;
        vLocalXZ = vec2(position.x, -position.y);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform sampler2D uCaustic;
      uniform vec3 uCol;
      uniform vec2 uHalf;
      varying vec3 vWp;
      varying vec2 vLocalXZ;

      float waveFilament(vec2 p, float t) {
        vec2 q = p * 4.6;
        float w1 = sin(q.x * 1.35 + sin(q.y * 1.45 + t * 1.15) + t * 0.92);
        float w2 = cos(q.y * 1.55 - sin(q.x * 1.25 - t * 0.88) + t * 1.08);
        return pow(clamp(1.0 - abs(w1 + w2) * 0.52, 0.0, 1.0), 3.2);
      }

      void main() {
        vec2 uvA = vWp.xz * 1.38 + vec2(uTime * 0.046, uTime * 0.032);
        vec2 uvB = vWp.xz * 1.12 - vec2(uTime * 0.036, -uTime * 0.026);
        float cA = texture2D(uCaustic, uvA).r;
        float cB = texture2D(uCaustic, uvB).r;
        float texNet = smoothstep(0.14, 0.88, min(cA, cB)) + 0.42 * pow(max(0.0, cA * cB), 1.5);
        float procNet = waveFilament(vWp.xz, uTime) * 0.55 + waveFilament(vWp.xz * 1.42 + 1.7, -uTime * 0.82) * 0.35;
        float net = clamp(texNet * 0.72 + procNet * 0.62, 0.0, 1.4);

        // Soft tank glass perimeter vignette + overhead spot spotlight falloff
        vec2 edge = smoothstep(uHalf, uHalf - vec2(0.16, 0.12), abs(vLocalXZ));
        float spot = 1.0 - smoothstep(0.15, 1.35, length(vLocalXZ * vec2(0.75, 1.15)));
        float alpha = net * edge.x * edge.y * (0.34 + 0.66 * spot) * 0.24;
        // Subtle chromatic dispersion warmth along bright caustic crests
        vec3 rgb = uCol * (0.86 + 0.20 * net) + vec3(0.08, 0.05, 0.01) * pow(clamp(net, 0.0, 1.0), 2.5);
        gl_FragColor = vec4(rgb * alpha, alpha);
      }
    `
  });
  const tankCausticOverlay = new THREE.Mesh(causticOverlayGeo, tankCausticMat);
  tankCausticOverlay.rotation.x = -Math.PI / 2;
  tankCausticOverlay.position.y = TANK.y + 0.052;
  tankCausticOverlay.renderOrder = 4;
  markNoAO(tankCausticOverlay);
  tankGroup.add(tankCausticOverlay);

  // Soft oceanarium overhead refractive light shafts through the indoor giant tank water column
  const shaftMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: uAqTime,
      uCaustic: uCausticMap,
      uCol: uCausticCol
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 vWp;
      varying vec3 vN;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWp = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform sampler2D uCaustic;
      uniform vec3 uCol;
      varying vec2 vUv;
      varying vec3 vWp;
      varying vec3 vN;
      void main() {
        vec3 V = normalize(cameraPosition - vWp);
        float face = pow(abs(dot(normalize(vN), V)), 0.65);
        float s1 = texture2D(uCaustic, vec2(vWp.x * 1.25 + uTime * 0.038, vUv.y * 0.35 - uTime * 0.05)).r;
        float s2 = texture2D(uCaustic, vec2(vWp.x * 1.85 - uTime * 0.029, vUv.y * 0.28 - uTime * 0.036)).r;
        float rays = smoothstep(0.22, 0.86, s1 * 0.6 + s2 * 0.55);
        float vFade = pow(vUv.y, 1.35) * smoothstep(1.0, 0.86, vUv.y);
        float hFade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float a = rays * vFade * hFade * face * 0.032;
        gl_FragColor = vec4(uCol * a, a);
      }
    `
  });
  const shaftGeo = new THREE.PlaneGeometry(TANK.w * 0.48, TANK.h - 0.14);
  shaftGeo.userData.shared = true;
  const shaftConeGeo = new THREE.ConeGeometry(0.46, TANK.h - 0.12, 18, 1, true);
  shaftConeGeo.userData.shared = true;
  for (const [xOff, zOff, tiltX, tiltY] of [
    [-1.25, -TANK.d * 0.36, 0.14, 0.12],
    [0.0, -TANK.d * 0.40, 0.08, -0.02],
    [1.28, -TANK.d * 0.36, 0.10, -0.12]
  ]) {
    const shMesh = new THREE.Mesh(shaftGeo, shaftMat);
    shMesh.position.set(xOff, TANK.y + TANK.h * 0.51, zOff);
    shMesh.rotation.set(tiltX, tiltY, 0);
    shMesh.renderOrder = 5;
    markNoAO(shMesh);
    tankGroup.add(shMesh);
  }
  // Volumetric Kessil underwater Tyndall sunbeam cones beneath the 5 pendant spotlights
  for (const [kx, tiltZ] of [[-1.36, 0.08], [-0.68, 0.04], [0, 0], [0.68, -0.04], [1.36, -0.08]]) {
    const cone = new THREE.Mesh(shaftConeGeo, shaftMat);
    cone.position.set(kx, TANK.y + TANK.h * 0.52, -0.06);
    cone.rotation.z = tiltZ;
    cone.renderOrder = 5;
    markNoAO(cone);
    tankGroup.add(cone);
  }

  // Dual sintered ceramic airstone diffusers + pearlescent micro-bubble curtain (220 multi-scale bubbles)
  const diffuserMat = new THREE.MeshStandardMaterial({ color: 0x3a464e, roughness: 0.92, metalness: 0.06 });
  const tubeAirMat = new THREE.MeshPhysicalMaterial({ color: 0xbfd8dc, roughness: 0.2, transparent: true, opacity: 0.42 });
  const airstoneGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.24, 12);
  airstoneGeo.rotateZ(Math.PI / 2);
  airstoneGeo.userData.shared = true;
  const airTubeGeo = new THREE.CylinderGeometry(0.0035, 0.0035, TANK.h - 0.09, 6);
  airTubeGeo.userData.shared = true;
  for (const sx of [-1, 1]) {
    const stone = new THREE.Mesh(airstoneGeo, diffuserMat);
    stone.position.set(sx * (TANK.w * 0.41), TANK.y + 0.066, -TANK.d * 0.36);
    stone.castShadow = stone.receiveShadow = true;
    const airTube = new THREE.Mesh(airTubeGeo, tubeAirMat);
    airTube.position.set(sx * (TANK.w * 0.45), TANK.y + (TANK.h - 0.05) * 0.5, -TANK.d * 0.38);
    tankGroup.add(stone, airTube);
  }

  const BN = 220;
  const bpos = new Float32Array(BN * 3);
  const bmeta = new Float32Array(BN * 2);
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute('position', new THREE.BufferAttribute(bpos, 3).setUsage(THREE.DynamicDrawUsage));
  bGeo.setAttribute('aMeta', new THREE.BufferAttribute(bmeta, 2).setUsage(THREE.DynamicDrawUsage));
  const bubbleMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uPixScale: uPixScale,
      uTint: { value: new THREE.Color(0xeafcff) }
    },
    vertexShader: /* glsl */`
      attribute vec2 aMeta;
      uniform float uPixScale;
      varying float vAlpha;
      void main() {
        vAlpha = aMeta.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aMeta.x * uPixScale / max(0.35, -mv.z), 1.6, 15.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uTint;
      varying float vAlpha;
      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(uv, uv);
        if (r2 > 1.0) discard;
        float r = sqrt(r2);
        float rim = smoothstep(0.22, 0.96, r);
        vec2 glintD = uv - vec2(-0.32, -0.34);
        float spec = exp(-dot(glintD, glintD) * 14.0);
        float bodyA = (0.12 + 0.46 * rim + 0.55 * spec) * (1.0 - smoothstep(0.84, 1.0, r)) * vAlpha;
        vec3 col = mix(uTint, vec3(1.0), 0.24 * rim + 0.64 * spec);
        gl_FragColor = vec4(col, bodyA);
      }
    `
  });
  const bubbles = new THREE.Points(bGeo, bubbleMat);
  bubbles.frustumCulled = false;
  bubbles.renderOrder = 7;
  tankGroup.add(bubbles);

  const B = Array.from({ length: BN }, (_, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const barOff = ((i % 11) / 10 - 0.5) * 0.22;
    const x0 = side * (TANK.w * 0.41) + barOff;
    const z0 = -TANK.d * 0.36 + ((i % 3) - 1) * 0.010;
    const sz = 0.0065 + (i % 5) * 0.0021;
    const ang = (i * 2.39996) % (Math.PI * 2);
    // Davies-Taylor / inertial bubble rise: terminal speed v_y ∝ √r
    const vTerm = 0.20 * Math.sqrt(sz / 0.0065);
    return {
      y: TANK.y + 0.07 + Math.random() * (TANK.h - 0.145),
      x0, z0,
      x: x0 + rand(-0.012, 0.012),
      z: z0 + rand(-0.012, 0.012),
      v: vTerm,
      sz,
      stFreq: 0.20 * vTerm / Math.max(0.004, 2 * sz),
      helixR: 0.0065 + sz * 0.85,
      pop: 0,
      freq: 4.4 + (i % 7) * 0.65,
      phase: Math.random() * 6.283,
      sx: Math.cos(ang) * (0.09 + Math.random() * 0.09),
      szd: Math.sin(ang) * (0.07 + Math.random() * 0.07) + 0.035
    };
  });

  // Estate Master walnut-inlaid brushed brass honor plaque on indoor cabinet stand
  const plaqueC = document.createElement('canvas'); plaqueC.width = 768; plaqueC.height = 192;
  const plaqueT = new THREE.CanvasTexture(plaqueC); plaqueT.colorSpace = THREE.SRGBColorSpace; plaqueT.anisotropy = 4;
  const brassMat = new THREE.MeshStandardMaterial({ color: 0x9c7a3c, roughness: 0.30, metalness: 0.92 });
  applyCustomMap(brassMat, 'map', 'brass_vintage_engraved_slimshi.jpg', { repeat: [1, 1], srgb: true });
  const plaqueFaceMat = new THREE.MeshStandardMaterial({ map: plaqueT, roughness: 0.28, metalness: 0.84 });
  const plaque = new THREE.Group();
  const plaqueBack = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.188, 0.014, 2, 0.004), standMat);
  const plaquePlate = new THREE.Mesh(new THREE.BoxGeometry(0.71, 0.162, 0.012), [
    brassMat, brassMat, brassMat, brassMat, plaqueFaceMat, brassMat
  ]);
  plaquePlate.position.z = 0.008;
  plaque.add(plaqueBack, plaquePlate);
  plaque.position.set(0, TANK.y * 0.56, (TANK.d + 0.16) * 0.5 + 0.022);
  plaque.visible = false;
  tankGroup.add(plaque);

  /* ======================================================================
     SCENE B: BACKYARD COURTYARD FISHPOND ('pond' — Freshwater vs Saltwater)
     ====================================================================== */
  const pondGroup = new THREE.Group();
  pondGroup.visible = false;
  root.add(pondGroup);

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x7c8286, roughness: 0.82 });
  applyCustomMap(stoneMat, 'map', 'courtyard_bluestone_slab_slimshi.jpg', { repeat: [5, 5], srgb: true });

  const saltPatioMat = new THREE.MeshStandardMaterial({
    color: 0x2d3540,
    roughness: 0.86,
    metalness: 0.06,
    map: tex('concrete_albedo_slimshi.jpg', { repeat: 4 }),
    normalMap: tex('bark_normal_slimshi.jpg', { srgb: false, repeat: 4 })
  });

  const pondBedGeo = new THREE.CircleGeometry(POND.rx + 0.45, 48);
  pondBedGeo.rotateX(-Math.PI / 2);
  pondBedGeo.scale(1, 1, POND.rz / POND.rx);
  const pondBed = new THREE.Mesh(pondBedGeo, sandMat);
  pondBed.position.y = POND.yTop - POND.depth;
  pondBed.receiveShadow = true;
  pondGroup.add(pondBed);
  const pondWallLinerMat = new THREE.MeshStandardMaterial({
    color: 0x233d34,
    roughness: 0.52,
    metalness: 0.02,
    side: THREE.DoubleSide
  });
  applyCustomMap(pondWallLinerMat, 'map', 'wet_moss_rock_slimshi.jpg', { repeat: [2.4, 1.4], srgb: true });
  const pondWallLinerGeo = new THREE.CylinderGeometry(POND.rx + 0.14, POND.rx + 0.18, POND.depth + 0.22, 56, 1, true);
  pondWallLinerGeo.scale(1, 1, (POND.rz + 0.16) / (POND.rx + 0.16));
  const pondWallLiner = new THREE.Mesh(pondWallLinerGeo, pondWallLinerMat);
  pondWallLiner.position.y = POND.yTop - POND.depth * 0.5 + 0.04;
  pondWallLiner.receiveShadow = true;
  pondGroup.add(pondWallLiner);
  const pondDepthLayers = [];
  for (const [idx, radius, zScale, drop, opacity, color] of [
    [0, POND.rx + 0.02, (POND.rz + 0.02) / (POND.rx + 0.02), 0.30, 0.14, 0x2a5b4e],
    [1, POND.rx + 0.00, POND.rz / POND.rx, 0.64, 0.23, 0x21453c],
    [2, POND.rx - 0.10, (POND.rz - 0.06) / (POND.rx - 0.10), 1.02, 0.34, 0x16332c],
    [3, POND.rx - 0.22, (POND.rz - 0.14) / (POND.rx - 0.22), 1.46, 0.50, 0x0d1d1b],
    [4, POND.rx - 0.34, (POND.rz - 0.24) / (POND.rx - 0.34), 1.88, 0.68, 0x071312]
  ]) {
    const geo = new THREE.CircleGeometry(radius, 48);
    geo.rotateX(-Math.PI / 2);
    geo.scale(1, 1, zScale);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    const layer = new THREE.Mesh(geo, mat);
    layer.position.y = POND.yTop - drop;
    layer.renderOrder = 7.2 + idx * 0.02;
    pondGroup.add(layer);
    pondDepthLayers.push(layer);
  }

  // Courtyard perimeter stone / basalt ring with grand elliptical pond basin opening
  const rimShape = new THREE.Shape();
  rimShape.moveTo(-8.5, -7); rimShape.lineTo(8.5, -7); rimShape.lineTo(8.5, 7); rimShape.lineTo(-8.5, 7); rimShape.closePath();
  const holePath = new THREE.Path();
  holePath.absellipse(0, 0, POND.rx, POND.rz, 0, Math.PI * 2, false, 0);
  rimShape.holes.push(holePath);
  const patioGeo = new THREE.ExtrudeGeometry(rimShape, { depth: POND.depth + 0.08, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 56 });
  patioGeo.rotateX(Math.PI / 2);
  const patio = new THREE.Mesh(patioGeo, stoneMat);
  patio.position.y = POND.yTop + 0.06;
  patio.receiveShadow = patio.castShadow = true;
  pondGroup.add(patio);

  // Moon-Gate & Courtyard Distant Night Vista Cyclorama ('private_pond_moon_gate_scene_slimshi.jpg')
  const uPondVistaReady = { value: 0 };
  const uPondVistaTint = { value: new THREE.Color(0xf5eee2) };
  const pondVistaGeo = new THREE.CylinderGeometry(7.65, 7.65, 4.35, 64, 1, true, Math.PI * 0.54, Math.PI * 0.92);
  const pvUv = pondVistaGeo.attributes.uv;
  for (let i = 0; i < pvUv.count; i++) {
    pvUv.setX(i, 1 - pvUv.getX(i));
  }
  pvUv.needsUpdate = true;
  pondVistaGeo.scale(1, 1, 0.68);
  pondVistaGeo.userData.shared = true;
  const pondVistaMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false
  });
  applyCustomMap(pondVistaMat, 'map', 'private_pond_moon_gate_scene_slimshi.jpg', {
    repeat: [1, 1], srgb: true, clampEdge: true,
    onApply: () => { uPondVistaReady.value = 1; }
  });
  pondVistaMat.onBeforeCompile = (sh) => {
    sh.uniforms.uVistaReady = uPondVistaReady;
    sh.uniforms.uVistaTint = uPondVistaTint;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vVistaUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvVistaUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uVistaReady;\nuniform vec3 uVistaTint;\nvarying vec2 vVistaUv;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float hEdge = smoothstep(0.0, 0.14, vVistaUv.x) * smoothstep(1.0, 0.86, vVistaUv.x);
        float bEdge = smoothstep(0.0, 0.14, vVistaUv.y);
        float tEdge = smoothstep(1.0, 0.84, vVistaUv.y);
        diffuseColor.rgb *= uVistaTint;
        diffuseColor.a *= uVistaReady * hEdge * bEdge * tEdge;`);
  };
  pondVistaMat.customProgramCacheKey = () => 'aq-pond-moongate-vista-r1';
  const pondVista = new THREE.Mesh(pondVistaGeo, pondVistaMat);
  pondVista.position.set(0, POND.yTop + 1.80, 0);
  pondVista.renderOrder = 1;
  markNoAO(pondVista);
  pondGroup.add(pondVista);

  // Stately Waterside Upturned-Eave Cedar Pavilion ("临水水榭美人靠") + Hinoki Banquet Table for cooked dishes!
  const deckMat = woodMat(1.2, 0x8c7358);
  applyCustomMap(deckMat, 'map', 'weathered_dock_wood_slimshi.jpg', { repeat: [2, 2], srgb: true });
  const deck = new THREE.Mesh(new RoundedBoxGeometry(2.18, 0.10, 1.62, 2, 0.018), deckMat);
  deck.position.set(2.38, POND.yTop + 0.095, 1.48);
  deck.rotation.y = -0.34;
  deck.castShadow = deck.receiveShadow = true;
  pondGroup.add(deck);

  // Suzhou Crimson-Cedar Pavilion Columns, Beauty's-Lean Railing, Upturned Grey-Tile Roof & Silk Palace Lanterns
  const pavilionGroup = new THREE.Group();
  pavilionGroup.position.set(2.44, POND.yTop + 0.145, 1.54);
  pavilionGroup.rotation.y = -0.34;
  const cedarPillarMat = woodMat(0.9, 0x6e3226);
  const tileRoofMat = new THREE.MeshStandardMaterial({ color: 0x2e353b, roughness: 0.72, metalness: 0.12 });
  const silkLanternMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.78, 0.44) });
  const pillarGeo = new THREE.CylinderGeometry(0.052, 0.058, 1.92, 12);
  pillarGeo.userData.shared = true;
  for (const [px, pz] of [[-0.92, -0.66], [0.92, -0.66], [-0.92, 0.66], [0.92, 0.66]]) {
    const col = new THREE.Mesh(pillarGeo, cedarPillarMat);
    col.position.set(px, 0.96, pz);
    col.castShadow = col.receiveShadow = true;
    pavilionGroup.add(col);
  }
  // Carved frieze beam + curved "美人靠" waterside backrest railing along back & outer side
  const friezeBeam = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.11, 1.44), cedarPillarMat);
  friezeBeam.position.y = 1.88;
  const backRail = new THREE.Mesh(new RoundedBoxGeometry(1.88, 0.36, 0.06, 2, 0.01), cedarPillarMat);
  backRail.position.set(0, 0.24, 0.66);
  const sideRail = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.36, 1.36, 2, 0.01), cedarPillarMat);
  sideRail.position.set(0.92, 0.24, 0);
  pavilionGroup.add(friezeBeam, backRail, sideRail);
  // Concave Suzhou grey-tile flying-eave canopy + gilt ridge finial + twin glowing silk palace lanterns
  const roofLower = new THREE.Mesh(new THREE.ConeGeometry(1.58, 0.48, 4), tileRoofMat);
  roofLower.rotation.y = Math.PI * 0.25;
  roofLower.scale.set(1.18, 1, 0.92);
  roofLower.position.y = 2.16;
  roofLower.castShadow = true;
  const roofFinial = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), champBrassMat);
  roofFinial.position.y = 2.43;
  pavilionGroup.add(roofLower, roofFinial);
  for (const lx of [-0.62, 0.62]) {
    const lanternSilk = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10), silkLanternMat);
    lanternSilk.scale.set(1, 1.25, 1);
    lanternSilk.position.set(lx, 1.66, -0.58);
    markNoAO(lanternSilk);
    pavilionGroup.add(lanternSilk);
  }
  // Carved crimson-cedar & champagne-brass Estate Master Honor Plaque ("临水水榭院主荣誉铜匾")
  const pondPlaqueGroup = new THREE.Group();
  const pondCedarGeo = new RoundedBoxGeometry(0.98, 0.244, 0.020, 2, 0.005);
  pondCedarGeo.userData.shared = true;
  const pondBrassGeo = new THREE.BoxGeometry(0.91, 0.208, 0.014);
  pondBrassGeo.userData.shared = true;
  const pondPlaqueMaterials = [brassMat, brassMat, brassMat, brassMat, plaqueFaceMat, brassMat];
  for (const [pz, pry] of [[0.736, 0], [-0.736, Math.PI]]) {
    const sub = new THREE.Group();
    sub.position.set(0, 1.88, pz);
    sub.rotation.y = pry;
    const cedarBoard = new THREE.Mesh(pondCedarGeo, cedarPillarMat);
    const brassBoard = new THREE.Mesh(pondBrassGeo, pondPlaqueMaterials);
    brassBoard.position.z = 0.011;
    sub.add(cedarBoard, brassBoard);
    pondPlaqueGroup.add(sub);
  }
  pondPlaqueGroup.visible = false;
  pavilionGroup.add(pondPlaqueGroup);
  pondGroup.add(pavilionGroup);

  const banquetGroup = new THREE.Group();
  banquetGroup.position.set(2.38, POND.yTop + 0.145, 1.48);
  banquetGroup.rotation.y = -0.34;
  pondGroup.add(banquetGroup);

  const tableMat = woodMat(0.8, 0xc89e68);
  applyCustomMap(tableMat, 'map', 'kitchen_wood_counter_slimshi.jpg', { repeat: [1, 1], srgb: true });
  const tableTop = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.04, 0.62, 2, 0.008), tableMat);
  tableTop.position.y = 0.34;
  tableTop.castShadow = tableTop.receiveShadow = true;
  banquetGroup.add(tableTop);
  for (const [lx, lz] of [[-0.38, -0.24], [0.38, -0.24], [-0.38, 0.24], [0.38, 0.24]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.34, 0.045), tableMat);
    leg.position.set(lx, 0.17, lz);
    leg.castShadow = true;
    banquetGroup.add(leg);
  }
  const dishSlotsGroup = new THREE.Group();
  dishSlotsGroup.position.y = 0.362;
  banquetGroup.add(dishSlotsGroup);

  const qinghuaPlateMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.15, clearcoat: 1.0, clearcoatRoughness: 0.05 });
  applyCustomMap(qinghuaPlateMat, 'map', 'plate_qinghua_slimshi.jpg', { repeat: [1, 1], srgb: true, clampEdge: true });
  const plateDiscGeo = planarDiscGeo(0.135, 36);

  // Pond water surface
  const pondWaterGeo = new THREE.CircleGeometry(POND.rx + 0.08, 48);
  pondWaterGeo.rotateX(-Math.PI / 2);
  pondWaterGeo.scale(1, 1, (POND.rz + 0.06) / (POND.rx + 0.08));
  const pondSurface = new THREE.Mesh(
    pondWaterGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0x2f6659, roughness: 0.10, transmission: 0, transparent: true, opacity: 0.84,
      clearcoat: 1, clearcoatRoughness: 0.08, metalness: 0.02,
      normalMap: tex('water_normal_slimshi.jpg', { srgb: false, repeat: 3 }), depthWrite: false
    })
  );
  pondSurface.position.y = POND.yTop - 0.02;
  pondSurface.renderOrder = 8;
  pondGroup.add(pondSurface);

  // Wet-stone capillary meniscus ring hugging the courtyard waterline
  const pondMeniscusGeo = new THREE.RingGeometry(0.965, 1.0, 72);
  pondMeniscusGeo.rotateX(-Math.PI / 2);
  pondMeniscusGeo.userData.shared = true;
  const pondMeniscus = new THREE.Mesh(pondMeniscusGeo, meniscusMat);
  pondMeniscus.scale.set(POND.rx + 0.02, 1, POND.rz + 0.02);
  pondMeniscus.position.y = POND.yTop - 0.017;
  pondMeniscus.renderOrder = 8.3;
  pondMeniscus.userData.noAO = true;
  markNoAO(pondMeniscus);
  pondGroup.add(pondMeniscus);

  // Pre-allocated 3-tier Taihu waterfall splash bubble plume (shares airstone bubbleMat — 0 extra PSO)
  const PBN = 96;
  const pbpos = new Float32Array(PBN * 3);
  const pbmeta = new Float32Array(PBN * 2);
  const pbGeo = new THREE.BufferGeometry();
  pbGeo.setAttribute('position', new THREE.BufferAttribute(pbpos, 3).setUsage(THREE.DynamicDrawUsage));
  pbGeo.setAttribute('aMeta', new THREE.BufferAttribute(pbmeta, 2).setUsage(THREE.DynamicDrawUsage));
  const pondBubbles = new THREE.Points(pbGeo, bubbleMat);
  pondBubbles.frustumCulled = false;
  pondBubbles.renderOrder = 7;
  pondGroup.add(pondBubbles);
  const WF_ROT = 0.48, WF_C = Math.cos(WF_ROT), WF_S = Math.sin(WF_ROT);
  const WF_OX = -1.95, WF_OY = POND.yTop + 0.06, WF_OZ = -1.68;
  const wfSrcLocal = [
    [0.04, -0.14, 0.46],
    [0.02, -0.06, 0.30],
    [-0.10, -0.10, 0.38]
  ];
  const wfSrc = wfSrcLocal.map(([lx, ly, lz]) => ({
    x: WF_OX + lx * WF_C - lz * WF_S,
    y: Math.min(WF_OY + ly, POND.yTop - 0.06),
    z: WF_OZ + lx * WF_S + lz * WF_C
  }));
  const PB = Array.from({ length: PBN }, (_, i) => {
    const src = wfSrc[i % 3];
    const sz = 0.0072 + (i % 6) * 0.0020;
    const vTerm = 0.18 * Math.sqrt(sz / 0.0072);
    return {
      x0: src.x + rand(-0.055, 0.055),
      y: Math.min(src.y + Math.random() * 0.14, POND.yTop - 0.05),
      z0: src.z + rand(-0.055, 0.055),
      x: 0, z: 0,
      v: vTerm,
      sz,
      stFreq: 0.20 * vTerm / Math.max(0.004, 2 * sz),
      helixR: 0.010 + sz * 1.05,
      pop: 0,
      phase: Math.random() * 6.283,
      src
    };
  });
  for (let i = 0; i < PBN; i++) {
    const b = PB[i];
    b.x = b.x0; b.z = b.z0;
    pbpos[i * 3] = b.x; pbpos[i * 3 + 1] = b.y; pbpos[i * 3 + 2] = b.z;
    pbmeta[i * 2] = b.sz; pbmeta[i * 2 + 1] = 0.82;
  }

  // ---- B1: Freshwater Palatial Suzhou Koi Courtyard ('fresh') ----
  const freshPondDecor = new THREE.Group();
  pondGroup.add(freshPondDecor);
  let _freshPondBuilt = false;
  function ensureFreshPondDecor() {
    if (_freshPondBuilt) return;
    _freshPondBuilt = true;
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.46, metalness: 0.04 });
    const balPostGeo = new THREE.CylinderGeometry(0.042, 0.048, 0.46, 10);
    balPostGeo.userData.shared = true;
    const balCapGeo = new THREE.SphereGeometry(0.056, 10, 8);
    balCapGeo.userData.shared = true;
    const balArcAngles = [];
    for (let k = 0; k <= 10; k++) balArcAngles.push(-0.92 + (k / 10) * 1.12);
    for (let i = 0; i < balArcAngles.length; i++) {
      const a = balArcAngles[i];
      const bx = Math.cos(a) * (POND.rx + 0.44);
      const bz = Math.sin(a) * (POND.rz + 0.44);
      const post = new THREE.Mesh(balPostGeo, marbleMat);
      post.position.set(bx, POND.yTop + 0.29, bz);
      post.castShadow = post.receiveShadow = true;
      const cap = new THREE.Mesh(balCapGeo, marbleMat);
      cap.position.set(bx, POND.yTop + 0.54, bz);
      freshPondDecor.add(post, cap);
      if (i + 1 < balArcAngles.length) {
        const a2 = balArcAngles[i + 1];
        const bx2 = Math.cos(a2) * (POND.rx + 0.44);
        const bz2 = Math.sin(a2) * (POND.rz + 0.44);
        const segLen = Math.hypot(bx2 - bx, bz2 - bz);
        const railBar = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.045, 0.052), marbleMat);
        railBar.position.set((bx + bx2) * 0.5, POND.yTop + 0.44, (bz + bz2) * 0.5);
        railBar.rotation.y = -Math.atan2(bz2 - bz, bx2 - bx);
        const latticePanel = new THREE.Mesh(new THREE.BoxGeometry(segLen - 0.06, 0.22, 0.028), marbleMat);
        latticePanel.position.set((bx + bx2) * 0.5, POND.yTop + 0.25, (bz + bz2) * 0.5);
        latticePanel.rotation.y = railBar.rotation.y;
        railBar.castShadow = latticePanel.castShadow = true;
        freshPondDecor.add(railBar, latticePanel);
      }
    }

    const rockeryGroup = new THREE.Group();
    rockeryGroup.position.set(-1.95, POND.yTop + 0.06, -1.68);
    rockeryGroup.rotation.y = 0.48;
    const taihuSpecs = [
      [0, 0.28, -0.22, 0.56, 0.62, 0.42, 301],
      [-0.48, 0.22, -0.06, 0.42, 0.48, 0.36, 302],
      [0.46, 0.24, -0.10, 0.44, 0.52, 0.38, 303],
      [-0.18, 0.68, -0.32, 0.40, 0.66, 0.34, 304],
      [0.24, 0.62, -0.28, 0.36, 0.58, 0.32, 305],
      [0.02, 1.04, -0.38, 0.32, 0.54, 0.28, 306]
    ];
    for (const [rx, ry, rz, sx, sy, sz, seed] of taihuSpecs) {
      const rk = buildRockMesh(seed, 2, mossRockMat, [sx, sy, sz]);
      rk.position.set(rx, ry, rz);
      rk.castShadow = rk.receiveShadow = true;
      rockeryGroup.add(rk);
    }
    const cascadeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: uAqTime,
        uCaustic: uCausticMap
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform sampler2D uCaustic;
        varying vec2 vUv;
        void main() {
          float flow1 = texture2D(uCaustic, vec2(vUv.x * 1.8, vUv.y * 1.4 + uTime * 0.92)).r;
          float flow2 = texture2D(uCaustic, vec2(vUv.x * 3.1 + 0.3, vUv.y * 2.2 + uTime * 1.35)).r;
          float foam = smoothstep(0.26, 0.85, flow1 * 0.55 + flow2 * 0.60);
          float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
          float splash = smoothstep(0.32, 0.0, vUv.y) * 0.42;
          vec3 waterCol = mix(vec3(0.46, 0.80, 0.78), vec3(0.96, 0.99, 1.0), foam * 0.72 + splash);
          float alpha = (0.34 + 0.52 * foam + splash) * edge;
          gl_FragColor = vec4(waterCol, clamp(alpha, 0.0, 0.88));
        }
      `
    });
    for (const [wy, wz, ww, wh, tiltX] of [
      [0.80, -0.16, 0.32, 0.46, -0.34],
      [0.42, 0.08, 0.42, 0.48, -0.44],
      [0.10, 0.30, 0.52, 0.34, -0.58]
    ]) {
      const fall = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), cascadeMat);
      fall.position.set(0.02, wy, wz);
      fall.rotation.x = tiltX;
      fall.renderOrder = 9;
      markNoAO(fall);
      rockeryGroup.add(fall);
    }
    const plungeFoam = new THREE.Mesh(new THREE.CircleGeometry(0.48, 28), cascadeMat);
    plungeFoam.rotation.x = -Math.PI / 2;
    plungeFoam.position.set(0.04, -0.068, 0.46);
    plungeFoam.renderOrder = 9;
    markNoAO(plungeFoam);
    rockeryGroup.add(plungeFoam);
    freshPondDecor.add(rockeryGroup);
    queueAqInit(ensureFreshPondOrnaments);
  }

  let _freshPondOrnBuilt = false;
  function ensureFreshPondOrnaments() {
    if (_freshPondOrnBuilt) return;
    _freshPondOrnBuilt = true;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      if (a > 0.22 && a < 1.12) continue;
      if (a > -0.95 && a < 0.20) continue;
      const s = 0.17 + (i % 3) * 0.07;
      const rk = buildRockMesh(120 + i, 2, mossRockMat, [s * 1.25, s * 0.86, s]);
      rk.position.set(Math.cos(a) * (POND.rx + 0.18), POND.yTop + 0.05, Math.sin(a) * (POND.rz + 0.18));
      rk.rotation.y = a + i;
      rk.castShadow = rk.receiveShadow = true;
      freshPondDecor.add(rk);
    }
    const padMat = new THREE.MeshStandardMaterial({ color: 0x346e38, roughness: 0.62, side: THREE.DoubleSide });
    const lotusSpots = [
      [-2.18, -0.92, 0.25, 0.4, true], [-1.86, -1.18, 0.19, 2.1, false],
      [-2.42, -0.54, 0.21, 1.5, true], [-1.62, -1.36, 0.17, 0.8, false],
      [1.82, -1.06, 0.24, -1.2, true], [2.14, -0.78, 0.18, 2.6, false],
      [1.50, -1.28, 0.20, -0.4, true], [-1.95, 0.96, 0.22, 1.9, true],
      [-1.58, 1.18, 0.17, 0.3, false]
    ];
    for (const [lx, lz, lr, rot, hasFlower] of lotusSpots) {
      const pad = new THREE.Mesh(new THREE.CircleGeometry(lr, 24, 0.12, Math.PI * 1.92), padMat);
      pad.rotation.set(-Math.PI / 2, 0, rot);
      pad.position.set(lx, POND.yTop - 0.012, lz);
      freshPondDecor.add(pad);
      if (hasFlower) {
        const fl = buildLotusBlossom(lx < 0 ? 0xf7b8cc : 0xfff0f5);
        fl.position.set(lx + 0.02, POND.yTop - 0.01, lz + 0.02);
        freshPondDecor.add(fl);
      }
    }

    const lanGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd282 });
    const lanWaterHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffc668, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false
    });
    for (const [lx, lz, sc] of [[-2.78, -1.42, 1.08], [0.42, -2.36, 0.96], [-2.52, 1.38, 0.94]]) {
      const lanternGroup = new THREE.Group();
      lanternGroup.position.set(lx, POND.yTop + 0.06, lz);
      lanternGroup.scale.setScalar(sc);
      const lanPost = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.10, 0.54, 8), stoneMat);
      lanPost.position.y = 0.27;
      const lanBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.20, 0.22), lanGlowMat);
      lanBox.position.y = 0.62;
      const lanRoof = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.17, 6), stoneMat);
      lanRoof.position.y = 0.80;
      lanternGroup.add(lanPost, lanBox, lanRoof);
      freshPondDecor.add(lanternGroup);
      const halo = new THREE.Mesh(new THREE.CircleGeometry(0.42 * sc, 20), lanWaterHaloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(lx * 0.80, POND.yTop - 0.014, lz * 0.80);
      halo.renderOrder = 8.5;
      markNoAO(halo);
      freshPondDecor.add(halo);
    }

    const bambooMat = new THREE.MeshStandardMaterial({ color: 0x486e3a, roughness: 0.56 });
    for (let i = -12; i <= 12; i++) {
      const culm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.030, 3.1 + (Math.abs(i) % 3) * 0.45, 8), bambooMat);
      culm.position.set(i * 0.38, POND.yTop + 1.50, -2.85 - (Math.abs(i) % 2) * 0.18);
      culm.rotation.z = Math.sin(i * 1.7) * 0.05;
      freshPondDecor.add(culm);
    }
  }

  // ---- B2: Saltwater Basalt Reef Tidal Pool Decor ('salt') ----
  const saltPondDecor = new THREE.Group();
  saltPondDecor.visible = false;
  pondGroup.add(saltPondDecor);
  let _saltPondBuilt = false;

  // Lightweight procedural reef decals avoid pack-time hard dependencies on optional cutout atlases.
  const clamMat = new THREE.MeshBasicMaterial({ color: 0x7fdcff, transparent: true, opacity: 0.84, alphaTest: 0.02, side: THREE.DoubleSide });
  const fanMat = new THREE.MeshBasicMaterial({ color: 0xc974ff, transparent: true, opacity: 0.72, alphaTest: 0.02, side: THREE.DoubleSide });
  const anemoneMat = new THREE.MeshBasicMaterial({ color: 0xff92bf, transparent: true, opacity: 0.82, alphaTest: 0.02, side: THREE.DoubleSide });
  anemoneMat.onBeforeCompile = (sh) => {
    sh.uniforms.uAqTime = { value: 0 };
    sh.vertexShader = `uniform float uAqTime;\n` + sh.vertexShader;
    sh.vertexShader = sh.vertexShader.replace(
      '#include <begin_vertex>',
      `vec3 transformed = vec3(position);
       float sway = sin(uAqTime * 1.5 + transformed.x * 5.0) * uv.y * 0.15;
       transformed.x += sway;`
    );
    aq._animMats.push(sh);
  };
  fanMat.onBeforeCompile = (sh) => {
    sh.uniforms.uAqTime = { value: 0 };
    sh.vertexShader = `uniform float uAqTime;\n` + sh.vertexShader;
    sh.vertexShader = sh.vertexShader.replace(
      '#include <begin_vertex>',
      `vec3 transformed = vec3(position);
       float sway = sin(uAqTime * 0.8 + transformed.x * 2.0) * uv.y * 0.05;
       transformed.x += sway;`
    );
    aq._animMats.push(sh);
  };

  function buildDecalPlane(mat, s) {
    const p = new THREE.Mesh(new THREE.CircleGeometry(s * 0.5, 18), mat);
    p.rotation.x = -Math.PI / 2;
    return p;
  }
  function buildFanPlane(s) {
    const p = new THREE.Mesh(new THREE.CircleGeometry(s * 0.55, 20, -Math.PI * 0.56, Math.PI * 1.12), fanMat);
    p.position.y = s * 0.45;
    return p;
  }

  function ensureSaltPondDecor() {
    if (_saltPondBuilt) return;
    _saltPondBuilt = true;
    const { kelpMat, kelpRibbonMat } = ensureSharedKelpMats();
    
    // Add sea-foam surf rings near the edge
    const foamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthWrite: false });
    const foamRing = new THREE.Mesh(new THREE.RingGeometry(POND.rx - 0.2, POND.rx + 0.05, 48), foamMat);
    foamRing.rotation.x = -Math.PI / 2;
    foamRing.position.y = POND.yTop - 0.025;
    saltPondDecor.add(foamRing);

    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      if (a > 0.24 && a < 1.16) continue;
      const s = 0.17 + (i % 4) * 0.065;
      const rk = buildRockMesh(210 + i, 2, basaltRockMat, [s * 1.18, s * (0.95 + (i % 3) * 0.28), s * 1.12]);
      rk.position.set(Math.cos(a) * (POND.rx + 0.17), POND.yTop + 0.07, Math.sin(a) * (POND.rz + 0.17));
      rk.rotation.set((i % 3) * 0.08, a + i * 0.9, 0);
      rk.castShadow = rk.receiveShadow = true;
      saltPondDecor.add(rk);
      
      // Giant clams and sea stars on rocks
      if (i % 4 === 1) {
        const clam = buildDecalPlane(clamMat, 0.18);
        clam.position.set(Math.cos(a) * (POND.rx + 0.05), POND.yTop + 0.15, Math.sin(a) * (POND.rz + 0.05));
        clam.rotation.z = Math.random() * Math.PI;
        saltPondDecor.add(clam);
      }
    }

    const bedY = POND.yTop - POND.depth;
    const reefPockets = [
      [-1.78, -0.86, 0xe86b7e, 0xffb8c6, 1.32],
      [-0.78, -1.14, 0xf08c42, 0xffd28e, 1.18],
      [0.64, -1.08, 0x8d6de4, 0xd8c2ff, 1.26],
      [1.76, -0.58, 0xe4608a, 0xffbdd2, 1.14],
      [-1.42, 0.78, 0xdc9a3c, 0xffe49c, 1.08],
      [0.48, 0.92, 0x52a8b8, 0xa8f0ff, 1.12]
    ];
    reefPockets.forEach(([rx, rz, c1, c2, sc], idx) => {
      const baseRock = buildRockMesh(260 + idx, 2, idx % 2 === 0 ? corallineRockMat : basaltRockMat, [0.16 * sc, 0.07 * sc, 0.14 * sc]);
      baseRock.position.set(rx, bedY + 0.035, rz);
      baseRock.rotation.y = idx * 1.3;
      baseRock.receiveShadow = true;
      saltPondDecor.add(baseRock);

      // Pink/Violet Acropora corals instead of random colors
      const coralColor = idx % 2 === 0 ? 0xff77aa : 0xcc66ff;
      const coralLight = idx % 2 === 0 ? 0xffbbcc : 0xeebbff;
      const coral = buildCoralCluster(40 + idx, coralColor, coralLight, 0.85 * sc, attachCaustics);
      coral.position.set(rx, bedY + 0.04, rz);
      saltPondDecor.add(coral);
      
      if (idx % 2 === 0) {
        const ane = buildDecalPlane(anemoneMat, 0.3);
        ane.position.set(rx + 0.1, bedY + 0.06, rz + 0.1);
        saltPondDecor.add(ane);
      }
    });

    const beaconGroup = new THREE.Group();
    beaconGroup.position.set(-2.76, POND.yTop + 0.06, -1.66);
    const bBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.48, 7), basaltRockMat);
    bBase.position.y = 0.24;
    // Warm brass nautical pier lantern
    const bLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.22, 8), new THREE.MeshBasicMaterial({ color: 0xffd27f }));
    bLamp.position.y = 0.58;
    const lampLight = new THREE.PointLight(0xffa500, 1.5, 3.0);
    lampLight.position.set(0, 0.58, 0);
    beaconGroup.add(lampLight);
    
    const bCap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.14, 7), new THREE.MeshStandardMaterial({ color: 0xb5a642, metalness: 0.8, roughness: 0.3 })); // Brass
    bCap.position.y = 0.75;
    beaconGroup.add(bBase, bLamp, bCap);
    saltPondDecor.add(beaconGroup);

    for (let i = -5; i <= 5; i++) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.72 + (Math.abs(i) % 2) * 0.14, 8), deckMat);
      post.position.set(i * 0.76, POND.yTop + 0.38, -2.78 - (Math.abs(i) % 2) * 0.12);
      post.castShadow = post.receiveShadow = true;
      saltPondDecor.add(post);
    }
  }

  /* ======================================================================
     SHARED FISH, GUARDIAN SHELL, FEEDING PELLETS & CAMERA WALK-IN STATE
     ====================================================================== */
  const fishGroup = new THREE.Group();
  root.add(fishGroup);

  // Champion Trophy Crown Aura ("镇馆鱼王流光金环"): golden-jade caustic halo ring + rising micro-gold sparkle trail
  // Prebuilt & precompiled once on root (zero dynamic lights, markNoAO, depthWrite: false, AdditiveBlending -> NewProg = 0!)
  const champAuraGroup = new THREE.Group();
  const champHaloGeo = new THREE.PlaneGeometry(1, 1);
  champHaloGeo.rotateX(-Math.PI / 2);
  champHaloGeo.userData.shared = true;
  const champHaloMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: uAqTime,
      uCaustic: uCausticMap,
      uPulse: { value: 1.0 }
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform sampler2D uCaustic;
      uniform float uPulse;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float ang = atan(vUv.y, vUv.x);
        vec2 cUv1 = vUv * 0.62 + vec2(uTime * 0.055, -uTime * 0.042);
        vec2 cUv2 = vec2(vUv.y, -vUv.x) * 0.78 - vec2(uTime * 0.038, uTime * 0.051);
        float c1 = texture2D(uCaustic, cUv1).r;
        float c2 = texture2D(uCaustic, cUv2).r;
        float caust = smoothstep(0.16, 0.88, 0.55 * c1 + 0.55 * c2);
        float crown = 0.76 + 0.24 * cos(ang * 8.0 - uTime * 1.45);
        float outerRing = exp(-pow((r - 0.72) * 10.5, 2.0)) * crown;
        float innerJade = exp(-pow((r - 0.45) * 11.5, 2.0)) * (0.68 + 0.32 * sin(ang * 5.0 + uTime * 1.8));
        float coreGlow = (1.0 - smoothstep(0.0, 0.78, r)) * 0.14;
        float edgeFade = smoothstep(1.0, 0.84, r);
        float alpha = (outerRing * (0.52 + 0.58 * caust) + innerJade * (0.40 + 0.50 * caust) + coreGlow * caust) * edgeFade * 0.38 * uPulse;
        if (alpha < 0.003) discard;
        vec3 goldCol = vec3(1.0, 0.84, 0.38);
        vec3 jadeCol = vec3(0.54, 0.96, 0.82);
        vec3 col = mix(jadeCol, goldCol, clamp(outerRing * 1.35 + 0.32, 0.0, 1.0));
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `
  });
  const champHaloMesh = new THREE.Mesh(champHaloGeo, champHaloMat);
  champHaloMesh.frustumCulled = false;
  champHaloMesh.renderOrder = 6.8;
  champAuraGroup.add(champHaloMesh);

  const CHAMP_SPARK_N = 28;
  const champSparkPos = new Float32Array(CHAMP_SPARK_N * 3);
  const champSparkMeta = new Float32Array(CHAMP_SPARK_N * 3);
  const champSparkGeo = new THREE.BufferGeometry();
  champSparkGeo.setAttribute('position', new THREE.BufferAttribute(champSparkPos, 3).setUsage(THREE.DynamicDrawUsage));
  champSparkGeo.setAttribute('aSpark', new THREE.BufferAttribute(champSparkMeta, 3).setUsage(THREE.DynamicDrawUsage));
  const champSparkMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uPixScale: uPixScale },
    vertexShader: /* glsl */`
      attribute vec3 aSpark;
      uniform float uPixScale;
      varying float vAlpha;
      varying float vWarm;
      void main() {
        vAlpha = aSpark.y;
        vWarm = aSpark.z;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSpark.x * uPixScale / max(0.35, -mv.z), 1.8, 18.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      varying float vAlpha;
      varying float vWarm;
      void main() {
        if (vAlpha <= 0.003) discard;
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float star = exp(-abs(p.x) * 9.0) * exp(-abs(p.y) * 2.4) + exp(-abs(p.y) * 9.0) * exp(-abs(p.x) * 2.4);
        float core = exp(-r * r * 7.5);
        float a = clamp((core * 0.72 + star * 0.46) * (1.0 - smoothstep(0.75, 1.0, r)), 0.0, 1.0) * vAlpha;
        vec3 col = mix(vec3(0.62, 0.98, 0.86), vec3(1.0, 0.86, 0.42), vWarm);
        gl_FragColor = vec4(col * a, a);
      }
    `
  });
  const champSparkles = new THREE.Points(champSparkGeo, champSparkMat);
  champSparkles.frustumCulled = false;
  champSparkles.renderOrder = 7.6;
  champAuraGroup.add(champSparkles);
  markNoAO(champAuraGroup);
  root.add(champAuraGroup);
  const champSparks = Array.from({ length: CHAMP_SPARK_N }, (_, i) => ({
    life: (i / CHAMP_SPARK_N) * 1.6,
    maxLife: 1.2 + (i % 5) * 0.22,
    x: 0, y: -99, z: 0,
    vy: 0.052 + (i % 4) * 0.012,
    sz: 0.009 + (i % 4) * 0.0024,
    warm: (i % 3 === 0) ? 0.35 : 0.88,
    phase: i * 1.91
  }));
  if (engine && engine.renderer && typeof engine.renderer.compile === 'function') {
    try { engine.renderer.compile(champAuraGroup, camera, scene); } catch (_) { /* ignore */ }
  }
  champAuraGroup.visible = false;

  const shellMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.FrontSide,
    uniforms: { uTime: SHARED.uTime, uCol: { value: new THREE.Color(0xffe2a0) } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); vP = position;
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uTime; uniform vec3 uCol; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() { float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0);
        float band = 0.5 + 0.5 * sin(vP.y * 18.0 - uTime * 1.6);
        gl_FragColor = vec4(uCol, f * (0.32 + 0.12 * band)); }`
  });
  const shellGeo = new THREE.SphereGeometry(1, 32, 18);
  shellGeo.userData.shared = true;

  // Pre-allocated 24-slot InstancedMesh golden-brown extruded koi-pellet pool (Stokes settling)
  const pelletGeo = new THREE.CylinderGeometry(0.0066, 0.0074, 0.0128, 8);
  pelletGeo.userData.shared = true;
  const pelletMat = new THREE.MeshStandardMaterial({
    color: 0xc9923a,
    emissive: 0x5a3208,
    emissiveIntensity: 0.22,
    roughness: 0.58,
    metalness: 0.04
  });
  const pelletMesh = new THREE.InstancedMesh(pelletGeo, pelletMat, PELLET_MAX);
  pelletMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pelletMesh.frustumCulled = false;
  pelletMesh.castShadow = pelletMesh.receiveShadow = false;
  pelletMesh.userData.noAO = true;
  pelletMesh.count = PELLET_MAX;
  root.add(pelletMesh);
  const pellets = [];
  function writePelletMatrix(i) {
    const p = pellets[i];
    if (!p || !p.active || p.fade < 0.02) {
      _imDummy.position.set(0, -90, 0);
      _imDummy.scale.set(0, 0, 0);
      _imDummy.rotation.set(0, 0, 0);
    } else {
      _imDummy.position.copy(p.pos);
      _imDummy.rotation.set(p.rx, p.ry, p.rz);
      const s = p.scale * p.fade;
      _imDummy.scale.set(s, s, s);
    }
    _imDummy.updateMatrix();
    pelletMesh.setMatrixAt(i, _imDummy.matrix);
  }
  function hideAllPellets() {
    for (let i = 0; i < PELLET_MAX; i++) {
      const p = pellets[i];
      if (p) {
        p.active = false;
        p.fade = 0;
        p.wet = false;
        p.life = 0;
      }
      writePelletMatrix(i);
    }
    pelletMesh.instanceMatrix.needsUpdate = true;
  }

  // Soft expanding surface ripple ring triggered when scattering feed pellets
  const feedRippleUniforms = {
    uAge: { value: 99 },
    uTint: { value: new THREE.Color(0xdcf6f2) }
  };
  const feedRippleGeo = new THREE.PlaneGeometry(1.35, 1.35);
  feedRippleGeo.rotateX(-Math.PI / 2);
  feedRippleGeo.userData.shared = true;
  const feedRippleMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: feedRippleUniforms,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uAge;
      uniform vec3 uTint;
      varying vec2 vUv;
      void main() {
        float d = length(vUv);
        if (d > 1.0 || uAge > 1.8) discard;
        float t = clamp(uAge / 1.75, 0.0, 1.0);
        float r1 = 0.08 + t * 0.86;
        float r2 = max(0.04, r1 - 0.19);
        float r3 = max(0.02, r1 - 0.36);
        float w1 = exp(-pow((d - r1) * 18.0, 2.0));
        float w2 = exp(-pow((d - r2) * 22.0, 2.0)) * step(0.12, t) * 0.65;
        float w3 = exp(-pow((d - r3) * 26.0, 2.0)) * step(0.26, t) * 0.40;
        float fade = (1.0 - t) * (1.0 - t) * smoothstep(1.0, 0.78, d);
        float a = (w1 + w2 + w3) * fade * 0.44;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uTint, a);
      }
    `
  });
  const feedRippleMesh = new THREE.Mesh(feedRippleGeo, feedRippleMat);
  feedRippleMesh.visible = false;
  feedRippleMesh.renderOrder = 8.4;
  feedRippleMesh.userData.noAO = true;
  root.add(feedRippleMesh);

  // Tiny per-pellet surface-entry ripple rings (8-slot InstancedMesh, MeshBasic — no extra PSO)
  const tinyRippleGeo = new THREE.RingGeometry(0.16, 0.205, 28);
  tinyRippleGeo.rotateX(-Math.PI / 2);
  tinyRippleGeo.userData.shared = true;
  const tinyRippleMat = new THREE.MeshBasicMaterial({
    color: 0xd4f4f0, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide
  });
  const tinyRippleMesh = new THREE.InstancedMesh(tinyRippleGeo, tinyRippleMat, RIPPLE_MAX);
  tinyRippleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  tinyRippleMesh.frustumCulled = false;
  tinyRippleMesh.userData.noAO = true;
  tinyRippleMesh.renderOrder = 8.45;
  tinyRippleMesh.count = RIPPLE_MAX;
  root.add(tinyRippleMesh);
  const tinyRipples = [];
  function writeRippleMatrix(i) {
    const r = tinyRipples[i];
    if (!r || !r.active) {
      _imDummy.position.set(0, -90, 0);
      _imDummy.scale.set(0, 0, 0);
      _imDummy.rotation.set(0, 0, 0);
    } else {
      const u = clamp(r.age / 0.72, 0, 1);
      const sc = r.s0 * (0.22 + u * 1.15);
      _imDummy.position.set(r.x, r.y, r.z);
      _imDummy.rotation.set(0, r.phase, 0);
      _imDummy.scale.set(sc, 1, sc);
    }
    _imDummy.updateMatrix();
    tinyRippleMesh.setMatrixAt(i, _imDummy.matrix);
  }
  function hideAllRipples() {
    for (let i = 0; i < RIPPLE_MAX; i++) {
      const r = tinyRipples[i];
      if (r) { r.active = false; r.age = 99; }
      writeRippleMatrix(i);
    }
    tinyRippleMesh.instanceMatrix.needsUpdate = true;
  }
  function spawnTinyRipple(x, y, z, s0) {
    let slot = -1, oldest = -1, oldestAge = -1;
    for (let i = 0; i < RIPPLE_MAX; i++) {
      if (!tinyRipples[i].active) { slot = i; break; }
      if (tinyRipples[i].age > oldestAge) { oldestAge = tinyRipples[i].age; oldest = i; }
    }
    if (slot < 0) slot = oldest < 0 ? 0 : oldest;
    const r = tinyRipples[slot];
    r.active = true;
    r.age = 0;
    r.x = x; r.y = y; r.z = z;
    r.s0 = s0;
    r.phase = Math.random() * 6.283;
    writeRippleMatrix(slot);
    tinyRippleMesh.instanceMatrix.needsUpdate = true;
  }
  for (let i = 0; i < PELLET_MAX; i++) {
    pellets.push({
      idx: i, active: false, pos: new THREE.Vector3(),
      vy: 0, vx: 0, vz: 0, vSettle: 0.18,
      life: 0, phase: Math.random() * 6.28,
      wet: false, fade: 0, scale: 1,
      rx: 0, ry: 0, rz: 0,
      spinX: 0, spinY: 0, spinZ: 0
    });
    writePelletMatrix(i);
  }
  pelletMesh.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < RIPPLE_MAX; i++) {
    tinyRipples.push({ active: false, age: 99, x: 0, y: -90, z: 0, s0: 0.3, phase: 0 });
    writeRippleMatrix(i);
  }
  tinyRippleMesh.instanceMatrix.needsUpdate = true;

  let feedFrenzyLeft = 0;
  let feedCenterX = 0;
  let feedCenterZ = 0;
  let _zenMode = false;
  let _ptrDrag = 0;
  let _feedClickCool = 0;

  const camTarget = new THREE.Vector3(0.75, TANK.y + TANK.h * 0.42, 0);
  const desiredTarget = new THREE.Vector3().copy(camTarget);
  const walkIn = { active: false, elapsed: 0, duration: 1.0, snap: false };
  const _pickVec2 = new THREE.Vector2();
  let _active = false;
  let _prevItemCount = 0;

  // Zero-GC Courtyard Shiba companion behavioral state & reusable animation struct
  const SHIBA_HOME_ANG = 2.08;
  const SHIBA_RX = POND.rx + 0.52;
  const SHIBA_RZ = POND.rz + 0.48;
  const shibaMood = { trot: 0, stepPhase: 0, excite: 0, perk: 0, tilt: 0, lookYaw: 0, lookPitch: 0, pant: 0 };
  const shibaCtrl = {
    mode: 'idle',      // 'idle' | 'approach' | 'peer' | 'pant' | 'return'
    timer: 0,
    curAng: SHIBA_HOME_ANG,
    curRadMul: 1.03,
    goalAng: SHIBA_HOME_ANG,
    goalRadMul: 1.03,
    focusX: 0,
    focusZ: 0,
    yaw: 1.15,
    tiltSign: 1
  };

  function angleDiff(target, cur) {
    let d = (target - cur) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    else if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function syncShibaHomePose(isPond) {
    if (!aq.shiba) return;
    if (isPond) {
      shibaCtrl.mode = 'idle';
      shibaCtrl.timer = 0;
      shibaCtrl.curAng = SHIBA_HOME_ANG;
      shibaCtrl.curRadMul = 1.03;
      shibaCtrl.goalAng = SHIBA_HOME_ANG;
      shibaCtrl.goalRadMul = 1.03;
      shibaCtrl.yaw = 1.18;
      const sx = Math.cos(SHIBA_HOME_ANG) * SHIBA_RX * 1.03;
      const sz = Math.sin(SHIBA_HOME_ANG) * SHIBA_RZ * 1.03;
      aq.shiba.group.position.set(sx, PET_PATIO_Y, sz);
      aq.shiba.group.rotation.y = shibaCtrl.yaw;
    } else {
      shibaCtrl.mode = 'idle';
      shibaCtrl.timer = 0;
      shibaCtrl.yaw = -0.6;
      aq.shiba.group.position.set(2.46, 0, 1.18);
      aq.shiba.group.rotation.y = -0.6;
    }
  }

  const aq = { _animMats: [],
    scene, camera, sceneMode: 'tank', waterType: 'fresh',
    fish: [], allItems: [], shiba: null, focused: null, champion: null, masterBadge: null,
    yaw: 0.12, pitch: 0.12, dist: 3.9, t: 0, _waterLocked: false
  };

  function pickChampionFish() {
    let bestTrophy = null, bestScore = -1;
    for (let i = 0; i < aq.fish.length; i++) {
      const f = aq.fish[i];
      const c = f && f.c;
      if (!c) continue;
      const sp = SPECIES[c.id];
      const rar = Math.max(Number(c.rarity) || 0, (sp && sp.rarity) || 0);
      const q = Number(c.q) || 0;
      const w = Number(c.weightKg) || 0;
      if (q < 85 && rar < 3 && w < 5) continue;
      const score = w * 1000 + q * 2 + rar * 25;
      if (score > bestScore) {
        bestScore = score;
        bestTrophy = f;
      }
    }
    aq.champion = bestTrophy;
    return bestTrophy;
  }

  aq.exciteShiba = (fx = 0, fz = 0) => {
    if (!aq.shiba) return;
    shibaCtrl.focusX = fx;
    shibaCtrl.focusZ = fz;
    shibaCtrl.tiltSign = -shibaCtrl.tiltSign;
    shibaMood.excite = 1;
    shibaMood.perk = 1;
    if (aq.sceneMode === 'pond') shibaMood.trot = Math.max(shibaMood.trot, 0.92);
    if (aq.sceneMode === 'pond') {
      let wantAng = clamp(1.58 - fx * 0.24, 1.36, 1.84);
      if (Math.abs(wantAng - shibaCtrl.curAng) < 0.20) {
        wantAng = wantAng > 1.60 ? wantAng - 0.26 : wantAng + 0.26;
      }
      shibaCtrl.goalAng = wantAng;
      shibaCtrl.goalRadMul = 0.985;
      shibaCtrl.mode = 'approach';
      shibaCtrl.timer = 2.6;
    } else {
      shibaCtrl.mode = 'peer';
      shibaCtrl.timer = 3.8;
    }
  };

  Object.defineProperty(aq, 'active', {
    enumerable: true,
    get: () => _active,
    set: (v) => {
      const next = !!v;
      const opening = next && !_active;
      _active = next;
      if (!next) {
        aq._waterLocked = false;
        hideAllPellets();
        hideAllRipples();
        feedFrenzyLeft = 0;
        feedRippleUniforms.uAge.value = 99;
        feedRippleMesh.visible = false;
      }
      if (opening) aq.playWalkIn(1.0);
    }
  });

  Object.defineProperty(aq, 'zenMode', {
    enumerable: true,
    get: () => _zenMode,
    set: (v) => {
      _zenMode = !!v;
      if (_zenMode) aq.focused = null;
    }
  });
  aq.setZenMode = (v) => { aq.zenMode = !!v; return _zenMode; };
  aq.toggleZenMode = () => { aq.zenMode = !_zenMode; return _zenMode; };
  Object.defineProperty(aq, 'feedingLeft', {
    enumerable: true,
    get: () => feedFrenzyLeft
  });

  function lockTankEnvironment() {
    if (scene.environment && scene.environment !== aqStudioEnv) externalSceneEnv = scene.environment;
    const stEnv = ensureAqStudioEnv();
    if (stEnv) scene.environment = stEnv;
  }

  function releaseTankEnvironment() {
    if (scene.environment === aqStudioEnv || !scene.environment) {
      scene.environment = externalSceneEnv || aqStudioEnv || null;
    }
  }

  aq.setExternalEnvironment = (env) => {
    if (env) externalSceneEnv = env;
    if (aq.sceneMode === 'pond' || !scene.environment) {
      scene.environment = externalSceneEnv || aqStudioEnv || null;
    }
  };

  const pendingInitStep = [];
  const pendingInitSeen = new Set();
  function queueAqInit(fn) {
    if (typeof fn !== 'function' || pendingInitSeen.has(fn)) return;
    pendingInitSeen.add(fn);
    pendingInitStep.push(fn);
  }
  function runAqInitBudget(maxMs = 8) {
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    while (pendingInitStep.length) {
      const fn = pendingInitStep.shift();
      try { fn(); } catch (_) {}
      const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      if (now - t0 >= maxMs) break;
    }
  }

  function applyEnvironment() {
    const isPond = aq.sceneMode === 'pond';
    const isSalt = aq.waterType === 'salt';
    tankGroup.visible = !isPond;
    pondGroup.visible = isPond;
    // Keep all point lights visible=true (with intensity=0 in pond) so NUM_POINT_LIGHTS never changes -> 0 shader recompiles!
    tankLight.visible = true;
    tankCoolFill.visible = true;
    tankWarmFill.visible = true;
    if (isPond) releaseTankEnvironment();
    else lockTankEnvironment();

    // Update submerged waterline cutoff & refractive caustic palette
    uCausticTopY.value = isPond ? (POND.yTop - 0.015) : (TANK.y + TANK.h - 0.065);
    if (isSalt) uCausticCol.value.setRGB(0.42, 0.86, 1.00);
    else uCausticCol.value.setRGB(0.58, 0.96, 0.84);
    bubbleMat.uniforms.uTint.value.setHex(isSalt ? 0xd8f4ff : 0xeafcff);

    // Amortize courtyard ornaments across aquarium.update() so first #aquarium open stays hitch-free.
    if (isPond) queueAqInit(isSalt ? ensureSaltPondDecor : ensureFreshPondDecor);
    else queueAqInit(isSalt ? ensureSaltTankDecor : ensureFreshTankDecor);
    freshPondDecor.visible = !isSalt;
    saltPondDecor.visible = isSalt;
    freshTankDecor.visible = !isSalt;
    saltTankDecor.visible = isSalt;

    // Switch substrate & rim materials
    patio.material = isSalt ? saltPatioMat : stoneMat;
    pondBed.material = isSalt ? coralSandMat : sandMat;
    sand.material = isSalt ? coralSandMat : sandMat;

    // Water colors
    pondSurface.material.color.setHex(isSalt ? 0x165f89 : 0x2f6659);
    pondSurface.material.opacity = isSalt ? 0.80 : 0.84;
    pondSurface.material.roughness = isSalt ? 0.08 : 0.10;
    pondWallLiner.material.color.setHex(isSalt ? 0x182b3c : 0x233d34);
    const pondDepthCols = isSalt
      ? [0x1d5777, 0x143e5f, 0x0d2946, 0x08192f, 0x040d18]
      : [0x2a5b4e, 0x21453c, 0x16332c, 0x0d1d1b, 0x071312];
    const pondDepthOps = isSalt ? [0.12, 0.20, 0.30, 0.46, 0.64] : [0.14, 0.23, 0.34, 0.50, 0.68];
    pondDepthLayers.forEach((layer, idx) => {
      layer.material.color.setHex(pondDepthCols[idx]);
      layer.material.opacity = pondDepthOps[idx];
    });
    waterBox.material.color.setHex(isSalt ? 0x2886d2 : 0x6ec4bc);
    waterBox.material.opacity = isSalt ? 0.085 : 0.072;
    tankSurface.material.color.setHex(isSalt ? 0x9ed8ff : 0xc2ece8);
    tankSurface.material.opacity = isSalt ? 0.18 : 0.15;
    bgMuralMat.color.setHex(muralLoaded ? (isSalt ? 0x8cc2f2 : 0xd4eae6) : (isSalt ? 0x16385c : 0x264844));
    uMuralVeilCol.value.setHex(isSalt ? 0x0e2a4a : 0x163632);
    uPondVistaTint.value.setHex(isSalt ? 0xb8d4f0 : 0xf5eee2);
    pondVistaMat.opacity = isSalt ? 0.78 : 0.92;
    tankLight.color.setHex(isSalt ? 0x86d0ff : 0xbceaff);
    tankLight.intensity = isPond ? 0 : (isSalt ? 7.1 : 6.2);
    tankCoolFill.color.setHex(isSalt ? 0x9ad8ff : 0xd4edff);
    tankCoolFill.intensity = isPond ? 0 : (isSalt ? 5.4 : 4.8);
    tankWarmFill.intensity = isPond ? 0 : (isSalt ? 2.1 : 2.8);

    if (isPond) {
      scene.background.setHex(isSalt ? 0x0b1928 : 0x101c20);
      lamp.position.set(-1.75, POND.yTop + 0.72, -1.18);
      lamp.color.setHex(isSalt ? 0x9ad8ff : 0xffbe68);
      lamp.intensity = isSalt ? 5.6 : 6.2;
      sun.color.setHex(isSalt ? 0xeaf4ff : 0xffe8cc);
      sun.intensity = isSalt ? 1.85 : 1.65;
      hemi.color.setHex(isSalt ? 0xb8dcff : 0xcfdce6);
      hemi.intensity = isSalt ? 0.88 : 0.78;
    } else {
      scene.background.setHex(isSalt ? 0x101620 : 0x161412);
      lamp.position.set(2.4, 1.95, 1.25);
      lamp.color.setHex(0xffb46e);
      lamp.intensity = 4.8;
      sun.color.setHex(0xffe8cc);
      sun.intensity = 1.7;
      hemi.color.setHex(0xcfdce6);
      hemi.intensity = 0.72;
    }
    syncShibaHomePose(isPond);
  }

  let frameWaiters = [];
  aq.rebuildSeq = 0;
  aq.waitReadyFrames = (need = 2) => new Promise((resolve) => {
    let left = Math.max(1, need | 0);
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve(aq);
    };
    const timer = setTimeout(done, 160);
    frameWaiters.push(() => {
      left -= 1;
      if (left <= 0) {
        clearTimeout(timer);
        done();
        return true;
      }
      return false;
    });
  });

  aq.playWalkIn = (duration = 1.0) => {
    walkIn.active = true;
    walkIn.elapsed = 0;
    walkIn.duration = clamp(Number(duration) || 1.0, 0.3, 2.5);
    walkIn.snap = true;
  };

  aq.open = (mode = aq.sceneMode, waterType = null) => {
    if (mode) aq.setSceneMode(mode);
    if (waterType === 'fresh' || waterType === 'salt') aq.setWaterType(waterType, { walkIn: false });
    if (aq.sceneMode === 'tank') lockTankEnvironment();
    aq.active = true;
    aq.playWalkIn(1.0);
    return aq;
  };

  aq.countsByZone = (items = aq.allItems) => {
    let pondFresh = 0, pondSalt = 0, tankFresh = 0, tankSalt = 0;
    for (const c of (items || [])) {
      if (!c) continue;
      const spId = c.kind === 'fish' ? c.id : (!c.kind && c.species ? c.species : null);
      if (!spId || !SPECIES[spId]) continue;
      const salt = isSaltwaterFish(spId);
      if (c.guarded) {
        if (salt) tankSalt++; else tankFresh++;
      } else {
        if (salt) pondSalt++; else pondFresh++;
      }
    }
    return {
      pondFresh, pondSalt, pondTotal: pondFresh + pondSalt,
      tankFresh, tankSalt, tankTotal: tankFresh + tankSalt
    };
  };

  function autoWaterFallback({ force = false } = {}) {
    const counts = aq.countsByWater(aq.allItems);
    if (aq.waterType === 'fresh' && counts.fresh === 0 && counts.salt > 0) {
      aq.waterType = 'salt';
      return true;
    }
    if (aq.waterType === 'salt' && counts.salt === 0 && counts.fresh > 0) {
      aq.waterType = 'fresh';
      return true;
    }
    if (force && counts.fresh > 0 && counts.salt === 0 && aq.waterType !== 'fresh') {
      aq.waterType = 'fresh';
      return true;
    }
    if (force && counts.salt > 0 && counts.fresh === 0 && aq.waterType !== 'salt') {
      aq.waterType = 'salt';
      return true;
    }
    return false;
  }

  aq.setSceneMode = (mode) => {
    const next = mode === 'pond' ? 'pond' : 'tank';
    const changed = next !== aq.sceneMode;
    aq.sceneMode = next;
    aq.focused = null;
    if (next === 'pond') { aq.yaw = 0.20; aq.pitch = 0.48; aq.dist = 6.15; }
    else { aq.yaw = 0.10; aq.pitch = 0.11; aq.dist = 5.05; }
    // A manual salinity pick should never strand the viewer in an empty room after switching pond/tank.
    autoWaterFallback({ force: true });
    applyEnvironment();
    rebuildFishModels();
    if (changed && _active) aq.playWalkIn(1.0);
    return aq.sceneMode;
  };
  aq.getSceneMode = () => aq.sceneMode;

  aq.countsByWater = (items = aq.allItems) => {
    const wantTank = aq.sceneMode === 'tank';
    let fresh = 0, salt = 0;
    for (const c of (items || [])) {
      if (!c) continue;
      if (Boolean(c.guarded) !== wantTank) continue;
      const spId = c.kind === 'fish' ? c.id : (!c.kind && c.species ? c.species : null);
      if (!spId || !SPECIES[spId]) continue;
      if (isSaltwaterFish(spId)) salt++;
      else fresh++;
    }
    return { fresh, salt };
  };

  // Persistent model pool by look + cached Shiba + frame-budgeted spawn & shader-warm queues (0 hitches!)
  const aqFishPool = new Map();
  const aqWarmedLooks = new Set();
  let aqShibaCached = null;
  let aqPetCachedId = null;

  function disposeAqPetCache() {
    if (!aqShibaCached) return;
    disposePetInstance(aqShibaCached.group);
    aqShibaCached = null;
    aq.shiba = null;
    aqPetCachedId = null;
  }

  function spawnAqPet(visible) {
    const wantId = getActivePetId();
    if (aqShibaCached && aqPetCachedId !== wantId) disposeAqPetCache();
    if (!aqShibaCached) {
      aqShibaCached = buildShiba(wantId);
      aqShibaCached.group.scale.setScalar(0.9);
      root.add(aqShibaCached.group);
      warmAqGroupShaders(aqShibaCached.group);
      aqPetCachedId = wantId;
    }
    aq.shiba = aqShibaCached;
    aq.shiba.group.visible = visible !== false;
    return aq.shiba;
  }

  aq.refreshPet = () => {
    const wantVisible = true;
    const pos = aq.shiba && aq.shiba.group ? aq.shiba.group.position.clone() : null;
    const rotY = aq.shiba && aq.shiba.group ? aq.shiba.group.rotation.y : null;
    disposeAqPetCache();
    spawnAqPet(wantVisible);
    if (pos) aq.shiba.group.position.copy(pos);
    if (rotY != null) aq.shiba.group.rotation.y = rotY;
    aq.shiba.group.visible = true;
    syncShibaHomePose(aq.sceneMode === 'pond');
    return aq.shiba;
  };
  bus.on('pet-changed', () => { if (aq.refreshPet) aq.refreshPet(); });
  let pendingFishSpawnQueue = [];
  let pendingLookWarmQueue = [];
  let activeCrowdScale = 1;

  const _warmVp = new THREE.Vector4();
  const _warmSc = new THREE.Vector4();
  let _needShadowFinalize = false;
  function warmAqGroupShaders(grp) {
    if (!grp || !engine || !engine.renderer || typeof engine.renderer.compile !== 'function') return;
    const r = engine.renderer;
    const prevRT = r.getRenderTarget();
    const compRT = (engine.composer && engine.composer.readBuffer) || prevRT;
    try {
      if (!scene.environment) ensureAqStudioEnv();
      if (compRT) r.setRenderTarget(compRT);
      r.compile(grp, camera, scene);
      _needShadowFinalize = true;
    } catch (_) {
    } finally {
      r.setRenderTarget(prevRT);
    }
  }

  function finalizeAqShadowAndColorPSOs() {
    if (!_needShadowFinalize || !engine || !engine.renderer) return;
    _needShadowFinalize = false;
    const r = engine.renderer;
    const tempHolder = new THREE.Group();
    const borrowed = [];
    for (const bucket of aqFishPool.values()) {
      if (bucket && bucket.length > 0) {
        const g = bucket[0].model.group;
        if (!g.parent) {
          borrowed.push([g, g.visible, g.position.x, g.position.y, g.position.z]);
          g.visible = true;
          g.position.set(0, 0.3, 0);
          tempHolder.add(g);
        }
      }
    }
    scene.add(tempHolder);
    const prevRT = r.getRenderTarget();
    const prevScTest = r.getScissorTest();
    r.getViewport(_warmVp);
    r.getScissor(_warmSc);
    const compRT = (engine.composer && engine.composer.readBuffer) || prevRT;
    try {
      if (compRT) r.setRenderTarget(compRT);
      r.setViewport(0, 0, 1, 1);
      r.setScissor(0, 0, 1, 1);
      r.setScissorTest(true);
      r.shadowMap.needsUpdate = true;
      r.render(scene, camera);
    } catch (_) {
    } finally {
      r.setScissorTest(prevScTest);
      r.setViewport(_warmVp);
      r.setScissor(_warmSc);
      r.setRenderTarget(prevRT);
      scene.remove(tempHolder);
      for (const [g, vis, px, py, pz] of borrowed) {
        if (g.parent === tempHolder) tempHolder.remove(g);
        g.visible = vis;
        g.position.set(px, py, pz);
      }
    }
  }

  function acquireAqFishEntry(look) {
    const bucket = aqFishPool.get(look);
    if (bucket && bucket.length) {
      return bucket.pop();
    }
    const model = buildFish(look, { detail: 0.6 });
    model.group.scale.setScalar(1);
    model.group.position.set(0, 0, 0);
    model.group.rotation.set(0, 0, 0);
    model.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model.group);
    const unitSize = box.getSize(new THREE.Vector3());
    const unitMid = box.getCenter(new THREE.Vector3());
    if (!aqWarmedLooks.has(look)) {
      aqWarmedLooks.add(look);
      warmAqGroupShaders(model.group);
    }
    return { look, model, unitSize, unitMid };
  }

  function releaseAqFishEntry(entry) {
    if (!entry || !entry.model) return;
    if (entry.model.group.parent) entry.model.group.parent.remove(entry.model.group);
    let bucket = aqFishPool.get(entry.look);
    if (!bucket) {
      bucket = [];
      aqFishPool.set(entry.look, bucket);
    }
    bucket.push(entry);
  }

  function attachSingleAqFish(c, crowd) {
    const sp = SPECIES[c.id];
    if (!sp) return;
    const look = sp.look;
    const poolEntry = acquireAqFishEntry(look);
    const { model, unitSize, unitMid } = poolEntry;
    const L = clamp((c.lengthCm / 100) * 1.36, 0.18, 0.52) * crowd;
    model.group.scale.setScalar(L);
    model.group.visible = true;
    fishGroup.add(model.group);
    const size = unitSize.clone().multiplyScalar(L);
    const mid = unitMid.clone().multiplyScalar(L);
    const len = Math.max(size.z, L);
    const shell = null;
    const k = aq.fish.length;
    const benthic = BOTTOM_DWELLERS.has(c.id);
    aq.fish.push({
      c, model, poolEntry, L, len, shell, size, mid, k, benthic,
      yb: 0.5, lane: 0, dy: 0, dz: 0, happyUntil: 0, _gapePulse: 0, _wantNip: false,
      phase: Math.random() * 6.28, speed: 0.22 + Math.random() * 0.18, wob: Math.random() * 9,
      pos: new THREE.Vector3(), head: new THREE.Vector3(0, 0, 1)
    });
  }

  function refreshChampionAuraAfterSpawn() {
    spread();
    const champNow = pickChampionFish();
    champAuraGroup.visible = !!champNow;
    if (champNow) {
      for (let i = 0; i < CHAMP_SPARK_N; i++) {
        const s = champSparks[i];
        const back = (i / CHAMP_SPARK_N - 0.25) * champNow.len * 0.85;
        s.x = champNow.pos.x - champNow.head.x * back + Math.sin(s.phase) * 0.06;
        s.y = champNow.pos.y + ((i % 5) - 2) * 0.022;
        s.z = champNow.pos.z - champNow.head.z * back + Math.cos(s.phase) * 0.06;
        s.life = (i / CHAMP_SPARK_N) * s.maxLife;
      }
    }
  }

  let pendingShibaSpawn = false;
  let pendingShibaPondPose = true;

  function flushPendingAqSpawns() {
    if (pendingShibaSpawn) {
      pendingShibaSpawn = false;
      spawnAqPet(true);
      syncShibaHomePose(pendingShibaPondPose);
    }
    if (pendingFishSpawnQueue.length) {
      let warmAttached = 0;
      let coldBuilt = 0;
      while (pendingFishSpawnQueue.length && aq.fish.length < MAX_SHOWN) {
        const nextC = pendingFishSpawnQueue[0];
        const sp = nextC && SPECIES[nextC.id];
        const bucket = sp ? aqFishPool.get(sp.look) : null;
        const isWarm = !!(bucket && bucket.length > 0);
        if (isWarm) {
          if (warmAttached >= 6) break;
          pendingFishSpawnQueue.shift();
          attachSingleAqFish(nextC, activeCrowdScale);
          warmAttached++;
        } else {
          if (coldBuilt >= 1 || warmAttached > 0) break;
          pendingFishSpawnQueue.shift();
          attachSingleAqFish(nextC, activeCrowdScale);
          coldBuilt++;
        }
      }
      if (warmAttached > 0 || coldBuilt > 0) refreshChampionAuraAfterSpawn();
    }
    let warmedLooksThisFrame = 0;
    while (pendingLookWarmQueue.length && warmedLooksThisFrame < 2) {
      const lk = pendingLookWarmQueue.shift();
      const bucket = aqFishPool.get(lk);
      if (bucket && bucket.length > 0) {
        if (!aqWarmedLooks.has(lk)) {
          aqWarmedLooks.add(lk);
          warmAqGroupShaders(bucket[0].model.group);
          warmedLooksThisFrame++;
        }
        continue;
      }
      const entry = acquireAqFishEntry(lk);
      releaseAqFishEntry(entry);
      warmedLooksThisFrame++;
    }
    if (!pendingLookWarmQueue.length && !pendingFishSpawnQueue.length && _needShadowFinalize) {
      finalizeAqShadowAndColorPSOs();
    }
  }

  function rebuildFishModels() {
    aq.rebuildSeq = (aq.rebuildSeq || 0) + 1;
    aq.focused = null;
    feedFrenzyLeft = 0;
    feedRippleUniforms.uAge.value = 99;
    feedRippleMesh.visible = false;
    pendingFishSpawnQueue = [];
    hideAllPellets();
    hideAllRipples();
    for (const f of aq.fish) {
      if (f.shell) fishGroup.remove(f.shell);
      if (f.poolEntry) releaseAqFishEntry(f.poolEntry);
      else {
        fishGroup.remove(f.model.group);
        if (f.model.dispose) f.model.dispose();
      }
    }
    aq.fish = [];
    if (aq.shiba) {
      aq.shiba.group.visible = false;
      aq.shiba = null;
    }

    const wantSalt = aq.waterType === 'salt';
    const wantGuarded = aq.sceneMode === 'tank';
    const filteredFish = (aq.allItems || []).filter(
      (c) => c && c.kind === 'fish' && SPECIES[c.id] && Boolean(c.guarded) === wantGuarded && isSaltwaterFish(c.id) === wantSalt
    );
    const nFish = Math.min(MAX_SHOWN, filteredFish.length);
    const crowd = nFish > 9 ? Math.sqrt(9 / nFish) : 1;
    activeCrowdScale = crowd;

    const fastSync = typeof window !== 'undefined' && (
      window.__FIDA_FAST_TEST__ || (window.location && /[?&](manual|probe)\b/.test(window.location.search || ''))
    );

    let selectedCount = 0;
    let coldBuiltThisFrame = 0;
    const seenWarmLooks = new Set();
    for (const c of (aq.allItems || [])) {
      if (!c) continue;
      if (c.kind === 'shiba') {
        continue;
      }
      if (c.kind !== 'fish' || !SPECIES[c.id]) continue;
      const look = SPECIES[c.id].look;
      if (look && !seenWarmLooks.has(look)) {
        seenWarmLooks.add(look);
        if (!aqWarmedLooks.has(look) && !pendingLookWarmQueue.includes(look)) {
          pendingLookWarmQueue.push(look);
        }
      }
      if (Boolean(c.guarded) !== wantGuarded || isSaltwaterFish(c.id) !== wantSalt || selectedCount >= MAX_SHOWN) continue;
      selectedCount++;
      const warmBucket = aqFishPool.get(look);
      if (fastSync || (warmBucket && warmBucket.length > 0)) {
        attachSingleAqFish(c, crowd);
      } else {
        pendingFishSpawnQueue.push(c);
      }
    }

    // Courtyard pond + indoor gallery always host the active 萌宠坊 companion (hot-swaps on pet-changed).
    pendingShibaSpawn = false;
    spawnAqPet(true);
    syncShibaHomePose(!wantGuarded);
    refreshChampionAuraAfterSpawn();
  }

  aq.setWaterType = (type, opts = {}) => {
    const next = type === 'salt' ? 'salt' : 'fresh';
    aq._waterLocked = true;
    const changed = next !== aq.waterType;
    aq.waterType = next;
    autoWaterFallback({ force: false });
    applyEnvironment();
    if (changed || opts.rebuild) rebuildFishModels();
    if (opts.walkIn !== false) aq.playWalkIn(1.0);
    return aq.waterType;
  };
  aq.getWaterType = () => aq.waterType;

  aq.setDishes = (dishes = []) => {
    while (dishSlotsGroup.children.length) {
      const ch = dishSlotsGroup.children.pop();
      disposeTree(ch);
    }
    const shown = (dishes || []).slice(0, 4);
    const offsets = shown.length <= 1 ? [[0, 0]] : [[-0.22, -0.11], [0.22, -0.11], [-0.22, 0.13], [0.22, 0.13]];
    shown.forEach((d, idx) => {
      const slot = new THREE.Group();
      const [ox, oz] = offsets[idx] || [0, 0];
      slot.position.set(ox, 0, oz);
      const pl = new THREE.Mesh(plateDiscGeo, qinghuaPlateMat);
      pl.castShadow = pl.receiveShadow = true;
      slot.add(pl);
      const sauce = new THREE.Mesh(
        new THREE.CircleGeometry(0.095, 24),
        new THREE.MeshPhysicalMaterial({ color: d.kitchen === 'niuti' ? 0x5c1e0c : 0xc89648, roughness: 0.14, clearcoat: 1, transparent: true, opacity: 0.85 })
      );
      sauce.rotation.x = -Math.PI / 2;
      sauce.position.y = 0.003;
      slot.add(sauce);
      const spLook = d.species && SPECIES[d.species] ? SPECIES[d.species].look : 'crucian';
      const mf = buildFish(spLook, { detail: 0.35 });
      mf.group.scale.setScalar(0.19);
      mf.group.rotation.set(0, 0.3, Math.PI / 2);
      mf.group.position.y = 0.018;
      slot.add(mf.group);
      dishSlotsGroup.add(slot);
    });
  };

  function clampFeedXZ(x, z, isPond) {
    if (isPond) {
      const mx = POND.rx * 0.70, mz = POND.rz * 0.70;
      const q = (x * x) / (mx * mx) + (z * z) / (mz * mz);
      if (q > 1) {
        const k = 1 / Math.sqrt(q);
        return [x * k, z * k];
      }
      return [x, z];
    }
    return [
      clamp(x, -TANK.w * 0.5 + 0.22, TANK.w * 0.5 - 0.22),
      clamp(z, -TANK.d * 0.5 + 0.18, TANK.d * 0.5 - 0.18)
    ];
  }

  aq.feed = (cx, cz) => {
    const isPond = aq.sceneMode === 'pond';
    const isSalt = aq.waterType === 'salt';
    const surfY = isPond ? POND.yTop - 0.025 : TANK.y + TANK.h - 0.082;
    const spreadR = isPond ? 0.32 : 0.22;
    const spreadZMul = isPond ? 0.78 : 0.58;
    const wantCount = 8 + ((Math.random() * 7) | 0); // 8..14 physical koi pellets
    const hasAim = typeof cx === 'number' && typeof cz === 'number' && Number.isFinite(cx + cz);
    const aimed = hasAim ? clampFeedXZ(cx, cz, isPond) : null;
    const dropCx = aimed ? aimed[0] : rand(-0.08, 0.08);
    const dropCz = aimed ? aimed[1] : rand(-0.05, 0.05);
    let spawned = 0, sumX = 0, sumZ = 0;

    for (let pass = 0; pass < 2 && spawned < wantCount; pass++) {
      for (const p of pellets) {
        if (pass === 0 && p.active) continue;
        if (pass === 1 && p.active && (p.life < 2.2 || p.fade < 0.45)) continue;
        const ang = Math.random() * Math.PI * 2;
        const r = Math.pow(Math.random(), 0.58) * spreadR;
        p.active = true;
        p.wet = false;
        p.fade = 1;
        p.life = 6.8 + Math.random() * 2.4;
        p.vSettle = 0.14 + Math.random() * 0.08;
        p.vy = -(0.58 + Math.random() * 0.42);
        p.vx = rand(-0.05, 0.05);
        p.vz = rand(-0.045, 0.045);
        p.phase = Math.random() * 6.283;
        p.scale = 0.86 + Math.random() * 0.32;
        p.rx = rand(-0.55, 0.55);
        p.ry = Math.random() * 6.283;
        p.rz = rand(-0.40, 0.40);
        p.spinX = rand(-2.4, 2.4);
        p.spinY = rand(-3.6, 3.6);
        p.spinZ = rand(-1.8, 1.8);
        p.pos.set(
          dropCx + Math.cos(ang) * r,
          surfY + 0.036 + Math.random() * 0.032,
          dropCz + Math.sin(ang) * r * spreadZMul
        );
        writePelletMatrix(p.idx);
        sumX += p.pos.x;
        sumZ += p.pos.z;
        if (++spawned >= wantCount) break;
      }
    }
    if (spawned > 0) pelletMesh.instanceMatrix.needsUpdate = true;

    if (spawned > 0) {
      feedCenterX = sumX / spawned;
      feedCenterZ = sumZ / spawned;
      feedFrenzyLeft = 5.5;
      feedRippleUniforms.uAge.value = 0;
      feedRippleUniforms.uTint.value.setHex(isSalt ? 0xb8ebff : 0xdff8f0);
      feedRippleMesh.position.set(feedCenterX, surfY + 0.006, feedCenterZ);
      feedRippleMesh.scale.setScalar(isPond ? 1.15 : 0.78);
      feedRippleMesh.visible = true;
      spawnTinyRipple(feedCenterX, surfY + 0.005, feedCenterZ, isPond ? 0.55 : 0.38);
      aq.exciteShiba(feedCenterX, feedCenterZ);
    }
    return spawned;
  };

  aq.focusFish = (target) => {
    if (target == null) { aq.focused = null; return null; }
    if (typeof target === 'number') aq.focused = aq.fish[target] || null;
    else aq.focused = aq.fish.find((f) => f === target || f.c === target) || null;
    if (aq.focused) aq.exciteShiba(aq.focused.pos.x, aq.focused.pos.z);
    return aq.focused;
  };

  function drawPlaqueBase(g, W, H) {
    g.clearRect(0, 0, W, H);
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#dec07c');
    gr.addColorStop(0.48, '#be9548');
    gr.addColorStop(1, '#8c6626');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    // Subtle horizontal brushed-brass hairline sheen
    g.fillStyle = 'rgba(255, 246, 218, 0.09)';
    for (let y = 6; y < H; y += 6) g.fillRect(0, y, W, 1.5);
    // Carved dark walnut outer recess + double classical Song border with corner notches
    g.strokeStyle = 'rgba(42, 25, 8, 0.78)';
    g.lineWidth = 6;
    g.strokeRect(8, 8, W - 16, H - 16);
    g.strokeStyle = 'rgba(255, 242, 204, 0.55)';
    g.lineWidth = 2;
    g.strokeRect(16, 16, W - 32, H - 32);
    // Classical corner fretwork accents
    g.strokeStyle = 'rgba(48, 28, 8, 0.62)';
    g.lineWidth = 2.5;
    for (const [cx, cy, sx, sy] of [[18, 18, 1, 1], [W - 18, 18, -1, 1], [18, H - 18, 1, -1], [W - 18, H - 18, -1, -1]]) {
      g.beginPath();
      g.moveTo(cx, cy + sy * 18); g.lineTo(cx + sx * 18, cy + sy * 18); g.lineTo(cx + sx * 18, cy);
      g.stroke();
    }
  }

  let _lastBadgeSig = '';
  aq.setMasterBadge = (badge = null) => {
    if (!badge || (!badge.name && !badge.rankTitle && !badge.bestFishText)) {
      _lastBadgeSig = '';
      aq.masterBadge = null;
      plaque.visible = false;
      pondPlaqueGroup.visible = false;
      return;
    }
    const sig = `${badge.name || ''}|${badge.rankTitle || ''}|${badge.dexCount || ''}|${badge.bestFishText || ''}|${badge.lang || ''}`;
    aq.masterBadge = { ...badge };
    plaque.visible = true;
    pondPlaqueGroup.visible = true;
    if (sig === _lastBadgeSig) return;
    _lastBadgeSig = sig;
    queueAqInit(() => paintMasterBadgeCanvas(badge));
  };

  function paintMasterBadgeCanvas(badge) {
    const W = plaqueC.width, H = plaqueC.height;
    const g = plaqueC.getContext('2d');
    drawPlaqueBase(g, W, H);
    const en = badge.lang === 'en';

    // Carved cinnabar vermilion estate seal on the left
    const sx = 38, sy = 40, ss = 112;
    g.save();
    g.fillStyle = '#ab2b1f';
    g.fillRect(sx, sy, ss, ss);
    g.strokeStyle = 'rgba(252, 242, 224, 0.9)';
    g.lineWidth = 3;
    g.strokeRect(sx + 7, sy + 7, ss - 14, ss - 14);
    g.fillStyle = '#fbf2e2';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (en) {
      g.font = '700 18px "Noto Serif SC", Georgia, serif';
      g.fillText('ESTATE', sx + ss * 0.5, sy + ss * 0.36);
      g.fillText('HONOR', sx + ss * 0.5, sy + ss * 0.66);
    } else {
      g.font = '700 34px "Ma Shan Zheng", "Noto Serif SC", "Songti SC", serif';
      g.fillText('院', sx + ss * 0.70, sy + ss * 0.33);
      g.fillText('主', sx + ss * 0.70, sy + ss * 0.70);
      g.fillText('雅', sx + ss * 0.30, sy + ss * 0.33);
      g.fillText('藏', sx + ss * 0.30, sy + ss * 0.70);
    }
    g.restore();

    const textCx = Math.round((sx + ss + W - 28) * 0.5);
    const maxW = W - (sx + ss) - 52;
    const ownerStr = String(badge.name || (en ? 'Estate Master' : '雅苑主人')).trim();
    const rankStr = badge.rankTitle ? String(badge.rankTitle).trim() : '';
    const headLine = rankStr ? `${ownerStr}  ·  ${rankStr}` : ownerStr;

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let fsTop = 44;
    do {
      g.font = `700 ${fsTop}px "Noto Serif SC", "Songti SC", Georgia, serif`;
      fsTop -= 2;
    } while (g.measureText(headLine).width > maxW && fsTop > 20);
    g.fillStyle = 'rgba(255, 246, 220, 0.55)';
    g.fillText(headLine, textCx, 69.5);
    g.fillStyle = '#241605';
    g.fillText(headLine, textCx, 68);

    // Subtle divider rule
    g.strokeStyle = 'rgba(54, 33, 8, 0.42)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(sx + ss + 26, 105);
    g.lineTo(W - 42, 105);
    g.stroke();

    const dexRaw = badge.dexCount != null ? String(badge.dexCount) : '-';
    const bestRaw = badge.bestFishText ? String(badge.bestFishText) : (en ? 'Awaiting Trophy' : '虚位以待');
    const subLine = en
      ? `Dex ${dexRaw}   ·   Crown Record: ${bestRaw}`
      : `图鉴 ${dexRaw}   ·   镇馆纪录：${bestRaw}`;
    let fsSub = 27;
    do {
      g.font = `600 ${fsSub}px "Noto Serif SC", "Songti SC", "Inter", serif`;
      fsSub -= 1.5;
    } while (g.measureText(subLine).width > maxW && fsSub > 15);
    g.fillStyle = '#362109';
    g.fillText(subLine, textCx, 136);
    plaqueT.needsUpdate = true;
  }

  aq.setOwner = (name, meta = null) => {
    if (!name) {
      aq.masterBadge = null;
      plaque.visible = false;
      pondPlaqueGroup.visible = false;
      return;
    }
    if (meta && typeof meta === 'object') {
      aq.setMasterBadge({ name, ...meta });
      return;
    }
    aq.masterBadge = { name: String(name) };
    plaque.visible = true;
    pondPlaqueGroup.visible = true;
    const W = plaqueC.width, H = plaqueC.height;
    const g = plaqueC.getContext('2d');
    drawPlaqueBase(g, W, H);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let fs = 64;
    const text = String(name);
    do {
      g.font = `700 ${fs}px "Noto Serif SC", "Songti SC", Georgia, serif`;
      fs -= 2;
    } while (g.measureText(text).width > W - 88 && fs > 22);
    g.fillStyle = 'rgba(255, 246, 220, 0.55)';
    g.fillText(text, W * 0.5, H * 0.5 + 1.5);
    g.fillStyle = '#241605';
    g.fillText(text, W * 0.5, H * 0.5);
    plaqueT.needsUpdate = true;
  };

  aq.fill = (items = []) => {
    const nextList = Array.isArray(items) ? [...items] : [];
    const grewWhileOpen = _active && nextList.length > _prevItemCount;
    _prevItemCount = nextList.length;
    aq.allItems = nextList;
    if (!aq._waterLocked) autoWaterFallback({ force: false });
    else autoWaterFallback({ force: true });
    applyEnvironment();
    rebuildFishModels();
    if (grewWhileOpen) aq.exciteShiba(0, 0);
  };

  function spread() {
    const n = aq.fish.length;
    const isPond = aq.sceneMode === 'pond';
    const yLo = isPond ? pondFishYLo() : TANK.y + 0.24;
    const yHi = isPond ? pondFishYHi() : TANK.y + TANK.h - 0.13;
    const wallRx = isPond ? POND.rx - 0.14 : TANK.w / 2 - 0.06;
    const wallRz = isPond ? POND.rz - 0.14 : TANK.d / 2 - 0.06;
    const base = Math.random() * 6.28;
    aq.fish.forEach((f, i) => {
      const band = n > 1 ? ((i * 3) % n) / (n - 1) : 0.5;
      f.yb = f.benthic
        ? (isPond ? 0.06 + band * 0.18 : 0.10 + band * 0.34)
        : (isPond ? 0.42 + band * 0.40 : 0.32 + band * 0.58);
      f.lane = (i % 2 ? 0.035 : -0.035);
      f.phase = base + (i / Math.max(1, n)) * Math.PI * 2;
      f.dy = 0; f.dz = 0;
      const halfSafe = f.len * 0.54 + 0.08;
      const latSafe = Math.max(f.size.x, f.size.y) * 0.55;
      const ax = Math.max(0.16, wallRx - halfSafe - latSafe);
      const az = Math.max(0.05, wallRz - halfSafe - latSafe - Math.abs(f.lane) * (isPond ? 2.0 : 1.0));
      f.pos.set(Math.cos(f.phase) * ax, lerp(yLo + latSafe, yHi - latSafe, f.yb), Math.sin(f.phase) * az);
      f.head.set(-Math.sin(f.phase) * ax, 0, Math.cos(f.phase) * az).normalize();
    });
  }

  const C1 = new THREE.Vector3(), C2 = new THREE.Vector3(), D1 = new THREE.Vector3(), D2 = new THREE.Vector3(), R0 = new THREE.Vector3();
  function closest(p1, q1, p2, q2) {
    D1.subVectors(q1, p1); D2.subVectors(q2, p2); R0.subVectors(p1, p2);
    const a = D1.dot(D1), e = D2.dot(D2), f = D2.dot(R0);
    let s1 = 0, t = 0;
    const c = D1.dot(R0), b = D1.dot(D2), den = a * e - b * b;
    s1 = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0;
    t = (b * s1 + f) / e;
    if (t < 0) { t = 0; s1 = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s1 = clamp((b - c) / a, 0, 1); }
    C1.copy(p1).addScaledVector(D1, s1); C2.copy(p2).addScaledVector(D2, t);
    return C1.distanceTo(C2);
  }
  const A1 = new THREE.Vector3(), A2 = new THREE.Vector3(), B1 = new THREE.Vector3(), B2 = new THREE.Vector3(), PUSH = new THREE.Vector3();

  function stepShiba(dt, isPond, livePellets, pelCx, pelCz) {
    if (!aq.shiba) return;
    const kSmooth = 1 - Math.exp(-dt * 6.5);
    if (livePellets > 0) {
      shibaCtrl.focusX = lerp(shibaCtrl.focusX, pelCx, kSmooth);
      shibaCtrl.focusZ = lerp(shibaCtrl.focusZ, pelCz, kSmooth);
      if (shibaCtrl.mode === 'idle' || shibaCtrl.mode === 'return') {
        aq.exciteShiba(pelCx, pelCz);
      }
    } else if (aq.focused && aq.fish.includes(aq.focused)) {
      shibaCtrl.focusX = lerp(shibaCtrl.focusX, aq.focused.pos.x, kSmooth);
      shibaCtrl.focusZ = lerp(shibaCtrl.focusZ, aq.focused.pos.z, kSmooth);
    }

    let wantTrot = 0, wantExcite = 0.10, wantPerk = 0.25, wantTilt = 0, wantYaw = 0, wantPitch = 0, wantPant = 0.16;

    if (isPond) {
      if (shibaCtrl.mode === 'approach') {
        shibaCtrl.timer -= dt;
        const diffA = shibaCtrl.goalAng - shibaCtrl.curAng;
        const stepA = clamp(diffA, -dt * 0.58, dt * 0.58);
        shibaCtrl.curAng += stepA;
        shibaCtrl.curRadMul = lerp(shibaCtrl.curRadMul, shibaCtrl.goalRadMul, kSmooth);
        const dirSign = diffA >= 0 ? 1 : -1;
        const tx = -Math.sin(shibaCtrl.curAng) * SHIBA_RX * dirSign;
        const tz = Math.cos(shibaCtrl.curAng) * SHIBA_RZ * dirSign;
        const travelYaw = Math.atan2(tx, tz);
        shibaCtrl.yaw += angleDiff(travelYaw, shibaCtrl.yaw) * (1 - Math.exp(-dt * 9.0));
        shibaMood.stepPhase += dt * 23.0;
        wantTrot = 1.0;
        wantExcite = 0.95;
        wantPerk = 1.0;
        wantTilt = 0.25 * shibaCtrl.tiltSign;
        wantPitch = 0.12;
        wantPant = 0.28;
        if (Math.abs(diffA) < 0.022 || shibaCtrl.timer <= 0) {
          shibaCtrl.mode = 'peer';
          shibaCtrl.timer = 3.8;
        }
      } else if (shibaCtrl.mode === 'peer') {
        shibaCtrl.timer -= dt;
        const sx = Math.cos(shibaCtrl.curAng) * SHIBA_RX * shibaCtrl.curRadMul;
        const sz = Math.sin(shibaCtrl.curAng) * SHIBA_RZ * shibaCtrl.curRadMul;
        const waterYaw = Math.atan2(shibaCtrl.focusX - sx, shibaCtrl.focusZ - sz);
        shibaCtrl.yaw += angleDiff(waterYaw, shibaCtrl.yaw) * (1 - Math.exp(-dt * 6.5));
        wantTrot = 0;
        wantExcite = 1.0;
        wantPerk = 1.0;
        wantTilt = Math.sin(aq.t * 2.4) * 0.88 * shibaCtrl.tiltSign;
        wantYaw = clamp(angleDiff(waterYaw, shibaCtrl.yaw), -0.52, 0.52);
        wantPitch = 0.28;
        wantPant = 0.35;
        if (shibaCtrl.timer <= 0) {
          shibaCtrl.mode = 'pant';
          shibaCtrl.timer = 3.5;
        }
      } else if (shibaCtrl.mode === 'pant') {
        shibaCtrl.timer -= dt;
        const sx = Math.cos(shibaCtrl.curAng) * SHIBA_RX * shibaCtrl.curRadMul;
        const sz = Math.sin(shibaCtrl.curAng) * SHIBA_RZ * shibaCtrl.curRadMul;
        // Turn warmly toward a welcoming 3/4 angle between the pond and the player while panting happily
        const camYaw = Math.atan2(camera.position.x - sx, camera.position.z - sz);
        shibaCtrl.yaw += angleDiff(camYaw + 0.32, shibaCtrl.yaw) * (1 - Math.exp(-dt * 5.2));
        wantTrot = 0;
        wantExcite = 0.44;
        wantPerk = 0.72;
        wantTilt = 0.36 * shibaCtrl.tiltSign;
        wantYaw = 0.12 * Math.sin(aq.t * 1.6);
        wantPitch = -0.06;
        wantPant = 1.0;
        if (shibaCtrl.timer <= 0) {
          shibaCtrl.mode = 'return';
          shibaCtrl.goalAng = SHIBA_HOME_ANG;
          shibaCtrl.goalRadMul = 1.03;
          shibaCtrl.timer = 3.2;
        }
      } else if (shibaCtrl.mode === 'return') {
        shibaCtrl.timer -= dt;
        const diffA = SHIBA_HOME_ANG - shibaCtrl.curAng;
        const stepA = clamp(diffA, -dt * 0.42, dt * 0.42);
        shibaCtrl.curAng += stepA;
        shibaCtrl.curRadMul = lerp(shibaCtrl.curRadMul, 1.03, kSmooth);
        const dirSign = diffA >= 0 ? 1 : -1;
        const tx = -Math.sin(shibaCtrl.curAng) * SHIBA_RX * dirSign;
        const tz = Math.cos(shibaCtrl.curAng) * SHIBA_RZ * dirSign;
        const travelYaw = Math.atan2(tx, tz);
        shibaCtrl.yaw += angleDiff(travelYaw, shibaCtrl.yaw) * (1 - Math.exp(-dt * 8.0));
        shibaMood.stepPhase += dt * 18.5;
        wantTrot = 0.84;
        wantExcite = 0.42;
        wantPerk = 0.55;
        wantPant = 0.52;
        if (Math.abs(diffA) < 0.022 || shibaCtrl.timer <= 0) {
          shibaCtrl.curAng = SHIBA_HOME_ANG;
          shibaCtrl.curRadMul = 1.03;
          shibaCtrl.mode = 'idle';
        }
      } else {
        shibaCtrl.yaw += angleDiff(1.18, shibaCtrl.yaw) * (1 - Math.exp(-dt * 4.5));
        wantPerk = 0.30 + 0.20 * Math.max(0, Math.sin(aq.t * 0.7));
        wantPant = 0.20;
      }

      const sx = Math.cos(shibaCtrl.curAng) * SHIBA_RX * shibaCtrl.curRadMul;
      const sz = Math.sin(shibaCtrl.curAng) * SHIBA_RZ * shibaCtrl.curRadMul;
      aq.shiba.group.position.set(sx, PET_PATIO_Y, sz);
      aq.shiba.group.rotation.y = shibaCtrl.yaw;
    } else {
      // Indoor gallery companion: perks up, tilts head & wags tail toward the giant tank on feeding/focus
      if (shibaCtrl.mode === 'peer') {
        shibaCtrl.timer -= dt;
        wantExcite = 0.92;
        wantPerk = 1.0;
        wantTilt = Math.sin(aq.t * 2.3) * 0.8 * shibaCtrl.tiltSign;
        wantYaw = 0.24;
        wantPitch = -0.14;
        wantPant = 0.65;
        if (shibaCtrl.timer <= 0) shibaCtrl.mode = 'idle';
      }
    }

    const blend = 1 - Math.exp(-dt * 8.0);
    shibaMood.trot = lerp(shibaMood.trot, wantTrot, blend);
    shibaMood.excite = lerp(shibaMood.excite, wantExcite, blend);
    shibaMood.perk = lerp(shibaMood.perk, wantPerk, blend);
    shibaMood.tilt = lerp(shibaMood.tilt, wantTilt, blend);
    shibaMood.lookYaw = lerp(shibaMood.lookYaw, wantYaw, blend);
    shibaMood.lookPitch = lerp(shibaMood.lookPitch, wantPitch, blend);
    shibaMood.pant = lerp(shibaMood.pant, wantPant, blend);
    aq.shiba.animate(aq.t, shibaMood);
  }

  const ray = new THREE.Raycaster();

  aq.update = (dt, inp) => {
    aq.t += dt;
    uAqTime.value = aq.t;
    runAqInitBudget(8);
    if (pendingShibaSpawn || pendingFishSpawnQueue.length || pendingLookWarmQueue.length || _needShadowFinalize) flushPendingAqSpawns();
    if (aq.sceneMode === 'tank') lockTankEnvironment();
    const pr = engine.renderer && engine.renderer.getPixelRatio ? engine.renderer.getPixelRatio() : 1;
    uPixScale.value = Math.max(320, engine.height * pr);
    const isPond = aq.sceneMode === 'pond';

    if (_feedClickCool > 0) _feedClickCool = Math.max(0, _feedClickCool - dt);
    if (inp) {
      if (inp.pressed) _ptrDrag = 0;
      if (inp.down) {
        _ptrDrag += Math.hypot(inp.dx || 0, inp.dy || 0);
        walkIn.active = false;
        const yawLim = isPond ? 2.4 : 0.92;
        aq.yaw = clamp(aq.yaw - inp.dx * 0.004, -yawLim, yawLim);
        aq.pitch = clamp(aq.pitch + inp.dy * 0.003, isPond ? 0.16 : -0.14, isPond ? 1.05 : 0.52);
      }
      if (Math.abs(inp.wheel) > 0.001) walkIn.active = false;
      aq.dist = clamp(aq.dist + inp.wheel * 0.24, isPond ? 2.8 : 2.4, isPond ? 9.2 : 7.4);
      if (inp.released && _ptrDrag < 14 && _feedClickCool <= 0 && Number.isFinite(inp.nx + inp.ny)) {
        const surfYClick = isPond ? POND.yTop - 0.025 : TANK.y + TANK.h - 0.082;
        ray.setFromCamera(_pickVec2.set(inp.nx, inp.ny), camera);
        let overFish = false;
        for (const f of aq.fish) {
          if (ray.ray.distanceToPoint(f.pos) < Math.max(0.12, f.size.z * 0.55)) { overFish = true; break; }
        }
        if (!overFish) {
          _feedPlane.set(V0.set(0, 1, 0), -surfYClick);
          if (ray.ray.intersectPlane(_feedPlane, _feedHit)) {
            const [hx, hz] = clampFeedXZ(_feedHit.x, _feedHit.z, isPond);
            let onWater = false;
            if (isPond) {
              const q = (hx * hx) / (POND.rx * POND.rx) + (hz * hz) / (POND.rz * POND.rz);
              onWater = q <= 1.02;
            } else {
              onWater = Math.abs(hx) <= TANK.w * 0.5 - 0.04 && Math.abs(hz) <= TANK.d * 0.5 - 0.04;
            }
            if (onWater) {
              _feedClickCool = 0.42;
              aq.feed(hx, hz);
            }
          }
        }
      }
    }
    if (_zenMode && !(inp && inp.down) && !walkIn.active) {
      const yawLim = isPond ? 2.4 : 0.72;
      if (isPond) {
        aq.yaw = ((aq.yaw + dt * 0.065 + Math.PI) % (Math.PI * 2)) - Math.PI;
        aq.yaw = clamp(aq.yaw, -yawLim, yawLim);
      } else {
        aq.yaw = Math.sin(aq.t * 0.14) * 0.42;
      }
    }

    if (feedFrenzyLeft > 0) {
      feedFrenzyLeft = Math.max(0, feedFrenzyLeft - dt);
    }
    if (feedRippleMesh.visible) {
      feedRippleUniforms.uAge.value += dt;
      if (feedRippleUniforms.uAge.value > 1.8) {
        feedRippleMesh.visible = false;
      }
    }

    let rippleDirty = false;
    for (let ri = 0; ri < RIPPLE_MAX; ri++) {
      const r = tinyRipples[ri];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= 0.72) { r.active = false; }
      writeRippleMatrix(ri);
      rippleDirty = true;
    }
    if (rippleDirty) tinyRippleMesh.instanceMatrix.needsUpdate = true;

    // Stokes viscous settling pellets + live centroid for Shiba gaze & fish intercept
    const floorY = isPond ? pondFeedFloorY() : TANK.y + 0.18;
    const surfTopY = isPond ? POND.yTop - 0.03 : TANK.y + TANK.h - 0.085;
    const pelletSurfY = isPond ? POND.yTop - 0.025 : TANK.y + TANK.h - 0.082;
    let livePellets = 0, pelSumX = 0, pelSumY = 0, pelSumZ = 0;
    let pelletDirty = false;
    for (const p of pellets) {
      if (!p.active) continue;
      p.life -= dt;
      p.rx += p.spinX * dt;
      p.ry += p.spinY * dt;
      p.rz += p.spinZ * dt;
      if (!p.wet) {
        p.vy -= 9.2 * dt;
        p.pos.x += p.vx * dt;
        p.pos.z += p.vz * dt;
        p.pos.y += p.vy * dt;
        if (p.pos.y <= pelletSurfY) {
          p.pos.y = pelletSurfY;
          p.wet = true;
          p.vy = Math.max(p.vy, -p.vSettle * 1.85);
          spawnTinyRipple(p.pos.x, pelletSurfY + 0.004, p.pos.z, isPond ? 0.36 : 0.24);
        }
      } else {
        const stokesK = 1 - Math.exp(-dt * 11.0);
        p.vy += (-p.vSettle - p.vy) * stokesK;
        p.pos.x += (Math.sin(aq.t * 2.55 + p.phase) * 0.034 + p.vx * 0.22) * dt;
        p.pos.z += (Math.cos(aq.t * 2.12 + p.phase * 1.17) * 0.028 + p.vz * 0.22) * dt;
        p.pos.y += p.vy * dt;
        const vanishY = floorY + 0.050;
        if (p.pos.y <= vanishY) {
          p.fade = clamp((p.pos.y - (floorY + 0.012)) / 0.038, 0, 1);
          p.pos.y = Math.max(p.pos.y, floorY + 0.014);
        }
      }
      if (isPond) {
        const mx = POND.rx * 0.78, mz = POND.rz * 0.78;
        const q = (p.pos.x * p.pos.x) / (mx * mx) + (p.pos.z * p.pos.z) / (mz * mz);
        if (q > 1) {
          const k = 1 / Math.sqrt(q);
          p.pos.x *= k;
          p.pos.z *= k;
        }
      } else {
        p.pos.x = clamp(p.pos.x, -TANK.w * 0.5 + 0.10, TANK.w * 0.5 - 0.10);
        p.pos.z = clamp(p.pos.z, -TANK.d * 0.5 + 0.10, TANK.d * 0.5 - 0.10);
      }
      if (p.life <= 0 || p.fade < 0.045) {
        p.active = false;
        p.fade = 0;
        writePelletMatrix(p.idx);
        pelletDirty = true;
        continue;
      }
      writePelletMatrix(p.idx);
      pelletDirty = true;
      pelSumX += p.pos.x;
      pelSumY += p.pos.y;
      pelSumZ += p.pos.z;
      livePellets++;
    }
    if (pelletDirty) pelletMesh.instanceMatrix.needsUpdate = true;
    const pelCx = livePellets > 0 ? pelSumX / livePellets : feedCenterX;
    const pelCy = livePellets > 0 ? pelSumY / livePellets : (surfTopY - 0.14);
    const pelCz = livePellets > 0 ? pelSumZ / livePellets : feedCenterZ;
    const frenzyEnv = clamp(feedFrenzyLeft / 1.15, 0, 1);

    // Tightened inner stone/glass & vertical depth bounds so fish snouts/tails never clip walls or coral/stone!
    const yLo = isPond ? pondFishYLo() : TANK.y + 0.23;
    const yHi = isPond ? pondFishYHi() : TANK.y + TANK.h - 0.13;
    const wallRx = isPond ? POND.rx - 0.14 : TANK.w / 2 - 0.06;
    const wallRz = isPond ? POND.rz - 0.14 : TANK.d / 2 - 0.06;
    const lapRate = isPond ? LAP_POND : LAP_TANK;
    const detectRange = isPond ? 2.45 : 1.95;

    for (const f of aq.fish) {
      const halfSafe = f.len * 0.54 + 0.08 + (f.shell ? 0.025 : 0);
      const latSafe = Math.max(f.size.x, f.size.y) * 0.55 + f.len * 0.07;
      const laneOff = f.lane * (isPond ? 1.8 : 0.8);
      const ax = Math.max(0.18, wallRx - halfSafe - latSafe);
      const az = Math.max(0.05, wallRz - halfSafe - latSafe - Math.abs(laneOff));

      // Steer toward the nearest falling pellet; gulp & consume within 0.12 m
      let bestPellet = null, bestScore = detectRange, bestDist = detectRange;
      if (livePellets > 0) {
        for (let pi = 0; pi < pellets.length; pi++) {
          const p = pellets[pi];
          if (!p.active) continue;
          const d = f.pos.distanceTo(p.pos);
          const score = d - (p.pos.y - floorY) * 0.22 + (((pi + f.k) % 4 === 0) ? -0.10 : 0);
          if (d < detectRange && score < bestScore) {
            bestScore = score;
            bestDist = d;
            bestPellet = p;
          }
        }
      }
      f._gapePulse = Math.max(0, (f._gapePulse || 0) - dt * 3.4);
      if (bestPellet && bestDist < 0.28) {
        f._gapePulse = Math.max(f._gapePulse, 0.55 + 0.45 * (1 - bestDist / 0.28));
      }

      if (bestPellet && bestPellet.active) {
        V1.subVectors(bestPellet.pos, f.pos);
        const distP = V1.length();
        if (distP < GULP_RANGE) {
          bestPellet.active = false;
          bestPellet.fade = 0;
          writePelletMatrix(bestPellet.idx);
          pelletMesh.instanceMatrix.needsUpdate = true;
          livePellets = Math.max(0, livePellets - 1);
          f.happyUntil = aq.t + 1.45;
          f._gapePulse = 1;
          f.phase += 0.12;
        } else {
          V1.normalize();
          f.head.lerp(V1, 1 - Math.exp(-dt * 6.2)).normalize();
          const chaseSpd = (0.50 + f.speed * 1.15) * (0.75 + 0.45 * frenzyEnv);
          f.pos.addScaledVector(f.head, dt * chaseSpd);
          f.dy = clamp(f.pos.y - (yLo + f.yb * (yHi - yLo)), -0.32, 0.36);
        }
      } else if (feedFrenzyLeft > 0 && f.pos.distanceTo(V0.set(pelCx, pelCy, pelCz)) < detectRange) {
        // Swirl joyfully upward & inward around the top-center feeding plume for the full 5.5s window
        const swirlA = aq.t * 1.55 + f.k * 1.35;
        const swirlR = (isPond ? 0.28 : 0.20) + (f.k % 3) * 0.08;
        V0.set(
          pelCx + Math.cos(swirlA) * swirlR,
          clamp(pelCy + 0.06 + Math.sin(swirlA * 0.8) * 0.05, yLo + latSafe, yHi - latSafe),
          pelCz + Math.sin(swirlA) * swirlR * 0.72
        );
        V1.subVectors(V0, f.pos);
        if (V1.lengthSq() > 1e-5) {
          V1.normalize();
          f.head.lerp(V1, 1 - Math.exp(-dt * 5.2)).normalize();
          f.pos.addScaledVector(f.head, dt * (0.38 + f.speed * 0.85) * frenzyEnv);
          f.dy = clamp(f.pos.y - (yLo + f.yb * (yHi - yLo)), -0.30, 0.34);
        }
      } else {
        f.phase += dt * lapRate * (1 + 0.10 * Math.sin(aq.t * 0.33 + f.wob));
        const th = f.phase;
        const ySpan = Math.max(0.04, yHi - yLo - 2 * latSafe);
        const ybase = yLo + latSafe + f.yb * ySpan;
        const tx = Math.cos(th) * ax;
        const tz = laneOff + Math.sin(th) * az;
        const ty = ybase + Math.sin(f.phase * 1.3 + f.wob) * 0.025 + f.dy;
        V1.set(-Math.sin(th) * ax, 0, Math.cos(th) * az).normalize();
        f.head.lerp(V1, 1 - Math.exp(-dt * 5)).normalize();
        f.pos.lerp(V0.set(tx, ty, tz), 1 - Math.exp(-dt * 4.2));
      }
      f._wantNip = !!(bestPellet && bestScore < 0.28);
    }

    const keepIn = (f) => {
      const halfSafe = f.len * 0.54 + 0.08 + (f.shell ? 0.025 : 0);
      const latSafe = Math.max(f.size.x, f.size.y) * 0.56 + f.len * 0.07;
      if (isPond) {
        // 1) Center safe ellipse accounting for full fish half-length (len * 0.54 + 0.08)
        const mx = Math.max(0.18, POND.rx - 0.12 - halfSafe);
        const mz = Math.max(0.14, POND.rz - 0.12 - halfSafe);
        const q = (f.pos.x * f.pos.x) / (mx * mx) + (f.pos.z * f.pos.z) / (mz * mz);
        if (q > 1) {
          const inv = 1 / Math.sqrt(q);
          f.pos.x *= inv;
          f.pos.z *= inv;
        }
        // 2) Exact snout & tail-tip check against inner stone bevel so oriented body never grazes rim
        const erx = Math.max(0.35, wallRx - latSafe);
        const erz = Math.max(0.30, wallRz - latSafe);
        for (const sgn of [1, -1]) {
          const ex = f.pos.x + f.head.x * halfSafe * sgn;
          const ez = f.pos.z + f.head.z * halfSafe * sgn;
          const qe = (ex * ex) / (erx * erx) + (ez * ez) / (erz * erz);
          if (qe > 1) {
            const k = 1 / Math.sqrt(qe);
            f.pos.x -= ex * (1 - k);
            f.pos.z -= ez * (1 - k);
            if (sgn > 0) {
              // Gently steer snout tangent along the stone curve
              V1.set(-ez / erz, 0, ex / erx);
              if (V1.dot(f.head) < 0) V1.negate();
              if (V1.lengthSq() > 1e-6) f.head.lerp(V1.normalize(), 0.25).normalize();
            }
          }
        }
      } else {
        const ex = Math.abs(f.head.x) * halfSafe + latSafe;
        const ez = Math.abs(f.head.z) * halfSafe + latSafe;
        const limX = Math.max(0, wallXSafe(wallRx, ex));
        const limZ = Math.max(0, wallXSafe(wallRz, ez));
        f.pos.x = clamp(f.pos.x, -limX, limX);
        f.pos.z = clamp(f.pos.z, -limZ, limZ);
      }
      const vertSafe = f.size.y * 0.56 + Math.abs(f.head.y * 0.4) * halfSafe + 0.025;
      const minY = yLo + vertSafe, maxY = yHi - vertSafe;
      f.pos.y = minY < maxY ? clamp(f.pos.y, minY, maxY) : (yLo + yHi) * 0.5;
    };

    aq.fish.forEach(keepIn);
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 0; i < aq.fish.length; i++) {
        const a = aq.fish[i];
        A1.copy(a.pos).addScaledVector(a.head, a.len * 0.46); A2.copy(a.pos).addScaledVector(a.head, -a.len * 0.46);
        for (let j = i + 1; j < aq.fish.length; j++) {
          const b = aq.fish[j];
          B1.copy(b.pos).addScaledVector(b.head, b.len * 0.46); B2.copy(b.pos).addScaledVector(b.head, -b.len * 0.46);
          const need = Math.max(a.size.x, a.size.y) / 2 + Math.max(b.size.x, b.size.y) / 2 + 0.02;
          const d = closest(A1, A2, B1, B2);
          if (d >= need) continue;
          PUSH.subVectors(C1, C2); PUSH.x *= 0.5;
          if (PUSH.lengthSq() < 1e-8) PUSH.set(0, a.yb >= b.yb ? 1 : -1, 0);
          PUSH.y *= 1.8; PUSH.normalize().multiplyScalar((need - d) / 2 + 0.002);
          a.pos.add(PUSH); a.dy += PUSH.y * 0.4; a.dz += PUSH.z * 0.4;
          b.pos.sub(PUSH); b.dy -= PUSH.y * 0.4; b.dz -= PUSH.z * 0.4;
          keepIn(a); keepIn(b);
        }
      }
    }

    for (const f of aq.fish) {
      f.dy *= 1 - Math.min(1, dt * (feedFrenzyLeft > 0 ? 0.16 : 0.45));
      f.dz *= 1 - Math.min(1, dt * 0.35);
      const g = f.model.group;
      const pitchFollow = lerp(0.40, 0.78, frenzyEnv);
      g.position.copy(f.pos).sub(V0.copy(f.mid));
      g.lookAt(g.position.x + f.head.x, g.position.y + f.head.y * pitchFollow, g.position.z + f.head.z);
      g.position.copy(f.pos).sub(V0.copy(f.mid).applyQuaternion(g.quaternion));
      const turning = 1 - Math.abs(f.head.x);
      const happyBurst = f.happyUntil > aq.t ? 0.72 : 0;
      const wagBoost = frenzyEnv * (0.95 + happyBurst) + happyBurst * 0.55;
      const wagBend = (frenzyEnv * 0.15 + happyBurst * 0.18) * Math.sin(aq.t * 10.5 + f.wob);
      f.model.animate(aq.t + f.wob, {
        speed: 0.65 + turning * 0.72 + wagBoost,
        bend: turning * 0.20 * Math.sign(Math.sin(f.phase)) + wagBend,
        gape: Math.max(frenzyEnv * (f._wantNip ? 0.42 : 0.12), f._gapePulse || 0)
      });
      if (f.shell) {
        f.shell.quaternion.copy(g.quaternion);
        f.shell.position.copy(f.pos);
      }
    }

    // Camera framing + gentle 1.0s first-person stroll toward the pond/tank edge
    const tall = engine.height > engine.width * 1.05;
    const vis = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    let useDist = aq.dist;
    if (aq.focused && aq.fish.includes(aq.focused)) {
      desiredTarget.copy(aq.focused.pos);
      if (!tall) desiredTarget.x += 0.22;
      useDist = clamp(aq.focused.L * 3.2 + 0.85, 1.15, 2.4);
    } else if (isPond) {
      useDist = tall ? Math.max(aq.dist, 6.45) : aq.dist;
      desiredTarget.set(tall ? 0 : 0.86, POND.yTop - 0.10, -0.08);
    } else {
      useDist = tall ? Math.max(aq.dist, (TANK.w + 0.38) / Math.max(0.25, vis * engine.width / Math.max(1, engine.height))) : aq.dist;
      if (tall) desiredTarget.set(0, TANK.y + TANK.h + 0.06 - 0.36 * vis * useDist, 0);
      else desiredTarget.set(0.95, TANK.y + TANK.h * 0.46, 0);
    }

    if (walkIn.snap) {
      camTarget.copy(desiredTarget);
      walkIn.snap = false;
    } else {
      camTarget.lerp(desiredTarget, 1 - Math.exp(-dt * 5.5));
    }

    let walkDistOff = 0, walkPitchOff = 0, walkYawOff = 0, bobY = 0, bobX = 0;
    if (walkIn.active && !aq.focused) {
      walkIn.elapsed += Math.min(dt, 0.06);
      const u = clamp(walkIn.elapsed / walkIn.duration, 0, 1);
      if (u >= 1) walkIn.active = false;
      const env = Math.pow(1 - u, 3);
      walkDistOff = (isPond ? 1.55 : 1.20) * env;
      walkPitchOff = (isPond ? -0.18 : 0.06) * env;
      walkYawOff = -0.12 * env;
      const stride = Math.sin(u * Math.PI * 4) * (1 - u);
      bobY = Math.abs(stride) * 0.032;
      bobX = stride * 0.016;
    }

    const effYaw = aq.yaw + walkYawOff;
    const effPitch = clamp(aq.pitch + walkPitchOff, -0.25, 1.15);
    const effDist = useDist + walkDistOff;
    const horizDist = Math.cos(effPitch) * effDist;
    camera.position.set(
      camTarget.x + Math.sin(effYaw) * horizDist + bobX,
      camTarget.y + Math.sin(effPitch) * effDist + bobY,
      camTarget.z + Math.cos(effYaw) * horizDist
    );
    camera.lookAt(camTarget);
    camera.aspect = engine.width / engine.height;
    camera.updateProjectionMatrix();

    stepShiba(dt, isPond, livePellets, pelCx, pelCz);

    if (!isPond) {
      const meniscusY = TANK.y + TANK.h - 0.072;
      for (let i = 0; i < BN; i++) {
        const b = B[i];
        const omega = Math.PI * 2 * b.stFreq;
        const helix = Math.sin(aq.t * omega + b.phase);
        const helixC = Math.cos(aq.t * omega * 0.93 + b.phase);
        b.x = b.x0 + helix * b.helixR + Math.sin(aq.t * 0.55 + b.y * 2.1) * 0.006;
        b.z = b.z0 + helixC * b.helixR * 0.82;
        const nextY = b.y + b.v * dt;
        if (nextY >= meniscusY - 0.005) {
          b.pop += dt;
          b.y = meniscusY - 0.002;
          const popU = clamp(b.pop / 0.085, 0, 1);
          bpos[i * 3] = b.x;
          bpos[i * 3 + 1] = b.y;
          bpos[i * 3 + 2] = b.z;
          bmeta[i * 2] = b.sz * (1.0 + 1.55 * popU);
          bmeta[i * 2 + 1] = (1 - popU) * (1 - popU) * 0.90;
          if (b.pop >= 0.085) {
            b.y = TANK.y + 0.072 + rand(0, 0.016);
            b.x = b.x0 + rand(-0.012, 0.012);
            b.z = b.z0 + rand(-0.010, 0.010);
            b.pop = 0;
            b.phase = Math.random() * 6.283;
          }
        } else {
          b.pop = 0;
          b.y = nextY;
          bpos[i * 3] = b.x;
          bpos[i * 3 + 1] = b.y;
          bpos[i * 3 + 2] = b.z;
          bmeta[i * 2] = b.sz;
          bmeta[i * 2 + 1] = 0.88;
        }
      }
      bGeo.attributes.position.needsUpdate = true;
      bGeo.attributes.aMeta.needsUpdate = true;
      tankSurface.material.normalMap.offset.set(aq.t * 0.02, aq.t * 0.015);
    } else {
      const meniscusY = POND.yTop - 0.018;
      for (let i = 0; i < PBN; i++) {
        const b = PB[i];
        const omega = Math.PI * 2 * b.stFreq;
        const helix = Math.sin(aq.t * omega + b.phase);
        const helixC = Math.cos(aq.t * omega * 0.91 + b.phase);
        b.x = b.x0 + helix * b.helixR;
        b.z = b.z0 + helixC * b.helixR * 0.78;
        const nextY = b.y + b.v * dt;
        if (nextY >= meniscusY - 0.004) {
          b.pop += dt;
          b.y = meniscusY - 0.002;
          const popU = clamp(b.pop / 0.08, 0, 1);
          pbpos[i * 3] = b.x;
          pbpos[i * 3 + 1] = b.y;
          pbpos[i * 3 + 2] = b.z;
          pbmeta[i * 2] = b.sz * (1.0 + 1.7 * popU);
          pbmeta[i * 2 + 1] = (1 - popU) * (1 - popU) * 0.86;
          if (b.pop >= 0.08) {
            const src = b.src;
            b.x0 = src.x + rand(-0.055, 0.055);
            b.z0 = src.z + rand(-0.055, 0.055);
            b.x = b.x0;
            b.z = b.z0;
            b.y = src.y + rand(0, 0.04);
            b.pop = 0;
            b.phase = Math.random() * 6.283;
          }
        } else {
          b.pop = 0;
          b.y = nextY;
          pbpos[i * 3] = b.x;
          pbpos[i * 3 + 1] = b.y;
          pbpos[i * 3 + 2] = b.z;
          pbmeta[i * 2] = b.sz;
          pbmeta[i * 2 + 1] = 0.82;
        }
      }
      pbGeo.attributes.position.needsUpdate = true;
      pbGeo.attributes.aMeta.needsUpdate = true;
      pondSurface.material.normalMap.offset.set(aq.t * 0.016, -aq.t * 0.012);
    }

    // Update #1 Champion Trophy Crown Aura (golden-jade caustic halo ring + rising micro-gold sparkle trail)
    const champ = pickChampionFish();
    if (champ && aq.fish.includes(champ)) {
      champAuraGroup.visible = true;
      const minHaloY = isPond ? (POND.yTop - POND.depth + 0.06) : (TANK.y + 0.068);
      const haloY = clamp(champ.pos.y - champ.size.y * 0.44 - 0.018, minHaloY, surfTopY - 0.025);
      champHaloMesh.position.set(champ.pos.x, haloY, champ.pos.z);
      const haloScale = clamp(champ.len * 1.72, 0.38, 0.96);
      champHaloMesh.scale.set(haloScale, 1, haloScale);
      champHaloMat.uniforms.uPulse.value = (aq.focused === champ ? 1.24 : 1.0) * (0.90 + 0.10 * Math.sin(aq.t * 2.5));

      for (let i = 0; i < CHAMP_SPARK_N; i++) {
        const s = champSparks[i];
        s.life += dt;
        if (s.life >= s.maxLife || s.y < -50 || s.y > surfTopY - 0.012) {
          s.life = 0;
          s.maxLife = 1.15 + (i % 5) * 0.22;
          const back = ((i % 7) / 6 - 0.15) * champ.len * 0.88;
          const sideSpread = ((((i * 5) % 9) / 8) - 0.5) * Math.max(0.09, champ.size.x * 1.1);
          s.x = champ.pos.x - champ.head.x * back - champ.head.z * sideSpread;
          s.y = clamp(champ.pos.y + (((i % 5) - 2) * 0.024), minHaloY, surfTopY - 0.04);
          s.z = champ.pos.z - champ.head.z * back + champ.head.x * sideSpread;
        } else {
          s.y += s.vy * dt;
          s.x += Math.sin(aq.t * 2.6 + s.phase) * 0.018 * dt - champ.head.x * 0.014 * dt;
          s.z += Math.cos(aq.t * 2.2 + s.phase) * 0.018 * dt - champ.head.z * 0.014 * dt;
        }
        const u = clamp(s.life / s.maxLife, 0, 1);
        const envA = Math.sin(u * Math.PI) * (1 - 0.25 * u);
        champSparkPos[i * 3] = s.x;
        champSparkPos[i * 3 + 1] = s.y;
        champSparkPos[i * 3 + 2] = s.z;
        champSparkMeta[i * 3] = s.sz * (0.85 + 0.35 * envA);
        champSparkMeta[i * 3 + 1] = envA * 0.82;
        champSparkMeta[i * 3 + 2] = s.warm;
      }
      champSparkGeo.attributes.position.needsUpdate = true;
      champSparkGeo.attributes.aSpark.needsUpdate = true;
    } else {
      champAuraGroup.visible = false;
    }

    if (frameWaiters.length) {
      frameWaiters = frameWaiters.filter((fn) => !fn());
    }
  };

  aq.pick = (nx, ny) => {
    ray.setFromCamera(_pickVec2.set(nx, ny), camera);
    let best = null, bd = 1e9;
    for (const f of aq.fish) {
      const d = ray.ray.distanceToPoint(f.pos);
      if (d < f.size.z * 0.55 && d < bd) { bd = d; best = f; }
    }
    return best;
  };

  applyEnvironment();
  if (engine && engine.renderer && typeof engine.renderer.compile === 'function') {
    try {
      const r = engine.renderer;
      const prevRT = r.getRenderTarget();
      try { r.compile(scene, camera); } finally { r.setRenderTarget(prevRT); }
    } catch (_) {}
  }
  return aq;
}

function wallXSafe(wallHalf, fishExtent) {
  return wallHalf > fishExtent ? wallHalf - fishExtent : 0;
}
