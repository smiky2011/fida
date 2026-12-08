/* Boot: engine, input, game, interface, and the one frame loop. */

import * as THREE from 'three';
import './appbridge_slimshi.js';

if (typeof SVGElement !== 'undefined') {
  const svgClsDesc = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'className');
  if (svgClsDesc && svgClsDesc.configurable && typeof svgClsDesc.get === 'function' && !svgClsDesc.set) {
    Object.defineProperty(SVGElement.prototype, 'className', {
      configurable: true,
      enumerable: svgClsDesc.enumerable,
      get: svgClsDesc.get,
      set(v) { this.setAttribute('class', v == null ? '' : String(v)); }
    });
  }
}
import { createEngine, createFrameGate, createInput, bus, clamp, tex } from './core_slimshi.js';
import { createGame } from './game_slimshi.js';
import { createUI } from './ui_slimshi.js';
import { profile, save, isDev } from './profile_slimshi.js';
import { setSound, initAudio, sfx } from './audio_slimshi.js';
import { preloadScansForSpot, queueIdleScanWarmup } from './scan_slimshi.js';
import {
  flushCustomTexGPU,
  flushCustomTexDecodeWork,
  setCustomTexMutationDefer,
  flushDeferredCustomTexMutations,
  setCustomTexPerfHints
} from './customtex_slimshi.js';
import { setFishAssetMutationDefer, flushDeferredFishAssetWork, setFishPerfHints } from './fish_slimshi.js';
import { installQualityAdvisor } from './quality_advisor_slimshi.js';
import { showCuteSceneLoader } from './fishloader_slimshi.js';
import { installGamepadSlimshi, updateGamepadSlimshi } from './gamepad_slimshi.js';
import { installPortalSdk } from './portalsdk_slimshi.js';

