/* Player profile: what is saved, how catches are rolled, and the economy.
   Pure logic, no rendering. */

import { SPECIES, JUNK, SPECIALS, SPOTS, MODES, LINES, RANKS, IDENTITIES, ACHIEVEMENTS, REVIEWS, RARITY, BAITS, LURES, FLIES, BAITFISH, TACKLE, ROD_POWERS, rodPowerNear } from './content_slimshi.js';
import { bus, clamp, lerp, weightedPick } from './core_slimshi.js';
import { biteFactors, waterTemp, activityOf } from './conditions_slimshi.js';
import { GEAR, hookFor, setGear } from './gear_slimshi.js';
import { DISH_BUFFS, dishBuffOf, MEAL_BUFF_DURATION_MS } from './dishes_slimshi.js';
import { getGlobalForecast } from './liveevents_slimshi.js';

export { DISH_BUFFS, dishBuffOf };

/* Two modes with separate saves. Player mode is the real progression; developer mode
   starts with everything open so every feature can be reached in a minute. */
const MODE_KEY = 'fida_mode_slimshi';
const qs = new URLSearchParams(location.search);
if (qs.has('dev')) localStorage.setItem(MODE_KEY, qs.get('dev') === '0' ? 'player' : 'dev');
export let isDev = localStorage.getItem(MODE_KEY) === 'dev';
let KEY = isDev ? 'fida_profile_dev_slimshi_v1' : 'fida_profile_slimshi_v1';
const HEAT_HALF_LIFE = 240;    // seconds: review heat halves every four minutes
const STARTER_COINS = 700;
const STARTER_CHUM = 3;
const MONTHLY_PASS_CAPACITY_BONUS = 12;
const STARTER_LINES = { l06: true, l10: true };
const STARTER_LINE_BY_MODE = { tai: 'l10', lure: 'l10', sea: 'l10', fly: 'l10', ice: 'l10' };
const STARTER_RODS = { 'tai:p28': true, 'lure:L': true, 'sea:M': true, 'fly:w5': true, 'ice:L': true };

/* Six collectible pondside companions. Shiba is the free starter; the rest unlock by
   catching a named fish OR spending coins. Kept on profile.pets for cloud-save migration. */
export const PET_COMPANIONS = {
  shiba: {
    id: 'shiba', speciesType: 'dog', emoji: '🐕', zh: '赤柴·旺柴', en: 'Sesame Shiba',
    coins: 0, fishId: null, starter: true,
    personalityZh: '忠诚守塘，歪头竖耳，看见锦鲤就小碎步凑上来摇铃。',
    personalityEn: 'Loyal pond sentry — head-tilts, ear-perks, and tippy-taps at koi.',
    cardStem: 'pet_card_shiba_lifebuoy', furStem: 'critter_shiba_sesame_red_fur', furKey: 'shiba'
  },
  calico: {
    id: 'calico', speciesType: 'cat', emoji: '🐱', zh: '江南三花·团子', en: 'Jiangnan Calico',
    coins: 880, fishId: 'goldenkoi',
    personalityZh: '软乎三花团子，翠琥珀异瞳，爱伸爪扒水逗鱼。',
    personalityEn: 'A plush calico dumpling with mismatched jewel eyes, batting at fish.',
    cardStem: 'pet_card_calico_cat_omamori', furStem: 'pet_fur_calico_tricolor_seamless_uv', furKey: 'calico'
  },
  corgi: {
    id: 'corgi', speciesType: 'dog', emoji: '🐶', zh: '蜜糖柯基·吐司', en: 'Honey Corgi',
    coins: 1280, fishId: 'koi',
    personalityZh: '短腿长身小吐司，蜜糖鞍与爱心屁屁，碎步摇桃尾。',
    personalityEn: 'Short-legged honey loaf with a heart-butt and a wiggling peach stub tail.',
    cardStem: 'pet_card_corgi_honey_scarf', furStem: 'pet_fur_corgi_sable_fawn_uv', furKey: 'corgi'
  },
  orangecat: {
    id: 'orangecat', speciesType: 'cat', emoji: '🐈', zh: '暖阳大橘·橘座', en: 'Ginger Loaf',
    coins: 1880, fishId: 'mandarin',
    personalityZh: '圆脸大橘，竹笠斜戴，肚皮一拍就呼噜着伸爪拨浪。',
    personalityEn: 'A chubby ginger loaf in a tiny bamboo hat, pawing ripples when excited.',
    cardStem: 'pet_card_orange_tabby_strawhat', furStem: 'pet_fur_ginger_mackerel_tabby_uv', furKey: 'ginger'
  },
  samoyed: {
    id: 'samoyed', speciesType: 'dog', emoji: '🐻‍❄️', zh: '微笑萨摩·雪球', en: 'Snowball Samoyed',
    coins: 2680, fishId: 'pike',
    personalityZh: '云朵笑脸雪球，冰蓝围巾与蓬松围脖，尾巴像一柄羽扇。',
    personalityEn: 'A smiling powder-puff with an ice-blue scarf and a plumed tail.',
    cardStem: 'pet_card_samoyed_snow_scarf', furStem: 'pet_fur_samoyed_cloud_white_uv', furKey: 'samoyed'
  },
  siamese: {
    id: 'siamese', speciesType: 'cat', emoji: '🐾', zh: '蓝瞳暹罗·墨玉', en: 'Sapphire Siamese',
    coins: 3680, fishId: 'bluefin',
    personalityZh: '奶油封色蓝瞳公主，香槟金铃轻响，优雅长尾拨水。',
    personalityEn: 'Seal-point elegance with sapphire eyes, a champagne bell, and an S-curve tail.',
    cardStem: 'pet_card_siamese_ragdoll_sapphire', furStem: 'pet_fur_siamese_cream_seal_uv', furKey: 'siamese'
  }
};
export const PET_COMPANION_IDS = Object.keys(PET_COMPANIONS);

const ECON_PIVOT_KG = 2.2;
const ECON_HEAVY_EXP = 0.86;
const ECON_QUAL_BASE = 0.46;
const ECON_QUAL_DIV = 95;
const ECON_QUAL_FLAT = 2.4;

function starterRods() { return { ...STARTER_RODS }; }
function starterLines() { return { ...STARTER_LINES }; }
function starterLineByMode() { return { ...STARTER_LINE_BY_MODE }; }
function freshEntitlements() {
  return {
    starterPack: false,
    monthlyPassUntil: 0,
    seasonPassS1: false,
    cosmetics: {},
    lastDailyPassClaim: '',
    iaa: {
      day: '',
      claims: { chum_refill: 0, pond_shield_ext: 0, daily_task_refresh: 0 },
      pondShieldExt: 0,
      dailyTaskRefresh: 0
    }
  };
}
function ensureEntitlements(p) {
  if (!p) return p;
  const src = (p.entitlements && typeof p.entitlements === 'object') ? p.entitlements : {};
  const iaa = (src.iaa && typeof src.iaa === 'object') ? src.iaa : {};
  const claims = (iaa.claims && typeof iaa.claims === 'object') ? iaa.claims : {};
  p.entitlements = {
    starterPack: !!src.starterPack,
    monthlyPassUntil: Math.max(0, Number(src.monthlyPassUntil) || 0),
    seasonPassS1: !!src.seasonPassS1,
    cosmetics: { ...(src.cosmetics || {}) },
    lastDailyPassClaim: String(src.lastDailyPassClaim || ''),
    iaa: {
      day: String(iaa.day || ''),
      claims: {
        chum_refill: Math.max(0, Number(claims.chum_refill) || 0),
        pond_shield_ext: Math.max(0, Number(claims.pond_shield_ext) || 0),
        daily_task_refresh: Math.max(0, Number(claims.daily_task_refresh) || 0)
      },
      pondShieldExt: Math.max(0, Number(iaa.pondShieldExt) || 0),
      dailyTaskRefresh: Math.max(0, Number(iaa.dailyTaskRefresh) || 0)
    }
  };
  p.aquariumPassSlots = activeBillingCapacityBonus(p);
  return p;
}
export function activeBillingCapacityBonus(p = profile) {
  const until = Number(p && p.entitlements && p.entitlements.monthlyPassUntil) || 0;
  return until > Date.now() / 1000 ? MONTHLY_PASS_CAPACITY_BONUS : 0;
}
function economyMassKg(kg) {
  const mass = Math.max(0.15, Number(kg) || 0.15);
  return mass <= ECON_PIVOT_KG ? mass : ECON_PIVOT_KG + Math.pow(mass - ECON_PIVOT_KG, ECON_HEAVY_EXP);
}

/* Developer-only overrides read by the catch roll. */
export const dev = { nextSpecies: null, nextQ: null, nextKind: null, nextLen: null, biteMul: 1, forceBypassEco: false };

/* Developer super powers: top rank, every swim, line, bait, lure and fly, the pass, money.
   Applied to every developer save on load, so an old dev save never starts at bronze. */
function devPowers(p) {
  const top = RANKS.length - 1;
  p.rank = Math.max(p.rank || 0, top);
  p.xp = Math.max(p.xp || 0, RANKS[top].xp);
  p.stats = { ...(p.stats || {}), rank: p.rank };
  p.pass = true;
  p.identity = p.identity || 'D0';
  p.coins = Math.max(p.coins || 0, 99999999);
  p.chum = Math.max(p.chum || 0, 999);
  p.dynamite = Math.max(p.dynamite || 0, 20);
  p.spots = Object.fromEntries(SPOTS.map((s) => [s.id, true]));
  p.lines = Object.fromEntries(LINES.map((l) => [l.id, true]));
  p.baits = Object.fromEntries(BAITS.map((b) => [b.id, true]));
  p.lures = Object.fromEntries(LURES.map((l) => [l.id, true]));
  p.flies = Object.fromEntries(FLIES.map((f) => [f.id, true]));
  p.rods = { ...(p.rods || {}), ...Object.fromEntries(Object.entries(ROD_POWERS).flatMap(([m, l]) => l.map((r) => [`${m}:${r.id}`, true]))) };
  ensurePets(p);
  p.pets.unlocked = Object.fromEntries(PET_COMPANION_IDS.map((id) => [id, true]));
  return p;
}

/* Rods the player fishes with today: every swim's standard rod (the action nearest its
   stiffness), the boat's popping rod, and any action already picked in the tackle box. A save
   from before rods were owned gets exactly these, so nothing it could fish with goes away. */
