/* Fishing methods and the fight. Each method owns its rig and turns input into rod,
   line, float or lure motion; all three share one fight model, so a fish behaves the
   same whether it took a float bait, a lure or a jig.

   Units: metres, seconds, kilograms-force for tension. */

import * as THREE from 'three';
import { clamp, lerp, damp, rand, pick, smooth, bus, V, noise1 } from './core_slimshi.js';
import { createLine, createLeader, createFloat, FLOAT, createLure, hookBait, hookMesh, splitShot, spinningReel, conventionalReel, MAT } from './tackle_slimshi.js';
import { createRodLine, solidTopSampler, collidersFrom, endEaser } from './line_slimshi.js';
import { buildFish, LOOKS } from './fish_slimshi.js';
import { profile, rollBite, biteRate, lineFor, makeFish as makeCatch, makeFishLen, selfHook, liveBaitFor } from './profile_slimshi.js';
import { SPECIES, LURES, tackleFor, TEXT, BAITFISH } from './content_slimshi.js';
import { reelFor, buildReelSpecForTheme } from './reels_slimshi.js';
import { createRod } from './rod_slimshi.js';
import { holdBase, holdsFor } from './body_slimshi.js';
import { createStructures, nearestCover } from './structure_slimshi.js';
import { rodFor, rodPowerFor, rodLengthFor, hookFor, hookFit, rodOverload, restDrag, rodLost, rigFit } from './gear_slimshi.js';
import { sfx, setContinuous, fightSfx, panFromWorld } from './audio_slimshi.js';
import { buildJunk, buildShiba } from './critters_slimshi.js';
import { runRaidShowdown } from './raidshowdown_slimshi.js';
import { disposeTree } from './props_slimshi.js';
import { createHookPhysics } from './hookphys_slimshi.js';
import { spotHydrology, pressureNow } from './conditions_slimshi.js';
import { enforceCameraSafeShell, obstacleRodLift } from './contact_slimshi.js';
import { castAim, aimSpread, scatterInto } from './castaim_slimshi.js';

/* Register localized feedback strings for leader abrasion, cover head-turn, dragonfly float perch, and raid net states */
for (const [lang, add] of Object.entries({
  zh: {
    results: {
      abrasion: '子线在水下障碍物上磨断跑鱼了！大鱼冲向障碍时务必高扬鱼竿顶离结构区。',
      lipsplit: '唇皮浅挂被你在红区硬拔豁开了，鱼甩头脱钩跑了！稳住张力、把线控在绿区还能慢慢溜回来。'
    },
    toasts: {
      coverTurned: '漂亮！高扬鱼竿强行把鱼头掰离了水下障碍区！',
      dragonflyFloat: '只是蜻蜓停在漂尖歇脚压沉了半目，慢沉不动不是鱼顿口哦！',
      raidSplashMiss: '扑空了！等鱼游进绿圈再点左键',
      raidGuarded: '这条镇塘鱼有防盗护罩，瞄准旁边没金光的鱼下手！',
      raidTooFar: '超出 8.8 米竹竿够得着的距离，往近处移一点！',
      raidOnShore: '网圈在岸石上，移到水面里才能下网！'
    }
  },
  en: {
    results: {
      abrasion: 'Leader chafed through on underwater cover! Pump the rod high to turn big fish clear of snags.',
      lipsplit: 'That shallow lip-skin hookset tore out under red-zone pressure and the fish shook free! Stay in the green and play it gently.'
    },
    toasts: {
      coverTurned: 'Nice! High rod pressure wrenched its head clear of the snag!',
      dragonflyFloat: 'Just a dragonfly resting on the float tip pressing it down half a band — a slow static dip is not a bite!',
      raidSplashMiss: 'Empty scoop! Wait for a fish to swim into the green ring before clicking.',
      raidGuarded: 'This prize guardian fish has an anti-theft shield — aim for an unshielded fish nearby!',
      raidTooFar: 'Beyond the 8.8 m bamboo pole reach — aim a bit closer!',
      raidOnShore: 'Net ring is on the stone bank — move over the water to scoop!'
    }
  }
})) {
  if (TEXT[lang]) {
    TEXT[lang].results = Object.assign(TEXT[lang].results || {}, add.results);
    TEXT[lang].toasts = Object.assign(TEXT[lang].toasts || {}, add.toasts);
  }
}

/* Benthic & cover-ambushing predators that bolt toward submerged snags, reefs, weeds & pilings */
const COVER_SPECIES = new Set([
  'bass', 'mandarin', 'snakehead', 'carp', 'blackcarp', 'catfish',
  'pike', 'grouper', 'seabream', 'giant', 'koi', 'goldenkoi', 'yellowtail', 'browntrout'
]);

/* Ichthyological Fight Guilds: authentic depth habits, body kinematics & fatigue curves */
const GUILD_BENTHIC_HEAVY = new Set([
  'carp', 'blackcarp', 'giant', 'catfish', 'burbot', 'grouper', 'loach', 'walleye', 'crab', 'prawn'
]);
const GUILD_AERIAL_PREDATOR = new Set([
  'bass', 'culter', 'pike', 'rainbow', 'browntrout', 'char', 'salmon', 'marlin', 'seabass',
  'topmouth', 'sharpbelly', 'mackerel', 'sardine', 'horsemackerel'
]);
const GUILD_COVER_AMBUSHER = new Set(['snakehead', 'mandarin']);
const GUILD_BROADSIDE_BRUISER = new Set([
  'bream', 'crucian', 'tilapia', 'seabream', 'yellowtail', 'bluefin', 'skipjack', 'koi',
  'goldenkoi', 'grasscarp', 'bighead', 'perch', 'hairtail', 'squid'
]);

export function fightGuildFor(c) {
  if (!c) return 'broadside_bruiser';
  if (c.kind === 'lurker') return 'benthic_heavy';
  if (c.kind === 'shiba') return 'broadside_bruiser';
  if (c.kind === 'junk') return 'benthic_heavy';
  const id = c.id;
  if (GUILD_BENTHIC_HEAVY.has(id)) return 'benthic_heavy';
  if (GUILD_AERIAL_PREDATOR.has(id)) return 'aerial_predator';
  if (GUILD_COVER_AMBUSHER.has(id)) return 'cover_ambusher';
  if (GUILD_BROADSIDE_BRUISER.has(id)) return 'broadside_bruiser';
  return 'broadside_bruiser';
}

/* Realistic per-spot Secchi depth (m) & max bank/boat sight horizontal distance (m) */
export const SPOT_OPTICS = {
  ditch:     { secchi: 0.34, maxDist: 3.5 },
  surge:     { secchi: 0.42, maxDist: 4.2 },
  reservoir: { secchi: 0.68, maxDist: 5.0 },
  neighbor:  { secchi: 0.82, maxDist: 5.4 },
  villa:     { secchi: 1.05, maxDist: 6.2 },
  coast:     { secchi: 1.30, maxDist: 6.6 },
  stream:    { secchi: 1.95, maxDist: 8.5 },
  harbor:    { secchi: 2.35, maxDist: 7.2 },
  ice:       { secchi: 1.50, maxDist: 1.55 }
};

function ensureFishWetCache(fish) {
  if (!fish || !fish.U || !fish.U.uWet || !fish.U.uWet.value) return null;
  const uw = fish.U.uWet.value;
  if (fish._iriBase == null) fish._iriBase = uw.y;
  if (fish._finBase == null) fish._finBase = uw.z;
  return uw;
}

function resetFishWetness(fish) {
  if (!fish) return;
  const uw = ensureFishWetCache(fish);
  if (uw) {
    uw.x = 1.0;
    uw.y = fish._iriBase;
    uw.z = fish._finBase;
  }
}

export function underwaterFishVisibility(game, spotId, fishWorldPos, waterY, { airborne = false, landing = false, fish = null, holePos = null } = {}) {
  const sid = spotId || (game && game.spot && game.spot.id) || 'reservoir';
  const opt = SPOT_OPTICS[sid] || SPOT_OPTICS.reservoir;
  const pol = !!(game && game.polarized);
  const effSecchi = opt.secchi * (pol ? 1.28 : 1.0);
  const effMaxDist = opt.maxDist * (pol ? 1.18 : 1.0);

  let vis = 1.0;
  if (!airborne && !landing && fishWorldPos && Number.isFinite(fishWorldPos.x) && Number.isFinite(fishWorldPos.z)) {
    const wy = Number.isFinite(waterY)
      ? waterY
      : (game && game.water && typeof game.water.heightAt === 'function'
        ? game.water.heightAt(fishWorldPos.x, fishWorldPos.z, (game && game.time) || 0)
        : 0);
    const subDepth = Math.max(0, wy - (Number.isFinite(fishWorldPos.y) ? fishWorldPos.y : wy));
    const camPos = game && game.camera && game.camera.position ? game.camera.position : null;
    const horizDist = camPos ? Math.hypot(fishWorldPos.x - camPos.x, fishWorldPos.z - camPos.z) : 2.5;
    const camElev = camPos ? Math.max(0.02, camPos.y - wy) : 1.5;
    const angleRatio = camElev / Math.max(0.25, horizDist);
    // Grazing viewing-angle Fresnel penalty: flat shallow angles (< 0.28) reflect sky glare & hide submerged fish faster
    const rawGrazing = angleRatio >= 0.28
      ? 1.0
      : lerp(pol ? 0.36 : 0.14, 1.0, smooth(0.05, 0.28, angleRatio));
    const grazingFactor = lerp(1.0, rawGrazing, smooth(0.015, 0.08, subDepth));
    vis = Math.exp(-subDepth / Math.max(0.08, effSecchi)) * smooth(effMaxDist, effMaxDist * 0.45, horizDist) * grazingFactor;
    if (sid === 'ice' && holePos) {
      const holeDist = Math.hypot(fishWorldPos.x - holePos.x, fishWorldPos.z - holePos.z);
      vis *= smooth(0.42, 0.12, holeDist);
    }
    vis = clamp(vis, 0, 1);
  }

  if (fish && fish.group) {
    const uw = ensureFishWetCache(fish);
    if (!airborne && !landing && vis < 0.10) {
      fish.group.visible = false;
    } else {
      fish.group.visible = true;
      if (uw) {
        if (airborne || landing || vis >= 0.999) {
          uw.x = 1.0;
          uw.y = fish._iriBase;
          uw.z = fish._finBase;
        } else {
          uw.x = lerp(0.18, 1.0, vis);
          uw.y = fish._iriBase * vis * vis;
          uw.z = lerp(0.24, fish._finBase, vis);
        }
      }
    }
  }
  return vis;
}

/* Underwater PiP visibility bridge: temporarily reveals submerged fish within `maxDist` of `pipCam`
   during the underwater PiP render pass and restores above-water optical visibility right after. */
export function makeUnderwaterPipController() {
  const saved = [];
  let active = false;
  let gatherFn = null;
  const prepare = () => {
    if (active || !gatherFn) return;
    active = true;
    saved.length = 0;
    gatherFn((model, dist, maxDist) => {
      if (!model || !model.group || !(dist <= maxDist)) return;
      const uw = ensureFishWetCache(model);
      saved.push({
        model,
        vis: model.group.visible,
        ux: uw ? uw.x : 1,
        uy: uw ? uw.y : 0.5,
        uz: uw ? uw.z : 0.95
      });
      model.group.visible = true;
      if (uw) {
        const nearK = clamp(1 - dist / Math.max(0.35, maxDist * 1.15), 0.25, 1);
        uw.x = lerp(0.34, 0.92, nearK);
        uw.y = model._iriBase * lerp(0.25, 0.92, nearK);
        uw.z = lerp(0.42, model._finBase, nearK);
      }
    });
  };
  const restore = () => {
    if (!active) return;
    active = false;
    for (let i = 0; i < saved.length; i++) {
      const s = saved[i];
      s.model.group.visible = s.vis;
      const uw = s.model.U && s.model.U.uWet && s.model.U.uWet.value;
      if (uw) {
        uw.x = s.ux;
        uw.y = s.uy;
        uw.z = s.uz;
      }
    }
    saved.length = 0;
  };
  // game_slimshi.js toggles `o.visible = false` in pip.prepare() and `o.visible = true` in pip.restore()
  const hook = {
    get visible() { return true; },
    set visible(v) { if (!v) prepare(); else restore(); }
  };
  return {
    bind(fn, extraHide = null) {
      gatherFn = fn;
      return extraHide && extraHide.length ? [hook, ...extraHide] : [hook];
    },
    prepare,
    restore
  };
}

/* Species with strong benthic / deep-water sounding instinct (`闷头深沉压底`) */
const DEEP_SINK_SPECIES = new Set([
  'carp', 'blackcarp', 'bream', 'seabream', 'catfish', 'giant', 'grouper',
  'bluefin', 'skipjack', 'yellowtail', 'char', 'burbot', 'koi', 'goldenkoi', 'walleye'
]);

/* Smooth +0.28 rad rod elevation hoist synced to `game.swingAnim` pendulum landing (`飞鱼上岸`) */
export function swingHoistPitchAdd(game) {
  const sw = game && game.swingAnim;
  if (!sw) return 0;
  const u = clamp((sw.t || 0) / 1.15, 0, 1.25);
  const rise = smooth(0, 0.26, u);
  const settle = sw.inHand ? 1 : (1 - 0.32 * smooth(0.80, 1.22, u));
  return 0.28 * rise * settle;
}

export function fightAnimParams(f, R, t, { jump = false } = {}) {
  if (!f) return { speed: 0.7, struggle: 0.1, darts: false };
  if (jump) {
    const hz = f.airShakeHz || 10.6;
    return {
      speed: 2.6,
      struggle: 1.35,
      gulp: 0.9,
      alarm: 1.0,
      bend: Math.sin(t * Math.PI * 2 * hz) * 0.44,
      darts: false
    };
  }
  const wk = f.wallowK || 0;
  if (wk > 0.32) {
    return {
      speed: lerp(0.62, 0.26, wk),
      struggle: lerp(0.15, 0.05, wk),
      bend: (f.lateral || 0) * 0.18 + Math.sin(t * 1.6) * 0.12 * (1 - wk * 0.5),
      gulp: 0.55 * wk,
      alarm: 0.14,
      darts: false
    };
  }
  const guild = f.guild || fightGuildFor(f.c);
  const stam = clamp(f.stamina ?? 0.6, 0, 1);
  const kickWave = Math.sin(f.kickPhase != null ? f.kickPhase : t * Math.PI * 2 * 2.6);
  if (f.behaviour === 'steady_drive') {
    // 稳扎稳打长冲: slow, powerful, deep rhythmic tail thrusts (1.35-1.85), zero frantic jitter
    return {
      speed: lerp(1.35, 1.85, clamp(0.30 + stam * 0.56 + 0.14 * (0.5 + 0.5 * kickWave), 0, 1)),
      struggle: 0.06,
      bend: clamp((f.lateral || 0) * 0.28 + kickWave * 0.26 * (0.45 + 0.55 * stam), -0.74, 0.74),
      alarm: 0.54,
      darts: false
    };
  }
  if (f.behaviour === 'deep_sink') {
    // 闷头深沉压底: heavy stubborn downward lean with slow deep caudal beats (0.95-1.30)
    return {
      speed: lerp(0.95, 1.30, clamp(0.26 + stam * 0.60 + 0.14 * (0.5 + 0.5 * kickWave), 0, 1)),
      struggle: 0.04,
      bend: clamp((f.lateral || 0) * 0.32 + kickWave * 0.22 * (0.40 + 0.60 * stam), -0.68, 0.68),
      alarm: 0.38,
      darts: false
    };
  }
  if (guild === 'benthic_heavy') {
    const active = f.behaviour === 'run' || f.behaviour === 'dig';
    return {
      speed: lerp(1.05, 1.62, clamp((active ? 0.55 : 0.15) + stam * 0.55, 0, 1)),
      struggle: f.behaviour === 'headshake' ? 0.18 : 0.05,
      bend: clamp((f.lateral || 0) * 0.44 + kickWave * 0.28 * (0.35 + 0.65 * stam), -0.84, 0.84),
      alarm: 0.42,
      darts: false
    };
  }
  if (guild === 'aerial_predator') {
    return {
      speed: f.behaviour === 'run' ? 2.45 : f.behaviour === 'rise' ? 2.10 : 1.18,
      struggle: f.behaviour === 'headshake' ? 0.58 : 0.14,
      bend: clamp((f.lateral || 0) * 0.36 + (f.behaviour === 'headshake' ? Math.sin(t * Math.PI * 2 * (f.shakeHz || 6.2)) * 0.28 : kickWave * 0.16), -0.75, 0.75),
      sway: f.behaviour === 'headshake' ? Math.sin(t * Math.PI * 2 * (f.shakeHz || 6.2)) * 0.95 : 0,
      alarm: 0.76,
      darts: false
    };
  }
  if (guild === 'cover_ambusher') {
    const checked = !!(f.pumpLift || f.behaviour === 'headshake' || (f.sidePress || 0) > 0.22);
    return {
      speed: (f.ambushBurst || 0) > 0.15 ? 2.65 : f.behaviour === 'run' ? 2.18 : 1.05,
      struggle: checked ? 0.88 : 0.22,
      bend: clamp((f.lateral || 0) * 0.44 + (checked ? Math.sin(t * 13.5) * 0.30 : kickWave * 0.18), -0.86, 0.86),
      alarm: 0.95,
      gulp: checked ? 0.40 : 0.08,
      darts: false
    };
  }
  // broadside_bruiser: steady flank power + 4.5-6 Hz head-nod sway
  const hz = f.shakeHz || 5.2;
  return {
    speed: f.behaviour === 'run' ? 2.05 : 1.15,
    struggle: f.behaviour === 'headshake' ? 0.42 : 0.12,
    bend: clamp(-(f.kiteSide || 1) * 0.32 * (0.4 + 0.6 * stam) + (f.lateral || 0) * 0.26 + kickWave * 0.16, -0.76, 0.76),
    sway: f.behaviour === 'headshake' ? Math.sin(t * Math.PI * 2 * hz) * 1.15 : 0,
    alarm: 0.56,
    darts: false
  };
}

/* Weight-adapted rod-pump lift time constant (`tauLift` in seconds):
   - < 1.2 kg light fish: ~0.12–0.18s brisk, effortless lift
   - 1.2–8 kg medium fish: ~0.18–0.30s meaty elastic bend & hydraulic resistance
   - > 8 kg giant fish: ~0.30–0.52s heavy hydraulic resistance where pumping is essential */
export function pumpTauLiftFor(weightKg = 1) {
  const w = Math.max(0.02, Number(weightKg) || 0.25);
  return clamp(0.11 + Math.pow(w, 0.52) * 0.065, 0.12, 0.52);
}

let activeGameForDepth = null;
export function depthBoundsForMode(game) {
  const modeId = (game && game.modeId) || 'tai';
  const m = game && game.mode;
  if (modeId === 'sea') {
    const maxSea = Math.max(10, Math.round((m && m.bottomM) || 80));
    return { min: 1.0, max: maxSea, step: 0.2, def: Math.min(28, Math.round(maxSea * 0.45)) };
  }
  if (modeId === 'ice') {
    const maxIce = Math.max(1.0, Math.round(((m && m.bottom) || 6) * 10 - 1) / 10);
    return { min: 0.3, max: maxIce, step: 0.1, def: Math.min(3.2, +(maxIce * 0.65).toFixed(1)) };
  }
  if (modeId === 'fly') return { min: 0.2, max: 2.8, step: 0.1, def: 0.6 };
  if (modeId === 'lure') return { min: 0.2, max: 4.5, step: 0.1, def: 1.2 };
  return { min: 0.4, max: 4.5, step: 0.1, def: 1.6 };
}

export function getModeTargetDepth(game) {
  const modeId = (game && game.modeId) || 'tai';
  const m = game && game.mode;
  const b = depthBoundsForMode(game);
  const stored = profile && profile.targetDepth && Number.isFinite(profile.targetDepth[modeId])
    ? profile.targetDepth[modeId]
    : null;
  if (modeId === 'tai' && m) {
    const v = Number.isFinite(m.userTargetDepthM) ? m.userTargetDepthM : (Number.isFinite(m.castSetDepth) ? m.castSetDepth : (stored ?? b.def));
    return clamp(v, b.min, b.max);
  }
  if (modeId === 'sea' && m) {
    const v = Number.isFinite(m.targetDepthM) ? m.targetDepthM : (m.depthM > 0.8 ? m.depthM : (stored ?? b.def));
    return clamp(v, b.min, b.max);
  }
  if (modeId === 'ice' && m) {
    const v = m.jigDepth > 0.25 ? m.jigDepth : (Number.isFinite(m.targetDepthM) ? m.targetDepthM : (stored ?? b.def));
    return clamp(v, b.min, b.max);
  }
  if (m && Number.isFinite(m.targetDepthM)) return clamp(m.targetDepthM, b.min, b.max);
  return clamp(stored ?? b.def, b.min, b.max);
}

export function setModeTargetDepth(game, absMeters = null, deltaMeters = 0) {
  if (!game || !game.mode) return 1.6;
  const modeId = game.modeId || 'tai';
  const m = game.mode;
  const b = depthBoundsForMode(game);
  const cur = getModeTargetDepth(game);
  const raw = absMeters != null && Number.isFinite(+absMeters) ? +absMeters : (cur + (+deltaMeters || 0));
  const next = Math.round(clamp(raw, b.min, b.max) * 10) / 10;
  if (profile) {
    profile.targetDepth = { ...(profile.targetDepth || {}), [modeId]: next };
  }
  m.targetDepthM = next;
  if (modeId === 'tai') {
    m.userTargetDepthM = next;
    m.castSetDepth = next;
  } else if (modeId === 'ice') {
    if (['jig', 'ready', 'drop'].includes(m.state)) {
      m.jigDepth = clamp(next, b.min, Math.max(b.min, ((m.bottom || 6) - 0.08)));
    }
  } else if (modeId === 'sea' && m.rig !== 'topwater') {
    if (['jig', 'soak'].includes(m.state)) {
      m.depthM = clamp(next, b.min, Math.max(b.min, ((m.bottomM || 80) - 0.5)));
    }
  }
  bus.emit('depth-change', next);
  return next;
}

bus.on('depth-step', (dir) => {
  if (!activeGameForDepth || activeGameForDepth.state !== 'play') return;
  if (activeGameForDepth.paused || activeGameForDepth.uiBlock || activeGameForDepth.photo) return;
  if (activeGameForDepth.modeId === 'raid') return;
  setModeTargetDepth(activeGameForDepth, null, (dir > 0 ? 0.2 : -0.2));
  if (sfx && sfx.tick) sfx.tick();
});

/* Pump-lift input: Right Mouse Hold, KeyK / Shift Virtual RMB, or KeyW Hold (respecting UI/photo blocks) */
export function pumpInput(game, inp) {
  if (profile && profile.settings && !profile.settings.fightControl) profile.settings.fightControl = 'pump';
  if (game && (game.uiBlock || game.photo)) return false;
  const gi = game && game.input;
  return !!(inp && inp.right) || !!(gi && (gi.right || (gi.keys && gi.keys.has('KeyW')))) || !!(game && game.holdPump);
}

const UP = new THREE.Vector3(0, 1, 0);
export const yawDir = (yaw, pitch = 0, out = new THREE.Vector3()) =>
  out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
export const yawRight = (yaw, out = new THREE.Vector3()) => out.set(Math.cos(yaw), 0, -Math.sin(yaw));
const SAFE_HOOK_POS = new THREE.Vector3();
const SAFE_HOOK_DIR = new THREE.Vector3();

function sanitizeFightDist(f, fallback = 5) {
  const dist = Math.max(0.75, Number.isFinite(f && f.dist) ? f.dist : fallback);
  if (f) f.dist = dist;
  return dist;
}

function isFiniteVec3(v) {
  return !!v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function safeUnderwaterHookPoint(out, { source = null, cam = null, yaw = 0, water = null, spot = null, time = 0, minDist = 1.6, subDepth = 0.3 } = {}) {
  if (isFiniteVec3(source)) out.copy(source);
  else if (cam && isFiniteVec3(cam.position)) {
    yawDir(Number.isFinite(yaw) ? yaw : 0, 0, SAFE_HOOK_DIR);
    out.copy(cam.position).addScaledVector(SAFE_HOOK_DIR, Math.max(minDist, 1.6));
  } else {
    out.set(0, -Math.max(0.2, subDepth), -Math.max(minDist, 1.6));
  }
  if (cam && isFiniteVec3(cam.position)) {
    let dx = out.x - cam.position.x;
    let dz = out.z - cam.position.z;
    let horiz = Math.hypot(dx, dz);
    if (!(horiz >= minDist)) {
      if (horiz < 1e-4) {
        yawDir(Number.isFinite(yaw) ? yaw : 0, 0, SAFE_HOOK_DIR);
        dx = SAFE_HOOK_DIR.x; dz = SAFE_HOOK_DIR.z; horiz = 1;
      }
      const k = minDist / Math.max(horiz, 1e-4);
      out.x = cam.position.x + dx * k;
      out.z = cam.position.z + dz * k;
    }
  }
  if (spot && typeof spot.clampInWater === 'function') spot.clampInWater(out, 0.18);
  const wy = water && typeof water.heightAt === 'function' ? water.heightAt(out.x, out.z, time) : NaN;
  const rawDepth = spot && typeof spot.depthAt === 'function' ? spot.depthAt(out.x, out.z) : 1.2;
  const depth = clamp(Number.isFinite(rawDepth) ? rawDepth : 1.2, 0.28, 4.5);
  const sink = clamp(subDepth, 0.18, Math.max(0.18, depth - 0.04));
  if (Number.isFinite(wy)) out.y = wy - sink;
  else if (cam && isFiniteVec3(cam.position)) out.y = cam.position.y - sink;
  else if (!Number.isFinite(out.y)) out.y = -sink;
  if (!isFiniteVec3(out)) out.set(0, -sink, -Math.max(minDist, 1.6));
  return out;
}

function currentPressure(game, spotId, out = null) {
  return pressureNow({
    spotId,
    weather: game && game.sky ? game.sky.weather : 'clear',
    season: game && game.season,
    hour: game && Number.isFinite(game.hour) ? game.hour : undefined,
    time: game && Number.isFinite(game.time) ? game.time : 0,
    out
  });
}

function pressureCatchScore(c) {
  if (!c) return -1e9;
  if (c.kind === 'lurker') return 9e6;
  if (c.kind !== 'fish') return -1e5;
  const sp = SPECIES[c.id];
  return (c.weightKg || 0) * 18 + ((c.q || 50) * 0.18) + ((sp && sp.rarity) || 0) * 12;
}

function pressureBoostCatch(c, pressure, qBoost = 0) {
  if (!pressure || !c || c.kind !== 'fish' || !SPECIES[c.id]) return c;
  if (profile.devTarget && profile.devTarget.id === c.id) return c;
  let next = c;
  if (pressure.frenzyWindow && Math.random() < 0.35) {
    const alt = makeCatch(c.id, SPECIES[c.id], Math.min(100, Math.round((c.q || 52) + 12 + Math.random() * 12)));
    if (pressureCatchScore(alt) > pressureCatchScore(next)) next = alt;
  }
  const pBoost = pressure.frenzyWindow ? 12 + Math.random() * 8 : qBoost;
  const totalBoost = Math.max(qBoost, pBoost);
  if (totalBoost > 0) next = makeCatch(next.id, SPECIES[next.id], Math.min(100, Math.round((next.q || 50) + totalBoost)));
  return next;
}

function taiPressureRateMul(pressure, tune, baitDepth, realDepth) {
  if (!pressure) return 1;
  if (!pressure.lowOxygen) return pressure.biteMul || 1;
  const offBottom = (tune && tune.diao >= tune.tiao) || baitDepth < realDepth - 0.16;
  return offBottom ? pressure.midMul : pressure.bottomMul;
}

function lurePressureRateMul(pressure, lureId, depth) {
  if (!pressure) return 1;
  if (!pressure.lowOxygen) return pressure.biteMul || 1;
  const upperTrack = lureId === 'popper' || depth < 1.65 || (lureId !== 'softbait' && depth < 2.6);
  return upperTrack ? Math.max(pressure.midMul, pressure.topMul * 0.96) : pressure.bottomMul;
}

function lureHooksetQuality(biteT = 0) {
  const off = Math.abs((Number.isFinite(biteT) ? biteT : 0) - 0.18) / 0.22;
  return clamp(1 - off * 0.60, 0.48, 1);
}

/* ---------- the fight ---------- */

export function createFight(c, { mode, lineKg, dragKg = null, maxDist = 40, landDist = 2.2, holdDist = null, gearMode = null, rod = true, rodLen = null, initialDepth = null, hooksetQuality = 0.76, hooksetSource = 'manual' }) {
  // the tackle box: a soft rod cushions lunges, a stiff one gains faster but shocks thin line;
  // a hook too small for the fish may open out under load
  const gMode = gearMode || mode;
  const rodK = rodPowerFor(gMode);
  const hook = hookFor(gMode);
  const baseRodLen = rodLen || rodLengthFor(gMode, gMode === 'ice' ? 0.86 : gMode === 'fly' ? 2.75 : gMode === 'sea' ? 1.9 : 2.1);
  const W = Math.max(0.01, Number(c && (c.fakeKg || c.weightKg)) || 0.1);
  const power = c.power || 0.3;
  const fishLenM = clamp(((c && c.lengthCm) || 38) / 100, 0.16, 3.2);
  const minTurnRadius = Math.max(0.85, fishLenM * 2.1);
  const maxYawRate = clamp(2.6 / Math.max(0.35, fishLenM * 1.6), 0.75, 3.2);
  const hasSinkHabit = !!(c && DEEP_SINK_SPECIES.has(c.id));
  const hookQ = clamp(Number.isFinite(hooksetQuality) ? hooksetQuality : 0.76, 0.35, 1);
  const hooksetTier = hookQ >= 0.90 ? 'solid' : hookQ <= 0.58 ? 'shallow' : 'standard';
  const hookHoldGuard = hooksetTier === 'solid' ? 1.35 : hooksetTier === 'shallow' ? 0.78 : 1;
  const slackGuard = hooksetTier === 'solid' ? 1.22 : hooksetTier === 'shallow' ? 0.90 : 1;
  // True weight-scaled pull in kgf (monotonically scaled from 15g micro-fish up to 300kg+ pelagics)
  const peak = c.kind === 'lurker' ? 999 : Math.max(0.018, Math.pow(W, 0.74) * power * 1.48);
  const guild = fightGuildFor(c);
  const initDepthFrac = guild === 'benthic_heavy'
    ? 0.90
    : guild === 'aerial_predator'
      ? 0.36
      : guild === 'cover_ambusher'
        ? (c && c.id === 'mandarin' ? 0.84 : 0.34)
        : 0.58;
  const initKite = Math.random() < 0.5 ? -1 : 1;
  const initHeading = guild === 'cover_ambusher' ? initKite * rand(0.35, 0.85) : initKite * rand(0.15, 0.55);
  const tauLift = pumpTauLiftFor(W);
  const f = {
    c, mode, guild, lineKg, dragKg, maxDist, landDist, rodMode: rod ? gMode : null,
    fishLenM, minTurnRadius, maxYawRate, tauLift, weightKg: W,
    stamina: 1, tension: 0.2, rawT: 0, dist: 6,
    heading: initHeading, targetHeading: initHeading, driveHeading: initHeading,
    lateral: 0, depthFrac: initDepthFrac,
    fishDepth: initialDepth,
    hooksetQ: hookQ, hooksetTier, hooksetSource, lipTear: 0, lipTearRisk: 0,
    behaviour: 'run',
    btime: guild === 'cover_ambusher' ? rand(1.1, 1.55) : rand(0.95, 1.35),
    slack: 0, result: null, canLand: false, jumpT: -1, jumpCount: 0,
    peak, gained: 0, paid: 0, sidePress: 0, t: 0,
    pull: 0, reel: 0, give: 0,
    usePump: false, pumpLift: false, pumpSlack: 0, pumpSlackM: 0, pumpReserve: 0, pumpTopped: false, pumpFromHigh: false,
    windWindow: false, grinding: false, reelTurnMul: 0,
    shakePulse: 0,
    shakeHz: guild === 'benthic_heavy' ? rand(3.3, 4.3) : guild === 'broadside_bruiser' ? rand(4.5, 6.0) : 5.8,
    airShakeHz: rand(9.5, 12.0),
    shakeT: 0,
    kickHz: clamp(lerp(3.4, 2.2, clamp((fishLenM - 0.22) / 1.15, 0, 1)), 2.2, 3.4),
    kickPhase: Math.random() * Math.PI * 2,
    kickPulse: 0,
    kiteSide: initKite,
    _kiteFlipCd: 5.5,
    _didDrive: false,
    _didSink: false,
    behaviorsSeen: ['run'],
    ambushBurst: guild === 'cover_ambusher' ? 1.0 : 0,
    wallowK: 0,
    abrasion: 0, coverTarget: null, inCover: false, coverRushes: 0, coverCooldown: 0,
    step(dt, inp) {
      f.t += dt;
      if (f.result) return;
      sanitizeFightDist(f, 5);
      f._kiteFlipCd = Math.max(0, (f._kiteFlipCd || 0) - dt);
      if (f.ambushBurst > 0) f.ambushBurst = Math.max(0, f.ambushBurst - dt * 0.65);
      if (Number.isFinite(inp.fishDepth)) f.fishDepth = Math.max(0, inp.fishDepth);
      const canJumpMode = gMode !== 'ice';
      const deepNoJump = f.fishDepth != null && f.fishDepth > 1.15;
      const shallowCanJump = canJumpMode && (f.fishDepth != null ? f.fishDepth < 1.15 : f.depthFrac < 0.22);
      // Enforce deep-water no-jump even if fishDepth arrived right after a state flip
      if (f.behaviour === 'jump' && (deepNoJump || !canJumpMode) && (f.jumpT || 0) < 0.06) {
        f.behaviour = 'headshake'; f.jumpT = -1;
        f.shakeHz = guild === 'benthic_heavy' ? rand(3.3, 4.3) : guild === 'broadside_bruiser' ? rand(4.5, 6.0) : rand(5.2, 6.8);
        f.shakeT = 0;
      }

      const enterSteadyDrive = () => {
        f.behaviour = 'steady_drive';
        f.btime = rand(2.4, 4.6);
        const qSign = Math.abs(f.lateral) > 0.62 ? -Math.sign(f.lateral) : (f.kiteSide || 1);
        f.kiteSide = qSign;
        // Lock onto a committed outward (~0°) or 40°–65° (0.70–1.13 rad) quartering vector (zero random flips)
        f.driveHeading = Math.random() < 0.34 ? rand(-0.18, 0.18) : qSign * rand(0.70, 1.13);
        f.targetHeading = f.driveHeading;
        f.kickHz = clamp(lerp(3.4, 2.2, clamp((fishLenM - 0.22) / 1.15, 0, 1)) + rand(-0.12, 0.12), 2.2, 3.4);
        f._didDrive = true;
      };

      const enterDeepSink = () => {
        f.behaviour = 'deep_sink';
        f.btime = rand(2.0, 3.8);
        f.targetHeading = clamp(f.heading, -0.78, 0.78);
        f.kickHz = clamp(lerp(2.05, 1.45, clamp((fishLenM - 0.22) / 1.15, 0, 1)), 1.4, 2.15);
        f._didSink = true;
      };

      // behaviour changes with authentic, weighty cadence (steady_drive, deep_sink, run, headshake, hold, jump)
      f.btime -= dt;
      if (f.btime <= 0) {
        const prevB = f.behaviour;
        const tired = f.stamina < 0.28;
        const r = Math.random();
        const allowJump = guild !== 'benthic_heavy' && guild !== 'cover_ambusher' && !!c.jump;
        const wantsJump = allowJump && !tired && f.jumpCount < 3 && (r < c.jump * (guild === 'aerial_predator' ? 0.34 : 0.24) || (prevB === 'rise' && r < 0.78));

        if (!tired && !f._didDrive && prevB !== 'steady_drive' && prevB !== 'rise' && r < 0.72) {
          enterSteadyDrive();
        } else if (!tired && !f._didSink && prevB !== 'deep_sink' && prevB !== 'rise' && r < (hasSinkHabit || guild === 'benthic_heavy' ? 0.85 : 0.62)) {
          enterDeepSink();
        } else if (wantsJump && (deepNoJump || !canJumpMode)) {
          if (Math.random() < 0.55) {
            f.behaviour = 'headshake'; f.btime = rand(0.95, 1.50); f.shakeHz = rand(5.2, 6.8); f.shakeT = 0;
          } else {
            enterSteadyDrive();
          }
        } else if (wantsJump && shallowCanJump && f.depthFrac < 0.36) {
          f.behaviour = 'jump'; f.btime = 1.1; f.jumpT = 0; f.jumpCount++;
          f.airShakeHz = rand(9.5, 12.0);
          bus.emit('fish-jump');
        } else if (wantsJump && prevB !== 'rise') {
          f.behaviour = 'rise'; f.btime = rand(0.95, 1.45);
        } else if (guild === 'benthic_heavy' || hasSinkHabit) {
          if (!tired && W >= 1.4 && r > 0.86 && prevB !== 'headshake') {
            f.behaviour = 'headshake'; f.btime = rand(0.9, 1.45); f.shakeHz = rand(3.2, 4.4); f.shakeT = 0;
          } else if (!tired && r < 0.36 && prevB !== 'steady_drive') {
            enterSteadyDrive();
          } else if (r < (tired ? 0.42 : 0.76) && prevB !== 'deep_sink') {
            enterDeepSink();
          } else if (!tired && r < 0.86) {
            f.behaviour = 'run'; f.btime = rand(1.1, 2.1);
            f.targetHeading = (f.kiteSide || 1) * rand(0.25, 0.92);
          } else {
            f.behaviour = tired ? 'rest' : 'hold';
            f.btime = rand(0.85, 1.65) * (tired ? 1.4 : 1);
          }
        } else if (guild === 'broadside_bruiser') {
          if (f._kiteFlipCd <= 0 && Math.random() < 0.18) { f.kiteSide = -f.kiteSide; f._kiteFlipCd = 6.5; }
          if (!tired && r > 0.78 && prevB !== 'headshake') {
            f.behaviour = 'headshake'; f.btime = rand(0.85, 1.40); f.shakeHz = rand(4.5, 6.0); f.shakeT = 0;
          } else if (!tired && r < 0.38 && prevB !== 'steady_drive') {
            enterSteadyDrive();
          } else if (r < (tired ? 0.32 : 0.62) && prevB !== 'deep_sink') {
            enterDeepSink();
          } else if (!tired && r < 0.78) {
            f.behaviour = 'run'; f.btime = rand(1.0, 2.0);
            f.targetHeading = (f.kiteSide || 1) * rand(0.68, 1.18);
          } else {
            f.behaviour = tired ? 'rest' : 'hold';
            f.btime = rand(0.8, 1.55) * (tired ? 1.5 : 1);
          }
        } else if (guild === 'cover_ambusher') {
          if (!tired && r > 0.72 && prevB !== 'headshake') {
            f.behaviour = 'headshake'; f.btime = rand(0.8, 1.35); f.shakeHz = rand(6.2, 8.0); f.shakeT = 0;
          } else if (!tired && r < 0.34 && prevB !== 'steady_drive') {
            enterSteadyDrive();
          } else if (!tired && r < 0.56 && prevB !== 'deep_sink') {
            enterDeepSink();
          } else if (!tired && r < 0.72) {
            f.behaviour = 'run'; f.btime = rand(0.95, 1.85);
            f.targetHeading = (f.kiteSide || 1) * rand(0.45, 1.15);
          } else {
            f.behaviour = tired ? 'rest' : 'hold';
            f.btime = rand(0.75, 1.45) * (tired ? 1.45 : 1);
          }
        } else {
          // aerial_predator: wide powerful runs, steady quartering drives, and occasional deep hold
          if (!tired && W >= 0.9 && r > 0.82 && prevB !== 'headshake') {
            f.behaviour = 'headshake'; f.btime = rand(0.8, 1.35); f.shakeHz = rand(5.8, 7.6); f.shakeT = 0;
          } else if (!tired && r < 0.40 && prevB !== 'steady_drive') {
            enterSteadyDrive();
          } else if (!tired && r < 0.58 && prevB !== 'deep_sink') {
            enterDeepSink();
          } else if (!tired && r < 0.82) {
            f.behaviour = 'run'; f.btime = rand(0.95, 2.1) * (0.65 + (c.run || 0.5) * 0.45);
            f.targetHeading = (f.kiteSide || 1) * rand(0.55, 1.22);
          } else {
            f.behaviour = tired ? 'rest' : 'hold';
            f.btime = rand(0.75, 1.5) * (tired ? 1.5 : 1);
          }
        }
        if (!f.behaviorsSeen.includes(f.behaviour)) f.behaviorsSeen.push(f.behaviour);
      }

      /* ---------- Weight-Adapted Pump (Lift) + Rapid Slack-Wind (2.6x Burst Retrieve) ---------- */
      const ctrl = (profile && profile.settings && profile.settings.fightControl) || 'pump';
      const usePump = dragKg != null && ctrl !== 'classic';
      f.usePump = usePump;
      const rawPump = usePump ? !!inp.pumpLift : false;
      const dualHold = usePump && rawPump && !!inp.reel && (f.tension / Math.max(0.3, lineKg) < 0.86);
      f.dualCoop = dualHold;
      const coopLiftDur = clamp(0.68 + tauLift * 1.15, 0.80, 1.28);
      const coopDropDur = 0.72;
      if (dualHold) {
        // Holding Left + Right together runs a weight-adapted pump-up -> 2.6x burst drop-and-wind cycle!
        f._coopPhase = ((f._coopPhase || 0) + dt) % (coopLiftDur + coopDropDur);
      } else {
        f._coopPhase = 0;
      }
      const pumpLift = dualHold ? (f._coopPhase < coopLiftDur) : rawPump;
      f.pumpLift = pumpLift;
      const rLen = inp.rodLen || baseRodLen;
      const topPitch = inp.topPitch != null ? inp.topPitch : (W < 1.2 ? 1.14 : W <= 8 ? 1.11 : 1.08);
      const liftRate = 1 / Math.max(0.12, tauLift);
      f._simPitch = damp(f._simPitch == null ? 0.20 : f._simPitch, pumpLift ? topPitch : (inp.reel ? 0.14 : 0.20), pumpLift ? liftRate : 8.6, dt);
      const pitch = Number.isFinite(inp.pitch) && !dualHold ? inp.pitch : f._simPitch;
      const prevPitch = f._prevPitch == null ? pitch : f._prevPitch;
      f._prevPitch = pitch;
      const dPitch = pitch - prevPitch;
      const dSin = Math.sin(pitch) - Math.sin(prevPitch);
      if (pitch > topPitch * 0.56) f.pumpFromHigh = true;
      else if (pitch < 0.24 && (f.pumpSlackM || 0) < 0.01) f.pumpFromHigh = false;
      f.pumpTopped = !dualHold && pumpLift && pitch >= topPitch - 0.07;

      // Advance rhythmic tail-kick phase (`2.2–3.4 Hz` on steady_drive, `1.45–2.1 Hz` on deep_sink)
      const activeKickHz = f.behaviour === 'steady_drive'
        ? (f.kickHz || 2.8)
        : f.behaviour === 'deep_sink' || f.behaviour === 'dig'
          ? (f.kickHz || 1.75)
          : f.behaviour === 'run'
            ? clamp(lerp(4.8, 3.3, clamp((fishLenM - 0.22) / 1.15, 0, 1)), 3.2, 5.0)
            : 1.35;
      f.kickPhase = ((f.kickPhase || 0) + dt * Math.PI * 2 * activeKickHz) % (Math.PI * 200);
      const kickSin = Math.sin(f.kickPhase);
      f.kickPulse = f.behaviour === 'steady_drive'
        ? kickSin
        : f.behaviour === 'deep_sink' || f.behaviour === 'dig'
          ? kickSin * 0.72
          : f.behaviour === 'run'
            ? kickSin * 0.85
            : kickSin * 0.22 * f.stamina;

      // Smooth rotational-inertia heading evolution (zero abrupt direction flips!)
      if (f.behaviour === 'steady_drive') {
        f.targetHeading = f.driveHeading;
      }
      const headStepCap = maxYawRate * (f.behaviour === 'steady_drive' || f.behaviour === 'deep_sink' ? 0.48 : 0.68) * dt;
      const dHead = clamp(f.targetHeading - f.heading, -headStepCap, headStepCap);
      f.heading += dHead * Math.min(1, dt * 4.5 + 0.35);

      const isSteady = f.behaviour === 'steady_drive' || f.behaviour === 'deep_sink';
      const bmulBase = ({
        run: 1.0,
        steady_drive: 0.95 + 0.13 * kickSin,
        deep_sink: 0.91 + 0.08 * kickSin,
        dig: 0.82,
        hold: 0.44,
        rest: 0.28,
        jump: 0.55,
        rise: 0.70,
        headshake: 0.82
      }[f.behaviour]) || 0.75;
      const burstMul = 1 + (f.ambushBurst || 0) * 0.26;
      const noiseMod = isSteady ? (0.95 + 0.08 * noise1(f.t * 0.75)) : (0.85 + 0.3 * noise1(f.t * 1.7));
      // a spent fish has almost nothing left: its pull falls to a few per cent of its peak
      f.pull = peak * (0.05 + 0.95 * Math.pow(f.stamina, 0.8)) * bmulBase * burstMul * noiseMod;
      if (c.kind === 'lurker') f.pull = 999;

      // Bound lateral angular rate by minimum turn radius R_min and short-distance orbit guard
      const away = Math.cos(f.heading);
      const latGuildMul = guild === 'aerial_predator' ? 1.32 : guild === 'broadside_bruiser' ? 1.12 : guild === 'benthic_heavy' ? 0.80 : 1.0;
      const rawSpd = f.behaviour === 'run' ? 1.58
        : f.behaviour === 'steady_drive' ? (1.36 + 0.18 * (0.5 + 0.5 * kickSin))
        : f.behaviour === 'deep_sink' ? 0.52
        : f.behaviour === 'headshake' ? 0.38
        : f.behaviour === 'dig' ? 0.48
        : f.behaviour === 'rise' ? 0.58
        : f.behaviour === 'hold' ? 0.22
        : 0.14;
      const speed = rawSpd * (0.05 + 0.95 * smooth(0.02, 0.4, f.stamina)) * (0.6 + (c.run || 0.4) * 0.6) * burstMul;
      const latMax = guild === 'aerial_predator' ? 1.35 : 1.18;
      const shortDistGuard = clamp(f.dist / Math.max(2.2, minTurnRadius * 2.2), 0.18, 1.0);
      const maxLatRate = Math.min(maxYawRate * 0.42, (speed + 0.35) / Math.max(1.6, f.dist + minTurnRadius));
      const dLat = clamp(Math.sin(f.heading) * speed * latGuildMul * 0.11 * shortDistGuard, -maxLatRate, maxLatRate) * dt;
      f.lateral = clamp(f.lateral + dLat, -latMax, latMax);
      if (Math.abs(f.lateral) > latMax * 0.90 && f.lateral * f.targetHeading > 0 && f.behaviour !== 'steady_drive') {
        f.targetHeading *= 0.35;
      }
      if (f.stamina < 0.35) f.lateral *= 1 - dt * 0.6;
      // side pressure: rod pushed against the way the fish is swimming turns it and tires it
      const side = inp.side || 0;
      f.sidePress = clamp(-side * Math.sign(f.lateral || 1e-3), -1, 1);
      if (f.sidePress > 0.2 && f.behaviour !== 'steady_drive') {
        f.targetHeading = damp(f.targetHeading, -Math.sign(f.lateral) * 0.72, 1.1, dt);
        if (guild === 'broadside_bruiser' && f.sidePress > 0.48 && Math.abs(f.lateral) > 0.22 && f._kiteFlipCd <= 0) {
          f.kiteSide = -Math.sign(f.lateral);
          f._kiteFlipCd = 5.0;
        }
      }

      // Weight-adapted lever haul on Pump Up + zero-penalty `pumpSlackM` accumulation for 2.6x burst wind on Drop!
      if (usePump) {
        if (dSin > 0 && pumpLift) {
          const slipK = W < 1.2
            ? 0.96
            : W <= 8.0
              ? (f.tension > dragKg * 1.04 ? 0.22 : clamp(1.08 - (f.tension / Math.max(0.4, dragKg)) * 0.28, 0.54, 0.94))
              : (f.tension > dragKg * 1.04 ? 0.16 : clamp(1.02 - (f.tension / Math.max(0.5, dragKg)) * 0.30, 0.44, 0.88));
          const pullM = rLen * dSin * 0.92 * slipK;
          const actualPull = Math.min(pullM, Math.max(0, f.dist - 0.6));
          f.dist -= actualPull;
          f.gained += actualPull;
          f.pumpSlackM = clamp((f.pumpSlackM || 0) + actualPull * 1.15, 0, rLen * 1.35);
          f.pumpSlack = f.pumpSlackM;
          f.pumpReserve = f.pumpSlackM;
          if (f.behaviour === 'dig' || f.behaviour === 'deep_sink') f.btime -= dt * 0.58;
        } else if (dSin < 0 && f.pumpFromHigh && (f.pumpSlackM || 0) < rLen * 0.35) {
          const dropSlack = rLen * (-dSin) * 0.55;
          f.pumpSlackM = clamp((f.pumpSlackM || 0) + dropSlack, 0, rLen * 1.35);
          f.pumpSlack = f.pumpSlackM;
        }
      } else {
        f.pumpSlackM = 0; f.pumpSlack = 0; f.pumpReserve = 0;
      }
      const pitchVel = dPitch / Math.max(dt, 1e-3);
      f.windWindow = usePump && !pumpLift && ((f.pumpSlackM || 0) > 0.008 || (pitchVel < -0.05 && f.pumpFromHigh));

      /* ---------- Structure Rush & Leader Abrasion (4x readable window + directional escape) ---------- */
      f.coverCooldown = Math.max(0, (f.coverCooldown || 0) - dt);
      const cov = inp.cover !== undefined ? inp.cover : (inp.spot && inp.fishPos ? nearestCover(inp.spot, inp.fishPos) : null);
      const liftingHead = mode === 'tai' ? !!inp.lift : (usePump ? (pumpLift || rawPump) : !!inp.reel);
      const rushMinT = guild === 'cover_ambusher' ? 0.35 : 2.2;
      const rushMinW = guild === 'cover_ambusher' ? 0.8 : 1.4;
      const rushChance = guild === 'cover_ambusher' ? 0.42 : 0.16;
      if (!f.coverTarget && f.coverCooldown <= 0 && (f.coverRushes || 0) < 2 && f.t > rushMinT && !f.canLand && f.stamina > 0.35 && c.kind === 'fish' && COVER_SPECIES.has(c.id) && W >= rushMinW) {
        if (cov && cov.edge < 8.5 && cov.edge > 0.35 && Math.random() < dt * rushChance) {
          f.coverTarget = { x: cov.x, z: cov.z, r: cov.r || 2.2, type: cov.type, abrasion: cov.abrasion ?? 0.7, turnNeed: rand(0.85, 1.15), turnT: 0, dur: 0, maxDur: rand(4.2, 6.0) };
          f.coverRushes = (f.coverRushes || 0) + 1;
          f.behaviour = 'run'; f.btime = Math.max(f.btime, 1.8);
          fightSfx.run(c.power || 1); bus.emit('fish-run');
        }
      }
      // Compute escape direction (-1 = pull left, +1 = pull right) away from active cover
      const activeCov = f.coverTarget || (cov && cov.inside ? cov : null);
      if (activeCov && inp.anglerPos && Number.isFinite(inp.rodYaw)) {
        const dx = activeCov.x - inp.anglerPos.x, dz = activeCov.z - inp.anglerPos.z;
        const cYaw = Math.atan2(-dx, -dz);
        const yDiff = Math.atan2(Math.sin(cYaw - inp.rodYaw), Math.cos(cYaw - inp.rodYaw));
        f.coverSide = yDiff >= 0 ? 1 : -1;
        f.coverWorld = { x: activeCov.x, z: activeCov.z, r: activeCov.r || 2.2 };
      } else {
        f.coverSide = f.lateral >= 0 ? -1 : 1;
        f.coverWorld = activeCov ? { x: activeCov.x, z: activeCov.z, r: activeCov.r || 2.2 } : null;
      }
      const sidePullingClear = !!(f.coverSide && (inp.side || 0) * f.coverSide > 0.16);
      const pullingClear = liftingHead || sidePullingClear;

      if (f.coverTarget) {
        const ct = f.coverTarget;
        ct.dur += dt;
        if (pullingClear) {
          ct.turnT += dt * (1.15 + (liftingHead && sidePullingClear ? 0.55 : 0));
          f.lateral = damp(f.lateral, (f.coverSide || 1) * 0.55, 2.2, dt);
          if (ct.turnT >= ct.turnNeed) {
            f.coverTarget = null;
            f.inCover = false;
            f.escapeProg = 0;
            f.coverCooldown = rand(8.5, 13.0);
            f.targetHeading = (f.coverSide || 1) * 0.90;
            if (sfx.chime) sfx.chime(); else sfx.click();
            bus.emit('toast', 'coverTurned');
          }
        } else {
          ct.turnT = Math.max(0, ct.turnT - dt * 0.25);
          const rushSpd = (0.85 + (c.run || 0.5) * 0.35) * clamp(f.stamina + 0.2, 0.3, 1);
          if (inp.anglerPos && Number.isFinite(inp.rodYaw)) {
            const dx = ct.x - inp.anglerPos.x, dz = ct.z - inp.anglerPos.z;
            const cDist = Math.max(1.2, Math.hypot(dx, dz) - (mode === 'tai' ? 0 : 1.5));
            const cYaw = Math.atan2(-dx, -dz);
            const yDiff = Math.atan2(Math.sin(cYaw - inp.rodYaw), Math.cos(cYaw - inp.rodYaw));
            const wantLat = clamp(yDiff / 0.5, -1.2, 1.2);
            f.lateral = damp(f.lateral, wantLat, 1.3, dt);
            f.dist += clamp(cDist - f.dist, -rushSpd * dt * 0.5, rushSpd * dt);
          } else {
            f.dist += rushSpd * 0.55 * dt;
          }
          if (ct.dur >= ct.maxDur && !(cov && cov.inside)) {
            f.coverTarget = null;
            f.coverCooldown = rand(7, 11);
          }
        }
      }
      f.inCover = !!(cov && cov.inside && (f.coverCooldown || 0) <= 0);
      if (f.inCover) {
        if (pullingClear) {
          f.abrasion = Math.max(0, (f.abrasion || 0) - dt * 0.06);
          f.escapeProg = clamp((f.escapeProg || 0) + dt * (0.82 + (liftingHead && sidePullingClear ? 0.45 : 0)), 0, 1);
          f.lateral = damp(f.lateral, (f.coverSide || 1) * 0.72, 2.8, dt);
          f.dist = Math.max(0.8, f.dist - 1.25 * dt);
          if (f.escapeProg >= 1) {
            f.inCover = false;
            f.coverTarget = null;
            f.escapeProg = 0;
            f.coverCooldown = 10.5;
            if (sfx.chime) sfx.chime(); else sfx.click();
            bus.emit('toast', 'coverTurned');
          }
        } else {
          f.escapeProg = Math.max(0, (f.escapeProg || 0) - dt * 0.25);
          f.abrasion = clamp((f.abrasion || 0) + dt * (0.055 + (cov.abrasion ?? 0.65) * 0.072) * (0.45 + 0.55 * f.tension / f.lineKg), 0, 1);
        }
        if (f.abrasion >= 1) { f.result = 'abrasion'; return; }
      } else {
        f.escapeProg = 0;
        if (!f.coverTarget && (f.abrasion || 0) > 0) f.abrasion = Math.max(0, f.abrasion - dt * 0.02);
      }

      // the angler's pull: reel or lift, cushioned by the rod
      const gear = inp.gear || 1;
      let effort;
      if (mode === 'tai') effort = inp.lift ? 1 : 0.2;
      else if (usePump) {
        if (pumpLift) effort = 0.72 + 0.28 * clamp((pitch - 0.15) / Math.max(0.25, topPitch - 0.15), 0, 1);
        else if (f.windWindow && inp.reel) effort = 0.28;
        else if (inp.reel) effort = 0.55 + 0.38 * gear;
        else effort = 0.30;
      } else effort = inp.reel ? 0.6 + 0.4 * gear : 0.35;

      // Only trigger high-load grinding if cranking straight into a red-zone (>82%) surge without pumping!
      const redSurge = (f.tension / Math.max(0.3, lineKg) > 0.82) && f.stamina > 0.25 && ['run', 'steady_drive', 'deep_sink', 'dig'].includes(f.behaviour);
      f.grinding = !!(usePump && !dualHold && inp.reel && !f.windWindow && redSurge);

      const fishAlong = f.pull * clamp(0.35 + 0.65 * away, 0.22, 1);
      let target;
      if (mode === 'tai') {
        target = fishAlong * (inp.lift ? 0.8 + 0.12 * gear : 0.34) + (inp.lift ? (0.12 + peak * 0.1) * gear : 0.02);
        if (f.dist > maxDist) target += (f.dist - maxDist) * (0.6 + f.pull * 1.1);
      } else {
        target = fishAlong * (0.55 + effort * 0.65) + effort * 0.25;
      }
      if (f.behaviour === 'headshake') {
        f.shakeT = (f.shakeT || 0) + dt;
        const hz = f.shakeHz || 5.8;
        f.shakePulse = Math.pow(Math.max(0, Math.sin(f.shakeT * Math.PI * 2 * hz)), 1.6);
        target += peak * (0.15 + 0.30 * f.shakePulse) * clamp(0.35 + f.stamina, 0.35, 1);
      } else {
        f.shakePulse = 0;
      }
      if (f.behaviour === 'jump' && f.jumpT >= 0) {
        f.jumpT += dt;
        if (inp.reel || inp.lift || pumpLift) target += peak * 0.9;
      }
      // a soft rod takes the edge off every lunge; a stiff one passes it straight to the line
      const rodMul = 0.82 + 0.18 * Math.min(1.6, rodK);
      const basePullT = target * rodMul;
      target = f.grinding ? basePullT * 1.12 : basePullT;
      f.rawT = target;
      f.tension = damp(f.tension, target, (mode === 'tai' ? 5 : 7) * (0.75 + 0.25 * Math.min(1.6, rodK)), dt);

      const tensionFrac = f.tension / Math.max(0.3, lineKg);
      if (f.hooksetTier === 'shallow') {
        const redFrac = clamp((tensionFrac - 0.80) / 0.20, 0, 1.35);
        const hardPull = (mode === 'tai' ? !!inp.lift : !!inp.reel || pumpLift) && tensionFrac > 0.80;
        const grindTear = f.grinding ? 0.16 : 0;
        const shakeTear = f.behaviour === 'headshake' ? 0.08 + redFrac * 0.09 : 0;
        const tearGain = hardPull ? 0.04 + redFrac * 0.15 + grindTear + shakeTear : shakeTear * 0.45;
        const tearLoss = (!hardPull && !f.grinding && tensionFrac < 0.72) ? 0.05 : 0.015;
        f.lipTear = clamp((f.lipTear || 0) + dt * tearGain - dt * tearLoss, 0, 1.12);
        f.lipTearRisk = clamp(redFrac * 0.72 + f.lipTear * 0.95 + (f.behaviour === 'headshake' ? 0.16 : 0), 0, 1.6);
      } else {
        f.lipTear = Math.max(0, (f.lipTear || 0) - dt * 0.08);
        f.lipTearRisk = 0;
      }

      // line out and in: weight-adapted straight LMB retrieve + 2.6x burst slack-wind on rod drop!
      f.paying = false;
      const activeWind = inp.reel && (!dualHold || !pumpLift);
      if (dragKg != null) {
        const pullOnDrag = f.grinding ? Math.min(f.tension, basePullT) : f.tension;
        if (pullOnDrag > dragKg) {
          const over = clamp((pullOnDrag - dragKg) / Math.max(0.3, dragKg), 0, 1.5);
          const out = over * 2.6 * dt + speed * 0.6 * dt;
          f.dist += out; f.paid += out; f.paying = true;
          f.pumpSlackM = 0; f.pumpSlack = 0; f.pumpReserve = 0;
          const dragCap = dragKg * 1.02 + (pullOnDrag - dragKg) * 0.15;
          f.tension = Math.min(f.tension, f.grinding ? dragCap * 1.12 : dragCap);
        } else if (activeWind) {
          const sinkResist = f.behaviour === 'deep_sink' ? 0.74 : 1.0;
          const rodFac = 0.85 + 0.15 * Math.min(1.6, rodK);
          let baseSpd, eff;
          if (W < 1.2) {
            // < 1.2 kg light fish: ~1.85 m/s brisk, effortless straight LMB retrieve!
            baseSpd = lerp(1.92, 1.78, clamp(W / 1.2, 0, 1));
            eff = Math.max(0.88, 1 - pullOnDrag / Math.max(0.5, dragKg * 1.35));
          } else if (W <= 8.0) {
            // 1.2–8 kg medium fish: meaty elastic pull with responsive pump-and-wind boost
            baseSpd = mode === 'sea' ? 1.70 : lerp(1.18, 0.96, clamp((W - 1.2) / 6.8, 0, 1));
            eff = Math.max(1 - pullOnDrag / (dragKg * 1.10), f.stamina < 0.28 ? 0.55 : 0.26) * sinkResist;
          } else {
            // > 8 kg giant: heavy hydraulic resistance on raw cranking; RMB pump + LMB wind is essential!
            baseSpd = mode === 'sea' ? 1.65 : 0.92;
            const giantHyd = lerp(1.0, 0.34, clamp((W - 8.0) / 18.0, 0, 1) * smooth(0.18, 0.50, f.stamina));
            eff = Math.max(1 - pullOnDrag / (dragKg * 1.06), f.stamina < 0.25 ? 0.48 : 0.12) * sinkResist * giantHyd;
          }

          if ((f.pumpSlackM || 0) > 0.002 || f.windWindow) {
            // Dropping RMB while holding LMB winds `pumpSlackM` onto the spool at 2.6x retrieve speed with ZERO penalty!
            const effBurst = Math.max(eff, 0.88);
            const burstSpd = baseSpd * gear * effBurst * 2.6 * rodFac;
            const woundSlack = Math.min(f.pumpSlackM || 0, burstSpd * dt);
            f.pumpSlackM = Math.max(0, (f.pumpSlackM || 0) - woundSlack);
            f.pumpSlack = f.pumpSlackM;
            const remDt = Math.max(0, dt - (burstSpd > 1e-4 ? woundSlack / burstSpd : 0));
            const gain = woundSlack * 0.68 + (f.windWindow ? burstSpd * remDt : baseSpd * gear * eff * remDt * rodFac);
            f.dist = Math.max(0.6, f.dist - gain);
            f.gained += gain;
          } else {
            const gainMul = f.grinding ? 0.42 : (!usePump && inp.pump ? 2.0 : 1.0);
            const gain = baseSpd * gear * eff * dt * gainMul * rodFac;
            f.dist = Math.max(0.6, f.dist - gain);
            f.gained += gain;
          }
        }
        if (!inp.reel && !pumpLift) {
          if ((f.pumpSlackM || 0) > 0) {
            const slip = Math.min(f.pumpSlackM, dt * (0.45 + speed * 0.65));
            f.pumpSlackM = Math.max(0, f.pumpSlackM - slip);
            f.pumpSlack = f.pumpSlackM;
            if (f.stamina > 0.22 && W >= 1.2) f.dist += slip * 0.55;
          }
          const runOutMul = W < 1.2 ? 0.12 : (f.behaviour === 'run' ? 1.0 : f.behaviour === 'steady_drive' ? 0.88 : f.behaviour === 'deep_sink' ? 0.36 : 0.20);
          f.dist += speed * 0.35 * dt * runOutMul;
        }
        f.reelTurnMul = f.paying || !activeWind ? 0 : (f.windWindow || (f.pumpSlackM || 0) > 0.002) ? 2.6 : f.grinding ? 0.22 : 1.0;
        if (holdDist != null && f.dist > holdDist) {
          f.dist = holdDist;
          if (f.behaviour === 'run' || f.behaviour === 'steady_drive') {
            f.targetHeading = -f.targetHeading;
            f.driveHeading = f.targetHeading;
          }
        }
      } else {
        // pole: small fish (< 1.2 kg) lift in briskly; medium/heavy fish require tiring & high-rod control
        const steer = 1 - Math.max(0, f.sidePress) * 0.45;
        const basePoleOut = f.behaviour === 'run' ? 0.55 : f.behaviour === 'steady_drive' ? 0.50 : f.behaviour === 'deep_sink' ? 0.20 : 0.08;
        const poleOutMul = W < 1.2 ? Math.min(0.20, basePoleOut) : basePoleOut;
        const poleGainSpd = W < 1.2 ? lerp(1.85, 1.42, clamp(W / 1.2, 0, 1)) : (0.36 + (1 - f.stamina) * 0.94);
        const poleLifting = !!(inp.lift || inp.pumpLift);
        f.dist += (speed * steer * poleOutMul - (poleLifting ? poleGainSpd * gear : 0.04)) * dt;
        f.dist = clamp(f.dist, 1.0, maxDist + 1.2);
        f.reelTurnMul = 0;
      }

      // stamina drains with steady pressure, faster with side pressure
      const pressure = clamp(f.tension / (peak + 0.05), 0, 1.4);
      const beat = (inp.reel || inp.lift || pumpLift) ? 0.028 * clamp((landDist * 2.5 - f.dist) / (landDist * 2), 0, 1) : 0;
      const effortK = 0.03 * (f.pull / (peak + 0.05)) * (
        f.behaviour === 'run' ? 1.4
          : f.behaviour === 'steady_drive' ? 1.25
          : f.behaviour === 'deep_sink' ? 1.08
          : f.behaviour === 'rest' || f.behaviour === 'hold' ? 0.35
          : 1
      );
      const drain = (0.012 + pressure * 0.05 + beat + effortK + (f.paying ? 0.05 : 0) + (pumpLift ? 0.014 : 0)) * (1 + Math.max(0, f.sidePress) * 0.8);
      const toughness = Math.min(5.5, 0.4 + Math.sqrt(W) * power);
      f.stamina = clamp(f.stamina - drain * dt / toughness, 0, 1);

      // outcomes
      if (f.tension > lineKg) f.overT = (f.overT || 0) + dt; else f.overT = Math.max(0, (f.overT || 0) - dt * 2);
      if (f.overT > 0.12 / Math.max(0.7, rodK) || f.tension > lineKg * 1.22) {
        f.result = c.kind === 'lurker' ? 'lurker' : 'snap'; return;
      }
      if (mode !== 'sea' && rodOverload(f, inp.rodAngle, dt)) { f.result = 'rodbreak'; return; }
      if (dragKg != null && f.dist > maxDist) { f.result = 'spooled'; return; }
      if (f.tension < Math.max(0.04, peak * 0.05) && f.stamina > 0.25) f.slack += dt; else f.slack = Math.max(0, f.slack - dt * 2);
      if (f.slack > 2.6 * slackGuard) { f.result = 'unhook'; return; }
      if (hook && W > hook.max * 1.25 && f.tension > peak * 0.8 && f.stamina > 0.3) {
        const hold = hookFit(hook, W).hold;
        f.hookStress = (f.hookStress || 0) + dt * (1 - hold) / hookHoldGuard;
        if (f.hookStress > 2.5 * (hooksetTier === 'solid' ? 1.22 : 1) && Math.random() < dt * (1 - hold) * 0.35 / hookHoldGuard) { f.result = 'straighten'; return; }
      }
      if (f.hooksetTier === 'shallow') {
        if (f.lipTear >= 1) { f.result = 'lipsplit'; return; }
        if (f.behaviour === 'headshake' && f.lipTearRisk > 0.74 && Math.random() < dt * (0.24 + (f.lipTearRisk - 0.74) * 0.92)) { f.result = 'lipsplit'; return; }
      }
      if (f.behaviour === 'jump' && f.jumpT > 0.2 && f.jumpT < 0.5 && f.tension > peak * (hooksetTier === 'solid' ? 1.48 : hooksetTier === 'shallow' ? 1.0 : 1.1) && Math.random() < dt * 1.4 / hookHoldGuard) {
        f.result = f.hooksetTier === 'shallow' && (f.lipTear || 0) > 0.36 ? 'lipsplit' : 'unhook';
        return;
      }
      const landLim = (f.canLand ? landDist + 0.22 : landDist) + (mode === 'sea' ? 1.2 : 0);
      f.canLand = f.stamina < 0.28 && f.dist < landLim;
      const near = clamp((7.5 - f.dist) / 5.5, 0, 1), spent = clamp((0.55 - f.stamina) / 0.45, 0, 1);
      f.close = damp(f.close || 0, near * (0.45 + 0.55 * spent), 2.5, dt);

      // Exhausted Surface Wallow (`翻白`): ONLY when genuinely tired (stamina < 0.24) AND close
      const wallowDistLim = mode === 'sea' ? 5.5 : 3.8;
      const wallowRaw = (f.stamina < 0.24 && (f.close || 0) > 0.55 && f.dist < wallowDistLim)
        ? smooth(0.24, 0.04, f.stamina) * smooth(0.55, 0.84, f.close || 0) * smooth(wallowDistLim, wallowDistLim * 0.72, f.dist)
        : 0;
      f.wallowK = damp(f.wallowK || 0, f.canLand ? Math.max(wallowRaw, 0.92) : wallowRaw, 2.6, dt);

      let baseWantDepth;
      if (f.behaviour === 'rise' || f.behaviour === 'jump') {
        baseWantDepth = 0.0;
      } else if (f.behaviour === 'deep_sink') {
        // 闷头深沉压底: drives depthFrac smoothly down toward 0.88–0.98 leaning deadweight into current
        const kStam = clamp(0.25 + f.stamina * 0.75, 0, 1);
        baseWantDepth = liftingHead ? lerp(0.80, 0.92, kStam) : lerp(0.88, 0.98, kStam);
      } else if (guild === 'benthic_heavy') {
        if (f.stamina > 0.32) {
          const kStam = clamp((f.stamina - 0.32) / 0.68, 0, 1);
          baseWantDepth = liftingHead
            ? lerp(0.62, 0.78, kStam)
            : (f.behaviour === 'dig' ? lerp(0.92, 0.98, kStam) : lerp(0.86, 0.94, kStam));
        } else {
          const kTire = clamp(f.stamina / 0.32, 0, 1);
          baseWantDepth = liftingHead ? lerp(0.30, 0.62, kTire) : lerp(0.46, 0.86, kTire);
        }
      } else if (guild === 'aerial_predator') {
        baseWantDepth = f.behaviour === 'dig'
          ? (liftingHead ? 0.42 : 0.58)
          : (liftingHead ? 0.24 : 0.40);
      } else if (guild === 'cover_ambusher') {
        const deepRock = c && c.id === 'mandarin';
        baseWantDepth = deepRock
          ? (liftingHead ? (f.stamina < 0.32 ? 0.42 : 0.60) : 0.86)
          : (liftingHead ? 0.22 : 0.42);
      } else {
        // broadside_bruiser
        baseWantDepth = f.behaviour === 'dig'
          ? (liftingHead ? 0.58 : 0.86)
          : (liftingHead ? 0.38 : 0.58);
      }
      const wantDepthFrac = (f.behaviour === 'rise' || f.behaviour === 'jump')
        ? 0.0
        : lerp(baseWantDepth, lerp(0.05, 0.02, f.wallowK), f.wallowK);
      const depthRate = f.behaviour === 'rise' ? 2.6 : f.behaviour === 'deep_sink' ? 1.65 : f.wallowK > 0.15 ? 2.0 : 1.2;
      f.depthFrac = damp(f.depthFrac, wantDepthFrac, depthRate, dt);
    },
    danger() { return clamp((f.tension / lineKg - 0.7) / 0.3, 0, 1); }
  };
  sanitizeFightDist(f, 6);
  return f;
}

export function ensureSnagRing(game) {
  if (!game || !game.scene) return null;
  if (!game._snagRing) {
    const rg = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.08, 48),
      new THREE.MeshBasicMaterial({ color: 0xff9840, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false })
    );
    outer.rotation.x = -Math.PI / 2;
    outer.userData.noAO = true;
    outer.frustumCulled = false;
    const inner = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.62, 40),
      new THREE.MeshBasicMaterial({ color: 0xffe498, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
    );
    inner.rotation.x = -Math.PI / 2;
    inner.userData.noAO = true;
    inner.frustumCulled = false;
    rg.add(outer, inner);
    rg.renderOrder = 7.2;
    rg.visible = false;
    rg.userData.keepAlive = true;
    rg.userData.noAO = true;
    game.scene.add(rg);
    game._snagRing = { group: rg, outer, inner };
  }
  return game._snagRing;
}
/* ---------- fight sound and motion ----------
   Called every fight frame: the line hisses through the water when the fish moves,
   sings and trembles under tension, the rod tip quivers, a run swooshes, a tired fish
   thrashes, and spray lifts off where the line cuts in. */
export function fightFeel(R, game, f, inp, dt, entry, reelRate, dragRate) {
  sanitizeFightDist(f, 5);
  const prevD = R._pd == null ? f.dist : R._pd, prevL = R._pl == null ? f.lateral : R._pl;
  const radialSpd = Math.abs(f.dist - prevD) / Math.max(dt, 1e-3);
  const latArcSpd = Math.abs(f.lateral - prevL) / Math.max(dt, 1e-3) * Math.max(1.2, f.dist * 0.28);
  const speed = radialSpd * 0.58 + latArcSpd * 0.92;
  R._pd = f.dist; R._pl = f.lateral;

  // Track 3D water-entry point velocity (vx, vy, vz) when available
  let entVx = 0, entVy = 0, entVz = 0, hasEntry = false;
  if (entry && isFiniteVec3(entry) && game.water && game.modeId !== 'ice') {
    hasEntry = true;
    if (R._entFish === R.fish && R._entX != null && dt > 1e-4) {
      const rvx = (entry.x - R._entX) / dt;
      const rvy = (entry.y - (R._entY != null ? R._entY : entry.y)) / dt;
      const rvz = (entry.z - R._entZ) / dt;
      if (Math.hypot(rvx, rvz) < 24 && Math.abs(rvy) < 18) {
        const kE = 1 - Math.exp(-18 * dt);
        R._entVx = (R._entVx || 0) + (rvx - (R._entVx || 0)) * kE;
        R._entVy = (R._entVy || 0) + (rvy - (R._entVy || 0)) * kE;
        R._entVz = (R._entVz || 0) + (rvz - (R._entVz || 0)) * kE;
      } else {
        R._entVx = 0; R._entVy = 0; R._entVz = 0;
      }
    } else {
      R._entFish = R.fish;
      R._entVx = 0; R._entVy = 0; R._entVz = 0;
    }
    R._entX = entry.x; R._entY = entry.y; R._entZ = entry.z;
    entVx = R._entVx || 0; entVy = R._entVy || 0; entVz = R._entVz || 0;
  }

  const entrySpd3D = Math.hypot(entVx, entVz, entVy * 0.65);
  const vCut = clamp(Math.max(entrySpd3D, speed * 0.86), 0, 8.5);
  R._vCut = vCut;
  const cutTarget = vCut < 0.05 ? 0 : vCut < 0.25 ? lerp(0.015, 0.075, vCut / 0.25) : clamp(0.08 + (vCut - 0.25) * 0.42, 0.08, 1.28);
  R._cut = damp(R._cut || 0, cutTarget, 7, dt);
  const sing = clamp(f.tension / f.lineKg, 0, 1.1);
  const grindCreak = f.grinding ? Math.min(1.1, sing + 0.32) : sing;
  setContinuous({ reel: reelRate * (f.windWindow ? 1.35 : f.grinding ? 0.35 : 1), drag: dragRate, creak: grindCreak, sing, cut: R._cut, heart: Math.max(f.danger(), f.inCover ? 0.55 : 0), gear: game.reelGear });
  R.line.vib = sing > 0.45 ? (sing - 0.45) * 0.01 : 0;
  R.rod.tremble = sing;

  // Drive 2nd-mode localized rod-tip nodding from real tail-kick phase, headshakes & surge onsets!
  if (R.rod) {
    const wtScale = clamp(0.45 + (f.c && f.c.weightKg ? Math.sqrt(f.c.weightKg) * 0.28 : 0.35), 0.48, 1.65);
    const kickSin = f.kickPulse != null ? f.kickPulse : Math.sin(f.kickPhase || 0);
    // Sharp caudal power-stroke impulse each time tail beats past peak left/right thrust
    const absKick = Math.abs(Math.sin(f.kickPhase || 0));
    if (absKick > 0.78 && !R._kickArmed && f.stamina > 0.12) {
      R._kickArmed = true;
      const strokeMag = (f.behaviour === 'steady_drive' ? 0.42 : f.behaviour === 'run' ? 0.48 : f.behaviour === 'deep_sink' ? 0.32 : 0.16) * wtScale * clamp(0.35 + f.stamina * 0.75, 0.35, 1.05);
      if (R.rod.exciteTip) R.rod.exciteTip(strokeMag, (f.kickHz || 2.8) * 2);
    } else if (absKick < 0.42) {
      R._kickArmed = false;
    }
    let pulseDrive = kickSin * (f.behaviour === 'steady_drive' ? 0.85 : f.behaviour === 'run' ? 0.78 : f.behaviour === 'deep_sink' ? 0.62 : 0.25) * wtScale;
    if (f.behaviour === 'headshake' && (f.shakePulse || 0) > 0.02) {
      const p = f.shakePulse;
      R.rod.tremble = Math.max(R.rod.tremble || 0, 0.58 + 0.52 * p);
      R.rod.bendVel = (R.rod.bendVel || 0) + p * 4.2 * dt * 30 * clamp(0.45 + f.c.weightKg * 0.1, 0.5, 1.5);
      R.line.vib = Math.max(R.line.vib || 0, 0.012 * p);
      pulseDrive += (p - 0.35) * 1.35 * wtScale;
      if (p > 0.68 && !R._shakeArmed && R.rod.exciteTip) {
        R._shakeArmed = true;
        R.rod.exciteTip(0.68 * wtScale, f.shakeHz || 5.6);
      } else if (p < 0.30) {
        R._shakeArmed = false;
      }
    } else {
      R._shakeArmed = false;
    }
    R.rod.fightPulse = clamp(pulseDrive, -1.75, 1.75);
  }

  // 3D Floating Snag Danger Ring right on the water surface so the player visually sees the hazard & escape progress!
  if (game && game.scene) {
    const sr = ensureSnagRing(game);
    if (f && f.coverWorld && (f.coverTarget || f.inCover) && !f.canLand) {
      const wy = game.water ? game.water.heightAt(f.coverWorld.x, f.coverWorld.z, game.time) : 0;
      const rad = clamp(f.coverWorld.r || 1.8, 1.0, 2.8);
      const pulse = 1 + Math.sin(game.time * 5.2) * 0.06;
      const pulling = (f.escapeProg || 0) > 0.05 || (f.coverTarget && f.coverTarget.turnT > 0.15);
      sr.outer.material.color.setHex(pulling ? 0x6ce8a6 : (f.inCover ? 0xff5e42 : 0xffb248));
      sr.inner.material.color.setHex(pulling ? 0xbaffdc : 0xffe29a);
      sr.group.position.set(f.coverWorld.x, wy + 0.045, f.coverWorld.z);
      sr.group.scale.setScalar(rad * pulse);
      sr.group.visible = true;
    } else if (sr.group.visible) {
      sr.group.visible = false;
    }
  }
  // Leader scraping against underwater rocks / timber / pilings
  if (f.inCover) {
    const grate = 0.55 + 0.45 * Math.abs(Math.sin(f.t * 28) * Math.cos(f.t * 13));
    R.rod.tremble = Math.max(R.rod.tremble || 0, 0.68 + 0.30 * grate);
    R.line.vib = Math.max(R.line.vib || 0, 0.015);
    if (Math.random() < dt * 4.5) sfx.tick();
  }
  if (f.behaviour !== R._pb) {
    if ((f.behaviour === 'run' || f.behaviour === 'steady_drive') && f.stamina > 0.25) {
      fightSfx.run((f.c.power || 1) * (f.behaviour === 'steady_drive' ? 0.88 : 1));
      bus.emit('fish-run');
    }
    if (R.rod && R.rod.exciteTip && (f.behaviour === 'run' || f.behaviour === 'steady_drive' || f.behaviour === 'deep_sink') && f.stamina > 0.2) {
      const lungeImp = (f.behaviour === 'deep_sink' ? 0.65 : 0.85) * clamp(0.5 + (f.c && f.c.weightKg ? Math.sqrt(f.c.weightKg) * 0.25 : 0.3), 0.5, 1.6);
      R.rod.exciteTip(lungeImp, f.kickHz || 3.0);
    }
    R._pb = f.behaviour;
  }
  // Continuous Kelvin V-wake when a hooked fish surges or wallows near the surface film,
  // plus breach-arc water curtain at the exact moment a jumping fish bursts out of the water
  if (R.fishPos && game.water && game.modeId !== 'ice') {
    const p = R.fishPos;
    const wy = game.water.heightAt(p.x, p.z, game.time);
    const subD = wy - p.y;
    const sizeM = f.c && f.c.lengthCm ? f.c.lengthCm / 100 : 0.35;
    R._fishWakeCd = Math.max(0, (R._fishWakeCd || 0) - dt);
    R._surfacePopCd = Math.max(0, (R._surfacePopCd || 0) - dt);
    if (R._fwRef === R.fish && dt > 1e-4) {
      const rvx = (p.x - R._fwX) / dt;
      const rvz = (p.z - R._fwZ) / dt;
      if (Math.hypot(rvx, rvz) < 25) {
        const k = 1 - Math.exp(-18 * dt);
        R._fwVx = (R._fwVx || 0) + (rvx - (R._fwVx || 0)) * k;
        R._fwVz = (R._fwVz || 0) + (rvz - (R._fwVz || 0)) * k;
      } else {
        R._fwVx = 0; R._fwVz = 0;
      }
    } else {
      R._fwRef = R.fish;
      R._fwVx = 0; R._fwVz = 0;
    }
    R._fwX = p.x; R._fwZ = p.z;

    let fvx = R._fwVx, fvz = R._fwVz;
    if (R.headDir && f.stamina > 0.08) {
      const thrust = (f.behaviour === 'run' ? 0.60 : f.behaviour === 'steady_drive' ? 0.56 : f.behaviour === 'deep_sink' ? 0.32 : f.behaviour === 'headshake' ? 0.38 : 0.20) * clamp(f.stamina + 0.18, 0.18, 1);
      fvx += R.headDir.x * thrust;
      fvz += R.headDir.z * thrust;
    }

    if (f.behaviour === 'jump' && f.jumpT >= 0 && f.jumpT < 0.25 && R._breachId !== f.jumpCount) {
      R._breachId = f.jumpCount;
      const hx = R.headDir ? R.headDir.x : 0, hz = R.headDir ? R.headDir.z : -1;
      const jSpd = 1.9 + Math.min(1.6, sizeM * 1.4);
      const apexH = 0.6 + Math.min(1.5, ((f.c && f.c.weightKg) || 1.5) * 0.08);
      if (game.fx && game.fx.breachArc) game.fx.breachArc(p.x, wy, p.z, hx * jSpd, hz * jSpd, sizeM, apexH);
    }

    const airborne = f.behaviour === 'jump' && f.jumpT >= 0.04 && f.jumpT < 1.05 && subD < -0.04;
    if (airborne && game.fx && game.fx.normal) {
      const hz = f.airShakeHz || 10.6;
      const whip = Math.cos(game.time * Math.PI * 2 * hz);
      const hx = R.headDir ? R.headDir.x : 0, hzDir = R.headDir ? R.headDir.z : -1;
      const sx = -hzDir, sz = hx;
      if (Math.random() < clamp(dt * 42, 0, 0.92)) {
        for (let i = 0; i < 2; i++) {
          const sideK = (whip >= 0 ? 1 : -1) * (0.65 + Math.random() * 0.95);
          game.fx.normal.spawn(p.x + hx * sizeM * 0.32 + rand(-0.03, 0.03), p.y + rand(-0.02, 0.03), p.z + hzDir * sizeM * 0.32 + rand(-0.03, 0.03), {
            life: 0.35 + Math.random() * 0.25,
            vx: sx * sideK + hx * 0.35,
            vy: 0.25 + Math.random() * 0.65,
            vz: sz * sideK + hzDir * 0.35,
            grav: 9.8, drag: 0.55,
            size: 0.005 + Math.random() * 0.004,
            alpha: 0.80,
            color: [0.90, 0.95, 0.98],
            water: 'above'
          });
        }
      }
    }

    let turnRate = 0;
    if (R.headDir && dt > 1e-4) {
      if (R._hdRef === R.fish && R._prevHx != null) {
        const dot = clamp(R.headDir.x * R._prevHx + R.headDir.z * R._prevHz, -1, 1);
        turnRate = Math.acos(dot) / Math.max(dt, 0.008);
      }
      R._hdRef = R.fish;
      R._prevHx = R.headDir.x;
      R._prevHz = R.headDir.z;
    }

    if (!airborne && subD >= -0.05 && subD < Math.min(0.32, Math.max(0.18, sizeM * 0.52)) && Math.hypot(fvx, fvz) > 0.20) {
      if (game.fx && game.fx.fishWake) game.fx.fishWake(p.x, wy, p.z, fvx, fvz, sizeM, Math.max(0, subD));
      if (game.water && game.water.emitWake && R._fishWakeCd <= 0) {
        game.water.emitWake(p.x, p.z, fvx, fvz, clamp(0.20 + sizeM * 0.46, 0.20, 0.96));
        R._fishWakeCd = 0.045 + Math.min(0.045, subD * 0.12);
      }
    }

    // Subsurface Boil / Upwelling Swirl (`暗涌翻花`)
    R._boilCd = Math.max(0, (R._boilCd || 0) - dt);
    const maxBoilDepth = Math.min(0.95, 0.35 + sizeM * 0.7);
    if (!airborne && subD > 0.12 && subD < maxBoilDepth && R._boilCd <= 0) {
      const fSpeed = Math.hypot(fvx, fvz);
      const surging = ((f.behaviour === 'run' || f.behaviour === 'steady_drive') && fSpeed > 0.55)
        || (f.behaviour === 'headshake' && (f.shakePulse || 0) > 0.35)
        || turnRate > 1.35;
      if (surging && f.stamina > 0.10) {
        R._boilCd = rand(0.28, 0.50);
        const depthAtten = 1 - smooth(0.14, maxBoilDepth, subD) * 0.55;
        const hx = R.headDir ? R.headDir.x : (fvx || 0), hz = R.headDir ? R.headDir.z : (fvz || -1);
        if (game.fx && game.fx.subsurfaceBoil) {
          game.fx.subsurfaceBoil(p.x, p.z, hx, hz, sizeM, clamp((0.45 + fSpeed * 0.25) * depthAtten, 0.25, 1.0));
        } else {
          game.water.addRipple(p.x, p.z, 0.22 + sizeM * 0.25);
        }
      }
    }

    // Benthic Heavy & Deep-Sink Bottom-Silt Micro-Bubbles (`鱼星气泡链`)
    R._siltBubCd = Math.max(0, (R._siltBubCd || 0) - dt);
    const guild = f.guild || fightGuildFor(f.c);
    if (!airborne && (guild === 'benthic_heavy' || f.behaviour === 'deep_sink') && f.depthFrac > 0.78 && (f.mode === 'tai' || (f.mode === 'lure' && (!f.rodMode || f.rodMode === 'lure'))) && R._siltBubCd <= 0) {
      const localDep = game.spot && game.spot.depthAt ? game.spot.depthAt(p.x, p.z) : subD / Math.max(0.5, f.depthFrac);
      if (localDep > 0.25 && localDep < 4.2 && subD > 0.22) {
        R._siltBubCd = rand(0.16, 0.30);
        const hx = R.headDir ? R.headDir.x : 0, hz = R.headDir ? R.headDir.z : -1;
        const bx = p.x - hx * (0.14 + sizeM * 0.36);
        const bz = p.z - hz * (0.14 + sizeM * 0.36);
        if (game.fx && game.fx.bubbles) {
          game.fx.bubbles(bx, Math.min(wy - 0.14, p.y + 0.03), bz, 2 + ((sizeM * 1.6) | 0));
        }
      }
    }

    if (!airborne && subD < 0.12 && (f.wallowK || 0) > 0.35 && f.stamina > 0.02 && Math.random() < dt * 0.85) {
      fightSfx.thrash(Math.min(1, f.c.weightKg / 4));
      game.fx.splash(p.x, p.z, 0.28 + Math.min(1, f.c.weightKg / 4) * 0.35);
      if (game.water && game.water.emitPop && R._surfacePopCd <= 0) {
        game.water.emitPop(p.x, p.z, 0.10 + sizeM * 0.28);
        R._surfacePopCd = 0.10;
      }
    }
  }

  // Dynamic 0.18x -> 2.65x Taut Line Water-Entry Slice & Speed/Tension Audio Modulation
  if (hasEntry && vCut > 0.04 && sing > 0.04) {
    const horizEntrySpd = Math.hypot(entVx, entVz);
    let svx = entVx, svz = entVz;
    if (horizEntrySpd < vCut * 0.75) {
      const dirX = R.headDir ? R.headDir.x : 0;
      const dirZ = R.headDir ? R.headDir.z : -1;
      const dl = Math.hypot(dirX, dirZ) || 1;
      svx = (dirX / dl) * vCut;
      svz = (dirZ / dl) * vCut;
    }
    if (game.fx && game.fx.lineSlice) {
      const ripScale = game.fx.lineSlice(entry.x, entry.z, svx, svz, sing, entVy);
      R.lastCutRipple = ripScale;
    } else if (vCut > 0.15) {
      const fallbackRip = clamp(0.18 + vCut * 0.72 * (0.5 + 0.5 * sing), 0.18, 2.50);
      R.lastCutRipple = fallbackRip;
      if (vCut > 0.4 && Math.random() < dt * 16 * R._cut) game.fx.lineSpray(entry.x, entry.z, fallbackRip * 0.55);
      if (Math.random() < dt * 9) game.water.addRipple(entry.x, entry.z, fallbackRip);
    }
    if (sfx.lineSlice && vCut > 0.16) {
      const sliceLv = clamp((vCut / 2.2) * (0.38 + 0.62 * sing), 0, 1.25);
      sfx.lineSlice(sliceLv, vCut, sing);
    }
  }
}

/* first point of the line under the water, from the rod end */
/* Wrap solidTopSampler so spots with vertical canal lips / stone rims (spot.solidTopAt)
   drape the fishing line smoothly over the coping edge instead of slicing through walls. */
function spotSolidTopSampler(game) {
  const base = solidTopSampler(game);
  const spot = game && game.spot;
  return (x, z) => {
    let top = base ? base(x, z) : -Infinity;
    if (spot && typeof spot.solidTopAt === 'function') {
      const sy = spot.solidTopAt(x, z);
      if (Number.isFinite(sy) && sy > top) top = sy;
    }
    return top;
  };
}

const castChkTmp = new THREE.Vector3();
function isValidCastWater(spot, water, t, x, z, margin) {
  if (spot && typeof spot.clampInWater === 'function') {
    castChkTmp.set(x, 0, z);
    spot.clampInWater(castChkTmp, margin);
    if (Math.hypot(castChkTmp.x - x, castChkTmp.z - z) > 0.025) return false;
  }
  const wy = water && water.heightAt ? water.heightAt(x, z, t) : 0;
  if (spot && spot.heightFn && spot.heightFn(x, z) > wy - 0.18) return false;
  if (spot && spot.depthAt && spot.depthAt(x, z) < 0.18) return false;
  return true;
}

/* Smoothly constrain a cast landing point / aim point inside valid water along the cast ray:
   on narrow channels like `ditch`, a full-power cast lands cleanly `margin` (0.35 m) in front
   of the far concrete wall right on the angler's aim line, never flying through the wall. */
export function constrainCastPoint(spot, water, t, origin, target, margin = 0.35) {
  if (!spot || !target) return target;
  const ox = origin ? origin.x : target.x, oz = origin ? origin.z : target.z;
  const dx = target.x - ox, dz = target.z - oz;
  const wantD = Math.hypot(dx, dz);

  const outsideZone = typeof spot.fishZone === 'function' && !spot.fishZone(target.x, target.z);
  const invalidEnd = !isValidCastWater(spot, water, t, target.x, target.z, margin)
    || (outsideZone && spot.depthAt && spot.depthAt(target.x, target.z) < 0.42);

  if (invalidEnd && wantD > 0.25) {
    const ux = dx / wantD, uz = dz / wantD;
    const SAMPLES = 28;
    const minS = Math.min(0.8, wantD * 0.25);
    let lastValidD = -1, nextInvalidD = wantD;
    for (let i = 1; i <= SAMPLES; i++) {
      const d = lerp(minS, wantD, i / SAMPLES);
      const sx = ox + ux * d, sz = oz + uz * d;
      if (isValidCastWater(spot, water, t, sx, sz, margin)) {
        lastValidD = d;
      } else if (lastValidD > 0) {
        nextInvalidD = d;
        break;
      }
    }
    if (lastValidD > 0) {
      let lo = lastValidD, hi = Math.max(lastValidD, nextInvalidD);
      for (let k = 0; k < 7; k++) {
        const mid = (lo + hi) * 0.5;
        if (isValidCastWater(spot, water, t, ox + ux * mid, oz + uz * mid, margin)) lo = mid;
        else hi = mid;
      }
      target.x = ox + ux * lo;
      target.z = oz + uz * lo;
    } else {
      // If cast was too short to clear the near walkway/platform, probe slightly forward along aim ray first
      for (let extra = 0.35; extra <= 3.2; extra += 0.35) {
        const d = wantD + extra;
        const sx = ox + ux * d, sz = oz + uz * d;
        if (isValidCastWater(spot, water, t, sx, sz, margin)) {
          target.x = sx;
          target.z = sz;
          break;
        }
      }
    }
  }

  target.y = water && water.heightAt ? water.heightAt(target.x, target.z, t) : 0;
  if (typeof spot.clampInWater === 'function') spot.clampInWater(target, margin);
  if (water && water.heightAt) target.y = water.heightAt(target.x, target.z, t);
  return target;
}

/* Keep a hooked fish in the water: a run toward the bank or canal wall is clamped by
   spot.clampInWater(p, fishHalf + 0.16) and turned tangentially along the wall; the body
   stays under the film (unless jumping) and clear of the bed. */
const wetTmp = new THREE.Vector3();
const WET_RING = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [0.707, 0.707], [-0.707, 0.707], [0.707, -0.707], [-0.707, -0.707]
];
export function keepWet(spot, water, t, p, R, { air = false } = {}) {
  if (R.state === 'landing') return p;
  const fishHalf = R.catch && R.catch.lengthCm ? R.catch.lengthCm / 200 : 0.22;
  const size = fishHalf * 2;
  const wallMargin = fishHalf + 0.16;
  const rawX = p.x, rawZ = p.z;

  // 1) Immediate hard water-boundary clamp so fish never penetrates canal walls or stone pond rims
  if (spot && typeof spot.clampInWater === 'function') {
    spot.clampInWater(p, wallMargin);
  }

  // never under the angler's feet or the platform: a fish holds at least a rod's tip-length + half-body out
  if (R.game && R.game.camera) {
    const c = R.game.camera.position, dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
    const minD = Math.max(R.game.spot && R.game.spot.boat ? 2.2 : 1.85, 1.45 + fishHalf);
    if (d < minD && d > 1e-4) {
      p.x = c.x + dx / d * minD;
      p.z = c.z + dz / d * minD;
      if (spot && typeof spot.clampInWater === 'function') spot.clampInWater(p, wallMargin);
    }
  }
  const hf = spot.heightFn;
  if (hf) {
    const dryAt = (x, z) => {
      const wy0 = water.heightAt(x, z, t);
      if (hf(x, z) > wy0 - 0.10 - size * 0.24) return true;
      for (let i = 0; i < WET_RING.length; i++) {
        const ox = WET_RING[i][0] * fishHalf, oz = WET_RING[i][1] * fishHalf;
        if (hf(x + ox, z + oz) > wy0 - 0.06 - size * 0.09) return true;
      }
      return false;
    };
    // Push shallow nearshore fish away from dry mud/stone banks along the water-depth gradient (-∇hf)
    if (dryAt(p.x, p.z)) {
      const eps1 = Math.max(0.38, fishHalf * 1.1);
      const eps2 = Math.max(1.15, fishHalf * 2.2);
      for (let step = 0; step < 6 && dryAt(p.x, p.z); step++) {
        const gx = -(hf(p.x + eps1, p.z) - hf(p.x - eps1, p.z)) * 0.65 - (hf(p.x + eps2, p.z) - hf(p.x - eps2, p.z)) * 0.35;
        const gz = -(hf(p.x, p.z + eps1) - hf(p.x, p.z - eps1)) * 0.65 - (hf(p.x, p.z + eps2) - hf(p.x, p.z - eps2)) * 0.35;
        const gl = Math.hypot(gx, gz);
        if (gl < 1e-4) break;
        const push = 0.24 + fishHalf * 0.38;
        p.x += (gx / gl) * push;
        p.z += (gz / gl) * push;
      }
    }
    if (spot && typeof spot.clampInWater === 'function') spot.clampInWater(p, wallMargin);
    if (dryAt(p.x, p.z) && R.lastWet) {
      let k = 1;
      for (; k <= 12; k++) { wetTmp.lerpVectors(p, R.lastWet, k / 12); if (!dryAt(wetTmp.x, wetTmp.z)) break; }
      p.x = wetTmp.x; p.z = wetTmp.z;
      if (spot && typeof spot.clampInWater === 'function') spot.clampInWater(p, wallMargin);
    }

    // 2) Tangential wall-turn steering when fish collides with a canal wall / pond rim / shore
    const corrX = p.x - rawX, corrZ = p.z - rawZ;
    const corrD = Math.hypot(corrX, corrZ);
    if (corrD > 0.015) {
      const nx = corrX / corrD, nz = corrZ / corrD;
      const t1x = -nz, t1z = nx;
      const t2x = nz, t2z = -nx;
      const refDir = R.headDir || yawDir((R.yaw || 0) + (R.fight ? R.fight.lateral * 0.55 : 0), 0, wetTmp);
      const d1 = refDir.x * t1x + refDir.z * t1z;
      const d2 = refDir.x * t2x + refDir.z * t2z;
      let tx = d1 >= d2 ? t1x : t2x;
      let tz = d1 >= d2 ? t1z : t2z;
      // Slight inward bias away from the wall so the fish glides cleanly parallel to the wall
      tx += nx * 0.18; tz += nz * 0.18;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      (R._wallNormal || (R._wallNormal = new THREE.Vector3())).set(nx, 0, nz);
      (R._wallTang || (R._wallTang = new THREE.Vector3())).set(tx, 0, tz);
      R._wallHitT = t;

      if (R.fight) {
        const f = R.fight;
        const anchor = (f.mode === 'tai' && R.rod) ? R.rod.tipPos : (R.game && R.game.camera ? R.game.camera.position : null);
        const dtStep = clamp((R.game && R.game.dt) || 1 / 60, 0.004, 0.05);
        if (anchor) {
          const ax = p.x + tx * 1.35 - anchor.x, az = p.z + tz * 1.35 - anchor.z;
          const aheadYaw = Math.atan2(-ax, -az);
          const yDiff = Math.atan2(Math.sin(aheadYaw - (R.yaw || 0)), Math.cos(aheadYaw - (R.yaw || 0)));
          const latScale = f.mode === 'tai' ? 0.6 : 0.5;
          const wantLat = clamp(yDiff / latScale, -1.2, 1.2);
          f.lateral = damp(f.lateral, wantLat, 5.5, dtStep);
          const actualHoriz = Math.hypot(p.x - anchor.x, p.z - anchor.z);
          const geomDist = f.mode === 'tai' ? actualHoriz + 0.35 : Math.max(0.8, actualHoriz - 1.35);
          if (f.dist > geomDist + 0.45) f.dist = damp(f.dist, geomDist + 0.2, 7.5, dtStep);
          const tSgn = Math.sign(wantLat - f.lateral) || (wantLat >= 0 ? 1 : -1);
          f.heading = damp(f.heading, tSgn * 1.15, 5.0, dtStep);
        } else {
          f.heading = damp(f.heading, -Math.sign(f.heading || 1) * 1.05, 5.0, dtStep);
        }
      }
    }

    const wy = water.heightAt(p.x, p.z, t);
    // Exhausted Surface Wallow (`翻白`): only lift to top film when genuinely tired & close in
    const f = R.fight;
    const endK = f ? clamp(Math.max(f.wallowK || 0, f.canLand ? 0.9 : 0), 0, 1) : 0;
    const realDep = spot.depthAt ? spot.depthAt(p.x, p.z) : Math.max(0, wy - hf(p.x, p.z));
    const bedY = realDep > 0.05 ? wy - realDep : hf(p.x, p.z);
    const bedFloor = bedY + 0.04 + size * 0.15;
    if (!air) p.y = Math.min(p.y, wy - lerp(0.06 + size * 0.09, size * 0.032, endK));
    if (endK > 0) p.y = Math.max(p.y, lerp(p.y, wy - size * 0.04, endK));
    p.y = Math.max(p.y, bedFloor);
    if (!air && p.y > wy - 0.03) p.y = wy - 0.03;
    if (!dryAt(p.x, p.z)) (R.lastWet || (R.lastWet = new THREE.Vector3())).set(p.x, 0, p.z);
  } else {
    (R.lastWet || (R.lastWet = new THREE.Vector3())).set(p.x, 0, p.z);
  }
  return p;
}

/* A hooked fish's pose: on a run it heads away from the line with its head down a little;
   otherwise it turns toward the pull and weaves side to side as it is drawn in, more as it
   tires. Places the model at fp and returns the hook point (in the corner of the jaw),
   which is where the line must end. toRod: from the fish toward where the line comes from. */
/* Optimize a live/pooled fish group so SoftGTAOPass skips all deformed fish submeshes
   (userData.noAO = true) and WebGLShadowMap skips non-silhouette internal anatomy
   (cornea, iris, ball, gill, lam, cavity, teeth, raker, tongue, pit, barbel) without
   ever touching receiveShadow shader #defines. */
export function optimizeLiveFishGroup(group) {
  if (!group) return group;
  if (group.userData && group.userData._fishOptimized) return group;
  const hasSwim = !!(group.userData && group.userData.swim);
  const lookName = group.userData && group.userData.look;
  group.userData = group.userData || {};
  group.userData.noAO = true;
  group.userData._fishOptimized = true;
  group.userData._shadowSub = false;
  let meshIdx = 0;
  group.traverse((o) => {
    o.frustumCulled = false;
    o.userData = o.userData || {};
    o.userData.noAO = true;
    if (!o.isMesh) return;
    if (!hasSwim) {
      const keepCast = !!o.castShadow;
      o.userData.silhouetteCaster = keepCast;
      return;
    }
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    const shadeMode = mat && mat.userData ? mat.userData.shadeMode : '';
    const isBody = o.receiveShadow === true || shadeMode === 'body' || meshIdx === 0;
    const isFin = shadeMode === 'fin' && !!(mat && !mat.transparent && !(mat.alphaTest > 0) && (mat.color && mat.color.getHex() !== 0xc8302c));
    const isBill = lookName === 'marlin' && !!(mat && mat.isMeshStandardMaterial && !mat.map && mat.color && mat.color.getHex() === 0x1a2236);
    const silhouette = isBody || isFin || isBill;
    o.userData.silhouetteCaster = silhouette;
    o.castShadow = silhouette;
    meshIdx++;
  });
  return group;
}

function setFishShadowSubmerged(group, submerged) {
  if (!group || !group.userData) return;
  const want = !!submerged;
  if (group.userData._shadowSub === want) return;
  group.userData._shadowSub = want;
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !want && o.userData.silhouetteCaster === true;
    }
  });
}

const hpTmp = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
export function hookedPose(R, model, fp, toRod, f, dt, t, { jump = false } = {}) {
  if (f) sanitizeFightDist(f, 5);
  const g = model.group;
  // the landing net leads the fish: over the hoop it keeps its own heading; in the bag the
  // net sets the whole pose
  const np = R.state === 'landing' && R.game && R.game.netPose;
  if (np && np.quat) {
    setFishShadowSubmerged(g, false);
    g.position.copy(np.pos); g.quaternion.copy(np.quat); g.updateMatrixWorld(true);
    return hpTmp[2].copy(model.mouthLocal || hpTmp[2].set(0, 0, 0.47)).applyMatrix4(g.matrixWorld);
  }
  if (np) fp = np.pos;
  if (!isFiniteVec3(fp)) fp = isFiniteVec3(R.fishPos) ? R.fishPos : g.position;
  if (R.game && R.game.water && !jump && R.state !== 'landing') {
    const wy = R.game.water.heightAt(fp.x, fp.z, t);
    setFishShadowSubmerged(g, fp.y < wy - 0.25);
  } else {
    setFishShadowSubmerged(g, false);
  }
  g.position.copy(fp);
  const pull = hpTmp[0].copy(toRod); pull.y = 0;
  if (pull.lengthSq() < 1e-8) pull.set(0, 0, 1);
  pull.normalize();
  const guild = f ? (f.guild || fightGuildFor(f.c)) : 'broadside_bruiser';
  const stam = f ? clamp(f.stamina, 0, 1) : 0.4;
  const closeK = f ? clamp(f.close || 0, 0, 1) : 0;
  const wallowK = f ? (f.wallowK || 0) : 0;
  const beh = f ? f.behaviour : 'rest';
  const run = !!(f && (beh === 'run' || beh === 'steady_drive' || jump));
  const shake = !!(f && beh === 'headshake');
  const sink = !!(f && (beh === 'deep_sink' || beh === 'dig'));
  const kSide = (f && f.kiteSide) || 1;
  const fishLenM = clamp((f && f.fishLenM) || ((R.catch && R.catch.lengthCm) ? R.catch.lengthCm / 100 : 0.38), 0.16, 3.2);
  const minTurnR = Math.max(0.85, fishLenM * 2.1);
  const maxYawRate = clamp(2.6 / Math.max(0.35, fishLenM * 1.6), 0.75, 3.2);
  const target = hpTmp[1];

  // Coherent hydrodynamic heading relative to `awayDir = -pull` so state transitions never flip 180°!
  if (jump) {
    const airHz = (f && f.airShakeHz) || 10.6;
    const airWhip = Math.sin(t * Math.PI * 2 * airHz) * 0.22;
    target.copy(pull).negate().applyAxisAngle(UP, ((f && f.heading) || 0) * 0.48 + ((f && f.lateral) || 0) * 0.36 + airWhip);
  } else if (R._pelagicSpiralTangent && (R._pelagicSpiralW || 0) > 0.05) {
    const baseRun = hpTmp[2].copy(pull).negate().applyAxisAngle(UP, kSide * 1.22);
    target.copy(baseRun).lerp(R._pelagicSpiralTangent, clamp(R._pelagicSpiralW, 0, 1)).normalize();
  } else if (beh === 'steady_drive') {
    // Committed outward or 40°–65° quartering drive: rock-steady line, zero random flips
    const qAng = clamp(((f && f.driveHeading) || (f && f.heading) || 0) * 0.88 + ((f && f.lateral) || 0) * 0.28, -1.22, 1.22);
    target.copy(pull).negate().applyAxisAngle(UP, qAng);
  } else if (beh === 'deep_sink') {
    // 闷头深沉压底: leans stubbornly away/quartering downward against the line
    const sinkAng = clamp(((f && f.heading) || 0) * 0.52 + kSide * 0.32 + ((f && f.lateral) || 0) * 0.25, -1.15, 1.15);
    target.copy(pull).negate().applyAxisAngle(UP, sinkAng);
  } else if (guild === 'broadside_bruiser' && wallowK < 0.65) {
    // Broadside kiting ~80°–115° off `pull` (= ~65°–100° off `awayDir`) on a consistent side
    const awayAngle = lerp(1.62, 1.18, stam) - (run ? 0.32 * stam : 0);
    const nodYaw = shake
      ? Math.sin(t * ((f && f.shakeHz) || 5.2) * Math.PI * 2) * 0.14
      : Math.sin(t * 2.4) * 0.05 * stam;
    target.copy(pull).negate().applyAxisAngle(UP, -kSide * awayAngle + nodYaw);
  } else if (guild === 'benthic_heavy') {
    if (run || sink) {
      target.copy(pull).negate().applyAxisAngle(UP, ((f && f.heading) || 0) * 0.50 + ((f && f.lateral) || 0) * 0.34);
    } else if (shake) {
      target.copy(pull).negate().applyAxisAngle(UP, kSide * 0.45 + Math.sin(t * (((f && f.shakeHz) || 3.6) * Math.PI * 2)) * 0.16);
    } else {
      // Gradually led around from quartering away toward rod only as stamina genuinely drains
      const leadAround = lerp(0.62, 2.35, smooth(0.45, 0.05, stam) * (0.45 + 0.55 * closeK));
      target.copy(pull).negate().applyAxisAngle(UP, kSide * leadAround + Math.sin(t * 0.95) * 0.12);
    }
  } else {
    // aerial_predator & cover_ambusher: away/quartering while energetic, gradually led in when tired
    if (run || sink) {
      target.copy(pull).negate().applyAxisAngle(UP, ((f && f.heading) || 0) * 0.62 + ((f && f.lateral) || 0) * 0.36);
    } else if (shake) {
      const shHz = (f && f.shakeHz) || 6.2;
      target.copy(pull).negate().applyAxisAngle(UP, kSide * 0.68 + Math.sin(t * shHz * Math.PI * 2) * 0.18);
    } else {
      const leadAround = lerp(0.78, 2.45, smooth(0.42, 0.05, stam) * (0.4 + 0.6 * closeK));
      target.copy(pull).negate().applyAxisAngle(UP, kSide * leadAround + Math.sin(t * 1.15) * 0.16 * stam);
    }
  }

  // Align body heading tangentially along the wall whenever touching a canal/pond boundary
  if (!jump && R._wallHitT != null && (t - R._wallHitT) < 0.25 && R._wallNormal && R._wallTang) {
    const intoWall = target.x * R._wallNormal.x + target.z * R._wallNormal.z;
    if (intoWall < 0.05) {
      target.lerp(R._wallTang, clamp(0.75 - intoWall * 0.25, 0.55, 0.95)).normalize();
    }
  }

  // Body-length-scaled rotational inertia & strict minimum turn radius / maxYawRate filter
  const wantYaw = Math.atan2(target.x, target.z);
  const dtStep = clamp(dt || 1 / 60, 0.001, 0.08);
  if (R._yawFishRef !== model || !Number.isFinite(R._bodyYaw)) {
    R._yawFishRef = model;
    R._bodyYaw = wantYaw;
    R._bodyYawVel = 0;
    R.lastYawRate = 0;
  } else {
    const dYaw = Math.atan2(Math.sin(wantYaw - R._bodyYaw), Math.cos(wantYaw - R._bodyYaw));
    const vHoriz = Math.hypot(R._fwVx || 0, R._fwVz || 0);
    const radiusRateCap = clamp((Math.max(0.55, vHoriz + 0.45) / minTurnR) * 1.35, 0.68, maxYawRate);
    const stateRateCap = (beh === 'steady_drive' || beh === 'deep_sink')
      ? Math.min(radiusRateCap, maxYawRate * 0.58)
      : radiusRateCap;
    const tauRot = clamp(0.11 + fishLenM * 0.16, 0.13, 0.44);
    const wantVel = clamp(dYaw / Math.max(0.18, tauRot * 1.45), -stateRateCap, stateRateCap);
    R._bodyYawVel = clamp(damp(R._bodyYawVel || 0, wantVel, 1 / tauRot, dtStep), -maxYawRate, maxYawRate);
    const stepYaw = clamp(R._bodyYawVel * dtStep, -maxYawRate * dtStep, maxYawRate * dtStep);
    R._bodyYaw += stepYaw;
    R.lastYawRate = Math.abs(stepYaw) / dtStep;
  }
  if (!R.headDir) R.headDir = new THREE.Vector3();
  R.headDir.set(Math.sin(R._bodyYaw), 0, Math.cos(R._bodyYaw));

  // Authentic guild & behaviour pitch:
  // - jump: +0.85 rad steep launch pitching smoothly over the ballistic apex into nose-first re-entry
  // - deep_sink: -0.28 to -0.48 rad steady downward nose pitch leaning deadweight into bottom
  // - steady_drive: -0.06 to -0.14 rad level-downward committed power stroke
  // - benthic_heavy: -0.34 to -0.52 rad nose firmly downward digging toward the bed
  // - exhausted surface wallow (`翻白`): +0.14 rad gasping at the surface film
  let wantPitchRad = 0;
  if (jump) {
    const uJ = clamp(((f && f.jumpT) || 0) / 1.1, 0, 1);
    wantPitchRad = lerp(0.85, -0.56, smooth(0.16, 0.96, uJ));
  } else if (wallowK > 0.25) {
    wantPitchRad = lerp(0.04, 0.15, wallowK);
  } else if (beh === 'deep_sink') {
    wantPitchRad = lerp(-0.28, -0.48, clamp(0.30 + stam * 0.70, 0, 1));
    if (R.game && R.game.spot && R.game.spot.depthAt && R.game.water) {
      const wyHere = R.game.water.heightAt(fp.x, fp.z, t);
      const bedHere = wyHere - R.game.spot.depthAt(fp.x, fp.z);
      if (fp.y - bedHere < fishLenM * 0.30) wantPitchRad = Math.max(wantPitchRad, -0.34);
    }
  } else if (beh === 'steady_drive') {
    wantPitchRad = lerp(-0.06, -0.13, stam) + Math.sin((f && f.kickPhase) || 0) * 0.024;
  } else if (guild === 'benthic_heavy') {
    wantPitchRad = (f && f.behaviour === 'dig') ? lerp(-0.36, -0.50, stam) : lerp(-0.24, -0.42, stam);
    if (R.game && R.game.spot && R.game.spot.depthAt && R.game.water) {
      const wyHere = R.game.water.heightAt(fp.x, fp.z, t);
      const bedHere = wyHere - R.game.spot.depthAt(fp.x, fp.z);
      if (fp.y - bedHere < fishLenM * 0.32) wantPitchRad = Math.max(wantPitchRad, -0.36);
    }
  } else if (guild === 'broadside_bruiser') {
    const nod = Math.sin(t * (((f && f.shakeHz) || 5.2) * Math.PI * 2)) * (shake ? 0.12 : 0.035);
    wantPitchRad = ((f && f.behaviour === 'dig') ? -0.26 : -0.10) + nod;
  } else if (f && f.behaviour === 'dig') {
    wantPitchRad = -0.34;
  } else if (f && f.behaviour === 'rise') {
    wantPitchRad = 0.36;
  } else {
    wantPitchRad = -0.05;
  }
  const dy = Math.tan(clamp(wantPitchRad, -0.85, 0.98));
  const pitchDamp = jump ? 14 : shake ? 8 : (beh === 'deep_sink' || beh === 'steady_drive') ? 3.2 : 4.2;
  R.headPitch = (R.headPitch || 0) + (dy - (R.headPitch || 0)) * (1 - Math.exp(-pitchDamp * dtStep));
  g.lookAt(fp.x + R.headDir.x, fp.y + R.headPitch, fp.z + R.headDir.z);

  // Body roll
  const rollSide = R.rollSide || (R.rollSide = Math.random() < 0.5 ? -1 : 1);
  let wantSignedRoll = 0;
  if (jump) {
    wantSignedRoll = Math.sin(t * (((f && f.airShakeHz) || 10.6) * Math.PI * 2)) * 0.28;
  } else if (wallowK > 0.05) {
    wantSignedRoll = rollSide * wallowK * lerp(1.15, 1.32, wallowK);
  } else if ((R._pelagicSpiralW || 0) > 0.05) {
    wantSignedRoll = R._pelagicSpiralBank || 0;
  } else if (beh === 'steady_drive' || beh === 'deep_sink') {
    const loadK = f ? clamp(f.tension / Math.max(0.4, f.lineKg), 0.1, 1) : 0.4;
    wantSignedRoll = -kSide * lerp(0.10, 0.24, loadK) * (beh === 'deep_sink' ? 0.65 : 1.0);
  } else if (guild === 'broadside_bruiser' && f) {
    const loadK = clamp(f.tension / Math.max(0.4, f.lineKg), 0.15, 1);
    wantSignedRoll = -kSide * lerp(0.32, 0.52, loadK) * clamp(stam * 1.35, 0.25, 1);
  } else if (guild === 'cover_ambusher' && f && (f.pumpLift || shake || (f.sidePress || 0) > 0.22)) {
    wantSignedRoll = Math.sin(t * 14.0) * 0.42;
  }
  const rollRate = jump ? 14 : wallowK > 0.2 ? 2.2 : 4.2;
  R.roll = (R.roll || 0) + (wantSignedRoll - (R.roll || 0)) * (1 - Math.exp(-rollRate * dtStep));
  if (Math.abs(R.roll) > 0.008) g.rotateZ(R.roll);
  g.updateMatrixWorld(true);
  return hpTmp[2].copy(model.mouthLocal || hpTmp[2].set(0, 0, 0.47)).applyMatrix4(g.matrixWorld);
}

export function lineEntry(line, water, t) {
  for (let i = 1; i < line.N; i++) { const p = line.p[i]; if (p.y < water.heightAt(p.x, p.z, t)) return p; }
  return null;
}

/* ---------- shared rig pieces ---------- */

function quietLine(line) { line.mesh.material.opacity = 0.8; }

export function baseRig(game) {
  activeGameForDepth = game;
  if (game && game._liveFishPoolMisses == null) game._liveFishPoolMisses = 0;
  if (game && game.scene) ensureSnagRing(game);
  return {
    game, scene: game.scene, state: 'ready', t: 0, catch: null, fight: null, fish: null, hooked: null,
    aimYaw: 0, sigText: '', pip: null
  };
}

function hookedLookId(c) {
  if (!c || c.kind === 'junk') return null;
  if (c.kind === 'shiba') return 'bluefin';
  if (c.kind === 'lurker') return 'giant';
  return SPECIES[c.id].look;
}

function hookedScale(c) {
  if (!c) return 1;
  if (c.kind === 'shiba') return 1.6;
  if (c.kind === 'lurker') return 3.2;
  return (c.lengthCm || 100) / 100;
}

function applyHookedScale(model, c) {
  if (model && model.group) model.group.scale.setScalar(hookedScale(c));
  return model;
}

export function borrowHookedFish(game, c) {
  if (c.kind === 'junk') {
    const pooledJunk = game && game.warmup && game.warmup.acquireJunk
      ? game.warmup.acquireJunk(c.junk)
      : null;
    if (pooledJunk) return pooledJunk;
    const jg = buildJunk(c.junk);
    jg.traverse((o) => { o.userData = o.userData || {}; o.userData.noAO = true; });
    return { group: jg, animate() {}, junk: true };
  }
  const lookId = hookedLookId(c);
  const pooled = lookId && game && game.warmup && game.warmup.acquireFish
    ? game.warmup.acquireFish(lookId)
    : null;
  if (!pooled && game) {
    game._liveFishPoolMisses = (game._liveFishPoolMisses || 0) + 1;
  }
  const model = pooled || buildFish(lookId);
  if (model && model.group) optimizeLiveFishGroup(model.group);
  resetFishWetness(model);
  return applyHookedScale(model, c);
}

export function releaseHookedFish(game, model) {
  if (!model || !model.group) return;
  resetFishWetness(model);
  model.group.visible = true;
  if (model.group.userData) model.group.userData.keepHidden = false;
  if (model.group.parent) model.group.parent.remove(model.group);
  if (game && game.warmup && game.warmup.releaseFish && game.warmup.releaseFish(model)) return;
  disposeTree(model.group);
}

/* The fish model that is on the line: built when hooked, removed on landing. */
export function hookedModel(game, c, { preferPool = true } = {}) {
  if (c.kind === 'junk') return borrowHookedFish(game, c);
  if (preferPool) return borrowHookedFish(game, c);
  const model = buildFish(hookedLookId(c));
  if (model && model.group) optimizeLiveFishGroup(model.group);
  resetFishWetness(model);
  return applyHookedScale(model, c);
}

/* 炮台: a stainless pole rest clamped to the platform edge, a telescopic stem and a rubber
   V head the pole lies in while the angler waits. It is placed where the resting pole crosses
   it and stays there when the pole is lifted out. */
function poleRest() {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x4a4e52, metalness: 0.8, roughness: 0.45 });
  const black = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6, metalness: 0.3 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.85 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 1, 14), steel); stem.castShadow = true;
  const stem2 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 14), black); stem2.castShadow = true;
  const lock = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 14), steel);
  // the V head: two rubber-sleeved prongs
  const head = new THREE.Group();
  for (const sd of [-1, 1]) {
    const prong = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.06, 4, 10), rubber);
    prong.position.set(sd * 0.026, 0.03, 0); prong.rotation.z = -sd * 0.6; prong.castShadow = true; head.add(prong);
  }
  const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 8, 16, Math.PI), black); yoke.rotation.z = Math.PI; yoke.position.y = 0.012; head.add(yoke);
  // the clamp on the platform edge
  const clamp1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.05), black);
  g.add(stem, stem2, lock, head, clamp1);
  let placed = false;
  // the game shows every rig part while playing; an unplaced rest must stay hidden regardless
  g.visible = false; g.userData.keepHidden = true;
  return {
    group: g,
    /* fork: where the pole rests; foot: where the clamp sits */
    place(fork, foot, yaw) {
      const h = Math.max(0.15, fork.y - foot.y);
      stem2.scale.y = h * 0.55; stem2.position.set(foot.x, foot.y + h * 0.275, foot.z);
      stem.scale.y = h * 0.5; stem.position.set(foot.x, foot.y + h * 0.75 - 0.01, foot.z);
      lock.position.set(foot.x, foot.y + h * 0.55, foot.z);
      clamp1.position.set(foot.x, foot.y + 0.02, foot.z); clamp1.rotation.y = yaw;
      head.position.set(fork.x, fork.y - 0.022, fork.z); head.rotation.set(0, yaw, 0);
      placed = true; g.visible = true; g.userData.keepHidden = false;
    },
    get placed() { return placed; },
    clear() { placed = false; g.visible = false; g.userData.keepHidden = true; }
  };
}

/* ---------- 台钓 ---------- */

export function createTai(game) {
  const R = baseRig(game);
  const { scene, spot, fx, water } = game;
  const TK = tackleFor(spot.id, 'tai');
  // the player's pole: length and action from the tackle box over the swim's standard pole
  const RS = rodFor('tai', TK.rod);
  const poleLen = RS.length;
  const rod = createRod({ ...RS, handle: 0.42 });
  R.tackle = TK;
  const line = createLine({ points: 36, opacity: 0.75 });
  line.heightAt = (x, z, t) => water.heightAt(x, z, t);
  // a 台钓 angler sinks the line between the tip and the float: slack goes under the film,
  // never lies on it; it rests on the bed and drapes over the platform, never through them
  line.floatOnFilm = false; line.sink = true;
  line.groundAt = spot.heightFn ? (x, z) => spot.heightFn(x, z) : null;
  line.solidTop = spotSolidTopSampler(game);
  if (spot.wallLipCollider) line.colliders = collidersFrom(spot.wallLipCollider);
  line.weight = 0.0001;
  const rodLine = createRodLine(rod, game);
  R.rodLine = rodLine;
  R.lineEnd = new THREE.Vector3();
  const endEase = endEaser(0.35);
  const leader = createLeader(0xe8efe8, 0.4);
  const float = createFloat(profile.settings.floatSkin || 'ry');
  /* 活饵: a bait fish from the bucket on the hook. Always render forged 3D hooks even with live bait! */
  const liveOn = !!liveBaitFor('tai');
  const baitKindNow = profile.bait === 'corn' ? 'corn' : profile.bait === 'worm' ? 'worm' : profile.bait === 'red' ? 'red' : 'dough';
  const bait = liveOn ? hookMesh(0.95) : hookBait(baitKindNow);
  const shot = splitShot();
  // 台钓 terminal tackle: float → shot → a small swivel → two hook links (子线) of different
  // lengths, a baited hook on each
  const bait2 = liveOn ? hookMesh(0.9) : hookBait(baitKindNow);
  const swivel = new THREE.Mesh(new THREE.TorusGeometry(0.0022, 0.0007, 6, 12), MAT.chrome());
  const link1 = createLeader(0xe8efe8, 0.35), link2 = createLeader(0xe8efe8, 0.35);
  // the float drawn a touch thicker than life so its tip reads from the seat
  float.group.scale.set(1.7, 1, 1.7);
  const rest = poleRest();
  scene.add(rod.group, line.mesh, leader.mesh, float.group, bait, shot, bait2, swivel, link1.mesh, link2.mesh, rest.group);
  R.parts = [rod.group, line.mesh, leader.mesh, float.group, bait, shot, bait2, swivel, link1.mesh, link2.mesh, rest.group];
  /* 指哪抛哪: shared landing reticle (built once; compiled by warmup via R.parts) + scratch */
  const AIM = castAim(game);
  R.parts.push(AIM.group);
  const taiTip = new THREE.Vector3(), taiDir = new THREE.Vector3(), taiTo = new THREE.Vector3(), taiHit = new THREE.Vector3();
  // starts in the classic swing-power × W/S model; the first real mouse movement hands aim to the cursor
  R.taiAimD = 0; R.taiAimYaw = 0; R.taiAimHD = 0; R.taiKeyAim = true; R.taiCursor = false;
  function mountTaiLiveBait() {
    const liveId = liveBaitFor('tai');
    if (!liveId || !SPECIES[liveId]) return null;
    const sp = SPECIES[liveId];
    const maxCm = (BAITFISH[liveId] && Number.isFinite(BAITFISH[liveId].maxCm)) ? BAITFISH[liveId].maxCm : 12;
    const cm = clamp(Math.min(maxCm * 0.78, 11.5), 7, 12);
    const baitCatch = {
      kind: 'fish',
      id: liveId,
      look: sp.look || liveId,
      q: 42,
      lengthCm: Math.round(cm * 10) / 10,
      weightKg: Math.round((sp.a * Math.pow(cm, sp.b)) / 10) / 100,
      rarity: sp.rarity || 0,
      power: sp.power || 0.1,
      run: sp.run || 0.3,
      jump: 0
    };
    const model = hookedModel(game, baitCatch, { preferPool: true });
    const g = model.group;
    const s = (g.scale && g.scale.x) || (cm / 100);
    const lookId = sp.look || liveId;
    const L = LOOKS[lookId] || { h: lookId === 'shrimp' ? 0.08 : 0.1 };
    g.frustumCulled = false;
    g.traverse((o) => { o.frustumCulled = false; });
    bait2.add(g);
    const lip = liveId === 'prawn' || lookId === 'shrimp';
    if (lip) {
      g.position.set(0, 0.0012, -0.34 * s);
      g.rotation.set(0.62, 0.18, 0.38);
    } else {
      g.position.set(0, -(L.h || 0.1) * s * 0.90, -0.11 * s);
      g.rotation.set(0.16, -Math.PI / 2, 0.22);
    }
    return {
      c: baitCatch, model, lip,
      baseX: g.rotation.x, baseY: g.rotation.y, baseZ: g.rotation.z,
      dartAt: 0, dartSide: 1
    };
  }
  R.liveBait = liveOn ? mountTaiLiveBait() : null;
  function releaseTaiLiveBait() {
    if (!R.liveBait) return;
    releaseHookedFish(game, R.liveBait.model);
    R.liveBait = null;
  }
  function showTaiLiveBait(on) {
    const lb = R.liveBait;
    if (!lb || !lb.model || !lb.model.group) return;
    const g = lb.model.group;
    g.visible = !!on;
    if (g.userData) g.userData.keepHidden = !on;
  }
  function updateTaiLiveBait() {
    const lb = R.liveBait;
    if (!lb || !lb.model || !lb.model.group) return;
    const fighting = R.state === 'fight' || R.state === 'landing' || R.state === 'reveal';
    if (fighting) { showTaiLiveBait(false); return; }
    showTaiLiveBait(true);
    const g = lb.model.group;
    const inWater = R.state === 'settling' || R.state === 'waiting';
    let nervous = inWater ? 0.16 : (R.state === 'casting' ? 0.08 : 0.04);
    if (inWater && R.signal) nervous = (R.signal.type === 'hei' || R.signal.type === 'dun') ? 0.78 : 0.52;
    else if (inWater && R.nextBiteIn != null && R.nextBiteIn < 2.6) nervous = Math.max(nervous, smooth(2.6, 0.15, R.nextBiteIn) * 0.55);
    if (inWater && R.approach && !R.approach.leaving && R.approach.model && R.approach.model.group) {
      g.getWorldPosition(V[17]);
      const d = V[17].distanceTo(R.approach.model.group.position);
      if (Number.isFinite(d)) nervous = Math.max(nervous, smooth(1.6, 0.18, d) * 0.7);
    }
    if (nervous > 0.48 && (!lb.dartAt || game.time - lb.dartAt > 0.7)) {
      lb.dartAt = game.time;
      lb.dartSide = Math.random() < 0.5 ? -1 : 1;
    }
    const t = R.t || game.time || 0;
    const flutter = Math.sin(t * (3.6 + nervous * 10)) * (0.07 + nervous * 0.24);
    g.rotation.x = lb.baseX + flutter * 0.35;
    g.rotation.y = lb.baseY + Math.sin(t * (2.2 + nervous * 5.5)) * (0.05 + nervous * 0.16);
    g.rotation.z = lb.baseZ + flutter;
    if (lb.model.animate) {
      lb.model.animate(game.time, {
        speed: 0.65 + nervous * 2.9 + (R.state === 'settling' ? 0.35 : 0),
        struggle: 0.08 + nervous * 0.62,
        bend: Math.sin(t * (3.8 + nervous * 4.2)) * 0.2 * (0.45 + nervous),
        alarm: nervous,
        dart: lb.dartAt || undefined,
        dartSide: lb.dartSide
      });
    }
    if (inWater && nervous > 0.26) {
      line.vib = Math.max(line.vib || 0, 0.0035 + nervous * 0.009);
      if (nervous > 0.42) rod.tremble = Math.max(rod.tremble || 0, 0.22 + nervous * 0.28);
    }
  }
  const hookPhys = createHookPhysics({ mode: 'tai', hangLen: 0.68, subLen: 0.22, massG: 4.5 });
  const taiHydro = spotHydrology(spot.id, 0, 0);
  const taiPressure = {};
  const taiFlowVec = new THREE.Vector3();
  const rawDepthAt = (x, z) => Math.max(0, spot.depthAt ? spot.depthAt(x, z) : (spot.heightFn ? water.heightAt(x, z, game.time) - spot.heightFn(x, z) : 1.5));
  const bedSurfaceAt = (x, z) => {
    const wy0 = water.heightAt(x, z, game.time);
    const d0 = rawDepthAt(x, z);
    if (d0 > 0.02) return wy0 - d0;
    const st = line.solidTop ? line.solidTop(x, z) : -Infinity;
    const gy = spot.heightFn ? spot.heightFn(x, z) : wy0 - 1.5;
    return Number.isFinite(st) && st > gy ? st : gy;
  };
  /* Evaluate spot-specific hydrological structure bonus at the float's position:
     - villa: within 1.2m of lotus pad edge ("打草洞") -> Koi & big Crucian ×1.68 + quality boost
     - reservoir: submerged drop-off ledge / shelf break -> Trophy ×1.52 + quality boost
     - ditch: over-depth anchored lead ("重铅跑铅稳底") -> Holds against drift & ×1.35 wary bites */
  function taiHydroSpotBonus(pos, overDepth = 0) {
    let rateMul = 1.0, qAdd = 0, grade = null;
    if (spot.id === 'villa') {
      const cov = nearestCover(spot, pos);
      const dLotus = Math.hypot(pos.x - 14, pos.z + 21) - 6.2;
      const edgeD = cov && cov.type === 'weeds' ? cov.edge : dLotus;
      if (edgeD >= -0.35 && edgeD <= 1.25) {
        rateMul = 1.68; qAdd = 14; grade = 'lotusEdge';
      }
    } else if (spot.id === 'reservoir') {
      const offShore = (spot.shoreZ || 0) - pos.z;
      const depHere = rawDepthAt(pos.x, pos.z);
      if ((offShore >= 18 && offShore <= 26) || (offShore >= 7.6 && depHere >= 2.15 && depHere <= 3.6)) {
        rateMul = 1.52; qAdd = 12; grade = 'ledge';
      }
    } else if (spot.id === 'ditch') {
      const tn = R.tune();
      if (overDepth > 0.03 || tn.diao >= tn.tiao + 1) {
        rateMul = 1.35; qAdd = 6;
      }
    }
    return { rateMul, qAdd, grade };
  }
  /* the rig hanging below the float: shot, swivel, then the two links to their hooks.
     Underwater settling uses createHookPhysics layered sinker drop -> 1.2s curved-link flutter
     and independent r = 0.018m hook sphere bed contact at bedY + 0.016m. */
  const rigT = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const rigBelow = (foot, hookA, lying, overDepth = 0, stepDt = 0) => {
    const inWater = ['settling', 'waiting', 'fight', 'landing'].includes(R.state);
    const fPt = rigT[2].copy(foot);
    if (R.state === 'fight' || R.state === 'landing') {
      const hookP = rigT[1].copy(hookA);
      const dir = rigT[0].subVectors(hookP, fPt);
      const span = dir.length();
      if (span > 1e-4) dir.multiplyScalar(1 / span);
      else dir.set(0, -1, 0);
      const tension = Math.max(0.08, (R.fight && R.fight.tension) || 0.3);
      const sagMag = clamp(0.016 / (0.35 + tension), 0.002, 0.014);
      const sway = lying ? 0 : Math.sin((R.t || 0) * 1.8) * 0.0025 * Math.min(1, 0.24 / tension);
      swivel.position.lerpVectors(fPt, hookP, 0.72);
      swivel.position.y -= sagMag;
      shot.position.lerpVectors(fPt, swivel.position, 0.56);
      shot.position.y -= sagMag * 0.45;
      shot.position.x += sway;
      swivel.position.x += sway * 0.55;
      leader.set(fPt, swivel.position);
      bait.position.copy(hookP);
      link1.set(swivel.position, bait.position);
      bait2.position.copy(swivel.position).addScaledVector(dir, 0.018).add(rigT[1].set(0.01, -0.10, 0.008));
      const floor2 = Math.max(
        spot.heightFn ? spot.heightFn(bait2.position.x, bait2.position.z) : -1e9,
        line.solidTop ? (line.solidTop(bait2.position.x, bait2.position.z, bait2.position.y + 0.3) ?? -1e9) : -1e9
      );
      if (floor2 > -1e8) bait2.position.y = Math.max(bait2.position.y, floor2 + 0.018);
      link2.set(swivel.position, bait2.position);
      return;
    }
    if (inWater && spot.clampInWater) {
      spot.clampInWater(fPt, 0.14);
      spot.clampInWater(hookA, 0.14);
    }
    fPt.y = Math.max(fPt.y, bedSurfaceAt(fPt.x, fPt.z) + 0.016);
    hookA.y = Math.max(hookA.y, bedSurfaceAt(hookA.x, hookA.z) + 0.016);

    if ((R.state === 'settling' || R.state === 'waiting') && stepDt > 0) {
      const hp = hookPhys.stepTaiUnderwater(stepDt, fPt, hookA, {
        bedAt: bedSurfaceAt,
        clampInWater: spot.clampInWater ? (p, m) => spot.clampInWater(p, m) : null,
        currentX: taiHydro.currentX,
        currentZ: taiHydro.currentZ,
        overDepth,
        dragMul: taiHydro.dragMul,
        baitKind: baitKindNow,
        settling: R.state === 'settling' || (R.settleT || 0) < 1.65
      });
      shot.position.copy(hp.shotPos);
      swivel.position.copy(hp.swivPos);
      leader.set(fPt, hp.swivPos);
      bait.position.copy(hp.hook1Pos);
      bait.quaternion.copy(hp.hook1Quat);
      bait2.position.copy(hp.hook2Pos);
      bait2.quaternion.copy(hp.hook2Quat);
      link1.set(hp.swivPos, bait.position);
      link2.set(hp.swivPos, bait2.position);
      return;
    }

    const layLeadK = clamp((overDepth - 0.02) / 0.22, 0, 1);
    const sw = rigT[0].copy(hookA).add(rigT[1].set(0, 0.17 * (1 - 0.85 * layLeadK), 0));
    sw.x = lerp(sw.x, fPt.x, 0.6 - 0.2 * layLeadK);
    sw.z = lerp(sw.z, fPt.z, 0.6 - 0.2 * layLeadK);
    if (inWater && spot.clampInWater) spot.clampInWater(sw, 0.14);
    const swBed = bedSurfaceAt(sw.x, sw.z) + 0.016;
    if (layLeadK > 0) sw.y = lerp(sw.y, swBed, layLeadK);
    sw.y = Math.max(sw.y, swBed);

    shot.position.lerpVectors(fPt, sw, 0.55 + 0.25 * layLeadK);
    if (inWater && spot.clampInWater) spot.clampInWater(shot.position, 0.14);
    const shotBed = bedSurfaceAt(shot.position.x, shot.position.z) + 0.016;
    if (layLeadK > 0) shot.position.y = lerp(shot.position.y, shotBed, layLeadK * 0.9);
    shot.position.y = Math.max(shot.position.y, shotBed);

    swivel.position.copy(sw);
    leader.set(fPt, sw);
    bait.position.copy(hookA);
    bait2.position.copy(hookA).add(rigT[1].set(0.06, lying || layLeadK > 0.2 ? 0 : -0.04, 0.05));
    if (inWater && spot.clampInWater) spot.clampInWater(bait2.position, 0.14);
    bait2.position.y = Math.max(bait2.position.y, bedSurfaceAt(bait2.position.x, bait2.position.z) + 0.016);
    link1.set(sw, bait.position); link2.set(sw, bait2.position);
  };
  R.rod = rod; R.line = line; R.float = float;

  const lineLen = poleLen - 0.2;
  const cam = game.camera;
  const depth = () => clamp(rawDepthAt(R.floatPos.x, R.floatPos.z), 0.22, 4.5);
  R.floatPos = new THREE.Vector3();
  R.floatVel = new THREE.Vector3();
  R.rigPos = new THREE.Vector3();      // the float+shot mass while in the air
  R.rigPrev = new THREE.Vector3();
  R.pitch = -0.05; R.yaw = 0; R.liftT = 0;
  // 调漂: 调 = segments showing with a bare hook hanging, 钓 = segments showing with bait on
  R.tune = () => profile.floatTune || { tiao: 4, diao: 2 };
  R.restSegs = clamp(R.tune().diao || 2, 0, 8);
  R.sens = () => { const t = R.tune(); return clamp(1 + (t.tiao - t.diao) * 0.12, 0.7, 1.6); };
  R.floatDy = 0;           // how far the float is pulled down (+) or lifted (-) by the fish, in metres
  R.floatHeave = 0;
  R.floatHeaveV = 0;
  R.floatTheta = 1.35;
  R.floatThetaV = 0;
  R.mainlineExtra = 0.06;
  R.lie = 1;               // 1 = float lying flat on landing, 0 = standing
  R.signal = null;         // current signal { type, t0, dur, window }
  R.schedule = [];         // upcoming signals for the fish at the bait
  R.nextBiteIn = 6;
  R.chum = null;
  R.tension = 0;

  function butt() {
    // the pole is held well back from its base: keep the hand in frame, not the base
    return holdBase(cam, game.camYaw, rod.kind, V[13], { axis: yawDir(R.yaw, R.pitch, V[16]), grip: -0.2, lead: R.fight ? R.fight.close || 0 : 0 });
  }

  R.reset = () => {
    R.headDir = null; R.headPitch = 0; R.mouthPos = null; R.roll = 0; R.rollSide = 0; R.lureHead = null;
    R._fwRef = null; R._breachId = 0;
    R.state = 'ready';
    R.restSegs = clamp(R.tune().diao || 2, 0, 8);
    R.pitch = 0.28; R.liftT = 0; R.obsLift = 0;
    R.schedule = []; R.signal = null; R.floatDy = 0; R.floatHeave = 0; R.floatHeaveV = 0; R.floatTheta = 1.35; R.floatThetaV = 0; R.mainlineExtra = 0.06; R.dflyDy = 0; R._dflyWasOn = false; R.biteNod = 0; R.lie = 1;
    line.length = 0.68;
    line.pinEnd = true;
    if (!R.rigInit) { R.rigInit = true; R.rigPlace = true; }
    else R.rigPos.copy(float.group.position);
    R.rigPrev.copy(R.rigPos);
    R.hangL = 0.68;
    hookPhys.reset(rod.tipPos.lengthSq() > 0.01 ? rod.tipPos : null);
    R.restPitch = null; rest.clear();
    showTaiLiveBait(true);
    bus.emit('hint', 'taiReady');
  };

  /* The swing: the pole comes down from upright and the rig flies on an arc to the
     point the line can reach. Releasing late (pole all the way up) gives the full
     length; early releases land a little short. */
  /* How far past the pole tip the rig is laid along `dir`: the line in the air over the water
     at the drop, scaled by `k`. Shared by the cast and the landing reticle so both agree. */
  function taiReach(tipEnd, dir, k) {
    let dLand = 3;
    for (let i = 0; i < 3; i++) {
      const px = tipEnd.x + dir.x * dLand, pz = tipEnd.z + dir.z * dLand;
      const dep = clamp(rawDepthAt(px, pz) || 1.1, 0.6, 4.5);
      const air = lineLen - dep - FLOAT.foot - 0.25;
      const hy = tipEnd.y - water.heightAt(px, pz, game.time);
      dLand = Math.sqrt(Math.max(0.6, air * air - hy * hy)) * k;
    }
    return dLand;
  }
  /* a snatched swing (pole barely up) falls a little short of the aimed drop */
  const taiAimPowerK = (power) => lerp(0.88, 1, clamp(power / 0.55, 0, 1));

  R.cast = () => {
    R.state = 'casting'; R.castT = 0;
    const power = clamp((R.liftT - 0.12) / 0.8, 0, 1);
    const dir = yawDir(R.yaw, 0, new THREE.Vector3());
    const bb = butt().clone();
    const tipEnd = bb.clone().addScaledVector(yawDir(R.yaw, -0.06, V[6]), poleLen * 0.985);
    // 指哪抛哪: with the cursor on the water its (reach-clamped) point is the drop; keyboard
    // play keeps the swing-power × W/S reach of old
    const dLand = R.taiAimD > 0
      ? R.taiAimD * taiAimPowerK(power)
      : taiReach(tipEnd, dir, (0.65 + 0.35 * power) * (R.castDistMul || 1.0));
    R.castFrom = R.rigPos.clone();
    R.castTo = new THREE.Vector3(tipEnd.x + dir.x * dLand, 0, tipEnd.z + dir.z * dLand);
    // Smoothly pull full-power casts inside fishZone / clampInWater (e.g. 0.35 m before far canal wall)
    constrainCastPoint(spot, water, game.time, bb, R.castTo, 0.35);
    const naturalDepth = clamp(rawDepthAt(R.castTo.x, R.castTo.z), 0.6, 4.5);
    R.castSetDepth = Number.isFinite(R.userTargetDepthM) ? clamp(R.userTargetDepthM, 0.4, 4.5) : naturalDepth;
    R.targetDepthM = R.castSetDepth;
    R.castDur = 0.8;
    // where the pole will lie while waiting: tip about 45 cm over the water
    { const wyT = water.heightAt(R.castTo.x, R.castTo.z, game.time); R.restPitch = clamp(Math.asin(clamp((wyT + 0.45 - bb.y) / poleLen, -0.9, 0.3)), -0.45, -0.02); }
    sfx.whoosh(0.7);
    bus.emit('cast-release', { power, mode: 'tai' });
  };

  /* 提杆. The lift is not an instant state change: the wrist snaps up in about a fifth of a
     second, the rod loads, and the line comes tight with a visible jolt. Where it lands in the
     bite window decides everything: dead centre is a clean hook-hold, the shoulders of the
     window still set it, an early lift on a mere nibble pulls the bait out of its mouth, and a
     late one finds an empty hook. Timing is measured on the signal, not on the click. */
  R.strike = () => {
    if (R.state === 'striking') return;
    if (!['waiting', 'settling'].includes(R.state)) return;
    if (R.landTarget) return;
    R.state = 'striking'; R.strikeT = 0; R.strikeEl = null;
    // the rig comes out of the water from where the float stood, not from where it landed
    R.rigPos.copy(float.group.position); R.rigPrev.copy(R.rigPos);
    const s = R.signal;
    const hadDragonfly = !!game.dragonflyOnFloat;
    const tNow = R.t;
    // the whip: the tip flicks, then settles; the rod's own load does the rest
    R.whip = 1;
    bus.emit('strike', { t: 1 });
    if (R.pending && s && !s.fake && s.type !== 'dian') {
      game.dragonflyOnFloat = null; R.dflyDy = 0; R._dflyWasOn = false;
      const dt = tNow - s.t0;
      const win = s.window;
      if (dt >= win[0] && dt <= win[1]) {
        // 0 at the centre of the window, 1 at either shoulder
        const c0 = (win[0] + win[1]) / 2, half = Math.max(1e-3, (win[1] - win[0]) / 2);
        const off = Math.abs(dt - c0) / half;
        const quality = clamp(1 - off * 0.55, 0.45, 1);
        if (s.type === 'hei') profile.stats.heipiao = (profile.stats.heipiao || 0) + 1;
        R.strikeEl = 'clean';
        const hKg = R.pending.kind === 'lurker' ? 28 : (R.pending.weightKg || 1);
        const isBigFish = hKg >= 2.5;
        const whipPower = clamp(0.62 + quality * 0.36 + (isBigFish ? 0.22 : 0), 0.45, 1.35);
        game._hookWhipAt = game.time;
        if (sfx.hooksetWhip) sfx.hooksetWhip(whipPower, isBigFish);
        else sfx.whoosh(0.55);
        R.hook(R.pending, quality, s.type, dt - c0);
        return;
      }
      if (sfx.hooksetWhip) sfx.hooksetWhip(0.45, false); else sfx.whoosh(0.45);
      R.strikeEl = dt < win[0] ? 'early' : 'late';
      bus.emit('result', dt < win[0] ? 'early' : 'late');
    } else if (hadDragonfly && (!s || s.fake)) {
      // False-alarm strike on a perched dragonfly's gentle half-segment static sag: startle it off!
      if (sfx.hooksetWhip) sfx.hooksetWhip(0.42, false); else sfx.whoosh(0.45);
      game.dragonflyOnFloat = null;
      R.dflyDy = 0; R._dflyWasOn = false;
      water.addRipple(R.floatPos.x, R.floatPos.z, 0.08);
      R.strikeEl = 'dragonfly';
      bus.emit('toast', 'dragonflyFloat');
    } else if (R.pending && s && s.type === 'dian') {
      if (sfx.hooksetWhip) sfx.hooksetWhip(0.42, false); else sfx.whoosh(0.45);
      game.dragonflyOnFloat = null; R.dflyDy = 0; R._dflyWasOn = false;
      R.strikeEl = 'nibble';
      bus.emit('result', 'early');
    } else {
      if (sfx.hooksetWhip) sfx.hooksetWhip(0.42, false); else sfx.whoosh(0.45);
      R.strikeEl = 'empty';
      bus.emit('result', 'miss');
    }
    R.pending = null; R.schedule = []; R.signal = null;
    clearApproacher(true);
  };

  R.hook = (c, quality, sigType, off = 0) => {
    R.setDepth = depth();
    R.state = 'fight';
    R.catch = c;
    R._taiBreachId = 0; R._taiReentryId = 0;
    const lk = lineFor('tai').breakKg;
    game.modeLineKg = lk; game.modeRodK = rodPowerFor('tai'); R.paid0 = 0; R.fight = createFight(c, { mode: 'tai', lineKg: lk, dragKg: null, maxDist: lineLen * 0.75, landDist: 2.4, rodLen: poleLen, initialDepth: R.setDepth * 0.65, hooksetQuality: quality, hooksetSource: sigType });
    R.fight.dist = 3.0;
    if (R.fish && (!R.approach || R.fish !== R.approach.model)) {
      releaseHookedFish(game, R.fish);
      R.fish = null;
    }
    if (R.approach && R.approach.c === c && !R.approach.leaving) {
      R.fish = R.approach.model;
      R.approach = null;
      R.fishPos = R.fish.group.position.clone();
    } else {
      clearApproacher(false);
      R.fish = hookedModel(game, c, { preferPool: true });
      const wyH = water.heightAt(R.floatPos.x, R.floatPos.z, game.time);
      R.fishPos = new THREE.Vector3(R.floatPos.x, wyH - Math.max(0.2, R.setDepth * 0.72), R.floatPos.z);
      R.fish.group.position.copy(R.fishPos);
      scene.add(R.fish.group);
    }
    if (R.fish && R.fishPos) {
      const wy0 = water.heightAt(R.fishPos.x, R.fishPos.z, game.time);
      underwaterFishVisibility(game, spot.id, R.fishPos, wy0, { fish: R.fish });
    }
    R.signal = null; R.pending = null; R.schedule = [];
    R.strikeOff = off; R.strikeQ = quality;
    showTaiLiveBait(false);
    bus.emit('hooked', { c, quality, sig: sigType, off });
    const visSplash = R.setDepth < 0.55 ? 0.5 : 0.25;
    sfx.splash(0.3 + Math.min(0.8, c.weightKg / 4) * 0.5);
    water.addRipple(R.floatPos.x, R.floatPos.z, 0.38 + Math.min(0.35, c.weightKg / 8));
    if (R.setDepth < 0.45) fx.splash(R.floatPos.x, R.floatPos.z, visSplash);
  };

  /* The fish that is coming for the bait, gated by real underwater Secchi & distance optics. */
  function sendApproacher(c) {
    clearApproacher(false);
    if (c.kind === 'junk') return;
    const model = hookedModel(game, c);
    const apHalf = (c.lengthCm || 28) / 200;
    const a = Math.random() * Math.PI * 2;
    const from = bait.position.clone().add(V[0].set(Math.cos(a) * 2.8, 0.25, Math.sin(a) * 2.8));
    if (spot.clampInWater) spot.clampInWater(from, apHalf + 0.16);
    const wyF = water.heightAt(from.x, from.z, game.time);
    const bedF = wyF - Math.max(0.2, rawDepthAt(from.x, from.z));
    from.y = clamp(from.y, bedF + 0.08 + apHalf * 0.25, wyF - 0.08);
    model.group.position.copy(from);
    underwaterFishVisibility(game, spot.id, from, wyF, { fish: model });
    scene.add(model.group);
    R.approach = { c, model, from, t: 0, leaving: false, half: apHalf };
  }
  function clearApproacher(swimAway = true) {
    const ap = R.approach;
    if (!ap) return;
    if (swimAway) { ap.leaving = true; ap.t = 0; return; }
    releaseHookedFish(game, ap.model);
    R.approach = null;
  }
  function updateApproacher(dt) {
    const ap = R.approach;
    if (!ap) return;
    ap.t += dt;
    const g = ap.model.group;
    const apHalf = ap.half || 0.16;
    const target = V[1].copy(bait.position).add(V[2].set(Math.sin(ap.t * 0.9) * 0.12, 0.05, Math.cos(ap.t * 0.7) * 0.12));
    if (ap.leaving) {
      const prevL = V[4].copy(g.position);
      const away = V[3].subVectors(g.position, bait.position).setY(0);
      if (away.lengthSq() < 1e-4) away.set(0, 0, -1); else away.normalize();
      g.position.addScaledVector(away, dt * 1.8);
      if (spot.clampInWater) {
        const bx = g.position.x, bz = g.position.z;
        spot.clampInWater(g.position, apHalf + 0.16);
        // If blocked by canal wall while swimming away, turn along the channel instead of clipping through concrete
        if (Math.hypot(g.position.x - bx, g.position.z - bz) > 0.01) {
          g.position.z -= dt * 1.6;
          spot.clampInWater(g.position, apHalf + 0.16);
        }
      }
      const wyA = water.heightAt(g.position.x, g.position.z, game.time);
      g.position.y = clamp(g.position.y, wyA - Math.max(0.2, rawDepthAt(g.position.x, g.position.z)) + 0.08, wyA - 0.08);
      const moveL = V[5].subVectors(g.position, prevL);
      if (moveL.lengthSq() > 1e-6) g.lookAt(g.position.x + moveL.x, g.position.y, g.position.z + moveL.z);
      ap.model.animate(game.time, { speed: 2.2 });
      underwaterFishVisibility(game, spot.id, g.position, wyA, { fish: ap.model });
      if (ap.t > 2.2) { releaseHookedFish(game, ap.model); R.approach = null; }
      return;
    }
    const prev = V[4].copy(g.position);
    g.position.lerp(target, 1 - Math.exp(-dt * (R.signal ? 2.5 : 0.7)));
    if (spot.clampInWater) spot.clampInWater(g.position, apHalf + 0.14);
    const wyG = water.heightAt(g.position.x, g.position.z, game.time);
    g.position.y = clamp(g.position.y, wyG - Math.max(0.2, rawDepthAt(g.position.x, g.position.z)) + 0.06, wyG - 0.06);
    const dir = V[5].subVectors(g.position, prev);
    if (dir.lengthSq() > 1e-6) g.lookAt(g.position.x + dir.x, g.position.y, g.position.z + dir.z);
    ap.model.animate(game.time, { speed: R.signal ? 0.9 : 0.5, struggle: R.signal && R.signal.type !== 'dian' ? 0.2 : 0 });
    underwaterFishVisibility(game, spot.id, g.position, wyG, { fish: ap.model });
  }

  /* A fish arrives at the bait: plan its signals. */
  function planBite() {
    const pressure = currentPressure(game, spot.id, taiPressure);
    let c = pressureBoostCatch(
      rollBite({ spotId: spot.id, mode: 'tai', bait: profile.bait, depth: depth(), chum: game.chumAt(R.floatPos) }),
      pressure
    );
    const realD0 = Math.max(0.18, rawDepthAt(R.floatPos.x, R.floatPos.z));
    const overD0 = Math.max(0, (R.castSetDepth || realD0) - realD0);
    const hb = taiHydroSpotBonus(R.floatPos, overD0);
    if (hb.qAdd > 0 && c && c.kind === 'fish' && SPECIES[c.id]) {
      const boostSpecies = spot.id === 'villa' ? ['koi', 'goldenkoi', 'crucian', 'carp'] : ['carp', 'blackcarp', 'crucian', 'bream', 'grasscarp'];
      if (boostSpecies.includes(c.id)) {
        c = makeCatch(c.id, SPECIES[c.id], Math.min(100, (c.q || 50) + hb.qAdd));
      }
    }
    R.pending = c;
    R.nextBiteIn = nextBiteDelay();
    sendApproacher(c);
    const sp = c.kind === 'fish' ? SPECIES[c.id] : null;
    const smallFish = sp && sp.rarity === 0;
    const plan = [];
    let t = R.t + rand(0.2, 0.8);
    // In ditch, wary veteran fish test the bait with an extra subtle nibble before a crisp light dip
    const nibbles = spot.id === 'ditch'
      ? 1 + ((Math.random() * 3) | 0)
      : (smallFish ? 2 + ((Math.random() * 4) | 0) : (Math.random() * 3) | 0);
    for (let i = 0; i < nibbles; i++) { plan.push({ type: 'dian', at: t }); t += rand(0.5, 1.8); }
    let main = 'dun';
    if (c.kind === 'junk') main = pick(['dun', 'zou']);
    else if (c.kind === 'lurker') main = 'hei';
    else if (sp) {
      const big = c.weightKg > 1.5;
      main = spot.id === 'ditch' && !big
        ? pick(['dun', 'dun', 'dun', 'song'])
        : pick(big ? ['hei', 'hei', 'zou', 'dun'] : ['dun', 'dun', 'song', 'hei']);
    }
    plan.push({ type: main, at: t });
    R.schedule = plan;
  }

  const SIG = {
    dian: { dur: 0.32, window: [9, 9] },
    dun: { dur: 0.9, window: [0.04, 0.6] },
    hei: { dur: 1.5, window: [0.08, 1.1] },
    song: { dur: 1.2, window: [0.05, 0.85] },
    zou: { dur: 1.3, window: [0.08, 0.9] }
  };

  function signalOffset(s, u) {
    // metres the float moves: + down, - up
    const seg = float.segH;
    switch (s.type) {
      case 'dian': return Math.sin(Math.PI * clamp(u / 0.3)) * seg * 1.0;
      case 'dun': return (u < 0.08 ? (u / 0.08) : 1 - smooth(0.5, 1, u) * 0.85) * seg * 2.2;
      case 'hei': return smooth(0, 0.3, u) * (FLOAT.tail + 0.06);
      case 'song': return -smooth(0, 0.35, u) * seg * 1.8 * (1 - smooth(0.8, 1, u) * 0.5);
      case 'zou': return smooth(0, 0.4, u) * seg * 1.4;
      default: return 0;
    }
  }

  function taiSettleTargets(settleT, segH, curMag) {
    const rightK = smooth(0.10, 0.52, settleT);
    const standTheta = lerp(1.35, 0.03 + curMag * 0.12, rightK);
    const waistLift = -segH * 1.05 * smooth(0.10, 0.32, settleT) * (1 - smooth(0.62, 0.98, settleT));
    const baitSink = segH * 0.42 * smooth(0.72, 1.55, settleT);
    return {
      theta: clamp(standTheta, 0.02, 1.35),
      heave: waistLift + baitSink
    };
  }

  R.update = (dt, inp) => {
    R.t += dt;
    if (R.rod) R.rod.tremble = 0;
    if (R.line) R.line.vib = 0;
    spotHydrology(spot.id, 0, game.time, taiHydro);
    taiFlowVec.set(taiHydro.currentX, 0, taiHydro.currentZ);
    line.current = taiFlowVec;

    const b = butt();
    const gazeYaw = game.camYaw + (game.lookYaw || 0);
    if (R.state !== 'ready') { AIM.hide(); R.taiCursor = false; }
    else {
      /* 指哪抛哪: the cursor's water point aims both the swing's yaw and the drop distance.
         W/S hands reach back to the keyboard until the mouse moves again. */
      const pDirK = (game.input && game.input.pitchAdjustDir) || 0;
      if (pDirK !== 0 || (game.input && game.input.touch)) R.taiKeyAim = true;   // keyboard / touch: classic model
      else if (Math.abs(inp.dx || 0) + Math.abs(inp.dy || 0) > 0.5) R.taiKeyAim = false;
      const lookingAround = Math.abs(game.lookYaw || 0) > 0.48 || (game.lookPitch || 0) < -0.26;
      R.taiCursor = false;
      if (!R.taiKeyAim && !game.photo && (!lookingAround || inp.down)) {
        const hit = AIM.waterHit(inp.nx, inp.ny, taiHit);
        let dx = AIM.rayDirX, dz = AIM.rayDirZ, hd = 1e9;
        if (hit) { dx = hit.x - b.x; dz = hit.z - b.z; hd = Math.hypot(dx, dz); }
        if (hd > 0.5) {
          const cy = Math.atan2(-dx, -dz);
          R.taiAimYaw = gazeYaw + clamp(Math.atan2(Math.sin(cy - gazeYaw), Math.cos(cy - gazeYaw)), -0.62, 0.62);
          R.taiAimHD = hd;
          R.taiCursor = true;
        }
      }
    }
    const yawT = R.state === 'ready'
      ? (R.taiCursor ? R.taiAimYaw : gazeYaw + clamp(inp.nx * 0.42, -0.42, 0.42))
      : game.camYaw + clamp(inp.nx * 0.45, -0.45, 0.45);
    // aim with gaze & mouse while ready; hold the pole steadier while waiting
    if (R.state === 'ready') R.yaw = damp(R.yaw, yawT, 8.5, dt);
    else if (R.state === 'casting') {
      // Smoothly swing toward the water swim if cast started while turned sideways
      const waterYaw = game.camYaw + clamp(Math.atan2(Math.sin(R.yaw - game.camYaw), Math.cos(R.yaw - game.camYaw)), -0.65, 0.65);
      R.yaw = damp(R.yaw, waterYaw, 9, dt);
    } else if (R.state === 'fight') R.yaw = damp(R.yaw, game.camYaw + clamp(inp.nx * 0.7, -0.7, 0.7), 5, dt);
    else R.yaw = damp(R.yaw, R.yaw, 1, dt);

    let pitchT = -0.06;
    if (R.state === 'waiting' || R.state === 'settling') pitchT = R.restPitch != null ? R.restPitch : -0.06;
    let rodForce = V[1].set(0, 0, 0);
    if (R.state === 'ready') {
      // W/S or Up/Down fine-adjusts cast reach multiplier & pitch
      const pDir = (game.input && game.input.pitchAdjustDir) || 0;
      if (pDir !== 0) R.castDistMul = clamp((R.castDistMul ?? 1.0) + pDir * 0.42 * dt, 0.55, 1.12);
      // holding the button raises the pole behind you; idle ready lets you lower the tip to rest the rig on deck/ground!
      R.liftT = damp(R.liftT, inp.down ? 1 : 0, 6, dt);
      const idlePitch = clamp(0.18 + (game.lookPitch || 0) * 0.72 + (inp.ny || 0) * 0.14, -0.58, 0.48);
      pitchT = lerp(idlePitch, 1.2, R.liftT);
      {
        // landing preview along the current swing yaw, with the same reach model as R.cast
        const fdir = yawDir(R.yaw, 0, taiDir);
        taiTip.copy(b).addScaledVector(yawDir(R.yaw, -0.06, V[6]), poleLen * 0.985);
        const full = taiReach(taiTip, fdir, 1.0);
        const minD = Math.max(0.6, full * 0.65 * 0.55), maxD = full * 1.12;
        const powerNow = clamp((R.liftT - 0.12) / 0.8, 0, 1);
        let dPred, spreadR, kind = 'ok';
        if (R.taiCursor) {
          const rawD = R.taiAimHD - Math.hypot(taiTip.x - b.x, taiTip.z - b.z);
          R.taiAimD = clamp(rawD, minD, maxD);
          if (rawD > maxD + 0.05) kind = 'max';
          const kP = clamp(powerNow / 0.55, 0, 1);
          dPred = R.taiAimD;
          spreadR = 0.14 + R.taiAimD * 0.12 * (1 - kP);
          if (kP >= 1 && kind === 'ok') kind = 'tight';
        } else {
          R.taiAimD = 0;
          dPred = taiReach(taiTip, fdir, (0.65 + 0.35 * powerNow) * (R.castDistMul || 1.0));
          spreadR = 0.14 + dPred * 0.05 * (1 - powerNow);
        }
        taiTo.set(taiTip.x + fdir.x * dPred, 0, taiTip.z + fdir.z * dPred);
        constrainCastPoint(spot, water, game.time, b, taiTo, 0.35);
        AIM.show(taiTo, spreadR, kind, R.liftT > 0.15 ? rod.tipPos : null, 1.6);
      }
      R.hangL = 0.68;
      R.pumpVisK = damp(R.pumpVisK || 0, 0, 8, dt);
      R.camBias = null;
      if (inp.released) {
        if (R.liftT > 0.12) {
          // Ensure cast aim faces the water before swinging out
          const dyW = Math.atan2(Math.sin(R.yaw - game.camYaw), Math.cos(R.yaw - game.camYaw));
          if (Math.abs(dyW) > 0.72) R.yaw = game.camYaw + Math.sign(dyW) * 0.55;
          R.cast();
        }
        else bus.emit('toast', 'holdLonger');
      }
    } else if (R.state === 'casting') {
      R.castT += dt;
      R.pumpVisK = 0; R.camBias = null;
      const u = clamp(R.castT / 0.55);
      pitchT = lerp(1.25, -0.06, smooth(0, 1, u));
      if (R.castT < 0.02) {
        // launch the rig from its live aerial pendulum position
        R.rigPrev.copy(R.rigPos);
      }
    } else if (R.state === 'striking') {
      R.strikeT += dt;
      R.pumpVisK = 0; R.camBias = null;
      // the lift itself: a fast wrist snap that overshoots and settles back, not a linear ramp
      const u = R.strikeT;
      pitchT = u < 0.16 ? lerp(-0.06, 1.02, Math.pow(u / 0.16, 0.7))
        : u < 0.5 ? lerp(1.02, 0.7, smooth(0.16, 0.5, u))
        : lerp(0.7, 0.3, smooth(0.5, 0.9, u));
      R.whip = Math.max(0, 1 - u * 1.6);
      if (R.whip > 0.02) {
        rod.tremble = Math.max(rod.tremble || 0, R.whip);
        if (R.line) R.line.vib = Math.max(R.line.vib || 0, R.whip * 0.8);
      }
      if (u > 0.9) R.reset();
    } else if (R.state === 'fight') {
      const ck = R.fight ? R.fight.close || 0 : 0;
      const taiPump = pumpInput(game, inp);
      const fWt = (R.catch && R.catch.weightKg) || 1;
      const tauL = (R.fight && R.fight.tauLift) || pumpTauLiftFor(fWt);
      R.pumpVisK = damp(R.pumpVisK || 0, taiPump ? 1 : 0, taiPump ? (1 / tauL) : 8.6, dt);
      b.y += 0.13 * (R.pumpVisK || 0);
      R.camBias = (R.pumpVisK || 0) > 0.01 ? { pitch: -0.13 * R.pumpVisK, yaw: 0 } : null;
      const topTaiP = fWt < 1.2 ? 1.14 : fWt <= 8 ? 1.11 : 1.08;
      pitchT = taiPump ? Math.max(topTaiP, lerp(0.88, 1.18, ck)) : (inp.down ? lerp(0.56, 1.18, ck) : lerp(0.14, 1.0, ck));
    } else if (R.state === 'landing') {
      R.pumpVisK = damp(R.pumpVisK || 0, 0, 8, dt);
      R.camBias = null;
      pitchT = 0.74 + swingHoistPitchAdd(game);
    } else {
      R.pumpVisK = damp(R.pumpVisK || 0, 0, 8, dt);
      R.camBias = null;
    }
    const taiPitchRate = R.state === 'casting' || R.state === 'striking'
      ? 18
      : R.state === 'fight' && pumpInput(game, inp)
        ? (1 / ((R.fight && R.fight.tauLift) || 0.22))
        : 6.5;
    R.pitch = damp(R.pitch, pitchT, taiPitchRate, dt);
    const needLift = (R.state === 'ready' || R.state === 'waiting')
      ? obstacleRodLift(game, b, R.yaw, R.pitch, poleLen, 0.88)
      : 0;
    R.obsLift = needLift > (R.obsLift || 0)
      ? damp(R.obsLift || 0, needLift, 14, dt)
      : damp(R.obsLift || 0, needLift, 7, dt);
    const axis = yawDir(R.yaw, R.pitch + R.obsLift, V[2]);
    rod.pose(b, axis);

    // ---- the rig ----
    const tip = rod.tipPos;
    if (R.state === 'casting') {
      // the rig trails the tip for a moment, then flies its arc to the landing point
      const u = clamp((R.castT - 0.16) / R.castDur);
      const k = u * u * (3 - 2 * u) * 0.35 + u * 0.65;
      if (u <= 0) {
        R.rigPos.lerp(V[3].copy(tip).add(V[4].set(0, -0.6, 0)), 1 - Math.exp(-dt * 10));
        R.castFrom.copy(R.rigPos);
      } else {
        const p0 = R.castFrom, p2 = R.castTo;
        const p1 = V[3].lerpVectors(p0, p2, 0.45); p1.y = Math.max(p0.y, p2.y) + 2.0;
        const a = 1 - k;
        R.rigPos.set(a * a * p0.x + 2 * a * k * p1.x + k * k * p2.x, a * a * p0.y + 2 * a * k * p1.y + k * k * p2.y, a * a * p0.z + 2 * a * k * p1.z + k * k * p2.z);
      }
      R.rigPrev.copy(R.rigPos);
      if (u >= 1) {
        R.floatPos.set(R.castTo.x, R.castTo.y, R.castTo.z);
        R.state = 'settling'; R.settleT = 0; R.lie = 1;
        R.floatHeave = 0; R.floatHeaveV = 0; R.floatDy = 0; R.floatTheta = 1.35; R.floatThetaV = 0;
        hookPhys.reset();
        // Scale tai water entry by hook/bait size (#1 sode bloodworm ~1.1g pinpoint 0.22 vs #12 big dough/live ~14g)
        const taiHook = hookFor('tai');
        const hkId = taiHook && taiHook.id ? taiHook.id : 'h3';
        const taiMassG = liveOn ? 15.0 : hkId === 'h1' ? (baitKindNow === 'red' ? 0.95 : 1.35) : hkId === 'h3' ? 3.2 : hkId === 'h5' ? 5.2 : hkId === 'h8' ? 8.8 : 13.5;
        const taiImpactV = clamp(2.4 + R.castFrom.distanceTo(R.castTo) * 0.48, 2.4, 7.5);
        const taiEntryScale = fx.baitEntry
          ? fx.baitEntry(R.floatPos.x, R.floatPos.z, { massG: taiMassG, speed: taiImpactV })
          : clamp(0.20 + taiMassG * 0.055, 0.20, 1.15);
        if (!fx.baitEntry) fx.splash(R.floatPos.x, R.floatPos.z, taiEntryScale);
        sfx.waterEntry({ weightG: taiMassG, pan: panFromWorld(game, R.floatPos.x, R.floatPos.z), kind: 'float' });
        const hb = taiHydroSpotBonus(R.floatPos, 0);
        if (hb.grade) bus.emit('cast-grade', hb.grade);
        bus.emit('hint', 'taiWait');
        bus.emit('cast-landed', R.floatPos.clone());
      }
      // the rig flies on a line that stays nearly straight: its weight keeps it taut
      R.lineMode = 'fly';
      float.group.position.copy(R.rigPos);
      float.group.quaternion.setFromUnitVectors(UP, V[5].subVectors(tip, R.rigPos).normalize());
      float.group.rotateX(Math.PI);
      rigBelow(R.rigPos, V[12].copy(R.rigPos).add(V[13].set(0, -0.32, 0)), false);
    } else if (R.state === 'ready') {
      updateApproacher(dt);
      // Ready-state 3D spherical compound pendulum is stepped right after rod.update(dt) in stepLine()
      // so it attaches with zero 1-frame lag to this frame's exact tip-top ring!
      R.lineMode = 'readyPendulum';
    } else if (R.state === 'striking') {
      updateApproacher(dt);
      // free mass whipped upward out of the water on a strike
      const vel = V[3].subVectors(R.rigPos, R.rigPrev).multiplyScalar(0.992);
      R.rigPrev.copy(R.rigPos);
      R.rigPos.add(vel);
      R.rigPos.y -= 9.81 * dt * dt;
      const maxL = lineLen * 0.92;
      const d = V[4].subVectors(R.rigPos, tip);
      const L = d.length();
      if (L > maxL) R.rigPos.copy(tip).addScaledVector(d, maxL / L);
      const wy = water.heightAt(R.rigPos.x, R.rigPos.z, game.time);
      if (R.rigPos.y < wy) R.rigPos.y = wy;
      const stRig = line.solidTop ? line.solidTop(R.rigPos.x, R.rigPos.z) : -Infinity;
      if (Number.isFinite(stRig) && stRig > -50 && R.rigPos.y < stRig + 0.34) R.rigPos.y = stRig + 0.34;
      enforceCameraSafeShell(R.rigPos, cam.position, 0.38, gazeYaw);
      R.lineMode = 'hang';
      float.group.position.copy(R.rigPos);
      float.group.quaternion.setFromUnitVectors(UP, V[5].subVectors(tip, R.rigPos).normalize());
      float.group.rotateX(Math.PI);
      rigBelow(R.rigPos, V[12].copy(R.rigPos).add(V[13].set(0, -0.32, 0)), false);
    } else if (R.state === 'settling' || R.state === 'waiting') {
      if (inp.pressed) { R.strike(); }
      R.settleT = (R.settleT || 0) + dt;
      updateApproacher(dt);
      if (R.state === 'settling' && R.settleT > 1.6) { R.state = 'waiting'; R.nextBiteIn = nextBiteDelay(); }

      // True hydrological float drift: stream riffles, coastal surge & ditch slow flow push the float
      // unless over-depth heavy sinker ("跑铅/重铅躺底") anchors the rig on the silt bed!
      const realDPre = Math.max(0.18, rawDepthAt(R.floatPos.x, R.floatPos.z));
      const tunedDPre = R.castSetDepth || clamp(realDPre, 0.6, 4.5);
      const overDPre = Math.max(0, tunedDPre - realDPre);
      const anchorHold = clamp((overDPre - 0.02) / 0.08, 0, 0.92);
      const driftMul = (1 - anchorHold) * 0.44;
      R.floatPos.x += (taiHydro.currentX * driftMul + Math.sin(game.time * 0.3) * 0.002) * dt;
      R.floatPos.z += taiHydro.currentZ * driftMul * dt;
      // Tether constraint from pole tip so drifting float cannot exceed main line reach
      {
        const dxT = R.floatPos.x - tip.x, dzT = R.floatPos.z - tip.z;
        const hDist = Math.hypot(dxT, dzT);
        const maxReachH = Math.max(1.2, lineLen - Math.min(realDPre, tunedDPre) * 0.72);
        if (hDist > maxReachH && hDist > 1e-4) {
          R.floatPos.x = tip.x + (dxT / hDist) * maxReachH;
          R.floatPos.z = tip.z + (dzT / hDist) * maxReachH;
        }
      }

      // signals
      let dy = 0;
      if (R.state === 'waiting') {
        if (!R.pending && !game.scared) {
          R.nextBiteIn -= dt;
          if (R.nextBiteIn <= 0) planBite();
        }
        if (R.schedule.length && R.t >= R.schedule[0].at) {
          const s = R.schedule.shift();
          R.signal = { type: s.type, t0: R.t, dur: SIG[s.type].dur, window: SIG[s.type].window };
          bus.emit('signal', s.type);
          if (s.type !== 'dian') sfx.tick();
          if (s.type === 'hei') fightSfx.gulp();
          // Blind-fishing concentric surface rings at the float root: crisp double ring on dun/hei
          water.addRipple(R.floatPos.x, R.floatPos.z, s.type === 'hei' ? 0.6 : s.type === 'dun' ? 0.34 : s.type === 'dian' ? 0.10 : 0.24);
          if (s.type === 'dun' || s.type === 'hei') R.biteNod = Math.max(R.biteNod || 0, s.type === 'hei' ? 0.08 : 0.035);
        }
        if (R.signal) {
          const u = (R.t - R.signal.t0) / R.signal.dur;
          if ((R.signal.type === 'dun' || R.signal.type === 'hei') && !R.signal._r2 && u > 0.14) {
            R.signal._r2 = true;
            water.addRipple(R.floatPos.x, R.floatPos.z, R.signal.type === 'hei' ? 0.42 : 0.22);
          }
          if (R.signal.type === 'hei' || R.signal.type === 'zou') rod.tremble = Math.max(rod.tremble || 0, 0.48);
          dy = signalOffset(R.signal, clamp(u, 0, 1));
          if (R.pending && R.pending.kind === 'fish') {
            const biteLn = Math.log1p(Math.max(0.08, R.pending.weightKg || 0.25));
            if (R.signal.type === 'song') dy -= float.segH * clamp(0.55 + biteLn * 0.42, 0.55, 2.8);
            if (R.signal.type === 'hei') dy += float.segH * clamp(0.22 + biteLn * 0.24, 0.22, 1.05);
          }
          // Ditch veteran wary mouths ("老滑口"): crisp half-eye micro-dips
          if (spot.id === 'ditch' && R.signal.type === 'dun') dy *= 0.68;
          // the tune changes how clearly each signal shows
          const tn = R.tune();
          if (R.signal.type !== 'hei') dy *= R.sens();
          if (R.signal.type === 'song' && tn.tiao <= 2) dy *= 0.45;          // set too dull: it can hardly lift
          if (R.signal.type === 'dun' && tn.diao >= 5) dy *= 0.65;           // too much float showing: knocks look small
          if (R.signal.type === 'zou') R.floatPos.x += 0.12 * dt;
          if (R.signal.type === 'hei') R.floatPos.addScaledVector(yawDir(R.yaw, 0, V[6]), 0.15 * dt);
          if (u >= 1) {
            const missed = R.signal.type !== 'dian';
            R.signal = null;
            if (missed && R.pending && selfHook('tai', 'wait', R.pending)) {
              // nobody struck, and the fish hooked itself; with the pole on its rest a big one
              // takes the pole over the bank
              if (rest.placed && restDrag('tai', R.pending)) {
                // the pole is gone over the bank with the fish
                R.pending = null; R.schedule = []; clearApproacher(true);
                rodLost('tai', 'drag'); profile.stats.rodsDragged = (profile.stats.rodsDragged || 0) + 1;
                bus.emit('result', 'roddragged');
                if (R.approach && R.approach.model) scene.remove(R.approach.model.group);
                R.reset(); rest.clear();
              }
              else { bus.emit('result', 'selfHook'); R.hook(R.pending, 0.5, 'self'); }
            } else if (missed && R.pending) {
              // the fish spat the bait; another may come
              R.pending = null; R.schedule = [];
              clearApproacher(true);
              R.nextBiteIn = nextBiteDelay() * 0.6;
              bus.emit('signal', 'none');
            }
          }
        }
        // small fish fussing in the chum: a light jitter
        const ch = game.chumAt(R.floatPos);
        if (ch > 0.2) dy += Math.sin(R.t * 23) * 0.0015 * ch;
        // a sensitive tune also reads the wind and the waves
        const tn = R.tune();
        const wind = game.sky ? game.sky.weather.wind : 0.6;
        dy += Math.sin(R.t * 2.7) * Math.sin(R.t * 0.9) * float.segH * 0.25 * Math.max(0, tn.tiao - 3) * 0.25 * wind;
        if (tn.tiao >= 6 && wind > 0.8 && !R.signal && Math.random() < dt * 0.06 * wind) {
          R.signal = { type: 'dian', t0: R.t, dur: SIG.dian.dur, window: SIG.dian.window, fake: true };
          bus.emit('signal', 'dian');
        }
        // Static gentle 0.85-segment sag when a dragonfly perches on the float tip (no sharp snap,
        // tiny touch-down ripple, never alters real fish bite schedule)
        const dfly = game.dragonflyOnFloat;
        if (dfly && !R._dflyWasOn) {
          R._dflyWasOn = true;
          water.addRipple(R.floatPos.x, R.floatPos.z, 0.04);
        } else if (!dfly) {
          R._dflyWasOn = false;
        }
        R.dflyDy = damp(R.dflyDy || 0, dfly ? float.segH * 0.85 * (dfly.weight || 1) : 0, dfly ? 2.6 : 5.0, dt);
        dy += R.dflyDy;
      } else {
        R.dflyDy = damp(R.dflyDy || 0, 0, 5.0, dt);
        R._dflyWasOn = false;
      }
      R.biteNod = Math.max(0, (R.biteNod || 0) - dt * 2.8);
      if (spot.clampInWater) spot.clampInWater(R.floatPos, 0.24);
      const curMag = Math.hypot(taiHydro.currentX, taiHydro.currentZ);
      const wy = water.heightAt(R.floatPos.x, R.floatPos.z, game.time);
      const restTop = R.restSegs * float.segH;
      const standTop = lerp(restTop, -0.02, 0);      // tip height above water when standing
      const settleHydro = taiSettleTargets(R.settleT || 0, float.segH, curMag);
      const heaveTarget = dy + settleHydro.heave;
      const effMass = 1.12 + realDPre * 0.22 + curMag * 0.55;
      const heaveK = R.signal ? 58 : 34;
      const heaveC = R.signal && (R.signal.type === 'hei' || R.signal.type === 'song') ? 10.2 : 8.2;
      const heaveAcc = (heaveTarget - (R.floatHeave || 0)) * heaveK - (R.floatHeaveV || 0) * heaveC;
      R.floatHeaveV = clamp((R.floatHeaveV || 0) + (heaveAcc * dt) / effMass, -1.05, 1.05);
      R.floatHeave = clamp((R.floatHeave || 0) + R.floatHeaveV * dt, -float.segH * 3.3, FLOAT.tail + 0.08);
      R.floatDy = R.floatHeave;
      let thetaTarget = settleHydro.theta + Math.abs(R.floatHeaveV || 0) * 0.10 + curMag * (0.10 - anchorHold * 0.05);
      if (R.signal && R.signal.type === 'hei') thetaTarget *= 0.62;
      if (R.signal && R.signal.type === 'song') thetaTarget += 0.08;
      const thetaAcc = (clamp(thetaTarget, 0.02, 1.35) - (R.floatTheta || 1.35)) * 42 - (R.floatThetaV || 0) * 9.8 + clamp((R.floatHeaveV || 0) * 0.65, -0.25, 0.25);
      R.floatThetaV = clamp((R.floatThetaV || 0) + thetaAcc * dt, -4.8, 4.8);
      R.floatTheta = clamp((R.floatTheta || 1.35) + R.floatThetaV * dt, 0.02, 1.35);
      R.lie = clamp(R.floatTheta / 1.35, 0, 1);
      const yJoint = wy + standTop - FLOAT.tail - R.floatDy;
      const pos = V[7].set(R.floatPos.x, lerp(yJoint, wy + 0.004, R.lie), R.floatPos.z);
      float.group.position.copy(pos);
      float.group.rotation.set(0, R.yaw, 0);
      float.group.rotateX(-R.lie * Math.PI / 2 * 0.96);
      R.visibleSegs = clamp(Math.round((wy - (yJoint)) <= 0 ? (pos.y + FLOAT.tail - wy) / float.segH : 0), 0, FLOAT.segs);
      R.visibleSegs = clamp(Math.round((yJoint + FLOAT.tail - wy) / float.segH), 0, FLOAT.segs);
      // line from the tip to the top of the float; it sags a little
      const top = V[8].set(pos.x, yJoint + FLOAT.tail, pos.z);
      if (R.lie > 0.5) top.copy(pos);
      // Real-time water depth vs tuned rig depth: if tuned depth > actual depth at landing spot,
      // lead shot & both hooks rest smoothly on bedY + 0.015 ("跑铅/躺底"), never piercing the riverbed.
      const realD = Math.max(0.18, rawDepthAt(pos.x, pos.z));
      const tunedD = R.castSetDepth || clamp(realD, 0.6, 4.5);
      const overDepth = Math.max(0, tunedD - realD);
      const effD = Math.min(realD, tunedD);
      R.lineMode = 'set';
      const sagExtraTarget = 0.028 + effD * 0.020 + (1 - anchorHold) * 0.052 + curMag * 0.075 + Math.abs(R.floatHeaveV || 0) * 0.025;
      R.mainlineExtra = damp(R.mainlineExtra || 0.06, clamp(sagExtraTarget, 0.02, 0.22), anchorHold > 0.65 ? 4.5 : 2.8, dt);
      R.lineSet = Math.max(0.3, lineLen - Math.max(0.1, (yJoint - FLOAT.body - FLOAT.foot) - (wy - effD + 0.015)) + R.mainlineExtra);
      // the baits lie on the bottom (or hang just off it) a little toward the angler
      const toTip = V[10].subVectors(tip, pos).setY(0).normalize();
      const hookA = V[11].set(pos.x, wy - tunedD + 0.016, pos.z).addScaledVector(toTip, 0.12 + Math.min(0.14, overDepth * 0.45));
      if (spot.clampInWater) spot.clampInWater(hookA, 0.16);
      const bedHookY = water.heightAt(hookA.x, hookA.z, game.time) - rawDepthAt(hookA.x, hookA.z);
      hookA.y = Math.max(bedHookY + 0.016, hookA.y);
      rigBelow(V[9].set(pos.x, yJoint - FLOAT.body - FLOAT.foot, pos.z), hookA, true, overDepth, dt);
      // the pole lies in the rest; clamp foot cleanly onto the wooden platform or canal lip
      if (R.state === 'waiting' && !rest.placed && Math.abs(R.pitch - (R.restPitch || 0)) < 0.03) {
        let forkDist = 0.62;
        if (spot.wallLip && rod.base.x + rod.axis.x * forkDist < spot.wallLip.halfW + 0.04) {
          forkDist = clamp((spot.wallLip.halfW + 0.06 - rod.base.x) / Math.min(-0.15, rod.axis.x), 0.25, 0.62);
        }
        const fork = V[12].copy(rod.base).addScaledVector(rod.axis, forkDist);
        const foot = V[13].copy(fork);
        const stY = line.solidTop ? line.solidTop(foot.x, foot.z) : -Infinity;
        if (Number.isFinite(stY) && stY > -50) foot.y = stY;
        else if (spot.swim) foot.y = spot.swim.seatY - 0.44 + 0.024;
        else if (spot.heightFn) foot.y = spot.heightFn(foot.x, foot.z);
        else foot.y = spot.angler.y - 1.68;
        rest.place(fork, foot, R.yaw);
      }
      R.tension = R.signal && R.signal.type === 'hei' ? 0.25 : 0.02;
    } else if (R.state === 'fight' || R.state === 'landing') {
      const f = R.fight;
      const curFishDepth = isFiniteVec3(R.fishPos) ? Math.max(0, water.heightAt(R.fishPos.x, R.fishPos.z, game.time) - R.fishPos.y) : (R.setDepth || 1.2);
      const taiPumpNow = pumpInput(game, inp);
      const inpF = {
        lift: inp.down || taiPumpNow, pumpLift: taiPumpNow, side: clamp(inp.nx * 1.4, -1, 1), gear: inp.gearMul || 1,
        rodAngle: Math.asin(clamp(rod.axis.y, -1, 1)), pitch: R.pitch, rodLen: poleLen,
        fishDepth: curFishDepth, fishPos: R.fishPos, spot, anglerPos: tip, rodYaw: R.yaw
      };
      if (R.state === 'fight') {
        f.step(dt, inpF);
        if (f.result) return R.lose(f.result);
        if (f.canLand) bus.emit('hint', 'land'); else bus.emit('hint', 'taiFight');
        if (f.canLand && (inp.space || (game.controlMode && game.controlMode.isMouseScheme && game.controlMode.isMouseScheme() && inp.rightPressed))) R.land();
      } else if (f) {
        f.tension = damp(f.tension, 0.06, 6, dt);
      }
      // fish position: out from the tip toward its heading, deep or near the surface
      const fightDist = sanitizeFightDist(f, 5);
      const out = yawDir(R.yaw + f.lateral * 0.6, 0, V[10]);
      // the pole lifted high leads a beaten fish in under its tip and toward the bank: its
      // horizontal distance past the tip shrinks to nothing as the fight ends
      const fishPos = V[11].copy(tip).addScaledVector(out, fightDist * (1 - 0.85 * (f.close || 0)) - 0.6 * (f.close || 0));
      // and the angler steps the beaten fish in to a couple of metres off the platform
      { const ck = f.close || 0, c0 = cam.position; const home = V[12].set(c0.x + out.x * 2.2, 0, c0.z + out.z * 2.2); fishPos.x = lerp(fishPos.x, home.x, ck * 0.75); fishPos.z = lerp(fishPos.z, home.z, ck * 0.75); }
      fishPos.y = 0;
      const d = clamp(spot.depthAt(fishPos.x, fishPos.z), 0.6, 4);
      const wy = water.heightAt(fishPos.x, fishPos.z, game.time);
      const taiJumping = f.behaviour === 'jump' && f.jumpT >= 0 && f.jumpT < 1.1;
      fishPos.y = wy - 0.12 - (d - 0.3) * f.depthFrac;
      if (!isFiniteVec3(fishPos)) safeUnderwaterHookPoint(fishPos, { source: R.fishPos, cam, yaw: R.yaw || game.camYaw || 0, water, spot, time: game.time, minDist: 1.6, subDepth: Math.max(0.2, curFishDepth) });
      if (taiJumping) {
        const uJ = f.jumpT / 1.1;
        const apexH = 0.55 + Math.min(1.4, ((R.catch && R.catch.weightKg) || 1) * 0.08);
        fishPos.y = wy + Math.sin(Math.PI * uJ) * apexH;
        if (R._taiBreachId !== f.jumpCount) {
          R._taiBreachId = f.jumpCount;
          R._breachId = f.jumpCount;
          fx.splash(fishPos.x, fishPos.z, 0.85);
          sfx.splash(0.75);
          const hx = R.headDir ? R.headDir.x : out.x, hz = R.headDir ? R.headDir.z : out.z;
          const szM = R.catch && R.catch.lengthCm ? R.catch.lengthCm / 100 : 0.4;
          const jSpd = 1.9 + Math.min(1.6, szM * 1.4);
          if (fx.breachArc) fx.breachArc(fishPos.x, wy, fishPos.z, hx * jSpd, hz * jSpd, szM, apexH);
        }
        if (uJ > 0.97 && R._taiReentryId !== f.jumpCount) {
          R._taiReentryId = f.jumpCount;
          fx.splash(fishPos.x, fishPos.z, 1.0);
          sfx.splash(0.9);
        }
      }
      keepWet(spot, water, game.time, fishPos, R, { air: taiJumping });
      if (R.state === 'landing') fishPos.copy(game.netPose ? game.netPose.pos : R.landPos);
      R.fishPos = (R.fishPos || new THREE.Vector3().copy(fishPos)).lerp(fishPos, 1 - Math.exp(-(taiJumping ? 12 : 4) * dt));
      if (R.state !== 'landing' && spot.clampInWater) {
        const fh = R.catch && R.catch.lengthCm ? R.catch.lengthCm / 200 : 0.22;
        spot.clampInWater(R.fishPos, fh + 0.14);
      }
      const fp = R.fishPos;
      const wyFp = water.heightAt(fp.x, fp.z, game.time);
      // the model faces away from the line, swimming with guild-authentic kinematics & optical depth visibility
      const mouthT = hookedPose(R, R.fish, fp, V[12].subVectors(tip, fp), f, dt, game.time, { jump: taiJumping });
      R.fish.animate(game.time, fightAnimParams(f, R, game.time, { jump: taiJumping }));
      underwaterFishVisibility(game, spot.id, fp, wyFp, {
        airborne: taiJumping,
        landing: R.state === 'landing',
        fish: R.fish
      });
      if (!taiJumping && (wyFp - fp.y) < 0.12 && (f.wallowK || 0) > 0.35 && Math.random() < dt * 1.6) {
        fx.splash(fp.x, fp.z, 0.22 + Math.min(1, R.catch.weightKg / 4) * 0.28);
      }
      // the float sits up the line from the hook by the depth it was set at: it rides the
      // surface while the fish is shallow and is dragged under when the fish goes deep
      const setDepth = R.setDepth || depth();
      const toTip = V[14].subVectors(tip, mouthT);
      const span = toTip.length();
      toTip.multiplyScalar(1 / Math.max(1e-3, span));
      let subRigLen = clamp(setDepth, 0.32, Math.max(0.36, poleLen * 0.72));
      if (R.state === 'landing') subRigLen = Math.min(setDepth, Math.max(0.35, span * 0.42));
      subRigLen = clamp(subRigLen, 0.22, Math.max(0.22, span - 0.28));
      const jointOffset = clamp(subRigLen + FLOAT.body + FLOAT.foot, 0.02, Math.max(0.02, span - 0.02));
      const uFloat = clamp(jointOffset / Math.max(1e-3, span), 0.04, 0.96);
      const sagY = -clamp(0.04 / (0.25 + (f ? f.tension : 1)), 0.005, 0.08);
      const fl = V[13].copy(mouthT).addScaledVector(toTip, jointOffset);
      fl.y += sagY * 4 * uFloat * (1 - uFloat);
      const wyF = water.heightAt(fl.x, fl.z, game.time);
      if (R.state === 'fight' && fl.y <= wyF + 0.02 && spot.clampInWater) spot.clampInWater(fl, 0.12);
      fl.y = Math.max(fl.y, bedSurfaceAt(fl.x, fl.z) + 0.04);
      float.group.position.copy(fl);
      float.group.quaternion.setFromUnitVectors(UP, toTip);
      float.group.updateMatrixWorld(true);
      // under load the line's length comes from the fight's tension (sag = w·s²/8T)
      R.lineMode = 'load';
      const footF = V[15].copy(float.footLocal).applyMatrix4(float.group.matrixWorld);
      rigBelow(footF, mouthT, false);
      // rod load points at the fish (blended chord + tip direction to prevent tip feedback oscillation)
      {
        const dTip = V[3].subVectors(fl, tip);
        const sp = dTip.length();
        if (sp > 1e-4) dTip.multiplyScalar(1 / sp); else dTip.set(0, -1, 0);
        const anch = V[4].copy(rod.base).addScaledVector(rod.axis, poleLen * 0.55);
        const dCh = V[5].subVectors(fl, anch);
        const cl = dCh.length();
        const cw = cl > 1e-4 ? clamp((sp - poleLen * 0.25) / (poleLen * 0.55), 0, 0.5) : 0;
        if (cw > 0) {
          dCh.multiplyScalar(1 / cl);
          rodForce.copy(dTip).lerp(dCh, cw);
          if (rodForce.lengthSq() < 1e-6) rodForce.copy(dTip); else rodForce.normalize();
        } else rodForce.copy(dTip);
        rodForce.multiplyScalar(f.tension * 9.8);
      }
      R.tension = f.tension;
      if (R.state === 'fight') {
        const taiEntry = lineEntry(line, water, game.time) || R.floatPos.copy(fl);
        R.floatPos.copy(fl);
        fightFeel(R, game, f, inp, dt, taiEntry, 0, 0);
      }
    }
    if (R.state !== 'fight' && R.state !== 'landing') {
      // line pull on the tip while waiting is small
      rodForce.set(0, -0.3, 0);
      if (R.state === 'ready' || R.state === 'casting') rodForce.set(0, -0.6 - (R.state === 'casting' ? 4 * Math.max(0, 0.4 - (R.castT || 0)) : 0), 0);
    }
    const taiFree = R.state === 'ready' || R.state === 'casting' || R.state === 'striking';
    rod.load(rodForce, (R.state === 'casting' ? clamp(0.35 - (R.castT || 0), 0, 0.3) * 1.5 : 0) + (R.biteNod || 0), taiFree ? { freeImpulse: true } : null);
    rod.update(dt);
    stepLine(dt);
    updateTaiLiveBait();
  };

  /* the line, after the rod has moved this frame: from the tip's connector to the float's seat */
  function stepLine(dt) {
    rodLine.update();
    const a = rodLine.ring;
    if (R.lineMode === 'readyPendulum') {
      const hp = hookPhys.stepAerial(dt, a, {
        hangLen: 0.68,
        subLen: 0.22,
        radius: 0.025,
        wind: line.wind,
        groundAt: spot.heightFn,
        solidTop: line.solidTop,
        colliders: line.colliders,
        floatOnWater: true,
        waterAt: (x, z) => water.heightAt(x, z, game.time)
      });
      const gazeY = game.camYaw + (game.lookYaw || 0);
      enforceCameraSafeShell(hp.pos, cam.position, 0.36, gazeY);
      enforceCameraSafeShell(hp.subPos, cam.position, 0.36, gazeY);
      enforceCameraSafeShell(hp.hook1Pos, cam.position, 0.36, gazeY);
      enforceCameraSafeShell(hp.hook2Pos, cam.position, 0.36, gazeY);

      R.rigPos.copy(hp.pos);
      R.rigPrev.copy(hp.pos);
      float.group.position.copy(hp.pos);
      float.group.quaternion.copy(hp.quat);
      // Align float +Y (tail) upward along the hanging tether (+Z of hp.quat), laying flat on ground contact
      float.group.rotateX(Math.PI * 0.5);
      float.group.updateMatrixWorld(true);
      const footW = V[14].copy(float.footLocal).applyMatrix4(float.group.matrixWorld);
      const floorFoot = Math.max(
        spot.heightFn ? spot.heightFn(footW.x, footW.z) : -1e9,
        line.solidTop ? (line.solidTop(footW.x, footW.z, footW.y + 0.4) ?? -1e9) : -1e9
      );
      if (footW.y < floorFoot + 0.018) footW.y = floorFoot + 0.018;

      swivel.position.copy(hp.subPos);
      shot.position.lerpVectors(footW, hp.subPos, 0.52);
      const floorShot = Math.max(
        spot.heightFn ? spot.heightFn(shot.position.x, shot.position.z) : -1e9,
        line.solidTop ? (line.solidTop(shot.position.x, shot.position.z, shot.position.y + 0.4) ?? -1e9) : -1e9
      );
      if (shot.position.y < floorShot + 0.020) shot.position.y = floorShot + 0.020;

      leader.set(footW, hp.subPos);
      bait.position.copy(hp.hook1Pos);
      bait.quaternion.copy(hp.hook1Quat);
      bait2.position.copy(hp.hook2Pos);
      bait2.quaternion.copy(hp.hook2Quat);
      link1.set(hp.subPos, bait.position);
      link2.set(hp.subPos, bait2.position);

      const end = R.lineEnd.copy(footW);
      const changed = R.state !== R.prevLineState; R.prevLineState = R.state;
      const span = a.distanceTo(end);
      line.loadKg = null;
      // Preserve full hanging length (0.68m + float body) so resting on deck/ground yields natural line slack!
      line.length = Math.max(span, hp.hangLen + 0.06);
      line.step(dt, a, endEase.step(end, dt, changed), { time: game.time });
      R.lineOut = line.length;
      return;
    }

    float.group.updateMatrixWorld(true);
    const end = R.lineEnd.copy(float.footLocal).applyMatrix4(float.group.matrixWorld);
    const changed = R.state !== R.prevLineState; R.prevLineState = R.state;
    const span = a.distanceTo(end);
    line.loadKg = null;
    if (R.lineMode === 'load' && R.fight) {
      if (R.state === 'landing' && R.fight.tension <= 0.14) {
        line.length = span + smooth(0.14, 0.06, R.fight.tension) * 0.036;
      } else {
        line.loadKg = Math.max(0.02, R.fight.tension);
      }
    }
    else if (R.lineMode === 'set') line.length = Math.max(span, R.lineSet || span);
    else if (R.lineMode === 'fly') line.length = span * 1.02 + 0.03;
    else line.length = span + 0.02;
    line.step(dt, a, endEase.step(end, dt, changed), { time: game.time });
    R.lineOut = line.length;
  }

  function nextBiteDelay() {
    const tune = R.tune(), baitDepth = tune.diao >= tune.tiao ? depth() * 0.72 : depth();
    const realD0 = Math.max(0.18, rawDepthAt(R.floatPos.x, R.floatPos.z));
    const overD0 = Math.max(0, (R.castSetDepth || realD0) - realD0);
    const hb = taiHydroSpotBonus(R.floatPos, overD0);
    const pressure = currentPressure(game, spot.id, taiPressure);
    const rate = biteRate({ spotId: spot.id, mode: 'tai', chumActive: game.chumAt(R.floatPos), time: game.timeName, scared: game.scared, depth: baitDepth }) * rigFit(spot.id, 'tai') * hb.rateMul * taiPressureRateMul(pressure, tune, baitDepth, realD0);
    if (rate <= 0) return 9999;
    // Poisson wait, kept inside a range that stays fun
    return clamp(-Math.log(1 - Math.random()) * 60 / rate, 2.2, 45);
  }

  R.land = () => {
    R.state = 'landing';
    setContinuous({});
    R.landPos = R.fishPos.clone();
    R.landPos.y = water.heightAt(R.landPos.x, R.landPos.z, game.time) - 0.05;
    sfx.splash(0.6);
    bus.emit('landing', { pos: R.landPos.clone(), c: R.catch });
    // a fish the tackle easily out-holds is swung out whole; anything near its limit needs the net
    if (game.canSwing(R.catch)) game.swingLand(R.landPos, R.catch, () => R.finishLanding());
    else game.netScoop(R.landPos, () => R.finishLanding());
  };
  R.finishLanding = () => {
    const c = R.catch;
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    R.fight = null;
    setContinuous({});
    R.state = 'reveal';
    bus.emit('landed', c);
  };
  R.lose = (why) => {
    if (why === 'snap' || why === 'lurker' || why === 'abrasion') sfx.snap();
    if (why === 'lurker') profile.stats.lurker = (profile.stats.lurker || 0) + 1;
    if (R.fish) { const p = R.fish.group.position; fx.splash(p.x, p.z, 0.8); releaseHookedFish(game, R.fish); R.fish = null; }
    R.fight = null; R.catch = null;
    setContinuous({});
    bus.emit('result', why);
    R.reset();
  };
  R.afterReveal = () => R.reset();
  R.forceHook = () => {
    if (!['waiting', 'settling'].includes(R.state)) return;
    R.state = 'waiting';
    R.hook(pressureBoostCatch(rollBite({ spotId: spot.id, mode: 'tai', bait: profile.bait, depth: depth() }), currentPressure(game, spot.id, taiPressure)), 1, 'hei');
  };

  R.focus = () => (['settling', 'waiting'].includes(R.state) ? R.floatPos : null);
  R.baitPos = () => (['settling', 'waiting'].includes(R.state) ? R.floatPos : null);

  /* The float camera sits low on the water near the float. It tries a few angles and
     keeps the first one with a clear line of sight past reeds, pads and props. */
  const pipCam = new THREE.PerspectiveCamera(9, 1, 0.05, 400);
  const pipRay = new THREE.Raycaster();
  let pipAngle = 0, pipFor = new THREE.Vector3(1e9, 0, 0), pipCheckT = 0;
  const ANGLES = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.0, -2.0];
  function choosePipAngle(p, wy) {
    const occ = game.occluders || [];
    const target = V[1].set(p.x, wy + 0.05, p.z);
    for (const a of ANGLES) {
      const toward = V[2].subVectors(cam.position, p).setY(0).normalize().applyAxisAngle(UP, a);
      const c = V[3].set(p.x + toward.x * 1.7, wy + 0.22, p.z + toward.z * 1.7);
      if (spot.heightFn && spot.heightFn(c.x, c.z) > wy - 0.15) continue;   // not over the bank
      if (spot.clampInWater) {
        castChkTmp.set(c.x, 0, c.z);
        spot.clampInWater(castChkTmp, 0.14);
        if (Math.hypot(castChkTmp.x - c.x, castChkTmp.z - c.z) > 0.04) continue;
      }
      const dir = V[4].subVectors(target, c); const dist = dir.length(); dir.normalize();
      pipRay.set(c, dir); pipRay.far = dist - 0.06;
      if (!pipRay.intersectObjects(occ, true).length) return a;
    }
    return 0;
  }
  R.pipInfo = () => {
    if (!['settling', 'waiting', 'striking'].includes(R.state)) return null;
    const p = float.group.position;
    const meanY = Number.isFinite(water.level) ? water.level : water.heightAt(p.x, p.z, game.time);
    pipCheckT -= 1 / 30;
    if (pipFor.distanceTo(R.floatPos) > 0.3 || pipCheckT <= 0) { pipAngle = choosePipAngle(R.floatPos, meanY); pipFor.copy(R.floatPos); pipCheckT = 2; }
    const toward = V[0].subVectors(cam.position, p).setY(0).normalize().applyAxisAngle(UP, pipAngle);
    pipCam.position.set(p.x + toward.x * 1.7, meanY + 0.22, p.z + toward.z * 1.7);
    pipCam.lookAt(p.x, meanY + 0.035, p.z);
    pipCam.updateProjectionMatrix();
    return { camera: pipCam, label: 'float', hide: [rod.group, line.mesh] };
  };

  R.setGlow = (v) => float.setGlow(v);
  R.dispose = () => {
    releaseTaiLiveBait();
    R.parts.forEach((p) => scene.remove(p));
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    clearApproacher(false);
  };
  R.reset();
  return R;
}

/* ---------- 路亚 ---------- */

export function createLureMode(game) {
  const R = baseRig(game);
  const { scene, spot, fx, water } = game;
  const TK = tackleFor(spot.id, 'lure', (profile.reelPref || {})[spot.id] || null);
  const lureActionId = ((profile.gear && profile.gear.lure && profile.gear.lure.power) || 'M');
  const lureLine = lineFor('lure');
  const rodLineColor = lureLine
    ? (lureLine.breakKg >= 120 ? 0x86e8ff : lureLine.breakKg >= 80 ? 0xffd86d : lureLine.breakKg >= 40 ? 0x58d39f : lureLine.breakKg >= 20 ? 0x6ab7ff : 0xf4a7b8)
    : 0xd8e6dc;
  const reel = reelFor(buildReelSpecForTheme(TK.reel, lureActionId, { lineColor: rodLineColor }));
  const RS = rodFor('lure', TK.rod);
  const rod = createRod({ ...RS, actionId: lureActionId, reel, handle: TK.reel.kind === 'bait' ? 0.2 : 0.26 + (RS.length - 2.1) * 0.12, lineColor: rodLineColor });
  // a longer blank throws further, a stiffer one a little further with heavy lures
  const castMax = (TK.cast || 99) * (RS.length / TK.rod.length) * (0.92 + 0.08 * Math.min(1.5, rodPowerFor('lure')));
  R.tackle = TK;
  const line = createLine({ points: 44, opacity: 0.8 });
  line.heightAt = (x, z, t) => water.heightAt(x, z, t);
  const lureDef = LURES.find((l) => l.id === profile.lure) || LURES[0];
  const lure = createLure(lureDef.id);
  lure.group.scale.multiplyScalar(TK.lureScale || 1);
  scene.add(rod.group, line.mesh, lure.group);
  R.parts = [rod.group, line.mesh, lure.group];
  R.rod = rod; R.line = line; R.lure = lure; R.lureDef = lureDef;
  R.twitchRoll = 0; R.twitchYaw = 0;
  const cam = game.camera;
  R.pitch = 0.4; R.yaw = 0; R.charge = 0;
  R.lurePos = new THREE.Vector3(); R.lureVel = new THREE.Vector3();
  R.aim = new THREE.Vector3();
  /* 指哪抛哪: the shared landing reticle (built once, compiled by warmup via R.parts) */
  const AIM = castAim(game);
  R.parts.push(AIM.group);
  R.castAim = AIM;
  R.aimDist = 0; R.aimWantD = 0; R.aimKind = 'ok'; R.aimSpreadR = 1; R.castQueued = false;
  R.lineOut = 1;
  R.followers = [];
  R.tension = 0;
  R.drag = 3;
  R.lureHydro = { state: 'ready', waterSpeed: 0, speed: 0, reel: 0, falling: false, onBottom: false, twitchAge: 99, hanging: false, pullK: 0, depth: 0, pause: false };
  /* 结构区: timber, stumps, rock piles and weed beds out in the water. Close to the edge is
     where the fish are; into the middle of it is a snag. */
  const ST = createStructures(spot, { water, seed: 23 });
  scene.add(ST.group);
  R.structures = ST;
  /* the line meets the world: it lies on the bed and the banks, drapes over ledges and
     platforms, and wraps round the stumps, rocks and timber of the cover it is worked past */
  line.groundAt = spot.heightFn ? (x, z) => spot.heightFn(x, z) : null;
  line.solidTop = spotSolidTopSampler(game);
  {
    const cols = collidersFrom(ST.group);
    if (spot.wallLipCollider) cols.push(...collidersFrom(spot.wallLipCollider));
    line.colliders = cols;
  }
  line.weight = 0.00009;
  const rodLine = createRodLine(rod, game, { color: 0xd8e6dc });
  R.rodLine = rodLine;
  const endEase = endEaser(0.35);
  const hookPhys = createHookPhysics({ mode: 'lure', hangLen: 0.62, subLen: 0.12, massG: lureDef.g || 10, lureId: lureDef.id });
  const lureHydro = spotHydrology(spot.id, 0, 0);
  const lurePressure = {};
  const lureFlowVec = new THREE.Vector3();
  const tieRotTmp = new THREE.Vector3();

  /* Evaluate land-spot hydrological bonus at the lure's position:
     - coast: breaking whitewater surf band (zc(x)-15.5 < z < zc(x)-2.2 or near sea-stack rocks) -> 2× Seabass!
     - reservoir: 18~26m submerged drop-off ledge -> 1.65× Trophy ambush + quality boost!
     - stream: fast oxygenated riffle & upstream current hold -> 1.45× Trout strike bonus! */
  function lureHydroBonus(pos) {
    let rateMul = 1.0, qAdd = 0, grade = null, surfWhite = false;
    if (spot.id === 'coast') {
      const zShore = 6 + 7 * Math.sin(pos.x * 0.021) + 3.5 * Math.sin(pos.x * 0.067 + 1.2);
      const ns = ST.near(pos);
      const inSurf = (pos.z > zShore - 15.5 && pos.z < zShore - 2.2) || !!(ns && ns.edge < 4.2);
      if (inSurf) {
        rateMul = 2.0; qAdd = 12; grade = 'whitewater'; surfWhite = true;
      }
    } else if (spot.id === 'reservoir') {
      const offShore = (spot.shoreZ || 0) - pos.z;
      if (offShore >= 18.0 && offShore <= 26.5) {
        rateMul = 1.65; qAdd = 14; grade = 'ledge';
      }
    } else if (spot.id === 'stream') {
      rateMul = 1.38; qAdd = 8;
    }
    return { rateMul, qAdd, grade, surfWhite };
  }
  // trebles hang up on everything; a weedless soft plastic slides through; a popper rides over
  const SNAGGY = { minnow: 1, vib: 1.1, spinner: 0.7, softbait: 0.3, popper: 0.4, jig: 0.9 }[lureDef.id] ?? 0.8;
  function lureStructureKind(item) {
    if (!item) return 'silt';
    const ty = typeof item.type === 'string' ? item.type : '';
    if (ty === 'weeds' || item.weeds) return 'weeds';
    if (ty === 'reef' || item.reef || item.rock) return 'reef';
    if (ty === 'snag' || item.wood || item.log || item.stump || item.snag > 0.9) return 'snag';
    return 'silt';
  }
  function lureAmbushWindowMul(item = null) {
    const kind = lureStructureKind(item);
    let mul = 1.0;
    if ((R.rockHopKillT || 0) > 0 && ((R.bottomGap || 9) < 0.2 || kind === 'reef' || kind === 'snag')) mul = 1.65;
    if ((R.weedRipT || 0) > 0 && kind === 'weeds') mul = Math.max(mul, 1.65);
    return mul;
  }
  function noteLureStructureTap(kind, intensity = 0.5) {
    const k = clamp(intensity, 0.08, 1.3, 0.5);
    const tapKind = kind === 'reef' ? 'rock' : kind === 'snag' ? 'wood' : kind === 'weeds' ? 'weed' : 'silt';
    R.bottomKind = kind;
    if (kind === 'reef' || kind === 'snag') R.rockHopWindow = Math.max(R.rockHopWindow || 0, 1.4);
    if (kind === 'weeds') R.weedBrushT = Math.max(R.weedBrushT || 0, 0.55);
    R.lureNod = Math.max(R.lureNod || 0, (kind === 'silt' ? 0.05 : 0.08) + k * 0.08);
    rod.tremble = Math.max(rod.tremble || 0, (kind === 'silt' ? 0.22 : 0.42) + k * (kind === 'reef' ? 0.34 : kind === 'snag' ? 0.26 : 0.18));
    if (R.line) R.line.vib = Math.max(R.line.vib || 0, 0.006 + k * (kind === 'reef' ? 0.008 : 0.005));
    if (sfx.lureBottomTap) sfx.lureBottomTap(tapKind, k);
    if (kind === 'silt' && fx.bubbles) fx.bubbles(R.lurePos.x, R.lurePos.y, R.lurePos.z, 3 + ((k * 4) | 0));
  }
  function triggerRockHop(power = 0.55) {
    const k = clamp(power, 0.18, 1.25, 0.55);
    R.rockHopWindow = 0;
    R.rockHopKillT = Math.max(R.rockHopKillT || 0, 1.4);
    if (sfx.lureBottomTap) sfx.lureBottomTap('rock', 0.34 + k * 0.28);
    R.lureNod = Math.max(R.lureNod || 0, 0.12 + k * 0.08);
    rod.tremble = Math.max(rod.tremble || 0, 0.72 + k * 0.26);
    if (R.line) R.line.vib = Math.max(R.line.vib || 0, 0.012 + k * 0.008);
  }
  function triggerWeedRip(power = 0.6) {
    const k = clamp(power, 0.18, 1.2, 0.6);
    R.weedBrushT = 0;
    R.weedRipT = Math.max(R.weedRipT || 0, 1.05 + k * 0.35);
    R.weedGuardT = Math.max(R.weedGuardT || 0, 0.75 + k * 0.25);
    if (sfx.lureBottomTap) sfx.lureBottomTap('weed', 0.78 + k * 0.32);
    R.lureNod = Math.max(R.lureNod || 0, 0.18 + k * 0.10);
    rod.tremble = Math.max(rod.tremble || 0, 0.58 + k * 0.22);
    if (R.line) R.line.vib = Math.max(R.line.vib || 0, 0.014 + k * 0.006);
    if ((R.depth || 0) < 0.75) water.addRipple(R.lurePos.x, R.lurePos.z, 0.18 + k * 0.12);
    R.nextFollow = Math.min(R.nextFollow || 9, rand(0.18, 0.55));
  }
  /* 水滴轮炸线. A baitcaster's spool keeps turning after the lure has stopped pulling line,
     so a cast that is too hard for the lure's weight turns into a bird's nest. The spool
     overruns mid-flight, the lure drops short on a slack line, and nothing will reel again
     until the tangle is picked out — which is a data-quality job: review a card to unpick it.
     A right call clears one strand; a wrong one pulls another loop free and makes it worse. */
  R.isBait = TK.reel && TK.reel.kind === 'bait';
  R.backlash = 0;              // strands left in the nest; 0 = clean
  R.overrun = 0;               // how far the spool has run past the lure, at the moment of the cast

  function butt() {
    return holdBase(cam, game.camYaw, rod.kind, V[13], { lead: R.fight ? R.fight.close || 0 : 0 });
  }

  /* how badly this cast will overrun: power against what the lure weighs. A 5 g soft plastic
     thrown at full power on a baitcaster's light brake setting is a nest; a 14 g VIB is not. */
  R.castRisk = (charge) => {
    if (!R.isBait) return 0;
    // a baitcaster with its brakes set is happy with 12 g and up; below that a hard cast can
    // overrun. Only the last third of the power bar is risky: a smooth half-power cast is safe.
    const w = (lureDef.g || 7) / 14;                 // 1.0 = the reel's sweet spot
    const light = clamp((1.0 - w) * 1.15, 0, 0.75);   // 5 g ≈ 0.74, 7 g ≈ 0.58, 12 g ≈ 0.16
    return clamp((charge - 0.6) / 0.4, 0, 1) * light;
  };

  /* While the bail is being flipped, the cranking hand is at the wire, not at the knob: it
     lets go, lays two fingers on the bail, pushes it over, and goes back. Everything else about
     the arms stays as it is (holdsFor), so only that one hold changes. */
  R.armsCustom = (arms, camera) => {
    // only while the rod is being loaded and the hand is really at the wire
    if (R.state !== 'ready' || !R.bailHand || R.isBait || !rod.reel || !rod.reel.bailPoint) return false;
    const holds = holdsFor(rod, rod.kind || 'spin', arms.body, {});
    const bh = holds.bailHold && holds.bailHold();
    if (!bh) return false;
    holds.left = bh;
    arms.solve(camera, game.camYaw, holds, game.time);
    return true;
  };

  R.reset = () => {
    R.headDir = null; R.headPitch = 0; R.mouthPos = null; R.roll = 0; R.rollSide = 0; R.lureHead = null;
    R._fwRef = null; R._breachId = 0; R._lureBreachId = 0; R._lureReentryId = 0;
    R.state = 'ready'; R.charge = 0; R.lineOut = 0.62; R.obsLift = 0; R.hydroDragMul = 1; R.wobEff = 0;
    R.bailK = 0; R.bailT = 0; R.bailHand = false; R.thumbK = 0; R.fromLetOut = false; R.bailOpen = false;
    R.castQueued = false;
    R.followers.forEach((f) => { releaseHookedFish(game, f.model); });
    R.followers = [];
    if (R.pendingModel) { releaseHookedFish(game, R.pendingModel); R.pendingModel = null; }
    if (reel.clutchDrive && R.isBait) reel.clutchDrive(0);
    reel.setBail(false);
    R.pendingBite = null; R.lureNod = 0; R.linePullKg = 0; R.tension = 0;
    R.twitchRoll = 0; R.twitchYaw = 0; R._rmbConsumed = false;
    R.minnowPhase = 0; R.minnowRollAmp = 0; R.minnowYawAmp = 0; R.minnowPitchAdd = 0;
    R.vibPhase = 0; R.vibAmp = 0;
    R.backlash = 0; R.overrun = 0; R.nestT = 0; R.nestSplash = false;
    R.bottomGap = 9; R.bottomTapCd = 0; R.bottomKind = 'silt';
    R.rockHopWindow = 0; R.rockHopKillT = 0;
    R.weedBrushT = 0; R.weedRipT = 0; R.weedGuardT = 0;
    if (reel.setNest) reel.setNest(0);
    hookPhys.reset(rod.tipPos.lengthSq() > 0.01 ? rod.tipPos : null);
    bus.emit('hint', 'lureReady');
  };

  /* 挂底: the lure is hung in cover. The line goes tight and the rod bends; pulling steadily
     (hold) or popping the rod (right click) may free it, slack (F) lets it fall back out the
     way it came. Pull too hard for too long and the line parts at the knot: the lure is lost. */
  R.snag = (item) => {
    R.state = 'snag'; R.snagT = 0; R.snagItem = item; R.snagLoad = 0;
    R.followers.forEach((f) => { f.leaving = true; }); 
    sfx.tick(); fightSfx.gulp && fightSfx.gulp();
    bus.emit('hint', 'lureSnag');
    bus.emit('toast', 'snag');
  };
  R.unsnag = (freed) => {
    if (freed) { sfx.click(); bus.emit('toast', 'snagFree'); R.state = 'retrieve'; R.depth = Math.max(0, (R.depth || 0) - 0.2); bus.emit('hint', 'lureRetrieve'); return; }
    sfx.snap(); bus.emit('toast', 'snagLost'); R.reset();
  };

  /* Picking the nest out. Each correct call on the review card clears a strand; a wrong one
     pulls a loop free and adds one. When the last strand is out the spool runs free again and
     the lure is reeled back in to a fresh cast. */
  R.untangle = (right) => {
    R.backlash = right ? R.backlash - 1 : Math.min(R.backlash + 1, 6);
    if (R.backlash > 0) return R.backlash;
    // clear: the spool frees up with a click, and the slack has to be wound back
    sfx.click();
    if (reel.setNest) reel.setNest(0);
    reel.setBail(false);
    R.nestSplash = false;
    R.state = 'retrieve';
    R.depth = 0;
    R.lurePos.y = water.heightAt(R.lurePos.x, R.lurePos.z, game.time);
    R.nextFollow = rand(1.5, 4);
    bus.emit('toast', 'untangled');
    bus.emit('hint', 'lureRetrieve');
    return 0;
  };

  R.update = (dt, inp) => {
    R.t += dt;
    if (R.state !== 'ready') { R.bailHand = false; R.bailT = 0; R.castQueued = false; AIM.hide(); }
    if (R.rod) R.rod.tremble = 0;
    if (R.line) R.line.vib = 0;
    // Track direct Right-Click (`game.input.rightPressed`) alongside `inp.rightPressed` so twitching
    // works crisply even while holding Left-Click (`inp.down`) to reel or gently moving the cursor!
    const gi = game.input;
    const canRmb = !game.uiBlock && !game.photo;
    if (gi && gi.rightPressed && canRmb) {
      R._rmbDownAt = R.t;
      R._rmbMoved = 0;
      R._rmbConsumed = false;
    }
    if (gi && gi.right) {
      R._rmbMoved = (R._rmbMoved || 0) + Math.abs(inp.dx || 0) + Math.abs(inp.dy || 0);
    }
    const instantRmb = !!(gi && gi.rightPressed && canRmb);
    const keyTwitchNow = !!(gi && gi.keyRightPressed && canRmb);
    let twitchTriggered = false;
    if (R.state === 'retrieve' && !R.bailOpen) {
      if (keyTwitchNow || (instantRmb && inp.down)) {
        twitchTriggered = true;
        R._rmbConsumed = true;
      } else if (!R._rmbConsumed && (inp.rightPressed || (gi && gi.rightReleased && canRmb && (R.t - (R._rmbDownAt ?? -9)) < 0.45 && (R._rmbMoved || 0) <= 18))) {
        twitchTriggered = true;
        R._rmbConsumed = true;
      }
    }
    if (gi && gi.rightReleased && !(inp && inp.rightPressed)) {
      R._rmbConsumed = false;
    }
    R.bottomTapCd = Math.max(0, (R.bottomTapCd || 0) - dt);
    R.rockHopWindow = Math.max(0, (R.rockHopWindow || 0) - dt);
    R.rockHopKillT = Math.max(0, (R.rockHopKillT || 0) - dt);
    R.weedBrushT = Math.max(0, (R.weedBrushT || 0) - dt);
    R.weedRipT = Math.max(0, (R.weedRipT || 0) - dt);
    R.weedGuardT = Math.max(0, (R.weedGuardT || 0) - dt);
    spotHydrology(spot.id, 0, game.time, lureHydro);
    let curFx = lureHydro.currentX, curFz = lureHydro.currentZ;
    if (spot.flowAt && (R.state === 'retrieve' || R.state === 'bite')) {
      const sf = spot.flowAt(R.lurePos.x, R.lurePos.z);
      curFx = sf.x * 0.82;
      curFz = sf.y * 0.82;
    }
    lureFlowVec.set(curFx, 0, curFz);
    line.current = lureFlowVec;
    R.curFx = curFx; R.curFz = curFz;

    const b = butt();
    let pitchT = 0.35;
    const lineKg = lineFor('lure').breakKg;
    if (game.dragFrac) {
      R.drag = clamp(lineKg * game.dragFrac(), lineKg * 0.15, lineKg * 0.90);
    } else {
      R.drag = clamp(R.drag + inp.dragDelta * lineKg * 0.05, lineKg * 0.15, lineKg * 0.95);
    }
    if (R.state === 'ready') {
      const gazeYaw = game.camYaw + (game.lookYaw || 0);
      const lookingAround = Math.abs(game.lookYaw || 0) > 0.48 || (game.lookPitch || 0) < -0.26;
      const maxR = Math.min(spot.cast.maxDist ? spot.cast.maxDist * (RS.length / TK.rod.length) : 99, castMax);
      const minR = Math.min(5, maxR);
      // zero-GC cursor raycast (game.waterHit allocates a Vector3 per call)
      const hit = AIM.waterHit(inp.nx, inp.ny);
      let aimKind = 'ok';
      if (!lookingAround || inp.down) {
        /* 指哪抛哪: the cursor's water point IS the landing spot, clamped to the rod's reach.
           Past maxRange (or above the horizon) it locks onto the boundary along the cursor ray. */
        let dx, dz, rawD;
        if (hit) { dx = hit.x - cam.position.x; dz = hit.z - cam.position.z; rawD = Math.hypot(dx, dz); }
        else { dx = AIM.rayDirX; dz = AIM.rayDirZ; rawD = 1e9; }
        const hl = Math.hypot(dx, dz) || 1;
        const dist = clamp(rawD, minR, maxR);
        if (rawD > maxR + 0.05) aimKind = 'max';
        R.aimWantD = dist;               // the range asked for, before the bank pulls it in
        R.aim.set(cam.position.x + dx / hl * dist, 0, cam.position.z + dz / hl * dist);
        constrainCastPoint(spot, water, game.time, cam.position, R.aim, 0.35);
        const aimDir = V[6].subVectors(R.aim, cam.position);
        if (Math.hypot(aimDir.x, aimDir.z) > 0.2) R.yaw = damp(R.yaw, Math.atan2(-aimDir.x, -aimDir.z), 10, dt);
      } else {
        R.yaw = damp(R.yaw, gazeYaw + clamp(inp.nx * 0.36, -0.36, 0.36), 9, dt);
        // looking around / keyboard: keep the last range, laid out where the rod points
        const d0 = R.aimWantD > 0 ? clamp(R.aimWantD, minR, maxR) : clamp(maxR * 0.6, minR, maxR);
        const fdir = yawDir(R.yaw, 0, V[1]);
        R.aim.set(cam.position.x + fdir.x * d0, 0, cam.position.z + fdir.z * d0);
        constrainCastPoint(spot, water, game.time, cam.position, R.aim, 0.35);
      }
      R.aimDist = Math.hypot(R.aim.x - cam.position.x, R.aim.z - cam.position.z);
      if (inp.down) R.charge = clamp(R.charge + dt / 1.1, 0, 1);
      // Idle ready follows downward look so lowering the rod lays the lure naturally onto the dock/rock/walkway!
      const idlePitch = clamp(0.28 + (game.lookPitch || 0) * 0.72 + (inp.ny || 0) * 0.14, -0.54, 0.48);
      pitchT = R.charge > 0.01 ? 0.3 + Math.pow(R.charge, 0.45) * 1.05 : idlePitch;
      R.lineOut = 0.62;
      /* The bail is flipped by a hand, not by the cast. While the rod is being loaded, the
         cranking hand leaves the knob, lays two fingers on the wire and pushes it over; the
         bail turns exactly as far as that hand has pushed it (reel.bailDrive), and the line is
         only free when the hand has finished. The same hand closes it again on the first turn
         of the crank. Nothing here moves the bail on its own. */
      /* A baitcaster has no bail: the thumb does the work. As the rod loads, the thumb presses
         the clutch bar down into free spool (the bar goes exactly as far as the thumb pushes
         it), and during the cast it stays feathered on the spool. `R.thumbK` is how hard it is
         pressing; body_slimshi drops the thumb's target onto the spool by that much. */
      if (R.isBait && reel.clutchDrive) {
        R.thumbK = R.thumbK == null ? 0 : R.thumbK;
        const want = R.charge > 0.05 ? 1 : 0;
        R.thumbK += clamp(want - R.thumbK, -dt / 0.22, dt / 0.22);
        reel.clutchDrive(R.thumbK);
        if ((R.thumbK > 0.9) !== !!reel.bailOpen) reel.setBail(R.thumbK > 0.9);
      }
      if (!R.isBait && reel.bailDrive) {
        R.bailK = R.bailK == null ? 0 : R.bailK;
        // the hand reaches for the wire as soon as the rod starts to load, pushes it over in
        // about a third of a second, and stays a moment before going back to the knob
        const reach = R.charge > 0.05;
        R.bailT = reach ? Math.min(1.2, (R.bailT || 0) + dt) : 0;
        // it only moves once the fingers are there (the hand takes ~0.12 s to arrive)
        const want = reach && R.bailT > 0.12 ? 1 : 0;
        R.bailK += clamp(want - R.bailK, -dt / 0.3, dt / 0.3);
        reel.bailDrive(R.bailK);
        R.bailHand = reach && R.bailT < (R.bailK >= 1 ? 1.0 : 1.2);
        if ((R.bailK > 0.995) !== !!reel.bailOpen) reel.setBail(R.bailK > 0.995);
      }
      /* Charge no longer shortens the cast: it tightens the scatter around the aimed spot (the
         outer ring closes in) — and loading a baitcaster into its last third still risks a nest. */
      const spreadR = aimSpread(R.aimDist, R.charge);
      R.aimSpreadR = spreadR;
      const riskNow = R.castRisk(R.charge);
      R.aimKind = riskNow > 0.02 ? 'risk' : aimKind === 'max' ? 'max' : R.charge > 0.92 ? 'tight' : 'ok';
      AIM.show(R.aim, spreadR, R.aimKind, R.charge > 0.02 ? rod.tipPos : null, 2 + R.aimDist * 0.18);
      /* A spinning reel's line is only free once the hand has flipped the bail. A quick flick
         released before that is not swallowed: it is buffered and fires the moment the bail is over. */
      const bailReady = R.isBait || !reel.bailDrive || R.bailK >= 0.995;
      if (inp.pressed) R.castQueued = false;
      if (inp.released && R.charge > 0.08 && !bailReady) R.castQueued = true;
      if ((inp.released || R.castQueued) && !inp.down && R.charge > 0.08 && bailReady) {
        R.castQueued = false;
        R.state = 'casting'; R.castT = 0;
        AIM.hide();
        R.castTarget = R.aim.clone();
        scatterInto(R.castTarget, spreadR);
        {
          // the scatter never carries a cast past the rod's reach
          const sx = R.castTarget.x - cam.position.x, sz = R.castTarget.z - cam.position.z, sd = Math.hypot(sx, sz);
          if (sd > maxR) { R.castTarget.x = cam.position.x + sx / sd * maxR; R.castTarget.z = cam.position.z + sz / sd * maxR; }
        }
        R.castTarget.y = 0;
        constrainCastPoint(spot, water, game.time, cam.position, R.castTarget, 0.35);
        const effDist = cam.position.distanceTo(R.castTarget);
        R.castFrom = rod.tipPos.clone();
        R.castDur = 0.52 + effDist / 26;
        if (R.isBait) { R.thumbK = 1; if (reel.clutchDrive) reel.clutchDrive(1); }
        reel.setBail(true);                       // already swung over by the hand, above
        sfx.whoosh(0.5 + R.charge * 0.5);
        fightSfx.zip(R.castDur);
        bus.emit('cast-release', { power: R.charge, mode: 'lure' });
        bus.emit('hint', '');
        // the thumb comes off the spool: everything that is going to go wrong goes wrong here
        const risk = R.castRisk(R.charge);
        if (risk > 0.02 && Math.random() < risk) {
          R.overrun = clamp(risk, 0.25, 1);
          R.backlash = 1 + Math.round(risk * 3);
          R.backlash0 = R.backlash;
          R.nestAt = 0.28 + Math.random() * 0.22;    // the spool runs ahead of the lure here
          bus.emit('toast', 'backlash');
        }
      }
    } else if (R.state === 'casting') {
      R.castT += dt;
      // the forward stroke: a hard stop, then the tip rebounds past it and settles — the
      // recoil is what sells a cast
      pitchT = R.castT < 0.09 ? 1.42 : R.castT < 0.2 ? -0.14 : R.castT < 0.3 ? 0.24 : 0.15;
      const u = clamp((R.castT - 0.1) / R.castDur);
      if (R.castT < 0.1) {
        // the forward stroke: the lure still hangs under the tip and is carried round with it;
        // the flight starts from wherever the stroke has brought it
        R.lurePos.copy(rod.tipPos).y -= 0.25; R.castFrom.copy(R.lurePos);
        R.lineOut = 0.25;
      } else {
        const p = V[4].lerpVectors(R.castFrom, R.castTarget, u);
        p.y = lerp(R.castFrom.y, 0, u) + Math.sin(Math.PI * u) * (2 + R.castFrom.distanceTo(R.castTarget) * 0.18);
        R.lurePos.copy(p);
        // line peels off the spool as fast as the lure takes it, with the belly the air puts in it
        R.lineOut = Math.max(R.lineOut, rod.tipPos.distanceTo(p) * (1 + 0.04 * Math.sin(Math.PI * u)) + 0.3 * u);
        reel.turn(0, dt);
        // the thumb rides the spool through the cast, feathering it, and comes off as the lure
        // settles — which is also when the clutch bar springs back up
        if (R.isBait && reel.clutchDrive) {
          R.thumbK = Math.max(0, (R.thumbK == null ? 1 : R.thumbK) - (u > 0.85 ? dt / 0.2 : 0));
          reel.clutchDrive(R.thumbK);
          if (R.thumbK <= 0.9 && reel.bailOpen) reel.setBail(false);
        }
      }
      // the spool overruns: the lure is checked hard, the line balloons off the spool and the
      // lure drops on a slack line instead of flying on
      if (R.backlash && u >= (R.nestAt || 0.35)) {
        R.state = 'nested';
        R.nestT = 0;
        if (spot.clampInWater) spot.clampInWater(R.lurePos, 0.25);
        sfx.wrong();
        sfx.tick();
        setContinuous({ reel: 0 });
        const wy0 = water.heightAt(R.lurePos.x, R.lurePos.z, game.time);
        R.nestFall = Math.max(0.4, R.lurePos.y - wy0);
        bus.emit('hint', 'lureNested');
        return;
      }
      if (u >= 1) {
        R.state = 'retrieve';
        if (spot.clampInWater) spot.clampInWater(R.lurePos, 0.28);
        R.lurePos.y = water.heightAt(R.lurePos.x, R.lurePos.z, game.time);
        hookPhys.reset();
        // Scale cast-landing splash & plop by lure weight (5g softbait, 7-14g minnow/VIB -> 0.75-1.35, 40g jig -> 1.65-2.05) & impact speed
        const lureMassG = lureDef.g || 9;
        const castHoriz = R.castFrom.distanceTo(R.castTarget);
        const lureImpactV = clamp(4.2 + castHoriz / Math.max(0.45, R.castDur) * 0.42 + R.charge * 3.8, 4.5, 16.5);
        const rawEntryScale = fx.baitEntry
          ? fx.baitEntry(R.lurePos.x, R.lurePos.z, { massG: lureMassG, speed: lureImpactV })
          : clamp(0.55 + Math.sqrt(lureMassG) * 0.22, 0.65, 2.05);
        if (!fx.baitEntry) fx.splash(R.lurePos.x, R.lurePos.z, rawEntryScale);
        sfx.waterEntry({ weightG: lureMassG, pan: panFromWorld(game, R.lurePos.x, R.lurePos.z), kind: 'lure' });
        // the bail stays over until the handle is turned: that is what trips it shut on a
        // spinning reel, and it is the hand on the crank that does the turning
        if (R.isBait) { R.thumbK = 0; if (reel.clutchDrive) reel.clutchDrive(0); }
        if (!(reel.bailDrive && !R.isBait)) reel.setBail(false);
        R.nextFollow = rand(1.5, 4);
        R.depth = 0;
        bus.emit('hint', 'lureRetrieve');
        // where it landed against cover & hydrological ledges/surf is the whole skill of a lure cast
        const ns = ST.near(R.lurePos);
        const lhb = lureHydroBonus(R.lurePos);
        if (ns && ns.edge < -0.3 && Math.random() < ns.item.snag * SNAGGY) { R.snag(ns.item); bus.emit('cast-grade', 'inside'); }
        else if (ns && ns.edge < 1.6) { bus.emit('cast-grade', 'edge'); R.nextFollow = Math.min(R.nextFollow, rand(0.6, 1.6)); }
        else if (lhb.grade) { bus.emit('cast-grade', lhb.grade); R.nextFollow = Math.min(R.nextFollow, rand(0.5, 1.35)); }
      }
    } else if (R.state === 'snag') {
      R.snagT += dt;
      pitchT = inp.down ? 0.55 : 0.2;
      // holding loads the line; a sharp pop (right click) is the classic way to free a hook
      R.snagLoad = clamp(R.snagLoad + (inp.down ? 0.55 : -0.8) * dt, 0, 1.4);
      R.tension = 0.35 + R.snagLoad * 2.4;
      if (R.line) R.line.vib = Math.max(R.line.vib || 0, R.snagLoad * 0.5);
      setContinuous({ creak: R.snagLoad * 0.6, sing: R.snagLoad * 0.5 });
      if (inp.rightPressed || instantRmb) {
        if (R.snagItem && R.snagItem.weeds) triggerWeedRip(0.8);
        else sfx.whoosh(0.3);
        if (Math.random() < 0.28 + (R.snagItem && R.snagItem.weeds ? 0.42 : 0)) return R.unsnag(true);
      }
      if (inp.letOut && R.snagT > 0.4 && Math.random() < dt * 0.6) return R.unsnag(true);
      if (inp.down && R.snagLoad > 0.6 && Math.random() < dt * 0.35) return R.unsnag(true);
      if (R.snagLoad > 1.25) return R.unsnag(false);
    } else if (R.state === 'nested') {
      R.nestT += dt;
      pitchT = 0.1;
      // the lure falls on a slack, knotted line and lands close in; the spool is jammed
      const wyN = water.heightAt(R.lurePos.x, R.lurePos.z, game.time);
      if (R.lurePos.y > wyN + 0.01) {
        R.lurePos.y = Math.max(wyN, R.lurePos.y - 6.5 * dt * dt * 60 * 0.016);
        R.lurePos.y -= 1.8 * dt;
      } else if (!R.nestSplash) {
        R.nestSplash = true;
        fx.splash(R.lurePos.x, R.lurePos.z, 0.22);
        sfx.plop(0.1);
      }
      // the tangle sits on the spool like a nest of line: the reel turns but nothing comes in
      reel.turn(0, dt);
      if (reel.setNest) reel.setNest(Math.min(1, R.nestT * 3) * clamp(R.backlash / Math.max(1, R.backlash0 || 1), 0.25, 1));
      if (inp.pressed) {
        // clicking the jam opens the review desk: picking the card out is the same job
        if (game.ui && game.ui.review) {
          const zh = profile.settings.lang !== 'en';
          game.ui.review(null, (res) => R.untangle(res && res.right), {
            title: zh ? `解线 · 还剩 ${R.backlash} 股` : `Unpick the nest · ${R.backlash} strands left`,
            note: zh ? '炸线就是一团没质检过的数据：判对一张卡解开一股，判错再缠上一股。' : 'A bird\'s nest is a tangle of unchecked data: each right call frees a strand, each wrong one knots another.'
          });
        }
      }
      R.lineOut = Math.max(1, rod.tipPos.distanceTo(R.lurePos) + 0.6);
    } else if (R.state === 'retrieve' || R.state === 'bite') {
      pitchT = 0.12;
      const tip = rod.tipPos;
      const toTip = V[5].subVectors(tip, R.lurePos); toTip.y = 0;
      const horiz = toTip.length();
      toTip.normalize();
      // letting line out: bail open, the lure falls on a slack line and drifts with the water;
      // turning the handle closes the bail again with a click
      const wasOpen = R.bailOpen;
      R.bailOpen = !!inp.letOut && R.state === 'retrieve';
      if (R.bailOpen && !wasOpen) {
        R.fromLetOut = true;
        reel.setBail(true);
        sfx.click();
        bus.emit('hint', 'lureLetOut');
      } else if (!R.bailOpen && wasOpen) {
        bus.emit('hint', 'lureRetrieve');
      }
      if (R.bailOpen) {
        if (!R.isBait && reel.bailDrive) {
          R.bailK = Math.min(1, (R.bailK || 0) + dt / 0.08);
          reel.bailDrive(R.bailK);
        } else if (R.isBait && reel.clutchDrive) {
          R.thumbK = Math.min(1, (R.thumbK || 0) + dt / 0.08);
          reel.clutchDrive(R.thumbK);
        }
        reel.turn(0, dt);
        const bottom0 = Math.max(0.18, spot.depthAt(R.lurePos.x, R.lurePos.z));
        const sinkRate = lureDef.id === 'popper' ? 0 : lureDef.id === 'minnow' ? 0.12 : Math.max(0.25, lureDef.sink * 1.4);
        const before = R.depth;
        R.depth = Math.min(bottom0 - 0.04, R.depth + sinkRate * dt);
        // the falling lure wobbles and swings back a little toward the rod on its line
        R.lureVel.x = damp(R.lureVel.x, 0, 2.5, dt); R.lureVel.z = damp(R.lureVel.z, 0, 2.5, dt);
        if (spot.flowAt) { const f = spot.flowAt(R.lurePos.x, R.lurePos.z); R.lurePos.x += f.x * dt * 0.8; R.lurePos.z += f.y * dt * 0.8; }
        R.lurePos.addScaledVector(R.lureVel, dt);
        if (spot.clampInWater) spot.clampInWater(R.lurePos, 0.22);
        const bottomNow = Math.max(0.18, spot.depthAt(R.lurePos.x, R.lurePos.z));
        R.depth = Math.min(R.depth, bottomNow - 0.04);
        const paid = Math.max(0, R.depth - before) + Math.hypot(R.lureVel.x, R.lureVel.z) * dt;
        if (reel.payOut) reel.payOut(paid);
        setContinuous({ reel: 0, creak: 0, cut: 0, gear: game.reelGear });
        if (paid > 0.001 && Math.random() < dt * 6) fightSfx.zip(0.08);
        if (before < bottom0 - 0.06 && R.depth >= bottom0 - 0.05) {
          // touchdown: the line goes slack, a puff of silt
          bus.emit('cast-grade', 'bottom'); sfx.tick();
          fx.bubbles(R.lurePos.x, water.heightAt(R.lurePos.x, R.lurePos.z, game.time) - R.depth, R.lurePos.z, 6);
        }
        R.falling = R.depth < bottom0 - 0.06 && sinkRate > 0;
        const wy0 = water.heightAt(R.lurePos.x, R.lurePos.z, game.time);
        R.lurePos.y = wy0 - R.depth - 0.02;
        R.lineOut = Math.max(R.lineOut + paid, rod.tipPos.distanceTo(R.lurePos) * 1.002);
        pitchT = 0.3;
        followers(dt);
        return finishLure(dt, inp, b, pitchT);
      }
      R.falling = false;
      const reeling = inp.down ? 1 : 0;
      // the crank trips the bail shut (or releasing F smoothly closes the bail / pops up the thumb bar with a click)
      if (!R.isBait && reel.bailDrive && (R.bailK > 0 || R.fromLetOut) && !R.bailOpen) {
        if (reeling || R.fromLetOut) R.bailK = Math.max(0, (R.bailK || 0) - dt / (reeling ? 0.11 : 0.14));
        reel.bailDrive(R.bailK);
        if (R.bailK <= 0) {
          R.fromLetOut = false;
          if (reel.bailOpen) { reel.setBail(false); sfx.click(); }
        } else {
          reel.setBail(true);
        }
      } else if (R.isBait && (R.thumbK > 0 || R.fromLetOut || reel.bailOpen) && !R.bailOpen) {
        if (reel.bailOpen) { reel.setBail(false); sfx.click(); }
        R.thumbK = reeling ? 0 : Math.max(0, (R.thumbK || 0) - dt / 0.11);
        if (reel.clutchDrive) reel.clutchDrive(R.thumbK);
        if (R.thumbK <= 0) R.fromLetOut = false;
      }
      const speed = reeling * 0.85 * (inp.gearMul || 1);
      // the first turns of the handle only take up the slack the cast left; the lure moves once
      // the line is tight
      const spanL = rod.tipPos.distanceTo(R.lurePos);
      const pullK = clamp(1 - Math.max(0, R.lineOut - spanL - 0.01) / 0.16, 0, 1);
      R.lureVel.x = damp(R.lureVel.x, toTip.x * speed * pullK, 4, dt);
      R.lureVel.z = damp(R.lureVel.z, toTip.z * speed * pullK, 4, dt);
      if (twitchTriggered) {
        const bottomGapNow = Number.isFinite(R.bottomGap) ? R.bottomGap : 9;
        if ((R.rockHopWindow || 0) > 0 && bottomGapNow < 0.26 && (R.bottomKind === 'reef' || R.bottomKind === 'snag' || (R.depth || 0) > 0.55)) {
          triggerRockHop(0.48 + clamp((0.26 - bottomGapNow) * 2.8, 0, 0.45));
        }
        if ((R.weedBrushT || 0) > 0 || (R.bottomKind === 'weeds' && bottomGapNow < 0.24)) {
          triggerWeedRip(0.50 + clamp((0.24 - bottomGapNow) * 2.4, 0, 0.35));
        }
        // Crisp 3D dart + lateral body-roll impulse: minnows slash wider side-to-side like a jerkbait,
        // while the other lure bodies keep a shorter kick.
        R.twitchSide = R.twitchSide ? -R.twitchSide : (Math.random() < 0.5 ? -1 : 1);
        const twRoll = lureDef.id === 'minnow' ? 0.42 : 1.15;
        const twYaw = lureDef.id === 'minnow' ? 0.49 : 0.62;
        const twFwd = lureDef.id === 'minnow' ? 1.05 : 1.45;
        const twSide = lureDef.id === 'minnow' ? 1.34 : 0.92;
        R.twitchRoll = R.twitchSide * twRoll;
        R.twitchYaw = R.twitchSide * twYaw;
        const side = yawRight(Math.atan2(-toTip.x, -toTip.z), V[6]).multiplyScalar(R.twitchSide);
        R.lureVel.addScaledVector(toTip, twFwd).addScaledVector(side, twSide);
        R.lastTwitch = R.t;
        pitchT = -0.05;
        sfx.tick();
        const entTw = lineEntry(line, water, game.time);
        if (rod.exciteTip) rod.exciteTip(0.42, rod.tipFreqHz || 6.8);
        if (lureDef.id === 'popper') {
          // Topwater popper: speed-scaled chug ring (0.55–1.35) + forward water droplets
          const popTwSpd = Math.hypot(R.lureVel.x, R.lureVel.z);
          if (water.emitWake) water.emitWake(R.lurePos.x, R.lurePos.z, R.lureVel.x, R.lureVel.z, clamp(0.42 + popTwSpd * 0.28, 0.42, 1.18));
          if (water.emitPop) water.emitPop(R.lurePos.x + toTip.x * 0.05, R.lurePos.z + toTip.z * 0.05, clamp(0.14 + popTwSpd * 0.05, 0.14, 0.26));
          water.addRipple(R.lurePos.x, R.lurePos.z, clamp(0.48 + popTwSpd * 0.42, 0.52, 1.42));
          const wyPop = water.heightAt(R.lurePos.x, R.lurePos.z, game.time);
          const baseAng = Math.atan2(toTip.z, toTip.x);
          for (let k = 0; k < 5; k++) {
            const ang = baseAng + (k - 2) * 0.16 + rand(-0.08, 0.08);
            const sp = 0.95 + Math.random() * 0.55;
            fx.normal.spawn(R.lurePos.x + toTip.x * 0.04, wyPop + 0.012, R.lurePos.z + toTip.z * 0.04, {
              life: 0.28 + Math.random() * 0.16,
              vx: Math.cos(ang) * sp,
              vy: 0.68 + Math.random() * 0.45,
              vz: Math.sin(ang) * sp,
              grav: 9.8, drag: 0.9,
              size: 0.006 + Math.random() * 0.003,
              alpha: 0.78,
              color: [0.88, 0.94, 0.97],
              water: 'above'
            });
          }
          if (entTw && Math.hypot(entTw.x - R.lurePos.x, entTw.z - R.lurePos.z) > 0.35) {
            water.addRipple(entTw.x, entTw.z, clamp(0.24 + popTwSpd * 0.22, 0.24, 0.85));
          }
          sfx.plop(clamp(0.18 + popTwSpd * 0.14, 0.18, 0.55));
        } else {
          const twSpd = Math.hypot(R.lureVel.x, R.lureVel.z);
          if (entTw) {
            if (fx.lineSlice) fx.lineSlice(entTw.x, entTw.z, toTip.x * twSpd * 0.85, toTip.z * twSpd * 0.85, 0.55);
            else water.addRipple(entTw.x, entTw.z, clamp(0.24 + twSpd * 0.35, 0.24, 1.15));
          }
          const curDep = R.depth || 0;
          if (curDep < 0.28) {
            const subK = 1 - curDep / 0.28;
            water.addRipple(R.lurePos.x, R.lurePos.z, clamp((0.20 + twSpd * 0.28) * (0.5 + 0.5 * subK), 0.18, 0.92));
            const wySub = water.heightAt(R.lurePos.x, R.lurePos.z, game.time);
            for (let k = 0; k < 3; k++) {
              const a = Math.random() * Math.PI * 2;
              fx.normal.spawn(R.lurePos.x + Math.cos(a) * 0.03, wySub + 0.004, R.lurePos.z + Math.sin(a) * 0.03, {
                life: 0.38 + Math.random() * 0.22,
                vx: -Math.sin(a) * 0.12 * R.twitchSide,
                vy: 0,
                vz: Math.cos(a) * 0.12 * R.twitchSide,
                grav: 0, drag: 2.6,
                size: 0.014 + Math.random() * 0.008,
                grow: 1.2,
                alpha: 0.13 * subK,
                color: [0.85, 0.92, 0.96],
                water: 'film'
              });
            }
          }
        }
      }
      // Apply real stream current & 6.8s coastal tidal surge push-pull to the lure!
      R.lurePos.x += curFx * dt * 0.62;
      R.lurePos.z += curFz * dt * 0.62;
      R.lurePos.addScaledVector(R.lureVel, dt);
      if (spot.clampInWater) {
        const preX = R.lurePos.x, preZ = R.lurePos.z;
        spot.clampInWater(R.lurePos, 0.22);
        if (Math.hypot(R.lurePos.x - preX, R.lurePos.z - preZ) > 0.005) {
          R.lureVel.multiplyScalar(0.45);
        }
      }
      reel.turn(reeling * 14 * (inp.gearMul || 1), dt, { gear: inp.gear || game.reelGear || 3, dragOut: 0 });
      // Relative speed through flowing water: retrieving upstream in `stream` doubles water drag & minnow vibe!
      const relVx = R.lureVel.x - curFx, relVz = R.lureVel.z - curFz;
      const vRel = Math.hypot(relVx, relVz);
      const vmag = Math.hypot(R.lureVel.x, R.lureVel.z);
      const upstreamDot = (vmag > 0.05 && Math.hypot(curFx, curFz) > 0.08)
        ? -(R.lureVel.x * curFx + R.lureVel.z * curFz) / (vmag * Math.hypot(curFx, curFz))
        : 0;
      R.hydroDragMul = lureHydro.dragMul * (1 + Math.max(0, upstreamDot) * 0.65);
      R.wobEff = spot.id === 'stream' ? Math.max(vmag, vRel * 1.18) : Math.max(vmag, vRel * 0.85);
      if (spot.id === 'coast' && Math.abs(curFz) > 0.22) {
        rod.tremble = Math.max(rod.tremble || 0, Math.abs(curFz) * 0.42);
      }
      // Track 3D line water-entry velocity & lure surface wake across 0.18x -> 2.65x dynamic range
      const entRet = lineEntry(line, water, game.time);
      let retCutSpd = vmag * pullK;
      if (entRet && isFiniteVec3(entRet)) {
        if (R._retEntX != null && dt > 1e-4) {
          const ervx = (entRet.x - R._retEntX) / dt;
          const ervy = (entRet.y - (R._retEntY != null ? R._retEntY : entRet.y)) / dt;
          const ervz = (entRet.z - R._retEntZ) / dt;
          if (Math.hypot(ervx, ervz) < 20) {
            const kEr = 1 - Math.exp(-16 * dt);
            R._retVx = (R._retVx || 0) + (ervx - (R._retVx || 0)) * kEr;
            R._retVy = (R._retVy || 0) + (ervy - (R._retVy || 0)) * kEr;
            R._retVz = (R._retVz || 0) + (ervz - (R._retVz || 0)) * kEr;
          }
        }
        R._retEntX = entRet.x; R._retEntY = entRet.y; R._retEntZ = entRet.z;
        const e3d = Math.hypot(R._retVx || 0, R._retVz || 0, (R._retVy || 0) * 0.65);
        retCutSpd = Math.max(retCutSpd, e3d);
        const tensRet = clamp(0.18 + pullK * 0.35 + (R.linePullKg || 0) * 0.35, 0.14, 0.92);
        if (retCutSpd > 0.05 && fx.lineSlice) {
          const svx = Math.hypot(R._retVx || 0, R._retVz || 0) > retCutSpd * 0.6 ? R._retVx : R.lureVel.x;
          const svz = Math.hypot(R._retVx || 0, R._retVz || 0) > retCutSpd * 0.6 ? R._retVz : R.lureVel.z;
          R.lastCutRipple = fx.lineSlice(entRet.x, entRet.z, svx, svz, tensRet, R._retVy || 0);
        }
      } else {
        R._retEntX = null;
      }
      const cutCont = retCutSpd < 0.05 ? 0 : retCutSpd < 0.25 ? lerp(0.015, 0.06, retCutSpd / 0.25) : clamp(0.08 + (retCutSpd - 0.25) * 0.36, 0.08, 0.95);
      setContinuous({ reel: reeling * 0.8 * (inp.gearMul || 1), creak: 0, cut: cutCont * R.hydroDragMul, gear: game.reelGear });
      // depth: divers dive with relative water speed, sinkers sink when paused, floaters rise (biased toward targetDepthM when set)
      const bottom = Math.max(0.18, spot.depthAt(R.lurePos.x, R.lurePos.z));
      let targetDepth;
      if (lureDef.id === 'popper') targetDepth = 0.0;
      else if (lureDef.id === 'minnow') {
        const maxDive = Number.isFinite(R.targetDepthM) ? Math.min(R.targetDepthM, bottom - 0.08) : Math.min(lureDef.depth, bottom - 0.1);
        targetDepth = maxDive * clamp(vRel / 0.78, 0, 1);
      } else {
        targetDepth = clamp(R.depth + (lureDef.sink - vRel * 0.75) * dt * 2, 0, bottom - 0.04);
        if (Number.isFinite(R.targetDepthM) && !reeling) targetDepth = Math.min(targetDepth, Math.min(R.targetDepthM, bottom - 0.04));
      }
      R.depth = Math.min(bottom - 0.025, damp(R.depth, targetDepth, lureDef.id === 'minnow' ? 1.8 : 6, dt));
      R.bottomGap = Math.max(0, bottom - R.depth);
      const wy = water.heightAt(R.lurePos.x, R.lurePos.z, game.time);
      R.lurePos.y = Math.max(wy - bottom + 0.025, wy - R.depth - (lureDef.id === 'popper' ? -0.005 : 0.02));
      if (lureDef.id === 'popper' && vmag > 0.06 && Math.random() < dt * 7) {
        if (water.emitWake) water.emitWake(R.lurePos.x, R.lurePos.z, R.lureVel.x, R.lureVel.z, clamp(0.16 + vmag * 0.18, 0.16, 0.78));
        water.addRipple(R.lurePos.x, R.lurePos.z, clamp(0.18 + vmag * 0.62, 0.18, 1.55));
      }
      if (vmag > 0.14 && (lureDef.id === 'popper' || (R.depth || 0) < 0.26)) {
        if (water.emitWake) water.emitWake(R.lurePos.x, R.lurePos.z, R.lureVel.x, R.lureVel.z, clamp(0.16 + vmag * 0.22, 0.16, 0.92));
        if (fx.lureTrail) fx.lureTrail(R.lurePos.x, wy, R.lurePos.z, R.lureVel.x, R.lureVel.z, lureDef.id, R.depth || 0);
      }
      // line out changes only with the reel
      if (reeling) R.lineOut -= speed * dt * 1.15;
      R.lineOut = Math.max(R.lineOut, rod.tipPos.distanceTo(R.lurePos) * 1.001 + 0.01);
      if (horiz < 1.2 && R.state === 'retrieve') { R.reset(); return; }
      if (R.state === 'retrieve' && !R.bailOpen) {
        const ns = ST.near(R.lurePos);
        if (ns && ns.edge < 0) {
          const inside = clamp(-ns.edge / 1.2, 0, 1);
          const kind = lureStructureKind(ns.item);
          const top = lureDef.id === 'popper' && !ns.item.weeds ? 0.1 : 1;
          if (kind === 'weeds' && ns.edge > -0.22) {
            if ((R.bottomTapCd || 0) <= 0 && (vmag > 0.08 || twitchTriggered)) {
              R.bottomTapCd = 0.08;
              noteLureStructureTap('weeds', 0.22 + inside * 0.28);
            }
            if (twitchTriggered) triggerWeedRip(0.42 + inside * 0.32);
          }
          const weedGuard = kind === 'weeds' ? (((R.weedGuardT || 0) > 0 || twitchTriggered) ? 0.10 : 0.58) : 1;
          if (Math.random() < dt * ns.item.snag * SNAGGY * top * (0.4 + inside * 1.6) * (reeling ? 1 : 0.5) * weedGuard) return R.snag(ns.item);
        }
      }
      followers(dt);
      if (R.state === 'bite') {
        if (R.biteT === 0 && rod.exciteTip) rod.exciteTip(0.85, rod.tipFreqHz || 6.8);
        R.biteT += dt;
        pitchT = -0.02;
        const bitePulse = Math.exp(-R.biteT * 3.2) * 0.28 + Math.abs(Math.sin(R.biteT * 22)) * 0.13;
        rod.tremble = Math.max(rod.tremble || 0, 0.88 + 0.34 * Math.abs(Math.sin(R.biteT * 26)));
        R.line.vib = Math.max(R.line.vib || 0, 0.016);
        R.lureNod = Math.max(R.lureNod || 0, bitePulse);
        if (inp.pressed || inp.space || inp.rightPressed || instantRmb) {
          const c = R.pendingBite, m = R.pendingModel;
          R.pendingBite = null; R.pendingModel = null;
          R.hook(c, m, lureHooksetQuality(R.biteT));
        } else if (R.biteT > 0.75 && selfHook('lure', R.falling ? 'letout' : 'retrieve', R.pendingBite)) {
          const c = R.pendingBite, m = R.pendingModel;
          R.pendingBite = null; R.pendingModel = null;
          bus.emit('result', 'selfHook');
          R.hook(c, m, 0.58);
        } else if (R.biteT > 0.75) {
          bus.emit('result', 'late');
          if (R.pendingModel) { releaseHookedFish(game, R.pendingModel); R.pendingModel = null; }
          R.state = 'retrieve'; R.pendingBite = null;
          bus.emit('hint', 'lureRetrieve');
        }
      }
    } else if (R.state === 'fight' || R.state === 'landing') {
      const f = R.fight;
      const pumpLift = pumpInput(game, inp);
      const usePump = ((profile && profile.settings && profile.settings.fightControl) || 'pump') !== 'classic';
      const fWt = (R.catch && R.catch.weightKg) || 1;
      const topLurePitch = fWt < 1.2 ? 1.14 : fWt <= 8 ? 1.11 : 1.08;
      R.yaw = damp(R.yaw, game.camYaw - 0.55 * (f.close || 0) + clamp(inp.nx * 0.4, -0.4, 0.4) * (1 - (f.close || 0)), 2.5, dt);
      const coverSrc = (spot && spot.structures && spot.structures.length) ? spot : ST;
      const isJumping = f.behaviour === 'jump' && f.jumpT >= 0 && f.jumpT < 1.1;
      const curDepth = (R.fishPos && isFiniteVec3(R.fishPos) && !isJumping)
        ? Math.max(0, water.heightAt(R.fishPos.x, R.fishPos.z, game.time) - R.fishPos.y)
        : f.fishDepth;
      const inpF = {
        reel: inp.down, pumpLift, pitch: R.pitch, topPitch: topLurePitch, rodLen: rod.length,
        side: clamp(inp.nx * 1.4, -1, 1), pump: false, gear: inp.gearMul || 1,
        rodAngle: Math.asin(clamp(rod.axis.y, -1, 1)),
        fishDepth: curDepth, fishPos: R.fishPos, spot: coverSrc, anglerPos: cam.position, rodYaw: R.yaw
      };
      if (R.state === 'fight') {
        f.dragKg = R.drag;
        f.step(dt, inpF);
        if (f.result) return R.lose(f.result);
        bus.emit('hint', f.canLand ? 'land' : 'fight');
        if (f.canLand && (inp.space || (game.controlMode && game.controlMode.isMouseScheme && game.controlMode.isMouseScheme() && inp.rightPressed))) R.land();
      } else if (f) {
        f.tension = damp(f.tension, 0.06, 6, dt);
      }
      const activePump = !!(R.state === 'fight' && f && f.pumpLift);
      const tauL = (f && f.tauLift) || pumpTauLiftFor(fWt);
      R.pumpVisK = damp(R.pumpVisK || 0, activePump ? 1 : 0, activePump ? (1 / tauL) : 8.6, dt);
      b.y += 0.13 * (R.pumpVisK || 0);
      R.camBias = R.state === 'fight' && (R.pumpVisK || 0) > 0.01 ? { pitch: -0.14 * R.pumpVisK, yaw: 0 } : null;
      pitchT = R.state === 'landing'
        ? 0.72 + swingHoistPitchAdd(game)
        : usePump
          ? (activePump ? topLurePitch : (f.canLand ? 0.76 : (inp.down ? 0.14 : 0.22)))
          : lerp(inp.down ? 0.62 : 0.42, 0.95, f.close || 0);
      const tip = rod.tipPos;
      const out = yawDir(R.yaw + f.lateral * 0.5, 0, V[7]);
      const fightDist = sanitizeFightDist(f, 5);
      const fp = V[8].copy(cam.position).addScaledVector(out, fightDist + 1.5);
      const wy = water.heightAt(fp.x, fp.z, game.time);
      const bottom = clamp(spot.depthAt(fp.x, fp.z), 0.5, 5);
      const subY = wy - 0.15 - (bottom - 0.3) * f.depthFrac;
      f.fishDepth = Math.max(0, wy - subY);
      fp.y = subY;
      if (!isFiniteVec3(fp)) safeUnderwaterHookPoint(fp, { source: R.fishPos || R.lurePos, cam, yaw: R.yaw || game.camYaw || 0, water, spot, time: game.time, minDist: 1.6, subDepth: Math.max(0.2, curDepth || R.depth || 0.6) });
      if (f.behaviour === 'jump' && f.jumpT >= 0 && f.jumpT < 1.1) {
        const u = f.jumpT / 1.1;
        const apexH = 0.6 + R.catch.weightKg * 0.08;
        fp.y = wy + Math.sin(Math.PI * u) * apexH;
        if (R._lureBreachId !== f.jumpCount) {
          R._lureBreachId = f.jumpCount;
          R._breachId = f.jumpCount;
          fx.splash(fp.x, fp.z, 0.9);
          sfx.splash(0.8);
          const hx = R.headDir ? R.headDir.x : out.x, hz = R.headDir ? R.headDir.z : out.z;
          const szM = R.catch && R.catch.lengthCm ? R.catch.lengthCm / 100 : 0.45;
          const jSpd = 1.9 + Math.min(1.6, szM * 1.4);
          if (fx.breachArc) fx.breachArc(fp.x, wy, fp.z, hx * jSpd, hz * jSpd, szM, apexH);
        }
        if (u > 0.97 && R._lureReentryId !== f.jumpCount) {
          R._lureReentryId = f.jumpCount;
          fx.splash(fp.x, fp.z, 1.1);
          sfx.splash(1);
        }
      }
      keepWet(spot, water, game.time, fp, R, { air: f.behaviour === 'jump' && f.jumpT >= 0 && f.jumpT < 1.1 });
      if (R.state === 'landing') fp.copy(game.netPose ? game.netPose.pos : R.landPos);
      R.fishPos = (R.fishPos || fp.clone()).lerp(fp, 1 - Math.exp(-5 * dt));
      if (R.state !== 'landing' && spot.clampInWater) {
        const fh = R.catch && R.catch.lengthCm ? R.catch.lengthCm / 200 : 0.22;
        spot.clampInWater(R.fishPos, fh + 0.14);
      }
      const jumpingNow = f.behaviour === 'jump' && f.jumpT >= 0 && f.jumpT < 1.1;
      const mouthL = hookedPose(R, R.fish, R.fishPos, V[9].subVectors(tip, R.fishPos), f, dt, game.time, { jump: jumpingNow });
      R.fish.animate(game.time, fightAnimParams(f, R, game.time, { jump: jumpingNow }));
      // the hook-set: the fish is placed so its jaw is where the lure was — no jump of the line
      if (R.hookAt) { const d = (R._hk || (R._hk = new THREE.Vector3())).subVectors(R.hookAt, mouthL); R.fishPos.add(d); R.fish.group.position.add(d); R.fish.group.updateMatrixWorld(true); mouthL.add(d); R.hookAt = null; }
      const wyFish = water.heightAt(R.fishPos.x, R.fishPos.z, game.time);
      underwaterFishVisibility(game, spot.id, R.fishPos, wyFish, {
        airborne: jumpingNow,
        landing: R.state === 'landing',
        fish: R.fish
      });
      R.lurePos.copy(mouthL);
      const lureDragOut = R.state === 'fight' && f.paying ? clamp((f.tension - f.dragKg) / Math.max(0.2, f.dragKg * 0.3) + 0.42, 0, 1.35) : 0;
      reel.turn(R.state === 'fight' && !f.paying && inp.down ? 14 * (inp.gearMul || 1) * (f.reelTurnMul || 1) : 0, dt, { gear: inp.gear || game.reelGear || 3, dragOut: lureDragOut });
      { const dp = f.paid - (R.paid0 || 0); R.paid0 = f.paid; if (dp > 0 && reel.payOut) reel.payOut(dp); }
      R.tension = f.tension;
      if (R.state === 'fight') fightFeel(R, game, f, inp, dt, lineEntry(line, water, game.time), !f.paying && inp.down ? 0.8 * (inp.gearMul || 1) : 0, f.paying ? clamp((f.tension - f.dragKg) / (f.dragKg * 0.3) + 0.4, 0, 1) : 0);
    }
    else if (R.state === 'reveal') {
      R.pumpVisK = 0; R.camBias = null;
      // the fish is in the net or on the bank: the lure comes back up to the tip
      const hang = V[5].copy(rod.tipPos); hang.y -= 0.25;
      R.lurePos.lerp(hang, 1 - Math.exp(-8 * dt)); R.lureVel.set(0, 0, 0);
      R.lineOut = rod.tipPos.distanceTo(R.lurePos) + 0.02;
    }
    if (R.state !== 'fight' && R.state !== 'landing') {
      R.pumpVisK = damp(R.pumpVisK || 0, 0, 8, dt);
      R.camBias = null;
    }
    finishLure(dt, inp, b, pitchT);
  };

  const LURE_DRAG_KG = { vib: 0.32, spinner: 0.26, minnow: 0.22, popper: 0.18, jig: 0.16, softbait: 0.12 };
  function finishLure(dt, inp, b, pitchT) {
    R.lureNod = Math.max(0, (R.lureNod || 0) - dt * 3.8);
    const lureTau = (R.fight && R.fight.tauLift) || 0.22;
    const pitchRate = R.state === 'casting' ? 22 : R.state === 'ready' && R.charge > 0 ? 11 : R.state === 'fight' ? (R.fight && R.fight.pumpLift ? (1 / lureTau) : 8.6) : 7;
    R.pitch = damp(R.pitch, pitchT, pitchRate, dt);
    const needLift = (R.state === 'ready' && R.charge <= 0.04)
      ? obstacleRodLift(game, b, R.yaw, R.pitch, rod.length, 0.88)
      : 0;
    R.obsLift = needLift > (R.obsLift || 0)
      ? damp(R.obsLift || 0, needLift, 14, dt)
      : damp(R.obsLift || 0, needLift, 7, dt);
    const axis = yawDir(R.yaw, R.pitch + R.obsLift, V[10]);
    rod.pose(b, axis);
    // Unified physical line tension (kgf) coupling rod blank bend and line catenary tightness
    if (R.state === 'fight') {
      R.linePullKg = R.fight ? R.fight.tension : (R.tension || 0);
      R.tension = R.linePullKg;
    } else if (R.state === 'landing') {
      const landT = damp(R.fight ? R.fight.tension : (R.tension || 0.06), 0.06, 6, dt);
      if (R.fight) R.fight.tension = landT;
      R.tension = landT;
      R.linePullKg = landT;
    } else if (R.state === 'snag') {
      R.linePullKg = 0.35 + (R.snagLoad || 0) * 2.4;
      R.tension = R.linePullKg;
    } else if (R.state === 'bite') {
      R.linePullKg = 0.75 + (R.lureNod || 0) * 1.9;
      R.tension = R.linePullKg;
    } else if (R.state === 'retrieve') {
      const spanNow = rod.tipPos.distanceTo(R.lurePos);
      const pullK = R.bailOpen ? 0 : clamp(1 - Math.max(0, R.lineOut - spanNow - 0.01) / 0.16, 0, 1);
      const vmagNow = Math.max(Math.hypot(R.lureVel.x, R.lureVel.z), (R.wobEff || 0) * 0.65);
      const dtTw = R.lastTwitch != null ? R.t - R.lastTwitch : 99;
      const baseDrag = (LURE_DRAG_KG[lureDef.id] ?? 0.18) * (R.hydroDragMul || 1);
      const reelActive = (!R.bailOpen && inp.down) ? 1 : 0;
      const moveK = Math.max(reelActive * 0.85, clamp((vmagNow - 0.05) / 0.65, 0, 1));
      const twitchPull = (!R.bailOpen && dtTw >= 0 && dtTw < 0.28) ? (1 - dtTw / 0.28) * (lureDef.id === 'popper' ? 0.22 : 0.16) : 0;
      const nodPull = (R.lureNod || 0) * 1.05;
      const rawRetrieveKg = pullK * (baseDrag * moveK + twitchPull + nodPull);
      R.linePullKg = damp(R.linePullKg || 0, rawRetrieveKg, rawRetrieveKg > (R.linePullKg || 0) ? 18 : 10, dt);
      if (R.bailOpen || pullK < 0.02 || (rawRetrieveKg < 0.01 && R.linePullKg < 0.055)) R.linePullKg = 0;
      R.tension = R.linePullKg;
    } else {
      R.linePullKg = 0;
      R.tension = 0;
    }
    // Load the rod: free impulse on ready/casting; smooth chord + tip blended pull when line is taut
    const force = V[11];
    const freeCast = R.state === 'ready' || R.state === 'casting';
    if (freeCast) {
      force.set(0, -0.3, 0);
      const baseExtra = R.state === 'ready' ? R.charge * 0.25 : R.castT < 0.2 ? 0.5 : 0;
      rod.load(force, baseExtra, { freeImpulse: true });
    } else if (R.linePullKg > 0.06) {
      const dTip = V[0].subVectors(R.lurePos, rod.tipPos);
      const span = dTip.length();
      if (span > 1e-4) dTip.multiplyScalar(1 / span); else dTip.set(0, -1, 0);
      const anchor = V[1].copy(rod.base).addScaledVector(rod.axis, rod.length * 0.55);
      const dChord = V[2].subVectors(R.lurePos, anchor);
      const cLen = dChord.length();
      const cw = cLen > 1e-4 ? clamp((span - rod.length * 0.35) / (rod.length * 0.65), 0, 0.55) : 0;
      if (cw > 0) {
        dChord.multiplyScalar(1 / cLen);
        force.copy(dTip).lerp(dChord, cw);
        if (force.lengthSq() < 1e-6) force.copy(dTip); else force.normalize();
      } else {
        force.copy(dTip);
      }
      force.multiplyScalar(R.linePullKg * 9.8);
      const fWtBend = (R.catch && R.catch.weightKg) || 1;
      const pumpBendAdd = R.state === 'fight' ? (R.pumpVisK || 0) * clamp(fWtBend * 0.032, 0.03, 0.18) : 0;
      const nodExtra = ((R.state === 'retrieve' || R.state === 'bite') ? (R.lureNod || 0) * 0.45 : 0) + pumpBendAdd;
      rod.load(force, nodExtra);
    } else {
      force.set(0, -0.25, 0);
      rod.load(force, 0);
    }
    rod.update(dt);
    rodLine.update();

    const gazeY = game.camYaw + (game.lookYaw || 0);
    lure.group.visible = R.state !== 'reveal' && !(R.fish && (R.catch && R.catch.kind === 'junk'));

    if (R.state === 'ready') {
      // 3D Spherical Pendulum from exact tip-top ring (0.62m short line + rigid ground/deck rest)
      const hp = hookPhys.stepAerial(dt, rodLine.ring, {
        hangLen: 0.62,
        subLen: 0.10,
        radius: 0.025,
        wind: line.wind,
        groundAt: spot.heightFn,
        solidTop: line.solidTop,
        colliders: line.colliders,
        floatOnWater: lureDef.id === 'popper',
        waterAt: (x, z) => water.heightAt(x, z, game.time)
      });
      enforceCameraSafeShell(hp.pos, cam.position, 0.36, gazeY);
      lure.group.scale.setScalar(TK.lureScale || 1);
      lure.group.quaternion.copy(hp.quat);
      // Place lure so its nose/back Cross-Lock Snap tie sits right at hp.pos while clear of the floor
      tieRotTmp.copy(lure.tieLocal).multiplyScalar(TK.lureScale || 1).applyQuaternion(lure.group.quaternion);
      R.lurePos.copy(hp.pos).sub(tieRotTmp);
      const floorL = Math.max(
        spot.heightFn ? spot.heightFn(R.lurePos.x, R.lurePos.z) : -1e9,
        line.solidTop ? (line.solidTop(R.lurePos.x, R.lurePos.z, R.lurePos.y + 0.4) ?? -1e9) : -1e9
      );
      if (R.lurePos.y < floorL + 0.024) R.lurePos.y = floorL + 0.024;
      enforceCameraSafeShell(R.lurePos, cam.position, 0.36, gazeY);
      lure.group.position.copy(R.lurePos);
      lure.group.updateMatrixWorld(true);
      const tieW = (R.tieW || (R.tieW = new THREE.Vector3())).copy(lure.tieLocal).applyMatrix4(lure.group.matrixWorld);
      const ringSpan = rodLine.ring.distanceTo(tieW);
      line.loadKg = null;
      line.length = Math.max(ringSpan, hp.hangLen);
      R.lineOut = line.length;
      line.sink = false;
      const changed = R.state !== R.prevLineState; R.prevLineState = R.state;
      line.step(dt, rodLine.ring, endEase.step(tieW, dt, changed), { time: game.time });
      if (reel.setLineOut) reel.setLineOut(R.lineOut);
      R.lureHydro.state = 'ready';
      R.lureHydro.waterSpeed = 0;
      R.lureHydro.speed = hp.vel.length();
      R.lureHydro.reel = 0;
      R.lureHydro.falling = false;
      R.lureHydro.onBottom = false;
      R.lureHydro.twitchAge = 99;
      R.lureHydro.hanging = true;
      R.lureHydro.pullK = 0;
      R.lureHydro.depth = 0;
      R.lureHydro.pause = false;
      if (lure.update) lure.update(dt, clamp(hp.vel.length() * 0.4, 0, 0.5), R.lureHydro);
      return;
    }

    if (R.state === 'retrieve' || R.state === 'bite') {
      const wyHere = water.heightAt(R.lurePos.x, R.lurePos.z, game.time);
      const bedHere = wyHere - Math.max(0.18, spot.depthAt(R.lurePos.x, R.lurePos.z));
      const pausedFall = R.falling || (!R.bailOpen && !inp.down && lureDef.sink > 0.14 && R.lurePos.y > bedHere + 0.032);
      const hp = hookPhys.stepLureUnderwater(dt, R.lurePos, R.lureVel, {
        time: R.t,
        lureId: lureDef.id,
        currentX: R.curFx || 0,
        currentZ: R.curFz || 0,
        falling: pausedFall,
        bedY: bedHere,
        clearance: 0.025,
        toTip: V[14].subVectors(rod.tipPos, R.lurePos),
        fx,
        sfx
      });
      // Crisp Bottom-Tap tactile transmission through braid & solid carbon tip!
      if (hp.bottomTap > 0.04) {
        R.lureNod = Math.max(R.lureNod || 0, hp.bottomTap * 0.13);
        rod.tremble = Math.max(rod.tremble || 0, 0.44 + hp.bottomTap * 0.36);
        line.vib = Math.max(line.vib || 0, 0.008 * hp.bottomTap);
        if ((R.bottomTapCd || 0) <= 0 && (R.bottomGap || 9) < 0.16) {
          const ns = ST.near(R.lurePos);
          const kind = ns && ns.edge < 0.42 ? lureStructureKind(ns.item) : 'silt';
          R.bottomTapCd = kind === 'weeds' ? 0.08 : 0.11;
          noteLureStructureTap(kind, hp.bottomTap * (kind === 'silt' ? 0.78 : 1.0));
        }
      }
      enforceCameraSafeShell(R.lurePos, cam.position, 0.36, gazeY);
      lure.group.scale.setScalar(TK.lureScale || 1);
      lure.group.position.copy(R.lurePos);
      lure.group.quaternion.copy(hp.quat);
    } else if (R.state === 'fight' || R.state === 'landing') {
      // sat in the jaw: aim the lure's tie point at the mouth and let it hang from it
      const mouth = R.lurePos;
      const fwd = R.fish && R.fish.group ? V[14].set(0, 0, 1).applyQuaternion(R.fish.group.quaternion).setY(0) : V[14].set(0, 0, 1);
      if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, 1);
      fwd.normalize();
      lure.group.scale.setScalar(0.82 * (TK.lureScale || 1));
      lure.group.position.copy(R.lurePos);
      lure.group.rotation.set(0, Math.atan2(fwd.x, fwd.z), 0);
      lure.group.rotateX(-0.35 + Math.sin(R.t * 6) * 0.08);
      lure.group.updateMatrixWorld(true);
      const tie = V[15].copy(lure.tieLocal).applyMatrix4(lure.group.matrixWorld);
      lure.group.position.add(V[16].subVectors(mouth, tie));
    } else {
      enforceCameraSafeShell(R.lurePos, cam.position, 0.36, gazeY);
      lure.group.scale.setScalar(TK.lureScale || 1);
      lure.group.position.copy(R.lurePos);
      const head = V[12].copy(R.lureVel); head.y = 0;
      const hs = head.length();
      if (hs > 0.02) R.lureHead = (R.lureHead || head.clone().normalize()).lerp(head.multiplyScalar(1 / hs), 1 - Math.exp(-8 * dt)).normalize();
      else if (!R.lureHead) R.lureHead = new THREE.Vector3().subVectors(rod.tipPos, R.lurePos).setY(0).normalize();
      lure.group.lookAt(R.lurePos.x + R.lureHead.x, R.lurePos.y - 0.15, R.lurePos.z + R.lureHead.z);
    }
    const wob = R.state === 'retrieve' ? Math.max(Math.hypot(R.lureVel.x, R.lureVel.z), R.wobEff || 0) : 0;
    const dtTwitch = (R.state === 'retrieve' && R.lastTwitch != null) ? (R.t - R.lastTwitch) : 99;
    if (R.state === 'retrieve' || R.state === 'bite') {
      const hydroSpeed = Math.hypot(R.lureVel.x, R.lureVel.z);
      if (lureDef.id === 'minnow') {
        const swimK = (!R.bailOpen && wob > 0.05) ? clamp((wob - 0.05) / 0.72, 0, 1) : 0;
        const pausing = R.state === 'retrieve' && !R.bailOpen && !inp.down && dtTwitch >= 0.18;
        R.minnowPhase = (R.minnowPhase || 0) + dt * (7.5 + 13.5 * swimK);
        R.minnowPitchAdd = damp(R.minnowPitchAdd || 0, pausing ? -0.17 : -(0.24 + 0.14 * swimK), pausing ? 18 : 8, dt);
        R.minnowRollAmp = damp(R.minnowRollAmp || 0, pausing ? 0 : (0.05 + 0.08 * swimK), pausing ? 22 : 9, dt);
        R.minnowYawAmp = damp(R.minnowYawAmp || 0, pausing ? 0 : (0.03 + 0.05 * swimK), pausing ? 22 : 9, dt);
        lure.group.rotateX(R.minnowPitchAdd);
        lure.group.rotateZ(Math.sin(R.minnowPhase * Math.PI * 2) * R.minnowRollAmp);
        lure.group.rotateY(Math.sin(R.minnowPhase * Math.PI * 1.04 + 0.8) * R.minnowYawAmp);
      } else if (lureDef.id === 'vib') {
        const vibK = (!R.bailOpen && wob > 0.04) ? clamp((wob - 0.04) / 0.82, 0, 1) : 0;
        R.vibPhase = (R.vibPhase || 0) + dt * (20 + 6 * vibK) * Math.PI * 2;
        R.vibAmp = damp(R.vibAmp || 0, (!R.bailOpen && hydroSpeed > 0.04) ? (0.018 + 0.010 * vibK) : 0.004, 14, dt);
        lure.group.rotateX(-0.49);
        lure.group.rotateZ(Math.sin(R.vibPhase) * R.vibAmp);
        lure.group.rotateY(Math.sin(R.vibPhase * 1.07 + 0.35) * R.vibAmp * 0.55);
      } else if (lureDef.id === 'spinner') {
        const sinkHeel = (R.falling || R.bailOpen) ? 1 : 0;
        lure.group.rotateX(-0.04 - sinkHeel * 0.18);
        lure.group.rotateZ(Math.sin(R.t * 6.4) * 0.03 * sinkHeel);
      }
    }
    if (dtTwitch >= 0 && dtTwitch < 0.26) {
      const uTw = dtTwitch / 0.26;
      const attack = Math.min(1, dtTwitch / 0.022);
      const spring = attack * Math.pow(1 - uTw, 1.55) * Math.cos(uTw * Math.PI * 1.12);
      const rollZ = (R.twitchRoll || 0) * spring;
      const yawY = (R.twitchYaw || 0) * attack * Math.pow(1 - uTw, 1.35);
      lure.group.rotateY(yawY);
      lure.group.rotateZ(rollZ);
    } else if (R.twitchRoll || R.twitchYaw) {
      R.twitchRoll = 0;
      R.twitchYaw = 0;
    }
    lure.group.updateMatrixWorld(true);
    const tieW = R.state === 'fight' || R.state === 'landing' ? R.lurePos : (R.tieW || (R.tieW = new THREE.Vector3())).copy(lure.tieLocal).applyMatrix4(lure.group.matrixWorld);
    const ringSpan = rodLine.ring.distanceTo(tieW);
    if (R.state === 'snag') R.lineOut = ringSpan;
    else if (R.state === 'retrieve' && !R.bailOpen && !inp.down && R.linePullKg <= 0.06) {
      R.lineOut = Math.max(R.lineOut, ringSpan + 0.018);
    }
    const landingSoft = R.state === 'landing' && R.linePullKg <= 0.14;
    line.loadKg = (!landingSoft && R.linePullKg > 0.06) ? R.linePullKg : null;
    if (line.loadKg == null) {
      line.length = landingSoft
        ? ringSpan + smooth(0.14, 0.06, R.linePullKg) * 0.036
        : Math.max(ringSpan, R.lineOut);
    }
    line.sink = R.state !== 'casting';
    const changed = R.state !== R.prevLineState; R.prevLineState = R.state;
    line.step(dt, rodLine.ring, endEase.step(tieW, dt, changed), { time: game.time });
    if (R.state === 'fight' || R.state === 'landing' || R.state === 'snag' || R.state === 'bite') {
      R.lineOut = line.length;
    }
    // the spool shows what is left on it: the same line-out number the rope is drawn from
    if (reel.setLineOut) reel.setLineOut(R.lineOut);
    R.lureHydro.state = R.state;
    R.lureHydro.waterSpeed = R.wobEff || 0;
    R.lureHydro.speed = Math.hypot(R.lureVel.x, R.lureVel.z);
    R.lureHydro.reel = (!R.bailOpen && inp.down) ? 1 : 0;
    R.lureHydro.falling = !!(R.falling || R.bailOpen);
    R.lureHydro.onBottom = (R.bottomGap || 9) < 0.055 && R.lureHydro.speed < 0.055;
    R.lureHydro.twitchAge = dtTwitch;
    R.lureHydro.hanging = false;
    R.lureHydro.pullK = R.linePullKg || 0;
    R.lureHydro.depth = R.depth || 0;
    R.lureHydro.pause = R.state === 'retrieve' && !R.bailOpen && !inp.down;
    if (lure.update) lure.update(dt, wob, R.lureHydro);
  }

  /* fish that follow the lure; the right action + hydrological sweet spots make them strike */
  function followers(dt) {
    R.nextFollow -= dt;
    const fit = rigFit(spot.id, 'lure');
    const lhb = lureHydroBonus(R.lurePos);
    const nearSAll = ST.near(R.lurePos);
    const edgeItem = nearSAll && nearSAll.edge < 2.8 ? nearSAll.item : null;
    const ambushMul = lureAmbushWindowMul(edgeItem);
    if (R.state === 'retrieve' && R.nextFollow <= 0 && R.followers.length < 2 && !game.scared) {
      const ch = game.chumAt(R.lurePos);
      const onEdge = edgeItem;
      const pressure = currentPressure(game, spot.id, lurePressure);
      const rate = biteRate({ spotId: spot.id, mode: 'lure', chumActive: ch, time: game.timeName, depth: R.depth || 0 }) * fit * (onEdge ? onEdge.bonus : 0.8) * lhb.rateMul * lurePressureRateMul(pressure, lureDef.id, R.depth || 0) * ambushMul;
      R.nextFollow = clamp(-Math.log(1 - Math.random()) * 50 / Math.max(0.05, rate), 1.2, 25);
      let c = pressureBoostCatch(rollBite({ spotId: spot.id, mode: 'lure', lure: lureDef.id, chum: ch }), pressure);
      // Coastal whitewater foam strongly favors lurking Seabass!
      if (lhb.surfWhite && c.kind === 'fish' && SPECIES.seabass && Math.random() < 0.55) {
        c = makeCatch('seabass', SPECIES.seabass, Math.min(100, Math.round((c.q || 55) + 10 + Math.random() * 14)));
      }
      // Better fish live tight to cover or along reservoir 18-26m submerged drop-off ledges
      const qBoost = (onEdge ? 12 + Math.random() * 12 : 0) + lhb.qAdd;
      if (qBoost > 0 && c.kind === 'fish' && SPECIES[c.id]) {
        c = makeCatch(c.id, SPECIES[c.id], Math.min(100, Math.round((c.q || 50) + qBoost)));
      }
      if (c.kind === 'fish' || c.kind === 'junk') {
        const model = hookedModel(game, c, { preferPool: true });
        const foHalf = (c.lengthCm || 28) / 200;
        const a = rand(-0.8, 0.8);
        const start = R.lurePos.clone().add(V[0].set(Math.sin(a) * 2.6, -0.45, Math.cos(a) * -2.6));
        if (spot.clampInWater) spot.clampInWater(start, foHalf + 0.16);
        const wyS = water.heightAt(start.x, start.z, game.time);
        const bedS = wyS - Math.max(0.2, spot.depthAt(start.x, start.z));
        start.y = clamp(start.y, bedS + 0.08 + foHalf * 0.25, wyS - 0.08);
        model.group.position.copy(start);
        underwaterFishVisibility(game, spot.id, start, wyS, { fish: model });
        scene.add(model.group);
        R.followers.push({ c, model, pos: start, interest: 0.35, t: 0, half: foHalf });
      }
    }
    for (let i = R.followers.length - 1; i >= 0; i--) {
      const fo = R.followers[i];
      fo.t += dt;
      if (fo.striking && R.state === 'retrieve') {
        fo.lungeT = (fo.lungeT || 0) + dt;
        const dur = 0.22;
        const u = clamp(fo.lungeT / dur, 0, 1);
        const ease = u * u * (3 - 2 * u);
        if (!fo.lungeFrom) fo.lungeFrom = fo.pos.clone();
        fo.pos.lerpVectors(fo.lungeFrom, R.lurePos, ease * 0.94);
        const foHalfL = fo.half || 0.16;
        if (spot.clampInWater) spot.clampInWater(fo.pos, foHalfL + 0.08);
        const wyL = water.heightAt(fo.pos.x, fo.pos.z, game.time);
        const bedL = wyL - Math.max(0.2, spot.depthAt(fo.pos.x, fo.pos.z));
        fo.pos.y = clamp(fo.pos.y, bedL + 0.08 + foHalfL * 0.22, wyL - 0.04);
        fo.model.group.position.copy(fo.pos);
        fo.model.group.lookAt(R.lurePos);
        fo.model.group.rotateZ((fo.rollSide || 1) * (75 * Math.PI / 180) * Math.sin(Math.PI * Math.min(1, u * 1.08)));
        if (fo.model.animate) {
          fo.model.animate(game.time, {
            speed: 2.35 + u * 1.55,
            struggle: 0.22 + u * 0.5,
            gape: 0.35 + u * 0.55,
            alarm: 1,
            bend: Math.sin(u * Math.PI) * 0.28 * (fo.rollSide || 1)
          });
        }
        underwaterFishVisibility(game, spot.id, fo.pos, wyL, { fish: fo.model });
        const subL = wyL - fo.pos.y;
        if (!fo._swirled && u > 0.28) {
          fo._swirled = true;
          water.addRipple(fo.pos.x, fo.pos.z, 0.22 + foHalfL * 0.8);
          if (fx.fishWake) fx.fishWake(fo.pos.x, wyL, fo.pos.z, R.lureVel.x, R.lureVel.z, foHalfL * 2.4, subL);
          else if (subL < 0.38) water.addRipple(R.lurePos.x, R.lurePos.z, 0.18);
        }
        R.lureNod = Math.max(R.lureNod || 0, 0.14 + 0.22 * u);
        rod.tremble = Math.max(rod.tremble || 0, 0.55 + 0.35 * u);
        R.line.vib = Math.max(R.line.vib || 0, 0.007 + 0.01 * u);
        if (u >= 1) {
          if (R.pendingModel) releaseHookedFish(game, R.pendingModel);
          R.state = 'bite'; R.biteT = 0; R.pendingBite = fo.c; R.pendingModel = fo.model;
          R.lureNod = 0.34;
          const entB = lineEntry(line, water, game.time);
          if (entB) water.addRipple(entB.x, entB.z, 0.24);
          fo.model.group.rotation.z = 0;
          fo.model.group.visible = false;
          scene.remove(fo.model.group); R.followers.splice(i, 1);
          if (R.depth < 0.4) { fx.splash(R.lurePos.x, R.lurePos.z, 0.6); sfx.splash(0.5); }
          sfx.tick();
          bus.emit('hint', 'lureBite');
          bus.emit('signal', 'bite');
        }
        continue;
      }
      const sp = fo.c.kind === 'fish' ? SPECIES[fo.c.id] : null;
      // interest rises when the lure moves the way this fish likes (including upstream water-flow vibe!)
      const vmag = Math.max(Math.hypot(R.lureVel.x, R.lureVel.z), (R.wobEff || 0) * 0.7);
      const twitched = R.lastTwitch && R.t - R.lastTwitch < 0.6;
      const style = lureDef.action;
      let like = 0;
      if (style === 'twitch') like = twitched ? 0.85 : vmag > 0.2 ? 0.32 : 0.1;
      else if (style === 'hop') like = R.depth > 0.6 ? (twitched ? 0.75 : 0.32) : 0.1;
      else if (style === 'pop') like = twitched ? 0.9 : vmag < 0.1 ? 0.35 : 0.05;
      else like = vmag > 0.3 ? 0.6 : 0.05;
      // a lure fluttering down on a slack line is the classic take: soft plastics and jigs most
      if (R.falling) like = Math.max(like, style === 'hop' || style === 'jig' ? 0.9 : style === 'steady' ? 0.5 : 0.3);
      const affinity = sp ? (sp.lure[lureDef.id] || 0.2) : 0.3;
      const hydroInterest = (lhb.rateMul > 1.2 ? 1.28 : 1.0) * Math.max(1.0, ambushMul * 0.88);
      fo.interest = clamp(fo.interest + (like * affinity * hydroInterest * (0.78 + 0.22 * fit) - 0.18) * dt * 0.9, 0, 1);
      const foHalf = fo.half || 0.16;
      const velDir = V[6].copy(R.lureVel);
      if (velDir.lengthSq() > 1e-6) velDir.normalize(); else velDir.subVectors(rod.tipPos, R.lurePos).setY(0).normalize();
      const target = V[1].copy(R.lurePos).addScaledVector(velDir, -0.4 - (1 - fo.interest) * 1.2);
      if (spot.clampInWater) spot.clampInWater(target, foHalf + 0.14);
      fo.pos.lerp(target, 1 - Math.exp(-dt * (0.8 + fo.interest * 2)));
      if (spot.clampInWater) spot.clampInWater(fo.pos, foHalf + 0.14);
      const wyFo = water.heightAt(fo.pos.x, fo.pos.z, game.time);
      const bedFo = wyFo - Math.max(0.2, spot.depthAt(fo.pos.x, fo.pos.z));
      fo.pos.y = clamp(fo.pos.y, bedFo + 0.08 + foHalf * 0.22, wyFo - 0.06);
      if (fo._px != null && dt > 1e-4) {
        const fvx = (fo.pos.x - fo._px) / dt, fvz = (fo.pos.z - fo._pz) / dt;
        const subFo = wyFo - fo.pos.y;
        if (fo.interest > 0.45 && subFo < 0.36 && Math.hypot(fvx, fvz) > 0.22) {
          if (fx.fishWake) fx.fishWake(fo.pos.x, wyFo, fo.pos.z, fvx, fvz, foHalf * 2, subFo);
        }
      }
      fo._px = fo.pos.x; fo._pz = fo.pos.z;
      fo.model.group.position.copy(fo.pos);
      fo.model.group.lookAt(R.lurePos);
      fo.model.animate(game.time, { speed: 1 + fo.interest * 1.5 });
      underwaterFishVisibility(game, spot.id, fo.pos, wyFo, { fish: fo.model });
      // Blind-fishing tail-nip & pressure wave when a hot follower shadows closely behind the lure
      if (fo.interest > 0.56 && R.state === 'retrieve') {
        fo.nipT = (fo.nipT || 0) - dt;
        if (fo.nipT <= 0) {
          fo.nipT = rand(0.24, 0.52);
          R.lureNod = Math.max(R.lureNod || 0, 0.065 + 0.075 * fo.interest);
          rod.tremble = Math.max(rod.tremble || 0, 0.54 + 0.26 * fo.interest);
          R.line.vib = Math.max(R.line.vib || 0, 0.008);
          if (R.depth < 0.45) water.addRipple(fo.pos.x, fo.pos.z, 0.15);
          if (!fo._pecked && fo.interest > 0.68) { fo._pecked = true; sfx.tick(); }
        }
      }
      if (!fo.striking && R.state === 'retrieve' && fo.interest > 0.82 && fo.t > 0.65 && Math.random() < dt * 2.5 * clamp(fit, 0.65, 1.35) * ambushMul) {
        let busy = !!R.pendingModel;
        for (let k = 0; k < R.followers.length && !busy; k++) {
          if (R.followers[k] && R.followers[k].striking) busy = true;
        }
        if (!busy) {
          fo.striking = true;
          fo.lungeT = 0;
          fo.lungeFrom = fo.pos.clone();
          fo.rollSide = Math.random() < 0.5 ? -1 : 1;
          fo._swirled = false;
          R.lureNod = Math.max(R.lureNod || 0, 0.16);
          rod.tremble = Math.max(rod.tremble || 0, 0.62);
        }
      }
      if (fo.interest <= 0.01 || fo.t > 14) { releaseHookedFish(game, fo.model); R.followers.splice(i, 1); }
    }
  }

  R.hook = (c, model = null, quality = 1) => {
    R.state = 'fight'; R.catch = c;
    R.bailOpen = false; R.bailK = 0; R.thumbK = 0; R.fromLetOut = false;
    if (reel.clutchDrive && R.isBait) reel.clutchDrive(0);
    if (reel.bailOpen) reel.setBail(false);
    if (R.pendingModel && R.pendingModel !== model) releaseHookedFish(game, R.pendingModel);
    R.pendingModel = null;
    for (let i = 0; i < R.followers.length; i++) {
      const fo = R.followers[i];
      if (fo && fo.model && fo.model !== model) releaseHookedFish(game, fo.model);
    }
    R.followers = [];
    if (R.fish && R.fish !== model) { releaseHookedFish(game, R.fish); R.fish = null; }
    const lk = lineFor('lure').breakKg;
    game.modeLineKg = lk; game.modeRodK = rodPowerFor('lure'); R.paid0 = 0; R.fight = createFight(c, { mode: 'lure', lineKg: lk, dragKg: R.drag, maxDist: TK.spool || 110, landDist: 2.4, rodLen: rod.length, initialDepth: Math.max(0.2, R.depth || 0.6), hooksetQuality: quality, hooksetSource: 'lure' });
    safeUnderwaterHookPoint(SAFE_HOOK_POS, { source: R.lurePos, cam, yaw: R.yaw || game.camYaw || 0, water, spot, time: game.time, minDist: 1.6, subDepth: Math.max(0.2, R.depth || 0.6) });
    R.lurePos.copy(SAFE_HOOK_POS);
    R.fight.dist = Math.max(1.4, cam.position.distanceTo(SAFE_HOOK_POS) - 1.1);
    R.fish = model || hookedModel(game, c, { preferPool: true });
    if (!R.fish.group.parent) scene.add(R.fish.group);
    // the fish starts where the lure is (not where the last one was landed)
    R.fishPos = SAFE_HOOK_POS.clone(); R.hookAt = SAFE_HOOK_POS.clone();
    R.fish.group.position.copy(R.fishPos);
    underwaterFishVisibility(game, spot.id, R.fishPos, water.heightAt(R.fishPos.x, R.fishPos.z, game.time), { fish: R.fish });
    const hKg = !c ? 1 : c.kind === 'lurker' ? 28 : c.kind === 'shiba' ? (c.fakeKg || 12) : (c.weightKg || 1);
    const isBigFish = hKg >= 2.5;
    const whipPower = clamp(0.70 + Math.min(0.48, hKg / 8), 0.5, 1.35);
    game._hookWhipAt = game.time;
    if (sfx.hooksetWhip) sfx.hooksetWhip(whipPower, isBigFish);
    else sfx.whoosh(0.6);
    bus.emit('hooked', { c, quality });
  };
  R.land = () => {
    R.state = 'landing';
    setContinuous({});
    R.landPos = R.fishPos.clone();
    R.landPos.y = water.heightAt(R.landPos.x, R.landPos.z, game.time) - 0.05;
    bus.emit('landing', { pos: R.landPos.clone(), c: R.catch });
    // a fish the tackle easily out-holds is swung out whole; anything near its limit needs the net
    if (game.canSwing(R.catch)) game.swingLand(R.landPos, R.catch, () => R.finishLanding());
    else game.netScoop(R.landPos, () => R.finishLanding());
  };
  R.finishLanding = () => {
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    R.fight = null; setContinuous({});
    R.state = 'reveal';
    bus.emit('landed', R.catch);
  };
  R.lose = (why) => {
    if (why === 'snap' || why === 'lurker' || why === 'abrasion') sfx.snap();
    if (why === 'lurker') profile.stats.lurker = (profile.stats.lurker || 0) + 1;
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    R.fight = null; R.catch = null; setContinuous({});
    bus.emit('result', why);
    R.reset();
  };
  R.afterReveal = () => R.reset();
  R.forceHook = () => { if (['retrieve', 'bite'].includes(R.state)) R.hook(pressureBoostCatch(rollBite({ spotId: spot.id, mode: 'lure', lure: lureDef.id }), currentPressure(game, spot.id, lurePressure)), null, 0.92); };

  // the lure camera: just behind and below the lure, looking at it and its followers
  const pipCam = new THREE.PerspectiveCamera(55, 1, 0.02, 60);
  const lurePipCtrl = makeUnderwaterPipController();
  const lurePipHide = lurePipCtrl.bind((visit) => {
    if (R.fish && R.fishPos) {
      visit(R.fish, pipCam.position.distanceTo(R.fishPos), 1.8);
    }
    for (let i = 0; i < R.followers.length; i++) {
      const fo = R.followers[i];
      if (fo && fo.model && fo.pos) visit(fo.model, pipCam.position.distanceTo(fo.pos), 1.8);
    }
  });
  R.lureCam = true;
  R.baitPos = () => (['retrieve', 'bite', 'sink'].includes(R.state) ? R.lurePos : null);
  R.pipInfo = () => {
    if (!R.lureCam || !['retrieve', 'bite', 'fight'].includes(R.state)) return null;
    const target = R.state === 'fight' && R.fishPos ? R.fishPos : R.lurePos;
    const back = V[2].subVectors(target, rod.tipPos); back.y = 0; back.normalize();
    pipCam.position.copy(target).addScaledVector(back, 0.55).add(V[3].set(0.15, -0.08, 0));
    if (spot.clampInWater) spot.clampInWater(pipCam.position, 0.12);
    const wy = water.heightAt(pipCam.position.x, pipCam.position.z, game.time);
    const bedY = wy - spot.depthAt(pipCam.position.x, pipCam.position.z);
    pipCam.position.y = Math.max(bedY + 0.15, Math.min(pipCam.position.y, wy - 0.12));
    pipCam.lookAt(target);
    return {
      camera: pipCam,
      label: 'lure',
      under: true,
      hide: lurePipHide,
      prepare: lurePipCtrl.prepare,
      restore: lurePipCtrl.restore
    };
  };
  R.dispose = () => {
    R.parts.forEach((p) => scene.remove(p));
    R.followers.forEach((f) => { releaseHookedFish(game, f.model); });
    R.followers = [];
    if (R.pendingModel) { releaseHookedFish(game, R.pendingModel); R.pendingModel = null; }
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    ST.dispose();
  };
  R.reset();
  return R;
}

/* ---------- 偷鱼: someone else's pond ---------- */

function buildHeldBambooNet() {
  const grp = new THREE.Group();
  const poleLen = 2.65;
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0xc9a55a, roughness: 0.52, metalness: 0.04 });
  const nodeMat = new THREE.MeshStandardMaterial({ color: 0x6b4e24, roughness: 0.68 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x262320, roughness: 0.85 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0x9e8346, roughness: 0.34, metalness: 0.72 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x3b4836, roughness: 0.45, metalness: 0.32 });

  // Bamboo shaft extending along +Z in local space
  const shaftGeo = new THREE.CylinderGeometry(0.0095, 0.0155, poleLen, 12);
  shaftGeo.rotateX(Math.PI / 2);
  shaftGeo.translate(0, 0, poleLen * 0.5);
  const shaft = new THREE.Mesh(shaftGeo, bambooMat);
  shaft.castShadow = true;
  grp.add(shaft);

  // Wrapped cord handle grip near the angler's right hand
  const gripGeo = new THREE.CylinderGeometry(0.0162, 0.0168, 0.42, 12);
  gripGeo.rotateX(Math.PI / 2);
  gripGeo.translate(0, 0, 0.24);
  grp.add(new THREE.Mesh(gripGeo, gripMat));

  // Natural bamboo culm nodes along the shaft
  for (let z = 0.52; z < poleLen - 0.1; z += 0.38) {
    const r = lerp(0.0152, 0.0098, z / poleLen);
    const nd = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0022, 6, 16), nodeMat);
    nd.position.z = z;
    grp.add(nd);
  }

  // Brass ferrule + Y-spreader at tip
  const ferruleGeo = new THREE.CylinderGeometry(0.011, 0.0105, 0.065, 12);
  ferruleGeo.rotateX(Math.PI / 2);
  ferruleGeo.translate(0, 0, poleLen);
  grp.add(new THREE.Mesh(ferruleGeo, brassMat));
  for (const sgn of [-1, 1]) {
    const armGeo = new THREE.CylinderGeometry(0.0042, 0.005, 0.12, 8);
    const arm = new THREE.Mesh(armGeo, brassMat);
    arm.position.set(sgn * 0.045, 0, poleLen + 0.065);
    arm.rotation.set(Math.PI / 2, 0, -sgn * 0.52);
    grp.add(arm);
  }

  // Landing net hoop & woven mesh bag at the end of the bamboo shaft
  const hoopCenterZ = poleLen + 0.34;
  const hoopR = 0.245;
  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0, hoopCenterZ);
  // Slight upward tilt on hoop relative to shaft so hoop lies parallel to water when pole points down
  headGrp.rotation.x = -0.22;

  const hoop = new THREE.Mesh(new THREE.TorusGeometry(hoopR, 0.0075, 8, 36), rimMat);
  hoop.rotation.x = Math.PI / 2;
  hoop.castShadow = true;
  headGrp.add(hoop);

  const meshTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(218, 232, 224, 0.78)';
    g.lineWidth = 2.0;
    for (let k = -64; k <= 128; k += 16) {
      g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 64, 64); g.stroke();
      g.beginPath(); g.moveTo(k + 64, 0); g.lineTo(k, 64); g.stroke();
    }
    const t0 = new THREE.CanvasTexture(cv);
    t0.wrapS = t0.wrapT = THREE.RepeatWrapping;
    t0.repeat.set(7, 3);
    t0.colorSpace = THREE.SRGBColorSpace;
    return t0;
  })();
  const bagMat = new THREE.MeshStandardMaterial({
    map: meshTex, color: 0xdce8e0, transparent: true, opacity: 0.85,
    roughness: 0.85, side: THREE.DoubleSide, depthWrite: false
  });
  const bagWall = new THREE.Mesh(new THREE.CylinderGeometry(hoopR * 0.97, hoopR * 0.44, 0.27, 22, 2, true), bagMat);
  bagWall.position.y = -0.135;
  headGrp.add(bagWall);
  const bagBot = new THREE.Mesh(new THREE.SphereGeometry(hoopR * 0.44, 16, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), bagMat);
  bagBot.position.y = -0.27;
  headGrp.add(bagBot);

  grp.add(headGrp);
  grp.userData.meshTex = meshTex;
  return grp;
}

export function createRaid(game) {
  const R = baseRig(game);
  const { scene, spot, fx, water } = game;
  const cam = game.camera;
  spot.game = game;

  const MAX_REACH = 8.8;
  const HOOP_R = 0.52;
  const COL_LOCK = 0x4ef2a0;    // State 1: Emerald lock ring
  const COL_READY = 0x7ad8f5;   // State 2: Cyan-blue water standby ring
  const COL_GUARD = 0xffb848;   // State 3: Amber-gold shielded guardian ring
  const COL_OUT = 0xff644e;     // State 4: Red-orange out-of-reach / shore-blocked ring

  // 1) First-person held 3D long-handled bamboo landing net (bottom-right standby pose)
  const heldNet = buildHeldBambooNet();
  scene.add(heldNet);

  // 2) Always-visible dual-layer 3D aiming net ring on the water (inner hoop r ≈ 0.52m + segmented outer ring)
  const aimGroup = new THREE.Group();
  aimGroup.renderOrder = 7.2;
  const innerMat = new THREE.MeshBasicMaterial({ color: COL_READY, transparent: true, opacity: 0.90, depthWrite: false, side: THREE.DoubleSide });
  const innerRing = new THREE.Mesh(new THREE.RingGeometry(HOOP_R - 0.032, HOOP_R + 0.022, 56), innerMat);
  innerRing.rotation.x = -Math.PI / 2;
  aimGroup.add(innerRing);

  const fillMat = new THREE.MeshBasicMaterial({ color: COL_READY, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide });
  const fillDisc = new THREE.Mesh(new THREE.CircleGeometry(HOOP_R - 0.032, 48), fillMat);
  fillDisc.rotation.x = -Math.PI / 2;
  aimGroup.add(fillDisc);

  const pipRing = new THREE.Mesh(new THREE.RingGeometry(0.032, 0.056, 24), innerMat);
  pipRing.rotation.x = -Math.PI / 2;
  aimGroup.add(pipRing);

  const outerGroup = new THREE.Group();
  const outerMat = new THREE.MeshBasicMaterial({ color: COL_READY, transparent: true, opacity: 0.66, depthWrite: false, side: THREE.DoubleSide });
  const OUTER_SEGS = 12;
  for (let i = 0; i < OUTER_SEGS; i++) {
    const a0 = (i / OUTER_SEGS) * Math.PI * 2;
    const seg = new THREE.Mesh(new THREE.RingGeometry(HOOP_R + 0.09, HOOP_R + 0.125, 6, 1, a0, (Math.PI * 2 / OUTER_SEGS) * 0.62), outerMat);
    seg.rotation.x = -Math.PI / 2;
    outerGroup.add(seg);
  }
  aimGroup.add(outerGroup);
  scene.add(aimGroup);

  // 3) Fine dashed sector arc marking the 8.8m bamboo pole max reach boundary on the water
  const reachArc = new THREE.Group();
  reachArc.renderOrder = 6.9;
  const arcMat = new THREE.MeshBasicMaterial({ color: 0x9be6ff, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide });
  const ARC_DASHES = 38;
  const ARC_SPAN = 2.24; // ~128° forward fan across the pond
  const arcDashes = [];
  for (let i = 0; i < ARC_DASHES; i++) {
    const frac = (i + 0.5) / ARC_DASHES - 0.5;
    const ang = frac * ARC_SPAN;
    const dashLen = (ARC_SPAN / ARC_DASHES) * MAX_REACH * 0.56;
    const dm = new THREE.Mesh(new THREE.PlaneGeometry(dashLen, 0.036), arcMat);
    dm.rotation.x = -Math.PI / 2;
    reachArc.add(dm);
    arcDashes.push({ mesh: dm, ang, edgeFade: 1 - Math.pow(Math.abs(frac) * 1.92, 2.4) });
  }
  scene.add(reachArc);

  R.parts = [heldNet, aimGroup, reachArc];
  R.heldNet = heldNet;
  R.aimGroup = aimGroup;
  R.reachArc = reachArc;
  R.steals = 0;
  R.cool = 0;
  R.hover = null;
  R.nettingT = 0;
  R.poleBump = 0;
  R.raidStatus = { kind: 'ready', dist: 4.0 };
  const smoothAim = new THREE.Vector3(0, 0, -4.5);
  let aimInit = false;

  const scoopActiveNow = () => !!(game.raidScoopLock || game.netAnim || (game.net && game.net.group && game.net.group.visible) || R.state !== 'ready');

  function setHeldVisible(on) {
    const show = !!(on && game.state === 'play' && !scoopActiveNow());
    heldNet.visible = show;
    heldNet.userData.keepHidden = !show;
  }
  function setAimVisible(on) {
    const show = !!(on && game.state === 'play' && !scoopActiveNow());
    aimGroup.visible = show;
    aimGroup.userData.keepHidden = !show;
    reachArc.visible = show;
    reachArc.userData.keepHidden = !show;
  }
  R.hideIdleRigForScoop = () => {
    heldNet.visible = false;
    heldNet.userData.keepHidden = true;
    aimGroup.visible = false;
    aimGroup.userData.keepHidden = true;
    reachArc.visible = false;
    reachArc.userData.keepHidden = true;
  };
  R.restoreReadyFromScoop = () => {
    R.state = 'ready';
    R.follow = null;
    if (game.setRaidScoopLock) game.setRaidScoopLock(false);
    else game.raidScoopLock = false;
    setHeldVisible(true);
    setAimVisible(true);
  };

  const offZone = bus.on('neighbor-zone', () => {
    R.hover = null;
    R.cool = Math.max(R.cool, 0.35);
  });

  R.reset = () => {
    R.state = 'ready';
    R.hover = null;
    R.follow = null;
    if (game.setRaidScoopLock) game.setRaidScoopLock(false);
    else game.raidScoopLock = false;
    setHeldVisible(true);
    setAimVisible(true);
    bus.emit('hint', 'raid');
  };

  function resolveCursorPoint(inp) {
    const hit = game.waterHit(inp.nx, inp.ny);
    if (hit) {
      // Refine intersection if cursor ray passed through elevated stone bank (y > 0) before reaching y = 0
      if (spot.heightFn && cam.position.y > 0.35) {
        for (let s = 0.35; s <= 1.0; s += 0.16) {
          const tx = lerp(cam.position.x, hit.x, s);
          const ty = lerp(cam.position.y, hit.y, s);
          const tz = lerp(cam.position.z, hit.z, s);
          const wyS = water.heightAt(tx, tz, game.time);
          const surfY = Math.max(wyS, spot.heightFn(tx, tz));
          if (ty <= surfY + 0.02) return V[0].set(tx, surfY, tz);
        }
      }
      return V[0].copy(hit);
    }
    // Horizon fallback when cursor points above water horizon: project out past MAX_REACH so it clamps cleanly at 8.8m
    const fallbackYaw = game.camYaw - clamp((inp.nx || 0) * 0.65, -0.75, 0.75);
    const dir = yawDir(fallbackYaw, 0, V[1]);
    return V[0].set(cam.position.x + dir.x * (MAX_REACH + 1.6), 0, cam.position.z + dir.z * (MAX_REACH + 1.6));
  }

  R.startTargetScoop = (target, opts = {}) => {
    if (!target || !target.f || !target.f.group) return false;
    const pos = target.f.group.position.clone();
    pos.y = water.heightAt(pos.x, pos.z, game.time) - 0.04;
    R.state = 'netting';
    R.nettingT = 0;
    R.cool = opts.cool != null ? opts.cool : 1.95;
    const initialOk = opts.ok !== false;
    if (!initialOk) target.dart = 1.8;
    R.follow = initialOk ? target : null;
    scatterNearFish(pos.x, pos.z, 1.6, initialOk ? target : null);
    R.hideIdleRigForScoop();
    sfx.whoosh(0.55);
    fx.splash(pos.x, pos.z, 0.52);
    water.addRipple(pos.x, pos.z, 0.62);
    const sp = SPECIES[target.id];
    const hintCatch = sp
      ? (target.cm ? makeFishLen(target.id, sp, target.cm) : makeCatch(target.id, sp, target.q))
      : null;
    game.netScoop(pos, () => {
      if (typeof opts.onScoopEnd === 'function') {
        opts.onScoopEnd();
        return;
      }
      if (!initialOk) {
        bus.emit('toast', 'netMiss');
        R.restoreReadyFromScoop();
        return;
      }
      target.alive = false;
      target.f.group.visible = false;
      target.f.group.userData.keepHidden = true;
      if (target.guardHalo) target.guardHalo.visible = false;
      R.follow = null;
      R.steals++;
      const c = hintCatch || makeCatch(target.id, sp, target.q);
      c.stolen = true;
      R.state = 'reveal';
      if (game.setRaidScoopLock) game.setRaidScoopLock(false);
      else game.raidScoopLock = false;
      bus.emit('landed', c);
    }, hintCatch, {
      raid: true,
      raidTarget: target,
      raidOk: initialOk,
      holdLockOnEnd: !!opts.holdLockOnEnd
    });
    return true;
  };

  function scatterNearFish(wx, wz, radius = 1.8, exclude = null) {
    if (!spot.fishes) return;
    for (const s of spot.fishes) {
      if (!s.alive || s === exclude) continue;
      const dx = s.f.group.position.x - wx, dz = s.f.group.position.z - wz;
      const d = Math.hypot(dx, dz);
      if (d < radius) {
        s.dart = Math.max(s.dart || 0, 1.85);
        if (d > 1e-3) {
          const push = (1 - d / (radius + 0.25)) * 2.5;
          s.fleeVx = (s.fleeVx || 0) + (dx / d) * push;
          s.fleeVz = (s.fleeVz || 0) + (dz / d) * push;
        }
      }
    }
  }

  R.update = (dt, inp) => {
    R.t += dt;
    if (R.rod) R.rod.tremble = 0;
    if (R.line) R.line.vib = 0;
    R.cool = Math.max(0, R.cool - dt);
    R.poleBump = Math.max(0, (R.poleBump || 0) - dt * 4.5);

    if (R.state !== 'ready' || scoopActiveNow()) {
      if (R.state === 'netting') {
        R.nettingT = (R.nettingT || 0) + dt;
        // Fail-open safety guard ONLY after netAnim + async steal timeout have completely finished
        if (R.nettingT > 6.5 && !game.netAnim) {
          R.restoreReadyFromScoop();
          return;
        }
      }
      R.hideIdleRigForScoop();
      return;
    }

    setHeldVisible(true);
    setAimVisible(true);

    const rawHit = resolveCursorPoint(inp);
    const ox = cam.position.x, oz = cam.position.z;
    const dx = rawHit.x - ox, dz = rawHit.z - oz;
    const rawDist = Math.hypot(dx, dz);
    const tooFar = rawDist > MAX_REACH;
    const clampedDist = Math.min(rawDist, MAX_REACH);
    const invD = rawDist > 1e-4 ? 1 / rawDist : 0;
    const aimX = tooFar ? ox + dx * invD * MAX_REACH : rawHit.x;
    const aimZ = tooFar ? oz + dz * invD * MAX_REACH : rawHit.z;

    const wy = water.heightAt(aimX, aimZ, game.time);
    const groundY = spot.heightFn ? spot.heightFn(aimX, aimZ) : -1;
    const onShore = groundY > wy - 0.15;

    // Update 8.8m fine dashed sector arc on the water surface centered on player
    const pondYaw = Math.atan2(ox - 0, oz - (-6.5)); // toward pond center (0, -6.5) -> yaw ~ 0
    for (let i = 0; i < arcDashes.length; i++) {
      const ad = arcDashes[i];
      const worldYaw = pondYaw + ad.ang;
      const sx = -Math.sin(worldYaw), sz = -Math.cos(worldYaw);
      const px = ox + sx * MAX_REACH, pz = oz + sz * MAX_REACH;
      const wyA = water.heightAt(px, pz, game.time);
      const gyA = spot.heightFn ? spot.heightFn(px, pz) : -1;
      const overWater = gyA <= wyA - 0.08;
      ad.mesh.visible = ad.edgeFade > 0.05 && (overWater || Math.abs(gyA - wyA) < 0.42);
      ad.mesh.position.set(px, Math.max(wyA, gyA) + 0.026, pz);
      ad.mesh.rotation.set(-Math.PI / 2, 0, -worldYaw);
    }
    const nearEdgeK = smooth(5.8, MAX_REACH, rawDist);
    arcMat.color.setHex(tooFar ? COL_OUT : 0x9be6ff);
    arcMat.opacity = lerp(0.32, 0.78, nearEdgeK);

    // Evaluate the 4 aiming states
    R.hover = null;
    let ringCol = COL_READY;
    let pulseScale = 1.0;
    let bestLock = null, bestLockDist = HOOP_R + 0.04;
    let bestGuard = null, bestGuardDist = HOOP_R + 0.08;

    if (!tooFar && !onShore && spot.fishes) {
      for (const s of spot.fishes) {
        if (!s.alive || s.f.group.visible === false) continue;
        const fd = Math.hypot(s.f.group.position.x - aimX, s.f.group.position.z - aimZ);
        if (s.guarded) {
          if (fd < bestGuardDist) { bestGuardDist = fd; bestGuard = s; }
        } else if (fd < bestLockDist) {
          bestLockDist = fd; bestLock = s;
        }
      }
    }

    if (tooFar || onShore) {
      // State 4: Red-orange out-of-range or shore-stone blocked ring
      ringCol = COL_OUT;
      pulseScale = 1 + Math.sin(R.t * 5.0) * 0.025;
      R.raidStatus = { kind: 'out', reason: tooFar ? 'far' : 'shore', dist: rawDist };
    } else if (bestLock && (!bestGuard || bestLockDist <= bestGuardDist + 0.08)) {
      // State 1: Emerald lock ring (unguarded live fish inside net hoop)
      ringCol = COL_LOCK;
      pulseScale = 1 + Math.sin(R.t * 8.0) * 0.06;
      R.hover = bestLock;
      R.raidStatus = { kind: 'lock', fishId: bestLock.id, dist: clampedDist, offset: bestLockDist };
    } else if (bestGuard) {
      // State 3: Amber-gold anti-theft shield ring
      ringCol = COL_GUARD;
      pulseScale = 1 + Math.sin(R.t * 6.2) * 0.045;
      R.hover = bestGuard;
      R.raidStatus = { kind: 'guarded', fishId: bestGuard.id, dist: clampedDist };
    } else {
      // State 2: Cyan-blue always-visible water standby ring
      ringCol = COL_READY;
      pulseScale = 1 + Math.sin(R.t * 3.2) * 0.02;
      R.raidStatus = { kind: 'ready', dist: clampedDist };
    }

    const ringY = Math.max(wy, groundY) + 0.028;
    aimGroup.position.set(aimX, ringY, aimZ);
    aimGroup.scale.setScalar(pulseScale);
    outerGroup.rotation.y = R.t * (R.raidStatus.kind === 'lock' ? 0.85 : 0.28);
    innerMat.color.setHex(ringCol);
    outerMat.color.setHex(ringCol);
    fillMat.color.setHex(ringCol);
    innerMat.opacity = R.raidStatus.kind === 'lock' ? 0.96 : 0.86;
    fillMat.opacity = R.raidStatus.kind === 'lock' ? 0.22 : R.raidStatus.kind === 'ready' ? 0.12 : 0.17;

    // Pose first-person 3D held bamboo landing net smoothly toward the water aim point
    const targetWorld = V[2].set(aimX, ringY, aimZ);
    if (!aimInit) { smoothAim.copy(targetWorld); aimInit = true; }
    else smoothAim.lerp(targetWorld, 1 - Math.exp(-12 * dt));

    const camRight = V[3].set(1, 0, 0).applyQuaternion(cam.quaternion);
    const camUp = V[4].set(0, 1, 0).applyQuaternion(cam.quaternion);
    const camFwd = V[5].set(0, 0, -1).applyQuaternion(cam.quaternion);
    const swayX = Math.sin(R.t * 1.7) * 0.004;
    const swayY = Math.cos(R.t * 2.1) * 0.005 - Math.sin(R.poleBump * Math.PI) * 0.035;
    const buttPos = V[6].copy(cam.position)
      .addScaledVector(camRight, 0.32 + swayX)
      .addScaledVector(camUp, -0.34 + swayY)
      .addScaledVector(camFwd, -0.14 - Math.sin(R.poleBump * Math.PI) * 0.06);
    heldNet.position.copy(buttPos);
    // Aim pole smoothly halfway between forward gaze and water reticle so hoop stays framed in lower-right view,
    // and lift the hoop cleanly above the bluestone pond rim & shore ground so the held bamboo net never clips!
    const poleLook = V[7].copy(cam.position).addScaledVector(camFwd, 3.6).lerp(smoothAim, 0.62);
    poleLook.y = lerp(buttPos.y - 0.38, smoothAim.y + 0.35, 0.55);
    const lookDir = V[8].subVectors(poleLook, buttPos);
    if (lookDir.lengthSq() > 1e-5) {
      lookDir.normalize();
      for (const dSample of [0.95, 1.45, 1.92]) {
        const sx = buttPos.x + lookDir.x * dSample;
        const sz = buttPos.z + lookDir.z * dSample;
        const gY = spot.heightFn ? spot.heightFn(sx, sz) : -99;
        const wY = water.heightAt(sx, sz, game.time);
        const minSafeY = Math.max(wY + 0.14, gY + 0.28);
        const curY = buttPos.y + lookDir.y * dSample;
        if (curY < minSafeY) {
          poleLook.y += (minSafeY - curY) * (2.2 / dSample);
          lookDir.subVectors(poleLook, buttPos).normalize();
        }
      }
    }
    heldNet.lookAt(poleLook);

    // Handle left-click interaction across all 4 states — never unresponsive!
    if (inp.pressed && R.cool <= 0 && !game.uiBlock && !game.photo) {
      const st = R.raidStatus.kind;
      if (st === 'out') {
        R.cool = 0.28;
        R.poleBump = 1;
        if (sfx.wrong) sfx.wrong(); else sfx.tick();
        bus.emit('toast', R.raidStatus.reason === 'far' ? 'raidTooFar' : 'raidOnShore');
        return;
      }
      if (st === 'guarded' && bestGuard) {
        if (bestGuard.pondId && game.social && game.social.raidClick && game.social.raidClick(R, bestGuard)) return;
        R.cool = 0.38;
        R.poleBump = 1;
        bestGuard.guardPulse = 1.0;
        water.addRipple(aimX, aimZ, 0.32);
        if (sfx.wrong) sfx.wrong(); else sfx.tick();
        bus.emit('toast', 'raidGuarded');
        return;
      }
      if (st === 'ready') {
        // Empty-water scoop: real 1.85s locked net lunge + splash + startle nearby fish within 1.8m!
        R.state = 'netting';
        R.nettingT = 0;
        R.cool = 1.90;
        const splashPos = new THREE.Vector3(aimX, wy - 0.04, aimZ);
        R.hideIdleRigForScoop();
        sfx.whoosh(0.48);
        if (sfx.splash) sfx.splash(0.45);
        fx.splash(aimX, aimZ, 0.58);
        water.addRipple(aimX, aimZ, 0.68);
        scatterNearFish(aimX, aimZ, 1.8);
        bus.emit('toast', 'raidSplashMiss');
        game.netScoop(splashPos, () => {
          R.restoreReadyFromScoop();
        }, null, { raid: true, raidOk: false });
        return;
      }
      if (st === 'lock' && bestLock) {
        if (bestLock.pondId && game.social && game.social.raidClick && game.social.raidClick(R, bestLock)) return;
        if (R.steals >= 2) { bus.emit('toast', 'caught'); return; }
        const ok = bestLockDist < 0.48 ? true : Math.random() < 0.82;
        R.startTargetScoop(bestLock, { ok, cool: 1.95 });
      }
    }
  };
  R.afterReveal = () => {
    R.restoreReadyFromScoop();
    if (R.steals >= 2) {
      runRaidShowdown(game, (stats) => {
        bus.emit('raid-caught', stats);
      });
    }
  };
  R.pipInfo = () => null;
  R.dispose = () => {
    if (game.setRaidScoopLock) game.setRaidScoopLock(false);
    else game.raidScoopLock = false;
    if (offZone) offZone();
    scene.remove(heldNet, aimGroup, reachArc);
    if (heldNet.userData.meshTex) heldNet.userData.meshTex.dispose();
    disposeTree(heldNet);
    disposeTree(aimGroup);
    disposeTree(reachArc);
  };
  R.reset();
  return R;
}

export const MODE_BUILDERS = { tai: createTai, lure: createLureMode, raid: createRaid };