const params = new URLSearchParams(location.search);
if (params.get('lang')) profile.settings.lang = params.get('lang');
const qOverride = params.get('q');
if (qOverride === 'low' || qOverride === 'medium' || qOverride === 'high' || qOverride === 'auto') {
  profile.settings.quality = qOverride;
}
const markBootPhase = (phase) => {
  if (typeof window === 'undefined') return;
  window.__fidaBootPhase = phase;
  if (typeof window.__fidaNotifyBootPhase === 'function') {
    window.__fidaNotifyBootPhase(phase);
  }
  if (document.getElementById('boot')) {
    document.querySelectorAll('[data-boot-stub-slimshi]').forEach((el) => el.remove());
    return;
  }
  const boot = document.querySelector('[data-boot-stub-slimshi]');
  if (boot) boot.setAttribute('data-phase', phase);
};
const idleYield = () => new Promise((resolve) => setTimeout(resolve, 0));
markBootPhase('module-start');
const canvas = document.getElementById('gl');
const initialSpot = params.get('spot') || profile.lastSpot || 'reservoir';
const initialMode = params.get('mode') || profile.lastMode || 'tai';
// Pick optimal quality UP FRONT before compiling shaders so we NEVER trigger a mid-gameplay MSAA recompile stall!
// When quality === 'auto' (and no ?q=), default to 'medium' (均衡丝滑) so first-time entry is silky 60fps out of the box.
function detectInitialQuality() {
  if (params.get('q')) return params.get('q');
  if (profile.settings.quality && profile.settings.quality !== 'auto') return profile.settings.quality;
  return 'medium';
}
const startQuality = detectInitialQuality();
markBootPhase('quality-picked');
const engine = createEngine(canvas, startQuality);
markBootPhase('engine-ready');
function coarseMobileViewport() {
  try {
    if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) return true;
  } catch (_) { /* ignore */ }
  return Math.min(window.innerWidth || 0, window.innerHeight || 0) < 760;
}
function syncPerfHints() {
  const q = engine.quality || {};
  const fastPath = !!(q.fastPath || q.name === 'low');
  const mobile = coarseMobileViewport();
  setCustomTexPerfHints({ mobile, fastPath });
  setFishPerfHints({ mobile, fastPath, software: !!(engine.gpuProfile && engine.gpuProfile.isSoftware) });
}
syncPerfHints();
const SHARED_TERRAIN_TEXTURES = [
  'bark_albedo_slimshi.jpg', 'bark_normal_slimshi.jpg', 'caustics_slimshi.jpg', 'cloudnoise_slimshi.jpg',
  'concrete_albedo_slimshi.jpg', 'concrete_normal_slimshi.jpg', 'foam_slimshi.jpg', 'grass_albedo_slimshi.jpg',
  'grass_card_slimshi.png', 'grass_normal_slimshi.jpg', 'ice_albedo_slimshi.jpg', 'ice_normal_slimshi.jpg',
  'lakebed_albedo_slimshi.jpg', 'lakebed_normal_slimshi.jpg', 'leaves_autumn_card_slimshi.png', 'leaves_card_slimshi.png',
  'lotus_leaf_slimshi.png', 'mud_albedo_slimshi.jpg', 'mud_normal_slimshi.jpg', 'mud_rough_slimshi.jpg',
  'pine_card_slimshi.png', 'reed_card_slimshi.png', 'rock_albedo_slimshi.jpg', 'rock_normal_slimshi.jpg',
  'sand_albedo_slimshi.jpg', 'sand_normal_slimshi.jpg', 'snow_albedo_slimshi.jpg', 'snow_normal_slimshi.jpg',
  'water_normal_slimshi.jpg', 'willow_card_slimshi.png', 'wood_albedo_slimshi.jpg', 'wood_normal_slimshi.jpg',
  'wood_rough_slimshi.jpg'
];
const SHARED_TERRAIN_LINEAR = new Set([
  'bark_normal_slimshi.jpg', 'caustics_slimshi.jpg', 'cloudnoise_slimshi.jpg', 'concrete_normal_slimshi.jpg',
  'foam_slimshi.jpg', 'grass_normal_slimshi.jpg', 'ice_normal_slimshi.jpg', 'lakebed_normal_slimshi.jpg',
  'mud_normal_slimshi.jpg', 'mud_rough_slimshi.jpg', 'rock_normal_slimshi.jpg', 'sand_normal_slimshi.jpg',
  'snow_normal_slimshi.jpg', 'water_normal_slimshi.jpg', 'wood_normal_slimshi.jpg', 'wood_rough_slimshi.jpg'
]);
const GROUND_TEXTURES = [
  'grass_albedo_slimshi.jpg', 'grass_normal_slimshi.jpg', 'mud_albedo_slimshi.jpg', 'mud_normal_slimshi.jpg',
  'rock_albedo_slimshi.jpg', 'rock_normal_slimshi.jpg', 'lakebed_albedo_slimshi.jpg', 'lakebed_normal_slimshi.jpg'
];
const WATER_TEXTURES = ['foam_slimshi.jpg', 'water_normal_slimshi.jpg'];
const BARK_TEXTURES = ['bark_albedo_slimshi.jpg', 'bark_normal_slimshi.jpg'];
const CONCRETE_TEXTURES = ['concrete_albedo_slimshi.jpg', 'concrete_normal_slimshi.jpg'];
const STATION_WOOD_TEXTURES = ['wood_albedo_slimshi.jpg', 'wood_normal_slimshi.jpg', 'wood_rough_slimshi.jpg'];
const OPEN_WATER_TEXTURES = [...GROUND_TEXTURES, ...WATER_TEXTURES, ...STATION_WOOD_TEXTURES];

// Cloud noise and caustics already load through createSky and nature's shared uniforms.
// Seasonal ground frost is shader-driven. Only buildIce uses the snow/ice images.
const SPOT_TERRAIN_TEXTURES = new Map(Object.entries({
  reservoir: [...OPEN_WATER_TEXTURES, ...BARK_TEXTURES, 'grass_card_slimshi.png', 'leaves_card_slimshi.png',
    'pine_card_slimshi.png', 'lotus_leaf_slimshi.png'],
  ditch: [...OPEN_WATER_TEXTURES, ...BARK_TEXTURES, ...CONCRETE_TEXTURES, 'leaves_card_slimshi.png', 'lotus_leaf_slimshi.png'],
  villa: [...OPEN_WATER_TEXTURES, ...BARK_TEXTURES, ...CONCRETE_TEXTURES, 'leaves_card_slimshi.png',
    'leaves_autumn_card_slimshi.png', 'pine_card_slimshi.png', 'lotus_leaf_slimshi.png'],
  surge: [...OPEN_WATER_TEXTURES, ...BARK_TEXTURES, 'leaves_card_slimshi.png', 'pine_card_slimshi.png', 'lotus_leaf_slimshi.png'],
  harbor: [...OPEN_WATER_TEXTURES, 'bark_albedo_slimshi.jpg', 'pine_card_slimshi.png'],
  stream: [...OPEN_WATER_TEXTURES, ...BARK_TEXTURES, 'leaves_autumn_card_slimshi.png', 'pine_card_slimshi.png'],
  ice: [...BARK_TEXTURES, ...STATION_WOOD_TEXTURES, 'lakebed_albedo_slimshi.jpg', 'rock_albedo_slimshi.jpg',
    'pine_card_slimshi.png', 'ice_albedo_slimshi.jpg', 'ice_normal_slimshi.jpg',
    'snow_albedo_slimshi.jpg', 'snow_normal_slimshi.jpg'],
  coast: [...OPEN_WATER_TEXTURES, ...BARK_TEXTURES, 'pine_card_slimshi.png'],
  neighbor: [...GROUND_TEXTURES, ...WATER_TEXTURES, ...BARK_TEXTURES, ...CONCRETE_TEXTURES,
    'wood_albedo_slimshi.jpg', 'leaves_card_slimshi.png', 'pine_card_slimshi.png', 'lotus_leaf_slimshi.png']
}));