function rodsInUse(p) {
  const out = {};
  for (const [k, tk] of Object.entries(TACKLE)) {
    const mode = k.split(':')[1], pw = rodPowerNear(mode, tk.rod && tk.rod.stiffness);
    if (pw) out[`${mode}:${pw.id}`] = true;
  }
  out['sea:M'] = true;    // the popping rod on the boat (stiffness 2.3)
  for (const [mode, g] of Object.entries(p.gear || {})) if (g && g.power && ROD_POWERS[mode]) out[`${mode}:${g.power}`] = true;
  return out;
}

function fresh() {
  return {
    v: 1, identity: null, coins: STARTER_COINS, chum: STARTER_CHUM, dynamite: 0, reviews: 0, reviewRight: 0, streak: 0,
    heat: 0.25, heatAt: Date.now(), xp: 0, rank: 0, pass: false,
    lines: starterLines(), line: starterLineByMode(),
    fly: 'dry', flies: { dry: true },
    baits: { dough: true, worm: true }, bait: 'dough',
    lures: { minnow: true, softbait: true, jig: true }, lure: 'minnow',
    spots: { ditch: true, reservoir: true }, lastSpot: 'reservoir', lastMode: 'tai',
    aquarium: [], dead: [], dex: {}, achievements: {},
    entitlements: freshEntitlements(),
    stats: { catches: 0, heipiao: 0, junk: 0, reviews: 0, blasts: 0, shiba: 0, giant: 0, lurker: 0, rank: 0, boughtSurge: 0, coldBlanks: 0, kept: 0 },
    tutorial: {}, settings: { lang: 'zh', quality: 'auto', sound: true, volume: 0.7, showHands: false, handsUserOptIn: false },
    // the reel's drag setting per method, as a share of the line's rating: set any time, so the
    // angler does not have to wait for a fish to dial it in (Q/E, or Shift+wheel)
    drag: { tai: 0.45, lure: 0.45, sea: 0.4, fly: 0.45, ice: 0.45 },
    reviewSeen: [],
    // rods owned per method ('tai:p28'), the bait bucket, what the player has learned eats what
    rods: starterRods(), baitBucket: {}, seaBait: null, learned: {},
    // active culinary angling buff: { kind, dishId, titleZh, titleEn, descZh, descEn, mul, until, stars, ... }
    mealBuff: null,
    pets: { unlocked: { shiba: true }, active: 'shiba' }
  };
}

function devFresh() {
  const p = devPowers(fresh());
  Object.assign(p, {
    identity: 'D0', pass: true, coins: 99999999, chum: 999, dynamite: 20, heat: 1,
    spots: Object.fromEntries(SPOTS.map((s) => [s.id, true])),
    lines: Object.fromEntries(LINES.map((l) => [l.id, true])),
    baits: { dough: true, worm: true, corn: true, red: true },
    lures: { minnow: true, softbait: true, popper: true, spinner: true, vib: true, jig: true },
    line: { tai: 'l20', lure: 'l20', sea: 'l200', fly: 'l20', ice: 'l20' },
    flies: { dry: true, nymph: true, streamer: true }
  });
  p.tutorial = { tai: true, lure: true, sea: true, raid: true };
  p.pets = { unlocked: Object.fromEntries(PET_COMPANION_IDS.map((id) => [id, true])), active: p.pets?.active || 'shiba' };
  return p;
}

function sanitizeHandsSettings(p) {
  if (!p) return p;
  p.settings = { lang: 'zh', quality: 'auto', sound: true, volume: 0.7, showHands: false, handsUserOptIn: false, ...(p.settings || {}) };
  if (p.settings.showHands === true && p.settings.handsUserOptIn !== true) {
    p.settings.showHands = false;
    p.settings.handsUserOptIn = false;
  }
  if (p.settings.handsUserOptIn !== true) {
    p.settings.handsUserOptIn = false;
    p.settings.showHands = false;
  }
  return p;
}

export function isHandsOptedIn(p = profile) {
  return !!(p && p.settings && p.settings.showHands === true && p.settings.handsUserOptIn === true);
}

export const profile = load();

function grantRankGear(p) {
  if (!p) return p;
  const rank = Math.max(p.rank || 0, rankOf(p.xp || 0));
  if (rank >= 1) {
    p.lines = { ...(p.lines || {}), l20: true };
    p.line = { sea: 'l20', ...(p.line || {}) };
    if (!p.line.sea || p.line.sea === 'l10') p.line.sea = 'l20';
    p.spots = { ...(p.spots || {}), harbor: true };
  }
  if (rank >= 5) {
    p.pass = true;
    p.spots = { ...(p.spots || {}), villa: true };
  }
  return p;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = Object.assign(isDev ? devFresh() : fresh(), JSON.parse(raw));
      // older saves: make sure the starter lines exist
      p.lines = { l10: true, l20: true, ...p.lines };
      p.line = { fly: 'l10', ice: 'l10', ...p.line };
      p.flies = { dry: true, ...(p.flies || {}) };
      p.fly = p.fly || 'dry';
      // rods became something you own: grant every rod this save has been fishing with
      if (!p.rods) p.rods = rodsInUse(p);
      p.baitBucket = p.baitBucket || {}; p.learned = p.learned || {};
      // drag became a setting that can be dialled any time (it used to exist only in a fight)
      p.drag = { tai: 0.45, lure: 0.45, sea: 0.4, fly: 0.45, ice: 0.45, ...(p.drag || {}) };
      if (p.mealBuff && (!p.mealBuff.until || p.mealBuff.until <= Date.now())) p.mealBuff = null;
      sanitizeHandsSettings(p);
      ensureEntitlements(p);
      grantRankGear(p);
      syncPetUnlocks(p);
      return isDev ? devPowers(p) : p;
    }
  } catch (_) { /* private mode or broken save: start fresh */ }
  return isDev ? devFresh() : fresh();
}

let saveTimer = null, saveIdle = 0, saveDirty = false;
function isBusyActionFrame() {
  const g = typeof globalThis !== 'undefined' && globalThis.__fida && globalThis.__fida.game;
  if (!g) return false;
  if (g.state === 'reveal' && g.reveal && g.reveal.t < 2.35) return true;
  if (typeof g.isActiveAction === 'function' && g.state !== 'reveal') return g.isActiveAction();
  return false;
}
function flushSave(emitCloud = true) {
  if (!saveDirty) return;
  saveDirty = false;
  profile.updatedAt = Date.now() / 1000;
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch (_) { /* storage full */ }
  if (emitCloud) bus.emit('profile-saved', profile);
}
function scheduleSave(delayMs = 420) {
  saveDirty = true;
  clearTimeout(saveTimer);
  if (saveIdle && typeof cancelIdleCallback === 'function') { cancelIdleCallback(saveIdle); saveIdle = 0; }
  const waitMs = Math.max(360, delayMs | 0);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (isBusyActionFrame()) {
      scheduleSave(460);
      return;
    }
    const runFlush = () => {
      saveIdle = 0;
      if (isBusyActionFrame()) {
        scheduleSave(460);
        return;
      }
      flushSave(true);
    };
    if (typeof requestIdleCallback === 'function') saveIdle = requestIdleCallback(runFlush, { timeout: 1400 });
    else saveTimer = setTimeout(runFlush, 16);
  }, waitMs);
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flushSave(true));
  window.addEventListener('beforeunload', () => flushSave(true));
}
export function save(opts = {}) {
  const delayMs = typeof opts === 'number' ? opts : (opts && Number.isFinite(opts.delayMs) ? opts.delayMs : 420);
  scheduleSave(delayMs);
}

export function setPlayMode(wantDev, { live = false } = {}) {
  const nextDev = !!wantDev;
  if (saveDirty) flushSave(true);
  localStorage.setItem(MODE_KEY, nextDev ? 'dev' : 'player');
  if (!live) return;
  if (nextDev === isDev) return;
  const keepLang = profile.settings && profile.settings.lang;
  const keepSound = profile.settings && profile.settings.sound;
  const keepVol = profile.settings && profile.settings.volume;
  const keepQual = profile.settings && profile.settings.quality;
  const keepHandsOptIn = isHandsOptedIn(profile);
  const keepHandStyle = profile.settings && profile.settings.handStyle;
  isDev = nextDev;
  KEY = isDev ? 'fida_profile_dev_slimshi_v1' : 'fida_profile_slimshi_v1';
  const loaded = load();
  for (const k of Object.keys(profile)) delete profile[k];
  Object.assign(profile, loaded);
  if (keepLang) profile.settings.lang = keepLang;
  if (keepSound !== undefined) profile.settings.sound = keepSound;
  if (keepVol !== undefined) profile.settings.volume = keepVol;
  if (keepQual) profile.settings.quality = keepQual;
  if (keepHandsOptIn) {
    profile.settings.showHands = true;
    profile.settings.handsUserOptIn = true;
    if (keepHandStyle) profile.settings.handStyle = keepHandStyle;
  } else {
    sanitizeHandsSettings(profile);
  }
  try {
    const u = new URL(location.href);
    if (isDev) u.searchParams.set('dev', '1');
    else u.searchParams.delete('dev');
    u.searchParams.delete('go');
    const qStr = u.searchParams.toString();
    history.replaceState(null, '', u.pathname + (qStr ? '?' + qStr : ''));
  } catch (_) { /* ignore history errors */ }
  bus.emit('play-mode-changed', isDev);
  bus.emit('profile-restored', profile);
  bus.emit('tasks-changed');
}

export function exportCloudSave() {
  if (isDev) return null;
  const copy = JSON.parse(JSON.stringify(profile));
  ensureEntitlements(copy);
  if (Array.isArray(copy.aquarium)) {
    for (const c of copy.aquarium) if (c && typeof c === 'object') delete c._keeping;
  }
  return copy;
}

export function applyCloudSave(rawObj, uid) {
  if (!rawObj || typeof rawObj !== 'object' || isDev) return false;
  const p = Object.assign(fresh(), JSON.parse(JSON.stringify(rawObj)));
  p.lines = { l10: true, l20: true, ...(p.lines || {}) };
  p.line = { fly: 'l10', ice: 'l10', ...(p.line || {}) };
  p.flies = { dry: true, ...(p.flies || {}) };
  p.fly = p.fly || 'dry';
  if (!p.rods) p.rods = rodsInUse(p);
  p.baitBucket = p.baitBucket || {};
  p.learned = p.learned || {};
  p.drag = { tai: 0.45, lure: 0.45, sea: 0.4, fly: 0.45, ice: 0.45, ...(p.drag || {}) };
  if (p.mealBuff && (!p.mealBuff.until || p.mealBuff.until <= Date.now())) p.mealBuff = null;
  sanitizeHandsSettings(p);
  ensureEntitlements(p);
  grantRankGear(p);
  syncPetUnlocks(p);
  p.cloudUid = uid;
  for (const k of Object.keys(profile)) delete profile[k];
  Object.assign(profile, p);
  saveDirty = true;
  flushSave(false);
  bus.emit('profile-restored', profile);
  bus.emit('tasks-changed');
  return true;
}

