/* Fida 垂钓博物志 · 多维分类与天时水文实战攻略图鉴 (Naturalist Field Guide & Angling Encyclopedia)
   Follows slim-web-design: Overview -> Facet Filters (with live counts) -> Master-Detail Item.
   Soft pastel capsules, rounded borderless cards, clip-path progress bars, and jelly spring motion. */

import * as THREE from 'three';
import { getSharedAuxRenderer } from './core_slimshi.js';
import {
  SPECIES, SPOTS, MODES, RARITY, BAITS, LURES, FLIES,
  LINES, ROD_POWERS, BAITFISH, MARKET, JUNK, SPECIALS, ACHIEVEMENTS
} from './content_slimshi.js';
import { profile, save, isDev, spotOpen, PET_COMPANIONS, PET_COMPANION_IDS, isPetUnlocked, getActivePetId, setActivePetId, unlockPetWithCoins } from './profile_slimshi.js';
import { conditions } from './conditions_slimshi.js';
import { DISH_BUFFS, dishesFor, dishName } from './dishes_slimshi.js';
import { isSaltwaterFish } from './aquarium_slimshi.js';
import { buildFish } from './fish_slimshi.js';
import { buildJunk, buildShiba } from './critters_slimshi.js';
import {
  dexCardUrl as customSpeciesCardUrl,
  dexHeaderUrl,
  dishCardUrl,
  achBadgeUrl,
  buffEmblemUrl,
  curioArtUrl,
  hasOptionalCustomStem,
  OPTIONAL_CUSTOM_PNG_STEMS,
  DEX_HEADER_NATURALIST_URL,
  DEX_CURIOS_HEADER_URL,
  RARE_FISH_KING_CREST_URL
} from './customtex_slimshi.js';
import { springPop, createSlimTour } from './slimui_slimshi.js';
import { createCuteFishBar, showCuteSceneLoader, dismissAllSceneLoaders, isFastProbeMode } from './fishloader_slimshi.js';

export { customSpeciesCardUrl };

const STYLE_ID = 'fida-dexguide-style';

const COLD_IDS = new Set([
  'rainbow', 'browntrout', 'char', 'salmon', 'pike', 'perch', 'walleye', 'burbot'
]);
const SEA_SPOTS = new Set(['harbor', 'coast']);

const ECO_CATS = [
  { id: 'all',     icon: '📖', zh: '全部物种',       en: 'All Species' },
  { id: 'fresh',   icon: '🏞️', zh: '江河水库淡水',   en: 'Freshwater' },
  { id: 'cold',    icon: '🏔️', zh: '溪流冰湖冷水',   en: 'Cold Stream & Ice' },
  { id: 'ocean',   icon: '🌊', zh: '礁石远海大洋',   en: 'Coast & Pelagic' },
  { id: 'seafood', icon: '🦀', zh: '甲壳贝类海鲜',   en: 'Crustacean & Shell' },
  { id: 'locked',  icon: '🔒', zh: '待解锁寻鱼线索', en: 'Unlogged Clues' }
];

const TIME_WINDOWS = [
  { id: 'all',      icon: '🧭', zh: '全部天时',       en: 'Any Window' },
  { id: 'dawndusk', icon: '🌅', zh: '晨昏黄金口',     en: 'Dawn & Dusk' },
  { id: 'rain',     icon: '🌧️', zh: '微雨溶氧高',     en: 'Drizzle & Mist' },
  { id: 'night',    icon: '🌙', zh: '夜钓底层巨物',   en: 'Night & Deep' },
  { id: 'sunny',    icon: '☀️', zh: '晴朗表层活跃',   en: 'Clear & Upper' }
];

const TIME_LABELS = {
  dawn:    ['清晨薄雾', 'Dawn'],
  morning: ['上午晨光', 'Morning'],
  noon:    ['正午晴光', 'Midday'],
  golden:  ['傍晚夕照', 'Golden Hour'],
  dusk:    ['黄昏窗口', 'Dusk'],
  night:   ['静谧夜钓', 'Night']
};

const WEATHER_LABELS = {
  clear:  ['晴朗微风', 'Clear'],
  cloudy: ['多云舒适', 'Cloudy'],
  mist:   ['晨雾氤氲', 'Misty'],
  rain:   ['微雨增氧', 'Drizzle'],
  snow:   ['瑞雪严寒', 'Snow'],
  storm:  ['雷暴大风', 'Storm']
};

const KITCHEN_NAMES = {
  siji:     ['凤凰四季', 'Phoenix Four Seasons'],
  jiahua:   ['嘉华小吃', 'Jiahua Street Fryer'],
  niuti:    ['老兵牛蹄', 'Old Braise House'],
  taomilao: ['淘米捞',   'Taomilao Five-Star']
};

const BAIT_META = {
  red:   { icon: '🪱', zh: '红虫',       en: 'Bloodworm',   tone: 'blossom' },
  worm:  { icon: '🪱', zh: '蚯蚓',       en: 'Earthworm',   tone: 'apricot' },
  corn:  { icon: '🌽', zh: '甜玉米',     en: 'Sweetcorn',   tone: 'gold' },
  dough: { icon: '🥣', zh: '腥香商品饵', en: 'Scented Dough', tone: 'mint' }
};

const LURE_META = {
  minnow:   { icon: '🐟', zh: '米诺拟饵',   en: 'Minnow Plug',  tone: 'sky' },
  softbait: { icon: '🐛', zh: '软虫跳底',   en: 'Soft Plastic', tone: 'mint' },
  popper:   { icon: '💦', zh: '水面波爬',   en: 'Surface Popper', tone: 'apricot' },
  spinner:  { icon: '✨', zh: '旋转亮片',   en: 'Spinnerbait',  tone: 'gold' },
  vib:      { icon: '🔔', zh: '高震 VIB',   en: 'Lipless VIB',  tone: 'iris' },
  jig:      { icon: '⚓', zh: '金属铁板',   en: 'Metal Jig',    tone: 'sky' },
  live:     { icon: '🦐', zh: '船钓活饵挂钩', en: 'Live Bait Rig', tone: 'blossom' }
};

const FLY_META = {
  dry:      { icon: '🪶', zh: '干毛钩（浮水）', en: 'Dry Fly',      tone: 'apricot' },
  nymph:    { icon: '🪲', zh: '若虫毛钩（沉水）', en: 'Weighted Nymph', tone: 'mint' },
  streamer: { icon: '🎀', zh: '飘带毛钩（摆荡）', en: 'Streamer Fly',  tone: 'iris' }
};

const RARITY_TONES = ['slate', 'sky', 'mint', 'sky', 'iris', 'gold'];

function optionalCustomUrl(stem) {
  const clean = String(stem || '').trim().replace(/\.(jpg|png)$/i, '').replace(/_slimshi$/i, '');
  if (!clean) return null;
  if (clean === 'dex_curios_medal_cabinet_header') return DEX_CURIOS_HEADER_URL;
  if (clean.startsWith('curio_')) {
    const mapped = curioArtUrl(clean);
    if (mapped) return mapped;
  }
  if (!hasOptionalCustomStem(clean)) return null;
  const ext = OPTIONAL_CUSTOM_PNG_STEMS.has(clean) ? 'png' : 'jpg';
  return `./assets_slimshi/custom_slimshi/${clean}_slimshi.${ext}`;
}

