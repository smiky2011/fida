/* The game: one session at one swim with one method. Owns the camera, the rig, the
   chum and the blast, the net, and the hand-off to the catch reveal. */

import * as THREE from 'three';
import { bus, clamp, damp, lerp, rand, smooth, V } from './core_slimshi.js';
import { createSky, hourFor, nameAt, seasonOf, sunTimes } from './sky_slimshi.js';
import { SHARED } from './nature_slimshi.js';
import { SPOT_BUILDERS } from './spots_slimshi.js';
import { MODE_BUILDERS as MB1, ensureSnagRing, optimizeLiveFishGroup, releaseHookedFish } from './modes_slimshi.js';
import { MODE_BUILDERS2 } from './modes2_slimshi.js';
import { createSea } from './sea_slimshi.js';
const MODE_BUILDERS = { ...MB1, ...MODE_BUILDERS2, sea: createSea };
import { createFx, createLife } from './fx_slimshi.js';
import { createLife2 } from './life2_slimshi.js';
import { createWeatherFx } from './weather2_slimshi.js';
import { createReveal } from './reveal_slimshi.js';
import { createCook } from './cook_slimshi.js';
import { setSwimFish, lineDiameter, liftKgFor, hasRod as hasRodNow } from './gear_slimshi.js';
import { createLandingNet } from './net_slimshi.js';
import { createSeaGaff, createHarpoonRig, quintic, evalClampedSpline3D } from './gaff_slimshi.js';
import { disposeTree } from './props_slimshi.js';
import { buildFish, LOOKS } from './fish_slimshi.js';
import { profile, save, recordCatch, heatNow, checkAchievements, makeFish, env, lineFor, isHandsOptedIn, isDev, luck } from './profile_slimshi.js';
import { SPOTS, SPECIES } from './content_slimshi.js';
import { initAudio, setAmbience, updateAudio, sfx, setContinuous, setLineState } from './audio_slimshi.js';
import { createAquarium } from './aquarium_slimshi.js';
import { createFeel } from './feel_slimshi.js';
import { createBody, holdsFor, createLowerBody } from './body_slimshi.js';
import { createWarmup } from './warmup_slimshi.js';
import { createSightFishing } from './sightfish_slimshi.js';
import { flushCustomTexGPU } from './customtex_slimshi.js';
import { enforceCameraSafeShell, obstacleRodLift, resolveFishRestHeight, sampleNetObstacle } from './contact_slimshi.js';
import { createWalkShoreSystem } from './walkshore_slimshi.js';
import { preloadScansForSpot, scanWarmProgress } from './scan_slimshi.js';
import { instrumentBayPip } from './layout_slimshi.js';

/* the day of the year a season stands for; the frozen lake is always winter */
export function seasonDayOf(season, spotId) {
  if (spotId === 'ice') return 20;
  const d = { spring: 105, summer: 196, autumn: 288, winter: 20 }[season];
  if (d) return d;
  // 'auto': today's date
  const now = new Date(), start = new Date(now.getFullYear(), 0, 0);
  return Math.floor((now - start) / 86400000);
}

function mobileFirstPersonComfort(aspectHint = 1) {
  let coarse = false;
  try { coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches; } catch (_) { coarse = false; }
  const w = typeof window !== 'undefined' ? window.innerWidth || 0 : 0;
  const h = typeof window !== 'undefined' ? window.innerHeight || 0 : 0;
  const shortEdge = Math.min(w || 0, h || 0);
  const aspect = Number.isFinite(aspectHint) && aspectHint > 0 ? aspectHint : (w && h ? w / h : 1);
  const handsetK = coarse ? 1 : clamp((760 - shortEdge) / 220, 0, 1);
  const narrowK = clamp((0.92 - aspect) / 0.30, 0, 1);
  const strength = Math.max(handsetK, narrowK);
  return {
    active: strength > 0.01,
    retreat: lerp(0.06, 0.18, strength),
    fovBoost: lerp(3.0, 7.0, strength)
  };
}

