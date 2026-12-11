/* Per-spot fish, rig & landing shader + VBO + GPU pipeline warmup.
   When the angler enters a swim (or changes method / quality), its species geometries and
   procedural skin/fin/eye/junk textures are built incrementally in the background, uploaded
   via initTexture(), compiled asynchronously for every render pass (HDR lit scene, PIP,
   planar reflection, lightless WebGLShadowMap depth pass, studio weigh-in scene, and
   lightless RevealPass blur/mix quads), and micro-drawn into 1x1 offscreen render targets
   matching each pass's MSAA sample count so all shared VBOs and driver PSOs are resident
   before the first hook, net scoop, or weigh-in. */

import * as THREE from 'three';
import { bus } from './core_slimshi.js';
import { SPECIES, SPECIALS, JUNK, BAITFISH, SPOTS, tackleFor } from './content_slimshi.js';
import {
  buildFish,
  warmFishLook,
  preloadSpotFishAssets,
  fishAssetWarmStatus
} from './fish_slimshi.js';
import * as customTex from './customtex_slimshi.js';
import { SEAFOOD_LOOKS, getSeafoodTextures } from './seafood_slimshi.js';
import { buildJunk, buildShiba } from './critters_slimshi.js';
import { disposeTree } from './props_slimshi.js';
import { profile, dev } from './profile_slimshi.js';
import { optimizeLiveFishGroup, ensureSnagRing } from './modes_slimshi.js';
import { rodFor } from './gear_slimshi.js';
import { createRod } from './rod_slimshi.js';
import { reelFor } from './reels_slimshi.js';
import { createFloat, createLure, hookBait, hookMesh, splitShot, createLeader } from './tackle_slimshi.js';

const SEAFOOD_POOL_LOOKS = [...new Set([
  ...Object.keys(SEAFOOD_LOOKS),
  ...Object.values(SPECIES)
    .filter((sp) => sp && (sp.seafood || sp.look === 'seafood' || SEAFOOD_LOOKS[sp.look]))
    .map((sp) => (SEAFOOD_LOOKS[sp.look] ? sp.look : (SEAFOOD_LOOKS[sp.id] ? sp.id : sp.look)))
    .filter(Boolean)
])];
const SEAFOOD_LOOK_SET = new Set(SEAFOOD_POOL_LOOKS);
const KNOWN_SPOT_IDS = new Set((SPOTS || []).map((s) => s && s.id).filter(Boolean));

/* Seafood looks that can actually be hooked at a swim (SPECIES.where[spotId] > 0, e.g. prawn ->
   'shrimp' at ditch/reservoir, crab/squid only at harbor/coast). Unknown swims fall back to all.
   Live bait, bucket, aquarium & dev targets are added separately by looksForSpot(). */
function seafoodLooksForSpot(spotId) {
  if (!spotId || !KNOWN_SPOT_IDS.has(spotId)) return SEAFOOD_POOL_LOOKS.slice();
  const out = new Set();
  for (const sp of Object.values(SPECIES)) {
    if (!sp || !sp.look || !SEAFOOD_LOOK_SET.has(sp.look)) continue;
    if (((sp.where && sp.where[spotId]) || 0) > 0) out.add(sp.look);
  }
  return [...out];
}

// Cross-swim LRU fish pool: keep the looks of the last POOL_LRU_SPOTS swims (never evicting the
// active swim's looks), capped at POOL_LRU_MAX_FISH free instances; evicted looks are disposed.
const POOL_LRU_SPOTS = 2;
const POOL_LRU_MAX_FISH = 96;

/* Identity of a draw as the program cache & VBO upload see it: same geometry + material version +
   object flags => already compiled & micro-drawn, no need to compile it again. */
function drawKeyOf(o) {
  const mats = Array.isArray(o.material) ? o.material : [o.material];
  return `${o.geometry ? o.geometry.uuid : '-'}|${mats.map((m) => (m ? `${m.uuid}:${m.version}` : '-')).join(',')}|`
    + `${o.isInstancedMesh ? 1 : 0}${o.isSkinnedMesh ? 1 : 0}${o.isPoints ? 1 : 0}${o.isLine ? 1 : 0}`
    + `${o.receiveShadow ? 1 : 0}${o.castShadow ? 1 : 0}${o.instanceColor ? 1 : 0}`;
}

// Program cache keys (three r160 getParameters) only distinguish "no RT / XR RT" from "any RT":
// MSAA vs flat offscreen RTs compile to identical programs, so a second compile is redundant.
function sameProgramTarget(a, b) {
  return !!(a && b && !a.isXRRenderTarget && !b.isXRRenderTarget);
}

const BIG_FIRST = new Set([
  'bluefin', 'giant', 'marlin', 'yellowtail', 'grouper',
  'blackcarp', 'bighead', 'grasscarp', 'pike', 'catfish', 'salmon',
  'mandarin', 'bass', 'seabass', 'seabream', 'skipjack', 'hairtail',
  ...SEAFOOD_POOL_LOOKS
]);
const TRIPLE_POOL_LOOKS = new Set([
  'bass', 'mandarin', 'culter', 'pike', 'perch', 'crucian',
  'carp', 'grasscarp', 'rainbow', 'browntrout', 'seabass',
  'seabream', 'skipjack', 'yellowtail',
  'bluefin', 'giant', 'marlin', 'blackcarp', 'bighead',
  'grouper', 'catfish', 'salmon', 'snakehead', 'koi', 'goldenkoi',
  ...SEAFOOD_POOL_LOOKS
]);

const ALL_JUNK_KINDS = Object.keys(JUNK);

function shadowSideOf(side) {
  if (side === THREE.FrontSide) return THREE.BackSide;
  if (side === THREE.BackSide) return THREE.FrontSide;
  return THREE.DoubleSide;
}

function collectTexturesFromObject(root, out) {
  if (!root) return;
  const push = (t) => { if (t && t.isTexture && !t.isRenderTargetTexture && !out.includes(t)) out.push(t); };
  root.traverse((o) => {
    const mats = [].concat(o.material || [], o.customDepthMaterial || [], o.customDistanceMaterial || []);
    for (const m of mats) {
      for (const k of Object.keys(m)) push(m[k]);
      const u = m.uniforms || (m.userData && m.userData.u);
      if (u) for (const k of Object.keys(u)) {
        const v = u[k] && u[k].value;
        if (Array.isArray(v)) v.forEach(push); else push(v);
      }
    }
  });
}

function disableFrustumCull(root) {
  if (!root) return root;
  root.traverse((o) => { o.frustumCulled = false; });
  return root;
}

function addBorrowedProxies(targetGroup, sourceRoot, { allowTransmission = true, fallbackInstMat = null, skip = null, onSource = null } = {}) {
  const proxies = [];
  if (!sourceRoot) return proxies;
  sourceRoot.traverse((o) => {
    if (o === sourceRoot || !o.geometry || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => !m || m.visible === false)) return;
    if (!allowTransmission && mats.some((m) => m && m.transmission > 0)) return;
    if (skip && skip(o)) return;
    let proxy = null;
    if (o.isPoints) {
      proxy = new THREE.Points(o.geometry, o.material);
    } else if (o.isLineSegments) {
      proxy = new THREE.LineSegments(o.geometry, o.material);
    } else if (o.isLine) {
      proxy = new THREE.Line(o.geometry, o.material);
    } else if (o.isInstancedMesh) {
      const hasLiveInstances = (o.count ?? 0) > 0 && o.instanceMatrix && o.instanceMatrix.count > 0;
      const instMat = hasLiveInstances ? o.instanceMatrix : fallbackInstMat;
      if (instMat) {
        const im = new THREE.InstancedMesh(o.geometry, o.material, 0);
        im.instanceMatrix = instMat;
        im.instanceColor = (o.instanceColor && o.instanceColor.count > 0) ? o.instanceColor : null;
        im.count = 1;
        im.castShadow = !!o.castShadow;
        im.receiveShadow = !!o.receiveShadow;
        proxy = im;
      }
    } else if (o.isMesh) {
      const m = new THREE.Mesh(o.geometry, o.material);
      m.castShadow = !!o.castShadow;
      m.receiveShadow = !!o.receiveShadow;
      proxy = m;
    }
    if (proxy) {
      proxy.frustumCulled = false;
      targetGroup.add(proxy);
      proxies.push(proxy);
      if (onSource) onSource(o);
    }
  });
  return proxies;
}

function makeUnitGeo() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
  g.userData.shared = true;
  return g;
}