function curioEmblemSvgUrl(id, unlocked) {
  const stroke = unlocked ? '#1f5a6e' : '#6c859c';
  const accent = unlocked ? '#2b8a6e' : '#8ea4b8';
  const warm = unlocked ? '#d9893c' : '#96a8b8';
  const bg0 = unlocked ? '#f4fbf9' : '#edf3f8';
  const bg1 = unlocked ? '#e3f1f7' : '#dfe8f0';
  let glyph = '';
  switch (id) {
    case 'rag':
      glyph = `<path d="M18 16c9-3 19 3 28 0-3 10 2 20-3 31-8 3-17-3-25 1 3-11-2-21 0-32z" fill="${accent}" fill-opacity=".22" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M21 24h22M20 32h23M26 17v29M35 17v29" stroke="${stroke}" stroke-width="1.4" stroke-opacity=".55"/>`;
      break;
    case 'sock':
      glyph = `<path d="M25 14h12v17c0 4 2 6 6 8 4 2 5 6 2 9-3 3-9 3-14 0-6-3-8-8-8-14V14z" fill="${warm}" fill-opacity=".24" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M25 19h12M25 23h12" stroke="#b3352a" stroke-opacity="${unlocked ? '.78' : '.38'}" stroke-width="2"/>`;
      break;
    case 'bag':
      glyph = `<path d="M21 24V16h5v6h12v-6h5v8c4 5 5 15 1 22-3 4-23 4-26 0-4-7-3-17 3-22z" fill="${accent}" fill-opacity=".18" stroke="${stroke}" stroke-width="2.1" stroke-linejoin="round"/>
        <path d="M26 31c3 3 9 3 12 0" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round"/>`;
      break;
    case 'slipper':
      glyph = `<ellipse cx="32" cy="32" rx="11" ry="19" transform="rotate(-14 32 32)" fill="#4d94c4" fill-opacity="${unlocked ? '.28' : '.15'}" stroke="${stroke}" stroke-width="2.2"/>
        <path d="M29 22l-5 12M29 22l9 9" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/>`;
      break;
    case 'can':
      glyph = `<rect x="22" y="15" width="20" height="34" rx="4" fill="#d95448" fill-opacity="${unlocked ? '.25' : '.12'}" stroke="${stroke}" stroke-width="2.2"/>
        <ellipse cx="32" cy="18" rx="9" ry="2.6" fill="none" stroke="${stroke}" stroke-width="1.6"/>
        <path d="M23 33c5-4 13 4 18 0" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>`;
      break;
    case 'bones':
      glyph = `<path d="M15 32h30M44 32l7-6v12z" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
        <ellipse cx="17" cy="32" rx="5" ry="4" fill="${warm}" fill-opacity=".22" stroke="${stroke}" stroke-width="2"/>
        <path d="M25 25v14M30 24v16M35 25v14M40 27v10" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/>`;
      break;
    case 'shiba':
      glyph = `<circle cx="32" cy="34" r="14" fill="none" stroke="#e26a42" stroke-opacity="${unlocked ? '.85' : '.4'}" stroke-width="4.5"/>
        <path d="M23 26l3-9 6 5h4l6-5 3 9c2 6-2 13-11 13s-13-7-11-13z" fill="${warm}" fill-opacity=".34" stroke="${stroke}" stroke-width="2.1" stroke-linejoin="round"/>
        <circle cx="28.5" cy="29" r="1.5" fill="${stroke}"/><circle cx="35.5" cy="29" r="1.5" fill="${stroke}"/>
        <path d="M29.5 33.5q2.5 2.5 5 0" fill="none" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round"/>`;
      break;
    default:
      glyph = `<path d="M12 34c7-9 18-12 29-7l11-6-4 11 4 9-11-5c-11 6-22 4-29-2z" fill="#1c3548" fill-opacity="${unlocked ? '.36' : '.2'}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <circle cx="22" cy="31" r="2.2" fill="${unlocked ? '#52D6A4' : '#8ea4b8'}"/>`;
      break;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg0}"/><stop offset="100%" stop-color="${bg1}"/></linearGradient></defs>
    <circle cx="32" cy="32" r="30" fill="url(#g)" stroke="${stroke}" stroke-opacity=".18" stroke-width="1.5"/>
    ${glyph}
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

const CURIO_META = [
  {
    id: 'rag',
    kind: 'junk',
    stem: 'curio_junk_rag',
    zh: '抹布',
    en: 'Checkered Rag',
    spotId: 'ditch',
    mode: 'tai',
    spots: ['ditch', 'reservoir'],
    noteZh: '粗纺蓝白格棉布，吸饱陈年渠泥后沉甸甸宛若三斤老鲤；提竿瞬间弓满大弯，出水一刻四座寂然。',
    noteEn: 'Waterlogged checkered cloth; bends the rod like a 1.5 kg carp on the strike, only to surface in solemn silence.'
  },
  {
    id: 'sock',
    kind: 'junk',
    stem: 'curio_junk_sock',
    zh: '臭袜子',
    en: 'Drifted Old Sock',
    spotId: 'ditch',
    mode: 'tai',
    spots: ['ditch', 'reservoir'],
    noteZh: '红杠罗口孤品棉袜，顺流漂泊不知几秋。野钓江湖戏称“水沟开光礼”，未曾钓起一只袜子不算真正下过野水。',
    noteEn: 'A lone red-striped cotton sock drifted down the reed ditch — every wild-water angler’s rite of passage.'
  },
  {
    id: 'bag',
    kind: 'junk',
    stem: 'curio_junk_bag',
    zh: '塑料袋',
    en: 'Billowing Plastic Bag',
    spotId: 'ditch',
    mode: 'lure',
    spots: ['ditch', 'reservoir', 'harbor'],
    noteZh: '半透明背心袋随暗流一张一合，恍若深水幽灵水母；收线时兜满水阻闷重异常，最善伪装巨物顿口。',
    noteEn: 'Translucent shopping bag pulsing in the current like a phantom jellyfish, packing deceptive drag on retrieve.'
  },
  {
    id: 'slipper',
    kind: 'junk',
    stem: 'curio_junk_slipper',
    zh: '人字拖',
    en: 'Wayward Flip-Flop',
    spotId: 'ditch',
    mode: 'lure',
    spots: ['ditch', 'harbor'],
    noteZh: '海蓝发泡胶底配白字人字带，多半是某位夜钓老哥狂奔抄鱼时遗落泥岸，乘潮汐浪迹四海。',
    noteEn: 'Classic blue foam sandal lost in the mud by an overeager night angler sprinting for the landing net.'
  },
  {
    id: 'can',
    kind: 'junk',
    stem: 'curio_junk_can',
    zh: '易拉罐',
    en: 'Sunken Cola Can',
    spotId: 'ditch',
    mode: 'tai',
    spots: ['ditch', 'reservoir'],
    noteZh: '微瘪红皮铝罐，水底折光偶令路亚客误判为银鳞掠食鱼翻身；随竿打捞上岸亦算替碧水涤尘。',
    noteEn: 'Dented crimson aluminum tin glinting like silver baitfish on the bed; hauling it ashore cleans the swim.'
  },
  {
    id: 'bones',
    kind: 'junk',
    stem: 'curio_junk_bones',
    zh: '一副鱼骨',
    en: 'Clean Fish Skeleton',
    spotId: 'ditch',
    mode: 'tai',
    spots: ['ditch', 'surge'],
    noteZh: '头尾俱全的陈年白骨，十二对肋刺整齐如梳。相传乃深槽潜伏巨物大快朵颐后留下的无声战书。',
    noteEn: 'Intact ivory skull, spine, and twelve pairs of ribs picked clean — a silent warning from a deep predator.'
  },
  {
    id: 'shiba',
    kind: 'special',
    stem: 'curio_special_shiba',
    zh: '远海旺柴',
    en: 'Lifebuoy Shiba',
    spotId: 'harbor',
    mode: 'sea',
    spots: ['harbor'],
    noteZh: '远海铁板突遇百斤级黑漂，拼尽全力摇轮出水，竟是一只套着救生圈、铜铃叮当乱摇尾巴的湿漉漉柴犬！收留后常驻院塘与巨缸旁陪钓。',
    noteEn: 'Hooks up like a 100 kg bluefin offshore, only to surface paddling happily in a lifebuoy wagging its curled tail!'
  },
  {
    id: 'lurker',
    kind: 'special',
    stem: 'curio_special_lurker',
    zh: '深潭潜伏者',
    en: 'Deep-Pond Lurker',
    spotId: 'surge',
    mode: 'lure',
    spots: ['surge', 'reservoir'],
    noteZh: '盘踞于 Surge 深槽与野水库断崖底的神秘巨影。咬钩刹那线杯狂啸如雷，寻常线组照面即断，唯有顶级重器方能一窥真容。',
    noteEn: 'An ancient abyssal shadow prowling the deepest drop-offs of Surge Pond; screams drag on contact and tests master tackle.'
  }
];

function achievementProgressInfo(achId, zh) {
  const s = profile.stats || {};
  const unlocked = !!(profile.achievements && profile.achievements[achId]);
  const doneVal = (cur, target) => (unlocked ? target : Math.min(target, Math.max(0, Number(cur) || 0)));
  switch (achId) {
    case 'first': {
      const cur = doneVal(s.catches, 1);
      return { cur, target: 1, desc: zh ? '累计钓获 1 尾鱼' : 'Land 1 fish in total' };
    }
    case 'heipiao': {
      const cur = doneVal(s.heipiao, 1);
      return { cur, target: 1, desc: zh ? '黑漂瞬间提竿中鱼 1 次' : 'Hook a fish on a sharp float sink (1 time)' };
    }
    case 'junk': {
      const cur = doneVal(s.junk, 1);
      return { cur, target: 1, desc: zh ? '打捞起水底杂物 1 件' : 'Haul up 1 piece of underwater junk' };
    }
    case 'reviewer': {
      const raw = Math.max(s.reviews || 0, profile.reviews || 0);
      const cur = doneVal(raw, 30);
      return { cur, target: 30, desc: zh ? `完成数据质检 30 次 (${cur}/30)` : `Complete 30 data QC reviews (${cur}/30)` };
    }
    case 'boom': {
      const cur = doneVal(s.blasts, 1);
      return { cur, target: 1, desc: zh ? '使用雷管炸鱼 1 次' : 'Use dynamite to blast fish once' };
    }
    case 'shiba': {
      const cur = doneVal(s.shiba, 1);
      return { cur, target: 1, desc: zh ? '在远海偶遇救生圈旺柴' : 'Encounter the lifebuoy Shiba at Open Sea' };
    }
    case 'giant': {
      const cur = doneVal(s.giant, 1);
      return { cur, target: 1, desc: zh ? '钓获百斤级巨物' : 'Land a 50 kg+ giant monster fish' };
    }
    case 'lurker': {
      const cur = doneVal(s.lurker, 1);
      return { cur, target: 1, desc: zh ? '遭遇深水潜伏巨影' : 'Encounter the deepwater Lurker shadow' };
    }
    case 'master': {
      const raw = Math.max(s.rank || 0, profile.rank || 0);
      const cur = doneVal(raw, 5);
      return { cur, target: 5, desc: zh ? '晋升至大师段位' : 'Promote to Master Swim rank' };
    }
    case 'rich': {
      const raw = (s.boughtSurge || 0) || (profile.spots && profile.spots.surge ? 1 : 0);
      const cur = doneVal(raw, 1);
      return { cur, target: 1, desc: zh ? '斥资买下 Surge 传奇鱼塘' : 'Buy the legendary private Surge Pond' };
    }
    case 'slacker': {
      const cur = doneVal(s.coldBlanks, 3);
      return { cur, target: 3, desc: zh ? '连续空军 3 竿' : 'Blank 3 consecutive casts without a catch' };
    }
    case 'aquarium': {
      const raw = Math.max(s.kept || 0, (profile.aquarium && profile.aquarium.length) || 0);
      const cur = doneVal(raw, 5);
      return { cur, target: 5, desc: zh ? `在巨缸/鱼塘留养 5 尾鱼 (${cur}/5)` : `Keep 5 fish in Giant Tank / Pond (${cur}/5)` };
    }
    case 'fly': {
      const cur = doneVal(s.m_fly, 1);
      return { cur, target: 1, desc: zh ? '飞蝇钓获溪流鳟鱼' : 'Fly-fish a mountain stream trout' };
    }
    case 'ice': {
      const cur = doneVal(s.m_ice, 1);
      return { cur, target: 1, desc: zh ? '冰洞提鱼上冰' : 'Pull a fish up through the ice hole' };
    }
    case 'flag': {
      const cur = doneVal(s.tipups, 1);
      return { cur, target: 1, desc: zh ? '冰钓支竿竖旗中鱼' : 'Land a fish on a popped ice tip-up flag' };
    }
    case 'surf': {
      const cur = doneVal(s.at_coast, 1);
      return { cur, target: 1, desc: zh ? '海岸浪区路亚中海鲈' : 'Lure a sea bass from the rocky coast surf' };
    }
    case 'champ': {
      const cur = doneVal(s.tourWins, 1);
      return { cur, target: 1, desc: zh ? '夺得竞钓擂台冠军 1 次' : 'Win 1st place in an angling competition' };
    }
    case 'storm': {
      const cur = doneVal(s.storm, 1);
      return { cur, target: 1, desc: zh ? '雷暴天气中鱼' : 'Hook and land a fish in a thunderstorm' };
    }
    case 'photo': {
      const cur = doneVal(s.photos, 1);
      return { cur, target: 1, desc: zh ? '使用相机定格 1 张佳作' : 'Snap 1 great shot in Photo Mode' };
    }
    case 'allwater':
    default: {
      const keys = ['at_ditch', 'at_reservoir', 'at_stream', 'at_ice', 'at_coast', 'at_harbor'];
      const raw = keys.filter((k) => (s[k] || 0) >= 1).length;
      const cur = doneVal(raw, 6);
      return { cur, target: 6, desc: zh ? `走遍全部 6 大自然水域 (${cur}/6)` : `Land fish across all 6 natural waters (${cur}/6)` };
    }
  }
}

function zhNow() {
  return profile.settings.lang !== 'en';
}

function elH(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && v && typeof v === 'object') Object.assign(el.style, v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) {
    if (kid != null && kid !== false) {
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
  }
  return el;
}

/* Ecological macro-category of a species (partitions all 41 species cleanly) */
export function speciesBiome(id, sp = SPECIES[id]) {
  if (!sp) return 'fresh';
  if (sp.seafood) return 'seafood';
  if (COLD_IDS.has(id)) return 'cold';
  const spots = Object.keys(sp.where || {});
  if (spots.length && spots.every((s) => SEA_SPOTS.has(s))) return 'ocean';
  return 'fresh';
}

/* Recommended time/weather windows for each species based on feeding ecology & depth */
export function speciesWindows(id, sp = SPECIES[id]) {
  if (!sp) return ['dawndusk'];
  const wins = new Set();
  const dMin = sp.depth ? sp.depth[0] : 1;
  const dMax = sp.depth ? sp.depth[1] : 3;
  const hasLure = sp.lure && Object.keys(sp.lure).length > 0;
  const hasBait = sp.bait && Object.keys(sp.bait).length > 0;
  const hasFly = sp.fly && Object.keys(sp.fly).length > 0;
  const hasIce = sp.ice && Object.keys(sp.ice).length > 0;

  if (sp.night || id === 'squid' || id === 'catfish' || id === 'walleye' || id === 'burbot') {
    wins.add('night');
  }
  if (dMin >= 2.2 || sp.boss || id === 'blackcarp' || id === 'mandarin' || id === 'grouper' || id === 'hairtail' || id === 'crab') {
    wins.add('night');
  }
  if (hasLure || hasFly) {
    if (dMin <= 2.5 || (sp.lure && (sp.lure.popper || sp.lure.minnow || sp.lure.spinner))) {
      wins.add('dawndusk');
    }
  }
  if (id === 'koi' || id === 'goldenkoi' || id === 'carp' || id === 'walleye' || id === 'seabass') {
    wins.add('dawndusk');
  }
  if (hasBait && !SEA_SPOTS.has(Object.keys(sp.where || {})[0])) {
    wins.add('rain');
  }
  if (id === 'snakehead' || id === 'char' || id === 'rainbow' || id === 'browntrout' || id === 'perch') {
    wins.add('rain');
  }
  if (dMin <= 1.0 && (id === 'sharpbelly' || id === 'topmouth' || id === 'tilapia' || id === 'grasscarp' || id === 'bighead' || id === 'koi' || id === 'goldenkoi' || id === 'rainbow')) {
    wins.add('sunny');
  }
  if (id === 'mackerel' || id === 'sardine' || id === 'horsemackerel' || id === 'skipjack' || id === 'marlin' || id === 'seabream' || id === 'scallop') {
    wins.add('sunny');
  }
  if (hasIce && !wins.size) {
    wins.add('night');
  }
  if (!wins.size) wins.add('dawndusk');
  return [...wins];
}

/* Best fishing mode at a given spot for a target species */
function bestModeAtSpot(id, sp, spotDef) {
  if (!spotDef || !spotDef.modes || !spotDef.modes.length) return 'tai';
  const modes = spotDef.modes;
  if (modes.length === 1) return modes[0];
  const maxBait = Math.max(0, ...Object.values(sp.bait || {}));
  const maxLure = Math.max(0, ...Object.values(sp.lure || {}));
  const maxFly = Math.max(0, ...Object.values(sp.fly || {}));
  if (modes.includes('fly') && maxFly >= maxLure) return 'fly';
  if (modes.includes('lure') && maxLure > maxBait) return 'lure';
  if (modes.includes('tai') && maxBait >= maxLure) return 'tai';
  return modes[0];
}

function starsOf(weight) {
  if (weight >= 1.75) return '★★★★★';
  if (weight >= 1.35) return '★★★★';
  if (weight >= 0.95) return '★★★';
  return '★★';
}

function maxWeightKg(sp) {
  const L = sp.len[1];
  return (sp.a * Math.pow(L, sp.b)) / 1000;
}

function estimatePbCm(sp, bestKg) {
  if (!bestKg || bestKg <= 0) return null;
  const raw = Math.pow((bestKg * 1000) / sp.a, 1 / sp.b);
  return Math.max(sp.len[0] * 0.85, Math.min(sp.len[1] * 1.06, raw));
}

function waterLayerAdvice(id, sp, zh) {
  const [d0, d1] = sp.depth || [0.5, 3.0];
  if (sp.market) {
    return zh
      ? '海鲜摊直采物种 · 栖息近海 5–40m 沙砾海床，无需抛竿，可在渔具商店「饵料/海鲜摊」直接购入点亮'
      : 'Market bivalve (5–40 m sandy seabed) — buy directly at the Tackle & Bait Shop market counter';
  }
  if (d1 >= 25) {
    if (d0 >= 18) {
      return zh
        ? `深海暗礁底层（${d0}–${d1}m）· 铁板/活饵须放到底部礁盘，触底瞬间抬竿慢摇防挂底，切勿用波爬钓水面`
        : `Deep reef bottom (${d0}–${d1} m) · Drop jigs or live bait to the seabed and slow-pitch; never fish surface poppers`;
    }
    return zh
      ? `远洋全水层巡游（${d0}–${d1}m）· 海面有海鸟炸水时抛波爬攻表层，声呐见中深层鱼群弧线则放铁板/活鱼截击`
      : `Pelagic column (${d0}–${d1} m) · Cast poppers into bird boils on top, or drop jigs & live bait to sonar marks`;
  }
  if (id === 'bighead') {
    return zh
      ? `中上层悬浮雾化带（${d0}–${d1}m）· 典型滤食鱼，严禁钓底！务必打窝后调高浮漂钓半水雾化云团`
      : `Mid-upper suspension (${d0}–${d1} m) · Strict filter feeder — chum first and suspend atomizing dough mid-water`;
  }
  if (d1 <= 2.2 && d0 <= 0.5) {
    return zh
      ? `浅水表层至草洞边（${d0}–${d1}m）· 活跃于荷叶芦苇浅滩与急流表层，宜贴草边抛投水面系或调灵抓半水截口`
      : `Surface & shallow cover (${d0}–${d1} m) · Patrols weed edges and riffles; work topwater lures or shallow floats`;
  }
  if (d0 >= 2.0) {
    return zh
      ? `深水老坑贴底（${d0}–${d1}m）· 严格底栖伏击，需找深潭陡坡或乱石底，重铅守底或软虫/铁板紧贴底石慢跳`
      : `Strict deep bottom (${d0}–${d1} m) · Hugs deep drop-offs and boulders; fish bottom baits or slow-hop soft plastics`;
  }
  return zh
    ? `中下层离底至贴底（${d0}–${d1}m）· 早晚靠浅滩草边，午间退守深坎；台钓宜找底后调灵抓顿口，路亚中慢速搜底`
    : `Mid-to-bottom column (${d0}–${d1} m) · Moves shallow at dawn/dusk and deeper at noon; fish near bottom drop-offs`;
}

function timeWeatherAdvice(id, sp, wins, zh) {
  if (sp.market) {
    return {
      timeTag: zh ? '🏪 全天供应' : '🏪 All Day',
      weatherTag: zh ? '🌤️ 不限天气' : '🌤️ Any Weather',
      note: zh ? '扇贝滤食浮游藻类不咬钩，前往渔具中心买一打即可入图鉴并解锁蒸扇贝名菜。' : 'Filter-feeding bivalves never take a hook; purchase a dozen from the market counter.'
    };
  }
  const hasIce = sp.ice && Object.keys(sp.ice).length > 0;
  if (id === 'squid') {
    return {
      timeTag: zh ? '🌙 入夜黄金期' : '🌙 After Dark',
      weatherTag: zh ? '✨ 晴夜/微风平浪' : '✨ Calm Clear Night',
      note: zh ? '昼伏夜出的趋光猎手！切到夜晚时段出船或岸抛，抽停木虾/铁板在下沉停顿瞬间最易抱饵。' : 'Nocturnal light-drawn hunter — fish at night and pause your jig on the fall for tentacle grabs.'
    };
  }
  if (hasIce && Object.keys(sp.where || {})[0] === 'ice') {
    return {
      timeTag: zh ? '🌅 上午至黄昏' : '🌅 Morning–Dusk',
      weatherTag: zh ? '☁️ 多云/微雪稳压' : '☁️ Overcast Cold',
      note: zh ? '冰封湖底 4°C 恒温层聚鱼，声呐红斑靠近时轻抖冰钓小铁板并停顿 2 秒诱发咬口。' : '4 °C bottom layer under lake ice; quiver your ice jig and hold still 2 s when sonar marks approach.'
    };
  }
  const timeTag = wins.includes('dawndusk')
    ? (zh ? '🌅 清晨 / 黄昏窗口' : '🌅 Dawn & Dusk')
    : wins.includes('night')
      ? (zh ? '🌙 黄昏至夜钓' : '🌙 Dusk & Night')
      : (zh ? '☀️ 上午至傍晚' : '☀️ Daytime Active');

  const weatherTag = wins.includes('rain')
    ? (zh ? '🌧️ 微雨 / 晨雾增氧' : '🌧️ Drizzle & Mist')
    : SEA_SPOTS.has(Object.keys(sp.where || {})[0])
      ? (zh ? '🌤️ 晴朗微风潮汐活' : '🌤️ Clear Swell')
      : (zh ? '☁️ 多云 / 薄雾柔光' : '☁️ Soft Overcast');

  const note = wins.includes('rain') && wins.includes('dawndusk')
    ? (zh ? '微雨与晨雾提升表层溶氧并遮蔽竿影，掠食与开口积极度最高；雷暴天低气压会明显停口。' : 'Drizzle and mist boost dissolved oxygen and hide rod shadows; avoid low-pressure storms.')
    : wins.includes('rain')
      ? (zh ? '蒙蒙细雨或薄雾天水中溶氧充沛，底层鱼群放心靠浅觅食，浮漂讯号最干脆。' : 'Light rain and mist oxygenate the swim, drawing wary bottom feeders into comfortable range.')
      : wins.includes('night')
        ? (zh ? '强光正午多潜伏深坑不动，待黄昏光线转暗至入夜后巡游索饵，守大物成功率倍增。' : 'Rests deep under harsh noon sun; patrols actively from dusk into night.')
        : (zh ? '晨昏弱光窗口期视觉猎手疯狂炸水追饵，顺风抛投中表层拟饵连竿率极高。' : 'Prime low-light ambush window at dawn and dusk for sight-feeding predators.');

  return { timeTag, weatherTag, note };
}

function tackleAdvice(id, sp, zh) {
  const maxKg = maxWeightKg(sp);
  // Pick smallest line whose breakKg comfortably handles typical-to-big specimens with drag
  let recLine = LINES[0];
  if (maxKg > 60) recLine = LINES[5];          // 20号 260kg
  else if (maxKg > 18) recLine = LINES[4];     // 8.0号 45kg
  else if (maxKg > 7) recLine = LINES[3];      // 4.0号 20kg
  else if (maxKg > 2.6) recLine = LINES[2];    // 2.0号 9kg
  else if (maxKg > 0.9) recLine = LINES[1];    // 1.0号 4.5kg
  else recLine = LINES[0];                     // 0.6号 2.2kg

  const alerts = [];
  if (sp.market) {
    alerts.push({
      tone: 'gold',
      text: zh ? '🏪 无需线组：直接前往海鲜摊按打选购' : '🏪 No tackle needed: buy at fish market'
    });
    return { recLine: null, maxKg, alerts };
  }

  alerts.push({
    tone: 'sky',
    text: zh
      ? `🧵 推荐主线：${recLine.zh}（拉力 ${recLine.breakKg}kg · 极品重约 ${maxKg >= 10 ? maxKg.toFixed(0) : maxKg.toFixed(1)}kg）`
      : `🧵 Recommended Line: ${recLine.en} (${recLine.breakKg} kg test · trophy ~${maxKg.toFixed(1)} kg)`
  });

  if (sp.jump >= 0.22) {
    alerts.push({
      tone: 'blossom',
      text: zh
        ? '🦘 洗鳃跃水警告：起跳出水瞬间务必松键降拉力，绷死必甩钩！'
        : '🦘 Acrobatic Jumper: ease tension the instant it leaps to prevent thrown hooks!'
    });
  }
  if (id === 'snakehead' || id === 'bass' || id === 'grouper' || id === 'yellowtail') {
    alerts.push({
      tone: 'apricot',
      text: zh
        ? '🌿 钻草/扎礁重灾区：中鱼第一时间反方向压竿强拔出水草暗礁！'
        : '🌿 Heavy Cover / Reef Diver: apply firm side pressure early to turn it away from snags!'
    });
  }
  if (sp.power >= 1.2 || sp.run >= 1.25) {
    alerts.push({
      tone: 'iris',
      text: zh
        ? '⚡ 暴力冲刺巨物：提前按 Q/E 将泄力调至 45%–60%，红区切忌硬拽！'
        : '⚡ Blistering Runs: set drag (Q/E) to 45%–60% beforehand and let drag absorb surges!'
    });
  }
  if (maxKg <= 1.2 && sp.bait && Object.keys(sp.bait).length > 0) {
    alerts.push({
      tone: 'mint',
      text: zh
        ? '🪶 轻口怕粗线：粗线大钩严重挡口，细线小钩隐蔽性高、顿口清晰'
        : '🪶 Line-Shy Finesse: thick line spooks bites; use fine 0.6–1.0 line & small hooks'
    });
  }
  return { recLine, maxKg, alerts };
}

function collectBaitPills(id, sp, zh) {
  const pills = [];
  for (const [bId, w] of Object.entries(sp.bait || {})) {
    if (w < 0.25) continue;
    const m = BAIT_META[bId];
    if (!m) continue;
    pills.push({
      w,
      tone: m.tone,
      icon: m.icon,
      label: zh ? m.zh : m.en,
      kind: zh ? '台钓饵' : 'Bait',
      stars: starsOf(w)
    });
  }
  for (const [lId, w] of Object.entries(sp.lure || {})) {
    if (w < 0.25) continue;
    const m = LURE_META[lId];
    if (!m) continue;
    pills.push({
      w,
      tone: m.tone,
      icon: m.icon,
      label: zh ? m.zh : m.en,
      kind: lId === 'jig' || lId === 'live' ? (zh ? '海钓/路亚' : 'Sea/Lure') : (zh ? '路亚拟饵' : 'Lure'),
      stars: starsOf(w)
    });
  }
  for (const [fId, w] of Object.entries(sp.fly || {})) {
    if (w < 0.25) continue;
    const m = FLY_META[fId];
    if (!m) continue;
    pills.push({
      w,
      tone: m.tone,
      icon: m.icon,
      label: zh ? m.zh : m.en,
      kind: zh ? '飞蝇毛钩' : 'Fly',
      stars: starsOf(w)
    });
  }
  if (sp.ice && sp.ice.jig) {
    pills.push({
      w: sp.ice.jig,
      tone: 'sky',
      icon: '❄️',
      label: zh ? '冰钓小铁板' : 'Ice Jig',
      kind: zh ? '冰钓诱逗' : 'Ice',
      stars: starsOf(sp.ice.jig)
    });
  }
  // Live baitfish preferences from BAITFISH[bf].eats[id]
  for (const [bfId, bf] of Object.entries(BAITFISH)) {
    const w = bf.eats && bf.eats[id];
    if (!w || w < 0.5) continue;
    const bfSp = SPECIES[bfId];
    const nameZh = bfId === 'prawn' ? '鲜活虾' : `活${bfSp ? bfSp.zh : bfId}`;
    const nameEn = bfId === 'prawn' ? 'Live Prawn' : `Live ${bfSp ? bfSp.en : bfId}`;
    pills.push({
      w: w * 0.82,
      tone: 'blossom',
      icon: bfId === 'prawn' ? '🦐' : '🐟',
      label: zh ? nameZh : nameEn,
      kind: bf.water === 'sea' ? (zh ? '海钓活饵' : 'Sea Live') : (zh ? '特攻活饵' : 'Live Bait'),
      stars: starsOf(w * 0.82)
    });
  }
  pills.sort((a, b) => b.w - a.w);
  return pills;
}

function dietTabooHint(sp, zh) {
  if (sp.market) return null;
  const maxBait = Math.max(0, ...Object.values(sp.bait || {}));
  const maxLure = Math.max(0, ...Object.values(sp.lure || {}));
  const hasPopper = !!(sp.lure && sp.lure.popper);
  if (maxBait === 0 && maxLure > 0) {
    if (!hasPopper && (sp.depth && sp.depth[0] >= 2.0)) {
      return zh
        ? '⚠️ 避坑提醒：纯掠食底栖鱼——绝不吃玉米/面饵，也绝不上浮追水面波爬！'
        : '⚠️ Note: Strict deep predator — ignores grain/dough baits and never surfaces for poppers!';
    }
    return zh
      ? '⚠️ 避坑提醒：纯肉食掠食鱼——对素面饵与玉米零兴趣，请用路亚拟饵、飞蝇或挂活饵作钓。'
      : '⚠️ Note: Pure predator — completely ignores dough and sweetcorn; use lures, flies or live bait.';
  }
  if (maxLure === 0 && maxBait > 0) {
    return zh
      ? '⚠️ 避坑提醒：温顺素食/底栖杂食鱼——绝不追咬路亚假饵，请用台钓挂天然饵守钓。'
      : '⚠️ Note: Non-predatory feeder — never chases hard lures; fish natural baits on float tackle.';
  }
  return null;
}

export function injectDexGuideStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
    #ui .modal > .paper.fida-dex-paper {
      position: relative;
      min-height: 0;
      min-width: 0;
      width: min(1080px, 100%) !important;
      height: min(860px, calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 20px));
      max-height: min(860px, calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 20px));
      padding: 18px 22px max(16px, calc(12px + env(safe-area-inset-bottom, 0px)));
      display: flex;
      flex-direction: column;
      gap: 10px;
      overflow: hidden;
    }
    #ui .modal > .paper.fida-dex-paper > .fida-wf-chrome,
    #ui .modal > .paper.fida-dex-paper > .fida-wf-ctxbar,
    #ui .modal > .paper.fida-dex-paper > .dg-wf-ctxbar {
      flex: 0 0 auto;
      max-height: 84px;
    }
    #ui .modal > .paper.fida-dex-paper > .x {
      position: absolute;
      float: none;
      flex: none;
      top: 14px;
      right: 14px;
      margin: 0;
      width: 40px;
      height: 40px;
      z-index: 5;
    }
    @media (pointer: coarse) {
      #ui .modal > .paper.fida-dex-paper > .x {
        width: 44px;
        height: 44px;
      }
    }
    @media (max-width: 840px), (max-height: 700px) {
      #ui .modal > .paper.fida-dex-paper {
        display: block;
        height: auto;
        max-height: calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 16px);
        padding: 12px 14px max(18px, calc(12px + env(safe-area-inset-bottom, 0px)));
        overflow-x: hidden;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        touch-action: pan-y;
        overscroll-behavior: contain;
      }
      #ui .modal > .paper.fida-dex-paper > .dg-banner,
      #ui .modal > .paper.fida-dex-paper > .dg-facets {
        margin-bottom: 8px;
      }
    }

    /* 1. Top Naturalist Banner + Smart Recommendation Capsule */
    .dg-banner {
      position: relative;
      border-radius: 20px;
      padding: 14px 52px 14px 18px;
      background:
        linear-gradient(90deg, rgba(252, 249, 242, 0.80) 0%, rgba(254, 252, 248, 0.93) 26%, rgba(255, 255, 255, 0.95) 54%, rgba(250, 248, 242, 0.82) 100%);
      box-shadow: var(--sl-shadow-1, 0 8px 22px -10px rgba(29,58,80,.15)), inset 0 0 0 1px rgba(176, 152, 114, 0.22);
      overflow: hidden;
      flex: none;
    }
    .dg-banner-bg {
      position: absolute;
      inset: -4%;
      background-image: url("${DEX_HEADER_NATURALIST_URL}");
      background-size: cover;
      background-position: center;
      opacity: 0.36;
      pointer-events: none;
      mix-blend-mode: multiply;
      -webkit-mask-image: linear-gradient(90deg, rgba(0,0,0,.95) 0%, rgba(0,0,0,.38) 28%, rgba(0,0,0,.34) 72%, rgba(0,0,0,.95) 100%);
      mask-image: linear-gradient(90deg, rgba(0,0,0,.95) 0%, rgba(0,0,0,.38) 28%, rgba(0,0,0,.34) 72%, rgba(0,0,0,.95) 100%);
      transition: background-image .35s ease;
      will-change: transform;
      animation: dgBannerMistDrift 16s ease-in-out infinite alternate;
    }
    .dg-banner::after {
      content: "";
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: linear-gradient(112deg, transparent 20%, rgba(255, 255, 255, 0.38) 46%, rgba(168, 226, 238, 0.20) 54%, transparent 78%);
      transform: translate3d(-65%, 0, 0);
      will-change: transform;
      animation: dgWaterCausticSweep 9.5s cubic-bezier(.4, 0, .2, 1) infinite;
    }
    @keyframes dgBannerMistDrift {
      0% { transform: scale(1.02) translate3d(-1.2%, -0.6%, 0); }
      100% { transform: scale(1.065) translate3d(1.2%, 0.6%, 0); }
    }
    @keyframes dgWaterCausticSweep {
      0%, 14% { transform: translate3d(-72%, 0, 0); opacity: 0; }
      38% { opacity: 0.85; }
      72%, 100% { transform: translate3d(78%, 0, 0); opacity: 0; }
    }
    @keyframes dgCardWaterShimmer {
      0% { transform: translate3d(-110%, 0, 0) skewX(-18deg); opacity: 0; }
      35% { opacity: 0.55; }
      75%, 100% { transform: translate3d(135%, 0, 0) skewX(-18deg); opacity: 0; }
    }
    .dg-card:not(.locked) .dg-card-art::after,
    .dg-hero-art:not(.locked)::after,
    .dg-curio-stage-art:not(.locked)::after {
      content: "";
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: linear-gradient(105deg, transparent 28%, rgba(255, 255, 255, 0.42) 50%, rgba(132, 224, 212, 0.22) 58%, transparent 74%);
      transform: translate3d(-110%, 0, 0) skewX(-18deg);
      animation: dgCardWaterShimmer 7.8s ease-in-out infinite;
    }
    .dg-card:nth-child(3n+2):not(.locked) .dg-card-art::after { animation-delay: -2.4s; }
    .dg-card:nth-child(3n+3):not(.locked) .dg-card-art::after { animation-delay: -4.9s; }
    .dg-banner-top {
      position: relative;
      z-index: 1;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px 16px;
    }
    .dg-title-group {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px 14px;
    }
    .dg-title-group h2 {
      margin: 0 !important;
      font-size: 20px !important;
      line-height: 1.15;
      color: #13283a;
      text-shadow: 0 1px 0 rgba(255, 255, 255, 0.85);
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .dg-prog-pill {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 5px 12px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.94);
      box-shadow: 0 2px 10px -4px rgba(29, 58, 80, .16);
      font-size: 12.5px;
      font-weight: 700;
      color: #142a3d;
      font-variant-numeric: tabular-nums;
    }
    .dg-prog-track {
      width: 84px;
      height: 7px;
      border-radius: 999px;
      background: var(--sl-wash, #e6f0fa);
      position: relative;
      overflow: hidden;
    }
    .dg-prog-fill {
      position: absolute;
      inset: 0;
      border-radius: 999px;
      background: linear-gradient(90deg, var(--mint-deep, #24806a), var(--sl-accent-fill, #8cbde8), #edc168);
      clip-path: inset(0 calc(100% - var(--dg-pct, 0%)) 0 0 round 999px);
      transition: clip-path .45s var(--sl-enter, cubic-bezier(.22,1,.36,1));
    }
    .dg-mode-switch {
      display: inline-flex;
      gap: 4px;
      padding: 3px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.76);
      box-shadow: 0 1px 6px -2px rgba(29, 58, 80, .12);
    }
    .dg-mode-btn {
      border: 0;
      border-radius: 999px;
      padding: 5px 12px;
      font-size: 12.5px;
      font-weight: 600;
      background: transparent;
      color: var(--sl-ink-2, #3d6487);
      cursor: pointer;
      transition: transform .24s var(--sl-spring, cubic-bezier(.34,1.56,.64,1)), background-color .18s ease, color .18s ease;
    }
    .dg-mode-btn.on {
      background: var(--sl-accent-soft, #e3f0fb);
      color: var(--sl-accent, #2f6fae);
    }
    .dg-mode-btn:hover:not(.on) {
      background: rgba(255, 255, 255, 0.9);
      color: var(--sl-ink, #1d3a50);
    }

    /* Smart Current-Condition Recommendation Capsule */
    .dg-smart-pill {
      position: relative;
      z-index: 1;
      margin-top: 10px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 8px;
      padding: 8px 13px;
      border-radius: 14px;
      background: rgba(255, 255, 255, 0.86);
      box-shadow: 0 1px 0 rgba(255,255,255,.9) inset, 0 4px 14px -6px rgba(29,58,80,.12);
      font-size: 13px;
      line-height: 1.45;
      color: var(--sl-ink, #1d3a50);
    }
    .dg-smart-chip {
      border: 0;
      border-radius: 999px;
      padding: 4px 10px;
      min-height: 26px;
      min-width: 26px;
      font-size: 12.5px;
      font-weight: 600;
      background: var(--mint-soft, #e2f4ed);
      color: var(--mint-deep, #24806a);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      box-sizing: border-box;
      transition: transform .24s var(--sl-spring, cubic-bezier(.34,1.56,.64,1)), background-color .18s ease, box-shadow .18s ease;
    }
    .dg-smart-chip:hover {
      transform: translateY(-1.5px) scale(1.03);
      background: var(--mint, #a9dccb);
      color: #135343;
      box-shadow: 0 5px 12px -5px rgba(36, 128, 106, .35);
    }
    .dg-smart-sub {
      color: var(--sl-ink-3, #6b92b8);
      font-size: 12px;
    }

    /* 2. Dual-Layer Facet Filters */
    .dg-facets {
      display: flex;
      flex-direction: column;
      gap: 7px;
      flex: none;
    }
    .dg-facet-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .dg-facet-label {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--sl-ink-3, #6b92b8);
      padding: 0 4px 0 2px;
      white-space: nowrap;
    }
    .dg-pill {
      border: 0;
      border-radius: 999px;
      padding: 5px 11px;
      min-height: 26px;
      min-width: 26px;
      font-size: 12.5px;
      font-weight: 500;
      background: var(--sl-wash, #e6f0fa);
      color: var(--sl-ink-2, #3d6487);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      line-height: 1.2;
      box-sizing: border-box;
      font-variant-numeric: tabular-nums;
      transition: transform .24s var(--sl-spring, cubic-bezier(.34,1.56,.64,1)), background-color .18s ease, color .18s ease, box-shadow .18s ease;
    }
    .dg-pill:hover:not(.on) {
      background: #ffffff;
      color: var(--sl-ink, #1d3a50);
      transform: translateY(-1px);
      box-shadow: 0 4px 12px -5px rgba(29, 58, 80, .16);
    }
    .dg-pill:active {
      transform: scale(.94) !important;
    }
    .dg-pill.on {
      background: var(--sl-accent, #2f6fae);
      color: #ffffff;
      font-weight: 600;
      box-shadow: 0 6px 16px -6px var(--sl-glow, rgba(64,156,245,.42));
    }
    .dg-pill.spot-pill.on {
      background: var(--mint-deep, #24806a);
      color: #ffffff;
      box-shadow: 0 6px 16px -6px rgba(36, 128, 106, .38);
    }
    .dg-pill.win-pill.on {
      background: var(--iris-deep, #5a49b5);
      color: #ffffff;
      box-shadow: 0 6px 16px -6px rgba(90, 73, 181, .35);
    }
    .dg-cnt {
      font-style: normal;
      font-size: 11.5px;
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.68);
      color: var(--sl-ink-2, #3d6487);
      font-weight: 600;
    }
    .dg-pill.on .dg-cnt {
      background: rgba(255, 255, 255, 0.24);
      color: #ffffff;
    }
    .dg-pill.zero:not(.on) {
      opacity: 0.48;
    }
    .dg-search-row {
      display: flex;
      align-items: center;
      width: 100%;
      min-width: 0;
      margin: 2px 0 0;
    }
    .dg-search-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
      flex: 1 1 auto;
      min-width: 0;
      max-width: 520px;
      margin-left: 0;
    }
    .dg-search {
      border: 0;
      border-radius: 999px;
      padding: 6px 40px 6px 32px;
      width: 100%;
      min-width: 0;
      min-height: 32px;
      height: 32px;
      font-size: 13px;
      line-height: 1.25;
      background: #ffffff;
      color: var(--sl-ink, #1d3a50);
      box-shadow: 0 1px 6px -2px rgba(29, 58, 80, .14);
      outline: none;
      box-sizing: border-box;
      transition: box-shadow .2s ease;
    }
    .dg-search::-webkit-search-cancel-button {
      -webkit-appearance: none;
      appearance: none;
      display: none;
    }
    .dg-search:focus {
      box-shadow: 0 0 0 2px var(--sl-accent-pastel, #b7d9f4);
    }
    .dg-search-ic {
      position: absolute;
      left: 10px;
      font-size: 13px;
      pointer-events: none;
      opacity: 0.65;
    }
    .dg-search-clear {
      position: absolute;
      right: 4px;
      top: 50%;
      transform: translateY(-50%);
      width: 28px;
      height: 28px;
      min-width: 28px;
      min-height: 28px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: var(--sl-wash, #e6f0fa);
      color: var(--sl-ink-2, #3d6487);
      font-size: 16px;
      line-height: 1;
      cursor: pointer;
      display: grid;
      place-items: center;
    }
    .dg-search-clear[hidden] { display: none !important; }
    .dg-search-clear:hover { background: #ffffff; color: var(--sl-ink, #1d3a50); }
    .dg-divider-dot {
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: var(--sl-line, #d4e2ef);
      margin: 0 3px;
    }

    /* 3. Master-Detail Split Workspace */
    .dg-workspace {
      display: grid;
      grid-template-columns: minmax(290px, 370px) minmax(0, 1fr);
      grid-template-rows: minmax(0, 1fr);
      gap: 14px;
      align-items: stretch;
      min-height: 0;
      flex: 1 1 0;
      overflow: hidden;
    }
    @media (max-width: 840px), (max-height: 700px) {
      .dg-workspace {
        grid-template-rows: auto;
        align-items: start;
        overflow: visible;
      }
    }
    @media (max-width: 640px) {
      .dg-workspace {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    @media (min-width: 641px) and (max-width: 860px) {
      .dg-workspace {
        grid-template-columns: minmax(224px, 276px) minmax(0, 1fr);
        gap: 10px;
      }
      .dg-hero {
        grid-template-columns: 1fr;
        gap: 10px;
      }
    }

    /* Left Gallery */
    .dg-gallery-col {
      display: flex;
      flex-direction: column;
      min-height: 0;
      min-width: 0;
      max-width: 100%;
      max-height: 100%;
      overflow: hidden;
      background: rgba(255, 255, 255, 0.56);
      border-radius: 20px;
      padding: 10px;
      box-shadow: 0 1px 0 rgba(255,255,255,.8) inset;
    }
    .dg-gallery-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 2px 6px 8px;
      font-size: 12px;
      color: var(--sl-ink-2, #3d6487);
      font-weight: 600;
      flex: none;
    }
    .dg-gallery {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-auto-rows: max-content;
      gap: 8px;
      flex: 1 1 0;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
      padding: 2px 3px 6px;
      align-content: start;
      max-height: 100%;
    }
    @media (max-width: 840px), (max-height: 700px) {
      .dg-gallery-col {
        overflow: visible;
      }
      .dg-gallery {
        grid-template-columns: repeat(auto-fill, minmax(142px, 1fr));
        max-height: none;
        overflow: visible;
      }
    }
    .dg-card {
      position: relative;
      overflow: hidden;
      box-sizing: border-box;
      isolation: isolate;
      z-index: 0;
      min-height: 112px;
      min-width: 0;
      flex: none;
      border: 0;
      border-radius: 16px;
      padding: 8px;
      background: #ffffff;
      text-align: left;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 5px;
      box-shadow: var(--sl-shadow-1, 0 6px 18px -10px rgba(29,58,80,.15));
      transition: transform .26s var(--sl-spring, cubic-bezier(.34,1.56,.64,1)), box-shadow .22s ease, background-color .2s ease;
    }
    .dg-card > *,
    .dg-card img,
    .dg-card .dg-card-art,
    .dg-card .dg-card-badge,
    .dg-card .dg-card-rate,
    .dg-card .dg-card-title,
    .dg-card .dg-card-sub,
    .dg-card .dg-card-king-crest,
    .dg-card .dg-tag {
      pointer-events: none;
    }
    .dg-card:hover {
      transform: translateY(-2.5px);
      box-shadow: var(--sl-shadow-2, 0 14px 30px -14px rgba(29,58,80,.26));
    }
    .dg-card.active {
      background: color-mix(in srgb, var(--sl-accent-soft, #e3f0fb) 62%, #ffffff);
      box-shadow: 0 0 0 2px var(--sl-accent-fill, #8cbde8), 0 12px 26px -12px var(--sl-glow, rgba(64,156,245,.38));
    }
    .dg-card-art {
      position: relative;
      flex: none;
      width: 100%;
      height: 76px;
      border-radius: 12px;
      overflow: hidden;
      background: linear-gradient(145deg, var(--sl-wash, #e6f0fa), #ffffff);
      display: grid;
      place-items: center;
    }
    .dg-card-art img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transition: transform .35s ease, filter .3s ease;
    }
    .dg-card:hover .dg-card-art img {
      transform: scale(1.05);
    }
    /* Evocative Ink-Wash Silhouette for Unlogged Species */
    .dg-card.locked .dg-card-art {
      background: linear-gradient(145deg, #e8eef4, #f7fafc);
    }
    .dg-card.locked .dg-card-art img,
    .dg-hero-art.locked img {
      filter: grayscale(1) contrast(1.85) brightness(0.32) opacity(0.68);
      mix-blend-mode: multiply;
    }
    .dg-card-badge {
      position: absolute;
      top: 5px;
      right: 5px;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px 2px 3px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 700;
      background: rgba(255, 255, 255, 0.92);
      color: var(--sl-ink-2, #3d6487);
      backdrop-filter: blur(4px);
    }
    .dg-card-badge:not(.caught) {
      padding: 1.5px 6px;
    }
    .dg-card-badge.caught {
      background: rgba(255, 255, 255, 0.94);
      color: var(--mint-deep, #135847);
      box-shadow: 0 2px 8px -3px rgba(21, 118, 84, 0.22);
    }
    .dg-card-king-crest {
      position: absolute;
      top: 4px;
      left: 4px;
      width: 26px !important;
      height: 26px !important;
      object-fit: contain !important;
      filter: drop-shadow(0 2px 6px rgba(34, 18, 6, 0.38)) !important;
      mix-blend-mode: normal !important;
      opacity: 1 !important;
      pointer-events: none;
      z-index: 2;
    }
    .dg-hero-king-crest {
      position: absolute;
      top: 7px;
      right: 7px;
      width: 44px !important;
      height: 44px !important;
      max-height: 44px !important;
      object-fit: contain !important;
      filter: drop-shadow(0 4px 10px rgba(34, 18, 6, 0.36)) !important;
      mix-blend-mode: normal !important;
      opacity: 1 !important;
      pointer-events: none;
      z-index: 2;
    }
    .dg-king-tag {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 10px 3px 6px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 700;
      background: linear-gradient(135deg, #fdf3d7, #f9e4ae);
      color: #543206;
      box-shadow: 0 2px 8px -3px rgba(128, 76, 12, 0.28), inset 0 1px 0 rgba(255,255,255,0.85);
    }
    .dg-king-tag img {
      width: 17px;
      height: 17px;
      object-fit: contain;
      display: block;
    }
    .dg-card-rate {
      position: absolute;
      left: 5px;
      bottom: 5px;
      padding: 1.5px 6px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 700;
      background: rgba(24, 52, 68, 0.78);
      color: #fff6dc;
      font-variant-numeric: tabular-nums;
    }
    .dg-card-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      font-size: 13.5px;
      font-weight: 700;
      color: var(--sl-ink, #1d3a50);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .dg-card-sub {
      font-size: 11.5px;
      color: var(--sl-ink-3, #6b92b8);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-variant-numeric: tabular-nums;
    }

    /* Soft Pastel Tag System */
    .dg-tag {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      line-height: 1.25;
      white-space: nowrap;
    }
    .dg-tag.mint    { background: var(--mint-soft, #e2f4ed);    color: var(--mint-deep, #24806a); }
    .dg-tag.sky     { background: var(--sky-soft, #e3f0f9);     color: var(--sky-deep, #2f6f9f); }
    .dg-tag.apricot { background: var(--apricot-soft, #fdf0e2); color: var(--apricot-deep, #9a5718); }
    .dg-tag.iris    { background: var(--iris-soft, #eeebfb);    color: var(--iris-deep, #5a49b5); }
    .dg-tag.blossom { background: var(--blossom-soft, #fcebec); color: var(--blossom-deep, #a53a6e); }
    .dg-tag.gold    { background: #fcf1d4;                      color: #8b5b10; }
    .dg-tag.slate   { background: var(--sl-wash, #e6f0fa);      color: var(--sl-ink-2, #3d6487); }

    /* Right Detail Strategy Panel */
    @keyframes dgDetailIn {
      from { opacity: 0; transform: translateY(6px); }
      to   { opacity: 1; transform: none; }
    }
    .dg-detail {
      background: #ffffff;
      border-radius: 22px;
      padding: 16px 18px;
      box-shadow: var(--sl-shadow-1, 0 8px 24px -12px rgba(29,58,80,.16));
      min-height: 0;
      min-width: 0;
      max-width: 100%;
      max-height: 100%;
      overflow-x: hidden;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
      animation: dgDetailIn .24s var(--sl-enter, cubic-bezier(.22,1,.36,1)) both;
    }
    @media (max-width: 840px), (max-height: 700px) {
      .dg-detail {
        max-height: none;
        overflow: visible;
      }
    }

    .dg-hero {
      display: grid;
      grid-template-columns: 188px minmax(0, 1fr);
      gap: 14px;
      align-items: stretch;
    }
    @media (max-width: 560px) {
      .dg-hero {
        grid-template-columns: 1fr;
      }
    }
    .dg-hero-art {
      position: relative;
      border-radius: 16px;
      overflow: hidden;
      min-height: 132px;
      background: linear-gradient(145deg, #e7f0f8, #f9fbfd);
      box-shadow: 0 6px 18px -10px rgba(29, 58, 80, .2);
      display: grid;
      place-items: center;
    }
    .dg-hero-art img {
      width: 100%;
      height: 100%;
      max-height: 148px;
      object-fit: cover;
      display: block;
    }
    .dg-specimen-canvas {
      width: 100%;
      height: 148px;
      display: block;
      cursor: grab;
      touch-action: none;
    }
    .dg-specimen-canvas:active {
      cursor: grabbing;
    }
    .dg-hero-art.locked .dg-specimen-canvas {
      filter: brightness(0.14) contrast(1.15) opacity(0.76);
    }
    .dg-art-loader {
      position: absolute;
      inset: 0;
      z-index: 5;
      display: grid;
      place-items: center;
      padding: 6px;
      background: linear-gradient(180deg, rgba(252,254,255,.92), rgba(238,248,252,.88));
      pointer-events: none;
      transition: opacity .18s ease;
    }
    .dg-art-loader.is-out {
      opacity: 0;
    }
    .dg-3d-toggle.on {
      background: linear-gradient(135deg, #2d6f96, #3d8c7c);
      color: #ffffff;
      border-color: transparent;
    }
    .dg-hero-stamp {
      position: absolute;
      left: 8px;
      bottom: 8px;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 700;
      background: rgba(255, 255, 255, 0.92);
      color: var(--sl-ink, #1d3a50);
      box-shadow: 0 3px 10px -4px rgba(0,0,0,.22);
    }
    .dg-hero-info {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    .dg-hero-title-row {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 6px 10px;
    }
    .dg-hero-title-row h3 {
      margin: 0;
      font-size: 20px;
      font-weight: 800;
      color: var(--sl-ink, #1d3a50);
    }
    .dg-hero-en {
      font-size: 13px;
      color: var(--sl-ink-3, #6b92b8);
      font-weight: 500;
    }
    .dg-pb-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 7px;
    }
    .dg-pb-box {
      padding: 7px 9px;
      border-radius: 12px;
      background: var(--sl-paper-2, #f6f9fd);
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .dg-pb-box span {
      font-size: 11.5px;
      color: var(--sl-ink-3, #6b92b8);
    }
    .dg-pb-box b {
      font-size: 13.5px;
      color: var(--sl-ink, #1d3a50);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Detail Sections */
    .dg-sec {
      padding: 12px 14px;
      border-radius: 16px;
      background: var(--sl-paper-2, #f6f9fd);
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .dg-sec-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .dg-sec-title {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--sl-ink, #1d3a50);
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    /* Spot Distribution Bars with clip-path teal-gold gradient */
    .dg-spot-list {
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .dg-spot-row {
      display: grid;
      grid-template-columns: minmax(112px, 148px) minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      font-size: 12.5px;
    }
    @media (max-width: 520px) {
      .dg-spot-row {
        grid-template-columns: 1fr auto;
      }
      .dg-spot-bar-wrap {
        grid-column: 1 / -1;
      }
    }
    .dg-spot-name {
      font-weight: 600;
      color: var(--sl-ink, #1d3a50);
      display: inline-flex;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
    }
    .dg-spot-bar-wrap {
      height: 10px;
      border-radius: 999px;
      background: rgba(29, 58, 80, 0.08);
      position: relative;
      overflow: hidden;
    }
    .dg-spot-bar-fill {
      position: absolute;
      inset: 0;
      border-radius: 999px;
      background: linear-gradient(90deg, #43b5a0 0%, #64b6e8 55%, #ebb956 100%);
      clip-path: inset(0 calc(100% - var(--dg-bar, 0%)) 0 0 round 999px);
      transition: clip-path .45s var(--sl-enter, cubic-bezier(.22,1,.36,1));
    }
    .dg-spot-meta {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      color: var(--sl-ink-2, #3d6487);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .dg-go-cta {
      border: 0;
      border-radius: 999px;
      padding: 6px 14px;
      font-size: 12.5px;
      font-weight: 700;
      background: linear-gradient(135deg, var(--mint-deep, #24806a), var(--sl-accent, #2f6fae));
      color: #ffffff;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      box-shadow: 0 6px 16px -6px rgba(36, 128, 106, .45);
      transition: transform .26s var(--sl-spring, cubic-bezier(.34,1.56,.64,1)), box-shadow .2s ease, opacity .2s ease;
    }
    .dg-go-cta:hover {
      transform: translateY(-1.5px) scale(1.02);
      box-shadow: 0 9px 20px -7px rgba(36, 128, 106, .58);
    }
    .dg-go-mini {
      border: 0;
      border-radius: 999px;
      padding: 4px 10px;
      min-height: 26px;
      min-width: 26px;
      box-sizing: border-box;
      font-size: 11.5px;
      font-weight: 600;
      background: var(--mint-soft, #e2f4ed);
      color: var(--mint-deep, #24806a);
      cursor: pointer;
      transition: transform .22s var(--sl-spring, cubic-bezier(.34,1.56,.64,1)), background-color .18s ease;
    }
    .dg-go-mini:hover {
      background: var(--mint, #a9dccb);
      transform: translateY(-1px);
    }

    /* Bait & Lure Preference Chips */
    .dg-bait-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .dg-bait-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 5px 11px;
      border-radius: 12px;
      font-size: 12.5px;
      font-weight: 600;
      box-shadow: 0 1px 0 rgba(255,255,255,.75) inset;
    }
    .dg-bait-chip .stars {
      font-size: 11.5px;
      letter-spacing: -0.5px;
      opacity: 0.9;
    }
    .dg-bait-chip .kind {
      font-size: 11.5px;
      opacity: 0.72;
      font-weight: 500;
    }
    .dg-tip-box {
      padding: 10px 13px;
      border-radius: 13px;
      background: linear-gradient(135deg, #fffaf0, #ffffff);
      border-left: 3.5px solid #e7b55a;
      font-size: 13px;
      line-height: 1.6;
      color: var(--sl-ink, #1d3a50);
    }
    .dg-hydro-line {
      font-size: 12.5px;
      line-height: 1.55;
      color: var(--sl-ink-2, #3d6487);
    }

    /* Curios & Achievements Museum-Grade Hall */
    .dg-curios-pane {
      flex: 1 1 0;
      min-height: 0;
      max-height: 100%;
      overflow-y: auto;
      overflow-x: hidden;
      -webkit-overflow-scrolling: touch;
      touch-action: pan-y;
      overscroll-behavior: contain;
      padding: 4px 4px 14px 2px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    @media (max-width: 840px), (max-height: 700px) {
      .dg-curios-pane {
        max-height: none;
        overflow: visible;
      }
    }
    .dg-curios-summary {
      position: relative;
      border-radius: 20px;
      padding: 16px 18px;
      background:
        linear-gradient(125deg, rgba(252, 250, 244, 0.94) 0%, rgba(242, 250, 247, 0.95) 52%, rgba(246, 249, 254, 0.96) 100%);
      box-shadow: var(--sl-shadow-1, 0 8px 22px -10px rgba(29,58,80,.15)), inset 0 0 0 1px rgba(176, 152, 114, 0.22);
      overflow: hidden;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
      flex: none;
    }
    @media (max-width: 680px) {
      .dg-curios-summary {
        grid-template-columns: 1fr;
      }
    }
    .dg-curios-summary-bg {
      position: absolute;
      inset: 0;
      background-size: cover;
      background-position: center;
      opacity: 0.26;
      pointer-events: none;
      mix-blend-mode: multiply;
    }
    .dg-cs-card {
      position: relative;
      z-index: 1;
      padding: 12px 14px;
      border-radius: 15px;
      background: rgba(255, 255, 255, 0.88);
      box-shadow: 0 2px 10px -4px rgba(20, 42, 64, 0.12), inset 0 1px 0 rgba(255,255,255,0.9);
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .dg-cs-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .dg-cs-title {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 14px;
      font-weight: 700;
      color: var(--sl-ink, #13283b);
    }
    .dg-cs-num {
      font-family: var(--sl-num-font, 'Inter', serif);
      font-size: 15px;
      font-weight: 800;
      color: var(--mint-deep, #135847);
      font-variant-numeric: tabular-nums;
    }
    .dg-cs-bar {
      height: 8px;
      border-radius: 999px;
      background: var(--sl-wash, #e5effa);
      position: relative;
      overflow: hidden;
    }
    .dg-cs-bar > i {
      display: block;
      width: 100%;
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, #43b598 0%, #6cbbe6 56%, #e7b95c 100%);
      clip-path: inset(0 calc(100% - var(--dg-cpct, 0%)) 0 0 round 999px);
      transition: clip-path .45s var(--sl-enter, cubic-bezier(.22,1,.36,1));
    }
    .dg-cs-sub {
      font-size: 12px;
      color: var(--sl-ink-2, #244562);
      line-height: 1.45;
    }

    .dg-hall-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
    }
    .dg-medals-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(238px, 1fr));
      gap: 10px;
    }
    .dg-medal-card {
      padding: 12px 13px;
      border-radius: 17px;
      background: #ffffff;
      box-shadow: var(--sl-shadow-1, 0 6px 18px -10px rgba(29,58,80,.14));
      display: grid;
      grid-template-columns: 54px minmax(0, 1fr);
      gap: 12px;
      align-items: center;
      transition: transform .24s var(--sl-spring), box-shadow .2s ease, background-color .2s ease;
    }
    .dg-medal-card:hover {
      transform: translateY(-2px);
      box-shadow: var(--sl-shadow-2, 0 14px 30px -14px rgba(29,58,80,.24));
    }
    .dg-medal-card.on {
      background: linear-gradient(145deg, #ffffff 0%, color-mix(in srgb, var(--mint-soft, #e2f4ed) 42%, #ffffff) 100%);
    }
    .dg-medal-card.locked {
      background: var(--sl-paper-2, #f6f9fd);
    }
    /* Circular 54x54px Gilded/Celadon Bezel masking out #000000 outer square corners */
    .dg-medal-bezel {
      width: 54px;
      height: 54px;
      border-radius: 50%;
      padding: 3px;
      flex: none;
      box-sizing: border-box;
      background: conic-gradient(from 35deg, #f3d896, #9cd5c1, #e5bd6b, #c5ebdd, #f3d896);
      box-shadow: 0 4px 12px -3px rgba(154, 114, 34, 0.28), inset 0 1px 1px rgba(255, 255, 255, 0.92);
      display: grid;
      place-items: center;
    }
    .dg-medal-card.locked .dg-medal-bezel {
      background: linear-gradient(145deg, #d7e3ee, #edf3f9);
      box-shadow: inset 0 1px 2px rgba(20, 42, 64, 0.10);
    }
    .dg-medal-disc {
      width: 100%;
      height: 100%;
      border-radius: 50%;
      overflow: hidden;
      background: radial-gradient(circle at 35% 30%, #273d4f, #132230);
      display: grid;
      place-items: center;
      position: relative;
    }
    .dg-medal-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 50%;
      clip-path: circle(48% at 50% 50%);
      transform: scale(1.06);
      display: block;
    }
    .dg-medal-card.locked .dg-medal-img {
      filter: grayscale(0.86) contrast(1.04) brightness(0.80) opacity(0.72);
    }
    .dg-medal-fallback {
      font-size: 20px;
      color: #f6dca0;
    }
    .dg-medal-body {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .dg-medal-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .dg-medal-name {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--sl-ink, #13283b);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .dg-medal-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11.5px;
      font-weight: 700;
      padding: 1.5px 7px 1.5px 3px;
      border-radius: 999px;
      background: #ffffff;
      color: var(--mint-deep, #135847);
      box-shadow: 0 1px 5px rgba(21, 118, 84, 0.14);
      white-space: nowrap;
      flex: none;
    }
    .dg-medal-badge.locked {
      padding: 1.5px 7px;
      background: var(--sl-wash, #e5effa);
      color: var(--sl-ink-3, #385b7a);
      box-shadow: none;
      font-variant-numeric: tabular-nums;
    }
    .dg-medal-desc {
      font-size: 12px;
      line-height: 1.42;
      color: var(--sl-ink-2, #244562);
    }
    .dg-medal-prog {
      display: flex;
      align-items: center;
      gap: 7px;
      margin-top: 2px;
    }
    .dg-medal-bar {
      flex: 1;
      height: 6px;
      border-radius: 999px;
      background: var(--sl-wash, #e5effa);
      position: relative;
      overflow: hidden;
    }
    .dg-medal-bar > i {
      display: block;
      width: 100%;
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, var(--sl-accent-fill, #8cbde8), #57c5a3);
      clip-path: inset(0 calc(100% - var(--dg-mpct, 0%)) 0 0 round 999px);
      transition: clip-path .4s var(--sl-ease);
    }
    .dg-medal-card.on .dg-medal-bar > i {
      background: linear-gradient(90deg, #43b894, #e5b75a);
    }
    .dg-medal-frac {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--sl-ink-3, #385b7a);
      font-variant-numeric: tabular-nums;
      flex: none;
    }

    /* Interactive 3D Curio Specimen Stage + 8-Item Curio Cabinet */
    .dg-curio-stage {
      display: grid;
      grid-template-columns: 220px minmax(0, 1fr);
      gap: 14px;
      padding: 14px 16px;
      border-radius: 20px;
      background: #ffffff;
      box-shadow: var(--sl-shadow-1, 0 8px 24px -12px rgba(29,58,80,.16));
      align-items: stretch;
    }
    @media (max-width: 640px) {
      .dg-curio-stage {
        grid-template-columns: 1fr;
      }
    }
    .dg-curio-stage-art {
      position: relative;
      min-height: 152px;
      border-radius: 16px;
      overflow: hidden;
      background: radial-gradient(circle at 50% 38%, #f5fafc 0%, #e3eff7 100%);
      box-shadow: inset 0 0 0 1px rgba(120, 158, 188, 0.18);
      display: grid;
      place-items: center;
    }
    .dg-curio-stage-info {
      min-width: 0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
    }
    .dg-curio-note {
      padding: 10px 12px;
      border-radius: 13px;
      background: linear-gradient(135deg, #fcfaf3, #f5f9fd);
      border-left: 3.5px solid #88c4b2;
      font-size: 12.8px;
      line-height: 1.6;
      color: var(--sl-ink, #13283b);
    }
    .dg-curios-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(238px, 1fr));
      gap: 10px;
    }
    .dg-curio-card {
      padding: 12px 13px;
      border-radius: 17px;
      background: #ffffff;
      box-shadow: var(--sl-shadow-1, 0 6px 18px -10px rgba(29,58,80,.14));
      display: flex;
      flex-direction: column;
      gap: 9px;
      cursor: pointer;
      text-align: left;
      border: 0;
      transition: transform .24s var(--sl-spring), box-shadow .2s ease, background-color .2s ease;
    }
    .dg-curio-card:hover {
      transform: translateY(-2.5px);
      box-shadow: var(--sl-shadow-2, 0 14px 30px -14px rgba(29,58,80,.24));
    }
    .dg-curio-card.active {
      background: color-mix(in srgb, var(--sl-accent-soft, #e3f0fb) 52%, #ffffff);
      box-shadow: 0 0 0 2px var(--sl-accent-fill, #8cbde8), var(--sl-shadow-1);
    }
    .dg-curio-card.locked {
      background: var(--sl-paper-2, #f6f9fd);
    }
    .dg-curio-head {
      display: grid;
      grid-template-columns: 50px minmax(0, 1fr);
      gap: 10px;
      align-items: center;
    }
    .dg-curio-thumb {
      width: 50px;
      height: 50px;
      border-radius: 50%;
      overflow: hidden;
      background: linear-gradient(145deg, #ecf5fa, #ffffff);
      box-shadow: 0 3px 10px -4px rgba(20, 42, 64, 0.2), inset 0 0 0 1px rgba(120, 158, 188, 0.2);
      display: grid;
      place-items: center;
      flex: none;
    }
    .dg-curio-thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 50%;
      display: block;
    }
    .dg-curio-copy {
      font-size: 12px;
      line-height: 1.52;
      color: var(--sl-ink-2, #244562);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .dg-curio-foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-top: auto;
    }
    .dg-curio-go {
      border: 0;
      border-radius: 999px;
      padding: 4px 11px;
      font-size: 11.5px;
      font-weight: 650;
      background: var(--mint-soft, #e2f4ed);
      color: var(--mint-deep, #135847);
      cursor: pointer;
      transition: transform .22s var(--sl-spring), background-color .18s ease;
    }
    .dg-curio-go:hover {
      background: var(--mint, #a9dccb);
      transform: translateY(-1px);
    }
    .dg-empty-box {
      grid-column: 1 / -1;
      padding: 28px 14px;
      text-align: center;
      border-radius: 16px;
      background: rgba(255,255,255,.7);
      color: var(--sl-ink-3, #6b92b8);
      font-size: 13px;
    }
    .dg-mobile-back {
      display: none;
    }
    @media (max-width: 680px), (max-height: 500px) {
      .dg-mode-switch,
      .dg-facet-row {
        display: flex;
        flex-wrap: nowrap !important;
        overflow-x: auto !important;
        overflow-y: hidden !important;
        -webkit-overflow-scrolling: touch;
        touch-action: pan-x;
        scrollbar-width: none;
        gap: 6px;
        padding-bottom: 2px;
        flex-shrink: 0;
        max-width: 100%;
      }
      .dg-mode-switch::-webkit-scrollbar,
      .dg-facet-row::-webkit-scrollbar {
        display: none;
      }
      .dg-mode-btn,
      .dg-pill,
      .dg-facet-label,
      .dg-divider-dot {
        flex: 0 0 auto;
        white-space: nowrap;
      }
      .dg-search-wrap {
        flex: 0 0 auto;
      }
    }
    @media (max-height: 500px) {
      #ui .modal > .paper.fida-dex-paper {
        max-height: calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 10px);
        padding: 6px 10px max(8px, env(safe-area-inset-bottom, 0px));
        border-radius: 16px;
      }
      #ui .modal > .paper.fida-dex-paper > .x {
        top: 6px;
        right: 8px;
        width: 32px;
        height: 32px;
        min-width: 32px;
        min-height: 32px;
      }
      .dg-banner {
        padding: 6px 42px 6px 10px;
        border-radius: 12px;
      }
      .dg-title-group h2 {
        font-size: 18px !important;
      }
      .dg-smart-pill {
        display: none;
      }
      .dg-facets {
        gap: 3px;
      }
      .dg-prog-pill { padding: 3px 8px; font-size: 11.5px; }
      .dg-mode-btn { padding: 4px 9px; }
      .dg-workspace, .dg-gallery-col, .dg-gallery {
        min-height: 55dvh;
      }
      .dg-wf-ctxbar { padding: 2px 0 4px; }
    }
    @media (max-height: 640px) {
      #ui .modal > .paper.fida-dex-paper {
        padding: 8px 12px max(10px, env(safe-area-inset-bottom, 0px));
      }
      .dg-banner { padding: 8px 46px 8px 11px; }
      .dg-title-group h2 { font-size: 19px !important; }
      .dg-workspace { min-height: 55dvh; }
    }
    @media (max-width: 640px) {
      #ui .modal > .paper.fida-dex-paper {
        display: flex;
        flex-direction: column;
        width: 100% !important;
        max-width: 100%;
        height: calc(100dvh - env(safe-area-inset-top, 0px) - 8px);
        max-height: calc(100dvh - env(safe-area-inset-top, 0px) - 8px);
        align-self: end;
        padding: 12px 12px max(18px, calc(12px + env(safe-area-inset-bottom, 0px)));
        border-radius: 22px 22px 0 0;
        overflow: hidden;
      }
      .dg-banner {
        border-radius: 18px;
        padding: 10px 50px 10px 12px;
      }
      .dg-title-group h2 {
        font-size: 19.5px !important;
      }
      .dg-prog-pill,
      .dg-mode-btn,
      .dg-smart-pill,
      .dg-pill,
      .dg-search {
        font-size: 12px;
      }
      .dg-smart-pill {
        margin-top: 7px;
        padding: 6px 10px;
      }
      .dg-search-row {
        display: flex;
        width: 100%;
      }
      .dg-search-wrap {
        margin-left: 0;
        width: 100%;
        max-width: none;
      }
      .dg-search {
        width: 100% !important;
        min-height: 32px;
        font-size: 13px;
      }
      .dg-workspace {
        gap: 10px;
        flex: 1 1 0;
        min-height: 0;
        overflow: hidden;
        align-items: stretch;
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: minmax(0, 1fr);
      }
      .dg-workspace:not(.mobile-focus) .dg-detail {
        display: none;
      }
      .dg-gallery-col {
        border-radius: 18px;
        padding: 8px;
        min-height: 0;
        max-height: none;
        height: auto;
        overflow: hidden;
        align-self: stretch;
        display: flex;
        flex-direction: column;
      }
      .dg-gallery-head {
        padding: 2px 4px 6px;
      }
      .dg-gallery {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        grid-auto-rows: minmax(118px, auto);
        gap: 8px;
        overflow-x: hidden;
        overflow-y: auto;
        padding: 0 1px 2px;
        max-height: none;
        min-height: 0;
        flex: 1 1 0;
        align-content: start;
        -webkit-overflow-scrolling: touch;
      }
      .dg-card {
        position: relative;
        overflow: hidden;
        box-sizing: border-box;
        isolation: isolate;
        min-height: 118px;
        min-width: 0;
        padding: 7px;
        border-radius: 14px;
      }
      .dg-card-art {
        height: 64px;
        pointer-events: none;
      }
      .dg-card-title {
        font-size: 12px;
        pointer-events: none;
      }
      .dg-card-sub {
        display: none;
        pointer-events: none;
      }
      .dg-detail {
        border-radius: 20px;
        padding: 13px;
        font-size: 14px;
        min-height: 0;
        max-height: none;
        overflow-x: hidden;
        overflow-y: auto;
      }
      .dg-mobile-back {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        align-self: flex-start;
        margin-bottom: 2px;
        border: 0;
        border-radius: 999px;
        padding: 6px 12px;
        background: var(--sl-accent-soft, #e3f0fb);
        color: var(--sl-accent, #2f6fae);
        font-size: 12.5px;
        font-weight: 700;
      }
      .dg-workspace.mobile-focus .dg-gallery-col {
        display: none;
      }
      .dg-workspace.mobile-focus .dg-detail {
        display: flex;
        min-height: 0;
        max-height: none;
        overflow-y: auto;
        animation: dgDetailIn .24s var(--sl-enter, cubic-bezier(.22,1,.36,1)) both;
      }
      .dg-hero-title-row h3 {
        font-size: 20px;
      }
      .dg-hydro-line,
      .dg-tip-box,
      .dg-bait-chip {
        font-size: 13px;
      }
    }
    @media (pointer: coarse) {
      #ui .fida-dex-paper .dg-mode-btn,
      #ui .fida-dex-paper .dg-pill,
      #ui .fida-dex-paper .dg-smart-chip,
      #ui .fida-dex-paper .dg-search,
      #ui .fida-dex-paper .dg-detail button,
      #ui .fida-dex-paper .dg-curios-pane button {
        min-height: 40px;
        min-width: 44px;
      }
    }
  `;
  document.head.appendChild(st);
}

export function createDexGuide(game, ui) {
  injectDexGuideStyles();

  const allEntries = Object.entries(SPECIES);
  const totalSpecies = allEntries.length;
  const spotMap = new Map(SPOTS.map((s) => [s.id, s]));
  // Spots that actually host fish in SPECIES.where
  const fishSpots = SPOTS.filter((s) => allEntries.some(([, sp]) => (sp.where[s.id] || 0) > 0));

  let state = {
    view: 'species',   // 'species' | 'curios'
    eco: 'all',
    spot: 'all',
    win: 'all',
    q: '',
    selectedId: 'crucian',
    selectedCurioId: 'shiba',
    petPreviewId: 'shiba',
    medalFilter: 'all', // 'all' | 'unlocked' | 'locked'
    mobileFocus: false,
    specimen3d: false
  };
  let activeDexTour = null;
  const phoneLayout = () => window.innerWidth <= 640;

  /* Lightweight offscreen 3D fish specimen viewer reusing the shared WebGLRenderer (zero extra context) */
  let specRT = null;
  let specScene = null;
  let specCam = null;
  let specPivot = null;
  let specFish = null;
  let specRaf = 0;
  let specPixBuf = null;
  let specImgData = null;
  let specCleanupDrag = null;
  let specBuildToken = 0;

  function stopSpecimenViewer() {
    specBuildToken++;
    if (specRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(specRaf);
      specRaf = 0;
    }
    if (specCleanupDrag) {
      specCleanupDrag();
      specCleanupDrag = null;
    }
    if (specFish) {
      if (specPivot) specPivot.remove(specFish.group);
      if (specFish.dispose) specFish.dispose();
      specFish = null;
    }
  }

  function ensureSpecimenRig() {
    if (specScene) return;
    specScene = new THREE.Scene();
    specScene.background = new THREE.Color(0xedf5fa);
    specCam = new THREE.PerspectiveCamera(32, 360 / 280, 0.035, 20);
    specPivot = new THREE.Group();
    specScene.add(specPivot);
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.82, 0.96, 0.11, 48),
      new THREE.MeshPhysicalMaterial({
        color: 0xf6fbff,
        roughness: 0.62,
        metalness: 0.02,
        clearcoat: 0.34,
        clearcoatRoughness: 0.16
      })
    );
    pedestal.position.y = -0.74;
    specScene.add(pedestal);
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.96, 48),
      new THREE.MeshBasicMaterial({
        color: 0x7d94a8,
        transparent: true,
        opacity: 0.16,
        depthWrite: false
      })
    );
    shadow.rotation.x = -Math.PI * 0.5;
    shadow.position.y = -0.682;
    specScene.add(shadow);
    const key = new THREE.DirectionalLight(0xfff1de, 2.55);
    key.position.set(2.1, 2.75, 2.85);
    specScene.add(key);
    const fill = new THREE.DirectionalLight(0xd7e9ff, 1.18);
    fill.position.set(-2.2, 0.85, 2.05);
    specScene.add(fill);
    const rim = new THREE.DirectionalLight(0x86d8ff, 1.28);
    rim.position.set(-1.45, 0.38, -2.85);
    specScene.add(rim);
    specScene.add(new THREE.HemisphereLight(0xf8fcff, 0x89a6bc, 0.98));
  }

  function mountSpecimen3D(artBox, sp, zh, customBuilder = null) {
    stopSpecimenViewer();
    const auxRenderer = getSharedAuxRenderer();
    const fallbackRenderer = game && game.engine && game.engine.renderer;
    const renderer = auxRenderer || fallbackRenderer;
    if (!renderer) return false;
    ensureSpecimenRig();

    const W = 360, H = 280;
    if (!auxRenderer && !specRT) {
      specRT = new THREE.WebGLRenderTarget(W, H, {
        depthBuffer: true,
        stencilBuffer: false
      });
      specPixBuf = new Uint8Array(W * H * 4);
    }

    const cvs = document.createElement('canvas');
    cvs.className = 'dg-specimen-canvas';
    cvs.width = W;
    cvs.height = H;
    artBox.prepend(cvs);
    const ctx2d = cvs.getContext('2d');
    if (!ctx2d) return false;

    let yaw = 0.42;
    let pitch = 0.12;
    let camDist = 1.65;
    let baseCamDist = camDist;
    let modelRadius = 0.4;
    let dragId = null;
    let lastX = 0, lastY = 0;
    let dragRafPending = false;
    let velYaw = 0;
    let lastDragTs = 0;
    let lastLoopTs = 0;
    const token = ++specBuildToken;

    const loaderWrap = elH('div', { class: 'dg-art-loader' });
    const bar = createCuteFishBar(loaderWrap, {
      mini: true,
      compact: true,
      variant: 'inline',
      progress: 0.18,
      creepCap: 0.92,
      creepRate: 3.2,
      title: customBuilder
        ? (zh ? '正在擦拭博物展台 · 唤醒 3D 奇物…' : 'Preparing 3D Curio Specimen…')
        : (zh ? '正在翻阅水墨鱼谱 · 唤醒 3D 鱼模…' : 'Waking 3D Fish Specimen…'),
      subtitle: '',
      kicker: ''
    });
    artBox.append(loaderWrap);

    const renderOnce = (nowMs) => {
      if (!specFish || !cvs.isConnected) return;
      const tSec = nowMs * 0.001;
      if (specFish.swim) specFish.swim(tSec, { speed: 0.38 });
      specPivot.rotation.set(pitch, yaw, 0);
      specCam.position.set(0, 0.02, camDist);
      specCam.near = THREE.MathUtils.clamp(camDist - modelRadius * 1.9, 0.018, Math.max(0.22, camDist * 0.74));
      specCam.far = Math.max(specCam.near + 4.5, camDist + modelRadius * 5.2);
      specCam.lookAt(0, 0, 0);
      specCam.updateProjectionMatrix();

      if (auxRenderer) {
        if (auxRenderer.domElement.width !== W || auxRenderer.domElement.height !== H) {
          auxRenderer.setSize(W, H, false);
        }
        auxRenderer.setClearColor(0xedf5fa, 1);
        auxRenderer.clear(true, true, false);
        auxRenderer.render(specScene, specCam);
        ctx2d.clearRect(0, 0, W, H);
        ctx2d.drawImage(auxRenderer.domElement, 0, 0, W, H);
        return;
      }

      if (!specImgData || specImgData.width !== W) {
        specImgData = ctx2d.createImageData(W, H);
      }
      const prevTarget = renderer.getRenderTarget();
      const prevAutoClear = renderer.autoClear;
      try {
        renderer.autoClear = true;
        renderer.setRenderTarget(specRT);
        renderer.clear(true, true, false);
        renderer.render(specScene, specCam);
        renderer.readRenderTargetPixels(specRT, 0, 0, W, H, specPixBuf);
      } finally {
        renderer.setRenderTarget(prevTarget);
        renderer.autoClear = prevAutoClear;
      }

      const dst = specImgData.data;
      const rowStride = W * 4;
      for (let y = 0; y < H; y++) {
        const srcOff = (H - 1 - y) * rowStride;
        const dstOff = y * rowStride;
        dst.set(specPixBuf.subarray(srcOff, srcOff + rowStride), dstOff);
      }
      ctx2d.putImageData(specImgData, 0, 0);
    };

    const scheduleDragRender = () => {
      if (dragRafPending) return;
      dragRafPending = true;
      requestAnimationFrame((ts) => {
        dragRafPending = false;
        if (token === specBuildToken && cvs.isConnected) renderOnce(ts);
      });
    };

    const onDown = (e) => {
      dragId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      lastDragTs = Number.isFinite(e.timeStamp) ? e.timeStamp : performance.now();
      velYaw = 0;
      if (cvs.setPointerCapture) {
        try { cvs.setPointerCapture(dragId); } catch (_) {}
      }
    };
    const onMove = (e) => {
      if (dragId == null || e.pointerId !== dragId) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      const nextYaw = dx * 0.013;
      const nextPitch = dy * 0.009;
      yaw += nextYaw;
      pitch = Math.max(-0.55, Math.min(0.55, pitch + nextPitch));
      lastX = e.clientX;
      lastY = e.clientY;
      const stamp = Number.isFinite(e.timeStamp) ? e.timeStamp : performance.now();
      const dt = Math.max(0.008, (stamp - (lastDragTs || stamp)) * 0.001);
      lastDragTs = stamp;
      velYaw = THREE.MathUtils.lerp(velYaw, nextYaw / dt, 0.42);
      scheduleDragRender();
    };
    const onUp = (e) => {
      if (dragId != null && e.pointerId === dragId) {
        try { if (cvs.releasePointerCapture) cvs.releasePointerCapture(dragId); } catch (_) {}
        dragId = null;
      }
    };
    const onWheel = (e) => {
      if (!specFish) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = THREE.MathUtils.clamp(e.deltaY, -160, 160);
      const nextDist = camDist * (1 + delta * 0.00105);
      camDist = THREE.MathUtils.clamp(nextDist, baseCamDist * 0.72, baseCamDist * 1.48);
      scheduleDragRender();
    };
    const onReset = () => {
      if (!specFish) return;
      yaw = 0.42;
      pitch = 0.12;
      camDist = baseCamDist;
      velYaw = 0;
      scheduleDragRender();
    };
    cvs.addEventListener('pointerdown', onDown);
    cvs.addEventListener('wheel', onWheel, { passive: false });
    cvs.addEventListener('dblclick', onReset);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    specCleanupDrag = () => {
      cvs.removeEventListener('pointerdown', onDown);
      cvs.removeEventListener('wheel', onWheel);
      cvs.removeEventListener('dblclick', onReset);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    setTimeout(() => {
      if (token !== specBuildToken || !cvs.isConnected) {
        bar.destroy();
        loaderWrap.remove();
        return;
      }
      try {
        const built = customBuilder
          ? customBuilder()
          : buildFish((sp && sp.look) || 'crucian', { detail: (profile?.settings?.quality === 'low' ? 0.65 : 1.0) });
        specFish = built;
        if (!customBuilder) {
          built.group.position.set(0, 0, 0);
          built.group.rotation.set(0, Math.PI * 0.5, 0);
        }
        specPivot.add(built.group);
        built.group.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(built.group);
        const sz = box.getSize(new THREE.Vector3());
        const ctr = box.getCenter(new THREE.Vector3());
        built.group.position.sub(ctr);
        const maxSpan = Math.max(0.16, sz.x, sz.y * 1.35, sz.z);
        modelRadius = Math.max(0.22, sz.length() * 0.34, maxSpan * 0.52);
        baseCamDist = Math.max(0.42, maxSpan * 1.62);
        camDist = baseCamDist;
        velYaw = 0;
        renderOnce(performance.now());
      } catch (err) {
        console.warn('dex 3d specimen failed:', err);
      }

      const settleMs = isFastProbeMode() ? 0 : 210;
      setTimeout(() => {
        if (token !== specBuildToken) {
          bar.destroy();
          loaderWrap.remove();
          return;
        }
        bar.finish().then(() => {
          loaderWrap.classList.add('is-out');
          setTimeout(() => {
            bar.destroy();
            loaderWrap.remove();
          }, 160);
        });
      }, settleMs);

      const loop = (ts) => {
        if (token !== specBuildToken || !cvs.isConnected) return;
        const dt = lastLoopTs ? Math.max(0.001, Math.min(0.05, (ts - lastLoopTs) * 0.001)) : (1 / 60);
        lastLoopTs = ts;
        if (dragId == null) {
          if (Math.abs(velYaw) > 0.002) {
            yaw += velYaw * dt;
            velYaw *= Math.exp(-dt * 5.2);
            if (Math.abs(velYaw) < 0.002) velYaw = 0;
          } else {
            yaw += 0.49 * dt;
          }
          renderOnce(ts);
        }
        specRaf = requestAnimationFrame(loop);
      };
      specRaf = requestAnimationFrame(loop);
    }, 16);

    return true;
  }

  function buildCurio3DSpecimen(curioId, petId) {
    const disposeNonSharedMats = (root) => {
      const disposed = new Set();
      root.traverse((o) => {
        if (o.isMesh) {
          if (o.geometry && !o.geometry.userData?.shared && o.geometry.dispose && !disposed.has(o.geometry)) {
            disposed.add(o.geometry);
            o.geometry.dispose();
          }
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const mt of mats) {
            if (mt && !mt.userData?.shared && mt.dispose && !disposed.has(mt)) {
              disposed.add(mt);
              mt.dispose();
            }
          }
        }
      });
    };

    if (curioId === 'shiba') {
      const wrap = new THREE.Group();
      const shiba = buildShiba(petId || getActivePetId());
      wrap.add(shiba.group);
      // Orange-and-white lifebuoy ring around offshore Shiba
      const ringGeo = new THREE.TorusGeometry(0.22, 0.055, 14, 28);
      const ringMat = new THREE.MeshStandardMaterial({ color: 0xeb6434, roughness: 0.42 });
      const buoy = new THREE.Mesh(ringGeo, ringMat);
      buoy.rotation.x = Math.PI / 2;
      buoy.position.set(0, 0.19, 0.01);
      wrap.add(buoy);
      for (let i = 0; i < 4; i++) {
        const band = new THREE.Mesh(
          new THREE.TorusGeometry(0.22, 0.058, 12, 8, Math.PI * 0.16),
          new THREE.MeshStandardMaterial({ color: 0xfbf8f2, roughness: 0.45 })
        );
        band.rotation.x = Math.PI / 2;
        band.rotation.z = i * (Math.PI / 2);
        band.position.copy(buoy.position);
        wrap.add(band);
      }
      wrap.rotation.y = -0.35;
      return {
        group: wrap,
        swim: (tSec) => { shiba.animate(tSec); },
        dispose: () => {
          wrap.remove(shiba.group);
          disposeNonSharedMats(shiba.group);
          disposeNonSharedMats(wrap);
        }
      };
    }

    if (curioId === 'lurker') {
      const built = buildFish('giant', { detail: (profile?.settings?.quality === 'low' ? 0.65 : 1.0) });
      built.group.rotation.set(0, Math.PI * 0.5, 0);
      built.group.traverse((o) => {
        if (o.isMesh && o.material && o.material.color) {
          o.material = o.material.clone();
          o.material.color.setHex(0x182b36);
          if (o.material.emissive) o.material.emissive.setHex(0x0a2229);
        }
      });
      return built;
    }

    const wrap = new THREE.Group();
    const junkGrp = buildJunk(curioId);
    wrap.add(junkGrp);
    return {
      group: wrap,
      swim: (tSec) => {
        junkGrp.position.y = Math.sin(tSec * 2.1) * 0.012;
      },
      dispose: () => {
        disposeNonSharedMats(junkGrp);
      }
    };
  }

  function currentSwimRecommendation(zh, onPickSpecies) {
    const curSpotId = (game && game.spotDef && game.spotDef.id) || profile.lastSpot || 'reservoir';
    const curSpot = spotMap.get(curSpotId) || spotMap.get('reservoir') || SPOTS[1];
    const effectiveSpotId = allEntries.some(([, s]) => (s.where[curSpotId] || 0) > 0) ? curSpotId : 'reservoir';
    const timeKey = (game && game.timeName) || curSpot.time || 'morning';
    const weatherKey = (game && game.weatherName) || curSpot.weather || 'clear';
    const season = (profile.settings && profile.settings.season) || 'spring';
    const hour = (game && Number.isFinite(game.hour)) ? game.hour : 8.5;
    const sunElev = (timeKey === 'dawn' || timeKey === 'dusk' || timeKey === 'golden') ? 6 : (timeKey === 'night' ? -18 : 42);

    const cond = conditions({
      spotId: effectiveSpotId,
      modes: curSpot.modes || ['tai'],
      season,
      weather: weatherKey,
      hour,
      sunElev,
      bottom: effectiveSpotId === 'harbor' ? 60 : 3.5
    });

    const topPicks = (cond && cond.top && cond.top.length)
      ? cond.top.slice(0, 3)
      : allEntries
          .filter(([, s]) => (s.where[effectiveSpotId] || 0) > 0 && !s.boss)
          .sort((a, b) => (b[1].where[effectiveSpotId] || 0) - (a[1].where[effectiveSpotId] || 0))
          .slice(0, 3)
          .map(([id, s]) => ({ id, zh: s.zh, en: s.en }));

    const spotLabel = zh ? curSpot.zh : curSpot.en;
    const tPair = TIME_LABELS[timeKey] || TIME_LABELS.morning;
    const wPair = WEATHER_LABELS[weatherKey] || WEATHER_LABELS.clear;
    const condLabel = zh ? `${spotLabel} · ${tPair[0]} · ${wPair[0]}` : `${spotLabel} · ${tPair[1]} · ${wPair[1]}`;

    return elH('div', { class: 'dg-smart-pill' },
      elH('span', {}, zh ? `💡 ${condLabel} · 当下好口：` : `💡 ${condLabel} · Biting now:`),
      ...topPicks.map((item) => {
        const sp = SPECIES[item.id];
        return elH('button', {
          type: 'button',
          class: 'dg-smart-chip',
          onclick: (e) => {
            springPop(e.currentTarget, 0.92, 1.06);
            onPickSpecies(item.id);
          }
        }, '🎯 ', zh ? sp.zh : sp.en);
      }),
      elH('span', { class: 'dg-smart-sub' },
        curSpotId === 'neighbor'
          ? (zh ? '（当前为偷鱼塘，以上为野水库高口鱼种 · 点鱼名秒看配饵攻略）' : '(Click any target chip to inspect rig & bait guide)')
          : (zh ? '（点卡片或鱼名秒看配饵建议）' : '(Click any card or chip for bait & rig guide)')
      )
    );
  }

  function speciesSearchHay(id, sp) {
    const parts = [id, sp.zh || '', sp.en || '', sp.look || '', sp.domain || '', sp.tipZh || '', sp.tipEn || ''];
    const biome = speciesBiome(id, sp);
    const eco = ECO_CATS.find((c) => c.id === biome);
    if (eco) parts.push(eco.zh, eco.en, eco.id);
    if (biome === 'ocean') parts.push('远海', '大洋', 'pelagic', 'open sea', 'reef', 'offshore');
    for (const [sid, w] of Object.entries(sp.where || {})) {
      if (!(Number(w) > 0)) continue;
      parts.push(sid);
      const sdef = spotMap.get(sid);
      if (sdef) parts.push(sdef.zh || '', sdef.en || '');
    }
    for (const [bid, w] of Object.entries(sp.bait || {})) {
      if (!(Number(w) > 0)) continue;
      parts.push(bid);
      const meta = BAIT_META[bid];
      if (meta) parts.push(meta.zh, meta.en);
    }
    for (const [lid, w] of Object.entries(sp.lure || {})) {
      if (!(Number(w) > 0)) continue;
      parts.push(lid);
      const meta = LURE_META[lid];
      if (meta) parts.push(meta.zh, meta.en);
    }
    for (const [fid, w] of Object.entries(sp.fly || {})) {
      if (!(Number(w) > 0)) continue;
      parts.push(fid);
      const meta = FLY_META[fid];
      if (meta) parts.push(meta.zh, meta.en);
    }
    if (sp.ice && Object.keys(sp.ice).length) parts.push('冰钓', 'ice', 'jig');
    if (sp.bait && Object.keys(sp.bait).length) parts.push('台钓', '口钓', 'float', '饵');
    if (sp.lure && Object.keys(sp.lure).length) parts.push('路亚', '拟饵', 'lure');
    if (sp.fly && Object.keys(sp.fly).length) parts.push('飞蝇钓', 'fly');
    const rar = RARITY[sp.rarity] || RARITY[0];
    if (rar) parts.push(rar.zh, rar.en);
    parts.push('轻口', '黑漂', '顿口', '顶漂');
    return parts.join(' ').toLowerCase();
  }

  function searchRank(id, sp, q) {
    const needle = String(q || '').trim().toLowerCase();
    if (!needle) return 9;
    const zh = String(sp.zh || '').toLowerCase();
    const en = String(sp.en || '').toLowerCase();
    const idl = String(id || '').toLowerCase();
    if (zh === needle || en === needle || idl === needle) return 0;
    if (zh.startsWith(needle) || en.startsWith(needle) || idl.startsWith(needle)) return 1;
    if (zh.includes(needle) || en.includes(needle) || idl.includes(needle)) return 2;
    return 3;
  }

  function matchesFilters(id, sp, overrides = {}) {
    const eco = overrides.eco !== undefined ? overrides.eco : state.eco;
    const spot = overrides.spot !== undefined ? overrides.spot : state.spot;
    const win = overrides.win !== undefined ? overrides.win : state.win;
    const q = (overrides.q !== undefined ? overrides.q : state.q).trim().toLowerCase();

    if (q) {
      return speciesSearchHay(id, sp).includes(q);
    }

    if (eco === 'locked') {
      if (profile.dex && profile.dex[id]) return false;
    } else if (eco !== 'all') {
      if (speciesBiome(id, sp) !== eco) return false;
    }

    if (spot !== 'all') {
      if (!((sp.where && sp.where[spot]) > 0)) return false;
    }

    if (win !== 'all') {
      if (!speciesWindows(id, sp).includes(win)) return false;
    }

    return true;
  }

  function open(initialOpts = null) {
    injectDexGuideStyles();
    if (typeof initialOpts === 'string' && SPECIES[initialOpts]) {
      state.selectedId = initialOpts;
      state.view = 'species';
    } else if (initialOpts && typeof initialOpts === 'object') {
      if (initialOpts.speciesId && SPECIES[initialOpts.speciesId]) state.selectedId = initialOpts.speciesId;
      if (initialOpts.spot) state.spot = initialOpts.spot;
      if (initialOpts.eco) state.eco = initialOpts.eco;
    } else {
      // Auto-locate to the player's current fishing spot when opened in-swim (with 1-click "全部水域" pill right beside it!)
      const activeSwimSpot = (!isFastProbeMode() && game && game.view === 'swim' && game.spotDef && game.spotDef.id && game.spotDef.id !== 'neighbor' && SPOTS[game.spotDef.id])
        ? game.spotDef.id
        : null;
      if (activeSwimSpot) {
        state.view = 'species';
        state.eco = 'all';
        state.spot = activeSwimSpot;
        state.win = 'all';
        state.q = '';
        if (!SPECIES[state.selectedId] || !((SPECIES[state.selectedId].where && SPECIES[state.selectedId].where[activeSwimSpot]) > 0)) {
          const firstHere = allEntries.find(([, s]) => (s.where[activeSwimSpot] || 0) > 0);
          if (firstHere) state.selectedId = firstHere[0];
        }
      } else {
        const curSpotId = (game && game.spotDef && game.spotDef.id) || profile.lastSpot || 'reservoir';
        if (!SPECIES[state.selectedId]) {
          const firstHere = allEntries.find(([, s]) => (s.where[curSpotId] || 0) > 0);
          state.selectedId = firstHere ? firstHere[0] : 'crucian';
        }
      }
    }

    ui.modal((paper, closeDex) => {
      state.mobileFocus = false;
      paper.id = 'dex';
      paper.classList.add('fida-dex-paper');
      const zh = zhNow();

      const bannerBg = elH('div', { class: 'dg-banner-bg' });
      const progHolder = elH('span', { class: 'dg-prog-pill' });
      const modeSwitchHolder = elH('div', { class: 'dg-mode-switch' });
      const smartHolder = elH('div');

      const banner = elH('div', { class: 'dg-banner' },
        bannerBg,
        elH('div', { class: 'dg-banner-top' },
          elH('div', { class: 'dg-title-group' },
            elH('h2', {}, zh ? '📖 垂钓博物志 · 实战寻鱼图鉴' : '📖 Naturalist Field Guide & Dex'),
            progHolder
          ),
          modeSwitchHolder
        ),
        smartHolder
      );

      const facetsEl = elH('div', { class: 'dg-facets' });
      const bodyHost = elH('div', { style: { display: 'contents' } });

      const wfDexBar = elH('div', { class: 'fida-wf-ctxbar dg-wf-ctxbar' },
        elH('button', { type: 'button', class: 'fida-wf-ctx', 'data-wf-jump': 'spots', onclick: () => ui.jumpTo && ui.jumpTo('spots') }, zh ? '📍 选钓场' : '📍 Pick swim'),
        elH('button', { type: 'button', class: 'fida-wf-ctx', 'data-wf-jump': 'armory', onclick: () => ui.jumpTo && ui.jumpTo('armory') }, zh ? '🧰 配渔具拟饵' : '🧰 Rig tackle'),
        elH('button', { type: 'button', class: 'fida-wf-ctx', 'data-wf-jump': 'aquarium', onclick: () => ui.jumpTo && ui.jumpTo('aquarium') }, zh ? '🏡 看鱼池活体' : '🏡 Live pond'),
        elH('button', { type: 'button', class: 'fida-wf-ctx', 'data-wf-jump': 'pets', onclick: () => ui.jumpTo && ui.jumpTo('pets') }, zh ? '🐾 陪钓萌宠' : '🐾 Shore pet')
      );
      paper.append(banner, wfDexBar, facetsEl, bodyHost);

      const jumpToSpecies = (spId) => {
        if (!SPECIES[spId]) return;
        state.view = 'species';
        state.selectedId = spId;
        state.mobileFocus = phoneLayout();
        if (!matchesFilters(spId, SPECIES[spId])) {
          state.eco = 'all';
          state.spot = 'all';
          state.win = 'all';
          state.q = '';
        }
        renderAll(true);
      };

      smartHolder.append(currentSwimRecommendation(zh, jumpToSpecies));

      const ecoRow = elH('div', { class: 'dg-facet-row' });
      const spotWinRow = elH('div', { class: 'dg-facet-row' });
      const searchClear = elH('button', {
        type: 'button',
        id: 'dex-search-clear-slimshi',
        class: 'dg-search-clear',
        'aria-label': zh ? '清空搜索' : 'Clear search',
        hidden: !String(state.q || '').trim(),
        onclick: () => {
          state.q = '';
          state.eco = 'all';
          state.spot = 'all';
          state.win = 'all';
          searchInput.value = '';
          searchClear.hidden = true;
          renderAll(false);
        }
      }, '×');
      const searchInput = elH('input', {
        type: 'search',
        id: 'dex-search-slimshi',
        class: 'dg-search',
        value: state.q,
        autocomplete: 'off',
        spellcheck: 'false',
        enterkeyhint: 'search',
        placeholder: zh ? '🔍 搜鱼名 / 钓场 / 钓法 / 推荐饵…' : '🔍 Search fish / swim / method / bait…',
        'aria-label': zh ? '搜索图鉴' : 'Search dex',
        oninput: (e) => {
          state.q = e.currentTarget.value || '';
          searchClear.hidden = !String(state.q).trim();
          renderAll(false);
        }
      });
      const searchWrap = elH('div', { class: 'dg-search-wrap' },
        elH('span', { class: 'dg-search-ic', 'aria-hidden': 'true' }, '🔍'),
        searchInput,
        searchClear
      );
      const searchRow = elH('div', { class: 'dg-search-row' });
      searchRow.append(searchWrap);

      facetsEl.append(ecoRow, spotWinRow, searchRow);

      const galleryHead = elH('div', { class: 'dg-gallery-head' });
      const galleryGrid = elH('div', { class: 'dg-gallery' });
      const galleryCol = elH('div', { class: 'dg-gallery-col' }, galleryHead, galleryGrid);
      const detailCol = elH('div', { class: 'dg-detail' });
      const workspace = elH('div', { class: 'dg-workspace' }, galleryCol, detailCol);
      const curiosPane = elH('div', { class: 'dg-curios-pane' });

      function startDexTour() {
        if (activeDexTour && activeDexTour.active) {
          activeDexTour.end(false);
          return;
        }
        activeDexTour = createSlimTour({
          scopeEl: paper,
          zh: () => zhNow(),
          storageKey: 'fida_tour_dex_slimshi',
          steps: [
            {
              sel: '.dg-smart-pill',
              before: () => {
                if (state.view !== 'species') {
                  state.view = 'species';
                  renderAll(false);
                }
              },
              title: () => (zhNow() ? '天时水文好口速荐' : 'Live Swim & Bite Forecast'),
              body: () => (zhNow()
                ? '实时结合当前钓场、时辰与天气，推算当下开口最旺的目标鱼；点击鱼名胶囊即可一键定位配饵攻略。'
                : 'Combines your current swim, hour, and weather to highlight actively biting species — click any chip to jump straight to its rig guide.')
            },
            {
              sel: '.dg-facets',
              title: () => (zhNow() ? '多维生态与黄金窗口筛选' : 'Multi-Facet Biome & Window Filters'),
              body: () => (zhNow()
                ? '按水域生态、出没钓场、晨昏/微雨/夜钓窗口或鱼名交叉检索，胶囊计数实时反映筛选结果。'
                : 'Filter across ecological biomes, fishing spots, prime feeding windows, or search keywords with live species counts.')
            },
            {
              sel: '.dg-detail .dg-hero',
              title: () => (zhNow() ? '3D 鱼模展台与实战攻略' : '3D Specimen Studio & Rig Guide'),
              body: () => (zhNow()
                ? '检阅个人最佳体长体重纪录，切换可拖拽旋转的 3D 鱼模，并支持一键前往最佳钓场与查看名菜食补。'
                : 'Inspect personal-best records, toggle the interactive 3D fish model, and jump directly to the top swim.')
            },
            {
              sel: '.dg-curios-summary',
              before: () => {
                if (state.view !== 'curios') {
                  state.view = 'curios';
                  renderAll(false);
                }
              },
              title: () => (zhNow() ? '奇物博物柜与成就勋章' : 'Curios Cabinet & Medal Hall'),
              body: () => (zhNow()
                ? '追踪全部垂钓勋章实时进度，点击任意水底奇物或远海旺柴还可在 3D 博物展台中旋转赏玩并直达打捞水域！'
                : 'Track live progress across all angling medals, inspect 3D underwater curios, and jump right to their discovery waters.')
            }
          ]
        });
        activeDexTour.start(0);
      }

      function updateBannerHeader() {
        const loggedCount = allEntries.filter(([id]) => !!(profile.dex && profile.dex[id])).length;
        const pct = Math.round((loggedCount / totalSpecies) * 100);
        const hUrl = state.view === 'curios'
          ? (optionalCustomUrl('dex_curios_medal_cabinet_header') || dexHeaderUrl('naturalist') || DEX_HEADER_NATURALIST_URL)
          : (state.eco === 'ocean' ? dexHeaderUrl('salt') : (dexHeaderUrl('naturalist') || DEX_HEADER_NATURALIST_URL));
        bannerBg.style.backgroundImage = hUrl ? `url("${hUrl}")` : 'none';

        progHolder.innerHTML = '';
        progHolder.append(
          elH('i', { class: 'sl-jade-dot sm', 'aria-hidden': 'true' }),
          elH('span', {}, zh ? `已收录 ${loggedCount} / ${totalSpecies} 种` : `Logged ${loggedCount} / ${totalSpecies}`),
          elH('span', { class: 'dg-prog-track', style: `--dg-pct:${pct}%` },
            elH('i', { class: 'dg-prog-fill', style: `--dg-pct:${pct}%` })
          ),
          elH('span', { style: { color: 'var(--sl-accent, #2f6fae)' } }, `${pct}%`)
        );

        const achGot = ACHIEVEMENTS.filter((a) => !!(profile.achievements && profile.achievements[a.id])).length;
        modeSwitchHolder.innerHTML = '';
        const spBtn = elH('button', {
          type: 'button',
          class: `dg-mode-btn ${state.view === 'species' ? 'on' : ''}`,
          onclick: (e) => {
            springPop(e.currentTarget, 0.94, 1.04);
            state.view = 'species';
            renderAll(false);
          }
        }, zh ? `🐟 物种攻略 (${loggedCount}/${totalSpecies})` : `🐟 Species (${loggedCount}/${totalSpecies})`);

        const cuBtn = elH('button', {
          type: 'button',
          class: `dg-mode-btn ${state.view === 'curios' ? 'on' : ''}`,
          onclick: (e) => {
            springPop(e.currentTarget, 0.94, 1.04);
            state.view = 'curios';
            renderAll(false);
          }
        }, zh ? `🎖️ 奇物与勋章 (${achGot}/${ACHIEVEMENTS.length})` : `🎖️ Badges (${achGot}/${ACHIEVEMENTS.length})`);

        const tourBtn = elH('button', {
          type: 'button',
          class: 'dg-mode-btn dg-tour-btn',
          onclick: (e) => {
            springPop(e.currentTarget, 0.94, 1.04);
            startDexTour();
          }
        }, zh ? '📖 导览' : '📖 Tour');

        modeSwitchHolder.append(spBtn, cuBtn, tourBtn);
      }

      function renderFacetBars() {
        ecoRow.innerHTML = '';
        ecoRow.append(elH('span', { class: 'dg-facet-label' }, zh ? '生态大类' : 'Biome'));
        for (const cat of ECO_CATS) {
          const cnt = allEntries.filter(([id, sp]) => matchesFilters(id, sp, { eco: cat.id })).length;
          const on = state.eco === cat.id;
          const btn = elH('button', {
            type: 'button',
            class: `dg-pill ${on ? 'on' : ''} ${cnt === 0 ? 'zero' : ''}`,
            onclick: (e) => {
              springPop(e.currentTarget, 0.93, 1.05);
              state.eco = on && cat.id !== 'all' ? 'all' : cat.id;
              renderAll(false);
            }
          }, `${cat.icon} ${zh ? cat.zh : cat.en}`, elH('i', { class: 'dg-cnt' }, cnt));
          ecoRow.append(btn);
        }
        searchRow.style.display = 'flex';
        if (searchWrap.parentElement !== searchRow) searchRow.append(searchWrap);

        spotWinRow.innerHTML = '';
        spotWinRow.append(elH('span', { class: 'dg-facet-label' }, zh ? '钓场分布' : 'Spot'));

        const allSpotCnt = allEntries.filter(([id, sp]) => matchesFilters(id, sp, { spot: 'all' })).length;
        spotWinRow.append(elH('button', {
          type: 'button',
          class: `dg-pill spot-pill ${state.spot === 'all' ? 'on' : ''}`,
          onclick: (e) => {
            springPop(e.currentTarget, 0.93, 1.05);
            state.spot = 'all';
            renderAll(false);
          }
        }, zh ? '全部钓场' : 'All Swims', elH('i', { class: 'dg-cnt' }, allSpotCnt)));

        for (const s of fishSpots) {
          const cnt = allEntries.filter(([id, sp]) => matchesFilters(id, sp, { spot: s.id })).length;
          const on = state.spot === s.id;
          spotWinRow.append(elH('button', {
            type: 'button',
            class: `dg-pill spot-pill ${on ? 'on' : ''} ${cnt === 0 ? 'zero' : ''}`,
            onclick: (e) => {
              springPop(e.currentTarget, 0.93, 1.05);
              state.spot = on ? 'all' : s.id;
              renderAll(false);
            }
          }, zh ? s.zh : s.en, elH('i', { class: 'dg-cnt' }, cnt)));
        }

        spotWinRow.append(elH('span', { class: 'dg-divider-dot' }));
        spotWinRow.append(elH('span', { class: 'dg-facet-label' }, zh ? '天时窗口' : 'Window'));

        for (const w of TIME_WINDOWS) {
          const cnt = allEntries.filter(([id, sp]) => matchesFilters(id, sp, { win: w.id })).length;
          const on = state.win === w.id;
          spotWinRow.append(elH('button', {
            type: 'button',
            class: `dg-pill win-pill ${on ? 'on' : ''} ${cnt === 0 ? 'zero' : ''}`,
            onclick: (e) => {
              springPop(e.currentTarget, 0.93, 1.05);
              state.win = on && w.id !== 'all' ? 'all' : w.id;
              renderAll(false);
            }
          }, w.id === 'all' ? (zh ? '全部' : 'All') : `${w.icon} ${zh ? w.zh : w.en}`, elH('i', { class: 'dg-cnt' }, cnt)));
        }
      }

      function renderDetail(id) {
        const sp = SPECIES[id] || SPECIES.crucian;
        const d = profile.dex && profile.dex[id];
        const unlocked = !!d;
        const artUrl = customSpeciesCardUrl(id);
        const rar = RARITY[sp.rarity] || RARITY[0];
        const rarTone = RARITY_TONES[sp.rarity] || 'slate';
        const biome = speciesBiome(id, sp);
        const biomeDef = ECO_CATS.find((c) => c.id === biome) || ECO_CATS[1];

        detailCol.innerHTML = '';
        detailCol.setAttribute('data-species-id', id);
        // Re-trigger gentle entrance animation
        detailCol.style.animation = 'none';
        void detailCol.offsetWidth;
        detailCol.style.animation = '';

        const pbCm = unlocked ? estimatePbCm(sp, d.best) : null;
        const maxKg = maxWeightKg(sp);
        const isKingSpecies = Boolean(sp.boss || (sp.rarity || 0) >= 4);
        const hasKingRecord = Boolean(unlocked && ((d.bestQ || 0) >= 88 || (d.best > 0 && d.best >= maxKg * 0.80 && (sp.rarity || 0) >= 3)));
        const showKingCrest = isKingSpecies || hasKingRecord;

        // 1) Hero Illustration / Interactive 3D Specimen Viewer + PB Trio
        stopSpecimenViewer();
        const artImg = (!state.specimen3d && artUrl) ? elH('img', {
          src: artUrl,
          alt: zh ? sp.zh : sp.en,
          onerror: (e) => { e.currentTarget.style.display = 'none'; }
        }) : null;

        const artBox = elH('div', { class: `dg-hero-art ${unlocked ? '' : 'locked'}` },
          artImg,
          showKingCrest && RARE_FISH_KING_CREST_URL && elH('img', {
            class: 'dg-hero-king-crest',
            src: RARE_FISH_KING_CREST_URL,
            alt: '',
            onerror: (e) => { e.currentTarget.remove(); }
          }),
          elH('span', { class: 'dg-hero-stamp' },
            state.specimen3d
              ? (zh ? '🐟 拖拽旋转 3D 鱼模' : '🐟 Drag to Orbit 3D')
              : (unlocked
                  ? (zh ? '✨ 已点亮博物插画' : '✨ Illustrated')
                  : (zh ? '🖌️ 水墨剪影 · 首钓点亮' : '🖌️ Silhouette · Catch to Reveal'))
          )
        );

        if (state.specimen3d) {
          mountSpecimen3D(artBox, sp, zh);
        } else if (artImg && !artImg.complete && !isFastProbeMode()) {
          const imgLoader = elH('div', { class: 'dg-art-loader' });
          const imgBar = createCuteFishBar(imgLoader, {
            mini: true,
            compact: true,
            variant: 'inline',
            progress: 0.22,
            creepCap: 0.92,
            creepRate: 2.8,
            title: zh ? '正在展开水墨鱼拓…' : 'Unfolding Fish Scroll…',
            subtitle: '',
            kicker: ''
          });
          artBox.append(imgLoader);
          let imgSettled = false;
          const finishImgBar = () => {
            if (imgSettled) return;
            imgSettled = true;
            imgBar.finish().then(() => {
              imgLoader.classList.add('is-out');
              setTimeout(() => {
                imgBar.destroy();
                imgLoader.remove();
              }, 150);
            });
          };
          artImg.addEventListener('load', finishImgBar, { once: true });
          artImg.addEventListener('error', finishImgBar, { once: true });
          setTimeout(finishImgBar, 650);
        }

        const specToggleBtn = (game && game.engine && game.engine.renderer) ? elH('span', { class: 'tiny-ok', style: { display: 'inline-flex' } },
          elH('button', {
            type: 'button',
            class: `dg-go-mini dg-3d-toggle ${state.specimen3d ? 'on' : ''}`,
            onclick: (e) => {
              springPop(e.currentTarget, 0.92, 1.06);
              state.specimen3d = !state.specimen3d;
              renderDetail(id);
            }
          }, state.specimen3d
            ? (zh ? '🖼️ 切回画卷' : '🖼️ 2D Scroll')
            : (zh ? '🐟 3D 鱼模' : '🐟 3D Model'))
        ) : null;

        const devBtn = isDev ? elH('button', {
          type: 'button',
          class: 'dg-go-mini',
          onclick: (e) => {
            springPop(e.currentTarget, 0.92, 1.06);
            profile.devTarget = { id, len: Math.round((sp.len[0] + sp.len[1]) / 2) };
            save();
            if (ui.toast) ui.toast(zh ? `🎯 已锁定下一竿必咬：${sp.zh}` : `🎯 Next bite locked: ${sp.en}`);
          }
        }, zh ? '🎯 设为下一口必咬' : '🎯 Dev Next Bite') : null;

        const hero = elH('div', { class: 'dg-hero' },
          artBox,
          elH('div', { class: 'dg-hero-info' },
            elH('div', {},
              elH('div', { class: 'dg-hero-title-row' },
                elH('h3', {}, zh ? sp.zh : sp.en),
                elH('span', { class: 'dg-hero-en' }, zh ? sp.en : sp.zh),
                specToggleBtn,
                devBtn
              ),
              elH('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '6px' } },
                elH('span', { class: `dg-tag ${rarTone}` }, `✦ ${zh ? rar.zh : rar.en}`),
                elH('span', { class: 'dg-tag slate' }, `${biomeDef.icon} ${zh ? biomeDef.zh : biomeDef.en}`),
                elH('span', { class: 'dg-tag mint' }, `📏 ${sp.len[0]}–${sp.len[1]} cm`),
                sp.boss && elH('span', { class: 'dg-tag gold' }, zh ? '👑 镇塘鱼王 Boss' : '👑 Pond Leviathan'),
                showKingCrest && RARE_FISH_KING_CREST_URL && elH('span', { class: 'dg-king-tag' },
                  elH('img', { src: RARE_FISH_KING_CREST_URL, alt: '', onerror: (e) => { e.currentTarget.remove(); } }),
                  hasKingRecord
                    ? (zh ? '鱼王纪录 · 御印加冕' : 'King Record Crowned')
                    : (zh ? '传世鱼王名录' : 'Legendary Fish King')
                )
              )
            ),
            elH('div', { class: 'dg-pb-grid' },
              elH('div', { class: 'dg-pb-box' },
                elH('span', {}, zh ? '🏆 个人最佳重量' : '🏆 Personal Best'),
                elH('b', {}, unlocked && d.best > 0 ? `${Number(d.best).toFixed(2)} kg` : (zh ? `极品约 ${maxKg >= 10 ? maxKg.toFixed(0) : maxKg.toFixed(2)}kg` : `Max ~${maxKg.toFixed(1)}kg`))
              ),
              elH('div', { class: 'dg-pb-box' },
                elH('span', {}, zh ? '📐 最佳体长 / 评分' : '📐 Best Length / Q'),
                elH('b', {}, unlocked && pbCm ? `${pbCm.toFixed(1)} cm · Q${d.bestQ || '—'}` : `${sp.len[0]}–${sp.len[1]} cm`)
              ),
              elH('div', { class: 'dg-pb-box' },
                elH('span', {}, zh ? '🎣 累计捕获尾数' : '🎣 Total Landed'),
                elH('b', {}, unlocked ? (zh ? `${d.n} 尾` : `${d.n} caught`) : (zh ? '0 尾（待解锁）' : 'Unlogged'))
              )
            )
          )
        );

        // 2) Habitat Spot Distribution Bars + One-Click Go Button
        const whereEntries = Object.entries(sp.where || {})
          .filter(([, w]) => w > 0)
          .sort((a, b) => b[1] - a[1]);
        const maxWhereW = whereEntries.length ? Math.max(...whereEntries.map(([, w]) => w)) : 1;
        const totalWhereW = whereEntries.reduce((s, [, w]) => s + w, 0) || 1;

        // Pick best unlocked spot if available, else overall #1 spot
        const unlockedWhere = whereEntries.find(([sId]) => {
          const sDef = spotMap.get(sId);
          return sDef && (isDev || spotOpen(sDef));
        });
        const primaryTarget = unlockedWhere || whereEntries[0] || null;

        let primaryCta = null;
        if (sp.market) {
          const mItem = MARKET.find((m) => m.id === id);
          primaryCta = elH('button', {
            type: 'button',
            class: 'dg-go-cta',
            onclick: (e) => {
              springPop(e.currentTarget, 0.93, 1.05);
              closeDex();
              if (ui.armory) ui.armory('shop', 'baits');
            }
          }, zh ? `🏪 前往渔具商店·海鲜摊选购（${mItem ? mItem.price : sp.market} 金币）` : '🏪 Buy at Tackle & Seafood Shop');
        } else if (primaryTarget) {
          const [bestSpotId] = primaryTarget;
          const bestSpotDef = spotMap.get(bestSpotId);
          const bestMode = bestModeAtSpot(id, sp, bestSpotDef);
          const modeName = MODES[bestMode] ? (zh ? MODES[bestMode].zh : MODES[bestMode].en) : bestMode;
          const canGo = bestSpotDef && (isDev || spotOpen(bestSpotDef));

          primaryCta = elH('button', {
            type: 'button',
            class: 'dg-go-cta',
            onclick: (e) => {
              springPop(e.currentTarget, 0.93, 1.05);
              if (!canGo) {
                if (ui.toast) {
                  ui.toast(zh ? `🔒 钓场「${bestSpotDef.zh}」尚未解锁，请先提升段位或前往地图查看` : `🔒 ${bestSpotDef.en} is still locked`);
                }
                return;
              }
              closeDex();
              ui.go(bestSpotId, bestMode);
              if (ui.toast) {
                ui.toast(zh ? `🚀 已抵达【${bestSpotDef.zh} · ${modeName}】，祝擒获${sp.zh}！` : `🚀 Arrived at ${bestSpotDef.en} (${modeName})`);
              }
            }
          }, zh
            ? `🚀 一键前往最佳钓场 · ${bestSpotDef ? bestSpotDef.zh : bestSpotId}（${modeName}）`
            : `🚀 Go to Best Swim · ${bestSpotDef ? bestSpotDef.en : bestSpotId} (${modeName})`
          );
        }

        const spotSec = elH('div', { class: 'dg-sec' },
          elH('div', { class: 'dg-sec-head' },
            elH('span', { class: 'dg-sec-title' }, zh ? '📍 出没钓场分布与刷新权重' : '📍 Habitat Distribution & Spawn Share'),
            primaryCta
          ),
          sp.market
            ? elH('div', { class: 'dg-hydro-line' },
                zh
                  ? '🛒 扇贝栖息于近海沙砾海床，不咬任何鱼钩；点击右上按钮直达「渔具中心 → 饵料海鲜摊」购买一打即可点亮图鉴并做菜！'
                  : '🛒 Scallops live on sandy seabeds and never bite hooks — purchase a dozen at the Bait & Seafood counter to log and cook.'
              )
            : elH('div', { class: 'dg-spot-list' },
                whereEntries.map(([sId, w]) => {
                  const sDef = spotMap.get(sId);
                  if (!sDef) return null;
                  const barPct = Math.max(10, Math.round((w / maxWhereW) * 100));
                  const sharePct = Math.max(1, Math.round((w / totalWhereW) * 100));
                  const recMode = bestModeAtSpot(id, sp, sDef);
                  const recModeName = MODES[recMode] ? (zh ? MODES[recMode].zh : MODES[recMode].en) : recMode;
                  const openNow = isDev || spotOpen(sDef);

                  // Also compute spot-local encounter share among regular fish in that swim
                  const swimTotal = allEntries.reduce((acc, [, x]) => acc + ((x.where && x.where[sId]) || 0), 0) || 1;
                  const localPct = ((w / swimTotal) * 100);
                  const localTxt = localPct >= 10 ? `${Math.round(localPct)}%` : `${localPct.toFixed(1)}%`;

                  return elH('div', { class: 'dg-spot-row' },
                    elH('span', { class: 'dg-spot-name' },
                      openNow ? elH('i', { class: 'sl-jade-dot sm', 'aria-hidden': 'true' }) : '🔒',
                      zh ? sDef.zh : sDef.en,
                      elH('span', { class: 'dg-tag slate', style: { padding: '1px 6px', fontSize: '10.5px' } }, recModeName)
                    ),
                    elH('div', { class: 'dg-spot-bar-wrap' },
                      elH('i', { class: 'dg-spot-bar-fill', style: `--dg-bar:${barPct}%` })
                    ),
                    elH('span', { class: 'dg-spot-meta' },
                      elH('span', {}, zh ? `本场占比 ${localTxt} · 分布 ${sharePct}%` : `Swim ${localTxt}`),
                      openNow && elH('button', {
                        type: 'button',
                        class: 'dg-go-mini',
                        onclick: () => {
                          closeDex();
                          ui.go(sId, recMode);
                        }
                      }, zh ? '前往' : 'Go')
                    )
                  );
                })
              )
        );

        // 3) Best Time Window, Weather & Water Layer Depth Advice
        const wins = speciesWindows(id, sp);
        const tw = timeWeatherAdvice(id, sp, wins, zh);
        const depthAdvice = waterLayerAdvice(id, sp, zh);

        const hydroSec = elH('div', { class: 'dg-sec' },
          elH('div', { class: 'dg-sec-head' },
            elH('span', { class: 'dg-sec-title' }, zh ? '🌤️ 最佳天时 · 天气 · 水深水层建议' : '🌤️ Optimal Window, Weather & Water Depth'),
            elH('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '5px' } },
              elH('span', { class: 'dg-tag iris' }, tw.timeTag),
              elH('span', { class: 'dg-tag sky' }, tw.weatherTag),
              elH('span', { class: 'dg-tag mint' }, `🌊 ${sp.depth[0]}–${sp.depth[1]} m`)
            )
          ),
          elH('div', { class: 'dg-hydro-line' }, `🎯 ${depthAdvice}`),
          elH('div', { class: 'dg-hydro-line' }, `💡 ${tw.note}`)
        );

        // 4) Killer Tackle, Baits/Lures Preferences + Master Mantra (tipZh)
        const baitPills = collectBaitPills(id, sp, zh);
        const taboo = dietTabooHint(sp, zh);
        const tackle = tackleAdvice(id, sp, zh);
        const tipText = zh ? sp.tipZh : sp.tipEn;

        const baitSec = elH('div', { class: 'dg-sec' },
          elH('div', { class: 'dg-sec-head' },
            elH('span', { class: 'dg-sec-title' }, zh ? '🪝 绝杀钓法与鱼饵 / 拟饵配装推荐' : '🪝 Top Baits, Lures & Rig Strategy')
          ),
          baitPills.length > 0
            ? elH('div', { class: 'dg-bait-grid' },
                baitPills.map((bp) => elH('span', { class: `dg-bait-chip dg-tag ${bp.tone}` },
                  `${bp.icon} ${bp.label}`,
                  elH('span', { class: 'stars' }, bp.stars),
                  elH('span', { class: 'kind' }, `· ${bp.kind}`)
                ))
              )
            : elH('div', { class: 'dg-hydro-line' }, zh ? '🛒 海鲜摊直购品种（无需挂饵抛竿）' : '🛒 Purchased at seafood market counter'),
          taboo && elH('div', { class: 'dg-hydro-line', style: { color: 'var(--apricot-deep, #9a5718)', fontWeight: '600' } }, taboo),
          elH('div', { class: 'dg-bait-grid' },
            tackle.alerts.map((al) => elH('span', { class: `dg-tag ${al.tone}`, style: { whiteSpace: 'normal' } }, al.text))
          ),
          tipText && elH('div', { class: 'dg-tip-box' },
            elH('b', {}, zh ? '📜 大师口诀：' : '📜 Master Tip: '),
            tipText
          )
        );

        // 5) Culinary Signature Dishes & Pond / Aquarium Zone Hint
        const sampleCatch = { id, lengthCm: Math.round((sp.len[0] + sp.len[1]) * 0.55), kind: 'fish', look: sp.look };
        const matchedDishes = dishesFor(sampleCatch, null, sp.look);
        const salt = isSaltwaterFish(id);
        const fitsGlassTank = sp.len[0] <= 48 && !sp.boss;

        const pondZoneText = salt
          ? (zh
              ? `🌊 海水礁石潮汐池（珊瑚礁盘与摇曳海带区放养${fitsGlassTank ? ' · 中小个体亦可入室内玻璃水族箱' : ' · 巨型大洋物种专享外庭潮汐池'}）`
              : `🌊 Saltwater Coral Tide Pool${fitsGlassTank ? ' (smaller specimens also fit indoor glass tank)' : ''}`)
          : (zh
              ? `🪷 淡水曲水锦鲤塘（江南青石荷叶竹篱区放养${fitsGlassTank ? ' · 中小个体亦可入室内案头水族箱' : ' · 巨型淡水物种专享庭院锦鲤深塘'}）`
              : `🪷 Freshwater Lotus Courtyard Pond${fitsGlassTank ? ' (smaller specimens also fit indoor tank)' : ''}`);

        const dishSec = elH('div', { class: 'dg-sec' },
          elH('div', { class: 'dg-sec-head' },
            elH('span', { class: 'dg-sec-title' }, zh ? '🍲 可烹饪名菜与鱼塘分区提示' : '🍲 Signature Dishes & Pond Habitat Zone')
          ),
          elH('div', { class: 'dg-bait-grid' },
            matchedDishes.length
              ? matchedDishes.slice(0, 6).map((dish) => {
                  const dTitle = dishName(dish, sampleCatch, zh ? 'zh' : 'en', sp.zh, sp.en, sp.look);
                  const buff = DISH_BUFFS[dish.buff];
                  const buffImg = buffEmblemUrl(dish.buff);
                  const cookId = dish.cooks && dish.cooks[0];
                  const cookLabel = cookId && KITCHEN_NAMES[cookId] ? (zh ? KITCHEN_NAMES[cookId][0] : KITCHEN_NAMES[cookId][1]) : '';
                  const tone = dish.buff === 'calm' ? 'mint' : dish.buff === 'power' ? 'apricot' : dish.buff === 'luck' ? 'sky' : 'gold';
                  return elH('span', { class: `dg-tag ${tone}` },
                    buffImg
                      ? elH('img', { src: buffImg, alt: '', style: { width: '16px', height: '16px', objectFit: 'contain' }, onerror: (e) => { e.currentTarget.remove(); } })
                      : (buff ? buff.icon : '🍲'),
                    dTitle,
                    cookLabel && elH('span', { style: { opacity: '0.72', fontWeight: '500' } }, `· ${cookLabel}`)
                  );
                })
              : elH('span', { class: 'dg-tag slate' }, zh ? '观赏珍藏鱼种' : 'Ornamental')
          ),
          elH('div', { class: 'dg-hydro-line' }, `🏡 ${zh ? '养蓄分区：' : 'Pond Zone: '}${pondZoneText}`)
        );

        if (phoneLayout()) {
          detailCol.append(elH('button', {
            type: 'button',
            class: 'dg-mobile-back',
            onclick: () => {
              state.mobileFocus = false;
              renderAll(false);
            }
          }, zh ? '← 返回鱼群列表' : '← Back to Gallery'));
        }
        const saltScene = (() => {
          const where = sp.where || {};
          const saltW = (Number(where.coast) || 0) + (Number(where.harbor) || 0);
          const freshW = Object.entries(where).reduce((s, [k, w]) => s + ((k === 'coast' || k === 'harbor') ? 0 : (Number(w) || 0)), 0);
          return saltW > 0 && saltW >= freshW ? 'tank_salt' : 'pond';
        })();
        const wfSpeciesActs = elH('div', { class: 'fida-wf-dex-acts fida-wf-ctxbar' },
          elH('button', {
            type: 'button',
            class: 'fida-wf-ctx fida-wf-ctx-strong',
            'data-wf-jump': 'spots',
            'data-wf-habitat': id,
            onclick: () => {
              if (typeof ui.jumpToHabitat === 'function') ui.jumpToHabitat(id);
              else if (primaryTarget && typeof ui.go === 'function') {
                closeDex();
                ui.go(primaryTarget[0], bestModeAtSpot(id, sp, spotMap.get(primaryTarget[0])));
              } else if (ui.jumpTo) ui.jumpTo('spots');
            }
          }, zh ? '📍 前往高发钓场' : '📍 Go to prime swim'),
          elH('button', {
            type: 'button', class: 'fida-wf-ctx', 'data-wf-jump': 'armory',
            onclick: () => ui.jumpTo ? ui.jumpTo('armory') : (closeDex(), ui.armory && ui.armory())
          }, zh ? '🧰 配对口钓具' : '🧰 Match tackle'),
          elH('button', {
            type: 'button', class: 'fida-wf-ctx', 'data-wf-jump': 'aquarium',
            onclick: () => ui.jumpTo ? ui.jumpTo('aquarium', { scene: saltScene }) : (closeDex(), ui.aquarium && ui.aquarium())
          }, zh ? '🏡 去鱼池/海缸观赏' : '🏡 View in pond/tank')
        );
        detailCol.append(hero, wfSpeciesActs, spotSec, hydroSec, baitSec, dishSec);
      }

      function curioCountFor(item) {
        if (item.id === 'shiba') return (profile.stats && profile.stats.shiba) || 0;
        if (item.id === 'lurker') return (profile.stats && profile.stats.lurker) || 0;
        return (profile.dex && profile.dex[item.id] && profile.dex[item.id].n) || 0;
      }

      function jumpToCurioSpot(item) {
        const bestSpotDef = spotMap.get(item.spotId);
        const canGo = bestSpotDef && (isDev || spotOpen(bestSpotDef));
        if (!canGo) {
          if (ui.toast && bestSpotDef) {
            ui.toast(zh ? `🔒 水域「${bestSpotDef.zh}」尚未解锁，请先提升段位或前往地图查看` : `🔒 ${bestSpotDef.en} is still locked`);
          }
          return;
        }
        const modeName = MODES[item.mode] ? (zh ? MODES[item.mode].zh : MODES[item.mode].en) : item.mode;
        closeDex();
        ui.go(item.spotId, item.mode);
        if (ui.toast && bestSpotDef) {
          ui.toast(zh ? `🎣 已前往【${bestSpotDef.zh} · ${modeName}】，祝打捞奇物【${item.zh}】！` : `🎣 Arrived at ${bestSpotDef.en} (${modeName})`);
        }
      }

      function renderCurios() {
        stopSpecimenViewer();
        const prevScroll = curiosPane.scrollTop;
        curiosPane.innerHTML = '';

        const achTotal = ACHIEVEMENTS.length;
        const achGot = ACHIEVEMENTS.filter((a) => !!(profile.achievements && profile.achievements[a.id])).length;
        const achPct = achTotal ? Math.round((achGot / achTotal) * 100) : 0;

        const curiosTotal = CURIO_META.length;
        const curiosGot = CURIO_META.filter((c) => curioCountFor(c) > 0).length;
        const curiosPct = curiosTotal ? Math.round((curiosGot / curiosTotal) * 100) : 0;

        if (!CURIO_META.some((c) => c.id === state.selectedCurioId)) {
          const firstUnlocked = CURIO_META.find((c) => curioCountFor(c) > 0);
          state.selectedCurioId = firstUnlocked ? firstUnlocked.id : 'shiba';
        }

        const headerArtUrl = optionalCustomUrl('dex_curios_medal_cabinet_header');
        const summaryBanner = elH('div', { class: 'dg-curios-summary' },
          headerArtUrl && elH('div', {
            class: 'dg-curios-summary-bg',
            style: { backgroundImage: `url("${headerArtUrl}")` }
          }),
          elH('div', { class: 'dg-cs-card' },
            elH('div', { class: 'dg-cs-top' },
              elH('span', { class: 'dg-cs-title' },
                elH('i', { class: 'sl-jade-dot', 'aria-hidden': 'true' }),
                zh ? '垂钓成就勋章阁' : 'Angling Achievement Medals'
              ),
              elH('span', { class: 'dg-cs-num' }, `${achGot} / ${achTotal} (${achPct}%)`)
            ),
            elH('div', { class: 'dg-cs-bar', style: `--dg-cpct:${achPct}%` },
              elH('i', { style: `--dg-cpct:${achPct}%` })
            ),
            elH('div', { class: 'dg-cs-sub' },
              zh
                ? '鎏金青瓷圆章铭刻每一次高光提竿、巨物搏击与全水域远征足迹。'
                : 'Gilded celadon medallions commemorating milestone catches, trophy battles, and all-water expeditions.'
            )
          ),
          elH('div', { class: 'dg-cs-card' },
            elH('div', { class: 'dg-cs-top' },
              elH('span', { class: 'dg-cs-title' },
                elH('i', { class: 'sl-jade-dot', 'aria-hidden': 'true' }),
                zh ? '水下奇物与秘闻录' : 'Underwater Curios & Legends'
              ),
              elH('span', { class: 'dg-cs-num' }, `${curiosGot} / ${curiosTotal} (${curiosPct}%)`)
            ),
            elH('div', { class: 'dg-cs-bar', style: `--dg-cpct:${curiosPct}%` },
              elH('i', { style: `--dg-cpct:${curiosPct}%` })
            ),
            elH('div', { class: 'dg-cs-sub' },
              zh
                ? '点击任意奇物卡片即可唤醒 3D 博物展台拖拽旋转赏玩，或一键直达出没水域打捞！'
                : 'Click any curio card to inspect its interactive 3D model or jump straight to its discovery swim!'
            )
          )
        );

        // Medal filter pills + 20 rich circular-bezel medal cards
        const medalFilterRow = elH('div', { style: { display: 'inline-flex', gap: '5px', flexWrap: 'wrap' } },
          [
            ['all', zh ? `全部 (${achTotal})` : `All (${achTotal})`],
            ['unlocked', zh ? `已达成 (${achGot})` : `Unlocked (${achGot})`],
            ['locked', zh ? `待挑战 (${achTotal - achGot})` : `Locked (${achTotal - achGot})`]
          ].map(([fid, label]) => elH('button', {
            type: 'button',
            class: `dg-pill ${state.medalFilter === fid ? 'on' : ''}`,
            onclick: (e) => {
              springPop(e.currentTarget, 0.93, 1.05);
              state.medalFilter = fid;
              renderCurios();
            }
          }, label))
        );

        const filteredMedals = ACHIEVEMENTS.filter((a) => {
          const on = !!(profile.achievements && profile.achievements[a.id]);
          if (state.medalFilter === 'unlocked') return on;
          if (state.medalFilter === 'locked') return !on;
          return true;
        });

        const medalsGrid = elH('div', { class: 'dg-medals-grid' },
          filteredMedals.length
            ? filteredMedals.map((a) => {
                const on = !!(profile.achievements && profile.achievements[a.id]);
                const bUrl = achBadgeUrl(a.id);
                const info = achievementProgressInfo(a.id, zh);
                const mpct = info.target > 0 ? Math.round((info.cur / info.target) * 100) : (on ? 100 : 0);
                const medalTitle = a.id === 'champ' ? (zh ? '竞钓魁首' : 'Angling Champion') : (zh ? a.zh : a.en);
                return elH('div', { class: `dg-medal-card ${on ? 'on' : 'locked'}` },
                  elH('div', { class: 'dg-medal-bezel' },
                    elH('div', { class: 'dg-medal-disc' },
                      bUrl
                        ? elH('img', {
                            class: 'dg-medal-img',
                            src: bUrl,
                            alt: medalTitle,
                            loading: 'lazy',
                            onerror: (e) => {
                              const parent = e.currentTarget.parentElement;
                              e.currentTarget.remove();
                              if (parent) parent.append(elH('span', { class: 'dg-medal-fallback' }, '✦'));
                            }
                          })
                        : elH('span', { class: 'dg-medal-fallback' }, '✦')
                    )
                  ),
                  elH('div', { class: 'dg-medal-body' },
                    elH('div', { class: 'dg-medal-row' },
                      elH('span', { class: 'dg-medal-name' }, medalTitle),
                      on
                        ? elH('span', { class: 'dg-medal-badge' },
                            elH('i', { class: 'sl-jade-dot sm', 'aria-hidden': 'true' }),
                            zh ? '已达成' : 'Unlocked'
                          )
                        : elH('span', { class: 'dg-medal-badge locked' }, `${info.cur} / ${info.target}`)
                    ),
                    elH('div', { class: 'dg-medal-desc' }, info.desc),
                    elH('div', { class: 'dg-medal-prog' },
                      elH('div', { class: 'dg-medal-bar', style: `--dg-mpct:${mpct}%` },
                        elH('i', { style: `--dg-mpct:${mpct}%` })
                      ),
                      elH('span', { class: 'dg-medal-frac' }, `${info.cur}/${info.target}`)
                    )
                  )
                );
              })
            : elH('div', { class: 'dg-empty-box' }, zh ? '当前筛选下暂无勋章记录。' : 'No medals in this filter.')
        );

        // Interactive 3D Curio Showcase Stage + 8 Curio Cards
        const activeCurio = CURIO_META.find((c) => c.id === state.selectedCurioId) || CURIO_META[0];
        const activeCnt = curioCountFor(activeCurio);
        const activeUnlocked = activeCnt > 0 || isDev;
        const activeCustomArt = optionalCustomUrl(activeCurio.stem);

        const stageArtBox = elH('div', { class: `dg-curio-stage-art ${activeCnt > 0 ? '' : 'locked'}` },
          elH('span', { class: 'dg-hero-stamp' },
            (game && game.engine && game.engine.renderer)
              ? (zh ? '🔄 拖拽旋转 3D 奇物模型' : '🔄 Drag to Orbit 3D Curio')
              : (zh ? '🖌️ 奇物水墨图谱' : '🖌️ Curio Illustration')
          )
        );
        if (game && game.engine && game.engine.renderer) {
          mountSpecimen3D(stageArtBox, null, zh, () => buildCurio3DSpecimen(
            activeCurio.id,
            activeCurio.id === 'shiba' ? (state.petPreviewId || getActivePetId()) : null
          ));
        } else {
          stageArtBox.prepend(elH('img', {
            src: activeCustomArt || curioEmblemSvgUrl(activeCurio.id, activeUnlocked),
            alt: zh ? activeCurio.zh : activeCurio.en,
            style: { width: '112px', height: '112px', objectFit: 'contain' }
          }));
        }

        const primarySpotDef = spotMap.get(activeCurio.spotId);
        const curioStage = elH('div', { class: 'dg-curio-stage' },
          stageArtBox,
          elH('div', { class: 'dg-curio-stage-info' },
            elH('div', {},
              elH('div', { class: 'dg-hero-title-row' },
                elH('h3', { style: { fontSize: '20px' } }, zh ? activeCurio.zh : activeCurio.en),
                elH('span', { class: 'dg-hero-en' }, zh ? activeCurio.en : activeCurio.zh),
                activeCnt > 0
                  ? elH('span', { class: 'dg-medal-badge' },
                      elH('i', { class: 'sl-jade-dot sm', 'aria-hidden': 'true' }),
                      zh ? `已打捞 ×${activeCnt}` : `Found ×${activeCnt}`
                    )
                  : elH('span', { class: 'dg-medal-badge locked' }, zh ? '待打捞发现' : 'Undiscovered')
              ),
              elH('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '6px' } },
                activeCurio.spots.map((sId) => {
                  const sDef = spotMap.get(sId);
                  if (!sDef) return null;
                  const openNow = isDev || spotOpen(sDef);
                  return elH('span', { class: `dg-tag ${sId === activeCurio.spotId ? 'mint' : 'slate'}` },
                    openNow ? elH('i', { class: 'sl-jade-dot sm', 'aria-hidden': 'true' }) : '🔒',
                    zh ? sDef.zh : sDef.en
                  );
                }),
                elH('span', { class: `dg-tag ${activeCurio.kind === 'special' ? 'gold' : 'sky'}` },
                  activeCurio.kind === 'special'
                    ? (zh ? '✦ 传奇秘闻彩蛋' : '✦ Rare Encounter')
                    : (zh ? '⚓ 水底旧物标本' : '⚓ Salvaged Relic')
                )
              )
            ),
            elH('div', { class: 'dg-curio-note' }, zh ? activeCurio.noteZh : activeCurio.noteEn),
            activeCurio.id === 'shiba' && elH('div', {
              style: { display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }
            },
              PET_COMPANION_IDS.map((pid) => {
                const def = PET_COMPANIONS[pid];
                const unlocked = isPetUnlocked(pid);
                const on = (state.petPreviewId || getActivePetId()) === pid;
                const fish = def.fishId ? SPECIES[def.fishId] : null;
                const label = `${def.emoji} ${zh ? def.zh : def.en}`;
                return elH('button', {
                  type: 'button',
                  class: `dg-tag ${on ? 'mint' : (unlocked ? 'sky' : 'slate')}`,
                  style: { cursor: 'pointer', opacity: unlocked ? 1 : 0.7 },
                  title: unlocked
                    ? (zh ? def.personalityZh : def.personalityEn)
                    : (def.starter
                      ? (zh ? '默认陪伴' : 'Starter')
                      : (zh
                        ? `钓获【${fish ? fish.zh : ''}】或 ${def.coins} 金币解锁`
                        : `Catch ${fish ? fish.en : ''} or ${def.coins} coins`)),
                  onclick: (e) => {
                    e.stopPropagation();
                    springPop(e.currentTarget, 0.94, 1.04);
                    state.petPreviewId = pid;
                    if (unlocked) {
                      setActivePetId(pid);
                      if (game && game.aq && game.aq.refreshPet) game.aq.refreshPet();
                    } else if (def.coins > 0) {
                      const res = unlockPetWithCoins(pid);
                      if (res.ok) {
                        setActivePetId(pid);
                        if (game && game.aq && game.aq.refreshPet) game.aq.refreshPet();
                      }
                    }
                    renderCurios();
                  }
                }, on ? `✦ ${label}` : (unlocked ? label : `🔒 ${label}`));
              })
            ),
            elH('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
              elH('span', { style: { fontSize: '12px', color: 'var(--sl-ink-3, #385b7a)' } },
                zh
                  ? `主出没水域：${primarySpotDef ? primarySpotDef.zh : activeCurio.spotId}`
                  : `Primary Water: ${primarySpotDef ? primarySpotDef.en : activeCurio.spotId}`
              ),
              elH('button', {
                type: 'button',
                class: 'dg-go-cta',
                onclick: (e) => {
                  springPop(e.currentTarget, 0.93, 1.05);
                  jumpToCurioSpot(activeCurio);
                }
              }, zh
                ? `🎣 前往打捞水域 · ${primarySpotDef ? primarySpotDef.zh : activeCurio.spotId}`
                : `🎣 Go to Salvage Water · ${primarySpotDef ? primarySpotDef.en : activeCurio.spotId}`
              )
            )
          )
        );

        const curiosGrid = elH('div', { class: 'dg-curios-grid' },
          CURIO_META.map((item) => {
            const cnt = curioCountFor(item);
            const found = cnt > 0;
            const isSel = item.id === state.selectedCurioId;
            const customImg = optionalCustomUrl(item.stem);
            const imgSrc = customImg || curioEmblemSvgUrl(item.id, found || isDev);
            const sDef = spotMap.get(item.spotId);
            return elH('div', {
              class: `dg-curio-card ${found ? '' : 'locked'} ${isSel ? 'active' : ''}`,
              role: 'button',
              tabindex: '0',
              onclick: (e) => {
                if (e.target && e.target.closest && e.target.closest('button')) return;
                springPop(e.currentTarget, 0.95, 1.03);
                state.selectedCurioId = item.id;
                renderCurios();
              },
              onkeydown: (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  state.selectedCurioId = item.id;
                  renderCurios();
                }
              }
            },
              elH('div', { class: 'dg-curio-head' },
                elH('div', { class: 'dg-curio-thumb' },
                  elH('img', {
                    src: imgSrc,
                    alt: zh ? item.zh : item.en,
                    loading: 'lazy',
                    onerror: (e) => { e.currentTarget.src = curioEmblemSvgUrl(item.id, found); }
                  })
                ),
                elH('div', { style: { minWidth: '0' } },
                  elH('div', { class: 'dg-medal-row' },
                    elH('span', { class: 'dg-medal-name' }, zh ? item.zh : item.en),
                    found
                      ? elH('span', { class: 'dg-medal-badge' },
                          elH('i', { class: 'sl-jade-dot sm', 'aria-hidden': 'true' }),
                          zh ? `已打捞 ×${cnt}` : `×${cnt}`
                        )
                      : elH('span', { class: 'dg-medal-badge locked' }, zh ? '已打捞 ×0' : '×0')
                  ),
                  elH('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' } },
                    item.spots.map((sId) => {
                      const spDef = spotMap.get(sId);
                      return spDef ? elH('span', { class: 'dg-tag slate', style: { padding: '1px 7px', fontSize: '10.5px' } }, `📍 ${zh ? spDef.zh : spDef.en}`) : null;
                    })
                  )
                )
              ),
              elH('div', { class: 'dg-curio-copy' }, zh ? item.noteZh : item.noteEn),
              elH('div', { class: 'dg-curio-foot' },
                elH('span', { style: { fontSize: '11px', fontWeight: '600', color: isSel ? 'var(--sl-accent, #164d82)' : 'var(--sl-ink-3, #385b7a)' } },
                  isSel
                    ? (zh ? '✦ 正在 3D 展台预览' : '✦ Viewing in 3D Stage')
                    : (zh ? '点卡片预览 3D 实物' : 'Click for 3D Preview')
                ),
                elH('button', {
                  type: 'button',
                  class: 'dg-curio-go',
                  onclick: (e) => {
                    e.stopPropagation();
                    springPop(e.currentTarget, 0.93, 1.05);
                    jumpToCurioSpot(item);
                  }
                }, zh ? `🎣 前往打捞水域${sDef ? `·${sDef.zh}` : ''}` : '🎣 Go Salvage')
              )
            );
          })
        );

        curiosPane.append(
          summaryBanner,
          elH('div', { class: 'dg-hall-head' },
            elH('div', { class: 'dg-sec-title' }, zh ? `🏅 垂钓成就勋章殿堂 (${achGot}/${achTotal})` : `🏅 Angling Achievement Hall (${achGot}/${achTotal})`),
            medalFilterRow
          ),
          medalsGrid,
          elH('div', { class: 'dg-hall-head', style: { marginTop: '4px' } },
            elH('div', { class: 'dg-sec-title' }, zh ? `🏺 水下奇物与远海秘闻柜 (${curiosGot}/${curiosTotal})` : `🏺 Underwater Curios & Legends Cabinet (${curiosGot}/${curiosTotal})`),
            elH('span', { style: { fontSize: '12px', color: 'var(--sl-ink-3, #385b7a)' } },
              zh ? '点选任意奇物可在展台 360° 旋转检视 3D 模型' : 'Select any curio to orbit its 3D specimen'
            )
          ),
          curioStage,
          curiosGrid
        );

        if (prevScroll > 0) {
          curiosPane.scrollTop = prevScroll;
        }
      }

      function renderGalleryAndDetail(scrollToSelected = false) {
        if (!phoneLayout()) state.mobileFocus = false;
        let filtered = allEntries.filter(([id, sp]) => matchesFilters(id, sp));
        const qNow = String(state.q || '').trim().toLowerCase();

        if (qNow) {
          filtered.sort((a, b) => searchRank(a[0], a[1], qNow) - searchRank(b[0], b[1], qNow));
        } else if (state.spot !== 'all') {
          filtered.sort((a, b) => ((b[1].where && b[1].where[state.spot]) || 0) - ((a[1].where && a[1].where[state.spot]) || 0));
        }

        const spotTotalWeight = state.spot !== 'all'
          ? allEntries.reduce((s, [, x]) => s + ((x.where && x.where[state.spot]) || 0), 0) || 1
          : 1;

        if (filtered.length && (qNow || !filtered.some(([id]) => id === state.selectedId))) {
          state.selectedId = filtered[0][0];
        }

        const activeSpotObj = state.spot !== 'all' ? spotMap.get(state.spot) : null;
        workspace.classList.toggle('mobile-focus', !!(phoneLayout() && state.mobileFocus));
        galleryHead.innerHTML = '';
        galleryHead.append(
          elH('span', {},
            activeSpotObj
              ? (zh ? `📍 ${activeSpotObj.zh} · 按刷新率从高到低 (${filtered.length})` : `📍 ${activeSpotObj.en} · By Spawn Rate (${filtered.length})`)
              : (zh ? `物种画廊 · 共 ${filtered.length} 种` : `Gallery · ${filtered.length} Species`)
          ),
          (state.eco !== 'all' || state.spot !== 'all' || state.win !== 'all' || state.q) && elH('button', {
            type: 'button',
            class: 'dg-go-mini',
            onclick: () => {
              state.eco = 'all';
              state.spot = 'all';
              state.win = 'all';
              state.q = '';
              searchInput.value = '';
              if (searchClear) searchClear.hidden = true;
              renderAll(false);
            }
          }, zh ? '重置筛选' : 'Reset')
        );

        galleryGrid.innerHTML = '';
        if (!filtered.length) {
          galleryGrid.append(elH('div', { class: 'dg-empty-box' },
            zh ? '当前筛选组合下暂无鱼种，点击上方「重置筛选」查看全部 41 种博物图鉴。' : 'No species match this filter combination.'
          ));
        } else {
          let activeCardEl = null;
          for (const [id, sp] of filtered) {
            const d = profile.dex && profile.dex[id];
            const unlocked = !!d;
            const isSel = id === state.selectedId;
            const cUrl = customSpeciesCardUrl(id);
            const rar = RARITY[sp.rarity] || RARITY[0];

            let rateBadge = null;
            if (state.spot !== 'all') {
              const pct = (((sp.where && sp.where[state.spot]) || 0) / spotTotalWeight) * 100;
              const txt = pct >= 10 ? `${Math.round(pct)}%` : `${pct.toFixed(1)}%`;
              rateBadge = elH('span', { class: 'dg-card-rate' }, zh ? `刷新 ${txt}` : txt);
            }

            const topSpotEntry = Object.entries(sp.where || {}).sort((a, b) => b[1] - a[1])[0];
            const topSpotName = sp.market
              ? (zh ? '海鲜摊直采' : 'Seafood Market')
              : topSpotEntry && spotMap.get(topSpotEntry[0])
                ? (zh ? spotMap.get(topSpotEntry[0]).zh : spotMap.get(topSpotEntry[0]).en)
                : '';

            const card = elH('button', {
              type: 'button',
              class: `dg-card ${unlocked ? '' : 'locked'} ${isSel ? 'active' : ''}`,
              'data-species-id': id,
              onclick: (e) => {
                springPop(e.currentTarget, 0.94, 1.04);
                state.selectedId = id;
                if (phoneLayout()) {
                  state.mobileFocus = true;
                  renderAll(false);
                  return;
                }
                for (const c of galleryGrid.querySelectorAll('.dg-card')) c.classList.toggle('active', c === e.currentTarget);
                updateBannerHeader();
                renderDetail(id);
              }
            },
              elH('div', { class: 'dg-card-art' },
                cUrl && elH('img', {
                  src: cUrl,
                  alt: '',
                  loading: 'lazy',
                  onerror: (e) => { e.currentTarget.style.display = 'none'; }
                }),
                (sp.boss || (sp.rarity || 0) >= 4 || (unlocked && (d.bestQ || 0) >= 88)) && RARE_FISH_KING_CREST_URL && elH('img', {
                  class: 'dg-card-king-crest',
                  src: RARE_FISH_KING_CREST_URL,
                  alt: '',
                  loading: 'lazy',
                  onerror: (e) => { e.currentTarget.remove(); }
                }),
                elH('span', { class: `dg-card-badge ${unlocked ? 'caught' : ''}` },
                  unlocked && elH('i', { class: 'sl-jade-dot sm', 'aria-hidden': 'true' }),
                  unlocked ? (zh ? '已录' : '✓') : '🔒'
                ),
                rateBadge
              ),
              elH('div', { class: 'dg-card-title' },
                elH('span', {}, zh ? sp.zh : sp.en),
                elH('span', { style: { fontSize: '11.5px', fontWeight: '600', color: 'var(--sl-ink-3, #6b92b8)' } }, zh ? rar.zh : rar.en)
              ),
              elH('div', { class: 'dg-card-sub' },
                unlocked && d.best > 0
                  ? `PB ${Number(d.best).toFixed(2)}kg · ×${d.n}`
                  : `📍 ${topSpotName} · ${sp.depth[0]}–${sp.depth[1]}m`
              )
            );
            if (isSel) activeCardEl = card;
            galleryGrid.append(card);
          }
          if (scrollToSelected && activeCardEl && activeCardEl.scrollIntoView) {
            activeCardEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          }
        }

        renderDetail(state.selectedId);
      }

      function renderAll(scrollToSelected = false) {
        if (!phoneLayout()) state.mobileFocus = false;
        updateBannerHeader();
        facetsEl.style.display = state.view === 'species' ? '' : 'none';
        bodyHost.innerHTML = '';
        if (state.view === 'species') {
          renderFacetBars();
          bodyHost.append(workspace);
          renderGalleryAndDetail(scrollToSelected);
        } else {
          bodyHost.append(curiosPane);
          stopSpecimenViewer();
          renderCurios();
        }
      }

      renderAll(true);
      void showCuteSceneLoader({
        id: 'dex',
        title: zh ? '正在翻阅水墨鱼谱 · 唤醒 3D 鱼模…' : 'Opening Song-Ink Fish Guide · Waking 3D Specimen…',
        subtitle: zh ? '正在装帧四十一品鱼拓与天时水文攻略' : 'Preparing 41 species cards & angling field notes',
        kicker: 'NATURALIST COMPENDIUM',
        minMs: 280
      });
    }, {
      wide: true,
      onClose: () => {
        if (activeDexTour && activeDexTour.active) activeDexTour.end(false);
        activeDexTour = null;
        stopSpecimenViewer();
        dismissAllSceneLoaders();
      }
    });
  }

  return { open };
}