export function resetForAccount(uid) {
  if (isDev) return;
  const f = fresh();
  f.rods = rodsInUse(f);
  f.settings = { ...profile.settings };
  sanitizeHandsSettings(f);
  ensureEntitlements(f);
  f.cloudUid = uid;
  for (const k of Object.keys(profile)) delete profile[k];
  Object.assign(profile, f);
  saveDirty = true;
  flushSave(false);
  bus.emit('profile-restored', profile);
  bus.emit('tasks-changed');
}
export function resetProfile() {
  const f = isDev ? devFresh() : fresh();
  if (!isDev) f.rods = rodsInUse(f);
  f.settings = { ...profile.settings };
  sanitizeHandsSettings(f);
  ensureEntitlements(f);
  for (const k of Object.keys(profile)) delete profile[k];
  Object.assign(profile, f);
  save();
}

export function setIdentity(id) {
  const it = IDENTITIES.find((x) => x.id === id) || IDENTITIES[3];
  profile.identity = it.id;
  if (it.pass) { profile.pass = true; profile.spots.villa = true; }
  if (it.id === 'T3') profile.chum += 5;
  if (it.id === 'E2') { profile.lines.l40 = true; profile.line.sea = 'l40'; }
  save();
}

/* ---------- heat ---------- */

export function heatNow() {
  const dt = (Date.now() - profile.heatAt) / 1000;
  return profile.heat * Math.pow(0.5, dt / HEAT_HALF_LIFE);
}
function addHeat(v) {
  profile.heat = clamp(heatNow() + v, 0, 1);
  profile.heatAt = Date.now();
}

/* ---------- culinary angling buffs (食补垂钓增益) ---------- */

export function activeMealBuff(now = Date.now()) {
  const b = profile.mealBuff;
  if (!b || typeof b !== 'object' || !b.kind || !b.until) return null;
  if (now >= b.until) {
    profile.mealBuff = null;
    save();
    bus.emit('meal-buff-changed', null);
    return null;
  }
  if (!b.bonuses) {
    const spec = dishBuffOf(b.dishId, null, { stars: b.stars, potency: b.banquet ? 0.6 : 1 });
    b.bonuses = spec.bonuses;
    b.icon = b.icon || spec.icon;
    b.color = b.color || spec.color;
  }
  return b;
}

export function mealPowerBonus() {
  const b = activeMealBuff();
  if (!b || b.kind !== 'power' || !b.bonuses) {
    return { active: false, mul: 1, lineMargin: 0, tireRate: 0, bigWeight: 0, xpRate: 0, coinRate: 0, strengthMul: 1, staminaDrainMul: 1 };
  }
  const lm = b.bonuses.lineMargin || 0.16;
  const tr = b.bonuses.tireRate || 0.18;
  return {
    active: true,
    mul: b.mul || 1,
    lineMargin: lm,
    tireRate: tr,
    bigWeight: b.bonuses.bigWeight || 0.18,
    xpRate: b.bonuses.xpRate || 0.20,
    coinRate: b.bonuses.coinRate || 0.20,
    strengthMul: +(1 + lm).toFixed(3),
    staminaDrainMul: +(1 + tr).toFixed(3)
  };
}

export function mealHookForgive() {
  const b = activeMealBuff();
  return (b && b.bonuses && b.bonuses.hookForgive) || 0;
}

/* ---------- ranks and xp ---------- */

export function rankOf(xp) {
  let r = 0;
  RANKS.forEach((k, i) => { if (xp >= k.xp) r = i; });
  return r;
}
export function addXp(n, { saveDelayMs = 240 } = {}) {
  const mb = n > 0 ? activeMealBuff() : null;
  const xpBoost = (mb && mb.bonuses && mb.bonuses.xpRate) || 0;
  profile.xp += Math.round(n * (1 + xpBoost));
  const r = rankOf(profile.xp);
  if (r > profile.rank) {
    profile.rank = r;
    profile.stats.rank = r;
    bus.emit('rank-up', r);
    if (r >= 1) {
      profile.spots.harbor = true;
      if (!profile.lines.l20) profile.lines.l20 = true;
      if (!profile.line.sea || profile.line.sea === 'l10') profile.line.sea = 'l20';
    }
    if (r >= 5 && !profile.pass) { profile.pass = true; profile.spots.villa = true; bus.emit('pass'); }
  }
  checkAchievements();
  save({ delayMs: saveDelayMs });
}

export function spotOpen(spot) {
  if (!spot.lock) return true;
  if (spot.lock.type === 'pass') return !!profile.pass;
  if (spot.lock.type === 'rank') return profile.rank >= spot.lock.rank || !!profile.spots[spot.id];
  if (spot.lock.type === 'buy') return !!profile.spots[spot.id];
  return true;
}

export function buySpot(spot) {
  if (profile.coins < spot.lock.price) return false;
  profile.coins -= spot.lock.price;
  profile.spots[spot.id] = true;
  if (spot.id === 'surge') profile.stats.boughtSurge = 1;
  checkAchievements();
  save();
  return true;
}

/* ---------- line ---------- */

export function lineFor(mode) {
  return LINES.find((l) => l.id === (profile.line[mode] || 'l10')) || LINES[0];
}

/* ---------- bite rate ----------
   Fish per minute in a swim: base, times chum (which only works while heat is up),
   times line stealth, times time-of-day. */
/* what the swim is like right now; the game writes it every frame (see the conditions module) */
export const env = { season: 'spring', weather: 'clear', hour: 9, sunElev: 30, bottom: 3 };

/* The luck a signed-in player carries into the bite roll: kinship with a friend at another
   pond raises the odds of a big fish and of a rare one. The server decides the number
   (at most +15 %); offline it stays 0 and nothing changes. Written by social_slimshi.js. */
export const luck = { bonus: 0, friend: null };

export function biteRate({ spotId, mode, chumActive = 0, time = 'morning', scared = false, depth = null, bait = null }) {
  if (scared) return 0;
  const cond = biteFactors({ spotId, season: env.season, weather: env.weather, hour: env.hour, sunElev: env.sunElev, depth, bottom: env.bottom, bait: mode === 'tai' ? (bait || profile.bait) : null });
  const heat = heatNow();
  const line = lineFor(mode);
  const tod = { dawn: 1.35, morning: 1.15, noon: 0.75, golden: 1.3, dusk: 1.25, night: 0.9 }[time] || 1;
  // a working chum spot gathers fish: up to ~3.5x the bites; review heat makes it richer
  const chum = 1 + chumActive * (1.5 + 1.1 * heat);
  const cold = heat < 0.08 && chumActive < 0.2 ? 0.55 : 1;
  const base = mode === 'sea' ? 1.5 : mode === 'lure' ? 1.6 : mode === 'fly' ? 1.8 : mode === 'ice' ? 1.7 : 2.0;
  const mb = activeMealBuff();
  const mealBite = 1 + ((mb && mb.bonuses && mb.bonuses.biteRate) || 0);
  let forecastMul = 1;
  try {
    const fc = getGlobalForecast();
    if (fc && Array.isArray(fc.spots) && fc.spots.includes(spotId) && Number.isFinite(fc.biteBoost)) {
      forecastMul = fc.biteBoost;
    }
  } catch (_) { /* forecast banner is optional at boot */ }
  // the season and the weather (钓况): water temperature, the layer, the season's bait
  // headless play-tests compress the wait (dev.biteMul); players never set it
  return base * chum * line.stealth * tod * cold * cond.rate * mealBite * forecastMul * (dev.biteMul || 1);
}

/* ---------- the bait bucket ----------
   profile.baitBucket[id] = { n, t0 }: live bait fish per species and when the water was last
   stirred. A bucket that is used stays alive: every bait added or taken, and the free change of
   water, restarts its clock. Left alone for twenty minutes, half of a lot dies, and half again
   every twenty minutes after. Nobody loses bait by fishing with it. */
const BAIT_HALF_MS = 20 * 60 * 1000;
function settleLot(lot) {
  const k = Math.floor((Date.now() - (lot.t0 || 0)) / BAIT_HALF_MS);
  if (k > 0) { lot.n = Math.floor(lot.n / Math.pow(2, k)); lot.t0 += k * BAIT_HALF_MS; }
  return lot;
}
/* 0..1: how long until the next die-off (1 = just stirred) */
export function bucketLife(id) {
  const lot = (profile.baitBucket || {})[id];
  return lot ? clamp(1 - (Date.now() - lot.t0) / BAIT_HALF_MS, 0, 1) : 0;
}
export function bucketCount(id) {
  const lot = (profile.baitBucket || {})[id];
  return lot ? settleLot(lot).n : 0;
}
export function bucketAdd(id, n = 1) {
  if (!BAITFISH[id] || n <= 0) return 0;
  profile.baitBucket = profile.baitBucket || {};
  const lot = profile.baitBucket[id] ? settleLot(profile.baitBucket[id]) : { n: 0 };
  profile.baitBucket[id] = { n: lot.n + n, t0: Date.now() };
  save();
  bus.emit('bucket-changed');
  return n;
}
export function bucketTake(id) {
  const lot = (profile.baitBucket || {})[id];
  if (!lot || settleLot(lot).n < 1) return false;
  lot.n -= 1; lot.t0 = Date.now();
  if (lot.n <= 0) delete profile.baitBucket[id];
  save();
  bus.emit('bucket-changed');
  return true;
}
/* change the water: every lot starts its clock again */
export function bucketStir() {
  for (const lot of Object.values(profile.baitBucket || {})) { settleLot(lot); lot.t0 = Date.now(); }
  save();
  bus.emit('bucket-changed');
  return true;
}

/* the live bait in use for this method (null for ordinary bait or a lure): the tai rig wants a
   fresh-water bait, the boat's live-bait rig a sea one, a prawn does for both */
export function liveBaitFor(mode) {
  const id = profile.liveBait;
  const spec = id && BAITFISH[id];
  if (!spec) return null;
  if (mode !== 'tai' && mode !== 'sea') return null;
  if (spec.water === 'both') return id;
  return spec.water === (mode === 'sea' ? 'sea' : 'fresh') ? id : null;
}

/* ---------- catch rolling ---------- */

function rollQuality(spot, chum = 0) {
  const [lo, hi] = spot.quality;
  // a bias toward the middle, with a long tail to the top; a chum spot draws bigger fish in
  const r = (Math.random() + Math.random() + Math.random() * 1.2) / 3.2 + chum * 0.12;
  return Math.round(lerp(lo, hi, clamp(r + (Math.random() < 0.06 ? 0.3 : 0), 0, 1)));
}