const pendingTerrainTextures = new Set(SHARED_TERRAIN_TEXTURES);
let terrainTexNextAt = 0;
function requestOneTerrainTex(name) {
  if (!pendingTerrainTextures.delete(name)) return;
  tex(name, { srgb: !SHARED_TERRAIN_LINEAR.has(name) });
}
function ensureSharedTerrainTextures(spotId) {
  terrainTexNextAt = performance.now() + 250;
  for (const name of SPOT_TERRAIN_TEXTURES.get(spotId) || SHARED_TERRAIN_TEXTURES) {
    requestOneTerrainTex(name);
  }
}
function warmSharedTerrainTextures(now) {
  if (now < terrainTexNextAt || !pendingTerrainTextures.size) return;
  requestOneTerrainTex(pendingTerrainTextures.values().next().value);
  terrainTexNextAt = now + 150;
}
// only pull the launch swim's scans up front when ?go=1 is set; the rest stream in behind the curtain or on idle.
if (params.has('go')) preloadScansForSpot(initialSpot).catch(() => null);
const input = createInput(canvas);
markBootPhase('input-ready');
const game = createGame(engine, input);
game.onBeforeSpotLoad = ensureSharedTerrainTextures;
markBootPhase('game-ready');
const ui = createUI(game, engine);
markBootPhase('ui-ready');
const gamepad = installGamepadSlimshi({ game, input, ui, bus });
const qualityAdvisor = installQualityAdvisor({ engine, game, ui });
// modes reach the review desk through the game (a baitcaster's bird's nest is picked out there)
game.ui = ui;
game.qualityAdvisor = qualityAdvisor;
ui.qualityAdvisor = qualityAdvisor;
markBootPhase('advisor-ready');
let createDevPanelFactory = null;
let devPanel = null;
let photo = null;
let optionalSystemsPromise = null;
let dexGuideRef = null;
const fallbackDex = ui.dex;
let meta = {
  update() {},
  open(...args) {
    const zh = profile.settings.lang !== 'en';
    void showCuteSceneLoader({
      id: 'meta-open',
      blockWhilePending: true,
      title: zh ? '正在展开悬赏卷轴 · 点验今日目标…' : 'Unfolding Quest Scroll & Daily Goals…',
      subtitle: zh ? '正在载入垂钓悬赏与赛事进度' : 'Loading angling quests & tourney ledger',
      kicker: 'ANGLING QUESTS',
      minMs: 260
    }, () => ensureOptionalSystems()).then(() => {
      if (meta && meta.open && meta !== ui.meta) return;
      if (ui.meta && ui.meta.__live && ui.meta.open) ui.meta.open(...args);
    });
  },
  tourList(...args) {
    const zh = profile.settings.lang !== 'en';
    void showCuteSceneLoader({
      id: 'tour-open',
      blockWhilePending: true,
      title: zh ? '正在搭设锦标赛擂台 · 核对赛程榜单…' : 'Setting Up Tournament Stage…',
      subtitle: zh ? '正在载入水域锦标赛席位' : 'Loading tournament brackets',
      kicker: 'TOURNAMENT',
      minMs: 260
    }, () => ensureOptionalSystems()).then(() => {
      if (ui.meta && ui.meta.__live && ui.meta.tourList) ui.meta.tourList(...args);
    });
  }
};
let music = { on: profile.settings.music !== false, update() {}, win() {} };
ui.photo = photo;
ui.meta = meta;
ui.music = music;
ui.dex = (initialOpts = null) => {
  if (dexGuideRef) return dexGuideRef.open(initialOpts);
  const zh = profile.settings.lang !== 'en';
  void showCuteSceneLoader({
    id: 'dex-lazy',
    blockWhilePending: true,
    title: zh ? '正在翻阅水墨鱼谱 · 唤醒 3D 鱼模…' : 'Opening Song-Ink Fish Guide · Waking 3D Specimen…',
    subtitle: zh ? '正在载入垂钓博物志与鱼拓卷轴' : 'Loading Naturalist Field Guide modules',
    kicker: 'NATURALIST COMPENDIUM',
    minMs: 280
  }, () => ensureOptionalSystems()).then(() => {
    if (dexGuideRef) dexGuideRef.open(initialOpts);
    else if (typeof fallbackDex === 'function') fallbackDex();
  });
  return null;
};
async function ensureDevPanel(active = false) {
  if (!isDev && !active) return null;
  if (!createDevPanelFactory) {
    const mod = await import('./dev_slimshi.js');
    createDevPanelFactory = mod.createDevPanel || null;
  }
  if (!devPanel && createDevPanelFactory) devPanel = createDevPanelFactory(game, ui, engine);
  if (devPanel && devPanel.setActive) devPanel.setActive(active);
  return devPanel;
}
bus.on('play-mode-changed', (on) => {
  if (on) void ensureDevPanel(true);
  else if (devPanel && devPanel.setActive) devPanel.setActive(false);
});
bus.on('landed', (c) => { if (c && c.kind === 'fish') music.win(); });
setSound(profile.settings.sound, profile.settings.volume);

