/* Procedural fish. Each species is a set of numbers: body outline, cross-section, fins
   and skin. One generator builds every fish, so a new species is a table row, not a
   new model. Local space: +z is the snout, +y the back, length 1 from snout to tail tip. */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, seeded } from './core_slimshi.js';
import { SEAFOOD_LOOKS, buildSeafood } from './seafood_slimshi.js';
import { applyOptionalCustomStem, customCutoutAlphaTex, customNormalTex, customTexRecord, FISH_SKIN_MAP, hasOptionalCustomStem, shouldSkipOptionalHDMaps } from './customtex_slimshi.js';

const FIN_RAYS_STEM = 'fish_fin_membrane_rays';
const FIN_NORMAL_STEM = 'fish_fin_rays_normal_map';
const GILL_DETAIL_STEM = 'fish_operculum_gill_plate';
const BODY_SCALE_NORMAL_STEM = 'fish_scales_normal_diamond';
const LARGE_CARP_SCALE_NORMAL_STEM = 'fish_scales_large_carp_normal_map';
const FINE_SCALE_NORMAL_STEM = 'fish_scales_fine_trout_normal_map';
const EYE_IRIS_STEM = 'fish_eye_gold_iris_crystalline';
const MOUTH_PALATE_STEM = 'fish_mouth_palate_cartilage';
const BELLY_PEARL_STEM = 'fish_belly_pearlescent_ventral';
const FIN_CUTOUT_CARP_STEM = 'fish_fin_caudal_forked_carp_cutout';
const FIN_CUTOUT_TROUT_STEM = 'fish_fin_caudal_speckled_trout_grouper_cutout';
const FIN_CUTOUT_PELAGIC_STEM = 'fish_fin_caudal_pelagic_lunate_sickle_cutout';
const FIN_CUTOUT_PECTORAL_STEM = 'fish_fin_pectoral_gossamer_fan_cutout';
const MOUTH_CYPRINID_STEM = 'fish_mouth_cyprinid_protrusible_lips_uv';
const MOUTH_PREDATOR_STEM = 'fish_mouth_predator_toothed_jaw_gill_uv';
const MOUTH_PALATE_NORMAL_STEM = 'fish_mouth_lips_palate_normal_map';
const OPERCULUM_NACRE_STEM = 'fish_head_operculum_nacreous_cheek_uv';
const OPERCULUM_PORES_NORMAL_STEM = 'fish_head_operculum_sensory_pores_normal_map';
const IRIS_KOI_STEM = 'fish_eye_iris_koi_carp_rubygold';
const IRIS_PELAGIC_STEM = 'fish_eye_iris_pelagic_silver_sapphire';
const IRIS_PREDATOR_STEM = 'fish_eye_iris_predator_emerald_amber';

const SPECIES_SKIN_STEMS = {
  crucian: 'skin_crucian_wild_gold',
  carp: 'skin_carp_yellowriver_bronze',
  grasscarp: 'skin_grasscarp_brass',
  blackcarp: 'skin_blackcarp_obsidian',
  bream: 'skin_bream_silver_slate',
  sharpbelly: 'skin_sharpbelly_silver_flash',
  loach: 'skin_catfish_eel_mucus',
  tilapia: 'skin_tilapia_banded',
  bass: 'skin_bass_pike_olive',
  culter: 'skin_culter_mirror_chrome',
  mandarin: 'skin_mandarin_leopard',
  snakehead: 'skin_snakehead_python',
  koi: 'skin_koi_kohaku_calico',
  goldenkoi: 'skin_mahi_dorado_gold',
  seabass: 'skin_seabass_sevenstar_spotted',
  seabream: 'skin_snapper_red_gold',
  grouper: 'skin_grouper_coral_bars',
  skipjack: 'skin_skipjack_belly_stripes',
  bluefin: 'skin_bluefin_pelagic_indigo',
  marlin: 'skin_marlin_cobalt_bars',
  hairtail: 'skin_hairtail_mirror_chrome',
  bighead: 'skin_bighead_marble_mottled',
  rainbow: 'skin_trout_speckled',
  browntrout: 'skin_trout_speckled',
  char: 'skin_char_arctic_crimson',
  salmon: 'skin_salmon_silver_atlantic',
  pike: 'skin_pike_spotted_green',
  perch: 'skin_perch_tiger_bars',
  walleye: 'skin_walleye_gold_olive',
  burbot: 'skin_burbot_leopard_amber',
  catfish: 'skin_catfish_eel_mucus',
  mackerel: 'skin_mackerel_emerald_tiger',
  yellowtail: 'skin_mahi_dorado_gold',
  giant: 'skin_giant_ancient_obsidian',
  topmouth: 'skin_topmouth_nuptial_rainbow',
  sardine: 'skin_horsemackerel_scute_lateral',
  horsemackerel: 'skin_horsemackerel_scute_lateral'
};

const LARGE_CARP_SCALE_LOOKS = new Set(['carp', 'crucian', 'grasscarp', 'blackcarp', 'koi', 'goldenkoi', 'bream', 'tilapia']);
const FINE_SCALE_LOOKS = new Set([
  'rainbow', 'browntrout', 'char', 'salmon',
  'culter', 'topmouth', 'sharpbelly',
  'bass', 'perch', 'walleye', 'pike',
  'bluefin', 'skipjack', 'marlin', 'mackerel', 'yellowtail', 'sardine', 'horsemackerel',
  'seabass', 'seabream', 'grouper'
]);
const CYPRINID_LIP_LOOKS = new Set([
  'carp', 'crucian', 'koi', 'goldenkoi', 'grasscarp', 'blackcarp', 'bream',
  'giant', 'tilapia', 'seabream', 'loach', 'catfish', 'burbot', 'bighead', 'topmouth'
]);
const PELAGIC_NOSE_LOOKS = new Set([
  'bluefin', 'skipjack', 'mackerel', 'yellowtail', 'culter', 'sharpbelly',
  'sardine', 'horsemackerel', 'marlin'
]);
const RAM_VENT_LOOKS = new Set(['bluefin', 'skipjack', 'marlin', 'mackerel']);
const PREDATOR_JAW_LOOKS = new Set([
  'bass', 'mandarin', 'grouper', 'pike', 'walleye', 'perch', 'snakehead',
  'rainbow', 'browntrout', 'char', 'salmon', 'seabass', 'hairtail'
]);
const SALMONID_JAW_LOOKS = new Set(['rainbow', 'browntrout', 'char', 'salmon']);

function anatomyGuildOf(lookId) {
  if (PELAGIC_NOSE_LOOKS.has(lookId)) return 'pelagic';
  if (PREDATOR_JAW_LOOKS.has(lookId)) return 'predator';
  return 'cyprinid';
}
/* Oral-architecture guild: mouth *shape* wins over pelagic-skin grouping so 翘嘴 / carp
   lips never collapse into a tuna bullet cone. */
function mouthGuildOf(L, lookId) {
  return oralArchetypeOf(lookId, L);
}
function irisStemFor(lookId) {
  const g = anatomyGuildOf(lookId);
  if (g === 'pelagic') return IRIS_PELAGIC_STEM;
  if (g === 'predator') return IRIS_PREDATOR_STEM;
  return IRIS_KOI_STEM;
}
function mouthUvStemFor(lookId) {
  return anatomyGuildOf(lookId) === 'predator' ? MOUTH_PREDATOR_STEM : MOUTH_CYPRINID_STEM;
}
function finCutoutStemFor(lookId, spiny) {
  if (PELAGIC_NOSE_LOOKS.has(lookId)) return FIN_CUTOUT_PELAGIC_STEM;
  if (PREDATOR_JAW_LOOKS.has(lookId) || SALMONID_JAW_LOOKS.has(lookId)) return FIN_CUTOUT_TROUT_STEM;
  if (!spiny) return FIN_CUTOUT_PECTORAL_STEM;
  return FIN_CUTOUT_CARP_STEM;
}

function resolveOptionalStem(raw) {
  if (!raw) return null;
  const clean = String(raw).replace(/\.(jpg|png)$/i, '').replace(/_slimshi$/i, '');
  if (hasOptionalCustomStem(clean)) return clean;
  return null;
}

function resolveSkinStem(lookId) {
  const direct = resolveOptionalStem(`skin_${lookId}`);
  if (direct) return direct;
  const mapped = FISH_SKIN_MAP && FISH_SKIN_MAP[lookId] ? resolveOptionalStem(FISH_SKIN_MAP[lookId]) : null;
  if (mapped && lookId !== 'carp') return mapped;
  return resolveOptionalStem(SPECIES_SKIN_STEMS[lookId]);
}

function bodyScaleNormalStemFor(lookId, L) {
  if (!L || L.scale <= 0) return null;
  if (LARGE_CARP_SCALE_LOOKS.has(lookId)) return resolveOptionalStem(LARGE_CARP_SCALE_NORMAL_STEM) || resolveOptionalStem(BODY_SCALE_NORMAL_STEM);
  if (FINE_SCALE_LOOKS.has(lookId)) return resolveOptionalStem(FINE_SCALE_NORMAL_STEM) || resolveOptionalStem(BODY_SCALE_NORMAL_STEM);
  return resolveOptionalStem(BODY_SCALE_NORMAL_STEM);
}

const deferredFishAssetTasks = [];
const deferredFishAssetTaskKeys = new Set();
const DEFAULT_PRELOAD_LOOKS = ['bluefin', 'giant', 'crucian', 'carp'];
let deferFishAssetMutations = false;
const fishPerfHints = {
  mobile: detectMobileFishPath(),
  fastPath: false,
  software: false
};

function nowMs() {
  return (typeof performance !== 'undefined' && performance && typeof performance.now === 'function')
    ? performance.now()
    : Date.now();
}

function detectMobileFishPath() {
  try {
    if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) return true;
  } catch (_) { /* ignore */ }
  const w = typeof window !== 'undefined' ? window.innerWidth || 0 : 0;
  const h = typeof window !== 'undefined' ? window.innerHeight || 0 : 0;
  const shortEdge = Math.min(w || 0, h || 0);
  return shortEdge > 0 && shortEdge < 760;
}

function fishFastPath() {
  return !!(fishPerfHints.mobile || fishPerfHints.fastPath);
}

function fishSkinResolution() {
  if (fishPerfHints.software) return { width: 256, height: 128 };
  return fishFastPath() ? { width: 512, height: 256 } : { width: 1024, height: 512 };
}

function fishFinResolution() {
  if (fishPerfHints.software) return 128;
  return fishFastPath() ? 256 : 512;
}

export function setFishPerfHints({ mobile = null, fastPath = null, software = null } = {}) {
  if (mobile != null) fishPerfHints.mobile = !!mobile;
  if (fastPath != null) fishPerfHints.fastPath = !!fastPath;
  if (software != null) fishPerfHints.software = !!software;
  return { ...fishPerfHints };
}

export function setFishAssetMutationDefer(defer) {
  deferFishAssetMutations = !!defer;
}

export function flushDeferredFishAssetWork(limit = Infinity) {
  const opts = (limit && typeof limit === 'object')
    ? limit
    : { maxTasks: limit, budgetMs: Number.POSITIVE_INFINITY };
  const max = Number.isFinite(opts.maxTasks) ? Math.max(0, Math.floor(opts.maxTasks)) : Number.POSITIVE_INFINITY;
  const budgetMs = Number.isFinite(opts.budgetMs) ? Math.max(0, opts.budgetMs) : Number.POSITIVE_INFINITY;
  const deadline = nowMs() + budgetMs;
  let n = 0;
  while (deferredFishAssetTasks.length > 0 && n < max && nowMs() < deadline) {
    const task = deferredFishAssetTasks.shift();
    if (!task) continue;
    let done = true;
    try {
      if (typeof task.step === 'function') done = task.step(deadline) !== false;
      else if (typeof task.fn === 'function') task.fn();
    } catch (_) {
      done = true;
    }
    if (done) {
      if (task.key) deferredFishAssetTaskKeys.delete(task.key);
    } else {
      deferredFishAssetTasks.push(task);
    }
    n++;
  }
  return n;
}

export function fishAssetWarmStatus() {
  return {
    deferred: deferredFishAssetTasks.length,
    ready: deferredFishAssetTasks.length === 0
  };
}

function runOrDeferFishAssetTask(key, fn) {
  if (!deferFishAssetMutations) {
    fn();
    return true;
  }
  if (key && deferredFishAssetTaskKeys.has(key)) return false;
  if (key) deferredFishAssetTaskKeys.add(key);
  deferredFishAssetTasks.push({
    key,
    step() {
      fn();
      return true;
    }
  });
  return false;
}

function queueLookTextureRequests(lookId) {
  const k = LOOKS[lookId] ? lookId : 'crucian';
  const L = LOOKS[k];
  if (!L) return;
  const skipOptional = shouldSkipOptionalHDMaps();
  warmFishLook(k, 1);
  const customStem = resolveSkinStem(k);
  if (customStem) {
    customTexRecord(`${customStem}_slimshi.jpg`, { srgb: true });
    if (!skipOptional) customTexRecord(`${customStem}_slimshi.jpg`, { srgb: false });
  }
  const scaleNormalStem = bodyScaleNormalStemFor(k, L);
  if (scaleNormalStem) {
    customNormalTex(scaleNormalStem, {
      repeat: [1, 2],
      clampEdge: false,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.MirroredRepeatWrapping
    });
  }
  const finNormalStem = resolveOptionalStem(FIN_NORMAL_STEM);
  if (finNormalStem) {
    customNormalTex(finNormalStem, {
      repeat: [1, 1],
      clampEdge: true,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping
    });
  }
  const finStem = resolveOptionalStem(FIN_RAYS_STEM);
  if (finStem) {
    customTexRecord(`${finStem}_slimshi.jpg`, { srgb: true });
    if (!skipOptional) customTexRecord(`${finStem}_slimshi.jpg`, { srgb: false });
  }
  const gillStem = resolveOptionalStem(GILL_DETAIL_STEM);
  if (gillStem) {
    customTexRecord(`${gillStem}_slimshi.jpg`, { srgb: true });
    if (!skipOptional) customTexRecord(`${gillStem}_slimshi.jpg`, { srgb: false });
  }
  const palateStem = resolveOptionalStem(MOUTH_PALATE_STEM);
  if (palateStem) {
    customTexRecord(`${palateStem}_slimshi.jpg`, { srgb: true });
    if (!skipOptional) customTexRecord(`${palateStem}_slimshi.jpg`, { srgb: false });
  }
  const bellyStem = L.scale > 0 ? resolveOptionalStem(BELLY_PEARL_STEM) : null;
  if (bellyStem && !skipOptional) {
    customTexRecord(`${bellyStem}_slimshi.jpg`, { srgb: true });
  }
  const irisStem = resolveOptionalStem(irisStemFor(k)) || resolveOptionalStem(EYE_IRIS_STEM);
  if (irisStem) customTexRecord(irisStem, { srgb: true, clampEdge: true });
  const finCut = resolveOptionalStem(finCutoutStemFor(k, false)) || resolveOptionalStem(finCutoutStemFor(k, true));
  if (finCut) customTexRecord(finCut, { srgb: true, clampEdge: true });
  const mouthStem = resolveOptionalStem(mouthUvStemFor(k));
  if (mouthStem) customTexRecord(mouthStem, { srgb: true });
  const nacreStem = resolveOptionalStem(OPERCULUM_NACRE_STEM);
  if (nacreStem) customTexRecord(nacreStem, { srgb: true });
  const palateNrm = resolveOptionalStem(MOUTH_PALATE_NORMAL_STEM);
  if (palateNrm) customNormalTex(palateNrm, { clampEdge: true });
  const poreNrm = resolveOptionalStem(OPERCULUM_PORES_NORMAL_STEM);
  if (poreNrm) customNormalTex(poreNrm, { clampEdge: true });
}

export function preloadSpotFishAssets(lookIds = []) {
  const wanted = new Set(DEFAULT_PRELOAD_LOOKS);
  for (const lookId of lookIds || []) if (lookId) wanted.add(lookId);
  for (const lookId of wanted) queueLookTextureRequests(lookId);
  return wanted.size;
}

/* ---------- species visuals ---------- */

// h: half body height (of length), w: half width, p: where the body is deepest (0 tail .. 1 snout)
export const LOOKS = {
  crucian:   { h: 0.21, belly: 0.17, w: 0.075, p: 0.56, ped: 0.05, snout: 0.02, blunt: 0.75, mouth: 'terminal', n: 2.3,
               back: '#3e3c26', flank: '#a88a4e', belly2: '#e6e4dc', silver: 0.62, scale: 0.065, lateral: true,
               fin: '#6a5e48', finA: 0.82, caudal: 'forked', dorsal: 'long', pattern: null },
  carp:      { h: 0.17, belly: 0.14, w: 0.085, p: 0.56, ped: 0.045, snout: 0.03, blunt: 0.7, mouth: 'inferior', n: 2.2,
               back: '#4b4630', flank: '#b8913e', belly2: '#ecdcae', silver: 0.25, scale: 0.075, lateral: true,
               fin: '#86583a', finA: 0.85, caudal: 'forked', dorsal: 'long', barbels: true, pattern: null },
  grasscarp: { h: 0.12, belly: 0.11, w: 0.075, p: 0.55, ped: 0.04, snout: 0.03, blunt: 0.6, mouth: 'terminal', n: 2.1,
               back: '#3d4a34', flank: '#9c9260', belly2: '#e6dfc4', silver: 0.35, scale: 0.06, lateral: true,
               fin: '#7a7450', finA: 0.8, caudal: 'forked', dorsal: 'short', pattern: null },
  blackcarp: { h: 0.12, belly: 0.11, w: 0.08, p: 0.55, ped: 0.04, snout: 0.03, blunt: 0.62, mouth: 'terminal', n: 2.1,
               back: '#1b2124', flank: '#353d40', belly2: '#8b9194', silver: 0.15, scale: 0.06, lateral: true,
               fin: '#1c2225', finA: 0.9, caudal: 'forked', dorsal: 'short', pattern: null },
  bream:     { h: 0.25, belly: 0.2, w: 0.055, p: 0.55, ped: 0.04, snout: 0.02, blunt: 0.8, mouth: 'terminal', n: 2.6,
               back: '#4a5452', flank: '#c4c8c2', belly2: '#f0f0ea', silver: 0.85, scale: 0.045, lateral: true,
               fin: '#7a8486', finA: 0.7, caudal: 'forked', dorsal: 'short', pattern: null },
  sharpbelly:{ h: 0.09, belly: 0.085, w: 0.04, p: 0.55, ped: 0.03, snout: 0.02, blunt: 0.5, mouth: 'upturned', n: 2.3,
               back: '#5a6a68', flank: '#d6dcd8', belly2: '#f4f6f2', silver: 0.95, scale: 0.03, lateral: true,
               fin: '#c8ccc4', finA: 0.55, caudal: 'forked', dorsal: 'short', pattern: null },
  loach:     { h: 0.055, belly: 0.05, w: 0.05, p: 0.5, ped: 0.035, snout: 0.02, blunt: 0.4, mouth: 'inferior', n: 2.0,
               back: '#5a5034', flank: '#8a7c50', belly2: '#c8bc94', silver: 0.05, scale: 0.0, lateral: false,
               fin: '#7a6c48', finA: 0.7, caudal: 'round', dorsal: 'small', barbels: true, pattern: { type: 'speckle', color: '#3a3020' } },
  tilapia:   { h: 0.2, belly: 0.16, w: 0.07, p: 0.55, ped: 0.06, snout: 0.03, blunt: 0.65, mouth: 'terminal', n: 2.3,
               back: '#3e4646', flank: '#808a86', belly2: '#d0d4cc', silver: 0.3, scale: 0.06, lateral: true,
               fin: '#5a6060', finA: 0.85, caudal: 'truncate', dorsal: 'spiny', pattern: { type: 'bars', color: '#2c3232', count: 8, alpha: 0.35 } },
  bass:      { backTo: 0.38, h: 0.15, belly: 0.13, w: 0.075, p: 0.58, ped: 0.06, snout: 0.05, blunt: 0.55, mouth: 'big', n: 2.2,
               back: '#2f3d24', flank: '#7f8a4e', belly2: '#e6e2c6', silver: 0.15, scale: 0.05, lateral: false,
               fin: '#5e6a3a', finA: 0.85, caudal: 'truncate', dorsal: 'spiny', pattern: { type: 'stripe', color: '#22301a', alpha: 0.75 } },
  culter:    { h: 0.1, belly: 0.11, w: 0.045, p: 0.5, ped: 0.035, snout: 0.03, blunt: 0.45, mouth: 'upturned', n: 2.4,
               back: '#4c5a5e', flank: '#d2d8d6', belly2: '#f6f6f2', silver: 1.0, scale: 0.03, lateral: true,
               fin: '#b8a8a0', finA: 0.6, caudal: 'forked', dorsal: 'short', pattern: null },
  mandarin:  { h: 0.17, belly: 0.13, w: 0.07, p: 0.52, ped: 0.06, snout: 0.05, blunt: 0.5, mouth: 'big', n: 2.2,
               back: '#5a5030', flank: '#a89660', belly2: '#e8dcb6', silver: 0.1, scale: 0.035, lateral: false,
               fin: '#7a6a40', finA: 0.85, caudal: 'round', dorsal: 'spiny', pattern: { type: 'blotch', color: '#2a2214', alpha: 0.8 } },
  snakehead: { h: 0.085, belly: 0.08, w: 0.07, p: 0.5, ped: 0.06, snout: 0.05, blunt: 0.45, mouth: 'big', n: 2.0,
               back: '#2c3026', flank: '#6a6c52', belly2: '#c6c4ac', silver: 0.05, scale: 0.04, lateral: false,
               fin: '#3c4030', finA: 0.9, caudal: 'round', dorsal: 'ribbon', pattern: { type: 'blotch', color: '#14170f', alpha: 0.85 } },
  koi:       { h: 0.16, belly: 0.14, w: 0.085, p: 0.55, ped: 0.05, snout: 0.03, blunt: 0.7, mouth: 'inferior', n: 2.2,
               back: '#eee9df', flank: '#f4efe5', belly2: '#fbf8f1', silver: 0.25, scale: 0.075, lateral: false,
               fin: '#f2e9dd', finA: 0.7, caudal: 'forked', dorsal: 'long', barbels: true, pattern: { type: 'koi', color: '#e2481a', ink: '#171310' } },
  goldenkoi: { h: 0.16, belly: 0.14, w: 0.085, p: 0.55, ped: 0.05, snout: 0.03, blunt: 0.7, mouth: 'inferior', n: 2.2,
               back: '#d89a20', flank: '#f2c040', belly2: '#fae7a8', silver: 0.9, scale: 0.075, lateral: false,
               fin: '#f0c048', finA: 0.7, caudal: 'forked', dorsal: 'long', barbels: true, pattern: null, gold: true },
  seabass:   { backTo: 0.37, h: 0.13, belly: 0.12, w: 0.065, p: 0.55, ped: 0.05, snout: 0.04, blunt: 0.5, mouth: 'big', n: 2.2,
               back: '#3e4c56', flank: '#bcc6ca', belly2: '#f2f4f2', silver: 0.9, scale: 0.035, lateral: true,
               fin: '#8a949a', finA: 0.75, caudal: 'forked', dorsal: 'spiny', pattern: { type: 'spots', color: '#2a3036', size: 0.008, count: 60, top: true } },
  seabream:  { h: 0.22, belly: 0.17, w: 0.065, p: 0.58, ped: 0.05, snout: 0.03, blunt: 0.75, mouth: 'terminal', n: 2.4,
               back: '#c8585a', flank: '#e8908c', belly2: '#f6e4de', silver: 0.55, scale: 0.045, lateral: true,
               fin: '#e07a72', finA: 0.75, caudal: 'forked', dorsal: 'spiny', pattern: { type: 'spots', color: '#5aa8e0', size: 0.006, count: 70, top: true, glow: true } },
  grouper:   { h: 0.16, belly: 0.14, w: 0.09, p: 0.55, ped: 0.07, snout: 0.05, blunt: 0.5, mouth: 'big', n: 2.1,
               back: '#5a3e2a', flank: '#9a6c48', belly2: '#d8b896', silver: 0.05, scale: 0.03, lateral: false,
               fin: '#6a4a32', finA: 0.9, caudal: 'round', dorsal: 'spiny', pattern: { type: 'blotch', color: '#3a2416', alpha: 0.7 } },
  skipjack:  { backTo: 0.4, h: 0.14, belly: 0.13, w: 0.1, p: 0.52, ped: 0.025, snout: 0.03, blunt: 0.55, mouth: 'terminal', n: 2.0,
               back: '#1c2c4a', flank: '#7c8ea8', belly2: '#eef0f2', silver: 0.95, scale: 0.0, lateral: false,
               fin: '#2a3440', finA: 0.95, caudal: 'lunate', dorsal: 'tuna', finlets: true, pattern: { type: 'bellystripes', color: '#2a3446' } },
  bluefin:   { h: 0.15, belly: 0.14, w: 0.11, p: 0.5, ped: 0.022, snout: 0.03, blunt: 0.55, mouth: 'terminal', n: 2.0,
               back: '#0e1c3a', flank: '#6a7e9a', belly2: '#eef0f4', silver: 1.0, scale: 0.0, lateral: false,
               fin: '#1a2640', finA: 0.95, caudal: 'lunate', dorsal: 'tuna', finlets: true, pattern: { type: 'dots', color: '#dfe6ee' } },
  marlin:    { h: 0.1, belly: 0.09, w: 0.06, p: 0.5, ped: 0.02, snout: 0.02, blunt: 0.4, mouth: 'terminal', n: 2.1,
               back: '#12244a', flank: '#5a7ab0', belly2: '#eef2f6', silver: 0.9, scale: 0.0, lateral: false,
               fin: '#1e3a7a', finA: 0.9, caudal: 'lunate', dorsal: 'sail', bill: true, pattern: { type: 'bars', color: '#7ab0f0', count: 14, alpha: 0.45, glow: true } },
  hairtail:  { h: 0.045, belly: 0.04, w: 0.012, p: 0.75, ped: 0.004, snout: 0.02, blunt: 0.35, mouth: 'big', n: 2.8,
               back: '#c8d0d8', flank: '#e6ecf0', belly2: '#f6f8fa', silver: 1.0, scale: 0.0, lateral: false,
               fin: '#d8e0e6', finA: 0.5, caudal: 'none', dorsal: 'ribbon', pattern: null },
  bighead:   { h: 0.14, belly: 0.13, w: 0.08, p: 0.62, ped: 0.045, snout: 0.06, blunt: 0.4, mouth: 'upturned', n: 2.2,
               back: '#3a4040', flank: '#8a9090', belly2: '#e0e2de', silver: 0.4, scale: 0.025, lateral: true,
               fin: '#5a6060', finA: 0.8, caudal: 'forked', dorsal: 'short', head: 1.35, pattern: { type: 'blotch', color: '#2a3030', alpha: 0.35 } },
  rainbow:   { backTo: 0.36, h: 0.11, belly: 0.1, w: 0.06, p: 0.52, ped: 0.042, snout: 0.03, blunt: 0.5, mouth: 'terminal', n: 2.2,
               back: '#4a5a4a', flank: '#c8ccc0', belly2: '#f2f0ea', silver: 0.7, scale: 0.0, lateral: false,
               fin: '#9a9a88', finA: 0.8, caudal: 'truncate', dorsal: 'short', adipose: true, pattern: { type: 'pinkband', color: '#d87888', spot: '#1e221c' } },
  browntrout:{ h: 0.12, belly: 0.11, w: 0.065, p: 0.52, ped: 0.045, snout: 0.03, blunt: 0.5, mouth: 'big', n: 2.2,
               back: '#5a4a2a', flank: '#b89a58', belly2: '#efe0b0', silver: 0.25, scale: 0.0, lateral: false,
               fin: '#8a7040', finA: 0.85, caudal: 'truncate', dorsal: 'short', adipose: true, pattern: { type: 'halo', color: '#1c1610', red: '#c83a24' } },
  char:      { h: 0.11, belly: 0.1, w: 0.06, p: 0.52, ped: 0.042, snout: 0.03, blunt: 0.5, mouth: 'terminal', n: 2.2,
               back: '#3a4a3a', flank: '#5e6e52', belly2: '#e8784a', silver: 0.15, scale: 0.0, lateral: false,
               fin: '#d86a3a', finA: 0.9, finEdge: true, caudal: 'truncate', dorsal: 'short', adipose: true, pattern: { type: 'paleSpots', color: '#e8d8a8' } },
  salmon:    { h: 0.12, belly: 0.11, w: 0.065, p: 0.52, ped: 0.035, snout: 0.035, blunt: 0.45, mouth: 'terminal', n: 2.2,
               back: '#3a4a58', flank: '#c8d0d4', belly2: '#f6f8f8', silver: 0.95, scale: 0.0, lateral: true,
               fin: '#6a7478', finA: 0.8, caudal: 'truncate', dorsal: 'short', adipose: true, pattern: { type: 'spots', color: '#1e2630', size: 0.005, count: 70, top: true } },
  pike:      { h: 0.07, belly: 0.065, w: 0.055, p: 0.4, ped: 0.04, snout: 0.03, blunt: 0.32, mouth: 'big', n: 2.0, flat: 0.52, snoutW: 1.85,
               back: '#3a4a2a', flank: '#6e7e48', belly2: '#e8e8c8', silver: 0.1, scale: 0.03, lateral: false,
               fin: '#7a6a3a', finA: 0.9, caudal: 'forked', dorsal: 'rear', pattern: { type: 'beans', color: '#d8d8a0' } },
  perch:     { h: 0.15, belly: 0.12, w: 0.06, p: 0.55, ped: 0.05, snout: 0.03, blunt: 0.5, mouth: 'big', n: 2.2,
               back: '#4a5a2a', flank: '#a8b058', belly2: '#ece8c8', silver: 0.15, scale: 0.035, lateral: false,
               fin: '#d8582a', finA: 0.85, caudal: 'forked', dorsal: 'spiny', pattern: { type: 'bars', color: '#1e2614', count: 6, alpha: 0.7 } },
  walleye:   { h: 0.1, belly: 0.09, w: 0.06, p: 0.52, ped: 0.04, snout: 0.035, blunt: 0.4, mouth: 'big', n: 2.2, bigEye: 1.5, glassEye: true,
               back: '#5a5430', flank: '#a89858', belly2: '#ece6cc', silver: 0.35, scale: 0.03, lateral: false,
               fin: '#8a8050', finA: 0.85, caudal: 'forked', dorsal: 'spiny', pattern: { type: 'blotch', color: '#3a3418', alpha: 0.5 } },
  burbot:    { h: 0.06, belly: 0.06, w: 0.06, p: 0.6, ped: 0.035, snout: 0.035, blunt: 0.5, mouth: 'big', n: 2.0, flat: 0.3,
               back: '#4a4230', flank: '#7a6c48', belly2: '#c8bc98', silver: 0.05, scale: 0.0, lateral: false, barbels: true,
               fin: '#5a5030', finA: 0.9, caudal: 'round', dorsal: 'ribbon', longAnal: true, pattern: { type: 'blotch', color: '#2a2214', alpha: 0.7 } },
  catfish:   { h: 0.08, belly: 0.08, w: 0.08, p: 0.66, ped: 0.04, snout: 0.05, blunt: 0.6, mouth: 'big', n: 2.0, flat: 0.55, head: 1.2,
               back: '#2c2a26', flank: '#4a463c', belly2: '#c8c2b0', silver: 0.05, scale: 0.0, lateral: false, barbels: true, barbelLen: 2.6,
               fin: '#3a362e', finA: 0.9, caudal: 'truncate', dorsal: 'small', longAnal: true, pattern: { type: 'speckle', color: '#1a1814' } },
  mackerel:  { backTo: 0.35, h: 0.09, belly: 0.085, w: 0.06, p: 0.5, ped: 0.022, snout: 0.03, blunt: 0.45, mouth: 'terminal', n: 2.1,
               back: '#3a8a8e', flank: '#a8c4c6', belly2: '#f4f6f4', silver: 0.8, scale: 0.0, lateral: false,
               fin: '#4a6a70', finA: 0.8, caudal: 'forked', dorsal: 'tuna', finlets: true, pattern: { type: 'wavy', color: '#06171c' } },
  yellowtail:{ backTo: 0.35, h: 0.12, belly: 0.11, w: 0.075, p: 0.5, ped: 0.025, snout: 0.035, blunt: 0.5, mouth: 'terminal', n: 2.1,
               back: '#3a5a7a', flank: '#c8d4dc', belly2: '#f4f6f6', silver: 0.9, scale: 0.0, lateral: false,
               fin: '#e8c040', finA: 0.85, caudal: 'forked', dorsal: 'tuna', pattern: { type: 'stripeY', color: '#f0c838' } },
  giant:     { h: 0.13, belly: 0.12, w: 0.085, p: 0.55, ped: 0.045, snout: 0.03, blunt: 0.62, mouth: 'terminal', n: 2.1,
               back: '#0f1416', flank: '#2a3236', belly2: '#6a7276', silver: 0.25, scale: 0.07, lateral: true,
               fin: '#121618', finA: 0.95, caudal: 'forked', dorsal: 'short', pattern: { type: 'scars', color: '#8a9498' } },
  topmouth:  { h: 0.075, belly: 0.07, w: 0.032, p: 0.52, ped: 0.025, snout: 0.015, blunt: 0.55, mouth: 'terminal', n: 2.2,
               back: '#6a6248', flank: '#b8ae8a', belly2: '#e8e2cc', silver: 0.5, scale: 0.022, lateral: true,
               fin: '#8a8264', finA: 0.6, caudal: 'forked', dorsal: 'short', pattern: { type: 'stripe', color: '#4a4430', alpha: 0.55 } },
  sardine:   { backTo: 0.34, h: 0.075, belly: 0.07, w: 0.05, p: 0.5, ped: 0.02, snout: 0.02, blunt: 0.55, mouth: 'terminal', n: 2.1,
               back: '#2e5a74', flank: '#c6d4d8', belly2: '#f4f7f4', silver: 1.0, scale: 0.0, lateral: false,
               fin: '#9aa8a8', finA: 0.55, caudal: 'forked', dorsal: 'short', pattern: { type: 'dots', color: '#1a2a34' } },
  horsemackerel: { backTo: 0.36, h: 0.1, belly: 0.095, w: 0.055, p: 0.5, ped: 0.022, snout: 0.025, blunt: 0.5, mouth: 'terminal', n: 2.1,
               back: '#3a6a80', flank: '#c2ccce', belly2: '#f2f4f2', silver: 0.95, scale: 0.0, lateral: true,
               fin: '#8a9a9c', finA: 0.6, caudal: 'forked', dorsal: 'short', pattern: null },
  // shellfish and squid for the kitchen: built by seafood_slimshi.js through the same entry
  ...SEAFOOD_LOOKS
};

/* 10 anatomically distinct oral archetypes. Mouth *shape* wins over pelagic-skin grouping so
   翘嘴 never collapses into a tuna bullet cone, carp never shares a bass bucket, and pike
   keeps a spatulate duckbill instead of a pinched cone. */
const ORAL_ARCH_LOOKS = Object.freeze({
  culter: 'sky_scoop', sharpbelly: 'sky_scoop', bighead: 'sky_scoop',
  carp: 'inferior_cushion', koi: 'inferior_cushion', goldenkoi: 'inferior_cushion', loach: 'inferior_cushion',
  blackcarp: 'cyprinid_crusher', grasscarp: 'cyprinid_crusher', giant: 'cyprinid_crusher',
  crucian: 'cyprinid_dainty', bream: 'cyprinid_dainty', topmouth: 'cyprinid_dainty',
  bass: 'bucket_maxilla', mandarin: 'bucket_maxilla', grouper: 'bucket_maxilla', seabass: 'bucket_maxilla',
  catfish: 'wide_crescent', burbot: 'wide_crescent', snakehead: 'wide_crescent',
  pike: 'duckbill_pike',
  salmon: 'salmonid_kype', browntrout: 'salmonid_kype', rainbow: 'salmonid_kype', char: 'salmonid_kype',
  hairtail: 'fang_blade', walleye: 'fang_blade', perch: 'fang_blade',
  seabream: 'reef_crusher', tilapia: 'reef_crusher',
  bluefin: 'pelagic_torpedo', skipjack: 'pelagic_torpedo', yellowtail: 'pelagic_torpedo',
  mackerel: 'pelagic_torpedo', sardine: 'pelagic_torpedo', horsemackerel: 'pelagic_torpedo',
  marlin: 'billfish_spear'
});

