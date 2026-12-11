/* The interface: screens, HUD, catch slip, review desk, shop, aquarium, fish log,
   settings. Plain DOM over the canvas. Every number on screen comes from the profile or
   the live fight; nothing here is decoration. */

import * as THREE from 'three';
import { bus, clamp, lerp, getSharedAuxRenderer } from './core_slimshi.js';
import { tackleFor, REEL_KINDS, TEXT, SPOTS, MODES, SPECIES, JUNK, SPECIALS, RARITY, LINES, BAITS, BAITFISH, LURES, FLIES, RANKS, IDENTITIES, TOPUPS, ACHIEVEMENTS, REVIEWS } from './content_slimshi.js';
import { env } from './profile_slimshi.js';
import { conditions, spotHydrology, WEATHER_PRESETS, setWeatherPreset, getWeatherPreset } from './conditions_slimshi.js';
import { GEAR, setGear, hookFor, lineDiameter, liftKgFor, ownsRod } from './gear_slimshi.js';
import { FLOAT_SKINS } from './tackle_slimshi.js';
import { createMapArt, createTitleArt, warmMapArt } from './map_slimshi.js';
import { createMap3D, warmMap3D } from './map3d_slimshi.js';
import { COOKS } from './cook_slimshi.js';
import { dishName } from './dishes_slimshi.js';
import { createSonar } from './sonar_slimshi.js';
import { isSaltwaterFish } from './aquarium_slimshi.js';
import { buildPet, disposePetInstance } from './critters_slimshi.js';
import { openArmory } from './armory_slimshi.js';
import { openPhotoMode } from './photomode_slimshi.js';
import {
  addXp, isDev, setPlayMode, profile, save, setIdentity, spotOpen, buySpot, heatNow,
  lineFor, sellValue, chumValue, applyChoice, answerReview, nextReview, resetProfile,
  rarityOf, checkAchievements, dishBuffOf, activeMealBuff, grantMealBuff,
  hostBanquetReward, sellDeadAll, chumDeadAll, removeDeadCatch, isHandsOptedIn,
  PET_COMPANIONS, PET_COMPANION_IDS, isPetUnlocked, unlockPetWithCoins, getActivePetId, setActivePetId,
  isShorePetOn, setShorePetOn
} from './profile_slimshi.js';
import { sfx, setSound, initAudio } from './audio_slimshi.js';
import { baitBucket, openBucket, openBaitShop, openRodShop, dexBaits } from './bait_slimshi.js';
import { HINTS, URGENT, hintSteps, keyCaps } from './hints_slimshi.js';
import { createFightHud } from './fighthud_slimshi.js';
import { createCoach, COACH } from './coach_slimshi.js';
import { createHudPods } from './hudpods_slimshi.js';
import { createRail } from './rail_slimshi.js';
import { installWayfindingSlimshi } from './wayfinding_slimshi.js';
import { createLayout, rect, rectOf, gaps, centred, scanEdgeSlot, hudZoomOf, applyHudPos, pageCssZoomOf } from './layout_slimshi.js';
import { createMobileRig } from './mobile_slimshi.js';
import { createIzakaya } from './izakaya_slimshi.js';
import { applySpotSlimAccent, renderSlimAccentPicker, createSlimTour, needsUnifiedSerifTitle } from './slimui_slimshi.js';
import {
  spotCardUrl, TITLE_HERO_URL, dishCardUrl, dexCardUrl,
  achBadgeUrl, rankBadgeUrl, buffEmblemUrl, kitchenRoomUrl, dexHeaderUrl,
  GYOTAKU_PAPER_URL, RARE_FISH_KING_CREST_URL, petPortraitCardUrl,
  customTexStatus, flushCustomTexGPU
} from './customtex_slimshi.js';
import { preloadScansForSpot, scanWarmProgress } from './scan_slimshi.js';
import { showCuteSceneLoader, dismissAllSceneLoaders, isFastProbeMode } from './fishloader_slimshi.js';
import { depthBoundsForMode, getModeTargetDepth, setModeTargetDepth } from './modes_slimshi.js';
import {
  CONTROL_SCHEMES_SLIMSHI,
  CONTROL_MODE_ICON_SVG,
  createControlModeEngineSlimshi,
  controlGuideRowsSlimshi,
  controlSchemeMetaSlimshi,
  controlSchemeShortLabelSlimshi,
  normalizeControlSchemeSlimshi,
  showKeyboardCapsSlimshi
} from './inputmode_slimshi.js';
import { WEALTH_ICON_SVG, wealthClaimableCount, openWealthHub } from './wealthhub_slimshi.js';

const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
};

const ICON = {
  bait: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 15c3-5 9-6 13-3 1.5 1 2.6 2 4 1.6-.7 2.4-2.7 4-5.2 4-4.8 1-9.3-.6-11.8-2.6z"/><circle cx="7" cy="13.2" r=".6" fill="currentColor"/><path d="M11 7.5v4"/><path d="M11 7.5l2.2-1.4M11 7.5L8.8 6.1"/></svg>',
  tackle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 20 L19 5"/><path d="M19 5 l1.5 -1.5"/><circle cx="7.5" cy="16.5" r="2.2"/><path d="M15 9 v6 a2 2 0 0 0 4 0"/></svg>',
  coin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="8.5"/><path d="M9 12h6M12 8.5v7"/></svg>',
  chum: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 9c0-2 2-3 6-3s6 1 6 3l-1 10c0 1-2 2-5 2s-5-1-5-2z"/><path d="M8 6.5c1-2 7-2 8 0"/><circle cx="10" cy="13" r=".8" fill="currentColor"/><circle cx="13.5" cy="15" r=".8" fill="currentColor"/></svg>',
  boom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="9" width="11" height="9" rx="1.5" transform="rotate(-25 10 13)"/><path d="M15 7c1-2 3-3 5-2"/><path d="M20 3.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" fill="currentColor"/></svg>',
  review: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="3.5" width="14" height="17" rx="1.5"/><path d="M8.5 9h7M8.5 12.5h7M8.5 16l2 2 4-4"/></svg>',
  shop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 3v11a4 4 0 1 1-4-4"/><path d="M12 3l3 2"/></svg>',
  tank: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3.5" y="6" width="17" height="13" rx="1.5"/><path d="M3.5 10c3 1 5-1 8 0s5 1 9 0"/><path d="M9 14.5c1.5-1.5 4-1.5 5.5 0-1.5 1.5-4 1.5-5.5 0zM14.5 14.5l1.5-1v2z"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 5.5c3-1 6-1 8 1 2-2 5-2 8-1v13c-3-1-6-1-8 1-2-2-5-2-8-1z"/><path d="M12 6.5v13"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 8.5h3l1.5-2h7l1.5 2h3v10H4z"/><circle cx="12" cy="13" r="3.4"/></svg>',
  tasks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4.5h6v2H9z"/><path d="M8.5 11l1.5 1.5 3-3M8.5 16.5l1.5 1.5 3-3"/><path d="M15 11h1.5M15 16.5h1.5"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7.5 4h9v5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 6H5a2.5 2.5 0 0 0 2.8 3M16.5 6H19a2.5 2.5 0 0 1-2.8 3"/><path d="M12 13.5V17M8.5 20h7M9.5 17h5v3h-5z"/></svg>',
  arena: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 5l10 10"/><path d="M17 5L7 15"/><path d="M5.5 3.5l3 3"/><path d="M15.5 13.5l3 3"/><path d="M18.5 3.5l-3 3"/><path d="M8.5 13.5l-3 3"/></svg>',
  lantern: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3.5h6"/><path d="M10 5.5h4"/><path d="M8.2 7.5c0-1.1.9-2 2-2h3.6c1.1 0 2 .9 2 2v7.4c0 1.1-.9 2-2 2h-3.6c-1.1 0-2-.9-2-2z"/><path d="M8.6 9.5h6.8M8.6 12.2h6.8M8.6 14.9h6.8"/><path d="M12 17.1v3.4"/><path d="M10.2 20.5h3.6"/></svg>',
  float: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 2.5v6"/><path d="M12 8.5c2 0 2.6 3 2.6 5.5S13.5 19 12 19s-2.6-2.5-2.6-5S10 8.5 12 8.5z"/><path d="M12 19v3"/><path d="M3 12.5c2 1 4 1 6 0M15 12.5c2 1 4 1 6 0"/></svg>',
  map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3.5 6.5l5-2 7 2 5-2v13l-5 2-7-2-5 2z"/><path d="M8.5 4.5v13M15.5 6.5v13"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>',
  sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  heat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3c.5 3.5 5 5.5 5 10.5a5 5 0 0 1-10 0c0-2.5 1.3-3.8 2.5-5 .2 1.8 1 2.8 2 3.2C11 9 11 6 12 3z"/></svg>'
};

/* The method names as the HUD says them: short, and in one language at a time
   (the content table's English carries the Chinese term in brackets). */
const MODE_NAME = { tai: ['台钓', 'Float'], lure: ['路亚', 'Lure'], sea: ['海钓', 'Sea'], fly: ['飞蝇', 'Fly'], ice: ['冰钓', 'Ice'], raid: ['偷鱼', 'Raid'] };
const MODE_LONG_EN = { tai: 'Float fishing', lure: 'Lure fishing', sea: 'Sea jigging', fly: 'Fly fishing', ice: 'Ice fishing', raid: 'Raid' };
const modeShort = (m) => (MODE_NAME[m] || [m, m])[profile.settings.lang === 'en' ? 1 : 0];
const modeLong = (m) => (profile.settings.lang === 'en' ? MODE_LONG_EN[m] || m : (MODES[m] ? MODES[m].zh : m));
// the data a fish stands for, said as a bench on the river rather than a database field
const DOMAIN_NAME = { math: ['数学', 'Maths'], code: ['代码', 'Code'], agentic: ['智能体', 'Agents'], writing: ['写作', 'Writing'], chat: ['闲聊', 'Chat'], vision: ['视觉', 'Vision'] };

const ARRIVAL_META = {
  reservoir: {
    sealZh: '苍山碧波 · 深水巨物',
    sealEn: 'Mist Peaks · Deepwater Giants',
    kickerZh: '晨岚拂水，断崖深槽下常有重口潜行。',
    kickerEn: 'Mist hangs over reeds and drop-offs where deep fish cruise below.',
    depthZh: '断崖深水',
    depthEn: 'Deep ledges',
    flowZh: '晨雾缓浪',
    flowEn: 'Soft dawn chop',
    sceneZh: '芦岸荷影',
    sceneEn: 'Reeds and lilies',
    accent: '#5f8c7c',
    accentSoft: '#b8d7c8',
    wash: 'rgba(95, 140, 124, 0.18)',
    sealBg: 'rgba(95, 140, 124, 0.12)',
    species: ['blackcarp', 'carp', 'culter']
  },
  ditch: {
    sealZh: '野苇浅渠 · 鲫鲤连竿',
    sealEn: 'Wild Reeds · Busy Carp Water',
    kickerZh: '苇影低垂，浅渠杂口不断，快鱼与老鲫轮番贴边。',
    kickerEn: 'Under the reeds, shallow drifts bring a steady run of quick bites.',
    depthZh: '浅渠贴边',
    depthEn: 'Shallow margins',
    flowZh: '缓流回水',
    flowEn: 'Gentle backflow',
    sceneZh: '野苇泥底',
    sceneEn: 'Reeds and mud',
    accent: '#6f8f6c',
    accentSoft: '#c9dcc0',
    wash: 'rgba(111, 143, 108, 0.18)',
    sealBg: 'rgba(111, 143, 108, 0.12)',
    species: ['crucian', 'carp', 'tilapia']
  },
  villa: {
    sealZh: '曲院荷风 · 锦鲤雅集',
    sealEn: 'Lotus Court · Koi Gathering',
    kickerZh: '荷风拂廊，静水草洞旁，总有锦鳞慢慢翻身。',
    kickerEn: 'Lotus breeze and polished stillwater where koi turn near the pads.',
    depthZh: '静水草洞',
    depthEn: 'Still lotus pockets',
    flowZh: '微澜软底',
    flowEn: 'Soft, sheltered water',
    sceneZh: '曲桥荷影',
    sceneEn: 'Pavilions and lotus',
    accent: '#b77f68',
    accentSoft: '#ead1bf',
    wash: 'rgba(183, 127, 104, 0.18)',
    sealBg: 'rgba(183, 127, 104, 0.13)',
    species: ['koi', 'goldenkoi', 'carp']
  },
  surge: {
    sealZh: '浊浪深槽 · 掠食重器',
    sealEn: 'Heavy Surge · Predator Arsenal',
    kickerZh: '深槽翻涌，黑鱼与巨物贴着暗线缓缓巡塘。',
    kickerEn: 'Dark troughs and hard turns hold heavy predators on the patrol.',
    depthZh: '深槽回水',
    depthEn: 'Deep troughs',
    flowZh: '浑潮翻卷',
    flowEn: 'Rolling chop',
    sceneZh: '私塘巨影',
    sceneEn: 'Private trophy pond',
    accent: '#6f728c',
    accentSoft: '#c6cbdf',
    wash: 'rgba(111, 114, 140, 0.18)',
    sealBg: 'rgba(111, 114, 140, 0.12)',
    species: ['giant', 'blackcarp', 'bass']
  },
  stream: {
    sealZh: '枫林飞瀑 · 清溪飞蝇',
    sealEn: 'Maple Falls · Clearwater Fly',
    kickerZh: '白沫穿石，鳟鱼躲在回流后，只等一只漂来的虫。',
    kickerEn: 'Whitewater slips past stone while trout wait on the seams for insects.',
    depthZh: '清溪砾槽',
    depthEn: 'Gravel runs',
    flowZh: '急瀬回流',
    flowEn: 'Fast broken seams',
    sceneZh: '枫谷飞瀑',
    sceneEn: 'Maples and falls',
    accent: '#5e8098',
    accentSoft: '#bed8e6',
    wash: 'rgba(94, 128, 152, 0.18)',
    sealBg: 'rgba(94, 128, 152, 0.12)',
    species: ['rainbow', 'browntrout', 'char']
  },
  ice: {
    sealZh: '千里冰封 · 冰洞探鱼',
    sealEn: 'Frozen Expanse · Ice-Hole Search',
    kickerZh: '冰面静极，洞口下的冷水层里，旗鱼与红点鲑轮流试口。',
    kickerEn: 'Still ice, deep cold water, and cautious marks rising below the hole.',
    depthZh: '冰洞深潭',
    depthEn: 'Deep ice basin',
    flowZh: '低温弱流',
    flowEn: 'Slow cold drift',
    sceneZh: '雪岭寒辉',
    sceneEn: 'Snow ridge glare',
    accent: '#7c93b4',
    accentSoft: '#d8e2f2',
    wash: 'rgba(124, 147, 180, 0.18)',
    sealBg: 'rgba(124, 147, 180, 0.12)',
    species: ['perch', 'walleye', 'pike']
  },
  coast: {
    sealZh: '惊涛拍岸 · 矶钓海鲈',
    sealEn: 'Breaking Surf · Rock Bass',
    kickerZh: '白浪拍礁，海鲈伏在泡沫下，黄条鰤会从浪脊后掠过。',
    kickerEn: 'Bass hold in the whitewater while yellowtail slashes beyond the wash.',
    depthZh: '礁缝白浪',
    depthEn: 'Rock ledges',
    flowZh: '涌潮回卷',
    flowEn: 'Surge and wash',
    sceneZh: '海雾礁壁',
    sceneEn: 'Sea mist cliffs',
    accent: '#4f7f97',
    accentSoft: '#bfdceb',
    wash: 'rgba(79, 127, 151, 0.18)',
    sealBg: 'rgba(79, 127, 151, 0.12)',
    species: ['seabass', 'mackerel', 'yellowtail']
  },
  harbor: {
    sealZh: '深蓝大洋 · 蓝鳍巨枪',
    sealEn: 'Blue Current · Tuna and Spear',
    kickerZh: '黑潮起伏，蓝鳍与旗鱼在外海深层巡弋，铁板一落便见真章。',
    kickerEn: 'Offshore bluewater, tuna and marlin on the dark current edges.',
    depthZh: '外海深层',
    depthEn: 'Bluewater depths',
    flowZh: '黑潮起伏',
    flowEn: 'Open-ocean current',
    sceneZh: '远海枪影',
    sceneEn: 'Offshore spread',
    accent: '#365f88',
    accentSoft: '#a9c7e4',
    wash: 'rgba(54, 95, 136, 0.18)',
    sealBg: 'rgba(54, 95, 136, 0.13)',
    species: ['bluefin', 'marlin', 'yellowtail']
  },
  neighbor: {
    sealZh: '竹影鱼塘 · 串门江湖',
    sealEn: 'Bamboo Pond · Midnight Visit',
    kickerZh: '竹影摇晃，近岸鱼口密集，抄网与脚步都要比水声更轻。',
    kickerEn: 'Bamboo shade, tight water, and a pond where every footstep matters.',
    depthZh: '浅塘近岸',
    depthEn: 'Shallow pond edge',
    flowZh: '静水夜色',
    flowEn: 'Still night water',
    sceneZh: '竹影小院',
    sceneEn: 'Courtyard bamboo',
    accent: '#6b8f7a',
    accentSoft: '#d4e5d7',
    wash: 'rgba(107, 143, 122, 0.18)',
    sealBg: 'rgba(107, 143, 122, 0.12)',
    species: ['koi', 'carp', 'crucian']
  }
};

const put = (el, ...kids) => { for (const k of kids.flat()) if (k != null && k !== false && k !== 0 && k !== '') el.append(k); return el; };

export function createUI(game, engine) {
  const root = document.getElementById('ui');
  const T = () => TEXT[profile.settings.lang] || TEXT.zh;
  const L = (o, zh = 'zh', en = 'en') => (profile.settings.lang === 'en' ? o[en] : o[zh]);
  const fmt = (n) => Math.round(n).toLocaleString(profile.settings.lang === 'en' ? 'en-US' : 'zh-CN');
  const ui = { screen: null, modalOpen: false };
  const controlMode = createControlModeEngineSlimshi({ game, profile });
  ui.controlMode = controlMode;
  game.controlMode = controlMode;
  let openControlModeModal = () => {};

  /* ---------- fish thumbnails: static artwork or lightweight SVG fallback ---------- */
  const thumbs = new Map();
  const thumbLoads = new Map();
  const lookToSpecies = new Map();
  const thumbWarmState = { key: '', total: 0, done: 0, ready: true };
  for (const [id, sp] of Object.entries(SPECIES)) if (sp && sp.look && !lookToSpecies.has(sp.look)) lookToSpecies.set(sp.look, id);

  function thumbHue(look) {
    let h = 0;
    for (let i = 0; i < look.length; i++) h = ((h * 33) ^ look.charCodeAt(i)) >>> 0;
    return h % 360;
  }

  function fallbackThumbUrl(look, speciesId) {
    const hue = thumbHue(look || 'fish');
    const label = String(speciesId || look || 'fish').replace(/[^a-z0-9_-]/gi, ' ').trim().toUpperCase() || 'FISH';
    const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 264 120">
  <defs>
    <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0%" stop-color="hsla(${hue},72%,18%,0.16)"/>
      <stop offset="100%" stop-color="hsla(${(hue + 36) % 360},82%,56%,0.10)"/>
    </linearGradient>
    <linearGradient id="fish" x1="0" x2="1" y1="0.5" y2="0.5">
      <stop offset="0%" stop-color="hsl(${(hue + 12) % 360},78%,72%)"/>
      <stop offset="100%" stop-color="hsl(${(hue + 74) % 360},88%,60%)"/>
    </linearGradient>
  </defs>
  <rect width="264" height="120" rx="18" fill="url(#bg)"/>
  <g transform="translate(0 60)">
    <path d="M37 0c17-17 37-27 70-32 31-4 82 0 118 16l25-19 0 70-25-18c-35 16-87 20-118 16-33-5-53-15-70-33z"
      fill="url(#fish)" stroke="rgba(255,255,255,0.26)" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M86-10c28-11 60-13 90-7" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="4" stroke-linecap="round"/>
    <path d="M104 0c34 8 61 11 92 8" fill="none" stroke="rgba(12,28,44,0.16)" stroke-width="3" stroke-linecap="round"/>
    <path d="M123-30l18 13-27 8z" fill="rgba(255,255,255,0.24)"/>
    <path d="M117 28l20-13-29-8z" fill="rgba(12,28,44,0.16)"/>
    <circle cx="87" cy="-7" r="5.6" fill="#162233"/>
    <circle cx="89" cy="-9" r="1.8" fill="#f3f6fb"/>
  </g>
  <text x="132" y="106" text-anchor="middle" fill="rgba(245,242,234,0.86)" font-family="'Inter', 'Noto Serif SC', 'Songti SC', 'PingFang SC', 'Microsoft YaHei', serif" font-size="12" font-weight="700" letter-spacing="1.2">${escSvg(label)}</text>
</svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  function thumbUrl(look) {
    if (thumbs.has(look)) return thumbs.get(look);
    const speciesId = lookToSpecies.get(look) || null;
    const art = speciesId ? dexCardUrl(speciesId) : '';
    const url = art || fallbackThumbUrl(look, speciesId);
    thumbs.set(look, url);
    return url;
  }

  function preloadThumb(url) {
    if (thumbLoads.has(url)) return thumbLoads.get(url);
    const p = new Promise((resolve) => {
      const img = new Image();
      let done = false;
      const finish = () => { if (done) return; done = true; resolve(url); };
      img.onload = finish;
      img.onerror = finish;
      img.src = url;
      if (img.decode) img.decode().then(finish).catch(() => {});
    });
    thumbLoads.set(url, p);
    return p;
  }

  function thumbLooksForSpot(spotId) {
    const looks = new Set();
    for (const sp of Object.values(SPECIES)) if (sp && sp.look && sp.where && (sp.where[spotId] || 0) > 0) looks.add(sp.look);
    if (SPECIALS.shiba && SPECIALS.shiba.where && SPECIALS.shiba.where[spotId]) looks.add('bluefin');
    if (SPECIALS.lurker && SPECIALS.lurker.where && SPECIALS.lurker.where[spotId]) looks.add('giant');
    if (spotId === 'harbor' || spotId === 'coast') {
      for (const [id, bf] of Object.entries(BAITFISH)) {
        if ((bf.water === 'sea' || bf.water === 'both') && SPECIES[id] && SPECIES[id].look) looks.add(SPECIES[id].look);
      }
      for (const c of profile.aquarium || []) {
        const sp = c && SPECIES[c.id];
        if (sp && sp.where && (sp.where.harbor || sp.where.coast)) looks.add(sp.look);
      }
    }
    if (spotId === 'neighbor') {
      const aq = (game.spot && game.spot.fishes) || profile.aquarium || [];
      for (const c of aq) if (c && SPECIES[c.id]) looks.add(SPECIES[c.id].look);
      looks.add('crucian');
      looks.add('carp');
    }
    if (profile.liveBait && SPECIES[profile.liveBait]) looks.add(SPECIES[profile.liveBait].look);
    if (profile.devTarget && SPECIES[profile.devTarget.id]) looks.add(SPECIES[profile.devTarget.id].look);
    return [...looks];
  }

  function primeThumbs(looks, key = '') {
    const uniq = [...new Set((looks || []).filter(Boolean))];
    thumbWarmState.key = key || uniq.join('|');
    thumbWarmState.total = uniq.length;
    thumbWarmState.done = 0;
    thumbWarmState.ready = uniq.length === 0;
    if (!uniq.length) return;
    const token = thumbWarmState.key;
    uniq.forEach((look) => {
      preloadThumb(thumbUrl(look)).finally(() => {
        if (thumbWarmState.key !== token) return;
        thumbWarmState.done = Math.min(thumbWarmState.total, thumbWarmState.done + 1);
        thumbWarmState.ready = thumbWarmState.done >= thumbWarmState.total;
      });
    });
  }

  function thumb(look) {
    return thumbUrl(look);
  }
  ui.primeSpotThumbs = (spotId) => primeThumbs(thumbLooksForSpot(spotId), `spot:${spotId}`);
  ui.thumbsReady = () => !!thumbWarmState.ready;
  ui.thumbWarmState = thumbWarmState;

  /* ---------- Real + Continuous Asymptotic Progress Engine ----------
     Combines genuine weighted asset/shader telemetry (`realPct`) with an asymptotic
     stage ceiling (`stageCapPct`) and gentle minimum velocity (~1.8%/s below 98.5%)
     so progress bars NEVER jump backward, NEVER stall mid-download/compile, and glide at 60fps. */
  function createAsymptoticProgress(initialPct = 10) {
    let shownPct = clamp(Number(initialPct) || 0, 0, 99.4);
    let hwmPct = shownPct;
    return {
      get value() { return hwmPct; },
      step(dtSec, realPct, stageCapPct = 0, { sprint = false } = {}) {
        const dt = clamp(Number.isFinite(dtSec) ? dtSec : 1 / 60, 0.001, 0.08);
        const targetReal = clamp(Number(realPct) || 0, 0, 100);
        if (targetReal > shownPct) {
          const chaseRate = sprint ? 22 : 9.5;
          shownPct += (targetReal - shownPct) * Math.min(1, dt * chaseRate);
        }
        const cap = Math.min(99.2, Math.max(targetReal + 12, Number(stageCapPct) || 0));
        if (shownPct < cap) {
          const asym = (cap - shownPct) * Math.min(1, dt * 0.85);
          const minVel = shownPct < 98.5 ? Math.min(cap - shownPct, dt * 1.85) : 0;
          shownPct += Math.max(asym, minVel);
        } else if (shownPct < 98.5) {
          shownPct = Math.min(98.5, shownPct + dt * 1.85);
        }
        hwmPct = clamp(Math.max(hwmPct, shownPct), 0, sprint ? 99.8 : 99.2);
        shownPct = hwmPct;
        return hwmPct;
      },
      finish() {
        shownPct = 100;
        hwmPct = 100;
        return 100;
      }
    };
  }

  /* ---------- boot ----------
     Hands off seamlessly from boot_stub_slimshi.js (`window.__fidaBootProgress`) and runs
     at 60fps until the first WebGL sky/water frames settle and #title opens. */
  const bootZh = profile.settings.lang !== 'en';
  const handoffFrac = clamp(Number(typeof window !== 'undefined' && window.__fidaBootProgress) || 0.62, 0.08, 0.88);
  const bootProg = createAsymptoticProgress(handoffFrac * 100);
  let bootRealTargetPct = Math.max(bootProg.value, 76);
  let bootStageCapPct = 92;
  let bootCopyZh = '正在展开水墨卷轴…';
  let bootCopyEn = 'Opening Song-ink title scroll…';
  let bootExited = false;

  const bootPct = h('b', {}, `${Math.round(bootProg.value)}%`);
  const bootSub = h('span', {}, bootZh ? bootCopyZh : bootCopyEn);
  const bootBarFill = h('i', { style: { width: `${bootProg.value.toFixed(2)}%`, transition: 'none' } });
  const bootBar = h('div', {
    class: 'bar',
    role: 'progressbar',
    'aria-valuemin': 0,
    'aria-valuemax': 100,
    'aria-valuenow': Math.round(bootProg.value)
  }, bootBarFill);
  const boot = h('div', { id: 'boot' },
    h('div', { class: 'boot-bg', style: { backgroundImage: `url("${TITLE_HERO_URL}")` } }),
    h('div', { class: 'in' },
      h('div', { class: 'boot-seal', 'aria-hidden': 'true' }, '钓'),
      h('div', { class: 'mark' }, h('span', { class: 'fida' }, 'Fida'), bootZh ? ' 钓场' : ' Waters'),
      h('div', { class: 'boot-kicker' }, bootZh ? '第一人称写实垂钓 · 鲜鱼料理 · 鱼塘江湖' : 'FIRST-PERSON REALISTIC ANGLING & CULINARY'),
      bootBar,
      h('div', { class: 'sub' }, bootSub, bootPct),
      h('div', { class: 'tip' }, bootZh ? '垂钓要诀：台钓盯漂看顿口与黑漂；大物发力出线时稳住角度，待其翻白再下抄网。' : 'Tip: strike on a sharp sink or lift of the float; let trophy runs peel drag before netting.')));
  const clearBootStub = () => {
    document.querySelectorAll('[data-boot-stub-slimshi]').forEach((el) => el.remove());
  };
  document.body.append(boot);
  if (typeof window !== 'undefined' && typeof window.initJumpingFishLoaders === 'function') {
    try { window.initJumpingFishLoaders(); } catch (_) { /* ignore */ }
  }
  clearBootStub();

  function applyBootVisuals(pct) {
    const rounded = Math.round(pct);
    bootBarFill.style.width = `${pct.toFixed(2)}%`;
    bootBar.setAttribute('aria-valuenow', String(rounded));
    const pctStr = `${rounded}%`;
    if (bootPct.textContent !== pctStr) bootPct.textContent = pctStr;
    const nextSub = bootZh ? bootCopyZh : bootCopyEn;
    if (bootSub.textContent !== nextSub) bootSub.textContent = nextSub;
    if (typeof window !== 'undefined') {
      window.__fidaBootProgress = Math.max(Number(window.__fidaBootProgress) || 0, pct / 100);
    }
    const ctrl = bootBar.__fishloaderController;
    if (ctrl) {
      ctrl.setProgress(pct / 100);
      ctrl.setLabel(bootCopyZh, bootCopyEn);
    }
  }
  applyBootVisuals(bootProg.value);

  const bootSet = (v, zh, en) => {
    const nextPct = clamp((Number(v) || 0) * 100, 0, 100);
    if (nextPct >= bootRealTargetPct - 1) {
      bootRealTargetPct = Math.max(bootRealTargetPct, nextPct);
      bootStageCapPct = Math.max(bootStageCapPct, Math.min(99.2, bootRealTargetPct + 10));
      if (zh) {
        bootCopyZh = zh;
        bootCopyEn = en || zh;
      }
    }
  };
  ui.bootProgress = (v) => {
    const frac = clamp(Number(v) || 0, 0, 1);
    bootRealTargetPct = Math.max(bootRealTargetPct, 60 + frac * 18);
  };
  ui.bootDetail = (v, zh, en) => bootSet(v, zh, en);
  ui.hideBoot = () => {
    bootExited = true;
    clearBootStub();
    document.querySelectorAll('[data-boot-skip-slimshi]').forEach((el) => el.remove());
    bootCopyZh = '满帧稳态校验通过，欢迎垂钓！';
    bootCopyEn = 'Pipeline warm & ready!';
    applyBootVisuals(bootProg.finish());
    const ctrl = bootBar.__fishloaderController;
    if (ctrl && ctrl.finish) ctrl.finish(bootCopyZh, bootCopyEn);
    boot.classList.add('gone');
    setTimeout(() => boot.remove(), 900);
  };

  let lastBootRaf = performance.now();
  const tickBootLoop = (now) => {
    if (bootExited || !boot.isConnected || boot.classList.contains('gone')) return;
    const dt = (now - lastBootRaf) / 1000;
    lastBootRaf = now;
    const pct = bootProg.step(dt, bootRealTargetPct, bootStageCapPct);
    applyBootVisuals(pct);
    requestAnimationFrame(tickBootLoop);
  };
  requestAnimationFrame(tickBootLoop);
  let bootFramed = false;
  const bootFrame = () => {
    if (bootFramed || bootExited || !boot.isConnected || boot.classList.contains('gone')) return;
    bootFramed = true;
    bootSet(0.91, '点亮水面 · 正在展开水墨卷轴…', 'Lighting the water & opening title scroll…');
  };

  /* ---------- screens ---------- */
  function setScreen(el) {
    clearBootStub();
    if (ui.screen) ui.screen.remove();
    ui.screen = el;
    if (el) root.append(el);
    hud.classList.toggle('dim', !!el);
    game.uiBlock = !!el || ui.modalOpen;
  }

  function switchPlayMode(wantDev) {
    initAudio();
    sfx.click();
    setPlayMode(wantDev, { live: true });
    renderAll();
    if (ui.screen && ui.screen.id === 'title') ui.title();
  }
  ui.switchPlayMode = switchPlayMode;

  /* Opening title stage: left column showcases the calligraphic brand & live 3D water;
     right column houses the Xuan-paper angler portal (mode switch, account login/pass, & entry). */
  function arrivalMetaFor(spotId) {
    return ARRIVAL_META[spotId] || ARRIVAL_META.reservoir;
  }

  function arrivalChip(label, value) {
    return h('div', { class: 'curtain-chip' },
      h('small', { class: 'curtain-chip-label' }, label),
      h('strong', { class: 'curtain-chip-value' }, value));
  }

  function arrivalSpeciesThumb(speciesId) {
    const sp = SPECIES[speciesId];
    const name = sp ? L(sp) : speciesId;
    const src = dexCardUrl(speciesId) || fallbackThumbUrl(sp && sp.look ? sp.look : speciesId, speciesId);
    return h('figure', { class: 'curtain-species', title: name },
      h('div', { class: 'curtain-species-ring' },
        h('img', { src, alt: name, loading: 'eager', decoding: 'async' })),
      h('figcaption', { class: 'curtain-species-name' }, name));
  }

  function curtainWarmDescriptor(zh, { sceneBuilt, scanProg, ct, st, tw, sweepIdx = 0, sweepTotal = 5 }) {
    if (!sceneBuilt) {
      return {
        headZh: '地形与水体光影',
        headEn: 'Terrain & Water Optics',
        detail: zh ? '正在构建钓场地形与水体光影…' : 'Building spot terrain & water optics…'
      };
    }
    if (scanProg && !scanProg.ready && scanProg.total > 0) {
      return {
        headZh: '3D 岸景模型预载',
        headEn: '3D Shore Scan Stream',
        detail: zh
          ? `正在载入本水域 3D 岸景与礁石 (${scanProg.done}/${scanProg.total})…`
          : `Loading 3D shore & rock scans (${scanProg.done}/${scanProg.total})…`
      };
    }
    if (ct && !ct.ready) {
      return {
        headZh: '高清场景画卷材质',
        headEn: 'HD Scene Texture Decode',
        detail: zh
          ? `正在解码高清场景材质 (${ct.done}/${Math.max(1, ct.total)})…`
          : `Decoding high-res scene textures (${ct.done}/${Math.max(1, ct.total)})…`
      };
    }
    if (st && !st.ready) {
      const done = st.looksDone || 0;
      const total = Math.max(1, st.looksTotal || 1);
      switch (st.stage) {
        case 'looks':
        case 'wait-scans':
          return {
            headZh: '水域鱼群归拢',
            headEn: 'Spot Species Assembly',
            detail: zh
              ? `正在归拢本水域招牌鱼群 (${done}/${total})…`
              : `Gathering spot species set (${done}/${total})…`
          };
        case 'wait-customtex':
          return {
            headZh: '高清场景画卷材质',
            headEn: 'HD Scene Texture Decode',
            detail: zh
              ? '正在等待场景画卷材质全部入列…'
              : 'Waiting for bespoke scene textures to settle…'
          };
        case 'compile-main':
        case 'waiting-main':
          return {
            headZh: '鱼模与水影着色器',
            headEn: 'Water & Fish GPU Shaders',
            detail: zh
              ? `正在预编译水体光影与鱼模骨架 (${done}/${total})…`
              : `Compiling water, light, and fish rigs (${done}/${total})…`
          };
        case 'compile-reveal':
        case 'waiting-reveal':
          return {
            headZh: '展台与卷轴光影',
            headEn: 'Reveal Studio Lighting',
            detail: zh
              ? '正在烘焙入境卷轴与称重展台光影…'
              : 'Baking arrival-card and reveal lighting…'
          };
        case 'live-bake': {
          const bDone = st.bakeDone || 0;
          const bTot = Math.max(1, st.bakeTotal || 1);
          return {
            headZh: '实景光影预烘焙',
            headEn: 'Live Viewport Pre-Bake',
            detail: zh
              ? `正在执行实景光影预烘焙 (${bDone}/${bTot})…`
              : `Pre-baking live viewport passes (${bDone}/${bTot})…`
          };
        }
        default:
          return {
            headZh: '鱼群着色器预编译',
            headEn: 'Species Shader Warmup',
            detail: zh
              ? `正在预编译本水域鱼群 (${done}/${total})…`
              : `Pre-compiling spot species (${done}/${total})…`
          };
      }
    }
    if (tw && !tw.ready && tw.total > 0) {
      return {
        headZh: '丹青鱼章预载',
        headEn: 'Fish Portrait Seals',
        detail: zh
          ? `正在预载鱼类圆章头像 (${tw.done}/${Math.max(1, tw.total)})…`
          : `Preloading fish portrait seals (${tw.done}/${Math.max(1, tw.total)})…`
      };
    }
    return {
      headZh: '环视光影稳帧校验',
      headEn: '360° Frame Verification',
      detail: zh
        ? `正在执行 360° 环视稳帧采样 (${Math.min(sweepIdx, sweepTotal)}/${sweepTotal})…`
        : `Sampling 360° viewport stability (${Math.min(sweepIdx, sweepTotal)}/${sweepTotal})…`
    };
  }

  function buildArrivalCurtain(spotId, mode, onSkip) {
    const sp = SPOTS.find((it) => it.id === spotId) || SPOTS[1];
    const meta = arrivalMetaFor(spotId);
    const zh = profile.settings.lang !== 'en';
    const barFill = h('i', { style: { width: '12.00%', transition: 'none' } });
    const barWrap = h('div', {
      class: 'curtain-bar',
      role: 'progressbar',
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      'aria-valuenow': 12
    }, barFill);
    const subTxt = h('small', { class: 'curtain-sub' }, zh ? '正在构建钓场地形与水体光影…' : 'Building spot terrain & water optics…');
    const pctTxt = h('b', { class: 'curtain-pct' }, '12%');
    const skipBtn = h('button', {
      type: 'button',
      class: 'curtain-skip',
      disabled: true,
      onclick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (onSkip) onSkip();
      }
    }, zh ? '直接进钓位 ›' : 'Step right in ›');
    const title = zh ? sp.zh : sp.en;
    const kicker = zh ? meta.kickerZh : meta.kickerEn;
    const seal = zh ? meta.sealZh : meta.sealEn;
    curtain.innerHTML = '';
    curtain.style.setProperty('--curtain-accent', meta.accent);
    curtain.style.setProperty('--curtain-accent-soft', meta.accentSoft);
    curtain.style.setProperty('--curtain-wash', meta.wash);
    curtain.style.setProperty('--curtain-seal-bg', meta.sealBg);
    curtain.append(h('div', { class: 'cn curtain-card' },
      h('div', { class: 'curtain-art-frame' },
        h('img', { class: 'curtain-art', src: spotCardUrl(spotId), alt: title, loading: 'eager', decoding: 'async' }),
        h('div', { class: 'curtain-wash', 'aria-hidden': 'true' }),
        h('div', { class: 'curtain-overline' }, zh ? '水情速览' : 'Water Brief'),
        h('div', { class: 'curtain-stamp' }, seal)),
      h('div', { class: 'curtain-body' },
        h('div', { class: 'curtain-heading' },
          h('div', { class: 'curtain-titleblock' },
            h('h2', { class: 'curtain-title' }, title),
            h('p', { class: 'curtain-kicker' }, kicker)),
          h('div', { class: 'curtain-method' }, MODES[mode] ? modeLong(mode) : '')),
        h('div', { class: 'curtain-chiprow' }, [
          arrivalChip(zh ? '钓法' : 'Method', MODES[mode] ? modeLong(mode) : ''),
          arrivalChip(zh ? '水深' : 'Depth', zh ? meta.depthZh : meta.depthEn),
          arrivalChip(zh ? '流态' : 'Flow', zh ? meta.flowZh : meta.flowEn),
          arrivalChip(zh ? '风物' : 'Mood', zh ? meta.sceneZh : meta.sceneEn)
        ]),
        h('div', { class: 'curtain-species-row' },
          h('div', { class: 'curtain-species-head' },
            h('strong', { class: 'curtain-section-title' }, zh ? '常驻目标鱼' : 'Target species'),
            h('span', { class: 'curtain-section-sub' }, zh ? '这片水里常碰上的好鱼' : 'Common prized catches here')),
          h('div', { class: 'curtain-species-list' }, meta.species.map((speciesId) => arrivalSpeciesThumb(speciesId)))),
        h('div', { class: 'curtain-progress' },
          barWrap,
          h('div', { class: 'curtain-progress-meta' },
            subTxt,
            h('div', { class: 'curtain-progress-right' }, pctTxt, skipBtn))))));
    curtain.classList.add('on');
    if (typeof window !== 'undefined' && typeof window.initJumpingFishLoaders === 'function') {
      try { window.initJumpingFishLoaders(); } catch (_) { /* ignore */ }
    }
    return { barWrap, barFill, subTxt, pctTxt, skipBtn, zh };
  }

  function enterDefaultSpotFromTitle() {
    const spotId = profile.lastSpot || 'reservoir';
    const spotDef = SPOTS.find((s) => s.id === spotId) || SPOTS[1];
    if (!spotOpen(spotDef)) { ui.map(); return; }
    const mode = spotDef.modes.includes(profile.lastMode) ? profile.lastMode : spotDef.modes[0];
    const alreadyLoaded = !!(game.spotDef && game.spotDef.id === spotDef.id && game.modeId === mode && game.state === 'idle');
    ui.go(spotDef.id, mode, { reuseLoaded: alreadyLoaded });
  }

  ui.enterFromTitle = () => { initAudio(); sfx.click(); profile.identity ? enterDefaultSpotFromTitle() : ui.identity(); };

  function openCadpaModal() {
    modal((paper) => {
      paper.id = 'cadpa-age-modal-slimshi';
      const zh = zhNow();
      paper.append(
        h('p', { class: 'legal-kicker-slimshi' }, 'CADPA · 12+'),
        h('h2', {}, zh ? '12+ 适龄提示' : '12+ Age Guidance'),
        h('p', { class: 'note' }, zh
          ? 'Fida 钓场是绿色休闲垂钓模拟：无血腥、无赌博、无随机开箱。请合理安排游戏时间，理性消费。'
          : 'Fida Waters is a green leisure angling simulation: no blood, no gambling, no lootboxes. Take breaks and spend only what you choose.'),
        h('ul', { class: 'cadpa-list-slimshi' },
          h('li', {}, zh ? '内容：模拟钓鱼、庭院鱼塘、图鉴与料理，不含暴力或恐怖。' : 'Content: simulated angling, courtyard ponds, fish log and cooking — no gore or horror.'),
          h('li', {}, zh ? '消费：精品馆展示确定权益与定价；铜钱与物品不可兑现实金。' : 'Spend: boutique SKUs are listed up front; coins and items never cash out.'),
          h('li', {}, zh ? '时间：建议每小时起身活动，未满 14 岁请在监护人陪同下游玩。' : 'Time: stretch each hour; under-14s should play with a guardian.'),
          h('li', {}, zh ? '国内小游戏通道将接入实名防沉迷；海外对应 PEGI-12 休闲分级。' : 'Mainland mini-game builds use real-name anti-addiction; overseas rating is PEGI-12 leisure.')
        ),
        h('div', { class: 'legal-foot-slimshi' },
          h('a', { class: 'legal-chip-slimshi', href: './privacy_slimshi.html', target: '_blank', rel: 'noopener' }, zh ? '隐私政策' : 'Privacy'),
          h('a', { class: 'legal-chip-slimshi', href: './terms_slimshi.html', target: '_blank', rel: 'noopener' }, zh ? '用户协议' : 'Terms'),
          h('a', { class: 'legal-chip-slimshi', href: './refund_slimshi.html', target: '_blank', rel: 'noopener' }, zh ? '退款说明' : 'Refunds')
        )
      );
    });
  }

  function openLegalSheet() {
    modal((paper) => {
      paper.id = 'legal-sheet-slimshi';
      const zh = zhNow();
      paper.append(
        h('p', { class: 'legal-kicker-slimshi' }, zh ? '协议与隐私' : 'Terms & Privacy'),
        h('h2', {}, zh ? '合规说明' : 'Compliance'),
        h('p', { class: 'note' }, zh
          ? '以下页面可在无登录墙下阅读，供渠道审核与玩家查阅。'
          : 'These pages are public — for store reviewers and players, with no login wall.'),
        h('div', { class: 'legal-foot-slimshi legal-foot-stack-slimshi' },
          h('a', { class: 'btn', href: './privacy_slimshi.html', target: '_blank', rel: 'noopener' }, zh ? '隐私政策 Privacy' : 'Privacy Policy'),
          h('a', { class: 'btn', href: './terms_slimshi.html', target: '_blank', rel: 'noopener' }, zh ? '用户协议 Terms' : 'Terms of Use'),
          h('a', { class: 'btn', href: './refund_slimshi.html', target: '_blank', rel: 'noopener' }, zh ? '退款说明 Refunds' : 'Refund Policy'),
          h('button', { type: 'button', class: 'btn seal', 'data-cadpa-open': '1', onclick: () => { sfx.click(); openCadpaModal(); } }, zh ? '12+ 适龄提示 CADPA' : '12+ CADPA Guide')
        )
      );
    });
  }

  function legalBar({ compact = false, id = '' } = {}) {
    const zh = zhNow();
    if (compact) {
      return h('nav', { class: 'legal-foot-slimshi title-legal-slimshi', id: id || 'title-legal-slimshi', 'aria-label': zh ? '适龄与协议' : 'Age and terms' },
        h('button', {
          type: 'button',
          class: 'legal-chip-slimshi cadpa',
          id: 'title-cadpa-slimshi',
          'data-cadpa-open': '1',
          onclick: () => { sfx.click(); openCadpaModal(); }
        }, zh ? '12+ 适龄提示' : '12+ Age'),
        h('button', {
          type: 'button',
          class: 'legal-chip-slimshi',
          id: 'title-legal-trigger-slimshi',
          onclick: () => { sfx.click(); openLegalSheet(); }
        }, zh ? '协议与隐私' : 'Terms & Privacy')
      );
    }
    return h('nav', { class: 'legal-foot-slimshi', id: id || undefined, 'aria-label': zh ? '合规与适龄' : 'Compliance' },
      h('a', { class: 'legal-chip-slimshi', href: './privacy_slimshi.html', target: '_blank', rel: 'noopener' }, zh ? '隐私政策' : 'Privacy'),
      h('a', { class: 'legal-chip-slimshi', href: './terms_slimshi.html', target: '_blank', rel: 'noopener' }, zh ? '用户协议' : 'Terms'),
      h('a', { class: 'legal-chip-slimshi', href: './refund_slimshi.html', target: '_blank', rel: 'noopener' }, zh ? '退款说明' : 'Refunds'),
      h('button', { type: 'button', class: 'legal-chip-slimshi cadpa', 'data-cadpa-open': '1', onclick: () => { sfx.click(); openCadpaModal(); } }, zh ? '适龄提示 CADPA 12+' : 'CADPA 12+')
    );
  }
  ui.openCadpaModal = openCadpaModal;

  ui.title = () => {
    game.state = 'idle';
    const t = T();
    const zh = profile.settings.lang !== 'en';
    const portalBody = h('div', { id: 'title-auth', class: 'title-auth' });
    const portalFallback = h('div', { class: 'tp-fallback' },
      h('button', { class: 'btn seal tp-cta', onclick: () => ui.enterFromTitle() }, profile.identity ? t.continue : t.start));
    portalBody.append(portalFallback);

    const modeBar = h('div', { class: 'tp-modebar' },
      h('div', { class: 'tp-modeseg', role: 'tablist', 'aria-label': zh ? '游戏模式' : 'Play mode' },
        h('button', { class: !isDev ? 'on' : '', role: 'tab', 'aria-selected': !isDev ? 'true' : 'false', onclick: () => { if (isDev) switchPlayMode(false); } }, zh ? '玩家模式' : 'Player'),
        h('button', { class: isDev ? 'on' : '', role: 'tab', 'aria-selected': isDev ? 'true' : 'false', onclick: () => { if (!isDev) switchPlayMode(true); } }, zh ? '开发者模式' : 'Developer')),
      h('div', { class: `tp-modenote ${isDev ? 'dev' : ''}` },
        isDev
          ? (zh ? '全水域与渔具已解锁 · 图鉴点鱼指定下一口 · F2 调试台' : 'All waters & gear unlocked · Pick next catch in Fish Log · F2 tools')
          : (zh ? '从浅水起步攒装备 · 云端存档 · 鱼王榜与好友鱼塘' : 'Unlock waters & gear · Cloud save · Boards & friend ponds')));

    const portal = h('div', { class: 'paper title-portal' },
      modeBar,
      portalBody
    );

    const pills = zh
      ? ['9 处钓场', '5 种钓法', '13 道鱼鲜菜谱', '庭院鱼塘 · 串门']
      : ['9 Waters', '5 Methods', '13 Fish Dishes', 'Courtyard Ponds'];

    const el = h('div', { class: 'screen', id: 'title' },
      !game.spot && h('div', { class: 'title-hero-bg', style: { backgroundImage: `url("${TITLE_HERO_URL}")` }, 'aria-hidden': 'true' }),
      h('div', { class: 'lang title-topbar' },
        h('button', { class: 'btn ghost top-pill', onclick: () => { initAudio(); sfx.click(); ui.closeModals && ui.closeModals(); ui.izakaya && ui.izakaya.openTrial(); } },
          h('span', { class: 'ico', html: ICON.lantern }), zh ? '🏮 深夜渔庄' : '🏮 Night Bistro'),
        h('button', { class: 'btn ghost top-pill', onclick: () => { initAudio(); sfx.click(); ui.openArena && ui.openArena(); } },
          h('span', { class: 'ico', html: ICON.arena }), zh ? '⚔️ 竞技房' : '⚔️ Arena'),
        h('button', { class: 'btn ghost top-pill', onclick: () => { initAudio(); sfx.click(); openControlModeModal(); } },
          h('span', { class: 'ico', html: CONTROL_MODE_ICON_SVG }), zh ? `🎮 ${controlModeBadge()}` : `🎮 ${controlModeBadge()}`),
        h('button', { class: 'btn ghost top-pill', onclick: () => { initAudio(); sfx.click(); ui.settings(); } },
          h('span', { class: 'ico', html: ICON.gear }), t.actions.settings),
        h('button', { class: 'btn ghost top-pill', onclick: () => { sfx.click(); profile.settings.lang = zh ? 'en' : 'zh'; save(); renderAll(); ui.title(); } }, zh ? 'English' : '中文')),
      h('div', { class: 'title-stage' },
        h('div', { class: 'title-brand' },
          createTitleArt({ lang: profile.settings.lang }).el,
          h('div', { class: 'title-pills' }, pills.map((p) => h('span', { class: 'tpill' }, p)))),
        portal
      ),
      legalBar({ compact: true, id: 'title-legal-slimshi' }),
      h('div', { class: 'credits' }, zh ? '水面、鱼群、天气与声响均实时演算。' : 'Water, fish, weather, and sound run live in real time.')
    );
    setScreen(el);
    if (ui.social && ui.social.renderTitleAuth) ui.social.renderTitleAuth();
    // prepare the chart in idle time so the first visit to the map does not stall
    warmMapArt();
    warmMap3D();
  };

  ui.identity = () => {
    const t = T();
    const zh = profile.settings.lang !== 'en';
    const el = h('div', { class: 'screen center id-screen' },
      h('div', { class: 'paper slip id-slip' },
        h('div', { class: 'id-head' },
          h('div', {},
            h('h2', {}, t.pickIdentity),
            h('p', { class: 'note' }, t.pickIdentityNote)),
          h('button', { class: 'btn sm', onclick: () => { sfx.click(); ui.title(); } }, zh ? '返回主界面' : 'Back')),
        h('div', { class: 'ids' }, IDENTITIES.map((it, idx) =>
          h('button', { class: 'id-card', style: { animationDelay: `${idx * 35}ms` }, onclick: () => { sfx.thud(); setIdentity(it.id); ui.map(); } },
            h('div', { class: 'badge', style: { background: it.color } }, it.id === 'guest' ? (profile.settings.lang === 'zh' ? '客' : 'G') : it.id),
            h('b', {}, L(it)),
            h('span', {}, L(it, 'noteZh', 'noteEn'))
          )
        ))
      )
    );
    setScreen(el);
  };

  /* World map: 3D Mountain-to-Ocean Diorama (default) with 1-click toggle to classic 2D ink chart */
  let activeMapArt = null;
  function disposeMapArt() {
    if (activeMapArt && activeMapArt.dispose) {
      try { activeMapArt.dispose(); } catch (_) { /* ignore */ }
    }
    activeMapArt = null;
  }
  ui.map = () => {
    disposeMapArt();
    game.state = 'idle';
    const t = T();
    const zh = profile.settings.lang !== 'en';
    let sel = SPOTS.find((s) => s.id === profile.lastSpot) || SPOTS[1];
    let mode = profile.lastMode;
    const side = h('div', { class: 'paper side map-side' });
    const sheet = h('div', { class: 'paper sheet map-sheet-wrap map-sheet' });
    let leaving = false;
    let art = null;

    function buildArt() {
      disposeMapArt();
      sheet.innerHTML = '';
      const use3d = (profile.settings.mapStyle || '3d') !== '2d';
      const toggle = h('div', { class: 'map-style-seg seg' },
        h('button', { class: use3d ? 'on' : '', onclick: () => {
          if (!use3d) {
            sfx.click();
            profile.settings.mapStyle = '3d';
            save();
            buildArt();
            void showCuteSceneLoader({
              id: 'map-3d',
              title: zh ? '山水沙盘铺展中 · 小锦鲤正在探路…' : 'Unfolding 3D Swim Diorama · Little Koi Scouting…',
              subtitle: zh ? '正在点染群山流水与钓位标牌' : 'Rendering mountains, currents & swim markers',
              kicker: 'LANDSCAPE DIORAMA',
              minMs: 250
            });
          }
        } }, zh ? '3D 沙盘' : '3D Map'),
        h('button', { class: !use3d ? 'on' : '', onclick: () => { if (use3d) { sfx.click(); profile.settings.mapStyle = '2d'; save(); buildArt(); } } }, zh ? '水墨海图' : 'Ink Chart'));
      try {
        art = use3d
          ? createMap3D({ SPOTS, spotOpen, lang: profile.settings.lang, initialId: sel.id, onPick: (id) => { sel = SPOTS.find((s) => s.id === id) || sel; renderSide(); markSel(); sfx.click(); } })
          : createMapArt({ SPOTS, spotOpen, lang: profile.settings.lang, onPick: (id) => { sel = SPOTS.find((s) => s.id === id) || sel; renderSide(); markSel(); sfx.click(); } });
      } catch (_) {
        art = createMapArt({ SPOTS, spotOpen, lang: profile.settings.lang, onPick: (id) => { sel = SPOTS.find((s) => s.id === id) || sel; renderSide(); markSel(); sfx.click(); } });
      }
      activeMapArt = art;
      sheet.append(art.el || art.svg, toggle);
      markSel();
      renderPins();
    }

    function markSel() { if (art && art.select) art.select(sel.id); }
    function renderPins() { if (art && art.refresh) art.refresh(); }
    function renderSide() {
      side.innerHTML = '';
      const open = spotOpen(sel);
      if (!sel.modes.includes(mode)) mode = sel.modes[0];
      let lockLine = null;
      if (!open) {
        if (sel.lock.type === 'pass') lockLine = t.needPass;
        else if (sel.lock.type === 'rank') lockLine = t.needRank(L(RANKS[sel.lock.rank]));
        else lockLine = t.needBuy(fmt(sel.lock.price));
      }
      const cardImg = spotCardUrl(sel.id);
      put(side,
        h('div', { class: 'scroll' },
          cardImg && h('div', { class: 'spot-postcard' }, h('img', { src: cardImg, alt: L(sel), loading: 'lazy' })),
          h('div', { class: 'kind' }, t.map),
          h('h3', {}, L(sel)),
          h('div', { class: 'en' }, profile.settings.lang === 'zh' ? sel.en : sel.zh),
          h('p', {}, L(sel, 'noteZh', 'noteEn')),
          lockLine && h('div', { class: 'lock' }, lockLine),
          h('div', { class: 'kind' }, t.mode),
          h('div', { class: 'modes' }, sel.modes.map((m) => h('button', { class: m === mode ? 'on' : '', onclick: () => { mode = m; renderSide(); sfx.click(); } }, modeLong(m))))),
        h('div', { class: 'acts' },
          open
            ? h('button', { class: 'btn seal go', onclick: () => {
              if (leaving) return;
              leaving = true;
              dismissAllSceneLoaders();
              sfx.thud();
              Promise.resolve(art && art.depart ? art.depart(sel.id) : null).then(() => { disposeMapArt(); ui.go(sel.id, mode); });
            } }, t.go)
            : sel.lock.type === 'buy'
              ? h('button', { class: 'btn seal go', onclick: () => { if (buySpot(sel)) { sfx.coin(); ui.toast(t.toasts.bought); renderSide(); renderPins(); } else { sfx.wrong(); ui.toast(t.toasts.poor); } } }, `${t.buy} · ${fmt(sel.lock.price)}`)
              : h('button', { class: 'btn go', disabled: true }, t.locked),
          h('button', { class: 'btn', onclick: () => { dismissAllSceneLoaders(); disposeMapArt(); ui.title(); } }, t.back),
          sel.lock && sel.lock.type === 'buy' && !open && h('button', { class: 'btn', onclick: () => ui.shop('topup') }, t.shop.topup)
        )
      );
    }
    renderSide();
    buildArt();
    setScreen(h('div', { class: 'screen', id: 'map', 'data-wf-screen': 'spots' }, sheet, side));
    void showCuteSceneLoader({
      id: 'map',
      title: zh ? '山水沙盘铺展中 · 小锦鲤正在探路…' : 'Unfolding 3D Swim Diorama · Little Koi Scouting…',
      subtitle: zh ? '正在点染群山流水与钓位标牌' : 'Rendering mountains, currents & swim markers',
      kicker: 'LANDSCAPE DIORAMA',
      minMs: 280
    });
  };

  /* travelling to a swim: hold the Xuan-paper mist curtain until 100% of spot fishes & shaders are warmed! */
  const curtain = h('div', { id: 'curtain' });
  root.append(curtain);
  let curtainRunSeq = 0;
  ui.isCurtainOpen = () => curtain.classList.contains('on');
  const manual = new URLSearchParams(location.search).has('manual');
  const arrive = (spotId, mode, { reuseLoaded = false } = {}) => {
    disposeMapArt();
    if (card.classList.contains('on') || game.state === 'reveal') { card.classList.remove('on'); game.closeReveal(); }
    setScreen(null);
    applySpotSlimAccent(spotId, { animate: true });
    if (!reuseLoaded) game.load(spotId, mode);
    game.state = 'play';
    renderWhere();
    coach.start(game.modeId);
  };
  ui.go = (spotId, mode, { reuseLoaded = false } = {}) => {
    clearBootStub();
    dismissAllSceneLoaders();
    preloadScansForSpot(spotId).catch(() => null);
    if (ui.primeSpotThumbs) ui.primeSpotThumbs(spotId);
    if (manual) return arrive(spotId, mode, { reuseLoaded });

    const runId = ++curtainRunSeq;
    const targetSpot = SPOTS.find((it) => it.id === spotId) || SPOTS[1];
    const targetSpotId = targetSpot.id;
    const curtainProg = createAsymptoticProgress(12);
    let sceneBuilt = false;
    let finished = false;
    let emergencySkipArmed = false;
    let sprintFrames = 0;

    let releaseCurtain = null;
    const { barWrap, barFill, subTxt, pctTxt, skipBtn, zh } = buildArrivalCurtain(targetSpotId, mode, () => {
      if (!emergencySkipArmed || !sceneBuilt || !game.spot) return;
      sfx.click();
      if (releaseCurtain) releaseCurtain('skip');
    });
    sfx.whoosh(0.3);

    const syncCurtainUI = (pct, desc) => {
      const rounded = Math.round(pct);
      barFill.style.width = `${pct.toFixed(2)}%`;
      barWrap.setAttribute('aria-valuenow', String(rounded));
      const pctStr = `${rounded}%`;
      if (pctTxt.textContent !== pctStr) pctTxt.textContent = pctStr;
      if (desc && subTxt.textContent !== desc.detail) subTxt.textContent = desc.detail;
      const ctrl = barWrap.__fishloaderController;
      if (ctrl) {
        ctrl.setProgress(pct / 100);
        if (desc) ctrl.setLabel(desc.headZh, desc.headEn);
      }
    };

    let curtainWatchdog = 0;

    releaseCurtain = (reason = 'ready') => {
      if (finished || runId !== curtainRunSeq) return;
      finished = true;
      if (curtainWatchdog) {
        clearTimeout(curtainWatchdog);
        curtainWatchdog = 0;
      }
      emergencySkipArmed = false;
      skipBtn.classList.remove('is-visible');
      skipBtn.disabled = true;
      game.warmingCurtain = false;
      curtain.classList.remove('on');
      game.preBakeYaw = null;
      const doneDesc = {
        headZh: '满帧就绪 · 步入钓位',
        headEn: 'Ready · Stepping Up',
        detail: zh ? '满帧就绪 · 步入钓位' : 'Ready · Stepping up to the water'
      };
      syncCurtainUI(curtainProg.finish(), doneDesc);
      const ctrl = barWrap.__fishloaderController;
      if (ctrl && ctrl.finish) {
        try { ctrl.finish(doneDesc.headZh, doneDesc.headEn); } catch (_) { /* ignore */ }
      }
      if (game.startWalkIn) game.startWalkIn(1.28);
    };

    syncCurtainUI(curtainProg.value, curtainWarmDescriptor(zh, { sceneBuilt: false }));

    const tCurtainOpen = performance.now();
    const CURTAIN_SUBGATE_FAILOPEN_MS = 8800;
    const CURTAIN_EMERGENCY_BTN_MS = 11500;
    const CURTAIN_ABS_CAP_MS = 13200;
    curtainWatchdog = setTimeout(() => {
      if (finished || runId !== curtainRunSeq) return;
      if (!sceneBuilt) {
        game.warmingCurtain = true;
        arrive(targetSpotId, mode, { reuseLoaded });
        sceneBuilt = true;
      }
      releaseCurtain('timeout');
    }, CURTAIN_ABS_CAP_MS + 120);
    const YAW_SWEEP = [-0.72, 0.72, -0.32, 0.32, 0];
    let lastFrameAt = tCurtainOpen;
    let preArriveFrames = 0;
    let postArriveFrames = 0;
    let arriveQueued = false;
    let sweepIdx = 0;
    let smoothStreak = 0;
    let compiledFrames = 0;

    function computeWarmupFraction(st) {
      if (!st || st.ready || st.stage === 'done') return 1;
      const lkFrac = st.looksTotal > 0 ? clamp(st.looksDone / st.looksTotal, 0, 1) : 1;
      const bakeFrac = st.bakeTotal > 0 ? clamp(st.bakeDone / st.bakeTotal, 0, 1) : 0;
      switch (st.stage) {
        case 'idle':
        case 'looks':
          return lkFrac * 0.42;
        case 'compile-main':
        case 'waiting-main':
          return 0.54;
        case 'compile-reveal':
        case 'waiting-reveal':
          return 0.72;
        case 'pool-topup':
        case 'wait-scans':
        case 'wait-customtex':
          return 0.76 + lkFrac * 0.08;
        case 'live-bake':
          return 0.86 + bakeFrac * 0.14;
        default:
          return lkFrac * 0.45;
      }
    }

    const wait = (nowTs) => {
      if (finished || runId !== curtainRunSeq) return;
      const now = typeof nowTs === 'number' ? nowTs : performance.now();
      const frameDtMs = now - lastFrameAt;
      const dtSec = clamp(frameDtMs / 1000, 0.001, 0.08);
      lastFrameAt = now;
      const totalElapsedMs = now - tCurtainOpen;

      // Guarantee at least 2 smooth animation frames on #curtain BEFORE synchronous arrive() builds terrain!
      if (!sceneBuilt) {
        preArriveFrames++;
        const preReal = clamp(12 + preArriveFrames * 3.5, 12, 21);
        const pct = curtainProg.step(dtSec, preReal, 24);
        syncCurtainUI(pct, curtainWarmDescriptor(zh, { sceneBuilt: false }));
        if (preArriveFrames >= 2 && totalElapsedMs >= 110 && !arriveQueued) {
          arriveQueued = true;
          // Run arrive() right after this painted frame commits
          setTimeout(() => {
            if (finished || runId !== curtainRunSeq) return;
            game.warmingCurtain = true;
            arrive(targetSpotId, mode, { reuseLoaded });
            sceneBuilt = true;
            lastFrameAt = performance.now();
            requestAnimationFrame(wait);
          }, 0);
          return;
        }
        requestAnimationFrame(wait);
        return;
      }

      postArriveFrames++;
      // Emergency manual button ONLY past 11500ms for dead-socket resilience
      if (!emergencySkipArmed && game.spot && totalElapsedMs >= CURTAIN_EMERGENCY_BTN_MS) {
        emergencySkipArmed = true;
        skipBtn.disabled = false;
        skipBtn.classList.add('is-visible');
      }

      flushCustomTexGPU(engine.renderer, 20);

      const scanProg = scanWarmProgress(targetSpotId);
      const ct = customTexStatus();
      const st = game.warmup && game.warmup.status;
      const tw = ui.thumbWarmState || { ready: true, total: 0, done: 0 };

      const subGateTimedOut = totalElapsedMs >= CURTAIN_SUBGATE_FAILOPEN_MS;
      const scanReady = (scanProg.ready && (!game.scanWarmStatus || game.scanWarmStatus.ready !== false)) || subGateTimedOut;
      const ctReady = ct.ready || subGateTimedOut;
      const shaderReady = !st || !!st.ready;
      const thumbReady = !!tw.ready || subGateTimedOut;

      if (ctReady && shaderReady && scanReady && sweepIdx < YAW_SWEEP.length) {
        game.preBakeYaw = YAW_SWEEP[sweepIdx++];
        engine.renderer.shadowMap.needsUpdate = true;
      } else {
        game.preBakeYaw = null;
      }

      const allCompiled = ctReady && shaderReady && thumbReady && scanReady && sweepIdx >= YAW_SWEEP.length;
      if (allCompiled) {
        compiledFrames++;
        if (frameDtMs < 38) smoothStreak++;
        else smoothStreak = Math.max(0, smoothStreak - 1);
      }

      // Genuine weighted telemetry across all 5 stages (0% -> 100%):
      // 1. Scene & terrain build: 0% -> 22%
      // 2. Spot 3D scan assets:   22% -> 38% (16%)
      // 3. Custom HD textures:    38% -> 58% (20%)
      // 4. Fish & GPU shaders:    58% -> 84% (26%)
      // 5. Seals + sweep + settle:84% -> 100% (16%)
      const scanFrac = scanReady ? 1 : (scanProg.total > 0 ? clamp(scanProg.fraction ?? (scanProg.done / scanProg.total), 0, 1) : 1);
      const ctFrac = ctReady ? 1 : (ct.total > 0 ? clamp(ct.done / ct.total, 0, 1) : 1);
      const warmFrac = computeWarmupFraction(st);
      const thFrac = thumbReady ? 1 : (tw.total > 0 ? clamp(tw.done / tw.total, 0, 1) : 1);
      const sweepFrac = clamp(sweepIdx / YAW_SWEEP.length, 0, 1);
      const settleFrac = clamp(Math.max(smoothStreak / 2, compiledFrames / 3), 0, 1);

      const realPct = clamp(
        22 +
        scanFrac * 16 +
        ctFrac * 20 +
        warmFrac * 26 +
        thFrac * 5 +
        sweepFrac * 6 +
        settleFrac * 5,
        22,
        100
      );

      let stageCapPct = 99.4;
      if (!scanReady) stageCapPct = 44;
      else if (!ctReady) stageCapPct = 64;
      else if (!shaderReady) {
        const s = st && st.stage;
        if (s === 'compile-main' || s === 'waiting-main') stageCapPct = 79;
        else if (s === 'compile-reveal' || s === 'waiting-reveal') stageCapPct = 85;
        else if (s === 'pool-topup' || s === 'wait-scans' || s === 'wait-customtex') stageCapPct = 88;
        else if (s === 'live-bake') stageCapPct = 93;
        else stageCapPct = 74;
      } else if (!thumbReady) {
        stageCapPct = 95;
      }

      const settledReady = allCompiled && (smoothStreak >= 2 || compiledFrames >= 3);
      const forceOpen = totalElapsedMs >= CURTAIN_ABS_CAP_MS && sceneBuilt;

      const pct = curtainProg.step(dtSec, (settledReady || forceOpen) ? 100 : realPct, stageCapPct, { sprint: settledReady });
      const desc = curtainWarmDescriptor(zh, {
        sceneBuilt: true,
        scanProg,
        ct,
        st,
        tw,
        sweepIdx,
        sweepTotal: YAW_SWEEP.length
      });
      syncCurtainUI(pct, desc);

      if (forceOpen) {
        releaseCurtain('timeout');
        return;
      }
      if (settledReady) {
        sprintFrames++;
        if (pct >= 98.5 || sprintFrames >= 6) {
          releaseCurtain('ready');
          return;
        }
      }
      requestAnimationFrame(wait);
    };

    // Frame 1 -> Frame 2 smooth rAF glide before arrive()
    requestAnimationFrame((t1) => {
      if (finished || runId !== curtainRunSeq) return;
      requestAnimationFrame(() => wait(performance.now()));
      void t1;
    });
  };

  /* ---------- HUD ----------
     Zones, so no piece has to guess where the others are:
       top left    #tl       the swim's name, the method and tackle chips, 钓况, the chum chip,
                             a running tournament (meta_slimshi.js appends #tourney; it is moved in here)
       top right   #ledger   coins, chum, dynamite, reviews, heat, rank
       right edge  #rail     the dock, in labelled groups (rail_slimshi.js)
       movable     #fishbar, #toasts, #fight, #flasher, #br (strike + touch buttons), #tutor and
                   #bc (fly meter, reel, hint) are placed every frame by layout_slimshi.js, so none
                   of them sits on the float, the line or the fish.
       fixed by method: #sonar (sea; the sea module puts its inset just left of it), #pipLabel and
                   #signal (beside the inset). */
  const hud = h('div', { id: 'hud', class: 'dim' });
  const tl = h('div', { id: 'tl' });
  const where = h('div', { id: 'where', class: 'shadowed' });
  const ledger = h('div', { id: 'ledger' });
  /* two docks: what you do at the water down the right-hand side, the places you leave the
     water for under the purse. Both label every button in words (rail_slimshi.js). */
  const act = (s) => { initAudio(); sfx.click(); s.run(); };
  const rail = createRail(h, { id: 'rail', axis: 'col', onAction: act, lang: () => profile.settings.lang });
  const metabar = createRail(h, { id: 'metabar', axis: 'row', onAction: act, lang: () => profile.settings.lang });
  const hudPods = createHudPods({ profile, save });
  ui.hudPods = hudPods;
  let railCollapsed = !!profile.settings.mobileRailCollapsed;
  let railForceOpen = false;
  const railToggle = h('button', {
    id: 'railToggle',
    class: 'hidden',
    onclick: () => {
      const autoPeek = railToggle.classList.contains('auto-peek');
      if (autoPeek) railForceOpen = !railForceOpen;
      else {
        railCollapsed = !railCollapsed;
        profile.settings.mobileRailCollapsed = railCollapsed;
        save();
      }
      sfx.click();
    }
  });
  const hint = h('div', { id: 'hint', 'aria-live': 'polite' });
  const signal = h('div', { id: 'signal', class: 'shadowed' });
  const pipLabel = h('div', { id: 'pipLabel', class: 'shadowed' });
  // the fight: the instrument card, the fish bar and the red rim of danger (fighthud_slimshi.js)
  const F = createFightHud(h, game);
  const fight = F.card, fishbar = F.fishbar;
  const sonarMiniBtn = h('button', { type: 'button', class: 'hud-pod-mini tiny-ok' });
  const sonarMiniLabel = h('div', { class: 'hud-pod-mini-label' });
  const sonar = h('div', { id: 'sonar', class: 'hidden' }, h('canvas', { width: 210, height: 300 }), h('div', { class: 'cap' }), sonarMiniBtn, sonarMiniLabel);
  const flasherMiniBtn = h('button', { type: 'button', class: 'hud-pod-mini tiny-ok' });
  const flasherMiniLabel = h('div', { class: 'hud-pod-mini-label' });
  const flasher = h('div', { id: 'flasher', class: 'hidden' }, h('canvas', { width: 440, height: 440 }), flasherMiniBtn, flasherMiniLabel);
  const toasts = h('div', { id: 'toasts' });
  const card = h('div', { id: 'card', class: 'paper' });
  if (GYOTAKU_PAPER_URL) {
    const absPaperUrl = typeof document !== 'undefined' && document.baseURI
      ? new URL(GYOTAKU_PAPER_URL, document.baseURI).href
      : GYOTAKU_PAPER_URL;
    card.style.setProperty('--card-xuan-paper', `url("${absPaperUrl}")`);
  }
  // 窝子 status: how strong the chum is where the bait is now
  const chumChip = h('div', { id: 'chumchip', class: 'hidden' }, h('i'), h('span'));
  let hudGeomRev = 1;
  const bumpHudGeom = () => { hudGeomRev++; };
  const isTypingFocus = (el) => {
    if (!el) return false;
    if (el instanceof HTMLInputElement) return !['range', 'button', 'checkbox', 'radio'].includes(el.type);
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
    return !!el.isContentEditable;
  };
  const currentHudPodCtx = () => {
    const W = root.clientWidth || engine.width;
    const H = root.clientHeight || engine.height;
    const playing = game.state === 'play' && !ui.screen;
    const m = game.mode;
    const fighting = !!(playing && m && m.state === 'fight');
    return { W, H, playing, fighting };
  };
  const toggleHudFold = (key) => {
    hudPods.toggleFold(key, currentHudPodCtx());
    bumpHudGeom();
  };
  sonarMiniBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    sfx.click();
    toggleHudFold('sonar');
  });
  flasherMiniBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    sfx.click();
    toggleHudFold('flasher');
  });
  /* 钓况: today's conditions at this swim — a one-line strip that opens into a card */
  const cond = h('div', { id: 'cond', class: 'hidden', role: 'button', tabindex: 0, onclick: (e) => {
    const wBtn = e.target && e.target.closest && e.target.closest('[data-wpreset]');
    if (wBtn) {
      e.stopPropagation();
      sfx.click && sfx.click();
      setWeatherPreset(wBtn.dataset.wpreset, game);
      paintCond(true);
      bumpHudGeom();
      return;
    }
    cond.classList.toggle('open');
    sfx.click();
    paintCond(true);
    bumpHudGeom();
  } });
  // touch: the two actions a mouse gives with Space and the right button
  const tSpace = h('button', { class: 'tbtn', onpointerdown: (e) => { e.stopPropagation(); game.input.keyPressed.add('Space'); sfx.click(); } });
  const tTwitch = h('button', { class: 'tbtn alt', onpointerdown: (e) => { e.stopPropagation(); game.injectTwitch = true; } });
  // hold to open the bail and let line out (the F key on a keyboard)
  const tLet = h('button', { class: 'tbtn alt', onpointerdown: (e) => { e.stopPropagation(); game.holdLetOut = true; }, onpointerup: () => { game.holdLetOut = false; }, onpointerleave: () => { game.holdLetOut = false; }, onpointercancel: () => { game.holdLetOut = false; } });
  const touchbar = h('div', { id: 'touchbar', class: 'hidden' }, tLet, tTwitch, tSpace);
  /* 提杆: the button and the dial that reads the bite. The dial opens as the signal starts,
     fills to the strike window, and the needle tells you where the lift landed. */
  const strikeBtn = h('button', { id: 'strike', class: 'hidden', onpointerdown: (e) => {
    e.stopPropagation(); e.preventDefault();
    if (strikeBtn.classList.contains('land-ready')) { game.injectSpace = true; game.input.keyPressed.add('Space'); }
    else if (strikeBtn.classList.contains('bite')) { game.injectSpace = true; game.input.pressed = true; }
    else game.input.pressed = true;     // a click only: holding must not raise the pole into a new cast
    sfx.click();
  } }, h('span', { class: 'w' }), h('kbd', { class: 'cap k' }));
  const strikeMeter = h('div', { id: 'strikemeter', class: 'hidden' },
    h('svg', { viewBox: '0 0 220 84', html:
      `<path d="M22 70 A88 88 0 0 1 198 70" fill="none" stroke="rgba(245,242,234,.18)" stroke-width="8" stroke-linecap="round"/>
       <path class="band" d="M22 70 A88 88 0 0 1 198 70" fill="none" stroke="rgba(240,190,90,.45)" stroke-width="8" stroke-dasharray="0 999"/>
       <path class="fill" d="M22 70 A88 88 0 0 1 198 70" fill="none" stroke="#f5f2ea" stroke-width="8" stroke-linecap="round" stroke-dasharray="0 999"/>` }),
    h('span', { class: 'cap' }));
  // the action corner: the dial over the strike button, the touch buttons beside them
  const br = h('div', { id: 'br' }, touchbar, h('div', { class: 'strikecol' }, strikeMeter, strikeBtn));
  if (typeof document !== 'undefined' && !document.getElementById('fida-hud-sliders-css')) {
    const rbSt = document.createElement('style');
    rbSt.id = 'fida-hud-sliders-css';
    rbSt.textContent = `
      #reelbox {
        pointer-events: auto;
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        align-items: center;
        gap: 6px 11px;
        padding: 5px 12px;
        border-radius: 20px;
        max-width: 100%;
        overflow: visible;
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
      }
      #reelbox.hidden { display: none !important; }
      #reelbox .rb-grp {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        white-space: nowrap;
      }
      #reelbox .rb-grp.hidden { display: none !important; }
      #reelbox .rb-lbl {
        color: var(--ink-3);
        font-size: 12px;
        font-weight: 600;
      }
      #reelbox .rb-val {
        font-family: var(--sans);
        font-size: 12.5px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: var(--ink);
        min-width: 2.5em;
        text-align: right;
      }
      #reelbox .rb-step {
        border: 1px solid rgba(83, 104, 129, 0.24);
        background: rgba(255, 255, 255, 0.58);
        color: var(--ink);
        border-radius: 999px;
        width: 22px;
        height: 22px;
        padding: 0;
        font-family: var(--sans);
        font-size: 13px;
        font-weight: 700;
        line-height: 1;
        display: inline-grid;
        place-items: center;
        cursor: pointer;
        touch-action: none;
      }
      #reelbox .rb-step:hover { background: rgba(255, 255, 255, 0.88); }
      #reelbox .rb-step:active { transform: scale(0.92); }
      kbd.hud-kbd {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 1px 5px;
        min-width: 18px;
        height: 18px;
        border-radius: 5px;
        font: 700 10.5px/1 'Inter', monospace;
        background: rgba(255,253,248,0.92);
        color: #1e354d;
        border: 1px solid rgba(40,68,96,0.28);
        box-shadow: 0 1.5px 0 rgba(30,52,76,0.22);
        transition: transform .08s ease, background .1s ease;
        flex: none;
      }
      kbd.hud-kbd.is-pressed {
        background: #f3c969;
        color: #1c1406;
        transform: translateY(1.5px);
        box-shadow: none;
      }
      #hud.mobile-compact kbd.hud-kbd,
      #hud.coarse kbd.hud-kbd,
      #bc.tight kbd.hud-kbd { display: none !important; }
      @media (max-width: 919px) {
        kbd.hud-kbd { display: none !important; }
      }
      #reelbox .rb-slider {
        -webkit-appearance: none;
        appearance: none;
        width: 56px;
        height: 20px;
        margin: 0;
        background: transparent;
        cursor: pointer;
        touch-action: none;
      }
      #reelbox .rb-slider::-webkit-slider-runnable-track {
        height: 5px;
        border-radius: 999px;
        background: rgba(83, 104, 129, 0.25);
      }
      #reelbox .rb-slider::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 13px;
        height: 13px;
        margin-top: -4px;
        border-radius: 50%;
        background: #d3a24e;
        border: 1.5px solid #fffdf8;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.30);
      }
      #reelbox .rb-slider::-moz-range-track {
        height: 5px;
        border-radius: 999px;
        background: rgba(83, 104, 129, 0.25);
      }
      #reelbox .rb-slider::-moz-range-thumb {
        width: 13px;
        height: 13px;
        border-radius: 50%;
        background: #d3a24e;
        border: 1.5px solid #fffdf8;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.30);
      }
      #hud.coarse #reelbox .rb-step { min-width: 40px; min-height: 40px; }
      #hud.coarse #reelbox .rb-slider { min-width: 56px; min-height: 40px; }
      #bc.tight #reelbox .rb-lbl,
      #bc.tight #reelbox .rb-step,
      #bc.tight kbd.hud-kbd { display: none; }
      @media (max-width: 900px) {
        #reelbox .rb-lbl { display: none; }
        #reelbox .rb-slider { width: 46px; }
      }
      @media (max-width: 430px) {
        #toasts .toast { font-size: 11.5px; padding: 4px 10px; line-height: 1.3; }
      }
      #hud.fighting ~ #toasts { display: none !important; }
      #hud.mobile-compact.fighting #tl { max-width: min(35vw, 124px) !important; }
      #hud.mobile-compact.fighting #where .name { font-size: clamp(15px, 4.3vw, 18px) !important; line-height: 1.05 !important; }
      #hud.mobile-compact.portrait #fishbar { padding: 3px 8px 4px !important; }
      #hud.mobile-compact.portrait #fishbar .nm { font-size: 13.5px !important; gap: 4px !important; line-height: 1.05 !important; }
      #hud.mobile-compact.portrait #fishbar .bar { margin-top: 2px !important; height: 5px !important; }
      #hud.mobile-compact.portrait #fishbar .fb-stages { display: none !important; }
      #hud.mobile-compact.portrait #fishbar .tag { margin-top: 2px !important; font-size: 10px !important; padding: 2px 6px !important; line-height: 1.15 !important; }
      #hud.mobile-compact.portrait #fight { padding: 5px 10px !important; gap: 5px !important; }
      #hud.mobile-compact.portrait.land-focus #fight .row.abrasion,
      #hud.mobile-compact.portrait.land-focus #fight .fh-abrasion,
      #hud.mobile-compact.portrait.land-focus #fight .ice-bore-track,
      #hud.mobile-compact.portrait.land-focus #fight .ice-rim-guard,
      #hud.mobile-compact.portrait.land-focus #fight .sea-alt-track,
      #hud.mobile-compact.portrait.land-focus #fight .sea-beats { display: none !important; }
      #hud.mobile-compact.short-landscape #fight { width: min(258px, 42vw) !important; padding: 5px 8px !important; gap: 4px !important; }
      #hud.mobile-compact.short-landscape #fight .fh-steer-wrap,
      #hud.mobile-compact.short-landscape #fight .fh-steer,
      #hud.mobile-compact.short-landscape #fight .row.steer { display: none !important; }
    `;
    document.head.appendChild(rbSt);
  }
  const stopHudOrbit = (elNode) => {
    for (const ev of ['pointerdown', 'pointermove', 'mousedown', 'touchstart', 'touchmove', 'wheel']) {
      elNode.addEventListener(ev, (e) => { e.stopPropagation(); }, { passive: true });
    }
  };
  const bindRangeDragFlag = (inpEl, onVal) => {
    stopHudOrbit(inpEl);
    inpEl.dataset.hudSlider = '1';
    inpEl.addEventListener('pointerdown', (e) => { e.stopPropagation(); inpEl._dragging = true; initAudio(); });
    const clearDrag = () => { inpEl._dragging = false; inpEl.blur(); };
    inpEl.addEventListener('pointerup', clearDrag);
    inpEl.addEventListener('pointercancel', clearDrag);
    inpEl.addEventListener('lostpointercapture', clearDrag);
    inpEl.addEventListener('change', clearDrag);
    inpEl.addEventListener('input', (e) => { e.stopPropagation(); onVal(+inpEl.value); });
  };
  const setDragFracDirect = (frac) => {
    if (!game.modeId) return;
    const d1 = clamp(frac, 0.15, 0.90);
    profile.drag = { ...(profile.drag || {}), [game.modeId]: d1 };
    if (game.mode) {
      const lk = (game.mode.fight && game.mode.fight.lineKg) || (lineFor(game.modeId) && lineFor(game.modeId).breakKg) || 9;
      const dKg = clamp(lk * d1, lk * 0.15, lk * 0.90);
      if (typeof game.mode.drag === 'number') game.mode.drag = dKg;
      if (game.mode.fight && game.mode.fight.dragKg != null) game.mode.fight.dragKg = dKg;
    }
    save();
    bus.emit('drag-change');
  };
  const rbGearLbl = h('span', { class: 'rb-lbl' });
  const rbGearKbd = h('kbd', { class: 'hud-kbd', 'data-kbd-group': 'gear' }, '1-5');
  const rbGearSlider = h('input', { type: 'range', class: 'rb-slider rb-gear-slider', min: 1, max: 5, step: 1, value: 3, 'aria-label': 'Gear ratio' });
  const rbGearVal = h('b', { class: 'rb-val' });
  const rbGearMinus = h('button', { type: 'button', class: 'rb-step', 'aria-label': 'Gear down', onclick: (e) => { e.stopPropagation(); const n = clamp((game.reelGear || 3) - 1, 1, 5); if (n !== game.reelGear) { game.reelGear = n; bus.emit('gear', n); } } }, '−');
  const rbGearPlus = h('button', { type: 'button', class: 'rb-step', 'aria-label': 'Gear up', onclick: (e) => { e.stopPropagation(); const n = clamp((game.reelGear || 3) + 1, 1, 5); if (n !== game.reelGear) { game.reelGear = n; bus.emit('gear', n); } } }, '+');
  bindRangeDragFlag(rbGearSlider, (v) => {
    const gNext = clamp(Math.round(v), 1, 5);
    if (gNext !== game.reelGear) { game.reelGear = gNext; bus.emit('gear', gNext); }
  });
  stopHudOrbit(rbGearMinus); stopHudOrbit(rbGearPlus);
  const rbGearGrp = h('span', { class: 'rb-grp rb-gear' }, rbGearLbl, rbGearKbd, rbGearMinus, rbGearSlider, rbGearPlus, rbGearVal);

  const rbDragLbl = h('span', { class: 'rb-lbl' });
  const rbDragKbdQ = h('kbd', { class: 'hud-kbd', 'data-kbd-key': 'KeyQ' }, 'Q');
  const rbDragKbdE = h('kbd', { class: 'hud-kbd', 'data-kbd-key': 'KeyE' }, 'E');
  const rbDragSlider = h('input', { type: 'range', class: 'rb-slider rb-drag-slider', min: 15, max: 90, step: 1, value: 45, 'aria-label': 'Reel drag' });
  const rbDragVal = h('b', { class: 'rb-val' });
  const rbDragMinus = h('button', { type: 'button', class: 'rb-step', 'aria-label': 'Drag down', onclick: (e) => { e.stopPropagation(); setDragFracDirect((game.dragFrac ? game.dragFrac() : 0.45) - 0.05); } }, '−');
  const rbDragPlus = h('button', { type: 'button', class: 'rb-step', 'aria-label': 'Drag up', onclick: (e) => { e.stopPropagation(); setDragFracDirect((game.dragFrac ? game.dragFrac() : 0.45) + 0.05); } }, '+');
  bindRangeDragFlag(rbDragSlider, (v) => setDragFracDirect(v / 100));
  stopHudOrbit(rbDragMinus); stopHudOrbit(rbDragPlus);
  const rbDragGrp = h('span', { class: 'rb-grp rb-drag' }, rbDragLbl, rbDragKbdQ, rbDragMinus, rbDragSlider, rbDragPlus, rbDragKbdE, rbDragVal);

  const rbDepthLbl = h('span', { class: 'rb-lbl' });
  const rbDepthKbdZ = h('kbd', { class: 'hud-kbd', 'data-kbd-key': 'KeyZ' }, 'Z');
  const rbDepthKbdX = h('kbd', { class: 'hud-kbd', 'data-kbd-key': 'KeyX' }, 'X');
  const rbDepthSlider = h('input', { type: 'range', class: 'rb-slider rb-depth-slider', min: 0.4, max: 4.5, step: 0.1, value: 1.6, 'aria-label': 'Target depth' });
  const rbDepthVal = h('b', { class: 'rb-val' });
  const rbDepthMinus = h('button', { type: 'button', class: 'rb-step', 'aria-label': 'Depth shallower', onclick: (e) => { e.stopPropagation(); setModeTargetDepth(game, null, -0.2); sfx.tick(); } }, '−');
  const rbDepthPlus = h('button', { type: 'button', class: 'rb-step', 'aria-label': 'Depth deeper', onclick: (e) => { e.stopPropagation(); setModeTargetDepth(game, null, 0.2); sfx.tick(); } }, '+');
  bindRangeDragFlag(rbDepthSlider, (v) => setModeTargetDepth(game, v, 0));
  stopHudOrbit(rbDepthMinus); stopHudOrbit(rbDepthPlus);
  const rbDepthGrp = h('span', { class: 'rb-grp rb-depth' }, rbDepthLbl, rbDepthKbdZ, rbDepthMinus, rbDepthSlider, rbDepthPlus, rbDepthKbdX, rbDepthVal);

  const reelbox = h('div', { id: 'reelbox', class: 'hidden' }, rbGearGrp, rbDragGrp, rbDepthGrp);
  stopHudOrbit(reelbox);
  const cruiseSummaryBtn = h('button', { type: 'button', class: 'hud-cruise-summary tiny-ok' });
  cruiseSummaryBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    sfx.click();
    toggleHudFold('cruise');
  });
  stopHudOrbit(cruiseSummaryBtn);
  const cruiseDrawer = h('div', { class: 'hud-cruise-drawer' }, reelbox);
  stopHudOrbit(cruiseDrawer);
  const kbdHeld = new Set();
  const paintHudKbd = () => {
    for (const n of hud.querySelectorAll('kbd.hud-kbd[data-kbd-key]')) {
      n.classList.toggle('is-pressed', kbdHeld.has(n.getAttribute('data-kbd-key')));
    }
    const gearOn = [1, 2, 3, 4, 5].some((d) => kbdHeld.has(`Digit${d}`) || kbdHeld.has(`Numpad${d}`));
    for (const n of hud.querySelectorAll('kbd.hud-kbd[data-kbd-group="gear"]')) {
      n.classList.toggle('is-pressed', gearOn);
    }
  };
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    kbdHeld.add(e.code);
    paintHudKbd();
  });
  window.addEventListener('keyup', (e) => {
    kbdHeld.delete(e.code);
    paintHudKbd();
  });
  window.addEventListener('blur', () => { kbdHeld.clear(); paintHudKbd(); });
  const showGear = () => { reelbox.classList.remove('flash'); void reelbox.offsetWidth; reelbox.classList.add('flash'); sfx.tick(); };
  bus.on('gear', showGear);
  bus.on('drag-change', showGear);
  bus.on('depth-change', () => { reelbox.classList.remove('flash'); void reelbox.offsetWidth; reelbox.classList.add('flash'); });
  /* fly-cast timing: the loop unrolling behind you, shown as a bar with a release band */
  const flyMeter = h('div', { id: 'flymeter' },
    h('span', { class: 'lab' }), h('div', { class: 'track' }, h('i', { class: 'band' }), h('i', { class: 'fill' }), h('i', { class: 'mark' })));
  const raidHud = h('div', { id: 'raidhud', class: 'hidden' });
  const modechips = h('div', { class: 'modechips hidden' });
  // the bottom-centre stack: what the hands are doing now, then the hint under it
  const bc = h('div', { id: 'bc' }, flyMeter, raidHud, modechips, hint);
  put(tl, where, cond, chumChip);
  hud.append(tl, ledger, rail.el, rail.more, railToggle, metabar.el, metabar.more, fishbar, F.edge, signal, pipLabel, fight, sonar, flasher, card, br, bc);
  root.append(hud, toasts);
  /* the first-time tutorials, one per method (coach_slimshi.js): a card that names the step and
     shows its keys, and a ring round the control or readout it is about */
  const coach = createCoach(h, { game, profile, persist: save, lang: () => profile.settings.lang, touch: () => !!game.input.touch, bus, onChange: (on) => hud.classList.toggle('coaching', on) });
  hud.append(coach.card, coach.ring);
  ui.coach = coach;
  const mobRig = createMobileRig(game, ui, engine);
  mobRig.mount(hud);
  ui.mobile = mobRig;
  if (F.reelboxSlot) F.reelboxSlot.append(cruiseSummaryBtn, cruiseDrawer);

  /* ---------- top left: the swim, the method, the tackle ---------- */
  const SEASON_ZH = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' }, SEASON_EN = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };
  function clockText() {
    const zh = profile.settings.lang !== 'en';
    const hr = game.hour || 0;
    const hh = String(Math.floor(hr)).padStart(2, '0'), mm = String(Math.floor((hr % 1) * 60)).padStart(2, '0');
    const sn = game.season ? game.season() : 'spring';
    // the frozen lake is always winter: when another season is chosen, say why it is still ice
    const iceNote = game.spotDef && game.spotDef.id === 'ice' && profile.settings.season && !['auto', 'winter'].includes(profile.settings.season)
      ? (zh ? ' · 冰湖只在冬季' : ' · ice: winter only') : '';
    return `${(zh ? SEASON_ZH : SEASON_EN)[sn] || ''} ${hh}:${mm}${iceNote}`;
  }
  function renderWhere() {
    const def = game.spotDef;
    if (!def) return;
    const zh = profile.settings.lang !== 'en';
    const tlFolded = hudPods.isFolded('tl', currentHudPodCtx());
    tl.classList.toggle('tl-folded', tlFolded);
    if (tlFolded) cond.classList.remove('open');
    where.innerHTML = '';
    const pref = (profile.reelPref || {})[def.id] || null;
    const tk = tackleFor(def.id, game.modeId, pref);
    const ln = lineFor(game.modeId);
    // the method switch: one segmented control, only when the swim has more than one
    const methods = def.modes.length > 1
      ? h('span', { class: 'chip seg2', role: 'group', 'aria-label': zh ? '钓法' : 'Method' },
        ...def.modes.map((m) => h('button', { class: m === game.modeId ? 'on' : '', onclick: () => { if (m === game.modeId) return; game.setMode(m); renderWhere(); renderRail(); coach.start(m); sfx.click(); } }, modeShort(m))))
      : h('span', { class: 'chip on' }, modeShort(game.modeId));
    // the tackle in hand, said once: rod, then line. A click opens the tackle box.
    let rig = null;
    if (game.modeId === 'sea' && game.mode && game.mode.rigs) {
      // at sea the rig is the choice: jig, live bait or topwater (B cycles it)
      const RN = { jig: ['铁板', 'Jig'], live: ['活饵', 'Live bait'], topwater: ['水面系', 'Topwater'] };
      rig = h('span', { class: 'chip seg2', role: 'group', 'aria-label': zh ? '钓组' : 'Rig' },
        ...game.mode.rigs.map((k) => h('button', { class: k === game.mode.rig ? 'on' : '', onclick: () => { if (game.mode.setRig(k) !== false) { sfx.click(); renderWhere(); } } }, (RN[k] || [k, k])[zh ? 0 : 1])));
    } else if (game.modeId === 'lure' && tk && tk.reel) {
      // lure swims: the reel is the player's choice — spinning or baitcaster
      const cur = tk.reel.kind;
      const pick = (k) => {
        if (k === cur) return;
        const m = game.mode;
        if (m && !['ready', 'retrieve'].includes(m.state)) { ui.toast(zh ? '先把手上这条处理完再换轮。' : 'Finish with this one before changing reels.'); return; }
        profile.reelPref = { ...(profile.reelPref || {}), [def.id]: k }; save();
        game.setMode('lure'); renderWhere(); sfx.click();
        ui.toast(L(REEL_KINDS[k], 'noteZh', 'noteEn'));
      };
      rig = h('span', { class: 'chip seg2', role: 'group', 'aria-label': zh ? '渔轮' : 'Reel' },
        ...['spin', 'bait'].map((k) => h('button', { class: k === cur ? 'on' : '', title: L(REEL_KINDS[k], 'noteZh', 'noteEn'), onclick: () => pick(k) }, L(REEL_KINDS[k]))));
    }
    const fishing = ['tai', 'lure', 'sea', 'fly', 'ice'].includes(game.modeId);
    const rodName = tk ? (zh ? tk.zh : tk.en).split(' · ')[0] : '';
    const lineName = ln ? L(ln, 'zh', 'en').split(' · ')[0] : '';
    const tackleChip = fishing && (rodName || lineName)
      ? h('button', { class: 'chip tk', title: zh ? '打开钓具箱' : 'Open the tackle box', onclick: () => { sfx.click(); ui.tackle(); } }, [rodName, lineName].filter(Boolean).join(' · '))
      : null;

    // Offshore boat deck station & sea-zone selector pills (harbor)
    let seaStationChip = null, seaZoneChip = null;
    if (game.spot && game.spot.deckStations && game.spot.setStation) {
      const curSt = game.spot.stationId || 'port';
      const ST_LABELS = { port: ['左舷', 'Port'], stern: ['船尾', 'Stern'], bow: ['船头', 'Bow'] };
      const stIds = Array.isArray(game.spot.deckStations) ? game.spot.deckStations.map((s) => s.id) : Object.keys(game.spot.deckStations);
      seaStationChip = h('span', { class: 'chip seg2', role: 'group', title: zh ? '切换游艇甲板钓位' : 'Switch boat deck station' },
        ...stIds.map((sid) => h('button', {
          class: sid === curSt ? 'on' : '',
          onclick: () => { if (sid !== curSt) { sfx.click(); game.spot.setStation(sid); renderWhere(); } }
        }, (ST_LABELS[sid] || [sid, sid])[zh ? 0 : 1])));
    }
    if (game.spot && game.spot.seaZones && game.spot.setSeaZone) {
      const curZn = game.spot.seaZoneId || 'kuroshio';
      const ZN_LABELS = { reef: ['近海暗礁', 'Reef 38m'], kuroshio: ['黑潮锋面', 'Kuroshio 70m'], trench: ['深海海沟', 'Trench 130m'] };
      const znIds = Array.isArray(game.spot.seaZones) ? game.spot.seaZones.map((z) => z.id) : Object.keys(game.spot.seaZones);
      seaZoneChip = h('span', { class: 'chip seg2', role: 'group', title: zh ? '航行切换不同水深海域' : 'Cruise to offshore depth zone' },
        ...znIds.map((zid) => h('button', {
          class: zid === curZn ? 'on' : '',
          onclick: () => {
            const m2 = game.mode;
            if (m2 && ['fight', 'landing'].includes(m2.state)) { ui.toast(zh ? '先把这条大鱼起水再换海域！' : 'Land this fish before changing zones!'); return; }
            sfx.click(); game.spot.setSeaZone(zid); if (m2 && m2.reset) m2.reset(); renderWhere(); paintCond(true);
          }
        }, (ZN_LABELS[zid] || [zid, zid])[zh ? 0 : 1])));
    }

    let neighborZoneChip = null;
    if (game.spot && game.spot.pondZones && game.spot.setPondZone) {
      const curPz = game.spot.pondZoneId || 'fresh';
      neighborZoneChip = h('span', { class: 'chip seg2', role: 'group', title: zh ? '切换淡水锦鲤塘与海水海鲜池' : 'Switch between Freshwater Pond and Saltwater Pool' },
        ...game.spot.pondZones.map((pz) => h('button', {
          class: pz.id === curPz ? 'on' : '',
          onclick: () => {
            if (pz.id === curPz) return;
            sfx.click();
            game.spot.setPondZone(pz.id);
            if (game.mode && game.mode.reset) game.mode.reset();
            renderWhere();
          }
        }, zh ? pz.zh : pz.en)));
    }

    const pipChip = fishing
      ? h('button', {
        class: `chip pip-toggle ${game.pipOn ? 'on' : ''}`,
        title: zh ? '开关漂相/水下特写窗（快捷键 P）' : 'Toggle close-up inset camera (Key P)',
        onclick: () => { sfx.click(); game.pipOn = !game.pipOn; renderWhere(); }
      }, zh ? (game.pipOn ? '特写' : '特写:关') : (game.pipOn ? 'PiP' : 'PiP:Off'))
      : null;

    const polarizedChip = (fishing || game.modeId === 'raid')
      ? h('button', {
        class: `chip pol-toggle ${game.polarized ? 'on' : ''}`,
        title: zh ? '偏振墨镜（快捷键 Shift+G）：压暗水面反光，看清水下鱼影与草边' : 'Polarized sunglasses (Shift+G): cut surface glare to spot fish & cover',
        onclick: () => { sfx.click(); if (game.setPolarized) game.setPolarized(!game.polarized); renderWhere(); }
      }, zh ? (game.polarized ? '偏振:开' : '偏振镜') : (game.polarized ? 'Polar:On' : 'Polar'))
      : null;

    const raidInfo = (game.modeId === 'raid' && game.social && typeof game.social.raidInfo === 'function')
      ? game.social.raidInfo()
      : null;
    const rawOwner = raidInfo && String(raidInfo.name || raidInfo.ownerName || raidInfo.owner || '').trim();
    const swimName = rawOwner
      ? (zh
          ? (rawOwner.endsWith('的鱼塘') ? rawOwner : `${rawOwner}的鱼塘`)
          : (/pond$/i.test(rawOwner) ? rawOwner : `${rawOwner}'s Pond`))
      : L(def);
    const tlFoldBtn = h('button', {
      type: 'button',
      class: 'hud-fold-btn tl-fold-btn tiny-ok',
      title: zh ? (tlFolded ? '展开详情' : '收拢详情') : (tlFolded ? 'Expand details' : 'Collapse details'),
      'aria-expanded': tlFolded ? 'false' : 'true',
      onclick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        sfx.click();
        toggleHudFold('tl');
        renderWhere();
        paintCond(true);
      }
    }, tlFolded ? '▾' : '▴');

    const petDef = PET_COMPANIONS[getActivePetId()] || PET_COMPANIONS.shiba;
    const petOn = typeof isShorePetOn === 'function' ? isShorePetOn() : true;
    const petPill = !tlFolded ? h('button', {
      type: 'button',
      class: 'chip fida-wf-petpill',
      'data-wf-jump': 'pets',
      title: zh ? '打开萌宠坊，切换岸边陪钓' : 'Open pet wardrobe / shore companion',
      onclick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        sfx.click();
        if (ui.jumpTo) ui.jumpTo('pets');
        else ui.openPetWardrobe();
      }
    }, zh
      ? `🐾 ${petDef.zh}${petOn ? '陪钓' : '未出战'} ▸`
      : `🐾 ${petDef.en}${petOn ? '' : ' off'} ▸`) : null;

    put(where,
      h('div', { class: 'where-head' },
        h('div', { class: 'name' }, tlFolded ? `📍 ${swimName} · ${modeShort(game.modeId)}` : swimName),
        tlFoldBtn),
      !tlFolded && h('div', { class: 'chips' },
        h('span', { class: 'chip clockchip', title: zh ? '钓场时刻（设置里可调一天时长）' : 'Time at the swim (day length in Settings)' }, clockText()),
        petPill, methods, rig, neighborZoneChip, seaStationChip, seaZoneChip, tackleChip, pipChip, polarizedChip));
    bumpHudGeom();
  }

  /* ---------- top right: the purse & active meal buff ---------- */
  function renderLedger() {
    const t = T();
    const idt = IDENTITIES.find((i) => i.id === profile.identity);
    const heat = heatNow();
    const zh = profile.settings.lang !== 'en';
    const mb = activeMealBuff();
    let buffHtml = '';
    if (mb) {
      const remSec = Math.max(0, Math.ceil((mb.until - Date.now()) / 1000));
      const mm = Math.floor(remSec / 60), ss = String(remSec % 60).padStart(2, '0');
      const desc = (zh ? mb.descZh : mb.descEn) || '';
      const bImg = buffEmblemUrl(mb.school || mb.key || mb.id || 'calm');
      const icoHtml = bImg ? `<img class="buff-ico-img" src="${bImg}" alt=""/>` : `<i>${mb.icon || '★'}</i>`;
      buffHtml = `<span class="it meal-buff" style="--mb:${mb.color || '#d8a848'}" title="${desc.replace(/"/g, '&quot;')}">${icoHtml}<b>${zh ? mb.titleZh : mb.titleEn}</b><small>${mm}:${ss}</small></span>`;
    }
    const coinTxt = isDev && profile.coins >= 99999999 ? '∞' : fmt(profile.coins);
    const rkBadge = rankBadgeUrl(profile.rank || 0);
    const rankImgHtml = rkBadge ? `<img class="rk-ico-img" src="${rkBadge}" alt=""/>` : '';
    const html = [
      buffHtml,
      idt ? `<span class="badge-id" style="background:${idt.color}">${idt.id === 'guest' ? (zh ? '访客' : 'Guest') : idt.id}</span>` : '',
      `<span class="it coins wealth-entry" title="${zh ? '打开赚钱/充值中心' : 'Open Earn/TopUp Hub'}">${ICON.coin}<span>${coinTxt}</span><b class="wealth-plus">+</b></span>`,
      `<span class="it heat" title="${t.heat} ${Math.round(heat * 100)}%" aria-label="${t.heat} ${Math.round(heat * 100)}%">${ICON.heat}<span class="hb"><i style="width:${Math.round(heat * 100)}%"></i></span></span>`,
      `<span class="rank">${rankImgHtml}${L(RANKS[profile.rank])}</span>`
    ].join('');
    if (ledger._h !== html) {
      ledger.innerHTML = html;
      ledger._h = html;
      const coinEl = ledger.querySelector('.it.coins');
      if (coinEl) {
        coinEl.classList.add('wealth-entry');
        coinEl.onclick = (e) => { e.stopPropagation(); sfx.click(); ui.openWealthHub('topup'); };
      }
      bumpHudGeom();
    }
  }

  /* ---------- semantic action blocks (zero "More" menus, unified 1-door "渔具" hub) ----------
     metabar (top-right utility pill): [导航] · [净屏] · [操控] · [换钓点] · [拍照] · [设置]
     rail    (right-edge 2 blocks):
       1. g-fish (作钓与渔具组): [渔具 (我的/商店全品类)] · [打窝(N)] · [雷管(N)]
       2. g-grow (收获与养成组): [鱼塘/缸] · [图鉴] · [任务/赛] · [钓赛] · [质检] */
  const zhNow = () => profile.settings.lang !== 'en';
  const meta = (fn, ...a) => (ui.meta && typeof ui.meta[fn] === 'function' ? ui.meta[fn](...a) : null);
  const fishingNow = () => ['tai', 'lure', 'sea', 'fly', 'ice'].includes(game.modeId);
  const controlLang = () => (zhNow() ? 'zh' : 'en');
  const syncHudPods = () => { renderWhere(); renderRail(); bumpHudGeom(); };
  const setZenHud = (on) => {
    hudPods.setZen(on);
    syncHudPods();
  };
  const toggleZenHud = () => setZenHud(!hudPods.isZen());
  let effectiveRailDrawerFolded = false;
  const selectedControlScheme = () => normalizeControlSchemeSlimshi(controlMode.selectedScheme());
  const effectiveControlScheme = () => normalizeControlSchemeSlimshi(controlMode.effectiveScheme());
  const controlModeBadge = () => controlSchemeShortLabelSlimshi(effectiveControlScheme(), controlLang());
  const controlModeFullLabel = () => controlSchemeMetaSlimshi(effectiveControlScheme(), controlLang()).live;
  const isTouchScheme = () => effectiveControlScheme() === 'touch';
  const isMouseOnlyScheme = () => effectiveControlScheme() === 'mouse';
  const isKeyboardOnlyScheme = () => effectiveControlScheme() === 'keyboard';
  const isKbMouseScheme = () => effectiveControlScheme() === 'kbmouse';
  const keyboardCapsVisible = () => showKeyboardCapsSlimshi(effectiveControlScheme());
  const injectKeyTap = (code) => {
    if (!game.input || !game.input.keyPressed) return;
    game.input.keyPressed.add(code);
  };
  ui.openWealthHub = (tab = 'all') => openWealthHub({ ui, game, initialTab: tab });
  rail.add({ id: 'armory', group: 'fish', order: 10, icon: ICON.tackle, label: () => (zhNow() ? '渔具' : 'Gear & Shop'), count: () => baitBucket.total() || null, run: () => ui.armory('mine', 'all') });
  rail.add({
    id: 'pets',
    group: 'fish',
    order: 12,
    icon: '🐾',
    label: () => (zhNow() ? '萌宠' : 'Pets'),
    run: () => (ui.jumpTo ? ui.jumpTo('pets') : ui.openPetWardrobe())
  });
  rail.add({
    id: 'wealth',
    group: 'grow',
    order: 5,
    icon: WEALTH_ICON_SVG,
    label: () => (zhNow() ? '赚钱/充值' : 'Earn/TopUp'),
    count: () => wealthClaimableCount({ ui, profile }) || null,
    hot: () => !!wealthClaimableCount({ ui, profile }),
    goldDot: true,
    run: () => openWealthHub({ ui, game, initialTab: 'all' })
  });
  rail.add({ id: 'chum', group: 'fish', order: 25, icon: ICON.chum, label: () => T().actions.chum, count: () => profile.chum || 0, showZero: true, run: () => { game.doChum(); renderLedger(); renderRail(); }, when: fishingNow });
  rail.add({ id: 'blast', group: 'fish', order: 30, icon: ICON.boom, label: () => T().actions.dynamite, count: () => profile.dynamite || 0, showZero: true, muted: () => !(profile.dynamite > 0), run: () => { if (game.blast()) { renderRail(); renderLedger(); } } });

  rail.add({
    id: 'aquarium',
    group: 'grow',
    order: 10,
    icon: ICON.tank,
    label: () => (zhNow() ? '鱼塘/缸' : 'Pond/Tank'),
    count: () => (profile.dead && profile.dead.length) || 0,
    hot: () => !!(game.social && game.social.ownerAlertCount && game.social.ownerAlertCount() > 0),
    alertDot: () => !!(game.social && game.social.ownerAlertCount && game.social.ownerAlertCount() > 0),
    run: () => ui.aquarium()
  });
  rail.add({
    id: 'izakaya',
    group: 'grow',
    order: 15,
    icon: ICON.lantern,
    label: () => (zhNow() ? '深夜渔庄' : 'Night Bistro'),
    count: () => (ui.izakaya && ui.izakaya.pendingRewards ? ui.izakaya.pendingRewards() : 0) || null,
    hot: () => !!(ui.izakaya && ui.izakaya.pendingRewards && ui.izakaya.pendingRewards()),
    goldDot: true,
    run: () => { ui.closeModals && ui.closeModals(); ui.izakaya && ui.izakaya.open(); }
  });
  rail.add({ id: 'dex', group: 'grow', order: 20, icon: ICON.book, label: () => T().actions.dex, run: () => ui.dex() });
  rail.add({
    id: 'arena',
    group: 'grow',
    order: 22,
    icon: ICON.arena,
    label: () => (zhNow() ? '竞技房' : 'Arena'),
    run: () => ui.openArena && ui.openArena()
  });
  rail.add({
    id: 'photo',
    group: 'grow',
    order: 25,
    icon: ICON.camera,
    label: () => (zhNow() ? '摄影棚' : 'Studio'),
    when: () => !isFastProbeMode(),
    run: () => openPhotoMode({ game, ui, context: { source: 'swim' } })
  });
  rail.add({ id: 'tasks', group: 'grow', order: 40, icon: ICON.tasks, label: () => (zhNow() ? '任务/赛' : 'Quests'), count: () => meta('claimable') || 0, hot: () => !!meta('claimable'), goldDot: true, run: () => meta('open') });
  rail.add({ id: 'tours', group: 'grow', order: 45, icon: ICON.trophy, label: () => (zhNow() ? '钓赛' : 'Tourney'), run: () => { if (!(ui.meta && ui.meta.tour)) meta('tourList'); else meta('open'); } });
  rail.add({ id: 'review', group: 'grow', order: 50, icon: ICON.review, label: () => T().actions.review, run: () => ui.review() });
  rail.setDrawer({
    groups: ['grow'],
    folded: () => effectiveRailDrawerFolded,
    onToggle: () => {
      sfx.click();
      toggleHudFold('rail');
      renderRail();
    },
    label: ({ folded, zh }) => (zh ? (folded ? '展开 ❮' : '收纳 ❯') : (folded ? 'Expand ❮' : 'Tuck ❯'))
  });

  metabar.add({
    id: 'omninav',
    group: 'sys',
    order: 2,
    icon: '🧭',
    label: () => (zhNow() ? '导航' : 'Go'),
    run: () => { if (ui.toggleOmniNav) ui.toggleOmniNav(); }
  });
  metabar.add({
    id: 'zenhud',
    group: 'sys',
    order: 4,
    icon: '👁',
    label: () => (zhNow() ? '净屏' : 'Zen HUD'),
    run: () => toggleZenHud()
  });
  metabar.add({
    id: 'ctrlmode',
    group: 'sys',
    order: 8,
    icon: CONTROL_MODE_ICON_SVG,
    label: () => (zhNow() ? `操控 · ${controlModeBadge()}` : `Controls · ${controlModeBadge()}`),
    run: () => openControlModeModal()
  });
  metabar.add({ id: 'map', group: 'sys', order: 10, icon: ICON.map, label: () => T().actions.map, run: () => ui.map() });
  metabar.add({ id: 'photo', group: 'sys', order: 20, icon: ICON.camera, label: () => (zhNow() ? '拍照' : 'Photo'), run: () => ui.photo && ui.photo.toggle(true) });
  metabar.add({ id: 'settings', group: 'sys', order: 30, icon: ICON.gear, label: () => T().actions.settings, run: () => ui.settings() });
  function renderRail() { rail.render(); metabar.render(); bumpHudGeom(); }
  // one door for other modules: the zone decides which dock the button lands in
  ui.rail = {
    add: (spec) => (spec.zone === 'desk' ? metabar : rail).add(spec),
    remove: (rid) => { rail.remove(rid); metabar.remove(rid); },
    has: (rid) => rail.has(rid) || metabar.has(rid),
    render: renderRail, water: rail, desk: metabar
  };
  ui.renderRail = renderRail;
  ui.renderLedger = renderLedger;
  ui.openPhotoMode = (ctx = null) => openPhotoMode({ game, ui, context: ctx });

  /* ---------- the hint line ----------
     What the hands do now, as key caps and a few words (hints_slimshi.js). A line stays until
     the state it belongs to is over; an empty hint lets the last line linger a moment before
     it fades, so it can be read to the end. The first few times a line is seen it also carries
     the long sentence under it. Urgent lines (strike now, land it) are larger, warm, and pulse. */
  let hintKey = '', hintClear = null;
  const TEACH_TIMES = 3;
  function paintHint(key) {
    const zh = profile.settings.lang !== 'en';
    const lang = zh ? 'zh' : 'en';
    const scheme = effectiveControlScheme();
    const long = T().hints[key] || '';
    const steps = hintSteps(key, lang, long, scheme);
    hint.innerHTML = '';
    hint.className = '';
    if (!steps) return;
    const urgent = URGENT.has(key);
    const touch = scheme === 'touch';
    const W = root.clientWidth || engine.width;
    // a touch screen has no keyboard: a step that is only keys it does not have would be a lie
    const KEYBOARD_ONLY = /^(Wheel|C|R|T|B|V|Q|E)$/;
    let use = touch ? steps.filter(([k]) => !k || !k.split(' ').every((x) => KEYBOARD_ONLY.test(x))) : steps.slice();
    // the first steps are the ones the hand needs now; a small window keeps only those
    const room = W < 420 ? 2 : W < 560 ? 3 : W < 900 ? 4 : 6;
    if (use.length > room) use = use.slice(0, room);
    if (!use.length) use = steps.slice(0, 1);
    const row = h('div', { class: 'steps' }, ...use.map(([keys, words]) => h('span', { class: `step${keys ? '' : ' say'}` }, keys ? keyCaps(h, keys, lang, scheme) : null, h('span', { class: 'w' }, words))));
    hint.append(row);
    profile.hintSeen = profile.hintSeen || {};
    const seen = profile.hintSeen[key] || 0;
    if (!urgent && W >= 560 && seen < TEACH_TIMES && long && HINTS[lang] && HINTS[lang][key]) hint.append(h('div', { class: 'long' }, long));
    profile.hintSeen[key] = seen + 1; save();
    hint.classList.add('show');
    if (urgent) hint.classList.add('urgent');
    // a short pulse so a new instruction is noticed; restart the animation each time
    hint.classList.remove('pulse'); void hint.offsetWidth; hint.classList.add('pulse');
  }
  bus.on('hint', (key) => {
    if (key === hintKey) return;
    hintKey = key;
    clearTimeout(hintClear);
    if (!key) { hint.classList.add('fading'); hintClear = setTimeout(() => { if (!hintKey) { hint.innerHTML = ''; hint.className = ''; } }, 1800); return; }
    paintHint(key);
  });

  /* signals: a word in brush beside the inset (or high in the sky when there is none) */
  let sigTimer = null;
  function flashSignal(text, strike = false, ms = 1100) {
    signal.textContent = text;
    signal.classList.toggle('strike', strike);
    signal.classList.toggle('long', (text || '').length > 6);
    signal._sw = 0;
    signal.classList.remove('show'); void signal.offsetWidth;
    signal._sw = signal.offsetWidth || 200;
    signal.classList.add('show');
    clearTimeout(sigTimer);
    sigTimer = setTimeout(() => signal.classList.remove('show'), ms);
  }
  bus.on('signal', (type) => {
    const t = T();
    if (type === 'none') return;
    if (type === 'bite') { flashSignal(zhNow() ? '咬口！' : 'Bite!', true, 1200); return; }
    const txt = t.signals[type];
    if (!txt) return;
    flashSignal(type === 'dian' ? txt : `${txt}！`, type !== 'dian', type === 'dian' ? 800 : 1400);
  });
  bus.on('result', (key) => {
    const t = T();
    const msg = t.results[key];
    if (msg) ui.toast(msg, { tone: ['snap', 'lurker', 'spooled', 'unhook', 'straighten', 'early', 'late', 'miss'].includes(key) ? 'bad' : '' });
    if (['snap', 'lurker'].includes(key)) engine.grade.uniforms.uFlash.value = 0.15;
    F.reset();
  });
  bus.on('hooked', ({ c }) => {
    flashSignal(zhNow() ? '中鱼！' : 'Fish on!', true, 1300);
    F.hooked(c);
  });
  bus.on('fish-run', () => F.run());
  // the two beats of the end of a fight, said once each: it is tiring; land it now
  F.onBeat((kind) => {
    const zh = zhNow();
    if (kind === 'tiring') { flashSignal(zh ? '它累了' : 'It is tiring', false, 1300); sfx.tick(); }
    else if (kind === 'land') { flashSignal(zh ? '起鱼！' : 'Land it!', true, 1500); sfx.chime(); }
  });
  const GRADES = {
    zh: {
      edge: '贴着结构边，漂亮！', inside: '抛进结构里了', good: '好线圈', great: '漂亮的线圈！',
      early: '太早，没拉直', late: '晚了点', drop: '线掉下去了', mend: '补线', bottom: '到底了',
      through: '钻透了！', refuse: '鱼看了一眼，走了：飞蝇在拖', spook: '补线动静太大，鱼吓跑了',
      ledge: '正落水下深浅坎！巨物截杀区', lotusEdge: '紧贴荷叶打草洞，极佳！', whitewater: '打进礁边浪沫白水区！海鲈翻倍'
    },
    en: {
      edge: 'Tight to the cover. Perfect!', inside: 'Right into the cover', good: 'Nice loop', great: 'Beautiful loop!',
      early: 'Too early: the line had not straightened', late: 'A touch late', drop: 'The line fell', mend: 'Mend', bottom: 'Bottom',
      through: 'Through!', refuse: 'It looked and turned away: the fly was dragging', spook: 'That mend moved the fly. It spooked.',
      ledge: 'Right on the drop-off ledge!', lotusEdge: 'Tight to the lotus edge!', whitewater: 'Into the whitewater surf! 2× Seabass'
    }
  };
  bus.on('fly-meter', (v) => {
    if (!v) { flyMeter.classList.remove('on'); return; }
    flyMeter.classList.add('on');
    flyMeter.classList.toggle('fwd', v.dir > 0);
    const zh = zhNow();
    flyMeter.querySelector('.lab').textContent = v.dir < 0 ? (zh ? '后甩 · 拉直时松手' : 'Back cast · release as it straightens') : (zh ? '前送 · 再按住继续甩' : 'Forward · hold again to false-cast');
    // 0..1 is the loop unrolling; past 1 the line is straight and starts to sag
    const x = v.u < 1 ? v.u * 0.8 : 0.8 + Math.min(v.over, 1) * 0.2;
    flyMeter.querySelector('.fill').style.width = `${x * 100}%`;
    flyMeter.querySelector('.mark').style.left = `${x * 100}%`;
    flyMeter.classList.toggle('hot', v.dir < 0 && v.u >= 0.75 && v.over < 0.35);
    flyMeter.classList.toggle('late', v.dir < 0 && v.over >= 0.35);
  });
  bus.on('cast-grade', (k) => {
    const txt = (GRADES[profile.settings.lang] || GRADES.en)[k];
    if (txt) flashSignal(txt, k === 'great' || k === 'edge' || k === 'ledge' || k === 'lotusEdge' || k === 'whitewater', k === 'refuse' || k === 'spook' ? 2400 : 1400);
  });
  bus.on('fish-jump', () => flashSignal(zhNow() ? '跳了！松手' : 'It jumped! Ease off', true, 1300));

  /* ---------- the weigh slip ----------
     A slip from the Opus standard scale: the catch's name, what it weighs and measures, its
     Fida index with the grade said in a word, and where in the river of data it came from
     (the reach is the data's domain, the lot number is the task). The seal sits in its own
     corner of the header, so it never lands on the writing. */
  bus.on('reveal-ready', (c) => showCard(c));
  bus.on('landing', () => { F.reset(); bus.emit('hint', ''); });
  bus.on('landed', () => { F.reset(); bus.emit('hint', ''); });
  const GRADE = [[90, '极品', 'Prime'], [75, '良品', 'Fine'], [50, '合格', 'Fair'], [25, '次品', 'Poor'], [0, '废料', 'Scrap']];
  const escSvg = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function stampSvg(cc, zh) {
    // Double-ring Xuan-paper cinnabar seal: upright horizontal typography (zero textLength
    // glyph squashing and zero curved <textPath> CJK/Latin baseline collision).
    const rawTop = String((cc && cc.stamp) || (zh ? '标准过秤' : 'OPUS SCALE')).trim().replace(/\s+/g, ' ');
    const topLabel = zh
      ? rawTop.replace(/([A-Za-z])([\u4e00-\u9fff])/g, '$1 $2').slice(0, 12)
      : rawTop.toUpperCase().slice(0, 22);
    const topFs = zh
      ? (topLabel.length > 8 ? 7.8 : topLabel.length > 6 ? 8.6 : 9.6)
      : (topLabel.length > 16 ? 6.3 : topLabel.length > 12 ? 7.1 : 8.0);

    const rawMotto = String((cc && cc.stampLine) || (zh ? '足秤公道' : 'FAIR WEIGHT')).trim();
    let parts = [];
    if (zh) {
      const cleanZh = rawMotto.replace(/^[，。、·\s]+|[，。、·\s]+$/g, '');
      const segs = cleanZh.split(/[，。、·\s]+/).filter(Boolean);
      if (segs.length >= 2 && segs.length <= 3 && segs.every((x) => x.length <= 6)) {
        parts = segs;
      } else if (cleanZh.length <= 4) {
        parts = [cleanZh];
      } else if (cleanZh.length <= 10) {
        const mid = Math.ceil(cleanZh.length / 2);
        parts = [cleanZh.slice(0, mid), cleanZh.slice(mid)];
      } else {
        const third = Math.ceil(cleanZh.length / 3);
        parts = [cleanZh.slice(0, third), cleanZh.slice(third, third * 2), cleanZh.slice(third * 2, third * 3)];
      }
    } else {
      const sentences = rawMotto.replace(/\s+/g, ' ').split(/(?<=[.!?;])\s+/).filter(Boolean);
      const wrapLine = (str, maxCh) => {
        const out = [];
        let cur = '';
        for (const w of str.split(' ').filter(Boolean)) {
          const next = cur ? `${cur} ${w}` : w;
          if (next.length <= maxCh || !cur) cur = next;
          else { out.push(cur); cur = w; }
        }
        if (cur) out.push(cur);
        return out;
      };
      if (sentences.length >= 2 && sentences.length <= 3 && sentences.every((s) => s.length <= 18)) {
        parts = sentences;
      } else {
        parts = wrapLine(rawMotto.replace(/\s+/g, ' '), 18).slice(0, 3);
      }
    }

    const maxLen = parts.reduce((m, p) => Math.max(m, p.length), 0);
    const lineFs = zh
      ? (parts.length === 1 ? 14.2 : maxLen > 5 ? 9.8 : maxLen > 4 ? 10.8 : 12.2)
      : (parts.length >= 3 || maxLen > 15 ? 7.2 : 8.2);
    const lineStep = zh ? lineFs + 3.8 : lineFs + 3.0;
    const centerY = 67.2;
    const lines = parts.map((p, i, a) => {
      const y = (centerY + (i - (a.length - 1) / 2) * lineStep).toFixed(1);
      const ls = zh ? (p.length <= 3 ? '2.0' : '1.0') : '0.35';
      return `<text x="64" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="${lineFs}" letter-spacing="${ls}">${escSvg(p)}</text>`;
    }).join('');

    const starAt = (cx, cy, rOut, rIn) => {
      let pts = '';
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        const r = k % 2 === 0 ? rOut : rIn;
        pts += `${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)} `;
      }
      return `<polygon points="${pts.trim()}" fill="#b3352a"/>`;
    };
    const stars = `${starAt(50, 97.5, 3.0, 1.25)}${starAt(64, 99.5, 3.7, 1.55)}${starAt(78, 97.5, 3.0, 1.25)}`;

    return `<svg viewBox="0 0 128 128" aria-hidden="true">` +
      `<circle cx="64" cy="64" r="59" fill="rgba(179,53,42,0.03)" stroke="#b3352a" stroke-width="2.8"/>` +
      `<circle cx="64" cy="64" r="53.5" fill="none" stroke="#b3352a" stroke-width="1.1"/>` +
      `<line x1="26" y1="45.5" x2="102" y2="45.5" stroke="#b3352a" stroke-width="0.9" opacity="0.72"/>` +
      `<line x1="30" y1="88.5" x2="98" y2="88.5" stroke="#b3352a" stroke-width="0.9" opacity="0.72"/>` +
      `<g fill="#b3352a" font-family="'Noto Serif SC','Songti SC','STSong',Georgia,serif" font-weight="700">` +
      `<text x="64" y="36" text-anchor="middle" dominant-baseline="central" font-size="${topFs}" letter-spacing="${zh ? '0.6' : '0.45'}">${escSvg(topLabel)}</text>` +
      `${lines}</g>${stars}</svg>`;
  }
  let cardWeightRollGen = 0;
  const formatCardKg = (kg) => {
    const n = Math.max(0, Number(kg) || 0);
    return n >= 100 ? n.toFixed(1) : n.toFixed(2);
  };
  const stopCardWeightRoll = () => { cardWeightRollGen += 1; };
  const shimmerCardWeight = (el) => {
    if (!el || typeof el.animate !== 'function') return;
    try {
      el.animate([
        { filter: 'brightness(1)', textShadow: '0 0 0 rgba(212,168,70,0)' },
        { filter: 'brightness(1.48)', textShadow: '0 0 16px rgba(232,188,72,0.88), 0 0 3px rgba(255,236,180,0.95)' },
        { filter: 'brightness(1.06)', textShadow: '0 0 7px rgba(212,168,70,0.38)' }
      ], { duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' });
    } catch (_) { /* WAAPI optional */ }
  };
  function showCard(c) {
    const t = T(), cc = t.catchCard;
    const zh = zhNow();
    stopCardWeightRoll();
    card.innerHTML = '';
    F.reset();
    const isFish = c.kind === 'fish';
    let name, en, rar = null, rarIdx = 0, note = null;
    if (isFish) { const sp = SPECIES[c.id]; name = L(sp); en = zh ? sp.en : sp.zh; rar = rarityOf(c); rarIdx = Math.max(0, RARITY.indexOf(rar)); }
    else if (c.kind === 'junk') { const j = JUNK[c.id]; name = L(j); en = zh ? j.en : j.zh; note = cc.junkNote; }
    else if (c.kind === 'shiba') { name = L(SPECIALS.shiba); en = zh ? 'Shiba' : '旺柴'; note = cc.shibaNote; rar = RARITY[4]; rarIdx = 4; }
    const after = h('div', { class: 'after', 'aria-live': 'polite' });
    const stamp = h('div', { class: 'stamp', html: stampSvg(cc, zh) });
    const lot = isFish && c.task ? String(c.task.id).replace(/^[a-z]+_/, '').toUpperCase().replace(/^(..)(..)/, '$1-$2') : null;
    const q = c.q == null ? null : Math.round(c.q);
    const rarityNum = Math.max(Number(c.rarity) || 0, rarIdx);
    const isKingCatch = isFish && ((q != null && q >= 88) || rarityNum >= 3);
    card.classList.toggle('king-catch', isKingCatch);
    const kingCrest = isKingCatch && RARE_FISH_KING_CREST_URL
      ? h('div', { class: 'king-crest', title: zh ? '魚王臻品徽记' : 'Rare Fish King Crest' },
          h('img', {
            src: RARE_FISH_KING_CREST_URL,
            alt: zh ? '魚王徽记' : 'Fish King Crest',
            onerror: (e) => { const p = e.currentTarget.parentElement; if (p) p.remove(); }
          }))
      : null;
    const sealsBox = h('div', { class: 'card-seals' }, kingCrest, stamp);
    const grade = q == null ? null : GRADE.find(([min]) => q >= min);
    const fidaBar = h('i');
    const reach = isFish && c.task && DOMAIN_NAME[c.task.domain] ? DOMAIN_NAME[c.task.domain][zh ? 0 : 1] : (isFish && c.task ? c.task.domain : null);
    const kgStr = formatCardKg(c.weightKg);
    const rollTrophy = !isFastProbeMode() && isFish && (rarityNum >= 3 || (Number(c.rarity) || 0) >= 3 || (Number(c.weightKg) || 0) >= 5 || !!c.isRecord);
    const kgNum = h('span', {
      class: 'kg-roll',
      style: {
        display: 'inline-block',
        minWidth: `${kgStr.length}ch`,
        textAlign: 'right',
        fontVariantNumeric: 'tabular-nums',
        ...(rollTrophy ? { color: '#6e4206' } : {})
      }
    }, rollTrophy ? formatCardKg(0) : kgStr);
    put(card,
      h('div', { class: 'ch' },
        h('div', { class: 'who' },
          h('div', { class: 'kind' },
            zh ? '宣纸过秤单' : 'Weigh Slip',
            lot && h('span', { class: 'no' }, `No. ${lot}`),
            isKingCatch && h('span', { class: 'king-pill' }, zh ? '👑 魚王臻品' : '👑 Prime Crest')),
          h('div', { class: needsUnifiedSerifTitle(name) ? 'name fida-rare-glyph-serif' : 'name' }, name),
          h('div', { class: 'en' }, en, rar && h('span', { class: `rar r${rarIdx}` }, L(rar)))),
        sealsBox),
      h('div', { class: 'stats' },
        h('div', {}, h('span', { class: 'k' }, cc.weight), h('b', {}, kgNum, h('small', {}, 'kg'))),
        isFish && h('div', {}, h('span', { class: 'k' }, cc.length), h('b', {}, c.lengthCm.toFixed(1), h('small', {}, 'cm'))),
        reach && h('div', {}, h('span', { class: 'k' }, zh ? '类别' : 'Domain'), h('b', { class: 'txt' }, reach)),
        isFish && c.onBait && h('div', {}, h('span', { class: 'k' }, zh ? '中钩饵' : 'Took'), h('b', { class: 'txt' }, SPECIES[c.onBait] ? L(SPECIES[c.onBait]) : c.onBait))),
      q != null && h('div', { class: 'fida' },
        h('div', { class: 'fl' }, h('span', { class: 'k' }, cc.fida), h('b', {}, String(q)), h('small', {}, '/ 100'), grade && h('em', { class: `g${grade[0]}` }, grade[zh ? 1 : 2])),
        h('div', { class: 'bar', role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': q, 'aria-label': cc.fida }, fidaBar, h('span', { class: 't50' }), h('span', { class: 't75' }), h('span', { class: 't90' })),
        isFish && h('div', { class: 'law' }, cc.law)),
      note && h('div', { class: 'noteline' }, note),
      h('div', { class: 'acts' }, ...cardActions(c, after)),
      after
    );
    requestAnimationFrame(() => {
      card.classList.add('on');
      card.scrollTop = 0;
      bumpHudGeom();
      setTimeout(() => { fidaBar.style.width = `${q || 0}%`; }, 150);
      setTimeout(() => { stamp.classList.add('on'); sfx.thud(); }, 700);
    });
    if (rollTrophy) {
      const gen = ++cardWeightRollGen;
      const target = Math.max(0, Number(c.weightKg) || 0);
      const t0 = performance.now();
      const dur = 750;
      let lastTick = -1;
      const step = (now) => {
        if (gen !== cardWeightRollGen) return;
        const u = Math.min(1, (now - t0) / dur);
        const eased = 1 - (1 - u) * (1 - u) * (1 - u);
        kgNum.textContent = formatCardKg(target * eased);
        const tickIdx = Math.floor((now - t0) / 90);
        if (u < 1 && tickIdx > 0 && tickIdx !== lastTick) {
          lastTick = tickIdx;
          sfx.tick && sfx.tick();
        }
        if (u < 1) {
          requestAnimationFrame(step);
          return;
        }
        kgNum.textContent = formatCardKg(target);
        shimmerCardWeight(kgNum.parentElement || kgNum);
        if (sfx.chime) sfx.chime();
        else if (sfx.coin) sfx.coin();
      };
      requestAnimationFrame(step);
    }
    renderLedger();
  }

  /* what to do with it: one row for the three plain ends (sell, keep, let go), one for the
     three that make something of it (review its data, chum, a dish) */
  function cardActions(c, after) {
    const t = T(), cc = t.catchCard;
    const zh = zhNow();
    let gone = false;
    const done = (choice, opts = null) => {
      if (gone) return;
      gone = true;
      const wantGuard = Boolean(opts && opts.guardTank);
      const msg = applyChoice(c, choice);
      if (choice === 'keep' || choice === 'adopt') {
        const newest = profile.aquarium && profile.aquarium[profile.aquarium.length - 1];
        const isSalt = c.kind === 'fish' && isSaltwaterFish(c.id);
        if (wantGuard && newest && c.kind === 'fish') {
          newest.guarded = true;
          if (game.social && game.social.toggleGuard) {
            Promise.resolve(game.social.toggleGuard(newest, true)).catch(() => {});
          }
        }
        profile.settings.aqMode = (wantGuard && c.kind === 'fish') ? 'tank' : 'pond';
        profile.settings.aqWater = isSalt ? 'salt' : 'fresh';
        save();
      }
      if (msg) {
        const [k, v] = msg;
        after.textContent = wantGuard
          ? (zh ? '已直接锁入客厅室内生态巨缸（防偷防炸）！' : 'Protected directly inside your Indoor Giant Tank!')
          : (typeof cc[k] === 'function' ? cc[k](v) : cc[k]);
        if (choice === 'sell') sfx.coin(); else sfx.click();
      }
      card.querySelectorAll('.acts .btn').forEach((b) => { b.disabled = true; });
      renderLedger(); renderRail();
      setTimeout(closeCard, 900);
    };
    const out = [];
    if (c.kind === 'fish') {
      const dexCountNow = Object.keys(profile.dex || {}).length;
      const maxTankSlots = (game.social && game.social.pond && game.social.pond.slots)
        ? game.social.pond.slots
        : Math.min(8, 2 + Math.floor(dexCountNow / 6));
      const usedTankSlots = (profile.aquarium || []).filter((x) => x && x.guarded).length;
      out.push(h('button', { class: 'btn jade major major-keep', onclick: () => done('keep') }, zh ? '养进鱼塘' : 'Keep in Pond'));
      out.push(h('button', {
        class: 'btn cook major major-cook',
        onclick: () => {
          if (gone) return;
          gone = true;
          sfx.click();
          card.classList.remove('on');
          hud.classList.add('cooking');
          game.startCook(c);
        }
      }, zh ? '下厨做菜' : 'Cook Dish'));
      out.push(h('button', { class: 'btn seal major major-sell', onclick: () => done('sell') }, `${zh ? '卖掉' : 'Sell'} +${fmt(sellValue(c))}`));
      if (!isFastProbeMode() && usedTankSlots < maxTankSlots) {
        out.push(h('button', {
          class: 'btn jade utility',
          title: zh ? `直接锁入客厅室内生态巨缸（${usedTankSlots}/${maxTankSlots}，100% 防偷防炸）` : 'Lock directly into Indoor Giant Tank (100% raid-proof)',
          onclick: () => done('keep', { guardTank: true })
        }, zh ? `锁入巨缸 (${usedTankSlots}/${maxTankSlots})` : `To Giant Tank`));
      }
      out.push(h('button', { class: 'btn jade utility', onclick: () => ui.review(c.task.review, () => { c.reviewed = true; showCard(c); }), disabled: c.reviewed }, c.reviewed ? (zh ? '已质检' : 'Reviewed') : cc.review));
      if (!isFastProbeMode()) {
        out.push(h('button', {
          type: 'button',
          class: 'btn utility card-photo-btn',
          onclick: () => {
            sfx.click && sfx.click();
            openPhotoMode({ game, ui, context: { source: 'card', catchItem: c } });
          }
        }, zh ? '📷 鱼拓留影' : '📷 Photo'));
      }
      out.push(h('button', { class: 'btn utility', onclick: () => done('chum') }, `${cc.chum} +${chumValue(c)}`));
      out.push(h('button', { class: 'btn utility', onclick: () => done('release') }, cc.release));
      // a small fish of a known bait species can go in the bait bucket
      if (baitBucket.asBait(c)) {
        out.push(h('button', { class: 'btn utility', onclick: () => { if (gone) return; gone = true; const n = baitBucket.add(c.id, 1); after.textContent = zh ? `放进饵桶了，${n} 条` : `In the bait bucket, ${n}`; renderLedger(); renderRail(); setTimeout(closeCard, 900); } }, zh ? '放进饵桶' : 'To the bait bucket'));
      }
      // at sea a small fish can go in the live well and become bait for something bigger
      if (game.modeId === 'sea' && game.mode && game.mode.canLiveBait && game.mode.canLiveBait(c)) {
        game.liveWellButton = true;
        out.push(h('button', { class: 'btn jade wide utility', onclick: () => { if (gone) return; gone = true; game.mode.addLiveBait(c); after.textContent = zh ? '放进活舱了：按 B 换活饵钓组' : 'In the live well: press B for the live-bait rig'; sfx.splash(0.3); renderLedger(); setTimeout(closeCard, 900); } }, zh ? '放活舱做饵' : 'Live well (bait)'));
      }
    } else if (c.kind === 'dead') {
      if (c.carcass && game.social) {
        out.push(h('button', { class: 'btn seal', onclick: async (e) => { e.currentTarget.disabled = true; const got = await game.social.sellCarcass(c); if (got) { c.carcass = null; after.textContent = cc.soldFor(got); } renderLedger(); setTimeout(closeCard, 900); } }, `${cc.sell} +${fmt(c.price || 0)}`));
      } else {
        out.push(h('button', { class: 'btn seal', onclick: () => done('sell') }, `${zh ? '折价变卖' : 'Sell discounted'} +${fmt(sellValue(c))}`));
      }
      out.push(h('button', { class: 'btn jade', onclick: () => done('chum') }, `${zh ? '剁制重窝' : 'Heavy chum'} +${chumValue(c)}`));
      if (SPECIES[c.id]) {
        out.push(h('button', { class: 'btn cook', onclick: () => { if (gone) return; gone = true; sfx.click(); card.classList.remove('on'); hud.classList.add('cooking'); game.startCook(c); } }, zh ? '重火做熟食' : 'Braise / Fry'));
      }
      out.push(h('button', { class: 'btn', disabled: true, title: zh ? '已翻肚的死鱼不能放进活水鱼塘或放流' : 'Dead fish cannot be kept alive or released' }, zh ? '已翻肚(禁入塘)' : 'Dead (no tank)'));
      out.push(h('button', { class: 'btn', onclick: () => done('discard') }, zh ? '清理丢弃' : 'Discard'));
    } else if (c.kind === 'shiba') {
      out.push(h('button', { class: 'btn seal', onclick: () => done('adopt') }, cc.adopt));
      out.push(h('button', { class: 'btn', onclick: () => done('release') }, cc.release));
    } else {
      if (c.carcass && game.social) out.push(h('button', { class: 'btn seal', onclick: async (e) => { e.currentTarget.disabled = true; const got = await game.social.sellCarcass(c); if (got) { c.carcass = null; after.textContent = cc.soldFor(got); } renderLedger(); setTimeout(closeCard, 900); } }, `${cc.sell} +${fmt(c.price || 0)}`));
      out.push(h('button', { class: 'btn', onclick: () => done('discard') }, zh ? '扔掉' : 'Throw away'));
    }
    return out;
  }
  /* the kitchen picker and the serve/banquet dual-reward panel over the cook scene */
  const cookUi = h('div', { id: 'cookui', class: 'hidden' });
  root.append(cookUi);
  bus.on('cook-ready', (c) => {
    const zh = profile.settings.lang !== 'en';
    const sp = SPECIES[c.id];
    const fishZh = sp ? sp.zh : '', fishEn = sp ? sp.en : '';
    hud.classList.add('cooking');
    cookUi.className = 'pick';
    cookUi.innerHTML = '';
    const start = (k, d) => {
      sfx.thud(); cookUi.className = 'cooking'; cookUi.innerHTML = '';
      put(cookUi, h('div', { class: 'now' }, dishName(d, c, zh ? 'zh' : 'en', fishZh, fishEn), h('span', { class: 'by' }, zh ? k.zh : k.en), h('span', { class: 'st' }, '★'.repeat(k.stars))), h('div', { class: 'step' }, ''));
      game.chooseCook(k.key, d.id);
    };
    put(cookUi,
      h('div', { class: 'ttl' }, c.kind === 'dead'
        ? (zh ? '趁鲜重火烹制（已自动过滤生食与清蒸）' : 'Cook heavy savory dish (raw/steamed excluded for dead fish)')
        : (zh ? '送去哪家主厨？每道名菜皆附带 20 分钟垂钓食补增益' : 'Choose a kitchen & dish — every dish grants a 20-min angling buff')),
      h('div', { class: 'cards' }, COOKS.map((k, i) => {
        const list = game.cook.dishesFor(c, k.key);
        const roomUrl = kitchenRoomUrl(k.key);
        return h('div', { class: `ck ${k.stars >= 5 ? 'five' : ''} ${list.length ? '' : 'none'}`, style: { animationDelay: `${i * 70}ms` } },
          roomUrl && h('div', { class: 'ck-room-banner' }, h('img', { src: roomUrl, alt: '', loading: 'lazy', onerror: (e) => e.currentTarget.parentElement.remove() })),
          h('b', {}, zh ? k.zh : k.en),
          h('span', { class: 'st' }, '★'.repeat(k.stars) + (k.stars >= 5 ? (zh ? ' 名厨' : ' Michelin') : '')),
          h('p', {}, zh ? k.noteZh : k.noteEn),
          list.length
            ? h('div', { class: 'dishes' }, list.map((d) => {
              const bf = dishBuffOf(d.id, c, { kitchen: k.key, stars: k.stars });
              const cardSrc = dishCardUrl(d.id);
              return h('button', { class: 'dish dish-rich', title: (zh ? d.stepsZh : d.stepsEn).join(' → '), onclick: () => start(k, d) },
                cardSrc && h('img', { class: 'dish-pic', src: cardSrc, alt: '', loading: 'lazy', onerror: (e) => { e.currentTarget.style.display = 'none'; } }),
                h('div', { class: 'dish-meta' },
                  h('span', { class: 'dn' }, dishName(d, c, zh ? 'zh' : 'en', fishZh, fishEn)),
                  bf && h('span', { class: 'dish-buff', style: { color: bf.color } }, `${bf.icon} ${zh ? bf.titleZh : bf.titleEn} · ${zh ? bf.descZh : bf.descEn}`),
                  h('small', {}, (zh ? d.stepsZh : d.stepsEn).slice(0, 3).join(' · '))));
            }))
            : h('p', { class: 'nodish' }, zh ? '这家不做此鱼（或需鲜活鱼）' : 'Not available for this catch'));
      })),
      h('button', { class: 'btn ghost back', onclick: () => { cookUi.className = 'hidden'; hud.classList.remove('cooking'); game.closeCook(); } }, zh ? '算了，放回鱼护' : 'Never mind'));
  });
  bus.on('cook-step', (s) => {
    const el = cookUi.querySelector('.step');
    if (!el) return;
    const zh = profile.settings.lang !== 'en';
    el.textContent = `${s.i + 1}/${s.n}  ${zh ? s.zh : s.en}`;
    el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
  });
  bus.on('cook-done', (kitchenKey, c, dishId) => {
    const zh = zhNow();
    const kKey = kitchenKey || 'siji';
    const dId = dishId || (game.cook && game.cook.dish && game.cook.dish.id) || 'qingzheng';
    const bf = dishBuffOf(dId, c, { kitchen: kKey });
    cookUi.className = 'done cook-done-panel';
    cookUi.innerHTML = '';
    const finishCook = () => {
      cookUi.className = 'hidden';
      hud.classList.remove('cooking');
      game.closeCook();
      renderLedger();
      renderRail();
    };
    put(cookUi,
      h('div', { class: 'paper cook-reward-card' },
        bf && h('div', { class: 'cr-head' },
          h('span', { class: 'cr-ico' }, bf.icon),
          h('div', {},
            h('b', {}, zh ? `佳肴出锅 · 【${bf.titleZh}】` : `Dish Ready · ${bf.titleEn}`),
            h('div', { class: 'cr-desc' }, zh ? bf.descZh : bf.descEn))),
        h('div', { class: 'cr-acts' },
          h('button', { class: 'btn seal', onclick: () => {
            sfx.coin();
            const res = grantMealBuff(dId, c, { kitchen: kKey });
            finishCook();
            const extra = res.coins > 0 ? (zh ? `，食神赏金 +${fmt(res.coins)}` : `, Bounty +${fmt(res.coins)}`) : res.chum > 0 ? (zh ? `，获赠秘制窝料 +${res.chum}` : `, Chum +${res.chum}`) : '';
            ui.toast(zh ? `已享用佳肴！激活 ${res.durationMin} 分钟【${bf.titleZh}】增益${extra}` : `Enjoyed! ${res.durationMin}m ${bf.titleEn} active${extra}`);
          } }, zh ? `自己享用（激活 20 分钟${bf ? bf.titleZh : '食补'}）` : 'Eat Now (20m Angling Buff)'),
          h('button', { class: 'btn jade', onclick: () => {
            sfx.coin();
            const res = hostBanquetReward(dId, c, { kitchen: kKey });
            finishCook();
            ui.toast(zh ? `已摆上自家鱼塘宴席！好客礼金 +${fmt(res.coins)}，并获 ${res.durationMin} 分钟余香增益` : `Set on courtyard banquet table! +${fmt(res.coins)} coins & ${res.durationMin}m buff`);
          } }, zh ? '摆上自家鱼塘设宴款待好友（领礼金 + 涨亲密度）' : 'Host on Pond Banquet Table (+Coins & Kinship)'))));
  });

  function closeCard() {
    stopCardWeightRoll();
    card.classList.remove('on');
    bumpHudGeom();
    game.closeReveal();
  }

  /* ---------- modals ---------- */
  function modal(build, { wide = false, onClose = null } = {}) {
    ui.modalOpen = true; game.uiBlock = true; game.paused = true;
    hud.classList.add('modal-open');
    const close = () => { el.remove(); ui.modalOpen = false; game.uiBlock = !!ui.screen; game.paused = false; hud.classList.toggle('modal-open', !!document.querySelector('#ui .modal')); renderLedger(); renderRail(); onClose && onClose(); };
    const paper = h('div', { class: 'paper', style: wide ? { width: 'min(900px, 100%)' } : {} });
    const el = h('div', { class: 'modal', onclick: (e) => { if (e.target === el) close(); } }, paper);
    paper.append(h('button', { class: 'x', 'aria-label': 'close', onclick: close }, '×'));
    build(paper, close);
    root.append(el);
    const onKey = (e) => { if (e.key === 'Escape') { close(); window.removeEventListener('keydown', onKey); } };
    window.addEventListener('keydown', onKey);
    return close;
  }

  ui.modal = modal; ui.h = h;

  if (typeof document !== 'undefined' && !document.getElementById('fida-ctrlmode-style')) {
    const st = document.createElement('style');
    st.id = 'fida-ctrlmode-style';
    st.textContent = `
.ctrlmode-sheet{display:flex;flex-direction:column;gap:12px}
.ctrlmode-summary{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start;justify-content:space-between;padding:12px 14px;border-radius:18px;background:linear-gradient(180deg,rgba(248,252,255,.92),rgba(234,242,249,.88));border:1px solid rgba(22,77,130,.12)}
.ctrlmode-summary b{display:block;font-size:15px;color:#163d67}
.ctrlmode-summary p{margin:4px 0 0;font-size:12.5px;line-height:1.55;color:#385b7a}
.ctrlmode-live{display:inline-flex;align-items:center;gap:8px;padding:8px 11px;border-radius:999px;background:rgba(22,77,130,.08);font:700 12px/1.2 var(--sans);color:#163d67}
.ctrlmode-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:8px}
.ctrlmode-card{display:flex;flex-direction:column;gap:6px;min-height:110px;padding:12px 13px;border-radius:16px;border:1px solid rgba(22,77,130,.12);background:rgba(255,255,255,.78);text-align:left;cursor:pointer}
.ctrlmode-card.on{border-color:#1a6bb0;box-shadow:0 0 0 2px rgba(26,107,176,.16)}
.ctrlmode-card .k{font:700 14px/1.35 var(--serif);color:#13283b}
.ctrlmode-card .s{font-size:12px;line-height:1.5;color:#4a6580}
.ctrlmode-guide{display:grid;gap:8px}
.ctrlmode-row{display:grid;grid-template-columns:minmax(76px,108px) 1fr;gap:10px;align-items:start;padding:9px 10px;border-radius:14px;background:rgba(255,255,255,.72);border:1px solid rgba(22,77,130,.10)}
.ctrlmode-row b{font-size:12px;color:#8a5a12;letter-spacing:.03em}
.ctrlmode-row span{font-size:13px;line-height:1.55;color:#163d67}
#ledger .it.coins.wealth-entry{position:relative;pointer-events:auto;cursor:pointer;padding-right:24px}
#ledger .it.coins.wealth-entry .wealth-plus{position:absolute;right:6px;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:#f3cf82;color:#191205;font:800 10px/1 var(--sans)}
#bc .modechips{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
#bc .modechips.hidden{display:none!important}
#bc .modechips .mchip{pointer-events:auto;border:1px solid rgba(22,77,130,.18);background:rgba(255,255,255,.78);color:#163d67;border-radius:999px;padding:5px 10px;font:700 11.5px/1.2 var(--serif);cursor:pointer}
#bc.tight .modechips .mchip{padding:4px 8px;font-size:10.5px}
@media (max-width:680px){
  .ctrlmode-row{grid-template-columns:1fr}
}
`;
    document.head.appendChild(st);
  }

  openControlModeModal = () => {
    modal((paper) => {
      paper.style.width = 'min(980px, 100%)';
      const zh = zhNow();
      const lang = controlLang();
      const body = h('div', { class: 'ctrlmode-sheet' });
      paper.append(
        h('h2', { style: { margin: '0 0 4px' } }, zh ? '操控方式与键位总览' : 'Control Scheme & Full Play Guide'),
        body
      );
      const paint = () => {
        const sel = selectedControlScheme();
        const eff = effectiveControlScheme();
        const rows = controlGuideRowsSlimshi(lang, eff);
        body.innerHTML = '';
        const foldTxt = controlMode.state.foldable
          ? (zh ? '已识别折叠屏内屏/近方屏触控布局。' : 'Foldable inner-screen layout detected.')
          : (zh ? '支持桌面、手机、平板与折叠屏之间无刷新切换。' : 'Switches live across desktop, phone, tablet, and foldables.');
        body.append(
          h('div', { class: 'ctrlmode-summary' },
            h('div', {},
              h('b', {}, zh ? '统一玩法模式选择' : 'Unified Control Scheme'),
              h('p', {}, zh
                ? '切换后会立即刷新顶部提示、战斗 HUD、右下大按钮、鼠标辅助芯片与触屏摇杆，无需重载。'
                : 'Switching updates hints, fight HUD, action button, mouse helper chips, and touch rig instantly without reloading.'),
              h('p', {}, foldTxt)
            ),
            h('span', { class: 'ctrlmode-live' }, CONTROL_MODE_ICON_SVG ? h('span', { html: CONTROL_MODE_ICON_SVG }) : null, controlModeFullLabel())
          ),
          h('div', { class: 'ctrlmode-options' }, CONTROL_SCHEMES_SLIMSHI.map((id) => {
            const metaInfo = controlSchemeMetaSlimshi(id, lang);
            const desc = id === 'auto'
              ? (zh ? '自动识别键鼠 / 触屏，并对折叠屏内外屏做专门判定。' : 'Auto-detects desktop vs touch, including foldable inner/outer screens.')
              : id === 'kbmouse'
                ? (zh ? '鼠标与键盘提示并排显示，桌面默认推荐。' : 'Shows both mouse and keyboard prompts side by side.')
                : id === 'keyboard'
                  ? (zh ? '纯键盘全流程可玩，零鼠标依赖。' : 'Full keyboard-only play with zero mouse dependence.')
                  : id === 'mouse'
                    ? (zh ? '纯鼠标单手玩，屏幕内补齐关键点击芯片。' : 'Single-hand mouse play with helper chips.')
                    : (zh ? '强制开启双拇指触屏控台，适合手机/折叠屏/平板。' : 'Forces full dual-thumb touch rig for phones, foldables, and tablets.');
            return h('button', {
              type: 'button',
              class: `ctrlmode-card${sel === id ? ' on' : ''}`,
              onclick: () => {
                controlMode.setScheme(id);
                controlMode.update({ width: root.clientWidth || engine.width, height: root.clientHeight || engine.height });
                renderAll();
                paint();
              }
            },
            h('span', { class: 'k' }, metaInfo.label),
            h('span', { class: 's' }, desc));
          })),
          h('div', { class: 'ctrlmode-guide' }, rows.map((row2) =>
            h('div', { class: 'ctrlmode-row' }, h('b', {}, row2.phase), h('span', {}, row2.how))
          ))
        );
      };
      paint();
    }, { wide: true });
  };
  ui.openControlModeModal = (...args) => openControlModeModal(...args);

  ui.openPetWardrobe = () => {
    const zh = zhNow();
    if (!document.getElementById('fida-pet-ward-style')) {
      const st = document.createElement('style');
      st.id = 'fida-pet-ward-style';
      st.textContent = `.fida-pet-ward{display:grid;grid-template-columns:minmax(220px,0.9fr) minmax(260px,1.1fr);gap:14px;align-items:stretch;max-height:min(78vh,720px);overflow:hidden}
.fida-pet-ward-stage{position:relative;border-radius:18px;overflow:hidden;background:radial-gradient(120% 90% at 50% 8%,#fff8ee 0%,#f3e4c8 42%,#d9c4a2 100%);height:min(42vh,380px);min-height:220px;max-height:420px}
.fida-pet-ward-stage canvas{width:100%;height:100%;display:block;touch-action:none;cursor:grab;object-fit:contain}
.fida-pet-ward-list{overflow:auto;display:flex;flex-direction:column;gap:8px;padding-right:2px}
.fida-pet-card{display:grid;grid-template-columns:88px 1fr;gap:10px;padding:10px 12px;border-radius:16px;background:rgba(255,255,255,.72);border:1px solid rgba(22,77,130,.12);cursor:pointer;text-align:left}
.fida-pet-card.on{border-color:#1a6bb0;box-shadow:0 0 0 2px rgba(26,107,176,.18)}
.fida-pet-card.locked{opacity:.78}
.fida-pet-card img{width:88px;height:64px;object-fit:cover;border-radius:10px;background:#efe4d4}
.fida-pet-card h4{margin:0 0 2px;font-size:14px}
.fida-pet-card p{margin:0;font-size:11.5px;line-height:1.35;color:#4a6580}
@media (max-width:720px){.fida-pet-ward{grid-template-columns:1fr;max-height:min(82vh,820px)}.fida-pet-ward-stage{height:min(34vh,280px);min-height:180px}}`;
      document.head.append(st);
    }
    let wardCleanup = () => {};
    modal((paper, close) => {
      paper.id = 'fida-pet-wardrobe-slimshi';
      paper.classList.add('fida-pet-ward-paper');
      paper.style.width = 'min(860px, 100%)';
      paper.append(h('h2', { style: { margin: '0 0 4px' } }, zh ? '🐾 萌宠坊' : '🐾 Pet Wardrobe'));
      paper.append(h('p', { style: { margin: '0 0 12px', fontSize: '13px', color: '#4a6580' } },
        zh ? '切换猫猫狗狗陪钓守塘。钓获指定鱼可免费解锁，或花费金币立即领养。' : 'Switch cat & dog companions. Unlock by catching the listed fish, or adopt with coins.'));

      let previewId = getActivePetId();
      const stage = h('div', { class: 'fida-pet-ward-stage' });
      const list = h('div', { class: 'fida-pet-ward-list' });
      const layout = h('div', { class: 'fida-pet-ward' }, stage, list);
      paper.append(layout);

      const cvs = document.createElement('canvas');
      stage.append(cvs);
      const ctx2d = cvs.getContext('2d');
      const aux = getSharedAuxRenderer();
      if (aux && aux.shadowMap) {
        aux.shadowMap.enabled = true;
        aux.shadowMap.type = THREE.PCFSoftShadowMap;
      }
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0xf2e5d0);
      const cam = new THREE.PerspectiveCamera(32, 1, 0.05, 12);
      cam.position.set(0.38, 0.62, 1.42);
      cam.lookAt(0, 0.18, 0);
      const bgCanvas = document.createElement('canvas');
      bgCanvas.width = 512; bgCanvas.height = 512;
      const bgx = bgCanvas.getContext('2d');
      const bgGrad = bgx.createRadialGradient(256, 150, 18, 256, 256, 270);
      bgGrad.addColorStop(0, '#fff7ef');
      bgGrad.addColorStop(0.36, '#f7e9d2');
      bgGrad.addColorStop(0.74, '#e3ccae');
      bgGrad.addColorStop(1, '#d6baa0');
      bgx.fillStyle = bgGrad;
      bgx.fillRect(0, 0, 512, 512);
      const bgTex = new THREE.CanvasTexture(bgCanvas);
      bgTex.colorSpace = THREE.SRGBColorSpace;
      const cyclorama = new THREE.Mesh(
        new THREE.PlaneGeometry(4.4, 3.2, 1, 1),
        new THREE.MeshBasicMaterial({ map: bgTex, depthWrite: false })
      );
      cyclorama.position.set(0, 1.12, -1.72);
      scene.add(cyclorama);
      scene.add(new THREE.HemisphereLight(0xfffbf4, 0x6d4e36, 1.02));
      const key = new THREE.DirectionalLight(0xfff8ef, 2.18);
      key.position.set(0.92, 2.36, 1.86);
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.bias = -0.00015;
      scene.add(key);
      const fill = new THREE.DirectionalLight(0xd5ecff, 1.00); fill.position.set(-1.95, 0.88, 1.34); scene.add(fill);
      const rim = new THREE.DirectionalLight(0xffdcb7, 2.18); rim.position.set(-0.28, 1.78, -2.04); scene.add(rim);
      const bounce = new THREE.DirectionalLight(0xfff0da, 0.46); bounce.position.set(0.22, -0.92, 0.68); scene.add(bounce);
      const kicker = new THREE.SpotLight(0xffffff, 1.10, 0, Math.PI * 0.26, 0.42, 1.2);
      kicker.position.set(-0.72, 1.48, 1.98);
      kicker.target.position.set(0, 0.18, 0);
      scene.add(kicker, kicker.target);
      const pivot = new THREE.Group(); scene.add(pivot);
      const PLINTH_H = 0.036;
      const pedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(0.155, 0.175, PLINTH_H, 48),
        new THREE.MeshStandardMaterial({ color: 0x3a2416, roughness: 0.58, metalness: 0.14 })
      );
      pedestal.position.y = -PLINTH_H * 0.5;
      pedestal.receiveShadow = true;
      scene.add(pedestal);
      const plinthRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.158, 0.007, 8, 48),
        new THREE.MeshStandardMaterial({ color: 0x6b4a28, roughness: 0.42, metalness: 0.22 })
      );
      plinthRim.rotation.x = Math.PI / 2;
      plinthRim.position.y = 0.001;
      plinthRim.receiveShadow = true;
      scene.add(plinthRim);
      const shadowCanvas = document.createElement('canvas');
      shadowCanvas.width = 256; shadowCanvas.height = 256;
      const shx = shadowCanvas.getContext('2d');
      const shGrad = shx.createRadialGradient(128, 128, 18, 128, 128, 120);
      shGrad.addColorStop(0, 'rgba(0,0,0,0.42)');
      shGrad.addColorStop(0.55, 'rgba(0,0,0,0.18)');
      shGrad.addColorStop(1, 'rgba(0,0,0,0)');
      shx.fillStyle = shGrad;
      shx.fillRect(0, 0, 256, 256);
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(0.38, 0.26),
        new THREE.MeshBasicMaterial({
          map: new THREE.CanvasTexture(shadowCanvas),
          transparent: true,
          opacity: 0.82,
          depthWrite: false
        })
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.002;
      scene.add(shadow);
      const syncStageSize = () => {
        const w = Math.max(220, Math.round(stage.clientWidth || 420));
        const h = Math.max(180, Math.round(stage.clientHeight || 320));
        if (cvs.width === w && cvs.height === h) return { w, h };
        cvs.width = w; cvs.height = h;
        cam.aspect = w / Math.max(1, h);
        cam.updateProjectionMatrix();
        if (aux && aux.setSize) aux.setSize(w, h, false);
        return { w, h };
      };
      syncStageSize();
      let built = null, yaw = -0.52, pitch = 0.06, dragId = null, lastX = 0, lastY = 0, raf = 0, live = true;

      const disposeBuilt = () => {
        if (!built) return;
        disposePetInstance(built.group);
        built = null;
      };
      const mountPreview = (id) => {
        disposeBuilt();
        built = buildPet(id);
        pivot.add(built.group);
        built.group.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(built.group);
        const sz = box.getSize(new THREE.Vector3());
        const ctr = box.getCenter(new THREE.Vector3());
        built.group.position.x -= ctr.x;
        built.group.position.z -= ctr.z;
        built.group.position.y -= box.min.y;
        const span = Math.max(0.22, sz.x, sz.y * 1.05, sz.z);
        cam.position.set(span * 0.30, span * 0.86, span * 2.05);
        cam.lookAt(0, sz.y * 0.48, 0);
        shadow.scale.set(Math.max(0.80, sz.x * 2.65), Math.max(0.78, sz.z * 2.45), 1);
        shadow.material.opacity = Math.max(0.52, Math.min(0.88, 0.70 + sz.y * 0.18));
      };
      const render = (ts) => {
        if (!live || !ctx2d) return;
        const { w, h } = syncStageSize();
        if (built && built.animate) built.animate(ts * 0.001, { excite: 0.22, perk: 0.45, pant: 0.2, tilt: Math.sin(ts * 0.0012) * 0.4 });
        pivot.rotation.set(pitch, yaw, 0);
        if (dragId == null) yaw += 0.0024;
        if (aux) {
          aux.setClearColor(0xf2e5d0, 1);
          aux.clear(true, true, false);
          aux.render(scene, cam);
          ctx2d.clearRect(0, 0, w, h);
          ctx2d.drawImage(aux.domElement, 0, 0, w, h);
        }
        raf = requestAnimationFrame(render);
      };
      mountPreview(previewId);
      raf = requestAnimationFrame(render);
      const onDown = (e) => { dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY; try { cvs.setPointerCapture(dragId); } catch (_) {} };
      const onMove = (e) => {
        if (dragId == null || e.pointerId !== dragId) return;
        yaw += (e.clientX - lastX) * 0.012;
        pitch = Math.max(-0.10, Math.min(0.22, pitch + (e.clientY - lastY) * 0.008));
        lastX = e.clientX; lastY = e.clientY;
      };
      const onUp = (e) => { if (e.pointerId === dragId) dragId = null; };
      cvs.addEventListener('pointerdown', onDown);
      cvs.addEventListener('pointermove', onMove);
      cvs.addEventListener('pointerup', onUp);
      cvs.addEventListener('pointercancel', onUp);

      const paintCards = () => {
        list.innerHTML = '';
        const active = getActivePetId();
        for (const id of PET_COMPANION_IDS) {
          const def = PET_COMPANIONS[id];
          const unlocked = isPetUnlocked(id);
          const fish = def.fishId ? SPECIES[def.fishId] : null;
          const fishName = fish ? (zh ? fish.zh : fish.en) : (zh ? '远海旺柴' : 'Lifebuoy Shiba');
          const typeTag = def.speciesType === 'cat' ? (zh ? '🐱 猫系' : '🐱 Cat') : (zh ? '🐕 犬系' : '🐕 Dog');
          const unlockLine = def.starter
            ? (zh ? '🎁 默认陪伴 · 钓获远海旺柴亦可' : '🎁 Starter companion')
            : (zh
              ? `🐟 钓获【${fishName}】免费解锁  或  🪙 ${def.coins} 金币立即领养`
              : `🐟 Catch ${fishName} free  or  🪙 ${def.coins} coins`);
          const card = h('button', {
            type: 'button',
            class: `fida-pet-card ${previewId === id ? 'on' : ''} ${unlocked ? '' : 'locked'}`,
            onclick: () => { previewId = id; mountPreview(id); paintCards(); }
          },
            h('img', { src: petPortraitCardUrl(id) || `./assets_slimshi/custom_slimshi/${def.cardStem || 'pet_card_shiba_lifebuoy'}_slimshi.jpg`, alt: def.zh }),
            h('div', {},
              h('h4', {}, `${def.emoji} ${zh ? def.zh : def.en}`),
              h('p', {}, `${typeTag} · ${unlocked ? (id === active ? (zh ? '正在出战' : 'On duty') : (zh ? '已领养' : 'Owned')) : (zh ? '未解锁' : 'Locked')}`),
              h('p', {}, zh ? def.personalityZh : def.personalityEn),
              h('p', {}, unlockLine)
            )
          );
          list.append(card);
          if (unlocked) {
            const go = h('button', {
              type: 'button',
              class: 'btn sm jade',
              style: { margin: '0 12px 8px 94px' },
              onclick: (e) => {
                e.stopPropagation();
                if (setActivePetId(id)) {
                  sfx.click && sfx.click();
                  if (game.aq && game.aq.refreshPet) game.aq.refreshPet();
                  ui.toast(zh ? `🐾 ${def.zh} 已出战陪钓守塘！` : `🐾 ${def.en} is now on duty!`);
                  paintCards();
                }
              }
            }, id === active ? (zh ? '✓ 当前出战' : '✓ On duty') : (zh ? '立即出战陪钓/守塘' : 'Send to pond'));
            list.append(go);
          } else if (def.coins > 0) {
            const buy = h('button', {
              type: 'button',
              class: 'btn sm seal',
              style: { margin: '0 12px 8px 94px' },
              onclick: (e) => {
                e.stopPropagation();
                const res = unlockPetWithCoins(id);
                if (res.ok) {
                  sfx.coin && sfx.coin();
                  setActivePetId(id);
                  if (game.aq && game.aq.refreshPet) game.aq.refreshPet();
                  ui.toast(zh ? `🪙 已领养 ${def.zh}！` : `🪙 Adopted ${def.en}!`);
                  paintCards();
                  renderLedger();
                } else {
                  sfx.wrong && sfx.wrong();
                  ui.toast(zh ? `金币不足，需要 ${def.coins}` : `Need ${def.coins} coins`, { tone: 'bad' });
                }
              }
            }, zh ? `🪙 ${def.coins} 金币立即领养` : `🪙 Adopt for ${def.coins}`);
            list.append(buy);
          }
        }
      };
      paintCards();

      const shoreFoot = h('div', { class: 'fida-wf-pet-foot' });
      const paintShoreFoot = () => {
        const on = typeof isShorePetOn === 'function' ? isShorePetOn() : true;
        shoreFoot.innerHTML = '';
        shoreFoot.append(
          h('button', {
            type: 'button',
            class: `btn ${on ? 'jade' : ''} fida-wf-shore-toggle`,
            'data-wf-shore': on ? '1' : '0',
            onclick: () => {
              sfx.click && sfx.click();
              if (typeof setShorePetOn === 'function') setShorePetOn(!on);
              if (game.aq && game.aq.refreshPet) game.aq.refreshPet();
              ui.toast(zh
                ? (!on ? '🐾 岸边陪钓已开启，回岸即可看见萌宠。' : '🐾 岸边陪钓已关闭。')
                : (!on ? '🐾 Shore companion on.' : '🐾 Shore companion hidden.'));
              paintShoreFoot();
            }
          }, zh ? `🐾 岸边陪钓开关 · ${on ? '开' : '关'}` : `🐾 Shore pet · ${on ? 'On' : 'Off'}`),
          h('button', {
            type: 'button',
            class: 'btn seal',
            'data-wf-jump': 'hud',
            onclick: () => {
              sfx.click && sfx.click();
              if (ui.jumpTo) ui.jumpTo('hud');
              else close();
            }
          }, zh ? '🎣 立即回岸垂钓' : '🎣 Back to shore now')
        );
      };
      paintShoreFoot();
      paper.append(shoreFoot);

      const wrapClose = () => {
        live = false;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        disposeBuilt();
        cvs.removeEventListener('pointerdown', onDown);
        cvs.removeEventListener('pointermove', onMove);
        cvs.removeEventListener('pointerup', onUp);
        cvs.removeEventListener('pointercancel', onUp);
        const seenTex = new Set();
        const seenMat = new Set();
        const seenGeo = new Set();
        scene.traverse((o) => {
          if (o.isLight && o.shadow && o.shadow.map) {
            try { o.shadow.map.dispose(); } catch (_) {}
            o.shadow.map = null;
          }
          if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared) && !seenGeo.has(o.geometry)) {
            seenGeo.add(o.geometry);
            o.geometry.dispose();
          }
          const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
          for (const mt of mats) {
            if (!mt || seenMat.has(mt) || (mt.userData && mt.userData.shared)) continue;
            seenMat.add(mt);
            for (const k in mt) {
              const v = mt[k];
              if (v && v.isTexture && !v.isRenderTargetTexture && !(v.userData && v.userData.shared) && !seenTex.has(v)) {
                seenTex.add(v);
                v.dispose();
              }
            }
            if (mt.dispose) mt.dispose();
          }
        });
        scene.clear();
        if (bgTex && bgTex.dispose) bgTex.dispose();
      };
      wardCleanup = wrapClose;
    }, { wide: true, onClose: () => { if (typeof wardCleanup === 'function') wardCleanup(); } });
  };
  /* Unified 2-Tab Gear & Tackle Hub ("渔具中心": [🎒 我的渔具 | 🏪 渔具商店] × 7 categories).
     Every gear entry point across HUD, rod break-offs, top-ups & tutorials routes here! */
  ui.armory = (tabOrOpts = 'mine', cat = 'all') => {
    const opts = typeof tabOrOpts === 'object' && tabOrOpts !== null ? tabOrOpts : { tab: tabOrOpts, cat };
    const zh = zhNow();
    const res = openArmory(ui, game, opts);
    void showCuteSceneLoader({
      id: 'armory',
      title: zh ? '正在开启武备陈列室 · 擦拭名竿名轮…' : 'Opening Tackle Armory · Polishing Rods & Reels…',
      subtitle: zh ? '正在布置名匠钓具展台与参数标尺' : 'Preparing studio tackle showcase & rig specs',
      kicker: 'TACKLE ARMORY',
      minMs: 280
    });
    return res;
  };
  ui.openRods = () => ui.armory('shop', 'rods');
  ui.openBait = () => ui.armory('shop', 'baits');
  ui.openBucket = () => ui.armory('mine', 'baits');
  ui.tune = () => ui.armory('mine', 'hooks');
  ui.closeModals = () => { for (const m of [...root.querySelectorAll('.modal')]) { const x = m.querySelector(':scope > .paper > .x'); if (x) x.click(); else m.remove(); } };
  ui.izakaya = createIzakaya(ui);
  ui.openIzakaya = (trial = false) => {
    ui.closeModals();
    if (ui.izakaya) (trial ? ui.izakaya.openTrial() : ui.izakaya.open());
  };

  /* review desk: pass or send back, one card at a time */
  ui.review = (prefer = null, after = null, opts = {}) => {
    const t = T(), rt = { ...t.reviewDesk, ...(opts.title ? { title: opts.title } : {}), ...(opts.note ? { note: opts.note } : {}) };
    modal((p, close) => {
      let idx = nextReview(prefer);
      let answered = false;
      const stats = h('div', { class: 'rv-stats' });
      const heatBar = h('i');
      const box = h('div', { class: 'rv-item' });
      const acts = h('div', { class: 'rv-acts' });
      p.append(
        h('div', { class: 'rv-head' }, h('div', {}, h('h2', {}, rt.title), h('p', { class: 'note', style: { marginBottom: '0' } }, rt.note)), stats),
        h('div', { class: 'rv-heat' }, heatBar),
        box, acts
      );
      function paintStats() {
        const left = 100 - (profile.reviews % 100);
        stats.innerHTML = '';
        stats.append(
          h('span', {}, `${t.reviews} ${profile.reviews}`),
          h('span', {}, rt.streak(profile.streak)),
          h('span', {}, rt.toDynamite(left)),
          h('span', {}, `${t.chum} ${profile.chum}`)
        );
        heatBar.style.width = `${Math.round(heatNow() * 100)}%`;
      }
      function show() {
        answered = false;
        const r = REVIEWS[idx];
        const c = L(r);
        box.innerHTML = '';
        box.append(
          h('div', { class: 'meta' }, `lot_${(idx * 2654435761 >>> 0).toString(16).slice(0, 4)}   ${r.d}`),
          h('h4', {}, c.t),
          h('pre', {}, c.b),
          h('div', { class: 'why' }),
          h('div', { class: 'rv-verdict' })
        );
        acts.innerHTML = '';
        acts.append(
          h('button', { class: 'btn jade', onclick: () => answer('pass') }, `${rt.pass}  `, h('span', { class: 'kbd' }, '←')),
          h('button', { class: 'btn seal', onclick: () => answer('fail') }, `${rt.fail}  `, h('span', { class: 'kbd' }, '→'))
        );
        paintStats();
      }
      function answer(v) {
        if (answered) return;
        answered = true;
        const res = answerReview(idx, v);
        const why = box.querySelector('.why');
        why.textContent = L(res.card).r;
        const stamp = box.querySelector('.rv-verdict');
        stamp.textContent = res.right ? rt.right : rt.wrong;
        stamp.className = `rv-verdict ${res.right ? 'right' : 'wrong'}`;
        requestAnimationFrame(() => stamp.classList.add('on'));
        res.right ? sfx.thud() : sfx.wrong();
        if (res.right) setTimeout(() => sfx.coin(), 120);
        if (res.dynamite) ui.toast(t.toasts.dynamite);
        acts.innerHTML = '';
        if (after) {
          acts.append(h('button', { class: 'btn seal', onclick: () => { close(); after(res); } }, rt.close));
        } else {
          acts.append(
            h('button', { class: 'btn seal', onclick: () => { idx = nextReview(); show(); } }, `${rt.next}  `, h('span', { class: 'kbd' }, 'Enter')),
            h('button', { class: 'btn', onclick: close }, rt.close)
          );
        }
        paintStats();
      }
      const onKey = (e) => {
        if (!document.body.contains(box)) { window.removeEventListener('keydown', onKey); return; }
        if (!answered && (e.key === 'ArrowLeft' || e.key === 'a')) answer('pass');
        else if (!answered && (e.key === 'ArrowRight' || e.key === 'd')) answer('fail');
        else if (answered && e.key === 'Enter' && !after) { idx = nextReview(); show(); }
      };
      window.addEventListener('keydown', onKey);
      show();
    });
  };

  /* Legacy ui.tackle & ui.shop forward seamlessly to the unified 2-Tab "渔具中心" (ui.armory) */
  ui.tackle = () => ui.armory('mine', 'all');
  ui.shop = (focus = null) => (focus === 'topup' ? ui.openWealthHub('topup') : ui.armory('shop', 'all'));

  /* Private Courtyard Pond (unprotected fish) & Indoor Ecological Giant Tank (protected trophy fish!):
     - Moving a fish to protection ("移入巨缸保护") physically houses it indoors in the Ecological Giant Tank (safe from theft & blasts).
     - All other unprotected fish swim outside in the Private Courtyard Pond (separated by Freshwater / Saltwater). */
  function bindAquariumPanelShield(panel, onRelease = null) {
    let hover = false;
    const activePointers = new Set();
    const syncBlock = () => {
      game.uiBlockAq = !!(hover || activePointers.size);
      if (!game.uiBlockAq && typeof onRelease === 'function') onRelease();
    };
    const pointerDown = (e) => {
      hover = true;
      if (e.pointerId != null) activePointers.add(e.pointerId);
      syncBlock();
    };
    const pointerUp = (e) => {
      if (e.pointerId != null) activePointers.delete(e.pointerId);
      syncBlock();
    };
    const pointerEnter = () => { hover = true; syncBlock(); };
    const pointerLeave = () => { hover = false; syncBlock(); };
    const blockWheel = (e) => {
      hover = true;
      game.uiBlockAq = true;
      e.stopPropagation();
    };
    panel.addEventListener('pointerenter', pointerEnter);
    panel.addEventListener('pointerleave', pointerLeave);
    panel.addEventListener('pointerdown', pointerDown);
    panel.addEventListener('pointerup', pointerUp);
    panel.addEventListener('pointercancel', pointerUp);
    panel.addEventListener('wheel', blockWheel, { passive: true });
    return () => {
      panel.removeEventListener('pointerenter', pointerEnter);
      panel.removeEventListener('pointerleave', pointerLeave);
      panel.removeEventListener('pointerdown', pointerDown);
      panel.removeEventListener('pointerup', pointerUp);
      panel.removeEventListener('pointercancel', pointerUp);
      panel.removeEventListener('wheel', blockWheel);
      hover = false;
      activePointers.clear();
      game.uiBlockAq = false;
      if (typeof onRelease === 'function') onRelease();
    };
  }

  ui.aquarium = () => {
    const t = T(), at = t.aquarium;
    const zh = zhNow();
    const hasPondFish = profile.aquarium.some((c) => !c.guarded);
    const hasTankFish = profile.aquarium.some((c) => !!c.guarded);
    const startMode = (!hasPondFish && hasTankFish) ? 'tank' : (profile.settings.aqMode || 'pond');
    if (game.social && game.social.closeTank) game.social.closeTank();
    if (ui.closeAquariumScreen) ui.closeAquariumScreen();
    else if (ui.screen) ui.screen.remove();
    game.openAquarium(startMode);
    game.paused = true;

    const syncMasterPlaque = () => {
      if (!game.aq || !game.aq.setMasterBadge) return;
      const z = zhNow();
      const ownerName = (game.social && game.social.user && game.social.user.name)
        || profile.cloudAccount
        || (profile.identity && profile.identity !== 'guest' ? profile.identity : (z ? '雅苑主人' : 'Estate Master'));
      const rankTitle = L(RANKS[profile.rank || 0] || RANKS[0]);
      const spIds = Object.keys(SPECIES);
      const gotDex = spIds.filter((id) => profile.dex && profile.dex[id]).length;
      let bestId = null, bestKg = 0;
      for (const it of (profile.aquarium || [])) {
        if (it && it.kind === 'fish' && SPECIES[it.id] && (Number(it.weightKg) || 0) > bestKg) {
          bestKg = Number(it.weightKg) || 0;
          bestId = it.id;
        }
      }
      for (const [id, d] of Object.entries(profile.dex || {})) {
        if (SPECIES[id] && d && (Number(d.best) || 0) > bestKg) {
          bestKg = Number(d.best) || 0;
          bestId = id;
        }
      }
      const bestFishText = bestId
        ? `${L(SPECIES[bestId])} ${bestKg >= 100 ? bestKg.toFixed(1) : bestKg.toFixed(2)}kg`
        : (z ? '虚位以待' : 'Awaiting Trophy');
      game.aq.setMasterBadge({
        name: ownerName,
        rankTitle,
        dexCount: `${gotDex}/${spIds.length}`,
        bestFishText,
        lang: z ? 'zh' : 'en'
      });
    };
    syncMasterPlaque();

    let aqFilter = 'all';   // 'all' | 'guarded' | 'pond' | 'prime'
    let aqQuery = '';
    let aqSort = 'weight';  // 'weight' | 'quality' | 'newest'
    let aqZen = false;
    let activeAqTour = null;

    const panel = h('div', { class: 'paper aq-panel', role: 'dialog', 'aria-label': at.title });
    const setZen = (wantZen) => {
      aqZen = !!wantZen;
      el.classList.toggle('aq-zen', aqZen);
      if (aqZen) {
        if (activeAqTour && activeAqTour.active) activeAqTour.end(false);
        game.uiBlockAq = false;
      }
    };
    const zenPill = h('button', {
      type: 'button',
      class: 'paper aq-zen-pill',
      onclick: (e) => {
        e.stopPropagation();
        sfx.click && sfx.click();
        setZen(false);
      }
    }, zh ? '👁️ 退出纯享' : '👁️ Exit Zen');

    const el = h('div', { class: 'screen', id: 'aquarium', style: { pointerEvents: 'none' } }, panel, zenPill);
    hud.classList.add('dim');
    ui.screen = el;
    root.append(el);
    game.uiBlock = false;
    const releaseShield = bindAquariumPanelShield(panel);
    const offPondChanged = bus.on('social-pond-changed', () => {
      if (ui.screen !== el) return;
      if (game.aq) game.aq.fill(profile.aquarium);
      paint();
      renderRail();
    });
    const close = () => {
      if (activeAqTour && activeAqTour.active) activeAqTour.end(false);
      activeAqTour = null;
      dismissAllSceneLoaders();
      releaseShield();
      offPondChanged();
      el.remove();
      ui.screen = null;
      if (ui.closeAquariumScreen === close) ui.closeAquariumScreen = null;
      game.closeAquarium();
      game.paused = false;
      hud.classList.remove('dim');
      renderLedger();
      renderRail();
      window.removeEventListener('keydown', onKey);
    };
    ui.closeAquariumScreen = close;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (aqZen) {
          e.preventDefault();
          setZen(false);
          return;
        }
        close();
      }
    };
    window.addEventListener('keydown', onKey);

    const syncZoneWater = (modeNow) => {
      if (!game.aq || !game.aq.setWaterType) return;
      const wantGuard = modeNow === 'tank';
      const sub = profile.aquarium.filter((c) => c.kind === 'fish' && Boolean(c.guarded) === wantGuard);
      const saltCnt = sub.filter((c) => isSaltwaterFish(c.id)).length;
      const freshCnt = sub.length - saltCnt;
      const pref = profile.settings.aqWater;
      if (pref === 'salt' && saltCnt > 0) game.aq.setWaterType('salt', { walkIn: false });
      else if (pref === 'fresh' && freshCnt > 0) game.aq.setWaterType('fresh', { walkIn: false });
      else if (saltCnt > 0 && freshCnt === 0) { profile.settings.aqWater = 'salt'; game.aq.setWaterType('salt', { walkIn: false }); }
      else if (freshCnt > 0 && saltCnt === 0) { profile.settings.aqWater = 'fresh'; game.aq.setWaterType('fresh', { walkIn: false }); }
      else if (pref) game.aq.setWaterType(pref, { walkIn: false });
    };
    syncZoneWater(startMode);
    if (game.aq && game.aq.setSceneMode) game.aq.setSceneMode(startMode);

    const isPrimeCatch = (c) => {
      const sp = SPECIES[c.id];
      const rar = Math.max(Number(c.rarity) || 0, (sp && sp.rarity) || 0);
      return (Number(c.q) || 0) >= 85 || rar >= 3 || (Number(c.weightKg) || 0) >= 5;
    };

    const startAqTour = () => {
      if (activeAqTour && activeAqTour.active) {
        activeAqTour.end(false);
        return;
      }
      if (aqZen) setZen(false);
      activeAqTour = createSlimTour({
        scopeEl: panel,
        zh: () => zhNow(),
        storageKey: 'fida_tour_aquarium_slimshi',
        steps: [
          {
            sel: '.aq-room-seg',
            title: () => (zhNow() ? '私家鱼塘与生态巨缸双区' : 'Courtyard Pond & Giant Tank'),
            body: () => (zhNow()
              ? '日常留养鱼游弋在院落露天鱼塘；移入「室内生态巨缸」的珍品大鱼享受 100% 防偷防炸保护。'
              : 'Everyday catches swim in your outdoor Courtyard Pond; prized trophies moved into the Indoor Giant Tank are 100% safe from raids.')
          },
          {
            sel: '.aq-interactive-bar',
            title: () => (zhNow() ? '撒饵投喂与纯享观赏' : 'Interactive Feeding & Zen View'),
            body: () => (zhNow()
              ? '点击「🌾 撒饵投喂」唤群鱼浮水争食；开启「🧘 纯享观赏」可收起侧栏，全屏旋转缩放欣赏 3D 水景。'
              : 'Sprinkle pellets to watch fish swarm and feed, or enter Zen View to admire your full-screen 3D tank and pond unobstructed.')
          },
          {
            sel: '.aq-filter-bar',
            title: () => (zhNow() ? '百鱼检索 · 多维筛选与排序' : '100+ Fish Search, Filter & Sort'),
            body: () => (zhNow()
              ? '支持按巨缸保护、露天鱼塘、极品大物筛选，实时搜索鱼名，并按体重、品质或最新时间排序。'
              : 'Filter by protection, outdoor pond, or prime trophies, search species names live, and sort by weight, quality, or newest.')
          },
          {
            sel: '.aq-list',
            title: () => (zhNow() ? '点鱼特写跟拍与精细打理' : '3D Close-Up Tracking & Care'),
            body: () => (zhNow()
              ? '点击任意鱼行即可将 3D 镜头拉近跟拍，随时移入巨缸保护、投喂窝料增重或前往好友鱼塘串门。'
              : 'Click any row to lock the 3D camera onto that fish, toggle Giant Tank protection, feed chum, or visit friends.')
          }
        ]
      });
      activeAqTour.start(0);
    };

    function paint() {
      syncMasterPlaque();
      const prevScroll = (() => {
        const oldList = panel.querySelector('.aq-list');
        return oldList ? oldList.scrollTop : 0;
      })();
      panel.innerHTML = '';
      const curMode = (game.aq && game.aq.getSceneMode && game.aq.getSceneMode()) || 'pond';
      const inTank = curMode === 'tank';
      const curWater = (game.aq && game.aq.getWaterType && game.aq.getWaterType()) || 'fresh';

      const dexCount = Object.keys(profile.dex || {}).length;
      const maxSlots = (game.social && game.social.pond && game.social.pond.slots)
        ? game.social.pond.slots
        : Math.min(8, 2 + Math.floor(dexCount / 6));

      const allItems = profile.aquarium || [];
      const pondAll = allItems.filter((c) => !c.guarded);
      const tankAll = allItems.filter((c) => !!c.guarded);
      const primeAll = allItems.filter((c) => isPrimeCatch(c));
      const roomItems = inTank ? tankAll : pondAll;
      const saltCount = roomItems.filter((c) => c.kind === 'fish' && isSaltwaterFish(c.id)).length;
      const freshCount = roomItems.length - saltCount;

      const pulseAqLoader = (subZh, subEn, minMs = 240) => {
        void showCuteSceneLoader({
          id: 'aquarium-switch',
          title: zh ? '正在注入清泉 · 唤醒巨缸群鱼…' : 'Filling Clear Spring · Waking Tank & Pond Fish…',
          subtitle: zh ? subZh : subEn,
          kicker: 'ECOLOGICAL AQUARIUM',
          minMs
        }, () => (game.aq && game.aq.waitReadyFrames ? game.aq.waitReadyFrames(2) : null));
      };

      const headRow = h('div', { class: 'aq-head-row' },
        h('h2', {}, inTank ? (zh ? '🛡️ 室内生态巨缸' : '🛡️ Indoor Giant Tank') : (zh ? '🏡 私家鱼塘与待客席' : '🏡 Private Courtyard Pond')),
        h('button', {
          type: 'button',
          class: 'fida-wf-omni-trigger',
          onclick: (e) => { e.stopPropagation(); sfx.click && sfx.click(); ui.toggleOmniNav && ui.toggleOmniNav(true); }
        }, zh ? '🧭 切换去 ▾' : '🧭 Go ▾'),
        h('button', {
          type: 'button',
          class: 'btn sm aq-tour-btn',
          onclick: () => { sfx.click && sfx.click(); startAqTour(); }
        }, zh ? '📖 导览' : '📖 Tour')
      );

      const roomSeg = h('div', { class: 'seg aq-room-seg', style: { width: '100%', display: 'flex' } },
        h('button', {
          class: !inTank ? 'on' : '', style: { flex: '1', justifyContent: 'center' },
          onclick: () => {
            if (!inTank && aqFilter !== 'guarded') return;
            sfx.click();
            profile.settings.aqMode = 'pond';
            if (aqFilter === 'guarded') aqFilter = 'all';
            save();
            syncZoneWater('pond');
            game.aq && game.aq.setSceneMode && game.aq.setSceneMode('pond');
            paint();
            pulseAqLoader('正在移步院落私家鱼塘 · 点染清波群鱼', 'Stepping out to the Courtyard Pond');
          }
        }, zh ? `🏡 私家鱼塘 (${pondAll.length})` : `🏡 Private Pond (${pondAll.length})`),
        h('button', {
          class: inTank ? 'on' : '', style: { flex: '1', justifyContent: 'center' },
          onclick: () => {
            if (inTank && aqFilter !== 'pond') return;
            sfx.click();
            profile.settings.aqMode = 'tank';
            if (aqFilter === 'pond') aqFilter = 'all';
            save();
            syncZoneWater('tank');
            game.aq && game.aq.setSceneMode && game.aq.setSceneMode('tank');
            paint();
            pulseAqLoader('正在开启客厅生态巨缸 · 点亮水草光影', 'Entering the Indoor Ecological Giant Tank');
          }
        }, zh ? `🛡️ 室内生态巨缸 (${tankAll.length}/${maxSlots})` : `🛡️ Indoor Tank (${tankAll.length}/${maxSlots})`));

      const waterSeg = h('div', { class: 'seg aq-waterseg' },
        h('button', {
          class: curWater === 'fresh' ? 'on' : '',
          onclick: () => {
            if (curWater === 'fresh') return;
            sfx.click();
            profile.settings.aqWater = 'fresh';
            save();
            game.aq && game.aq.setWaterType && game.aq.setWaterType('fresh');
            paint();
            pulseAqLoader('正在切换甘冽山泉淡水造景', 'Switching to Freshwater Habitat');
          }
        }, zh ? `🌿 淡水 (${freshCount})` : `🌿 Fresh (${freshCount})`),
        h('button', {
          class: curWater === 'salt' ? 'on' : '',
          onclick: () => {
            if (curWater === 'salt') return;
            sfx.click();
            profile.settings.aqWater = 'salt';
            save();
            game.aq && game.aq.setWaterType && game.aq.setWaterType('salt');
            paint();
            pulseAqLoader('正在注入蔚蓝珊瑚礁海水造景', 'Switching to Saltwater Coral Habitat');
          }
        }, zh ? `🌊 海水 (${saltCount})` : `🌊 Salt (${saltCount})`));

      const interactiveBar = h('div', { class: 'aq-interactive-bar' },
        waterSeg,
        h('button', {
          type: 'button',
          class: 'btn sm jade aq-feed-btn',
          onclick: () => {
            sfx.plop && sfx.plop(0.25);
            game.aq && game.aq.feed && game.aq.feed();
            ui.toast(zh ? '🌾 撒了一把鲜香金饵，群鱼欢快聚拢抢食！' : '🌾 Sprinkled fragrant pellets — your fish are swarming happily to feed!');
          }
        }, zh ? '🌾 撒饵投喂' : '🌾 Feed Fish'),
        h('button', {
          type: 'button',
          class: 'btn sm aq-zen-btn',
          onclick: () => {
            sfx.click && sfx.click();
            setZen(true);
          }
        }, zh ? '🧘 纯享观赏' : '🧘 Zen View'),
        h('button', {
          type: 'button',
          class: 'btn sm aq-photo-btn',
          onclick: () => {
            sfx.click && sfx.click();
            openPhotoMode({ game, ui, context: { source: 'aquarium' } });
          }
        }, zh ? '📸 纪念摄影' : '📸 Photo'),
        !isFastProbeMode() && h('button', {
          type: 'button',
          class: 'btn sm jade aq-pet-btn fida-wf-ctx',
          'data-wf-jump': 'pets',
          onclick: () => {
            sfx.click && sfx.click();
            ui.jumpTo ? ui.jumpTo('pets') : ui.openPetWardrobe();
          }
        }, zh ? '🐾 萌宠陪钓与换装' : '🐾 Pets'),
        h('button', {
          type: 'button',
          class: 'btn sm fida-wf-ctx',
          'data-wf-jump': 'cook',
          onclick: () => {
            sfx.click && sfx.click();
            ui.jumpTo && ui.jumpTo('cook');
          }
        }, zh ? '🍳 选鱼去厨房' : '🍳 Cook'),
        h('button', {
          type: 'button',
          class: 'btn sm fida-wf-ctx',
          'data-wf-jump': 'social',
          onclick: () => {
            sfx.click && sfx.click();
            ui.jumpTo ? ui.jumpTo('social') : (game.social && game.social.open && game.social.open());
          }
        }, zh ? '🏆 榜单·串门偷鱼' : '🏆 Boards'),
        h('button', {
          type: 'button',
          class: 'btn sm seal fida-wf-ctx',
          'data-wf-jump': 'hud',
          onclick: () => {
            sfx.click && sfx.click();
            ui.jumpTo ? ui.jumpTo('hud') : close();
          }
        }, zh ? '🎣 回岸挥竿' : '🎣 Shore'),
        h('button', {
          type: 'button',
          class: 'btn sm seal',
          onclick: () => {
            sfx.click && sfx.click();
            ui.openIzakaya(!pondAll.length);
          }
        }, zh ? '🏮 深夜渔庄' : '🏮 Bistro')
      );

      const topCtl = h('div', { class: 'aq-topbar' }, roomSeg, interactiveBar);

      const list = h('div', { class: 'aq-list' });
      const rowsHost = h('div', { class: 'aq-rows-host' });

      const filterDefs = [
        ['all', zh ? `全部 (${allItems.length})` : `All (${allItems.length})`],
        ['guarded', zh ? `🔒 巨缸保护 (${tankAll.length})` : `🔒 Protected (${tankAll.length})`],
        ['pond', zh ? `🌊 露天鱼塘 (${pondAll.length})` : `🌊 Pond (${pondAll.length})`],
        ['prime', zh ? `👑 极品大物 (${primeAll.length})` : `👑 Prime (${primeAll.length})`]
      ];
      const filterPills = h('div', { class: 'aq-filter-pills', role: 'group', 'aria-label': zh ? '筛选藏鱼' : 'Filter fish' },
        filterDefs.map(([fid, label]) => h('button', {
          type: 'button',
          class: `aq-fpill ${aqFilter === fid ? 'on' : ''}`,
          'data-fid': fid,
          onclick: () => {
            sfx.click && sfx.click();
            aqFilter = fid;
            if (fid === 'guarded' && !inTank && game.aq && game.aq.setSceneMode) {
              profile.settings.aqMode = 'tank';
              save();
              syncZoneWater('tank');
              game.aq.setSceneMode('tank');
              paint();
              return;
            }
            if (fid === 'pond' && inTank && game.aq && game.aq.setSceneMode) {
              profile.settings.aqMode = 'pond';
              save();
              syncZoneWater('pond');
              game.aq.setSceneMode('pond');
              paint();
              return;
            }
            for (const b of filterPills.querySelectorAll('.aq-fpill')) {
              b.classList.toggle('on', b.dataset.fid === aqFilter);
            }
            renderRowsOnly();
          }
        }, label))
      );

      const searchInput = h('input', {
        type: 'search',
        class: 'aq-search-in',
        value: aqQuery,
        placeholder: zh ? '🔍 搜索鱼名…' : '🔍 Search fish…',
        'aria-label': zh ? '搜索鱼名' : 'Search fish name',
        oninput: (e) => {
          aqQuery = e.currentTarget.value || '';
          renderRowsOnly();
        }
      });

      const sortSelect = h('select', {
        class: 'aq-sort-sel',
        'aria-label': zh ? '排序方式' : 'Sort order',
        onchange: (e) => {
          aqSort = e.currentTarget.value || 'weight';
          renderRowsOnly();
        }
      },
        h('option', { value: 'weight', selected: aqSort === 'weight' }, zh ? '体重 ↓' : 'Weight ↓'),
        h('option', { value: 'quality', selected: aqSort === 'quality' }, zh ? '品质 ↓' : 'Quality ↓'),
        h('option', { value: 'newest', selected: aqSort === 'newest' }, zh ? '最新' : 'Newest')
      );

      const filterBar = h('div', { class: 'aq-filter-bar' },
        filterPills,
        h('div', { class: 'aq-search-sort' },
          h('div', { class: 'aq-search-wrap' },
            h('span', { class: 'aq-search-ic', 'aria-hidden': 'true' }, '🔍'),
            searchInput
          ),
          sortSelect
        )
      );

      function computeFilteredEntries() {
        const qClean = aqQuery.trim().toLowerCase();
        const out = allItems
          .map((c, idx) => [idx, c])
          .filter(([, c]) => {
            if (aqFilter === 'guarded' && !c.guarded) return false;
            if (aqFilter === 'pond' && c.guarded) return false;
            if (aqFilter === 'prime' && !isPrimeCatch(c)) return false;
            if (qClean) {
              const sp = SPECIES[c.id];
              const hay = c.kind === 'fish' && sp
                ? `${c.id} ${sp.zh} ${sp.en}`.toLowerCase()
                : `${c.id} ${SPECIALS.shiba.zh} ${SPECIALS.shiba.en}`.toLowerCase();
              if (!hay.includes(qClean)) return false;
            }
            return true;
          });

        out.sort((a, b) => {
          const [ia, ca] = a;
          const [ib, cb] = b;
          if (aqSort === 'quality') {
            return ((cb.q || 0) - (ca.q || 0)) || ((cb.weightKg || 0) - (ca.weightKg || 0)) || (ib - ia);
          }
          if (aqSort === 'newest') {
            return ((cb.at || 0) - (ca.at || 0)) || (ib - ia);
          }
          return ((cb.weightKg || 0) - (ca.weightKg || 0)) || ((cb.q || 0) - (ca.q || 0)) || (ib - ia);
        });
        return out;
      }

      let aqRowsPaintSeq = 0;
      const aqBtnStyle = { minHeight: '26px' };
      const guardConfirmActive = (c, key) => Number(c && c[key]) > Date.now();
      const armGuardedAqAction = (c, key, msg) => {
        if (!c || !c.guarded) return true;
        if (guardConfirmActive(c, key)) {
          c[key] = 0;
          return true;
        }
        c[key] = Date.now() + 2600;
        ui.toast(msg);
        paint();
        if (typeof window !== 'undefined') {
          window.setTimeout(() => {
            if (!c) return;
            if (!guardConfirmActive(c, key)) {
              c[key] = 0;
              if (ui.screen === el) paint();
            }
          }, 2700);
        }
        return false;
      };
      function buildAqRowEl([i, c]) {
        const isFish = c.kind === 'fish';
        const sp = SPECIES[c.id] || SPECIES.crucian;
        const nm = isFish ? L(sp) : L(SPECIALS.shiba);
        const focusedNow = !!(game.aq && game.aq.focused && game.aq.focused.c === c);
        const isSalt = isFish && isSaltwaterFish(c.id);
        const gain = isFish ? sellValue(c) : 0;
        const cookConfirm = isFish && guardConfirmActive(c, '_aqCookConfirmUntil');
        const sellConfirm = isFish && guardConfirmActive(c, '_aqSellConfirmUntil');
        return h('div', {
          class: `aq-row ${focusedNow ? 'focused' : ''}`,
          onclick: () => {
            if (!isFish || !game.aq || !game.aq.focusFish) return;
            sfx.click();
            const targetMode = c.guarded ? 'tank' : 'pond';
            const targetWater = isSalt ? 'salt' : 'fresh';
            if (game.aq.getSceneMode && game.aq.getSceneMode() !== targetMode && game.aq.setSceneMode) {
              profile.settings.aqMode = targetMode;
              game.aq.setSceneMode(targetMode);
            }
            if (game.aq.getWaterType && game.aq.getWaterType() !== targetWater && game.aq.setWaterType) {
              profile.settings.aqWater = targetWater;
              game.aq.setWaterType(targetWater, { walkIn: false });
            }
            save();
            game.aq.focusFish(focusedNow ? null : c);
            paint();
          }
        },
          isFish ? h('img', { src: thumb(sp.look), alt: '', loading: 'lazy', decoding: 'async' }) : h('div', { class: 'shiba' }, '柴'),
          h('div', {},
            h('div', { class: 't' }, nm,
              c.guarded && h('span', { class: 'aq-tag' }, h('i', { class: 'sl-jade-dot sm', 'aria-hidden': 'true' }), zh ? '巨缸保护中' : 'Protected'),
              focusedNow && h('span', { class: 'aq-tag' }, h('i', { class: 'sl-jade-dot sm', 'aria-hidden': 'true' }), zh ? '特写中' : 'Tracking'),
              isPrimeCatch(c) && !c.guarded && h('span', { class: 'aq-tag plain' }, zh ? '👑 大物' : '👑 Prime')),
            h('div', { class: 's' }, (() => {
              const wNum = Number(c.weightKg) || 0;
              const wTxt = wNum >= 100 ? wNum.toFixed(1) : wNum.toFixed(2);
              return isFish ? `${wTxt} kg · Fida ${c.q ?? '-'}` : `${wTxt} kg`;
            })())),
          h('div', { class: 'b', style: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'stretch' } },
            isFish && h('button', {
              class: `btn ${c.guarded ? '' : 'jade'}`,
              style: aqBtnStyle,
              title: c.guarded
                ? (zh ? '解除保护，放回院子露天私家鱼塘' : 'Move back to outdoor pond')
                : (zh ? '移入客厅室内生态巨缸重点保护（防偷防炸）' : 'Move into Indoor Giant Tank (protected from raids)'),
              onclick: async (e) => {
                e.stopPropagation();
                const wantOn = !c.guarded;
                if (wantOn && tankAll.length >= maxSlots) {
                  sfx.wrong && sfx.wrong();
                  ui.toast(zh ? `室内生态巨缸保护位已满（${tankAll.length}/${maxSlots}），多解锁图鉴可扩容，或先将缸内其他鱼移回私家鱼塘。` : `Indoor Giant Tank slots full (${tankAll.length}/${maxSlots}).`);
                  return;
                }
                if (game.social && game.social.toggleGuard) {
                  const ok = await game.social.toggleGuard(c, wantOn);
                  if (!ok) return;
                }
                c.guarded = wantOn;
                save();
                sfx.splash(0.28);
                game.aq.fill(profile.aquarium);
                ui.toast(wantOn
                  ? (zh ? `已将【${nm}】移入室内生态巨缸保护（防偷防炸）！` : `Moved ${nm} into Indoor Giant Tank!`)
                  : (zh ? `已将【${nm}】移回院子露天私家鱼塘！` : `Moved ${nm} to Private Courtyard Pond!`));
                paint();
              }
            }, c.guarded ? (zh ? '移回鱼塘' : 'To Pond') : (zh ? '移入巨缸保护' : 'Protect in Tank')),
            isFish && h('button', {
              class: `btn ${cookConfirm ? 'jade' : ''}`,
              style: aqBtnStyle,
              onclick: (e) => {
                e.stopPropagation();
                if (!armGuardedAqAction(c, '_aqCookConfirmUntil', zh
                  ? '🔒 该鱼已在巨缸锁定保护，再点一次确认下厨'
                  : '🔒 This fish is protected in the giant tank. Tap again to confirm cooking.')) return;
                close();
                const hudEl = document.getElementById('hud');
                if (hudEl) hudEl.classList.add('cooking');
                game.startCook(c, { fromAquarium: true, fromPond: true });
              }
            }, cookConfirm ? (zh ? '确认下厨?' : 'Confirm Cook?') : (zh ? '🍳 下厨' : '🍳 Cook')),
            isFish && h('button', {
              class: `btn seal ${sellConfirm ? 'jade' : ''}`,
              style: aqBtnStyle,
              onclick: (e) => {
                e.stopPropagation();
                if (!armGuardedAqAction(c, '_aqSellConfirmUntil', zh
                  ? '🔒 该鱼已在巨缸锁定保护，再点一次确认卖掉'
                  : '🔒 This fish is protected in the giant tank. Tap again to confirm selling.')) return;
                const idx = profile.aquarium.indexOf(c);
                if (idx < 0) return;
                profile.coins = (profile.coins || 0) + gain;
                profile.aquarium.splice(idx, 1);
                save();
                sfx.coin && sfx.coin();
                if (game.social && game.social.sellPondFish) {
                  Promise.resolve(game.social.sellPondFish(c, gain)).catch(() => {});
                }
                if (game.aq) game.aq.fill(profile.aquarium);
                renderLedger();
                renderRail();
                paint();
                ui.toast(zh ? `已卖掉【${nm}】，获得 +${fmt(gain)} 金币` : `Sold ${nm} for +${fmt(gain)} coins`);
              }
            }, sellConfirm ? (zh ? '确认卖掉?' : 'Confirm Sell?') : `${zh ? '💰 卖掉' : '💰 Sell'} +${fmt(gain)}`),
            isFish && h('button', { class: 'btn', style: aqBtnStyle, onclick: (e) => {
              e.stopPropagation();
              if (profile.chum <= 0) { ui.toast(t.toasts.noChum); return; }
              profile.chum -= 1; c.q = Math.min(100, c.q + 1); c.weightKg = Math.round(c.weightKg * 1.02 * 100) / 100; save(); sfx.plop(0.2); ui.toast(at.fed); paint();
            } }, at.feed),
            h('button', {
              class: 'btn',
              style: aqBtnStyle,
              onclick: (e) => { e.stopPropagation(); profile.aquarium.splice(i, 1); save(); sfx.splash(0.3); game.aq.fill(profile.aquarium); paint(); }
            }, at.release)));
      }

      function renderRowsOnly() {
        const mySeq = ++aqRowsPaintSeq;
        rowsHost.innerHTML = '';
        const visibleEntries = computeFilteredEntries();
        if (!visibleEntries.length) {
          rowsHost.append(h('div', { class: 'aq-empty' }, h('div', {},
            h('b', {}, allItems.length
              ? (zh ? '未找到匹配的藏鱼' : 'No matching fish')
              : (inTank ? (zh ? '室内生态巨缸还空着' : 'Indoor Giant Tank is empty') : (zh ? '私家鱼塘还没有留养鱼' : 'Courtyard pond is empty'))),
            allItems.length
              ? (zh ? '可点击上方「全部」胶囊或清空搜索词查看全部藏鱼。' : 'Reset filters or clear search to view all fish.')
              : (zh ? '钓到中意的大鱼，在过秤单点「养进鱼塘」就会养在这里！' : 'Keep prized catches on the weigh slip to stock your pond!')
          )));
        } else {
          const fastProbe = typeof window !== 'undefined' && (
            window.__FIDA_FAST_TEST__ || (window.location && /[?&](manual|probe)\b/.test(window.location.search || ''))
          );
          const firstBatch = fastProbe ? visibleEntries.length : Math.min(14, visibleEntries.length);
          const frag0 = document.createDocumentFragment();
          for (let k = 0; k < firstBatch; k++) frag0.append(buildAqRowEl(visibleEntries[k]));
          rowsHost.append(frag0);
          if (firstBatch < visibleEntries.length && typeof window !== 'undefined') {
            let cursor = firstBatch;
            const pumpMore = () => {
              if (mySeq !== aqRowsPaintSeq || !rowsHost.isConnected) return;
              const end = Math.min(cursor + 20, visibleEntries.length);
              const frag = document.createDocumentFragment();
              for (; cursor < end; cursor++) frag.append(buildAqRowEl(visibleEntries[cursor]));
              rowsHost.append(frag);
              if (cursor < visibleEntries.length) window.requestAnimationFrame(pumpMore);
            };
            window.requestAnimationFrame(pumpMore);
          }
        }
        if (!inTank && profile.dead && profile.dead.length) {
          rowsHost.append(
            h('div', { class: 'sec aq-dead-head' },
              h('span', {}, `${at.dead} (${profile.dead.length})`),
              h('div', { class: 'aq-dead-acts' },
                h('button', { class: 'btn sm seal', onclick: () => {
                  const r = sellDeadAll();
                  sfx.coin();
                  ui.toast(zh ? `已折价变卖 ${r.count} 尾冰鲜死鱼，获得 +${fmt(r.coins)} 金币` : `Sold ${r.count} dead fish for +${fmt(r.coins)} coins`);
                  paint(); renderLedger(); renderRail();
                } }, zh ? '一键变卖' : 'Sell All'),
                h('button', { class: 'btn sm jade', onclick: () => {
                  const r = chumDeadAll();
                  sfx.click();
                  ui.toast(zh ? `已将 ${r.count} 尾死鱼剁制为重腥窝料 +${r.chum}（+40% 加成）` : `Ground ${r.count} dead fish into +${r.chum} heavy chum`);
                  paint(); renderLedger(); renderRail();
                } }, zh ? '全剁重窝(+40%)' : 'Grind Chum'))),
            h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } }, profile.dead.slice(-12).map((c) =>
              h('div', { class: 'cell dead aq-dead-cell' },
                h('img', { src: thumb(SPECIES[c.id] ? SPECIES[c.id].look : 'crucian'), alt: '', style: { width: '100%', height: '32px', objectFit: 'contain', transform: 'scaleY(-1)' } }),
                h('div', { class: 's' }, `${SPECIES[c.id] ? L(SPECIES[c.id]) : ''} · ${c.weightKg}kg`),
                h('button', { class: 'btn sm', onclick: () => {
                  sfx.click();
                  removeDeadCatch(c);
                  close();
                  hud.classList.add('cooking');
                  game.startCook({ ...c, kind: 'dead' });
                } }, zh ? '去红烧/干炸' : 'Cook Heavy')))));
        }
      }

      list.append(filterBar, rowsHost);
      renderRowsOnly();

      put(panel,
        headRow,
        topCtl,
        h('p', { class: 'note' }, inTank
          ? (zh ? `受保护珍鱼专属养在室内生态巨缸中（已占 ${tankAll.length}/${maxSlots} 位，防偷防炸 100% 安全）。` : `Protected trophy fish live safely inside your Indoor Giant Tank (${tankAll.length}/${maxSlots} slots, immune to raids).`)
          : (allItems.length ? `${zh ? `馆藏共 ${allItems.length} 尾（露天塘 ${pondAll.length} · 巨缸保护 ${tankAll.length}/${maxSlots}）` : `${allItems.length} total (${pondAll.length} pond · ${tankAll.length}/${maxSlots} protected)`}` : (zh ? '当前鱼塘与巨缸还没有留养鱼。' : 'No fish stocked yet.'))),
        list,
        h('div', { class: 'aq-foot' },
          game.social && h('button', { class: 'btn', onclick: () => { close(); game.social.open('ponds'); } }, zh ? '去好友鱼塘串门' : 'Visit Friends'),
          h('button', { class: 'btn seal', onclick: close }, t.reviewDesk.close)));
      if (prevScroll > 0) list.scrollTop = prevScroll;
    }
    paint();
    void showCuteSceneLoader({
      id: 'aquarium',
      title: zh ? '正在注入清泉 · 唤醒巨缸群鱼…' : 'Filling Clear Spring · Waking Tank & Pond Fish…',
      subtitle: zh ? '正在布置水草礁石造景与群鱼游弋姿态' : 'Preparing aquascape caustics & swimming fish',
      kicker: 'ECOLOGICAL AQUARIUM',
      minMs: 280
    }, () => (game.aq && game.aq.waitReadyFrames ? game.aq.waitReadyFrames(2) : null));
    if (game.social && game.social.refreshOwnerPond) {
      Promise.resolve(game.social.refreshOwnerPond({ alert: true })).then(() => {
        if (ui.screen !== el) return;
        if (game.aq) game.aq.fill(profile.aquarium);
        paint();
        renderRail();
      }).catch(() => {});
    }
  };

  ui.dex = () => {
    const t = T(), dt = t.dex, zh = zhNow();
    void showCuteSceneLoader({
      id: 'dex',
      title: zh ? '正在翻阅水墨鱼谱 · 唤醒 3D 鱼模…' : 'Opening Song-Ink Fish Guide · Waking 3D Specimen…',
      subtitle: zh ? '正在装帧百鱼博物图鉴' : 'Preparing illustrated species compendium',
      kicker: 'NATURALIST COMPENDIUM',
      minMs: 260
    });
    modal((p) => {
      p.append(h('h2', {}, dt.title));
      const got = Object.keys(SPECIES).filter((id) => profile.dex[id]).length;
      p.append(h('p', { class: 'note' }, `${got} / ${Object.keys(SPECIES).length}` + (isDev ? (zh ? ' · 开发者模式：点击任意鱼即可指定为下一竿必咬目标' : ' · Dev: click any species to set as next bite') : '')));
      p.append(h('div', { class: 'grid dex-grid' }, Object.entries(SPECIES).map(([id, sp]) => {
        const d = profile.dex[id];
        const devPick = isDev ? {
          role: 'button', tabindex: '0', title: zh ? `下一口：${L(sp)}` : `Next bite: ${L(sp)}`,
          onclick: () => { profile.devTarget = { id, len: Math.round((sp.len[0] + sp.len[1]) / 2) }; save(); ui.toast(zh ? `下一口：${L(sp)}` : `Next bite: ${L(sp)}`); },
          onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }
        } : {};
        const tipLine = d && (zh ? sp.tipZh : sp.tipEn);
        const cardArt = d ? dexCardUrl(id) : null;
        return h('div', { class: `cell ${d ? '' : 'unknown'} dexfish${isDev ? ' devpick' : ''}`, ...devPick },
          h('div', { class: 'dex-art-wrap' },
            cardArt && h('img', { class: 'dex-card-bg', src: cardArt, alt: '', loading: 'lazy', onerror: (e) => { e.currentTarget.remove(); } }),
            h('img', { class: 'dex-3d-thumb', src: thumb(sp.look), alt: '', style: { width: '100%', height: '68px', objectFit: 'contain', filter: d ? 'none' : 'brightness(0) opacity(.35)' } })),
          h('div', { class: 't' }, d ? L(sp) : '？'),
          h('div', { class: 's' }, d ? `${dt.best} ${d.best} kg · Fida ${d.bestQ}` : dt.unknown),
          h('span', { class: 's', style: { color: RARITY[sp.rarity].color === '#dfe6e1' ? 'var(--ink-3)' : 'var(--ink-2)' } }, `${L(RARITY[sp.rarity])} · ${sp.len[0]}–${sp.len[1]}cm`),
          tipLine && h('div', { class: 'dex-tip' }, tipLine),
          dexBaits(id, h)
        );
      })));
      p.append(h('div', { class: 'sec' }, profile.settings.lang === 'zh' ? '其他' : 'Others'), h('div', { class: 'grid' },
        Object.entries(JUNK).map(([id, j]) => h('div', { class: `cell ${profile.dex[id] ? '' : 'unknown'}` }, h('div', { class: 't' }, profile.dex[id] ? L(j) : '？'), h('div', { class: 's' }, profile.dex[id] ? `×${profile.dex[id].n}` : dt.unknown))),
        h('div', { class: `cell ${profile.stats.shiba ? '' : 'unknown'}` }, h('div', { class: 't' }, profile.stats.shiba ? L(SPECIALS.shiba) : '？'), h('div', { class: 's' }, profile.stats.shiba ? `×${profile.stats.shiba}` : dt.unknown)),
        h('div', { class: `cell ${profile.stats.lurker ? '' : 'unknown'}` }, h('div', { class: 't' }, profile.stats.lurker ? L(SPECIALS.lurker) : '？'), h('div', { class: 's' }, profile.stats.lurker ? `×${profile.stats.lurker}` : dt.unknown))
      ));
      p.append(h('div', { class: 'sec' }, profile.settings.lang === 'zh' ? '成就勋章' : 'Achievements'), h('div', { class: 'grid ach-grid' },
        ACHIEVEMENTS.map((a) => {
          const unlocked = !!profile.achievements[a.id];
          const bUrl = achBadgeUrl(a.id);
          const mLabel = a.id === 'champ' ? (zh ? '竞钓魁首' : 'Angling Champion') : L(a);
          return h('div', { class: `cell ach-cell ${unlocked ? 'on' : 'unknown'}` },
            h('div', { class: 'ach-badge-bezel' },
              h('div', { class: 'ach-badge-disc' },
                bUrl && h('img', { class: 'ach-badge-img', src: bUrl, alt: '', loading: 'lazy', style: { filter: unlocked ? 'none' : 'grayscale(.86) brightness(.78) opacity(.72)' }, onerror: (e) => e.currentTarget.remove() })
              )
            ),
            h('div', { style: { minWidth: '0' } },
              h('div', { class: 't', style: { display: 'inline-flex', alignItems: 'center', gap: '5px' } },
                unlocked && h('i', { class: 'sl-jade-dot sm', 'aria-hidden': 'true' }),
                mLabel
              ),
              h('div', { class: 's' }, unlocked ? (zh ? '已达成' : 'Unlocked') : (zh ? '待达成' : 'Locked'))
            ));
        })));
    }, { wide: true });
  };

  /* settings: display/sound, control/feel customization, swim clock/weather, tutorials, & save */
  ui.settings = () => {
    modal((p) => {
      p.id = 'settings';
      const body = h('div');
      const title = h('h2');
      p.append(title, body);
      let confirmReset = false;
      function seg(opts, cur, fn) { return h('div', { class: 'seg' }, opts.map(([v, label]) => h('button', { class: v === cur ? 'on' : '', onclick: () => { fn(v); paint(); sfx.click(); } }, label))); }
      const row = (label, ctl) => h('div', { class: 'set-row' }, h('label', {}, label), ctl);
      function paint() {
        const s = T().settings, zh = zhNow();
        const lang = controlLang();
        const Z = (a, b) => (zh ? a : b);
        title.textContent = s.title;
        body.innerHTML = '';
        const swim = !!game.spotDef;
        const fmtH = (x) => `${String(Math.floor(x)).padStart(2, '0')}:${String(Math.floor((x % 1) * 60)).padStart(2, '0')}`;
        const clockOut = h('b', { class: 'clockread' }, fmtH(game.hour || 0));
        const mode = game.modeId;
        put(body,
          h('div', { class: 'set-sec' }, Z('画面与声音', 'Display & Sound')),
          row(s.lang, seg([['zh', '中文'], ['en', 'English']], profile.settings.lang, (v) => { profile.settings.lang = v; save(); renderAll(); })),
          row(Z('界面配色', 'UI Theme'), renderSlimAccentPicker(h, () => zhNow())),
          row(Z('🔍 界面缩放', '🔍 UI Scale'), seg([
            ['auto', Z('自动适配', 'Auto')],
            [0.85, '85%'],
            [1, '100%'],
            [1.15, '115%']
          ], hudPods.scaleSetting(), (v) => {
            hudPods.setScale(v);
            hudPods.applyScale({ hud, W: root.clientWidth || engine.width, H: root.clientHeight || engine.height, touch: !!game.input.touch });
            bumpHudGeom();
          })),
          row(s.quality, seg([['auto', Z('自动推荐', 'Auto')], ['low', s.low], ['medium', s.medium], ['high', s.high]], profile.settings.quality, (v) => { profile.settings.quality = v; save(); if (v !== 'auto') engine.setQuality(v); })),
          row(Z('选图风格', 'Map View'), seg([['3d', Z('3D 沙盘', '3D Map')], ['2d', Z('水墨海图', 'Ink Chart')]], profile.settings.mapStyle || '3d', (v) => { profile.settings.mapStyle = v; save(); })),
          row(s.sound, seg([[true, s.on], [false, s.off]], profile.settings.sound, (v) => { profile.settings.sound = v; save(); setSound(v, profile.settings.volume); })),
          row(Z('配乐', 'Music'), seg([[true, s.on], [false, s.off]], profile.settings.music !== false, (v) => { profile.settings.music = v; save(); if (ui.music) ui.music.setOn(v); })),

          h('div', { class: 'set-sec' }, Z('操控与视角', 'Controls & Camera')),
          row(Z('操控方式', 'Control Scheme'), h('div', { class: 'acts' },
            seg([
              ['auto', controlSchemeMetaSlimshi('auto', lang).short],
              ['kbmouse', controlSchemeMetaSlimshi('kbmouse', lang).short],
              ['keyboard', controlSchemeMetaSlimshi('keyboard', lang).short],
              ['mouse', controlSchemeMetaSlimshi('mouse', lang).short],
              ['touch', controlSchemeMetaSlimshi('touch', lang).short],
              ['gamepad', controlSchemeMetaSlimshi('gamepad', lang).short]
            ], selectedControlScheme(), (v) => {
              controlMode.setScheme(v);
              controlMode.update({ width: root.clientWidth || engine.width, height: root.clientHeight || engine.height });
              renderAll();
            }),
            h('button', { class: 'btn sm', onclick: () => { sfx.click(); openControlModeModal(); } }, Z('完整总览', 'Full Guide'))
          )),
          (() => {
            const curSens = clamp(Number(profile.settings.lookSens) || 1.15, 0.4, 2.2);
            const sensOut = h('b', { class: 'clockread', style: { minWidth: '48px', textAlign: 'right' } }, `${curSens.toFixed(2)}×`);
            const sensInp = h('input', {
              type: 'range', min: 0.4, max: 2.2, step: 0.05, value: curSens, class: 'clock',
              'aria-label': Z('环视速度', 'Look Speed'),
              oninput: (e) => {
                const v = clamp(+e.target.value, 0.4, 2.2);
                profile.settings.lookSens = Math.round(v * 100) / 100;
                sensOut.textContent = `${profile.settings.lookSens.toFixed(2)}×`;
                save();
              }
            });
            return row(
              Z('环视速度', 'Look Speed'),
              h('div', { class: 'clockrow', title: Z('右键拖拽或按 A/D、←/→ 环视水面', 'Right-drag or press A/D / Left/Right to look around') },
                sensInp,
                sensOut,
                h('button', {
                  class: 'btn sm',
                  onclick: () => {
                    profile.settings.lookSens = 1.15;
                    sensInp.value = 1.15;
                    sensOut.textContent = '1.15×';
                    save();
                    sfx.click();
                  }
                }, Z('默认', 'Reset'))
              )
            );
          })(),
          row(Z('遛鱼方式', 'Fight Style'), seg([['pump', Z('拟真抽竿收线', 'Pump & Wind')], ['classic', Z('单键辅助', 'Simple Hold')]], profile.settings.fightControl || 'pump', (v) => { profile.settings.fightControl = v; save(); })),
          row(Z('船钓晃动', 'Boat Motion'), seg([['comfort', Z('柔和防晕', 'Gentle')], ['steady', Z('极稳', 'Steady')], ['realistic', Z('真实海浪', 'Real Swell')]], profile.settings.seaMotion || 'comfort', (v) => { profile.settings.seaMotion = v; save(); })),
          row(Z('镜头震感', 'Camera Shake'), seg([['natural', Z('适中', 'Normal')], ['calm', Z('轻微', 'Subtle')], ['intense', Z('强烈', 'Strong')]], profile.settings.camShake || 'natural', (v) => { profile.settings.camShake = v; save(); })),
          row(Z('漂相特写窗', 'Close-up PiP'), seg([[true, Z('开启 (P)', 'On (P)')], [false, Z('关闭', 'Off')]], !!game.pipOn, (v) => { game.pipOn = v; renderWhere(); })),
          row(Z('偏振墨镜', 'Polarized (Shift+G)'), seg([[true, Z('戴上 (Shift+G)', 'On (Shift+G)')], [false, Z('摘下', 'Off')]], !!game.polarized, (v) => { if (game.setPolarized) game.setPolarized(v); renderWhere(); })),
          row(Z('持竿手部', 'Hands'), seg(
            [['off', Z('隐藏', 'Hidden')], ['glove', Z('半指手套', 'Gloves')], ['bare', Z('素手', 'Bare')]],
            !(game.isHandsEnabled ? game.isHandsEnabled() : isHandsOptedIn(profile)) ? 'off' : (profile.settings.handStyle || 'glove'),
            (v) => {
              if (v === 'off') {
                profile.settings.handsUserOptIn = false;
                profile.settings.showHands = false;
                if (game.setHandsVisible) game.setHandsVisible(false, { userOptIn: false });
                else save();
              } else {
                profile.settings.handStyle = v;
                profile.settings.handsUserOptIn = true;
                profile.settings.showHands = true;
                if (game.setHandsVisible) game.setHandsVisible(true, { userOptIn: true });
                else save();
              }
            }
          )),
          ...(ui.mobile && ui.mobile.getThumbPrefs && ui.mobile.setThumbPrefs ? (() => {
            const prefs = ui.mobile.getThumbPrefs();
            const liftOut = h('b', { class: 'clockread', style: { minWidth: '42px', textAlign: 'right' } }, `${Math.round(prefs.lift)}px`);
            const insetOut = h('b', { class: 'clockread', style: { minWidth: '42px', textAlign: 'right' } }, `${Math.round(prefs.inset)}px`);
            const liftInp = h('input', {
              type: 'range', min: -18, max: 54, step: 2, value: prefs.lift, class: 'clock',
              'aria-label': Z('控台高度', 'Pad Height'),
              oninput: (e) => {
                const next = clamp(+e.target.value, -18, 54);
                liftOut.textContent = `${Math.round(next)}px`;
                ui.mobile.setThumbPrefs({ lift: next, inset: +insetInp.value });
              }
            });
            const insetInp = h('input', {
              type: 'range', min: -4, max: 34, step: 2, value: prefs.inset, class: 'clock',
              'aria-label': Z('左右边距', 'Side Inset'),
              oninput: (e) => {
                const next = clamp(+e.target.value, -4, 34);
                insetOut.textContent = `${Math.round(next)}px`;
                ui.mobile.setThumbPrefs({ lift: +liftInp.value, inset: next });
              }
            });
            return [
              h('div', { class: 'set-sec' }, Z('触屏控台布局', 'Touch Layout')),
              row(Z('控台高度', 'Pad Height'), h('div', { class: 'clockrow' }, liftInp, liftOut)),
              row(Z('左右边距', 'Side Inset'), h('div', { class: 'clockrow' }, insetInp, insetOut)),
              row(Z('面板位置', 'HUD Layout'), h('div', { class: 'acts' },
                h('button', { class: 'btn', onclick: () => { ui.mobile.resetLayout(); liftInp.value = 0; insetInp.value = 0; liftOut.textContent = '0px'; insetOut.textContent = '0px'; } }, Z('恢复默认', 'Reset')),
                h('span', { class: 'warn', style: { color: 'var(--ink-3)', maxWidth: '24em' } }, Z('拖动声呐、冰盘、遛鱼卡或拇指控台可保存自定义位置。', 'Drag sonar, flasher, fight card, or thumb pads to customize.'))
              ))
            ];
          })() : []),

          swim && h('div', { class: 'set-sec' }, Z('时间与天气', 'Time & Weather')),
          swim && row(Z('时段', 'Time'), seg([['dawn', Z('黎明', 'Dawn')], ['morning', Z('上午', 'Morning')], ['noon', Z('正午', 'Noon')], ['golden', Z('傍晚', 'Golden')], ['dusk', Z('黄昏', 'Dusk')], ['night', Z('夜里', 'Night')]], game.timeName, (v) => { game.setTime(v); renderWhere(); })),
          swim && row(Z('天气', 'Weather'), seg([['clear', Z('晴', 'Clear')], ['cloudy', Z('多云', 'Cloudy')], ['mist', Z('起雾', 'Mist')], ['rain', Z('下雨', 'Rain')], ['snow', Z('下雪', 'Snow')], ['storm', Z('雷雨', 'Storm')]], game.weatherName, (v) => { game.setTime(game.timeName, v); })),
          swim && row(Z('时刻', 'Clock'), h('div', { class: 'clockrow' },
            h('input', { type: 'range', min: 0, max: 23.99, step: 0.05, value: game.hour, class: 'clock', 'aria-label': Z('时刻', 'Clock'), oninput: (e) => { game.setHour(+e.target.value); clockOut.textContent = fmtH(game.hour); renderWhere(); } }), clockOut)),
          row(Z('昼夜流速', 'Day length'), seg([[0, Z('静止', 'Paused')], [5, '5 min'], [15, '15 min'], [30, '30 min'], [60, '60 min']], game.timeFlow ? game.dayMinutes : 0, (v) => {
            profile.settings.timeFlow = v > 0; profile.settings.dayMinutes = v || game.dayMinutes; game.timeFlow = v > 0; if (v) game.dayMinutes = v; save();
          })),
          row(Z('季节', 'Season'), seg([['auto', Z('随日期', 'Today')], ['spring', Z('春', 'Spring')], ['summer', Z('夏', 'Summer')], ['autumn', Z('秋', 'Autumn')], ['winter', Z('冬', 'Winter')]], profile.settings.season || 'auto', (v) => { game.setSeason(v); renderWhere(); })),
          h('div', { class: 'set-sec' }, Z('新手引导', 'Guides')),
          row(Z('钓法引导', 'Method Guide'), h('div', { class: 'acts' },
            swim && COACH[mode] && h('button', { class: 'btn', onclick: () => { ui.closeModals(); coach.start(mode, true); } }, Z(`重看${modeShort(mode)}引导`, `Replay ${modeShort(mode)} guide`)),
            h('button', { class: 'btn', onclick: () => { profile.tutorial = {}; save(); ui.toast(Z('已重置：每种钓法首次进入会再次提示。', 'Guides reset.')); paint(); } }, Z('重置全部', 'Reset all')))),
          row(Z('操作提示', 'Key Hints'), h('div', { class: 'acts' },
            h('button', { class: 'btn', onclick: () => { profile.hintSeen = {}; save(); ui.toast(Z('已恢复完整提示说明。', 'Full hints restored.')); } }, Z('恢复完整提示', 'Show full tips')))),
          h('div', { class: 'set-sec' }, Z('存档', 'Save Data')),
          row(s.identity, h('span', {}, profile.identity || '-')),
          row(s.reset, h('div', { class: 'acts' },
            confirmReset
              ? [h('span', { class: 'warn' }, s.resetConfirm), h('button', { class: 'btn seal', onclick: () => { resetProfile(); location.reload(); } }, Z('确定清空', 'Yes, clear it')), h('button', { class: 'btn', onclick: () => { confirmReset = false; paint(); } }, Z('算了', 'Cancel'))]
              : h('button', { class: 'btn', onclick: () => { confirmReset = true; paint(); } }, s.reset))),
          h('div', { class: 'set-sec' }, Z('合规与适龄', 'Compliance & Age')),
          legalBar({ id: 'settings-legal-slimshi' })
        );
      }
      paint();
    });
  };

  /* toasts: a slip under the top furniture. It stays long enough to be read, about a second
     for every fourteen characters and never under three seconds; two at most. */
  ui.toast = (msg, { tone = '' } = {}) => {
    const el = h('div', { class: `toast paper${tone ? ' ' + tone : ''}` }, msg);
    toasts.append(el);
    const ms = clamp(2600 + String(msg).length * 70, 3000, 7000);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms);
    while (toasts.children.length > 2) toasts.firstChild.remove();
  };
  bus.on('toast', (key) => { const t = T(); const [k, arg] = String(key).split(':'); const v = t.toasts[k]; ui.toast(typeof v === 'function' ? v(arg != null ? +arg : undefined) : (v || key)); renderLedger(); renderRail(); });
  bus.on('rank-up', (r) => { const t = T(); ui.toast(t.toasts.rankUp(L(RANKS[r]))); sfx.chime(); renderLedger(); });
  bus.on('pass', () => { ui.toast(T().toasts.pass); });
  bus.on('dynamite', () => renderRail());
  bus.on('achievement', (a) => { ui.toast(T().toasts.achievement(L(a))); });
  bus.on('pet-unlocked', (id) => {
    const def = PET_COMPANIONS[id];
    if (!def) return;
    ui.toast(zhNow() ? `🐾 新伙伴解锁：${def.zh}` : `🐾 Companion unlocked: ${def.en}`);
  });
  bus.on('blast', (dead) => { ui.toast(T().toasts.blast(dead.length)); renderRail(); renderLedger(); });
  bus.on('spot-loaded', (payload) => {
    const spotId = payload && payload.spot ? payload.spot.id : (game.spotDef && game.spotDef.id);
    if (spotId) applySpotSlimAccent(spotId, { animate: true });
    while (toasts.firstChild) toasts.firstChild.remove();
    renderWhere(); renderLedger(); renderRail();
  });
  bus.on('sea-rig', () => renderWhere());
  bus.on('sea-station', () => renderWhere());
  bus.on('sea-zone', () => { renderWhere(); paintCond(true); });
  bus.on('neighbor-zone', () => { renderWhere(); paintCond(true); });
  bus.on('pip-toggled', (on) => { renderWhere(); ui.toast(zhNow() ? (on ? '已开启水下/漂相特写窗' : '已关闭特写窗：进入纯享拟真盲钓视角') : (on ? 'Inset camera On' : 'Inset camera Off (Purist mode)')); });
  bus.on('polarized-toggled', (on) => { renderWhere(); ui.toast(zhNow() ? (on ? '已戴上路亚偏振墨镜：水面眩光压暗，浅滩鱼影更清晰' : '已摘下偏振墨镜：恢复自然水面反光') : (on ? 'Polarized sunglasses On: surface glare cut' : 'Polarized sunglasses Off')); });
  bus.on('meal-buff-changed', () => renderLedger());
  bus.on('profile-restored', () => { renderWhere(); renderLedger(); renderRail(); });
  bus.on('control-scheme-slimshi', () => { renderAll(); renderLedger(); renderRail(); });
  bus.on('season', () => { renderWhere(); paintCond(true); });
  bus.on('tasks-changed', () => renderRail());
  bus.on('bucket-changed', () => renderRail());
  bus.on('rod-needed', () => { ui.toast(zhNow() ? '竿没了。渔具店里有新的。' : 'No rod. There are new ones at the shop.', { tone: 'bad' }); renderWhere(); });

  /* the language changed, or the screen needs drawing again */
  function renderAll() {
    renderWhere(); renderLedger(); renderRail();
    if (hintKey) paintHint(hintKey);
    coach.repaint();
    sonar.querySelector('.cap').textContent = zhNow() ? '探鱼器' : 'SONAR';
    paintCond(true);
    if (ui.screen && ui.screen.id === 'title') ui.title();
    if (ui.screen && ui.screen.id === 'map') ui.map();
  }
  sonar.querySelector('.cap').textContent = zhNow() ? '探鱼器' : 'SONAR';

  function tapChip(label, fn) {
    return h('button', {
      type: 'button',
      class: 'mchip',
      onpointerdown: (e) => {
        e.preventDefault();
        e.stopPropagation();
        initAudio();
        sfx.click();
        fn();
      }
    }, label);
  }

  function holdChip(label, onDown, onUp) {
    return h('button', {
      type: 'button',
      class: 'mchip',
      onpointerdown: (e) => {
        e.preventDefault();
        e.stopPropagation();
        initAudio();
        onDown();
      },
      onpointerup: () => onUp(),
      onpointerleave: () => onUp(),
      onpointercancel: () => onUp()
    }, label);
  }

  function paintMouseModeChips(playing, m) {
    const zh = zhNow();
    if (!playing || !m || !isMouseOnlyScheme()) {
      game.holdLetOut = false;
      modechips.innerHTML = '';
      setCls(modechips, 'hidden', true);
      return;
    }
    const st = m.state;
    const chips = [];
    if (game.modeId === 'sea') {
      chips.push(tapChip(zh ? '换钓组' : 'Swap Rig', () => {
        if (game.mode && typeof game.mode.nextRig === 'function') game.mode.nextRig();
        else injectKeyTap('KeyB');
      }));
      if (game.mode && game.mode.rig === 'topwater') {
        chips.push(tapChip(zh ? '换饵' : 'Swap Lure', () => {
          if (game.mode && typeof game.mode.setTopLure === 'function') game.mode.setTopLure(game.mode.topLure === 'popper' ? 'pencil' : 'popper');
          else injectKeyTap('KeyV');
        }));
      }
    }
    if ((game.modeId === 'lure' && st === 'retrieve') || (game.modeId === 'sea' && ['jig', 'soak', 'drop'].includes(st)) || (game.modeId === 'ice' && st === 'jig')) {
      chips.push(holdChip(zh ? '按住放线' : 'Hold Let-Out', () => { game.holdLetOut = true; }, () => { game.holdLetOut = false; }));
    }
    if (game.modeId === 'ice' && ['drill', 'ready', 'drop', 'jig'].includes(st)) {
      chips.push(tapChip(zh ? '换冰洞' : 'Move Hole', () => { game.injectR = true; }));
    }
    if (game.modeId === 'ice' && m.flag) {
      chips.push(tapChip(zh ? '跑向冰旗' : 'Run To Flag', () => { game.injectT = true; }));
    }
    if (game.modeId === 'lure' && st === 'retrieve') {
      chips.push(tapChip(zh ? '水下镜' : 'Lure Cam', () => injectKeyTap('KeyC')));
    }
    modechips.innerHTML = '';
    if (!chips.length) {
      setCls(modechips, 'hidden', true);
      return;
    }
    modechips.append(...chips);
    setCls(modechips, 'hidden', false);
  }

  /* ---------- per frame ---------- */
  let ledgerT = 0;
  // the sounder at sea: fish arches sized by the real fish, bait balls, the bottom (the sonar module)
  const sonarView = createSonar(sonar.querySelector('canvas'));
  let clockT = 0, condT = 0;
  function paintCond(force = false) {
    const def = game.spotDef;
    if (!def || game.state !== 'play' || ui.screen) { cond.classList.add('hidden'); return; }
    cond.classList.remove('hidden');
    const zh = zhNow();
    const zoneKey = game.spot ? (game.spot.seaZoneId || game.spot.pondZoneId || 0) : 0;
    const c = conditions({ spotId: def.id, modes: def.modes, season: game.season(), weather: game.weatherName, hour: game.hour, sunElev: game.sky.current.elev, bottom: env.bottom, zoneIdx: zoneKey, time: game.time });
    const hy = c.hydro || spotHydrology(def.id, zoneKey, game.time);
    const stars = Math.max(1, Math.round(c.activity * 5));
    const starHtml = `<span class="stars" aria-label="${stars} / 5">` + '★'.repeat(stars) + '<i>' + '★'.repeat(5 - stars) + '</i></span>';
    const BAITN = { dough: ['香饵', 'scented dough'], worm: ['蚯蚓', 'worm'], corn: ['玉米', 'sweetcorn'], red: ['红虫', 'bloodworm'] };
    const LUREN = { popper: ['波爬', 'popper'], vib: ['VIB', 'lipless crank'], minnow: ['米诺', 'minnow'], softbait: ['软虫', 'soft plastic'] };
    // advice for the method in hand: the bait on the float, the lure on a lure rod, the layer at sea;
    // if today suits another method here better, say so after it
    const cur = game.modeId;
    const FLYN = { top: ['干蝇', 'dry fly'], mid: ['若虫', 'nymph'], bottom: ['飘带', 'streamer'] };
    const rig = cur === 'lure' ? (zh ? LUREN[c.lure][0] : LUREN[c.lure][1])
      : cur === 'tai' ? (zh ? BAITN[c.bait][0] : BAITN[c.bait][1])
      : cur === 'fly' ? (zh ? FLYN[c.layer.name][0] : FLYN[c.layer.name][1])
      : cur === 'sea' ? (c.layer.name === 'top' ? (zh ? '水面系' : 'topwater') : (zh ? '铁板' : 'jig'))
      : cur === 'ice' ? (zh ? '小铁板 · 多停顿' : 'small jig, long pauses') : '';
    const better = c.method && c.method !== cur && def.modes.includes(c.method) ? `<span class="alt">${zh ? '今天更宜' : 'Better today:'} ${modeShort(c.method)}</span>` : '';
    const hydroPill = hy && (hy.shortZh || hy.shortEn) ? `<span class="alt hydro-tag">${zh ? hy.shortZh : hy.shortEn}</span>` : '';
    const head = `<b>${zh ? '钓况' : 'Conditions'}</b>${starHtml}<span>${Math.round(c.temp)}°C</span><span>${zh ? c.layerZh : c.layerEn}</span><span>${zh ? '用' : 'use'} ${rig}</span>${hydroPill}${better}`;
    let body = '';
    if (cond.classList.contains('open')) {
      const sp = c.species.map((x) => `<span class="sp">${zh ? x.zh : x.en}<i style="width:${Math.round(x.act * 100)}%"></i></span>`).join('');
      let stationRow = '';
      if (def.id === 'harbor' && game.spot && game.spot.stationId) {
        const stId = game.spot.stationId;
        const stNote = stId === 'bow'
          ? (zh ? '船头迎风高台 · 水面系波爬/铅笔诱金枪鲣鱼概率 +45%' : 'Bow Casting Platform · Topwater popper/pencil tuna strike +45%')
          : stId === 'stern'
            ? (zh ? '船尾顺窝流区 · 放流活饵诱旗鱼/黄条鰤概率 +40%' : 'Stern Chum Slick · Live-bait marlin & amberjack +40%')
            : (zh ? '左舷横流慢摇位 · 垂直铁板滞留探鱼器金框鱼群时间最长' : 'Port Drift Rail · Longest slow-pitch jig residence in sonar fish cone');
        stationRow = `<div class="row"><label>${zh ? '甲板战术' : 'Deck bonus'}</label><span>${stNote}</span></div>`;
      }
      const hydroRow = hy && (hy.labelZh || hy.labelEn)
        ? `<div class="row"><label>${zh ? '实时水文' : 'Hydrology'}</label><span>${zh ? hy.labelZh : hy.labelEn}</span></div>`
        : '';
      const curPreset = getWeatherPreset();
      const presetPills = WEATHER_PRESETS.map((p) => {
        const on = p.id === curPreset;
        return `<button type="button" data-wpreset="${p.id}" style="border:1px solid ${on ? 'rgba(47,111,174,.55)' : 'rgba(83,104,129,.22)'};background:${on ? 'rgba(224,240,252,.95)' : 'rgba(255,255,255,.55)'};color:${on ? '#164d82' : 'var(--ink-2)'};border-radius:999px;padding:2px 8px;font:600 11.5px/1.35 var(--serif);cursor:pointer;">${zh ? p.zh : p.en}</button>`;
      }).join('');
      const weatherRow = `<div class="row"><label>${zh ? '天时意境' : 'Atmosphere'}</label><span style="display:flex;flex-wrap:wrap;gap:4px;">${presetPills}</span></div>`;
      body = `<div class="more"><p>${zh ? c.whyZh : c.whyEn}</p>
        ${weatherRow}
        ${hydroRow}
        ${stationRow}
        <div class="row"><label>${zh ? '季节口诀' : 'Season rule'}</label><span>${zh ? c.sayingZh : c.sayingEn}</span></div>
        <div class="row"><label>${zh ? '推荐水层' : 'Layer'}</label><span>${zh ? c.layerZh : c.layerEn} · ${c.layer.from.toFixed(1)}–${c.layer.to.toFixed(1)} m</span></div>
        <div class="row"><label>${zh ? '活跃鱼种' : 'Biting'}</label><span class="sps">${sp}</span></div></div>`;
    }
    const html = head + body;
    if (force || cond._html !== html) { cond.innerHTML = html; cond._html = html; bumpHudGeom(); }
  }

  /* the layout of the movable pieces (see the HUD comment at the top). Each list is best
     first; the last entries scan the screen from the bottom up for any clear spot. */
  const layout = createLayout();
  const V1 = new THREE.Vector3(), V2 = new THREE.Vector3();
  const below = (c) => c.topB + 8;
  const overlaps = (a, b, m = 9) => a.x < b.r + m && a.r > b.x - m && a.y < b.b + m && a.b > b.y - m;
  const clearAll = (r, obs, m = 9) => r.x >= 0 && r.y >= 0 && !obs.some((o) => overlaps(r, o, m));
  const scanClearBand = (c, w, hh, obs, yStart, yEnd, step) => {
    const vPad = 9;
    for (let y = yStart; step > 0 ? y <= yEnd : y >= yEnd; y += step) {
      if (y < c.pad || y + hh > c.H - c.pad) continue;
      const bandObs = obs.filter((o) => o.y - vPad < y + hh && o.b + vPad > y);
      const free = gaps(c, -1e4, 1e4, bandObs).filter(([a2, b2]) => b2 - a2 >= w + 4);
      for (const [a2, b2] of free) {
        const cx = clamp(Math.round((c.W - w) / 2), Math.ceil(a2 + 2), Math.floor(b2 - w - 2));
        for (const x of [cx, Math.ceil(a2 + 2), Math.floor(b2 - w - 2)]) {
          const r = rect(x, y, w, hh);
          if (clearAll(r, obs, 8.5)) return { x, y };
        }
      }
    }
    return null;
  };
  const scanCentred = (c, w, hh, tk) => scanClearBand(c, w, hh, tk.concat(c.crit), c.H - c.pad - hh, below(c), -8) || scanClearBand(c, w, hh, tk.concat(c.crit), c.pad, c.H - c.pad - hh, 8);
  const scanSide = (left) => (c, w, hh, tk) => {
    const obs = tk.concat(c.crit), x = left ? c.pad : c.W - c.pad - c.railW - w;
    for (let y = c.H - c.pad - hh; y >= below(c); y -= 12) { const r = rect(x, y, w, hh); if (!obs.some((o) => overlaps(r, o))) return { x, y }; }
    return null;
  };
  const besideNamed = (id, gap = 12) => (c, w, hh, tk) => { const f = tk.find((r) => r.id === id); return f ? { x: f.r + gap, y: c.H - c.pad - hh } : null; };
  // the fish bar: dead centre at the top if the corners leave room, else under them. On a
  // phone the fight lives at the bottom, so it sits on top of the instrument strip instead.
  layout.add({ el: fishbar, rank: () => (portraitNow() ? -2 : 1), when: () => fishbar.classList.contains('on'),
    // on a phone or compact height it takes the width of the clearest open stretch
    fit: (c, el, tk) => {
      let w = 0;
      const controlsOnly = el.classList.contains('controls-only');
      if (hud.classList.contains('mobile-compact') && portraitNow()) {
        const obs0 = tk.concat(c.crit);
        const gTop = gaps(c, c.pad, c.pad + 64, obs0).map(([a2, b2]) => b2 - a2).sort((a2, b2) => b2 - a2)[0] || 0;
        w = Math.round(Math.min(248, Math.max(148, gTop >= 156 ? gTop - 8 : c.W - 168)));
      } else if (portraitNow() || c.W <= 1180 || c.H <= 780) {
        const f = tk.find((r) => r.id === 'fight');
        const hh = el.offsetHeight || 52;
        const obs = tk.concat(c.crit);
        let g = 0;
        for (const y of [c.pad, c.tlB + 6, below(c), f ? f.y - hh - 8 : 0, f ? f.b + 8 : 0]) {
          if (y < c.pad || y + hh > c.H - c.pad) continue;
          const gy = gaps(c, y, y + hh, obs).map(([a2, b2]) => b2 - a2).sort((a2, b2) => b2 - a2)[0] || 0;
          if (gy > g) g = gy;
        }
        const maxCap = controlsOnly && c.H <= 420
          ? 236
          : c.H <= 640
            ? 340
            : (c.W <= 1180 ? 390 : (el.classList.contains('big') ? 600 : 460));
        w = Math.round(Math.min(maxCap, c.W - 2 * c.pad, Math.max(g > 0 ? g - 10 : maxCap, 170)));
      }
      if (el._w !== w) {
        const z = hudZoomOf(el);
        el.style.width = w ? `${Math.round(w / z)}px` : '';
        el._w = w;
      }
    },
    places: [
    (c, w, hh, tk) => {
      if (!fishbar.classList.contains('controls-only')) return null;
      const yDock = c.H <= 420 ? Math.max(c.tlB + 52, below(c) + 10) : Math.max(c.tlB + 10, below(c));
      return centred(c, yDock, w, hh, tk.concat(c.crit));
    },
    (c, w, hh, tk) => {
      const f = tk.find((r) => r.id === 'fight');
      if (f && f.y - hh - 8 >= c.topB + 8) return centred(c, f.y - hh - 8, w, hh, tk.concat(c.crit));
      return null;
    },
    (c, w, hh, tk) => (hud.classList.contains('mobile-compact') && portraitNow()
      ? (scanClearBand(c, w, hh, tk.concat(c.crit), c.pad, c.H - c.pad - hh, 4)
        || scanEdgeSlot(c, w, hh, tk.concat(c.crit), { preferRight: true, yMin: c.pad, yMax: c.pad + hh + 64, step: 4 }))
      : null),
    (c, w, hh, tk) => { const f = portraitNow() && tk.find((r) => r.id === 'fight'); return f ? centred(c, f.y - hh - 8, w, hh, tk.concat(c.crit)) : null; },
    (c, w, hh, tk) => { const f = portraitNow() && tk.find((r) => r.id === 'fight'); return f ? centred(c, f.b + 8, w, hh, tk.concat(c.crit)) : null; },
    (c, w, hh, tk) => centred(c, below(c), w, hh, tk.concat(c.crit)),
    (c, w, hh, tk) => scanClearBand(c, w, hh, tk.concat(c.crit), below(c), c.H - c.pad - hh, 6),
    (c, w, hh, tk) => { const q = centred(c, c.pad, w, hh, tk.concat(c.crit)); return q && Math.abs(q.x + w / 2 - c.W / 2) < 40 ? q : null; },
    (c, w, hh, tk) => centred(c, below(c), w, hh, tk.concat(c.crit)),
    (c, w, hh, tk) => centred(c, c.tlB + 8, w, hh, tk.concat(c.crit)),
    (c, w, hh, tk) => centred(c, c.pad, w, hh, tk.concat(c.crit)),
    (c, w, hh, tk) => { const obs = tk.concat(c.crit); for (let y = c.pad; y <= c.H - c.pad - hh; y += 6) { const q = centred(c, y, w, hh, obs); if (q) return q; } return null; },
    (c, w, hh, tk) => scanEdgeSlot(c, w, hh, tk.concat(c.crit), { preferRight: true, yMin: c.pad, yMax: c.H - c.pad, step: 4 }),
    (c, w, hh, tk) => scanEdgeSlot(c, w, hh, tk.concat(c.crit), { preferRight: false, yMin: c.pad, yMax: c.H - c.pad, step: 4 }),
    (c, w, hh, tk) => {
      const obs = tk.concat(c.crit);
      let best = null, bestOv = 1e9;
      for (let y = c.pad; y <= c.H - c.pad - hh; y += 6) {
        for (const x of [Math.round((c.W - w) / 2), c.pad, Math.max(c.pad, c.W - c.pad - w)]) {
          const r = rect(x, y, w, hh);
          if (tk.some((o) => overlaps(r, o))) continue;
          let ov = 0;
          for (const cr of c.crit) {
            ov += Math.max(0, Math.min(r.r, cr.r) - Math.max(r.x, cr.x)) * Math.max(0, Math.min(r.b, cr.b) - Math.max(r.y, cr.y));
          }
          if (ov === 0) return { x, y };
          if (ov < bestOv) { bestOv = ov; best = { x, y }; }
        }
      }
      return best || { x: Math.max(c.pad, (c.W - w) / 2), y: below(c) };
    }] });
  // the action corner: bottom right under the dock (the right thumb on a phone), else bottom left
  layout.add({ el: br, rank: () => -3, when: () => !strikeBtn.classList.contains('hidden') || !strikeMeter.classList.contains('hidden') || !touchbar.classList.contains('hidden'), places: [
    (c, w, hh, tk) => {
      if (mobRig.isActive()) {
        const mr = tk.find((r) => r.id === 'br');
        if (mr) return { x: clamp(mr.r - w, c.pad, c.W - c.pad - w), y: Math.max(c.pad, mr.y - hh - 8) };
      }
      return { x: c.W - c.pad - w, y: c.H - c.pad - hh };
    },
    (c, w, hh) => ({ x: c.W - c.pad - w, y: c.H - c.pad - hh - 90 }),
    (c, w, hh) => ({ x: c.pad, y: c.H - c.pad - hh })] });
  // the instrument card: bottom left; else down the left side; else anywhere clear
  layout.add({ el: fight, when: () => fight.classList.contains('on'),
    // landscape: fight claims the lower-center cockpit before fishbar docks 8px above it
    rank: () => (portraitNow() ? -1 : -2),
    manual: (c, el) => mobRig.manualRect ? mobRig.manualRect('fight', c, el) : null,
    // in the bottom strip it is as wide as the window allows, and the dock is hidden by then
    fit: (c, el, tk) => {
      // on mobile portrait (< 600px), fight instrument strip sits cleanly across full width above both thumb controls
      if (portraitNow() && mobRig.isActive()) {
        const wMob = c.W >= 600 ? Math.min(392, Math.round(c.W - 2 * c.pad - 180)) : Math.round(c.W - 2 * c.pad);
        if (el._w !== wMob) { applyHudPos(el, null, null, wMob); el._w = wMob; }
        return;
      }
      // the strip runs along the bottom, stopping short of the thumb buttons in the corner
      const b2 = tk.find((r) => r.id === 'br');
      const rl = tk.find((r) => r.id === 'rail' && r.r - r.x > 2);
      const w = portraitNow() ? Math.min(430, Math.round(c.W - 2 * c.pad - (b2 && b2.b > c.H - c.pad - 140 ? b2.r - b2.x + 10 : 0) - (rl ? c.railW : 0))) : 0;
      if (el._w !== w) {
        const z = hudZoomOf(el);
        el.style.width = w ? `${Math.round(w / z)}px` : '';
        el._w = w;
      }
    },
    places: [
    (c, w, hh, tk) => {
      if (!(portraitNow() && mobRig.isActive())) return null;
      const fb = tk.find((r) => r.id === 'fishbar');
      if (!fb) return null;
      const y = Math.max(c.tlB + 12, fb.b + 10);
      if (y + hh > c.H - c.pad) return null;
      return { x: c.pad, y };
    },
    (c, w, hh, tk) => {
      if (portraitNow() && mobRig.isActive()) {
        const ml = tk.find((r) => r.id === 'mobleft');
        const mr = tk.find((r) => r.id === 'br');
        const topY = Math.min(ml ? ml.y : c.H, mr ? mr.y : c.H);
        const y = Math.max(below(c), topY - hh - 8);
        return { x: c.pad, y };
      }
      return null;
    },
    (c, w, hh, tk) => {
      if (portraitNow() || hud.classList.contains('mobile-compact') || c.H < 560) return null;
      const obs = tk.concat(c.crit);
      const b = tk.find((r) => r.id === 'bc');
      const y = b ? b.y - hh - 8 : Math.max(below(c) + 8, c.H - c.pad - hh - 72);
      if (y < c.topB + 8) return null;
      return centred(c, y, w, hh, obs);
    },
    (c, w, hh, tk) => {
      const y = c.H - c.pad - hh;
      const r = rect(c.pad, y, w, hh);
      return !tk.concat(c.crit).some((o) => overlaps(r, o)) ? { x: c.pad, y } : null;
    },
    (c, w, hh, tk) => {
      const fb = tk.find((r) => r.id === 'fishbar');
      const y = (hud.classList.contains('mobile-compact') && fb)
        ? Math.max(c.tlB + 12, fb.b + 10)
        : c.tlB + 10;
      const r = rect(c.pad, y, w, hh);
      return !tk.concat(c.crit).some((o) => overlaps(r, o)) ? { x: c.pad, y } : null;
    },
    scanSide(true),
    (c, w, hh, tk) => centred(c, below(c), w, hh, tk.concat(c.crit)),
    scanSide(false),
    (c, w, hh, tk) => scanClearBand(c, w, hh, tk.concat(c.crit), c.pad, c.H - c.pad - hh, 4),
    scanCentred,
    (c, w, hh, tk) => {
      if (portraitNow() && mobRig.isActive()) {
        const ml = tk.find((r) => r.id === 'mobleft');
        const mr = tk.find((r) => r.id === 'br');
        const topY = Math.min(ml ? ml.y : c.H, mr ? mr.y : c.H);
        return { x: c.pad, y: Math.max(below(c), topY - hh - 8) };
      }
      return { x: c.pad, y: c.H - c.pad - hh };
    }] });
  // the offshore sonar: console-right beside the dock when clear, or edge-scanned away from PiP on phones
  layout.add({ el: sonar, rank: () => -2, when: () => !sonar.classList.contains('hidden'),
    manual: (c, el) => mobRig.manualRect ? mobRig.manualRect('sonar', c, el) : null,
    places: [
      (c, w, hh) => (!portraitNow() ? { x: Math.max(c.pad, c.W - c.pad - c.railW - w), y: Math.max(below(c), Math.round((c.H - hh) * 0.5)) } : null),
      (c, w, hh, tk) => scanEdgeSlot(c, w, hh, tk.concat(c.crit), { preferRight: true, yMin: below(c), yMax: c.H - c.pad }),
      (c, w, hh, tk) => scanEdgeSlot(c, w, hh, tk.concat(c.crit), { preferRight: false, yMin: below(c), yMax: c.H - c.pad }),
      scanSide(false), scanSide(true), scanCentred
    ] });
  // the ice flasher: bottom left, else beside the instrument card, else down either side
  layout.add({ el: flasher, rank: () => 4, manual: (c, el) => mobRig.manualRect ? mobRig.manualRect('flasher', c, el) : null, places: [
    (c, w, hh, tk) => { const r = rect(c.pad, c.H - c.pad - hh, w, hh); return !tk.concat(c.crit).some((o) => overlaps(r, o)) ? { x: r.x, y: r.y } : null; },
    (c, w, hh, tk) => { const p = besideNamed('fight')(c, w, hh, tk); if (!p) return null; const r = rect(p.x, p.y, w, hh); return p.x + w <= c.W - c.pad && !tk.concat(c.crit).some((o) => overlaps(r, o)) ? p : null; },
    (c, w, hh, tk) => { const r = rect(c.pad, c.tlB + 10, w, hh); return !tk.concat(c.crit).some((o) => overlaps(r, o)) ? { x: r.x, y: r.y } : null; },
    scanSide(true), scanSide(false),
    (c, w, hh, tk) => scanEdgeSlot(c, w, hh, tk.concat(c.crit), { preferRight: true, yMin: c.pad, yMax: c.H - c.pad, step: 6 }),
    (c, w, hh, tk) => scanEdgeSlot(c, w, hh, tk.concat(c.crit), { preferRight: false, yMin: c.pad, yMax: c.H - c.pad, step: 6 }),
    scanCentred] });
  // the tutorial card: bottom left, else under the name, else anywhere clear
  layout.add({ el: coach.card, rank: () => 3,
    // on a narrow or portrait window keep width nimble so it fits cleanly beside target/docks
    fit: (c, el) => {
      const cap = portraitNow() ? (c.W >= 600 ? 280 : 300) : 340;
      const w = Math.round(Math.min(cap, c.W - 2 * c.pad - (hud.classList.contains('mobile-compact') ? 0 : c.railW + 8)));
      if (el._mw !== w) { applyHudPos(el, null, null, w); el._mw = w; }
    },
    places: [
    (c, w, hh, tk) => {
      if (!mobRig.isActive() || !hud.classList.contains('mobile-compact')) return null;
      const topInset = (mobRig.insets && mobRig.insets().top) || 0;
      return centred(c, Math.max(c.pad + topInset, c.tlB + 6), w, hh, tk.concat(c.crit));
    },
    (c, w, hh) => ({ x: c.pad, y: c.H - c.pad - hh }),
    (c, w, hh) => ({ x: c.pad, y: c.tlB + 8 }),
    scanSide(true),
    (c, w, hh, tk) => scanEdgeSlot(c, w, hh, tk.concat(c.crit), { preferRight: false, yMin: c.tlB + 4, yMax: c.H - c.pad, step: 6 }),
    (c, w, hh, tk) => scanEdgeSlot(c, w, hh, tk.concat(c.crit), { preferRight: true, yMin: below(c), yMax: c.H - c.pad, step: 6 }),
    (c, w, hh, tk) => { const obs = tk.concat(c.crit); for (let y = c.pad; y <= c.H - c.pad - hh; y += 6) { const q = centred(c, y, w, hh, obs); if (q) return q; } return null; },
    (c, w, hh, tk) => centred(c, below(c), w, hh, tk.concat(c.crit)),
    scanCentred] });
  /* the hint stack: the free stretch along the bottom nearest the middle, as wide as that
     stretch allows; if the fish is down there, the top of the screen under the corners */
  layout.add({ el: bc, rank: () => (!portraitNow() && !hud.classList.contains('mobile-compact') && (root.clientHeight || engine.height) >= 560 ? -3 : 2), when: () => !!(hint.firstChild || !modechips.classList.contains('hidden') || flyMeter.classList.contains('on')),
    fit: (c, el, tk) => {
      // as wide as the widest free stretch among the bands it is about to try, so that it
      // always fits one of them rather than ending up over the corners
      const obs = tk.concat(c.crit);
      const hh = Math.max(44, el.offsetHeight);
      const b2 = tk.find((r) => r.id === 'br' || r.id === 'fight');
      let g = 0;
      for (const y of [c.H - c.pad - hh, b2 ? b2.y - hh - 8 : 0, below(c)]) {
        if (y <= 0) continue;
        g = Math.max(g, gaps(c, y, y + hh, obs).map(([a2, b3]) => b3 - a2).sort((a2, b3) => b3 - a2)[0] || 0);
      }
      // with no stretch wide enough anywhere (or on compact short-landscape phones), cut to first step
      const wantTight = g < 170 || (mobRig.isActive() && (c.W < 440 || c.H <= 500));
      if (el.classList.contains('tight') !== wantTight) el.classList.toggle('tight', wantTight);
      const maxAllow = wantTight && c.H <= 500 && mobRig.isActive() ? Math.min(300, Math.max(g - 16, 150)) : 680;
      const w = Math.round(Math.min(maxAllow, c.W - 2 * c.pad - (hud.classList.contains('mobile-compact') ? 0 : c.railW), Math.max(g - 8, 150)));
      if (el._mw !== w) { el.style.maxWidth = `${w}px`; el._mw = w; }
    },
    places: [
      (c, w, hh, tk) => centred(c, c.H - c.pad - hh, w, hh, tk.concat(c.crit)),
      // on a phone the buttons are in the bottom corner: the line sits just above them
      (c, w, hh, tk) => { const b2 = tk.find((r) => r.id === 'br' || r.id === 'fight'); return b2 ? centred(c, b2.y - hh - 8, w, hh, tk.concat(c.crit)) : null; },
      (c, w, hh, tk) => centred(c, below(c), w, hh, tk.concat(c.crit)),
      (c, w, hh, tk) => { const fb = tk.find((r) => r.id === 'fishbar'); return fb ? centred(c, fb.b + 10, w, hh, tk.concat(c.crit)) : null; },
      scanCentred,
      (c, w, hh, tk) => scanEdgeSlot(c, w, hh, tk.concat(c.crit), { preferRight: false, yMin: c.pad, yMax: c.H - c.pad, step: 6 }),
      (c, w, hh, tk) => scanEdgeSlot(c, w, hh, tk.concat(c.crit), { preferRight: true, yMin: c.pad, yMax: c.H - c.pad, step: 6 }),
      (c, w, hh, tk) => { const f = tk.find((r) => r.id === 'fight'); const x = c.pad, y = f ? f.y - hh - 8 : c.H - c.pad - hh; return !tk.concat(c.crit).some((o) => overlaps(rect(x, y, w, hh), o)) ? { x, y } : null; },
      (c, w, hh, tk) => { const x = Math.max(c.pad, c.W - c.pad - c.railW - w), y = c.H - c.pad - hh; return !tk.concat(c.crit).some((o) => overlaps(rect(x, y, w, hh), o)) ? { x, y } : null; },
      (c, w, hh, tk) => { const b2 = tk.find((r) => r.id === 'br' || r.id === 'fight'); return { x: Math.max(c.pad, (c.W - w) / 2), y: b2 ? Math.max(c.pad, b2.y - hh - 8) : c.H - c.pad - hh }; }] });
  // toasts: under the top furniture (and under the fish bar when that is up), strictly avoiding PiP & target
  layout.add({ el: toasts, rank: () => 5, when: () => toasts.children.length > 0 && !hud.classList.contains('fighting'),
    fit: (c, el) => {
      while (el.children.length > 2) el.firstElementChild.remove();
      const mw = Math.round(Math.min(c.W <= 420 ? 196 : (c.H <= 500 ? 228 : 390), c.W - 2 * c.pad));
      if (el._mw !== mw) { el.style.maxWidth = `${mw}px`; el._mw = mw; }
    },
    places: [
    (c, w, hh, tk) => scanClearBand(c, w, hh, tk.concat(c.crit), below(c), c.H - c.pad - hh, 4),
    (c, w, hh, tk) => scanClearBand(c, w, hh, tk.concat(c.crit), c.pad, c.H - c.pad - hh, 4),
    (c, w, hh, tk) => centred(c, below(c), w, hh, tk.concat(c.crit)),
    (c, w, hh, tk) => { const fb = tk.find((r) => r.id === 'fishbar'); return fb ? centred(c, fb.b + 10, w, hh, tk.concat(c.crit)) : null; },
    scanCentred,
    (c, w, hh, tk) => {
      let best = null, bestOv = 1e9;
      for (let y = c.pad; y <= c.H - c.pad - hh; y += 6) {
        const free = gaps(c, y, y + hh, tk).filter(([a2, b2]) => b2 - a2 >= w);
        for (const [a2, b2] of free) {
          for (const x of [Math.round((a2 + b2 - w) * 0.5), Math.ceil(a2), Math.floor(b2 - w)]) {
            const r = rect(x, y, w, hh);
            if (tk.some((o) => overlaps(r, o, 4))) continue;
            let ov = 0;
            for (const cr of c.crit) {
              ov += Math.max(0, Math.min(r.r, cr.r) - Math.max(r.x, cr.x)) * Math.max(0, Math.min(r.b, cr.b) - Math.max(r.y, cr.y));
            }
            if (ov === 0) return { x, y };
            if (ov < bestOv) { bestOv = ov; best = { x, y }; }
          }
        }
      }
      return best;
    },
    (c, w, hh, tk) => scanEdgeSlot(c, w, hh, tk.concat(c.crit), { preferRight: false, yMin: c.pad, yMax: c.H - c.pad, step: 4 }),
    (c, w, hh, tk) => scanEdgeSlot(c, w, hh, tk.concat(c.crit), { preferRight: true, yMin: c.pad, yMax: c.H - c.pad, step: 4 })] });
  // a new window size is a fresh start: every piece picks again from the top of its list
  window.addEventListener('resize', () => {
    signal._sw = 0;
    bumpHudGeom();
    for (const p of layout.pieces) p.cur = -1;
    if (hintKey) paintHint(hintKey);     // a narrower window carries fewer steps
  });
  if (typeof ResizeObserver === 'function') {
    const hudRo = new ResizeObserver(() => bumpHudGeom());
    for (const fixedEl of [tl, ledger, rail.el, metabar.el]) {
      if (fixedEl) hudRo.observe(fixedEl);
    }
  }
  const portraitNow = () => (root.clientWidth || engine.width) < (root.clientHeight || engine.height);
  const vis = (el) => el && el.isConnected && !el.classList.contains('hidden') && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none';
  const setCls = (el, c, on) => {
    const want = !!on;
    if (el.classList.contains(c) !== want) el.classList.toggle(c, want);
  };
  const hudGeomCache = {
    key: '',
    fixedBase: [],
    tlRect: null,
    pipLabelW: 0,
    pipLabelH: 0,
    topB: 0,
    tlB: 0,
    railW: 66,
    safeB: 0
  };

  ui.update = (dt) => {
    bootFrame();
    clockT += dt; condT += dt;
    if (clockT > 0.5) {
      clockT = 0;
      const cc = where.querySelector('.clockchip');
      if (cc) {
        const nextClock = clockText();
        if (cc.textContent !== nextClock) cc.textContent = nextClock;
      }
    }
    if (condT > 1) { condT = 0; paintCond(); }
    ledgerT += dt;
    if (ledgerT > 1) { ledgerT = 0; if (game.state === 'play') renderLedger(); }
    const m = game.mode;
    // the HUD is laid out in the window's own pixels: the canvas can be a frame behind a resize
    const W = root.clientWidth || engine.width, H = root.clientHeight || engine.height;
    const zh = zhNow();
    const playing = game.state === 'play' && !ui.screen;
    const narrow = W < 640, portrait = W < H;
    const shortLandscape = H <= 500 && W > H;
    const anyModal = !!(ui.modalOpen && root.querySelector('.modal'));
    controlMode.update({ width: W, height: H });
    if (ui.modalOpen !== anyModal) ui.modalOpen = anyModal;
    setCls(hud, 'modal-open', anyModal);
    const calmWait = !!(playing && m && ['waiting', 'settling', 'drift', 'retrieve', 'jig', 'drop'].includes(m.state));
    const fightingNow = !!(playing && m && m.state === 'fight');
    const revealingNow = game.state === 'reveal' || !!(playing && m && m.state === 'landing');
    const touchNow = !!game.input.touch;
    const schemeNow = effectiveControlScheme();
    const urgentHudRestore = !!(playing && m && ['bite', 'take', 'fight', 'landing', 'hand'].includes(m.state));
    if (hudPods.isZen() && urgentHudRestore) {
      hudPods.setZen(false);
      renderWhere();
      renderRail();
    }
    hudPods.tick({ W, H, playing, fighting: fightingNow });
    const scaleInfo = hudPods.applyScale({ hud, W, H, touch: touchNow });
    const hudScale = scaleInfo.applied;
    const tlFoldedNow = hudPods.isFolded('tl', { W, H, playing, fighting: fightingNow });
    if (tl.classList.contains('tl-folded') !== tlFoldedNow) renderWhere();
    const railDrawerFolded = hudPods.isFolded('rail', { W, H, playing, fighting: fightingNow });
    if (effectiveRailDrawerFolded !== railDrawerFolded) {
      effectiveRailDrawerFolded = railDrawerFolded;
      renderRail();
    }
    setCls(rail.el, 'rail-drawer-closed', railDrawerFolded);
    setCls(hud, 'hud-zen', hudPods.isZen());
    setCls(hud, 'calm-wait', calmWait);
    setCls(hud, 'hud-focus-cast', !!(playing && m && m.state !== 'ready'));
    setCls(hud, 'fighting', fightingNow);
    setCls(hud, 'land-focus', !!(fightingNow && m && m.fight && m.fight.canLand));
    setCls(hud, 'revealing', revealingNow);
    setCls(hud, 'narrow', narrow);
    setCls(hud, 'portrait', portrait);
    setCls(hud, 'short-landscape', shortLandscape);
    setCls(hud, 'coarse', touchNow);
    setCls(hud, 'mobile-ui', touchNow);
    setCls(hud, 'scheme-kbmouse', schemeNow === 'kbmouse');
    setCls(hud, 'scheme-keyboard', schemeNow === 'keyboard');
    setCls(hud, 'scheme-mouse', schemeNow === 'mouse');
    setCls(hud, 'scheme-touch', schemeNow === 'touch');
    for (const d of [rail, metabar]) setCls(d.el, 'coarse', touchNow);
    setCls(metabar.el, 'tiny', narrow);
    // the desk is for between casts: it steps aside while a fish is on a small screen
    setCls(metabar.el, 'hidden', !!(narrow && fightingNow));
    const mobCompact = !!(touchNow && (W <= 760 || H <= 500));
    const railAutoPeekWanted = !!(touchNow && !mobCompact && playing && (shortLandscape || fightingNow));
    if (!railAutoPeekWanted) railForceOpen = false;
    const railAutoPeek = railAutoPeekWanted && !railForceOpen;
    setCls(rail.el, 'rail-peek', !mobCompact && (railCollapsed || railAutoPeek));
    setCls(rail.el, 'auto-peek', railAutoPeek);
    setCls(rail.el, 'short-grid', shortLandscape && !mobCompact);
    const showRailToggle = !!(touchNow && !mobCompact && playing && !(narrow && fightingNow));
    setCls(railToggle, 'hidden', !showRailToggle);
    setCls(railToggle, 'auto-peek', railAutoPeekWanted);
    if (showRailToggle) {
      const collapsedNow = rail.el.classList.contains('rail-peek');
      const railTxt = collapsedNow
        ? (zh ? '▴ 展开工具栏' : '▴ Expand Tools')
        : (zh ? '▾ 收起工具栏' : '▾ Collapse Tools');
      if (railToggle._t !== railTxt) { railToggle.textContent = railTxt; railToggle._t = railTxt; }
    }
    const pipChipEl = where.querySelector('.pip-toggle');
    if (pipChipEl) pipChipEl.style.display = (!touchNow && shortLandscape) ? 'none' : '';
    const polChipEl = where.querySelector('.pol-toggle');
    if (polChipEl) polChipEl.style.display = (!touchNow && shortLandscape) ? 'none' : '';
    // the cards other modules hang on the HUD join the top-left column, so the layout
    // counts them with the rest of the furniture instead of finding them in its way
    for (const id of ['tourney', 'so-chip']) {
      const el = document.getElementById(id);
      if (el && el.parentElement !== tl) {
        tl.append(el);
        bumpHudGeom();
      }
    }

    // the inset's label under it, and the signal beside it (above it on a tall screen)
    const pip = game.lastPip;
    let pipC = null;
    const sigLong = (signal.textContent || '').length > 6;
    if (signal.classList.contains('long') !== sigLong) {
      signal.classList.toggle('long', sigLong);
      signal._sw = 0;
    }
    if (pip && playing) {
      const cx = pip.center[0] * W, cy = (1 - pip.center[1]) * H, r = pip.radius * H;
      pipC = { cx, cy, r };
      const sw = signal._sw || (signal._sw = signal.offsetWidth || 200);
      const plTop = cy + r + 8;
      if (pipLabel._lx == null || Math.abs(pipLabel._lx - cx) > 0.25) { pipLabel.style.left = `${cx}px`; pipLabel._lx = cx; }
      if (pipLabel._ly == null || Math.abs(pipLabel._ly - plTop) > 0.25) { pipLabel.style.top = `${plTop}px`; pipLabel._ly = plTop; }
      if (pipLabel._op !== 1) { pipLabel.style.opacity = 1; pipLabel._op = 1; }
      const PIPL = { float: ['漂相', 'Float'], lure: ['水下镜头', 'Lure cam'], fly: ['飞蝇', 'The fly'], hole: ['冰洞', 'Under the ice'], live: ['活饵', 'Live bait'] };
      const pl = PIPL[pip.label] || PIPL.lure;
      let extra = '';
      if (pip.label === 'float' && m && m.visibleSegs != null) extra = `<b>${T().floatSegs(m.visibleSegs)}</b>`;
      if (pip.label === 'fly' && m && m.drag != null) extra = `<b class="${m.drag > 0.55 ? 'bad' : ''}">${m.drag > 0.55 ? (zh ? '拖漂' : 'Dragging') : m.drag > 0.2 ? (zh ? '快拖了' : 'Drag coming') : (zh ? '自然漂' : 'Drag-free')}</b>`;
      const html = `${zh ? pl[0] : pl[1]}${extra}`;
      if (pipLabel._h !== html) { pipLabel.innerHTML = html; pipLabel._h = html; bumpHudGeom(); }
      const sx = portrait ? cx : Math.max(sw / 2 + 12, cx - r - 24 - sw / 2);
      const sy = portrait ? cy + r + 64 : cy;
      if (signal._sx == null || Math.abs(signal._sx - sx) > 0.25) { signal.style.left = `${sx}px`; signal._sx = sx; }
      if (signal._sy == null || Math.abs(signal._sy - sy) > 0.25) { signal.style.top = `${sy}px`; signal._sy = sy; }
    } else {
      if (pipLabel._op !== 0) { pipLabel.style.opacity = 0; pipLabel._op = 0; }
      const sx = W * 0.5, sy = H * 0.28;
      if (signal._sx == null || Math.abs(signal._sx - sx) > 0.25) { signal.style.left = `${sx}px`; signal._sx = sx; }
      if (signal._sy == null || Math.abs(signal._sy - sy) > 0.25) { signal.style.top = `${sy}px`; signal._sy = sy; }
    }

    // the fight: instrument card, fish bar, danger rim
    F.update(m, dt, W, H);
    if (m && m.fight && m.state === 'fight') {
      const f = m.fight;
      if (f.dragKg != null && f.dist > f.maxDist * 0.7 && !f.warned) { f.warned = true; ui.toast(zh ? '线快被拉光了。滚轮往上，把泄力调紧。' : 'Almost out of line. Scroll up to tighten the drag.', { tone: 'bad' }); }
    }
    // Mobile ergonomic thumb rig (strictly active only when input.touch === true)
    mobRig.update(dt, { W, H, playing, narrow, portrait });
    const useMob = mobRig.isActive();
    paintMouseModeChips(playing, m);

    // Unified top-center reel / drag / depth cockpit
    {
      const tai = game.modeId === 'tai';
      const raid = game.modeId === 'raid';
      const st = m && m.state;
      const validState = !!(m && !raid && !['casting', 'cast', 'striking', 'landing', 'reveal', 'drill', 'augerOut', 'hand', 'tipland'].includes(st));
      const fightRoomOk = !fightingNow || (!shortLandscape && W >= 1060 && !tai);
      const show = !!(playing && validState && !narrow && !useMob && fightRoomOk);
      const cruiseFolded = hudPods.isFolded('cruise', { W, H, playing, fighting: fightingNow });
      if (reelbox.classList.contains('hidden') !== !show) { setCls(reelbox, 'hidden', !show); bumpHudGeom(); }
      if (F.setReelboxVisible) F.setReelboxVisible(show);
      if (F.setControlDockActive) F.setControlDockActive(show && !fightingNow);
      fishbar.classList.toggle('cruise-folded', !!(show && !fightingNow && cruiseFolded));
      cruiseSummaryBtn.classList.toggle('hidden', !show);
      cruiseSummaryBtn.setAttribute('aria-expanded', show && !cruiseFolded ? 'true' : 'false');
      for (const kbd of reelbox.querySelectorAll('kbd.hud-kbd')) {
        kbd.style.display = keyboardCapsVisible() ? '' : 'none';
      }
      if (show) {
        const cruiseBits = ['⚙️'];
        const showGearDrag = !tai;
        const showDepth = !fightingNow && !(game.modeId === 'sea' && m.rig === 'topwater');
        const visSig = `${showGearDrag ? 1 : 0}|${showDepth ? 1 : 0}`;
        if (reelbox._visSig !== visSig) {
          reelbox._visSig = visSig;
          setCls(rbGearGrp, 'hidden', !showGearDrag);
          setCls(rbDragGrp, 'hidden', !showGearDrag);
          setCls(rbDepthGrp, 'hidden', !showDepth);
          bumpHudGeom();
        }
        if (showGearDrag) {
          const gLbl = zh ? '速比' : 'Gear';
          if (rbGearLbl._t !== gLbl) { rbGearLbl.textContent = gLbl; rbGearLbl._t = gLbl; }
          const g = clamp(game.reelGear || 3, 1, 5);
          if (!rbGearSlider._dragging && +rbGearSlider.value !== g) rbGearSlider.value = String(g);
          const gTxt = `G${g}`;
          if (rbGearVal._t !== gTxt) { rbGearVal.textContent = gTxt; rbGearVal._t = gTxt; }

          const dLbl = zh ? '泄力' : 'Drag';
          if (rbDragLbl._t !== dLbl) { rbDragLbl.textContent = dLbl; rbDragLbl._t = dLbl; }
          const frac = game.dragFrac ? game.dragFrac() : 0.45;
          const pct = Math.round(clamp(frac * 100, 15, 90));
          if (!rbDragSlider._dragging && Math.abs(+rbDragSlider.value - pct) >= 1) rbDragSlider.value = String(pct);
          const ln = lineFor(game.modeId);
          const dKg = (m.fight && m.fight.dragKg != null) ? m.fight.dragKg : (typeof m.drag === 'number' ? m.drag : ((ln ? ln.breakKg : 8) * frac));
          const dTxt = `${dKg.toFixed(1)}kg`;
          if (rbDragVal._t !== dTxt) { rbDragVal.textContent = dTxt; rbDragVal._t = dTxt; }
          const dragTier = clamp(Math.round((pct - 15) / 18.75) + 1, 1, 5);
          cruiseBits.push(zh ? `速${g}` : `G${g}`);
          cruiseBits.push(zh ? `泄G${dragTier}` : `Drag ${dragTier}`);
        }
        if (showDepth) {
          const dpLbl = zh ? '钓深' : 'Depth';
          if (rbDepthLbl._t !== dpLbl) { rbDepthLbl.textContent = dpLbl; rbDepthLbl._t = dpLbl; }
          const bnd = depthBoundsForMode(game);
          const bSig = `${bnd.min}|${bnd.max}|${bnd.step}`;
          if (rbDepthSlider._bSig !== bSig) {
            rbDepthSlider._bSig = bSig;
            rbDepthSlider.min = String(bnd.min);
            rbDepthSlider.max = String(bnd.max);
            rbDepthSlider.step = String(bnd.step);
          }
          const depM = getModeTargetDepth(game);
          if (!rbDepthSlider._dragging && Math.abs(+rbDepthSlider.value - depM) >= 0.05) rbDepthSlider.value = depM.toFixed(1);
          const dpTxt = `${depM.toFixed(1)}m`;
          if (rbDepthVal._t !== dpTxt) { rbDepthVal.textContent = dpTxt; rbDepthVal._t = dpTxt; }
          cruiseBits.push(`${depM.toFixed(1)}m`);
        }
        const cruiseTxt = `${cruiseBits.join(' · ')} ${cruiseFolded ? '▾' : '▴'}`;
        if (cruiseSummaryBtn._t !== cruiseTxt) { cruiseSummaryBtn.textContent = cruiseTxt; cruiseSummaryBtn._t = cruiseTxt; }
      } else {
        if (F.setControlDockActive) F.setControlDockActive(false);
        fishbar.classList.remove('cruise-folded');
      }
    }

    // 提杆: the dial and the big button, whenever a bite could be on the hook
    let biteNow = false, armed = false;
    {
      const st = m && m.state;
      const tai = game.modeId === 'tai';
      const landReady = !!(playing && m && m.state === 'fight' && m.fight && m.fight.canLand);
      const landTool = landReady && game.landingToolFor ? game.landingToolFor(m.fight.c) : 'net';
      const schemeNow = effectiveControlScheme();
      const flySip = game.modeId === 'fly' && m && m.rise && m.rise.phase === 'sip';
      const seaStrikeWindow = game.modeId === 'sea' && !!(m && (st === 'bite' || st === 'take' || st === 'strike' || m.pendingBite));
      const iceBite = game.modeId === 'ice' && !!(st === 'bite' || (m && m.flasher && m.flasher.bite));
      // every method gets the button: 提杆 on the float, 刺鱼 on lure/jig/fly bite, AND 投鱼叉/下搭钩/下抄网 when ready to land!
      biteNow = !tai && (st === 'bite' || flySip || seaStrikeWindow || iceBite);
      armed = playing && (landReady || (tai && (st === 'waiting' || st === 'settling' || st === 'striking')) || biteNow);
      setCls(strikeBtn, 'hidden', !armed || useMob);
      setCls(strikeBtn, 'bite', !!biteNow || landReady);
      setCls(strikeBtn, 'land-ready', landReady);
      if (armed && !useMob) {
        let word;
        if (landReady) {
          word = landTool === 'harpoon' ? (zh ? '投掷鱼叉' : 'Harpoon!')
            : landTool === 'gaff' ? (zh ? '下搭钩' : 'Gaff!')
              : landTool === 'swing' ? (zh ? '飞鱼上岸' : 'Swing!')
                : (zh ? '下抄网' : 'Net!');
        } else {
          word = biteNow ? (zh ? '刺鱼' : 'Set!') : st === 'striking' ? (zh ? '扬竿' : 'Lift') : (zh ? '提杆' : 'Strike');
        }
        const key = schemeNow === 'touch'
          ? ''
          : schemeNow === 'mouse'
            ? (landReady || biteNow ? (zh ? '右键 / 圆钮' : 'RMB / Button') : (zh ? '左键' : 'LMB'))
            : schemeNow === 'keyboard'
              ? (landReady || biteNow ? (zh ? '空格 / J' : 'Space / J') : 'J')
              : (landReady ? (zh ? '空格 / 右键' : 'Space / RMB') : biteNow ? (zh ? '左键 / J' : 'LMB / J') : (zh ? '左键 / J' : 'LMB / J'));
        if (strikeBtn._w !== word + key) { strikeBtn.querySelector('.w').textContent = word; strikeBtn.querySelector('.k').textContent = key; setCls(strikeBtn.querySelector('.k'), 'hidden', !key); strikeBtn._w = word + key; strikeBtn.setAttribute('aria-label', word); }
        setCls(strikeBtn, 'hot', st === 'striking' || landReady);
        setCls(strikeBtn, 'nib', !landReady && !!(m.signal && m.signal.type === 'dian'));
      }
      const sg = m && m.signal;
      const showMeter = armed && !useMob && !!(m.pending || m.strikeEl) && (sg || m.strikeEl);
      setCls(strikeMeter, 'hidden', !showMeter);
      if (showMeter) {
        const fill = strikeMeter.querySelector('.fill'), band = strikeMeter.querySelector('.band'), cap = strikeMeter.querySelector('.cap');
        const AL = 244;  // arc length of the dial, in viewBox units
        let u = 0, b0 = -1, b1 = -1;
        if (sg) { u = clamp((m.t - sg.t0) / sg.dur, 0, 1); b0 = sg.window[0] / sg.dur; b1 = sg.window[1] / sg.dur; }
        else if (m.strikeEl) { u = 1; }
        if (sg && sg.type === 'dian') { b0 = b1 = -1; }
        if (b0 >= 0) {
          band.style.strokeDasharray = `${Math.max(1, (b1 - b0) * AL)} 999`;
          band.style.strokeDashoffset = `${-(b0 * AL)}`;
        } else band.style.strokeDasharray = `0 999`;
        fill.style.strokeDasharray = `${Math.max(0, u * AL)} 999`;
        const el = m.strikeEl;
        const inWin = b0 >= 0 && u >= b0 && u <= b1;
        fill.style.stroke = el === 'clean' ? '#8fd0a8' : el ? '#d0554a' : inWin ? '#f0d49a' : '#f5f2ea';
        cap.textContent = el === 'clean' ? (zh ? '中鱼' : 'Hooked') : el === 'early' ? (zh ? '太早' : 'Too early') : el === 'late' ? (zh ? '太晚' : 'Too late') : el === 'nibble' ? (zh ? '只是小抖，别动' : 'A nibble: hold') : sg && sg.type === 'dian' ? (zh ? '小点，别动' : 'A nibble: wait') : sg ? (inWin ? (zh ? '就是现在，提！' : 'Now: lift!') : (zh ? '顿口来了' : 'A bite is coming')) : '';
        setCls(cap, 'bad', el === 'early' || el === 'late' || el === 'nibble');
        setCls(strikeMeter, 'now', inWin && !el);
      }
    }
    // touch buttons follow what the moment needs (superseded by mobRig when active)
    if (!useMob && touchNow && playing && m) {
      let sp = null, tw = null;
      if (m.fight && m.fight.canLand) {
        const lt = game.landingToolFor ? game.landingToolFor(m.fight.c) : (game.canSwing(m.fight.c) ? 'swing' : 'net');
        sp = lt === 'harpoon' ? (zh ? '鱼叉' : 'Harpoon')
          : lt === 'gaff' ? (zh ? '搭钩' : 'Gaff')
            : lt === 'swing' ? (zh ? '飞鱼' : 'Swing')
              : (zh ? '抄网' : 'Net');
      }
      else if (m.state === 'bite' && !armed) sp = zh ? '刺鱼' : 'Set';
      if (game.modeId === 'lure' && m.state === 'retrieve') tw = zh ? '抽竿' : 'Twitch';
      if (game.modeId === 'sea' && (m.state === 'jig' || m.state === 'bite')) tw = zh ? '抽' : 'Jig';
      const lo = (game.modeId === 'lure' && m.state === 'retrieve') || (game.modeId === 'sea' && ['jig', 'drop'].includes(m.state)) ? (zh ? '按住放线' : 'Hold: let out') : null;
      setCls(tLet, 'hidden', !lo); if (tLet.textContent !== (lo || '')) tLet.textContent = lo || '';
      setCls(touchbar, 'hidden', !sp && !tw && !lo);
      setCls(tSpace, 'hidden', !sp); if (tSpace.textContent !== (sp || '')) tSpace.textContent = sp || '';
      setCls(tSpace, 'land', !!(m.fight && m.fight.canLand));
      setCls(tTwitch, 'hidden', !tw); if (tTwitch.textContent !== (tw || '')) tTwitch.textContent = tw || '';
    } else setCls(touchbar, 'hidden', true);
    // chum status
    {
      const balls = game.chum && game.chum.balls ? game.chum.balls.filter((b) => game.time - b.t < 300) : [];
      const show = !!(balls.length && playing);
      if (chumChip.classList.contains('hidden') !== !show) {
        chumChip.classList.toggle('hidden', !show);
        bumpHudGeom();
      }
      if (show) {
        const bp = m && m.baitPos ? m.baitPos() : null;
        const here = bp ? game.chumAt(bp) : 0;
        const age = game.time - balls[balls.length - 1].t;
        const state = age < 25 ? (zh ? '鱼在聚' : 'Fish gathering') : age > 200 ? (zh ? '窝子快散了' : 'Fading') : (zh ? '鱼在吃窝' : 'Fish feeding');
        const kStr = (here * 100).toFixed(0) + '%';
        if (chumChip._k !== kStr) { chumChip.querySelector('i').style.setProperty('--k', kStr); chumChip._k = kStr; }
        const cTxt = bp
          ? `${zh ? '窝子' : 'Chum'} · ${state} · ${here > 0.15 ? (zh ? `钓组在窝里 ${Math.round(here * 100)}%` : `bait on the spot ${Math.round(here * 100)}%`) : (zh ? '钓组不在窝子上' : 'bait is off the spot')}`
          : `${zh ? '窝子' : 'Chum'} · ${state}`;
        if (chumChip._txt !== cTxt) { chumChip.querySelector('span').textContent = cTxt; chumChip._txt = cTxt; bumpHudGeom(); }
        setCls(chumChip, 'off', !!bp && here <= 0.15);
      }
    }
    // the sounder at sea; on a short window it shrinks toward its right edge, so the inset the
    // sea module puts beside it never ends up underneath it
    // the sounder finds fish; with one on the line a small screen needs the room instead
    const sea = game.modeId === 'sea' && playing && !((narrow || shortLandscape) && fightingNow);
    const sonarFolded = hudPods.isFolded('sonar', { W, H, playing, fighting: fightingNow });
    setCls(sonar, 'hidden', !sea);
    sonar.classList.toggle('pod-minimized', !!(sea && sonarFolded));
    if (sea && m) {
      sonarView.draw(m, dt);
      const feed = m.sonarFeed ? m.sonarFeed() : null;
      const depthTxt = feed && Number.isFinite(feed.bottom) ? `${feed.bottom.toFixed(1)}m` : '';
      const sonarBadge = `${zh ? '📡 声呐' : '📡 Sonar'}${depthTxt ? ` ${depthTxt}` : ''}${sonarFolded ? ` ${zh ? '[展开+]' : '[Expand+]'}` : ''}`;
      sonarMiniBtn.textContent = sonarFolded ? (zh ? '展开+' : 'Expand+') : '−';
      sonarMiniLabel.textContent = sonarBadge;
    }
    // the flasher is how you find the fish; once one is on the line a small screen needs the
    // room for the fight instead
    // Live 4-state bamboo-net targeting pill at Neighbor's Pond ('raid' mode)
    const raidOn = !!(game.modeId === 'raid' && playing && m && m.raidStatus);
    setCls(raidHud, 'hidden', !raidOn);
    if (raidOn) {
      const rs = m.raidStatus;
      const spObj = rs.fishId && SPECIES[rs.fishId];
      const fName = spObj ? L(spObj) : '';
      let rCls = 'raid-pill ', rTxt = '';
      if (rs.kind === 'lock') {
        rCls += 'lock';
        rTxt = zh ? `● 已套准【${fName}】(${rs.dist.toFixed(1)}m) · 立刻点左键下抄网！` : `● Locked [${fName}] (${rs.dist.toFixed(1)}m) · Click to scoop!`;
      } else if (rs.kind === 'guarded') {
        rCls += 'guarded';
        rTxt = zh ? `◈ 镇塘【${fName}】有防盗金罩 · 移向旁边无光圈的鱼` : `◈ [${fName}] has anti-theft shield · Aim at unguarded fish`;
      } else if (rs.kind === 'ready' || rs.kind === 'water') {
        rCls += 'water';
        rTxt = zh ? `○ 水面够得着 (${rs.dist.toFixed(1)}m / 8.8m) · 等鱼游进网圈再点左键` : `○ In reach (${rs.dist.toFixed(1)}m / 8.8m) · Wait for fish to enter hoop`;
      } else if (rs.reason === 'far' || rs.kind === 'far') {
        rCls += 'blocked';
        rTxt = zh ? `✕ 超出 8.8m 竹竿极限 · 往近处水面收一点` : `✕ Beyond 8.8m bamboo pole reach · Aim closer`;
      } else {
        rCls += 'blocked';
        rTxt = zh ? `✕ 网圈在岸边石板上 · 移进水面才能下抄网` : `✕ Over stone bank · Move reticle onto water`;
      }
      if (raidHud.className !== rCls) raidHud.className = rCls;
      if (raidHud.textContent !== rTxt) raidHud.textContent = rTxt;
    }

    const ice = !!(game.modeId === 'ice' && playing && m && m.flasher && !['drill', 'augerOut', 'hand', 'tipland'].includes(m.state)
      && !((narrow || shortLandscape) && fightingNow));
    const flasherFolded = hudPods.isFolded('flasher', { W, H, playing, fighting: fightingNow });
    setCls(flasher, 'hidden', !ice);
    flasher.classList.toggle('pod-minimized', !!(ice && flasherFolded));
    if (ice) drawFlasher(m.flasher, dt);
    if (ice && m && m.flasher) {
      const flDepth = Number.isFinite(m.flasher.bottom) ? `${m.flasher.bottom.toFixed(1)}m` : '';
      const flBadge = `${zh ? '🧊 冰显' : '🧊 Flasher'}${flDepth ? ` ${flDepth}` : ''}${flasherFolded ? ` ${zh ? '[展开+]' : '[Expand+]'}` : ''}`;
      flasherMiniBtn.textContent = flasherFolded ? (zh ? '展开+' : 'Expand+') : '−';
      flasherMiniLabel.textContent = flBadge;
    }

    if (hud.classList.contains('dim')) return;
    /* ---- placing: the play first, then the corners, the dock, and the movable pieces ---- */
    // the play: the inset, the target (the float, lure or fish) and, softly, the line to it
    const crit = [], soft = [];
    let targetR = null;
    if (pipC) crit.push(rect(pipC.cx - pipC.r - 4, pipC.cy - pipC.r - 4, pipC.r * 2 + 8, pipC.r * 2 + 8));
    if (playing && m && game.camera) {
      const p = m.fight && m.fishPos ? m.fishPos : (m.floatPos || m.lurePos || (m.baitPos && m.baitPos()));
      if (p && p.isVector3) {
        const q = V1.copy(p).project(game.camera);
        if (q.z < 1 && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.1) {
          const x = (q.x + 1) / 2 * W, y = (1 - q.y) / 2 * H, s = Math.max(48, H * 0.085);
          targetR = rect(x - s, y - s, 2 * s, 2 * s);
          crit.push(targetR);
          const tip = (m.rod && m.rod.tipPos) || m.tipPos;
          if (tip && tip.isVector3) {
            const a = V2.copy(tip).project(game.camera);
            if (a.z < 1) {
              const ax = (a.x + 1) / 2 * W, ay = (1 - a.y) / 2 * H;
              const n = Math.min(40, Math.ceil(Math.hypot(ax - x, ay - y) / 34));
              for (let i = 1; i < n; i++) {
                const px = ax + (x - ax) * i / n, py = ay + (y - ay) * i / n;
                if (px > -12 && px < W + 12 && py > -12 && py < H + 12) soft.push(rect(px - 12, py - 12, 24, 24));
              }
            }
          }
        }
      }
    }
    const pad = narrow ? 10 : 16;
    const toCss = (px) => Math.round(px / Math.max(hudScale * pageCssZoomOf(), 0.2));
    const dockRoom = Math.round(W - pad - (pipC ? Math.min(W, pipC.cx + pipC.r + 10) : 0));

    // Check delayed hysteresis timers before deciding whether cached HUD geometry is still valid
    {
      const curTiny = rail.el.classList.contains('tiny');
      const wantTinyPre = narrow || ((rail._wideW || 0) > dockRoom - 8 && dockRoom > 40);
      if (curTiny && !wantTinyPre && (rail._wideW || 0) < dockRoom - 24) {
        rail._wideT = (rail._wideT || 0) + dt;
        if (rail._wideT > 0.6) {
          rail.el.classList.remove('tiny');
          bumpHudGeom();
        }
      } else if (wantTinyPre) {
        rail._wideT = 0;
        if (!curTiny) {
          rail.el.classList.add('tiny');
          bumpHudGeom();
        }
      }
    }

    const pipQX = pipC ? Math.round(pipC.cx / 8) : -1;
    const pipQY = pipC ? Math.round(pipC.cy / 8) : -1;
    const pipQR = pipC ? Math.round(pipC.r / 8) : 0;
    const railTiny = rail.el.classList.contains('tiny');
    const railPeek = rail.el.classList.contains('rail-peek');
    const devChipEl = document.getElementById('devchip');
    const devStatsEl = document.getElementById('devstats');
    const moreOpen = !rail.more.classList.contains('hidden') || !metabar.more.classList.contains('hidden');
    const makeHudKey = (tinyFlag) => `${W}|${H}|${narrow ? 1 : 0}|${portrait ? 1 : 0}|${shortLandscape ? 1 : 0}|${game.modeId || ''}|${m ? m.state : ''}|${fightingNow ? 1 : 0}|${revealingNow ? 1 : 0}|${touchNow ? 1 : 0}|${pipQX}|${pipQY}|${pipQR}|${tinyFlag ? 1 : 0}|${railPeek ? 1 : 0}|${rail.el.className}|${sea ? 1 : 0}|${showRailToggle ? 1 : 0}|${card.classList.contains('on') ? 1 : 0}|${chumChip.classList.contains('hidden') ? 0 : 1}|${tl.childElementCount}|${devChipEl ? 1 : 0}|${devStatsEl && !devStatsEl.classList.contains('hidden') ? 1 : 0}|${hudGeomRev}|${hudScale}|${hudPods.isZen() ? 1 : 0}|${tlFoldedNow ? 1 : 0}|${railDrawerFolded ? 1 : 0}|${fishbar.classList.contains('cruise-folded') ? 1 : 0}|${sonarFolded ? 1 : 0}|${flasherFolded ? 1 : 0}`;
    const hudKey = makeHudKey(railTiny);

    // Validate top-left column overlap against crit using cached rect in pure JS (0 DOM reads!)
    if (!moreOpen && hudGeomCache.key === hudKey && hudGeomCache.tlRect) {
      const tb = hudGeomCache.tlRect;
      const overCached = crit.some((c) => tb.x < c.r - 4 && tb.r > c.x + 4 && tb.y < c.b - 4 && tb.b > c.y - 2);
      if (overCached) {
        hudGeomCache.key = '';
      } else if (tl.classList.contains('lean')) {
        tl._free = (tl._free || 0) + dt;
        if (tl._free > 1.5) {
          tl.classList.remove('lean', 'lean2', 'lean3');
          tl._free = 0;
          hudGeomCache.key = '';
        }
      }
    }

    if (moreOpen || hudGeomCache.key !== hudKey) {
      // Cache miss (resize / mode / fighting / 8px PiP step / content update): measure & write once
      setCls(ledger, 'row', narrow);
      const lr = ledger.getBoundingClientRect();
      metabar.fit(Math.round((narrow || portrait ? W - 2 * pad : Math.min(W * 0.58, W - 2 * pad)) / Math.max(0.72, hudScale)));
      const mbTop = Math.round(lr.bottom + (narrow ? 16 : 22));
      if (metabar._top !== mbTop) { metabar.el.style.top = `${toCss(mbTop)}px`; metabar._top = mbTop; }
      const mbOn = vis(metabar.el) && metabar.el.offsetWidth > 2;
      const mbr = mbOn ? rectOf(metabar.el) : rect(W - pad, lr.bottom, 0, 0);

      const railRectBase = rectOf(rail.el);
      if (!rail.el.classList.contains('tiny')) rail._wideW = railRectBase.r - railRectBase.x;
      const wantTiny = narrow || ((rail._wideW || 0) > dockRoom - 8 && dockRoom > 40);
      if (wantTiny && !rail.el.classList.contains('tiny')) { rail._wideT = 0; rail.el.classList.add('tiny'); }
      const railRectNow = rectOf(rail.el);
      const railW = Math.max(56, railRectNow.r - railRectNow.x) + 10;

      const tlTop2 = narrow || portrait ? Math.round(mbr.b + 12) : pad;
      if (tl._top !== tlTop2) { tl.style.top = `${toCss(tlTop2)}px`; tl._top = tlTop2; }
      const tlMax = Math.round(narrow ? W - 2 * pad - railW : Math.max(220, W - Math.max(lr.width, mbr.r - mbr.x) - 3 * pad - 12));
      const tlScaledMax = Math.round(tlMax / Math.max(0.72, hudScale));
      if (tl._mw !== tlScaledMax) { tl.style.maxWidth = `${tlScaledMax}px`; tl._mw = tlScaledMax; }

      {
        const over = () => {
          const b = tl.getBoundingClientRect();
          return crit.some((c) => b.left < c.r - 4 && b.right > c.x + 4 && b.top < c.b - 4 && b.bottom > c.y - 2);
        };
        if (over()) {
          tl._free = 0;
          for (const k of ['lean', 'lean2', 'lean3']) { if (!over()) break; tl.classList.add(k); }
        }
      }

      const bandTop = Math.round(mbr.b + 12);
      const mobObs = mobRig.obstacles(rect);
      const mobR = mobObs.find((o) => o.id === 'br');
      const safeB = touchNow ? mobRig.insets().bottom : 0;
      const sr = vis(sonar) ? rectOf(sonar) : null;
      const railLeft = W - 12 - (railRectNow.r - railRectNow.x);
      const bandBot = Math.round(Math.min(mobR ? mobR.y - 12 : H - pad - safeB - (touchNow ? 96 : 100) - 14, sr && sr.r > railLeft + 2 ? sr.y - 12 : 1e4));
      rail.fit(Math.max(60, bandBot - bandTop) / Math.max(0.72, hudScale));
      const railRectFit = rectOf(rail.el);
      const rh = Math.max(0, railRectFit.b - railRectFit.y);
      const rtop = Math.round(bandTop + Math.max(0, (bandBot - bandTop - rh) / 2));
      if (rail._top !== rtop) { rail.el.style.top = `${toCss(rtop)}px`; rail._top = rtop; }

      for (const d of [rail, metabar]) {
        if (d.more.classList.contains('hidden')) continue;
        const mb = d.el.querySelector('.act.more');
        if (!mb) continue;
        const b = mb.getBoundingClientRect(), mh = d.more.offsetHeight, mw = d.more.offsetWidth;
        if (d.axis === 'col') {
          d.more.style.right = `${Math.round(W - b.left + 10)}px`;
          d.more.style.top = `${Math.round(clamp(b.bottom - mh, pad, H - pad - mh))}px`;
        } else {
          d.more.style.right = `${Math.round(clamp(W - b.right, pad, W - pad - mw))}px`;
          d.more.style.top = `${Math.round(clamp(b.bottom + 8, pad, H - pad - mh))}px`;
        }
      }

      const tlr = tl.getBoundingClientRect();
      const tlBox = { x: tlr.left, y: tlr.top, r: tlr.right, b: tlr.bottom };
      const fixedBase = [tlBox, rectOf(ledger)];
      const rr = rectOf(rail.el); rr.id = 'rail';
      if (rr.r - rr.x > 2) fixedBase.push(rr);
      if (!railToggle.classList.contains('hidden')) {
        const rtRight = rr.r > 2 ? clamp(W - rr.r, 10, Math.max(10, W - 130)) : 12;
        const rtTop = rr.b > 2 ? Math.max(mbr.b + 6, rr.y - 42) : Math.max(mbr.b + 8, 96);
        railToggle.style.top = `${toCss(rtTop)}px`;
        railToggle.style.right = `${toCss(rtRight)}px`;
        fixedBase.push(rectOf(railToggle));
      }
      if (mbOn) { const m2 = { ...mbr, id: 'metabar' }; fixedBase.push(m2); }
      if (card.classList.contains('on') && vis(card)) fixedBase.push(rectOf(card));
      for (const mo of mobObs) fixedBase.push(mo);
      for (const el of [rail.more, metabar.more, devChipEl, devStatsEl]) {
        if (vis(el)) fixedBase.push(rectOf(el));
      }

      let pipW = 0, pipH = 0;
      if (pipLabel._op > 0 && vis(pipLabel)) {
        const pr = pipLabel.getBoundingClientRect();
        pipW = pr.width;
        pipH = pr.height;
      }

      hudGeomCache.key = makeHudKey(rail.el.classList.contains('tiny'));
      hudGeomCache.fixedBase = fixedBase;
      hudGeomCache.tlRect = tlBox;
      hudGeomCache.pipLabelW = pipW;
      hudGeomCache.pipLabelH = pipH;
      hudGeomCache.topB = Math.max(mbr.b, narrow ? tlr.bottom : Math.min(tlr.bottom, mbr.b));
      hudGeomCache.tlB = tlr.bottom;
      hudGeomCache.railW = railW;
      hudGeomCache.safeB = safeB;
    }

    const fixed = hudGeomCache.fixedBase.slice();
    let pipRect = null;
    if (pipC && pipLabel._op > 0 && hudGeomCache.pipLabelW > 0) {
      pipRect = rect(
        pipC.cx - hudGeomCache.pipLabelW * 0.5,
        pipC.cy + pipC.r + 8,
        hudGeomCache.pipLabelW,
        hudGeomCache.pipLabelH
      );
      fixed.push(pipRect);
    }

    const ctx = {
      W,
      H,
      pad: pad + Math.round(hudGeomCache.safeB * 0.25),
      crit,
      soft,
      taken: fixed,
      topB: hudGeomCache.topB,
      tlB: hudGeomCache.tlB,
      railW: hudGeomCache.railW
    };
    layout.solve(dt, ctx);
    {
      const podEls = [tl, ledger, metabar.el, rail.el, fishbar, bc, sonar];
      const boxes = [];
      for (const el of podEls) {
        if (!vis(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        boxes.push({ el, x: r.left, y: r.top, r: r.right, b: r.bottom, id: el.id });
      }
      const hit = (a, b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 2 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 2;
      const boxOf = (id) => boxes.find((b) => b.id === id);
      const tlB = boxOf('tl'), fb = boxOf('fishbar'), ld = boxOf('ledger'), mb = boxOf('metabar'), rl = boxOf('rail'), bcB = boxOf('bc');
      if (fb && tlB && hit(fb, tlB)) {
        applyHudPos(fishbar, null, tlB.b + 10);
      }
      if (mb && ld && hit(mb, ld)) {
        applyHudPos(metabar.el, null, ld.b + 12);
      }
      if (rl && mb && hit(rl, mb)) {
        applyHudPos(rail.el, null, mb.b + 10);
      }
      let bcHide = false;
      if (bcB) {
        for (const other of boxes) {
          if (other.el === bc) continue;
          if (hit(bcB, other)) { bcHide = true; break; }
        }
      }
      setCls(bc, 'hud-overlap-hide', bcHide);
    }
    // the inset's caption gives way to the float itself, and to anything the layout had to
    // put on top of it
    if (pipRect) {
      const hits = (o) => o && pipRect.x < o.r && pipRect.r > o.x && pipRect.y < o.b && pipRect.b > o.y;
      setCls(pipLabel, 'shy', hits(targetR) || layout.pieces.some((p) => p.rect && hits(p.rect)));
    } else {
      setCls(pipLabel, 'shy', false);
    }
    // the tutorial's ring round the thing the step is about
    coach.update(dt, W, H, (sel) => {
      if (sel === 'pip') return pipC ? { x: pipC.cx - pipC.r, y: pipC.cy - pipC.r, w: pipC.r * 2, h: pipC.r * 2 } : null;
      const mobMain = mobRig.isActive() && (sel === '#strike' || sel === '#touchbar' || sel === '#mob-right .mbtn.main')
        ? mobRig.mainButton()
        : null;
      const el = mobMain || hud.querySelector(sel);
      if (!vis(el) || +getComputedStyle(el).opacity < 0.2) return null;
      const b = el.getBoundingClientRect();
      return { x: b.left, y: b.top, w: b.width, h: b.height };
    });
  };

  /* An ice flasher: a dial with depth round the rim; the transducer's echoes light up as
     coloured bands at their depth: green faint, yellow stronger, red strongest. */
  const flCtx = flasher.querySelector('canvas').getContext('2d');
  function drawFlasher(fl, dt) {
    const c = flCtx, S = 440, cx = S / 2, cy = S / 2;
    const a0 = -Math.PI / 2, span = Math.PI * 2 * 0.92;
    const ang = (d) => a0 + (clamp(d / fl.maxD, 0, 1)) * span;
    c.clearRect(0, 0, S, S);
    // bezel and face
    const bez = c.createRadialGradient(cx, cy, 150, cx, cy, 218);
    bez.addColorStop(0, '#1a1d20'); bez.addColorStop(0.7, '#2c3136'); bez.addColorStop(1, '#0c0e10');
    c.fillStyle = bez; c.beginPath(); c.arc(cx, cy, 218, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#050607'; c.beginPath(); c.arc(cx, cy, 178, 0, Math.PI * 2); c.fill();
    // scale
    c.strokeStyle = 'rgba(220,230,220,.55)'; c.fillStyle = 'rgba(220,230,220,.75)'; c.font = '600 18px "Inter", "Noto Serif SC", ui-monospace, Menlo, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const step = fl.maxD <= 6 ? 1 : fl.maxD <= 12 ? 2 : 3;
    for (let d = 0; d <= fl.maxD + 0.01; d += step / 2) {
      const a = ang(d), major = Math.abs(d / step - Math.round(d / step)) < 0.01;
      c.lineWidth = major ? 3 : 1.5;
      c.beginPath(); c.moveTo(cx + Math.cos(a) * 182, cy + Math.sin(a) * 182); c.lineTo(cx + Math.cos(a) * (major ? 200 : 192), cy + Math.sin(a) * (major ? 200 : 192)); c.stroke();
      if (major) c.fillText(String(d), cx + Math.cos(a) * 160, cy + Math.sin(a) * 160);
    }
    // echoes
    const band = (d, w, col, strength) => {
      const a = ang(d), half = Math.max(0.012, (w / fl.maxD) * span * 0.5);
      c.strokeStyle = col; c.globalAlpha = 0.65 + Math.random() * 0.35 * strength;
      c.lineWidth = 22; c.beginPath(); c.arc(cx, cy, 128, a - half, a + half); c.stroke();
      c.globalAlpha = 1;
    };
    const flick = () => Math.random() * 0.15;
    band(0.05, 0.35 + flick(), '#ff3a2a', 1);                              // the ice
    band(fl.bottom, 0.55 + flick(), '#ff3a2a', 1);                         // the bottom
    band(fl.bottom + 0.35, 0.3, '#ffd23a', 0.6);
    band(fl.bottom + 0.65, 0.25, '#3aff6a', 0.4);
    for (const f of fl.fish) {
      const st = f.near * (0.5 + f.s * 0.5);
      const col = st > 0.66 ? '#ff3a2a' : st > 0.33 ? '#ffd23a' : '#3aff6a';
      if (Math.random() < 0.15 + st) band(f.d, 0.15 + f.s * 0.35 * f.near, col, st);
    }
    if (fl.jig >= 0) band(fl.jig, 0.08, '#ff6a3a', 0.8);
    // noise speckle
    for (let i = 0; i < 6; i++) band(Math.random() * fl.maxD, 0.05, '#2aa84a', 0.2);
    // readout + intuitive merge-lock / bite cue inside the circular flasher hub
    const zh = zhNow();
    c.fillStyle = fl.bite ? '#2a1210' : fl.mergeLock ? '#0d261a' : '#0d1a10';
    c.fillRect(cx - 72, cy - 36, 144, 72);
    c.strokeStyle = fl.bite ? '#ff6448' : fl.mergeLock ? '#5ef2a8' : '#2a3a2a';
    c.lineWidth = (fl.bite || fl.mergeLock) ? 3 : 2;
    c.strokeRect(cx - 72, cy - 36, 144, 72);
    c.fillStyle = '#9cff8a'; c.font = '700 26px "Inter", "Noto Serif SC", ui-monospace, Menlo, monospace';
    c.fillText(`${fl.bottom.toFixed(1)}m`, cx, cy - 12);
    c.font = '600 13px "Inter", "Noto Serif SC", "Songti SC", "PingFang SC", "Microsoft YaHei", serif'; c.fillStyle = '#ffd278';
    c.fillText(fl.jig >= 0 ? `${zh ? '饵深' : 'JIG'} ${fl.jig.toFixed(1)}m` : (zh ? '水深' : 'DEPTH'), cx, cy + 8);
    if (fl.bite || fl.mergeLock || fl.inZone) {
      c.font = '700 14px "Noto Serif SC", "Songti SC", "PingFang SC", "Microsoft YaHei", serif';
      c.fillStyle = fl.bite ? '#ff8a6a' : fl.mergeLock ? '#7effbe' : '#ffe28a';
      const cue = fl.bite ? (zh ? '★ 点头 · 提竿！' : '★ STRIKE!')
        : fl.mergeLock ? (zh ? '● 重合 · 等顿口' : '● LOCKED · WAIT')
          : (zh ? '◎ 鱼影靠拢' : '◎ CLOSING');
      c.fillText(cue, cx, cy + 26);
    }
  }

  /* The sounder. A real one scrolls right to left: each column is one ping. The left strip is
     a fixed depth ruler; the column shows the water body getting darker with depth, the bottom
     echo (hard returns are wide and bright, with a second echo under them), bait clouds at the
     fish layers, single fish as arches (an arch is what a cone sees as a fish passes through
     it), and the jig's own trace in amber. */
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Tab' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const playing = game.state === 'play' && !ui.screen;
    if (!playing || ui.modalOpen || game.photo || game.uiBlock) return;
    if (isTypingFocus(e.target) || isTypingFocus(document.activeElement)) return;
    e.preventDefault();
    toggleZenHud();
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyC' && game.mode && game.modeId === 'lure') { game.mode.lureCam = !game.mode.lureCam; }
  });

  ui.layout = layout;          // the dev panel and the probes can see where each piece looked
  ui.renderAll = renderAll;
  ui.renderWhere = renderWhere;
  // another module changed what is in the bag or in hand
  ui.refresh = () => { renderWhere(); renderLedger(); renderRail(); };
  installWayfindingSlimshi(ui, game);
  return ui;
}