async function loadOptionalSystems() {
  markBootPhase('optional-start');
  await idleYield();
  const [photoMod, metaMod, musicMod, dexMod] = await Promise.all([
    import('./photo_slimshi.js'),
    import('./meta_slimshi.js'),
    import('./music_slimshi.js'),
    import('./dexguide_slimshi.js')
  ]);
  markBootPhase('optional-ui');
  photo = photoMod.createPhoto(game, engine, ui);
  ui.photo = photo;
  const rawMeta = metaMod.createMeta(game, ui);
  const origMetaOpen = rawMeta.open ? rawMeta.open.bind(rawMeta) : null;
  const origTourList = rawMeta.tourList ? rawMeta.tourList.bind(rawMeta) : null;
  if (origMetaOpen) {
    rawMeta.open = (...args) => {
      const zh = profile.settings.lang !== 'en';
      const res = origMetaOpen(...args);
      void showCuteSceneLoader({
        id: 'meta-open',
        title: zh ? '正在展开悬赏卷轴 · 点验今日目标…' : 'Unfolding Quest Scroll & Daily Goals…',
        subtitle: zh ? '正在点染悬赏任务与成就进度' : 'Preparing daily quests & milestones',
        kicker: 'ANGLING QUESTS',
        minMs: 240
      });
      return res;
    };
  }
  if (origTourList) {
    rawMeta.tourList = (...args) => {
      const zh = profile.settings.lang !== 'en';
      const res = origTourList(...args);
      void showCuteSceneLoader({
        id: 'tour-open',
        title: zh ? '正在搭设锦标赛擂台 · 核对赛程榜单…' : 'Setting Up Tournament Stage…',
        subtitle: zh ? '正在同步水域竞技积分席' : 'Preparing live tournament standings',
        kicker: 'TOURNAMENT',
        minMs: 240
      });
      return res;
    };
  }
  rawMeta.__live = true;
  meta = rawMeta;
  ui.meta = meta;
  const liveMusic = musicMod.createMusic();
  liveMusic.on = profile.settings.music !== false;
  music = liveMusic;
  ui.music = music;
  dexGuideRef = dexMod.createDexGuide(game, ui);
  ui.dex = dexGuideRef.open;
  if (typeof window !== 'undefined' && window.__fida) {
    window.__fida.photo = photo;
    window.__fida.meta = meta;
    window.__fida.music = music;
  }
  await idleYield();
  import('./analytics_slimshi.js').then(({ initVercelAnalytics }) => initVercelAnalytics(game)).catch(() => null);
  if (isDev) void ensureDevPanel(false);
  setTimeout(() => {
    import('./social_slimshi.js').catch(() => null);
    import('./cooppresence_slimshi.js').catch(() => null);
  }, 0);
  markBootPhase('optional-done');
}