export function oralArchetypeOf(lookId, L) {
  if (lookId && ORAL_ARCH_LOOKS[lookId]) return ORAL_ARCH_LOOKS[lookId];
  const m = L && L.mouth;
  if (m === 'upturned') return 'sky_scoop';
  if (m === 'inferior') return 'inferior_cushion';
  if (m === 'big') return 'bucket_maxilla';
  return 'cyprinid_dainty';
}

/* Teeth, per look: [count per jaw half, length] for the upper and lower jaw, an optional pair
   of canines at the front, and how many rows. Restricted strictly to genuinely toothy hunters;
   sparse, fine, natural bone-ivory fangs rather than dense white combs. */
const TEETH = {
  pike:       { up: [5, 0.0016], lo: [7, 0.0028], canine: 0.0038, rows: 1 },
  hairtail:   { up: [5, 0.0034], lo: [6, 0.0028], canine: 0.0076, rows: 1 },
  walleye:    { up: [6, 0.0017], lo: [6, 0.0018], canine: 0.0038, rows: 1 },
  salmon:     { up: [6, 0.0019], lo: [6, 0.0019], rows: 1 },
  browntrout: { up: [6, 0.0019], lo: [6, 0.0019], rows: 1 },
  char:       { up: [6, 0.0020], lo: [6, 0.0020], rows: 1 }
};

/* How each body swims: tail-tip half amplitude at cruise (of body length), the body wave's
   length (body lengths) and the amplitude envelope along the body. Tunas keep the body stiff
   and drive a narrow peduncle; carps and basses bend the rear half; eel-like fish (loach,
   hairtail, burbot, snakehead, catfish) carry a short wave from the head back. */
const STYLES = {
  // c: the envelope E(s) = c0 + c1 s + c2 s² + c3 s³ over s = 0 (snout) .. 1 (tail tip), E(1) = 1
  thunniform:     { amp: 0.060, lam: 1.25, c: [0.08, -0.2, 0, 1.12] },
  carangiform:    { amp: 0.075, lam: 1.0, c: [0.2, -0.825, 1.625, 0] },
  subcarangiform: { amp: 0.085, lam: 0.85, c: [0.3, -0.9, 1.6, 0] },
  anguilliform:   { amp: 0.095, lam: 0.62, c: [0.3, -0.2, 0.9, 0] }
};
const EEL = ['loach', 'hairtail', 'burbot', 'snakehead', 'catfish'];
function styleOf(L, id) {
  if (L.swim) return STYLES[L.swim];
  if (L.finlets || L.caudal === 'lunate') return STYLES.thunniform;
  if (EEL.includes(id)) return STYLES.anguilliform;
  if (L.backTo && L.caudal === 'forked') return STYLES.carangiform;
  return STYLES.subcarangiform;
}
// subtle premaxilla mobility on cyprinids when parting the jaws (compact, never a protruding tube)
const PROTRUDE = { carp: 0.0065, crucian: 0.0045, koi: 0.0065, goldenkoi: 0.0065, grasscarp: 0.003, blackcarp: 0.0035, bream: 0.0055, tilapia: 0.004, giant: 0.005, bighead: 0.0025 };

/* ---------- outline helpers ---------- */

function bump(u, p, a0, amax, a1, e1 = 1, e2 = 1) {
  if (u <= p) return a0 + (amax - a0) * Math.pow(Math.sin((Math.PI / 2) * (u / p)), e1);
  return a1 + (amax - a1) * Math.pow(Math.cos((Math.PI / 2) * ((u - p) / (1 - p))), e2);
}

const BODY_TAIL = -0.33;   // where the body meets the caudal fin
const SNOUT = 0.5;

function outline(L) {
  const head = L.head || 1;
  const a = lerp(1.2, 2.5, L.blunt);           // low: pointed head, high: blunt head
  const rise = (u, p, ped, amax) => {          // slender tail stalk, then the body
    const t = clamp(u / p, 0, 1);
    const sm = t * t * (3 - 2 * t);
    return ped + (amax - ped) * Math.pow(sm, 0.7);
  };
  const fall = (u, p, amax, tip) => {          // forehead slope to the snout
    const t = clamp((u - p) / (1 - p), 0, 1);
    return tip + (amax - tip) * Math.pow(Math.max(0, 1 - Math.pow(t, a)), 0.8);
  };
  const prof = (u, p, ped, amax, tip) => (u <= p ? rise(u, p, ped, amax) : fall(u, p, amax, tip));
  return {
    top: (u) => prof(u, L.p, L.ped, L.h, L.snout * head),
    bot: (u) => prof(u, L.p - 0.05, L.ped * 0.9, L.belly, L.snout * 0.7 * head),
    wid: (u) => prof(u, L.p + 0.04, L.ped * 0.5, L.w, L.snout * 0.55) * (u > 0.75 ? lerp(1, head, (u - 0.75) / 0.25) : 1),
    z: (u) => lerp(BODY_TAIL, SNOUT, u)
  };
}

/* ---------- skin painting ---------- */

const skinCache = new Map();

function fillFlatNormalCanvas(ctx, w, h) {
  ctx.fillStyle = 'rgb(128,128,255)';
  ctx.fillRect(0, 0, w, h);
}

function createQueuedNormalRebuildTask({
  key,
  bg,
  ng,
  normalTex,
  width,
  height,
  onBeforeFinish = null,
  onDone = null
} = {}) {
  const state = {
    initialized: false,
    y: 0,
    src: null,
    img: null,
    data: null
  };
  return {
    key,
    step(deadline) {
      if (!state.initialized) {
        state.initialized = true;
        state.src = bg.getImageData(0, 0, width, height).data;
        state.img = ng.createImageData(width, height);
        state.data = state.img.data;
      }
      const k = 2.2;
      while (state.y < height && nowMs() < deadline - 0.2) {
        const rowStop = Math.min(height, state.y + Math.max(2, Math.floor(height / 30)));
        for (; state.y < rowStop; state.y++) {
          const src = state.src;
          const d = state.data;
          const y0 = state.y * width * 4;
          const ym = ((state.y + height - 1) % height) * width * 4;
          const yp = ((state.y + 1) % height) * width * 4;
          for (let x = 0; x < width; x++) {
            const x0 = x * 4;
            const xm = ((x + width - 1) % width) * 4;
            const xp = ((x + 1) % width) * 4;
            const dx = ((src[y0 + xp] - src[y0 + xm]) / 255) * k;
            const dy = ((src[yp + x0] - src[ym + x0]) / 255) * k;
            const il = 1 / Math.hypot(dx, dy, 1);
            const o = (state.y * width + x) * 4;
            d[o] = (-dx * il * 0.5 + 0.5) * 255;
            d[o + 1] = (dy * il * 0.5 + 0.5) * 255;
            d[o + 2] = (il * 0.5 + 0.5) * 255;
            d[o + 3] = 255;
          }
        }
        if (state.y < height) return false;
      }
      if (state.y < height) return false;
      if (onBeforeFinish) onBeforeFinish();
      ng.putImageData(state.img, 0, 0);
      normalTex.needsUpdate = true;
      if (onDone) onDone();
      return true;
    }
  };
}

function createQueuedRowTask({ key, init, stepRow, finish, rowsPerSlice = 6 } = {}) {
  const state = {
    initialized: false,
    row: 0,
    totalRows: 0,
    rowsPerSlice
  };
  return {
    key,
    step(deadline) {
      if (!state.initialized) {
        state.initialized = true;
        const info = init ? (init() || {}) : {};
        Object.assign(state, info);
      }
      while (state.row < state.totalRows && nowMs() < deadline - 0.2) {
        const stop = Math.min(state.totalRows, state.row + state.rowsPerSlice);
        for (; state.row < stop; state.row++) stepRow(state, state.row);
        if (state.row < state.totalRows) return false;
      }
      if (state.row < state.totalRows) return false;
      if (finish) finish(state);
      return true;
    }
  };
}