export function createGame(engine, input) {
  const renderer = engine.renderer;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, engine.width / engine.height, 0.03, 6000);
  camera.layers.enable(1);
  const sky = createSky(scene, renderer);
  const fx = createFx(scene);
  // Prevent duplicate `attribute vec4 color` GLSL redefinition on custom wake ShaderMaterials
  scene.traverse((o) => {
    const m = o && o.material;
    if (m && m.isShaderMaterial && m.vertexColors && typeof m.vertexShader === 'string' && /attribute\s+vec4\s+color\b/.test(m.vertexShader)) {
      m.vertexColors = false;
      m.needsUpdate = true;
    }
  });
  const reveal = createReveal(engine, scene);
  engine.extraPasses.push(reveal.pass);
  // the kitchen: a landed fish can be cooked in one of four kitchens (cook_slimshi.js)
  const cook = createCook(engine);
  engine.extraPasses.push(cook.pass);
  engine.resize();
  bus.on('resize', (w, h) => { camera.aspect = w / h; camera.updateProjectionMatrix(); reveal.resize(); cook.resize(); });

  /* The first-person hands & lower body are ONLY enabled when ?hands=1 is in URL OR
     the player explicitly opted in via Settings (showHands === true && handsUserOptIn === true). */
  const urlHands = new URLSearchParams(location.search).get('hands') === '1';
  let handsEnabled = urlHands || isHandsOptedIn(profile);
  let arms = handsEnabled ? createBody(scene) : null;
  let legs = handsEnabled ? createLowerBody(scene) : null;
  const net = createLandingNet();
  net.group.visible = false;
  const gaff = createSeaGaff();
  gaff.group.visible = false;
  const harpoon = createHarpoonRig();
  harpoon.group.visible = false;
  scene.add(net.group, gaff.group, harpoon.group);

  if (profile.settings && profile.settings.lookSens == null) profile.settings.lookSens = 1.15;

  const game = {
    engine, scene, camera, sky, fx, reveal, input,
    spot: null, spotDef: null, mode: null, modeId: 'tai', water: null, life: null,
    time: 0, timeName: 'morning', weatherName: 'clear',
    camYaw: 0, camPitch: -0.1, lookYaw: 0, lookPitch: 0, fov: 50, shake: 0,
    chum: { until: 0, strength: 0, at: new THREE.Vector3() }, scared: false, scaredUntil: 0,
    state: 'idle',        // idle (menus over a live scene) | play | reveal
    catch: null, pipOn: profile.settings.pipOn !== false, polarized: !!profile.settings.polarized, paused: false,
    warmingCurtain: false, preBakeYaw: null, walkIn: null, liveBakeActive: false, perfGuardLevel: 0,
    raidScoopLock: false, netGroup: net.group,
    scanWarmStatus: { spotId: null, ready: true, pending: 0, done: 0, total: 0 },
    floaters: [],         // blasted fish floating belly up
    view: 'swim', aq: null
  };
  const _inertWalkInput = { keys: new Set(), hit: () => false };
  function setRaidScoopLock(on) {
    const lock = !!on;
    game.raidScoopLock = lock;
    if (lock && game.modeId === 'raid' && game.mode && game.mode.hideIdleRigForScoop) {
      game.mode.hideIdleRigForScoop();
    }
  }
  game.setRaidScoopLock = setRaidScoopLock;
  if (typeof window !== 'undefined') {
    const blockRaidUiEvent = (e) => {
      if (!game.raidScoopLock) return;
      const t = e && e.target;
      if (t && typeof t.closest === 'function' && t.closest('#curtain')) return;
      if (e.type === 'keydown' || (t && typeof t.closest === 'function' && t.closest('#hud, #ui'))) {
        e.stopPropagation();
        if (e.cancelable) e.preventDefault();
      }
    };
    for (const evName of ['pointerdown', 'mousedown', 'touchstart', 'click', 'wheel', 'keydown']) {
      window.addEventListener(evName, blockRaidUiEvent, { capture: true, passive: false });
    }
  }
  game.walkshore = createWalkShoreSystem(game);

  function applyPerfGuardToWaters(level = 0) {
    const waters = [game.water, ...((game.spot && game.spot.extraWater) || [])];
    for (const w of waters) {
      if (!w || !w.uniforms || !w.uniforms.uUseRefl) continue;
      if (w._perfBaseRefl == null) w._perfBaseRefl = w.uniforms.uUseRefl.value;
      w.uniforms.uUseRefl.value = level >= 1 ? 0 : w._perfBaseRefl;
    }
  }

  // Frame intervals are capped (30/60 fps by tier), so a long interval no longer means a slow
  // device: judge only the measured work time. avgDt is still accepted for the existing callers.
  game.applyRuntimePerfGuard = (avgDt = 0, avgWork = 0) => {
    let level = 0;
    if (avgWork > 23) level = 1;
    if (avgWork > 29) level = 2;
    if (level === game.perfGuardLevel) return level;
    game.perfGuardLevel = level;
    applyPerfGuardToWaters(level);
    return level;
  };

  game.lookSens = () => clamp(Number(profile.settings && profile.settings.lookSens) || 1.15, 0.4, 2.2);
  game.obstacleRodLift = (base, yaw, pitch, len, maxLift = 0.92) => obstacleRodLift(game, base, yaw, pitch, len, maxLift);
  game.enforceCamSafe = (p, minR = 0.36) => enforceCameraSafeShell(p, camera.position, minR, game.camYaw + game.lookYaw);

  let _inSeaStationDispatch = false;
  bus.on('sea-station', (info) => {
    if (typeof info === 'string') {
      if (!_inSeaStationDispatch && game.spot && game.spot.setStation) {
        _inSeaStationDispatch = true;
        try { game.spot.setStation(info); } finally { _inSeaStationDispatch = false; }
      }
      return;
    }
    if (!info || !Number.isFinite(info.yaw)) return;
    const targetPitch = Number.isFinite(info.pitch) ? info.pitch : game.camPitch;
    if (info.instant || game.state === 'idle' || game.warmingCurtain) {
      game.camYaw = info.yaw;
      game.camPitch = targetPitch;
      game.lookYaw = 0;
      game.lookPitch = 0;
      game.stationAnim = null;
      return;
    }
    const fromYaw = Math.atan2(Math.sin(game.camYaw + game.lookYaw), Math.cos(game.camYaw + game.lookYaw));
    const fromPitch = clamp(game.camPitch + game.lookPitch, -1.08, 0.98);
    game.camYaw = fromYaw;
    game.camPitch = fromPitch;
    game.lookYaw = 0;
    game.lookPitch = 0;
    game.stationAnim = {
      t: 0,
      dur: 0.52,
      fromYaw,
      toYaw: info.yaw,
      fromPitch,
      toPitch: targetPitch
    };
  });

  bus.on('dev-target-mismatch', (info) => {
    if (!info || !game.ui || typeof game.ui.toast !== 'function') return;
    const zh = !profile.settings || profile.settings.lang !== 'en';
    const msg = zh ? info.toastZh : info.toastEn;
    if (msg) game.ui.toast(msg, { tone: 'bad' });
  });

  game.setPolarized = (on) => {
    game.polarized = !!on;
    profile.settings.polarized = game.polarized;
    save();
    bus.emit('polarized-toggled', game.polarized);
  };

  game.startWalkIn = (dur = 1.28) => {
    game.walkIn = { t: 0, dur, steps: 0 };
  };

  /* ---------- the home aquarium & dynamic first-person hands ---------- */
  game.feel = null;
  game.arms = arms;
  game.legs = legs;
  game.isHandsEnabled = () => handsEnabled;
  function ensureBodyMeshes() {
    if (!arms) {
      arms = createBody(scene);
      if (game.persistent) {
        game.persistent.add(arms.right.group);
        game.persistent.add(arms.left.group);
        game.persistent.add(arms.chest);
      }
      game.arms = arms;
    }
    if (!legs) {
      legs = createLowerBody(scene);
      if (game.persistent) {
        game.persistent.add(legs.group);
      }
      game.legs = legs;
    }
  }
  game.setHandsVisible = (on, { userOptIn } = {}) => {
    const want = !!on;
    if (want) {
      profile.settings.handsUserOptIn = userOptIn !== false;
      profile.settings.showHands = !!profile.settings.handsUserOptIn;
    } else {
      profile.settings.showHands = false;
      if (userOptIn === false) profile.settings.handsUserOptIn = false;
    }
    handsEnabled = urlHands || isHandsOptedIn(profile);
    if (handsEnabled) ensureBodyMeshes();
    if (arms && arms.setVisible) arms.setVisible(handsEnabled && game.state === 'play' && game.view === 'swim');
    if (legs && legs.setVisible) legs.setVisible(handsEnabled && game.state === 'play' && game.view === 'swim' && !(game.spot && game.spot.boat));
    save();
  };
  bus.on('profile-restored', () => {
    handsEnabled = urlHands || isHandsOptedIn(profile);
    if (handsEnabled) ensureBodyMeshes();
    if (arms && arms.setVisible) arms.setVisible(handsEnabled && game.state === 'play' && game.view === 'swim');
    if (legs && legs.setVisible) legs.setVisible(handsEnabled && game.state === 'play' && game.view === 'swim' && !(game.spot && game.spot.boat));
    if (profile.settings.pipOn !== undefined) game.pipOn = profile.settings.pipOn !== false;
  });
  ensureSnagRing(game);
  game.isActiveAction = () => !!(
    game.netAnim
    || game.swingAnim
    || game.raidScoopLock
    || game.state === 'reveal'
    || game.state === 'cook'
    || (game.mode && ['casting', 'cast', 'bite', 'take', 'strike', 'striking', 'fight', 'landing', 'hand', 'tipland', 'netting'].includes(game.mode.state))
  );
  game.reelGear = 3;
  game.openAquarium = (sceneMode) => {
    if (!game.aq) game.aq = createAquarium(engine);
    if (game.aq.setExternalEnvironment) game.aq.setExternalEnvironment(scene.environment);
    const wantMode = sceneMode || (profile.settings && profile.settings.aqMode) || 'pond';
    if (game.aq.setSceneMode) game.aq.setSceneMode(wantMode);
    game.aq.fill(profile.aquarium);
    if (game.aq.setDishes) {
      const dishes = game.social && game.social.myDishes ? game.social.myDishes() : [];
      game.aq.setDishes(dishes);
    }
    if (game.aq.setOwner) game.aq.setOwner(null);
    game.uiBlockAq = false;
    game.view = 'aquarium';
  };
  game.closeAquarium = () => { game.uiBlockAq = false; game.view = 'swim'; };

  /* ---------- loading ---------- */

  function primeSpotScans(spotId) {
    const tag = `${spotId}|${Date.now()}|${Math.random().toString(36).slice(2, 8)}`;
    const initProg = scanWarmProgress(spotId);
    game.scanWarmTag = tag;
    game.scanWarmStatus.spotId = spotId;
    game.scanWarmStatus.done = initProg.done;
    game.scanWarmStatus.total = initProg.total;
    game.scanWarmStatus.pending = initProg.ready ? 0 : 1;
    game.scanWarmStatus.ready = initProg.ready;
    const p = preloadScansForSpot(spotId);
    game.pendingScanWarmup = p;
    p.catch(() => null).finally(() => {
      Promise.resolve().then(() => {
        if (game.scanWarmTag !== tag || game.scanWarmStatus.spotId !== spotId) return;
        const endProg = scanWarmProgress(spotId);
        game.scanWarmStatus.done = endProg.done;
        game.scanWarmStatus.total = endProg.total;
        game.scanWarmStatus.pending = 0;
        game.scanWarmStatus.ready = true;
        bus.emit('scan-preload-ready', { spotId });
      });
    });
    return p;
  }

  game.load = (spotId, modeId) => {
    setRaidScoopLock(false);
    game.netAnim = null; game.swingAnim = null; game.netPose = null;
    net.group.visible = false; gaff.group.visible = false; harpoon.group.visible = false;
    if (typeof game.onBeforeSpotLoad === 'function') game.onBeforeSpotLoad(spotId);
    game.warmingCurtain = true;
    game.liveBakeActive = false;
    game.perfGuardLevel = 0;
    // leaving mid-fight must not leave the reel whine, drag scream or line whoosh running
    setContinuous({});
    setLineState(0, 0, 0.25, 0, 0, modeId || game.modeId);
    // everything the last swim and method put in the scene (rod, line, float, hooked fish,
    // holes, bolts...) is freed with it: mode.dispose() only takes them out of the scene
    const transient = game.persistent ? scene.children.filter((c) => !game.persistent.has(c) && !(c.userData && c.userData.keep) && (!game.spot || c !== game.spot.root)) : [];
    if (game.mode) { game.mode.dispose(); game.mode = null; }
    if (game.spot) { scene.remove(game.spot.root); game.spot.dispose(); disposeTree(game.spot.root); }
    if (game.life) game.life.dispose();
    if (game.life2) { game.life2.dispose(); game.life2 = null; }
    for (const c of transient) { if (c.parent) c.parent.remove(c); disposeTree(c); }
    game.floaters.forEach((f) => { if (!f.keep) releaseHookedFish(game, f.model); }); game.floaters = [];
    if (game.blastAnim) { scene.remove(game.blastAnim.stick || game.blastAnim); game.blastAnim = null; }
    game.murkUntil = 0; game.murkSave = null; game.ownerComing = 0;
    const def = SPOTS.find((s) => s.id === spotId) || SPOTS[1];
    primeSpotScans(def.id);
    const build = SPOT_BUILDERS[def.id] || SPOT_BUILDERS.reservoir;
    // a raid on a real player's pond (social_slimshi.js) passes their name and fish in
    const spot = build({ quality: engine.quality, fx, sky, social: def.id === 'neighbor' && game.social ? game.social.raidInfo() : null });
    spot.id = def.id;
    game.spot = spot; game.spotDef = def; game.water = spot.water;
    scene.add(spot.root);
    scene.fog = spot.fog;
    sky.fog = spot.fog;
    sky.focus.copy(spot.angler).add(new THREE.Vector3(0, 0, -10));
    game.timeName = profile.settings.timeOverride || def.time || spot.defaults.time;
    game.weatherName = profile.settings.weatherOverride || def.weather || spot.defaults.weather;
    // the swim runs on a clock: the named start time becomes an hour on today's sun path
    game.day = seasonDayOf(profile.settings.season, def.id);
    // what lives here sets the default hook until the player picks one
    setSwimFish(Object.values(SPECIES).filter((s) => (s.where[def.id] || 0) > 0 && !s.boss).map((s) => s.a * Math.pow(s.len[1], s.b) / 1000));
    game.hour = hourFor(game.timeName, game.day);
    sky.setTime(game.timeName, game.weatherName, true);
    sky.setClock(game.hour, game.day, game.weatherName);
    fx.water = spot.water;
    fx.setRain(sky.weather.rain);
    game.life = createLife(scene, spot, fx, { sea: def.id === 'harbor' });
    game.life2 = createLife2(game, spot);
    applyPerfGuardToWaters(0);
    // things that can stand between the float camera and the float
    game.occluders = [];
    spot.root.traverse((o) => {
      if ((o.isMesh || o.isInstancedMesh) && !o.userData.terrain && !o.userData.ridge && o !== spot.water.mesh && o.castShadow) game.occluders.push(o);
    });
    game.frameYaw = 0; game.framePitch = 0; game.stationAnim = null;
    game.modeId = def.modes.includes(modeId) ? modeId : def.modes[0];
    game.camYaw = Math.atan2(-spot.look.x, -spot.look.z);
    game.camPitch = Math.asin(clamp(spot.look.y, -1, 1));
    game.lookYaw = 0; game.lookPitch = 0;
    game.mode = MODE_BUILDERS[game.modeId](game);
    if (game.walkshore && game.walkshore.onSpotLoaded) game.walkshore.onSpotLoaded();
    game.chum.until = 0; game.chum.balls = [];
    for (const f of game.chum.flights || []) scene.remove(f.ball); game.chum.flights = [];
    game.scared = false;
    profile.lastSpot = def.id; profile.lastMode = game.modeId; save();
    if (game.mode.setGlow) game.mode.setGlow(sky.current.night);
    setAmbience(ambienceOf(), { night: TIMES_NIGHT[game.timeName] || 0, rain: sky.weather.rain });
    bus.emit('spot-loaded', { spot: def, mode: game.modeId });
  };
  const TIMES_NIGHT = { dusk: 0.3, night: 1 };
  const ambienceOf = () => {
    const id = game.spotDef && game.spotDef.id;
    return (game.spot && game.spot.ambience) || (id === 'harbor' ? 'sea' : id === 'ditch' ? 'ditch' : 'pond');
  };

  game.setMode = (modeId) => {
    if (game.raidScoopLock) return;
    if (!game.spotDef || !game.spotDef.modes.includes(modeId)) return;
    game.warmingCurtain = true;
    game.liveBakeActive = false;
    game.perfGuardLevel = 0;
    setContinuous({});
    setLineState(0, 0, 0.25, 0, 0, modeId);
    const transient = game.persistent ? scene.children.filter((c) => !game.persistent.has(c) && !(c.userData && c.userData.keep) && c !== game.spot.root && !(game.life && game.life.owns && game.life.owns(c)) && !(game.life2 && game.life2.owns && game.life2.owns(c))) : [];
    if (game.mode) game.mode.dispose();
    for (const c of transient) { if (c.parent) c.parent.remove(c); disposeTree(c); }
    game.modeId = modeId;
    game.mode = MODE_BUILDERS[modeId](game);
    applyPerfGuardToWaters(0);
    profile.lastMode = modeId; save();
    if (game.mode.setGlow) game.mode.setGlow(sky.current.night);
    bus.emit('spot-loaded', { spot: game.spotDef, mode: modeId });
  };

  /* time of day. One game day lasts profile.settings.dayMinutes real minutes (15 by default);
     the sun follows its real path for the season, so light and shadow move as they should. */
  game.timeFlow = profile.settings.timeFlow !== false;
  game.dayMinutes = profile.settings.dayMinutes || 15;
  /* the reel's drag this method: a share of the line's rating, set any time (Q/E or Shift+wheel)
     and applied to the fight that is running, so it never disagrees with the HUD number */
  game.dragFrac = () => {
    const d = profile.drag && profile.drag[game.modeId];
    return d != null ? clamp(d, 0.15, 0.9) : 0.45;
  };
  function applyDrag() {
    const m = game.mode;
    if (!m || !m.fight) return;
    const f = m.fight;
    if (f.dragKg == null) return;                 // a pole has no reel to slip
    const lk = f.lineKg || game.modeLineKg || 9;
    f.dragKg = clamp(lk * game.dragFrac(), lk * 0.12, lk * 0.95);
    if (typeof m.drag === 'number') m.drag = f.dragKg;   // the sea keeps its own copy; keep them one number
  }
  game.day = 105; game.hour = 9;
  game.setHour = (h) => { game.hour = ((h % 24) + 24) % 24; sky.setClock(game.hour, game.day, game.weatherName); flowName(); };
  game.setSeason = (season) => { profile.settings.season = season; save(); game.day = seasonDayOf(season, game.spotDef && game.spotDef.id); sky.setClock(game.hour, game.day, game.weatherName); flowName(); bus.emit('season', seasonOf(game.day)); };
  game.season = () => seasonOf(game.day);
  game.sun = () => sunTimes(game.day);
  function flowName() {
    const n = nameAt(game.hour, game.day);
    if (n !== game.timeName) { game.timeName = n; if (game.onTimeFlow) game.onTimeFlow(n); }
  }
  game.tickClock = (dt) => {
    if (!game.timeFlow || game.state === 'reveal' || game.state === 'cook' || game.paused) return;
    game.hour = (game.hour + dt * 24 / (Math.max(1, game.dayMinutes) * 60)) % 24;
    if (sky.clock) sky.clock.hour = game.hour;
    flowName();
  };
  game.onTimeFlow = (name) => { fx.setRain(sky.weather.rain); if (game.mode && game.mode.setGlow) game.mode.setGlow(name === 'night' ? 1 : name === 'dusk' ? 0.4 : 0); setAmbience(ambienceOf(), { night: TIMES_NIGHT[name] || 0, rain: sky.weather.rain }); bus.emit('spot-loaded', { spot: game.spotDef, mode: game.modeId }); };
  game.setTime = (timeName, weatherName = game.weatherName) => {
    game.timeName = timeName; game.weatherName = weatherName;
    game.hour = hourFor(timeName, game.day || 105);
    sky.setTime(timeName, weatherName);
    sky.setClock(game.hour, game.day || 105, weatherName);
    fx.setRain(sky.weather.rain);
    if (game.mode && game.mode.setGlow) game.mode.setGlow(timeName === 'night' ? 1 : timeName === 'dusk' ? 0.4 : 0);
    setAmbience(ambienceOf(), { night: TIMES_NIGHT[timeName] || 0, rain: sky.weather.rain });
  };

  /* ---------- helpers used by the methods ---------- */

  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  game.waterHit = (nx, ny) => {
    ray.setFromCamera(V[0].set(nx, ny), camera);
    const hit = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, hit) ? hit : null;
  };
  /* 打窝. A ball of groundbait lands at a spot and sinks into a cloud on the bed. Fish find
     it over the next half minute, feed there for a few minutes, then drift off. The effect is
     local: only bait within a few metres of the spot gets the extra bites and bigger fish.
     Throws stack up to three balls. chumAt(p) is 0..1 for a point in the swim. */
  const CHUM_RADIUS = { tai: 3.2, lure: 7, sea: 10, ice: 2.5, fly: 0 };
  game.chumAt = (p) => {
    const c = game.chum;
    if (!c.balls || !c.balls.length || !p) return 0;
    let f = 0;
    for (const b of c.balls) {
      const age = game.time - b.t;
      if (age < 0) continue;
      const arrive = smooth(4, 30, age);                    // fish gather
      const fade = 1 - smooth(150, 300, age);               // food runs out
      const r = (CHUM_RADIUS[game.modeId] ?? 3) * (1 + Math.min(age, 120) / 240);   // the cloud spreads a little
      const d = Math.hypot(p.x - b.at.x, p.z - b.at.z);
      f += arrive * fade * Math.exp(-(d * d) / (r * r));
    }
    return clamp(f / 1.6, 0, 1);
  };
  // the old whole-swim number: how strong the strongest ball is right now (used by the HUD)
  game.chumActive = () => (game.mode && game.mode.baitPos ? game.chumAt(game.mode.baitPos()) : game.chumAt(game.target()));

  game.doChum = () => {
    if (profile.chum <= 0) { bus.emit('toast', 'noChum'); return false; }
    if (game.modeId === 'fly') { bus.emit('toast', 'chumFly'); return false; }
    // a method with its own way of chumming (at sea: cut bait thrown round the line)
    if (game.mode && game.mode.doChum) return game.mode.doChum();
    const target = game.target();
    profile.chum -= 1; save();
    const c = game.chum;
    c.balls = (c.balls || []).filter((b) => game.time - b.t < 300).slice(-2);
    // the ball is thrown by hand: it flies an arc, then hits the water
    const from = camera.position.clone().add(new THREE.Vector3(0.25, -0.2, 0).applyQuaternion(camera.quaternion));
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 1 }));
    ball.castShadow = true;
    scene.add(ball);
    // every ball in the air is tracked: a second throw must not orphan the first mid-flight
    (c.flights || (c.flights = [])).push({ ball, from, to: target.clone(), t: 0, dur: 0.35 + from.distanceTo(target) * 0.05 });
    sfx.whoosh(0.35);
    bus.emit('chum');
    return true;
  };
  function chumLanded(at) {
    const c = game.chum;
    c.balls.push({ at: at.clone(), t: game.time });
    c.at.copy(at); c.until = game.time + 300; c.strength = 1;
    fx.chum(at.x, at.z);
    sfx.plop(0.55);
    bus.emit('toast', 'chumOn');
    // a fish already on its way gets there sooner
    const m = game.mode;
    if (m && m.nextBiteIn != null && m.nextBiteIn > 8) m.nextBiteIn = 8 + (m.nextBiteIn - 8) * 0.4;
    if (m && m.nextFollow != null && m.nextFollow > 6) m.nextFollow = 6;
    if (m && m.nextFish != null && m.nextFish > 6) m.nextFish = 6;
  }
  /* the swim answers the chum: a flying ball, then bubbles from fish rooting in the cloud,
     the odd swirl at the surface, a faint stain in the water */
  let chumFxT = 0;
  function updateChum(dt) {
    const c = game.chum;
    if (c.flights && c.flights.length) for (let i = c.flights.length - 1; i >= 0; i--) {
      const f = c.flights[i]; f.t += dt;
      const u = Math.min(1, f.t / f.dur);
      f.ball.position.lerpVectors(f.from, f.to, u);
      f.ball.position.y += Math.sin(Math.PI * u) * (0.6 + f.from.distanceTo(f.to) * 0.08);
      f.ball.rotation.x += dt * 9;
      if (u >= 1) { scene.remove(f.ball); f.ball.geometry.dispose(); f.ball.material.dispose(); c.flights.splice(i, 1); f.to.y = 0; chumLanded(f.to); }
    }
    if (!c.balls || !c.balls.length || !game.water) return;
    chumFxT -= dt;
    if (chumFxT > 0) return;
    chumFxT = 0.12;
    for (const b of c.balls) {
      const age = game.time - b.t;
      const k = smooth(4, 30, age) * (1 - smooth(150, 300, age));
      if (k <= 0.02) continue;
      const r = 1.2 + Math.min(age, 120) / 60;
      if (Math.random() < k * 0.55) {
        const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * r;
        const x = b.at.x + Math.cos(a) * d, z = b.at.z + Math.sin(a) * d;
        const wy = game.water.heightAt(x, z, game.time);
        // a short chain of feeding bubbles from the bed
        fx.bubbles(x, wy - 0.8, z, 2 + ((Math.random() * 3) | 0));
        if (Math.random() < 0.5) game.water.addRipple(x, z, 0.08 + Math.random() * 0.06);
      }
      if (Math.random() < k * 0.03) { const a = Math.random() * 6.28; game.water.addRipple(b.at.x + Math.cos(a) * r * 0.6, b.at.z + Math.sin(a) * r * 0.6, 0.35); }
    }
  }

  /* The line hissing through the surface film. Only when the line's water entry is actually
     moving: a tight line dragging across the film on a retrieve, a fish taking line, a fly
     line getting pulled under. Computes exact horizontal entry velocity (vx, vz) with zero
     allocations, feeds 6-parameter telemetry to setLineState, and drives 1:1 V-spray wake. */
  let sliceT = 0;
  const lnTmp = new THREE.Vector3();
  let lnPrevRef = null, lnPrevPrimed = false, lnPrevX = 0, lnPrevZ = 0, lnVx = 0, lnVz = 0;
  function updateLineSfx(dt) {
    const m = game.mode;
    const ln = m && m.line;
    const diamMm = lineDiameter((profile.line && profile.line[game.modeId]) || 'l10');
    if (ln && ln.entry && ln.entryOnFilm) {
      const ex = ln.entry.x, ez = ln.entry.z;
      if (lnPrevPrimed && lnPrevRef === ln && dt > 1e-4) {
        const rvx = (ex - lnPrevX) / dt;
        const rvz = (ez - lnPrevZ) / dt;
        const rSpd = Math.hypot(rvx, rvz);
        if (Number.isFinite(rSpd) && rSpd < 24) {
          const k = 1 - Math.exp(-22 * dt);
          lnVx += (rvx - lnVx) * k;
          lnVz += (rvz - lnVz) * k;
        } else {
          lnVx = 0; lnVz = 0;
        }
      } else {
        lnVx = 0; lnVz = 0;
      }
      lnPrevRef = ln; lnPrevPrimed = true; lnPrevX = ex; lnPrevZ = ez;

      lnTmp.copy(ln.entry).project(camera);
      const pan = clamp(Number.isFinite(lnTmp.x) ? lnTmp.x : 0, -1, 1);
      const vx = lnVx, vz = lnVz;
      const speed = Math.hypot(vx, vz);
      const tight = clamp(ln.tension != null ? ln.tension : 0.4, 0, 1);
      const loadKg = ln.loadKg || 0;
      setLineState(pan, speed, diamMm, tight, loadKg, game.modeId);

      if (game.state !== 'play') return;
      if (speed > 0.35 && tight > 0.3) {
        const wy = game.water ? game.water.heightAt(ex, ez, game.time) : ln.entry.y;
        if (fx.lineWake) fx.lineWake(ex, wy, ez, vx, vz, tight);
      }
      // a line under tension sings; a slack one just slips
      const level = clamp(speed * 1.6 * (0.35 + tight * 0.9), 0, 1);
      sliceT -= dt;
      if (level < 0.35 || sliceT > 0) return;
      sliceT = 0.25;
      sfx.lineSlice(level);
    } else {
      lnPrevPrimed = false; lnVx = 0; lnVz = 0;
      setLineState(0, 0, diamMm, 0, 0, game.modeId);
    }
  }

  /* The last metres of a fight: a beaten fish at the surface wallows, its back and tail cut
     the film with a Kelvin V-wake, it gulps air and slaps, and every lunge sends a ring out. */
  let wakeT = 0, gulpT = 0;
  let endFishRef = null, endPrevX = 0, endPrevZ = 0, endVx = 0, endVz = 0;
  function updateEndgame(dt) {
    const m = game.mode, f = m && m.fight;
    if (!f || !m.fishPos || game.state !== 'play' || !game.water || (m.state !== 'fight' && m.state !== 'landing')) {
      endFishRef = null;
      return;
    }
    const p = m.fishPos, wy = game.water.heightAt(p.x, p.z, game.time);
    const subD = wy - p.y;
    const size = m.catch && m.catch.lengthCm ? m.catch.lengthCm / 100 : 0.3;
    if (m.fish && endFishRef === m.fish && dt > 1e-4) {
      const rvx = (p.x - endPrevX) / dt;
      const rvz = (p.z - endPrevZ) / dt;
      if (Math.hypot(rvx, rvz) < 22) {
        const k = 1 - Math.exp(-16 * dt);
        endVx += (rvx - endVx) * k;
        endVz += (rvz - endVz) * k;
      }
    } else {
      endFishRef = m.fish;
      endVx = 0; endVz = 0;
    }
    endPrevX = p.x; endPrevZ = p.z;

    // While leading the catch in during 'landing' (where fightFeel is paused), keep Kelvin wake alive
    if (m.state === 'landing' && game.modeId !== 'ice' && subD >= -0.04 && subD < Math.max(0.42, size * 0.75)) {
      if (Math.hypot(endVx, endVz) > 0.14 && fx.fishWake) {
        fx.fishWake(p.x, wy, p.z, endVx, endVz, size, Math.max(0, subD));
      }
    }

    const nearTop = subD < 0.35;
    if (!nearTop) return;
    wakeT -= dt; gulpT -= dt;
    if (wakeT <= 0) {
      wakeT = f.behaviour === 'run' ? 0.08 : 0.16;
      game.water.addRipple(p.x, p.z, 0.08 + size * 0.35 * (0.5 + (f.close || 0)));
      if (Math.random() < 0.35) fx.normal.spawn(p.x + rand(-0.1, 0.1), wy + 0.01, p.z + rand(-0.1, 0.1), { life: 0.5, vx: rand(-0.4, 0.4), vy: rand(0.4, 1.2), vz: rand(-0.4, 0.4), grav: 9.8, size: 0.02 + size * 0.03, alpha: 0.8, color: [0.86, 0.92, 0.94], water: 'above' });
    }
    // a spent fish gulps air and slaps its tail as it is led in
    if (gulpT <= 0 && f.stamina < 0.45) {
      gulpT = rand(0.7, 1.8) * (0.6 + f.stamina);
      fx.splash(p.x, p.z, 0.2 + size * 0.6);
      sfx.splash(0.12 + size * 0.3);
      if (Math.random() < 0.5) fx.bubbles(p.x, wy - 0.05, p.z, 4);
    }
  }

  /* Drive topwater popper / walking-the-dog pencil fluid trail on offshore sea mode */
  function updateSeaTopwaterFx() {
    const m = game.mode;
    if (game.state !== 'play' || game.modeId !== 'sea' || !m || m.rig !== 'topwater' || !game.water) return;
    if ((m.state === 'retrieve' || m.state === 'strike') && m.lurePos && m.lureVel) {
      const lv = m.lureVel;
      if (Math.hypot(lv.x, lv.z) > 0.12 && fx.lureTrail) {
        const lp = m.lurePos;
        const wy = game.water.heightAt(lp.x, lp.z, game.time);
        const kind = m.topLure === 'pencil' ? 'pencil' : 'popper';
        fx.lureTrail(lp.x, wy, lp.z, lv.x, lv.z, kind, 0);
      }
    }
  }

  game.target = () => {
    const m = game.mode;
    if (m && m.floatPos && m.state !== 'ready') return m.floatPos.clone();
    if (m && m.lurePos && m.state === 'retrieve') return m.lurePos.clone();
    // wherever the method's bait is (the jig under the boat, a live bait, a fly)
    if (m && m.baitPos) { const bp = m.baitPos(); if (bp) { const p = bp.clone(); p.y = 0; return p; } }
    const p = camera.position.clone().add(new THREE.Vector3(-Math.sin(game.camYaw), 0, -Math.cos(game.camYaw)).multiplyScalar(game.modeId === 'tai' ? 8.5 : 14));
    p.y = 0;
    return p;
  };

  /* ---------- dynamite ----------
     A stick is thrown, the fuse burns down out on the water, then the swim is blown. What
     happens after the bang is the part that matters: the pond is soured, everything else in
     it clears out for a minute, the dead fish float up belly first and can be scooped out
     with the net, and on someone else's pond the owner comes down to the bank. */
  const STICK_MAT = new THREE.MeshStandardMaterial({ color: 0xb0342a, roughness: 0.85 });
  const STICK_BAND = new THREE.MeshStandardMaterial({ color: 0xe6d9ba, roughness: 0.92 });
  const FUSE_MAT = new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 1 });
  const EMBER_MAT = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 2.6, 0.7) });
  function makeStick() {
    const g = new THREE.Group();
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.155, 16), STICK_MAT);
    g.add(wrap);
    for (let i = 0; i < 3; i++) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0274, 0.0274, 0.011, 16), STICK_BAND);
      band.position.y = -0.046 + i * 0.046; g.add(band);
    }
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.07, 6), FUSE_MAT);
    fuse.position.set(0.006, 0.108, 0); fuse.rotation.z = 0.32; g.add(fuse);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 6), EMBER_MAT);
    tip.position.set(0.018, 0.14, 0); g.add(tip);
    g.userData.tip = tip;
    return g;
  }

  game.blast = () => {
    if (game.raidScoopLock) return false;
    if (isDev) {
      profile.dynamite = Math.max(profile.dynamite || 0, 20);
      if (game.blastAnim) {
        const prev = game.blastAnim;
        game.blastAnim = null;
        if (prev.stick) scene.remove(prev.stick);
        if ((prev.phase === 'fly' || prev.phase === 'fuse') && prev.at) {
          detonate(prev.at.clone());
        }
      }
    } else {
      if (profile.dynamite <= 0) return false;
      if (game.blastAnim) return false;                 // one at a time
      profile.dynamite -= 1;
    }
    const at = game.target();
    if (isDev) profile.dynamite = Math.max(profile.dynamite || 0, 20);
    const stick = makeStick();
    const from = camera.position.clone().add(new THREE.Vector3(0, -0.22, 0));
    from.add(V[0].set(-Math.sin(game.camYaw), 0, -Math.cos(game.camYaw)).multiplyScalar(0.55));
    stick.position.copy(from);
    scene.add(stick);
    game.blastAnim = {
      phase: 'fly',
      t: 0,
      from,
      at: at.clone(),
      stick,
      dur: isDev ? 0.36 : 1.05,
      fuse: isDev ? 0 : 1.5,
      tipT: 0
    };
    sfx.whoosh(0.5);
    bus.emit('toast', 'blastOut');
    return true;
  };

  /* the bang itself, shared by the thrown stick and anything else that sets one off */
  function detonate(at) {
    fx.blast(at.x, at.z);
    sfx.boom();
    game.shake = 1.2;
    engine.grade.uniforms.uFlash.value = 0.35;
    // the water is soured for a few minutes: the bed goes brown and the clarity drops
    const w = game.water;
    if (w && w.uniforms) {
      if (!game.murkSave) game.murkSave = { deep: w.uniforms.uDeep.value.clone(), shallow: w.uniforms.uShallow.value.clone(), murk: w.uniforms.uMurk.value, clarity: w.uniforms.uClarity ? w.uniforms.uClarity.value : null };
      w.uniforms.uDeep.value.set(0x3a2c1c);
      w.uniforms.uShallow.value.set(0x6a5434);
      w.uniforms.uMurk.value = 0.9;
      if (w.uniforms.uClarity) w.uniforms.uClarity.value = 0.55;
    }
    game.murkUntil = game.time + 240;
    const dead = [];
    if (game.spot.blastFish) {
      // someone else's pond: the fish you could see are the ones that die
      for (const s of game.spot.blastFish()) {
        const sp = SPECIES[s.id];
        const c = makeFish(s.id, sp, s.q); c.kind = 'dead'; c.deadBy = 'blast'; dead.push(c);
        const p = s.f.group.position.clone();
        const side = Math.random() < 0.5 ? -1 : 1;
        s.f.group.rotation.order = 'YXZ';
        s.f.group.rotation.set(0, rand(0, Math.PI * 2), side * (Math.PI * 0.86));
        if (s.f.animate) s.f.animate(game.time, { speed: 0, struggle: 0, bend: 0.08 });
        game.floaters.push({ model: s.f, p, side, rippleT: rand(1.0, 2.8), surfaced: false, t: -rand(0.3, 1.2), until: game.time + 600, keep: true, c });
      }
    } else {
      const n = 3 + ((Math.random() * 6) | 0);
      const pool = Object.entries(SPECIES).filter(([, s]) => (s.where[game.spotDef.id] || 0) > 0 && !s.boss);
      while (game.floaters.length + n > 28) {
        const oldIdx = game.floaters.findIndex((fl) => !fl.keep);
        if (oldIdx < 0) break;
        const [evicted] = game.floaters.splice(oldIdx, 1);
        if (evicted && evicted.model) releaseHookedFish(game, evicted.model);
      }
      for (let i = 0; i < n; i++) {
        if (!pool.length) break;
        const [id, sp] = pool[(Math.random() * pool.length) | 0];
        const c = makeFish(id, sp, Math.round(rand(10, 60)));
        c.kind = 'dead'; c.deadBy = 'blast';
        dead.push(c);
        const model = game.warmup && game.warmup.acquireFish
          ? (game.warmup.acquireFish(sp.look) || buildFish(sp.look))
          : buildFish(sp.look);
        optimizeLiveFishGroup(model.group);
        model.group.scale.setScalar(c.lengthCm / 100);
        const p = at.clone().add(new THREE.Vector3(rand(-3.2, 3.2), 0, rand(-3.2, 3.2)));
        const side = Math.random() < 0.5 ? -1 : 1;
        model.group.position.set(p.x, -1.5, p.z);
        model.group.rotation.order = 'YXZ';
        model.group.rotation.set(0, rand(0, Math.PI * 2), side * (Math.PI * 0.86));   // belly up, slight list
        if (model.animate) model.animate(game.time, { speed: 0, struggle: 0, bend: 0.08 });
        scene.add(model.group);
        game.floaters.push({ model, p, side, rippleT: rand(1.2, 3.2), surfaced: false, t: -rand(0.6, 2.4), until: game.time + 600, c });
      }
      if (dead.length) bus.emit('toast', 'blastDead:' + dead.length);
    }
    profile.dead.push(...dead);
    profile.stats.blasts += 1;
    if (isDev) profile.dynamite = Math.max(profile.dynamite || 0, 20);
    game.scared = true; game.scaredUntil = game.time + 90;
    checkAchievements(); save();
    bus.emit('blast', dead);
    // the owners of a pond hear a bang like that
    if (game.spot.id === 'neighbor') {
      if (!isDev) game.ownerComing = game.time + 7;
      setTimeout(() => bus.emit('toast', 'crater'), 400);
    }
  }

  function updateBlast(dt) {
    const b = game.blastAnim;
    // murk fades back out on its own
    if (game.murkUntil && game.time > game.murkUntil) {
      game.murkUntil = 0;
      const w = game.water, sv = game.murkSave;
      if (w && w.uniforms && sv) {
        w.uniforms.uDeep.value.copy(sv.deep);
        w.uniforms.uShallow.value.copy(sv.shallow);
        w.uniforms.uMurk.value = sv.murk;
        if (sv.clarity != null && w.uniforms.uClarity) w.uniforms.uClarity.value = sv.clarity;
      }
      game.murkSave = null;
    }
    if (game.ownerComing && game.time > game.ownerComing) {
      game.ownerComing = 0;
      // he takes back what is left: the floaters are gone and so are you
      for (const f of game.floaters) if (f.c) { if (!f.keep) releaseHookedFish(game, f.model); else f.model.group.visible = false; }
      game.floaters = [];
      game.modeId === 'raid' && bus.emit('raid-caught');
    }
    if (!b) return;
    b.t += dt;
    const g = b.stick;
    if (b.phase === 'fly') {
      const u = Math.min(1, b.t / b.dur);
      const wy = game.water.heightAt(b.at.x, b.at.z, game.time);
      g.position.lerpVectors(b.from, V[1].copy(b.at).setY(wy + 0.03), u);
      g.position.y += Math.sin(Math.PI * u) * (0.8 + b.from.distanceTo(b.at) * 0.14);
      g.rotation.z += dt * 9; g.rotation.x += dt * 5.5;
      if (u >= 1) {
        sfx.plop(0.25); fx.splash(b.at.x, b.at.z, 0.25);
        if (b.fuse <= 0) {
          scene.remove(g);
          const hitAt = b.at.clone();
          game.blastAnim = isDev ? null : { phase: 'out', t: 0 };
          detonate(hitAt);
        } else {
          b.phase = 'fuse'; b.t = 0;
          g.rotation.set(Math.PI / 2, 0, 0);
          // it lies on the surface, half under
          g.position.y = wy - 0.006;
        }
      }
    } else if (b.phase === 'fuse') {
      const wy = game.water.heightAt(b.at.x, b.at.z, game.time);
      g.position.y = wy - 0.006 + Math.sin(b.t * 7) * 0.004;
      g.rotation.z = Math.sin(b.t * 2.3) * 0.08;
      // the ember spits and smokes
      b.tipT -= dt;
      if (b.tipT <= 0) {
        b.tipT = 0.045;
        const tip = g.userData.tip, wp = new THREE.Vector3();
        tip.getWorldPosition(wp);
        fx.glow.spawn(wp.x, wp.y, wp.z, { life: 0.18 + Math.random() * 0.12, vx: rand(-0.25, 0.25), vy: rand(0.3, 0.8), vz: rand(-0.25, 0.25), grav: 1.2, size: 0.012 + Math.random() * 0.01, alpha: 1, color: [6, 2.2, 0.5] });
        if (Math.random() < 0.3) fx.normal.spawn(wp.x, wp.y, wp.z, { life: 0.9, vx: rand(-0.05, 0.05), vy: rand(0.2, 0.5), vz: rand(-0.05, 0.05), grav: -0.05, drag: 0.8, size: 0.03, grow: 6, alpha: 0.25, color: [0.6, 0.6, 0.6] });
      }
      if (b.t > b.fuse) {
        scene.remove(g);
        game.blastAnim = { phase: 'out', t: 0 };
        detonate(b.at.clone());
      }
    } else if (b.phase === 'out') {
      if (b.t > 0.4) game.blastAnim = null;
    }
  }

  /* picking a dead fish off the surface: it is no use alive, but it is still a body.
     The net goes out over it exactly as it does for a catch, then the slip shows a lock. */
  const nettingBusy = () => !!game.netAnim;

  function scoopFloater(inp) {
    if (!inp.pressed || game.uiBlock || game.raidScoopLock || nettingBusy() || !game.floaters.length) return false;
    if (game.mode && game.mode.state !== 'ready') return false;
    const hit = game.waterHit(inp.nx, inp.ny);
    if (!hit) return false;
    let best = null, bd = 1.1;
    for (const f of game.floaters) {
      if (!f.c) continue;
      const p = f.model.group.position;
      const d = Math.hypot(p.x - hit.x, p.z - hit.z);
      if (d < bd) { bd = d; best = f; }
    }
    if (!best) return false;
    const f = best;
    game.netScoop(f.model.group.position.clone(), () => {
      const i = game.floaters.indexOf(f);
      if (i >= 0) game.floaters.splice(i, 1);
      if (f.keep) f.model.group.visible = false; else releaseHookedFish(game, f.model);
      const c = f.c;
      c.recovered = true;
      bus.emit('landed', c);
    }, f.c);
    return true;
  }

  /* Smart multi-tier landing gear selection + player-configurable landingGear preference:
     - 'auto' (default):
         * Giants >= 16 kg (or bluefin, marlin, black carp >=18kg, giant catfish >=18kg,
           giant grouper >=16kg, abyssal boss) -> phosphor-bronze toggle harpoon ('harpoon')
         * Medium-large saltwater/reef gamefish (5.5..16 kg) or fierce lure predators
           (pike / yellowcheek / topmouth culter >= 8 kg) -> forged 316 stainless gaff ('gaff')
         * Mild carp/crucian/koi and smaller catches -> adaptive landing net ('net')
     - 'harpoon' (harpoon-priority): >= 5.0 kg -> 'harpoon'
     - 'gaff'    (gaff-priority)   : 4.5..25 kg -> 'gaff', >= 25 kg -> 'harpoon'
     - 'net'     (fish-care net)   : < 40 kg -> adaptive oversized 'net', >= 40 kg -> 'harpoon' */
  const ALWAYS_HARPOON_IDS = new Set(['bluefin', 'marlin', 'sailfish', 'swordfish', 'lurker', 'abyssal']);
  const ALWAYS_HARPOON_RE = /蓝鳍|枪鱼|旗鱼|剑鱼|深海潜伏|潜伏者|bluefin|marlin|billfish|swordfish|sailfish|lurker/i;
  const FIERCE_GAFF_IDS = new Set([
    'pike', 'northernpike', 'elopichthys', 'yellowcheek', 'gan', 'culter', 'topmouth', 'qiaozui',
    'snakehead', 'channa', 'catfish', 'wels', 'giantcat', 'silurus', 'taimen', 'hucho', 'mandarin', 'siniperca',
    'seabass', 'lates', 'yellowtail', 'amberjack', 'grouper', 'giantgrouper', 'mahi', 'gt', 'barracuda'
  ]);
  const FIERCE_GAFF_RE = /狗鱼|鳡|翘嘴|黑鱼|乌鳢|鲶|哲罗|鳜|海鲈|鰤|章红|琥珀|石斑|龙趸|鲯鳅|鬼头刀|鲣|鲷|梭|鲹|pike|yellowcheek|culter|topmouth|snakehead|catfish|taimen|mandarin|seabass|yellowtail|amberjack|grouper|mahi|bonito|skipjack|trevally|barracuda|snapper/i;

  game.landingToolFor = (c) => {
    const item = c || (game.mode && (game.mode.catch || (game.mode.fight && game.mode.fight.c)));
    if (!item) return 'net';
    if (game.canSwing(item)) return 'swing';
    if (item.kind !== 'fish') return 'net';

    const kg = Number(item.weightKg) || 0;
    const sp = SPECIES[item.id] || null;
    const spText = `${item.id || ''} ${(sp && sp.zh) || ''} ${(sp && sp.en) || ''}`;
    const isBossOrPelagic = !!(sp && sp.boss) || ALWAYS_HARPOON_IDS.has(item.id) || ALWAYS_HARPOON_RE.test(spText);
    const pref = (profile && profile.settings && profile.settings.landingGear) || 'auto';

    if (pref === 'harpoon') {
      return (kg >= 5.0 || isBossOrPelagic) ? 'harpoon' : 'net';
    }
    if (pref === 'gaff') {
      if (kg >= 25 || isBossOrPelagic) return 'harpoon';
      if (kg >= 4.5) return 'gaff';
      return 'net';
    }
    if (pref === 'net') {
      return (kg >= 40 || (sp && sp.boss)) ? 'harpoon' : 'net';
    }

    // 'auto' smart tiering
    if (kg >= 16 || isBossOrPelagic) return 'harpoon';

    const spotId = (game.spotDef && game.spotDef.id) || (game.spot && game.spot.id) || '';
    const spotText = game.spotDef ? `${spotId} ${game.spotDef.zh || ''} ${game.spotDef.en || ''}` : spotId;
    const isSaltSpot = !!(
      (game.spot && (game.spot.boat || game.spot.ambience === 'sea')) ||
      game.modeId === 'sea' ||
      /harbor|sea|offshore|reef|coast|ocean|海|礁|港|洋/i.test(spotText)
    );
    if (isSaltSpot && kg >= 5.5) return 'gaff';

    const isMildCyprinid = !/青鱼|black\s*carp/i.test(spText) && /鲤|鲫|草鱼|鲢|鳙|鳊|鲂|鲴|罗非|carp|crucian|koi|bream|tilapia|roach|tench/i.test(spText);
    const isFiercePredator = FIERCE_GAFF_IDS.has(item.id) || FIERCE_GAFF_RE.test(spText) || (game.modeId === 'lure' && !isMildCyprinid);
    if (isFiercePredator && kg >= 8) return 'gaff';

    return 'net';
  };

  /* The landing net / forged 316 sea gaff / Ti-gold 3K carbon 3-prong trident. */
  const NET_T = 3.65, RAID_NET_T = 1.85, GAFF_T = 3.25, HARPOON_T = 4.3;
  const NET_KNOTS = [0.0, 0.15, 0.24, 0.50, 0.74, 1.0];
  const netGripPts = Array.from({ length: 6 }, () => new THREE.Vector3());
  const netHoopPts = Array.from({ length: 6 }, () => new THREE.Vector3());
  const landFallbackObj = new THREE.Object3D();

  function cubicBezier3(p0, p1, p2, p3, t, out) {
    const omt = 1 - t;
    const omt2 = omt * omt;
    const t2 = t * t;
    return out.copy(p0).multiplyScalar(omt2 * omt)
      .addScaledVector(p1, 3 * omt2 * t)
      .addScaledVector(p2, 3 * omt * t2)
      .addScaledVector(p3, t2 * t);
  }

  game.netScoop = (pos, done, catchArg = null, raidOpts = null) => {
    const m = game.mode;
    const isRaid = !!(game.modeId === 'raid' || (raidOpts && raidOpts.raid));
    const raidTarget = (raidOpts && raidOpts.raidTarget) || null;
    const c = catchArg || (m && (m.catch || (m.fight && m.fight.c)));
    const raidLenM = raidTarget ? (raidTarget.len || (raidTarget.cm ? raidTarget.cm / 100 : 0.42)) : 0;
    const fishLen = raidLenM > 0 ? raidLenM : (c && c.lengthCm ? c.lengthCm / 100 : 0.35);
    const weightKg = Number(c && c.weightKg) || 0;
    const onBoat = !!(game.spot && game.spot.boat);

    const chosen = isRaid ? 'net' : (c ? game.landingToolFor(c) : 'net');
    const tool = (chosen === 'harpoon' || chosen === 'gaff') ? chosen : 'net';
    const dur = isRaid ? RAID_NET_T : (tool === 'harpoon' ? HARPOON_T : tool === 'gaff' ? GAFF_T : NET_T);

    if (isRaid) {
      setRaidScoopLock(true);
      if (m && m.hideIdleRigForScoop) m.hideIdleRigForScoop();
    }
    net.group.visible = tool === 'net';
    gaff.group.visible = tool === 'gaff';
    harpoon.group.visible = tool === 'harpoon';
    const sp = (c && c.kind === 'fish' ? SPECIES[c.id] : null) || (raidTarget ? SPECIES[raidTarget.id] : null);
    const lkSpec = sp && sp.look ? LOOKS[sp.look] : null;
    const halfWidthUnit = lkSpec && lkSpec.w ? lkSpec.w : 0.068;
    const halfHeightUnit = lkSpec && lkSpec.h ? lkSpec.h : 0.125;
    const bodyDepth = sp && sp.bodyDepth ? fishLen * sp.bodyDepth : fishLen * halfHeightUnit * 2.0;
    if (tool === 'net') {
      if (net.fitTo) {
        net.fitTo(fishLen, isRaid ? { bodyDepth, maxReach: 9.6 } : (bodyDepth > 0 ? { bodyDepth } : null));
      }
      if (net.resetDynamics) net.resetDynamics();
    }

    const eye = camera.position;
    const raidFg = raidTarget && raidTarget.f && raidTarget.f.group ? raidTarget.f.group : null;
    const liveFg = raidFg || (!catchArg && m && m.fish && m.fish.group);
    const useLivePos = !!(
      liveFg &&
      Number.isFinite(liveFg.position.x + liveFg.position.y + liveFg.position.z) &&
      (isRaid || Math.hypot(liveFg.position.x - pos.x, liveFg.position.z - pos.z) < 0.45)
    );
    const fishFrom = useLivePos ? liveFg.position.clone() : pos.clone();
    const dirF = new THREE.Vector3(fishFrom.x - eye.x, 0, fishFrom.z - eye.z);
    const dist = Math.max(0.5, dirF.length());
    if (dirF.lengthSq() < 1e-6) dirF.set(-Math.sin(game.camYaw), 0, -Math.cos(game.camYaw));
    else dirF.normalize();

    let fishFromQuat;
    if (liveFg && Number.isFinite(liveFg.quaternion.w)) {
      fishFromQuat = liveFg.quaternion.clone();
    } else {
      landFallbackObj.position.copy(fishFrom);
      landFallbackObj.up.set(0, 1, 0);
      landFallbackObj.lookAt(fishFrom.x - dirF.x, fishFrom.y, fishFrom.z - dirF.z);
      fishFromQuat = landFallbackObj.quaternion.clone();
    }

    const sNet = tool === 'net' ? (net.scale || 1) : 1;
    const sNetExtra = Math.max(0, sNet - 1) * 0.52;
    const reachCap = isRaid ? 9.2 : (tool === 'harpoon' ? harpoon.maxReach : tool === 'gaff' ? gaff.maxReach : net.maxReach);
    const wy0 = game.water.heightAt(fishFrom.x, fishFrom.z, game.time);
    const drop = Math.max(0.3, eye.y - 0.4 - wy0);
    const geomMaxH = Math.sqrt(Math.max(0, (reachCap - 0.35) ** 2 - drop * drop));
    const maxH = isRaid ? Math.min(8.85, Math.max(1.8, geomMaxH))
      : tool === 'harpoon' ? Math.max(2.6, geomMaxH, Math.min(dist, 3.35))
        : tool === 'gaff' ? Math.max(1.9, geomMaxH, Math.min(dist, 2.45))
          : Math.max(1.42 + sNetExtra, geomMaxH);
    const minIn = isRaid ? Math.min(dist, 1.45)
      : onBoat
        ? (tool === 'net' ? 1.88 + sNetExtra * 0.55 : 1.85)
        : tool === 'harpoon' ? 1.75
          : tool === 'gaff' ? 1.35
            : (1.38 + sNetExtra);
    const targetCap = isRaid ? 8.85 : (tool === 'harpoon' ? 2.95 : tool === 'gaff' ? 2.35 : (2.65 + sNetExtra * 0.6));
    let dIn = isRaid
      ? clamp(dist, minIn, Math.max(minIn, Math.min(targetCap, maxH)))
      : clamp(dist * (tool === 'harpoon' ? 0.68 : 0.58), minIn, Math.max(minIn, Math.min(targetCap, maxH)));
    const at = new THREE.Vector3();
    let sinkD = 0.22;
    const needDepth = tool === 'harpoon' ? 0.32 : tool === 'gaff' ? 0.24 : 0.20;
    for (let k = 0; k < 18; k++) {
      at.copy(eye).addScaledVector(dirF, dIn);
      const wy = game.water.heightAt(at.x, at.z, game.time);
      const bedTop = solidTopAt(at.x, at.z, eye.y + 0.4, 6);
      sinkD = clamp(wy - bedTop - 0.06, 0.06, isRaid ? 0.38 : 0.26);
      if (bedTop < wy - needDepth || dIn >= maxH) break;
      dIn = Math.min(dIn + 0.22, maxH);
    }
    const kind = m && m.rod ? m.rod.kind : null;
    const side = isRaid ? 1 : (kind === 'bait' || kind === 'conv' ? 1 : -1);
    at.y = game.water.heightAt(at.x, at.z, game.time);
    if (tool === 'net' && !isRaid) {
      const rLead = new THREE.Vector3(-dirF.z, 0, dirF.x);
      const leadF = clamp(0.18 + fishLen * 0.18, 0.16, 0.36);
      const leadLat = clamp(0.02 + fishLen * 0.05, 0.02, 0.10);
      let bestProbe = null, bestWy = at.y, bestSink = sinkD, bestScore = -1e9;
      for (const [fw, lat] of [[leadF, leadLat], [leadF * 0.78, leadLat * 0.55], [leadF * 1.10, 0], [leadF * 0.52, leadLat * 1.18]]) {
        const probe = fishFrom.clone().addScaledVector(dirF, fw).addScaledVector(rLead, side * lat);
        const wy = game.water.heightAt(probe.x, probe.z, game.time);
        const bedTop = solidTopAt(probe.x, probe.z, eye.y + 0.5, 6);
        const probeSink = clamp(wy - bedTop - 0.06, 0.06, 0.26);
        const wetClear = wy - bedTop;
        const score = wetClear * 7 - Math.abs(lat - leadLat) * 2 - Math.abs(fw - leadF) * 1.6;
        if (wetClear >= needDepth * 0.9 && score > bestScore) {
          bestScore = score;
          bestProbe = probe;
          bestWy = wy;
          bestSink = probeSink;
        }
      }
      if (bestProbe) {
        at.copy(bestProbe);
        at.y = bestWy;
        sinkD = bestSink;
      }
    }

    // Raid cinematic camera lock: capture current total yaw/pitch and smooth 0.18s target orientation
    let camStartYaw = game.camYaw + (game.lookYaw || 0);
    let camGoalYaw = camStartYaw;
    let camStartPitch = game.camPitch + (game.lookPitch || 0);
    let camGoalPitch = camStartPitch;
    if (isRaid) {
      camStartYaw = game.camYaw + (game.lookYaw || 0) + (game.fy || 0) + (game.frameYaw || 0);
      camStartPitch = game.camPitch + (game.lookPitch || 0) + (game.fp || 0) + (game.framePitch || 0);
      const rawGoalYaw = Math.atan2(-(fishFrom.x - eye.x), -(fishFrom.z - eye.z));
      const dYaw = Math.atan2(Math.sin(rawGoalYaw - camStartYaw), Math.cos(rawGoalYaw - camStartYaw));
      camGoalYaw = camStartYaw + clamp(dYaw, -1.25, 1.25);
      const hDist = Math.max(1.2, Math.hypot(fishFrom.x - eye.x, fishFrom.z - eye.z));
      camGoalPitch = clamp(Math.atan2((fishFrom.y + 0.20) - eye.y, hDist), -0.58, -0.06);
    }

    game.netAnim = {
      tool,
      dur,
      raid: isRaid,
      raidTarget,
      raidOk: raidOpts ? raidOpts.raidOk !== false : true,
      holdLockOnEnd: !!(raidOpts && raidOpts.holdLockOnEnd),
      raidCaptured: false,
      raidCapturePos: new THREE.Vector3(),
      raidCaptureQuat: new THREE.Quaternion(),
      camStartYaw,
      camGoalYaw,
      camStartPitch,
      camGoalPitch,
      at,
      wy: at.y,
      sinkD,
      fishFrom,
      fishFromQuat,
      dirF,
      side,
      onBoat,
      t: 0,
      u: 0,
      done,
      len: fishLen,
      weightKg,
      halfWidthUnit,
      halfHeightUnit,
      bodyDepth,
      rimSliced: false,
      splashed: false,
      prevLipY: null,
      prevFishY: Math.min(fishFrom.y, at.y - 0.002),
      airWeightFrac: 0,
      dripAcc: 0,
      ripTimer: 0
    };
    netPre(0);
    if (tool === 'net') netPost(0);
    sfx.whoosh(tool === 'harpoon' ? 0.55 : 0.38);
  };

  // the hand's grip and the hoop's centre along the sequence
  const netGrip = new THREE.Vector3(), netHoop = new THREE.Vector3();
  const NET_MIN_CAMERA_CLEAR = 0.52;
  const netTmp0 = new THREE.Vector3(), netTmp1 = new THREE.Vector3(), netTmp2 = new THREE.Vector3();
  const netTmp3 = new THREE.Vector3(), netTmp4 = new THREE.Vector3(), netTmp5 = new THREE.Vector3();
  game.net = net; game.gaff = gaff; game.harpoon = harpoon;
  game.netHoop = netHoop; game.netGrip = netGrip;
  const _solidObsTmp = { topY: -1e9, bedY: -1e9, structY: -1e9, waterY: 0, isStructure: false };
  function solidTopAt(x, z, fromY, far = 4.5) {
    const capFromY = Math.min(Number.isFinite(fromY) ? fromY : camera.position.y - 0.18, camera.position.y - 0.18);
    const ground = game.spot && game.spot.heightFn ? game.spot.heightFn(x, z) : -1e9;
    const tops = game.spot ? surfacesBelow(x, z, capFromY, far) : [];
    const rayTop = tops.length ? Math.max(ground, tops[0]) : ground;
    const obs = game.spot ? sampleNetObstacle(game.spot, game.water, x, z, game.time, _solidObsTmp) : null;
    const obsTop = obs && Number.isFinite(obs.topY) && obs.topY < camera.position.y - 0.18 ? obs.topY : -1e9;
    let best = Math.max(rayTop, obsTop);
    if (game.spot && game.spot.id === 'ice') {
      const wyIce = game.water ? game.water.heightAt(x, z, game.time) : 0;
      const m = game.mode;
      const hx = m && m.holePos ? m.holePos.x : 0;
      const hz = m && m.holePos ? m.holePos.z : -1.8;
      if (Math.hypot(x - hx, z - hz) > 0.22) best = Math.max(best, wyIce + 0.08);
    }
    return best;
  }
  function chooseSafeNetHover(a, base, bagDrop, { forwardMin = 1.12, sideBias = 0.16 } = {}) {
    const eye = camera.position;
    const f = a.dirF;
    const r = netTmp0.set(-f.z, 0, f.x);
    const s = net.scale || 1;
    const fishClearExtra = 0.22 * (a.len || 0.35);
    const offsets = [
      [0.00, sideBias],
      [0.18 * s, sideBias * 0.68],
      [-0.14 * s, sideBias * 0.95],
      [0.24 * s, sideBias * 0.24],
      [-0.22 * s, sideBias * 1.18],
      [0.10 * s, sideBias * 1.35]
    ];
    let best = null;
    for (const [fw, lat] of offsets) {
      const p = netTmp1.copy(base).addScaledVector(f, fw).addScaledVector(r, a.side * lat);
      const wy = game.water.heightAt(p.x, p.z, game.time);
      const solidTop = solidTopAt(p.x, p.z, eye.y + 1.0, bagDrop + 3.4);
      const wetClear = wy - solidTop;
      const forward = (p.x - eye.x) * f.x + (p.z - eye.z) * f.z;
      const y = Math.max(wy + bagDrop + 0.16, solidTop + bagDrop + 0.12 + fishClearExtra);
      const camDist = Math.hypot(p.x - eye.x, y - eye.y, p.z - eye.z);
      const score = wetClear * 8 - Math.max(0, forwardMin - forward) * 6 - Math.abs(lat - sideBias) * 1.2 - Math.abs(fw) * 1.4 - Math.max(0, NET_MIN_CAMERA_CLEAR - camDist) * 12;
      if (!best || score > best.score) best = { score, x: p.x, y, z: p.z, wy, solidTop };
    }
    if (!best) return base;
    return base.set(best.x, best.y, best.z);
  }
  function liftHandleOverObstacles(grip, hoop) {
    for (let pass = 0; pass < 2; pass++) {
      let neededLift = 0;
      for (const t of [0.15, 0.28, 0.40, 0.52, 0.64, 0.76, 0.88]) {
        netTmp2.lerpVectors(grip, hoop, t);
        const solidTop = solidTopAt(netTmp2.x, netTmp2.z, netTmp2.y + 1.1, 3.8);
        const gap = solidTop + 0.07 - netTmp2.y;
        if (gap > 0) neededLift = Math.max(neededLift, gap / Math.max(0.12, 1 - t));
      }
      if (neededLift <= 1e-4) break;
      grip.y += Math.min(neededLift, 0.72);
    }
  }
  function netPoints(a) {
    const dur = a.dur || NET_T;
    const u = clamp(a.t / dur);
    const eye = camera.position, f = a.dirF;
    const s = net.scale || 1;
    const sExtra = Math.max(0, s - 1) * 0.52;
    const fishClearExtra = 0.22 * (a.len || 0.35);
    const bagDrop = net.bagDropDepth ? net.bagDropDepth(u < 0.54 ? 1 : 0.2, net.pocketSag || 0) : 0.65 * s;
    const r = V[0].set(-f.z, 0, f.x);
    const body = (lat, up, fw, out) => out.copy(eye).addScaledVector(r, a.side * lat).add(V[1].set(0, up, 0)).addScaledVector(f, fw);

    // 6-knot C^2 clamped cubic spline for continuous hand & hoop sweep (zero start/stop corners!)
    body(0.32, -0.44, 0.12, netGripPts[0]);
    body(0.22, -0.36, 0.42, netGripPts[1]);
    body(0.20, -0.38, 0.46, netGripPts[2]);
    body(0.19, -0.39, 0.52, netGripPts[3]);
    body(0.22, -0.43, 0.40, netGripPts[4]);
    body(0.24, -0.46, 0.34, netGripPts[5]);

    if (a.raid) {
      // Snappy 1.85s continuous raid scoop: reach forward -> slice ahead -> scoop under fish -> lift dripping to chest!
      const liveRaidPos = (a.raidTarget && a.raidTarget.f && a.raidTarget.f.group && !a.raidCaptured)
        ? a.raidTarget.f.group.position
        : a.at;
      const scoopSubY = Math.max(a.wy - a.sinkD, Math.min(a.wy - 0.16, liveRaidPos.y - 0.03));
      netHoopPts[0].copy(eye).addScaledVector(r, a.side * 0.36).addScaledVector(f, 1.24 + sExtra * 0.30);
      netHoopPts[0].y = Math.max(eye.y - 0.58, solidTopAt(netHoopPts[0].x, netHoopPts[0].z, eye.y + 0.6, 3.6) + 0.30);
      netHoopPts[1].copy(a.at).addScaledVector(f, -0.28);
      netHoopPts[1].y = a.wy + 0.22;
      netHoopPts[2].copy(a.at).addScaledVector(f, -0.02);
      netHoopPts[2].y = scoopSubY;
      netHoopPts[3].copy(a.at).addScaledVector(f, 0.20);
      netHoopPts[3].y = scoopSubY + 0.06;
      const midDist = lerp(Math.hypot(a.at.x - eye.x, a.at.z - eye.z), 1.48 + sExtra * 0.6, 0.58);
      chooseSafeNetHover(
        a,
        netHoopPts[4].copy(eye).addScaledVector(f, midDist).addScaledVector(r, a.side * (0.12 + 0.04 * s)),
        bagDrop,
        { forwardMin: 1.32 + sExtra * 0.45, sideBias: 0.12 + 0.04 * s }
      );
      chooseSafeNetHover(
        a,
        netHoopPts[5].copy(eye).addScaledVector(f, 1.30 + sExtra * 0.85).addScaledVector(r, a.side * (0.16 + 0.05 * s)),
        bagDrop,
        { forwardMin: 1.15 + sExtra * 0.55, sideBias: 0.16 + 0.05 * s }
      );
    } else {
      netHoopPts[0].copy(eye).addScaledVector(r, a.side * (0.48 + sExtra * 0.20)).addScaledVector(f, 0.88 + sExtra * 0.38);
      netHoopPts[0].y = eye.y - 1.02;
      netHoopPts[1].copy(a.at).addScaledVector(f, -0.12);
      netHoopPts[1].y = a.wy + 0.20;
      netHoopPts[2].copy(a.at).addScaledVector(f, -0.04);
      netHoopPts[2].y = a.wy - a.sinkD * 0.92;
      // Glide forward +0.18m along reach direction `f` to scoop cleanly head-first under the incoming fish!
      netHoopPts[3].copy(a.at).addScaledVector(f, 0.18);
      netHoopPts[3].y = a.wy - a.sinkD;
      chooseSafeNetHover(
        a,
        netHoopPts[4].copy(a.at).addScaledVector(f, -0.14 - sExtra * 0.08).addScaledVector(r, a.side * (0.08 + 0.04 * s)),
        bagDrop,
        { forwardMin: 1.26 + sExtra * 0.45, sideBias: 0.12 + 0.05 * s }
      );
      chooseSafeNetHover(
        a,
        netHoopPts[5].copy(eye).addScaledVector(f, 1.26 + sExtra).addScaledVector(r, a.side * (0.18 + 0.06 * s)),
        bagDrop,
        { forwardMin: 1.08 + sExtra * 0.55, sideBias: 0.18 + 0.06 * s }
      );
    }
    const minHoistY = a.wy + bagDrop + 0.16 + fishClearExtra * 0.35;
    netHoopPts[4].y = Math.max(netHoopPts[4].y, minHoistY + 0.04);
    netHoopPts[5].y = Math.max(netHoopPts[5].y, Math.max(eye.y - 0.88, minHoistY));

    evalClampedSpline3D(NET_KNOTS, netGripPts, 6, u, netGrip);
    evalClampedSpline3D(NET_KNOTS, netHoopPts, 6, u, netHoop);

    // Physical wet-weight wrist/hoop dip as loaded fish emerges from water + subtle organic breathing
    const dipY = net.wristDipY || 0;
    netGrip.y -= dipY * 0.38;
    netHoop.y -= dipY;
    netHoop.y += Math.sin(a.t * 2.1) * 0.008 * quintic(0, 0.15, u);

    const phase = u < 0.16 ? 'reach' : u < 0.24 ? 'sink' : u < 0.52 ? 'lead' : u < 0.74 ? 'lift' : 'home';
    const hoistW = quintic(a.raid ? 0.48 : 0.52, 0.72, u);
    let solidClearHoopY = -1e9;
    const evalSolidFloorAtHoop = () => {
      if (!game.spot) return -1e9;
      let maxSolidTop = -1e9;
      for (const [fw, lat] of [[0, 0], [0.26 * s, 0], [-0.26 * s, 0], [0, 0.22 * s], [0, -0.22 * s]]) {
        netTmp3.copy(netHoop).addScaledVector(f, fw).addScaledVector(r, lat);
        maxSolidTop = Math.max(maxSolidTop, solidTopAt(netTmp3.x, netTmp3.z, netHoop.y + bagDrop + 1.4, bagDrop + 3.8));
      }
      const hoopWy = game.water.heightAt(netHoop.x, netHoop.z, game.time);
      const structFloorY = maxSolidTop > hoopWy - 0.10 ? maxSolidTop + bagDrop + 0.12 + fishClearExtra : -1e9;
      if (hoistW > 0) {
        const reqHoistY = Math.max(maxSolidTop + bagDrop + 0.12 + fishClearExtra, minHoistY);
        const smoothFloorY = lerp(a.wy - a.sinkD - 0.08, reqHoistY, hoistW);
        return Math.max(structFloorY, smoothFloorY);
      }
      return structFloorY;
    };
    solidClearHoopY = evalSolidFloorAtHoop();
    if (solidClearHoopY > -1e8) {
      netHoop.y = Math.max(netHoop.y, solidClearHoopY);
    }
    liftHandleOverObstacles(netGrip, netHoop);
    // the hand never lets go: the hoop stays within the handle's reach
    const span = netHoop.distanceTo(netGrip), maxSpan = (a.raid ? 9.15 : net.maxReach) - 0.35;
    if (span > maxSpan) netHoop.sub(netGrip).multiplyScalar(maxSpan / span).add(netGrip);
    // Spherical camera clearance: guarantee both the grip and hoop/bag never clip the lens
    enforceCameraSafeShell(netGrip, eye, NET_MIN_CAMERA_CLEAR, game.camYaw + game.lookYaw);
    const minCamDist = Math.max(NET_MIN_CAMERA_CLEAR + bagDrop * 0.08, 0.98 + 0.22 * s);
    const camToHoop = V[1].subVectors(netHoop, eye);
    if (camToHoop.y > -0.34) {
      netHoop.y = Math.max(eye.y - 0.34, solidClearHoopY);
      camToHoop.y = netHoop.y - eye.y;
    }
    const camDist = camToHoop.length();
    if (camDist < minCamDist) {
      if (camDist > 1e-4) {
        netHoop.copy(eye).addScaledVector(camToHoop, minCamDist / camDist);
      } else {
        netHoop.copy(eye).addScaledVector(f, minCamDist);
        netHoop.y = eye.y - 0.72;
      }
    }
    const sideDot = V[2].subVectors(netHoop, eye).dot(r) * a.side;
    const sideMin = 0.12 + 0.05 * s;
    if (sideDot < sideMin) netHoop.addScaledVector(r, a.side * (sideMin - sideDot));
    solidClearHoopY = Math.max(solidClearHoopY, evalSolidFloorAtHoop());
    if (solidClearHoopY > -1e8) {
      netHoop.y = Math.max(netHoop.y, Math.min(eye.y - 0.26, solidClearHoopY));
      liftHandleOverObstacles(netGrip, netHoop);
    }
    if (u > 0.48 && netGrip.y < netHoop.y + 0.06) {
      netGrip.y = Math.min(eye.y - 0.12, netHoop.y + 0.06);
    }
    const rimPitchOffset = -0.22 * Math.sin(quintic(0.08, 0.32, u) * Math.PI) + 0.08 * quintic(0.56, 0.80, u);
    return { u, phase, rimPitchOffset };
  }

  /* Solid surfaces near the angler (decks, platforms, rocks, hulls) for contact tests: built once
     per swim. Terrain is left to the swim's height function; water, glass, foliage cards and
     effects are not solid. Rays test every render layer (decks sit on the detail layer). */
  const solidRay = new THREE.Raycaster();
  solidRay.layers.enableAll();
  const DOWN = new THREE.Vector3(0, -1, 0);
  let solidCache = null;
  function solids() {
    if (solidCache && solidCache.spot === game.spot) return solidCache.list;
    const list = [], bb = new THREE.Box3(), eye = camera.position;
    if (game.spot && game.spot.root) {
      game.spot.root.updateMatrixWorld(true);
      game.spot.root.traverse((o) => {
        if (!o.isMesh || !o.visible || !o.material || Array.isArray(o.material)) return;
        const mt = o.material;
        if (mt.transparent || mt.alphaTest > 0 || (mt.uniforms && (mt.uniforms.uFlow || mt.uniforms.uTime))) return;
        if (o.isInstancedMesh && o.count > 400) return;
        bb.setFromObject(o);
        if (!o.isInstancedMesh && Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) > 60) return;
        if (bb.distanceToPoint(eye) > 18) return;
        list.push(o);
      });
    }
    solidCache = { spot: game.spot, list };
    return list;
  }
  const rayFrom = new THREE.Vector3();
  /* every upward-facing surface top straight below (x, fromY, z), highest first; terrain included */
  function surfacesBelow(x, z, fromY, far = 4) {
    const out = [];
    const g = game.spot && game.spot.heightFn ? game.spot.heightFn(x, z) : -1e9;
    if (g < fromY) out.push(g);
    const list = solids();
    if (list.length) {
      solidRay.set(rayFrom.set(x, fromY, z), DOWN); solidRay.far = far;
      for (const h of solidRay.intersectObjects(list, false)) {
        if (h.face) { const ny = h.face.normal.clone().transformDirection(h.object.matrixWorld).y; if (ny < 0.3) continue; }
        out.push(h.point.y);
      }
    }
    return out.sort((a, b) => b - a);
  }
  game.surfacesBelow = surfacesBelow;

  /* 飞鱼: when the line and rod comfortably out-hold a small fish (< 4.5 kg) there is no net —
     it is lifted clean out of the water on the rod and swung round to the angler's feet.
     Any catch >= 4.5 kg is strictly forbidden from rod-swinging and must use landing gear. */
  game.canSwing = (c) => {
    if (!c || !c.weightKg || c.kind === 'shiba' || c.kind === 'dead') return false;
    if (c.weightKg >= 4.5) return false;
    const sp = c.kind === 'fish' ? SPECIES[c.id] : null;
    if (sp && sp.boss) return false;
    if (ALWAYS_HARPOON_IDS.has(c.id)) return false;
    return c.weightKg <= game.liftKg();
  };
  game.liftKg = () => liftKgFor(game.modeId || 'tai', game.modeLineKg || lineFor(game.modeId || 'tai').breakKg);
  const SWING_T = 1.35;
  const swingP1 = new THREE.Vector3(), swingP2 = new THREE.Vector3(), swingP3 = new THREE.Vector3();
  const swingSnout = new THREE.Vector3(), swingDorsal = new THREE.Vector3(), swingSide = new THREE.Vector3();
  const swingTailW = new THREE.Vector3();
  const swingBasisM = new THREE.Matrix4();
  const swingTargetQ = new THREE.Quaternion(), swingRollQ = new THREE.Quaternion();
  const netOutQ = new THREE.Quaternion();

  function slerpKeepHemisphere(qa, qb, t, out) {
    let bx = qb.x, by = qb.y, bz = qb.z, bw = qb.w;
    let cosHalf = qa.x * bx + qa.y * by + qa.z * bz + qa.w * bw;
    if (Math.abs(cosHalf) >= 0.99995) {
      return out.set(
        qa.x + (bx - qa.x) * t,
        qa.y + (by - qa.y) * t,
        qa.z + (bz - qa.z) * t,
        qa.w + (bw - qa.w) * t
      ).normalize();
    }
    const halfTheta = Math.acos(clamp(cosHalf, -1, 1));
    const sinHalf = Math.sqrt(Math.max(1e-10, 1 - cosHalf * cosHalf));
    const ra = Math.sin((1 - t) * halfTheta) / sinHalf;
    const rb = Math.sin(t * halfTheta) / sinHalf;
    return out.set(
      qa.x * ra + bx * rb,
      qa.y * ra + by * rb,
      qa.z * ra + bz * rb,
      qa.w * ra + bw * rb
    );
  }

  /* 飞鱼 (`swingLand` / `swingPre`): C^2-continuous cubic/quintic Bezier pendulum hoist into a
     natural front-hand catch cradle (~0.68m forward of eye, 0.16m * side, eye.y - 0.46m,
     cleanly outside the 0.42m spherical camera shell) with 5-point solid clearance >= 0.58 * fishLen + 0.10. */
  game.swingLand = (pos, c, done) => {
    setRaidScoopLock(false);
    game.netAnim = null; net.group.visible = false; gaff.group.visible = false; harpoon.group.visible = false;
    const m = game.mode;
    const landCatch = c || (m && (m.catch || (m.fight && m.fight.c)));
    const sp = landCatch && landCatch.kind === 'fish' ? SPECIES[landCatch.id] : null;
    const liveFg = m && m.fish && m.fish.group;
    const liveScale = liveFg && liveFg.scale ? Math.abs(liveFg.scale.x) : 0;
    const fishLen = Math.max(0.16, landCatch && landCatch.lengthCm ? landCatch.lengthCm / 100 : 0.30, liveScale);
    const size = fishLen;
    const halfThick = Math.max(0.024, fishLen * (sp && sp.bodyDepth ? sp.bodyDepth * 0.30 : 0.088));
    const kind = m && m.rod ? m.rod.kind : null;
    const side = (kind === 'bait' || kind === 'conv') ? 1 : -1;
    const eye = camera.position;

    const useLivePos = !!(
      liveFg &&
      Number.isFinite(liveFg.position.x + liveFg.position.y + liveFg.position.z) &&
      Math.hypot(liveFg.position.x - pos.x, liveFg.position.z - pos.z) < 0.45
    );
    const fromPos = useLivePos ? liveFg.position.clone() : pos.clone();

    const fDir = new THREE.Vector3(fromPos.x - eye.x, 0, fromPos.z - eye.z);
    if (fDir.lengthSq() < 1e-6) fDir.set(-Math.sin(game.camYaw), 0, -Math.cos(game.camYaw));
    else fDir.normalize();
    const rDir = new THREE.Vector3(-fDir.z, 0, fDir.x);

    let fromQuat;
    if (liveFg && Number.isFinite(liveFg.quaternion.w)) {
      fromQuat = liveFg.quaternion.clone();
    } else {
      landFallbackObj.position.copy(fromPos);
      landFallbackObj.up.set(0, 1, 0);
      landFallbackObj.lookAt(eye.x, fromPos.y + 0.15, eye.z);
      fromQuat = landFallbackObj.quaternion.clone();
    }

    const cradleX = eye.x + fDir.x * 0.68 + rDir.x * (0.16 * side);
    const cradleZ = eye.z + fDir.z * 0.68 + rDir.z * (0.16 * side);
    const rh = resolveFishRestHeight(game.spot, game.water, surfacesBelow, cradleX, cradleZ, eye.y, game.time, halfThick);
    const cradleSolidTop = solidTopAt(cradleX, cradleZ, eye.y + 1.2, 5.5);
    const wyCradle = game.water ? game.water.heightAt(cradleX, cradleZ, game.time) : 0;
    const minFloorY = Math.max(
      (rh && rh.isDry && Number.isFinite(rh.surfaceY)) ? rh.surfaceY + 0.58 * fishLen + 0.10 : -1e9,
      cradleSolidTop > wyCradle - 0.08 ? cradleSolidTop + 0.58 * fishLen + 0.10 : -1e9
    );
    const to = new THREE.Vector3(cradleX, Math.max(eye.y - 0.46, minFloorY), cradleZ);
    enforceCameraSafeShell(to, eye, Math.max(0.42, 0.40 + fishLen * 0.12), game.camYaw + game.lookYaw);

    const wy0 = game.water ? game.water.heightAt(fromPos.x, fromPos.z, game.time) : 0;
    // Choose flank presentation sign matching fish's current dorsal side so it never barrel-rolls 180 deg mid-hoist
    const initDorsal = new THREE.Vector3(0, 1, 0).applyQuaternion(fromQuat);
    const prefDorsalDot = initDorsal.x * (-side * rDir.x) + initDorsal.z * (-side * rDir.z);
    const dorsalSign = prefDorsalDot >= -0.15 ? 1 : -1;

    game.swingAnim = {
      from: fromPos,
      fromQuat,
      prevTargetQ: null,
      dorsalSign,
      to,
      fDir,
      rDir,
      side,
      minFloorY,
      inHand: true,
      t: 0,
      u: 0,
      size,
      fishLen,
      halfThick,
      done,
      c: landCatch,
      spin: rand(-1.6, 1.6),
      splashed: false,
      prevX: fromPos.x,
      prevY: Math.min(fromPos.y, wy0 - 0.002),
      prevZ: fromPos.z,
      dripAcc: 0
    };
    swingPre(0);
    sfx.whoosh(0.5);
    bus.emit('hint', 'swung');
  };

  function swingPre(dt) {
    const a = game.swingAnim;
    if (!a) return;
    a.t += dt;
    const u = clamp(a.t / SWING_T, 0, 1);
    a.u = u;
    const eye = camera.position;
    const fDir = a.fDir, rDir = a.rDir, side = a.side;
    const fishLen = a.fishLen || a.size || 0.30;
    const tailAllowance = 0.58 * fishLen + 0.10;

    // Live front-hand catch cradle (~0.68m forward of eye, 0.16m * side, eye.y - 0.46m, > 0.42m shell)
    swingP3.copy(eye)
      .addScaledVector(fDir, 0.68)
      .addScaledVector(rDir, 0.16 * side);
    const wy3 = game.water ? game.water.heightAt(swingP3.x, swingP3.z, game.time) : 0;
    const st3 = solidTopAt(swingP3.x, swingP3.z, eye.y + 1.2, 5.5);
    const dynFloor3 = st3 > wy3 - 0.08 ? st3 + tailAllowance : -1e9;
    swingP3.y = Math.max(eye.y - 0.46, a.minFloorY, dynFloor3);
    a.to.copy(swingP3);

    // Sample 5 points along trajectory to raise Bezier apex cleanly over banks, docks, canal walls, ice rims & gunwales
    let maxPathSolidY = -1e9;
    for (const sSample of [0.2, 0.4, 0.6, 0.8, 1.0]) {
      const sx = lerp(a.from.x, swingP3.x, sSample);
      const sz = lerp(a.from.z, swingP3.z, sSample);
      const wyS = game.water ? game.water.heightAt(sx, sz, game.time) : 0;
      const stS = solidTopAt(sx, sz, eye.y + 1.2, 5.5);
      if (stS > wyS - 0.08) maxPathSolidY = Math.max(maxPathSolidY, stS + tailAllowance + 0.08);
    }

    // Lift steeply UP out of water first (u < 0.30) before swinging inboard over solid geometry!
    const horizDist0 = Math.max(0.78, (a.from.x - eye.x) * fDir.x + (a.from.z - eye.z) * fDir.z);
    swingP1.copy(a.from).lerp(swingP3, 0.08).addScaledVector(rDir, 0.08 * side);
    const p1Fwd = (swingP1.x - eye.x) * fDir.x + (swingP1.z - eye.z) * fDir.z;
    const reqP1Fwd = Math.max(0.88, horizDist0 * 0.88);
    if (p1Fwd < reqP1Fwd) swingP1.addScaledVector(fDir, reqP1Fwd - p1Fwd);
    swingP1.y = Math.max(a.from.y + 0.88 + fishLen * 0.62, swingP3.y + 0.36, maxPathSolidY);

    swingP2.copy(eye)
      .addScaledVector(fDir, 0.94 + fishLen * 0.12)
      .addScaledVector(rDir, 0.22 * side);
    swingP2.y = Math.max(swingP3.y + 0.40 + fishLen * 0.18, maxPathSolidY);

    // Quintic arc progression (C^2 zero-derivative arrival into elastic settle & pendulum sway at u = 0.72..1.00)
    const sArc = quintic(0.0, 0.82, u);
    const p = a.pos || (a.pos = new THREE.Vector3());
    cubicBezier3(a.from, swingP1, swingP2, swingP3, sArc, p);

    // Gentle damped elastic rod-tip settle bounce & decaying pendulum sway over u = 0.72..1.00
    const tSettle = Math.max(0, a.t - 0.72 * SWING_T);
    const settleEnv = quintic(0.72, 0.80, u) * Math.exp(-5.6 * tSettle);
    const settleDipY = -Math.sin(tSettle * 14.5) * (0.026 + fishLen * 0.022) * settleEnv;
    const swayLat = Math.sin(tSettle * 10.5) * 0.022 * side * settleEnv;
    const swayFwd = Math.sin(tSettle * 8.5) * 0.011 * settleEnv;
    p.y += settleDipY;
    p.addScaledVector(rDir, swayLat).addScaledVector(fDir, swayFwd);

    enforceCameraSafeShell(p, eye, Math.max(0.42, 0.40 + fishLen * 0.14), game.camYaw + game.lookYaw);

    // Single unified C^2 orientation: slerp from `fromQuat` nose-up along pendulum arc into hand cradle
    const settleK = quintic(0.16, 0.78, u);
    const pendSwing = Math.sin(u * Math.PI * 1.6) * (1 - quintic(0.56, 0.86, u)) * 0.11 * a.spin
      + Math.sin(tSettle * 10.5) * 0.095 * side * settleEnv;
    swingSnout.set(0, lerp(0.72, 0.94, settleK), 0)
      .addScaledVector(fDir, lerp(-0.62, -0.20, settleK) + swayFwd * 1.8)
      .addScaledVector(rDir, lerp(0.12 * side, -0.22 * side, settleK) + pendSwing)
      .normalize();
    const dSign = a.dorsalSign || 1;
    swingDorsal.copy(rDir).multiplyScalar(-side * dSign * 0.94).addScaledVector(fDir, -0.22);
    swingDorsal.y = 0.24;
    swingDorsal.addScaledVector(swingSnout, -swingDorsal.dot(swingSnout)).normalize();
    swingSide.crossVectors(swingDorsal, swingSnout).normalize();
    swingBasisM.makeBasis(swingSide, swingDorsal, swingSnout);
    swingTargetQ.setFromRotationMatrix(swingBasisM);

    // Subtle live tail-kick roll decaying smoothly in the cradle
    const kickAng = Math.sin(a.t * 12.5) * 0.10 * Math.exp(-2.1 * a.t) * quintic(0.0, 0.20, u);
    if (Math.abs(kickAng) > 1e-5) {
      swingRollQ.setFromAxisAngle(swingSnout, kickAng);
      swingTargetQ.premultiply(swingRollQ);
    }

    // Lock continuous quaternion hemisphere across all frames so dot() never flips branch mid-slerp!
    if (!a.prevTargetQ) {
      if (a.fromQuat.dot(swingTargetQ) < 0) {
        swingTargetQ.set(-swingTargetQ.x, -swingTargetQ.y, -swingTargetQ.z, -swingTargetQ.w);
      }
      a.prevTargetQ = swingTargetQ.clone();
    } else {
      if (a.prevTargetQ.dot(swingTargetQ) < 0) {
        swingTargetQ.set(-swingTargetQ.x, -swingTargetQ.y, -swingTargetQ.z, -swingTargetQ.w);
      }
      a.prevTargetQ.copy(swingTargetQ);
    }

    const q = a.q || (a.q = new THREE.Quaternion());
    const orientBlend = quintic(0.0, 0.62, u);
    slerpKeepHemisphere(a.fromQuat, swingTargetQ, orientBlend, q);

    // Strict 5-point trajectory + hanging body capsule anti-clipping clamp:
    // p.y - 0.58 * fishLen >= solidTopAt(x, z) + 0.10 across bank, dock, canal wall, ice rim & gunwale/deck!
    if (game.spot) {
      const bodyAxis = netTmp4.set(0, 0, 1).applyQuaternion(q);
      const subBedW = quintic(0.0, 0.24, u);
      let reqPy = -1e9;
      for (let si = 0; si < 5; si++) {
        let sx = p.x, sz = p.z;
        if (si === 1) { sx += bodyAxis.x * (-0.28 * fishLen); sz += bodyAxis.z * (-0.28 * fishLen); }
        else if (si === 2) { sx += bodyAxis.x * (-0.56 * fishLen); sz += bodyAxis.z * (-0.56 * fishLen); }
        else if (si === 3) { sx += fDir.x * 0.14; sz += fDir.z * 0.14; }
        else if (si === 4) { sx -= fDir.x * 0.14; sz -= fDir.z * 0.14; }
        const wyS = game.water ? game.water.heightAt(sx, sz, game.time) : 0;
        const stS = solidTopAt(sx, sz, Math.max(eye.y, p.y) + 1.2, 6.0);
        if (!Number.isFinite(stS) || stS < -1e6) continue;
        const floorY = stS + tailAllowance;
        if (stS > wyS - 0.08 || u >= 0.24) {
          reqPy = Math.max(reqPy, floorY);
        } else {
          reqPy = Math.max(reqPy, lerp(p.y, Math.max(p.y, floorY), subBedW));
        }
      }
      if (p.y < reqPy) {
        p.y = reqPy;
        enforceCameraSafeShell(p, eye, Math.max(0.42, 0.40 + fishLen * 0.14), game.camYaw + game.lookYaw);
        if (p.y < reqPy) p.y = reqPy;
      }
    }

    game.netPose = { pos: p, quat: q };

    if (dt > 0) {
      const invDt = 1 / Math.max(dt, 1e-4);
      const vx = (p.x - a.prevX) * invDt;
      const vy = (p.y - a.prevY) * invDt;
      const vz = (p.z - a.prevZ) * invDt;
      const wy = game.water ? game.water.heightAt(p.x, p.z, game.time) : 0;

      // Exact water-emergence splash + ripple on the frame `prevY < wy && p.y >= wy`
      if (!a.splashed && a.prevY < wy && p.y >= wy) {
        a.splashed = true;
        const tCross = clamp((wy - a.prevY) / Math.max(1e-5, p.y - a.prevY), 0, 1);
        const cx = lerp(a.prevX, p.x, tCross);
        const cz = lerp(a.prevZ, p.z, tCross);
        const spStr = clamp(0.55 + a.size * 0.85, 0.5, 1.5);
        fx.splash(cx, cz, spStr);
        if (fx.waterTear) fx.waterTear(cx, wy, cz, vx * 0.32, Math.max(1.0, vy * 0.52), vz * 0.32, clamp(0.52 + a.size * 0.65, 0.45, 1.35));
        if (game.water && game.water.addRipple) game.water.addRipple(cx, cz, clamp(0.38 + a.size * 0.55, 0.32, 0.95));
        sfx.splash(clamp(0.46 + a.size * 0.40, 0.42, 0.85));
      }

      // Gravity-falling parabolic droplets shed off the fish tail over u = 0.05..0.65
      if (u >= 0.05 && u <= 0.65) {
        swingTailW.set(0, 0, -0.50 * a.size).applyQuaternion(q).add(p);
        if (swingTailW.y > wy + 0.01) {
          const shedRate = (30 + a.size * 18) * (1 - 0.42 * clamp((u - 0.05) / 0.60, 0, 1));
          a.dripAcc += dt * shedRate;
          if (a.dripAcc >= 1) {
            const nDrops = Math.min(3, a.dripAcc | 0);
            a.dripAcc -= nDrops;
            if (fx.shedDroplets) {
              fx.shedDroplets(
                swingTailW.x, swingTailW.y, swingTailW.z,
                vx * 0.26, Math.min(0.38, vy * 0.18) - 0.14, vz * 0.26,
                nDrops,
                { spread: 0.022, vJitter: 0.20, size: 0.0085 + a.size * 0.004, ripple: true, rippleStrength: 0.065 }
              );
            } else {
              fx.drip(swingTailW.x, swingTailW.y, swingTailW.z, nDrops);
            }
          }
        }
      }

      a.prevX = p.x;
      a.prevY = p.y;
      a.prevZ = p.z;
    }

    if (a.t >= SWING_T * 1.16) {
      game.swingAnim = null; game.netPose = null;
      a.done && a.done();
    }
  }

  /* before the mode moves its fish: where the net / gaff / trident wants the fish this frame */
  function netPre(dt) {
    const a = game.netAnim;
    if (!a) { if (!game.swingAnim) game.netPose = null; return; }
    a.t += dt;
    const dur = a.dur || NET_T;
    const u = clamp(a.t / dur);
    a.u = u;
    const fm = game.mode && game.mode.fish;
    const eye = camera.position;

    if (a.tool === 'gaff') {
      const rVec = V[0].set(-a.dirF.z, 0, a.dirF.x);
      netGrip.copy(eye).addScaledVector(rVec, a.side * 0.24).add(V[1].set(0, -0.44, 0)).addScaledVector(a.dirF, 0.42);
      enforceCameraSafeShell(netGrip, eye, 0.36, game.camYaw + game.lookYaw);
      const wy = game.water ? game.water.heightAt(a.at.x, a.at.z, game.time) : a.wy;
      const target = V[2].copy(a.at).setY(wy - 0.08);
      const hullObj = game.spot && game.spot.boat ? game.spot.boat.hull : null;
      const st = gaff.poseStrike(netGrip, target, u, fm && fm.group, {
        side: a.side,
        onBoat: !!a.onBoat,
        hull: hullObj,
        solidTopAt: (qx, qz) => solidTopAt(qx, qz, eye.y + 1.4, 6.0),
        waterY: wy,
        eyePos: eye,
        fishLenM: a.len,
        weightKg: a.weightKg,
        halfWidthUnit: a.halfWidthUnit,
        halfHeightUnit: a.halfHeightUnit,
        fishFromPos: a.fishFrom,
        fishFromQuat: a.fishFromQuat
      });
      if (st && st.fishPos) enforceCameraSafeShell(st.fishPos, eye, 0.42, game.camYaw + game.lookYaw);
      a.gaffState = st;
      a.phase = st.phase;
      if (!st.struck) {
        netHoop.lerpVectors(st.splashPos, st.hookWorldPos, 0.35);
      } else {
        netHoop.copy(st.fishPos);
        netHoop.y -= Math.min(0.18, a.len * 0.12);
      }
      if (dt > 0 && st.strikeHit) {
        fx.splash(st.splashPos.x, st.splashPos.z, 1.2 + Math.min(0.45, a.len * 0.3));
        if (fx.waterTear) fx.waterTear(st.splashPos.x, wy, st.splashPos.z, 0, 1.4, 0, 0.85);
        for (let i = 0; i < 12; i++) {
          fx.normal.spawn(
            st.splashPos.x + rand(-0.12, 0.12), wy + 0.03, st.splashPos.z + rand(-0.12, 0.12),
            { life: rand(0.42, 0.72), vx: rand(-0.65, 0.65), vy: rand(1.3, 2.8), vz: rand(-0.65, 0.65), grav: 9.8, size: rand(0.014, 0.030), alpha: 0.85, color: [0.86, 0.93, 0.98], water: 'above' }
          );
        }
        if (game.water && game.water.addRipple) game.water.addRipple(st.splashPos.x, st.splashPos.z, 0.42);
        sfx.splash(0.88);
        sfx.thud && sfx.thud(0.55);
        game.shake = Math.max(game.shake, 0.24);
      }
      game.netPose = { pos: st.fishPos, quat: st.fishQuat };
      if (fm && fm.group) a.fishGroup = fm.group;
      return;
    }

    if (a.tool === 'harpoon') {
      const wy = game.water ? game.water.heightAt(a.at.x, a.at.z, game.time) : a.wy;
      const railPos = V[0].copy(eye).addScaledVector(a.dirF, a.onBoat ? 1.05 : 0.62);
      railPos.y = a.onBoat ? Math.max(wy + 0.65, eye.y - 0.78) : (eye.y - 0.56);
      const target = V[1].copy(a.at).setY(wy - 0.10);
      const hullObj = game.spot && game.spot.boat ? game.spot.boat.hull : null;
      const hs = harpoon.poseSecure(railPos, wy, target, u, a.len, {
        side: a.side,
        onBoat: !!a.onBoat,
        hull: hullObj,
        solidTopAt: (qx, qz) => solidTopAt(qx, qz, eye.y + 1.4, 6.0),
        weightKg: a.weightKg,
        halfWidthUnit: a.halfWidthUnit,
        halfHeightUnit: a.halfHeightUnit,
        time: game.time,
        eyePos: eye,
        fishGroup: fm && fm.group,
        fishFromPos: a.fishFrom,
        fishFromQuat: a.fishFromQuat
      });
      if (hs && hs.fishPos) enforceCameraSafeShell(hs.fishPos, eye, 0.45, game.camYaw + game.lookYaw);
      a.harpoonState = hs;
      a.phase = hs.phase;
      if (u < 0.24) {
        netHoop.lerpVectors(hs.hitWorldPos, hs.dartTipWorldPos, 0.30);
      } else if (u < 0.54) {
        netHoop.lerpVectors(hs.hitWorldPos, hs.fishPos, 0.35);
      } else {
        netHoop.copy(hs.fishPos).multiplyScalar(0.62)
          .addScaledVector(hs.hitWorldPos, 0.38);
      }
      if (dt > 0 && hs.dartHit) {
        const spScale = 1.55 + clamp(a.len * 0.28, 0, 0.65);
        fx.splash(hs.hitWorldPos.x, hs.hitWorldPos.z, spScale);
        if (fx.waterTear) fx.waterTear(hs.hitWorldPos.x, wy, hs.hitWorldPos.z, 0, 1.8, 0, 1.15);
        for (let i = 0; i < 22; i++) {
          fx.normal.spawn(
            hs.hitWorldPos.x + rand(-0.16, 0.16), wy + 0.04, hs.hitWorldPos.z + rand(-0.16, 0.16),
            { life: rand(0.55, 0.95), vx: rand(-0.95, 0.95), vy: rand(1.9, 4.5), vz: rand(-0.95, 0.95), grav: 9.8, size: rand(0.018, 0.042), alpha: 0.90, color: [0.88, 0.94, 0.99], water: 'above' }
          );
        }
        if (game.water && game.water.addRipple) game.water.addRipple(hs.hitWorldPos.x, hs.hitWorldPos.z, 0.65);
        sfx.splash(0.96);
        sfx.thud && sfx.thud(0.82);
        game.shake = Math.max(game.shake, 0.42);
      }
      game.netPose = { pos: hs.fishPos, quat: hs.fishQuat };
      if (fm && fm.group) a.fishGroup = fm.group;
      return;
    }

    // Advance physical wet-weight oscillator before evaluating spline & posing net
    if (net.stepWetWeight) {
      net.stepWetWeight(dt, a.airWeightFrac || 0, clamp(a.len / 0.85, 0.18, 1.05));
    }
    net.spot = game.spot;
    net.water = game.water;
    net.gameTime = game.time;

    const { phase, rimPitchOffset } = netPoints(a);
    a.phase = phase;
    const wyNow = game.water ? game.water.heightAt(netHoop.x, netHoop.z, game.time) : a.wy;
    a.wyLive = wyNow;
    net.pose(netGrip, netHoop, {
      rimPitchOffset,
      spot: game.spot,
      water: game.water,
      waterY: wyNow
    });

    // Subtle rim ripple & fine spray as front hoop lip slices cleanly into wy
    const lipSlice = net.frontLip ? net.frontLip(netTmp4, 0.0) : netTmp4.copy(netHoop);
    if (a.prevLipY == null) a.prevLipY = lipSlice.y;
    if (dt > 0 && !a.rimSliced && u > 0.05 && u < 0.42 && a.prevLipY >= wyNow && lipSlice.y < wyNow) {
      a.rimSliced = true;
      const sScale = net.scale || 1;
      if (game.water && game.water.addRipple) {
        game.water.addRipple(lipSlice.x, lipSlice.z, clamp(0.22 * sScale, 0.16, 0.44));
        game.water.addRipple(netHoop.x, netHoop.z, clamp(0.16 * sScale, 0.12, 0.34), 0.10);
      }
      if (fx.lineSpray) fx.lineSpray(lipSlice.x, lipSlice.z, 0.26);
    }
    if (dt > 0) a.prevLipY = lipSlice.y;

    // Continuous C^2 head-first fish scoop + smooth slerp from fishFromQuat across u = 0.22..0.58
    const cradleWet = clamp(1 - (net.airWeightFrac || 0) * 0.72, 0.22, 1.0);
    const cradle = a.cradle || (a.cradle = {});
    cradle.side = a.side;
    cradle.bodyDepth = a.bodyDepth;
    cradle.wet = cradleWet;
    cradle.extraSag = net.pocketSag || 0;
    const cp = net.cradlePose ? net.cradlePose(a.len, cradle) : null;

    const lip = net.frontLip ? net.frontLip(V[10], 0.03) : V[10].copy(netHoop).addScaledVector(net.axis(V[11]), 0.18).setY(wyNow + 0.03);
    const mouth = net.mouthCenter ? net.mouthCenter(V[12], 0.01) : net.inside(0.16, V[12]);
    const pocket = cp ? V[13].copy(cp.pos) : net.inside(0.45, V[13]);

    const p = a.leadPos || (a.leadPos = new THREE.Vector3());
    const raidFishModel = (a.raid && a.raidOk !== false && a.raidTarget && a.raidTarget.f) ? a.raidTarget.f : null;
    if (a.raid) {
      if (raidFishModel && raidFishModel.group) {
        if (u < 0.24) {
          p.copy(raidFishModel.group.position);
        } else {
          if (!a.raidCaptured) {
            a.raidCaptured = true;
            a.raidCapturePos.copy(raidFishModel.group.position);
            a.raidCaptureQuat.copy(raidFishModel.group.quaternion);
            a.fishFrom.copy(a.raidCapturePos);
            a.fishFromQuat.copy(a.raidCaptureQuat);
          }
          if (u < 0.44) {
            const sScoop = quintic(0.24, 0.44, u);
            const guideMid = V[15].copy(mouth).lerp(pocket, 0.55);
            cubicBezier3(a.raidCapturePos, mouth, guideMid, pocket, sScoop, p);
          } else {
            p.copy(pocket);
            p.y += Math.sin(game.time * 14.0) * 0.006 * (1 - u * 0.35);
          }
        }
      } else {
        p.copy(pocket);
      }
    } else if (u <= 0.18) {
      p.copy(a.fishFrom);
    } else if (u < 0.56) {
      const sScoop = quintic(0.18, 0.56, u);
      const approach = V[14].copy(a.fishFrom).lerp(lip, 0.52);
      approach.y = Math.min(wyNow - 0.025, Math.max(lip.y + 0.02, a.fishFrom.y));
      const guideIn = V[15].copy(mouth).lerp(pocket, 0.38);
      cubicBezier3(a.fishFrom, approach, guideIn, pocket, sScoop, p);
    } else {
      p.copy(pocket);
    }
    enforceCameraSafeShell(p, eye, 0.42, game.camYaw + game.lookYaw);

    const q = a.bagQuat || (a.bagQuat = new THREE.Quaternion());
    if (cp && cp.quat) {
      const cq = netOutQ.copy(cp.quat);
      if (!a.prevCradleQ) {
        if (a.fishFromQuat.dot(cq) < 0) cq.set(-cq.x, -cq.y, -cq.z, -cq.w);
        a.prevCradleQ = cq.clone();
      } else {
        if (a.prevCradleQ.dot(cq) < 0) cq.set(-cq.x, -cq.y, -cq.z, -cq.w);
        a.prevCradleQ.copy(cq);
      }
      const qBlend = a.raid ? quintic(0.24, 0.48, u) : quintic(0.22, 0.58, u);
      slerpKeepHemisphere(a.fishFromQuat, cq, qBlend, q);
    } else {
      q.copy(a.fishFromQuat);
    }

    // Wet-weight fraction & exact waterline emergence splash
    const airStartU = a.raid ? 0.28 : 0.36;
    const airWeightFrac = u < airStartU ? 0 : clamp((p.y - wyNow + 0.12) / 0.24, 0, 1);
    a.airWeightFrac = airWeightFrac;
    a.curFishPos = p;

    if (dt > 0 && !a.splashed && u >= (a.raid ? 0.36 : 0.42) && ((a.prevFishY <= wyNow && p.y > wyNow) || (u >= 0.62 && p.y > wyNow))) {
      a.splashed = true;
      const spStr = clamp(0.68 + a.len * 0.45, 0.65, 1.45);
      fx.splash(p.x, p.z, spStr);
      if (fx.waterTear) fx.waterTear(p.x, wyNow, p.z, 0, 1.15 + a.len * 0.38, 0, clamp(0.56 + a.len * 0.4, 0.5, 1.25));
      if (game.water && game.water.addRipple) game.water.addRipple(p.x, p.z, clamp(0.42 + a.len * 0.35, 0.38, 0.95));
      sfx.splash(clamp(0.58 + a.len * 0.22, 0.55, 0.88));
    }
    if (dt > 0) a.prevFishY = p.y;

    game.netPose = { pos: p, quat: netOutQ.copy(q) };
    const effFm = raidFishModel || fm;
    if (effFm && effFm.group) a.fishGroup = effFm.group;
  }

  /* after the mode: the bag drapes round the fish, drips, and the sequence ends */
  function netPost(dt) {
    const a = game.netAnim;
    if (!a) return;
    const dur = a.dur || NET_T;
    const u = clamp(a.t / dur);
    const fm = game.mode && game.mode.fish;

    if (a.tool === 'gaff') {
      const st = a.gaffState;
      if (fm && fm.animate && st) fm.animate(game.time, { speed: 0.35, bend: st.bend, struggle: st.struggle });
      if (dt > 0 && st && st.struck && st.fishPos) {
        a.dripAcc = (a.dripAcc || 0) + dt * 24;
        if (a.dripAcc >= 1) {
          const nDrops = Math.min(2, a.dripAcc | 0);
          a.dripAcc -= nDrops;
          if (fx.shedDroplets) {
            fx.shedDroplets(st.fishPos.x, st.fishPos.y - a.len * 0.35, st.fishPos.z, 0, -0.25, 0, nDrops, { spread: 0.08, vJitter: 0.14, size: 0.010, ripple: true, rippleStrength: 0.06 });
          }
        }
      }
      if (a.t >= dur) {
        game.netAnim = null; game.netPose = null;
        gaff.group.visible = false;
        a.done && a.done();
      }
      return;
    }

    if (a.tool === 'harpoon') {
      const hs = a.harpoonState;
      if (fm && fm.animate && hs) fm.animate(game.time, { speed: 0.25, bend: hs.bend, struggle: hs.struggle });
      if (dt > 0 && hs && hs.darted && hs.u < 0.70 && Math.random() < dt * 26) {
        const mx = lerp(hs.hitWorldPos.x, hs.cleatWorldPos.x, Math.random() * 0.75);
        const my = lerp(hs.hitWorldPos.y, hs.cleatWorldPos.y, Math.random() * 0.75);
        const mz = lerp(hs.hitWorldPos.z, hs.cleatWorldPos.z, Math.random() * 0.75);
        fx.normal.spawn(mx, my, mz, { life: 0.48, vx: rand(-0.2, 0.2), vy: rand(0.1, 0.55), vz: rand(-0.2, 0.2), grav: 9.8, size: 0.009, alpha: 0.78, color: [0.88, 0.94, 0.99] });
      }
      if (a.t >= dur) {
        game.netAnim = null; game.netPose = null;
        harpoon.group.visible = false;
        a.done && a.done();
      }
      return;
    }

    const wy = a.wyLive != null ? a.wyLive : a.wy;
    const bottomPre = net.bottom(netTmp5);
    const raidFishModel = (a.raid && a.raidOk !== false && a.raidTarget && a.raidTarget.f) ? a.raidTarget.f : null;
    const effFm = raidFishModel || fm;
    if (raidFishModel && raidFishModel.group && u >= 0.24 && game.netPose) {
      raidFishModel.group.position.copy(game.netPose.pos);
      raidFishModel.group.quaternion.copy(game.netPose.quat);
      raidFishModel.group.updateMatrixWorld(true);
      if (a.raidTarget.guardHalo) a.raidTarget.guardHalo.visible = false;
    }
    const fishY = a.curFishPos ? a.curFishPos.y : (effFm && effFm.group ? effFm.group.position.y : wy - 0.2);
    const airStartU = a.raid ? 0.28 : 0.36;
    const airWeightFrac = u < airStartU ? 0 : clamp((fishY - wy + 0.12) / 0.24, 0, 1);
    a.airWeightFrac = airWeightFrac;

    let load = null;
    const loadMinU = a.raid ? 0.24 : 0.38;
    const wantLoad = a.raid ? (!!raidFishModel && u >= loadMinU) : (u >= loadMinU);
    if (wantLoad) {
      const cp = a.cradle;
      if (cp && cp.load) {
        load = cp.load;
        if (effFm && effFm.animate) {
          const wiggleBend = a.raid ? cp.bend + Math.sin(game.time * 15.0) * 0.14 : cp.bend;
          const wiggleStrug = a.raid ? lerp(0.52, 0.20, airWeightFrac) : lerp(0.14, 0.06, airWeightFrac);
          effFm.animate(game.time, { speed: a.raid ? 0.42 : (a.phase === 'lead' ? 0.22 : 0.28), bend: wiggleBend, struggle: wiggleStrug, gulp: airWeightFrac * 0.42 });
        }
      } else if (effFm && effFm.group) {
        const g = effFm.group, len = g.scale.x || a.len;
        const fwd = V[14].set(0, 0, 1).applyQuaternion(g.quaternion);
        const tailTmp = a._tailTmp || (a._tailTmp = new THREE.Vector3());
        load = { head: V[15].copy(g.position).addScaledVector(fwd, len * 0.45), tail: tailTmp.copy(g.position).addScaledVector(fwd, -len * 0.5), r: len * 0.13 };
        if (effFm.animate) effFm.animate(game.time, { speed: 0.32, bend: 0.55 * a.side, struggle: 0.18 });
      }
    }

    const wet = load
      ? clamp(1 - airWeightFrac * 0.78, 0.16, 1)
      : clamp((wy - bottomPre.y) / 0.25 + (netHoop.y < wy ? 1 : 0), 0, 1);

    net.update(dt, game.time, {
      wet,
      load,
      airWeightFrac,
      extraSag: net.pocketSag || 0,
      sway: a.phase === 'home' ? 0.68 : a.phase === 'lead' ? 0.56 : 0.82,
      spot: game.spot,
      water: game.water,
      waterY: wy
    });

    const bottom = net.bottom(V[13]);
    if (dt > 0 && (load || (a.raid && u >= 0.44)) && bottom.y > wy + 0.01) {
      const drainRate = lerp(48, 14, quintic(0.52, 0.96, u)) * clamp(0.75 + a.len * 0.5, 0.8, 1.5);
      a.dripAcc = (a.dripAcc || 0) + dt * drainRate;
      if (a.dripAcc >= 1) {
        const nDrops = Math.min(3, a.dripAcc | 0);
        a.dripAcc -= nDrops;
        const sScale = net.scale || 1;
        if (fx.shedDroplets) {
          fx.shedDroplets(
            bottom.x, bottom.y + 0.01, bottom.z,
            0, -0.24, 0,
            nDrops,
            { spread: 0.11 * sScale, vJitter: 0.14, size: 0.009 + 0.003 * Math.min(1, a.len), ripple: true, rippleStrength: 0.055 + 0.025 * Math.min(1, a.len) }
          );
        } else {
          fx.drip(bottom.x, bottom.y, bottom.z, nDrops);
        }
      }
      // Micro-ripples blooming on game.water directly under draining silicone bag when over open water
      if (game.water && game.water.addRipple) {
        a.ripTimer = (a.ripTimer || 0) - dt;
        if (a.ripTimer <= 0) {
          a.ripTimer = lerp(0.075, 0.16, quintic(0.56, 0.96, u));
          const rx = bottom.x + rand(-0.10, 0.10) * (net.scale || 1);
          const rz = bottom.z + rand(-0.10, 0.10) * (net.scale || 1);
          const topS = solidTopAt(rx, rz, bottom.y + 0.4, 3.0);
          const rWy = game.water.heightAt(rx, rz, game.time);
          if (topS < rWy - 0.04) {
            game.water.addRipple(rx, rz, 0.048 + Math.random() * 0.032);
          }
        }
      }
    }

    if (a.t >= dur) {
      const keepLock = !!(a.raid && a.holdLockOnEnd);
      game.netAnim = null; game.netPose = null;
      net.group.visible = false;
      if (!keepLock) setRaidScoopLock(false);
      a.done && a.done();
    }
  }

  /* ---------- catch flow ---------- */

  // Ensure modes outside modes_slimshi.js (sea, fly, ice) also get the crisp hooksetWhip sound
  bus.on('hooked', ({ c, quality = 1 } = {}) => {
    if (game.time - (game._hookWhipAt || -9) <= 0.05) return;
    game._hookWhipAt = game.time;
    game.skipReflOnce = 1;
    const kg = !c ? 1 : c.kind === 'lurker' ? 28 : c.kind === 'shiba' ? (c.fakeKg || 12) : (Number(c.weightKg) || 1);
    const isBigFish = kg >= 2.5;
    const power = clamp(0.65 + (Number.isFinite(quality) ? quality : 1) * 0.2 + Math.min(0.45, kg / 10), 0.45, 1.35);
    if (sfx.hooksetWhip) sfx.hooksetWhip(power, isBigFish);
  });

  bus.on('landed', (c) => {
    setRaidScoopLock(false);
    net.group.visible = false;
    gaff.group.visible = false;
    harpoon.group.visible = false;
    game.state = 'reveal';
    game.catch = c;
    recordCatch(c);
    engine.grade.uniforms.uFlash.value = 0.5;
    sfx.whoosh(0.8);
    reveal.show(c, () => bus.emit('reveal-ready', c));
  });

  game.cook = cook;
  game.startCook = (c, opts = {}) => {
    const returnToAq = !!(opts.fromAquarium || game.view === 'aquarium');
    game._cookCtx = {
      c,
      returnToAq,
      pondSource: !!(opts.fromPond || (c && c.pondId > 0)),
      consumed: false,
    };
    if (game.view === 'aquarium') game.closeAquarium();
    game.catch = c;
    reveal.hide();
    game.state = 'cook';
    cook.show(c, () => bus.emit('cook-ready', c));
  };
  game.chooseCook = (key, dish = null) => cook.choose(key, (k) => bus.emit('cook-done', k, game.catch, cook.dish && cook.dish.id), dish);
  game.closeCook = () => {
    const ctx = game._cookCtx || null;
    cook.hide();
    game.catch = null;
    game.state = 'play';
    game._cookCtx = null;
    if (game.mode) game.mode.afterReveal();
    if (ctx && ctx.returnToAq) {
      if (game.ui && typeof game.ui.aquarium === 'function') game.ui.aquarium();
      else game.openAquarium((profile.settings && profile.settings.aqMode) || 'pond');
    }
  };

  game.closeReveal = () => {
    reveal.hide();
    game.catch = null;
    game.state = 'play';
    if (game.mode) game.mode.afterReveal();
  };

  /* ---------- the frame ---------- */

  let rightDownAt = 0, rightMoved = 0;
  let lookVelYaw = 0, lookVelPitch = 0, lookHoldT = 0;
  const SHORE_MAX_YAW = 2.618; // ±150° wide panoramic horizon on shore
  const MIN_TOTAL_PITCH = -1.082; // -62° downward glance (tackle box, deck tread & hanging hook)
  const MAX_TOTAL_PITCH = 0.977;  // +56° skyward gaze (soaring eagles & mountain peaks)
  game.update = (dt) => {
    if (game.view === 'aquarium') {
      game.time += dt;
      engine.time = game.time;
      SHARED.uTime.value = game.time;
      if (game._syncCoopHudVis) game._syncCoopHudVis();
      game.aq.update(dt, game.uiBlockAq ? null : input);
      updateAudio(dt);
      return;
    }
    if (!game.feel) game.feel = createFeel(game, engine);
    if (!game.spot) {
      game.feel.update(dt);
      game.dt = dt;
      game.time += dt;
      engine.time = game.time;
      SHARED.uTime.value = game.time;
      sky.holdEnv = true;
      sky.update(dt, game.time);
      camera.position.set(0, 1.72, 0);
      camera.rotation.set(-0.03, Math.sin(game.time * 0.045) * 0.22, 0, 'YXZ');
      camera.fov = 50;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      sky.sky.position.copy(camera.position);
      reveal.update(dt, null);
      cook.update(dt, null);
      updateAudio(dt);
      const g = engine.grade.uniforms;
      const c = sky.current;
      g.uTint.value.setRGB(...c.tint); g.uLift.value.setRGB(...c.lift); g.uSat.value = c.sat;
      return;
    }
    game.feel.update(dt);
    dt *= game.feel.timeScale;
    game.dt = dt;
    game.time += dt;
    engine.time = game.time;
    SHARED.uTime.value = game.time;
    SHARED.uSunDir.value.copy(sky.sunDir);
    SHARED.uSunCol.value.copy(sky.sun.color).multiplyScalar(sky.sun.intensity * 0.35);
    SHARED.uWind.value = sky.weather.wind;
    if (game.scared && game.time > game.scaredUntil) game.scared = false;

    // Panoramic free-look: right-drag OR keyboard A/D & Left/Right arrows (non-photo, non-typing).
    // DURING a fight, Right-Hold is 100% dedicated to Pumping/Lifting the rod (hold Alt + drag/A/D to peek around).
    const inp = input;
    const mCur = game.mode;
    const raidLocked = !!(game.raidScoopLock || (game.modeId === 'raid' && mCur && mCur.state === 'netting'));
    const fightingNow = !!(mCur && mCur.state === 'fight');
    const altHeld = !raidLocked && (inp.keys.has('AltLeft') || inp.keys.has('AltRight'));
    const ae = typeof document !== 'undefined' ? document.activeElement : null;
    const typing = !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable));

    if (inp.rightPressed) { rightDownAt = game.time; rightMoved = 0; }
    if (inp.right) rightMoved += Math.abs(inp.dx) + Math.abs(inp.dy);
    const tPanDx = game.touchPanDx || 0, tPanDy = game.touchPanDy || 0;
    game.touchPanDx = 0; game.touchPanDy = 0;
    const tStickX = game.touchStickX || 0, tStickY = game.touchStickY || 0;
    const touchPanning = !raidLocked && !game.photo && !game.uiBlock && (Math.abs(tPanDx) + Math.abs(tPanDy) > 0.04);
    const touchSticking = !raidLocked && !game.photo && !game.uiBlock && !fightingNow && (Math.hypot(tStickX, tStickY) > 0.02);
    const twoFingerPeek = !raidLocked && fightingNow && touchPanning && !game.touchThumbLook;
    const looking = !raidLocked && inp.right && rightMoved > 6 && (!fightingNow || altHeld) && !game.photo && !game.uiBlock;
    const keyPanAllowed = !raidLocked && !typing && game.state === 'play' && !game.paused && !game.uiBlock && !game.photo && (!fightingNow || altHeld);
    const keyPanDir = keyPanAllowed
      ? (((inp.keys.has('KeyA') || inp.keys.has('ArrowLeft')) ? 1 : 0) - ((inp.keys.has('KeyD') || inp.keys.has('ArrowRight')) ? 1 : 0))
      : 0;

    // Full 360° seamless rotation on the offshore yacht deck AND in courtyard/pond standby!
    const full360 = !!(game.spot && (
      game.spot.boat ||
      ((game.spot.id === 'villa' || game.spot.id === 'neighbor') && (!mCur || mCur.state === 'ready' || raidLocked))
    ));
    if (game.stationAnim) {
      const sa = game.stationAnim;
      sa.t += dt;
      const u = clamp(sa.t / Math.max(0.05, sa.dur), 0, 1);
      const e = u * u * (3 - 2 * u);
      const dy = Math.atan2(Math.sin(sa.toYaw - sa.fromYaw), Math.cos(sa.toYaw - sa.fromYaw));
      game.camYaw = Math.atan2(Math.sin(sa.fromYaw + dy * e), Math.cos(sa.fromYaw + dy * e));
      game.camPitch = lerp(sa.fromPitch, sa.toPitch, e);
      lookVelYaw = 0;
      lookVelPitch = 0;
      if (u >= 1) {
        game.camYaw = sa.toYaw;
        game.camPitch = sa.toPitch;
        game.stationAnim = null;
      }
    }
    const sens = game.lookSens();
    const minLP = MIN_TOTAL_PITCH - game.camPitch;
    const maxLP = MAX_TOTAL_PITCH - game.camPitch;

    if (raidLocked) {
      // 100% locked cinematic raid camera: smooth 0.18s orient toward scoop target, zero player look/drag!
      lookVelYaw = 0; lookVelPitch = 0; lookHoldT = 0;
      const ra = game.netAnim && game.netAnim.raid ? game.netAnim : null;
      if (ra) {
        const kCam = quintic(0, 0.18, ra.t + dt);
        const totY = lerp(ra.camStartYaw, ra.camGoalYaw, kCam);
        const totP = lerp(ra.camStartPitch, ra.camGoalPitch, kCam);
        let nextLookY = totY - game.camYaw;
        nextLookY = Math.atan2(Math.sin(nextLookY), Math.cos(nextLookY));
        game.lookYaw = nextLookY;
        game.lookPitch = clamp(totP - game.camPitch, minLP, maxLP);
      }
      game.fy = 0; game.fp = 0; game.frameYaw = 0; game.framePitch = 0;
    } else if (game.state === 'idle') {
      lookVelYaw = 0; lookVelPitch = 0; lookHoldT = 0;
      game.lookYaw = damp(game.lookYaw, Math.sin(game.time * 0.045) * 0.35, 0.6, dt);
      game.lookPitch = damp(game.lookPitch, 0.05, 0.6, dt);
    } else if (fightingNow && !altHeld && !twoFingerPeek) {
      lookVelYaw = damp(lookVelYaw, 0, 18, dt);
      lookVelPitch = damp(lookVelPitch, 0, 18, dt);
      lookHoldT = 0;
      game.lookYaw = damp(game.lookYaw, 0, 2.2, dt);
      game.lookPitch = damp(game.lookPitch, 0, 2.2, dt);
    } else {
      const dts = Math.max(dt, 0.004);
      if (looking) {
        const wantVy = clamp((-inp.dx * 0.0038 * sens) / dts, -15, 15);
        const wantVp = clamp((-inp.dy * 0.0036 * sens) / dts, -13, 13);
        lookVelYaw = damp(lookVelYaw, wantVy, 26, dt);
        lookVelPitch = damp(lookVelPitch, wantVp, 26, dt);
        lookHoldT = 3.2;
      } else if (touchPanning || touchSticking) {
        const panVy = touchPanning ? (-tPanDx * 0.0044 * sens) / dts : 0;
        const panVp = touchPanning ? (-tPanDy * 0.0038 * sens) / dts : 0;
        const stickVy = touchSticking ? (-tStickX * 1.65 * sens) : 0;
        const stickVp = touchSticking ? (tStickY * 1.12 * sens) : 0;
        const wantVy = clamp(panVy + stickVy, -14, 14);
        const wantVp = clamp(panVp + stickVp, -11, 11);
        lookVelYaw = damp(lookVelYaw, wantVy, 24, dt);
        lookVelPitch = damp(lookVelPitch, wantVp, 24, dt);
        lookHoldT = 3.2;
      } else if (keyPanDir !== 0) {
        lookVelYaw = damp(lookVelYaw, keyPanDir * 1.48 * sens, 11, dt);
        lookVelPitch = damp(lookVelPitch, 0, 14, dt);
        lookHoldT = 3.2;
      } else {
        // Exponential angular velocity damping for silky camera inertia
        lookVelYaw = damp(lookVelYaw, 0, 14, dt);
        lookVelPitch = damp(lookVelPitch, 0, 14, dt);
      }

      // Soft Angle Cushion: organic deceleration near ±150° shore limits & -62°/+56° pitch limits
      if (!full360) {
        const CUSH_Y = 0.34;
        if (game.lookYaw * lookVelYaw > 0) {
          const remY = SHORE_MAX_YAW - Math.abs(game.lookYaw);
          if (remY < CUSH_Y) lookVelYaw *= clamp(remY / CUSH_Y, 0.05, 1);
        }
      }
      const CUSH_P = 0.24;
      if (lookVelPitch < 0 && (game.lookPitch - minLP) < CUSH_P) {
        lookVelPitch *= clamp((game.lookPitch - minLP) / CUSH_P, 0.05, 1);
      } else if (lookVelPitch > 0 && (maxLP - game.lookPitch) < CUSH_P) {
        lookVelPitch *= clamp((maxLP - game.lookPitch) / CUSH_P, 0.05, 1);
      }

      game.lookYaw += lookVelYaw * dt;
      game.lookPitch = clamp(game.lookPitch + lookVelPitch * dt, minLP, maxLP);

      if (full360) {
        // Seamless 360° wrap-around with zero angle windup
        game.lookYaw = Math.atan2(Math.sin(game.lookYaw), Math.cos(game.lookYaw));
      } else if (Math.abs(game.lookYaw) > SHORE_MAX_YAW) {
        game.lookYaw = damp(game.lookYaw, Math.sign(game.lookYaw) * SHORE_MAX_YAW, 14, dt);
      }

      if (!looking && !touchPanning && !touchSticking && keyPanDir === 0 && !inp.right) {
        const activeCast = mCur && (mCur.state === 'casting' || mCur.state === 'cast' || mCur.state === 'striking');
        if (activeCast) {
          lookHoldT = 0;
          game.lookYaw = damp(game.lookYaw, 0, 3.0, dt);
          game.lookPitch = damp(game.lookPitch, 0, 3.0, dt);
        } else if (lookHoldT > 0) {
          lookHoldT = Math.max(0, lookHoldT - dt);
        } else if (mCur && mCur.state !== 'ready') {
          // Once line is in the water and head-turn pause expires, drift softly back toward target
          game.lookYaw = damp(game.lookYaw, 0, 0.65, dt);
          game.lookPitch = damp(game.lookPitch, 0, 0.65, dt);
        }
      }
    }
    const quickRight = !raidLocked && ((!fightingNow && inp.rightReleased && rightMoved <= 6 && game.time - rightDownAt < 0.4) || game.injectTwitch);
    game.injectTwitch = false;
    if (game.walkshore && game.walkshore.update) game.walkshore.update(dt, raidLocked ? _inertWalkInput : inp, typing || raidLocked);
    // reel speed: wheel or 1-5; drag: Q/E or Shift + wheel (or mobile pinch / +/- during fight)
    const shift = !raidLocked && (inp.keys.has('ShiftLeft') || inp.keys.has('ShiftRight'));
    let dragDelta = raidLocked ? 0 : ((inp.hit('KeyE') ? 1 : 0) - (inp.hit('KeyQ') ? 1 : 0) + (game.mobileDragDelta || 0));
    game.mobileDragDelta = 0;
    if (!raidLocked && inp.wheel && (shift || (inp.touch && fightingNow))) dragDelta -= inp.wheel;
    else if (!raidLocked && inp.wheel && game.state === 'play' && !game.photo) {
      game._wheelGearAcc = clamp((game._wheelGearAcc || 0) - inp.wheel, -4, 4);
      const gStep = game._wheelGearAcc >= 1 ? Math.floor(game._wheelGearAcc) : game._wheelGearAcc <= -1 ? Math.ceil(game._wheelGearAcc) : 0;
      if (gStep) {
        game._wheelGearAcc -= gStep;
        const g0 = game.reelGear;
        game.reelGear = clamp(Math.round(game.reelGear + gStep), 1, 5);
        if (g0 !== game.reelGear) bus.emit('gear', game.reelGear);
      }
    }
    if (!raidLocked) {
      for (let k = 1; k <= 5; k++) if (inp.hit('Digit' + k)) { game.reelGear = k; bus.emit('gear', k); }
    }
    // KeyP toggles the float/lure PiP inset when not typing in an input field
    if (!raidLocked) {
      if (!typing && !game.paused && inp.hit('KeyP')) {
        game.pipOn = !game.pipOn;
        profile.settings.pipOn = game.pipOn;
        save();
        bus.emit('pip-toggled', game.pipOn);
      }
      if (!typing && !game.paused && inp.hit('KeyG')) {
        const shifted = inp.keys && (inp.keys.has('ShiftLeft') || inp.keys.has('ShiftRight'));
        if (shifted) game.setPolarized(!game.polarized);
      }
    }
    // the drag can be set at any time, not only with a fish on: it is the reel's setting, and a
    // fraction of the line's rating so it means the same thing on any line
    if (dragDelta && game.modeId) {
      const d0 = game.dragFrac();
      const d1 = clamp(d0 + dragDelta * 0.05, 0.15, 0.9);
      if (d1 !== d0) {
        profile.drag = { ...(profile.drag || {}), [game.modeId]: d1 };
        save(); bus.emit('drag-change');
        bus.emit('hint', 'drag-set');
      }
    }
    let useNx = inp.nx, useNy = inp.ny;
    if (inp.touch && !inp.down) {
      if (fightingNow || (mCur && mCur.state === 'hand')) {
        useNx = game.mobileFightNx || 0;
      } else if (game.mobileAimActive) {
        useNx = game.mobileAimNx || 0;
        useNy = game.mobileAimNy != null ? game.mobileAimNy : -0.04;
      }
    }
    const modeInp = {
      nx: useNx, ny: useNy,
      down: !raidLocked && (inp.down || !!game.mobileDown) && !game.uiBlock,
      pressed: !raidLocked && (inp.pressed || !!game.mobilePressed) && !game.uiBlock,
      released: !raidLocked && (inp.released || !!game.mobileReleased) && !game.uiBlock,
      rightPressed: quickRight, dx: raidLocked ? 0 : inp.dx, dy: raidLocked ? 0 : inp.dy, wheel: 0, dragDelta, gear: game.reelGear,
      gearMul: [0.45, 0.7, 1, 1.35, 1.75][game.reelGear - 1],
      space: !raidLocked && (inp.hit('Space') || game.injectSpace),
      keyT: !raidLocked && (inp.hit('KeyT') || game.injectT),
      keyR: !raidLocked && (inp.hit('KeyR') || game.injectR),
      // hold F (or the touch button) to open the bail and let line out
      letOut: !raidLocked && (inp.keys.has('KeyF') || game.holdLetOut) && !game.uiBlock && !game.photo
    };
    game.mobilePressed = false;
    game.mobileReleased = false;

    // the rig is only in hand while playing; the title and the map show an empty swim
    if (game.mode && game.mode.parts) { const show = game.state !== 'idle'; for (const p of game.mode.parts) if (p.visible !== show && p.userData.keepHidden !== true) p.visible = show; }
    // no rod for this method (a fish took it or it snapped, and no spare): nothing in hand and
    // nothing to cast until one is bought
    const rodless = !!(game.mode && game.mode.rod && !hasRodNow(game.modeId));
    if (rodless) {
      for (const p of game.mode.parts) p.visible = false;
      if (game.mode.state === 'ready') modeInp.pressed = modeInp.down = modeInp.released = false;
      if (!game.rodlessShown && game.state === 'play') {
        game.rodlessShown = true;
        bus.emit('rod-needed', game.modeId);
        // the shop, open at the rods: there is nothing else to do here until there is one
        if (game.ui && game.ui.openRods) setTimeout(() => game.ui.openRods(), 300);
      }
    } else game.rodlessShown = false;
    game.injectSpace = game.injectT = game.injectR = false;
    swingPre(dt);
    netPre(dt);
    // camera: seated or standing angler, with a little breathing and, at sea, the boat
    // (placed BEFORE the method updates, so the rod is posed from this frame's eye; what it frames
    //  (fish, tip, lean) is last frame's and eased anyway: the rod no longer lags the boat's heave)
    const spot = game.spot;
    const shoreWalk = game.walkshore && game.walkshore.motion ? game.walkshore.motion() : null;
    let pos = V[2].copy(spot.angler);
    let roll = 0;
    if (spot.boat) {
      const b = spot.boat.update(dt, game.time);
      pos.add(b.offset); roll = b.roll;
      game.camPitchBoat = b.pitch;
    }
    pos.y += Math.sin(game.time * 0.9) * 0.004 + (shoreWalk ? shoreWalk.y : 0);
    const m = game.mode;
    if (m && m.camOffset) pos.add(m.camOffset);
    let fightYaw = 0, fightPitch = 0, fovT = 50;
    const swinging = !!(game.swingAnim && game.swingAnim.pos);
    const netTool = game.netAnim ? game.netAnim.tool : null;
    const netting = (!!game.netAnim && !game.netAnim.raid) || swinging;    // raid uses its own 100% locked cinematic camera!
    if (m && ((m.state === 'fight' || m.state === 'landing') && m.fishPos || netting)) {
      // frame the water where the fish is, not the fish itself when it is deep below; while
      // netting / gaffing / harpooning, track the active landing focal point in golden close-up.
      const fw = V[7].copy(swinging ? game.swingAnim.pos : netting ? netHoop : m.fishPos);
      if (netting && !swinging) {
        if (netTool === 'harpoon') fw.y += 0.08;
        else if (netTool === 'gaff') fw.y += (game.netAnim.gaffState && game.netAnim.gaffState.struck) ? -0.04 : 0.10;
        else fw.y += 0.25;
      }
      // (through the ice the fish is framed by the hole itself, not by looking down after it)
      const closeK = m.fight && game.modeId !== 'ice' ? m.fight.close || 0 : 0;
      const gaffHoisted = netTool === 'gaff' && game.netAnim.gaffState && game.netAnim.gaffState.struck;
      if (game.water && !gaffHoisted) fw.y = Math.max(fw.y, game.water.heightAt(fw.x, fw.z, game.time) - lerp(0.3, 2.5, closeK));
      const d = V[3].subVectors(fw, pos);
      const yawToFish = Math.atan2(-d.x, -d.z);
      let dy = yawToFish - game.camYaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const yawGain = (netTool === 'harpoon' || netTool === 'gaff') ? 0.92 : netting ? 0.85 : 0.6;
      const yawLim = (netTool === 'harpoon' || netTool === 'gaff') ? 0.95 : 0.7;
      fightYaw = clamp(dy * yawGain, -yawLim, yawLim);
      fovT = 44;
      // keep the bent tip and the fish's water both in frame: aim between them, widen if needed
      if (netting) {
        const pNet = Math.atan2(d.y, Math.hypot(d.x, d.z));
        if (netTool === 'harpoon') {
          fightPitch = clamp(pNet * 0.94 - (game.camPitch + game.lookPitch), -0.88, 0.45);
          fovT = 58;
        } else if (netTool === 'gaff') {
          fightPitch = clamp(pNet * 0.92 - (game.camPitch + game.lookPitch), -0.85, 0.50);
          fovT = 57;
        } else {
          fightPitch = clamp(pNet * 0.8 - (game.camPitch + game.lookPitch), -0.62, 0.4);
          fovT = 54;
        }
      } else if (m.rod) {
        const tp = m.rod.tipPos;
        const dT = V[6].subVectors(tp, pos);
        const pTip = Math.atan2(dT.y, Math.hypot(dT.x, dT.z));
        const pFish = Math.atan2(d.y, Math.hypot(d.x, d.z));
        const base = game.camPitch + game.lookPitch;
        // Frame both the entire curved rod tip-top AND the fish's water inside the viewport (never crop the bent tip off-screen!)
        const close = m.fight && game.modeId !== 'ice' ? m.fight.close || 0 : 0;
        const mid = lerp(pTip * 0.56 + pFish * 0.44, pFish + 0.08, close * 0.80);
        fightPitch = clamp(mid - base, lerp(-0.35, -0.9, close), 0.72);
        const spread = Math.abs(pTip - pFish) * (1 - close * 0.45) + 0.34;
        fovT = clamp(THREE.MathUtils.radToDeg(spread) * 1.38, lerp(50, 54, close), 66);
      } else fightPitch = -0.05;
      if (!netting) game.shake = Math.max(game.shake, m.fight ? m.fight.danger() * 0.25 : 0);
    } else if (m && m.state === 'ready' && game.modeId === 'lure') {
      fovT = 52;
    }
    if (m && m.fovT && !(m.state === 'fight' || m.state === 'landing')) fovT = m.fovT;
    // while the float rests, ease the view so it sits a little left of and below centre
    const focus = m && m.focus && game.state === 'play' ? m.focus() : null;
    let fwY = 0, fwP = 0;
    if (focus) {
      const d = V[5].subVectors(focus, pos);
      const yawTo = Math.atan2(-d.x, -d.z), pitchTo = Math.atan2(d.y, Math.hypot(d.x, d.z));
      const fovV = THREE.MathUtils.degToRad(camera.fov), fovH = 2 * Math.atan(Math.tan(fovV / 2) * camera.aspect);
      let dy = yawTo - game.camYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      fwY = clamp(dy - fovH * 0.06, -0.6, 0.6);
      fwP = clamp(pitchTo - game.camPitch + fovV * 0.12, -0.3, 0.25);
    }
    if (m && m.camBias && game.state === 'play') { const k = clamp(1 - Math.abs(game.lookPitch) * 2.5, 0, 1); fwY += (m.camBias.yaw || 0) * k; fwP += (m.camBias.pitch || 0) * k; }
    // Portrait (< 0.9 aspect) wide-angle FOV compensation (+12°~16.5°) so 3A hands, rod, float & bank reeds stay cleanly in frame
    const camAsp = camera.aspect || (engine.width / Math.max(1, engine.height)) || 1;
    if (camAsp < 0.9) {
      const pu = clamp((0.9 - camAsp) / 0.46, 0, 1);
      const pEase = pu * (2 - pu);
      const maxBoost = lerp(16.5, 11.8, clamp((fovT - 50) / 16, 0, 1));
      fovT = Math.min(75, fovT + pEase * maxBoost);
    }
    const mobileComfort = mobileFirstPersonComfort(camAsp);
    if (mobileComfort.active && game.view === 'swim' && game.state === 'play') {
      fovT = Math.min(78, fovT + mobileComfort.fovBoost);
    }
    const heavyTrack = netTool === 'harpoon' || netTool === 'gaff';
    const raidHoldNow = !!(game.raidScoopLock || (game.netAnim && game.netAnim.raid));
    if (raidHoldNow) {
      pos.y = spot.angler.y;
      game.frameYaw = 0;
      game.framePitch = 0;
      game.fy = 0;
      game.fp = 0;
      game.shake = 0;
    } else {
      game.frameYaw = damp(game.frameYaw || 0, fwY, 1.3, dt);
      game.framePitch = damp(game.framePitch || 0, fwP, 1.3, dt);
      game.fy = damp(game.fy || 0, fightYaw, heavyTrack ? 7.5 : 2.5, dt);
      game.fp = damp(game.fp || 0, fightPitch, heavyTrack ? 7.5 : 2.5, dt);
      game.shake = damp(game.shake, 0, 3, dt);
    }
    game.fov = damp(game.fov, raidHoldNow ? 48 : fovT, heavyTrack ? 6.0 : 2, dt);
    const sh = game.shake * 0.01;
    const fo = game.feel.offset;
    let walkPitch = shoreWalk ? shoreWalk.pitch : 0;
    let walkRoll = shoreWalk ? shoreWalk.roll : 0;
    let walkFov = shoreWalk ? shoreWalk.fov : 0;
    if (game.walkIn && !game.warmingCurtain && game.state === 'play') {
      const w = game.walkIn;
      w.t += dt;
      const u = clamp(w.t / w.dur, 0, 1);
      const ease = 1 - Math.pow(1 - u, 2.75);
      const rem = 1 - ease;
      const distBack = spot.boat ? 0.72 : 1.95;
      const fwdX = -Math.sin(game.camYaw), fwdZ = -Math.cos(game.camYaw);
      const rightX = Math.cos(game.camYaw), rightZ = -Math.sin(game.camYaw);
      const stride = Math.sin(u * Math.PI * 3.0);
      const bobY = Math.abs(stride) * 0.036 * rem;
      const swayLat = stride * 0.022 * rem;
      pos.x += fwdX * (-distBack * rem) + rightX * swayLat;
      pos.z += fwdZ * (-distBack * rem) + rightZ * swayLat;
      pos.y += bobY;
      walkPitch = 0.085 * rem - Math.abs(stride) * 0.012 * rem;
      walkRoll = stride * 0.011 * rem;
      walkFov = 4.5 * rem;
      const stepPhase = Math.floor(u * 3);
      if (stepPhase > w.steps && stepPhase <= 3) {
        w.steps = stepPhase;
      }
      if (u >= 1) game.walkIn = null;
    }

    if (game.photo) game.photo.update(dt, input);
    else {
      const preBakeOff = game.preBakeYaw != null ? game.preBakeYaw : 0;
      const cYaw = game.camYaw + game.lookYaw;
      const rX = Math.cos(cYaw), rZ = -Math.sin(cYaw);
      const fX = -Math.sin(cYaw), fZ = -Math.cos(cYaw);
      const jx = rand(-sh, sh) + fo.x;
      const jy = rand(-sh, sh) + fo.y;
      const jz = fo.z || 0;
      const comfortRetreat = (mobileComfort.active && game.view === 'swim' && game.state === 'play') ? mobileComfort.retreat : 0;
      camera.position.set(
        pos.x + rX * jx + fX * (jz - comfortRetreat),
        pos.y + jy,
        pos.z + rZ * jx + fZ * (jz - comfortRetreat)
      );
      let camRoll = roll + fo.roll + walkRoll;
      if (spot.boat) {
        // Offshore yacht horizon self-stabilization: keep deep ocean swell parallax while capping roll < 0.9°
        const capR = game.feel.maxBoatRoll || 0.01484;
        const swellR = capR * Math.tanh((roll * 0.58 + (fo.seaRoll || 0)) / capR);
        camRoll = clamp(swellR + fo.roll * 0.65 + walkRoll, -0.0154, 0.0154);
      }
      const useFeelRot = !raidHoldNow;
      camera.rotation.set(
        game.camPitch + game.lookPitch + game.fp + game.framePitch + (game.camPitchBoat || 0) + (useFeelRot ? fo.pitch + walkPitch : 0),
        game.camYaw + game.lookYaw + game.fy + game.frameYaw + (useFeelRot ? fo.yaw : 0) + preBakeOff,
        useFeelRot ? camRoll : 0,
        'YXZ'
      );
      camera.fov = game.fov + (useFeelRot ? game.feel.punch + walkFov : 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    }
    // a dead fish on the surface takes priority over whatever the method would do with a click
    const scooped = game.state === 'play' && !game.paused && scoopFloater(modeInp);
    if (game.state === 'play' && game.mode && !game.paused && !scooped) game.mode.update(dt, modeInp);
    else if (game.mode && game.state !== 'play') game.mode.update(dt, { nx: 0, ny: 0, down: false, pressed: false, released: false, rightPressed: false, dx: 0, dy: 0, wheel: 0, space: false });
    // the drag setting is the reel's, not the fight's: it holds even between fish
    applyDrag();
    // A mode builds holds from its rod's world matrices, and a mode that is mid-rebuild (a new
    // swim, a drilled hole, a fish at the origin for one frame) can hand the arms a rod whose
    // base is not yet finite. That NaN reaches the sleeve geometry, where it is permanent.
    // Catch it at the source: if the rod is not finite this frame, do not rebuild the arms.
    if (game.mode && game.mode.rod) {
      const r = game.mode.rod;
      game.mode.rodBroken = !Number.isFinite(r.base.x + r.base.y + r.base.z + r.axis.x + r.axis.y + r.axis.z);
    }

    // hands on the rod
    const hasRod = m && m.rod && game.state === 'play' && game.view === 'swim' && !rodless;
    const showHandsNow = handsEnabled && !!hasRod && game.showArms !== false && !game.photo;
    if (arms) arms.setVisible(showHandsNow);
    // the lower body: only when handsEnabled and the angler stands on ground (not on a boat deck)
    const showLegs = handsEnabled && !!hasRod && !game.photo && !spot.boat;
    if (legs) {
      legs.setVisible(showLegs);
      if (showLegs) {
        // the eye point is set 1.68 m above whatever the angler stands on (bank, platform, ice)
        const ground = spot.angler.y - 1.68;
        legs.update(camera, m.camOffset && m.camOffset.y < -0.3 ? 'sit' : 'stand', ground, game.camYaw, { seat: game.modeId === 'ice' ? 'bucket' : 'none' });
      }
    }
    if (arms && showHandsNow && !(m && m.rodBroken)) {
      const bodyYaw = spot.boat ? (game.camYaw + game.lookYaw) : (game.camYaw + clamp(game.lookYaw * 0.75, -1.45, 1.45));
      arms.lastYaw = bodyYaw;
      if (!(m.armsCustom && m.armsCustom(arms, camera))) {
        const kind = m.rod.kind || (game.modeId === 'tai' ? 'pole' : 'spin');
        const holds = holdsFor(m.rod, kind, arms.body, { lift: m.liftT || 0, lineHand: m.lineHand || null, thumbPress: m.thumbK || 0, lineOpen: !!m.lineHandOpen, cast: m.state === 'casting' || m.state === 'cast' });
        if (game.netAnim) {
          const a = game.netAnim;
          if (net.group.visible) {
            // the free hand round the net's grip, thumb along the handle toward the hoop
            const along = V[8].subVectors(netHoop, netGrip).normalize();
            const palm = V[9].set(0, -1, 0).addScaledVector(along, 0.3).addScaledVector(V[10].set(-a.dirF.z, 0, a.dirF.x), -a.side * 0.6).normalize();
            holds[a.side > 0 ? 'right' : 'left'] = { at: netGrip.clone(), thumb: along.clone(), palm: palm.clone(), pose: 'grip' };
          } else if (gaff.group.visible && a.gaffState) {
            const along = V[8].subVectors(a.gaffState.hookWorldPos, a.gaffState.handWorldPos).normalize();
            const palm = V[9].set(0, -1, 0).addScaledVector(along, 0.28).addScaledVector(V[10].set(-a.dirF.z, 0, a.dirF.x), -a.side * 0.55).normalize();
            holds[a.side > 0 ? 'right' : 'left'] = { at: a.gaffState.handWorldPos.clone(), thumb: along.clone(), palm: palm.clone(), pose: 'grip' };
          } else if (harpoon.group.visible && a.harpoonState && a.side > 0) {
            const along = V[8].subVectors(a.harpoonState.hitWorldPos, a.harpoonState.handWorldPos).normalize();
            const palm = V[9].set(0, -1, 0).addScaledVector(along, 0.25).normalize();
            holds.right = { at: a.harpoonState.handWorldPos.clone(), thumb: along.clone(), palm: palm.clone(), pose: 'grip' };
          }
        }
        arms.solve(camera, bodyYaw, holds, game.time);
      }
    }

    updateLineSfx(dt);
    updateEndgame(dt);
    updateSeaTopwaterFx();
    game.tickClock(dt);
    // the season as smooth weights: day of year → spring/summer/autumn/winter, blended over a
    // fortnight at each change so nothing pops
    {
      const d = game.day || 105, sw = SHARED.uSeason.value;
      const bump = (c, w) => { let x = Math.abs(((d - c + 547.5) % 365) - 182.5); return clamp(1 - Math.max(0, x - w) / 14, 0, 1); };
      sw.set(bump(105, 32), bump(197, 32), bump(289, 32), bump(15, 32));
      const sum = sw.x + sw.y + sw.z + sw.w || 1; sw.multiplyScalar(1 / sum);
      SHARED.uHour.value = game.hour || 9;
    }
    // 钓况 inputs for the bite roll: season, weather, hour, the sun, the water under the bait
    {
      env.season = seasonOf(game.day); env.weather = game.weatherName; env.hour = game.hour; env.sunElev = sky.current.elev;
      const bp = m && m.baitPos ? m.baitPos() : null;
      env.bottom = m && m.bottomM ? m.bottomM : bp && spot.depthAt ? Math.max(0.3, spot.depthAt(bp.x, bp.z)) : 3;
    }
    sky.holdEnv = game.state !== 'play'
      || !!(game.netAnim || game.swingAnim)
      || !!(m && ['fight', 'landing', 'hand', 'tipland', 'strike', 'striking', 'bite', 'take'].includes(m.state))
      || !!(game.warmup && !game.warmup.status.ready);
    sky.update(dt, game.time);
    sky.sky.position.copy(camera.position);
    if (game.water) game.water.update(dt, game.time, { sky, scene, camera });
    for (const w of spot.extraWater || []) { w.update(dt, game.time, { sky, scene, camera }); if (w.noMirror) w.uniforms.uUseRefl.value = 0; }
    spot.update(dt, game.time);
    if (game.walkshore && game.walkshore.refreshAfterSpotUpdate) game.walkshore.refreshAfterSpotUpdate();
    if (spot.setNight) spot.setNight(sky.current.night);
    if (game.life) game.life.update(dt, game.time, { night: sky.current.night });
    if (game.sightFish && game.state === 'play' && !game.paused) game.sightFish.update(dt);
    if (game.life2) game.life2.update(dt, game.time, { night: sky.current.night });
    updateChum(dt);
    updateBlast(dt);
    if (!game.wfx) game.wfx = createWeatherFx(game);
    game.wfx.update(dt);
    // spray and mist are lit by the sky: sun plus sky on top, sky alone underneath
    if (fx.blastFx && fx.blastFx.active) {
      fx.blastLit.copy(sky.sun.color).multiplyScalar(sky.sun.intensity * 0.22);
      fx.blastLit.r += sky.hemi.color.r * sky.hemi.intensity * 0.75; fx.blastLit.g += sky.hemi.color.g * sky.hemi.intensity * 0.75; fx.blastLit.b += sky.hemi.color.b * sky.hemi.intensity * 0.75;
      fx.blastShade.copy(sky.hemi.color).multiplyScalar(sky.hemi.intensity * 0.55).lerp(scene.fog ? scene.fog.color : sky.hemi.color, 0.35);
    }
    fx.update(dt, game.time, camera);
    netPost(dt);
    // floating casualties of the blast: belly-up with slight side list, limp body/fins, gentle wave bob & faint ripples
    for (let i = game.floaters.length - 1; i >= 0; i--) {
      const f = game.floaters[i];
      f.t += dt;
      if (!f.side) f.side = i % 2 === 0 ? 1 : -1;
      const wy = game.water.heightAt(f.p.x, f.p.z, game.time);
      const y0 = f.keep ? f.p.y : -1.5;
      const bob = Math.sin(game.time * 1.65 + i * 1.3) * 0.008;
      f.model.group.position.x = f.p.x + Math.sin(game.time * 0.35 + i * 1.7) * 0.03;
      f.model.group.position.z = f.p.z + Math.cos(game.time * 0.31 + i * 2.1) * 0.03;
      f.model.group.position.y = f.t < 0 ? y0 : lerp(y0, wy + 0.018 + bob, clamp(f.t / 1.5));
      f.model.group.rotation.order = 'YXZ';
      f.model.group.rotation.z = (f.side || 1) * (Math.PI * 0.86) + Math.sin(game.time * 1.4 + i) * 0.07;
      f.model.group.rotation.x = Math.sin(game.time * 0.9 + i) * 0.05;
      if (f.model.animate) f.model.animate(game.time, { speed: 0, struggle: 0, bend: 0.08 });
      if (f.t >= 0.85 && game.water && game.water.addRipple) {
        if (!f.surfaced) {
          f.surfaced = true;
          game.water.addRipple(f.model.group.position.x, f.model.group.position.z, 0.075);
        } else {
          f.rippleT = (f.rippleT ?? 2.4) - dt;
          if (f.rippleT <= 0) {
            f.rippleT = rand(2.8, 5.6);
            game.water.addRipple(f.model.group.position.x, f.model.group.position.z, 0.03 + Math.random() * 0.025);
          }
        }
      }
      if (game.time > f.until) { if (!f.keep) releaseHookedFish(game, f.model); game.floaters.splice(i, 1); }
    }
    if (game._updateCoopStation) game._updateCoopStation(dt);
    reveal.update(dt, game.state === 'reveal' ? inp : null);
    cook.update(dt, game.state === 'cook' ? inp : null);
    if (game.warmup && game.state !== 'cook') {
      if (game.warmingCurtain === true) {
        flushCustomTexGPU(renderer);
        for (let i = 0; i < 6 && !game.warmup.status.ready; i++) game.warmup.update(0.005);
      } else if (!game.isActiveAction()) {
        game.warmup.update(dt);
      }
    }
    updateAudio(dt);

    // grade: danger tint during a fight, flash decays, underwater wobble in the lure cam is separate
    const g = engine.grade.uniforms;
    g.uFlash.value = damp(g.uFlash.value, 0, 5, dt);
    g.uDanger.value = damp(g.uDanger.value, m && m.fight ? m.fight.danger() : 0, 6, dt);
    const c = sky.current;
    g.uTint.value.setRGB(...c.tint); g.uLift.value.setRGB(...c.lift); g.uSat.value = c.sat;
    if (m && m.setGlow) m.setGlow(c.night);
  };

  // drifting motes around the underwater camera, drawn only in the inset
  const MOTES = 260;
  const mPos = new Float32Array(MOTES * 3);
  for (let i = 0; i < MOTES * 3; i++) mPos[i] = (Math.random() - 0.5) * 3;
  const mGeo = new THREE.BufferGeometry(); mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  const motes = new THREE.Points(mGeo, new THREE.PointsMaterial({ color: 0xc8e0c8, size: 0.012, transparent: true, opacity: 0.55, depthWrite: false }));
  motes.visible = false; motes.frustumCulled = false;
  scene.add(motes);

  /* PiP: the float cam or the lure cam, if the method has one right now. */
  const underFog = new THREE.Color(0x2f6a5c), underTintC = new THREE.Color();
  game.pip = () => {
    if (game.liveBakePip && engine.pipTarget) {
      return {
        camera,
        center: [0.84, 0.50],
        radius: 0.12,
        label: 'warm',
        prepare() {
          motes.visible = true;
          motes.position.copy(camera.position);
          if (game.water && game.water.uniforms.uUseRefl) { game.water._refl = game.water.uniforms.uUseRefl.value; game.water.uniforms.uUseRefl.value = 0; }
        },
        restore() {
          motes.visible = false;
          if (game.water && game.water.uniforms.uUseRefl) game.water.uniforms.uUseRefl.value = game.water._refl;
        }
      };
    }
    if (!game.pipOn || game.photo || game.state !== 'play' || !game.mode || !game.mode.pipInfo) return null;
    const insetEl = typeof document !== 'undefined' ? document.getElementById('inset') : null;
    if (game._calmPipFolded) return null;
    if (insetEl && (insetEl.classList.contains('hidden') || insetEl.classList.contains('pod-minimized'))) return null;
    const info = game.mode.pipInfo();
    if (!info) return null;
    info.camera.layers.enable(1);
    info.camera.aspect = 1; info.camera.updateProjectionMatrix();
    const touch = !!(game.input && game.input.touch);
    const slot = instrumentBayPip(engine.width, engine.height, { touch });
    const center = slot.center;
    const r = slot.radius;
    void info.center;
    let saved = null, bagVis = null;
    return {
      camera: info.camera, center, radius: r, label: info.label,
      prepare() {
        if (info.hide) info.hide.forEach((o) => { o.visible = false; });
        if (net.bag) { bagVis = net.bag.visible; net.bag.visible = false; }
        // the planar reflection belongs to the main camera; the inset uses the sky probe
        if (game.water && game.water.uniforms.uUseRefl) { game.water._refl = game.water.uniforms.uUseRefl.value; game.water.uniforms.uUseRefl.value = 0; }
        if (info.under) {
          motes.visible = true;
          motes.position.copy(info.camera.position);
          motes.rotation.y = game.time * 0.02; motes.position.y += Math.sin(game.time * 0.3) * 0.1;
        }
        if (info.under && scene.fog) {
          saved = { c: scene.fog.color.clone(), n: scene.fog.near, f: scene.fog.far };
          // one water colour for the fog and for the surface seen from below: blue-green at sea,
          // green and murkier in fresh water; darker as the light goes
          const spot = game.spot;
          const tint = spot.underTint != null ? underTintC.set(spot.underTint) : underFog;
          scene.fog.color.copy(tint).multiplyScalar(0.45 + 0.75 * clamp(sky.sunDir.y * 3, 0.15, 1));
          scene.fog.near = spot.underFogDensity || 0.12; scene.fog.far = 0.0001;
          for (const w of [game.water, ...(spot.extraWater || [])]) {
            if (!w || !w.uniforms.uUnderFog) continue;
            w._uf = w.uniforms.uUnderFog.value.clone();
            w.uniforms.uUnderFog.value.copy(scene.fog.color);
          }
        }
      },
      restore() {
        motes.visible = false;
        if (bagVis !== null && net.bag) { net.bag.visible = bagVis; bagVis = null; }
        if (info.hide) info.hide.forEach((o) => { o.visible = true; });
        if (game.water && game.water.uniforms.uUseRefl) game.water.uniforms.uUseRefl.value = game.water._refl;
        if (saved) {
          scene.fog.color.copy(saved.c); scene.fog.near = saved.n; scene.fog.far = saved.f;
          for (const w of [game.water, ...((game.spot && game.spot.extraWater) || [])]) if (w && w._uf) { w.uniforms.uUnderFog.value.copy(w._uf); w._uf = null; }
        }
      }
    };
  };

  let renderParity = 0, lastShadowSpot = null;
  game.render = () => {
    if (game.skipWorldDraw) return;
    renderParity = (renderParity + 1) & 1023;
    const spotChanged = game.spot !== lastShadowSpot;
    if (spotChanged) lastShadowSpot = game.spot;
    const liveBakeActive = !!game.liveBakeActive;
    // Stagger shadow map (even frames) and planar water reflection (odd frames) so both heavy secondary passes never stack
    const idleStride = liveBakeActive ? 1 : (game.perfGuardLevel >= 2 ? (game.state === 'idle' ? 4 : 6) : (game.state === 'idle' ? 4 : 2));
    renderer.shadowMap.needsUpdate = liveBakeActive || spotChanged || (renderParity % idleStride === 0);
    if (game.view === 'aquarium') { game.lastPip = null; reveal.pass.enabled = false; cook.pass.enabled = false; engine.render(game.aq.scene, game.aq.camera, null); return; }
    const p = game.pip();
    game.lastPip = p;
    engine.render(scene, camera, p);
  };

  engine.beforeRender.push((r, s, c) => {
    const liveBakeActive = !!game.liveBakeActive;
    const reflStride = game.state === 'idle' ? 3 : 2;
    if (game.skipReflOnce > 0) {
      game.skipReflOnce -= 1;
      return;
    }
    if (game.water && (liveBakeActive || (game.perfGuardLevel < 1 && (renderParity % reflStride === 1 || renderParity <= 2)))) {
      const bagWasVis = net.bag && net.bag.visible;
      if (bagWasVis) net.bag.visible = false;
      game.water.renderReflection(r, s, c, engine.quality, engine.width * r.getPixelRatio(), engine.height * r.getPixelRatio());
      if (bagWasVis) net.bag.visible = true;
    }
  });

  game.heat = heatNow;
  game.firstInteraction = () => initAudio();
  game.warmup = createWarmup(game, engine);
  game.isWarming = () => !!(game.warmup && !game.warmup.status.ready);
  game.sightFish = createSightFishing(game);
  let sightFishPopulateKey = '';
  bus.on('spot-loaded', () => {
    if (!game.sightFish || !game.spot) return;
    const nextKey = `${game.spot.id || ''}|${game.modeId || ''}`;
    if (nextKey === sightFishPopulateKey && !game.warmingCurtain && game.state === 'play') return;
    sightFishPopulateKey = nextKey;
    game.sightFish.populateForSpot(game.spot, game.spotDef);
  });
  /* ---------- High-Kinship (>= 30) 3D Side-by-Side Co-op Companion Station ---------- */
  {
    const COOP_AMBIENT_ZH = [
      '好水色！今天必出大货！',
      '微风拂面，和挚友并肩下竿真痛快！',
      '看那片鱼星翻泡，水底下准藏着大家伙！',
      '慢品江南热茶，静候黑漂来！'
    ];
    const COOP_AMBIENT_EN = [
      'Great water color! Today is bound to bring a trophy!',
      'Gentle breeze—nothing beats fishing side by side with a close friend!',
      'Look at those rising bubbles—something big is cruising down there!',
      'Sip warm tea and watch for that float plunge!'
    ];
    const COOP_HOOK_ZH = [
      '漂亮！稳住竿稍别松劲！',
      '好家伙，这弯弓力道绝对是大货！稳住！'
    ];
    const COOP_HOOK_EN = [
      'Nice hookset! Keep that rod tip steady—hold the tension!',
      'Whoa, look at that rod bend—definitely a big one!'
    ];
    const COOP_LAND_ZH = [
      '好鱼！这尾成色绝了，回院子摆一桌待客！',
      '漂亮出水！咱们挚友同钓果然旺鱼运！'
    ];
    const COOP_LAND_EN = [
      'What a beauty! Perfect catch for tonight\'s courtyard banquet!',
      'Clean landing! Fishing together really brings the luck!'
    ];

    const coopGroup = new THREE.Group();
    coopGroup.name = 'coopCompanionStation_slimshi';
    coopGroup.visible = false;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b352e, metalness: 0.55, roughness: 0.48 });
    const canvasMat = new THREE.MeshStandardMaterial({ color: 0x5c6a52, roughness: 0.88 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7b5330, roughness: 0.72 });
    const bambooMat = new THREE.MeshStandardMaterial({ color: 0xb98d4b, roughness: 0.68 });
    const rattanMat = new THREE.MeshStandardMaterial({ color: 0x624425, roughness: 0.82 });
    const lanternPaperMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.35, 1.48, 0.62) });
    const lanternHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffb85c,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const rodBlankMat = new THREE.MeshStandardMaterial({ color: 0x382a1e, metalness: 0.35, roughness: 0.36 });
    const ferruleMat = new THREE.MeshStandardMaterial({ color: 0xc99d48, metalness: 0.72, roughness: 0.3 });
    const lineMat = new THREE.LineBasicMaterial({ color: 0xdbe9ee, transparent: true, opacity: 0.68 });
    const floatBodyMat = new THREE.MeshStandardMaterial({ color: 0xf4ead2, roughness: 0.5 });
    const floatTipMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.42, 0.18) });

    // 1. Folding camp chair
    const chair = new THREE.Group();
    const legGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.48, 8);
    for (const sx of [-0.19, 0.19]) {
      const l1 = new THREE.Mesh(legGeo, frameMat);
      l1.position.set(sx, 0.20, 0);
      l1.rotation.x = 0.42;
      const l2 = new THREE.Mesh(legGeo, frameMat);
      l2.position.set(sx, 0.20, 0);
      l2.rotation.x = -0.42;
      chair.add(l1, l2);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.022, 0.40), woodMat);
      arm.position.set(sx, 0.51, 0.02);
      chair.add(arm);
    }
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.03, 0.40), canvasMat);
    seat.position.set(0, 0.38, 0.01);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.42, 0.028), canvasMat);
    backrest.position.set(0, 0.59, 0.19);
    backrest.rotation.x = 0.18;
    chair.add(seat, backrest);
    coopGroup.add(chair);

    // 2. Woven bamboo creel beside chair
    const creel = new THREE.Group();
    creel.position.set(0.39, 0, -0.08);
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.27, 14), bambooMat);
    basket.position.y = 0.135;
    const hoop1 = new THREE.Mesh(new THREE.TorusGeometry(0.138, 0.01, 6, 16), rattanMat);
    hoop1.rotation.x = Math.PI / 2;
    hoop1.position.y = 0.09;
    const hoop2 = new THREE.Mesh(new THREE.TorusGeometry(0.126, 0.01, 6, 16), rattanMat);
    hoop2.rotation.x = Math.PI / 2;
    hoop2.position.y = 0.22;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.026, 14), rattanMat);
    lid.position.y = 0.28;
    creel.add(basket, hoop1, hoop2, lid);
    coopGroup.add(creel);

    // 3. Warm paper lantern on bamboo stand (zero extra PointLights -> zero shader recompile!)
    const lantern = new THREE.Group();
    lantern.position.set(-0.37, 0, -0.14);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.88, 8), bambooMat);
    pole.position.y = 0.44;
    pole.rotation.z = -0.08;
    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.22, 8), bambooMat);
    hanger.position.set(0.08, 0.86, -0.04);
    hanger.rotation.z = Math.PI / 2 - 0.15;
    const lanternPivot = new THREE.Group();
    lanternPivot.position.set(0.17, 0.84, -0.04);
    const globe = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.068, 0.19, 14), lanternPaperMat);
    globe.position.y = -0.12;
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.062, 0.02, 12), rattanMat);
    capTop.position.y = -0.02;
    const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.02, 12), rattanMat);
    capBot.position.y = -0.22;
    lanternPivot.add(globe, capTop, capBot);
    const groundHalo = new THREE.Mesh(new THREE.CircleGeometry(0.54, 20), lanternHaloMat);
    groundHalo.rotation.x = -Math.PI / 2;
    groundHalo.position.set(0.12, 0.016, -0.04);
    lantern.add(pole, hanger, lanternPivot, groundHalo);
    coopGroup.add(lantern);

    // 4. Bankstick Y-rest + slender 6-segment flexing 3D rod + line + bobber
    const restStick = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.54, 8), frameMat);
    restStick.position.set(0.12, 0.27, -0.36);
    const prongL = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.09, 6), ferruleMat);
    prongL.position.set(0.09, 0.56, -0.36);
    prongL.rotation.z = 0.42;
    const prongR = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.09, 6), ferruleMat);
    prongR.position.set(0.15, 0.56, -0.36);
    prongR.rotation.z = -0.42;
    coopGroup.add(restStick, prongL, prongR);

    const rodBase = new THREE.Group();
    rodBase.position.set(0.12, 0.48, 0.06);
    rodBase.rotation.x = 0.26;
    coopGroup.add(rodBase);

    const ROD_SEGS = 6;
    const segLen = 0.58;
    const rodSegs = [];
    let parentPivot = rodBase;
    for (let i = 0; i < ROD_SEGS; i++) {
      const piv = new THREE.Group();
      if (i > 0) piv.position.set(0, 0, -segLen);
      const r0 = lerp(0.014, 0.0032, i / ROD_SEGS);
      const r1 = lerp(0.014, 0.0018, (i + 1) / ROD_SEGS);
      const segMesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, segLen, 8), rodBlankMat);
      segMesh.rotation.x = Math.PI / 2;
      segMesh.position.set(0, 0, -segLen * 0.5);
      piv.add(segMesh);
      if (i < ROD_SEGS - 1) {
        const fer = new THREE.Mesh(new THREE.CylinderGeometry(r1 * 1.16, r1 * 1.16, 0.022, 8), ferruleMat);
        fer.rotation.x = Math.PI / 2;
        fer.position.set(0, 0, -segLen);
        piv.add(fer);
      }
      parentPivot.add(piv);
      rodSegs.push(piv);
      parentPivot = piv;
    }
    const rodTipMarker = new THREE.Object3D();
    rodTipMarker.position.set(0, 0, -segLen);
    parentPivot.add(rodTipMarker);

    const LINE_PTS = 10;
    const lineBuf = new Float32Array(LINE_PTS * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(lineBuf, 3));
    const coopLine = new THREE.Line(lineGeo, lineMat);
    coopLine.frustumCulled = false;
    coopGroup.add(coopLine);

    const coopBobber = new THREE.Group();
    const fb = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), floatBodyMat);
    fb.scale.set(0.7, 1.9, 0.7);
    const ft = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.004, 0.09, 6), floatTipMat);
    ft.position.y = 0.055;
    coopBobber.add(fb, ft);
    coopGroup.add(coopBobber);

    coopGroup.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    scene.add(coopGroup);

    // Scoped HUD kinship pill & companion speech bubble
    let hudWrap = null, pillTextEl = null, bubbleEl = null, bubbleWhoEl = null, bubbleMsgEl = null;
    function ensureCoopHud() {
      if (hudWrap || typeof document === 'undefined') return;
      if (!document.getElementById('fida-coop-style-slimshi')) {
        const st = document.createElement('style');
        st.id = 'fida-coop-style-slimshi';
        st.textContent = `
          #coop-hud-wrap{position:fixed;left:18px;bottom:86px;z-index:28;display:flex;flex-direction:column;align-items:flex-start;gap:8px;pointer-events:none;transition:opacity .25s ease;}
          #coop-hud-wrap.hidden{display:none!important;}
          #coop-hud-wrap .coop-pill{pointer-events:auto;display:inline-flex;align-items:center;gap:8px;padding:7px 12px;border-radius:999px;background:linear-gradient(135deg,rgba(20,44,36,.88),rgba(32,68,54,.88));border:1px solid rgba(132,232,182,.48);box-shadow:0 8px 24px rgba(8,20,16,.32),0 0 14px rgba(80,210,150,.18);color:#ecfff5;font-size:13px;font-weight:600;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);}
          #coop-hud-wrap .coop-close{pointer-events:auto;border:none;background:rgba(255,255,255,.14);color:#ecfff5;width:20px;height:20px;border-radius:50%;cursor:pointer;font-size:13px;line-height:1;display:inline-flex;align-items:center;justify-content:center;padding:0;}
          #coop-hud-wrap .coop-close:hover{background:rgba(255,255,255,.28);}
          #coop-hud-wrap .coop-bubble{max-width:290px;padding:9px 13px;border-radius:14px 14px 14px 4px;background:rgba(252,248,238,.95);border:1px solid rgba(196,154,78,.45);box-shadow:0 10px 26px rgba(12,18,24,.22);color:#2c241b;font-size:13px;line-height:1.45;opacity:0;transform:translateY(6px);transition:opacity .24s ease,transform .24s ease;}
          #coop-hud-wrap .coop-bubble.on{opacity:1;transform:translateY(0);}
          #coop-hud-wrap .coop-who{display:block;font-size:11px;font-weight:700;color:#1f7a4c;margin-bottom:2px;}
          @media (max-width:760px){#coop-hud-wrap{left:10px;bottom:108px;}#coop-hud-wrap .coop-pill{font-size:12px;padding:6px 10px;}}
        `;
        document.head.appendChild(st);
      }
      hudWrap = document.createElement('div');
      hudWrap.id = 'coop-hud-wrap';
      hudWrap.className = 'hidden';
      bubbleEl = document.createElement('div');
      bubbleEl.className = 'coop-bubble';
      bubbleWhoEl = document.createElement('span');
      bubbleWhoEl.className = 'coop-who';
      bubbleMsgEl = document.createElement('span');
      bubbleEl.append(bubbleWhoEl, bubbleMsgEl);

      const pill = document.createElement('div');
      pill.className = 'coop-pill';
      pillTextEl = document.createElement('span');
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'coop-close';
      closeBtn.textContent = '×';
      closeBtn.title = '结束同钓 / Leave Co-op';
      closeBtn.onclick = (e) => {
        e.stopPropagation();
        sfx.click && sfx.click();
        game.setCoopPartner(null);
      };
      pill.append(pillTextEl, closeBtn);
      hudWrap.append(bubbleEl, pill);
      (document.getElementById('hud') || document.getElementById('ui') || document.body).appendChild(hudWrap);
    }

    const baseAnchor = new THREE.Vector3();
    let baseYaw = 0;
    let castTimer = 6.5;
    let castAnimT = -1;
    let rippleDone = false;
    let exciteT = 0;
    let chatCooldown = 14;
    let bubbleHideT = 0;
    let ambientIdx = 0;
    let standaloneBaseBonus = null;
    let standaloneBaseFriend = null;
    const tipWorld = new THREE.Vector3();
    const tipLocal = new THREE.Vector3();
    const waterTargetWorld = new THREE.Vector3();
    const waterTargetLocal = new THREE.Vector3();

    const isZh = () => !profile.settings || profile.settings.lang !== 'en';

    function showCompanionBubble(zhLine, enLine, dur = 5.2) {
      if (!game.coopPartner) return;
      ensureCoopHud();
      if (!bubbleEl) return;
      bubbleWhoEl.textContent = isZh() ? `🎣 挚友 · ${game.coopPartner.name}` : `🎣 ${game.coopPartner.name}`;
      bubbleMsgEl.textContent = isZh() ? zhLine : enLine;
      bubbleEl.classList.add('on');
      bubbleHideT = dur;
    }

    function syncCoopHudText() {
      ensureCoopHud();
      if (!hudWrap || !pillTextEl) return;
      if (!game.coopPartner) {
        hudWrap.classList.add('hidden');
        if (bubbleEl) bubbleEl.classList.remove('on');
        return;
      }
      const nm = game.coopPartner.name || '挚友';
      pillTextEl.textContent = isZh()
        ? `🤝 挚友同钓 · ${nm} · 大鱼幸运共鸣 +15%`
        : `🤝 Co-op · ${nm} · Big-Fish Luck +15%`;
    }

    function syncCoopHudVis() {
      if (!hudWrap) return;
      const titleEl = typeof document !== 'undefined' ? document.getElementById('title') : null;
      const onSwim = !!(game.coopPartner && game.view === 'swim' && game.state !== 'idle' && !titleEl && game.modeId !== 'raid');
      hudWrap.classList.toggle('hidden', !onSwim);
    }
    game._syncCoopHudVis = syncCoopHudVis;

    function placeCoopStation() {
      const sp = game.spot;
      if (!game.coopPartner || !sp || sp.id === 'neighbor' || game.modeId === 'raid') {
        coopGroup.visible = false;
        syncCoopHudVis();
        return;
      }
      const yaw0 = Math.atan2(-sp.look.x, -sp.look.z);
      const fwdX = -Math.sin(yaw0), fwdZ = -Math.cos(yaw0);
      const rightX = Math.cos(yaw0), rightZ = -Math.sin(yaw0);
      const baseGround = sp.angler.y - 1.68;

      // Test +1.6m right flank and -1.6m left flank along the bank/deck, slightly (-0.22m) behind camera shell
      let chosenSide = 1;
      if (!sp.boat && sp.depthAt) {
        const rx = sp.angler.x + rightX * 1.6 - fwdX * 0.22;
        const rz = sp.angler.z + rightZ * 1.6 - fwdZ * 0.22;
        const lx = sp.angler.x - rightX * 1.6 - fwdX * 0.22;
        const lz = sp.angler.z - rightZ * 1.6 - fwdZ * 0.22;
        const rDepth = sp.depthAt(rx, rz);
        const lDepth = sp.depthAt(lx, lz);
        if (rDepth > 0.28 && lDepth < rDepth) chosenSide = -1;
      }
      const bx = sp.angler.x + rightX * (1.6 * chosenSide) - fwdX * 0.22;
      const bz = sp.angler.z + rightZ * (1.6 * chosenSide) - fwdZ * 0.22;
      let groundY = baseGround;
      if (!sp.boat && sp.heightAt) {
        const th = sp.heightAt(bx, bz);
        if (Number.isFinite(th) && Math.abs(th - baseGround) < 0.62) groundY = Math.max(baseGround - 0.18, th);
      }
      baseAnchor.set(bx, groundY, bz);
      baseYaw = yaw0 + (chosenSide > 0 ? -0.06 : 0.06);
      coopGroup.position.copy(baseAnchor);
      coopGroup.rotation.set(0, baseYaw, 0);
      coopGroup.visible = game.state !== 'idle';
      castAnimT = 0;
      rippleDone = false;
      syncCoopHudText();
      syncCoopHudVis();
    }

    game._updateCoopStation = (dt) => {
      syncCoopHudVis();
      if (!game.coopPartner || !game.spot || !coopGroup.visible) {
        if (game.coopPartner && game.spot && game.spot.id !== 'neighbor' && game.modeId !== 'raid' && game.state !== 'idle' && !coopGroup.visible) {
          placeCoopStation();
        }
        return;
      }
      const sp = game.spot;
      if (sp.boat && sp.boat.offset) {
        coopGroup.position.set(
          baseAnchor.x + sp.boat.offset.x,
          baseAnchor.y + sp.boat.offset.y,
          baseAnchor.z + sp.boat.offset.z
        );
      }
      const nightK = clamp((sky.current && sky.current.night) || 0, 0, 1);
      lanternHaloMat.opacity = lerp(0.11, 0.34, nightK) + Math.sin(game.time * 3.1) * 0.015;
      lanternPaperMat.color.setRGB(lerp(1.55, 2.55, nightK), lerp(1.05, 1.62, nightK), lerp(0.52, 0.68, nightK));
      lanternPivot.rotation.z = Math.sin(game.time * 1.4) * 0.04;

      if (exciteT > 0) exciteT = Math.max(0, exciteT - dt);
      castTimer -= dt;
      if (castTimer <= 0 && castAnimT < 0) {
        castAnimT = 0;
        rippleDone = false;
        castTimer = 22 + Math.random() * 14;
      }

      let liftAdd = 0;
      let castOutFrac = 1;
      if (castAnimT >= 0) {
        castAnimT += dt;
        if (castAnimT < 0.75) {
          const u = castAnimT / 0.75;
          liftAdd = Math.sin(u * Math.PI * 0.5) * 0.62;
          castOutFrac = lerp(1, 0.28, u);
        } else if (castAnimT < 1.25) {
          const u = (castAnimT - 0.75) / 0.5;
          liftAdd = Math.cos(u * Math.PI * 0.5) * 0.62 - Math.sin(u * Math.PI) * 0.14;
          castOutFrac = lerp(0.28, 1, u);
          if (u > 0.82 && !rippleDone) {
            rippleDone = true;
            if (game.water && game.water.addRipple) {
              game.water.addRipple(waterTargetWorld.x, waterTargetWorld.z, 0.085);
            }
          }
        } else {
          castAnimT = -1;
        }
      }

      rodBase.rotation.x = 0.25 + liftAdd + Math.sin(game.time * 0.85) * 0.018;
      rodBase.rotation.y = Math.sin(game.time * 0.42) * 0.025;
      const flexAmp = 0.028 + (exciteT > 0 ? Math.sin(game.time * 11) * 0.022 + 0.035 : Math.sin(game.time * 1.9) * 0.008);
      for (let i = 0; i < ROD_SEGS; i++) {
        const w = (i + 1) / ROD_SEGS;
        rodSegs[i].rotation.x = -flexAmp * w * w;
        rodSegs[i].rotation.z = Math.sin(game.time * 1.2 + i * 0.4) * 0.005 * w;
      }
      coopGroup.updateMatrixWorld(true);
      rodTipMarker.getWorldPosition(tipWorld);
      coopGroup.worldToLocal(tipLocal.copy(tipWorld));

      const distOut = 7.2 * castOutFrac;
      waterTargetLocal.set(Math.sin(game.time * 0.25) * 0.18, 0, -distOut);
      coopGroup.localToWorld(waterTargetWorld.copy(waterTargetLocal));
      const wy = game.water && game.water.heightAt
        ? game.water.heightAt(waterTargetWorld.x, waterTargetWorld.z, game.time)
        : 0;
      waterTargetWorld.y = wy + Math.sin(game.time * 2.4) * 0.008;
      coopGroup.worldToLocal(waterTargetLocal.copy(waterTargetWorld));
      coopBobber.position.copy(waterTargetLocal);
      coopBobber.visible = castOutFrac > 0.65;

      const sag = 0.26 * castOutFrac;
      for (let i = 0; i < LINE_PTS; i++) {
        const u = i / (LINE_PTS - 1);
        const lx = lerp(tipLocal.x, waterTargetLocal.x, u);
        const lz = lerp(tipLocal.z, waterTargetLocal.z, u);
        const ly = lerp(tipLocal.y, waterTargetLocal.y + 0.04, u) - Math.sin(Math.PI * u) * sag;
        lineBuf[i * 3] = lx;
        lineBuf[i * 3 + 1] = ly;
        lineBuf[i * 3 + 2] = lz;
      }
      lineGeo.attributes.position.needsUpdate = true;

      if (bubbleHideT > 0) {
        bubbleHideT -= dt;
        if (bubbleHideT <= 0 && bubbleEl) bubbleEl.classList.remove('on');
      }
      if (game.state === 'play' && !game.paused) {
        chatCooldown -= dt;
        if (chatCooldown <= 0) {
          chatCooldown = 20 + Math.random() * 10;
          const k = ambientIdx % COOP_AMBIENT_ZH.length;
          ambientIdx++;
          showCompanionBubble(COOP_AMBIENT_ZH[k], COOP_AMBIENT_EN[k], 5.2);
        }
      }
    };

    game.coopPartner = null;
    game.coopLuckBoost = () => (game.coopPartner ? 0.15 : 0);
    game.setCoopPartner = (partner) => {
      const next = partner && typeof partner === 'object' && partner.name
        ? {
          id: partner.id != null ? partner.id : 0,
          name: String(partner.name),
          kinship: Math.max(30, Number(partner.kinship) || 30),
          spotId: partner.spotId || (game.spotDef && game.spotDef.id) || null
        }
        : null;
      game.coopPartner = next;
      if (game.social && typeof game.social.onGameCoopChanged === 'function') {
        game.social.onGameCoopChanged(next);
      } else if (luck) {
        if (next) {
          if (standaloneBaseBonus === null) {
            standaloneBaseBonus = Number(luck.bonus) || 0;
            standaloneBaseFriend = luck.friend || null;
          }
          luck.bonus = +(standaloneBaseBonus + 0.15).toFixed(4);
          luck.friend = next.name;
        } else if (standaloneBaseBonus !== null) {
          luck.bonus = standaloneBaseBonus;
          luck.friend = standaloneBaseFriend;
          standaloneBaseBonus = null;
          standaloneBaseFriend = null;
        }
      }
      placeCoopStation();
      if (next) {
        chatCooldown = 18;
        exciteT = 1.4;
        showCompanionBubble(COOP_AMBIENT_ZH[0], COOP_AMBIENT_EN[0], 5.6);
      }
      bus.emit('coop-partner-changed', next);
      return next;
    };

    bus.on('spot-loaded', () => {
      if (game.coopPartner) placeCoopStation();
      else coopGroup.visible = false;
    });
    bus.on('hooked', ({ c }) => {
      if (!game.coopPartner || !c || c.kind !== 'fish') return;
      exciteT = 2.6;
      const idx = c.weightKg >= 5 ? 1 : 0;
      showCompanionBubble(COOP_HOOK_ZH[idx], COOP_HOOK_EN[idx], 4.8);
    });
    bus.on('landed', (c) => {
      if (!game.coopPartner || !c || c.kind !== 'fish') return;
      exciteT = 2.0;
      const idx = (Math.random() * COOP_LAND_ZH.length) | 0;
      showCompanionBubble(COOP_LAND_ZH[idx], COOP_LAND_EN[idx], 5.2);
    });
    bus.on('play-mode-changed', (devNow) => {
      if (devNow) profile.dynamite = Math.max(profile.dynamite || 0, 20);
    });
  }

  // what lives for the whole session (sky, fx pools, hands, legs, net, sightFish, coopStation); everything else in the
  // scene belongs to a swim or a method and is freed when it goes
  game.persistent = new Set(scene.children);
  return game;
}