// loading: textures report through three's default manager
let loadedOnce = false;
THREE.DefaultLoadingManager.onProgress = (url, loaded, total) => ui.bootProgress(total ? loaded / total : 1);
THREE.DefaultLoadingManager.onLoad = () => { loadedOnce = true; };

// a live world behind the title screen
function bootInitialSpot() {
  if (bootInitialSpot.done) return;
  bootInitialSpot.done = true;
  markBootPhase('spot-load-start');
  game.load(initialSpot, initialMode);
  game.state = 'idle';
  if (ui.primeSpotThumbs) ui.primeSpotThumbs(initialSpot);
  queueIdleScanWarmup(initialSpot);
  markBootPhase('spot-load-done');
}
const directGo = params.has('go');
if (directGo) bootInitialSpot();
bus.on('spot-loaded', ({ spot }) => {
  if (spot && spot.id) queueIdleScanWarmup(spot.id);
});

const firstGesture = () => { initAudio(); window.removeEventListener('pointerdown', firstGesture); window.removeEventListener('keydown', firstGesture); };
window.addEventListener('pointerdown', firstGesture);
window.addEventListener('keydown', firstGesture);

const manual = params.has('manual');
let last = performance.now();
const canProcessFrame = createFrameGate();
let worldNeedsDraw = true;
bus.on('resize', () => { worldNeedsDraw = true; });
const bootStartAt = performance.now();
let frames = 0, bootShown = true;
const BOOT_TITLE_MIN_MS = 180;
const BOOT_TITLE_HARD_MS = 800;
let autoT = 0, autoN = 0, autoSum = 0, autoWorkSum = 0, autoCooldown = 0;
let curtainProbeT = 0, curtainProbeN = 0, curtainProbeWork = 0, curtainProbeLocked = false, curtainGatePrev = true;
const isAutoQuality = () => profile.settings.quality === 'auto' && !params.has('q');
bus.on('quality', () => {
  syncPerfHints();
  autoT = 0; autoN = 0; autoSum = 0; autoWorkSum = 0;
  curtainProbeT = 0; curtainProbeN = 0; curtainProbeWork = 0; curtainProbeLocked = false;
});
window.addEventListener('resize', syncPerfHints, { passive: true });