function paintSkin(id, L, variant = 0) {
  const key = `${id}-${variant}`;
  if (skinCache.has(key)) return skinCache.get(key);
  bindOral(id, L);
  const { width: W, height: H } = fishSkinResolution();
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  const b = document.createElement('canvas'); b.width = W; b.height = H;
  const bg = b.getContext('2d', { willReadFrequently: true });
  const rng = seeded(id.length * 97 + variant * 13 + 5);
  // v: 0 belly → 0.5 back → 1 belly (both sides). x: 0 tail → 1 snout
  const grad = g.createLinearGradient(0, 0, 0, H);
  // how far down the flank the dark back reaches (0.5 = only the ridge): open-water fish carry
  // their dark back well down the sides, bottom feeders less
  const bt = L.backTo ?? 0.42, ft = Math.max(0.19, bt - 0.14);
  const cBelly = new THREE.Color(L.belly2);
  const cPearl = cBelly.clone().lerp(new THREE.Color('#ffffff'), 0.28 + L.silver * 0.22);
  const cFlank = new THREE.Color(L.flank);
  const cMid = cBelly.clone().lerp(cFlank, 0.46);
  const cUpper = cFlank.clone().lerp(new THREE.Color(L.back), 0.54);
  const cBack = new THREE.Color(L.back);
  const cCrest = cBack.clone().multiplyScalar(0.78);
  const hex = (col) => `#${col.getHexString()}`;
  const vBelly = Math.min(0.15, ft * 0.58), vLow = (vBelly + ft) * 0.5, vUp = (ft + bt) * 0.5;
  const halfStops = [
    [0, hex(cPearl)], [vBelly * 0.55, L.belly2], [vBelly, L.belly2],
    [vLow, hex(cMid)], [ft, L.flank], [vUp, hex(cUpper)], [bt, L.back], [0.475, hex(cCrest)]
  ];
  halfStops.forEach(([o, col]) => grad.addColorStop(o, col));
  grad.addColorStop(0.5, hex(cCrest));
  for (let i = halfStops.length - 1; i >= 0; i--) {
    const [o, col] = halfStops[i];
    if (o > 0) grad.addColorStop(1 - o, col);
    else grad.addColorStop(1, col);
  }
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  bg.fillStyle = '#808080'; bg.fillRect(0, 0, W, H);

  // subtle longitudinal vitality: brighter pearlescent abdomen and slightly deeper caudal peduncle
  {
    const lg = g.createLinearGradient(0, 0, W, 0);
    lg.addColorStop(0, 'rgba(12,14,10,0.08)');
    lg.addColorStop(0.22, 'rgba(0,0,0,0)');
    lg.addColorStop(0.58, `rgba(255,252,244,${(0.03 + L.silver * 0.04).toFixed(3)})`);
    lg.addColorStop(0.88, 'rgba(0,0,0,0)');
    lg.addColorStop(1, 'rgba(14,12,8,0.05)');
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
  }

  const mirror = (fn) => { fn(false); fn(true); };
  const Y = (v, flip) => (flip ? 1 - v : v) * H;

  // lateral metallic guanine sheen band + ventral pearlescent glow (natural countershading luster)
  mirror((f) => {
    const sheenC = L.gold
      ? [255, 224, 128]
      : L.silver > 0.55
        ? [226, 242, 252]
        : [248, 236, 204];
    const sheenA = 0.07 + L.silver * 0.16 + (L.gold ? 0.1 : 0);
    const vTop = Math.min(0.41, bt - 0.01), vMid = lerp(ft, bt, 0.38), vBot = Math.max(0.13, ft - 0.07);
    const sg = g.createLinearGradient(0, Y(vBot, f), 0, Y(vTop, f));
    sg.addColorStop(0, `rgba(${sheenC[0]},${sheenC[1]},${sheenC[2]},0)`);
    sg.addColorStop(0.42, `rgba(${sheenC[0]},${sheenC[1]},${sheenC[2]},${sheenA.toFixed(3)})`);
    sg.addColorStop(0.68, `rgba(255,255,250,${(sheenA * 0.65).toFixed(3)})`);
    sg.addColorStop(1, `rgba(${sheenC[0]},${sheenC[1]},${sheenC[2]},0)`);
    g.fillStyle = sg;
    const yA = Math.min(Y(vBot, f), Y(vTop, f)), yH = Math.abs(Y(vTop, f) - Y(vBot, f));
    g.fillRect(0, yA, W * 0.84, yH);
    // focused specular ribbon along the mid-flank ridge
    const rg2 = g.createLinearGradient(0, Y(vMid - 0.035, f), 0, Y(vMid + 0.035, f));
    rg2.addColorStop(0, 'rgba(255,255,252,0)');
    rg2.addColorStop(0.5, `rgba(255,255,252,${(0.035 + L.silver * 0.085).toFixed(3)})`);
    rg2.addColorStop(1, 'rgba(255,255,252,0)');
    g.fillStyle = rg2;
    g.fillRect(W * 0.04, Math.min(Y(vMid - 0.035, f), Y(vMid + 0.035, f)), W * 0.74, Math.abs(Y(vMid + 0.035, f) - Y(vMid - 0.035, f)));
  });

  // fine grain so no two square centimetres are the same colour; the blotches stay small,
  // because a soft 40-pixel disc on a 30 cm fish reads as a smudge
  for (let i = 0; i < 3200; i++) {
    const x = rng() * W, y = rng() * H, r = 1.5 + rng() * 6.5;
    g.fillStyle = `rgba(${rng() > 0.52 ? '255,255,244' : '8,10,6'},${0.007 + rng() * 0.020})`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }

  // patterns
  const P = L.pattern;
  if (P) {
    g.save();
    if (P.type === 'stripe') {
      // a lateral band of joined blotches: a smooth outline, soft edges, wider at mid-body
      mirror((f) => {
        g.save();
        g.fillStyle = P.color; g.globalAlpha = P.alpha;
        g.filter = 'blur(2.5px)';
        g.beginPath();
        const top = [], bot = [];
        for (let x = 0; x <= W * 0.8; x += 8) {
          const t = x / W;
          const c = 0.3 + Math.sin(t * 7) * 0.008;
          const hh = 0.028 + 0.012 * Math.sin(t * 9 + 1) + 0.01 * Math.max(0, Math.sin(t * 31 + 2)) + (rng() - 0.5) * 0.006;
          top.push([x, c - hh * 0.5]); bot.push([x, c + hh * 0.5]);
        }
        top.forEach(([x, v], i) => (i ? g.lineTo(x, Y(v, f)) : g.moveTo(x, Y(v, f))));
        for (let i = bot.length - 1; i >= 0; i--) g.lineTo(bot[i][0], Y(bot[i][1], f));
        g.closePath(); g.fill();
        g.restore();
      });
    } else if (P.type === 'bars') {
      mirror((f) => {
        g.fillStyle = P.color; g.globalAlpha = P.alpha;
        for (let i = 0; i < P.count; i++) {
          const x = (0.1 + 0.75 * i / P.count) * W;
          g.beginPath();
          g.ellipse(x, Y(0.35, f), W * 0.018, H * 0.12, 0, 0, Math.PI * 2);
          g.fill();
        }
      });
    } else if (P.type === 'blotch') {
      mirror((f) => {
        g.fillStyle = P.color;
        for (let i = 0; i < 60; i++) {
          const x = rng() * W * 0.85, v = 0.2 + rng() * 0.3;
          g.globalAlpha = P.alpha * (0.4 + rng() * 0.6);
          g.beginPath(); g.ellipse(x, Y(v, f), 10 + rng() * 28, 6 + rng() * 18, rng() * 3, 0, Math.PI * 2); g.fill();
        }
      });
    } else if (P.type === 'spots' || P.type === 'dots') {
      mirror((f) => {
        g.fillStyle = P.color;
        const n = P.count || 80;
        for (let i = 0; i < n; i++) {
          // dots: the pale spots and broken lines on a tuna's silver lower flank
          const x = (0.1 + rng() * 0.75) * W, v = P.type === 'dots' ? 0.10 + rng() * 0.17 : P.top ? 0.28 + rng() * 0.2 : 0.15 + rng() * 0.33;
          g.globalAlpha = 0.6 + rng() * 0.4;
          const r = (P.size || 0.005) * W * (0.6 + rng() * 0.8);
          g.beginPath(); g.arc(x, Y(v, f), r, 0, Math.PI * 2); g.fill();
        }
      });
    } else if (P.type === 'speckle') {
      g.fillStyle = P.color;
      for (let i = 0; i < 1600; i++) {
        const u = rng() * 0.94;
        g.globalAlpha = (0.3 + rng() * 0.4) * (1 - smooth01(0.84, 0.94, u));
        g.fillRect(u * W, rng() * H, 2 + rng() * 3, 2 + rng() * 3);
      }
      g.globalAlpha = 1;
    } else if (P.type === 'bellystripes') {
      mirror((f) => {
        // four to six bold dark stripes along the silver lower flank, converging toward the tail
        g.strokeStyle = P.color; g.globalAlpha = 0.85; g.lineWidth = 12; g.lineCap = 'round';
        for (let i = 0; i < 5; i++) {
          g.beginPath();
          for (let x = 0.12 * W; x < 0.82 * W; x += 8) {
            const u = x / W;
            g.lineTo(x, Y(0.07 + i * 0.045 * (0.55 + 0.45 * u) + Math.sin(x * 0.012 + i) * 0.003, f));
          }
          g.stroke();
        }
      });
    } else if (P.type === 'koi') {
      // koi are not symmetric: each side is painted with its own hard-edged plates of beni, so
      // one side can carry a big patch over the shoulder that the other side does not
      for (const f of [false, true]) {
        const plates = f
          ? [[0.30, 0.36, 0.125, 0.10, -0.25], [0.52, 0.28, 0.075, 0.07, 0.45], [0.70, 0.40, 0.055, 0.05, 0.3]]
          : [[0.22, 0.31, 0.105, 0.085, 0.4], [0.42, 0.40, 0.085, 0.085, -0.2], [0.60, 0.30, 0.06, 0.055, 0.6], [0.78, 0.36, 0.045, 0.045, 0]];
        for (const [cx, cv, ru, rv, rot] of plates) {
          g.fillStyle = P.color; g.globalAlpha = 0.97;
          g.beginPath();
          const N = 54, pts = [];
          for (let k = 0; k <= N; k++) {
            const a = (k / N) * Math.PI * 2;
            const wob = 1 + 0.12 * Math.sin(a * 3 + cx * 9) + 0.06 * Math.sin(a * 7 + cv * 5);
            const pu = Math.cos(a) * ru * wob, pv = Math.sin(a) * rv * wob;
            const u = cx + pu * Math.cos(rot) - pv * Math.sin(rot);
            const v = cv + pu * Math.sin(rot) * 0.45 + pv * Math.cos(rot);
            pts.push([u * W, Y(v, f)]);
          }
          pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
          g.closePath(); g.fill();
        }
        g.fillStyle = P.ink; g.globalAlpha = 0.95;
        for (let k = 0; k < 3; k++) {
          const x = (0.15 + rng() * 0.6) * W, v = 0.19 + rng() * 0.16;
          g.beginPath(); g.ellipse(x, Y(v, f), 7 + rng() * 12, 5 + rng() * 9, rng() * 3, 0, Math.PI * 2); g.fill();
        }
        g.globalAlpha = 1;
      }
    } else if (P.type === 'pinkband') {
      // rainbow trout: a broad rose band down the flank, strongest at the lateral line and
      // fading out at both ends, with dark spots above it and on the tail, never on the belly
      mirror((f) => {
        const gr = g.createLinearGradient(0, Y(0.255, f), 0, Y(0.36, f));
        gr.addColorStop(0, 'rgba(232,150,150,0)');
        gr.addColorStop(0.35, 'rgba(226,124,136,0.72)');
        gr.addColorStop(0.6, 'rgba(214,98,112,0.55)');
        gr.addColorStop(1, 'rgba(214,98,112,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(0, Y(0.255, f)); g.lineTo(W * 0.85, Y(0.27, f));
        g.lineTo(W * 0.87, Y(0.36, f)); g.lineTo(0, Y(0.36, f)); g.closePath(); g.fill();
        // a thin, brighter line right on the lateral line
        g.strokeStyle = 'rgba(226,96,110,0.55)'; g.lineWidth = 3;
        g.beginPath();
        for (let x = W * 0.04; x < W * 0.84; x += 8) g.lineTo(x, Y(0.262 + Math.sin(x / W * 3.2) * 0.01, f));
        g.stroke();
        g.fillStyle = P.spot;
        for (let i = 0; i < 150; i++) {
          const x = (0.06 + rng() * 0.86) * W, v = 0.30 + rng() * 0.17;
          g.globalAlpha = 0.5 + rng() * 0.45;
          g.beginPath(); g.ellipse(x, Y(v, f), 2.2 + rng() * 2.6, 1.8 + rng() * 2.2, rng() * 3, 0, Math.PI * 2); g.fill();
        }
        // spots crowd the tail
        for (let i = 0; i < 60; i++) {
          const x = rng() * W * 0.22, v = 0.19 + rng() * 0.24;
          g.globalAlpha = 0.45 + rng() * 0.4;
          g.beginPath(); g.arc(x, Y(v, f), 1.8 + rng() * 2.2, 0, Math.PI * 2); g.fill();
        }
        g.globalAlpha = 1;
      });
    } else if (P.type === 'halo') {
      mirror((f) => {
        for (let i = 0; i < 70; i++) {
          const x = (0.08 + rng() * 0.8) * W, v = 0.22 + rng() * 0.26, red = rng() < 0.35;
          if (red) { g.fillStyle = 'rgba(240,230,200,0.85)'; g.beginPath(); g.arc(x, Y(v, f), 9, 0, Math.PI * 2); g.fill(); }
          g.fillStyle = red ? P.red : P.color; g.globalAlpha = 0.85; g.beginPath(); g.arc(x, Y(v, f), red ? 5.5 : 4 + rng() * 3, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
        }
      });
    } else if (P.type === 'paleSpots' || P.type === 'beans') {
      mirror((f) => {
        g.fillStyle = P.color;
        for (let i = 0; i < (P.type === 'beans' ? 120 : 90); i++) {
          const x = (0.05 + rng() * 0.85) * W, v = 0.18 + rng() * 0.3;
          g.globalAlpha = 0.75; g.beginPath();
          if (P.type === 'beans') g.ellipse(x, Y(v, f), 9 + rng() * 6, 3.5 + rng() * 2, 0, 0, Math.PI * 2); else g.arc(x, Y(v, f), 3 + rng() * 3, 0, Math.PI * 2);
          g.fill();
        }
        g.globalAlpha = 1;
      });
    } else if (P.type === 'wavy') {
      // mackerel: some thirty dark, wavy, oblique bars from the dorsal ridge down to the
      // middle of the flank, some forking, with a clean silver flank below them
      mirror((f) => {
        g.strokeStyle = P.color; g.lineCap = 'round'; g.lineJoin = 'round';
        for (let i = 0; i < 30; i++) {
          const x0 = (0.05 + i * 0.026 + (rng() - 0.5) * 0.008) * W;
          const amp = 3.5 + rng() * 2.5, ph = rng() * 6.28, lean = 30 + rng() * 14;
          const bot = 0.295 + rng() * 0.04, top = 0.5;
          g.lineWidth = 4.2 + rng() * 2.4;
          g.globalAlpha = 0.72 + rng() * 0.25;
          g.beginPath();
          for (let v = top; v >= bot; v -= 0.006) {
            const k = (top - v);
            g.lineTo(x0 + Math.sin(k * 95 + ph) * amp - k * lean, Y(v, f));
          }
          g.stroke();
          if (rng() < 0.35) {
            const vf = bot + 0.04 + rng() * 0.04, k = top - vf;
            const xf = x0 + Math.sin(k * 95 + ph) * amp - k * lean;
            g.lineWidth *= 0.75;
            g.beginPath(); g.moveTo(xf, Y(vf, f));
            for (let d = 0; d < 0.05; d += 0.006) g.lineTo(xf + 6 + d * 120 + Math.sin(d * 120) * 3, Y(vf - d, f));
            g.stroke();
          }
        }
        g.globalAlpha = 1;
      });
    } else if (P.type === 'stripeY') {
      mirror((f) => {
        const gr = g.createLinearGradient(0, Y(0.3, f), 0, Y(0.36, f));
        gr.addColorStop(0, 'rgba(240,200,56,0)'); gr.addColorStop(0.5, 'rgba(240,200,56,0.9)'); gr.addColorStop(1, 'rgba(240,200,56,0)');
        g.fillStyle = gr; g.fillRect(0, Math.min(Y(0.3, f), Y(0.36, f)), W * 0.88, Math.abs(Y(0.36, f) - Y(0.3, f)));
      });
    } else if (P.type === 'scars') {
      g.strokeStyle = P.color; g.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        g.globalAlpha = 0.25 + rng() * 0.3;
        const x = rng() * W * 0.8, y = rng() * H;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + 20 + rng() * 60, y + (rng() - 0.5) * 30); g.stroke();
      }
    }
    g.restore();
  }

  // scales: overlapping arcs; the dark edge of each scale sells the size of the fish. Rows
  // wander and every scale differs a little in size, tone and edge, or the flank reads as a
  // net; the head (gill cover forward) has none, and they fade out toward the belly.
  if (L.scale > 0) {
    const sx = L.scale * W * 0.42, sy = L.scale * H * 0.5;
    for (let row = -1; row < H / sy + 1; row++) {
      for (let col = -1; col < W / sx + 1; col++) {
        const x = col * sx + (row % 2) * sx * 0.5 + (rng() - 0.5) * sx * 0.16;
        const y = row * sy + Math.sin(col * 0.35 + row) * sy * 0.11 + (rng() - 0.5) * sy * 0.11;
        if (x > W * 0.735) continue;
        const v = y / H, belly = Math.min(v, 1 - v);         // 0 at the belly, 0.5 on the back
        const k = Math.min(1, Math.max(0, (belly - 0.05) / 0.14)) * Math.min(1, (W * 0.735 - x) / (W * 0.07));
        if (k <= 0.02) continue;
        const rr = sx * (0.56 + rng() * 0.12);
        const a0 = -Math.PI * (0.36 + rng() * 0.11), a1 = Math.PI * (0.36 + rng() * 0.11);
        // subtle guanine iridescence variation per scale pocket
        const shimmer = rng();
        g.fillStyle = shimmer > 0.48
          ? `rgba(${L.silver > 0.5 ? '238,248,255' : '255,250,232'},${(0.018 + rng() * 0.036) * k})`
          : `rgba(14,16,10,${(0.015 + rng() * 0.032) * k})`;
        g.beginPath(); g.arc(x - sx * 0.06, y, rr * 0.88, 0, Math.PI * 2); g.fill();
        // fine longitudinal scale radii grooves on medium/large scales
        if (sx > 13) {
          g.strokeStyle = `rgba(255,252,240,${0.032 * k})`;
          g.lineWidth = 0.85;
          for (const da of [-0.22, 0, 0.22]) {
            g.beginPath();
            g.moveTo(x - rr * 0.52, y + Math.sin(da) * rr * 0.18);
            g.lineTo(x + Math.cos(da) * rr * 0.86, y + Math.sin(da) * rr * 0.72);
            g.stroke();
          }
        }
        // imbricated pocket shadow behind the exposed posterior margin
        g.strokeStyle = `rgba(20,18,12,${(0.042 + rng() * 0.058) * k})`;
        g.lineWidth = Math.max(1, sx * (0.045 + rng() * 0.038));
        g.beginPath(); g.arc(x, y, rr, a0, a1); g.stroke();
        // crisp wet guanine rim micro-highlight catching light on the scale edge
        const rimGlow = (0.055 + L.silver * 0.055 + rng() * 0.03) * k;
        g.strokeStyle = `rgba(255,254,245,${rimGlow.toFixed(3)})`;
        g.lineWidth = Math.max(0.9, sx * 0.032);
        g.beginPath(); g.arc(x - sx * 0.055, y, rr * 0.88, a0 * 0.86, a1 * 0.86); g.stroke();
        // relief map: domed imbricated scale plate stepping down into the pocket
        bg.fillStyle = `rgba(158,158,158,${0.42 * k})`;
        bg.beginPath(); g.arc(x, y, 0, 0, 0); bg.arc(x - sx * 0.18, y, rr * 0.70, 0, Math.PI * 2); bg.fill();
        bg.strokeStyle = `rgba(196,196,196,${0.36 * k})`; bg.lineWidth = Math.max(1, sx * 0.045);
        bg.beginPath(); bg.arc(x - sx * 0.05, y, rr * 0.90, a0 * 0.88, a1 * 0.88); bg.stroke();
        bg.strokeStyle = `rgba(36,36,36,${0.58 * k})`; bg.lineWidth = Math.max(1.4, sx * 0.078);
        bg.beginPath(); bg.arc(x, y, rr, a0, a1); bg.stroke();
      }
    }
  } else {
    // micro-scaled / scaleless pelagic & benthic skin: subtle myomere muscle chevrons + wet mucus grain
    mirror((f) => {
      g.strokeStyle = `rgba(255,255,250,${(0.014 + L.silver * 0.016).toFixed(3)})`;
      bg.strokeStyle = 'rgba(146,146,146,0.12)';
      g.lineWidth = 1.2; bg.lineWidth = 1.4;
      for (let x = W * 0.06; x < W * 0.74; x += 13) {
        g.beginPath(); bg.beginPath();
        for (let k2 = 0; k2 <= 10; k2++) {
          const v = 0.12 + 0.34 * (k2 / 10);
          const chev = Math.abs(v - 0.29) * 52;
          const px = x - chev, py = Y(v, f);
          if (k2) { g.lineTo(px, py); bg.lineTo(px, py); } else { g.moveTo(px, py); bg.moveTo(px, py); }
        }
        g.stroke(); bg.stroke();
      }
    });
    for (let i = 0; i < 6000; i++) {
      const hiG = rng() > 0.5 ? 188 : 72;
      bg.fillStyle = `rgba(${hiG},${hiG},${hiG},0.13)`;
      bg.fillRect(rng() * W * 0.78, rng() * H, 2.2, 1.4);
    }
  }

  // lateral line: sub-dermal lateral canal + discrete neuromast sensory pores & mucus rim highlights
  if (L.lateral) {
    const latV = (u) => 0.3 + Math.sin(u * 3.2) * 0.02 - u * 0.04;
    const poreStep = clamp(L.scale > 0 ? L.scale * W * 0.38 : 11, 8.5, 22);
    mirror((f) => {
      // faint sub-dermal nerve canal & upper pearlescent ridge
      g.strokeStyle = 'rgba(26,28,20,0.22)'; g.lineWidth = 1.9;
      g.beginPath();
      for (let x = 0.035 * W; x <= 0.785 * W; x += 6) {
        const u = x / W;
        if (x <= 0.035 * W + 1) g.moveTo(x, Y(latV(u), f));
        else g.lineTo(x, Y(latV(u), f));
      }
      g.stroke();
      g.strokeStyle = `rgba(255,254,244,${(0.08 + L.silver * 0.08).toFixed(3)})`; g.lineWidth = 1.1;
      g.beginPath();
      for (let x = 0.035 * W; x <= 0.785 * W; x += 6) {
        const u = x / W;
        const vy = Y(latV(u) + 0.0028, f);
        if (x <= 0.035 * W + 1) g.moveTo(x, vy);
        else g.lineTo(x, vy);
      }
      g.stroke();
      // individual perforated tubed-scale sensory pores (neuromasts)
      for (let x = 0.04 * W; x < 0.78 * W; x += poreStep) {
        const u = x / W;
        const fade = Math.min(1, (u - 0.03) / 0.05) * Math.min(1, (0.79 - u) / 0.05);
        const py = Y(latV(u), f);
        const pr = clamp(poreStep * 0.095, 1.0, 1.85);
        // short sensory tubule dash
        g.strokeStyle = `rgba(255,252,240,${(0.22 * fade).toFixed(3)})`;
        g.lineWidth = pr * 0.95;
        g.beginPath(); g.moveTo(x - pr * 1.9, py); g.lineTo(x + pr * 0.7, py); g.stroke();
        // dark neuromast pore opening
        g.fillStyle = `rgba(18,18,12,${(0.48 * fade).toFixed(3)})`;
        g.beginPath(); g.arc(x + pr * 0.9, py, pr, 0, Math.PI * 2); g.fill();
        // normal-map micro-pit so clearcoat specular catches every pore
        bg.fillStyle = `rgba(182,182,182,${(0.34 * fade).toFixed(3)})`;
        bg.beginPath(); bg.arc(x - pr * 0.5, py, pr * 1.25, 0, Math.PI * 2); bg.fill();
        bg.fillStyle = `rgba(38,38,38,${(0.52 * fade).toFixed(3)})`;
        bg.beginPath(); bg.arc(x + pr * 0.9, py, pr * 1.05, 0, Math.PI * 2); bg.fill();
      }
    });
  }

  // maxillary overlap crease (上颌骨下缘折线) from hinge to the lip vermilion, plus a
  // recessed labial commissure so the resting head never reads as a smooth torpedo
  {
    const M = mouthOf(id, L);
    const arch = M.arch;
    const v0 = arch === 'sky_scoop' ? 0.38 : arch === 'inferior_cushion' ? 0.13
      : (arch === 'bucket_maxilla' || arch === 'wide_crescent' || arch === 'duckbill_pike' || arch === 'fang_blade') ? 0.24
      : arch === 'salmonid_kype' ? 0.27 : 0.25;
    const paddle = arch === 'bucket_maxilla';
    mirror((f) => {
      g.save();
      g.lineCap = 'round';
      const h0 = paddle || arch === 'wide_crescent' || arch === 'duckbill_pike' ? M.end - 0.11 : M.end - 0.07;
      const h1 = 0.988;
      g.beginPath();
      for (let k = 0; k <= 22; k++) {
        const t = k / 22, u = h0 + (h1 - h0) * t;
        const v = v0 + M.tilt * 0.045 * (t - 0.22);
        if (k === 0) g.moveTo(u * W, Y(v, f));
        else g.lineTo(u * W, Y(v, f));
      }
      g.strokeStyle = 'rgba(18,10,8,0.42)'; g.lineWidth = paddle ? 3.05 : 1.9;
      g.stroke();
      g.strokeStyle = 'rgba(255,236,214,0.16)'; g.lineWidth = paddle ? 1.45 : 1.15;
      g.beginPath();
      for (let k = 0; k <= 22; k++) {
        const t = k / 22, u = h0 + (h1 - h0) * t;
        const v = v0 + M.tilt * 0.045 * (t - 0.22) + 0.012;
        if (k === 0) g.moveTo(u * W, Y(v, f));
        else g.lineTo(u * W, Y(v, f));
      }
      g.stroke();
      if (paddle) {
        g.strokeStyle = 'rgba(28,16,10,0.28)'; g.lineWidth = 4.2;
        g.beginPath();
        for (let k = 0; k <= 16; k++) {
          const t = k / 16, u = h0 + (h1 - h0) * t * 0.72;
          const v = v0 + 0.055 + M.tilt * 0.03 * (t - 0.2);
          if (k === 0) g.moveTo(u * W, Y(v, f));
          else g.lineTo(u * W, Y(v, f));
        }
        g.stroke();
      }
      g.restore();
    });
  }

  // gill cover, opercular bone sheen, circumorbital ring and darker snout
  const Oskin = outline(L);
  const PLs = plateOf(L, Oskin);
  mirror((f) => {
    // smooth head/cheek relief base before adding opercular bone striations
    bg.fillStyle = '#8d8d8d'; bg.fillRect(W * 0.78, f ? H * 0.5 : 0, W * 0.22, H * 0.5);
    // opercular cheek guanine luster + nacreous subopercle plate + radial bone striations + branchiostegal rays
    {
      const vMid = (PLs.vLo + PLs.vHi) * 0.52;
      const mMid = PLs.at(vMid).m, pMid = PLs.at(vMid).p;
      const cx = W * lerp(mMid, pMid, 0.52), cy = Y(vMid, f), cr = W * 0.044;
      const cg2 = g.createRadialGradient(cx, cy, cr * 0.06, cx, cy, cr);
      const opC = L.gold ? '255,220,124' : L.silver > 0.5 ? '228,246,255' : '250,236,208';
      cg2.addColorStop(0, `rgba(${opC},${(0.14 + L.silver * 0.16).toFixed(3)})`);
      cg2.addColorStop(0.55, `rgba(210,242,248,${(0.045 + L.silver * 0.07).toFixed(3)})`);
      cg2.addColorStop(1, `rgba(${opC},0)`);
      g.fillStyle = cg2; g.beginPath(); g.arc(cx, cy, cr, 0, Math.PI * 2); g.fill();
      // subtle crimson-rose gill vascular flush bleeding gently behind the translucent opercular rim
      for (let v = PLs.vLo + 0.012; v <= PLs.vHi - 0.012; v += 0.005) {
        const { m } = PLs.at(v);
        g.fillStyle = 'rgba(168,46,42,0.065)';
        g.fillRect(W * (m - 0.004), Y(v, f) - (f ? 2.5 : 0), W * 0.009, 2.5);
      }
      // radial opercular striations fanning from preopercle hinge to free margin
      for (let k2 = 0; k2 < 12; k2++) {
        const tv = 0.12 + 0.76 * (k2 / 11);
        const vv = lerp(PLs.vLo, PLs.vHi, tv);
        const { m, p: pp } = PLs.at(vv);
        g.strokeStyle = `rgba(255,252,242,${(0.045 + 0.038 * L.silver).toFixed(3)})`;
        g.lineWidth = 1.15;
        g.beginPath(); g.moveTo(W * (pp - 0.008), Y(lerp(vv, vMid, 0.35), f)); g.lineTo(W * (m + 0.003), Y(vv, f)); g.stroke();
        bg.strokeStyle = 'rgba(166,166,166,0.28)'; bg.lineWidth = 1.45;
        bg.beginPath(); bg.moveTo(W * (pp - 0.008), Y(lerp(vv, vMid, 0.35), f)); g.lineTo(W * (m + 0.003), Y(vv, f)); bg.stroke();
      }
      // curved branchiostegal rays sweeping along the ventral gill-membrane throat fold
      for (let br = 0; br < 4; br++) {
        const vb0 = PLs.vLo - 0.006 + br * 0.014;
        const { m: mb, p: pb } = PLs.at(clamp(vb0, PLs.vLo, PLs.vHi));
        g.strokeStyle = `rgba(250,246,236,${(0.055 + L.silver * 0.03).toFixed(3)})`;
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(W * (pb - 0.012), Y(vb0 - 0.014, f));
        g.quadraticCurveTo(W * lerp(mb, pb, 0.45), Y(vb0 - 0.004, f), W * (mb + 0.002), Y(vb0 + 0.010, f));
        g.stroke();
        bg.strokeStyle = 'rgba(170,170,170,0.24)'; bg.lineWidth = 1.3;
        bg.beginPath();
        bg.moveTo(W * (pb - 0.012), Y(vb0 - 0.014, f));
        bg.quadraticCurveTo(W * lerp(mb, pb, 0.45), Y(vb0 - 0.004, f), W * (mb + 0.002), Y(vb0 + 0.010, f));
        bg.stroke();
      }
      // soft ambient shadow cast by the gill cover onto the shoulder + pale opercular membrane rim
      g.save(); g.filter = 'blur(2.6px)';
      for (let v = PLs.vLo + 0.008; v <= PLs.vHi - 0.008; v += 0.004) {
        const { m } = PLs.at(v);
        const gr = g.createLinearGradient(W * (m - 0.022), 0, W * (m + 0.005), 0);
        gr.addColorStop(0, 'rgba(18,12,8,0)');
        gr.addColorStop(0.70, 'rgba(16,10,6,0.21)');
        gr.addColorStop(0.88, 'rgba(18,12,8,0.06)');
        gr.addColorStop(1, 'rgba(248,245,236,0.18)');
        g.fillStyle = gr; g.fillRect(W * (m - 0.022), Y(v, f) - (f ? 3 : 0), W * 0.027, 3);
      }
      g.restore();
      // preopercle crescent crease + raised bony rim in relief map
      g.strokeStyle = 'rgba(24,18,12,0.16)'; g.lineWidth = 1.6;
      bg.strokeStyle = 'rgba(184,184,184,0.34)'; bg.lineWidth = 1.8;
      g.beginPath(); bg.beginPath();
      for (let t2 = 0.12; t2 <= 0.88; t2 += 0.04) {
        const vv = lerp(PLs.vLo, PLs.vHi, t2), pp = PLs.at(vv).p;
        if (t2 <= 0.13) { g.moveTo(W * pp, Y(vv, f)); bg.moveTo(W * pp, Y(vv, f)); }
        else { g.lineTo(W * pp, Y(vv, f)); bg.lineTo(W * pp, Y(vv, f)); }
      }
      g.stroke(); bg.stroke();
    }
    // circumorbital orbital rim shadow & lower orbital highlight around the eye socket
    {
      const er = eyeR(L, Oskin);
      const rx = (er / (SNOUT - BODY_TAIL)) * W * 1.32, ry = rx * 0.92;
      const ex = EYE_U * W, ey = Y(0.325, f);
      const eg = g.createRadialGradient(ex, ey, rx * 0.55, ex, ey, rx * 1.35);
      eg.addColorStop(0, 'rgba(14,10,6,0.22)');
      eg.addColorStop(0.62, 'rgba(18,14,10,0.09)');
      eg.addColorStop(0.82, `rgba(255,252,240,${(0.05 + L.silver * 0.06).toFixed(3)})`);
      eg.addColorStop(1, 'rgba(0,0,0,0)');
      g.save();
      g.translate(ex, ey); g.scale(1, ry / Math.max(1, rx));
      g.fillStyle = eg; g.beginPath(); g.arc(0, 0, rx * 1.35, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    // dorsal snout & cranial crown shade gently while ventral chin stays clean and pearlescent
    const snoutA = 0.20 * (1 - Math.min(1, L.silver) * 0.78);
    const hg = g.createLinearGradient(W * 0.80, 0, W * 0.99, 0);
    hg.addColorStop(0, 'rgba(0,0,0,0)');
    hg.addColorStop(0.55, 'rgba(10,10,8,0)');
    hg.addColorStop(1, `rgba(12,12,10,${snoutA.toFixed(3)})`);
    g.fillStyle = hg;
    const ySnoutA = Math.min(Y(0.22, f), Y(0.5, f)), ySnoutH = Math.abs(Y(0.5, f) - Y(0.22, f));
    g.fillRect(W * 0.80, ySnoutA, W * 0.20, ySnoutH);
    // smooth glossy wet-skin relief across snout and lips (zero scale roughness)
    const bgSmooth = bg.createLinearGradient(W * 0.86, 0, W * 0.96, 0);
    bgSmooth.addColorStop(0, 'rgba(136,136,136,0)');
    bgSmooth.addColorStop(1, 'rgba(130,130,130,1)');
    bg.fillStyle = bgSmooth;
    bg.fillRect(W * 0.86, f ? H * 0.5 : 0, W * 0.14, H * 0.5);
  });
  // (the mouth itself is mesh: lips, gape and throat are built in bodyGeometry)
  /* Seamless wet snout-to-lip skin: no artificial pale ring on the outer lips; the snout's own
     natural dorsal/ventral pigment flows smoothly to the lip crest, with a delicate rictus
     corner shadow and pre-occluded oral vestibule strictly behind u > 0.994. */
  {
    const x0 = W * 0.956, xRim = W * 0.994;
    const upTint = new THREE.Color(L.back).lerp(new THREE.Color(L.flank), 0.55);
    const loTint = new THREE.Color(L.belly2).lerp(new THREE.Color(L.flank), 0.28);
    mirror((f) => {
      const yTop = Y(0.5, f), yMid = Y(0.25, f), yBot = Y(0.0, f);
      const ug = g.createLinearGradient(x0, 0, xRim, 0);
      ug.addColorStop(0, `rgba(${(upTint.r * 255) | 0},${(upTint.g * 255) | 0},${(upTint.b * 255) | 0},0)`);
      ug.addColorStop(1, `rgba(${(upTint.r * 255) | 0},${(upTint.g * 255) | 0},${(upTint.b * 255) | 0},0.20)`);
      g.fillStyle = ug;
      g.fillRect(x0, Math.min(yMid, yTop), xRim - x0, Math.abs(yTop - yMid));
      const lg2 = g.createLinearGradient(x0, 0, xRim, 0);
      lg2.addColorStop(0, `rgba(${(loTint.r * 255) | 0},${(loTint.g * 255) | 0},${(loTint.b * 255) | 0},0)`);
      lg2.addColorStop(1, `rgba(${(loTint.r * 255) | 0},${(loTint.g * 255) | 0},${(loTint.b * 255) | 0},0.18)`);
      g.fillStyle = lg2;
      g.fillRect(x0, Math.min(yBot, yMid), xRim - x0, Math.abs(yMid - yBot));
      // delicate anatomical rictus corner shadow crease
      g.save();
      g.lineCap = 'round';
      const sg = g.createLinearGradient(x0, 0, xRim, 0);
      sg.addColorStop(0, 'rgba(20,16,15,0)');
      sg.addColorStop(0.7, 'rgba(20,16,15,0.16)');
      sg.addColorStop(1, 'rgba(18,14,14,0.28)');
      g.strokeStyle = sg;
      g.lineWidth = Math.max(1.1, H * 0.0045);
      g.beginPath(); g.moveTo(x0, yMid); g.lineTo(W, yMid); g.stroke();
      g.restore();
    });
    bg.fillStyle = '#828282';
    bg.fillRect(x0, 0, W - x0, H);
    // inner oral margin strictly behind the lip crest (u > 0.994), blending into shadowed oral mucosa
    const ml = g.createLinearGradient(W * 0.994, 0, W, 0);
    ml.addColorStop(0, 'rgba(84,78,78,0)');
    ml.addColorStop(0.55, 'rgba(58,52,54,0.55)');
    ml.addColorStop(1, 'rgba(24,20,22,0.88)');
    g.fillStyle = ml;
    g.fillRect(W * 0.994, 0, W * 0.006, H);
  }
  if (L.gold) {
    g.globalCompositeOperation = 'overlay';
    g.fillStyle = 'rgba(255,200,60,0.35)'; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = fishFastPath() ? 4 : 8;
  const bump = new THREE.CanvasTexture(b);
  bump.anisotropy = fishFastPath() ? 2 : 8;
  /* A normal map from the relief, so the wet clearcoat layer sees the scales too: the
     highlight breaks on every scale edge instead of running down the back as one lacquered
     streak, which is what made the fish read as plastic. */
  const nc = document.createElement('canvas'); nc.width = W; nc.height = H;
  const ng = nc.getContext('2d', { willReadFrequently: true });
  fillFlatNormalCanvas(ng, W, H);
  const normal = new THREE.CanvasTexture(nc);
  normal.anisotropy = fishFastPath() ? 2 : 8;
  map.userData.shared = true; bump.userData.shared = true; normal.userData.shared = true;
  const out = {
    map,
    bump,
    normal,
    customFused: false,
    gillFused: false,
    bellyFused: false,
    pendingEnhancements: 0,
    normalReady: false,
    normalQueued: false
  };
  const queueNormalRebuild = () => {
    if (out.normalReady || out.normalQueued || out.pendingEnhancements > 0) return;
    const taskKey = `skin:${key}:normal`;
    const task = createQueuedNormalRebuildTask({
      key: taskKey,
      bg,
      ng,
      normalTex: normal,
      width: W,
      height: H,
      onBeforeFinish() {
        out.normalQueued = false;
        out.normalReady = true;
      }
    });
    if (deferFishAssetMutations) {
      if (deferredFishAssetTaskKeys.has(taskKey)) return;
      out.normalQueued = true;
      deferredFishAssetTaskKeys.add(taskKey);
      deferredFishAssetTasks.push(task);
      return;
    }
    task.step(Number.POSITIVE_INFINITY);
  };
  const customStem = resolveSkinStem(id);
  if (customStem) {
    out.pendingEnhancements++;
    const rec = customTexRecord(`${customStem}_slimshi.jpg`, { srgb: true });
    const fuse = (baseTex) => {
      if (out.customFused || !baseTex || !baseTex.image) return;
      const taskKey = `skin:${key}:body`;
      const runFuseTask = createQueuedRowTask({
        key: taskKey,
        rowsPerSlice: Math.max(2, Math.floor(H / 28)),
        init() {
          if (out.customFused || !baseTex || !baseTex.image) return { totalRows: 0 };
          out.customFused = true;
          const sc = document.createElement('canvas'); sc.width = W; sc.height = H;
          const sg = sc.getContext('2d', { willReadFrequently: true });
          sg.save(); sg.translate(0, H * 0.5); sg.scale(1, -1); sg.drawImage(baseTex.image, 0, 0, W, H * 0.5); sg.restore();
          sg.drawImage(baseTex.image, 0, H * 0.5, W, H * 0.5);
          const sData = sg.getImageData(0, 0, W, H).data;
          const cImg = g.getImageData(0, 0, W, H);
          const bImg = bg.getImageData(0, 0, W, H);
          const xLim = Math.floor(W * 0.78);
          const rowMean = new Float32Array(H);
          let globalSum = 0;
          for (let y = 0; y < H; y++) {
            let rs = 0;
            const yOff = y * W * 4;
            for (let x = 0; x < xLim; x++) {
              const o = yOff + x * 4;
              rs += 0.299 * sData[o] + 0.587 * sData[o + 1] + 0.114 * sData[o + 2];
            }
            rowMean[y] = rs / xLim;
            globalSum += rowMean[y];
          }
          return {
            totalRows: H,
            sData,
            cImg,
            cd: cImg.data,
            bImg,
            bd: bImg.data,
            xLim,
            rowMean,
            globalMean: globalSum / H,
            chromaK: id === 'koi' ? 0.05 : 0.16
          };
        },
        stepRow(state, y) {
          const v = y / H;
          const bellyD = Math.min(v, 1 - v);
          const maskBelly = 0.35 + 0.65 * smooth01(0.02, 0.11, bellyD);
          const ref = 0.68 * state.rowMean[y] + 0.32 * state.globalMean;
          const yOff = y * W * 4;
          for (let x = 0; x < state.xLim; x++) {
            const u = x / W;
            const maskHead = u <= 0.67 ? 1 : 1 - smooth01(0.67, 0.78, u);
            const maskTail = u >= 0.04 ? 1 : smooth01(0.0, 0.04, u);
            const w = maskHead * maskTail * maskBelly;
            if (w <= 0.002) continue;
            const o = yOff + x * 4;
            const sr = state.sData[o], sg2 = state.sData[o + 1], sb = state.sData[o + 2];
            const sLum = 0.299 * sr + 0.587 * sg2 + 0.114 * sb;
            const raw = sLum - ref;
            const dLum = clamp((raw >= 0 ? raw * 0.30 : raw * 0.20) * w, -16, 26);
            const cScale = state.chromaK * w;
            state.cd[o] = clamp(state.cd[o] + dLum + (sr - sLum) * cScale, 0, 255);
            state.cd[o + 1] = clamp(state.cd[o + 1] + dLum + (sg2 - sLum) * cScale, 0, 255);
            state.cd[o + 2] = clamp(state.cd[o + 2] + dLum + (sb - sLum) * cScale, 0, 255);
            const xm = x > 0 ? o - 4 : o;
            const xp = x + 1 < W ? o + 4 : o;
            const ym = y > 0 ? o - W * 4 : o;
            const yp = y + 1 < H ? o + W * 4 : o;
            const nbr = 0.25 * (
              0.299 * (state.sData[xm] + state.sData[xp] + state.sData[ym] + state.sData[yp]) +
              0.587 * (state.sData[xm + 1] + state.sData[xp + 1] + state.sData[ym + 1] + state.sData[yp + 1]) +
              0.114 * (state.sData[xm + 2] + state.sData[xp + 2] + state.sData[ym + 2] + state.sData[yp + 2])
            );
            const dRel = clamp(((sLum - nbr) * 0.85 + (sLum - state.rowMean[y]) * 0.22) * w, -28, 28);
            const bv = clamp(state.bd[o] + dRel, 0, 255);
            state.bd[o] = bv;
            state.bd[o + 1] = bv;
            state.bd[o + 2] = bv;
          }
        },
        finish(state) {
          g.putImageData(state.cImg, 0, 0);
          bg.putImageData(state.bImg, 0, 0);
          out.pendingEnhancements = Math.max(0, out.pendingEnhancements - 1);
          queueNormalRebuild();
          out.map.needsUpdate = true;
          out.bump.needsUpdate = true;
          if (out.normalReady) out.normal.needsUpdate = true;
        }
      });
      if (deferFishAssetMutations) {
        if (out._customFuseQueued) return;
        out._customFuseQueued = true;
        if (deferredFishAssetTaskKeys.has(taskKey)) return;
        deferredFishAssetTaskKeys.add(taskKey);
        deferredFishAssetTasks.push({
          key: taskKey,
          step(deadline) {
            const done = runFuseTask.step(deadline);
            if (done !== false) out._customFuseQueued = false;
            return done;
          }
        });
        return;
      }
      runFuseTask.step(Number.POSITIVE_INFINITY);
    };
    if (rec.loaded) fuse(rec.tex);
    else if (!rec.failed) rec.clones.push(fuse);
  }
  // Auto-detect optional high-res operculum plate detail map (fish_operculum_gill_plate_slimshi)
  const gillStem = resolveOptionalStem(GILL_DETAIL_STEM);
  if (gillStem) {
    out.pendingEnhancements++;
    const gRec = customTexRecord(`${gillStem}_slimshi.jpg`, { srgb: true });
    const fuseGill = (gTex) => {
      if (out.gillFused || !gTex || !gTex.image) return;
      const taskKey = `skin:${key}:gill`;
      const runFuseGillTask = createQueuedRowTask({
        key: taskKey,
        rowsPerSlice: Math.max(2, Math.floor(H / 30)),
        init() {
          if (out.gillFused || !gTex || !gTex.image) return { totalRows: 0 };
          out.gillFused = true;
          const gc = document.createElement('canvas'); gc.width = 256; gc.height = 256;
          const gg = gc.getContext('2d', { willReadFrequently: true });
          gg.drawImage(gTex.image, 0, 0, 256, 256);
          const gd = gg.getImageData(0, 0, 256, 256).data;
          let gMean = 0;
          for (let i = 0; i < gd.length; i += 4) gMean += 0.299 * gd[i] + 0.587 * gd[i + 1] + 0.114 * gd[i + 2];
          gMean /= (256 * 256);
          return {
            totalRows: H,
            gd,
            gMean,
            cImg: g.getImageData(0, 0, W, H),
            bImg: bg.getImageData(0, 0, W, H),
            x0: Math.floor(W * 0.72),
            x1: Math.floor(W * 0.90)
          };
        },
        stepRow(state, y) {
          const cd = state.cImg.data;
          const bd = state.bImg.data;
          const v = y / H;
          const vr = v > 0.5 ? 1 - v : v;
          if (vr < PLs.vLo - 0.015 || vr > PLs.vHi + 0.015) return;
          const { m, p: pp } = PLs.at(clamp(vr, PLs.vLo, PLs.vHi));
          const mv = smooth01(PLs.vLo - 0.012, PLs.vLo + 0.025, vr) * (1 - smooth01(PLs.vHi - 0.025, PLs.vHi + 0.012, vr));
          const ty = clamp(Math.floor(((vr - PLs.vLo) / Math.max(1e-4, PLs.vHi - PLs.vLo)) * 255), 0, 255);
          for (let x = state.x0; x <= state.x1; x++) {
            const u = x / W;
            if (u < m - 0.01 || u > pp + 0.01) continue;
            const mu = smooth01(m - 0.008, m + 0.012, u) * (1 - smooth01(pp - 0.012, pp + 0.008, u));
            const w = mv * mu;
            if (w <= 0.01) continue;
            const tx = clamp(Math.floor(((u - m) / Math.max(1e-4, pp - m)) * 255), 0, 255);
            const so = (ty * 256 + tx) * 4;
            const o = (y * W + x) * 4;
            const gr0 = state.gd[so], gg0 = state.gd[so + 1], gb0 = state.gd[so + 2];
            const lum = 0.299 * gr0 + 0.587 * gg0 + 0.114 * gb0;
            const headMute = 1 - smooth01(0.80, 0.85, u);
            const wEff = w * headMute;
            const dl = clamp((lum - state.gMean) * 0.12 * wEff, -8, 10);
            const cK = 0.06 * wEff;
            cd[o] = clamp(cd[o] + dl + (gr0 - lum) * cK, 0, 255);
            cd[o + 1] = clamp(cd[o + 1] + dl + (gg0 - lum) * cK, 0, 255);
            cd[o + 2] = clamp(cd[o + 2] + dl + (gb0 - lum) * cK, 0, 255);
            const bv = clamp(bd[o] + (lum - state.gMean) * 0.14 * wEff, 0, 255);
            bd[o] = bv;
            bd[o + 1] = bv;
            bd[o + 2] = bv;
          }
        },
        finish(state) {
          g.putImageData(state.cImg, 0, 0);
          bg.putImageData(state.bImg, 0, 0);
          out.pendingEnhancements = Math.max(0, out.pendingEnhancements - 1);
          queueNormalRebuild();
          out.map.needsUpdate = true;
          out.bump.needsUpdate = true;
          if (out.normalReady) out.normal.needsUpdate = true;
        }
      });
      if (deferFishAssetMutations) {
        if (out._gillFuseQueued) return;
        out._gillFuseQueued = true;
        if (deferredFishAssetTaskKeys.has(taskKey)) return;
        deferredFishAssetTaskKeys.add(taskKey);
        deferredFishAssetTasks.push({
          key: taskKey,
          step(deadline) {
            const done = runFuseGillTask.step(deadline);
            if (done !== false) out._gillFuseQueued = false;
            return done;
          }
        });
        return;
      }
      runFuseGillTask.step(Number.POSITIVE_INFINITY);
    };
    if (gRec.loaded) fuseGill(gRec.tex);
    else if (!gRec.failed) gRec.clones.push(fuseGill);
  }
  // Pack 18/19: nacreous operculum cheek UV + sensory-pore normal fused into the gill-plate region
  const nacreStem = resolveOptionalStem(OPERCULUM_NACRE_STEM);
  if (nacreStem) {
    out.pendingEnhancements++;
    const nRec = customTexRecord(nacreStem, { srgb: true });
    const fuseNacre = (nTex) => {
      if (out.nacreFused || !nTex || !nTex.image) return;
      const taskKey = `skin:${key}:nacre`;
      const runFuseNacreTask = createQueuedRowTask({
        key: taskKey,
        rowsPerSlice: Math.max(2, Math.floor(H / 30)),
        init() {
          if (out.nacreFused || !nTex || !nTex.image) return { totalRows: 0 };
          out.nacreFused = true;
          const nc = document.createElement('canvas'); nc.width = 256; nc.height = 256;
          const ng = nc.getContext('2d', { willReadFrequently: true });
          ng.drawImage(nTex.image, 0, 0, 256, 256);
          const nd = ng.getImageData(0, 0, 256, 256).data;
          let nMean = 0;
          for (let i = 0; i < nd.length; i += 4) nMean += 0.299 * nd[i] + 0.587 * nd[i + 1] + 0.114 * nd[i + 2];
          nMean /= (256 * 256);
          return {
            totalRows: H,
            nd,
            nMean,
            cImg: g.getImageData(0, 0, W, H),
            bImg: bg.getImageData(0, 0, W, H),
            x0: Math.floor(W * 0.70),
            x1: Math.floor(W * 0.94)
          };
        },
        stepRow(state, y) {
          const cd = state.cImg.data;
          const bd = state.bImg.data;
          const v = y / H;
          const vr = v > 0.5 ? 1 - v : v;
          if (vr < PLs.vLo - 0.02 || vr > PLs.vHi + 0.04) return;
          const { m, p: pp } = PLs.at(clamp(vr, PLs.vLo, PLs.vHi));
          const mv = smooth01(PLs.vLo - 0.02, PLs.vLo + 0.03, vr) * (1 - smooth01(PLs.vHi - 0.02, PLs.vHi + 0.04, vr));
          const ty = clamp(Math.floor(((vr - PLs.vLo) / Math.max(1e-4, PLs.vHi - PLs.vLo)) * 255), 0, 255);
          for (let x = state.x0; x <= state.x1; x++) {
            const u = x / W;
            if (u < m - 0.02 || u > pp + 0.04) continue;
            const mu = smooth01(m - 0.012, m + 0.018, u) * (1 - smooth01(pp - 0.01, pp + 0.04, u));
            const w = mv * mu;
            if (w <= 0.01) continue;
            const tx = clamp(Math.floor(((u - m) / Math.max(1e-4, pp - m)) * 255), 0, 255);
            const so = (ty * 256 + tx) * 4;
            const o = (y * W + x) * 4;
            const nr = state.nd[so], ng0 = state.nd[so + 1], nb = state.nd[so + 2];
            const lum = 0.299 * nr + 0.587 * ng0 + 0.114 * nb;
            const wEff = w * (1 - smooth01(0.82, 0.90, u)) * 0.55;
            const dl = clamp((lum - state.nMean) * 0.16 * wEff, -10, 14);
            const cK = 0.12 * wEff;
            cd[o] = clamp(cd[o] + dl + (nr - lum) * cK, 0, 255);
            cd[o + 1] = clamp(cd[o + 1] + dl + (ng0 - lum) * cK, 0, 255);
            cd[o + 2] = clamp(cd[o + 2] + dl + (nb - lum) * cK, 0, 255);
            const bv = clamp(bd[o] + (lum - state.nMean) * 0.18 * wEff, 0, 255);
            bd[o] = bv; bd[o + 1] = bv; bd[o + 2] = bv;
          }
        },
        finish(state) {
          g.putImageData(state.cImg, 0, 0);
          bg.putImageData(state.bImg, 0, 0);
          out.pendingEnhancements = Math.max(0, out.pendingEnhancements - 1);
          queueNormalRebuild();
          out.map.needsUpdate = true;
          out.bump.needsUpdate = true;
          if (out.normalReady) out.normal.needsUpdate = true;
        }
      });
      if (deferFishAssetMutations) {
        if (out._nacreFuseQueued) return;
        out._nacreFuseQueued = true;
        if (deferredFishAssetTaskKeys.has(taskKey)) return;
        deferredFishAssetTaskKeys.add(taskKey);
        deferredFishAssetTasks.push({
          key: taskKey,
          step(deadline) {
            const done = runFuseNacreTask.step(deadline);
            if (done !== false) out._nacreFuseQueued = false;
            return done;
          }
        });
        return;
      }
      runFuseNacreTask.step(Number.POSITIVE_INFINITY);
    };
    if (nRec.loaded) fuseNacre(nRec.tex);
    else if (!nRec.failed) nRec.clones.push(fuseNacre);
  }
  const poreStem = resolveOptionalStem(OPERCULUM_PORES_NORMAL_STEM);
  if (poreStem) {
    out.pendingEnhancements++;
    const pRec = customTexRecord(poreStem, { srgb: false });
    const fusePores = (pTex) => {
      if (out.poresFused || !pTex || !pTex.image) return;
      out.poresFused = true;
      const pc = document.createElement('canvas'); pc.width = 256; pc.height = 256;
      const pg = pc.getContext('2d', { willReadFrequently: true });
      pg.drawImage(pTex.image, 0, 0, 256, 256);
      const pd = pg.getImageData(0, 0, 256, 256).data;
      const bImg = bg.getImageData(0, 0, W, H);
      const bd = bImg.data;
      for (let y = 0; y < H; y++) {
        const v = y / H;
        const vr = v > 0.5 ? 1 - v : v;
        if (vr < PLs.vLo - 0.02 || vr > PLs.vHi + 0.05) continue;
        const ty = clamp(Math.floor(((vr - PLs.vLo) / Math.max(1e-4, PLs.vHi - PLs.vLo)) * 255), 0, 255);
        for (let x = Math.floor(W * 0.70); x <= Math.floor(W * 0.94); x++) {
          const tx = clamp(Math.floor(((x / W - 0.70) / 0.24) * 255), 0, 255);
          const so = (ty * 256 + tx) * 4;
          const o = (y * W + x) * 4;
          const nx = pd[so] - 128, ny = pd[so + 1] - 128;
          const rel = clamp((nx + ny) * 0.12, -18, 18);
          const bv = clamp(bd[o] + rel, 0, 255);
          bd[o] = bv; bd[o + 1] = bv; bd[o + 2] = bv;
        }
      }
      bg.putImageData(bImg, 0, 0);
      out.pendingEnhancements = Math.max(0, out.pendingEnhancements - 1);
      queueNormalRebuild();
      out.bump.needsUpdate = true;
      if (out.normalReady) out.normal.needsUpdate = true;
    };
    if (pRec.loaded) fusePores(pRec.tex);
    else if (!pRec.failed) pRec.clones.push(fusePores);
  }
  // Auto-detect optional pearlescent ventral belly scale detail (fish_belly_pearlescent_ventral_slimshi)
  const bellyStem = L.scale > 0 && !shouldSkipOptionalHDMaps() ? resolveOptionalStem(BELLY_PEARL_STEM) : null;
  if (bellyStem) {
    out.pendingEnhancements++;
    const bRec = customTexRecord(`${bellyStem}_slimshi.jpg`, { srgb: true });
    const fuseBelly = (bTex) => {
      if (out.bellyFused || !bTex || !bTex.image) return;
      const taskKey = `skin:${key}:belly`;
      const runFuseBellyTask = createQueuedRowTask({
        key: taskKey,
        rowsPerSlice: Math.max(2, Math.floor(H / 28)),
        init() {
          if (out.bellyFused || !bTex || !bTex.image) return { totalRows: 0 };
          out.bellyFused = true;
          const vc = document.createElement('canvas'); vc.width = 256; vc.height = 256;
          const vg = vc.getContext('2d', { willReadFrequently: true });
          vg.drawImage(bTex.image, 0, 0, 256, 256);
          const vd = vg.getImageData(0, 0, 256, 256).data;
          let vMean = 0;
          for (let i = 0; i < vd.length; i += 4) vMean += 0.299 * vd[i] + 0.587 * vd[i + 1] + 0.114 * vd[i + 2];
          vMean /= (256 * 256);
          return {
            totalRows: H,
            vd,
            vMean,
            cImg: g.getImageData(0, 0, W, H),
            bImg: bg.getImageData(0, 0, W, H),
            x0: Math.floor(W * 0.06),
            x1: Math.floor(W * 0.76)
          };
        },
        stepRow(state, y) {
          const v = y / H;
          const bellyD = Math.min(v, 1 - v);
          if (bellyD > 0.165) return;
          const mv = 1 - smooth01(0.035, 0.165, bellyD);
          const cd = state.cImg.data;
          const bd = state.bImg.data;
          const ty = ((Math.floor(bellyD * 4 * 256)) % 256 + 256) % 256;
          const yOff = y * W * 4;
          for (let x = state.x0; x <= state.x1; x++) {
            const u = x / W;
            const mu = smooth01(0.06, 0.14, u) * (1 - smooth01(0.68, 0.76, u));
            const w = mv * mu;
            if (w <= 0.01) continue;
            const tx = ((Math.floor(u * 4 * 256)) % 256 + 256) % 256;
            const so = (ty * 256 + tx) * 4;
            const o = yOff + x * 4;
            const vr = state.vd[so], vg2 = state.vd[so + 1], vb = state.vd[so + 2];
            const lum = 0.299 * vr + 0.587 * vg2 + 0.114 * vb;
            const dl = clamp((lum - state.vMean) * 0.28 * w, -12, 18);
            const cK = 0.14 * w;
            cd[o] = clamp(cd[o] + dl + (vr - lum) * cK, 0, 255);
            cd[o + 1] = clamp(cd[o + 1] + dl + (vg2 - lum) * cK, 0, 255);
            cd[o + 2] = clamp(cd[o + 2] + dl + (vb - lum) * cK, 0, 255);
            const bv = clamp(bd[o] + (lum - state.vMean) * 0.48 * w, 0, 255);
            bd[o] = bv;
            bd[o + 1] = bv;
            bd[o + 2] = bv;
          }
        },
        finish(state) {
          g.putImageData(state.cImg, 0, 0);
          bg.putImageData(state.bImg, 0, 0);
          out.pendingEnhancements = Math.max(0, out.pendingEnhancements - 1);
          queueNormalRebuild();
          out.map.needsUpdate = true;
          out.bump.needsUpdate = true;
          if (out.normalReady) out.normal.needsUpdate = true;
        }
      });
      if (deferFishAssetMutations) {
        if (out._bellyFuseQueued) return;
        out._bellyFuseQueued = true;
        if (deferredFishAssetTaskKeys.has(taskKey)) return;
        deferredFishAssetTaskKeys.add(taskKey);
        deferredFishAssetTasks.push({
          key: taskKey,
          step(deadline) {
            const done = runFuseBellyTask.step(deadline);
            if (done !== false) out._bellyFuseQueued = false;
            return done;
          }
        });
        return;
      }
      runFuseBellyTask.step(Number.POSITIVE_INFINITY);
    };
    if (bRec.loaded) fuseBelly(bRec.tex);
    else if (!bRec.failed) bRec.clones.push(fuseBelly);
  }
  if (out.pendingEnhancements <= 0) queueNormalRebuild();
  skinCache.set(key, out);
  return out;
}

/* Fin membrane in the fin's polar space: u runs from the root (0) out to the edge (1), v
   across the rays. Rays are bony lines that branch and are segmented; the membrane between
   them is thin, lighter and more transparent toward the edge, with a ragged margin. */
function finTexture(color, alpha, spiny = false, edge = false, cutStem = null) {
  const key = `fin-${color}-${alpha}-${spiny}-${edge}-${cutStem || 'base'}`;
  if (skinCache.has(key)) return skinCache.get(key);
  const S = fishFinResolution();
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  const bc = document.createElement('canvas'); bc.width = bc.height = S;
  const bg = bc.getContext('2d', { willReadFrequently: true });
  bg.fillStyle = '#787878'; bg.fillRect(0, 0, S, S);
  const rng = seeded(color.length * 31 + (spiny ? 7 : 3));
  g.fillStyle = color; g.fillRect(0, 0, S, S);
  // fleshy root pigment + subtle vascular warmth fading into a crystalline, gossamer outer membrane
  const lg = g.createLinearGradient(0, 0, S, 0);
  lg.addColorStop(0, 'rgba(14,8,4,0.34)');
  lg.addColorStop(0.16, 'rgba(130,52,36,0.08)');
  lg.addColorStop(0.32, 'rgba(14,10,6,0.06)');
  lg.addColorStop(0.62, 'rgba(255,252,244,0.05)');
  lg.addColorStop(0.86, 'rgba(255,254,248,0.12)');
  lg.addColorStop(1, 'rgba(255,255,252,0.18)');
  g.fillStyle = lg; g.fillRect(0, 0, S, S);
  // fine actinotrichia collagen micro-fibers & inter-radial membrane pleat sheen
  const n = spiny ? 13 : 21;
  for (let i = 0; i < n; i++) {
    const ym = ((i + 0.5) / n) * S;
    const wg = g.createLinearGradient(S * 0.10, 0, S * 0.94, 0);
    wg.addColorStop(0, 'rgba(255,255,250,0)');
    wg.addColorStop(0.48, 'rgba(255,255,250,0.065)');
    wg.addColorStop(0.82, 'rgba(226,246,255,0.055)');
    wg.addColorStop(1, 'rgba(18,14,10,0.05)');
    g.strokeStyle = wg; g.lineWidth = Math.max(2, (S / n) * 0.30);
    g.beginPath(); g.moveTo(S * 0.10, ym); g.lineTo(S * 0.96, ym); g.stroke();
    bg.strokeStyle = 'rgba(96,96,96,0.38)'; bg.lineWidth = Math.max(2, (S / n) * 0.32);
    bg.beginPath(); bg.moveTo(S * 0.08, ym); bg.lineTo(S * 0.96, ym); bg.stroke();
    // gossamer outer actinotrichia micro-fibrils fanning near the translucent margin
    for (let mf = -2; mf <= 2; mf++) {
      const yf = ym + mf * (S / n) * 0.15;
      g.strokeStyle = 'rgba(255,254,246,0.055)'; g.lineWidth = 0.65;
      g.beginPath(); g.moveTo(S * 0.56, yf); g.lineTo(S * 0.97, yf + (rng() - 0.5) * 2.2); g.stroke();
    }
  }
  // bony fin rays (lepidotrichia / acanthotrichia): dichotomous branching + arthrodial joint segments
  for (let i = 0; i <= n; i++) {
    const y = (i / n) * S + (rng() - 0.5) * 2.6;
    const hard = spiny && i % 2 === 0;
    const xFork = S * (hard ? 0.86 : 0.46 + (rng() - 0.5) * 0.08);
    const yb = y + (rng() - 0.5) * 2;
    // shadow groove beside the ray
    g.strokeStyle = `rgba(12,10,6,${hard ? 0.74 : 0.48})`;
    g.lineWidth = hard ? 3.4 : 2.2;
    g.beginPath(); g.moveTo(0, y); g.lineTo(xFork, yb); g.stroke();
    // ivory-lit bony ridge along the shaft + raised cylindrical ray relief
    g.strokeStyle = `rgba(255,253,240,${hard ? 0.36 : 0.25})`;
    g.lineWidth = hard ? 1.45 : 1.15;
    g.beginPath(); g.moveTo(S * 0.03, y - 1.2); g.lineTo(xFork, yb - 1.1); g.stroke();
    bg.strokeStyle = hard ? 'rgba(222,222,222,0.85)' : 'rgba(198,198,198,0.72)';
    bg.lineWidth = hard ? 3.0 : 2.1;
    bg.beginPath(); bg.moveTo(0, y); bg.lineTo(xFork, yb); bg.stroke();
    if (hard) {
      // unsegmented spiny ray tapering to a sharp ivory spear point
      g.strokeStyle = 'rgba(24,20,14,0.58)'; g.lineWidth = 1.9;
      g.beginPath(); g.moveTo(xFork, yb); g.lineTo(S * 0.97, yb); g.stroke();
      g.strokeStyle = 'rgba(255,253,242,0.38)'; g.lineWidth = 1.0;
      g.beginPath(); g.moveTo(xFork, yb - 0.9); g.lineTo(S * 0.96, yb - 0.4); g.stroke();
      bg.strokeStyle = 'rgba(216,216,216,0.75)'; bg.lineWidth = 1.8;
      bg.beginPath(); g.moveTo(0, 0); bg.moveTo(xFork, yb); bg.lineTo(S * 0.97, yb); bg.stroke();
    } else {
      // dichotomous primary & secondary soft-ray forks + transverse arthrodial segment nodes
      const sp1 = (S / n) * 0.21, sp2 = (S / n) * 0.34;
      for (const sgn of [-1, 1]) {
        const yMid = yb + sgn * sp1, yTip = yb + sgn * sp2;
        g.strokeStyle = 'rgba(14,12,8,0.36)'; g.lineWidth = 1.3;
        g.beginPath(); g.moveTo(xFork, yb); g.quadraticCurveTo(S * 0.73, yMid, S, yTip); g.stroke();
        g.strokeStyle = 'rgba(255,252,240,0.20)'; g.lineWidth = 0.9;
        g.beginPath(); g.moveTo(xFork, yb - 0.8); g.quadraticCurveTo(S * 0.73, yMid - 0.7, S, yTip - 0.6); g.stroke();
        bg.strokeStyle = 'rgba(182,182,182,0.58)'; bg.lineWidth = 1.35;
        bg.beginPath(); bg.moveTo(xFork, yb); bg.quadraticCurveTo(S * 0.73, yMid, S, yTip); bg.stroke();
        // delicate outer forklet near the margin
        const xF2 = S * 0.76, yF2 = lerp(yb, yTip, 0.56);
        g.strokeStyle = 'rgba(18,16,10,0.24)'; g.lineWidth = 0.8;
        g.beginPath(); g.moveTo(xF2, yF2); g.lineTo(S, yTip - sgn * sp1 * 0.42); g.stroke();
      }
      // arthrodial bony joints along the shaft and forked branches
      const segStep = 10 + rng() * 4.5;
      for (let x = S * 0.14; x < S * 0.96; x += segStep) {
        if (x < xFork) {
          const yy = lerp(y, yb, x / xFork);
          g.strokeStyle = 'rgba(12,10,6,0.34)'; g.lineWidth = 1.05;
          g.beginPath(); g.moveTo(x, yy - 1.8); g.lineTo(x, yy + 1.8); g.stroke();
          g.strokeStyle = 'rgba(255,254,244,0.24)'; g.lineWidth = 0.95;
          g.beginPath(); g.moveTo(x + 1.4, yy - 1.5); g.lineTo(x + 1.4, yy + 1.5); g.stroke();
        } else {
          const tf = (x - xFork) / (S - xFork);
          for (const sgn of [-1, 1]) {
            const yy = yb + sgn * sp2 * Math.pow(tf, 1.15);
            g.strokeStyle = 'rgba(12,10,6,0.26)'; g.lineWidth = 0.9;
            g.beginPath(); g.moveTo(x, yy - 1.3); g.lineTo(x, yy + 1.3); g.stroke();
            g.strokeStyle = 'rgba(255,254,244,0.20)'; g.lineWidth = 0.8;
            g.beginPath(); g.moveTo(x + 1.2, yy - 1.1); g.lineTo(x + 1.2, yy + 1.1); g.stroke();
          }
        }
      }
    }
  }
  if (edge) {
    const eg = g.createLinearGradient(0, S, 0, S * 0.82);
    eg.addColorStop(0, 'rgba(250,250,245,0.92)'); eg.addColorStop(1, 'rgba(250,250,245,0)');
    g.fillStyle = eg; g.fillRect(0, S * 0.82, S, S * 0.18);
  }
  // alpha: dense at the fleshy base, crystalline gossamer web between rays, naturally scalloped & feathered margin
  g.globalCompositeOperation = 'destination-in';
  const img = g.getImageData(0, 0, S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    const between = Math.abs(((y / S) * n) % 1 - 0.5) * 2;      // 1 on a ray, 0 midway between
    const onRay = Math.pow(1 - between, 2.3);
    const margin = 0.955 - (1 - between) * (spiny ? 0.11 : 0.075) - rng() * 0.01;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const webFade = 0.93 * (1 - 0.42 * smooth01(0.10, 0.88, u));
      let a = alpha * webFade;
      a = a + (1 - a) * onRay * (0.85 - 0.16 * u);
      if (u > margin - 0.055) a *= smooth01(margin + 0.012, margin - 0.055, u);
      d[(y * S + x) * 4 + 3] = Math.round(255 * Math.min(1, a) * (d[(y * S + x) * 4 + 3] / 255));
    }
  }
  g.globalCompositeOperation = 'source-over';
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = fishFastPath() ? 2 : 4;
  t.userData.shared = true;
  const finBump = new THREE.CanvasTexture(bc);
  finBump.anisotropy = fishFastPath() ? 2 : 4; finBump.userData.shared = true;
  t.userData.finBump = finBump;
  // Fuse Pack 17 species fin cutout (gossamer rays) or fallback fish_fin_membrane_rays
  const finStem = resolveOptionalStem(cutStem) || resolveOptionalStem(FIN_RAYS_STEM);
  if (finStem) {
    const fRec = customTexRecord(finStem, { srgb: true, clampEdge: true });
    const fuseFin = (fTex) => {
      if (t.userData.finCustomFused || !fTex || !fTex.image) return;
      const taskKey = `fin:${key}:body`;
      const runFuseFinTask = createQueuedRowTask({
        key: taskKey,
        rowsPerSlice: Math.max(2, Math.floor(S / 32)),
        init() {
          if (t.userData.finCustomFused || !fTex || !fTex.image) return { totalRows: 0 };
          t.userData.finCustomFused = true;
          const fc = document.createElement('canvas'); fc.width = fc.height = S;
          const fg = fc.getContext('2d', { willReadFrequently: true });
          // Align vertical rays in fish_fin_membrane_rays (base at bottom -> distal tip at top)
          // with finTexture polar space (u = 0 at left root -> u = 1 at right distal margin)!
          fg.save();
          if (fTex.flipY === false) {
            fg.translate(0, S);
            fg.rotate(-Math.PI / 2);
          } else {
            fg.translate(S, 0);
            fg.rotate(Math.PI / 2);
          }
          fg.drawImage(fTex.image, 0, 0, S, S);
          fg.restore();
          const fd = fg.getImageData(0, 0, S, S).data;
          let fMean = 0, fCount = 0;
          for (let i = 0; i < fd.length; i += 4) {
            const lum = 0.299 * fd[i] + 0.587 * fd[i + 1] + 0.114 * fd[i + 2];
            if (lum < 14) continue;
            fMean += lum;
            fCount++;
          }
          fMean = fCount > 0 ? fMean / fCount : 128;
          return {
            totalRows: S,
            fd,
            fMean,
            cur: g.getImageData(0, 0, S, S),
            bCur: bg.getImageData(0, 0, S, S)
          };
        },
        stepRow(state, y) {
          const cd = state.cur.data;
          const bd = state.bCur.data;
          const rowOff = y * S * 4;
          for (let x = 0; x < S; x++) {
            const i = rowOff + x * 4;
            if (cd[i + 3] < 4) continue;
            const fr = state.fd[i], fg2 = state.fd[i + 1], fb = state.fd[i + 2];
            const lum = 0.299 * fr + 0.587 * fg2 + 0.114 * fb;
            if (lum < 14) continue; // skip #000000 cutout backdrop
            const dl = clamp((lum - state.fMean) * 0.42, -20, 32);
            const cK = 0.22;
            cd[i] = clamp(cd[i] * 0.72 + fr * 0.28 + dl * 0.45 + (fr - lum) * cK, 0, 255);
            cd[i + 1] = clamp(cd[i + 1] * 0.72 + fg2 * 0.28 + dl * 0.45 + (fg2 - lum) * cK, 0, 255);
            cd[i + 2] = clamp(cd[i + 2] * 0.72 + fb * 0.28 + dl * 0.45 + (fb - lum) * cK, 0, 255);
            const bv = clamp(bd[i] + (lum - state.fMean) * 0.78, 0, 255);
            bd[i] = bv;
            bd[i + 1] = bv;
            bd[i + 2] = bv;
          }
        },
        finish(state) {
          g.putImageData(state.cur, 0, 0);
          bg.putImageData(state.bCur, 0, 0);
          t.needsUpdate = true;
          finBump.needsUpdate = true;
        }
      });
      if (deferFishAssetMutations) {
        if (t.userData.finFuseQueued) return;
        t.userData.finFuseQueued = true;
        if (deferredFishAssetTaskKeys.has(taskKey)) return;
        deferredFishAssetTaskKeys.add(taskKey);
        deferredFishAssetTasks.push({
          key: taskKey,
          step(deadline) {
            const done = runFuseFinTask.step(deadline);
            if (done !== false) t.userData.finFuseQueued = false;
            return done;
          }
        });
        return;
      }
      runFuseFinTask.step(Number.POSITIVE_INFINITY);
    };
    if (fRec.loaded) fuseFin(fRec.tex);
    else if (!fRec.failed) fRec.clones.push(fuseFin);
  }
  skinCache.set(key, t);
  return t;
}

function eyeTexture(gold = '#c9a040', irisStemOverride = null, lookId = '') {
  const variant = lookId || (gold === '#c8d8c0' ? 'glass' : 'base');
  const key = `eye-${gold}-${irisStemOverride || 'base'}-${variant}`;
  if (skinCache.has(key)) return skinCache.get(key);
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  const rng = seeded(gold.length * 53 + gold.charCodeAt(1) * 7);
  const baseC = new THREE.Color(gold);
  const hiC = baseC.clone().lerp(new THREE.Color('#fff6d2'), 0.46);
  const greenC = baseC.clone().lerp(new THREE.Color('#7ec4a0'), 0.34);
  const deepC = baseC.clone().multiplyScalar(0.42);
  const hex = (col) => `#${col.getHexString()}`;
  // deep limbal socket base
  g.fillStyle = '#120f09'; g.fillRect(0, 0, S, S);
  // layered metallic iris ring: outer limbal ring -> golden/silver-green stroma -> bright pupillary collarette
  const rg = g.createRadialGradient(S / 2, S / 2, S * 0.04, S / 2, S / 2, S * 0.5);
  rg.addColorStop(0, '#020408');
  rg.addColorStop(0.34, '#050810');
  rg.addColorStop(0.39, '#241c0b');
  rg.addColorStop(0.44, hex(hiC));
  rg.addColorStop(0.55, gold);
  rg.addColorStop(0.70, hex(greenC));
  rg.addColorStop(0.83, gold);
  rg.addColorStop(0.91, hex(deepC));
  rg.addColorStop(0.97, '#1b1509');
  rg.addColorStop(1, '#0c0905');
  g.fillStyle = rg; g.beginPath(); g.arc(S / 2, S / 2, S * 0.5, 0, Math.PI * 2); g.fill();
  // radial iris stroma filaments, dark stromal crypts & silver-emerald chromatophore threads
  for (let i = 0; i < 220; i++) {
    const a = (i / 220) * Math.PI * 2 + (rng() - 0.5) * 0.03;
    const r0 = S * (0.195 + rng() * 0.03), r1 = S * (0.34 + rng() * 0.135);
    const kind = rng();
    g.strokeStyle = kind < 0.38
      ? `rgba(255,244,196,${(0.12 + rng() * 0.24).toFixed(3)})`
      : kind < 0.68
        ? `rgba(182,236,208,${(0.08 + rng() * 0.16).toFixed(3)})`
        : `rgba(24,18,6,${(0.14 + rng() * 0.24).toFixed(3)})`;
    g.lineWidth = 0.7 + rng() * 0.85;
    const midA = a + (rng() - 0.5) * 0.04, rm = (r0 + r1) * 0.5;
    g.beginPath();
    g.moveTo(S / 2 + Math.cos(a) * r0, S / 2 + Math.sin(a) * r0);
    g.quadraticCurveTo(S / 2 + Math.cos(midA) * rm, S / 2 + Math.sin(midA) * rm, S / 2 + Math.cos(a) * r1, S / 2 + Math.sin(a) * r1);
    g.stroke();
  }
  // crisp metallic pupillary collarette rim + slightly tear-duct-tapered abyssal teleost pupil
  g.strokeStyle = `rgba(255,238,176,0.48)`; g.lineWidth = 2.0;
  g.beginPath(); g.ellipse(S * 0.506, S * 0.5, S * 0.202, S * 0.192, 0.12, 0, Math.PI * 2); g.stroke();
  const pg = g.createRadialGradient(S * 0.48, S * 0.48, S * 0.01, S * 0.505, S * 0.5, S * 0.198);
  pg.addColorStop(0, '#02040a'); pg.addColorStop(0.75, '#05080f'); pg.addColorStop(1, '#120e06');
  g.fillStyle = pg;
  g.beginPath(); g.ellipse(S * 0.506, S * 0.5, S * 0.195, S * 0.185, 0.12, 0, Math.PI * 2); g.fill();
  // dorsal orbital brow & anterior tear-caruncle (泪阜) ambient shadow
  const cg = g.createRadialGradient(S * 0.52, S * 0.55, S * 0.30, S * 0.5, S * 0.5, S * 0.5);
  cg.addColorStop(0, 'rgba(0,0,0,0)');
  cg.addColorStop(0.72, 'rgba(12,8,4,0.16)');
  cg.addColorStop(1, 'rgba(8,6,3,0.62)');
  g.fillStyle = cg; g.beginPath(); g.arc(S / 2, S / 2, S * 0.5, 0, Math.PI * 2); g.fill();
  const car = g.createRadialGradient(S * 0.82, S * 0.44, 0, S * 0.82, S * 0.44, S * 0.24);
  car.addColorStop(0, 'rgba(14,9,5,0.42)'); car.addColorStop(1, 'rgba(14,9,5,0)');
  g.fillStyle = car; g.beginPath(); g.arc(S * 0.82, S * 0.44, S * 0.24, 0, Math.PI * 2); g.fill();
  // primary sky dome wet glint + subtle secondary water-bounce crescent
  const hl = g.createRadialGradient(S * 0.36, S * 0.33, 0, S * 0.36, S * 0.33, S * 0.115);
  hl.addColorStop(0, 'rgba(255,255,252,0.90)');
  hl.addColorStop(0.45, 'rgba(255,254,245,0.38)');
  hl.addColorStop(1, 'rgba(255,255,250,0)');
  g.fillStyle = hl; g.beginPath(); g.arc(S * 0.36, S * 0.33, S * 0.115, 0, Math.PI * 2); g.fill();
  const hl2 = g.createRadialGradient(S * 0.64, S * 0.68, 0, S * 0.64, S * 0.68, S * 0.065);
  hl2.addColorStop(0, 'rgba(220,242,255,0.28)'); hl2.addColorStop(1, 'rgba(220,242,255,0)');
  g.fillStyle = hl2; g.beginPath(); g.arc(S * 0.64, S * 0.68, S * 0.065, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.userData.shared = true;
  const irisStem = resolveOptionalStem(irisStemOverride) || resolveOptionalStem(EYE_IRIS_STEM);
  if (irisStem) {
    const irisRec = customTexRecord(irisStem, { srgb: true, clampEdge: true });
    const applyIris = (irisTex) => {
      const img = irisTex && irisTex.image;
      if (t.userData.customIrisFused || !img) return;
      const taskKey = `eye:${key}:iris`;
      const runApplyIris = () => {
        if (t.userData.customIrisFused || !img) return;
        t.userData.customIrisFused = true;
        g.clearRect(0, 0, S, S);
        g.fillStyle = '#070503';
        g.fillRect(0, 0, S, S);
        g.drawImage(img, 0, 0, S, S);
        // Preserve species-specific tapetum/gold iris tint while keeping crystalline radial fibers razor-sharp
        if (gold !== '#c9a040') {
          g.save();
          g.globalCompositeOperation = 'color';
          g.globalAlpha = 0.48;
          g.fillStyle = gold;
          g.beginPath(); g.arc(S / 2, S / 2, S * 0.49, 0, Math.PI * 2); g.fill();
          g.restore();
        }
        // Crisp outer limbal socket ring & abyssal pupil center so recessed iris seats cleanly behind cornea dome
        const lim = g.createRadialGradient(S / 2, S / 2, S * 0.34, S / 2, S / 2, S * 0.50);
        lim.addColorStop(0, 'rgba(0,0,0,0)');
        lim.addColorStop(0.72, 'rgba(14,10,4,0.22)');
        lim.addColorStop(0.92, 'rgba(8,6,3,0.74)');
        lim.addColorStop(1, 'rgba(4,3,2,0.96)');
        g.fillStyle = lim;
        g.beginPath(); g.arc(S / 2, S / 2, S * 0.5, 0, Math.PI * 2); g.fill();
        const pup = g.createRadialGradient(S * 0.5, S * 0.5, 0, S * 0.5, S * 0.5, S * 0.195);
        pup.addColorStop(0, 'rgba(1,2,6,0.96)');
        pup.addColorStop(0.76, 'rgba(2,4,10,0.88)');
        pup.addColorStop(1, 'rgba(2,4,10,0)');
        g.fillStyle = pup;
        g.beginPath(); g.arc(S / 2, S / 2, S * 0.195, 0, Math.PI * 2); g.fill();
        // primary sky dome wet glint + subtle secondary water-bounce crescent
        const fhl = g.createRadialGradient(S * 0.36, S * 0.33, 0, S * 0.36, S * 0.33, S * 0.115);
        fhl.addColorStop(0, 'rgba(255,255,252,0.90)');
        fhl.addColorStop(0.45, 'rgba(255,254,245,0.38)');
        fhl.addColorStop(1, 'rgba(255,255,250,0)');
        g.fillStyle = fhl; g.beginPath(); g.arc(S * 0.36, S * 0.33, S * 0.115, 0, Math.PI * 2); g.fill();
        const fhl2 = g.createRadialGradient(S * 0.64, S * 0.68, 0, S * 0.64, S * 0.68, S * 0.065);
        fhl2.addColorStop(0, 'rgba(220,242,255,0.28)'); fhl2.addColorStop(1, 'rgba(220,242,255,0)');
        g.fillStyle = fhl2; g.beginPath(); g.arc(S * 0.64, S * 0.68, S * 0.065, 0, Math.PI * 2); g.fill();
        t.needsUpdate = true;
      };
      if (deferFishAssetMutations) {
        if (t.userData.irisFuseQueued) return;
        t.userData.irisFuseQueued = true;
        runOrDeferFishAssetTask(taskKey, () => {
          t.userData.irisFuseQueued = false;
          runApplyIris();
        });
        return;
      }
      runApplyIris();
    };
    if (irisRec.loaded) applyIris(irisRec.tex);
    else if (!irisRec.failed) irisRec.clones.push(applyIris);
  }
  skinCache.set(key, t);
  return t;
}

/* ---------- swim deformation (shared by every part of a fish) ---------- */

/* Every vertex carries a rig: aRig = (part, weight, side, height) and aPiv = the point its part
   turns about. Parts: 0 body, 1 caudal fin, 2 dorsal fin, 3 anal fin, 4 pectoral, 5 pelvic,
   6 operculum, 7 lower jaw, 8 upper jaw (protrusion), 9 eye, 10 barbel.
   Order: the part moves in the fish's rest frame, the body rolls, then the whole fish is bent by a
   travelling wave (amplitude growing toward the tail, phase running head → tail) on top of a
   circular-arc curvature (turns, C-starts, thrashing) pinned at the mouth, so the hook point and
   the line stay put whatever the body does. */
const FISH_GLSL = `
  uniform float uPhase, uAmp, uBend, uCurl, uLift;
  uniform vec4 uEnv, uWave, uKap, uFinA, uFinB, uHead, uHead2;
  attribute vec4 aRig;
  attribute vec3 aPiv;
  vec3 fRot(vec3 v, vec3 a, float g) { float c = cos(g), s = sin(g); return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c); }
  float fTanh(float x) { float e = exp(-2.0 * clamp(x, -10.0, 10.0)); return (1.0 - e) / (1.0 + e); }
  float fLim(float x, float lo, float hi) { return x >= 0.0 ? hi * fTanh(x / max(hi, 1e-4)) : lo * fTanh(x / max(lo, 1e-4)); }
  void fishDeform(inout vec3 p, inout vec3 n) {
    float id = aRig.x, w = aRig.y, sd = aRig.z, hh = aRig.w;
    if (id > 1.5) {
      vec3 q = p - aPiv;
      if (id < 2.5) {
        float g = -clamp(uFinA.w, 0.0, 1.28);
        q = fRot(q, vec3(1.0, 0.0, 0.0), g); n = fRot(n, vec3(1.0, 0.0, 0.0), g);
        q.x += hh * hh * uFinB.x * sin(uPhase * 0.8 - p.z * 6.0);
      } else if (id < 3.5) {
        q.x += hh * hh * uFinB.x * 1.2 * sin(uPhase * 0.8 - p.z * 6.0 - 0.8);
      } else if (id < 4.5) {
        // pectoral fin: independent left/right sculling & chordwise silk-fan feathering, soft-limited so it never pierces flank
        float sidePh = sd > 0.0 ? 0.0 : (1.15 + 0.32 * sin(uFinA.z * 0.27));
        float ph = uFinA.z + sidePh - w * 1.22 - hh * 0.85;
        float rawSweep = uFinA.x + 0.44 * uFinA.y * cos(ph) + w * w * 0.14 * uFinA.y * sin(ph - 1.15 - hh * 0.55);
        float sweep = fLim(rawSweep, 0.40, 0.28);
        float tuckK = 1.0 - 0.72 * smoothstep(0.06, 0.26, max(0.0, sweep));
        float flap = fLim(uFinA.y * (0.82 + 0.34 * hh) * sin(ph) * tuckK, 0.22, 0.40);
        float feather = fLim(0.18 * uFinA.y * w * (hh - 0.32) * cos(ph - 0.6), 0.16, 0.16);
        q = fRot(q, vec3(0.0, 1.0, 0.0), sd * sweep); n = fRot(n, vec3(0.0, 1.0, 0.0), sd * sweep);
        q = fRot(q, vec3(0.0, 0.0, 1.0), sd * flap); n = fRot(n, vec3(0.0, 0.0, 1.0), sd * flap);
        q = fRot(q, vec3(1.0, 0.0, 0.0), feather); n = fRot(n, vec3(1.0, 0.0, 0.0), feather);
      } else if (id < 5.5) {
        // pelvic fin: soft-limited inward sweep; upward (+flap) strictly limited so fin never stabs into ventral belly keel
        float ph = uPhase * 0.5 + uFinA.z * 0.35 + (sd > 0.0 ? 0.0 : 1.35) - w * 1.4 - hh * 0.6;
        float sweep = fLim(uFinA.x * 0.45, 0.26, 0.20);
        float upCap = 0.06 * (1.0 - 0.85 * smoothstep(0.04, 0.20, max(0.0, sweep)));
        float flap = fLim(uFinB.z * (0.85 + 0.3 * hh) * sin(ph) - 0.10 * max(0.0, uFinA.x), 0.24, max(0.008, upCap));
        q = fRot(q, vec3(0.0, 1.0, 0.0), sd * sweep); n = fRot(n, vec3(0.0, 1.0, 0.0), sd * sweep);
        q = fRot(q, vec3(0.0, 0.0, 1.0), sd * flap); n = fRot(n, vec3(0.0, 0.0, 1.0), sd * flap);
      } else if (id < 6.5) {
        // operculum: strictly outward (>= 0) buccal-opercular breathing flare + ventral branchiostegal wave
        float respWave = 0.82 + 0.34 * hh * (0.5 + 0.5 * sin(uHead2.w - hh * 1.45));
        float gillOpen = fLim(max(0.0, uHead.y * respWave), 0.0, 0.30);
        float g = -sd * gillOpen * w;
        q = fRot(q, vec3(0.0, 1.0, 0.0), g); n = fRot(n, vec3(0.0, 1.0, 0.0), g);
        q.x += sd * gillOpen * w * 0.0045 * (0.4 + 0.6 * hh);
      } else if (id < 7.5) {
        // lower jaw: strictly >= 0 and anatomically capped so chin never dislocates or folds into throat
        float jawOpen = fLim(max(0.0, uHead.x), 0.0, 0.28);
        float g = jawOpen * w;
        q = fRot(q, vec3(1.0, 0.0, 0.0), g); n = fRot(n, vec3(1.0, 0.0, 0.0), g);
        q.z += max(0.0, uHead2.x) * hh * 0.75;
      } else if (id < 8.5) {
        float jawOpen = fLim(max(0.0, uHead.x), 0.0, 0.28);
        float g = -0.16 * jawOpen * w;
        q = fRot(q, vec3(1.0, 0.0, 0.0), g); n = fRot(n, vec3(1.0, 0.0, 0.0), g);
        q.z += max(0.0, uHead2.x) * hh; q.y -= max(0.0, uHead2.x) * 0.22 * hh;
      } else if (id < 9.5) {
        float yaw = -sd * (sd > 0.0 ? uHead.z : uHead2.y);
        float pit = sd * (sd > 0.0 ? uHead.w : uHead2.z);
        q = fRot(q, vec3(0.0, 1.0, 0.0), yaw); n = fRot(n, vec3(0.0, 1.0, 0.0), yaw);
        q = fRot(q, vec3(0.0, 0.0, 1.0), pit); n = fRot(n, vec3(0.0, 0.0, 1.0), pit);
      } else if (id < 10.5) {
        q.x += sd * w * w * uFinB.y * sin(uPhase * 0.45 - w * 3.0);
        q.y += w * w * uFinB.y * 0.6 * cos(uPhase * 0.37 - w * 2.0);
      }
      p = aPiv + q;
    }
    // roll about the body axis
    float rc = cos(uWave.z), rs = sin(uWave.z);
    p.xy = vec2(rc * p.x - rs * p.y, rs * p.x + rc * p.y);
    n.xy = vec2(rc * n.x - rs * n.y, rs * n.x + rc * n.y);
    // the travelling wave, pinned at the hook station SH
    const float SH = 0.03;
    float s = 0.5 - p.z;
    float k = uWave.x;
    float ph = uPhase - k * s;
    float isCaudal = (id > 0.5 && id < 1.5) ? 1.0 : 0.0;
    if (isCaudal > 0.5) ph -= uWave.w * w * (0.78 + 0.42 * w + 2.65 * abs(p.y) + 0.48 * hh);
    float sc = clamp(s, 0.0, 1.3);
    float E = uEnv.x + sc * (uEnv.y + sc * (uEnv.z + sc * uEnv.w));
    float dE = uEnv.y + sc * (2.0 * uEnv.z + 3.0 * sc * uEnv.w);
    float Eh = uEnv.x + SH * (uEnv.y + SH * (uEnv.z + SH * uEnv.w));
    float lat = uAmp * (E * sin(ph) - Eh * sin(uPhase - k * SH));
    float dlat = uAmp * (dE * sin(ph) - E * k * cos(ph));
    // silky caudal fin tip inertial lag & trailing-edge follow-through whip
    float tailFlex = isCaudal * uFinB.w * w * w * (0.72 + 0.48 * hh);
    n.z += (dlat + isCaudal * uFinB.w * w * 6.2) * n.x;
    float tl = smoothstep(0.72, 1.05, s);
    p.y += uWave.y * tl * sin(ph + 1.2) + uLift * sc * sc * 0.25;
    // curvature: a circular arc from the hook station back
    float kap = fLim(uKap.x, 2.75, 2.75);
    float d = s - SH, dp = max(d, 0.0), th = kap * dp;
    float X, Zs;
    if (abs(kap) < 1e-3) { X = 0.5 * kap * dp * dp; Zs = dp; } else { X = (1.0 - cos(th)) / kap; Zs = sin(th) / kap; }
    Zs += min(d, 0.0);
    float px = p.x + lat + tailFlex;
    float ct = cos(th), st = sin(th);
    p = vec3(X + px * ct, p.y, (0.5 - SH) - Zs + px * st);
    n = vec3(n.x * ct - n.z * st, n.y, n.x * st + n.z * ct);
    // the whole fish turns about the hook point: C-start head swing, head shake, micro yaw/pitch
    vec3 hp = vec3(0.0, 0.0, 0.5 - SH);
    vec3 r = p - hp;
    r = fRot(r, vec3(0.0, 1.0, 0.0), uKap.y); n = fRot(n, vec3(0.0, 1.0, 0.0), uKap.y);
    r = fRot(r, vec3(1.0, 0.0, 0.0), uKap.z); n = fRot(n, vec3(1.0, 0.0, 0.0), uKap.z);
    p = hp + r;
    n = normalize(n);
  }
`;
const FISH_BODY_FRAG_GLSL = `
  {
    vec3 Vd = normalize( geometryViewDir );
    // Smooth outer liquid mucus clearcoat normal over micro-relief imbricated scale normal
    vec3 Nfilm = normalize( mix( geometryNormal, normal, 0.24 ) );
    float NoVf = clamp( dot( Nfilm, Vd ), 0.0, 1.0 );
    float NoVs = clamp( dot( normal, Vd ), 0.0, 1.0 );
    float fresnelFilm = pow( 1.0 - NoVf, 4.2 );
    float fresnelWide = pow( 1.0 - NoVf, 2.3 );
    float vSym = min( vFishUv.y, 1.0 - vFishUv.y );
    float flankBand = exp( -pow( ( vSym - 0.27 ) / 0.135, 2.0 ) );
    float latRibbon = exp( -pow( ( vSym - 0.285 ) / 0.055, 2.0 ) ) * smoothstep( 0.03, 0.10, vFishUv.x ) * ( 1.0 - smoothstep( 0.72, 0.84, vFishUv.x ) );
    float scaleTilt = length( normal - geometryNormal );

    // 1) Lateral-line & scale guanine spectral iridescence Fresnel
    float iriAng = smoothstep( 0.08, 0.86, 1.0 - NoVs );
    float iriPhase = ( 1.0 - NoVs ) * 5.4 + dot( normal - geometryNormal, vec3( 2.1, 2.6, 1.4 ) ) + vFishUv.x * 1.9 + vSym * 3.2;
    vec3 guanineSpec = 0.5 + 0.5 * cos( iriPhase + vec3( 0.0, 2.094, 4.188 ) );
    guanineSpec = mix( vec3( 0.92, 0.97, 1.0 ), vec3( 1.05, 0.94, 0.72 ) * 0.45 + guanineSpec * vec3( 0.78, 1.04, 1.12 ), 0.76 );
    float iriMask = uWet.y * iriAng * ( 0.28 + 0.72 * flankBand + 0.50 * latRibbon ) * ( 0.55 + 0.85 * clamp( scaleTilt * 2.4, 0.0, 1.0 ) );
    outgoingLight += diffuseColor.rgb * guanineSpec * iriMask * 0.42 + guanineSpec * iriMask * ( 0.042 + 0.078 * latRibbon );

    // 2) Dual-lobe Wet Slime Clearcoat (razor-crisp liquid film glint + scale-edge sparkle + grazing water meniscus)
    vec3 wetSpec = vec3( 0.0 );
    #if NUM_DIR_LIGHTS > 0
    for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
      vec3 Ld = directionalLights[ i ].direction;
      vec3 Lc = directionalLights[ i ].color;
      vec3 Hd = normalize( Ld + Vd );
      float NoLf = max( dot( Nfilm, Ld ), 0.0 );
      float NoHf = max( dot( Nfilm, Hd ), 0.0 );
      float NoHs = max( dot( normal, Hd ), 0.0 );
      float sharpLobe = pow( NoHf, 340.0 ) * 1.32 + pow( NoHs, mix( 90.0, 220.0, uWet.w ) ) * ( 0.40 + 0.55 * uWet.w );
      float softPool = pow( NoHf, 28.0 ) * 0.082;
      float rimBack = pow( clamp( dot( -Ld, Vd ) * 0.55 + 0.45, 0.0, 1.0 ), 2.6 ) * fresnelFilm;
      wetSpec += Lc * ( ( sharpLobe + softPool ) * NoLf * ( 0.30 + 0.70 * fresnelWide + 0.22 ) + rimBack * vec3( 0.86, 0.98, 1.05 ) * 0.44 );
    }
    #endif
    vec3 meniscusTint = mix( vec3( 0.68, 0.93, 1.02 ), vec3( 1.02, 0.90, 0.70 ), smoothstep( 0.18, 0.46, vSym ) );
    outgoingLight += wetSpec * uWet.x * 0.34 + meniscusTint * fresnelFilm * uWet.x * 0.095;
  }
`;
const FISH_FIN_FRAG_GLSL = `
  {
    vec3 Vd = normalize( geometryViewDir );
    vec3 Nf = normalize( normal );
    float thin = smoothstep( 0.04, 0.88, vFishUv.x );
    float webThin = thin * ( 0.55 + 0.65 * ( 1.0 - clamp( diffuseColor.a, 0.0, 1.0 ) ) );
    vec3 sssTint = mix( diffuseColor.rgb + vec3( 0.06, 0.03, 0.01 ), max( diffuseColor.rgb, vec3( 0.24, 0.14, 0.08 ) ) * vec3( 1.32, 1.02, 0.78 ), 0.48 );
    vec3 finGlow = vec3( 0.0 );
    #if NUM_DIR_LIGHTS > 0
    for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
      vec3 Ld = directionalLights[ i ].direction;
      vec3 Lc = directionalLights[ i ].color;
      float trans = pow( clamp( dot( -Ld, Vd ) * 0.62 + 0.38, 0.0, 1.0 ), 2.2 ) * ( 0.35 + 0.65 * ( 1.0 - abs( dot( Nf, Ld ) ) ) );
      vec3 Hd = normalize( Ld + Vd );
      float wetRay = pow( max( abs( dot( Nf, Hd ) ), 0.0 ), 120.0 ) * 0.22;
      finGlow += Lc * ( sssTint * trans * webThin * 0.75 + vec3( 0.95, 0.98, 1.0 ) * wetRay * uWet.x );
    }
    #endif
    float rimF = pow( 1.0 - abs( dot( Nf, Vd ) ), 3.2 );
    outgoingLight += finGlow * uWet.z + sssTint * rimF * thin * uWet.z * 0.085;
  }
`;
const FISH_CORNEA_FRAG_GLSL = `
  {
    vec3 Vd = normalize( geometryViewDir );
    vec3 Nc = normalize( normal );
    float fres = pow( 1.0 - clamp( dot( Nc, Vd ), 0.0, 1.0 ), 3.8 );
    float specLum = max( outgoingLight.r, max( outgoingLight.g, outgoingLight.b ) );
    // Crystal-clear anterior chamber straight-on over recessed iris, with un-attenuated wet cornea glints & tear meniscus
    float specAlpha = clamp( specLum * 0.76 + fres * 0.38, 0.0, 0.95 );
    float outA = max( diffuseColor.a, specAlpha );
    outgoingLight = ( outgoingLight + vec3( 0.78, 0.93, 1.02 ) * fres * 0.16 * uWet.x ) / max( outA, 0.06 );
    diffuseColor.a = outA;
  }
`;
const SWIM_KEYS = ['uPhase', 'uAmp', 'uBend', 'uCurl', 'uLift', 'uEnv', 'uWave', 'uKap', 'uFinA', 'uFinB', 'uHead', 'uHead2', 'uWet'];
function makeSwimUniforms() {
  return {
    uPhase: { value: 0 }, uAmp: { value: 0 }, uBend: { value: 0 }, uCurl: { value: 0 }, uLift: { value: 0 },
    uEnv: { value: new THREE.Vector4(0.3, -0.9, 1.6, 0) }, uWave: { value: new THREE.Vector4(7, 0, 0, 0) },
    uKap: { value: new THREE.Vector4() }, uFinA: { value: new THREE.Vector4() }, uFinB: { value: new THREE.Vector4() },
    uHead: { value: new THREE.Vector4() }, uHead2: { value: new THREE.Vector4() },
    uWet: { value: new THREE.Vector4(1.0, 0.55, 0.95, 0.65) }
  };
}
function swimify(mat, U, shadeMode = 'part') {
  mat.userData.u = U;
  mat.userData.shadeMode = shadeMode;
  mat.onBeforeCompile = (sh) => {
    for (const k of SWIM_KEYS) sh.uniforms[k] = U[k];
    const needFrag = shadeMode === 'body' || shadeMode === 'fin' || shadeMode === 'cornea';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + (needFrag ? 'varying vec2 vFishUv;\n' : '') + FISH_GLSL)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        { vec3 fp = position; fishDeform(fp, objectNormal); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${needFrag ? 'vFishUv = uv;' : ''}
        { vec3 fn = vec3(0.0, 0.0, 1.0); fishDeform(transformed, fn); }`);
    if (shadeMode === 'body') {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uWet;\nvarying vec2 vFishUv;')
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix( roughnessFactor, roughness * 0.62, smoothstep( 0.70, 0.785, vFishUv.x ) );`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          float headScaleFade = 1.0 - smoothstep( 0.70, 0.785, vFishUv.x );
          normal = normalize( mix( nonPerturbedNormal, normal, headScaleFade ) );`)
        .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
          #ifdef USE_CLEARCOAT
            clearcoatNormal = normalize( mix( nonPerturbedNormal, clearcoatNormal, headScaleFade ) );
          #endif`)
        .replace('#include <opaque_fragment>', FISH_BODY_FRAG_GLSL + '\n#include <opaque_fragment>');
    } else if (shadeMode === 'fin') {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uWet;\nvarying vec2 vFishUv;')
        .replace('#include <opaque_fragment>', FISH_FIN_FRAG_GLSL + '\n#include <opaque_fragment>');
    } else if (shadeMode === 'cornea') {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uWet;\nvarying vec2 vFishUv;')
        .replace('#include <opaque_fragment>', FISH_CORNEA_FRAG_GLSL + '\n#include <opaque_fragment>');
    }
  };
  mat.customProgramCacheKey = () => `fish-swim-${shadeMode}-r11`;
  return mat;
}

/* ---------- geometry ---------- */

/* Move a part's transform into its vertices so the swim bend sees real body z. */
/* A fish is built from many small parts; most share a material. Merge them per material so
   a fish costs a handful of draw calls (times the shadow and mirror passes), not thirty. */
function mergeByMaterial(group) {
  const buckets = new Map();
  for (const o of [...group.children]) {
    if (!o.isMesh) continue;
    o.updateMatrix();
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrix);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'aRig', 'aPiv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    // the rig, in body space: built with the part, or computed now from the final positions
    if (!g.attributes.aRig) {
      const n = g.attributes.position.count;
      const R = new Float32Array(n * 4), P = new Float32Array(n * 3);
      const rig = o.userData.rig;
      if (rig) {
        const pa = g.attributes.position, out = { id: 0, w: 0, side: 0, h: 0, px: 0, py: 0, pz: 0 };
        for (let i = 0; i < n; i++) {
          out.id = 0; out.w = 0; out.side = 0; out.h = 0; out.px = 0; out.py = 0; out.pz = 0;
          rig(pa.getX(i), pa.getY(i), pa.getZ(i), out);
          R[i * 4] = out.id; R[i * 4 + 1] = out.w; R[i * 4 + 2] = out.side; R[i * 4 + 3] = out.h;
          P[i * 3] = out.px; P[i * 3 + 1] = out.py; P[i * 3 + 2] = out.pz;
        }
      }
      g.setAttribute('aRig', new THREE.BufferAttribute(R, 4));
      g.setAttribute('aPiv', new THREE.BufferAttribute(P, 3));
    }
    const key = o.material.uuid;
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, geos: [], recv: o.receiveShadow });
    buckets.get(key).geos.push(g);
    group.remove(o);
  }
  for (const b of buckets.values()) {
    const merged = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    const m = new THREE.Mesh(merged, b.mat);
    m.castShadow = true; m.receiveShadow = !!b.recv;
    group.add(m);
  }
}