/* ---------- devTarget ecological gate & 1-click auto-rig ---------- */

function rigItemLabel(kind, id) {
  if (kind === 'bait') {
    const b = BAITS.find((x) => x.id === id);
    if (b) return [b.zh, b.en];
    const bf = SPECIES[id];
    if (bf) return [`活${bf.zh}`, `Live ${bf.en}`];
    return [id || '面饵', id || 'Bait'];
  }
  if (kind === 'lure') {
    const l = LURES.find((x) => x.id === id);
    return l ? [l.zh, l.en] : [id || '拟饵', id || 'Lure'];
  }
  if (kind === 'fly') {
    const f = FLIES.find((x) => x.id === id);
    return f ? [f.zh, f.en] : [id || '毛钩', id || 'Fly'];
  }
  if (kind === 'sea') {
    if (id === 'live') return ['远海活饵钓组', 'Live-bait rig'];
    if (id === 'topwater' || id === 'popper' || id === 'pencil') return ['水面波爬钓组', 'Topwater popper'];
    return ['慢摇铁板钓组', 'Slow-pitch jig'];
  }
  if (kind === 'ice') return ['冰钓小铁板', 'Ice jig'];
  return [id || '', id || ''];
}

function recommendRigForSpecies(targetId) {
  const sp = SPECIES[targetId];
  if (!sp) return null;
  const depthRange = sp.depth || [0.5, 3.0];
  const homes = Object.entries(sp.where || {}).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]);
  if (!homes.length) {
    return {
      marketOnly: !!sp.market,
      bestSpotId: null,
      bestSpotZh: '海鲜摊',
      bestSpotEn: 'Fish Market',
      bestModeId: null,
      bestModeZh: '直接购买',
      bestModeEn: 'Buy at Market',
      bestBaitId: null,
      bestBaitZh: '滤食贝类不咬钩',
      bestBaitEn: 'Filter-feeder (market only)',
      bestRigDescZh: '海鲜摊购买',
      bestRigDescEn: 'Fish Market',
      depthRange
    };
  }

  const bestEntry = (obj, minVal = 0.05, pred = null) => {
    const entries = Object.entries(obj || {})
      .filter(([k, v]) => v >= minVal && (!pred || pred(k, v)))
      .sort((a, b) => b[1] - a[1]);
    return entries.length ? entries[0][0] : null;
  };

  let bestSpotId = homes[0][0];
  let bestModeId = null;
  for (const [sid] of homes) {
    const sDef = SPOTS.find((x) => x.id === sid);
    if (!sDef) continue;
    for (const m of sDef.modes) {
      if (m === 'tai' && bestEntry(sp.bait, 0.05)) { bestSpotId = sid; bestModeId = m; break; }
      if (m === 'lure' && bestEntry(sp.lure, 0.1, (k) => LURES.some((l) => l.id === k && (sid === 'coast' || !l.sea)))) { bestSpotId = sid; bestModeId = m; break; }
      if (m === 'sea' && (bestEntry(sp.lure, 0.1, (k) => k === 'jig' || k === 'popper' || k === 'live')
        || Object.values(BAITFISH).some((bf) => (bf.water === 'sea' || bf.water === 'both') && (bf.eats[targetId] || 0) >= 0.5))) {
        bestSpotId = sid; bestModeId = m; break;
      }
      if (m === 'fly' && bestEntry(sp.fly, 0.1)) { bestSpotId = sid; bestModeId = m; break; }
      if (m === 'ice' && sp.ice && sp.ice.jig > 0) { bestSpotId = sid; bestModeId = m; break; }
    }
    if (bestModeId) break;
  }
  if (!bestModeId) {
    // Fallback: check live-bait tai if a predator is in a tai-only spot
    for (const [sid] of homes) {
      const sDef = SPOTS.find((x) => x.id === sid);
      if (!sDef) continue;
      if (sDef.modes.includes('tai') && Object.values(BAITFISH).some((bf) => (bf.water === 'fresh' || bf.water === 'both') && (bf.eats[targetId] || 0) >= 0.5)) {
        bestSpotId = sid; bestModeId = 'tai'; break;
      }
    }
  }
  const spotDef = SPOTS.find((x) => x.id === bestSpotId) || SPOTS[1];
  if (!bestModeId) bestModeId = spotDef.modes[0] || 'tai';

  let bestItemId = null;
  let bestSeaRig = 'jig';
  let bestSeaZone = 'kuroshio';
  let bestLiveBait = null;
  if (bestModeId === 'tai') {
    bestItemId = bestEntry(sp.bait, 0.05);
    if (!bestItemId) {
      const bfEntry = Object.entries(BAITFISH)
        .filter(([, bf]) => (bf.water === 'fresh' || bf.water === 'both') && (bf.eats[targetId] || 0) >= 0.5)
        .sort((a, b) => (b[1].eats[targetId] || 0) - (a[1].eats[targetId] || 0))[0];
      if (bfEntry) { bestLiveBait = bfEntry[0]; bestItemId = bestLiveBait; }
      else bestItemId = 'worm';
    }
  } else if (bestModeId === 'lure') {
    bestItemId = bestEntry(sp.lure, 0.1, (k) => LURES.some((l) => l.id === k && (bestSpotId === 'coast' || !l.sea))) || 'softbait';
  } else if (bestModeId === 'fly') {
    bestItemId = bestEntry(sp.fly, 0.1) || 'dry';
  } else if (bestModeId === 'ice') {
    bestItemId = 'icejig';
  } else if (bestModeId === 'sea') {
    const jigW = (sp.lure && sp.lure.jig) || 0;
    const popW = (sp.lure && sp.lure.popper) || 0;
    if (popW > jigW && depthRange[0] <= 8) {
      bestSeaRig = 'topwater';
      bestItemId = 'topwater';
    } else if (jigW >= 0.1) {
      bestSeaRig = 'jig';
      bestItemId = 'jig';
    } else {
      bestSeaRig = 'live';
      bestItemId = 'live';
    }
    if (depthRange[0] >= 20 && depthRange[1] <= 90) bestSeaZone = 'reef';
    else if (depthRange[1] > 95) bestSeaZone = 'trench';
    else if (depthRange[1] <= 32) bestSeaZone = 'reef';
    else bestSeaZone = 'kuroshio';
  }

  const [itemZh, itemEn] = rigItemLabel(bestModeId === 'tai' ? 'bait' : bestModeId, bestItemId);
  const modeDef = MODES[bestModeId] || { zh: bestModeId, en: bestModeId };
  return {
    marketOnly: false,
    bestSpotId,
    bestSpotZh: spotDef.zh,
    bestSpotEn: spotDef.en,
    bestModeId,
    bestModeZh: modeDef.zh,
    bestModeEn: modeDef.en,
    bestItemId,
    bestLiveBait,
    bestSeaRig,
    bestSeaZone,
    bestBaitZh: itemZh,
    bestBaitEn: itemEn,
    bestRigDescZh: `${modeDef.zh} · ${itemZh}`,
    bestRigDescEn: `${modeDef.en} · ${itemEn}`,
    depthRange
  };
}