export function createWarmup(game, engine) {
  const { renderer } = engine;
  const warmedLooks = new Set();
  const warmedRevealDraws = new Set();
  const uploadedTex = new WeakSet();

  let rtFlat = null, rtMsaa = null, rtPip = null, rtShadow = null;
  let quadGeo = null, unitGeo = null, unitInstMat = null;

  const microCam = new THREE.PerspectiveCamera(50, 1, 0.01, 100);
  microCam.position.set(0, 0, 2);
  microCam.lookAt(0, 0, 0);
  microCam.layers.enableAll();
  microCam.updateProjectionMatrix();
  microCam.updateMatrixWorld();
  const compileCam = new THREE.PerspectiveCamera(50, 1, 0.03, 6000);
  compileCam.layers.enableAll();
  const savedViewport = new THREE.Vector4();
  const bakeForward = new THREE.Vector3();
  const bakeRight = new THREE.Vector3();
  const bakeUp = new THREE.Vector3();
  const bakeBase = new THREE.Vector3();
  const BAKE_WORLD_UP = new THREE.Vector3(0, 1, 0);

  function buildRenderTargets() {
    if (rtMsaa && rtMsaa !== rtFlat) rtMsaa.dispose();
    if (rtPip && rtPip !== rtFlat) rtPip.dispose();
    if (rtFlat) rtFlat.dispose();
    if (rtShadow) rtShadow.dispose();
    const msaa = (engine.quality && engine.quality.msaa) || 0;
    rtFlat = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    rtMsaa = msaa > 0 ? new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: msaa }) : rtFlat;
    rtPip = rtFlat;
    rtShadow = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  }
  buildRenderTargets();

  function ensureHelpers() {
    if (!quadGeo) {
      quadGeo = new THREE.PlaneGeometry(2, 2);
      quadGeo.userData.shared = true;
    }
    if (!unitGeo) unitGeo = makeUnitGeo();
    if (!unitInstMat) {
      const arr = new Float32Array(16);
      arr[0] = arr[5] = arr[10] = arr[15] = 1;
      unitInstMat = new THREE.InstancedBufferAttribute(arr, 16);
    }
  }

  // Keep compiled materials alive (usedTimes >= 1) for the active swim so Three.js never evicts programs
  let liveMainAnchor = null;
  let liveShadowAnchor = null;
  let liveRevealAnchor = null;
  let activeDrawSession = null;
  let liveBakeTask = null;

  let gen = 0;
  let waitFrames = 0;
  let activeSpotKey = null;
  let spotLooks = [];
  let lookQueue = [];
  let poolQueue = [];
  let texQueue = [];
  let stage = 'idle';
  let lastDevKey = '';
  let revealAuxWarmed = false;
  let scansReadyAtCompile = false;
  let heavyFrameId = -1;
  let heavyFrameMs = 0;
  let activeWarmSpotId = '';
  // LRU bookkeeping: lookId -> spotSeq of the last swim that needed it
  let spotSeq = 0;
  const lookLastSpotSeq = new Map();
  // draw keys (geometry+material+flags) of game.scene objects compiled & micro-drawn by compile-main
  let mainDrawKeys = null;
  // Deferred sibling-method rigs (post-curtain idle frames), with their own epoch & anchor
  let sibEpoch = 0;
  let sibDoneKey = '';
  let sibJob = null;
  let liveSiblingAnchor = null;
  let retiredSiblingAnchor = null;

  const status = {
    spotId: null,
    stage: 'idle',
    ready: false,
    looksTotal: 0,
    looksDone: 0,
    bakeTotal: 0,
    bakeDone: 0,
    warmedCount: 0,
    compiles: 0
  };
  const fishPoolRoot = new THREE.Group();
  fishPoolRoot.visible = false;
  fishPoolRoot.userData.keepHidden = true;
  game.scene.add(fishPoolRoot);
  if (game && game._liveFishPoolMisses == null) game._liveFishPoolMisses = 0;
  const readyPool = new Map();
  const pooledFish = new Map();
  let waitCustomT = 0;
  let waitScansT = 0;

  function warmupProfile() {
    const q = engine.quality || {};
    const gpu = engine.gpuProfile || {};
    return {
      fast: !!q.fastPath,
      includeSpecialPool: true,
      includePoolWarmups: true,
      texUploadsPerTick: gpu.isSoftware ? 1 : q.fastPath ? 3 : 4,
      mainChunk: q.fastPath ? 12 : 6,
      revealBatch: q.fastPath ? 4 : 2,
      settleFrames: q.fastPath ? 1 : 3
    };
  }

  function customTexReady() {
    try {
      const st = customTex.customTexStatus ? customTex.customTexStatus() : null;
      const fishSt = fishAssetWarmStatus ? fishAssetWarmStatus() : null;
      const customReady = !st || st.ready !== false;
      const fishReady = !fishSt || fishSt.ready !== false;
      return customReady && fishReady;
    } catch (_) {
      return true;
    }
  }

  function spotScansReady() {
    const st = game && game.scanWarmStatus;
    return !st || st.ready !== false;
  }

  function activePoolLookIds() {
    const ids = new Set(spotLooks);
    const wProf = warmupProfile();
    if (wProf.includeSpecialPool) {
      ids.add('bluefin');
      ids.add('giant');
    }
    for (const sl of seafoodLooksForSpot(activeWarmSpotId)) ids.add(sl);
    if (dev.nextSpecies && SPECIES[dev.nextSpecies]) ids.add(SPECIES[dev.nextSpecies].look);
    if (profile.devTarget && SPECIES[profile.devTarget.id]) ids.add(SPECIES[profile.devTarget.id].look);
    const arr = [...ids];
    arr.sort((a, b) => (BIG_FIRST.has(b) ? 1 : 0) - (BIG_FIRST.has(a) ? 1 : 0));
    return arr;
  }

  function poolTargetForLook(lookId) {
    if (lookId === '__shiba' || (typeof lookId === 'string' && lookId.startsWith('__junk:'))) return 1;
    return TRIPLE_POOL_LOOKS.has(lookId) ? 3 : 2;
  }

  function pooledCountForLook(lookId) {
    let n = 0;
    for (const meta of pooledFish.values()) {
      if (meta.lookId === lookId && !meta.stale) n++;
    }
    return n;
  }

  function resetPooledFish(fish) {
    if (!fish || !fish.group) return;
    const g = fish.group;
    g.visible = false;
    g.position.set(0, -9999, 0);
    g.rotation.set(0, 0, 0);
    g.scale.setScalar(1);
    if (g.userData) g.userData._shadowSub = false;
    g.traverse((o) => {
      if (o.isMesh && o.userData && o.userData.silhouetteCaster !== undefined) {
        o.castShadow = o.userData.silhouetteCaster === true;
      }
    });
    try {
      if (fish.animate) fish.animate(0, { speed: 0, struggle: 0, bend: 0 });
    } catch (_) {}
    g.updateMatrixWorld(true);
  }

  function stashPooledFish(fish) {
    if (!fish || !fish.group) return;
    resetPooledFish(fish);
    if (fish.group.parent !== fishPoolRoot) fishPoolRoot.add(fish.group);
  }

  function createPooledFish(lookId) {
    const fish = buildFish(lookId);
    optimizeLiveFishGroup(fish.group);
    pooledFish.set(fish, { lookId, busy: false, stale: false });
    stashPooledFish(fish);
    let list = readyPool.get(lookId);
    if (!list) {
      list = [];
      readyPool.set(lookId, list);
    }
    list.push(fish);
    return fish;
  }

  function ensurePooledShiba() {
    for (const [item, meta] of pooledFish.entries()) {
      if (meta.lookId === '__shiba' && !meta.stale) return item;
    }
    const shiba = buildShiba();
    disableFrustumCull(shiba.group);
    optimizeLiveFishGroup(shiba.group);
    pooledFish.set(shiba, { lookId: '__shiba', busy: false, stale: false, permanent: true });
    stashPooledFish(shiba);
    let list = readyPool.get('__shiba');
    if (!list) {
      list = [];
      readyPool.set('__shiba', list);
    }
    if (!list.includes(shiba)) list.push(shiba);
    return shiba;
  }

  function ensurePooledJunk(jk) {
    const key = `__junk:${jk}`;
    for (const [item, meta] of pooledFish.entries()) {
      if (meta.lookId === key && !meta.stale) return item;
    }
    const jg = disableFrustumCull(buildJunk(jk));
    jg.traverse((o) => { o.userData = o.userData || {}; o.userData.noAO = true; });
    const item = { group: jg, animate() {}, junk: true, junkKind: jk };
    pooledFish.set(item, { lookId: key, busy: false, stale: false, permanent: true });
    stashPooledFish(item);
    let list = readyPool.get(key);
    if (!list) {
      list = [];
      readyPool.set(key, list);
    }
    if (!list.includes(item)) list.push(item);
    return item;
  }

  function ensurePoolForLooks(lookIds) {
    for (const lookId of lookIds) {
      for (let n = pooledCountForLook(lookId); n < poolTargetForLook(lookId); n++) createPooledFish(lookId);
    }
  }

  function pooledFishForLooks(lookIds) {
    const wanted = new Set(lookIds);
    const out = [];
    for (const [fish, meta] of pooledFish.entries()) {
      if (!meta.stale && wanted.has(meta.lookId)) out.push(fish);
    }
    return out;
  }

  function stampLooks(lookIds) {
    for (const lk of lookIds) if (lk) lookLastSpotSeq.set(lk, spotSeq);
  }

  function evictPoolLook(lookId) {
    readyPool.delete(lookId);
    for (const meta of pooledFish.values()) {
      if (!meta.permanent && meta.lookId === lookId) meta.stale = true;
    }
    lookLastSpotSeq.delete(lookId);
  }

  /* Cross-swim LRU instead of a full wipe: looks shared with (or recently used by) the last
     POOL_LRU_SPOTS swims stay pooled & warm, everything else is marked stale and disposed by
     purgeStaleFreeFish() once compile-main has the new swim's programs (or on releaseFish()). */
  function retainFishPoolLRU(currentLooks) {
    spotSeq++;
    stampLooks(currentLooks);
    const current = new Set(currentLooks);
    const minSeq = spotSeq - (POOL_LRU_SPOTS - 1);
    const freeByLook = new Map();
    for (const [, meta] of pooledFish.entries()) {
      if (meta.permanent || meta.stale) continue;
      // in-flight fish borrowed by the previous swim are not reused: drop them on release
      if (meta.busy) { meta.stale = true; continue; }
      freeByLook.set(meta.lookId, (freeByLook.get(meta.lookId) || 0) + 1);
    }
    const evict = new Set();
    for (const lk of freeByLook.keys()) {
      if (current.has(lk)) continue;
      if ((lookLastSpotSeq.get(lk) ?? -Infinity) < minSeq) evict.add(lk);
    }
    let total = 0;
    for (const [lk, n] of freeByLook.entries()) if (!evict.has(lk)) total += n;
    if (total > POOL_LRU_MAX_FISH) {
      const older = [...freeByLook.keys()]
        .filter((lk) => !current.has(lk) && !evict.has(lk))
        .sort((a, b) => (lookLastSpotSeq.get(a) ?? -Infinity) - (lookLastSpotSeq.get(b) ?? -Infinity));
      for (const lk of older) {
        if (total <= POOL_LRU_MAX_FISH) break;
        evict.add(lk);
        total -= freeByLook.get(lk) || 0;
      }
    }
    for (const lk of evict) evictPoolLook(lk);
    // ready lists must only hold free, non-stale fish
    for (const [lk, list] of readyPool.entries()) {
      const kept = list.filter((f) => { const m = pooledFish.get(f); return m && !m.stale && !m.busy; });
      if (kept.length !== list.length) readyPool.set(lk, kept);
    }
  }

  function purgeStaleFreeFish() {
    for (const [fish, meta] of pooledFish.entries()) {
      if (!meta.stale || meta.busy) continue;
      if (fish.group.parent) fish.group.parent.remove(fish.group);
      disposeTree(fish.group);
      pooledFish.delete(fish);
    }
  }

  function releaseAnchor(anchor) {
    if (!anchor) return;
    if (anchor.roots) for (const r of anchor.roots) disposeTree(r);
    if (anchor.mats) for (const m of anchor.mats) m.dispose();
  }

  function closeDrawSession() {
    if (pendingShadowCleanup) { pendingShadowCleanup(); pendingShadowCleanup = null; pendingShadowScene = null; }
    if (liveBakeTask && liveBakeTask.cleanup) {
      try { liveBakeTask.cleanup(); } catch (_) { /* ignore */ }
      liveBakeTask = null;
    }
    if (game) game.liveBakePip = false;
    if (!activeDrawSession) return;
    for (const clean of activeDrawSession.cleanups) clean();
    activeDrawSession = null;
    if (game) game.liveBakeActive = false;
    if (game.reveal && game.reveal.endWarmBake) game.reveal.endWarmBake();
  }

  function compileAsyncWithRT(sceneToCompile, camera, targetScene, rt, myGen) {
    const prevRT = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    let materials;
    try {
      materials = renderer.compile(sceneToCompile, camera, targetScene);
    } finally {
      renderer.setRenderTarget(prevRT);
    }
    if (!materials || materials.size === 0 || !renderer.properties) return Promise.resolve(sceneToCompile);
    const tPoll0 = performance.now();
    return new Promise((resolve) => {
      function poll() {
        try {
          if ((myGen !== undefined && myGen !== gen) || (performance.now() - tPoll0 >= 2400)) {
            materials.clear();
            resolve(sceneToCompile);
            return;
          }
          materials.forEach((mat) => {
            const mp = renderer.properties.get(mat);
            const prog = mp && mp.currentProgram;
            if (!prog || typeof prog.isReady !== 'function' || prog.isReady()) {
              materials.delete(mat);
            }
          });
          if (materials.size === 0) resolve(sceneToCompile);
          else setTimeout(poll, 10);
        } catch (_) {
          materials.clear();
          resolve(sceneToCompile);
        }
      }
      setTimeout(poll, 10);
    });
  }

  function microRender(sceneToDraw, targets) {
    const prevRT = renderer.getRenderTarget();
    if (prevRT === null) renderer.getViewport(savedViewport);
    const prevAC = renderer.autoClear;
    const prevSA = renderer.shadowMap.autoUpdate;
    const prevSN = renderer.shadowMap.needsUpdate;
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false;
    try {
      for (const rt of targets) {
        renderer.setRenderTarget(rt);
        renderer.setViewport(0, 0, 1, 1);
        renderer.render(sceneToDraw, microCam);
      }
    } finally {
      renderer.autoClear = prevAC;
      renderer.shadowMap.autoUpdate = prevSA;
      renderer.shadowMap.needsUpdate = prevSN;
      renderer.setRenderTarget(prevRT);
      if (prevRT === null) renderer.setViewport(savedViewport);
    }
  }

  function mirrorSceneEnvAndLights(dstScene, srcScene, camera) {
    dstScene.fog = srcScene.fog || null;
    dstScene.environment = srcScene.environment || null;
    if (srcScene.environmentIntensity !== undefined) dstScene.environmentIntensity = srcScene.environmentIntensity;
    const shadowClones = [];
    srcScene.traverseVisible((o) => {
      if (!o.isLight || (camera && !o.layers.test(camera.layers))) return;
      let clone = null;
      if (o.isDirectionalLight) {
        clone = new THREE.DirectionalLight(o.color, o.intensity);
        clone.position.copy(o.position);
      } else if (o.isHemisphereLight) {
        clone = new THREE.HemisphereLight(o.color, o.groundColor, o.intensity);
      } else if (o.isPointLight) {
        clone = new THREE.PointLight(o.color, o.intensity, o.distance, o.decay);
        clone.position.copy(o.position);
      } else if (o.isSpotLight) {
        clone = new THREE.SpotLight(o.color, o.intensity, o.distance, o.angle, o.penumbra, o.decay);
        clone.position.copy(o.position);
      } else if (o.isAmbientLight) {
        clone = new THREE.AmbientLight(o.color, o.intensity);
      } else if (o.isLightProbe) {
        clone = o.clone();
      }
      if (clone) {
        if (o.castShadow && clone.shadow) {
          clone.castShadow = true;
          clone.shadow.map = (o.shadow && o.shadow.map) || rtShadow;
          shadowClones.push(clone);
        }
        dstScene.add(clone);
      }
    });
    return () => {
      for (const l of shadowClones) if (l.shadow) l.shadow.map = null;
      dstScene.clear();
      dstScene.environment = null;
      dstScene.fog = null;
    };
  }

  function buildShadowWarmScene(sourceRoot, lightSource = sourceRoot) {
    ensureHelpers();
    const shadowScene = new THREE.Scene();
    const mats = [];
    const seenAlpha = new Set();

    const addInst = (geo, mat) => {
      const im = new THREE.InstancedMesh(geo, mat, 0);
      im.instanceMatrix = unitInstMat;
      im.count = 1;
      im.frustumCulled = false;
      shadowScene.add(im);
    };

    // WebGLShadowMap renders with scene = null (_emptyScene -> fog: null, environment: null)
    // while currentRenderState retains game.scene's lights & shadows!
    const cleanShadowRig = lightSource ? mirrorSceneEnvAndLights(shadowScene, lightSource, game.camera) : () => {};
    shadowScene.fog = null;
    shadowScene.environment = null;

    // Built-in WebGLShadowMap depth variants
    for (const side of [THREE.BackSide, THREE.DoubleSide, THREE.FrontSide]) {
      const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side });
      const m = new THREE.Mesh(unitGeo, dm);
      m.frustumCulled = false;
      shadowScene.add(m);
      if (side !== THREE.FrontSide) addInst(unitGeo, dm);
      mats.push(dm);
    }

    if (sourceRoot) {
      sourceRoot.traverse((o) => {
        if (!o.castShadow || !o.geometry) return;
        if (o.customDepthMaterial) {
          if (o.isInstancedMesh) addInst(o.geometry, o.customDepthMaterial);
          else {
            const m = new THREE.Mesh(o.geometry, o.customDepthMaterial);
            m.frustumCulled = false;
            shadowScene.add(m);
          }
          return;
        }
        const list = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const mat of list) {
          if (!mat || !(mat.alphaTest > 0) || !(mat.map || mat.alphaMap)) continue;
          const sSide = shadowSideOf(mat.side);
          const key = `${mat.map ? mat.map.uuid : ''}|${mat.alphaMap ? mat.alphaMap.uuid : ''}|${sSide}|${o.isInstancedMesh ? 1 : 0}`;
          if (seenAlpha.has(key)) continue;
          seenAlpha.add(key);
          const dm = new THREE.MeshDepthMaterial({
            depthPacking: THREE.RGBADepthPacking,
            map: mat.map || null,
            alphaMap: mat.alphaMap || null,
            alphaTest: mat.alphaTest,
            side: sSide
          });
          if (o.isInstancedMesh) addInst(o.geometry, dm);
          else {
            const m = new THREE.Mesh(o.geometry, dm);
            m.frustumCulled = false;
            shadowScene.add(m);
          }
          mats.push(dm);
        }
      });
    }
    return { shadowScene, mats, cleanShadowRig };
  }

  function enqueueTex(t) {
    if (t && t.isTexture && !t.isRenderTargetTexture && !uploadedTex.has(t) && !texQueue.includes(t)) {
      texQueue.push(t);
    }
  }

  function looksForSpot(spotId) {
    const set = new Set();
    for (const sp of Object.values(SPECIES)) {
      if (sp.where && (sp.where[spotId] || 0) > 0 && sp.look) set.add(sp.look);
    }
    for (const sl of seafoodLooksForSpot(spotId)) set.add(sl);
    if (SPECIALS.shiba && SPECIALS.shiba.where && SPECIALS.shiba.where[spotId]) set.add('bluefin');
    if (SPECIALS.lurker && SPECIALS.lurker.where && SPECIALS.lurker.where[spotId]) set.add('giant');

    // Live bait bucket & sea live-well species
    for (const [id, lot] of Object.entries(profile.baitBucket || {})) {
      if (lot && lot.n > 0 && SPECIES[id] && SPECIES[id].look) set.add(SPECIES[id].look);
    }
    if (profile.liveBait && SPECIES[profile.liveBait]) set.add(SPECIES[profile.liveBait].look);
    if (spotId === 'harbor' || spotId === 'coast') {
      for (const [id, bf] of Object.entries(BAITFISH)) {
        if ((bf.water === 'sea' || bf.water === 'both') && SPECIES[id]) set.add(SPECIES[id].look);
      }
      for (const c of profile.aquarium || []) {
        const sp = c && SPECIES[c.id];
        if (sp && sp.where && (sp.where.harbor || sp.where.coast)) set.add(sp.look);
      }
    }
    if (spotId === 'neighbor') {
      const aq = (game.spot && game.spot.fishes) || profile.aquarium || [];
      for (const c of aq) if (c && SPECIES[c.id]) set.add(SPECIES[c.id].look);
      set.add('crucian');
      set.add('carp');
    }
    if (dev.nextSpecies && SPECIES[dev.nextSpecies]) set.add(SPECIES[dev.nextSpecies].look);
    if (profile.devTarget && SPECIES[profile.devTarget.id]) set.add(SPECIES[profile.devTarget.id].look);

    const arr = [...set];
    arr.sort((a, b) => (BIG_FIRST.has(b) ? 1 : 0) - (BIG_FIRST.has(a) ? 1 : 0));
    return arr;
  }

  function refreshLandingAndModeShaders() {
    if (!renderer || typeof renderer.compile !== 'function') return;
    ensureHelpers();
    if (typeof customTex.flushCustomTexDecodeWork === 'function') customTex.flushCustomTexDecodeWork({ budgetMs: 3, maxTasks: 12 });
    if (typeof customTex.flushDeferredCustomTexMutations === 'function') customTex.flushDeferredCustomTexMutations(32);
    if (typeof customTex.flushCustomTexGPU === 'function') customTex.flushCustomTexGPU(renderer, 32);
    const mainMsaaRT = (engine.composer && engine.composer.readBuffer) || rtMsaa;
    const allowTx = !!(engine.quality && engine.quality.transmission);
    const holder = new THREE.Group();
    const roots = [
      game.net && game.net.group,
      game.gaff && game.gaff.group,
      game.harpoon && game.harpoon.group,
      game._snagRing && game._snagRing.group,
      ...(game.mode && Array.isArray(game.mode.parts) ? game.mode.parts : [])
    ];
    for (const r of roots) {
      if (r) addBorrowedProxies(holder, r, { allowTransmission: allowTx, fallbackInstMat: unitInstMat });
    }
    addBorrowedProxies(holder, game.scene, { allowTransmission: allowTx, fallbackInstMat: unitInstMat });
    if (holder.children.length > 0) {
      const camAll = syncCompileCamera();
      compileAsyncWithRT(holder, camAll, game.scene, mainMsaaRT, gen).catch(() => {});
      const { shadowScene, cleanShadowRig } = buildShadowWarmScene(holder, game.scene);
      compileAsyncWithRT(shadowScene, camAll, shadowScene, rtShadow, gen).finally(() => cleanShadowRig()).catch(() => {});
    }
  }

  /* ---------- deferred sibling-method rigs (post-curtain idle frames) ----------
     Multi-method swims (ditch/reservoir/surge: tai+lure, stream: fly+lure) used to build & compile
     the non-active methods' rod/reel/float/lure under the arrival curtain. They now warm on idle
     play frames, one small step per tick, off the main warmup state machine (stage/ready/gen stay
     untouched), never during an action, with their own epoch & anchor (disposed when replaced). */
  function buildSiblingRig(holder, spotDef, sibMode) {
    try {
      const tk = tackleFor(spotDef.id, sibMode);
      if (tk && tk.rod) {
        const rs = rodFor(sibMode, tk.rod);
        const r = createRod(sibMode === 'tai' ? { ...rs, handle: 0.42 } : rs);
        holder.add(r.group);
      }
      if (sibMode === 'tai') {
        const fl = createFloat((profile.settings && profile.settings.floatSkin) || 'ry');
        const baitKind = profile.bait === 'corn' ? 'corn' : profile.bait === 'worm' ? 'worm' : profile.bait === 'red' ? 'red' : 'dough';
        holder.add(fl.group, hookBait(baitKind), hookMesh(0.95), splitShot(), createLeader(0xe8efe8, 0.4).mesh);
      } else if (sibMode === 'lure') {
        const lureObj = createLure(profile.lure || 'minnow');
        const rl = reelFor((profile.reel && profile.reel[spotDef.id]) || 'spin');
        holder.add(lureObj.group || lureObj, rl.group);
      }
    } catch (_) { /* ignore sibling proxy fallback */ }
  }

  function siblingWarmKey() {
    const def = game.spotDef;
    return `${(def && def.id) || ''}|${game.modeId || ''}|${sibEpoch}`;
  }

  function disposeSiblingJob(job) {
    if (!job || job.disposed) return;
    job.disposed = true;
    if (job.cleanShadowRig) { try { job.cleanShadowRig(); } catch (_) {} job.cleanShadowRig = null; }
    if (job.sibScene) job.sibScene.clear();
    releaseAnchor({ roots: job.holder ? [job.holder] : [], mats: job.shadowMats || [] });
  }

  function abortSiblingJob() {
    if (!sibJob) return;
    const job = sibJob;
    sibJob = null;
    disposeSiblingJob(job);
  }

  // Full reschedule (new swim / quality): stop any pending sibling warm and retire the live anchor; it is
  // released once compile-main of the new swim lands, so shared programs are not torn down & rebuilt.
  function retireSiblingWarm() {
    sibEpoch++;
    abortSiblingJob();
    if (liveSiblingAnchor) {
      releaseAnchor(retiredSiblingAnchor);
      retiredSiblingAnchor = liveSiblingAnchor;
      liveSiblingAnchor = null;
    }
  }

  function releaseRetiredSiblingAnchor() {
    if (!retiredSiblingAnchor) return;
    releaseAnchor(retiredSiblingAnchor);
    retiredSiblingAnchor = null;
  }

  function pumpSiblingWarm() {
    if (game.warmingCurtain || game.state !== 'play' || game.liveBakeActive) return;
    if (typeof game.isActiveAction === 'function' && game.isActiveAction()) return;
    if (!renderer || typeof renderer.compile !== 'function') return;
    const def = game.spotDef;
    const key = siblingWarmKey();
    if (sibJob && sibJob.key !== key) abortSiblingJob();
    if (!sibJob) {
      if (key === sibDoneKey) return;
      const modes = def && Array.isArray(def.modes) ? def.modes.filter((m) => m !== game.modeId) : [];
      if (!def || def.id !== activeWarmSpotId || modes.length === 0) {
        sibDoneKey = key;
        return;
      }
      sibJob = { key, spotDef: def, modes, holder: new THREE.Group(), tex: [], phase: 'build', pending: 0 };
    }
    const job = sibJob;
    if (job.phase === 'build') {
      // one sibling method per idle tick
      const sibMode = job.modes.shift();
      if (sibMode) {
        const before = job.holder.children.length;
        buildSiblingRig(job.holder, job.spotDef, sibMode);
        if (job.holder.children.length > before) collectTexturesFromObject(job.holder, job.tex);
      }
      // compile first (programs are created synchronously at compile(), so they land within the first
      // few post-curtain ticks, well before any hook); texture uploads trail while the async link polls
      if (job.modes.length === 0) job.phase = job.holder.children.length > 0 ? 'compile-main' : 'finish';
      return;
    }
    if (job.phase === 'compile-main') {
      ensureHelpers();
      const allowTx = !!(engine.quality && engine.quality.transmission);
      job.sibScene = new THREE.Scene();
      addBorrowedProxies(job.sibScene, job.holder, { allowTransmission: allowTx, fallbackInstMat: unitInstMat });
      if (job.sibScene.children.length === 0) { job.phase = 'finish'; return; }
      // Same targets as refreshLandingAndModeShaders(): lights/fog/env come from game.scene itself
      const camAll = syncCompileCamera();
      const mainMsaaRT = (engine.renderPass && engine.renderPass.sceneMsaaRT) || (engine.composer && engine.composer.readBuffer) || rtMsaa;
      job.pending++;
      job.phase = 'compile-shadow';
      compileAsyncWithRT(job.sibScene, camAll, game.scene, mainMsaaRT).catch(() => {}).finally(() => { job.pending--; });
      return;
    }
    if (job.phase === 'compile-shadow') {
      const { shadowScene, mats, cleanShadowRig } = buildShadowWarmScene(job.sibScene, game.scene);
      job.shadowScene = shadowScene;
      job.shadowMats = mats;
      job.cleanShadowRig = cleanShadowRig;
      job.pending++;
      job.phase = 'upload';
      compileAsyncWithRT(shadowScene, syncCompileCamera(), shadowScene, rtShadow).catch(() => {}).finally(() => { job.pending--; });
      return;
    }
    if (job.phase === 'upload') {
      if (job.tex.length > 0) {
        const limit = Math.max(2, warmupProfile().texUploadsPerTick);
        for (let i = 0; i < limit && job.tex.length > 0; i++) {
          const t = job.tex.shift();
          if (t && !uploadedTex.has(t)) { renderer.initTexture(t); uploadedTex.add(t); }
        }
        return;
      }
      if (job.pending > 0) return;
      job.phase = 'draw';
    }
    if (job.phase === 'draw') {
      // VBO upload + PSO prime for both sample counts, on an idle tick (never mid-action)
      const cleanRig = mirrorSceneEnvAndLights(job.sibScene, game.scene, game.camera);
      try {
        microRender(job.sibScene, rtMsaa !== rtFlat ? [rtMsaa, rtFlat] : [rtFlat]);
        if (job.shadowScene) microRender(job.shadowScene, [rtShadow]);
      } catch (_) { /* ignore microRender edge cases */ }
      cleanRig();
      if (job.cleanShadowRig) { job.cleanShadowRig(); job.cleanShadowRig = null; }
      const prev = liveSiblingAnchor;
      liveSiblingAnchor = { roots: [job.holder], mats: job.shadowMats || [] };
      releaseAnchor(prev);
      job.disposed = true;
      sibJob = null;
      sibDoneKey = key;
      return;
    }
    if (job.phase === 'finish') {
      abortSiblingJob();
      sibDoneKey = key;
    }
  }

  let asyncStageAt = 0;
  function scheduleSpot(spotId, force = false) {
    const spotKey = `${spotId}|${game.modeId || ''}`;
    if (!force && spotKey === activeSpotKey && stage === 'done' && liveMainAnchor && liveRevealAnchor) {
      // Time-of-day transitions or same-swim re-entries: preserve warm pool & refresh any newly decoded textures/materials!
      syncDynamicLooks();
      refreshLandingAndModeShaders();
      game.warmingCurtain = false;
      return;
    }
    // Same-spot method switch (e.g. tai <-> lure at reservoir): preserve warm 45-fish pool & only async-compile new rod/tackle!
    // refreshLandingAndModeShaders() is the immediate fallback; the new sibling set is re-warmed on idle frames
    // (pumpSiblingWarm keys on spot|mode, so a switch before the idle warm finished simply restarts it).
    if (!force && spotId === activeWarmSpotId && stage === 'done' && liveMainAnchor && liveRevealAnchor) {
      activeSpotKey = spotKey;
      syncDynamicLooks();
      refreshLandingAndModeShaders();
      game.warmingCurtain = false;
      return;
    }
    const spotChanged = spotId !== activeWarmSpotId;
    activeWarmSpotId = spotId;
    gen++;
    closeDrawSession();
    retireSiblingWarm();
    mainDrawKeys = null;
    activeSpotKey = spotKey;
    waitFrames = Math.min(1, warmupProfile().settleFrames);
    spotLooks = looksForSpot(spotId);
    const poolTargets = activePoolLookIds();
    if (spotChanged) retainFishPoolLRU(poolTargets);
    else stampLooks(poolTargets);
    // Ensure >= 2 pooled instances per seafood look catchable here so even instant/manual casts have PoolMiss === 0
    for (const sl of seafoodLooksForSpot(spotId)) {
      while (pooledCountForLook(sl) < 2) createPooledFish(sl);
    }
    // Phase 1 (`looks`): prime EVERY look (BIG_FIRST first!) with 1 pooled live fish + 1 reveal fish BEFORE shader compile
    lookQueue = [...poolTargets];
    poolQueue = [...poolTargets];
    texQueue = [];
    waitCustomT = 0;
    waitScansT = 0;
    scansReadyAtCompile = false;
    preloadSpotFishAssets(poolTargets);

    ensureSnagRing(game);
    if (engine.noTransmissionAll) engine.noTransmissionAll(game.scene);

    const extra = [];
    if (game.net && game.net.group) collectTexturesFromObject(game.net.group, extra);
    if (game.gaff && game.gaff.group) collectTexturesFromObject(game.gaff.group, extra);
    if (game.harpoon && game.harpoon.group) collectTexturesFromObject(game.harpoon.group, extra);
    if (game.fx && game.scene) collectTexturesFromObject(game.scene, extra);
    if (game.reveal && game.reveal.scene) collectTexturesFromObject(game.reveal.scene, extra);
    for (const t of extra) enqueueTex(t);

    stage = 'looks';
    status.spotId = spotId;
    status.stage = stage;
    status.ready = false;
    status.looksTotal = lookQueue.length + poolQueue.length;
    status.looksDone = 0;
    status.bakeTotal = 0;
    status.bakeDone = 0;
  }

  let pendingMainDrawItems = [];
  let pendingShadowScene = null;
  let pendingShadowCleanup = null;

  function syncCompileCamera() {
    if (game.camera) {
      compileCam.position.copy(game.camera.position);
      compileCam.quaternion.copy(game.camera.quaternion);
      compileCam.fov = game.camera.fov;
      compileCam.aspect = game.camera.aspect;
      compileCam.near = game.camera.near;
      compileCam.far = game.camera.far;
      compileCam.updateProjectionMatrix();
      compileCam.updateMatrixWorld();
    }
    compileCam.layers.enableAll();
    return compileCam;
  }

  function compileMainAsync(myGen) {
    ensureHelpers();
    ensureSnagRing(game);
    if (engine.noTransmissionAll) engine.noTransmissionAll(game.scene);
    scansReadyAtCompile = spotScansReady();
    const warmProfile = warmupProfile();
    const pooledLookIds = activePoolLookIds();
    for (const lookId of pooledLookIds) {
      while (pooledCountForLook(lookId) < 2) createPooledFish(lookId);
    }
    const pooledRoots = warmProfile.includePoolWarmups ? pooledFishForLooks(pooledLookIds) : [];

    const warmScene = new THREE.Scene();
    const ownedRoots = [];
    const ownedMats = [];

    const allowTx = !!(engine.quality && engine.quality.transmission);
    for (const jk of ALL_JUNK_KINDS) {
      const junkItem = ensurePooledJunk(jk);
      const g = new THREE.Group();
      const proxies = addBorrowedProxies(g, junkItem.group, {
        allowTransmission: allowTx,
        fallbackInstMat: unitInstMat
      });
      if (proxies.length > 0) warmScene.add(g);
    }
    const shiba = ensurePooledShiba();
    {
      const g = new THREE.Group();
      const proxies = addBorrowedProxies(g, shiba.group, {
        allowTransmission: allowTx,
        fallbackInstMat: unitInstMat
      });
      if (proxies.length > 0) warmScene.add(g);
    }
    for (const fish of pooledRoots) {
      const g = new THREE.Group();
      const proxies = addBorrowedProxies(g, fish.group, {
        allowTransmission: allowTx,
        fallbackInstMat: unitInstMat
      });
      if (proxies.length > 0) {
        warmScene.add(g);
      }
    }
    for (const root of [
      game.net && game.net.group,
      game.gaff && game.gaff.group,
      game.harpoon && game.harpoon.group,
      game._snagRing && game._snagRing.group
    ]) {
      if (!root) continue;
      const g = new THREE.Group();
      const proxies = addBorrowedProxies(g, root, {
        allowTransmission: allowTx,
        fallbackInstMat: unitInstMat
      });
      if (proxies.length > 0) {
        warmScene.add(g);
      }
    }

    // Sibling methods on multi-method swims (tai <-> lure <-> fly) are no longer built under the curtain:
    // pumpSiblingWarm() builds & compiles them on post-curtain idle frames, so mid-spot setMode keeps NewProg === 0
    // (refreshLandingAndModeShaders() covers a switch made before that idle warm finished).

    // Cover every mesh, InstancedMesh, Points and Line in game.scene (both hidden and off-frustum, all layers!)
    const sceneSources = [];
    addBorrowedProxies(warmScene, game.scene, {
      allowTransmission: allowTx,
      fallbackInstMat: unitInstMat,
      onSource: (o) => sceneSources.push(o)
    });

    // Normal pre-pass material matching SoftGTAOPass
    const aoNorm = new THREE.MeshNormalMaterial();
    aoNorm.blending = THREE.NoBlending;
    const aoMesh = new THREE.Mesh(unitGeo, aoNorm);
    aoMesh.frustumCulled = false;
    warmScene.add(aoMesh);
    ownedMats.push(aoNorm);

    const cleanMainRig = mirrorSceneEnvAndLights(warmScene, game.scene, game.camera);
    // Shadow depth scene matching WebGLShadowMap, including pooled fish materials and game lights
    const { shadowScene, mats: shadowMats, cleanShadowRig } = buildShadowWarmScene(warmScene, game.scene);

    const extraTex = [...getSeafoodTextures()];
    collectTexturesFromObject(warmScene, extraTex);
    collectTexturesFromObject(fishPoolRoot, extraTex);
    collectTexturesFromObject(shadowScene, extraTex);
    for (const t of extraTex) {
      if (!uploadedTex.has(t)) { renderer.initTexture(t); uploadedTex.add(t); }
    }

    const camAll = syncCompileCamera();
    const mainMsaaRT = (engine.renderPass && engine.renderPass.sceneMsaaRT) || (engine.composer && engine.composer.readBuffer) || rtMsaa;
    const mainCompileTasks = [
      compileAsyncWithRT(warmScene, camAll, game.scene, mainMsaaRT, myGen),
      compileAsyncWithRT(shadowScene, camAll, shadowScene, rtShadow, myGen)
    ];
    // Flat vs MSAA offscreen RTs share program cache keys: only compile again for a non-equivalent target.
    // (PSOs for both sample counts are still primed by microRender below.)
    if (mainMsaaRT !== rtFlat && !sameProgramTarget(mainMsaaRT, rtFlat)) {
      mainCompileTasks.push(compileAsyncWithRT(warmScene, camAll, game.scene, rtFlat, myGen));
    }

    stage = 'waiting-main';
    status.stage = stage;
    Promise.all(mainCompileTasks).then(() => {
      if (myGen !== gen) {
        cleanMainRig();
        cleanShadowRig();
        releaseAnchor({ roots: ownedRoots, mats: ownedMats });
        releaseAnchor({ roots: [], mats: shadowMats });
        return;
      }
      try {
        microRender(warmScene, rtMsaa !== rtFlat ? [rtMsaa, rtFlat] : [rtFlat]);
        microRender(shadowScene, [rtShadow]);
      } catch (_) { /* ignore microRender edge cases */ }
      cleanMainRig();
      cleanShadowRig();
      mainDrawKeys = new Set(sceneSources.map(drawKeyOf));

      const prevMain = liveMainAnchor;
      const prevShadow = liveShadowAnchor;
      liveMainAnchor = { roots: ownedRoots, mats: ownedMats };
      liveShadowAnchor = { roots: [], mats: shadowMats };
      releaseAnchor(prevMain);
      releaseAnchor(prevShadow);
      releaseRetiredSiblingAnchor();
      purgeStaleFreeFish();

      pendingMainDrawItems = [];
      pendingShadowScene = null;
      pendingShadowCleanup = null;

      status.compiles++;
      stage = 'compile-reveal';
      status.stage = stage;
    }).catch(() => {
      cleanMainRig();
      cleanShadowRig();
      releaseAnchor({ roots: ownedRoots, mats: ownedMats });
      releaseAnchor({ roots: [], mats: shadowMats });
      if (myGen === gen) releaseRetiredSiblingAnchor();
      purgeStaleFreeFish();
      if (myGen === gen) { stage = 'compile-reveal'; status.stage = stage; }
    });
  }

  function compileRevealAsync(myGen) {
    ensureHelpers();
    if (!game.reveal || !game.reveal.scene || !game.reveal.camera) {
      stage = 'pool-topup';
      status.stage = stage;
      return;
    }

    const allRevealLooks = activePoolLookIds();
    if (game.reveal.warmSpotLooks) {
      game.reveal.warmSpotLooks(allRevealLooks, { includeShiba: true, junkKinds: ALL_JUNK_KINDS });
    }
    const revealEnv = game.reveal.studioEnv || game.reveal.scene.environment || game.scene.environment || null;
    game.reveal.scene.environment = revealEnv;
    const warmReveal = new THREE.Scene();
    const ownedRoots = [];

    const borrowedRev = addBorrowedProxies(warmReveal, game.reveal.scene, { allowTransmission: true, fallbackInstMat: unitInstMat });
    const cleanRevRig = mirrorSceneEnvAndLights(warmReveal, game.reveal.scene, game.reveal.camera);

    // Lightless, fogless post-processing scene matching FullScreenQuad (0 lights!)
    const postBlurScene = new THREE.Scene();
    const postMixScene = new THREE.Scene();
    if (game.reveal.pass) {
      if (game.reveal.pass.blurMat) {
        const bm = new THREE.Mesh(quadGeo, game.reveal.pass.blurMat);
        bm.frustumCulled = false;
        postBlurScene.add(bm);
      }
      if (game.reveal.pass.mixMat) {
        const mm = new THREE.Mesh(quadGeo, game.reveal.pass.mixMat);
        mm.frustumCulled = false;
        postMixScene.add(mm);
      }
    }

    const extraTex = [];
    collectTexturesFromObject(warmReveal, extraTex);
    for (const t of extraTex) {
      if (!uploadedTex.has(t)) { renderer.initTexture(t); uploadedTex.add(t); }
    }

    stage = 'waiting-reveal';
    status.stage = stage;
    const rp = engine.extraPasses ? engine.extraPasses.find(p => p.constructor.name === 'RevealPass') : null;
    const revMsaaRT = (rp && rp.msaaRT) || (engine.composer && engine.composer.writeBuffer) || rtMsaa;
    const revealCompileTasks = [
      compileAsyncWithRT(warmReveal, game.reveal.camera, game.reveal.scene, revMsaaRT, myGen),
      compileAsyncWithRT(postBlurScene, microCam, postBlurScene, rtFlat, myGen),
      compileAsyncWithRT(postMixScene, microCam, postMixScene, revMsaaRT, myGen)
    ];
    if (revMsaaRT !== rtFlat && !sameProgramTarget(revMsaaRT, rtFlat)) {
      revealCompileTasks.push(compileAsyncWithRT(warmReveal, game.reveal.camera, game.reveal.scene, rtFlat, myGen));
      revealCompileTasks.push(compileAsyncWithRT(postMixScene, microCam, postMixScene, rtFlat, myGen));
    }
    Promise.all([
      ...revealCompileTasks
    ]).then(() => {
      if (myGen !== gen) {
        cleanRevRig();
        releaseAnchor({ roots: ownedRoots, mats: [] });
        return;
      }
      try {
        microRender(warmReveal, rtMsaa !== rtFlat ? [rtMsaa, rtFlat] : [rtFlat]);
        microRender(postBlurScene, [rtFlat]);
        microRender(postMixScene, rtMsaa !== rtFlat ? [rtMsaa, rtFlat] : [rtFlat]);
      } catch (_) { /* ignore microRender edge cases */ }
      cleanRevRig();

      const prevRev = liveRevealAnchor;
      liveRevealAnchor = { roots: ownedRoots, mats: [] };
      releaseAnchor(prevRev);

      if (!warmedRevealDraws.has('__base__')) {
        warmedRevealDraws.add('__base__');
        void borrowedRev;
      }
      warmedRevealDraws.add('__post__');

      status.compiles++;
      stage = 'pool-topup';
      status.stage = stage;
    }).catch(() => {
      cleanRevRig();
      releaseAnchor({ roots: ownedRoots, mats: [] });
      if (myGen === gen) {
        stage = 'pool-topup';
        status.stage = stage;
      }
    });
  }

  function compileLateScansAndBake(myGen) {
    if (!scansReadyAtCompile && spotScansReady() && game.spot && game.spot.root) {
      scansReadyAtCompile = true;
      const scanWarm = new THREE.Scene();
      // Only the scan meshes that arrived after compile-main (unseen geometry/material/flags) need a compile;
      // everything else in game.spot.root was already compiled & micro-drawn by compile-main.
      // Textures are still pre-uploaded from the WHOLE root (a scan may arrive as a .map swap on an existing material).
      const scanTex = [];
      collectTexturesFromObject(game.spot.root, scanTex);
      for (const t of scanTex) {
        if (!uploadedTex.has(t)) { renderer.initTexture(t); uploadedTex.add(t); }
      }
      const seen = mainDrawKeys;
      const scanProxies = addBorrowedProxies(scanWarm, game.spot.root, {
        allowTransmission: !!(engine.quality && engine.quality.transmission),
        skip: seen ? (o) => seen.has(drawKeyOf(o)) : null
      });
      if (scanProxies.length === 0) {
        scanWarm.clear();
        if (game.warmingCurtain) startDrawWarmup([], null, null);
        else { stage = 'done'; status.stage = stage; status.ready = true; }
        return;
      }
      const cleanRig = mirrorSceneEnvAndLights(scanWarm, game.scene, game.camera);
      const camAll = syncCompileCamera();
      stage = 'waiting-main';
      status.stage = stage;
      const tasks = [compileAsyncWithRT(scanWarm, camAll, game.scene, rtMsaa, myGen)];
      if (rtMsaa !== rtFlat && !sameProgramTarget(rtMsaa, rtFlat)) tasks.push(compileAsyncWithRT(scanWarm, camAll, game.scene, rtFlat, myGen));
      Promise.all(tasks).then(() => {
        try { microRender(scanWarm, rtMsaa !== rtFlat ? [rtMsaa, rtFlat] : [rtFlat]); } catch (_) {}
        cleanRig();
        if (myGen !== gen) return;
        if (game.warmingCurtain) startDrawWarmup([], null, null);
        else { stage = 'done'; status.stage = stage; status.ready = true; }
      }).catch(() => {
        cleanRig();
        if (myGen !== gen) return;
        if (game.warmingCurtain) startDrawWarmup([], null, null);
        else { stage = 'done'; status.stage = stage; status.ready = true; }
      });
      return;
    }
    if (game.warmingCurtain) {
      startDrawWarmup([], null, null);
    } else {
      stage = 'done';
      status.stage = stage;
      status.ready = true;
    }
  }

  function captureObjectState(root) {
    const childVis = [];
    if (root && root.traverse) {
      root.traverse((o) => { if (o !== root) childVis.push([o, o.visible]); });
    }
    return {
      parent: root.parent || null,
      visible: root.visible,
      childVis,
      keepHidden: !!(root.userData && root.userData.keepHidden),
      position: root.position.clone(),
      quaternion: root.quaternion.clone(),
      scale: root.scale.clone()
    };
  }

  function restoreObjectState(root, saved) {
    if (!root || !saved) return;
    if (root.parent && root.parent !== saved.parent) root.parent.remove(root);
    if (saved.parent && root.parent !== saved.parent) saved.parent.add(root);
    else if (!saved.parent && root.parent) root.parent.remove(root);
    root.visible = saved.visible;
    if (Array.isArray(saved.childVis)) {
      for (const [o, vis] of saved.childVis) o.visible = vis;
    }
    if (root.userData) root.userData.keepHidden = saved.keepHidden;
    root.position.copy(saved.position);
    root.quaternion.copy(saved.quaternion);
    root.scale.copy(saved.scale);
    root.updateMatrixWorld(true);
  }

  function poseMainBakeRoot(root, idx, total, scale = 0.16, lift = 0, frameIdx = 0, frameTotal = 1) {
    if (!root || !game.camera) return;
    game.camera.getWorldDirection(bakeForward).normalize();
    bakeRight.crossVectors(bakeForward, BAKE_WORLD_UP).normalize();
    if (bakeRight.lengthSq() < 1e-6) bakeRight.set(1, 0, 0);
    bakeUp.crossVectors(bakeRight, bakeForward).normalize();
    const x = total > 1 ? ((idx / Math.max(1, total - 1)) - 0.5) * 0.62 : 0;
    const y = (idx % 2 === 0 ? 0.02 : -0.015) + lift;
    bakeBase.copy(game.camera.position)
      .addScaledVector(bakeForward, 2.2)
      .addScaledVector(bakeRight, x)
      .addScaledVector(bakeUp, -0.10 + y);
    root.visible = true;
    if (root.userData) root.userData.keepHidden = false;
    root.position.copy(bakeBase);
    root.quaternion.copy(game.camera.quaternion);
    root.rotateY(Math.PI * 0.5 + x * 0.22 + (frameIdx - frameTotal * 0.5) * 0.04);
    root.rotateZ((idx % 2 === 0 ? 1 : -1) * 0.08);
    root.scale.setScalar(scale);
    root.traverse((o) => {
      o.frustumCulled = false;
      o.visible = true;
      if (o.isMesh && o.userData && typeof o.userData.silhouetteCaster === 'boolean') {
        o.castShadow = o.userData.silhouetteCaster;
      }
    });
    root.updateMatrixWorld(true);
  }

  function makePooledFishBakeTask(lookIds, frameIdx, frameTotal) {
    const held = [];
    return {
      prepare() {
        let idx = 0;
        if (frameIdx === 0) game.liveBakePip = true;
        for (const lookId of lookIds) {
          const fish = acquireFish(lookId);
          if (!fish || !fish.group) continue;
          held.push(fish);
          game.scene.add(fish.group);
          poseMainBakeRoot(fish.group, idx++, Math.max(1, lookIds.length), BIG_FIRST.has(lookId) ? 0.13 : 0.16, 0, frameIdx, frameTotal);
          if (fish.animate) fish.animate(game.time, { speed: 0.32, bend: (idx - 1.5) * 0.12, struggle: 0.06 });
        }
        if (game.reveal && game.reveal.endWarmBake) game.reveal.endWarmBake();
      },
      cleanup() {
        game.liveBakePip = false;
        while (held.length) releaseFish(held.pop());
      }
    };
  }

  function makeStaticBakeTask(entries, frameIdx, frameTotal) {
    const restores = [];
    return {
      prepare() {
        let idx = 0;
        for (const entry of entries) {
          if (!entry || !entry.root) continue;
          restores.push({ root: entry.root, saved: captureObjectState(entry.root) });
          if (entry.root.parent !== game.scene) game.scene.add(entry.root);
          poseMainBakeRoot(entry.root, idx++, Math.max(1, entries.length), entry.scale || 0.16, entry.lift || 0, frameIdx, frameTotal);
          if (entry.animate) entry.animate();
        }
        if (game.reveal && game.reveal.endWarmBake) game.reveal.endWarmBake();
      },
      cleanup() {
        while (restores.length) {
          const { root, saved } = restores.pop();
          restoreObjectState(root, saved);
        }
      }
    };
  }

  function makeRevealBakeTask(lookIds, frameIdx, frameTotal) {
    const held = [];
    return {
      prepare() {
        if (!game.reveal || !game.reveal.acquireWarmFishItem || !game.reveal.beginWarmBake) return;
        for (const lookId of lookIds) {
          const item = game.reveal.acquireWarmFishItem(lookId);
          if (item) held.push(item);
        }
        game.reveal.beginWarmBake(held, frameIdx, frameTotal);
      },
      cleanup() {
        if (game.reveal && game.reveal.endWarmBake) game.reveal.endWarmBake();
        while (held.length) {
          const item = held.pop();
          if (game.reveal && game.reveal.releaseWarmItem) game.reveal.releaseWarmItem(item);
        }
      }
    };
  }

  function makeCleanBakeTask() {
    return {
      prepare() {
        if (game.reveal && game.reveal.endWarmBake) game.reveal.endWarmBake();
      },
      cleanup() {
        if (game.reveal && game.reveal.endWarmBake) game.reveal.endWarmBake();
      }
    };
  }

  function startDrawWarmup(revealItems, postBlurScene, postMixScene) {
    void revealItems;
    void postBlurScene;
    void postMixScene;
    if (pendingShadowCleanup) { pendingShadowCleanup(); pendingShadowCleanup = null; pendingShadowScene = null; }
    closeDrawSession();
    pendingMainDrawItems = [];

    const tasks = [];
    const cleanups = [];
    const pooledLookIds = activePoolLookIds();
    const MAIN_BATCH = 4;
    const REVEAL_BATCH = Math.max(3, warmupProfile().revealBatch * 2);

    for (let i = 0; i < pooledLookIds.length; i += MAIN_BATCH) {
      const slice = pooledLookIds.slice(i, i + MAIN_BATCH);
      tasks.push(makePooledFishBakeTask(slice, tasks.length, Math.max(1, Math.ceil(pooledLookIds.length / MAIN_BATCH))));
    }

    const staticEntries = [];
    if (game.net && game.net.group) staticEntries.push({ root: game.net.group, scale: 0.90, lift: -0.05 });
    if (game.gaff && game.gaff.group) staticEntries.push({ root: game.gaff.group, scale: 0.90, lift: -0.03 });
    if (game.harpoon && game.harpoon.group) staticEntries.push({ root: game.harpoon.group, scale: 0.86, lift: 0.02 });
    const shiba = ensurePooledShiba();
    staticEntries.push({ root: shiba.group, scale: 0.24, lift: -0.04, animate: () => shiba.animate(game.time) });
    for (const jk of ALL_JUNK_KINDS) {
      const junkItem = ensurePooledJunk(jk);
      staticEntries.push({ root: junkItem.group, scale: 0.20, lift: -0.10 });
    }
    for (let i = 0; i < staticEntries.length; i += MAIN_BATCH) {
      tasks.push(makeStaticBakeTask(staticEntries.slice(i, i + MAIN_BATCH), tasks.length, Math.max(1, Math.ceil(staticEntries.length / MAIN_BATCH))));
    }

    const revealLookIds = activePoolLookIds();
    const revStep = Math.max(5, REVEAL_BATCH);
    for (let i = 0; i < revealLookIds.length; i += revStep) {
      const slice = revealLookIds.slice(i, i + revStep);
      tasks.push(makeRevealBakeTask(slice, i / revStep, Math.max(1, Math.ceil(revealLookIds.length / revStep))));
    }

    for (let i = 0; i < 2; i++) tasks.push(makeCleanBakeTask());

    activeDrawSession = { tasks, cleanups };
    status.bakeTotal = tasks.length;
    status.bakeDone = 0;
    stage = 'live-bake';
    status.stage = stage;
  }

  function warmSingleDynamicLook(lk) {
    if (!lk) return;
    lookLastSpotSeq.set(lk, spotSeq);
    if (!warmedLooks.has(lk)) {
      const info = warmFishLook(lk, 1);
      warmedLooks.add(lk);
      status.warmedCount = warmedLooks.size;
      for (const t of info.textures) {
        if (!uploadedTex.has(t)) { renderer.initTexture(t); uploadedTex.add(t); }
      }
    }
    const extraTex = [];
    while (pooledCountForLook(lk) < 2) {
      const f = createPooledFish(lk);
      collectTexturesFromObject(f.group, extraTex);
    }
    if (game.reveal && game.reveal.ensureWarmFishItem) {
      const it = game.reveal.ensureWarmFishItem(lk);
      if (it && it.holder) collectTexturesFromObject(it.holder, extraTex);
    }
    for (const t of extraTex) {
      if (!uploadedTex.has(t)) { renderer.initTexture(t); uploadedTex.add(t); }
    }
    if (!poolQueue.includes(lk) && pooledCountForLook(lk) < poolTargetForLook(lk)) {
      poolQueue.push(lk);
    }
  }

  function syncDynamicLooks() {
    if (!game.spot || !game.spot.id) return;
    const wanted = looksForSpot(game.spot.id);
    let added = false;
    for (const lk of wanted) {
      if (!spotLooks.includes(lk)) {
        spotLooks.push(lk);
        warmSingleDynamicLook(lk);
        added = true;
      }
    }
    if (added) {
      status.looksTotal = Math.max(status.looksTotal, spotLooks.length + poolQueue.length);
      status.looksDone = Math.max(0, status.looksTotal - lookQueue.length - poolQueue.length);
      if (stage === 'done' || stage === 'idle') {
        gen++;
        closeDrawSession();
        stage = 'compile-main';
        status.stage = stage;
        status.ready = false;
      }
    }
  }

  bus.on('spot-loaded', ({ spot }) => {
    if (spot && spot.id) scheduleSpot(spot.id, false);
  });

  bus.on('bucket-changed', () => {
    syncDynamicLooks();
  });

  bus.on('quality', () => {
    closeDrawSession();
    warmedRevealDraws.clear();
    releaseAnchor(liveMainAnchor); liveMainAnchor = null;
    releaseAnchor(liveShadowAnchor); liveShadowAnchor = null;
    releaseAnchor(liveRevealAnchor); liveRevealAnchor = null;
    retireSiblingWarm();
    releaseRetiredSiblingAnchor();
    mainDrawKeys = null;
    buildRenderTargets();
    if (game.spot && game.spot.id) scheduleSpot(game.spot.id, true);
  });

  function acquireFish(lookId) {
    if (!lookId) return null;
    const list = readyPool.get(lookId);
    const fish = list && list.length ? list.pop() : null;
    if (!fish) return null;
    const meta = pooledFish.get(fish);
    if (!meta) return null;
    meta.busy = true;
    fish.group.visible = true;
    fish.group.position.set(0, 0, 0);
    fish.group.rotation.set(0, 0, 0);
    fish.group.scale.setScalar(1);
    if (fish.group.parent) fish.group.parent.remove(fish.group);
    fish.group.updateMatrixWorld(true);
    return fish;
  }

  function releaseFish(fish) {
    const meta = pooledFish.get(fish);
    if (!meta || !fish || !fish.group) return false;
    meta.busy = false;
    if (meta.stale) {
      if (fish.group.parent) fish.group.parent.remove(fish.group);
      disposeTree(fish.group);
      pooledFish.delete(fish);
      return true;
    }
    stashPooledFish(fish);
    let list = readyPool.get(meta.lookId);
    if (!list) {
      list = [];
      readyPool.set(meta.lookId, list);
    }
    if (!list.includes(fish)) list.push(fish);
    return true;
  }

  return {
    status,
    acquireFish,
    releaseFish,
    acquireShiba() {
      ensurePooledShiba();
      return acquireFish('__shiba');
    },
    releaseShiba(shiba) {
      return releaseFish(shiba);
    },
    acquireJunk(jk) {
      if (!jk) return null;
      ensurePooledJunk(jk);
      return acquireFish(`__junk:${jk}`);
    },
    releaseJunk(item) {
      return releaseFish(item);
    },
    warmLookNow(lookId) {
      if (!lookId || warmedLooks.has(lookId)) return;
      const info = warmFishLook(lookId, 1);
      warmedLooks.add(lookId);
      status.warmedCount = warmedLooks.size;
      for (const t of info.textures) {
        if (!uploadedTex.has(t)) { renderer.initTexture(t); uploadedTex.add(t); }
      }
    },
    update(dt = 0.016) {
      const devKey = `${dev.nextSpecies || ''}|${(profile.devTarget && profile.devTarget.id) || ''}`;
      if (devKey !== lastDevKey) {
        lastDevKey = devKey;
        syncDynamicLooks();
      }

      if (stage === 'live-bake' && !game.warmingCurtain) {
        closeDrawSession();
        status.bakeDone = status.bakeTotal;
        stage = 'done';
        status.stage = stage;
        status.ready = true;
        return;
      }

      if (stage === 'done') {
        pumpSiblingWarm();
        return;
      }
      if (stage === 'idle' || stage === 'waiting-main' || stage === 'waiting-reveal' || stage === 'live-bake') return;
      if (waitFrames > 0) { waitFrames--; return; }

      if (stage === 'looks') {
        if (texQueue.length > 0) {
          const uploadLimit = game.warmingCurtain ? Math.max(8, warmupProfile().texUploadsPerTick * 3) : warmupProfile().texUploadsPerTick;
          for (let i = 0; i < uploadLimit && texQueue.length > 0; i++) {
            const t = texQueue.shift();
            if (t && !uploadedTex.has(t)) {
              renderer.initTexture(t);
              uploadedTex.add(t);
            }
          }
          if (texQueue.length > 0) return;
        }
        if (!revealAuxWarmed && game.reveal && game.reveal.warmSpotLooks) {
          revealAuxWarmed = true;
          game.reveal.warmSpotLooks([], { includeShiba: true, junkKinds: ALL_JUNK_KINDS });
          if (game.reveal.scene) collectTexturesFromObject(game.reveal.scene, texQueue);
          return;
        }
        if (lookQueue.length > 0) {
          const curRafId = engine.stats ? engine.stats.frames : -1;
          if (curRafId !== heavyFrameId) {
            heavyFrameId = curRafId;
            heavyFrameMs = 0;
          }
          const maxFrameMs = game.warmingCurtain ? 7.0 : 2.5;
          if (heavyFrameMs >= maxFrameMs && curRafId >= 0) return;

          const tStart = performance.now();
          const lookId = lookQueue.shift();
          if (!warmedLooks.has(lookId)) {
            const info = warmFishLook(lookId, 1);
            warmedLooks.add(lookId);
            status.warmedCount = warmedLooks.size;
            for (const t of info.textures) enqueueTex(t);
          }
          while (pooledCountForLook(lookId) < 2) {
            const f = createPooledFish(lookId);
            const poolTex = [];
            collectTexturesFromObject(f.group, poolTex);
            for (const t of poolTex) enqueueTex(t);
          }
          if (game.reveal && game.reveal.ensureWarmFishItem) {
            const it = game.reveal.ensureWarmFishItem(lookId);
            if (it && it.holder) {
              const revTex = [];
              collectTexturesFromObject(it.holder, revTex);
              for (const t of revTex) enqueueTex(t);
            }
          }
          heavyFrameMs += performance.now() - tStart;
          status.looksDone = Math.max(0, status.looksTotal - lookQueue.length - poolQueue.length);
          return;
        }
        // Compile all fish, landing tools (net/gaff/harpoon), shadow & reveal shaders IMMEDIATELY
        // so even an early 2.7s curtain skip has 100% compiled shaders and >= 1 pooled fish per look!
        stage = 'compile-main';
        status.stage = stage;
        return;
      }

      if (stage === 'compile-main') {
        asyncStageAt = performance.now();
        compileMainAsync(gen);
        return;
      }

      if (stage === 'waiting-main') {
        if (asyncStageAt > 0 && (performance.now() - asyncStageAt) >= 2800) {
          stage = 'compile-reveal';
          status.stage = stage;
        }
        return;
      }

      if (stage === 'compile-reveal') {
        asyncStageAt = performance.now();
        compileRevealAsync(gen);
        return;
      }

      if (stage === 'waiting-reveal') {
        if (asyncStageAt > 0 && (performance.now() - asyncStageAt) >= 2800) {
          stage = 'pool-topup';
          status.stage = stage;
        }
        return;
      }

      if (stage === 'pool-topup') {
        if (texQueue.length > 0) {
          for (let i = 0; i < warmupProfile().texUploadsPerTick * 2 && texQueue.length > 0; i++) {
            const t = texQueue.shift();
            if (t && !uploadedTex.has(t)) {
              renderer.initTexture(t);
              uploadedTex.add(t);
            }
          }
          if (texQueue.length > 0) return;
        }
        if (poolQueue.length > 0) {
          const curRafId = engine.stats ? engine.stats.frames : -1;
          if (curRafId !== heavyFrameId) {
            heavyFrameId = curRafId;
            heavyFrameMs = 0;
          }
          const maxFrameMs = game.warmingCurtain ? 6.0 : 2.2;
          if (heavyFrameMs >= maxFrameMs && curRafId >= 0) return;

          const tStart = performance.now();
          const lookId = poolQueue.shift();
          if (pooledCountForLook(lookId) < poolTargetForLook(lookId)) {
            const f = createPooledFish(lookId);
            const poolTex = [];
            collectTexturesFromObject(f.group, poolTex);
            for (const t of poolTex) enqueueTex(t);
            if (pooledCountForLook(lookId) < poolTargetForLook(lookId)) {
              poolQueue.unshift(lookId);
              status.looksTotal = Math.max(status.looksTotal, status.looksDone + poolQueue.length);
            }
          }
          heavyFrameMs += performance.now() - tStart;
          status.looksDone = Math.max(0, status.looksTotal - lookQueue.length - poolQueue.length);
          return;
        }
        if (!game.warmingCurtain) {
          stage = 'done';
          status.stage = stage;
          status.ready = true;
          return;
        }
        if (!spotScansReady() && waitScansT < 1.8) {
          stage = 'wait-scans';
          status.stage = stage;
          return;
        }
        if (!customTexReady() && waitCustomT < 1.8) {
          stage = 'wait-customtex';
          status.stage = stage;
          return;
        }
        compileLateScansAndBake(gen);
        return;
      }

      if (stage === 'wait-scans') {
        if (!game.warmingCurtain) { stage = 'done'; status.stage = stage; status.ready = true; return; }
        waitScansT = (waitScansT || 0) + (Number.isFinite(dt) ? dt : 0.016);
        if (!spotScansReady() && waitScansT < 1.8) return;
        if (!customTexReady() && waitCustomT < 1.8) {
          stage = 'wait-customtex';
          status.stage = stage;
          return;
        }
        compileLateScansAndBake(gen);
        return;
      }

      if (stage === 'wait-customtex') {
        if (!game.warmingCurtain) { stage = 'done'; status.stage = stage; status.ready = true; return; }
        waitCustomT = (waitCustomT || 0) + (Number.isFinite(dt) ? dt : 0.016);
        if (!customTexReady() && waitCustomT < 1.8) return;
        compileLateScansAndBake(gen);
        return;
      }

    },
    beginLiveBakeFrame() {
      if (stage !== 'live-bake') return false;
      if (!activeDrawSession || !activeDrawSession.tasks || activeDrawSession.tasks.length === 0) {
        closeDrawSession();
        status.bakeDone = status.bakeTotal;
        stage = 'done';
        status.stage = stage;
        status.ready = true;
        return false;
      }
      if (liveBakeTask) return false;
      liveBakeTask = activeDrawSession.tasks.shift();
      if (!liveBakeTask || !liveBakeTask.prepare) {
        liveBakeTask = null;
        return false;
      }
      game.liveBakeActive = true;
      liveBakeTask.prepare();
      return true;
    },
    endLiveBakeFrame() {
      if (!liveBakeTask) return false;
      try {
        if (liveBakeTask.cleanup) liveBakeTask.cleanup();
      } finally {
        liveBakeTask = null;
        game.liveBakeActive = false;
      }
      const remaining = activeDrawSession && activeDrawSession.tasks ? activeDrawSession.tasks.length : 0;
      status.bakeDone = Math.max(0, (status.bakeTotal || 0) - remaining);
      if (!activeDrawSession || remaining === 0) {
        closeDrawSession();
        status.bakeDone = status.bakeTotal;
        stage = 'done';
        status.stage = stage;
        status.ready = true;
      }
      return true;
    }
  };
}