function bake(mesh) {
  mesh.updateMatrix();
  mesh.geometry = mesh.geometry.clone();
  mesh.geometry.applyMatrix4(mesh.matrix);
  mesh.position.set(0, 0, 0); mesh.rotation.set(0, 0, 0); mesh.scale.set(1, 1, 1);
  mesh.updateMatrix();
  return mesh;
}

/* mouth shapes: where the gape ends (u), how far it tilts, how deep and wide the groove is,
   how far the lower jaw juts. Four legacy buckets remain as fallbacks; live species use ORAL. */
const MOUTH = {
  big: { end: 0.845, tilt: 0.22, depth: 0.9, w: 0.17, jut: 0.014, apY: 0.55, face: 0.1 },
  terminal: { end: 0.92, tilt: 0.1, depth: 0.7, w: 0.13, jut: 0.0, apY: 0.82, face: 0.0 },
  upturned: { end: 0.915, tilt: 0.9, depth: 0.75, w: 0.13, jut: 0.008, apY: 0.78, face: 0.5 },
  inferior: { end: 0.935, tilt: -0.6, depth: 0.6, w: 0.12, jut: -0.006, apY: 0.72, face: -0.45 }
};

const ORAL = Object.freeze({
  sky_scoop: {
    end: 0.902, tilt: 1.08, depth: 0.78, w: 0.145, jut: 0.014, apY: 0.70, face: 0.62,
    apUp: 0.135, apLo: 0.225, jawZLo: 0.0142, jawZUp: -0.0024, snoutSpan: 0.024,
    cornerTuck: 0.985, wCornerMin: 0.82, wCornerMax: 1.02, dzRictus: 0.0066,
    maxK: 0.056, maxPlateZ: 0.0032, headNarrow: 0.20, gapeMax: 0.19, scoop: 0.0042
  },
  inferior_cushion: {
    end: 0.932, tilt: -0.74, depth: 0.58, w: 0.125, jut: -0.012, apY: 0.68, face: -0.52,
    apUp: 0.235, apLo: 0.125, jawZLo: -0.0064, jawZUp: 0.0072, snoutSpan: 0.020,
    cornerTuck: 0.97, wCornerMin: 0.80, wCornerMax: 0.99, dzRictus: 0.0064,
    maxK: 0.032, maxPlateZ: 0.0016, headNarrow: 0.26, gapeMax: 0.13
  },
  cyprinid_crusher: {
    end: 0.916, tilt: -0.12, depth: 0.74, w: 0.165, jut: -0.0015, apY: 0.78, face: -0.12,
    apUp: 0.205, apLo: 0.175, jawZLo: 0.0006, jawZUp: 0.0016, snoutSpan: 0.018,
    cornerTuck: 0.99, wCornerMin: 0.86, wCornerMax: 1.04, dzRictus: 0.0062,
    maxK: 0.040, maxPlateZ: 0.0020, headNarrow: 0.16, gapeMax: 0.15
  },
  cyprinid_dainty: {
    end: 0.940, tilt: 0.08, depth: 0.52, w: 0.088, jut: 0.0, apY: 0.84, face: 0.04,
    apUp: 0.155, apLo: 0.145, jawZLo: 0.0004, jawZUp: 0.0008, snoutSpan: 0.013,
    cornerTuck: 0.93, wCornerMin: 0.70, wCornerMax: 0.86, dzRictus: 0.0058,
    maxK: 0.026, maxPlateZ: 0.0010, headNarrow: 0.38, gapeMax: 0.12
  },
  bucket_maxilla: {
    end: 0.832, tilt: 0.18, depth: 0.96, w: 0.225, jut: 0.011, apY: 0.50, face: 0.08,
    apUp: 0.155, apLo: 0.185, jawZLo: 0.0112, jawZUp: -0.0014, snoutSpan: 0.028,
    cornerTuck: 1.0, wCornerMin: 0.92, wCornerMax: 1.08, dzRictus: 0.0074,
    maxK: 0.094, maxPlateZ: 0.0062, headNarrow: 0.08, gapeMax: 0.22, chinContour: 0.0012, paddle: 1
  },
  wide_crescent: {
    end: 0.838, tilt: 0.07, depth: 0.86, w: 0.285, jut: 0.004, apY: 0.46, face: 0.02,
    apUp: 0.115, apLo: 0.125, jawZLo: 0.0032, jawZUp: 0.0008, snoutSpan: 0.022,
    cornerTuck: 1.0, wCornerMin: 0.96, wCornerMax: 1.10, dzRictus: 0.0070,
    maxK: 0.046, maxPlateZ: 0.0024, headNarrow: 0.04, gapeMax: 0.18, wideGrin: 1, flatBoost: 0.12
  },
  duckbill_pike: {
    end: 0.815, tilt: 0.06, depth: 0.88, w: 0.245, jut: 0.008, apY: 0.40, face: 0.0,
    apUp: 0.105, apLo: 0.125, jawZLo: 0.0082, jawZUp: 0.0002, snoutSpan: 0.034,
    cornerTuck: 1.0, wCornerMin: 0.98, wCornerMax: 1.14, dzRictus: 0.0076,
    maxK: 0.054, maxPlateZ: 0.0030, headNarrow: 0.0, gapeMax: 0.20, duckbill: 1
  },
  salmonid_kype: {
    end: 0.855, tilt: 0.16, depth: 0.82, w: 0.162, jut: 0.006, apY: 0.60, face: 0.12,
    apUp: 0.148, apLo: 0.172, jawZLo: 0.0052, jawZUp: -0.0008, snoutSpan: 0.026,
    cornerTuck: 0.975, wCornerMin: 0.84, wCornerMax: 0.99, dzRictus: 0.0068,
    maxK: 0.050, maxPlateZ: 0.0028, headNarrow: 0.15, gapeMax: 0.20
  },
  fang_blade: {
    end: 0.828, tilt: 0.14, depth: 0.90, w: 0.125, jut: 0.009, apY: 0.50, face: 0.08,
    apUp: 0.118, apLo: 0.175, jawZLo: 0.0095, jawZUp: -0.0010, snoutSpan: 0.028,
    cornerTuck: 0.96, wCornerMin: 0.78, wCornerMax: 0.94, dzRictus: 0.0064,
    maxK: 0.042, maxPlateZ: 0.0022, headNarrow: 0.26, gapeMax: 0.21
  },
  reef_crusher: {
    end: 0.928, tilt: -0.18, depth: 0.68, w: 0.128, jut: -0.003, apY: 0.76, face: -0.18,
    apUp: 0.188, apLo: 0.155, jawZLo: 0.0002, jawZUp: 0.0018, snoutSpan: 0.016,
    cornerTuck: 0.96, wCornerMin: 0.78, wCornerMax: 0.94, dzRictus: 0.0060,
    maxK: 0.036, maxPlateZ: 0.0018, headNarrow: 0.24, gapeMax: 0.14, forehead: 1
  },
  pelagic_torpedo: {
    end: 0.924, tilt: 0.06, depth: 0.52, w: 0.100, jut: 0.0, apY: 0.88, face: 0.0,
    apUp: 0.118, apLo: 0.108, jawZLo: 0.0003, jawZUp: -0.0002, snoutSpan: 0.028,
    cornerTuck: 0.95, wCornerMin: 0.76, wCornerMax: 0.95, dzRictus: 0.0078,
    maxK: 0.022, maxPlateZ: 0.0008, headNarrow: 0.18, gapeMax: 0.14, pelagic: 1
  },
  billfish_spear: {
    end: 0.908, tilt: 0.08, depth: 0.58, w: 0.098, jut: -0.002, apY: 0.80, face: 0.0,
    apUp: 0.100, apLo: 0.118, jawZLo: 0.0020, jawZUp: 0.0004, snoutSpan: 0.040,
    cornerTuck: 0.96, wCornerMin: 0.74, wCornerMax: 0.90, dzRictus: 0.0072,
    maxK: 0.020, maxPlateZ: 0.0006, headNarrow: 0.14, gapeMax: 0.16, pelagic: 1
  }
});