export function evaluateDevTargetEcology(targetId, spotId = null, modeId = null, opts = {}) {
  const sp = SPECIES[targetId];
  if (!sp) {
    return {
      ok: false,
      reason: 'unknown',
      targetId,
      habitatOk: false,
      modeOk: false,
      baitOk: false,
      depthOk: false,
      hookOk: false
    };
  }
  const curSpotId = spotId || profile.lastSpot || 'reservoir';
  const curModeId = modeId || profile.lastMode || 'tai';
  const plan = recommendRigForSpecies(targetId);
  const dLo = (sp.depth && sp.depth[0]) ?? 0.5;
  const dHi = (sp.depth && sp.depth[1]) ?? 3.0;

  if (plan && plan.marketOnly) {
    return {
      ...plan,
      ok: false,
      reason: 'market_only',
      targetId,
      speciesZh: sp.zh,
      speciesEn: sp.en,
      habitatOk: false,
      modeOk: false,
      baitOk: false,
      depthOk: false,
      hookOk: false,
      toastZh: `⚠️【${sp.zh}】为滤食贝类绝不咬钩！可在开发者面板或海鲜摊直接购入`,
      toastEn: `⚠️ [${sp.en}] is a filter-feeding bivalve and never bites hooks! Acquire it via Auto-Rig / Market.`
    };
  }

  const spotDef = SPOTS.find((s) => s.id === curSpotId);
  const habitatOk = !!((sp.where || {})[curSpotId] > 0);
  const modeOk = !!(spotDef && curModeId && spotDef.modes.includes(curModeId) && curModeId !== 'raid');

  const minKg = (sp.a * Math.pow(sp.len[0], sp.b)) / 1000;
  const maxKg = (sp.a * Math.pow(sp.len[1], sp.b)) / 1000;
  const hk = hookFor(curModeId === 'raid' ? 'tai' : curModeId);
  const hookOk = !hk
    ? true
    : hk.sabiki
      ? !!(BAITFISH[targetId] || minKg <= 0.40)
      : maxKg >= hk.min * 0.5;

  let baitOk = false;
  let curItemZh = '';
  let curItemEn = '';
  let seaLureKey = 'jig';
  if (modeOk) {
    if (curModeId === 'tai') {
      const live = opts.liveBait !== undefined ? opts.liveBait : liveBaitFor('tai');
      if (hk && hk.sabiki) {
        baitOk = !!(BAITFISH[targetId] || minKg <= 0.40);
        curItemZh = '串钩'; curItemEn = 'Sabiki';
      } else if (live) {
        baitOk = (((BAITFISH[live] && BAITFISH[live].eats) || {})[targetId] || 0) >= 0.5;
        [curItemZh, curItemEn] = rigItemLabel('bait', live);
      } else {
        const usedBait = opts.bait || profile.bait || 'dough';
        baitOk = ((sp.bait || {})[usedBait] || 0) >= 0.05;
        [curItemZh, curItemEn] = rigItemLabel('bait', usedBait);
      }
    } else if (curModeId === 'lure') {
      const usedLure = opts.lure || profile.lure || 'minnow';
      baitOk = ((sp.lure || {})[usedLure] || 0) >= 0.1;
      [curItemZh, curItemEn] = rigItemLabel('lure', usedLure);
    } else if (curModeId === 'fly') {
      const usedFly = opts.fly || opts.lure || profile.fly || 'dry';
      baitOk = ((sp.fly || {})[usedFly] || 0) >= 0.1;
      [curItemZh, curItemEn] = rigItemLabel('fly', usedFly);
    } else if (curModeId === 'ice') {
      baitOk = !!(sp.ice && sp.ice.jig > 0);
      [curItemZh, curItemEn] = rigItemLabel('ice', 'icejig');
    } else if (curModeId === 'sea') {
      const rawLure = opts.lure;
      if (rawLure === 'popper' || rawLure === 'pencil' || rawLure === 'topwater') seaLureKey = 'popper';
      else if (rawLure === 'live') seaLureKey = 'live';
      else if (rawLure === 'jig') seaLureKey = 'jig';
      else {
        const rigNow = opts.seaRig || profile.seaRig || 'jig';
        seaLureKey = rigNow === 'topwater' ? 'popper' : rigNow;
      }
      if (hk && hk.sabiki && seaLureKey === 'jig') {
        baitOk = !!(BAITFISH[targetId] || minKg <= 0.40);
      } else if (seaLureKey === 'live') {
        baitOk = ((sp.lure || {}).live || 0) >= 0.1
          || Object.values(BAITFISH).some((bf) => (bf.water === 'sea' || bf.water === 'both') && (bf.eats[targetId] || 0) >= 0.5);
      } else {
        baitOk = ((sp.lure || {})[seaLureKey] || 0) >= 0.1;
      }
      [curItemZh, curItemEn] = rigItemLabel('sea', seaLureKey);
    }
  }

  let depthOk = true;
  if (opts.hasExplicitDepth && Number.isFinite(opts.depth)) {
    const d = opts.depth;
    if (curModeId === 'sea') {
      if (seaLureKey === 'popper') depthOk = ((sp.lure || {}).popper || 0) >= 0.1;
      else depthOk = d >= Math.max(0, dLo - 8) && d <= dHi + 16;
    } else if (curModeId === 'ice') {
      depthOk = d >= Math.max(0.25, dLo - 1.6) && d <= dHi + 3.0;
    } else if (curModeId === 'tai') {
      depthOk = d >= Math.max(0.15, Math.min(0.75, dLo - 1.2)) && d <= dHi + 3.5;
    }
  }

  const ok = habitatOk && modeOk && baitOk && hookOk && depthOk;
  let reason = 'ok';
  let reasonZh = '';
  let reasonEn = '';
  if (!habitatOk) {
    reason = 'spot';
    reasonZh = `不栖息于当前水域（需前往【${plan.bestSpotZh}】）`;
    reasonEn = `does not inhabit this water (go to ${plan.bestSpotEn})`;
  } else if (!modeOk || !baitOk) {
    reason = 'bait';
    reasonZh = `当前钓法/饵料不对口（需【${plan.bestRigDescZh}】）`;
    reasonEn = `wrong method/bait (use ${plan.bestRigDescEn})`;
  } else if (!hookOk) {
    reason = 'hook';
    reasonZh = `当前钩号与体型不匹配`;
    reasonEn = `current hook size mismatches target fish`;
  } else if (!depthOk) {
    reason = 'depth';
    reasonZh = `当前水深不对层（需水深 ${dLo}–${dHi}m）`;
    reasonEn = `wrong water layer (needs ${dLo}–${dHi}m)`;
  }

  return {
    ...plan,
    ok,
    reason,
    targetId,
    speciesZh: sp.zh,
    speciesEn: sp.en,
    spotId: curSpotId,
    modeId: curModeId,
    habitatOk,
    modeOk,
    baitOk,
    hookOk,
    depthOk,
    curSummaryZh: `${spotDef ? spotDef.zh : curSpotId} · ${curItemZh || curModeId}`,
    curSummaryEn: `${spotDef ? spotDef.en : curSpotId} · ${curItemEn || curModeId}`,
    toastZh: ok ? '' : `⚠️【${sp.zh}】${reasonZh}！可在开发者面板点「⚡ 一键配齐最佳钓组并直达钓场」`,
    toastEn: ok ? '' : `⚠️ [${sp.en}] ${reasonEn}! Click "⚡ Auto-Rig & Go" in Dev Panel.`
  };
}

let _lastDevMismatchAt = 0;
let _lastDevMismatchKey = '';
function emitDevTargetMismatchThrottled(info) {
  const now = Date.now();
  const key = `${info.targetId}|${info.spotId}|${info.modeId}|${info.reason}`;
  if (now - _lastDevMismatchAt < 2600 && key === _lastDevMismatchKey) return;
  _lastDevMismatchAt = now;
  _lastDevMismatchKey = key;
  bus.emit('dev-target-mismatch', info);
}

export function autoEquipAndGoForSpecies(speciesId, ui, game) {
  const sp = SPECIES[speciesId];
  if (!sp) return null;
  const zh = !profile.settings || profile.settings.lang !== 'en';
  const plan = recommendRigForSpecies(speciesId);
  if (!plan) return null;

  if (plan.marketOnly) {
    const mc = recordMarket(speciesId);
    save();
    if (ui && ui.renderAll) ui.renderAll();
    if (ui && ui.toast) {
      ui.toast(zh ? `🛒【${sp.zh}】不咬鱼钩，已直接从海鲜摊购入并点亮图鉴！` : `🛒 Bought [${sp.en}] from Fish Market & unlocked in log!`);
    }
    return { ok: true, market: true, catch: mc, plan };
  }

  const targetLen = (profile.devTarget && profile.devTarget.id === speciesId && Number.isFinite(profile.devTarget.len))
    ? profile.devTarget.len
    : sp.len[0] + (sp.len[1] - sp.len[0]) * 0.78;
  profile.devTarget = { id: speciesId, len: targetLen };
  const targetKg = (sp.a * Math.pow(targetLen, sp.b)) / 1000;
  const maxKg = (sp.a * Math.pow(sp.len[1], sp.b)) / 1000;

  const { bestSpotId, bestModeId } = plan;
  profile.spots = profile.spots || {};
  profile.spots[bestSpotId] = true;

  // 1. Appropriate line strength for target weight
  const wantBreak = (sp.boss || maxKg >= 40) ? 200 : Math.max(2.2, Math.max(targetKg * 1.9, maxKg * 0.75));
  const chosenLine = LINES.find((l) => l.breakKg >= wantBreak) || LINES[LINES.length - 1];
  profile.lines = profile.lines || {};
  profile.lines[chosenLine.id] = true;
  profile.line = profile.line || {};
  profile.line[bestModeId] = chosenLine.id;

  // 2. Appropriate rod power & non-sabiki hook matching target size
  const powers = ROD_POWERS[bestModeId] || [];
  let chosenPower = powers[Math.floor(powers.length / 2)] || powers[0];
  if (powers.length) {
    if (sp.boss || targetKg >= 22) chosenPower = powers[powers.length - 1];
    else if (targetKg >= 4.5) chosenPower = powers[Math.min(powers.length - 1, Math.ceil(powers.length * 0.72))];
    else if (targetKg < 0.55) chosenPower = powers[0];
  }
  if (chosenPower) {
    profile.rods = profile.rods || {};
    profile.rods[`${bestModeId}:${chosenPower.id}`] = true;
  }
  const gearSpec = GEAR[bestModeId];
  let chosenHook = null;
  if (gearSpec && Array.isArray(gearSpec.hooks)) {
    const stdHooks = gearSpec.hooks.filter((h) => !h.sabiki);
    chosenHook = stdHooks.find((h) => targetKg >= h.min && targetKg <= h.max * 0.85)
      || stdHooks.find((h) => targetKg >= h.min && targetKg <= h.max)
      || (targetKg < stdHooks[0].min ? stdHooks[0] : stdHooks[stdHooks.length - 1]);
  }
  setGear(bestModeId, {
    ...(chosenPower ? { power: chosenPower.id } : {}),
    ...(chosenHook ? { hook: chosenHook.id } : {})
  });

  // 3. Appropriate bait / lure / fly / sea rig & depth tuning
  profile.liveBait = null;
  if (bestModeId === 'tai') {
    if (plan.bestLiveBait) {
      bucketAdd(plan.bestLiveBait, 6);
      profile.liveBait = plan.bestLiveBait;
    } else if (plan.bestItemId) {
      profile.baits = profile.baits || {};
      profile.baits[plan.bestItemId] = true;
      profile.bait = plan.bestItemId;
    }
    const bottomFeeder = (sp.depth && sp.depth[0] >= 1.1);
    profile.floatTune = bottomFeeder ? { tiao: 4, diao: 2 } : { tiao: 3, diao: 4 };
  } else if (bestModeId === 'lure') {
    profile.lures = profile.lures || {};
    profile.lures[plan.bestItemId] = true;
    profile.lure = plan.bestItemId;
  } else if (bestModeId === 'fly') {
    profile.flies = profile.flies || {};
    profile.flies[plan.bestItemId] = true;
    profile.fly = plan.bestItemId;
  } else if (bestModeId === 'sea') {
    profile.seaRig = plan.bestSeaRig || 'jig';
    if (profile.seaRig === 'topwater') profile.seaTopLure = 'popper';
    profile.lures = profile.lures || {};
    profile.lures.jig = true;
    profile.lures.popper = true;
  }
  save();

  const applySpotExtras = () => {
    if (!game) return;
    if (bestSpotId === 'harbor' && game.spot && game.spot.setSeaZone) {
      game.spot.setSeaZone(plan.bestSeaZone || 'kuroshio', { instant: true });
      if (game.mode && game.mode.setRig && plan.bestSeaRig && game.mode.rig !== plan.bestSeaRig) {
        game.mode.setRig(plan.bestSeaRig);
      }
    }
    if (bestSpotId === 'ice' && game.mode && typeof game.mode.spotIdx === 'number') {
      const wantIdx = plan.depthRange[0] >= 3.0 ? 2 : plan.depthRange[0] >= 1.2 ? 1 : 0;
      game.mode.spotIdx = wantIdx;
    }
    if (sp.night && game.setTime) {
      game.setTime('night');
    }
  };

  if (ui && typeof ui.go === 'function') {
    let applied = false;
    const off = bus.on('spot-loaded', ({ spot }) => {
      if (applied) return;
      if (spot && spot.id === bestSpotId) {
        applied = true;
        off();
        applySpotExtras();
      }
    });
    ui.go(bestSpotId, bestModeId);
    if (!applied && game && game.spotDef && game.spotDef.id === bestSpotId && game.modeId === bestModeId) {
      applied = true;
      off();
      applySpotExtras();
    }
    if (ui.toast) {
      ui.toast(zh
        ? `⚡ 已配齐【${sp.zh}】最佳钓组（${plan.bestRigDescZh}）并直达【${plan.bestSpotZh}】！`
        : `⚡ Auto-rigged for [${sp.en}] (${plan.bestRigDescEn}) -> [${plan.bestSpotEn}]!`);
    }
  } else if (game && typeof game.load === 'function') {
    game.load(bestSpotId, bestModeId);
    game.state = 'play';
    applySpotExtras();
  }

  return {
    ok: true,
    speciesId,
    spotId: bestSpotId,
    modeId: bestModeId,
    lineId: chosenLine.id,
    powerId: chosenPower && chosenPower.id,
    hookId: chosenHook && chosenHook.id,
    plan
  };
}