function frame(now, fixedDt = null, draw = true) {
  try {
    if (!manual && fixedDt == null && (document.hidden || !canProcessFrame(now, engine.quality.fpsCap))) return;
    // A full-screen menu hides the world: keep the last frame instead of redrawing it (game.render
    // checks this flag). Kitchen and catch reveal draw their own 3D and are never skipped.
    const worldCovered = fixedDt == null && !bootShown && !(ui.isCurtainOpen && ui.isCurtainOpen())
      && ui.coversWorld() && game.state !== 'cook' && game.state !== 'reveal';
    game.skipWorldDraw = worldCovered && !worldNeedsDraw;
    if (!game.skipWorldDraw) worldNeedsDraw = false;
    const rawDt = (now - last) / 1000;
    const dt = fixedDt != null ? fixedDt : Math.min(0.05, Math.max(0.0005, rawDt));
    last = now;
    const t0 = performance.now();
    const bootElapsed = now - bootStartAt;
    const curtainOpen = !!(ui.isCurtainOpen && ui.isCurtainOpen());
    const screenCovered = bootShown || curtainOpen;
    game.warmingCurtain = curtainOpen;
    const warmGate = screenCovered;
    if (warmGate !== curtainGatePrev) {
      curtainGatePrev = warmGate;
      curtainProbeT = 0; curtainProbeN = 0; curtainProbeWork = 0; curtainProbeLocked = false;
    }
    const activeAction = !warmGate && !!(
      game.netAnim
      || game.swingAnim
      || game.state === 'reveal'
      || game.state === 'cook'
      || (game.mode?.state === 'ready' && (input.down || game.mode.charge > 0))
      || (game.mode && ['casting', 'cast', 'bite', 'take', 'strike', 'striking', 'fight', 'landing', 'hand', 'tipland'].includes(game.mode.state))
    );
    const deferRuntimeMutations = !warmGate && (game.state === 'play' || game.state === 'reveal' || game.state === 'cook');
    setCustomTexMutationDefer(deferRuntimeMutations);
    setFishAssetMutationDefer(deferRuntimeMutations);
    let assetWork = 0;
    if (warmGate) {
      assetWork += flushCustomTexDecodeWork({ budgetMs: 7, maxTasks: 6 });
      assetWork += flushDeferredFishAssetWork({ budgetMs: 8, maxTasks: 12 });
      assetWork += flushCustomTexGPU(engine.renderer, 24);
      assetWork += flushDeferredCustomTexMutations(24);
    } else if (!activeAction) {
      // Decode + GPU upload stay cheap on idle frames; never mutate PBR map slots mid-play.
      assetWork += flushCustomTexDecodeWork({ budgetMs: 1.5, maxTasks: 1 });
      assetWork += flushCustomTexGPU(engine.renderer, 1);
      if (!deferRuntimeMutations) {
        assetWork += flushDeferredCustomTexMutations(1);
        assetWork += flushDeferredFishAssetWork({ budgetMs: 2.0, maxTasks: 1 });
      }
    }
    const warmupStage = game.warmup?.status.stage;
    if (game.warmup && !game.warmup.status.ready && (warmGate || (!deferRuntimeMutations && !activeAction))) {
      const warmBudgetMs = warmGate ? 10 : 2.5;
      const warmDeadline = performance.now() + warmBudgetMs;
      const maxPasses = warmGate ? 8 : 1;
      const stepDt = warmGate ? Math.max(0.016, dt) : 0.004;
      for (let i = 0; i < maxPasses && !game.warmup.status.ready; i++) {
        game.warmup.update(stepDt);
        if (performance.now() >= warmDeadline) break;
      }
    }

    if (bootShown && ui.bootDetail) {
      const frameFrac = clamp(frames / 2, 0, 1);
      const timeFrac = clamp(bootElapsed / BOOT_TITLE_MIN_MS, 0, 1);
      const quickProg = clamp(0.82 + (frameFrac * 0.55 + timeFrac * 0.45) * 0.16, 0.82, 0.985);
      ui.bootDetail(quickProg, '正在展开水墨卷轴…', 'Opening Song-ink title scroll…');
    }

    updateGamepadSlimshi(dt);
    game.update(dt);
    engine.renderer.info.autoReset = false;
    let armedLiveBake = false;
    if (draw) {
      engine.renderer.info.reset();
      try {
        if (screenCovered && game.warmup && game.warmup.beginLiveBakeFrame) {
          armedLiveBake = !!game.warmup.beginLiveBakeFrame();
        }
        game.render();
      } finally {
        if (armedLiveBake && game.warmup && game.warmup.endLiveBakeFrame) game.warmup.endLiveBakeFrame();
      }
    }
    ui.update(dt);
    meta.update(dt);
    music.update(dt, game);
    if (devPanel) devPanel.update(dt);
    input.endFrame();
    const workMs = performance.now() - t0;
    engine.sample(workMs);
    frames++;

    // Let the curtain settle, then space out requests on frames with spare budget.
    if (warmGate) {
      terrainTexNextAt = now + 250;
    } else if (game.state === 'play' && fixedDt == null && draw && !document.hidden
        && !activeAction && !assetWork && rawDt < 0.030 && workMs < 24) {
      warmSharedTerrainTextures(now);
    }

    // Measure real scene frames after shader warmup or while warmup is waiting on I/O.
    // A short clean window fits under the curtain without extending the load.
    const warmupStatus = game.warmup?.status;
    const waitingOnAssets = warmupStage === 'wait-scans' || warmupStage === 'wait-customtex';
    const steadyScene = warmupStage === warmupStatus?.stage && (warmupStatus?.ready || waitingOnAssets);
    if (isAutoQuality() && !curtainProbeLocked && curtainOpen && game.state === 'play'
        && fixedDt == null && !document.hidden && draw && !assetWork && !armedLiveBake
        && steadyScene && game.preBakeYaw == null) {
      curtainProbeT += dt;
      curtainProbeN++;
      curtainProbeWork += workMs;
      if (curtainProbeT >= 0.25 && curtainProbeN >= 8) {
        const avgWork = curtainProbeWork / curtainProbeN;
        const cur = engine.quality.name;
        curtainProbeT = 0; curtainProbeN = 0; curtainProbeWork = 0;
        if (cur === 'high' && avgWork > 23) {
          engine.setQuality('medium');
        } else if (cur === 'medium' && avgWork > 29) {
          engine.setQuality('low');
        } else {
          curtainProbeLocked = true;
        }
      }
    }

    if (bootShown) {
      const readyForTitle = frames >= 2 && bootElapsed >= BOOT_TITLE_MIN_MS;
      const forceBootExit = bootElapsed >= BOOT_TITLE_HARD_MS;
      if (readyForTitle || forceBootExit || manual) {
        bootShown = false;
        game.warmingCurtain = false;
        game.preBakeYaw = null;
        ui.hideBoot();
        markBootPhase('boot-done');
        if (directGo) {
          ui.go(initialSpot, initialMode, { reuseLoaded: !!game.spot });
        } else {
          ui.title();
        }
      }
    }

    // During play we only touch zero-recompile knobs (reflection / shadow refresh cadence), never MSAA/composer quality.
    if (isAutoQuality() && !bootShown && !game.warmingCurtain && fixedDt == null && !document.hidden && rawDt < 0.25) {
      if (autoCooldown > 0) autoCooldown -= dt;
      else if (!assetWork && game.state === 'play' && game.applyRuntimePerfGuard) {
        autoT += dt; autoN++; autoSum += dt; autoWorkSum += workMs;
        if (autoT >= 3.0 && autoN >= 45) {
          const avgDt = autoSum / autoN;
          const avgWork = autoWorkSum / autoN;
          autoT = 0; autoN = 0; autoSum = 0; autoWorkSum = 0;
          game.applyRuntimePerfGuard(avgDt, avgWork);
          autoCooldown = 10;
        }
      }
    } else if (game.applyRuntimePerfGuard && game.perfGuardLevel) {
      game.applyRuntimePerfGuard(0.016, 12);
    }
  } finally {
    if (!manual && fixedDt == null) requestAnimationFrame(frame);
  }
}
if (!manual) requestAnimationFrame(frame);