function mouthOf(lookId, L) {
  const id = lookId || (L && L._oaLook) || '';
  if (L && L._oa && L._oaLook === id) return L._oa;
  const arch = oralArchetypeOf(id, L);
  const base = (L && MOUTH[L.mouth]) || MOUTH.terminal;
  const spec = ORAL[arch] || {};
  const out = Object.assign({}, base, spec, { arch });
  if (id === 'hairtail') {
    out.jut = 0.015; out.jawZLo = 0.0162; out.jawZUp = -0.0016;
    out.headNarrow = 0.44; out.apLo = 0.22; out.snoutSpan = 0.032; out.w = 0.10;
  }
  if (id === 'salmon' || id === 'browntrout') out.kype = 0.0064;
  if (id === 'culter') { out.jawZLo = 0.0148; out.jut = 0.0145; out.scoop = 0.0048; }
  if (id === 'bream') out.nuchal = 1;
  if (L) { L._oaLook = id; L._oa = out; }
  return out;
}

function bindOral(lookId, L) { return mouthOf(lookId, L); }
/* ---------- body surface ---------- */

// the eye sits on the cheek at this station; its socket and the eyeball are placed from the
// same surface function, so the ball is always seated in the skin it is drawn on
const EYE_U = 0.886, EYE_H = 0.30;
const LIP_U = 0.952;              // where the snout hands over to the lips

/* Profile of the body at station u: half height above / below the midline, half width, and the
   vertical shift of the section for an upturned or inferior mouth. */
function profileAt(L, O, u) {
  const OA = mouthOf(L._oaLook, L);
  let top = O.top(u), bot = O.bot(u), wid = O.wid(u) * (L.wide ?? (L.flat ? 1.14 : 1.36));
  if (L.flat && u > 0.66) { const k = 1 - L.flat * Math.min(1, (u - 0.66) / 0.3); top *= k; bot *= k; }
  if (OA.flatBoost && u > 0.66) {
    const k = 1 - OA.flatBoost * Math.min(1, (u - 0.66) / 0.28);
    top *= k; bot *= k;
  }
  if (L.snoutW && u > 0.8) wid *= 1 + (L.snoutW - 1) * Math.min(1, (u - 0.8) / 0.18);
  if (OA.duckbill && u > 0.80) {
    const t = Math.min(1, (u - 0.80) / 0.18);
    top *= 1 - 0.22 * t;
    bot *= 1 - 0.18 * t;
    wid *= 1 + 0.10 * t;
  }
  if (OA.wideGrin && u > 0.78) {
    const t = Math.min(1, (u - 0.78) / 0.20);
    top *= 1 - 0.10 * t;
    bot *= 1 - 0.08 * t;
    wid *= 1 + 0.08 * t;
  }
  if (OA.nuchal && u > 0.62 && u < 0.88) {
    const nt = Math.sin(Math.PI * (u - 0.62) / 0.26);
    top *= 1 + 0.12 * nt * nt;
  }
  if (OA.forehead && u > 0.70 && u < 0.94) {
    const t = (u - 0.70) / 0.24;
    top *= 1 + 0.10 * (1 - t) * (1 - t) - 0.10 * t * t;
  }
  // the peduncle narrows to a point inside the caudal fin, so the body never ends in a flat
  // cut where the tail grows out of it
  if (u < 0.09) {
    // the caudal peduncle is a tall, thin blade: it keeps most of its depth right into the fin
    // and loses its width, so the tail rays fan out of a keel rather than out of a cone tip
    const t = u / 0.09;
    const kh = 0.55 + 0.45 * Math.pow(t, 0.55);
    const kw = 0.03 + 0.97 * Math.pow(t, 0.75);
    top *= kh; bot *= kh; wid *= kw;
  }
  const mouthY = clamp(OA.face || 0, -0.55, 0.70);
  const centerY = u > 0.85 ? mouthY * (top + bot) * 0.5 * ((u - 0.85) / 0.15) : 0;
  // ahead of the eye the snout tapers convexly (t^2, zero concave S-inflection) into the lips
  if (u > 0.885) {
    const tSn = clamp((u - 0.885) / (LIP_U - 0.885), 0, 1);
    const k = lerp(1, snoutK(L), tSn * tSn);
    top *= k; bot *= k;
  }
  return { top, bot, wid, centerY };
}

/* The eye's radius and the gape (jaw) geometry of a look. */
function eyeR(L, O) { return Math.max(0.017, profileAt(L, O, EYE_U).top * 0.255) * (L.bigEye || 1); }
const smooth01 = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

/* The gape line: the corner of the mouth runs from the jaw hinge (u = M.end) forward to the lips.
   Near the mouth the ring's angle is remapped so that the vertex at v = 0.25 (and 0.75) lies on
   this line; the mesh is cut there, so the lower jaw can drop away from the upper one. */
function gapeLineY(L, M, u, top, bot, centerY) {
  const inMouth = Math.max(0, (u - M.end) / (1 - M.end));
  return centerY + (M.tilt * (inMouth - 0.5)) * (top + bot) * 0.5;
}

/* The operculum plate: where it sits on the flank, per v on the right side (left is 1 - v).
   m = its free rear margin, p = its front edge, which tucks under the preopercle ridge. Below the
   gape line it stops short of the jaw hinge; above, short of the eye. */
const plateCache = new WeakMap();
function plateOf(L, O) {
  if (plateCache.has(L)) return plateCache.get(L);
  const M = mouthOf(L._oaLook, L);
  const GE = L.gillEdge ?? 0.815;
  const er = eyeR(L, O);
  const uEye = EYE_U - (er / (SNOUT - BODY_TAIL)) * 1.55;
  const vLo = 0.07, vHi = 0.36, N = 32;
  const ms = [], ps = [];
  for (let k = 0; k <= N; k++) {
    const t = k / N, v = lerp(vLo, vHi, t);
    let m = GE - 0.016 * Math.sin(Math.PI * Math.pow(t, 0.85)) + 0.016 * (1 - t) * (1 - t) + 0.006 * Math.pow(t, 4);
    let pp = m + 0.066;
    const below = 1 - smooth01(0.2, 0.27, v);
    pp = lerp(pp, Math.min(pp, M.end - 0.008), below);
    pp = lerp(pp, Math.min(pp, uEye), smooth01(0.17, 0.24, v));
    m = Math.min(m, pp - 0.024);
    ms.push(m); ps.push(pp);
  }
  const at = (vr) => {
    const x = clamp((vr - vLo) / (vHi - vLo), 0, 1) * N, i = Math.min(N - 1, Math.floor(x)), f = x - i;
    return { m: lerp(ms[i], ms[i + 1], f), p: lerp(ps[i], ps[i + 1], f) };
  };
  const out = { vLo, vHi, at, GE };
  plateCache.set(L, out);
  return out;
}

function snoutCurve(L, wid, x, u) {
  const OA = mouthOf(L._oaLook, L);
  const xn = clamp(Math.abs(x) / Math.max(1e-4, wid), 0, 1.2);
  const tSn = clamp((u - 0.885) / (LIP_U - 0.885), 0, 1);
  const k = OA.duckbill ? 0.18 : OA.paddle ? 0.38 : OA.pelagic ? 0.28 : 0.32;
  return tSn * tSn * xn * xn * wid * k;
}
function snoutK(L) { const M = mouthOf(L._oaLook, L); return lerp(1, M.apY || 0.8, 0.6); }

/* One point of the skin: v runs 0 belly → 0.25 right flank → 0.5 back → 0.75 left flank → 1.
   Every accessory (eye, fin root, lip) is placed by asking this, so nothing is guessed.
   raw: the surface before the skin under the operculum is sunk (the plate itself sits there). */
function sectionPoint(L, O, u, v, raw = false) {
  const P = profileAt(L, O, u);
  const { top, bot, wid, centerY } = P;
  const M = mouthOf(L._oaLook, L);
  let a = v * Math.PI * 2 - Math.PI / 2;
  // the gape seam: v = 0.25 / 0.75 is pulled onto the gape line ahead of the hinge
  {
    const wr = smooth01(M.end - 0.07, M.end - 0.012, u);
    if (wr > 0) {
      const e = 2 / L.n;
      const d = gapeLineY(L, M, u, top, bot, centerY) - centerY;
      const H = d > 0 ? top : bot;
      const sa0 = clamp(Math.sign(d) * Math.pow(Math.min(0.9, Math.abs(d) / Math.max(1e-5, H)), 1 / e), -0.8, 0.8);
      const a0 = Math.asin(sa0);
      const remap = (b) => (b < 0 ? -Math.PI / 2 + (b + Math.PI / 2) * (a0 + Math.PI / 2) / (Math.PI / 2) : a0 + b * (Math.PI / 2 - a0) / (Math.PI / 2));
      let a2;
      if (a <= Math.PI / 2) a2 = remap(a);
      else a2 = Math.PI - remap(Math.PI - a);
      a = lerp(a, a2, wr);
    }
  }
  const ca = Math.cos(a), sa = Math.sin(a);
  // Smoothly round cross-section into a true ellipse on the snout so the head has zero 4-corner creases
  const e = lerp(2 / L.n, 0.98, smooth01(0.83, LIP_U, u));
  const flank = Math.abs(ca);
  let x = Math.sign(ca) * Math.pow(Math.abs(ca), e) * wid;
  let y = Math.sign(sa) * Math.pow(Math.abs(sa), e) * (sa > 0 ? top : bot) + centerY;
  let zz = O.z(u);

  // the cheek: the gill cover swells a little off the head ahead of its margin; behind the margin
  // the shoulder runs on smoothly (no crease around the body: the plate's own edge is the step)
  {
    const GE = L.gillEdge ?? 0.815;
    if (u >= GE - 0.02) {
      const t = Math.min(1, Math.max(0, u - GE + 0.02) / 0.15);
      const bulge = Math.sin(Math.PI * Math.min(1, t)) * (t < 0.5 ? 1 : 1 - (t - 0.5) * 0.6);
      x *= 1 + 0.06 * bulge * flank * Math.max(0, 1 - Math.abs(sa) * 1.05);
    }
  }
  // the skin under the operculum plate sinks, so the plate stands proud with a real margin, and
  // the preopercle ridge rises over the plate's front edge
  if (!raw) {
    const PL = plateOf(L, O);
    const vr = v > 0.5 ? 1 - v : v;
    if (vr > PL.vLo - 0.03 && vr < PL.vHi + 0.03) {
      const { m, p } = PL.at(vr);
      const inV = smooth01(PL.vLo - 0.02, PL.vLo + 0.012, vr) * (1 - smooth01(PL.vHi - 0.012, PL.vHi + 0.02, vr));
      const inU = smooth01(m - 0.012, m + 0.002, u) * (1 - smooth01(p - 0.014, p + 0.002, u));
      x *= 1 - 0.05 * inU * inV * flank;
      const rd = (u - p - 0.003) / 0.006;
      x *= 1 + 0.014 * Math.exp(-rd * rd) * inV * flank;
    }
  }
  // the head narrows ahead of the cheek; duckbill / crescent / bucket keep cheek span
  if (u > 0.8) x *= 1 - (u - 0.8) * (M.headNarrow ?? (L.mouth === 'big' ? 0.18 : 0.32)) * flank;
  // dorsal back ridge and ventral belly keel fade out completely on the head so snout & chin are smooth
  const trunkKeel = smooth01(0.06, 0.14, u) * (1 - smooth01(0.72, 0.83, u));
  if (sa > 0.92) y += (sa - 0.92) * top * 0.25 * trunkKeel;
  if (sa < -0.95) y -= (-sa - 0.95) * bot * 0.2 * trunkKeel;

  // gape cleft, vermilion lip ridge, recessed commissure groove and paddle-shaped maxilla
  if (u > M.end - 0.06) {
    const inMouth = Math.max(0, (u - M.end) / (1 - M.end));
    const lineY = gapeLineY(L, M, u, top, bot, centerY);
    const half = (top + bot) * 0.5;
    const dy = (y - lineY) / Math.max(1e-4, half * M.w);
    const lipRelax = 1 - 0.22 * smooth01(LIP_U - 0.018, LIP_U + 0.004, u);
    const groove = Math.exp(-dy * dy * 1.35) * Math.min(1, inMouth * 3.2 + 0.22) * M.depth * flank * lipRelax;
    x *= 1 - groove * 0.19;
    y -= (y - lineY) * groove * 0.19;
    const verm = Math.exp(-Math.pow((Math.abs(dy) - 1.18) / 0.48, 2)) * Math.min(1, inMouth * 3.4) * lipRelax;
    x *= 1 + verm * 0.038 * M.depth;
    y += Math.sign(dy) * verm * half * 0.022 * M.depth;
    const commissure = Math.exp(-Math.pow((Math.abs(dy) - 0.15) / 0.28, 2)) * Math.min(1, inMouth * 2.2 + 0.18);
    x *= 1 - commissure * 0.035 * M.depth * flank;
    const maxStart = (M.paddle || M.wideGrin || M.duckbill) ? M.end - 0.055 : M.end - 0.016;
    const maxSpan = smooth01(maxStart, M.end + 0.03, u) * (1 - smooth01(LIP_U - 0.016, LIP_U + 0.006, u));
    if (maxSpan > 0 && dy > 0.42 && dy < 3.6) {
      const maxK = M.maxK ?? (L.mouth === 'big' ? 0.078 : L.mouth === 'upturned' ? 0.046 : L.mouth === 'inferior' ? 0.032 : 0.034);
      const maxPlate = Math.exp(-Math.pow((dy - 1.55) / 0.72, 2));
      const maxCrease = Math.exp(-Math.pow((dy - 2.55) / 0.34, 2));
      x *= 1 + (maxPlate * maxK - maxCrease * maxK * 0.48) * maxSpan * flank;
      if (M.paddle || M.maxPlateZ) zz += maxPlate * maxSpan * (M.maxPlateZ || 0.0045) * flank;
    }
    if (M.jut && y < lineY) zz += M.jut * Math.pow(Math.max(0, inMouth), 1.65) * Math.min(1, -dy * 0.95);
  }

  // seen from above the snout is rounded; smooth broad cranial bridge
  if (u > 0.885) zz -= snoutCurve(L, wid, x, u);
  if (u > 0.86 && u < LIP_U && sa > 0) {
    const bridgeU = Math.sin(Math.PI * clamp((u - 0.86) / (LIP_U - 0.86), 0, 1));
    y += top * 0.022 * bridgeU * sa * sa * (1 - flank * 0.5);
  }

  // the eye socket + sculpted supraorbital cranial brow ridge (眉骨弓) & suborbital cheek bone
  {
    const ez = O.z(EYE_U), ey = profileAt(L, O, EYE_U).top * EYE_H;
    const er = eyeR(L, O);
    const dz = zz - ez, dy = y - ey;
    const s = Math.exp(-((dz * 0.95) ** 2 + (dy * 1.2) ** 2) / (er * er * 1.35)) * flank;
    x *= 1 - 0.42 * s;
    const browZ = Math.exp(-((dz / (er * 1.32)) ** 2));
    const browY = Math.exp(-(((dy - er * 1.12) / (er * 0.42)) ** 2));
    const brow = browZ * browY * flank;
    x *= 1 + 0.058 * brow;
    y += er * 0.055 * brow;
    const subOrbY = Math.exp(-(((dy + er * 1.08) / (er * 0.36)) ** 2));
    x *= 1 + 0.028 * browZ * subOrbY * flank;
  }
  return { x, y, z: zz, top, bot, wid, centerY };
}

/* Position and orientation of the skin at (u, v): the point, the outward normal and the two
   tangent directions. Fins and eyes are hung off this so they can never float off the body. */
function surfaceFrame(L, O, u, v) {
  const P = sectionPoint(L, O, u, v);
  const du = 0.006, dv = 0.004;
  const pa = sectionPoint(L, O, u + du, v), pb = sectionPoint(L, O, u - du, v);
  const v2 = clamp(v + dv, 0.002, 0.998);
  const pc = sectionPoint(L, O, u, v2);
  const T1 = new THREE.Vector3(pa.x - pb.x, pa.y - pb.y, pa.z - pb.z);
  const T2 = new THREE.Vector3(pc.x - P.x, pc.y - P.y, pc.z - P.z);
  const n = new THREE.Vector3().crossVectors(T1, T2);
  const mid = profileAt(L, O, u);
  const ax = new THREE.Vector3(0, mid.centerY, P.z);
  const pos = new THREE.Vector3(P.x, P.y, P.z);
  if (n.lengthSq() < 1e-12) n.set(Math.sign(P.x) || 1, 0, 0);
  n.normalize();
  if (n.dot(pos.clone().sub(ax)) < 0) n.negate();
  const back = T1.clone().multiplyScalar(-1); back.addScaledVector(n, -back.dot(n)).normalize();
  const upv = new THREE.Vector3().crossVectors(back, n).normalize();
  const m = new THREE.Matrix4().makeBasis(n, upv, back.clone().negate());
  return { P: pos, n, back, up: upv, basis: m };
}

/* Drop a point onto the skin: take its station from z, then find the point of that section
   that lies in the same direction from the section's centre. Accessories whose outer edge
   must lie on the body (the eye's lid and socket rings) are snapped with this, so they follow
   a curved head instead of standing off it as a flat disc. */
function projectToSkin(L, O, p, lift = 0) {
  const u = clamp((p.z - BODY_TAIL) / (SNOUT - BODY_TAIL), 0.002, LIP_U);
  const mid = profileAt(L, O, u);
  const want = Math.atan2(p.y - mid.centerY, p.x);
  const right = p.x >= 0;
  let best = null, bd = 1e9;
  for (let k = 0; k <= 96; k++) {
    const v = right ? (k / 96) * 0.5 : 0.5 + (k / 96) * 0.5;
    const q = sectionPoint(L, O, u, v);
    let d = Math.abs(Math.atan2(q.y - mid.centerY, q.x) - want);
    if (d > Math.PI) d = 2 * Math.PI - d;
    if (d < bd) { bd = d; best = { q, v }; }
  }
  const q = best.q;
  const out = new THREE.Vector3(q.x, q.y - mid.centerY, 0).normalize();
  const r = new THREE.Vector3(q.x + out.x * lift, q.y + out.y * lift, q.z);
  r.uv = [u, best.v];
  return r;
}

/* The jaw of a look: the hinge (the corner of the gape), how far the lower jaw drops, and the
   ramp over which the skin ahead of the hinge goes from staying put to moving with the jaw.
   Ventral gular/isthmus skin below yH ramps smoothly further back along the throat so opening
   the mouth never folds chin triangles backward into the throat. */
const PROTRUDE_OF = (L) => (L.barbels && L.mouth === 'inferior') || L.protrude;
const GAPE_MAX = { big: 0.21, terminal: 0.15, upturned: 0.18, inferior: 0.13 };
function jawOf(L, O) {
  const M = mouthOf(L._oaLook, L);
  const hu = M.end;
  const hp = sectionPoint(L, O, hu, 0.25);
  const zH = hp.z, yH = hp.y;
  const zLip = O.z(LIP_U);
  const ramp = Math.max(0.008, Math.min(0.03, (zLip - zH) * 0.5));
  return {
    M, hu, zH, yH, zLip, ramp,
    ang: (M.gapeMax || GAPE_MAX[L.mouth] || 0.15) * (PROTRUDE_OF(L) ? 0.86 : 1),
    wz: (z) => smooth01(zH - 0.002, zH + ramp, z),
    wzLower: (z, y) => smooth01(zH - 0.002 - Math.max(0, yH - y) * 1.15, zH + ramp, z)
  };
}

/* Lip rings: C1 Hermite snout nose-cone flowing without any seam or collar from LIP_U into a
   tangent-matched (th >= th0) compact anatomical upper premaxilla arch and fitted lower mandible,
   tucking cleanly into a V-shaped rictus corner before turning into the oral vestibule. */
const LIP_RINGS = (() => {
  const out = [
    [1.0, 0.22, 0, 0.958, 'snout'],
    [1.0, 0.46, 0, 0.965, 'snout'],
    [1.0, 0.70, 0, 0.972, 'snout'],
    [1.0, 0.90, 0, 0.978, 'snout']
  ];
  const NR = 4;
  for (let k = 0; k <= NR; k++) {
    const t = k / NR;
    out.push([1.0, t, t, lerp(0.981, 0.993, t), 'roll']);
  }
  out.push([1.0, 0.42, 0.42, 0.997, 'in'], [1.0, 1.0, 1.0, 1.0, 'in']);
  return out;
})();

function lipRingPoint(L, O, M, P, cy, ri, v, lookId = '', basePt = null, prevPt = null, rictusBase = null, rictusPrev = null) {
  const [, tRing, , , kind] = LIP_RINGS[ri];
  const a = v * Math.PI * 2 - Math.PI / 2;
  const ca = Math.cos(a), sa = Math.sin(a);
  const ca2 = ca * ca;
  const OA = M && M.arch ? M : mouthOf(lookId, L);
  const pelagic = !!OA.pelagic;
  const predator = !!(OA.paddle || OA.duckbill || OA.wideGrin || OA.arch === 'fang_blade' || OA.arch === 'salmonid_kype');
  const cyprinid = !pelagic && !predator;
  const bPt = basePt || (() => { const q = sectionPoint(L, O, LIP_U, v); return [q.x, q.y, q.z]; })();
  const rBasePt = rictusBase || (() => { const q = sectionPoint(L, O, LIP_U, 0.25); return [q.x, q.y, q.z]; })();

  // Continuation of the exact cheek width & slope to the rictus corner.
  // Bucket / crescent / duckbill keep full cheek span; dainty mouths may tuck.
  const rictusW = Math.max(1e-4, Math.abs(rBasePt[0]));
  const rictusZ = rBasePt[2];
  const dzRictus = OA.dzRictus || (pelagic ? 0.0078 : 0.0068);
  let dxDzRictus = -rictusW * ((OA.duckbill || OA.wideGrin || OA.paddle) ? 2.4 : 8.5);
  if (rictusPrev) {
    const dzP = Math.max(0.0025, rictusZ - rictusPrev[2]);
    const slopeMin = (OA.duckbill || OA.wideGrin || OA.paddle) ? -rictusW * 4.5 : -rictusW * 18;
    dxDzRictus = clamp((rictusW - Math.abs(rictusPrev[0])) / dzP, slopeMin, -rictusW * 0.4);
  }
  const cornerTuck = OA.cornerTuck ?? 0.96;
  const wMin = OA.wCornerMin ?? 0.76;
  const wMax = OA.wCornerMax ?? 0.95;
  const wCorner = clamp((rictusW + dxDzRictus * dzRictus) * cornerTuck, rictusW * wMin, rictusW * wMax);

  const upH = P.centerY + P.top - cy, loH = cy - P.centerY + P.bot;
  const H = sa >= 0 ? upH : loH;
  const apUp = OA.apUp ?? 0.16;
  const apLo = OA.apLo ?? 0.16;
  const snoutSpan = OA.snoutSpan ?? 0.022;
  const apSide = sa >= 0 ? apUp : apLo;

  const upArch = sa > 0 ? sa * sa : 0;
  const loArch = sa < 0 ? sa * sa : 0;
  let jawZ = (OA.jawZLo || 0) * loArch + (OA.jawZUp || 0) * upArch;
  let chinContour = loArch * loArch * (OA.chinContour || 0);
  if (OA.kype && loArch > 0) {
    chinContour -= OA.kype * loArch * loArch;
    jawZ += OA.kype * 0.35 * loArch;
  }
  let tyLift = 0;
  if (OA.scoop && loArch > 0) tyLift -= OA.scoop * loArch * (1 - loArch) * 4;
  if (OA.kype && loArch > 0) tyLift += OA.kype * loArch * loArch;

  // Exact elliptical mouth arch (ca, sa => exponent 1.00, zero 4-corner diamond pinch!) on a parabolic (x, z) nose cone
  const faceTilt = clamp((OA.face || 0) * 0.42, -0.22, 0.28);
  const tx = ca * wCorner;
  const ty = cy + sa * H * apSide - chinContour + tyLift;
  const zMidline = Math.max(bPt[2] + 0.010, O.z(LIP_U) + snoutSpan + jawZ - (ty - cy) * faceTilt);
  const zCorner = rictusZ + dzRictus;
  const tz = lerp(zMidline, zCorner, ca2);

  // Compact anatomical lip border thickness (1.0..3.2 mm), tangent-matched at th0 > 0
  const th0 = pelagic ? 0.62 : predator ? 0.54 : 0.46;
  const th1 = Math.PI * 0.49;
  const c0 = Math.cos(th0), s0 = Math.sin(th0);
  const rMax = cyprinid ? 0.0032 : predator ? 0.0024 : 0.0018;
  const lipMul = cyprinid ? 0.13 : predator ? 0.10 : 0.075;
  const lipThick = clamp(Math.min(upH, loH) * lipMul, 0.0010, rMax);
  const rEff = lipThick * (1 - 0.62 * ca2);
  const slotFloor = (pelagic ? 0.022 : 0.032) * (1 - 0.86 * ca2);

  if (kind === 'snout') {
    const s = tRing;
    const s2 = s * s, s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s;
    const h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
    const dxC = tx - bPt[0], dyC = ty - bPt[1], dzC = Math.max(0.004, tz - bPt[2]);
    let m0x = dxC * 0.88, m0y = dyC * 0.88, m0z = dzC * 1.05;
    if (prevPt) {
      const dzPrev = Math.max(0.0025, bPt[2] - prevPt[2]);
      const kIn = clamp(dzC / dzPrev, 0.4, 3.8);
      m0x = lerp(dxC * 0.88, (bPt[0] - prevPt[0]) * kIn, 0.76);
      m0y = lerp(dyC * 0.88, (bPt[1] - prevPt[1]) * kIn, 0.76);
      m0z = dzC * 1.04;
    }
    const m1x = dxC * 1.04;
    const m1y = dyC * 1.12;
    const m1z = dzC * 0.88;
    return [
      h00 * bPt[0] + h10 * m0x + h01 * tx + h11 * m1x,
      h00 * bPt[1] + h10 * m0y + h01 * ty + h11 * m1y,
      h00 * bPt[2] + h10 * m0z + h01 * tz + h11 * m1z
    ];
  }

  if (kind === 'roll') {
    const th = lerp(th0, th1, tRing);
    const hk = clamp(Math.cos(th) / c0, 0, 1);
    const fk = (Math.sin(th) - s0) / (1 - s0);
    const wRoll = Math.max(wCorner * 0.72, wCorner - lipThick * 1.15 * (1 - hk));
    const hf = apSide * lerp(slotFloor, 1.0, hk);
    return [ca * wRoll, cy + sa * H * hf - chinContour * hk, tz + rEff * fk];
  }

  // 'in': turn smoothly back into the oral vestibule where teeth (ring6) and cavity (ring7) attach
  const wRollEnd = Math.max(wCorner * 0.72, wCorner - lipThick * 1.15);
  const wIn = Math.max(wCorner * 0.62, wRollEnd - lipThick * 1.6 * tRing);
  const hf = apSide * lerp(slotFloor, 0.38, tRing);
  const dzIn = rEff * (1.0 - 2.1 * tRing) - 0.0042 * tRing;
  return [ca * wIn, cy + sa * H * hf, tz + dzIn];
}