/* Pick what takes the bait. Returns a catch description before the fight. */
export function rollBite(arg = {}) {
  const { spotId, mode, bait, lure, chum = 0 } = arg;
  const hasExplicitDepth = arg.depth !== undefined && arg.depth !== null;
  const depth = hasExplicitDepth ? arg.depth : 1;
  const spot = SPOTS.find((s) => s.id === spotId) || SPOTS[1];
  // developer target: gated by ecological compatibility unless dev.forceBypassEco is explicitly set
  if (isDev && profile.devTarget && SPECIES[profile.devTarget.id] && !dev.nextKind && !dev.nextSpecies) {
    const t = profile.devTarget;
    const sp = SPECIES[t.id];
    const eco = dev.forceBypassEco
      ? { ok: true }
      : evaluateDevTargetEcology(t.id, spotId, mode, { bait, lure, depth, hasExplicitDepth });
    if (eco.ok) {
      const c = t.len ? makeFishLen(t.id, sp, t.len) : makeFish(t.id, sp, t.q != null ? t.q : rollQuality(spot));
      if (Number.isFinite(t.weightKg) && t.weightKg > 0) {
        c.weightKg = Math.round(t.weightKg * 100) / 100;
        const impliedL = Math.pow((t.weightKg * 1000) / sp.a, 1 / sp.b);
        if (Number.isFinite(impliedL) && impliedL > c.lengthCm) c.lengthCm = Math.round(impliedL * 10) / 10;
      }
      return c;
    }
    emitDevTargetMismatchThrottled(eco);
  }
  if (dev.nextKind || dev.nextSpecies) {
    const kind = dev.nextKind, id = dev.nextSpecies, q = dev.nextQ;
    dev.nextKind = null; dev.nextSpecies = null;
    if (kind === 'shiba') return makeShiba();
    if (kind === 'lurker') return { kind: 'lurker', id: 'lurker', weightKg: 400, power: 6, run: 1.2 };
    if (kind && JUNK[kind]) return makeJunk(kind);
    if (id && SPECIES[id] && dev.nextLen) { const L = dev.nextLen; dev.nextLen = null; return makeFishLen(id, SPECIES[id], L); }
    if (id && SPECIES[id]) return makeFish(id, SPECIES[id], q != null ? q : rollQuality(spot));
  }
  // junk and specials first
  if (Math.random() < spot.junk * (1 - chum * 0.6)) {
    const j = weightedPick(Object.entries(JUNK), ([, v]) => v.where[spotId] || 0);
    if (j && (j[1].where[spotId] || 0) > 0) return makeJunk(j[0]);
  }
  for (const [id, sp] of Object.entries(SPECIALS)) {
    const w = sp.where[spotId] || 0;
    if (w && Math.random() < w / 100) {
      if (id === 'shiba' && mode === 'sea') return makeShiba();
      if (id === 'lurker' && mode !== 'sea') return { kind: 'lurker', id: 'lurker', weightKg: 400, power: 6, run: 1.2 };
    }
  }
  const hook = hookFor(mode === 'raid' ? 'tai' : mode);
  const pool = Object.entries(SPECIES).filter(([, s]) => (s.where[spotId] || 0) > 0);
  // a live bait on the float rig: what hunts it by the list, and hardly anything else (the boat's
  // live rig sends its own bait down and picks its hunter itself)
  const live = mode === 'tai' ? liveBaitFor('tai') : null;
  const liveEats = live ? (BAITFISH[live] || {}).eats || null : null;
  // 串钩: a string of tiny flashers. Bait and lure do not matter; small fish do, the bait fish most
  const sabiki = !!(hook && hook.sabiki);
  const temp = waterTemp(spotId, env.season, env.hour);
  const mb = activeMealBuff();
  const mealLuck = (mb && mb.bonuses && mb.bonuses.rareWeight) || 0;
  const mealBig = (mb && mb.bonuses && mb.bonuses.bigWeight) || 0;
  const pick = weightedPick(pool, ([id, s]) => {
    // fish out of their comfortable water feed less: a cold-water trout in summer, a tilapia in winter
    let w = s.where[spotId] * activityOf(id, temp);
    const maxKg = s.a * Math.pow(s.len[1], s.b) / 1000;
    // a fish that never grows big enough to take this hook cannot be caught on it
    if (hook && maxKg < hook.min) return 0;
    if (sabiki) {
      const minKg = s.a * Math.pow(s.len[0], s.b) / 1000;
      w *= BAITFISH[id] ? 4 : minKg <= 0.3 ? 0.6 : 0.02;
      if (s.night) { const h = env.hour; w *= h >= 18.5 || h < 5.5 ? 1.5 : 0.05; }
      return w;
    }
    // 活饵: a bait fish is only taken by the fish that hunt it; the rest take it now and then
    if (liveEats) {
      let lw = w * (liveEats[id] || 0.03) * 2.2 * (chum > 0 ? 1 + chum * 0.5 * (s.rarity || 0) : 1);
      if (mealLuck > 0 && (s.rarity >= 2 || s.boss || id === 'giant')) lw *= 1 + mealLuck;
      if (mealBig > 0 && (maxKg >= 2.5 || s.power >= 1.2)) lw *= 1 + mealBig;
      return lw;
    }
    if (mode === 'tai') {
      w *= (s.bait[bait] || 0.05);
      // 调漂: bait lying on the bottom suits bottom feeders, bait hanging in the water suits the rest
      const t = profile.floatTune || { tiao: 4, diao: 2 };
      const onBottom = t.tiao - t.diao >= 2, hanging = t.diao >= t.tiao;
      const bottomFish = s.depth && s.depth[0] >= 1;
      if (onBottom) w *= bottomFish ? 1.35 : 0.75;
      else if (hanging) w *= bottomFish ? 0.7 : 1.4;
    }
    else if (mode === 'fly') w *= ((s.fly || {})[lure] || 0.02);
    else if (mode === 'ice') w *= ((s.ice || {}).jig || 0.03);
    else w *= (s.lure[lure] || 0.03);
    // squid hunt at night under the lights, and only then
    if (s.night) { const h = env.hour; const night = h >= 18.5 || h < 5.5; w *= night ? 2.6 : 0.02; }
    // kinship: rarer species come in more often (never past the water's own odds by much)
    if (luck.bonus > 0) w *= 1 + luck.bonus * (s.rarity >= 3 ? 1 : s.rarity === 2 ? 0.5 : 0.15);
    // 海神眷顾 (luck meal buff): +22%~32% on Rarity >= 2 and leviathans, stacking with kinship
    if (mealLuck > 0 && (s.rarity >= 2 || s.boss || id === 'giant')) {
      const rK = (s.boss || id === 'giant' || s.rarity >= 4) ? 1.2 : s.rarity === 3 ? 1.1 : 1.0;
      w *= 1 + mealLuck * rK;
    }
    // 腰马合一 (power meal buff): +18%+ tilt toward heavier, harder-fighting species
    if (mealBig > 0 && (maxKg >= 2.5 || s.power >= 1.2)) {
      w *= 1 + mealBig * clamp(maxKg / 8, 0.5, 1.3);
    }
    if (mode === 'sea') w *= depth >= s.depth[0] && depth <= s.depth[1] ? 1.6 : 0.25;
    if (mode === 'ice') w *= depth >= s.depth[0] - 0.5 && depth <= s.depth[1] + 1 ? 1.5 : 0.2;
    // chum brings the shoal: larger, rarer species come in more often
    if (chum > 0) w *= 1 + chum * 0.5 * (s.rarity || 0);
    // less junk on a fed swim: the fish beat the rubbish to the bait
    return w;
  });
  const [id, sp] = pick || ['crucian', SPECIES.crucian];
  // kinship and meal buffs also draw the bigger ones of a species to the bait
  const mealSizeBoost = mealBig * 0.85 + mealLuck * 0.45;
  const q = clamp(Math.round(rollQuality(spot, chum) * (1 + luck.bonus * 0.6 + mealSizeBoost)), 0, 100);
  let c = makeFish(id, sp, q);
  // the hook sorts by size: a small fish of this species cannot take a big hook, so the one
  // that does is at least big enough for it
  if (hook && c.weightKg < hook.min) {
    const Lmin = Math.pow(hook.min * 1000 / sp.a, 1 / sp.b);
    c = makeFishLen(id, sp, Math.min(sp.len[1], Lmin * (1 + Math.random() * 0.25)));
  }
  // what it was caught on, for the fish log (profile.learned)
  c.via = sabiki ? 'sabiki' : live || (mode === 'tai' ? bait : mode === 'ice' ? 'icejig' : lure);
  // the hunter took it: one bait fish is gone from the bucket (the last one ends the live bait)
  if (liveEats) {
    c.onBait = live;
    bucketTake(live);
    if (bucketCount(live) < 1) { profile.liveBait = null; save(); bus.emit('bait-out', live); }
  }
  // a sabiki in a shoal of bait fish seldom comes up with only one on it
  // (only a bait-sized one: a big crucian on the string is a catch, not bait, and so are its mates)
  if (sabiki && BAITFISH[id] && c.lengthCm <= BAITFISH[id].maxCm) c.extra = Math.random() < 0.6 ? (Math.random() < 0.4 ? 2 : 1) : 0;
  return c;
}

/* ---------- 自己中钩: a fish that hooks itself ----------
   A bite the angler does not answer is usually lost: the fish feels the hook and spits it. Now
   and then it hooks itself instead — it turns on a tight line, or swallows a live bait, or hits
   a falling lure hard. The chance per missed bite, by what the rig was doing:
     letout    the line paying out, the rig falling (the classic take on the drop)
     wait      bait sitting still (a float, a dead-stick, an ice jig at rest)
     retrieve  a lure or a jig being worked
   Hunters hit moving things hard and hook themselves far more often; bottom feeders mouth still
   bait carefully and almost never do. A live bait goes down whole (more often). */