/* A handle for scripted play-testing. */
markBootPhase('exports-ready');
window.game = game;
window.ui = ui;
window.__fida = {
  engine, game, ui, profile, input, THREE, bus, photo, meta, music, sfx, gamepad,
  portal: null,
  step(n = 1, dt = 1 / 30) {
    const out = [];
    for (let i = 0; i < n; i++) { const a = performance.now(); frame(a, dt); out.push(Math.round(performance.now() - a)); }
    return out;
  },
  /* simulate n frames without drawing, then draw one */
  sim(n = 1, dt = 1 / 30) { for (let i = 0; i < n; i++) frame(performance.now(), dt, i === n - 1); return this.state(); },
  tick(dt = 1 / 30) { frame(performance.now(), dt, false); },
  forceBite() { const m = game.mode; if (m) { m.nextBiteIn = 0; m.nextFollow = 0; } return true; },
  /* drive the same input object the game reads */
  hold(on) { if (on) { input.down = true; input.pressed = true; } else { input.down = false; input.released = true; } },
  aim(nx, ny) { input.nx = nx; input.ny = ny; },
  key(code) { input.keyPressed.add(code); },
  state() {
    const m = game.mode;
    return {
      screen: ui.screen && ui.screen.id, state: game.state, mode: game.modeId, spot: game.spotDef && game.spotDef.id,
      rig: m && m.state, signal: m && m.signal && m.signal.type, pending: m && m.pending && (m.pending.id || m.pending.kind),
      fight: m && m.fight ? { t: +m.fight.tension.toFixed(2), s: +m.fight.stamina.toFixed(2), d: +m.fight.dist.toFixed(2), canLand: m.fight.canLand, b: m.fight.behaviour, line: m.fight.lineKg } : null,
      segs: m && m.visibleSegs, coins: profile.coins, chum: profile.chum, reviews: profile.reviews, quality: engine.quality.name
    };
  }
};
installPortalSdk();
function ensureOptionalSystems() {
  if (!optionalSystemsPromise) {
    optionalSystemsPromise = loadOptionalSystems().catch((err) => {
      console.warn(err);
      return null;
    });
  }
  return optionalSystemsPromise;
}
setTimeout(() => {
  void ensureOptionalSystems();
}, 0);