/* Near the corners of the mouth the jaws taper to a natural V-shaped rictus corner so the gape
   opens as an organic almond crescent rather than a rectangular box. */
function cornerTaper(v) {
  const dv = Math.min(Math.abs(v - 0.25), Math.abs(v - 0.75));
  return lerp(0.05, 1, smooth01(0, 0.16, dv));
}

/* The skin. Rows run tail → lips; ahead of the jaw hinge every row is cut along the gape seam
   (columns q1 = segs/4 and q3 = 3·segs/4 are doubled: one copy for the upper jaw, one for the
   lower), and a strip of zero-width quads joins the two copies, so when the jaw drops the corner
   of the mouth stretches like skin instead of tearing open. */
function bodyGeometry(L, lookId, rings = 72, segs = 48) {
  const O = outline(L);
  const M = bindOral(lookId, L);
  const J = jawOf(L, O);
  const q1 = segs / 4, q3 = (3 * segs) / 4;
  const pro = PROTRUDE[lookId] || 0;
  const rows = [];
  for (let i = 0; i <= rings; i++) {
    // denser toward the head, where the gill cover, eye and mouth need it
    const t = i / rings;
    const u = (t * 0.55 + 0.45 * (1 - Math.pow(1 - t, 1.6))) * LIP_U;
    const pts = [];
    for (let j = 0; j <= segs; j++) { const p = sectionPoint(L, O, u, j / segs); pts.push([p.x, p.y, p.z]); }
    rows.push({ u, uu: u, pts, jaw: u > J.hu + 1e-6 });
  }
  const P = profileAt(L, O, LIP_U);
  const cy = sectionPoint(L, O, LIP_U, 0.25).y;
  const snoutBasePts = rows[rows.length - 1].pts;
  const snoutPrevPts = rows[Math.max(0, rows.length - 2)].pts;
  const rictusBase = snoutBasePts[q1], rictusPrev = snoutPrevPts[q1];
  LIP_RINGS.forEach((spec, ri) => {
    const pts = [];
    for (let j = 0; j <= segs; j++) pts.push(lipRingPoint(L, O, M, P, cy, ri, j / segs, lookId, snoutBasePts[j], snoutPrevPts[j], rictusBase, rictusPrev));
    rows.push({ u: LIP_U, uu: spec[3], pts, jaw: true, lip: ri });
  });
  const pos = [], uv = [], rig = [], piv = [], idx = [];
  const wz = J.wz, wzLower = J.wzLower, wp = (z) => (pro ? smooth01(J.zLip - 0.035, J.zLip + 0.01, z) : 0);
  const push = (p, u, v, lower, gular = false) => {
    pos.push(p[0], p[1], p[2]); uv.push(u, v);
    const w = (lower || gular ? wzLower(p[2], p[1]) : wz(p[2])) * cornerTaper(v);
    if ((lower || gular) && w > 1e-4) { rig.push(7, w, p[0] >= 0 ? 1 : -1, wp(p[2])); piv.push(0, J.yH, J.zH); }
    else if (!lower && !gular && (w > 0 || (pro && p[2] > J.zLip - 0.04))) { rig.push(8, w, 0, wp(p[2])); piv.push(0, J.yH, J.zH); }
    else { rig.push(0, 0, 0, 0); piv.push(0, 0, 0); }
    return pos.length / 3 - 1;
  };
  const grid = [];
  rows.forEach((r) => {
    const ids = [], dup = {};
    for (let j = 0; j <= segs; j++) {
      const v = j / segs;
      const belowSeam = j < q1 || j > q3;
      const lower = r.jaw && belowSeam;
      const gular = !r.jaw && belowSeam && r.pts[j][1] < J.yH;
      ids.push(push(r.pts[j], r.uu, v, lower, gular));
    }
    if (r.jaw) for (const jc of [q1, q3]) dup[jc] = push(r.pts[jc], r.uu, jc / segs, true, false);
    grid.push({ ids, dup, jaw: r.jaw });
  });
  // the vertex a quad uses at (row, column): below the seam, a cut row's doubled column is the
  // lower copy
  const at = (ri, j, lowerSide) => {
    const g = grid[ri];
    if (g.jaw && (j === q1 || j === q3) && lowerSide) return g.dup[j];
    return g.ids[j];
  };
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < segs; j++) {
      // the quad between columns j and j+1 is on the lower jaw when it lies below the seam
      const lowerQ = j < q1 || j >= q3;
      const a = at(i, j, lowerQ), a1 = at(i, j + 1, lowerQ), b = at(i + 1, j, lowerQ), b1 = at(i + 1, j + 1, lowerQ);
      idx.push(a, a1, b, b, a1, b1);
    }
    // the corner membranes along the seam: smooth maxillary corner fold tapering into the rictus
    if (grid[i + 1].jaw && rows[i + 1].pts[q1][2] < J.zH + (J.zLip - J.zH) * 0.68) {
      const g0 = grid[i], g1 = grid[i + 1];
      const L0 = g0.jaw ? g0.dup[q1] : g0.ids[q1], U0 = g0.ids[q1], L1 = g1.dup[q1], U1 = g1.ids[q1];
      if (L0 !== U0 || L1 !== U1) idx.push(L0, U0, L1, L1, U0, U1);
      const L0b = g0.jaw ? g0.dup[q3] : g0.ids[q3], U0b = g0.ids[q3], L1b = g1.dup[q3], U1b = g1.ids[q3];
      if (L0b !== U0b || L1b !== U1b) idx.push(U0b, L0b, U1b, U1b, L0b, L1b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aRig', new THREE.Float32BufferAttribute(rig, 4));
  g.setAttribute('aPiv', new THREE.Float32BufferAttribute(piv, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Keep the maxillary overlap crease: only a light blend so the jaw cleft still catches light
  const nr = g.attributes.normal;
  grid.forEach((r) => {
    if (!r.jaw) return;
    for (const jc of [q1, q3]) {
      const a = r.ids[jc], b = r.dup[jc];
      const ax = nr.getX(a), ay = nr.getY(a), az = nr.getZ(a);
      const bx = nr.getX(b), by = nr.getY(b), bz = nr.getZ(b);
      const sx = ax + bx, sy = ay + by, sz = az + bz;
      const sl = Math.hypot(sx, sy, sz) || 1;
      const mix = 0.18;
      const ux = ax * (1 - mix) + (sx / sl) * mix, uy = ay * (1 - mix) + (sy / sl) * mix, uz = az * (1 - mix) + (sz / sl) * mix;
      const lx = bx * (1 - mix) + (sx / sl) * mix, ly = by * (1 - mix) + (sy / sl) * mix, lz = bz * (1 - mix) + (sz / sl) * mix;
      const ul = Math.hypot(ux, uy, uz) || 1, ll = Math.hypot(lx, ly, lz) || 1;
      nr.setXYZ(a, ux / ul, uy / ul, uz / ul);
      nr.setXYZ(b, lx / ll, ly / ll, lz / ll);
    }
  });
  const ring7 = grid[grid.length - 1];
  const ring6 = grid[grid.length - 2];
  return { g, O, J, q1, q3, cy, P, rings: rows, ring7: { pts: rows[rows.length - 1].pts }, ring6: { pts: rows[rows.length - 2].pts }, segs, grid, ring7i: ring7, ring6i: ring6 };
}

/* A fin from its base (two points on the body) and a curved outer edge through the
   given points. Coordinates are [z, y]. */
function edgeShape(base0, edge, base1) {
  const sh = new THREE.Shape();
  sh.moveTo(base0[0], base0[1]);
  sh.splineThru([...edge, base1].map((p) => new THREE.Vector2(p[0], p[1])));
  sh.lineTo(base0[0], base0[1]);
  return sh;
}

/* A fin is a fan of rays. It is meshed as one: a grid of rays leaving a root point, each ray
   running from where it enters the fin outline to where it leaves it. Texture u runs out
   along the ray and v across the fan, so the painted rays are the geometric rays, the
   membrane corrugates between them, and the margin is exactly the outline. (A triangulated
   outline with polar UVs smeared the rays into zig-zags across its long thin triangles.) */
// fin mesh resolution for the fish being built: full for the catch and the fight, half for
// the aquarium crowd and the jumpers (set by buildFish)
let FIN_Q = 1;
function finMesh(points, mat, { thickness = 0, rays: raysIn, steps: stepsIn, pleat = 1, scallop = 0.022 } = {}) {
  let shape = points;
  if (Array.isArray(points)) {
    shape = new THREE.Shape();
    points.forEach((p, i) => (i ? shape.lineTo(p[0], p[1]) : shape.moveTo(p[0], p[1])));
  }
  const poly = shape.getSpacedPoints(Array.isArray(points) ? 120 : 200).map((v) => [v.x, v.y]);
  if (poly.length > 2) {
    const a = poly[0], b = poly[poly.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-7) poly.pop();
  }
  let minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [z, y] of poly) { minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  // where the rays come from: a given root (tail, paired fins); for fins along the back or
  // belly, a point ahead of the base and inside the body, so the rays rise and sweep back
  const fw = maxZ - minZ, fh = maxY - minY;
  // enough rays to carry the corrugation on a big fin, few on a finlet
  const size = Math.hypot(fw, fh);
  const rays = raysIn ?? Math.max(8, Math.round(clamp(size / 0.2, 0.2, 1) * 46 * FIN_Q));
  const steps = stepsIn ?? Math.max(3, Math.round(clamp(size / 0.2, 0.3, 1) * 9 * FIN_Q));
  let rz = maxZ + fw * 0.02, ry = (minY + maxY) / 2;
  if (points.root) { rz = points.root[0]; ry = points.root[1]; }
  else if (minY > -0.025) { rz = maxZ + fw * 0.25; ry = minY - fh * 0.7; }
  else if (maxY < 0.025) { rz = maxZ + fw * 0.25; ry = maxY + fh * 0.7; }
  // angular range: angles of the outline seen from the root, measured from the -z direction
  const angOf = (z, y) => Math.atan2(y - ry, -(z - rz));
  let aMin = Infinity, aMax = -Infinity;
  for (const [z, y] of poly) { const a = angOf(z, y); aMin = Math.min(aMin, a); aMax = Math.max(aMax, a); }
  const span = aMax - aMin;
  aMin += span * 0.004; aMax -= span * 0.004;
  // every crossing of a ray with the outline
  const hits = (dz, dy) => {
    const out = [];
    for (let k = 0; k < poly.length; k++) {
      const [z0, y0] = poly[k], [z1, y1] = poly[(k + 1) % poly.length];
      const ex = z1 - z0, ey = y1 - y0;
      const den = dz * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const qx = z0 - rz, qy = y0 - ry;
      const t = (qx * ey - qy * ex) / den;        // along the ray
      const s = (qx * dy - qy * dz) / den;        // along the edge
      if (t > 1e-6 && s >= 0 && s <= 1) out.push(t);
    }
    return out.sort((a, b) => a - b);
  };
  const rootInside = hits(-1, 0.0001).length % 2 === 1;
  const pos = [], uv = [], idx = [];
  const spanR = [];
  for (let i = 0; i <= rays; i++) {
    const a = aMin + (aMax - aMin) * (i / rays);
    const dz = -Math.cos(a), dy = Math.sin(a);
    const h = hits(dz, dy);
    let r0 = 0, r1 = 0;
    if (rootInside) { r0 = 0; r1 = h.length ? h[0] : 0; }
    else if (h.length >= 2) { r0 = h[0]; r1 = h[1]; }
    else if (h.length === 1) { r0 = h[0]; r1 = h[0]; }
    spanR.push([r0, r1, dz, dy]);
  }
  let rMax = 1e-5;
  for (const [, r1] of spanR) rMax = Math.max(rMax, r1);
  const v0 = 1 / rays;
  spanR.forEach(([r0, r1Raw, dz, dy], i) => {
    const v = i / rays;
    // Scalloped inter-ray trailing margin (membrane dips gently between dichotomous fin ray tips)
    const rayWave = Math.cos(v * Math.PI * 21);
    const edgeFade = Math.sin(Math.PI * v);
    const r1 = r1Raw * (1 - scallop * edgeFade * (1 - Math.abs(rayWave)));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      // more rows near the margin, where the outline and the ragged edge live
      const tt = 1 - Math.pow(1 - t, 1.35);
      const r = r0 + (r1 - r0) * tt;
      const z = rz + dz * r, y = ry + dy * r;
      // 3D fin-ray ribbing: prominent lepidotrichia ridges near the fleshy peduncle base, feathering toward gossamer edge
      const out = Math.min(1, (r - r0) / Math.max(1e-4, (r1 - r0))) * Math.min(1, (r1 - r0) / 0.05);
      const rayRib = rayWave * 0.0020 * pleat * out * (1.15 - 0.35 * tt) * Math.min(1, r1 / 0.06);
      const cup = Math.sin(v * Math.PI) * (r / rMax) * (r / rMax) * 0.0065 * pleat;
      pos.push(Math.sin(z * 40) * thickness + rayRib + cup, y, z);
      uv.push(tt, v);
    }
  });
  const row = steps + 1;
  for (let i = 0; i < rays; i++) {
    const [a0, a1] = spanR[i], [b0, b1] = spanR[i + 1];
    if (a1 - a0 < 1e-5 && b1 - b0 < 1e-5) continue;    // a ray that misses the fin
    for (let k = 0; k < steps; k++) {
      const a = i * row + k, b = a + row;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  void v0;
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

/* ---------- the rig of each part ---------- */

const uOfZ = (z) => (z - BODY_TAIL) / (SNOUT - BODY_TAIL);
let BUILD_N = 0;
const hash1 = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const hashStr = (str) => { let h = 7; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 100003; return h; };
// tail beats per second at 40 cm for a swimming speed in body lengths a second
const FREQ_K = [[0, 0.6], [0.3, 1.0], [0.9, 2.0], [2.4, 4.0], [3.4, 5.0]];
function swimFreq(sp) {
  sp = Math.max(0, sp);
  for (let i = 1; i < FREQ_K.length; i++) {
    if (sp <= FREQ_K[i][0]) { const [a0, f0] = FREQ_K[i - 1], [a1, f1] = FREQ_K[i]; return f0 + (f1 - f0) * (sp - a0) / (a1 - a0); }
  }
  return FREQ_K[FREQ_K.length - 1][1];
}
const DORSAL_FOLD = { long: 0.45, short: 0.8, spiny: 0.85, tuna: 1.0, sail: 1.05, rear: 0.55, small: 0.6, ribbon: 0 };

function finTextureFor(L, spiny, lookId = '') {
  return finTexture(L.fin, L.finA, spiny, !!L.finEdge, finCutoutStemFor(lookId, spiny));
}

/* A cone (tooth, raker) from a base point along a direction, with its rig baked in.
   recurve > 0 bends the enamel tip back toward the throat (true piscivore fangs). */
function coneAt(base, dir, len, r, rig, recurve = 0) {
  const axis = dir.clone().normalize();
  const g = new THREE.ConeGeometry(r, len, 6, 1, false);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
  g.applyQuaternion(q);
  g.translate(base.x + axis.x * len * 0.5, base.y + axis.y * len * 0.5, base.z + axis.z * len * 0.5);
  const ng = g.toNonIndexed();
  if (recurve > 0) {
    const pa = ng.attributes.position;
    const throat = new THREE.Vector3(0, 0, -1);
    let bendAxis = new THREE.Vector3().crossVectors(axis, throat);
    if (bendAxis.lengthSq() < 1e-10) bendAxis.set(Math.sign(base.x) || 1, 0, 0);
    bendAxis.normalize();
    const tmp = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) {
      tmp.set(pa.getX(i), pa.getY(i), pa.getZ(i)).sub(base);
      const t = clamp(tmp.dot(axis) / Math.max(1e-6, len), 0, 1);
      tmp.applyAxisAngle(bendAxis, -recurve * t * t);
      pa.setXYZ(i, base.x + tmp.x, base.y + tmp.y, base.z + tmp.z);
    }
  }
  const n = ng.attributes.position.count;
  const R = new Float32Array(n * 4), P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { R.set(rig.r, i * 4); P.set(rig.p, i * 3); }
  ng.setAttribute('aRig', new THREE.BufferAttribute(R, 4));
  ng.setAttribute('aPiv', new THREE.BufferAttribute(P, 3));
  ng.deleteAttribute('uv');
  ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return ng;
}

function cavityTexture(L, lookId = '') {
  const mouthStem = resolveOptionalStem(mouthUvStemFor(lookId)) || resolveOptionalStem(MOUTH_PALATE_STEM);
  const key = `cav-${L.mouthIn || ''}-${L.back}-${mouthStem || 'proc'}`;
  if (skinCache.has(key)) return skinCache.get(key);
  const W = 256, H = 128;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  const bc = document.createElement('canvas'); bc.width = W; bc.height = H;
  const bg = bc.getContext('2d', { willReadFrequently: true });
  const paintBase = () => {
    // u: depth (front → throat), v: around the mouth (floor at 0 and 1, palate at 0.5)
    // Pre-occluded cool pearl-ivory / muted beige oral mucosa fading rapidly into deep pharyngeal shadow (#141113)
    const baseGrad = g.createLinearGradient(0, 0, W, 0);
    baseGrad.addColorStop(0, '#787270');
    baseGrad.addColorStop(0.16, '#5c5656');
    baseGrad.addColorStop(0.34, '#2c2729');
    baseGrad.addColorStop(0.58, '#161214');
    baseGrad.addColorStop(1, '#0e0b0d');
    g.fillStyle = baseGrad; g.fillRect(0, 0, W, H);
    bg.fillStyle = '#808080'; bg.fillRect(0, 0, W, H);
    for (let i = 0; i < 12; i++) {
      const y = H * (0.34 + 0.32 * i / 12);
      g.strokeStyle = `rgba(216,210,204,${0.035 + 0.015 * Math.sin(i)})`; g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(W * 0.04, y); g.lineTo(W * 0.34, y + Math.sin(i * 1.7) * 1.1); g.stroke();
      bg.strokeStyle = 'rgba(136,136,136,0.18)'; bg.lineWidth = 1.0;
      bg.beginPath(); g.moveTo(W * 0.04, y); g.lineTo(W * 0.34, y + Math.sin(i * 1.7) * 1.1); bg.stroke();
    }
    // median palatine raphe
    g.strokeStyle = 'rgba(210,180,176,0.18)'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(W * 0.04, H * 0.5); g.lineTo(W * 0.55, H * 0.5); g.stroke();
    // crimson gill-arch slits in the mid-throat
    for (let s = 0; s < 6; s++) {
      const x = W * (0.40 + s * 0.075);
      const a = 0.22 + 0.10 * Math.sin(s * 1.3);
      g.strokeStyle = `rgba(132,28,36,${a.toFixed(3)})`;
      g.lineWidth = 1.7;
      g.beginPath();
      g.moveTo(x, H * 0.10);
      g.quadraticCurveTo(x + 5, H * 0.5, x - 2, H * 0.90);
      g.stroke();
    }
    const gr = g.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, 'rgba(18,12,14,0.00)');
    gr.addColorStop(0.22, 'rgba(16,10,12,0.10)');
    gr.addColorStop(0.48, 'rgba(10,6,8,0.52)');
    gr.addColorStop(0.74, 'rgba(6,3,4,0.86)');
    gr.addColorStop(1, 'rgba(2,1,2,0.96)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  };
  paintBase();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping;
  t.userData.shared = true;
  const cavBump = new THREE.CanvasTexture(bc);
  cavBump.wrapS = THREE.ClampToEdgeWrapping; cavBump.wrapT = THREE.RepeatWrapping;
  cavBump.userData.shared = true;
  t.userData.cavBump = cavBump;
  if (mouthStem) {
    const mRec = customTexRecord(mouthStem, { srgb: true });
    const fuseMouth = (mTex) => {
      if (t.userData.mouthFused || !mTex || !mTex.image) return;
      t.userData.mouthFused = true;
      g.save();
      g.globalAlpha = 0.62;
      g.globalCompositeOperation = 'overlay';
      g.drawImage(mTex.image, 0, 0, W, H);
      g.restore();
      g.save();
      g.globalAlpha = 0.28;
      g.globalCompositeOperation = 'source-atop';
      g.drawImage(mTex.image, 0, 0, W, H);
      g.restore();
      const shade = g.createLinearGradient(0, 0, W, 0);
      shade.addColorStop(0, 'rgba(18,14,16,0)');
      shade.addColorStop(0.42, 'rgba(18,14,16,0.12)');
      shade.addColorStop(1, 'rgba(10,8,10,0.55)');
      g.fillStyle = shade;
      g.fillRect(0, 0, W, H);
      t.needsUpdate = true;
    };
    if (mRec.loaded) fuseMouth(mRec.tex);
    else if (!mRec.failed) mRec.clones.push(fuseMouth);
  }
  skinCache.set(key, t);
  return t;
}

const SLOT_NAMES = ['body', 'finSoft', 'finSpiny', 'spine', 'adipose', 'finlet', 'gill', 'lam', 'iris', 'ball', 'cornea', 'pit', 'barbel', 'bill', 'cavity', 'tongue', 'teeth', 'raker'];
const SLOT_MAT = Object.fromEntries(SLOT_NAMES.map((s) => { const m = new THREE.Material(); m.userData.slot = s; return [s, m]; }));
const geoCache = new Map();

function makeFishMaterial(slot, lookId, L, variant, U) {
  switch (slot) {
    case 'body': {
      const skin = paintSkin(lookId, L, variant);
      const scaleNorm = L.scale > 0 ? 1.05 : 0.38;
      const bodyMat = swimify(new THREE.MeshPhysicalMaterial({
        map: skin.map, roughnessMap: skin.bump,
        bumpMap: skin.bump, bumpScale: 0.011,
        normalMap: skin.normal, normalScale: new THREE.Vector2(scaleNorm, scaleNorm),
        roughness: lerp(0.40, 0.22, L.silver), metalness: L.silver * 0.25 + (L.gold ? 0.12 : 0),
        ior: 1.38,
        clearcoat: 0.94, clearcoatRoughness: L.scale > 0 ? 0.10 : 0.065,
        clearcoatNormalMap: skin.normal, clearcoatNormalScale: new THREE.Vector2(0.46, 0.46),
        iridescence: clamp(0.18 + L.silver * 0.48 + (L.gold ? 0.18 : 0), 0.18, 0.78),
        iridescenceIOR: 1.36, iridescenceThicknessRange: [165, 540],
        sheen: 0.20, sheenColor: new THREE.Color(L.flank).lerp(new THREE.Color('#dff6ff'), 0.28), sheenRoughness: 0.42
      }), U, 'body');
      const customStem = resolveSkinStem(lookId);
      if (customStem) {
        applyOptionalCustomStem(bodyMat, 'bumpMap', customStem, {
          repeat: [1, 2],
          srgb: false,
          wrapS: THREE.RepeatWrapping,
          wrapT: THREE.MirroredRepeatWrapping,
          onApply: (m) => { m.bumpScale = 0.012; }
        });
      }
      const scaleNormalStem = bodyScaleNormalStemFor(lookId, L);
      if (scaleNormalStem) {
        const scaleNormal = customNormalTex(scaleNormalStem, {
          repeat: [1, 2],
          clampEdge: false,
          wrapS: THREE.RepeatWrapping,
          wrapT: THREE.MirroredRepeatWrapping
        });
        const detailScale = scaleNormalStem === LARGE_CARP_SCALE_NORMAL_STEM ? 0.30
          : scaleNormalStem === FINE_SCALE_NORMAL_STEM ? 0.20
            : 0.24;
        bodyMat.normalMap = scaleNormal;
        bodyMat.normalScale = new THREE.Vector2(detailScale, detailScale);
        bodyMat.clearcoatNormalMap = scaleNormal;
        bodyMat.clearcoatNormalScale = new THREE.Vector2(detailScale * 0.45, detailScale * 0.45);
      }
      const poreStem = resolveOptionalStem(OPERCULUM_PORES_NORMAL_STEM);
      if (poreStem && !scaleNormalStem) {
        bodyMat.normalMap = customNormalTex(poreStem, { repeat: [1, 1], clampEdge: true });
        bodyMat.normalScale = new THREE.Vector2(0.18, 0.18);
      }
      return bodyMat;
    }
    case 'finSoft':
    case 'finSpiny': {
      const fTex = finTextureFor(L, slot === 'finSpiny', lookId);
      const cutStem = resolveOptionalStem(finCutoutStemFor(lookId, slot === 'finSpiny'));
      const cutMap = cutStem
        ? customCutoutAlphaTex(cutStem, { translucency: 0.28, fallbackKind: 'fin', clampEdge: true })
        : null;
      const finMat = swimify(new THREE.MeshPhysicalMaterial({
        map: cutMap || fTex,
        color: new THREE.Color(L.fin).lerp(new THREE.Color('#fff6ea'), 0.38),
        bumpMap: fTex.userData && fTex.userData.finBump ? fTex.userData.finBump : null,
        bumpScale: 0.0045,
        transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, depthWrite: false,
        roughness: 0.36, clearcoat: 0.86, clearcoatRoughness: 0.11,
        iridescence: clamp(0.12 + L.silver * 0.24, 0.12, 0.42), iridescenceIOR: 1.34,
        opacity: 1
      }), U, 'fin');
      const finNormalStem = resolveOptionalStem(FIN_NORMAL_STEM);
      if (finNormalStem) {
        finMat.normalMap = customNormalTex(finNormalStem, {
          repeat: [1, 1],
          clampEdge: true,
          wrapS: THREE.ClampToEdgeWrapping,
          wrapT: THREE.ClampToEdgeWrapping
        });
        finMat.normalScale = new THREE.Vector2(0.26, 0.26);
      }
      const finStem = resolveOptionalStem(FIN_RAYS_STEM);
      if (finStem) {
        applyOptionalCustomStem(finMat, 'bumpMap', finStem, {
          srgb: false,
          onApply: (m) => { m.bumpScale = 0.006; }
        });
      }
      return finMat;
    }
    case 'spine':
      return swimify(new THREE.MeshStandardMaterial({ color: new THREE.Color(L.fin).multiplyScalar(0.7), roughness: 0.38 }), U);
    case 'adipose':
      return swimify(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(L.back), roughness: 0.32, side: THREE.DoubleSide, clearcoat: 1, clearcoatRoughness: 0.08 }), U, 'fin');
    case 'finlet':
      return swimify(new THREE.MeshStandardMaterial({ color: 0xf0c020, roughness: 0.34, side: THREE.DoubleSide, metalness: 0.25 }), U);
    case 'gill': {
      const gillMat = swimify(new THREE.MeshPhysicalMaterial({
        color: 0x862022, roughness: 0.30, clearcoat: 0.94, clearcoatRoughness: 0.10,
        iridescence: 0.18, iridescenceIOR: 1.36, side: THREE.DoubleSide
      }), U);
      const gillStem = resolveOptionalStem(GILL_DETAIL_STEM);
      if (gillStem) {
        applyOptionalCustomStem(gillMat, 'map', gillStem, {
          repeat: [1, 1], srgb: true,
          onApply: (m) => { m.color.setHex(0x8e2426); }
        });
        applyOptionalCustomStem(gillMat, 'bumpMap', gillStem, { srgb: false, onApply: (m) => { m.bumpScale = 0.0055; } });
      }
      const nacreStem = resolveOptionalStem(OPERCULUM_NACRE_STEM);
      if (nacreStem) applyOptionalCustomStem(gillMat, 'bumpMap', nacreStem, { srgb: false, onApply: (m) => { m.bumpScale = 0.0042; } });
      return gillMat;
    }
    case 'lam': {
      const lamMat = swimify(new THREE.MeshPhysicalMaterial({ color: 0xc8302c, roughness: 0.28, clearcoat: 0.90, clearcoatRoughness: 0.09, side: THREE.DoubleSide }), U, 'fin');
      const gillStem = resolveOptionalStem(GILL_DETAIL_STEM);
      if (gillStem) applyOptionalCustomStem(lamMat, 'bumpMap', gillStem, { srgb: false, onApply: (m) => { m.bumpScale = 0.0048; } });
      return lamMat;
    }
    case 'iris': {
      const iTex = eyeTexture(L.gold ? '#e0b040' : L.glassEye ? '#c8d8c0' : '#c9a040', irisStemFor(lookId));
      return swimify(new THREE.MeshPhysicalMaterial({
        map: iTex,
        bumpMap: iTex,
        bumpScale: 0.0008,
        roughness: 0.20,
        metalness: L.gold ? 0.34 : anatomyGuildOf(lookId) === 'pelagic' ? 0.30 : 0.22,
        clearcoat: 0.45,
        clearcoatRoughness: 0.12,
        iridescence: L.glassEye ? 0.85 : anatomyGuildOf(lookId) === 'pelagic' ? 0.42 : 0.18,
        iridescenceIOR: 1.42,
        side: THREE.DoubleSide
      }), U);
    }
    case 'ball':
      return swimify(new THREE.MeshPhysicalMaterial({ color: 0x050709, roughness: 0.12, clearcoat: 0.85, clearcoatRoughness: 0.06 }), U);
    case 'cornea': {
      const corMat = swimify(new THREE.MeshPhysicalMaterial({
        color: 0x05090d,
        roughness: 0.04,
        metalness: 0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.018,
        ior: 1.48,
        reflectivity: 1.0,
        specularIntensity: 1.0,
        envMapIntensity: 1.18,
        transparent: true,
        opacity: 0.06,
        depthWrite: false
      }), U, 'cornea');
      corMat.userData.isCornea = true;
      return corMat;
    }
    case 'pit':
      return swimify(new THREE.MeshStandardMaterial({ color: 0x0c0806, roughness: 0.7 }), U);
    case 'barbel': {
      const barbMat = swimify(new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(L.flank).lerp(new THREE.Color('#c8927c'), 0.28).multiplyScalar(0.86),
        roughness: 0.34,
        clearcoat: 0.90,
        clearcoatRoughness: 0.11,
        sheen: 0.35,
        sheenColor: new THREE.Color('#ffdcd0')
      }), U);
      const palateStem = resolveOptionalStem(MOUTH_PALATE_STEM);
      if (palateStem) applyOptionalCustomStem(barbMat, 'bumpMap', palateStem, { repeat: [2, 1], srgb: false, onApply: (m) => { m.bumpScale = 0.0005; } });
      return barbMat;
    }
    case 'bill':
      return swimify(new THREE.MeshStandardMaterial({ color: 0x152038, roughness: 0.38 }), U);
    case 'cavity': {
      const cavTex = cavityTexture(L, lookId);
      const cavMat = swimify(new THREE.MeshPhysicalMaterial({
        map: cavTex,
        bumpMap: cavTex.userData && cavTex.userData.cavBump ? cavTex.userData.cavBump : null,
        bumpScale: 0.0008,
        roughness: 0.42,
        clearcoat: 0.38,
        clearcoatRoughness: 0.22,
        side: THREE.DoubleSide,
        envMapIntensity: 0.07
      }), U);
      const palateNrm = resolveOptionalStem(MOUTH_PALATE_NORMAL_STEM);
      if (palateNrm) {
        applyOptionalCustomStem(cavMat, 'bumpMap', palateNrm, {
          srgb: false, clampEdge: true,
          onApply: (m) => { m.bumpScale = 0.0014; }
        });
      }
      return cavMat;
    }
    case 'tongue': {
      return swimify(new THREE.MeshPhysicalMaterial({
        color: 0x8a6a66,
        roughness: 0.46,
        clearcoat: 0.32,
        clearcoatRoughness: 0.24,
        envMapIntensity: 0.08
      }), U);
    }
    case 'teeth':
      return swimify(new THREE.MeshPhysicalMaterial({
        color: 0xdcd5c4,
        roughness: 0.22,
        clearcoat: 0.85,
        clearcoatRoughness: 0.10,
        transparent: true,
        opacity: 0.80,
        envMapIntensity: 0.28
      }), U);
    case 'raker':
      return swimify(new THREE.MeshPhysicalMaterial({ color: 0x201a1c, roughness: 0.55, clearcoat: 0.20, envMapIntensity: 0.08 }), U);
    default:
      return swimify(new THREE.MeshStandardMaterial({ color: 0x888888 }), U);
  }
}

function bakeRiggedGeo(pos, uv, rig, piv, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aRig', new THREE.Float32BufferAttribute(rig, 4));
  g.setAttribute('aPiv', new THREE.Float32BufferAttribute(piv, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function spearLoftGeo({ z0, z1, y0, y1, w0, w1, h0, h1, rings = 10, segs = 12, rigId = 8, wgt = 0.55, py = 0, pz = 0, uvU0 = 0, uvU1 = 1 }) {
  const pos = [], uv = [], rig = [], piv = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const te = 1 - Math.pow(1 - t, 1.28);
    const z = lerp(z0, z1, te);
    const y = lerp(y0, y1, te);
    const w = Math.max(0.00035, lerp(w0, w1, Math.pow(t, 0.82)));
    const h = Math.max(0.00022, lerp(h0, h1, Math.pow(t, 0.70)));
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      pos.push(ca * w, y + sa * h, z);
      uv.push(lerp(uvU0, uvU1, t), j / segs);
      rig.push(rigId, wgt * (1 - t * 0.35), 0, 0);
      piv.push(0, py, pz);
    }
  }
  const stride = segs + 1;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * stride + j, b = a + stride;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  return bakeRiggedGeo(pos, uv, rig, piv, idx);
}

function billfishRostrumGeos(L, O, J) {
  const tip = sectionPoint(L, O, LIP_U, 0.5);
  const lip = sectionPoint(L, O, LIP_U, 0.25);
  const chin = sectionPoint(L, O, LIP_U, 0.0);
  const midSn = sectionPoint(L, O, Math.max(0.90, LIP_U - 0.035), 0.5);
  const zBase = lerp(midSn.z, Math.max(tip.z, O.z(LIP_U)), 0.18);
  const yBase = lerp(midSn.y, lerp(tip.y, lip.y, 0.40), 0.62);
  const wBase = Math.max(0.0065, Math.abs(sectionPoint(L, O, Math.max(0.90, LIP_U - 0.02), 0.25).x) * 0.92);
  const hBase = Math.max(0.0036, profileAt(L, O, LIP_U).top * 0.16);
  const dorsal = spearLoftGeo({
    z0: zBase, z1: zBase + 0.262, y0: yBase, y1: yBase - 0.004,
    w0: wBase * 0.82, w1: 0.00042, h0: hBase * 0.92, h1: 0.00032,
    rings: 14, segs: 16, rigId: 8, wgt: 0.38, py: J.yH, pz: J.zH
  });
  const ventral = spearLoftGeo({
    z0: zBase + 0.004, z1: zBase + 0.236, y0: yBase - hBase * 0.62, y1: yBase - 0.008,
    w0: wBase * 0.70, w1: 0.00036, h0: hBase * 0.42, h1: 0.00018,
    rings: 10, segs: 14, rigId: 8, wgt: 0.34, py: J.yH, pz: J.zH, uvU0: 0.04, uvU1: 0.18
  });
  const mandible = spearLoftGeo({
    z0: chin.z - 0.004, z1: chin.z + 0.068, y0: chin.y + 0.001, y1: chin.y - 0.0028,
    w0: Math.max(0.0036, Math.abs(lip.x) * 0.42), w1: 0.00028,
    h0: hBase * 0.52, h1: 0.00018,
    rings: 8, segs: 12, rigId: 7, wgt: 0.90, py: J.yH, pz: J.zH, uvU0: 0.02, uvU1: 0.12
  });
  return { dorsal, ventral, mandible };
}


function getFishTemplate(lookId, L, hi) {
  const key = `${lookId}|${hi ? 1 : 0}`;
  if (geoCache.has(key)) return geoCache.get(key);
  bindOral(lookId, L);
  FIN_Q = hi ? 1 : 0.5;
  const body = SLOT_MAT.body, fm = SLOT_MAT.finSoft, fs = SLOT_MAT.finSpiny;
  const BG = bodyGeometry(L, lookId, hi ? 72 : 30, hi ? 48 : 20);
  const { g, O, J } = BG;
  const M = J.M;
  const group = new THREE.Group();
  const bodyMesh = new THREE.Mesh(g, body);
  bodyMesh.castShadow = true; bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  const zAt = (u) => O.z(u);
  const topAt = (u) => O.top(u) * 1.022;   // the back ridge rides above the raw profile
  const botAt = (u) => -O.bot(u) * 1.012;
  // rigs for the median fins: each point folds or flutters about the base directly under it
  const dorsalRig = (mesh, id = 2) => {
    const bb = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position);
    const fh = Math.max(0.01, bb.max.y - topAt(clamp(uOfZ((bb.min.z + bb.max.z) / 2), 0, 1)));
    mesh.userData.rig = (x, y, z, o) => {
      const by = topAt(clamp(uOfZ(z), 0, 1)) - 0.014;
      o.id = id; o.w = 1; o.h = clamp((y - by) / fh, 0, 1.3); o.px = 0; o.py = by; o.pz = z;
    };
    return mesh;
  };
  const analRig = (mesh) => {
    const bb = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position);
    const fh = Math.max(0.01, botAt(clamp(uOfZ((bb.min.z + bb.max.z) / 2), 0, 1)) - bb.min.y);
    mesh.userData.rig = (x, y, z, o) => {
      const by = botAt(clamp(uOfZ(z), 0, 1)) + 0.01;
      o.id = 3; o.w = 1; o.h = clamp((by - y) / fh, 0, 1.3); o.px = 0; o.py = by; o.pz = z;
    };
    return mesh;
  };
  const tz = BODY_TAIL;
  const ped = L.ped;
  // caudal fin: it grows out of the peduncle. The root is a narrow neck set inside the
  // body's tail station, then the fin spreads into two lobes with a curved trailing edge and
  // a notch between them, so it is a tail, not a paddle stuck on the end.
  const cf = L.caudal;
  if (cf !== 'none') {
    const u0 = 0.135, r0 = zAt(u0), hy = topAt(u0) * 0.92;
    const sh = new THREE.Shape();
    sh.moveTo(r0, hy);
    const pelagicCrescent = cf === 'forked' && (lookId === 'culter' || lookId === 'sharpbelly' || lookId === 'mackerel' || lookId === 'yellowtail' || lookId === 'sardine' || lookId === 'horsemackerel');
    const royalFan = cf === 'forked' && (lookId === 'koi' || lookId === 'goldenkoi');
    let tailScallop = 0.024;
    if (pelagicCrescent) {
      // Deeply cleft razor-forked pelagic / culter scissor crescent
      sh.bezierCurveTo(r0 - 0.025, ped + 0.052, tz - 0.095, 0.145, tz - 0.245, 0.195);
      sh.bezierCurveTo(tz - 0.165, 0.095, tz - 0.095, 0.018, tz - 0.058, 0.0);
      sh.bezierCurveTo(tz - 0.095, -0.018, tz - 0.165, -0.095, tz - 0.252, -0.198);
      sh.bezierCurveTo(tz - 0.095, -0.142, r0 - 0.025, -ped - 0.052, r0, -hy);
      tailScallop = 0.014;
    } else if (royalFan) {
      // Broad flowing koi fan-fork with rounded royal lobes
      sh.bezierCurveTo(r0 - 0.02, ped + 0.065, tz - 0.11, 0.165, tz - 0.245, 0.192);
      sh.bezierCurveTo(tz - 0.205, 0.115, tz - 0.145, 0.028, tz - 0.112, 0.0);
      sh.bezierCurveTo(tz - 0.145, -0.028, tz - 0.205, -0.115, tz - 0.245, -0.190);
      sh.bezierCurveTo(tz - 0.11, -0.162, r0 - 0.02, -ped - 0.065, r0, -hy);
      tailScallop = 0.032;
    } else if (cf === 'forked') {
      sh.bezierCurveTo(r0 - 0.02, ped + 0.048, tz - 0.10, 0.122, tz - 0.228, 0.178);
      sh.bezierCurveTo(tz - 0.168, 0.088, tz - 0.115, 0.02, tz - 0.085, 0.0);
      sh.bezierCurveTo(tz - 0.115, -0.02, tz - 0.168, -0.088, tz - 0.228, -0.175);
      sh.bezierCurveTo(tz - 0.10, -0.120, r0 - 0.02, -ped - 0.048, r0, -hy);
      tailScallop = 0.026;
    } else if (cf === 'lunate') {
      sh.bezierCurveTo(r0 - 0.03, ped + 0.062, tz - 0.075, 0.18, tz - 0.182, 0.224);
      sh.bezierCurveTo(tz - 0.128, 0.102, tz - 0.095, 0.02, tz - 0.070, 0.0);
      sh.bezierCurveTo(tz - 0.095, -0.02, tz - 0.128, -0.102, tz - 0.182, -0.220);
      sh.bezierCurveTo(tz - 0.075, -0.178, r0 - 0.03, -ped - 0.062, r0, -hy);
      tailScallop = 0.012;
    } else if (cf === 'round') {
      // Broad rounded grouper / mandarin / snakehead paddle fan
      sh.bezierCurveTo(r0 - 0.035, ped + 0.068, tz - 0.085, 0.118, tz - 0.155, 0.062);
      sh.bezierCurveTo(tz - 0.178, 0.026, tz - 0.178, -0.026, tz - 0.155, -0.062);
      sh.bezierCurveTo(tz - 0.085, -0.118, r0 - 0.035, -ped - 0.068, r0, -hy);
      tailScallop = 0.036;
    } else {
      // Broad slightly-emarginate trout / salmon / bass fan
      sh.bezierCurveTo(r0 - 0.035, ped + 0.056, tz - 0.095, 0.126, tz - 0.192, 0.138);
      sh.bezierCurveTo(tz - 0.168, 0.052, tz - 0.168, -0.052, tz - 0.192, -0.138);
      sh.bezierCurveTo(tz - 0.095, -0.126, r0 - 0.035, -ped - 0.056, r0, -hy);
      tailScallop = 0.028;
    }
    sh.quadraticCurveTo(r0 + 0.02, 0, r0, -hy);
    sh.root = [r0 + 0.03, 0];
    const tail = finMesh(sh, fm, { pleat: 1.18, scallop: tailScallop });
    tail.userData.rig = (x, y, z, o) => {
      o.id = 1;
      o.w = clamp((r0 + 0.01 - z) / 0.22, 0, 1.3);
      o.h = clamp(Math.abs(y) / Math.max(0.05, hy * 1.85), 0, 1.25);
    };
    group.add(tail);
  }
  // dorsal
  const d = L.dorsal;
  if (d === 'long') {
    const u0 = 0.3, u1 = 0.66;
    group.add(dorsalRig(finMesh(edgeShape([zAt(u1), topAt(u1) - 0.020], [[zAt(u1) - 0.015, topAt(u1) + 0.1], [zAt(0.55), topAt(0.55) + 0.06], [zAt(0.42), topAt(0.42) + 0.04], [zAt(u0) - 0.035, topAt(u0) + 0.025]], [zAt(u0) - 0.02, topAt(u0) - 0.020]), fm)));
  } else if (d === 'short') {
    const u0 = 0.44, u1 = 0.6;
    group.add(dorsalRig(finMesh(edgeShape([zAt(u1), topAt(u1) - 0.020], [[zAt(u1) - 0.02, topAt(u1) + 0.115], [zAt(0.5) - 0.03, topAt(0.5) + 0.05], [zAt(u0) - 0.02, topAt(u0) + 0.015]], [zAt(u0) - 0.005, topAt(u0) - 0.020]), fm)));
  } else if (d === 'spiny') {
    const a0 = 0.5, a1 = 0.72, b0 = 0.3, b1 = 0.5;
    // the membrane runs from spine tip to spine tip, notched between them, rooted in the back
    const spines = [[zAt(a1) + 0.004, topAt(a1) - 0.012]];
    for (let k = 0; k <= 8; k++) {
      const u = a1 - (a1 - a0) * (k / 8);
      const hk = 0.085 - Math.abs(k - 3) * 0.006;
      spines.push([zAt(u) - 0.006, topAt(u) + hk], [zAt(u) - 0.014, topAt(u) + hk * 0.62]);
    }
    spines.push([zAt(a0) - 0.004, topAt(a0) - 0.012]);
    group.add(dorsalRig(finMesh(spines, fs)));
    const spineMat = SLOT_MAT.spine;
    for (let k = 0; k <= 8; k++) {
      const u = a1 - (a1 - a0) * (k / 8);
      const hgt = 0.085 - Math.abs(k - 3) * 0.006 + 0.004;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.0018, hgt, 5), spineMat);
      sp.position.set(0, topAt(u) + hgt / 2 - 0.008, zAt(u) - 0.006);
      sp.rotation.x = -0.25;
      const bs = bake(sp);
      // the spines fold with the membrane: same rig, same height scale
      bs.userData.rig = (x, y, z, o) => { const by = topAt(clamp(uOfZ(z), 0, 1)) - 0.014; o.id = 2; o.w = 1; o.h = clamp((y - by) / 0.085, 0, 1.3); o.py = by; o.pz = z; };
      group.add(bs);
    }
    group.add(dorsalRig(finMesh([[zAt(b1), topAt(b1) - 0.020], [zAt(b1) - 0.02, topAt(b1) + 0.08], [zAt(b0), topAt(b0) + 0.05], [zAt(b0) - 0.02, topAt(b0) - 0.020]], fm)));
  } else if (d === 'ribbon') {
    const u0 = 0.08, u1 = 0.72;
    // a ribbon fin does not fold: it ripples
    group.add(dorsalRig(finMesh([[zAt(u1), topAt(u1) - 0.020], [zAt(u1) - 0.02, topAt(u1) + 0.03], [zAt(u0), topAt(u0) + 0.035], [zAt(u0) - 0.03, topAt(u0) - 0.020]], fm), 3));
  } else if (d === 'sail') {
    const u0 = 0.25, u1 = 0.8;
    group.add(dorsalRig(finMesh([[zAt(u1), topAt(u1) - 0.020], [zAt(u1) - 0.05, topAt(u1) + 0.2], [zAt(0.5), topAt(0.5) + 0.23], [zAt(u0), topAt(u0) + 0.05], [zAt(u0) - 0.02, topAt(u0) - 0.020]], fs)));
  } else if (d === 'rear') {
    // pike: dorsal set far back, over the anal fin
    group.add(dorsalRig(finMesh(edgeShape([zAt(0.3), topAt(0.3) - 0.020], [[zAt(0.28), topAt(0.28) + 0.07], [zAt(0.18), topAt(0.18) + 0.05], [zAt(0.12), topAt(0.12) + 0.02]], [zAt(0.11), topAt(0.11) - 0.020]), fm)));
  } else if (d === 'tuna') {
    const a0 = 0.62, a1 = 0.74;
    group.add(dorsalRig(finMesh([[zAt(a1), topAt(a1) - 0.020], [zAt(a1) - 0.02, topAt(a1) + 0.06], [zAt(a0), topAt(a0) + 0.01], [zAt(a0), topAt(a0) - 0.020]], fm)));
    group.add(dorsalRig(finMesh([[zAt(0.5), topAt(0.5) - 0.020], [zAt(0.47), topAt(0.47) + 0.1], [zAt(0.38), topAt(0.38) + 0.01], [zAt(0.38), topAt(0.38) - 0.020]], fm)));
  } else {
    group.add(dorsalRig(finMesh([[zAt(0.55), topAt(0.55) - 0.020], [zAt(0.52), topAt(0.52) + 0.04], [zAt(0.45), topAt(0.45) - 0.020]], fm)));
  }
  // adipose fin: the small fleshy fin of trout and salmon (it wobbles, it does not fold)
  if (L.adipose) {
    group.add(dorsalRig(finMesh(edgeShape([zAt(0.2), topAt(0.2) - 0.016], [[zAt(0.18), topAt(0.18) + 0.03], [zAt(0.15), topAt(0.15) + 0.025]], [zAt(0.14), topAt(0.14) - 0.016]),
      SLOT_MAT.adipose), 3));
  }
  if (L.longAnal) {
    group.add(analRig(finMesh(edgeShape([zAt(0.55), botAt(0.55) + 0.012], [[zAt(0.5), botAt(0.5) - 0.035], [zAt(0.25), botAt(0.25) - 0.035], [zAt(0.08), botAt(0.08) - 0.02]], [zAt(0.06), botAt(0.06) + 0.012]), fm)));
  }
  // anal fin
  if (!L.longAnal) group.add(analRig(finMesh(edgeShape([zAt(0.33), botAt(0.33) + 0.012], [[zAt(0.3), botAt(0.3) - 0.07], [zAt(0.22), botAt(0.22) - 0.045], [zAt(0.15), botAt(0.15) - 0.02]], [zAt(0.14), botAt(0.14) + 0.012]), fm)));
  if (L.finlets) {
    const yel = SLOT_MAT.finlet;
    for (let k = 0; k < 7; k++) {
      const u = 0.06 + k * 0.035;
      group.add(finMesh([[zAt(u), topAt(u) - 0.012], [zAt(u) - 0.012, topAt(u) + 0.02], [zAt(u) - 0.02, topAt(u) - 0.012]], yel));
      group.add(finMesh([[zAt(u), botAt(u) + 0.010], [zAt(u) - 0.012, botAt(u) - 0.02], [zAt(u) - 0.02, botAt(u) + 0.010]], yel));
    }
  }
  // paired fins: the pectoral sits on the flank just behind the gill, the pelvic under the
  // belly. Each root is an anchor sunk a hair inside the skin, so the fin always grows out of
  // the body, and each turns about that root, so it can scull, fold and flare without leaving it.
  // Rest yaw adapts to mid-body flare (w at u = 0.60 vs u = 0.755) so full sprint tuck hugs the
  // outer flank skin with positive clearance on both thin bream and thick bluefin/grouper.
  const wShoulder = profileAt(L, O, 0.755).wid, wMid = profileAt(L, O, 0.60).wid;
  const dxFlank = Math.max(0.016, (wMid - (wShoulder * 0.96 - 0.008)) + 0.011);
  const pecYaw = Math.max(0.62, Math.asin(clamp(dxFlank / 0.135, 0, 0.85)) + 0.31);
  for (const side of [-1, 1]) {
    const pec = finMesh([[0.020, 0.042], [-0.030, 0.052], [-0.088, 0.030], [-0.140, -0.014], [-0.090, -0.044], [0.020, -0.030]], fm);
    const F = surfaceFrame(L, O, 0.755, side > 0 ? 0.215 : 0.785);
    pec.position.copy(F.P).addScaledVector(F.n, -0.008);
    // yaw swings the trailing tip out from the flank (for +x, a negative yaw), roll droops it
    pec.rotation.set(0, -side * pecYaw, side * 0.30);
    const root = pec.position.clone();
    group.add(bake(pec));
    pec.userData.rig = (x, y, z, o) => {
      o.id = 4; o.side = side;
      o.w = clamp(Math.hypot(x - root.x, y - root.y, z - root.z) / 0.15, 0, 1.2);
      o.h = clamp(1 - (y - (root.y - 0.045)) / 0.095, 0, 1);
      o.px = root.x; o.py = root.y; o.pz = root.z;
    };
    const pel = finMesh([[0.014, 0.012], [-0.026, 0.006], [-0.076, -0.034], [-0.040, -0.044], [0.014, -0.016]], fm);
    const F2 = surfaceFrame(L, O, 0.50, side > 0 ? 0.072 : 0.928);
    pel.position.copy(F2.P).addScaledVector(F2.n, -0.006);
    pel.rotation.set(0, -side * 0.38, side * 0.48);
    const root2 = pel.position.clone();
    group.add(bake(pel));
    pel.userData.rig = (x, y, z, o) => {
      o.id = 5; o.side = side;
      o.w = clamp(Math.hypot(x - root2.x, y - root2.y, z - root2.z) / 0.08, 0, 1.2);
      o.h = clamp(1 - (y - (root2.y - 0.044)) / 0.060, 0, 1);
      o.px = root2.x; o.py = root2.y; o.pz = root2.z;
    };
  }

  /* ---- the gill cover: a plate of skin hinged at its front edge under the preopercle ridge.
     It uses the body's own material and texture coordinates, so closed it is the cheek; it swings
     out with each breath, showing the red gill filaments under its rolled margin. ---- */
  const PL = plateOf(L, O);
  const gillMat = SLOT_MAT.gill;
  const lamMat = SLOT_MAT.lam;
  {
    const NT = hi ? 18 : 9, NC = hi ? 9 : 5;
    for (const side of [-1, 1]) {
      const pos = [], uv2 = [], R = [], Pv = [], idx2 = [];
      const cols = NC + 3;                 // two rim columns + NC + 1 across the plate
      for (let it = 0; it <= NT; it++) {
        const t = it / NT, vr = lerp(PL.vLo, PL.vHi, t), v = side > 0 ? vr : 1 - vr;
        const { m, p } = PL.at(vr);
        const edgeT = 1 - smooth01(0, 0.16, t) * (1 - smooth01(0.84, 1, t));
        const front = sectionPoint(L, O, p + 0.004, v, true);
        const pv = [front.x, front.y, front.z];
        for (let ic = -2; ic <= NC; ic++) {
          const f = Math.max(0, ic) / NC;
          const uc = m + (p + 0.004 - m) * Math.pow(f, 1.35);
          const rw = sectionPoint(L, O, uc, v, true);
          const sk = sectionPoint(L, O, uc, v, false);
          const mid = profileAt(L, O, uc);
          let nx = rw.x, ny = rw.y - mid.centerY; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
          const gap = Math.max(0.0006, Math.hypot(rw.x - sk.x, rw.y - sk.y));
          // proud of the sunk skin over most of the plate, with radial opercular bone ribbing & subtle posterior spine
          const rib3D = 0.00034 * Math.sin(t * Math.PI * 9) * (1 - f) * (1 - edgeT);
          const opEar = (L.mouth === 'big' ? 0.00065 : 0.00030) * Math.exp(-Math.pow((t - 0.56) / 0.14, 2)) * (1 - smooth01(0.0, 0.35, f));
          let lift = 0.0005 + 0.00095 * Math.sin(Math.PI * Math.min(1, f * 1.2)) + rib3D + opEar - 0.0035 * smooth01(0.8, 1.0, f);
          lift = lerp(lift, -0.0025, edgeT);
          let x = rw.x + nx * lift, y = rw.y + ny * lift, z = rw.z;
          if (ic < 0) {
            // the rolled margin: turns in toward the sunk skin and a touch forward
            const k = ic === -1 ? 0.45 : 1.0;
            x -= nx * (gap + 0.0008) * k; y -= ny * (gap + 0.0008) * k; z += 0.0018 * k;
          }
          pos.push(x, y, z); uv2.push(uc, v);
          R.push(6, 0.35 + 0.65 * (1 - edgeT), side, 1 - t); Pv.push(...pv);
        }
      }
      for (let it = 0; it < NT; it++) for (let ic = 0; ic < cols - 1; ic++) {
        const a0 = it * cols + ic, a1 = a0 + cols;
        // column (ic) runs along u, row (it) along v: same orientation as the body on the right
        if (side > 0) idx2.push(a0, a1, a0 + 1, a0 + 1, a1, a1 + 1);
        else idx2.push(a0, a0 + 1, a1, a0 + 1, a1 + 1, a1);
      }
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      pg.setAttribute('uv', new THREE.Float32BufferAttribute(uv2, 2));
      pg.setAttribute('aRig', new THREE.Float32BufferAttribute(R, 4));
      pg.setAttribute('aPiv', new THREE.Float32BufferAttribute(Pv, 3));
      pg.setIndex(idx2); pg.computeVertexNormals();
      group.add(new THREE.Mesh(pg, body));
      // the gill chamber under the margin, and the filaments in it (properly UV-mapped to fish_operculum_gill_plate)
      const cp = [], cuv = [], ci = [], lp = [], luv = [];
      const NS = hi ? 22 : 10;
      for (let it = 0; it <= NS; it++) {
        const t = 0.1 + 0.8 * it / NS, vr = lerp(PL.vLo, PL.vHi, t), v = side > 0 ? vr : 1 - vr;
        const { m } = PL.at(vr);
        const pm = PL.at(vr).p;
        const duMax = Math.min(0.02, (pm - m) * 0.45);
        for (const [ui, du] of [[0, -0.002], [1, duMax]]) {
          const sk = sectionPoint(L, O, m + du, v, false), mid = profileAt(L, O, m + du);
          let nx = sk.x, ny = sk.y - mid.centerY; const nl = Math.hypot(nx, ny) || 1;
          cp.push(sk.x + nx / nl * 0.0004, sk.y + ny / nl * 0.0004, sk.z);
          cuv.push(ui, (it / NS));
        }
      }
      for (let it = 0; it < NS; it++) { const a0 = it * 2; ci.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3); }
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
      cg.setAttribute('uv', new THREE.Float32BufferAttribute(cuv, 2));
      cg.setIndex(ci); cg.computeVertexNormals();
      group.add(new THREE.Mesh(cg, gillMat));
      if (hi) {
        const NLm = 30;
        for (let row = 0; row < 3; row++) for (let il = 0; il < NLm; il++) {
          const t = 0.12 + 0.76 * (il + 0.5 * (row % 2)) / NLm, vr = lerp(PL.vLo, PL.vHi, t), v = side > 0 ? vr : 1 - vr;
          const dt = 0.76 / NLm * 0.55;
          const { m, p: pm } = PL.at(vr);
          const ub = m + (pm - m) * (0.32 + row * 0.08), ut = m + 0.0015 + row * 0.003;
          const P3 = (uu, vv, lf) => {
            const vvv = side > 0 ? vv : 1 - vv;
            const rw = sectionPoint(L, O, uu, vvv, true), sk = sectionPoint(L, O, uu, vvv, false), mid = profileAt(L, O, uu);
            let nx = sk.x, ny = sk.y - mid.centerY; const nl = Math.hypot(nx, ny) || 1;
            const gp = Math.hypot(rw.x - sk.x, rw.y - sk.y);
            return [sk.x + nx / nl * gp * lf, sk.y + ny / nl * gp * lf, sk.z];
          };
          const vA = lerp(PL.vLo, PL.vHi, t - dt), vB = lerp(PL.vLo, PL.vHi, t + dt);
          lp.push(...P3(ub, vA, 0.2 + row * 0.1), ...P3(ub, vB, 0.2 + row * 0.1), ...P3(ut, vr, 0.45 + row * 0.08));
          const vMid = il / NLm;
          luv.push(0.15, clamp(vMid - 0.02, 0, 1), 0.15, clamp(vMid + 0.02, 0, 1), 0.92, vMid);
        }
        const lg = new THREE.BufferGeometry();
        lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
        lg.setAttribute('uv', new THREE.Float32BufferAttribute(luv, 2));
        lg.computeVertexNormals();
        group.add(new THREE.Mesh(lg, lamMat));
      }
    }
  }

  /* The eye is a ball seated in a socket cut into the cheek, with a lid rim that follows the
     skin and a cornea cap. The iris is a spherical cap with radial UVs, so the pupil stays
     round from every angle; the iris and cornea turn about the ball's centre (eye movements),
     and the cornea only adds light, so its highlight stays with the light, not with the pupil. */
  const irisMat = SLOT_MAT.iris;
  const ballMat = SLOT_MAT.ball;
  const corneaMat = SLOT_MAT.cornea;
  const er = eyeR(L, O);
  const vOfY = (target) => {
    let best = 0.29, bd = 1e9;
    for (let k = 0; k <= 240; k++) {
      const v = 0.25 + 0.25 * (k / 240);
      const p = sectionPoint(L, O, EYE_U, v);
      const dd = Math.abs(p.y - target);
      if (dd < bd) { bd = dd; best = v; }
    }
    return best;
  };
  const eyeY = profileAt(L, O, EYE_U).top * EYE_H;
  const vEye = vOfY(eyeY);
  const YUP = new THREE.Vector3(0, 1, 0);
  const eyeCap = (r, theta) => {
    const gg = new THREE.SphereGeometry(r, hi ? 28 : 18, hi ? 12 : 8, 0, Math.PI * 2, 0, theta);
    const pp = gg.attributes.position, uv = gg.attributes.uv;
    for (let k = 0; k < pp.count; k++) {
      const x = pp.getX(k), y = pp.getY(k), z = pp.getZ(k);
      const th = Math.acos(Math.min(1, Math.max(-1, y / r)));
      const az = Math.atan2(z, x);
      uv.setXY(k, 0.5 + 0.5 * Math.cos(az) * (th / theta), 0.5 + 0.5 * Math.sin(az) * (th / theta));
    }
    uv.needsUpdate = true;
    return gg;
  };
  // Recessed iris disc seated inside the anterior chamber behind the wet cornea dome:
  // outer limbus meets scleral rim while inner stroma dishes gently inward around the crystalline lens!
  const eyeIrisDisc = (r, theta) => {
    const gg = new THREE.SphereGeometry(r, hi ? 28 : 18, hi ? 10 : 7, 0, Math.PI * 2, 0, theta);
    const pp = gg.attributes.position, uv = gg.attributes.uv;
    const yLimbus = r * Math.cos(theta);
    const yApex = r * 0.90;
    for (let k = 0; k < pp.count; k++) {
      const x = pp.getX(k), y = pp.getY(k), z = pp.getZ(k);
      const th = Math.acos(Math.min(1, Math.max(-1, y / r)));
      const uRad = clamp(th / theta, 0, 1);
      const az = Math.atan2(z, x);
      // Concave-recessed iris dish: outer rim at yLimbus, stroma collarette peaking slightly then dipping at pupil
      const dish = Math.pow(uRad, 1.35);
      const collarette = Math.exp(-Math.pow((uRad - 0.44) / 0.18, 2)) * r * 0.028;
      const ny = lerp(yApex, yLimbus, dish) + collarette;
      const rr = Math.sin(th) * r * 0.995;
      pp.setXYZ(k, Math.cos(az) * rr, ny, Math.sin(az) * rr);
      uv.setXY(k, 0.5 + 0.5 * Math.cos(az) * uRad, 0.5 + 0.5 * Math.sin(az) * uRad);
    }
    pp.needsUpdate = true;
    uv.needsUpdate = true;
    gg.computeVertexNormals();
    return gg;
  };
  let eyeCtrR = null;
  for (const side of [-1, 1]) {
    const vv = side > 0 ? vEye : 1 - vEye;
    const P = sectionPoint(L, O, EYE_U, vv);
    const base = new THREE.Vector3(P.x, P.y, P.z);
    // outward normal, taken from the same surface the body is built from
    const pa = sectionPoint(L, O, EYE_U + 0.005, vv);
    const pb = sectionPoint(L, O, EYE_U - 0.005, vv);
    const vv2 = side > 0 ? Math.min(0.999, vv + 0.005) : Math.max(0.001, vv - 0.005);
    const pc = sectionPoint(L, O, EYE_U, vv2);
    const T1 = new THREE.Vector3(pa.x - pb.x, pa.y - pb.y, pa.z - pb.z);
    const T2 = new THREE.Vector3(pc.x - P.x, pc.y - P.y, pc.z - P.z);
    const n = new THREE.Vector3().crossVectors(T1, T2).normalize();
    if (n.x * side < 0) n.negate();
    const ctr = base.clone().addScaledVector(n, -er * 0.40);
    if (side > 0) eyeCtrR = ctr.clone();
    const q = new THREE.Quaternion().setFromUnitVectors(YUP, n);
    const e1 = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const e2 = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const eyeRig = (x, y, z, o) => { o.id = 9; o.w = 1; o.side = side; o.px = ctr.x; o.py = ctr.y; o.pz = ctr.z; };
    const ball = new THREE.Mesh(new THREE.SphereGeometry(er * 0.94, hi ? 20 : 14, hi ? 14 : 10), ballMat);
    ball.position.copy(ctr); ball.userData.rig = eyeRig;
    group.add(ball);
    // Dark spherical teleost crystalline lens bead protruding gently through the center of the pupil
    const pupilBead = new THREE.Mesh(new THREE.SphereGeometry(er * 0.37, hi ? 16 : 10, hi ? 12 : 8), ballMat);
    pupilBead.position.copy(ctr).addScaledVector(n, er * 0.59);
    pupilBead.userData.rig = eyeRig;
    group.add(pupilBead);
    // Recessed golden crystalline iris disc (fish_eye_gold_iris_crystalline) behind the wet anterior chamber
    const iris = new THREE.Mesh(eyeIrisDisc(er * 1.002, Math.PI * 0.42), irisMat);
    iris.position.copy(ctr); iris.quaternion.copy(q); iris.userData.rig = eyeRig;
    group.add(iris);
    // the lid: the cheek's own skin, rolling over the edge of the socket and gripping the
    // ball. It uses the body material and the skin's own texture coordinates, so the cheek
    // runs into the eye without a seam, a halo or a colour step.
    const NS = 36, pos = [], uv2 = [], idx2 = [];
    const rings = [[0.93, 0.07, 'ball'], [1.02, 0.035, 'ball'], [1.16, 0.0006, 'skin'], [1.36, -0.0024, 'skin']];
    for (let k = 0; k <= NS; k++) {
      const a = (k / NS) * Math.PI * 2;
      const dir = new THREE.Vector3().addScaledVector(e1, Math.cos(a) * 1.12).addScaledVector(e2, Math.sin(a) * 0.97);
      const onSkin = projectToSkin(L, O, base.clone().addScaledVector(dir, 1.16 * er), 0);
      rings.forEach(([rr, off, kind]) => {
        let pnt;
        if (kind === 'ball') {
          const onB = base.clone().addScaledVector(dir, rr * er).addScaledVector(n, off * er);
          const sk = projectToSkin(L, O, onB, 0);
          pnt = onB.lerp(sk, 0.55);
        }
        else pnt = projectToSkin(L, O, base.clone().addScaledVector(dir, rr * er), off);
        pos.push(pnt.x, pnt.y, pnt.z);
        const t = kind === 'ball' ? onSkin.uv : pnt.uv;
        uv2.push(t[0], t[1]);
      });
    }
    const RN = rings.length;
    for (let k = 0; k < NS; k++) {
      for (let r = 0; r < RN - 1; r++) {
        const a0 = k * RN + r, b0 = a0 + RN;
        if (side > 0) idx2.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
        else idx2.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
      }
    }
    const lid = new THREE.BufferGeometry();
    lid.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    lid.setAttribute('uv', new THREE.Float32BufferAttribute(uv2, 2));
    lid.setIndex(idx2);
    lid.computeVertexNormals();
    group.add(new THREE.Mesh(lid, body));
    // Overarching glossy wet cornea dome (clearcoat: 1, roughness: 0.04) catching crisp glints from every angle
    const cor = new THREE.Mesh(eyeCap(er * 1.058, Math.PI * 0.385), corneaMat);
    cor.position.copy(ctr); cor.quaternion.copy(q); cor.userData.rig = eyeRig;
    group.add(cor);
  }

  /* ---- nostrils: on each side a front opening on a short tube and a rear one, with a flap
     between, set in a shallow groove on the snout ahead of the eye ---- */
  if (hi) {
    const pitMat = SLOT_MAT.pit;
    // halfway between the front of the eye and the lips, a little above the eye's centre
    const zN = lerp(O.z(EYE_U) + er * 1.45, O.z(LIP_U) - 0.004, 0.3);
    const un = uOfZ(zN), yn = eyeY + er * 0.35;
    for (const side of [-1, 1]) {
      let best = 0.3, bd = 1e9;
      for (let k = 0; k <= 120; k++) { const v = 0.25 + 0.25 * (k / 120); const pp = sectionPoint(L, O, un, v); if (Math.abs(pp.y - yn) < bd) { bd = Math.abs(pp.y - yn); best = v; } }
      const v = side > 0 ? best : 1 - best;
      for (const [du, r, tube] of [[0.55, er * 0.085, true], [-0.35, er * 0.11, false]]) {
        const F = surfaceFrame(L, O, un + du * er / (SNOUT - BODY_TAIL), v);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), F.n);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.38, 6, 14), body);
        const tuv = rim.geometry.attributes.uv;
        for (let k = 0; k < tuv.count; k++) tuv.setXY(k, un + du, v);
        rim.position.copy(F.P).addScaledVector(F.n, tube ? r * 0.25 : -r * 0.05);
        rim.quaternion.copy(q);
        rim.scale.set(tube ? 1 : 1.25, 1, tube ? 1.6 : 1);
        group.add(bake(rim));
        const pit = new THREE.Mesh(new THREE.CircleGeometry(r * 0.85, 12), pitMat);
        pit.position.copy(F.P).addScaledVector(F.n, tube ? r * 0.45 : -r * 0.15);
        pit.quaternion.copy(q); pit.scale.set(tube ? 1 : 1.25, 1, 1);
        group.add(bake(pit));
      }
    }
  }

  // sensory barbels: fleshy root bulb tapering smoothly to a fine sensory whip tip, species-accurate layout
  if (L.barbels) {
    const bm = SLOT_MAT.barbel;
    const k = L.barbelLen || 1;
    const addTaperedBarbel = (pts, rRoot, sideVal) => {
      const curve = new THREE.CatmullRomCurve3(pts);
      const len = Math.max(0.01, curve.getLength());
      const segB = hi ? 12 : 7, radB = hi ? 6 : 5;
      const tb = new THREE.TubeGeometry(curve, segB, 1, radB, false);
      const pp = tb.attributes.position;
      const pt = new THREE.Vector3();
      for (let i = 0; i <= segB; i++) {
        const u = i / segB;
        curve.getPointAt(u, pt);
        // Fleshy root bulb tapering smoothly to a delicate rounded sensory tip
        const taper = lerp(rRoot, rRoot * 0.13, Math.pow(u, 0.78)) * (i === segB ? 0.15 : 1);
        for (let j = 0; j <= radB; j++) {
          const vi = i * (radB + 1) + j;
          if (vi >= pp.count) continue;
          pp.setXYZ(
            vi,
            pt.x + (pp.getX(vi) - pt.x) * taper,
            pt.y + (pp.getY(vi) - pt.y) * taper,
            pt.z + (pp.getZ(vi) - pt.z) * taper
          );
        }
      }
      tb.computeVertexNormals();
      const r0 = pts[0];
      const bmh = new THREE.Mesh(tb, bm);
      bmh.userData.rig = (x, y, z, o) => {
        o.id = 10; o.side = sideVal;
        o.w = clamp(Math.hypot(x - r0.x, y - r0.y, z - r0.z) / len, 0, 1);
        o.px = r0.x; o.py = r0.y; o.pz = r0.z;
      };
      group.add(bmh);
    };
    if (lookId === 'burbot') {
      // Burbot signature: single median chin barbel + tiny anterior nasal barbels
      addTaperedBarbel([
        new THREE.Vector3(0, -0.021, 0.474),
        new THREE.Vector3(0, -0.042, 0.466),
        new THREE.Vector3(0, -0.062, 0.446)
      ], 0.0028, 1);
      if (hi) {
        for (const side of [-1, 1]) {
          addTaperedBarbel([
            new THREE.Vector3(side * 0.010, 0.007, 0.472),
            new THREE.Vector3(side * 0.014, 0.015, 0.476)
          ], 0.0013, side);
        }
      }
    } else if (lookId === 'loach') {
      // Pond loach: 3 pairs of delicate tapered rostral & maxillary sensory barbels seated on the upper lip
      for (const side of [-1, 1]) {
        addTaperedBarbel([
          new THREE.Vector3(side * 0.006, -0.005, 0.481),
          new THREE.Vector3(side * 0.016, -0.014, 0.486),
          new THREE.Vector3(side * 0.024, -0.025, 0.476)
        ], 0.0020, side);
        addTaperedBarbel([
          new THREE.Vector3(side * 0.011, -0.009, 0.473),
          new THREE.Vector3(side * 0.024, -0.022, 0.466),
          new THREE.Vector3(side * 0.032, -0.035, 0.452)
        ], 0.0022, side);
        if (hi) {
          addTaperedBarbel([
            new THREE.Vector3(side * 0.008, -0.013, 0.468),
            new THREE.Vector3(side * 0.015, -0.025, 0.458)
          ], 0.0016, side);
        }
      }
    } else {
      for (const side of [-1, 1]) {
        const rictusP = sectionPoint(L, O, LIP_U - 0.012, side > 0 ? 0.23 : 0.77);
        const r0 = new THREE.Vector3(rictusP.x * 0.94, rictusP.y - 0.004, rictusP.z + 0.004);
        addTaperedBarbel([
          r0,
          new THREE.Vector3(r0.x + side * 0.020 * k, r0.y - 0.018 * k, r0.z - 0.016 * k),
          new THREE.Vector3(r0.x + side * 0.032 * k, r0.y - 0.036 * k, r0.z - 0.052 * k)
        ], k > 1.5 ? 0.0042 : 0.0036, side);
        if (k > 1.5) {
          // Catfish outer & inner mandibular chin barbels
          addTaperedBarbel([
            new THREE.Vector3(side * 0.014, -0.028, 0.472),
            new THREE.Vector3(side * 0.022, -0.052, 0.452),
            new THREE.Vector3(side * 0.028, -0.072, 0.422)
          ], 0.0028, side);
          if (hi) {
            addTaperedBarbel([
              new THREE.Vector3(side * 0.006, -0.029, 0.476),
              new THREE.Vector3(side * 0.009, -0.048, 0.462),
              new THREE.Vector3(side * 0.011, -0.060, 0.444)
            ], 0.0022, side);
          }
        } else if (hi) {
          // Carp / Koi shorter anterior rostral barbel pair above the rictus pair
          const rostP = sectionPoint(L, O, LIP_U - 0.004, side > 0 ? 0.255 : 0.745);
          const rr0 = new THREE.Vector3(rostP.x * 0.92, rostP.y + 0.002, rostP.z + 0.005);
          addTaperedBarbel([
            rr0,
            new THREE.Vector3(rr0.x + side * 0.010, rr0.y - 0.008, rr0.z - 0.006),
            new THREE.Vector3(rr0.x + side * 0.015, rr0.y - 0.017, rr0.z - 0.018)
          ], 0.0022, side);
        }
      }
    }
  }
  if (L.bill) {
    const { dorsal, ventral, mandible } = billfishRostrumGeos(L, O, J);
    group.add(new THREE.Mesh(dorsal, SLOT_MAT.bill));
    group.add(new THREE.Mesh(ventral, SLOT_MAT.teeth));
    group.add(new THREE.Mesh(mandible, SLOT_MAT.teeth));
  }

  /* ---- the mouth: a cavity behind the lips (palate above, floor and tongue below), teeth on the
     jaw margins where the species has them, gill rakers at the back of the throat. The floor,
     the tongue and the lower teeth carry the lower jaw's rig, so they drop with it. ---- */
  {
    const { q1, q3, segs, cy } = BG;
    const r7 = BG.ring7.pts;
    const pro = PROTRUDE[lookId] || 0;
    const wz = J.wz, wzLower = J.wzLower, wp = (z) => (pro ? smooth01(J.zLip - 0.035, J.zLip + 0.01, z) : 0);
    const rigFor = (x, y, z, lower, v = 0.5) => {
      const w = (lower ? wzLower(z, y) : wz(z)) * cornerTaper(v);
      return lower ? [7, w, x >= 0 ? 1 : -1, wp(z), 0, J.yH, J.zH] : (w > 0 || (pro && z > J.zLip - 0.04)) ? [8, w, 0, wp(z), 0, J.yH, J.zH] : [0, 0, 0, 0, 0, 0, 0];
    };
    const z7 = r7[q1][2];
    const dmax = clamp(z7 - J.zH + 0.028, 0.07, 0.13);
    const DK = [0, 0.08, 0.22, 0.42, 0.68, 1.0];
    const FW = [1, 0.70, 0.78, 0.60, 0.42, 0.16], FH = [1, 0.42, 0.58, 0.72, 0.50, 0.14];
    const eyeZ = O.z(EYE_U);
    const cols = [];
    for (let j = 0; j <= segs; j++) {
      if (j === q1) { cols.push([j, true], [j, false]); }
      else if (j === q3) { cols.push([j, false], [j, true]); }
      else cols.push([j, j < q1 || j > q3]);
    }
    const cpos = [], cuv = [], cR = [], cP = [], cidx = [];
    const ringPts = [];
    DK.forEach((dk, k) => {
      const pts = [];
      cols.forEach(([j, lower]) => {
        let x, y, z;
        if (k === 0) { [x, y, z] = r7[j]; }
        else {
          z = r7[j][2] - dk * dmax;
          const uk = clamp(uOfZ(z), 0.5, LIP_U);
          const sk = sectionPoint(L, O, uk, j / segs);
          const cyk = sectionPoint(L, O, uk, 0.25).y;
          x = sk.x * FW[k]; y = cyk + (sk.y - cyk) * FH[k];
          if (j === q1 || j === q3) { x = sk.x * 0.96; y = sk.y; }
          else if (Math.abs(j - q1) === 1 || Math.abs(j - q3) === 1) { x = sk.x * lerp(FW[k], 0.96, 0.6); }
          if (Math.abs(z - eyeZ) < er * 1.8 && y > cyk) y = Math.min(y, Math.max(cyk + 0.0015, eyeY - er * 1.3));
          y = lower ? Math.min(y, cyk - 0.0006) : Math.max(y, cyk + 0.0006);
          const hw = Math.max(1e-4, Math.abs(sk.x) * FW[k]);
          const mid = 1 - Math.min(1, Math.abs(x) / hw);
          if (!lower) y += dk * mid * mid * (profileAt(L, O, uk).top * 0.10);
          else y -= (1 - dk) * mid * 0.0012;
          const sideN = Math.abs(x) / hw;
          if (dk > 0.38 && sideN > 0.28 && sideN < 0.92 && j !== q1 && j !== q3) {
            const slot = Math.sin(((sideN - 0.28) / 0.64) * Math.PI);
            x *= 1 - 0.10 * slot * dk;
          }
        }
        pts.push([x, y, z]);
        cpos.push(x, y, z); cuv.push(dk, (j / segs) * 2.0);
        const rr = rigFor(x, y, z, lower, j / segs);
        cR.push(rr[0], rr[1], rr[2], rr[3]); cP.push(rr[4], rr[5], rr[6]);
      });
      ringPts.push(pts);
    });
    const NCc = cols.length;
    for (let k = 0; k < DK.length - 1; k++) for (let c = 0; c < NCc - 1; c++) {
      const a0 = k * NCc + c, b0 = a0 + NCc;
      cidx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
    }
    // close the throat
    const last = ringPts[ringPts.length - 1];
    let ccx = 0, ccy = 0, ccz = 0; last.forEach((p3) => { ccx += p3[0]; ccy += p3[1]; ccz += p3[2]; });
    const capI = cpos.length / 3;
    cpos.push(0, ccy / last.length, ccz / last.length - 0.004); cuv.push(1, 1.0); cR.push(0, 0, 0, 0); cP.push(0, 0, 0);
    for (let c = 0; c < NCc - 1; c++) cidx.push((DK.length - 1) * NCc + c, capI, (DK.length - 1) * NCc + c + 1);
    const cgm = new THREE.BufferGeometry();
    cgm.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3));
    cgm.setAttribute('uv', new THREE.Float32BufferAttribute(cuv, 2));
    cgm.setAttribute('aRig', new THREE.Float32BufferAttribute(cR, 4));
    cgm.setAttribute('aPiv', new THREE.Float32BufferAttribute(cP, 3));
    cgm.setIndex(cidx); cgm.computeVertexNormals();
    const cavMat = SLOT_MAT.cavity;
    group.add(new THREE.Mesh(cgm, cavMat));

    // the basihyal floor ridge (tongue): flat, narrow, recessed low on the floor of the mandible
    {
      const fl = ringPts[3][0], c2 = ringPts[3];
      const cyk = sectionPoint(L, O, clamp(uOfZ(fl[2]), 0.5, LIP_U), 0.25).y;
      let hw = 0; c2.forEach((p3) => { hw = Math.max(hw, Math.abs(p3[0])); });
      const tg = new THREE.SphereGeometry(1, 12, 6);
      const sxT = Math.max(1e-4, hw * 0.20), szT = Math.max(1e-4, dmax * 0.38), zCtrT = z7 - dmax * 0.42;
      const syT = Math.max(0.00045, (cyk - fl[1]) * 0.075);
      tg.scale(sxT, syT, szT);
      tg.translate(0, lerp(fl[1], cyk, 0.07), zCtrT);
      // flatten its underside cleanly onto the mandibular floor
      const tp = tg.attributes.position, tuv = tg.attributes.uv;
      for (let i = 0; i < tp.count; i++) {
        tp.setY(i, Math.max(tp.getY(i), fl[1] + (cyk - fl[1]) * 0.02));
        tuv.setXY(i, clamp(0.5 - (tp.getZ(i) - zCtrT) / (2 * szT), 0, 1), clamp(0.5 + tp.getX(i) / (2 * sxT), 0, 1));
      }
      tuv.needsUpdate = true;
      tg.computeVertexNormals();
      const tm = new THREE.Mesh(tg, SLOT_MAT.tongue);
      tm.userData.rig = (x, y, z, o) => { o.id = 7; o.w = wz(z) * 0.80; o.side = 1; o.px = 0; o.py = J.yH; o.pz = J.zH; };
      group.add(tm);
    }

    // teeth: fine, slender, recurved translucent ivory odontodes on genuinely toothy hunters only
    const TT = TEETH[lookId];
    if (TT && hi) {
      const teeth = [];
      const r6 = BG.ring6.pts;
      const axisC = (p3) => new THREE.Vector3(0, cy, p3[2]);
      const arc = (js, N) => {
        const pts = js.map((j) => new THREE.Vector3(...r6[j]));
        const lens = [0]; for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + pts[i].distanceTo(pts[i - 1]));
        const tot = lens[lens.length - 1], out = [];
        for (let k = 0; k < N; k++) {
          const sTarget = tot * (0.12 + 0.76 * (k + 0.5) / N);
          let i = 1; while (i < lens.length - 1 && lens[i] < sTarget) i++;
          const f = (sTarget - lens[i - 1]) / Math.max(1e-6, lens[i] - lens[i - 1]);
          out.push({ p: pts[i - 1].clone().lerp(pts[i], f), mid: Math.abs(k + 0.5 - N / 2) / (N / 2), v: lerp(js[i - 1], js[i], f) / segs });
        }
        return out;
      };
      const upJ = []; for (let j = q1 + 1; j < q3; j++) upJ.push(j);
      const loJ = []; for (let j = q3 + 1; j < segs; j++) loJ.push(j); for (let j = 0; j < q1; j++) loJ.push(j);
      const rnd = seeded(hashStr(lookId) + 3);
      const addRow = (list, upper, len, inset, canine) => {
        list.forEach(({ p, mid, v }) => {
          // Northern pike lacks tall front symphyseal teeth; its big fangs sit along the lateral mandible
          if (lookId === 'pike' && mid < 0.28) return;
          const c = axisC([p.x, p.y, p.z]);
          const base = p.clone().lerp(c, 0.34 + inset); base.z -= 0.0044 + inset * 0.014 + (lookId === 'hairtail' ? 0.0024 : 0);
          const dir = new THREE.Vector3(-base.x * 0.85, upper ? -0.32 : 0.32, -1.35).normalize();
          let l = len * (0.55 + rnd() * 0.70);
          if (canine && (lookId === 'pike' ? (mid > 0.35 && mid < 0.72) : mid < 0.26)) l = canine * (0.88 + rnd() * 0.28);
          const wt = wz(base.z) * cornerTaper(v);
          const rg = upper ? { r: [8, wt, 0, wp(base.z)], p: [0, J.yH, J.zH] } : { r: [7, wt, 1, 0], p: [0, J.yH, J.zH] };
          teeth.push(coneAt(base, dir, l, l * 0.09, rg, 0.95 + (canine ? 0.45 : 0)));
        });
      };
      for (let row = 0; row < TT.rows; row++) {
        const k = row === 0 ? 1 : 0.55, ins = row * 0.09;
        if (lookId !== 'pike') addRow(arc(upJ, TT.up[0] * 2), true, TT.up[1] * k, ins, row === 0 ? TT.canine : 0);
        addRow(arc(loJ, TT.lo[0] * 2), false, TT.lo[1] * k, ins, row === 0 ? TT.canine : 0);
      }
      // along the lateral jaw margins back toward the hinge on long-jawed toothy hunters
      if (M.end < 0.9) {
        BG.grid.forEach((r, ri) => {
          const row = BG.rings[ri];
          if (!r.jaw || row.lip !== undefined || ri % 4) return;
          for (const jc of [q1, q3]) {
            const p3 = row.pts[jc];
            if (p3[2] < J.zH + 0.018) continue;
            const c = new THREE.Vector3(0, p3[1], p3[2]);
            for (const upper of [true, false]) {
              if (lookId === 'pike' && upper) continue;
              const base = new THREE.Vector3(...p3).lerp(c, 0.40); base.y += upper ? 0.0004 : -0.0004;
              const dir = new THREE.Vector3(-Math.sign(p3[0]) * 0.16, upper ? -0.28 : 0.28, -1.22).normalize();
              const l = (upper ? TT.up[1] : TT.lo[1]) * (0.50 + rnd() * 0.55);
              const wt = wz(base.z) * 0.25;
              const rg = upper ? { r: [8, wt, 0, 0], p: [0, J.yH, J.zH] } : { r: [7, wt, 1, 0], p: [0, J.yH, J.zH] };
              teeth.push(coneAt(base, dir, l, l * 0.09, rg, 1.05));
            }
          }
        });
      }
      if (teeth.length) {
        const tm = new THREE.Mesh(mergeGeometries(teeth, false), SLOT_MAT.teeth);
        tm.geometry.computeVertexNormals();
        group.add(tm);
      }
    }
    // gill rakers: recessed deep in the shadowed pharyngeal arches so they never poke forward as white spikes
    if (hi) {
      const rk = [];
      const rkMat = SLOT_MAT.raker;
      for (const kk of [4, 5]) {
        const pts = ringPts[kk];
        for (const side of [1, -1]) {
          const span = [];
          const cIdx = cols.findIndex(([j, lw]) => j === (side > 0 ? q1 : q3) && lw);
          for (let o = -4; o <= 4; o++) {
            const ci = clamp(cIdx + (side > 0 ? o : -o), 0, cols.length - 1);
            span.push([ci, pts[ci]]);
          }
          span.forEach(([ci, p3]) => {
            const lower = cols[ci][1];
            const cyk = sectionPoint(L, O, clamp(uOfZ(p3[2]), 0.5, LIP_U), 0.25).y;
            const base = new THREE.Vector3(p3[0] * 0.90, lerp(p3[1], cyk, 0.08), p3[2] - 0.004);
            const dir = new THREE.Vector3(-Math.sign(p3[0]), (cyk - p3[1]) * 5, 0.28).normalize();
            const l = er * 0.095;
            const rg = lower ? { r: [7, wz(base.z) * 0.22, 1, 0], p: [0, J.yH, J.zH] } : { r: [8, wz(base.z) * 0.22, 0, 0], p: [0, J.yH, J.zH] };
            rk.push(coneAt(base, dir, l, l * 0.18, rg));
          });
        }
      }
      if (rk.length) group.add(new THREE.Mesh(mergeGeometries(rk, false), rkMat));
    }
    
  }

  mergeByMaterial(group);
  const parts = [];
  for (const m of group.children) {
    if (!m.isMesh) continue;
    m.geometry.userData.shared = true;
    parts.push({ geometry: m.geometry, slot: m.material.userData.slot, receiveShadow: !!m.receiveShadow });
  }
  const mouthY = sectionPoint(L, O, uOfZ(0.47), 0.25).y;
  const tpl = {
    parts,
    mouthLocal: new THREE.Vector3(0.012, mouthY - 0.003, 0.47),
    headZ: O.z(EYE_U) - 0.02,
    jAng: J.ang
  };
  geoCache.set(key, tpl);
  return tpl;
}