const SELF_BASE = { letout: 0.18, wait: 0.08, retrieve: 0.14 };
const SELF_METHOD = { tai: 1, lure: 1, sea: 1.2, fly: 0.6, ice: 0.8, raid: 0 };
export function isHunter(id) {
  const s = SPECIES[id];
  if (!s) return false;
  return Object.values(s.lure || {}).some((v) => v >= 1) || Object.values(BAITFISH).some((b) => (b.eats[id] || 0) >= 1);
}
export function selfHookChance(mode, phase, c) {
  if (!c || c.kind !== 'fish' || !SPECIES[c.id]) return 0;
  const s = SPECIES[c.id];
  let p = (SELF_BASE[phase] || 0) * (SELF_METHOD[mode] ?? 1);
  const moving = phase !== 'wait';
  if (isHunter(c.id)) p *= moving ? 1.6 : 1.1;
  else if (s.depth[0] >= 0.8 || s.seafood) p *= moving ? 0.7 : 0.45;
  if (c.onBait) p *= 1.3;
  const forgive = mealHookForgive();
  if (forgive > 0) p = p * (1 + forgive) + forgive * 0.05;
  return clamp(p, 0, 0.3 * (1 + forgive));
}
/* roll it: true means the caller should hook this fish as if the angler had struck. (A pole
   left on its rest may go with the fish: gear_slimshi.restDrag answers that.) */
export function selfHook(mode, phase, c) {
  if (Math.random() >= selfHookChance(mode, phase, c)) return false;
  profile.stats.selfHooks = (profile.stats.selfHooks || 0) + 1;
  c.selfHooked = true;
  return true;
}

/* bought at the market: it goes in the log as one of the smallest, never as a best of the day */
export function recordMarket(id) {
  const sp = SPECIES[id];
  if (!sp) return null;
  const c = makeFishLen(id, sp, sp.len[0] * 1.04);
  c.market = true;
  recordCatch(c);
  return c;
}

export function formatWeightKg(kg) {
  const n = Math.max(0, Number(kg) || 0);
  return `${n >= 100 ? n.toFixed(1) : n.toFixed(2)} kg`;
}

export function formatLengthCm(cm) {
  const n = Math.max(0, Number(cm) || 0);
  return `${n.toFixed(1)} cm`;
}

/* a fish of an exact length (developer mode): quality follows from where it sits in the range */
export function makeFishLen(id, sp, lenCm) {
  const L = Math.round(clamp(lenCm, sp.len[0], sp.len[1]) * 10) / 10;
  const q = clamp(Math.round(100 * Math.pow((L - sp.len[0]) / Math.max(1e-6, sp.len[1] - sp.len[0]), 1 / 0.9)), 0, 100);
  const c = makeFish(id, sp, q);
  c.lengthCm = L;
  c.weightKg = Math.round((sp.a * Math.pow(L, sp.b)) / 1000 * 100) / 100;
  return c;
}

export function makeFish(id, sp, q) {
  const t = clamp(Math.pow(q / 100, 0.9) + (Math.random() - 0.5) * 0.08, 0, 1);
  const L = Math.round(lerp(sp.len[0], sp.len[1], t) * 10) / 10;
  const weightKg = (sp.a * Math.pow(L, sp.b)) / 1000;
  return {
    kind: 'fish', id, look: sp.look, q, lengthCm: L, weightKg: Math.round(weightKg * 100) / 100,
    rarity: sp.rarity, power: sp.power, run: sp.run, jump: sp.jump, boss: !!sp.boss,
    task: dataTag(sp.domain, q), at: Date.now()
  };
}

function makeJunk(id) {
  const j = JUNK[id];
  return { kind: 'junk', id, junk: j.kind, q: 0, weightKg: Math.round((0.1 + Math.random() * 0.5) * 100) / 100, lengthCm: 0, rarity: 0, power: 0.12, run: 0.05, jump: 0, at: Date.now() };
}

function makeShiba() {
  return { kind: 'shiba', id: 'shiba', q: null, weightKg: Math.round((9 + Math.random() * 3) * 10) / 10, lengthCm: 70, rarity: 4, power: 1.6, run: 1.0, jump: 0, fakeKg: Math.round(90 + Math.random() * 80), at: Date.now() };
}

/* Each fish carries one review card that fits its quality: good data should pass. */
function dataTag(domain, q) {
  const want = q >= 62 ? 'pass' : 'fail';
  let pool = REVIEWS.map((r, i) => ({ r, i })).filter(({ r }) => r.v === want && (r.d === domain || Math.random() < 0.35));
  if (!pool.length) pool = REVIEWS.map((r, i) => ({ r, i })).filter(({ r }) => r.v === want);
  const { i } = pool[(Math.random() * pool.length) | 0];
  return { id: 'lot_' + Math.random().toString(16).slice(2, 6), domain, review: i };
}

/* ---------- after the catch, dead-fish economy & culinary loop ---------- */

export function rawFishValue(c) {
  if (!c || (c.kind !== 'fish' && c.kind !== 'dead')) return 0;
  const sp = SPECIES[c.id];
  const rarity = c.rarity != null ? c.rarity : (sp ? sp.rarity : 0);
  const rar = [8, 14, 30, 70, 160, 400][rarity] || 10;
  const kg = Number(c.weightKg) || 0.2;
  const q = Number(c.q) || 0;
  return Math.round(economyMassKg(kg) * rar * (ECON_QUAL_BASE + q / ECON_QUAL_DIV) * 10 + q * ECON_QUAL_FLAT);
}

export function sellValue(c) {
  if (!c || (c.kind !== 'fish' && c.kind !== 'dead')) return 0;
  const base = rawFishValue(c);
  const mb = activeMealBuff();
  const coinMul = 1 + ((mb && mb.bonuses && (mb.bonuses.sellBonus || mb.bonuses.coinRate)) || 0);
  if (c.kind === 'dead' || c.dead) return Math.max(1, Math.round(base * 0.45 * coinMul));
  return Math.round(base * coinMul);
}

export function chumValue(c) {
  if (!c || (c.kind !== 'fish' && c.kind !== 'dead')) return 0;
  const base = Math.max(1, Math.round((Number(c.weightKg) || 0.2) * (0.5 + (Number(c.q) || 0) / 120)));
  // Dead fish minced into heavy scent groundbait yields +40% chum portions
  if (c.kind === 'dead' || c.dead) return Math.max(2, Math.ceil(base * 1.4));
  return base;
}

export function catchXp(c) {
  if (c.kind === 'junk') return 2;
  if (c.kind === 'shiba') return 60;
  return 10 + c.weightKg * 6 * (1 + c.rarity * 0.6) + c.q * 0.4;
}

/* Remove one dead catch from profile.dead by index or object reference. */
export function removeDeadCatch(target) {
  if (!Array.isArray(profile.dead) || !profile.dead.length) return null;
  const idx = typeof target === 'number' ? target : profile.dead.indexOf(target);
  if (idx < 0 || idx >= profile.dead.length) return null;
  const [removed] = profile.dead.splice(idx, 1);
  save();
  bus.emit('dead-changed', profile.dead);
  return removed || null;
}

/* Batch salvage-sell every dead fish in profile.dead to the fishmonger. */
export function sellDeadAll() {
  if (!Array.isArray(profile.dead) || !profile.dead.length) return { count: 0, coins: 0 };
  let count = 0, coins = 0;
  for (const c of profile.dead) {
    if (!c) continue;
    const v = sellValue({ ...c, kind: 'dead' });
    coins += v;
    count += 1;
  }
  profile.dead = [];
  if (coins > 0) profile.coins += coins;
  checkAchievements();
  save();
  bus.emit('dead-changed', profile.dead);
  return { count, coins };
}

/* Batch chop every dead fish in profile.dead into +40% heavy groundbait chum. */
export function chumDeadAll() {
  if (!Array.isArray(profile.dead) || !profile.dead.length) return { count: 0, chum: 0 };
  let count = 0, chum = 0;
  for (const c of profile.dead) {
    if (!c) continue;
    chum += chumValue({ ...c, kind: 'dead' });
    count += 1;
  }
  profile.dead = [];
  if (chum > 0) profile.chum += chum;
  checkAchievements();
  save();
  bus.emit('dead-changed', profile.dead);
  return { count, chum };
}

export function clearDead() {
  const count = Array.isArray(profile.dead) ? profile.dead.length : 0;
  profile.dead = [];
  save();
  bus.emit('dead-changed', profile.dead);
  return count;
}

/* Eat a freshly cooked dish yourself: grants 20-minute (refreshable/upgradable) angling buff,
   plus instant gourmet bounty (1.35x raw fish price for bounty school) or secret chum (power school). */
export function grantMealBuff(dishId, catchObj = null, opts = {}) {
  const spec = dishBuffOf(dishId, catchObj, opts);
  const now = Date.now();
  const cur = activeMealBuff(now);
  const baseDur = opts.durationMs || spec.durationMs || MEAL_BUFF_DURATION_MS;
  let until = now + baseDur;
  let mul = spec.mul;
  let stars = spec.stars;
  let bonuses = spec.bonuses;
  let descZh = spec.descZh;
  let descEn = spec.descEn;

  if (cur && cur.until > now) {
    const rem = cur.until - now;
    const carry = cur.kind === spec.kind ? Math.min(rem, 10 * 60 * 1000) : Math.min(Math.round(rem * 0.25), 5 * 60 * 1000);
    until = Math.min(now + 30 * 60 * 1000, now + baseDur + carry);
    if (cur.kind === spec.kind && (cur.mul || 0) > mul) {
      mul = cur.mul;
      stars = Math.max(stars, cur.stars || 4);
      bonuses = cur.bonuses || bonuses;
      descZh = cur.descZh || descZh;
      descEn = cur.descEn || descEn;
    }
  }

  profile.mealBuff = {
    kind: spec.kind,
    dishId: spec.dishId,
    titleZh: spec.titleZh,
    titleEn: spec.titleEn,
    descZh,
    descEn,
    mul,
    until,
    stars,
    icon: spec.icon,
    color: spec.color,
    bonuses
  };

  let coins = 0;
  let chum = 0;
  if (opts.grantRewards !== false) {
    if (spec.kind === 'bounty') {
      const rawVal = rawFishValue(catchObj || { kind: 'fish', weightKg: 0.5, rarity: 0, q: 50 });
      coins = Math.max(40, Math.round(rawVal * (spec.bonuses.tastingMul || 1.35)));
      profile.coins += coins;
    } else if (spec.kind === 'power') {
      chum = spec.bonuses.freeChum || 2;
      profile.chum += chum;
    }
  }

  if (catchObj && Array.isArray(profile.dead)) {
    const di = profile.dead.indexOf(catchObj);
    if (di >= 0) profile.dead.splice(di, 1);
  }
  profile.stats.cooked = (profile.stats.cooked || 0) + 1;
  addHeat(0.14);
  const xp = opts.xp != null ? opts.xp : 20;
  if (xp > 0) addXp(xp);
  else { checkAchievements(); save(); }

  const out = {
    buff: profile.mealBuff,
    kind: spec.kind,
    dishId: spec.dishId,
    coins,
    chum,
    xp,
    durationMin: Math.max(1, Math.round((until - now) / 60000))
  };
  bus.emit('meal-buff-changed', profile.mealBuff);
  bus.emit('meal-eaten', out);
  return out;
}

/* Host a courtyard banquet / share a cooked dish with friends:
   awards hospitality prestige stipend + chum + half-duration lingering aroma buff. */
export function hostBanquetReward(dishId, catchObj = null, opts = {}) {
  const halfMs = 10 * 60 * 1000;
  const spec = dishBuffOf(dishId, catchObj, { ...opts, potency: 0.6, durationMs: halfMs });
  const now = Date.now();
  const cur = activeMealBuff(now);
  const rawVal = rawFishValue(catchObj || { kind: 'fish', weightKg: 0.6, rarity: 1, q: 55 });
  const prestigeMul = (spec.kind === 'bounty' ? 1.45 : 1.22) * (spec.stars >= 5 ? 1.12 : 1.0);
  const coins = Math.max(88, Math.round(rawVal * prestigeMul));
  const chum = 1;
  const xp = spec.stars >= 5 ? 35 : 25;

  profile.coins += coins;
  profile.chum += chum;

  if (cur && cur.until > now && (cur.mul || 1) >= spec.mul) {
    cur.until = Math.min(now + 30 * 60 * 1000, cur.until + 6 * 60 * 1000);
    profile.mealBuff = cur;
  } else {
    profile.mealBuff = {
      kind: spec.kind,
      dishId: spec.dishId,
      titleZh: `${spec.titleZh}·余香`,
      titleEn: `${spec.titleEn} (Banquet)`,
      descZh: spec.descZh,
      descEn: spec.descEn,
      mul: spec.mul,
      until: now + halfMs,
      stars: spec.stars,
      icon: spec.icon,
      color: spec.color,
      bonuses: spec.bonuses,
      banquet: true
    };
  }

  if (catchObj && Array.isArray(profile.dead)) {
    const di = profile.dead.indexOf(catchObj);
    if (di >= 0) profile.dead.splice(di, 1);
  }
  profile.stats.banquets = (profile.stats.banquets || 0) + 1;
  addHeat(0.18);
  addXp(xp);

  const out = {
    buff: profile.mealBuff,
    kind: spec.kind,
    dishId: spec.dishId,
    coins,
    chum,
    xp,
    durationMin: Math.max(1, Math.round((profile.mealBuff.until - now) / 60000))
  };
  bus.emit('meal-buff-changed', profile.mealBuff);
  bus.emit('banquet-hosted', out);
  return out;
}

/* developer: every species in the fish log, with a plausible best */
export function unlockDex() {
  for (const [id, sp] of Object.entries(SPECIES)) {
    const L = sp.len[1] * 0.92, kg = Math.round((sp.a * Math.pow(L, sp.b)) / 10) / 100;
    const d = profile.dex[id] || { n: 0, best: 0, bestQ: 0 };
    d.n = Math.max(1, d.n); d.best = Math.max(d.best || 0, kg); d.bestQ = Math.max(d.bestQ || 0, 90);
    profile.dex[id] = d;
  }
  syncPetUnlocks(profile);
  checkAchievements(); save();
}

export function recordCatch(c) {
  profile.stats.catches += 1;
  if (c.kind === 'junk') profile.stats.junk += 1;
  if (c.kind === 'shiba') profile.stats.shiba += 1;
  if (c.id === 'giant') profile.stats.giant += 1;
  if (c.kind === 'fish') {
    const d = profile.dex[c.id] || { n: 0, best: 0, bestQ: 0 };
    d.n += 1; d.best = Math.max(d.best, c.weightKg); d.bestQ = Math.max(d.bestQ, c.q);
    profile.dex[c.id] = d;
  } else {
    const d = profile.dex[c.id] || { n: 0, best: 0 };
    d.n += 1;     profile.dex[c.id] = d;
  }
  const newly = syncPetUnlocks(profile);
  if (newly && newly.length) bus.emit('pet-unlocked', newly[0]);
  addXp(catchXp(c), { saveDelayMs: 420 });
}

export function applyChoice(c, choice) {
  let msg = null;
  if (choice === 'sell') { const v = sellValue(c); profile.coins += v; msg = ['soldFor', v]; }
  else if (choice === 'chum') { const n = chumValue(c); profile.chum += n; msg = ['chumGot', n]; }
  else if (choice === 'keep' || choice === 'adopt') {
    profile.aquarium.push(c);
    profile.stats.kept += 1;
    msg = ['kept'];
    if (choice === 'adopt' && c && c.kind === 'shiba') {
      ensurePets(profile);
      profile.pets.unlocked.shiba = true;
    }
  }
  else if (choice === 'release') { addXp(5); msg = ['released']; }
  if (c && (choice === 'sell' || choice === 'chum' || choice === 'discard') && Array.isArray(profile.dead)) {
    const di = profile.dead.indexOf(c);
    if (di >= 0) profile.dead.splice(di, 1);
  }
  checkAchievements();
  save();
  return msg;
}

/* ---------- reviews ---------- */

export function nextReview(prefer = null) {
  if (prefer != null) return prefer;
  const seen = new Set(profile.reviewSeen.slice(-20));
  const pool = REVIEWS.map((_, i) => i).filter((i) => !seen.has(i));
  return pool[(Math.random() * pool.length) | 0];
}

export function answerReview(index, verdict) {
  const card = REVIEWS[index];
  const right = card.v === verdict;
  profile.reviews += 1;
  profile.stats.reviews = profile.reviews;
  profile.reviewSeen.push(index);
  if (profile.reviewSeen.length > 60) profile.reviewSeen.shift();
  if (right) { profile.reviewRight += 1; profile.streak += 1; profile.chum += 1; addHeat(0.16); }
  else { profile.streak = 0; addHeat(0.04); }
  let dynamite = false;
  if (profile.reviews % 100 === 0) { profile.dynamite += 1; dynamite = true; bus.emit('dynamite'); }
  addXp(right ? 10 : 2);
  save();
  bus.emit('review-done', { right });
  return { right, card, dynamite, streak: profile.streak };
}

/* ---------- achievements ---------- */

export function checkAchievements() {
  for (const a of ACHIEVEMENTS) {
    if (!profile.achievements[a.id] && a.how(profile.stats)) {
      profile.achievements[a.id] = Date.now();
      bus.emit('achievement', a);
    }
  }
}

export function rarityOf(c) { return RARITY[c.rarity] || RARITY[0]; }

function dexHasFish(p, fishId) {
  if (!fishId || !p || !p.dex) return false;
  const d = p.dex[fishId];
  if (!d) return false;
  return (Number(d.n) || 0) > 0 || (Number(d.best) || 0) > 0;
}

export function ensurePets(p = profile) {
  if (!p) return p;
  const prev = p.pets && typeof p.pets === 'object' ? p.pets : null;
  const unlocked = { shiba: true, ...(prev && prev.unlocked && typeof prev.unlocked === 'object' ? prev.unlocked : {}) };
  unlocked.shiba = true;
  let active = prev && typeof prev.active === 'string' ? prev.active : 'shiba';
  if (!PET_COMPANIONS[active]) active = 'shiba';
  const shoreOn = !(prev && prev.shoreOn === false);
  p.pets = { unlocked, active, shoreOn };
  return p;
}

export function isShorePetOn(p = profile) {
  ensurePets(p);
  return p.pets.shoreOn !== false;
}

export function setShorePetOn(on, p = profile) {
  ensurePets(p);
  p.pets.shoreOn = !!on;
  save();
  bus.emit('pet-changed', getActivePetId(p));
  bus.emit('pet-shore-toggled', p.pets.shoreOn);
  return p.pets.shoreOn;
}

export function syncPetUnlocks(p = profile) {
  ensurePets(p);
  const newly = [];
  const mark = (id) => {
    if (!PET_COMPANIONS[id]) return;
    if (!p.pets.unlocked[id]) newly.push(id);
    p.pets.unlocked[id] = true;
  };
  mark('shiba');
  if (typeof isDev !== 'undefined' && isDev) {
    for (const id of PET_COMPANION_IDS) mark(id);
  } else {
    if (p.stats && p.stats.shiba) mark('shiba');
    if (dexHasFish(p, 'shiba')) mark('shiba');
    for (const [id, def] of Object.entries(PET_COMPANIONS)) {
      if (def.fishId && dexHasFish(p, def.fishId)) mark(id);
    }
  }
  if (!p.pets.unlocked[p.pets.active]) p.pets.active = 'shiba';
  return newly;
}

export function isPetUnlocked(id, p = profile) {
  if (!id || !PET_COMPANIONS[id]) return false;
  if (typeof isDev !== 'undefined' && isDev) return true;
  ensurePets(p);
  if (id === 'shiba') return true;
  if (p.pets.unlocked && p.pets.unlocked[id]) return true;
  const def = PET_COMPANIONS[id];
  if (def.fishId && dexHasFish(p, def.fishId)) {
    p.pets.unlocked[id] = true;
    return true;
  }
  return false;
}

export function getActivePetId(p = profile) {
  ensurePets(p);
  const id = p.pets && p.pets.active;
  return (id && PET_COMPANIONS[id] && isPetUnlocked(id, p)) ? id : 'shiba';
}

export function setActivePetId(id, p = profile) {
  ensurePets(p);
  if (!PET_COMPANIONS[id] || !isPetUnlocked(id, p)) return false;
  if (p.pets.active === id) return true;
  p.pets.active = id;
  save();
  bus.emit('pet-changed', id);
  return true;
}

export function unlockPetWithCoins(id, p = profile) {
  ensurePets(p);
  const def = PET_COMPANIONS[id];
  if (!def) return { ok: false, reason: 'unknown' };
  if (isPetUnlocked(id, p)) return { ok: true, already: true };
  const cost = Math.max(0, Number(def.coins) || 0);
  if ((Number(p.coins) || 0) < cost) return { ok: false, reason: 'poor', cost };
  p.coins = (Number(p.coins) || 0) - cost;
  p.pets.unlocked[id] = true;
  save();
  bus.emit('pet-unlocked', id);
  return { ok: true, cost };
}