/* Pre-build a look's cached geometry and skin/fin/eye/mouth textures (without allocating a live
   scene instance), returning the shared textures so the caller can pre-upload them to the GPU. */
export function warmFishLook(lookId, detail = 1) {
  const k = LOOKS[lookId] ? lookId : 'crucian';
  const L = LOOKS[k];
  const textures = [];
  const pushTex = (t) => { if (t && t.isTexture && !textures.includes(t)) textures.push(t); };
  if (L.kind) {
    const sf = buildSeafood(k, L, { detail });
    if (sf) {
      sf.group.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          for (const prop of ['map', 'roughnessMap', 'normalMap', 'bumpMap', 'alphaMap']) pushTex(m[prop]);
          m.dispose();
        }
        if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
      });
    }
    return { lookId: k, seafood: true, textures };
  }
  const hi = detail > 0.5;
  const tpl = getFishTemplate(k, L, hi);
  const skin = paintSkin(k, L, 0);
  pushTex(skin.map); pushTex(skin.bump); pushTex(skin.normal);
  for (const p of tpl.parts) {
    if (p.slot === 'finSoft') { const ft = finTextureFor(L, false, k); pushTex(ft); pushTex(ft.userData && ft.userData.finBump); }
    else if (p.slot === 'finSpiny') { const ft = finTextureFor(L, true, k); pushTex(ft); pushTex(ft.userData && ft.userData.finBump); }
    else if (p.slot === 'iris') pushTex(eyeTexture(L.gold ? '#e0b040' : L.glassEye ? '#c8d8c0' : '#c9a040', irisStemFor(k), k));
    else if (p.slot === 'cavity') pushTex(cavityTexture(L, k));
  }
  return { lookId: k, seafood: false, textures };
}

const NO_SHADOW_FISH_SLOTS = new Set([
  'finSoft', 'finSpiny', 'gill', 'lam', 'iris', 'ball', 'cornea', 'pit', 'cavity', 'tongue', 'teeth', 'raker'
]);

export function buildFish(lookId, { variant = 0, detail = 1, cloneGeo = false } = {}) {
  const k = LOOKS[lookId] ? lookId : 'crucian';
  const L = LOOKS[k];
  if (L.kind) {
    const sf = buildSeafood(k, L, { variant, detail });
    if (sf) {
      sf.group.frustumCulled = false;
      sf.group.traverse((o) => {
        o.frustumCulled = false;
        if (!o.isMesh) return;
        o.userData.noAO = true;
        if (!o.material || o.material.clearcoat === undefined) return;
        o.material.clearcoat = Math.max(o.material.clearcoat || 0, 0.90);
        o.material.clearcoatRoughness = Math.min(o.material.clearcoatRoughness ?? 0.16, 0.095);
        if (k === 'squid' || k === 'shrimp') {
          o.material.iridescence = Math.max(o.material.iridescence || 0, k === 'squid' ? 0.36 : 0.24);
          o.material.iridescenceIOR = 1.35;
        }
      });
      return sf;
    }
  }
  const hi = detail > 0.5;
  const tpl = getFishTemplate(k, L, hi);
  const U = makeSwimUniforms();
  const style = styleOf(L, k);
  U.uEnv.value.set(style.c[0], style.c[1], style.c[2], style.c[3]);
  U.uWave.value.x = (Math.PI * 2) / style.lam;
  const iriSpecies = clamp(0.26 + L.silver * 0.52 + (L.gold ? 0.24 : 0) + (L.pattern && L.pattern.glow ? 0.16 : 0), 0.24, 0.92);
  U.uWet.value.set(1.0, iriSpecies, 0.95, L.scale > 0 ? 1.0 : 0.42);
  const group = new THREE.Group();
  group.frustumCulled = false;
  const matBySlot = {};
  for (const p of tpl.parts) {
    const mat = matBySlot[p.slot] || (matBySlot[p.slot] = makeFishMaterial(p.slot, k, L, variant, U));
    let geo = p.geometry;
    if (cloneGeo) { geo = geo.clone(); geo.userData = { ...geo.userData, shared: false }; }
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    if (p.slot === 'finSoft' || p.slot === 'finSpiny') m.renderOrder = 2;
    else if (p.slot === 'cornea') m.renderOrder = 3;
    const silCaster = !NO_SHADOW_FISH_SLOTS.has(p.slot);
    m.castShadow = silCaster;
    m.receiveShadow = p.receiveShadow;
    m.userData.noAO = true;
    m.userData.silhouetteCaster = silCaster;
    group.add(m);
  }
  group.userData.swim = U;
  group.userData.look = k;

  /* ---------- the swim: a small state machine driven by speed / struggle / bend ---------- */
  const seed = (hashStr(k) % 997) * 0.013 + (BUILD_N++) * 1.731;
  const ST = {
    t: null, ph: seed * 3, pec: seed * 5, resp: seed * 7,
    f: 1, amp: 0, pfold: 0.2, flap: 0.1, dfold: 0.3, alarm: 0, gape: 0, gill: 0,
    kapPrev: null, turnPrev: null, tailLag: 0, tailVel: 0
  };
  const dType = DORSAL_FOLD[L.dorsal] ?? 0.7;
  const stiff = style === STYLES.thunniform;
  // species-adaptive C2 soft-knee curvature ceiling: high-backed deep/thick species (bream, tilapia,
  // grouper, bluefin) saturate earlier so struggle = 1.5 + bend never folds the tail into the flank,
  // while slender anguilliform species (hairtail, loach) bend into a graceful S/C-curve without looping
  const hEff = 0.5 * (L.h + (L.belly ?? L.h));
  const kapBase = 2.65 / (1 + 2.45 * hEff + 1.85 * L.w);
  const kapMax = clamp(kapBase * (stiff ? 0.85 : EEL.includes(k) ? 1.12 : 1), 1.42, 2.58);
  const kapKnee = kapMax * 0.68;
  const softKap = (x) => {
    const ax = Math.abs(x);
    if (ax <= kapKnee) return x;
    const span = kapMax - kapKnee;
    return Math.sign(x) * (kapKnee + span * Math.tanh((ax - kapKnee) / span));
  };
  const dartAt = (t, p) => {
    if (p <= 0) return null;
    const Tw = 3.4, tt = t + seed * 2.3;
    const n = Math.floor(tt / Tw);
    for (const m of [n, n - 1]) {
      if (hash1(m * 1.37 + seed) >= p) continue;
      const t0 = m * Tw + 0.2 + hash1(m * 3.1 + seed) * (Tw - 1.7);
      const tau = tt - t0;
      if (tau >= 0 && tau < 1.45) return { tau, side: hash1(m * 7.7 + seed) < 0.5 ? -1 : 1 };
    }
    return null;
  };
  const saccade = (t, k2) => {
    const Te = 1.1 + hash1(k2 * 9.1 + seed) * 1.1, tt = t + seed * (3 + k2);
    const n = Math.floor(tt / Te), f = tt / Te - n;
    const tg = (m) => [(hash1(m * 1.9 + k2 * 31 + seed) - 0.5) * 0.36, (hash1(m * 2.7 + k2 * 17 + seed) - 0.5) * 0.18];
    const a = tg(n - 1), b = tg(n), w = smooth01(0, 0.07 / Te, f);
    return [lerp(a[0], b[0], w), lerp(a[1], b[1], w)];
  };
  return {
    group, U, look: L,
    // where a hook sits: in the corner of the jaw, just behind the lips (local, unit length)
    mouthLocal: tpl.mouthLocal.clone(),
    headZ: tpl.headZ,
    /* speed 0..3 (body lengths a second), bend -1..1, struggle 0..1; optional: alarm 0..1 (raises
       the dorsal, wide-eyed), gulp 0..1 (gasping at the surface or in the air), gape 0..1 (an open
       mouth, e.g. striking), darts (false: never dart), dart (time a dart starts), dartSide (±1) */
    animate(t, o = {}) {
      const speed = o.speed ?? 0.6, bend = o.bend ?? 0, struggle = clamp(o.struggle ?? 0, 0, 1.5), lift = o.lift ?? 0;
      const len = Math.max(0.03, Math.abs(group.scale.x) || 1);
      let dt = ST.t === null ? -1 : t - ST.t;
      const fresh = !(dt >= 0 && dt < 0.35);
      if (fresh) dt = 0;
      ST.t = t;
      const sz = clamp(Math.pow(0.4 / len, 0.3), 0.72, 1.6);
      const hover = 1 - smooth01(0.05, 0.45, speed);
      const run = smooth01(1.2, 2.4, speed);
      const cruise = smooth01(0, 0.9, speed);
      const burst = Math.max(run, smooth01(0.58, 1.08, struggle));
      const labriform = hover * (1 - burst);
      const pD = o.darts === false || struggle > 0.4 ? 0 : 0.12 + 0.25 * hover + 0.18 * (1 - run) * (1 - hover);
      // o.dart: the time a dart starts (a strike or a spook, triggered by the caller); o.dartSide ±1
      let D = o.dart != null && t >= o.dart && t - o.dart < 1.45 ? { tau: t - o.dart, side: o.dartSide || 1 } : dartAt(t, pD);
      let fMul = 1, aMul = 1, kD = 0, turnD = 0, pf = null, df = null, alarmT = o.alarm || 0, lagX = 0;
      if (D) {
        const tau = D.tau;
        if (tau < 0.09) { const c = smooth01(0, 0.09, tau); kD = D.side * 1.9 * c; turnD = D.side * 0.5 * c; pf = 0.6; alarmT = 1; aMul = 0.4; }
        else if (tau < 0.42) {
          const u = (tau - 0.09) / 0.33;
          kD = D.side * 1.9 * (1 - smooth01(0, 0.45, u)); turnD = D.side * 0.5 * (1 - smooth01(0, 0.6, u));
          fMul = 2.6; aMul = 1.9 * (1 - 0.4 * smooth01(0.6, 1, u)); pf = 0.9; alarmT = 1; lagX = 0.3;
        } else if (tau < 1.15) { aMul = 0.08; fMul = 0.7; pf = 1.0; df = 0.55; }
        else { const u = smooth01(1.15, 1.45, tau); aMul = lerp(0.08, 1, u); }
      }
      // targets
      const fT = swimFreq(speed) * sz * fMul + struggle * 4.5;
      const aT = (style.amp * (lerp(0.09, 1, cruise) + 0.12 * run) * (1 - 0.42 * labriform)) * aMul + struggle * 0.045;
      const k1 = (tc) => (fresh ? 1 : 1 - Math.exp(-dt / tc));
      const fast = D ? 0.03 : 0.22;
      ST.f += (fT - ST.f) * k1(fast);
      ST.amp += (aT - ST.amp) * k1(D ? 0.04 : 0.2);
      ST.alarm += (Math.max(alarmT, struggle > 0.5 ? struggle : 0) - ST.alarm) * k1(alarmT > ST.alarm ? 0.06 : 1.2);
      if (fresh) ST.ph = Math.PI * 2 * ST.f * t + seed * 3; else ST.ph += Math.PI * 2 * ST.f * dt;
      // breathing: two-phase buccal-opercular pump — mouth gape peaks first, opercula flare ~105° later
      const isDead = !!o.dead;
      const gulp = isDead ? 0 : clamp(o.gulp || 0, 0, 1.2);
      const airGulp = gulp > 0.3 ? smooth01(0.3, 1.05, gulp) : 0;
      const ramBlend = (!isDead && gulp < 0.12 && RAM_VENT_LOOKS.has(k)) ? smooth01(1.3, 2.05, speed) : 0;
      const stress = isDead ? 0 : clamp(Math.max(struggle * 1.1, ST.alarm * 0.8, run * 0.45 * (1 - ramBlend), gulp), 0, 1);
      const respF = isDead ? 0 : (0.86 + 1.48 * stress - 0.28 * airGulp) * clamp(Math.pow(0.4 / len, 0.2), 0.75, 1.35);
      if (fresh) ST.resp = Math.PI * 2 * respF * t + seed * 7; else ST.resp += Math.PI * 2 * respF * dt;
      const r = ST.resp;
      const GILL_LAG = 1.832595714835712;
      const deepBreath = 1 + 0.18 * Math.pow(Math.max(0, Math.sin(r * 0.25 + seed)), 3) + 0.22 * airGulp;
      const mouthWave = Math.pow(Math.max(0, Math.sin(r)), 1.32);
      let gape = isDead ? 0.08 : (0.035 + (0.10 + 0.20 * stress + 0.16 * airGulp) * deepBreath * mouthWave);
      if (gulp > 0) {
        const gulpSoft = clamp(gulp, 0, 1);
        const gulpWave = Math.pow(Math.max(0, Math.sin(r * (0.92 - 0.12 * airGulp) + 0.22)), 1.28);
        gape = Math.max(gape, gulpSoft * (0.22 + 0.46 * gulpSoft + 0.28 * airGulp) * gulpWave);
      }
      if (o.gape != null) gape = Math.max(gape, o.gape * 0.88);
      gape = clamp(gape, 0, 1);
      const gillArg = r - GILL_LAG;
      const gillWave = Math.pow(Math.max(0, Math.sin(gillArg) + 0.10 * Math.max(0, Math.sin(gillArg))), 1.10);
      let gill = isDead
        ? 0.035
        : Math.max(0, 0.028 + (0.090 + 0.15 * stress + 0.10 * gulp + 0.22 * airGulp) * deepBreath * gillWave);
      if (airGulp > 0) {
        const airWave = Math.pow(Math.max(0, Math.sin((r * (0.92 - 0.12 * airGulp) + 0.22) - GILL_LAG)), 1.08);
        gill = Math.max(gill, (0.16 + 0.30 * airGulp) * airWave);
      }
      if (ramBlend > 0) {
        gape = lerp(gape, 0.145 + 0.04 * cruise, ramBlend);
        gill = lerp(gill, 0.052 + 0.018 * cruise, ramBlend);
      }
      gape = clamp(gape, 0, 1);
      gill = Math.max(0, gill);
      // fins: labriform pectoral scull at hover, sleek flank-tuck on burst / hard struggle
      let pfT = isDead ? 0.36 : clamp(
        0.06 + 0.22 * cruise + 0.70 * burst - 0.40 * labriform - gulp * 0.10,
        -0.22, 0.88
      );
      if (pf !== null) pfT = Math.min(0.92, pf);
      ST.pfold += (pfT - ST.pfold) * k1(D ? 0.05 : 0.28);
      const flapT = isDead ? 0 : (
        D && D.tau > 0.42 && D.tau < 1.15
          ? 0.03
          : (0.56 * labriform + 0.12 * (1 - hover) * (1 - burst) + 0.03 + gulp * 0.10) * (1 - 0.92 * burst)
            + struggle * 0.05 * (1 - burst)
      );
      ST.flap += (flapT - ST.flap) * k1(0.18);
      const fp = isDead ? 0 : (1.22 + 1.18 * labriform + gulp * 0.55 + struggle * 2.1 * (1 - 0.65 * burst)) * Math.sqrt(sz);
      if (fresh) ST.pec = Math.PI * 2 * fp * t + seed * 5; else ST.pec += Math.PI * 2 * fp * dt;
      let dfT = isDead ? 0.55 : clamp(0.3 + 0.6 * run - 0.22 * hover - 1.0 * ST.alarm - gulp * 0.25, 0, 1);
      if (df !== null) dfT = df;
      ST.dfold += (dfT - ST.dfold) * k1(0.15);
      // whole-body motions: adaptive tanh soft saturation prevents high-bodied fish from tail-looping into their flank
      const curl = struggle * (1.2 * Math.sin(Math.PI * 2 * 1.4 * t + seed) + 0.38 * Math.sin(Math.PI * 2 * 3.1 * t + 2 * seed));
      const micro = isDead ? 0 : hover * (0.12 * Math.sin(0.53 * t + seed) + 0.06 * Math.sin(1.37 * t + 2 * seed));
      const kap = softKap(1.8 * bend + curl + kD + micro);
      const turn = turnD + struggle * 0.18 * Math.sin(Math.PI * 2 * 2.2 * t + seed) + (isDead ? 0 : hover * 0.02 * Math.sin(0.41 * t + 3 * seed));
      const pitch = isDead ? 0 : hover * (0.022 * Math.sin(0.61 * t + seed) + 0.008 * Math.sin(1.9 * t + 4 * seed)) + struggle * 0.055 * Math.sin(Math.PI * 2 * 1.7 * t);
      const rollA = isDead ? 0 : 0.012 * hover + 0.04 * (1 - hover) * (1 - 0.4 * run) + 0.18 * struggle;
      const roll = isDead ? 0 : rollA * Math.sin(ST.ph + 1.1) + hover * 0.01 * Math.sin(0.7 * t + seed);
      // caudal tip inertial follow-through (underdamped spring driven by body bend/turn/external showcase sway)
      if (fresh || ST.kapPrev === null) {
        ST.kapPrev = kap; ST.turnPrev = turn; ST.tailLag = 0; ST.tailVel = 0;
      } else if (dt > 1e-5) {
        const dtSafe = Math.min(dt, 0.05);
        const dKap = (kap - ST.kapPrev) / Math.max(dt, 0.008);
        const dTurn = (turn - ST.turnPrev) / Math.max(dt, 0.008);
        const swayImp = clamp(o.sway || 0, -2.5, 2.5);
        const targetLag = clamp(-dKap * 0.014 - dTurn * 0.020 + swayImp * 0.032, -0.075, 0.075);
        ST.tailVel += ((targetLag - ST.tailLag) * 88 - ST.tailVel * 11.5) * dtSafe;
        ST.tailLag = clamp(ST.tailLag + ST.tailVel * dtSafe, -0.085, 0.085);
        ST.kapPrev = kap; ST.turnPrev = turn;
      }
      const tailFlutter = isDead ? 0 : (0.0052 * hover + 0.0085 * struggle + 0.0038 * cruise) * Math.sin(ST.ph - 1.72);
      const eR = isDead ? [0, 0] : saccade(t, 1), eL = isDead ? [0, 0] : saccade(t, 2), fwd = 0.14 * ST.alarm;
      if (o.wetness != null) U.uWet.value.x = o.wetness;
      U.uPhase.value = ST.ph;
      U.uAmp.value = isDead ? 0 : ST.amp;
      U.uBend.value = bend; U.uCurl.value = curl; U.uLift.value = lift;
      U.uWave.value.set((Math.PI * 2) / style.lam, 0.004 * run + 0.004 * struggle, roll, (stiff ? 0.30 : 0.64) + 0.22 * run + lagX);
      U.uKap.value.set(kap, turn, pitch, 0);
      U.uFinA.value.set(ST.pfold * 0.34, ST.flap, ST.pec, ST.dfold * dType * 1.15);
      U.uFinB.value.set(
        0.005 + 0.006 * smooth01(0, 1.5, speed) + 0.011 * struggle,
        0.012 + 0.008 * speed + 0.02 * struggle,
        isDead ? 0 : 0.06 + 0.11 * hover + 0.11 * struggle,
        ST.tailLag + tailFlutter
      );
      U.uHead.value.set(gape * tpl.jAng, gill, eR[0] + fwd, eR[1]);
      U.uHead2.value.set((PROTRUDE[k] || 0) * Math.pow(gape, 1.45), eL[0] + fwd, eL[1], r);
      ST.gape = gape; ST.gill = gill;
    },
    state: ST,
    dispose() {
      const seen = new Set();
      group.traverse((o) => {
        if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) { if (!seen.has(m)) { seen.add(m); m.dispose(); } }
      });
    }
  };
}
